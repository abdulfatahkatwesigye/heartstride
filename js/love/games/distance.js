/* ==========================================================================
   Across the Distance - rotate bridge pieces between floating islands so
   she can walk all the way across to him.
   Easy: small grids. Later: locked pieces, linked pieces that turn together,
   decoys, bigger skies, and a limit on moves at Expert.
   ========================================================================== */
(function (global) {
  'use strict';
  var K = global.LoveKit;
  if (!K) return;

  var N = 1, E = 2, S = 4, W = 8;
  var DIRS = [{ m: N, dr: -1, dc: 0, o: S }, { m: E, dr: 0, dc: 1, o: W }, { m: S, dr: 1, dc: 0, o: N }, { m: W, dr: 0, dc: -1, o: E }];
  function rot(m) { return ((m << 1) | (m >> 3)) & 15; }
  function rotN(m, k) { for (var i = 0; i < k; i++) m = rot(m); return m; }

  var NAMES = ['First Steps', 'Two Islands', 'Morning Mist', 'Over the Clouds', 'Golden Hour', 'Windy Pass', 'Linked Hearts', 'Floating Gardens', 'Twin Bridges',
    'Long Way Round', 'Starlit Crossing', 'The Wide Sky', 'Storm Front', 'Endless Blue', 'All the Way to You', 'Secret Sky'];
  var SKIES = [
    ['#f6c9a8', '#e79a8f', '#7a6a9e'], ['#bfe0f0', '#f3d6c6', '#9ab4d8'], ['#fbe2c0', '#f0a990', '#6b5d8f'],
    ['#2b2f5a', '#4a3f74', '#d48c8a'], ['#141a3a', '#2a2f5e', '#5b4b86']
  ];

  function config(n) {
    var cfgs = [
      [3, 4, 0, 0, 0, 0], [3, 4, 0.2, 0, 0, 0], [3, 5, 0.3, 0, 0, 0],
      [4, 5, 0.4, 1, 0, 0], [4, 5, 0.5, 2, 0, 0], [4, 6, 0.5, 2, 0, 0],
      [4, 6, 0.5, 1, 1, 0], [5, 6, 0.6, 2, 2, 0], [5, 6, 0.6, 2, 2, 0],
      [5, 7, 0.7, 3, 2, 0], [5, 7, 0.7, 3, 3, 0], [6, 7, 0.75, 3, 3, 0],
      [6, 7, 0.8, 3, 3, 1], [6, 8, 0.8, 4, 4, 1], [7, 8, 0.85, 4, 4, 1], [7, 8, 0.9, 4, 5, 1]
    ];
    var c = cfgs[Math.min(n, cfgs.length) - 1];
    return { R: c[0], C: c[1], decoy: c[2], locks: c[3], links: c[4], limit: !!c[5] };
  }

  function generate(cfg, r) {
    var R = cfg.R, C = cfg.C;
    var sr = Math.floor(r() * R), er = Math.floor(r() * R);
    // random self-avoiding walk with backtracking from (sr,0) to (er,C-1)
    var path = null;
    for (var attempt = 0; attempt < 400 && !path; attempt++) {
      var seen = {}, p = [[sr, 0]]; seen[sr + ',0'] = 1;
      var ok = false;
      for (var steps = 0; steps < R * C * 4; steps++) {
        var cur = p[p.length - 1];
        if (cur[0] === er && cur[1] === C - 1) { ok = true; break; }
        var opts = DIRS.filter(function (d) {
          var nr = cur[0] + d.dr, nc = cur[1] + d.dc;
          return nr >= 0 && nr < R && nc >= 0 && nc < C && !seen[nr + ',' + nc];
        });
        if (!opts.length) { if (p.length < 2) break; var dead = p.pop(); continue; }
        // bias right so paths finish, but allow wandering for longer routes
        opts.sort(function () { return r() - 0.5; });
        var d = opts.find(function (o) { return o.dc === 1; }) && r() < 0.45 ? opts.find(function (o) { return o.dc === 1; }) : opts[0];
        var nr = cur[0] + d.dr, nc = cur[1] + d.dc;
        seen[nr + ',' + nc] = 1;
        p.push([nr, nc]);
      }
      if (ok && p.length >= C + Math.floor(cfg.R / 2)) path = p;
    }
    if (!path) { path = []; for (var c0 = 0; c0 < C; c0++) path.push([sr, c0]); er = sr; }
    var grid = [];
    for (var i = 0; i < R; i++) { grid.push([]); for (var j = 0; j < C; j++) grid[i].push(null); }
    path.forEach(function (pc, i) {
      var m = 0;
      var prev = i === 0 ? [pc[0], -1] : path[i - 1];
      var next = i === path.length - 1 ? [pc[0], C] : path[i + 1];
      [prev, next].forEach(function (q) {
        DIRS.forEach(function (d) { if (pc[0] + d.dr === q[0] && pc[1] + d.dc === q[1]) m |= d.m; });
      });
      grid[pc[0]][pc[1]] = { sol: m, m: m, path: true, ang: 0, lock: false, link: 0 };
    });
    var shapes = [5, 3, 3, 7, 5, 15];
    for (i = 0; i < R; i++) for (j = 0; j < C; j++) {
      if (grid[i][j]) continue;
      if (r() < cfg.decoy) { var s = shapes[Math.floor(r() * shapes.length)]; grid[i][j] = { sol: null, m: rotN(s, Math.floor(r() * 4)), path: false, ang: 0, lock: false, link: 0 }; }
    }
    // scramble
    var pathCells = path.map(function (pc) { return grid[pc[0]][pc[1]]; });
    var maxNeed = cfg.R <= 3 ? 1 : cfg.R <= 4 ? 2 : 3, keep = cfg.R <= 3 ? 0.45 : cfg.R <= 4 ? 0.25 : 0.1;
    pathCells.forEach(function (t) { var need = r() < keep ? 0 : 1 + Math.floor(r() * maxNeed); t.k = (4 - need) % 4; t.m = rotN(t.sol, t.k); });
    // locks: some path tiles set correctly and locked, some decoys locked
    var locks = cfg.locks;
    var idx = pathCells.map(function (_, i) { return i; }).sort(function () { return r() - 0.5; });
    for (var q = 0; q < idx.length && locks > 0; q++) { var t = pathCells[idx[q]]; if (r() < 0.6) { t.m = t.sol; t.k = 0; t.lock = true; locks--; } }
    // links: pairs of path tiles that rotate together (same scramble so always solvable)
    var free = pathCells.filter(function (t) { return !t.lock; }).sort(function () { return r() - 0.5; });
    for (q = 0; q < cfg.links && free.length >= 2; q++) {
      var a = free.pop(), b = free.pop();
      b.k = a.k; b.m = rotN(b.sol, b.k);
      a.link = b.link = q + 1;
    }
    // make sure it does not start solved
    if (solvedPath(grid, R, C, sr, er) && pathCells.length) { var f = pathCells.find(function (t) { return !t.lock && !t.link; }); if (f) { f.m = rot(f.m); f.k = (f.k + 1) % 4; } }
    var par = 0;
    pathCells.forEach(function (t, i) {
      if (t.lock) return;
      var need = (4 - t.k) % 4;
      if (t.sol === 5 || t.sol === 10) need = need % 2;
      if (t.link) { if (pathCells.indexOf(t) !== pathCells.findIndex(function (u) { return u.link === t.link; })) return; }
      par += need;
    });
    return { grid: grid, R: R, C: C, sr: sr, er: er, par: Math.max(1, par) };
  }

  function solvedPath(grid, R, C, sr, er) {
    var start = grid[sr][0];
    if (!start || !(start.m & W)) return null;
    var prev = {}, q = [[sr, 0]], key = function (r, c) { return r + ',' + c; };
    prev[key(sr, 0)] = 'start';
    while (q.length) {
      var cur = q.shift(), t = grid[cur[0]][cur[1]];
      if (cur[0] === er && cur[1] === C - 1 && (t.m & E)) {
        var out = [], k = key(cur[0], cur[1]);
        while (k !== 'start') { out.unshift(k.split(',').map(Number)); k = prev[k]; }
        return out;
      }
      DIRS.forEach(function (d) {
        if (!(t.m & d.m)) return;
        var nr = cur[0] + d.dr, nc = cur[1] + d.dc;
        if (nr < 0 || nr >= R || nc < 0 || nc >= C) return;
        var u = grid[nr][nc];
        if (!u || !(u.m & d.o) || prev[key(nr, nc)]) return;
        prev[key(nr, nc)] = key(cur[0], cur[1]);
        q.push([nr, nc]);
      });
    }
    return null;
  }

  K.register({
    key: 'distance', title: 'Across the Distance', icon: '&#127753;',
    tagline: 'Build the bridges between floating islands, so nothing keeps us apart.',
    theme: { bg: 'linear-gradient(180deg,#2c2b4e 0%,#5b4a6e 55%,#c98a80 100%)', accent: '#f0b89a' },
    levels: 15,
    levelName: function (n) { return NAMES[n - 1]; },
    intro: function (n) {
      var c = config(n), t = 'Tap a bridge piece to turn it. Join her side of the sky to his, so she can walk all the way across.';
      if (n === 4) t = 'New: pieces with a <b>lock</b> cannot be turned. Build the path around them.';
      else if (n === 7) t = 'New: pieces with the same <b>glowing rune</b> turn together. Turning one turns its twin.';
      else if (n === 13) t = 'Expert skies: you have a <b>limited number of moves</b>. Think before you turn.';
      else if (c.links) t += ' Watch for linked runes and locks.';
      return t;
    },
    create: function (api) {
      var cfg = config(api.level), r = api.rng(api.level * 131 + 7);
      var L = generate(cfg, r);
      var moves = 0, limit = cfg.limit ? L.par * 2 + 6 : 0;
      var cell = 60, ox = 0, oy = 0;
      var walk = null, clouds = [], birds = [], sparks = [];
      var sky = SKIES[Math.min(4, Math.floor((api.level - 1) / 3))];
      for (var i = 0; i < 9; i++) clouds.push({ x: Math.random(), y: Math.random() * 0.9, s: 0.6 + Math.random() * 1.4, v: 0.004 + Math.random() * 0.01 });
      for (i = 0; i < 4; i++) birds.push({ x: Math.random(), y: 0.08 + Math.random() * 0.2, p: Math.random() * 6 });

      function layout() {
        var top = 28, bottom = 40, side = 56;
        cell = Math.floor(Math.min((api.w - side * 2) / L.C, (api.h - top - bottom) / L.R, 92));
        ox = Math.round((api.w - cell * L.C) / 2);
        oy = Math.round(top + (api.h - top - bottom - cell * L.R) / 2);
      }
      function hud() {
        api.hud('Moves ' + moves + (limit ? ' / ' + limit : ''), '&#9733; par ' + L.par);
      }

      function tap(x, y) {
        if (walk) return;
        var c = Math.floor((x - ox) / cell), rr = Math.floor((y - oy) / cell);
        if (rr < 0 || rr >= L.R || c < 0 || c >= L.C) return;
        var t = L.grid[rr][c];
        if (!t) return;
        if (t.lock) { api.sound('invalid'); t.shake = 0.35; return; }
        var group = [t];
        if (t.link) for (var a = 0; a < L.R; a++) for (var b = 0; b < L.C; b++) { var u = L.grid[a][b]; if (u && u !== t && u.link === t.link) group.push(u); }
        group.forEach(function (u) { u.m = rot(u.m); u.ang -= Math.PI / 2; });
        moves++;
        api.sound('swap');
        hud();
        var p = solvedPath(L.grid, L.R, L.C, L.sr, L.er);
        if (p) {
          walk = { path: p, t: 0, done: false };
          api.sound('reunite');
          api.toast('The bridge holds. Go to him.');
        } else if (limit && moves >= limit) {
          api.lose('The wind took the last of your moves. Breathe, and try that sky again.');
        }
      }

      function cellCenter(rr, c) { return [ox + c * cell + cell / 2, oy + rr * cell + cell / 2]; }

      function drawIsland(c, x, y, s, seed) {
        var g = c.createLinearGradient(0, y, 0, y + s * 0.9);
        g.addColorStop(0, '#6b5a6e'); g.addColorStop(1, 'rgba(60,45,70,0)');
        c.fillStyle = g;
        c.beginPath();
        c.moveTo(x + s * 0.08, y + s * 0.55);
        c.quadraticCurveTo(x + s * 0.3, y + s * (0.95 + (seed % 3) * 0.05), x + s * 0.5, y + s * 1.05);
        c.quadraticCurveTo(x + s * 0.72, y + s * 0.9, x + s * 0.92, y + s * 0.55);
        c.closePath(); c.fill();
        var gg = c.createLinearGradient(0, y + s * 0.1, 0, y + s * 0.6);
        gg.addColorStop(0, '#9ec08f'); gg.addColorStop(1, '#5f8a62');
        c.fillStyle = gg;
        K.rrect(c, x + s * 0.06, y + s * 0.08, s * 0.88, s * 0.5, s * 0.18); c.fill();
        c.fillStyle = 'rgba(255,255,255,0.12)';
        K.rrect(c, x + s * 0.12, y + s * 0.1, s * 0.76, s * 0.12, s * 0.06); c.fill();
      }

      function drawPiece(c, t, x, y, s) {
        c.save();
        c.translate(x + s / 2, y + s * 0.33);
        if (t.shake) c.translate(Math.sin(t.shake * 60) * 3, 0);
        // render the mask un-rotated with the animation offset
        var target = t.m, angOff = t.ang;
        c.rotate(angOff);
        var base = rotN(target, ((Math.round(-angOff / (Math.PI / 2)) % 4) + 4) % 4);
        var len = s * 0.5, wid = s * 0.2;
        [[N, 0, -1], [E, 1, 0], [S, 0, 1], [W, -1, 0]].forEach(function (d) {
          if (!(base & d[0])) return;
          c.save();
          c.rotate(Math.atan2(d[2], d[1]));
          var g = c.createLinearGradient(0, -wid / 2, 0, wid / 2);
          g.addColorStop(0, t.lock ? '#8f8a96' : '#c79a64'); g.addColorStop(1, t.lock ? '#5e5a66' : '#8a6038');
          c.fillStyle = g;
          c.fillRect(0, -wid / 2, len + 2, wid);
          c.strokeStyle = 'rgba(40,25,15,0.45)'; c.lineWidth = 1;
          for (var p = wid * 0.4; p < len; p += wid * 0.55) { c.beginPath(); c.moveTo(p, -wid / 2); c.lineTo(p, wid / 2); c.stroke(); }
          c.strokeStyle = 'rgba(240,220,190,0.6)'; c.lineWidth = 1.2;
          c.beginPath(); c.moveTo(0, -wid / 2 - 2); c.lineTo(len, -wid / 2 - 2); c.moveTo(0, wid / 2 + 2); c.lineTo(len, wid / 2 + 2); c.stroke();
          c.restore();
        });
        c.fillStyle = t.lock ? '#77727e' : '#b78655';
        c.beginPath(); c.arc(0, 0, wid * 0.75, 0, 6.29); c.fill();
        c.restore();
        if (t.link) {
          var hue = [0, 40, 190, 300, 120, 260][t.link % 6];
          K.glow(c, x + s / 2, y + s * 0.33, s * 0.32, 'hsla(' + hue + ',90%,70%,A)', 0.35 + 0.15 * Math.sin(api.t * 3));
          c.fillStyle = 'hsl(' + hue + ',90%,82%)'; c.font = '700 ' + Math.round(s * 0.16) + 'px serif'; c.textAlign = 'center'; c.textBaseline = 'middle';
          c.fillText(['', 'ᚠ', 'ᚱ', 'ᛒ', 'ᛟ', 'ᛗ'][t.link] || '*', x + s / 2, y + s * 0.33);
        }
        if (t.lock) K.emoji(c, '🔒', x + s * 0.82, y + s * 0.14, s * 0.2, { shadow: false });
      }

      return {
        start: function () { layout(); hud(); },
        _solve: function () { for (var a = 0; a < L.R; a++) for (var b = 0; b < L.C; b++) { var t = L.grid[a][b]; if (t && t.path) t.m = t.sol; } var p = solvedPath(L.grid, L.R, L.C, L.sr, L.er); if (p) walk = { path: p, t: 0, done: false }; return !!p; },
        resize: layout,
        pointer: function (type, x, y) { if (type === 'down') tap(x, y); },
        update: function (dt) {
          clouds.forEach(function (cl) { cl.x += cl.v * dt; if (cl.x > 1.3) cl.x = -0.3; });
          for (var a = 0; a < L.R; a++) for (var b = 0; b < L.C; b++) {
            var t = L.grid[a][b]; if (!t) continue;
            if (t.ang) { t.ang *= Math.pow(0.0005, dt); if (Math.abs(t.ang) < 0.01) t.ang = 0; }
            if (t.shake) t.shake = Math.max(0, t.shake - dt);
          }
          if (walk && !walk.done) {
            walk.t += dt * 1.6;
            if (walk.t >= walk.path.length + 1) {
              walk.done = true;
              for (var h = 0; h < 30; h++) sparks.push({ x: api.w - 28, y: cellCenter(L.er, L.C - 1)[1] - 30, vx: (Math.random() - 0.5) * 120, vy: -40 - Math.random() * 120, l: 1.6 });
              var stars = moves <= L.par + 2 ? 3 : moves <= L.par * 2 + 4 ? 2 : 1;
              setTimeout(function () { api.win(stars, { text: 'Solved in ' + moves + ' moves (par ' + L.par + ').' }); }, 1400);
            }
          }
          sparks.forEach(function (s) { s.x += s.vx * dt; s.y += s.vy * dt; s.vy += 60 * dt; s.l -= dt; });
          sparks = sparks.filter(function (s) { return s.l > 0; });
        },
        draw: function (c) {
          var w = api.w, h = api.h;
          var g = c.createLinearGradient(0, 0, 0, h);
          g.addColorStop(0, sky[2]); g.addColorStop(0.6, sky[1]); g.addColorStop(1, sky[0]);
          c.fillStyle = g; c.fillRect(0, 0, w, h);
          K.glow(c, w * 0.72, h * 0.78, Math.max(w, h) * 0.5, 'rgba(255,214,170,A)', 0.35);
          if (api.level > 9) for (var st = 0; st < 40; st++) { c.fillStyle = 'rgba(255,255,255,' + (0.3 + 0.3 * Math.sin(api.t * 2 + st)) + ')'; c.fillRect((st * 97) % w, (st * 53) % (h * 0.5), 1.5, 1.5); }
          clouds.forEach(function (cl) {
            c.fillStyle = 'rgba(255,255,255,' + (api.level > 9 ? 0.06 : 0.22) + ')';
            var x = cl.x * w, y = cl.y * h, s = 40 * cl.s;
            c.beginPath(); c.ellipse(x, y, s * 1.6, s * 0.5, 0, 0, 6.29); c.ellipse(x + s * 0.6, y - s * 0.25, s, s * 0.5, 0, 0, 6.29); c.fill();
          });
          birds.forEach(function (b) {
            var x = ((b.x + api.t * 0.02) % 1.2) * w, y = b.y * h + Math.sin(api.t + b.p) * 6, f = Math.sin(api.t * 8 + b.p) * 4;
            c.strokeStyle = 'rgba(40,30,50,0.5)'; c.lineWidth = 1.5;
            c.beginPath(); c.moveTo(x - 6, y - f); c.quadraticCurveTo(x - 2, y - 2, x, y); c.quadraticCurveTo(x + 2, y - 2, x + 6, y - f); c.stroke();
          });
          // cliffs
          var lc = cellCenter(L.sr, 0), rc = cellCenter(L.er, L.C - 1);
          drawIsland(c, ox - cell * 0.95, lc[1] - cell * 0.5, cell * 0.95, 1);
          drawIsland(c, ox + cell * L.C, rc[1] - cell * 0.5, cell * 0.95, 2);
          for (var a = 0; a < L.R; a++) for (var b = 0; b < L.C; b++) {
            var t = L.grid[a][b], x = ox + b * cell, y = oy + a * cell;
            if (!t) { c.fillStyle = 'rgba(255,255,255,0.05)'; c.beginPath(); c.arc(x + cell / 2, y + cell / 2, 2, 0, 6.29); c.fill(); continue; }
            var bob = Math.sin(api.t * 1.2 + a * 1.3 + b * 0.7) * 2;
            c.save(); c.translate(0, bob);
            drawIsland(c, x, y, cell, a * 7 + b);
            drawPiece(c, t, x, y, cell);
            c.restore();
          }
          // characters
          var herX = lc[0] - cell * 0.55, herY = lc[1] - cell * 0.1, facing = false;
          if (walk) {
            var pts = [[lc[0] - cell * 0.55, lc[1] - cell * 0.1]].concat(walk.path.map(function (p) { var cc = cellCenter(p[0], p[1]); return [cc[0], cc[1] - cell * 0.1]; })).concat([[rc[0] + cell * 0.38, rc[1] - cell * 0.1]]);
            var k = Math.min(pts.length - 1.001, walk.t), i0 = Math.floor(k), f = k - i0;
            herX = pts[i0][0] + (pts[i0 + 1][0] - pts[i0][0]) * f;
            herY = pts[i0][1] + (pts[i0 + 1][1] - pts[i0][1]) * f;
            facing = pts[i0 + 1][0] < pts[i0][0];
          }
          var sc = Math.max(0.55, cell / 95);
          K.drawPerson(c, rc[0] + cell * 0.62, rc[1] - cell * 0.1, sc, 'him', api.t, { flip: true, reach: !!walk });
          K.drawPerson(c, herX, herY, sc, 'her', api.t, { walk: walk && !walk.done, flip: facing, reach: walk && walk.done });
          if (walk && walk.done) K.heart(c, (herX + rc[0] + cell * 0.62) / 2, herY - 80 * sc - Math.sin(api.t * 3) * 4, 14 * sc + 4, '#e46a86');
          sparks.forEach(function (s) { K.heart(c, s.x, s.y, 6, 'rgba(240,140,160,' + Math.min(1, s.l) + ')'); });
        }
      };
    }
  });
})(window);
