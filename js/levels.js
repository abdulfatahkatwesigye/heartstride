/* ==========================================================================
   Heartstride - levels.js
   Data-driven definitions for both game modes: the 30 Love Match levels
   and the Together Run worlds, grouped into shared story chapters that
   power the World Map. Levels are generated from a tuned difficulty
   curve rather than hand duplicated, so every level is distinct while
   staying consistent and easy to rebalance.
   ========================================================================== */

(function (global) {
  'use strict';

  var PIECE_TYPES = [
    { id: 'heart', color: '#ff5d8f' },
    { id: 'rose', color: '#e8447a' },
    { id: 'kiss', color: '#ff8fb3' },
    { id: 'diamond', color: '#7fd4ff' },
    { id: 'star', color: '#ff9e6d' },
    { id: 'gem', color: '#c9a7ff' }
  ];

  var CHAPTERS = [
    { id: 'first-spark', name: 'The First Spark', levelRange: [1, 5], world: 'first-road' },
    { id: 'getting-closer', name: 'Getting Closer', levelRange: [6, 10], world: 'city-lights' },
    { id: 'little-moments', name: 'Little Moments', levelRange: [11, 14], world: 'garden' },
    { id: 'falling-for-you', name: 'Falling for You', levelRange: [15, 19], world: 'sunset-road' },
    { id: 'our-journey', name: 'Our Journey', levelRange: [20, 23], world: 'rainy-evening' },
    { id: 'through-everything', name: 'Through Everything', levelRange: [24, 27], world: 'night-city' },
    { id: 'adventure-continues', name: 'The Adventure Continues', levelRange: [28, 30], world: 'dream-kingdom' }
  ];

  var WORLDS = [
    { id: 'first-road', name: 'The First Road', desc: 'A quiet stretch where it all begins.', sky: ['#3a1f52', '#ff9a76'], fog: '#4a2a5c', ground: '#5c3a6e', accent: '#ff9e6d', music: 'runner', obstacleTier: 1 },
    { id: 'city-lights', name: 'The City', desc: 'Bright signs, busy streets, and us in the middle of it.', sky: ['#0f1c3f', '#4a3a7a'], fog: '#1a2550', ground: '#2a2050', accent: '#7fd4ff', music: 'runner', obstacleTier: 2 },
    { id: 'garden', name: 'The Garden', desc: 'Somewhere quieter, green, and a little slower.', sky: ['#1e3a2e', '#8fd18a'], fog: '#284a34', ground: '#2f5c3a', accent: '#ffb199', music: 'romance', obstacleTier: 2 },
    { id: 'sunset-road', name: 'The Sunset Road', desc: 'Everything turns gold right about now.', sky: ['#3a1240', '#ff7a59'], fog: '#4a1f4a', ground: '#5c2a3e', accent: '#ff9e6d', music: 'romance', obstacleTier: 3 },
    { id: 'rainy-evening', name: 'The Rainy Evening', desc: 'Not every day is sunny. We run anyway.', sky: ['#141b2e', '#3a4a68'], fog: '#1c2540', ground: '#20283f', accent: '#7fd4ff', music: 'runner', obstacleTier: 3 },
    { id: 'night-city', name: 'The Night City', desc: 'Neon, quiet streets, and your hand in mine.', sky: ['#0a0a1f', '#2a1550'], fog: '#140f30', ground: '#170f2c', accent: '#ff5d8f', music: 'runner', obstacleTier: 4 },
    { id: 'dream-kingdom', name: 'The Dream Kingdom', desc: 'Where this story has been heading all along.', sky: ['#1a0e3a', '#7a4fb0'], fog: '#2a1550', ground: '#33184f', accent: '#ff9e6d', music: 'romance', obstacleTier: 4 }
  ];

  var OBJECTIVE_LABELS = {
    score: function (o) { return 'Score ' + o.target.toLocaleString(); },
    collect: function (o) { var p = PIECE_TYPES.find(function (t) { return t.id === o.piece; }); return 'Collect ' + o.target + ' ' + (p ? p.id : o.piece); },
    clearLocks: function (o) { return 'Clear ' + o.target + ' love locks'; },
    clearFrozen: function (o) { return 'Break ' + o.target + ' frozen hearts'; }
  };

  function buildLevels() {
    var levels = [];
    for (var n = 1; n <= 30; n++) {
      var chapter = CHAPTERS.find(function (c) { return n >= c.levelRange[0] && n <= c.levelRange[1]; });
      var size = 7;
      if (n > 9) size = 8;
      if (n > 19) size = 9;
      var pieceTypeCount = n <= 5 ? 4 : (n <= 14 ? 5 : 6);
      // Move budget and score target were tuned far too low originally -
      // a level could be won in 5-6 lucky swaps out of a 26-move budget,
      // which read as the game barely putting up a fight. This curve keeps
      // early levels approachable but genuinely takes most of the move
      // budget to clear, and keeps ramping so later chapters ask for real,
      // sustained combo play rather than a couple of matches.
      var baseMoves = 28 - Math.floor(n / 5);
      var moves = Math.max(20, baseMoves);
      var scoreTarget = 3600 + n * 480 + Math.floor(n * n * 3.4);

      var objectives = [{ type: 'score', target: scoreTarget }];
      var locks = 0, frozen = 0, blockers = 0;

      if (n >= 4 && n < 7) {
        objectives = [{ type: 'collect', piece: PIECE_TYPES[n % pieceTypeCount].id, target: 14 + n }];
      } else if (n >= 7 && n < 11) {
        locks = 4 + Math.floor(n / 3);
        objectives = [{ type: 'clearLocks', target: locks }, { type: 'score', target: Math.floor(scoreTarget * 0.7) }];
      } else if (n >= 11 && n < 15) {
        frozen = 3 + Math.floor(n / 4);
        objectives = [{ type: 'clearFrozen', target: frozen }, { type: 'score', target: Math.floor(scoreTarget * 0.75) }];
      } else if (n >= 15 && n < 20) {
        locks = 3 + Math.floor(n / 5);
        frozen = 2 + Math.floor(n / 7);
        objectives = [
          { type: 'collect', piece: PIECE_TYPES[n % pieceTypeCount].id, target: 16 + Math.floor(n / 2) },
          { type: 'clearLocks', target: locks }
        ];
        blockers = 2;
      } else if (n >= 20 && n < 24) {
        frozen = 4 + Math.floor(n / 6);
        locks = 3;
        objectives = [{ type: 'clearFrozen', target: frozen }, { type: 'clearLocks', target: locks }, { type: 'score', target: Math.floor(scoreTarget * 0.8) }];
        blockers = 3;
      } else if (n >= 24 && n < 28) {
        locks = 5;
        frozen = 4;
        objectives = [{ type: 'clearLocks', target: locks }, { type: 'clearFrozen', target: frozen }, { type: 'score', target: scoreTarget }];
        blockers = 4;
      } else if (n >= 28) {
        locks = 6;
        frozen = 5;
        objectives = [
          { type: 'collect', piece: PIECE_TYPES[n % pieceTypeCount].id, target: 22 },
          { type: 'clearLocks', target: locks },
          { type: 'clearFrozen', target: frozen }
        ];
        blockers = 5;
      }

      levels.push({
        id: n,
        name: 'Level ' + n,
        chapter: chapter ? chapter.id : CHAPTERS[CHAPTERS.length - 1].id,
        rows: size,
        cols: size,
        moves: moves,
        pieceTypeCount: pieceTypeCount,
        objectives: objectives,
        obstacles: { locks: locks, frozen: frozen, blockers: blockers },
        scoreTarget: scoreTarget,
        starThresholds: [Math.round(scoreTarget * 0.55), scoreTarget, Math.round(scoreTarget * 1.35)]
      });
    }
    return levels;
  }

  var LEVELS = buildLevels();
  var levelsById = {};
  LEVELS.forEach(function (l) { levelsById[l.id] = l; });

  var Levels = {
    PIECE_TYPES: PIECE_TYPES,
    CHAPTERS: CHAPTERS,
    WORLDS: WORLDS,
    ALL: LEVELS,

    get: function (id) { return levelsById[id]; },

    objectiveLabel: function (o) { return (OBJECTIVE_LABELS[o.type] || function () { return ''; })(o); },

    chapterFor: function (levelId) {
      var lvl = levelsById[levelId];
      return CHAPTERS.find(function (c) { return c.id === (lvl && lvl.chapter); });
    },

    world: function (id) { return WORLDS.find(function (w) { return w.id === id; }); },

    worldForChapter: function (chapterId) {
      var c = CHAPTERS.find(function (c) { return c.id === chapterId; });
      return c ? this.world(c.world) : WORLDS[0];
    },

    starsForScore: function (level, score) {
      var t = level.starThresholds;
      if (score >= t[2]) return 3;
      if (score >= t[1]) return 2;
      if (score >= t[0]) return 1;
      return 0;
    },

    isLevelUnlocked: function (id) {
      if (id === 1) return true;
      var st = global.Storage.state.match3.levels[id - 1];
      return !!(st && st.completed);
    },

    worldUnlockDistance: function (worldIndex) {
      // distance (meters) needed in the previous world to unlock the next
      return 250 + worldIndex * 150;
    }
  };

  global.Levels = Levels;
})(window);
