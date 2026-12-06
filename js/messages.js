/* ==========================================================================
   Heartstride - messages.js
   The romantic message engine. Messages are grouped by category and tier.
   Higher tiers unlock as the player progresses, so the story deepens
   naturally instead of being dumped on the player all at once.

   IMPORTANT DESIGN RULE: this module only ever *offers* a message when
   asked. Callers (main.js, match3.js, runner.js) decide the right moment
   to ask, and are deliberately conservative: never mid-combo, never every
   level, never covering active gameplay.
   ========================================================================== */

(function (global) {
  'use strict';

  // context tags: 'levelComplete', 'levelCompleteHard', 'levelFail', 'runComplete',
  // 'runMilestone', 'map', 'loading', 'home', 'memoryUnlock', 'reunite'
  var POOL = [
    // ---------------- TIER 1 : Sweet / Playful (available immediately) ----------------
    { id: 's1', cat: 'sweet', tier: 1, ctx: ['levelComplete', 'home'], text: "That was easy. Let's see what the next one has for us." },
    { id: 's2', cat: 'playful', tier: 1, ctx: ['levelComplete', 'home'], text: "You're better at this than me already. I'm not surprised." },
    { id: 's3', cat: 'sweet', tier: 1, ctx: ['map', 'loading'], text: "Every level is just a small excuse to keep you here a little longer." },
    { id: 's4', cat: 'playful', tier: 1, ctx: ['runMilestone', 'home'], text: "Keep running like that and I'll actually have to try to keep up." },
    { id: 's5', cat: 'sweet', tier: 1, ctx: ['levelComplete'], text: "One more level closer to wherever this road takes us." },
    { id: 's6', cat: 'playful', tier: 1, ctx: ['loading', 'home'], text: "Loading the next bit of us. Hang tight." },
    { id: 's7', cat: 'sweet', tier: 1, ctx: ['runComplete'], text: "I liked that run. Not because of the score. Because you were next to me." },
    { id: 's8', cat: 'playful', tier: 1, ctx: ['home', 'map'], text: "I built you a whole game. You could at least let me win once." },
    { id: 'a1', cat: 'sweet', tier: 1, ctx: ['runAmbient'], text: "Still holding on. That's the whole point of this road." },
    { id: 'a2', cat: 'romantic', tier: 1, ctx: ['runAmbient'], text: "I'd run this same stretch a thousand times if you were next to me." },
    { id: 'a3', cat: 'playful', tier: 1, ctx: ['runAmbient'], text: "Don't look now, I'm just happy you're here." },
    { id: 'a4', cat: 'sweet', tier: 1, ctx: ['runAmbient'], text: "Every road looks better with your hand in mine." },
    { id: 'a5', cat: 'romantic', tier: 1, ctx: ['runAmbient'], text: "I keep glancing over. Can't help it." },
    { id: 'a6', cat: 'sweet', tier: 1, ctx: ['runAmbient'], text: "This is my favorite kind of distance to cover. The kind we do together." },

    // ---------------- TIER 1 : Encouraging (early, after a harder level or a fail) ----------------
    { id: 'e1', cat: 'encouraging', tier: 1, ctx: ['levelCompleteHard'], text: "You made it through that one. I like that about us. We keep going." },
    { id: 'e2', cat: 'encouraging', tier: 1, ctx: ['levelFail'], text: "That one didn't go our way. Doesn't mean the next one won't. Try again with me." },
    { id: 'e3', cat: 'encouraging', tier: 1, ctx: ['reunite'], text: "We got separated for a second there. Glad we found our way back." },
    { id: 'e4', cat: 'encouraging', tier: 1, ctx: ['levelFail', 'runComplete'], text: "Not every attempt has to be perfect. It just has to be another try." },

    // ---------------- TIER 2 : unlock after a handful of levels / a short run ----------------
    { id: 'd1', cat: 'deep', tier: 2, ctx: ['map', 'levelComplete'], text: "Some days are easier than others. I'm still glad I'm doing this journey with you." },
    { id: 'd2', cat: 'deep', tier: 2, ctx: ['map', 'home'], text: "I don't need every level to be perfect. I just need us to keep playing." },
    { id: 'r1', cat: 'romantic', tier: 2, ctx: ['levelComplete', 'map'], text: "I keep building little worlds. I think what I actually want is to build one with you." },
    { id: 'p1', cat: 'playful', tier: 2, ctx: ['runMilestone'], text: "We just outran whatever that was. Teamwork, or you carried me. Either works." },
    { id: 'f1', cat: 'funny', tier: 2, ctx: ['levelFail', 'home'], text: "In my defense, the board was rigged. Probably. Maybe. Let's just try again." },
    { id: 'm1', cat: 'milestone', tier: 2, ctx: ['runMilestone'], text: "Look how far we've come already. And we're just getting started." },

    // ---------------- TIER 3 : unlock mid-game, deeper connection language ----------------
    { id: 'd3', cat: 'deep', tier: 3, ctx: ['map', 'levelComplete'], text: "I like watching you figure things out. You never quite play it the way I expect." },
    { id: 'r2', cat: 'romantic', tier: 3, ctx: ['levelComplete'], text: "This whole thing started as an idea to make you smile. I think it's working." },
    { id: 'r3', cat: 'romantic', tier: 3, ctx: ['runComplete'], text: "Holding your hand through a fake road is easy. I want to do it through the real one too." },
    { id: 'e5', cat: 'encouraging', tier: 3, ctx: ['levelCompleteHard', 'levelFail'], text: "You don't quit when it gets hard. I noticed that a while ago. I still notice it." },
    { id: 'f2', cat: 'funny', tier: 3, ctx: ['home', 'map'], text: "I spent way too long designing that heart bomb animation. I regret nothing." },
    { id: 'p2', cat: 'playful', tier: 3, ctx: ['levelComplete', 'runComplete'], text: "Somewhere out there, a version of me is proud of how well you just did." },

    // ---------------- TIER 4 : later game, warmer and more personal ----------------
    { id: 'd4', cat: 'deep', tier: 4, ctx: ['map', 'levelComplete'], text: "Life will throw obstacles neither of us planned for. I'd still rather face them with you than face something easy alone." },
    { id: 'd5', cat: 'deep', tier: 4, ctx: ['runComplete', 'map'], text: "Some things we jump, some we duck under, some we just have to dodge together. That part isn't just the game." },
    { id: 'r4', cat: 'romantic', tier: 4, ctx: ['levelComplete', 'runComplete'], text: "I don't think about the score much. I think about the fact that you're still here, playing." },
    { id: 'm2', cat: 'milestone', tier: 4, ctx: ['runMilestone', 'map'], text: "We've unlocked a lot together so far. My favorite unlock is still just you laughing at this." },
    { id: 'e6', cat: 'encouraging', tier: 4, ctx: ['levelFail'], text: "This game forgives mistakes. I want you to know I do too." },

    // ---------------- TIER 5 : late game, the deepest, most sincere lines ----------------
    { id: 'r5', cat: 'romantic', tier: 5, ctx: ['map', 'levelComplete'], text: "I didn't build this to impress you. I built it because I wanted a place where we always make it to the end together." },
    { id: 'r6', cat: 'romantic', tier: 5, ctx: ['runComplete'], text: "The road keeps going. Good. I wasn't ready for this run to end anyway." },
    { id: 'd6', cat: 'deep', tier: 5, ctx: ['map'], text: "The goal was never a perfect run. It was always just this. You and me, still going." },
  ];

  // Memory-unlock specific micro-lines (short, shown inside the memory card reveal)
  var MEMORY_LINES = [
    "A small piece of us, saved for later.",
    "I wanted to keep this one somewhere safe.",
    "Replace this with the real one whenever you're ready.",
    "Every memory here is a placeholder for something real we'll add together.",
    "This spot is reserved for something that actually happened to us."
  ];

  function getProgressScore() {
    var st = global.Storage && global.Storage.state;
    if (!st) return 0;
    var levels = st.stats.levelsCompleted || 0;
    var runs = st.stats.runsCompleted || 0;
    var stars = st.totalStars || 0;
    return levels * 2 + runs * 3 + stars;
  }

  function currentTier() {
    var score = getProgressScore();
    if (score >= 70) return 5;
    if (score >= 42) return 4;
    if (score >= 22) return 3;
    if (score >= 8) return 2;
    return 1;
  }

  function recentlyShown(id) {
    var shown = global.Storage.state.messages.shownIds;
    return shown.indexOf(id) !== -1 && shown.length - shown.lastIndexOf(id) <= 5;
  }

  function markShown(id) {
    var m = global.Storage.state.messages;
    m.shownIds.push(id);
    if (m.shownIds.length > 40) m.shownIds.splice(0, m.shownIds.length - 40);
  }

  var Messages = {
    // Returns a message string for the given context, or null if nothing
    // suitable / it's not a good moment (caller should just skip silently).
    get: function (ctx, opts) {
      opts = opts || {};
      var tier = currentTier();
      var pool = POOL.filter(function (m) {
        return m.tier <= tier && m.ctx.indexOf(ctx) !== -1 && !recentlyShown(m.id);
      });
      if (!pool.length) {
        pool = POOL.filter(function (m) { return m.tier <= tier && m.ctx.indexOf(ctx) !== -1; });
      }
      if (!pool.length) return null;
      var pick = pool[Math.floor(Math.random() * pool.length)];
      markShown(pick.id);
      return pick.text;
    },

    // Probability gate so messages do not appear every single time.
    shouldShow: function (chance) {
      return Math.random() < (chance != null ? chance : 0.4);
    },

    memoryLine: function () {
      return MEMORY_LINES[Math.floor(Math.random() * MEMORY_LINES.length)];
    },

    tier: currentTier,
    progressScore: getProgressScore
  };

  global.Messages = Messages;
})(window);
