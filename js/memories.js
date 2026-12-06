/* ==========================================================================
   Heartstride - memories.js
   "Our Memories" digital scrapbook. Every entry here is intentionally a
   placeholder: replace the title/date/description text (and swap the
   icon tile for a real photo) whenever the real memory is ready. The
   structure is designed so that is a simple data edit, nothing more.
   ========================================================================== */

(function (global) {
  'use strict';

  // Every "note" below is deliberately written in first person, as if
  // Abdulfatah is the one leaving it for Nadia to find - warm and specific
  // in tone even though the exact day/place is still a placeholder, so an
  // unlock reads as a real little love note and not a leftover TODO. The
  // "date" field intentionally avoids sounding like a broken instruction
  // ("Add the date") - see the "Adding real memories later" section of the
  // README for how to swap these for the real thing.
  var CATALOG = [
    { id: 'mem1', icon: '🌱', title: 'The Day We Started This', date: 'A date worth writing down', note: "I don't want to forget how this began, so I'm keeping a page for it. When you tell me the real story, this is where it lives.", trigger: { type: 'level', value: 3 } },
    { id: 'mem2', icon: '😄', title: 'A Laugh I Still Remember', date: 'One I haven’t stopped thinking about', note: "There's a version of your laugh that I hear in my head on ordinary days for no reason at all. This card is for that one.", trigger: { type: 'level', value: 7 } },
    { id: 'mem3', icon: '🌆', title: 'A Slow Afternoon', date: 'Somewhere unhurried', note: "Not every good memory is a big one. Some are just an afternoon where nothing happened except being near you, and that was enough.", trigger: { type: 'level', value: 12 } },
    { id: 'mem4', icon: '🌹', title: 'The Little Things', date: 'Too many to pick just one', note: "It's never the big gestures I remember most. It's the small, easy-to-miss things you do without thinking. This one's a placeholder for all of them.", trigger: { type: 'level', value: 16 } },
    { id: 'mem5', icon: '🌇', title: 'Falling For You', date: 'It happened slower than I noticed', note: "I don't think there was one exact moment. It was more like a slope I was already halfway down before I realized I was falling.", trigger: { type: 'level', value: 20 } },
    { id: 'mem6', icon: '🌧️', title: 'A Harder Day, Together', date: 'A day I’m glad wasn’t faced alone', note: "Not everything here is soft and easy. Some days were hard, and I'm keeping this one to remember that we got through it side by side.", trigger: { type: 'level', value: 24 } },
    { id: 'mem7', icon: '✨', title: 'Still Choosing This', date: 'Every day since, actually', note: "The beginning is easy to romanticize. What I actually want to remember is that I keep choosing this, on the ordinary days too.", trigger: { type: 'level', value: 28 } },
    { id: 'mem8', icon: '📍', title: 'Somewhere We Went', date: 'A place that’s ours now', note: "Some places stop being just places once you've been there with someone. I'll fill in exactly where this one is soon.", trigger: { type: 'fragment' } },
    { id: 'mem9', icon: '💌', title: 'Something You Said', date: 'Said quietly, kept carefully', note: "You said something once, almost in passing, and I've been carrying it around since. I want to write down the exact words while I still have them right.", trigger: { type: 'fragment' } },
    { id: 'mem10', icon: '🎵', title: 'A Song That Reminds Me of You', date: 'Plays differently now', note: "There's a song that used to just be a song. Now it's tangled up with you, and I hear it differently every time.", trigger: { type: 'fragment' } },
    { id: 'mem11', icon: '🌙', title: 'A Late Night Talk', date: 'Later than we meant to stay up', note: "Some of the realest conversations we've had happened way past when either of us meant to still be talking. This is one of those.", trigger: { type: 'fragment' } },
    { id: 'mem12', icon: '🍰', title: 'A Small Celebration', date: 'A little thing worth marking', note: "Not every celebration needs an occasion. Sometimes we just decided a day deserved a small celebration, and that was reason enough.", trigger: { type: 'fragment' } },
    { id: 'mem13', icon: '🗺️', title: 'Somewhere We Haven’t Been Yet', date: 'Still ahead of us', note: "This one isn't a memory yet. It's a place I want to take you, saved here as a promise instead of a photo.", trigger: { type: 'fragment' } },
    { id: 'mem14', icon: '❤️', title: 'This, Right Now', date: 'Today, actually', note: "This whole game is basically a long way of saying: right now, with you, is already something I want to remember.", trigger: { type: 'fragment' } }
  ];

  function unlockedList() { return global.Storage.state.memories.unlocked; }

  function unlock(id) {
    var list = unlockedList();
    if (list.indexOf(id) === -1) {
      list.push(id);
      global.Storage.save();
      return true;
    }
    return false;
  }

  function unlockByLevel(levelId) {
    var changed = false;
    CATALOG.forEach(function (m) {
      if (m.trigger.type === 'level' && m.trigger.value === levelId) {
        if (unlock(m.id)) changed = true;
      }
    });
    return changed;
  }

  function unlockNextFragment() {
    var next = CATALOG.find(function (m) { return m.trigger.type === 'fragment' && unlockedList().indexOf(m.id) === -1; });
    if (next) { unlock(next.id); return next; }
    return null;
  }

  function render() {
    var grid = document.getElementById('memoriesGrid');
    if (!grid) return;
    grid.innerHTML = CATALOG.map(function (m) {
      var isUnlocked = unlockedList().indexOf(m.id) !== -1;
      return '<div class="memory-card' + (isUnlocked ? '' : ' locked') + '" data-id="' + m.id + '">' +
        '<div class="memory-card-img">' + (isUnlocked ? m.icon : '&#128274;') + '</div>' +
        '<div class="memory-card-info"><h5>' + (isUnlocked ? m.title : 'Locked Memory') + '</h5>' +
        '<span>' + (isUnlocked ? m.date : 'Keep playing to unlock') + '</span></div>' +
      '</div>';
    }).join('');

    Array.prototype.forEach.call(grid.querySelectorAll('.memory-card'), function (card) {
      card.onclick = function () {
        var id = card.getAttribute('data-id');
        var m = CATALOG.find(function (x) { return x.id === id; });
        if (!m || unlockedList().indexOf(id) === -1) return;
        openDetail(m);
      };
    });
  }

  function openDetail(m) {
    var card = document.getElementById('memoryDetailCard');
    card.innerHTML =
      '<div class="memory-img-full">' + m.icon + '</div>' +
      '<span class="memory-date">' + m.date + '</span>' +
      '<h3>' + m.title + '</h3>' +
      '<p>' + (m.note || global.Messages.memoryLine()) + '</p>' +
      '<button class="btn btn-ghost" id="memoryCloseBtn" type="button">Close</button>';
    document.getElementById('memoryDetailOverlay').classList.add('active');
    document.getElementById('memoryCloseBtn').onclick = function () {
      document.getElementById('memoryDetailOverlay').classList.remove('active');
    };
    global.AudioSys.play('click');
  }

  var Memories = {
    CATALOG: CATALOG,
    render: render,
    unlockByLevel: unlockByLevel,
    unlockNextFragment: unlockNextFragment,
    countUnlocked: function () { return unlockedList().length; },
    total: function () { return CATALOG.length; }
  };

  global.Memories = Memories;

  global.HSBus.on('match3:levelComplete', function (data) {
    if (!data || !data.isNew) return;
    var changed = unlockByLevel(data.level.id);
    if (changed) {
      var m = CATALOG.find(function (x) { return x.trigger.type === 'level' && x.trigger.value === data.level.id; });
      global.HSBus.emit('memory:unlocked', m);
    }
  });

  global.HSBus.on('memories:unlockRandom', function () {
    var m = unlockNextFragment();
    if (m) global.HSBus.emit('memory:unlocked', m);
  });
})(window);
