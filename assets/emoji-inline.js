/* Nokveth — emoji inside message text
 * -------------------------------------------------------------------------
 * Messages are stored as plain text, so on a phone without an emoji font (or
 * with an old one) a character like 🫠 renders as a box, and every platform
 * draws it differently. This pass swaps each emoji in a message for the same
 * image tile the picker uses, so a message looks identical everywhere.
 *
 * Placement rules, learned the hard way:
 *   - display:inline-block, vertical-align:-.28em, size in em, so the emoji
 *     sits on the text line instead of dropping below it;
 *   - line-height:1 on the image so it never bumps the bubble's line height.
 * Animation is left to the caller: NOK_EMOJIFY only marks the cell.
 */
(function () {
  'use strict';
  if (window.NOK_EMOJIFY) return;

  var MAP = {};
  (window.NOK_EMOJI || []).forEach(function (e) { if (e.i) MAP[e.u] = e.i; });

  /* one emoji: pictographs with optional VS16, ZWJ joins, skin tones, flags,
     keycaps. Longest sensible sequence first so ZWJ families stay whole. */
  /* the private-use characters this file looks at: the product's own block,
     U+E000 to U+E0FF, and above it the emoji people make themselves from their
     own pictures, which start at U+E100. Each is resolved against its own map,
     and a character in neither is left exactly as it arrived. */
  var RE = /(\p{Extended_Pictographic}(?:\uFE0F)?(?:\u200D\p{Extended_Pictographic}(?:\uFE0F)?)*(?:\p{Emoji_Modifier})?)|[\u{1F1E6}-\u{1F1FF}]{2}|[0-9#*]\uFE0F?\u20E3|[\u{E000}-\u{F8FF}]/gu;

  /* the emoji people make themselves live above our block; their picture is an
     absolute URL published by emoji-custom.js, and they are drawn with exactly
     the same line rules as the set so the two are indistinguishable */
  function mineOf(ch) {
    var E = window.NokvethEmoji;
    var list = (E && E.list) || [];
    if (!list.length) return null;
    var c = ch.charCodeAt(0);
    for (var i = 0; i < list.length; i++) if (list[i].code === c) return list[i];
    return null;
  }
  function escAttr(v) {
    return String(v == null ? '' : v).replace(/&/g, '&amp;').replace(/"/g, '&quot;')
      .replace(/</g, '&lt;').replace(/>/g, '&gt;');
  }

  function isNkv(hex) { return !!(hex && window.NOK_NKV && window.NOK_NKV[hex]); }
  function nkvOf(hex) { return isNkv(hex) ? window.NOK_NKV[hex] : ''; }

  function tile(seq) {
    /* Nokveth's own set: one private-use character per emoji */
    if (seq.length === 1 && seq.charCodeAt(0) >= 0xE000 && seq.charCodeAt(0) <= 0xE0FF) {
      var m = (window.NOK_NKV_MAP || {})[seq];
      if (m) return m;
    }
    if (seq.length === 1 && seq.charCodeAt(0) >= 0xE100 && seq.charCodeAt(0) <= 0xF8FF) {
      var mine = mineOf(seq);
      if (mine) return mine.url;
    }
    var file = MAP[seq];
    if (!file && seq.indexOf('\uFE0F') !== -1) file = MAP[seq.replace(/\uFE0F/g, '')];
    /* skin tone: the set has no toned artwork, so a toned hand falls back to
       its base glyph rather than turning into two empty boxes */
    if (!file && /[\u{1F3FB}-\u{1F3FF}]/u.test(seq)) {
      var bare = seq.replace(/[\u{1F3FB}-\u{1F3FF}]/gu, '').replace(/\uFE0F/g, '');
      file = MAP[bare] || MAP[bare + '\uFE0F'];
    }
    return file;
  }

  /* ---- animation ----------------------------------------------------------
     A message that is on screen swaps its still tiles for Lottie players, and
     gives them back when it scrolls away. Only the ones with an animation in
     Google's Noto set, and only a fixed number at a time, so a long thread
     never turns into a hundred animations. */
  var LOTTIE_SRC = 'https://fonts.gstatic.com/s/e/notoemoji/latest/';
  var SET = {};
  (window.NOK_LOTTIE || []).forEach(function (h) { SET[h] = 1; });
  var MAX_LIVE = 40, liveCount = 0, io = null, lib = null, libWait = [];

  function loadLib(cb) {
    if (lib) return cb(lib);
    if (window.lottie) { lib = window.lottie; return cb(lib); }
    libWait.push(cb);
    if (window.__nokLibLoading) return;
    window.__nokLibLoading = true;
    var sc = document.createElement('script');
    sc.src = 'assets/lottie_light.min.js';
    var flush = function (got) {
      window.__nokLibLoading = false;
      lib = got || null;
      var q = libWait; libWait = [];
      q.forEach(function (f) { try { f(lib); } catch (e) {} });
    };
    sc.onload = function () { flush(window.lottie || null); };
    sc.onerror = function () { flush(null); };
    document.head.appendChild(sc);
  }

  var APNG = null;
  function apngOf(hex) {
    if (!APNG) {
      APNG = {};
      var src = window.NOK_APNG || {};
      for (var k in src) APNG[k] = src[k];
    }
    return APNG[hex] || APNG[hex.replace(/-fe0f/g, '')] ||
      (window.NOK_APNG && window.NOK_APNG[hex]) || '';
  }

  function hexOf(img) {
    var m = /assets\/emoji\/([^/]+)\.png$/.exec(img.getAttribute('src') || '');
    return m ? m[1] : '';
  }

  function up(img) {
    if (liveCount >= MAX_LIVE) return;
    var hex = hexOf(img);
    if (!hex || img.__live) return;
    if (isNkv(hex)) {
      img.__live = 1; liveCount++;
      loadLib(function (l) {
        if (!l || typeof l.loadAnimation !== 'function') return;
        if (!l || typeof l.loadAnimation !== 'function') return;
      if (!img.__live || !img.parentNode) return;
        var host = document.createElement('span');
        host.className = 'nkemo-anim';
        host.setAttribute('data-e', img.getAttribute('data-e') || img.getAttribute('alt') || '');
        host.style.width = host.style.height = '';
        img.parentNode.replaceChild(host, img);
        if (io) { try { io.unobserve(img); host.__img = img; io.observe(host); } catch (e) {} }
        var a = l.loadAnimation({ container: host, renderer: 'svg', loop: true, autoplay: true, path: nkvOf(hex) });
        try { a.setSpeed(1); } catch (e) {}
        img.__anim = a; img.__host = host;
      });
      return;
    }
    if (apngOf(hex)) {
      /* our own animated WebP wins over the remote Noto Lottie set, which the
         page's policy refuses to fetch: same artwork the picker draws, one
         renderer for all three surfaces, and Lottie only when there is no local
         file for this character. */
      var apng = apngOf(hex);
      if (!apng) return;
      img.__live = 1; liveCount++;
      var ap = new Image();
      ap.className = 'nkemo nkemo-apng' + (img.className.indexOf('nkv') >= 0 ? ' nkv' : '');
      ap.setAttribute('data-e', img.getAttribute('data-e') || img.getAttribute('alt') || '');
      ap.alt = img.getAttribute('alt') || '';
      ap.decoding = 'async';
      ap.onload = function () {
        if (!img.parentNode) return;
        img.parentNode.replaceChild(ap, img);
        /* the observer still holds the picture we just replaced; if it stays
           there it reports that detached node as off-screen and swaps the
           still back over the animation. Hand it the new element instead. */
        if (io) { try { io.unobserve(img); ap.__img = img; io.observe(ap); } catch (e) {} }
      };
      ap.src = apng;
      return;
    }
    img.__live = 1; liveCount++;
    loadLib(function (l) {
      if (!img.__live || !img.parentNode) return;
      /* the still picture stays: an animation that cannot mount is not a
         missing emoji, and a blank box is worse than a still one */
      if (!l || typeof l.loadAnimation !== 'function') {
        img.__live = 0; liveCount = Math.max(0, liveCount - 1);
        return;
      }
      var host = document.createElement('span');
      host.className = 'nkemo-anim';
      /* the picture becomes an svg, but the character it stands for has to stay
         readable: the composer turns the input back into text on every keystroke */
      host.setAttribute('data-e', img.getAttribute('data-e') || img.getAttribute('alt') || '');
      host.style.width = host.style.height = '';
      img.parentNode.replaceChild(host, img);
      if (io) { try { io.unobserve(img); host.__img = img; io.observe(host); } catch (e) {} }
      var a = l.loadAnimation({
        container: host, renderer: 'svg', loop: true, autoplay: true,
        path: LOTTIE_SRC + hex + '/lottie.json'
      });
      /* Noto's comps are ~1.6s at speed 1, which reads as a twitch next to text.
         0.55 lands near 3s a loop, the pace Telegram's own emoji run at. */
      try { a.setSpeed(0.55); } catch (e) {}
      img.__anim = a; img.__host = host;
    });
  }

  function down(el) {
    /* el may be a mounted host rather than the picture it replaced */
    if (el.__img) {
      var still = el.__img;
      try { if (el.__anim && el.__anim.destroy) el.__anim.destroy(); } catch (e) {}
      if (el.parentNode) el.parentNode.replaceChild(still, el);
      still.__live = 0; still.__anim = null; still.__host = null;
      liveCount = Math.max(0, liveCount - 1);
      if (io) { try { io.unobserve(el); io.observe(still); } catch (e) {} }
      return;
    }
    var img = el;
    if (!img.__live) return;
    img.__live = 0; liveCount = Math.max(0, liveCount - 1);
    try { if (img.__anim && img.__anim.destroy) img.__anim.destroy(); } catch (e) {}
    if (img.__host && img.__host.parentNode) img.__host.parentNode.replaceChild(img, img.__host);
    img.__anim = null; img.__host = null;
  }

  var pending = null;
  /* a bubble that holds only emoji is drawn large, like a picture; one with any
     word, digit or punctuation mark in it keeps the inline size */
  function markBig(el) {
    if (!el || !el.childNodes) return;
    var n = 0;
    for (var i = 0; i < el.childNodes.length; i++) {
      var c = el.childNodes[i];
      if (c.nodeType === 3) { if (c.nodeValue.replace(/\s+/g, '') !== '') return clearBig(el); }
      else if (c.nodeType === 1) {
        if (c.classList && (c.classList.contains('nkemo') || c.classList.contains('nkemo-anim'))) n++;
        else if (c.tagName === 'BR') continue;
        else return clearBig(el);
      }
    }
    clearBig(el);
    if (n >= 1 && n <= 3) {
      el.classList.add('nk-big');
      el.classList.add('nk-big-' + n);
    }
  }
  function clearBig(el) {
    el.classList.remove('nk-big', 'nk-big-1', 'nk-big-2', 'nk-big-3');
  }
  window.NOK_MARK_BIG = markBig;

  window.NOK_EMOJIFY_ANIMATE = function (root) {
    /* called once per rendered message; collapse a burst into one pass */
    if (pending) return;
    pending = setTimeout(function () {
      pending = null;
      animate(root || document);
    }, 120);
  };

  function animate(root) {
    if (!('IntersectionObserver' in window)) return;
    if (!io) {
      io = new IntersectionObserver(function (es) {
        es.forEach(function (en) { en.isIntersecting ? up(en.target) : down(en.target); });
      }, { rootMargin: '120px 0px' });
    }
    if (root.classList && root.classList.contains('msg-text')) markBig(root);
    Array.prototype.forEach.call(root.querySelectorAll('.msg-text'), markBig);
    Array.prototype.forEach.call(root.querySelectorAll('img.nkemo'), function (im) {
      var hx = hexOf(im);
      if (!im.__live && hx && (SET[hx] || isNkv(hx) || apngOf(hx))) io.observe(im);
    });
  }

  /* mount an animation straight into a host element, no image in between: the
     composer builds its own nodes and cannot afford a swap under the caret */
  window.NOK_LOTTIE_INTO = function (host, hex) {
    if (!host || !hex || (!SET[hex] && !isNkv(hex))) return false;
    loadLib(function (l) {
      if (!l || typeof l.loadAnimation !== 'function') return;
      if (!host.parentNode) return;
      var a = l.loadAnimation({
        container: host, renderer: 'svg', loop: true, autoplay: true,
        path: isNkv(hex) ? nkvOf(hex) : (LOTTIE_SRC + hex + '/lottie.json')
      });
      try { a.setSpeed(isNkv(hex) ? 1 : 0.55); } catch (e) {}
      host.__anim = a;
    });
    return true;
  };

  /* the argument is already-escaped HTML from the message renderer */
  /* a character in the maker's block with no picture yet: keep it visible as
     text in a marked span and come back for it when the list lands, so a
     message never sits there as an empty box because it rendered early */
  var PUA = /[\u{E000}-\u{F8FF}]/gu;

  /* one character -> the same picture the normal pass would have drawn: the
     emoji someone made from their own photo first, then the set's own tile */
  /* ---- standard emoji in a message bubble ----------------------------------
     The renderer never called NOKVETH_EMOJIFY: a bubble kept the raw character
     and drew whatever emoji font the device had, so a message and the composer
     disagreed, and a phone without the glyph showed a box. A bubble now carries
     the same animated file the composer draws (assets/emoji-anim/<hex>.webp).
     There is no still PNG for the standard set on the host, so when there is no
     local animation the character is left exactly as it arrived: a device glyph
     is better than a request that 404s. */
  var STD = /(\p{Extended_Pictographic}(?:\uFE0F)?(?:\u200D\p{Extended_Pictographic}(?:\uFE0F)?)*(?:\p{Emoji_Modifier})?)|[\u{1F1E6}-\u{1F1FF}]{2}|[0-9#*]\uFE0F?\u20E3/gu;
  var FAILED = {};
  var SKIP_TAG = { A: 1, CODE: 1, PRE: 1, TEXTAREA: 1, SCRIPT: 1, STYLE: 1 };

  /* the picker's own sheet: 48 tiles a row, 40 rows, one tile per character in
     NOKVETH_EMOJI. Everything the picker can produce has a tile here, which is
     what a character with no animation in the local set falls back to - a flag
     drawn as two letters is a character the device font could not render, not
     an emoji. */
  var SPR_COLS = 48, SPR_ROWS = 40, SPR_IDX = null;
  function sprIndex() {
    if (!SPR_IDX) {
      SPR_IDX = {};
      var all = window.NOK_EMOJI || [];
      for (var i = 0; i < all.length; i++) if (all[i] && all[i].u) SPR_IDX[all[i].u] = i;
    }
    return SPR_IDX;
  }
  function sprCell(seq) {
    var idx = sprIndex();
    var i = idx[seq];
    if (i === undefined) {
      var bare = String(seq).replace(/\uFE0F/g, '');
      i = idx[bare];
      if (i === undefined) {
        var noTone = bare.replace(/[\u{1F3FB}-\u{1F3FF}]/gu, '');
        if (noTone !== bare) i = idx[noTone];
      }
    }
    if (i === undefined) return null;
    var col = i % SPR_COLS, row = Math.floor(i / SPR_COLS);
    if (row >= SPR_ROWS) return null;
    /* a percentage background-position is measured against the difference
       between the box and the whole sheet, which already runs the other way:
       the tile is at +col/(cols-1) of that difference, not minus it */
    return {
      x: (col / (SPR_COLS - 1)) * 100,
      y: (row / (SPR_ROWS - 1)) * 100
    };
  }
  function spriteOf(seq) {
    var c = sprCell(seq);
    if (!c) return null;
    var el = document.createElement('span');
    el.className = 'nkemo nk-spr';
    el.setAttribute('data-e', seq);
    el.setAttribute('draggable', 'false');
    el.style.backgroundImage = 'url(assets/emoji-sprite.webp)';
    el.style.backgroundSize = (SPR_COLS * 100) + '% auto';
    el.style.backgroundRepeat = 'no-repeat';
    el.style.backgroundPosition = c.x + '% ' + c.y + '%';
    return el;
  }

  function animImgFor(seq) {
    var file = tile(seq);
    var hex = file ? String(file).replace(/\.png$/i, '') : '';
    var ap = hex && !FAILED[hex] ? apngOf(hex) : '';
    if (ap) {
      var im = document.createElement('img');
      im.className = 'nkemo nkemo-apng';
      im.src = ap;
      im.alt = seq;
      im.setAttribute('data-e', seq);
      im.setAttribute('draggable', 'false');
      im.decoding = 'async';
      return im;
    }
    /* no animation for this one: the picker's tile, never the device font */
    return spriteOf(seq);
  }

  function emojifyText(root) {
    if (!root || !root.querySelectorAll && root.nodeType !== 1) return 0;
    var walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, null), nodes = [], n;
    while ((n = walker.nextNode())) {
      var par = n.parentNode;
      if (!par || par.nodeType !== 1) continue;
      if (SKIP_TAG[par.tagName]) continue;
      if (par.classList && (par.classList.contains('nk-miss') || par.classList.contains('nkemo'))) continue;
      STD.lastIndex = 0;
      if (STD.test(n.nodeValue || '')) nodes.push(n);
    }
    var total = 0;
    nodes.forEach(function (node) {
      if (!node.parentNode) return;
      var t = node.nodeValue, frag = document.createDocumentFragment(), last = 0, m, did = 0;
      STD.lastIndex = 0;
      while ((m = STD.exec(t)) !== null) {
        var im = animImgFor(m[0]);
        if (!im) continue;
        if (m.index > last) frag.appendChild(document.createTextNode(t.slice(last, m.index)));
        frag.appendChild(im);
        last = STD.lastIndex;
        did++;
      }
      if (!did) return;
      if (last < t.length) frag.appendChild(document.createTextNode(t.slice(last)));
      node.parentNode.replaceChild(frag, node);
      total += did;
    });
    return total;
  }

  /* a file that fails to load puts the character back, and is not tried again */
  document.addEventListener('error', function (ev) {
    var t = ev.target;
    if (!t || t.tagName !== 'IMG' || !t.classList || !t.classList.contains('nkemo')) return;
    var ch = t.getAttribute('data-e') || t.getAttribute('alt') || '';
    var file = tile(ch);
    if (file) FAILED[String(file).replace(/\.png$/i, '')] = 1;
    if (!ch || !t.parentNode) return;
    t.parentNode.replaceChild(document.createTextNode(ch), t);
  }, true);

  function picFor(ch) {
    var e = mineOf(ch);
    if (e) {
      var im = document.createElement('img');
      im.className = 'nkemo nkv';
      im.src = e.url;
      im.alt = e.name || '';
      im.setAttribute('data-e', ch);
      im.setAttribute('draggable', 'false');
      return im;
    }
    var html = window.NOK_EMOJIFY ? window.NOK_EMOJIFY(ch) : '';
    if (!html || html === ch) return null;
    var tmp = document.createElement('div');
    tmp.innerHTML = html;
    var first = tmp.firstChild;
    if (!first || first.nodeType !== 1) return null;
    if (first.classList && first.classList.contains('nk-miss')) return null;
    return first;
  }

  /* a bubble drawn before the list arrived kept the bare character, so the text
     itself is swept, not only the spans this file marked itself */
  function sweepText(root) {
    if (!root) return 0;
    var walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, null);
    var nodes = [], n;
    while ((n = walker.nextNode())) {
      var t = n.nodeValue;
      if (!t) continue;
      PUA.lastIndex = 0;
      if (PUA.test(t)) nodes.push(n);
    }
    var total = 0;
    nodes.forEach(function (node) {
      if (!node.parentNode) return;
      var t = node.nodeValue, frag = document.createDocumentFragment(), last = 0, m, did = 0;
      PUA.lastIndex = 0;
      while ((m = PUA.exec(t)) !== null) {
        var pic = picFor(m[0]);
        if (!pic) continue;
        if (m.index > last) frag.appendChild(document.createTextNode(t.slice(last, m.index)));
        frag.appendChild(pic);
        last = PUA.lastIndex;
        did++;
      }
      if (!did) return;
      if (last < t.length) frag.appendChild(document.createTextNode(t.slice(last)));
      node.parentNode.replaceChild(frag, node);
      total += did;
    });
    return total;
  }

  function healMisses() {
    var n = 0;
    Array.prototype.forEach.call(document.querySelectorAll('.nk-miss'), function (el) {
      var ch = el.getAttribute('data-c');
      if (!ch) return;
      var pic = picFor(ch);
      if (!pic) return;
      el.parentNode.replaceChild(pic, el);
      n++;
    });
    /* only the message text, and only when a character in the block is in it */
    Array.prototype.forEach.call(document.querySelectorAll('.msg-text'), function (el) {
      PUA.lastIndex = 0;
      if (!PUA.test(el.textContent || '')) return;
      n += sweepText(el);
    });
    if (!n) return;
    if (window.NOK_EMOJIFY_ANIMATE) { try { window.NOK_EMOJIFY_ANIMATE(document); } catch (err) {} }
  }
  setInterval(healMisses, 800);

  /* A message rendered after boot - a send, a live arrival, a re-render - never
     goes through healMisses, so its emoji were never touched and sat still. Watch
     for the render itself instead of relying on the caller. */
  function scan(roots) {
    if (!roots || !roots.length) return;
    roots.forEach(function (el) { try { emojifyText(el); markBig(el); } catch (e) {} });
    window.NOK_EMOJIFY_ANIMATE(document);
  }
  try {
    var mo = new MutationObserver(function (recs) {
      var found = [];
      for (var i = 0; i < recs.length; i++) {
        var added = recs[i].addedNodes;
        for (var j = 0; j < added.length; j++) {
          var n = added[j];
          if (!n || n.nodeType !== 1) continue;
          var host = n.closest ? n.closest('.msg-text') : null;
          if (host) { if (found.indexOf(host) === -1) found.push(host); continue; }
          if (n.querySelectorAll) {
            var inner = n.querySelectorAll('.msg-text');
            for (var k = 0; k < inner.length; k++) if (found.indexOf(inner[k]) === -1) found.push(inner[k]);
          }
        }
      }
      scan(found);
    });
    mo.observe(document.documentElement, { childList: true, subtree: true });
  } catch (e) {}

  window.NOK_EMOJIFY = function (html) {
    if (!html) return html;
    return String(html).replace(RE, function (m) {
      var f = tile(m);
      if (!f) {
        var c = m.length === 1 ? m.charCodeAt(0) : 0;
        if (c >= 0xE100 && c <= 0xF8FF) {
          return '<span class="nk-miss" data-c="' + escAttr(m) + '">' + escAttr(m) + '</span>';
        }
        return m;
      }
      var code = m.length === 1 ? m.charCodeAt(0) : 0;
      var pua = code >= 0xE000 && code <= 0xF8FF;
      var abs = /^(https?:|data:)/i.test(f);
      if (abs) {
        return '<img class="nkemo nkv" src="' + escAttr(f) + '" alt="' + escAttr(m) +
          '" draggable="false" loading="lazy" decoding="async">';
      }
      /* the local animated file first: assets/emoji/ holds the product's own
         block and nothing else, so assets/emoji/<hex>.png 404s for every
         standard emoji */
      var ap = apngOf(String(f).replace(/\.png$/i, ''));
      if (ap) {
        return '<img class="nkemo nkemo-apng' + (pua ? ' nkv' : '') + '" src="' + escAttr(ap) +
          '" alt="' + escAttr(m) + '" draggable="false" loading="lazy" decoding="async">';
      }
      /* no animation: the picker's tile, the same picture the picker drew */
      var cell = sprCell(m);
      if (!cell) return m;
      return '<span class="nkemo nk-spr" data-e="' + escAttr(m) + '" draggable="false" ' +
        'style="background-image:url(assets/emoji-sprite.webp);background-size:' + (SPR_COLS * 100) +
        '% auto;background-repeat:no-repeat;background-position:' + cell.x + '% ' + cell.y + '%"></span>';
    });
  };
})();
