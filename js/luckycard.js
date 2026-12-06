/* ==========================================================================
   Heartstride - luckycard.js
   Lucky Card: a structured, seven-level card-picking game. Each level deals
   a DESIGNED deck (the set of card types is fixed per level, only their
   positions are shuffled each playthrough), face-down, and the player gets
   a limited number of picks. Six card types each mean something different:

     HEART     - solid, reliable reward
     STAR      - reward, sometimes with a short flavor line
     LUCK      - small, low-variance bounded-random reward
     BONUS     - rare jackpot, the biggest single reward
     SECRET    - opens either a bonus pick between two hidden cards, or a
                 little secret message (plus a small reward)
     CHALLENGE - real 50/50 risk: a modest bonus or a small penalty

   Later levels layer on a memory peek (every card shows face-up briefly
   before flipping back) and telegraphed pair combos. Penalties are always
   small and the per-level score never drops below zero, so a bad pick
   stings a little but never wrecks the level.

   DOM-based (no canvas). Mirrors heartdodge.js / keeptheflame.js for the
   public API shape, toast pattern, pause/restart/quit handling, result
   card, and debug hooks. Every function that (re)starts a level cancels
   all pending level timers as its first line (see clearTimers()).
   ========================================================================== */

(function (global) {
  'use strict';

  // ------------------------------------------------------------------
  // Card types
  // ------------------------------------------------------------------
  var TYPES = {
    heart: { icon: '❤️', name: 'Heart' },
    star: { icon: '⭐', name: 'Star' },
    luck: { icon: '🍀', name: 'Luck' },
    bonus: { icon: '💎', name: 'Bonus' },
    secret: { icon: '🔐', name: 'Secret' },
    challenge: { icon: '⚡', name: 'Challenge' },
    // the two hidden cards a SECRET can offer
    treasure: { icon: '💝', name: 'Treasure' },
    fizzle: { icon: '💨', name: 'Just Air' }
  };

  // ------------------------------------------------------------------
  // Levels. Deck composition is authored; only positions are shuffled.
  // mult scales positive rewards only - penalties stay small everywhere.
  // good/great are rating thresholds for the result card (1-3 hearts).
  // ------------------------------------------------------------------
  var COMBO_SWEET = { id: 'sweetPair', types: ['heart', 'star'], label: 'Sweet pair', icon: '❤️⭐', bonus: 8 };
  var COMBO_JACKPOT = { id: 'doubleJackpot', types: ['bonus', 'bonus'], label: 'Double jackpot', icon: '💎💎', bonus: 10 };

  var LEVELS = [
    {
      n: 1, name: 'First Pick', picks: 1, peek: 0, mult: 1, combos: [], hint: '',
      deck: ['heart', 'star', 'luck', 'luck'], good: 5, great: 10,
      desc: 'Four cards, one pick. Nothing in this deck can hurt you.'
    },
    {
      n: 2, name: 'Two for Luck', picks: 2, peek: 0, mult: 1, combos: [], hint: '',
      deck: ['heart', 'star', 'luck', 'luck', 'bonus'], good: 16, great: 26,
      desc: 'Two picks this time. One of these cards is worth a lot more than the rest.'
    },
    {
      n: 3, name: 'A Little Risk', picks: 2, peek: 0, mult: 1.05, combos: [], hint: '',
      deck: ['heart', 'star', 'luck', 'bonus', 'challenge', 'challenge'], good: 14, great: 26,
      desc: 'Two Challenge cards are hiding in here. Each one could go either way.'
    },
    {
      n: 4, name: 'Remember Me', picks: 2, peek: 2500, mult: 1.1, combos: [], hint: '',
      deck: ['heart', 'star', 'bonus', 'luck', 'luck', 'challenge', 'challenge'], good: 18, great: 30,
      desc: "You'll see every card for a moment before they flip back. Remember where the good ones are."
    },
    {
      n: 5, name: 'Secrets & Pairs', picks: 3, peek: 0, mult: 1.15, combos: [COMBO_SWEET],
      hint: 'Some pairs work well together.',
      deck: ['heart', 'star', 'luck', 'bonus', 'challenge', 'secret', 'luck'], good: 24, great: 40,
      desc: 'Three picks, and a Secret card has joined the deck. Some cards like each other, too.'
    },
    {
      n: 6, name: 'Quick Look', picks: 3, peek: 1500, mult: 1.25, combos: [COMBO_SWEET],
      hint: 'Some pairs still work well together.',
      deck: ['heart', 'star', 'bonus', 'bonus', 'luck', 'challenge', 'challenge', 'secret'], good: 32, great: 52,
      desc: 'A shorter peek this time, two Bonus cards, and two Challenges. Look fast.'
    },
    {
      n: 7, name: 'All In', picks: 3, peek: 1800, mult: 1.35, combos: [COMBO_SWEET, COMBO_JACKPOT],
      hint: 'Some pairs work well together. One pair works even better.',
      // Designed 10-card mix trimmed to 9 by dropping one LUCK: keeps both
      // jackpots and both secrets while holding risk at 2 of 9 cards.
      deck: ['heart', 'star', 'bonus', 'bonus', 'luck', 'challenge', 'challenge', 'secret', 'secret'], good: 40, great: 64,
      desc: 'The finale. Every kind of card, two secrets, two pairs worth finding, and one quick look.'
    }
  ];
  var MAX_LEVEL = LEVELS.length;

  // columns per card count, chosen so every layout stays comfortably
  // tappable on a phone and incomplete rows centre nicely
  var COLS_FOR = { 1: 1, 2: 2, 3: 3, 4: 2, 5: 3, 6: 3, 7: 4, 8: 4, 9: 3 };

  // ------------------------------------------------------------------
  // Copy. Own lines only - the staged ladder lives in minigames.js and
  // the general pool in messages.js.
  // ------------------------------------------------------------------
  var FLIP_LINES = [
    'Good instinct. Keep trusting it.',
    'Okay, I see you.',
    'You flip cards like you already know what is under them.',
    'Bold. I like bold.',
    "Careful, you're making this look easy.",
    'Is that luck, or do you just know things?',
    "Hm. I'd have picked that one too.",
    'That one was waiting for you, I think.'
  ];

  var STAR_LINES = [
    '⭐ Wished on and granted. Mostly.',
    '⭐ A star for you. You earned it.',
    "⭐ Stars look better when you're the one pointing at them.",
    '⭐ Small, bright, and on your side.',
    '⭐ This one was saving itself for you.'
  ];

  var SECRET_LINES = [
    "I still reread some of your old messages. Don't tell anyone.",
    'I practice what I am going to say to you. It never comes out that way.',
    'The best part of most days is the part with you in it.',
    "I'd pick you without a single hint.",
    'I smile at my phone more than I would like to admit. It is usually you.'
  ];

  var INTRO_LINES = [
    'Every card here is hiding something. Most of it is good.',
    'Tap to flip. You only get a few picks, so choose the ones that feel lucky.'
  ];

  // ------------------------------------------------------------------
  // Module state
  // ------------------------------------------------------------------
  var bound = false;
  var paused = false;
  var G = null;
  var pendingLevel = 1;          // level shown on the start overlay
  var levelsOpenedFromPause = false;
  var forced = {};               // one-shot debug overrides: { challenge: 'win'|'lose', secret: 'pick'|'message' }
  var lastLine = {};             // avoid repeating the same own line twice in a row

  // Level timers. Every level (re)start calls clearTimers() first, which
  // also bumps runToken so any callback that slips through is ignored.
  var timers = {};
  var runToken = 0;

  function schedule(fn, ms) {
    var token = runToken;
    var id;
    function tick() {
      delete timers[id];
      if (token !== runToken) return;
      // freeze level transitions while paused, resume where we left off
      if (paused) { id = setTimeout(tick, 150); timers[id] = true; return; }
      fn();
    }
    id = setTimeout(tick, ms);
    timers[id] = true;
    return id;
  }

  function clearTimers() {
    runToken++;
    Object.keys(timers).forEach(function (id) { clearTimeout(+id); });
    timers = {};
  }

  // ------------------------------------------------------------------
  // Helpers
  // ------------------------------------------------------------------
  function $(id) { return document.getElementById(id); }
  function randInt(a, b) { return a + Math.floor(Math.random() * (b - a + 1)); }
  function clampLevel(n) { n = Math.floor(+n || 1); return Math.max(1, Math.min(MAX_LEVEL, n)); }

  function shuffle(arr) {
    for (var i = arr.length - 1; i > 0; i--) {
      var j = Math.floor(Math.random() * (i + 1));
      var t = arr[i]; arr[i] = arr[j]; arr[j] = t;
    }
    return arr;
  }

  function pickLine(key, pool) {
    var idx = Math.floor(Math.random() * pool.length);
    if (pool.length > 1 && idx === lastLine[key]) idx = (idx + 1) % pool.length;
    lastLine[key] = idx;
    return pool[idx];
  }

  function consumeForce(key) {
    var v = forced[key];
    delete forced[key];
    return v || null;
  }

  function fmtDelta(d) { return d >= 0 ? '+' + d : '−' + Math.abs(d); }

  function lcState() { return Minigames.state('luckyCard'); }

  function unlockedUpTo() {
    return clampLevel(lcState().currentLevel || 1);
  }

  function setOverlay(id, on) {
    var el = $(id);
    if (el) el.classList.toggle('active', !!on);
  }

  function hideAllOverlays() {
    ['lcPauseOverlay', 'lcResultOverlay', 'lcStartOverlay', 'lcIntroOverlay', 'lcLevelsOverlay', 'lcSecretOverlay']
      .forEach(function (id) { setOverlay(id, false); });
    var fin = $('lcFinale');
    if (fin) fin.classList.remove('show');
  }

  function runToast(text) {
    var el = $('lcToast');
    if (!el || !text) return;
    clearTimeout(el._toastTimer);
    el.textContent = text;
    el.classList.remove('show'); void el.offsetWidth; el.classList.add('show');
    el._toastTimer = setTimeout(function () { el.classList.remove('show'); }, 2600);
  }

  function clearToast() {
    var el = $('lcToast');
    if (!el) return;
    clearTimeout(el._toastTimer);
    el.classList.remove('show');
  }

  // ------------------------------------------------------------------
  // DOM binding (lazy + defensive: init() may run before the section exists)
  // ------------------------------------------------------------------
  function on(id, fn) {
    var el = $(id);
    if (el) el.onclick = fn;
  }

  function bindOnce() {
    if (bound) return true;
    if (!$('screen-lucky-card') || !$('lcGrid')) return false;
    bound = true;

    on('lcExitBtn', quitGame);
    on('lcPauseBtn', pauseGame);
    on('lcResumeBtn', resumeGame);
    on('lcRestartBtn', restartLevel);
    on('lcQuitBtn', quitGame);
    on('lcPauseLevelsBtn', function () { AudioSys.play('click'); setOverlay('lcPauseOverlay', false); openLevels(true); });
    on('lcLevelsBtn', function () { AudioSys.play('click'); openLevels(false); });
    on('lcStartLevelsBtn', function () { AudioSys.play('click'); openLevels(false); });
    on('lcLevelsCloseBtn', closeLevels);
    on('lcStartBtn', function () { AudioSys.play('click'); beginLevel(pendingLevel); });
    on('lcIntroGoBtn', function () { AudioSys.play('click'); finishIntro(); });
    on('lcIntroSkipBtn', function () { AudioSys.play('back'); finishIntro(); });
    on('lcSecretBtn', closeSecret);

    $('lcGrid').addEventListener('click', function (e) {
      var btn = e.target.closest ? e.target.closest('.lc-card') : null;
      if (!btn) return;
      pickCard(+btn.getAttribute('data-idx'));
    });
    var row = $('lcSecretRow');
    if (row) {
      row.addEventListener('click', function (e) {
        var btn = e.target.closest ? e.target.closest('.lc-card') : null;
        if (!btn) return;
        pickSecret(+btn.getAttribute('data-idx'));
      });
    }
    var lg = $('lcLevelGrid');
    if (lg) {
      lg.addEventListener('click', function (e) {
        var btn = e.target.closest ? e.target.closest('.level-btn') : null;
        if (!btn) return;
        chooseLevel(+btn.getAttribute('data-level'), btn);
      });
    }
    return true;
  }

  // ------------------------------------------------------------------
  // Card elements
  // ------------------------------------------------------------------
  function buildCard(idx) {
    var b = document.createElement('button');
    b.type = 'button';
    b.className = 'lc-card';
    b.setAttribute('data-idx', idx);
    b.setAttribute('aria-label', 'Face-down card ' + (idx + 1));
    b.style.setProperty('--i', idx);
    b.innerHTML =
      '<span class="lc-card-inner">' +
        '<span class="lc-card-face lc-card-back"><span class="lc-card-emblem">❤</span></span>' +
        '<span class="lc-card-face lc-card-front">' +
          '<span class="lc-card-badge"></span>' +
          '<span class="lc-card-name"></span>' +
          '<span class="lc-card-value"></span>' +
        '</span>' +
      '</span>';
    return b;
  }

  function clearTypeClasses(btn) {
    Object.keys(TYPES).forEach(function (t) { btn.classList.remove('lc-type-' + t); });
  }

  function paintFront(btn, type, valueText, negative) {
    if (!btn) return;
    var def = TYPES[type];
    clearTypeClasses(btn);
    btn.classList.add('lc-type-' + type);
    btn.classList.toggle('is-negative', !!negative);
    btn.querySelector('.lc-card-badge').textContent = def.icon;
    btn.querySelector('.lc-card-name').textContent = def.name;
    var v = btn.querySelector('.lc-card-value');
    v.textContent = valueText || '';
    v.style.visibility = valueText ? '' : 'hidden';
  }

  function blankFront(btn) {
    if (!btn) return;
    clearTypeClasses(btn);
    btn.classList.remove('is-negative');
    btn.querySelector('.lc-card-badge').textContent = '';
    btn.querySelector('.lc-card-name').textContent = '';
    btn.querySelector('.lc-card-value').textContent = '';
  }

  function cardEl(idx) {
    var grid = $('lcGrid');
    return grid ? grid.querySelector('.lc-card[data-idx="' + idx + '"]') : null;
  }

  function floatText(btn, text, negative) {
    if (!btn) return;
    var f = document.createElement('span');
    f.className = 'lc-float' + (negative ? ' is-negative' : '');
    f.textContent = text;
    btn.appendChild(f);
    setTimeout(function () { if (f.parentNode) f.parentNode.removeChild(f); }, 1200);
  }

  function sparkleAt(btn, count) {
    if (!btn) return;
    var r = btn.getBoundingClientRect();
    Animations.floatParticles(r.left + r.width / 2, r.top + r.height * 0.35, { count: count || 8, spread: r.width, glyph: '✨' });
    btn.classList.remove('is-jackpot'); void btn.offsetWidth; btn.classList.add('is-jackpot');
  }

  function setLive(live) {
    var grid = $('lcGrid');
    if (!grid || !G) return;
    grid.classList.toggle('is-locked', !live);
    G.deck.forEach(function (c, i) {
      var b = cardEl(i);
      if (b) b.classList.toggle('is-live', live && !c.flipped);
    });
  }

  // ------------------------------------------------------------------
  // HUD
  // ------------------------------------------------------------------
  function updateHud() {
    var lvl = G ? G.def.n : pendingLevel;
    var label = $('lcLevelLabel');
    if (label) label.textContent = 'Level ' + lvl + ' of ' + MAX_LEVEL;
    var score = $('lcScore');
    if (score) score.textContent = G ? G.score : 0;
    var picks = $('lcPicks');
    if (picks) {
      var left = G ? G.picksLeft : LEVELS[lvl - 1].picks;
      picks.textContent = left > 0 ? left + (left === 1 ? ' pick' : ' picks') : 'done';
    }
  }

  function bumpScore() {
    Animations.pulse($('lcScoreStat'));
  }

  function setStatus(text) {
    var el = $('lcStatus');
    if (!el) return;
    el.textContent = text || '';
    el.classList.remove('is-new'); void el.offsetWidth; el.classList.add('is-new');
  }

  function setHint(text) {
    var el = $('lcHint');
    if (!el) return;
    el.textContent = text ? '💡 ' + text : '';
    el.classList.toggle('show', !!text);
  }

  function renderDeckRow(container, def) {
    if (!container) return;
    container.innerHTML = def.deck.map(function (t) {
      return '<span class="lc-chip lc-type-' + t + '" title="' + TYPES[t].name + '">' + TYPES[t].icon + '</span>';
    }).join('');
  }

  function showCombo(text) {
    var el = $('lcCombo');
    if (!el) return;
    el.textContent = text;
    el.classList.remove('show'); void el.offsetWidth; el.classList.add('show');
  }

  function showPeekBar(ms) {
    var bar = $('lcPeek'), fill = $('lcPeekFill');
    if (!bar || !fill) return;
    bar.classList.add('show');
    fill.style.transition = 'none';
    fill.style.width = '100%';
    void fill.offsetWidth;
    fill.style.transition = 'width ' + ms + 'ms linear';
    fill.style.width = '0%';
  }

  function hidePeekBar() {
    var bar = $('lcPeek');
    if (bar) bar.classList.remove('show');
  }

  // ------------------------------------------------------------------
  // Level lifecycle
  // ------------------------------------------------------------------
  function newLevelState(def) {
    return {
      def: def,
      deck: shuffle(def.deck.slice()).map(function (t) { return { type: t, flipped: false, picked: false, delta: 0 }; }),
      picksLeft: def.picks,
      score: 0,          // per-level running total (floored at 0)
      gains: 0,          // sum of positive deltas (drives love points)
      picks: [],         // main-grid types picked, for combo checks
      combosAwarded: {},
      log: [],           // { icon, text } for the result breakdown
      phase: 'dealing',  // dealing | peek | picking | resolving | secret | ending | done
      secret: null
    };
  }

  function applyDelta(delta) {
    G.score = Math.max(0, G.score + delta);
    if (delta > 0) G.gains += delta;
    updateHud();
    bumpScore();
  }

  function renderGrid() {
    var grid = $('lcGrid');
    if (!grid) return;
    grid.innerHTML = '';
    var n = G ? G.deck.length : 0;
    var cols = COLS_FOR[n] || 3;
    grid.style.setProperty('--lc-cols', cols);
    grid.style.setProperty('--lc-rows', Math.max(1, Math.ceil(n / cols)));
    grid.classList.remove('is-locked');
    for (var i = 0; i < n; i++) {
      var b = buildCard(i);
      b.classList.add('is-dealing');
      grid.appendChild(b);
    }
  }

  function showStartOverlay(n) {
    clearTimers();
    if (!bindOnce()) return;
    paused = false;
    G = null;
    pendingLevel = clampLevel(n);
    var def = LEVELS[pendingLevel - 1];
    hideAllOverlays();
    clearToast();
    hidePeekBar();
    var grid = $('lcGrid');
    if (grid) grid.innerHTML = '';
    setHint('');
    setStatus('');
    renderDeckRow($('lcDeckRow'), def);
    updateHud();

    var kicker = $('lcStartKicker');
    if (kicker) kicker.textContent = 'Level ' + def.n + ' of ' + MAX_LEVEL + (def.n === MAX_LEVEL ? ' · Finale' : '');
    var title = $('lcStartTitle');
    if (title) title.textContent = def.name;
    var desc = $('lcStartDesc');
    if (desc) desc.textContent = def.desc;
    renderDeckRow($('lcStartDeck'), def);
    var meta = $('lcStartMeta');
    if (meta) {
      var bits = [def.deck.length + ' cards', 'pick ' + def.picks];
      if (def.peek) bits.push((def.peek / 1000) + 's peek');
      if (def.combos.length) bits.push('pairs bonus');
      meta.textContent = bits.join(' · ');
    }
    setOverlay('lcStartOverlay', true);
  }

  function beginLevel(n) {
    clearTimers();
    if (!bindOnce()) return;
    hideAllOverlays();
    clearToast();
    hidePeekBar();
    paused = false;
    var def = LEVELS[clampLevel(n) - 1];
    pendingLevel = def.n;
    G = newLevelState(def);
    renderGrid();
    updateHud();
    setHint(def.hint);
    renderDeckRow($('lcDeckRow'), def);
    AudioSys.play('swap');

    var dealMs = 320 + G.deck.length * 55;
    if (def.peek) {
      setStatus('Watch closely…');
      schedule(startPeek, dealMs);
    } else {
      setStatus('Pick ' + def.picks + (def.picks === 1 ? ' card.' : ' cards.'));
      schedule(function () {
        G.phase = 'picking';
        setLive(true);
      }, dealMs);
    }
  }

  function startPeek() {
    if (!G) return;
    G.phase = 'peek';
    setStatus('Remember where they are…');
    G.deck.forEach(function (c, i) {
      var b = cardEl(i);
      paintFront(b, c.type, '', false);
      b.classList.add('is-peek');
      schedule(function () { b.classList.add('is-flipped'); }, i * 40);
    });
    AudioSys.play('swap');
    var flipIn = G.deck.length * 40 + 420;
    schedule(function () { showPeekBar(G.def.peek); }, flipIn);
    schedule(endPeek, flipIn + G.def.peek);
  }

  function endPeek() {
    if (!G) return;
    hidePeekBar();
    G.deck.forEach(function (c, i) {
      var b = cardEl(i);
      if (b) b.classList.remove('is-flipped');
    });
    AudioSys.play('slide');
    setStatus('Now pick ' + G.def.picks + '.');
    schedule(function () {
      G.deck.forEach(function (c, i) {
        var b = cardEl(i);
        if (b) { b.classList.remove('is-peek'); blankFront(b); }
      });
      G.phase = 'picking';
      setLive(true);
    }, 440);
  }

  // Resolve a main-grid card's outcome. Positive rewards scale with the
  // level; penalties stay small (-3 to -6) and never scale.
  function resolveOutcome(type) {
    var m = G.def.mult;
    switch (type) {
      case 'heart': return { delta: Math.round(10 * m), text: '❤️ A Heart. Solid.' };
      case 'star': return { delta: Math.round(randInt(8, 9) * m), text: '⭐ A Star.', flavor: Math.random() < 0.45 };
      case 'luck': return { delta: Math.round(randInt(3, 6) * m), text: '🍀 A little Luck.' };
      case 'bonus': return { delta: Math.round(randInt(18, 22) * m), text: '💎 Bonus! The big one.', jackpot: true };
      case 'challenge': {
        var f = consumeForce('challenge');
        var win = f ? f === 'win' : Math.random() < 0.5;
        if (win) return { delta: Math.round(randInt(11, 13) * m), text: '⚡ Challenge won.' };
        var pen = G.def.n >= 6 ? randInt(4, 6) : randInt(3, 5);
        return { delta: -pen, text: "⚡ A small sting. You'll win it back.", negative: true };
      }
      case 'secret': return { delta: 0, text: '🔐 A Secret…', secret: true };
      default: return { delta: 0, text: '' };
    }
  }

  function pickCard(idx) {
    if (!G || paused || G.phase !== 'picking' || G.picksLeft <= 0) return;
    var c = G.deck[idx];
    if (!c || c.flipped) return;
    var btn = cardEl(idx);
    if (!btn) return;

    G.phase = 'resolving';
    G.picksLeft -= 1;
    c.flipped = true;
    c.picked = true;
    var out = resolveOutcome(c.type);
    c.delta = out.delta;
    G.picks.push(c.type);

    paintFront(btn, c.type, out.secret ? 'Open' : fmtDelta(out.delta), out.negative);
    btn.classList.remove('is-dealing'); // let shake / jackpot animations take over
    setLive(false);
    btn.classList.add('is-flipped', 'is-picked');
    AudioSys.play('swap');
    updateHud();

    // land the feedback as the front face comes into view
    schedule(function () { applyOutcome(idx, c, out, btn); }, 300);
  }

  function applyOutcome(idx, c, out, btn) {
    if (!G) return;
    var isLastPick = G.picksLeft <= 0;

    if (!out.secret) {
      applyDelta(out.delta);
      floatText(btn, fmtDelta(out.delta), out.negative);
      G.log.push({ icon: TYPES[c.type].icon, text: fmtDelta(out.delta), negative: !!out.negative });
      setStatus(out.text + ' ' + fmtDelta(out.delta));
    } else {
      setStatus(out.text);
    }

    if (out.jackpot) {
      AudioSys.play('powerupPickup');
      sparkleAt(btn, 10);
      Animations.confettiBurst(18);
    } else if (out.secret) {
      AudioSys.play('unlock');
      sparkleAt(btn, 6);
    } else if (out.negative) {
      AudioSys.play('powerupExpire');
      Animations.shake(btn);
    } else if (c.type === 'challenge') {
      AudioSys.play('special');
    } else if (c.type === 'luck') {
      AudioSys.play('heart');
    } else {
      AudioSys.play('collect');
    }

    var comboFired = checkCombos();

    // light, occasional personal toasts - never on the final pick (the
    // level-complete message owns that moment) and never over a combo
    if (!out.secret && !comboFired) {
      if (c.type === 'star' && out.flavor) runToast(pickLine('star', STAR_LINES));
      else if (!isLastPick && !out.negative && Math.random() < 0.18) runToast(pickLine('flip', FLIP_LINES));
    }

    if (out.secret) {
      schedule(function () { openSecret(idx); }, 520);
      return;
    }
    afterPick();
  }

  function afterPick() {
    if (!G) return;
    if (G.picksLeft > 0) {
      G.phase = 'picking';
      setLive(true);
    } else {
      G.phase = 'ending';
      setLive(false);
      schedule(finishLevel, 800);
    }
  }

  function checkCombos() {
    if (!G || !G.def.combos.length) return false;
    var counts = {};
    G.picks.forEach(function (t) { counts[t] = (counts[t] || 0) + 1; });
    var fired = false;
    G.def.combos.forEach(function (cb) {
      if (G.combosAwarded[cb.id]) return;
      var need = {};
      cb.types.forEach(function (t) { need[t] = (need[t] || 0) + 1; });
      var ok = Object.keys(need).every(function (t) { return (counts[t] || 0) >= need[t]; });
      if (!ok) return;
      G.combosAwarded[cb.id] = true;
      var award = Math.round(cb.bonus * G.def.mult);
      applyDelta(award);
      G.log.push({ icon: cb.icon, text: cb.label + ' ' + fmtDelta(award), combo: true });
      showCombo(cb.icon + ' ' + cb.label + '! ' + fmtDelta(award));
      schedule(function () { AudioSys.play('reunite'); }, 180);
      fired = true;
    });
    return fired;
  }

  // ------------------------------------------------------------------
  // SECRET: either an extra pick between two hidden cards (one treasure,
  // one "just air"), or a small secret message plus a modest reward.
  // ------------------------------------------------------------------
  function openSecret(srcIdx) {
    if (!G) return;
    G.phase = 'secret';
    var mode = consumeForce('secret') || (Math.random() < 0.55 ? 'pick' : 'message');
    G.secret = { mode: mode, src: srcIdx, cards: null, done: false };

    var title = $('lcSecretTitle'), text = $('lcSecretText'), row = $('lcSecretRow'), btn = $('lcSecretBtn'), reward = $('lcSecretReward');
    if (row) row.innerHTML = '';
    if (reward) reward.textContent = '';

    if (mode === 'message') {
      var d = Math.round(6 * G.def.mult);
      applyDelta(d);
      G.log.push({ icon: '🔓', text: fmtDelta(d) });
      G.secret.done = true;
      if (title) title.textContent = '🔓 A little secret';
      if (text) text.textContent = pickLine('secret', SECRET_LINES);
      if (reward) reward.textContent = fmtDelta(d) + ' for listening';
      if (row) row.style.display = 'none';
      if (btn) btn.style.display = '';
      floatText(cardEl(srcIdx), fmtDelta(d), false);
      setStatus('🔐 A Secret, and a little something. ' + fmtDelta(d));
    } else {
      G.secret.cards = shuffle(['treasure', 'fizzle']);
      if (title) title.textContent = '🔓 Two more cards';
      if (text) text.textContent = 'One is a treasure. One is just air. Pick one.';
      if (row) {
        row.style.display = '';
        G.secret.cards.forEach(function (t, i) {
          var b = buildCard(i);
          b.classList.add('is-live', 'is-dealing');
          row.appendChild(b);
        });
      }
      if (btn) btn.style.display = 'none';
    }
    setOverlay('lcSecretOverlay', true);
    AudioSys.play('special');
  }

  function pickSecret(i) {
    if (!G || paused || G.phase !== 'secret' || !G.secret || G.secret.mode !== 'pick' || G.secret.done) return;
    var row = $('lcSecretRow');
    var btn = row ? row.querySelector('.lc-card[data-idx="' + i + '"]') : null;
    if (!btn) return;
    G.secret.done = true;
    var type = G.secret.cards[i];
    var delta = type === 'treasure' ? Math.round(randInt(14, 16) * G.def.mult) : -3;
    paintFront(btn, type, fmtDelta(delta), delta < 0);
    Array.prototype.forEach.call(row.querySelectorAll('.lc-card'), function (b) { b.classList.remove('is-live', 'is-dealing'); });
    btn.classList.add('is-flipped', 'is-picked');
    AudioSys.play('swap');

    schedule(function () {
      applyDelta(delta);
      floatText(btn, fmtDelta(delta), delta < 0);
      G.log.push({ icon: TYPES[type].icon, text: fmtDelta(delta), negative: delta < 0 });
      if (delta > 0) {
        AudioSys.play('powerupPickup');
        sparkleAt(btn, 10);
        Animations.confettiBurst(16);
        setStatus('🔓 Secret treasure! ' + fmtDelta(delta));
      } else {
        AudioSys.play('powerupExpire');
        Animations.shake(btn);
        setStatus('🔓 Just air this time. ' + fmtDelta(delta));
      }
      // reveal the one they didn't take
      var other = row.querySelector('.lc-card[data-idx="' + (1 - i) + '"]');
      var otherType = G.secret.cards[1 - i];
      if (other) {
        paintFront(other, otherType, '', false);
        other.classList.add('is-flipped', 'is-missed');
      }
      var reward = $('lcSecretReward');
      if (reward) reward.textContent = delta > 0 ? 'Treasure! ' + fmtDelta(delta) : 'Just air. ' + fmtDelta(delta) + ', barely a scratch.';
      var b2 = $('lcSecretBtn');
      if (b2) b2.style.display = '';
    }, 320);
  }

  function closeSecret() {
    if (!G || G.phase !== 'secret' || !G.secret || !G.secret.done) return;
    AudioSys.play('click');
    setOverlay('lcSecretOverlay', false);
    G.secret = null;
    afterPick();
  }

  // ------------------------------------------------------------------
  // Level end
  // ------------------------------------------------------------------
  function finishLevel() {
    if (!G) return;
    G.phase = 'done';
    setLive(false);
    var unpicked = [];
    G.deck.forEach(function (c, i) { if (!c.flipped) unpicked.push(i); });
    unpicked.forEach(function (i, k) {
      schedule(function () {
        var b = cardEl(i);
        if (!b) return;
        paintFront(b, G.deck[i].type, '', false);
        b.classList.add('is-flipped', 'is-missed');
        G.deck[i].flipped = true;
      }, k * 70);
    });
    if (unpicked.length) AudioSys.play('slide');
    setStatus('Here is what the others were hiding.');
    var revealMs = unpicked.length * 70 + 900;
    if (G.def.n === MAX_LEVEL) {
      // finale: a bigger, separate celebration beat before the result card
      schedule(showFinaleBanner, revealMs);
      schedule(showResult, revealMs + 2600);
    } else {
      schedule(showResult, revealMs);
    }
  }

  // Own banner (not Animations.celebrate) so it is centred inside this
  // screen and never overlaps the result card. Created lazily, like
  // heartdodge's milestone banner.
  function showFinaleBanner() {
    var screen = $('screen-lucky-card');
    if (!screen) return;
    var el = $('lcFinale');
    if (!el) {
      el = document.createElement('div');
      el.id = 'lcFinale';
      el.className = 'lc-finale';
      screen.appendChild(el);
    }
    el.innerHTML = '<div class="lc-finale-icon">🃏💝</div><h3>All seven decks, cleared</h3><p>Every pick was yours. I liked watching every one.</p>';
    el.classList.remove('show'); void el.offsetWidth; el.classList.add('show');
    AudioSys.play('unlock');
    Animations.confettiBurst(40);
    schedule(function () { Animations.confettiBurst(30); }, 700);
  }

  function ratingFor(score, def) {
    if (score >= def.great) return 3;
    if (score >= def.good) return 2;
    return 1;
  }

  function showResult() {
    if (!G) return;
    var def = G.def;
    var st = lcState();
    var prevBest = st.bestScore || 0;
    var prevCompleted = st.levelsCompleted || 0;
    var levelScore = G.score;

    // levelsCompleted is a high-water mark (levels unlock in order, so
    // the highest level number cleared == number of distinct levels cleared)
    Minigames.recordResult('luckyCard', 'levelsCompleted', def.n);
    Minigames.recordResult('luckyCard', 'bestScore', levelScore);
    // recordResult bumps timesPlayed on every call; two calls == one level played
    st.timesPlayed = Math.max(0, (st.timesPlayed || 0) - 1);
    var firstClear = def.n === (st.currentLevel || 1);
    if (firstClear && def.n < MAX_LEVEL) st.currentLevel = def.n + 1;
    Storage.save();

    var lp = Math.max(2, Math.round(G.gains * 0.5));
    Minigames.awardLovePoints(lp);

    var newCompleted = st.levelsCompleted || 0;
    var msg = null;
    if (newCompleted > prevCompleted) msg = Minigames.checkMessageUnlock('luckyCard', newCompleted);
    if (!msg && Messages.shouldShow(0.4)) msg = Messages.get('levelComplete');

    var rating = ratingFor(levelScore, def);
    var isBest = levelScore > prevBest && levelScore > 0;
    var isFinale = def.n === MAX_LEVEL;
    var heading = isFinale ? 'All seven. Every choice yours.' :
      rating === 3 ? 'That was a lucky one.' :
      rating === 2 ? 'Nicely picked.' : 'Level ' + def.n + ' done.';
    var sub = rating === 3 ? 'Lucky hands.' : rating === 2 ? 'Good instincts.' : 'The cards were a bit shy today.';

    var hearts = '';
    for (var i = 1; i <= 3; i++) hearts += '<span class="lc-rating-heart' + (i <= rating ? ' is-on' : '') + '">❤</span>';

    var breakdown = G.log.map(function (e) {
      return '<span class="lc-break' + (e.negative ? ' is-negative' : '') + (e.combo ? ' is-combo' : '') + '">' + e.icon + ' ' + e.text + '</span>';
    }).join('');

    var card = $('lcResultCard');
    if (!card) return;
    card.innerHTML =
      '<div class="lc-result-kicker">' + (isBest ? 'New best score' : 'Level ' + def.n + ' of ' + MAX_LEVEL) + '</div>' +
      '<div class="lc-result-icon">' + (isFinale ? '💝' : '🃏') + '</div>' +
      '<h3>' + heading + '</h3>' +
      '<div class="lc-result-score">' + levelScore + '<small>points</small></div>' +
      '<div class="lc-result-rating" aria-label="' + rating + ' of 3">' + hearts + '</div>' +
      '<p class="lc-result-sub">' + sub + ' +' + lp + ' love points.</p>' +
      (breakdown ? '<div class="lc-result-breakdown">' + breakdown + '</div>' : '') +
      (isFinale ? '' : '<button class="btn btn-primary" id="lcNextBtn" type="button">Next Level</button>') +
      '<button class="btn ' + (isFinale ? 'btn-primary' : 'btn-ghost') + '" id="lcAgainBtn" type="button">Play Again</button>' +
      '<button class="btn btn-ghost" id="lcResultLevelsBtn" type="button">Choose Level</button>' +
      '<button class="btn btn-ghost" id="lcBackBtn" type="button">Back to Sweet Games</button>';
    setOverlay('lcResultOverlay', true);

    on('lcNextBtn', function () { AudioSys.play('click'); showStartOverlay(def.n + 1); });
    on('lcAgainBtn', function () { AudioSys.play('click'); beginLevel(def.n); });
    on('lcResultLevelsBtn', function () { AudioSys.play('click'); openLevels(false); });
    on('lcBackBtn', function () {
      clearTimers();
      setOverlay('lcResultOverlay', false);
      AudioSys.play('back');
      global.HSBus.emit('nav', 'minigames-select');
    });

    AudioSys.play('levelWin');
    if (isFinale || rating === 3) Animations.confettiBurst(isFinale ? 30 : 22);
    // Shown right away (not via schedule) so a fast "Next Level" tap can
    // never cancel a ladder line that checkMessageUnlock already consumed.
    // The toast sits above the result overlay (see .lc-toast z-index).
    if (msg) runToast(msg);
  }

  // ------------------------------------------------------------------
  // Level select
  // ------------------------------------------------------------------
  function renderLevelGrid() {
    var grid = $('lcLevelGrid');
    if (!grid) return;
    var cur = unlockedUpTo();
    var done = lcState().levelsCompleted || 0;
    grid.innerHTML = LEVELS.map(function (d) {
      var locked = d.n > cur;
      var cls = 'level-btn' + (locked ? ' locked' : '') + (d.n === cur && d.n > done ? ' current' : '');
      return '<button class="' + cls + '" type="button" data-level="' + d.n + '" title="' + d.name + '">' + (locked ? '🔒' : d.n) + '</button>';
    }).join('');
  }

  function openLevels(fromPause) {
    if (!bindOnce()) return;
    levelsOpenedFromPause = !!fromPause;
    // freeze an in-progress level while the menu is open
    if (G && G.phase !== 'done') paused = true;
    renderLevelGrid();
    setOverlay('lcLevelsOverlay', true);
  }

  function closeLevels() {
    AudioSys.play('back');
    setOverlay('lcLevelsOverlay', false);
    if (levelsOpenedFromPause) { setOverlay('lcPauseOverlay', true); return; }
    if (G && G.phase !== 'done') paused = false;
  }

  function chooseLevel(n, btn) {
    if (!n) return;
    if (n > unlockedUpTo()) {
      Animations.shake(btn);
      AudioSys.play('invalid');
      return;
    }
    AudioSys.play('click');
    showStartOverlay(n);
  }

  // ------------------------------------------------------------------
  // Intro (first time only)
  // ------------------------------------------------------------------
  function showIntro() {
    clearTimers();
    hideAllOverlays();
    var l1 = $('lcIntroLine1'), l2 = $('lcIntroLine2');
    if (l1) l1.textContent = INTRO_LINES[0];
    if (l2) l2.textContent = INTRO_LINES[1];
    setOverlay('lcIntroOverlay', true);
  }

  function finishIntro() {
    var st = lcState();
    st.introSeen = true;
    Storage.save();
    setOverlay('lcIntroOverlay', false);
    beginLevel(1);
  }

  // ------------------------------------------------------------------
  // Pause / restart / quit
  // ------------------------------------------------------------------
  function pauseGame() {
    if (!G || G.phase === 'done') return;
    AudioSys.play('click');
    paused = true;
    setOverlay('lcPauseOverlay', true);
  }

  function resumeGame() {
    AudioSys.play('click');
    paused = false;
    setOverlay('lcPauseOverlay', false);
  }

  function restartLevel() {
    AudioSys.play('click');
    beginLevel(G ? G.def.n : pendingLevel);
  }

  function quitGame() {
    clearTimers();
    paused = false;
    G = null;
    hideAllOverlays();
    clearToast();
    AudioSys.play('back');
    global.HSBus.emit('nav', 'minigames-select');
  }

  // ------------------------------------------------------------------
  // Public API
  // ------------------------------------------------------------------
  var LuckyCard = {
    init: function () {
      bindOnce();
    },

    start: function () {
      clearTimers();
      if (!bindOnce()) return;
      paused = false;
      G = null;
      hideAllOverlays();
      clearToast();
      hidePeekBar();
      var st = lcState();
      if (!st.introSeen && (st.levelsCompleted || 0) === 0) {
        pendingLevel = 1;
        var grid = $('lcGrid');
        if (grid) grid.innerHTML = '';
        setHint('');
        setStatus('');
        renderDeckRow($('lcDeckRow'), LEVELS[0]);
        updateHud();
        showIntro();
      } else {
        showStartOverlay(unlockedUpTo());
      }
    },

    debugState: function () {
      var st = global.Storage && global.Storage.state ? lcState() : null;
      return {
        bound: bound,
        paused: paused,
        pendingLevel: pendingLevel,
        level: G ? G.def.n : null,
        phase: G ? G.phase : 'idle',
        picksLeft: G ? G.picksLeft : null,
        score: G ? G.score : 0,
        gains: G ? G.gains : 0,
        deck: G ? G.deck.map(function (c) { return { type: c.type, flipped: c.flipped, picked: c.picked, delta: c.delta }; }) : [],
        combosAwarded: G ? Object.assign({}, G.combosAwarded) : {},
        secret: G && G.secret ? Object.assign({}, G.secret) : null,
        log: G ? G.log.slice() : [],
        pendingTimers: Object.keys(timers).length,
        forced: Object.assign({}, forced),
        saved: st ? Object.assign({}, st) : null
      };
    },

    // Starts level n immediately, bypassing the lock (QA only).
    __debugJumpToLevel: function (n) { beginLevel(n); return !!G; },

    // Changes the type of a not-yet-flipped card in the current level.
    __debugForceCardType: function (idx, type) {
      if (!G || !TYPES[type] || type === 'treasure' || type === 'fizzle') return false;
      var c = G.deck[idx];
      if (!c || c.flipped) return false;
      c.type = type;
      return true;
    },

    // One-shot outcome override for the next CHALLENGE ('win'|'lose') or
    // SECRET ('pick'|'message') resolved.
    __debugForceOutcome: function (kind, value) {
      if (kind === 'challenge' && (value === 'win' || value === 'lose')) { forced.challenge = value; return true; }
      if (kind === 'secret' && (value === 'pick' || value === 'message')) { forced.secret = value; return true; }
      return false;
    },

    __debugPick: function (idx) { pickCard(idx); return G ? G.phase : null; },
    __debugPickSecret: function (i) { pickSecret(i); return G && G.secret ? G.secret.done : false; },
    __debugCloseSecret: function () { closeSecret(); },
    __debugSkipPeek: function () {
      if (!G || G.phase !== 'peek') return false;
      clearTimers();
      endPeek();
      return true;
    },
    __debugResetProgress: function () {
      var st = lcState();
      st.bestScore = 0; st.levelsCompleted = 0; st.currentLevel = 1; st.messagesSeen = 0; st.timesPlayed = 0; st.introSeen = false;
      Storage.save();
      return Object.assign({}, st);
    },
    __debugUnlockAll: function () {
      lcState().currentLevel = MAX_LEVEL;
      Storage.save();
      return true;
    }
  };

  global.LuckyCard = LuckyCard;
})(window);
