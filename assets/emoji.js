/* Nokveth Chat — composer emoji picker (image set, Telegram order)
 * ---------------------------------------------------------------------------
 * Same contract as before: one popover serves the room composer (#input) and
 * the private thread (#dmInput), it opens above the button that opened it and
 * inserts at the caret. What changed is what is inside it:
 *
 *   - every standard emoji is a 64px PNG (Apple-style artwork) instead of a
 *     system-font glyph, so nothing shows as tofu on any device;
 *   - the order is Telegram's: recently used, then the eight groups, then
 *     Nokveth's own set at the end;
 *   - sections are painted only when they scroll into view, so opening the
 *     panel with ~1900 emoji stays instant on a phone.
 *
 * Data comes from assets/emoji-data.js (window.NOK_EMOJI, NOK_EMOJI_GROUPS).
 */
(function () {
  'use strict';

  var GROUPS = window.NOK_EMOJI_GROUPS || [];
  var ALL = window.NOK_EMOJI || [];
  /* the Nokveth set is fetched from the picker itself, so no page needs its own
     script tag for it and a rewritten page cannot silently lose the tab */
  /* anything that wants to redraw once the set arrives queues here, so a picker
     opened in the first milliseconds is not stuck with an empty Nokveth tab */
  var setWaiters = [];
  function onSetReady(fn) {
    if (window.NOK_CUSTOM && window.NOK_CUSTOM.length) { try { fn(); } catch (e) {} return; }
    if (setWaiters.indexOf(fn) === -1) setWaiters.push(fn);
  }
  function flushSet() {
    var q = setWaiters;
    setWaiters = [];
    q.forEach(function (f) { try { f(); } catch (e) {} });
  }
  if (!window.NOK_CUSTOM) {
    var nkData = document.createElement('script');
    nkData.src = 'assets/nokveth/data.js';
    nkData.async = false;
    nkData.onload = flushSet;
    document.head.appendChild(nkData);
  }
  function customList() { return window.NOK_CUSTOM || []; }

  /* ---- the emoji people make themselves ------------------------------------
     Each one is a picture in the sticker collection with its own character, so
     it travels inside the message text like any other emoji. This list is the
     maker's, newest first: the allocator hands out the next free code, so the
     newest emoji carries the highest one. */
  function mineList() {
    var E = window.NokvethEmoji;
    var list = (E && E.list) || [];
    return list.slice().sort(function (a, b) { return (b.code || 0) - (a.code || 0); });
  }

  /* ---- the plan gate -------------------------------------------------------
     The owner's plans table decides whether the set is on, under the key
     emojiCustom. It is Free by default, so this only ever closes the tab if he
     unticks the Free column himself; with no table at all it stays open. The
     tier comes from the app when it publishes one (window.NokvethTier) and is
     read as Free when it does not. Sending is what is gated: a message that
     already carries one of these characters still draws it, so turning the
     switch off never turns somebody's old messages into empty boxes. */
  function customAllowed() {
    var P = window.NokvethPlans;
    if (!P || typeof P.allows !== 'function') return true;
    var tier = (typeof window.NokvethTier === 'function') ? window.NokvethTier() : 'free';
    var a = P.allows('emojiCustom', tier);
    return a == null ? true : !!a;
  }

  /* the same gate for the other two tabs: emoji (every tile animates) and the
     GIF tab. Both are rows on the owner's plans table, in Free by default. */
  function tabAllowed(key) {
    var P = window.NokvethPlans;
    if (!P || typeof P.allows !== 'function') return true;
    var tier = (typeof window.NokvethTier === 'function') ? window.NokvethTier() : 'free';
    var a = P.allows(key, tier);
    return a == null ? true : !!a;
  }
  function tabPlanName(key) {
    var c = window.NOKVETH_PLANS_CFG;
    var row = c && c.flags && c.flags[key];
    if (!row) return 'Pro';
    if (row.free) return '';
    return row.pro ? 'Pro' : 'Max';
  }
  var IMG = 'assets/emoji/';
  var RECENT_KEY = 'nok_emoji_recent_v1';
  /* GIPHY key comes from the site config (window.NOK_GIPHY_KEY in config.js).
     Empty key is a normal state: the tab explains itself instead of failing. */
  var GIPHY_KEY = String(window.NOK_GIPHY_KEY || '').trim();
  /* a same-origin route on the Worker keeps the key server-side; when the page
     publishes one it is used instead of talking to GIPHY directly */
  var GIPHY_PROXY = String(window.NOK_GIPHY_PROXY ||
    'https://nokveth-push.abdallah-mohamed2910.workers.dev/giphy').trim();
  var GIPHY = 'https://api.giphy.com/v1/gifs/';
  function gifUrl(path, qs) {
    if (GIPHY_PROXY) {
      var base = GIPHY_PROXY.replace(/\/+$/, '');
      var q = String(qs || '').replace(/(^|&)api_key=[^&]*/g, '').replace(/^&+|&+$/g, '');
      return base + '/' + path + (q ? '?' + q : '');
    }
    return GIPHY + path + '?api_key=' + encodeURIComponent(GIPHY_KEY) + (qs ? '&' + qs : '');
  }
  /* the Worker holds the key; the page has to hand over the signed-in user's
     token, and without one the tab says so instead of showing an error */
  function gifToken() {
    if (typeof window.NOK_ID_TOKEN === 'function') {
      try { return Promise.resolve(window.NOK_ID_TOKEN()); } catch (e) { return Promise.reject(e); }
    }
    return Promise.reject(new Error('no_token'));
  }
  function gifGet(path, qs) {
    if (!GIPHY_PROXY) {
      return fetch(gifUrl(path, qs)).then(function (r) { return r.json(); });
    }
    return gifToken().then(function (t) {
      return fetch(gifUrl(path, qs), { headers: { Authorization: 'Bearer ' + t } })
        .then(function (r) {
          if (r.status === 401) throw new Error('no_token');
          if (!r.ok) throw new Error('giphy_' + r.status);
          return r.json();
        });
    });
  }
  function gifReady() { return !!(GIPHY_PROXY || GIPHY_KEY); }
  var gifCache = {}, activeTab = 'recent';
  var MAX_RECENT = 20;
  var TAB_ICON = {
    people: '1f600.png', nature: '1f43e.png', food: '1f354.png', activity: '26bd.png',
    travel: '2708-fe0f.png', objects: '1f4a1.png', symbols: '2764-fe0f.png', flags: '1f3c1.png'
  };

  var byGroup = {};
  ALL.forEach(function (e) { (byGroup[e.g] = byGroup[e.g] || []).push(e); });

  /* every emoji is one tile of assets/emoji-sprite.webp: 48 tiles a row, 64px
     each, drawn at 32px. One request instead of ~1900. */
  var COLS = 48, TILE = 32;
  var byId = {}, HEX = {};
  var POS = {};
  ALL.forEach(function (e, i) {
    POS[e.u] = [-(i % COLS) * TILE, -Math.floor(i / COLS) * TILE];
    byId[e.u] = e;
    if (e.i) HEX[e.u] = String(e.i).replace(/\.png$/, '');
  });
  var LOTTIE_SET = {};
  (window.NOK_LOTTIE || []).forEach(function (h) { LOTTIE_SET[h] = 1; });

  /* Microsoft Fluent Emoji Animated (MIT) fills the gap Noto leaves: served from
     the CDN, animated PNGs the browser plays on its own, loaded only while the
     cell is on screen and dropped when it scrolls away. */
  var APNG = window.NOK_APNG || {};
  function apngFor(hex) {
    if (!hex) return '';
    return APNG[hex] || APNG[hex.replace(/-fe0f/g, '')] || '';
  }

  /* keywords are stored normalised: lowercase, no harakat, alef/yaa/taa folded,
     so «ضحك» and «ضحك» with any spelling of the letters hit the same emoji. */
  function norm(t) {
    t = String(t == null ? '' : t).toLowerCase().trim();
    t = t.replace(/[\u064b-\u0652\u0670\u0640]/g, '');
    t = t.replace(/[أإآ]/g, 'ا').replace(/ى/g, 'ي').replace(/ة/g, 'ه')
         .replace(/ؤ/g, 'و').replace(/ئ/g, 'ي');
    return t.replace(/\s+/g, ' ').trim();
  }

  /* «ضحك» should return the laughing faces before anything that merely
     mentions laughing in passing */
  function score(e, q) {
    var n = norm(e.n);
    if (n === q) return 0;
    if (n.indexOf(q) === 0) return 1;
    var best = 3;
    (e.k || []).forEach(function (k) {
      if (k === q) best = Math.min(best, 0.5);
      else if (k.indexOf(q) === 0) best = Math.min(best, 2);
      else if (k.indexOf(q) !== -1) best = Math.min(best, 3);
    });
    return best;
  }

  function esc(s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  }

  function recents() {
    try { return JSON.parse(localStorage.getItem(RECENT_KEY) || '[]'); } catch (e) { return []; }
  }
  function pushRecent(id) {
    var list = recents().filter(function (x) { return x !== id; });
    list.unshift(id);
    try { localStorage.setItem(RECENT_KEY, JSON.stringify(list.slice(0, MAX_RECENT))); } catch (e) {}
  }

  var pop = null;

  /* ---- animated cells ------------------------------------------------------
     A cell that has an animation in Google's Noto animated set swaps its sprite
     tile for a Lottie player the moment it is on screen, and gives the player
     back when it scrolls away, so a whole category open at once stays smooth.
     The library itself is only fetched the first time the picker opens. */
  var LOTTIE_SRC = 'https://fonts.gstatic.com/s/e/notoemoji/latest/';
  var LOTTIE_MAX = 48, LOTTIE_LIVE = 0, LOTTIE_LIB = null, lottieWanted = false;
  /* the APNGs get their own budget: an animated PNG is one request plus a decode,
     far cheaper than a Lottie player, so they can run in larger numbers without
     starving the Lottie cells or the other way round */
  var APNG_MAX = 12, APNG_LIVE = 0;
  var cellIO = null, live = {};
  function close() {
    if (pop && pop.parentNode) pop.parentNode.removeChild(pop);
    pop = null;
    if (cellIO) { cellIO.disconnect(); cellIO = null; }
    Object.keys(live).forEach(function (k) {
      var a = live[k];
      if (a && a.destroy) { try { a.destroy(); } catch (e) {} }
    });
    live = {}; LOTTIE_LIVE = 0; APNG_LIVE = 0;
  }

  /* the emoji goes in where the cursor is, not at the end of the line */
  function insert(ta, emoji) {
    if (!ta) return;
    var start = ta.selectionStart == null ? ta.value.length : ta.selectionStart;
    var end = ta.selectionEnd == null ? ta.value.length : ta.selectionEnd;
    var max = parseInt(ta.getAttribute('maxlength') || '0', 10) || 0;
    var next = ta.value.slice(0, start) + emoji + ta.value.slice(end);
    if (max && next.length > max) next = next.slice(0, max);
    ta.value = next;
    var caret = Math.min(next.length, start + emoji.length);
    try { ta.setSelectionRange(caret, caret); } catch (e) {}
    /* on a phone the keyboard must not jump up every time he taps an emoji */
    try { if (window.matchMedia && window.matchMedia('(pointer: fine)').matches) ta.focus(); } catch (e) {}
    try { ta.dispatchEvent(new Event('input', { bubbles: true })); } catch (e) {}
  }

  function cell(html, attrs) {
    var b = document.createElement('button');
    b.type = 'button';
    b.className = 'emoji-cell';
    b.innerHTML = html;
    for (var k in attrs) b.setAttribute(k, attrs[k]);
    return b;
  }

  function imgCell(file, value, label, custom) {
    if (custom) {
      var attrs = { 'data-e': value, title: label || '' };
      var cid = String(value || '').codePointAt ? String(value || '').codePointAt(0) : 0;
      var chx = cid ? cid.toString(16) : '';
      if (chx && window.NOK_NKV && window.NOK_NKV[chx]) attrs['data-l'] = chx;
      if (chx && window.NOK_APNG && window.NOK_APNG[chx]) attrs['data-a'] = window.NOK_APNG[chx];
      return cell('<img loading="lazy" decoding="async" alt="" src="' + esc(file) + '">', attrs);
    }
    var p = POS[value] || [0, 0];
    var e = byId[value] || {};
    var attrs = { 'data-e': value, title: label || '' };
    if (e.g) attrs['data-g'] = e.g;
    var hex = HEX[value];
    /* the local animated file wins over the remote Lottie set: it is the same
       artwork the cell's own tile draws, it needs no network the page's policy
       may forbid, and it keeps the picker, the composer and the bubbles on one
       renderer. Lottie stays the fallback for a character we do not host. */
    var ap = apngFor(hex);
    if (ap) {
      attrs['data-a'] = ap;
      return cell('<i style="background-position:' + p[0] + 'px ' + p[1] + 'px"></i>', attrs);
    }
    if (hex && LOTTIE_SET[hex]) attrs['data-l'] = hex;
    return cell('<i style="background-position:' + p[0] + 'px ' + p[1] + 'px"></i>', attrs);
  }

  function open(anchor, ta) {
    if (pop) { close(); return; }
    var box = document.createElement('div');
    box.className = 'emoji-pop';
    box.setAttribute('role', 'dialog');
    /* three sections and nothing else at the top. Inside each one it is a
       single continuous scroll whose only divider is the group's own word; the
       switch is the one thing that stays put, at the bottom of the sheet. */
    box.innerHTML =
      '<div class="emoji-search"><input type="search" placeholder="بحث" aria-label="بحث"></div>' +
      '<div class="emoji-scroll"></div>' +
      '<div class="emoji-switch" role="tablist">' +
        '<button type="button" class="emoji-sw" role="tab" data-sw="emoji">إيموجيز</button>' +
        '<button type="button" class="emoji-sw" role="tab" data-sw="sticker">ستيكرات</button>' +
        '<button type="button" class="emoji-sw" role="tab" data-sw="gif">GIF</button>' +
      '</div>';
    document.body.appendChild(box);
    pop = box;
    /* the panel and the keyboard take turns: opening the panel puts the
       keyboard away, and touching the field gives the keyboard back */
    try { if (ta) ta.blur(); } catch (e) {}

    var scroll = box.querySelector('.emoji-scroll');
    var search = box.querySelector('.emoji-search input');
    var switchEl = box.querySelector('.emoji-switch');
    /* a tab he moved out of Free keeps its button and wears the plan's name,
       so nobody taps a tab that will only refuse */
    function paintTabLocks() {
      ['emoji', 'gif'].forEach(function (key) {
        var b = switchEl.querySelector('[data-sw="' + key + '"]');
        if (!b) return;
        var on = tabAllowed(key);
        b.classList.toggle('locked', !on);
        if (on) b.removeAttribute('data-lock');
        else b.setAttribute('data-lock', tabPlanName(key) || 'Pro');
      });
    }
    paintTabLocks();
    /* which of the three is open; activeTab follows it so the GIF code and the
       Nokveth refresh keep asking the same question they always asked */
    var TOP = 'emoji';

    function pick(value) {
      pushRecent(value);
      insert(ta, value);
      paintRecent();
    }

  

  function loadLottie(cb) {
    if (LOTTIE_LIB) return cb(LOTTIE_LIB);
    if (window.lottie) { LOTTIE_LIB = window.lottie; return cb(LOTTIE_LIB); }
    lottieWanted = true;
    window.__nokLottieReady = (window.__nokLottieReady || []).concat(cb);
    if (window.__nokLottieLoading) return;
    window.__nokLottieLoading = true;
    var sc = document.createElement('script');
    sc.src = 'assets/lottie_light.min.js';
    var flush = function (lib) {
      window.__nokLottieLoading = false;
      LOTTIE_LIB = lib || null;
      var q = window.__nokLottieReady || [];
      window.__nokLottieReady = [];
      q.forEach(function (f) { try { f(LOTTIE_LIB); } catch (e) {} });
    };
    sc.onload = function () { flush(window.lottie || null); };
    sc.onerror = function () { flush(null); };
    document.head.appendChild(sc);
  }

  function mountCell(el) {
    if (live[el.getAttribute('data-e')]) return;
    var ap = el.getAttribute('data-a');
    if (ap) {
      if (APNG_LIVE >= APNG_MAX) return;
      var key2 = el.getAttribute('data-e');
      /* a custom emoji cell already carries its still as an <img>, so the tile
         to swap out is whichever of the two is there */
      var tile = el.querySelector('i') || el.querySelector('img');
      if (!tile) return;
      var img = document.createElement('img');
      img.className = 'emoji-apng';
      img.alt = '';
      img.decoding = 'async';
      img.src = ap;
      live[key2] = 1; APNG_LIVE++;
      tile.parentNode.replaceChild(img, tile);
      return;
    }
    if (LOTTIE_LIVE >= LOTTIE_MAX) return;
    var hex = el.getAttribute('data-l');
    if (!hex) return;
    var localPath = (window.NOK_NKV && window.NOK_NKV[hex]) || '';
    var key = el.getAttribute('data-e');
    live[key] = 1;
    LOTTIE_LIVE++;
    loadLottie(function (lib) {
      if (!live[key] || !el.parentNode) return;
      /* a library that never arrived must not cost the character its picture:
         the still tile stays exactly where it is, and the cell is free to try
         again the next time it scrolls into view */
      if (!lib || typeof lib.loadAnimation !== 'function') {
        delete live[key];
        LOTTIE_LIVE = Math.max(0, LOTTIE_LIVE - 1);
        return;
      }
      var tile = el.querySelector('i') || el.querySelector('img');
      if (!tile) return;
      var host = document.createElement('span');
      host.className = 'emoji-anim';
      tile.parentNode.replaceChild(host, tile);
      var anim = lib.loadAnimation({
        container: host, renderer: 'svg', loop: true, autoplay: true,
        path: localPath || (LOTTIE_SRC + hex + '/lottie.json')
      });
      live[key] = anim;
    });
  }

  function unmountCell(el) {
    var key = el.getAttribute('data-e');
    if (el.getAttribute('data-a')) {
      /* an animated tile is left mounted. Swapping it back to the still tile
         every time the cell crosses the observer's edge threw the moving image
         away and built a new one, and a new one starts at its first frame —
         so a cell that sat near the edge looked frozen. Once mounted, it stays. */
      return;
    }
    var anim = live[key];
    if (!anim) return;
    delete live[key];
    LOTTIE_LIVE = Math.max(0, LOTTIE_LIVE - 1);
    try { if (anim.destroy) anim.destroy(); } catch (e) {}
    var host = el.querySelector('.emoji-anim');
    if (host) {
      var p = POS[key] || [0, 0];
      var tile = document.createElement('i');
      tile.setAttribute('style', 'background-position:' + p[0] + 'px ' + p[1] + 'px');
      host.parentNode.replaceChild(tile, host);
    }
  }

  function watchCells(g) {
    if (!('IntersectionObserver' in window)) return;
    if (!cellIO) {
      cellIO = new IntersectionObserver(function (es) {
        es.forEach(function (en) {
          if (en.isIntersecting) mountCell(en.target);
          else unmountCell(en.target);
        });
      }, { root: scroll, rootMargin: '80px 0px' });
    }
    Array.prototype.forEach.call(g.querySelectorAll('[data-l],[data-a]'), function (c) { cellIO.observe(c); });
  }

  function grid(items, custom) {
      var g = document.createElement('div');
      g.className = 'emoji-grid';
      items.forEach(function (it) {
        g.appendChild(imgCell(custom ? it.src : it.i, custom ? it.code : it.u, it.n || it.name, custom));
      });
      setTimeout(function () { watchCells(g); }, 0);
      return g;
    }

    function section(id, label, items, custom, note) {
      var sec = document.createElement('div');
      sec.className = 'emoji-sec';
      sec.setAttribute('data-sec', id);
      var h = document.createElement('div');
      h.className = 'emoji-h';
      h.textContent = label;
      sec.appendChild(h);
      if (note) {
        var p = document.createElement('div');
        p.className = 'emoji-note';
        p.textContent = note;
        sec.appendChild(p);
        return sec;
      }
      var ph = document.createElement('div');
      ph.className = 'emoji-ph';
      ph.style.height = Math.ceil(items.length / 8) * 38 + 'px';
      sec.appendChild(ph);
      sec._items = items;
      sec._custom = custom;
      sec._ph = ph;
      return sec;
    }

    /* ---- GIF tab -------------------------------------------------------------
       Trending when the tab opens, search when something is typed. Nothing is
       fetched until the tab is actually opened, and every response is cached by
       query so flipping back and forth costs nothing. */
    function gifGrid(list, note) {
      var wrap = document.createElement('div');
      wrap.className = 'emoji-sec';
      wrap.setAttribute('data-sec', 'gif');
      if (note) {
        var h = document.createElement('div');
        h.className = 'emoji-note';
        h.innerHTML = note;
        wrap.appendChild(h);
        return wrap;
      }
      var g = document.createElement('div');
      g.className = 'emoji-gifs';
      list.forEach(function (it) {
        var url = it.images && (it.images.fixed_height_small || it.images.fixed_height || it.images.original);
        if (!url) return;
        var b = document.createElement('button');
        b.type = 'button';
        b.className = 'emoji-gif';
        b.setAttribute('data-gif', url.url);
        b.setAttribute('data-full', (it.images.original && it.images.original.url) || url.url);
        b.title = (it.title || 'GIF');
        b.innerHTML = '<img loading="lazy" decoding="async" alt="" src="' + esc(url.url) + '">';
        g.appendChild(b);
      });
      wrap.appendChild(g);
      var by = document.createElement('div');
      by.className = 'emoji-by';
      by.textContent = 'Powered by GIPHY';
      wrap.appendChild(by);
      return wrap;
    }

    function gifMessage(html) {
      scroll.innerHTML = '';
      scroll.classList.add('emoji-empty');
      var sec = document.createElement('div');
      sec.className = 'emoji-sec';
      sec.setAttribute('data-sec', 'gif');
      sec.innerHTML = '<div class="emoji-note">' + html + '</div>';
      scroll.appendChild(sec);
    }

    /* one scroll of groups, each group GIPHY's own category under its word.
       Nothing is fetched until the GIF section is open, and a group only asks
       for its own gifs when it comes into view, three at a time. */
    var gifCats = null, gifQueue = [], gifBusy = 0;
    function gifFetch(q, n, cb) {
      gifQueue.push({ q: q, n: n, cb: cb });
      pumpGifs();
    }
    function pumpGifs() {
      while (gifBusy < 3 && gifQueue.length) {
        (function (job) {
          gifBusy++;
          var gp = (job.q === 'trending')
            ? gifGet('trending', 'limit=' + job.n + '&rating=pg-13')
            : gifGet('search', 'q=' + encodeURIComponent(job.q) + '&limit=' + job.n + '&rating=pg-13');
          gp.then(function (j) { job.cb((j && j.data) || []); })
            .catch(function () { job.cb([]); })
            .then(function () { gifBusy--; pumpGifs(); });
        })(gifQueue.shift());
      }
    }

    function gifGroup(label, q) {
      var sec = document.createElement('div');
      sec.className = 'emoji-sec';
      sec.setAttribute('data-sec', 'gif-' + q);
      var h = document.createElement('div');
      h.className = 'emoji-h';
      h.textContent = label;
      sec.appendChild(h);
      var slot = document.createElement('div');
      slot.className = 'emoji-note';
      slot.textContent = 'بيحمّل…';
      sec.appendChild(slot);
      var done = false;
      function fillIt() {
        if (done) return;
        done = true;
        if (gifCache['cat:' + q]) { swap(gifCache['cat:' + q]); return; }
        gifFetch(q, 8, function (list) {
          gifCache['cat:' + q] = list;
          swap(list);
        });
      }
      function swap(list) {
        var g = document.createElement('div');
        g.className = 'emoji-gifs';
        (list || []).forEach(function (it) {
          var url = it.images && (it.images.fixed_height_small || it.images.fixed_height || it.images.original);
          if (!url) return;
          var b = document.createElement('button');
          b.type = 'button';
          b.className = 'emoji-gif';
          b.setAttribute('data-gif', url.url);
          b.setAttribute('data-full', (it.images.original && it.images.original.url) || url.url);
          b.title = it.title || 'GIF';
          b.innerHTML = '<img loading="lazy" decoding="async" alt="" src="' + esc(url.url) + '">';
          g.appendChild(b);
        });
        if (!g.children.length) {
          var p = document.createElement('div');
          p.className = 'emoji-note';
          p.textContent = 'مفيش صور في التصنيف ده';
          sec.replaceChild(p, slot);
          return;
        }
        sec.replaceChild(g, slot);
        if (box._place) box._place();
      }
      sec._fill = fillIt;
      return sec;
    }

    function paintGifs(q) {
      scroll.classList.remove('emoji-empty');
      if (q) {
        var key = 'q:' + q;
        if (gifCache[key]) {
          scroll.innerHTML = '';
          scroll.appendChild(gifGrid(gifCache[key]));
          return;
        }
        if (!gifReady()) {
          gifMessage('تصنيف الـGIF جاهز — ناقص بس مفتاح GIPHY.<br>هيتحط في <b>config.js</b> كـ <b>window.NOK_GIPHY_KEY</b>، وبعدها التصنيف يشتغل من غير أي تعديل تاني.');
          return;
        }
        gifMessage('بيحمّل…');
        gifGet('search', 'limit=30&rating=pg-13&q=' + encodeURIComponent(q))
          .then(function (j) {
            var list = (j && j.data) || [];
            gifCache[key] = list;
            if (activeTab !== 'gif') return;
            if (!list.length) { gifMessage('مفيش نتايج للكلمة دي'); if (box._place) box._place(); return; }
            scroll.innerHTML = '';
            scroll.appendChild(gifGrid(list));
            if (box._place) box._place();
          }).catch(function () {
            if (activeTab === 'gif') gifMessage('مش قادر أوصل لـGIPHY دلوقتي');
          });
        return;
      }
      if (!gifReady()) {
        gifMessage('صور متحركة GIF — ناقص بس مفتاح GIPHY.<br>هيتحط في <b>config.js</b> كـ <b>window.NOK_GIPHY_KEY</b>، وبعدها التصنيفات تظهر هنا، كل تصنيف تحت كلمته، في نفس القائمة.');
        return;
      }
      if (gifCats) { paintCatList(); return; }
      gifMessage('بيحمّل…');
      gifGet('categories', 'limit=14')
        .then(function (j) {
          gifCats = ((j && j.data) || []).slice(0, 14);
          if (activeTab !== 'gif') return;
          paintCatList();
        }).catch(function (err) {
          if (activeTab !== 'gif') return;
          if (err && err.message === 'no_token') {
            gifMessage('صور متحركة GIF محتاجة تسجيل دخول — المفتاح محفوظ على السيرفر، والصفحة لازم تبعت توكن الحساب مع الطلب.');
            return;
          }
          gifMessage('مش قادر أوصل لـGIPHY دلوقتي');
        });
    }

    function paintCatList() {
      scroll.innerHTML = '';
      scroll.classList.remove('emoji-empty');
      var trend = gifGroup('الأكثر رواجًا', 'trending');
      trend.setAttribute('data-sec', 'gif-trending');
      scroll.appendChild(trend);
      trend._fill();
      (gifCats || []).forEach(function (c) {
        var name = c.name || '';
        if (!name) return;
        scroll.appendChild(gifGroup(name, name));
      });
      if (!('IntersectionObserver' in window)) {
        Array.prototype.forEach.call(scroll.querySelectorAll('.emoji-sec'), function (s) { if (s._fill) s._fill(); });
        return;
      }
      var io2 = new IntersectionObserver(function (es) {
        es.forEach(function (en) {
          if (!en.isIntersecting) return;
          io2.unobserve(en.target);
          if (en.target._fill) en.target._fill();
        });
      }, { root: scroll, rootMargin: '260px 0px' });
      Array.prototype.forEach.call(scroll.querySelectorAll('.emoji-sec'), function (s) {
        if (s.getAttribute('data-sec') !== 'gif-trending') io2.observe(s);
      });
      if (box._place) box._place();
    }

    function paintRecent() {
      var host = scroll.querySelector('[data-sec="recent"]');
      if (!host) return;
      var old = host.querySelector('.emoji-grid, .emoji-note');
      if (old) old.parentNode.removeChild(old);
      var list = recents();
      if (!list.length) {
        var p = document.createElement('div');
        p.className = 'emoji-note';
        p.textContent = 'لسه مفيش إيموجي مستخدمة';
        host.appendChild(p);
        return;
      }
      var items = [];
      list.forEach(function (id) {
        if (id.charAt(0) === ':') {
          var code = id.slice(1, -1);
          var c = customList().filter(function (x) { return x.code === code; })[0];
          if (c) items.push({ custom: true, src: c.src, code: c.code, name: c.name });
        } else {
          var e = ALL.filter(function (x) { return x.u === id; })[0];
          if (e) items.push(e);
        }
      });
      var normal = items.filter(function (i) { return !i.custom; });
      var custom = items.filter(function (i) { return i.custom; });
      if (normal.length) host.appendChild(grid(normal, false));
      if (custom.length) host.appendChild(grid(custom, true));
    }

    var nokSec = null, spyLock = 0;

    /* the set can land after the panel is already open; rebuild just its section
       in place instead of asking the user to close and reopen the picker */
    function refreshNok() {
      if (!nokSec || !nokSec.parentNode) return;
      var fresh = section('nok', 'إيموجيز نوكفيث', customList(), true, '');
      nokSec.parentNode.replaceChild(fresh, nokSec);
      nokSec = fresh;
      fill(fresh);
      paintRecent();
      /* the section grew, so the scroll position no longer points at it */
      if (activeTab === 'nok') { spyLock = Date.now() + 400; scroll.scrollTop = topOf(fresh) - 2; setActive('nok'); }
      if (box._place) box._place();
    }

    /* his own emoji, with the tile that opens the maker at the end of the row */
    function paintMine() {
      var sec = document.createElement('div');
      sec.className = 'emoji-sec';
      sec.setAttribute('data-sec', 'mine');
      var h = document.createElement('div');
      h.className = 'emoji-h';
      h.textContent = 'ماي إيموجيز';
      sec.appendChild(h);
      var list = mineList();
      if (!list.length) {
        var p = document.createElement('div');
        p.className = 'emoji-note';
        p.textContent = 'لسه مفيش إيموجيز من صورك. اضغط + وهات صورة، نقصها ونحطها هنا.';
        sec.appendChild(p);
      }
      var g = document.createElement('div');
      g.className = 'emoji-grid';
      list.forEach(function (e) {
        var b = document.createElement('button');
        b.type = 'button';
        b.className = 'emoji-cell nke-cell';
        b.setAttribute('data-e', e.char);
        b.title = e.name || 'emoji';
        b.innerHTML = '<img class="nke" src="' + esc(e.url) + '" alt="" loading="lazy" decoding="async">';
        g.appendChild(b);
      });
      var add = document.createElement('button');
      add.type = 'button';
      add.className = 'emoji-cell nke-add';
      add.setAttribute('data-new-emoji', '1');
      add.title = 'إيموجي جديد من صورة';
      add.innerHTML = '+';
      g.appendChild(add);
      /* the maker is the plans table's cutout row */
      if (window.NOKVETH_MARK_PLAN_LOCK) window.NOKVETH_MARK_PLAN_LOCK(add, 'cutout', 'free');
      sec.appendChild(g);
      return sec;
    }

    function buildEmoji() {
      activeTab = 'emoji';
      scroll.innerHTML = '';
      scroll.classList.remove('emoji-empty');
      /* most used first, then his own emoji, then the Nokveth set, then every
         other category in its own order */
      scroll.appendChild(section('recent', 'الأكثر استخدامًا', [], false, ''));
      scroll.appendChild(paintMine());
      GROUPS.forEach(function (g) {
        scroll.appendChild(section(g.id, g.label, byGroup[g.id] || [], false, ''));
      });
      nokSec = null;
      if (customAllowed()) {
        nokSec = section('nok', 'إيموجيز نوكفيث', customList(), true,
          customList().length ? '' : 'التصنيف جاهز — إيموجيز نوكفيث هتنزل هنا بعد الموافقة على تصميمها');
        /* straight after his own emoji, before every other category */
        var first = GROUPS.length ? scroll.querySelector('[data-sec="' + GROUPS[0].id + '"]') : null;
        scroll.insertBefore(nokSec, first);
      }
      paintRecent();
      observe();
      if (!customList().length) onSetReady(refreshNok);
    }

    /* ---- ستيكرات -------------------------------------------------------------
       Same shape as the emoji list: the stickers the app has, grouped, most
       used first when there is a record of it, one scroll, word headers only.
       The app keeps its sticker list to itself, so it is asked for it if it
       will say, and the pack that ships with the site is always there. */
    var ST_RECENT = 'nok_sticker_recent_v1';
    function stickerRecents() {
      try { return JSON.parse(localStorage.getItem(ST_RECENT) || '[]') || []; } catch (e) { return []; }
    }
    function pushStickerRecent(id) {
      var l = stickerRecents().filter(function (x) { return x !== id; });
      l.unshift(id);
      try { localStorage.setItem(ST_RECENT, JSON.stringify(l.slice(0, 12))); } catch (e) {}
    }
    function stickerList() {
      if (window.NOK_STICKERS && window.NOK_STICKERS.length) return window.NOK_STICKERS.slice();
      var out = (window.NOKVETH_STICKERS || []).map(function (s) {
        return {
          id: s.id, name: s.name, builtin: true, shared: true,
          url: 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(s.svg)
        };
      });
      var grid = document.getElementById('stickerGrid');
      if (grid) {
        Array.prototype.forEach.call(grid.querySelectorAll('[data-sticker]'), function (t) {
          var img = t.querySelector('img');
          if (!img) return;
          out.push({
            id: t.getAttribute('data-sticker'),
            name: t.getAttribute('title') || '',
            url: img.getAttribute('src'),
            builtin: false,
            shared: !!t.querySelector('.sticker-badge')
          });
        });
      }
      return out;
    }

    function stickerGrid(items, addTile) {
      var g = document.createElement('div');
      g.className = 'emoji-grid nk-st-grid';
      items.forEach(function (s) {
        var b = document.createElement('button');
        b.type = 'button';
        b.className = 'emoji-cell nk-st';
        b.setAttribute('data-sticker-id', s.id);
        b.title = s.name || 'sticker';
        b.innerHTML = '<img src="' + esc(s.url) + '" alt="" loading="lazy" decoding="async">';
        g.appendChild(b);
      });
      if (addTile) {
        var a = document.createElement('button');
        a.type = 'button';
        a.className = 'emoji-cell nk-st-add';
        a.setAttribute('data-sticker-add', '1');
        a.title = 'ستيكر جديد من صورة';
        a.textContent = '+';
        g.appendChild(a);
      }
      return g;
    }

    function stickerSec(id, label, items, addTile) {
      var sec = document.createElement('div');
      sec.className = 'emoji-sec';
      sec.setAttribute('data-sec', id);
      var h = document.createElement('div');
      h.className = 'emoji-h';
      h.textContent = label;
      sec.appendChild(h);
      sec.appendChild(stickerGrid(items, addTile));
      return sec;
    }

    var stLoadAsked = false;
    function buildStickers() {
      activeTab = 'sticker';
      scroll.innerHTML = '';
      scroll.classList.remove('emoji-empty');
      /* the app keeps its sticker list to itself; if it offers a way to ask for
         it, ask once and redraw when the list lands */
      if (!stLoadAsked && typeof window.NOK_LOAD_STICKERS === 'function') {
        stLoadAsked = true;
        try {
          var pr = window.NOK_LOAD_STICKERS();
          if (pr && pr.then) pr.then(function () { if (TOP === 'sticker') buildStickers(); }, function () {});
        } catch (e) {}
      }
      var all = stickerList();
      var byId = {};
      all.forEach(function (s) { byId[s.id] = s; });
      var recent = stickerRecents().map(function (id) { return byId[id]; }).filter(Boolean);
      if (recent.length) scroll.appendChild(stickerSec('st-recent', 'الأكثر استخدامًا', recent, false));
      var builtin = all.filter(function (s) { return s.builtin; });
      var mine = all.filter(function (s) { return !s.builtin && !s.shared; });
      var shared = all.filter(function (s) { return !s.builtin && s.shared; });
      if (builtin.length) scroll.appendChild(stickerSec('st-pack', 'ستيكرات نوكفيث', builtin, true));
      else if (!all.length) scroll.appendChild(stickerSec('st-pack', 'ستيكرات نوكفيث', [], true));
      if (mine.length) scroll.appendChild(stickerSec('st-mine', 'ستيكراتي', mine, true));
      if (shared.length) scroll.appendChild(stickerSec('st-shared', 'مشتركة', shared, false));
      if (box._place) box._place();
    }

    /* a sticker leaves through the app's own send, so nothing here has to know
       how a sticker message is built */
    function sendSticker(id) {
      var s = stickerList().filter(function (x) { return x.id === id; })[0];
      pushStickerRecent(id);
      close();
      if (typeof window.NOK_SEND_STICKER === 'function') {
        window.NOK_SEND_STICKER(s || { id: id });
        return;
      }
      var tile = document.querySelector('#stickerGrid [data-sticker="' + id + '"]');
      if (tile) { tile.click(); return; }
      var b = document.getElementById('stickerBtn');
      if (b) b.click();
    }

    function searchStickers(q) {
      scroll.innerHTML = '';
      scroll.classList.remove('emoji-empty');
      var hits = stickerList().filter(function (s) { return !q || norm(s.name || '').indexOf(q) !== -1; });
      scroll.appendChild(stickerSec('st-hits', 'نتيجة البحث (' + hits.length + ')', hits, false));
    }

    /* ---- the switch -------------------------------------------------------- */
    function switchTo(top) {
      TOP = top;
      activeTab = top;
      Array.prototype.forEach.call(switchEl.children, function (b) {
        var on = b.getAttribute('data-sw') === top;
        b.classList.toggle('on', on);
        b.setAttribute('aria-selected', on ? 'true' : 'false');
      });
      search.value = '';
      scroll.scrollTop = 0;
      if (top === 'gif' && !tabAllowed('gif')) {
        gifMessage('الـGIF في باقة أعلى. اطلبها من المالك وهو بيفتحها لحسابك.');
        return;
      }
      if (top === 'emoji' && !tabAllowed('emoji')) {
        gifMessage('الإيموجيز المتحركة في باقة أعلى. اطلبها من المالك وهو بيفتحها لحسابك.');
        /* the note is the emoji section, not the gif one: the scroll spy reads
           this attribute to say which tab is on screen */
        var note = scroll.querySelector('[data-sec="gif"]');
        if (note) note.setAttribute('data-sec', 'emoji');
        return;
      }
      if (top === 'sticker') buildStickers();
      else if (top === 'gif') paintGifs('');
      else buildEmoji();
      if (box._place) box._place();
    }

    var io = null;
    function observe() {
      if (io) io.disconnect();
      if (!('IntersectionObserver' in window)) {
        Array.prototype.forEach.call(scroll.querySelectorAll('.emoji-sec'), fill);
        return;
      }
      io = new IntersectionObserver(function (entries) {
        entries.forEach(function (en) { if (en.isIntersecting) fill(en.target); });
      }, { root: scroll, rootMargin: '400px 0px' });
      Array.prototype.forEach.call(scroll.querySelectorAll('.emoji-sec'), function (s) {
        if (s._ph) io.observe(s);
      });
    }

    function fill(sec) {
      if (!sec._ph || !sec._items) return;
      var g = grid(sec._items, sec._custom);
      sec.replaceChild(g, sec._ph);
      sec._ph = null;
      if (io) io.unobserve(sec);
    }

    function setActive(top) { if (top) switchTo(top); }

    /* offsetTop is measured against the panel, not the scroller, so a section
       further down the list lands short of the top by the header's height */
    function topOf(sec) {
      return sec.getBoundingClientRect().top - scroll.getBoundingClientRect().top + scroll.scrollTop;
    }

    /* the search is scoped to the section that is open: it searches emoji in
       إيموجيز, sticker names in ستيكرات, and GIPHY in GIF */
    search.addEventListener('input', function () {
      var q = norm(search.value);
      if (TOP === 'gif') { paintGifs(q); return; }
      if (TOP === 'sticker') { searchStickers(q); return; }
      if (!q) { buildEmoji(); return; }
      var hits = ALL.filter(function (e) {
        if (norm(e.n).indexOf(q) !== -1) return true;
        return (e.k || []).some(function (k) { return k.indexOf(q) !== -1; });
      });
      /* the emoji made from pictures are searched by their names too */
      mineList().forEach(function (c) {
        var n = norm(c.name || '');
        if (n && n.indexOf(q) !== -1) {
          hits.unshift({ custom: true, src: c.url, code: c.char, name: c.name, u: c.char, n: c.name, k: [] });
        }
      });
      /* the Nokveth set is searched by the same words as the standard one */
      customList().forEach(function (c) {
        var n = norm(c.name);
        if (n.indexOf(q) !== -1 || (c.k || []).some(function (k) { return k.indexOf(q) !== -1; })) {
          hits.unshift({ custom: true, src: c.src, code: c.code, name: c.name, u: c.code, n: c.name, k: c.k });
        }
      });
      hits.sort(function (a, b) { return score(a, q) - score(b, q); });
      hits = hits.slice(0, 240);
      scroll.innerHTML = '';
      scroll.appendChild(section('hits', 'نتيجة البحث (' + hits.length + ')', hits, false, ''));
      fill(scroll.querySelector('[data-sec="hits"]'));
    });

    box.addEventListener('click', function (ev) {
      ev.stopPropagation();
      var sw = ev.target.closest('[data-sw]');
      if (sw) { switchTo(sw.getAttribute('data-sw')); return; }
      var stAdd = ev.target.closest('[data-sticker-add]');
      if (stAdd) {
        close();
        var up = document.getElementById('stickerUpload') || document.getElementById('stickerAdd');
        if (up) { up.click(); return; }
        var sb = document.getElementById('stickerBtn');
        if (sb) sb.click();
        return;
      }
      var st = ev.target.closest('[data-sticker-id]');
      if (st) { sendSticker(st.getAttribute('data-sticker-id')); return; }
      var add = ev.target.closest('[data-new-emoji]');
      if (add) {
        close();
        try { document.dispatchEvent(new CustomEvent('nokveth:new-emoji')); } catch (e) {}
        return;
      }
      var g = ev.target.closest('[data-gif]');
      if (g) {
        var gif = g.getAttribute('data-full') || g.getAttribute('data-gif');
        close();
        if (typeof window.NOK_INSERT_GIF === 'function') window.NOK_INSERT_GIF(gif, ta);
        else insert(ta, gif);
        return;
      }
      var c = ev.target.closest('[data-e]');
      if (c) pick(c.getAttribute('data-e'));
    });

    switchTo('emoji');

    /* above the button, inside the window, on the side the button is on.
       Called again whenever the panel changes height (a tab switch, GIFs
       arriving), because a box measured while it was still empty lands wrong. */
    /* on a phone the sheet is pinned to the composer's top edge, not floated */
    function sheetMode() {
      try {
        return window.matchMedia('(max-width: 560px), (pointer: coarse)').matches;
      } catch (e) { return false; }
    }

    function place() {
      var rect = anchor.getBoundingClientRect();
      if (sheetMode()) {
        box.style.top = 'auto';
        box.style.left = '0';
        box.style.right = '0';
        var bar = anchor.closest('form') || anchor;
        var barTop = Math.round(bar.getBoundingClientRect().top);
        box.style.bottom = Math.max(0, window.innerHeight - barTop) + 'px';
        box.style.maxHeight = Math.max(180, barTop - 8) + 'px';
        return;
      }
      /* never taller than the room above the button, whatever the tab */
      box.style.maxHeight = Math.max(190, Math.round(rect.top - 16)) + 'px';
      var h = box.offsetHeight, w = box.offsetWidth;
      var top = rect.top - h - 8;
      if (top < 8) top = Math.min(window.innerHeight - h - 8, rect.bottom + 8);
      var left = Math.min(Math.max(8, rect.left), Math.max(8, window.innerWidth - w - 12));
      box.style.top = Math.max(8, top) + 'px';
      box.style.left = left + 'px';
    }
    place();
    window.addEventListener('resize', place);
    box._place = place;

    setTimeout(function () {
      document.addEventListener('click', close, { once: true });
    }, 0);
    document.addEventListener('keydown', function onEsc(ev) {
      if (ev.key !== 'Escape') return;
      document.removeEventListener('keydown', onEsc);
      close();
    });
  }

  function wire() {
    /* touching the field closes the panel, so the keyboard can come back */
    ['input', 'dmInput', 'roomInput'].forEach(function (id) {
      var ta = document.getElementById(id);
      if (!ta) return;
      ['focus', 'pointerdown', 'click'].forEach(function (ev) {
        ta.addEventListener(ev, function () { if (pop) close(); }, { passive: true });
      });
    });
    var room = document.getElementById('emojiBtn');
    var dm = document.getElementById('dmEmojiBtn');
    if (room) room.addEventListener('click', function (ev) {
      ev.stopPropagation();
      open(room, document.getElementById('input'));
    });
    if (dm) dm.addEventListener('click', function (ev) {
      ev.stopPropagation();
      open(dm, document.getElementById('dmInput'));
    });
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', wire);
  else wire();
})();
