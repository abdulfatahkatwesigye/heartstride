/* ==========================================================================
   Heartstride - rewards.js
   Milestone rewards: automatic unlocks and celebrations layered on top of
   the wardrobe shop. These trigger the "NEW ... UNLOCKED" celebrations
   the brief asks for, and give the player extra love points / outfits
   just for playing, independent of the wardrobe purchase system.
   ========================================================================== */

(function (global) {
  'use strict';

  function st() { return global.Storage.state; }

  var CATALOG = [
    { id: 'r_first_level', icon: '💗', title: 'First Steps', desc: 'Complete your first Love Match level.',
      check: function () { return st().stats.levelsCompleted >= 1; }, grant: { points: 25 } },
    { id: 'r_first_run', icon: '👟', title: 'First Run Together', desc: 'Finish one Together Run.',
      check: function () { return st().stats.runsCompleted >= 1; }, grant: { points: 25 } },
    { id: 'r_5_levels', icon: '🧥', title: 'Plum Hoodie Unlocked', desc: 'Complete 5 Love Match levels.',
      check: function () { return st().stats.levelsCompleted >= 5; }, grant: { points: 40, outfit: ['male', 'm_top_hoodie_plum'] } },
    { id: 'r_10_levels', icon: '👗', title: 'Lilac Twirl Dress Unlocked', desc: 'Complete 10 Love Match levels.',
      check: function () { return st().stats.levelsCompleted >= 10; }, grant: { points: 60, outfit: ['female', 'f_top_dress_lilac'] } },
    { id: 'r_3star', icon: '⭐', title: 'Perfect Match', desc: 'Earn 3 stars on any level.',
      check: function () { return Object.keys(st().match3.levels).some(function (k) { return st().match3.levels[k].stars >= 3; }); }, grant: { points: 30 } },
    { id: 'r_combo', icon: '💥', title: 'Chain Reaction', desc: 'Reach a x5 combo in Love Match.',
      check: function () { return st().stats.comboBest >= 5; }, grant: { points: 45 } },
    { id: 'r_100m', icon: '🏃', title: 'Warming Up', desc: 'Reach 100m total distance in Together Run.',
      check: function () { return st().runner.totalDistance >= 100; }, grant: { points: 30 } },
    { id: 'r_500m', icon: '🌅', title: 'Golden Runners Unlocked', desc: 'Reach 500m total distance.',
      check: function () { return st().runner.totalDistance >= 500; }, grant: { points: 70, outfit: ['male', 'm_shoes_gold'] } },
    { id: 'r_1500m', icon: '🌌', title: 'Long Way Together', desc: 'Reach 1500m total distance.',
      check: function () { return st().runner.totalDistance >= 1500; }, grant: { points: 90, outfit: ['female', 'f_shoes_gold'] } },
    { id: 'r_memories5', icon: '📖', title: 'A Growing Story', desc: 'Unlock 5 memories.',
      check: function () { return global.Memories && global.Memories.countUnlocked() >= 5; }, grant: { points: 50 } },
    { id: 'r_20_levels', icon: '👑', title: 'Flower Crown Unlocked', desc: 'Complete 20 Love Match levels.',
      check: function () { return st().stats.levelsCompleted >= 20; }, grant: { points: 80, outfit: ['female', 'f_hair_flower'] } },
    { id: 'r_30_levels', icon: '🏆', title: 'The Whole Journey', desc: 'Complete all 30 Love Match levels.',
      check: function () { return st().stats.levelsCompleted >= 30; }, grant: { points: 150 } }
  ];

  function claimed() { return st().rewards.claimed; }

  function grant(g) {
    if (!g) return;
    if (g.points) st().lovePoints += g.points;
    if (g.outfit) global.Wardrobe.unlock(g.outfit[0], g.outfit[1]);
  }

  function checkAll(opts) {
    opts = opts || {};
    var newly = [];
    CATALOG.forEach(function (r) {
      if (claimed().indexOf(r.id) !== -1) return;
      var ok = false;
      try { ok = !!r.check(); } catch (e) { ok = false; }
      if (ok) {
        claimed().push(r.id);
        grant(r.grant);
        newly.push(r);
      }
    });
    if (newly.length) {
      global.Storage.save();
      if (opts.celebrate !== false) {
        newly.forEach(function (r, i) {
          setTimeout(function () {
            global.Animations.celebrate(r.icon + ' ' + r.title, r.desc, { sound: 'unlock' });
          }, i * 1600);
        });
      }
      global.HSBus.emit('rewards:claimed', newly);
    }
    return newly;
  }

  function render() {
    var grid = document.getElementById('rewardsGrid');
    if (!grid) return;
    grid.innerHTML = CATALOG.map(function (r) {
      var isClaimed = claimed().indexOf(r.id) !== -1;
      var progress = !isClaimed && (function () { try { return !!r.check(); } catch (e) { return false; } })();
      return '<div class="reward-card' + (isClaimed ? ' claimed' : (progress ? '' : ' locked')) + '">' +
        '<div class="reward-card-icon">' + r.icon + '</div>' +
        '<h5>' + r.title + '</h5><p>' + r.desc + '</p>' +
        (isClaimed ? '<p style="color:var(--c-gold);margin-top:6px;">Claimed</p>' : '') +
      '</div>';
    }).join('');
  }

  var Rewards = { CATALOG: CATALOG, checkAll: checkAll, render: render };
  global.Rewards = Rewards;

  global.HSBus.on('progress:changed', function () { checkAll(); });
})(window);
