/* ==========================================================================
   Nadia - The Love Edition : LoveKit
   Shared shell for the new level-based games: level map with difficulty
   bands, intro card, HUD, pause, results with stars and coins, secret bonus
   level, save data, and the hook into Nadia's surprise messages.

   A game registers itself with:
     LoveKit.register({
       key, title, icon, tagline, theme: { bg, accent, ink },
       levels: 15,                       // normal levels (+1 secret bonus)
       levelName(n) -> string,           // optional, shown on the map
       intro(n) -> string,               // what to do in this level
       create(api) -> { start(n), update(dt), draw(ctx), stop(), pointer(type,x,y,e), key(type,e) }
     })
   api gives: canvas, ctx, w, h, dpr, hud(left, right), toast(text), win(stars), lose(text),
   rng(seed), level, isSecret, band(n), t (seconds since start), paused
   ========================================================================== */
(function (global) {
  'use strict';

  var games = {};
  var order = [];
  var cur = null;          // { def, inst, level, api }
  var raf = null, last = 0;
  var mapEl, gameEl, canvas, ctx;
  var BANDS = [
    { name: 'Easy', from: 1, to: 3 },
    { name: 'Moderate', from: 4, to: 6 },
    { name: 'Challenging', from: 7, to: 9 },
    { name: 'Difficult', from: 10, to: 12 },
    { name: 'Expert', from: 13, to: 15 }
  ];

  function $(id) { return document.getElementById(id); }
  function love() { return global.NadiaLove ? global.NadiaLove.state() : { games: {}, coins: 0 }; }
  function gs(key) {
    var g = love().games;
    if (!g[key]) g[key] = { stars: {}, unlocked: 1, plays: 0, finished: false, bandsDone: [] };
    return g[key];
  }
  function save() { if (global.Storage) global.Storage.save(); }
  function totalStars(key) { var s = gs(key).stars, t = 0; for (var k in s) t += s[k]; return t; }
  function bandOf(n, def) {
    if (n > def.levels) return { name: 'Secret', from: n, to: n };
    for (var i = 0; i < BANDS.length; i++) if (n >= BANDS[i].from && n <= BANDS[i].to) return BANDS[i];
    return BANDS[BANDS.length - 1];
  }
  function secretOpen(def) { return totalStars(def.key) >= Math.ceil(def.levels * 3 * 0.7) && gs(def.key).unlocked > def.levels; }

  function register(def) {
    def.levels = def.levels || 15;
    games[def.key] = def;
    order.push(def.key);
  }

  // ---------------- screens ----------------
  function buildScreens() {
    mapEl = document.createElement('section');
    mapEl.id = 'screen-lk-map';
    mapEl.className = 'screen lk-map';
    mapEl.innerHTML =
      '<div class="lk-map-header">' +
        '<button class="lk-back" data-nav="minigames-select" type="button" aria-label="Back"><svg viewBox="0 0 24 24" width="22" height="22"><path d="M15 5l-7 7 7 7" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/></svg></button>' +
        '<span class="lk-map-stars"></span>' +
      '</div>' +
      '<div class="lk-map-scroll">' +
        '<div class="lk-map-bg"></div>' +
        '<div class="lk-map-titles"><h2 class="lk-map-title"></h2><p class="lk-map-tag"></p></div>' +
        '<div class="lk-map-path"></div>' +
      '</div>';
    gameEl = document.createElement('section');
    gameEl.id = 'screen-lk-game';
    gameEl.className = 'screen lk-game';
    gameEl.innerHTML =
      '<div class="lk-hud">' +
        '<button class="lk-back lk-exit" type="button" aria-label="Back"><svg viewBox="0 0 24 24" width="22" height="22"><path d="M15 5l-7 7 7 7" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/></svg></button>' +
        '<div class="lk-hud-mid"><span class="lk-hud-level"></span>' +
          '<span class="lk-hud-stats"><span class="lk-hud-left"></span><span class="lk-hud-right"></span></span>' +
          '<span class="lk-toast"></span></div>' +
        '<button class="lk-back lk-pause" type="button" aria-label="Pause"><svg viewBox="0 0 24 24" width="20" height="20"><path d="M9 6v12M15 6v12" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/></svg></button>' +
      '</div>' +
      '<div class="lk-stage"><canvas class="lk-canvas"></canvas></div>' +
      '<div class="lk-controls"></div>' +
      '<div class="modal-overlay lk-modal" data-m="intro"><div class="modal-card lk-card"></div></div>' +
      '<div class="modal-overlay lk-modal" data-m="pause"><div class="modal-card lk-card">' +
        '<h3>Paused</h3><p class="lk-pause-tip"></p>' +
        '<button class="btn btn-primary lk-resume" type="button">Resume</button>' +
        '<button class="btn btn-ghost lk-restart" type="button">Restart level</button>' +
        '<button class="btn btn-ghost lk-tomap" type="button">Level map</button></div></div>' +
      '<div class="modal-overlay lk-modal" data-m="result"><div class="modal-card lk-card lk-result"></div></div>';
    var app = $('app') || document.body;
    app.appendChild(mapEl);
    app.appendChild(gameEl);
    canvas = gameEl.querySelector('.lk-canvas');
    ctx = canvas.getContext('2d');

    gameEl.querySelector('.lk-exit').onclick = function () { exitToMap(); };
    gameEl.querySelector('.lk-pause').onclick = function () { pause(true); };
    gameEl.querySelector('.lk-resume').onclick = function () { pause(false); };
    gameEl.querySelector('.lk-restart').onclick = function () { modal(null); startLevel(cur.level); };
    gameEl.querySelector('.lk-tomap').onclick = function () { exitToMap(); };

    ['pointerdown', 'pointermove', 'pointerup', 'pointercancel'].forEach(function (t) {
      canvas.addEventListener(t, function (e) {
        if (!cur || !cur.inst || !cur.api || cur.api.paused || cur.api.ended) return;
        var r = canvas.getBoundingClientRect();
        if (t === 'pointerdown') try { canvas.setPointerCapture(e.pointerId); } catch (x) {}
        cur.inst.pointer && cur.inst.pointer(t.replace('pointer', ''), e.clientX - r.left, e.clientY - r.top, e);
        e.preventDefault();
      });
    });
    addEventListener('keydown', function (e) { if (cur && cur.inst && cur.inst.key && gameEl.classList.contains('active') && !cur.api.paused) cur.inst.key('down', e); });
    addEventListener('keyup', function (e) { if (cur && cur.inst && cur.inst.key && gameEl.classList.contains('active')) cur.inst.key('up', e); });
    addEventListener('resize', resize);
    if (global.ResizeObserver) new ResizeObserver(function () { resize(); }).observe(gameEl.querySelector('.lk-stage'));
    document.addEventListener('visibilitychange', function () { if (document.hidden && cur && cur.api && !cur.api.ended && gameEl.classList.contains('active')) pause(true); });
    // a heartfelt letter pauses the game underneath, so nothing is lost
    if (global.HSBus) {
      global.HSBus.on('love:letterOpen', function () { if (cur && cur.api && gameEl.classList.contains('active') && !cur.api.ended && !cur.api.paused) { cur.api._letterPause = true; cur.api.paused = true; } });
      global.HSBus.on('love:letterClose', function () { if (cur && cur.api && cur.api._letterPause) { cur.api._letterPause = false; cur.api.paused = false; last = performance.now(); } });
    }

    if (global.HSRouter) {
      global.HSRouter.register('lk-map', mapEl, function () { renderMap(); }, null);
      global.HSRouter.register('lk-game', gameEl, null, function () { stopLoop(); if (cur && cur.inst && cur.inst.stop) cur.inst.stop(); });
    }
  }

  function modal(name) {
    gameEl.querySelectorAll('.lk-modal').forEach(function (m) { m.classList.toggle('active', m.getAttribute('data-m') === name); });
  }

  // ---------------- map ----------------
  function openMap(key) {
    cur = { def: games[key] };
    global.HSBus.emit('nav', 'lk-map');
  }

  function renderMap() {
    var def = cur.def, st = gs(def.key);
    mapEl.style.setProperty('--lk-bg', def.theme.bg);
    mapEl.style.setProperty('--lk-accent', def.theme.accent);
    mapEl.querySelector('.lk-map-title').innerHTML = def.title.replace(/(\S+)$/, '<em>$1</em>');
    mapEl.querySelector('.lk-map-tag').textContent = def.tagline;
    mapEl.querySelector('.lk-map-stars').innerHTML = totalStars(def.key) + ' / ' + (def.levels * 3);
    mapEl.querySelector('.lk-map-bg').innerHTML = '<img src="assets/images/photos/' + def.key + '.jpg" alt="" decoding="async">';
    var path = mapEl.querySelector('.lk-map-path');
    path.innerHTML = '';
    var total = def.levels + 1;
    for (var n = 1; n <= total; n++) {
      var b = bandOf(n, def);
      if (b.from === n) {
        var h = document.createElement('div');
        h.className = 'lk-band lk-band--' + b.name.toLowerCase();
        h.innerHTML = '<span>' + b.name + '</span>';
        path.appendChild(h);
      }
      var secret = n > def.levels;
      var unlocked = secret ? secretOpen(def) : n <= st.unlocked;
      var stars = st.stars[n] || 0;
      var node = document.createElement('button');
      node.type = 'button';
      node.className = 'lk-node' + (stars ? ' done' : '') + (unlocked ? '' : ' locked') + (secret ? ' secret' : '') + (n === Math.min(st.unlocked, def.levels) && !stars ? ' current' : '');
      node.style.setProperty('--x', (36 + Math.sin(n * 0.9) * 20) + '%');
      var name = def.levelName ? def.levelName(n) : '';
      node.innerHTML =
        '<span class="lk-node-orb">' + (secret ? '+' : n) + '</span>' +
        '<span class="lk-node-info"><span class="lk-node-name">' + (secret ? 'Secret bonus' : (name || 'Level ' + n)) + '</span>' +
        '<span class="lk-node-stars">' + starStr(stars) + '</span></span>';
      if (secret && !unlocked) node.querySelector('.lk-node-name').textContent = 'Secret level, ' + Math.ceil(def.levels * 3 * 0.7) + ' stars to open';
      (function (lv, ok) {
        node.onclick = function () {
          if (!ok) { node.classList.remove('shake'); void node.offsetWidth; node.classList.add('shake'); return; }
          playLevel(lv);
        };
      })(n, unlocked);
      path.appendChild(node);
    }
    setTimeout(function () {
      var c = path.querySelector('.lk-node.current') || path.querySelector('.lk-node:not(.locked):last-of-type');
      if (c) c.scrollIntoView({ block: 'center' });
    }, 60);
  }
  function starStr(n) { var s = ''; for (var i = 0; i < 3; i++) s += i < n ? '<b>&#9733;</b>' : '<i>&#9733;</i>'; return s; }

  // ---------------- game ----------------
  function playLevel(n) {
    cur.level = n;
    global.HSBus.emit('nav', 'lk-game');
    startLevel(n);
  }

  function resize() {
    if (!canvas || !gameEl.classList.contains('active')) return;
    var dpr = Math.min(2, global.devicePixelRatio || 1);
    var st = gameEl.querySelector('.lk-stage'); var w = st.clientWidth, h = st.clientHeight;
    if (!w || !h) return;
    canvas.width = Math.round(w * dpr); canvas.height = Math.round(h * dpr);
    canvas.style.width = w + 'px'; canvas.style.height = h + 'px';
    if (cur && cur.api) { cur.api.w = w; cur.api.h = h; cur.api.dpr = dpr; }
    if (cur && cur.inst && cur.inst.resize) cur.inst.resize(w, h);
  }

  function makeApi(def, n) {
    var api = {
      canvas: canvas, ctx: ctx, w: 0, h: 0, dpr: 1, t: 0,
      level: n, levels: def.levels, isSecret: n > def.levels,
      band: bandOf(n, def).name, paused: false, ended: false,
      diff: Math.min(1, (n - 1) / (def.levels - 1)), // 0 easy .. 1 expert (secret = 1)
      controls: gameEl.querySelector('.lk-controls'),
      hud: function (l, r) {
        if (l != null) gameEl.querySelector('.lk-hud-left').innerHTML = l;
        if (r != null) gameEl.querySelector('.lk-hud-right').innerHTML = r;
      },
      toast: toast,
      rng: rng,
      sound: function (s) { if (global.AudioSys) try { global.AudioSys.play(s); } catch (e) {} },
      win: function (stars, extra) { finish(true, stars, extra); },
      lose: function (text) { finish(false, 0, { text: text }); },
      little: function () { if (global.NadiaLove) global.NadiaLove.little(); },
      store: function () { var s = gs(def.key); s.data = s.data || {}; return s.data; },
      save: save
    };
    if (api.isSecret) api.diff = 1;
    return api;
  }

  function startLevel(n) {
    var def = cur.def;
    stopLoop();
    if (cur.inst && cur.inst.stop) cur.inst.stop();
    gameEl.style.setProperty('--lk-accent', def.theme.accent);
    gameEl.querySelector('.lk-hud-level').textContent = (n > def.levels ? 'Secret' : 'Level ' + n) + ' · ' + bandOf(n, def).name;
    gameEl.querySelector('.lk-hud-left').innerHTML = '';
    gameEl.querySelector('.lk-hud-right').innerHTML = '';
    gameEl.querySelector('.lk-controls').innerHTML = '';
    gameEl.className = 'screen lk-game active entering lk-game--' + def.key;
    cur.level = n;
    cur.api = makeApi(def, n);
    resize();
    cur.inst = def.create(cur.api);
    cur.inst.start && cur.inst.start(n);
    resize();
    // intro card
    var card = gameEl.querySelector('[data-m="intro"] .lk-card');
    var name = def.levelName ? def.levelName(n) : '';
    card.innerHTML =
      '<p class="lk-kicker">' + (n > def.levels ? 'Secret bonus' : 'Level ' + n) + ' · ' + bandOf(n, def).name + '</p>' +
      '<h3>' + (n > def.levels ? 'A secret, just for you' : (name || def.title)) + '</h3>' +
      '<p class="lk-intro-text">' + (def.intro ? def.intro(n) : def.tagline) + '</p>' +
      '<button class="btn btn-primary lk-go" type="button">Play</button>';
    cur.api.paused = true;
    modal('intro');
    card.querySelector('.lk-go').onclick = function () {
      modal(null);
      cur.api.paused = false;
      last = performance.now();
      cur.inst.begin && cur.inst.begin();
    };
    startLoop();
  }

  function startLoop() {
    last = performance.now();
    var api = cur.api;
    function frame(now) {
      raf = requestAnimationFrame(frame);
      var dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      if (!cur || cur.api !== api) return;
      if (!api.paused && !api.ended) { api.t += dt; cur.inst.update && cur.inst.update(dt); }
      ctx.setTransform(api.dpr, 0, 0, api.dpr, 0, 0);
      cur.inst.draw && cur.inst.draw(ctx, dt);
    }
    raf = requestAnimationFrame(frame);
  }
  function stopLoop() { if (raf) cancelAnimationFrame(raf); raf = null; }

  function pause(on) {
    if (!cur || !cur.api || cur.api.ended) return;
    cur.api.paused = on;
    gameEl.querySelector('.lk-pause-tip').textContent = cur.def.intro ? cur.def.intro(cur.level).replace(/<[^>]+>/g, '') : '';
    modal(on ? 'pause' : null);
    if (!on) last = performance.now();
    cur.inst.onPause && cur.inst.onPause(on);
  }

  function exitToMap() {
    stopLoop();
    if (cur && cur.inst && cur.inst.stop) cur.inst.stop();
    modal(null);
    global.HSBus.emit('nav', 'lk-map');
  }

  var toastT = null;
  function toast(text, ms) {
    var t = gameEl.querySelector('.lk-toast');
    var mid = gameEl.querySelector('.lk-hud-mid');
    t.innerHTML = text;
    mid.classList.add('toasting');
    clearTimeout(toastT);
    toastT = setTimeout(function () { mid.classList.remove('toasting'); }, ms || 2400);
  }

  function finish(won, stars, extra) {
    var api = cur.api, def = cur.def, n = cur.level;
    if (api.ended) return;
    api.ended = true;
    extra = extra || {};
    var st = gs(def.key);
    st.plays++;
    var card = gameEl.querySelector('.lk-result');
    if (!won) {
      api.sound('levelLose');
      card.innerHTML =
        '<p class="lk-kicker">Level ' + (n > def.levels ? 'Secret' : n) + '</p>' +
        '<h3>Not quite this time</h3>' +
        '<p class="lk-intro-text">' + (extra.text || 'Every attempt teaches the next one something.') + '</p>' +
        '<button class="btn btn-primary lk-r-retry" type="button">Try again</button>' +
        '<button class="btn btn-ghost lk-r-map" type="button">Level map</button>';
      save();
      setTimeout(function () { modal('result'); }, 500);
      bindResult(card, n);
      if (global.NadiaLove) global.NadiaLove.moment('levelFail', {});
      return;
    }
    stars = Math.max(1, Math.min(3, stars || 1));
    var prev = st.stars[n] || 0;
    var firstClear = !prev;
    if (stars > prev) st.stars[n] = stars;
    var coins = firstClear ? 10 + stars * 5 + Math.round(api.diff * 20) : Math.max(0, stars - prev) * 5 + 2;
    love().coins = (love().coins || 0) + coins;
    if (global.Storage && global.Storage.state) global.Storage.state.lovePoints += stars * 3;
    if (n === st.unlocked && n <= def.levels) st.unlocked = n + 1;
    var bandJustDone = null;
    var b = bandOf(n, def);
    if (n === b.to && st.bandsDone.indexOf(b.name) < 0 && n <= def.levels) { st.bandsDone.push(b.name); bandJustDone = b.name; }
    var gameJustDone = false;
    if (n === def.levels && !st.finished) { st.finished = true; gameJustDone = true; }
    save();
    api.sound('levelWin');
    var hasNext = n < def.levels || (n === def.levels && secretOpen(def));
    card.innerHTML =
      '<p class="lk-kicker">' + (n > def.levels ? 'Secret bonus' : 'Level ' + n + ' complete') + '</p>' +
      '<div class="lk-stars">' + [0, 1, 2].map(function (i) { return '<span class="lk-star' + (i < stars ? ' on' : '') + '" style="animation-delay:' + (0.25 + i * 0.22) + 's">&#9733;</span>'; }).join('') + '</div>' +
      '<h3>' + (['', 'Nicely done', 'Lovely work', 'Perfect'][stars]) + '</h3>' +
      (extra.text ? '<p class="lk-intro-text">' + extra.text + '</p>' : '') +
      '<p class="lk-earn"><span>+' + coins + ' coins</span><span>+' + (stars * 3) + ' &#10084;</span></p>' +
      (bandJustDone ? '<p class="lk-unlock">' + bandJustDone + ' levels complete' + (bandJustDone !== 'Expert' ? ': harder ones unlocked' : '') + '</p>' : '') +
      (n === def.levels && secretOpen(def) ? '<p class="lk-unlock">A secret level has opened</p>' : '') +
      (hasNext ? '<button class="btn btn-primary lk-r-next" type="button">Next level</button>' : '') +
      '<button class="btn btn-ghost lk-r-retry" type="button">Replay</button>' +
      '<button class="btn btn-ghost lk-r-map" type="button">Level map</button>';
    setTimeout(function () { modal('result'); }, 600);
    bindResult(card, n);
    if (global.NadiaLove) {
      if (gameJustDone) global.NadiaLove.moment('gameComplete', { gameKey: def.key });
      else if (bandJustDone) global.NadiaLove.moment('achievement', { gameKey: def.key });
      else global.NadiaLove.moment('levelComplete', { stars: stars, level: n, levels: def.levels, firstClear: firstClear, hard: api.diff > 0.6 && stars === 3 });
    }
  }

  function bindResult(card, n) {
    var nx = card.querySelector('.lk-r-next');
    if (nx) nx.onclick = function () { modal(null); startLevel(n + 1); };
    card.querySelector('.lk-r-retry').onclick = function () { modal(null); startLevel(n); };
    card.querySelector('.lk-r-map').onclick = function () { exitToMap(); };
  }

  // ---------------- helpers ----------------
  function rng(seed) {
    var s = (seed * 9301 + 49297) % 233280 || 1;
    return function () { s = (s * 16807) % 2147483647; return (s - 1) / 2147483646; };
  }

  // A soft, elegant couple figure for canvas scenes. who: 'her' | 'him'
  function drawPerson(c, x, y, s, who, t, opts) {
    opts = opts || {};
    var her = who === 'her';
    var walk = opts.walk ? Math.sin(t * 9) : 0;
    c.save();
    c.translate(x, y);
    c.scale(s * (opts.flip ? -1 : 1), s);
    // shadow
    c.fillStyle = 'rgba(0,0,0,0.22)';
    c.beginPath(); c.ellipse(0, 0, 14, 4, 0, 0, 6.29); c.fill();
    // legs
    c.strokeStyle = her ? '#3b2a2f' : '#2b2f3f';
    c.lineWidth = 4.2; c.lineCap = 'round';
    c.beginPath(); c.moveTo(-3, -22); c.lineTo(-3 + walk * 5, -1); c.moveTo(3, -22); c.lineTo(3 - walk * 5, -1); c.stroke();
    // body
    var g = c.createLinearGradient(0, -52, 0, -18);
    if (her) { g.addColorStop(0, opts.color || '#c75b7a'); g.addColorStop(1, shade(opts.color || '#c75b7a', -30)); }
    else { g.addColorStop(0, opts.color || '#4f6d9a'); g.addColorStop(1, shade(opts.color || '#4f6d9a', -30)); }
    c.fillStyle = g;
    c.beginPath();
    if (her) { c.moveTo(-7, -50); c.quadraticCurveTo(0, -54, 7, -50); c.lineTo(13, -18); c.quadraticCurveTo(0, -14, -13, -18); c.closePath(); }
    else { c.moveTo(-9, -50); c.quadraticCurveTo(0, -54, 9, -50); c.lineTo(8, -22); c.lineTo(-8, -22); c.closePath(); }
    c.fill();
    // arms
    c.strokeStyle = '#a8705a'; c.lineWidth = 3.4;
    var reach = opts.reach ? -1 : 0;
    c.beginPath(); c.moveTo(-7, -47); c.lineTo(-11 - walk * 3, -30 + reach * 10);
    c.moveTo(7, -47); c.lineTo(opts.reach ? 18 : 11 + walk * 3, opts.reach ? -44 : -30); c.stroke();
    // head
    c.fillStyle = '#b97a5f';
    c.beginPath(); c.arc(0, -61, 8.5, 0, 6.29); c.fill();
    // hair
    c.fillStyle = her ? '#2a1712' : '#1e1512';
    c.beginPath();
    if (her) { c.arc(0, -63, 9.5, Math.PI * 1.02, Math.PI * 2.0); c.quadraticCurveTo(11, -50, 8, -44); c.lineTo(4, -55); c.lineTo(-4, -55); c.lineTo(-8, -44); c.quadraticCurveTo(-11, -50, -9.4, -62); }
    else { c.arc(0, -63, 9, Math.PI * 1.05, Math.PI * 1.95); c.lineTo(8, -60); c.lineTo(-8, -60); }
    c.fill();
    c.restore();
  }
  function shade(hex, amt) {
    var n = parseInt(hex.slice(1), 16);
    var r = Math.max(0, Math.min(255, (n >> 16) + amt)), g = Math.max(0, Math.min(255, ((n >> 8) & 255) + amt)), b = Math.max(0, Math.min(255, (n & 255) + amt));
    return '#' + ((1 << 24) + (r << 16) + (g << 8) + b).toString(16).slice(1);
  }
  function heart(c, x, y, r, fill) {
    c.save(); c.translate(x, y); c.scale(r / 16, r / 16);
    c.beginPath(); c.moveTo(0, 6);
    c.bezierCurveTo(-16, -6, -8, -18, 0, -9);
    c.bezierCurveTo(8, -18, 16, -6, 0, 6);
    c.fillStyle = fill || '#e46a86'; c.fill(); c.restore();
  }
  function glow(c, x, y, r, color, a) {
    var g = c.createRadialGradient(x, y, 0, x, y, r);
    g.addColorStop(0, color.replace('A', a == null ? 0.6 : a)); g.addColorStop(1, color.replace('A', 0));
    c.fillStyle = g; c.beginPath(); c.arc(x, y, r, 0, 6.29); c.fill();
  }
  function rrect(c, x, y, w, h, r) {
    c.beginPath(); c.moveTo(x + r, y); c.arcTo(x + w, y, x + w, y + h, r); c.arcTo(x + w, y + h, x, y + h, r); c.arcTo(x, y + h, x, y, r); c.arcTo(x, y, x + w, y, r); c.closePath();
  }
  function emoji(c, ch, x, y, size, opts) {
    opts = opts || {};
    c.save();
    c.font = size + 'px "Apple Color Emoji","Segoe UI Emoji","Noto Color Emoji",sans-serif';
    c.textAlign = 'center'; c.textBaseline = 'middle';
    if (opts.alpha != null) c.globalAlpha = opts.alpha;
    if (opts.shadow !== false) { c.shadowColor = 'rgba(0,0,0,0.35)'; c.shadowBlur = size * 0.18; c.shadowOffsetY = size * 0.06; }
    c.fillText(ch, x, y);
    c.restore();
  }

  function init() { buildScreens(); }

  global.LoveKit = {
    init: init,
    register: register,
    openMap: openMap,
    keys: function () { return order.slice(); },
    _cur: function () { return cur; },
    get: function (k) { return games[k]; },
    progress: function (k) { var s = gs(k); return { stars: totalStars(k), max: games[k].levels * 3, unlocked: s.unlocked, finished: s.finished }; },
    drawPerson: drawPerson, heart: heart, glow: glow, rrect: rrect, emoji: emoji, shade: shade, rng: rng
  };
})(window);
