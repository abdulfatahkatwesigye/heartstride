/* ==========================================================================
   Heartstride - minigames.js
   Shared infrastructure for the eight standalone romantic mini-games (Heart
   Dodge, Keep the Flame, Escape the Heart Maze, Find the Hidden Hearts,
   Lucky Card, Defuse the Love Bomb, Start Again, Don't Let Us Break): the
   hub screen that lists them, the staged (never random, never repeated)
   message-reveal ladder each game pulls from as the player reaches
   milestones, and small shared helpers (love points award + best-score
   bookkeeping) so every game and Together Run/Love Match feel like one
   connected world instead of a pile of bolted-on demos.
   ========================================================================== */

(function (global) {
  'use strict';

  var GAMES = [
    { key: 'heartDodge', nav: 'heart-dodge', icon: '💓', title: 'Heart Dodge', desc: 'Weave through everything in your way. Survive.', bestKey: 'bestTime', bestLabel: 'best time' },
    { key: 'keepTheFlame', nav: 'keep-the-flame', icon: '🔥', title: 'Keep the Flame', desc: 'Protect a small flame from the wind and rain. Keep it alive.', bestKey: 'bestTime', bestLabel: 'best time' },
    { key: 'escapeMaze', nav: 'escape-maze', icon: '🧭', title: 'Escape the Heart Maze', desc: 'Find your way through the maze to the heart waiting at the end.', bestKey: 'levelsCompleted', bestLabel: 'levels cleared' },
    { key: 'findHearts', nav: 'find-hearts', icon: '🔍', title: 'Find the Hidden Hearts', desc: 'Look closely. Some hearts are hiding in plain sight.', bestKey: 'levelsCompleted', bestLabel: 'levels cleared' },
    { key: 'luckyCard', nav: 'lucky-card', icon: '🃏', title: 'Lucky Card', desc: 'Pick wisely. Every card holds something different.', bestKey: 'bestScore', bestLabel: 'best score' },
    { key: 'defuseBomb', nav: 'defuse-bomb', icon: '💣', title: 'Defuse the Love Bomb', desc: 'Follow the clues. Cut the right wire before time runs out.', bestKey: 'levelsCompleted', bestLabel: 'levels cleared' },
    { key: 'startAgain', nav: 'start-again', icon: '🔄', title: 'Start Again', desc: 'Piece by piece, put it back together.', bestKey: 'levelsCompleted', bestLabel: 'levels cleared' },
    { key: 'dontBreak', nav: 'dont-break', icon: '🛡️', title: "Don't Let Us Break", desc: 'Protect us both. Keep what matters close.', bestKey: 'bestTime', bestLabel: 'best time' }
  ];

  // ------------------------------------------------------------------
  // Staged message ladders. Each entry unlocks strictly in order, the
  // moment the game's running milestone counter reaches `at` - never
  // randomly, never more than one per moment, and never repeated once
  // shown. This is deliberately separate from js/messages.js (which picks
  // randomly within a tier) because these three games specifically asked
  // for a story that reveals itself like a sequence of small discoveries.
  // ------------------------------------------------------------------
  var LADDERS = {
    heartDodge: [
      { at: 10, text: "Ten seconds in and you're already moving like you know where I want you to be." },
      { at: 30, text: "Half a minute of dodging everything in your way. That's kind of what I love about you generally." },
      { at: 60, text: "A full minute. I'm not sure if I'm proud or just relieved you're still here." },
      { at: 120, text: "Two minutes of never quite getting hit. I noticed you don't give up easily. I noticed that a while ago too." },
      { at: 300, text: "Five minutes. Honestly, at this point you're not dodging a game anymore, you're just staying. That's the part that means something." }
    ],
    keepTheFlame: [
      { at: 15, text: "Keep it alive. ❤️" },
      { at: 45, text: "Some things need a little care." },
      { at: 90, text: "Some things are worth protecting." },
      { at: 180, text: "You keep showing up for this. I notice that." },
      { at: 300, text: "Whatever this journey brings, I want to experience more of it with you." }
    ],
    escapeMaze: [
      { at: 1, text: "Okay, you found the way out." },
      { at: 2, text: "You're getting better at reading these turns." },
      { at: 4, text: "Dead ends aren't losses. You just needed the information." },
      { at: 6, text: "Look at you, remembering the path this time." },
      { at: 7, text: "You never once stopped trying to find your way to me." }
    ],
    findHearts: [
      { at: 1, text: "See? They were there the whole time." },
      { at: 2, text: "You're getting good at noticing the small things." },
      { at: 4, text: "That one was well hidden. I'm impressed." },
      { at: 6, text: "You look closely at things. I like that about you." },
      { at: 7, text: "Some of the best parts of us were hiding in plain sight too." }
    ],
    luckyCard: [
      { at: 1, text: "Not bad for a first pick." },
      { at: 2, text: "You're getting braver with your choices." },
      { at: 4, text: "Some risks pay off. That one did." },
      { at: 6, text: "You picked well. Or got lucky. Either works." },
      { at: 7, text: "I like watching you decide things. Even small ones." }
    ],
    defuseBomb: [
      { at: 1, text: "Wire cut. Crisis averted. 😂" },
      { at: 2, text: "You're better under pressure than you think." },
      { at: 4, text: "Okay... I didn't expect you to get that so fast." },
      { at: 6, text: "Every clue was there. You just had to trust yourself." },
      { at: 7, text: "We're good at defusing things together, actually." }
    ],
    startAgain: [
      { at: 1, text: "Look at that. Coming back together." },
      { at: 2, text: "Piece by piece. That's really all it takes." },
      { at: 4, text: "It doesn't have to be perfect to be whole again." },
      { at: 6, text: "You're patient with this. I noticed." },
      { at: 7, text: "Some things really are worth rebuilding." }
    ],
    dontBreak: [
      { at: 10, text: "Ten seconds in and you're already protecting both of us." },
      { at: 30, text: "You're quick to catch the good and quick to block the bad. I like that." },
      { at: 60, text: "We're still standing. That's the part that matters." },
      { at: 120, text: "You keep choosing to protect this, even when it gets busy." },
      { at: 240, text: "Okay, Queen. Focus. 😂" }
    ]
  };

  function state(gameKey) {
    var s = global.Storage.state.minigames;
    if (!s[gameKey]) {
      s[gameKey] = {
        bestRound: 0, bestScore: 0, bestTime: 0, bestWave: 0, bestDistance: 0, bestLetters: 0,
        levelsCompleted: 0, currentLevel: 1, bestEndlessDepth: 0, bestChallengeScore: 0,
        timesPlayed: 0, messagesSeen: 0
      };
    }
    return s[gameKey];
  }

  // ------------------------------------------------------------------
  // "Sweet Games complete" tracking. Every one of the six new games has a
  // 5-entry message ladder (see LADDERS above); a game counts as complete
  // the moment its full ladder has played out (messagesSeen reaches the
  // ladder length), which only happens once the player has genuinely
  // reached that game's final milestone. This piggybacks on state that's
  // already tracked, so no separate "completed" flag is needed anywhere.
  // ------------------------------------------------------------------
  var NEW_GAME_KEYS = ['escapeMaze', 'findHearts', 'luckyCard', 'defuseBomb', 'startAgain', 'dontBreak'];

  function isGameComplete(gameKey) {
    var ladder = LADDERS[gameKey];
    if (!ladder) return false;
    return (state(gameKey).messagesSeen || 0) >= ladder.length;
  }

  function allNewGamesComplete() {
    return NEW_GAME_KEYS.every(isGameComplete);
  }

  // Call with the game's current running milestone count (catches so far,
  // seconds survived, rounds won). Returns the next staged message text if
  // the player just crossed its threshold, otherwise null. Persists
  // messagesSeen so a reload never re-shows an already-seen line and a
  // fast-forwarded milestone never skips a line - it always advances one
  // step at a time on the very next check that qualifies.
  function checkMessageUnlock(gameKey, milestoneCount) {
    var ladder = LADDERS[gameKey];
    if (!ladder) return null;
    var st = state(gameKey);
    var idx = st.messagesSeen || 0;
    if (idx >= ladder.length) return null;
    var next = ladder[idx];
    if (milestoneCount >= next.at) {
      st.messagesSeen = idx + 1;
      global.Storage.save();
      return next.text;
    }
    return null;
  }

  // Shared Love Points award, identical currency used by Love Match and
  // Together Run, so a good run in any of these three games visibly grows
  // the same heart counter shown on the home screen.
  function awardLovePoints(amount) {
    if (!amount) return;
    global.Storage.state.lovePoints = Math.max(0, global.Storage.state.lovePoints + amount);
    global.Storage.save();
  }

  function recordResult(gameKey, field, value) {
    var st = state(gameKey);
    st.timesPlayed = (st.timesPlayed || 0) + 1;
    if (value > (st[field] || 0)) st[field] = value;
    global.Storage.save();
    return st;
  }

  // ------------------------------------------------------------------
  // Hub screen
  // ------------------------------------------------------------------
  function renderHub(container) {
    if (!container) return;
    container.innerHTML = '';
    GAMES.forEach(function (g) {
      var st = state(g.key);
      var card = document.createElement('button');
      card.type = 'button';
      card.className = 'mg-hub-card';
      card.setAttribute('data-nav', g.nav);
      var bestVal = st[g.bestKey] || 0;
      var bestText = '—';
      if (bestVal) {
        if (g.bestKey === 'bestTime') bestText = Math.floor(bestVal) + 's';
        else if (g.bestKey === 'bestDistance') bestText = Math.floor(bestVal) + 'm';
        else bestText = bestVal;
      }
      card.innerHTML =
        '<span class="mg-hub-card-icon">' + g.icon + '</span>' +
        '<span class="mg-hub-card-body">' +
          '<span class="mg-hub-card-title">' + g.title + '</span>' +
          '<span class="mg-hub-card-desc">' + g.desc + '</span>' +
          '<span class="mg-hub-card-best">' + g.bestLabel + ': ' + bestText + '</span>' +
        '</span>';
      container.appendChild(card);
    });
  }

  global.Minigames = {
    GAMES: GAMES,
    NEW_GAME_KEYS: NEW_GAME_KEYS,
    renderHub: renderHub,
    checkMessageUnlock: checkMessageUnlock,
    awardLovePoints: awardLovePoints,
    recordResult: recordResult,
    state: state,
    isGameComplete: isGameComplete,
    allNewGamesComplete: allNewGamesComplete
  };
})(window);
