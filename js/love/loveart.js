/* ==========================================================================
   Nadia - The Love Edition : painted scenes
   Quiet layered landscapes drawn as SVG: used for the home screen, the
   game cards and the level maps. No emoji, no clip-art, no gold.
   ========================================================================== */
(function (global) {
  'use strict';

  function rng(seed) { var s = seed; return function () { s = (s * 16807) % 2147483647; return (s - 1) / 2147483646; }; }

  // a soft rolling ridge from x=0..w at baseline y, amplitude a
  function ridge(w, h, y, a, seed, steps, sharp) {
    var r = rng(seed), pts = [], n = steps || 7;
    for (var i = 0; i <= n; i++) pts.push([w * i / n, y - r() * a]);
    var d = 'M0 ' + h + ' L0 ' + pts[0][1].toFixed(1);
    for (i = 1; i < pts.length; i++) {
      var p0 = pts[i - 1], p1 = pts[i], mx = (p0[0] + p1[0]) / 2;
      d += sharp ? ' L' + p1[0].toFixed(1) + ' ' + p1[1].toFixed(1) : ' Q' + p0[0].toFixed(1) + ' ' + p0[1].toFixed(1) + ' ' + mx.toFixed(1) + ' ' + ((p0[1] + p1[1]) / 2).toFixed(1);
    }
    d += ' L' + w + ' ' + pts[pts.length - 1][1].toFixed(1) + ' L' + w + ' ' + h + ' Z';
    return d;
  }
  function sky(id, stops) {
    return '<linearGradient id="' + id + '" x1="0" y1="0" x2="0" y2="1">' + stops.map(function (s) { return '<stop offset="' + s[0] + '" stop-color="' + s[1] + '"/>'; }).join('') + '</linearGradient>';
  }
  function pines(w, y, count, h, color, seed) {
    var r = rng(seed), out = '';
    for (var i = 0; i < count; i++) {
      var x = r() * w, s = h * (0.6 + r() * 0.6);
      out += '<path d="M' + x.toFixed(1) + ' ' + (y - s).toFixed(1) + ' L' + (x - s * 0.22).toFixed(1) + ' ' + y.toFixed(1) + ' L' + (x + s * 0.22).toFixed(1) + ' ' + y.toFixed(1) + ' Z" fill="' + color + '"/>';
    }
    return out;
  }
  // two slender figures holding hands, heads tilted toward each other
  function couple(x, y, s, color) {
    function P(px, py) { return (x + px * s).toFixed(1) + ' ' + (y + py * s).toFixed(1); }
    var him =
      '<circle cx="' + (x - 6.4 * s) + '" cy="' + (y - 36.2 * s) + '" r="' + 3.1 * s + '"/>' +
      '<path d="M' + P(-11, -30.6) + ' Q' + P(-6.4, -33) + ' ' + P(-1.8, -30.6) + ' L' + P(-2.6, -19) + ' L' + P(-3.4, 0) + ' L' + P(-5.4, 0) + ' L' + P(-6.4, -15) + ' L' + P(-7.4, 0) + ' L' + P(-9.4, 0) + ' L' + P(-10.2, -19) + ' Z"/>' +
      '<path d="M' + P(-11, -30) + ' Q' + P(-12.6, -22) + ' ' + P(-11.6, -15.5) + '" stroke="' + color + '" stroke-width="' + 1.6 * s + '" stroke-linecap="round" fill="none"/>' +
      '<path d="M' + P(-2.2, -29.6) + ' Q' + P(-0.6, -23) + ' ' + P(0.2, -18.6) + '" stroke="' + color + '" stroke-width="' + 1.6 * s + '" stroke-linecap="round" fill="none"/>';
    var her =
      '<circle cx="' + (x + 5.4 * s) + '" cy="' + (y - 33.4 * s) + '" r="' + 2.8 * s + '"/>' +
      '<path d="M' + P(3.2, -35.6) + ' Q' + P(8.6, -37.4) + ' ' + P(8.4, -32) + ' Q' + P(9.4, -27) + ' ' + P(10.6, -24) + ' L' + P(7.6, -25.4) + ' Z"/>' +
      '<path d="M' + P(2, -28.8) + ' Q' + P(5.4, -30.6) + ' ' + P(8.6, -28.8) + ' L' + P(7.4, -21.6) + ' Q' + P(10.8, -12) + ' ' + P(13, -3.2) + ' Q' + P(5.4, -1.2) + ' ' + P(-1.4, -3) + ' Q' + P(1.4, -12) + ' ' + P(3.4, -21.6) + ' Z"/>' +
      '<path d="M' + P(3.6, -3) + ' L' + P(3.4, 0) + ' M' + P(7.4, -3) + ' L' + P(7.8, 0) + '" stroke="' + color + '" stroke-width="' + 1.3 * s + '" stroke-linecap="round"/>' +
      '<path d="M' + P(2.4, -28) + ' Q' + P(1, -22.6) + ' ' + P(0.2, -18.6) + '" stroke="' + color + '" stroke-width="' + 1.4 * s + '" stroke-linecap="round" fill="none"/>';
    return '<g fill="' + color + '">' + him + her + '</g>';
  }
  function fireflies(w, h, y0, y1, n, seed) {
    var r = rng(seed), out = '';
    for (var i = 0; i < n; i++) out += '<circle cx="' + (r() * w).toFixed(1) + '" cy="' + (y0 + r() * (y1 - y0)).toFixed(1) + '" r="' + (1 + r() * 1.2).toFixed(2) + '" fill="#f6dcc2" class="tw" style="animation-duration:' + (3 + r() * 4).toFixed(1) + 's;animation-delay:-' + (r() * 6).toFixed(1) + 's"/>';
    return out;
  }
  function stars(w, h, n, seed, op) {
    var r = rng(seed), out = '';
    for (var i = 0; i < n; i++) out += '<circle cx="' + (r() * w).toFixed(1) + '" cy="' + (r() * h).toFixed(1) + '" r="' + (0.4 + r() * 0.9).toFixed(2) + '" fill="#fff" class="tw" style="animation-delay:-' + (r() * 5).toFixed(2) + 's;opacity:' + ((op || 0.7) * (0.3 + r() * 0.7)).toFixed(2) + '"/>';
    return out;
  }

  var SCENES = {
    home: function (w, h) {
      var mx = w * 0.7, my = h * 0.22, lake = h * 0.62, shore = h * 0.84, refl = '', rr = rng(17);
      for (var i = 0; i < 9; i++) {
        var ly = lake + 6 + i * (shore - lake - 20) / 9, lw = w * (0.09 - i * 0.006) * (0.7 + rr() * 0.6);
        refl += '<rect x="' + (mx - lw / 2 + (rr() - 0.5) * 8).toFixed(1) + '" y="' + ly.toFixed(1) + '" width="' + lw.toFixed(1) + '" height="1.6" rx=".8" fill="#f4eefa" class="tw" style="animation-duration:' + (2 + rr() * 2).toFixed(1) + 's;animation-delay:-' + (rr() * 3).toFixed(1) + 's"/>';
      }
      return '<defs>' + sky('s', [[0, '#0c0f26'], [0.32, '#1f2452'], [0.52, '#4e4a80'], [0.6, '#b98a9c']]) +
        sky('l', [[0, '#7d6a95'], [0.4, '#3d3a6a'], [1, '#1d1d3c']]) +
        '<radialGradient id="m" cx="0.5" cy="0.5" r="0.5"><stop offset="0" stop-color="#f1ecff" stop-opacity=".5"/><stop offset="1" stop-color="#f1ecff" stop-opacity="0"/></radialGradient>' +
        '<radialGradient id="hz" cx="0.5" cy="1" r="0.7"><stop offset="0" stop-color="#f0b2a2" stop-opacity=".55"/><stop offset="1" stop-color="#f0b2a2" stop-opacity="0"/></radialGradient></defs>' +
        '<rect width="' + w + '" height="' + h + '" fill="url(#s)"/>' + stars(w, h * 0.45, 80, 3, 0.9) +
        '<rect y="' + h * 0.3 + '" width="' + w + '" height="' + h * 0.3 + '" fill="url(#hz)"/>' +
        '<circle cx="' + mx + '" cy="' + my + '" r="' + w * 0.3 + '" fill="url(#m)"/><circle cx="' + mx + '" cy="' + my + '" r="' + w * 0.07 + '" fill="#f6f3fc"/>' +
        '<g class="drift"><ellipse cx="' + w * 0.22 + '" cy="' + h * 0.36 + '" rx="' + w * 0.34 + '" ry="' + h * 0.012 + '" fill="#c7b6d6" opacity=".22"/><ellipse cx="' + w * 0.86 + '" cy="' + h * 0.44 + '" rx="' + w * 0.28 + '" ry="' + h * 0.01 + '" fill="#e2b6b6" opacity=".2"/></g>' +
        '<path d="' + ridge(w, lake + 1, lake - h * 0.02, h * 0.09, 11, 6, true) + '" fill="#433d72"/>' +
        '<path d="' + ridge(w, lake + 1, lake + 1, h * 0.05, 29, 5) + '" fill="#2f2b5a"/>' +
        '<rect y="' + lake + '" width="' + w + '" height="' + (shore - lake + 20) + '" fill="url(#l)"/>' + refl +
        '<path d="' + ridge(w, h, shore, h * 0.05, 37, 4) + '" fill="#17172b"/>' +
        couple(w * 0.34, shore - h * 0.008, Math.max(1.2, w / 150), '#0b0b18') +
        fireflies(w, h, shore - h * 0.08, h * 0.97, 14, 8);
    },
    distance: function (w, h) {
      var isl = '';
      [[0.18, 0.5, 0.16], [0.52, 0.42, 0.2], [0.84, 0.55, 0.14]].forEach(function (p) {
        var x = w * p[0], y = h * p[1], s = w * p[2];
        isl += '<path d="M' + (x - s / 2) + ' ' + y + ' Q' + x + ' ' + (y + s * 0.9) + ' ' + (x + s / 2) + ' ' + y + ' Z" fill="#5d4d6b"/><rect x="' + (x - s / 2) + '" y="' + (y - s * 0.08) + '" width="' + s + '" height="' + s * 0.12 + '" rx="' + s * 0.06 + '" fill="#8fae8a"/>';
      });
      return '<defs>' + sky('s', [[0, '#3c3a63'], [0.6, '#9a7a92'], [1, '#e8b3a0']]) + '</defs><rect width="' + w + '" height="' + h + '" fill="url(#s)"/>' +
        '<circle cx="' + w * 0.75 + '" cy="' + h * 0.75 + '" r="' + w * 0.12 + '" fill="#f7d3bf" opacity=".7"/>' +
        '<path d="M' + w * 0.26 + ' ' + h * 0.45 + ' Q' + w * 0.35 + ' ' + h * 0.52 + ' ' + w * 0.42 + ' ' + h * 0.4 + '" stroke="#3a2c35" stroke-width="1.5" fill="none"/>' + isl;
    },
    lovehunt: function (w, h) {
      return '<defs>' + sky('s', [[0, '#a9cbd2'], [0.6, '#e9d9c8'], [1, '#e9d9c8']]) + '</defs><rect width="' + w + '" height="' + h + '" fill="url(#s)"/>' +
        '<rect y="' + h * 0.62 + '" width="' + w + '" height="' + h * 0.38 + '" fill="#5f8f95"/>' +
        '<path d="M0 ' + h * 0.66 + ' H' + w + '" stroke="#e6f1ef" stroke-opacity=".4"/>' +
        '<path d="' + ridge(w, h, h * 0.78, h * 0.12, 5, 3) + '" fill="#c9b08f"/>' +
        '<rect x="' + w * 0.72 + '" y="' + h * 0.3 + '" width="' + w * 0.05 + '" height="' + h * 0.36 + '" fill="#f4efe6"/><rect x="' + w * 0.72 + '" y="' + h * 0.4 + '" width="' + w * 0.05 + '" height="' + h * 0.05 + '" fill="#b5615b"/>' +
        '<path d="M' + w * 0.71 + ' ' + h * 0.3 + ' L' + w * 0.745 + ' ' + h * 0.24 + ' L' + w * 0.78 + ' ' + h * 0.3 + ' Z" fill="#b5615b"/>';
    },
    forest: function (w, h) {
      return '<defs>' + sky('s', [[0, '#1e3a36'], [0.7, '#5f8a73'], [1, '#a9c7a6']]) + '</defs><rect width="' + w + '" height="' + h + '" fill="url(#s)"/>' +
        pines(w, h * 0.7, 26, h * 0.35, '#3f6b5a', 1) + '<rect y="' + h * 0.62 + '" width="' + w + '" height="' + h * 0.1 + '" fill="#cfe3d2" opacity=".25"/>' +
        pines(w, h * 0.86, 18, h * 0.45, '#26463c', 2) + '<rect y="' + h * 0.84 + '" width="' + w + '" height="' + h * 0.16 + '" fill="#1b302a"/>' +
        '<circle cx="' + w * 0.5 + '" cy="' + h * 0.8 + '" r="3" fill="#f3f7d6"/><circle cx="' + w * 0.3 + '" cy="' + h * 0.68 + '" r="2" fill="#f3f7d6" opacity=".8"/><circle cx="' + w * 0.66 + '" cy="' + h * 0.73 + '" r="2" fill="#f3f7d6" opacity=".7"/>';
    },
    midnight: function (w, h) {
      var r = rng(9), b = '', x = 0;
      while (x < w) {
        var bw = w * (0.06 + r() * 0.08), bh = h * (0.25 + r() * 0.4);
        b += '<rect x="' + x.toFixed(1) + '" y="' + (h - bh).toFixed(1) + '" width="' + (bw + 1).toFixed(1) + '" height="' + bh.toFixed(1) + '" fill="#1b2140"/>';
        for (var k = 0; k < 3; k++) if (r() < 0.6) b += '<rect x="' + (x + bw * (0.2 + r() * 0.5)).toFixed(1) + '" y="' + (h - bh * (0.3 + r() * 0.6)).toFixed(1) + '" width="2.5" height="3.5" fill="#f1d9a6" opacity=".85"/>';
        x += bw;
      }
      return '<defs>' + sky('s', [[0, '#0d1026'], [1, '#3b3f6e']]) + '</defs><rect width="' + w + '" height="' + h + '" fill="url(#s)"/>' + stars(w, h * 0.5, 40, 7) +
        '<circle cx="' + w * 0.22 + '" cy="' + h * 0.25 + '" r="' + w * 0.06 + '" fill="#e9ebf7"/><circle cx="' + (w * 0.22 + w * 0.025) + '" cy="' + (h * 0.25 - w * 0.01) + '" r="' + w * 0.055 + '" fill="#1a1e3d"/>' +
        '<path d="' + ridge(w, h, h * 0.62, h * 0.12, 4, 9, true) + '" fill="#262c52"/>' + b;
    },
    secretroom: function (w, h) {
      return '<rect width="' + w + '" height="' + h + '" fill="#3b2a2c"/><rect y="' + h * 0.78 + '" width="' + w + '" height="' + h * 0.22 + '" fill="#2a1d1f"/>' +
        '<rect x="' + w * 0.12 + '" y="' + h * 0.18 + '" width="' + w * 0.22 + '" height="' + h * 0.42 + '" fill="#1d2440"/><circle cx="' + w * 0.2 + '" cy="' + h * 0.3 + '" r="' + h * 0.05 + '" fill="#eae6f5"/>' +
        '<path d="M' + w * 0.23 + ' ' + h * 0.18 + ' V' + h * 0.6 + ' M' + w * 0.12 + ' ' + h * 0.39 + ' H' + w * 0.34 + '" stroke="#3b2a2c" stroke-width="3"/>' +
        '<path d="M' + w * 0.55 + ' ' + h * 0.78 + ' V' + h * 0.36 + ' A' + w * 0.1 + ' ' + w * 0.1 + ' 0 0 1 ' + w * 0.75 + ' ' + h * 0.36 + ' V' + h * 0.78 + ' Z" fill="#6b4a3f"/><circle cx="' + w * 0.72 + '" cy="' + h * 0.58 + '" r="2.5" fill="#d9c7b4"/>' +
        '<rect x="' + w * 0.82 + '" y="' + h * 0.5 + '" width="' + w * 0.12 + '" height="' + h * 0.28 + '" fill="#523a33"/><rect x="' + w * 0.85 + '" y="' + h * 0.38 + '" width="' + w * 0.02 + '" height="' + h * 0.12 + '" fill="#d9c7b4"/>' +
        '<ellipse cx="' + w * 0.86 + '" cy="' + h * 0.37 + '" rx="' + w * 0.06 + '" ry="' + h * 0.12 + '" fill="#f6d9b0" opacity=".12"/>';
    },
    racing: function (w, h) {
      return '<defs>' + sky('s', [[0, '#5b6aa0'], [0.6, '#e5a79a'], [1, '#f3d0b4']]) + '</defs><rect width="' + w + '" height="' + h + '" fill="url(#s)"/>' +
        '<path d="' + ridge(w, h, h * 0.55, h * 0.12, 8, 5) + '" fill="#8a7aa0"/><path d="' + ridge(w, h, h * 0.66, h * 0.08, 13, 4) + '" fill="#6d8a7c"/>' +
        '<path d="M' + w * 0.1 + ' ' + h + ' C' + w * 0.45 + ' ' + h * 0.85 + ' ' + w * 0.2 + ' ' + h * 0.72 + ' ' + w * 0.58 + ' ' + h * 0.64 + ' L' + w * 0.62 + ' ' + h * 0.64 + ' C' + w * 0.36 + ' ' + h * 0.74 + ' ' + w * 0.66 + ' ' + h * 0.86 + ' ' + w * 0.5 + ' ' + h + ' Z" fill="#3d3b4f"/>' +
        '<path d="M' + w * 0.31 + ' ' + h + ' C' + w * 0.5 + ' ' + h * 0.85 + ' ' + w * 0.3 + ' ' + h * 0.73 + ' ' + w * 0.6 + ' ' + h * 0.64 + '" stroke="#f3efe6" stroke-dasharray="6 7" stroke-width="1.5" fill="none" opacity=".7"/>';
    },
    dreamhome: function (w, h) {
      var x = w * 0.58, y = h * 0.62, s = w * 0.16;
      return '<defs>' + sky('s', [[0, '#cfe0e4'], [1, '#f4e8dc']]) + '</defs><rect width="' + w + '" height="' + h + '" fill="url(#s)"/>' +
        '<path d="' + ridge(w, h, h * 0.64, h * 0.1, 21, 4) + '" fill="#a9c3a4"/>' +
        '<rect x="' + (x - s / 2) + '" y="' + (y - s * 0.55) + '" width="' + s + '" height="' + s * 0.55 + '" fill="#f6f1ea"/>' +
        '<path d="M' + (x - s * 0.62) + ' ' + (y - s * 0.5) + ' L' + x + ' ' + (y - s * 1.0) + ' L' + (x + s * 0.62) + ' ' + (y - s * 0.5) + ' Z" fill="#b86f5e"/>' +
        '<rect x="' + (x - s * 0.1) + '" y="' + (y - s * 0.3) + '" width="' + s * 0.2 + '" height="' + s * 0.3 + '" fill="#7a5a4c"/><rect x="' + (x + s * 0.22) + '" y="' + (y - s * 0.42) + '" width="' + s * 0.14 + '" height="' + s * 0.12 + '" fill="#e9d4a8"/>' +
        '<path d="' + ridge(w, h, h * 0.8, h * 0.06, 31, 3) + '" fill="#8eab8a"/>' + '<circle cx="' + w * 0.22 + '" cy="' + h * 0.68 + '" r="' + w * 0.05 + '" fill="#6f9470"/><rect x="' + (w * 0.215) + '" y="' + h * 0.7 + '" width="' + w * 0.01 + '" height="' + h * 0.06 + '" fill="#6b5244"/>';
    },
    flame: function (w, h) {
      return '<defs>' + sky('s', [[0, '#151a2c'], [1, '#3a3446']]) + '<radialGradient id="f" cx=".5" cy=".5" r=".5"><stop offset="0" stop-color="#ffcf9a" stop-opacity=".6"/><stop offset="1" stop-color="#ffcf9a" stop-opacity="0"/></radialGradient></defs>' +
        '<rect width="' + w + '" height="' + h + '" fill="url(#s)"/><circle cx="' + w * 0.5 + '" cy="' + h * 0.62 + '" r="' + h * 0.4 + '" fill="url(#f)"/>' +
        '<path d="M' + w * 0.5 + ' ' + h * 0.45 + ' C' + w * 0.56 + ' ' + h * 0.55 + ' ' + w * 0.54 + ' ' + h * 0.64 + ' ' + w * 0.5 + ' ' + h * 0.66 + ' C' + w * 0.46 + ' ' + h * 0.64 + ' ' + w * 0.45 + ' ' + h * 0.55 + ' ' + w * 0.5 + ' ' + h * 0.45 + ' Z" fill="#ffd9ae"/>' +
        '<rect x="' + w * 0.47 + '" y="' + h * 0.66 + '" width="' + w * 0.06 + '" height="' + h * 0.14 + '" rx="2" fill="#e9e1d6"/>';
    },
    maze: function (w, h) {
      var out = '<rect width="' + w + '" height="' + h + '" fill="#253a34"/>', r = rng(5), c = 14, cs = w / c;
      for (var i = 0; i < c; i++) for (var j = 0; j < Math.ceil(h / cs); j++) {
        if (r() < 0.5) out += '<rect x="' + (i * cs).toFixed(1) + '" y="' + (j * cs).toFixed(1) + '" width="' + (r() < 0.5 ? cs : 3) + '" height="' + (r() < 0.5 ? 3 : cs) + '" fill="#9fc0a6" opacity=".55"/>';
      }
      return out + '<circle cx="' + w * 0.78 + '" cy="' + h * 0.5 + '" r="5" fill="#f2c4c4"/>';
    },
    match: function (w, h) {
      var out = '<rect width="' + w + '" height="' + h + '" fill="#2a2840"/>', cols = ['#c98d9a', '#9db8d6', '#a9c3a4', '#d8c2e8', '#e9b8a0'], r = rng(4), s = h / 4;
      for (var i = 0; i < Math.ceil(w / s); i++) for (var j = 0; j < 4; j++) out += '<rect x="' + (i * s + 4) + '" y="' + (j * s + 4) + '" width="' + (s - 8) + '" height="' + (s - 8) + '" rx="' + s * 0.22 + '" fill="' + cols[Math.floor(r() * cols.length)] + '" opacity=".85"/>';
      return out;
    },
    run: function (w, h) {
      return '<defs>' + sky('s', [[0, '#8fb3cf'], [1, '#f2dcc8']]) + '</defs><rect width="' + w + '" height="' + h + '" fill="url(#s)"/>' +
        '<path d="' + ridge(w, h, h * 0.6, h * 0.12, 3, 5) + '" fill="#9aae9b"/><path d="M' + w * 0.35 + ' ' + h + ' L' + w * 0.49 + ' ' + h * 0.6 + ' L' + w * 0.51 + ' ' + h * 0.6 + ' L' + w * 0.65 + ' ' + h + ' Z" fill="#d9cbb8"/>' +
        couple(w * 0.5, h * 0.86, Math.max(1, w / 200), '#33344a');
    }
  };

  function svg(name, w, h) {
    var f = SCENES[name] || SCENES.home;
    return '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ' + w + ' ' + h + '" preserveAspectRatio="xMidYMid slice" width="100%" height="100%" aria-hidden="true">' + f(w, h) + '</svg>';
  }

  global.LoveArt = { svg: svg, has: function (n) { return !!SCENES[n]; } };
})(window);
