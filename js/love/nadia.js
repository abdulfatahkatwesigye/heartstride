/* ==========================================================================
   Nadia - The Love Edition : surprise message engine
   - Little reminders drift in at unpredictable times while she plays
     (never blocking: the card sits above the game, the game keeps going).
   - Special messages follow achievements (level stars, worlds, chapters).
   - Heartfelt letters are full screen, only shown between levels so no
     progress is ever lost, and can be kept in the Keepsake box.
   Nothing repeats until every message of that kind has been seen.
   ========================================================================== */
(function (global) {
  'use strict';

  var LIB = global.NADIA_MESSAGES || [];
  var byId = {};
  LIB.forEach(function (m) { byId[m.id] = m; });

  var GAME_SCREEN_SEL = '.screen.active.mg-screen, .screen.active.lk-game, #screen-match3.active, #screen-runner.active';

  var ambientDue = 0;      // seconds of play until the next little reminder
  var playClock = 0;
  var tickTimer = null;
  var layer = null;
  var littleEl = null, specialEl = null, letterEl = null;
  var littleQueue = [], specialQueue = [], letterQueue = [];
  var current = { little: null, special: null };

  function S() {
    var st = global.Storage && global.Storage.state;
    if (!st) return { shown: [], kept: [], moments: 0 };
    if (!st.love) st.love = {};
    var l = st.love;
    l.shown = l.shown || [];
    l.kept = l.kept || [];
    l.moments = l.moments || 0;
    l.games = l.games || {};
    l.coins = l.coins || 0;
    return l;
  }
  function save() { if (global.Storage) global.Storage.save(); }

  // ---------------- picking ----------------
  function pick(kind) {
    var st = S();
    var pool = LIB.filter(function (m) { return m.kind === kind; });
    if (kind === 'heartfelt') pool = pool.filter(function (m) { return m.id !== 'H12'; });
    var unseen = pool.filter(function (m) { return st.shown.indexOf(m.id) < 0; });
    if (!unseen.length) {
      // every message of this kind has been seen: start a fresh cycle
      st.shown = st.shown.filter(function (id) { return !pool.some(function (m) { return m.id === id; }); });
      unseen = pool.slice();
    }
    var normal = unseen.filter(function (m) { return !m.rare; });
    var rare = unseen.filter(function (m) { return m.rare; });
    var list = (rare.length && (Math.random() < 0.08 || !normal.length)) ? rare : normal;
    if (kind === 'heartfelt') list = unseen.filter(function (m) { return !m.rare; }).length ? (Math.random() < 0.2 && rare.length ? rare : normal) : unseen;
    if (kind === 'heartfelt' && !list.length) list = unseen;
    var m = list[Math.floor(Math.random() * list.length)];
    if (kind === 'heartfelt') {
      // the opening letter always comes first
      if (st.shown.indexOf('H1') < 0 && byId.H1) m = byId.H1;
    }
    st.shown.push(m.id);
    save();
    return m;
  }

  function readTime(text, min, max) {
    var words = text.split(/\s+/).length;
    return Math.max(min, Math.min(max, min + words * 0.18)) * 1000;
  }

  // ---------------- DOM ----------------
  function build() {
    layer = document.createElement('div');
    layer.className = 'nl-layer';
    layer.innerHTML =
      '<div class="nl-little" role="status" aria-live="polite">' +
        '<div class="nl-little-glow"></div>' +
        '<div class="nl-little-row"><span class="nl-spark">&#10022;</span><p class="nl-little-text"></p>' +
        '<button class="nl-x" type="button" aria-label="Close">&times;</button></div>' +
        '<div class="nl-little-foot"><span class="nl-hint">tap to keep it here</span><span class="nl-rare">rare find</span></div>' +
        '<div class="nl-bar"><i></i></div>' +
      '</div>' +
      '<div class="nl-special" role="dialog" aria-live="polite">' +
        '<div class="nl-special-shine"></div>' +
        '<p class="nl-special-kicker">A message for Nadia</p>' +
        '<p class="nl-special-text"></p>' +
        '<div class="nl-special-actions"><button class="nl-btn nl-keep" type="button">Keep this &#9825;</button><button class="nl-btn nl-btn--ghost nl-close" type="button">Continue</button></div>' +
        '<p class="nl-hint nl-special-hint">tap the card to keep it on screen</p>' +
        '<div class="nl-bar"><i></i></div>' +
      '</div>' +
      '<div class="nl-letter" role="dialog" aria-modal="true">' +
        '<canvas class="nl-letter-sky"></canvas>' +
        '<div class="nl-letter-paper">' +
          '<div class="nl-letter-head"><div class="nl-letter-photo"><img alt="Nadia" decoding="async"></div><p class="nl-letter-kicker">A heartfelt surprise</p></div>' +
          '<h2 class="nl-letter-title"></h2>' +
          '<div class="nl-letter-body"></div>' +
          '<div class="nl-letter-actions"><button class="nl-btn nl-letter-keep" type="button">Keep this &#9825;</button><button class="nl-btn nl-btn--ghost nl-letter-close" type="button">Close</button></div>' +
        '</div>' +
      '</div>';
    document.body.appendChild(layer);
    littleEl = layer.querySelector('.nl-little');
    specialEl = layer.querySelector('.nl-special');
    letterEl = layer.querySelector('.nl-letter');

    littleEl.addEventListener('click', function (e) {
      e.stopPropagation();
      if (e.target.closest('.nl-x')) { hide('little'); return; }
      toggleHold('little');
    });
    specialEl.addEventListener('click', function (e) {
      e.stopPropagation();
      if (e.target.closest('.nl-close')) { hide('special'); return; }
      if (e.target.closest('.nl-keep')) { keep(current.special && current.special.msg); e.target.textContent = 'Kept ♥'; return; }
      toggleHold('special');
    });
    letterEl.querySelector('.nl-letter-close').onclick = function () { closeLetter(); };
    letterEl.querySelector('.nl-letter-keep').onclick = function (e) {
      keep(letterEl._msg);
      e.target.textContent = 'Kept in your Keepsakes ♥';
      e.target.disabled = true;
    };
    ['pointerdown', 'touchstart'].forEach(function (ev) {
      layer.addEventListener(ev, function (e) { if (e.target !== layer) e.stopPropagation(); }, { passive: true });
    });
  }

  // generic timed card (little / special)
  function showTimed(kind, msg) {
    var el = kind === 'little' ? littleEl : specialEl;
    if (current[kind]) { (kind === 'little' ? littleQueue : specialQueue).push(msg); return; }
    var dur = kind === 'little' ? readTime(msg.text, 7, 12) : readTime(msg.text, 15, 20);
    el.querySelector(kind === 'little' ? '.nl-little-text' : '.nl-special-text').textContent = msg.text;
    el.classList.toggle('is-rare', !!msg.rare);
    el.classList.remove('held');
    if (kind === 'special') {
      var kb = el.querySelector('.nl-keep');
      var kept = S().kept.indexOf(msg.id) >= 0;
      kb.textContent = kept ? 'Kept ♥' : 'Keep this ♡';
    }
    var bar = el.querySelector('.nl-bar i');
    bar.style.transition = 'none';
    bar.style.transform = 'scaleX(1)';
    el.classList.add('show');
    void bar.offsetWidth;
    var c = { msg: msg, remaining: dur, started: Date.now(), held: false, timer: null };
    current[kind] = c;
    if (kind === 'special') { pauseActiveGame(); global.HSBus && global.HSBus.emit('love:letterOpen'); }
    run(kind);
    if (global.AudioSys) try { global.AudioSys.play(kind === 'little' ? 'heart' : 'unlock'); } catch (e) {}
  }

  function run(kind) {
    var c = current[kind]; if (!c) return;
    var el = kind === 'little' ? littleEl : specialEl;
    var bar = el.querySelector('.nl-bar i');
    var total = kind === 'little' ? readTime(c.msg.text, 7, 12) : readTime(c.msg.text, 15, 20);
    c.started = Date.now();
    bar.style.transition = 'transform ' + c.remaining + 'ms linear';
    bar.style.transform = 'scaleX(0)';
    c.timer = setTimeout(function () { hide(kind); }, c.remaining);
    c.total = total;
  }

  function toggleHold(kind) {
    var c = current[kind]; if (!c) return;
    var el = kind === 'little' ? littleEl : specialEl;
    var bar = el.querySelector('.nl-bar i');
    if (!c.held) {
      clearTimeout(c.timer);
      c.remaining = Math.max(1500, c.remaining - (Date.now() - c.started));
      var frac = c.remaining / c.total;
      bar.style.transition = 'none';
      bar.style.transform = 'scaleX(' + frac + ')';
      c.held = true;
      el.classList.add('held');
      el.querySelector('.nl-hint').textContent = 'kept on screen · tap again to let it go';
    } else {
      c.held = false;
      el.classList.remove('held');
      el.querySelector('.nl-hint').textContent = kind === 'little' ? 'tap to keep it here' : 'tap the card to keep it on screen';
      c.remaining = Math.max(c.remaining, 3000);
      run(kind);
    }
  }

  function hide(kind) {
    var c = current[kind];
    if (c) clearTimeout(c.timer);
    var el = kind === 'little' ? littleEl : specialEl;
    el.classList.remove('show', 'held');
    if (kind === 'special' && c) global.HSBus && global.HSBus.emit('love:letterClose');
    current[kind] = null;
    var q = kind === 'little' ? littleQueue : specialQueue;
    if (q.length) setTimeout(function () { showTimed(kind, q.shift()); }, 900);
  }

  // ---------------- heartfelt letter ----------------
  var skyRaf = null;
  function openLetter(msg) {
    if (letterEl.classList.contains('show')) { letterQueue.push(msg); return; }
    letterEl._msg = msg;
    letterEl.querySelector('.nl-letter-title').textContent = msg.title || 'For you';
    var HER = ['her1.jpg', 'her2.webp', 'her3.webp', 'her4.jpg'], hn = 0;
    String(msg.id || '').split('').forEach(function (ch) { hn += ch.charCodeAt(0); });
    var ph = letterEl.querySelector('.nl-letter-photo img'), pick = HER[hn % HER.length];
    ph.src = 'assets/images/her/' + pick; ph.className = 'p-' + pick.split('.')[0];
    var body = letterEl.querySelector('.nl-letter-body');
    body.innerHTML = '';
    msg.text.split(/\n\n+/).forEach(function (p, i) {
      var el = document.createElement('p');
      el.textContent = p;
      el.style.animationDelay = (0.5 + i * 0.35) + 's';
      body.appendChild(el);
    });
    body.scrollTop = 0;
    var kb = letterEl.querySelector('.nl-letter-keep');
    var kept = S().kept.indexOf(msg.id) >= 0;
    kb.disabled = kept;
    kb.textContent = kept ? 'Kept in your Keepsakes ♥' : 'Keep this ♡';
    letterEl.classList.add('show');
    startSky(letterEl.querySelector('.nl-letter-sky'));
    if (global.AudioSys) try { global.AudioSys.play('unlock'); } catch (e) {}
    pauseActiveGame();
    global.HSBus && global.HSBus.emit('love:letterOpen');
  }

  // the original games pause through their own pause buttons; LoveKit games pause on the bus event
  function pauseActiveGame() {
    var scr = document.querySelector('.screen.active');
    if (!scr || scr.id === 'screen-lk-game') return;
    var btn = scr.querySelector('#runPauseBtn, #m3ExitBtn, #ktfPauseBtn, #escPauseBtn, [id$="PauseBtn"]');
    if (btn && btn.offsetParent !== null) try { btn.click(); } catch (e) {}
  }
  function closeLetter() {
    letterEl.classList.remove('show');
    cancelAnimationFrame(skyRaf);
    global.HSBus && global.HSBus.emit('love:letterClose');
    if (letterQueue.length) setTimeout(function () { openLetter(letterQueue.shift()); }, 700);
  }

  // soft drifting lights behind the letter
  function startSky(cv) {
    var dpr = Math.min(2, global.devicePixelRatio || 1);
    var w = cv.clientWidth || innerWidth, h = cv.clientHeight || innerHeight;
    cv.width = w * dpr; cv.height = h * dpr;
    var ctx = cv.getContext('2d');
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    var motes = [];
    for (var i = 0; i < 46; i++) motes.push({ x: Math.random() * w, y: Math.random() * h, r: 1 + Math.random() * 3.5, s: 0.1 + Math.random() * 0.35, p: Math.random() * 6.28, hue: [8, 145, 22][Math.floor(Math.random() * 3)] });
    var t0 = performance.now();
    (function frame(now) {
      var t = (now - t0) / 1000;
      var g = ctx.createRadialGradient(w * 0.5, h * 0.25, 20, w * 0.5, h * 0.5, Math.max(w, h));
      g.addColorStop(0, '#fbf8f3'); g.addColorStop(1, '#f3ede3');
      ctx.fillStyle = g; ctx.fillRect(0, 0, w, h);
      motes.forEach(function (m) {
        m.y -= m.s; m.x += Math.sin(t * 0.4 + m.p) * 0.15;
        if (m.y < -10) { m.y = h + 10; m.x = Math.random() * w; }
        var a = 0.25 + 0.35 * (0.5 + 0.5 * Math.sin(t * 1.3 + m.p));
        var rg = ctx.createRadialGradient(m.x, m.y, 0, m.x, m.y, m.r * 6);
        rg.addColorStop(0, 'hsla(' + m.hue + ',70%,62%,' + a + ')');
        rg.addColorStop(1, 'hsla(' + m.hue + ',70%,62%,0)');
        ctx.fillStyle = rg;
        ctx.beginPath(); ctx.arc(m.x, m.y, m.r * 6, 0, 6.29); ctx.fill();
      });
      skyRaf = requestAnimationFrame(frame);
    })(t0);
  }

  function keep(msg) {
    if (!msg) return;
    var st = S();
    if (st.kept.indexOf(msg.id) < 0) { st.kept.push(msg.id); save(); }
  }

  // ---------------- ambient scheduler ----------------
  function nextAmbient() {
    // the first one comes fairly soon, later ones are spread out
    var seen = S().shown.length;
    ambientDue = seen < 3 ? 35 + Math.random() * 40 : 70 + Math.random() * 150;
    playClock = 0;
  }
  function isPlaying() {
    if (document.hidden) return false;
    if (letterEl && letterEl.classList.contains('show')) return false;
    return !!document.querySelector(GAME_SCREEN_SEL);
  }
  function tick() {
    if (!isPlaying()) return;
    playClock += 1;
    if (playClock >= ambientDue && !current.little && !current.special) {
      showTimed('little', pick('little'));
      nextAmbient();
    }
  }

  // ---------------- public moments ----------------
  // info: { stars, level, levels, hard, firstClear, gameKey }
  function moment(type, info) {
    info = info || {};
    var st = S();
    st.moments++;
    save();
    if (type === 'levelComplete') {
      var r = Math.random();
      var big = info.hard || info.stars === 3 && info.firstClear || (info.level && info.levels && info.level === info.levels);
      if (info.level && info.levels && info.level === info.levels && info.firstClear) return later(function () { letter(); });
      if (big && r < 0.55) return later(function () { special(); });
      if (st.moments % 9 === 0 && r < 0.6) return later(function () { letter(); });
      if (r < 0.35) return later(function () { little(); });
      return;
    }
    if (type === 'achievement' || type === 'worldUnlocked' || type === 'chapterComplete') return later(function () { special(); });
    if (type === 'gameComplete') return later(function () { allGamesDone() ? letter('H12') : letter(); });
    if (type === 'levelFail') { if (Math.random() < 0.3) later(function () { little(); }); }
  }
  function later(fn) { setTimeout(fn, 1300); }

  function allGamesDone() {
    var g = S().games;
    var keys = global.LoveKit ? global.LoveKit.keys() : [];
    return keys.length && keys.every(function (k) { return g[k] && g[k].finished; });
  }

  function little() { showTimed('little', pick('little')); }
  function special() { showTimed('special', pick('special')); }
  function letter(id) {
    var m = id && byId[id] ? byId[id] : pick('heartfelt');
    if (id && S().shown.indexOf(id) < 0) { S().shown.push(id); save(); }
    openLetter(m);
  }

  // ---------------- keepsakes screen ----------------
  function renderKeepsakes(container) {
    var st = S();
    container.innerHTML = '';
    var seenLetters = LIB.filter(function (m) { return m.kind === 'heartfelt' && st.shown.indexOf(m.id) >= 0; });
    var total = LIB.filter(function (m) { return m.kind === 'heartfelt'; }).length;
    var head = document.createElement('p');
    head.className = 'ks-intro';
    head.textContent = 'Letters and messages you chose to keep. ' + seenLetters.length + ' of ' + total + ' heartfelt letters found so far.';
    container.appendChild(head);
    var kept = st.kept.map(function (id) { return byId[id]; }).filter(Boolean);
    if (!kept.length) {
      var e = document.createElement('div');
      e.className = 'ks-empty';
      e.innerHTML = '<span>&#9993;</span><p>Nothing kept yet. When a message appears, tap <b>Keep this</b> and it will wait for you here.</p>';
      container.appendChild(e);
    }
    kept.slice().reverse().forEach(function (m) {
      var b = document.createElement('button');
      b.type = 'button';
      b.className = 'ks-card ks-card--' + m.kind;
      b.innerHTML = '<span class="ks-kind">' + (m.kind === 'heartfelt' ? 'Letter' : m.kind === 'special' ? 'Special' : 'Reminder') + '</span>' +
        '<span class="ks-title"></span><span class="ks-snip"></span>';
      b.querySelector('.ks-title').textContent = m.title || '';
      b.querySelector('.ks-snip').textContent = m.text.replace(/\n+/g, ' ').slice(0, 120) + (m.text.length > 120 ? '…' : '');
      b.onclick = function () { openLetter({ id: m.id, title: m.title || 'A message I kept', text: m.text }); };
      container.appendChild(b);
    });
  }

  function init() {
    build();
    nextAmbient();
    tickTimer = setInterval(tick, 1000);
    if (global.HSBus) {
      global.HSBus.on('match3:levelComplete', function (d) {
        d = d || {};
        moment('levelComplete', { stars: d.stars, hard: d.stars === 3 && Math.random() < 0.3 });
      });
      global.HSBus.on('runner:runComplete', function () { moment('levelComplete', {}); });
      global.HSBus.on('memory:unlocked', function () { moment('achievement'); });
    }
  }

  global.NadiaLove = {
    init: init,
    moment: moment,
    little: little,
    special: special,
    letter: letter,
    keep: keep,
    state: S,
    renderKeepsakes: renderKeepsakes,
    count: LIB.length
  };
})(window);
