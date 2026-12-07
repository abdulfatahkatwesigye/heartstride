/* ==========================================================================
   Heartstride - heartdodge.js
   Heart Dodge: a fast endless survival game. Drag or swipe to move a small
   heart around the whole playfield, weaving through everything in its way
   (broken hearts, falling debris, moving hearts, lightning, dark clouds,
   rotating obstacles, sweeping barriers, love traps). Six timed power-ups,
   milestone rewards at 10/30/60/120/300 seconds survived, and the same
   staged message ladder pattern used by Catch My Love (see minigames.js).
   ========================================================================== */

(function (global) {
  'use strict';

  var DPR = Math.min(window.devicePixelRatio || 1, 2.5);
  var canvas, ctx, wrap;
  var cssW = 0, cssH = 0;
  var running = false, paused = false;
  var rafId = null;
  var lastT = 0;

  var OBSTACLE_TYPES = [
    { id: 'brokenHeart', glyph: '💔', color: '#5c4a68', weight: 22, pattern: 'fall' },
    { id: 'debris', glyph: '🪨', color: '#4a3a55', weight: 18, pattern: 'fall' },
    { id: 'movingHeart', glyph: '🖤', color: '#3a2a48', weight: 14, pattern: 'sine' },
    { id: 'lightning', glyph: '⚡', color: '#8a5cff', weight: 14, pattern: 'fast' },
    { id: 'darkCloud', glyph: '🌩️', color: '#6c7a8f', weight: 12, pattern: 'drift' },
    { id: 'rotator', glyph: '🌀', color: '#7a4a9c', weight: 10, pattern: 'orbit' },
    { id: 'barrier', glyph: '🚧', color: '#e8447a', weight: 6, pattern: 'sweep' },
    { id: 'loveTrap', glyph: '🕸️', color: '#2a1a33', weight: 6, pattern: 'still' }
  ];
  var OB_TOTAL = OBSTACLE_TYPES.reduce(function (a, b) { return a + b.weight; }, 0);

  var POWERUPS = [
    { id: 'heartShield', label: 'Heart Shield', icon: '🛡️', color: '#c9a7ff', duration: 10, desc: 'One hit, forgiven.' },
    { id: 'loveMagnet', label: 'Love Magnet', icon: '🧲', color: '#ff9ad4', duration: 8, desc: 'Bonus hearts drift toward you.' },
    { id: 'slowMotion', label: 'Slow Motion', icon: '🐢', color: '#7fd4ff', duration: 6, desc: 'Everything slows down.' },
    { id: 'doublePoints', label: 'Double Points', icon: '✨', color: '#ff9e6d', duration: 10, desc: 'Every second counts double.' },
    { id: 'invincibility', label: 'Invincibility', icon: '💫', color: '#fff6ef', duration: 5, desc: 'Nothing can touch you.' },
    { id: 'heartBurst', label: 'Heart Burst', icon: '💥', color: '#ff5d8f', duration: 0, desc: 'Clears everything on screen.' }
  ];
  var POWERUP_BY_ID = {};
  POWERUPS.forEach(function (p) { POWERUP_BY_ID[p.id] = p; });

  var MILESTONES = [10, 30, 60, 120, 300];

  var G = null;

  function pickWeighted() {
    var r = Math.random() * OB_TOTAL;
    for (var i = 0; i < OBSTACLE_TYPES.length; i++) {
      r -= OBSTACLE_TYPES[i].weight;
      if (r <= 0) return OBSTACLE_TYPES[i];
    }
    return OBSTACLE_TYPES[0];
  }

  function newGameState() {
    return {
      px: cssW / 2, py: cssH * 0.62, targetX: cssW / 2, targetY: cssH * 0.62,
      radius: 15,
      obstacles: [], bonusHearts: [], particles: [],
      elapsed: 0, spawnTimer: 0, spawnGap: 0.85,
      lives: 3, invuln: 1.2, score: 0, bonusCollected: 0,
      hitMilestones: {}, powerups: {}
    };
  }

  function ensureCanvas() {
    if (canvas) return true;
    canvas = document.getElementById('hdCanvas');
    wrap = document.getElementById('screen-heart-dodge');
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
      G.targetX = Math.min(Math.max(G.targetX, 20), cssW - 20);
      G.targetY = Math.min(Math.max(G.targetY, 20), cssH - 20);
    }
  }

  // ------------------------------------------------------------------
  // Input: full 2D drag/swipe. The heart follows the pointer directly
  // (smoothed), which naturally covers every swipe direction - up, down,
  // left, right, and every diagonal - without needing separate gesture
  // detection for each one.
  // ------------------------------------------------------------------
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
      if (!document.getElementById('screen-heart-dodge').classList.contains('active')) return;
      var step = 40;
      if (e.key === 'ArrowLeft' || e.key === 'a') G.targetX = Math.max(20, G.targetX - step);
      else if (e.key === 'ArrowRight' || e.key === 'd') G.targetX = Math.min(cssW - 20, G.targetX + step);
      else if (e.key === 'ArrowUp' || e.key === 'w') G.targetY = Math.max(20, G.targetY - step);
      else if (e.key === 'ArrowDown' || e.key === 's') G.targetY = Math.min(cssH - 20, G.targetY + step);
    });
  }

  // ------------------------------------------------------------------
  // Spawning + movement patterns
  // ------------------------------------------------------------------
  function spawnObstacle() {
    var def = pickWeighted();
    var speedScale = Math.min(2.1, 1 + G.elapsed * 0.01);
    var ob = { def: def, r: 20, rot: 0, spin: (Math.random() - 0.5) * 2.4, life: 0 };
    if (def.pattern === 'sweep') {
      ob.x = -30; ob.y = 40 + Math.random() * (cssH * 0.6);
      ob.vx = (90 + Math.random() * 40) * speedScale; ob.vy = 0;
    } else if (def.pattern === 'orbit') {
      ob.x = cssW * (0.2 + Math.random() * 0.6); ob.y = -30;
      ob.vy = (70 + Math.random() * 40) * speedScale; ob.vx = 0; ob.orbitPhase = Math.random() * Math.PI * 2;
    } else if (def.pattern === 'sine') {
      ob.x = cssW * (0.2 + Math.random() * 0.6); ob.y = -30;
      ob.vy = (85 + Math.random() * 50) * speedScale; ob.sinePhase = Math.random() * Math.PI * 2;
    } else if (def.pattern === 'fast') {
      ob.x = cssW * (0.1 + Math.random() * 0.8); ob.y = -30;
      ob.vy = (170 + Math.random() * 60) * speedScale; ob.vx = 0;
    } else if (def.pattern === 'drift') {
      ob.x = -30; ob.y = 30 + Math.random() * (cssH * 0.5);
      ob.vx = (50 + Math.random() * 30) * speedScale; ob.vy = 20;
    } else if (def.pattern === 'still') {
      ob.x = cssW * (0.15 + Math.random() * 0.7); ob.y = cssH * (0.2 + Math.random() * 0.4);
      ob.vx = 0; ob.vy = 26 * speedScale; ob.ttl = 3.4;
    } else {
      ob.x = cssW * (0.1 + Math.random() * 0.8); ob.y = -30;
      ob.vy = (95 + Math.random() * 55) * speedScale; ob.vx = 0;
    }
    G.obstacles.push(ob);
  }

  function spawnBonusHeart() {
    G.bonusHearts.push({ x: cssW * (0.15 + Math.random() * 0.7), y: -20, vy: 70 + Math.random() * 30, r: 14 });
  }

  function spawnPowerup() {
    var def = POWERUPS[Math.floor(Math.random() * POWERUPS.length)];
    G.bonusHearts.push({ x: cssW * (0.15 + Math.random() * 0.7), y: -20, vy: 65, r: 18, isPowerup: true, def: def });
  }

  // ------------------------------------------------------------------
  // Update
  // ------------------------------------------------------------------
  function slowMult() { return G.powerups.slowMotion ? 0.4 : 1; }

  function update(dt) {
    if (!running || paused) return;
    G.elapsed += dt;
    if (G.invuln > 0) G.invuln -= dt;

    Object.keys(G.powerups).forEach(function (id) {
      var p = G.powerups[id];
      p.timeLeft -= dt;
      if (p.timeLeft <= 0) { delete G.powerups[id]; AudioSys.play('powerupExpire'); }
    });

    G.spawnGap = Math.max(0.32, 0.85 - G.elapsed * 0.004);
    G.spawnTimer += dt;
    if (G.spawnTimer > G.spawnGap) {
      G.spawnTimer = 0;
      if (Math.random() < 0.09) spawnPowerup();
      else if (Math.random() < 0.16) spawnBonusHeart();
      else spawnObstacle();
    }

    G.px += (G.targetX - G.px) * Math.min(1, 12 * dt);
    G.py += (G.targetY - G.py) * Math.min(1, 12 * dt);

    var sm = slowMult();
    for (var i = G.obstacles.length - 1; i >= 0; i--) {
      var ob = G.obstacles[i];
      ob.life += dt;
      ob.rot += ob.spin * dt;
      if (ob.def.pattern === 'sine') {
        ob.y += ob.vy * sm * dt;
        ob.x += Math.sin(ob.life * 2.4 + ob.sinePhase) * 90 * dt;
      } else if (ob.def.pattern === 'orbit') {
        ob.y += ob.vy * sm * dt;
        ob.x += Math.cos(ob.life * 3 + ob.orbitPhase) * 60 * dt;
      } else if (ob.def.pattern === 'still') {
        ob.ttl -= dt;
        if (ob.ttl < 0.6) ob.y += ob.vy * sm * dt;
      } else {
        ob.x += (ob.vx || 0) * sm * dt;
        ob.y += (ob.vy || 0) * sm * dt;
      }

      var dx = ob.x - G.px, dy = ob.y - G.py;
      var dist = Math.sqrt(dx * dx + dy * dy);
      if (dist < ob.r * 0.72 + G.radius) {
        handleHit(ob);
      }

      if (ob.x < -60 || ob.x > cssW + 60 || ob.y > cssH + 60) G.obstacles.splice(i, 1);
    }

    for (var j = G.bonusHearts.length - 1; j >= 0; j--) {
      var bh = G.bonusHearts[j];
      bh.y += bh.vy * sm * dt;
      if (G.powerups.loveMagnet && !bh.isPowerup) {
        var mdx = G.px - bh.x, mdy = G.py - bh.y;
        var mdist = Math.sqrt(mdx * mdx + mdy * mdy);
        if (mdist < 160) { bh.x += mdx * Math.min(1, 3 * dt); bh.y += mdy * Math.min(1, 3 * dt); }
      }
      var bdx = bh.x - G.px, bdy = bh.y - G.py;
      if (Math.sqrt(bdx * bdx + bdy * bdy) < bh.r + G.radius) {
        if (bh.isPowerup) { activatePowerup(bh.def); }
        else { collectBonusHeart(bh); }
        G.bonusHearts.splice(j, 1);
        continue;
      }
      if (bh.y > cssH + 40) G.bonusHearts.splice(j, 1);
    }

    for (var k = G.particles.length - 1; k >= 0; k--) {
      var pt = G.particles[k];
      pt.life -= dt;
      pt.x += pt.vx * dt; pt.y += pt.vy * dt; pt.vy += 200 * dt;
      if (pt.life <= 0) G.particles.splice(k, 1);
    }

    checkMilestones();
    updateHud();
  }

  function collectBonusHeart(bh) {
    var pts = G.powerups.doublePoints ? 30 : 15;
    G.score += pts;
    G.bonusCollected++;
    AudioSys.play('collect');
    spawnBurst(bh.x, bh.y, '#ff5d8f', 6);
  }

  function activatePowerup(def) {
    AudioSys.play('powerupPickup');
    if (def.id === 'heartBurst') {
      var n = G.obstacles.length;
      G.obstacles.forEach(function (ob) { spawnBurst(ob.x, ob.y, ob.def.color, 4); });
      G.obstacles = [];
      runToast('💥 Heart Burst - ' + n + ' cleared at once.');
      return;
    }
    G.powerups[def.id] = { timeLeft: def.duration };
    runToast(def.icon + ' ' + def.label + ' - ' + def.desc);
    renderPowerupHud();
  }

  function handleHit(ob) {
    if (G.invuln > 0) return;
    if (G.powerups.invincibility) return;
    if (G.powerups.heartShield) {
      delete G.powerups.heartShield;
      G.invuln = 0.6;
      runToast('🛡️ The shield took that one for us.');
      AudioSys.play('shieldBreak');
      spawnBurst(G.px, G.py, '#c9a7ff', 10);
      return;
    }
    G.lives -= 1;
    G.invuln = 1.3;
    AudioSys.play('hit');
    Animations.shake(canvas);
    spawnBurst(G.px, G.py, ob.def.color, 8);
    if (G.lives <= 0) endGame();
  }

  function checkMilestones() {
    var secs = Math.floor(G.elapsed);
    MILESTONES.forEach(function (m) {
      var key = 'm' + m;
      if (!G.hitMilestones[key] && secs >= m) {
        G.hitMilestones[key] = true;
        var bonus = 10 + m;
        G.score += bonus;
        Minigames.awardLovePoints(Math.round(bonus * 0.5));
        showMilestoneBanner(m + 's survived! +' + bonus);
        var msg = Minigames.checkMessageUnlock('heartDodge', m);
        if (msg) setTimeout(function () { runToast(msg); }, 900);
      }
    });
  }

  function showMilestoneBanner(text) {
    var el = document.getElementById('hdMilestoneBanner');
    if (!el) {
      el = document.createElement('div');
      el.id = 'hdMilestoneBanner';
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
    ctx.font = (r * 1.1) + 'px sans-serif';
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.rotate(-(rot || 0));
    ctx.fillText(glyph, 0, r * 0.05);
    ctx.restore();
  }

  function draw() {
    if (!ctx) return;
    ctx.clearRect(0, 0, cssW, cssH);
    var sky = ctx.createLinearGradient(0, 0, 0, cssH);
    sky.addColorStop(0, '#2a0f3f');
    sky.addColorStop(1, '#1c0b2e');
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, cssW, cssH);

    G.bonusHearts.forEach(function (bh) {
      drawGlossyBadge(bh.x, bh.y, bh.r, bh.isPowerup ? bh.def.color : '#ff5d8f', bh.isPowerup ? bh.def.icon : '❤');
    });
    G.obstacles.forEach(function (ob) {
      drawGlossyBadge(ob.x, ob.y, ob.r, ob.def.color, ob.def.glyph, ob.rot);
    });

    G.particles.forEach(function (pt) {
      ctx.globalAlpha = Math.max(0, pt.life / pt.maxLife);
      ctx.fillStyle = pt.color;
      ctx.beginPath();
      ctx.arc(pt.x, pt.y, pt.size, 0, Math.PI * 2);
      ctx.fill();
      ctx.globalAlpha = 1;
    });

    // player heart, with a soft invuln flicker
    if (G.invuln <= 0 || Math.floor(G.invuln * 10) % 2 === 0) {
      ctx.save();
      var glow = G.powerups.invincibility ? '#fff6ef' : (G.powerups.heartShield ? '#c9a7ff' : '#ff5d8f');
      ctx.shadowColor = glow;
      ctx.shadowBlur = G.powerups.invincibility ? 22 : 12;
      drawGlossyBadge(G.px, G.py, 16, '#ff5d8f', '❤️');
      if (G.powerups.heartShield) {
        ctx.beginPath();
        ctx.arc(G.px, G.py, 26, 0, Math.PI * 2);
        ctx.strokeStyle = 'rgba(201,167,255,0.6)';
        ctx.lineWidth = 3;
        ctx.stroke();
      }
      ctx.restore();
    }
    drawLives();
  }

  function drawLives() {
    ctx.save();
    ctx.font = '18px sans-serif';
    ctx.textAlign = 'left';
    for (var i = 0; i < 3; i++) {
      ctx.globalAlpha = i < G.lives ? 1 : 0.25;
      ctx.fillText('❤', 16 + i * 26, cssH - 20);
    }
    ctx.restore();
  }

  function spawnBurst(x, y, color, count) {
    for (var i = 0; i < count; i++) {
      var ang = Math.random() * Math.PI * 2;
      var speed = 60 + Math.random() * 100;
      G.particles.push({ x: x, y: y, vx: Math.cos(ang) * speed, vy: Math.sin(ang) * speed - 30, life: 0.5, maxLife: 0.5, size: 2 + Math.random() * 2.5, color: color });
    }
  }

  // ------------------------------------------------------------------
  // HUD
  // ------------------------------------------------------------------
  function updateHud() {
    document.getElementById('hdTime').textContent = Math.floor(G.elapsed) + 's';
  }

  var powerupChipEls = {};
  function renderPowerupHud() {
    var hud = document.getElementById('hdPowerupHud');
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
    var el = document.getElementById('hdToast');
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
    var st = Minigames.recordResult('heartDodge', 'bestTime', finalTime);
    Minigames.awardLovePoints(Math.round(G.score * 0.15));
    var isBest = finalTime >= st.bestTime;
    var card = document.getElementById('hdResultCard');
    card.innerHTML =
      '<h3>' + (isBest ? 'A new best! 💓' : 'So close.') + '</h3>' +
      '<p>You survived ' + finalTime + ' seconds and gathered ' + G.bonusCollected + ' bonus hearts.</p>' +
      '<button class="btn btn-primary" id="hdPlayAgainBtn" type="button">Play Again</button>' +
      '<button class="btn btn-ghost" id="hdBackBtn" type="button">Back to Sweet Games</button>';
    document.getElementById('hdResultOverlay').classList.add('active');
    document.getElementById('hdPlayAgainBtn').onclick = function () { document.getElementById('hdResultOverlay').classList.remove('active'); beginRun(); };
    document.getElementById('hdBackBtn').onclick = function () { document.getElementById('hdResultOverlay').classList.remove('active'); global.HSBus.emit('nav', 'minigames-select'); };
    AudioSys.play('levelWin');
  }

  function beginRun() {
    if (rafId) { cancelAnimationFrame(rafId); rafId = null; }
    resizeCanvas();
    G = newGameState();
    G.px = G.targetX = cssW / 2;
    G.py = G.targetY = cssH * 0.62;
    var hud = document.getElementById('hdPowerupHud');
    if (hud) hud.innerHTML = '';
    powerupChipEls = {};
    updateHud();
    running = true;
    paused = false;
    lastT = 0;
    rafId = requestAnimationFrame(loop);
  }

  function pauseGame() { if (!running) return; paused = true; document.getElementById('hdPauseOverlay').classList.add('active'); }
  function resumeGame() { paused = false; document.getElementById('hdPauseOverlay').classList.remove('active'); }
  function restartGame() { document.getElementById('hdPauseOverlay').classList.remove('active'); beginRun(); }
  function quitGame() {
    running = false; paused = false;
    cancelAnimationFrame(rafId);
    document.getElementById('hdPauseOverlay').classList.remove('active');
    AudioSys.play('back');
    global.HSBus.emit('nav', 'minigames-select');
  }

  var HeartDodge = {
    init: function () {
      if (!ensureCanvas()) return;
      document.getElementById('hdExitBtn').onclick = quitGame;
      document.getElementById('hdPauseBtn').onclick = pauseGame;
      document.getElementById('hdResumeBtn').onclick = resumeGame;
      document.getElementById('hdRestartBtn').onclick = restartGame;
      document.getElementById('hdQuitBtn').onclick = quitGame;
      document.getElementById('hdStartBtn').onclick = function () {
        document.getElementById('hdStartOverlay').classList.remove('active');
        beginRun();
      };
    },
    start: function () {
      if (!ensureCanvas()) return;
      resizeCanvas();
      running = false;
      document.getElementById('hdResultOverlay').classList.remove('active');
      document.getElementById('hdPauseOverlay').classList.remove('active');
      document.getElementById('hdStartOverlay').classList.add('active');
      document.getElementById('hdTime').textContent = '0s';
    },
    debugState: function () {
      if (!G) return null;
      return {
        running: running, paused: paused, elapsed: G.elapsed, lives: G.lives, score: G.score,
        px: G.px, py: G.py, targetX: G.targetX, targetY: G.targetY,
        obstaclesOnScreen: G.obstacles.length, powerups: Object.assign({}, G.powerups),
        hitMilestones: Object.assign({}, G.hitMilestones)
      };
    },
    __debugSetTarget: function (x, y) { if (G) { G.targetX = x; G.targetY = y; } },
    __debugForceObstacleHit: function () {
      if (!G) return false;
      G.obstacles.push({ def: OBSTACLE_TYPES[0], x: G.px, y: G.py, r: 20, rot: 0, spin: 0, life: 0, vx: 0, vy: 0 });
      return true;
    },
    __debugActivatePowerup: function (id) {
      var def = POWERUP_BY_ID[id];
      if (!def || !G) return false;
      activatePowerup(def);
      return true;
    },
    __debugSetElapsed: function (secs) { if (G) G.elapsed = secs; }
  };

  global.HeartDodge = HeartDodge;
})(window);
