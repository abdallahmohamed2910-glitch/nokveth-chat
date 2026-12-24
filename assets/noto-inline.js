/* Nokveth - the still half of the emoji set.
 *
 * emoji-inline.js decides what a message draws: an animated WebP where the site
 * has one, a tile from the sprite where it does not. That left two problems he
 * could see: an emoji whose animation is a 72px bitmap looks soft when a big
 * message draws it at 88px, and an emoji the sprite has no cell for is drawn as
 * a bare character, which is an empty box.
 *
 * This file sits on top of it and changes nothing that already works. For each
 * emoji in a message it picks the first of three that exists:
 *
 *   1. a Noto Lottie      - the tile the animator already swaps for the vector,
 *   2. the site's animation - left exactly as it is, it still moves,
 *   3. the Noto vector     - a still drawn at the message's own size.
 *
 * So nothing is upscaled, nothing is left as an empty box, and no emoji that
 * animates today stops animating.
 *
 * It is additive on purpose: emoji-inline.js is minified, and this way the whole
 * change is one file plus one script tag, and taking the tag out puts the old
 * renderer back.
 */
(function () {
  'use strict';

  var M = window.NOK_NOTO;
  if (!M || !window.NOK_EMOJIFY) return;
  var SVG = M.svg || {};
  var FLAG = M.flag || {};
  var LOTTIE = {};
  (window.NOK_LOTTIE || []).forEach(function (k) { LOTTIE[k] = 1; });

  /* the codepoint key the tables use: lowercase hex joined with '-', one part
     per code point, so a joined emoji keeps its 200d parts */
  function keyOf(text) {
    var s = String(text == null ? '' : text), out = '', i, c;
    for (i = 0; i < s.length; i++) {
      c = s.codePointAt(i);
      if (i) out += '-';
      out += c.toString(16);
      if (c > 65535) i++;
    }
    return out;
  }

  /* the same shape emoji-inline.js gives a sprite tile, so the animator picks it
     up and swaps in the Lottie on its own */
  function lottieTile(ch, original) {
    var s = document.createElement('span');
    s.className = 'nkemo-anim';
    s.setAttribute('data-e', ch);
    s.setAttribute('draggable', 'false');
    var key = keyOf(ch);

    /* The site's loader only loads into a node that is already on the page, and
       it answers yes for any codepoint in its list whether or not it actually
       loaded anything. Starting it before the node is inserted therefore did
       nothing at all, and the emoji played the animation it had and then went
       blank when this node took its place. So the start waits for the node to
       be in the page, and the check afterwards is the animation itself: if
       there is nothing in the span a moment later, the node that was there
       before goes back, so the worst case is the art it already had. */
    function start() {
      if (!s.parentNode) return;
      if (window.NOK_LOTTIE_INTO) {
        try { window.NOK_LOTTIE_INTO(s, key); } catch (e) {}
      }
      setTimeout(function () {
        if (!s.parentNode) return;
        if (s.querySelector('svg') || s.__anim) return;
        var back = original || document.createTextNode(ch);
        if (back.parentNode) back.parentNode.removeChild(back);
        s.parentNode.replaceChild(back, s);
      }, 1500);
    }
    setTimeout(start, 0);
    return s;
  }

  function stillImg(src, ch) {
    var img = document.createElement('img');
    img.className = 'nkemo nke';
    img.setAttribute('src', src);
    img.setAttribute('alt', ch);
    img.setAttribute('data-e', ch);
    img.setAttribute('draggable', 'false');
    img.setAttribute('decoding', 'async');
    return img;
  }

  function stillFor(key) {
    return SVG[key] || FLAG[key] || '';
  }

  /* one emoji, in the order above. Returns null when the node is already right. */
  function wanted(node) {
    var ch = node.getAttribute('data-e') || node.getAttribute('alt') || '';
    if (!ch) return null;
    var key = keyOf(ch);
    var hasLottie = !!LOTTIE[key];
    var isRaster = node.classList && node.classList.contains('nkemo-apng');
    var isTile = node.classList && node.classList.contains('nk-spr');
    var src = stillFor(key);
    if (hasLottie) {
      /* rung 1: it should be the tile the animator turns into the Lottie */
      if (isRaster) return lottieTile(ch, node);
      return null;
    }
    /* rung 2: no Lottie, and the site animates it - leave it exactly as it is */
    if (isRaster) return null;
    /* rung 3: nothing animates it, so it should be the vector, not a tile */
    if (isTile && src) return stillImg(src, ch);
    return null;
  }

  var SWAP = { 'img': 1, 'span': 1 };

  function fixNode(node) {
    if (!node || node.nodeType !== 1 || !SWAP[node.tagName.toLowerCase()]) return 0;
    if (!node.classList) return 0;
    if (!node.classList.contains('nkemo')) return 0;
    var replacement = wanted(node);
    if (!replacement) return 0;
    if (node.parentNode) node.parentNode.replaceChild(replacement, node);
    return 1;
  }

  /* the bare-character case: an emoji the sprite has no cell for was written as
     the character itself, and the system font draws a box or something else */
  var EMOJI = /(\p{Extended_Pictographic}(?:\uFE0F)?(?:\u200D\p{Extended_Pictographic}(?:\uFE0F)?)*(?:\p{Emoji_Modifier})?)|[\u{1F1E6}-\u{1F1FF}]{2}/gu;
  var SKIP = { CODE: 1, PRE: 1, TEXTAREA: 1, SCRIPT: 1, STYLE: 1 };

  function fixText(el) {
    var walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT, null);
    var nodes = [], node, n;
    while ((node = walker.nextNode())) {
      var par = node.parentNode;
      if (!par || par.nodeType !== 1) continue;
      if (SKIP[par.tagName]) continue;
      if (par.classList && (par.classList.contains('nkemo') || par.classList.contains('nke') || par.classList.contains('nkemo-anim'))) continue;
      if (!par.closest || !par.closest('.msg-text, .reply-quote, .reply-text, .reaction, .react-emoji, .search-hit, .sched-text, .watch-toast')) continue;
      n = node.nodeValue || '';
      if (!n) continue;
      EMOJI.lastIndex = 0;
      if (!EMOJI.test(n)) continue;
      if (!stillFor(keyOf((n.match(EMOJI) || [''])[0]))) continue;
      nodes.push(node);
    }
    var done = 0;
    nodes.forEach(function (textNode) {
      if (!textNode.parentNode) return;
      var s = textNode.nodeValue, frag = document.createDocumentFragment();
      var at = 0, m;
      EMOJI.lastIndex = 0;
      while ((m = EMOJI.exec(s))) {
        var ch = m[0], src = stillFor(keyOf(ch));
        if (!src) continue;
        if (m.index > at) frag.appendChild(document.createTextNode(s.slice(at, m.index)));
        frag.appendChild(stillImg(src, ch));
        at = EMOJI.lastIndex;
        done++;
      }
      if (!done) return;
      if (at < s.length) frag.appendChild(document.createTextNode(s.slice(at)));
      textNode.parentNode.replaceChild(frag, textNode);
    });
    return done;
  }

  function sweep(root) {
    var host = root && root.nodeType === 1 ? root : document;
    var changed = 0;
    if (host.classList && host.classList.contains('nkemo')) changed += fixNode(host);
    Array.prototype.forEach.call(host.querySelectorAll('img.nkemo, span.nkemo'), function (el) {
      changed += fixNode(el);
    });
    Array.prototype.forEach.call(host.querySelectorAll('.msg-text, .reply-quote, .reply-text, .reaction, .react-emoji, .search-hit, .sched-text, .watch-toast'), function (el) {
      changed += fixText(el);
    });
    plainFallback(host);
    if (changed && window.NOK_EMOJIFY_ANIMATE) {
      try { window.NOK_EMOJIFY_ANIMATE(document); } catch (e) {}
    }
    return changed;
  }

  /* A node that was never given any art at all is the one case left, and it is
     decided by looking at the node, not by waiting: a tile with no background
     image and nothing inside it has nothing to show, so the character goes back
     and the device draws it. A node that has art promised - an animation that is
     still loading, a still tile with its background - is never touched. That is
     the difference between a fallback and a sweep that flattens the set. */
  function plainFallback(root) {
    Array.prototype.forEach.call(root.querySelectorAll('.nkemo.nk-spr'), function (el) {
      if (el.children && el.children.length) return;
      if (el.style && el.style.backgroundImage) return;
      var ch = el.getAttribute('data-e') || el.getAttribute('alt') || '';
      if (!ch || !el.parentNode) return;
      /* a private-use character is never printed: it is not an emoji anyone can
         see, and in an Arabic font it resolves to an Arabic letter, which turns
         the sentence around it into nonsense. The box is visible and the app's
         own retry still finds it by data-c when the map knows the emoji. */
      var pua = ch.length === 1 && ch.charCodeAt(0) >= 57344 && ch.charCodeAt(0) <= 63743;
      var node = pua ? document.createElement('span') : document.createTextNode(ch);
      if (pua) {
        node.className = 'nk-miss';
        node.setAttribute('data-c', ch);
        node.textContent = '\u25A2';
      }
      el.parentNode.replaceChild(node, el);
    });
  }

  window.NOK_NOTO_SWEEP = sweep;

  /* the renderer runs this itself, but only for what it can see: a message drawn
     by a snapshot arrives later, so the same observer emoji-inline.js uses is
     repeated here with the same timing */
  try {
    new MutationObserver(function (records) {
      var hosts = [], i, j, node, host;
      for (i = 0; i < records.length; i++) {
        for (j = 0; j < records[i].addedNodes.length; j++) {
          node = records[i].addedNodes[j];
          if (!node || node.nodeType !== 1) continue;
          host = node.closest ? node.closest('.msg-text') : null;
          if (host) { if (hosts.indexOf(host) < 0) hosts.push(host); }
          else if (node.querySelectorAll) {
            Array.prototype.forEach.call(node.querySelectorAll('.msg-text'), function (h) {
              if (hosts.indexOf(h) < 0) hosts.push(h);
            });
          }
        }
      }
      hosts.forEach(function (h) { sweep(h); });
    }).observe(document.documentElement, { childList: true, subtree: true });
  } catch (e) {}

  setTimeout(function () { sweep(document); }, 0);
  setInterval(function () { sweep(document); }, 900);
})();
