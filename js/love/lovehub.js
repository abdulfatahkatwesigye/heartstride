/* ==========================================================================
   Nadia - The Love Edition : home screen, games hub, Keepsakes
   Calm by design: one picture, one title, one button, a few quiet links.
   The original screens and ids stay so the rest of the game keeps working.
   ========================================================================== */
(function (global) {
  'use strict';

  var UPGRADED = ['keepTheFlame', 'escapeMaze'];
  var ART = { keepTheFlame: 'flame', escapeMaze: 'maze' };
  var TONES = { distance: '#2b2438', lovehunt: '#1d3134', forest: '#17271f', midnight: '#141833', secretroom: '#2b1d1f', racing: '#2a2236', dreamhome: '#21302a', match: '#24223a', run: '#1f2a33', flame: '#211c26', maze: '#1a2a25' };

  function el(tag, cls, html) { var e = document.createElement(tag); if (cls) e.className = cls; if (html != null) e.innerHTML = html; return e; }
  function esc(s) { return String(s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
  function plain(s) { var d = document.createElement('div'); d.innerHTML = s; return d.textContent; }

  // ---------------- home ----------------
  function buildHome() {
    var home = document.getElementById('screen-home');
    if (!home) return;
    home.classList.add('lh-home');
    var words = ['Nadia', 'Patience', 'Laughter', 'Home', 'Courage', 'Kindness', 'Us', 'Sunday mornings', 'Your smile', 'Always'];
    var strip = words.concat(words).map(function (w) { return '<span>' + w + '</span><i></i>'; }).join('');
    home.innerHTML =
      '<div class="lh-scroll">' +
        '<div class="lh-top"><span class="lh-mark">Heartstride</span><span class="lh-ed">The Love Edition</span></div>' +
        '<section class="lh-hero">' +
          '<div class="lh-hero-copy">' +
            '<p class="lh-eyebrow">Games made with love</p>' +
            '<h1 class="lh-h1">Made for <em>Nadia.</em></h1>' +
            '<p class="lh-lede" id="homeMessage"></p>' +
            '<div class="lh-btns"><button class="lh-btn lh-btn--red" data-nav="minigames-select" type="button">Play</button>' +
            '<button class="lh-btn lh-btn--ghost" data-nav="keepsakes" type="button">Keepsakes</button></div>' +
          '</div>' +
          '<div class="lh-plate-wrap"><div class="lh-arch"><img src="assets/images/photos/us.jpg" alt="Us" decoding="async"></div></div>' +
        '</section>' +
        '<div class="lh-ticker" aria-hidden="true"><div class="lh-ticker-run">' + strip + '</div></div>' +
        '<nav class="lh-links">' +
          '<button data-nav="memories" type="button">Memories</button>' +
          '<button data-nav="map" type="button">Journey</button>' +
          '<button data-nav="wardrobe" type="button">Wardrobe</button>' +
          '<button data-nav="rewards" type="button">Rewards</button>' +
          '<button data-nav="settings" type="button">Settings</button>' +
        '</nav>' +
      '</div>' +
      // kept for main.js renderHome(), not shown
      '<div hidden><div id="homeStage"></div><span id="homeLovePoints"></span><span id="homeStars"></span><div id="homeSparkles"></div></div>';
  }

  // ---------------- hub ----------------
  function post(opts) {
    var b = el('button', 'lh-post');
    b.type = 'button';
    if (opts.nav) b.setAttribute('data-nav', opts.nav);
    b.innerHTML =
      '<span class="lh-post-art">' + '<img src="assets/images/photos/' + opts.art + '.jpg" alt="" loading="lazy" decoding="async">' + '</span>' +
      '<span class="lh-post-text">' +
        '<span class="lh-post-top"><span class="lh-post-title">' + esc(opts.title) + '</span>' +
        (opts.meta ? '<span class="lh-post-meta">' + opts.meta + '</span>' : '') + '</span>' +
        '<span class="lh-post-desc">' + esc(opts.desc) + '</span>' +
        (opts.progress != null ? '<span class="lh-post-prog"><i style="width:' + Math.round(opts.progress * 100) + '%"></i></span>' : '') +
      '</span>';
    b.style.setProperty('--tone', TONES[opts.art] || '#1f1d2d');
    if (opts.onClick) b.onclick = opts.onClick;
    return b;
  }

  function renderHub(container) {
    if (!container) return;
    container.innerHTML = '';
    container.className = 'mg-hub-grid lh-grid';
    var K = global.LoveKit;

    container.appendChild(el('h3', 'lh-h', 'New <em>worlds</em>'));
    K.keys().forEach(function (k) {
      var d = K.get(k), p = K.progress(k);
      container.appendChild(post({
        art: k, title: d.title, desc: d.tagline,
        meta: p.stars ? p.stars + ' of ' + p.max + ' stars' : 'Not started',
        progress: p.stars ? p.stars / p.max : null,
        onClick: function () { if (global.AudioSys) global.AudioSys.play('click'); K.openMap(k); }
      }));
    });

    container.appendChild(el('h3', 'lh-h', 'Old <em>favourites</em>'));
    container.appendChild(post({ art: 'match', title: 'Love Match', desc: 'Thirty levels across seven chapters.', nav: 'match3-select' }));
    container.appendChild(post({ art: 'run', title: 'Together Run', desc: 'Seven roads, side by side.', nav: 'runner-select' }));
    var G = global.Minigames.GAMES;
    G.filter(function (g) { return UPGRADED.indexOf(g.key) >= 0; }).forEach(function (g) {
      container.appendChild(post({ art: ART[g.key], title: g.title, desc: g.desc, nav: g.nav }));
    });

    container.appendChild(el('h3', 'lh-h', 'Little <em>sweet</em> games'));
    var list = el('div', 'lh-list');
    G.filter(function (g) { return UPGRADED.indexOf(g.key) < 0; }).forEach(function (g) {
      var b = el('button', 'lh-row');
      b.type = 'button';
      b.setAttribute('data-nav', g.nav);
      b.innerHTML = '<span class="lh-row-title">' + esc(g.title) + '</span><span class="lh-row-desc">' + esc(g.desc) + '</span>';
      list.appendChild(b);
    });
    container.appendChild(list);
  }

  function buildKeepsakes() {
    var s = el('section', 'screen ks-screen');
    s.id = 'screen-keepsakes';
    s.innerHTML =
      '<div class="subscreen-header">' +
        '<button class="btn-back" data-nav="home" type="button">&#8592;</button>' +
        '<h2>Keepsakes</h2><span class="header-spacer"></span>' +
      '</div>' +
      '<div class="ks-faces" aria-hidden="true">' + ['her1.jpg', 'her2.webp', 'her3.webp', 'her4.jpg'].map(function (f) { return '<span><img src="assets/images/her/' + f + '" alt="" loading="lazy" class="p-' + f.split('.')[0] + '"></span>'; }).join('') + '</div>' +
      '<div class="ks-list"></div>';
    (document.getElementById('app') || document.body).appendChild(s);
    global.HSRouter.register('keepsakes', s, function () { global.NadiaLove.renderKeepsakes(s.querySelector('.ks-list')); });
  }

  function init() {
    if (global.Minigames) global.Minigames.renderHub = renderHub;
    buildHome();
    buildKeepsakes();
    var hub = document.getElementById('screen-minigames-select');
    if (hub) {
      hub.classList.add('lh-hub');
      var intro = hub.querySelector('.mg-hub-intro');
      if (intro) intro.remove();
      var h = hub.querySelector('h2');
      if (h) h.innerHTML = 'All <em>games</em>';
    }
    // the very first open of the Love Edition starts with the opening letter
    function welcome(delay) {
      var st = global.NadiaLove.state();
      if (st.welcomed) return;
      st.welcomed = true; global.Storage.save();
      setTimeout(function () { global.NadiaLove.letter('H1'); }, delay);
    }
    global.HSBus.on('nav', function (n) { if (n === 'home') welcome(1500); });
    setTimeout(function () { if (document.querySelector('#screen-home.active')) welcome(400); }, 2400);
  }

  global.LoveHub = { init: init, renderHub: renderHub };
})(window);
