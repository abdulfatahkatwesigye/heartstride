/* ==========================================================================
   Heartstride - dontbreak.js
   Don't Let Us Break: two hearts sit near the bottom of the screen - yours
   (rose, left) and mine (gold/lilac, right) - joined by a thin glowing
   thread. Good things (Love, Communication, Understanding, Laughter, Trust,
   Patience) and bad things (Misunderstanding, Distance, Anger, Overthinking,
   Silence) drift down toward one heart or the other. Nadia drags a single
   pair of protective hands around the whole playfield:

     - a good thing that reaches its heart untouched still heals it a
       little (love arriving is always good), but catching it in flight
       heals it AND earns bonus points / love points and grows the combo;
     - a bad thing that reaches its heart hurts it, unless the hands block
       it first, which destroys it harmlessly.

   If EITHER heart runs out of strength, it breaks and the run ends - so the
   core decision, every second, is where to be.

   Difficulty escalates in time-based STAGES within one continuous run (the
   Keep the Flame pattern, not discrete levels): a gentle one-sided intro,
   then both hearts, then speed, then mixed sizes + mid-flight feints, then
   (110s+) simultaneous volleys, drifting heart anchors, reversals and an
   endless ramp. Four protective abilities (Shield, Slow, Clear, Heal) unlock
   at stage 4 with limited charges + cooldowns, shown as tappable chips
   built with the same persistent-chip-reuse pattern as Heart Dodge.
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

  var GAME_KEY = 'dontBreak';
  var MAX_HP = 100;
  var BREAK_ANIM_SECS = 1.15;
  var ABILITY_UNLOCK_AT = 70; // start of stage 4
  var MAX_CHARGES = 3;

  // Heart identities. Side 0 = left (yours), side 1 = right (mine).
  var HEARTS = [
    { name: 'You', owner: 'Your heart', light: '#ffd0df', base: '#ff5d8f', dark: '#c2185b', glow: '#ff5d8f', ring: '#ff8fb1' },
    { name: 'Me', owner: 'My heart', light: '#fff4d1', base: '#ffd166', dark: '#a883ff', glow: '#ffd166', ring: '#e7c7ff' }
  ];

  var POSITIVE_TYPES = [
    { id: 'love', label: 'Love', glyph: '❤️', color: '#ff5d8f', heal: 7 },
    { id: 'communication', label: 'Communication', glyph: '💬', color: '#7fd4ff', heal: 5 },
    { id: 'understanding', label: 'Understanding', glyph: '🤝', color: '#ffb199', heal: 6 },
    { id: 'laughter', label: 'Laughter', glyph: '😂', color: '#ffd166', heal: 4, bonus: 6 },
    { id: 'trust', label: 'Trust', glyph: '✨', color: '#c9a7ff', heal: 7 },
    { id: 'patience', label: 'Patience', glyph: '🌱', color: '#8fe3a8', heal: 5 }
  ];

  // Each negative has its own personality so they read differently at a
  // glance even before you parse the glyph.
  var NEGATIVE_TYPES = [
    { id: 'misunderstanding', label: 'Misunderstanding', glyph: '💔', rim: '#ff3b6b', weight: 26, dmg: 15, minStage: 1, speedMul: 1, rMul: 1, motion: 'straight' },
    { id: 'distance', label: 'Distance', glyph: '🌧️', rim: '#6fa8ff', weight: 20, dmg: 12, minStage: 1, speedMul: 0.8, rMul: 1.2, motion: 'straight' },
    { id: 'overthinking', label: 'Overthinking', glyph: '💭', rim: '#b98cff', weight: 18, dmg: 11, minStage: 1, speedMul: 0.95, rMul: 1, motion: 'wobble' },
    { id: 'anger', label: 'Anger', glyph: '⚡', rim: '#ffb02e', weight: 18, dmg: 18, minStage: 2, speedMul: 1.35, rMul: 0.85, motion: 'zigzag' },
    { id: 'silence', label: 'Silence', glyph: '🤐', rim: '#9aa4b8', weight: 16, dmg: 14, minStage: 3, speedMul: 1, rMul: 1, motion: 'fade' }
  ];

  var ABILITIES = [
    { id: 'shield', label: 'Shield', icon: '🛡️', color: '#c9a7ff', duration: 4, cooldown: 14, key: '1', desc: 'Nothing gets through to either of us.' },
    { id: 'slowMotion', label: 'Slow', icon: '🐢', color: '#7fd4ff', duration: 5, cooldown: 14, key: '2', desc: 'Everything slows down.' },
    { id: 'clearScreen', label: 'Clear', icon: '🌈', color: '#ffd166', duration: 0, cooldown: 18, key: '3', desc: 'Every worry on screen, gone.' },
    { id: 'heal', label: 'Heal', icon: '💗', color: '#ff5d8f', duration: 0, cooldown: 14, key: '4', desc: 'The weaker heart gets its strength back.' }
  ];
  var ABILITY_BY_ID = {};
  ABILITIES.forEach(function (a) { ABILITY_BY_ID[a.id] = a; });
  var ABILITY_ALIASES = { shield: 'shield', slow: 'slowMotion', slowmo: 'slowMotion', slowmotion: 'slowMotion', clear: 'clearScreen', clearscreen: 'clearScreen', heal: 'heal' };

  var MILESTONES = [10, 30, 60, 120, 240];
  var STAGE_BANNERS = {
    2: 'Stage 2 · Both of us now',
    3: 'Stage 3 · Faster',
    4: 'Stage 4 · Watch for feints',
    5: 'Stage 5 · Hold on to us'
  };

  var G = null;
  var stars = null;

  // ------------------------------------------------------------------
  // Small safe helpers (tolerate missing DOM / globals)
  // ------------------------------------------------------------------
  function $(id) { return document.getElementById(id); }
  function sfx(name) { if (global.AudioSys) global.AudioSys.play(name); }
  function clamp(v, a, b) { return v < a ? a : (v > b ? b : v); }
  function lerp(a, b, t) { return a + (b - a) * t; }
  function setOverlay(id, on) { var el = $(id); if (el) el.classList[on ? 'add' : 'remove']('active'); }
  function isActiveScreen() { return !!(wrap && wrap.classList.contains('active')); }

  // ------------------------------------------------------------------
  // Stages
  // ------------------------------------------------------------------
  function stageAt(elapsed) {
    if (elapsed < 15) return 1;
    if (elapsed < 40) return 2;
    if (elapsed < 70) return 3;
    if (elapsed < 110) return 4;
    return 5 + Math.floor((elapsed - 110) / 40); // endless: +1 stage every 40s
  }

  function currentStage() { return G ? stageAt(G.elapsed) : 1; }

  // speed values are in "reference screen heights per second"
  function stageConfig(stage) {
    switch (stage) {
      case 1: return { gap: [1.25, 1.7], posChance: 0.56, bias: 0.9, speed: [0.11, 0.13], sizeVar: false, feint: 0, reverse: 0, volley: 0, drift: false, maxNeg: 2, dmgMult: 0.8 };
      case 2: return { gap: [0.95, 1.3], posChance: 0.47, bias: 0.5, speed: [0.14, 0.17], sizeVar: false, feint: 0, reverse: 0, volley: 0, drift: false, maxNeg: 4, dmgMult: 1 };
      case 3: return { gap: [0.8, 1.1], posChance: 0.44, bias: 0.5, speed: [0.2, 0.24], sizeVar: false, feint: 0, reverse: 0, volley: 0.06, drift: false, maxNeg: 5, dmgMult: 1 };
      case 4: return { gap: [0.7, 0.98], posChance: 0.42, bias: 0.5, speed: [0.16, 0.3], sizeVar: true, feint: 0.22, reverse: 0, volley: 0.12, drift: false, maxNeg: 6, dmgMult: 1.05 };
      default: {
        var i = G ? clamp((G.elapsed - 110) / 200, 0, 1) : 0; // ramps over ~3.3 more minutes
        return {
          gap: [Math.max(0.42, 0.62 - 0.16 * i), Math.max(0.6, 0.86 - 0.22 * i)],
          posChance: 0.4 - 0.05 * i, bias: 0.5,
          speed: [0.19 + 0.05 * i, 0.32 + 0.06 * i],
          sizeVar: true, feint: 0.24, reverse: 0.14 + 0.06 * i, volley: 0.32 + 0.2 * i,
          drift: true, maxNeg: 7 + Math.round(2 * i), dmgMult: 1.1 + 0.2 * i
        };
      }
    }
  }

  // ------------------------------------------------------------------
  // State
  // ------------------------------------------------------------------
  function heartRadius() { return clamp(Math.min(cssW, cssH) * 0.075, 24, 38); }
  function shieldRadius() { return clamp(Math.min(cssW, cssH) * 0.085, 28, 40); }
  function objRadius() { return clamp(Math.min(cssW, cssH) * 0.048, 17, 24); }

  function newGameState() {
    var st = {
      hearts: [
        { hp: MAX_HP, x: 0, y: 0, baseX: 0, baseY: 0, r: heartRadius(), phase: Math.random() * 6.28, flash: 0, heal: 0, danger: false },
        { hp: MAX_HP, x: 0, y: 0, baseX: 0, baseY: 0, r: heartRadius(), phase: Math.random() * 6.28, flash: 0, heal: 0, danger: false }
      ],
      sx: cssW / 2, sy: cssH * 0.55, targetX: cssW / 2, targetY: cssH * 0.55,
      shieldR: shieldRadius(), shieldPulse: 0,
      objects: [], particles: [], popups: [],
      elapsed: 0, stage: 1, spawnTimer: 0, spawnGap: 1.4,
      favorSide: Math.random() < 0.5 ? 0 : 1,
      driftAmt: 0,
      score: 0, combo: 0, multiplier: 1,
      caught: 0, blocked: 0, damageTaken: 0,
      pendingLove: 0,
      hitMilestones: {}, powerups: {},
      abilities: {}, abilitiesUnlocked: false,
      shake: 0, redFlash: 0, redSide: -1,
      over: false, overT: 0, brokenSide: -1, finalTime: 0, prevBest: 0,
      time: 0
    };
    ABILITIES.forEach(function (a) { st.abilities[a.id] = { charges: 0, cd: 0 }; });
    return st;
  }

  function layout() {
    if (!G) return;
    var hr = heartRadius();
    var bottomReserve = 84; // leaves room for the ability chip bar
    var y = Math.max(cssH * 0.55, cssH - bottomReserve - hr - 26);
    G.hearts[0].baseX = cssW * 0.25; G.hearts[1].baseX = cssW * 0.75;
    G.hearts[0].baseY = G.hearts[1].baseY = y;
    G.hearts.forEach(function (h) {
      h.r = hr;
      if (!h.x) { h.x = h.baseX; h.y = h.baseY; }
    });
    G.shieldR = shieldRadius();
  }

  // ------------------------------------------------------------------
  // Canvas + input
  // ------------------------------------------------------------------
  function ensureCanvas() {
    if (canvas) return true;
    canvas = $('dnbCanvas');
    wrap = $('screen-dont-break');
    if (!canvas || !wrap) { canvas = null; wrap = null; return false; }
    ctx = canvas.getContext('2d');
    window.addEventListener('resize', resizeCanvas);
    document.addEventListener('visibilitychange', function () {
      if (document.hidden && running && !paused && G && !G.over && isActiveScreen()) pauseGame();
    });
    bindInput();
    return true;
  }

  function resizeCanvas() {
    if (!canvas || !wrap) return;
    cssW = wrap.clientWidth || window.innerWidth;
    cssH = wrap.clientHeight || window.innerHeight;
    canvas.style.width = cssW + 'px';
    canvas.style.height = cssH + 'px';
    canvas.width = Math.round(cssW * DPR);
    canvas.height = Math.round(cssH * DPR);
    ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
    if (G) {
      layout();
      G.hearts.forEach(function (h) { h.x = h.baseX; h.y = h.baseY; });
      G.targetX = clamp(G.targetX, 20, cssW - 20);
      G.targetY = clamp(G.targetY, 20, cssH - 20);
    }
  }

  // Full 2D drag/swipe, bound redundantly (pointer + touch + keys) exactly
  // like Heart Dodge so every device is covered. On touch the hands sit a
  // little above the fingertip so the finger never hides what it's blocking.
  function bindInput() {
    var dragging = false;
    var TOUCH_LIFT = 30;
    function setTarget(clientX, clientY, isTouch) {
      if (!canvas || !G) return;
      var rect = canvas.getBoundingClientRect();
      G.targetX = clamp(clientX - rect.left, 20, cssW - 20);
      G.targetY = clamp(clientY - rect.top - (isTouch ? TOUCH_LIFT : 0), 20, cssH - 20);
    }
    function firstTouch(e) { return (e.targetTouches && e.targetTouches[0]) || (e.touches && e.touches[0]); }
    canvas.addEventListener('pointerdown', function (e) { dragging = true; setTarget(e.clientX, e.clientY, e.pointerType === 'touch'); });
    canvas.addEventListener('pointermove', function (e) {
      // Mouse follows freely (arcade feel on desktop); touch/pen follow while dragging.
      if (dragging || e.pointerType === 'mouse') setTarget(e.clientX, e.clientY, e.pointerType === 'touch');
    });
    window.addEventListener('pointerup', function () { dragging = false; });
    canvas.addEventListener('touchstart', function (e) { dragging = true; var t = firstTouch(e); if (t) setTarget(t.clientX, t.clientY, true); }, { passive: true });
    canvas.addEventListener('touchmove', function (e) { var t = firstTouch(e); if (t) setTarget(t.clientX, t.clientY, true); }, { passive: true });
    canvas.addEventListener('touchend', function () { dragging = false; }, { passive: true });

    document.addEventListener('keydown', function (e) {
      if (!isActiveScreen()) return;
      if (e.key === 'Escape' || e.key === 'p' || e.key === 'P') {
        if (running && G && !G.over) { if (paused) resumeGame(); else pauseGame(); }
        return;
      }
      if (!running || paused || !G || G.over) return;
      var step = 40;
      if (e.key === 'ArrowLeft' || e.key === 'a') G.targetX = Math.max(20, G.targetX - step);
      else if (e.key === 'ArrowRight' || e.key === 'd') G.targetX = Math.min(cssW - 20, G.targetX + step);
      else if (e.key === 'ArrowUp' || e.key === 'w') G.targetY = Math.max(20, G.targetY - step);
      else if (e.key === 'ArrowDown' || e.key === 's') G.targetY = Math.min(cssH - 20, G.targetY + step);
      else {
        for (var i = 0; i < ABILITIES.length; i++) {
          if (e.key === ABILITIES[i].key) { activatePowerup(ABILITIES[i].id); break; }
        }
      }
    });
  }

  // ------------------------------------------------------------------
  // Spawning
  // ------------------------------------------------------------------
  function pickNegative(stage) {
    var pool = NEGATIVE_TYPES.filter(function (d) { return d.minStage <= stage; });
    var total = pool.reduce(function (a, b) { return a + b.weight; }, 0);
    var r = Math.random() * total;
    for (var i = 0; i < pool.length; i++) {
      r -= pool[i].weight;
      if (r <= 0) return pool[i];
    }
    return pool[0];
  }

  function pickPositive() { return POSITIVE_TYPES[Math.floor(Math.random() * POSITIVE_TYPES.length)]; }

  function countNegatives() {
    var n = 0;
    for (var i = 0; i < G.objects.length; i++) if (G.objects[i].kind === 'neg') n++;
    return n;
  }

  function pickSide(cfg) {
    if (cfg.bias !== 0.5) return Math.random() < cfg.bias ? G.favorSide : 1 - G.favorSide;
    return Math.random() < 0.5 ? 0 : 1;
  }

  function spawnObject(kind, side, cfg, stage) {
    var def = kind === 'pos' ? pickPositive() : pickNegative(stage);
    var h = G.hearts[side];
    var sx = side === 0 ? cssW * (0.06 + Math.random() * 0.55) : cssW * (0.39 + Math.random() * 0.55);
    var sy = -28 - Math.random() * 24;
    var ref = Math.max(cssH, 520);
    var speed = lerp(cfg.speed[0], cfg.speed[1], Math.random()) * ref * (def.speedMul || 1);
    if (kind === 'pos') speed *= 0.88;
    var dx = h.x - sx, dy = h.y - sy;
    var dist = Math.hypot(dx, dy) || 1;
    // Fairness floor: nothing ever arrives faster than ~1.5s after appearing.
    speed = Math.min(speed, dist / 1.5);
    var r = objRadius() * (def.rMul || 1) * (cfg.sizeVar ? (0.8 + Math.random() * 0.55) : 1);
    var ob = {
      kind: kind, def: def, side: side,
      x: sx, y: sy, sy0: sy, vx: (dx / dist) * speed, vy: (dy / dist) * speed, speed: speed,
      r: r, life: 0, rot: 0, spin: kind === 'neg' ? (Math.random() - 0.5) * 2.2 : (Math.random() - 0.5) * 0.8,
      phase: Math.random() * Math.PI * 2, turn: 2.6, trail: [],
      feintAt: 0, feinted: false, reverseAt: 0, reversed: false, reversing: 0, flash: 0, alpha: 1
    };
    if (kind === 'neg') {
      if (cfg.feint && Math.random() < cfg.feint) ob.feintAt = 0.3 + Math.random() * 0.2;
      else if (cfg.reverse && Math.random() < cfg.reverse) ob.reverseAt = 0.28 + Math.random() * 0.2;
    }
    G.objects.push(ob);
    return ob;
  }

  function spawnTick(cfg, stage) {
    var negs = countNegatives();
    var isPos = Math.random() < cfg.posChance || negs >= cfg.maxNeg;
    var side = pickSide(cfg);
    spawnObject(isPos ? 'pos' : 'neg', side, cfg, stage);
    // Simultaneous threats to BOTH hearts - the real "choose where to be" moment.
    if (cfg.volley && Math.random() < cfg.volley && negs + 1 < cfg.maxNeg) {
      spawnObject('neg', 1 - side, cfg, stage);
    }
  }

  // ------------------------------------------------------------------
  // Update
  // ------------------------------------------------------------------
  function slowMult() { return G.powerups.slowMotion ? 0.4 : 1; }

  function update(dt) {
    if (!running || paused) return;
    G.time += dt;

    if (G.over) {
      G.overT += dt;
      updateParticles(dt);
      G.shake *= Math.exp(-dt * 6);
      if (G.redFlash > 0) G.redFlash = Math.max(0, G.redFlash - dt);
      if (G.overT >= BREAK_ANIM_SECS) finalizeEnd();
      return;
    }

    G.elapsed += dt;
    G.score += dt * 2;

    var stage = currentStage();
    if (stage !== G.stage) onStageChange(G.stage, stage);
    var cfg = stageConfig(stage);

    if (!G.abilitiesUnlocked && G.elapsed >= ABILITY_UNLOCK_AT) unlockAbilities();

    // timed effects
    Object.keys(G.powerups).forEach(function (id) {
      var p = G.powerups[id];
      p.timeLeft -= dt;
      if (p.timeLeft <= 0) {
        delete G.powerups[id];
        sfx('powerupExpire');
      }
    });
    ABILITIES.forEach(function (a) {
      var ab = G.abilities[a.id];
      if (ab.cd > 0) ab.cd = Math.max(0, ab.cd - dt);
    });

    // heart anchors: idle drift from stage 5 on, eased in so it never jumps
    G.driftAmt = cfg.drift ? Math.min(1, G.driftAmt + dt / 5) : Math.max(0, G.driftAmt - dt / 2);
    G.hearts.forEach(function (h, i) {
      var dir = i === 0 ? 1 : -1;
      h.x = h.baseX + Math.sin(G.elapsed * 0.7 + h.phase) * cssW * 0.07 * G.driftAmt * dir;
      h.y = h.baseY + Math.sin(G.elapsed * 1.1 + h.phase) * 7 * G.driftAmt;
      if (h.flash > 0) h.flash = Math.max(0, h.flash - dt);
      if (h.heal > 0) h.heal = Math.max(0, h.heal - dt);
      h.danger = false;
    });

    // spawning
    G.spawnTimer += dt;
    if (G.spawnTimer > G.spawnGap) {
      G.spawnTimer = 0;
      G.spawnGap = lerp(cfg.gap[0], cfg.gap[1], Math.random());
      spawnTick(cfg, stage);
    }

    // hands follow the drag target
    G.sx += (G.targetX - G.sx) * Math.min(1, 16 * dt);
    G.sy += (G.targetY - G.sy) * Math.min(1, 16 * dt);
    if (G.shieldPulse > 0) G.shieldPulse = Math.max(0, G.shieldPulse - dt);

    updateObjects(dt, cfg);
    if (G.over) return;
    updateParticles(dt);

    G.shake *= Math.exp(-dt * 9);
    if (G.shake < 0.2) G.shake = 0;
    if (G.redFlash > 0) G.redFlash = Math.max(0, G.redFlash - dt);

    checkMilestones();
    updateHud();
    renderPowerupHud();
  }

  function updateObjects(dt, cfg) {
    var sm = slowMult();
    var sdt = dt * sm;
    for (var i = G.objects.length - 1; i >= 0; i--) {
      var ob = G.objects[i];
      ob.life += sdt;
      ob.rot += ob.spin * sdt;
      if (ob.flash > 0) ob.flash = Math.max(0, ob.flash - dt);

      var h = G.hearts[ob.side];
      var span = (h.y - ob.sy0) || 1;
      var progress = (ob.y - ob.sy0) / span;

      // Feint: telegraphed by a bright flicker, then it curves toward the OTHER heart.
      if (ob.feintAt && !ob.feinted && progress >= ob.feintAt) {
        ob.feinted = true;
        ob.side = 1 - ob.side;
        ob.turn = 2.3;
        ob.flash = 0.45;
        h = G.hearts[ob.side];
      }
      // Reversal (stage 5+): pulls back up briefly, then re-commits (maybe elsewhere).
      if (ob.reverseAt && !ob.reversed && progress >= ob.reverseAt) {
        ob.reversed = true;
        ob.reversing = 0.55;
        ob.flash = 0.45;
        if (Math.random() < 0.5) { ob.side = 1 - ob.side; h = G.hearts[ob.side]; }
      }

      var desX, desY;
      if (ob.reversing > 0) {
        ob.reversing -= sdt;
        desX = 0; desY = -1;
      } else {
        var dx = h.x - ob.x, dy = h.y - ob.y;
        var d = Math.hypot(dx, dy) || 1;
        desX = dx / d; desY = dy / d;
      }
      var turn = ob.reversing > 0 ? 5 : ob.turn;
      // Close to its heart, commit hard so nothing ever circles a heart.
      if (ob.reversing <= 0) {
        var dNear = Math.hypot(h.x - ob.x, h.y - ob.y);
        if (dNear < 170) turn = Math.max(turn, 7);
      }
      var k = Math.min(1, turn * sdt);
      ob.vx += (desX * ob.speed - ob.vx) * k;
      ob.vy += (desY * ob.speed - ob.vy) * k;

      ob.x += ob.vx * sdt;
      ob.y += ob.vy * sdt;
      if (ob.def.motion === 'wobble') ob.x += Math.cos(ob.life * 3.2 + ob.phase) * 55 * sdt;
      else if (ob.def.motion === 'zigzag') ob.x += (Math.sin(ob.life * 13 + ob.phase) > 0 ? 1 : -1) * 38 * sdt;
      if (ob.def.motion === 'fade') ob.alpha = 0.4 + 0.6 * (0.5 + 0.5 * Math.sin(ob.life * 3.4 + ob.phase));

      // soft trails for the good things
      if (ob.kind === 'pos') {
        ob.trail.push({ x: ob.x, y: ob.y });
        if (ob.trail.length > 9) ob.trail.shift();
      }

      // 1) the hands get first say
      var dS = Math.hypot(ob.x - G.sx, ob.y - G.sy);
      if (dS < G.shieldR + ob.r * 0.75) {
        if (ob.kind === 'pos') interceptPositive(ob);
        else blockNegative(ob);
        G.objects.splice(i, 1);
        continue;
      }

      // 2) otherwise, does it reach its heart?
      var dH = Math.hypot(ob.x - h.x, ob.y - h.y);
      if (ob.kind === 'neg' && dH < 150) h.danger = true;
      if (dH < h.r * 0.85 + ob.r * 0.5) {
        G.objects.splice(i, 1);
        if (ob.kind === 'pos') positiveArrives(ob, h);
        else negativeArrives(ob, ob.side, cfg);
        if (G.over) return;
        continue;
      }

      if (ob.life > 16 || ob.x < -120 || ob.x > cssW + 120 || ob.y > cssH + 80 || ob.y < -260) G.objects.splice(i, 1);
    }
  }

  function updateParticles(dt) {
    for (var k = G.particles.length - 1; k >= 0; k--) {
      var pt = G.particles[k];
      pt.life -= dt;
      pt.x += pt.vx * dt; pt.y += pt.vy * dt;
      pt.vy += (pt.grav != null ? pt.grav : 160) * dt;
      pt.vx *= 0.985;
      if (pt.rot != null) pt.rot += pt.vr * dt;
      if (pt.life <= 0) G.particles.splice(k, 1);
    }
    for (var j = G.popups.length - 1; j >= 0; j--) {
      var pp = G.popups[j];
      pp.life -= dt;
      pp.y -= 36 * dt;
      if (pp.life <= 0) G.popups.splice(j, 1);
    }
  }

  // ------------------------------------------------------------------
  // Outcomes
  // ------------------------------------------------------------------
  function bumpCombo() {
    G.combo += 1;
    var m = Math.min(5, 1 + Math.floor(G.combo / 8));
    if (m !== G.multiplier) {
      G.multiplier = m;
      var el = $('dnbMultiplier');
      if (el && global.Animations) Animations.pulse(el);
    }
  }

  function resetCombo() {
    G.combo = 0;
    G.multiplier = 1;
  }

  function healHeart(h, amount) {
    var before = h.hp;
    h.hp = Math.min(MAX_HP, h.hp + amount);
    h.heal = 0.4;
    return h.hp - before;
  }

  function interceptPositive(ob) {
    var h = G.hearts[ob.side];
    healHeart(h, ob.def.heal);
    bumpCombo();
    var pts = Math.round((10 + (ob.def.bonus || 0)) * G.multiplier);
    G.score += pts;
    G.caught += 1;
    G.shieldPulse = 0.22;
    queueLove(1);
    sfx('collect');
    spawnBurst(ob.x, ob.y, ob.def.color, 10, 'spark');
    spawnPopup(ob.x, ob.y - ob.r, '+' + pts, ob.def.color);
  }

  function blockNegative(ob) {
    bumpCombo();
    var pts = Math.round(8 * G.multiplier);
    G.score += pts;
    G.blocked += 1;
    G.shieldPulse = 0.22;
    G.shake = Math.max(G.shake, 2.5);
    sfx('hit');
    spawnBurst(ob.x, ob.y, ob.def.rim, 9, 'shard');
    spawnBurst(ob.x, ob.y, '#fff6ef', 4, 'dot');
    spawnPopup(ob.x, ob.y - ob.r, 'blocked', '#fff6ef');
  }

  function positiveArrives(ob, h) {
    // Love reaching its heart is always good - a small passive heal, no penalty for missing it.
    var gained = healHeart(h, ob.def.heal);
    if (gained <= 0) G.score += 2;
    sfx('heart');
    spawnBurst(h.x, h.y - h.r * 0.3, ob.def.color, 6, 'spark');
  }

  function negativeArrives(ob, side, cfg) {
    var h = G.hearts[side];
    if (G.powerups.shield) {
      sfx('swap');
      spawnBurst(ob.x, ob.y, '#c9a7ff', 10, 'spark');
      spawnPopup(ob.x, ob.y - 10, 'shielded', '#c9a7ff');
      return;
    }
    var dmg = ob.def.dmg * (cfg ? cfg.dmgMult : 1);
    applyDamage(side, dmg, ob.def.rim, ob.x, ob.y);
  }

  function applyDamage(side, dmg, color, x, y) {
    var h = G.hearts[side];
    h.hp = Math.max(0, h.hp - dmg);
    h.flash = 0.45;
    G.damageTaken += dmg;
    G.shake = Math.max(G.shake, 9);
    G.redFlash = 0.4;
    G.redSide = side;
    resetCombo();
    sfx('invalid');
    if (canvas && global.Animations) Animations.shake(canvas);
    var bar = $(side === 0 ? 'dnbHeartL' : 'dnbHeartR');
    if (bar && global.Animations) Animations.shake(bar);
    spawnBurst(x != null ? x : h.x, y != null ? y : h.y, color || '#ff3b6b', 10, 'shard');
    spawnPopup(h.x, h.y - h.r * 1.6, '-' + Math.round(dmg), '#ff6b8a');
    if (h.hp <= 0) breakHeart(side);
  }

  function breakHeart(side) {
    if (G.over) return;
    G.over = true;
    G.overT = 0;
    G.brokenSide = side;
    G.powerups = {};
    G.shake = 16;
    G.redFlash = 0.8;
    G.redSide = side;
    var h = G.hearts[side];
    spawnBurst(h.x, h.y, HEARTS[side].base, 22, 'shard');
    spawnBurst(h.x, h.y, '#fff6ef', 10, 'dot');
    sfx('shieldBreak');
    if (canvas && global.Animations) Animations.shake(canvas);

    // The run ends right here - record immediately, show the card after the break animation.
    G.finalTime = Math.floor(G.elapsed);
    G.prevBest = (Minigames.state(GAME_KEY).bestTime) || 0;
    Minigames.recordResult(GAME_KEY, 'bestTime', G.finalTime);
    flushLove();
    Minigames.awardLovePoints(Math.round(G.finalTime * 0.5 + G.score * 0.05));
    updateHud();
    renderPowerupHud();
  }

  function queueLove(n) {
    G.pendingLove += n;
    if (G.pendingLove >= 5) flushLove();
  }
  function flushLove() {
    if (G && G.pendingLove > 0) {
      Minigames.awardLovePoints(G.pendingLove);
      G.pendingLove = 0;
    }
  }

  // ------------------------------------------------------------------
  // Stages / milestones / messages
  // ------------------------------------------------------------------
  function onStageChange(from, to) {
    G.stage = to;
    for (var s = from + 1; s <= to; s++) {
      if (s >= 5 && G.abilitiesUnlocked) grantCharges(1);
    }
    if (to > from) {
      var text = STAGE_BANNERS[to] || ('Stage ' + to + ' · Still standing');
      showMilestoneBanner(text, true);
      var lbl = $('dnbStage');
      if (lbl && global.Animations) Animations.pulse(lbl);
      if (to >= 5 && G.abilitiesUnlocked) queueToast('+1 charge on every ability.');
    }
  }

  function unlockAbilities() {
    G.abilitiesUnlocked = true;
    grantCharges(1);
    var hud = $('dnbPowerupHud');
    if (hud) hud.style.display = '';
    queueToast('New: tap 🛡️ 🐢 🌈 💗 below (or keys 1-4) to protect us.');
    sfx('unlock');
    renderPowerupHud();
  }

  function grantCharges(n) {
    ABILITIES.forEach(function (a) {
      var ab = G.abilities[a.id];
      ab.charges = Math.min(MAX_CHARGES, ab.charges + n);
    });
  }

  function checkMilestones() {
    var secs = Math.floor(G.elapsed);
    // Staged, never-repeating ladder - checked every tick against seconds survived.
    var msg = Minigames.checkMessageUnlock(GAME_KEY, secs);
    if (msg) queueToast(msg, 900);

    MILESTONES.forEach(function (m) {
      var key = 'm' + m;
      if (!G.hitMilestones[key] && secs >= m) {
        G.hitMilestones[key] = true;
        var bonus = 10 + m;
        G.score += bonus;
        Minigames.awardLovePoints(Math.round(bonus * 0.5));
        showMilestoneBanner(m + 's still standing! +' + bonus);
        // Once the ladder is fully seen, an occasional gentle flavor line instead.
        var seen = Minigames.state(GAME_KEY).messagesSeen || 0;
        if (!msg && seen >= 5 && global.Messages && Messages.shouldShow(0.4)) {
          var flavor = Messages.get('runMilestone');
          if (flavor) queueToast(flavor, 900);
        }
      }
    });
  }

  function showMilestoneBanner(text, quiet) {
    if (!wrap) return;
    var el = $('dnbMilestoneBanner');
    if (!el) {
      el = document.createElement('div');
      el.id = 'dnbMilestoneBanner';
      el.className = 'hd-milestone-banner dnb-milestone-banner';
      wrap.appendChild(el);
    }
    el.textContent = text;
    el.classList.remove('show'); void el.offsetWidth; el.classList.add('show');
    if (!quiet) sfx('special');
  }

  // ------------------------------------------------------------------
  // Abilities (tap chip or keys 1-4) - mirrors Heart Dodge's activatePowerup
  // ------------------------------------------------------------------
  function resolveAbilityId(name) {
    if (!name) return null;
    if (ABILITY_BY_ID[name]) return name;
    return ABILITY_ALIASES[String(name).toLowerCase().replace(/[\s_-]/g, '')] || null;
  }

  function activatePowerup(name, force) {
    if (!G || !running || paused || G.over) return false;
    var id = resolveAbilityId(name);
    var def = id && ABILITY_BY_ID[id];
    if (!def) return false;
    var ab = G.abilities[id];
    if (!force) {
      var chip = abilityChipEls[id] && abilityChipEls[id].chip;
      if (!G.abilitiesUnlocked || ab.charges <= 0 || ab.cd > 0 || G.powerups[id]) {
        sfx('invalid');
        if (chip && global.Animations) Animations.shake(chip);
        return false;
      }
      ab.charges -= 1;
      ab.cd = def.cooldown;
    }
    sfx('powerupPickup');

    if (id === 'clearScreen') {
      var n = 0;
      for (var i = G.objects.length - 1; i >= 0; i--) {
        var ob = G.objects[i];
        if (ob.kind === 'neg') {
          spawnBurst(ob.x, ob.y, ob.def.rim, 6, 'shard');
          spawnBurst(ob.x, ob.y, '#ffd166', 3, 'spark');
          G.objects.splice(i, 1);
          n++;
        }
      }
      G.score += n * 3;
      G.shake = Math.max(G.shake, 5);
      queueToast('🌈 Clear - ' + n + (n === 1 ? ' worry' : ' worries') + ' gone at once.');
    } else if (id === 'heal') {
      var side = G.hearts[0].hp <= G.hearts[1].hp ? 0 : 1;
      var h = G.hearts[side];
      var got = healHeart(h, 35);
      spawnBurst(h.x, h.y, '#ff5d8f', 16, 'spark');
      spawnPopup(h.x, h.y - h.r * 1.6, '+' + Math.round(got), '#ff9ab8');
      queueToast('💗 Heal - ' + HEARTS[side].owner.toLowerCase() + ' feels stronger.');
    } else {
      G.powerups[id] = { timeLeft: def.duration };
      queueToast(def.icon + ' ' + def.label + ' - ' + def.desc);
    }
    renderPowerupHud();
    return true;
  }

  // ------------------------------------------------------------------
  // Rendering
  // ------------------------------------------------------------------
  function shadeColor(hex, pct) {
    var f = parseInt(hex.slice(1), 16);
    var t = pct < 0 ? 0 : 255;
    var p = Math.abs(pct);
    var R = f >> 16, Gg = (f >> 8) & 0x00FF, B = f & 0x0000FF;
    var r = Math.round((t - R) * p) + R, g = Math.round((t - Gg) * p) + Gg, b = Math.round((t - B) * p) + B;
    return '#' + (0x1000000 + r * 0x10000 + g * 0x100 + b).toString(16).slice(1);
  }

  function hexA(hex, a) {
    var f = parseInt(hex.slice(1), 16);
    return 'rgba(' + (f >> 16) + ',' + ((f >> 8) & 255) + ',' + (f & 255) + ',' + a + ')';
  }

  function ensureStars() {
    if (stars) return;
    stars = [];
    for (var i = 0; i < 70; i++) {
      stars.push({ x: Math.random(), y: Math.random(), r: 0.5 + Math.random() * 1.4, tw: Math.random() * 6.28, sp: 0.004 + Math.random() * 0.012 });
    }
  }

  // Soft, round, glowing, glossy - the visual language of "good".
  function drawPositive(ob) {
    var c = ob.def.color;
    // trail
    for (var i = 0; i < ob.trail.length; i++) {
      var tp = ob.trail[i];
      var f = (i + 1) / ob.trail.length;
      ctx.globalAlpha = f * 0.28;
      ctx.fillStyle = c;
      ctx.beginPath(); ctx.arc(tp.x, tp.y, ob.r * (0.35 + f * 0.5), 0, Math.PI * 2); ctx.fill();
    }
    ctx.globalAlpha = 1;
    // halo
    var pulse = 1 + Math.sin(ob.life * 5 + ob.phase) * 0.08;
    var halo = ctx.createRadialGradient(ob.x, ob.y, ob.r * 0.6, ob.x, ob.y, ob.r * 2.2 * pulse);
    halo.addColorStop(0, hexA(c, 0.45));
    halo.addColorStop(1, hexA(c, 0));
    ctx.fillStyle = halo;
    ctx.beginPath(); ctx.arc(ob.x, ob.y, ob.r * 2.2 * pulse, 0, Math.PI * 2); ctx.fill();
    drawGlossyBadge(ob.x, ob.y, ob.r, c, ob.def.glyph, 0, true);
  }

  // Dark, spiky, hard-rimmed, with a sharp motion streak - "bad" at a glance.
  function drawNegative(ob) {
    ctx.save();
    ctx.globalAlpha = ob.alpha;
    var sp = Math.hypot(ob.vx, ob.vy) || 1;
    var ux = ob.vx / sp, uy = ob.vy / sp;
    ctx.strokeStyle = hexA(ob.def.rim, 0.55);
    ctx.lineWidth = 2;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(ob.x - ux * ob.r * 0.9, ob.y - uy * ob.r * 0.9);
    ctx.lineTo(ob.x - ux * ob.r * 2.4, ob.y - uy * ob.r * 2.4);
    ctx.stroke();
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(ob.x - ux * ob.r * 0.6 + uy * ob.r * 0.5, ob.y - uy * ob.r * 0.6 - ux * ob.r * 0.5);
    ctx.lineTo(ob.x - ux * ob.r * 1.9 + uy * ob.r * 0.5, ob.y - uy * ob.r * 1.9 - ux * ob.r * 0.5);
    ctx.moveTo(ob.x - ux * ob.r * 0.6 - uy * ob.r * 0.5, ob.y - uy * ob.r * 0.6 + ux * ob.r * 0.5);
    ctx.lineTo(ob.x - ux * ob.r * 1.9 - uy * ob.r * 0.5, ob.y - uy * ob.r * 1.9 + ux * ob.r * 0.5);
    ctx.stroke();

    ctx.translate(ob.x, ob.y);
    ctx.rotate(ob.rot);
    var spikes = 9, outer = ob.r * 1.12, inner = ob.r * 0.84;
    ctx.beginPath();
    for (var i = 0; i < spikes * 2; i++) {
      var a = (i / (spikes * 2)) * Math.PI * 2;
      var rr = i % 2 === 0 ? outer : inner;
      if (i === 0) ctx.moveTo(Math.cos(a) * rr, Math.sin(a) * rr);
      else ctx.lineTo(Math.cos(a) * rr, Math.sin(a) * rr);
    }
    ctx.closePath();
    var g = ctx.createRadialGradient(-ob.r * 0.3, -ob.r * 0.35, ob.r * 0.1, 0, 0, outer);
    g.addColorStop(0, '#5a4a6e');
    g.addColorStop(0.6, '#2c1f3c');
    g.addColorStop(1, '#140a1e');
    ctx.fillStyle = g;
    ctx.shadowColor = 'rgba(0,0,0,0.55)';
    ctx.shadowOffsetY = 3;
    ctx.shadowBlur = 0;
    ctx.fill();
    ctx.shadowColor = 'transparent';
    ctx.shadowOffsetY = 0;
    ctx.lineJoin = 'miter';
    ctx.lineWidth = 2;
    ctx.strokeStyle = ob.flash > 0 && Math.floor(ob.flash * 20) % 2 === 0 ? '#ffffff' : ob.def.rim;
    ctx.stroke();
    // hard specular chip instead of a soft gloss
    ctx.beginPath();
    ctx.moveTo(-ob.r * 0.55, -ob.r * 0.25);
    ctx.lineTo(-ob.r * 0.2, -ob.r * 0.62);
    ctx.lineTo(-ob.r * 0.05, -ob.r * 0.5);
    ctx.lineTo(-ob.r * 0.42, -ob.r * 0.12);
    ctx.closePath();
    ctx.fillStyle = 'rgba(255,255,255,0.22)';
    ctx.fill();
    ctx.rotate(-ob.rot);
    ctx.font = (ob.r * 1.05) + 'px sans-serif';
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillStyle = '#ffffff'; // colour emoji inherit fillStyle alpha in Chromium - keep it opaque
    ctx.fillText(ob.def.glyph, 0, ob.r * 0.05);
    ctx.restore();

    if (ob.flash > 0) {
      ctx.save();
      ctx.globalAlpha = Math.min(1, ob.flash / 0.45) * 0.7;
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 2;
      ctx.beginPath(); ctx.arc(ob.x, ob.y, ob.r * (1.5 + (0.45 - ob.flash) * 2), 0, Math.PI * 2); ctx.stroke();
      ctx.restore();
    }
  }

  function drawGlossyBadge(x, y, r, color, glyph, rot, soft) {
    ctx.save();
    ctx.translate(x, y);
    if (rot) ctx.rotate(rot);
    var grad = ctx.createRadialGradient(-r * 0.35, -r * 0.4, r * 0.15, 0, 0, r * 1.1);
    grad.addColorStop(0, shadeColor(color, 0.55));
    grad.addColorStop(0.55, color);
    grad.addColorStop(1, shadeColor(color, -0.25));
    ctx.beginPath();
    ctx.arc(0, 0, r, 0, Math.PI * 2);
    ctx.fillStyle = grad;
    ctx.shadowColor = soft ? hexA(color, 0.7) : 'rgba(0,0,0,0.35)';
    ctx.shadowBlur = soft ? 14 : 8;
    ctx.fill();
    ctx.shadowBlur = 0;
    ctx.beginPath();
    ctx.ellipse(-r * 0.32, -r * 0.4, r * 0.4, r * 0.24, -0.5, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(255,255,255,0.45)';
    ctx.fill();
    ctx.rotate(-(rot || 0));
    ctx.font = (r * 1.05) + 'px sans-serif';
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillStyle = '#ffffff'; // opaque, so the glyph isn't drawn at the highlight's alpha
    ctx.fillText(glyph, 0, r * 0.05);
    ctx.restore();
  }

  function heartPath(cx, cy, s) {
    ctx.beginPath();
    ctx.moveTo(cx, cy + s * 0.95);
    ctx.bezierCurveTo(cx - s * 1.3, cy + s * 0.05, cx - s * 1.0, cy - s * 1.0, cx, cy - s * 0.42);
    ctx.bezierCurveTo(cx + s * 1.0, cy - s * 1.0, cx + s * 1.3, cy + s * 0.05, cx, cy + s * 0.95);
    ctx.closePath();
  }

  function drawHeartBody(h, pal, s, pct) {
    heartPath(0, 0, s);
    var g = ctx.createRadialGradient(-s * 0.35, -s * 0.45, s * 0.1, 0, 0, s * 1.3);
    g.addColorStop(0, pal.light);
    g.addColorStop(0.5, pal.base);
    g.addColorStop(1, pal.dark);
    ctx.fillStyle = g;
    ctx.shadowColor = hexA(pal.glow, 0.35 + 0.45 * pct);
    ctx.shadowBlur = 18 + pct * 10;
    ctx.fill();
    ctx.shadowBlur = 0;
    // glossy highlight on the left lobe
    ctx.beginPath();
    ctx.ellipse(-s * 0.45, -s * 0.38, s * 0.3, s * 0.17, -0.6, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(255,255,255,0.55)';
    ctx.fill();
    ctx.beginPath();
    ctx.arc(-s * 0.18, -s * 0.52, s * 0.06, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(255,255,255,0.7)';
    ctx.fill();
    // cracks as strength drops
    if (pct < 0.5) {
      ctx.strokeStyle = 'rgba(40,10,40,' + (0.35 + (0.5 - pct) * 1.1) + ')';
      ctx.lineWidth = 1.6 + (0.5 - pct) * 3;
      ctx.lineJoin = 'miter';
      ctx.beginPath();
      ctx.moveTo(s * 0.02, -s * 0.4);
      ctx.lineTo(-s * 0.12, -s * 0.1);
      ctx.lineTo(s * 0.1, s * 0.12);
      ctx.lineTo(-s * 0.06, s * 0.42);
      if (pct < 0.25) {
        ctx.moveTo(-s * 0.12, -s * 0.1);
        ctx.lineTo(-s * 0.45, -s * 0.02);
        ctx.moveTo(s * 0.1, s * 0.12);
        ctx.lineTo(s * 0.42, s * 0.05);
      }
      ctx.stroke();
    }
    if (h.flash > 0) {
      heartPath(0, 0, s);
      ctx.fillStyle = 'rgba(255,40,70,' + (h.flash / 0.45 * 0.55) + ')';
      ctx.fill();
    }
    if (h.heal > 0) {
      heartPath(0, 0, s);
      ctx.fillStyle = 'rgba(255,255,255,' + (h.heal / 0.4 * 0.35) + ')';
      ctx.fill();
    }
  }

  function drawHeart(h, i) {
    var pal = HEARTS[i];
    var pct = h.hp / MAX_HP;
    var t = G.time;
    var broken = G.over && G.brokenSide === i;

    // floor glow
    var fg = ctx.createRadialGradient(h.x, h.y + h.r * 0.2, 4, h.x, h.y + h.r * 0.2, h.r * 3);
    fg.addColorStop(0, hexA(pal.glow, 0.18 + 0.2 * pct));
    fg.addColorStop(1, hexA(pal.glow, 0));
    ctx.fillStyle = fg;
    ctx.beginPath(); ctx.arc(h.x, h.y + h.r * 0.2, h.r * 3, 0, Math.PI * 2); ctx.fill();

    // health ring
    var ringR = h.r * 1.5;
    ctx.save();
    ctx.lineCap = 'round';
    ctx.lineWidth = 4;
    ctx.strokeStyle = 'rgba(255,255,255,0.12)';
    ctx.beginPath(); ctx.arc(h.x, h.y, ringR, 0, Math.PI * 2); ctx.stroke();
    if (pct > 0) {
      ctx.strokeStyle = pct < 0.3 ? '#ff4d6d' : pal.ring;
      ctx.shadowColor = ctx.strokeStyle;
      ctx.shadowBlur = 8;
      ctx.beginPath(); ctx.arc(h.x, h.y, ringR, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * pct); ctx.stroke();
      ctx.shadowBlur = 0;
    }
    // incoming-threat warning
    if (h.danger && !G.over) {
      ctx.globalAlpha = 0.45 + 0.35 * Math.sin(t * 18);
      ctx.strokeStyle = '#ff4d6d';
      ctx.lineWidth = 2;
      ctx.setLineDash([5, 5]);
      ctx.beginPath(); ctx.arc(h.x, h.y, ringR + 7, 0, Math.PI * 2); ctx.stroke();
      ctx.setLineDash([]);
      ctx.globalAlpha = 1;
    }
    ctx.restore();

    // body (beating faster the weaker it gets)
    var bpm = 1.4 + (1 - pct) * 2.6;
    var beat = Math.pow(Math.max(0, Math.sin(t * bpm * Math.PI)), 6);
    var s = h.r * (1 + beat * 0.08);

    ctx.save();
    if (broken) {
      var k = Math.min(1, G.overT / BREAK_ANIM_SECS);
      var sep = k * h.r * 1.4;
      [-1, 1].forEach(function (dir) {
        ctx.save();
        ctx.globalAlpha = 1 - k * 0.85;
        ctx.translate(h.x + dir * sep, h.y + k * k * h.r * 1.2);
        ctx.rotate(dir * k * 0.55);
        ctx.beginPath();
        // jagged split line down the middle
        if (dir < 0) {
          ctx.moveTo(-s * 2, -s * 2); ctx.lineTo(s * 0.04, -s * 2); ctx.lineTo(s * 0.04, -s * 0.4);
          ctx.lineTo(-s * 0.12, -s * 0.1); ctx.lineTo(s * 0.1, s * 0.15); ctx.lineTo(-s * 0.05, s * 0.45); ctx.lineTo(0, s * 2); ctx.lineTo(-s * 2, s * 2);
        } else {
          ctx.moveTo(s * 2, -s * 2); ctx.lineTo(s * 0.04, -s * 2); ctx.lineTo(s * 0.04, -s * 0.4);
          ctx.lineTo(-s * 0.12, -s * 0.1); ctx.lineTo(s * 0.1, s * 0.15); ctx.lineTo(-s * 0.05, s * 0.45); ctx.lineTo(0, s * 2); ctx.lineTo(s * 2, s * 2);
        }
        ctx.closePath();
        ctx.clip();
        drawHeartBody(h, pal, s, 0);
        ctx.restore();
      });
    } else {
      ctx.translate(h.x, h.y);
      drawHeartBody(h, pal, s, pct);
    }
    ctx.restore();

    // shield bubble (ability)
    if (G.powerups.shield) {
      var sp = G.powerups.shield.timeLeft;
      var blink = sp < 1 ? (Math.floor(sp * 10) % 2 === 0 ? 0.35 : 0.8) : 0.8;
      ctx.save();
      var bg = ctx.createRadialGradient(h.x - h.r * 0.5, h.y - h.r * 0.6, h.r * 0.3, h.x, h.y, h.r * 2);
      bg.addColorStop(0, 'rgba(255,255,255,0.12)');
      bg.addColorStop(0.75, 'rgba(201,167,255,0.12)');
      bg.addColorStop(1, 'rgba(127,212,255,0.32)');
      ctx.globalAlpha = blink;
      ctx.fillStyle = bg;
      ctx.beginPath(); ctx.arc(h.x, h.y, h.r * 2, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = 'rgba(201,167,255,0.85)';
      ctx.lineWidth = 2;
      ctx.stroke();
      ctx.restore();
    }

    // name tag
    ctx.save();
    ctx.font = '700 12px Quicksand, sans-serif';
    ctx.textAlign = 'center'; ctx.textBaseline = 'top';
    ctx.fillStyle = broken ? 'rgba(255,246,239,0.4)' : 'rgba(255,246,239,0.85)';
    ctx.fillText(pal.name, h.x, h.y + h.r * 1.5 + 8);
    ctx.restore();
  }

  // The thread that ties the two hearts together - brighter when both are strong.
  function drawBond() {
    var a = G.hearts[0], b = G.hearts[1];
    var minPct = Math.min(a.hp, b.hp) / MAX_HP;
    var midX = (a.x + b.x) / 2;
    var ctrlY = Math.min(a.y, b.y) - a.r * 2.4;
    ctx.save();
    var grad = ctx.createLinearGradient(a.x, 0, b.x, 0);
    grad.addColorStop(0, HEARTS[0].base);
    grad.addColorStop(1, HEARTS[1].base);
    ctx.strokeStyle = grad;
    ctx.lineCap = 'round';
    if (G.over) {
      // snapped: two frayed ends drooping away
      var k = Math.min(1, G.overT / BREAK_ANIM_SECS);
      ctx.globalAlpha = 0.5 * (1 - k);
      ctx.lineWidth = 2;
      ctx.beginPath(); ctx.moveTo(a.x, a.y - a.r * 0.4); ctx.quadraticCurveTo(a.x + (midX - a.x) * 0.5, ctrlY + k * 60, midX - 8, ctrlY + 30 + k * 90); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(b.x, b.y - b.r * 0.4); ctx.quadraticCurveTo(b.x - (b.x - midX) * 0.5, ctrlY + k * 60, midX + 8, ctrlY + 30 + k * 90); ctx.stroke();
    } else {
      ctx.globalAlpha = 0.18 + 0.5 * minPct;
      ctx.lineWidth = 6;
      ctx.shadowColor = '#ff9ab8';
      ctx.shadowBlur = 14;
      ctx.beginPath(); ctx.moveTo(a.x, a.y - a.r * 0.4); ctx.quadraticCurveTo(midX, ctrlY, b.x, b.y - b.r * 0.4); ctx.stroke();
      ctx.shadowBlur = 0;
      ctx.globalAlpha = 0.55 + 0.4 * minPct;
      ctx.lineWidth = 1.6;
      ctx.setLineDash([2, 9]);
      ctx.lineDashOffset = -G.time * 30;
      ctx.strokeStyle = '#fff6ef';
      ctx.beginPath(); ctx.moveTo(a.x, a.y - a.r * 0.4); ctx.quadraticCurveTo(midX, ctrlY, b.x, b.y - b.r * 0.4); ctx.stroke();
      ctx.setLineDash([]);
    }
    ctx.restore();
  }

  function drawHands() {
    var r = G.shieldR * (1 + G.shieldPulse * 1.2);
    var t = G.time;
    ctx.save();
    var grad = ctx.createRadialGradient(G.sx - r * 0.3, G.sy - r * 0.3, 3, G.sx, G.sy, r * 1.25);
    grad.addColorStop(0, 'rgba(255,255,255,0.45)');
    grad.addColorStop(0.6, G.powerups.slowMotion ? 'rgba(127,212,255,0.3)' : 'rgba(201,167,255,0.28)');
    grad.addColorStop(1, 'rgba(201,167,255,0)');
    ctx.fillStyle = grad;
    ctx.beginPath(); ctx.arc(G.sx, G.sy, r * 1.25, 0, Math.PI * 2); ctx.fill();
    // crisp rotating ring - the "arcade" read of your reach
    ctx.lineWidth = 2;
    ctx.strokeStyle = 'rgba(255,246,239,0.75)';
    ctx.setLineDash([10, 7]);
    ctx.lineDashOffset = -t * 40;
    ctx.beginPath(); ctx.arc(G.sx, G.sy, r, 0, Math.PI * 2); ctx.stroke();
    ctx.setLineDash([]);
    if (G.shieldPulse > 0) {
      ctx.globalAlpha = G.shieldPulse / 0.22;
      ctx.strokeStyle = '#ffd166';
      ctx.lineWidth = 3;
      ctx.beginPath(); ctx.arc(G.sx, G.sy, r * 1.15, 0, Math.PI * 2); ctx.stroke();
      ctx.globalAlpha = 1;
    }
    ctx.fillStyle = '#ffffff';
    ctx.font = Math.round(G.shieldR * 0.9) + 'px sans-serif';
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText('🤲', G.sx, G.sy + 1);
    ctx.restore();
  }

  function drawParticles() {
    G.particles.forEach(function (pt) {
      var a = Math.max(0, pt.life / pt.maxLife);
      ctx.save();
      ctx.globalAlpha = a;
      ctx.fillStyle = pt.color;
      if (pt.shape === 'shard') {
        ctx.translate(pt.x, pt.y);
        ctx.rotate(pt.rot);
        ctx.beginPath();
        ctx.moveTo(0, -pt.size * 1.6); ctx.lineTo(pt.size * 0.9, pt.size); ctx.lineTo(-pt.size * 0.9, pt.size * 0.6);
        ctx.closePath();
        ctx.fill();
      } else if (pt.shape === 'spark') {
        ctx.shadowColor = pt.color;
        ctx.shadowBlur = 8;
        ctx.beginPath(); ctx.arc(pt.x, pt.y, pt.size * (0.6 + a * 0.6), 0, Math.PI * 2); ctx.fill();
      } else {
        ctx.beginPath(); ctx.arc(pt.x, pt.y, pt.size, 0, Math.PI * 2); ctx.fill();
      }
      ctx.restore();
    });
    G.popups.forEach(function (pp) {
      ctx.save();
      ctx.globalAlpha = Math.max(0, Math.min(1, pp.life / 0.5));
      ctx.font = '800 14px Quicksand, sans-serif';
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.lineWidth = 3;
      ctx.strokeStyle = 'rgba(20,6,32,0.7)';
      ctx.strokeText(pp.text, pp.x, pp.y);
      ctx.fillStyle = pp.color;
      ctx.fillText(pp.text, pp.x, pp.y);
      ctx.restore();
    });
  }

  function draw() {
    if (!ctx || !G || !cssW) return;
    ensureStars();
    ctx.clearRect(0, 0, cssW, cssH);

    var sky = ctx.createLinearGradient(0, 0, 0, cssH);
    sky.addColorStop(0, '#2a0f3f');
    sky.addColorStop(0.6, '#241036');
    sky.addColorStop(1, '#1c0b2e');
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, cssW, cssH);

    // drifting, twinkling starfield
    var t = G.time;
    stars.forEach(function (s) {
      var y = ((s.y + t * s.sp * (G.powerups.slowMotion ? 0.4 : 1)) % 1) * cssH;
      ctx.globalAlpha = 0.25 + 0.35 * (0.5 + 0.5 * Math.sin(t * 2 + s.tw));
      ctx.fillStyle = '#fff6ef';
      ctx.beginPath(); ctx.arc(s.x * cssW, y, s.r, 0, Math.PI * 2); ctx.fill();
    });
    ctx.globalAlpha = 1;

    if (G.powerups.slowMotion) {
      ctx.fillStyle = 'rgba(127,212,255,0.06)';
      ctx.fillRect(0, 0, cssW, cssH);
    }

    ctx.save();
    if (G.shake > 0 && !paused) ctx.translate((Math.random() - 0.5) * G.shake, (Math.random() - 0.5) * G.shake);

    drawBond();
    drawHeart(G.hearts[0], 0);
    drawHeart(G.hearts[1], 1);

    for (var i = 0; i < G.objects.length; i++) {
      var ob = G.objects[i];
      if (ob.kind === 'pos') drawPositive(ob); else drawNegative(ob);
    }
    drawParticles();
    if (!G.over) drawHands();
    ctx.restore();

    // soft red damage flash: a vignette plus a warm bloom around the hurt heart
    if (G.redFlash > 0) {
      var a = Math.min(1, G.redFlash / 0.4);
      ctx.save();
      var vg = ctx.createRadialGradient(cssW / 2, cssH / 2, Math.min(cssW, cssH) * 0.3, cssW / 2, cssH / 2, Math.max(cssW, cssH) * 0.75);
      vg.addColorStop(0, 'rgba(255,60,90,0)');
      vg.addColorStop(1, 'rgba(255,60,90,' + (0.32 * a) + ')');
      ctx.fillStyle = vg;
      ctx.fillRect(0, 0, cssW, cssH);
      if (G.redSide >= 0) {
        var h = G.hearts[G.redSide];
        var lg = ctx.createRadialGradient(h.x, h.y, 4, h.x, h.y, h.r * 4);
        lg.addColorStop(0, 'rgba(255,60,90,' + (0.35 * a) + ')');
        lg.addColorStop(1, 'rgba(255,60,90,0)');
        ctx.fillStyle = lg;
        ctx.beginPath(); ctx.arc(h.x, h.y, h.r * 4, 0, Math.PI * 2); ctx.fill();
      }
      ctx.restore();
    }
  }

  function spawnBurst(x, y, color, count, shape) {
    for (var i = 0; i < count; i++) {
      var ang = Math.random() * Math.PI * 2;
      var speed = (shape === 'shard' ? 90 : 55) + Math.random() * 110;
      var life = shape === 'spark' ? 0.6 + Math.random() * 0.25 : 0.5 + Math.random() * 0.2;
      G.particles.push({
        x: x, y: y, vx: Math.cos(ang) * speed, vy: Math.sin(ang) * speed - 30,
        life: life, maxLife: life, size: (shape === 'shard' ? 3 : 2) + Math.random() * 2.5,
        color: color, shape: shape || 'dot',
        grav: shape === 'spark' ? -30 : 260,
        rot: Math.random() * 6.28, vr: (Math.random() - 0.5) * 14
      });
    }
    if (G.particles.length > 260) G.particles.splice(0, G.particles.length - 260);
  }

  function spawnPopup(x, y, text, color) {
    G.popups.push({ x: x, y: y, text: text, color: color, life: 0.8 });
    if (G.popups.length > 12) G.popups.shift();
  }

  // ------------------------------------------------------------------
  // HUD
  // ------------------------------------------------------------------
  var hudCache = {};
  function setIfChanged(key, el, prop, val) {
    if (!el || hudCache[key] === val) return;
    hudCache[key] = val;
    if (prop === 'text') el.textContent = val;
    else el.style[prop] = val;
  }

  function updateHud() {
    if (!G) return;
    setIfChanged('time', $('dnbTime'), 'text', Math.floor(G.elapsed) + 's');
    setIfChanged('stage', $('dnbStage'), 'text', 'Stage ' + currentStage());
    setIfChanged('mult', $('dnbMultiplier'), 'text', 'x' + G.multiplier);
    [0, 1].forEach(function (i) {
      var fill = $(i === 0 ? 'dnbHeartLFill' : 'dnbHeartRFill');
      var hp = Math.max(0, Math.round(G.hearts[i].hp));
      setIfChanged('hp' + i, fill, 'width', hp + '%');
      if (fill) {
        var low = hp < 30;
        if (hudCache['low' + i] !== low) { hudCache['low' + i] = low; fill.classList[low ? 'add' : 'remove']('dnb-low'); }
      }
    });
  }

  // Persistent-chip reuse (same pattern as Heart Dodge's renderPowerupHud):
  // one chip per ability, created once per run, then only its ring/label/
  // state classes are updated each frame.
  var abilityChipEls = {};
  function renderPowerupHud() {
    var hud = $('dnbPowerupHud');
    if (!hud || !G) return;
    if (!G.abilitiesUnlocked) { if (hud.style.display !== 'none') hud.style.display = 'none'; return; }
    if (hud.style.display === 'none') hud.style.display = '';
    ABILITIES.forEach(function (def) {
      var ab = G.abilities[def.id];
      var active = G.powerups[def.id];
      var entry = abilityChipEls[def.id];
      if (!entry) {
        var chip = document.createElement('button');
        chip.type = 'button';
        chip.className = 'powerup-chip dnb-ability-chip';
        chip.style.pointerEvents = 'auto'; // parent .mg-powerup-hud is pointer-events:none by design
        chip.setAttribute('aria-label', def.label + ' (key ' + def.key + ')');
        chip.title = def.label + ' - ' + def.desc + ' (key ' + def.key + ')';
        var ring = document.createElement('span');
        ring.className = 'powerup-chip-ring';
        ring.textContent = def.icon;
        var label = document.createElement('span');
        label.className = 'powerup-chip-label';
        label.textContent = def.label;
        var count = document.createElement('span');
        count.className = 'dnb-ability-count';
        chip.appendChild(ring); chip.appendChild(label); chip.appendChild(count);
        (function (id, c) {
          c.addEventListener('pointerdown', function (e) {
            e.stopPropagation();
            c._pd = Date.now();
            activatePowerup(id);
          });
          c.addEventListener('click', function () {
            if (c._pd && Date.now() - c._pd < 500) return; // already handled by pointerdown
            activatePowerup(id);
          });
        })(def.id, chip);
        hud.appendChild(chip);
        entry = abilityChipEls[def.id] = { chip: chip, ring: ring, count: count, cache: {} };
      }
      var pct, col, state;
      if (active && def.duration > 0) {
        pct = Math.max(0, Math.min(1, active.timeLeft / def.duration));
        col = def.color; state = 'active';
      } else if (ab.charges <= 0) {
        pct = 0; col = def.color; state = 'empty';
      } else if (ab.cd > 0) {
        pct = 1 - ab.cd / def.cooldown;
        col = hexA(def.color, 0.55); state = 'cooling';
      } else {
        pct = 1; col = def.color; state = 'ready';
      }
      var deg = Math.round(pct * 360);
      var bg = 'conic-gradient(' + col + ' ' + deg + 'deg, rgba(255,255,255,.16) 0deg)';
      if (entry.cache.bg !== bg) { entry.cache.bg = bg; entry.ring.style.background = bg; }
      if (entry.cache.state !== state) {
        entry.cache.state = state;
        entry.chip.classList.remove('is-ready', 'is-cooling', 'is-active', 'is-empty');
        entry.chip.classList.add('is-' + state);
        entry.chip.style.opacity = state === 'empty' ? '0.4' : (state === 'cooling' ? '0.75' : '1');
        entry.ring.style.setProperty('--pu-glow', state === 'ready' || state === 'active' ? def.color : 'transparent');
      }
      var ctext = '×' + ab.charges;
      if (entry.cache.count !== ctext) { entry.cache.count = ctext; entry.count.textContent = ctext; }
    });
  }

  // Toasts queue up so a ladder line never stomps an ability hint.
  var toastQueue = [];
  var toastBusyUntil = 0;
  var toastTimers = [];
  function dropTimer(tid) {
    var i = toastTimers.indexOf(tid);
    if (i !== -1) toastTimers.splice(i, 1);
  }
  function queueToast(text, delay) {
    if (!text) return;
    var tid = setTimeout(function () {
      dropTimer(tid);
      toastQueue.push(text);
      pumpToasts();
    }, delay || 0);
    toastTimers.push(tid);
  }
  function pumpToasts() {
    if (!toastQueue.length) return;
    var now = Date.now();
    if (now < toastBusyUntil) {
      var tid = setTimeout(function () { dropTimer(tid); pumpToasts(); }, toastBusyUntil - now + 20);
      toastTimers.push(tid);
      return;
    }
    runToast(toastQueue.shift());
    toastBusyUntil = Date.now() + 2700;
  }
  function clearToasts() {
    toastTimers.forEach(function (id) { clearTimeout(id); });
    toastTimers = [];
    toastQueue = [];
    toastBusyUntil = 0;
    var el = $('dnbToast');
    if (el) { clearTimeout(el._toastTimer); el.classList.remove('show'); }
  }

  function runToast(text) {
    var el = $('dnbToast');
    if (!el && wrap) {
      el = document.createElement('div');
      el.id = 'dnbToast';
      el.className = 'mg-toast dnb-toast';
      wrap.appendChild(el);
    }
    if (!el) return;
    clearTimeout(el._toastTimer);
    el.textContent = text;
    el.classList.remove('show'); void el.offsetWidth; el.classList.add('show');
    el._toastTimer = setTimeout(function () { el.classList.remove('show'); }, 2600);
  }

  // ------------------------------------------------------------------
  // Loop / lifecycle
  // ------------------------------------------------------------------
  function loop(t) {
    if (!running) return;
    // Navigated away mid-run (not via our own Exit)? Stop quietly instead of
    // burning frames on a hidden canvas; start() resets everything on return.
    if (!isActiveScreen()) { running = false; paused = false; rafId = null; if (G) flushLove(); clearToasts(); return; }
    var dt = lastT ? Math.min(0.05, (t - lastT) / 1000) : 0.016;
    lastT = t;
    if (!paused) update(dt);
    draw();
    if (!running) return; // finalizeEnd() may have stopped the run during update
    rafId = requestAnimationFrame(loop);
  }

  function finalizeEnd() {
    running = false;
    cancelAnimationFrame(rafId);
    rafId = null;
    var side = G.brokenSide;
    var finalTime = G.finalTime;
    var st = Minigames.state(GAME_KEY);
    var isBest = finalTime > G.prevBest && finalTime > 0;
    var stage = stageAt(finalTime);
    var who = side >= 0 ? HEARTS[side].owner : 'A heart';
    var card = $('dnbResultCard');
    if (card) {
      card.innerHTML =
        '<div class="run-result-icon">' + (isBest ? '💞' : '💔') + '</div>' +
        '<h3>' + (isBest ? 'A new best! We held on.' : 'We held on for ' + finalTime + 's.') + '</h3>' +
        '<p>' + who + ' couldn\'t take any more this time.<br>You kept us together for <strong>' + finalTime + ' seconds</strong> and reached <strong>Stage ' + stage + '</strong>.</p>' +
        '<div class="dnb-result-stats">' +
          '<span class="dnb-result-stat"><b>' + G.caught + '</b> caught</span>' +
          '<span class="dnb-result-stat"><b>' + G.blocked + '</b> blocked</span>' +
          '<span class="dnb-result-stat"><b>' + Math.round(G.score) + '</b> points</span>' +
          '<span class="dnb-result-stat"><b>' + Math.floor(st.bestTime || 0) + 's</b> best</span>' +
        '</div>' +
        '<button class="btn btn-primary" id="dnbPlayAgainBtn" type="button">Play Again</button>' +
        '<button class="btn btn-ghost" id="dnbBackBtn" type="button">Back to Sweet Games</button>';
    }
    setOverlay('dnbResultOverlay', true);
    var again = $('dnbPlayAgainBtn'), back = $('dnbBackBtn');
    if (again) again.onclick = function () { setOverlay('dnbResultOverlay', false); beginRun(); };
    if (back) back.onclick = function () { setOverlay('dnbResultOverlay', false); global.HSBus.emit('nav', 'minigames-select'); };
    if (isBest && global.Animations) Animations.confettiBurst(24);
    sfx(isBest ? 'levelWin' : 'levelLose');
  }

  function resetDomForRun() {
    var hud = $('dnbPowerupHud');
    if (hud) { hud.innerHTML = ''; hud.style.display = 'none'; }
    abilityChipEls = {};
    hudCache = {};
    clearToasts();
    var banner = $('dnbMilestoneBanner');
    if (banner) banner.classList.remove('show');
  }

  function beginRun() {
    if (rafId) { cancelAnimationFrame(rafId); rafId = null; }
    setOverlay('dnbPauseOverlay', false);
    setOverlay('dnbResultOverlay', false);
    setOverlay('dnbStartOverlay', false);
    resizeCanvas();
    G = newGameState();
    layout();
    G.hearts.forEach(function (h) { h.x = h.baseX; h.y = h.baseY; });
    G.sx = G.targetX = cssW / 2;
    G.sy = G.targetY = Math.max(80, G.hearts[0].baseY - G.hearts[0].r * 3.2);
    resetDomForRun();
    updateHud();
    running = true;
    paused = false;
    lastT = 0;
    queueToast(G.favorSide === 0 ? 'Things are drifting toward you first. Catch the good, block the bad.' : 'Things are drifting toward me first. Catch the good, block the bad.', 300);
    rafId = requestAnimationFrame(loop);
  }

  function pauseGame() {
    if (!running || !G || G.over) return;
    paused = true;
    setOverlay('dnbPauseOverlay', true);
  }
  function resumeGame() {
    if (!running) return;
    paused = false;
    setOverlay('dnbPauseOverlay', false);
  }
  function restartGame() { setOverlay('dnbPauseOverlay', false); beginRun(); }
  function quitGame() {
    running = false; paused = false;
    cancelAnimationFrame(rafId);
    rafId = null;
    if (G) flushLove();
    clearToasts();
    setOverlay('dnbPauseOverlay', false);
    setOverlay('dnbResultOverlay', false);
    sfx('back');
    global.HSBus.emit('nav', 'minigames-select');
  }

  function bindButtons() {
    if (buttonsBound) return;
    if (!$('dnbStartBtn')) return;
    buttonsBound = true;
    var map = {
      dnbExitBtn: quitGame,
      dnbPauseBtn: pauseGame,
      dnbResumeBtn: resumeGame,
      dnbRestartBtn: restartGame,
      dnbQuitBtn: quitGame,
      dnbStartBtn: function () { setOverlay('dnbStartOverlay', false); beginRun(); }
    };
    Object.keys(map).forEach(function (id) { var el = $(id); if (el) el.onclick = map[id]; });
  }

  function normSide(side) {
    if (side === 1 || side === 'R' || side === 'r' || side === 'right' || side === 'me') return 1;
    return 0;
  }

  var DontBreak = {
    init: function () {
      if (!ensureCanvas()) return;
      bindButtons();
    },
    start: function () {
      if (!ensureCanvas()) return;
      bindButtons();
      if (rafId) { cancelAnimationFrame(rafId); rafId = null; }
      running = false;
      paused = false;
      resizeCanvas();
      clearToasts();
      setOverlay('dnbResultOverlay', false);
      setOverlay('dnbPauseOverlay', false);
      setOverlay('dnbStartOverlay', true);
      // idle preview frame behind the start card so the scene is never blank
      G = newGameState();
      layout();
      G.hearts.forEach(function (h) { h.x = h.baseX; h.y = h.baseY; });
      G.sx = G.targetX = cssW / 2;
      G.sy = G.targetY = Math.max(80, G.hearts[0].baseY - G.hearts[0].r * 3.2);
      resetDomForRun();
      updateHud();
      draw();
    },
    debugState: function () {
      if (!G) return null;
      return {
        running: running, paused: paused, over: G.over, elapsed: G.elapsed, stage: currentStage(),
        hp: [G.hearts[0].hp, G.hearts[1].hp],
        hearts: G.hearts.map(function (h) { return { x: h.x, y: h.y, r: h.r, hp: h.hp }; }),
        shieldX: G.sx, shieldY: G.sy, targetX: G.targetX, targetY: G.targetY, shieldR: G.shieldR,
        positivesOnScreen: G.objects.filter(function (o) { return o.kind === 'pos'; }).length,
        negativesOnScreen: G.objects.filter(function (o) { return o.kind === 'neg'; }).length,
        score: Math.round(G.score), combo: G.combo, multiplier: G.multiplier,
        caught: G.caught, blocked: G.blocked, brokenSide: G.brokenSide,
        abilitiesUnlocked: G.abilitiesUnlocked,
        abilities: JSON.parse(JSON.stringify(G.abilities)),
        powerups: JSON.parse(JSON.stringify(G.powerups)),
        hitMilestones: Object.assign({}, G.hitMilestones),
        rafActive: !!rafId
      };
    },
    __debugSetElapsed: function (secs) { if (G) G.elapsed = secs; },
    __debugSetTarget: function (x, y) { if (G) { G.targetX = x; G.targetY = y; } },
    __debugForceHit: function (side, dmg) {
      if (!G || G.over) return false;
      var s = normSide(side);
      if (G.powerups.shield) { negativeArrives({ def: NEGATIVE_TYPES[0], x: G.hearts[s].x, y: G.hearts[s].y }, s, null); return true; }
      applyDamage(s, dmg != null ? dmg : NEGATIVE_TYPES[0].dmg, NEGATIVE_TYPES[0].rim);
      return true;
    },
    __debugSetHealth: function (side, hp) { if (G) G.hearts[normSide(side)].hp = clamp(hp, 0, MAX_HP); },
    __debugSpawn: function (kind, side) {
      if (!G) return false;
      var st = currentStage();
      spawnObject(kind === 'pos' ? 'pos' : 'neg', normSide(side), stageConfig(st), st);
      return true;
    },
    __debugActivatePowerup: function (name) {
      if (!G || !resolveAbilityId(name)) return false;
      return activatePowerup(name, true);
    }
  };

  global.DontBreak = DontBreak;
})(window);
