/* ==========================================================================
   The Love Hunt - each level is a real place (photo). A riddle points at
   something in the picture; find it and the next clue appears, until the
   treasure at the end. Later levels: more clues, smaller targets, a clock.
   Spots are fractions of the photo (x, y), photos are 900x1200.
   ========================================================================== */
(function (global) {
  'use strict';
  var K = global.LoveKit;
  if (!K) return;

  var PLACES = [
    { img: 'bicycle', name: 'The Flower Bicycle', spots: [
      { x: .45, y: .66, r: 1.3, n: 'the basket', q: 'Woven by hand and carrying a whole garden. Start where the flowers ride.' },
      { x: .60, y: .45, r: 1, n: 'the sunflower', q: 'One bloom always turns toward the light. Find the little sun among the petals.' },
      { x: .25, y: .86, r: 1.2, n: 'the front wheel', q: 'It goes round and round, like my thoughts of you. Look low.' },
      { x: .70, y: .53, r: .9, n: 'the pink flower', q: 'The softest pink in the whole bouquet, on the right-hand side.' }
    ] },
    { img: 'cafe', name: 'Our Corner Café', spots: [
      { x: .56, y: .24, r: 1, n: 'a hanging bulb', q: 'Warm little moons hang from the ceiling. Tap one of them.' },
      { x: .38, y: .33, r: 1, n: 'the chalkboard', q: 'Today’s specials are written in chalk. Find the board.' },
      { x: .63, y: .84, r: .9, n: 'the cup on the table', q: 'Someone left a cup on the long wooden table. Was it you?' },
      { x: .45, y: .66, r: .9, n: 'the coffee machines', q: 'Where the morning gets made, behind the counter.' }
    ] },
    { img: 'harbor', name: 'The Quiet Harbour', spots: [
      { x: .38, y: .66, r: 1.2, n: 'the white boat', q: 'The boat closest to us, resting on still water.' },
      { x: .15, y: .53, r: 1.1, n: 'the island', q: 'A green island on the left keeps the harbour safe.' },
      { x: .92, y: .58, r: .9, n: 'the far boat', q: 'One boat waits all alone at the very right edge.' },
      { x: .6, y: .2, r: 1.3, n: 'the clouds', q: 'Look up. Soft and drifting, like a Sunday with you.' }
    ] },
    { img: 'fountain', name: 'The Rose Garden', spots: [
      { x: .55, y: .16, r: 1, n: 'the top of the fountain', q: 'The water starts at the very top. Climb up there.' },
      { x: .15, y: .85, r: 1.1, n: 'the white roses', q: 'White roses in the corner, for a promise kept.' },
      { x: .55, y: .5, r: 1.2, n: 'the wide basin', q: 'The widest bowl, where the water rests before it falls.' },
      { x: .6, y: .88, r: 1, n: 'the pool', q: 'At the bottom, the water finally gets to be still.' },
      { x: .85, y: .65, r: 1, n: 'the hedge', q: 'A neat green wall on the right, trimmed with care.' }
    ] },
    { img: 'bakery', name: 'The Morning Bakery', spots: [
      { x: .77, y: .09, r: .9, n: 'the copper lamp', q: 'A copper hat glowing over the bread. Look up and right.' },
      { x: .3, y: .22, r: 1.1, n: 'the top-shelf loaves', q: 'The highest loaves, wrapped and waiting to be taken home.' },
      { x: .82, y: .38, r: .8, n: 'the glass jar', q: 'Something sweet is kept under glass on the right.' },
      { x: .2, y: .88, r: 1.1, n: 'the pastries', q: 'Sugared and spiralled on the counter. Choose one for me.' },
      { x: .4, y: .44, r: .8, n: 'a price card', q: 'Small white cards tell you what each loaf costs.' }
    ] },
    { img: 'beach', name: 'The Beach Hut', spots: [
      { x: .7, y: .42, r: 1, n: 'the horizon', q: 'Where the sea meets the sky in one thin line.' },
      { x: .15, y: .3, r: 1.1, n: 'the hut', q: 'A little white hut keeping our towels dry.' },
      { x: .35, y: .78, r: 1.1, n: 'the dune grass', q: 'Long grass dancing in the wind, close to you.' },
      { x: .7, y: .65, r: 1, n: 'the footprints', q: 'Someone walked here before us. Find their steps in the sand.' },
      { x: .7, y: .1, r: 1.2, n: 'the sky', q: 'Pale and endless at the top. Look up.' }
    ] },
    { img: 'flowers', name: 'The Flower Market', spots: [
      { x: .25, y: .55, r: .9, n: 'the wicker basket', q: 'A basket that someone filled for a person they love.' },
      { x: .42, y: .92, r: .9, n: 'the wooden wheel', q: 'An old cart wheel rests near the ground. Find the one in front.' },
      { x: .55, y: .15, r: 1.2, n: 'the great tree', q: 'Shade for everyone. The oldest one here.' },
      { x: .33, y: .62, r: .8, n: 'the orange pot', q: 'A warm orange pot among all the green.' },
      { x: .88, y: .8, r: .8, n: 'the second wheel', q: 'Its twin leans on the right. Wheels come in pairs, like us.' }
    ] },
    { img: 'swing', name: 'The Reading Room', spots: [
      { x: .83, y: .5, r: .7, n: 'the little painting', q: 'A small framed picture on the bare wall.' },
      { x: .7, y: .75, r: .9, n: 'the blue chairs', q: 'Blue folding chairs, ready for two.' },
      { x: .5, y: .1, r: 1, n: 'the top shelf', q: 'The highest shelf. Only tall readers reach it.' },
      { x: .05, y: .5, r: .8, n: 'the window', q: 'Light comes in from the left. Find where.' },
      { x: .35, y: .8, r: .9, n: 'the armchair', q: 'A soft seat by the window, the best one for reading together.' }
    ] },
    { img: 'train', name: 'Platform Thirteen', spots: [
      { x: .73, y: .25, r: .7, n: 'the platform number', q: 'Lucky for some. A number hangs from the roof.' },
      { x: .87, y: .39, r: .7, n: 'the waiting traveller', q: 'Someone far down the platform is waiting for someone.' },
      { x: .68, y: .75, r: .8, n: 'the yellow line', q: 'Stay behind it. A bright stripe along the edge.' },
      { x: .25, y: .45, r: 1, n: 'a train window', q: 'Look through the glass on the train.' },
      { x: .72, y: .95, r: .8, n: 'the floor marking', q: 'Big letters painted on the ground, near your feet.' }
    ] },
    { img: 'library', name: 'The Old Library', spots: [
      { x: .6, y: .6, r: .7, n: 'the ladder', q: 'It helps you reach the stories too high to touch.' },
      { x: .03, y: .53, r: .6, n: 'the glowing globe lamp', q: 'A round light glows on the far left wall.' },
      { x: .47, y: .78, r: .8, n: 'the reading table', q: 'A small table where someone left their book open.' },
      { x: .5, y: .95, r: .9, n: 'the chequered floor', q: 'Black and white, like a chessboard under your feet.' },
      { x: .1, y: .82, r: .9, n: 'the potted palm', q: 'Something green grows in the corner of all this paper.' },
      { x: .9, y: .85, r: .7, n: 'the coat stand', q: 'Where you hang your coat before you lose track of time.' }
    ] },
    { img: 'picnic', name: 'Picnic in the Park', spots: [
      { x: .73, y: .83, r: .8, n: 'the bicycle', q: 'Somebody cycled here with a basket. Find their ride.' },
      { x: .33, y: .85, r: .9, n: 'the picnic blanket', q: 'Friends sharing a blanket in the sun.' },
      { x: .17, y: .67, r: .6, n: 'the stone monument', q: 'A small stone marker stands on the left, older than all of us.' },
      { x: .42, y: .55, r: .8, n: 'the leaning trunk', q: 'One trunk leans in the middle, like it is listening.' },
      { x: .92, y: .75, r: .7, n: 'the people on the right', q: 'More friends sit at the far right edge.' }
    ] },
    { img: 'vineyard', name: 'Golden Vineyard', spots: [
      { x: .47, y: .2, r: .8, n: 'the setting sun', q: 'The brightest thing here. Do not stare too long.' },
      { x: .75, y: .29, r: .8, n: 'the hill', q: 'A soft hill on the horizon, catching the last light.' },
      { x: .5, y: .8, r: .8, n: 'the wooden post', q: 'An old post holds the vines up, like you hold me up.' },
      { x: .83, y: .45, r: .8, n: 'the vine leaves', q: 'Leaves glowing gold-green on the right.' },
      { x: .12, y: .6, r: .8, n: 'the far rows', q: 'The rows of vines stretch away on the left.' }
    ] },
    { img: 'greenhouse', name: 'The Glasshouse', spots: [
      { x: .53, y: .55, r: .7, n: 'the glass doors', q: 'The way in and the way out, both made of glass.' },
      { x: .2, y: .35, r: .8, n: 'the palm', q: 'Fronds like fans on the left side.' },
      { x: .85, y: .4, r: .8, n: 'the giant leaf', q: 'One leaf bigger than all the others, on the right.' },
      { x: .3, y: .65, r: .7, n: 'the planter', q: 'A raised planter box beside the path.' },
      { x: .5, y: .88, r: .8, n: 'the brick path', q: 'Old bricks under your feet lead you inside.' }
    ] },
    { img: 'market', name: 'The Winter Market', spots: [
      { x: .15, y: .07, r: .6, n: 'the ornament', q: 'A shiny bauble hangs high in the top-left corner.' },
      { x: .37, y: .46, r: .55, n: 'the gingerbread heart', q: 'A heart you can eat hangs at one of the stalls.' },
      { x: .33, y: .85, r: .7, n: 'the grey hoodie', q: 'Someone in a grey hoodie stops to look. Find them.' },
      { x: .5, y: .3, r: .7, n: 'the stall roof', q: 'A wooden roof glowing with little lights.' },
      { x: .9, y: .55, r: .6, n: 'the light strand', q: 'A string of lights runs down the right edge.' }
    ] },
    { img: 'dinner', name: 'Candlelit Dinner', spots: [
      { x: .42, y: .1, r: .55, n: 'the tallest candle', q: 'The tallest flame on the table. Light it for us.' },
      { x: .81, y: .8, r: .6, n: 'the grapefruit', q: 'Half a pink sun, sliced and resting on the table.' },
      { x: .73, y: .45, r: .6, n: 'the flowers', q: 'Dried orange flowers in a cut-glass vase.' },
      { x: .1, y: .82, r: .55, n: 'the orange drink', q: 'A glass of something orange, nearest the left edge.' },
      { x: .15, y: .15, r: .6, n: 'the picture frame', q: 'A dark frame on the wall, watching dinner happen.' }
    ] },
    { img: 'lights', name: 'A Sky of Lights', spots: [
      { x: .78, y: .12, r: .55, n: 'the biggest bulb', q: 'The brightest bulb, hanging highest on the right.' },
      { x: .58, y: .43, r: .5, n: 'the middle bulb', q: 'Another bulb glows in the middle of the dark.' },
      { x: .35, y: .6, r: .5, n: 'the lamp post', q: 'A tall straight post holds this whole sky up.' },
      { x: .52, y: .95, r: .45, n: 'the lowest bulb', q: 'The smallest bulb, almost at the ground.' },
      { x: .15, y: .3, r: .6, n: 'the starry lights', q: 'Thousands of tiny lights on the left, like the night we met.' }
    ] }
  ];

  function clueCount(n) { return n <= 3 ? 2 : n <= 6 ? 3 : n <= 9 ? 3 : n <= 12 ? 4 : 5; }
  function timeLimit(n) { return n <= 9 ? 0 : n <= 12 ? 120 : n <= 15 ? 95 : 85; }

  var cache = {};
  function photo(name) {
    if (!cache[name]) { var im = new Image(); im.decoding = 'async'; im.src = 'assets/images/hunt/' + name + '.jpg'; cache[name] = im; }
    return cache[name];
  }

  K.register({
    key: 'lovehunt', title: 'The Love Hunt', icon: '',
    tagline: 'Follow the riddles through beautiful places to the treasure at the end.',
    theme: { bg: '', accent: '#e0284f' },
    levels: 15,
    levelName: function (n) { return PLACES[n - 1].name; },
    intro: function (n) {
      var t = 'Read the riddle, then tap the thing it describes in the photo. Find ' + clueCount(n) + ' clues to reach the treasure.';
      if (n === 4) t += ' The targets are getting smaller now.';
      if (timeLimit(n)) t += ' You have ' + timeLimit(n) + ' seconds.';
      return t + ' A hint costs a star.';
    },
    create: function (api) {
      var P = PLACES[api.level - 1];
      var r = api.rng(api.level * 977);
      var spots = P.spots.slice();
      // easy levels use the most obvious spots in order; later ones shuffle
      if (api.level > 3) spots.sort(function () { return r() - 0.5; });
      spots = spots.slice(0, clueCount(api.level));
      var idx = 0, misses = 0, hints = 0, found = [], ripples = [], hearts = [];
      var radiusK = 0.24 - api.diff * 0.07; // fraction of the shorter photo side
      var limit = timeLimit(api.level), left = limit, done = false, img = photo(P.img);
      var box = { x: 0, y: 0, w: 1, h: 1 };
      var card, cardTxt, cardKick, hintBtn;

      function buildCard() {
        api.controls.innerHTML =
          '<div class="hunt-card"><p class="hunt-kick"></p><p class="hunt-q"></p>' +
          '<div class="hunt-row"><button class="lk-btn lk-btn--wide hunt-hint" type="button">Hint</button></div></div>';
        card = api.controls.querySelector('.hunt-card');
        cardTxt = card.querySelector('.hunt-q');
        cardKick = card.querySelector('.hunt-kick');
        hintBtn = card.querySelector('.hunt-hint');
        hintBtn.onclick = function () {
          if (done || hintBtn.disabled) return;
          hints++;
          hintBtn.disabled = true;
          hintBtn.textContent = 'Look for ' + spots[idx].n;
          ripples.push({ s: spots[idx], t: 0, hint: true });
          api.sound('heart');
        };
        showClue();
      }
      function showClue() {
        if (!card) return;
        cardKick.textContent = 'Clue ' + (idx + 1) + ' of ' + spots.length;
        cardTxt.textContent = spots[idx].q;
        hintBtn.disabled = false;
        hintBtn.textContent = 'Hint';
        card.classList.remove('hunt-new'); void card.offsetWidth; card.classList.add('hunt-new');
      }
      function hud() {
        api.hud('Found ' + found.length + ' / ' + spots.length, limit ? Math.ceil(left) + 's' : (misses ? misses + ' missed' : ''));
      }
      function layout() {
        var w = api.w, h = api.h, iw = 900, ih = 1200;
        var s = Math.min(w / iw, h / ih);
        box.w = iw * s; box.h = ih * s; box.x = (w - box.w) / 2; box.y = (h - box.h) / 2;
      }
      function toScreen(sp) { return [box.x + sp.x * box.w, box.y + sp.y * box.h]; }

      function tap(x, y) {
        if (done) return;
        var sp = spots[idx], p = toScreen(sp);
        var rad = Math.max(44, Math.min(box.w, box.h) * radiusK * Math.max(.6, sp.r));
        var d = Math.hypot(x - p[0], y - p[1]);
        if (d > rad && d <= rad * 1.8) { api.toast('So close. Look right around there'); ripples.push({ x: x, y: y, t: 0, miss: true }); api.sound('heart'); return; }
        if (d <= rad) {
          found.push(sp);
          ripples.push({ s: sp, t: 0, ok: true });
          for (var i = 0; i < 14; i++) hearts.push({ x: p[0], y: p[1], vx: (Math.random() - .5) * 160, vy: -60 - Math.random() * 140, l: 1.2 });
          api.sound('collect');
          api.toast('You found ' + sp.n);
          idx++;
          hud();
          if (idx >= spots.length) {
            done = true;
            cardKick.textContent = 'Treasure found';
            cardTxt.textContent = 'Every clue led back to the same place: you.';
            hintBtn.style.display = 'none';
            var cost = misses + hints * 2;
            var stars = cost <= 1 ? 3 : cost <= 4 ? 2 : 1;
            setTimeout(function () { api.win(stars, { text: found.length + ' clues found' + (misses ? ', ' + misses + ' missed taps' : '') + (hints ? ', ' + hints + ' hint' + (hints > 1 ? 's' : '') : '') + '.' }); }, 1300);
          } else setTimeout(showClue, 500);
        } else {
          misses++;
          ripples.push({ x: x, y: y, t: 0, miss: true });
          api.sound('invalid');
          hud();
        }
      }

      return {
        start: function () { layout(); buildCard(); hud(); },
        resize: layout,
        pointer: function (type, x, y) { if (type === 'down') tap(x, y); },
        update: function (dt) {
          if (limit && !done) {
            left -= dt;
            if (Math.ceil(left) !== Math.ceil(left + dt)) hud();
            if (left <= 0) { done = true; api.lose('The clock ran out before the treasure. The places will wait for you.'); }
          }
          ripples.forEach(function (rp) { rp.t += dt; });
          ripples = ripples.filter(function (rp) { return rp.t < (rp.ok ? 99 : rp.hint ? 2.4 : 0.6); });
          hearts.forEach(function (hh) { hh.x += hh.vx * dt; hh.y += hh.vy * dt; hh.vy += 200 * dt; hh.l -= dt; });
          hearts = hearts.filter(function (hh) { return hh.l > 0; });
        },
        draw: function (c) {
          var w = api.w, h = api.h;
          c.fillStyle = '#2a0f1c'; c.fillRect(0, 0, w, h);
          if (img.complete && img.naturalWidth) {
            // soft blurred fill behind, the full photo on top so nothing is cropped
            c.save(); c.filter = 'blur(18px) brightness(.7)';
            var s = Math.max(w / 900, h / 1200);
            c.drawImage(img, (w - 900 * s) / 2, (h - 1200 * s) / 2, 900 * s, 1200 * s);
            c.restore();
            c.drawImage(img, box.x, box.y, box.w, box.h);
          }
          var base = Math.min(box.w, box.h) * radiusK;
          ripples.forEach(function (rp) {
            if (rp.miss) {
              c.strokeStyle = 'rgba(255,255,255,' + (1 - rp.t / 0.6) + ')'; c.lineWidth = 2;
              c.beginPath(); c.arc(rp.x, rp.y, 10 + rp.t * 30, 0, 6.29); c.stroke();
              return;
            }
            var p = toScreen(rp.s), rad = Math.max(44, base * Math.max(.6, rp.s.r));
            if (rp.hint) {
              var a = Math.max(0, 1 - rp.t / 2.4);
              c.strokeStyle = 'rgba(255,111,145,' + a + ')'; c.lineWidth = 3;
              c.beginPath(); c.arc(p[0], p[1], rad * (2.2 - Math.min(1, rp.t) * 1.2), 0, 6.29); c.stroke();
              return;
            }
            var k = Math.min(1, rp.t * 3);
            c.lineWidth = 3; c.strokeStyle = '#fff';
            c.beginPath(); c.arc(p[0], p[1], rad * (0.6 + 0.4 * k), 0, 6.29); c.stroke();
            c.lineWidth = 2; c.strokeStyle = '#ff6f91';
            c.beginPath(); c.arc(p[0], p[1], rad * (0.6 + 0.4 * k) + 4, 0, 6.29); c.stroke();
            K.heart(c, p[0], p[1] + 2, 9 * k, '#e0284f');
          });
          hearts.forEach(function (hh) { K.heart(c, hh.x, hh.y, 7, 'rgba(255,111,145,' + Math.min(1, hh.l) + ')'); });
        }
      };
    }
  });
})(window);
