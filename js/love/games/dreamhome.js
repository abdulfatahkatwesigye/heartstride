/* ==========================================================================
   Our Dream Home : furnish every room by fitting the furniture in perfectly.
   Each puzzle is made by cutting the room itself into pieces, so it always
   has an answer. Stars unlock new colour sets she can dress each room in.
   ========================================================================== */
(function (global) {
  'use strict';
  var K = global.LoveKit;
  if (!K) return;

  var ROOMS = ['Living room', 'Kitchen', 'Bedroom', 'Study', 'Garden', 'Our secret room'];
  var NAMES = ['A cosy corner', 'Sofa and lamp', 'The reading chair', 'Breakfast nook', 'Open shelves', 'Dinner for two',
    'Soft pillows', 'The big bed', 'Sunday morning', 'Desk by the window', 'Books everywhere', 'Late night letters',
    'Flower beds', 'Garden swing', 'Under the stars', 'Just for us'];
  // wall, floor, then four fabric colours
  var PALETTES = [
    { name: 'Blush', wall: '#fbe3ea', floor: '#e9cdb8', f: ['#e0284f', '#ff8fa8', '#a0225e', '#f6b8a0'] },
    { name: 'Sage', wall: '#e5eee3', floor: '#dcc6ad', f: ['#5f8f6b', '#a8c7a0', '#e07a8a', '#f1d1b8'] },
    { name: 'Ocean', wall: '#e1edf3', floor: '#d6c3b0', f: ['#2a6f8f', '#7fb3cc', '#ff8a6a', '#f4d6c6'] },
    { name: 'Berry', wall: '#f1e4f2', floor: '#d9c0b0', f: ['#7a2f6b', '#c879b4', '#ff6f91', '#efc7d6'] },
    { name: 'Terracotta', wall: '#f7e7dc', floor: '#d1b39a', f: ['#c8553d', '#f29e7d', '#5b3a5e', '#f6d4b8'] }
  ];

  function cfg(n) {
    var t = [[4, 4, 2, 3, 0], [4, 5, 2, 3, 0], [5, 5, 2, 3, 0], [5, 5, 2, 4, 0], [5, 6, 2, 4, 1], [6, 6, 3, 4, 1],
      [6, 6, 3, 4, 2], [6, 6, 3, 5, 2], [6, 7, 3, 5, 2], [6, 7, 3, 5, 2], [7, 7, 3, 5, 3], [7, 7, 3, 5, 3],
      [7, 7, 4, 5, 3], [7, 7, 4, 6, 3], [7, 8, 4, 6, 4], [7, 8, 4, 6, 4]][n - 1];
    return { R: t[0], C: t[1], min: t[2], max: t[3], blocks: t[4], rotate: n >= 4 };
  }

  function makePuzzle(n, R) {
    var c = cfg(n), grid = [], i;
    for (i = 0; i < c.R * c.C; i++) grid.push(-1);
    // a few fixed things in the room (a pillar, a plant, a fireplace)
    var blocked = [];
    while (blocked.length < c.blocks) { var b = Math.floor(R() * grid.length); if (blocked.indexOf(b) < 0) { blocked.push(b); grid[b] = -2; } }
    var order = grid.map(function (_, k) { return k; }).sort(function () { return R() - .5; });
    var pieces = [];
    function nb(k) { var x = k % c.C, y = (k / c.C) | 0, o = []; if (x > 0) o.push(k - 1); if (x < c.C - 1) o.push(k + 1); if (y > 0) o.push(k - c.C); if (y < c.R - 1) o.push(k + c.C); return o; }
    order.forEach(function (k) {
      if (grid[k] !== -1) return;
      var id = pieces.length, want = c.min + Math.floor(R() * (c.max - c.min + 1)), cells = [k];
      grid[k] = id;
      while (cells.length < want) {
        var cand = [];
        cells.forEach(function (q) { nb(q).forEach(function (z) { if (grid[z] === -1 && cand.indexOf(z) < 0) cand.push(z); }); });
        if (!cand.length) break;
        var pick = cand[Math.floor(R() * cand.length)]; grid[pick] = id; cells.push(pick);
      }
      pieces.push({ id: id, cells: cells });
    });
    // merge any single cells into a neighbour so there are no tiny pieces
    pieces.forEach(function (p) {
      if (p.cells.length !== 1) return;
      var k = p.cells[0], best = null;
      nb(k).forEach(function (z) { var o = grid[z]; if (o >= 0 && o !== p.id && pieces[o].cells.length && (!best || pieces[o].cells.length < best.cells.length)) best = pieces[o]; });
      if (best) { best.cells.push(k); grid[k] = best.id; p.cells = []; }
    });
    pieces = pieces.filter(function (p) { return p.cells.length; });
    pieces.forEach(function (p, idx) {
      var xs = p.cells.map(function (k) { return k % c.C; }), ys = p.cells.map(function (k) { return (k / c.C) | 0; });
      var mx = Math.min.apply(0, xs), my = Math.min.apply(0, ys);
      p.home = { x: mx, y: my };
      p.solution = p.cells.map(function (k) { return [k % c.C - mx, ((k / c.C) | 0) - my]; });
      p.shape = p.solution.map(function (s) { return s.slice(); });
      p.rot = 0;
      p.color = idx % 4;
      p.placed = null;
      if (c.rotate) { var turns = Math.floor(R() * 4); for (var t = 0; t < turns; t++) rotate(p); }
    });
    return { c: c, blocked: blocked, pieces: pieces.sort(function () { return R() - .5; }) };
  }
  function rotate(p) {
    p.shape = p.shape.map(function (s) { return [-s[1], s[0]]; });
    var mx = Math.min.apply(0, p.shape.map(function (s) { return s[0]; })), my = Math.min.apply(0, p.shape.map(function (s) { return s[1]; }));
    p.shape = p.shape.map(function (s) { return [s[0] - mx, s[1] - my]; });
    p.rot = (p.rot + 1) % 4;
  }
  function size(p) { return { w: Math.max.apply(0, p.shape.map(function (s) { return s[0]; })) + 1, h: Math.max.apply(0, p.shape.map(function (s) { return s[1]; })) + 1 }; }

  K.register({
    key: 'dreamhome', title: 'Our Dream Home', icon: '',
    tagline: 'Fit the furniture into every room, then dress our home in the colours you love.',
    theme: { bg: '', accent: '#e0284f' },
    levels: 15,
    levelName: function (n) { return NAMES[n - 1]; },
    intro: function (n) {
      var t = 'Drag every piece of furniture into the room so it fills perfectly, with no gaps.';
      if (n === 4) t += ' From now on, tap a piece to turn it.';
      if (n === 5) t += ' Some things are already in the room and cannot move.';
      return t + ' Pick the room colours below. Stars unlock new ones. A hint costs a star.';
    },
    create: function (api) {
      var P = makePuzzle(api.level, api.rng(api.level * 3571 + 7)), c = P.c;
      var store = api.store(); store.pal = store.pal || {};
      var room = Math.min(5, Math.floor((api.level - 1) / 3));
      var pal = PALETTES[store.pal[room] || 0];
      var cell = 40, gx = 0, gy = 0, trayY = 0, drag = null, time = 0, hints = 0, done = false, t = 0, glow = 0;
      var occ = [];

      function unlockedPalettes() { var p = K.progress('dreamhome').stars; return Math.min(PALETTES.length, 1 + Math.floor(p / 6)); }
      function layout() {
        var w = api.w, h = api.h;
        cell = Math.floor(Math.min((w - 32) / c.C, (h * .56) / c.R));
        gx = Math.floor((w - cell * c.C) / 2); gy = 14;
        trayY = gy + cell * c.R + 22;
        placeTray();
      }
      function placeTray() {
        var w = api.w, s = Math.max(14, Math.floor(cell * .5)), x = 14, y = trayY, rowH = 0;
        P.pieces.forEach(function (p) {
          if (p.placed) return;
          var z = size(p), pw = z.w * s, ph = z.h * s;
          if (x + pw > w - 14) { x = 14; y += rowH + 12; rowH = 0; }
          p.tray = { x: x, y: y, s: s };
          x += pw + 14; rowH = Math.max(rowH, ph);
        });
      }
      function rebuildOcc() {
        occ = []; for (var i = 0; i < c.R * c.C; i++) occ.push(P.blocked.indexOf(i) >= 0 ? -2 : -1);
        P.pieces.forEach(function (p) { if (p.placed) p.shape.forEach(function (s) { occ[(p.placed.y + s[1]) * c.C + p.placed.x + s[0]] = p.id; }); });
      }
      function fits(p, ax, ay) {
        return p.shape.every(function (s) {
          var x = ax + s[0], y = ay + s[1];
          if (x < 0 || y < 0 || x >= c.C || y >= c.R) return false;
          var o = occ[y * c.C + x]; return o === -1 || o === p.id;
        });
      }
      function pieceAt(x, y) {
        for (var i = P.pieces.length - 1; i >= 0; i--) {
          var p = P.pieces[i], hit;
          if (p.placed) hit = p.shape.some(function (s) { var cx = gx + (p.placed.x + s[0]) * cell, cy = gy + (p.placed.y + s[1]) * cell; return x >= cx && x < cx + cell && y >= cy && y < cy + cell; });
          else hit = p.shape.some(function (s) { var cx = p.tray.x + s[0] * p.tray.s, cy = p.tray.y + s[1] * p.tray.s; return x >= cx - 4 && x < cx + p.tray.s + 4 && y >= cy - 4 && y < cy + p.tray.s + 4; });
          if (hit) return p;
        }
        return null;
      }
      function check() {
        if (P.pieces.every(function (p) { return p.placed; })) {
          done = true; glow = 0.001; api.sound('levelWin');
          var par = P.pieces.length * (c.rotate ? 9 : 6) + 6;
          var st = hints === 0 && time <= par ? 3 : hints <= 1 && time <= par * 2 ? 2 : 1;
          setTimeout(function () { api.win(st, { text: 'The ' + ROOMS[room].toLowerCase() + ' is ready, in ' + Math.round(time) + ' seconds' + (hints ? ' with ' + hints + ' hint' + (hints > 1 ? 's' : '') : '') + '.' }); }, 1400);
        }
      }
      function hint() {
        if (done) return;
        var p = P.pieces.filter(function (q) { return !q.placed || q.placed.x !== q.home.x || q.placed.y !== q.home.y || !same(q); })[0];
        if (!p) return;
        hints++;
        // clear the space it belongs in, then drop it there the right way round
        P.pieces.forEach(function (q) {
          if (q === p || !q.placed) return;
          var clash = q.shape.some(function (s) { return p.solution.some(function (t2) { return q.placed.x + s[0] === p.home.x + t2[0] && q.placed.y + s[1] === p.home.y + t2[1]; }); });
          if (clash) q.placed = null;
        });
        p.shape = p.solution.map(function (s) { return s.slice(); }); p.rot = 0; p.placed = { x: p.home.x, y: p.home.y };
        rebuildOcc(); placeTray(); api.sound('heart'); api.toast('That piece belongs here'); check();
      }
      function same(q) { return JSON.stringify(q.shape) === JSON.stringify(q.solution); }

      function controls() {
        var n = unlockedPalettes();
        api.controls.innerHTML = '<div class="dh-row"><div class="dh-col"><p class="sr-kick">' + ROOMS[room] + ' colours</p><div class="dh-sw">' +
          PALETTES.map(function (p, i) {
            var on = i < n;
            return '<button type="button" class="dh-swatch' + ((store.pal[room] || 0) === i ? ' sel' : '') + (on ? '' : ' locked') + '" data-i="' + i + '" aria-label="' + p.name + (on ? '' : ', locked') + '" style="--a:' + p.f[0] + ';--b:' + p.wall + '"></button>';
          }).join('') + '</div></div><button class="lk-btn lk-btn--wide sr-hint dh-hint" type="button">Hint</button></div>';
        api.controls.querySelectorAll('.dh-swatch').forEach(function (b) {
          b.onclick = function () {
            var i = +b.getAttribute('data-i');
            if (i >= n) { api.toast('Earn ' + (i * 6) + ' stars here to unlock ' + PALETTES[i].name); api.sound('back'); return; }
            store.pal[room] = i; pal = PALETTES[i]; api.save && api.save(); api.sound('swap');
            api.controls.querySelectorAll('.dh-swatch').forEach(function (x) { x.classList.toggle('sel', x === b); });
          };
        });
        api.controls.querySelector('.dh-hint').onclick = hint;
      }

      function drawPiece(c2, p, x, y, s, lifted) {
        var col = pal.f[p.color], dark = K.shade(col, -28);
        c2.save();
        if (lifted) { c2.shadowColor = 'rgba(80,20,40,.35)'; c2.shadowBlur = 16; c2.shadowOffsetY = 8; }
        c2.fillStyle = col;
        p.shape.forEach(function (q) { K.rrect(c2, x + q[0] * s + 1.5, y + q[1] * s + 1.5, s - 3, s - 3, Math.max(4, s * .18)); c2.fill(); });
        // join neighbouring cells so a piece reads as one object
        p.shape.forEach(function (q) {
          p.shape.forEach(function (r) {
            if (r[0] === q[0] + 1 && r[1] === q[1]) c2.fillRect(x + q[0] * s + s - 4, y + q[1] * s + s * .18, 8, s * .64);
            if (r[1] === q[1] + 1 && r[0] === q[0]) c2.fillRect(x + q[0] * s + s * .18, y + q[1] * s + s - 4, s * .64, 8);
          });
        });
        c2.shadowColor = 'transparent';
        // a little detail: cushion seams and one small heart
        c2.strokeStyle = 'rgba(255,255,255,.35)'; c2.lineWidth = Math.max(1, s * .05);
        p.shape.forEach(function (q) { c2.beginPath(); c2.moveTo(x + q[0] * s + s * .25, y + q[1] * s + s * .3); c2.lineTo(x + q[0] * s + s * .75, y + q[1] * s + s * .3); c2.stroke(); });
        var f = p.shape[0];
        K.heart(c2, x + f[0] * s + s / 2, y + f[1] * s + s * .58, s * .2, dark);
        c2.restore();
      }

      return {
        _dbg: function () { return { P: P, cell: cell, gx: gx, gy: gy }; },
        start: function () { rebuildOcc(); layout(); controls(); api.hud(ROOMS[room], P.pieces.length + ' pieces'); },
        resize: layout,
        pointer: function (type, x, y) {
          if (done) return;
          if (type === 'down') {
            var p = pieceAt(x, y);
            if (!p) return;
            var bx, by, s;
            if (p.placed) { bx = gx + p.placed.x * cell; by = gy + p.placed.y * cell; s = cell; } else { bx = p.tray.x; by = p.tray.y; s = p.tray.s; }
            drag = { p: p, sx: x, sy: y, ox: (x - bx) / s, oy: (y - by) / s, x: x, y: y, moved: false };
          } else if (type === 'move' && drag) {
            drag.x = x; drag.y = y;
            if (Math.hypot(x - drag.sx, y - drag.sy) > 8) drag.moved = true;
          } else if (type === 'up' && drag) {
            var d = drag; drag = null;
            if (!d.moved) {
              if (!c.rotate) { api.toast('Drag it into the room'); return; }
              var was = d.p.placed; rotate(d.p); api.sound('swap');
              if (was) { rebuildOcc(); if (!fits(d.p, was.x, was.y)) { d.p.placed = null; } }
              rebuildOcc(); placeTray(); return;
            }
            var ax = Math.round((x - d.ox * cell - gx) / cell), ay = Math.round((y - d.oy * cell - gy) / cell);
            var prev = d.p.placed; d.p.placed = null; rebuildOcc();
            if (fits(d.p, ax, ay)) { d.p.placed = { x: ax, y: ay }; api.sound('click'); }
            else { if (prev && y < trayY - 10) d.p.placed = prev; api.sound('back'); }
            rebuildOcc(); placeTray(); check();
          }
        },
        update: function (dt) { t += dt; if (!done) time += dt; if (glow) glow = Math.min(1, glow + dt); },
        draw: function (c2) {
          var w = api.w, h = api.h;
          c2.fillStyle = '#fff6f8'; c2.fillRect(0, 0, w, h);
          // the room: wall frame, window, wooden floor
          var rx = gx - 10, ry = gy - 10, rw = cell * c.C + 20, rh = cell * c.R + 20;
          c2.fillStyle = pal.wall; K.rrect(c2, rx, ry, rw, rh, 14); c2.fill();
          c2.fillStyle = pal.floor; c2.fillRect(gx, gy, cell * c.C, cell * c.R);
          c2.strokeStyle = 'rgba(90,50,30,.12)'; c2.lineWidth = 1;
          for (var py = 0; py < c.R * 2; py++) { c2.beginPath(); c2.moveTo(gx, gy + py * cell / 2); c2.lineTo(gx + cell * c.C, gy + py * cell / 2); c2.stroke(); }
          c2.strokeStyle = 'rgba(42,15,28,.08)';
          for (var gxi = 0; gxi <= c.C; gxi++) { c2.beginPath(); c2.moveTo(gx + gxi * cell, gy); c2.lineTo(gx + gxi * cell, gy + cell * c.R); c2.stroke(); }
          for (var gyi = 0; gyi <= c.R; gyi++) { c2.beginPath(); c2.moveTo(gx, gy + gyi * cell); c2.lineTo(gx + cell * c.C, gy + gyi * cell); c2.stroke(); }
          c2.fillStyle = '#cfe6f0'; c2.fillRect(gx + cell * c.C * .35, ry, cell * c.C * .3, 6);
          // fixed things
          P.blocked.forEach(function (b, i) {
            var x = gx + (b % c.C) * cell, y = gy + ((b / c.C) | 0) * cell;
            c2.fillStyle = 'rgba(42,15,28,.08)'; K.rrect(c2, x + 3, y + 3, cell - 6, cell - 6, 8); c2.fill();
            if (i % 2) { c2.fillStyle = '#c98a6a'; c2.fillRect(x + cell * .32, y + cell * .55, cell * .36, cell * .32); c2.fillStyle = '#5f8f6b'; c2.beginPath(); c2.arc(x + cell * .5, y + cell * .42, cell * .24, 0, 6.29); c2.fill(); }
            else { c2.fillStyle = '#e9ddd5'; c2.beginPath(); c2.arc(x + cell / 2, y + cell / 2, cell * .3, 0, 6.29); c2.fill(); c2.strokeStyle = '#c9b6aa'; c2.lineWidth = 2; c2.stroke(); }
          });
          // placed pieces
          P.pieces.forEach(function (p) { if (p.placed && (!drag || drag.p !== p)) drawPiece(c2, p, gx + p.placed.x * cell, gy + p.placed.y * cell, cell, false); });
          if (glow) { c2.globalAlpha = .4 * (1 - Math.abs(glow - .5) * 2); c2.fillStyle = '#fff'; c2.fillRect(gx, gy, cell * c.C, cell * c.R); c2.globalAlpha = 1; }
          // tray
          var unplaced = P.pieces.filter(function (p) { return !p.placed; }).length;
          if (unplaced) {
            c2.fillStyle = '#70495a'; c2.font = '700 11px "DM Sans",sans-serif'; c2.textAlign = 'left';
            c2.fillText('FURNITURE TO PLACE  ·  ' + unplaced, 14, trayY - 8);
          }
          P.pieces.forEach(function (p) { if (!p.placed && (!drag || drag.p !== p)) drawPiece(c2, p, p.tray.x, p.tray.y, p.tray.s, false); });
          // the piece in her hand, full size, snapping preview
          if (drag && drag.moved) {
            var ax = Math.round((drag.x - drag.ox * cell - gx) / cell), ay = Math.round((drag.y - drag.oy * cell - gy) / cell);
            var was = drag.p.placed; drag.p.placed = null; rebuildOcc();
            var ok = fits(drag.p, ax, ay); drag.p.placed = was; rebuildOcc();
            if (ok) { c2.fillStyle = 'rgba(224,40,79,.16)'; drag.p.shape.forEach(function (q) { c2.fillRect(gx + (ax + q[0]) * cell, gy + (ay + q[1]) * cell, cell, cell); }); }
            drawPiece(c2, drag.p, drag.x - drag.ox * cell, drag.y - drag.oy * cell, cell, true);
          }
          if (done && glow >= 1) { K.drawPerson(c2, gx + cell * c.C * .42, gy + cell * c.R * .92, cell / 40, 'her', t); K.drawPerson(c2, gx + cell * c.C * .58, gy + cell * c.R * .92, cell / 40, 'him', t, { flip: true }); }
        }
      };
    }
  });
})(window);
