/* ==========================================================================
   Heartstride - characters.js
   Original stylized SVG character renderer for the male and female leads.
   Used on the cinematic, home screen and wardrobe preview. The 3D runner
   uses its own low-poly Three.js figures built in runner.js, driven by
   the same wardrobe colors for visual continuity.
   ========================================================================== */

(function (global) {
  'use strict';

  var SKIN_MALE = '#e0a879';
  var SKIN_FEMALE = '#e8b48c';
  var MALE_HAIR = '#2c1f18';

  function shade(hex, amt) {
    var c = hex.replace('#', '');
    if (c.length === 3) c = c.split('').map(function (ch) { return ch + ch; }).join('');
    var num = parseInt(c, 16);
    var r = Math.min(255, Math.max(0, (num >> 16) + amt));
    var g = Math.min(255, Math.max(0, ((num >> 8) & 0xff) + amt));
    var b = Math.min(255, Math.max(0, (num & 0xff) + amt));
    return '#' + ((1 << 24) + (r << 16) + (g << 8) + b).toString(16).slice(1);
  }

  function hairPath(gender, hairItem) {
    if (gender === 'male') {
      return '<path d="M31 26 Q34 8 50 8 Q66 8 69 26 Q69 15 50 14 Q31 15 31 26 Z" fill="' + MALE_HAIR + '"/>' +
             '<path d="M31 24 Q29 32 33 38 Q31 30 34 24 Z" fill="' + MALE_HAIR + '"/>' +
             '<path d="M69 24 Q71 32 67 38 Q69 30 66 24 Z" fill="' + MALE_HAIR + '"/>';
    }
    var color = (hairItem && hairItem.color) || '#3a2a20';
    var base = '<path d="M28 24 Q30 6 50 6 Q70 6 72 24 Q73 42 66 52 Q70 34 62 20 Q56 12 50 12 Q44 12 38 20 Q30 34 34 52 Q27 42 28 24 Z" fill="' + color + '"/>';
    var extra = '';
    var shape = hairItem ? hairItem.shape : 'basic';
    if (shape === 'bow') {
      extra = '<g transform="translate(64,14) rotate(18)"><path d="M-8 0 L0 -6 L0 6 Z" fill="' + shade(color === '#3a2a20' ? '#ff5d8f' : color, 0) + '" fill-opacity="0"/></g>' +
              '<g transform="translate(63,12)"><circle r="4" fill="#ff5d8f"/><path d="M-9 0 Q-2 -6 0 0 Q-2 6 -9 0 Z" fill="#ff5d8f"/><path d="M9 0 Q2 -6 0 0 Q2 6 9 0 Z" fill="#ff5d8f"/></g>';
    } else if (shape === 'flowerCrown') {
      extra = '<g fill="#ffd166">' +
        '<circle cx="34" cy="14" r="3.4"/><circle cx="42" cy="8" r="3.4"/><circle cx="52" cy="7" r="3.4"/><circle cx="61" cy="10" r="3.4"/><circle cx="67" cy="17" r="3.4"/>' +
        '</g><g fill="#ff5d8f"><circle cx="34" cy="14" r="1.6"/><circle cx="42" cy="8" r="1.6"/><circle cx="52" cy="7" r="1.6"/><circle cx="61" cy="10" r="1.6"/><circle cx="67" cy="17" r="1.6"/></g>';
    } else if (shape === 'headband') {
      extra = '<rect x="29" y="10" width="42" height="5" rx="2.5" fill="' + color + '" />';
    }
    return base + extra;
  }

  function topShapePath(item, skin) {
    var color = item ? item.color : '#5b8ef2';
    var accent = item ? (item.accent || shade(color, -30)) : shade(color, -30);
    var shape = item ? item.shape : 'tee';

    if (shape === 'dress') {
      return '<path d="M34 48 Q50 43 66 48 L79 150 Q50 160 21 150 Z" fill="' + color + '"/>' +
             '<path d="M34 48 Q50 43 66 48 L64 62 Q50 66 36 62 Z" fill="' + shade(color, 18) + '" opacity=".55"/>';
    }
    if (shape === 'hoodie') {
      return '<ellipse cx="50" cy="45" rx="15" ry="8" fill="' + shade(color, -18) + '"/>' +
             '<path d="M32 50 Q50 44 68 50 L66 96 Q50 101 34 96 Z" fill="' + color + '"/>' +
             '<circle cx="46" cy="70" r="1.6" fill="' + accent + '"/><circle cx="54" cy="70" r="1.6" fill="' + accent + '"/>' +
             '<path d="M46 68 Q50 76 54 68" stroke="' + accent + '" stroke-width="1.4" fill="none"/>';
    }
    if (shape === 'jacket') {
      return '<path d="M32 50 Q50 44 68 50 L66 96 Q50 101 34 96 Z" fill="' + color + '"/>' +
             '<path d="M50 50 L48 96" stroke="' + accent + '" stroke-width="2"/>' +
             '<path d="M33 52 L40 96" stroke="' + accent + '" stroke-width="1.5" opacity=".6"/>';
    }
    if (shape === 'blouse') {
      return '<path d="M33 49 Q50 43 67 49 L64 97 Q50 103 36 97 Z" fill="' + color + '"/>' +
             '<path d="M36 97 Q50 92 64 97 L67 101 Q50 107 33 101 Z" fill="' + color + '"/>';
    }
    // tee (default)
    return '<path d="M34 49 Q50 44 66 49 L64 95 Q50 100 36 95 Z" fill="' + color + '"/>';
  }

  function bottomShapePath(item, gender, isDress) {
    if (isDress) return ''; // dress already covers legs
    var color = item ? item.color : (gender === 'male' ? '#33313f' : '#4a6fa5');
    var shape = item ? item.shape : (gender === 'male' ? 'trousers' : 'jeans');
    var hemY = (shape === 'shorts') ? 118 : (shape === 'skirt' ? 122 : 168);
    var out = '<path d="M36 96 L34 ' + hemY + ' L48 ' + hemY + ' L49 96 Z" fill="' + color + '"/>' +
              '<path d="M64 96 L66 ' + hemY + ' L52 ' + hemY + ' L51 96 Z" fill="' + color + '"/>';
    if (shape === 'skirt') {
      out += '<path d="M33 96 Q50 90 67 96 L70 122 Q50 128 30 122 Z" fill="' + color + '"/>';
    }
    return out;
  }

  function legFillBelow(item, gender, isDress) {
    var skin = gender === 'male' ? shade(SKIN_MALE, -6) : shade(SKIN_FEMALE, -6);
    if (!isDress) return '';
    // bare legs below dress hem
    return '<path d="M40 150 L38 168 L48 168 L49 150 Z" fill="' + skin + '"/>' +
           '<path d="M60 150 L62 168 L52 168 L51 150 Z" fill="' + skin + '"/>';
  }

  function shoesPath(item, isDress) {
    var color = item ? item.color : '#eeeeee';
    var shape = item ? item.shape : 'sneaker';
    var y = isDress ? 168 : 168;
    if (shape === 'heels') {
      return '<path d="M34 ' + y + ' L48 ' + y + ' L49 ' + (y + 10) + ' L36 ' + (y + 12) + ' Z" fill="' + color + '"/>' +
             '<path d="M52 ' + y + ' L66 ' + y + ' L64 ' + (y + 12) + ' L51 ' + (y + 10) + ' Z" fill="' + color + '"/>';
    }
    if (shape === 'boots') {
      return '<rect x="33" y="' + (y - 4) + '" width="16" height="16" rx="4" fill="' + color + '"/>' +
             '<rect x="51" y="' + (y - 4) + '" width="16" height="16" rx="4" fill="' + color + '"/>';
    }
    return '<rect x="33" y="' + y + '" width="17" height="10" rx="5" fill="' + color + '"/>' +
           '<rect x="50" y="' + y + '" width="17" height="10" rx="5" fill="' + color + '"/>';
  }

  function accessoryPath(item, gender) {
    if (!item) return '';
    var shape = item.shape, color = item.color;
    if (shape === 'cap') return '<path d="M33 24 Q50 10 67 24 Q67 18 50 16 Q33 18 33 24 Z" fill="' + color + '"/><rect x="60" y="21" width="14" height="4" rx="2" fill="' + color + '"/>';
    if (shape === 'glasses') return '<circle cx="43" cy="30" r="6" fill="none" stroke="' + color + '" stroke-width="2"/><circle cx="57" cy="30" r="6" fill="none" stroke="' + color + '" stroke-width="2"/><line x1="49" y1="30" x2="51" y2="30" stroke="' + color + '" stroke-width="2"/>';
    if (shape === 'watch') return '<rect x="27" y="76" width="7" height="5" rx="1.5" fill="' + color + '"/>';
    if (shape === 'necklace') return '<path d="M42 52 Q50 60 58 52" stroke="' + color + '" stroke-width="1.6" fill="none"/><circle cx="50" cy="59" r="2.4" fill="' + color + '"/>';
    if (shape === 'earrings') return '<circle cx="32" cy="34" r="1.8" fill="' + color + '"/><circle cx="68" cy="34" r="1.8" fill="' + color + '"/>';
    return '';
  }

  function buildFigureSVG(gender, equipped, opts) {
    opts = opts || {};
    var skin = gender === 'male' ? SKIN_MALE : SKIN_FEMALE;
    var top = equipped.top ? global.Wardrobe.getItem(equipped.top) : null;
    var bottom = equipped.bottom ? global.Wardrobe.getItem(equipped.bottom) : null;
    var shoes = equipped.shoes ? global.Wardrobe.getItem(equipped.shoes) : null;
    var accessory = equipped.accessory ? global.Wardrobe.getItem(equipped.accessory) : null;
    var hair = gender === 'female' && equipped.hair ? global.Wardrobe.getItem(equipped.hair) : null;
    var isDress = top && top.shape === 'dress';

    var innerArmSide = gender === 'male' ? 'right' : 'left'; // arm that reaches toward partner
    var armReachClass = opts.handsLinked ? ' reach' : '';

    var svg = '' +
      '<svg viewBox="0 0 100 190" class="hs-body" data-gender="' + gender + '">' +
        '<ellipse cx="50" cy="184" rx="24" ry="5" fill="rgba(0,0,0,.25)"/>' +
        '<g class="hs-leg-back">' + bottomShapePath(bottom, gender, isDress) + legFillBelow(bottom, gender, isDress) + '</g>' +
        '<g class="hs-shoes">' + shoesPath(shoes, isDress) + '</g>' +
        '<g class="hs-arm hs-arm-outer" style="transform-origin:' + (gender === 'male' ? '33px 52px' : '67px 52px') + '">' +
          '<path d="M' + (gender === 'male' ? '33 52 Q26 70 30 88' : '67 52 Q74 70 70 88') + '" stroke="' + skin + '" stroke-width="9" stroke-linecap="round" fill="none"/>' +
        '</g>' +
        '<g class="hs-torso">' + topShapePath(top, skin) + '</g>' +
        '<g class="hs-arm hs-arm-inner ' + armReachClass + '" style="transform-origin:' + (gender === 'male' ? '67px 52px' : '33px 52px') + '">' +
          '<path d="' + (gender === 'male' ? 'M67 52 Q76 66 78 82' : 'M33 52 Q24 66 22 82') + '" stroke="' + skin + '" stroke-width="9" stroke-linecap="round" fill="none"/>' +
          '<circle cx="' + (gender === 'male' ? '78' : '22') + '" cy="83" r="5.4" fill="' + skin + '" class="hs-hand"/>' +
        '</g>' +
        (accessory && accessory.shape === 'watch' && gender === 'male' ? accessoryPath(accessory, gender) : '') +
        '<g class="hs-head">' +
          '<circle cx="50" cy="28" r="17" fill="' + skin + '"/>' +
          '<circle cx="43" cy="29" r="1.6" fill="#2a1a33"/><circle cx="57" cy="29" r="1.6" fill="#2a1a33"/>' +
          '<path d="M45 35 Q50 38 55 35" stroke="#a85a5a" stroke-width="1.6" fill="none" stroke-linecap="round"/>' +
          '<circle cx="38" cy="33" r="3" fill="#ff9baa" opacity=".35"/><circle cx="62" cy="33" r="3" fill="#ff9baa" opacity=".35"/>' +
        '</g>' +
        '<g class="hs-hair">' + hairPath(gender, hair) + '</g>' +
        (accessory && accessory.shape !== 'watch' ? accessoryPath(accessory, gender) : '') +
      '</svg>';
    return svg;
  }

  var Characters = {
    render: function (gender, opts) {
      opts = opts || {};
      var equipped = global.Wardrobe.getEquipped(gender);
      return buildFigureSVG(gender, equipped, opts);
    },

    // Renders the couple into a container, honoring who leads (left position).
    renderCouple: function (container, opts) {
      opts = opts || {};
      var lead = (global.Storage.state.leadPartner) || 'male';
      var order = lead === 'male' ? ['male', 'female'] : ['female', 'male'];
      var handsLinked = !!opts.handsLinked;

      container.innerHTML =
        '<div class="hs-couple">' +
          '<div class="hs-figure ' + order[0] + ' ' + (order[0] === lead ? 'lead' : 'follow') + '">' + this.render(order[0], { handsLinked: handsLinked }) + '</div>' +
          '<div class="hs-hands-link' + (handsLinked ? ' linked' : '') + '"></div>' +
          '<div class="hs-figure ' + order[1] + ' ' + (order[1] === lead ? 'lead' : 'follow') + '">' + this.render(order[1], { handsLinked: handsLinked }) + '</div>' +
        '</div>';
    },

    palette: function (gender) {
      var equipped = global.Wardrobe.getEquipped(gender);
      var top = equipped.top ? global.Wardrobe.getItem(equipped.top) : null;
      var bottom = equipped.bottom ? global.Wardrobe.getItem(equipped.bottom) : null;
      var shoes = equipped.shoes ? global.Wardrobe.getItem(equipped.shoes) : null;
      var hair = gender === 'female' && equipped.hair ? global.Wardrobe.getItem(equipped.hair) : null;
      return {
        skin: gender === 'male' ? SKIN_MALE : SKIN_FEMALE,
        top: top ? top.color : (gender === 'male' ? '#5b8ef2' : '#ff5d8f'),
        bottom: bottom ? bottom.color : '#33313f',
        shoes: shoes ? shoes.color : '#eeeeee',
        hair: gender === 'male' ? MALE_HAIR : (hair ? hair.color : '#3a2a20'),
        isDress: !!(top && top.shape === 'dress')
      };
    }
  };

  global.Characters = Characters;
})(window);
