/* ==========================================================================
   Heartstride - match3.js
   Love Match: the full match-3 engine. Canvas rendered, touch and mouse
   friendly, data-driven from levels.js. Illustrated piece art is drawn
   procedurally (no image assets) so it scales crisply at any size.
   ========================================================================== */

(function (global) {
  'use strict';

  var canvas, ctx, wrap;
  var DPR = Math.min(window.devicePixelRatio || 1, 2.5);
  var cellSize = 40, originX = 0, originY = 0, boardPxSize = 0;
  var rafId = null;
  var idCounter = 1;

  var S = null; // active session
  var inputLocked = true;
  var pointer = { down: false, startRow: -1, startCol: -1, startX: 0, startY: 0, dragging: false };

  // ------------------------------------------------------------------
  // Floating "+score" popups - the classic match-3 payoff readout that was
  // completely missing before (score only ever changed via the number in
  // the top bar). Purely a canvas-drawn particle list, cleaned up on its
  // own, so it doesn't need any extra DOM/state plumbing.
  // ------------------------------------------------------------------
  var floatTexts = [];
  function spawnFloatText(x, y, text, opts) {
    opts = opts || {};
    floatTexts.push({
      x: x, y: y, text: text, color: opts.color || '#ffe6a3',
      size: opts.size || 20, life: 1.05, maxLife: 1.05, vy: opts.vy || -38,
      pop: 1
    });
  }
  function updateFloatTexts(dt) {
    for (var i = floatTexts.length - 1; i >= 0; i--) {
      var f = floatTexts[i];
      f.life -= dt;
      f.y += f.vy * dt;
      f.vy *= 0.94;
      f.pop += (1 - f.pop) * Math.min(1, dt * 14); // quick pop-in toward scale 1
      if (f.life <= 0) floatTexts.splice(i, 1);
    }
  }
  var cachedDisplayFont = null;
  function drawFloatTexts(c) {
    if (floatTexts.length && cachedDisplayFont === null) {
      cachedDisplayFont = getComputedStyle(document.documentElement).getPropertyValue('--font-display').trim() || 'sans-serif';
    }
    for (var i = 0; i < floatTexts.length; i++) {
      var f = floatTexts[i];
      var a = Math.max(0, Math.min(1, f.life / (f.maxLife * 0.4)));
      c.save();
      c.translate(f.x, f.y);
      c.scale(0.6 + 0.4 * f.pop, 0.6 + 0.4 * f.pop);
      c.globalAlpha = a;
      c.font = '800 ' + f.size + 'px ' + (cachedDisplayFont || 'sans-serif');
      c.textAlign = 'center';
      c.lineJoin = 'round';
      c.lineWidth = 4;
      c.strokeStyle = 'rgba(40,10,30,.85)';
      c.strokeText(f.text, 0, 0);
      c.fillStyle = f.color;
      c.fillText(f.text, 0, 0);
      c.restore();
    }
  }

  // A brief scale "punch" on the board itself for bigger matches/combos -
  // success should feel physically satisfying, distinct from the small
  // shake already used to signal an invalid swap.
  function punchBoard(strength) {
    if (!canvas) return;
    canvas.classList.remove('punch');
    void canvas.offsetWidth;
    canvas.style.setProperty('--m3-punch-scale', String(1 + Math.min(0.07, 0.018 * strength)));
    canvas.classList.add('punch');
  }

  // -----------------------------------------------------------------
  // Colors / drawing helpers for each illustrated piece type
  // -----------------------------------------------------------------
  function withAlpha(hex, a) {
    var c = hex.replace('#', '');
    var num = parseInt(c, 16);
    return 'rgba(' + (num >> 16) + ',' + ((num >> 8) & 255) + ',' + (num & 255) + ',' + a + ')';
  }

  function heartPath(c, cx, cy, r) {
    c.beginPath();
    c.moveTo(cx, cy + r * 0.32);
    c.bezierCurveTo(cx - r * 1.1, cy - r * 0.55, cx - r * 0.45, cy - r * 1.25, cx, cy - r * 0.42);
    c.bezierCurveTo(cx + r * 0.45, cy - r * 1.25, cx + r * 1.1, cy - r * 0.55, cx, cy + r * 0.32);
    c.closePath();
  }

  function drawHeart(c, cx, cy, r, color) {
    heartPath(c, cx, cy, r);
    var g = c.createLinearGradient(cx, cy - r, cx, cy + r);
    g.addColorStop(0, withAlpha('#ffffff', 0.35));
    g.addColorStop(0.35, color);
    g.addColorStop(1, color);
    c.fillStyle = g;
    c.fill();
    c.lineWidth = r * 0.06;
    c.strokeStyle = withAlpha('#ffffff', 0.4);
    c.stroke();
  }

  function drawStar(c, cx, cy, r, color) {
    c.beginPath();
    for (var i = 0; i < 10; i++) {
      var ang = (Math.PI / 5) * i - Math.PI / 2;
      var rad = i % 2 === 0 ? r : r * 0.42;
      var x = cx + Math.cos(ang) * rad, y = cy + Math.sin(ang) * rad;
      if (i === 0) c.moveTo(x, y); else c.lineTo(x, y);
    }
    c.closePath();
    var g = c.createRadialGradient(cx, cy - r * 0.3, r * 0.1, cx, cy, r);
    g.addColorStop(0, '#fff6d8');
    g.addColorStop(1, color);
    c.fillStyle = g;
    c.fill();
  }

  function drawDiamond(c, cx, cy, r, color) {
    c.save();
    c.translate(cx, cy);
    c.beginPath();
    c.moveTo(0, -r); c.lineTo(r * 0.78, -r * 0.15); c.lineTo(0, r); c.lineTo(-r * 0.78, -r * 0.15);
    c.closePath();
    var g = c.createLinearGradient(0, -r, 0, r);
    g.addColorStop(0, '#eafcff'); g.addColorStop(0.5, color); g.addColorStop(1, withAlpha(color, 0.8));
    c.fillStyle = g; c.fill();
    c.beginPath(); c.moveTo(0, -r); c.lineTo(0, r); c.moveTo(-r * 0.78, -r * 0.15); c.lineTo(r * 0.78, -r * 0.15);
    c.strokeStyle = withAlpha('#ffffff', 0.5); c.lineWidth = r * 0.05; c.stroke();
    c.restore();
  }

  function drawRose(c, cx, cy, r, color) {
    var petals = 6;
    for (var i = 0; i < petals; i++) {
      var ang = (Math.PI * 2 / petals) * i;
      var px = cx + Math.cos(ang) * r * 0.42, py = cy + Math.sin(ang) * r * 0.42;
      c.beginPath();
      c.ellipse(px, py, r * 0.42, r * 0.3, ang, 0, Math.PI * 2);
      c.fillStyle = withAlpha(color, 0.88);
      c.fill();
    }
    c.beginPath(); c.arc(cx, cy, r * 0.32, 0, Math.PI * 2);
    c.fillStyle = '#fff3e6'; c.fill();
    c.beginPath(); c.arc(cx, cy, r * 0.18, 0, Math.PI * 2);
    c.fillStyle = color; c.fill();
  }

  function drawKiss(c, cx, cy, r, color) {
    c.save();
    c.translate(cx, cy);
    [1, -1].forEach(function (side) {
      c.beginPath();
      c.moveTo(0, 0);
      c.bezierCurveTo(side * r * 0.15, -r * 0.55, side * r * 0.95, -r * 0.5, side * r * 1.0, -r * 0.05);
      c.bezierCurveTo(side * r * 0.95, r * 0.35, side * r * 0.25, r * 0.25, 0, 0);
      c.closePath();
      var g = c.createLinearGradient(0, -r * 0.5, 0, r * 0.3);
      g.addColorStop(0, withAlpha('#ffffff', 0.3));
      g.addColorStop(1, color);
      c.fillStyle = g;
      c.fill();
    });
    c.beginPath(); c.moveTo(-r * 0.05, 0); c.lineTo(r * 0.05, 0);
    c.strokeStyle = withAlpha('#7a1f3c', 0.5); c.lineWidth = r * 0.06; c.stroke();
    c.restore();
  }

  function drawGem(c, cx, cy, r, color) {
    c.save();
    c.translate(cx, cy);
    c.beginPath();
    for (var i = 0; i < 6; i++) {
      var ang = Math.PI / 3 * i - Math.PI / 6;
      var x = Math.cos(ang) * r, y = Math.sin(ang) * r;
      if (i === 0) c.moveTo(x, y); else c.lineTo(x, y);
    }
    c.closePath();
    var g = c.createLinearGradient(-r, -r, r, r);
    g.addColorStop(0, '#f3e9ff'); g.addColorStop(0.5, color); g.addColorStop(1, withAlpha(color, 0.8));
    c.fillStyle = g; c.fill();
    c.strokeStyle = withAlpha('#ffffff', 0.45); c.lineWidth = r * 0.05; c.stroke();
    c.restore();
  }

  var PIECE_DRAW = { heart: drawHeart, star: drawStar, diamond: drawDiamond, rose: drawRose, kiss: drawKiss, gem: drawGem };

  function drawRocket(c, cx, cy, r, color, orientation, t) {
    c.save();
    if (orientation === 'v') c.rotate(Math.PI / 2);
    var glow = 0.55 + Math.sin(t / 140) * 0.25;
    c.shadowColor = withAlpha(color, glow);
    c.shadowBlur = r * 0.9;
    drawHeart(c, 0, 0, r * 0.86, color);
    c.shadowBlur = 0;
    c.fillStyle = withAlpha('#ffe9a8', 0.9);
    c.beginPath(); c.moveTo(-r * 1.25, 0); c.lineTo(-r * 0.7, -r * 0.28); c.lineTo(-r * 0.7, r * 0.28); c.closePath(); c.fill();
    c.beginPath(); c.moveTo(r * 1.25, 0); c.lineTo(r * 0.7, -r * 0.28); c.lineTo(r * 0.7, r * 0.28); c.closePath(); c.fill();
    c.restore();
  }

  function drawBomb(c, cx, cy, r, color, t) {
    var pulse = 1 + Math.sin(t / 160) * 0.06;
    c.save();
    c.translate(cx, cy);
    c.shadowColor = withAlpha('#ffffff', 0.7);
    c.shadowBlur = r * (0.6 + Math.sin(t / 160) * 0.3);
    drawHeart(c, 0, 0, r * 0.92 * pulse, color);
    c.shadowBlur = 0;
    for (var i = 0; i < 6; i++) {
      var ang = (Math.PI * 2 / 6) * i + t / 600;
      var rad = r * 1.05;
      c.beginPath();
      c.arc(Math.cos(ang) * rad, Math.sin(ang) * rad, r * 0.08, 0, Math.PI * 2);
      c.fillStyle = withAlpha('#ff9e6d', 0.85);
      c.fill();
    }
    c.restore();
  }

  function drawRainbow(c, cx, cy, r, t) {
    var colors = ['#ff5d8f', '#ffb347', '#ff9e6d', '#8fd18a', '#7fd4ff', '#c9a7ff'];
    c.save();
    c.translate(cx, cy);
    c.rotate(t / 900);
    for (var i = 0; i < colors.length; i++) {
      c.save();
      c.rotate((Math.PI * 2 / colors.length) * i);
      heartPath(c, 0, 0, r * 0.5);
      c.fillStyle = withAlpha(colors[i], 0.85);
      c.fill();
      c.restore();
    }
    c.restore();
    c.save();
    c.translate(cx, cy);
    drawHeart(c, 0, 0, r * 0.5, '#ffffff');
    c.restore();
  }

  function drawObstacleOverlay(c, cell, cx, cy, r) {
    if (cell.frozen > 0) {
      c.save();
      c.beginPath(); c.arc(cx, cy, r * 1.05, 0, Math.PI * 2); c.clip();
      c.fillStyle = 'rgba(170,225,255,0.55)';
      c.fillRect(cx - r * 1.1, cy - r * 1.1, r * 2.2, r * 2.2);
      c.strokeStyle = 'rgba(255,255,255,0.8)'; c.lineWidth = 1.4;
      c.beginPath();
      c.moveTo(cx - r * 0.6, cy - r * 0.5); c.lineTo(cx + r * 0.3, cy - r * 0.1);
      c.moveTo(cx - r * 0.2, cy + r * 0.6); c.lineTo(cx + r * 0.5, cy + r * 0.1);
      c.stroke();
      c.restore();
    }
    if (cell.lock > 0) {
      c.save();
      c.globalAlpha = 0.92;
      c.fillStyle = '#3a2a20';
      var w = r * 0.9, h = r * 0.62;
      roundRect(c, cx - w / 2, cy - h / 2 + r * 0.15, w, h, r * 0.14);
      c.fill();
      c.strokeStyle = '#ff9e6d'; c.lineWidth = r * 0.14; c.lineCap = 'round';
      c.beginPath(); c.arc(cx, cy - r * 0.15, r * 0.32, Math.PI, 0); c.stroke();
      c.fillStyle = '#ff9e6d';
      c.beginPath(); c.arc(cx, cy + r * 0.12, r * 0.09, 0, Math.PI * 2); c.fill();
      c.restore();
    }
  }

  function roundRect(c, x, y, w, h, r) {
    c.beginPath();
    c.moveTo(x + r, y);
    c.arcTo(x + w, y, x + w, y + h, r);
    c.arcTo(x + w, y + h, x, y + h, r);
    c.arcTo(x, y + h, x, y, r);
    c.arcTo(x, y, x + w, y, r);
    c.closePath();
  }

  // -----------------------------------------------------------------
  // Session / board setup
  // -----------------------------------------------------------------
  function wait(ms) { return new Promise(function (res) { setTimeout(res, ms); }); }

  function randType(count) {
    var types = global.Levels.PIECE_TYPES.slice(0, count);
    return types[Math.floor(Math.random() * types.length)].id;
  }

  function colorFor(type) {
    var t = global.Levels.PIECE_TYPES.find(function (p) { return p.id === type; });
    return t ? t.color : '#ffffff';
  }

  function makePiece(row, col, type, opts) {
    opts = opts || {};
    return {
      id: idCounter++, row: row, col: col, type: type, special: opts.special || null,
      lock: opts.lock || 0, frozen: opts.frozen || 0,
      x: colToX(col), y: opts.fromAbove ? originY - cellSize * (2 + Math.random() * 3) : rowToY(row),
      scale: 1, alpha: 1, dying: false, spawnT: performance.now()
    };
  }

  function colToX(col) { return originX + col * cellSize + cellSize / 2; }
  function rowToY(row) { return originY + row * cellSize + cellSize / 2; }

  function inBounds(r, c) { return r >= 0 && r < S.rows && c >= 0 && c < S.cols; }

  function cellAt(r, c) { return inBounds(r, c) ? S.grid[r][c] : undefined; } // undefined = blocker, null = empty

  function wouldMatch(grid, r, c, type) {
    // horizontal
    var count = 1;
    for (var i = c - 1; i >= 0 && grid[r][i] && grid[r][i].type === type; i--) count++;
    for (i = c + 1; i < grid[r].length && grid[r][i] && grid[r][i].type === type; i++) count++;
    if (count >= 3) return true;
    count = 1;
    for (i = r - 1; i >= 0 && grid[i][c] && grid[i][c].type === type; i--) count++;
    for (i = r + 1; i < grid.length && grid[i][c] && grid[i][c].type === type; i++) count++;
    return count >= 3;
  }

  function buildBoard(level) {
    var rows = level.rows, cols = level.cols;
    var grid = [];
    var blockerSet = {};
    var blockerCount = level.obstacles.blockers || 0;
    while (Object.keys(blockerSet).length < blockerCount) {
      var br = Math.floor(Math.random() * rows), bc = Math.floor(Math.random() * cols);
      blockerSet[br + '_' + bc] = true;
    }
    for (var r = 0; r < rows; r++) {
      grid.push([]);
      for (var c = 0; c < cols; c++) {
        if (blockerSet[r + '_' + c]) { grid[r].push(undefined); continue; }
        var type;
        var tries = 0;
        do { type = randType(level.pieceTypeCount); tries++; } while (wouldMatch(grid, r, c, type) && tries < 30);
        grid[r].push(makePiece(r, c, type));
      }
    }
    // place lock/frozen obstacles on random playable cells
    placeObstacle(grid, rows, cols, level.obstacles.locks, 'lock');
    placeObstacle(grid, rows, cols, level.obstacles.frozen, 'frozen');
    return grid;
  }

  function placeObstacle(grid, rows, cols, count, key) {
    if (!count) return;
    var placed = 0, guard = 0;
    while (placed < count && guard < 400) {
      guard++;
      var r = Math.floor(Math.random() * rows), c = Math.floor(Math.random() * cols);
      var cell = grid[r][c];
      if (cell && cell.lock === 0 && cell.frozen === 0) {
        cell[key] = key === 'frozen' ? 1 : 1;
        placed++;
      }
    }
  }

  function hasPossibleMove(grid, rows, cols) {
    for (var r = 0; r < rows; r++) {
      for (var c = 0; c < cols; c++) {
        if (!grid[r][c]) continue;
        var dirs = [[0, 1], [1, 0]];
        for (var d = 0; d < dirs.length; d++) {
          var nr = r + dirs[d][0], nc = c + dirs[d][1];
          if (nr >= rows || nc >= cols || !grid[nr] || !grid[nr][nc]) continue;
          swapCells(grid, r, c, nr, nc);
          var ok = wouldMatch(grid, r, c, grid[r][c].type) || wouldMatch(grid, nr, nc, grid[nr][nc].type);
          swapCells(grid, r, c, nr, nc);
          if (ok) return true;
        }
      }
    }
    return false;
  }

  function swapCells(grid, r1, c1, r2, c2) {
    var a = grid[r1][c1], b = grid[r2][c2];
    grid[r1][c1] = b; grid[r2][c2] = a;
    if (a) { a.row = r2; a.col = c2; }
    if (b) { b.row = r1; b.col = c1; }
  }

  function reshuffleIfStuck() {
    if (hasPossibleMove(S.grid, S.rows, S.cols)) return;
    var pieces = [];
    for (var r = 0; r < S.rows; r++) for (var c = 0; c < S.cols; c++) if (S.grid[r][c]) pieces.push(S.grid[r][c]);
    for (var i = pieces.length - 1; i > 0; i--) {
      var j = Math.floor(Math.random() * (i + 1));
      var tt = pieces[i].type; pieces[i].type = pieces[j].type; pieces[j].type = tt;
    }
    Animations.toast(document.getElementById('m3MessageToast'), 'No more moves. Shuffling the board for us.');
  }

  // -----------------------------------------------------------------
  // Match detection & resolution
  // -----------------------------------------------------------------
  function findMatchGroups() {
    var groups = [];
    var visitedH = [], visitedV = [];
    // horizontal runs
    for (var r = 0; r < S.rows; r++) {
      var run = [];
      for (var c = 0; c <= S.cols; c++) {
        var cell = c < S.cols ? S.grid[r][c] : null;
        if (cell && run.length && S.grid[r][run[run.length - 1]].type === cell.type) {
          run.push(c);
        } else {
          if (run.length >= 3) groups.push({ dir: 'h', row: r, cols: run.slice(), type: S.grid[r][run[0]].type });
          run = cell ? [c] : [];
        }
      }
    }
    // vertical runs
    for (var c2 = 0; c2 < S.cols; c2++) {
      var runV = [];
      for (var r2 = 0; r2 <= S.rows; r2++) {
        var cellV = r2 < S.rows ? S.grid[r2][c2] : null;
        if (cellV && runV.length && S.grid[runV[runV.length - 1]][c2].type === cellV.type) {
          runV.push(r2);
        } else {
          if (runV.length >= 3) groups.push({ dir: 'v', col: c2, rows: runV.slice(), type: S.grid[runV[0]][c2].type });
          runV = cellV ? [r2] : [];
        }
      }
    }
    return groups;
  }

  function groupCellSet(g) {
    var set = {};
    if (g.dir === 'h') g.cols.forEach(function (c) { set[g.row + '_' + c] = true; });
    else g.rows.forEach(function (r) { set[r + '_' + g.col] = true; });
    return set;
  }

  function mergeGroupsByType() {
    var groups = findMatchGroups();
    if (!groups.length) return null;

    // merge overlapping same-type groups into shapes (for L/T detection) and compute size
    var cellMap = {}; // key -> {r,c,type}
    groups.forEach(function (g) {
      var set = groupCellSet(g);
      Object.keys(set).forEach(function (k) {
        cellMap[k] = cellMap[k] || { count: 0, groups: [] };
        cellMap[k].count++;
        cellMap[k].groups.push(g);
      });
    });

    var allCells = {};
    groups.forEach(function (g) {
      var set = groupCellSet(g);
      Object.keys(set).forEach(function (k) { allCells[k] = g.type; });
    });

    return { groups: groups, allCells: allCells, cellMap: cellMap };
  }

  function pickSpecialForGroup(g, swapCell) {
    var size = g.dir === 'h' ? g.cols.length : g.rows.length;
    if (size >= 5) return { special: 'rainbow' };
    if (size === 4) return { special: g.dir === 'h' ? 'rocket_h' : 'rocket_v' };
    return null;
  }

  function resolveWave(swapCell) {
    var res = mergeGroupsByType();
    if (!res) return { cleared: 0 };

    var clearedCells = {}; // key -> true
    var newSpecials = []; // {row,col,type,special}
    var scoreGain = 0;
    var comboGroups = res.groups.length;

    // detect L/T shapes: cells that belong to 2+ groups of same type = intersection -> bomb
    var intersectionKeys = Object.keys(res.cellMap).filter(function (k) { return res.cellMap[k].count >= 2; });

    res.groups.forEach(function (g) {
      var set = groupCellSet(g);
      var special = pickSpecialForGroup(g);
      var anchor = swapCell && set[swapCell.row + '_' + swapCell.col] ? swapCell : null;
      if (!anchor) {
        var keys = Object.keys(set);
        var mid = keys[Math.floor(keys.length / 2)].split('_');
        anchor = { row: +mid[0], col: +mid[1] };
      }
      Object.keys(set).forEach(function (k) { clearedCells[k] = g.type; });
      if (special) newSpecials.push({ row: anchor.row, col: anchor.col, type: g.type, special: special.special });
      scoreGain += (g.dir === 'h' ? g.cols.length : g.rows.length) * 60;
    });

    intersectionKeys.forEach(function (k) {
      var parts = k.split('_'); var r = +parts[0], c = +parts[1];
      var t = res.allCells[k];
      newSpecials.push({ row: r, col: c, type: t, special: 'bomb' });
      scoreGain += 90;
    });

    // apply clears
    var collectCounts = {};
    var locksCleared = 0, frozenCleared = 0;
    var clearedPositions = [];
    Object.keys(clearedCells).forEach(function (k) {
      var parts = k.split('_'); var r = +parts[0], c = +parts[1];
      var cell = S.grid[r][c];
      if (!cell) return;
      clearedPositions.push({ row: r, col: c, type: cell.type });
      if (cell.frozen > 0) { cell.frozen--; if (cell.frozen === 0) frozenCleared++; else return; }
      if (cell.lock > 0) { cell.lock--; locksCleared++; }
      collectCounts[cell.type] = (collectCounts[cell.type] || 0) + 1;
      S.grid[r][c] = null;
    });

    // place new specials (overwrite whatever landed there, since it's the anchor of the match)
    newSpecials.forEach(function (sp) {
      S.grid[sp.row][sp.col] = makePiece(sp.row, sp.col, sp.type, { special: sp.special });
    });

    applyGravityAndRefill();

    return {
      cleared: clearedPositions.length, scoreGain: scoreGain, collectCounts: collectCounts,
      locksCleared: locksCleared, frozenCleared: frozenCleared, comboGroups: comboGroups,
      clearedPositions: clearedPositions
    };
  }

  function nextWritable(c, row) {
    while (row >= 0 && S.grid[row][c] === undefined) row--;
    return row;
  }

  function applyGravityAndRefill() {
    // Blocker cells are permanent holes: pieces fall past them (never into
    // them), so the blocker itself is never overwritten and no orphaned
    // dead cells can accumulate on either side of it.
    for (var c = 0; c < S.cols; c++) {
      var writeRow = nextWritable(c, S.rows - 1);
      for (var r = S.rows - 1; r >= 0; r--) {
        if (S.grid[r][c] === undefined) continue; // blocker: skip, never written to
        if (S.grid[r][c] !== null) {
          if (writeRow !== r) {
            S.grid[writeRow][c] = S.grid[r][c];
            S.grid[writeRow][c].row = writeRow;
            S.grid[r][c] = null;
          }
          writeRow = nextWritable(c, writeRow - 1);
        }
      }
      for (var rr = writeRow; rr >= 0; rr--) {
        if (S.grid[rr][c] === undefined) continue;
        S.grid[rr][c] = makePiece(rr, c, randType(S.level.pieceTypeCount), { fromAbove: true });
      }
    }
  }

  // -----------------------------------------------------------------
  // Objectives / scoring
  // -----------------------------------------------------------------
  function applyProgress(waveResult) {
    S.score += waveResult.scoreGain;
    Object.keys(waveResult.collectCounts).forEach(function (type) {
      S.collected[type] = (S.collected[type] || 0) + waveResult.collectCounts[type];
    });
    S.locksCleared += waveResult.locksCleared;
    S.frozenCleared += waveResult.frozenCleared;
  }

  function objectivesComplete() {
    return S.level.objectives.every(function (o) {
      if (o.type === 'score') return S.score >= o.target;
      if (o.type === 'collect') return (S.collected[o.piece] || 0) >= o.target;
      if (o.type === 'clearLocks') return S.locksCleared >= o.target;
      if (o.type === 'clearFrozen') return S.frozenCleared >= o.target;
      return true;
    });
  }

  function renderObjectives() {
    var el = document.getElementById('m3Objective');
    el.innerHTML = S.level.objectives.map(function (o) {
      var done, label = Levels.objectiveLabel(o);
      if (o.type === 'score') { done = S.score >= o.target; label = 'Score ' + Math.min(S.score, o.target).toLocaleString() + '/' + o.target.toLocaleString(); }
      if (o.type === 'collect') { done = (S.collected[o.piece] || 0) >= o.target; label = (S.collected[o.piece] || 0) + '/' + o.target + ' ' + o.piece; }
      if (o.type === 'clearLocks') { done = S.locksCleared >= o.target; label = S.locksCleared + '/' + o.target + ' locks'; }
      if (o.type === 'clearFrozen') { done = S.frozenCleared >= o.target; label = S.frozenCleared + '/' + o.target + ' frozen'; }
      return '<span class="m3-obj-item' + (done ? ' done' : '') + '">' + label + '</span>';
    }).join('');
  }

  function renderTopStats() {
    document.getElementById('m3Moves').textContent = Math.max(0, S.moves);
    document.getElementById('m3Score').textContent = S.score.toLocaleString();
    var pct = Math.min(100, (S.score / S.level.starThresholds[2]) * 100);
    document.getElementById('m3ScoreFill').style.width = pct + '%';
  }

  // -----------------------------------------------------------------
  // Move handling
  // -----------------------------------------------------------------
  async function attemptSwap(r1, c1, r2, c2) {
    if (inputLocked || S.ended) return;
    var a = cellAt(r1, c1), b = cellAt(r2, c2);
    if (!a || !b || a.frozen > 0 || b.frozen > 0) { Animations.shake(canvas); return; }

    inputLocked = true;
    swapCells(S.grid, r1, c1, r2, c2);

    var isSpecialSwap = a.special || b.special;
    // Note: after swapCells above, piece `a` now sits at (r2,c2) and piece `b` now sits at (r1,c1).
    var willMatch = wouldMatch(S.grid, r1, c1, b.type) || wouldMatch(S.grid, r2, c2, a.type);

    await wait(160);

    if (!isSpecialSwap && !willMatch) {
      swapCells(S.grid, r1, c1, r2, c2);
      AudioSys.play('invalid');
      Animations.shake(canvas);
      await wait(160);
      inputLocked = false;
      return;
    }

    AudioSys.play('swap');
    S.moves--;

    if (isSpecialSwap) {
      await activateSpecialSwap(a, b, r2, c2);
    }

    await cascadeLoop({ row: r2, col: c2 });
    inputLocked = false;
    checkEndConditions();
  }

  async function activateSpecialSwap(a, b, r2, c2) {
    var bothRainbow = a.special === 'rainbow' && b.special === 'rainbow';
    var rainbowNormal = (a.special === 'rainbow') !== (b.special === 'rainbow') && (a.special === 'rainbow' || b.special === 'rainbow');
    var rainbowRocket = (a.special === 'rainbow' && (b.special === 'rocket_h' || b.special === 'rocket_v')) || (b.special === 'rainbow' && (a.special === 'rocket_h' || a.special === 'rocket_v'));
    var twoRockets = (a.special === 'rocket_h' || a.special === 'rocket_v') && (b.special === 'rocket_h' || b.special === 'rocket_v');
    var twoBombs = a.special === 'bomb' && b.special === 'bomb';

    AudioSys.play('special');
    document.getElementById('m3ComboBanner').textContent = '';

    if (bothRainbow) {
      clearWholeBoard();
    } else if (rainbowNormal) {
      var normal = a.special === 'rainbow' ? b : a;
      clearAllOfType(normal.type);
    } else if (rainbowRocket) {
      var targetType = (a.special === 'rainbow' ? b : a).type;
      convertTypeToRockets(targetType);
    } else if (twoRockets) {
      triggerRocket(r2, 'h', true); triggerRocket(c2, 'v', true);
    } else if (twoBombs) {
      explodeArea(r2, c2, 2);
    }
    await wait(240);
  }

  function clearAllOfType(type) {
    var gain = 0, coll = {};
    for (var r = 0; r < S.rows; r++) for (var c = 0; c < S.cols; c++) {
      var cell = S.grid[r][c];
      if (cell && cell.type === type && !cell.special) {
        gain += 40; coll[type] = (coll[type] || 0) + 1;
        S.grid[r][c] = null;
      }
    }
    applyGravityAndRefill();
    S.score += gain;
    Object.keys(coll).forEach(function (t) { S.collected[t] = (S.collected[t] || 0) + coll[t]; });
    Animations.confettiBurst(18);
  }

  function clearWholeBoard() {
    var gain = 0, coll = {};
    for (var r = 0; r < S.rows; r++) for (var c = 0; c < S.cols; c++) {
      var cell = S.grid[r][c];
      if (cell) { gain += 25; coll[cell.type] = (coll[cell.type] || 0) + 1; S.grid[r][c] = null; }
    }
    applyGravityAndRefill();
    S.score += gain;
    Object.keys(coll).forEach(function (t) { S.collected[t] = (S.collected[t] || 0) + coll[t]; });
    Animations.confettiBurst(40);
    document.getElementById('m3ComboBanner').textContent = 'Rainbow Burst!';
    Animations.pulse(document.getElementById('m3ComboBanner'));
    document.getElementById('m3ComboBanner').classList.add('show');
  }

  function convertTypeToRockets(type) {
    for (var r = 0; r < S.rows; r++) for (var c = 0; c < S.cols; c++) {
      var cell = S.grid[r][c];
      if (cell && cell.type === type && !cell.special) {
        cell.special = Math.random() > 0.5 ? 'rocket_h' : 'rocket_v';
      }
    }
    // activate them all with a small stagger
    var toFire = [];
    for (var r2 = 0; r2 < S.rows; r2++) for (var c2 = 0; c2 < S.cols; c2++) {
      var cc = S.grid[r2][c2];
      if (cc && cc.type === type && cc.special) toFire.push(cc);
    }
    toFire.forEach(function (p, i) {
      setTimeout(function () {
        if (S.grid[p.row] && S.grid[p.row][p.col] === p) {
          triggerRocket(p.row, 'h', true);
          triggerRocket(p.col, 'v', true);
        }
      }, i * 90);
    });
  }

  function triggerRocket(index, axis, silent) {
    var gain = 0, coll = {};
    if (axis === 'h') {
      for (var c = 0; c < S.cols; c++) {
        var cell = S.grid[index] && S.grid[index][c];
        if (cell) { gain += 30; coll[cell.type] = (coll[cell.type] || 0) + 1; S.grid[index][c] = null; }
      }
    } else {
      for (var r = 0; r < S.rows; r++) {
        var cell2 = S.grid[r] && S.grid[r][index];
        if (cell2) { gain += 30; coll[cell2.type] = (coll[cell2.type] || 0) + 1; S.grid[r][index] = null; }
      }
    }
    applyGravityAndRefill();
    S.score += gain;
    Object.keys(coll).forEach(function (t) { S.collected[t] = (S.collected[t] || 0) + coll[t]; });
    if (!silent) AudioSys.play('special');
  }

  function explodeArea(r, c, radius) {
    var gain = 0, coll = {};
    for (var rr = r - radius; rr <= r + radius; rr++) {
      for (var cc = c - radius; cc <= c + radius; cc++) {
        if (rr < 0 || cc < 0 || rr >= S.rows || cc >= S.cols) continue;
        var cell = S.grid[rr][cc];
        if (cell) { gain += 35; coll[cell.type] = (coll[cell.type] || 0) + 1; S.grid[rr][cc] = null; }
      }
    }
    applyGravityAndRefill();
    S.score += gain;
    Object.keys(coll).forEach(function (t) { S.collected[t] = (S.collected[t] || 0) + coll[t]; });
    Animations.confettiBurst(24);
  }

  async function cascadeLoop(swapCell) {
    var combo = 0;
    var objDoneBefore = objectiveDoneFlags();
    while (true) {
      var wave = resolveWave(combo === 0 ? swapCell : null);
      if (!wave.cleared) break;
      combo++;
      applyProgress(wave);
      AudioSys.playMatch(combo);
      wave.clearedPositions.forEach(function (p) {
        Animations.floatParticles(originX + p.col * cellSize + cellSize / 2, originY + p.row * cellSize + cellSize / 2, { count: 2, spread: 10 });
      });
      if (wave.scoreGain > 0) {
        var cx = 0, cy = 0;
        wave.clearedPositions.forEach(function (p) { cx += p.col; cy += p.row; });
        cx /= wave.clearedPositions.length; cy /= wave.clearedPositions.length;
        var px = originX + cx * cellSize + cellSize / 2, py = originY + cy * cellSize + cellSize / 2;
        spawnFloatText(px, py, '+' + wave.scoreGain, { color: combo >= 3 ? '#ff9ad4' : '#ff9e6d', size: combo >= 3 ? 19 : 15 });
        punchBoard(Math.max(combo, wave.comboGroups));
      }
      renderObjectives();
      renderTopStats();
      if (combo >= 2) showCombo(combo);
      announceObjectiveCompletions(objDoneBefore);
      await wait(230);
    }
    if (combo > 1) { Storage.state.stats.comboBest = Math.max(Storage.state.stats.comboBest, combo); }
    reshuffleIfStuck();
  }

  // Tracks which non-score objectives (collect/clearLocks/clearFrozen) are
  // already satisfied, so a mid-level objective completion (e.g. "all locks
  // cleared" while the score objective is still in progress) gets its own
  // little celebration instead of going unnoticed until the final result
  // screen.
  function objectiveDoneFlags() {
    if (!S) return [];
    return S.level.objectives.map(function (o) {
      if (o.type === 'score') return S.score >= o.target;
      if (o.type === 'collect') return (S.collected[o.piece] || 0) >= o.target;
      if (o.type === 'clearLocks') return S.locksCleared >= o.target;
      if (o.type === 'clearFrozen') return S.frozenCleared >= o.target;
      return true;
    });
  }
  function announceObjectiveCompletions(before) {
    var after = objectiveDoneFlags();
    for (var i = 0; i < after.length; i++) {
      if (after[i] && !before[i]) {
        before[i] = true;
        var o = S.level.objectives[i];
        var label = o.type === 'clearLocks' ? 'All locks cleared!' : o.type === 'clearFrozen' ? 'All frozen hearts broken!' : o.type === 'collect' ? 'Collected everything needed!' : 'Objective complete!';
        Animations.toast(document.getElementById('m3MessageToast'), label);
        AudioSys.play('special');
      }
    }
  }

  // Love-themed in place of a generic "Combo x3!" ladder, since this is a
  // combo escalation the player earns during a romance-framed game, not a
  // generic puzzle app.
  var COMBO_LABELS = ['', '', 'Sweet!', 'Falling for you!', 'Head over heels!', 'Madly in love!', 'Soulmates!'];
  function showCombo(n) {
    var el = document.getElementById('m3ComboBanner');
    el.textContent = COMBO_LABELS[Math.min(n, COMBO_LABELS.length - 1)] || ('Endless love x' + n + '!');
    el.classList.remove('show'); void el.offsetWidth; el.classList.add('show');
    AudioSys.playCombo(n);
  }

  function checkEndConditions() {
    renderTopStats();
    renderObjectives();
    if (S.ended) return;
    if (objectivesComplete()) { endLevel(true); return; }
    if (S.moves <= 0) { endLevel(false); return; }
  }

  function endLevel(won) {
    S.ended = true;
    var stars = won ? Levels.starsForScore(S.level, S.score) : 0;
    var prev = Storage.state.match3.levels[S.level.id] || { stars: 0, bestScore: 0, completed: false };
    var isNewCompletion = won && !prev.completed;
    var newStars = Math.max(prev.stars, stars);
    var reward = won ? (20 * Math.max(1, stars) + 10) : 4;

    Storage.state.match3.levels[S.level.id] = {
      completed: prev.completed || won, stars: newStars, bestScore: Math.max(prev.bestScore, S.score)
    };
    if (isNewCompletion) {
      Storage.state.match3.currentLevel = Math.max(Storage.state.match3.currentLevel, S.level.id + 1);
      Storage.state.stats.levelsCompleted++;
      Storage.state.totalStars += newStars;
    } else if (won && newStars > prev.stars) {
      Storage.state.totalStars += (newStars - prev.stars);
    }
    Storage.state.lovePoints += reward;
    Storage.save();

    AudioSys.play(won ? 'levelWin' : 'levelLose');
    if (won) Animations.confettiBurst(32);
    if (window.NadiaLove) {
      if (won) {
        var chapterEnd = Levels.CHAPTERS.some(function (c) { return c.levelRange[1] === S.level.id; });
        window.NadiaLove.moment(S.level.id === 30 && isNewCompletion ? 'gameComplete' : chapterEnd && isNewCompletion ? 'chapterComplete' : 'levelComplete', { stars: stars, level: S.level.id, levels: 30, firstClear: isNewCompletion, hard: S.moves <= 2 });
      } else window.NadiaLove.moment('levelFail');
    }

    var msgCtx = won ? (S.moves <= 2 ? 'levelCompleteHard' : 'levelComplete') : 'levelFail';
    var showMsg = Messages.shouldShow(0.8);
    var msg = showMsg ? Messages.get(msgCtx) : null;

    var card = document.getElementById('m3ResultCard');
    card.innerHTML =
      '<h3>' + (won ? 'Level Complete' : 'So Close') + '</h3>' +
      '<div class="result-stars">' +
        [1, 2, 3].map(function (i) { return '<span class="result-star' + (i <= stars ? ' won' : '') + '">&#9733;</span>'; }).join('') +
      '</div>' +
      '<div class="result-stat-row"><span>Score</span><span>' + S.score.toLocaleString() + '</span></div>' +
      '<div class="result-stat-row"><span>Moves left</span><span>' + Math.max(0, S.moves) + '</span></div>' +
      '<div class="result-stat-row"><span>Love points earned</span><span>+' + reward + '</span></div>' +
      (msg ? '<p class="result-message">' + msg + '</p>' : '') +
      '<button class="btn btn-primary" id="m3NextBtn" type="button">' + (won ? 'Continue' : 'Try Again') + '</button>' +
      '<button class="btn btn-ghost" id="m3MapBtn" type="button">Back to Map</button>';

    document.getElementById('m3ResultOverlay').classList.add('active');

    document.getElementById('m3NextBtn').onclick = function () {
      document.getElementById('m3ResultOverlay').classList.remove('active');
      if (won) { global.HSBus.emit('match3:levelComplete', { level: S.level, stars: stars, isNew: isNewCompletion }); global.HSBus.emit('nav', 'match3-select'); }
      else Match3.start(S.level.id);
    };
    document.getElementById('m3MapBtn').onclick = function () {
      document.getElementById('m3ResultOverlay').classList.remove('active');
      global.HSBus.emit('nav', 'match3-select');
    };

    global.HSBus.emit('progress:changed');
  }

  // -----------------------------------------------------------------
  // Rendering
  // -----------------------------------------------------------------
  function resizeCanvas() {
    if (!canvas || !wrap) return;
    var w = wrap.clientWidth - 12, h = wrap.clientHeight - 12;
    var size = Math.max(180, Math.min(w, h));
    canvas.style.width = size + 'px';
    canvas.style.height = size + 'px';
    canvas.width = Math.round(size * DPR);
    canvas.height = Math.round(size * DPR);
    ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
    boardPxSize = size;
    if (S) {
      cellSize = size / Math.max(S.rows, S.cols);
      originX = (size - S.cols * cellSize) / 2;
      originY = (size - S.rows * cellSize) / 2;
    }
  }

  var lastDrawT = 0;
  function draw() {
    if (!S) return;
    ctx.clearRect(0, 0, boardPxSize, boardPxSize);
    var t = performance.now();
    var dt = lastDrawT ? Math.min(0.05, (t - lastDrawT) / 1000) : 0.016;
    lastDrawT = t;

    // board tiles
    for (var r = 0; r < S.rows; r++) {
      for (var c = 0; c < S.cols; c++) {
        var x = originX + c * cellSize, y = originY + r * cellSize;
        var cell = S.grid[r][c];
        ctx.save();
        if (cell === undefined) {
          ctx.fillStyle = 'rgba(0,0,0,0.28)';
          roundRect(ctx, x + 2, y + 2, cellSize - 4, cellSize - 4, 8);
          ctx.fill();
          ctx.restore();
          continue;
        }
        ctx.fillStyle = (r + c) % 2 === 0 ? 'rgba(255,255,255,0.045)' : 'rgba(255,255,255,0.02)';
        roundRect(ctx, x + 2, y + 2, cellSize - 4, cellSize - 4, 10);
        ctx.fill();
        ctx.restore();
      }
    }

    // pieces: lerp toward target position each frame
    for (var r2 = 0; r2 < S.rows; r2++) {
      for (var c2 = 0; c2 < S.cols; c2++) {
        var p = S.grid[r2][c2];
        if (!p) continue;
        var tx = colToX(c2), ty = rowToY(r2);
        p.x += (tx - p.x) * 0.28;
        p.y += (ty - p.y) * 0.28;
        var radius = cellSize * 0.36;
        var bob = Math.sin(t / 500 + p.id) * cellSize * 0.02;

        ctx.save();
        if (p.special === 'rocket_h') drawRocket(ctx, p.x, p.y + bob, radius, colorFor(p.type), 'h', t);
        else if (p.special === 'rocket_v') drawRocket(ctx, p.x, p.y + bob, radius, colorFor(p.type), 'v', t);
        else if (p.special === 'bomb') drawBomb(ctx, p.x, p.y + bob, radius, colorFor(p.type), t);
        else if (p.special === 'rainbow') drawRainbow(ctx, p.x, p.y + bob, radius, t);
        else {
          var fn = PIECE_DRAW[p.type] || drawHeart;
          fn(ctx, p.x, p.y + bob, radius, colorFor(p.type));
        }
        if (p.lock > 0 || p.frozen > 0) drawObstacleOverlay(ctx, p, p.x, p.y + bob, radius);
        ctx.restore();

        if (S.selected && S.selected.row === r2 && S.selected.col === c2) {
          ctx.save();
          ctx.strokeStyle = 'rgba(255,255,255,0.85)';
          ctx.lineWidth = 2.4;
          ctx.beginPath(); ctx.arc(p.x, p.y, radius * 1.18, 0, Math.PI * 2); ctx.stroke();
          ctx.restore();
        }
      }
    }

    updateFloatTexts(dt);
    drawFloatTexts(ctx);

    rafId = requestAnimationFrame(draw);
  }

  // -----------------------------------------------------------------
  // Input
  // -----------------------------------------------------------------
  function cellFromEvent(evt) {
    var rect = canvas.getBoundingClientRect();
    var x = (evt.clientX - rect.left), y = (evt.clientY - rect.top);
    var col = Math.floor((x - originX) / cellSize);
    var row = Math.floor((y - originY) / cellSize);
    return { row: row, col: col };
  }

  function bindInput() {
    canvas.onpointerdown = function (e) {
      if (inputLocked) return;
      var cell = cellFromEvent(e);
      if (!inBounds(cell.row, cell.col) || !cellAt(cell.row, cell.col)) return;
      pointer.down = true; pointer.startRow = cell.row; pointer.startCol = cell.col;
      pointer.startX = e.clientX; pointer.startY = e.clientY; pointer.dragging = false;
      S.selected = { row: cell.row, col: cell.col };
      try { canvas.setPointerCapture && canvas.setPointerCapture(e.pointerId); } catch (err) { /* some browsers reject capture for certain pointer ids; swap still works without it */ }
    };
    canvas.onpointermove = function (e) {
      if (!pointer.down || pointer.dragging) return;
      var dx = e.clientX - pointer.startX, dy = e.clientY - pointer.startY;
      if (Math.abs(dx) < 14 && Math.abs(dy) < 14) return;
      pointer.dragging = true;
      var targetRow = pointer.startRow, targetCol = pointer.startCol;
      if (Math.abs(dx) > Math.abs(dy)) targetCol += dx > 0 ? 1 : -1;
      else targetRow += dy > 0 ? 1 : -1;
      S.selected = null;
      if (inBounds(targetRow, targetCol) && cellAt(targetRow, targetCol)) {
        attemptSwap(pointer.startRow, pointer.startCol, targetRow, targetCol);
      }
      pointer.down = false;
    };
    canvas.onpointerup = function (e) {
      if (!pointer.down) return;
      pointer.down = false;
      if (!pointer.dragging) {
        if (S.tapSelected && S.tapSelected.row !== undefined) {
          var a = S.tapSelected, b = { row: pointer.startRow, col: pointer.startCol };
          var adjacent = Math.abs(a.row - b.row) + Math.abs(a.col - b.col) === 1;
          if (adjacent) { attemptSwap(a.row, a.col, b.row, b.col); S.tapSelected = null; S.selected = null; return; }
          S.tapSelected = b; S.selected = b;
        } else {
          S.tapSelected = { row: pointer.startRow, col: pointer.startCol };
        }
      }
    };
  }

  // -----------------------------------------------------------------
  // Public API
  // -----------------------------------------------------------------
  var Match3 = {
    init: function () {
      canvas = document.getElementById('m3Canvas');
      wrap = document.querySelector('.m3-board-wrap');
      ctx = canvas.getContext('2d');
      window.addEventListener('resize', resizeCanvas);
      bindInput();

      document.getElementById('m3ExitBtn').onclick = function () { document.getElementById('m3PauseOverlay').classList.add('active'); AudioSys.play('back'); };
      document.getElementById('m3ResumeBtn').onclick = function () { document.getElementById('m3PauseOverlay').classList.remove('active'); AudioSys.play('click'); };
      document.getElementById('m3RestartBtn').onclick = function () { document.getElementById('m3PauseOverlay').classList.remove('active'); Match3.start(S.level.id); AudioSys.play('click'); };
      document.getElementById('m3QuitBtn').onclick = function () { document.getElementById('m3PauseOverlay').classList.remove('active'); global.HSBus.emit('nav', 'match3-select'); AudioSys.play('back'); };
      document.getElementById('m3SpecialsTipBtn').onclick = function () {
        document.getElementById('m3SpecialsTipOverlay').classList.remove('active');
        inputLocked = false;
        Storage.state.tutorial.seenSpecialsTip = true;
        Storage.save();
        AudioSys.play('click');
      };
    },

    start: function (levelId) {
      var level = Levels.get(levelId);
      if (!level) return;
      cancelAnimationFrame(rafId);
      floatTexts = [];
      lastDrawT = 0;
      S = {
        level: level, rows: level.rows, cols: level.cols, moves: level.moves,
        score: 0, collected: {}, locksCleared: 0, frozenCleared: 0, ended: false,
        selected: null, tapSelected: null
      };
      S.grid = buildBoard(level);
      inputLocked = false;
      resizeCanvas();
      renderObjectives();
      renderTopStats();
      document.getElementById('m3ResultOverlay').classList.remove('active');
      document.getElementById('m3PauseOverlay').classList.remove('active');
      if (!Storage.state.tutorial.seenSpecialsTip) {
        inputLocked = true;
        document.getElementById('m3SpecialsTipOverlay').classList.add('active');
      } else {
        document.getElementById('m3SpecialsTipOverlay').classList.remove('active');
      }
      draw();
      setTimeout(function () { resizeCanvas(); }, 60);
    },

    stop: function () {
      cancelAnimationFrame(rafId);
    },

    // Read-only debug accessor, harmless to ship, useful for diagnosing
    // board state issues without disturbing gameplay. inputLocked is
    // included (shallow copy, grid stays the same live reference) so
    // automated tests can poll for "the swap/cascade has fully settled"
    // instead of guessing a fixed wait time.
    debugState: function () { return Object.assign({}, S, { inputLocked: inputLocked }); }
  };

  global.Match3 = Match3;
})(window);
