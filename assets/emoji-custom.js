/* Nokveth Chat — emoji made from a photo.
 * ---------------------------------------------------------------------------
 * A custom emoji is a PNG plus one character from the Unicode private use
 * area, U+E000 upward. That character travels inside a normal message text, so
 * nothing about messages, replies, search, edits or the push payload has to
 * change: the text is a string like any other, and only the renderer turns the
 * character into a picture.
 *
 * The pictures live in the sticker collection the site already has (a sticker
 * with a `code` field), so no new collection, no new rule and no second upload
 * path: the same Cloudinary preset, the same permissions, the same delete.
 *
 *   NokvethEmoji.fromStickers(list)   the sticker list, as it arrives
 *   NokvethEmoji.list                 [{ code, char, url, name }]
 *   NokvethEmoji.nextCode()           the first free code
 *   NokvethEmoji.inject(html)         characters -> <img>, everything else as is
 */
(function () {
  'use strict';

  /* the private use area is split: the product's own emoji set owns
     U+E000..U+E0FF and this maker owns everything from its ceiling upward.
     The ceiling is read at call time, so it does not matter whether the set's
     data file has loaded yet, and this file never calls into that module. */
  var FLOOR = 0xE100;
  var LAST = 0xF8FF;
  var items = [];

  function base() {
    var c = window.NOK_NKV_CEILING;
    return typeof c === 'number' && c >= FLOOR && c < LAST ? c : FLOOR;
  }

  function charOf(code) {
    return code >= base() && code <= LAST ? String.fromCharCode(code) : '';
  }

  function rebuild(stickers) {
    items = (stickers || []).filter(function (s) {
      return s && typeof s.code === 'number' && s.code >= base() && s.code <= LAST && s.url;
    }).sort(function (a, b) { return a.code - b.code; }).map(function (s) {
      return { code: s.code, char: charOf(s.code), url: s.url, name: s.name || 'emoji' };
    });
  }

  function nextCode() {
    var used = {};
    items.forEach(function (i) { used[i.code] = true; });
    for (var c = base(); c <= LAST; c++) if (!used[c]) return c;
    return 0;
  }

  function escAttr(s) {
    return String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/"/g, '&quot;')
      .replace(/</g, '&lt;').replace(/>/g, '&gt;');
  }

  /* the text has already been escaped and formatted by the time it gets here,
     so the only thing to find is a private-use character: no markup is read
     from the message, and an unknown character is left exactly as it was */
  function inject(html) {
    if (!items.length || !html) return html;
    var map = {};
    items.forEach(function (i) { map[i.char] = i; });
    /* only this maker's own block: a character below the ceiling belongs to
       the product's set and is left exactly as it arrived */
    var low = base().toString(16).toUpperCase();
    var re = new RegExp('[\\u' + low + '-\\uF8FF]', 'g');
    return String(html).replace(re, function (ch) {
      var e = map[ch];
      if (!e) return ch;
      return '<img class="nke" src="' + escAttr(e.url) + '" alt="' + escAttr(e.name) +
        '" title="' + escAttr(e.name) + '" draggable="false">';
    });
  }

  window.NokvethEmoji = {
    get base() { return base(); },
    LAST: LAST,
    get list() { return items.slice(); },
    fromStickers: rebuild,
    nextCode: nextCode,
    charOf: charOf,
    inject: inject
  };
})();
