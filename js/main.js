/* ==========================================================================
   Heartstride - main.js
   App shell: boot sequence, screen router, cinematic intro, home screen,
   world map, and the wardrobe / story / settings screens. This file wires
   every other module together but keeps no game logic of its own.
   ========================================================================== */

(function (global) {
  'use strict';

  function $(id) { return document.getElementById(id); }

  var screenMap = {}; // friendly name -> element
  var currentScreen = null;

  var CINE_LINES = [
    "Nadia... ❤",
    "Before we start running, I want you to know what this game means to me.",
    "This run is a little picture of what life with me could be.",
    "There will be beautiful moments. There will be moments that make us laugh, moments that scare us, and moments where we wonder what comes next.",
    "And just like this road, life will come with obstacles.",
    "Some things we'll have to jump over. Some things we'll have to go under.",
    "Some things we'll simply have to dodge. And some things might knock us down.",
    "But I don't want us to stop running. I want us to keep moving forward, together.",
    "Sometimes I'll lead you. Sometimes you'll lead me.",
    "Sometimes one of us will have to hold the other a little tighter.",
    "And when the road gets difficult, I don't want either of us running alone.",
    "The goal isn't to have a perfect run. It's to make it to the end together. ❤",
    "So, Nadia…"
  ];

  var STORY_BEATS = [
    { tier: 1, title: 'Where This Started', text: 'A small idea. A game built from scratch, just to see you smile at something made only for you.' },
    { tier: 1, title: 'The First Road', text: 'Every road starts somewhere quiet. This one starts with the two of us, and a choice about who holds on first.' },
    { tier: 2, title: 'Learning Each Other’s Pace', text: 'Some levels come easy. Some take a few tries. That part felt true to us too.' },
    { tier: 3, title: 'The Harder Stretches', text: 'Not every run goes smoothly. We stumble sometimes. What matters is we keep going.' },
    { tier: 4, title: 'What I Hope You Feel Here', text: 'Not that everything is perfect. Just that someone is still choosing to run next to you.' },
    { tier: 5, title: 'The Road Ahead', text: 'This game ends eventually. I hope the real version of this doesn’t.' }
  ];

  var cineIndex = -1;
  var cineChoiceShown = false;

  // ------------------------------------------------------------------
  // Boot
  // ------------------------------------------------------------------
  function boot() {
    Storage.init();
    cacheScreens();
    bindGlobalNav();
    bindAudioUnlock();
    Match3.init();
    Runner.init();
    HeartDodge.init();
    KeepTheFlame.init();
    EscapeMaze.init();
    FindHearts.init();
    LuckyCard.init();
    DefuseBomb.init();
    StartAgain.init();
    DontBreak.init();
    if (global.NadiaLove) NadiaLove.init();
    if (global.LoveKit) LoveKit.init();
    if (global.LoveHub) LoveHub.init();

    HSBus.on('nav', function (name) { go(name); });
    HSBus.on('memory:unlocked', function (m) {
      if (!m) return;
      setTimeout(function () {
        Animations.celebrate('📸 New Memory Unlocked', m.title + ' - open Our Memories to read it', { sound: 'unlock', duration: 2800 });
      }, 500);
    });
    HSBus.on('match3:levelComplete', function () { Rewards.checkAll(); });
    HSBus.on('progress:changed', function () { Rewards.checkAll(); });

    runLoadingSequence();
  }

  function cacheScreens() {
    ['loading', 'cinematic', 'home', 'map', 'match3-select', 'match3', 'runner-select', 'runner', 'story', 'memories', 'wardrobe', 'rewards', 'settings',
      'minigames-select', 'heart-dodge', 'keep-the-flame', 'escape-maze', 'find-hearts', 'lucky-card', 'defuse-bomb', 'start-again', 'dont-break', 'sweet-games-complete']
      .forEach(function (name) { screenMap[name] = $('screen-' + name); });
    // The loading screen starts 'active' directly in the HTML markup, so the
    // router needs to know that's the current screen before the first real
    // transition, otherwise it never gets cleaned up (it would stay
    // display:flex underneath every other screen for the rest of the session).
    currentScreen = screenMap['loading'];
  }

  function bindAudioUnlock() {
    var unlock = function () { AudioSys.unlock(); document.removeEventListener('pointerdown', unlock); document.removeEventListener('touchstart', unlock); };
    document.addEventListener('pointerdown', unlock, { once: true });
    document.addEventListener('touchstart', unlock, { once: true });
  }

  function bindGlobalNav() {
    document.addEventListener('click', function (e) {
      var t = e.target.closest ? e.target.closest('[data-nav]') : null;
      if (t) {
        AudioSys.play('click');
        go(t.getAttribute('data-nav'));
      }
    });
  }

  function runLoadingSequence() {
    var fill = $('loadingBarFill');
    var hints = ['Warming up the road ahead…', 'Placing the first pieces on the board…', 'Tying our shoelaces…', 'Almost there…'];
    var hintEl = $('loadingHint');
    var pct = 0;
    var hi = 0;
    var timer = setInterval(function () {
      pct += 8 + Math.random() * 14;
      if (pct >= 100) pct = 100;
      fill.style.width = pct + '%';
      if (pct > (hi + 1) * 24 && hi < hints.length - 1) { hi++; hintEl.textContent = hints[hi]; }
      if (pct >= 100) {
        clearInterval(timer);
        setTimeout(afterLoad, 260);
      }
    }, 140);
  }

  function afterLoad() {
    Storage.state.stats.sessionsStarted++;
    Storage.save();
    if (!Storage.state.cinematicSeen) {
      startCinematic();
    } else {
      go('home');
    }
  }

  // ------------------------------------------------------------------
  // Router
  // ------------------------------------------------------------------
  // Screens added later by other modules (Love Edition games) register here.
  var extraScreens = {};
  global.HSRouter = {
    register: function (name, el, onShow, onHide) {
      screenMap[name] = el;
      extraScreens[name] = { el: el, onShow: onShow, onHide: onHide };
    }
  };

  function go(name) {
    var el = screenMap[name];
    if (!el) return;
    if (currentScreen && currentScreen !== el) {
      currentScreen.classList.remove('active', 'entering');
      Object.keys(extraScreens).forEach(function (k) {
        if (extraScreens[k].el === currentScreen && extraScreens[k].onHide) extraScreens[k].onHide();
      });
    }
    el.classList.add('active');
    el.classList.remove('entering');
    void el.offsetWidth;
    el.classList.add('entering');
    currentScreen = el;
    onScreenShow(name);
  }

  function onScreenShow(name) {
    if (extraScreens[name]) { if (extraScreens[name].onShow) extraScreens[name].onShow(); return; }
    if (name === 'home') { renderHome(); }
    else if (name === 'map') renderMap();
    else if (name === 'match3-select') renderLevelGrid();
    else if (name === 'runner-select') renderWorldGrid();
    else if (name === 'wardrobe') renderWardrobe();
    else if (name === 'rewards') Rewards.render();
    else if (name === 'memories') Memories.render();
    else if (name === 'story') renderStory();
    else if (name === 'settings') renderSettings();
    else if (name === 'minigames-select') { Minigames.renderHub($('mgHubGrid')); renderMgCompleteBanner(); }
    else if (name === 'heart-dodge') HeartDodge.start();
    else if (name === 'keep-the-flame') KeepTheFlame.start();
    else if (name === 'escape-maze') EscapeMaze.start();
    else if (name === 'find-hearts') FindHearts.start();
    else if (name === 'lucky-card') LuckyCard.start();
    else if (name === 'defuse-bomb') DefuseBomb.start();
    else if (name === 'start-again') StartAgain.start();
    else if (name === 'dont-break') DontBreak.start();
    else if (name === 'sweet-games-complete') renderSweetGamesComplete();
  }

  // ------------------------------------------------------------------
  // Cinematic
  // ------------------------------------------------------------------
  function startCinematic() {
    go('cinematic');
    cineIndex = -1;
    cineChoiceShown = false;
    $('cineChoice').classList.remove('show');
    Characters.renderCouple($('cineCharacters'), { handsLinked: false });
    spawnCineParticles();
    advanceCine();

    var screenEl = screenMap['cinematic'];
    screenEl.onclick = function (e) {
      if (cineChoiceShown) return;
      if (e.target.closest('.cine-skip')) return;
      advanceCine();
    };
    $('cineSkipBtn').onclick = function (e) { e.stopPropagation(); showCineChoice(); };
    $('choiceHoldMine').onclick = function (e) { e.stopPropagation(); chooseLead('male'); };
    $('choiceHoldHers').onclick = function (e) { e.stopPropagation(); chooseLead('female'); };
  }

  function spawnCineParticles() {
    var c = $('cineParticles');
    c.innerHTML = '';
    var glyphs = ['❤', '✨'];
    for (var i = 0; i < 16; i++) {
      var span = document.createElement('span');
      span.textContent = glyphs[Math.floor(Math.random() * glyphs.length)];
      span.style.left = Math.random() * 100 + '%';
      span.style.animationDuration = (6 + Math.random() * 8) + 's';
      span.style.animationDelay = (Math.random() * 8) + 's';
      span.style.opacity = String(0.3 + Math.random() * 0.5);
      c.appendChild(span);
    }
  }

  function advanceCine() {
    cineIndex++;
    if (cineIndex >= CINE_LINES.length) { showCineChoice(); return; }
    var el = $('cineLine');
    el.style.animation = 'none';
    void el.offsetWidth;
    el.style.animation = '';
    el.textContent = CINE_LINES[cineIndex];
    AudioSys.play('heart');
  }

  function showCineChoice() {
    cineChoiceShown = true;
    $('cineTextbox').style.display = 'none';
    $('cineChoice').classList.add('show');
  }

  function chooseLead(who) {
    Storage.state.leadPartner = who;
    Storage.state.cinematicSeen = true;
    Storage.save();
    $('cineChoice').classList.remove('show');
    Characters.renderCouple($('cineCharacters'), { handsLinked: true });
    AudioSys.play('reunite');
    Animations.confettiBurst(24);
    setTimeout(function () { go('home'); }, 1400);
  }

  // ------------------------------------------------------------------
  // Home
  // ------------------------------------------------------------------
  function renderHome() {
    Characters.renderCouple($('homeStage'), { handsLinked: true });
    $('homeLovePoints').textContent = Storage.state.lovePoints;
    $('homeStars').textContent = Storage.state.totalStars;
    var msg = Messages.shouldShow(0.85) ? Messages.get('home') : null;
    $('homeMessage').textContent = msg || '';
    spawnHomeSparkles();
  }

  function spawnHomeSparkles() {
    var c = $('homeSparkles');
    if (c.childElementCount > 0) return;
    for (var i = 0; i < 10; i++) {
      var span = document.createElement('span');
      span.style.cssText = 'position:absolute;left:' + (Math.random() * 100) + '%;top:' + (Math.random() * 70) + '%;' +
        'width:3px;height:3px;border-radius:50%;background:#fff;animation:sparkleTwinkle ' + (2 + Math.random() * 3) + 's ease-in-out infinite;' +
        'animation-delay:' + (Math.random() * 3) + 's;';
      c.appendChild(span);
    }
  }

  // ------------------------------------------------------------------
  // Sweet Games hub banner + completion sequence
  // ------------------------------------------------------------------
  function renderMgCompleteBanner() {
    var banner = $('mgCompleteBanner');
    if (!banner) return;
    if (Minigames.allNewGamesComplete()) {
      banner.style.display = 'flex';
      banner.onclick = function () { AudioSys.play('click'); go('sweet-games-complete'); };
    } else {
      banner.style.display = 'none';
      banner.onclick = null;
    }
  }

  var SGC_LINES = [
    'So...',
    'You made it through all of them.',
    'And somehow...',
    "We're here again.",
    "I'm really glad we are."
  ];
  var SGC_FINAL_LINES = [
    "Let's take this one day at a time.",
    'And make it something we’re both happy to be in. ❤️'
  ];
  var sgcStep = -1;
  var sgcTimers = [];

  function clearSgcTimers() {
    sgcTimers.forEach(function (t) { clearTimeout(t); });
    sgcTimers = [];
  }

  function renderSweetGamesComplete() {
    clearSgcTimers();
    sgcStep = -1;
    var badge = $('sgcBadge');
    var line = $('sgcLine');
    var actions = $('sgcActions');
    badge.textContent = '';
    badge.classList.remove('show');
    line.textContent = '';
    line.classList.remove('show');
    actions.classList.remove('show');
    spawnSgcParticles();

    sgcTimers.push(setTimeout(function () {
      badge.textContent = '6 GAMES COMPLETE';
      badge.classList.add('show');
      AudioSys.play('special');
    }, 350));
    sgcTimers.push(setTimeout(function () {
      badge.classList.remove('show');
    }, 2100));
    sgcTimers.push(setTimeout(function () {
      void badge.offsetWidth;
      badge.textContent = 'ALL LEVELS CLEARED';
      badge.classList.add('show');
    }, 2450));
    sgcTimers.push(setTimeout(function () {
      badge.classList.remove('show');
      Animations.confettiBurst(46);
      AudioSys.play('reunite');
    }, 4200));
    sgcTimers.push(setTimeout(function () {
      advanceSgcLine();
    }, 4900));

    var screenEl = screenMap['sweet-games-complete'];
    screenEl.onclick = function (e) {
      if (e.target.closest('#sgcActions')) return;
      advanceSgcLine();
    };
    $('sgcPlayAgainBtn').onclick = function (e) { e.stopPropagation(); go('minigames-select'); };
    $('sgcHomeBtn').onclick = function (e) { e.stopPropagation(); go('home'); };
  }

  function advanceSgcLine() {
    var line = $('sgcLine');
    var actions = $('sgcActions');
    if (actions.classList.contains('show')) return;
    var allLines = SGC_LINES.concat(SGC_FINAL_LINES);
    sgcStep++;
    if (sgcStep >= allLines.length) {
      actions.classList.add('show');
      return;
    }
    line.classList.remove('show');
    void line.offsetWidth;
    line.textContent = allLines[sgcStep];
    line.classList.add('show');
    AudioSys.play('heart');
  }

  function spawnSgcParticles() {
    var c = $('sgcParticles');
    c.innerHTML = '';
    var glyphs = ['❤', '✨'];
    for (var i = 0; i < 14; i++) {
      var span = document.createElement('span');
      span.textContent = glyphs[Math.floor(Math.random() * glyphs.length)];
      span.style.left = Math.random() * 100 + '%';
      span.style.animationDuration = (7 + Math.random() * 8) + 's';
      span.style.animationDelay = (Math.random() * 6) + 's';
      span.style.opacity = String(0.3 + Math.random() * 0.5);
      c.appendChild(span);
    }
  }

  // ------------------------------------------------------------------
  // World Map
  // ------------------------------------------------------------------
  function renderMap() {
    var container = $('mapScroll');
    var html = '';
    Levels.CHAPTERS.forEach(function (chapter) {
      html += '<div class="map-chapter"><div class="map-chapter-title">' + chapter.name + '</div><div class="map-path">';
      for (var lvl = chapter.levelRange[0]; lvl <= chapter.levelRange[1]; lvl++) {
        var levelState = Storage.state.match3.levels[lvl];
        var unlocked = Levels.isLevelUnlocked(lvl);
        var completed = !!(levelState && levelState.completed);
        var isCurrent = unlocked && !completed;
        var stars = levelState ? levelState.stars : 0;
        html += '<div class="map-node' + (completed ? ' completed' : (isCurrent ? ' current' : '')) + (unlocked ? '' : ' locked') + '" data-level="' + lvl + '">' +
          '<div class="map-node-dot">' + (completed ? '❤' : lvl) + '</div>' +
          '<div><div class="map-node-label">Level ' + lvl + '</div><div class="map-node-sub">' + (completed ? '★'.repeat(stars) + '☆'.repeat(3 - stars) : (unlocked ? 'Ready to play' : 'Locked')) + '</div></div>' +
        '</div>';
        if (lvl < chapter.levelRange[1]) html += '<div class="map-connector"></div>';
      }
      var world = Levels.world(chapter.world);
      var worldIdx = Levels.WORLDS.findIndex(function (w) { return w.id === chapter.world; });
      var worldUnlocked = Storage.state.runner.unlockedWorlds.indexOf(chapter.world) !== -1;
      var best = Storage.state.runner.bestByWorld[chapter.world];
      html += '<div class="map-connector"></div>' +
        '<div class="map-node' + (worldUnlocked ? ' completed' : ' locked') + '" data-world="' + chapter.world + '">' +
          '<div class="map-node-dot">🏃</div>' +
          '<div><div class="map-node-label">' + world.name + '</div><div class="map-node-sub">' + (worldUnlocked ? (best ? 'Best ' + best.bestDistance + 'm' : 'Ready to run') : 'Locked') + '</div></div>' +
        '</div>';
      html += '</div></div>';
    });
    container.innerHTML = html;

    Array.prototype.forEach.call(container.querySelectorAll('.map-node[data-level]'), function (node) {
      node.onclick = function () {
        var lvl = +node.getAttribute('data-level');
        if (!Levels.isLevelUnlocked(lvl)) { Animations.shake(node); AudioSys.play('invalid'); return; }
        AudioSys.play('click');
        go('match3');
        Match3.start(lvl);
      };
    });
    Array.prototype.forEach.call(container.querySelectorAll('.map-node[data-world]'), function (node) {
      node.onclick = function () {
        var wid = node.getAttribute('data-world');
        if (Storage.state.runner.unlockedWorlds.indexOf(wid) === -1) { Animations.shake(node); AudioSys.play('invalid'); return; }
        AudioSys.play('click');
        go('runner');
        Runner.start(wid);
      };
    });
  }

  // ------------------------------------------------------------------
  // Match3 level select
  // ------------------------------------------------------------------
  function renderLevelGrid() {
    var grid = $('levelGrid');
    grid.innerHTML = Levels.ALL.map(function (lvl) {
      var levelState = Storage.state.match3.levels[lvl.id];
      var unlocked = Levels.isLevelUnlocked(lvl.id);
      var completed = !!(levelState && levelState.completed);
      var isCurrent = unlocked && !completed;
      var stars = levelState ? levelState.stars : 0;
      return '<div class="level-card' + (unlocked ? '' : ' locked') + (completed ? ' completed' : '') + (isCurrent ? ' current' : '') + '" data-level="' + lvl.id + '">' +
        '<div class="lv-num">' + lvl.id + '</div>' +
        '<div class="lv-stars">' + (completed ? '★'.repeat(stars) + '☆'.repeat(3 - stars) : (unlocked ? '' : '🔒')) + '</div>' +
      '</div>';
    }).join('');
    Array.prototype.forEach.call(grid.querySelectorAll('.level-card'), function (card) {
      card.onclick = function () {
        var lvl = +card.getAttribute('data-level');
        if (!Levels.isLevelUnlocked(lvl)) { Animations.shake(card); AudioSys.play('invalid'); return; }
        AudioSys.play('click');
        go('match3');
        Match3.start(lvl);
      };
    });
  }

  // ------------------------------------------------------------------
  // Runner world select
  // ------------------------------------------------------------------
  var WORLD_ICON = { 'first-road': '🌅', 'city-lights': '🏙️', 'garden': '🌼', 'sunset-road': '🌇', 'rainy-evening': '🌧️', 'night-city': '🌃', 'dream-kingdom': '🌠' };

  function renderWorldGrid() {
    var grid = $('worldGrid');
    grid.innerHTML = Levels.WORLDS.map(function (w) {
      var unlocked = Storage.state.runner.unlockedWorlds.indexOf(w.id) !== -1;
      var best = Storage.state.runner.bestByWorld[w.id];
      return '<div class="world-card' + (unlocked ? '' : ' locked') + '" data-world="' + w.id + '">' +
        '<div class="world-card-icon" style="background:linear-gradient(160deg,' + w.sky[0] + ',' + w.sky[1] + ')">' + (unlocked ? WORLD_ICON[w.id] || '🏃' : '🔒') + '</div>' +
        '<div class="world-card-body"><h4>' + w.name + '</h4><p>' + w.desc + '</p></div>' +
        (best ? '<div class="world-card-best">' + best.bestDistance + 'm</div>' : '') +
      '</div>';
    }).join('');
    Array.prototype.forEach.call(grid.querySelectorAll('.world-card'), function (card) {
      card.onclick = function () {
        var wid = card.getAttribute('data-world');
        if (Storage.state.runner.unlockedWorlds.indexOf(wid) === -1) { Animations.shake(card); AudioSys.play('invalid'); return; }
        AudioSys.play('click');
        go('runner');
        Runner.start(wid);
      };
    });
  }

  // ------------------------------------------------------------------
  // Wardrobe
  // ------------------------------------------------------------------
  var wardrobeGender = 'male';
  var wardrobeSlot = 'top';

  function renderWardrobe() {
    Array.prototype.forEach.call(document.querySelectorAll('.wardrobe-tab'), function (tab) {
      tab.classList.toggle('active', tab.getAttribute('data-char') === wardrobeGender);
      tab.onclick = function () {
        wardrobeGender = tab.getAttribute('data-char');
        wardrobeSlot = Wardrobe.SLOT_ORDER[wardrobeGender][0];
        AudioSys.play('click');
        renderWardrobe();
      };
    });

    $('wardrobePreview').innerHTML = '<div class="hs-figure ' + wardrobeGender + '" style="width:150px;">' + Characters.render(wardrobeGender, {}) + '</div>';

    var slots = Wardrobe.SLOT_ORDER[wardrobeGender];
    if (slots.indexOf(wardrobeSlot) === -1) wardrobeSlot = slots[0];
    $('wardrobeSlots').innerHTML = slots.map(function (s) {
      return '<button class="wardrobe-slot-btn' + (s === wardrobeSlot ? ' active' : '') + '" data-slot="' + s + '" type="button">' + Wardrobe.SLOT_LABEL[s] + '</button>';
    }).join('');
    Array.prototype.forEach.call(document.querySelectorAll('.wardrobe-slot-btn'), function (btn) {
      btn.onclick = function () { wardrobeSlot = btn.getAttribute('data-slot'); AudioSys.play('click'); renderWardrobe(); };
    });

    var items = Wardrobe.itemsFor(wardrobeGender, wardrobeSlot);
    var equipped = Wardrobe.getEquipped(wardrobeGender);
    $('wardrobeItems').innerHTML = items.map(function (it) {
      var unlocked = Wardrobe.isUnlocked(wardrobeGender, it.id);
      var isEquipped = equipped[wardrobeSlot] === it.id;
      return '<div class="wardrobe-item' + (isEquipped ? ' equipped' : '') + (unlocked ? '' : ' locked') + '" data-id="' + it.id + '">' +
        '<div class="wi-swatch" style="background:' + it.color + '"></div>' +
        '<span>' + it.name + (unlocked ? '' : ' • ' + it.cost) + '</span>' +
      '</div>';
    }).join('');
    Array.prototype.forEach.call(document.querySelectorAll('.wardrobe-item'), function (el) {
      el.onclick = function () {
        var id = el.getAttribute('data-id');
        if (Wardrobe.isUnlocked(wardrobeGender, id)) {
          Wardrobe.equip(wardrobeGender, wardrobeSlot, id);
          AudioSys.play('click');
        } else {
          var res = Wardrobe.tryPurchase(wardrobeGender, id);
          if (res.ok) {
            Wardrobe.equip(wardrobeGender, wardrobeSlot, id);
            AudioSys.play('unlock');
            Animations.confettiBurst(14);
          } else {
            Animations.shake(el);
            AudioSys.play('invalid');
          }
        }
        renderWardrobe();
      };
    });
  }

  // ------------------------------------------------------------------
  // Story
  // ------------------------------------------------------------------
  function renderStory() {
    var tier = Messages.tier();
    $('storyScroll').innerHTML = STORY_BEATS.map(function (b) {
      var unlocked = b.tier <= tier;
      return '<div class="story-entry' + (unlocked ? '' : ' locked') + '">' +
        '<h4>' + (unlocked ? b.title : 'A Chapter Not Yet Written') + '</h4>' +
        '<p>' + (unlocked ? b.text : 'Keep playing together to unlock this part of our story.') + '</p>' +
      '</div>';
    }).join('');
  }

  // ------------------------------------------------------------------
  // Settings
  // ------------------------------------------------------------------
  function renderSettings() {
    $('settingSfx').checked = Storage.state.settings.sfx;
    $('settingVolume').value = Storage.state.settings.volume;
    $('settingLead').textContent = Storage.state.leadPartner === 'female' ? 'She leads' : 'He leads';

    $('settingSfx').onchange = function (e) { Storage.state.settings.sfx = e.target.checked; Storage.save(); AudioSys.refreshSettings(); };
    $('settingVolume').oninput = function (e) { Storage.state.settings.volume = parseFloat(e.target.value); Storage.save(); AudioSys.refreshSettings(); };
    $('settingResetBtn').onclick = function () {
      if (window.confirm('Reset all progress? This clears levels, runs, wardrobe and memories.')) {
        Storage.reset();
        go('home');
      }
    };
  }

  document.addEventListener('DOMContentLoaded', boot);
})(window);
