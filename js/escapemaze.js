/* ==========================================================================
   Heartstride - escapemaze.js
   Escape the Heart Maze: a small glowing heart wanders a top-down maze to
   reach the destination heart. Swipe / drag (one cell per stroke, keep
   dragging to keep walking), tap toward a direction, or use arrows / WASD.
   Movement is cell-to-cell with a short eased tween so it still feels alive.

   Every maze is carved with a randomized recursive backtracker (depth-first
   search) on an odd-sized tile grid - (2*cols+1) x (2*rows+1), rooms on odd
   coordinates, walls on even ones - so the base maze is always a perfect
   spanning tree: exactly one route between any two rooms, solvable by
   construction. Difficulty ramps over seven authored levels on several axes
   at once (size, dead ends, keys + locked gates, patrolling hazards,
   checkpoints, a soft timer, and deliberate false-path loops), never just
   raw speed. Extra loop connections are only ever ADDED, and only between
   rooms in the same gate-bounded region, so no loop can bypass a gate or
   cut off the guaranteed route; every generated level is additionally
   verified by a full key/gate-aware solver before it is handed to the
   player.

   Fairness: three hazard hits of leeway per attempt (each hit is only a
   one-step knock-back with a brief invulnerability window); a further hit
   once those are used, or the soft timer running out, just returns you to your last checkpoint
   (or the start) with keys and opened gates kept. Nothing here is ever an
   instant fail, and luck alone is never why you don't make it.
   ========================================================================== */

