/* ==========================================================================
   Heartstride - wardrobe.js
   Original clothing catalog and unlock/equip logic for both characters.
   Every item is described declaratively (slot, shape, color) so the SVG
   renderer in characters.js can draw it without needing image assets.
   ========================================================================== */

(function (global) {
  'use strict';

  var ITEMS = [
    // ---------------- MALE : top ----------------
    { id: 'm_shirt_basic', gender: 'male', slot: 'top', shape: 'tee', name: 'Everyday Tee', color: '#5b8ef2', cost: 0 },
    { id: 'm_top_hoodie_plum', gender: 'male', slot: 'top', shape: 'hoodie', name: 'Plum Hoodie', color: '#7a4fb0', cost: 120 },
    { id: 'm_top_jacket_navy', gender: 'male', slot: 'top', shape: 'jacket', name: 'Night Jacket', color: '#2b3350', accent: '#ffb199', cost: 180 },
    { id: 'm_top_tee_sunset', gender: 'male', slot: 'top', shape: 'tee', name: 'Sunset Tee', color: '#ff8a5b', cost: 90 },
    { id: 'm_top_hoodie_forest', gender: 'male', slot: 'top', shape: 'hoodie', name: 'Forest Hoodie', color: '#3f8a5f', cost: 140 },

    // ---------------- MALE : bottom ----------------
    { id: 'm_pants_basic', gender: 'male', slot: 'bottom', shape: 'trousers', name: 'Classic Trousers', color: '#33313f', cost: 0 },
    { id: 'm_bottom_jeans', gender: 'male', slot: 'bottom', shape: 'jeans', name: 'Faded Jeans', color: '#4a6fa5', cost: 80 },
    { id: 'm_bottom_shorts', gender: 'male', slot: 'bottom', shape: 'shorts', name: 'Weekend Shorts', color: '#c96b4a', cost: 70 },

    // ---------------- MALE : shoes ----------------
    { id: 'm_shoes_basic', gender: 'male', slot: 'shoes', shape: 'sneaker', name: 'Classic Sneakers', color: '#eeeeee', cost: 0 },
    { id: 'm_shoes_boots', gender: 'male', slot: 'shoes', shape: 'boots', name: 'Trail Boots', color: '#5c4230', cost: 100 },
    { id: 'm_shoes_gold', gender: 'male', slot: 'shoes', shape: 'sneaker', name: 'Golden Runners', color: '#ffd166', cost: 220 },

    // ---------------- MALE : accessory ----------------
    { id: 'm_acc_cap', gender: 'male', slot: 'accessory', shape: 'cap', name: 'Backwards Cap', color: '#e8447a', cost: 60 },
    { id: 'm_acc_watch', gender: 'male', slot: 'accessory', shape: 'watch', name: 'Traveler Watch', color: '#ffd166', cost: 90 },
    { id: 'm_acc_glasses', gender: 'male', slot: 'accessory', shape: 'glasses', name: 'Round Glasses', color: '#2a1a33', cost: 70 },

    // ---------------- FEMALE : top ----------------
    { id: 'f_dress_basic', gender: 'female', slot: 'top', shape: 'dress', name: 'Everyday Dress', color: '#ff5d8f', cost: 0 },
    { id: 'f_top_dress_lilac', gender: 'female', slot: 'top', shape: 'dress', name: 'Lilac Twirl Dress', color: '#c9a7ff', cost: 150 },
    { id: 'f_top_dress_gold', gender: 'female', slot: 'top', shape: 'dress', name: 'Golden Hour Dress', color: '#ffb347', cost: 220 },
    { id: 'f_top_blouse', gender: 'female', slot: 'top', shape: 'blouse', name: 'Soft Blouse', color: '#fff3e6', accent: '#ff5d8f', cost: 90 },
    { id: 'f_top_hoodie_rose', gender: 'female', slot: 'top', shape: 'hoodie', name: 'Rose Hoodie', color: '#e8447a', cost: 130 },
    { id: 'f_top_tee', gender: 'female', slot: 'top', shape: 'tee', name: 'Sunny Tee', color: '#ffd166', cost: 80 },

    // ---------------- FEMALE : bottom (ignored when top shape is dress) ----------------
    { id: 'f_bottom_skirt', gender: 'female', slot: 'bottom', shape: 'skirt', name: 'Twirl Skirt', color: '#c9a7ff', cost: 70 },
    { id: 'f_bottom_jeans', gender: 'female', slot: 'bottom', shape: 'jeans', name: 'Comfy Jeans', color: '#4a6fa5', cost: 80 },
    { id: 'f_bottom_shorts', gender: 'female', slot: 'bottom', shape: 'shorts', name: 'Sunny Shorts', color: '#ff8a5b', cost: 70 },

    // ---------------- FEMALE : shoes ----------------
    { id: 'f_shoes_basic', gender: 'female', slot: 'shoes', shape: 'sneaker', name: 'Classic Sneakers', color: '#eeeeee', cost: 0 },
    { id: 'f_shoes_heels', gender: 'female', slot: 'shoes', shape: 'heels', name: 'Sunset Heels', color: '#e8447a', cost: 130 },
    { id: 'f_shoes_gold', gender: 'female', slot: 'shoes', shape: 'sneaker', name: 'Golden Runners', color: '#ffd166', cost: 220 },

    // ---------------- FEMALE : hair ----------------
    { id: 'f_hair_basic', gender: 'female', slot: 'hair', shape: 'basic', name: 'Down & Natural', color: '#3a2a20', cost: 0 },
    { id: 'f_hair_bow', gender: 'female', slot: 'hair', shape: 'bow', name: 'Rose Bow', color: '#ff5d8f', cost: 60 },
    { id: 'f_hair_flower', gender: 'female', slot: 'hair', shape: 'flowerCrown', name: 'Flower Crown', color: '#ffd166', cost: 150 },
    { id: 'f_hair_band', gender: 'female', slot: 'hair', shape: 'headband', name: 'Gold Headband', color: '#ffd166', cost: 90 },

    // ---------------- FEMALE : accessory ----------------
    { id: 'f_acc_necklace', gender: 'female', slot: 'accessory', shape: 'necklace', name: 'Heart Necklace', color: '#ffd166', cost: 80 },
    { id: 'f_acc_earrings', gender: 'female', slot: 'accessory', shape: 'earrings', name: 'Star Earrings', color: '#c9a7ff', cost: 60 }
  ];

  var byId = {};
  ITEMS.forEach(function (it) { byId[it.id] = it; });

  var SLOT_ORDER = { male: ['top', 'bottom', 'shoes', 'accessory'], female: ['hair', 'top', 'bottom', 'shoes', 'accessory'] };
  var SLOT_LABEL = { top: 'Top', bottom: 'Bottom', shoes: 'Shoes', accessory: 'Accessory', hair: 'Hair' };

  function state() { return global.Storage.state.wardrobe; }

  var Wardrobe = {
    ITEMS: ITEMS,
    SLOT_ORDER: SLOT_ORDER,
    SLOT_LABEL: SLOT_LABEL,

    getItem: function (id) { return byId[id] || null; },

    itemsFor: function (gender, slot) {
      return ITEMS.filter(function (it) { return it.gender === gender && it.slot === slot; });
    },

    isUnlocked: function (gender, id) {
      return state().unlocked[gender].indexOf(id) !== -1;
    },

    unlock: function (gender, id) {
      var arr = state().unlocked[gender];
      if (arr.indexOf(id) === -1) arr.push(id);
    },

    tryPurchase: function (gender, id) {
      var item = byId[id];
      if (!item) return { ok: false, reason: 'missing' };
      if (this.isUnlocked(gender, id)) return { ok: true, alreadyOwned: true };
      var st = global.Storage.state;
      if (st.lovePoints < item.cost) return { ok: false, reason: 'points' };
      st.lovePoints -= item.cost;
      this.unlock(gender, id);
      global.Storage.save();
      return { ok: true };
    },

    equip: function (gender, slot, id) {
      state().equipped[gender][slot] = id;
      // a dress replaces the bottom slot visually
      global.Storage.save();
    },

    getEquipped: function (gender) {
      return state().equipped[gender];
    },

    getEquippedItem: function (gender, slot) {
      var id = state().equipped[gender][slot];
      return id ? byId[id] : null;
    }
  };

  global.Wardrobe = Wardrobe;
})(window);
