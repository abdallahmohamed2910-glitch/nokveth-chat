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
  /* the private-use characters this file claims: U+E000 to U+E0FF, the
     product's own block. Everything above it belongs to the emoji people make
     themselves (emoji-custom.js starts at U+E100), so this file must not touch
     those or it will swallow them. */
  var RE = /(\p{Extended_Pictographic}(?:\uFE0F)?(?:\u200D\p{Extended_Pictographic}(?:\uFE0F)?)*(?:\p{Emoji_Modifier})?)|[\u{1F1E6}-\u{1F1FF}]{2}|[0-9#*]\uFE0F?\u20E3|[\u{E000}-\u{E0FF}]/gu;

  function isNkv(hex) { return !!(hex && window.NOK_NKV && window.NOK_NKV[hex]); }
  function nkvOf(hex) { return isNkv(hex) ? window.NOK_NKV[hex] : ''; }

  function tile(seq) {
    /* Nokveth's own set: one private-use character per emoji */
    if (seq.length === 1 && seq.charCodeAt(0) >= 0xE000 && seq.charCodeAt(0) <= 0xE0FF) {
      var m = (window.NOK_NKV_MAP || {})[seq];
      if (m) return m;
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
    /* the same one exit as the picker: loaded, loaded without the player, or
       missing. The queue is always emptied, so nothing waits for ever. */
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
    if (!SET[hex]) {
      /* no Noto Lottie: use Microsoft's animated PNG (MIT) from the CDN, which
         the browser animates on its own. Cached by the browser and by the CDN,
         so scrolling back is free. */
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
      if (!l || typeof l.loadAnimation !== 'function') return;
      if (!img.__live || !img.parentNode) return;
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
  window.NOK_EMOJIFY = function (html) {
    if (!html) return html;
    return String(html).replace(RE, function (m) {
      var f = tile(m);
      if (!f) return m;
      var pua = m.length === 1 && m.charCodeAt(0) >= 0xE000 && m.charCodeAt(0) <= 0xE0FF;
      return '<img class="nkemo' + (pua ? ' nkv' : '') + '" src="assets/emoji/' + f + '" alt="' + m +
        '" draggable="false" loading="lazy" decoding="async">';
    });
  };
})();
