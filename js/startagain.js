/* ==========================================================================
   Heartstride - startagain.js
   Start Again: a gentle drag-and-drop restoration puzzle. A heart has come
   apart into a handful of pieces waiting in a tray; the player drags each
   one back to its place on the board. Pieces sit in soft greyscale while
   scattered and bloom into full colour the moment they snap home, and the
   whole tray warms up a little more with every piece placed. Seven authored
   levels ramp through free placement, ordered placement, tap-to-rotate,
   look-alike distractor pieces and a two-section rebuild with a keystone
   centre piece, ending in a "become whole" finale.

   Pieces are real polygons: each level describes a few straight cut lines,
   and every piece is the heart outline clipped against the half-planes
   around a seed point (Sutherland-Hodgman). That guarantees the pieces tile
   the heart exactly, and each piece is rendered as a bbox-sized element
   with a percentage clip-path and a shared background gradient offset so
   the pattern lines up seamlessly when the heart is rebuilt.

   Dragging uses Pointer Events only (mouse + touch + pen) with pointer
   capture. Every per-piece listener is tracked and removed on level reset
   so replays never leak listeners or leave stale pieces behind.
   ========================================================================== */

(function (global) {
  'use strict';

  var GAME_KEY = 'startAgain';
  var TOTAL_LEVELS = 7;

  // ------------------------------------------------------------------
  // Geometry: heart outline in a 0..100 square (y grows downward)
  // ------------------------------------------------------------------
  var HEART = buildHeart(96);

  function buildHeart(n) {
    var raw = [];
    for (var i = 0; i < n; i++) {
      var t = (i / n) * Math.PI * 2;
      var x = 16 * Math.pow(Math.sin(t), 3);
      var y = 13 * Math.cos(t) - 5 * Math.cos(2 * t) - 2 * Math.cos(3 * t) - Math.cos(4 * t);
      raw.push([x, -y]);
    }
    var minx = Infinity, maxx = -Infinity, miny = Infinity, maxy = -Infinity;
    raw.forEach(function (p) {
      minx = Math.min(minx, p[0]); maxx = Math.max(maxx, p[0]);
      miny = Math.min(miny, p[1]); maxy = Math.max(maxy, p[1]);
    });
    var s = 92 / (maxx - minx);
    var oy = (100 - (maxy - miny) * s) / 2;
    return raw.map(function (p) { return [4 + (p[0] - minx) * s, oy + (p[1] - miny) * s]; });
  }

  function sideOf(l, p) { return (l[2] - l[0]) * (p[1] - l[1]) - (l[3] - l[1]) * (p[0] - l[0]); }

  function clipHalf(poly, l, sgn) {
    var out = [];
    for (var i = 0; i < poly.length; i++) {
      var a = poly[i], b = poly[(i + 1) % poly.length];
      var sa = sideOf(l, a) * sgn, sb = sideOf(l, b) * sgn;
      if (sa >= 0) out.push(a);
      if ((sa >= 0) !== (sb >= 0)) {
        var t = sa / (sa - sb);
        out.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]);
      }
    }
    return out;
  }

  function cutPiece(lines, def) {
    var poly = HEART.slice();
    def.cut.forEach(function (id) {
      var l = lines[id];
      poly = clipHalf(poly, l, sideOf(l, def.at) > 0 ? 1 : -1);
    });
    return poly;
  }

  function bboxOf(poly) {
    var x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    poly.forEach(function (p) {
      x0 = Math.min(x0, p[0]); y0 = Math.min(y0, p[1]);
      x1 = Math.max(x1, p[0]); y1 = Math.max(y1, p[1]);
    });
    return { x: x0, y: y0, w: Math.max(0.5, x1 - x0), h: Math.max(0.5, y1 - y0) };
  }

  function centroidOf(poly) {
    var a = 0, cx = 0, cy = 0;
    for (var i = 0; i < poly.length; i++) {
      var p = poly[i], q = poly[(i + 1) % poly.length];
      var f = p[0] * q[1] - q[0] * p[1];
      a += f; cx += (p[0] + q[0]) * f; cy += (p[1] + q[1]) * f;
    }
    if (Math.abs(a) < 1e-6) {
      var sx = 0, sy = 0;
      poly.forEach(function (p) { sx += p[0]; sy += p[1]; });
      return [sx / poly.length, sy / poly.length];
    }
    return [cx / (3 * a), cy / (3 * a)];
  }

  function clipPathFor(poly, bb) {
    return 'polygon(' + poly.map(function (p) {
      return ((p[0] - bb.x) / bb.w * 100).toFixed(2) + '% ' + ((p[1] - bb.y) / bb.h * 100).toFixed(2) + '%';
    }).join(', ') + ')';
  }

  var HEART_CLIP = 'polygon(' + HEART.map(function (p) { return p[0].toFixed(2) + '% ' + p[1].toFixed(2) + '%'; }).join(', ') + ')';
  var HEART_POINTS = HEART.map(function (p) { return p[0].toFixed(2) + ',' + p[1].toFixed(2); }).join(' ');

  // ------------------------------------------------------------------
  // Levels. Each piece: id, seed point `at`, and the cut lines that bound
  // it. Optional: step (ordered levels), section (two-section levels).
  // Tiling of all seven layouts was verified offline (piece areas sum to
  // the heart's area; every interior sample point lands in exactly one).
  // ------------------------------------------------------------------
  var LEVELS = [
    {
      n: 1, sub: 'Any order', guide: true,
      lines: { h: [0, 54, 100, 48], v: [50, 0, 47, 54] },
      pieces: [
        { id: 'tl', at: [25, 30], cut: ['h', 'v'] },
        { id: 'tr', at: [75, 30], cut: ['h', 'v'] },
        { id: 'b', at: [50, 75], cut: ['h'] }
      ],
      startHint: 'Drag each piece to its place on the heart.'
    },
    {
      n: 2, sub: 'Any order', guide: true,
      lines: { h: [0, 50, 100, 56], v1: [51, 0, 49, 50], v2: [44, 45, 58, 100] },
      pieces: [
        { id: 'tl', at: [25, 30], cut: ['h', 'v1'] },
        { id: 'tr', at: [75, 30], cut: ['h', 'v1'] },
        { id: 'bl', at: [35, 65], cut: ['h', 'v2'] },
        { id: 'br', at: [65, 65], cut: ['h', 'v2'] }
      ]
    },
    {
      n: 3, sub: 'In order', ordered: true,
      lines: { h1: [0, 70, 100, 64], h2: [0, 36, 100, 42], v: [50, 0, 50, 100] },
      pieces: [
        { id: 'b', at: [50, 82], cut: ['h1'], step: 0 },
        { id: 'lm', at: [25, 52], cut: ['h1', 'h2', 'v'], step: 1 },
        { id: 'rm', at: [75, 52], cut: ['h1', 'h2', 'v'], step: 1 },
        { id: 'tl', at: [25, 20], cut: ['h2', 'v'], step: 2 },
        { id: 'tr', at: [75, 20], cut: ['h2', 'v'], step: 2 }
      ],
      stepHints: { all: ['Maybe start from the bottom this time.', 'The two sides come next.', 'Now the top, to finish it off.'] },
      startHint: 'This one goes back together in order. Start from the bottom.'
    },
    {
      n: 4, sub: 'Tap to turn',
      lines: { u: [50, 50, 50, 0], r: [50, 50, 100, 34], lr: [50, 50, 80, 100], ll: [50, 50, 22, 100], l: [50, 50, 0, 38] },
      pieces: [
        { id: 'tr', at: [62, 30], cut: ['u', 'r'] },
        { id: 'rt', at: [70, 58], cut: ['r', 'lr'] },
        { id: 'bt', at: [50, 75], cut: ['lr', 'll'] },
        { id: 'lt', at: [30, 60], cut: ['ll', 'l'] },
        { id: 'tl', at: [38, 30], cut: ['l', 'u'] }
      ],
      rotate: ['tl', 'rt'],
      startHint: 'Two pieces arrived turned around. Tap one to rotate it.'
    },
    {
      n: 5, sub: 'Look closely',
      lines: {
        v: [50, 0, 50, 100], la: [0, 36, 50, 42], lb: [0, 68, 50, 60], ra: [50, 42, 100, 36], rb: [50, 60, 100, 68],
        d1a: [30, 0, 44, 100], d1b: [0, 30, 50, 50], d2: [50, 56, 100, 26]
      },
      pieces: [
        { id: 'lt', at: [25, 22], cut: ['v', 'la'] },
        { id: 'lm', at: [25, 52], cut: ['v', 'la', 'lb'] },
        { id: 'lb', at: [42, 74], cut: ['v', 'lb'] },
        { id: 'rt', at: [75, 22], cut: ['v', 'ra'] },
        { id: 'rm', at: [75, 52], cut: ['v', 'ra', 'rb'] },
        { id: 'rb', at: [58, 74], cut: ['v', 'rb'] }
      ],
      distractors: [
        { id: 'x1', at: [20, 55], cut: ['d1a', 'd1b'] },
        { id: 'x2', at: [75, 25], cut: ['v', 'd2'] }
      ],
      startHint: "A couple of these pieces don't belong here. Look closely."
    },
    {
      n: 6, sub: 'Both sides, then the middle', sectioned: true,
      lines: {
        v: [50, 0, 50, 100], d1: [50, 22, 38, 54], d2: [50, 22, 62, 54], d3: [38, 54, 50, 80], d4: [62, 54, 50, 80],
        la: [0, 22, 38, 54], lb: [38, 54, 22, 100], ra: [62, 54, 100, 22], rb: [62, 54, 78, 100]
      },
      pieces: [
        { id: 'lt', at: [22, 24], cut: ['d1', 'la'], section: 'left' },
        { id: 'lm', at: [20, 56], cut: ['la', 'lb'], section: 'left' },
        { id: 'lb', at: [40, 74], cut: ['lb', 'd3', 'v'], section: 'left' },
        { id: 'rt', at: [78, 24], cut: ['d2', 'ra'], section: 'right' },
        { id: 'rm', at: [80, 56], cut: ['ra', 'rb'], section: 'right' },
        { id: 'rb', at: [60, 74], cut: ['rb', 'd4', 'v'], section: 'right' },
        { id: 'c', at: [50, 50], cut: ['d1', 'd2', 'd3', 'd4'], section: 'center' }
      ],
      rotate: ['rm'],
      startHint: 'Rebuild each side first. The middle piece joins them last.'
    },
    {
      n: 7, sub: 'The whole heart', sectioned: true, ordered: true, finale: true,
      lines: {
        v: [50, 0, 50, 100], d1: [50, 20, 37, 55], d2: [50, 20, 63, 55], d3: [37, 55, 50, 82], d4: [63, 55, 50, 82],
        cm: [0, 55, 100, 55], la: [0, 26, 37, 55], lb: [37, 55, 18, 100], ra: [63, 55, 100, 26], rb: [63, 55, 82, 100],
        x1: [50, 36, 28, 100], x2: [50, 36, 72, 100], x3: [0, 74, 100, 74]
      },
      pieces: [
        { id: 'lt', at: [22, 22], cut: ['d1', 'la'], section: 'left', step: 2 },
        { id: 'lm', at: [18, 58], cut: ['la', 'lb'], section: 'left', step: 1 },
        { id: 'lb', at: [40, 76], cut: ['lb', 'd3', 'v'], section: 'left', step: 0 },
        { id: 'rt', at: [78, 22], cut: ['d2', 'ra'], section: 'right', step: 2 },
        { id: 'rm', at: [82, 58], cut: ['ra', 'rb'], section: 'right', step: 1 },
        { id: 'rb', at: [60, 76], cut: ['rb', 'd4', 'v'], section: 'right', step: 0 },
        { id: 'cb', at: [50, 65], cut: ['d3', 'd4', 'cm'], section: 'center', step: 0 },
        { id: 'ct', at: [50, 44], cut: ['d1', 'd2', 'cm'], section: 'center', step: 1 }
      ],
      rotate: ['lt', 'rm'],
      distractors: [{ id: 'x1', at: [50, 60], cut: ['x1', 'x2', 'x3'] }],
      stepHints: {
        left: ['Each side builds from the bottom up.', 'The middle of this side comes next.', 'Now the top of this side.'],
        right: ['Each side builds from the bottom up.', 'The middle of this side comes next.', 'Now the top of this side.'],
        center: ['The lower middle goes in first.', 'And last of all, the very top.']
      },
      startHint: 'Bottom up, side by side, then the heart of it.'
    }
  ];

  // Tray rotations: tapping adds +45deg, so these need 1-4 taps to fix.
  var START_ROTATIONS = [315, 270, 225, 180];

  var RESULT_TITLES = ['Together again.', 'Coming back together.', 'Step by step.', 'Turned just right.', 'You looked closely.', 'Both sides, one heart.', 'Whole again. 💗'];
  var RESULT_LINES = [
    'Three pieces, one heart. A lovely place to start.',
    'Every piece found its way home.',
    'From the bottom up, just like you planned it.',
    'Sometimes it only takes a little turn.',
    'You knew which pieces belonged. That matters.',
    'Two halves, and the piece that brought them together.',
    'Every single piece, right where it belongs. Brighter than before.'
  ];

  // Original short lines for individual piece placements (shown ~15%).
  var PIECE_LINES = [
    'There it is. Right where it belongs.',
    'One more piece home.',
    'Slowly, gently. Brighter than before.',
    'Every piece you place makes it glow a little more.',
    "No rush. It's coming together.",
    'That fits so well.',
    'Look how the colour comes back.',
    'Little by little, it feels new again.'
  ];

  var HINTS = {
    rotation: ['So close. Tap it to turn it the right way first.', 'Almost. It just needs a little turn. Tap to rotate.'],
    distractor: ["That one's from a different heart. Look closely.", "Hmm, that shape doesn't quite belong here.", "Look again. This piece isn't part of this one."],
    wrongSlot: ['Not quite that spot. Try matching the edges.', 'Close. That one lives somewhere else.'],
    locked: 'This one waits until both sides are whole.',
    sectionDone: { left: 'Left side, whole again.', right: 'Right side, whole again.' },
    unlock: 'Both sides are ready. Now bring them together.'
  };

  var INTRO_LINES = [
    'Every new beginning starts with a single piece.',
    "Let's put something beautiful back together."
  ];

  // ------------------------------------------------------------------
  // Module state
  // ------------------------------------------------------------------
  var els = {};
  var wired = false;
  var globalBound = false;
  var L = null;             // current level runtime
  var drag = null;          // active drag
  var bound = [];           // per-level listeners [el, type, fn, opts]
  var timers = [];          // per-level timeouts
  var introTimers = [];
  var hintTimer = null;
  var resizeTimer = null;
  var paused = false;
  var zTop = 10;
  var lastPieceLineAt = 0;

  function $(id) { return document.getElementById(id); }
  function pick(arr) { return arr[Math.floor(Math.random() * arr.length)]; }
  function clamp(v, a, b) { return Math.max(a, Math.min(b, v)); }
  function norm(deg) { return ((deg % 360) + 360) % 360; }
  function sfx(name) { if (global.AudioSys) global.AudioSys.play(name); }

  function st() { return global.Minigames.state(GAME_KEY); }
  function save() { if (global.Storage && global.Storage.save) global.Storage.save(); }

  function later(fn, ms) {
    var id = setTimeout(function () {
      var i = timers.indexOf(id);
      if (i !== -1) timers.splice(i, 1);
      fn();
    }, ms);
    timers.push(id);
    return id;
  }
  function clearTimers() { timers.forEach(clearTimeout); timers = []; }
  function clearIntroTimers() { introTimers.forEach(clearTimeout); introTimers = []; }

  function listen(el, type, fn, opts) {
    el.addEventListener(type, fn, opts || false);
    bound.push([el, type, fn, opts || false]);
  }
  function unbindAll() {
    bound.forEach(function (b) { b[0].removeEventListener(b[1], b[2], b[3]); });
    bound = [];
  }

  function restartClass(el, cls) {
    if (!el) return;
    el.classList.remove(cls);
    void el.offsetWidth;
    el.classList.add(cls);
  }

  // ------------------------------------------------------------------
  // Elements (lazy / defensive: init() may run before the HTML exists)
  // ------------------------------------------------------------------
  function ensureEls() {
    if (els.screen && document.body.contains(els.screen)) return true;
    els.screen = $('screen-start-again');
    if (!els.screen) { els = {}; return false; }
    [
      'saStage', 'saHint', 'saToast', 'saCount', 'saLevelNum', 'saStageLabel', 'saSections', 'saLevelsBtn',
      'saExitBtn', 'saPauseBtn', 'saPauseOverlay', 'saResumeBtn', 'saRestartBtn', 'saQuitBtn',
      'saResultOverlay', 'saResultCard', 'saStartOverlay', 'saStartBtn', 'saStartLevelsBtn', 'saStartText',
      'saIntroOverlay', 'saIntroLine', 'saIntroSkip', 'saLevelsOverlay', 'saLevelGrid', 'saLevelsClose'
    ].forEach(function (id) { els[id] = $(id); });
    els.stageRow = els.screen.querySelector('.ktf-stage-row');
    wired = false;
    return !!els.saStage;
  }

  function onClick(el, fn) { if (el) el.onclick = fn; }

  function wire() {
    if (wired || !ensureEls()) return;
    wired = true;
    onClick(els.saExitBtn, quitGame);
    onClick(els.saPauseBtn, pauseGame);
    onClick(els.saResumeBtn, resumeGame);
    onClick(els.saRestartBtn, function () { sfx('click'); if (L) beginLevel(L.n); });
    onClick(els.saQuitBtn, quitGame);
    onClick(els.saLevelsBtn, function () { sfx('click'); openLevels(); });
    onClick(els.saLevelsClose, function () { sfx('back'); closeLevels(); });
    onClick(els.saStartBtn, function () {
      sfx('click');
      hideOverlay('saStartOverlay');
      var s = st();
      var lvl = clamp(s.currentLevel || 1, 1, TOTAL_LEVELS);
      if (!s.introSeen && lvl === 1) showIntro();
      else beginLevel(lvl);
    });
    onClick(els.saStartLevelsBtn, function () { sfx('click'); openLevels(); });
    onClick(els.saIntroSkip, function () { sfx('click'); finishIntro(); });

    if (!globalBound) {
      globalBound = true;
      window.addEventListener('resize', function () {
        clearTimeout(resizeTimer);
        resizeTimer = setTimeout(function () {
          if (!L || !els.screen || !els.screen.classList.contains('active')) return;
          if (drag) cancelDrag();
          layout();
        }, 120);
      });
    }
  }

  function showOverlay(id) { if (els[id]) els[id].classList.add('active'); }
  function hideOverlay(id) { if (els[id]) els[id].classList.remove('active'); }
  function hideAllOverlays() {
    ['saPauseOverlay', 'saResultOverlay', 'saStartOverlay', 'saIntroOverlay', 'saLevelsOverlay'].forEach(hideOverlay);
  }

  // ------------------------------------------------------------------
  // Toast + hint
  // ------------------------------------------------------------------
  function runToast(text) {
    var el = els.saToast || $('saToast');
    if (!el || !text) return;
    clearTimeout(el._toastTimer);
    el.textContent = text;
    el.classList.remove('show'); void el.offsetWidth; el.classList.add('show');
    el._toastTimer = setTimeout(function () { el.classList.remove('show'); }, 2600);
  }

  function showHint(text, ms) {
    var el = els.saHint;
    if (!el || !text) return;
    clearTimeout(hintTimer);
    el.textContent = text;
    el.classList.remove('show'); void el.offsetWidth; el.classList.add('show');
    hintTimer = setTimeout(function () { el.classList.remove('show'); }, ms || 2600);
  }

  function hideHint() {
    clearTimeout(hintTimer);
    if (els.saHint) els.saHint.classList.remove('show');
  }

  // ------------------------------------------------------------------
  // Level construction
  // ------------------------------------------------------------------
  function shuffle(a) {
    for (var i = a.length - 1; i > 0; i--) {
      var j = Math.floor(Math.random() * (i + 1));
      var t = a[i]; a[i] = a[j]; a[j] = t;
    }
    return a;
  }

  function makePiece(def, lines, level, isDistractor) {
    var poly = cutPiece(lines, def);
    var bb = bboxOf(poly);
    var rotatable = !isDistractor && (level.rotate || []).indexOf(def.id) !== -1;
    return {
      id: def.id,
      distractor: !!isDistractor,
      poly: poly,
      bb: bb,
      clip: clipPathFor(poly, bb),
      cen: centroidOf(poly),
      step: def.step || 0,
      section: def.section || null,
      rotatable: rotatable,
      rot: rotatable ? pick(START_ROTATIONS) : 0,
      placed: false,
      settled: false,
      // runtime layout (stage px)
      w: 0, h: 0, cx: 0, cy: 0, hx: 0, hy: 0, s: 1, trayScale: 1, tx: 0, ty: 0,
      el: null, rotEl: null, liftEl: null, shapeEl: null, badge: null
    };
  }

  function resetLevelState() {
    // Freeze-fix discipline: tear everything down FIRST.
    clearTimers();
    clearIntroTimers();
    if (drag) {
      try { if (drag.p && drag.p.el && drag.p.el.releasePointerCapture) drag.p.el.releasePointerCapture(drag.id); } catch (e) { /* already released */ }
    }
    drag = null;
    unbindAll();
    hideHint();
    paused = false;
    zTop = 10;
    if (L) L.pieces.forEach(function (p) { p.el = p.rotEl = p.liftEl = p.shapeEl = p.badge = null; });
    L = null;
    if (els.saStage) {
      els.saStage.innerHTML = '';
      els.saStage.style.removeProperty('--sa-grey');
      els.saStage.style.removeProperty('--sa-dim');
      els.saStage.style.removeProperty('--sa-progress');
    }
    els.board = els.tray = els.layer = els.fx = els.svg = null;
  }

  function beginLevel(n) {
    if (!ensureEls()) return;
    wire();
    resetLevelState();
    hideAllOverlays();

    n = clamp(Math.floor(n) || 1, 1, TOTAL_LEVELS);
    var def = LEVELS[n - 1];
    L = {
      n: n, def: def, pieces: [], real: [], distractors: [],
      placedCount: 0, complete: false, sectionsDone: {}, centerUnlocked: !def.sectioned,
      startedAt: Date.now(), layout: null
    };
    def.pieces.forEach(function (d) { var p = makePiece(d, def.lines, def, false); L.pieces.push(p); L.real.push(p); });
    (def.distractors || []).forEach(function (d) { var p = makePiece(d, def.lines, def, true); L.pieces.push(p); L.distractors.push(p); });

    buildStage();
    L.trayOrder = shuffle(L.pieces.slice());
    layout();
    buildPieces();
    updateProgress();
    updateSlots();
    updateHud();

    if (def.startHint) later(function () { showHint(def.startHint, 3400); }, 650);
  }

  function buildStage() {
    var stage = els.saStage;
    var tray = document.createElement('div');
    tray.className = 'sa-tray';
    tray.id = 'saTray';

    var board = document.createElement('div');
    board.className = 'sa-board';
    board.id = 'saBoard';
    var slotsSvg = '<svg class="sa-slots" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">' +
      '<defs><filter id="saGlow" x="-30%" y="-30%" width="160%" height="160%"><feGaussianBlur stdDeviation="1.1" result="b"/>' +
      '<feMerge><feMergeNode in="b"/><feMergeNode in="SourceGraphic"/></feMerge></filter></defs>' +
      '<polygon class="sa-ghost" points="' + HEART_POINTS + '"/>';
    L.real.forEach(function (p) {
      slotsSvg += '<polygon class="sa-slot' + (p.section ? ' sa-slot--' + p.section : '') + '" data-sa-slot="' + p.id + '" points="' +
        p.poly.map(function (q) { return q[0].toFixed(2) + ',' + q[1].toFixed(2); }).join(' ') + '"/>';
    });
    slotsSvg += '</svg>';
    board.innerHTML =
      '<div class="sa-board-glow"></div>' +
      '<div class="sa-halo"></div>' +
      slotsSvg +
      '<div class="sa-whole-wrap"><div class="sa-whole" style="clip-path:' + HEART_CLIP + ';-webkit-clip-path:' + HEART_CLIP + '"></div></div>';

    var layer = document.createElement('div');
    layer.className = 'sa-pieces';
    layer.id = 'saPieces';

    var fx = document.createElement('div');
    fx.className = 'sa-fx';
    fx.id = 'saFx';

    stage.appendChild(tray);
    stage.appendChild(board);
    stage.appendChild(layer);
    stage.appendChild(fx);

    els.tray = tray; els.board = board; els.layer = layer; els.fx = fx;
    els.svg = board.querySelector('svg');
    L.slotEls = {};
    L.real.forEach(function (p) { L.slotEls[p.id] = board.querySelector('[data-sa-slot="' + p.id + '"]'); });
  }

  function buildPieces() {
    L.trayOrder.forEach(function (p, i) {
      var el = document.createElement('div');
      el.className = 'sa-piece sa-piece--instant sa-piece--enter' +
        (p.distractor ? ' sa-piece--distractor' : '') +
        (p.rotatable ? ' sa-piece--rotatable' : '') +
        (p.section === 'center' && !L.centerUnlocked ? ' sa-piece--locked' : '');
      el.setAttribute('data-sa-piece', p.id);
      el.style.setProperty('--sa-delay', (i * 0.05).toFixed(2) + 's');

      var lift = document.createElement('div');
      lift.className = 'sa-piece-lift';
      var rot = document.createElement('div');
      rot.className = 'sa-piece-rot';
      var shape = document.createElement('div');
      shape.className = 'sa-piece-shape';
      shape.style.clipPath = p.clip;
      shape.style.webkitClipPath = p.clip;
      rot.appendChild(shape);
      lift.appendChild(rot);
      el.appendChild(lift);

      if (p.rotatable || (p.section === 'center' && !L.centerUnlocked)) {
        var badge = document.createElement('span');
        badge.className = 'sa-piece-badge' + (p.rotatable ? '' : ' sa-piece-badge--lock');
        badge.textContent = p.rotatable ? '↻' : '🔒';
        el.appendChild(badge);
        p.badge = badge;
      }

      p.el = el; p.liftEl = lift; p.rotEl = rot; p.shapeEl = shape;
      sizePiece(p);
      p.cx = p.hx; p.cy = p.hy; p.s = p.trayScale;
      applyPos(p);
      applyRot(p);
      els.layer.appendChild(el);

      listen(el, 'pointerdown', onPointerDown);
      listen(el, 'pointermove', onPointerMove);
      listen(el, 'pointerup', onPointerUp);
      listen(el, 'pointercancel', onPointerCancel);
      listen(el, 'lostpointercapture', onLostCapture);
      listen(el, 'contextmenu', preventDefault);
      listen(el, 'dragstart', preventDefault);
    });
    // Allow normal transitions once the pieces are in their starting spots.
    later(function () {
      if (!L) return;
      L.pieces.forEach(function (p) { if (p.el) p.el.classList.remove('sa-piece--instant'); });
    }, 40);
    later(function () {
      if (!L) return;
      L.pieces.forEach(function (p) { if (p.el) p.el.classList.remove('sa-piece--enter'); });
    }, 1100);
  }

  function preventDefault(e) { e.preventDefault(); }

  // ------------------------------------------------------------------
  // Layout (board + tray), resolution independent. Called on level start
  // and on resize; placed pieces follow their slots, tray pieces their cell.
  // ------------------------------------------------------------------
  function layout() {
    if (!L || !els.saStage) return;
    var stage = els.saStage;
    var W = stage.clientWidth, H = stage.clientHeight;
    if (W < 20 || H < 20) { W = W || 360; H = H || 640; }
    var stageRect = stage.getBoundingClientRect();
    var top = 104;
    if (els.stageRow) {
      var rr = els.stageRow.getBoundingClientRect();
      if (rr.height > 0) top = rr.bottom - stageRect.top + 14;
    }
    var bottomPad = 18;
    var hintSpace = 36;
    var S, bx, by, tray;
    var landscape = W > H * 1.15 && W > 560;
    if (landscape) {
      S = Math.min(H - top - bottomPad - hintSpace, W * 0.46, 440);
      S = Math.max(S, 150);
      bx = Math.max(16, W * 0.27 - S / 2);
      by = top + 2;
      var tx = bx + S + 24;
      tray = { x: tx, y: top, w: Math.max(140, W - tx - 16), h: Math.max(140, H - top - bottomPad) };
    } else {
      var availH = H - top - bottomPad;
      S = Math.min(W - 40, availH * 0.54, 400);
      var minTray = 150;
      if (availH - S - hintSpace < minTray) S = availH - hintSpace - minTray;
      S = Math.max(S, 150);
      bx = (W - S) / 2;
      by = top + 2;
      var ty = by + S + hintSpace;
      tray = { x: 14, y: ty, w: W - 28, h: Math.max(110, H - ty - bottomPad) };
    }
    L.layout = { W: W, H: H, S: S, bx: bx, by: by, tray: tray, landscape: landscape };

    placeBox(els.board, bx, by, S, S);
    placeBox(els.fx, bx, by, S, S);
    placeBox(els.tray, tray.x, tray.y, tray.w, tray.h);
    if (els.saHint) {
      els.saHint.style.left = (stageRect.left - els.screen.getBoundingClientRect().left + bx + S / 2) + 'px';
      els.saHint.style.top = (stageRect.top - els.screen.getBoundingClientRect().top + by + S + 4) + 'px';
    }

    // Tray grid: pick the column count that gives the biggest square cells.
    var n = L.trayOrder.length;
    var best = { cols: 1, rows: n, cell: 0 };
    for (var cols = 1; cols <= n; cols++) {
      var rows = Math.ceil(n / cols);
      var cell = Math.min(tray.w / cols, tray.h / rows);
      if (cell > best.cell) best = { cols: cols, rows: rows, cell: cell };
    }
    var cw = tray.w / best.cols, ch = tray.h / best.rows;
    L.cells = [];
    L.trayOrder.forEach(function (p, i) {
      var r = Math.floor(i / best.cols), c = i % best.cols;
      var inRow = Math.min(best.cols, n - r * best.cols);
      var rowOffset = (best.cols - inRow) * cw / 2; // centre a short last row
      var cellCx = tray.x + rowOffset + c * cw + cw / 2;
      var cellCy = tray.y + r * ch + ch / 2;
      if (p._jx == null) { p._jx = (Math.random() - 0.5) * 0.12; p._jy = (Math.random() - 0.5) * 0.12; }
      p.cellCx = cellCx; p.cellCy = cellCy; p.cellW = cw; p.cellH = ch;
      p.hx = cellCx + p._jx * cw;
      p.hy = cellCy + p._jy * ch;
    });

    L.pieces.forEach(function (p) {
      sizePiece(p);
      if (!p.el) return;
      if (p.placed) { p.cx = p.tx; p.cy = p.ty; p.s = 1; }
      else if (!p.dismissed) { p.cx = p.hx; p.cy = p.hy; p.s = p.trayScale; }
      p.el.classList.add('sa-piece--instant');
      applyPos(p);
    });
    later(function () {
      if (!L) return;
      L.pieces.forEach(function (p) { if (p.el) p.el.classList.remove('sa-piece--instant'); });
    }, 40);
  }

  function placeBox(el, x, y, w, h) {
    if (!el) return;
    el.style.left = x + 'px'; el.style.top = y + 'px';
    el.style.width = w + 'px'; el.style.height = h + 'px';
  }

  function sizePiece(p) {
    var lay = L.layout;
    var S = lay.S;
    p.w = p.bb.w / 100 * S;
    p.h = p.bb.h / 100 * S;
    p.tx = lay.bx + (p.bb.x + p.bb.w / 2) / 100 * S;
    p.ty = lay.by + (p.bb.y + p.bb.h / 2) / 100 * S;
    var maxDim = Math.max(p.w, p.h) * (p.rotatable ? 1.15 : 1);
    var fit = (Math.min(p.cellW || 120, p.cellH || 120) * 0.84) / maxDim;
    p.trayScale = clamp(fit, 0.34, 0.92);
    if (p.el) {
      p.el.style.width = p.w + 'px';
      p.el.style.height = p.h + 'px';
      p.shapeEl.style.backgroundSize = S + 'px ' + S + 'px';
      p.shapeEl.style.backgroundPosition = (-p.bb.x / 100 * S) + 'px ' + (-p.bb.y / 100 * S) + 'px';
      p.el.style.setProperty('--sa-from', String(p.trayScale));
      if (p.badge) {
        p.badge.style.left = ((p.cen[0] - p.bb.x) / p.bb.w * 100) + '%';
        p.badge.style.top = ((p.cen[1] - p.bb.y) / p.bb.h * 100) + '%';
      }
    }
  }

  function applyPos(p) {
    if (!p.el) return;
    p.el.style.transform = 'translate3d(' + (p.cx - p.w / 2).toFixed(1) + 'px,' + (p.cy - p.h / 2).toFixed(1) + 'px,0) scale(' + p.s.toFixed(3) + ')';
    if (p.badge) p.badge.style.transform = 'translate(-50%,-50%) scale(' + (1 / Math.max(0.2, p.s)).toFixed(3) + ')';
  }

  function applyRot(p) {
    if (p.rotEl) p.rotEl.style.transform = 'rotate(' + p.rot + 'deg)';
  }

  // ------------------------------------------------------------------
  // Rules
  // ------------------------------------------------------------------
  function groupOf(p) { return L.def.sectioned ? p.section : 'all'; }

  function minStep(group) {
    var m = Infinity;
    L.real.forEach(function (q) { if (!q.placed && groupOf(q) === group && q.step < m) m = q.step; });
    return m;
  }

  function sideComplete(side) {
    return L.real.every(function (q) { return q.section !== side || q.placed; });
  }

  function sidesComplete() { return sideComplete('left') && sideComplete('right'); }

  function blockReason(p, ignoreRotation) {
    if (p.distractor) return 'distractor';
    if (p.section === 'center' && !L.centerUnlocked) return 'locked';
    if (L.def.ordered && p.step > minStep(groupOf(p))) return 'order';
    if (!ignoreRotation && norm(p.rot) !== 0) return 'rotation';
    return null;
  }

  function orderHint(p) {
    var g = groupOf(p);
    var hints = (L.def.stepHints && L.def.stepHints[g]) || [];
    return hints[minStep(g)] || 'Not this one yet. Something else comes first.';
  }

  function snapThreshold() {
    var S = L.layout.S;
    return Math.max(30, S * (L.def.guide ? 0.16 : 0.12));
  }

  function nearestOpenSlot(cx, cy, maxDist) {
    var best = null, bestD = maxDist;
    L.real.forEach(function (q) {
      if (q.placed) return;
      var d = Math.hypot(cx - q.tx, cy - q.ty);
      if (d <= bestD) { bestD = d; best = q; }
    });
    return best;
  }

  // ------------------------------------------------------------------
  // Pointer handling
  // ------------------------------------------------------------------
  function pieceFromEl(el) {
    if (!L) return null;
    for (var i = 0; i < L.pieces.length; i++) if (L.pieces[i].el === el) return L.pieces[i];
    return null;
  }

  function toStage(e) {
    var r = els.saStage.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top };
  }

  function onPointerDown(e) {
    if (!L || L.complete || paused || drag) return;
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    var p = pieceFromEl(e.currentTarget);
    if (!p || p.placed || p.dismissed) return;
    e.preventDefault();
    if (p.section === 'center' && !L.centerUnlocked) {
      restartClass(p.el, 'sa-piece--tap');
      showHint(HINTS.locked);
      sfx('back');
      return;
    }
    try { p.el.setPointerCapture(e.pointerId); } catch (err) { /* capture unsupported */ }
    var pt = toStage(e);
    drag = { p: p, id: e.pointerId, sx: pt.x, sy: pt.y, ox: pt.x - p.cx, oy: pt.y - p.cy, t: Date.now(), moved: false };
  }

  function onPointerMove(e) {
    if (!drag || e.pointerId !== drag.id || !L) return;
    var p = drag.p;
    var pt = toStage(e);
    if (!drag.moved) {
      if (Math.hypot(pt.x - drag.sx, pt.y - drag.sy) < 7) return;
      drag.moved = true;
      liftPiece(p);
    }
    e.preventDefault();
    var lay = L.layout;
    p.cx = clamp(pt.x - drag.ox, 8, lay.W - 8);
    p.cy = clamp(pt.y - drag.oy, 8, lay.H - 8);
    applyPos(p);
    updateNearSlot(p);
  }

  function onPointerUp(e) {
    if (!drag || e.pointerId !== drag.id) return;
    var d = drag;
    drag = null;
    try { d.p.el.releasePointerCapture(e.pointerId); } catch (err) { /* ignore */ }
    clearNearSlot();
    if (!L || L.complete) return;
    if (!d.moved) {
      if (Date.now() - d.t < 500) onTap(d.p);
      return;
    }
    dropPiece(d.p);
  }

  function onPointerCancel(e) {
    if (!drag || e.pointerId !== drag.id) return;
    cancelDrag();
  }

  function onLostCapture(e) {
    // Some browsers drop capture without a pointerup (e.g. app switch).
    if (!drag || e.pointerId !== drag.id) return;
    later(function () { if (drag && drag.id === e.pointerId) cancelDrag(); }, 0);
  }

  function cancelDrag() {
    if (!drag) return;
    var p = drag.p, moved = drag.moved;
    try { p.el.releasePointerCapture(drag.id); } catch (err) { /* ignore */ }
    drag = null;
    clearNearSlot();
    if (moved && L && !p.placed) springHome(p, false);
  }

  function liftPiece(p) {
    p.el.style.zIndex = String(++zTop);
    p.el.classList.remove('sa-piece--returning', 'sa-piece--enter', 'sa-piece--tap');
    p.el.classList.add('sa-piece--lifted');
    p.s = 1;
    applyPos(p);
    sfx('click');
    if (L.def.guide && !p.distractor && L.slotEls[p.id]) L.slotEls[p.id].classList.add('sa-slot--match');
  }

  var nearSlotEl = null;
  function updateNearSlot(p) {
    var q = nearestOpenSlot(p.cx, p.cy, snapThreshold());
    var el = q ? L.slotEls[q.id] : null;
    if (el === nearSlotEl) return;
    if (nearSlotEl) nearSlotEl.classList.remove('sa-slot--near');
    nearSlotEl = el;
    if (el) el.classList.add('sa-slot--near');
  }
  function clearNearSlot() {
    if (nearSlotEl) nearSlotEl.classList.remove('sa-slot--near');
    nearSlotEl = null;
    if (L && L.slotEls) Object.keys(L.slotEls).forEach(function (k) { L.slotEls[k].classList.remove('sa-slot--match'); });
  }

  function onTap(p) {
    if (p.rotatable) {
      p.rot += 45;
      applyRot(p);
      sfx('swap');
      restartClass(p.el, 'sa-piece--tap');
      return;
    }
    restartClass(p.el, 'sa-piece--tap');
  }

  function inTray(x, y) {
    var t = L.layout.tray;
    return x >= t.x && x <= t.x + t.w && y >= t.y && y <= t.y + t.h;
  }

  function dropPiece(p) {
    var thr = snapThreshold();
    if (p.distractor) {
      if (nearestOpenSlot(p.cx, p.cy, thr * 1.1)) {
        springHome(p, true);
        showHint(pick(HINTS.distractor));
      } else {
        settleOrReturn(p);
      }
      return;
    }
    var d = Math.hypot(p.cx - p.tx, p.cy - p.ty);
    if (d <= thr) {
      var why = blockReason(p, false);
      if (!why) { snapPiece(p); return; }
      springHome(p, true);
      if (why === 'locked') showHint(HINTS.locked);
      else if (why === 'order') showHint(orderHint(p));
      else if (why === 'rotation') showHint(pick(HINTS.rotation));
      return;
    }
    var other = nearestOpenSlot(p.cx, p.cy, thr);
    if (other && other !== p) {
      springHome(p, true);
      if (L.n >= 2) showHint(pick(HINTS.wrongSlot), 2000);
      return;
    }
    settleOrReturn(p);
  }

  // A piece let go of inside the tray simply stays where it was put, so
  // the player can arrange their own workspace; anywhere else, it returns.
  function settleOrReturn(p) {
    if (inTray(p.cx, p.cy)) {
      var t = L.layout.tray;
      p.hx = clamp(p.cx, t.x + 10, t.x + t.w - 10);
      p.hy = clamp(p.cy, t.y + 10, t.y + t.h - 10);
    }
    springHome(p, false);
  }

  function springHome(p, reject) {
    if (!p.el) return;
    p.el.classList.remove('sa-piece--lifted', 'sa-piece--snapping');
    p.cx = p.hx; p.cy = p.hy; p.s = p.trayScale;
    applyPos(p);
    if (reject) {
      restartClass(p.el, 'sa-piece--returning');
      sfx('back');
    }
  }

  function snapPiece(p, opts) {
    opts = opts || {};
    p.placed = true;
    p.el.classList.remove('sa-piece--lifted', 'sa-piece--returning', 'sa-piece--tap', 'sa-piece--enter');
    p.el.classList.add('sa-piece--snapping');
    p.el.style.zIndex = '4';
    p.cx = p.tx; p.cy = p.ty; p.s = 1;
    applyPos(p);
    L.placedCount++;
    var slot = L.slotEls[p.id];
    if (slot) slot.classList.add('sa-slot--filled');
    updateProgress();
    updateSlots();
    updateHud();
    later(function () { settlePiece(p, opts); }, opts.fast ? 60 : 340);
  }

  function settlePiece(p, opts) {
    if (!L || !p.el) return;
    p.settled = true;
    p.el.classList.remove('sa-piece--snapping');
    p.el.classList.add('sa-piece--placed');
    p.el.style.zIndex = '2';
    var S = L.layout.S;
    if (!opts.silent) {
      if (global.AudioSys && global.AudioSys.playMatch) global.AudioSys.playMatch(L.placedCount - 1);
      else sfx('match');
    }
    spawnSparks(p.cen[0] / 100 * S, p.cen[1] / 100 * S, opts.silent ? 3 : 8, S * 0.16, false);

    var allDone = L.real.every(function (q) { return q.settled; });
    if (allDone) { later(completeLevel, 260); return; }

    var announced = checkSections(opts);
    if (!announced && !opts.silent && Date.now() - lastPieceLineAt > 6000 && Math.random() < 0.15) {
      lastPieceLineAt = Date.now();
      runToast(pick(PIECE_LINES));
    }
  }

  function checkSections(opts) {
    if (!L.def.sectioned) return false;
    var announced = false;
    ['left', 'right'].forEach(function (side) {
      if (!L.sectionsDone[side] && sideComplete(side)) {
        L.sectionsDone[side] = true;
        if (!opts.silent && !sidesComplete()) { showHint(HINTS.sectionDone[side], 2200); announced = true; }
        pulseSection(side);
      }
    });
    if (!L.centerUnlocked && sidesComplete()) {
      L.centerUnlocked = true;
      L.real.forEach(function (q) {
        if (q.section !== 'center' || !q.el) return;
        q.el.classList.remove('sa-piece--locked');
        restartClass(q.el, 'sa-piece--unlocking');
        if (q.badge && !q.rotatable) { q.badge.remove(); q.badge = null; }
      });
      updateSlots();
      if (!opts.silent) { showHint(HINTS.unlock, 3000); sfx('special'); }
      announced = true;
    }
    updateProgress();
    return announced;
  }

  function pulseSection(side) {
    L.real.forEach(function (q) {
      if (q.section === side && q.el) restartClass(q.el, 'sa-piece--section-glow');
    });
  }

  // ------------------------------------------------------------------
  // HUD / slots / warmth
  // ------------------------------------------------------------------
  function updateHud() {
    if (!L) return;
    if (els.saCount) els.saCount.textContent = L.placedCount + '/' + L.real.length;
    if (els.saLevelNum) els.saLevelNum.textContent = 'Lv ' + L.n;
    // Sectioned levels show the Left/Right progress chip instead of a subtitle.
    if (els.saStageLabel) els.saStageLabel.textContent = 'Level ' + L.n + (L.def.sectioned ? '' : ' · ' + L.def.sub);
  }

  function updateProgress() {
    if (!L) return;
    var frac = L.real.length ? L.placedCount / L.real.length : 0;
    var s = els.saStage;
    if (s) {
      // The greyed tray warms up as the heart comes back together.
      s.style.setProperty('--sa-grey', (0.92 - 0.42 * frac).toFixed(3));
      s.style.setProperty('--sa-dim', (0.78 + 0.12 * frac).toFixed(3));
      s.style.setProperty('--sa-progress', frac.toFixed(3));
    }
    if (els.saSections) {
      if (L.def.sectioned) {
        var html = ['left', 'right'].map(function (side) {
          var all = L.real.filter(function (q) { return q.section === side; });
          var done = all.filter(function (q) { return q.placed; }).length;
          var label = side === 'left' ? 'Left' : 'Right';
          return '<span class="' + (done === all.length ? 'sa-sec-done' : '') + '">' + label + ' ' + done + '/' + all.length + '</span>';
        }).join(' · ');
        els.saSections.innerHTML = html;
      } else {
        els.saSections.innerHTML = '';
      }
    }
  }

  function updateSlots() {
    if (!L || !L.slotEls) return;
    L.real.forEach(function (p) {
      var el = L.slotEls[p.id];
      if (!el) return;
      var next = !p.placed && !blockReason(p, true);
      el.classList.toggle('sa-slot--next', next);
      el.classList.toggle('sa-slot--locked', !p.placed && !next);
      if (next) el.setAttribute('filter', 'url(#saGlow)'); else el.removeAttribute('filter');
    });
  }

  // ------------------------------------------------------------------
  // Particles (DOM, CSS-animated, scoped to the board fx layer)
  // ------------------------------------------------------------------
  var SPARK_GLYPHS = ['✦', '✧', '♥', '•'];
  var SPARK_COLORS = ['#ff9e6d', '#fff6ef', '#ff5d8f', '#ffb199', '#c9a7ff'];

  function spawnSparks(x, y, count, spread, big) {
    if (!els.fx) return;
    for (var i = 0; i < count; i++) {
      var s = document.createElement('span');
      s.className = 'sa-spark';
      var ang = Math.random() * Math.PI * 2;
      var dist = spread * (0.45 + Math.random() * 0.75);
      var dur = (big ? 1.1 : 0.75) + Math.random() * (big ? 0.9 : 0.4);
      var delay = big ? Math.random() * 0.35 : Math.random() * 0.08;
      s.textContent = pick(SPARK_GLYPHS);
      s.style.left = x + 'px';
      s.style.top = y + 'px';
      s.style.setProperty('--dx', (Math.cos(ang) * dist).toFixed(1) + 'px');
      s.style.setProperty('--dy', (Math.sin(ang) * dist - (big ? 10 : 4)).toFixed(1) + 'px');
      s.style.setProperty('--sz', ((big ? 11 : 8) + Math.random() * (big ? 12 : 7)).toFixed(1) + 'px');
      s.style.setProperty('--t', dur.toFixed(2) + 's');
      s.style.setProperty('--d', delay.toFixed(2) + 's');
      s.style.setProperty('--rot', Math.round((Math.random() - 0.5) * 240) + 'deg');
      s.style.color = pick(SPARK_COLORS);
      els.fx.appendChild(s);
      (function (node, life) { later(function () { if (node.parentNode) node.parentNode.removeChild(node); }, life); })(s, (dur + delay) * 1000 + 120);
    }
  }

  function spawnRing(delay, big) {
    if (!els.fx) return;
    var r = document.createElement('span');
    r.className = 'sa-ring' + (big ? ' sa-ring--big' : '');
    r.style.animationDelay = (delay || 0) + 's';
    els.fx.appendChild(r);
    later(function () { if (r.parentNode) r.parentNode.removeChild(r); }, (delay || 0) * 1000 + 1700);
  }

  // ------------------------------------------------------------------
  // Completion
  // ------------------------------------------------------------------
  function completeLevel() {
    if (!L || L.complete) return;
    L.complete = true;
    if (drag) cancelDrag();
    hideHint();
    var n = L.n;
    var finale = !!L.def.finale;
    var S = L.layout.S;

    // Distractors drift away quietly.
    L.distractors.forEach(function (p) {
      if (!p.el) return;
      p.dismissed = true;
      p.cy += 40;
      p.el.classList.remove('sa-piece--lifted');
      p.el.classList.add('sa-piece--dismiss');
      applyPos(p);
    });

    // Become whole: the seamless heart appears beneath the placed pieces,
    // the pieces dissolve into it (seams vanish), and the board blooms.
    els.board.classList.add('sa-board--whole');
    if (finale) els.board.classList.add('sa-board--finale');
    L.real.forEach(function (p) { if (p.el) p.el.classList.add('sa-piece--fade'); });

    sfx('reunite');
    later(function () {
      spawnRing(0, finale);
      spawnSparks(S / 2, S * 0.52, finale ? 34 : 18, S * (finale ? 0.78 : 0.6), true);
      if (finale) { spawnRing(0.35, true); spawnRing(0.75, false); }
    }, 330);
    if (finale) {
      later(function () { spawnSparks(S / 2, S * 0.5, 26, S * 0.9, true); }, 1300);
      later(function () {
        if (global.Animations) {
          global.Animations.celebrate('Whole again 💗', 'Every piece, right where it belongs.', { sound: 'unlock', duration: 3000 });
          global.Animations.confettiBurst(70);
        }
      }, 900);
    } else {
      later(function () { sfx('levelWin'); if (global.Animations) global.Animations.confettiBurst(16); }, 520);
    }

    // Progress + persistence
    var s = st();
    var prevHigh = s.levelsCompleted || 0;
    var firstClear = n === (s.currentLevel || 1);
    global.Minigames.recordResult(GAME_KEY, 'levelsCompleted', n);
    if (firstClear && (s.currentLevel || 1) < TOTAL_LEVELS) s.currentLevel = n + 1;
    save();
    var points = firstClear ? 10 + n * 5 : 4;
    global.Minigames.awardLovePoints(points);
    L.pointsEarned = points;

    // Message priority: staged ladder > occasional shared line > nothing.
    var msg = null;
    if ((s.levelsCompleted || 0) > prevHigh) msg = global.Minigames.checkMessageUnlock(GAME_KEY, s.levelsCompleted);
    if (!msg && global.Messages && global.Messages.shouldShow(0.4)) msg = global.Messages.get('levelComplete');
    if (msg) later(function () { runToast(msg); }, finale ? 1700 : 800);

    later(showResult, finale ? 4200 : 2300);
  }

  function showResult() {
    if (!L || !els.saResultCard) return;
    var n = L.n;
    var last = n >= TOTAL_LEVELS;
    var card = els.saResultCard;
    card.innerHTML =
      '<div class="sa-result-heart' + (last ? ' sa-result-heart--finale' : '') + '">💗</div>' +
      '<h3>' + RESULT_TITLES[n - 1] + '</h3>' +
      '<p>' + RESULT_LINES[n - 1] + '</p>' +
      '<p class="sa-result-meta">Level ' + n + ' · ' + L.real.length + ' pieces · +' + (L.pointsEarned || 0) + ' love points</p>' +
      (last
        ? '<button class="btn btn-primary" id="saAgainBtn" type="button">Play Again</button>'
        : '<button class="btn btn-primary" id="saNextBtn" type="button">Next Level</button>' +
          '<button class="btn btn-ghost" id="saAgainBtn" type="button">Replay</button>') +
      '<button class="btn btn-ghost" id="saResultLevelsBtn" type="button">Choose Level</button>' +
      '<button class="btn btn-ghost" id="saBackBtn" type="button">Back to Sweet Games</button>';
    showOverlay('saResultOverlay');
    var next = $('saNextBtn');
    if (next) next.onclick = function () { sfx('click'); beginLevel(n + 1); };
    $('saAgainBtn').onclick = function () { sfx('click'); beginLevel(last ? 1 : n); };
    $('saResultLevelsBtn').onclick = function () { sfx('click'); openLevels(); };
    $('saBackBtn').onclick = quitGame;
  }

  // ------------------------------------------------------------------
  // Level select + intro + pause
  // ------------------------------------------------------------------
  function openLevels() {
    if (!ensureEls() || !els.saLevelGrid) return;
    var s = st();
    var cur = clamp(s.currentLevel || 1, 1, TOTAL_LEVELS);
    var grid = els.saLevelGrid;
    grid.innerHTML = '';
    for (var i = 1; i <= TOTAL_LEVELS; i++) {
      var b = document.createElement('button');
      b.type = 'button';
      b.className = 'level-btn' + (i > cur ? ' locked' : '') + (i === cur ? ' current' : '');
      b.textContent = i > cur ? '🔒' : String(i);
      b.setAttribute('aria-label', 'Level ' + i + (i > cur ? ' (locked)' : ''));
      (function (lvl, locked) {
        b.onclick = function () {
          if (locked) { sfx('back'); if (global.Animations) global.Animations.shake(b); return; }
          sfx('click');
          closeLevels();
          var s2 = st();
          if (lvl === 1 && !s2.introSeen) showIntro();
          else beginLevel(lvl);
        };
      })(i, i > cur);
      grid.appendChild(b);
    }
    if (L && !L.complete) paused = true;
    showOverlay('saLevelsOverlay');
  }

  function closeLevels() {
    hideOverlay('saLevelsOverlay');
    if (L && !L.complete) paused = false;
  }

  function showIntro() {
    resetLevelState();
    hideAllOverlays();
    var line = els.saIntroLine;
    if (!line) { finishIntro(); return; }
    showOverlay('saIntroOverlay');
    var i = 0;
    function show() {
      line.textContent = INTRO_LINES[i];
      line.style.animation = 'none'; void line.offsetWidth; line.style.animation = '';
    }
    show();
    introTimers.push(setTimeout(function () { i = 1; show(); }, 2500));
    introTimers.push(setTimeout(finishIntro, 5200));
  }

  function finishIntro() {
    clearIntroTimers();
    var s = st();
    if (!s.introSeen) { s.introSeen = true; save(); }
    hideOverlay('saIntroOverlay');
    beginLevel(1);
  }

  function pauseGame() {
    if (!L || L.complete) return;
    if (drag) cancelDrag();
    paused = true;
    sfx('click');
    showOverlay('saPauseOverlay');
  }

  function resumeGame() {
    paused = false;
    sfx('click');
    hideOverlay('saPauseOverlay');
  }

  function quitGame() {
    resetLevelState();
    hideAllOverlays();
    sfx('back');
    if (global.HSBus) global.HSBus.emit('nav', 'minigames-select');
  }

  // ------------------------------------------------------------------
  // Public API
  // ------------------------------------------------------------------
  var StartAgain = {
    init: function () {
      if (!ensureEls()) return;
      wire();
    },

    start: function () {
      if (!ensureEls()) return;
      wire();
      resetLevelState();
      hideAllOverlays();
      var s = st();
      var lvl = clamp(s.currentLevel || 1, 1, TOTAL_LEVELS);
      if (els.saStartText) {
        els.saStartText.textContent = (s.levelsCompleted || 0) > 0
          ? 'Pick up where you left off. Drag each piece home and watch the colour come back.'
          : 'Drag each piece back to its place and watch the colour return as the heart comes back together.';
      }
      if (els.saStartBtn) els.saStartBtn.textContent = lvl > 1 ? 'Continue · Level ' + lvl : 'Begin';
      if (els.saCount) els.saCount.textContent = '0/0';
      if (els.saLevelNum) els.saLevelNum.textContent = 'Lv ' + lvl;
      if (els.saStageLabel) els.saStageLabel.textContent = 'Level ' + lvl;
      if (els.saSections) els.saSections.innerHTML = '';
      showOverlay('saStartOverlay');
    },

    debugState: function () {
      var s = global.Minigames ? st() : null;
      if (!L) {
        return { active: false, paused: paused, listeners: bound.length, timers: timers.length, saved: s && { levelsCompleted: s.levelsCompleted, currentLevel: s.currentLevel, messagesSeen: s.messagesSeen, introSeen: !!s.introSeen } };
      }
      return {
        active: true,
        level: L.n,
        sub: L.def.sub,
        complete: L.complete,
        paused: paused,
        dragging: drag ? drag.p.id : null,
        placed: L.real.filter(function (p) { return p.placed; }).map(function (p) { return p.id; }),
        remaining: L.real.filter(function (p) { return !p.placed; }).map(function (p) { return p.id; }),
        distractors: L.distractors.map(function (p) { return p.id; }),
        rotations: L.pieces.filter(function (p) { return p.rotatable; }).map(function (p) { return { id: p.id, rot: norm(p.rot) }; }),
        centerUnlocked: L.centerUnlocked,
        pieceElements: els.layer ? els.layer.children.length : 0,
        listeners: bound.length,
        timers: timers.length,
        boardSize: L.layout ? Math.round(L.layout.S) : 0,
        saved: s && { levelsCompleted: s.levelsCompleted, currentLevel: s.currentLevel, messagesSeen: s.messagesSeen, timesPlayed: s.timesPlayed, introSeen: !!s.introSeen }
      };
    },

    __debugJumpToLevel: function (n) {
      if (!ensureEls()) return null;
      wire();
      beginLevel(n);
      return StartAgain.debugState();
    },

    // Places every remaining real piece in a legal order (fixing rotation),
    // which runs the full completion flow. For QA only.
    __debugSnapAll: function () {
      if (!L || L.complete) return false;
      if (drag) cancelDrag();
      var order = L.real.filter(function (p) { return !p.placed; }).sort(function (a, b) {
        var ca = a.section === 'center' ? 1 : 0, cb = b.section === 'center' ? 1 : 0;
        return ca - cb || a.step - b.step;
      });
      L.centerUnlocked = true;
      order.forEach(function (p, i) {
        p.rot = Math.ceil(p.rot / 360) * 360;
        applyRot(p);
        if (p.el) p.el.classList.remove('sa-piece--locked');
        later(function () { if (L && !p.placed) snapPiece(p, { silent: true, fast: true }); }, i * 90);
      });
      return true;
    },

    // Stage-space centres/targets so automated tests can synthesize drags.
    __debugTargets: function () {
      if (!L || !els.saStage) return null;
      var r = els.saStage.getBoundingClientRect();
      return L.pieces.map(function (p) {
        return {
          id: p.id, distractor: p.distractor, placed: p.placed, rotation: norm(p.rot), rotatable: p.rotatable,
          section: p.section, step: p.step,
          client: { x: r.left + p.cx, y: r.top + p.cy },
          target: p.distractor ? null : { x: r.left + p.tx, y: r.top + p.ty }
        };
      });
    }
  };

  global.StartAgain = StartAgain;
})(window);
