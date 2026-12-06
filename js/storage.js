/* ==========================================================================
   Heartstride - storage.js
   Save system. Wraps localStorage with a safe fallback so the game still
   runs (progress just will not persist) if storage is unavailable.
   ========================================================================== */

(function (global) {
  'use strict';

  var SAVE_KEY = 'heartstride_save_v3';
  var SAVE_VERSION = 3;

  function defaultState() {
    return {
      version: SAVE_VERSION,
      firstRun: true,
      cinematicSeen: false,
      leadPartner: null, // 'male' = he leads, 'female' = she leads
      lovePoints: 60,
      totalStars: 0,

      match3: {
        currentLevel: 1,
        levels: {} // { [levelId]: { stars, bestScore, completed, movesUsedBest } }
      },

      runner: {
        unlockedWorlds: ['first-road'],
        bestByWorld: {}, // { [worldId]: { bestDistance, bestHearts } }
        totalDistance: 0,
        totalRuns: 0
      },

      wardrobe: {
        unlocked: { male: ['m_shirt_basic', 'm_pants_basic', 'm_shoes_basic'], female: ['f_dress_basic', 'f_shoes_basic', 'f_hair_basic'] },
        equipped: {
          male: { top: 'm_shirt_basic', bottom: 'm_pants_basic', shoes: 'm_shoes_basic', accessory: null },
          female: { top: 'f_dress_basic', bottom: null, shoes: 'f_shoes_basic', accessory: null, hair: 'f_hair_basic' }
        }
      },

      memories: { unlocked: [] },

      // Shared save data for the eight standalone romantic mini-games (Heart
      // Dodge, Keep the Flame, Escape the Heart Maze, Find the Hidden Hearts,
      // Lucky Card, Defuse the Love Bomb, Start Again, Don't Let Us Break).
      // They all spend/earn the same lovePoints currency as Love Match and
      // Together Run, and each tracks its own best score plus a staged,
      // non-random message-reveal progression (messagesSeen is how many of
      // that game's ordered message tiers have been unlocked so far - see
      // minigames.js). The four level-based games also persist currentLevel
      // so the level-select modal can show where the player left off.
      minigames: {
        heartDodge: { bestTime: 0, timesPlayed: 0, messagesSeen: 0 },
        keepTheFlame: { bestTime: 0, bestScore: 0, timesPlayed: 0, messagesSeen: 0 },
        escapeMaze: { levelsCompleted: 0, currentLevel: 1, timesPlayed: 0, messagesSeen: 0 },
        findHearts: { levelsCompleted: 0, currentLevel: 1, timesPlayed: 0, messagesSeen: 0 },
        luckyCard: { bestScore: 0, levelsCompleted: 0, currentLevel: 1, timesPlayed: 0, messagesSeen: 0 },
        defuseBomb: { levelsCompleted: 0, currentLevel: 1, timesPlayed: 0, messagesSeen: 0 },
        startAgain: { levelsCompleted: 0, currentLevel: 1, timesPlayed: 0, messagesSeen: 0 },
        dontBreak: { bestTime: 0, timesPlayed: 0, messagesSeen: 0 }
      },

      messages: { shownIds: [], sessionCount: 0, lastCategoryIndex: -1 },

      rewards: { claimed: [] },

      tutorial: { seenSpecialsTip: false },

      settings: { music: true, sfx: true, volume: 0.75 },

      stats: { levelsCompleted: 0, runsCompleted: 0, comboBest: 0, sessionsStarted: 0 }
    };
  }

  function deepMerge(base, extra) {
    if (typeof extra !== 'object' || extra === null || Array.isArray(extra)) {
      return extra === undefined ? base : extra;
    }
    var out = Array.isArray(base) ? base.slice() : Object.assign({}, base);
    Object.keys(base || {}).forEach(function (k) {
      out[k] = base[k];
    });
    Object.keys(extra).forEach(function (k) {
      if (typeof base === 'object' && base && typeof base[k] === 'object' && base[k] !== null && !Array.isArray(base[k])) {
        out[k] = deepMerge(base[k], extra[k]);
      } else {
        out[k] = extra[k];
      }
    });
    return out;
  }

  var storageAvailable = (function () {
    try {
      var t = '__hs_test__';
      window.localStorage.setItem(t, '1');
      window.localStorage.removeItem(t);
      return true;
    } catch (e) {
      return false;
    }
  })();

  var memoryFallback = null;

  function rawLoad() {
    if (!storageAvailable) return memoryFallback;
    try {
      var raw = window.localStorage.getItem(SAVE_KEY);
      return raw ? JSON.parse(raw) : null;
    } catch (e) {
      console.warn('[Heartstride] Save data was corrupted, starting fresh.', e);
      return null;
    }
  }

  function rawSave(state) {
    if (!storageAvailable) {
      memoryFallback = state;
      return;
    }
    try {
      window.localStorage.setItem(SAVE_KEY, JSON.stringify(state));
    } catch (e) {
      console.warn('[Heartstride] Could not persist save (storage full or blocked).', e);
    }
  }

  var Storage = {
    state: null,

    init: function () {
      var loaded = rawLoad();
      var defaults = defaultState();
      if (loaded && typeof loaded === 'object') {
        this.state = deepMerge(defaults, loaded);
        this.state.firstRun = false;
      } else {
        this.state = defaults;
      }
      this.state.version = SAVE_VERSION;
      return this.state;
    },

    save: function () {
      if (!this.state) return;
      rawSave(this.state);
    },

    reset: function () {
      this.state = defaultState();
      this.save();
      return this.state;
    },

    isAvailable: function () {
      return storageAvailable;
    }
  };

  global.Storage = Storage;

  // ------------------------------------------------------------------
  // Tiny cross-module event bus. Loaded first so every other module
  // (match3, runner, memories, rewards, main) can publish/subscribe
  // without caring about script load order.
  // ------------------------------------------------------------------
  var handlers = {};
  global.HSBus = {
    on: function (name, fn) {
      (handlers[name] = handlers[name] || []).push(fn);
      return fn;
    },
    off: function (name, fn) {
      if (!handlers[name]) return;
      handlers[name] = handlers[name].filter(function (h) { return h !== fn; });
    },
    emit: function (name, data) {
      (handlers[name] || []).slice().forEach(function (fn) {
        try { fn(data); } catch (e) { console.error('[Heartstride] handler error for', name, e); }
      });
    }
  };
})(window);
