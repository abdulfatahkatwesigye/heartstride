/* ==========================================================================
   The Secret Room : a calm escape room.
   Every curious thing in the room hides one digit of the door code.
   Puzzles open in the panel under the room, so nothing ever covers the picture.
   ========================================================================== */
(function (global) {
  'use strict';
  var K = global.LoveKit;
  if (!K) return;

  // tag colours, one per puzzle; the door shows them in code order
  var TAG = ['#e0284f', '#2a9d8f', '#f08a4b', '#6d5bd0', '#3a7bd5', '#8a4f6b'];
  var BOOK = ['#e0284f', '#2a9d8f', '#f08a4b', '#6d5bd0', '#3a7bd5'];
  var BOOK_NAME = ['red', 'teal', 'orange', 'violet', 'blue'];
  var NOTE_C = ['#e0284f', '#2a9d8f', '#f08a4b', '#6d5bd0'];
  var NOTE_F = [523.25, 659.25, 784, 1046.5];

  // what each level holds; numbers are puzzle sizes
  var LEVELS = [
    { frame: 1, drawer: 1 },
    { frame: 1, candles: 3 },
    { drawer: 1, lamps: 3 },
    { books: 3, frame: 1, candles: 3 },
    { lamps: 4, drawer: 1, music: 3 },
    { books: 3, candles: 4, music: 3 },
    { lamps: 4, books: 4, drawer: 1 },
    { candles: 5, music: 4, frame: 2, books: 3 },
    { lamps: 5, music: 4, drawer: 1, books: 4 },
    { books: 4, lamps: 5, candles: 5, frame: 2 },
    { music: 5, drawer: 1, books: 4, lamps: 5 },
    { candles: 6, music: 5, books: 5, frame: 2 },
    { lamps: 6, books: 5, music: 5, candles: 6, drawer: 1 },
    { lamps: 6, books: 5, music: 6, candles: 6, frame: 2 },
    { lamps: 6, books: 5, music: 6, candles: 6, drawer: 1 },
    { lamps: 6, books: 5, music: 6, candles: 6, drawer: 1, frame: 2 }
  ];
  var NAMES = ['The reading nook', 'Candlelight', 'The little cabinet', 'Bookshelf colours', 'Music box', 'Evening glow', 'Three locks', 'The painting',
    'Quiet hours', 'Rainbow shelf', 'The long song', 'Six candles', 'Midnight study', 'The last lamp', 'Our room', 'The secret study'];

  function ordered(n) { return n <= 9; }
  function timeLimit(n) { return n <= 12 ? 0 : n === 13 ? 300 : n === 14 ? 270 : 240; }

  // ---- tiny music box voice (separate from the game sounds) ----
  var actx;
  function note(i) {
    if (!global.AudioSys || !global.AudioSys.isUnlocked()) return;
    try {
      actx = actx || new (global.AudioContext || global.webkitAudioContext)();
      var o = actx.createOscillator(), g = actx.createGain(), t = actx.currentTime;
      o.type = 'sine'; o.frequency.value = NOTE_F[i];
      g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.18, t + 0.02); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.7);
      o.connect(g); g.connect(actx.destination); o.start(t); o.stop(t + 0.75);
    } catch (e) {}
  }

  K.register({
    key: 'secretroom', title: 'The Secret Room', icon: '',
    tagline: 'Every curious thing in the room hides one number. Find them all and open the door.',
    theme: { bg: '', accent: '#e0284f' },
    levels: 15,
    levelName: function (n) { return NAMES[n - 1]; },
    intro: function (n) {
      var t = 'Tap anything that looks curious. Each puzzle you solve shows one number of the door code.';
      if (n === 1) t += ' Start by lifting the rug.';
      if (!ordered(n)) t += ' From now on the code is not written down for you: the coloured dots on the door give the order of the numbers.';
      if (timeLimit(n)) t += ' You have ' + Math.round(timeLimit(n) / 60) + ' minutes.';
      return t + ' A hint costs a star.';
    },
    create: function (api) {
      var cfg = LEVELS[api.level - 1];
      var R = api.rng(api.level * 4243 + 11);
      var types = ['books', 'frame', 'lamps', 'music', 'candles', 'drawer'].filter(function (k) { return cfg[k]; });
      var objs = {}, code = [], order = [];
      // shuffle which puzzle gives which position
      var pos = types.map(function (_, i) { return i; }).sort(function () { return R() - .5; });
      types.forEach(function (k, i) {
        var o = { type: k, size: cfg[k], solved: false, digit: Math.floor(R() * 10), pos: pos[i], color: TAG[i], anim: 0, pulse: 0 };
        objs[k] = o; order[o.pos] = o;
      });
      order.forEach(function (o) { code.push(o.digit); });

      // puzzle state
      if (objs.books) {
        var b = objs.books, pool = [0, 1, 2, 3, 4].sort(function () { return R() - .5; });
        b.colors = pool.slice(0, b.size);
        b.dials = b.colors.map(function (c, i) { return (c + 1 + Math.floor(R() * 3)) % 5; });
      }
      if (objs.lamps) {
        var L = objs.lamps; L.on = [];
        for (var i = 0; i < L.size; i++) L.on.push(true);
        var presses = Math.min(L.size - 1, 1 + Math.floor(api.diff * 3) + (L.size > 4 ? 1 : 0));
        var picks = []; while (picks.length < presses) { var p = Math.floor(R() * L.size); if (picks.indexOf(p) < 0) picks.push(p); }
        picks.forEach(function (p) { flip(L, p); });
        if (L.on.every(Boolean)) flip(L, 0);
      }
      if (objs.music) {
        var M = objs.music; M.seq = [];
        for (var j = 0; j < M.size; j++) M.seq.push(Math.floor(R() * 4));
        M.at = 0;
      }
      if (objs.candles) {
        var C = objs.candles, hs = [];
        while (hs.length < C.size) { var hh = 0.35 + Math.floor(R() * 8) / 12; if (hs.indexOf(hh) < 0) hs.push(hh); }
        C.h = hs; C.lit = []; C.desc = api.level >= 8 && R() < 0.6;
      }
      if (objs.frame) objs.frame.tilt = objs.frame.size > 1 ? 0.22 : 0;

      var key = { found: false, held: false };
      var escaped = false, openPuzzle = null, entered = '', wrong = 0, hints = 0, done = false, doorOpen = 0;
      var limit = timeLimit(api.level), left = limit;
      var room = { x: 0, y: 0, w: 1, h: 1 }, hearts = [], hintRing = null;

      function flip(L, p) { for (var d = -1; d <= 1; d++) { var q = p + d; if (q >= 0 && q < L.size) L.on[q] = !L.on[q]; } }
      function allSolved() { return order.every(function (o) { return o.solved; }); }

      // ---------------- layout ----------------
      function layout() {
        var w = api.w, h = api.h, ar = 3 / 4;
        if (w / h > ar) { room.h = h; room.w = h * ar; } else { room.w = w; room.h = w / ar; }
        room.x = (w - room.w) / 2; room.y = (h - room.h) / 2;
      }
      function U(u) { return room.x + u * room.w; }
      function V(v) { return room.y + v * room.h; }
      var HIT = {
        books: [.04, .12, .34, .33], frame: [.38, .07, .63, .33], lamps: [.66, .0, .98, .22],
        door: [.67, .24, .96, .82], drawer: [.04, .52, .35, .82], music: [.10, .42, .29, .53],
        candles: [.37, .42, .64, .70], rug: [.24, .82, .68, .99]
      };
      function hitTest(x, y) {
        var u = (x - room.x) / room.w, v = (y - room.y) / room.h;
        var names = ['music', 'books', 'frame', 'lamps', 'door', 'drawer', 'candles', 'rug'];
        for (var i = 0; i < names.length; i++) {
          var r = HIT[names[i]];
          if (u >= r[0] && u <= r[2] && v >= r[1] && v <= r[3]) {
            if (names[i] === 'rug' || names[i] === 'door' || objs[names[i]]) return names[i];
            if (names[i] === 'music' && objs.drawer) return 'drawer';
          }
        }
        return null;
      }

      // ---------------- the panel under the room ----------------
      function panel(html) { api.controls.innerHTML = html; }
      function mainPanel() {
        openPuzzle = null;
        var strip = order.map(function (o) {
          var show = o.solved && ordered(api.level);
          return '<span class="sr-digit' + (show ? ' got' : '') + '" style="--c:' + o.color + '">' + (show ? o.digit : '') + '</span>';
        }).join('');
        panel(
          '<div class="sr-main">' +
            '<div class="sr-col"><p class="sr-kick">' + (ordered(api.level) ? 'Door code' : 'Numbers found') + '</p><div class="sr-strip">' +
            (ordered(api.level) ? strip : order.filter(function (o) { return o.solved; }).length + ' of ' + order.length) + '</div></div>' +
            '<div class="sr-inv' + (key.found && !key.used ? ' has' : '') + (key.held ? ' sel' : '') + '" role="button" aria-label="Key">' +
              (key.found && !key.used ? keySvg() : '') + '</div>' +
            '<button class="lk-btn lk-btn--wide sr-hint" type="button">Hint</button>' +
          '</div>');
        var inv = api.controls.querySelector('.sr-inv');
        inv.onclick = function () { if (!key.found || key.used) return; key.held = !key.held; api.sound('click'); inv.classList.toggle('sel', key.held); if (key.held) api.toast('Now tap where the key fits'); };
        api.controls.querySelector('.sr-hint').onclick = hint;
      }
      function keySvg() { return '<svg viewBox="0 0 40 20" width="34" height="17"><circle cx="9" cy="10" r="6.5" fill="none" stroke="#2a0f1c" stroke-width="3"/><path d="M15 10h22M30 10v6M35 10v5" stroke="#2a0f1c" stroke-width="3" stroke-linecap="round"/></svg>'; }

      function puzzlePanel(title, body, wire) {
        panel('<div class="sr-puz"><div class="sr-puz-top"><p class="sr-kick">' + title + '</p><button class="sr-close" type="button" aria-label="Close">Close</button></div>' + body + '</div>');
        api.controls.querySelector('.sr-close').onclick = function () { api.sound('back'); mainPanel(); };
        if (wire) wire(api.controls.querySelector('.sr-puz'));
      }

      function openBooks() {
        var b = objs.books; openPuzzle = 'books';
        puzzlePanel('A lock with coloured dials', '<p class="sr-say">Set each dial to the book above it on the shelf.</p><div class="sr-dials"></div>', function (root) {
          var box = root.querySelector('.sr-dials');
          b.dials.forEach(function (d, i) {
            var btn = document.createElement('button'); btn.type = 'button'; btn.className = 'sr-dial';
            btn.style.background = BOOK[d]; btn.setAttribute('aria-label', BOOK_NAME[d]);
            btn.onclick = function () {
              b.dials[i] = (b.dials[i] + 1) % 5; btn.style.background = BOOK[b.dials[i]]; btn.setAttribute('aria-label', BOOK_NAME[b.dials[i]]);
              api.sound('swap');
              if (b.dials.every(function (x, k) { return x === b.colors[k]; })) setTimeout(function () { solve(b, 'The lock clicks open'); }, 250);
            };
            box.appendChild(btn);
          });
        });
      }
      function openLamps() {
        var L = objs.lamps; openPuzzle = 'lamps';
        puzzlePanel('The lamp switches', '<p class="sr-say">Light every lamp. Each switch also flips the lamps beside it.</p><div class="sr-lamps"></div>', function (root) {
          var box = root.querySelector('.sr-lamps');
          function draw() {
            box.innerHTML = '';
            L.on.forEach(function (on, i) {
              var btn = document.createElement('button'); btn.type = 'button'; btn.className = 'sr-lamp' + (on ? ' on' : '');
              btn.setAttribute('aria-label', 'Switch ' + (i + 1));
              btn.onclick = function () { flip(L, i); api.sound('click'); draw(); if (L.on.every(Boolean)) setTimeout(function () { solve(L, 'Every lamp is glowing'); }, 300); };
              box.appendChild(btn);
            });
          }
          draw();
        });
      }
      function openMusic() {
        var M = objs.music; openPuzzle = 'music'; M.at = 0;
        puzzlePanel('The music box', '<p class="sr-say">Listen to the tune, then play it back.</p><div class="sr-keys"></div><div class="sr-row"><button class="lk-btn lk-btn--wide sr-listen" type="button">Listen</button></div>', function (root) {
          var keys = root.querySelector('.sr-keys'), btns = [], playing = false;
          NOTE_C.forEach(function (c, i) {
            var btn = document.createElement('button'); btn.type = 'button'; btn.className = 'sr-key'; btn.style.setProperty('--c', c);
            btn.setAttribute('aria-label', 'Note ' + (i + 1));
            btn.onclick = function () {
              if (playing) return;
              flash(btn); note(i);
              if (M.seq[M.at] === i) { M.at++; if (M.at >= M.seq.length) setTimeout(function () { solve(M, 'The music box opens'); }, 450); }
              else { M.at = 0; api.sound('invalid'); api.toast('Not quite, listen again'); }
            };
            keys.appendChild(btn); btns.push(btn);
          });
          function flash(b) { b.classList.remove('hit'); void b.offsetWidth; b.classList.add('hit'); }
          root.querySelector('.sr-listen').onclick = function () {
            if (playing) return; playing = true; M.at = 0;
            M.seq.forEach(function (n, k) { setTimeout(function () { flash(btns[n]); note(n); if (k === M.seq.length - 1) setTimeout(function () { playing = false; }, 400); }, 200 + k * 560); });
          };
        });
      }
      function openCandles() {
        var C = objs.candles; openPuzzle = 'candles'; C.lit = [];
        var sorted = C.h.map(function (h, i) { return i; }).sort(function (a, b) { return C.desc ? C.h[b] - C.h[a] : C.h[a] - C.h[b]; });
        puzzlePanel('The candles', '<p class="sr-say">Light them from the ' + (C.desc ? 'tallest to the shortest' : 'shortest to the tallest') + '.</p><div class="sr-candles"></div>', function (root) {
          var box = root.querySelector('.sr-candles');
          C.h.forEach(function (h, i) {
            var btn = document.createElement('button'); btn.type = 'button'; btn.className = 'sr-candle';
            btn.innerHTML = '<i style="height:' + Math.round(h * 46) + 'px"></i>';
            btn.setAttribute('aria-label', 'Candle ' + (i + 1));
            btn.onclick = function () {
              if (C.lit.indexOf(i) >= 0) return;
              if (sorted[C.lit.length] === i) {
                C.lit.push(i); btn.classList.add('lit'); api.sound('heart');
                if (C.lit.length === C.size) setTimeout(function () { solve(C, 'A drawer slides out under the candles'); }, 400);
              } else {
                C.lit = []; api.sound('invalid'); api.toast('The flames went out');
                box.querySelectorAll('.lit').forEach(function (x) { x.classList.remove('lit'); });
              }
            };
            box.appendChild(btn);
          });
        });
      }
      function openKeypad() {
        openPuzzle = 'door'; entered = '';
        var keysHtml = [1, 2, 3, 4, 5, 6, 7, 8, 9, 'del', 0, 'ok'].map(function (k) {
          return '<button type="button" class="sr-pad' + (k === 'ok' ? ' ok' : '') + '" data-k="' + k + '">' + (k === 'del' ? 'Back' : k === 'ok' ? 'Open' : k) + '</button>';
        }).join('');
        puzzlePanel('The door', '<div class="sr-display"></div><div class="sr-pad-grid">' + keysHtml + '</div>', function (root) {
          var disp = root.querySelector('.sr-display');
          function show() { var s = ''; for (var i = 0; i < code.length; i++) s += '<span>' + (entered[i] != null ? entered[i] : '') + '</span>'; disp.innerHTML = s; }
          show();
          root.querySelectorAll('.sr-pad').forEach(function (b) {
            b.onclick = function () {
              var k = b.getAttribute('data-k');
              if (k === 'del') entered = entered.slice(0, -1);
              else if (k === 'ok') {
                if (entered.length < code.length) { api.toast('The code has ' + code.length + ' numbers'); return; }
                if (entered === code.join('')) { escape(); return; }
                wrong++; entered = ''; api.sound('invalid'); api.toast('The door stays shut');
                disp.classList.remove('shake'); void disp.offsetWidth; disp.classList.add('shake');
              } else if (entered.length < code.length) { entered += k; api.sound('click'); }
              show();
            };
          });
        });
      }

      function solve(o, msg) {
        if (o.solved) return;
        o.solved = true; o.anim = 0;
        api.sound('collect'); api.toast(msg);
        var c = center(o.type);
        for (var i = 0; i < 12; i++) hearts.push({ x: c[0], y: c[1], vx: (Math.random() - .5) * 150, vy: -50 - Math.random() * 120, l: 1.1 });
        hintRing = null;
        mainPanel(); hud();
        if (allSolved()) setTimeout(function () { if (!done) api.toast('Every number found. Try the door'); }, 1200);
      }
      function escape() {
        done = true; escaped = true; api.sound('unlock');
        mainPanel();
        var cost = hints * 2 + wrong;
        var stars = cost <= 1 ? 3 : cost <= 3 ? 2 : 1;
        setTimeout(function () { api.win(stars, { text: 'You opened the door' + (wrong ? ' after ' + (wrong + 1) + ' tries' : ' first time') + (hints ? ', with ' + hints + ' hint' + (hints > 1 ? 's' : '') : '') + '.' }); }, 1700);
      }
      function center(t) { var r = HIT[t]; return [U((r[0] + r[2]) / 2), V((r[1] + r[3]) / 2)]; }

      function hint() {
        if (done) return;
        var next = order.filter(function (o) { return !o.solved; })[0], target, text;
        if (!next) { target = 'door'; text = 'Read the numbers in the order of the dots on the door.'; }
        else if (next.type === 'drawer' && !key.found) { target = 'rug'; text = 'Something is hidden under the rug.'; }
        else {
          target = next.type;
          text = { books: 'The dials copy the book colours, left to right.', frame: next.tilt ? 'Straighten the painting, then look behind it.' : 'The painting looks loose.',
            lamps: 'Try the switch in the middle first.', music: 'Tap Listen, then play the same notes.', candles: 'Read the note in the candle puzzle carefully.',
            drawer: key.held ? 'Tap the cabinet with the key.' : 'Tap the key below, then tap the cabinet.' }[next.type];
        }
        hints++; hintRing = { t: 0, target: target };
        api.sound('heart'); api.toast(text);
      }

      function tap(x, y) {
        if (done) return;
        var what = hitTest(x, y);
        if (!what) { if (key.held) { key.held = false; mainPanel(); } return; }
        api.sound('click');
        if (what === 'rug') {
          if (!objs.drawer) { api.toast('Only dust under here'); return; }
          if (key.found) { api.toast('Nothing else under the rug'); return; }
          key.found = true; key.anim = 0; api.sound('collect'); api.toast('A small brass key'); mainPanel(); return;
        }
        if (what === 'door') { openKeypad(); return; }
        var o = objs[what];
        if (o.solved) { api.toast('Already solved'); return; }
        if (what === 'frame') {
          if (o.tilt) { o.tilt = Math.max(0, o.tilt - 0.11); api.toast(o.tilt ? 'Almost straight' : 'Straight now. It moves a little'); return; }
          solve(o, 'Something was hidden behind the painting'); return;
        }
        if (what === 'drawer') {
          if (!key.held) { api.toast(key.found ? 'Locked. Tap the key below first' : 'Locked. It needs a small key'); return; }
          key.held = false; key.used = true; solve(o, 'The key turns'); return;
        }
        if (what === 'books') openBooks();
        else if (what === 'lamps') openLamps();
        else if (what === 'music') openMusic();
        else if (what === 'candles') openCandles();
      }

      // ---------------- drawing ----------------
      function tag(c, x, y, o, s) {
        var r = 13 * s;
        c.save(); c.translate(x, y); c.scale(s > 0 ? 1 : 1, 1);
        c.fillStyle = '#fff'; c.beginPath(); c.arc(0, 0, r + 3, 0, 6.29); c.fill();
        c.fillStyle = o.color; c.beginPath(); c.arc(0, 0, r, 0, 6.29); c.fill();
        c.fillStyle = '#fff'; c.font = '800 ' + Math.round(15 * s) + 'px "Bricolage Grotesque", sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle';
        c.fillText(o.digit, 0, 1); c.restore();
      }
      function draw(c) {
        var w = api.w, h = api.h, t = api.t;
        c.fillStyle = '#5b1f3a'; c.fillRect(0, 0, w, h * .5); c.fillStyle = '#2a1419'; c.fillRect(0, h * .5, w, h * .5);
        if (room.x > 0) { c.fillStyle = '#4a1830'; c.fillRect(0, 0, w, h); }
        var rw = room.w, rh = room.h, x0 = room.x, y0 = room.y;
        c.save(); c.beginPath(); c.rect(x0, y0, rw, rh); c.clip();
        var lampsLit = objs.lamps ? objs.lamps.on.filter(Boolean).length / objs.lamps.size : 1;
        // wall
        var g = c.createLinearGradient(0, y0, 0, V(.8));
        g.addColorStop(0, '#5b1f3a'); g.addColorStop(1, '#7a2a48');
        c.fillStyle = g; c.fillRect(x0, y0, rw, V(.8) - y0);
        // wallpaper stripes
        c.fillStyle = 'rgba(255,255,255,0.035)';
        for (var i = 0; i < 14; i++) c.fillRect(U(i / 14), y0, rw / 28, V(.62) - y0);
        // wainscot
        c.fillStyle = '#4a1830'; c.fillRect(x0, V(.62), rw, V(.8) - V(.62));
        c.fillStyle = 'rgba(255,255,255,.08)'; c.fillRect(x0, V(.62), rw, 3);
        for (var p = 0; p < 6; p++) { c.strokeStyle = 'rgba(255,255,255,.07)'; c.lineWidth = 2; c.strokeRect(U(.02 + p * .165), V(.655), rw * .14, rh * .11); }
        // floor
        var fg = c.createLinearGradient(0, V(.8), 0, y0 + rh);
        fg.addColorStop(0, '#3a2027'); fg.addColorStop(1, '#2a1419');
        c.fillStyle = fg; c.fillRect(x0, V(.8), rw, rh * .2);
        c.strokeStyle = 'rgba(255,255,255,.05)'; c.lineWidth = 1;
        for (var f = 1; f < 5; f++) { c.beginPath(); c.moveTo(x0, V(.8 + f * .04)); c.lineTo(x0 + rw, V(.8 + f * .04)); c.stroke(); }
        // warm light pool from the lamps
        K.glow(c, U(.82), V(.2), rw * .55, 'rgba(255,190,170,A)', 0.18 + 0.22 * lampsLit);

        drawDoor(c, t);
        // rug
        c.save(); c.translate(U(.46), V(.905)); c.scale(1, .32);
        var rugLift = key.found ? 0.06 : 0;
        c.fillStyle = '#c9455f'; c.beginPath(); c.arc(0, 0, rw * .2, 0, 6.29); c.fill();
        c.strokeStyle = '#f3c3cd'; c.lineWidth = 6; c.beginPath(); c.arc(0, 0, rw * .16, 0, 6.29); c.stroke();
        c.fillStyle = '#f3c3cd'; c.beginPath(); c.arc(0, 0, rw * .05, 0, 6.29); c.fill();
        c.restore();
        if (key.found && !key.used && !key.anim) { /* key is in the panel now */ }
        if (rugLift) { c.fillStyle = '#a8344d'; c.beginPath(); c.moveTo(U(.6), V(.9)); c.quadraticCurveTo(U(.66), V(.86), U(.64), V(.93)); c.closePath(); c.fill(); }

        drawShelf(c, t);
        drawFrame(c, t);
        drawLamps(c, t);
        drawCabinet(c, t);
        drawTable(c, t);
        c.restore();

        // hint ring
        if (hintRing) {
          var hc = center(hintRing.target), a = Math.max(0, 1 - hintRing.t / 2.6), rr = HIT[hintRing.target];
          c.strokeStyle = 'rgba(255,255,255,' + a + ')'; c.lineWidth = 3;
          K.rrect(c, U(rr[0]) - 4, V(rr[1]) - 4, (rr[2] - rr[0]) * rw + 8, (rr[3] - rr[1]) * rh + 8, 12); c.stroke();
          c.strokeStyle = 'rgba(255,111,145,' + a + ')'; c.lineWidth = 2;
          K.rrect(c, U(rr[0]) - 8, V(rr[1]) - 8, (rr[2] - rr[0]) * rw + 16, (rr[3] - rr[1]) * rh + 16, 14); c.stroke();
        }
        hearts.forEach(function (hh) { K.heart(c, hh.x, hh.y, 7, 'rgba(255,140,165,' + Math.min(1, hh.l) + ')'); });
      }

      function drawDoor(c, t) {
        var x = U(.69), y = V(.26), dw = room.w * .25, dh = room.h * .54;
        // frame
        c.fillStyle = '#2a0f1c'; c.fillRect(x - 6, y - 6, dw + 12, dh + 6);
        // light beyond the door
        if (doorOpen > 0) {
          var lg = c.createLinearGradient(x, y, x + dw, y + dh);
          lg.addColorStop(0, '#fff4ee'); lg.addColorStop(1, '#ffc2cf');
          c.fillStyle = lg; c.fillRect(x, y, dw, dh);
          K.drawPerson(c, x + dw * .5, y + dh * .97, room.w / 330, 'him', t, { reach: true });
        }
        // door leaf, swinging open
        var open = Math.min(1, doorOpen), lw = dw * (1 - open * 0.82);
        var dg = c.createLinearGradient(x, 0, x + lw, 0);
        dg.addColorStop(0, '#f3e6dc'); dg.addColorStop(1, '#e2cfc2');
        c.fillStyle = dg; c.fillRect(x, y, lw, dh);
        if (open < 0.6) {
          c.strokeStyle = 'rgba(90,30,50,.25)'; c.lineWidth = 2;
          c.strokeRect(x + lw * .14, y + dh * .08, lw * .72, dh * .34);
          c.strokeRect(x + lw * .14, y + dh * .5, lw * .72, dh * .4);
          // keypad plate
          c.fillStyle = '#2a0f1c'; K.rrect(c, x + lw * .7, y + dh * .45, lw * .2, dh * .14, 4); c.fill();
          for (var k = 0; k < 6; k++) { c.fillStyle = '#ffb3c4'; c.fillRect(x + lw * .73 + (k % 2) * lw * .08, y + dh * .47 + Math.floor(k / 2) * dh * .035, lw * .05, dh * .02); }
          // order dots
          var n = order.length, gap = Math.min(16, lw * .72 / n);
          for (var d = 0; d < n; d++) {
            c.fillStyle = order[d].color;
            c.beginPath(); c.arc(x + lw * .5 - gap * (n - 1) / 2 + d * gap, y + dh * .25, Math.min(5.5, gap * .36), 0, 6.29); c.fill();
          }
        }
      }
      function drawShelf(c, t) {
        var sy = V(.31);
        c.fillStyle = '#3a1222'; c.fillRect(U(.04), sy, room.w * .3, room.h * .02);
        c.fillStyle = 'rgba(0,0,0,.2)'; c.fillRect(U(.05), sy + room.h * .02, room.w * .28, room.h * .012);
        var b = objs.books, list = b ? b.colors : [0, 1, 2];
        var bw = room.w * .26 / Math.max(4, list.length + 1), bx = U(.06);
        list.forEach(function (ci, i) {
          var hh = room.h * (.13 + ((i * 37) % 5) * .008);
          c.fillStyle = b ? BOOK[ci] : '#7d4a5f';
          c.fillRect(bx, sy - hh, bw - 3, hh);
          c.fillStyle = 'rgba(255,255,255,.45)'; c.fillRect(bx + 3, sy - hh * .8, bw - 9, 2); c.fillRect(bx + 3, sy - hh * .3, bw - 9, 2);
          bx += bw;
        });
        // a leaning book and a small plant to finish the shelf
        c.save(); c.translate(bx + 4, sy); c.rotate(-0.28); c.fillStyle = '#d9c5b9'; c.fillRect(0, -room.h * .11, bw - 4, room.h * .11); c.restore();
        c.fillStyle = '#e9ddd5'; c.fillRect(U(.29), sy - room.h * .04, room.w * .04, room.h * .04);
        c.fillStyle = '#4f8a6b'; c.beginPath(); c.ellipse(U(.31), sy - room.h * .06, room.w * .03, room.h * .03, 0, 0, 6.29); c.fill();
        if (b && b.solved) tag(c, U(.19), sy - room.h * .21, b, 1);
      }
      function drawFrame(c, t) {
        var o = objs.frame, cx = U(.505), cy = V(.2), fw = room.w * .22, fh = room.h * .2;
        if (o && o.solved) {
          // the hidden safe behind
          c.fillStyle = '#2a0f1c'; K.rrect(c, cx - fw * .3, cy - fh * .3, fw * .6, fh * .6, 6); c.fill();
          tag(c, cx, cy, o, 1);
        }
        c.save();
        var swing = o && o.solved ? Math.min(1, o.anim * 2) : 0;
        c.translate(cx - fw / 2 - swing * fw * .55, cy);
        c.rotate((o ? o.tilt : 0) + swing * -0.08);
        c.scale(1 - swing * .25, 1);
        c.fillStyle = '#2a0f1c'; c.fillRect(-4, -fh / 2 - 4, fw + 8, fh + 8);
        // a little painted sunset: two hills and a sun, softly
        var pg = c.createLinearGradient(0, -fh / 2, 0, fh / 2);
        pg.addColorStop(0, '#ffb199'); pg.addColorStop(.6, '#ff7b95'); pg.addColorStop(1, '#a0225e');
        c.fillStyle = pg; c.fillRect(0, -fh / 2, fw, fh);
        c.fillStyle = '#fff1e6'; c.beginPath(); c.arc(fw * .62, -fh * .05, fh * .16, 0, 6.29); c.fill();
        c.fillStyle = '#5a1530'; c.beginPath(); c.moveTo(0, fh * .5); c.quadraticCurveTo(fw * .3, fh * .02, fw * .62, fh * .32); c.quadraticCurveTo(fw * .82, fh * .14, fw, fh * .24); c.lineTo(fw, fh * .5); c.fill();
        K.heart(c, fw * .3, fh * .2, 5, '#fff1e6');
        c.restore();
      }
      function drawLamps(c, t) {
        var L = objs.lamps, n = L ? L.size : 3;
        for (var i = 0; i < n; i++) {
          var x = U(.7 + (i + .5) * (.26 / n)), len = room.h * (.08 + (i % 2) * .05), on = L ? L.on[i] : true;
          c.strokeStyle = 'rgba(0,0,0,.45)'; c.lineWidth = 1.5; c.beginPath(); c.moveTo(x, V(0)); c.lineTo(x, V(0) + len); c.stroke();
          if (on) K.glow(c, x, V(0) + len + 6, 26, 'rgba(255,214,196,A)', .55 + Math.sin(t * 2 + i) * .05);
          c.fillStyle = on ? '#fff1e6' : '#5e2c40';
          c.beginPath(); c.arc(x, V(0) + len + 6, 6, 0, 6.29); c.fill();
          c.fillStyle = '#2a0f1c'; c.fillRect(x - 4, V(0) + len - 2, 8, 4);
        }
        if (L && L.solved) tag(c, U(.83), V(.2), L, .9);
      }
      function drawCabinet(c, t) {
        var o = objs.drawer, x = U(.05), y = V(.53), cw = room.w * .29, ch = room.h * .27;
        c.fillStyle = '#e9d6c8'; c.fillRect(x, y, cw, ch);
        c.fillStyle = 'rgba(0,0,0,.12)'; c.fillRect(x, y + ch - 6, cw, 6);
        var open = o && o.solved ? Math.min(1, o.anim * 2) : 0;
        for (var d = 0; d < 2; d++) {
          var dy = y + ch * (.12 + d * .44), dh = ch * .36, dx = x + cw * .08 + (d === 0 ? open * cw * .12 : 0);
          c.fillStyle = d === 0 && open ? '#f4e6db' : '#dcc4b4';
          c.fillRect(dx, dy, cw * .84, dh);
          c.fillStyle = '#7a2a48'; K.rrect(c, dx + cw * .37, dy + dh * .42, cw * .1, dh * .16, 3); c.fill();
          if (d === 0 && o && !o.solved) { c.fillStyle = '#2a0f1c'; c.beginPath(); c.arc(dx + cw * .42, dy + dh * .78, 2.5, 0, 6.29); c.fill(); }
        }
        if (o && o.solved) tag(c, x + cw * .78, y + ch * .3, o, 1);
        // music box on top
        var M = objs.music, mx = U(.12), my = V(.455), mw = room.w * .15, mh = room.h * .075;
        if (M) {
          var lid = M.solved ? 0.9 : 0;
          c.fillStyle = '#5a1530'; c.fillRect(mx, my, mw, mh);
          c.fillStyle = '#f08a9f'; c.fillRect(mx + mw * .1, my + mh * .35, mw * .8, mh * .12);
          c.save(); c.translate(mx, my); c.rotate(-lid); c.fillStyle = '#7a2a48'; c.fillRect(0, -mh * .3, mw, mh * .3); c.restore();
          if (M.solved) tag(c, mx + mw * .5, my - mh * .6, M, .9);
        } else {
          c.fillStyle = '#fff1e6'; c.fillRect(mx + mw * .3, my + mh * .1, mw * .25, mh * .9);
          c.fillStyle = '#4f8a6b'; c.beginPath(); c.arc(mx + mw * .42, my, mw * .16, 0, 6.29); c.fill();
        }
      }
      function drawTable(c, t) {
        var C = objs.candles, tx = U(.38), ty = V(.6), tw = room.w * .25;
        c.fillStyle = '#3a1222'; c.fillRect(tx, ty, tw, room.h * .02);
        c.fillRect(tx + tw * .1, ty, room.w * .012, room.h * .2); c.fillRect(tx + tw * .86, ty, room.w * .012, room.h * .2);
        var list = C ? C.h : [.5, .8];
        var gap = tw / (list.length + 1);
        list.forEach(function (h, i) {
          var x = tx + gap * (i + 1), ch = room.h * .13 * h, lit = C ? (C.solved || C.lit.indexOf(i) >= 0) : false;
          c.fillStyle = '#fff4ec'; c.fillRect(x - 4, ty - ch, 8, ch);
          c.strokeStyle = '#2a0f1c'; c.lineWidth = 1; c.beginPath(); c.moveTo(x, ty - ch); c.lineTo(x, ty - ch - 4); c.stroke();
          if (lit) {
            K.glow(c, x, ty - ch - 8, 18, 'rgba(255,170,120,A)', .6);
            c.fillStyle = '#ffd0a8'; c.beginPath(); c.ellipse(x, ty - ch - 9 + Math.sin(t * 9 + i) * .6, 3, 6, 0, 0, 6.29); c.fill();
          }
        });
        if (C && C.solved) tag(c, tx + tw / 2, ty + room.h * .08, C, 1);
      }

      return {
        start: function () { layout(); mainPanel(); hud(); },
        resize: layout,
        pointer: function (type, x, y) { if (type === 'down') tap(x, y); },
        update: function (dt) {
          if (limit && !done) {
            left -= dt;
            if (Math.ceil(left) !== Math.ceil(left + dt)) hud();
            if (left <= 0) { done = true; api.lose('The candles burned low before the door opened. Try the room again.'); }
          }
          order.forEach(function (o) { if (o.solved) o.anim += dt; });
          if (escaped) doorOpen = Math.min(1.2, doorOpen + dt * .8);
          if (hintRing) { hintRing.t += dt; if (hintRing.t > 2.6) hintRing = null; }
          hearts.forEach(function (hh) { hh.x += hh.vx * dt; hh.y += hh.vy * dt; hh.vy += 200 * dt; hh.l -= dt; });
          hearts = hearts.filter(function (hh) { return hh.l > 0; });
        },
        draw: draw
      };
      function hud() {
        var got = order.filter(function (o) { return o.solved; }).length;
        api.hud(got + ' of ' + order.length + ' found', limit ? fmt(left) : '');
      }
      function fmt(s) { s = Math.max(0, Math.ceil(s)); return Math.floor(s / 60) + ':' + ('0' + s % 60).slice(-2); }
    }
  });
})(window);
