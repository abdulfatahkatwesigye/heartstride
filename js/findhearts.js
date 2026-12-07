/* ==========================================================================
   Heartstride - findhearts.js
   Find the Hidden Hearts: a calm, DOM/CSS-based hidden-object game. Each of
   the seven levels is its own little hand-built scene (garden, night sky,
   beach, meadow, cozy room, bedroom, celebration) made entirely of styled
   divs - gradients, border-radius, clip-path and box-shadow, no images -
   with small hearts tucked into it for Nadia to find and tap.

   Difficulty ramps by count, size, camouflage and interaction rather than
   speed: hearts get smaller, start hiding behind things (always with a
   visible edge), blend into patterns (always with a faint sheen/outline),
   and from level 5 some only appear after tapping a glimmering trigger or
   after finding a linked heart. Every heart keeps a >= 18px visual size and
   a >= 44px invisible tap target, wrong taps are completely free, and
   running out of time just offers an instant retry.

   Same module/API shape as heartdodge.js and keeptheflame.js, and the same
   freeze-fix discipline: anything that (re)starts a level or the timer
   clears every previous interval/timeout first (see clearTimers()).
   ========================================================================== */

(function (global) {
  'use strict';

  var GAME = 'findHearts';
  var MAX_LEVEL = 7;
  var TICK_MS = 200;

  var els = {};
  var bound = false;
  var G = null;            // per-level state (see prepareLevel)
  var timerId = null;      // the one countdown interval
  var timeouts = [];       // every delayed callback, so a restart can cancel them all
  var levelsReturnTo = 'play';

  // ------------------------------------------------------------------
  // Voice lines (short, warm, light - shown rarely, never on every find)
  // ------------------------------------------------------------------
  var INTRO_LINES = [
    'I hid a few little hearts in here for you.',
    'Take your time. Wrong taps are free. ❤'
  ];

  var FIND_LINES = [
    'Spotted. Of course you did.',
    'That one thought it was clever.',
    "Oh, you're quick.",
    'Found it. Show-off. 😄',
    'Sharp eyes. Noted.',
    "I knew you'd get that one.",
    'You make this look easy.',
    'Caught red-handed. Well, pink-handed.',
    'One more, safe with you.'
  ];

  var FIND_TOAST_CHANCE = 0.15;

  // ------------------------------------------------------------------
  // Small helpers
  // ------------------------------------------------------------------
  function $(id) { return document.getElementById(id); }
  function clamp(v, a, b) { return Math.max(a, Math.min(b, v)); }
  function clampLevel(n) { return clamp(Math.floor(n) || 1, 1, MAX_LEVEL); }
  function R(n) { return Math.round(n * 10) / 10; }
  function now() { return (global.performance && performance.now) ? performance.now() : Date.now(); }
  function pick(arr) { return arr[Math.floor(Math.random() * arr.length)]; }

  function seeded(seed) {
    var s = seed >>> 0;
    return function () {
      s = (s + 0x6D2B79F5) >>> 0;
      var t = s;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  // Same colour helper as heartdodge.js / keeptheflame.js.
  function shadeColor(hex, pct) {
    var f = parseInt(hex.slice(1), 16);
    var t = pct < 0 ? 0 : 255;
    var p = Math.abs(pct);
    var Rr = f >> 16, Gg = (f >> 8) & 0x00FF, B = f & 0x0000FF;
    var r = Math.round((t - Rr) * p) + Rr, g = Math.round((t - Gg) * p) + Gg, b = Math.round((t - B) * p) + B;
    return '#' + (0x1000000 + r * 0x10000 + g * 0x100 + b).toString(16).slice(1);
  }

  function hexA(hex, a) {
    var f = parseInt(hex.slice(1), 16);
    return 'rgba(' + (f >> 16) + ',' + ((f >> 8) & 255) + ',' + (f & 255) + ',' + a + ')';
  }

  // Glossy ball gradient - the DOM cousin of drawGlossyBadge().
  function ball(c) {
    return 'radial-gradient(circle at 36% 30%,' + shadeColor(c, 0.45) + ',' + c + ' 55%,' + shadeColor(c, -0.2) + ')';
  }

  // A real parametric heart, normalised into a square box (aspect kept).
  function buildHeartClip() {
    var N = 48, xs = [], ys = [], i, t;
    for (i = 0; i < N; i++) {
      t = i / N * Math.PI * 2;
      xs.push(16 * Math.pow(Math.sin(t), 3));
      ys.push(-(13 * Math.cos(t) - 5 * Math.cos(2 * t) - 2 * Math.cos(3 * t) - Math.cos(4 * t)));
    }
    var minX = Math.min.apply(null, xs), maxX = Math.max.apply(null, xs);
    var minY = Math.min.apply(null, ys), maxY = Math.max.apply(null, ys);
    var span = maxX - minX;
    var yOff = (100 - (maxY - minY) / span * 100) / 2;
    var pts = [];
    for (i = 0; i < N; i++) {
      pts.push(((xs[i] - minX) / span * 100).toFixed(1) + '% ' + ((ys[i] - minY) / span * 100 + yOff).toFixed(1) + '%');
    }
    return 'polygon(' + pts.join(',') + ')';
  }

  var HEART_CLIP = buildHeartClip();
  var STAR_CLIP = 'polygon(50% 0%,61% 35%,98% 35%,68% 57%,79% 91%,50% 70%,21% 91%,32% 57%,2% 35%,39% 35%)';
  var SPARK_CLIP = 'polygon(50% 0%,61% 39%,100% 50%,61% 61%,50% 100%,39% 61%,0% 50%,39% 39%)';

  // ------------------------------------------------------------------
  // Prefabs. Each returns { w, h, parts } in design px; parts are
  // absolutely positioned inside the item box. Items are scaled as a
  // whole by the scene scale factor S, so all relative geometry (and
  // therefore every "peeking out from behind" hiding spot) stays exact
  // on every screen size.
  // ------------------------------------------------------------------
  function P(x, y, w, h, css, cls) { return { x: x, y: y, w: w, h: h, css: css || '', cls: cls || '' }; }

  // Shared geometry for things that hang on a sagging string, so hearts
  // disguised as one of the bulbs/pennants can be anchored exactly.
  function sagPoint(w, n, i) {
    var t = (i + 0.5) / n;
    return { x: w * t, y: 8 + 22 * Math.sqrt(Math.max(0, 1 - Math.pow(2 * t - 1, 2))) };
  }
  var SAG_H = 44;
  function wirePart(w) { return P(0, -14, w, 44, 'border-radius:50%;border-bottom:1.5px solid rgba(110,60,90,.5)'); }

  var PF = {
    cloud: function (o) {
      var w = o.w || 110, h = w * 0.52, c = o.c || '#ffffff';
      var g = 'radial-gradient(circle at 45% 30%,#ffffff,' + c + ')';
      return { w: w, h: h, parts: [
        P(w * 0.14, h * 0.22, w * 0.4, h * 0.78, 'border-radius:50%;background:' + g),
        P(w * 0.38, 0, w * 0.44, h * 0.92, 'border-radius:50%;background:' + g),
        P(0, h * 0.48, w, h * 0.52, 'border-radius:999px;background:' + g + ';box-shadow:0 6px 12px rgba(80,40,90,.08)')
      ] };
    },

    sun: function (o) {
      var r = o.r || 80, c = o.c || '#ff9e6d';
      return { w: r, h: r, parts: [
        P(-r * 0.7, -r * 0.7, r * 2.4, r * 2.4, 'border-radius:50%;background:radial-gradient(circle,' + hexA(c, 0.45) + ',' + hexA(c, 0) + ' 62%)', 'fh-anim-glow'),
        P(0, 0, r, r, 'border-radius:50%;background:radial-gradient(circle at 40% 38%,#fffbe6,' + c + ' 60%,' + shadeColor(c, -0.1) + ');box-shadow:0 0 30px ' + hexA(c, 0.7))
      ] };
    },

    moon: function (o) {
      var r = o.r || 60;
      return { w: r, h: r, parts: [
        P(-r * 0.6, -r * 0.6, r * 2.2, r * 2.2, 'border-radius:50%;background:radial-gradient(circle,rgba(255,240,190,.4),rgba(255,240,190,0) 62%)', 'fh-anim-glow'),
        P(0, 0, r, r, 'border-radius:50%;background:radial-gradient(circle at 36% 34%,#fffdf2,#ffefb8 55%,#f3d07e);box-shadow:0 0 22px rgba(255,236,170,.65)'),
        P(r * 0.56, r * 0.26, r * 0.17, r * 0.17, 'border-radius:50%;background:rgba(210,165,90,.28)'),
        P(r * 0.28, r * 0.58, r * 0.13, r * 0.13, 'border-radius:50%;background:rgba(210,165,90,.24)'),
        P(r * 0.62, r * 0.64, r * 0.09, r * 0.09, 'border-radius:50%;background:rgba(210,165,90,.2)')
      ] };
    },

    star5: function (o) {
      var w = o.w || 14, c = o.c || '#ff9e6d';
      return { w: w, h: w, parts: [P(0, 0, w, w, 'background:radial-gradient(circle at 50% 45%,#fffbe8,' + c + ' 70%);clip-path:' + STAR_CLIP)] };
    },

    sparkle4: function (o) {
      var w = o.w || 16, c = o.c || '#fff6ef';
      return { w: w, h: w, parts: [P(0, 0, w, w, 'background:radial-gradient(circle,#ffffff,' + c + ' 60%);clip-path:' + SPARK_CLIP)] };
    },

    dot: function (o) {
      var w = o.w || 6, c = o.c || '#ffe27a';
      return { w: w, h: w, parts: [P(0, 0, w, w, 'border-radius:50%;background:' + c + (o.glow ? ';box-shadow:0 0 ' + R(w * 1.8) + 'px ' + R(w * 0.5) + 'px ' + hexA(c, 0.75) : ''))] };
    },

    petal: function (o) {
      var w = o.w || 10, c = o.c || '#ffb3c6';
      return { w: w, h: w * 0.7, parts: [P(0, 0, w, w * 0.7, 'border-radius:0 100% 0 100%;background:linear-gradient(135deg,' + shadeColor(c, 0.35) + ',' + c + ')')] };
    },

    bit: function (o) {
      var w = o.w || 6, c = o.c || '#ff5d8f';
      return { w: w, h: w * 1.6, parts: [P(0, 0, w, w * 1.6, 'border-radius:1.5px;background:' + c)] };
    },

    flower: function (o) {
      var r = o.r || 32, n = o.n || 5, c = o.c || '#ff8fb1', st = o.stem || 0, cc = o.cc || '#ff9e6d', parts = [];
      if (st) {
        parts.push(P(r / 2 - 1.5, r * 0.5, 3, st + r * 0.5, 'border-radius:2px;background:linear-gradient(90deg,#6fcf7f,#3a9a5c)'));
        parts.push(P(r / 2 + 1, r + st * 0.35, r * 0.45, r * 0.22, 'border-radius:0 100% 0 100%;background:linear-gradient(135deg,#9be3a4,#3fa66b);transform:rotate(-24deg);transform-origin:0 50%'));
      }
      var pw = r * (n > 6 ? 0.3 : 0.44), ph = r * 0.52, hi = shadeColor(c, 0.5), lo = shadeColor(c, -0.18);
      for (var i = 0; i < n; i++) {
        parts.push(P(r / 2 - pw / 2, r / 2 - ph / 2, pw, ph, 'border-radius:50% 50% 46% 46%;background:radial-gradient(circle at 50% 22%,' + hi + ',' + c + ' 58%,' + lo + ');transform:rotate(' + R(360 / n * i) + 'deg) translateY(-' + R(r * 0.27) + 'px)'));
      }
      if (!o.noCenter) parts.push(P(r * 0.34, r * 0.34, r * 0.32, r * 0.32, 'border-radius:50%;background:radial-gradient(circle at 35% 35%,#fff5cf,' + cc + ' 60%,' + shadeColor(cc, -0.2) + ')'));
      return { w: r, h: r + st, parts: parts };
    },

    grass: function (o) {
      var w = o.w || 40, h = o.h || 32, c = o.c || '#6fd08a', c2 = o.c2 || '#2f8f5a';
      return { w: w, h: h, parts: [P(0, 0, w, h, 'background:linear-gradient(0deg,' + c2 + ',' + c + ');clip-path:polygon(0 100%,10% 30%,22% 100%,30% 100%,44% 0,56% 100%,62% 100%,76% 18%,84% 100%,88% 100%,100% 40%,100% 100%)')] };
    },

    bush: function (o) {
      var w = o.w || 110, h = w * 0.66, g = ball(o.c || '#5cc27e');
      var parts = [
        P(0, h * 0.35, w * 0.5, h * 0.65, 'border-radius:50%;background:' + g),
        P(w * 0.5, h * 0.3, w * 0.5, h * 0.7, 'border-radius:50%;background:' + g),
        P(w * 0.18, 0, w * 0.6, h * 0.8, 'border-radius:50%;background:' + g),
        P(w * 0.08, h * 0.55, w * 0.84, h * 0.45, 'border-radius:50%;background:' + g + ';box-shadow:0 5px 8px rgba(40,60,40,.14)')
      ];
      if (o.dots) {
        [[0.3, 0.3], [0.62, 0.22], [0.2, 0.62], [0.78, 0.55], [0.5, 0.7]].forEach(function (d) {
          parts.push(P(w * d[0], h * d[1], 6, 6, 'border-radius:50%;background:' + ball(o.dots)));
        });
      }
      return { w: w, h: h, parts: parts };
    },

    tree: function (o) {
      var w = o.w || 110, h = w * 1.25, g = ball(o.c || '#5cc27e'), tr = o.trunk || '#9a6a4f';
      var parts = [
        P(w * 0.43, h * 0.5, w * 0.14, h * 0.5, 'border-radius:6px 6px 3px 3px;background:linear-gradient(90deg,' + shadeColor(tr, 0.15) + ',' + tr + ' 60%,' + shadeColor(tr, -0.2) + ')'),
        P(w * 0.05, h * 0.22, w * 0.5, h * 0.45, 'border-radius:50%;background:' + g),
        P(w * 0.45, h * 0.2, w * 0.5, h * 0.45, 'border-radius:50%;background:' + g),
        P(w * 0.18, 0, w * 0.64, h * 0.5, 'border-radius:50%;background:' + g),
        P(w * 0.12, h * 0.36, w * 0.76, h * 0.36, 'border-radius:50%;background:' + g)
      ];
      if (o.blossom) {
        [[0.25, 0.3], [0.42, 0.12], [0.6, 0.2], [0.75, 0.38], [0.3, 0.52], [0.55, 0.45], [0.7, 0.58], [0.16, 0.44], [0.5, 0.3], [0.84, 0.3]].forEach(function (d) {
          parts.push(P(w * d[0], h * d[1], 7, 7, 'border-radius:50%;background:' + ball(o.blossom)));
        });
      }
      return { w: w, h: h, parts: parts };
    },

    butterfly: function (o) {
      var w = o.w || 30, h = w * 0.8, c = o.c || '#c9a7ff', c2 = o.c2 || '#ff9ad4';
      var gl = 'radial-gradient(circle at 70% 70%,' + c2 + ',' + c + ')', gr = 'radial-gradient(circle at 30% 70%,' + c2 + ',' + c + ')';
      return { w: w, h: h, parts: [
        P(0, 0, w * 0.5, h * 0.6, 'border-radius:60% 40% 30% 70%;background:' + gl + ';transform-origin:100% 70%', 'fh-wing'),
        P(w * 0.5, 0, w * 0.5, h * 0.6, 'border-radius:40% 60% 70% 30%;background:' + gr + ';transform-origin:0 70%', 'fh-wing'),
        P(w * 0.12, h * 0.5, w * 0.38, h * 0.4, 'border-radius:50% 30% 60% 50%;background:' + gl + ';transform-origin:100% 20%', 'fh-wing'),
        P(w * 0.5, h * 0.5, w * 0.38, h * 0.4, 'border-radius:30% 50% 50% 60%;background:' + gr + ';transform-origin:0 20%', 'fh-wing'),
        P(w * 0.47, h * 0.12, w * 0.06, h * 0.76, 'border-radius:3px;background:#4a2a55')
      ] };
    },

    fence: function (o) {
      var n = o.n || 5, pw = 14, gap = 8, w = n * (pw + gap), h = o.h || 46, parts = [];
      for (var i = 0; i < n; i++) {
        parts.push(P(gap / 2 + i * (pw + gap), 0, pw, h, 'background:linear-gradient(90deg,#ffffff,#eedfd5);clip-path:polygon(50% 0,100% 16%,100% 100%,0 100%,0 16%)'));
      }
      parts.push(P(0, h * 0.3, w, 5, 'border-radius:3px;background:#f6ebe3;box-shadow:0 1px 2px rgba(0,0,0,.12)'));
      parts.push(P(0, h * 0.66, w, 5, 'border-radius:3px;background:#f6ebe3;box-shadow:0 1px 2px rgba(0,0,0,.12)'));
      return { w: w, h: h, parts: parts };
    },

    house: function (o) {
      var w = o.w || 70, h = w * 0.9, c = o.c || '#3a2660';
      return { w: w, h: h, parts: [
        P(w * 0.66, h * 0.1, w * 0.1, h * 0.22, 'background:' + shadeColor(c, -0.25)),
        P(w * 0.1, h * 0.42, w * 0.8, h * 0.58, 'border-radius:2px;background:' + c),
        P(0, 0, w, h * 0.46, 'background:' + shadeColor(c, -0.2) + ';clip-path:polygon(50% 0,100% 100%,0 100%)'),
        P(w * 0.22, h * 0.56, w * 0.2, h * 0.18, 'border-radius:2px;background:radial-gradient(circle,#fff1b8,#ffc85a);box-shadow:0 0 12px rgba(255,200,90,.8)', 'fh-anim-glow'),
        P(w * 0.56, h * 0.62, w * 0.18, h * 0.38, 'border-radius:6px 6px 0 0;background:' + shadeColor(c, -0.3))
      ] };
    },

    wave: function (o) {
      var w = o.w || 150;
      return { w: w, h: 10, parts: [P(0, 0, w, 10, 'opacity:.8;background:radial-gradient(ellipse at 50% 100%,rgba(255,255,255,.75) 0 38%,rgba(255,255,255,0) 42%) 0 0/26px 10px repeat-x')] };
    },

    boat: function (o) {
      var w = o.w || 46, h = w * 0.95;
      return { w: w, h: h, parts: [
        P(w * 0.48, 0, 2, h * 0.72, 'background:#8a5a44'),
        P(w * 0.52, h * 0.04, w * 0.4, h * 0.62, 'background:linear-gradient(90deg,#fff6ef,#ffe1e8);clip-path:polygon(0 0,100% 100%,0 100%)'),
        P(w * 0.1, h * 0.12, w * 0.36, h * 0.54, 'background:linear-gradient(90deg,#ffd1dc,#fff6ef);clip-path:polygon(100% 0,100% 100%,0 100%)'),
        P(0, h * 0.7, w, h * 0.26, 'background:linear-gradient(#e8447a,#b8325e);clip-path:polygon(0 0,100% 0,84% 100%,16% 100%)')
      ] };
    },

    umbrella: function (o) {
      var w = o.w || 96, h = w * 1.1, c = o.c || '#ff5d8f';
      return { w: w, h: h, parts: [
        P(w / 2 - 2, w * 0.46, 4, h - w * 0.46, 'border-radius:2px;background:linear-gradient(90deg,#fffaf5,#d8c2b0)'),
        P(0, 0, w, w * 0.5, 'border-radius:' + w + 'px ' + w + 'px 0 0;background:radial-gradient(circle at 50% 100%,rgba(0,0,0,0) 60%,rgba(0,0,0,.07)),repeating-conic-gradient(from -90deg at 50% 100%,' + c + ' 0 22.5deg,#fff6ef 22.5deg 45deg)'),
        P(w / 2 - 3, -4, 6, 6, 'border-radius:50%;background:#fff6ef')
      ] };
    },

    towel: function (o) {
      var w = o.w || 120, h = o.h || 58;
      return { w: w, h: h, parts: [P(0, 0, w, h, 'border-radius:5px;background:repeating-linear-gradient(90deg,#ff8fb1 0 12px,#fff6ef 12px 20px,#ff9e6d 20px 26px,#fff6ef 26px 34px);box-shadow:0 5px 10px rgba(120,70,40,.14)')] };
    },

    shell: function (o) {
      var w = o.w || 26, h = w * 0.92, c = o.c || '#ffc9d6', c2 = shadeColor(c, -0.12);
      return { w: w, h: h, parts: [
        P(0, 0, w, h * 0.84, 'background:repeating-conic-gradient(from -80deg at 50% 100%,' + c + ' 0 10deg,' + c2 + ' 10deg 20deg);clip-path:polygon(50% 100%,0 42%,6% 20%,24% 5%,50% 0,76% 5%,94% 20%,100% 42%)'),
        P(w * 0.34, h * 0.76, w * 0.32, h * 0.22, 'border-radius:3px;background:' + c2)
      ] };
    },

    starfish: function (o) {
      var w = o.w || 26, c = o.c || '#ff9f6b';
      return { w: w, h: w, parts: [P(0, 0, w, w, 'background:radial-gradient(circle,#ffd9b8,' + c + ' 70%);clip-path:' + STAR_CLIP)] };
    },

    sandcastle: function (o) {
      var w = o.w || 72, h = w * 0.95, s = '#f0cf8f', s2 = '#d9b06a';
      var cren = 'clip-path:polygon(0 0,22% 0,22% 12%,39% 12%,39% 0,61% 0,61% 12%,78% 12%,78% 0,100% 0,100% 100%,0 100%)';
      function tw(x, y, ww, hh) { return P(x, y, ww, hh, 'background:linear-gradient(90deg,' + s + ',' + s2 + ');' + cren); }
      return { w: w, h: h, parts: [
        P(w * 0.5 - 0.75, 0, 1.5, h * 0.24, 'background:#8a5a44'),
        P(w * 0.5 + 0.75, 0, w * 0.18, h * 0.11, 'background:#ff5d8f;clip-path:polygon(0 0,100% 50%,0 100%)'),
        tw(w * 0.34, h * 0.2, w * 0.32, h * 0.5),
        tw(0, h * 0.36, w * 0.3, h * 0.4),
        tw(w * 0.7, h * 0.36, w * 0.3, h * 0.4),
        P(0, h * 0.62, w, h * 0.38, 'border-radius:4px 4px 2px 2px;background:linear-gradient(90deg,' + s + ',' + s2 + ')'),
        P(w * 0.42, h * 0.74, w * 0.16, h * 0.26, 'border-radius:999px 999px 0 0;background:#b98a4d')
      ] };
    },

    beachball: function (o) {
      var r = o.r || 44;
      return { w: r, h: r, parts: [P(0, 0, r, r, 'border-radius:50%;background:radial-gradient(circle at 34% 30%,rgba(255,255,255,.75),rgba(255,255,255,0) 38%),conic-gradient(from 20deg,#ff5d8f 0 60deg,#fff6ef 0 120deg,#7fd4ff 0 180deg,#fff6ef 0 240deg,#ff9e6d 0 300deg,#fff6ef 0);box-shadow:0 5px 8px rgba(120,70,40,.18)')] };
    },

    bucket: function (o) {
      var w = o.w || 38, h = w;
      return { w: w, h: h, parts: [
        P(w * 0.12, 0, w * 0.76, h * 0.5, 'border:2px solid #4f8fc0;border-bottom:none;border-radius:50% 50% 0 0/100% 100% 0 0'),
        P(0, h * 0.3, w, h * 0.7, 'background:linear-gradient(90deg,#8fdcff,#4aa8dc);clip-path:polygon(0 0,100% 0,86% 100%,14% 100%)'),
        P(0, h * 0.28, w, 4, 'border-radius:2px;background:#c4ecff')
      ] };
    },

    seagull: function (o) {
      var w = o.w || 28, h = w * 0.34;
      return { w: w, h: h, parts: [
        P(0, 0, w * 0.54, h, 'border-top:2.5px solid #fffaf5;border-radius:50% 50% 0 0/100% 100% 0 0;transform:rotate(10deg)'),
        P(w * 0.46, 0, w * 0.54, h, 'border-top:2.5px solid #fffaf5;border-radius:50% 50% 0 0/100% 100% 0 0;transform:rotate(-10deg)')
      ] };
    },

    mushroom: function (o) {
      var w = o.w || 44, c = o.c || '#ff6b8a';
      function spot(x, y, r) { return 'radial-gradient(circle at ' + x + '% ' + y + '%,#fff 0 ' + R(w * r) + 'px,rgba(255,255,255,0) ' + R(w * r + 0.8) + 'px)'; }
      return { w: w, h: w, parts: [
        P(w * 0.3, w * 0.42, w * 0.4, w * 0.58, 'border-radius:40% 40% 30% 30%;background:linear-gradient(90deg,#fffaf2,#ead7c4)'),
        P(0, 0, w, w * 0.55, 'border-radius:50% 50% 14% 14%/100% 100% 20% 20%;background:' + spot(28, 45, 0.07) + ',' + spot(62, 30, 0.09) + ',' + spot(80, 62, 0.05) + ',linear-gradient(180deg,' + c + ',' + shadeColor(c, -0.2) + ');box-shadow:0 3px 5px rgba(60,40,40,.15)')
      ] };
    },

    window: function (o) {
      var w = o.w || 120, h = o.h || 140, fr = '#fff6ef', f = 8;
      var sky = 'radial-gradient(circle at 22% 70%,#fff 0 1px,rgba(255,255,255,0) 1.6px),radial-gradient(circle at 70% 18%,#fff 0 1.2px,rgba(255,255,255,0) 1.8px),radial-gradient(circle at 45% 60%,#fff 0 1px,rgba(255,255,255,0) 1.6px),radial-gradient(circle at 82% 78%,#fff 0 1px,rgba(255,255,255,0) 1.6px),radial-gradient(circle at 30% 86%,#fff 0 1px,rgba(255,255,255,0) 1.6px),linear-gradient(180deg,#26215e,#5a3f8f 70%,#9a5f9a)';
      var parts = [
        P(0, 0, w, h, 'border-radius:' + R(w / 2) + 'px ' + R(w / 2) + 'px 6px 6px;background:' + fr + ';box-shadow:0 6px 14px rgba(90,40,70,.18)'),
        P(f, f, w - 2 * f, h - 2 * f, 'border-radius:' + R(w / 2 - f) + 'px ' + R(w / 2 - f) + 'px 3px 3px;background:' + sky)
      ];
      if (o.moon) parts.push(P(w * 0.2, h * 0.22, w * 0.2, w * 0.2, 'border-radius:50%;background:radial-gradient(circle at 38% 35%,#fffdf0,#ffe9a8);box-shadow:0 0 12px rgba(255,236,170,.7)'));
      parts.push(P(w / 2 - 2.5, f, 5, h - 2 * f, 'background:' + fr));
      parts.push(P(f, h * 0.52, w - 2 * f, 5, 'background:' + fr));
      parts.push(P(-6, h - 6, w + 12, 10, 'border-radius:4px;background:' + shadeColor(fr, -0.08) + ';box-shadow:0 3px 6px rgba(90,40,70,.15)'));
      return { w: w, h: h, parts: parts };
    },

    curtain: function (o) {
      var w = o.w || 36, h = o.h || 170, c = o.c || '#ff9ab8';
      var br = o.side === 'r' ? '6px 6px 12% 40%' : '6px 6px 40% 12%';
      return { w: w, h: h, parts: [
        P(0, 0, w, h, 'border-radius:' + br + ';background:repeating-linear-gradient(90deg,' + c + ' 0 7px,' + shadeColor(c, -0.1) + ' 7px 12px);box-shadow:0 6px 12px rgba(90,40,70,.15)'),
        P(-2, h * 0.55, w + 4, 6, 'border-radius:3px;background:' + shadeColor(c, -0.25))
      ] };
    },

    frame: function (o) {
      var w = o.w || 76, h = o.h || 60, fr = o.c || '#d9a441';
      return { w: w, h: h, parts: [
        P(0, 0, w, h, 'border-radius:4px;background:linear-gradient(135deg,' + shadeColor(fr, 0.35) + ',' + fr + ' 50%,' + shadeColor(fr, -0.2) + ');box-shadow:0 5px 10px rgba(90,40,70,.2)'),
        P(6, 6, w - 12, h - 12, 'border-radius:2px;background:linear-gradient(180deg,#bfe6ff 0%,#ffe0e8 60%,#9ed99a 61%,#6fbf7a 100%)'),
        P(w * 0.12, h * 0.44, w * 0.4, h * 0.3, 'border-radius:50% 50% 0 0;background:#8fd08a'),
        P(w * 0.46, h * 0.5, w * 0.42, h * 0.24, 'border-radius:50% 50% 0 0;background:#7cc47c')
      ] };
    },

    clock: function (o) {
      var w = o.w || 40;
      return { w: w, h: w, parts: [
        P(0, 0, w, w, 'border-radius:50%;background:radial-gradient(circle,#fffaf5 60%,#e9d3c5 62%,#caa58e);box-shadow:0 4px 8px rgba(90,40,70,.18)'),
        P(w / 2 - 1, w * 0.2, 2, w * 0.3, 'border-radius:1px;background:#5c4a68;transform-origin:50% 100%;transform:rotate(25deg)'),
        P(w / 2 - 1, w * 0.28, 2, w * 0.22, 'border-radius:1px;background:#5c4a68;transform-origin:50% 100%;transform:rotate(-70deg)'),
        P(w / 2 - 2, w / 2 - 2, 4, 4, 'border-radius:50%;background:#e8447a')
      ] };
    },

    shelf: function (o) {
      var w = o.w || 96, h = o.h || 120, wd = o.c || '#c98f6b', parts = [
        P(0, 0, w, h, 'border-radius:4px;background:linear-gradient(90deg,' + shadeColor(wd, 0.1) + ',' + wd + ');box-shadow:0 6px 12px rgba(90,40,50,.2)'),
        P(5, 5, w - 10, h - 10, 'background:' + shadeColor(wd, -0.35))
      ];
      var cols = ['#ff8fb1', '#c9a7ff', '#7fd4ff', '#ff9e6d', '#ff9f6b', '#9be3b0'];
      function books(x0, x1, bottom, maxH, seed) {
        var x = x0, i = seed;
        while (true) {
          var bw = 6 + ((i * 7) % 5), bh = maxH * (0.72 + ((i * 13) % 4) * 0.07);
          if (x + bw > x1) break;
          var c = cols[i % cols.length];
          parts.push(P(x, bottom - bh, bw, bh, 'border-radius:1px;background:linear-gradient(90deg,' + shadeColor(c, 0.15) + ',' + c + ')'));
          x += bw + 1; i++;
        }
      }
      books(7, w * 0.9, h * 0.36, h * 0.36 - 9, 0);
      books(7, w * 0.55, h * 0.68, h * 0.32 - 9, 3);
      books(w * 0.3, w - 7, h - 5, h * 0.29 - 6, 1);
      parts.push(P(3, h * 0.36, w - 6, 5, 'background:' + shadeColor(wd, 0.15)));
      parts.push(P(3, h * 0.68, w - 6, 5, 'background:' + shadeColor(wd, 0.15)));
      return { w: w, h: h, parts: parts };
    },

    sofa: function (o) {
      var w = o.w || 230, h = w * 0.46, c = o.c || '#b89cf0';
      function g(a) { return 'linear-gradient(180deg,' + shadeColor(c, a) + ',' + c + ')'; }
      return { w: w, h: h, parts: [
        P(w * 0.08, 0, w * 0.84, h * 0.62, 'border-radius:26px 26px 8px 8px;background:' + g(0.18) + ';box-shadow:inset 0 -6px 10px rgba(0,0,0,.08)'),
        P(w * 0.06, h * 0.5, w * 0.88, h * 0.3, 'border-radius:10px;background:' + g(0.1) + ';box-shadow:0 4px 8px rgba(60,20,60,.15)'),
        P(0, h * 0.36, w * 0.13, h * 0.5, 'border-radius:14px 14px 8px 8px;background:' + g(0.05)),
        P(w * 0.87, h * 0.36, w * 0.13, h * 0.5, 'border-radius:14px 14px 8px 8px;background:' + g(0.05)),
        P(w * 0.1, h * 0.84, 8, h * 0.16, 'border-radius:0 0 3px 3px;background:#7a5040'),
        P(w * 0.9 - 8, h * 0.84, 8, h * 0.16, 'border-radius:0 0 3px 3px;background:#7a5040')
      ] };
    },

    cushion: function (o) {
      var w = o.w || 54, h = w * 0.85, c = o.c || '#ff9ab8';
      var pat = o.pat === 'stripes' ? 'repeating-linear-gradient(90deg,rgba(255,255,255,.28) 0 5px,rgba(255,255,255,0) 5px 11px),' :
        (o.pat === 'dots' ? 'radial-gradient(rgba(255,255,255,.55) 1.5px,rgba(255,255,255,0) 2px) 0 0/9px 9px,' : '');
      return { w: w, h: h, parts: [P(0, 0, w, h, 'border-radius:38%;background:' + pat + 'radial-gradient(circle at 38% 32%,' + shadeColor(c, 0.35) + ',' + c + ' 60%,' + shadeColor(c, -0.15) + ');box-shadow:inset 0 -4px 7px rgba(0,0,0,.12),0 3px 6px rgba(60,20,60,.14)')] };
    },

    lamp: function (o) {
      var h = o.h || 170, w = 64;
      return { w: w, h: h, parts: [
        P(-w * 0.9, -h * 0.1, w * 2.8, h * 0.9, 'border-radius:50%;background:radial-gradient(ellipse at 50% 22%,rgba(255,226,150,.7),rgba(255,226,150,0) 62%)', 'fh-lamp-glow'),
        P(w / 2 - 2, h * 0.3, 4, h * 0.66, 'background:linear-gradient(90deg,#e6c8a0,#a88460)'),
        P(w * 0.18, h * 0.94, w * 0.64, h * 0.06, 'border-radius:50% 50% 4px 4px;background:#a88460'),
        P(0, 0, w, h * 0.32, 'background:linear-gradient(180deg,#ffe6c9,#f5c08e);clip-path:polygon(22% 0,78% 0,100% 100%,0 100%)', 'fh-lamp-shade')
      ] };
    },

    plant: function (o) {
      var w = o.w || 64, h = o.h || 96, parts = [];
      [[-50, 0.9], [-25, 1], [0, 1.05], [25, 1], [50, 0.9], [-38, 0.7], [38, 0.7]].forEach(function (l) {
        parts.push(P(w / 2 - w * 0.13, h * 0.62 - h * 0.55 * l[1], w * 0.26, h * 0.55 * l[1], 'border-radius:50% 50% 50% 50%/70% 70% 30% 30%;background:linear-gradient(90deg,#8fdc9a,#3a9a5c);transform-origin:50% 100%;transform:rotate(' + l[0] + 'deg)'));
      });
      parts.push(P(w * 0.18, h * 0.6, w * 0.64, h * 0.4, 'background:linear-gradient(90deg,#f0a07a,#d9774f);clip-path:polygon(0 0,100% 0,86% 100%,14% 100%)'));
      parts.push(P(w * 0.14, h * 0.58, w * 0.72, h * 0.08, 'border-radius:3px;background:#f6b08f'));
      return { w: w, h: h, parts: parts };
    },

    cat: function (o) {
      var w = o.w || 78, h = w * 0.56, c = o.c || '#f2a65a', d = shadeColor(c, -0.18), hi = shadeColor(c, 0.3);
      return { w: w, h: h, parts: [
        P(w * 0.02, h * 0.6, w * 0.5, h * 0.18, 'border-radius:999px;background:' + d + ';transform:rotate(-8deg)'),
        P(w * 0.12, h * 0.28, w * 0.66, h * 0.72, 'border-radius:50% 50% 45% 45%/60% 60% 40% 40%;background:radial-gradient(circle at 40% 30%,' + hi + ',' + c + ' 60%,' + d + ');transform-origin:50% 100%', 'fh-anim-breathe'),
        P(w * 0.62, h * 0.06, w * 0.12, w * 0.13, 'background:' + d + ';clip-path:polygon(0 100%,40% 0,100% 100%)'),
        P(w * 0.8, h * 0.06, w * 0.12, w * 0.13, 'background:' + d + ';clip-path:polygon(0 100%,60% 0,100% 100%)'),
        P(w * 0.6, h * 0.18, w * 0.36, w * 0.32, 'border-radius:50%;background:radial-gradient(circle at 40% 35%,' + hi + ',' + c + ')'),
        P(w * 0.67, h * 0.44, w * 0.08, 3, 'border-bottom:1.5px solid #5c3a2a;border-radius:0 0 6px 6px'),
        P(w * 0.8, h * 0.44, w * 0.08, 3, 'border-bottom:1.5px solid #5c3a2a;border-radius:0 0 6px 6px')
      ] };
    },

    rug: function (o) {
      var w = o.w || 240, h = o.h || 70;
      return { w: w, h: h, parts: [P(0, 0, w, h, 'border-radius:50%;background:' + (o.bg || 'repeating-radial-gradient(ellipse at center,#ffd1dc 0 8px,#ffb3c6 8px 12px,#fff0f4 12px 20px)') + ';box-shadow:0 4px 10px rgba(90,40,50,.12)')] };
    },

    books: function (o) {
      var w = o.w || 54, h = w * 0.52;
      return { w: w, h: h, parts: [
        P(0, h * 0.66, w, h * 0.34, 'border-radius:2px;background:linear-gradient(180deg,#8fdcff,#5ab8e6);box-shadow:inset 0 -2px 0 #fff6ef'),
        P(w * 0.08, h * 0.33, w * 0.84, h * 0.34, 'border-radius:2px;background:linear-gradient(180deg,#ffa3bf,#ff7fa6);box-shadow:inset 0 -2px 0 #fff6ef'),
        P(w * 0.02, 0, w * 0.88, h * 0.34, 'border-radius:2px;background:linear-gradient(180deg,#ffc2b0,#ff9e6d);box-shadow:inset 0 -2px 0 #fff6ef')
      ] };
    },

    fairy: function (o) {
      var w = o.w || 320, n = o.n || 11, skip = o.skip || [], parts = [wirePart(w)];
      var cols = ['#ffe27a', '#ffd0a0'];
      for (var i = 0; i < n; i++) {
        if (skip.indexOf(i) !== -1) continue;
        var b = sagPoint(w, n, i), c = cols[i % 2];
        parts.push(P(b.x - 5.5, b.y, 11, 14, 'border-radius:50% 50% 50% 50%/40% 40% 60% 60%;background:radial-gradient(circle at 40% 35%,#fffbe0,' + c + ' 70%);box-shadow:0 0 9px 2px ' + hexA(c, 0.7) + ';animation-delay:' + R(-(i * 0.37) % 2.4) + 's', 'fh-bulb'));
      }
      return { w: w, h: SAG_H, parts: parts };
    },

    bunting: function (o) {
      var w = o.w || 330, n = o.n || 9, skip = o.skip || [], parts = [wirePart(w)];
      var cols = ['#ff5d8f', '#ff9e6d', '#c9a7ff', '#7fd4ff'];
      for (var i = 0; i < n; i++) {
        if (skip.indexOf(i) !== -1) continue;
        var b = sagPoint(w, n, i), c = cols[i % cols.length];
        parts.push(P(b.x - 11, b.y - 1, 22, 24, 'background:linear-gradient(180deg,' + shadeColor(c, 0.2) + ',' + c + ');clip-path:polygon(0 0,100% 0,50% 100%)'));
      }
      return { w: w, h: SAG_H, parts: parts };
    },

    mirror: function (o) {
      var w = o.w || 74, h = o.h || 100;
      return { w: w, h: h, parts: [
        P(0, 0, w, h, 'border-radius:50%;background:linear-gradient(135deg,#ffe6a8,#d9a441 50%,#b9832f);box-shadow:0 6px 12px rgba(90,40,70,.2)'),
        P(6, 6, w - 12, h - 12, 'border-radius:50%;background:linear-gradient(160deg,#f5eeff 0%,#dfd3f8 45%,#cbbaf1 100%)'),
        P(w * 0.24, h * 0.14, w * 0.1, h * 0.46, 'border-radius:999px;background:rgba(255,255,255,.55);transform:rotate(24deg)'),
        P(w * 0.4, h * 0.1, w * 0.05, h * 0.28, 'border-radius:999px;background:rgba(255,255,255,.4);transform:rotate(24deg)')
      ] };
    },

    bed: function (o) {
      var w = o.w || 260, h = o.h || 140;
      return { w: w, h: h, parts: [
        P(w * 0.04, 0, w * 0.92, h * 0.55, 'border-radius:40px 40px 6px 6px;background:linear-gradient(180deg,#fff6ef,#f0dcea);box-shadow:inset 0 0 0 5px #e9c6dc,0 6px 12px rgba(90,40,70,.15)'),
        P(0, h * 0.38, w, h * 0.34, 'border-radius:12px;background:linear-gradient(180deg,#ffffff,#f3e6f0)'),
        P(-4, h * 0.5, w + 8, h * 0.42, 'border-radius:10px 10px 16px 16px;background:repeating-conic-gradient(#ffc2d4 0 25%,#efe2ff 0 50%) 0 0/28px 28px;box-shadow:inset 0 3px 0 rgba(255,255,255,.6),0 6px 10px rgba(90,40,70,.18)'),
        P(w * 0.04, h * 0.92, 10, h * 0.08, 'border-radius:0 0 3px 3px;background:#b98a6d'),
        P(w * 0.96 - 10, h * 0.92, 10, h * 0.08, 'border-radius:0 0 3px 3px;background:#b98a6d')
      ] };
    },

    pillow: function (o) {
      var w = o.w || 70, h = w * 0.55, c = o.c || '#fff6ef';
      return { w: w, h: h, parts: [P(0, 0, w, h, 'border-radius:40%;background:radial-gradient(circle at 40% 35%,#ffffff,' + c + ' 65%,' + shadeColor(c, -0.1) + ');box-shadow:inset 0 -4px 6px rgba(120,80,120,.12),0 3px 5px rgba(90,40,70,.12)')] };
    },

    teddy: function (o) {
      var w = o.w || 56, h = w * 1.15, c = o.c || '#c98b5a';
      var g = 'radial-gradient(circle at 40% 35%,' + shadeColor(c, 0.35) + ',' + c + ' 65%,' + shadeColor(c, -0.15) + ')';
      return { w: w, h: h, parts: [
        P(w * 0.1, h * 0.02, w * 0.26, w * 0.26, 'border-radius:50%;background:' + g),
        P(w * 0.64, h * 0.02, w * 0.26, w * 0.26, 'border-radius:50%;background:' + g),
        P(0, h * 0.52, w * 0.3, w * 0.2, 'border-radius:999px;background:' + g + ';transform:rotate(30deg)'),
        P(w * 0.7, h * 0.52, w * 0.3, w * 0.2, 'border-radius:999px;background:' + g + ';transform:rotate(-30deg)'),
        P(w * 0.14, h * 0.45, w * 0.72, h * 0.55, 'border-radius:50% 50% 42% 42%;background:' + g),
        P(w * 0.08, h * 0.86, w * 0.32, w * 0.2, 'border-radius:50%;background:' + g),
        P(w * 0.6, h * 0.86, w * 0.32, w * 0.2, 'border-radius:50%;background:' + g),
        P(w * 0.2, h * 0.06, w * 0.6, w * 0.56, 'border-radius:50%;background:' + g),
        P(w * 0.38, h * 0.3, w * 0.24, w * 0.17, 'border-radius:50%;background:' + shadeColor(c, 0.55)),
        P(w * 0.46, h * 0.31, w * 0.08, w * 0.06, 'border-radius:50%;background:#3b2530'),
        P(w * 0.33, h * 0.2, w * 0.07, w * 0.07, 'border-radius:50%;background:#3b2530'),
        P(w * 0.6, h * 0.2, w * 0.07, w * 0.07, 'border-radius:50%;background:#3b2530')
      ] };
    },

    slippers: function (o) {
      var w = o.w || 60, h = w * 0.5, c = o.c || '#ffb3c6';
      var g = 'radial-gradient(ellipse at 50% 28%,#fff6ef 0 26%,' + c + ' 30%,' + shadeColor(c, -0.12) + ')';
      return { w: w, h: h, parts: [
        P(0, h * 0.2, w * 0.46, h * 0.8, 'border-radius:50%;background:' + g + ';box-shadow:0 3px 5px rgba(90,40,70,.15)'),
        P(w * 0.54, 0, w * 0.46, h * 0.8, 'border-radius:50%;background:' + g + ';box-shadow:0 3px 5px rgba(90,40,70,.15)')
      ] };
    },

    nightstand: function (o) {
      var w = o.w || 52, h = w;
      return { w: w, h: h, parts: [
        P(w * 0.08, h * 0.9, 5, h * 0.1, 'background:#b98a6d'),
        P(w * 0.92 - 5, h * 0.9, 5, h * 0.1, 'background:#b98a6d'),
        P(w * 0.04, h * 0.12, w * 0.92, h * 0.8, 'border-radius:4px;background:linear-gradient(90deg,#fff6ef,#f0dfe8);box-shadow:0 4px 8px rgba(90,40,70,.15)'),
        P(0, h * 0.06, w, h * 0.1, 'border-radius:3px;background:#fffaf5'),
        P(w * 0.14, h * 0.42, w * 0.72, 1.5, 'background:rgba(150,110,130,.35)'),
        P(w * 0.46, h * 0.58, w * 0.08, w * 0.08, 'border-radius:50%;background:#e0a63c'),
        P(w * 0.3, -h * 0.16, w * 0.24, h * 0.24, 'border-radius:4px;background:linear-gradient(90deg,rgba(255,255,255,.75),rgba(255,177,153,.5))'),
        P(w * 0.38, -h * 0.3, w * 0.08, h * 0.14, 'border-radius:50% 50% 50% 50%/60% 60% 40% 40%;background:radial-gradient(circle at 50% 70%,#fff6d0,#ff9e6d 45%,#ff8a5b);box-shadow:0 0 8px 2px rgba(255,190,90,.6)', 'fh-flame fh-flame--on')
      ] };
    },

    wshelf: function (o) {
      var w = o.w || 84, h = 34;
      return { w: w, h: h, parts: [
        P(w * 0.12, h - 4, 6, 10, 'background:#e6cdb8;clip-path:polygon(0 0,100% 0,0 100%)'),
        P(w * 0.88 - 6, h - 4, 6, 10, 'background:#e6cdb8;clip-path:polygon(0 0,100% 0,100% 100%)'),
        P(0, h - 6, w, 6, 'border-radius:3px;background:linear-gradient(180deg,#fffaf5,#ead7c8);box-shadow:0 3px 6px rgba(90,40,70,.15)'),
        P(4, h - 26, 16, 20, 'border-radius:5px;background:linear-gradient(90deg,rgba(255,255,255,.7),rgba(201,167,255,.45));box-shadow:inset 0 0 0 1.5px rgba(255,255,255,.8)'),
        P(5, h - 29, 14, 4, 'border-radius:2px;background:#ff9ab8'),
        P(24, h - 20, 12, 14, 'border-radius:40% 40% 30% 30%;background:linear-gradient(90deg,#8fdcff,#4aa8dc)'),
        P(29, h - 34, 2, 14, 'background:#3fa66b'),
        P(25, h - 40, 10, 10, 'border-radius:50%;background:' + ball('#ff9e6d')),
        P(38, h - 24, 6, 18, 'border-radius:1px;background:#c9a7ff;transform:rotate(12deg);transform-origin:0 100%')
      ] };
    },

    banner: function (o) {
      var w = o.w || 200, h = o.h || 40, c = o.c || '#ff8fb1', d = shadeColor(c, -0.2);
      return { w: w, h: h, parts: [
        P(-14, h * 0.25, 40, h * 0.7, 'background:' + d + ';clip-path:polygon(0 0,100% 0,100% 100%,0 100%,30% 50%)'),
        P(w - 26, h * 0.25, 40, h * 0.7, 'background:' + d + ';clip-path:polygon(0 0,100% 0,70% 50%,100% 100%,0 100%)'),
        P(0, 0, w, h, 'border-radius:6px;background:radial-gradient(rgba(255,255,255,.4) 1.4px,rgba(255,255,255,0) 2px) 0 0/10px 10px,linear-gradient(180deg,' + shadeColor(c, 0.2) + ',' + c + ');box-shadow:0 5px 10px rgba(120,50,70,.18)'),
        P(w * 0.1, h * 0.42, w * 0.28, h * 0.16, 'border-radius:999px;background:rgba(255,255,255,.8)'),
        P(w * 0.62, h * 0.42, w * 0.28, h * 0.16, 'border-radius:999px;background:rgba(255,255,255,.8)')
      ] };
    },

    balloon: function (o) {
      var w = o.w || 44, str = o.str || 60, c = o.c || '#ff5d8f';
      var bh = o.stringOnly ? w : w * 1.2, h = bh + str, parts = [];
      parts.push(P(w / 2 - 0.75, o.stringOnly ? bh * 0.9 : bh, 1.5, h - (o.stringOnly ? bh * 0.9 : bh), 'background:rgba(120,80,100,.55)'));
      if (!o.stringOnly) {
        parts.push(P(w / 2 - 4, bh - 3, 8, 6, 'background:' + shadeColor(c, -0.15) + ';clip-path:polygon(50% 0,100% 100%,0 100%)'));
        parts.push(P(0, 0, w, bh, 'border-radius:50% 50% 48% 48%/55% 55% 45% 45%;background:radial-gradient(circle at 34% 28%,rgba(255,255,255,.85) 0 7%,' + shadeColor(c, 0.3) + ' 16%,' + c + ' 55%,' + shadeColor(c, -0.18) + ')'));
      }
      return { w: w, h: h, parts: parts };
    },

    streamer: function (o) {
      var h = o.h || 90, c = o.c || '#7fd4ff';
      return { w: 10, h: h, parts: [P(0, 0, 10, h, 'border-radius:5px;background:repeating-linear-gradient(160deg,' + c + ' 0 8px,' + shadeColor(c, 0.35) + ' 8px 12px);clip-path:polygon(0 0,100% 0,100% 100%,50% 94%,0 100%)')] };
    },

    table: function (o) {
      var w = o.w || 290, h = o.h || 92;
      return { w: w, h: h, parts: [
        P(w * 0.08, h * 0.5, 10, h * 0.5, 'background:#b98a6d'),
        P(w * 0.92 - 10, h * 0.5, 10, h * 0.5, 'background:#b98a6d'),
        P(0, 0, w, h * 0.72, 'border-radius:6px 6px 0 0;background:radial-gradient(circle,#ff8fb1 0 6.5px,rgba(255,143,177,0) 7.2px) 0 0/28px 28px,linear-gradient(180deg,#fffaf6,#ffeef3);box-shadow:0 6px 12px rgba(120,50,70,.15)'),
        P(0, h * 0.72 - 6, w, 12, 'background:radial-gradient(circle at 50% 0,#fffaf6 0 6px,rgba(255,250,246,0) 6.5px) 0 0/12px 12px repeat-x')
      ] };
    },

    cake: function (o) {
      var w = o.w || 100, h = w * 0.72;
      return { w: w, h: h, parts: [
        P(-w * 0.08, h * 0.9, w * 1.16, h * 0.1, 'border-radius:50%;background:linear-gradient(#ffffff,#e9dde6);box-shadow:0 3px 5px rgba(120,50,70,.15)'),
        P(0, h * 0.42, w, h * 0.52, 'border-radius:10px 10px 6px 6px;background:linear-gradient(180deg,#ffd1dc,#ffb3c6)'),
        P(0, h * 0.42, w, h * 0.1, 'border-radius:10px 10px 0 0;background:#fff6ef'),
        P(0, h * 0.52, w, 8, 'background:radial-gradient(circle at 50% 0,#fff6ef 0 5px,rgba(255,246,239,0) 5.5px) 0 0/12px 8px repeat-x'),
        P(w * 0.18, 0, w * 0.64, h * 0.46, 'border-radius:10px 10px 4px 4px;background:linear-gradient(180deg,#fff6ef,#ffe1e8)'),
        P(w * 0.18, h * 0.06, w * 0.64, 7, 'background:radial-gradient(circle at 50% 0,#ff9ab8 0 4.5px,rgba(255,154,184,0) 5px) 0 0/10px 7px repeat-x')
      ] };
    },

    candles: function (o) {
      var w = o.w || 56, h = 30, parts = [], flameCls = o.unlit ? 'fh-flame' : 'fh-flame fh-flame--on';
      [0.2, 0.5, 0.8].forEach(function (f, i) {
        var x = w * f;
        parts.push(P(x - 3, h * 0.4, 6, h * 0.6, 'border-radius:2px;background:repeating-linear-gradient(135deg,#fff6ef 0 3px,' + ['#ff8fb1', '#7fd4ff', '#ff9e6d'][i] + ' 3px 6px)'));
        parts.push(P(x - 0.5, h * 0.3, 1, h * 0.12, 'background:#5c4a68'));
        parts.push(P(x - 4, h * 0.02, 8, h * 0.36, 'border-radius:50% 50% 50% 50%/60% 60% 40% 40%;background:radial-gradient(circle at 50% 70%,#fff6d0,#ff9e6d 45%,#ff8a5b);box-shadow:0 0 10px 3px rgba(255,190,90,.6)', flameCls));
      });
      return { w: w, h: h, parts: parts };
    },

    gift: function (o) {
      var w = o.w || 58, h = w * 0.95, c = o.c || '#7fd4ff', rb = o.rib || '#ff5d8f';
      return { w: w, h: h, parts: [
        P(w * 0.04, h * 0.34, w * 0.92, h * 0.66, 'border-radius:4px;background:linear-gradient(90deg,' + shadeColor(c, 0.15) + ',' + c + ' 60%,' + shadeColor(c, -0.12) + ');box-shadow:0 5px 8px rgba(90,40,70,.18)'),
        P(w * 0.43, h * 0.34, w * 0.14, h * 0.66, 'background:' + rb),
        P(0, h * 0.2, w, h * 0.18, 'border-radius:4px;background:linear-gradient(180deg,' + shadeColor(c, 0.25) + ',' + c + ');box-shadow:0 2px 4px rgba(0,0,0,.1)', 'fh-gift-lid'),
        P(w * 0.43, h * 0.2, w * 0.14, h * 0.18, 'background:' + rb, 'fh-gift-lid'),
        P(w * 0.22, 0, w * 0.3, h * 0.22, 'border-radius:50% 50% 10% 50%;border:3px solid ' + rb + ';transform:rotate(-20deg)', 'fh-gift-lid'),
        P(w * 0.48, 0, w * 0.3, h * 0.22, 'border-radius:50% 50% 50% 10%;border:3px solid ' + rb + ';transform:rotate(20deg)', 'fh-gift-lid')
      ] };
    },

    hat: function (o) {
      var w = o.w || 38, h = w * 1.3, c = o.c || '#c9a7ff';
      return { w: w, h: h, parts: [
        P(0, h * 0.12, w, h * 0.88, 'background:repeating-linear-gradient(135deg,' + c + ' 0 6px,#fff6ef 6px 10px);clip-path:polygon(50% 0,100% 100%,0 100%)'),
        P(w * 0.36, 0, w * 0.28, w * 0.28, 'border-radius:50%;background:' + ball('#ff9e6d'))
      ] };
    }
  };

  // Bulb / pennant anchor offsets (relative to the item centre) for the
  // two hearts disguised as part of a string.
  var LIGHTS_HEART = (function () { var b = sagPoint(340, 11, 7); return { dx: R(b.x - 170), dy: R(b.y + 7 - SAG_H / 2) }; })();
  var BUNT_HEART = (function () { var b = sagPoint(340, 9, 5); return { dx: R(b.x - 170), dy: R(b.y + 10 - SAG_H / 2) }; })();

  // ------------------------------------------------------------------
  // Level data. x/y are % of the play stage (below the HUD); items or
  // hearts with `a` are anchored to an earlier item's centre with dx/dy
  // in design px (scaled with the scene), which is what keeps every
  // "peeking out from behind" spot exact on every screen.
  //   heart: { id, s:size, c, c2, r, z, camo, glow, hidden:'trigger'|'chain', by:triggerId, reveals:heartId, msg }
  //   item:  { id, k:prefab, o:opts, z, r, anim, op, trigger:triggerId, msg }
  // ------------------------------------------------------------------
  var LEVELS = [
    // 1 ---------------------------------------------------------------
    {
      name: 'Morning Garden', time: 45,
      sky: 'linear-gradient(180deg,#8fd3f4 0%,#bfe6f7 38%,#ffe3d3 72%,#ffd6de 100%)',
      amb: { clouds: 4, cloudTint: '#ffffff' },
      items: [
        { k: 'sun', x: 80, y: 7, o: { r: 64 }, z: 0 },
        { k: 'bg', l: -25, t: 50, w: 85, h: 70, z: 0, css: 'border-radius:50% 50% 0 0/42% 42% 0 0;background:linear-gradient(180deg,#bfe8ae,#94d08c)' },
        { k: 'bg', l: 38, t: 46, w: 95, h: 70, z: 0, css: 'border-radius:50% 50% 0 0/42% 42% 0 0;background:linear-gradient(180deg,#ade3a0,#86c77f)' },
        { k: 'bg', l: -10, t: 66, w: 120, h: 45, z: 1, css: 'border-radius:50% 50% 0 0/20% 20% 0 0;background:linear-gradient(180deg,#8fd88a,#5bb76d)' },
        { id: 'tree', k: 'tree', x: 84, y: 42, o: { w: 120 }, z: 2 },
        { k: 'fence', x: 30, y: 61, o: { n: 6 }, z: 2 },
        { k: 'bush', x: 58, y: 63, o: { w: 84, dots: '#ffb3c6' }, z: 2 },
        { k: 'flower', x: 10, y: 76, o: { r: 30, stem: 26, c: '#ff9ab8' }, z: 3 },
        { k: 'flower', x: 38, y: 79, o: { r: 34, stem: 30, c: '#ff9e6d', cc: '#ff8a5b' }, z: 3 },
        { k: 'flower', x: 74, y: 76, o: { r: 28, stem: 24, c: '#c9a7ff' }, z: 3 },
        { k: 'flower', x: 90, y: 86, o: { r: 32, stem: 26, c: '#fff6ef', n: 8 }, z: 3 },
        { k: 'flower', x: 24, y: 91, o: { r: 26, stem: 18, c: '#ffb199' }, z: 4 },
        { k: 'grass', x: 6, y: 95, z: 4 },
        { k: 'grass', x: 46, y: 94, o: { w: 46 }, z: 4 },
        { k: 'grass', x: 78, y: 96, z: 4 },
        { k: 'grass', x: 62, y: 81, o: { w: 34, h: 26 }, z: 3 },
        { k: 'butterfly', x: 50, y: 32, z: 6, anim: 'flutter' },
        { k: 'butterfly', x: 30, y: 48, o: { w: 26, c: '#ff9e6d', c2: '#ffb199' }, z: 6, anim: 'flutter' }
      ],
      hearts: [
        { id: 'a', x: 20, y: 22, s: 38 },
        { id: 'b', x: 58, y: 88, s: 38 },
        { id: 'c', a: 'tree', dx: -6, dy: -24, s: 38, z: 3 }
      ]
    },

    // 2 ---------------------------------------------------------------
    {
      name: 'Starry Night', time: 52,
      sky: 'linear-gradient(180deg,#1d1a4a 0%,#2f2366 35%,#5b3a8a 70%,#a45c96 100%)',
      amb: { stars: 46, clouds: 2, cloudTint: '#c9a7ff', cloudOp: 0.28, shoot: true },
      items: [
        { k: 'moon', x: 80, y: 12, o: { r: 60 }, z: 1 },
        { k: 'bg', l: -15, t: 64, w: 75, h: 50, z: 1, css: 'border-radius:50% 50% 0 0/45% 45% 0 0;background:linear-gradient(180deg,#4d3080,#35215a)' },
        { k: 'bg', l: 35, t: 60, w: 85, h: 55, z: 1, css: 'border-radius:50% 50% 0 0/45% 45% 0 0;background:linear-gradient(180deg,#5a3a8a,#3c2566)' },
        { k: 'bg', l: -10, t: 80, w: 120, h: 30, z: 2, css: 'border-radius:50% 50% 0 0/35% 35% 0 0;background:linear-gradient(180deg,#2e1c52,#1f1238)' },
        { id: 'tree', k: 'tree', x: 16, y: 66, o: { w: 100, c: '#4a3380', trunk: '#2c1c48' }, z: 3 },
        { k: 'tree', x: 92, y: 72, o: { w: 76, c: '#40296e', trunk: '#2c1c48' }, z: 3 },
        { k: 'house', x: 66, y: 70, o: { w: 70 }, z: 3 },
        { scatter: 'star5', n: 9, box: [5, 4, 95, 52], size: [10, 17], colors: ['#ff9e6d', '#fff6ef', '#ffe8a3'], z: 2, anim: 'twinkle' },
        { scatter: 'sparkle4', n: 9, box: [5, 4, 95, 58], size: [12, 22], colors: ['#fff6ef', '#c9a7ff', '#ffe8a3'], z: 2, anim: 'twinkle' },
        { scatter: 'dot', n: 9, box: [6, 62, 94, 96], size: [4, 6], colors: ['#ffe27a'], glow: true, z: 4, anim: 'float' }
      ],
      hearts: [
        { id: 'a', x: 24, y: 18, s: 30, c: '#ff9e6d' },
        { id: 'b', x: 50, y: 40, s: 30, c: '#c9a7ff' },
        { id: 'c', a: 'tree', dx: 10, dy: -22, s: 30, c: '#ff7fa8', z: 4 },
        { id: 'd', x: 44, y: 88, s: 30, c: '#ff5d8f' }
      ]
    },

    // 3 ---------------------------------------------------------------
    {
      name: 'Sunset Beach', time: 60,
      sky: 'linear-gradient(180deg,#ff9a9e 0%,#fdb39b 30%,#fcd0a4 50%,#fde2b8 62%)',
      amb: { clouds: 3, cloudTint: '#ffe1d6', cloudOp: 0.75 },
      items: [
        { k: 'sun', x: 50, y: 37, o: { r: 92 }, z: 0 },
        { k: 'bg', l: -10, t: 37, w: 120, h: 28, z: 1, css: 'background:linear-gradient(180deg,#f7a6b4 0%,#8ec2ea 22%,#5aa0d8 100%)' },
        { k: 'bg', l: 40, t: 37, w: 20, h: 17, z: 1, anim: 'shimmer', css: 'background:repeating-linear-gradient(180deg,rgba(255,232,170,.75) 0 3px,rgba(255,232,170,0) 3px 8px);clip-path:polygon(30% 0,70% 0,100% 100%,0 100%)' },
        { k: 'wave', x: 26, y: 46, o: { w: 150 }, z: 2, anim: 'bob' },
        { k: 'wave', x: 76, y: 55, o: { w: 130 }, z: 2, anim: 'bob' },
        { k: 'boat', x: 18, y: 41, o: { w: 44 }, z: 2, anim: 'bob' },
        { k: 'bg', l: -10, t: 61, w: 120, h: 2.5, z: 3, css: 'border-radius:999px;background:rgba(255,255,255,.75)' },
        { k: 'bg', l: -10, t: 62, w: 120, h: 48, z: 3, css: 'border-radius:40% 60% 0 0/10% 10% 0 0;background:linear-gradient(180deg,#f7e1b0,#ecc98a)' },
        { k: 'seagull', x: 30, y: 10, z: 2, anim: 'flutter' },
        { k: 'seagull', x: 42, y: 17, o: { w: 22 }, z: 2, anim: 'flutter' },
        { k: 'seagull', x: 72, y: 8, o: { w: 24 }, z: 2, anim: 'flutter' },
        { id: 'umb', k: 'umbrella', x: 80, y: 62, r: -10, o: { w: 100, c: '#ff5d8f' }, z: 4 },
        { id: 'towel', k: 'towel', x: 30, y: 80, r: -5, o: { w: 122, h: 58 }, z: 4 },
        { k: 'sandcastle', x: 14, y: 68, o: { w: 70 }, z: 5 },
        { id: 'ball', k: 'beachball', x: 62, y: 76, o: { r: 44 }, z: 7 },
        { k: 'bucket', x: 88, y: 84, o: { w: 38 }, z: 5 },
        { k: 'shell', x: 46, y: 95, o: { w: 24, c: '#ffc9d6' }, z: 5 },
        { k: 'shell', x: 92, y: 72, o: { w: 20, c: '#ffe0cc' }, z: 5 },
        { k: 'shell', x: 6, y: 86, o: { w: 22, c: '#ffd6e0' }, z: 5 },
        { k: 'starfish', x: 72, y: 93, r: 14, o: { w: 26 }, z: 5 },
        { k: 'starfish', x: 20, y: 96, r: -10, o: { w: 22, c: '#ffb199' }, z: 5 }
      ],
      hearts: [
        { id: 'a', x: 16, y: 24, s: 26 },
        { id: 'b', x: 58, y: 51, s: 24, c: '#fff6ef', c2: '#ffc6d6', z: 3 },
        // Partially tucked behind the beach ball - one clear edge showing.
        { id: 'c', a: 'ball', dx: 20, dy: -18, s: 24, z: 6 },
        // The clever one: pressed into the sand, sand-coloured, only a sheen gives it away.
        { id: 'd', x: 50, y: 87, s: 26, c: '#eccd92', c2: '#dcb573', camo: true, z: 4 },
        { id: 'e', a: 'towel', dx: 30, dy: 2, s: 22, c: '#ff8fb1', r: -5, z: 5 }
      ]
    },

    // 4 ---------------------------------------------------------------
    {
      name: 'Flower Meadow', time: 67,
      sky: 'linear-gradient(180deg,#bfa8ff 0%,#e7b8e8 34%,#ffd6c9 60%,#ffe9c7 100%)',
      amb: { clouds: 3, cloudTint: '#fff0f6', cloudOp: 0.85, petals: 9 },
      items: [
        { k: 'bg', l: -20, t: 42, w: 80, h: 60, z: 0, css: 'border-radius:50% 50% 0 0/42% 42% 0 0;background:linear-gradient(180deg,#b9e3a2,#93cf86)' },
        { k: 'bg', l: 30, t: 38, w: 90, h: 60, z: 0, css: 'border-radius:50% 50% 0 0/42% 42% 0 0;background:linear-gradient(180deg,#abdf9c,#88c87d)' },
        { k: 'bg', l: -10, t: 56, w: 120, h: 52, z: 1, css: 'border-radius:50% 50% 0 0/18% 18% 0 0;background:linear-gradient(180deg,#8fd68a,#5fb670)' },
        { id: 'tree', k: 'tree', x: 22, y: 34, o: { w: 112, c: '#ffc2d6', trunk: '#a0705a', blossom: '#ff9ab8' }, z: 2 },
        { k: 'flower', x: 52, y: 47, o: { r: 28, stem: 22, c: '#c9a7ff' }, z: 2 },
        { scatter: 'petal', n: 10, box: [6, 42, 94, 96], size: [8, 12], colors: ['#ffb3c6', '#ff9ab8', '#fff0f6'], z: 2 },
        { id: 'fH', k: 'flower', x: 38, y: 62, o: { r: 50, stem: 34, c: '#ffb3d1', noCenter: true }, z: 3 },
        { k: 'flower', x: 58, y: 69, o: { r: 34, stem: 26, c: '#fff6ef', n: 8 }, z: 3 },
        { k: 'flower', x: 86, y: 67, o: { r: 30, stem: 24, c: '#ff9e6d', cc: '#ff8a5b' }, z: 3 },
        { k: 'grass', x: 60, y: 80, z: 4 },
        { k: 'grass', x: 4, y: 80, z: 4 },
        { k: 'flower', x: 26, y: 84, o: { r: 32, stem: 24, c: '#ff8fb1' }, z: 4 },
        { k: 'flower', x: 72, y: 91, o: { r: 30, stem: 20, c: '#ff9e6d', cc: '#ff8a5b' }, z: 4 },
        { k: 'flower', x: 8, y: 93, o: { r: 28, stem: 18, c: '#c9a7ff' }, z: 4 },
        { k: 'flower', x: 95, y: 95, o: { r: 26, stem: 16, c: '#fff6ef', n: 8 }, z: 4 },
        { k: 'mushroom', x: 46, y: 79, o: { w: 46 }, z: 5 },
        { k: 'mushroom', x: 88, y: 82, o: { w: 32, c: '#ff9f6b' }, z: 5 },
        { id: 'bushA', k: 'bush', x: 72, y: 55, o: { w: 120 }, z: 6 },
        { id: 'bushB', k: 'bush', x: 12, y: 70, o: { w: 100, dots: '#ff9ab8' }, z: 6 },
        { k: 'grass', x: 34, y: 95, o: { w: 44 }, z: 6 },
        { k: 'grass', x: 80, y: 97, o: { w: 38 }, z: 6 },
        { k: 'butterfly', x: 46, y: 28, o: { w: 28 }, z: 8, anim: 'flutter' },
        { k: 'butterfly', x: 86, y: 34, o: { w: 24, c: '#7fd4ff', c2: '#fff6ef' }, z: 8, anim: 'flutter' }
      ],
      hearts: [
        { id: 'a', x: 62, y: 88, s: 26 },
        { id: 'b', a: 'tree', dx: -18, dy: -30, s: 24, c: '#ff4f86', z: 3 },
        // Mostly behind the big bush - only its two top lobes peek over.
        { id: 'c', a: 'bushA', dx: -10, dy: -35, s: 20, z: 5 },
        // Hiding in plain sight as the centre of the big pink flower.
        { id: 'd', a: 'fH', dx: 0, dy: -17, s: 22, c: '#ff9e6d', c2: '#e5a93d', camo: true, z: 4 },
        // Mostly behind the berry bush - a sliver on its right side.
        { id: 'e', a: 'bushB', dx: 47, dy: 7, s: 18, z: 5 },
        { id: 'f', x: 86, y: 93, s: 18 }
      ]
    },

    // 5 ---------------------------------------------------------------
    {
      name: 'Cozy Room', time: 75,
      sky: 'radial-gradient(circle at 50% 28%,rgba(255,255,255,.3),rgba(255,255,255,0) 60%),radial-gradient(rgba(255,255,255,.3) 1.6px,rgba(255,255,255,0) 2.2px) 0 0/26px 26px,linear-gradient(180deg,#f9dbd0 0%,#f5c6cb 100%)',
      amb: { motes: 8 },
      items: [
        { k: 'bg', l: -10, t: 70, w: 120, h: 40, z: 0, css: 'background:repeating-linear-gradient(90deg,rgba(0,0,0,0) 0 44px,rgba(120,60,40,.18) 44px 46px),linear-gradient(180deg,#d9a27e,#bf8563)' },
        { k: 'bg', l: -10, t: 69, w: 120, h: 1.8, z: 1, css: 'background:#fff3ea;box-shadow:0 2px 4px rgba(90,40,30,.15)' },
        { id: 'win', k: 'window', x: 30, y: 20, o: { w: 118, h: 136, moon: true }, z: 2 },
        { k: 'curtain', a: 'win', dx: -66, dy: 4, o: { h: 160, c: '#ff9ab8' }, z: 3, anim: 'hang' },
        { k: 'curtain', a: 'win', dx: 66, dy: 4, o: { h: 160, c: '#ff9ab8', side: 'r' }, z: 3, anim: 'hang' },
        { id: 'frame', k: 'frame', x: 76, y: 12, o: { w: 80, h: 62 }, z: 2 },
        { k: 'clock', x: 62, y: 30, o: { w: 38 }, z: 2 },
        { id: 'shelf', k: 'shelf', x: 84, y: 42, o: { w: 96, h: 120 }, z: 2 },
        { id: 'rug', k: 'rug', x: 50, y: 87, o: { w: 250, h: 72 }, z: 1 },
        { id: 'sofa', k: 'sofa', x: 50, y: 63, o: { w: 230, c: '#b89cf0' }, z: 3 },
        { id: 'cush1', k: 'cushion', a: 'sofa', dx: -64, dy: -17, o: { w: 54, c: '#ff9ab8' }, z: 5 },
        { id: 'cush2', k: 'cushion', a: 'sofa', dx: 0, dy: -17, o: { w: 56, c: '#ff9e6d', pat: 'stripes' }, z: 5 },
        { id: 'cush3', k: 'cushion', a: 'sofa', dx: 62, dy: -17, o: { w: 50, c: '#7fd4ff', pat: 'dots' }, z: 5 },
        { id: 'lamp', k: 'lamp', x: 9, y: 54, o: { h: 170 }, z: 4, trigger: 't1', msg: 'Oh. The light found something.' },
        { k: 'cat', x: 38, y: 84, o: { w: 80 }, z: 4 },
        { k: 'books', x: 12, y: 90, o: { w: 54 }, z: 4 },
        { id: 'plant', k: 'plant', x: 88, y: 82, o: { w: 66, h: 100 }, z: 6 }
      ],
      hearts: [
        { id: 'a', a: 'cush2', dx: 0, dy: 2, s: 24, c: '#e8447a', z: 6 },
        // Mostly hidden behind the pink cushion - just the lobes over its top edge.
        { id: 'b', a: 'cush1', dx: 2, dy: -19, s: 20, z: 4 },
        { id: 'c', a: 'win', dx: 24, dy: -28, s: 22, c: '#c9a7ff', c2: '#9f7fe0', z: 3 },
        { id: 'd', a: 'shelf', dx: 24, dy: 11, s: 20, z: 3 },
        // The clever one: wallpaper-coloured, only a soft outline and sheen.
        { id: 'e', x: 60, y: 43, s: 20, c: '#f3c3c6', c2: '#e8afb5', camo: true, z: 2 },
        { id: 'f', a: 'plant', dx: -8, dy: -22, s: 22, c: '#ff7fa8', z: 7 },
        // Only appears once the glimmering lamp is switched on.
        { id: 'g', a: 'frame', dx: 0, dy: 0, s: 24, hidden: 'trigger', by: 't1', z: 3 }
      ]
    },

    // 6 ---------------------------------------------------------------
    {
      name: 'Dreamy Bedroom', time: 82,
      sky: 'radial-gradient(rgba(255,255,255,.25) 1.4px,rgba(255,255,255,0) 2px) 0 0/24px 24px,linear-gradient(180deg,#d6c3f5 0%,#e6d0f3 55%,#f3d6e6 100%)',
      amb: { motes: 10 },
      items: [
        { k: 'bg', l: -10, t: 76, w: 120, h: 36, z: 0, css: 'background:repeating-linear-gradient(90deg,rgba(0,0,0,0) 0 52px,rgba(120,70,70,.14) 52px 54px),linear-gradient(180deg,#e9c4b2,#d6a894)' },
        { k: 'bg', l: -10, t: 75.2, w: 120, h: 1.6, z: 1, css: 'background:#fff6ef' },
        { scatter: 'star5', n: 6, box: [6, 14, 94, 50], size: [9, 13], colors: ['#fff6ef', '#f3e6ff'], z: 1, op: 0.8 },
        { id: 'lights', k: 'fairy', x: 50, y: 5, o: { w: 340, n: 11, skip: [7] }, z: 3 },
        { id: 'win', k: 'window', x: 74, y: 27, o: { w: 104, h: 118, moon: true }, z: 2 },
        { k: 'curtain', a: 'win', dx: -60, dy: 4, o: { h: 140, c: '#c9a7ff' }, z: 3, anim: 'hang' },
        { k: 'curtain', a: 'win', dx: 60, dy: 4, o: { h: 140, c: '#c9a7ff', side: 'r' }, z: 3, anim: 'hang' },
        { id: 'mirror', k: 'mirror', x: 22, y: 26, o: { w: 72, h: 98 }, z: 2 },
        { id: 'wshelf', k: 'wshelf', x: 22, y: 46, o: { w: 84 }, z: 2 },
        { k: 'nightstand', x: 6, y: 72, o: { w: 50 }, z: 2 },
        { k: 'rug', x: 64, y: 90, o: { w: 190, h: 48, bg: 'radial-gradient(#fff6ef 1.5px,rgba(255,246,239,0) 2px) 0 0/12px 12px,linear-gradient(180deg,#c9a7ff,#b28ef0)' }, z: 1 },
        { id: 'bed', k: 'bed', x: 50, y: 66, o: { w: 260, h: 140 }, z: 3 },
        { id: 'pil1', k: 'pillow', a: 'bed', dx: -48, dy: -26, o: { w: 70, c: '#fff6ef' }, z: 5 },
        { id: 'pil2', k: 'pillow', a: 'bed', dx: 40, dy: -26, o: { w: 70, c: '#e9dcff' }, z: 5 },
        { id: 'teddy', k: 'teddy', a: 'bed', dx: 98, dy: -12, o: { w: 52 }, z: 6 },
        { id: 'slip', k: 'slippers', x: 30, y: 88, o: { w: 60 }, z: 6 }
      ],
      hearts: [
        { id: 'a', a: 'teddy', dx: 0, dy: 12, s: 22, z: 7 },
        // Peeking over the lilac pillow.
        { id: 'b', a: 'pil2', dx: 2, dy: -15, s: 20, z: 4 },
        // The clever one: it IS one of the fairy-light bulbs.
        { id: 'c', a: 'lights', dx: LIGHTS_HEART.dx, dy: LIGHTS_HEART.dy, s: 18, c: '#ffe27a', c2: '#ff9e6d', camo: true, glow: true, z: 4 },
        // A heart-shaped patch in the patchwork blanket.
        { id: 'd', a: 'bed', dx: -52, dy: 34, s: 24, c: '#ffc2d4', c2: '#f5a9c0', camo: true, z: 4 },
        // Chain: find this one in the window and its reflection appears in the mirror.
        { id: 'e', a: 'win', dx: 24, dy: -20, s: 20, c: '#ff9ad4', reveals: 'f', msg: 'Hm. Something just caught the light.', z: 3 },
        { id: 'f', a: 'mirror', dx: 8, dy: -6, s: 22, c: '#ff9ad4', hidden: 'chain', z: 3 },
        // Peeking over the slipper.
        { id: 'g', a: 'slip', dx: 16, dy: -12, s: 18, z: 5 },
        { id: 'h', a: 'wshelf', dx: 22, dy: 0, s: 22, c: '#e8447a', z: 3 }
      ]
    },

    // 7 ---------------------------------------------------------------
    {
      name: 'Celebration', time: 90,
      sky: 'radial-gradient(circle at 50% 22%,rgba(255,255,255,.55),rgba(255,255,255,0) 55%),linear-gradient(180deg,#ffd3e2 0%,#ffe6d2 55%,#ffd9b3 100%)',
      amb: { confetti: 14 },
      items: [
        { k: 'bg', l: -10, t: 82, w: 120, h: 30, z: 0, css: 'background:linear-gradient(180deg,#f4bfa6,#e3a18a)' },
        { k: 'bg', l: -10, t: 81.4, w: 120, h: 1.4, z: 1, css: 'background:#fff6ef' },
        { scatter: 'bit', n: 26, box: [4, 24, 96, 98], size: [5, 8], colors: ['#ff5d8f', '#ff9e6d', '#c9a7ff', '#7fd4ff', '#ff9f6b'], z: 1 },
        { id: 'bunt', k: 'bunting', x: 50, y: 4, o: { w: 340, n: 9, skip: [5] }, z: 3 },
        { id: 'banner', k: 'banner', x: 50, y: 17, o: { w: 190, h: 38 }, z: 2 },
        { k: 'streamer', x: 6, y: 14, o: { h: 96, c: '#7fd4ff' }, z: 2, anim: 'hang' },
        { k: 'streamer', x: 94, y: 14, o: { h: 90, c: '#ff9ab8' }, z: 2, anim: 'hang' },
        { k: 'balloon', x: 9, y: 36, o: { w: 40, c: '#ff9ab8', str: 70 }, z: 3, anim: 'bob' },
        { k: 'balloon', x: 22, y: 40, o: { w: 36, c: '#ff9e6d', str: 60 }, z: 3, anim: 'bob' },
        { id: 'str1', k: 'balloon', x: 17, y: 31, o: { w: 30, str: 66, stringOnly: true }, z: 3 },
        { k: 'balloon', x: 92, y: 36, o: { w: 40, c: '#7fd4ff', str: 70 }, z: 3, anim: 'bob' },
        { k: 'balloon', x: 79, y: 40, o: { w: 36, c: '#c9a7ff', str: 60 }, z: 3, anim: 'bob' },
        { id: 'str2', k: 'balloon', x: 84, y: 30, o: { w: 26, str: 66, stringOnly: true }, z: 3 },
        { id: 'table', k: 'table', x: 50, y: 76, o: { w: 290, h: 92 }, z: 3 },
        { id: 'cake', k: 'cake', a: 'table', dx: 0, dy: -76, o: { w: 100 }, z: 5 },
        { id: 'candles', k: 'candles', a: 'cake', dx: 0, dy: -48, o: { w: 56, unlit: true }, z: 6, trigger: 't2', msg: 'Make a wish. Then look up.' },
        { id: 'gift1', k: 'gift', a: 'table', dx: 80, dy: -69, o: { w: 56, c: '#7fd4ff', rib: '#ff5d8f' }, z: 5, trigger: 't1', msg: 'A present, for you. Obviously.' },
        { id: 'gift2', k: 'gift', a: 'table', dx: -92, dy: -71, o: { w: 60, c: '#c9a7ff', rib: '#ff9e6d' }, z: 6 },
        { id: 'hat', k: 'hat', a: 'table', dx: 130, dy: -67, o: { w: 38, c: '#c9a7ff' }, z: 7 },
        { k: 'gift', x: 86, y: 92, o: { w: 48, c: '#ff9e6d', rib: '#e8447a' }, z: 6 }
      ],
      hearts: [
        // Chain: the heart balloon on the left brings its twin on the right.
        { id: 'a', a: 'str1', dx: 0, dy: -33, s: 30, reveals: 'b', msg: 'Oh, it brought a friend.', z: 4 },
        { id: 'b', a: 'str2', dx: 0, dy: -33, s: 26, c: '#ff9ad4', hidden: 'chain', z: 4 },
        { id: 'c', a: 'cake', dx: 0, dy: 13, s: 22, c: '#e8447a', z: 6 },
        // A sliver behind the lilac gift.
        { id: 'd', a: 'gift2', dx: 32, dy: 8, s: 20, z: 5 },
        // Hanging in the bunting like one more pennant.
        { id: 'e', a: 'bunt', dx: BUNT_HEART.dx, dy: BUNT_HEART.dy, s: 20, c: '#ff9e6d', c2: '#f0b640', camo: true, z: 4 },
        // Sitting exactly where one of the tablecloth's polka dots should be.
        { id: 'f', a: 'table', dx: 65, dy: -4, s: 18, c: '#ff8fb1', c2: '#f27aa0', camo: true, z: 6 },
        // Half behind the party hat.
        { id: 'g', a: 'hat', dx: 14, dy: 6, s: 18, z: 6 },
        // Trigger reveals: the gift pops open, and the candles light the banner.
        { id: 'h', a: 'gift1', dx: 0, dy: -52, s: 24, hidden: 'trigger', by: 't1', z: 6 },
        { id: 'i', a: 'banner', dx: 0, dy: 0, s: 22, hidden: 'trigger', by: 't2', z: 3 },
        { id: 'j', x: 30, y: 93, s: 18, c: '#c9a7ff' }
      ]
    }
  ];

  // ------------------------------------------------------------------
  // Scene construction (pure data -> DOM) and layout (pure math -> px)
  // ------------------------------------------------------------------
  function expandItems(def, rnd) {
    var out = [];
    def.items.forEach(function (it) {
      if (!it.scatter) { out.push(it); return; }
      for (var i = 0; i < it.n; i++) {
        var sz = it.size[0] + rnd() * (it.size[1] - it.size[0]);
        out.push({
          k: it.scatter,
          x: it.box[0] + rnd() * (it.box[2] - it.box[0]),
          y: it.box[1] + rnd() * (it.box[3] - it.box[1]),
          r: Math.round(rnd() * 360),
          o: { w: sz, c: it.colors[Math.floor(rnd() * it.colors.length)], glow: it.glow },
          z: it.z, anim: it.anim, op: it.op
        });
      }
    });
    return out;
  }

  function sceneScale(W, H) { return clamp(Math.min(W / 360, H / 620), 0.78, 1.45); }

  // Pure layout: returns px positions for every item and heart. Used by
  // the DOM layout and exposed for QA (__debugLayout) so fairness rules
  // can be checked headlessly at any screen size.
  function computeLayout(def, items, W, H) {
    var S = sceneScale(W, H), pos = {}, out = { S: S, items: [], hearts: [] };
    function place(d) {
      if (d.a && pos[d.a]) return { x: pos[d.a].x + (d.dx || 0) * S, y: pos[d.a].y + (d.dy || 0) * S };
      return { x: (d.x || 0) / 100 * W, y: (d.y || 0) / 100 * H };
    }
    items.forEach(function (d) {
      if (d.k === 'bg') { out.items.push(null); return; }
      var p = place(d), pf = PF[d.k](d.o || {});
      if (d.id) pos[d.id] = p;
      out.items.push({ id: d.id || null, x: p.x, y: p.y, w: pf.w * S, h: pf.h * S, trigger: d.trigger || null });
    });
    def.hearts.forEach(function (h) {
      var p = place(h);
      var vis = Math.max(18, Math.round(h.s * S));
      out.hearts.push({ id: h.id, x: p.x, y: p.y, vis: vis, hit: Math.max(44, vis + 24) });
    });
    return out;
  }

  function makePart(p) {
    var el = document.createElement('span');
    el.className = 'fh-part' + (p.cls ? ' ' + p.cls : '');
    el.style.cssText = 'left:' + R(p.x) + 'px;top:' + R(p.y) + 'px;width:' + R(p.w) + 'px;height:' + R(p.h) + 'px;' + p.css;
    return el;
  }

  function renderPrefab(pf, cls) {
    var el = document.createElement('div');
    el.className = cls || 'fh-prefab';
    el.style.width = R(pf.w) + 'px';
    el.style.height = R(pf.h) + 'px';
    pf.parts.forEach(function (p) { el.appendChild(makePart(p)); });
    return el;
  }

  function makeItem(d, rnd) {
    if (d.k === 'bg') {
      var bg = document.createElement('div');
      bg.className = 'fh-bgshape' + (d.anim ? ' fh-anim-' + d.anim : '');
      bg.style.cssText = 'left:' + d.l + '%;top:' + d.t + '%;width:' + d.w + '%;height:' + d.h + '%;z-index:' + (d.z || 0) + ';' + d.css;
      return { el: bg, def: d };
    }
    var pf = PF[d.k](d.o || {});
    var outer = document.createElement('div');
    outer.className = 'fh-item' + (d.trigger ? ' fh-trigger' : '');
    outer.style.width = R(pf.w) + 'px';
    outer.style.height = R(pf.h) + 'px';
    outer.style.zIndex = d.z != null ? d.z : 3;
    if (d.op != null) outer.style.opacity = d.op;
    var inner = renderPrefab(pf, 'fh-item-inner' + (d.anim ? ' fh-anim-' + d.anim : ''));
    inner.style.width = inner.style.height = '';
    if (d.anim) inner.style.animationDelay = R(-rnd() * 5) + 's';
    outer.appendChild(inner);
    if (d.trigger) {
      outer.setAttribute('data-trigger', d.trigger);
      ['fh-glint', 'fh-glint fh-glint--b'].forEach(function (c) {
        var gl = document.createElement('span');
        gl.className = c;
        gl.appendChild(document.createElement('i'));
        outer.appendChild(gl);
      });
    }
    return { el: outer, def: d };
  }

  function makeHeart(h) {
    var c1 = h.c || '#ff5d8f';
    var el = document.createElement('div');
    el.className = 'fh-heart' + (h.camo ? ' fh-heart--camo' : '') + (h.glow ? ' fh-heart--glow' : '') + (h.hidden ? ' fh-heart--hidden' : '');
    el.setAttribute('data-hid', h.id);
    el.style.zIndex = h.z != null ? h.z : 5;
    el.style.setProperty('--hc1', c1);
    el.style.setProperty('--hc2', h.c2 || shadeColor(c1, -0.22));
    var vis = document.createElement('span');
    vis.className = 'fh-heart-vis';
    var shape = document.createElement('span');
    shape.className = 'fh-heart-shape';
    shape.style.clipPath = HEART_CLIP;
    shape.style.webkitClipPath = HEART_CLIP;
    if (h.r) shape.style.transform = 'rotate(' + h.r + 'deg)';
    if (h.camo) {
      var sheen = document.createElement('span');
      sheen.className = 'fh-heart-sheen';
      sheen.style.animationDelay = R(Math.random() * 3) + 's';
      shape.appendChild(sheen);
    }
    vis.appendChild(shape);
    el.appendChild(vis);
    return { el: el, vis: vis };
  }

  function buildAmbient(def, rnd) {
    var a = def.amb || {}, back = els.ambBack, front = els.ambFront, i;
    if (!back || !front) return;
    for (i = 0; i < (a.stars || 0); i++) {
      var st = document.createElement('span');
      var sz = 1.5 + rnd() * 1.8;
      st.className = 'fh-star';
      st.style.cssText = 'left:' + R(rnd() * 100) + '%;top:' + R(rnd() * 58) + '%;width:' + R(sz) + 'px;height:' + R(sz) + 'px;animation-duration:' + R(2 + rnd() * 3) + 's;animation-delay:' + R(-rnd() * 4) + 's';
      back.appendChild(st);
    }
    if (a.shoot) {
      var sh = document.createElement('span');
      sh.className = 'fh-shoot';
      back.appendChild(sh);
    }
    for (i = 0; i < (a.clouds || 0); i++) {
      var track = document.createElement('div');
      var dur = 70 + rnd() * 50;
      track.className = 'fh-drift';
      track.style.cssText = 'top:' + R(3 + rnd() * 26) + '%;animation-duration:' + R(dur) + 's;animation-delay:' + R(-rnd() * dur) + 's;opacity:' + (a.cloudOp || 0.9);
      var cl = renderPrefab(PF.cloud({ w: 80 + rnd() * 70, c: a.cloudTint || '#ffffff' }));
      track.appendChild(cl);
      back.appendChild(track);
    }
    function faller(kind, colors, count) {
      for (var j = 0; j < count; j++) {
        var ft = document.createElement('div');
        var fd = 9 + rnd() * 7;
        ft.className = 'fh-fall';
        ft.style.cssText = 'left:' + R(rnd() * 100) + '%;animation-duration:' + R(fd) + 's;animation-delay:' + R(-rnd() * fd) + 's';
        var pf = PF[kind]({ w: 7 + rnd() * 5, c: colors[Math.floor(rnd() * colors.length)] });
        var piece = renderPrefab(pf, 'fh-fall-piece');
        piece.style.animationDuration = R(2.5 + rnd() * 2) + 's';
        ft.appendChild(piece);
        front.appendChild(ft);
      }
    }
    if (a.petals) faller('petal', ['#ffb3c6', '#ff9ab8', '#fff0f6'], a.petals);
    if (a.confetti) faller('bit', ['#ff5d8f', '#ff9e6d', '#c9a7ff', '#7fd4ff', '#ff9f6b'], a.confetti);
    for (i = 0; i < (a.motes || 0); i++) {
      var m = document.createElement('span');
      var ms = 2 + rnd() * 2.5;
      m.className = 'fh-mote';
      m.style.cssText = 'left:' + R(rnd() * 100) + '%;top:' + R(10 + rnd() * 80) + '%;width:' + R(ms) + 'px;height:' + R(ms) + 'px;animation-duration:' + R(6 + rnd() * 5) + 's;animation-delay:' + R(-rnd() * 6) + 's';
      front.appendChild(m);
    }
  }

  // Builds the scene for level n and a fresh (not yet running) state.
  function prepareLevel(n) {
    clearTimers();
    n = clampLevel(n);
    var def = LEVELS[n - 1];
    var rnd = seeded(n * 7919 + 17);
    G = {
      level: n, def: def, phase: 'ready', paused: false, pausedByMenu: false,
      time: def.time, timeLeft: def.time, lastTick: 0,
      total: def.hearts.length, found: 0,
      itemList: [], hearts: {}, heartList: [], triggers: {},
      lastToastAt: 0, S: 1, W: 0, H: 0
    };

    if (els.sky) els.sky.style.background = def.sky;
    els.stage.innerHTML = '';
    els.stage.classList.remove('fh-debug-show');
    if (els.ambBack) els.ambBack.innerHTML = '';
    if (els.ambFront) els.ambFront.innerHTML = '';
    buildAmbient(def, rnd);

    G.expanded = expandItems(def, rnd);
    G.expanded.forEach(function (d) {
      var it = makeItem(d, rnd);
      els.stage.appendChild(it.el);
      G.itemList.push(it);
      if (d.trigger) G.triggers[d.trigger] = { id: d.trigger, el: it.el, def: d, used: false, x: 0, y: 0 };
    });
    def.hearts.forEach(function (h) {
      var made = makeHeart(h);
      els.stage.appendChild(made.el);
      var H = { id: h.id, def: h, el: made.el, vis: made.vis, found: false, hidden: !!h.hidden, x: 0, y: 0 };
      G.hearts[h.id] = H;
      G.heartList.push(H);
    });

    layout();
    updateHud();
    if (els.stageLabel) els.stageLabel.textContent = 'Level ' + n + ' · ' + def.name;
  }

  function layout() {
    if (!G || !els.stage) return;
    var W = els.stage.clientWidth, H = els.stage.clientHeight;
    if (!W || !H) return;
    var L = computeLayout(G.def, G.expanded, W, H);
    G.S = L.S; G.W = W; G.H = H;
    G.itemList.forEach(function (it, i) {
      var p = L.items[i];
      if (!p) return;
      it.el.style.left = R(p.x) + 'px';
      it.el.style.top = R(p.y) + 'px';
      it.el.style.transform = 'translate(-50%,-50%) rotate(' + (it.def.r || 0) + 'deg) scale(' + L.S.toFixed(3) + ')';
      if (it.def.trigger && G.triggers[it.def.trigger]) { G.triggers[it.def.trigger].x = p.x; G.triggers[it.def.trigger].y = p.y; }
    });
    L.hearts.forEach(function (p) {
      var Hh = G.hearts[p.id];
      Hh.x = p.x; Hh.y = p.y;
      Hh.el.style.left = R(p.x) + 'px';
      Hh.el.style.top = R(p.y) + 'px';
      Hh.el.style.width = Hh.el.style.height = p.hit + 'px';
      Hh.vis.style.width = Hh.vis.style.height = p.vis + 'px';
    });
  }

  // ------------------------------------------------------------------
  // Timers (freeze-fix discipline: one interval, every timeout tracked)
  // ------------------------------------------------------------------
  function clearTimers() {
    if (timerId) { clearInterval(timerId); timerId = null; }
    for (var i = 0; i < timeouts.length; i++) clearTimeout(timeouts[i]);
    timeouts = [];
  }

  function later(fn, ms) {
    var id = setTimeout(function () {
      var k = timeouts.indexOf(id);
      if (k !== -1) timeouts.splice(k, 1);
      fn();
    }, ms);
    timeouts.push(id);
    return id;
  }

  function startTimer() {
    if (timerId) { clearInterval(timerId); timerId = null; }
    G.lastTick = now();
    timerId = setInterval(tick, TICK_MS);
  }

  function stopTimer() {
    if (timerId) { clearInterval(timerId); timerId = null; }
  }

  function tick() {
    if (!G || G.phase !== 'playing') { stopTimer(); return; }
    if (els.screen && !els.screen.classList.contains('active')) { stopTimer(); G.phase = 'ready'; return; }
    var t = now();
    var dt = Math.min(1, (t - G.lastTick) / 1000);
    G.lastTick = t;
    if (G.paused) return;
    G.timeLeft = Math.max(0, G.timeLeft - dt);
    updateTimerHud();
    if (G.timeLeft <= 0) timeUp();
  }

  // ------------------------------------------------------------------
  // HUD + toast
  // ------------------------------------------------------------------
  function updateTimerHud() {
    if (!G) return;
    if (els.time) els.time.textContent = Math.ceil(G.timeLeft) + 's';
    if (els.timeFill) els.timeFill.style.width = Math.max(0, G.timeLeft / G.time * 100) + '%';
    if (els.timeStat) els.timeStat.classList.toggle('fh-time-low', G.phase === 'playing' && G.timeLeft <= 10);
  }

  function updateFoundHud() {
    if (!G || !els.found) return;
    els.found.textContent = G.found + '/' + G.total;
  }

  function updateHud() { updateFoundHud(); updateTimerHud(); }

  function runToast(text, long) {
    var el = els.toast;
    if (!el || !text) return;
    clearTimeout(el._toastTimer);
    el.textContent = text;
    el.classList.toggle('fh-toast--long', !!long);
    el.classList.remove('show'); void el.offsetWidth; el.classList.add('show');
    el._toastTimer = setTimeout(function () { el.classList.remove('show'); }, long ? 4200 : 2600);
    if (G) G.lastToastAt = now();
  }

  function hideToast() {
    if (!els.toast) return;
    clearTimeout(els.toast._toastTimer);
    els.toast.classList.remove('show');
  }

  // ------------------------------------------------------------------
  // Effects (all in stage px)
  // ------------------------------------------------------------------
  function fx(cls, x, y, css, life) {
    var el = document.createElement('span');
    el.className = cls;
    el.style.cssText = 'left:' + R(x) + 'px;top:' + R(y) + 'px;' + (css || '');
    els.stage.appendChild(el);
    later(function () { if (el.parentNode) el.parentNode.removeChild(el); }, life || 900);
    return el;
  }

  function burst(x, y, colors, count) {
    for (var i = 0; i < count; i++) {
      var ang = Math.random() * Math.PI * 2, d = 26 + Math.random() * 34, sz = 6 + Math.random() * 6;
      fx('fh-spark', x, y, 'width:' + R(sz) + 'px;height:' + R(sz) + 'px;margin:' + R(-sz / 2) + 'px 0 0 ' + R(-sz / 2) + 'px;background:' + colors[i % colors.length] + ';--dx:' + R(Math.cos(ang) * d) + 'px;--dy:' + R(Math.sin(ang) * d) + 'px', 900);
    }
  }

  function floatHearts(el) {
    var layer = $('particleLayer');
    if (!layer || !el || !global.Animations) return;
    var r = el.getBoundingClientRect(), lr = layer.getBoundingClientRect();
    Animations.floatParticles(r.left + r.width / 2 - lr.left, r.top + r.height / 2 - lr.top - 6, { count: 3, glyph: '💗', spread: 40 });
  }

  // ------------------------------------------------------------------
  // Gameplay
  // ------------------------------------------------------------------
  function onStageTap(e) {
    if (!G || G.phase !== 'playing' || G.paused) return;
    var t = e.target;
    var heartEl = t.closest ? t.closest('.fh-heart') : null;
    if (heartEl) { findHeart(heartEl.getAttribute('data-hid')); return; }
    var trig = t.closest ? t.closest('.fh-trigger') : null;
    if (trig) { useTrigger(trig.getAttribute('data-trigger')); return; }
    // Empty space: deliberately nothing. Misclicks are always free.
  }

  function findHeart(id, silent) {
    if (!G || G.phase !== 'playing') return false;
    var H = G.hearts[id];
    if (!H || H.found || H.hidden) return false;
    H.found = true;
    G.found++;
    H.el.classList.add('found');
    AudioSys.play('collect');
    fx('fh-ring', H.x, H.y, '', 800);
    burst(H.x, H.y, ['#ff9e6d', '#ff8fb1', '#fff6ef', '#c9a7ff'], 9);
    floatHearts(H.el);
    updateFoundHud();
    if (global.Animations) Animations.pulse(els.foundStat);

    if (H.def.reveals) {
      var target = H.def.reveals;
      later(function () { revealHeart(target, H); }, 420);
      if (H.def.msg) later(function () { runToast(H.def.msg); }, 300);
    }

    if (G.found >= G.total) {
      completeLevel();
    } else if (!silent && !H.def.reveals && Math.random() < FIND_TOAST_CHANCE && now() - G.lastToastAt > 3500) {
      runToast(pick(FIND_LINES));
    }
    return true;
  }

  function revealHeart(id, from) {
    if (!G) return;
    var H = G.hearts[id];
    if (!H || !H.hidden) return;
    var arrive = function () {
      if (!G || G.hearts[id] !== H) return;
      H.hidden = false;
      H.el.classList.remove('fh-heart--hidden');
      fx('fh-reveal-ring', H.x, H.y, '', 3400);
      burst(H.x, H.y, ['#fff6ef', '#ff9e6d', '#ff9ad4'], 10);
      AudioSys.play('heart');
    };
    if (from) {
      // A small spark travels from the cause to the newly revealed heart,
      // so the eye is drawn exactly where to look.
      var trail = fx('fh-trail', from.x, from.y, '', 1300);
      void trail.offsetWidth;
      trail.style.left = R(H.x) + 'px';
      trail.style.top = R(H.y) + 'px';
      later(function () { trail.style.opacity = '0'; arrive(); }, 780);
    } else {
      arrive();
    }
  }

  function useTrigger(tid) {
    if (!G || G.phase !== 'playing') return false;
    var T = G.triggers[tid];
    if (!T || T.used) return false;
    T.used = true;
    T.el.classList.add('fh-used');
    AudioSys.play('special');
    burst(T.x, T.y, ['#ff9e6d', '#fff6ef', '#ffb199'], 8);
    if (T.def.msg) runToast(T.def.msg);
    G.heartList.forEach(function (H) {
      if (H.hidden && H.def.by === tid) later(function () { revealHeart(H.id, T); }, 380);
    });
    return true;
  }

  function completeLevel() {
    if (!G || G.phase !== 'playing') return;
    G.phase = 'done';
    stopTimer();
    updateTimerHud();
    var n = G.level;
    var st = Minigames.state(GAME);
    var prevBest = st.levelsCompleted || 0;
    Minigames.recordResult(GAME, 'levelsCompleted', n);
    st = Minigames.state(GAME);
    if (n === (st.currentLevel || 1)) {
      st.currentLevel = Math.min(n + 1, MAX_LEVEL);
      global.Storage.save();
    }
    var firstClear = n > prevBest;
    var pts = Math.round((8 + n * 4 + Math.floor(G.timeLeft / 8)) * (firstClear ? 1 : 0.4));
    Minigames.awardLovePoints(pts);

    // Message priority: staged ladder first, then an occasional flavour line.
    var msg = Minigames.checkMessageUnlock(GAME, st.levelsCompleted || 0);
    var isLadder = !!msg;
    if (!msg && global.Messages && Messages.shouldShow(0.4)) msg = Messages.get('levelComplete');

    var spare = Math.ceil(G.timeLeft);
    if (n === MAX_LEVEL) {
      later(function () {
        Animations.celebrate('💖 Every Heart Found', 'All seven scenes, every hidden heart.', { sound: 'unlock', duration: 2800 });
        Animations.confettiBurst(70);
      }, 500);
      later(function () { showResult(n, pts, spare, msg, isLadder); }, 2600);
    } else {
      AudioSys.play('levelWin');
      Animations.confettiBurst(22);
      later(function () { showResult(n, pts, spare, msg, isLadder); }, 850);
    }
  }

  function showResult(n, pts, spare, msg, isLadder) {
    if (!els.resultCard || !G) return;
    var name = LEVELS[n - 1].name;
    var finale = n === MAX_LEVEL;
    var title = finale ? 'Every heart, found.' : pick(['All found! 💗', 'Every last one. 💕', 'Got them all! 💞']);
    var html =
      '<div class="run-result-icon">' + (finale ? '💖' : '🔍') + '</div>' +
      '<h3>' + title + '</h3>' +
      '<p>You found all ' + G.total + ' hearts in ' + name + ' with ' + spare + 's to spare.' + (finale ? ' That was the last scene - and the trickiest.' : '') + '</p>' +
      '<p class="fh-result-points">+' + pts + ' love points</p>';
    if (!finale) html += '<button class="btn btn-primary" id="fhNextBtn" type="button">Next Level</button>';
    html += '<button class="btn ' + (finale ? 'btn-primary' : 'btn-ghost') + '" id="fhReplayBtn" type="button">Play Again</button>';
    if (finale) html += '<button class="btn btn-ghost" id="fhResultLevelsBtn" type="button">Choose a Level</button>';
    html += '<button class="btn btn-ghost" id="fhBackBtn" type="button">Back to Sweet Games</button>';
    els.resultCard.innerHTML = html;
    setOverlay(els.resultOverlay, true);
    bindResultButtons(n);
    if (msg) later(function () { runToast(msg, isLadder); }, 650);
  }

  function timeUp() {
    if (!G || G.phase !== 'playing') return;
    G.phase = 'timeup';
    stopTimer();
    updateTimerHud();
    AudioSys.play('levelLose');
    var n = G.level;
    if (els.resultCard) {
      els.resultCard.innerHTML =
        '<div class="run-result-icon">⏳</div>' +
        '<h3>Time\'s up. No rush.</h3>' +
        '<p>You found ' + G.found + ' of ' + G.total + '. The rest are still hiding right where they were.</p>' +
        '<button class="btn btn-primary" id="fhRetryBtn" type="button">Try Again</button>' +
        '<button class="btn btn-ghost" id="fhResultLevelsBtn" type="button">Choose a Level</button>' +
        '<button class="btn btn-ghost" id="fhBackBtn" type="button">Back to Sweet Games</button>';
      setOverlay(els.resultOverlay, true);
      bindResultButtons(n);
    }
    if (global.Messages && Messages.shouldShow(0.35)) {
      var m = Messages.get('levelFail');
      if (m) later(function () { runToast(m); }, 650);
    }
  }

  function bindResultButtons(n) {
    var next = $('fhNextBtn'), replay = $('fhReplayBtn'), retry = $('fhRetryBtn'), lv = $('fhResultLevelsBtn'), back = $('fhBackBtn');
    if (next) next.onclick = function () { AudioSys.play('click'); beginLevel(n + 1); };
    if (replay) replay.onclick = function () { AudioSys.play('click'); beginLevel(n); };
    if (retry) retry.onclick = function () { AudioSys.play('click'); beginLevel(n); };
    if (lv) lv.onclick = function () { AudioSys.play('click'); openLevels('result'); };
    if (back) back.onclick = function () {
      clearTimers();
      hideToast();
      setOverlay(els.resultOverlay, false);
      AudioSys.play('back');
      global.HSBus.emit('nav', 'minigames-select');
    };
  }

  // ------------------------------------------------------------------
  // Level lifecycle
  // ------------------------------------------------------------------
  function closeAllOverlays() {
    [els.pauseOverlay, els.resultOverlay, els.levelsOverlay, els.introOverlay, els.startOverlay].forEach(function (o) { setOverlay(o, false); });
  }

  function setOverlay(el, on) { if (el) el.classList.toggle('active', !!on); }

  function beginLevel(n) {
    clearTimers();
    n = clampLevel(n);
    closeAllOverlays();
    hideToast();
    if (!G || G.level !== n || G.phase !== 'ready') prepareLevel(n);
    else layout();
    G.phase = 'playing';
    G.paused = false;
    G.pausedByMenu = false;
    updateHud();
    startTimer();
  }

  // Level 1, first time ever: a two-line intro before the timer starts.
  function launch(n) {
    n = clampLevel(n);
    var st = Minigames.state(GAME);
    if (n === 1 && !st.introSeen && els.introOverlay && els.introLine) {
      clearTimers();
      closeAllOverlays();
      if (!G || G.level !== 1 || G.phase !== 'ready') prepareLevel(1);
      showIntro(0);
      return;
    }
    beginLevel(n);
  }

  var introIdx = 0;
  function showIntro(i) {
    introIdx = i;
    els.introLine.textContent = INTRO_LINES[i];
    els.introLine.style.animation = 'none'; void els.introLine.offsetWidth; els.introLine.style.animation = '';
    if (els.introNextBtn) els.introNextBtn.textContent = i >= INTRO_LINES.length - 1 ? "Let's look" : 'Next';
    setOverlay(els.introOverlay, true);
    AudioSys.play('heart');
  }

  function finishIntro() {
    var st = Minigames.state(GAME);
    st.introSeen = true;
    global.Storage.save();
    setOverlay(els.introOverlay, false);
    beginLevel(1);
  }

  function pauseGame() {
    if (!G || G.phase !== 'playing' || G.paused) return;
    G.paused = true;
    setOverlay(els.pauseOverlay, true);
  }

  function resumeGame() {
    setOverlay(els.pauseOverlay, false);
    if (!G || G.phase !== 'playing') return;
    G.paused = false;
    G.lastTick = now();
  }

  function restartLevel() {
    setOverlay(els.pauseOverlay, false);
    beginLevel(G ? G.level : 1);
  }

  function quitGame() {
    clearTimers();
    if (G) { G.phase = 'ready'; G.paused = false; }
    closeAllOverlays();
    hideToast();
    AudioSys.play('back');
    global.HSBus.emit('nav', 'minigames-select');
  }

  // ------------------------------------------------------------------
  // Level select
  // ------------------------------------------------------------------
  function renderLevelGrid() {
    if (!els.levelGrid) return;
    var st = Minigames.state(GAME);
    var cur = clampLevel(st.currentLevel || 1);
    els.levelGrid.innerHTML = '';
    for (var i = 1; i <= MAX_LEVEL; i++) {
      var b = document.createElement('button');
      b.type = 'button';
      b.className = 'level-btn' + (i === cur ? ' current' : '') + (i > cur ? ' locked' : '');
      b.textContent = String(i);
      b.title = i > cur ? 'Locked' : LEVELS[i - 1].name;
      b.setAttribute('data-level', String(i));
      els.levelGrid.appendChild(b);
    }
  }

  function openLevels(from) {
    levelsReturnTo = from || 'play';
    if (levelsReturnTo === 'play' && G && G.phase === 'playing' && !G.paused) { G.paused = true; G.pausedByMenu = true; }
    setOverlay(els.startOverlay, false);
    setOverlay(els.resultOverlay, false);
    renderLevelGrid();
    setOverlay(els.levelsOverlay, true);
  }

  function closeLevels() {
    setOverlay(els.levelsOverlay, false);
    if (levelsReturnTo === 'start') setOverlay(els.startOverlay, true);
    else if (levelsReturnTo === 'result') setOverlay(els.resultOverlay, true);
    else if (G && G.phase === 'playing' && G.pausedByMenu) { G.paused = false; G.pausedByMenu = false; G.lastTick = now(); }
  }

  function onLevelGridClick(e) {
    var b = e.target.closest ? e.target.closest('.level-btn') : null;
    if (!b) return;
    if (b.classList.contains('locked')) { Animations.shake(b); AudioSys.play('invalid'); return; }
    AudioSys.play('click');
    launch(+b.getAttribute('data-level'));
  }

  // ------------------------------------------------------------------
  // Element cache + one-time bindings (safe to call before the HTML exists)
  // ------------------------------------------------------------------
  function ensureEls() {
    if (els.screen && els.stage) return true;
    els.screen = $('screen-find-hearts');
    els.stage = $('fhStage');
    if (!els.screen || !els.stage) { els.screen = null; els.stage = null; return false; }
    els.scene = $('fhScene');
    els.sky = $('fhSky');
    els.ambBack = $('fhAmbientBack');
    els.ambFront = $('fhAmbientFront');
    els.found = $('fhFound');
    els.foundStat = $('fhFoundStat');
    els.time = $('fhTime');
    els.timeStat = $('fhTimeStat');
    els.timeFill = $('fhTimeFill');
    els.stageLabel = $('fhStageLabel');
    els.toast = $('fhToast');
    els.pauseOverlay = $('fhPauseOverlay');
    els.resultOverlay = $('fhResultOverlay');
    els.resultCard = $('fhResultCard');
    els.levelsOverlay = $('fhLevelsOverlay');
    els.levelGrid = $('fhLevelGrid');
    els.introOverlay = $('fhIntroOverlay');
    els.introLine = $('fhIntroLine');
    els.introNextBtn = $('fhIntroNextBtn');
    els.startOverlay = $('fhStartOverlay');
    els.startScene = $('fhStartScene');
    if (!bound) bindOnce();
    return true;
  }

  function on(id, fn) { var el = $(id); if (el) el.onclick = fn; }

  function bindOnce() {
    bound = true;
    els.stage.addEventListener('click', onStageTap);
    if (els.levelGrid) els.levelGrid.addEventListener('click', onLevelGridClick);
    on('fhExitBtn', quitGame);
    on('fhPauseBtn', function () { AudioSys.play('click'); pauseGame(); });
    on('fhResumeBtn', function () { AudioSys.play('click'); resumeGame(); });
    on('fhRestartBtn', function () { AudioSys.play('click'); restartLevel(); });
    on('fhQuitBtn', quitGame);
    on('fhLevelsBtn', function () { AudioSys.play('click'); openLevels('play'); });
    on('fhLevelsCloseBtn', function () { AudioSys.play('back'); closeLevels(); });
    on('fhStartBtn', function () {
      AudioSys.play('click');
      launch(G ? G.level : (Minigames.state(GAME).currentLevel || 1));
    });
    on('fhStartLevelsBtn', function () { AudioSys.play('click'); openLevels('start'); });
    on('fhIntroNextBtn', function () {
      if (introIdx < INTRO_LINES.length - 1) showIntro(introIdx + 1);
      else finishIntro();
    });
    on('fhIntroSkipBtn', function () { AudioSys.play('click'); finishIntro(); });
    window.addEventListener('resize', function () {
      if (G && els.screen && els.screen.classList.contains('active')) layout();
    });
    document.addEventListener('visibilitychange', function () {
      if (document.hidden && G && G.phase === 'playing' && !G.paused && els.screen && els.screen.classList.contains('active')) pauseGame();
    });
  }

  // ------------------------------------------------------------------
  // Public API
  // ------------------------------------------------------------------
  var FindHearts = {
    init: function () {
      ensureEls();
    },

    start: function () {
      clearTimers();
      if (!ensureEls()) return;
      hideToast();
      closeAllOverlays();
      var st = Minigames.state(GAME);
      var n = clampLevel(st.currentLevel || 1);
      prepareLevel(n);
      if (els.startScene) els.startScene.textContent = 'Level ' + n + ' · ' + LEVELS[n - 1].name;
      var sb = $('fhStartBtn');
      if (sb) sb.textContent = (st.levelsCompleted || 0) === 0 && n === 1 ? 'Start Looking' : 'Play Level ' + n;
      setOverlay(els.startOverlay, true);
    },

    debugState: function () {
      var st = global.Minigames ? Minigames.state(GAME) : null;
      if (!G) return { phase: 'none', saved: st };
      return {
        level: G.level, name: G.def.name, phase: G.phase, paused: G.paused,
        timeLeft: Math.round(G.timeLeft * 10) / 10, time: G.time,
        found: G.found, total: G.total, scale: G.S, stageW: G.W, stageH: G.H,
        timerActive: !!timerId, pendingTimeouts: timeouts.length,
        hearts: G.heartList.map(function (H) {
          return { id: H.id, found: H.found, hidden: H.hidden, x: Math.round(H.x), y: Math.round(H.y), size: parseInt(H.vis.style.width, 10) || 0, hit: parseInt(H.el.style.width, 10) || 0, camo: !!H.def.camo };
        }),
        triggers: Object.keys(G.triggers).map(function (k) { return { id: k, used: G.triggers[k].used }; }),
        saved: st ? { currentLevel: st.currentLevel, levelsCompleted: st.levelsCompleted, messagesSeen: st.messagesSeen, timesPlayed: st.timesPlayed, introSeen: !!st.introSeen } : null
      };
    },

    // Jump straight into any level (ignores the lock), timer running.
    __debugJumpToLevel: function (n) {
      if (!ensureEls()) return false;
      beginLevel(n);
      return true;
    },

    // Reveals every trigger/chain heart and outlines every unfound heart.
    __debugRevealAll: function () {
      if (!G) return 0;
      Object.keys(G.triggers).forEach(function (k) { G.triggers[k].used = true; G.triggers[k].el.classList.add('fh-used'); });
      var n = 0;
      G.heartList.forEach(function (H) { if (H.hidden) { revealHeart(H.id, null); n++; } });
      els.stage.classList.add('fh-debug-show');
      return n;
    },

    __debugFindHeart: function (id) {
      if (!G) return false;
      var H = G.hearts[id];
      if (H && H.hidden) revealHeart(id, null);
      return findHeart(id, true);
    },

    __debugFindAll: function () {
      if (!G || G.phase !== 'playing') return false;
      G.heartList.forEach(function (H) { if (H.hidden) revealHeart(H.id, null); });
      G.heartList.forEach(function (H) { if (!H.found) findHeart(H.id, true); });
      return true;
    },

    __debugTapTrigger: function (tid) { return useTrigger(tid); },

    __debugSetTimeLeft: function (s) { if (G) { G.timeLeft = Math.max(0, +s || 0); updateTimerHud(); } },

    // Viewport-space centre of a heart, for automated tap tests.
    __debugHeartScreenPos: function (id) {
      if (!G || !G.hearts[id]) return null;
      var r = G.hearts[id].el.getBoundingClientRect();
      return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
    },

    // Pure layout for level n at a given stage size (no DOM needed).
    __debugLayout: function (n, W, H) {
      var def = LEVELS[clampLevel(n) - 1];
      return computeLayout(def, expandItems(def, seeded(clampLevel(n) * 7919 + 17)), W, H);
    },

    __debugLevels: function () {
      return LEVELS.map(function (d, i) {
        return { level: i + 1, name: d.name, time: d.time, hearts: d.hearts.length, sizes: d.hearts.map(function (h) { return h.s; }) };
      });
    }
  };

  global.FindHearts = FindHearts;
})(window);
