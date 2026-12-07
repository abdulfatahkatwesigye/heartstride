/* ==========================================================================
   Heartstride - keeptheflame.js
   Keep the Flame: a small romantic flame sits near the bottom of the
   screen. Nadia drags a protective shield (a cupped, glowing hand) around
   the whole playfield to intercept wind gusts, raindrops, and lightning
   before they reach the flame. Holding the shield directly over the flame
   ("sheltering") heals it faster but leaves the rest of the field
   undefended - a real, repeated strategic choice, not just reflexes.

   Ten authored stages introduce new hazard types and combinations (not
   just raw speed), then stage 10+ hands off to a validated procedural
   director that keeps mixing hazards for a genuine endless mode. Fairness
   rules (minimum travel time, telegraphed lightning, a concurrent-hazard
   cap, and passive regen) mean the flame can always in principle be kept
   alive by a player who is paying attention and improving.
   ========================================================================== */

(function (global) {
  'use strict';

  var DPR = Math.min(window.devicePixelRatio || 1, 2.5);
  var canvas, ctx, wrap;
  var cssW = 0, cssH = 0;
  var running = false, paused = false;
  var rafId = null;
  var lastT = 0;

  var MAX_STRENGTH = 100;

  // Authored stage thresholds (seconds survived). Each stage changes WHAT
  // can happen, not just how fast - see STAGE_CONFIG below.
  var STAGE_START = [0, 12, 24, 40, 58, 78, 100, 125, 155, 190];

  function stageConfig(stage) {
    // stage is 1-based. Stages 10+ are handled by the procedural director
    // (see updateProceduralDirector), which reuses this same shape.
    switch (Math.min(stage, 9)) {
      case 1: return { types: ['gust'], windShift: false, speedMult: 1, dmgMult: 1, maxConcurrent: 1, gustGap: [2.2, 3.2] };
      case 2: return { types: ['gust'], windShift: true, speedMult: 1.05, dmgMult: 1, maxConcurrent: 1, gustGap: [2.0, 3.0] };
      case 3: return { types: ['gust'], windShift: true, speedMult: 1.35, dmgMult: 1.25, maxConcurrent: 1, gustGap: [1.7, 2.6] };
      case 4: return { types: ['gust'], windShift: true, speedMult: 1.4, dmgMult: 1.3, maxConcurrent: 2, gustGap: [1.3, 2.1] };
      case 5: return { types: ['gust', 'rain'], windShift: true, speedMult: 1.4, dmgMult: 1.3, maxConcurrent: 2, gustGap: [1.4, 2.2] };
      case 6: return { types: ['gust', 'rain'], windShift: true, speedMult: 1.55, dmgMult: 1.4, maxConcurrent: 3, gustGap: [1.1, 1.8] };
      case 7: return { types: ['gust', 'rain', 'lightning'], windShift: true, speedMult: 1.6, dmgMult: 1.45, maxConcurrent: 3, gustGap: [1.0, 1.7] };
      case 8: return { types: ['gust', 'rain', 'lightning', 'cloud'], windShift: true, speedMult: 1.65, dmgMult: 1.5, maxConcurrent: 3, gustGap: [0.95, 1.6] };
      case 9: return { types: ['gust', 'rain', 'lightning', 'cloud'], windShift: true, speedMult: 1.75, dmgMult: 1.6, maxConcurrent: 4, gustGap: [0.85, 1.4] };
      default: return { types: ['gust'], windShift: false, speedMult: 1, dmgMult: 1, maxConcurrent: 1, gustGap: [2.2, 3.2] };
    }
  }

  var ALL_TYPES = ['gust', 'rain', 'lightning', 'cloud'];

  var POWERUPS = [
    { id: 'flameShield', label: 'Flame Shield', icon: '🔥', color: '#ffb199', duration: 9, desc: 'A wider shield for a while.' },
    { id: 'windBreaker', label: 'Wind Breaker', icon: '🌬️', color: '#7fd4ff', duration: 8, desc: 'Everything that gets through hits softer.' },
    { id: 'warmth', label: 'Warmth', icon: '☀️', color: '#ff9e6d', duration: 6, desc: 'A burst of strength, and faster healing.' },
    { id: 'loveEnergy', label: 'Love Energy', icon: '❤️', color: '#ff5d8f', duration: 10, desc: 'Every block counts double.' },
    { id: 'eternalFlame', label: 'Eternal Flame', icon: '✨', color: '#c9a7ff', duration: 4, desc: 'Nothing can touch the flame right now.' }
  ];
  var POWERUP_BY_ID = {};
  POWERUPS.forEach(function (p) { POWERUP_BY_ID[p.id] = p; });

  var MILESTONES = [15, 45, 90, 180, 300];

  var G = null;

  function newGameState() {
    return {
      flameX: cssW / 2, flameY: cssH * 0.74, strength: 55,
      shieldX: cssW / 2, shieldY: cssH * 0.5, targetX: cssW / 2, targetY: cssH * 0.5,
      shieldRadius: 30,
      sheltering: false, shelterHeld: 0,
      hazards: [], embers: [], particles: [],
      elapsed: 0, score: 0, combo: 0, multiplier: 1,
      gustTimer: 0, gustGap: 2.6, rainTimer: 0, lightningTimer: 0, lightningWarnTimer: 0,
      cloudTimer: 0, cloudActive: 0, emberTimer: 0, powerupTimer: 0,
      windAngle: Math.PI * 1.5, windShiftTimer: 0,
      hitMilestones: {}, powerups: {},
      proceduralTypes: ['gust'], proceduralRotateTimer: 0,
      lastHitFlash: 0
    };
  }

  function currentStage() {
    var s = 1;
    for (var i = 0; i < STAGE_START.length; i++) { if (G.elapsed >= STAGE_START[i]) s = i + 1; }
    return s;
  }

  function ensureCanvas() {
    if (canvas) return true;
    canvas = document.getElementById('ktfCanvas');
    wrap = document.getElementById('screen-keep-the-flame');
    if (!canvas || !wrap) return false;
    ctx = canvas.getContext('2d');
    window.addEventListener('resize', resizeCanvas);
    bindInput();
    return true;
  }

  function resizeCanvas() {
    if (!canvas || !wrap) return;
    cssW = wrap.clientWidth;
    cssH = wrap.clientHeight;
    canvas.style.width = cssW + 'px';
    canvas.style.height = cssH + 'px';
    canvas.width = Math.round(cssW * DPR);
    canvas.height = Math.round(cssH * DPR);
    ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
    if (G) {
      G.flameX = cssW / 2; G.flameY = cssH * 0.74;
      G.targetX = Math.min(Math.max(G.targetX, 20), cssW - 20);
      G.targetY = Math.min(Math.max(G.targetY, 20), cssH - 20);
    }
  }

  function bindInput() {
    var dragging = false;
    function setTarget(clientX, clientY) {
      if (!canvas || !G) return;
      var rect = canvas.getBoundingClientRect();
      G.targetX = Math.min(Math.max(clientX - rect.left, 20), cssW - 20);
      G.targetY = Math.min(Math.max(clientY - rect.top, 20), cssH - 20);
    }
    canvas.addEventListener('pointerdown', function (e) { dragging = true; setTarget(e.clientX, e.clientY); });
    canvas.addEventListener('pointermove', function (e) { if (dragging) setTarget(e.clientX, e.clientY); });
    window.addEventListener('pointerup', function () { dragging = false; });
    canvas.addEventListener('touchstart', function (e) { dragging = true; if (e.touches[0]) setTarget(e.touches[0].clientX, e.touches[0].clientY); }, { passive: true });
    canvas.addEventListener('touchmove', function (e) { if (e.touches[0]) setTarget(e.touches[0].clientX, e.touches[0].clientY); }, { passive: true });
    canvas.addEventListener('touchend', function () { dragging = false; }, { passive: true });

    document.addEventListener('keydown', function (e) {
      if (!running || paused || !G) return;
      if (!document.getElementById('screen-keep-the-flame').classList.contains('active')) return;
      var step = 40;
      if (e.key === 'ArrowLeft' || e.key === 'a') G.targetX = Math.max(20, G.targetX - step);
      else if (e.key === 'ArrowRight' || e.key === 'd') G.targetX = Math.min(cssW - 20, G.targetX + step);
      else if (e.key === 'ArrowUp' || e.key === 'w') G.targetY = Math.max(20, G.targetY - step);
      else if (e.key === 'ArrowDown' || e.key === 's') G.targetY = Math.min(cssH - 20, G.targetY + step);
    });
  }

  // ------------------------------------------------------------------
  // Spawning
  // ------------------------------------------------------------------
  function edgePoint(angle) {
    // Returns a spawn point just outside the canvas in the given direction
    // (angle points FROM that edge TOWARD the flame). A fixed-radius circle
    // badly mismatches a tall, narrow portrait canvas - most angles would
    // land far outside BOTH screen axes at once, which used to make the
    // hazard-cleanup check remove it the very same frame it spawned (a real
    // bug: on a typical 390x844 phone canvas the large majority of gust/
    // lightning spawns were silently discarded before ever appearing).
    // Instead, cast a ray from the flame and find exactly where it exits
    // the canvas rectangle (plus a small margin), so every spawn lands
    // just off-screen in the correct direction, regardless of aspect ratio.
    var dx = -Math.cos(angle), dy = -Math.sin(angle);
    var extra = 40;
    var tx = dx > 0 ? (cssW - G.flameX) / dx : (dx < 0 ? (-G.flameX) / dx : Infinity);
    var ty = dy > 0 ? (cssH - G.flameY) / dy : (dy < 0 ? (-G.flameY) / dy : Infinity);
    var t = Math.min(tx, ty) + extra;
    return { x: G.flameX + dx * t, y: G.flameY + dy * t };
  }

  function activeHazardTypes(cfg) {
    return cfg.types;
  }

  function spawnGust(cfg) {
    var angle = G.windAngle + (Math.random() - 0.5) * 0.5;
    var start = edgePoint(angle);
    var dist = Math.hypot(G.flameX - start.x, G.flameY - start.y);
    // Fairness: never let travel time drop below a reactable floor, even
    // at max stage intensity.
    var baseSpeed = 60 * cfg.speedMult;
    var travelTime = Math.max(1.35, dist / baseSpeed / 2.4);
    var speed = dist / travelTime;
    var dx = G.flameX - start.x, dy = G.flameY - start.y;
    var mag = Math.hypot(dx, dy) || 1;
    G.hazards.push({
      type: 'gust', x: start.x, y: start.y, vx: (dx / mag) * speed, vy: (dy / mag) * speed,
      r: 20, dmg: 7 * cfg.dmgMult, blocked: false, rot: Math.atan2(dy, dx)
    });
  }

  function spawnRain() {
    var x = Math.random() * cssW;
    G.hazards.push({ type: 'rain', x: x, y: -20, vx: (Math.random() - 0.5) * 20, vy: 190 + Math.random() * 60, r: 9, dmg: 2.2 });
  }

  function spawnLightning(cfg) {
    var angle = G.windAngle + (Math.random() - 0.5) * Math.PI * 0.6;
    var start = edgePoint(angle);
    // Telegraphed: a warning marker appears at the spawn edge briefly
    // before the bolt actually launches, so it is always reactable.
    G.hazards.push({
      type: 'lightning', x: start.x, y: start.y, vx: 0, vy: 0, r: 16,
      dmg: 15 * cfg.dmgMult, warn: 0.55, launched: false, targetAngle: angle
    });
  }

  function spawnCloud() {
    G.cloudActive = 3.5 + Math.random() * 1.5;
  }

  function spawnEmber() {
    var edge = Math.floor(Math.random() * 4);
    var x, y, vx, vy;
    if (edge === 0) { x = -20; y = cssH * (0.3 + Math.random() * 0.5); vx = 45; vy = 0; }
    else if (edge === 1) { x = cssW + 20; y = cssH * (0.3 + Math.random() * 0.5); vx = -45; vy = 0; }
    else { x = Math.random() * cssW; y = -20; vx = 0; vy = 45; }
    G.embers.push({ x: x, y: y, vx: vx, vy: vy, r: 13 });
  }

  function spawnPowerup() {
    var def = POWERUPS[Math.floor(Math.random() * POWERUPS.length)];
    G.embers.push({ x: Math.random() * cssW, y: -20, vx: 0, vy: 40, r: 18, isPowerup: true, def: def });
  }

  // ------------------------------------------------------------------
  // Procedural director for stage 10+: pick a validated hazard mix and
  // rotate it periodically, scaling intensity but capping concurrency so
  // it stays hard, not impossible.
  // ------------------------------------------------------------------
  function updateProceduralDirector(dt) {
    G.proceduralRotateTimer -= dt;
    if (G.proceduralRotateTimer <= 0) {
      G.proceduralRotateTimer = 18 + Math.random() * 10;
      var count = 2 + Math.floor(Math.random() * 3); // 2-4 concurrent hazard types
      var pool = ALL_TYPES.slice();
      var picked = [];
      while (picked.length < Math.min(count, pool.length)) {
        var idx = Math.floor(Math.random() * pool.length);
        picked.push(pool.splice(idx, 1)[0]);
      }
      G.proceduralTypes = picked;
    }
  }

  function proceduralConfig() {
    var t = G.elapsed - STAGE_START[9];
    var intensity = Math.min(1, t / 240); // ramps to full over 4 more minutes
    return {
      types: G.proceduralTypes,
      windShift: true,
      speedMult: 1.75 + intensity * 0.5,
      dmgMult: 1.6 + intensity * 0.45,
      maxConcurrent: Math.min(6, 4 + Math.floor(intensity * 3)),
      gustGap: [Math.max(0.55, 0.85 - intensity * 0.3), Math.max(0.95, 1.4 - intensity * 0.4)]
    };
  }

  // ------------------------------------------------------------------
  // Update
  // ------------------------------------------------------------------
  function activeConfig() {
    var stage = currentStage();
    return stage <= 9 ? stageConfig(stage) : proceduralConfig();
  }

  function update(dt) {
    if (!running || paused) return;
    G.elapsed += dt;
    var stage = currentStage();
    var cfg = activeConfig();
    if (stage > 9) updateProceduralDirector(dt);

    Object.keys(G.powerups).forEach(function (id) {
      var p = G.powerups[id];
      p.timeLeft -= dt;
      if (p.timeLeft <= 0) { delete G.powerups[id]; AudioSys.play('powerupExpire'); }
    });

    // wind direction drifts / shifts periodically once unlocked
    if (cfg.windShift) {
      G.windShiftTimer -= dt;
      if (G.windShiftTimer <= 0) {
        G.windShiftTimer = 6 + Math.random() * 4;
        G.windAngle = Math.PI * 1.5 + (Math.random() - 0.5) * Math.PI * 0.9;
      }
    }

    // shield follows drag target
    G.shieldX += (G.targetX - G.shieldX) * Math.min(1, 14 * dt);
    G.shieldY += (G.targetY - G.shieldY) * Math.min(1, 14 * dt);

    // sheltering: holding the shield close to the flame
    var distToFlame = Math.hypot(G.shieldX - G.flameX, G.shieldY - G.flameY);
    G.sheltering = distToFlame < 46;
    if (G.sheltering) G.shelterHeld += dt; else G.shelterHeld = 0;

    var regen = 3 + (G.sheltering ? 9 : 0) + (G.powerups.warmth ? 10 : 0);
    G.strength = Math.min(MAX_STRENGTH, G.strength + regen * dt);

    // ---- spawning, gated by concurrency cap ----
    var currentHazardCount = G.hazards.length;
    var types = activeHazardTypes(cfg);

    if (types.indexOf('gust') !== -1 && currentHazardCount < cfg.maxConcurrent) {
      G.gustTimer += dt;
      if (G.gustTimer > G.gustGap) {
        G.gustTimer = 0;
        G.gustGap = cfg.gustGap[0] + Math.random() * (cfg.gustGap[1] - cfg.gustGap[0]);
        spawnGust(cfg);
      }
    }
    if (types.indexOf('rain') !== -1) {
      G.rainTimer += dt;
      var rainGap = 0.22;
      if (G.rainTimer > rainGap) { G.rainTimer = 0; spawnRain(); }
    }
    if (types.indexOf('lightning') !== -1) {
      G.lightningTimer += dt;
      if (G.lightningTimer > 4.5 + Math.random() * 3) { G.lightningTimer = 0; spawnLightning(cfg); }
    }
    if (types.indexOf('cloud') !== -1) {
      G.cloudTimer += dt;
      if (G.cloudTimer > 10 + Math.random() * 6 && G.cloudActive <= 0) { G.cloudTimer = 0; spawnCloud(); }
    }
    if (G.cloudActive > 0) G.cloudActive -= dt;

    G.emberTimer += dt;
    if (G.emberTimer > 3.2) { G.emberTimer = 0; spawnEmber(); }
    G.powerupTimer += dt;
    if (G.powerupTimer > 13) { G.powerupTimer = 0; spawnPowerup(); }

    // ---- hazards ----
    var shieldR = G.shieldRadius * (G.powerups.flameShield ? 1.7 : 1);
    for (var i = G.hazards.length - 1; i >= 0; i--) {
      var hz = G.hazards[i];
      if (hz.type === 'lightning' && !hz.launched) {
        hz.warn -= dt;
        if (hz.warn <= 0) {
          hz.launched = true;
          var dx = G.flameX - hz.x, dy = G.flameY - hz.y;
          var mag = Math.hypot(dx, dy) || 1;
          var speed = 420 * (cfg.speedMult / 1.6);
          hz.vx = (dx / mag) * speed; hz.vy = (dy / mag) * speed;
        }
      } else {
        hz.x += hz.vx * dt; hz.y += hz.vy * dt;
      }

      var dShield = Math.hypot(hz.x - G.shieldX, hz.y - G.shieldY);
      if (dShield < shieldR + hz.r) {
        blockHazard(hz);
        G.hazards.splice(i, 1);
        continue;
      }

      var dFlame = Math.hypot(hz.x - G.flameX, hz.y - G.flameY);
      if (dFlame < hz.r + 22 && (hz.type !== 'lightning' || hz.launched)) {
        hitFlame(hz);
        G.hazards.splice(i, 1);
        continue;
      }

      if (hz.x < -80 || hz.x > cssW + 80 || hz.y < -80 || hz.y > cssH + 80) G.hazards.splice(i, 1);
    }

    // ---- embers / power-ups ----
    for (var j = G.embers.length - 1; j >= 0; j--) {
      var em = G.embers[j];
      em.x += em.vx * dt; em.y += em.vy * dt;
      var dSh = Math.hypot(em.x - G.shieldX, em.y - G.shieldY);
      if (dSh < shieldR + em.r) {
        if (em.isPowerup) activatePowerup(em.def);
        else collectEmber(em);
        G.embers.splice(j, 1);
        continue;
      }
      if (em.x < -60 || em.x > cssW + 60 || em.y < -60 || em.y > cssH + 60) G.embers.splice(j, 1);
    }

    for (var k = G.particles.length - 1; k >= 0; k--) {
      var pt = G.particles[k];
      pt.life -= dt;
      pt.x += pt.vx * dt; pt.y += pt.vy * dt; pt.vy += (pt.rise ? -40 : 120) * dt;
      if (pt.life <= 0) G.particles.splice(k, 1);
    }

    if (G.lastHitFlash > 0) G.lastHitFlash -= dt;

    checkMilestones();
    updateHud();

    if (G.strength <= 0) endGame();
  }

  function blockHazard(hz) {
    var mult = G.multiplier * (G.powerups.loveEnergy ? 2 : 1);
    var pts = Math.round((hz.type === 'lightning' ? 8 : hz.type === 'rain' ? 2 : 4) * mult);
    G.score += pts;
    G.combo += 1;
    if (G.combo > 0 && G.combo % 6 === 0) {
      G.multiplier = Math.min(4, 1 + G.combo / 12);
      Animations.pulse(document.getElementById('ktfMultiplier'));
    }
    AudioSys.play('collect');
    spawnBurst(hz.x, hz.y, hz.type === 'lightning' ? '#c9a7ff' : '#7fd4ff', hz.type === 'lightning' ? 10 : 5);
  }

  function hitFlame(hz) {
    var dmg = hz.dmg * (G.powerups.windBreaker ? 0.3 : 1);
    if (G.powerups.eternalFlame) dmg = 0;
    G.strength = Math.max(0, G.strength - dmg);
    G.combo = 0;
    G.multiplier = 1;
    G.lastHitFlash = 0.3;
    if (dmg > 0) {
      AudioSys.play('hit');
      Animations.shake(canvas);
    }
    spawnBurst(G.flameX, G.flameY, '#ff8a5b', 8);
  }

  function collectEmber(em) {
    G.strength = Math.min(MAX_STRENGTH, G.strength + 6);
    G.score += 12;
    AudioSys.play('collect');
    spawnBurst(em.x, em.y, '#ff9e6d', 6);
  }

  function activatePowerup(def) {
    AudioSys.play('powerupPickup');
    G.powerups[def.id] = { timeLeft: def.duration };
    runToast(def.icon + ' ' + def.label + ' - ' + def.desc);
    renderPowerupHud();
  }

  function checkMilestones() {
    var secs = Math.floor(G.elapsed);
    MILESTONES.forEach(function (m) {
      var key = 'm' + m;
      if (!G.hitMilestones[key] && secs >= m) {
        G.hitMilestones[key] = true;
        var bonus = 15 + m;
        G.score += bonus;
        Minigames.awardLovePoints(Math.round(bonus * 0.4));
        showBanner(m + 's kept alive! +' + bonus);
        var msg = Minigames.checkMessageUnlock('keepTheFlame', m);
        if (msg) setTimeout(function () { runToast(msg); }, 900);
      }
    });
  }

  function showBanner(text) {
    var el = document.getElementById('ktfBanner');
    if (!el) {
      el = document.createElement('div');
      el.id = 'ktfBanner';
      el.className = 'hd-milestone-banner';
      wrap.appendChild(el);
    }
    el.textContent = text;
    el.classList.remove('show'); void el.offsetWidth; el.classList.add('show');
    AudioSys.play('special');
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

  function drawGlossyBadge(x, y, r, color, glyph, rot) {
    ctx.save();
    ctx.translate(x, y);
    if (rot) ctx.rotate(rot);
    var grad = ctx.createRadialGradient(-r * 0.35, -r * 0.4, r * 0.15, 0, 0, r * 1.1);
    grad.addColorStop(0, shadeColor(color, 0.5));
    grad.addColorStop(0.55, color);
    grad.addColorStop(1, shadeColor(color, -0.25));
    ctx.beginPath();
    ctx.arc(0, 0, r, 0, Math.PI * 2);
    ctx.fillStyle = grad;
    ctx.shadowColor = 'rgba(0,0,0,0.35)';
    ctx.shadowBlur = 8;
    ctx.fill();
    ctx.shadowBlur = 0;
    ctx.beginPath();
    ctx.ellipse(-r * 0.32, -r * 0.4, r * 0.4, r * 0.24, -0.5, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(255,255,255,0.4)';
    ctx.fill();
    ctx.rotate(-(rot || 0));
    ctx.font = (r * 1.1) + 'px sans-serif';
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText(glyph, 0, r * 0.05);
    ctx.restore();
  }

  function draw() {
    if (!ctx) return;
    ctx.clearRect(0, 0, cssW, cssH);
    var sky = ctx.createLinearGradient(0, 0, 0, cssH);
    sky.addColorStop(0, '#1c0b2e');
    sky.addColorStop(1, '#2a0f3f');
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, cssW, cssH);

    if (G.cloudActive > 0) {
      ctx.save();
      ctx.fillStyle = 'rgba(20,10,35,' + Math.min(0.5, G.cloudActive * 0.14) + ')';
      ctx.fillRect(0, 0, cssW, cssH);
      ctx.restore();
    }

    // lightning telegraph markers
    G.hazards.forEach(function (hz) {
      if (hz.type === 'lightning' && !hz.launched) {
        var a = 0.35 + Math.sin(hz.warn * 40) * 0.25;
        ctx.save();
        ctx.globalAlpha = Math.max(0, a);
        ctx.fillStyle = '#c9a7ff';
        ctx.beginPath(); ctx.arc(hz.x, hz.y, 26, 0, Math.PI * 2); ctx.fill();
        ctx.restore();
      }
    });

    G.embers.forEach(function (em) {
      drawGlossyBadge(em.x, em.y, em.r, em.isPowerup ? em.def.color : '#ff9e6d', em.isPowerup ? em.def.icon : '✨');
    });

    G.hazards.forEach(function (hz) {
      if (hz.type === 'lightning' && !hz.launched) return;
      var glyph = hz.type === 'gust' ? '🌬️' : hz.type === 'rain' ? '💧' : '⚡';
      var color = hz.type === 'gust' ? '#8a5cff' : hz.type === 'rain' ? '#7fd4ff' : '#c9a7ff';
      drawGlossyBadge(hz.x, hz.y, hz.r, color, glyph, hz.rot);
    });

    G.particles.forEach(function (pt) {
      ctx.globalAlpha = Math.max(0, pt.life / pt.maxLife);
      ctx.fillStyle = pt.color;
      ctx.beginPath(); ctx.arc(pt.x, pt.y, pt.size, 0, Math.PI * 2); ctx.fill();
      ctx.globalAlpha = 1;
    });

    drawFlame();
    drawShield();

    if (G.lastHitFlash > 0) {
      ctx.save();
      ctx.fillStyle = 'rgba(255,90,90,' + (G.lastHitFlash / 0.3 * 0.18) + ')';
      ctx.fillRect(0, 0, cssW, cssH);
      ctx.restore();
    }
  }

  function drawFlame() {
    var pct = G.strength / MAX_STRENGTH;
    var h = 26 + pct * 40;
    var w = 16 + pct * 20;
    ctx.save();
    ctx.translate(G.flameX, G.flameY);
    // glow
    var glow = ctx.createRadialGradient(0, -h * 0.3, 4, 0, -h * 0.3, h * 1.6);
    glow.addColorStop(0, 'rgba(255,178,102,' + (0.35 + pct * 0.25) + ')');
    glow.addColorStop(1, 'rgba(255,178,102,0)');
    ctx.fillStyle = glow;
    ctx.beginPath(); ctx.arc(0, -h * 0.3, h * 1.6, 0, Math.PI * 2); ctx.fill();

    // flame body (simple layered teardrop for a glossy 2.5D look)
    var flick = Math.sin(performance.now() / 90) * 2;
    ctx.beginPath();
    ctx.moveTo(0, 6);
    ctx.quadraticCurveTo(w * 0.9, -h * 0.35, flick, -h);
    ctx.quadraticCurveTo(-w * 0.9, -h * 0.35, 0, 6);
    var g1 = ctx.createLinearGradient(0, 6, 0, -h);
    g1.addColorStop(0, '#e8447a');
    g1.addColorStop(0.5, '#ff8a5b');
    g1.addColorStop(1, '#ff9e6d');
    ctx.fillStyle = g1;
    ctx.fill();

    ctx.beginPath();
    ctx.moveTo(0, 2);
    ctx.quadraticCurveTo(w * 0.45, -h * 0.3, flick * 0.6, -h * 0.65);
    ctx.quadraticCurveTo(-w * 0.45, -h * 0.3, 0, 2);
    ctx.fillStyle = 'rgba(255,246,239,0.85)';
    ctx.fill();

    // small base / wick
    ctx.beginPath();
    ctx.ellipse(0, 10, w * 0.55, 6, 0, 0, Math.PI * 2);
    ctx.fillStyle = '#4a3a55';
    ctx.fill();
    ctx.restore();
  }

  function drawShield() {
    var r = G.shieldRadius * (G.powerups.flameShield ? 1.7 : 1);
    ctx.save();
    ctx.globalAlpha = 0.85;
    var grad = ctx.createRadialGradient(G.shieldX - r * 0.3, G.shieldY - r * 0.3, 4, G.shieldX, G.shieldY, r);
    grad.addColorStop(0, 'rgba(255,255,255,0.5)');
    grad.addColorStop(0.7, G.sheltering ? 'rgba(255,158,109,0.35)' : 'rgba(127,212,255,0.28)');
    grad.addColorStop(1, 'rgba(127,212,255,0)');
    ctx.fillStyle = grad;
    ctx.beginPath(); ctx.arc(G.shieldX, G.shieldY, r, 0, Math.PI * 2); ctx.fill();
    ctx.globalAlpha = 1;
    ctx.font = '26px sans-serif';
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText(G.sheltering ? '🤲' : '✋', G.shieldX, G.shieldY);
    if (G.powerups.eternalFlame) {
      ctx.beginPath();
      ctx.arc(G.flameX, G.flameY, 40, 0, Math.PI * 2);
      ctx.strokeStyle = 'rgba(201,167,255,0.6)';
      ctx.lineWidth = 3;
      ctx.stroke();
    }
    ctx.restore();
  }

  function spawnBurst(x, y, color, count) {
    for (var i = 0; i < count; i++) {
      var ang = Math.random() * Math.PI * 2;
      var speed = 50 + Math.random() * 90;
      G.particles.push({ x: x, y: y, vx: Math.cos(ang) * speed, vy: Math.sin(ang) * speed - 20, life: 0.5, maxLife: 0.5, size: 2 + Math.random() * 2.5, color: color, rise: Math.random() < 0.4 });
    }
  }

  // ------------------------------------------------------------------
  // HUD
  // ------------------------------------------------------------------
  function updateHud() {
    document.getElementById('ktfTime').textContent = Math.floor(G.elapsed) + 's';
    document.getElementById('ktfStage').textContent = 'Stage ' + currentStage();
    var fill = document.getElementById('ktfStrengthFill');
    if (fill) fill.style.width = Math.max(0, G.strength) + '%';
  }

  var powerupChipEls = {};
  function renderPowerupHud() {
    var hud = document.getElementById('ktfPowerupHud');
    if (!hud || !G) return;
    Object.keys(powerupChipEls).forEach(function (id) {
      if (!G.powerups[id]) { powerupChipEls[id].chip.remove(); delete powerupChipEls[id]; }
    });
    Object.keys(G.powerups).forEach(function (id) {
      var def = POWERUP_BY_ID[id];
      var active = G.powerups[id];
      if (!def || !active) return;
      var pct = def.duration > 0 ? Math.max(0, Math.min(1, active.timeLeft / def.duration)) : 1;
      var deg = Math.round(pct * 360);
      var entry = powerupChipEls[id];
      if (!entry) {
        var chip = document.createElement('div');
        chip.className = 'powerup-chip';
        var ring = document.createElement('span');
        ring.className = 'powerup-chip-ring';
        ring.textContent = def.icon;
        var label = document.createElement('span');
        label.className = 'powerup-chip-label';
        label.textContent = def.label;
        chip.appendChild(ring); chip.appendChild(label);
        hud.appendChild(chip);
        entry = powerupChipEls[id] = { chip: chip, ring: ring };
      }
      entry.ring.style.background = 'conic-gradient(' + def.color + ' ' + deg + 'deg, rgba(255,255,255,.16) 0deg)';
    });
  }

  function runToast(text) {
    var el = document.getElementById('ktfToast');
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
    var dt = lastT ? Math.min(0.05, (t - lastT) / 1000) : 0.016;
    lastT = t;
    if (!paused) update(dt);
    draw();
    rafId = requestAnimationFrame(loop);
  }

  function endGame() {
    running = false;
    cancelAnimationFrame(rafId);
    var finalTime = Math.floor(G.elapsed);
    var st = Minigames.recordResult('keepTheFlame', 'bestTime', finalTime);
    if (G.score > (Minigames.state('keepTheFlame').bestScore || 0)) Minigames.state('keepTheFlame').bestScore = G.score;
    Minigames.awardLovePoints(Math.round(G.score * 0.12));
    global.Storage.save();
    var isBest = finalTime >= st.bestTime;
    var card = document.getElementById('ktfResultCard');
    card.innerHTML =
      '<h3>' + (isBest ? 'A new best! 🔥' : 'The flame went out.') + '</h3>' +
      '<p>You kept it alive for ' + finalTime + ' seconds, reaching stage ' + currentStage() + ', for ' + G.score + ' points.</p>' +
      '<button class="btn btn-primary" id="ktfPlayAgainBtn" type="button">Play Again</button>' +
      '<button class="btn btn-ghost" id="ktfBackBtn" type="button">Back to Sweet Games</button>';
    document.getElementById('ktfResultOverlay').classList.add('active');
    document.getElementById('ktfPlayAgainBtn').onclick = function () { document.getElementById('ktfResultOverlay').classList.remove('active'); beginRun(); };
    document.getElementById('ktfBackBtn').onclick = function () { document.getElementById('ktfResultOverlay').classList.remove('active'); global.HSBus.emit('nav', 'minigames-select'); };
    AudioSys.play('levelLose');
    if (window.NadiaLove) window.NadiaLove.moment(isBest && finalTime > 20 ? 'achievement' : currentStage() >= 4 ? 'levelComplete' : 'levelFail', { stars: currentStage() >= 7 ? 3 : 2 });
  }

  function beginRun() {
    if (rafId) { cancelAnimationFrame(rafId); rafId = null; }
    resizeCanvas();
    G = newGameState();
    G.targetX = G.shieldX = cssW / 2;
    G.targetY = G.shieldY = cssH * 0.5;
    var hud = document.getElementById('ktfPowerupHud');
    if (hud) hud.innerHTML = '';
    powerupChipEls = {};
    updateHud();
    running = true;
    paused = false;
    lastT = 0;
    rafId = requestAnimationFrame(loop);
  }

  function pauseGame() { if (!running) return; paused = true; document.getElementById('ktfPauseOverlay').classList.add('active'); }
  function resumeGame() { paused = false; document.getElementById('ktfPauseOverlay').classList.remove('active'); }
  function restartGame() { document.getElementById('ktfPauseOverlay').classList.remove('active'); beginRun(); }
  function quitGame() {
    running = false; paused = false;
    cancelAnimationFrame(rafId);
    document.getElementById('ktfPauseOverlay').classList.remove('active');
    AudioSys.play('back');
    global.HSBus.emit('nav', 'minigames-select');
  }

  var KeepTheFlame = {
    init: function () {
      if (!ensureCanvas()) return;
      document.getElementById('ktfExitBtn').onclick = quitGame;
      document.getElementById('ktfPauseBtn').onclick = pauseGame;
      document.getElementById('ktfResumeBtn').onclick = resumeGame;
      document.getElementById('ktfRestartBtn').onclick = restartGame;
      document.getElementById('ktfQuitBtn').onclick = quitGame;
      document.getElementById('ktfStartBtn').onclick = function () {
        document.getElementById('ktfStartOverlay').classList.remove('active');
        beginRun();
      };
    },
    start: function () {
      if (!ensureCanvas()) return;
      resizeCanvas();
      running = false;
      document.getElementById('ktfResultOverlay').classList.remove('active');
      document.getElementById('ktfPauseOverlay').classList.remove('active');
      document.getElementById('ktfStartOverlay').classList.add('active');
      document.getElementById('ktfTime').textContent = '0s';
      document.getElementById('ktfStage').textContent = 'Stage 1';
    },
    debugState: function () {
      if (!G) return null;
      return {
        running: running, paused: paused, elapsed: G.elapsed, strength: G.strength, score: G.score,
        stage: currentStage(), shieldX: G.shieldX, shieldY: G.shieldY, targetX: G.targetX, targetY: G.targetY,
        hazardsOnScreen: G.hazards.length, sheltering: G.sheltering, powerups: Object.assign({}, G.powerups),
        hitMilestones: Object.assign({}, G.hitMilestones), combo: G.combo, multiplier: G.multiplier
      };
    },
    __debugSetTarget: function (x, y) { if (G) { G.targetX = x; G.targetY = y; } },
    __debugSetElapsed: function (secs) { if (G) G.elapsed = secs; },
    __debugSpawnHazard: function (type) {
      if (!G) return false;
      var cfg = activeConfig();
      if (type === 'gust') spawnGust(cfg);
      else if (type === 'rain') spawnRain();
      else if (type === 'lightning') spawnLightning(cfg);
      else if (type === 'cloud') spawnCloud();
      else return false;
      return true;
    },
    __debugForceHazardAtShield: function (type) {
      if (!G) return false;
      G.hazards.push({ type: type || 'gust', x: G.shieldX, y: G.shieldY, vx: 0, vy: 0, r: 20, dmg: 7, blocked: false, rot: 0, launched: true, warn: 0 });
      return true;
    },
    __debugForceHazardAtFlame: function (type) {
      if (!G) return false;
      G.hazards.push({ type: type || 'gust', x: G.flameX, y: G.flameY, vx: 0, vy: 0, r: 20, dmg: 7, blocked: false, rot: 0, launched: true, warn: 0 });
      return true;
    },
    __debugSetStrength: function (v) { if (G) G.strength = v; },
    __debugActivatePowerup: function (id) {
      var def = POWERUP_BY_ID[id];
      if (!def || !G) return false;
      activatePowerup(def);
      return true;
    }
  };

  global.KeepTheFlame = KeepTheFlame;
})(window);
