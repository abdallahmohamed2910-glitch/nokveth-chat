/* Nokveth's own emoji — the set the user asked for.
 * Each one is one private-use character, so a message stays plain text: the
 * character travels like any other letter and every device draws it from the
 * artwork, never from a system font. The animation lives next door in
 * assets/nokveth/<name>.webp (animated WebP); the still tile is assets/emoji/<hex>.png.
 */
(function () {
  'use strict';
  var SET = [
    ['e000', 'clap',     'ضرب كف على كف',      ['clap', 'kaf', 'slap', 'تصفيق', 'تسفيق', 'حسي الله', 'hassy allah']],
    ['e001', 'forehead', 'الضربة على الجبهة',   ['forehead', 'facepalm', 'جبهه', 'ضربه على الجبهه', 'head slap']],
    ['e002', 'hair',     'الشد في الشعر',       ['hair', 'pull hair', 'شعر', 'شد الشعر', 'hair pull']],
    ['e003', 'slap',     'اللطم على الخدود',    ['cheeks', 'latm', 'لطم', 'خدود', 'wail', 'slap cheeks']],
    ['e004', 'hips',     'إيد على الوسط',       ['hips', 'waist', 'وسط', 'ايد على الوسط', 'hands on hips']],
    ['e005', 'chest',    'قبضة على القلب',      ['heart', 'fist', 'قلب', 'قبضه', 'chest', 'fist on heart']],
    ['e006', 'bite',     'العض على الصوابع',    ['bite', 'fingers', 'عض', 'صوابع', 'finger bite']],
    ['e007', 'ya-lahwi', 'الولولة والنسب',      ['wail', 'نواح', 'ولوله', 'نسب', 'lament', 'cry loudly']]
  ];
  var CUSTOM = [], APNG = {}, MAP = {};
  SET.forEach(function (r) {
    var ch = String.fromCodePoint(parseInt(r[0], 16));
    APNG[r[0]] = 'assets/nokveth/' + r[1] + '.webp';
    MAP[ch] = r[0] + '.png';
    CUSTOM.push({ code: ch, src: 'assets/emoji/' + r[0] + '.png', name: r[2], k: r[3], hex: r[0], id: r[1] });
  });
  /* ---- the private-use range ------------------------------------------------
     These eight characters are permanent and the same for everybody, so they
     own the bottom of the private-use area: U+E000 to U+E0FF is the product's
     own block, and nothing else may allocate inside it. Anything that hands
     out characters for emoji people make themselves starts at U+E100, which is
     what NOK_NKV_CEILING says, so the two can never collide and neither has to
     ask the other at runtime. */
  window.NOK_NKV_RANGE = { from: 0xE000, to: 0xE0FF };
  window.NOK_NKV_CEILING = 0xE100;

  /* the set moves as its own animation files, so there is no Lottie path here */
  window.NOK_NKV = window.NOK_NKV || {};
  window.NOK_APNG = window.NOK_APNG || {};
  for (var h in APNG) window.NOK_APNG[h] = APNG[h];
  window.NOK_CUSTOM = CUSTOM;    /* the picker's Nokveth category */
  window.NOK_NKV_MAP = MAP;      /* character -> still tile */
  window.__nokSetReady = 1;
})();
