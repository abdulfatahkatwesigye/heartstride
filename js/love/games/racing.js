/* ==========================================================================
   Heart Racing : a sunset kart race on winding, rolling roads.
   A classic pseudo-3D road (fast on every phone) with rival karts,
   heart boxes for boosts, puddles, and three vehicles to unlock.
   ========================================================================== */
(function (global) {
  'use strict';
  var K = global.LoveKit;
  if (!K) return;

  var NAMES = ['Sunday drive', 'Lakeside', 'Over the hills', 'Cherry lane', 'Two laps of love', 'The long bend', 'Night market road',
    'Coast road', 'Racing the sunset', 'The twisty mile', 'Mountain hearts', 'Rain on the road', 'Grand prix', 'Fastest heart', 'The final lap', 'Secret circuit'];
  var CARS = [
    { name: 'Classic kart', color: '#e0284f', top: 1, grip: 1, need: 0 },
    { name: 'Cherry scooter', color: '#ff8a6a', top: 1.04, grip: 1.15, need: 12 },
    { name: 'Midnight convertible', color: '#5b3a8e', top: 1.09, grip: 1.05, need: 24 }
  ];
  var SEG = 200, ROAD = 2000, CAMH = 1000, FOV = 100, DEPTH = 1 / Math.tan((FOV / 2) * Math.PI / 180), DRAW = 140, LANES = 3;
  var MAX = SEG * 60, ACC = MAX / 5, BRK = -MAX, DEC = -MAX / 5, OFF = -MAX / 2, OFFMAX = MAX / 4, CENT = 0.3;

  function ease(a, b, p) { return a + (b - a) * ((-Math.cos(p * Math.PI) / 2) + 0.5); }
  function easeIn(a, b, p) { return a + (b - a) * Math.pow(p, 2); }
  function pct(n, total) { return (n % total) / total; }

  function buildTrack(n, diff, R) {
    var segs = [];
    function lastY() { return segs.length ? segs[segs.length - 1].p2.y : 0; }
    function add(curve, y) {
      var i = segs.length;
      segs.push({ i: i, p1: { y: lastY(), z: i * SEG }, p2: { y: y, z: (i + 1) * SEG }, curve: curve, dark: Math.floor(i / 3) % 2, sprites: [], cars: [] });
    }
    function road(enter, hold, leave, curve, hill) {
      var sy = lastY(), ey = sy + hill * SEG, total = enter + hold + leave, k;
      for (k = 0; k < enter; k++) add(easeIn(0, curve, k / enter), ease(sy, ey, k / total));
      for (k = 0; k < hold; k++) add(curve, ease(sy, ey, (enter + k) / total));
      for (k = 0; k < leave; k++) add(ease(curve, 0, k / leave), ease(sy, ey, (enter + hold + k) / total));
    }
    road(10, 30, 10, 0, 0);
    var parts = 7 + Math.floor(n * 0.8);
    for (var p = 0; p < parts; p++) {
      var curve = (R() < .5 ? -1 : 1) * (1 + R() * (2 + diff * 4)) * (R() < .18 ? 0 : 1);
      var hill = (R() - .5) * (n >= 3 ? 40 + diff * 50 : 10);
      var len = 25 + Math.floor(R() * 40);
      road(Math.floor(len * .3), len, Math.floor(len * .3), curve, hill);
    }
    // bring the road back down to where it started so the lap joins up
    road(20, 20, 20, 0, -lastY() / SEG);
    road(10, 20, 10, 0, 0);
    segs[2].start = true;
    // scenery and pickups
    var len2 = segs.length;
    for (var s = 20; s < len2 - 10; s += 4 + Math.floor(R() * 5)) {
      var side = R() < .5 ? -1 : 1;
      segs[s].sprites.push({ kind: R() < .55 ? 'tree' : R() < .6 ? 'lamp' : 'sign', x: side * (1.3 + R() * 1.4) });
    }
    for (var b = 40; b < len2 - 20; b += 55 + Math.floor(R() * 40)) segs[b].sprites.push({ kind: 'box', x: (Math.floor(R() * 3) - 1) * 0.55, take: true });
    for (var h = 30; h < len2 - 20; h += 18 + Math.floor(R() * 20)) segs[h].sprites.push({ kind: 'heart', x: (R() - .5) * 1.2, take: true });
    if (n >= 6) for (var q = 70; q < len2 - 30; q += 60 + Math.floor(R() * 60)) segs[q].sprites.push({ kind: 'puddle', x: (R() - .5) * 1.1, hazard: true });
    return segs;
  }

  K.register({
    key: 'racing', title: 'Heart Racing', icon: '',
    tagline: 'Race the sunset on winding roads, grab the heart boxes for a boost and cross the line first.',
    theme: { bg: '', accent: '#e0284f' },
    levels: 15,
    levelName: function (n) { return NAMES[n - 1]; },
    intro: function (n) {
      var need = n <= 5 ? 'top three' : n <= 10 ? 'top two' : 'first place';
      var t = 'Hold the arrows to steer. Your kart drives by itself. Finish in the ' + need + ' to win.';
      t += ' Heart boxes give you a boost: tap Boost to use it.';
      if (n === 6) t += ' Watch for puddles, they slow you down.';
      return t + ' New vehicles unlock as you earn stars.';
    },
    create: function (api) {
      var R = api.rng(api.level * 4271 + 5), n = api.level, diff = api.diff;
      var segs = buildTrack(n, diff, R), total = segs.length * SEG;
      var laps = n <= 4 ? 2 : 3, need = n <= 5 ? 3 : n <= 10 ? 2 : 1;
      var store = api.store(), starsNow = K.progress('racing').stars;
      var carIdx = Math.min(store.car || 0, CARS.filter(function (c) { return starsNow >= c.need; }).length - 1);
      var car = CARS[carIdx];
      var pos = 0, x = 0, speed = 0, lap = 1, t = 0, state = 'count', count = 5.5, boost = 0, boosts = 0, hearts = 0, place = 1, done = false, bump = 0, steer = 0;
      var keys = { l: false, r: false };
      var rivals = [];
      var colors = ['#3a7bd5', '#2a9d8f', '#f08a4b', '#6d5bd0', '#8a4f6b'];
      var nr = n <= 3 ? 3 : n <= 9 ? 4 : 5;
      for (var i = 0; i < nr; i++) rivals.push({ z: (i + 1) * SEG * 4, x: [-.5, .5, 0, -.3, .3][i], speed: 0, top: MAX * (0.6 + diff * 0.21 + i * 0.022), color: colors[i], lap: 1 });
      var bg = { sky: 0, hill: 0 };
      var stars = []; for (var k = 0; k < 40; k++) stars.push({ x: R(), y: R() * .3, r: R() + .3 });
      var W = 0, H = 0, res = 1;

      function seg(z) { return segs[Math.floor(z / SEG) % segs.length]; }
      function wrap(z) { while (z >= total) z -= total; while (z < 0) z += total; return z; }
      function project(p, camX, camY, camZ) {
        p.cx = (p.wx || 0) - camX; p.cy = p.y - camY; p.cz = p.z - camZ;
        p.sc = DEPTH / p.cz;
        p.sx = Math.round(W / 2 + p.sc * p.cx * W / 2);
        p.sy = Math.round(H / 2 - p.sc * p.cy * H / 2);
        p.sw = Math.round(p.sc * ROAD * W / 2);
      }
      function hud() { api.hud('Lap ' + Math.min(lap, laps) + ' of ' + laps, ['1st', '2nd', '3rd', '4th', '5th', '6th'][place - 1] + ' place'); }

      function controls() {
        var ar = function (r) { return '<svg viewBox="0 0 24 24" width="24" height="24" style="transform:rotate(' + r + 'deg)"><path d="M15 6l-6 6 6 6" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"/></svg>'; };
        if (state === 'count') {
          var unlocked = CARS.filter(function (c) { return starsNow >= c.need; }).length;
          api.controls.innerHTML = '<div class="dh-row"><div class="dh-col"><p class="sr-kick">Your vehicle</p><div class="hr-cars">' + CARS.map(function (c, i) {
            return '<button type="button" class="hr-car' + (i === carIdx ? ' sel' : '') + (i < unlocked ? '' : ' locked') + '" data-i="' + i + '" style="--c:' + c.color + '"><i></i><span>' + (i < unlocked ? c.name : c.need + ' stars') + '</span></button>';
          }).join('') + '</div></div></div>';
          api.controls.querySelectorAll('.hr-car').forEach(function (b) {
            b.onclick = function () {
              var j = +b.getAttribute('data-i');
              if (j >= unlocked) { api.toast('Earn ' + CARS[j].need + ' stars in Heart Racing to unlock this'); return; }
              carIdx = j; car = CARS[j]; store.car = j; api.save && api.save(); api.sound('swap');
              api.controls.querySelectorAll('.hr-car').forEach(function (x2) { x2.classList.toggle('sel', x2 === b); });
            };
          });
          return;
        }
        api.controls.innerHTML = '<div class="me-pad"><div class="me-lr"><button class="fr-b me-b" data-k="l" type="button" aria-label="Steer left">' + ar(0) + '</button>' +
          '<button class="fr-b me-b" data-k="r" type="button" aria-label="Steer right">' + ar(180) + '</button></div>' +
          '<button class="lk-btn lk-btn--wide lk-btn--red me-jump hr-boost" type="button">Boost</button></div>';
        api.controls.querySelectorAll('.me-b').forEach(function (b) {
          var kk = b.getAttribute('data-k');
          var on = function (e) { e.preventDefault(); keys[kk] = true; b.classList.add('on'); };
          var off = function () { keys[kk] = false; b.classList.remove('on'); };
          b.addEventListener('pointerdown', on); b.addEventListener('pointerup', off); b.addEventListener('pointerleave', off); b.addEventListener('pointercancel', off);
        });
        api.controls.querySelector('.hr-boost').addEventListener('pointerdown', function (e) { e.preventDefault(); useBoost(); });
        boostLabel();
      }
      function boostLabel() { var b = api.controls.querySelector('.hr-boost'); if (b) { b.textContent = boosts ? 'Boost · ' + boosts : 'Boost'; b.disabled = !boosts; b.style.opacity = boosts ? 1 : .45; } }
      function useBoost() { if (!boosts || state !== 'race') return; boosts--; boost = 2.2; api.sound('powerupPickup'); api.toast('Boost'); boostLabel(); }
      function ku(e) { if (e.key === 'ArrowLeft' || e.key === 'a') keys.l = false; if (e.key === 'ArrowRight' || e.key === 'd') keys.r = false; }

      function finish() {
        done = true; state = 'done';
        var st = place === 1 ? 3 : place === 2 ? 2 : 1;
        if (place > need) { api.sound('levelLose'); setTimeout(function () { api.lose('You finished ' + ['1st', '2nd', '3rd', '4th', '5th', '6th'][place - 1] + '. You need the ' + (need === 1 ? 'first place' : 'top ' + (need === 2 ? 'two' : 'three')) + ' here. One more lap of love?'); }, 900); return; }
        api.sound('levelWin');
        setTimeout(function () { api.win(st, { text: 'You crossed the line ' + ['1st', '2nd', '3rd'][place - 1] + ' with ' + hearts + ' heart' + (hearts === 1 ? '' : 's') + ' collected.' }); }, 1200);
      }

      function update(dt) {
        t += dt; bump = Math.max(0, bump - dt);
        if (state === 'count') { count -= dt; if (count <= 0) { state = 'race'; api.sound('unlock'); controls(); } else if (count < 3.05 && Math.ceil(count) !== Math.ceil(count + dt)) api.sound('click'); return; }
        if (state === 'done') { speed = Math.max(0, speed - MAX * dt * .6); pos = wrap(pos + speed * dt); return; }
        var top = MAX * car.top * (boost > 0 ? 1.35 : 1);
        boost = Math.max(0, boost - dt);
        var s = seg(pos + CAMH * .9), dx = dt * 2 * (speed / MAX) * car.grip;
        steer = (keys.l ? -1 : 0) + (keys.r ? 1 : 0);
        x += steer * dx;
        x -= dx * (speed / MAX) * s.curve * CENT;
        speed += (speed < top ? ACC : DEC * 2) * dt;
        if ((x < -1 || x > 1) && speed > OFFMAX) speed += OFF * dt;
        x = Math.max(-2.2, Math.min(2.2, x));
        speed = Math.max(0, Math.min(speed, top));
        var before = pos; pos = wrap(pos + speed * dt);
        if (pos < before) { lap++; if (lap > laps) { finish(); return; } api.toast(lap === laps ? 'Final lap' : 'Lap ' + lap); hud(); }
        // pickups and hazards near the kart
        var ps = seg(pos + CAMH * .9 + SEG);
        ps.sprites.forEach(function (sp) {
          if (sp.gone || Math.abs(sp.x - x) > .32) return;
          if (sp.kind === 'heart') { sp.gone = true; hearts++; api.sound('heart'); }
          else if (sp.kind === 'box') { sp.gone = true; if (boosts < 2) boosts++; api.sound('collect'); api.toast('Boost ready'); boostLabel(); setTimeout(function () { sp.gone = false; }, 8000); }
          else if (sp.kind === 'puddle' && speed > MAX * .4 && !sp.hit) { sp.hit = true; speed *= .6; bump = .4; api.sound('slide'); setTimeout(function () { sp.hit = false; }, 1500); }
        });
        // rivals
        var me = (lap - 1) * total + pos;
        place = 1;
        rivals.forEach(function (rv, ri) {
          var rs = seg(rv.z);
          rv.speed += (rv.top * (1 - Math.abs(rs.curve) * .025) - rv.speed) * dt * .8;
          var bz = rv.z; rv.z = wrap(rv.z + rv.speed * dt); if (rv.z < bz) rv.lap++;
          rv.x += (Math.sin(t * .4 + ri * 2) * .5 - rv.x) * dt * .5;
          var them = (rv.lap - 1) * total + rv.z;
          if (them > me) place++;
          // bumping
          var gap = them - me;
          if (gap > 0 && gap < SEG * 1.1 + CAMH * .9 && gap > CAMH * .7 && Math.abs(rv.x - x) < .35 && speed > rv.speed) { speed = rv.speed * .85; bump = .3; api.sound('hit'); }
        });
        if (Math.floor(t * 4) !== Math.floor((t - dt) * 4)) hud();
        bg.sky = (bg.sky + s.curve * .0006 * speed / MAX) % 1;
      }

      function kart(c, sx, sy, scale, color, ours) {
        var w = 120 * scale, h = 64 * scale;
        c.save(); c.translate(sx, sy);
        c.fillStyle = 'rgba(0,0,0,.25)'; c.beginPath(); c.ellipse(0, 0, w * .62, h * .12, 0, 0, 6.29); c.fill();
        c.fillStyle = '#1e1418'; K.rrect(c, -w * .55, -h * .42, w * .26, h * .42, 6 * scale); c.fill(); K.rrect(c, w * .29, -h * .42, w * .26, h * .42, 6 * scale); c.fill();
        c.fillStyle = color; K.rrect(c, -w * .45, -h * .86, w * .9, h * .62, 14 * scale); c.fill();
        c.fillStyle = K.shade(color, -30); c.fillRect(-w * .45, -h * .38, w * .9, h * .1);
        c.fillStyle = '#fff1e6'; c.fillRect(-w * .38, -h * .56, w * .14, h * .1); c.fillRect(w * .24, -h * .56, w * .14, h * .1);
        if (ours) {
          // the two of us in the seats
          c.fillStyle = '#2a1712'; c.beginPath(); c.arc(-w * .16, -h * 1.05, h * .2, 0, 6.29); c.fill();
          c.fillStyle = '#2a1712'; c.fillRect(-w * .27, -h * 1.05, w * .22, h * .3);
          c.fillStyle = '#1e1512'; c.beginPath(); c.arc(w * .16, -h * 1.05, h * .18, 0, 6.29); c.fill();
          K.heart(c, 0, -h * .62, h * .16, '#fff1e6');
        } else { c.fillStyle = '#2a1712'; c.beginPath(); c.arc(0, -h * 1.02, h * .19, 0, 6.29); c.fill(); }
        c.restore();
      }
      function sprite(c, sp, x, y, scale) {
        if (sp.gone) return;
        var s = scale * W / 2 * 1.4;
        if (s < .02) return;
        if (sp.kind === 'tree') {
          c.fillStyle = '#5a3a2e'; c.fillRect(x - 40 * s, y - 300 * s, 80 * s, 300 * s);
          c.fillStyle = '#2f5d45'; c.beginPath(); c.arc(x, y - 420 * s, 220 * s, 0, 6.29); c.fill();
          c.fillStyle = '#ff9fb5'; c.beginPath(); c.arc(x - 80 * s, y - 470 * s, 30 * s, 0, 6.29); c.arc(x + 90 * s, y - 380 * s, 26 * s, 0, 6.29); c.fill();
        } else if (sp.kind === 'lamp') {
          c.fillStyle = '#3a2a33'; c.fillRect(x - 12 * s, y - 520 * s, 24 * s, 520 * s);
          K.glow(c, x, y - 540 * s, 160 * s, 'rgba(255,214,190,A)', .55); c.fillStyle = '#fff1e6'; c.beginPath(); c.arc(x, y - 540 * s, 34 * s, 0, 6.29); c.fill();
        } else if (sp.kind === 'sign') {
          c.fillStyle = '#3a2a33'; c.fillRect(x - 10 * s, y - 340 * s, 20 * s, 340 * s);
          c.fillStyle = '#fff'; K.rrect(c, x - 150 * s, y - 520 * s, 300 * s, 200 * s, 30 * s); c.fill();
          K.heart(c, x, y - 410 * s, 90 * s, '#e0284f');
        } else if (sp.kind === 'box') {
          c.fillStyle = '#e0284f'; K.rrect(c, x - 110 * s, y - 220 * s, 220 * s, 220 * s, 30 * s); c.fill();
          c.fillStyle = '#ffd0dc'; c.fillRect(x - 15 * s, y - 220 * s, 30 * s, 220 * s); c.fillRect(x - 110 * s, y - 125 * s, 220 * s, 30 * s);
          K.heart(c, x, y - 250 * s + Math.sin(t * 4) * 10 * s, 70 * s, '#fff');
        } else if (sp.kind === 'heart') {
          K.heart(c, x, y - 200 * s + Math.sin(t * 4 + x) * 14 * s, 110 * s, '#ff6f91');
        } else if (sp.kind === 'puddle') {
          c.fillStyle = 'rgba(120,170,200,.75)'; c.beginPath(); c.ellipse(x, y - 10 * s, 260 * s, 50 * s, 0, 0, 6.29); c.fill();
        }
      }

      function draw(c) {
        W = api.w; H = api.h;
        // sky: a sunset
        var g = c.createLinearGradient(0, 0, 0, H * .6);
        g.addColorStop(0, '#2a1440'); g.addColorStop(.5, '#a0225e'); g.addColorStop(1, '#ff8a6a');
        c.fillStyle = g; c.fillRect(0, 0, W, H);
        stars.forEach(function (st) { c.fillStyle = 'rgba(255,255,255,.6)'; c.fillRect(st.x * W, st.y * H, st.r, st.r); });
        var sunX = W * (.5 - bg.sky * 2 % 1 * .2);
        K.glow(c, sunX, H * .5, H * .4, 'rgba(255,200,170,A)', .5);
        c.fillStyle = '#ffe1cf'; c.beginPath(); c.arc(sunX, H * .5, H * .1, 0, 6.29); c.fill();
        // far hills
        c.fillStyle = '#6b2348';
        c.beginPath(); c.moveTo(0, H * .55);
        for (var hx = 0; hx <= W; hx += 10) c.lineTo(hx, H * .5 - Math.sin((hx / W + bg.sky * 3) * 6.28 * 1.5) * H * .05 - Math.sin((hx / W + bg.sky * 5) * 6.28 * 3.2) * H * .02);
        c.lineTo(W, H); c.lineTo(0, H); c.fill();

        var base = seg(pos), bp = pct(pos, SEG), ps = seg(pos + CAMH * .9);
        var pp = pct(pos + CAMH * .9, SEG), playerY = ps.p1.y + (ps.p2.y - ps.p1.y) * pp;
        var maxy = H, xx = 0, dx = -(base.curve * bp);
        var list = [];
        for (var n2 = 0; n2 < DRAW; n2++) {
          var sg = segs[(base.i + n2) % segs.length], looped = sg.i < base.i;
          var camZ = pos - (looped ? total : 0);
          sg.p1.wx = 0; sg.p2.wx = 0;
          project(sg.p1, x * ROAD - xx, playerY + CAMH, camZ);
          project(sg.p2, x * ROAD - xx - dx, playerY + CAMH, camZ);
          xx += dx; dx += sg.curve;
          sg.clip = maxy;
          list.push(sg);
          if (sg.p1.cz <= DEPTH || sg.p2.sy >= sg.p1.sy || sg.p2.sy >= maxy) continue;
          var p1 = sg.p1, p2 = sg.p2;
          c.fillStyle = sg.dark ? '#7fa36a' : '#8bb075'; c.fillRect(0, p2.sy, W, p1.sy - p2.sy);
          poly(c, p1.sx - p1.sw * 1.15, p1.sy, p1.sx + p1.sw * 1.15, p1.sy, p2.sx + p2.sw * 1.15, p2.sy, p2.sx - p2.sw * 1.15, p2.sy, sg.dark ? '#e0284f' : '#fff1f4');
          poly(c, p1.sx - p1.sw, p1.sy, p1.sx + p1.sw, p1.sy, p2.sx + p2.sw, p2.sy, p2.sx - p2.sw, p2.sy, sg.dark ? '#6b6168' : '#736970');
          if (sg.dark) for (var ln = 1; ln < LANES; ln++) {
            var l1 = p1.sw * 2 / LANES * ln - p1.sw, l2 = p2.sw * 2 / LANES * ln - p2.sw, lw1 = p1.sw / 40, lw2 = p2.sw / 40;
            poly(c, p1.sx + l1 - lw1, p1.sy, p1.sx + l1 + lw1, p1.sy, p2.sx + l2 + lw2, p2.sy, p2.sx + l2 - lw2, p2.sy, '#f2e8ea');
          }
          if (sg.start) poly(c, p1.sx - p1.sw, p1.sy, p1.sx + p1.sw, p1.sy, p2.sx + p2.sw, p2.sy, p2.sx - p2.sw, p2.sy, '#fff');
          maxy = p1.sy;
        }
        // sprites and rivals, far to near
        for (var m = list.length - 1; m > 0; m--) {
          var s2 = list[m], sc = s2.p1.sc;
          if (s2.p1.cz <= DEPTH) continue;
          c.save(); c.beginPath(); c.rect(0, 0, W, s2.clip); c.clip();
          s2.sprites.forEach(function (sp) { sprite(c, sp, s2.p1.sx + sc * sp.x * ROAD * W / 2, s2.p1.sy, sc * ROAD / 2000); });
          rivals.forEach(function (rv) {
            if (Math.floor(rv.z / SEG) % segs.length !== s2.i) return;
            var rp = pct(rv.z, SEG), sx = s2.p1.sx + (s2.p2.sx - s2.p1.sx) * rp + sc * rv.x * ROAD * W / 2, sy = s2.p1.sy + (s2.p2.sy - s2.p1.sy) * rp;
            kart(c, sx, sy, sc * W / 2 * 4.2, rv.color, false);
          });
          c.restore();
        }
        // our kart
        var bounce = bump > 0 ? Math.sin(bump * 50) * 3 : Math.sin(t * 20) * (speed / MAX) * 1.2;
        var tilt = steer * .06 * (speed / MAX);
        c.save(); c.translate(W / 2, H - 16 + bounce); c.rotate(tilt);
        kart(c, 0, 0, Math.min(W, 420) / 420 * 1.25, car.color, true);
        if (boost > 0) { c.fillStyle = 'rgba(255,170,120,.8)'; c.beginPath(); c.ellipse(-30, 6, 10, 5 + Math.random() * 6, 0, 0, 6.29); c.ellipse(30, 6, 10, 5 + Math.random() * 6, 0, 0, 6.29); c.fill(); }
        c.restore();
        // speed lines while boosting
        if (boost > 0) { c.strokeStyle = 'rgba(255,255,255,.35)'; c.lineWidth = 2; for (var b2 = 0; b2 < 10; b2++) { var a = b2 / 10 * 6.28 + t; c.beginPath(); c.moveTo(W / 2 + Math.cos(a) * W * .3, H * .55 + Math.sin(a) * H * .25); c.lineTo(W / 2 + Math.cos(a) * W * .55, H * .55 + Math.sin(a) * H * .45); c.stroke(); } }
        // countdown
        if (state === 'count') {
          var num = Math.ceil(count);
          c.fillStyle = 'rgba(42,15,28,.35)'; c.fillRect(0, 0, W, H);
          c.fillStyle = '#fff'; c.font = '800 ' + Math.round(H * .18) + 'px "Bricolage Grotesque",sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle';
          if (count > 3) { c.font = '800 ' + Math.round(Math.min(H * .06, W * .065)) + 'px "Bricolage Grotesque",sans-serif'; c.fillText('Choose your ride below', W / 2, H * .4); }
          else c.fillText(num > 0 ? num : 'Go', W / 2, H * .4);
        }
      }
      function poly(c, x1, y1, x2, y2, x3, y3, x4, y4, col) { c.fillStyle = col; c.beginPath(); c.moveTo(x1, y1); c.lineTo(x2, y2); c.lineTo(x3, y3); c.lineTo(x4, y4); c.closePath(); c.fill(); }

      return {
        _dbg: function () { return { x: x, keys: keys, curve: seg(pos + CAMH * .9).curve, lap: lap, place: place, speed: speed / MAX }; },
        start: function () { controls(); hud(); addEventListener('keyup', ku); },
        stop: function () { removeEventListener('keyup', ku); },
        key: function (type, e) {
          if (e.key === 'ArrowLeft' || e.key === 'a') keys.l = true;
          if (e.key === 'ArrowRight' || e.key === 'd') keys.r = true;
          if (e.key === ' ') { e.preventDefault(); useBoost(); }
        },
        update: update,
        draw: draw
      };
    }
  });
})(window);