(function (global) {
  'use strict';

  var DPR = Math.min(window.devicePixelRatio || 1, 2.5);
  var canvas, ctx, wrap;
  var cssW = 0, cssH = 0;
  var running = false, paused = false;
  var rafId = null;
  var lastT = 0;
  var buttonsBound = false;
  var safeProbe = null;
  var boardCache = null;
  var bokehSprites = null;

  var GAME_KEY = 'escapeMaze';
  var MAX_LEVEL = 15;
  var MOVE_TIME = 0.12;
  var HIT_LEEWAY = 3;
  var HIT_RADIUS = 0.62; // in cell units; lattice corridors that aren't joined are >= 1 cell apart, so no hits through walls

  var C = {
    rose: '#ff5d8f', roseDeep: '#e8447a', peach: '#ffb199', gold: '#ff9e6d', cream: '#fff6ef',
    lilac: '#c9a7ff', sky: '#7fd4ff', plum: '#3a1550', deep: '#1c0b2e', deep2: '#2a0f3f', slate: '#5c4a68'
  };
  var KEY_COLORS = [C.sky, C.lilac, C.peach];

  // cols x rows as written in the design (width x height on landscape).
  // On a portrait screen the longer side is laid out vertically instead so
  // cells stay as large (and thumb-friendly) as possible.
  var LEVELS = [
    null,
    { cols: 5, rows: 5, gates: 0, hazards: 0, checkpoints: 0, timer: 0, loops: 0, falsePaths: 0 },
    { cols: 7, rows: 7, gates: 0, hazards: 0, checkpoints: 0, timer: 0, loops: 0, falsePaths: 0 },
    { cols: 9, rows: 7, gates: 1, hazards: 0, checkpoints: 0, timer: 0, loops: 0, falsePaths: 0 },
    { cols: 9, rows: 9, gates: 1, hazards: 1, hazardLen: 3, hazardSpeed: 1.1, checkpoints: 0, timer: 0, loops: 0, falsePaths: 0 },
    { cols: 11, rows: 9, gates: 2, hazards: 1, hazardLen: 4, hazardSpeed: 1.2, checkpoints: 1, timer: 0, loops: 0, falsePaths: 0 },
    { cols: 11, rows: 11, gates: 2, hazards: 2, hazardLen: 3, hazardSpeed: 1.3, checkpoints: 1, timer: 75, loops: 1, falsePaths: 0 },
    { cols: 13, rows: 11, gates: 3, hazards: 2, hazardLen: 4, hazardSpeed: 1.35, checkpoints: 2, timer: 90, loops: 3, falsePaths: 2 },
    { cols: 13, rows: 11, gates: 2, hazards: 2, hazardLen: 4, hazardSpeed: 1.35, checkpoints: 2, timer: 0, loops: 3, falsePaths: 2, secrets: 1 },
    { cols: 13, rows: 13, gates: 2, hazards: 3, hazardLen: 4, hazardSpeed: 1.4, checkpoints: 2, timer: 0, loops: 3, falsePaths: 2, secrets: 1 },
    { cols: 13, rows: 13, gates: 3, hazards: 3, hazardLen: 5, hazardSpeed: 1.45, checkpoints: 2, timer: 120, loops: 4, falsePaths: 3, secrets: 2 },
    { cols: 15, rows: 13, gates: 3, hazards: 3, hazardLen: 4, hazardSpeed: 1.5, checkpoints: 2, timer: 0, loops: 4, falsePaths: 3, secrets: 2 },
    { cols: 15, rows: 13, gates: 3, hazards: 4, hazardLen: 4, hazardSpeed: 1.5, checkpoints: 2, timer: 140, loops: 4, falsePaths: 3, secrets: 2 },
    { cols: 15, rows: 15, gates: 3, hazards: 4, hazardLen: 5, hazardSpeed: 1.55, checkpoints: 2, timer: 0, loops: 5, falsePaths: 3, secrets: 2 },
    { cols: 15, rows: 15, gates: 3, hazards: 5, hazardLen: 5, hazardSpeed: 1.6, checkpoints: 2, timer: 160, loops: 5, falsePaths: 4, secrets: 3 },
    { cols: 15, rows: 15, gates: 3, hazards: 5, hazardLen: 5, hazardSpeed: 1.65, checkpoints: 2, timer: 180, loops: 5, falsePaths: 4, secrets: 3 }
  ];

  // ---- Copy (kept short, warm, calm) ----
  var FIRST_INTRO = [
    "There's a heart waiting at the end of every maze.",
    "Swipe, drag, or use the arrow keys. No rush at all."
  ];
  var FLAVOR = {
    5: "A bigger one. There's a checkpoint halfway if you need a breather.",
    6: "There's a gentle clock this time. Running out only sends you back a little.",
    7: "Three keys this time. Take it one turn at a time.",
    8: "Some walls are not really walls. Look for a soft shimmer.",
    9: "More clouds drifting about. Watch, then slip past.",
    10: "Two hidden passages, and a clock. You have got this.",
    11: "A wide one. The checkpoints will keep you safe.",
    12: "Four little clouds now. Patience wins.",
    13: "Almost at the heart of it all.",
    14: "Three secret walls. The shimmer is your friend.",
    15: "The last maze. Every turn has led to this."
  };
  var LEVEL_HINTS = {
    3: 'Find the key first. The gate will wait for you.',
    4: 'See that little cloud? Watch its path, then slip past.'
  };
  var RESULT_LINES = [
    null,
    "That's all there is to it. Nice and easy.",
    'A few more turns, and you still found it.',
    'Key first, then the gate. You worked it out.',
    "Didn't let that little cloud slow you down.",
    'Checkpoints help. So does a bit of patience.',
    'You beat the clock, and you stayed calm doing it.',
    'Three keys, three gates. Beautifully done.',
    'You found the hidden way through.',
    'Clouds and all, you made it.',
    'Two secrets and a clock. Nothing stops you.',
    'A big one, and you never gave up.',
    'Four clouds, zero worries.',
    'So close to the heart of it now.',
    'Every secret wall, found.',
    'Every maze, every turn. All of it, found.'
  ];

  var DIRS = [
    { name: 'up', dx: 0, dy: -1 },
    { name: 'right', dx: 1, dy: 0 },
    { name: 'down', dx: 0, dy: 1 },
    { name: 'left', dx: -1, dy: 0 }
  ];
  var DIR_BY_NAME = {};
  DIRS.forEach(function (d) { DIR_BY_NAME[d.name] = d; });

  var G = null;
  var L = { cell: 0, ox: 0, oy: 0, bw: 0, bh: 0, wall: 3, trayY: 0 };
  var flavorShownThisSession = {};
  var levelsResume = false;
  var introDone = null;
  var introLines = [];
  var introIdx = 0;
  var frames = 0;

  // ------------------------------------------------------------------
  // Small safe wrappers around shared modules
  // ------------------------------------------------------------------
  function $(id) { return document.getElementById(id); }
  function sfx(name) { if (global.AudioSys) global.AudioSys.play(name); }
  function st() { return global.Minigames.state(GAME_KEY); }
  function rand(n) { return Math.floor(Math.random() * n); }
  function shuffle(a) {
    for (var i = a.length - 1; i > 0; i--) { var j = rand(i + 1); var t = a[i]; a[i] = a[j]; a[j] = t; }
    return a;
  }
  function clamp(v, a, b) { return v < a ? a : (v > b ? b : v); }
  function easeOutCubic(k) { return 1 - Math.pow(1 - k, 3); }
  function easeInOut(k) { return k < 0.5 ? 2 * k * k : 1 - Math.pow(-2 * k + 2, 2) / 2; }
  function popcount(m) { var c = 0; while (m) { c += m & 1; m >>= 1; } return c; }
  function fmtTime(s) { s = Math.max(0, Math.floor(s)); var m = Math.floor(s / 60); var r = s % 60; return m + ':' + (r < 10 ? '0' : '') + r; }

  // ==================================================================
  // MAZE GENERATION
  // ==================================================================
  function roomTile(M, x, y) { return (2 * y + 1) * M.tw + (2 * x + 1); }
  function passTile(M, x, y, d) { return (2 * y + 1 + d.dy) * M.tw + (2 * x + 1 + d.dx); }
  function tileBetween(M, a, b) {
    var ax = a % M.cols, ay = (a / M.cols) | 0, bx = b % M.cols, by = (b / M.cols) | 0;
    return (ay + by + 1) * M.tw + (ax + bx + 1);
  }

  function links(M, r) {
    var x = r % M.cols, y = (r / M.cols) | 0, out = [];
    for (var i = 0; i < 4; i++) {
      var d = DIRS[i], nx = x + d.dx, ny = y + d.dy;
      if (nx < 0 || ny < 0 || nx >= M.cols || ny >= M.rows) continue;
      var t = passTile(M, x, y, d);
      if (M.tiles[t]) out.push({ room: ny * M.cols + nx, tile: t, dir: d });
    }
    return out;
  }

  // Breadth-first search from one or many rooms; `blocked` is a map of
  // passage-tile indices treated as walls (used for gate-bounded regions).
  function bfs(M, sources, blocked) {
    var n = M.cols * M.rows;
    var dist = new Int32Array(n), prev = new Int32Array(n);
    for (var i = 0; i < n; i++) { dist[i] = -1; prev[i] = -1; }
    var q = [];
    (Array.isArray(sources) ? sources : [sources]).forEach(function (s) {
      if (dist[s] === -1) { dist[s] = 0; q.push(s); }
    });
    for (var qi = 0; qi < q.length; qi++) {
      var r = q[qi], ls = links(M, r);
      for (var j = 0; j < ls.length; j++) {
        var lk = ls[j];
        if (blocked && blocked[lk.tile]) continue;
        if (dist[lk.room] !== -1) continue;
        dist[lk.room] = dist[r] + 1;
        prev[lk.room] = r;
        q.push(lk.room);
      }
    }
    return { dist: dist, prev: prev, order: q };
  }

  function pathTo(res, to) {
    if (res.dist[to] < 0) return null;
    var p = [];
    for (var r = to; r !== -1; r = res.prev[r]) p.push(r);
    return p.reverse();
  }

  // Randomized recursive backtracker. Written with an explicit stack
  // instead of call recursion (identical algorithm, no stack-depth risk).
  function carveBacktracker(M, startRoom) {
    var n = M.cols * M.rows, seen = new Uint8Array(n), stack = [startRoom];
    seen[startRoom] = 1;
    M.tiles[roomTile(M, startRoom % M.cols, (startRoom / M.cols) | 0)] = 1;
    while (stack.length) {
      var r = stack[stack.length - 1], x = r % M.cols, y = (r / M.cols) | 0, opts = [];
      for (var i = 0; i < 4; i++) {
        var d = DIRS[i], nx = x + d.dx, ny = y + d.dy;
        if (nx < 0 || ny < 0 || nx >= M.cols || ny >= M.rows) continue;
        if (!seen[ny * M.cols + nx]) opts.push(d);
      }
      if (!opts.length) { stack.pop(); continue; }
      var pick = opts[rand(opts.length)];
      var nr = (y + pick.dy) * M.cols + (x + pick.dx);
      M.tiles[passTile(M, x, y, pick)] = 1;
      M.tiles[roomTile(M, x + pick.dx, y + pick.dy)] = 1;
      seen[nr] = 1;
      stack.push(nr);
    }
  }

  // Examines the region between the previous gate (edge prevE on the
  // tree path) and a candidate gate edge e: the key for that gate must
  // live in exactly this region so gates are always opened in order.
  function regionInfo(M, path, pathSet, prevE, e, used) {
    var blocked = {};
    M.gates.forEach(function (g) { blocked[g.tile] = 1; });
    blocked[tileBetween(M, path[e], path[e + 1])] = 1;
    var src = prevE >= 0 ? path[prevE + 1] : M.start;
    var region = bfs(M, src, blocked).order;
    var pathRooms = region.filter(function (r) { return pathSet[r]; });
    var depth = bfs(M, pathRooms, blocked).dist;
    var best = null, bestScore = -1;
    shuffle(region.slice()).forEach(function (r) {
      if (pathSet[r] || used[r]) return;
      var sc = Math.min(depth[r], 6);
      if (sc > bestScore) { bestScore = sc; best = r; }
    });
    return { best: best, bestDepth: bestScore, region: region };
  }

  function placeGatesAndKeys(M, path, k) {
    var n = path.length, pathSet = {}, used = {};
    path.forEach(function (r) { pathSet[r] = 1; });
    used[M.start] = 1; used[M.goal] = 1;
    var prevE = -1;
    for (var i = 1; i <= k; i++) {
      var target = Math.round((n - 1) * i / (k + 1));
      var win = Math.max(2, Math.floor(n / (k + 1)));
      var pick = null, pickScore = -2;
      search:
      for (var off = 0; off <= win; off++) {
        for (var s = 0; s < (off ? 2 : 1); s++) {
          var e = target + (s ? -off : off);
          if (e < 2 || e > n - 3 || e <= prevE + 2) continue;
          var info = regionInfo(M, path, pathSet, prevE, e, used);
          var score = info.best != null ? info.bestDepth : -1;
          if (score > pickScore) { pickScore = score; pick = { e: e, info: info }; }
          if (score >= 3) break search;
        }
      }
      if (!pick) return false;
      var keyRoom = pick.info.best;
      if (keyRoom == null) {
        // Fallback: no side branch available, so the key sits on the
        // route itself (still strictly before its gate, still solvable).
        var lo = Math.max(prevE + 1, 1), hi = pick.e;
        keyRoom = path[lo + Math.floor((hi - lo) / 2)];
        if (used[keyRoom]) return false;
      }
      var a = path[pick.e], b = path[pick.e + 1];
      var gate = {
        idx: i - 1, tile: tileBetween(M, a, b), a: a, b: b, color: KEY_COLORS[(i - 1) % KEY_COLORS.length],
        vertical: ((a / M.cols) | 0) === ((b / M.cols) | 0), open: false, openT: 0, rattle: 0
      };
      M.gates.push(gate);
      M.gateAt[gate.tile] = gate.idx;
      M.keys.push({ idx: i - 1, room: keyRoom, color: gate.color, taken: false, phase: Math.random() * 6 });
      M.keyAt[keyRoom] = i - 1;
      used[keyRoom] = 1;
      prevE = pick.e;
    }
    return true;
  }

  // comp[r] = how many gates lie between the start and room r. Gates are
  // cut edges of the spanning tree, so these regions are exact.
  function labelComponents(M) {
    var n = M.cols * M.rows;
    M.comp = new Int8Array(n);
    for (var i = 0; i < n; i++) M.comp[i] = -1;
    var blocked = {};
    M.gates.forEach(function (g) { blocked[g.tile] = 1; });
    var sources = [M.start].concat(M.gates.map(function (g) { return g.b; }));
    sources.forEach(function (s, ci) {
      bfs(M, s, blocked).order.forEach(function (r) { if (M.comp[r] < 0) M.comp[r] = ci; });
    });
  }

  // False paths / short loops: ONLY adds openings, and only between two
  // rooms inside the same gate-bounded region, so the guaranteed route is
  // untouched and no loop can ever sneak around a locked gate.
  function addLoops(M, count, deliberate, treePath) {
    var onPath = {};
    treePath.forEach(function (r) { onPath[r] = 1; });
    var cands = [];
    for (var ty = 1; ty < M.th - 1; ty++) {
      for (var tx = 1; tx < M.tw - 1; tx++) {
        var vWall = (tx % 2 === 0) && (ty % 2 === 1);
        var hWall = (tx % 2 === 1) && (ty % 2 === 0);
        if (!vWall && !hWall) continue;
        var tIdx = ty * M.tw + tx;
        if (M.tiles[tIdx]) continue;
        var a, b;
        if (vWall) { a = ((ty - 1) / 2) * M.cols + (tx - 2) / 2; b = a + 1; }
        else { a = ((ty - 2) / 2) * M.cols + (tx - 1) / 2; b = a + M.cols; }
        if (M.comp[a] !== M.comp[b]) continue;
        if (a === M.goal || b === M.goal || a === M.start || b === M.start) continue;
        cands.push({ tile: tIdx, a: a, b: b, used: false });
      }
    }
    shuffle(cands);
    var minDist = Math.max(6, Math.round((M.cols + M.rows) / 2));
    function tryAdd(filter) {
      for (var i = 0; i < cands.length; i++) {
        var c = cands[i];
        if (c.used || !filter(c)) continue;
        var d = bfs(M, c.a, null).dist[c.b];
        if (d >= minDist) { M.tiles[c.tile] = 1; c.used = true; return true; }
      }
      return false;
    }
    var added = 0;
    // Deliberate false paths: one end on the true route, the other deep in
    // a side branch - a tempting turn that just loops you back around.
    for (var i = 0; i < deliberate && added < count; i++) {
      if (tryAdd(function (c) { return !!onPath[c.a] !== !!onPath[c.b]; })) added++;
    }
    while (added < count && tryAdd(function () { return true; })) added++;
    M.loopsAdded = added;
  }

  function placeCheckpoints(M, sol, count) {
    M.checkpoints = [];
    var fracs = count >= 2 ? [0.36, 0.7] : (count === 1 ? [0.5] : []);
    var n = sol.length;
    fracs.forEach(function (f) {
      var target = Math.round((n - 1) * f);
      for (var off = 0; off < n; off++) {
        for (var s = 0; s < 2; s++) {
          var idx = target + (s ? -off : off);
          if (idx <= 2 || idx >= n - 3) continue;
          var r = sol[idx];
          if (M.keyAt[r] != null) continue;
          if (M.checkpoints.some(function (c) { return Math.abs(c.idx - idx) < 4; })) continue;
          M.checkpoints.push({ room: r, idx: idx, reached: false, pulse: 0 });
          return;
        }
      }
    });
  }

  function placeHazards(M, sol, cfg) {
    M.hazards = [];
    if (!cfg.hazards) return true;
    var n = sol.length, forbid = {}, gateTiles = {}, usedIdx = {};
    [0, 1, 2, n - 1, n - 2].forEach(function (i) { if (i >= 0 && i < n) forbid[sol[i]] = 1; });
    M.checkpoints.forEach(function (cp) {
      forbid[cp.room] = 1;
      if (cp.idx - 1 >= 0) forbid[sol[cp.idx - 1]] = 1;
      if (cp.idx + 1 < n) forbid[sol[cp.idx + 1]] = 1;
    });
    M.keys.forEach(function (k) { forbid[k.room] = 1; });
    M.gates.forEach(function (g) { gateTiles[g.tile] = 1; });

    function segOk(a, len) {
      if (a < 0 || a + len - 1 >= n) return false;
      for (var i = a; i < a + len; i++) {
        if (forbid[sol[i]]) return false;
        for (var m = -2; m <= 2; m++) if (usedIdx[i + m]) return false;
      }
      for (var j = a; j < a + len - 1; j++) if (gateTiles[tileBetween(M, sol[j], sol[j + 1])]) return false;
      return true;
    }
    for (var h = 0; h < cfg.hazards; h++) {
      var target = Math.round((n - 1) * (h + 1) / (cfg.hazards + 1));
      var found = -1, flen = 0;
      for (var len = cfg.hazardLen; len >= 2 && found < 0; len--) {
        for (var off = 0; off < n && found < 0; off++) {
          for (var s = 0; s < 2 && found < 0; s++) {
            var a = target + (s ? -off : off) - Math.floor(len / 2);
            if (segOk(a, len)) { found = a; flen = len; }
          }
        }
      }
      if (found < 0) return false;
      for (var u = found; u < found + flen; u++) usedIdx[u] = 1;
      M.hazards.push({
        rooms: sol.slice(found, found + flen), pos: Math.random() * (flen - 1),
        dir: Math.random() < 0.5 ? 1 : -1, speed: cfg.hazardSpeed || 1.1, wait: 0.3, phase: Math.random() * 6
      });
    }
    return true;
  }

  function buildWallSegments(M) {
    var segs = [], tx, ty, run;
    for (ty = 0; ty < M.th; ty += 2) { // horizontal walls on grid line Y = ty/2
      run = -1;
      for (tx = 1; tx <= M.tw; tx += 2) {
        var wallH = tx < M.tw && !M.tiles[ty * M.tw + tx];
        if (wallH && run < 0) run = tx;
        if (!wallH && run >= 0) { segs.push([(run - 1) / 2, ty / 2, (tx - 1) / 2, ty / 2]); run = -1; }
      }
    }
    for (tx = 0; tx < M.tw; tx += 2) { // vertical walls on grid line X = tx/2
      run = -1;
      for (ty = 1; ty <= M.th; ty += 2) {
        var wallV = ty < M.th && !M.tiles[ty * M.tw + tx];
        if (wallV && run < 0) run = ty;
        if (!wallV && run >= 0) { segs.push([tx / 2, (run - 1) / 2, tx / 2, (ty - 1) / 2]); run = -1; }
      }
    }
    return segs;
  }

  function addSecrets(M, count) {
    M.secrets = []; M.secretAt = {};
    var tries = 0;
    while (M.secrets.length < count && tries++ < 400) {
      var x = rand(M.cols), y = rand(M.rows), horiz = Math.random() < .5;
      var nx = x + (horiz ? 1 : 0), ny = y + (horiz ? 0 : 1);
      if (nx >= M.cols || ny >= M.rows) continue;
      var tile = horiz ? (2 * y + 1) * M.tw + (2 * x + 2) : (2 * y + 2) * M.tw + (2 * x + 1);
      if (M.tiles[tile] || M.secretAt[tile] != null) continue;
      var a = y * M.cols + x, b = ny * M.cols + nx;
      if (M.comp && M.comp[a] !== M.comp[b]) continue;
      M.tiles[tile] = 1;
      M.secretAt[tile] = M.secrets.length;
      M.secrets.push({ tile: tile, x: x, y: y, horiz: horiz, found: false });
    }
  }

  function buildMaze(cfg, portrait, strict) {
    var cols = cfg.cols, rows = cfg.rows;
    if ((portrait && cols > rows) || (!portrait && rows > cols)) { var sw = cols; cols = rows; rows = sw; }
    var M = { cols: cols, rows: rows, tw: cols * 2 + 1, th: rows * 2 + 1 };
    M.tiles = new Uint8Array(M.tw * M.th);
    M.gates = []; M.keys = []; M.gateAt = {}; M.keyAt = {}; M.checkpoints = []; M.hazards = [];

    var span = Math.max(1, Math.ceil(cols * 0.6));
    var sx = clamp(Math.floor(cols * 0.2) + rand(span), 0, cols - 1);
    M.start = (rows - 1) * cols + sx;
    carveBacktracker(M, M.start);

    var res = bfs(M, M.start, null);
    var topBand = Math.max(0, Math.floor(rows * 0.2));
    var bestD = -1;
    for (var r = 0; r < cols * rows; r++) {
      if (((r / cols) | 0) <= topBand && res.dist[r] > bestD) { bestD = res.dist[r]; M.goal = r; }
    }
    var treePath = pathTo(res, M.goal);

    if (cfg.gates) {
      if (!placeGatesAndKeys(M, treePath, cfg.gates) && strict) return null;
    }
    labelComponents(M);
    if (cfg.loops) addLoops(M, cfg.loops, cfg.falsePaths || 0, treePath);
    if (strict && cfg.falsePaths && M.loopsAdded < 1) return null;

    M.solution = pathTo(bfs(M, M.start, null), M.goal);
    placeCheckpoints(M, M.solution, cfg.checkpoints || 0);
    if (strict && M.checkpoints.length < (cfg.checkpoints || 0)) return null;
    if (!placeHazards(M, M.solution, cfg) && strict) return null;
    M.segs = buildWallSegments(M);
    addSecrets(M, cfg.secrets || 0);
    return M;
  }

  // Full-state solver (room + which keys are taken + which gates are open),
  // mirroring the exact in-game rules. Returns a list of direction names or
  // null. Used to verify every generated maze and by the QA debug hooks.
  function solve(M, fromRoom, takenMask, openedMask) {
    var K = M.keys.length;
    var S = 1 << (2 * K);
    var n = M.cols * M.rows;
    var total = n * S;
    var seen = new Uint8Array(total), prev = new Int32Array(total), pdir = new Int8Array(total);
    var ki0 = M.keyAt[fromRoom];
    if (ki0 != null) takenMask |= (1 << ki0);
    var s0 = fromRoom * S + ((openedMask << K) | takenMask);
    if (fromRoom === M.goal) return [];
    seen[s0] = 1; prev[s0] = -1;
    var q = [s0];
    for (var qi = 0; qi < q.length; qi++) {
      var s = q[qi], room = (s / S) | 0, m = s % S;
      var taken = m & ((1 << K) - 1), opened = m >> K;
      var x = room % M.cols, y = (room / M.cols) | 0;
      for (var i = 0; i < 4; i++) {
        var d = DIRS[i], nx = x + d.dx, ny = y + d.dy;
        if (nx < 0 || ny < 0 || nx >= M.cols || ny >= M.rows) continue;
        var t = passTile(M, x, y, d);
        if (!M.tiles[t]) continue;
        var tk = taken, op = opened, gi = M.gateAt[t];
        if (gi != null && !(op & (1 << gi))) {
          if (popcount(tk) - popcount(op) <= 0) continue;
          op |= (1 << gi);
        }
        var nr = ny * M.cols + nx, ki = M.keyAt[nr];
        if (ki != null) tk |= (1 << ki);
        var ns = nr * S + ((op << K) | tk);
        if (seen[ns]) continue;
        seen[ns] = 1; prev[ns] = s; pdir[ns] = i;
        if (nr === M.goal) {
          var out = [];
          for (var c = ns; prev[c] !== -1 && c !== s0; c = prev[c]) out.push(DIRS[pdir[c]].name);
          return out.reverse();
        }
        q.push(ns);
      }
    }
    return null;
  }

  function verifyMaze(M) {
    if (!M || M.goal == null || M.goal === M.start) return false;
    if (M.keys.length !== M.gates.length) return false;
    return solve(M, M.start, 0, 0) !== null;
  }

  function generateLevel(level, portrait) {
    var cfg = LEVELS[level];
    for (var attempt = 0; attempt < 40; attempt++) {
      var M = buildMaze(cfg, portrait, attempt < 30);
      if (verifyMaze(M)) return M;
    }
    // Last-resort safety net: a plain perfect maze is solvable by construction.
    return buildMaze({ cols: cfg.cols, rows: cfg.rows, gates: 0, hazards: 0, checkpoints: 0, loops: 0 }, portrait, false);
  }

  // ==================================================================
  // CANVAS / LAYOUT
  // ==================================================================
  function ensureCanvas() {
    if (canvas) return true;
    canvas = $('escCanvas');
    wrap = $('screen-escape-maze');
    if (!canvas || !wrap) { canvas = null; wrap = null; return false; }
    ctx = canvas.getContext('2d');
    safeProbe = document.createElement('div');
    safeProbe.setAttribute('aria-hidden', 'true');
    safeProbe.style.cssText = 'position:absolute;left:0;bottom:0;width:1px;height:env(safe-area-inset-bottom, 0px);visibility:hidden;pointer-events:none;';
    wrap.appendChild(safeProbe);
    window.addEventListener('resize', resizeCanvas);
    bindInput();
    return true;
  }

  function safeBottom() { return safeProbe ? safeProbe.offsetHeight || 0 : 0; }

  function resizeCanvas() {
    if (!canvas || !wrap) return;
    cssW = wrap.clientWidth;
    cssH = wrap.clientHeight;
    canvas.style.width = cssW + 'px';
    canvas.style.height = cssH + 'px';
    canvas.width = Math.round(cssW * DPR);
    canvas.height = Math.round(cssH * DPR);
    ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
    if (G) layout();
  }

  function boardArea() {
    var row = $('escStageRow');
    // offsetTop is unaffected by the screen's enter transform animation.
    var top = row ? row.offsetTop + row.offsetHeight + 14 : 118;
    var bottom = 56 + safeBottom();
    var side = 18;
    return { top: top, bottom: bottom, side: side, w: Math.max(40, cssW - side * 2), h: Math.max(40, cssH - top - bottom) };
  }

  function isPortrait() {
    if (!cssW || !cssH) return true;
    var a = boardArea();
    return a.h > a.w * 1.1;
  }

  function layout() {
    if (!G || !cssW) return;
    var M = G.M, a = boardArea();
    var cell = Math.floor(Math.min(a.w / M.cols, a.h / M.rows, 64));
    cell = Math.max(cell, 12);
    L.cell = cell;
    L.bw = cell * M.cols;
    L.bh = cell * M.rows;
    L.ox = Math.round((cssW - L.bw) / 2);
    L.oy = Math.round(a.top + (a.h - L.bh) / 2);
    L.wall = Math.max(3, Math.round(cell * 0.13 * 10) / 10);
    L.trayY = cssH - safeBottom() - 26;
    buildBoardCache();
  }

  function cx(x) { return L.ox + (x + 0.5) * L.cell; }
  function cy(y) { return L.oy + (y + 0.5) * L.cell; }
  function roomXY(M, r) { return { x: r % M.cols, y: (r / M.cols) | 0 }; }

  function hexToRgba(hex, a) {
    var f = parseInt(hex.slice(1), 16);
    return 'rgba(' + (f >> 16) + ',' + ((f >> 8) & 255) + ',' + (f & 255) + ',' + a + ')';
  }

  function shadeColor(hex, pct) {
    var f = parseInt(hex.slice(1), 16);
    var t = pct < 0 ? 0 : 255;
    var p = Math.abs(pct);
    var R = f >> 16, Gg = (f >> 8) & 0x00FF, B = f & 0x0000FF;
    var r = Math.round((t - R) * p) + R, g = Math.round((t - Gg) * p) + Gg, b = Math.round((t - B) * p) + B;
    return '#' + (0x1000000 + r * 0x10000 + g * 0x100 + b).toString(16).slice(1);
  }

  function roundRectPath(c, x, y, w, h, r) {
    r = Math.min(r, w / 2, h / 2);
    c.beginPath();
    c.moveTo(x + r, y);
    c.lineTo(x + w - r, y);
    c.quadraticCurveTo(x + w, y, x + w, y + r);
    c.lineTo(x + w, y + h - r);
    c.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
    c.lineTo(x + r, y + h);
    c.quadraticCurveTo(x, y + h, x, y + h - r);
    c.lineTo(x, y + r);
    c.quadraticCurveTo(x, y, x + r, y);
    c.closePath();
  }

  // The static maze (panel, floor, glowing walls) is pre-rendered once per
  // level / resize so the per-frame cost stays tiny even with soft glows.
  function buildBoardCache() {
    if (!G || !cssW || !cssH) return;
    if (!boardCache) boardCache = document.createElement('canvas');
    boardCache.width = Math.round(cssW * DPR);
    boardCache.height = Math.round(cssH * DPR);
    var c = boardCache.getContext('2d');
    c.setTransform(DPR, 0, 0, DPR, 0, 0);
    c.clearRect(0, 0, cssW, cssH);
    var M = G.M, cell = L.cell, pad = L.wall * 0.5 + cell * 0.2;
    var px = L.ox - pad, py = L.oy - pad, pw = L.bw + pad * 2, ph = L.bh + pad * 2;
    var rad = Math.min(24, cell * 0.55);

    // panel + outer rose glow
    c.save();
    c.shadowColor = 'rgba(255,93,143,0.32)';
    c.shadowBlur = 34;
    roundRectPath(c, px, py, pw, ph, rad);
    var pg = c.createLinearGradient(0, py, 0, py + ph);
    pg.addColorStop(0, 'rgba(66,24,92,0.94)');
    pg.addColorStop(1, 'rgba(40,13,62,0.94)');
    c.fillStyle = pg;
    c.fill();
    c.restore();

    // soft inner light from the top
    c.save();
    roundRectPath(c, px, py, pw, ph, rad);
    c.clip();
    var ig = c.createRadialGradient(px + pw * 0.5, py + ph * 0.1, 10, px + pw * 0.5, py + ph * 0.1, Math.max(pw, ph) * 0.9);
    ig.addColorStop(0, 'rgba(255,158,109,0.10)');
    ig.addColorStop(0.5, 'rgba(201,167,255,0.05)');
    ig.addColorStop(1, 'rgba(0,0,0,0)');
    c.fillStyle = ig;
    c.fillRect(px, py, pw, ph);
    // floor: faint checker so the grid reads without looking like a spreadsheet
    for (var y = 0; y < M.rows; y++) {
      for (var x = 0; x < M.cols; x++) {
        c.fillStyle = (x + y) % 2 ? 'rgba(255,255,255,0.028)' : 'rgba(255,255,255,0.012)';
        c.fillRect(L.ox + x * cell, L.oy + y * cell, cell, cell);
      }
    }
    c.restore();
    c.save();
    roundRectPath(c, px + 0.5, py + 0.5, pw - 1, ph - 1, rad);
    c.strokeStyle = 'rgba(255,255,255,0.08)';
    c.lineWidth = 1;
    c.stroke();
    c.restore();

    // walls: glow pass, core gradient pass, glossy highlight pass
    function wallPath(offset) {
      c.beginPath();
      M.segs.forEach(function (s) {
        c.moveTo(L.ox + s[0] * cell + offset, L.oy + s[1] * cell + offset);
        c.lineTo(L.ox + s[2] * cell + offset, L.oy + s[3] * cell + offset);
      });
    }
    c.save();
    c.lineCap = 'round';
    c.lineJoin = 'round';
    wallPath(0);
    c.strokeStyle = 'rgba(255,93,143,0.30)';
    c.lineWidth = L.wall * 1.9;
    c.shadowColor = '#ff5d8f';
    c.shadowBlur = Math.max(6, cell * 0.35);
    c.stroke();
    c.shadowBlur = 0;
    var wg = c.createLinearGradient(0, L.oy, 0, L.oy + L.bh);
    wg.addColorStop(0, C.peach);
    wg.addColorStop(0.5, '#ff7fa8');
    wg.addColorStop(1, C.lilac);
    c.strokeStyle = wg;
    c.lineWidth = L.wall;
    wallPath(0);
    c.stroke();
    c.strokeStyle = 'rgba(255,246,239,0.45)';
    c.lineWidth = Math.max(1, L.wall * 0.32);
    wallPath(-L.wall * 0.16);
    c.stroke();
    c.restore();
  }

  function makeBokehSprites() {
    if (bokehSprites) return;
    bokehSprites = [C.rose, C.lilac, C.gold].map(function (col) {
      var s = document.createElement('canvas');
      s.width = s.height = 64;
      var c = s.getContext('2d');
      var g = c.createRadialGradient(32, 32, 0, 32, 32, 32);
      g.addColorStop(0, hexToRgba(col, 0.55));
      g.addColorStop(0.4, hexToRgba(col, 0.18));
      g.addColorStop(1, hexToRgba(col, 0));
      c.fillStyle = g;
      c.fillRect(0, 0, 64, 64);
      return s;
    });
  }

  // ==================================================================
  // INPUT
  // ==================================================================
  function canAct() {
    return running && !paused && G && !G.hold && G.phase === 'play';
  }

  function screenActive() { return wrap && wrap.classList.contains('active'); }

  function bindInput() {
    // Pointer events cover mouse, pen and touch in every modern browser.
    // The touch listeners below are only a fallback for old browsers
    // without Pointer Events, so a single swipe never steps twice.
    var usePointer = !!window.PointerEvent;
    var down = false, ax = 0, ay = 0, sx = 0, sy = 0, t0 = 0, dragged = false;

    function threshold() { return clamp(L.cell * 0.55, 18, 34); }
    function local(clientX, clientY) {
      var rect = canvas.getBoundingClientRect();
      return { x: clientX - rect.left, y: clientY - rect.top };
    }
    function startAt(clientX, clientY) {
      if (!canAct()) return;
      var p = local(clientX, clientY);
      down = true; dragged = false;
      ax = sx = p.x; ay = sy = p.y; t0 = performance.now();
    }
    function moveAt(clientX, clientY) {
      if (!down || !canAct()) return;
      var p = local(clientX, clientY);
      var dx = p.x - ax, dy = p.y - ay, th = threshold();
      if (Math.abs(dx) < th && Math.abs(dy) < th) return;
      dragged = true;
      tryMove(Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? 'right' : 'left') : (dy > 0 ? 'down' : 'up'), false);
      ax = p.x; ay = p.y;
    }
    function endAt(clientX, clientY) {
      if (!down) return;
      down = false;
      if (!canAct() || dragged) return;
      var p = (clientX != null) ? local(clientX, clientY) : { x: sx, y: sy };
      if (Math.hypot(p.x - sx, p.y - sy) > 12 || performance.now() - t0 > 400) return;
      // A quick tap steps one cell toward wherever you tapped.
      var dx = p.x - cx(G.rx), dy = p.y - cy(G.ry);
      if (Math.max(Math.abs(dx), Math.abs(dy)) < L.cell * 0.35) return;
      tryMove(Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? 'right' : 'left') : (dy > 0 ? 'down' : 'up'), false);
    }

    canvas.addEventListener('pointerdown', function (e) {
      startAt(e.clientX, e.clientY);
      try { canvas.setPointerCapture(e.pointerId); } catch (err) { /* not critical */ }
    });
    canvas.addEventListener('pointermove', function (e) { moveAt(e.clientX, e.clientY); });
    window.addEventListener('pointerup', function (e) { endAt(e.clientX, e.clientY); });
    window.addEventListener('pointercancel', function () { down = false; });
    canvas.addEventListener('touchstart', function (e) { if (usePointer) return; if (e.touches[0]) startAt(e.touches[0].clientX, e.touches[0].clientY); }, { passive: true });
    canvas.addEventListener('touchmove', function (e) { if (usePointer) return; if (e.touches[0]) moveAt(e.touches[0].clientX, e.touches[0].clientY); }, { passive: true });
    canvas.addEventListener('touchend', function (e) {
      if (usePointer) return;
      var t = e.changedTouches && e.changedTouches[0];
      endAt(t ? t.clientX : null, t ? t.clientY : null);
    }, { passive: true });

    document.addEventListener('keydown', function (e) {
      if (!screenActive()) return;
      var k = e.key && e.key.length === 1 ? e.key.toLowerCase() : e.key;
      if (k === 'Escape' || k === 'p') {
        if (canAct()) { pauseGame(); e.preventDefault(); }
        return;
      }
      var dir = null;
      if (k === 'ArrowLeft' || k === 'a') dir = 'left';
      else if (k === 'ArrowRight' || k === 'd') dir = 'right';
      else if (k === 'ArrowUp' || k === 'w') dir = 'up';
      else if (k === 'ArrowDown' || k === 's') dir = 'down';
      if (!dir) return;
      if (!canAct()) return;
      e.preventDefault();
      tryMove(dir, !!e.repeat);
    });
  }

  // ==================================================================
  // GAME STATE / MOVEMENT
  // ==================================================================
  function newGameState(level, M) {
    var sp = roomXY(M, M.start);
    return {
      level: level, cfg: LEVELS[level], M: M,
      px: sp.x, py: sp.y, rx: sp.x, ry: sp.y,
      move: null, bump: null, queue: [], prevRoom: null,
      keysHeld: 0, keysTaken: 0, gatesOpened: 0,
      checkpoint: M.start, hits: 0, invuln: 0.6,
      steps: 0, elapsed: 0, timeLeft: LEVELS[level].timer || 0,
      phase: 'play', hold: false, clock: 0,
      visited: (function () { var v = new Uint8Array(M.cols * M.rows); v[M.start] = 1; return v; })(),
      particles: [], rings: [], floaters: [],
      flash: 0, warp: 0, fountain: 0,
      toldGate: false, toldHit: false,
      timers: [],
      bokeh: (function () {
        var b = [];
        for (var i = 0; i < 18; i++) b.push({ x: Math.random(), y: Math.random(), r: 20 + Math.random() * 60, s: rand(3), ph: Math.random() * 6, sp: 0.2 + Math.random() * 0.5 });
        return b;
      })()
    };
  }

  function later(fn, ms) {
    var owner = G;
    var id = setTimeout(function () {
      if (owner) owner.timers = owner.timers.filter(function (t) { return t !== id; });
      if (G === owner) fn();
    }, ms);
    if (owner) owner.timers.push(id);
    return id;
  }
  function clearTimers() {
    if (G && G.timers) { G.timers.forEach(function (id) { clearTimeout(id); }); G.timers = []; }
  }

  function tryMove(dirName, fromRepeat) {
    if (!canAct()) return false;
    if (G.move) {
      if (fromRepeat) { if (!G.queue.length) G.queue.push(dirName); }
      else if (G.queue.length < 2) G.queue.push(dirName);
      return false;
    }
    var M = G.M, d = DIR_BY_NAME[dirName];
    if (!d) return false;
    var nx = G.px + d.dx, ny = G.py + d.dy;
    if (nx < 0 || ny < 0 || nx >= M.cols || ny >= M.rows) { G.bump = { dx: d.dx, dy: d.dy, t: 0 }; return false; }
    var tile = passTile(M, G.px, G.py, d);
    if (!M.tiles[tile]) { G.bump = { dx: d.dx, dy: d.dy, t: 0 }; return false; }
    var gi = M.gateAt[tile];
    if (gi != null && !M.gates[gi].open) {
      if (G.keysHeld > 0) openGate(M.gates[gi]);
      else { rattleGate(M.gates[gi]); G.bump = { dx: d.dx, dy: d.dy, t: 0 }; G.queue = []; return false; }
    }
    var si = M.secretAt ? M.secretAt[tile] : null;
    if (si != null && !M.secrets[si].found) { M.secrets[si].found = true; sfx('unlock'); runToast('A hidden passage. Clever you.'); }
    G.prevRoom = G.py * M.cols + G.px;
    G.move = { fx: G.px, fy: G.py, tx: nx, ty: ny, t: 0, dur: MOVE_TIME, dx: d.dx, dy: d.dy, kind: 'step' };
    G.px = nx; G.py = ny;
    G.steps++;
    return true;
  }

  function onArrive() {
    var M = G.M, room = G.py * M.cols + G.px;
    G.visited[room] = 1;
    var ki = M.keyAt[room];
    if (ki != null && !M.keys[ki].taken) pickKey(M.keys[ki]);
    M.checkpoints.forEach(function (cp) { if (cp.room === room && !cp.reached) reachCheckpoint(cp); });
    if (room === M.goal && G.phase === 'play') onGoalReached();
  }

  function pickKey(k) {
    k.taken = true;
    G.keysHeld++;
    G.keysTaken++;
    sfx('powerupPickup');
    var x = cx(G.px), y = cy(G.py);
    sparkleBurst(x, y, k.color, 14);
    addRing(x, y, k.color, L.cell * 1.1, 0.55, 0);
    var slot = traySlotXY(k.idx);
    G.floaters.push({ x0: x, y0: y, x1: slot.x, y1: slot.y, t: 0, dur: 0.7, color: k.color, glyph: '🔑' });
    if (G.level === 3 && G.keysTaken === 1) runToast('Got it. Now, where was that gate?');
  }

  function openGate(g) {
    g.open = true;
    g.openT = 0.0001;
    G.keysHeld--;
    G.gatesOpened++;
    sfx('unlock');
    var gp = gateCenter(g);
    sparkleBurst(gp.x, gp.y, g.color, 16);
    addRing(gp.x, gp.y, g.color, L.cell * 1.3, 0.6, 0);
    addRing(gp.x, gp.y, C.cream, L.cell * 0.9, 0.45, 0.12);
  }

  function rattleGate(g) {
    g.rattle = 0.45;
    sfx('invalid');
    if (global.Animations) Animations.shake(canvas);
    if (!G.toldGate) {
      G.toldGate = true;
      runToast("Locked for now. There's a key around here somewhere.");
    }
  }

  function reachCheckpoint(cp) {
    cp.reached = true;
    cp.pulse = 1;
    G.checkpoint = cp.room;
    G.hits = 0;
    sfx('collect');
    var x = cx(G.px), y = cy(G.py);
    addRing(x, y, C.gold, L.cell * 1.4, 0.7, 0);
    addRing(x, y, C.gold, L.cell * 1.0, 0.6, 0.18);
    sparkleBurst(x, y, C.gold, 10);
    runToast('Checkpoint. You can breathe here.');
  }

  function onHazardHit() {
    G.hits++;
    G.invuln = 1.6;
    G.flash = 0.3;
    G.queue = [];
    sfx('hit');
    if (global.Animations) Animations.shake(canvas);
    var x = cx(G.rx), y = cy(G.ry);
    dotBurst(x, y, C.rose, 10);
    addRing(x, y, C.rose, L.cell * 1.1, 0.4, 0);
    // Three hits are absorbed (one heart each); only a hit with no hearts
    // left sends you back to the last checkpoint.
    if (G.hits > HIT_LEEWAY) { later(function () { softReset('hazard'); }, 260); G.hold = true; return; }
    // Knock back one step (to the room we just came from).
    var M = G.M;
    if (G.prevRoom != null) {
      var p = roomXY(M, G.prevRoom);
      G.move = { fx: G.rx, fy: G.ry, tx: p.x, ty: p.y, t: 0, dur: 0.2, dx: 0, dy: 0, kind: 'knock' };
      G.px = p.x; G.py = p.y;
      G.prevRoom = null;
    }
    if (G.hits === HIT_LEEWAY) {
      runToast('Hearts are out. One more bump just sends you back a little.');
    } else if (!G.toldHit) {
      G.toldHit = true;
      runToast('Oops, gently. Watch its path, then slip past.');
    } else if (global.Messages && Messages.shouldShow(0.2)) {
      var m = Messages.get('levelFail');
      if (m) runToast(m);
    }
  }

  // Soft reset: back to the last checkpoint (or start). Keys and opened
  // gates are kept, hearts and the soft timer refill. Never a failure.
  function softReset(reason) {
    if (!G || G.phase !== 'play') return;
    var M = G.M;
    var from = { x: cx(G.rx), y: cy(G.ry) };
    var p = roomXY(M, G.checkpoint);
    G.hold = false;
    G.hits = 0;
    G.invuln = 2.0;
    G.queue = [];
    G.move = null;
    G.bump = null;
    G.prevRoom = null;
    G.px = G.rx = p.x;
    G.py = G.ry = p.y;
    G.warp = 0.5;
    if (G.cfg.timer) G.timeLeft = G.cfg.timer;
    sparkleBurst(from.x, from.y, C.lilac, 8);
    sparkleBurst(cx(p.x), cy(p.y), C.gold, 10);
    addRing(cx(p.x), cy(p.y), C.gold, L.cell * 1.2, 0.5, 0);
    if (reason === 'timer') sfx('powerupExpire');
    var atStart = G.checkpoint === M.start;
    var msg = null;
    if (global.Messages && Messages.shouldShow(0.35)) msg = Messages.get('levelFail');
    if (!msg) {
      if (reason === 'timer') msg = atStart ? "Time's up, and that's okay. From the top, no rush." : "Time's up, and that's okay. Back to your checkpoint.";
      else msg = atStart ? "Back to the start. You've got this." : 'Back to your checkpoint. Take a breath.';
    }
    runToast(msg);
  }

  function onGoalReached() {
    G.phase = 'winning';
    G.queue = [];
    var level = G.level, M = G.M;
    var s = st();
    var before = s.levelsCompleted || 0;
    var firstClear = level > before;
    s = global.Minigames.recordResult(GAME_KEY, 'levelsCompleted', level);
    var after = s.levelsCompleted || 0;
    var unlockedNext = false;
    if (level === s.currentLevel) {
      s.currentLevel = Math.min(s.currentLevel + 1, MAX_LEVEL);
      unlockedNext = level < MAX_LEVEL;
      global.Storage.save();
    }
    var lp = firstClear ? 10 + level * 5 : 3 + level;
    global.Minigames.awardLovePoints(lp);

    // Message priority: staged ladder first, then an occasional shared
    // flavor line, otherwise nothing at all.
    var msg = null;
    if (after > before) msg = global.Minigames.checkMessageUnlock(GAME_KEY, after);
    if (!msg && global.Messages && Messages.shouldShow(0.4)) msg = Messages.get('levelComplete');

    var gx = cx(roomXY(M, M.goal).x), gy = cy(roomXY(M, M.goal).y);
    sparkleBurst(gx, gy, C.gold, 18);
    sparkleBurst(gx, gy, C.rose, 14);
    dotBurst(gx, gy, C.cream, 10);
    addRing(gx, gy, C.gold, L.cell * 2.2, 0.8, 0);
    addRing(gx, gy, C.rose, L.cell * 1.6, 0.7, 0.15);
    G.fountain = 1.3;
    sfx('levelWin');
    if (global.Animations) Animations.pulse($('escLevelLabel'));

    var isFinal = level === MAX_LEVEL;
    var summary = { level: level, steps: G.steps, time: G.elapsed, lp: lp, firstClear: firstClear, unlockedNext: unlockedNext };
    if (isFinal) {
      later(function () {
        sfx('special');
        if (global.Animations) {
          Animations.celebrate('You made it through', 'All fifteen mazes, every single turn.', { confetti: false, sound: 'heart', duration: 2400 });
          Animations.confettiBurst(28);
        }
      }, 400);
      if (msg) later(function () { runToast(msg); }, 2900);
      later(function () { showResult(summary); }, 3100);
    } else {
      if (msg) later(function () { runToast(msg); }, 500);
      later(function () { showResult(summary); }, msg ? 2000 : 1100);
    }
  }

  // ==================================================================
  // UPDATE
  // ==================================================================
  function update(dt) {
    if (!G) return;
    G.clock += dt;
    updateEffects(dt);
    updateHazards(dt);
    updateMovement(dt);
    if (G.hold || G.phase !== 'play') return;

    G.elapsed += dt;
    if (G.invuln > 0) G.invuln -= dt;

    if (G.cfg.timer) {
      G.timeLeft -= dt;
      if (G.timeLeft <= 0) { G.timeLeft = 0; softReset('timer'); }
    }

    if (G.invuln <= 0 && G.phase === 'play' && !G.hold) {
      for (var i = 0; i < G.M.hazards.length; i++) {
        var hp = hazardPos(G.M.hazards[i]);
        if (Math.hypot(hp.x - G.rx, hp.y - G.ry) < HIT_RADIUS) { onHazardHit(); break; }
      }
    }
    updateHud();
  }

  function updateMovement(dt) {
    if (G.bump) { G.bump.t += dt; if (G.bump.t > 0.16) G.bump = null; }
    if (G.warp > 0) G.warp = Math.max(0, G.warp - dt);
    if (!G.move) return;
    var mv = G.move;
    mv.t += dt;
    var k = Math.min(1, mv.t / mv.dur);
    var e = easeOutCubic(k);
    G.rx = mv.fx + (mv.tx - mv.fx) * e;
    G.ry = mv.fy + (mv.ty - mv.fy) * e;
    if (mv.kind === 'step' && Math.random() < 0.5) {
      G.particles.push({ x: cx(G.rx) + (Math.random() - 0.5) * 6, y: cy(G.ry) + (Math.random() - 0.5) * 6, vx: 0, vy: -8, life: 0.45, max: 0.45, size: 1.2 + Math.random() * 1.6, color: C.peach, kind: 'dot' });
    }
    if (k >= 1) {
      G.move = null;
      G.rx = mv.tx; G.ry = mv.ty;
      onArrive();
      if (G.queue.length && canAct()) tryMove(G.queue.shift(), false);
    }
  }

  function updateHazards(dt) {
    G.M.hazards.forEach(function (hz) {
      var last = hz.rooms.length - 1;
      if (last <= 0) return;
      if (hz.wait > 0) { hz.wait -= dt; return; }
      hz.pos += hz.dir * hz.speed * dt;
      if (hz.pos >= last) { hz.pos = last; hz.dir = -1; hz.wait = 0.35; }
      else if (hz.pos <= 0) { hz.pos = 0; hz.dir = 1; hz.wait = 0.35; }
    });
  }

  function hazardPos(hz) {
    var M = G.M, last = hz.rooms.length - 1;
    var i = Math.min(last, Math.floor(hz.pos)), f = hz.pos - i;
    var a = roomXY(M, hz.rooms[i]), b = roomXY(M, hz.rooms[Math.min(last, i + 1)]);
    return { x: a.x + (b.x - a.x) * f, y: a.y + (b.y - a.y) * f };
  }

  function updateEffects(dt) {
    var i;
    for (i = G.particles.length - 1; i >= 0; i--) {
      var p = G.particles[i];
      p.life -= dt;
      p.x += p.vx * dt; p.y += p.vy * dt;
      p.vx *= (1 - 1.8 * dt); p.vy *= (1 - 1.8 * dt);
      if (p.grav) p.vy += p.grav * dt;
      if (p.life <= 0) G.particles.splice(i, 1);
    }
    for (i = G.rings.length - 1; i >= 0; i--) {
      var r = G.rings[i];
      if (r.delay > 0) { r.delay -= dt; continue; }
      r.t += dt;
      if (r.t >= r.dur) G.rings.splice(i, 1);
    }
    for (i = G.floaters.length - 1; i >= 0; i--) {
      var fl = G.floaters[i];
      fl.t += dt;
      if (fl.t >= fl.dur) {
        addRing(fl.x1, fl.y1, fl.color, 20, 0.4, 0);
        G.floaters.splice(i, 1);
      }
    }
    G.M.gates.forEach(function (g) {
      if (g.open && g.openT < 1) g.openT = Math.min(1, g.openT + dt / 0.55);
      if (g.rattle > 0) g.rattle = Math.max(0, g.rattle - dt);
    });
    G.M.checkpoints.forEach(function (cp) { if (cp.pulse > 0) cp.pulse = Math.max(0, cp.pulse - dt * 0.8); });
    if (G.flash > 0) G.flash = Math.max(0, G.flash - dt);
    if (G.fountain > 0) {
      G.fountain -= dt;
      var gp = roomXY(G.M, G.M.goal);
      if (Math.random() < 0.8) {
        var cols = [C.gold, C.rose, C.lilac, C.peach, C.cream];
        G.particles.push({
          x: cx(gp.x), y: cy(gp.y), vx: (Math.random() - 0.5) * 140, vy: -90 - Math.random() * 120, grav: 160,
          life: 1.1, max: 1.1, size: 2 + Math.random() * 3, color: cols[rand(cols.length)], kind: 'star', rot: Math.random() * 6
        });
      }
    }
  }

  // ==================================================================
  // EFFECTS
  // ==================================================================
  function sparkleBurst(x, y, color, count) {
    for (var i = 0; i < count; i++) {
      var ang = Math.random() * Math.PI * 2, sp = 40 + Math.random() * 110;
      G.particles.push({ x: x, y: y, vx: Math.cos(ang) * sp, vy: Math.sin(ang) * sp, life: 0.7, max: 0.7, size: 2.5 + Math.random() * 3, color: color, kind: 'star', rot: Math.random() * 6 });
    }
  }
  function dotBurst(x, y, color, count) {
    for (var i = 0; i < count; i++) {
      var ang = Math.random() * Math.PI * 2, sp = 50 + Math.random() * 90;
      G.particles.push({ x: x, y: y, vx: Math.cos(ang) * sp, vy: Math.sin(ang) * sp - 20, life: 0.5, max: 0.5, size: 1.5 + Math.random() * 2.5, color: color, kind: 'dot' });
    }
  }
  function addRing(x, y, color, maxR, dur, delay) {
    G.rings.push({ x: x, y: y, color: color, r: maxR, t: 0, dur: dur, delay: delay || 0 });
  }

  // ==================================================================
  // RENDERING
  // ==================================================================
  function drawGlossyBadge(x, y, r, color, glyph, opts) {
    opts = opts || {};
    ctx.save();
    ctx.translate(x, y);
    if (opts.alpha != null) ctx.globalAlpha *= opts.alpha;
    if (opts.halo) {
      var hg = ctx.createRadialGradient(0, 0, r * 0.4, 0, 0, r * opts.halo);
      hg.addColorStop(0, hexToRgba(opts.haloColor || color, 0.45));
      hg.addColorStop(1, hexToRgba(opts.haloColor || color, 0));
      ctx.fillStyle = hg;
      ctx.beginPath();
      ctx.arc(0, 0, r * opts.halo, 0, Math.PI * 2);
      ctx.fill();
    }
    if (opts.rot) ctx.rotate(opts.rot);
    if (opts.sx || opts.sy) ctx.scale(opts.sx || 1, opts.sy || 1);
    var grad = ctx.createRadialGradient(-r * 0.35, -r * 0.4, r * 0.15, 0, 0, r * 1.1);
    grad.addColorStop(0, shadeColor(color, 0.5));
    grad.addColorStop(0.55, color);
    grad.addColorStop(1, shadeColor(color, -0.25));
    ctx.beginPath();
    ctx.arc(0, 0, r, 0, Math.PI * 2);
    ctx.fillStyle = grad;
    ctx.shadowColor = 'rgba(0,0,0,0.35)';
    ctx.shadowBlur = 8;
    ctx.shadowOffsetY = 2;
    ctx.fill();
    ctx.shadowBlur = 0;
    ctx.shadowOffsetY = 0;
    if (opts.ring) {
      ctx.lineWidth = Math.max(1, r * 0.12);
      ctx.strokeStyle = opts.ring;
      ctx.stroke();
    }
    ctx.beginPath();
    ctx.ellipse(-r * 0.32, -r * 0.4, r * 0.4, r * 0.24, -0.5, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(255,255,255,0.4)';
    ctx.fill();
    if (glyph) {
      ctx.rotate(-(opts.rot || 0));
      ctx.font = (r * 1.1) + 'px sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = C.cream;
      ctx.fillText(glyph, 0, r * 0.05);
    }
    ctx.restore();
  }

  function starPath(s) {
    ctx.beginPath();
    ctx.moveTo(0, -s);
    ctx.quadraticCurveTo(0, 0, s, 0);
    ctx.quadraticCurveTo(0, 0, 0, s);
    ctx.quadraticCurveTo(0, 0, -s, 0);
    ctx.quadraticCurveTo(0, 0, 0, -s);
    ctx.closePath();
  }

  function draw() {
    if (!ctx) return;
    frames++;
    ctx.clearRect(0, 0, cssW, cssH);
    var sky = ctx.createLinearGradient(0, 0, 0, cssH);
    sky.addColorStop(0, C.deep2);
    sky.addColorStop(1, C.deep);
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, cssW, cssH);
    if (!G || !L.cell) return;
    var t = G.clock;

    drawBokeh(t);
    if (boardCache) ctx.drawImage(boardCache, 0, 0, cssW, cssH);
    drawSecrets(t);
    drawTrail();
    drawStartAndCheckpoints(t);
    drawHazardTracks();
    drawGates(t);
    drawKeys(t);
    if (G.phase === 'play') {
      drawGoal(t);
      drawHazards(t);
      drawPlayer(t);
    } else {
      // once found, the destination heart "receives" the player on top
      drawHazards(t);
      drawPlayer(t);
      drawGoal(t);
    }
    drawParticles();
    drawFloaters();
    drawTray(t);

    if (G.flash > 0) {
      ctx.fillStyle = 'rgba(255,93,143,' + (G.flash / 0.3 * 0.16) + ')';
      ctx.fillRect(0, 0, cssW, cssH);
    }
  }

  function drawSecrets(t) {
    var M = G.M, cell = L.cell;
    if (!M.secrets) return;
    M.secrets.forEach(function (sc, i) {
      var x1, y1, x2, y2;
      if (sc.horiz) { x1 = x2 = L.ox + (sc.x + 1) * cell; y1 = L.oy + sc.y * cell + cell * .18; y2 = L.oy + (sc.y + 1) * cell - cell * .18; }
      else { y1 = y2 = L.oy + (sc.y + 1) * cell; x1 = L.ox + sc.x * cell + cell * .18; x2 = L.ox + (sc.x + 1) * cell - cell * .18; }
      ctx.save();
      if (sc.found) {
        ctx.strokeStyle = 'rgba(52,18,76,1)'; ctx.lineWidth = L.wall + 3; ctx.lineCap = 'butt';
        ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x2, y2); ctx.stroke();
        ctx.strokeStyle = 'rgba(255,111,145,.55)'; ctx.lineWidth = 2; ctx.setLineDash([3, 4]);
        ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x2, y2); ctx.stroke();
      } else {
        var a = .18 + .22 * (0.5 + 0.5 * Math.sin(t * 2.2 + i * 1.7));
        for (var k = 0; k < 3; k++) {
          var f = (k + .5) / 3, px = x1 + (x2 - x1) * f, py = y1 + (y2 - y1) * f;
          ctx.fillStyle = 'rgba(255,220,230,' + a + ')';
          ctx.beginPath(); ctx.arc(px, py, Math.max(1.4, cell * .06), 0, 6.29); ctx.fill();
        }
      }
      ctx.restore();
    });
  }

  function drawBokeh(t) {
    makeBokehSprites();
    ctx.save();
    G.bokeh.forEach(function (b) {
      var x = ((b.x * cssW + Math.sin(t * 0.1 * b.sp + b.ph) * 30) % cssW + cssW) % cssW;
      var y = ((b.y * cssH - t * 6 * b.sp) % cssH + cssH) % cssH;
      ctx.globalAlpha = 0.25 + 0.2 * Math.sin(t * b.sp + b.ph);
      ctx.drawImage(bokehSprites[b.s], x - b.r, y - b.r, b.r * 2, b.r * 2);
    });
    ctx.restore();
  }

  function drawTrail() {
    var M = G.M;
    ctx.save();
    ctx.fillStyle = 'rgba(255,177,153,0.30)';
    var rr = Math.max(1.5, L.cell * 0.07);
    for (var r = 0; r < M.cols * M.rows; r++) {
      if (!G.visited[r]) continue;
      ctx.beginPath();
      ctx.arc(cx(r % M.cols), cy((r / M.cols) | 0), rr, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  function drawStartAndCheckpoints(t) {
    var M = G.M, s = roomXY(M, M.start), cell = L.cell;
    ctx.save();
    ctx.strokeStyle = 'rgba(255,177,153,0.35)';
    ctx.lineWidth = Math.max(1, cell * 0.05);
    ctx.setLineDash([cell * 0.08, cell * 0.08]);
    ctx.beginPath();
    ctx.arc(cx(s.x), cy(s.y), cell * 0.36, 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.restore();

    M.checkpoints.forEach(function (cp) {
      var p = roomXY(M, cp.room), x = cx(p.x), y = cy(p.y);
      ctx.save();
      if (cp.reached) {
        var glow = ctx.createRadialGradient(x, y, 0, x, y, cell * 0.6);
        glow.addColorStop(0, 'rgba(255,158,109,' + (0.35 + 0.1 * Math.sin(t * 3)) + ')');
        glow.addColorStop(1, 'rgba(255,158,109,0)');
        ctx.fillStyle = glow;
        ctx.beginPath(); ctx.arc(x, y, cell * 0.6, 0, Math.PI * 2); ctx.fill();
        ctx.strokeStyle = C.gold;
        ctx.lineWidth = Math.max(1.5, cell * 0.07);
        ctx.beginPath(); ctx.arc(x, y, cell * 0.34, 0, Math.PI * 2); ctx.stroke();
        if (cp.pulse > 0) {
          ctx.globalAlpha = cp.pulse;
          ctx.lineWidth = 2;
          ctx.beginPath(); ctx.arc(x, y, cell * (0.34 + (1 - cp.pulse) * 0.6), 0, Math.PI * 2); ctx.stroke();
          ctx.globalAlpha = 1;
        }
      } else {
        ctx.strokeStyle = 'rgba(201,167,255,' + (0.45 + 0.2 * Math.sin(t * 2.2)) + ')';
        ctx.lineWidth = Math.max(1.2, cell * 0.05);
        ctx.setLineDash([cell * 0.1, cell * 0.07]);
        ctx.beginPath(); ctx.arc(x, y, cell * 0.34, 0, Math.PI * 2); ctx.stroke();
        ctx.setLineDash([]);
      }
      ctx.translate(x, y);
      ctx.rotate(t * 0.6);
      ctx.fillStyle = cp.reached ? C.gold : 'rgba(201,167,255,0.75)';
      starPath(cell * 0.14);
      ctx.fill();
      ctx.restore();
    });
  }

  function drawHazardTracks() {
    var M = G.M;
    if (!M.hazards.length) return;
    ctx.save();
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.strokeStyle = 'rgba(201,167,255,0.22)';
    ctx.lineWidth = Math.max(2, L.cell * 0.08);
    ctx.setLineDash([2, L.cell * 0.2]);
    M.hazards.forEach(function (hz) {
      ctx.beginPath();
      hz.rooms.forEach(function (r, i) {
        var p = roomXY(M, r);
        if (i) ctx.lineTo(cx(p.x), cy(p.y)); else ctx.moveTo(cx(p.x), cy(p.y));
      });
      ctx.stroke();
    });
    ctx.restore();
  }

  function gateCenter(g) {
    var a = roomXY(G.M, g.a), b = roomXY(G.M, g.b);
    return { x: (cx(a.x) + cx(b.x)) / 2, y: (cy(a.y) + cy(b.y)) / 2 };
  }

  function drawGates(t) {
    var cell = L.cell;
    G.M.gates.forEach(function (g) {
      if (g.open && g.openT >= 1) {
        // faint glints where the gate folded into the walls
        var gc = gateCenter(g);
        ctx.save();
        ctx.fillStyle = hexToRgba(g.color, 0.45);
        var h = cell / 2;
        if (g.vertical) {
          ctx.beginPath(); ctx.arc(gc.x, gc.y - h, L.wall * 0.7, 0, Math.PI * 2); ctx.arc(gc.x, gc.y + h, L.wall * 0.7, 0, Math.PI * 2); ctx.fill();
        } else {
          ctx.beginPath(); ctx.arc(gc.x - h, gc.y, L.wall * 0.7, 0, Math.PI * 2); ctx.arc(gc.x + h, gc.y, L.wall * 0.7, 0, Math.PI * 2); ctx.fill();
        }
        ctx.restore();
        return;
      }
      var c = gateCenter(g);
      var jig = g.rattle > 0 ? Math.sin(g.rattle * 70) * cell * 0.06 * (g.rattle / 0.45) : 0;
      var half = cell / 2;
      var remain = half * (1 - easeInOut(g.openT || 0));
      var ready = !g.open && G.keysHeld > 0;
      ctx.save();
      ctx.translate(c.x + (g.vertical ? jig : 0), c.y + (g.vertical ? 0 : jig));
      if (!g.vertical) ctx.rotate(Math.PI / 2);
      // bar halves (they slide apart into the walls while opening)
      ctx.lineCap = 'round';
      ctx.shadowColor = g.color;
      ctx.shadowBlur = ready ? 14 + 6 * Math.sin(t * 5) : 8;
      ctx.strokeStyle = g.color;
      ctx.lineWidth = L.wall * 1.35;
      ctx.globalAlpha = 1 - (g.openT || 0) * 0.5;
      ctx.beginPath();
      ctx.moveTo(0, -half); ctx.lineTo(0, -half + remain);
      ctx.moveTo(0, half); ctx.lineTo(0, half - remain);
      ctx.stroke();
      ctx.shadowBlur = 0;
      // lattice ticks
      if (!g.open) {
        ctx.strokeStyle = 'rgba(255,246,239,0.55)';
        ctx.lineWidth = Math.max(1, L.wall * 0.3);
        ctx.beginPath();
        for (var i = -1; i <= 1; i += 2) {
          ctx.moveTo(-L.wall * 0.9, i * half * 0.55); ctx.lineTo(L.wall * 0.9, i * half * 0.55);
        }
        ctx.stroke();
      }
      ctx.restore();
      // lock badge: pops up and fades as the gate opens
      var o = g.openT || 0;
      drawGlossyBadge(c.x + (g.vertical ? jig : 0), c.y - o * cell * 0.5 + (g.vertical ? 0 : jig), cell * 0.2 * (1 + o * 0.6), g.color, '🔒', { alpha: 1 - o, halo: ready ? 2.2 : 0 });
    });
  }

  function drawKeys(t) {
    var cell = L.cell;
    G.M.keys.forEach(function (k) {
      if (k.taken) return;
      var p = roomXY(G.M, k.room);
      var bob = Math.sin(t * 3 + k.phase) * cell * 0.06;
      var pulse = 1 + 0.06 * Math.sin(t * 4 + k.phase);
      drawGlossyBadge(cx(p.x), cy(p.y) + bob, cell * 0.26 * pulse, k.color, '🔑', { halo: 2.4, rot: Math.sin(t * 2 + k.phase) * 0.15 });
      // tiny orbiting glint
      ctx.save();
      ctx.translate(cx(p.x) + Math.cos(t * 2.4 + k.phase) * cell * 0.36, cy(p.y) + bob + Math.sin(t * 2.4 + k.phase) * cell * 0.36);
      ctx.fillStyle = C.cream;
      ctx.globalAlpha = 0.8;
      starPath(Math.max(1.5, cell * 0.06));
      ctx.fill();
      ctx.restore();
    });
  }

  function drawGoal(t) {
    var M = G.M, p = roomXY(M, M.goal), x = cx(p.x), y = cy(p.y), cell = L.cell;
    var pulse = 1 + 0.08 * Math.sin(t * 2.6);
    ctx.save();
    var halo = ctx.createRadialGradient(x, y, cell * 0.1, x, y, cell * 1.05 * pulse);
    halo.addColorStop(0, 'rgba(255,158,109,0.55)');
    halo.addColorStop(0.45, 'rgba(255,93,143,0.22)');
    halo.addColorStop(1, 'rgba(255,93,143,0)');
    ctx.fillStyle = halo;
    ctx.beginPath(); ctx.arc(x, y, cell * 1.05 * pulse, 0, Math.PI * 2); ctx.fill();
    ctx.restore();
    for (var i = 0; i < 3; i++) {
      var a = t * 1.3 + i * Math.PI * 2 / 3;
      ctx.save();
      ctx.translate(x + Math.cos(a) * cell * 0.46, y + Math.sin(a) * cell * 0.46);
      ctx.rotate(a);
      ctx.globalAlpha = 0.6 + 0.4 * Math.sin(t * 3 + i);
      ctx.fillStyle = i === 1 ? C.cream : C.gold;
      starPath(Math.max(1.8, cell * 0.075));
      ctx.fill();
      ctx.restore();
    }
    drawGlossyBadge(x, y, cell * 0.35 * pulse, C.gold, '💖', { ring: 'rgba(255,246,239,0.9)' });
  }

  function drawHazards(t) {
    var cell = L.cell;
    G.M.hazards.forEach(function (hz) {
      var hp = hazardPos(hz);
      var bob = Math.sin(t * 3.2 + hz.phase) * cell * 0.04;
      var x = cx(hp.x), y = cy(hp.y) + bob;
      ctx.save();
      ctx.fillStyle = 'rgba(15,4,25,0.35)';
      ctx.beginPath();
      ctx.ellipse(x, cy(hp.y) + cell * 0.3, cell * 0.24, cell * 0.07, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
      drawGlossyBadge(x, y, cell * 0.29, C.slate, '🌧️', { ring: 'rgba(201,167,255,0.55)', halo: 1.9, haloColor: C.lilac });
    });
  }

  function drawPlayer(t) {
    var cell = L.cell, r = cell * 0.31;
    var bx = 0, by = 0;
    if (G.bump) {
      var bk = Math.sin(Math.PI * G.bump.t / 0.16) * cell * 0.12;
      bx = G.bump.dx * bk; by = G.bump.dy * bk;
    }
    var x = cx(G.rx) + bx, y = cy(G.ry) + by;
    var sx = 1, sy = 1;
    if (G.move && G.move.kind === 'step') {
      var k = Math.min(1, G.move.t / G.move.dur), s = Math.sin(Math.PI * k) * 0.14;
      if (G.move.dx) { sx = 1 + s; sy = 1 - s * 0.7; } else { sy = 1 + s; sx = 1 - s * 0.7; }
    } else {
      var breathe = Math.sin(t * 2.2) * 0.03;
      sx = 1 + breathe; sy = 1 - breathe;
    }
    var scale = 1;
    if (G.warp > 0) scale = 1 - G.warp * 1.4 < 0.3 ? 0.3 : 1 - G.warp * 1.4;
    if (G.phase !== 'play') {
      scale *= 1 + 0.12 * Math.sin(t * 6);
    }
    var alpha = (G.invuln > 0 && G.phase === 'play' && Math.floor(G.invuln * 10) % 2 === 0) ? 0.45 : 1;
    drawGlossyBadge(x, y, r * scale, C.rose, '💞', { sx: sx, sy: sy, halo: 2.3, haloColor: C.rose, alpha: alpha });
  }

  function drawParticles() {
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    G.particles.forEach(function (p) {
      ctx.globalAlpha = Math.max(0, p.life / p.max);
      ctx.fillStyle = p.color;
      if (p.kind === 'star') {
        ctx.save();
        ctx.translate(p.x, p.y);
        ctx.rotate((p.rot || 0) + p.life * 2);
        starPath(p.size * 1.5);
        ctx.fill();
        ctx.restore();
      } else {
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
        ctx.fill();
      }
    });
    G.rings.forEach(function (r) {
      if (r.delay > 0) return;
      var k = r.t / r.dur;
      ctx.globalAlpha = Math.max(0, 1 - k);
      ctx.strokeStyle = r.color;
      ctx.lineWidth = 3 * (1 - k) + 0.5;
      ctx.beginPath();
      ctx.arc(r.x, r.y, r.r * easeOutCubic(k) + 2, 0, Math.PI * 2);
      ctx.stroke();
    });
    ctx.restore();
  }

  function drawFloaters() {
    G.floaters.forEach(function (fl) {
      var k = easeInOut(Math.min(1, fl.t / fl.dur));
      var x = fl.x0 + (fl.x1 - fl.x0) * k;
      var y = fl.y0 + (fl.y1 - fl.y0) * k - Math.sin(Math.PI * k) * 50;
      drawGlossyBadge(x, y, L.cell * 0.26 * (1 + Math.sin(Math.PI * k) * 0.4), fl.color, fl.glyph, { halo: 2 });
    });
  }

  function traySlotXY(i) {
    var n = G.M.keys.length;
    return { x: cssW - 22 - (n - 1 - i) * 30, y: L.trayY };
  }

  function drawTray(t) {
    var M = G.M;
    if (M.hazards.length) {
      for (var i = 0; i < HIT_LEEWAY; i++) {
        var left = Math.max(0, HIT_LEEWAY - G.hits);
        drawGlossyBadge(24 + i * 28, L.trayY, 10, i < left ? C.rose : '#4a3a55', i < left ? '❤' : '', { alpha: i < left ? 1 : 0.5 });
      }
    }
    if (M.keys.length) {
      M.keys.forEach(function (k, idx) {
        var p = traySlotXY(idx);
        var flying = G.floaters.some(function (f) { return f.x1 === p.x && f.y1 === p.y; });
        if (idx < G.gatesOpened) {
          drawGlossyBadge(p.x, p.y, 9, k.color, '✓', { alpha: 0.45 });
        } else if (idx < G.keysTaken && !flying) {
          drawGlossyBadge(p.x, p.y, 11 + Math.sin(t * 4 + idx) * 0.8, k.color, '🔑', { halo: 2 });
        } else {
          ctx.save();
          ctx.strokeStyle = hexToRgba(k.color, 0.45);
          ctx.setLineDash([3, 3]);
          ctx.lineWidth = 1.5;
          ctx.beginPath(); ctx.arc(p.x, p.y, 10, 0, Math.PI * 2); ctx.stroke();
          ctx.restore();
        }
      });
    }
  }

  // ==================================================================
  // HUD / TOAST
  // ==================================================================
  var hudCache = {};
  function setText(id, text) {
    if (hudCache[id] === text) return;
    var el = $(id);
    if (!el) return;
    el.textContent = text;
    hudCache[id] = text;
  }

  function updateHud() {
    if (!G) return;
    setText('escSteps', String(G.steps));
    setText('escTime', Math.floor(G.elapsed) + 's');
    var track = $('escTimerTrack'), fill = $('escTimerFill');
    if (track) track.style.visibility = G.cfg.timer ? 'visible' : 'hidden';
    if (fill && G.cfg.timer) {
      var pct = Math.max(0, G.timeLeft / G.cfg.timer) * 100;
      fill.style.width = pct.toFixed(1) + '%';
      var low = pct < 22;
      if (low !== hudCache.low) { fill.classList.toggle('esc-low', low); hudCache.low = low; }
    }
  }

  function runToast(text) {
    var el = $('escToast');
    if (!el || !text) return;
    clearTimeout(el._toastTimer);
    el.textContent = text;
    el.classList.remove('show'); void el.offsetWidth; el.classList.add('show');
    el._toastTimer = setTimeout(function () { el.classList.remove('show'); }, 2600);
  }

  function hideToast() {
    var el = $('escToast');
    if (!el) return;
    clearTimeout(el._toastTimer);
    el.classList.remove('show');
  }

  // ==================================================================
  // OVERLAYS: intro, levels, result
  // ==================================================================
  function overlay(id, on) {
    var el = $(id);
    if (el) el.classList[on ? 'add' : 'remove']('active');
  }
  function hideAllOverlays() {
    ['escPauseOverlay', 'escResultOverlay', 'escStartOverlay', 'escLevelsOverlay', 'escIntroOverlay'].forEach(function (id) { overlay(id, false); });
  }

  function introLinesFor(level) {
    var s = st();
    if (level === 1 && !s.introSeen) {
      s.introSeen = true;
      global.Storage.save();
      return FIRST_INTRO.slice();
    }
    if (FLAVOR[level] && !flavorShownThisSession[level]) {
      flavorShownThisSession[level] = true;
      return [FLAVOR[level]];
    }
    return null;
  }

  function showIntro(lines, done) {
    introLines = lines;
    introIdx = 0;
    introDone = done;
    renderIntroLine();
    overlay('escIntroOverlay', true);
  }
  function renderIntroLine() {
    var el = $('escIntroLine'), btn = $('escIntroNextBtn');
    if (el) {
      el.textContent = introLines[introIdx] || '';
      el.style.animation = 'none'; void el.offsetWidth; el.style.animation = '';
    }
    if (btn) btn.textContent = introIdx >= introLines.length - 1 ? "Let's go" : 'Next';
  }
  function finishIntro() {
    overlay('escIntroOverlay', false);
    var fn = introDone;
    introDone = null;
    if (fn) fn();
  }
  function introNext() {
    sfx('click');
    if (introIdx < introLines.length - 1) { introIdx++; renderIntroLine(); }
    else finishIntro();
  }

  function releaseHold() {
    if (!G) return;
    G.hold = false;
    G.invuln = Math.max(G.invuln, 0.6);
    var hint = LEVEL_HINTS[G.level];
    if (hint) later(function () { runToast(hint); }, 350);
  }

  // Beginning a level = generate + (optionally) an intro, then play.
  function launch(level) {
    beginLevel(level, true);
    var lines = introLinesFor(level);
    if (lines) showIntro(lines, releaseHold);
    else releaseHold();
  }

  function renderLevelGrid() {
    var grid = $('escLevelGrid');
    if (!grid) return;
    grid.innerHTML = '';
    var s = st();
    var cur = clamp(s.currentLevel || 1, 1, MAX_LEVEL);
    for (var n = 1; n <= MAX_LEVEL; n++) {
      (function (n) {
        var b = document.createElement('button');
        b.type = 'button';
        b.className = 'level-btn' + (n > cur ? ' locked' : '') + (n === cur ? ' current' : '');
        b.textContent = String(n);
        b.setAttribute('aria-label', 'Level ' + n + (n > cur ? ' (locked)' : ''));
        b.onclick = function () {
          if (n > cur) { sfx('invalid'); if (global.Animations) Animations.shake(b); return; }
          sfx('click');
          chooseLevel(n);
        };
        grid.appendChild(b);
      })(n);
    }
    var blurb = $('escLevelsBlurb');
    if (blurb) {
      blurb.textContent = (s.levelsCompleted || 0) >= MAX_LEVEL
        ? "You've found your way through all fifteen. Replay any you like."
        : "Pick any maze you've reached. The next one opens when you finish.";
    }
  }

  function openLevels() {
    renderLevelGrid();
    levelsResume = false;
    if (running && !paused) { paused = true; levelsResume = true; }
    overlay('escLevelsOverlay', true);
    sfx('click');
  }
  function closeLevels() {
    overlay('escLevelsOverlay', false);
    if (levelsResume) paused = false;
    levelsResume = false;
    sfx('back');
  }
  function chooseLevel(n) {
    hideAllOverlays();
    levelsResume = false;
    paused = false;
    launch(n);
  }

  function showResult(sm) {
    if (!G) return;
    G.phase = 'done';
    var card = $('escResultCard');
    if (!card) return;
    var s = st();
    var final = sm.level === MAX_LEVEL;
    var hasNext = sm.level < MAX_LEVEL && sm.level + 1 <= (s.currentLevel || 1);
    var title = final ? (sm.firstClear ? 'All fifteen, found.' : 'Through the last one, again.') : 'Level ' + sm.level + ' cleared';
    card.innerHTML =
      '<div class="esc-result-icon">' + (final ? '💞' : '💖') + '</div>' +
      '<h3>' + title + '</h3>' +
      '<p>' + RESULT_LINES[sm.level] + '</p>' +
      '<div class="esc-result-stats">' +
        '<div class="esc-result-stat"><span class="esc-result-num">' + sm.steps + '</span><span class="esc-result-lbl">steps</span></div>' +
        '<div class="esc-result-stat"><span class="esc-result-num">' + fmtTime(sm.time) + '</span><span class="esc-result-lbl">time</span></div>' +
        '<div class="esc-result-stat"><span class="esc-result-num">+' + sm.lp + '</span><span class="esc-result-lbl">love pts</span></div>' +
      '</div>' +
      (sm.unlockedNext ? '<p class="esc-result-unlock">Level ' + (sm.level + 1) + ' is open now.</p>' : '') +
      (hasNext ? '<button class="btn btn-primary" id="escNextBtn" type="button">Next Level</button>' : '') +
      '<button class="btn ' + (hasNext ? 'btn-ghost' : 'btn-primary') + '" id="escReplayBtn" type="button">Play Again</button>' +
      '<button class="btn btn-ghost" id="escResultLevelsBtn" type="button">Choose a Level</button>' +
      '<button class="btn btn-ghost" id="escBackBtn" type="button">Back to Sweet Games</button>';
    overlay('escResultOverlay', true);
    if (window.NadiaLove) window.NadiaLove.moment(final && sm.firstClear ? 'chapterComplete' : 'levelComplete', { stars: 3, level: sm.level, levels: MAX_LEVEL, firstClear: sm.firstClear });
    var next = $('escNextBtn');
    if (next) next.onclick = function () { sfx('click'); overlay('escResultOverlay', false); launch(sm.level + 1); };
    $('escReplayBtn').onclick = function () { sfx('click'); overlay('escResultOverlay', false); launch(sm.level); };
    $('escResultLevelsBtn').onclick = function () { openLevels(); };
    $('escBackBtn').onclick = function () {
      overlay('escResultOverlay', false);
      running = false; paused = false;
      if (rafId) { cancelAnimationFrame(rafId); rafId = null; }
      clearTimers();
      global.HSBus.emit('nav', 'minigames-select');
    };
  }

  // ==================================================================
  // LOOP / LIFECYCLE
  // ==================================================================
  function loop(t) {
    if (!running) return;
    if (!screenActive()) { running = false; paused = false; rafId = null; clearTimers(); return; }
    var dt = lastT ? Math.min(0.05, (t - lastT) / 1000) : 0.016;
    lastT = t;
    if (!paused) update(dt);
    draw();
    rafId = requestAnimationFrame(loop);
  }

  // Starts (or restarts) a level. `hold` keeps gameplay frozen (maze still
  // animating underneath) while a start or intro overlay is showing.
  function beginLevel(level, hold) {
    if (rafId) { cancelAnimationFrame(rafId); rafId = null; }
    clearTimers();
    level = clamp(level | 0 || 1, 1, MAX_LEVEL);
    resizeCanvas();
    var M = generateLevel(level, isPortrait());
    G = newGameState(level, M);
    G.hold = !!hold;
    hudCache = {};
    hideToast();
    layout();
    setText('escLevelLabel', 'Level ' + level);
    if (global.Animations) Animations.pulse($('escLevelLabel'));
    updateHud();
    running = true;
    paused = false;
    lastT = 0;
    rafId = requestAnimationFrame(loop);
  }

  function pauseGame() {
    if (!running || !G || G.phase !== 'play') return;
    paused = true;
    overlay('escPauseOverlay', true);
  }
  function resumeGame() { paused = false; overlay('escPauseOverlay', false); }
  function restartGame() {
    overlay('escPauseOverlay', false);
    beginLevel(G ? G.level : (st().currentLevel || 1), false);
  }
  function quitGame() {
    running = false; paused = false;
    if (rafId) cancelAnimationFrame(rafId);
    rafId = null;
    clearTimers();
    hideAllOverlays();
    hideToast();
    sfx('back');
    global.HSBus.emit('nav', 'minigames-select');
  }

  function bindButtons() {
    if (buttonsBound) return;
    if (!$('escExitBtn')) return;
    buttonsBound = true;
    function on(id, fn) { var el = $(id); if (el) el.onclick = fn; }
    on('escExitBtn', quitGame);
    on('escPauseBtn', pauseGame);
    on('escResumeBtn', resumeGame);
    on('escRestartBtn', restartGame);
    on('escQuitBtn', quitGame);
    on('escLevelsBtn', openLevels);
    on('escPauseLevelsBtn', openLevels);
    on('escStartLevelsBtn', openLevels);
    on('escLevelsCloseBtn', closeLevels);
    on('escIntroNextBtn', introNext);
    on('escIntroSkip', function () { sfx('back'); finishIntro(); });
    on('escStartBtn', function () {
      sfx('click');
      overlay('escStartOverlay', false);
      if (!G) { launch(st().currentLevel || 1); return; }
      var lines = introLinesFor(G.level);
      if (lines) showIntro(lines, releaseHold);
      else releaseHold();
    });
  }

  function refreshStartOverlay() {
    var s = st();
    var btn = $('escStartBtn');
    if (btn) btn.textContent = (s.levelsCompleted || 0) === 0 && (s.currentLevel || 1) === 1 ? 'Start' : 'Start Level ' + (s.currentLevel || 1);
  }

  var EscapeMaze = {
    init: function () {
      if (!ensureCanvas()) return;
      bindButtons();
    },
    start: function () {
      if (rafId) { cancelAnimationFrame(rafId); rafId = null; }
      if (!ensureCanvas()) return;
      bindButtons();
      clearTimers();
      running = false;
      paused = false;
      levelsResume = false;
      hideAllOverlays();
      hideToast();
      resizeCanvas();
      var s = st();
      s.currentLevel = clamp(s.currentLevel || 1, 1, MAX_LEVEL);
      // A live preview of the maze you're about to play sits under the
      // start card (gameplay held until Start is pressed).
      beginLevel(s.currentLevel, true);
      refreshStartOverlay();
      overlay('escStartOverlay', true);
    },
    debugState: function () {
      if (!G) return null;
      var M = G.M;
      return {
        running: running, paused: paused, hold: G.hold, phase: G.phase, rafActive: !!rafId, frames: frames,
        level: G.level, cols: M.cols, rows: M.rows,
        player: { x: G.px, y: G.py, rx: G.rx, ry: G.ry, moving: !!G.move },
        start: roomXY(M, M.start), goal: roomXY(M, M.goal),
        keysHeld: G.keysHeld, keysTaken: G.keysTaken, gatesOpened: G.gatesOpened,
        keys: M.keys.map(function (k) { return { room: roomXY(M, k.room), taken: k.taken }; }),
        gates: M.gates.map(function (g) { return { a: roomXY(M, g.a), b: roomXY(M, g.b), open: g.open }; }),
        hazards: M.hazards.map(function (h) { return hazardPos(h); }),
        checkpoints: M.checkpoints.map(function (c) { return { room: roomXY(M, c.room), reached: c.reached }; }),
        checkpoint: roomXY(M, G.checkpoint), hits: G.hits, invuln: G.invuln,
        steps: G.steps, elapsed: G.elapsed, timeLeft: G.timeLeft, timeLimit: G.cfg.timer,
        loopsAdded: M.loopsAdded || 0, solutionLength: M.solution ? M.solution.length : 0,
        saved: (function () { var s = st(); return { currentLevel: s.currentLevel, levelsCompleted: s.levelsCompleted, messagesSeen: s.messagesSeen, timesPlayed: s.timesPlayed }; })()
      };
    },
    __debugJumpToLevel: function (n) {
      if (!ensureCanvas()) return false;
      bindButtons();
      hideAllOverlays();
      beginLevel(n, false);
      return true;
    },
    __debugForceWin: function () {
      if (!G || G.phase !== 'play') return false;
      var g = roomXY(G.M, G.M.goal);
      G.hold = false; G.move = null;
      G.px = G.rx = g.x; G.py = G.ry = g.y;
      onArrive();
      return true;
    },
    __debugMove: function (dir) { return tryMove(dir, false); },
    // Direction list that solves the current level from the player's
    // current state (keys held / gates opened), or null.
    __debugSolvePath: function () {
      if (!G) return null;
      var M = G.M, taken = 0, opened = 0;
      M.keys.forEach(function (k) { if (k.taken) taken |= (1 << k.idx); });
      M.gates.forEach(function (g) { if (g.open) opened |= (1 << g.idx); });
      return solve(M, G.py * M.cols + G.px, taken, opened);
    },
    __debugForceHazardHit: function () { if (!G || G.phase !== 'play') return false; G.invuln = 0; onHazardHit(); return true; },
    __debugSetTimeLeft: function (s) { if (G) G.timeLeft = s; },
    // Generates `trials` mazes per level (both orientations) and checks each
    // is solvable, that pure levels are perfect spanning trees, and that the
    // requested keys/gates/hazards/checkpoints were all placed.
    __debugValidate: function (trials) {
      trials = trials || 50;
      var out = { trials: 0, failures: 0, notes: [] };
      for (var lv = 1; lv <= MAX_LEVEL; lv++) {
        var cfg = LEVELS[lv];
        for (var i = 0; i < trials; i++) {
          var M = generateLevel(lv, i % 2 === 0);
          out.trials++;
          var ok = verifyMaze(M);
          if (ok && !cfg.loops) {
            var open = 0;
            for (var ti = 0; ti < M.tiles.length; ti++) {
              var tx = ti % M.tw, ty = (ti / M.tw) | 0;
              if (M.tiles[ti] && ((tx % 2) !== (ty % 2))) open++;
            }
            if (open !== M.cols * M.rows - 1) { ok = false; out.notes.push('L' + lv + ' not a spanning tree'); }
          }
          if (ok && (M.gates.length !== cfg.gates || M.hazards.length !== cfg.hazards || M.checkpoints.length !== cfg.checkpoints)) {
            out.notes.push('L' + lv + ' feature shortfall g' + M.gates.length + ' h' + M.hazards.length + ' c' + M.checkpoints.length);
          }
          if (ok && cfg.falsePaths && !(M.loopsAdded >= 1)) out.notes.push('L' + lv + ' no false path');
          if (!ok) out.failures++;
        }
      }
      return out;
    }
  };

  global.EscapeMaze = EscapeMaze;
})(window);
