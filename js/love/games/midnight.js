/* ==========================================================================
   Midnight Escape : run across the rooftops of a sleeping city.
   Hide by the chimneys when a searchlight sweeps, collect the notes that
   hold the door code, and meet him on the last roof under the moon.
   ========================================================================== */
(function (global) {
  'use strict';
  var K = global.LoveKit;
  if (!K) return;

  var NAMES = ['First rooftop', 'Chimney hops', 'The searchlight', 'Loose tiles', 'Two lights', 'The high road', 'Locked door',
    'Lifts in the dark', 'Moon over the river', 'Bright night', 'The long way', 'Rain on tin', 'Every light awake', 'Last train home', 'Midnight', 'The secret skyline'];
  var RUN = 6.2, JUMP = 13.2, GRAV = 34;

  function build(n, diff, R) {
    var len = 46 + n * 5, B = [], ledges = [], lights = [], notes = [], hearts = [], chims = [], checks = [];
    var x = 0, top = 8.2;
    B.push({ x: -6, w: 14, y: top, kind: 'roof' });
    x = 8;
    var count = 0, prevLift = false;
    while (x < len) {
      count++;
      var gap = 1.4 + R() * (1.0 + diff * 1.5);
      var ny = Math.max(5.6, Math.min(9.6, top + (R() - .5) * (2.4 + diff * 1.2)));
      var cap = prevLift ? 1.0 : 1.8;
      if (ny < top - cap) ny = top - cap;
      if (ny < top - 1) gap = Math.min(gap, 2.8);
      var w = 3.6 + R() * (6 - diff * 2.2);
      var kind = 'roof';
      if (n >= 4 && R() < 0.18 + diff * 0.18 && count > 1) { kind = 'crumble'; w = 2.4; }
      else if (n >= 8 && R() < 0.14 + diff * 0.12 && count > 1) { kind = 'lift'; w = 2.6; }
      if (kind === 'lift') ny = Math.max(ny, top);
      prevLift = kind === 'lift';
      var b = { x: x + gap, w: w, y: ny, kind: kind, base: ny, ph: R() * 6.28, t: 0, gone: 0 };
      B.push(b);
      if (kind === 'roof' && w > 4.4 && R() < .75) chims.push({ x: b.x + 1 + R() * (w - 2), b: b });
      if (kind === 'roof' && R() < .7) hearts.push({ x: b.x + w * (.3 + R() * .4), y: ny - 1.2, got: false });
      // the high road: a ledge with treasure above some gaps
      if (n >= 3 && R() < .3) { var l = { x: b.x - gap * .4, w: 2.2, y: ny - 2.6, kind: 'ledge' }; ledges.push(l); hearts.push({ x: l.x + 1.1, y: l.y - 1, got: false }); }
      x = b.x + w; top = ny;
    }
    var last = { x: x + 1.6, w: 9, y: Math.min(8.4, top + .4), kind: 'roof', final: true };
    B.push(last);
    // searchlights
    var nl = n <= 2 ? 0 : Math.min(7, 1 + Math.floor((n - 2) * 0.55));
    for (var i = 0; i < nl; i++) {
      lights.push({ bx: 10 + (len - 10) * (i + .5) / nl + (R() - .5) * 4, amp: 0.42 + diff * 0.2, sp: 0.5 + diff * 0.55 + R() * .2, ph: R() * 6.28, half: 0.085 + diff * .02 });
    }
    // every light gets a chimney close by so there is always somewhere to hide
    lights.forEach(function (L) {
      var nearest = B.filter(function (b) { return b.kind === 'roof' && !b.final && b.w >= 3; }).sort(function (a, c) { return Math.abs(a.x + a.w / 2 - L.bx) - Math.abs(c.x + c.w / 2 - L.bx); })[0];
      if (nearest && !chims.some(function (c) { return c.b === nearest; })) chims.push({ x: nearest.x + nearest.w / 2, b: nearest });
    });
    // notes: the door code
    var nn = n <= 3 ? 2 : n <= 9 ? 3 : 4;
    var roofs = B.filter(function (b) { return b.kind === 'roof' && !b.final && b.x > 4; });
    for (var k = 0; k < nn; k++) {
      var host = roofs[Math.min(roofs.length - 1, Math.floor((k + .6) * roofs.length / nn))];
      notes.push({ x: host.x + host.w * .5, y: host.y - 1.3, d: Math.floor(R() * 10), got: false });
    }
    notes.sort(function (a, c) { return a.x - c.x; });
    [.33, .66].forEach(function (f) {
      var c = roofs[Math.floor(f * roofs.length)];
      if (c) checks.push({ x: c.x + .8, y: c.y, on: false });
    });
    return { B: B, ledges: ledges, lights: lights, notes: notes, hearts: hearts, chims: chims, checks: checks, end: last, len: last.x + last.w };
  }

  K.register({
    key: 'midnight', title: 'Midnight Escape', icon: '',
    tagline: 'Run across the sleeping rooftops, hide from the searchlights and find the door to him.',
    theme: { bg: '', accent: '#e0284f' },
    levels: 15,
    levelName: function (n) { return NAMES[n - 1]; },
    intro: function (n) {
      var t = 'Hold the arrows to run and tap Jump to leap between roofs. Pick up every note on the way.';
      if (n === 3) t = 'A searchlight sweeps the sky. Stand by a chimney while it passes and it cannot see you.';
      if (n === 4) t = 'Cracked tiles fall a moment after you land. Keep moving.';
      if (n === 7) t = 'The last door is locked now. The notes you collect, left to right, are its code.';
      if (n === 8) t = 'Some roofs are little lifts that rise and fall. Time your jump.';
      return t + ' Hearts on the high ledges add to your stars.';
    },
    create: function (api) {
      var R = api.rng(api.level * 7919 + 3), L = build(api.level, api.diff, R);
      var p = { x: 1, y: L.B[0].y, vx: 0, vy: 0, ground: null, face: 1, coyote: 0, buf: 0 };
      var keys = { l: false, r: false }, cam = 0, u = 40, t = 0, done = false, lives = 3, caught = 0, flash = 0, spawn = { x: 1, y: L.B[0].y };
      var hidden = false, sparks = [], doorOpen = 0, codeMode = api.level >= 7, padOpen = false, entered = '';
      var stars = [];
      for (var i = 0; i < 70; i++) stars.push({ x: R(), y: R() * .55, r: R() * 1.3 + .3, ph: R() * 6 });
      var sky = []; for (var j = 0; j < 40; j++) sky.push({ x: j * 3.2 + R() * 2, h: 2 + R() * 4, w: 1.6 + R() * 2.2, lit: R() });

      function layout() { u = api.h / 12; }
      function ku(e) { if (e.key === 'ArrowLeft' || e.key === 'a') keys.l = false; if (e.key === 'ArrowRight' || e.key === 'd') keys.r = false; }
      function hud() {
        var got = L.notes.filter(function (n) { return n.got; }).length;
        api.hud('Notes ' + got + ' / ' + L.notes.length, lives + (lives === 1 ? ' heart' : ' hearts'));
      }
      function solids() { return L.B.filter(function (b) { return !b.gone; }); }

      function controls() {
        var ar = function (r) { return '<svg viewBox="0 0 24 24" width="24" height="24" style="transform:rotate(' + r + 'deg)"><path d="M15 6l-6 6 6 6" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"/></svg>'; };
        api.controls.innerHTML = '<div class="me-pad"><div class="me-lr"><button class="fr-b me-b" data-k="l" type="button" aria-label="Left">' + ar(0) + '</button>' +
          '<button class="fr-b me-b" data-k="r" type="button" aria-label="Right">' + ar(180) + '</button></div>' +
          '<button class="lk-btn lk-btn--wide lk-btn--red me-jump" type="button">Jump</button></div>';
        api.controls.querySelectorAll('.me-b').forEach(function (b) {
          var k = b.getAttribute('data-k');
          var on = function (e) { e.preventDefault(); keys[k] = true; b.classList.add('on'); };
          var off = function () { keys[k] = false; b.classList.remove('on'); };
          b.addEventListener('pointerdown', on); b.addEventListener('pointerup', off); b.addEventListener('pointerleave', off); b.addEventListener('pointercancel', off);
        });
        var jb = api.controls.querySelector('.me-jump');
        jb.addEventListener('pointerdown', function (e) { e.preventDefault(); p.buf = 0.14; });
      }
      function keypad() {
        padOpen = true; entered = '';
        var html = [1, 2, 3, 4, 5, 6, 7, 8, 9, 'del', 0, 'ok'].map(function (k) { return '<button type="button" class="sr-pad' + (k === 'ok' ? ' ok' : '') + '" data-k="' + k + '">' + (k === 'del' ? 'Back' : k === 'ok' ? 'Open' : k) + '</button>'; }).join('');
        api.controls.innerHTML = '<div class="sr-puz"><div class="sr-puz-top"><p class="sr-kick">The rooftop door</p></div><p class="sr-say">Your notes, left to right, make the code.</p><div class="sr-display"></div><div class="sr-pad-grid">' + html + '</div></div>';
        var disp = api.controls.querySelector('.sr-display');
        function show() { var s = ''; for (var i = 0; i < L.notes.length; i++) s += '<span>' + (entered[i] || '') + '</span>'; disp.innerHTML = s; }
        show();
        api.controls.querySelectorAll('.sr-pad').forEach(function (b) {
          b.onclick = function () {
            var k = b.getAttribute('data-k');
            if (k === 'del') entered = entered.slice(0, -1);
            else if (k === 'ok') {
              if (entered === L.notes.map(function (n) { return n.d; }).join('')) { open(); return; }
              entered = ''; caught++; api.sound('invalid'); api.toast('Not that one. Check your notes');
              disp.classList.remove('shake'); void disp.offsetWidth; disp.classList.add('shake');
            } else if (entered.length < L.notes.length) { entered += k; api.sound('click'); }
            show();
          };
        });
      }
      function open() {
        padOpen = false; doorOpen = 0.001; api.sound('unlock'); api.toast('The door opens');
        controls();
      }
      function win() {
        if (done) return; done = true; api.sound('reunite');
        var hg = L.hearts.filter(function (h) { return h.got; }).length / Math.max(1, L.hearts.length);
        var st = caught === 0 && hg >= .6 ? 3 : caught <= 1 && hg >= .3 ? 2 : 1;
        setTimeout(function () { api.win(st, { text: (caught ? 'Spotted ' + caught + ' time' + (caught > 1 ? 's' : '') : 'Never seen once') + ', ' + Math.round(hg * 100) + '% of the hearts.' }); }, 1300);
      }
      function lose(msg) {
        caught++; lives--; flash = 1.1; api.sound('hit'); hud();
        if (lives <= 0) { done = true; api.lose('The city woke up before you reached the door. The rooftops will wait for you.'); return; }
        api.toast(msg);
        p.x = spawn.x; p.y = spawn.y; p.vx = 0; p.vy = 0; p.ground = null;
      }
      function burst(x, y, col) { for (var i = 0; i < 12; i++) sparks.push({ x: x, y: y, vx: (Math.random() - .5) * 5, vy: -Math.random() * 5, l: .8, c: col }); }

      function physics(dt) {
        var dir = (keys.r ? 1 : 0) - (keys.l ? 1 : 0);
        if (dir) p.face = dir;
        p.vx += (dir * RUN - p.vx) * Math.min(1, dt * (p.ground ? 14 : 6));
        p.buf = Math.max(0, p.buf - dt); p.coyote = p.ground ? 0.1 : Math.max(0, p.coyote - dt);
        if (p.buf > 0 && (p.ground || p.coyote > 0)) { p.vy = -JUMP; p.ground = null; p.coyote = 0; p.buf = 0; api.sound('jump'); }
        p.vy = Math.min(22, p.vy + GRAV * dt);
        // carry on lifts
        var all = solids();
        all.forEach(function (b) {
          if (b.kind === 'lift') { var oy = b.y; b.y = b.base + Math.sin(t * 1.3 + b.ph) * 0.8; if (p.ground === b) p.y += b.y - oy; }
        });
        var hw = .28, ph = 1.5;
        p.x += p.vx * dt;
        all.forEach(function (b) {
          if (p.x + hw > b.x && p.x - hw < b.x + b.w && p.y > b.y + .05 && p.y - ph < 14) {
            if (p.vx > 0 && p.x - hw < b.x) p.x = b.x - hw; else if (p.vx < 0 && p.x + hw > b.x + b.w) p.x = b.x + b.w + hw;
          }
        });
        p.x = Math.max(-5, p.x);
        var py0 = p.y; p.y += p.vy * dt; p.ground = null;
        all.concat(L.ledges).forEach(function (b) {
          if (p.vy >= 0 && p.x + hw > b.x && p.x - hw < b.x + b.w && py0 <= b.y + .02 && p.y >= b.y) { p.y = b.y; p.vy = 0; p.ground = b; }
        });
        if (p.ground && p.ground.kind === 'crumble') { p.ground.t += dt; if (p.ground.t > .55 && !p.ground.gone) { p.ground.gone = 3; api.sound('slide'); } }
        L.B.forEach(function (b) { if (b.gone) { b.gone -= dt; if (b.gone <= 0) { b.gone = 0; b.t = 0; } } });
        if (p.y > 13.5) lose('You slipped between the roofs. Back to the last antenna');
      }

      return {
        start: function () { layout(); controls(); hud(); addEventListener('keyup', ku); },
        stop: function () { removeEventListener('keyup', ku); },
        resize: layout,
        key: function (type, e) {
          if (e.key === 'ArrowLeft' || e.key === 'a') keys.l = true;
          if (e.key === 'ArrowRight' || e.key === 'd') keys.r = true;
          if (e.key === ' ' || e.key === 'ArrowUp' || e.key === 'w') { e.preventDefault(); p.buf = .14; }
        },
        update: function (dt) {
          t += dt; flash = Math.max(0, flash - dt);
          sparks.forEach(function (s) { s.x += s.vx * dt; s.y += s.vy * dt; s.vy += 9 * dt; s.l -= dt; }); sparks = sparks.filter(function (s) { return s.l > 0; });
          if (doorOpen) doorOpen = Math.min(1, doorOpen + dt * 1.2);
          if (done) return;
          if (!padOpen) physics(dt);
          // pickups
          L.notes.forEach(function (n) { if (!n.got && Math.abs(n.x - p.x) < .7 && Math.abs(n.y - (p.y - .8)) < 1.1) { n.got = true; api.sound('collect'); api.toast(codeMode ? 'A note: ' + n.d : 'A note for the door'); burst(n.x, n.y, '#ffd0dc'); hud(); } });
          L.hearts.forEach(function (h) { if (!h.got && Math.abs(h.x - p.x) < .6 && Math.abs(h.y - (p.y - .8)) < 1) { h.got = true; api.sound('heart'); burst(h.x, h.y, '#ff6f91'); } });
          L.checks.forEach(function (c) { if (!c.on && p.x > c.x) { c.on = true; spawn = { x: c.x, y: c.y }; api.toast('Saved at the antenna'); api.sound('powerupPickup'); } });
          // searchlights
          hidden = L.chims.some(function (c) { return !c.b.gone && Math.abs(c.x - p.x) < .75 && p.ground === c.b; });
          if (!hidden && flash <= 0) {
            var cx = p.x, cy = p.y - .8;
            L.lights.forEach(function (lt) {
              var a = -Math.PI / 2 + lt.amp * Math.sin(t * lt.sp + lt.ph);
              var ang = Math.atan2(cy - 14, cx - lt.bx);
              if (Math.abs(ang - a) < lt.half && !done && flash <= 0) lose('The searchlight saw you. Hide by a chimney next time');
            });
          }
          // the door
          var e = L.end;
          if (p.x > e.x + e.w - 3.4 && p.ground === e) {
            var all = L.notes.every(function (n) { return n.got; });
            if (!doorOpen) {
              if (!all) { if (!this._warned) { api.toast('The door needs every note'); this._warned = true; } p.x = Math.min(p.x, e.x + e.w - 3.4); }
              else if (codeMode) { if (!padOpen) { keys.l = keys.r = false; keypad(); } p.x = Math.min(p.x, e.x + e.w - 3.4); }
              else open();
            } else if (doorOpen >= 1 && p.x > e.x + e.w - 2.6) win();
          } else this._warned = false;
          var want = p.x - api.w / u * 0.38;
          cam += (want - cam) * Math.min(1, dt * 5);
          cam = Math.max(-3, Math.min(cam, L.len - api.w / u + 1));
        },
        draw: function (c) {
          var w = api.w, h = api.h, U = u;
          var g = c.createLinearGradient(0, 0, 0, h);
          g.addColorStop(0, '#120c2a'); g.addColorStop(.6, '#3a1640'); g.addColorStop(1, '#5b1f3a');
          c.fillStyle = g; c.fillRect(0, 0, w, h);
          stars.forEach(function (s) { c.globalAlpha = .4 + .4 * Math.sin(t * 1.5 + s.ph); c.fillStyle = '#fff'; c.beginPath(); c.arc(s.x * w, s.y * h, s.r, 0, 6.29); c.fill(); });
          c.globalAlpha = 1;
          // moon
          var mx = w * .8 - cam * U * .03, my = h * .16;
          K.glow(c, mx, my, U * 3, 'rgba(255,220,230,A)', .25);
          c.fillStyle = '#fff1f4'; c.beginPath(); c.arc(mx, my, U * .9, 0, 6.29); c.fill();
          // far skyline (parallax)
          c.fillStyle = '#2a1238';
          sky.forEach(function (b) {
            var x = (b.x - cam * .35) * U % (w + 4 * U); if (x < -3 * U) x += w + 4 * U;
            c.fillRect(x, h - (b.h + 3.5) * U, b.w * U, (b.h + 3.5) * U);
            if (b.lit > .5) { c.fillStyle = 'rgba(255,190,160,.35)'; c.fillRect(x + U * .3, h - (b.h + 2.8) * U, U * .25, U * .3); c.fillStyle = '#2a1238'; }
          });
          // searchlight beams
          L.lights.forEach(function (lt) {
            var a = -Math.PI / 2 + lt.amp * Math.sin(t * lt.sp + lt.ph), bx = (lt.bx - cam) * U, by = 14 * U, len = 16 * U;
            var bg = c.createLinearGradient(bx, by, bx + Math.cos(a) * len, by + Math.sin(a) * len);
            bg.addColorStop(0, 'rgba(255,236,220,.5)'); bg.addColorStop(1, 'rgba(255,236,220,0)');
            c.fillStyle = bg; c.beginPath(); c.moveTo(bx, by);
            c.lineTo(bx + Math.cos(a - lt.half) * len, by + Math.sin(a - lt.half) * len);
            c.lineTo(bx + Math.cos(a + lt.half) * len, by + Math.sin(a + lt.half) * len); c.closePath(); c.fill();
          });
          // buildings
          L.B.forEach(function (b) {
            if (b.gone) return;
            var x = (b.x - cam) * U, y = b.y * U, bw = b.w * U;
            if (x > w || x + bw < 0) return;
            c.fillStyle = b.kind === 'lift' ? '#4a2a52' : '#2b1430'; c.fillRect(x, y, bw, h - y + 2);
            c.fillStyle = b.kind === 'crumble' ? '#9c6a6a' : b.kind === 'lift' ? '#c76a8a' : '#6b3552'; c.fillRect(x - 2, y, bw + 4, U * .22);
            if (b.kind === 'crumble') { c.strokeStyle = '#2b1430'; c.lineWidth = 2; c.beginPath(); c.moveTo(x + bw * .3, y); c.lineTo(x + bw * .45, y + U * .22); c.moveTo(x + bw * .7, y); c.lineTo(x + bw * .6, y + U * .22); c.stroke(); if (b.t > .2) { c.save(); c.translate(Math.sin(t * 60) * 1.5, 0); c.restore(); } }
            if (b.kind !== 'lift') for (var wy = y + U * .8; wy < h; wy += U * 1.1) for (var wx = x + U * .5; wx < x + bw - U * .5; wx += U * 1.1) {
              var on = ((Math.floor(wx / U) * 7 + Math.floor(wy / U) * 13) % 5) === 0;
              c.fillStyle = on ? 'rgba(255,196,170,.75)' : 'rgba(255,255,255,.05)'; c.fillRect(wx, wy, U * .45, U * .55);
            }
            if (b.final) {
              var dx = (b.x + b.w - 2.6 - cam) * U, dy = y - U * 2.1;
              c.fillStyle = '#3a1a3f'; c.fillRect(dx - U * .2, dy - U * .2, U * 1.6, U * 2.3);
              c.fillStyle = doorOpen ? '#ffe3d6' : '#c9455f'; c.fillRect(dx, dy, U * 1.2 * (1 - doorOpen * .85), U * 2.1);
              if (doorOpen) { K.glow(c, dx + U * .6, dy + U, U * 2, 'rgba(255,200,190,A)', .5 * doorOpen); }
              K.drawPerson(c, (b.x + b.w - 1.2 - cam) * U, y, U / 38, 'him', t, { flip: true, reach: doorOpen >= 1 });
            }
          });
          L.ledges.forEach(function (l) { var x = (l.x - cam) * U; c.fillStyle = '#6b3552'; c.fillRect(x, l.y * U, l.w * U, U * .18); c.strokeStyle = 'rgba(0,0,0,.4)'; c.lineWidth = 2; c.beginPath(); c.moveTo(x + U * .3, l.y * U); c.lineTo(x + U * .3, l.y * U + U); c.moveTo(x + l.w * U - U * .3, l.y * U); c.lineTo(x + l.w * U - U * .3, l.y * U + U); c.stroke(); });
          L.chims.forEach(function (ch) {
            if (ch.b.gone) return;
            var x = (ch.x - cam) * U, y = ch.b.y * U;
            c.fillStyle = '#4a2236'; c.fillRect(x - U * .45, y - U * 1.4, U * .9, U * 1.4);
            c.fillStyle = '#6b3552'; c.fillRect(x - U * .55, y - U * 1.5, U * 1.1, U * .2);
            c.fillStyle = 'rgba(255,255,255,.08)'; c.beginPath(); c.arc(x, y - U * 1.9 - Math.sin(t + ch.x) * 4, U * .25, 0, 6.29); c.fill();
          });
          L.checks.forEach(function (ck) { var x = (ck.x - cam) * U, y = ck.y * U; c.strokeStyle = '#a08a98'; c.lineWidth = 2; c.beginPath(); c.moveTo(x, y); c.lineTo(x, y - U * 2); c.moveTo(x - U * .4, y - U * 1.6); c.lineTo(x + U * .4, y - U * 1.6); c.stroke(); c.fillStyle = ck.on ? '#ff6f91' : '#5a4a55'; c.beginPath(); c.arc(x, y - U * 2.05, 4, 0, 6.29); c.fill(); if (ck.on) K.glow(c, x, y - U * 2.05, 14, 'rgba(255,111,145,A)', .6); });
          L.hearts.forEach(function (hh) { if (!hh.got) K.heart(c, (hh.x - cam) * U, hh.y * U + Math.sin(t * 3 + hh.x) * 3, U * .32, '#ff6f91'); });
          L.notes.forEach(function (n) {
            if (n.got) return;
            var x = (n.x - cam) * U, y = n.y * U + Math.sin(t * 2.5 + n.x) * 3;
            K.glow(c, x, y, U, 'rgba(255,220,230,A)', .45);
            c.save(); c.translate(x, y); c.rotate(-.12); c.fillStyle = '#fff4ee'; c.fillRect(-U * .32, -U * .4, U * .64, U * .8);
            c.fillStyle = '#e0284f'; c.font = '800 ' + Math.round(U * .44) + 'px "Bricolage Grotesque",sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle';
            c.fillText(codeMode ? n.d : '♥', 0, 1); c.restore();
          });
          // her
          if (!(flash > 0 && Math.floor(flash * 10) % 2)) {
            c.globalAlpha = hidden ? .55 : 1;
            K.drawPerson(c, (p.x - cam) * U, p.y * U, U / 38, 'her', t, { walk: Math.abs(p.vx) > .5 && p.ground, flip: p.face < 0 });
            c.globalAlpha = 1;
          }
          sparks.forEach(function (s) { c.globalAlpha = Math.max(0, s.l); c.fillStyle = s.c; c.beginPath(); c.arc((s.x - cam) * U, s.y * U, 2.6, 0, 6.29); c.fill(); });
          c.globalAlpha = 1;
          if (hidden) { c.fillStyle = 'rgba(255,255,255,.75)'; c.font = '600 12px "DM Sans",sans-serif'; c.textAlign = 'center'; c.fillText('hidden', (p.x - cam) * U, p.y * U - U * 2.1); }
        }
      };
    }
  });
})(window);
