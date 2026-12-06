/* ==========================================================================
   The Enchanted Forest : push stones, build bridges, free the little
   creatures and find your way to him. Boss glades hold a wandering shadow
   that only fades when every lantern is lit.
   Map key:  # tree   . grass   P start   S stone   o plate   O stone on plate
             G gate (opens when every plate is covered)   ~ water (a stone makes a bridge)
             c creature   L lantern   E him, the way out
   ========================================================================== */
(function (global) {
  'use strict';
  var K = global.LoveKit;
  if (!K) return;

  var MAPS = [
    // 1 Easy
    ['#########',
     '#P..#..E#',
     '#.#...#.#',
     '#...c...#',
     '#.##.##.#',
     '#.......#',
     '#..#.#..#',
     '#.c...#.#',
     '#########'],
    ['#########',
     '#P......#',
     '#.##S##.#',
     '#.......#',
     '#~~~~~~~#',
     '#...c...#',
     '#.#...#.#',
     '#c....#E#',
     '#########'],
    ['#########',
     '#P..#...#',
     '#.S.#.c.#',
     '#...G...#',
     '#.o.#.#.#',
     '#...#..E#',
     '#########'],
    // 4 Moderate
    ['#########',
     '#P.....c#',
     '#.#S#.#.#',
     '#.......#',
     '#~~~.~~~#',
     '#c..S..o#',
     '###.#####',
     '#c..G..E#',
     '#########'],
    ['#########',
     '#P..#..c#',
     '#.S.#.#.#',
     '#...L...#',
     '#.#.#.#.#',
     '#L.....L#',
     '#.##.##.#',
     '#c.....E#',
     '#########'],
    ['#########',
     '#P...#.c#',
     '#.S..#..#',
     '#..S.G..#',
     '##.###.##',
     '#o...o..#',
     '#.#.#.#.#',
     '#c.....E#',
     '#########'],
    // 7 Challenging
    ['#########',
     '#P.~.c.##',
     '#.S~.#..#',
     '#..~.S..#',
     '#.#~~~#.#',
     '#c..S...#',
     '#.#####.#',
     '#~~~E..c#',
     '#########'],
    ['#########',
     '#P..#c..#',
     '#.SS#.S.#',
     '#..o#...#',
     '#.o.G...#',
     '###.#.###',
     '#c..#..E#',
     '#########'],
    ['#########',
     '#P.S...c#',
     '#.##.##.#',
     '#..S~...#',
     '#.#.~.#.#',
     '#~~.~.~~#',
     '#c....So#',
     '####G####',
     '#c.....E#',
     '#########'],
    // 10 Difficult
    ['#########',
     '#P..L..c#',
     '#.S.#.S.#',
     '#...~...#',
     '#L#.~.#L#',
     '#...~...#',
     '#.#.~.#.#',
     '#c..~..E#',
     '#########'],
    ['#########',
     '#P.S.#.c#',
     '#..#.S..#',
     '#.S..#..#',
     '#.#o.G.o#',
     '#c.o.#..#',
     '#.##.#.E#',
     '#########'],
    ['##########',
     '#P.S~...c#',
     '#...~.#..#',
     '#.S.~.S..#',
     '##.###.#.#',
     '#c...o...#',
     '#.##.##.##',
     '#..S.....#',
     '#o.#G#.c.#',
     '#..#E#...#',
     '##########'],
    // 13 Expert
    ['##########',
     '#P...#..c#',
     '#.S..#.#.#',
     '#..S.G...#',
     '#.o..#~~.#',
     '#..o.#~c.#',
     '#.o..#~~.#',
     '#c.S.#.S.#',
     '#..#.#..E#',
     '##########'],
    ['##########',
     '#P..~~..c#',
     '#.S.~~...#',
     '#...~~.S.#',
     '#.S.~~.#.#',
     '#c..~~...#',
     '#.#.~~.#o#',
     '#...~~...#',
     '#.G.~~..##',
     '#E#.~~..c#',
     '##########'],
    ['##########',
     '#P...L..c#',
     '#.S.#.#S.#',
     '#..~~~~..#',
     '#L.~.c~.L#',
     '#..~~.~..#',
     '#........#',
     '#.#.L#.#.#',
     '#c.....E.#',
     '##########'],
    // secret
    ['##########',
     '#P.S.~.c.#',
     '#.#S.~.#.#',
     '#..S.~S..#',
     '#.#.o~.L.#',
     '#c..oG...#',
     '#.##.#~#.#',
     '#L..S.~.c#',
     '#.#..L.#E#',
     '##########']
  ];
  var NAMES = ['First steps', 'Stepping stones', 'The old gate', 'Two rivers', 'The shadow glade', 'Twin plates', 'Water maze',
    'Mirror paths', 'Moss and stone', 'The long night', 'The tangled wood', 'Deep river', 'Heart of the forest', 'The far shore', 'The shadow queen', 'Moonlit secret'];
  var PARS = [18, 22, 12, 34, 24, 28, 23, 31, 37, 24, 21, 69, 40, 50, 35, 30]; // shortest paths, from the solver
  var BOSS = { 5: 1, 10: 1, 15: 1, 16: 1 };

  function fog(n) { return n <= 3 ? 0 : n <= 9 ? 4.6 : n <= 12 ? 3.8 : 3.2; }

  function parse(rows) {
    var m = { w: rows[0].length, h: rows.length, grid: [], stones: [], plates: [], creatures: [], lanterns: [], gates: [], start: 0, exit: 0 };
    rows.forEach(function (row, y) {
      for (var x = 0; x < m.w; x++) {
        var ch = row[x] || '#', i = y * m.w + x, t = '.';
        if (ch === '#') t = '#';
        else if (ch === '~') t = '~';
        else if (ch === 'G') { t = 'G'; m.gates.push(i); }
        else if (ch === 'o' || ch === 'O') { m.plates.push(i); if (ch === 'O') m.stones.push(i); }
        else if (ch === 'S') m.stones.push(i);
        else if (ch === 'c') m.creatures.push(i);
        else if (ch === 'L') m.lanterns.push(i);
        else if (ch === 'P') m.start = i;
        else if (ch === 'E') m.exit = i;
        m.grid.push(t);
      }
    });
    return m;
  }

  // One rule set, shared by the game and the solver.
  function step(m, s, dx, dy) {
    var x = s.p % m.w, y = (s.p / m.w) | 0, tx = x + dx, ty = y + dy;
    if (tx < 0 || ty < 0 || tx >= m.w || ty >= m.h) return null;
    var t = ty * m.w + tx;
    function solid(i) {
      var g = m.grid[i];
      if (g === '#') return true;
      if (g === 'G' && !s.gate) return true;
      if (g === '~' && s.bridges.indexOf(i) < 0) return true;
      return false;
    }
    if (solid(t)) return null;
    var stones = s.stones, pushed = -1;
    var si = stones.indexOf(t);
    if (si >= 0) {
      var bx = tx + dx, by = ty + dy;
      if (bx < 0 || by < 0 || bx >= m.w || by >= m.h) return null;
      var b = by * m.w + bx, g = m.grid[b];
      if (g === '#' || (g === 'G' && !s.gate) || stones.indexOf(b) >= 0) return null;
      if (m.creatures.indexOf(b) >= 0 && s.rescued.indexOf(b) < 0) return null;
      if (b === m.exit || m.lanterns.indexOf(b) >= 0) return null;
      stones = stones.slice();
      var bridges = s.bridges;
      if (g === '~' && bridges.indexOf(b) < 0) { stones.splice(si, 1); bridges = bridges.concat([b]); pushed = -2; }
      else { stones[si] = b; pushed = b; }
      s = { p: t, stones: stones, bridges: bridges, rescued: s.rescued, lit: s.lit, gate: s.gate };
    } else s = { p: t, stones: stones, bridges: s.bridges, rescued: s.rescued, lit: s.lit, gate: s.gate };
    if (m.creatures.indexOf(t) >= 0 && s.rescued.indexOf(t) < 0) s.rescued = s.rescued.concat([t]);
    if (m.lanterns.indexOf(t) >= 0 && s.lit.indexOf(t) < 0) s.lit = s.lit.concat([t]);
    if (!s.gate && m.plates.length && m.plates.every(function (pl) { return s.stones.indexOf(pl) >= 0; })) s.gate = true;
    s.pushed = pushed;
    return s;
  }
  function ready(m, s) { return s.rescued.length === m.creatures.length && s.lit.length === m.lanterns.length; }
  function initial(m) { return { p: m.start, stones: m.stones.slice(), bridges: [], rescued: [], lit: [], gate: !m.plates.length }; }

  // breadth-first search for the fewest moves; used for par
  function solve(m, maxStates) {
    var D = [[0, -1], [1, 0], [0, 1], [-1, 0]];
    var s0 = initial(m), seen = {}, q = [[s0, 0]], head = 0;
    function key(s) { return s.p + '|' + s.stones.slice().sort().join(',') + '|' + s.bridges.slice().sort().join(',') + '|' + s.rescued.length + s.rescued.slice().sort().join(',') + '|' + s.lit.slice().sort().join(',') + (s.gate ? 'g' : ''); }
    seen[key(s0)] = 1;
    while (head < q.length) {
      var cur = q[head++];
      if (head > (maxStates || 400000)) return -1;
      for (var d = 0; d < 4; d++) {
        var n = step(m, cur[0], D[d][0], D[d][1]);
        if (!n) continue;
        if (n.p === m.exit) { if (ready(m, n)) return cur[1] + 1; continue; }
        var k = key(n);
        if (seen[k]) continue;
        seen[k] = 1; q.push([n, cur[1] + 1]);
      }
    }
    return -1;
  }

  // ---------------- drawing helpers ----------------
  function bunny(c, x, y, s, t, hop) {
    var b = Math.abs(Math.sin(t * 6)) * (hop ? 4 : 1.2) * s;
    c.save(); c.translate(x, y - b); c.scale(s, s);
    c.fillStyle = 'rgba(0,0,0,.18)'; c.beginPath(); c.ellipse(0, 9 + b / s, 9, 3, 0, 0, 6.29); c.fill();
    c.fillStyle = '#fff7f2';
    c.beginPath(); c.ellipse(-4, -12, 2.6, 7, -0.2, 0, 6.29); c.ellipse(4, -12, 2.6, 7, 0.2, 0, 6.29); c.fill();
    c.fillStyle = '#ffb3c4'; c.beginPath(); c.ellipse(-4, -12, 1.2, 4.5, -0.2, 0, 6.29); c.ellipse(4, -12, 1.2, 4.5, 0.2, 0, 6.29); c.fill();
    c.fillStyle = '#fff7f2'; c.beginPath(); c.ellipse(0, 2, 9, 8, 0, 0, 6.29); c.fill(); c.beginPath(); c.arc(0, -5, 6.5, 0, 6.29); c.fill();
    c.fillStyle = '#2a0f1c'; c.beginPath(); c.arc(-2.4, -6, 1.1, 0, 6.29); c.arc(2.4, -6, 1.1, 0, 6.29); c.fill();
    c.fillStyle = '#ff6f91'; c.beginPath(); c.arc(0, -3.6, 1.1, 0, 6.29); c.fill();
    c.restore();
  }

  K.register({
    key: 'forest', title: 'The Enchanted Forest', icon: '',
    tagline: 'Push the mossy stones, build bridges and free every little creature on the way to him.',
    theme: { bg: '', accent: '#e0284f' },
    levels: 15,
    maps: MAPS, _parse: parse, _solve: solve,
    levelName: function (n) { return NAMES[n - 1]; },
    intro: function (n) {
      var t = 'Swipe or use the arrows to walk. Free every bunny, then reach him.';
      if (n === 2) t = 'Push a stone into the water to make a bridge. Free every bunny, then reach him.';
      if (n === 3) t = 'Push the stone onto the glowing plate to open the gate.';
      if (BOSS[n]) t = 'A shadow wanders this glade. Light every lantern to send it away, and keep out of its reach.';
      if (fog(n)) t += ' Mist hides the far trees.';
      return t + ' Stuck? Undo is free.';
    },
    create: function (api) {
      var m = parse(MAPS[api.level - 1]);
      var s = initial(m), hist = [], moves = 0, done = false, t = 0;
      var par = PARS[api.level - 1];
      var seen = {}, view = fog(api.level);
      var tile = 32, ox = 0, oy = 0, anim = { x: 0, y: 0, fx: 0, fy: 0, k: 1 }, dir = 1;
      var trail = [], sparks = [], shadow = null, lives = 3, flash = 0, bump = 0;
      if (BOSS[api.level]) {
        var far = 0, best = m.start;
        for (var i = 0; i < m.grid.length; i++) if (m.grid[i] === '.' && i !== m.exit) { var dd = dist(i, m.start); if (dd > far) { far = dd; best = i; } }
        shadow = { p: best, x: best % m.w, y: (best / m.w) | 0, cd: 1.4, gone: 0 };
      }
      function dist(a, b) { return Math.abs(a % m.w - b % m.w) + Math.abs(((a / m.w) | 0) - ((b / m.w) | 0)); }

      function layout() {
        tile = Math.floor(Math.min(api.w / m.w, api.h / m.h));
        ox = Math.floor((api.w - tile * m.w) / 2); oy = Math.floor((api.h - tile * m.h) / 2);
      }
      function reveal() { if (!view) return; var px = s.p % m.w, py = (s.p / m.w) | 0; for (var i = 0; i < m.grid.length; i++) { var x = i % m.w, y = (i / m.w) | 0; if (Math.hypot(x - px, y - py) <= view) seen[i] = 1; } }

      function move(dx, dy) {
        if (done) return;
        if (dx) dir = dx;
        var n = step(m, s, dx, dy);
        if (!n) { bump = 0.18; api.sound('back'); return; }
        if (n.p === m.exit && !ready(m, n)) {
          api.toast(n.rescued.length < m.creatures.length ? 'Free every bunny first' : 'Light every lantern first');
          bump = 0.18; return;
        }
        hist.push(s);
        anim = { x: s.p % m.w, y: (s.p / m.w) | 0, k: 0 };
        trail.unshift(s.p); trail.length = Math.min(trail.length, 12);
        var before = s; s = n; moves++;
        if (n.pushed === -2) { api.sound('slide'); api.toast('A new bridge'); burst(n, '#9ad7d0'); }
        else if (n.pushed >= 0) api.sound('swap');
        else api.sound('click');
        if (n.rescued.length > before.rescued.length) { api.sound('collect'); api.toast(left() ? 'Freed. ' + left() + ' to go' : 'Every bunny is free'); burst(n, '#ffb3c4'); }
        if (n.lit.length > before.lit.length) { api.sound('heart'); burst(n, '#ffd0a8'); if (n.lit.length === m.lanterns.length) { api.toast('The shadow fades away'); if (shadow) shadow.gone = 0.001; } else api.toast('Lantern lit'); }
        if (n.gate && !before.gate) { api.sound('unlock'); api.toast('The gate swings open'); }
        reveal(); hud();
        if (n.p === m.exit) win();
      }
      function left() { return m.creatures.length - s.rescued.length; }
      function burst(n, col) { var x = ox + (n.p % m.w + .5) * tile, y = oy + (((n.p / m.w) | 0) + .5) * tile; for (var i = 0; i < 12; i++) sparks.push({ x: x, y: y, vx: (Math.random() - .5) * 120, vy: (Math.random() - .5) * 120 - 30, l: .9, c: col }); }
      function undo() {
        if (done || !hist.length) return;
        s = hist.pop(); moves++; api.sound('back'); anim.k = 1; hud();
      }
      function restart() { if (done) return; hist = []; s = initial(m); moves = 0; seen = {}; reveal(); hud(); api.sound('back'); }
      function win() {
        done = true; api.sound('reunite');
        var stars = par > 0 ? (moves <= Math.ceil(par * 1.15) ? 3 : moves <= Math.ceil(par * 1.6) ? 2 : 1) : 3;
        if (shadow && lives < 3) stars = Math.min(stars, lives + 1);
        setTimeout(function () { api.win(stars, { text: 'You reached him in ' + moves + ' steps' + (par > 0 ? ' (the shortest path is ' + par + ')' : '') + '.' }); }, 1100);
      }
      function hud() { api.hud(s.rescued.length + ' of ' + m.creatures.length + ' freed', shadow ? lives + (lives === 1 ? ' heart' : ' hearts') : moves + ' steps'); }

      function buildControls() {
        var arrow = function (r) { return '<svg viewBox="0 0 24 24" width="22" height="22" style="transform:rotate(' + r + 'deg)"><path d="M6 15l6-6 6 6" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"/></svg>'; };
        api.controls.innerHTML =
          '<div class="fr-pad">' +
            '<button class="fr-b fr-undo" type="button" data-a="undo">Undo</button>' +
            '<button class="fr-b" type="button" data-a="l" aria-label="Left">' + arrow(-90) + '</button>' +
            '<div class="fr-ud"><button class="fr-b" type="button" data-a="u" aria-label="Up">' + arrow(0) + '</button>' +
            '<button class="fr-b" type="button" data-a="d" aria-label="Down">' + arrow(180) + '</button></div>' +
            '<button class="fr-b" type="button" data-a="r" aria-label="Right">' + arrow(90) + '</button>' +
            '<button class="fr-b fr-undo" type="button" data-a="restart">Restart</button>' +
          '</div>';
        api.controls.querySelectorAll('.fr-b').forEach(function (b) {
          b.onclick = function () {
            var a = b.getAttribute('data-a');
            if (a === 'undo') undo(); else if (a === 'restart') restart();
            else move(a === 'l' ? -1 : a === 'r' ? 1 : 0, a === 'u' ? -1 : a === 'd' ? 1 : 0);
          };
        });
      }

      var sw = null;
      return {
        start: function () { layout(); reveal(); buildControls(); hud(); },
        resize: layout,
        pointer: function (type, x, y) {
          if (type === 'down') sw = { x: x, y: y };
          else if (type === 'up' && sw) {
            var dx = x - sw.x, dy = y - sw.y; sw = null;
            if (Math.max(Math.abs(dx), Math.abs(dy)) < 18) return;
            if (Math.abs(dx) > Math.abs(dy)) move(dx > 0 ? 1 : -1, 0); else move(0, dy > 0 ? 1 : -1);
          }
        },
        key: function (type, e) {
          var k = e.key, map = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1], a: [-1, 0], d: [1, 0], w: [0, -1], s: [0, 1] };
          if (map[k]) { e.preventDefault(); move(map[k][0], map[k][1]); }
          else if (k === 'z' || k === 'Backspace') undo();
        },
        update: function (dt) {
          t += dt; anim.k = Math.min(1, anim.k + dt * 9); bump = Math.max(0, bump - dt); flash = Math.max(0, flash - dt);
          sparks.forEach(function (p) { p.x += p.vx * dt; p.y += p.vy * dt; p.l -= dt; }); sparks = sparks.filter(function (p) { return p.l > 0; });
          if (shadow && !done) {
            if (shadow.gone) { shadow.gone += dt; return; }
            shadow.cd -= dt * (0.8 + api.diff * 0.5);
            if (shadow.cd <= 0) {
              shadow.cd = 1;
              var D = [[1, 0], [-1, 0], [0, 1], [0, -1]], best = null, bd = 1e9;
              var sx = shadow.p % m.w, sy = (shadow.p / m.w) | 0;
              D.forEach(function (d) {
                var nx = sx + d[0], ny = sy + d[1], ni = ny * m.w + nx;
                if (m.grid[ni] !== '.' || s.stones.indexOf(ni) >= 0 || ni === m.exit) return;
                var sc = dist(ni, s.p) + Math.random() * 2.5;
                if (sc < bd) { bd = sc; best = ni; }
              });
              if (best != null) shadow.p = best;
            }
            shadow.x += ((shadow.p % m.w) - shadow.x) * Math.min(1, dt * 6);
            shadow.y += (((shadow.p / m.w) | 0) - shadow.y) * Math.min(1, dt * 6);
            if (shadow.p === s.p && flash <= 0) {
              lives--; flash = 1.2; api.sound('hit'); hud();
              if (lives <= 0) { done = true; api.lose('The shadow caught you three times. The lanterns are waiting for you.'); return; }
              api.toast('The shadow touched you. Back to the start');
              hist.push(s);
              s = { p: m.start, stones: s.stones, bridges: s.bridges, rescued: s.rescued, lit: s.lit, gate: s.gate };
              anim.k = 1; shadow.cd = 2;
            }
          }
        },
        draw: function (c) {
          var w = api.w, h = api.h;
          c.fillStyle = '#16261d'; c.fillRect(0, 0, w, h);
          var T = tile;
          for (var i = 0; i < m.grid.length; i++) {
            var x = ox + (i % m.w) * T, y = oy + ((i / m.w) | 0) * T, g = m.grid[i];
            if (g === '#') continue;
            if (g === '~' && s.bridges.indexOf(i) < 0) {
              c.fillStyle = '#2d6f78'; c.fillRect(x, y, T, T);
              c.strokeStyle = 'rgba(255,255,255,.22)'; c.lineWidth = 1.5;
              c.beginPath(); var wy = y + T * .45 + Math.sin(t * 2 + i) * 2; c.moveTo(x + T * .2, wy); c.quadraticCurveTo(x + T * .35, wy - 4, x + T * .5, wy); c.quadraticCurveTo(x + T * .65, wy + 4, x + T * .8, wy); c.stroke();
              continue;
            }
            c.fillStyle = ((i % m.w) + ((i / m.w) | 0)) % 2 ? '#5f8f5a' : '#679a61'; c.fillRect(x, y, T, T);
            if (g === '~') { // bridge
              c.fillStyle = '#2d6f78'; c.fillRect(x, y, T, T);
              c.fillStyle = '#9b7a62'; for (var pl = 0; pl < 3; pl++) c.fillRect(x + 2, y + 3 + pl * T / 3, T - 4, T / 3 - 4);
            }
            if ((i * 7) % 11 === 0 && g === '.') { c.fillStyle = '#ffd1dc'; c.beginPath(); c.arc(x + T * .25, y + T * .7, 2, 0, 6.29); c.arc(x + T * .3, y + T * .76, 1.6, 0, 6.29); c.fill(); }
            if (g === 'G') {
              if (!s.gate) { c.fillStyle = '#6b4632'; for (var gb = 0; gb < 4; gb++) c.fillRect(x + 3 + gb * (T - 6) / 3.4, y + 2, 4, T - 4); c.fillRect(x + 2, y + T * .3, T - 4, 4); c.fillRect(x + 2, y + T * .65, T - 4, 4); }
              else { c.fillStyle = 'rgba(107,70,50,.45)'; c.fillRect(x + 2, y + 2, 5, T - 4); c.fillRect(x + T - 7, y + 2, 5, T - 4); }
            }
          }
          // plates
          m.plates.forEach(function (pi) {
            var x = ox + (pi % m.w + .5) * T, y = oy + (((pi / m.w) | 0) + .5) * T, on = s.stones.indexOf(pi) >= 0;
            if (on) K.glow(c, x, y, T * .8, 'rgba(255,111,145,A)', .55);
            c.fillStyle = on ? '#ffb3c4' : '#c7d3bf'; c.beginPath(); c.arc(x, y, T * .36, 0, 6.29); c.fill();
            K.heart(c, x, y + 2, T * .2, on ? '#e0284f' : '#8aa088');
          });
          // lanterns
          m.lanterns.forEach(function (li) {
            var x = ox + (li % m.w + .5) * T, y = oy + (((li / m.w) | 0) + .5) * T, on = s.lit.indexOf(li) >= 0;
            if (on) K.glow(c, x, y - T * .1, T * 1.3, 'rgba(255,200,160,A)', .5 + Math.sin(t * 3 + li) * .06);
            c.fillStyle = '#2a0f1c'; c.fillRect(x - 1.5, y - T * .1, 3, T * .45);
            c.fillStyle = on ? '#ffe3cf' : '#4a3a40'; K.rrect(c, x - T * .14, y - T * .38, T * .28, T * .3, 4); c.fill();
            c.strokeStyle = '#2a0f1c'; c.lineWidth = 2; c.stroke();
          });
          // trees, drawn after the ground so canopies overlap gently
          for (var j = 0; j < m.grid.length; j++) if (m.grid[j] === '#') {
            var tx = ox + (j % m.w + .5) * T, ty = oy + (((j / m.w) | 0) + .5) * T;
            c.fillStyle = '#1f3a2a'; c.beginPath(); c.arc(tx, ty, T * .62, 0, 6.29); c.fill();
            c.fillStyle = (j % 3) ? '#2c5238' : '#335e40'; c.beginPath(); c.arc(tx - T * .08, ty - T * .1, T * .46, 0, 6.29); c.fill();
            if (j % 4 === 1) { c.fillStyle = '#ff9fb5'; c.beginPath(); c.arc(tx + T * .14, ty - T * .2, 2.4, 0, 6.29); c.arc(tx - T * .22, ty + T * .05, 2, 0, 6.29); c.arc(tx + T * .05, ty + T * .18, 2.2, 0, 6.29); c.fill(); }
          }
          // stones
          s.stones.forEach(function (si) {
            var x = ox + (si % m.w + .5) * T, y = oy + (((si / m.w) | 0) + .5) * T;
            c.fillStyle = 'rgba(0,0,0,.25)'; c.beginPath(); c.ellipse(x, y + T * .3, T * .36, T * .1, 0, 0, 6.29); c.fill();
            c.fillStyle = '#a7a2a8'; K.rrect(c, x - T * .38, y - T * .34, T * .76, T * .66, T * .22); c.fill();
            c.fillStyle = '#c9c4c8'; K.rrect(c, x - T * .3, y - T * .3, T * .44, T * .26, T * .12); c.fill();
            c.fillStyle = '#7fa66b'; c.beginPath(); c.ellipse(x + T * .12, y + T * .14, T * .16, T * .07, 0, 0, 6.29); c.fill();
          });
          // bunnies still waiting
          m.creatures.forEach(function (ci) {
            if (s.rescued.indexOf(ci) >= 0) return;
            var x = ox + (ci % m.w + .5) * T, y = oy + (((ci / m.w) | 0) + .6) * T;
            bunny(c, x, y, T / 34, t + ci, false);
            c.strokeStyle = '#6b4632'; c.lineWidth = 2;
            c.beginPath(); c.arc(x, y - T * .12, T * .42, Math.PI, 0); for (var vb = -2; vb <= 2; vb++) { c.moveTo(x + vb * T * .17, y - T * .12 - Math.sqrt(Math.max(0, .42 * .42 - (vb * .17) * (vb * .17))) * T); c.lineTo(x + vb * T * .17, y + T * .28); } c.stroke();
          });
          // him at the way out
          var ex = ox + (m.exit % m.w + .5) * T, ey = oy + (((m.exit / m.w) | 0) + .5) * T, open = ready(m, s);
          if (open) K.glow(c, ex, ey - T * .2, T * 1.1, 'rgba(255,170,190,A)', .55);
          c.strokeStyle = open ? '#ff9fb5' : '#7c8f78'; c.lineWidth = 3; c.beginPath(); c.arc(ex, ey + T * .1, T * .44, Math.PI, 0); c.stroke();
          K.drawPerson(c, ex, ey + T * .42, T / 62, 'him', t, { flip: true });
          // the freed bunnies follow her
          var px = anim.x + ((s.p % m.w) - anim.x) * anim.k, py = anim.y + (((s.p / m.w) | 0) - anim.y) * anim.k;
          if (anim.k >= 1) { px = s.p % m.w; py = (s.p / m.w) | 0; }
          s.rescued.forEach(function (ci, k) {
            var tp = trail[k + 1] != null ? trail[k + 1] : s.p;
            bunny(c, ox + (tp % m.w + .5) * T + (k % 2 ? 4 : -4), oy + (((tp / m.w) | 0) + .62) * T, T / 46, t + k, true);
          });
          // her
          var bx = bump > 0 ? Math.sin(bump * 60) * 2 : 0;
          if (!(flash > 0 && Math.floor(flash * 10) % 2)) K.drawPerson(c, ox + (px + .5) * T + bx, oy + (py + .9) * T, T / 62, 'her', t, { walk: anim.k < 1, flip: dir < 0 });
          // the shadow
          if (shadow) {
            var a = shadow.gone ? Math.max(0, 1 - shadow.gone) : 1;
            if (a > 0) {
              var sx2 = ox + (shadow.x + .5) * T, sy2 = oy + (shadow.y + .5) * T + Math.sin(t * 3) * 3;
              c.globalAlpha = a * .9;
              var sg = c.createRadialGradient(sx2, sy2, 2, sx2, sy2, T * .7);
              sg.addColorStop(0, '#1a0d1f'); sg.addColorStop(.7, 'rgba(40,16,48,.85)'); sg.addColorStop(1, 'rgba(40,16,48,0)');
              c.fillStyle = sg; c.beginPath(); c.arc(sx2, sy2, T * .7, 0, 6.29); c.fill();
              c.fillStyle = '#ff6f91'; c.beginPath(); c.arc(sx2 - 5, sy2 - 3, 2.2, 0, 6.29); c.arc(sx2 + 5, sy2 - 3, 2.2, 0, 6.29); c.fill();
              c.globalAlpha = 1;
            }
          }
          // mist
          if (view) {
            for (var f = 0; f < m.grid.length; f++) {
              var fx = f % m.w, fy = (f / m.w) | 0, d = Math.hypot(fx - px, fy - py);
              var alpha = d <= view - 1 ? 0 : d <= view ? (d - (view - 1)) * .55 : seen[f] ? .55 : .93;
              if (alpha > 0) { c.fillStyle = 'rgba(22,30,34,' + alpha + ')'; c.fillRect(ox + fx * T, oy + fy * T, T, T); }
            }
          }
          sparks.forEach(function (p) { c.fillStyle = p.c; c.globalAlpha = Math.max(0, p.l); c.beginPath(); c.arc(p.x, p.y, 2.4, 0, 6.29); c.fill(); });
          c.globalAlpha = 1;
        }
      };
    }
  });
})(window);
