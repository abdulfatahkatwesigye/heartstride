/* ==========================================================================
   Heartstride - animations.js
   Shared, lightweight animation helpers used across screens: floating
   particles, confetti bursts, and celebration banners. Kept deliberately
   simple (DOM + CSS keyframes) so they never fight with the canvas /
   WebGL rendering in the two game modes.
   ========================================================================== */

(function (global) {
  'use strict';

  var particleLayer = null;
  var celebrationLayer = null;

  function layers() {
    if (!particleLayer) particleLayer = document.getElementById('particleLayer');
    if (!celebrationLayer) celebrationLayer = document.getElementById('celebrationLayer');
    return { particleLayer: particleLayer, celebrationLayer: celebrationLayer };
  }

  var GLYPHS = ['❤', '✨', '⭐', '🌹']; // heart, sparkle, star, rose

  var Animations = {
    floatParticles: function (x, y, opts) {
      opts = opts || {};
      var L = layers().particleLayer;
      if (!L) return;
      var count = opts.count || 6;
      for (var i = 0; i < count; i++) {
        var el = document.createElement('span');
        el.textContent = opts.glyph || GLYPHS[Math.floor(Math.random() * GLYPHS.length)];
        var dx = (Math.random() - 0.5) * (opts.spread || 60);
        var size = 12 + Math.random() * 14;
        el.style.cssText = 'position:absolute;left:' + (x + dx) + 'px;top:' + y + 'px;' +
          'font-size:' + size + 'px;pointer-events:none;will-change:transform,opacity;' +
          'animation:floatUp ' + (0.9 + Math.random() * 0.6) + 's ease-out forwards;';
        L.appendChild(el);
        (function (node) { setTimeout(function () { node.remove(); }, 1600); })(el);
      }
    },

    confettiBurst: function (count) {
      var L = layers().particleLayer;
      if (!L) return;
      var colors = ['#ff5d8f', '#ff9e6d', '#c9a7ff', '#7fd4ff', '#ff8a5b'];
      count = count || 26;
      for (var i = 0; i < count; i++) {
        var el = document.createElement('span');
        el.className = 'confetti-piece';
        var left = Math.random() * 100;
        var color = colors[Math.floor(Math.random() * colors.length)];
        var dur = 1.6 + Math.random() * 1.4;
        var delay = Math.random() * 0.4;
        el.style.left = left + 'vw';
        el.style.background = color;
        el.style.borderRadius = Math.random() > 0.5 ? '50%' : '2px';
        el.style.animationDuration = dur + 's';
        el.style.animationDelay = delay + 's';
        L.appendChild(el);
        (function (node, life) { setTimeout(function () { node.remove(); }, life); })(el, (dur + delay) * 1000 + 200);
      }
    },

    celebrate: function (title, subtitle, opts) {
      opts = opts || {};
      var L = layers().celebrationLayer;
      if (!L) return;
      var banner = document.createElement('div');
      banner.className = 'celebration-banner';
      banner.innerHTML = '<h3>' + title + '</h3>' + (subtitle ? '<p>' + subtitle + '</p>' : '');
      L.appendChild(banner);
      if (opts.confetti !== false) this.confettiBurst(30);
      if (global.AudioSys) global.AudioSys.play(opts.sound || 'unlock');
      setTimeout(function () {
        banner.style.animation = 'fadeOut .4s ease forwards';
        setTimeout(function () { banner.remove(); }, 420);
      }, opts.duration || 2200);
    },

    toast: function (el, text) {
      if (!el) return;
      el.textContent = text;
      el.classList.remove('show');
      // force reflow to restart animation
      void el.offsetWidth;
      el.classList.add('show');
    },

    pulse: function (el) {
      if (!el) return;
      el.classList.remove('anim-pop');
      void el.offsetWidth;
      el.classList.add('anim-pop');
    },

    shake: function (el) {
      if (!el) return;
      el.classList.remove('anim-shake');
      void el.offsetWidth;
      el.classList.add('anim-shake');
    }
  };

  global.Animations = Animations;
})(window);
