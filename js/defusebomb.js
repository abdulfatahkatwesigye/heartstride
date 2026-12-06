/* ==========================================================================
   Heartstride - defusebomb.js
   Defuse the Love Bomb: a playful, deliberately NOT scary logic-puzzle game.
   The "bomb" is a plush, stitched heart with a wiggly little fuse and a
   glowing countdown screen on its tummy. Seven hand-authored levels combine
   three small deterministic puzzle types under one shared countdown:

     - wires   : cut exactly one cord, chosen by eliminating with the clues
     - lock    : a number-wheel combination, every digit derived on screen
     - pattern : a Simon-says sequence of colored pad flashes to repeat

   Fairness rules: every answer is derivable from what is on screen (the
   wire answer is COMPUTED from the clue tests at load, and flagged in the
   console if a clue set is ever not uniquely solvable), mistakes only cost
   a few seconds and highlight the clue that explains why, the clock freezes
   while a pattern is playing or a step is transitioning, and only the very
   last cut of level 7 can end the attempt early (that level only).

   Same module/API shape as heartdodge.js / keeptheflame.js. All DOM ids and
   classes this game invents are prefixed with db / db-.
   ========================================================================== */

(function (global) {
  'use strict';

  var GAME_KEY = 'defuseBomb';
  var SCREEN_ID = 'screen-defuse-bomb';
  var PENALTY_MS = 5000;
  var REPLAY_COST_MS = 3000;
  var LOW_TIME_MS = 10000;

  // ------------------------------------------------------------------
  // Palette: wire / pad colors. Each has an icon + name so nothing ever
  // depends on color perception alone.
  // ------------------------------------------------------------------
  var COLORS = {
    rose: { name: 'Rose', icon: '🌹', c: '#ff5d8f', l: '#ffb8cf', d: '#c93a6b' },
    gold: { name: 'Gold', icon: '☀️', c: '#ffd166', l: '#fff0c2', d: '#d99b2b' },
    blue: { name: 'Blue', icon: '💧', c: '#7fd4ff', l: '#d6f2ff', d: '#3a9ad6' },
    mint: { name: 'Mint', icon: '🍃', c: '#7ee0b5', l: '#d4f8e7', d: '#3aa97c' },
    lilac: { name: 'Lilac', icon: '💜', c: '#c9a7ff', l: '#eee3ff', d: '#8d67d6' }
  };
  var PADS = ['rose', 'gold', 'blue', 'mint'];
  // Each pad has its own (existing) SFX so the pattern can be remembered by ear too.
  var PAD_SOUNDS = { rose: 'heart', gold: 'collect', blue: 'swap', mint: 'jump' };
  var ORDINALS = ['1st', '2nd', '3rd', '4th', '5th'];

  // ------------------------------------------------------------------
  // Clue tests for wire steps: test(index, wires) -> true if that wire
  // is still allowed by the clue. The correct wire is whatever single
  // index passes every clue (computed in prepareLevels()).
  // ------------------------------------------------------------------
  function notColor(c) { return function (i, w) { return w[i] !== c; }; }
  function isColor(c) { return function (i, w) { return w[i] === c; }; }
  function notPos(p) { return function (i) { return i !== p; }; }
  function isMiddle() { return function (i, w) { return w.length % 2 === 1 && i === (w.length - 1) / 2; }; }
  function nextTo(c) { return function (i, w) { return w[i] !== c && (w[i - 1] === c || w[i + 1] === c); }; }
  function belowColor(c) { return function (i, w) { var p = w.indexOf(c); return p !== -1 && i > p; }; }

  var L5_SEQ = ['rose', 'blue', 'rose', 'gold'];
  var L6_SEQ = ['mint', 'gold', 'rose'];
  var L7_SEQ = ['blue', 'rose', 'gold', 'mint', 'rose'];

  // ------------------------------------------------------------------
  // The seven levels. Wires are numbered #1 (top) downward on screen.
  // ------------------------------------------------------------------
  var LEVELS = [
    {
      title: 'First Snip', time: 60, blurb: 'One clue, two wires. A gentle warm-up.',
      steps: [
        { type: 'wires', wires: ['gold', 'rose'], clues: [
          { text: "Don't cut the wire that's <b>golden like sunshine</b> ☀️. Cut the <b>other</b> one.", test: notColor('gold') }
        ] }
      ]
    },
    {
      title: 'Read Carefully', time: 60, blurb: 'Read the clue, not just the colors.',
      steps: [
        { type: 'wires', wires: ['rose', 'mint', 'blue'], clues: [
          { text: 'Rose is lovely, but ignore the colors this time. Cut the wire in the <b>middle</b>.', test: isMiddle() }
        ] }
      ]
    },
    {
      title: 'Two Clues', time: 65, blurb: "Two clues. Each one alone isn't enough.",
      steps: [
        { type: 'wires', wires: ['rose', 'blue', 'gold', 'blue'], clues: [
          { text: "It's <b>not blue</b>.", test: notColor('blue') },
          { text: "It's <b>not the first wire</b> (#1, the top one).", test: notPos(0) }
        ] }
      ]
    },
    {
      title: 'The Little Lock', time: 80, blurb: 'Crack the little lock first, then cut.',
      steps: [
        { type: 'lock', code: [4, 7, 6], card: '💗 💗 💗 💗', clues: [
          { text: '<b>1st digit:</b> count the hearts on the card above.' },
          { text: '<b>2nd digit:</b> how many days a week I think about you. (All of them.)' },
          { text: '<b>3rd digit:</b> 10 minus the 1st digit.' }
        ] },
        { type: 'wires', wires: ['blue', 'gold', 'lilac', 'rose', 'mint'], clues: [
          { text: "It's right <b>next to the gold</b> wire.", test: nextTo('gold') },
          { text: "It's <b>not blue</b>.", test: notColor('blue') }
        ] }
      ]
    },
    {
      title: 'Follow My Lead', time: 80, blurb: 'Watch the pattern, repeat it, then cut.',
      steps: [
        { type: 'pattern', seq: L5_SEQ, clues: [
          { text: 'Watch the pads light up, then tap them back in the <b>same order</b>. The clock waits while it plays.' }
        ] },
        { type: 'wires', wires: ['rose', 'gold', 'blue'], clues: [
          { text: 'Cut the wire that matches the <b>last color</b> of the pattern you just repeated.', test: isColor(L5_SEQ[L5_SEQ.length - 1]), recap: true }
        ] }
      ]
    },
    {
      title: 'All Together Now', time: 90, blurb: 'A code, a pattern and a wire, one countdown.',
      steps: [
        { type: 'lock', code: [5, 2], card: '⭐ ⭐ ⭐ ⭐ ⭐', clues: [
          { text: '<b>1st digit:</b> count the stars on the card above.' },
          { text: '<b>2nd digit:</b> the 1st digit minus 3.' }
        ] },
        { type: 'pattern', seq: L6_SEQ, clues: [
          { text: 'Three flashes. Watch, then repeat them in the <b>same order</b>.' }
        ] },
        { type: 'wires', wires: ['rose', 'blue', 'mint', 'gold'], clues: [
          { text: "It's somewhere <b>below the blue</b> wire.", test: belowColor('blue') },
          { text: "It's <b>not gold</b>.", test: notColor('gold') }
        ] }
      ]
    },
    {
      title: 'The Big One', time: 95, blurb: 'The finale. Everything, all at once. Breathe.',
      steps: [
        { type: 'pattern', seq: L7_SEQ, clues: [
          { text: 'Five flashes this time. Watch closely, then repeat them in the <b>same order</b>.' }
        ] },
        { type: 'lock', code: [3, L7_SEQ.length, 3 + L7_SEQ.length, 2], card: '💗 ⭐ 💗 ⭐ ⭐ 💗', clues: [
          { text: '<b>1st digit:</b> count only the <b>hearts</b> on the card above.' },
          { text: '<b>2nd digit:</b> how many flashes were in the pattern you just repeated.', recap: true },
          { text: '<b>3rd digit:</b> 1st digit + 2nd digit.' },
          { text: '<b>4th digit:</b> how many of us are in this story. (You + me.)' }
        ] },
        { type: 'wires', final: true, wires: ['gold', 'rose', 'blue', 'rose', 'mint'], clues: [
          { text: "It's <b>not rose</b>.", test: notColor('rose') },
          { text: "It's <b>not the middle</b> wire (#3).", test: notPos(2) },
          { text: "It <b>isn't gold</b>.", test: notColor('gold') }
        ] }
      ]
    }
  ];

  var STEP_LABELS = { wires: '✂️ Wire', lock: '🔢 Code', pattern: '🎵 Pattern' };

  var INTRO_LINES = [
    "Don't panic. It's a love bomb, so really it's more of a feelings bomb. Worst case, it goes off and you feel very loved. 💣💗",
    'Read the clues, crack the little locks, cut the right wire. Every answer is right there on screen. No guessing, ever.'
  ];

  // Small original lines for the lighter in-puzzle moments. The staged
  // ladder (Minigames.checkMessageUnlock) and Messages.get() cover the
  // bigger beats; these only fill the gaps.
  var LINES = {
    lockOpen: ['Click. That lock never stood a chance. 🔓', 'Code cracked. The bomb is starting to look a little shy. 😳'],
    patternDone: ['Perfect rhythm. Were you secretly practicing? 🎶', 'Copied it perfectly. Show-off. 😏'],
    mistake: ['Decoy wire energy. Honestly, rude of it. 🙄', "Not that one, but now you know. That's progress.", "Deep breath. The clues didn't change, and you've still got this."],
    lowTime: 'Ten seconds. Breathe. The clues are right where you left them. 💗',
    finalStep: 'Last wire. No do-overs on this one, so read every clue. 🎀',
    flawless: 'Zero mistakes. Showing off a little, are we? 😏'
  };

  // ------------------------------------------------------------------
  // Module state
  // ------------------------------------------------------------------
  var els = null;
  var G = null;
  var tickId = null;
  var lastTick = 0;
  var pending = [];
  var introIdx = 0;
  var validationReport = [];

  function $(id) { return document.getElementById(id); }
  function sfx(name) { if (global.AudioSys) global.AudioSys.play(name); }
  function pick(arr) { return arr[Math.floor(Math.random() * arr.length)]; }
  function anim(fn, el) { if (global.Animations && el) global.Animations[fn](el); }

  // ------------------------------------------------------------------
  // Level data validation: computes each wire step's answer from its
  // clue tests so the data can never silently drift out of being
  // uniquely solvable.
  // ------------------------------------------------------------------
  function prepareLevels() {
    var report = [];
    LEVELS.forEach(function (lv, li) {
      lv.steps.forEach(function (st, si) {
        if (st.type === 'wires') {
          var cands = [];
          st.wires.forEach(function (_, i) {
            if (st.clues.every(function (c) { return c.test(i, st.wires); })) cands.push(i);
          });
          st.answer = cands.length === 1 ? cands[0] : -1;
          if (cands.length !== 1) report.push('Level ' + (li + 1) + ' step ' + (si + 1) + ': ' + cands.length + ' wires satisfy every clue');
        } else if (st.type === 'lock') {
          if (st.clues.length !== st.code.length) report.push('Level ' + (li + 1) + ' step ' + (si + 1) + ': digit/clue count mismatch');
          st.code.forEach(function (d) { if (d < 0 || d > 9) report.push('Level ' + (li + 1) + ': digit out of range ' + d); });
        } else if (st.type === 'pattern') {
          st.seq.forEach(function (c) { if (PADS.indexOf(c) === -1) report.push('Level ' + (li + 1) + ': unknown pad ' + c); });
        }
      });
    });
    if (report.length && global.console) global.console.warn('[DefuseBomb] level data problems:', report);
    return report;
  }
  validationReport = prepareLevels();

  // ------------------------------------------------------------------
  // Storage helpers
  // ------------------------------------------------------------------
  function store() {
    var st = global.Minigames.state(GAME_KEY);
    if (!st.currentLevel) st.currentLevel = 1;
    return st;
  }
  function maxUnlocked() {
    var st = store();
    return Math.min(LEVELS.length, Math.max(st.currentLevel || 1, (st.levelsCompleted || 0) + 1));
  }
  // The level the player should be offered next: the stored currentLevel,
  // but never behind the levelsCompleted high-water mark.
  function frontierLevel() {
    return Math.max(1, maxUnlocked());
  }
  function saveStore() { if (global.Storage && global.Storage.save) global.Storage.save(); }

  // ------------------------------------------------------------------
  // Timers. Every game-logic timeout goes through later() so it can be
  // cancelled as a group; (re)starting anything cancels first.
  // ------------------------------------------------------------------
  function later(fn, ms) {
    var id = setTimeout(function () {
      pending = pending.filter(function (x) { return x !== id; });
      fn();
    }, ms);
    pending.push(id);
    return id;
  }
  function clearPending() {
    pending.forEach(function (id) { clearTimeout(id); });
    pending = [];
  }
  function stopTicker() {
    if (tickId) { clearInterval(tickId); tickId = null; }
  }
  function stopAll() {
    stopTicker();
    clearPending();
  }
  function startTicker() {
    stopTicker(); // never stack countdown intervals
    lastTick = Date.now();
    tickId = setInterval(tick, 100);
  }
  function screenActive() {
    return !!(els && els.root && els.root.classList.contains('active'));
  }

  function tick() {
    if (!G || !G.running) { stopTicker(); return; }
    if (!screenActive()) {
      // Navigated away without using our exit button: never tick in the background.
      stopAll();
      G.running = false;
      return;
    }
    var now = Date.now();
    var dt = Math.min(1000, now - lastTick);
    lastTick = now;
    // The clock waits while a pattern plays and while a solved step transitions.
    if (G.paused || G.playing || G.stepSolved) return;
    G.timeLeft -= dt;
    if (G.timeLeft <= LOW_TIME_MS && !G.lowWarned && G.timeLeft > 0) {
      G.lowWarned = true;
      sfx('powerupExpire');
      runToast(LINES.lowTime);
    }
    if (G.timeLeft <= 0) {
      G.timeLeft = 0;
      updateTimerUi();
      failLevel('time');
      return;
    }
    updateTimerUi();
  }

  // ------------------------------------------------------------------
  // DOM caching (lazy + defensive: init() may run before the HTML exists)
  // ------------------------------------------------------------------
  var ID_MAP = {
    bomb: 'dbBomb', steps: 'dbSteps', clues: 'dbClues', puzzle: 'dbPuzzle', stage: 'dbStage',
    time: 'dbTime', timeStat: 'dbTimeStat', levelStat: 'dbLevelStat', stageLabel: 'dbStageLabel',
    timerFill: 'dbTimerFill', toast: 'dbToast',
    exitBtn: 'dbExitBtn', pauseBtn: 'dbPauseBtn', levelsBtn: 'dbLevelsBtn',
    pauseOverlay: 'dbPauseOverlay', resumeBtn: 'dbResumeBtn', restartBtn: 'dbRestartBtn', quitBtn: 'dbQuitBtn',
    resultOverlay: 'dbResultOverlay', resultCard: 'dbResultCard',
    startOverlay: 'dbStartOverlay', startText: 'dbStartText', startBtn: 'dbStartBtn', startLevelsBtn: 'dbStartLevelsBtn',
    levelsOverlay: 'dbLevelsOverlay', levelGrid: 'dbLevelGrid', levelsCloseBtn: 'dbLevelsCloseBtn',
    introOverlay: 'dbIntroOverlay', introLine: 'dbIntroLine', introNextBtn: 'dbIntroNextBtn', introSkipBtn: 'dbIntroSkipBtn'
  };

  function ensureEls() {
    if (els) return true;
    var root = $(SCREEN_ID);
    if (!root) return false;
    var e = { root: root };
    Object.keys(ID_MAP).forEach(function (k) { e[k] = $(ID_MAP[k]); });
    if (!e.bomb || !e.clues || !e.puzzle || !e.steps) return false;
    els = e;
    buildBomb();
    bindOnce();
    return true;
  }

  function on(el, fn) { if (el) el.onclick = fn; }

  function bindOnce() {
    on(els.exitBtn, quitGame);
    on(els.pauseBtn, pauseGame);
    on(els.resumeBtn, resumeGame);
    on(els.restartBtn, restartGame);
    on(els.quitBtn, quitGame);
    on(els.levelsBtn, openLevels);
    on(els.startLevelsBtn, openLevels);
    on(els.levelsCloseBtn, closeLevels);
    on(els.startBtn, function () {
      if (els.startOverlay) els.startOverlay.classList.remove('active');
      beginLevel(frontierLevel());
    });
    on(els.introNextBtn, introNext);
    on(els.introSkipBtn, function () { sfx('click'); finishIntro(); });

    els.puzzle.addEventListener('click', onPuzzleClick);
    if (els.levelGrid) els.levelGrid.addEventListener('click', onLevelGridClick);

    document.addEventListener('visibilitychange', function () {
      if (document.hidden && G && G.running && !G.paused && screenActive()) pauseGame();
    });
  }

  // ------------------------------------------------------------------
  // The bomb prop: a plush stitched heart with a wiggly fuse, blush,
  // blinking eyes, and a glowing countdown "tummy screen".
  // ------------------------------------------------------------------
  var HEART_D = 'M50 88 C 22 70, 2 52, 2 30 C 2 13, 15 2, 30 2 C 40 2, 46 8, 50 15 C 54 8, 60 2, 70 2 C 85 2, 98 13, 98 30 C 98 52, 78 70, 50 88 Z';
  var FUSE_D = 'M60 41 C 57 31, 66 29, 67 23 C 68 17, 73 13, 78 12';

  function buildBomb() {
    var petals = [[0, -3.6], [3.4, -1.1], [2.1, 2.9], [-2.1, 2.9], [-3.4, -1.1]].map(function (p) {
      return '<circle cx="' + p[0] + '" cy="' + p[1] + '" r="2.9" fill="#ffb8cf"/>';
    }).join('');
    els.bomb.innerHTML =
      '<div class="db-bomb-halo"></div>' +
      '<div class="db-bomb-ring"></div>' +
      '<div class="db-bomb-body">' +
        '<svg class="db-bomb-svg" viewBox="0 0 120 122" aria-hidden="true">' +
          '<defs>' +
            '<radialGradient id="dbHeartGrad" cx="34%" cy="26%" r="82%">' +
              '<stop offset="0" stop-color="#ffd3e1"/><stop offset=".42" stop-color="#ff6f9c"/><stop offset="1" stop-color="#c7336b"/>' +
            '</radialGradient>' +
            '<linearGradient id="dbCapGrad" x1="0" y1="0" x2="0" y2="1">' +
              '<stop offset="0" stop-color="#fff0c2"/><stop offset="1" stop-color="#d99b2b"/>' +
            '</linearGradient>' +
          '</defs>' +
          '<g class="db-fuse">' +
            '<path d="' + FUSE_D + '" fill="none" stroke="#7a4b35" stroke-width="3.8" stroke-linecap="round"/>' +
            '<path d="' + FUSE_D + '" fill="none" stroke="#d6a07a" stroke-width="1.3" stroke-linecap="round" stroke-dasharray="2 3"/>' +
            '<g transform="translate(79 11)">' +
              '<g class="db-spark">' +
                '<circle r="7.5" fill="#ffd166" opacity=".35"/><circle r="4.3" fill="#ffd166"/><circle r="2" fill="#fff6ef"/>' +
                '<path d="M0 -10V-6.5 M0 6.5V10 M-10 0H-6.5 M6.5 0H10" stroke="#fff0c2" stroke-width="1.5" stroke-linecap="round"/>' +
              '</g>' +
              '<g class="db-bloom">' + petals + '<circle r="2.1" fill="#ffd166"/></g>' +
            '</g>' +
          '</g>' +
          '<g transform="translate(10 30)">' +
            '<path class="db-heart" d="' + HEART_D + '" fill="url(#dbHeartGrad)"/>' +
            '<path d="' + HEART_D + '" fill="none" stroke="rgba(120,20,60,.28)" stroke-width="2"/>' +
            '<path class="db-seam" d="' + HEART_D + '" transform="translate(7 6.3) scale(.86)" fill="none" stroke="rgba(255,246,239,.6)" stroke-width="1.5" stroke-dasharray="3 3.2" stroke-linecap="round"/>' +
            '<ellipse cx="27" cy="20" rx="11" ry="6.5" transform="rotate(-32 27 20)" fill="#fff" opacity=".42"/>' +
            '<circle cx="41" cy="11" r="2.4" fill="#fff" opacity=".5"/>' +
            '<g class="db-cheeks"><ellipse cx="23" cy="40" rx="6" ry="3.4" fill="#ff9ab8" opacity=".8"/><ellipse cx="77" cy="40" rx="6" ry="3.4" fill="#ff9ab8" opacity=".8"/></g>' +
            '<g class="db-eyes">' +
              '<ellipse cx="36" cy="30" rx="3.4" ry="4.4" fill="#4a1236"/><ellipse cx="64" cy="30" rx="3.4" ry="4.4" fill="#4a1236"/>' +
              '<circle cx="37.3" cy="28.3" r="1.2" fill="#fff"/><circle cx="65.3" cy="28.3" r="1.2" fill="#fff"/>' +
            '</g>' +
            '<g class="db-eyes-happy" fill="none" stroke="#4a1236" stroke-width="2.4" stroke-linecap="round">' +
              '<path d="M31 31 Q36 25 41 31"/><path d="M59 31 Q64 25 69 31"/>' +
            '</g>' +
            '<g class="db-eyes-oops" fill="none" stroke="#4a1236" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round">' +
              '<path d="M32 26 L39 30 L32 34"/><path d="M68 26 L61 30 L68 34"/>' +
            '</g>' +
            '<path class="db-smile" d="M41 44 Q50 52 59 44" fill="none" stroke="#4a1236" stroke-width="2.4" stroke-linecap="round"/>' +
            '<path class="db-sweat" d="M86 12 Q90 18 86 21 Q82 18 86 12 Z" fill="#cdeeff" stroke="#7fd4ff" stroke-width=".8"/>' +
          '</g>' +
          '<rect x="53" y="37" width="14" height="9" rx="3.5" fill="url(#dbCapGrad)" stroke="rgba(120,70,20,.35)" stroke-width="1"/>' +
        '</svg>' +
        '<div class="db-bomb-screen"><span id="dbBombCount">60</span></div>' +
      '</div>' +
      '<div class="db-bomb-shadow"></div>' +
      '<div class="db-bomb-badge" id="dbBombBadge">Defused ✓</div>' +
      '<div class="db-bomb-puff">💨 <span>pfft!</span></div>';
    els.bombCount = $('dbBombCount');
    els.bombBadge = $('dbBombBadge');
  }

  function resetBombVisual() {
    if (!els) return;
    els.bomb.classList.remove('is-low', 'is-oops', 'is-defused', 'is-finale', 'is-fizzled');
    if (els.bombBadge) els.bombBadge.textContent = 'Defused ✓';
  }

  function bombOops() {
    if (!els) return;
    els.bomb.classList.add('is-oops');
    clearTimeout(els.bomb._oopsTimer);
    els.bomb._oopsTimer = setTimeout(function () { els.bomb.classList.remove('is-oops'); }, 750);
  }

  function showPenalty(text) {
    if (!els) return;
    var p = document.createElement('span');
    p.className = 'db-penalty';
    p.textContent = text;
    els.bomb.appendChild(p);
    setTimeout(function () { if (p.parentNode) p.parentNode.removeChild(p); }, 1100);
  }

  function floatHeartsFromBomb(count) {
    if (!els || !global.Animations) return;
    var r = els.bomb.getBoundingClientRect();
    global.Animations.floatParticles(r.left + r.width / 2, r.top + r.height * 0.35, { count: count, glyph: '💗', spread: 110 });
  }

  // ------------------------------------------------------------------
  // HUD
  // ------------------------------------------------------------------
  function setText(el, t) { if (el) el.textContent = t; }

  function updateTimerUi() {
    if (!els || !G) return;
    var secs = Math.max(0, Math.ceil(G.timeLeft / 1000));
    setText(els.time, secs + 's');
    setText(els.bombCount, secs);
    var pct = Math.max(0, Math.min(1, G.timeLeft / G.totalMs));
    var low = G.running && G.timeLeft <= LOW_TIME_MS;
    if (els.timerFill) {
      els.timerFill.style.width = (pct * 100).toFixed(2) + '%';
      els.timerFill.classList.toggle('is-mid', pct <= 0.5 && !low);
      els.timerFill.classList.toggle('is-low', low);
    }
    if (els.timeStat) els.timeStat.classList.toggle('is-low', low);
    els.bomb.classList.toggle('is-low', low);
  }

  function renderHeader(n) {
    var def = LEVELS[n - 1];
    setText(els.levelStat, n + '/' + LEVELS.length);
    setText(els.stageLabel, 'Level ' + n + ' · ' + def.title);
  }

  function renderStepChips(def, idx, solved) {
    if (!els.steps) return;
    var h = '';
    def.steps.forEach(function (s, i) {
      var done = idx != null && (i < idx || (i === idx && solved));
      var now = idx != null && i === idx && !solved;
      h += '<span class="db-step-chip' + (done ? ' is-done' : '') + (now ? ' is-now' : '') + '">' +
        (done ? '✓ ' : '') + STEP_LABELS[s.type] + '</span>';
      if (i < def.steps.length - 1) h += '<span class="db-step-arrow">›</span>';
    });
    els.steps.innerHTML = h;
  }

  function runToast(text) {
    var el = els && els.toast;
    if (!el || !text) return;
    clearTimeout(el._toastTimer);
    el.textContent = text;
    el.classList.remove('show'); void el.offsetWidth; el.classList.add('show');
    el._toastTimer = setTimeout(function () { el.classList.remove('show'); }, 2600);
  }

  function restartAnim(el) {
    if (!el) return;
    el.classList.remove('anim-fadeInUp'); void el.offsetWidth; el.classList.add('anim-fadeInUp');
  }

  // ------------------------------------------------------------------
  // Step rendering
  // ------------------------------------------------------------------
  function curStep() { return G ? G.def.steps[G.stepIdx] : null; }

  function recapHtml(seq) {
    return '<div class="db-recap"><span>🎵 Pattern you repeated:</span>' + seq.map(function (c) {
      var k = COLORS[c];
      return '<span class="db-recap-dot" style="--wc:' + k.c + ';--wd:' + k.d + '" title="' + k.name + '">' + k.icon + '</span>';
    }).join('') + '</div>';
  }

  function cluesHtml(step) {
    var h = '<div class="db-panel-title"><span>📜 Clues</span><span class="db-panel-sub">Level ' + G.level + ' · ' + G.def.title + '</span></div>';
    if (step.card) h += '<div class="db-clue-card">' + step.card + '</div>';
    if (step.type !== 'pattern' && G.patternsDone.length) h += recapHtml(G.patternsDone[G.patternsDone.length - 1]);
    step.clues.forEach(function (c, i) {
      h += '<div class="db-clue" data-db-clue="' + i + '">' + c.text + '</div>';
    });
    if (step.final) h += '<div class="db-rule">🎀 Finale rule: this is the one cut with no do-overs. A wrong wire restarts Level ' + G.level + ' only.</div>';
    return h;
  }

  function wireHtml(color, i) {
    var k = COLORS[color];
    return '<button type="button" class="db-wire" data-db-wire="' + i + '" style="--wc:' + k.c + ';--wl:' + k.l + ';--wd:' + k.d + '" aria-label="Cut wire ' + (i + 1) + ', ' + k.name + '">' +
      '<span class="db-wire-num">' + (i + 1) + '</span>' +
      '<span class="db-wire-post"></span>' +
      '<span class="db-cord"><span class="db-cord-half db-cord-half--l"></span><span class="db-cord-half db-cord-half--r"></span><span class="db-snip">✂️</span></span>' +
      '<span class="db-wire-post"></span>' +
      '<span class="db-wire-tag">' + k.icon + ' ' + k.name + '</span>' +
      '</button>';
  }

  function puzzleHtml(step) {
    var h = '';
    if (step.type === 'wires') {
      h += '<div class="db-panel-title"><span>✂️ Cut one wire</span><span class="db-panel-sub">#1 is the top wire</span></div>';
      h += '<div class="db-wires">' + step.wires.map(wireHtml).join('') + '</div>';
    } else if (step.type === 'lock') {
      h += '<div class="db-panel-title"><span>🔢 Crack the code</span><span class="db-panel-sub">' + step.code.length + ' digits</span></div>';
      h += '<div class="db-lock" id="dbLock"><div class="db-padlock"><span class="db-padlock-shackle"></span><span class="db-padlock-body">♥</span></div><div class="db-wheels">';
      step.code.forEach(function (_, i) {
        h += '<div class="db-wheel" data-db-wheel="' + i + '">' +
          '<span class="db-wheel-label">' + ORDINALS[i] + '</span>' +
          '<button type="button" class="db-wheel-btn" data-db-up="' + i + '" aria-label="' + ORDINALS[i] + ' digit up">▲</button>' +
          '<div class="db-wheel-win"><span class="db-wheel-digit">0</span></div>' +
          '<button type="button" class="db-wheel-btn" data-db-down="' + i + '" aria-label="' + ORDINALS[i] + ' digit down">▼</button>' +
          '</div>';
      });
      h += '</div><button type="button" class="btn db-lock-go" data-db-submit="1">Try the code 🔑</button></div>';
    } else if (step.type === 'pattern') {
      h += '<div class="db-panel-title"><span>🎵 Repeat the pattern</span><span class="db-panel-sub">' + step.seq.length + ' flashes</span></div>';
      h += '<div class="db-pattern">';
      h += '<div class="db-status" id="dbPatStatus">👀 Watch closely…</div>';
      h += '<div class="db-dots" id="dbPatDots">' + step.seq.map(function () { return '<span class="db-dot"></span>'; }).join('') + '</div>';
      h += '<div class="db-pads">' + PADS.map(function (c) {
        var k = COLORS[c];
        return '<button type="button" class="db-pad" data-db-pad="' + c + '" style="--wc:' + k.c + ';--wl:' + k.l + ';--wd:' + k.d + '" aria-label="' + k.name + ' pad" disabled>' +
          '<span class="db-pad-icon">' + k.icon + '</span><span class="db-pad-name">' + k.name + '</span></button>';
      }).join('') + '</div>';
      h += '<button type="button" class="db-replay" data-db-replay="1" disabled>🔁 Show me again (−3s)</button>';
      h += '</div>';
    }
    return h;
  }

  function renderStep() {
    var step = curStep();
    G.stepSolved = false;
    G.cut = {};
    G.patInput = 0;
    G.playing = false;
    G.lockVals = step.type === 'lock' ? step.code.map(function () { return 0; }) : [];
    els.clues.innerHTML = cluesHtml(step);
    els.puzzle.innerHTML = puzzleHtml(step);
    restartAnim(els.clues);
    restartAnim(els.puzzle);
    renderStepChips(G.def, G.stepIdx, false);
    if (els.stage) {
      // Busier steps shrink the bomb prop a little so more puzzle fits on screen.
      els.stage.classList.toggle('db-dense', !(step.type === 'wires' && step.wires.length <= 3));
      els.stage.scrollTop = 0;
    }
    if (step.type === 'pattern') {
      G.playing = true; // clock holds from the moment the pattern step appears
      later(playPattern, 650);
    }
    if (step.final) runToast(LINES.finalStep);
  }

  function renderIdle(n) {
    var def = LEVELS[n - 1];
    resetBombVisual();
    renderHeader(n);
    setText(els.time, def.time + 's');
    setText(els.bombCount, def.time);
    if (els.timerFill) { els.timerFill.style.width = '100%'; els.timerFill.classList.remove('is-mid', 'is-low'); }
    if (els.timeStat) els.timeStat.classList.remove('is-low');
    renderStepChips(def, null, false);
    if (els.stage) els.stage.classList.remove('db-dense');
    els.clues.innerHTML = '<div class="db-panel-title"><span>📜 Clues</span><span class="db-panel-sub">Level ' + n + ' · ' + def.title + '</span></div>' +
      '<div class="db-clue db-clue--idle">Clues appear when the countdown starts. Take a breath first. 💗</div>';
    els.puzzle.innerHTML = '<div class="db-idle">💣 ' + def.blurb + '</div>';
  }

  // ------------------------------------------------------------------
  // Input
  // ------------------------------------------------------------------
  function canAct() { return !!(G && G.running && !G.paused && !G.stepSolved); }

  function onPuzzleClick(e) {
    var t = e.target.closest ? e.target.closest('[data-db-wire],[data-db-up],[data-db-down],[data-db-submit],[data-db-pad],[data-db-replay]') : null;
    if (!t || !els.puzzle.contains(t)) return;
    if (t.hasAttribute('data-db-wire')) onWire(parseInt(t.getAttribute('data-db-wire'), 10), t);
    else if (t.hasAttribute('data-db-up')) onWheel(parseInt(t.getAttribute('data-db-up'), 10), 1);
    else if (t.hasAttribute('data-db-down')) onWheel(parseInt(t.getAttribute('data-db-down'), 10), -1);
    else if (t.hasAttribute('data-db-submit')) onLockSubmit();
    else if (t.hasAttribute('data-db-pad')) onPad(t.getAttribute('data-db-pad'), t);
    else if (t.hasAttribute('data-db-replay')) onReplay();
  }

  function flagClues(idxs) {
    if (!els || !idxs) return;
    idxs.forEach(function (i) {
      var el = els.clues.querySelector('[data-db-clue="' + i + '"]');
      if (!el) return;
      el.classList.remove('db-clue--flag'); void el.offsetWidth; el.classList.add('db-clue--flag');
      clearTimeout(el._flagTimer);
      el._flagTimer = setTimeout(function () { el.classList.remove('db-clue--flag'); }, 1700);
    });
    // Clues that depend on the pattern (flag `recap`) also flash the recap strip.
    var step = curStep();
    var recap = els.clues.querySelector('.db-recap');
    var usesRecap = step && idxs.some(function (i) { return step.clues[i] && step.clues[i].recap; });
    if (recap && usesRecap) {
      recap.classList.remove('db-clue--flag'); void recap.offsetWidth; recap.classList.add('db-clue--flag');
      clearTimeout(recap._flagTimer);
      recap._flagTimer = setTimeout(function () { recap.classList.remove('db-clue--flag'); }, 1700);
    }
  }

  // ---- wires ----
  function onWire(i, btn) {
    if (!canAct()) return;
    var step = curStep();
    if (step.type !== 'wires' || G.cut[i] || !btn) return;
    G.cut[i] = true;
    btn.classList.add('is-cut');
    btn.disabled = true;
    sfx('slide');
    var tag = btn.querySelector('.db-wire-tag');
    if (i === step.answer) {
      btn.classList.add('is-right');
      if (tag) tag.textContent = '✓ Safe';
      Array.prototype.forEach.call(els.puzzle.querySelectorAll('.db-wire'), function (w) { w.disabled = true; });
      sfx('collect');
      stepSolved();
    } else {
      btn.classList.add('is-wrong');
      if (tag) tag.textContent = '✗ Decoy';
      var broken = [];
      step.clues.forEach(function (c, k) { if (!c.test(i, step.wires)) broken.push(k); });
      if (step.final) {
        G.mistakes++;
        sfx('invalid');
        anim('shake', btn);
        flagClues(broken);
        failLevel('final');
      } else {
        mistake(btn, broken);
      }
    }
  }

  // ---- lock ----
  function lockEl() { return els.puzzle.querySelector('#dbLock'); }

  function setWheelDigit(i, dir) {
    var w = els.puzzle.querySelector('[data-db-wheel="' + i + '"] .db-wheel-digit');
    if (!w) return;
    w.textContent = G.lockVals[i];
    if (dir) {
      var cls = dir > 0 ? 'db-roll-up' : 'db-roll-down';
      w.classList.remove('db-roll-up', 'db-roll-down'); void w.offsetWidth; w.classList.add(cls);
    }
  }

  function onWheel(i, delta) {
    if (!canAct()) return;
    var step = curStep();
    if (step.type !== 'lock' || i < 0 || i >= G.lockVals.length) return;
    G.lockVals[i] = (G.lockVals[i] + delta + 10) % 10;
    setWheelDigit(i, delta);
    var wheel = els.puzzle.querySelector('[data-db-wheel="' + i + '"]');
    if (wheel) wheel.classList.remove('is-wrong');
    sfx('click');
  }

  function onLockSubmit() {
    if (!canAct()) return;
    var step = curStep();
    if (step.type !== 'lock') return;
    var wrong = [];
    step.code.forEach(function (d, k) { if (G.lockVals[k] !== d) wrong.push(k); });
    var lk = lockEl();
    if (!wrong.length) {
      if (lk) lk.classList.add('is-open');
      sfx('unlock');
      stepSolved();
    } else {
      wrong.forEach(function (k) {
        var wheel = els.puzzle.querySelector('[data-db-wheel="' + k + '"]');
        if (!wheel) return;
        wheel.classList.add('is-wrong');
        clearTimeout(wheel._wrongTimer);
        wheel._wrongTimer = setTimeout(function () { wheel.classList.remove('is-wrong'); }, 1600);
      });
      mistake(lk, wrong);
    }
  }

  // ---- pattern ----
  function padEl(c) { return els.puzzle.querySelector('[data-db-pad="' + c + '"]'); }

  function setPadsEnabled(enabled) {
    Array.prototype.forEach.call(els.puzzle.querySelectorAll('.db-pad'), function (p) {
      p.disabled = !enabled;
      if (!enabled) p.classList.remove('is-hint');
    });
    var rp = els.puzzle.querySelector('.db-replay');
    if (rp) rp.disabled = !enabled;
  }

  function setStatus(text, mode) {
    var s = els.puzzle.querySelector('#dbPatStatus');
    if (!s) return;
    s.textContent = text;
    s.className = 'db-status' + (mode ? ' is-' + mode : '');
  }

  function renderDots(flashWrong) {
    var dots = els.puzzle.querySelectorAll('.db-dot');
    Array.prototype.forEach.call(dots, function (d, i) {
      d.classList.toggle('on', i < G.patInput);
      if (flashWrong) { d.classList.remove('is-wrong'); void d.offsetWidth; d.classList.add('is-wrong'); }
    });
  }

  function flashPad(c, dur) {
    var p = padEl(c);
    if (!p) return;
    p.classList.remove('is-lit'); void p.offsetWidth; p.classList.add('is-lit');
    clearTimeout(p._litTimer);
    p._litTimer = setTimeout(function () { p.classList.remove('is-lit'); }, dur);
  }

  function playPattern() {
    clearPending(); // never stack two playbacks
    if (!G || !G.running || G.paused) return;
    var step = curStep();
    if (!step || step.type !== 'pattern' || G.stepSolved) return;
    G.playing = true;
    G.patInput = 0;
    setPadsEnabled(false);
    Array.prototype.forEach.call(els.puzzle.querySelectorAll('.db-pad'), function (p) { p.classList.remove('is-lit'); });
    setStatus('👀 Watch closely… (the clock is waiting)', 'watch');
    renderDots(false);
    var gap = 640;
    step.seq.forEach(function (c, k) {
      later(function () { flashPad(c, gap * 0.62); sfx(PAD_SOUNDS[c]); }, 350 + k * gap);
    });
    later(function () {
      G.playing = false;
      setPadsEnabled(true);
      setStatus('✨ Your turn: tap them in the same order', 'go');
    }, 350 + step.seq.length * gap);
  }

  function onPad(color, btn) {
    if (!canAct() || G.playing) return;
    var step = curStep();
    if (step.type !== 'pattern') return;
    flashPad(color, 220);
    sfx(PAD_SOUNDS[color]);
    var expected = step.seq[G.patInput];
    if (color === expected) {
      G.patInput++;
      renderDots(false);
      if (G.patInput >= step.seq.length) {
        G.patternsDone.push(step.seq.slice());
        setPadsEnabled(false);
        setStatus('💗 Perfect!', 'done');
        stepSolved();
      }
    } else {
      G.patInput = 0;
      renderDots(true);
      G.playing = true; // blocks input and holds the clock until the replay
      setPadsEnabled(false);
      var hint = padEl(expected);
      if (hint) {
        hint.classList.remove('is-hint'); void hint.offsetWidth; hint.classList.add('is-hint');
        setTimeout(function () { hint.classList.remove('is-hint'); }, 1100);
      }
      setStatus('Not quite. It should have been ' + COLORS[expected].icon + ' ' + COLORS[expected].name + '. Watch again…', 'oops');
      mistake(btn, [0]);
      if (G && G.running) later(playPattern, 1500);
    }
  }

  function onReplay() {
    if (!canAct() || G.playing) return;
    if (curStep().type !== 'pattern') return;
    if (G.timeLeft > REPLAY_COST_MS + 1000) {
      G.timeLeft -= REPLAY_COST_MS;
      showPenalty('−3s');
      updateTimerUi();
    }
    sfx('click');
    playPattern();
  }

  // ------------------------------------------------------------------
  // Outcomes
  // ------------------------------------------------------------------
  function mistake(el, clueIdxs) {
    if (!G || !G.running) return;
    G.mistakes++;
    G.timeLeft = Math.max(0, G.timeLeft - PENALTY_MS);
    showPenalty('−5s');
    sfx('invalid');
    anim('shake', el);
    bombOops();
    flagClues(clueIdxs);
    updateTimerUi();
    var msg = null;
    if (global.Messages && global.Messages.shouldShow(0.2)) msg = global.Messages.get('levelFail');
    else if (Math.random() < 0.45) msg = pick(LINES.mistake);
    if (msg) runToast(msg);
    if (G.timeLeft <= 0) failLevel('time');
  }

  function stepSolved() {
    G.stepSolved = true;
    var step = curStep();
    renderStepChips(G.def, G.stepIdx, true);
    var chip = els.steps.querySelectorAll('.db-step-chip')[G.stepIdx];
    anim('pulse', chip);
    if (G.stepIdx >= G.def.steps.length - 1) { defuseLevel(); return; }
    var next = G.def.steps[G.stepIdx + 1];
    if (step.type === 'pattern') sfx('match');
    if (!next.final && Math.random() < 0.7) {
      if (step.type === 'lock') runToast(pick(LINES.lockOpen));
      else if (step.type === 'pattern') runToast(pick(LINES.patternDone));
    }
    later(advanceStep, 950);
  }

  function advanceStep() {
    if (!G || !G.running) return;
    G.stepIdx++;
    renderStep();
  }

  function defuseLevel() {
    var n = G.level;
    var isFinale = n === LEVELS.length;
    G.running = false;
    G.finished = true;
    stopAll();
    var secsLeft = Math.max(0, Math.ceil(G.timeLeft / 1000));
    var mistakes = G.mistakes;
    els.bomb.classList.remove('is-low', 'is-oops');
    if (els.timerFill) els.timerFill.classList.remove('is-low');
    if (els.timeStat) els.timeStat.classList.remove('is-low');
    els.bomb.classList.add('is-defused');
    if (isFinale) els.bomb.classList.add('is-finale');
    setText(els.bombBadge, isFinale ? 'Fully defused 💞' : 'Defused ✓');
    sfx('levelWin');
    floatHeartsFromBomb(isFinale ? 16 : 8);

    // ---- persistence + progression ----
    var st = global.Minigames.recordResult(GAME_KEY, 'levelsCompleted', n);
    var unlockedNext = false;
    if (n === (st.currentLevel || 1) && n < LEVELS.length) {
      st.currentLevel = n + 1;
      unlockedNext = true;
    }
    saveStore();
    var pts = 10 + n * 5 + Math.floor(secsLeft / 4) + (mistakes === 0 ? 10 : 0);
    global.Minigames.awardLovePoints(pts);

    // ---- message priority: staged ladder > occasional Messages > nothing ----
    var msg = global.Minigames.checkMessageUnlock(GAME_KEY, st.levelsCompleted || n);
    if (!msg && global.Messages && global.Messages.shouldShow(0.4)) msg = global.Messages.get('levelComplete');

    var summary = { level: n, secsLeft: secsLeft, mistakes: mistakes, pts: pts, unlockedNext: unlockedNext, finale: isFinale };
    if (isFinale) {
      sfx('special');
      if (global.Animations) {
        global.Animations.confettiBurst(70);
        later(function () {
          global.Animations.celebrate('💞 Love Bomb Defused', 'Every clue, every lock, every wire. That was all you.', { duration: 2600 });
        }, 700);
      }
      if (msg) later(function () { runToast(msg); }, 3500);
      later(function () { showWinCard(summary); }, msg ? 6200 : 3700);
    } else {
      if (global.Animations) global.Animations.confettiBurst(22);
      if (msg) later(function () { runToast(msg); }, 450);
      later(function () { showWinCard(summary); }, msg ? 3100 : 1700);
    }
  }

  function failLevel(reason) {
    if (!G || !G.running) return;
    G.running = false;
    G.finished = true;
    stopAll();
    var n = G.level;
    els.bomb.classList.remove('is-low', 'is-oops');
    els.bomb.classList.add('is-fizzled');
    if (els.timerFill) els.timerFill.classList.remove('is-low');
    if (els.timeStat) els.timeStat.classList.remove('is-low');
    sfx('levelLose');
    var extra = (global.Messages && global.Messages.shouldShow(0.5)) ? global.Messages.get('levelFail') : null;
    later(function () { showFailCard(reason, n, extra); }, reason === 'final' ? 1900 : 1400);
  }

  // ------------------------------------------------------------------
  // Result cards
  // ------------------------------------------------------------------
  function showWinCard(s) {
    if (!els.resultCard || !els.resultOverlay) return;
    var body;
    if (s.finale) {
      body = 'Seven love bombs, zero explosions. Every clue was there, and you read every single one of them.';
    } else {
      body = 'Level ' + s.level + ' is safe and sound.' + (s.unlockedNext ? ' Level ' + (s.level + 1) + ' unlocked.' : '');
    }
    if (s.mistakes === 0) body += ' ' + LINES.flawless;
    var h =
      '<div class="db-result-emoji">' + (s.finale ? '💞' : '💗') + '</div>' +
      '<h3>' + (s.finale ? 'The Love Bomb is fully defused' : 'Defused!') + '</h3>' +
      '<p>' + body + '</p>' +
      '<div class="db-result-stats">' +
        '<span>⏱ ' + s.secsLeft + 's left</span>' +
        '<span>' + (s.mistakes ? '✗ ' + s.mistakes + ' oops' : '✓ flawless') + '</span>' +
        '<span>💗 +' + s.pts + '</span>' +
      '</div>';
    if (s.finale) {
      h += '<button class="btn btn-primary" id="dbReplayBtn" type="button">Play the Finale Again</button>' +
        '<button class="btn btn-ghost" id="dbResultLevelsBtn" type="button">Choose a Level</button>';
    } else {
      h += '<button class="btn btn-primary" id="dbNextBtn" type="button">Next Level →</button>' +
        '<button class="btn btn-ghost" id="dbReplayBtn" type="button">Replay Level ' + s.level + '</button>';
    }
    h += '<button class="btn btn-ghost" id="dbBackBtn" type="button">Back to Sweet Games</button>';
    els.resultCard.innerHTML = h;
    els.resultOverlay.classList.add('active');
    on($('dbNextBtn'), function () { beginLevel(s.level + 1); });
    on($('dbReplayBtn'), function () { beginLevel(s.level); });
    on($('dbResultLevelsBtn'), openLevels);
    on($('dbBackBtn'), backToHub);
  }

  function showFailCard(reason, n, extra) {
    if (!els.resultCard || !els.resultOverlay) return;
    var title = reason === 'final' ? 'Wrong wire… pfft! 🎈' : "Time's up… pfft! 🎈";
    var body = reason === 'final'
      ? "That was the finale's one no-do-over cut, so the love bomb went off. It released one small cloud of feelings and absolutely nothing else. Level " + n + ' starts fresh, and every clue will be exactly where it was.'
      : 'The love bomb went off and released… a small cloud of feelings. Nobody was harmed. Level ' + n + ' is ready when you are, and remember, a wrong move only costs 5 seconds.';
    var h =
      '<div class="db-result-emoji">🎈</div>' +
      '<h3>' + title + '</h3>' +
      '<p>' + body + '</p>' +
      (extra ? '<p class="db-result-quote">“' + extra + '”</p>' : '') +
      '<button class="btn btn-primary" id="dbRetryBtn" type="button">Try Level ' + n + ' Again</button>' +
      '<button class="btn btn-ghost" id="dbResultLevelsBtn" type="button">Choose a Level</button>' +
      '<button class="btn btn-ghost" id="dbBackBtn" type="button">Back to Sweet Games</button>';
    els.resultCard.innerHTML = h;
    els.resultOverlay.classList.add('active');
    on($('dbRetryBtn'), function () { beginLevel(n); });
    on($('dbResultLevelsBtn'), openLevels);
    on($('dbBackBtn'), backToHub);
  }

  // ------------------------------------------------------------------
  // Overlays: start card, intro, level select, pause
  // ------------------------------------------------------------------
  function hideOverlays() {
    if (!els) return;
    ['pauseOverlay', 'resultOverlay', 'startOverlay', 'levelsOverlay', 'introOverlay'].forEach(function (k) {
      if (els[k]) els[k].classList.remove('active');
    });
  }

  function showStartCard(n) {
    var def = LEVELS[n - 1];
    setText(els.startText, 'Level ' + n + ' of ' + LEVELS.length + ' · ' + def.title + '. ' + def.blurb + ' Every answer is on screen, and a wrong move only costs a few seconds.');
    setText(els.startBtn, 'Start Level ' + n);
    if (els.startOverlay) els.startOverlay.classList.add('active');
  }

  function setIntroLine() {
    if (!els.introLine) return;
    els.introLine.textContent = INTRO_LINES[introIdx];
    els.introLine.style.animation = 'none'; void els.introLine.offsetWidth; els.introLine.style.animation = '';
    setText(els.introNextBtn, introIdx < INTRO_LINES.length - 1 ? 'Next' : "Let's defuse it ✂️");
  }

  function showIntro() {
    if (!els.introOverlay || !els.introLine) { showStartCard(1); return; }
    introIdx = 0;
    setIntroLine();
    els.introOverlay.classList.add('active');
  }

  function introNext() {
    sfx('click');
    introIdx++;
    if (introIdx >= INTRO_LINES.length) finishIntro();
    else setIntroLine();
  }

  function finishIntro() {
    var st = store();
    st.introSeen = true;
    saveStore();
    if (els.introOverlay) els.introOverlay.classList.remove('active');
    beginLevel(1);
  }

  function renderLevelGrid() {
    if (!els.levelGrid) return;
    var unlocked = maxUnlocked();
    var current = frontierLevel();
    var done = store().levelsCompleted || 0;
    var h = '';
    for (var n = 1; n <= LEVELS.length; n++) {
      var locked = n > unlocked;
      h += '<button type="button" class="level-btn' + (n === current ? ' current' : '') + (locked ? ' locked' : '') + '" data-db-level="' + n + '"' +
        ' aria-label="Level ' + n + (locked ? ' (locked)' : n <= done ? ' (defused)' : '') + '" title="' + LEVELS[n - 1].title + '">' +
        (locked ? '🔒' : n) + '</button>';
    }
    els.levelGrid.innerHTML = h;
  }

  function onLevelGridClick(e) {
    var b = e.target.closest ? e.target.closest('[data-db-level]') : null;
    if (!b) return;
    var n = parseInt(b.getAttribute('data-db-level'), 10);
    if (n > maxUnlocked()) { sfx('invalid'); anim('shake', b); return; }
    sfx('click');
    if (G) G.suspendedByLevels = false;
    beginLevel(n);
  }

  function suspend() {
    if (!G) return;
    G.paused = true;
    stopTicker();
    clearPending();
    if (G.playing) {
      G.playing = false;
      Array.prototype.forEach.call(els.puzzle.querySelectorAll('.db-pad'), function (p) { p.classList.remove('is-lit'); });
    }
  }

  function unsuspend() {
    if (!G || !G.running) return;
    G.paused = false;
    startTicker();
    // Resume whatever was interrupted: a pending step advance, or a
    // pattern playback (replayed from the start, free of charge).
    if (G.stepSolved) { advanceStep(); return; }
    var step = curStep();
    if (step && step.type === 'pattern') playPattern();
  }

  function openLevels() {
    if (!ensureEls()) return;
    if (G && G.running && !G.paused) { suspend(); G.suspendedByLevels = true; }
    if (G && !G.running) clearPending(); // e.g. a result card that was about to appear
    if (els.startOverlay) els.startOverlay.classList.remove('active');
    if (els.resultOverlay) els.resultOverlay.classList.remove('active');
    renderLevelGrid();
    if (els.levelsOverlay) els.levelsOverlay.classList.add('active');
    sfx('click');
  }

  function closeLevels() {
    if (els.levelsOverlay) els.levelsOverlay.classList.remove('active');
    sfx('back');
    if (G && G.running && G.suspendedByLevels) {
      G.suspendedByLevels = false;
      unsuspend();
      return;
    }
    if (!G || !G.running) {
      var n = frontierLevel();
      renderIdle(n);
      showStartCard(n);
    }
  }

  function pauseGame() {
    if (!G || !G.running || G.paused) return;
    suspend();
    if (els.pauseOverlay) els.pauseOverlay.classList.add('active');
    sfx('click');
  }

  function resumeGame() {
    if (els.pauseOverlay) els.pauseOverlay.classList.remove('active');
    unsuspend();
  }

  function restartGame() {
    if (els.pauseOverlay) els.pauseOverlay.classList.remove('active');
    beginLevel(G ? G.level : frontierLevel());
  }

  function quitGame() {
    stopAll();
    if (G) { G.running = false; G.paused = false; }
    hideOverlays();
    sfx('back');
    global.HSBus.emit('nav', 'minigames-select');
  }

  function backToHub() {
    stopAll();
    if (G) G.running = false;
    hideOverlays();
    global.HSBus.emit('nav', 'minigames-select');
  }

  // ------------------------------------------------------------------
  // Level lifecycle
  // ------------------------------------------------------------------
  function beginLevel(n) {
    stopAll(); // freeze-fix: cancel every interval/timeout before anything else
    if (!ensureEls()) return;
    n = Math.max(1, Math.min(LEVELS.length, parseInt(n, 10) || 1));
    var def = LEVELS[n - 1];
    hideOverlays();
    G = {
      level: n, def: def, stepIdx: 0,
      totalMs: def.time * 1000, timeLeft: def.time * 1000,
      running: true, paused: false, playing: false, stepSolved: false, finished: false,
      suspendedByLevels: false, lowWarned: false,
      mistakes: 0, cut: {}, lockVals: [], patInput: 0, patternsDone: []
    };
    resetBombVisual();
    renderHeader(n);
    renderStep();
    updateTimerUi();
    sfx('click');
    startTicker();
  }

  // ------------------------------------------------------------------
  // Public API
  // ------------------------------------------------------------------
  function describeSolution(step) {
    if (!step) return null;
    if (step.type === 'wires') return { wireIndex: step.answer, wireNumber: step.answer + 1, color: step.wires[step.answer] };
    if (step.type === 'lock') return { code: step.code.join('') };
    if (step.type === 'pattern') return { sequence: step.seq.slice() };
    return null;
  }

  var DefuseBomb = {
    init: function () {
      // Tolerates the section not existing yet; start() retries lazily.
      ensureEls();
    },
    start: function () {
      stopAll(); // cancel anything left from a previous visit first
      if (!ensureEls()) return;
      G = null;
      hideOverlays();
      var n = frontierLevel();
      renderIdle(n);
      if (!store().introSeen && n === 1) showIntro();
      else showStartCard(n);
    },
    debugState: function () {
      var st = global.Minigames ? store() : {};
      var step = curStep();
      return {
        level: G ? G.level : null,
        stepIndex: G ? G.stepIdx : null,
        stepType: step ? step.type : null,
        stepCount: G ? G.def.steps.length : null,
        timeLeft: G ? Math.round(G.timeLeft) / 1000 : null,
        running: G ? G.running : false,
        paused: G ? G.paused : false,
        playingPattern: G ? G.playing : false,
        stepSolved: G ? G.stepSolved : false,
        mistakes: G ? G.mistakes : 0,
        lockValues: G ? G.lockVals.slice() : [],
        patternInput: G ? G.patInput : 0,
        solution: describeSolution(step),
        tickerActive: !!tickId,
        pendingTimeouts: pending.length,
        validation: validationReport.slice(),
        stored: {
          levelsCompleted: st.levelsCompleted || 0, currentLevel: st.currentLevel || 1,
          timesPlayed: st.timesPlayed || 0, messagesSeen: st.messagesSeen || 0, introSeen: !!st.introSeen
        }
      };
    },
    __debugJumpToLevel: function (n) {
      if (!ensureEls()) return false;
      beginLevel(n);
      return true;
    },
    __debugSolveCurrent: function () {
      if (!G || !G.running || G.stepSolved) return false;
      if (G.paused) resumeGame();
      var step = curStep();
      if (step.type === 'wires') {
        onWire(step.answer, els.puzzle.querySelector('[data-db-wire="' + step.answer + '"]'));
      } else if (step.type === 'lock') {
        G.lockVals = step.code.slice();
        G.lockVals.forEach(function (_, i) { setWheelDigit(i, 0); });
        onLockSubmit();
      } else if (step.type === 'pattern') {
        clearPending();
        G.playing = false;
        setPadsEnabled(true);
        G.patInput = 0;
        step.seq.forEach(function (c) { if (G.running && !G.stepSolved) onPad(c, padEl(c)); });
      }
      return true;
    },
    __debugSetTime: function (secs) {
      if (!G) return false;
      G.timeLeft = Math.max(0, secs * 1000);
      updateTimerUi();
      return true;
    },
    __debugValidateLevels: function () { return prepareLevels(); },
    LEVELS: LEVELS
  };

  global.DefuseBomb = DefuseBomb;
})(window);
