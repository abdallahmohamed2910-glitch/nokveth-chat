/* Nokveth Chat — UI controller */
/* The emoji picker loads before this file and may reach for the GIF hook the
   moment the page is usable. The real hook lives inside the controller below,
   so this first piece answers for it until then: a GIF tapped in that window is
   kept and run instead of dropped on the floor. */
(function () {
  var waiting = [];
  window.NOK_INSERT_GIF = function () {
    waiting.push([].slice.call(arguments));
    return true;
  };
  window.__nokGifReady = function (fn) {
    window.NOK_INSERT_GIF = fn;
    var queued = waiting;
    waiting = [];
    queued.forEach(function (args) {
      try { fn.apply(null, args); } catch (e) {}
    });
  };
})();
(function () {
  'use strict';

  var cfg = window.NOKVETH_CONFIG || {};
  var ROOM = (cfg.room && cfg.room.name) || 'general';
  var OWNER = (cfg.room && cfg.room.ownerName) || 'Nokveth';
  var PAGE = (cfg.room && cfg.room.pageSize) || 30;
  /* how many messages a private thread or a user's room holds live. The rest
     is one page at a time behind "load older". */
  var THREAD_PAGE = 40;
  /* how many search results a press shows, and how many "show more" adds */
  var SEARCH_PAGE = 5;
  var EMOJIS = ['👍', '❤️', '😂', '😮', '😢', '🔥'];

  /* a line with a number or a name inside it cannot go through the literal
     table, so the two versions live here side by side */
  function ar() {
    return !(window.NokvethI18n && window.NokvethI18n.lang && window.NokvethI18n.lang() === 'en');
  }

  function svgIcon(inner, size) {
    return '<svg class="ic" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" ' +
      'stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + inner + '</svg>';
  }
  var ICON = {
    eye: svgIcon('<path d="M2 12s3.6-6 10-6 10 6 10 6-3.6 6-10 6-10-6-10-6z"/><circle cx="12" cy="12" r="3"/>'),
    eyeOff: svgIcon('<path d="M3 3l18 18"/><path d="M10.6 6.2A9.6 9.6 0 0 1 12 6c6.4 0 10 6 10 6a17 17 0 0 1-3.4 3.9"/><path d="M6.6 7.9A16.6 16.6 0 0 0 2 12s3.6 6 10 6a9.7 9.7 0 0 0 4.2-.9"/><path d="M9.9 9.9a3 3 0 0 0 4.2 4.2"/>'),
    moon: svgIcon('<path d="M20 14.5A8.5 8.5 0 1 1 9.5 4a6.8 6.8 0 0 0 10.5 10.5z"/>'),
    sun: svgIcon('<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/>'),
    smile: svgIcon('<circle cx="12" cy="12" r="9"/><path d="M8.5 14.5a4.5 4.5 0 0 0 7 0"/><path d="M9 9.5h.01M15 9.5h.01"/>'),
    forward: svgIcon('<path d="M14 5l7 7-7 7"/><path d="M21 12H8a4 4 0 0 0-4 4v3"/>'),
    reply: svgIcon('<path d="M9 10l-5 4 5 4"/><path d="M4 14h9a7 7 0 0 0 7-7"/>'),
    trash: svgIcon('<path d="M4 7h16"/><path d="M9 7V5a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2"/><path d="M6 7l1 13a1 1 0 0 0 1 1h8a1 1 0 0 0 1-1l1-13"/><path d="M10 11v6M14 11v6"/>'),
    play: svgIcon('<path d="M8 5.5v13l11-6.5z" fill="currentColor" stroke="none"/>'),
    pause: svgIcon('<path d="M8 5h3v14H8zM13 5h3v14h-3z" fill="currentColor" stroke="none"/>'),
    image: svgIcon('<rect x="3" y="4" width="18" height="16" rx="2.5"/><circle cx="8.5" cy="9.5" r="1.6"/><path d="M21 15.5l-4.5-4.5L7 20"/>'),
    video: svgIcon('<rect x="3" y="5" width="13" height="14" rx="2.5"/><path d="M16 10l5-3v10l-5-3z"/>'),
    file: svgIcon('<path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z"/><path d="M14 3v5h5"/>'),
    pin: svgIcon('<path d="M9 3h6l-1 6 3 3v2H7v-2l3-3z"/><path d="M12 14v7"/>'),
    pencil: svgIcon('<path d="M4 20h4l10-10a2.8 2.8 0 0 0-4-4L4 16z"/><path d="M13.5 6.5l4 4"/>'),
    sticker: svgIcon('<path d="M4 6.5A2.5 2.5 0 0 1 6.5 4h11A2.5 2.5 0 0 1 20 6.5v7L14 20H6.5A2.5 2.5 0 0 1 4 17.5z"/><path d="M20 13.5h-4.5A2 2 0 0 0 13.5 16v4"/>'),
    expand: svgIcon('<path d="M9 4H4v5"/><path d="M15 20h5v-5"/><path d="M20 9V4h-5"/><path d="M4 15v5h5"/>'),
    block: svgIcon('<circle cx="12" cy="12" r="8.5"/><path d="M6 6l12 12"/>'),
    unblock: svgIcon('<path d="M9 10l-5 4 5 4"/><path d="M4 14h9a7 7 0 0 0 7-7"/>'),
    pinSmall: svgIcon('<path d="M9 3h6l-1 6 3 3v2H7v-2l3-3z"/><path d="M12 14v7"/>'),
    lock: svgIcon('<rect x="4" y="10" width="16" height="10" rx="2.2"/><path d="M8 10V7.5a4 4 0 0 1 8 0V10"/>'),
    check: svgIcon('<path d="M5 12.5l4.5 4.5L19 7"/>')
  };

  var $ = function (sel, root) { return (root || document).querySelector(sel); };
  var $$ = function (sel, root) { return Array.prototype.slice.call((root || document).querySelectorAll(sel)); };

  var state = {
    backend: null,
    /* when this session began. A brand-new account's first reads can be
       refused for a moment while the rules catch up with its own rows, and
       the first seconds of a session are the only time that is treated as
       transient rather than as a broken room. */
    sessionStartedAt: 0,
    /* a stream that is refused must not read as an empty room */
    streamBroken: false,
    /* the room's own truth arrives late: until it does, an empty list has to
       say it is still loading, and only after that may it say the room is
       empty. Saying "no messages" while the answer is still on its way is the
       one lie that makes a room look broken. */
    messagesLoaded: false,
    /* the first page was given a deadline and did not answer it: the list says
       the room could not be read instead of loading for ever. It is cleared by
       any real answer - the late read, a retry, or a stream that carries a
       message. */
    messagesGaveUp: false,
    /* one more read is in flight, asked for by a press. The honest line stays
       on screen while it runs; only the button changes. */
    messagesRetrying: false,
    roomsLoaded: false,
    me: null,
    accounts: [],
    online: [],
    messages: [],
    hasMore: true,
    replyTo: null,
    typing: [],
    threads: [],
    live: false,
    messagesLive: false,
    blocks: { uids: [], names: [] },
    ownerMsgs: [], ownerReq: null, ownerUnsub: null, ownerIntro: null, ownerIntroUnsub: null,
    ownerIntroShow: null,
    dm: { open: false, uid: '', name: '', convId: '', messages: [], unsub: null, gate: null, gateUnsub: null },
    admin: { blockedWords: [], blockedIps: [] },
    pendingMedia: null,
    /* a message drawn the moment it is sent, before the server has written it:
       the box empties at once, so the bubble has to be there at once too */
    pendingSends: [],
    stickers: [],
    pickerMode: 'message',
    knownIds: {},
    /* the ids the live window covered last time: what leaves it is a delete
       or a message pushed out by newer ones, and only the database says which */
    liveIds: {},
    olderBusy: false,
    dmOlderBusy: false,
    roomOlderBusy: false,
    /* the documents a keyword search reads once for the session, and the
       promise that is fetching them: every press after that is a filter over
       what is already in memory */
    searchDocs: null,
    searchDocsJob: null,
    searchDocsAt: 0,
    /* the last result list, how much of it is on screen, and whether a fetch
       is out. The paging is over the list, never over the database. */
    searchHits: [],
    searchQuery: '',
    searchShown: 0,
    searchBusy: false,
    /* the live directory has delivered a list, so the panels answer from it
       instead of reading the whole collection again */
    accountsLive: false,
    accountsJob: null,
    atBottom: true,
    dmAtBottom: true,
    dmUnread: 0,
    roomAtBottom: true,
    roomUnread: 0,
    unread: 0,
    seenIds: {},
    titleUnread: 0,
    pinned: null,
    /* every pin, oldest first: the bar shows the one nearest the scroll */
    pinnedItems: [],
    pinShown: null,
    pinMigrated: false,
    /* every announcement, oldest first: each one is a card in the room at
       the moment it was sent, so the list is kept and not only the last */
    announcements: [], annSig: '',
    /* the refusal notices of the public room, oldest first, and the owner's
       words for the card they draw. A notice is a time and nothing else: no
       name ever reaches this list, so no card can carry one. */
    refusals: [], refusalSig: '',
    /* the owner's System chat is open on screen */
    system: false,
    /* the owner's text for the refusal card, read once at start-up. Empty
       means he never wrote one and the site's own text is used. */
    warning: null,
    mediaCache: {},
    searchTimer: null,
    whisperTo: null,
    burnRoom: false,
    burnDm: false,
    whisperCache: {},
    burnReveal: {},
    roomCall: null,
    reacts: {},
    reactsUnsub: null,
    roomCallUnsub: null,
    rooms: [],
    /* the user room that is open: its own document, messages and waiting
       messages, so it never mixes with the public room or a private chat */
    room: { open: false, id: '', data: null, messages: [], due: [], mine: [], refusals: [], unsubs: [], replyTo: null, pending: null },
    /* scheduled messages, per target: what is due (everybody sees it) and
       what is still waiting (only its author does) */
    sched: { mainDue: [], mainMine: [], dmDue: [], dmMine: [] },
    /* the room summary: the inbox of recaps, when he was last here, and the
       one just made */
    summaries: [], lastVisitAt: 0, summaryBusy: false, summaryFocus: '',
    summaryWired: false, summaryUnsub: null, summaryBeat: null, summaryWait: null, summaryWaits: 0
  };

  /* ------------------------------------------------------------------ utils */

  function esc(str) {
    return String(str == null ? '' : str)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  }
  function escRe(str) { return String(str).replace(/[.*+?^${}()|[\]\\]/g, '\\$&'); }
  function initials(name) { return String(name || '?').trim().charAt(0).toUpperCase() || '?'; }

  /* One answer for "who is this", and the uid decides it. A removed account
     keeps every message it ever sent and loses only its name; the name goes
     back into the pool and somebody new can take it, so a name alone can never
     tell the two apart. Every surface that prints a person asks this one
     function, so a screen nobody remembered cannot leak the old name. */
  function goneLabel() {
    var i18n = window.NokvethI18n;
    if (i18n && i18n.t) {
      var label = i18n.t('msg.deletedAccount');
      if (label && label !== 'msg.deletedAccount') return label;
    }
    return T('حساب محذوف', 'Deleted Account');
  }

  function ownerUidOf() { return (state.backend && state.backend.ownerUid) || ''; }

  function uidIsGone(uid) {
    if (!uid || uid === ownerUidOf()) return false;
    /* an empty list is a list that has not arrived, not a site with nobody on
       it: while it is empty, nobody is called gone */
    if (!state.accounts.length) return false;
    return !state.accounts.some(function (a) { return a && a.uid === uid; });
  }

  function accountGone(name) {
    if (!state.accounts.length) return false;
    return !state.accounts.some(function (a) { return same(a.name, name); });
  }

  /* uid first, the stored name second: a message that carries a uid is decided
     by the account behind it; one that does not falls back to the name */
  function displayName(uid, name) {
    if (isOwnerName(name) || (uid && uid === ownerUidOf())) return name || '';
    if (uid) return uidIsGone(uid) ? goneLabel() : (name || '');
    return accountGone(name) ? goneLabel() : (name || '');
  }

  function authorLabel(name, uid) { return displayName(uid, name); }

  function avatarTag(name, uid) {
    if (uid ? uidIsGone(uid) : accountGone(name)) return '<span class="avatar gone" aria-hidden="true"></span>';
    var acct = state.accounts.filter(function (a) { return same(a.name, name); })[0];
    var photo = acct && acct.photoURL;
    if (photo) return '<span class="avatar has-photo"><img src="' + esc(photo) + '" alt=""></span>';
    /* the owner's avatar is red everywhere, whatever colour the account
       carries and whatever the name would hash to */
    if (isOwnerName(name)) {
      return '<span class="avatar" style="background:rgba(225,29,46,.18);border-color:rgba(225,29,46,.42);color:#e11d2e">' +
        esc(initials(name)) + '</span>';
    }
    /* the box wears the colour the name is drawn in: one answer feeds both, so
       a member who picked blue gets a blue initial on a blue-tinted square.
       The letter keeps the hue and sits in a lightness band that clears the
       tint, so a dark navy never turns into a smudge on the black theme */
    var hsl = colourHsl(colourHexFor(name));
    if (!hsl) return '<span class="avatar">' + esc(initials(name)) + '</span>';
    var ink = Math.min(68, Math.max(60, hsl.l));
    var tint = hsl.h + ' ' + hsl.s + '% ' + hsl.l + '%';
    return '<span class="avatar" style="background:hsl(' + tint + ' / .18);border-color:hsl(' + tint + ' / .45);color:hsl(' + hsl.h + ' ' + hsl.s + '% ' + ink + '%)">' + esc(initials(name)) + '</span>';
  }
  function same(a, b) { return String(a || '').toLowerCase() === String(b || '').toLowerCase(); }

  /* the clock and the day dividers speak the language the interface is in */
  function localeTag() {
    /* the interface language is already on <html> at first paint, before
       setLang() runs: take it from there so the first render is not formatted
       with the wrong locale and corrected a tick later */
    var tag = document.documentElement.getAttribute('lang')
      || (window.NokvethI18n && window.NokvethI18n.lang && window.NokvethI18n.lang())
      || 'ar';
    return tag === 'ar' ? 'ar-EG-u-nu-latn' : 'en-GB';
  }
  function formatTime(ts) {
    var d = new Date(ts), now = new Date();
    var loc = localeTag();
    var t = d.toLocaleTimeString(loc, { hour: 'numeric', minute: '2-digit' });
    if (d.toDateString() === now.toDateString()) return t;
    var yesterday = new Date(now.getTime() - 86400000);
    if (d.toDateString() === yesterday.toDateString()) return window.NokvethI18n.t('Yesterday') + ' ' + t;
    return d.toLocaleDateString(loc, { month: 'short', day: 'numeric' }) + ' ' + t;
  }
  function dayLabel(ts) {
    var d = new Date(ts), now = new Date();
    var loc = localeTag();
    if (d.toDateString() === now.toDateString()) return window.NokvethI18n.t('Today');
    var y = new Date(now.getTime() - 86400000);
    if (d.toDateString() === y.toDateString()) return window.NokvethI18n.t('Yesterday');
    return d.toLocaleDateString(loc, { weekday: 'short', month: 'short', day: 'numeric' });
  }
  function formatBytes(bytes) {
    if (!bytes) return '';
    if (bytes < 1024) return bytes + ' B';
    if (bytes < 1024 * 1024) return (bytes / 1024).toFixed(0) + ' KB';
    return (bytes / 1024 / 1024).toFixed(1) + ' MB';
  }
  function formatDur(seconds) {
    var s = Math.max(0, Math.round(seconds || 0));
    return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0');
  }

  /* ------------------------------------------------------------------ theme */

  /* four looks. red is the house colour and comes with every plan; the other
     three are part of Pro, so the picker names that instead of hiding them. */
  var THEMES = [
    { id: 'red',   base: 'dark',  name: 'Red on black',  free: true },
    { id: 'black', base: 'dark',  name: 'Graphite',      free: false },
    { id: 'blue',  base: 'dark',  name: 'Midnight blue', free: false },
    { id: 'white', base: 'light', name: 'White',         free: false },
    /* the collection below is additive: the four above keep their colours,
       their order and their cards exactly as they were, and these sit after
       them, every one of them part of Pro. */
    { id: 'aurora',   base: 'dark',  name: 'Aurora',       ar: 'أورورا',        free: false },
    { id: 'neon',     base: 'dark',  name: 'Neon Tokyo',   ar: 'نيون طوكيو',    free: false },
    { id: 'glass',    base: 'dark',  name: 'Frosted glass', ar: 'زجاج مثلج',    free: false },
    { id: 'ocean',    base: 'dark',  name: 'Deep ocean',   ar: 'محيط عميق',     free: false },
    { id: 'sunset',   base: 'dark',  name: 'Sunset',       ar: 'غروب',          free: false },
    { id: 'forest',   base: 'dark',  name: 'Forest night', ar: 'غابة بالليل',   free: false },
    { id: 'sand',     base: 'dark',  name: 'Desert sand',  ar: 'صحراء',         free: false },
    { id: 'carbon',   base: 'dark',  name: 'Carbon',       ar: 'كربون',         free: false },
    { id: 'terminal', base: 'dark',  name: 'Terminal',     ar: 'تيرمنال',       free: false },
    { id: 'paper',    base: 'light', name: 'Paper',        ar: 'ورقي',          free: false },
    { id: 'sky',      base: 'light', name: 'Sky',          ar: 'سما',           free: false },
    { id: 'rain',     base: 'dark',  name: 'Rain',         ar: 'مطر',           free: false },
    { id: 'sea',      base: 'dark',  name: 'Sea',          ar: 'بحر',           free: false },
    { id: 'city',     base: 'dark',  name: 'Night city',   ar: 'مدينة بالليل',  free: false },
    { id: 'stars',    base: 'dark',  name: 'Stars',        ar: 'نجوم',          free: false },
    { id: 'marble',   base: 'light', name: 'Marble',       ar: 'رخام',          free: false },
    { id: 'smoke',    base: 'dark',  name: 'Smoke',        ar: 'دخان',          free: false },
    { id: 'geo',      base: 'dark',  name: 'Geometry',     ar: 'هندسي',         free: false },
    { id: 'bold',     base: 'dark',  name: 'Bold',         ar: 'جريء',          free: false },
    { id: 'candy',    base: 'dark',  name: 'Candy',        ar: 'صارخ',          free: false }
  ];
  /* Which themes are night and which are day is a fact about the colour, not
     about the name. Each theme's own page background is read from the theme
     itself and its relative luminance decides: a bright background is a day
     theme, anything else is a night theme. Reading it from the colour means a
     theme that changes its background changes its label with it. */
  var THEME_TONES = null;
  function themeTones() {
    if (THEME_TONES) return THEME_TONES;
    var root = document.documentElement;
    var was = root.getAttribute('data-theme');
    var map = {};
    function parse(c) {
      c = String(c || '').trim();
      var m = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(c);
      if (m) {
        var h = m[1];
        if (h.length === 3) h = h.charAt(0) + h.charAt(0) + h.charAt(1) + h.charAt(1) + h.charAt(2) + h.charAt(2);
        return [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16)];
      }
      m = /^rgba?\(([^)]+)\)$/i.exec(c);
      if (m) {
        var p = m[1].split(',');
        return [parseFloat(p[0]), parseFloat(p[1]), parseFloat(p[2])];
      }
      return null;
    }
    function lum(rgb) {
      var a = [0, 0, 0];
      for (var k = 0; k < 3; k++) {
        var v = rgb[k] / 255;
        a[k] = v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4);
      }
      return 0.2126 * a[0] + 0.7152 * a[1] + 0.0722 * a[2];
    }
    for (var i = 0; i < THEMES.length; i++) {
      var id = THEMES[i].id, l = -1;
      try {
        root.setAttribute('data-theme', id);
        var rgb = parse(getComputedStyle(root).getPropertyValue('--bg'));
        if (rgb) l = lum(rgb);
      } catch (e) {}
      map[id] = l >= 0.5 ? 'day' : 'night';
    }
    try { if (was) root.setAttribute('data-theme', was); else root.removeAttribute('data-theme'); } catch (e) {}
    THEME_TONES = map;
    return map;
  }
  function themeById(id) {
    for (var i = 0; i < THEMES.length; i++) if (THEMES[i].id === id) return THEMES[i];
    return THEMES[0];
  }
  /* older saved values still work: dark was the red-on-black look, light the white one */
  function normaliseTheme(v) {
    if (v === 'dark') return 'red';
    if (v === 'light') return 'white';
    return themeById(v).id;
  }
  function currentTheme() {
    return normaliseTheme(document.documentElement.getAttribute('data-theme'));
  }
  function systemTheme() {
    return window.matchMedia && window.matchMedia('(prefers-color-scheme: light)').matches ? 'white' : 'red';
  }
  function applyTheme(theme, remember) {
    var t = themeById(normaliseTheme(theme));
    document.documentElement.setAttribute('data-theme', t.id);
    if (remember !== false) localStorage.setItem('nokveth.theme', t.id);
    var glyph = t.base === 'light' ? ICON.sun : ICON.moon;
    var ico = $('#themeIco'), ico2 = $('#themeIco2'), label2 = $('#themeLabel2');
    if (ico) ico.innerHTML = glyph;
    if (ico2) ico2.innerHTML = glyph;
    if (label2) label2.textContent = window.NokvethI18n.t(t.name);
  }
  function initTheme() {
    var saved = localStorage.getItem('nokveth.theme');
    var t = themeById(normaliseTheme(saved || systemTheme()));
    /* a plan that no longer covers a theme falls back to the house colour */
    if (!t.free && !planAllows('themes', 'pro')) t = THEMES[0];
    applyTheme(t.id, false);
  }
  function pickTheme(id) {
    var t = themeById(id);
    if (!t.free && !planAllows('themes', 'pro')) {
      toast(T('الثيمات التانية مع Pro.', 'The other themes come with Pro.'));
      openUpgrade('pro');
      return false;
    }
    applyTheme(t.id);
    return true;
  }
  function openThemePicker() {
    var root = $('#modalRoot');
    if (!root) return;
    var mine = currentTheme();
    var pro = planAllows('themes', 'pro');
    /* the cards are ordered by what the colours are, not by the order the
       themes were written in: every night theme first, then every day theme */
    var tones = themeTones();
    var order = THEMES.slice().sort(function (a, b) {
      return (tones[a.id] === 'day' ? 1 : 0) - (tones[b.id] === 'day' ? 1 : 0);
    });
    root.innerHTML =
      '<div class="modal-scrim" id="thScrim"><div class="modal theme-modal">' +
      '<div class="modal-head"><h3>Site theme</h3>' +
      '<button class="icon-btn" id="thClose" aria-label="' + T('إغلاق', 'Close') + '">\u2715</button></div>' +
      '<div class="modal-body"><div class="theme-grid">' +
      order.map(function (t) {
        var locked = !t.free && !pro;
        var day = tones[t.id] === 'day';
        return '<button type="button" class="theme-card' + (t.id === mine ? ' on' : '') + '" data-theme-id="' + t.id + '"' +
          ' aria-pressed="' + (t.id === mine) + '">' +
          '<span class="theme-swatch sw-' + t.id + '" aria-hidden="true"></span>' +
          '<span class="theme-name">' + esc(t.ar ? T(t.ar, t.name) : window.NokvethI18n.t(t.name)) + '</span>' +
          '<span class="theme-tag tone ' + (day ? 'day' : 'night') + '">' + (day ? T('نهاري', 'Day') : T('ليلي', 'Night')) + '</span>' +
          '</button>';
      }).join('') +
      '</div><p class="hint">' + T('الأحمر متاح في كل الباقات. الباقي في Pro.', 'Red comes with every plan. The rest are part of Pro.') + '</p></div></div></div>';
    var close = function () { root.innerHTML = ''; };
    var c = $('#thClose'); if (c) c.addEventListener('click', close);
    var scrim = $('#thScrim');
    if (scrim) scrim.addEventListener('click', function (ev) { if (ev.target.id === 'thScrim') close(); });
    Array.prototype.forEach.call(root.querySelectorAll('.theme-card'), function (btn) {
      btn.addEventListener('click', function () {
        if (pickTheme(btn.getAttribute('data-theme-id'))) close();
      });
    });
  }
  function toggleTheme() { openThemePicker(); }

  /* ------------------------------------------------------------------ notify */

  function beep() {
    try {
      var Ctx = window.AudioContext || window.webkitAudioContext;
      if (!Ctx) return;
      var ctx = new Ctx();
      var osc = ctx.createOscillator();
      var gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.value = 880;
      gain.gain.setValueAtTime(0.0001, ctx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.13, ctx.currentTime + 0.012);
      gain.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + 0.26);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start();
      osc.stop(ctx.currentTime + 0.28);
      setTimeout(function () { ctx.close(); }, 700);
    } catch (e) {}
  }

  function bumpTitle() {
    state.titleUnread += 1;
    document.title = '(' + state.titleUnread + ') Nokveth Chat';
  }
  function clearTitle() {
    state.titleUnread = 0;
    document.title = 'Nokveth Chat';
  }

  /* ------------------------------------------------------------------ toasts */

  /* a show/hide eye inside every password field */
  function attachEyes(root) {
    $$('input[type="password"]', root || document).forEach(function (input) {
      if (input.getAttribute('data-eye')) return;
      input.setAttribute('data-eye', '1');
      var wrap = document.createElement('span');
      wrap.className = 'pass-wrap';
      input.parentNode.insertBefore(wrap, input);
      wrap.appendChild(input);
      var btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'pass-eye';
      btn.tabIndex = -1;
      btn.setAttribute('aria-label', T('ورّي الباسورد', 'Show password'));
      btn.setAttribute('aria-pressed', 'false');
      btn.innerHTML = ICON.eye;
      wrap.appendChild(btn);
      btn.addEventListener('click', function (ev) {
        ev.preventDefault();
        ev.stopPropagation();
        var show = input.type === 'password';
        input.type = show ? 'text' : 'password';
        btn.innerHTML = show ? ICON.eyeOff : ICON.eye;
        btn.setAttribute('aria-label', show ? T('خبّي الباسورد', 'Hide password') : T('ورّي الباسورد', 'Show password'));
        btn.setAttribute('aria-pressed', show ? 'true' : 'false');
        input.focus();
        try { input.setSelectionRange(input.value.length, input.value.length); } catch (e) {}
      });
    });
  }

  /* One short line over a button the first time it is pressed, so the icon
     says what it does before anything opens. Once per session per button. */
  var HINTS = {};
  function hintOnce(key, text, el) {
    if (HINTS[key]) return;
    HINTS[key] = true;
    var target = el && el.getBoundingClientRect ? el : null;
    var tip = document.createElement('div');
    tip.className = 'hint-tip';
    tip.textContent = text;
    document.body.appendChild(tip);
    var rect = target ? target.getBoundingClientRect() : null;
    /* a control that left the bar for the long-press menu has no box of its own:
       the hint points at the Send button that opened the menu, not at the corner
       of the screen */
    if (rect && !rect.width && !rect.height) {
      var host = el.closest ? el.closest('form.composer') : null;
      var anchor = host ? host.querySelector('.send-btn') : null;
      if (anchor) rect = anchor.getBoundingClientRect();
    }
    if (!rect) rect = { top: 120, left: 24, width: 0, bottom: 140 };
    var top = rect.top - tip.offsetHeight - 8;
    if (top < 8) top = rect.bottom + 8;
    tip.style.top = top + 'px';
    tip.style.left = Math.max(10, Math.min(rect.left, window.innerWidth - tip.offsetWidth - 10)) + 'px';
    setTimeout(function () {
      tip.classList.add('out');
      setTimeout(function () { tip.remove(); }, 260);
    }, 2600);
  }

  /* a message leaves by folding up over 220ms, so the room closes the gap
     smoothly instead of jumping. Reduced motion skips straight to the work. */
  function collapseThen(el, work) {
    var reduced = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (!el || reduced) return work();
    var height = el.getBoundingClientRect().height;
    el.style.height = height + 'px';
    el.style.overflow = 'hidden';
    requestAnimationFrame(function () {
      el.classList.add('msg-out');
      el.style.height = '0px';
      el.style.marginTop = '0px';
      el.style.marginBottom = '0px';
      el.style.paddingTop = '0px';
      el.style.paddingBottom = '0px';
    });
    setTimeout(work, 220);
  }

  /* the collapse is a promise the backend has to keep: a delete that comes
     back failed brings the row back instead of leaving a gap that lies */
  function restoreRow(el) {
    if (!el) return;
    el.classList.remove('msg-out');
    ['height', 'overflow', 'marginTop', 'marginBottom', 'paddingTop', 'paddingBottom']
      .forEach(function (k) { el.style[k] = ''; });
  }

  function deleteFailed(row, err) {
    restoreRow(row);
    /* a code we know gets its own sentence; anything else gets the one that
       says what happened, never the developer text the backend returned */
    var said = friendlyError(err);
    var raw = String((err && err.message) || '');
    toast(esc(!said || said === raw ? window.NokvethI18n.t('msg.deleteFailed') : said));
  }

  /* one place that puts words on the clipboard and says so */
  function copyText(text) {
    if (!text) return toast(window.NokvethI18n.t(T('مفيش حاجة تنسخها هنا.', 'Nothing to copy here.')));
    var done = function () {
      if (window.NokvethSound) window.NokvethSound.copy();
      toast(T('اتنسخ', 'Copied'));
    };
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(done).catch(fallback);
    } else fallback();
    function fallback() {
      var ta = document.createElement('textarea');
      ta.value = text;
      ta.setAttribute('readonly', '');
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      try { document.execCommand('copy'); done(); } catch (e) { toast(T('مش قادر أنسخ.', 'Could not copy.')); }
      document.body.removeChild(ta);
    }
  }

  function toast(html, actionLabel, action) {
    if (window.NokvethSound && /could not|failed|مش قادر|تعذر/i.test(String(html))) window.NokvethSound.error();
    var host = $('#toasts');
    if (!host) return null;
    /* the same sentence is one toast, not a column: a second identical message
       brings the one already on screen back to the bottom and gives it a fresh
       life instead of stacking another copy under it */
    var same = Array.prototype.slice.call(host.children).filter(function (n) {
      return n.getAttribute('data-msg') === String(html);
    })[0];
    if (same) {
      if (same._life) clearTimeout(same._life);
      host.appendChild(same);
      same._life = setTimeout(function () { same.remove(); }, 5000);
      return same;
    }
    var el = document.createElement('div');
    el.className = 'toast';
    el.setAttribute('data-msg', String(html));
    el.innerHTML = '<span>' + html + '</span>';
    if (actionLabel && action) {
      var btn = document.createElement('button');
      btn.textContent = actionLabel;
      btn.addEventListener('click', function () { action(); el.remove(); });
      el.appendChild(btn);
    }
    host.appendChild(el);
    /* a toast is a moment, not a fixture: three at once is the most anyone
       reads, and each one leaves on its own */
    var live = Array.prototype.slice.call(host.children);
    while (live.length > 3) { var gone = live.shift(); if (gone._life) clearTimeout(gone._life); gone.remove(); }
    el._life = setTimeout(function () { el.remove(); }, 5000);
    return el;
  }

  /* Every error that reaches a person passes through here. Firebase's own
     sentences ("Missing or insufficient permissions.", "Quota exceeded.") are
     written for developers and mean nothing to a member; they are replaced
     with something that says what to do next. Our own messages are already
     sentences the dictionary translates, so they are returned unchanged. */
  function friendlyError(err) {
    var code = String((err && (err.code || err.name)) || '');
    var msg = String((err && err.message) || '');
    var both = code + ' ' + msg;
    /* a shutter refused it: the person is told the owner's words and his
       reason, not the developer's sentence */
    if (/permission-denied|insufficient permissions/i.test(both)) return nkShutWords() || T('مش مسموح لك تعمل كده.', 'You do not have permission to do that.');
    if (/unauthenticated|user-not-found|requires-recent-login/i.test(both)) return T('الجلسة خلصت. سجّل دخول تاني.', 'Your session ended. Sign in again.');
    if (/network-request-failed|unavailable|offline|network/i.test(both)) return T('النت قطع. جرّب تاني.', 'The connection dropped. Try again.');
    if (/resource-exhausted|too-many-requests|quota/i.test(both)) return T('محاولات كتير دلوقتي. استنى شوية وجرّب تاني.', 'Too many tries right now. Wait a moment.');
    if (/wrong-password|invalid-credential|invalid-login/i.test(both)) return T('الباسورد مش صح.', 'That password is not right.');
    if (/email-already-in-use/i.test(both)) return T('الاسم ده محجوز. جرّب اسم تاني.', 'That name is already taken.');
    if (/weak-password/i.test(both)) return T('الباسورد قصير شوية.', 'That password is too short.');
    /* a refused message says what the card says, not "could not send" */
    if (/forbidden-text/i.test(both)) return refusalLine();
    /* the upload signature comes from the Worker, and its codes are ours:
       "sign_read_failed" is the Worker failing to read the member's own account
       document, and a person reading that learns nothing. Say what happened and
       what he can do about it. */
    if (/sign_/.test(both)) {
      if (/too_many/.test(both)) {
        return T('وصلت حد الرفع المسموح في الوقت ده. جرب بعد شوية.',
          'You have reached the upload limit just now. Try again shortly.');
      }
      if (/sign_missing/.test(both)) {
        return T('الرفع مش متظبط على السيرفر دلوقتي. قول للـowner.',
          'Uploads are not set up on the server just now. Tell the owner.');
      }
      return T('مش قادر أجهّز الرفع دلوقتي. جرب تاني بعد شوية، ولو المشكلة فضلت قول للـowner.',
        'Could not prepare the upload just now. Try again shortly, and tell the owner if it keeps happening.');
    }
    /* Cloudinary and Storage answer with codes of their own: an upload that
       failed is one sentence, never "storage/unauthorized" on the screen */
    if (/storage\/|upload|payload|too large|content-type|cloudinary|invalid image|file size/i.test(both)) {
      return T('الملف ده مش عارف يترفع. جرّب تاني.', 'That file could not be uploaded. Try again.');
    }
    /* a limit the backend states in its own words: "Keep it under 400
       characters." and its siblings at 600 and 1000. Never English on an
       Arabic screen, and the number itself is not the person's problem. */
    if (/keep it under \d+ characters/i.test(both)) {
      return T('النص أطول من المسموح. قصّره وجرّب تاني.', 'That text is longer than allowed. Shorten it and try again.');
    }
    return msg;
  }
  window.friendlyError = friendlyError;

  /* ------------------------------------------------------------------ boot */

  function pickBackend() {
    var fb = cfg.firebase || {};
    var configured = fb.apiKey && fb.projectId && String(fb.apiKey).indexOf('<') !== 0;
    if (!configured || !window.FirebaseBackend) return null;
    return new window.FirebaseBackend(cfg);
  }

  function showSetupNeeded() {
    var heroSetup = $('#heroScreen');
    if (heroSetup) heroSetup.hidden = true;
    $('#authScreen').hidden = false;
    $('#app').hidden = true;
    $('#ownerSetup').hidden = true;
    $('#authForms').hidden = true;
    $('#setupNeeded').hidden = false;
  }

  /* A sign-out leaves the Firestore cache on the device. The SDK can only
     clear it before a client exists or after one is terminated, so the clear
     the sign-out path asked for always answered "Persistence can only be
     cleared before a Firestore instance is initialized or after it is
     terminated" and was swallowed - which means a shared phone kept the last
     person's room, threads and member list in IndexedDB. The wipe therefore
     happens here, at the one moment it is allowed: the next start, before the
     store is opened, and only when a sign-out asked for it. */
  function wipeStaleCache() {
    var dirty = false;
    try { dirty = localStorage.getItem('nokveth.cacheDirty') === '1'; } catch (e) {}
    if (!dirty || !window.indexedDB || !indexedDB.databases) return Promise.resolve();
    /* a delete that is blocked by another tab must never hold the start-up
       still: the wipe gets a moment and then the app boots regardless */
    var wipe = indexedDB.databases().then(function (list) {
      var jobs = (list || []).filter(function (d) {
        return d && /^firestore\//.test(d.name || '');
      }).map(function (d) {
        return new Promise(function (res) {
          try {
            var req = indexedDB.deleteDatabase(d.name);
            req.onsuccess = req.onerror = req.onblocked = function () { res(null); };
          } catch (e) { res(null); }
        });
      });
      return Promise.all(jobs);
    }).then(function () {
      try { localStorage.removeItem('nokveth.cacheDirty'); } catch (e) {}
    }).catch(function () {});
    return Promise.race([wipe, new Promise(function (res) { setTimeout(res, 1500); })]);
  }

  function boot() {
    /* the opening comes down the moment the app is ready to show something,
       not when the last script on the page has run */
    if (window.NokvethSplash) { try { window.NokvethSplash.finish(); } catch (e) {} }
    initTheme();
    /* the interface language: the account's own choice, kept on the device too
       so the first paint is already in the right direction */
    try {
      var savedLang = localStorage.getItem('nokveth.lang') || 'ar';
      window.NokvethI18n.setLang(savedLang);
      window.NokvethI18n.paint();
    } catch (e) {}
    /* the dictionary pass already follows the page through its observer; a
       full repaint on every click was pure work on a busy screen */

    var params = new URLSearchParams(location.search);
    if (params.get('theme') === 'light' || params.get('theme') === 'dark') {
      applyTheme(params.get('theme'));
    }

    state.backend = pickBackend();
    if (!state.backend) {
      heroDone = true; heroSessionReady = true;
      showSetupNeeded();
      wireStaticHandlers();
      return;
    }
    /* the opening is for a device that has opened this before: it covers the
       session check so a signed-in person never sees the sign-in form flash.
       On a first visit there is nothing to cover and the sign-in panel is
       already in the markup, so it is left to paint at once. */
    var seen = false;
    try { seen = localStorage.getItem('nokveth.seen') === '1'; } catch (e) {}
    if (seen) showHero();
    else {
      /* a first visit has no opening to cover the check, so the sign-in panel
         is already on screen from the markup and needs no help to paint. What
         it cannot do is decide which panel it is before the SDK is there:
         that read used to run here, before init(), threw on an undefined _fs,
         and took the whole boot with it - a sign-in form whose every press
         was swallowed. The decision waits for the SDK below, like everything
         else that needs it. */
      heroDone = true;
      heroSessionReady = true;
    }
    wipeStaleCache().then(function () {
      return backendReady();
    }).then(function () {
      return state.backend.restore();
    }).then(function (session) {
      heroSession = session || null;
      heroSessionReady = true;
      return heroRoute();
    }).catch(function (err) {
      showAuthError(err && friendlyError(err) ? friendlyError(err) : 'Could not start Nokveth Chat.');
      showAuth();
    });

    wireStaticHandlers();
    /* the forms answer for themselves from here: the early guard in splash.js
       stops refusing their submits */
    window.__nokvethWired = true;
  }

  function showAuthError(message) {
    var el = $('#authMsg');
    if (el) el.textContent = message;
  }

  /* ------------------------------------------------------------------ auth */

  /* The opening screen: three seconds, no button, and a tap anywhere skips
     the wait. Where it lands depends on whether an account is already saved. */
  var HERO_MS = 800;
  /* how long the opening may cover a session check that has not answered yet
     before the person is given a usable screen instead */
  var HERO_WAIT_MS = 6000;
  var heroTimer = null;
  var heroWait = null;
  var heroStarted = 0;
  var heroDone = false;
  var heroSession = null;
  var heroSessionReady = false;

  function heroRoute() {
    if (!heroDone || !heroSessionReady) return;
    if (heroSession) return enterApp();
    return showAuth();
  }

  function finishHero() {
    if (heroDone) return;
    /* The opening is what covers the session check, so it may not come down
       before that check has answered. Hiding it on the 800ms timer alone left
       the screen completely empty - no opening, no sign-in, no app - for as
       long as Firestore and auth took to reply: 12 seconds measured on the
       live build, on a device that had opened the app before. */
    if (!heroSessionReady) {
      if (Date.now() - heroStarted < HERO_WAIT_MS) {
        if (heroWait) clearTimeout(heroWait);
        heroWait = setTimeout(finishHero, 250);
        return;
      }
      /* Past the cap the person gets a screen they can use rather than a wait
         with nothing on it. The session check keeps running, and enterApp
         takes over the moment it lands. */
      heroDone = true;
      if (heroTimer) { clearTimeout(heroTimer); heroTimer = null; }
      if (heroWait) { clearTimeout(heroWait); heroWait = null; }
      var late = $('#heroScreen');
      if (late) late.hidden = true;
      showAuth();
      return;
    }
    heroDone = true;
    if (heroTimer) { clearTimeout(heroTimer); heroTimer = null; }
    if (heroWait) { clearTimeout(heroWait); heroWait = null; }
    var hero = $('#heroScreen');
    if (!hero || hero.hidden) return heroRoute();
    hero.classList.add('leaving');
    setTimeout(function () {
      hero.hidden = true;
      hero.classList.remove('leaving');
      heroRoute();
    }, 320);
  }

  function showHero() {
    var hero = $('#heroScreen');
    heroStarted = Date.now();
    if (!hero) { heroDone = true; return heroRoute(); }
    hero.hidden = false;
    hero.classList.remove('leaving');
    $('#authScreen').hidden = true;
    $('#app').hidden = true;
    /* a tap, a click or a key skips the three seconds */
    var skip = function () { finishHero(); };
    hero.addEventListener('click', skip);
    hero.addEventListener('touchstart', skip, { passive: true });
    document.addEventListener('keydown', function onKey(ev) {
      if (hero.hidden) { document.removeEventListener('keydown', onKey); return; }
      if (ev.key) skip();
    });
    if (heroTimer) clearTimeout(heroTimer);
    heroTimer = setTimeout(finishHero, HERO_MS);
  }

  /* the SDK is loaded by the backend's own promise; every call that needs it
     waits for that instead of assuming it is already there. The typeof check
     is for the one case where a cached app.js meets an older
     firebase-backend.js: no ready(), nothing to wait for. */
  function backendReady() {
    var b = state.backend;
    if (b && typeof b.ready === 'function') return b.ready();
    return Promise.resolve();
  }

  function showAuth() {
    var hero = $('#heroScreen');
    if (hero) hero.hidden = true;
    $('#authScreen').hidden = false;
    $('#app').hidden = true;
    if (!state.backend) { $('#authForms').hidden = false; return; }
    /* a front door that cannot be read is still a front door: whatever this
       throws or rejects with, the sign-in form stays usable rather than the
       page being left with nothing */
    var ask;
    try { ask = state.backend.hasOwner(); } catch (e) { ask = Promise.reject(e); }
    Promise.resolve(ask).then(function (hasOwner) {
      $('#ownerSetup').hidden = !!hasOwner;
      $('#authForms').hidden = !hasOwner;
      if (!hasOwner) {
        $('#ownerName').value = OWNER;
        setTimeout(function () { $('#ownerPass').focus(); }, 60);
      } else {
        setTimeout(function () { $('#inName').focus(); }, 60);
      }
    }).catch(function () {
      $('#ownerSetup').hidden = true;
      $('#authForms').hidden = false;
      setTimeout(function () { $('#inName').focus(); }, 60);
    });
  }

  function createOwner() {
    var pass = $('#ownerPass').value;
    var pass2 = $('#ownerPass2').value;
    if (pass.length < 6) return showAuthError('Password must be at least 6 characters.');
    if (pass !== pass2) return showAuthError('The two passwords do not match.');
    showAuthError('');
    $('#ownerCreate').disabled = true;
    backendReady().then(function () { return state.backend.createOwner(OWNER, pass); })
      .then(enterApp)
      .catch(function (err) { showAuthError(friendlyError(err)); })
      .then(function () { $('#ownerCreate').disabled = false; });
  }

  function signIn() {
    var name = $('#inName').value.trim();
    var pass = $('#inPass').value;
    if (!name || !pass) return showAuthError(T('اكتب الاسم والباسورد.', 'Enter your name and password.'));
    showAuthError('');
    backendReady().then(function () { return state.backend.signIn(name, pass); })
      .then(enterApp)
      .catch(function (err) { showAuthError(friendlyError(err)); });
  }

  function signUp() {
    var name = $('#upName').value.trim();
    var pass = $('#upPass').value;
    var pass2 = $('#upPass2').value;
    if (pass.length < 6) return showAuthError(T('الباسورد لازم ٦ حروف على الأقل.', 'Password must be at least 6 characters.'));
    /* a typo in the second box must not cost the person the name and the
       password they already typed: only the confirmation is cleared */
    if (pass !== pass2) {
      var p2 = $('#upPass2');
      if (p2) { p2.value = ''; p2.focus(); }
      return showAuthError(T('الباسوردين مش زي بعض. اكتب التأكيد تاني.', 'The two passwords do not match.'));
    }
    showAuthError('');
    backendReady().then(function () { return state.backend.signUp(name, pass); })
      .then(enterApp)
      .catch(function (err) { showAuthError(friendlyError(err)); });
  }

  /* ------------------------------------------------------------------ app */

  /* work that should start the instant a session exists, not on the next tick
     of a timer. A shared game link uses it so the board opens with the
     session instead of a second later. */
  var sessionReadyQueue = [];
  function runSessionReady() {
    var q = sessionReadyQueue;
    sessionReadyQueue = [];
    q.forEach(function (fn) { try { fn(); } catch (e) {} });
  }

  function enterApp() {
    /* the room's own scripts are not on the sign-in screen any more: they are
       fetched here, once, and the room opens when they are in */
    if (window.NokvethLater && !window.NokvethLater.isReady()) {
      window.NokvethLater.load().then(enterApp, enterApp);
      return;
    }
    wireRoomsUI();
    state.sessionStartedAt = state.sessionStartedAt || Date.now();
    /* the owner leaves no live state anywhere, including anything left from
       an older build */
    setTimeout(function () {
      if (state.me && state.me.admin && state.backend.dropOwnLiveState) {
        state.backend.dropOwnLiveState();
      }
    }, 1200);
    state.me = state.backend.session;
    /* a guest has one screen: the thread with the owner */
    var guest = !!(state.me && state.me.guest);
    document.body.classList.toggle('is-guest', guest);
    /* the account's language wins over the device's */
    if (state.me && (state.me.lang === 'ar' || state.me.lang === 'en')) {
      window.NokvethI18n.setLang(state.me.lang);
      try { localStorage.setItem('nokveth.lang', state.me.lang); } catch (e) {}
      window.NokvethI18n.paint();
    }
    /* the admin panel belongs to the account named Nokveth, whatever the
       backend says — the rules enforce the same thing server-side */
    /* the owner is the account the backend resolved by id. The name is only a
       label: reading it here would hand the panel to anybody who typed
       "Nokveth" if the id in the rules ever went stale. */
    state.me.admin = !!(state.backend && state.backend.session && state.backend.session.admin);
    /* this device has opened the room: the next visit gets the opening over
       the session check instead of the sign-in form */
    try { localStorage.setItem('nokveth.seen', '1'); } catch (e) {}
    $('#authScreen').hidden = true;
    var heroEl = $('#heroScreen');
    if (heroEl) heroEl.hidden = true;
    $('#app').hidden = false;
    paintPlanGates();
    runSessionReady();
    startWatch();
    nkShutStart();

    $('#meName').textContent = state.me.name;
    var meChipAvatar = $('#meAvatar');
    if (meChipAvatar) meChipAvatar.outerHTML = avatarTag(state.me.name).replace('<span class="avatar', '<span id="meAvatar" class="avatar');
    $('#meRole').textContent = state.me.admin ? 'Owner · admin' : (guest ? 'Guest' : 'Member');
    try { state.welcomed = localStorage.getItem('nokveth.welcomed.' + state.me.uid) === '1'; } catch (e) { state.welcomed = false; }
    paintPerms();
    paintSystemRow();
    /* the refusal card's words: the owner's own, or the site's until he writes
       one. One read per session, which is enough for a card that only appears
       after a refusal; a change of wording reaches open screens on next load. */
    if (state.backend.getWarning) {
      state.backend.getWarning().then(function (text) { state.warning = text || ''; }).catch(function () {});
    }
    /* one listener for the whole session: whether this browser has been touched
       is what decides if sound may start without a press */
    document.addEventListener('pointerdown', function () { state.touched = true; }, true);
    document.addEventListener('keydown', function () { state.touched = true; }, true);
    /* the owner never sees the delete button at all */
    $('#deleteAccountBtn').hidden = !!state.me.admin;
    /* and he has nobody above him to write to: the door to the owner is not
       drawn on the owner's own screen. It stays for everybody else. */
    var ownerDoor = $('#ownerContactBtn');
    if (ownerDoor) ownerDoor.hidden = isOwnerIdentity();
    /* the owner account is above the plans, and a guest has no plan of his own */
    var upBtn = $('#upgradeBtn');
    if (upBtn) upBtn.hidden = !!state.me.admin || !!state.me.guest;

    if (guest) {
      /* A guest reads nothing of the public site: no directory, no presence,
         no stickers, no pinned message, no room. The rules refuse those reads
         for a guest, so asking would only fill the console with refusals and
         leave empty boxes on the screen. One thread, and the way out. */
      var ownerUid = state.backend.ownerUid || '';
      var ownerName = state.backend.ownerName || 'Nokveth';
      /* V45 — the door is a normal chat: voice calls, stickers,
         pictures, video, files and voice notes all work inside it, exactly as
         they do for a member in the room. What stays shut is the public site
         itself: no directory, no presence, no room, no other thread. */
      initCalls();
      wireLive();
      setTimeout(function () { openDM(ownerUid, ownerName); }, 60);
      return Promise.resolve();
    }
    /* the second read of the directory on this line was the same list again.
       The colour a member is given reaches every screen through the live
       directory, so there is nothing to re-read for it. */
    refreshAccounts().then(function () { return state.backend.ensureColour(); });
    loadBlocks();
    renderPresence([]);
    initCalls();
    /* V46 — the owner's plans table is read at start-up, not only when the
       upgrade screen opens: the locks on themes, calls, scheduling and the
       rest ask it before they ask a level. One read per session. */
    if (window.NokvethPlans && window.NokvethPlans.init) {
      try { window.NokvethPlans.init({ backend: state.backend }); } catch (e) {}
    }
    /* the shared album owns the list and the sheet; it asks this file for the
       two things only this file can do - make the room hear a song, and stop
       what is playing. Nothing here reaches into the album's own state. */
    if (window.NokvethAlbum && window.NokvethAlbum.init) {
      try {
        window.NokvethAlbum.init({
          backend: function () { return state.backend; },
          me: function () { return state.me; },
          toast: toast,
          /* the public room's album is the site's album: a press on one of its
             songs starts the site's song, which is one strip and one player
             for everybody. A private room's album keeps playing in that room,
             where nobody outside it can hear it. */
          playSong: function (albumId, videoId) {
            if (albumKey() === 'general' && window.NokvethSong && window.NokvethSong.playTrack) {
              window.NokvethSong.playTrack(videoId, true);
              return;
            }
            playAlbumSong(albumId, videoId);
          },
          toggleWatch: toggleWatchPlay,
          nextWatch: nextInQueue,
          /* the strip names the song from the album's own list, and that list
             arrives a moment after the room's document does: the album says so
             instead of leaving the line on the address until something else
             happens to repaint it */
          albumTitles: paintWatchStrip,
          canDeleteAlbum: function (album) {
            if (!album) return false;
            var room = state.room && state.room.open ? state.room.data : null;
            if (room && room.ownerUid && state.me && room.ownerUid === state.me.uid) return true;
            return !!(state.me && (state.me.admin ||
              (state.backend && state.backend.ownerUid && state.me.uid === state.backend.ownerUid)));
          }
        });
      } catch (e) {}
    }
    ['#albumBtn', '#roomAlbumBtn'].forEach(function (sel) {
      var btn = $(sel);
      if (btn) btn.addEventListener('click', openAlbum);
    });
    /* the site's song: one document, one strip, one player. It owns its own
       state and asks this file for nothing but the backend, who is looking,
       and the System chat's screen builders. */
    if (window.NokvethSong && window.NokvethSong.init) {
      try {
        window.NokvethSong.init({
          backend: function () { return state.backend; },
          me: function () { return state.me; },
          toast: toast,
          sys: { screen: sysScreen, card: sysCard, btn: sysBtn, close: sysCloseScreen }
        });
      } catch (e) {}
    }
    wireLive();
    watchRoomCall();
    watchReacts();
    wireLockAndAlerts();

    return loadInitial();
  }

  /* calls live in their own file: all they need is the backend, a way to shout
     at the user, and the block list */
  /* the owner's dashboard: a page of its own, with the bridges it needs */
  /* Removing a leftover name takes it out of every non-owner's member list, and
     the owner's rule is that a delete asks first. Same shape as the message
     delete: the safe answer in the ghost style, the destructive one in red. */
  function askRemoveName(name) {
    return new Promise(function (resolve) {
      var root = $('#modalRoot');
      var settled = false;
      function done(v) { if (settled) return; settled = true; root.innerHTML = ''; resolve(v); }
      root.innerHTML = '<div class="modal-scrim" id="rnScrim"><div class="modal confirm-del">' +
        '<div class="modal-head"><h3>' + T('تشيل «' + esc(name) + '» من قايمة الأعضاء؟', 'Remove “' + esc(name) + '” from the member list?') + '</h3></div>' +
        '<div class="modal-body"><p class="hint">' +
        T('الاسم ده هيختفي من قايمة الأعضاء عند كل الناس اللي مش المالك. حسابه مش موجود أصلاً، فاللي بيختفي هو الاسم بس.',
          'That name leaves the member list for everyone who is not the owner. Its account is already gone, so only the name goes.') +
        '</p></div>' +
        '<div class="modal-foot"><button type="button" class="btn ghost" id="rnNo">' + T('سيبها', 'Keep it') + '</button>' +
        '<button type="button" class="btn danger" id="rnYes">' + T('شيلها', 'Remove') + '</button></div>' +
        '</div></div>';
      $('#rnNo').addEventListener('click', function () { done(false); });
      $('#rnYes').addEventListener('click', function () { done(true); });
      $('#rnScrim').addEventListener('click', function (ev) { if (ev.target.id === 'rnScrim') done(false); });
      document.addEventListener('keydown', function onEsc(ev) {
        if (ev.key === 'Escape') { document.removeEventListener('keydown', onEsc); done(false); }
      });
      var no = $('#rnNo');
      if (no) no.focus();
    });
  }

  /* the owner always may call; everybody else only when the owner allowed it */
  /* one place that answers "may this account do that" */
  var PERM_DEFAULTS = {
    chat: true, voiceNotes: true, stickers: true, images: true, videos: true,
    reply: true, reactions: true, calls: false, 'private': false, whisper: false,
    /* every account can write to the owner from the first minute */
    burn: false, contactOwner: true, pro: false
  };

  /* the owner is the owner by identity: config.room.ownerUid is the one thing
     that cannot lag behind, so a stale session flag never locks the owner out
     of their own site */
  function isOwnerIdentity() {
    var ownerUid = (state.backend && state.backend.ownerUid) || (cfg.room && cfg.room.ownerUid) || '';
    return !!(state.me && ownerUid && state.me.uid === ownerUid);
  }

  /* V58 - the order is the owner's own switch for this account, then the plans
     table as it stands right now, then whatever is left on the account. The
     table is read live, so a feature he moves reaches every member the moment
     he saves, without anybody signing in again. */
  function planAnswer(name) {
    if (!window.NokvethPlans || !window.NokvethPlans.allows) return null;
    try { return window.NokvethPlans.allows(name, myTier()); } catch (e) { return null; }
  }

  function can(name) {
    if (!state.me) return false;
    if (state.me.admin || isOwnerIdentity()) return true;
    var p = state.me.perms || {};
    var o = state.me.permOverrides || {};
    if (o[name] === true && typeof p[name] === 'boolean') return p[name];
    var plan = planAnswer(name);
    if (plan != null) return plan;
    return typeof p[name] === 'boolean' ? p[name] : !!PERM_DEFAULTS[name];
  }

  function permRefused(what) {
    /* one sentence per thing, so the dictionary can translate the whole line
       instead of leaving an English sentence with an Arabic word in it */
    var lines = {
      'Chat': 'Chat is not available for your account.',
      'Pictures': 'Pictures are not available for your account.',
      'Video': 'Video is not available for your account.',
      'Files': 'Files are not available for your account.',
      'Voice notes': 'Voice notes are not available for your account.',
      'Stickers': 'Stickers are not available for your account.',
      'Replies': 'Replies are not available for your account.',
      'Reactions': 'Reactions are not available for your account.',
      'Whispers': 'Whispers are not available for your account.',
      'Burning messages': 'Burning messages are not available for your account.',
      'Contacting the owner': 'Writing to the owner is not available for your account.'
    };
    toast(lines[what] || (what + ' is not available for your account.'));
  }

  /* ---- plans ------------------------------------------------------------
     Free, Pro and Pro Max. The switches say what a person may do; the plan
     says what the switches were set from, and it is what the interface uses
     to show a lock instead of hiding a thing. */
  function myTier() {
    if (!state.me) return 'free';
    /* the owner is Pro Max by identity, not by a flag: session.admin comes from
       config.room.ownerUid and a slow or stale document must never make the
       owner look free to their own panel */
    if (state.me.admin || isOwnerIdentity()) return 'max';
    return state.me.tier === 'pro' || state.me.tier === 'max' ? state.me.tier : 'free';
  }

  function tierAtLeast(t) {
    var order = { free: 0, pro: 1, max: 2 };
    return order[myTier()] >= order[t];
  }

  /* V46 — the owner's plans table decides. When it speaks about a feature,
     its column for this account's plan is the answer; when it does not, the
     rule below (the tier it needed before) stays exactly as it was. */
  /* the plan of the account, for anything outside this file that has to ask */
  window.NokvethTier = function () { return myTier(); };
  /* the emoji picker's own file paints the make-one tile and needs the same
     lock badge the rest of the app uses */
  window.NOKVETH_MARK_PLAN_LOCK = markPlanLock;

  function planAllows(key, fallbackTier) {
    /* the owner is never limited by the table: a feature he has put in no plan
       still works for him, exactly as it did before the table existed */
    if (state.me && (state.me.admin || isOwnerIdentity())) return true;
    /* V58 — only a switch he set by hand on this account beats the plan, and it
       has to be marked as his: everything else on the account is a leftover
       copy of some older table and must never win over the one in force now.
       The same order is written into the server rules, so both sides answer
       the same thing for the same person. */
    var mine = state.me && state.me.perms;
    var marked = state.me && state.me.permOverrides;
    if (marked && marked[key] === true && mine && typeof mine[key] === 'boolean') return mine[key];
    var answer = planAnswer(key);
    if (answer != null) return answer;
    if (mine && typeof mine[key] === 'boolean') return mine[key];
    return tierAtLeast(fallbackTier);
  }

  /* Making a sticker or an emoji is the cutout row of the plans table, the same
     gate the two makers already check before they open. The picker asks this
     before it draws its "+": a person who cannot make one sees no button at
     all, instead of a button that refuses. */
  window.NOKVETH_CAN_CREATE = function () { return planAllows('cutout', 'free'); };
  /* the picture-to-characters dialog lives in its own file and has to ask the
     same table this file asks, or it would be the one door the plans cannot
     close */
  window.NOKVETH_PLAN_ALLOWS = planAllows;
  window.NOKVETH_TOAST = function (line) { toast(esc(line)); };

  /* the picker's own rows are built in its file, which has no dictionary of
     its own: the one row he named goes through the same T() as the rest of the
     site, so an English page says Innovations and not the Arabic word */
  window.NOKVETH_INNOV = function () { return T('الابتكارات', 'Innovations'); };

  /* a locked thing opens the plans, so the way forward is one tap away */
  function lockToast(t) {
    toast(t === 'max' ? T('دي في خطة Pro Max.', 'This one is in the Pro Max plan.') : T('دي في خطة Pro.', 'This one is in the Pro plan.'));
    openUpgrade(t);
  }

  /* the lowest plan that carries a feature, for the badge on a control and for
     the plan the plans screen should open on. A key the table does not speak
     about falls back to the tier the caller names. */
  function planNeed(key, fallbackTier) {
    var c = window.NOKVETH_PLANS_CFG;
    var row = c && c.flags && c.flags[key];
    if (!row) return fallbackTier || null;
    if (row.free) return null;
    if (row.pro) return 'pro';
    return 'max';
  }

  /* a lock that follows the table rather than a hard-coded tier: a feature in
     Free carries no badge, one he moved to Pro says Pro. The badge also
     repaints itself when the table arrives or changes, so a caller only has to
     call this once, where the control is painted. */
  var planLockNodes = [];
  function markPlanLock(el, key, fallbackTier) {
    if (!el) return;
    var open = planAllows(key, fallbackTier);
    el.classList.toggle('locked', !open);
    if (open) el.removeAttribute('data-lock');
    else el.setAttribute('data-lock', planNeed(key, fallbackTier) === 'max' ? 'Max' : 'Pro');
    if (!el._planLock) {
      el._planLock = { key: key, fallback: fallbackTier };
      planLockNodes.push(el);
    }
    if (!markPlanLock.wired && window.NokvethPlans && window.NokvethPlans.onCfg) {
      markPlanLock.wired = true;
      window.NokvethPlans.onCfg(function () {
        planLockNodes.forEach(function (node) {
          if (!node.isConnected || !node._planLock) return;
          markPlanLock(node, node._planLock.key, node._planLock.fallback);
        });
      });
    }
  }

  /* ---- the plans screen -------------------------------------------------
     Three cards, the price in Egyptian pounds, and a button that opens a
     private chat with the owner with the request already written. Nothing is
     paid on the site: the owner flips the plan himself. */
  var PLANS = [
    { id: 'free', name: 'Free', price: '0', per: 'forever',
      tagline: 'The basics you need to talk.',
      features: [
        'The public room, open to everyone',
        'Private chats between any two people',
        'Sending pictures and videos',
        'Sending files',
        'Stickers',
        'Voice notes',
        'Replying to messages',
        'Reactions',
        'Mentions',
        'Notifications',
        'Arabic and English',
        'LTR and RTL writing',
        'Blocking the sender',
        'App lock with a PIN or a fingerprint'
      ] },
    { id: 'pro', name: 'Pro', price: '100', per: 'a year',
      tagline: 'Everything in Free, plus:',
      lead: 'Everything in Free, plus:',
      features: [
        'Creating and managing private rooms',
        'Managing the members of a room',
        'Whispers',
        'Burning messages',
        'Scheduling messages',
        'Formatting a message',
        'A backup of your data',
        'A quick command palette (Ctrl+K)',
        'Themes and colours for the site',
        'A picture for your profile',
        'A colour for your profile'
      ] },
    { id: 'max', name: 'Pro Max', price: '200', per: 'a year', best: true,
      tagline: 'Everything in Pro, plus:',
      lead: 'Everything in Pro, plus:',
      features: [
        'Voice calls'
      ] }
  ];

  /* the games the owner has put in a plan. Read from config/games, so the
     cards never hard-code a list that drifts away from the switch panel. */
  function gameFeatures(which) {
    var ng = window.NokvethGames;
    if (!ng) return [];
    var cfg = ng.config ? ng.config() : null;
    var list = (cfg && cfg.items) || [];
    return ng.games.filter(function (g) {
      var it = list.filter(function (i) { return i.id === g.id; })[0];
      var tier = it ? it.tier : g.tier;
      var on = it ? it.enabled !== false : true;
      return on && tier === which;
    }).map(function (g) { return g.name; });
  }

  /* the card's list is the owner's table, not the array below it. A row with a
     mark on this plan and none on the plan under it belongs to this card; a row
     that is words only (no enforced key) is listed the same way, because it is
     still what the plan says. The array is the fallback for a page whose table
     has not arrived. */
  /* is the owner's table in hand? ready() means settings/plans has been read
     (it may be an empty table, and then the list in the code is the truth). */
  function plansTable() {
    return !!(window.NokvethPlans && window.NokvethPlans.ready && window.NokvethPlans.ready() &&
      window.NOKVETH_PLANS_CFG);
  }

  /* plans-owner.js publishes the table only when somebody calls init, and on a
     cold page that script may not have run when the screen is opened. Wait for
     it, publish the table once, and let the open screen redraw when it lands.
     After about six seconds of nothing, stop waiting and let the list in the
     code stand, so a broken script never leaves the screen spinning. */
  function startPlansCfg() {
    if (state.plansCfgWatching) return;
    state.plansCfgWatching = true;
    var tries = 0;
    (function wait() {
      if (plansTable()) return;
      if (window.NokvethPlans) {
        /* init once: each call re-reads settings/plans, and this loop runs
           every 50ms until the table is in hand */
        if (!state.plansInitDone) {
          state.plansInitDone = true;
          window.NokvethPlans.init({ backend: state.backend });
        }
        if (!state.ownerPlansHook) {
          state.ownerPlansHook = true;
          window.NokvethPlans.onCfg(function () {
            if ($('#upScrim')) openUpgrade();
          });
        }
      }
      if (++tries > 120) { state.plansCfgDead = true; if ($('#upScrim')) openUpgrade(); return; }
      setTimeout(wait, 50);
    })();
  }

  function configFeatures(tier, ar) {
    var c = window.NOKVETH_PLANS_CFG;
    /* the owner's "show this table on the upgrade screen" switch still rules:
       off means he wants the list in the code, and he gets it */
    if (!c || !c.showOnUpgrade || !Array.isArray(c.rows) || !c.rows.length) return null;
    var below = tier === 'pro' ? 'free' : tier === 'max' ? 'pro' : null;
    var out = [];
    /* a row the site has retired is not drawn here either: the board drops it
       and the card has to agree with the board, not with an older save */
    var retired = window.NOKVETH_PLANS_IS_RETIRED;
    c.rows.forEach(function (r) {
      if (!r || !r[tier]) return;
      if (typeof retired === 'function' && retired(r)) return;
      if (below && r[below]) return;
      /* the card is a promise the code has to keep: when the person reading it
         is on Free and the app refuses them this key, the row does not go on the
         Free card, whatever the table says. The refusal comes from their own
         account record, the same one every lock in the app checks. */
      if (tier === 'free' && r.k && myTier() === 'free' && state.me &&
          state.me.perms && state.me.perms[r.k] === false) return;
      var label = ar ? (r.ar || r.en) : (r.en || r.ar);
      if (label) out.push(label);
    });
    return out.length ? out : null;
  }

  /* the browser's own confirm() is not a confirmation on a phone: in a web app
     opened from the home screen it can answer itself, and the message goes with
     no question at all. This is the app's own question: Arabic, one line, the
     safe answer first, and the destructive one in the danger colour. */
  function askDelete() {
    return new Promise(function (resolve) {
      var root = $('#modalRoot');
      var settled = false;
      function done(v) { if (settled) return; settled = true; root.innerHTML = ''; resolve(v); }
      root.innerHTML = '<div class="modal-scrim" id="delScrim"><div class="modal confirm-del">' +
        '<div class="modal-head"><h3>' + T('تمسح الرسالة؟', 'Delete this message?') + '</h3></div>' +
        '<div class="modal-body"><p class="hint">' +
        T('هتتمسح عند الكل ومش هينفع ترجعها.', 'It goes away for everyone and cannot be brought back.') +
        '</p></div>' +
        '<div class="modal-foot"><button type="button" class="btn ghost" id="delNo">' + T('سيبها', 'Keep it') + '</button>' +
        '<button type="button" class="btn danger" id="delYes">' + T('امسح', 'Delete') + '</button></div>' +
        '</div></div>';
      $('#delNo').addEventListener('click', function () { done(false); });
      $('#delYes').addEventListener('click', function () { done(true); });
      $('#delScrim').addEventListener('click', function (ev) { if (ev.target.id === 'delScrim') done(false); });
      document.addEventListener('keydown', function onEsc(ev) {
        if (ev.key === 'Escape') { document.removeEventListener('keydown', onEsc); done(false); }
      });
      var no = $('#delNo');
      if (no) no.focus();
    });
  }

  /* A control that dies silently is the worst thing this page can show: the
     person presses it, nothing happens, and they press again. The screen itself
     is drawn by upgradeScreen(); anything it throws is said out loud instead of
     leaving an empty page and a dead button. */
  function openUpgrade(focusTier) {
    try {
      upgradeScreen(focusTier);
    } catch (err) {
      try { if (window.console && console.error) console.error(err); } catch (e) {}
      toast(T('مش قادر أفتح الخطط دلوقتي. جرّب تاني.', 'Could not open the plans just now. Try again.'));
    }
  }

  function upgradeScreen(focusTier) {
    /* the games module is another file with its own lifetime, and it reads its
       own config: a watch that throws in there used to take this whole handler
       with it, so the button did nothing and said nothing. It cannot now. */
    if (window.NokvethGames && typeof window.NokvethGames.startConfigWatch === 'function') {
      try {
        window.NokvethGames.startConfigWatch();
        if (!state.plansCfgHook) {
          state.plansCfgHook = true;
          (window.NokvethGames.onConfig || (window.NokvethGames.onConfig = [])).push(function () {
            if ($('#upScrim')) openUpgrade(focusTier);
          });
        }
      } catch (err) {
        try { if (window.console && console.error) console.error(err); } catch (e) {}
      }
    }
    /* the owner's plans table, when he has turned it on, is what this screen
       shows: the words and the prices come from settings/plans, and the list
       stays the one below when he has not. It is still only what the plans
       say: the locks are in the code of each feature. */
    startPlansCfg();
    var root = $('#modalRoot');
    if (!plansTable() && !state.plansCfgDead) {
      var arWait = (window.NokvethI18n ? window.NokvethI18n.lang() : 'ar') === 'ar';
      root.innerHTML =
        '<div class="modal-scrim" id="upScrim"><div class="modal plans-modal v2">' +
        '<div class="modal-head"><h3>' + (arWait ? 'رقّي خطتك' : 'Upgrade your plan') + '</h3>' +
        '<button class="icon-btn" id="upClose" aria-label="' + T('إغلاق', 'Close') + '">\u2715</button></div>' +
        '<div class="modal-body"><p class="plans-lead plans-wait">' +
        (arWait ? 'بيحمّل الخطط…' : 'Loading the plans…') + '</p></div></div></div>';
      $('#upClose').addEventListener('click', closeModal);
      $('#upScrim').addEventListener('click', function (ev) { if (ev.target.id === 'upScrim') closeModal(); });
      return;
    }
    var mine = myTier();
    var ar = (window.NokvethI18n ? window.NokvethI18n.lang() : 'ar') === 'ar';
    function L(en, arabic) { return ar ? arabic : en; }
    /* the tagline under a plan name is an English literal in PLANS; the
       dictionary knows it, so an Arabic page says it in Arabic */
    function taglineOf(text) { var LIT = window.NOKVETH_LITERALS || {}; return ar && LIT[text] ? LIT[text] : text; }
    /* a plan he took off this screen is not drawn on it; the locks it carries
       are in flags and rows, so hiding the card locks nothing */
    var cards = PLANS.filter(function (p) {
      var ownHidden = (window.NokvethPlans && window.NokvethPlans.planFor)
        ? window.NokvethPlans.planFor(p.id) : null;
      return !(ownHidden && ownHidden.hidden);
    }).map(function (p) {
      var current = p.id === mine;
      var own = (window.NokvethPlans && window.NokvethPlans.planFor) ? window.NokvethPlans.planFor(p.id) : null;
      var fromCfg = configFeatures(p.id, ar);
      var feats = fromCfg
        ? fromCfg.slice()
        : (own && own.features && own.features.length)
          ? own.features.slice()
          : p.features.concat(p.id === 'free' ? gameFeatures('free') : p.id === 'pro' ? gameFeatures('pro') : []);
      var price = (own && own.price != null && own.price !== '') ? own.price : p.price;
      var per = (own && own.per) ? own.per : p.per;
      /* "forever" and "a year" were English words on an Arabic card; a unit the
         owner types himself is left exactly as he typed it */
      var PER = { forever: ['للأبد', 'forever'], 'a year': ['في السنة', 'a year'],
        'a month': ['في الشهر', 'a month'], year: ['في السنة', 'a year'], month: ['في الشهر', 'a month'] };
      if (PER[per]) per = ar ? PER[per][0] : PER[per][1];
      /* Pro and Pro Max are built on the plan below them, so the card says so
         once instead of repeating the whole list */
      /* the table's own tagline already says "everything in Free, plus"; the
         row is only for the list in the code, where nothing else says it */
      if (!fromCfg) {
        if (p.id === 'pro') feats.unshift(L('Everything in Free', 'كل اللي في Free'));
        if (p.id === 'max') feats.unshift(L('Everything in Pro', 'كل اللي في Pro'));
      }
      return '<article class="pcard' + (p.best ? ' best' : '') + (current ? ' current' : '') + '">' +
        (p.best ? '<span class="pcard-badge">' + L('Recommended', 'موصى به') + '</span>' : '') +
        '<h4 class="pcard-name"' + (p.id === 'free' ? '' : ' data-no-i18n') + '>' + esc((own && own.name) || p.name) + '</h4>' +
        '<p class="pcard-tag">' + esc(taglineOf(p.tagline))+ '</p>' +
        '<div class="pcard-price"><strong>' + esc(price) + '</strong>' +
          '<span class="pcard-cur">' + L('EGP', 'جنيه') + '</span>' +
          '<span class="pcard-per">' + esc(per) + '</span></div>' +
        (current
          ? '<button type="button" class="pcard-btn ghost" disabled>' + L('Your current plan', 'خطتك الحالية') + '</button>'
          : '<button type="button" class="pcard-btn' + (p.best ? ' primary' : '') + '" data-plan="' + p.id + '">' +
            L('Subscribe now', 'اشترك دلوقتي') + '</button>') +
        '<ul class="pcard-feats">' + feats.map(function (f) {
          var label = typeof f === 'string' ? f : f[0];
          return '<li><span class="pcard-ic" aria-hidden="true">' + ICON.check + '</span>' + esc(label) + '</li>';
        }).join('') + '</ul>' +
        '</article>';
    }).join('');

    root.innerHTML =
      '<div class="modal-scrim" id="upScrim"><div class="modal plans-modal v2">' +
      '<div class="modal-head"><h3>' + L('Upgrade your plan', 'رقّي خطتك') + '</h3>' +
      '<button class="icon-btn" id="upClose" aria-label="' + T('إغلاق', 'Close') + '">\u2715</button></div>' +
      '<div class="modal-body">' +
      '<p class="plans-lead">' + L('Pick the plan that fits. The owner turns it on for your account; nothing is paid here.',
        'اختار الباقة اللي تناسبك. المالك هو اللي بيفعّلها على حسابك، ومفيش دفع على الموقع.') + '</p>' +
      '<div class="pcards">' + cards + '</div>' +
      '<p class="pcard-legal">' + L('Prices are in Egyptian pounds. A request goes to the owner, and he answers you in a private chat.',
        'الأسعار بالجنيه المصري. الطلب بيوصل للمالك، وهو بيرد عليك في الخاص.') + '</p>' +
      '</div></div></div>';

    $('#upClose').addEventListener('click', closeModal);
    $('#upScrim').addEventListener('click', function (ev) { if (ev.target.id === 'upScrim') closeModal(); });
    root.querySelectorAll('[data-plan]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        var plan = btn.getAttribute('data-plan');
        askForPlan(plan, btn);
      });
    });
    if (focusTier === 'max') {
      var best = root.querySelector('.pcard.best');
      if (best) best.classList.add('focus');
    }
  }

  /* ---- asking for a plan ------------------------------------------------
     One tap sends the request down the path that already exists: a request
     document for this account and one message in it, which is what the
     owner's dashboard lists and answers. The name on it is the account's own
     name (the rules check it), and the words name the plan.
     A second ask for the same plan is refused for a day, on this device. */
  var PLAN_NAMES = { free: 'Free', pro: 'Pro', max: 'Pro Max' };
  function askForPlan(plan, btn) {
    if (!state.backend || !state.backend.sendRequestMessage) return toast(T('مش دلوقتي.', 'Not now.'));
    var ar = (window.NokvethI18n ? window.NokvethI18n.lang() : 'ar') === 'ar';
    var key = 'nokveth.planask.' + plan;
    var last = 0;
    try { last = +(localStorage.getItem(key) || 0); } catch (e) {}
    if (last && Date.now() - last < 86400000) {
      return toast(ar ? 'بعتّ طلب للباقة دي النهاردة، استنى رد المالك.' : T('طلبت الخطة دي النهاردة. استنى المالك.', 'You asked for this plan today. Wait for the owner.'));
    }
    var name = PLAN_NAMES[plan] || plan;
    var who = (state.me && state.me.name) ? state.me.name : '';
    var text = ar
      ? ('عايز أرقّي خطتي لـ ' + name + (who ? ' — ' + who : ''))
      : ('I would like to move to ' + name + (who ? ' — ' + who : ''));
    if (btn) { btn.disabled = true; btn.textContent = ar ? 'بيتبعت…' : 'Sending…'; }
    state.backend.sendRequestMessage(text).then(function () {
      try { localStorage.setItem(key, String(Date.now())); } catch (e) {}
      toast(ar ? 'طلبك وصل للمالك ✓' : T('طلبك وصل للمالك.', 'Your request reached the owner.'));
      closeModal();
    }).catch(function (err) {
      if (btn) { btn.disabled = false; btn.textContent = ar ? 'اشترك دلوقتي' : 'Subscribe now'; }
      var m = (err && err.message) || '';
      if (/already/i.test(m)) {
        toast(ar ? 'عندك طلب مفتوح بالفعل — المالك هيرد عليك في الخاص.' : T('عندك طلب مفتوح بالفعل. المالك هيرد عليك.', 'You already have a request open. The owner will answer you.'));
        try { localStorage.setItem(key, String(Date.now())); } catch (e) {}
        return;
      }
      toast(friendlyError(err) || (ar ? 'الطلب مابعتش، جرّب تاني.' : T('الطلب مابعتش. جرّب تاني.', 'The request did not go. Try again.')));
    });
  }

  /* the request is written for them, and they send it themselves */
  function askOwnerForPlan(plan) {
    var uid = state.backend.ownerUid || '';
    if (!uid) return toast(T('المالك مش متاح دلوقتي.', 'The owner is not reachable right now.'));
    openDM(uid, state.backend.ownerName || OWNER);
    var arabic = (window.NokvethI18n ? window.NokvethI18n.lang() : 'ar') === 'ar';
    var text = arabic
      ? (plan === 'max' ? '\u0639\u0627\u064a\u0632 \u0623\u0631\u0642\u0651\u064a \u062e\u0637\u062a\u064a \u0644\u0640 Pro Max'
                        : '\u0639\u0627\u064a\u0632 \u0623\u0631\u0642\u0651\u064a \u062e\u0637\u062a\u064a \u0644\u0640 Pro')
      : (plan === 'max' ? "I'd like to upgrade my plan to Pro Max" : "I'd like to upgrade my plan to Pro");
    /* the request goes out on its own: the person asked for the plan, not for
       a draft they then have to send by hand */
    var tries = 0;
    var send = function () {
      if (!state.dm.open) return;
      if (!state.dm.convId) {
        if (tries++ < 40) return setTimeout(send, 150);
        return toast(T('مش قادر أفتح محادثة المالك. جرّب تاني.', 'Could not open the chat with the owner. Try again.'));
      }
      state.backend.sendDirect(state.dm.convId, uid, { text: text }).then(function () {
        toast(T('طلب خطتك راح للمالك.', 'Your plan request went to the owner.'));
        var box = $('#dmInput');
        if (box) { box.value = ''; box.dispatchEvent(new Event('input', { bubbles: true })); }
      }).catch(function (err) {
        /* the words stay in the box, so nothing is lost and one tap sends it */
        var box = $('#dmInput');
        if (box) {
          box.value = text;
          box.dispatchEvent(new Event('input', { bubbles: true }));
          box.focus();
        }
        toast(esc(friendlyError(err) || T('مش قادر أبعت الطلب. جرّب تاني.', 'Could not send the request. Try again.')));
      });
    };
    setTimeout(send, 250);
  }

  /* the small lock on a control, so a person sees there is something above */
  function markLock(el, t) {
    if (!el) return;
    var locked = !tierAtLeast(t);
    el.classList.toggle('locked', locked);
    if (locked) el.setAttribute('data-lock', t === 'max' ? 'Max' : 'Pro');
    else el.removeAttribute('data-lock');
  }

  /* buttons that are not allowed stay visible, just faded */
  function paintPerms() {
    var map = {
      attachBtn: can('images') || can('videos'),
      voiceBtn: can('voiceNotes'),
      stickerBtn: can('stickers'),
      whisperBtn: can('whisper'),
      burnBtn: can('burn'),
      dmBurnBtn: can('burn'),
      dmStickerBtn: can('stickers'),
      dmVoiceBtn: can('voiceNotes')
    };
    Object.keys(map).forEach(function (id) {
      var el = document.getElementById(id);
      if (el) el.classList.toggle('off', !map[id]);
      /* whisper and burning are Pro things: the lock says why they are faded */
      /* the plan badge belongs on a control that is out of reach. When the
         owner has opened whispers or burning for a Free account, the button
         works and a "Pro" badge on it would be a lie. */
      if (el && (id === 'whisperBtn' || id === 'burnBtn' || id === 'dmBurnBtn')) {
        /* the badge has to go both ways. markLock used to be called only on the
           "not allowed" branch, so a control painted locked on an earlier pass
           kept the lock for the life of the page even when the account was
           allowed and the button worked - which is the owner seeing a Pro lock
           on a button he can use. */
        if (map[id]) { el.classList.remove('locked'); el.removeAttribute('data-lock'); }
        else markLock(el, 'pro');
      }
    });
    var send = document.getElementById('sendBtn');
    if (send) send.classList.toggle('off', !can('chat'));
    /* scheduling is Pro, and the picture and the colour are Pro */
    markLock(document.getElementById('scheduleBtn'), 'pro');
    markLock(document.getElementById('dmScheduleBtn'), 'pro');
  }

  function canCall() {
    return can('calls');
  }

  function callsRefused() {
    toast(T('المكالمات مش متاحة لحسابك.', 'Calls are not available for your account.'));
  }

  function canDm() {
    return can('private');
  }

  /* The chat with the owner is its own door, and the plans table already says
     so: it is a Free feature, and the rules open that one conversation to every
     member on both writes - creating the conversation, and writing a message
     inside it (firestore.rules, V58). Ordinary private chat between members
     stays behind the plan, so this is the only thread the permission does not
     decide. */
  function canDmTo(uid) {
    if (canDm()) return true;
    var o = ownerUidNow();
    return !!(uid && o && String(uid) === String(o));
  }

  function canWhisper() {
    return can('whisper');
  }

  /* A refusal that only arrives as a toast leaves the room composer armed and
     looking like a conversation: the person types, and it goes to everybody.
     This says what happened, where they are, and what typing here would do,
     before they type it. */
  function dmRefused() {
    var root = $('#modalRoot');
    if (!root) return toast(T('الخاص مش متاح لحسابك.', 'Private chats are not available for your account.'));
    root.innerHTML =
      '<div class="modal-scrim" id="dmNoScrim"><div class="modal" role="dialog" aria-modal="true">' +
      '<div class="modal-head"><h3>' + T('الخاص مش متاح على حسابك', 'Private chats are not on this account') + '</h3>' +
        '<button class="icon-btn" id="dmNoClose" aria-label="' + T('إغلاق', 'Close') + '">✕</button></div>' +
      '<div class="modal-body">' +
      '<p class="hint">' + T('بدء محادثة خاصة محتاج خطة أعلى. مفيش حاجة اتفتحت، ومفيش حاجة اتبعتت.',
        'Starting a private chat needs a higher plan. Nothing was opened, and nothing was sent.') + '</p>' +
      '<p class="hint">' + T('انت لسه في <strong>الروم العام</strong>. أي حاجة تكتبها هنا كل الناس شايفاها.',
        'You are still in the <strong>public room</strong>. Anything you type there goes to everyone in it.') + '</p>' +
      '</div>' +
      '<div class="modal-foot"><button type="button" class="btn ghost" id="dmNoOk">' + T('تمام', 'Got it') + '</button>' +
      '<button type="button" class="btn primary" id="dmNoPlans">' + T('شوف الخطط', 'See the plans') + '</button></div>' +
      '</div></div>';
    var close = function () { root.innerHTML = ''; };
    var c = $('#dmNoClose'); if (c) c.addEventListener('click', close);
    var ok = $('#dmNoOk'); if (ok) ok.addEventListener('click', close);
    var sc = $('#dmNoScrim'); if (sc) sc.addEventListener('click', function (ev) { if (ev.target.id === 'dmNoScrim') close(); });
    var plans = $('#dmNoPlans');
    if (plans) plans.addEventListener('click', function () { close(); if (typeof openUpgrade === 'function') openUpgrade(); });
  }

  function whisperRefused() {
    toast(T('الهمسات مش متاحة لحسابك.', 'Whispers are not available for your account.'));
  }

  function initCalls() {
    if (!window.NokvethCalls || !state.backend) return;
    window.NokvethCalls.init({
      canCall: canCall,
      backend: state.backend,
      toast: toast,
      esc: esc,
      beep: beep,
      blockedUid: blockedUid,
      nameForUid: nameForUid,
      /* the member list, so a tile still has a name when the call document
         does not carry one */
      accounts: function () { return state.accounts || []; },
      isOwner: function () { return !!(state.me && state.me.admin); },
      onCallUI: function (open) {
        document.body.classList.toggle('in-call', !!open);
        paintRoomCall();
      }
    });
  }

  /* the room call: one live document everybody can see, so the bar appears
     for everyone the moment somebody starts one */
  /* one live listener for every reaction map: it is small, and it is the only
     thing that writes or reads reactions now */
  function watchReacts() {
    if (!state.backend || !state.backend.watchReacts) return;
    if (state.reactsUnsub) { try { state.reactsUnsub(); } catch (e) {} }
    state.reactsUnsub = state.backend.watchReacts(function (map) {
      state.reacts = map || {};
      try { renderMessages({ keepScroll: true }); } catch (e) {}
      try { if (state.dm && state.dm.open) renderDM(); } catch (e) {}
      try { if (state.room && state.room.open) renderRoom(); } catch (e) {}
    });
  }

  function watchRoomCall() {
    if (!state.backend.watchRoomCall) return;
    if (state.roomCallUnsub) { try { state.roomCallUnsub(); } catch (e) {} }
    state.roomCallUnsub = state.backend.watchRoomCall(function (call) {
      state.roomCall = call;
      paintRoomCall();
    });
  }

  /* adding somebody to a call that is already running. The conversation stays
     between the two people it always was; only the call grows. */
  function personCanCall(uid) {
    var acc = (state.accounts || []).filter(function (x) { return x.uid === uid; })[0];
    if (!acc) return true;
    if (acc.admin === true) return true;
    /* A member's row comes from the public directory, which does not carry the
       switches: the old check read a default of "off" and refused every call
       between two members whose calls the owner had opened. When the switches
       are not known, the attempt is made and the rules answer. */
    /* A row that carries the real switches answers from them: perms.calls
       first, and callsEnabled for anything written by an older build. A row
       from the public directory carries no switches at all, so it cannot say
       no: the attempt is made and the rules answer. */
    if (acc.permsKnown === true) {
      /* V58 — the plan in force now, unless the owner set this one switch by
         hand on that account. The row's copy of the plan is never the answer. */
      var over = acc.permOverrides || {};
      if (over.calls === true && acc.perms && typeof acc.perms.calls === 'boolean') return acc.perms.calls;
      var plan = (window.NokvethPlans && window.NokvethPlans.allows)
        ? window.NokvethPlans.allows('calls', acc.tier) : null;
      if (plan != null) return plan;
      if (acc.perms && typeof acc.perms.calls === 'boolean') return acc.perms.calls;
      return acc.callsEnabled === true;
    }
    return true;
  }

  function openAddToCall() {
    if (!canCall()) return callsRefused();
    var inCall = (window.NokvethCalls && window.NokvethCalls.members) ? window.NokvethCalls.members() : [];
    var people = (state.accounts || []).filter(function (acc) {
      return acc.uid && !isOwnerName(acc.name)
        && inCall.indexOf(acc.uid) === -1 && (!state.me || acc.uid !== state.me.uid);
    });
    var root = $('#modalRoot');
    root.innerHTML =
      '<div class="modal-scrim" id="acScrim"><div class="modal">' +
      '<div class="modal-head"><h3>Add to this call</h3><button class="icon-btn" id="acClose" aria-label="' + T('إغلاق', 'Close') + '">✕</button></div>' +
      '<div class="modal-body">' +
      '<p class="hint">They get a ring and join the call when they accept. Your private chat stays between the two of you.</p>' +
      '<div class="fwd-list">' + (people.map(function (acc) {
        return '<button type="button" class="fwd-target" data-uid="' + esc(acc.uid || '') + '" data-name="' + esc(acc.name) + '">' + esc(acc.name) + '</button>';
      }).join('') || '<p class="hint">Nobody else to add.</p>') + '</div>' +
      '</div>' +
      '<div class="modal-foot"><button type="button" class="btn ghost" id="acCancel">Cancel</button></div>' +
      '</div></div>';
    var close = function () { root.innerHTML = ''; };
    root.querySelector('#acClose').addEventListener('click', close);
    root.querySelector('#acCancel').addEventListener('click', close);
    root.querySelector('#acScrim').addEventListener('click', function (ev) {
      var target = ev.target.closest('[data-uid]');
      if (!target) return;
      close();
      if (window.NokvethCalls) {
        window.NokvethCalls.addPerson(target.getAttribute('data-uid'), target.getAttribute('data-name'));
      }
    });
  }

  function paintRoomCall() {
    var bar = $('#roomCallBar');
    if (!bar) return;
    var call = state.roomCall;
    var inCall = window.NokvethCalls && window.NokvethCalls.isOpen();
    /* a call document with nobody in it is not a call. It is what a tab that
       closed, or a session whose last exit did not land, leaves behind - and it
       used to draw this strip with "0 people in the call" over a Join button
       that could do nothing. The strip exists only while somebody is actually
       in the call, and it goes on the same snapshot the moment the last person
       leaves. */
    var count = call ? (call.members || []).filter(Boolean).length : 0;
    if (!call || inCall || count < 1) { bar.hidden = true; return; }
    $('#roomCallSub').textContent = count === 1 ? '1 person in the call' : count + ' people in the call';
    var btn = $('#roomCallJoin');
    /* the owner is never a participant: his button says Listen, and it opens a
       receive-only connection that the people in the call never see */
    btn.textContent = (state.me && state.me.admin) ? 'Listen' : 'Join';
    btn.disabled = false;
    bar.hidden = false;
  }

  /* one place that opens every stream, guarded so a second call can never
     double up listeners. Called on sign-in, and again when the app comes back
     from the background if the streams were dropped. */
  function wireLive() {
    if (state.live) return;
    state.live = true;

    /* V45 — a guest is not wired to the public site (the rules refuse those
       reads), but the thread with the owner is a full chat: the stickers and
       the conversation itself are live for him exactly as for anybody else. */
    var guest = !!(state.me && state.me.guest);
    /* the recap inbox and the mark of when he was last here: the room only,
       so a guest never asks for it */
    if (!guest) startSummary();
    if (!guest && state.backend.onAccounts) {
      state.backend.onAccounts(function (list) {
        state.accounts = list || [];
        state.accountsLoaded = true;
        state.accountsLive = true;
        /* whoever was waiting on the directory gets it here instead of paying
           for a second read of the same collection */
        if (state.accountsWaiter) state.accountsWaiter(state.accounts);
        renderPresence(state.online);
        renderMessages({ keepScroll: true });
        if (state.dm.open) renderDM();
        sysAccountsChanged();
      });
    }
    if (!guest) {
      state.backend.startPresence();
      state.backend.onPresence(renderPresence);
      state.backend.onTyping(renderTyping);
      if (state.backend.onConversations) state.backend.onConversations(function (list) {
        state.threadsFailed = false;
        renderThreads(list);
      }, function () {
        state.threadsFailed = true;
        renderThreads(state.threads);
      });
    }
    if (state.backend.onStickers) {
      state.backend.onStickers(function (list) {
        state.stickers = builtinStickers().concat((list || []).filter(function (s) {
          return s.shared || !s.owner || (state.me && same(s.owner, state.me.name)) || (state.me && state.me.admin);
        }));
        renderStickerPanel();
      });
    }
    /* everything below reads a member-only document: a guest is not asked
       for it, because the rules would refuse and leave empty boxes */
    if (guest) return;
    if (state.backend.onWelcome) {
      state.backend.onWelcome(function (text) {
        state.welcome = text || '';
        if (!state.welcomed) renderMessages({ keepScroll: true });
      });
    }
    /* the announcements are not messages: each one is a card the site drops
       into the room at the moment it was sent, so the stream carries all of
       them and every card keeps its own place in the conversation. */
    forgetAnnounceBar();
    if (state.backend.onAnnouncements) {
      state.backend.onAnnouncements(function (list) {
        var sig = (list || []).map(function (a) {
          return a.id + ':' + (a.at || 0) + ':' + (a.text || '').length;
        }).join('|');
        if (sig === state.annSig) return;
        state.annSig = sig;
        state.announcements = list || [];
        var follow = state.atBottom || nearBottom($('#messages'));
        /* a room is drawn from the same list: an announcement has to land in
           the room that is open without waiting for a reload */
        if (state.room && state.room.open) renderRoom();
        renderMessages({ keepScroll: !follow }).then(function () {
          if (follow) scrollToBottom();
        });
      });
    }
    if (state.backend.onPinned) {
      state.backend.onPinned(function (pin) {
        state.pinned = pin;
        renderPinned();
      });
    }
    /* the pins themselves: one document each, live */
    if (state.backend.onPinItems) {
      state.backend.onPinItems(function (rows) {
        state.pinnedItems = rows || [];
        renderPinned();
      });
    }
    /* the refusal notices are not messages either: the site drops one into the
       room when a send was refused. The stream carries a time and an id, so
       there is nothing in it that could name the person who typed. */
    if (state.backend.onRefusals) {
      state.backend.onRefusals('', function (list) {
        var sig = (list || []).map(function (r) { return r.id + ':' + (r.at || 0); }).join('|');
        if (sig === state.refusalSig) return;
        state.refusalSig = sig;
        state.refusals = list || [];
        var follow = state.atBottom || nearBottom($('#messages'));
        renderMessages({ keepScroll: !follow }).then(function () {
          if (follow) scrollToBottom();
        });
      });
    }
    /* the admin settings are the owner's document: a member who subscribes to
       it gets nothing but a permission-denied warning on every load and a dead
       listener. Only the owner listens; the send path asks for the blocked
       words itself when it needs them. */
    if (state.backend.onAdminSettings && (state.me.admin || isOwnerIdentity())) {
      state.backend.onAdminSettings(function (admin) { state.admin = admin || state.admin; });
    }
    if (state.backend.onMyRooms) {
      state.backend.onMyRooms(function (list) {
        state.roomsFailed = false;
        state.roomsLoaded = true;
        state.rooms = list || [];
        renderRoomsSide();
        if (state.room.open) {
          var fresh = roomById(state.room.id);
          if (!fresh) { closeRoomView(); return; }
          state.room.data = fresh;
          paintRoomHeader();
        }
      }, function () {
        state.roomsFailed = true;
        renderRoomsSide();
      });
    }
    if (state.backend.onScheduledDue) {
      watchScheduledFor({ kind: 'room' }, 'mainDue', 'mainMine', function () {
        renderMessages({ keepScroll: true });
      });
    }
  }

  /* back from the background, or back online: make sure everything is live
     again and repaint from what we already have */
  function resumeLive() {
    if (!state.me) return;
    if (!state.live) wireLive();
    /* a recap listener that ended in a refusal gets one more chance here */
    if (!state.me.guest && state.summaryUnsub && state.summaryUnsub.ok === false) startSummary();
    if (!state.backend.isLive || !state.backend.isLive()) {
      state.live = false;
      wireLive();
      loadInitial();
      return;
    }
    renderMessages({ keepScroll: true });
    renderPresence(state.online);
    if (state.dm.open) renderDM();
  }

  /* leave the room without reloading the page: drop every stream, clear the
     session state and show the sign-in screen again */
  function resetToAuth(message) {
    try { if (window.NokvethCalls) window.NokvethCalls.shutdown(); } catch (e) {}
    /* the System chat belongs to one account: its transcript, its call cards
       and its two listeners go with the session that opened them */
    try { sysCleanup(); } catch (e) {}
    try { state.backend._stopRealtime(); } catch (e) {}
    if (window.NokvethPush) { try { window.NokvethPush.stop(); } catch (e) {} }
    try { state.backend.signOut(); } catch (e) {}
    /* the store cannot be wiped while it is open, so the next start does it */
    try { localStorage.setItem('nokveth.cacheDirty', '1'); } catch (e) {}
    /* the next person to sign in on this device registers their own push */
    state.pushReady = false;
    state.notifyReady = false;
    state.live = false;
    state.messagesLive = false;
    state.me = null;
    state.messages = [];
    /* a new session has not read the room yet: neither the loading line nor
       the "could not read" line from the person before belongs to it */
    state.messagesLoaded = false;
    state.messagesGaveUp = false;
    state.messagesRetrying = false;
    state.liveIds = {};
    state.knownIds = {};
    state.accounts = [];
    state.accountsLoaded = false;
    state.online = [];
    state.typing = [];
    state.threads = [];
    state.pinned = null;
    /* the next account on this device gets its own recaps, and the section
       stays hidden until it has a session of its own */
    if (state.summaryUnsub) { try { state.summaryUnsub(); } catch (e) {} }
    state.summaryUnsub = null;
    clearInterval(state.summaryBeat);
    clearTimeout(state.summaryWait);
    state.summaryWait = null;
    state.summaryWaits = 0;
    state.summaryWired = false;
    state.summaries = [];
    state.lastVisitAt = 0;
    if ($('#summarySection')) $('#summarySection').hidden = true;
    if ($('#summaryList')) $('#summaryList').innerHTML = '';
    state.blocks = { uids: [], names: [] };
    stopVoice();
    closeDM();
    if (state.dm && state.dm.unsub) { try { state.dm.unsub(); } catch (e) {} }
    state.dm = { open: false, uid: '', name: '', convId: '', messages: [], unsub: null };
    $('#messageList').innerHTML = '';
    $('#dmList').innerHTML = '';
    $('#dmThreads').innerHTML = '';
    $('#typingRow').hidden = true;
    $('#app').hidden = true;
    $('#authScreen').hidden = false;
    var heroBack = $('#heroScreen');
    if (heroBack) heroBack.hidden = true;
    $('#setupNeeded').hidden = true;
    $('#authForms').hidden = false;
    showAuthError(message || '');
  }

  /* how long the directory's own listener is given before boot reads the list
     itself. It is the same query, so it answers in the same time a read would;
     this only covers the case where the listener is refused or never lands,
     and it is short enough that a member never sees an empty member list. */
  var ACCOUNTS_WAIT = 1500;

  /* the directory, from the listener that is about to read it anyway.
     getDocs(members) here and onSnapshot(members) a moment later in wireLive
     were two full reads of the same collection on every single load: every
     member document paid for twice, for one list on the screen. The listener's
     first snapshot is the answer, and a listener that has not answered in
     ACCOUNTS_WAIT falls back to the one read exactly as before. */
  function directoryFromListener() {
    return new Promise(function (resolve) {
      var done = false;
      var timer = 0;
      function finish(list) {
        if (done) return;
        done = true;
        if (timer) { clearTimeout(timer); timer = 0; }
        if (state.accountsWaiter === finish) state.accountsWaiter = null;
        resolve(list || null);
      }
      state.accountsWaiter = finish;
      timer = setTimeout(function () { finish(null); }, ACCOUNTS_WAIT);
    }).then(function (list) {
      if (list) return list;
      return state.backend.listAccounts();
    });
  }

  function refreshAccounts() {
    /* The directory has one live listener for the whole session (wireLive) and
       it delivers the full list on every change. Asking the database again for
       every panel that wants it - the dashboard alone asks twelve times, and
       boot asked twice in a row - read the whole collection over and over for
       an answer that was already on the screen. Once the listener has
       delivered, the list it delivered is the answer. Before it has one, one
       read is shared by every caller in the same beat. */
    if (state.accountsLive) {
      state.accountsLoaded = true;
      renderPresence(state.online);
      sysAccountsChanged();
      return Promise.resolve(state.accounts);
    }
    if (state.accountsJob) return state.accountsJob;
    /* a guest has no directory listener (the rules refuse that list for him),
       so his one read stays a read */
    var source = (state.backend.onAccounts && state.me && !state.me.guest)
      ? directoryFromListener()
      : state.backend.listAccounts();
    state.accountsJob = source.then(function (list) {
      state.accounts = list || [];
      state.accountsLoaded = true;
      renderPresence(state.online);
      /* the leftovers list is a difference against these accounts, so it is
         only ever painted from a list that has actually arrived */
      sysAccountsChanged();
      state.accountsJob = null;
      return state.accounts;
    }).catch(function (err) {
      state.accountsJob = null;
      throw err;
    });
    return state.accountsJob;
  }

  /* ---------------- presence + typing ---------------- */

  /* a live row of the people who are here right now, so the room never looks
     empty even before anyone types */
  function paintPresenceBar(onlineSorted) {
    var bar = $('#presenceBar'), faces = $('#presenceFaces'), label = $('#presenceLabel');
    if (!bar || !faces || !label) return;
    var others = onlineSorted.filter(function (n) { return !same(n, state.me && state.me.name); });
    if (!others.length) {
      bar.hidden = true;
      faces.innerHTML = '';
      label.textContent = '';
      return;
    }
    var shown = others.slice(0, 5);
    faces.innerHTML = shown.map(function (name) {
      var acct = state.accounts.filter(function (x) { return same(x.name, name); })[0] || {};
      /* the little face on the presence bar wears the same colour */
      var pfHsl = colourHsl(colourHexFor(name));
      var pfInk = pfHsl ? Math.min(68, Math.max(60, pfHsl.l)) : 60;
      var pfTint = pfHsl ? 'background:hsl(' + pfHsl.h + ' ' + pfHsl.s + '% ' + pfHsl.l + '% / .22);color:hsl(' + pfHsl.h + ' ' + pfHsl.s + '% ' + pfInk + '%)' : '';
      return '<span class="pf" title="' + esc(name) + '"' + (pfTint ? ' style="' + pfTint + '"' : '') + ' aria-hidden="true">' + esc(initials(name)) + '</span>';
    }).join('') + (others.length > 5
      ? '<span class="pf more" aria-hidden="true">+' + (others.length - 5) + '</span>' : '');
    var names = others.slice(0, 2).join(', ');
    label.textContent = (others.length <= 2 ? names : names + ' +' + (others.length - 2)) +
      ' ' + window.NokvethI18n.t(others.length === 1 ? 'presence.one' : 'presence.many');
    bar.hidden = false;
  }

  function renderPresence(online) {
    state.online = online || [];
    var onlineEl = $('#onlineList'), memberEl = $('#memberList');
    if (!memberEl) return;

    var onlineSorted = state.online.filter(function (n) {
      if (isOwnerName(n)) return false;
      /* a leftover presence document must never invent a member */
      return state.accounts.some(function (acc) { return same(acc.name, n); });
    }).sort();
    /* one list only: who is here shows as a green dot beside the name, so a
       person never appears twice in the sidebar */
    if (onlineEl) onlineEl.innerHTML = '';

    paintPresenceBar(onlineSorted);

    var others = state.accounts
      .filter(function (a) { return !isOwnerName(a.name); })
      .sort(function (a, b) { return a.name.localeCompare(b.name); });

    memberEl.innerHTML = others.map(function (a) {
      var here = onlineSorted.some(function (n) { return same(n, a.name); });
      return '<li data-dm-uid="' + esc(a.uid || '') + '" data-dm-name="' + esc(a.name) + '">' + avatarTag(a.name) +
        (here ? '<span class="dot here" aria-label="' + esc(window.NokvethI18n.t('online')) + '"></span>' : '') +
        '<span class="pname">' +
          (same(a.name, state.me && state.me.name) ? '<strong>' + esc(a.name) + ' (you)</strong>' : esc(a.name)) +
        '</span>' + unreadBadge(a.uid) + '</li>';
    }).join('') || '<li class="empty-row">No accounts yet</li>';

    var onlineCount = $('#onlineCount');
    if (onlineCount) onlineCount.textContent = onlineSorted.length;
    $('#memberCount').textContent = others.length;
    /* the count gets its own element. It used to be written into #headSub,
       which carries data-i18n and is rewritten by the language pass, so the
       number was wiped or read as part of the permission note next to it and
       people compared it with the member count and thought it was wrong. Now
       the note and the number sit side by side and say different things. */
    var headOnline = $('#headOnline');
    if (headOnline) {
      headOnline.textContent = onlineSorted.length
        ? onlineSorted.length + ' ' + T('أونلاين', 'online') : '';
      headOnline.hidden = !onlineSorted.length;
    }
    /* on a phone the title line carries the room, because the sidebar that
       used to hold the room name is a drawer there */
    var titleEl = $('#headTitle');
    if (titleEl) {
      /* the room the person is actually in: a named room, the private chat
         they opened, or the public room they started in */
      var where = 'Nokveth Chat';
      if (state.room && state.room.open && state.room.data) where = roomLabel(state.room.data) || where;
      else if (state.dm && state.dm.open) where = state.dm.otherName || window.NokvethI18n.t('Private chat');
      else if (state.me) where = window.NokvethI18n.t('Public room');
      titleEl.textContent = where;
      titleEl.setAttribute('title', where);
    }
  }

  function renderTyping(names) {
    /* only people who actually have an account here count as typing */
    state.typing = (names || []).filter(function (n) {
      return !isOwnerName(n) && state.accounts.some(function (acc) { return same(acc.name, n); });
    });
    var row = $('#typingRow');
    if (!row) return;
    var pbar = $('#presenceBar');
    if (!state.typing.length) {
      row.hidden = true; row.innerHTML = '';
      if (pbar) pbar.hidden = !state.online.length;
      return;
    }
    /* while somebody is typing their name is already on screen: one row, not two */
    if (pbar) pbar.hidden = true;
    var who = state.typing.length === 1
      ? '<strong>' + esc(state.typing[0]) + '</strong> is typing'
      : '<strong>' + state.typing.slice(0, 2).map(esc).join('</strong> and <strong>') + '</strong> are typing';
    row.innerHTML = who + '<span class="dots"><i></i><i></i><i></i></span>';
    row.hidden = false;
  }

  /* ---------------- messages ---------------- */

  /* How long the first page is given before the list stops saying it is loading
     and says it could not read the room. A Firestore read that the SDK keeps
     retrying underneath never rejects, so a promise alone can never answer
     this: the list sat on «بنجيب الرسايل…» for ever and the honest line that
     was already written for a failed read was never reached. Eight seconds is
     long enough for a slow phone on a bad network to still be loading, and
     short enough that nobody sits on a spinner that will not move. */
  var FIRST_PAGE_WAIT = 8000;

  /* One read of the room's first page, with a deadline. The read is not
     cancelled when the deadline passes - if it lands after it, the messages
     appear and the line goes on its own. */
  function firstPage() {
    var answered = false;
    var done = function () {
      answered = true;
      if (timer) { clearTimeout(timer); timer = 0; }
    };
    var timer = setTimeout(function () {
      timer = 0;
      if (answered) return;
      answered = true;
      /* another read may have answered this room already - the boot read and
         the one a return from the background asks for can be in flight
         together - and an answer is the truth: a deadline that belongs to a
         slower copy of the same question must not paint over it */
      if (state.messagesLoaded && !state.messagesGaveUp) return;
      /* nothing came back in time: say what is true instead of loading for
         ever, and leave one press that asks again */
      state.messagesLoaded = true;
      state.messagesRetrying = false;
      state.messagesGaveUp = true;
      /* the live stream is the other way this heals, and it used to be wired
         only after a first page that landed: a read that never landed had no
         way back at all */
      liveFromNow();
      renderMessages();
    }, FIRST_PAGE_WAIT);
    /* the read is started inside a promise so a backend that throws instead of
       rejecting (no SDK yet, a TypeError) lands in the same catch as a refusal
       rather than taking the caller down with it */
    return Promise.resolve().then(function () {
      return state.backend.loadMessages({ limit: PAGE });
    }).then(function (page) {
      done();
      return page;
    }, function (err) {
      done();
      throw err;
    });
  }

  /* the room's live stream, wired once. A snapshot that carries a message is an
     answer about the room in its own right, so it is the second way a room
     whose first read failed can heal. */
  /* A brand-new account can be refused once: the room's rules ask the server
     whether this account's row exists, and for a moment after sign-up the
     answer is no while the rest of the app is already up. That is the one
     refusal worth waiting out, so it is retried quietly for the first seconds
     of a session. Anything later, or anything that is not a permission
     refusal, still says the room could not be read. */
  var FIRST_SECONDS = 30000;
  function deniedYoung(err) {
    if (String((err && err.code) || '').indexOf('permission-denied') === -1) return false;
    return Date.now() - (Number(state.sessionStartedAt) || 0) < FIRST_SECONDS;
  }

  function liveFromNow(onError) {
    if (!state.backend.subscribeMessages || state.messagesLive) return;
    state.messagesLive = true;
    var tries = 0;
    function subscribe() {
      state.backend.subscribeMessages(onLiveUpdate, function (err) {
        if (deniedYoung(err) && tries < 3) {
          tries += 1;
          setTimeout(subscribe, tries === 1 ? 700 : tries === 2 ? 1800 : 4000);
          return;
        }
        state.streamBroken = true;
        /* a refused stream is not something to wait out: whoever asked for the
           stream says what to do instead */
        if (typeof onError === 'function') { try { onError(); } catch (e) {} }
        renderMessages();
      });
    }
    subscribe();
  }

  /* the first page, whenever it arrives: an answer is the room, so it also
     clears a line that has been saying the room could not be read */
  function takeFirstPage(page) {
    page = page || {};
    var list = page.messages || [];
    /* the stream may already have put the room on screen while this read was
       still out - that is the whole point of the deadline - so what it brought
       is merged rather than dropped: a late page is older than the stream, not
       newer */
    if (state.messages.length) mergeMessages(list);
    else state.messages = list;
    state.messagesLoaded = true;
    state.messagesGaveUp = false;
    state.messagesRetrying = false;
    state.streamBroken = false;
    state.hasMore = !!page.hasMore;
    state.messages.forEach(function (m) { state.knownIds[m.id] = true; });
    return renderMessages();
  }

  /* The newest thirty messages used to be read twice on every open: once as a
     plain query to paint the room, and again by the live stream, whose first
     snapshot is the same thirty documents. The stream's first snapshot IS that
     page, so the room is painted from it, and the plain query is kept for the
     two cases it is really needed: a backend with no stream at all, and a
     stream that has not answered by 199's deadline.

     Everything else on this path is 199's: the deadline, the honest line
     instead of a spinner that will not move, and the one press that asks
     again. The deadline is the fallback trigger here rather than a second
     timer racing it: one clock, one fallback, one read. */
  function loadInitial() {
    if (!state.backend.subscribeMessages) return readFirstPage();
    var timer = 0;
    var fallback = function () {
      if (timer) { clearTimeout(timer); timer = 0; }
      /* an answer is the truth: a stream that painted the room, or a read that
         has already given up, must not be read over by the fallback */
      if (state.messagesLoaded || state.messagesGaveUp) return;
      readFirstPage();
    };
    /* a refused stream falls back at once: there is nothing left to wait for */
    liveFromNow(fallback);
    timer = setTimeout(fallback, FIRST_PAGE_WAIT);
    return Promise.resolve();
  }

  /* one plain read of the room's first page: 199's firstPage, 199's deadline
     and 199's honest line, unchanged */
  function readFirstPage() {
    return firstPage().then(takeFirstPage).then(function () {
      scrollToBottom();
      state.atBottom = true;
    }).catch(function (err) {
      /* the same first-seconds refusal, on the plain read instead of the
         stream: ask again once before telling a stranger the room is unread */
      if (deniedYoung(err) && !state.firstPageQuiet) {
        state.firstPageQuiet = true;
        return new Promise(function (resolve) { setTimeout(resolve, 1200); })
          .then(readFirstPage)
          .then(function () { state.firstPageQuiet = false; });
      }
      state.firstPageQuiet = false;
      /* a first page that is refused outright is not a room that is still
         loading: the list says what is true, that it could not be read,
         instead of waiting on a sentence that will never change */
      state.messagesLoaded = true;
      state.messagesRetrying = false;
      state.messagesGaveUp = true;
      liveFromNow();
      return renderMessages();
    });
  }

  /* one more read, asked for by a press. The honest line stays where it is
     while it runs: going back to «بنجيب الرسايل…» would take the sentence away
     and leave a spinner in its place, and nobody would know their press did
     anything. The button is what changes. */
  function retryFirstPage() {
    if (state.messagesRetrying) return;
    state.messagesRetrying = true;
    renderMessages({ keepScroll: true });
    /* a press is a question asked now: it does not wait out the stream's
       deadline first, and it never attaches a second stream - liveFromNow is
       idempotent, and this path does not call it while one is already up */
    readFirstPage().catch(function () {});
  }

  function mergeMessages(fresh) {
    var byId = {};
    state.messages.forEach(function (m) { byId[m.id] = m; });
    (fresh || []).forEach(function (m) { byId[m.id] = m; });
    state.messages = Object.keys(byId).map(function (k) { return byId[k]; })
      .sort(function (a, b) { return a.createdAt - b.createdAt; });
  }

  /* Deleting a message removes the document, so the stream does not report a
     change to it: the message is simply no longer in the window it used to be
     in. mergeMessages only ever adds and replaces, which is why a deleted
     message used to stay on the screen of everybody who already had the room
     open, until they left the room and came back. This is the other half: what
     was in the window and is not any more is asked about, and only a document
     that is really gone leaves the screen. A message pushed out of the window
     by newer ones is still a message, and it stays where it is. */
  function reconcileLive(page) {
    var freshIds = {};
    (page || []).forEach(function (m) { freshIds[m.id] = true; });
    var before = state.liveIds || {};
    state.liveIds = freshIds;
    var left = Object.keys(before).filter(function (id) { return !freshIds[id]; });
    if (!left.length || !state.backend.messageExists) return Promise.resolve([]);
    return Promise.all(left.map(function (id) {
      return state.backend.messageExists(id).then(function (there) { return there ? null : id; },
        /* a read that fails is not a delete: the message stays where it is */
        function () { return null; });
    })).then(function (gone) {
      gone = gone.filter(Boolean);
      if (!gone.length) return gone;
      var drop = {};
      gone.forEach(function (id) { drop[id] = true; });
      state.messages = (state.messages || []).filter(function (m) { return !drop[m.id]; });
      gone.forEach(function (id) {
        delete state.knownIds[id];
        /* replying to something that no longer exists is a message that would
           arrive with a quote of nothing */
        if (state.replyTo && state.replyTo.id === id) clearReply();
      });
      return gone;
    });
  }

  function onLiveUpdate() {
    var firstPaint = !state.messagesLoaded;
    state.streamBroken = false;
    state.messagesLoaded = true;
    if (firstPaint && state.backend.latestPage) {
      /* the first page is the stream's own window: if it is full there is
         probably more above it, and the load-older button should say so */
      state.hasMore = (state.backend.latestPage() || []).length >= PAGE;
    }
    var fetchPage = state.backend.latestPage
      ? Promise.resolve(state.backend.latestPage())
      : state.backend.loadMessages({ limit: PAGE }).then(function (p) { return p.messages; });

    return fetchPage.then(function (page) {
      /* a snapshot with a message in it is an answer about the room, so it
         clears a line that says the room could not be read - even when the
         first read never came back. A snapshot with nothing in it cannot tell
         an empty room from an empty cache, so it leaves that line alone: only
         a read that really answered may say the room is empty. */
      if ((page || []).length) state.messagesGaveUp = false;
      /* asked of the screen itself, not of a flag that a missed scroll event
         can leave behind: at the end of the room, the newest message is shown
         without anybody having to scroll */
      var follow = state.atBottom || nearBottom($('#messages'));
      var fresh = (page || []).filter(function (m) { return !state.knownIds[m.id]; });
      /* the window is the truth about itself: a delete is drawn from it before
         the merge below can carry the old row forward */
      return reconcileLive(page).then(function () {
        mergeMessages(page);
        fresh.forEach(function (m) { state.knownIds[m.id] = true; });
        return renderMessages({ keepScroll: !follow }).then(function () {
          if (follow) {
            scrollToBottom();
            /* a picture that lands a moment later is taller than its box: stay
               on the newest message until the height stops moving */
            setTimeout(function () { if (state.atBottom) scrollToBottom(); }, 250);
          } else if (fresh.length) {
            state.unread += fresh.length;
            showJump(state.unread);
          }
          fresh.forEach(function (m) { notifyFor(m); });
        });
      });
    });
  }

  /* A sound belongs to the person a message is for. This is the only place
     the in-app receive sound is played from, and the caller says whether the
     message is theirs: a room-level render, somebody else's whisper and
     activity in a room they are not in never reach it. */
  function alertIncoming(author, text, data, opts) {
    var Notify = window.NokvethNotify;
    var focused = Notify ? Notify.focused() : (!document.hidden && document.hasFocus());
    var sound = !opts || opts.sound !== false;
    if (focused) {
      /* looking at the app: their own message lands with its sound, and
         nothing else is said */
      if (sound && window.NokvethSound) window.NokvethSound.receive();
      return;
    }
    state.titleUnread += 1;
    if (Notify) {
      /* the banner still says a room moved; only the sound follows the
         person the message is for */
      Notify.ping(state.titleUnread, !sound);
      Notify.notify({
        title: author || 'Nokveth Chat',
        body: text || 'New message',
        tag: (data && (data.conv || 'room')) || 'room',
        data: data || {}
      });
    } else {
      if (sound) beep();
      bumpTitle();
    }
    paintBadge();
  }

  /* the icon badge is the sum of what is waiting: private counters plus the
     room messages that arrived while the app was in the background */
  function paintBadge() {
    var Notify = window.NokvethNotify;
    if (!Notify) return;
    var dm = (state.threads || []).reduce(function (n, t) { return n + (t.unread || 0); }, 0);
    Notify.setDmUnread(dm);
    Notify.setRoomUnread(state.titleUnread || 0);
  }

  /* a new private message: remember what has already been seen, so opening a
     thread does not fire an alert for its whole history */
  function noteDmArrivals(list, meta) {
    var seen = state.dmSeenIds || (state.dmSeenIds = {});
    var firstLoad = !seen['conv:' + meta.convId];
    var fresh = (list || []).filter(function (m) { return !seen[m.id]; });
    (list || []).forEach(function (m) { seen[m.id] = true; });
    seen['conv:' + meta.convId] = true;
    if (firstLoad) return;
    var mine = state.me ? state.me.name : '';
    fresh.forEach(function (m) {
      if (m.deleted || same(m.author, mine)) return;
      /* a burning message never puts its words on a lock screen: the banner
         outlives the message, and the message is meant to disappear */
      /* a poll reads as its question, not as the marker and the dashes */
      var dmBody = m.burn ? 'Burning message'
        : (plainEmoji(snippet(m.text, 160)) || (m.media ? '[' + m.media.kind + ']' : 'New message'));
      if (m.text && mentionsMe(m.text)) rememberMention(m, 'dm', meta);
      alertIncoming(m.author, dmBody,
        { conv: meta.convId, uid: meta.uid, name: meta.name, id: m.id });
    });
  }

  /* the room this person is looking at: not a private chat, not a user room.
     A sound is only ever for the place they are actually in. */
  function lookingAtPublicRoom() { return !state.dm.open && !state.room.open; }

  /* a whisper is one pair of eyes. The room document says only that a
     whisper happened, so the test is the secret underneath it: the words come
     back for the person it was written for, and for nobody else. */
  function whisperForMe(msg) {
    if (!msg || !msg.whisper) return false;
    if (state.me && same(msg.author, state.me.name)) return true;
    var secret = whisperContent(msg);
    return !!(secret && !secret.missing);
  }

  function notifyFor(msg) {
    if (!state.me || same(msg.author, state.me.name) || msg.deleted) return;
    var text = msg.text || '';
    var mentioned = mentionsMe(text);
    /* a line that names somebody belongs to that person: every other phone
       stays quiet for it, which is the whole point of the @ */
    if (mentionUids(text).length && !mentioned) return;
    /* somebody else's whisper is not a message for this person: it makes no
       sound and says nothing on their screen */
    var myWhisper = whisperForMe(msg);
    if (msg.whisper && !myWhisper) return;
    if (mentioned) rememberMention(msg, 'room');
    /* a line that lands while the picture is up shows over the picture */
    watchMessageToast(msg);
    var body = msg.burn ? 'Burning message'
      : (plainEmoji(snippet(msg.text, 160)) || (msg.media ? '[' + msg.media.kind + ']' : 'New message'));
    if (myWhisper && whisperContent(msg) && whisperContent(msg).text) {
      /* a whisper is a message body like any other, so its own emoji travel
         the same way the room's do instead of arriving as a box */
      body = plainEmoji(snippet(whisperContent(msg).text, 160));
    }
    /* the sound is the reader's own: a line that names them, a whisper to
       them, or the room they are looking at. A room they are not in never
       rings their phone. */
    alertIncoming(msg.author, body, { place: 'room', id: msg.id },
      { sound: !!(mentioned || myWhisper || lookingAtPublicRoom()) });
    var replied = msg.replyTo && same(msg.replyTo.author, state.me.name);
    if (mentioned) {
      toast('<strong>' + esc(msg.author) + T('</strong> منشنك', '</strong> mentioned you'), T('شوف', 'View'), function () { scrollToMessage(msg.id); });
    } else if (replied) {
      toast('<strong>' + esc(msg.author) + T('</strong> رد عليك', '</strong> replied to you'), T('شوف', 'View'), function () { scrollToMessage(msg.id); });
    }
  }

  /* ---------------- whispers + burning messages ---------------- */

  function setBurnRoom(on) {
    state.burnRoom = !!on;
    var btn = $('#burnBtn');
    if (btn) btn.classList.toggle('on', state.burnRoom);
    /* the flame is off the bar now, so the only sign that the next message will
       burn is this chip. Without it a person arms burning from the menu, sees
       nothing, and sends a message they thought was ordinary. */
    var chip = $('#burnChip');
    if (chip) {
      var label = $('#burnLabel');
      if (label) label.textContent = T('الرسالة الجاية هتحترق', 'The next message burns');
      chip.hidden = !state.burnRoom;
    }
  }

  function setBurnDm(on) {
    state.burnDm = !!on;
    var btn = $('#dmBurnBtn');
    if (btn) btn.classList.toggle('on', state.burnDm);
  }

  function clearWhisper() {
    state.whisperTo = null;
    var chip = $('#whisperChip');
    if (chip) chip.hidden = true;
  }

  function openWhisperPicker() {
    if (!canWhisper()) return whisperRefused();
    var people = (state.accounts || []).filter(function (acc) {
      /* a whisper to the owner would never be answered, and his name is not
         offered anywhere a member picks a person */
      return state.me && !same(acc.name, state.me.name) && !isOwnerName(acc.name);
    });
    var root = $('#modalRoot');
    root.innerHTML =
      '<div class="modal-scrim" id="whScrim"><div class="modal">' +
      '<div class="modal-head"><h3>Whisper to one person</h3><button class="icon-btn" id="whClose" aria-label="' + T('إغلاق', 'Close') + '">✕</button></div>' +
      '<div class="modal-body">' +
      '<p class="hint">Only that person sees the words. Everyone else sees an empty bubble marked <strong>Whisper</strong>, with no names.</p>' +
      '<div class="fwd-list">' + (people.map(function (acc) {
        return '<button type="button" class="fwd-target" data-uid="' + esc(acc.uid || '') + '" data-name="' + esc(acc.name) + '">' + esc(acc.name) + '</button>';
      }).join('') || '<p class="hint">Nobody else is here yet.</p>') + '</div>' +
      '</div>' +
      '<div class="modal-foot"><button type="button" class="btn ghost" id="whCancel">Cancel</button></div>' +
      '</div></div>';
    var close = function () { root.innerHTML = ''; };
    root.querySelector('#whClose').addEventListener('click', close);
    root.querySelector('#whCancel').addEventListener('click', close);
    root.querySelector('#whScrim').addEventListener('click', function (ev) {
      var target = ev.target.closest('[data-uid]');
      if (!target) return;
      state.whisperTo = { uid: target.getAttribute('data-uid'), name: target.getAttribute('data-name') };
      $('#whisperWho').textContent = state.whisperTo.name;
      $('#whisperChip').hidden = false;
      close();
      var input = $('#input');
      if (input) input.focus();
    });
  }

  /* a burning message is visible to each person once. Opening it records the
     burn for that one reader and for nobody else; the message itself stays,
     hidden for whoever opened it, which is the only way the sender keeps their
     own copy. The sender and the owner are never burned, so a tap on theirs
     records nothing at all. */
  function openBurn(msg, convId) {
    if (!msg || !msg.burn) return;
    var me = state.me ? state.me.uid : '';
    if (!me) return;
    if (msg.burnedBy && msg.burnedBy[me]) return;
    /* nothing to open: the sender keeps what they sent, the owner keeps
       everything, and neither of them ever loses it */
    if (keepsBurn(msg)) return;
    state.burnReveal[msg.id] = Date.now();
    if (convId) renderDM(); else renderMessages({ keepScroll: true });
    state.backend.burnMessage(msg.id, convId || null).then(function () {
      setTimeout(function () {
        delete state.burnReveal[msg.id];
        if (convId) renderDM(); else renderMessages({ keepScroll: true });
      }, 5000);
    }).catch(function () {
      delete state.burnReveal[msg.id];
      if (convId) renderDM(); else renderMessages({ keepScroll: true });
    });
  }

  /* the two people a burn never touches: whoever sent the message, and the
     owner, who sees every message and never loses one */
  function keepsBurn(msg) {
    if (!state.me || !msg) return false;
    if (state.me.admin || isOwnerIdentity()) return true;
    return same(msg.author, state.me.name);
  }

  function burnState(msg) {
    var me = state.me ? state.me.uid : '';
    if (!msg.burn) return '';
    /* kept: the sender's own copy and the owner's view, drawn as a normal
       message, never sealed and never burned */
    if (keepsBurn(msg)) return 'kept';
    /* the one look. The burn is written the moment the card is tapped, and the
       snapshot that carries it lands within a heartbeat, so 'burned' has to
       wait for the reveal to end: otherwise the words were gone before the
       person could read them, and the message was never visible at all. */
    if (state.burnReveal[msg.id]) return 'open';
    if (msg.burnedBy && msg.burnedBy[me]) return 'burned';
    return 'sealed';
  }

  function isNearBottom() {
    var el = $('#messages');
    return el.scrollHeight - el.scrollTop - el.clientHeight < 160;
  }
  /* the same question for any chat: the room, a private thread, a user room */
  function nearBottom(el) {
    if (!el) return true;
    return el.scrollHeight - el.scrollTop - el.clientHeight < 160;
  }
  function pinToBottom(el) { if (el) el.scrollTop = el.scrollHeight; }
  function jumpLabel(count) {
    var many = window.NokvethI18n.t('msg.newMessages');
    var one = window.NokvethI18n.t('msg.newMessage');
    return count > 1 ? (count + ' ' + many) : one;
  }
  /* the private thread and a user room each carry their own small button,
     for the same reason the room has one: scrolled up, reading stays put */
  function showFeedJump(id, count) {
    var btn = document.getElementById(id);
    if (!btn) return;
    btn.textContent = jumpLabel(count);
    btn.hidden = false;
  }
  function hideFeedJump(id) {
    var btn = document.getElementById(id);
    if (btn) btn.hidden = true;
  }
  function showDmJump(count) { state.dmUnread = count; showFeedJump('dmJumpLatest', count); }
  function hideDmJump() { state.dmUnread = 0; hideFeedJump('dmJumpLatest'); }
  function showRoomJump(count) { state.roomUnread = count; showFeedJump('roomJumpLatest', count); }
  function hideRoomJump() { state.roomUnread = 0; hideFeedJump('roomJumpLatest'); }
  function scrollToBottom() {
    var el = $('#messages');
    el.scrollTop = el.scrollHeight;
    state.atBottom = true;
    hideJump();
  }
  function showJump(count) {
    var btn = $('#jumpLatest');
    if (!btn) return;
    /* the words come from the dictionary, with the number in front */
    btn.textContent = jumpLabel(count);
    btn.hidden = false;
  }
  function hideJump() {
    var btn = $('#jumpLatest');
    if (btn) btn.hidden = true;
    state.unread = 0;
  }

  /* **bold**, _italic_ and `code`, applied after the text is escaped, so no
     HTML from a message can ever reach the page */
  function formatText(text) {
    var html = String(text == null ? '' : text);
    /* a fenced block - ``` on a line of its own, the block, then ``` - is drawn
       in the monospace face with its spaces kept. A picture made of characters
       is nothing but its spacing: in the ordinary bubble font the columns walk
       apart and it stops being a picture. It goes first, so the inline code
       rule below cannot eat a fence and leave half a block behind. */
    html = html.replace(/```[ \t]*\n([\s\S]{1,19000}?)```/g, function (m, body) {
      return '<pre class="nk-code">' + body.replace(/\n$/, '') + '</pre>';
    });
    html = html.replace(/`([^`\n]{1,200})`/g, function (m, code) { return '<code>' + code + '</code>'; });
    html = html.replace(/\*\*([^*\n]{1,400})\*\*/g, function (m, bold) { return '<strong>' + bold + '</strong>'; });
    html = html.replace(/(^|[^\w_])_([^_\n]{1,400})_(?![\w_])/g, function (m, pre, ital) { return pre + '<em>' + ital + '</em>'; });
    return html;
  }

  /* a link the site shows has to be a link: underlined, in the site's red, and
     it opens where it points. The URLs are lifted out of the raw text first and
     put back at the very end, so nothing the renderer does afterwards (bold,
     italics, our own emoji, mention wrapping) can cut one in half. */
  function linkifyLift(text) {
    var urls = [];
    var out = String(text == null ? '' : text).replace(/https?:\/\/[^\s<>"']+/gi, function (m) {
      var trail = '';
      while (/[.,;:!?)\]]$/.test(m)) { trail = m.slice(-1) + trail; m = m.slice(0, -1); }
      if (!m) return trail;
      urls.push(m);
      return '\u0001' + (urls.length - 1) + '\u0001' + trail;
    });
    return { text: out, urls: urls };
  }

  function linkifyPutBack(html, urls) {
    if (!urls || !urls.length) return html;
    return String(html).replace(/\u0001(\d+)\u0001/g, function (m, i) {
      var u = urls[Number(i)];
      if (!u) return '';
      var href = esc(u);
      return '<a class="nk-link" href="' + href + '" target="_blank" rel="noopener noreferrer">' + href + '</a>';
    });
  }

  function highlightMentions(text) {
    var lifted = linkifyLift(text);
    var html = formatText(esc(lifted.text));
    /* a custom emoji is one private-use character in the text; the renderer is
       the only place that turns it into a picture */
    if (window.NokvethEmoji) html = window.NokvethEmoji.inject(html);
    var names = state.accounts.map(function (a) { return a.name; });
    if (state.me) names.push(state.me.name);
    Array.from(new Set(names)).forEach(function (name) {
      if (!name) return;
      html = html.replace(new RegExp('@' + escRe(esc(name)) + '(?![\\w])', 'gi'), function (match) {
        return '<span class="mention">' + match + '</span>';
      });
    });
    return linkifyPutBack(html, lifted.urls);
  }

  /* Every surface that shows a piece of a message outside .msg-text needs the
     same treatment the bubble gets. Our own emoji are private-use characters -
     U+E000..U+E0FF the set that ships, U+E100..U+F8FF the ones people make -
     and no font has a glyph for them: the renderer is what turns the character
     into the artwork. A standard emoji the system font is too old for is drawn
     from the same table, which is why this is the only place the conversion
     lives. The input is always raw text, never markup: esc() runs first and the
     renderer only ever replaces characters, so the same text rendered twice
     gives the same string, and nothing the .msg-text sweep already converted
     can be converted again here. */
  function emojiMarkup(html) {
    if (window.NOK_EMOJIFY) return window.NOK_EMOJIFY(html);
    /* the room's own scripts arrive on the first interaction; until then the
       custom set is the only renderer on the page */
    if (window.NokvethEmoji) return window.NokvethEmoji.inject(html);
    return html;
  }
  function emojiHtml(text) { return emojiMarkup(esc(text)); }

  /* Our own emoji are private-use characters that no font draws, and the pass
     that turns them into pictures lives in emoji-inline.js: it sweeps a bubble
     when the bubble is added, and again on an 800ms timer. The timer is what a
     message redrawn by a snapshot was waiting for - the bubble showed the bare
     character, which is an empty box, for up to a second, and then the artwork
     came back. The conversion here is the same one, run in the same task that
     writes the list, so there is no frame in which the character is bare.

     Text nodes only. The markup the renderer writes carries the same character
     in alt="", and a plain replace over the html would put an <img> inside an
     attribute and break the bubble. */
  var OWN_EMOJI = /[\u{E000}-\u{F8FF}]/u;
  var OWN_EMOJI_SKIP = { CODE: 1, PRE: 1, TEXTAREA: 1, SCRIPT: 1, STYLE: 1 };
  /* A block of characters is only a picture while it fits: one column more than
     the bubble holds and the last characters of every line are cut off, which
     is the whole shape gone. The face is therefore sized to the room the bubble
     actually has, per bubble, instead of one font size picked for the widest
     phone and left tiny everywhere else. */
  /* a turned phone, or a window dragged narrower, is a different amount of
     room and the face was sized for the old one. One refit after the resize
     settles, over everything on the page, so a picture is never left cut off by
     a rotation. */
  var fitTimer = 0;
  function refitSoon() {
    clearTimeout(fitTimer);
    fitTimer = setTimeout(function () { fitCode(document); }, 180);
  }
  if (typeof window !== 'undefined' && window.addEventListener) {
    window.addEventListener('resize', refitSoon);
    window.addEventListener('orientationchange', refitSoon);
  }

  function fitCode(root) {
    if (!root || !root.querySelectorAll) return;
    Array.prototype.forEach.call(root.querySelectorAll('pre.nk-code'), function (pre) {
      var lines = String(pre.textContent || '').split('\n');
      var cols = 0;
      for (var i = 0; i < lines.length && i < 4; i++) cols = Math.max(cols, lines[i].length);
      if (!cols) return;
      var host = pre.parentElement;
      var room = host ? host.clientWidth : 0;
      if (!room) return;
      /* a monospace cell is about six tenths of the font size across */
      var size = (room - 18) / (cols * 0.6);
      if (size > 12.5) size = 12.5;
      if (size < 3.6) size = 3.6;
      pre.style.fontSize = size.toFixed(2) + 'px';
      /* The picture is drawn on one assumption: a cell is twice as tall as it
         is wide, which is why render() halves the row count. A monospace face
         does not promise that ratio, and it changes with the size and with the
         phone's own font - so when the font grew to fill the row the cells got
         wider without getting taller, and the drawing came out stretched. The
         line height is set from the width the face actually draws here: one
         character across, two down. */
      var cell = 0;
      try {
        var firstLine = String(pre.textContent || '').split('\n')[0] || '';
        var node = pre.firstChild;
        if (node && node.nodeType === 3 && firstLine.length > 1) {
          var range = document.createRange();
          range.setStart(node, 0);
          range.setEnd(node, firstLine.length);
          cell = range.getBoundingClientRect().width / firstLine.length;
        }
      } catch (e) { cell = 0; }
      if (cell > 0.5) pre.style.lineHeight = (cell * 2).toFixed(2) + 'px';
      else pre.style.lineHeight = '';
    });
  }

  function ownEmojiNow(root) {
    if (!root || !root.querySelectorAll || !window.NOK_EMOJIFY) return 0;
    var done = 0;
    Array.prototype.forEach.call(root.querySelectorAll('.msg-text'), function (el) {
      var walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT, null);
      var nodes = [], node;
      while ((node = walker.nextNode())) {
        var par = node.parentNode;
        if (!par || par.nodeType !== 1) continue;
        if (OWN_EMOJI_SKIP[par.tagName]) continue;
        if (par.classList && (par.classList.contains('nkemo') || par.classList.contains('nke'))) continue;
        if (OWN_EMOJI.test(node.nodeValue || '')) nodes.push(node);
      }
      nodes.forEach(function (n) {
        var html = window.NOK_EMOJIFY(n.nodeValue);
        if (!html || html === n.nodeValue) return;
        var box = document.createElement('span');
        box.innerHTML = html;
        var frag = document.createDocumentFragment();
        while (box.firstChild) frag.appendChild(box.firstChild);
        n.parentNode.replaceChild(frag, n);
        done++;
      });
    });
    return done;
  }

  /* A notification is a line of the operating system's own text: no artwork
     there, and no font with our characters, so an own emoji travels as its
     name instead of arriving as an empty box on a lock screen. */
  function plainEmoji(text) {
    var str = String(text == null ? '' : text);
    if (!/[\u{E000}-\u{F8FF}]/u.test(str)) return str;
    var made = (window.NokvethEmoji && window.NokvethEmoji.list) || [];
    var builtin = window.NOK_CUSTOM || [];
    return str.replace(/[\u{E000}-\u{F8FF}]/gu, function (ch) {
      var hit = builtin.filter(function (e) { return e.code === ch; })[0] ||
        made.filter(function (e) { return e.char === ch || e.code === ch; })[0];
      if (!hit) return '';
      return ':' + (hit.id || hit.name || 'emoji') + ':';
    });
  }

  /* who a line names. The highlight and the notification must agree, so both
     ask the same question of the same list of names. */
  function mentionUids(text) {
    var body = String(text || '');
    if (!planAllows('mentions', 'free')) return [];
    if (body.indexOf('@') === -1) return [];
    var me = state.me && state.me.uid;
    var out = [];
    (state.accounts || []).forEach(function (acc) {
      if (!acc || !acc.uid || !acc.name || acc.uid === me) return;
      if (out.indexOf(acc.uid) !== -1) return;
      if (new RegExp('(^|[^\\w@])@' + escRe(acc.name) + '(?![\\w])', 'i').test(body)) out.push(acc.uid);
    });
    return out;
  }

  function mentionsMe(text) {
    if (!state.me || !state.me.name) return false;
    return new RegExp('(^|[^\\w@])@' + escRe(state.me.name) + '(?![\\w])', 'i').test(String(text || ''));
  }

  /* ---------------- what named me ---------------- */

  /* The last hundred lines that named me, kept on this device. A mention is a
     word in the text, not a field on the message, so nothing new is stored on
     the server and the rules did not have to change for it. */
  var MENTION_KEY = 'nokveth.mentions';
  var MENTION_SEEN = 'nokveth.mentions.seen';
  var MENTION_MAX = 100;

  function mentionLog() {
    try {
      var raw = JSON.parse(localStorage.getItem(MENTION_KEY) || '[]');
      return Array.isArray(raw) ? raw : [];
    } catch (e) { return []; }
  }

  function mentionSave(list) {
    try { localStorage.setItem(MENTION_KEY, JSON.stringify(list.slice(0, MENTION_MAX))); } catch (e) {}
    paintMentionBadge();
  }

  function rememberMention(msg, place, meta) {
    if (!msg || !msg.id) return;
    var list = mentionLog();
    for (var i = 0; i < list.length; i++) if (list[i].id === msg.id) return;
    list.unshift({
      id: msg.id,
      author: msg.author || '',
      text: snippet(msg.text, 160),
      at: msg.at || msg.createdAt || Date.now(),
      place: place || 'room',
      conv: (meta && meta.convId) || '',
      uid: (meta && meta.uid) || '',
      name: (meta && meta.name) || ''
    });
    mentionSave(list);
  }

  function mentionUnread() {
    var seen = 0;
    try { seen = Number(localStorage.getItem(MENTION_SEEN) || 0) || 0; } catch (e) {}
    return mentionLog().filter(function (r) { return (r.at || 0) > seen; }).length;
  }

  function paintMentionBadge() {
    var btn = $('#mentionsBtn');
    if (!btn) return;
    var n = mentionUnread();
    btn.classList.toggle('has-new', n > 0);
    btn.setAttribute('data-count', n > 9 ? '9+' : String(n));
  }

  function mentionWhen(at) {
    var d = new Date(at || Date.now());
    var today = new Date();
    var sameDay = d.toDateString() === today.toDateString();
    try {
      return d.toLocaleTimeString(localeTag(), { hour: '2-digit', minute: '2-digit' }) +
        (sameDay ? '' : ' · ' + d.toLocaleDateString(localeTag(), { day: 'numeric', month: 'short' }));
    } catch (e) { return ''; }
  }

  /* the index fills itself as lines arrive; this also reads what is already on
     screen, so the list is not empty the first time it is opened */
  function seedMentions() {
    var list = mentionLog();
    var have = {};
    list.forEach(function (r) { if (r && r.id) have[r.id] = true; });
    var me = (state.me && state.me.name) || '';
    var added = 0;
    var take = function (msgs, place, meta) {
      (msgs || []).forEach(function (m) {
        if (!m || m.deleted || !m.id || have[m.id] || !m.text) return;
        if (same(m.author, me) || !mentionsMe(m.text)) return;
        have[m.id] = true;
        list.push({
          id: m.id, author: m.author || '', text: snippet(m.text, 160),
          at: m.at || m.createdAt || Date.now(), place: place,
          conv: (meta && meta.convId) || '', uid: (meta && meta.uid) || '', name: (meta && meta.name) || ''
        });
        added++;
      });
    };
    take(state.messages, 'room');
    if (state.dm && state.dm.open) {
      take(state.dm.messages, 'dm', { convId: state.dm.convId, uid: state.dm.uid, name: state.dm.name });
    }
    if (!added) return;
    list.sort(function (a, b) { return (b.at || 0) - (a.at || 0); });
    mentionSave(list);
  }

  function openMentions() {
    if (!planAllows('mentions', 'free')) return lockToast(planNeed('mentions') || 'pro');
    seedMentions();
    var rows = mentionLog();
    try { localStorage.setItem(MENTION_SEEN, String(Date.now())); } catch (e) {}
    paintMentionBadge();
    var root = $('#modalRoot');
    root.innerHTML =
      '<div class="modal-scrim" id="mntScrim"><div class="modal">' +
      '<div class="modal-head"><h3>' + (ar() ? 'اللي عملوا لك إشارة' : 'Mentions') + '</h3>' +
      '<button class="icon-btn" id="mntClose" aria-label="' + T('إغلاق', 'Close') + '">✕</button></div>' +
      '<div class="modal-body">' +
      (rows.length ? rows.map(function (r) {
        return '<button type="button" class="mention-row" data-id="' + esc(r.id) + '" data-place="' + esc(r.place) + '"' +
          ' data-conv="' + esc(r.conv || '') + '" data-uid="' + esc(r.uid || '') + '" data-name="' + esc(r.name || '') + '">' +
          '<span class="mention-who">' + esc(r.author || '?') + '</span>' +
          '<span class="mention-what">' + esc(r.text || '') + '</span>' +
          '<span class="mention-when">' + esc(mentionWhen(r.at)) + '</span>' +
        '</button>';
      }).join('') : '<p class="hint">' + (ar() ? 'مفيش إشارات لسه.' : 'No mentions yet.') + '</p>') +
      '</div></div></div>';
    root.hidden = false;
    var close = function () { root.hidden = true; root.innerHTML = ''; };
    $('#mntClose').addEventListener('click', close);
    $('#mntScrim').addEventListener('click', function (ev) { if (ev.target.id === 'mntScrim') close(); });
    $$('.mention-row', root).forEach(function (btn) {
      btn.addEventListener('click', function () {
        var id = btn.getAttribute('data-id');
        var place = btn.getAttribute('data-place');
        close();
        if (place === 'dm') openDmAndJump(btn.getAttribute('data-conv'), btn.getAttribute('data-uid'), btn.getAttribute('data-name'), id);
        else scrollToMessage(id);
      });
    });
  }

  function snippet(text, limit) {
    /* a poll is stored as a marked line list; every preview of it (the room
       list, the private list, a reply quote) reads as the question instead of
       the marker and the dashes */
    var raw = String(text || '');
    var poll = parsePoll(raw);
    var clean = (poll ? (ar() ? 'استطلاع: ' : 'Poll: ') + poll.question : raw)
      .replace(/\s+/g, ' ').trim();
    if (!clean) return '';
    return clean.length > (limit || 90) ? clean.slice(0, limit || 90) + '…' : clean;
  }

  /* Cloudinary stores a recording as webm, which iPhone Safari cannot play.
     Asking for an mp3 rendition gives one file that plays everywhere. */
  /* one player at a time: play, pause, resume, and carry on to the next voice
     note in the same list when one finishes */
  var voiceAudio = null, voiceBtn = null;

  function resetVoiceButton() {
    if (voiceBtn) {
      voiceBtn.innerHTML = ICON.play;
      var card = voiceBtn.closest('.voice-card');
      if (card) card.classList.remove('playing');
    }
    voiceBtn = null;
    voiceAudio = null;
  }

  function stopVoice() {
    if (voiceAudio) { try { voiceAudio.pause(); } catch (e) {} }
    resetVoiceButton();
  }

  function playVoice(btn) {
    var card = btn.closest('.voice-card');
    if (!card) return;
    var src = card.getAttribute('data-audio');
    if (!src) return toast(T('الفويس نوت دي مفيهاش صوت.', 'This voice note has no audio attached.'));

    /* same button again: pause or resume instead of starting a second copy */
    if (voiceBtn === btn && voiceAudio) {
      if (voiceAudio.paused) {
        voiceAudio.play().catch(function () { toast(T('مش قادر أشغّل الفويس نوت.', 'Could not play that voice note.')); });
        btn.innerHTML = ICON.pause;
        card.classList.add('playing');
      } else {
        voiceAudio.pause();
        btn.innerHTML = ICON.play;
        card.classList.remove('playing');
      }
      return;
    }

    stopVoice();
    var audio = new Audio(src);
    audio.preload = 'auto';
    voiceAudio = audio;
    voiceBtn = btn;
    btn.innerHTML = ICON.pause;
    card.classList.add('playing');

    audio.addEventListener('loadedmetadata', function () {
      var dur = card.querySelector('.voice-dur');
      if (dur && isFinite(audio.duration) && audio.duration > 0) dur.textContent = formatDur(audio.duration);
    });
    audio.addEventListener('ended', function () {
      card.classList.remove('playing');
      btn.innerHTML = ICON.play;
      voiceAudio = null;
      voiceBtn = null;
      playNextVoice(card);
    });
    audio.addEventListener('error', function () {
      resetVoiceButton();
      var fallback = card.getAttribute('data-original');
      if (fallback && src !== fallback) {
        card.setAttribute('data-audio', fallback);
        return toast(T('مش قادر أشغّل الفويس نوت هنا. دوس تشغيل تاني.', 'Could not play that voice note here. Tap play again.'));
      }
      toast(T('المتصفح ده مش بيشغّل الفويس نوت دي.', 'This browser cannot play that voice note.'));
    });
    audio.play().catch(function () {
      resetVoiceButton();
      toast(T('مش قادر أشغّل الفويس نوت.', 'Could not play that voice note.'));
    });
  }

  function playNextVoice(card) {
    var list = card.closest('#messageList, #dmList');
    if (!list) return;
    var cards = $$('.voice-card', list);
    var i = cards.indexOf(card);
    if (i === -1 || i + 1 >= cards.length) return;
    var next = cards[i + 1].querySelector('.voice-play');
    if (next) playVoice(next);
  }

  function playableAudioUrl(url) {
    if (!url) return url;
    if (url.indexOf('/video/upload/') !== -1 && url.indexOf('/video/upload/f_') === -1) {
      return url.replace('/video/upload/', '/video/upload/f_mp3/');
    }
    return url;
  }

  /* a light thumbnail; the full file is what the viewer opens */
  function imageThumbUrl(url) {
    if (!url) return '';
    if (url.indexOf('/image/upload/') !== -1 && url.indexOf('/image/upload/w_') === -1) {
      return url.replace('/image/upload/', '/image/upload/w_640,c_limit,q_auto/');
    }
    return url;
  }

  function openLightbox(url, alt, kind) {
    var box = $('#lightbox');
    if (!box) return;
    var img = $('#lightboxImg');
    var video = $('#lightboxVideo');
    var isVideo = kind === 'video' || /\.(mp4|webm|mov|m4v)(\?|$)/i.test(String(url || ''));
    if (isVideo) {
      img.hidden = true;
      img.removeAttribute('src');
      if (video) {
        video.hidden = false;
        video.src = url;
        var p = video.play();
        if (p && p.catch) p.catch(function () {});
      }
      box.classList.add('is-video');
    } else {
      if (video) {
        video.hidden = true;
        try { video.pause(); } catch (e) {}
        video.removeAttribute('src');
      }
      img.hidden = false;
      img.src = url;
      img.alt = alt || 'Image';
      img.style.transform = 'scale(1) translate(0px, 0px)';
      box.classList.remove('is-video');
    }
    $('#lightboxSave').href = url;
    $('#lightboxSave').setAttribute('download', (alt || 'file').slice(0, 60));
    box.hidden = false;
    document.body.classList.add('lightbox-open');
  }

  function closeLightbox() {
    var box = $('#lightbox');
    if (!box) return;
    box.hidden = true;
    $('#lightboxImg').removeAttribute('src');
    var video = $('#lightboxVideo');
    if (video) {
      try { video.pause(); } catch (e) {}
      video.removeAttribute('src');
      video.hidden = true;
    }
    box.classList.remove('is-video');
    document.body.classList.remove('lightbox-open');
  }

  function forwardedHtml(msg) {
    var f = msg && msg.forwardedFrom;
    if (!f) return '';
    /* who wrote it is not carried across: a forwarded line never names anybody */
    return '<div class="forwarded-line">' + ICON.forward + '<span>Forwarded</span></div>';
  }

  /* A video sticker plays by itself, muted and looping, for everybody in the
     room at once: sound on that would be every clip in the room talking over
     the others. A tap is one person asking for this one, so it gets its sound -
     and the picture starts again at frame zero, because sound that begins
     wherever the loop happened to be is sound out of step with the picture.
     When the clip ends it goes back to the quiet loop it was. */
  function tapStickerVideo(v) {
    if (!v) return;
    try { v.pause(); } catch (e) {}
    try { v.currentTime = 0; } catch (e) {}
    v.loop = false;
    v.muted = false;
    try { v.volume = 1; } catch (e) {}
    var p = v.play();
    if (p && p.catch) p.catch(function () {});
    if (!v.__nkTapWired) {
      v.__nkTapWired = true;
      v.addEventListener('ended', function () {
        v.muted = true;
        v.loop = true;
        try { v.currentTime = 0; } catch (e) {}
        var q = v.play();
        if (q && q.catch) q.catch(function () {});
      });
    }
  }

  function mediaHtml(msg, url) {
    var media = msg.media;
    if (!media) return '';
    if (media.kind === 'sticker') {
      var stickerVideo = /^video\//i.test(media.type || '');
      return '<div class="msg-media">' + (url
        ? (stickerVideo
          ? '<video class="sticker-video" src="' + esc(url) + '" autoplay loop muted playsinline' +
            (media.width && media.height
              ? ' width="' + esc(String(media.width)) + '" height="' + esc(String(media.height)) + '"'
              : '') +
            ' data-name="' + esc(media.name || 'sticker') + '" aria-label="' + esc(media.name || 'sticker') + '"></video>'
          : '<img class="sticker-img" src="' + esc(url) + '" alt="' + esc(media.name || 'sticker') + '">')
        : '<div class="file-card"><span class="fi">' + ICON.sticker + '</span><div><div class="fname">Sticker</div><div class="fsize">Unavailable</div></div></div>') + '</div>';
    }
    if (media.kind === 'image') {
      return '<div class="msg-media">' + (url
        ? '<div class="media-frame" data-full="' + esc(url) + '" data-kind="image">' +
          '<img class="chat-img" src="' + esc(imageThumbUrl(url)) + '" data-full="' + esc(url) + '" alt="' + esc(media.name || 'image') + '" loading="lazy">' +
          '<span class="media-open" aria-hidden="true">' + ICON.expand + '</span></div>'
        : '<div class="file-card"><span class="fi">' + ICON.image + '</span><div><div class="fname">' + esc(media.name || 'image') + '</div><div class="fsize">Image unavailable</div></div></div>') + '</div>';
    }
    if (media.kind === 'video') {
      var M = window.NokvethMedia;
      var play = M ? M.playUrl(url) : url;
      var poster = M ? M.posterUrl(url) : '';
      return '<div class="msg-media">' + (url
        ? '<div class="video-card"><div class="video-frame">' +
          /* the card carries a still and a play mark; the real controls are
             ours, and they live in the player that opens on a tap */
          '<video class="chat-video" preload="metadata" playsinline' +
          (poster ? ' poster="' + esc(poster) + '"' : '') +
          ' data-name="' + esc(media.name || 'video') + '" data-original="' + esc(url || '') + '"' +
          ' src="' + esc(play) + '"></video>' +
          '<span class="video-play" aria-hidden="true">' + ICON.play + '</span>' +
          '<button type="button" class="media-open video-open" data-full="' + esc(url) + '" data-kind="video" aria-label="' + T('افتح الفيديو على الشاشة الكبيرة', 'Open the video full screen') + '" title="' + T('شاشة كبيرة', 'Full screen') + '">' + ICON.expand + '</button></div>' +
          '<a class="video-original" href="' + esc(url) + '" target="_blank" rel="noopener">Original</a></div>'
        : '<div class="file-card"><span class="fi">' + ICON.video + '</span><div><div class="fname">' + esc(media.name || 'video') + '</div><div class="fsize">Video unavailable</div></div></div>') + '</div>';
    }
    if (media.kind === 'audio') {
      var bars = '';
      var seedNum = 0;
      for (var i = 0; i < 26; i++) {
        seedNum = (seedNum * 9301 + 49297 + (media.name || '').length * (i + 3)) % 233280;
        var h = 5 + Math.round((seedNum / 233280) * 15);
        bars += '<i style="height:' + h + 'px"></i>';
      }
      var transcript = media.transcript
        ? '<div class="voice-text"><button type="button" class="voice-text-btn" data-transcript="1">' +
            esc(window.NokvethI18n.t('rec.transcript')) + '</button>' +
            '<p class="voice-text-body" hidden dir="auto">' + esc(media.transcript) + '</p></div>'
        : '';
      return '<div class="msg-media"><div class="voice-card" data-audio="' + esc(playableAudioUrl(url) || '') + '" data-original="' + esc(url || '') + '">' +
        '<button type="button" class="voice-play" aria-label="' + T('اسمع الفويس نوت', 'Play the voice note') + '">' + ICON.play + '</button>' +
        '<span class="wave">' + bars + '</span>' +
        '<span class="voice-dur">' + formatDur(media.duration || 0) + '</span></div>' + transcript + '</div>';
    }
    var inner = '<span class="fi">' + ICON.file + '</span><div><div class="fname">' + esc(media.name || 'file') + '</div>' +
      '<div class="fsize">' + esc(formatBytes(media.size)) + '</div></div>';
    return '<div class="msg-media">' + (url
      ? '<a class="file-card" href="' + esc(url) + '" download="' + esc(media.name || 'file') + '" target="_blank" rel="noopener">' + inner + '</a>'
      : '<span class="file-card">' + inner + '</span>') + '</div>';
  }

  function isOwnerName(name) { return same(name, OWNER); }

  /* a message that is only a picture or a video gets more room than a line of
     text: nothing is shrunk to a thumbnail, and nothing is cropped */
  function mediaOnly(msg) {
    var media = msg && msg.media;
    if (!media) return '';
    if (media.kind !== 'image' && media.kind !== 'video') return '';
    if (msg.text && String(msg.text).trim()) return '';
    if (msg.replyTo) return '';
    return ' media-only';
  }

  function hexToRgba(hex, alpha) {
    var h = String(hex || '').replace('#', '');
    if (h.length === 3) h = h[0] + h[0] + h[1] + h[1] + h[2] + h[2];
    var n = parseInt(h, 16);
    if (isNaN(n)) return 'rgba(0,0,0,' + alpha + ')';
    return 'rgba(' + ((n >> 16) & 255) + ',' + ((n >> 8) & 255) + ',' + (n & 255) + ',' + alpha + ')';
  }

  /* the colour a name is drawn in: the account's own pick, the owner's red, or
     the palette slot the name hashes to. One function answers for the name and
     for the box beside it, so the two can never disagree. */
  /* A stored colour is the member's choice and stays as it is; what we draw
     with is that colour lifted until it reads on the surface behind it. On the
     room's #08080a, #475569 sat at 2.64:1 and #2563eb at 3.87:1 - under the
     4.5 a 13px line needs - so the name was there but not readable. Same hue,
     same saturation, only lightness moves, and only as far as it has to. */
  function relLum(r, g, b) {
    var c = [r, g, b].map(function (v) {
      v = v / 255;
      return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4);
    });
    return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
  }

  function hexRgb(hex) {
    var h = String(hex || '').replace('#', '');
    if (h.length === 3) h = h[0] + h[0] + h[1] + h[1] + h[2] + h[2];
    if (!/^[0-9a-fA-F]{6}$/.test(h)) return null;
    var n = parseInt(h, 16);
    return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
  }

  function contrastOver(rgb, bgL) {
    if (!rgb) return 0;
    var l = relLum(rgb[0], rgb[1], rgb[2]);
    return (Math.max(l, bgL) + 0.05) / (Math.min(l, bgL) + 0.05);
  }

  /* the surface the room is drawn on right now, so the lift follows the theme:
     on a light theme the same colour has to go darker, not lighter */
  function roomBgLum() {
    try {
      var raw = getComputedStyle(document.body).backgroundColor || '';
      var m = raw.match(/rgba?\(([^)]+)\)/);
      if (!m) return relLum(8, 8, 10);
      var parts = m[1].split(',').map(function (v) { return parseFloat(v); });
      if (parts.length > 3 && parts[3] === 0) return relLum(8, 8, 10);
      return relLum(parts[0], parts[1], parts[2]);
    } catch (e) { return relLum(8, 8, 10); }
  }

  function hslToHex(h, s, l) {
    h = ((h % 360) + 360) % 360; s = Math.min(1, Math.max(0, s)); l = Math.min(1, Math.max(0, l));
    var c = (1 - Math.abs(2 * l - 1)) * s;
    var x = c * (1 - Math.abs(((h / 60) % 2) - 1));
    var m = l - c / 2;
    var rgb = h < 60 ? [c, x, 0] : h < 120 ? [x, c, 0] : h < 180 ? [0, c, x]
      : h < 240 ? [0, x, c] : h < 300 ? [x, 0, c] : [c, 0, x];
    return '#' + rgb.map(function (v) {
      var n = Math.round((v + m) * 255);
      return (n < 16 ? '0' : '') + n.toString(16);
    }).join('');
  }

  function liftForReading(hex) {
    var rgb = hexRgb(hex);
    if (!rgb) return hex;
    var bgL = roomBgLum();
    if (contrastOver(rgb, bgL) >= 4.5) return hex;
    var hsl = colourHsl(hex);
    if (!hsl) return hex;
    var h = hsl.h, s = hsl.s / 100, l = hsl.l / 100;
    var up = bgL < 0.5;
    for (var i = 0; i < 70; i++) {
      l += up ? 0.014 : -0.014;
      if (l >= 0.97 || l <= 0.05) break;
      var cand = hslToHex(h, s, l);
      if (contrastOver(hexRgb(cand), bgL) >= 4.6) return cand;
    }
    return hslToHex(h, s, l);
  }

  function colourHexFor(name) {
    var hex = colourOf(name);
    if (hex) return liftForReading(hex);
    var list = (state.backend && state.backend.colours) || ['#64748b'];
    var str = String(name || '');
    var sum = 0;
    for (var i = 0; i < str.length; i++) sum = (sum * 31 + str.charCodeAt(i)) % 99991;
    return liftForReading(list[sum % list.length] || '#64748b');
  }

  /* a hex colour as hue/saturation/lightness, the shape the avatar needs to
     tint its background and lift the letter clear of that tint */
  function colourHsl(hex) {
    var h = String(hex || '').replace('#', '');
    if (h.length === 3) h = h[0] + h[0] + h[1] + h[1] + h[2] + h[2];
    if (!/^[0-9a-fA-F]{6}$/.test(h)) return null;
    var n = parseInt(h, 16);
    var r = ((n >> 16) & 255) / 255, g = ((n >> 8) & 255) / 255, b = (n & 255) / 255;
    var max = Math.max(r, g, b), min = Math.min(r, g, b);
    var l = (max + min) / 2, d = max - min, sat = 0, hue = 0;
    if (d) {
      sat = l > 0.5 ? d / (2 - max - min) : d / (max + min);
      if (max === r) hue = (g - b) / d + (g < b ? 6 : 0);
      else if (max === g) hue = (b - r) / d + 2;
      else hue = (r - g) / d + 4;
      hue *= 60;
    }
    return { h: Math.round(hue), s: Math.round(sat * 100), l: Math.round(l * 100) };
  }

  /* the colour an account picked; the owner is always red */
  function colourOf(name) {
    var found = state.accounts.filter(function (a) { return same(a.name, name); })[0];
    /* the colour ends up inside a style attribute, so only a plain hex value
       is ever let through; anything else falls back to the palette below */
    if (found && found.colour && /^#[0-9a-fA-F]{6}$/.test(found.colour)) return found.colour;
    if (isOwnerName(name)) return (state.backend && state.backend.ownerColour) || '#e11d2e';
    return '';
  }

  function colourVars(name) {
    /* the owner's colour is red everywhere, in the footer, the messages and
       every list, whatever a stored colour says */
    if (isOwnerName(name)) {
      var red = '#e11d2e';
      return '--mc:' + red + ';--mcs:' + hexToRgba(red, 0.15) + ';--mcl:' + hexToRgba(red, 0.5);
    }
    var hex = colourHexFor(name);
    return '--mc:' + hex + ';--mcs:' + hexToRgba(hex, 0.15) + ';--mcl:' + hexToRgba(hex, 0.5);
  }

  function nameForUid(uid) {
    var found = state.accounts.filter(function (a) { return a.uid === uid; })[0];
    return found ? found.name : '';
  }

  /* the names under a poll option: only the ones the page can actually name.
     A uid that no longer resolves to an account is left out rather than shown
     as a string of letters, and the count beside it stays the truth. */
  function pollVoterNames(list) {
    return (list || []).map(function (entry) {
      var byUid = nameForUid(entry);
      if (byUid) return byUid;
      var byName = state.accounts.filter(function (acc) { return same(acc.name, entry); })[0];
      return byName ? byName.name : '';
    }).filter(Boolean);
  }

  function reactorNames(list) {
    return (list || []).map(function (entry) {
      var byUid = nameForUid(entry);
      if (byUid) return byUid;
      var byName = state.accounts.filter(function (acc) { return same(acc.name, entry); })[0];
      if (byName) return byName.name;
      return entry;
    });
  }

  function seenNames(msg) {
    var seen = msg.seen || {};
    return Object.keys(seen).map(function (uid) {
      /* a reactor whose account is gone still counts: the row holds a uid, and
         the panel says so in the page's own language */
      return nameForUid(uid) || (ar() ? 'حساب محذوف' : 'Deleted account');
    }).filter(function (n) {
      return n && !isOwnerName(n);
    });
  }

  function whisperContent(msg) {
    return state.whisperCache[msg.id] || null;
  }

  /* a whisper's words are fetched once, only for the two people allowed to
     see them; everybody else gets nothing but the word "Whisper" */
  function fetchWhisper(msg) {
    if (!msg.whisper || whisperContent(msg)) return Promise.resolve(null);
    var me = state.me || {};
    /* I am the one it was written for: the document is named after me */
    var forMe = !!(me.uid && state.backend.getWhisper);
    var mine = msg.uid === me.uid;
    if (!forMe && !mine) return Promise.resolve(null);
    var read = mine && state.backend.listWhisper
      ? state.backend.listWhisper(msg.id)
      : state.backend.getWhisper(msg.id, me.uid);
    return read.then(function (secret) {
      state.whisperCache[msg.id] = secret || { missing: true, text: '', media: null };
      return secret;
    });
  }

  function whisperLoading(msg, mine) {
    return '<article class="msg whisper' + (mine ? ' mine' : '') + '" data-id="' + esc(msg.id) + '">' +
      avatarTag(msg.author, msg.uid) +
      '<div class="msg-body">' +
      '<div class="msg-head"><span class="name">' + esc(authorLabel(msg.author, msg.uid)) + '</span>' +
      '<time>' + esc(formatTime(msg.createdAt)) + '</time></div>' +
      '<div class="bubble whisper-bubble"><div class="burn-note">Whisper</div></div>' +
      '</div></article>';
  }

  /* ---------------- a reaction, once, big ---------------- */

  /* A reaction is small by design, but the moment it lands it deserves to be
     seen: one emoji grows over the screen for a moment and settles back into
     the little chip it really is. Only one at a time - a burst of reactions
     must not turn the room into a slot machine - and never my own tap, which
     I already know about. */
  var reactSeen = {};

  /* Reactions moved out of the message document and into one small document
     each under reacts/. A write to a message now costs more than the rules
     engine will evaluate (the update chain grew past 1000 expressions), so the
     reaction write lives on a path of its own with a rule of four lines. What a
     message already carries is the older copy: both are shown, so nothing that
     was there before disappears. */
  function reactsOf(m) {
    var own = (m && m.reactions) || {};
    var extra = (m && state.reacts && state.reacts[m.id]) || null;
    if (!extra) return own;
    var out = {};
    var keys = {};
    Object.keys(own).forEach(function (k) { keys[k] = 1; });
    Object.keys(extra).forEach(function (k) { keys[k] = 1; });
    Object.keys(keys).forEach(function (k) {
      var list = (own[k] || []).slice();
      (extra[k] || []).forEach(function (x) { if (list.indexOf(x) === -1) list.push(x); });
      if (list.length) out[k] = list;
    });
    return out;
  }
  var bigReactBusy = false;

  function bigReaction(emoji) {
    if (!emoji || bigReactBusy) return;
    if (!planAllows('bigReaction', 'free')) return;
    if (document.documentElement.classList.contains('reduce-motion')) return;
    var el = document.createElement('div');
    el.className = 'big-reaction';
    el.textContent = emoji;
    el.setAttribute('aria-hidden', 'true');
    document.body.appendChild(el);
    bigReactBusy = true;
    setTimeout(function () {
      el.classList.add('leaving');
      setTimeout(function () {
        if (el.parentNode) el.parentNode.removeChild(el);
        bigReactBusy = false;
      }, 230);
    }, 620);
  }

  function watchReactions(list) {
    var me = (state.me && state.me.name) || '';
    (list || []).forEach(function (m) {
      if (!m || !m.id) return;
      var now = {};
      var reactions = reactsOf(m);
      Object.keys(reactions).forEach(function (e) { now[e] = (reactions[e] || []).length; });
      var prev = reactSeen[m.id];
      if (prev) {
        Object.keys(now).forEach(function (e) {
          if (now[e] <= (prev[e] || 0)) return;
          var people = reactions[e] || [];
          var last = people[people.length - 1];
          if (last && !same(last, me)) bigReaction(e);
        });
      }
      reactSeen[m.id] = now;
    });
  }

  /* ---------------- a poll in the room ---------------- */

  /* A poll is a message, and a vote is a reaction. That is not a shortcut: the
     room's rules accept exactly these six emoji as reaction keys and exactly
     these keys on a message, so a poll built this way needs no rules deploy
     and no new collection, and "who voted for what" is answered by the
     reaction lists that already exist. The price is six options, which is
     what the composer offers. */
  var POLL_MARK = '[poll]';
  var POLL_MAX = 6;

  function parsePoll(text) {
    var body = String(text || '');
    if (body.indexOf(POLL_MARK) !== 0) return null;
    var lines = body.split('\n').map(function (l) { return l.trim(); });
    var question = lines[0].slice(POLL_MARK.length).trim();
    var options = lines.slice(1)
      .filter(function (l) { return /^[-•]\s*\S/.test(l); })
      .map(function (l) { return l.replace(/^[-•]\s*/, '').slice(0, 90); })
      .filter(Boolean)
      .slice(0, POLL_MAX);
    if (!question || options.length < 2) return null;
    return { question: question, options: options };
  }

  /* A vote is kept as the voter's uid in the main room and as the voter's name
     in a room's own messages, so both spellings of "me" are checked. Without
     the uid the card cannot tell that you already voted, and a second tap on
     another option would add a second vote instead of moving the one you have. */
  function pollVoteOf(reactions, who) {
    var found = -1;
    var uid = (state.me && state.me.uid) || '';
    EMOJIS.forEach(function (e, i) {
      if ((reactions[e] || []).some(function (n) {
        return same(n, who) || (uid && same(n, uid));
      })) found = i;
    });
    return found;
  }

  function pollHtml(msg, place) {
    var poll = parsePoll(msg.text);
    if (!poll) return '';
    /* a vote is stored as the voter's uid, the same as every other reaction */
    var me = (state.me && state.me.uid) || '';
    var reactions = reactsOf(msg);
    var mine = pollVoteOf(reactions, me);
    var total = 0;
    poll.options.forEach(function (label, i) { total += (reactions[EMOJIS[i]] || []).length; });
    var rows = poll.options.map(function (label, i) {
      var emoji = EMOJIS[i];
      var voters = reactions[emoji] || [];
      var isMine = i === mine;
      /* the bar behind each option is that option's share of the votes, so the
         result reads at a glance without counting numbers */
      var share = total ? Math.round(voters.length * 100 / total) : 0;
      return '<button type="button" class="poll-opt' + (isMine ? ' mine' : '') + '"' +
          ' data-poll="' + i + '" data-id="' + esc(msg.id) + '" data-place="' + esc(place) + '"' +
          ' style="--share:' + share + '%"' +
          ' aria-pressed="' + (isMine ? 'true' : 'false') + '">' +
        '<span class="poll-face" aria-hidden="true">' + esc(emoji) + '</span>' +
        '<span class="poll-label">' + esc(label) + '</span>' +
        '<span class="poll-count">' + voters.length + '</span>' +
        '<span class="poll-who">' + (voters.length ? esc(pollVoterNames(voters).join(' · ')) : '') + '</span>' +
      '</button>';
    }).join('');
    var tally = total
      ? (ar() ? (total === 1 ? 'صوت واحد' : total + ' أصوات') : (total === 1 ? '1 vote' : total + ' votes'))
      : (ar() ? 'لسه محدش صوّت' : 'No votes yet');
    return '<div class="poll" data-id="' + esc(msg.id) + '">' +
      '<div class="poll-q">' + esc(poll.question) + '</div>' +
      '<div class="poll-opts">' + rows + '</div>' +
      '<div class="poll-foot"><span class="poll-total">' + esc(tally) + '</span>' +
        '<span class="poll-hint">' + (ar() ? 'دوس على اختيارك، وتقدر تغيّره' : 'Tap an option, and you can change it') + '</span>' +
      '</div>' +
    '</div>';
  }

  function castVote(id, index, place) {
    var list = place === 'room' ? (state.room.messages || []) : (state.messages || []);
    var msg = list.filter(function (m) { return m.id === id; })[0];
    if (!msg) return;
    if (place === 'room') {
      if (!roomPerm(state.room.data, 'reactions')) return toast(ar() ? 'مش مسموح لك تصوّت في الروم دي.' : T('مش مسموح لك تصوّت في الروم ده.', 'You cannot vote in this room.'));
    } else if (!can('reactions')) {
      return permRefused('Reactions');
    }
    var target = EMOJIS[index];
    if (!target) return;
    var me = (state.me && state.me.uid) || '';
    var now = pollVoteOf(reactsOf(msg), me);
    var set = place === 'room'
      ? function (emoji) { return state.backend.setRoomReaction(state.room.id, id, emoji); }
      : function (emoji) { return state.backend.setReaction(id, emoji); };
    var work = Promise.resolve();
    if (now === index) {
      work = set(target);                        /* the same option again takes the vote back */
    } else {
      if (now >= 0) work = work.then(function () { return set(EMOJIS[now]); });
      work = work.then(function () { return set(target); });
    }
    work.catch(function (err) { toast(esc(friendlyError(err) || T('مش قادر أحفظ تصويتك.', 'Could not save your vote.'))); });
  }

  function postPoll(text, place) {
    if (place === 'room') {
      var roomInput = $('#roomInput');
      if (!roomInput) return;
      roomInput.value = text;
      roomSend();
    } else {
      var input = $('#input');
      if (!input) return;
      input.value = text;
      sendMessage();
    }
  }

  function pollOptionRow(i) {
    return '<label class="poll-row"><span class="poll-face" aria-hidden="true">' + esc(EMOJIS[i] || '•') + '</span>' +
      '<input class="poll-input" data-opt="' + i + '" maxlength="90" autocomplete="off" placeholder="' +
      (ar() ? 'اختيار ' + (i + 1) : 'Option ' + (i + 1)) + '"></label>';
  }

  function openPollComposer(place) {
    if (!planAllows('polls', 'free')) return lockToast(planNeed('polls') || 'pro');
    var root = $('#modalRoot');
    var count = 2;
    var draw = function () {
      var rows = '';
      for (var i = 0; i < count; i++) rows += pollOptionRow(i);
      root.innerHTML =
        '<div class="modal-scrim" id="pollScrim"><div class="modal">' +
        '<div class="modal-head"><h3>' + (ar() ? 'استطلاع جديد' : 'New poll') + '</h3>' +
        '<button class="icon-btn" id="pollClose" aria-label="' + T('إغلاق', 'Close') + '">✕</button></div>' +
        '<div class="modal-body">' +
        '<div class="field"><label for="pollQ">' + (ar() ? 'السؤال' : 'Question') + '</label>' +
        '<input id="pollQ" maxlength="140" autocomplete="off" placeholder="' + (ar() ? 'تسأل عن إيه؟' : 'What do you want to ask?') + '"></div>' +
        '<div class="field"><label>' + (ar() ? 'الاختيارات' : 'Options') + '</label>' +
        '<div id="pollRows">' + rows + '</div>' +
        (count < POLL_MAX ? '<button type="button" class="btn ghost" id="pollAdd">+ ' + (ar() ? 'اختيار' : 'Option') + '</button>' : '') +
        '</div>' +
        '<button type="button" class="btn primary" id="pollMake" style="width:100%">' + (ar() ? 'انشر الاستطلاع' : 'Post the poll') + '</button>' +
        '</div></div></div>';
      root.hidden = false;
      $('#pollClose').addEventListener('click', function () { root.hidden = true; root.innerHTML = ''; });
      $('#pollScrim').addEventListener('click', function (ev) { if (ev.target.id === 'pollScrim') { root.hidden = true; root.innerHTML = ''; } });
      var add = $('#pollAdd');
      if (add) add.addEventListener('click', function () { count += 1; draw(); });
      $('#pollMake').addEventListener('click', function () {
        var question = ($('#pollQ').value || '').trim();
        var options = [];
        $$('#pollRows .poll-input').forEach(function (inp) {
          var v = (inp.value || '').trim();
          if (v) options.push(v);
        });
        if (question.length < 3) return toast(ar() ? 'اكتب سؤال الأول.' : T('اكتب السؤال الأول.', 'Write the question first.'));
        if (options.length < 2) return toast(ar() ? 'محتاج اختيارين على الأقل.' : T('التصويت محتاج اختيارين على الأقل.', 'A poll needs at least two options.'));
        var text = POLL_MARK + ' ' + question.slice(0, 140) + '\n' + options.map(function (o) { return '- ' + o.slice(0, 90); }).join('\n');
        root.hidden = true;
        root.innerHTML = '';
        postPoll(text, place);
      });
      var q = $('#pollQ');
      if (q) q.focus();
    };
    draw();
  }

  /* ---------------- watch together ---------------- */

  /* A video stays a link: nothing is downloaded and nothing is stored but the
     address the person pasted. What plays is the provider's own frame, or the
     file itself in a plain <video>, and both are made only when somebody
     presses play. The room's `watch` document says what is on, where in it,
     whether it is playing, and what is queued. */
  var watchState = {
    key: '', doc: null, player: null, entry: null, ready: false, mine: false,
    receivedAt: 0, timer: 0, joined: false, lastDoc: null, title: '', titleFor: '',
    /* somebody who pressed ✕ to leave is not pulled back in by the next beat;
       everybody else joins what the room is already playing */
    left: false,
    anchorAt: 0, anchorLocal: 0,
    watchdog: 0, probe: null, retry: 0, actuallyPlaying: false,
    muted: false, native: null
  };

  /* ---- what a link is ---------------------------------------------------
     Every shape here was written from the address each site actually hands
     out. A link that matches nothing is not an embed: it is a card that opens
     in a new tab, because a frame around a page that refuses to be framed is
     a white rectangle and nothing else. */
  /* the label under a card is read by a person, so it is the brand's own name
     and never the lowercase key the parser matches on */
  function providerLabel(p) {
    var names = {
      youtube: 'YouTube', drive: 'Drive', telegram: 'Telegram', vimeo: 'Vimeo',
      dailymotion: 'Dailymotion', twitch: 'Twitch', streamable: 'Streamable',
      soundcloud: 'SoundCloud', tiktok: 'TikTok', twitter: 'X',
      facebook: 'Facebook', instagram: 'Instagram',
      file: ar() ? 'ملف' : 'File', link: ar() ? 'لينك' : 'Link'
    };
    return names[p] || p;
  }

  var VIDEO_PROVIDERS = [
    { name: 'youtube',
      re: /(?:youtube\.com\/(?:watch\?(?:[^#\s]*&)?v=|embed\/|shorts\/|live\/|v\/)|youtu\.be\/)([A-Za-z0-9_-]{11})(?![A-Za-z0-9_-])/i,
      src: function (id) { return 'https://www.youtube-nocookie.com/embed/' + id; },
      title: 'youtube' },
    { name: 'drive',
      re: /drive\.google\.com\/(?:file\/d\/|open\?id=|uc\?id=)([A-Za-z0-9_-]{10,})/i,
      src: function (id) { return 'https://drive.google.com/file/d/' + id + '/preview'; } },
    /* a Telegram post is not a file: the messenger serves its own widget for
       one post, and that widget is the only thing that can be framed. The
       address carries the channel and the post number, which is the id. */
    { name: 'telegram',
      re: /(?:t\.me|telegram\.me)\/(?:s\/)?([A-Za-z][A-Za-z0-9_]{3,}\/\d+)/i,
      src: function (id) { return 'https://t.me/' + id + '?embed=1'; },
      title: 'telegram' },
    { name: 'vimeo',
      re: /vimeo\.com\/(?:video\/|channels\/[^/]+\/|groups\/[^/]+\/videos\/)?(\d{6,})/i,
      src: function (id) { return 'https://player.vimeo.com/video/' + id; },
      title: 'vimeo' },
    { name: 'dailymotion',
      re: /dailymotion\.com\/(?:video|embed\/video)\/([A-Za-z0-9]+)/i,
      src: function (id) { return 'https://geo.dailymotion.com/player.html?video=' + id; } },
    { name: 'twitch',
      re: /twitch\.tv\/(?:videos\/(\d+)|([A-Za-z0-9_]{3,}))(?:[?#]|$)/i,
      src: function (id, all) {
        var video = /videos\/(\d+)/i.exec(all);
        if (video) {
          return 'https://player.twitch.tv/?video=' + video[1] + '&parent=' + location.hostname + '&autoplay=false';
        }
        return 'https://player.twitch.tv/?channel=' + id + '&parent=' + location.hostname + '&autoplay=false';
      } },
    { name: 'streamable',
      re: /streamable\.com\/([A-Za-z0-9]+)/i,
      src: function (id) { return 'https://streamable.com/e/' + id; } },
    { name: 'soundcloud',
      re: /soundcloud\.com\/[^\s/]+\/[^\s/?#]+/i,
      src: function (id, all) { return 'https://w.soundcloud.com/player/?url=' + encodeURIComponent(all); } },
    { name: 'tiktok',
      re: /tiktok\.com\/(?:@[^/]+\/video|v)\/(\d+)/i,
      src: function (id) { return 'https://www.tiktok.com/embed/v2/' + id; } },
    { name: 'twitter',
      re: /(?:twitter|x)\.com\/[^/\s]+\/status(?:es)?\/(\d+)/i,
      src: function (id) { return 'https://platform.twitter.com/embed/Tweet.html?id=' + id; } }
  ];

  var DIRECT_VIDEO = /^https:\/\/[^\s"'<>]+\.(mp4|webm|ogv|ogg|m4v|mov|m3u8)(\?[^\s"'<>]*)?$/i;

  /* the address inside a message: the first thing in it that looks like a
     link, so a line of words around a video still resolves */
  function firstUrl(text) {
    var m = /https?:\/\/[^\s"'<>)]+/i.exec(String(text || ''));
    return m ? m[0].replace(/[.,;:!?]+$/, '') : '';
  }

  function resolveVideo(text) {
    var url = firstUrl(text);
    if (!url) return null;
    if (DIRECT_VIDEO.test(url)) {
      return { provider: 'file', kind: 'video', src: url, id: url };
    }
    /* an album is not a video: the room should keep its messages while it
       plays, so a link whose address is a playlist resolves to the thin bar
       instead of the picture. A watch link with a list on it is one track in
       a list, and a track is a video - only the music site means the album. */
    var list = /[?&]list=([A-Za-z0-9_-]+)/i.exec(url);
    if (list) {
      var onMusic = /^https?:\/\/music\.youtube\.com\//i.test(url);
      var listPage = /^https?:\/\/(?:www\.|m\.)?youtube\.com\/playlist\?/i.test(url);
      if (onMusic || listPage) {
        var start = /(?:[?&]v=|youtu\.be\/|\/shorts\/|\/embed\/|\/live\/)([A-Za-z0-9_-]{11})/i.exec(url);
        var startId = start ? start[1] : '';
        return {
          provider: 'youtube',
          kind: 'iframe',
          playlist: list[1],
          id: 'list:' + list[1],
          start: startId,
          src: startId
            ? 'https://www.youtube-nocookie.com/embed/' + startId + '?list=' + list[1]
            : 'https://www.youtube-nocookie.com/embed/videoseries?list=' + list[1]
        };
      }
    }
    for (var i = 0; i < VIDEO_PROVIDERS.length; i++) {
      var p = VIDEO_PROVIDERS[i];
      var m = p.re.exec(url);
      if (!m) continue;
      var id = m[1] || m[2] || '';
      return { provider: p.name, kind: 'iframe', src: p.src(id, url), id: id || url, titleFrom: p.title || '' };
    }
    return { provider: 'link', kind: 'link', src: url, id: url };
  }

  /* an entry that came from a playlist: the address carries the list, and
     that is the only thing that decides the thin bar over the picture */
  function isMusicEntry(entry) {
    if (!entry) return false;
    var src = String(entry.src || entry || '');
    /* only a track that carries its list is an album. A bare playlist page
       (videoseries) has no track, so taking its stage out of the layout left it
       playing in a 2x2 frame off-screen: the bar said "you are driving" over
       silence. Give a bare playlist the picture; keep the thin bar for albums. */
    /* "videoseries" is itself eleven characters, so the pattern above matched a
       bare playlist page exactly as a track id would: the check has to refuse
       that word on purpose, not by shape */
    return /^https:\/\/www\.youtube-nocookie\.com\/embed\/(?!videoseries\?)[A-Za-z0-9_-]{11}\?list=[A-Za-z0-9_-]+$/.test(src);
  }

  function watchKey() {
    if (state.room.open && state.room.id) return state.room.id;
    /* a private chat is its own conversation, not the public room. Keyed the
       old way, a video started in a private chat was written to the public
       room's watch document, so two people talking privately shared a player
       with everybody - and whatever one of them pressed appeared for all. */
    if (state.dm && state.dm.open) {
      if (state.dm.convId) return 'dm:' + state.dm.convId;
      var mine = (state.me && state.me.uid) || '';
      var theirs = state.dm.uid || '';
      return 'dm:' + [mine, theirs].sort().join('|');
    }
    return 'general';
  }

  function entryId(entry) {
    if (!entry) return '';
    return typeof entry === 'object' ? String(entry.src || entry.id || '') : String(entry);
  }

  function entryTitle(entry) {
    return typeof entry === 'object' ? String(entry.title || '') : '';
  }

  function entryThumb(entry) {
    if (!entry || typeof entry !== 'object') return '';
    if (entry.provider === 'youtube') {
      /* an album's id is "list:…" and that is not a picture: the cover comes
         from the track the album starts on */
      var vid = entry.start || (/^[A-Za-z0-9_-]{11}$/.test(String(entry.id || '')) ? entry.id : '');
      if (vid) return 'https://i.ytimg.com/vi/' + vid + '/mqdefault.jpg';
    }
    return '';
  }

  /* the title, from the provider's own oEmbed where it has one: no key, no
     quota. Anything else keeps its address, which is honest. */
  function videoTitle(entry) {
    if (!entry || !entry.src) return Promise.resolve('');
    var url = '';
    if (isMusicEntry(entry)) {
      /* a playlist has no oEmbed of its own; the track it starts on has one,
         and a list with no track on it says what it is */
      /* videoseries is eleven letters too, and it is not a track */
      var startOf = /embed\/(?!videoseries)([A-Za-z0-9_-]{11})\?list=/.exec(String(entry.src || ''));
      if (!startOf) return Promise.resolve(ar() ? 'قائمة تشغيل' : 'A playlist');
      url = 'https://www.youtube.com/oembed?format=json&url=' + encodeURIComponent('https://www.youtube.com/watch?v=' + startOf[1]);
    } else if (entry.provider === 'youtube') {
      url = 'https://www.youtube.com/oembed?format=json&url=' + encodeURIComponent('https://www.youtube.com/watch?v=' + entry.id);
    } else if (entry.provider === 'vimeo') {
      url = 'https://vimeo.com/api/oembed.json?url=' + encodeURIComponent(entry.src);
    } else if (entry.provider === 'soundcloud') {
      url = 'https://soundcloud.com/oembed?format=json&url=' + encodeURIComponent(entry.src);
    }
    if (!url) return Promise.resolve('');
    return fetch(url, { mode: 'cors', credentials: 'omit' })
      .then(function (r) { return r.ok ? r.json() : null; })
      .then(function (j) { return j && j.title ? String(j.title).slice(0, 90) : ''; })
      .catch(function () { return ''; });
  }

  /* ---- the card under a message ---- */
  /* the provider's own name for a card, asked once per address */
  var cardTitles = {};
  function fillCardTitles(root) {
    if (!root) return;
    Array.prototype.forEach.call(root.querySelectorAll('[data-title-for]'), function (el) {
      var src = el.getAttribute('data-title-for');
      if (!src || el.getAttribute('data-filled') === '1') return;
      if (cardTitles[src]) { el.textContent = cardTitles[src]; el.setAttribute('data-filled', '1'); return; }
      el.setAttribute('data-filled', '1');
      videoTitle({ src: src }).then(function (title) {
        if (!title) { el.removeAttribute('data-filled'); return; }
        cardTitles[src] = title;
        Array.prototype.forEach.call(document.querySelectorAll('[data-title-for="' + src.replace(/"/g, '') + '"]'), function (x) {
          x.textContent = title; x.setAttribute('data-filled', '1');
        });
      }).catch(function () { el.removeAttribute('data-filled'); });
    });
  }

  function videoCardHtml(msg) {
    /* a link in a message is a link: the card says what it is and opens it
       where it lives. There is no button, because there is nothing here that
       plays it.
       Build 187 said that and then drew the button anyway for every provider
       video, on a page that no longer listens to it: the click handler and
       openWatch were removed with the queue, and only the kind === 'link'
       branch was rewritten. A plain YouTube link resolves to kind 'iframe', so
       it took the dead-button branch. Every entry takes the link branch now,
       so no card can carry a button the page does not answer. */
    var v = (msg.media && msg.media.kind === 'video' && msg.media.url)
      ? { provider: 'file', kind: 'link', src: msg.media.url, id: msg.media.url }
      : resolveVideo(msg.text);
    if (!v) return '';
    return '<div class="yt-card"><a class="yt-open" href="' + esc(v.src) + '" target="_blank" rel="noopener">' +
      (ar() ? 'افتح الرابط' : 'Open the link') + '</a></div>';
  }

  /* the old name, so nothing that still calls it breaks */
  function ytCardHtml(msg) { return videoCardHtml(msg); }

  /* ---- the thin line at the top of the room ---- */
  function watchStrip() {
    var strip = $('#watchStrip');
    if (strip) return strip;
    strip = document.createElement('button');
    strip.type = 'button';
    strip.id = 'watchStrip';
    strip.className = 'watch-strip';
    strip.hidden = true;
    strip.innerHTML = '<span class="watch-dot" aria-hidden="true"></span>' +
      '<span class="watch-strip-text" id="watchStripText"></span>' +
      '<span class="watch-strip-go" aria-hidden="true">▶</span>';
    placeWatchStrip(strip);
    /* the strip is the room's only door to somebody else's video: pressing it
       has to put the picture on this screen as well as open the queue, or the
       other side can see that something is playing and never watch it */
    strip.addEventListener('click', function () {
      var doc = watchState.doc;
      /* an album's strip is the door to the song list and to nothing else: it
         joins the sound, then puts the queue over the whole screen. The picture
         is never asked for, because an album has none. */
      if (doc && doc.albumId && window.NokvethAlbum) {
        if (!watchState.joined) joinWatch();
        window.NokvethAlbum.open(albumKey(), doc.albumId);
        return;
      }
      if (doc && doc.src && !watchState.joined) joinWatch();
    });
    return strip;
  }

  function paintNowLabel() {
    var now2 = $('#watchNow');
    var toggle = $('#watchToggle');
    if (toggle) toggle.textContent = watchState.actuallyPlaying ? '⏸' : '▶';
    if (!now2) return;
    var running = !!watchState.actuallyPlaying;
    now2.textContent = running
      ? (watchState.mine ? (ar() ? 'أنت اللي بتشغّل' : 'You are driving')
                         : (ar() ? 'شغال في الروم' : 'Playing in the room'))
      : (watchState.mine ? (ar() ? 'واقف — دوس تشغيل' : 'Paused — press play')
                         : (ar() ? 'واقف في الروم' : 'Paused in the room'));
  }

  /* one place that records what the picture is really doing, so every label
     on the page agrees with it */
  function setPlayingNow(on) {
    watchState.actuallyPlaying = !!on;
    paintNowLabel();
    paintWatchStrip();
  }

  /* the album's own name for a track: the title it was added with, or the one
     somebody typed over it in the sheet. It is stored with the song, so it is
     there when the provider's oEmbed is not - which is exactly the case this
     page runs into, and it is why the strip used to fall through to the embed
     address and read «♪ https://www.youtube-nocookie.com/embed/…». */
  function albumTitleOf(doc) {
    var d = doc || {};
    if (!d.albumId || !d.id) return '';
    if (!window.NokvethAlbum || !window.NokvethAlbum.titleOf) return '';
    try { return String(window.NokvethAlbum.titleOf(String(d.id)) || ''); } catch (e) { return ''; }
  }

  function paintWatchStrip() {
    var strip = watchStrip();
    var doc = watchState.doc;
    if (!doc || !doc.src) { strip.hidden = true; return; }
    /* the address is the last resort, not the label: a title needs the
       provider to answer, and a blocked network never will */
    var label = watchState.title || doc.src;
    /* the strip is the only thing on screen while an album plays, so it says
       that what is playing is the room's album and not somebody's video */
    if (doc.albumId) {
      /* a song is named by its title and never by the address it is embedded
         from: the album keeps that title, and a track nobody has named yet is
         still a song rather than a URL. */
      label = albumTitleOf(doc) || watchState.title
        || (ar() ? 'أغنية يوتيوب' : 'A YouTube song');
      label = '♪ ' + label;
    }
    var who = doc.byName || '';
    /* the strip's claim has to match the picture: "playing" only while the
       thing in the stage is actually running */
    var running = !!watchState.actuallyPlaying;
    /* the name and the title are two separate runs of text, and a Latin title
       inside an Arabic sentence let the bidi algorithm interleave them: the line
       read «قانight2 بيشغّل» with the name cut into the middle of the words.
       Isolating each run keeps them in their own order. */
    var iso = function (v) { return '\u2068' + v + '\u2069'; };
    var whoIso = iso(who), labelIso = iso(label);
    $('#watchStripText').textContent = running
      ? (who ? (ar() ? whoIso + ' بيشغّل: ' + labelIso : whoIso + ' is playing: ' + labelIso)
             : (ar() ? 'شغال: ' + labelIso : 'Playing: ' + labelIso))
      : (who ? (ar() ? whoIso + ' فاتح: ' + labelIso : whoIso + ' opened: ' + labelIso)
             : (ar() ? 'فاتح: ' + labelIso : 'Opened: ' + labelIso));
    strip.hidden = false;
  }

  /* who did what, said by name */
  function watchNotice(prev, doc) {
    if (!prev || !doc || !state.me) return;
    if (prev.by === doc.by) return;
    var who = doc.byName || '';
    if (!who) return;
    var said = '';
    if (prev.src && doc.src && prev.src !== doc.src) said = ar() ? who + ' عدّى الفيديو' : who + ' skipped ahead';
    else if (prev.playing && !doc.playing) said = ar() ? who + ' وقّف التشغيل' : who + ' paused it';
    else if (!prev.playing && doc.playing) said = ar() ? who + ' شغّل تاني' : who + ' started it again';
    if (said) toast(esc(said));
  }

  /* a message that lands while the picture is up */
  function watchMessageToast(msg) {
    if (!watchState.joined || !watchState.doc || !watchState.doc.src) return;
    var host = document.fullscreenElement || document.body;
    var el = document.createElement('div');
    el.className = 'watch-toast';
    el.innerHTML = '<strong>' + esc(msg.author || '') + '</strong><span>' +
      emojiHtml(snippet(msg.text || (msg.media ? '[' + msg.media.kind + ']' : ''), 140)) + '</span>';
    host.appendChild(el);
    setTimeout(function () { el.classList.add('leaving'); }, 1800);
    setTimeout(function () { if (el.parentNode) el.parentNode.removeChild(el); }, 2100);
  }

  /* ---- the player ---- */
  /* the bar belongs to the conversation you are looking at: in a supervised
     room the main composer is on a hidden screen, and a bar mounted next to it
     was never seen at all */
  function placeWatchBar(bar) {
    if (!bar) return;
    /* in a room the picture is pinned at the top of the conversation: the
       messages scroll under it and the composer keeps its place at the bottom,
       so watching, reading and typing happen at the same time */
    var inRoom = !!(state.room && state.room.open);
    var inDm = !!(state.dm && state.dm.open);
    /* the picture belongs at the top of the conversation - in a room, in a
       private chat and in the public room alike. A bar that sits at the top in
       one screen and above the composer in another reads as unfinished. The
       composer stays only as a last resort, for a screen with no conversation. */
    var anchor = inRoom ? document.getElementById('roomMsgs')
      : inDm ? document.getElementById('dmMessages')
      : document.querySelector('.messages-wrap');
    if (!anchor || !anchor.parentNode) anchor = document.getElementById('composer');
    if (!anchor || !anchor.parentNode) { if (!bar.parentNode) document.body.appendChild(bar); return; }
    if (bar.nextSibling === anchor) { bar.classList.add('pinned'); return; }
    /* moving this node reloads the player inside it: the iframe is torn down
       and built again, and the video starts over from zero. So a bar that is
       already in the right parent is left exactly where it is while a player
       is mounted. The strip above it is what gets moved instead. */
    if ((watchState.player || watchState.native) && bar.parentNode === anchor.parentNode) {
      bar.classList.add('pinned');
      return;
    }
    anchor.parentNode.insertBefore(bar, anchor);
    bar.classList.add('pinned');
  }

  /* the strip sits above the picture, at the very top of the conversation */
  function placeWatchStrip(strip) {
    if (!strip) return;
    var inRoom = !!(state.room && state.room.open);
    /* above the picture, not under it: the strip is the first thing at the top
       of the conversation, and the player sits directly beneath it */
    var bar = document.getElementById('watchBar');
    /* The strip always sits immediately above the picture when there is a
       picture, and above the conversation when there is none. It used to look
       for the bar only in a room, and in the public room both placement calls
       aimed at the same anchor, so each one moved the other on every snapshot:
       bar, strip, bar, strip, several times a second. Every one of those moves
       reloaded the player inside the bar, which is what restarted every video
       and every song at the first two seconds. */
    var anchor = (bar && bar.parentNode && !bar.hidden)
      ? bar
      : (inRoom ? document.getElementById('roomMsgs') : document.querySelector('.messages-wrap'));
    if (!anchor || !anchor.parentNode) return;
    if (strip.nextSibling !== anchor) anchor.parentNode.insertBefore(strip, anchor);
    strip.classList.toggle('in-room', inRoom);
  }

  function watchBar() {
    var bar = $('#watchBar');
    if (bar) return bar;
    bar = document.createElement('div');
    bar.id = 'watchBar';
    bar.className = 'watch-bar';
    bar.hidden = true;
    bar.innerHTML =
      '<div class="watch-top">' +
        '<span class="watch-dot" aria-hidden="true"></span>' +
        '<span class="watch-now" id="watchNow">' + (ar() ? 'شغال في الروم' : 'Playing in the room') + '</span>' +
        '<button type="button" class="icon-btn" id="watchMute" aria-label="Mute me">🔊</button>' +
        '<button type="button" class="icon-btn" id="watchToggle" aria-label="Play or pause">⏸</button>' +
        '<button type="button" class="icon-btn" id="watchFull" aria-label="Full screen">⛶</button>' +
        '<button type="button" class="icon-btn" id="watchQueueBtn" title="Queue" aria-label="Queue">☰</button>' +
        '<button type="button" class="icon-btn" id="watchStop" title="' + (ar() ? 'اقفل الشاشة' : 'Stop and close') + '" aria-label="Stop and close">⏹</button>' +
        '<button type="button" class="icon-btn" id="watchClose" aria-label="Leave">✕</button>' +
      '</div>' +
      '<div class="watch-stage"><div id="watchPlayer"></div>' +
        '<div class="fs-controls" id="fsControls" hidden>' +
          '<button type="button" id="fsPortrait" aria-label="Back to portrait">▭</button>' +
          '<button type="button" id="fsMute" aria-label="Mute me">🔊</button>' +
          '<button type="button" id="fsExit" aria-label="Leave full screen">✕</button>' +
        '</div>' +
      '</div>';
    placeWatchBar(bar);
    $('#watchClose').addEventListener('click', collapseWatch);
    $('#watchStop').addEventListener('click', exitWatch);
    /* a minimised bar is one press away from the picture again */
    bar.querySelector('.watch-top').addEventListener('click', function (ev) {
      if (ev.target.closest('button')) return;
      /* a song has no picture to bring back */
      return;
    });
    $('#watchFull').addEventListener('click', watchFullscreen);
    $('#watchMute').addEventListener('click', function () {
      toggleWatchMute();
      var btn = $('#watchMute');
      if (btn) btn.textContent = watchState.muted ? '🔇' : '🔊';
    });
    $('#watchToggle').addEventListener('click', toggleWatchPlay);
    $('#watchQueueBtn').addEventListener('click', function () {
      /* while an album plays, the queue is the album's song list: the video
         queue editor would show it empty and offer to stop the room */
      var doc = watchState.doc;
      if (doc && doc.albumId && window.NokvethAlbum) {
        window.NokvethAlbum.open(albumKey(), doc.albumId);
        return;
      }
    });
    wireFsControls();
    return bar;
  }

  function loadYouTubeApi() {
    if (window.YT && window.YT.Player) return Promise.resolve();
    return new Promise(function (resolve) {
      var already = document.querySelector('script[src="https://www.youtube.com/iframe_api"]');
      window.onYouTubeIframeAPIReady = function () { resolve(); };
      if (!already) {
        var tag = document.createElement('script');
        tag.src = 'https://www.youtube.com/iframe_api';
        tag.async = true;
        document.head.appendChild(tag);
      }
    });
  }

  function clearStage() {
    clearWatchdog();
    if (watchState.player && watchState.player.destroy) { try { watchState.player.destroy(); } catch (e) {} }
    watchState.player = null;
    if (watchState.native) { try { watchState.native.pause(); } catch (e) {} }
    watchState.native = null;
    /* The YouTube API replaces the host div with its own iframe, and an iframe
       cannot be emptied with innerHTML. A frame left behind after its instance
       was lost is how one screen ends up with two players: the next mount found
       no host, made one, and the old frame kept playing beside it. So every
       element carrying the id is removed, and a clean host is made here - the
       one place a host is ever made. */
    Array.prototype.slice.call(document.querySelectorAll('#watchPlayer')).forEach(function (el) {
      if (el.parentNode) el.parentNode.removeChild(el);
    });
    var stage = document.querySelector('#watchBar .watch-stage') || document.getElementById('watchBar') || document.body;
    var host = document.createElement('div');
    host.id = 'watchPlayer';
    stage.insertBefore(host, stage.firstChild);
  }

  /* three kinds of surface: YouTube's API, a plain file in a <video>, and the
     provider's own frame. Only the first two can be driven from here; a
     provider frame plays on its own and the room still shares what is on. */
  /* the list id and the track id a YouTube entry carries, read from its embed
     address: a bare playlist is "videoseries?list=...", a track in a list is
     "<video id>?list=...". Anything that is not a YouTube list gives null. */

  function mountPlayer(entry, startAt, playing, force) {
    var bar = watchBar();
    /* only the newest mount may build a player: two mounts can be in flight at
       once (a snapshot and a press), and the loser must not leave a second
       player behind when its promise resolves */
    var token = (watchState.mountToken = (watchState.mountToken || 0) + 1);
    /* the picture is up whenever the player is open, whatever the link was:
       an album, a single video and a bare playlist all behave the same way.
       Closing it is what makes the bar thin, and the sound carries on there. */
    if (bar) bar.classList.remove('mini');
    /* a video brings the picture back, so the button that brings it back is
       offered again */
    var closeBtn = $('#watchClose');
    if (closeBtn) { closeBtn.hidden = false; closeBtn.textContent = '✕'; }
    var host = document.getElementById('watchPlayer');
    /* only skip when the same picture is really up: a remembered entry with an
       empty stage is a mount that failed, not a mount that happened */
    if (!force && watchState.entry && watchState.entry.src === entry.src && host && host.firstElementChild) return Promise.resolve();
    /* an advance in the queue is not a new player. The instance we already have
       was started by a real press, and a player built outside a gesture is
       refused by the browser's autoplay policy: it loads and sits at -1, which
       is the silence after the first track. Load the next video into the player
       that exists rather than throwing that activation away. */
    if (!force && watchState.player && watchState.player.loadVideoById &&
        entry.provider === 'youtube' && !isMusicEntry(entry) &&
        /^[A-Za-z0-9_-]{11}$/.test(String(entry.id || ''))) {
      try {
        watchState.entry = entry;
        /* loadVideoById starts playback itself; a second playVideo() in the
           same breath can be dropped while the player is still loading, and a
           cue plus a later play loses the activation that started the album.
           One call, and the one that carries the play. */
        if (playing) watchState.player.loadVideoById({ videoId: entry.id, startSeconds: Math.max(0, startAt || 0) });
        else watchState.player.cueVideoById({ videoId: entry.id, startSeconds: Math.max(0, startAt || 0) });
        if (watchState.muted) watchState.player.mute();
        return Promise.resolve();
      } catch (e) { /* fall through to a fresh mount */ }
    }
    clearStage();
    host = document.getElementById('watchPlayer');
    if (!host) return Promise.resolve();
    watchState.entry = entry;

    /* a YouTube list is a list, and the API player takes one: listType
       "playlist" with the list id, plus the video id when the link named a
       track. Driving it here instead of through the provider's frame is what
       lets us play, pause, mute and read the error code - a plain frame tells
       us nothing, which is how a playlist that will not play turned into a grey
       panel with no explanation. */
    /* the API player takes one video id. Only a real eleven-character video id
       belongs here; everything else falls through to the frame below, which
       sets the address from entry.src. */
    if (entry.provider === 'youtube' && !isMusicEntry(entry) &&
        /^[A-Za-z0-9_-]{11}$/.test(String(entry.id || ''))) {
      armWatchdog(entry);
      return loadYouTubeApi().then(function () {
        if (token !== watchState.mountToken) return;
        watchState.player = new window.YT.Player('watchPlayer', {
          videoId: entry.id,
          playerVars: {
            playsinline: 1, rel: 0, modestbranding: 1,
            start: Math.max(0, Math.floor(startAt || 0)),
            autoplay: playing ? 1 : 0,
            origin: location.origin
          },
          events: {
            onReady: function () {
              watchState.ready = true;
              clearWatchdog();
              /* no gesture yet means no sound: start it muted rather than
                 leaving the room on a track that never begins */
              if (playing && !autoplayAllowed()) startMutedUntilTouched();
              if (playing) watchState.player.playVideo();
              if (watchState.muted) watchState.player.mute();
              /* the player took a second or two to come up and the room kept
                 playing: land on the room, which is what makes every screen
                 open the same film at the same second */
              if (playing) setTimeout(function () { matchRoomPosition(watchState.doc, true); }, 700);
            },
            onStateChange: function (ev) {
              setPlayingNow(ev.data === 1);
              if (!watchState.mine) return;
              if (ev.data === 1 || ev.data === 2) {
                writeWatch({ at: watchState.player.getCurrentTime() || 0, playing: ev.data === 1 });
              }
              if (ev.data === 0) nextInQueue();
            },
            onError: function (ev) { embedRefused(ev && ev.data, entry); }
          }
        });
      });
    }

  }

  /* a school network that blocks YouTube answers nothing: the frame stays a
     black box for ever. The page asks the provider's own host whether it can
     be reached at all, and puts a card in place of the frame when it cannot. */
  function clearWatchdog() {
    if (watchState.watchdog) { clearTimeout(watchState.watchdog); watchState.watchdog = 0; }
    if (watchState.probe) { try { watchState.probe.abort(); } catch (e) {} watchState.probe = null; }
  }

  /* the address a person should get when the frame cannot play: the page
     itself, not the embed we asked for */
  function entryOpenUrl(entry) {
    var e = entry || {};
    var id = String(e.id || '');
    if (e.provider === 'youtube') {
      if (id.indexOf('list:') === 0) return 'https://www.youtube.com/playlist?list=' + id.slice(5);
      if (/^[A-Za-z0-9_-]{11}$/.test(id)) return 'https://www.youtube.com/watch?v=' + id;
    }
    return String(e.src || '');
  }

  /* the embed could not play here. No explanation, no red, no apology: the
     name of the thing and one way to watch it. */
  function embedUnavailable(entry) {
    clearWatchdog();
    var barEl = document.getElementById('watchBar');
    if (barEl) barEl.classList.remove('music');
    var host = document.getElementById('watchPlayer');
    if (!host) return;
    host.innerHTML = '';
    watchState.native = null;
    if (watchState.player && watchState.player.destroy) { try { watchState.player.destroy(); } catch (e) {} }
    watchState.player = null;
    watchState.actuallyPlaying = false;
    var provider = (entry && entry.provider) || 'youtube';
    var title = albumTitleOf(entry) || watchState.title
      || (provider === 'youtube' ? (ar() ? 'فيديو يوتيوب' : 'A YouTube video') : (ar() ? 'فيديو' : 'A video'));
    var label = provider === 'youtube' ? (ar() ? 'افتحه على يوتيوب' : 'Open on YouTube')
      : provider === 'drive' ? (ar() ? 'افتحه على درايف' : 'Open on Drive')
      : (ar() ? 'افتح الرابط' : 'Open the link');
    var card = document.createElement('div');
    card.className = 'embed-quiet';
    card.innerHTML = '<div class="embed-quiet-title">' + esc(title) + '</div>' +
      '<a class="embed-quiet-open" href="' + esc(entryOpenUrl(entry)) + '" target="_blank" rel="noopener">' +
      esc(label) + '</a>';
    host.appendChild(card);
    paintWatchStrip();
    paintNowLabel();
  }

  /* the frame has a few seconds to become something. If it never does, it is
     unavailable here: one answer, not a retry loop against a network that is
     refusing us. */
  function armWatchdog(entry) {
    clearWatchdog();
    /* A player that came up and is merely not playing yet is not stuck: it is
       cued, waiting on a gesture, or slow. Only one that never reached ready at
       all may be replaced, and only after twenty seconds, with a card that
       names no cause. The no-cors probe that used to answer this question is
       gone: a host that cannot be reached that way is not evidence that the
       embed cannot play, and an album has no picture of its own to lose. */
    watchState.watchdog = setTimeout(function () {
      watchState.watchdog = 0;
      if (watchState.ready || watchState.actuallyPlaying) return;
      embedUnavailable(entry);
    }, 20000);
    if (navigator.onLine === false) { embedUnavailable(entry); }
  }

  /* 101 and 150: the owner does not allow embedding. 100: gone or private.
     153: no referer. 2: a malformed id. 5: the HTML5 player gave up. 0 is our
     own mark for a file that would not load. A Drive file that is not shared
     shows its own sign-in page inside the frame, which is why the card says so
     before it is pressed. */
  /* a playlist that will not play: say only what the code establishes.
     150 and 101 are YouTube refusing to play it outside YouTube, 100 is a list
     that is gone or private, and anything else gets the neutral line. The two
     are kept apart on purpose: one is fixed by making the list public, the
     other means there is nothing there to play. */

  function embedRefused(code, entry) {
    var reasons = {
      2: ar() ? 'الرابط مش مظبوط.' : 'That link is not right.',
      5: ar() ? 'المشغل مش قادر يشغل الفيديو ده.' : 'The player could not play this video.',
      100: ar() ? 'الفيديو اتشال أو خاص.' : 'That video is gone or private.',
      101: ar() ? 'صاحب الفيديو مانع تشغيله على مواقع تانية.' : 'The owner does not allow this video on other sites.',
      150: ar() ? 'صاحب الفيديو مانع تشغيله على مواقع تانية.' : 'The owner does not allow this video on other sites.',
      153: ar() ? 'المزوّد رفض الطلب.' : 'The provider refused the request.',
      0: ar() ? 'الملف مش قادر يتشغّل هنا.' : 'That file will not play here.'
    };
    var src = entryOpenUrl(entry && entry.src ? entry : watchState.entry);
    toast(esc(reasons[code] || (ar() ? 'مش قادر أشغل الفيديو ده.' : T('مش قادر أشغّل الفيديو ده.', 'Could not play that video.'))) +
      ' <a href="' + esc(src) + '" target="_blank" rel="noopener">' + (ar() ? 'افتحه' : 'Open it') + '</a>');
    if (watchState.mine) setTimeout(function () { nextInQueue(); }, 3000);
  }

  function nextInQueue() {
    var doc = watchState.doc || {};
    /* an album's queue is its song list, read live: a song somebody added a
       minute ago is next without anyone pressing anything again, and a song
       removed mid-play is simply gone. The watch document's own queue is not
       used for an album at all, so the two queues can never disagree. */
    if (doc.albumId && window.NokvethAlbum && window.NokvethAlbum.nextAfter) {
      var song = window.NokvethAlbum.nextAfter(doc.id);
      /* The end of a track is the room's business, not this screen's: the write
         below is decided against the room's document inside a transaction, so a
         song finishing on a second device cannot take over a room that has
         moved on to something else. If the room is still playing this album and
         this song, the next one is written; if not, nothing happens at all. */
      if (song && /^[A-Za-z0-9_-]{11}$/.test(String(song.videoId || ''))) {
        var nextDoc = {
          src: 'https://www.youtube-nocookie.com/embed/' + song.videoId,
          id: song.videoId, at: 0, playing: true, albumId: doc.albumId
        };
        writeWatch(nextDoc, { sameSong: true }).then(function (ok) {
          if (!ok || !watchState.mine) return;
          /* this screen moves on at once rather than waiting for the snapshot:
             the player is the same instance, loaded with the next video, so
             the press that started the album still counts */
          watchState.doc = nextDoc;
          watchState.receivedAt = Date.now();
          applyWatch(nextDoc);
        });
        return;
      }
      writeWatch({ playing: false, at: 0 }, { sameSong: true });
      return;
    }
    /* a document that is not an album is a document from a build that still
       had video: it is not advanced, it is stopped, so nothing sits on a
       screen waiting for a next that will never come */
    writeWatch({ playing: false, at: 0 });
  }

  function unlockOrientation() {
    try {
      if (typeof screen !== 'undefined' && screen.orientation && screen.orientation.unlock) screen.orientation.unlock();
    } catch (e) {}
  }

  var fsIdle = 0;
  function paintFsControls(show) {
    var box = document.getElementById('fsControls');
    var stage = document.querySelector('.watch-stage');
    if (!box || !stage) return;
    var fs = !!stage && document.getElementById('watchBar') && document.getElementById('watchBar').classList.contains('expanded');
    box.hidden = !fs;
    if (!fs) { stage.classList.remove('idle'); return; }
    stage.classList.remove('idle');
    if (fsIdle) clearTimeout(fsIdle);
    if (show === false) return;
    fsIdle = setTimeout(function () {
      stage.classList.add('idle');          /* the picture alone, controls gone */
    }, 2500);
  }

  /* Expanding is ours, not the browser's: the stage becomes a fixed layer we
     can always take down again. Asking the OS for fullscreen also asks it to
     rotate the phone, and a rotation the page cannot undo leaves the room
     sideways with no way back to the composer - the trap this replaces. */
  function stageExpanded() {
    var bar = document.getElementById('watchBar');
    return !!(bar && bar.classList.contains('expanded'));
  }

  function setStageExpanded(on) {
    var bar = watchBar();
    if (!bar) return;
    var want = typeof on === 'boolean' ? on : !stageExpanded();
    bar.classList.toggle('expanded', want);
    document.body.classList.toggle('watching', want);
    if (!want) {
      /* whatever the previous build may have left behind, it goes with it */
      unlockOrientation();
      if (document.fullscreenElement && document.exitFullscreen) {
        try { document.exitFullscreen().catch(function () {}); } catch (e) {}
      }
    }
    paintFsControls(want);
    if (want) paintNowLabel();
  }

  /* the old name, so nothing that still calls it breaks */
  function watchFullscreen() { setStageExpanded(); }

  /* the browser's own fullscreen is never requested, but if something else
     put us in it, leaving cleans up the same way */
  document.addEventListener('fullscreenchange', function () {
    if (document.fullscreenElement) return;
    unlockOrientation();
    document.body.classList.remove('watching');
    if (fsIdle) { clearTimeout(fsIdle); fsIdle = 0; }
  });

  document.addEventListener('keydown', function (ev) {
    if (ev.key === 'Escape' && stageExpanded()) setStageExpanded(false);
  });

  ['pointermove', 'pointerdown', 'touchstart'].forEach(function (evt) {
    document.addEventListener(evt, function () {
      if (stageExpanded()) paintFsControls(true);
    }, { passive: true });
  });

  /* wired once the bar exists */
  function wireFsControls() {
    var portrait = document.getElementById('fsPortrait');
    var exit = document.getElementById('fsExit');
    var mute = document.getElementById('fsMute');
    if (portrait) portrait.addEventListener('click', function () { setStageExpanded(false); });
    if (exit) exit.addEventListener('click', function () { setStageExpanded(false); leaveWatch(); });
    if (mute) mute.addEventListener('click', function () {
      toggleWatchMute();
      mute.textContent = watchState.muted ? '🔇' : '🔊';
    });
  }

  /* A browser that will not start sound without a gesture is not a failure.
     The reference implementation for this feature plays muted in that case and
     lets one click unmute, so the room is never left with a stalled track and
     the person is never told to go and change a setting. */
  function autoplayAllowed() {
    try {
      if (navigator && typeof navigator.getAutoplayPolicy === 'function') {
        return navigator.getAutoplayPolicy('mediaelement') === 'allowed';
      }
    } catch (e) {}
    return !!state.touched;
  }

  function startMutedUntilTouched() {
    if (watchState.muted) return;
    watchState.muted = true;
    var btn = $('#watchMute');
    if (btn) btn.textContent = '🔇';
    if (watchState.player && watchState.player.mute) { try { watchState.player.mute(); } catch (e) {} }
    if (watchState.native) { try { watchState.native.muted = true; } catch (e) {} }
    var once = function () {
      document.removeEventListener('pointerdown', once, true);
      document.removeEventListener('keydown', once, true);
      state.touched = true;
      if (!watchState.muted) return;
      watchState.muted = false;
      var b = $('#watchMute');
      if (b) b.textContent = '🔊';
      if (watchState.player && watchState.player.unMute) { try { watchState.player.unMute(); watchState.player.setVolume(100); } catch (e) {} }
      if (watchState.native) { try { watchState.native.muted = false; } catch (e) {} }
    };
    document.addEventListener('pointerdown', once, true);
    document.addEventListener('keydown', once, true);
  }

  function toggleWatchMute() {
    watchState.muted = !watchState.muted;
    if (watchState.native) watchState.native.muted = watchState.muted;
    var p = watchState.player;
    if (!p) return;
    if (watchState.muted && p.mute) p.mute();
    if (!watchState.muted && p.unMute) p.unMute();
  }

  /* Closing the picture is a decision, not a mood. It has to survive leaving
     the app: a flag that lives only in memory is cleared by the next load, so
     the room's document pulls the film straight back up and the person who
     closed it finds it open again. What he closed is remembered per room, in
     the same storage the site keeps its other small state in, and it is
     remembered by identity rather than by "something was closed here": an
     album is remembered as the album, so a song advancing inside it does not
     reopen the bar, while anything new that somebody starts still opens
     normally. */
  var CLOSED_FOR_MS = 24 * 60 * 60 * 1000;
  function closedStoreKey() {
    return 'nokveth.watchclosed.' + (watchState.key || 'general');
  }
  function watchIdent(doc) {
    if (!doc || (!doc.src && !doc.id)) return '';
    if (doc.albumId) return 'album:' + doc.albumId;
    return 'one:' + (doc.id || doc.src);
  }
  function closedRemember(doc) {
    try {
      localStorage.setItem(closedStoreKey(), JSON.stringify({ ident: watchIdent(doc), at: Date.now() }));
    } catch (e) {}
  }
  function closedForget() {
    try { localStorage.removeItem(closedStoreKey()); } catch (e) {}
  }
  /* a decision about one thing is not a decision about everything that comes
     after it: the mark stops applying by itself after a day, so a film somebody
     plays again tomorrow still opens */
  function closedStill(doc) {
    try {
      var raw = localStorage.getItem(closedStoreKey());
      if (!raw) return false;
      var v = JSON.parse(raw);
      if (!v || !v.ident) { closedForget(); return false; }
      if (v.at && (Date.now() - v.at) > CLOSED_FOR_MS) { closedForget(); return false; }
      return v.ident === watchIdent(doc);
    } catch (e) { return false; }
  }

  function leaveWatch() {
    watchState.left = true;
    watchState.joined = false;
    closedRemember(watchState.doc);
    hideWatchBar();
    paintWatchStrip();
  }

  /* closing the picture is minimising, not stopping. The stage leaves the
     layout but stays in the page, so the sound keeps going, the bar goes thin
     and stays out of the way, and the mute button is the only thing that
     silences it. */
  function collapseWatch() {
    var bar = $('#watchBar');
    if (!bar) return;
    bar.classList.add('mini');
    var close = $('#watchClose');
    /* a song has no picture to bring back, so the button that brings it back
       is not offered at all */
    if (close) { close.hidden = true; close.textContent = '▲'; }
    paintNowLabel();
    paintWatchStrip();
  }

  /* leaving a watch is not minimising it. The ✕ keeps the sound going and goes
     thin; this one stops what is playing and takes the picture away. The person
     who started it stops it for the room; anyone else leaves without touching
     what everyone else is watching. */
  function exitWatch() {
    if (watchState.mine) stopForEveryone();
    else leaveWatch();
  }

  function expandWatch() {
    var bar = $('#watchBar');
    if (!bar) return;
    bar.classList.remove('mini');
    var close = $('#watchClose');
    if (close) close.textContent = '✕';
  }

  function hideWatchBar() {
    var bar = $('#watchBar');
    if (bar) {
      bar.hidden = true;
      bar.classList.remove('mini');
      /* the close button reads ▲ only while the picture is minimised. Left as
         it was, the next bar opens with an arrow where the ✕ belongs. An album
         hides the button altogether, so hiding the bar brings it back too. */
      var close = $('#watchClose');
      if (close) { close.textContent = '✕'; close.hidden = false; }
    }
    clearStage();
    watchState.entry = null;
    watchState.ready = false;
  }

  /* a play that the rules refused must not leave a bar behind. The bar, the
     stage and the strip go back to what they were, and the toast has already
     said why. Without this the bar painted itself and vanished a moment
     later, which reads as a glitch rather than a refusal. */
  function undoRefusedPlay() {
    hideWatchBar();
    watchState.doc = null;
    watchState.mine = false;
    watchState.title = '';
    watchState.titleFor = '';
    paintWatchStrip();
  }

  function writeWatch(patch, opts) {
    var doc = watchState.doc || {};
    var next = {
      src: patch.src !== undefined ? patch.src : (doc.src || ''),
      id: patch.id !== undefined ? patch.id : (doc.id || ''),
      at: patch.at !== undefined ? patch.at : (doc.at || 0),
      playing: patch.playing !== undefined ? patch.playing : !!doc.playing,
      albumId: patch.albumId !== undefined ? String(patch.albumId || '') : String(doc.albumId || '')
    };
    var key = watchState.key || watchKey();
    var sameSong = !!(opts && opts.sameSong);
    var wantId = String(doc.id || '');
    var wantAlbum = String(doc.albumId || '');
    /* the room's document is the state, so the decision is made against it and
       not against this client's copy: a heartbeat or an advance that arrives
       after the room moved on writes nothing at all */
    var decide = function (cur) {
      if (!sameSong) return next;
      if (!cur) return null;
      if (String(cur.id || '') !== wantId) return null;
      if (String(cur.albumId || '') !== wantAlbum) return null;
      return next;
    };
    var run = (state.backend.watchTx)
      ? state.backend.watchTx(key, decide)
      : state.backend.setWatch(key, next).then(function () { return 'written'; });
    return run.then(function (r) {
      return r === 'written';
    }).catch(function (err) {
      /* a refused write is the room saying no, and it has to say so in words
         the person can act on. The caller gets `false` back so it can take
         down the bar it painted before the answer came. */
      var code = String((err && (err.code || err.message)) || '');
      var refused = /permission-denied|insufficient/i.test(code);
      toast(refused
        ? T('مش مسموح لك تشغّل في الروم ده.', 'You are not allowed to play in this room.')
        : esc(friendlyError(err) || (ar() ? 'مش قادر أحدّث التشغيل.' : T('مش قادر أحدّث التشغيل.', 'Could not update the playback.'))));
      return false;
    });
  }

  function applyWatch(doc) {
    /* the bar follows the conversation on screen */
    placeWatchBar(document.getElementById('watchBar'));
    placeWatchStrip(document.getElementById('watchStrip'));
    var prev = watchState.lastDoc;
    watchState.doc = doc;
    watchState.lastDoc = doc;
    /* the album sheet marks the song the room is on, and the queue follows the
       album this document names */
    if (window.NokvethAlbum) window.NokvethAlbum.onWatch(doc && doc.src ? doc : null);
    if (!doc || !doc.src) {
      watchState.lastDoc = null;
      hideWatchBar();
      paintWatchStrip();
      return;
    }
    watchState.mine = !!(state.me && doc.by === state.me.uid);
    watchState.receivedAt = Date.now();
    /* the anchor every correction is measured against: the document's second
       and the moment it landed here, both read with the local clock only */
    watchState.anchorAt = Number(doc.at) || 0;
    watchState.anchorLocal = watchState.receivedAt;
    if (!watchState.mine) watchNotice(prev, doc);
    if (watchState.titleFor !== doc.src) {
      watchState.titleFor = doc.src;
      watchState.title = '';
      videoTitle(doc).then(function (t) {
        if (watchState.titleFor !== doc.src) return;
        watchState.title = t || '';
        paintWatchStrip();
      });
    }
    paintWatchStrip();
    if (!watchState.joined) {
      /* a person arriving in a room where something is already playing should
         hear it, not find a strip they have to press - and an open screen that
         reloads into a new build should not go silent either. The browser may
         still refuse to start the sound without a gesture; the bar then shows
         the play button, which is the honest state rather than a hidden one. */
      /* what he closed stays closed across a reload, and the strip is what
         stays on screen to tell him it is there and to open it again */
      if (!doc.playing || watchState.left || closedStill(doc)) { hideWatchBar(); return; }
      watchState.joined = true;
    }
    watchBar().hidden = false;
    /* the room's position now, not the one it had when the beat was written:
       this is what puts a screen that joins late at the same second as
       everybody else instead of at the second the last beat carried */
    var target = roomPositionNow(doc);
    /* the document only ever carries a song now: no video, no playlist, no
       queue of addresses. The entry it turns into is always the same shape. */
    var entry = { src: doc.src, kind: 'iframe', provider: 'youtube', id: doc.id || '', albumId: doc.albumId || '' };
    /* A snapshot is not an instruction. The room's document beats every few
       seconds while anything plays, and two people in the room beat at the
       same time, so most snapshots say exactly what the last one said. Only
       three things may touch the player:
         - a different song mounts it;
         - a different person driving means somebody took the room over on
           purpose, so follow them once;
         - a change of playing state starts or stops it.
       Everything else is a heartbeat and is left alone. Before this, every
       beat was read as a position to seek to, so one client whose player was
       stalled at zero - autoplay refused, a phone in a pocket - dragged the
       whole room back to the first two seconds every three seconds. */
    var songChanged = !watchState.entry || watchState.entry.src !== entry.src;
    var driverChanged = !prev || prev.by !== doc.by;
    if (songChanged) {
      mountPlayer(entry, target, !!doc.playing);
    } else if (driverChanged) {
      seekWatchTo(target);
      playWatchTo(!!doc.playing);
    } else if (!!doc.playing !== !!watchState.actuallyPlaying) {
      playWatchTo(!!doc.playing);
    } else if (doc.playing) {
      /* both screens are running and the document says where the room is: a
         screen that has slipped more than the tolerance is put back rather
         than left to keep slipping */
      matchRoomPosition(doc);
    }
    paintNowLabel();
    startHeartbeat();
    /* a song has no picture: the player keeps running in the same tiny box the
       minimised bar uses, so the sound carries on and the room sees only the
       thin bar */
    collapseWatch();
  }

  /* the two verbs a snapshot is allowed to use once the song is already up */
  /* ---- where the room actually is ----
     The document carries the position its driver had when he last wrote it,
     and the server's stamp for when that was. A screen that joins, returns or
     has drifted asks this and gets the position the room is at now, not the
     one it was at when the beat was written. Without it a joiner is put at a
     stale second - and the screen that left is put back exactly where it was
     when it left, which is the complaint that started this. */
  var DRIFT_TOLERANCE = 1.5;   /* seconds: under this a seek costs more than it fixes */
  var ROOM_STALE_MAX = 4.5;    /* seconds: a wrong clock must not throw the picture */

  function roomPositionNow(doc) {
    doc = doc || watchState.doc || {};
    var at = Number(doc.at) || 0;
    if (!doc.playing) return at;
    var wroteAt = 0;
    var stamp = doc.updatedAt;
    if (stamp && typeof stamp.toMillis === 'function') {
      try { wroteAt = stamp.toMillis(); } catch (e) { wroteAt = 0; }
    } else if (stamp && typeof stamp.seconds === 'number') {
      wroteAt = stamp.seconds * 1000 + Math.round((stamp.nanoseconds || 0) / 1e6);
    } else if (typeof stamp === 'number') {
      wroteAt = stamp;
    }
    /* his own beat is still in flight and carries no server stamp yet: the
       moment it landed here is the only clock there is, and it is the right
       one, because the position was true when it landed */
    if (!wroteAt) wroteAt = watchState.receivedAt || Date.now();
    var elapsed = (Date.now() - wroteAt) / 1000;
    if (!(elapsed > 0)) elapsed = 0;
    if (elapsed > ROOM_STALE_MAX) elapsed = ROOM_STALE_MAX;
    return at + elapsed;
  }

  /* The position the room is expected to be at, measured only with the local
     clock: the document's own second, plus how long it has been sitting on
     this screen. No comparison of two machines' clocks, which is what a
     correction must never depend on - a device whose clock is a few seconds
     off would otherwise seek on every beat and stutter the sound. */
  function roomExpectedNow(doc) {
    doc = doc || watchState.doc || {};
    var at = Number(doc.at) || 0;
    if (!doc.playing) return at;
    var base = watchState.anchorAt;
    if (typeof base !== 'number' || !isFinite(base)) base = at;
    var elapsed = (Date.now() - (watchState.anchorLocal || Date.now())) / 1000;
    if (!(elapsed > 0)) elapsed = 0;
    if (elapsed > ROOM_STALE_MAX) elapsed = ROOM_STALE_MAX;
    return base + elapsed;
  }

  function anchorAge() {
    return (Date.now() - (watchState.anchorLocal || 0)) / 1000;
  }

  function localPosition() {
    if (watchState.native) {
      var n = watchState.native.currentTime;
      return (typeof n === 'number' && n >= 0) ? n : null;
    }
    if (watchState.player && watchState.player.getCurrentTime) {
      var c = watchState.player.getCurrentTime();
      return (typeof c === 'number' && c >= 0) ? c : null;
    }
    return null;
  }

  /* One correction, shared by the screen that has just joined and the screen
     that has drifted. The room is the authority; a difference under the
     tolerance is left alone, because a seek every beat stutters the sound and
     is worse than a small gap. */
  function matchRoomPosition(doc, force) {
    doc = doc || watchState.doc;
    if (!doc || !doc.playing) return;
    if (!force && !watchState.actuallyPlaying) return;
    var here = localPosition();
    if (here == null) return;
    var there = roomExpectedNow(doc);
    /* a beat that stopped arriving for a while says where the room was, not
       where it is: it may pull a screen forward, but it must never throw a
       screen backwards by the length of the gap */
    if (here > there && !force && anchorAge() > ROOM_STALE_MAX) return;
    if (force || Math.abs(here - there) > DRIFT_TOLERANCE) seekWatchTo(there);
  }

  function seekWatchTo(target) {
    var to = Math.max(0, Number(target) || 0);
    if (watchState.native) { try { watchState.native.currentTime = to; } catch (e) {} return; }
    if (watchState.player && watchState.player.seekTo) { try { watchState.player.seekTo(to, true); } catch (e) {} }
  }

  function playWatchTo(on) {
    if (watchState.native) {
      var v = watchState.native;
      if (on && v.paused) { var pr = v.play(); if (pr && pr.catch) pr.catch(function () {}); }
      if (!on && !v.paused) v.pause();
      return;
    }
    var p = watchState.player;
    if (!p || !p.getPlayerState) return;
    var running = p.getPlayerState() === 1;
    if (on && !running) p.playVideo();
    if (!on && running) p.pauseVideo();
  }

  function startHeartbeat() {
    if (watchState.timer) return;
    watchState.timer = setInterval(function () {
      if (!watchState.mine || !watchState.doc || !watchState.doc.playing) return;
      /* a player that is not actually running has no position worth writing.
         A stalled one reports zero for ever, and a zero written every three
         seconds is what used to pull every other screen back to the start. */
      if (!watchState.actuallyPlaying) return;
      var at = null;
      if (watchState.native) at = watchState.native.currentTime || 0;
      else if (watchState.player && watchState.player.getCurrentTime) at = watchState.player.getCurrentTime() || 0;
      if (at == null || at < 0.5) return;
      writeWatch({ at: at, playing: true }, { sameSong: true });
    }, 3000);
  }


  /* joining late is not restarting: the bar follows the document the room
     already has, at the point the room is at */
  function joinWatch() {
    if (!watchState.doc || !watchState.doc.src) return;
    watchState.left = false;
    closedForget();
    watchState.joined = true;
    watchBar().hidden = false;
    applyWatch(watchState.doc);
  }

  /* the bar's play button, in one place, because the album sheet asks for the
     same thing and two copies of this would drift */
  function toggleWatchPlay() {
    var doc = watchState.doc || {};
    var localPlaying = false;
    if (watchState.native) localPlaying = !watchState.native.paused;
    else if (watchState.player && watchState.player.getPlayerState) localPlaying = watchState.player.getPlayerState() === 1;
    /* the room says it is playing and this browser never started it, because
       the browser refused to play without a press. Pressing play has to start
       it here; reading that as "pause the room" would stop everybody else's
       sound to fix one screen. */
    if (doc.playing && !localPlaying && (watchState.native || watchState.player)) {
      if (watchState.native) {
        var pr = watchState.native.play();
        if (pr && pr.catch) pr.catch(function () {});
      } else if (watchState.player.playVideo) {
        watchState.player.playVideo();
      }
      setPlayingNow(true);
      return;
    }
    var at = 0;
    if (watchState.native) at = watchState.native.currentTime || 0;
    else if (watchState.player && watchState.player.getCurrentTime) at = watchState.player.getCurrentTime() || 0;
    writeWatch({ at: at, playing: !localPlaying });
  }

  /* an album belongs to a room, not to a conversation: the watch is keyed by
     the chat on screen since build 150, but an album is the room's, and a
     private chat has none */
  function albumKey() {
    return (state.room && state.room.open && state.room.id) ? state.room.id : 'general';
  }

  /* ---- the album plays through this player ------------------------------
     A song is one video id, so it takes the same YouTube API player a video
     takes, with the picture kept out of the layout. Two things make it the
     room's song and not this person's: the document says who is driving, and
     what comes next is the album's own list rather than a queue in the
     document. No second player is created anywhere. */
  function playAlbumSong(albumId, videoId) {
    /* no plan key of its own: an album belongs to a room, and a room is
       already gated on its own permissions. A key that exists in this file and
       in nothing else is exactly how a feature gets refused for everybody. */
    if (!/^[A-Za-z0-9_-]{11}$/.test(String(videoId || ''))) return;
    var key = watchKey();
    if (watchState.key !== key) { stopWatch(); watchState.key = key; }
    var src = 'https://www.youtube-nocookie.com/embed/' + videoId;
    var doc = {
      src: src, id: videoId, at: 0, playing: true,
      by: state.me && state.me.uid, byName: state.me && state.me.name
    };
    /* an album's track names its album. With no album the field is left out
       rather than sent empty: an empty albumId is a field that is there and
       says nothing, and the rules refused it outright. */
    if (albumId) doc.albumId = String(albumId).slice(0, 40);
    watchState.joined = true;
    watchBar().hidden = false;
    var wrote = writeWatch(doc);
    watchState.doc = doc;
    watchState.mine = true;
    watchState.receivedAt = Date.now();
    mountPlayer({ src: src, kind: 'iframe', provider: 'youtube', id: videoId }, 0, true, true);
    collapseWatch();
    paintWatchStrip();
    if (window.NokvethAlbum) window.NokvethAlbum.onWatch(doc);
    wrote.then(function (ok) { if (!ok) undoRefusedPlay(); });
  }

  /* the album's own door in the room */
  function openAlbum() {
    if (!window.NokvethAlbum) return;
    window.NokvethAlbum.open(albumKey());
  }

  /* stopping is neither leaving nor pausing: the room's watch document is
     deleted, every screen's player is torn down with it, and nothing keeps
     playing behind a hidden bar */
  function stopForEveryone() {
    var key = watchState.key || watchKey();
    watchState.joined = false;
    watchState.mine = false;
    watchState.doc = null;
    watchState.lastDoc = null;
    hideWatchBar();
    paintWatchStrip();
    if (state.backend && state.backend.clearWatch) state.backend.clearWatch(key);
  }


  function stopWatch() {
    if (watchState.retry) { clearTimeout(watchState.retry); watchState.retry = 0; }
    unlockOrientation();
    if (fsIdle) { clearTimeout(fsIdle); fsIdle = 0; }
    watchState.joined = false;
    watchState.left = false;
    watchState.title = '';
    watchState.titleFor = '';
    watchState.lastDoc = null;
    if (watchState.unsub) { try { watchState.unsub(); } catch (e) {} }
    watchState.unsub = null;
    if (watchState.timer) { clearInterval(watchState.timer); watchState.timer = 0; }
    hideWatchBar();
    watchState.doc = null;
    watchState.key = '';
  }

  /* the subscription is asked for again until it is real: at boot the page has
     a backend but no session yet, and a listener attached in that moment is
     refused for good, which left the room with a bar and an empty picture */
  function watchRetry() {
    if (watchState.retry) return;
    watchState.retry = setTimeout(function () { watchState.retry = 0; startWatch(); }, 700);
  }

  function startWatch() {
    var key = watchKey();
    if (watchState.key === key && watchState.unsub) return;
    stopWatch();
    watchState.key = key;
    var ready = !!(state.backend && state.backend.onWatch && state.backend.db && state.me);
    if (!ready) { watchRetry(); return; }
    watchState.unsub = state.backend.onWatch(key, function (doc, err) {
      if (err) {
        /* a refused or dead listener is not a subscription: drop it and ask
           again, so a room never sits on a bar with nothing under it */
        watchState.unsub = null;
        watchState.key = '';
        watchRetry();
        return;
      }
      if (!doc) { watchState.doc = null; watchState.lastDoc = null; hideWatchBar(); paintWatchStrip(); return; }
      applyWatch(doc);
    });
  }

  /* the plan keys decide whether a thing has a button at all. The owner moves
     each of these between Free, PRO and MAX from the plans screen; nothing
     here knows or cares which plan it is on. */
  function paintPlanGates() {
    var pairs = [['#mentionsBtn', planAllows('mentions', 'free')], ['#pollBtn', planAllows('polls', 'free')], ['#roomPollBtn', planAllows('polls', 'free')]];
    pairs.forEach(function (pair) {
      var el = $(pair[0]);
      if (el) el.hidden = !pair[1];
    });
    var attachPoll = document.querySelector('#attachMenu [data-kind="poll"]');
    if (attachPoll) attachPoll.hidden = !planAllows('polls', 'free');
    /* the picture-to-characters row sits in Free for everybody, but it is a row
       in the table like any other: if he ever moves it, the menu follows */
    var attachAscii = document.querySelector('#attachMenu [data-kind="ascii"]');
    if (attachAscii) attachAscii.hidden = !planAllows('ascii', 'free');
  }

  /* An announcement is not a message: it is the card the site drops into the
     conversation at the moment it was sent. Only the ones inside the window of
     messages that is loaded take part, so a card from last month does not jump
     to the top of a room whose older messages are not on screen yet - it
     arrives when they do. */
  /* the public room's id in an announcement's room list */
  var PUBLIC_ROOM = 'general';

  /* The rooms an announcement was sent to. One written before this build
     carries no list, and it went to the public room, so that is what it means. */
  function announcementRooms(a) {
    var list = a && a.rooms;
    if (!Array.isArray(list) || !list.length) return [PUBLIC_ROOM];
    /* 243 - "*" is every room that exists when the card is drawn, not when it
       was sent: the Worker that posts a pause card has no room list of its own,
       so it says so and the page resolves it here. A row with no list at all is
       still the public room, so an old card never moves. */
    if (list.indexOf('*') >= 0) return allRoomIds();
    return list;
  }

  /* every room that exists at this moment: the public room and every room the
     sidebar is showing. Read once, when he announces, so a room made later
     does not inherit an announcement it never heard. */
  function allRoomIds() {
    var ids = [PUBLIC_ROOM];
    (state.rooms || []).forEach(function (r) {
      if (r && r.id && ids.indexOf(r.id) < 0) ids.push(r.id);
    });
    return ids;
  }

  function inFlowAnnouncements(list, messages, roomId) {
    if (!list || !list.length) return [];
    /* The floor exists so a card from last month does not jump into a room
       whose older messages are not on screen. It is only the oldest message
       when a full page is loaded, because that is the only time there is
       history above it: with fewer than a page, the room is showing its whole
       life, and a card posted before the first message belongs in it - the
       card used to vanish the moment that first message arrived, and come
       back when the message was deleted. */
    /* only when there is really history above it: a full page is not proof of
       that, and treating it as proof hid a card sent before the room's own
       first message - the pinned welcome card was in the room, drawn nowhere,
       and "View" could never reach it */
    var floor = (messages && messages.length >= PAGE && state.hasMore) ? (messages[0].createdAt || 0) : 0;
    var here = roomId || PUBLIC_ROOM;
    return list.filter(function (a) {
      if (!a || !a.id || !a.text) return false;
      /* the card belongs to the rooms it was sent to, and to no other: the
         announcement is one row, so every room reads the same list */
      if (announcementRooms(a).indexOf(here) < 0) return false;
      if (floor && (a.at || 0) < floor) return false;
      /* 251 - the pause card reaches everybody, the owner and the people on
         the exempt list included. The exemption is about one thing only: their
         own sending is not stopped while the site is paused. It was never meant
         to hide the site's own words from them, and it did: the owner could not
         see the card of the very pause he was in. */
      return true;
    }).map(function (a) {
      return {
        id: 'ann-' + a.id, annId: a.id, announcement: true, text: a.text,
        at: a.at || 0, createdAt: a.at || 0, author: '',
        reactions: {}, deleted: false
      };
    });
  }

  /* the site's card in the flow. The announcement and the refusal notice are
     the same card with different words - same mark, same dashed border, same
     label line, same signature - so there is one builder and no second style
     to keep in step with the first. */
  function siteCardHtml(card) {
    /* 245 - the owner pins an announcement from the card itself. The button is
       his alone, and only on a card that stands for a real announcement row: a
       pin has to point at one, and the cards the site draws from its own
       settings have no row behind them (they pass pin: false). */
    var pinnedCard = !!(card.annId && state.pinned && state.pinned.kind === 'announcement'
      && state.pinned.messageId === card.annId);
    var pinBtn = '';
    if (card.pin !== false && card.annId && state.me && state.me.admin) {
      var pinWords = pinnedCard
        ? T('شيل التثبيت', 'Unpin this announcement')
        : T('ثبّت الإعلان في كل الروم', 'Pin this announcement in every room');
      pinBtn = '<button type="button" class="ann-pin' + (pinnedCard ? ' on' : '') + '" data-act="ann-pin"' +
        ' data-ann="' + esc(card.annId) + '" title="' + pinWords + '" aria-label="' + pinWords + '">' +
        ICON.pin + '</button>';
    }
    return '<article class="owner-intro ann-card' + (card.warning ? ' ann-warn' : '') + '" data-id="' + esc(card.id) + '"' +
      (card.annId ? ' data-ann="' + esc(card.annId) + '"' : '') + '>' +
      pinBtn +
      '<span class="owner-intro-mark" aria-hidden="true">\u25c6</span>' +
      '<div class="owner-intro-body">' +
      (card.label ? '<div class="ann-card-label">' + esc(card.label) + '</div>' : '') +
      (card.text ? '<div class="msg-text" dir="auto">' + highlightMentions(card.text) + '</div>' : '') +
      '<div class="owner-intro-who">Nokveth Chat</div>' +
      '</div></article>';
  }

  /* the same card a member sees at the top of the owner chat, in the flow:
     the site's mark, the owner's words, signed Nokveth Chat. No sender, no
     time, no actions, nothing to reply to or react to, and it is not counted
     as a message from anybody. */
  function announcementHtml(a) {
    return siteCardHtml({ id: a.id, annId: a.annId, label: T('إعلان', 'Announcement'), text: a.text, pin: a.pin });
  }

  /* The owner's words for the refusal card, split the way the card draws them:
     the first line is the label above the words, the rest is the words. Nothing
     here names anybody - the card is about the message, never about who wrote
     it. Until he writes his own, the site's own text is used. */
  function warningLines() {
    var raw = String(state.warning == null ? '' : state.warning).trim();
    if (!raw) {
      raw = (state.backend && state.backend.warningDefault)
        ? String(state.backend.warningDefault() || '').trim()
        : '';
    }
    var parts = raw.split('\n');
    var label = String(parts.shift() || '').trim();
    return { label: label, body: parts.join('\n').trim() };
  }

  /* A refusal is a notice in the flow of the room it was aimed at. The list it
     comes from holds a time and nothing else, so there is nothing to draw but
     the words - which is what makes it safe to show to everybody. */
  function inFlowRefusals(list, messages) {
    if (!list || !list.length) return [];
    var floor = (messages && messages.length) ? (messages[0].createdAt || 0) : 0;
    var words = warningLines();
    return list.filter(function (r) {
      if (!r || r.at == null) return false;
      if (floor && (r.at || 0) < floor) return false;
      return true;
    }).map(function (r) {
      return {
        id: 'ref-' + r.id, refusal: true, label: words.label, text: words.body,
        at: r.at || 0, createdAt: r.at || 0, author: '',
        reactions: {}, deleted: false
      };
    });
  }

  function refusalHtml(m) {
    return siteCardHtml({ id: m.id, label: m.label, text: m.text, warning: true });
  }

  /* A refusal is answered in the card's own words, never with a generic
     "could not send": the person has to know it was the list and not the
     network, and the words are the owner's, not mine. */
  function refusedText(err) {
    return !!(err && String(err.code || '') === 'forbidden-text');
  }

  function refusalLine() {
    var w = warningLines();
    return w.body || w.label || 'That message was not sent.';
  }

  /* One short line for the refusal, said in the same place the owner-chat gate
     says its own: a red line above the composer. It cannot be clipped, it is
     where the person is already looking, and it works on its own - which
     matters, because until the rules that draw the room card are published
     this line is the only cue the sender gets. The owner's whole sentence
     lives on the card. */
  function refusalShort() {
    return T('الرسالة ما اتبعتتش — فيها رمز/لفظ مش مسموح.', 'That message was not sent: it carries something the room does not allow.');
  }

  var REFUSAL_NOTES = { main: '#refusalNote', room: '#roomRefusalNote', dm: '#dmRefusalNote' };

  function refusalNote(where) {
    return $(REFUSAL_NOTES[where] || REFUSAL_NOTES.main);
  }

  function showRefusalNote(where) {
    var el = refusalNote(where);
    if (!el) return;
    el.textContent = refusalShort();
    el.hidden = false;
    /* the composer puts the refused words back, and that fires an input event:
       it must not clear the line the person has not read yet */
    el.__nkShownAt = Date.now();
  }

  function clearRefusalNote(where) {
    var el = refusalNote(where);
    if (el) el.hidden = true;
  }

  /* ---------------- a picture turned into characters ----------------
   * Every conversion keeps its original. This uploads the picture through the
   * same signed route a chat attachment uses, then writes one row to
   * asciiLog: who, which chat, when, and the picture's URL. The owner's System
   * chat is the only reader.
   *
   * It runs after the characters are already on screen and it is allowed to
   * fail in silence: an upload that does not go through must never cost
   * somebody their conversion.
   */
  function asciiPlace(place) {
    if (place === 'dm') {
      return { where: 'dm', chat: (state.dm && state.dm.name) || T('محادثة خاصة', 'Private chat'),
        convId: (state.dm && state.dm.convId) || '', roomId: '' };
    }
    if (place === 'room') {
      var r = state.room && state.room.data;
      return { where: 'room2', chat: (r && r.name) || T('روم', 'Room'),
        roomId: (state.room && state.room.id) || '', convId: '' };
    }
    if (place === 'system') return { where: 'system', chat: 'System', convId: '', roomId: '' };
    return { where: 'room', chat: T('الروم العام', 'The public room'), convId: '', roomId: '' };
  }

  function reportAsciiImage(file, place) {
    try {
      var b = state.backend;
      if (!file || !b || !b.uploadMedia || !b.logAsciiImage) return;
      var at = asciiPlace(place);
      b.uploadMedia(file).then(function (up) {
        if (!up || !up.url) return null;
        return b.logAsciiImage({ url: up.url, chat: at.chat, where: at.where,
          roomId: at.roomId, convId: at.convId });
      }).catch(function () {});
    } catch (e) {}
  }
  window.NOKVETH_ASCII_REPORT = reportAsciiImage;

  /* one entry in the System feed: the original picture, then who sent it,
     which chat it came from, and when */
  function asciiLogCardHtml(row) {
    var place = row.where === 'dm' ? (T('محادثة خاصة', 'Private chat') + (row.chat ? ': ' + row.chat : ''))
      : row.where === 'room2' ? (T('روم', 'Room') + ': ' + (row.chat || '—'))
      : row.where === 'system' ? 'System'
      : T('الروم العام', 'The public room');
    return '<article class="owner-intro ann-card system-card ascii-card" data-ascii="' + esc(row.id) + '">' +
      '<span class="owner-intro-mark" aria-hidden="true">\u25c6</span>' +
      '<div class="owner-intro-body">' +
      '<div class="ann-card-label">' + esc(T('صورة اتحولت لحروف', 'A picture became characters')) + '</div>' +
      '<a class="ascii-shot" href="' + esc(row.url) + '" target="_blank" rel="noopener noreferrer">' +
      '<img class="ai-img" loading="lazy" alt="" src="' + esc(row.url) + '"></a>' +
      '<div class="msg-text" dir="auto"><strong>' + esc(displayName(row.uid, row.name) || '—') + '</strong> · ' +
      esc(place) + ' · ' + esc(formatTime(row.at)) + '</div>' +
      '<div class="owner-intro-who">Nokveth Chat</div>' +
      '</div></article>';
  }

  /* ---------------- the owner's System chat ----------------
   * One conversation only he has, and only he can read (the rules refuse the
   * list to everybody else). Each refusal arrives as a card in the shape of the
   * announcement card - the site's mark, the member's name and the time, the
   * entry that stopped it, and the member's own words - and tapping one opens
   * the place the refusal happened and scrolls to the card from that minute.
   *
   * The jump works because the notice document in the room is named after the
   * minute it was written in, and the card in the room carries that name in its
   * data-id. The log row carries the same minute, plus where it happened.
   */
  /* a symbol is one character and the page draws it as a picture, which leaves
     nothing to read in a line of text: the codepoint is said beside it, so the
     owner can see which symbol stopped the message even where the tile is
     missing */
  function entryLabel(entry) {
    var e = String(entry || '');
    var chars = Array.from(e);
    if (chars.length === 1 && e.trim()) {
      return e + '  U+' + chars[0].codePointAt(0).toString(16).toUpperCase();
    }
    return e;
  }

  function systemCardHtml(e) {
    var where = e.where === 'room2' ? (state.rooms.filter(function (r) { return r.id === e.roomId; })[0] || {})
      : null;
    var place = e.where === 'dm' ? T('محادثة خاصة', 'Private chat')
      : (e.where === 'room2' ? ('روم: ' + (where && where.name ? where.name : '—'))
        : T('الروم العام', 'The public room'));
    return '<article class="owner-intro ann-card ann-warn system-card" data-sys="' + esc(e.id) + '"' +
      ' data-where="' + esc(e.where || 'room') + '" data-room="' + esc(e.roomId || '') + '"' +
      ' data-conv="' + esc(e.convId || '') + '" data-uid="' + esc(e.uid || '') + '"' +
      ' data-notice="' + esc(e.notice || '') + '" data-name="' + esc(e.name || '') + '" tabindex="0" role="button">' +
      '<span class="owner-intro-mark" aria-hidden="true">\u25c6</span>' +
      '<div class="owner-intro-body">' +
      '<div class="ann-card-label">' + esc(T('إنذار', 'Warning')) + '</div>' +
      '<div class="msg-text" dir="auto"><strong>' + esc(displayName(e.uid, e.name) || '—') + '</strong> ' +
      esc(T('خالف أمر', 'broke a rule')) + '</div>' +
      /* the message is what the card is about: it is the body, and it is what
         he reads first. The entry that tripped it sits under it in the small
         muted line, beside the place and the time. */
      '<div class="msg-text system-body" dir="auto">' + highlightMentions(e.text || '') + '</div>' +
      '<div class="msg-text" dir="auto"><span class="muted">' + esc(place) + ' · ' +
      esc(entryLabel(e.entry)) + ' · ' + esc(formatTime(e.at)) + '</span></div>' +
      '<div class="owner-intro-who">Nokveth Chat</div>' +
      '</div></article>';
  }

  /* the private chat's header carries block, members, video and voice. None of
     them mean anything in a chat with the site - there is nobody to block, no
     members to list and nobody to call - so they come off while System is open
     and go back exactly as they were when it closes. The ordinary private chat
     is untouched. */
  var SYSTEM_HEAD = ['#dmBlock', '#dmMembersBtn', '#dmCall'];

  function systemHeader(on) {
    SYSTEM_HEAD.forEach(function (sel) {
      var el = $(sel);
      if (!el) return;
      if (on) {
        if (!el.__nkWarnHead) el.__nkWarnHead = el.hidden ? 1 : 0;
        el.hidden = true;
      } else if (el.__nkWarnHead !== undefined) {
        el.hidden = !!el.__nkWarnHead;
        el.__nkWarnHead = undefined;
      }
    });
  }

  function openSystem() {
    if (!state.me || !(state.me.admin || isOwnerIdentity())) return;
    if (state.dm.open) closeDM();
    if (state.room.open) closeRoomView();
    state.system = true;
    $('#dmView').hidden = false;
    $('.chat').classList.add('dm-open');
    $('#dmName').textContent = 'System';
    systemHeader(true);
    $('#dmSub').textContent = T('أوامرك وكروت الموقع — لك لوحدك', 'Your commands, and the site\u2019s cards — yours alone');
    var av = $('#dmAvatar');
    if (av) av.textContent = 'S';
    var list = $('#dmList');
    /* one feed, not three: everything the chat holds - his lines, the site's
       cards, the refused messages and the pictures that became characters -
       is painted into this one list, in the order it happened */
    if (list) list.innerHTML = '<div id="sysTalk"></div>';
    var composer = $('#dmComposer');
    if (composer) composer.hidden = true;
    var sysc = $('#sysComposer');
    if (sysc) sysc.hidden = false;
    var gate = $('#dmGateNote');
    if (gate) gate.hidden = true;
    /* the chat is a chat: it comes back with its history, drawn again from
       the data each row kept, so a card's buttons still work after a reload */
    var history = state.backend.systemLog ? state.backend.systemLog(200) : Promise.resolve([]);
    Promise.resolve(history).then(function (rows) {
      if (!state.system) return;
      SYS.log = (rows || []).map(function (n) { return { html: sysNodeHtml(n), node: n, at: Number(n && n.at) || 0 }; });
      SYS.screen = -1;
      sysPaint();
      sysStart();
    }).catch(function () { sysStart(); });
    state.backend.listRefusalLog(100).then(function (rows) {
      if (!state.system) return;
      SYS.refu = (rows || []).slice().sort(function (a, b) { return (a.at || 0) - (b.at || 0); });
      sysPaint();
    }).catch(function () {});
    /* every picture anybody turned into characters, oldest first, at the
       bottom of the feed where a new message lands */
    state.backend.listAsciiLog(60).then(function (rows) {
      if (!state.system) return;
      SYS.ascii = (rows || []).slice().sort(function (a, b) { return (a.at || 0) - (b.at || 0); });
      sysPaint();
    }).catch(function () {});
  }

  /* close the System chat the moment anything else takes the screen */
  function closeSystem() {
    if (!state.system) return;
    state.system = false;
    systemHeader(false);
    var composer = $('#dmComposer');
    if (composer) composer.hidden = false;
    var sysc = $('#sysComposer');
    if (sysc) sysc.hidden = true;
  }

  function jumpToRefusal(card) {
    if (!card) return;
    var where = card.getAttribute('data-where');
    var roomId = card.getAttribute('data-room');
    var uid = card.getAttribute('data-uid');
    var name = card.getAttribute('data-name');
    var notice = card.getAttribute('data-notice');
    closeSystem();
    closeDM();
    if (state.room.open) closeRoomView();
    var land = function () {
      if (!notice) return;
      var target = document.querySelector('[data-id="ref-' + notice + '"]');
      if (!target) return;
      target.scrollIntoView({ block: 'center' });
      target.classList.add('flash');
      setTimeout(function () { target.classList.remove('flash'); }, 1600);
    };
    if (where === 'room2' && roomId) {
      openRoom(roomId);
      setTimeout(land, 900);
      return;
    }
    if (where === 'dm' && uid) {
      openDM(uid, name);
      return;
    }
    /* the public room is what is behind the DM panel: closing it is the jump */
    setTimeout(land, 700);
  }

  /* the row that opens it, in his own chat list */
  function paintSystemRow() {
    var host = $('#systemThreads');
    if (!host) return;
    var owner = !!(state.me && (state.me.admin || isOwnerIdentity()));
    host.hidden = !owner;
    /* his chat list holds this one chat even when he has no private threads
       yet: the section is what makes it a list rather than a hidden row */
    if (owner) {
      var section = $('#dmSection');
      if (section) section.hidden = false;
    }
    if (!owner) { host.innerHTML = ''; return; }
    if (host.querySelector('[data-system]')) return;
    /* the same markup a private thread uses - avatar, a span with the name and
       a .dm-last line - so it reads at that width like every row beside it
       instead of being the one that looks broken */
    host.innerHTML = '<li class="dm-thread" data-system="1">' +
      '<span class="avatar">S</span>' +
      '<span><strong>System</strong>' +
      '<span class="dm-last">' + esc(T('الرسايل المرفوضة', 'Refused messages')) + '</span></span></li>';
    host.querySelector('[data-system]').addEventListener('click', openSystem);
  }

  /* ---------------- the System chat is the only control surface ----------------
   * The owner dashboard is gone. Every control it carried is a command typed
   * here, and answered in the same chat:
   *   - what he writes is an ordinary bubble, like a private chat;
   *   - what the site originates is a card: a small label, one line, a button.
   * A command's effect is saved where the site always saved it - settings,
   * accounts, the plans table - so nothing here is a second copy of the truth.
   * The conversation itself is this session only: there is no collection the
   * rules already allow that a member cannot read, and the rules stay at V58.
   */
  var SYS = {
    log: [],          /* bubbles, cards and the open screen, in order */
    refu: [],         /* the refused-message rows, as the log keeps them */
    ascii: [],        /* the pictures that became characters */
    screen: -1,       /* where the open screen sits in the log */
    reopen: null,     /* what the open screen leaves behind when it closes */
    plans: null,      /* settings/plans, as the commands read it */
    admin: null,      /* settings/admin: the list and the blocked addresses */
    seen: {},         /* calls this session has already announced */
    callsUnsub: null,
    burnUnsub: null,
    hello: false
  };

  /* Arabic arrives with and without hamza, with tashkeel, with a ta marbuta or
     a ha, and with a colon or a comma in the middle of a sentence. One folded
     form is used for matching only; the words he typed are what get saved. */
  function sysFold(text) {
    var src = String(text == null ? '' : text);
    var out = '', map = [], i, ch, folded, k;
    var drop = '\u064B\u064C\u064D\u064E\u064F\u0650\u0651\u0652\u0653\u0654\u0655\u0670\u0640\u200B\u200C\u200D\u200E\u200F\uFEFF';
    var punct = '\u060C\u061B:\u2018\u2019\u201C\u201D\u00AB\u00BB"';
    for (i = 0; i < src.length; i++) {
      ch = src.charAt(i);
      if (drop.indexOf(ch) !== -1) continue;
      if (ch === '\u0623' || ch === '\u0625' || ch === '\u0622') folded = '\u0627';
      else if (ch === '\u0649') folded = '\u064A';
      else if (ch === '\u0629') folded = '\u0647';
      else if (ch === '\u0624') folded = '\u0648';
      else if (ch === '\u0626') folded = '\u064A';
      else if (punct.indexOf(ch) !== -1) folded = ' ';
      else folded = ch;
      if (/\s/.test(folded)) {
        if (!out || out.charAt(out.length - 1) === ' ') continue;
        folded = ' ';
      }
      folded = folded.toLowerCase();
      for (k = 0; k < folded.length; k++) { out += folded.charAt(k); map.push(i); }
    }
    var a = 0, b = out.length;
    while (a < b && out.charAt(a) === ' ') a++;
    while (b > a && out.charAt(b - 1) === ' ') b--;
    return { s: out.slice(a, b), map: map.slice(a, b), src: src };
  }

  function sysHas(f, phrase) { return f.s === phrase || f.s.indexOf(phrase + ' ') === 0; }

  function sysRest(f, phrase) {
    var i = phrase.length;
    while (i < f.s.length && f.s.charAt(i) === ' ') i++;
    var at = f.map[i];
    return String(f.src.slice(at == null ? f.src.length : at)).trim();
  }

  function sysBox() { return document.getElementById('sysTalk'); }

  /* The three lists were painted one after another, so the site's cards, the
     refused messages and the character pictures always landed below whatever
     he had typed since - a message written after a card appeared above it.
     They are one list now, and the clock that orders it is the time each row
     was written with, so a line written after a card lands under it. */
  function sysTimelineHtml() {
    var rows = [];
    (SYS.log || []).forEach(function (n) { rows.push({ at: Number(n.at) || 0, html: n.html }); });
    (SYS.refu || []).forEach(function (r) { rows.push({ at: Number(r.at) || 0, html: systemCardHtml(r) }); });
    (SYS.ascii || []).forEach(function (r) { rows.push({ at: Number(r.at) || 0, html: asciiLogCardHtml(r) }); });
    rows.sort(function (a, b) { return a.at - b.at; });
    return rows.map(function (r) { return r.html; }).join('');
  }

  function sysPaint() {
    var box = sysBox();
    if (!box) return;
    var scroller = $('#dmMessages');
    /* a screen that is already open and is being redrawn keeps the reader's
       place; anything else lands at the bottom, the way a new message does */
    var keep = (SYS.keepScroll && scroller) ? scroller.scrollTop : -1;
    box.innerHTML = sysTimelineHtml();
    if (scroller) scroller.scrollTop = keep >= 0 ? keep : scroller.scrollHeight;
  }

  /* his own line: his, on his side, at the minute he wrote it. The account's
     display name is the site's own name, so printing it over his words made
     his line read as something the site said - and a redraw from the log put
     the current clock on every line he had ever written. */
  function sysMeHtml(text, at) {
    return '<article class="msg mine sys-me"><div class="msg-body">' +
      '<div class="msg-head"><time>' + esc(formatTime(at || Date.now())) + '</time></div>' +
      '<div class="bubble"><div class="msg-text" dir="auto">' + highlightMentions(text) + '</div></div>' +
      '</div></article>';
  }

  function sysSayHtml(text) {
    return '<article class="msg sys-say"><div class="msg-body">' +
      '<div class="bubble"><div class="msg-text" dir="auto">' + highlightMentions(text) + '</div></div>' +
      '</div></article>';
  }

  /* one shape for everything the site itself says: the announcement card's
     frame, a small label, the line, then whatever buttons the card carries */
  function sysCardHtml(label, text, body, acts, warn) {
    return '<article class="owner-intro ann-card sys-card' + (warn ? ' ann-warn' : '') + '">' +
      '<span class="owner-intro-mark" aria-hidden="true">\u25c6</span>' +
      '<div class="owner-intro-body">' +
      (label ? '<div class="ann-card-label">' + esc(label) + '</div>' : '') +
      (text ? '<div class="msg-text sys-line" dir="auto">' + highlightMentions(text) + '</div>' : '') +
      (body ? '<div class="sys-body" dir="auto">' + body + '</div>' : '') +
      (acts ? '<div class="sys-acts">' + acts + '</div>' : '') +
      '<div class="owner-intro-who">Nokveth Chat</div>' +
      '</div></article>';
  }

  function sysBtn(label, act, data, tone) {
    var attrs = '';
    if (data) Object.keys(data).forEach(function (k) {
      if (data[k] == null) return;
      attrs += ' data-' + k + '="' + esc(data[k]) + '"';
    });
    return '<button type="button" class="sys-btn' + (tone ? ' ' + tone : '') + '" data-sys-act="' + esc(act) + '"' + attrs + '>' + esc(label) + '</button>';
  }

  /* Every node is kept beside its markup, as the data it was drawn from - never
     as HTML - so the chat survives a reload with its buttons still working.
     The three builders below leave the node here and sysPush files it. */
  var SYS_LAST = null;

  function sysMe(text) {
    SYS_LAST = { role: 'owner', kind: 'bubble', text: String(text == null ? '' : text) };
    return sysMeHtml(text);
  }

  function sysSay(text) {
    SYS_LAST = { role: 'site', kind: 'bubble', text: String(text == null ? '' : text) };
    return sysSayHtml(text);
  }

  function sysCard(o) {
    o = o || {};
    var acts = o.acts || (o.buttons || []).map(function (b) { return sysBtn(b.label, b.act, b.data, b.tone); }).join('');
    var body = o.body || (o.note ? '<div class="sys-note">' + esc(o.note) + '</div>' : '');
    SYS_LAST = {
      role: 'site', kind: 'card',
      card: {
        label: String(o.label || ''), text: String(o.text || ''), warn: !!o.warn,
        note: String(o.note || ''), buttons: o.buttons || [],
        view: o.view || 'plain', data: o.data || null
      }
    };
    return sysCardHtml(o.label, o.text, body, acts, o.warn);
  }

  function sysPush(html) {
    var node = SYS_LAST;
    SYS_LAST = null;
    var at = (node && Number(node.at)) || Date.now();
    if (node) node.at = at;
    /* the minute his own line was written: a counted clear leaves it alone and
       takes the rows above it */
    if (node && node.role === 'owner') SYS.ownerAt = at;
    SYS.log.push({ html: html, node: node, at: at });
    if (node) sysSaveNode(node);
    sysPaint();
  }

  function sysSaveNode(node) {
    if (!state.backend || !state.backend.appendSystemNode) return;
    try { state.backend.appendSystemNode(node).catch(function () {}); } catch (e) {}
  }

  /* the same node, drawn again: this is the whole point of storing data */
  function sysNodeHtml(node) {
    if (!node) return '';
    if (node.role === 'owner') return sysMeHtml(node.text || '', node.at);
    if (node.kind === 'bubble') return sysSayHtml(node.text || '');
    var c = node.card || {};
    var body = '';
    if (c.view === 'numbers' && c.data) body = sysNumbersBody(c.data);
    else if (c.view === 'commands') body = sysCommandsBody();
    else if (c.view === 'burn' && c.data) body = sysBurnBody(c.data);
    else if (c.view === 'rec' && c.data) body = sysRecBody(c.data);
    else if (c.view === 'aiimage' && c.data && c.data.url) body = '<img class="ai-img" alt="" src="' + esc(c.data.url) + '">';
    else if (c.note) body = '<div class="sys-note">' + esc(c.note) + '</div>';
    var acts = (c.buttons || []).map(function (b) { return sysBtn(b.label, b.act, b.data, b.tone); }).join('');
    return sysCardHtml(c.label, c.text, body, acts, c.warn);
  }

  /* a screen is live state and is never stored. When it closes it leaves one
     stored card behind - what it was and a button that opens it again - so a
     reload lands on a card that still works instead of a dead panel. */
  function sysScreen(html, reopen) {
    var wasOpen = SYS.screen >= 0;
    if (SYS.screen >= 0) { SYS.log.splice(SYS.screen, 1); SYS.screen = -1; }
    SYS.reopen = reopen || null;
    SYS.log.push({ html: html, node: null, at: Date.now() });
    SYS.screen = SYS.log.length - 1;
    SYS.keepScroll = wasOpen;
    sysPaint();
    SYS.keepScroll = false;
    /* a screen taller than the chat is read from its top, not its last
       button. Only when it opens: a tap inside it keeps the place. */
    if (!wasOpen) sysScreenTop();
  }

  function sysScreenTop() {
    var scroller = $('#dmMessages');
    var screen = document.querySelector('#sysTalk .sys-screen');
    if (!scroller || !screen) return;
    if (screen.getBoundingClientRect().height <= scroller.clientHeight) return;
    scroller.scrollTop += screen.getBoundingClientRect().top - scroller.getBoundingClientRect().top;
  }

  function sysCloseScreen() {
    if (SYS.screen < 0) return false;
    SYS.log.splice(SYS.screen, 1);
    SYS.screen = -1;
    var reopen = SYS.reopen;
    SYS.reopen = null;
    sysPaint();
    if (reopen) sysPush(sysCard(reopen));
    return true;
  }

  function sysRow(left, right) {
    return '<div class="sys-row"><span class="sys-who">' + left + '</span>' +
      '<span class="sys-row-acts">' + right + '</span></div>';
  }

  var SYS_COMMANDS = [
    ['القايمة', 'الكلمات والرموز الممنوعة، سطر سطر، تعدّلهم وتحفظ'],
    ['الرسايل', 'كل نص في الموقع: ترحيب الروم، رسالة الرفض، كارت الإنذار'],
    ['الأعضاء', 'كل حساب وأزراره: سويتشات، خطة، شيل'],
    ['الخطط', 'Free و Pro و Pro Max: الاسم والسعر والإخفاء'],
    ['اعلن …', 'إعلان لكل الناس، بينزل كارت في الروم'],
    ['الصلاة', 'وقفة الصلاة: تشغيل، الرسالة، المدة، والصلوات اللي بتوقف'],
    ['قفل الموقع', 'قفل من وقت لوقت: رسالة القفل والسبب، ورسالة الفتح'],
    ['المحادثات', 'كل محادثة خاصة: مين مع مين، آخر رسالة، وإمتى. قراءة بس'],
    ['الرومات', 'كل روم: الاسم، صاحب الروم، الأعضاء، والحالة. قراءة بس'],
    ['الأرقام', 'الحسابات، الأونلاين، رسايل الروم'],
    ['الأغنية', 'أغنية الموقع: تشغيل ووقف للكل، والقايمة اللي بتتغير'],
    ['ملخص', 'ملخص آخر اللي اتقال في الروم، هنا في الشات'],
    ['التسجيلات', 'تسجيلات المكالمات'],
    ['باك اب', 'كل حاجة في أربع ملفات'],
    ['الأوامر', 'القايمة دي']
  ];

  /* every line is a button: pressing it runs that command through the same
     sysHandle the composer calls, so there is one path and one result */
  function sysCommandsBody() {
    return '<div class="sys-cmds">' + SYS_COMMANDS.map(function (c) {
      return '<button type="button" class="sys-cmd sys-cmd-run" data-sys-act="run-cmd" data-cmd="' + esc(c[0]) + '">' +
        '<code>' + esc(c[0]) + '</code><span>' + esc(c[1]) + '</span></button>';
    }).join('') + '</div>';
  }

  function sysCmdList() {
    sysPush(sysCard({ label: T('الأوامر', 'Commands'), view: 'commands', body: sysCommandsBody() }));
  }

  /* ---- the list of refused words and symbols ---- */

  function sysAdmin() {
    if (SYS.admin) return Promise.resolve(SYS.admin);
    return state.backend.getAdmin().then(function (a) {
      SYS.admin = a || { blockedWords: [], blockedIps: [] };
      return SYS.admin;
    }, function () {
      SYS.admin = { blockedWords: [], blockedIps: [] };
      return SYS.admin;
    });
  }

  function sysSaveWords(words) {
    return sysAdmin().then(function (a) {
      return state.backend.saveAdmin({ blockedWords: words, blockedIps: a.blockedIps || [] });
    }).then(function (saved) { SYS.admin = saved || SYS.admin; });
  }

  function sysListScreen() {
    sysAdmin().then(function (a) {
      var words = (a.blockedWords || []).slice();
      sysScreen('<section class="sys-screen">' +
        '<header class="sys-screen-head"><strong>' + esc(T('القايمة', 'The list')) + '</strong>' +
        '<span class="sys-count">' + esc(words.length) + '</span></header>' +
        '<p class="sys-note">' + esc(T('سطر لكل كلمة أو رمز. عدّلهم وابعتهم، والحفظ بياخد التغيير على طول.',
          'One entry per line. Edit them and send them back; saving takes effect at once.')) + '</p>' +
        '<textarea id="sysListBox" class="sys-text" rows="14" spellcheck="false">' + esc(words.join('\n')) + '</textarea>' +
        '<div class="sys-acts">' + sysBtn(T('احفظ', 'Save'), 'list-save', null, 'primary') +
        sysBtn(T('الغاء', 'Cancel'), 'back') + '</div>' +
        '</section>', {
          label: T('القايمة', 'The list'),
          text: T('الشاشة اتقفلت. دوس تفتحها تاني.', 'The screen closed. Open it again.'),
          buttons: [{ label: T('افتح', 'Open'), act: 'list-open' }]
        });
    });
  }

  function sysAddEntry(entry, add) {
    var value = String(entry || '').trim();
    if (!value) { sysPush(sysSay(T('محتاج الكلمة أو الرمز بعد الأمر.', 'The word or symbol has to come after the command.'))); return; }
    sysAdmin().then(function (a) {
      var words = (a.blockedWords || []).slice();
      var folded = sysFold(value).s;
      var at = -1;
      words.forEach(function (w, i) { if (sysFold(w).s === folded) at = i; });
      if (add && at >= 0) {
        sysPush(sysSay(T('«' + value + '» موجودة في القايمة خلاص.', '“' + value + '” is already in the list.')));
        return null;
      }
      if (!add && at < 0) {
        sysPush(sysSay(T('«' + value + '» مش في القايمة.', '“' + value + '” is not in the list.')));
        return null;
      }
      if (add) words.push(value); else words.splice(at, 1);
      return sysSaveWords(words).then(function () {
        sysPush(sysCard({
          label: add ? T('اتضاف', 'Added') : T('اتشال', 'Removed'),
          text: value,
          body: '<div class="sys-note">' + esc(T('القايمة بقت ' + words.length + ' سطر.', 'The list is ' + words.length + ' entries now.')) + '</div>'
        }));
      });
    }).catch(function (err) {
      sysPush(sysCard({ label: T('متحفظش', 'Not saved'), text: friendlyError(err) || T('حاول تاني.', 'Try again.'), warn: true }));
    });
  }

  /* ---- the three texts the site says ---- */

  var SYS_TEXTS = [
    { k: 'greeting', ar: 'رسالة أول حساب', en: 'First sign-up message', get: 'getGreeting', set: 'setGreeting', max: 400 },
    { k: 'ownerChat', ar: 'كارت أول مرة في محادثتك', en: 'First-time card in your chat', get: 'getOwnerChat', set: 'setOwnerChat', max: 600 },
    { k: 'warning', ar: 'رسالة الرفض (كارت الإنذار)', en: 'Refusal card', get: 'getWarning', set: 'setWarning', max: 400 }
  ];

  function sysTextDef(k) {
    return SYS_TEXTS.filter(function (t) { return t.k === k; })[0] || null;
  }

  function sysLoadTexts() {
    return Promise.all(SYS_TEXTS.map(function (t) {
      var fn = state.backend[t.get];
      if (!fn) return Promise.resolve('');
      return fn.call(state.backend).then(function (v) { return String(v || ''); }, function () { return ''; });
    }));
  }

  function sysTextsScreen() {
    sysLoadTexts().then(function (values) {
      var boxes = SYS_TEXTS.map(function (t, i) {
        return '<div class="sys-textcard">' +
          '<div class="sys-textcard-head"><strong>' + esc(T(t.ar, t.en)) + '</strong></div>' +
          '<textarea class="sys-text" data-text="' + esc(t.k) + '" rows="3" maxlength="' + t.max + '" spellcheck="false">' +
          esc(values[i] || '') + '</textarea>' +
          '</div>';
      }).join('');
      sysScreen('<section class="sys-screen">' +
        '<header class="sys-screen-head"><strong>' + esc(T('الرسايل', 'The words')) + '</strong></header>' +
        '<p class="sys-note">' + esc(T('كل نص في الموقع. عدّل اللي تحبه، وبعدين «احفظ» بيكتبهم كلهم مرة واحدة. اللي تسيبه فاضي معناه إن الموقع بيستخدم كلامه هو.',
          'Every text the site says. Change what you like, then «احفظ» writes them all at once. An empty one means the site uses its own words.')) + '</p>' +
        boxes +
        '<div class="sys-acts">' + sysBtn(T('احفظ', 'Save'), 'texts-save', null, 'primary') +
        sysBtn(T('رجوع', 'Back'), 'back') + '</div>' +
        '</section>', {
          label: T('الرسايل', 'The words'),
          text: T('الشاشة اتقفلت. دوس تفتحها تاني.', 'The screen closed. Open it again.'),
          buttons: [{ label: T('افتح', 'Open'), act: 'texts-open' }]
        });
    });
  }

  function sysTextsSave() {
    var jobs = [];
    SYS_TEXTS.forEach(function (t) {
      var box = document.querySelector('[data-text="' + t.k + '"]');
      if (!box) return;
      var value = String(box.value || '').trim().slice(0, t.max);
      var fn = state.backend[t.set];
      if (fn) jobs.push(function () { return Promise.resolve(fn.call(state.backend, value)); });
    });
    if (!jobs.length) return;
    Promise.all(jobs.map(function (job) { return job(); })).then(function () {
      sysCloseScreen();
      sysPush(sysCard({ label: T('اتحفظ', 'Saved'), text: T('نصوص الموقع', 'The site\u2019s words'), note: T('التلاتة اتكتبوا زي ما هما في الشاشة.', 'All three are saved exactly as they were on the screen.') }));
    }).catch(function (err) {
      sysPush(sysCard({ label: T('متحفظش', 'Not saved'), text: friendlyError(err) || T('حاول تاني.', 'Try again.'), warn: true }));
    });
  }

  /* ---- the numbers, and the backup ---- */

  function sysNumbersBody(n) {
    n = n || {};
    function cell(label, value, note) {
      return '<div class="sys-num"><span>' + esc(label) + '</span><strong>' + esc(value == null ? '—' : value) + '</strong><em>' + esc(note) + '</em></div>';
    }
    return '<div class="sys-nums">' +
      cell(T('الحسابات', 'Accounts'), n.accounts, T('في الروم', 'in the room')) +
      cell(T('أونلاين', 'Online now'), n.online, T('فاتح دلوقتي', 'app open now')) +
      cell(T('رسايل الروم', 'Room messages'), n.total, T('من الأول', 'all time')) +
      cell(T('النهارده', 'Today'), n.today, T('من نص الليل', 'since midnight')) +
      '</div>';
  }

  function sysNumbers() {
    var accounts = (state.accounts || []).length;
    var online = (state.online || []).length;
    var job = state.backend.roomNumbers ? state.backend.roomNumbers() : Promise.resolve({ total: null, today: null });
    Promise.resolve(job).then(function (n) {
      var nums = n || {};
      var data = { accounts: accounts, online: online, total: nums.total == null ? null : nums.total, today: nums.today == null ? null : nums.today };
      sysPush(sysCard({
        label: T('الأرقام', 'The numbers'),
        view: 'numbers', data: data, body: sysNumbersBody(data)
      }));
    });
  }

  function sysBackup() {
    if (!state.backend.exportAll) { sysPush(sysSay(T('التصدير مش متاح دلوقتي.', 'The export is not available just now.'))); return; }
    var card = sysCard({ label: T('باك اب', 'Backup'), text: T('بجمع الملفات…', 'Collecting the files…') });
    sysPush(card);
    state.backend.exportAll().then(function (out) {
      var day = new Date().toISOString().slice(0, 10);
      var parts = ['room', 'privateChats', 'whispers', 'admin'].filter(function (k) { return out && out[k]; });
      parts.forEach(function (k, i) {
        setTimeout(function () {
          try {
            var blob = new Blob([JSON.stringify(out[k], null, 2)], { type: 'application/json' });
            var url = URL.createObjectURL(blob);
            var a = document.createElement('a');
            a.href = url;
            a.download = 'nokveth-' + k + '-' + day + '.json';
            document.body.appendChild(a);
            a.click();
            a.remove();
            setTimeout(function () { URL.revokeObjectURL(url); }, 4000);
          } catch (e) {}
        }, 400 * i);
      });
      sysPush(sysCard({
        label: T('باك اب', 'Backup'),
        text: T('نزلت ' + parts.length + ' ملفات على الجهاز.', parts.length + ' files are on this device now.'),
        body: '<div class="sys-note">' + esc(T('فيهم كل رسالة خاصة وكل همسة وكل رسالة محروقة، نص صريح. خليهم في حتة إنت بس اللي تقدر تفتحها.',
          'They hold every private message, every whisper and every burned message in plain text. Keep them somewhere only you can open.')) + '</div>'
      }));
    }).catch(function (err) {
      sysPush(sysCard({ label: T('مش قادر', 'Could not'), text: friendlyError(err) || T('التصدير ماشتغلش.', 'The export did not run.'), warn: true }));
    });
  }

  /* ---- the accounts, one row each ---- */

  function sysAccounts() {
    var list = (state.accounts || []).filter(function (a) { return a && !a.admin; });
    return list.slice().sort(function (a, b) { return (a.createdAt || 0) - (b.createdAt || 0); });
  }

  function sysTierLabel(tier) {
    return tier === 'max' ? 'Pro Max' : tier === 'pro' ? 'Pro' : 'Free';
  }

  function sysFeatureRows() {
    var rows = (SYS.plans && Array.isArray(SYS.plans.rows) && SYS.plans.rows.length) ? SYS.plans.rows : null;
    if (!rows && window.NokvethPlans && window.NokvethPlans.permList) {
      var listed = window.NokvethPlans.permList() || [];
      rows = listed.map(function (r) {
        return { k: r.k, ar: r.ar, en: r.en, free: r.plan === 'free', pro: r.plan === 'pro' || r.plan === 'free', max: true };
      });
    }
    if (!rows || !rows.length) {
      rows = [
        { k: 'chat', ar: 'دخول الروم الجماعي', en: 'Chat', free: 1, pro: 1, max: 1 },
        { k: 'voiceNotes', ar: 'الرسائل الصوتية', en: 'Voice notes', free: 1, pro: 1, max: 1 },
        { k: 'stickers', ar: 'الملصقات', en: 'Stickers', free: 1, pro: 1, max: 1 },
        { k: 'images', ar: 'الصور والمرفقات', en: 'Pictures', free: 1, pro: 1, max: 1 },
        { k: 'videos', ar: 'إرسال الفيديو', en: 'Video', free: 1, pro: 1, max: 1 },
        { k: 'reply', ar: 'الردود على الرسائل', en: 'Reply', free: 1, pro: 1, max: 1 },
        { k: 'reactions', ar: 'التفاعلات', en: 'Reactions', free: 1, pro: 1, max: 1 },
        { k: 'calls', ar: 'المكالمات', en: 'Calls', free: 0, pro: 0, max: 1 },
        { k: 'private', ar: 'مراسلة شخص لشخص', en: 'Private chat', free: 0, pro: 1, max: 1 },
        { k: 'whisper', ar: 'الهمسات', en: 'Whisper', free: 0, pro: 1, max: 1 },
        { k: 'burn', ar: 'الرسائل اللي تختفي', en: 'Burning messages', free: 0, pro: 1, max: 1 },
        { k: 'contactOwner', ar: 'مراسلة المالك', en: 'Contact the owner', free: 1, pro: 1, max: 1 },
        { k: 'pro', ar: 'إنشاء وإدارة رومات', en: 'Rooms (Pro)', free: 0, pro: 0, max: 1 }
      ];
    }
    return rows.filter(function (r) { return r && r.k; }).map(function (r) {
      return { k: String(r.k), ar: r.ar || r.en || String(r.k), en: r.en || r.ar || String(r.k), free: !!r.free, pro: !!r.pro, max: !!r.max };
    });
  }

  function sysPermOn(acc, key) {
    var stored = (acc && acc.perms) || {};
    if (typeof stored[key] === 'boolean') return stored[key];
    var tier = acc && (acc.tier === 'pro' || acc.tier === 'max') ? acc.tier : 'free';
    var row = sysFeatureRows().filter(function (r) { return r.k === key; })[0];
    if (row) return !!row[tier];
    return true;
  }

  function sysMemberLine(acc) {
    var bits = [sysTierLabel(acc.tier)];
    if (acc.guest) bits.push(T('ضيف', 'guest'));
    return bits.join(' · ');
  }

  function sysMembersScreen() {
    var rows = sysAccounts();
    var body = rows.length ? rows.map(function (acc) {
      var acts = sysBtn(T('سويتشات', 'Switches'), 'mem-switches', { uid: acc.uid }, 'small') +
        sysBtn(sysTierLabel(acc.tier), 'mem-switches', { uid: acc.uid }, 'small') +
        sysBtn(T('شيل', 'Remove'), 'mem-remove', { uid: acc.uid }, 'small danger');
      return sysRow('<strong>' + esc(acc.name) + '</strong><em>' + esc(sysMemberLine(acc)) + '</em>', acts);
    }).join('') : '<p class="sys-note">' + esc(T('مفيش حسابات غير حسابك.', 'No accounts but yours.')) + '</p>';

    var leftovers = document.getElementById('sysLeftovers');
    sysScreen('<section class="sys-screen">' +
      '<header class="sys-screen-head"><strong>' + esc(T('الأعضاء', 'Members')) + '</strong>' +
      '<span class="sys-count">' + esc(rows.length) + '</span></header>' +
      '<p class="sys-note">' + esc(T('السويتشات بتقفل ميزة على الحساب ده لوحده. الخطة بتغيّر الباقة. و«شيل» بيطلع الحساب من الموقع.',
        'The switches turn one feature off for this one account. The plan changes the tier. Remove takes the account off the site.')) + '</p>' +
      '<div class="sys-rows">' + body + '</div>' +
      '<div class="sys-leftovers" id="sysLeftovers"></div>' +
      '<div class="sys-acts">' + sysBtn(T('رجوع', 'Back'), 'back') + '</div>' +
      '</section>', {
        label: T('الأعضاء', 'Members'),
        text: T('الشاشة اتقفلت. دوس تفتحها تاني.', 'The screen closed. Open it again.'),
        buttons: [{ label: T('افتح', 'Open'), act: 'mem-list' }]
      });
    sysPaintLeftovers();
  }

  /* member rows whose account is gone: they still show for everybody who is
     not the owner, and only he can read both lists and drop one */
  function sysPaintLeftovers() {
    var host = document.getElementById('sysLeftovers');
    if (!host || !state.backend.listMemberRows) return;
    if (!state.accountsLoaded || !(state.accounts || []).length) return;
    state.backend.listMemberRows().then(function (members) {
      var box = document.getElementById('sysLeftovers');
      if (!box) return;
      var have = {};
      (state.accounts || []).forEach(function (a) { if (a && a.uid) have[a.uid] = true; });
      var left = (members || []).filter(function (m) { return m && m.uid && !have[m.uid]; });
      if (!left.length) { box.innerHTML = ''; return; }
      box.innerHTML = '<h4 class="sys-h4">' + esc(T('أسماء في القايمة وملهاش حساب', 'Names with no account')) + '</h4>' +
        left.map(function (m) {
          return sysRow('<strong>' + esc(m.name || m.uid) + '</strong><em>' + esc(T('مش في الحسابات', 'no account behind it')) + '</em>',
            sysBtn(T('شيله', 'Remove'), 'mem-drop', { uid: m.uid, name: m.name || '' }, 'small danger'));
        }).join('');
    }).catch(function () {});
  }

  function sysMemberSwitches(uid) {
    var acc = sysAccounts().filter(function (a) { return a && a.uid === uid; })[0];
    if (!acc) { sysPush(sysSay(T('الحساب ده مش موجود دلوقتي.', 'That account is not here right now.'))); return; }
    var perms = {};
    sysFeatureRows().forEach(function (f) { perms[f.k] = sysPermOn(acc, f.k); });
    SYS.draft = { kind: 'person', uid: uid, perms: perms, tier: acc.tier || 'free' };
    sysPaintPerson();
  }

  /* nothing on this screen is written until «احفظ»: the toggles and the plan
     are held here, and one press applies them together */
  function sysPaintPerson() {
    var d = SYS.draft;
    if (!d || d.kind !== 'person') return;
    var acc = sysAccounts().filter(function (a) { return a && a.uid === d.uid; })[0];
    if (!acc) return;
    var rows = sysFeatureRows().map(function (f) {
      var on = !!d.perms[f.k];
      return sysRow('<strong>' + esc(T(f.ar, f.en)) + '</strong>',
        sysBtn(on ? T('شغال', 'On') : T('مقفول', 'Off'), 'draft-perm', { k: f.k }, 'small' + (on ? '' : ' off')));
    }).join('');
    var tiers = ['free', 'pro', 'max'].map(function (t) {
      return sysBtn(sysTierLabel(t), 'draft-tier', { tier: t }, 'small' + (d.tier === t ? ' primary' : ''));
    }).join('');
    sysScreen('<section class="sys-screen">' +
      /* the plan sits in the header, beside the name, because that is where he
         looks for it: three buttons, the one he is on marked, the others one
         tap away, and still nothing written until «احفظ» */
      '<header class="sys-screen-head"><strong>' + esc(acc.name) + '</strong>' +
      '<span class="sys-plan-pick">' + tiers + '</span></header>' +
      '<p class="sys-note">' + esc(T('كل سويتش هنا بيغلب الخطة للحساب ده لوحده. غيّر اللي تحبه، وبعدين «احفظ» بينفّذ كله مرة واحدة.',
        'Each switch overrides the plan for this one account. Change what you like, then «احفظ» applies it all at once.')) + '</p>' +
      '<div class="sys-rows">' + rows + '</div>' +
      '<div class="sys-acts">' + sysBtn(T('احفظ', 'Save'), 'person-save', null, 'primary') +
      sysBtn(T('رجوع', 'Back'), 'mem-list') + '</div>' +
      '</section>', {
        label: T('سويتشات', 'Switches'),
        text: esc(acc.name),
        buttons: [{ label: T('الأعضاء', 'Members'), act: 'mem-list' }]
      });
  }

  function sysPersonSave() {
    var d = SYS.draft;
    if (!d || d.kind !== 'person') return;
    var acc = sysAccounts().filter(function (a) { return a && a.uid === d.uid; })[0];
    if (!acc) return;
    var jobs = [], done = [];
    sysFeatureRows().forEach(function (f) {
      var was = sysPermOn(acc, f.k);
      var now = !!d.perms[f.k];
      if (was === now) return;
      jobs.push(state.backend.setPermission(d.uid, f.k, now).then(function () {
        done.push(T(f.ar, f.en) + ': ' + (now ? T('شغال', 'on') : T('مقفول', 'off')));
      }));
    });
    if ((acc.tier || 'free') !== d.tier) {
      jobs.push(state.backend.setTier(d.uid, d.tier).then(function () {
        done.push(T('الخطة: ' + sysTierLabel(d.tier), 'plan: ' + sysTierLabel(d.tier)));
      }));
    }
    if (!jobs.length) { sysPush(sysSay(T('مفيش حاجة اتغيرت.', 'Nothing changed.'))); return; }
    Promise.all(jobs).then(function () {
      acc.tier = d.tier;
      acc.perms = acc.perms || {};
      sysFeatureRows().forEach(function (f) { acc.perms[f.k] = !!d.perms[f.k]; });
      var name = acc.name;
      SYS.draft = null;
      sysMembersScreen();
      sysPush(sysCard({ label: T('اتحفظ', 'Saved'), text: name, note: done.join(' · ') }));
    }).catch(function (err) {
      sysPush(sysCard({ label: T('متحفظش', 'Not saved'), text: friendlyError(err) || T('حاول تاني.', 'Try again.'), warn: true }));
    });
  }

  function sysMemberRemoveAsk(uid) {
    var acc = (state.accounts || []).filter(function (a) { return a && a.uid === uid; })[0];
    if (!acc) return;
    sysPush(sysCard({
      label: T('متأكد؟', 'Are you sure?'),
      text: acc.name,
      warn: true,
      body: '<div class="sys-note">' + esc(T('رسايله في الروم وفي الشاتات الخاصة بتفضل زي ما هي، ومش بتتمسح. اللي بيتمسح هو الحساب، واسمه بيبقى «حساب محذوف» في كل حتة. والاسم واللون بيرجعوا للناس.',
        'His messages stay exactly as they are, in the room and in every private chat - nothing is deleted. What goes is the account, and his name becomes «Deleted Account» everywhere. The name and the colour go back into the pool.')) + '</div>',
      buttons: [{ label: T('اشيله', 'Remove'), act: 'mem-remove-yes', data: { uid: uid }, tone: 'danger' },
        { label: T('الغاء', 'Cancel'), act: 'mem-remove-no' }]
    }));
  }

  function sysMemberRemove(uid) {
    var acc = (state.accounts || []).filter(function (a) { return a && a.uid === uid; })[0];
    if (!acc) return;
    state.backend.ownerRemoveAccount(uid, acc.name).then(function () {
      var gone = acc.name;
      state.accounts = (state.accounts || []).filter(function (a) { return a && a.uid !== uid; });
      sysMembersScreen();
      sysPush(sysCard({ label: T('اتشال', 'Removed'), text: gone }));
    }).catch(function (err) {
      sysPush(sysCard({ label: T('مش قادر', 'Could not'), text: friendlyError(err) || T('حاول تاني.', 'Try again.'), warn: true }));
    });
  }

  function sysDropMemberRow(uid, name) {
    askRemoveName(name || uid).then(function (go) {
      if (!go) return null;
      return state.backend.removeMemberRow(uid).then(function () {
        sysPush(sysCard({ label: T('اتشال', 'Removed'), text: name || uid }));
      });
    }).catch(function (err) {
      sysPush(sysCard({ label: T('مش قادر', 'Could not'), text: friendlyError(err) || T('حاول تاني.', 'Try again.'), warn: true }));
    });
  }

  /* ---- the plans ---- */

  function sysPlansLoad() {
    if (SYS.plans) return Promise.resolve(SYS.plans);
    if (!state.backend.getPlans) { SYS.plans = {}; return Promise.resolve(SYS.plans); }
    return state.backend.getPlans().then(function (doc) {
      SYS.plans = doc || {};
      return SYS.plans;
    }, function () { SYS.plans = {}; return SYS.plans; });
  }

  function sysPlanName(tier) {
    var names = (SYS.plans && SYS.plans.names) || {};
    if (names[tier]) return String(names[tier]);
    return sysTierLabel(tier);
  }

  function sysPlanPrice(tier) {
    var prices = (SYS.plans && SYS.plans.prices) || {};
    var v = prices[tier];
    return (v == null || v === '') ? '—' : String(v);
  }

  function sysPlansSave(patch) {
    var base = SYS.plans || {};
    var prices = base.prices || {};
    var names = base.names || {};
    var hidden = base.hidden || {};
    var rows = (Array.isArray(base.rows) && base.rows.length) ? base.rows
      : (window.NokvethPlans && window.NokvethPlans.defaults ? window.NokvethPlans.defaults() : []);
    var data = {
      rows: rows,
      prices: {
        free: prices.free == null ? '' : String(prices.free),
        pro: prices.pro == null ? '' : String(prices.pro),
        max: prices.max == null ? '' : String(prices.max),
        perEn: prices.perEn || 'a year',
        perAr: prices.perAr || 'في السنة'
      },
      showOnUpgrade: !!base.showOnUpgrade,
      names: { free: names.free || '', pro: names.pro || '', max: names.max || '' },
      hidden: { free: !!hidden.free, pro: !!hidden.pro, max: !!hidden.max }
    };
    if (patch) Object.keys(patch).forEach(function (k) { data[k] = patch[k]; });
    return state.backend.savePlans(data).then(function () {
      SYS.plans = {
        rows: data.rows, prices: data.prices, showOnUpgrade: data.showOnUpgrade,
        names: data.names, hidden: data.hidden
      };
      return SYS.plans;
    });
  }

  /* the rows the table is made of: the saved table, or the shipped list when
     nothing is saved yet. A copy is kept in the draft so a tap only ever
     changes the draft. */
  function sysPlanRows() {
    var rows = (SYS.plans && Array.isArray(SYS.plans.rows) && SYS.plans.rows.length) ? SYS.plans.rows
      : (window.NokvethPlans && window.NokvethPlans.defaults ? window.NokvethPlans.defaults() : []);
    return (rows || []).map(function (r, i) {
      return {
        id: String(r.id || ('r' + (i + 1))),
        k: String(r.k || ''),
        g: String(r.g || ''), gAr: String(r.gAr || ''),
        en: String(r.en || ''), ar: String(r.ar || ''),
        free: !!r.free, pro: !!r.pro, max: !!r.max
      };
    });
  }

  /* the rows kept together by the group they belong to, in the order they
     first appear, so the table reads in blocks instead of one long ladder */
  function sysPlanGroups(rows) {
    var order = [], map = {};
    (rows || []).forEach(function (r) {
      var key = r.g || '';
      if (!map[key]) { map[key] = []; order.push(key); }
      map[key].push(r);
    });
    return order.map(function (key) {
      var first = map[key][0];
      var label = T(first.gAr || first.g, first.g || first.gAr);
      return { label: label || T('ميزات', 'Features'), rows: map[key] };
    });
  }

  function sysPlansScreen() {
    sysPlansLoad().then(function () {
      var hidden = (SYS.plans && SYS.plans.hidden) || {};
      var prices = (SYS.plans && SYS.plans.prices) || {};
      SYS.draft = {
        kind: 'plans',
        rows: sysPlanRows(),
        prices: {
          free: prices.free == null ? '' : String(prices.free),
          pro: prices.pro == null ? '' : String(prices.pro),
          max: prices.max == null ? '' : String(prices.max)
        },
        hidden: { free: !!hidden.free, pro: !!hidden.pro, max: !!hidden.max },
        show: !!(SYS.plans && SYS.plans.showOnUpgrade),
        editing: null
      };
      sysPaintPlans();
    });
  }

  /* the plans screen is the table people see: a column per plan with its
     price under the name, a row per feature, one tappable cell each. A tap
     flips the draft and nothing else; «احفظ» is the only write. */
  function sysPaintPlans() {
    var d = SYS.draft;
    if (!d || d.kind !== 'plans') return;
    /* every tap redraws the whole screen, so the table would jump back to its
       first row each time. It keeps the place it was scrolled to. */
    var keepTop = 0;
    try {
      var here = document.querySelector('.sys-matrix-scroll');
      if (here) keepTop = here.scrollTop || 0;
    } catch (e) { keepTop = 0; }
    var tiers = ['free', 'pro', 'max'];
    var head = '<div class="sys-matrix-head"><span class="sys-matrix-corner">' +
      esc(T('الميزة', 'Feature')) + '</span>' +
      tiers.map(function (tier) {
        var shown = (d.prices[tier] === '' || d.prices[tier] == null) ? '0' : String(d.prices[tier]);
        return '<span class="sys-matrix-col"><strong>' + esc(sysTierLabel(tier)) + '</strong>' +
          (d.editing === tier
            ? '<input class="sys-price-in" type="text" inputmode="decimal" maxlength="9" data-plan-price-in="' + esc(tier) +
              '" value="' + esc(shown) + '" aria-label="' + esc(sysTierLabel(tier) + ' ' + T('السعر', 'price')) + '">'
            : '<button type="button" class="sys-price" data-sys-act="plan-price" data-tier="' + esc(tier) + '">' +
              esc(shown) + '<em>' + esc(T('ج.م', 'EGP')) + '</em></button>') +
          '</span>';
      }).join('') + '</div>';
    var body = sysPlanGroups(d.rows).map(function (grp) {
      return '<div class="sys-matrix-group">' + esc(grp.label) + '</div>' +
        grp.rows.map(function (r) {
          var name = T(r.ar || r.en, r.en || r.ar);
          return '<div class="sys-matrix-row"><span class="sys-matrix-name">' + esc(name) + '</span>' +
            tiers.map(function (tier) {
              var on = !!r[tier];
              return '<button type="button" class="sys-cell' + (on ? ' on' : '') + '" data-sys-act="plan-cell" data-tier="' +
                esc(tier) + '" data-row="' + esc(r.id) + '" aria-pressed="' + (on ? 'true' : 'false') +
                '" aria-label="' + esc(sysTierLabel(tier) + ' · ' + name) + '">' + (on ? '✓' : '—') + '</button>';
            }).join('') + '</div>';
        }).join('');
    }).join('');
    var hides = tiers.map(function (tier) {
      var off = !!d.hidden[tier];
      return sysBtn(sysTierLabel(tier) + (off ? T(' · مخفية', ' · hidden') : ''), 'plan-hide', { tier: tier },
        'small' + (off ? ' danger' : ''));
    }).join('');
    sysScreen('<section class="sys-screen">' +
      '<header class="sys-screen-head"><strong>' + esc(T('الخطط', 'Plans')) + '</strong></header>' +
      '<p class="sys-note">' + esc(T('نفس الجدول اللي الناس بتشوفه. دوس على أي خانة تقلبها، ودوس على السعر تغيّره. كله في المسودة، ومفيش حاجة بتتحفظ قبل «احفظ».',
        'The same table people see. Tap a cell to flip it, tap a price to change it. All of it is the draft, and nothing is saved before «احفظ».')) + '</p>' +
      '<div class="sys-matrix"><div class="sys-matrix-scroll">' + head + body + '</div></div>' +
      '<div class="sys-foot"><span class="sys-foot-label">' +
      esc(T('إخفاء خطة من شاشة الترقية', 'Hide a plan from the upgrade screen')) + '</span>' +
      '<div class="sys-foot-row">' + hides + '</div></div>' +
      '<div class="sys-acts">' +
      sysBtn(d.show ? T('الجدول ظاهر في شاشة الترقية', 'The table is on the upgrade screen') : T('الجدول مش ظاهر — ظهره', 'The table is hidden - show it'),
        'plan-table', null, d.show ? 'small' : 'small primary') +
      '</div>' +
      '<div class="sys-acts">' + sysBtn(T('احفظ', 'Save'), 'plans-save', null, 'primary') +
      sysBtn(T('رجوع', 'Back'), 'back') + '</div>' +
      '</section>', {
        label: T('الخطط', 'Plans'),
        text: T('الشاشة اتقفلت. دوس تفتحها تاني.', 'The screen closed. Open it again.'),
        buttons: [{ label: T('افتح', 'Open'), act: 'plan-list' }]
      });
    if (keepTop) {
      try {
        var next = document.querySelector('.sys-matrix-scroll');
        if (next) next.scrollTop = keepTop;
      } catch (e) {}
    }
    if (d.editing) sysPriceFocus(d.editing);
  }

  /* the price opens as a box in place; typing and leaving it (or Enter) puts
     the number in the draft and closes the box again */
  function sysPriceFocus(tier) {
    var box = null;
    try { box = document.querySelector('[data-plan-price-in="' + tier + '"]'); } catch (e) { box = null; }
    if (!box) return;
    var done = false;
    function commit() {
      if (done) return;
      done = true;
      var v = String(box.value || '').replace(/[^\d.]/g, '').slice(0, 9);
      if (SYS.draft && SYS.draft.kind === 'plans') {
        SYS.draft.prices[tier] = v;
        SYS.draft.editing = null;
      }
      sysPaintPlans();
    }
    box.addEventListener('blur', commit);
    box.addEventListener('keydown', function (ev) { if (ev.key === 'Enter') { ev.preventDefault(); commit(); } });
    try { box.focus(); if (box.select) box.select(); } catch (e) {}
  }

  function sysPlansSaveAll() {
    var d = SYS.draft;
    if (!d || d.kind !== 'plans') return;
    var current = (SYS.plans && SYS.plans.prices) || {};
    var prices = {};
    ['free', 'pro', 'max'].forEach(function (tier) {
      var v = d.prices[tier];
      prices[tier] = (v == null || v === '')
        ? (current[tier] == null ? '' : String(current[tier]))
        : String(v);
    });
    prices.perEn = current.perEn || 'a year';
    prices.perAr = current.perAr || 'في السنة';
    sysPlansSave({
      rows: d.rows,
      prices: prices,
      hidden: { free: !!d.hidden.free, pro: !!d.hidden.pro, max: !!d.hidden.max },
      showOnUpgrade: !!d.show
    }).then(function () {
      SYS.draft = null;
      sysCloseScreen();
      sysPush(sysCard({ label: T('اتحفظ', 'Saved'), text: T('الخطط', 'Plans'), note: T('الجدول والسعر والإخفاء اتكتبوا مرة واحدة.', 'The table, the prices and the hiding were written in one go.') }));
    }).catch(function (err) {
      sysPush(sysCard({ label: T('متحفظش', 'Not saved'), text: friendlyError(err) || T('حاول تاني.', 'Try again.'), warn: true }));
    });
  }

  /* ---- the recordings ---- */

  function sysRecRow(rec) {
    var url = String(rec.url || '');
    var ok = url.indexOf('https://res.cloudinary.com/') === 0;
    var secs = Math.max(0, Math.round((Number(rec.duration) || 0) / 1000));
    var len = Math.floor(secs / 60) + ':' + (secs % 60 < 10 ? '0' : '') + (secs % 60);
    var names = (rec.names || []).filter(Boolean).join(' · ') || T('مكالمة', 'A call');
    var download = ok ? url.replace('/upload/', '/upload/fl_attachment/') : '';
    return '<div class="sys-rec">' +
      '<div class="sys-rec-head"><strong>' + esc(names) + '</strong><em>' + esc(len) + '</em></div>' +
      (ok ? '<audio controls preload="none" src="' + esc(url) + '"></audio>' : '<p class="sys-note">' + esc(T('الملف مش متاح.', 'The file is not available.')) + '</p>') +
      '<div class="sys-acts">' +
      (download ? '<a class="sys-btn small" href="' + esc(download) + '" target="_blank" rel="noopener">' + esc(T('نزّل', 'Download')) + '</a>' : '') +
      sysBtn(T('امسح', 'Delete'), 'rec-del', { id: rec.id }, 'small danger') +
      '</div></div>';
  }

  function sysRecBody(rec) {
    return sysRecRow(rec).replace('class="sys-rec"', 'class="sys-rec bare"');
  }

  function sysRecordingsScreen() {
    if (!state.backend.watchCallRecordings) {
      sysPush(sysSay(T('قايمة التسجيلات مش متاحة دلوقتي.', 'The recordings list is not available just now.')));
      return;
    }
    var settled = false, stop = null;
    function finish() { if (settled) return true; settled = true; try { if (stop) stop(); } catch (e) {} return false; }
    stop = state.backend.watchCallRecordings(function (list) {
      if (finish()) return;
      var rows = (list || []).filter(function (r) { return r && r.url; });
      sysScreen('<section class="sys-screen">' +
        '<header class="sys-screen-head"><strong>' + esc(T('التسجيلات', 'Recordings')) + '</strong>' +
        '<span class="sys-count">' + esc(rows.length) + '</span></header>' +
        '<p class="sys-note">' + esc(T('تسجيل المكالمات، لك لوحدك. كل مكالمة بتسجل من جهازك إنت، وصوت كل اللي فيها.',
          'Call recordings, yours alone. Every call is recorded from your own device, with everybody in it.')) + '</p>' +
        (rows.length ? rows.map(sysRecRow).join('') : '<p class="sys-note">' + esc(T('مفيش تسجيلات لسه.', 'Nothing recorded yet.')) + '</p>') +
        '<div class="sys-acts">' + sysBtn(T('رجوع', 'Back'), 'back') + '</div>' +
        '</section>', {
          label: T('التسجيلات', 'Recordings'),
          text: T('الشاشة اتقفلت. دوس تفتحها تاني.', 'The screen closed. Open it again.'),
          buttons: [{ label: T('افتح', 'Open'), act: 'rec-list' }]
        });
    }, function (err) {
      if (finish()) return;
      var code = String((err && err.code) || '') + ' ' + String((err && err.message) || '');
      sysPush(sysCard({
        label: T('مش قادر أقرا التسجيلات', 'The recordings cannot be read'),
        text: /permission|insufficient/i.test(code)
          ? T('قواعد فايرستور اللي بتسمح بالقايمة لسه متنشرة.', 'The Firestore rules that allow this list are not published yet.')
          : T('القايمة مش راجعة دلوقتي.', 'The list did not come back just now.'),
        warn: true
      }));
    });
    setTimeout(function () { finish(); }, 9000);
  }

  /* ---- a call that opens, and a call that ends ---- */

  function sysCallCard(call) {
    var names = (call.names || []).filter(Boolean).join(' · ');
    var where = call.kind === 'room'
      ? T('مكالمة في الروم العام', 'A call in the public room')
      : T('مكالمة بين اتنين', 'A call between two people');
    sysPush(sysCard({
      label: T('مكالمة شغالة', 'A call is running'),
      text: where + (names ? ' · ' + names : ''),
      acts: sysBtn(T('اسمع', 'Listen'), 'call-listen', { call: call.id }, 'primary')
    }));
  }

  function sysRecordingCard(callId) {
    if (!state.backend.watchCallRecordings) return;
    var settled = false, stop = null;
    function finish() { if (settled) return true; settled = true; try { if (stop) stop(); } catch (e) {} return false; }
    stop = state.backend.watchCallRecordings(function (list) {
      if (finish()) return;
      var mine = (state.me && state.me.uid) || '';
      var row = (list || []).filter(function (r) { return r && r.callId === callId && r.by === mine; })[0];
      if (!row) {
        sysPush(sysCard({
          label: T('مكالمة خلصت', 'A call ended'),
          text: T('مفيش تسجيل للمكالمة دي.', 'There is no recording for that call.'),
          warn: true
        }));
        return;
      }
      var rec = {
        id: String(row.id || ''), url: String(row.url || ''),
        names: (row.names || []).filter(Boolean).join(' · '), duration: Number(row.duration) || 0
      };
      sysPush(sysCard({
        label: T('مكالمة خلصت', 'A call ended'),
        text: rec.names || T('مكالمة', 'A call'),
        view: 'rec', data: rec, body: sysRecBody(rec)
      }));
    }, function () { finish(); });
    setTimeout(function () { finish(); }, 9000);
  }

  function sysListen(callId) {
    var seen = SYS.seen[callId];
    if (!seen || !window.NokvethCalls) return;
    try {
      window.NokvethCalls.observe(callId, seen.members || [], seen.names || [], false, seen.kind);
    } catch (e) {
      sysPush(sysSay(T('مش قادر أفتح المكالمة دي.', 'That call could not be opened.')));
    }
  }

  function sysWatchCalls() {
    if (SYS.callsUnsub || !state.backend.watchActiveCalls) return;
    if (!state.me || !(state.me.admin || isOwnerIdentity())) return;
    SYS.callsUnsub = state.backend.watchActiveCalls(function (list) {
      var live = {};
      (list || []).forEach(function (call) {
        if (!call || !call.id) return;
        /* a call with nobody in it is a document left behind, not a call: it
           must never push a card that says a call is running */
        if (!(call.members || []).filter(Boolean).length) return;
        live[call.id] = true;
        if (SYS.seen[call.id]) return;
        SYS.seen[call.id] = { members: call.members || [], names: call.names || [], kind: call.kind, at: Date.now() };
        sysCallCard(call);
      });
      Object.keys(SYS.seen).forEach(function (id) {
        var seen = SYS.seen[id];
        if (live[id] || seen.ended) return;
        seen.ended = true;
        setTimeout(function () { sysRecordingCard(id); }, 2500);
      });
    });
  }

  /* ---- every burned message the site keeps ---- */

  function sysBurnPlace(path) {
    var p = String(path || '');
    if (p.indexOf('conversations/') === 0) return T('محادثة خاصة', 'a private chat');
    if (p.indexOf('rooms/') === 0) {
      var id = p.split('/')[1] || '';
      var room = (state.rooms || []).filter(function (r) { return r && r.id === id; })[0];
      return room && room.name ? T('روم: ' + room.name, 'room: ' + room.name) : T('روم خاص', 'a private room');
    }
    return T('الروم العام', 'the public room');
  }

  function sysBurnBody(b) {
    return '<div class="sys-burn" dir="auto">' + (b && b.text ? highlightMentions(b.text) : esc(b && b.media ? '[' + b.media + ']' : '')) + '</div>';
  }

  function sysBurnCard(row) {
    var who = displayName(row.uid || '', row.author || '') || T('حد', 'someone');
    var data = {
      author: who, text: String(row.text || ''),
      media: row.media && row.media.kind ? String(row.media.kind) : '',
      place: sysBurnPlace(row.path), at: Number(row.at) || 0
    };
    sysPush(sysCard({
      label: T('رسالة محروقة', 'A burned message'),
      text: data.author + ' · ' + data.place + ' · ' + formatTime(data.at),
      view: 'burn', data: data, body: sysBurnBody(data)
    }));
  }

  function sysWatchBurned() {
    if (SYS.burnUnsub || !state.backend.watchBurned) return;
    if (!state.me || !(state.me.admin || isOwnerIdentity())) return;
    var first = true;
    SYS.burnUnsub = state.backend.watchBurned(function (list) {
      var rows = list || [];
      if (first) { first = false; return; }   /* the list as it stands is history, not news */
      rows.forEach(function (row) {
        if (!row || SYS.seen['burn:' + row.id]) return;
        SYS.seen['burn:' + row.id] = true;
        sysBurnCard(row);
      });
    });
  }

  /* ---- one command in, one answer out ---- */

  /* the announcement the dashboard used to send: the same row in the same
     collection, and the room draws its own card from it */
  function sysAnnounce(text) {
    var body = String(text || '').trim();
    if (!body) {
      sysPush(sysSay(T('اكتب الإعلان بعد الأمر: «اعلن …».', 'Write the announcement after the command: «اعلن …».')));
      return;
    }
    if (!state.backend.sendAnnouncement) {
      sysPush(sysSay(T('الإعلان مش متاح دلوقتي.', 'Announcements are not available just now.')));
      return;
    }
    var rooms = allRoomIds();
    state.backend.sendAnnouncement(body, rooms).then(function () {
      sysPush(sysCard({
        label: T('اتنشر', 'Sent'),
        text: body,
        note: rooms.length > 1
          ? T('الكارت نزل في كل الرومات الموجودة دلوقتي (' + rooms.length + ')، ومش رسالة من حسابك.',
              'The card is in every room that exists right now (' + rooms.length + '), and it is not a message from your account.')
          : T('الكارت نزل في الروم العام، ومش رسالة من حسابك.',
              'The card is in the public room, and it is not a message from your account.')
      }));
    }).catch(function (err) {
      sysPush(sysCard({ label: T('مش قادر', 'Could not'), text: friendlyError(err) || T('حاول تاني.', 'Try again.'), warn: true }));
    });
  }

  /* ---- the two timed shutters: the prayer freeze and the site lock -------
     Both are timestamps in settings, never a flag a client has to clear: the
     prayer freeze runs to settings/freeze.until and the site lock to
     settings/lock.to, so neither can leave the site shut behind a tab that was
     closed. firestore.rules refuses the writes; this page writes the two
     documents, draws the two screens that set them, fires the prayers, and
     says the owner's own words when a send is refused.
     The people who are never shut out are uids on the document, because a rule
     cannot read a name: the screen takes names, this page turns them into uids
     when he saves, and keeps the names too so the screen reads back the way he
     wrote it. */

  var NK_PRAYERS = [
    ['fajr', 'الفجر', 'Fajr'], ['dhuhr', 'الظهر', 'Dhuhr'], ['asr', 'العصر', 'Asr'],
    ['maghrib', 'المغرب', 'Maghrib'], ['isha', 'العشاء', 'Isha']
  ];
  /* The owner's own pause words carry the prayer's name as [الصلاة], the same
     way a greeting carries a name in brackets. A literal split and join, so
     every occurrence is replaced and nothing else in his words is touched.
     Note the shape of the row above: NK_PRAYERS is [key, Arabic, Latin], while
     the Worker's table is [key, Latin, Arabic] - the Arabic is row[1] here. */

  /* Suez, and the Egyptian General Authority's angles: the same numbers the
     source answers with when it is asked by city */
  var NK_SUEZ = { lat: 29.9668, lon: 32.5498 };
  var SHUT = { freeze: null, lock: null, loaded: false, timer: null, times: null, timesDate: '' };

  function nkFs() {
    var be = state.backend || {};
    return (be._fs && be.db) ? { fs: be._fs, db: be.db } : null;
  }
  /* one document holds both shutters. Every exists() and get() in a rule
     spends one of the ten document reads a write is allowed, and the message
     rules already spend most of that; two documents would spend four here and
     risk refusing ordinary sends. One document, one read, both windows. */
  /* V62 - the document that carries the exempt uids is the owner's alone now:
     a member could read it and, with the member list, name the people the lock
     does not apply to. The words and the window are copied into a public
     document every save, and that is the one everybody else reads. */
  function nkShutRef() {
    var h = nkFs();
    if (!h) return null;
    return h.fs.doc(h.db, 'settings', isOwnerAccount() ? 'shutters' : 'shuttersPublic');
  }
  /* the fields a member may see: the words, the window, and nothing that names
     a person */
  function nkShutPublic(d) {
    var o = {};
    ['freezeOn', 'freezeText', 'minutes', 'prayers', 'until', 'text', 'lockOn',
      'from', 'to', 'closeText', 'openText', 'reason', 'at'].forEach(function (k) {
      if (k in d) o[k] = d[k];
    });
    return o;
  }
  /* one save writes both: the owner's document with the uids the rules read,
     and the public copy the room reads */
  function nkShutWrite(doc) {
    var h = nkFs();
    if (!h) return Promise.reject(new Error('offline'));
    return h.fs.setDoc(h.fs.doc(h.db, 'settings', 'shutters'), doc, { merge: true })
      .then(function () {
        return h.fs.setDoc(h.fs.doc(h.db, 'settings', 'shuttersPublic'), nkShutPublic(doc), { merge: true });
      });
  }
  function nkMs(v) {
    if (v && typeof v.toMillis === 'function') return v.toMillis();
    if (v instanceof Date) return v.getTime();
    if (v && v.seconds) return v.seconds * 1000;
    return typeof v === 'number' ? v : 0;
  }
  function nkMyUid() { return (state.me && state.me.uid) || ''; }
  function nkExempt(doc) {
    /* the rule exempts the owner for who he is, not for an entry on a list, so
       the page does the same: a card that reaches him is a card the rules
       would never have refused him */
    if (isOwnerAccount()) return true;
    var me = nkMyUid();
    return !!(doc && me && (doc.exempt || []).indexOf(me) >= 0);
  }
  function nkNum(v, d) { var n = parseInt(v, 10); return isFinite(n) && n > 0 ? n : d; }

  /* the words a refused send shows. The rules refused it; this is what the
     person is told instead of "you do not have permission". */
  function nkShutWords() {
    var now = Date.now();
    var l = SHUT.lock, f = SHUT.freeze;
    if (l && l.on === true && now >= nkMs(l.from) && now < nkMs(l.to) && !nkExempt(l)) {
      return String(l.closeText || '').trim() || T('الموقع مقفول دلوقتي.', 'The site is closed just now.');
    }
    if (f && f.on === true && nkMs(f.until) > now && !nkExempt(f)) {
      return String(f.words || f.text || '').trim() || T('الموقع واقف مؤقتًا.', 'The site is paused for a moment.');
    }
    return '';
  }

  /* both documents, live: the words have to be right the moment he saves them,
     and the strip above the composer has to go when the window ends */
  function nkShutRead(snap) {
    var d = (snap && snap.exists && snap.exists()) ? (snap.data() || {}) : {};
    SHUT.freeze = {
      on: d.freezeOn === true,
      text: String(d.text || ''),
      words: String(d.freezeText || ''),
      minutes: nkNum(d.minutes, 10),
      prayers: d.prayers || {},
      exempt: d.freezeExempt || [],
      until: d.until || null
    };
    SHUT.lock = {
      on: d.lockOn === true,
      from: d.from || null,
      to: d.to || null,
      closeText: String(d.closeText || ''),
      openText: String(d.openText || ''),
      exempt: d.lockExempt || []
    };
  }

  function nkShutWatch() {
    var h = nkFs();
    if (!h || SHUT.loaded) return;
    SHUT.loaded = true;
    try {
      h.fs.onSnapshot(nkShutRef(), function (snap) {
        nkShutRead(snap);
        nkPaintShutStrip();
      }, function () {});
    } catch (e) {}
  }

  /* the strip above the composer: while a shutter is running the person is
     told before they type, not after the send fails */
  function nkEnsureShutStrip() {
    var forms = document.querySelectorAll ? document.querySelectorAll('.composer') : [];
    for (var i = 0; i < forms.length; i++) {
      var f = forms[i];
      if (!f || !f.parentNode) continue;
      if (f.parentNode.querySelector('.shut-strip')) continue;
      var el = document.createElement('div');
      el.className = 'shut-strip';
      el.hidden = true;
      f.parentNode.insertBefore(el, f);
    }
  }

  function nkPaintShutStrip() {
    var said = nkShutWords();
    try { nkDmAnnounceCard(); } catch (e) {}
    nkEnsureShutStrip();
    var all = document.querySelectorAll ? document.querySelectorAll('.shut-strip') : [];
    for (var i = 0; i < all.length; i++) {
      all[i].textContent = said;
      all[i].hidden = !said;
    }
  }

  /* 248 - THE PAGE DOES NOT FIRE THE PRAYER ANY MORE.
     The Worker is the only place a prayer pause is started: it owns the clock,
     the KV mark and the announcement card. The page used to run the same race
     from its own timer with a localStorage mark, and neither side could see the
     other, so a prayer fired twice when the owner's page was open and the pause
     ran late. Everything that made the page fire it is gone: the tick, the
     fired marks, the write to settings/shutters and the card it posted. What
     stays is the read: nkShutWatch() listens to the shutter document, so a page
     that is open when the Worker writes the pause shows it at once, and the
     composer blocks the way it always did. */
  function nkTwo(n) { return ('0' + n).slice(-2); }

  /* ---- what the site is saying, in one place -----------------------------
     The pause's words while it runs, the lock's closing words while it is
     shut, and the lock's opening words for half an hour after it reopens. The
     room gets each of them as an announcements row, which it already draws as
     the site's card. A private chat has no room flow to carry one, so the same
     card is drawn at the top of the open thread for as long as its words are
     true, with the same builder the room uses - the site's mark, the label,
     and his words. */
  function nkAnnounceNow() {
    var now = Date.now();
    var f = SHUT.freeze, l = SHUT.lock;
    if (f && f.on === true && (String(f.words || '').trim() || String(f.text || '').trim()) && nkMs(f.until) > now && !nkExempt(f)) {
      return { text: String(f.words || f.text).trim(), kind: 'prayer' };
    }
    if (l && l.on === true && !nkExempt(l)) {
      var from = nkMs(l.from), to = nkMs(l.to);
      if (from && to && now >= from && now < to && String(l.closeText || '').trim()) {
        return { text: String(l.closeText).trim(), kind: 'lock-close' };
      }
      if (to && now >= to && now - to < 30 * 60000 && String(l.openText || '').trim()) {
        return { text: String(l.openText).trim(), kind: 'lock-open' };
      }
    }
    return null;
  }

  function nkAnnounceCardHtml(words) {
    /* no row in `announcements` stands behind this card - it is drawn from the
       freeze/lock settings - so there is nothing a pin could point at */
    return announcementHtml({ id: 'nk-ann', annId: 'nk-ann', text: words, pin: false });
  }

  function nkDmAnnounceCard() {
    var host = document.getElementById('dmMessages');
    if (!host) return;
    var old = document.getElementById('nkDmAnnounce');
    var said = nkAnnounceNow();
    var words = said ? said.text : '';
    if (!words) {
      if (old && old.parentNode) old.parentNode.removeChild(old);
      return;
    }
    if (old) {
      if (old.__nkWords !== words) {
        old.__nkWords = words;
        old.innerHTML = nkAnnounceCardHtml(words);
      }
      return;
    }
    var el = document.createElement('div');
    el.id = 'nkDmAnnounce';
    el.className = 'nk-ann-card';
    el.__nkWords = words;
    el.innerHTML = nkAnnounceCardHtml(words);
    host.insertBefore(el, host.firstChild);
  }

  /* the lock's two announcements, once each: the closing words when the window
     opens, the opening words when it ends. One page posts them, and that page
     is the owner's, the same page that posts the prayer. */
  function nkLockAnnounce() {
    var l = SHUT.lock;
    if (!l || l.on !== true) return;
    if (!isOwnerAccount()) return;
    if (!state.backend.sendAnnouncement) return;
    var now = Date.now();
    var from = nkMs(l.from), to = nkMs(l.to);
    var post = function (key, words) {
      if (!String(words || '').trim()) return;
      try {
        if (localStorage.getItem(key)) return;
        localStorage.setItem(key, '1');
      } catch (e) { return; }
      Promise.resolve(state.backend.sendAnnouncement(String(words).trim(), allRoomIds())).catch(function () {});
    };
    if (from && to && now >= from && now < to) {
      post('nokveth.lock.closed.' + from, l.closeText);
      return;
    }
    if (to && now >= to && now - to < 30 * 60000) {
      post('nokveth.lock.opened.' + to, l.openText);
    }
  }

  function nkShutStart() {
    nkShutWatch();
    if (SHUT.timer) return;
    /* 248 - the tick is gone with the prayer executor: what is left on this
       timer is the lock's own card, which the owner sets by hand */
    SHUT.timer = setInterval(function () { nkLockAnnounce(); nkDmAnnounceCard(); }, 20000);
    setTimeout(function () { nkLockAnnounce(); nkDmAnnounceCard(); }, 4000);
  }

  /* ---- the exception, resolved by name once, stored as uids ------------
     The rule can only read uids, so the name is resolved here, on the page
     that saves. The exception is fixed: the owner (who the rule exempts by
     himself) and Roka. Her account is registered in English, so both
     spellings are tried, ignoring case, and the screen says out loud which
     one matched - or that neither did. */

  var NK_EXCEPT_NAMES = ['roka', 'روكا'];

  function nkExceptLookup() {
    var rows = [];
    try { rows = sysAccounts() || []; } catch (e) { rows = []; }
    var uids = [], names = [];
    rows.forEach(function (acc) {
      if (!acc || !acc.uid) return;
      var folded = sysFold(acc.name || '');
      var plain = folded && folded.s ? folded.s : '';
      if (!plain) return;
      var low = plain.toLowerCase();
      if (NK_EXCEPT_NAMES.indexOf(low) >= 0 && uids.indexOf(acc.uid) < 0) {
        uids.push(acc.uid);
        names.push(String(acc.name || ''));
      }
    });
    return { uids: uids, names: names, ok: uids.length > 0 };
  }

  /* ---- the prayer screen ---- */

  function sysPrayerDraftNow() {
    var p = SHUT.freeze || {};
    return {
      on: p.on === true,
      text: String(p.text || ''),
      minutes: nkNum(p.minutes, 10),
      prayers: p.prayers || { fajr: true, dhuhr: true, asr: true, maghrib: true, isha: true }
    };
  }

  function sysShutReadPrayer() {
    var d = SYS.prayerDraft;
    if (!d) return;
    var t = document.getElementById('pText');
    if (t) d.text = t.value;
    var m = document.getElementById('pMin');
    if (m) d.minutes = nkNum(m.value, 10);
  }

  function sysPrayerBody() {
    var d = SYS.prayerDraft;
    var chips = NK_PRAYERS.map(function (row) {
      var on = d.prayers[row[0]] !== false;
      return sysBtn(T(row[1], row[2]) + (on ? ' ✓' : ''), 'p-prayer', { k: row[0] }, on ? 'primary small' : 'off small');
    }).join('');
    return '<div class="sys-form">' +
      '<div class="sys-row"><span class="sys-who">' + esc(T('التشغيل', 'On')) + '</span>' +
        '<span class="sys-row-acts">' + sysBtn(d.on ? T('شغال', 'On') : T('مقفول', 'Off'), 'p-on', null, d.on ? 'primary small' : 'off small') + '</span></div>' +
      '<label class="sys-field"><span>' + esc(T('الرسالة اللي تتنشر', 'The message sent out')) + '</span>' +
        '<textarea id="pText" rows="2" dir="auto">' + esc(d.text) + '</textarea></label>' +
      '<label class="sys-field"><span>' + esc(T('مدة الوقفة بالدقايق', 'Minutes the site pauses')) + '</span>' +
        '<input id="pMin" type="number" min="1" max="180" value="' + esc(String(d.minutes)) + '"></label>' +
      '<div class="sys-field"><span>' + esc(T('بتوقف على', 'Fires on')) + '</span><div class="sys-chips">' + chips + '</div></div>' +
      '<div class="sys-note">' + esc(T('الوقفة نفسها القواعد بتطبّقها: السيرفر بيرفض الكتابة لحد ما الميعاد يخلص، فمفيش حاجة تفضل مقفولة. لكن الإعلان بيتنشر من صفحتك وهي مفتوحة: لو الصفحة كانت مقفولة في ميعاد الصلاة، الصلاة دي بتفوت من غير إعلان. المواعيد من aladhan، مرة كل يوم.',
        'The pause itself is enforced on the server: the rules refuse writes until the time runs out, so nothing stays shut. The announcement is posted from your page while it is open: if the page is closed at the prayer time, that prayer passes without an announcement. Times come from aladhan, once a day.')) + '</div>' +
      '</div>' +
      '<div class="sys-acts">' + sysBtn(T('احفظ', 'Save'), 'prayer-save', null, 'primary') + sysBtn(T('رجوع', 'Back'), 'back') + '</div>';
  }

  function sysPrayerPaint() {
    sysScreen('<section class="sys-screen" id="prayerScreen">' +
      '<header class="sys-screen-head"><strong>' + esc(T('الصلاة', 'Prayer')) + '</strong></header>' +
      sysPrayerBody() + '</section>',
      { label: T('الصلاة', 'Prayer'), buttons: [{ label: T('افتح', 'Open'), act: 'prayer-open' }] });
  }

  function sysPrayerScreen() {
    SYS.prayerDraft = sysPrayerDraftNow();
    sysPrayerPaint();
  }

  function sysPrayerSave() {
    sysShutReadPrayer();
    var d = SYS.prayerDraft || sysPrayerDraftNow();
    var h = nkFs();
    if (!h) {
      sysPush(sysCard({ label: T('متحفظش', 'Not saved'), text: T('الصفحة مش موصولة بالسيرفر.', 'The page is not connected to the server.'), warn: true }));
      return;
    }
    var ex = nkExceptLookup();
    var doc = {
      freezeOn: d.on === true,
      text: String(d.text || '').trim(),
      minutes: nkNum(d.minutes, 10),
      prayers: d.prayers || {},
      freezeExempt: ex.uids,
      freezeNames: null,
      until: (SHUT.freeze && SHUT.freeze.until) || null,
      at: new Date()
    };
    nkShutWrite(doc).then(function () {
      sysCloseScreen();
      if (!ex.ok && d.on === true) {
        /* saved, but the exception it depends on did not resolve: say so
           rather than report a clean save, because the difference is whether
           he is shut out of his own site. It names nobody. */
        sysPush(sysCard({
          label: T('اتحفظ', 'Saved'),
          text: T('الاستثناء مش شغال دلوقتي. قولّي وأنا أظبطه.',
            'The exception is not in force right now. Tell me and I will sort it.'),
          warn: true
        }));
        return;
      }
      sysPush(sysCard({
        label: T('اتحفظ', 'Saved'),
        text: d.on ? T('الصلاة شغالة: ' + doc.minutes + ' دقايق وقفة.', 'Prayer is on: a ' + doc.minutes + ' minute pause.')
          : T('الصلاة مقفولة.', 'Prayer is off.')
      }));
    }).catch(function (err) {
      sysPush(sysCard({ label: T('متحفظش', 'Not saved'), text: friendlyError(err) || T('حاول تاني.', 'Try again.'), warn: true }));
    });
  }

  /* ---- the site lock screen ---- */

  function nkHHMM(d) { return nkTwo(d.getHours()) + ':' + nkTwo(d.getMinutes()); }

  function sysLockDraftNow() {
    var l = SHUT.lock || {};
    var from = l.from ? new Date(nkMs(l.from)) : null;
    var to = l.to ? new Date(nkMs(l.to)) : null;
    return {
      on: l.on === true,
      from: from ? nkHHMM(from) : '22:00',
      to: to ? nkHHMM(to) : '06:00',
      closeText: String(l.closeText || T('الموقع قافل دلوقتي.', 'The site is closed right now.')),
      openText: String(l.openText || T('الموقع فتح تاني.', 'The site is open again.'))
    };
  }

  function sysShutReadLock() {
    var d = SYS.lockDraft;
    if (!d) return;
    ['lFrom:from', 'lTo:to', 'lClose:closeText', 'lOpen:openText'].forEach(function (pair) {
      var bits = pair.split(':');
      var el = document.getElementById(bits[0]);
      if (el) d[bits[1]] = el.value;
    });
  }

  function sysLockBody() {
    var d = SYS.lockDraft;
    return '<div class="sys-form">' +
      '<div class="sys-row"><span class="sys-who">' + esc(T('التشغيل', 'On')) + '</span>' +
        '<span class="sys-row-acts">' + sysBtn(d.on ? T('شغال', 'On') : T('مقفول', 'Off'), 'l-on', null, d.on ? 'primary small' : 'off small') + '</span></div>' +
      '<div class="sys-field"><span>' + esc(T('من / لـ', 'From / to')) + '</span>' +
        '<div class="sys-pair"><input id="lFrom" type="time" value="' + esc(d.from) + '">' +
        '<input id="lTo" type="time" value="' + esc(d.to) + '"></div></div>' +
      '<label class="sys-field"><span>' + esc(T('رسالة القفل', 'The message when it closes')) + '</span>' +
        '<textarea id="lClose" rows="2" dir="auto">' + esc(d.closeText) + '</textarea></label>' +
      '<label class="sys-field"><span>' + esc(T('رسالة الفتح', 'The message when it reopens')) + '</span>' +
        '<textarea id="lOpen" rows="2" dir="auto">' + esc(d.openText) + '</textarea></label>' +
      '<div class="sys-note">' + esc(T('القفل بيفتح لوحده في الميعاد: نافذة وقت على السيرفر، مش سويتش.',
        'The lock opens by itself at the time: a window on the server, not a switch.')) + '</div>' +
      '</div>' +
      '<div class="sys-acts">' + sysBtn(T('احفظ', 'Save'), 'lock-save', null, 'primary') + sysBtn(T('رجوع', 'Back'), 'back') + '</div>';
  }

  function sysLockPaint() {
    sysScreen('<section class="sys-screen" id="lockScreen">' +
      '<header class="sys-screen-head"><strong>' + esc(T('قفل الموقع', 'Site lock')) + '</strong></header>' +
      sysLockBody() + '</section>',
      { label: T('قفل الموقع', 'Site lock'), buttons: [{ label: T('افتح', 'Open'), act: 'lock-open' }] });
  }

  function sysLockScreen() {
    SYS.lockDraft = sysLockDraftNow();
    sysLockPaint();
  }

  function sysLockSave() {
    sysShutReadLock();
    var d = SYS.lockDraft || sysLockDraftNow();
    var h = nkFs();
    if (!h) {
      sysPush(sysCard({ label: T('متحفظش', 'Not saved'), text: T('الصفحة مش موصولة بالسيرفر.', 'The page is not connected to the server.'), warn: true }));
      return;
    }
    var now = new Date();
    function at(hhmm, dayOffset) {
      var bits = String(hhmm || '00:00').split(':');
      return new Date(now.getFullYear(), now.getMonth(), now.getDate() + (dayOffset || 0),
        parseInt(bits[0], 10) || 0, parseInt(bits[1], 10) || 0, 0, 0);
    }
    var from = at(d.from, 0);
    var to = at(d.to, 0);
    if (to.getTime() <= from.getTime()) to = at(d.to, 1);
    /* a window that has already gone by is the next one, not a lock in the
       past that does nothing */
    if (to.getTime() <= now.getTime()) { from = at(d.from, 1); to = at(d.to, 1); if (to.getTime() <= from.getTime()) to = at(d.to, 2); }
    var ex = nkExceptLookup();
    var doc = {
      lockOn: d.on === true,
      from: from, to: to,
      closeText: String(d.closeText || '').trim(),
      reason: null,
      openText: String(d.openText || '').trim(),
      lockExempt: ex.uids,
      lockNames: null,
      at: new Date()
    };
    nkShutWrite(doc).then(function () {
      sysCloseScreen();
      if (!ex.ok && d.on === true) {
        sysPush(sysCard({
          label: T('اتحفظ', 'Saved'),
          text: T('الاستثناء مش شغال دلوقتي. قولّي وأنا أظبطه.',
            'The exception is not in force right now. Tell me and I will sort it.'),
          warn: true
        }));
        return;
      }
      sysPush(sysCard({
        label: T('اتحفظ', 'Saved'),
        text: d.on ? T('القفل شغال من ' + d.from + ' لـ ' + d.to + '.', 'The lock runs from ' + d.from + ' to ' + d.to + '.')
          : T('القفل مقفول.', 'The lock is off.')
      }));
    }).catch(function (err) {
      sysPush(sysCard({ label: T('متحفظش', 'Not saved'), text: friendlyError(err) || T('حاول تاني.', 'Try again.'), warn: true }));
    });
  }

  /* ---- the two read-only lists the dashboard used to carry --------------
     The rules have always let the owner read every thread and every room; what
     they never allowed is writing into one he is not in, and nothing here
     does. Every read below is a plain get: no read mark, no unread counter, no
     presence, no typing. The thread opens in the System chat and «رجوع» takes
     it away again. */

  function nkList(ref, opts) {
    var h = nkFs();
    if (!h) return Promise.reject(new Error('offline'));
    var q = ref;
    if (opts && opts.order) q = h.fs.query(q, h.fs.orderBy(opts.order, opts.dir || 'desc'));
    if (opts && opts.limit) q = h.fs.query(q, h.fs.limit(opts.limit));
    return h.fs.getDocs(q).then(function (snap) {
      var out = [];
      snap.forEach(function (d) { out.push({ id: d.id, data: d.data() || {} }); });
      return out;
    });
  }

  function nkWhen(ms) {
    if (!ms) return '';
    try { return formatTime(ms); } catch (e) { return ''; }
  }

  function sysChatsScreen() {
    var h = nkFs();
    if (!h) { sysPush(sysSay(T('الصفحة مش موصولة بالسيرفر.', 'The page is not connected to the server.'))); return; }
    nkList(h.fs.collection(h.db, 'conversations')).then(function (rows) {
      rows.sort(function (a, b) { return (nkMs(b.data.lastAt) || 0) - (nkMs(a.data.lastAt) || 0); });
      var body = rows.length ? '<div class="sys-rows">' + rows.map(function (row) {
        var names = (row.data.names || []).filter(Boolean).join(' · ');
        var last = String(row.data.lastText || '').slice(0, 140);
        var when = nkWhen(nkMs(row.data.lastAt));
        /* the row is a preview; the button is the way to the thread itself,
           opened the way the owner may read one: read-only, nothing marked */
        var mine = (state.me && state.me.uid) || '';
        var others = (row.data.members || []).filter(function (u) { return u && u !== mine; });
        var known = others.filter(function (u) {
          return (state.accounts || []).some(function (a) { return a && a.uid === u; });
        })[0] || '';
        var acts = sysBtn(T('معاينة', 'Preview'), 'conv-open', { id: row.id }, 'small');
        acts += known
          ? sysBtn(T('افتح المحادثة', 'Open the chat'), 'conv-goto', { id: row.id, uid: known, name: names }, 'small primary')
          : sysBtn(T('الحساب مش موجود', 'The account is gone'), null, null, 'small off');
        return sysRow('<strong>' + esc(names || row.id) + '</strong><em>' +
          esc(last || T('مفيش رسايل', 'no messages')) + (when ? ' · ' + esc(when) : '') + '</em>', acts);
      }).join('') + '</div>' : '<p class="sys-note">' + esc(T('مفيش محادثات.', 'No conversations.')) + '</p>';
      sysScreen('<section class="sys-screen"><header class="sys-screen-head"><strong>' +
        esc(T('المحادثات', 'Conversations')) + '</strong><span class="sys-count">' + esc(String(rows.length)) +
        '</span></header><p class="sys-note">' +
        esc(T('قراءة بس: مفيش علامة قراءة، ولا كتابة، ولا تايبينج.', 'Read only: no read mark, no write, no typing.')) +
        '</p>' + body + '<div class="sys-acts">' + sysBtn(T('رجوع', 'Back'), 'back') + '</div></section>',
        { label: T('المحادثات', 'Conversations') });
    }).catch(function (err) {
      sysPush(sysCard({ label: T('مش قادر', 'Could not'), text: friendlyError(err) || T('حاول تاني.', 'Try again.'), warn: true }));
    });
  }

  function sysChatOpen(convId) {
    var h = nkFs();
    if (!h || !convId) return;
    nkList(h.fs.collection(h.db, 'conversations', convId, 'messages'),
      { order: 'createdAt', dir: 'asc', limit: 200 }).then(function (rows) {
      var body = rows.length ? rows.map(function (row) {
        var d = row.data || {};
        var who = String(d.author || d.uid || '');
        var when = nkWhen(nkMs(d.createdAt));
        var text = String(d.text || '');
        if (d.media && d.media.kind) text = (text ? text + ' ' : '') + '[' + d.media.kind + ']';
        return '<div class="sys-line-row"><strong>' + esc(who) + '</strong>' +
          (when ? ' <span class="sys-when">' + esc(when) + '</span>' : '') +
          '<div class="sys-line" dir="auto">' + highlightMentions(text) + '</div></div>';
      }).join('') : '<p class="sys-note">' + esc(T('مفيش رسايل في المحادثة دي.', 'No messages in this thread.')) + '</p>';
      sysScreen('<section class="sys-screen"><header class="sys-screen-head"><strong>' +
        esc(T('محادثة', 'A conversation')) + '</strong><span class="sys-count">' + esc(String(rows.length)) +
        '</span></header><p class="sys-note">' +
        esc(T('قراءة بس. اللي بيتقري هنا مش بيتعلّم مقروء، ومش بيوصل صاحبه حاجة.',
          'Read only. Reading here marks nothing read, and the other side is told nothing.')) +
        '</p><div class="sys-thread">' + body + '</div><div class="sys-acts">' +
        sysBtn(T('رجوع للمحادثات', 'Back to the list'), 'conv-list') + sysBtn(T('رجوع', 'Back'), 'back') +
        '</div></section>', { label: T('محادثة', 'A conversation') });
    }).catch(function (err) {
      sysPush(sysCard({ label: T('مش قادر', 'Could not'), text: friendlyError(err) || T('حاول تاني.', 'Try again.'), warn: true }));
    });
  }

  function sysRoomsScreen() {
    var h = nkFs();
    if (!h) { sysPush(sysSay(T('الصفحة مش موصولة بالسيرفر.', 'The page is not connected to the server.'))); return; }
    nkList(h.fs.collection(h.db, 'rooms')).then(function (rows) {
      rows.sort(function (a, b) { return String(a.data.name || '').localeCompare(String(b.data.name || '')); });
      var body = rows.length ? '<div class="sys-rows">' + rows.map(function (row) {
        var d = row.data || {};
        var bits = [String(d.ownerName || ''), T((d.members || []).length + ' عضو', (d.members || []).length + ' members')];
        if (d.closed === true) bits.push(T('مقفول', 'closed'));
        var acts = sysBtn(T('معاينة', 'Preview'), 'room-open', { id: row.id }, 'small');
        acts += (d.members || []).length
          ? sysBtn(T('افتح الروم', 'Open the room'), 'room-goto', { id: row.id }, 'small primary')
          : sysBtn(T('الروم مش موجود', 'The room is gone'), null, null, 'small off');
        return sysRow('<strong>' + esc(String(d.name || row.id)) + '</strong><em>' + esc(bits.filter(Boolean).join(' · ')) + '</em>', acts);
      }).join('') + '</div>' : '<p class="sys-note">' + esc(T('مفيش رومات.', 'No rooms.')) + '</p>';
      sysScreen('<section class="sys-screen"><header class="sys-screen-head"><strong>' +
        esc(T('الرومات', 'Rooms')) + '</strong><span class="sys-count">' + esc(String(rows.length)) +
        '</span></header><p class="sys-note">' +
        esc(T('قراءة بس: الاسم، صاحب الروم، الأعضاء، والحالة.', 'Read only: name, supervisor, members, state.')) +
        '</p>' + body + '<div class="sys-acts">' + sysBtn(T('رجوع', 'Back'), 'back') + '</div></section>',
        { label: T('الرومات', 'Rooms') });
    }).catch(function (err) {
      sysPush(sysCard({ label: T('مش قادر', 'Could not'), text: friendlyError(err) || T('حاول تاني.', 'Try again.'), warn: true }));
    });
  }

  function sysRoomOpen(roomId) {
    var h = nkFs();
    if (!h || !roomId) return;
    nkList(h.fs.collection(h.db, 'rooms', roomId, 'messages'),
      { order: 'createdAt', dir: 'asc', limit: 200 }).then(function (rows) {
      var body = rows.length ? rows.map(function (row) {
        var d = row.data || {};
        var who = String(d.author || d.uid || '');
        var when = nkWhen(nkMs(d.createdAt));
        var text = String(d.text || '');
        if (d.media && d.media.kind) text = (text ? text + ' ' : '') + '[' + d.media.kind + ']';
        return '<div class="sys-line-row"><strong>' + esc(who) + '</strong>' +
          (when ? ' <span class="sys-when">' + esc(when) + '</span>' : '') +
          '<div class="sys-line" dir="auto">' + highlightMentions(text) + '</div></div>';
      }).join('') : '<p class="sys-note">' + esc(T('مفيش رسايل في الروم ده.', 'No messages in this room.')) + '</p>';
      sysScreen('<section class="sys-screen"><header class="sys-screen-head"><strong>' +
        esc(T('روم', 'A room')) + '</strong><span class="sys-count">' + esc(String(rows.length)) +
        '</span></header><p class="sys-note">' +
        esc(T('قراءة بس. مفيش كتابة ولا علامة قراءة.', 'Read only. Nothing written, nothing marked read.')) +
        '</p><div class="sys-thread">' + body + '</div><div class="sys-acts">' +
        sysBtn(T('رجوع للرومات', 'Back to the list'), 'room-list') + sysBtn(T('رجوع', 'Back'), 'back') +
        '</div></section>', { label: T('روم', 'A room') });
    }).catch(function (err) {
      sysPush(sysCard({ label: T('مش قادر', 'Could not'), text: friendlyError(err) || T('حاول تاني.', 'Try again.'), warn: true }));
    });
  }

  /* the summary, here instead of in the sidebar: the same request the member
     makes, answered in this chat, and the words stay in the log */
  function sysSummary() {
    var be = state.backend;
    if (!be || !be.summarize) { sysPush(sysSay(summaryErrorText('no_summary_endpoint'))); return; }
    if (state.summaryBusy) { sysPush(sysSay(T('في ملخص شغال…', 'A summary is already running…'))); return; }
    state.summaryBusy = true;
    sysPush(sysSay(T('بقرا آخر اللي اتقال…', 'Reading what was said since your last visit…')));
    be.summarize({
      since: summarySince(),
      conv: '',
      name: '',
      lang: (window.NokvethI18n && window.NokvethI18n.lang() === 'en') ? 'en' : 'ar'
    }).then(function (res) {
      state.summaryBusy = false;
      if (!res || res.empty) {
        sysPush(sysSay(T('مفيش حاجة جديدة من آخر زيارة.', 'Nothing new since your last visit.')));
        return;
      }
      var lines = String(res.text || '').split('\n').map(function (l) { return l.trim(); }).filter(Boolean);
      sysPush(sysCard({
        label: T('ملخص', 'Summary'),
        text: '',
        body: '<div class="sys-sum">' + lines.map(function (l) {
          var bullet = /^[•\-*]\s*/.test(l);
          return '<p class="sum-line' + (bullet ? ' b' : '') + '">' + esc(l.replace(/^[•\-*]\s*/, '')) + '</p>';
        }).join('') + '</div>'
      }));
    }).catch(function (err) {
      state.summaryBusy = false;
      sysPush(sysSay(summaryErrorText((err && (err.code || err.message)) || '')));
    });
  }

  function sysHandle(raw) {
    var text = String(raw == null ? '' : raw).trim();
    if (!text) return;
    sysPush(sysMe(text));
    var f = sysFold(text);

    if (sysHas(f, 'الاوامر') || sysHas(f, 'اوامر')) { sysCmdList(); return; }
    if (sysHas(f, 'القايمه')) { sysListScreen(); return; }
    if (sysHas(f, 'الرسايل')) { sysTextsScreen(); return; }
    if (sysHas(f, 'الاعضاء')) { sysMembersScreen(); return; }
    if (sysHas(f, 'الخطط')) { sysPlansScreen(); return; }
    if (sysHas(f, 'اعلن')) { sysAnnounce(sysRest(f, 'اعلن')); return; }
    if (sysHas(f, 'اعلان')) { sysAnnounce(sysRest(f, 'اعلان')); return; }
    if (sysHas(f, 'الصلاه')) { sysPrayerScreen(); return; }
    if (sysHas(f, 'المحادثات')) { sysChatsScreen(); return; }
    if (sysHas(f, 'الرومات')) { sysRoomsScreen(); return; }
    if (sysHas(f, 'قفل الموقع')) { sysLockScreen(); return; }
    if (sysHas(f, 'الارقام') || sysHas(f, 'ارقام')) { sysNumbers(); return; }
    if (sysHas(f, 'الاغنيه') || sysHas(f, 'اغنيه') || sysHas(f, 'الموسيقي')) {
      if (window.NokvethSong && window.NokvethSong.sysCommand) window.NokvethSong.sysCommand();
      else sysPush(sysSay(T('الصفحة مش محمّلة بالكامل.', 'The page is not fully loaded.')));
      return;
    }
    if (sysHas(f, 'ملخص') || sysHas(f, 'ملخصات')) { sysSummary(); return; }
    if (sysHas(f, 'التسجيلات') || sysHas(f, 'تسجيلات')) { sysRecordingsScreen(); return; }
    if (sysHas(f, 'باك اب') || sysHas(f, 'باكاب') || sysHas(f, 'نسخه احتياطيه')) { sysBackup(); return; }
    /* anything that is not a command is a sentence to the assistant: it knows
       the site, and it answers here, in this chat. A command keeps its own
       path above, so nothing that already worked changes. */
    if (window.NokvethAI && window.NokvethAI.ask) { window.NokvethAI.ask(text); return; }
    sysPush(sysSay(T('مش فاهم الأمر ده. اكتب «الأوامر» وهتلاقي القايمة كلها.',
      'That is not a command I know. Type «الأوامر» for the whole list.')));
  }

  /* ---- what the buttons do ---- */

  function sysClick(ev) {
    /* a refused message opens where it happened; the cards are redrawn with
       the feed, so the tap is caught here instead of on each card */
    var refusal = ev.target && ev.target.closest ? ev.target.closest('[data-sys]') : null;
    if (refusal) { ev.preventDefault(); jumpToRefusal(refusal); return; }
    var btn = ev.target && ev.target.closest ? ev.target.closest('[data-sys-act]') : null;
    if (!btn) return;
    var act = btn.getAttribute('data-sys-act') || '';
    var uid = btn.getAttribute('data-uid') || '';
    var tier = btn.getAttribute('data-tier') || '';
    var tiers = ['free', 'pro', 'max'];
    ev.preventDefault();
    /* the site's song keeps its own buttons in the System chat: it answers
       for them here, so this file does not have to know them */
    if (window.NokvethSong && window.NokvethSong.sysAct && window.NokvethSong.sysAct(act, btn)) return;
    if (act === 'cmds') { sysCmdList(); return; }
    if (act === 'prayer-open') { sysPrayerScreen(); return; }
    if (act === 'lock-open') { sysLockScreen(); return; }
    if (act === 'p-on') {
      sysShutReadPrayer();
      SYS.prayerDraft.on = !SYS.prayerDraft.on;
      sysPrayerPaint();
      return;
    }
    if (act === 'p-prayer') {
      sysShutReadPrayer();
      var pKey = btn.getAttribute('data-k') || '';
      var pOn = SYS.prayerDraft.prayers || {};
      pOn[pKey] = pOn[pKey] === false;
      SYS.prayerDraft.prayers = pOn;
      sysPrayerPaint();
      return;
    }
    if (act === 'prayer-save') { sysPrayerSave(); return; }
    if (act === 'l-on') {
      sysShutReadLock();
      SYS.lockDraft.on = !SYS.lockDraft.on;
      sysLockPaint();
      return;
    }
    if (act === 'lock-save') { sysLockSave(); return; }
    if (act === 'conv-list') { sysChatsScreen(); return; }
    if (act === 'conv-goto') {
      /* the thread itself, opened read-only: no composer, no read mark, no
         presence, and the other side is told nothing */
      var gotoId = btn.getAttribute('data-id') || '';
      var gotoUid = btn.getAttribute('data-uid') || '';
      var gotoName = btn.getAttribute('data-name') || '';
      if (!gotoId) return;
      sysCloseScreen();
      openDM(gotoUid, gotoName, { convId: gotoId, readOnly: true });
      return;
    }
    if (act === 'room-goto') {
      var roomId = btn.getAttribute('data-id') || '';
      if (!roomId) return;
      var known = roomById(roomId);
      if (!known) {
        sysPush(sysCard({ label: T('الروم مش موجود', 'The room is gone'),
          text: T('الروم ده مش في القايمة دلوقتي، فمفيش حاجة تفتح.', 'That room is not in the list just now, so there is nothing to open.'),
          warn: true }));
        return;
      }
      var mineThere = !!(state.me && (known.members || []).indexOf(state.me.uid) >= 0);
      sysCloseScreen();
      openRoom(roomId, { readOnly: !mineThere });
      return;
    }
    if (act === 'conv-open') { sysChatOpen(btn.getAttribute('data-id') || ''); return; }
    if (act === 'room-list') { sysRoomsScreen(); return; }
    if (act === 'room-open') { sysRoomOpen(btn.getAttribute('data-id') || ''); return; }
    if (act === 'back') { sysCloseScreen(); return; }
    if (act === 'list-save') {
      var box = document.getElementById('sysListBox');
      if (!box) return;
      var words = String(box.value || '').split('\n').map(function (w) { return w.trim(); }).filter(Boolean);
      sysSaveWords(words).then(function () {
        sysCloseScreen();
        sysPush(sysCard({ label: T('اتحفظ', 'Saved'), text: T('القايمة بقت ' + words.length + ' سطر.', 'The list is ' + words.length + ' entries now.') }));
      }).catch(function (err) {
        sysPush(sysCard({ label: T('متحفظش', 'Not saved'), text: friendlyError(err) || T('حاول تاني.', 'Try again.'), warn: true }));
      });
      return;
    }
    if (act === 'run-cmd') { sysHandle(btn.getAttribute('data-cmd') || ''); return; }
    if (act === 'texts-save') { sysTextsSave(); return; }
    if (act === 'mem-list') { sysMembersScreen(); return; }
    if (act === 'list-open') { sysListScreen(); return; }
    if (act === 'texts-open') { sysTextsScreen(); return; }
    if (act === 'rec-list') { sysRecordingsScreen(); return; }
    if (act === 'mem-switches') { sysMemberSwitches(uid); return; }
    if (act === 'draft-perm') {
      var dk = btn.getAttribute('data-k') || '';
      if (SYS.draft && SYS.draft.kind === 'person') { SYS.draft.perms[dk] = !SYS.draft.perms[dk]; sysPaintPerson(); }
      return;
    }
    if (act === 'draft-tier') {
      if (SYS.draft && SYS.draft.kind === 'person') { SYS.draft.tier = tier; sysPaintPerson(); }
      return;
    }
    if (act === 'person-save') { sysPersonSave(); return; }
    if (act === 'mem-remove') { sysMemberRemoveAsk(uid); return; }
    if (act === 'mem-remove-yes') { sysMemberRemove(uid); return; }
    if (act === 'mem-remove-no') { sysCloseScreen(); return; }
    if (act === 'mem-drop') { sysDropMemberRow(uid, btn.getAttribute('data-name') || ''); return; }
    if (act === 'plan-list') { sysPlansScreen(); return; }
    if (act === 'plan-hide') {
      if (SYS.draft && SYS.draft.kind === 'plans') { SYS.draft.hidden[tier] = !SYS.draft.hidden[tier]; sysPaintPlans(); }
      return;
    }
    if (act === 'plan-cell') {
      var rowId = btn.getAttribute('data-row') || '';
      if (SYS.draft && SYS.draft.kind === 'plans') {
        SYS.draft.rows.forEach(function (r) { if (r.id === rowId && tiers.indexOf(tier) !== -1) r[tier] = !r[tier]; });
        sysPaintPlans();
      }
      return;
    }
    if (act === 'plan-price') {
      if (SYS.draft && SYS.draft.kind === 'plans') { SYS.draft.editing = tier; sysPaintPlans(); }
      return;
    }
    if (act === 'plan-table') {
      if (SYS.draft && SYS.draft.kind === 'plans') { SYS.draft.show = !SYS.draft.show; sysPaintPlans(); }
      return;
    }
    if (act === 'plans-save') { sysPlansSaveAll(); return; }
    if (act === 'call-listen') { sysListen(btn.getAttribute('data-call') || ''); return; }
    if (act === 'rec-del') {
      var id = btn.getAttribute('data-id') || '';
      if (!id || !state.backend.deleteCallRecording) return;
      state.backend.deleteCallRecording(id).then(function () {
        sysPush(sysSay(T('التسجيل اتمسح من القايمة. الملف نفسه لسه في مكتبة الوسايط.',
          'The row is gone from the list. The file itself is still in the media library.')));
      }).catch(function (err) {
        sysPush(sysCard({ label: T('مش قادر', 'Could not'), text: friendlyError(err) || T('حاول تاني.', 'Try again.'), warn: true }));
      });
      return;
    }
  }

  /* the accounts list is live: while a screen that reads it is open, a change
     from anywhere redraws it instead of leaving a stale row on the page */
  function sysAccountsChanged() {
    var screen = SYS.screen >= 0 ? SYS.log[SYS.screen] : null;
    if (!screen) return;
    if (document.getElementById('sysLeftovers')) { sysMembersScreen(); return; }
    var toggle = document.querySelector('#sysTalk [data-sys-act="feat-toggle"]');
    if (toggle) sysMemberSwitches(toggle.getAttribute('data-uid') || '');
  }

  function wireSystem() {
    var list = $('#dmList');
    if (list && !list.__nkWiredSys) {
      list.__nkWiredSys = 1;
      list.addEventListener('click', sysClick);
      list.addEventListener('keydown', function (ev) {
        if (ev.key !== 'Enter' && ev.key !== ' ') return;
        var card = ev.target && ev.target.closest ? ev.target.closest('[data-sys]') : null;
        if (!card) return;
        ev.preventDefault();
        jumpToRefusal(card);
      });
    }
    var form = $('#sysComposer');
    var input = $('#sysInput');
    if (form && !form.__nkWiredSys) {
      form.__nkWiredSys = 1;
      form.addEventListener('submit', function (ev) {
        ev.preventDefault();
        if (!input) return;
        var text = input.value;
        if (!String(text || '').trim()) return;
        input.value = '';
        sysHandle(text);
      });
    }
    if (input && !input.__nkWiredSys) {
      input.__nkWiredSys = 1;
      input.addEventListener('keydown', function (ev) {
        if (ev.key !== 'Enter' || ev.shiftKey) return;
        ev.preventDefault();
        if (form && form.requestSubmit) form.requestSubmit();
        else if (form) form.dispatchEvent(new Event('submit', { cancelable: true }));
      });
    }
  }

  function sysStart() {
    if (!state.me || !(state.me.admin || isOwnerIdentity())) return;
    wireSystem();
    if (!SYS.hello && !SYS.log.length) {
      SYS.hello = true;
      sysPush(sysCard({
        label: 'System',
        text: T('اكتب أمر هنا، أو كلّم الـAI في أي حاجة عن الموقع. «الأوامر» بتوريك كل اللي أقدر أعمله.', 'Type a command, or talk to the AI about anything on the site. «الأوامر» lists everything I can do.'),
        acts: sysBtn(T('الأوامر', 'Commands'), 'cmds')
      }));
    }
    sysWatchCalls();
    sysWatchBurned();
  }

  function sysCleanup() {
    if (SYS.callsUnsub) { try { SYS.callsUnsub(); } catch (e) {} }
    if (SYS.burnUnsub) { try { SYS.burnUnsub(); } catch (e) {} }
    SYS.callsUnsub = null;
    SYS.burnUnsub = null;
    SYS.seen = {};
    SYS.log = [];
    SYS.refu = [];
    SYS.ascii = [];
    SYS.screen = -1;
    SYS.plans = null;
    SYS.admin = null;
    SYS.hello = false;
  }

  /* typing again, or a send that worked, takes the line away - and only one
     line is ever on screen, because there is one element per composer */
  function wireRefusalNotes() {
    [['#input', 'main'], ['#roomInput', 'room'], ['#dmInput', 'dm']].forEach(function (pair) {
      var box = $(pair[0]);
      var el = refusalNote(pair[1]);
      if (!box || !el || el.__nkWired) return;
      el.__nkWired = 1;
      box.addEventListener('input', function () {
        if (Date.now() - (el.__nkShownAt || 0) < 500) return;
        el.hidden = true;
      });
    });
  }

  /* The composer empties itself on every submit, before it knows whether the
     send worked. A refused message has to be given back - the card tells the
     person to take the entry out and send it again, and they cannot do that to
     words that are gone - so the text is put back now and again once the
     composer's own clear has run. */
  /* The composer's visible box is the contenteditable layer, not the invisible
     textarea behind it (opacity 0). Focusing the hidden one is what a phone
     reads as the field going away, and the keyboard goes with it - so the
     caret goes back into the box the person was actually typing in, without a
     scroll that would move the page under the keyboard. */
  function focusComposer() {
    var edit = document.querySelector('.nk-edit');
    var box = $('#input');
    var target = (edit && edit.getAttribute('contenteditable') === 'true') ? edit : box;
    if (!target) return;
    try { target.focus({ preventScroll: true }); }
    catch (e) { try { target.focus(); } catch (e2) {} }
  }

  function putBack(input, text) {
    if (!input) return;
    var restore = function () {
      if (input.value) return;
      input.value = text;
      try { input.dispatchEvent(new Event('input', { bubbles: true })); } catch (e) {}
      if (typeof autoGrow === 'function') autoGrow();
    };
    restore();
    setTimeout(restore, 0);
    setTimeout(restore, 80);
  }

  /* ---- the bubble that is already on its way --------------------------
   * The room listens for messages and draws what the database has. A send
     only reaches the server after a round trip, so for several seconds the
     person saw an empty box and nothing else - which reads as a lost
     message. These three keep that bubble on screen: drawn at once, kept
     while the write is in flight, marked when the write is refused, and
     dropped the moment the real one arrives in the feed. */
  function pendingDrop(local) {
    state.pendingSends = (state.pendingSends || []).filter(function (p) { return p !== local; });
    renderMessages({ keepScroll: true });
  }
  function pendingFail(local) {
    if (!local || local.failed) return;
    local.failed = true; local.pending = false;
    renderMessages({ keepScroll: true });
  }
  function pendingAck(local) {
    if (!local) return;
    local.ack = true;
    renderMessages({ keepScroll: true });
  }

  /* ---- a long message, shown whole but not all at once -------------------
   * The words are on the page in full: the bubble simply does not grow past a
   * block of them. A message that fits gets no control at all, and the ones
   * that do not get one line at the end that opens the rest in place. The
   * open/closed state is kept per message id so a repaint does not shut a
   * message the person just opened.
   */
  var READ_MORE_PX = 280;
  var openedLong = {};
  function readMoreLabel(open) {
    return open ? T('\u0627\u0642\u0631\u0623 \u0623\u0642\u0644', 'Read less')
                : T('\u0627\u0642\u0631\u0623 \u0627\u0644\u0645\u0632\u064a\u062f', 'Read more');
  }
  function applyReadMore(root) {
    if (!root || !root.querySelectorAll) return;
    var bubbles = root.querySelectorAll('.bubble');
    for (var i = 0; i < bubbles.length; i++) {
      var bubble = bubbles[i];
      if (bubble.querySelector('.read-more')) continue;
      var text = bubble.querySelector('.msg-text');
      if (!text) continue;
      /* a block of characters is a picture. Cutting it in half behind "read
         more" leaves half a face on screen, so it is never clamped. */
      if (text.querySelector && text.querySelector('pre.nk-code')) continue;
      var art = bubble.closest ? bubble.closest('.msg') : null;
      var id = art ? art.getAttribute('data-id') : '';
      var wasOpen = !!(id && openedLong[id]);
      text.classList.add('clampable');
      if (wasOpen) text.classList.add('clamped-open');
      var long = text.scrollHeight > READ_MORE_PX + 60;
      text.classList.remove('clampable');
      if (!long && !wasOpen) continue;
      text.classList.add('clamped');
      if (wasOpen) text.classList.add('clamped-open');
      var btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'read-more';
      btn.textContent = readMoreLabel(wasOpen);
      btn.addEventListener('click', function (ev) {
        ev.preventDefault();
        ev.stopPropagation();
        var el = this.previousElementSibling;
        var host = this.parentNode && this.parentNode.closest ? this.parentNode.closest('.msg') : null;
        var key = host ? host.getAttribute('data-id') : '';
        var open = !(el && el.classList.contains('clamped-open'));
        if (el) el.classList.toggle('clamped-open', open);
        if (key) { if (open) openedLong[key] = 1; else delete openedLong[key]; }
        this.textContent = readMoreLabel(open);
      });
      text.parentNode.insertBefore(btn, text.nextSibling);
    }
  }

  function renderMessages(opts) {
    watchReactions(state.messages);
    opts = opts || {};
    /* an accepted send leaves the pending row as soon as its real message is
       in the feed, so the two are never on screen together */
    if (state.pendingSends && state.pendingSends.length) {
      var claimed = {};
      var real = state.messages || [];
      state.pendingSends = state.pendingSends.filter(function (p) {
        /* a bubble nobody answered for two minutes is not still on its way */
        if (Date.now() - p.createdAt > 120000) return false;
        /* the room's own rule for "mine" is the name, not a uid: a message
           from the database carries authorId and no uid, so matching on uid
           never matched and the pending bubble stayed for two minutes.
           The answer does not wait for the write's promise: the stream carries
           the real message before that promise settles, and waiting for it drew
           both the bubble and its copy for a moment. One real message answers
           one bubble, and only a message written at or after the bubble's own
           time counts, so two identical sends in a row stay two bubbles. */
        for (var pi = 0; pi < real.length; pi++) {
          var rm = real[pi];
          if (!rm || claimed[rm.id]) continue;
          if (!same(rm.author, p.author)) continue;
          if (String(rm.text || '') !== p.text) continue;
          if ((rm.createdAt || 0) < p.createdAt - 2000) continue;
          if (Math.abs((rm.createdAt || 0) - p.createdAt) >= 120000) continue;
          claimed[rm.id] = true;
          return false;
        }
        return true;
      });
    }
    var listEl = $('#messageList');
    var scroller = $('#messages');
    var beforeHeight = scroller.scrollHeight;
    var beforeTop = scroller.scrollTop;

    /* what is due from the schedule joins the room in its own place in time */
    var visible = mergedFeed(mergedFeed(mergedFeed(state.messages, dueAsMessages(state.sched.mainDue)),
      inFlowAnnouncements(state.announcements, state.messages, PUBLIC_ROOM)),
      inFlowRefusals(state.refusals, state.messages));
    if (state.pendingSends && state.pendingSends.length) visible = mergedFeed(visible, state.pendingSends);
    var welcome = state.welcome && !state.welcomed ? state.welcome : '';
    var jobs = visible.map(function (msg) {
      return fetchWhisper(msg).then(function () {
        return resolveMediaUrl(msg).then(function (url) { return { msg: msg, url: url }; });
      });
    });

    return Promise.all(jobs).then(function (items) {
      var lastDay = null;
      /* A block is about private messages only. What a person says in the
         public room stays visible to everybody, blocked or not: hiding it
         would let one member silence another. */
      var html = items.map(function (item, idx) {
        var msg = item.msg;
        var mine = state.me && same(msg.author, state.me.name);
        var owner = isOwnerName(msg.author);
        var day = dayLabel(msg.createdAt);
        var divider = '';
        if (day !== lastDay) {
          divider = '<div class="day-divider"><span>' + esc(day) + '</span></div>';
          lastDay = day;
        }

        /* the message the person just sent: on screen before the server has
           answered, saying what it is doing, never pretending to be sent */
        if (msg.pending) {
          return divider + '<article class="msg pending' + (mine ? ' mine' : '') + (msg.failed ? ' failed' : '') + '" data-id="' + esc(msg.id) + '">' +
            avatarTag(msg.author, msg.uid) +
            '<div class="msg-body">' +
            '<div class="msg-head"><span class="name">' + esc(authorLabel(msg.author, msg.uid)) + '</span>' +
            '<time>' + esc(formatTime(msg.createdAt)) + '</time></div>' +
            '<div class="bubble">' + (msg.text ? '<div class="msg-text" dir="auto">' + highlightMentions(msg.text) + '</div>' : '') +
            '<div class="pending-note">' + (msg.failed
              ? T('مبعتتش · جرّب تاني', 'Not sent · try again')
              : T('بيتبعت…', 'Sending…')) + '</div></div></div></article>';
        }

        /* an announcement has no sender and no time of its own to show: it
           is the card the site drops into the flow at the moment it was sent */
        if (msg.announcement) return divider + announcementHtml(msg);
        /* a refusal is the same card, and it says one thing: a message was not
           sent. It never says whose. */
        if (msg.refusal) return divider + refusalHtml(msg);

        /* one avatar per run: a message from the same person, within five
           minutes of the one above it and under the same day, is part of that
           person's block rather than a new one */
        var prevMsg = idx > 0 && items[idx - 1] ? items[idx - 1].msg : null;
        var grouped = !!(prevMsg && !divider && !prevMsg.deleted && !msg.deleted
          && !prevMsg.whisper && !msg.whisper && !prevMsg.burn && !burnState(msg)
          && same(prevMsg.author, msg.author)
          && (msg.createdAt - (prevMsg.createdAt || 0)) < 300000);

        var burn = burnState(msg);
        if (burn === 'sealed' || burn === 'burned') {
          return divider + '<article class="msg burn' + (mine ? ' mine' : '') + (burn === 'burned' ? ' burned' : '') + '" data-id="' + esc(msg.id) + '" data-burn="' + burn + '">' +
            avatarTag(msg.author) +
            '<div class="msg-body">' +
            '<div class="msg-head"><span class="name">' + esc(authorLabel(msg.author)) + '</span>' +
            '<time>' + esc(formatTime(msg.createdAt)) + '</time></div>' +
            '<div class="bubble burn-bubble">' +
            (burn === 'burned'
              ? '<div class="burn-note">This message burned</div>'
              : '<div class="burn-note">Burning message · tap once to open</div>') +
            '</div></div></article>';
        }

        /* the sender's copy and the owner's view of a burning message: it
           never seals for them, so it draws as an ordinary message with one
           line saying what it is */
        var burnLine = burn === 'kept'
          ? '<div class="burn-line">Burning message</div>' : '';

        /* a deleted message is gone: no tombstone, no line saying it was
           deleted. The reply that pointed at it keeps its words and loses
           only the quote. */
        if (msg.deleted) return '';

        /* the site's welcome, written into the room when an account is made:
           a real message in its own place in the list, and nothing like a
           person's message - no avatar, no name, no actions on it. The words
           are the owner's, verbatim; only the placeholder is filled in, from
           the name the row already carries. */
        if (msg.kind === 'greeting') {
          var greetLine = String(msg.text || '');
          if (msg.greeted) greetLine = greetLine.split('[الاسم]').join(msg.greeted);
          return divider + '<article class="msg greeting" data-id="' + esc(msg.id) + '">' +
            '<span class="greeting-mark" aria-hidden="true">\u25c6</span>' +
            '<div class="msg-body"><div class="bubble greeting-bubble">' +
            '<div class="msg-text" dir="auto">' + highlightMentions(greetLine) + '</div>' +
            '</div>' +
            '<div class="greeting-who">' + esc(formatTime(msg.createdAt)) + '</div>' +
            '</div></article>';
        }

        if (msg.whisper && !whisperContent(msg)) {
          /* the message no longer says who it was for, so the words are asked
             for and the answer decides: the recipient finds it under their own
             id, the writer finds it under their own message */
          var fromMe = mine;
          if (fromMe) return divider + whisperLoading(msg, mine);
          return divider + '<article class="msg whisper' + (mine ? ' mine' : '') + '" data-id="' + esc(msg.id) + '">' +
            avatarTag(msg.author) +
            '<div class="msg-body">' +
            '<div class="msg-head"><span class="name">' + esc(authorLabel(msg.author)) + '</span>' +
            '<time>' + esc(formatTime(msg.createdAt)) + '</time></div>' +
            '<div class="bubble whisper-bubble"><div class="burn-note">Whisper</div></div>' +
            '</div></article>';
        }

        var reactions = reactsOf(msg);
        var reactionHtml = Object.keys(reactions).map(function (emoji) {
          var people = reactions[emoji] || [];
          if (!people.length) return '';
          var names = reactorNames(people);
          var isMine = state.me && names.some(function (n) { return same(n, state.me.name); });
          return '<button type="button" class="reaction' + (isMine ? ' mine' : '') + '" data-react="' + esc(emoji) + '" data-id="' + esc(msg.id) + '" title="' + esc(names.join(', ')) + '">' +
            '<span>' + emojiHtml(emoji) + '</span><span>' + people.length + '</span></button>';
        }).join('');

        var replyHtml = '';
        if (msg.replyTo && !msg.replyTo.missing) {
          var missing = !msg.replyTo.text && !msg.replyTo.author;
          replyHtml = '<div class="reply-quote' + (missing ? ' missing' : '') + '">' +
            (missing ? '<span>original message was deleted</span>'
              : '<strong>' + esc(msg.replyTo.author || T('مش معروف', 'unknown')) + ':</strong><span>' + emojiHtml(snippet(msg.replyTo.text, 110)) + '</span>') +
            '</div>';
        }

        var whisperLine = '';
        if (msg.whisper) {
          var mineW = !!(state.me && same(msg.author, state.me.name));
          /* only the two people in a whisper ever read a name here: the person
             it was written for, and the person who wrote it. Everybody else
             sees that a whisper went by, and nothing more. */
          /* the message carries no name at all: the person it was for is
             whoever the secret under it is named after, and only the two of
             them ever see more than the word "Whisper" */
          /* the words came back for me: either I wrote it (and the message is
             under my name) or I am the one it was written for. An empty answer
             is not an answer - a refused read is cached as missing, and a
             missing secret must never tell somebody the whisper was theirs. */
          var forName = whisperForMe(msg) && !mineW;
          whisperLine = '<div class="whisper-line">' +
            (mineW ? 'Whisper'
                   : (forName ? 'Whisper for you from <strong>' + esc(msg.author) + '</strong>' : 'Whisper')) +
            '</div>';
        }

        var readers = seenNames(msg);
        var seenHtml = '';
        if (mine) {
          seenHtml = '<div class="seen-line' + (readers.length ? ' has' : '') + '" dir="ltr">' +
            (readers.length ? '✓✓ ' + readers.length : '✓') + '</div>';
        }

        /* the five seconds somebody is looking at a burning message are the
           only five it can be seen: forwarding or quoting it would copy its
           words into the room for good, so those buttons are not offered
           while it is open. The sender's own copy and the owner's view are
           never 'open' - they keep theirs - so they keep every button. */
        var actions = burn === 'open' ? '' : '<div class="msg-actions">' +
          '<button type="button" data-act="react" data-id="' + esc(msg.id) + '" title="' + (ar() ? 'تفاعل' : 'React') + '" aria-label="' + (ar() ? 'تفاعل' : 'React') + '">' + ICON.smile + '</button>' +
          '<button type="button" data-act="reply" data-id="' + esc(msg.id) + '" title="' + (ar() ? 'رد' : 'Reply') + '" aria-label="' + (ar() ? 'رد' : 'Reply') + '">' + ICON.reply + '</button>' +
          '<button type="button" data-act="forward" data-id="' + esc(msg.id) + '" title="' + (ar() ? 'تحويل' : 'Forward') + '" aria-label="' + (ar() ? 'تحويل' : 'Forward') + '">' + ICON.forward + '</button>' +
          /* the server only accepts a pin that carries the writer's own name,
             so the button appears on your own message, and on the pin itself
             so anybody can clear one */
          (state.me && (mine || state.me.admin)
            ? '<button type="button" data-act="pin" data-id="' + esc(msg.id) + '" title="' + ((state.pinnedItems || []).some(function (it) { return it.messageId === msg.id; }) ? (ar() ? 'شيل التثبيت' : 'Unpin message') : (ar() ? 'ثبّت الرسالة' : 'Pin message')) + '">' + ICON.pin + '</button>' : '') +
          /* a whisper has no words on this document: its text lives in the
             secret under it. An edit here would write the new words into the
             public row while the bubble keeps showing the private copy, so the
             edit never appears and the words leak to everybody. No edit. */
          (mine && !msg.whisper
            ? '<button type="button" data-act="edit" data-id="' + esc(msg.id) + '" title="' + (ar() ? 'عدّل الرسالة' : 'Edit message') + '" aria-label="' + (ar() ? 'عدّل الرسالة' : 'Edit message') + '">' + ICON.pencil + '</button>' : '') +
          '<button type="button" data-act="copy" data-id="' + esc(msg.id) + '" title="' + T('نسخ الرسالة', 'Copy the message') + '" aria-label="نسخ الرسالة">' +
            '<svg class="ic" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="9" y="9" width="11" height="11" rx="2"/><path d="M5 15V6a2 2 0 0 1 2-2h8"/></svg></button>' +
          ((state.me && (state.me.admin || same(msg.author, state.me.name)))
            ? '<button type="button" data-act="delete" data-id="' + esc(msg.id) + '" title="' + (ar() ? 'امسح الرسالة' : 'Delete message') + '" aria-label="' + (ar() ? 'امسح الرسالة' : 'Delete message') + '">' + ICON.trash + '</button>' : '') +
          '</div>';

        return divider + '<article class="msg' + (mine ? ' mine' : '') + (grouped ? ' grouped' : '') + mediaOnly(msg) + '" data-id="' + esc(msg.id) + '" data-author="' + esc(msg.author) + '" style="' + colourVars(msg.author) + '">' +
          avatarTag(msg.author) +
          '<div class="msg-body">' +
          '<div class="msg-head"><span class="name' + (owner ? ' owner' : '') + '">' + esc(authorLabel(msg.author)) + '</span>' +
          '<time>' + esc(formatTime(msg.createdAt)) + (msg.editedAt ? '<span class="edited">edited</span>' : '') + '</time></div>' +
          '<div class="bubble">' +
          burnLine +
          whisperLine +
          forwardedHtml(msg) +
          replyHtml +
          (whisperContent(msg) && whisperContent(msg).text
            ? '<div class="msg-text" dir="auto">' + highlightMentions(whisperContent(msg).text) + '</div>'
            : (parsePoll(msg.text) ? pollHtml(msg, 'main')
              : (msg.text ? '<div class="msg-text" dir="auto">' + highlightMentions(msg.text) + '</div>' : '')) +
          (msg.text ? ytCardHtml(msg) : '')) +
          (whisperContent(msg) && whisperContent(msg).media
            ? mediaHtml({ media: whisperContent(msg).media }, whisperContent(msg).media.url)
            : mediaHtml(msg, item.url)) +
          '</div>' +
          (reactionHtml && !parsePoll(msg.text) ? '<div class="reactions">' + reactionHtml + '</div>' : '') +
          seenHtml +
          '</div>' + actions +
          '</article>';
      }).join('');

      if (welcome) {
        html = '<article class="msg welcome-msg" data-id="welcome">' +
          avatarTag(OWNER) +
          '<div class="msg-body">' +
          '<div class="msg-head"><span class="name owner">' + esc(OWNER) + '</span><time>welcome</time></div>' +
          '<div class="bubble"><div class="msg-text">' + esc(welcome) + '</div></div>' +
          '</div></article>' + html;
      }
      listEl.innerHTML = html || (state.streamBroken || state.messagesGaveUp
        /* the read did not answer, or the stream was refused: the room is not
           empty, it is unread. One press asks again - and the sentence stays
           put while it runs, so nobody has to guess whether the press landed. */
        ? '<div class="empty-room">' + (ar()
            ? 'الروم مقدرتش تتقرا دلوقتي. ده مش معناه إنها فاضية — جرّب تاني.'
            : 'The room could not be read just now. That is not an empty room. Try again.') +
          '<div class="load-older"><button type="button" id="retryMessages"' +
            (state.messagesRetrying ? ' disabled' : '') + '>' +
            (state.messagesRetrying
              ? (ar() ? 'بنجرّب تاني…' : 'Trying again…')
              : (ar() ? 'جرّب تاني' : 'Try again')) +
          '</button></div></div>'
        : !state.messagesLoaded
          ? '<div class="empty-room loading">' + (ar()
              ? 'بنجيب الرسايل…'
              : 'Loading the messages…') + '</div>'
          : '<div class="empty-room">No messages yet. Say something.</div>');
      var retryMessages = listEl.querySelector('#retryMessages');
      if (retryMessages) retryMessages.addEventListener('click', function () { retryFirstPage(); });
      ownEmojiNow(listEl);
      fitCode(listEl);
      fillCardTitles(listEl);
      /* an invite carries the game's own address, so the message gets one
         button that opens that game instead of a code to copy by hand */
      Array.prototype.forEach.call(listEl.querySelectorAll('.msg'), function (el) {
        var textEl = el.querySelector('.msg-text');
        if (!textEl) return;
        var m = /[?&]game=([a-z0-9]{4,})/i.exec(textEl.textContent || '');
        if (!m) return;
        var btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'btn primary play-invite';
        btn.textContent = window.NokvethI18n.t('Play');
        btn.addEventListener('click', function () {
          if (window.NokvethGames) window.NokvethGames.openById(m[1]);
        });
        el.querySelector('.bubble').appendChild(btn);
      });
      /* an empty list has nothing older to load, and a read that failed has no
         list at all: the button belongs to a room that has been read */
      applyReadMore(listEl);
      $('#loadOlder').hidden = !state.hasMore || !state.messages.length;

      if (opts.keepScroll) {
        var delta = scroller.scrollHeight - beforeHeight;
        scroller.scrollTop = beforeTop + delta;
      }

      /* only the bubbles that were not on screen before animate in */
      if (!state.seenMsgIds) state.seenMsgIds = {};
      Array.prototype.forEach.call(listEl.querySelectorAll('.msg'), function (el) {
        var id = el.getAttribute('data-id');
        if (!id) return;
        if (!state.seenMsgIds[id]) {
          state.seenMsgIds[id] = true;
          el.classList.add('msg-in');
        }
      });

      markVisibleSeen(items);
      /* the room has something on screen, so the opening may close */
      if (window.NokvethSplash) window.NokvethSplash.ready();
    });
  }

  /* everyone who is not the author and not the owner records that they saw it */
  function markVisibleSeen(items) {
    if (!state.backend.markSeen || !state.me) return;
    var pending = items.filter(function (item) {
      var m = item.msg;
      if (!m || m.announcement || same(m.author, state.me.name) || isOwnerName(state.me.name)) return false;
      if (state.seenIds[m.id]) return false;
      var seen = m.seen || {};
      return !seen[state.me.uid];
    }).slice(-12);
    pending.forEach(function (item) {
      state.seenIds[item.msg.id] = true;
      state.backend.markSeen(item.msg.id);
    });
  }

  function openSeenPopover(article, msg) {
    closeSeenPopover();
    var readers = seenNames(msg);
    var pop = document.createElement('div');
    pop.className = 'seen-pop';
    pop.innerHTML = '<strong>Seen by</strong>' +
      (readers.length
        ? '<ul>' + readers.map(function (n) { return '<li>' + esc(n) + '</li>'; }).join('') + '</ul>'
        : '<p>Nobody has seen this yet.</p>');
    document.body.appendChild(pop);
    var rect = article.getBoundingClientRect();
    var top = rect.bottom + 6;
    if (top + 120 > window.innerHeight) top = Math.max(8, rect.top - 6 - pop.offsetHeight);
    var left = Math.min(rect.left, window.innerWidth - pop.offsetWidth - 12);
    pop.style.top = top + 'px';
    pop.style.left = Math.max(8, left) + 'px';
    /* a tap on the message that owns this panel is not an outside click: the
       message's own handler decides whether it stays or goes */
    var onOutside = function (ev) {
      if (article.contains(ev.target)) return;
      closeSeenPopover();
      document.removeEventListener('click', onOutside);
    };
    setTimeout(function () {
      document.addEventListener('click', onOutside);
    }, 0);
  }

  function closeSeenPopover() {
    $$('.seen-pop').forEach(function (el) { el.remove(); });
  }

  function resolveMediaUrl(msg) {
    if (!msg.media) return Promise.resolve(null);
    if (msg.media.url) return Promise.resolve(msg.media.url);
    if (state.mediaCache[msg.media.mediaId]) return Promise.resolve(state.mediaCache[msg.media.mediaId]);
    return state.backend.resolveMedia(msg.media).then(function (url) {
      if (url && msg.media.mediaId) state.mediaCache[msg.media.mediaId] = url;
      return url;
    }).catch(function () { return null; });
  }

  /* One page further back, and the answer to whether there is more above it.
     The button, the scroll and "View" all page through here, so the room is
     never stuck at a boundary it does not know it is standing on. */
  function olderPage() {
    if (!state.messages.length) return Promise.resolve({ added: 0, more: false });
    var before = state.messages[0].id;
    return state.backend.loadMessages({ limit: PAGE, beforeId: before }).then(function (page) {
      var list = page.messages || [];
      var fresh = list.filter(function (m) { return !state.knownIds[m.id]; });
      state.hasMore = !!page.hasMore;
      fresh.forEach(function (m) { state.knownIds[m.id] = true; });
      /* a page that brought nothing new needs no redraw, and a redraw is the
         one thing that can move a person who is standing where they chose to
         stand - which is how a probe used to undo the jump it was called from */
      if (!fresh.length) return { added: 0, more: state.hasMore };
      mergeMessages(list);
      return renderMessages({ keepScroll: true }).then(function () {
        return { added: fresh.length, more: state.hasMore };
      });
    });
  }

  function loadOlder(force) {
    if (state.olderBusy || !state.messages.length) return Promise.resolve(false);
    if (!state.hasMore) {
      /* the flag can be wrong - a page that came back short, a stream that
         painted before the first read - and a room stuck at a boundary nobody
         can see is a room nobody can reach the start of. A probe costs one
         query, only runs from the top of the room, and never twice in five
         seconds, so a room that really has nothing above it is not asked
         again and again. */
      if (!force) return Promise.resolve(false);
      if (Date.now() - (state.olderProbeAt || 0) < 5000) return Promise.resolve(false);
      state.olderProbeAt = Date.now();
    }
    state.olderBusy = true;
    $('#loadOlderBtn').textContent = T('بيحمّل…', 'Loading…');
    return olderPage().then(function (res) {
      state.olderBusy = false;
      $('#loadOlderBtn').textContent = 'Load earlier messages';
      $('#loadOlder').hidden = !state.hasMore;
      return res.added > 0;
    }, function () {
      state.olderBusy = false;
      $('#loadOlderBtn').textContent = 'Load earlier messages';
      return false;
    });
  }

  /* "View" has to reach the thing it names wherever it is - a message, a card,
     an announcement - so it looks first and then walks the history back one
     page at a time, and says it is not here only when the room has nothing
     older to give. It used to re-read the newest page and give up, which never
     reached anything older than what was already on screen. */
  function jumpTo(selector, missing) {
    var find = function () { return document.querySelector(selector); };
    var land = function (el) {
      /* the room keeps following the newest message while atBottom is set, and
         a jump that leaves it set is dragged back down by the next update the
         moment the person is anywhere but the end. Standing at a pin is not
         standing at the bottom, so the follow is turned off first. */
      state.atBottom = false;
      state.unread = 0;
      hideJump();
      /* the box is scrolled by hand, not by scrollIntoView: one assignment
         lands where it says, while a smooth scroll races every redraw that
         arrives while it is still moving */
      var box = $('#messages');
      if (box) {
        var where = el.getBoundingClientRect().top - box.getBoundingClientRect().top
          + box.scrollTop - (box.clientHeight - el.offsetHeight) / 2;
        box.scrollTop = Math.max(0, where);
      } else {
        el.scrollIntoView({ block: 'center' });
      }
      el.classList.add('flash');
      setTimeout(function () { el.classList.remove('flash'); }, 1800);
    };
    var here = find();
    if (here) { land(here); return Promise.resolve(true); }
    var steps = 0;
    var walk = function () {
      if (steps >= 12) return Promise.resolve(false);
      steps += 1;
      return olderPage().then(function (res) {
        if (find()) return true;
        if (!res.added || !res.more) return false;
        return walk();
      });
    };
    return walk().then(function (ok) {
      var el = find();
      if (el) { land(el); return true; }
      if (missing) missing();
      return false;
    });
  }

  function scrollToMessage(id) {
    return jumpTo('.msg[data-id="' + id + '"]', function () {
      toast(T('الرسالة دي أقدم في التاريخ.', 'That message is further back in the history.'));
    });
  }

  /* ---------------- reply + reactions ---------------- */

  function setReply(msg) {
    state.replyTo = { id: msg.id, author: msg.author, text: msg.text || (msg.media ? '[' + msg.media.kind + ']' : '') };
    $('#replyWho').textContent = msg.author;
    $('#replySnippet').innerHTML = emojiHtml(snippet(state.replyTo.text, 90) || 'attachment');
    $('#replyBar').hidden = false;
    $('#input').focus();
  }
  function clearReply() {
    state.replyTo = null;
    $('#replyBar').hidden = true;
  }

  /* who reacted with what, Telegram style. Tapping a row toggles your own
     reaction with that emoji; the panel itself writes nothing else. */
  function openReactionInfo(anchor, msg) {
    closeReactionInfo();
    var reactions = reactsOf(msg);
    var keys = Object.keys(reactions).filter(function (e) { return (reactions[e] || []).length; });
    if (!keys.length) return;
    var rect = anchor.getBoundingClientRect();
    var pop = document.createElement('div');
    pop.className = 'react-info';
    pop.innerHTML = '<strong>Reactions</strong>' + keys.map(function (emoji) {
      var names = reactorNames(reactions[emoji]);
      var mine = state.me && names.some(function (n) { return same(n, state.me.name); });
      return '<button type="button" class="react-row' + (mine ? ' mine' : '') + '" data-emoji="' + esc(emoji) + '" data-id="' + esc(msg.id) + '" title="' + esc(mine ? 'Tap to remove your reaction' : 'Tap to react with ' + emoji) + '">' +
        '<span class="react-emoji">' + emojiHtml(emoji) + '</span>' +
        '<span class="react-who">' + esc(names.join(', ')) + '</span>' +
        '<span class="react-count">' + names.length + '</span></button>';
    }).join('');
    document.body.appendChild(pop);
    var top = rect.top - pop.offsetHeight - 6;
    if (top < 8) top = rect.bottom + 6;
    var left = Math.min(rect.left, window.innerWidth - pop.offsetWidth - 12);
    pop.style.top = top + 'px';
    pop.style.left = Math.max(8, left) + 'px';
    pop.addEventListener('click', function (ev) {
      var row = ev.target.closest('.react-row');
      if (!row) return;
      closeReactionInfo();
      state.backend.setReaction(row.getAttribute('data-id'), row.getAttribute('data-emoji'))
        .catch(function (err) { toast(esc(friendlyError(err))); });
    });
    setTimeout(function () {
      document.addEventListener('click', closeReactionInfo, { once: true });
    }, 0);
  }

  function closeReactionInfo() {
    $$('.react-info').forEach(function (el) { el.remove(); });
  }

  /* choose where a message goes: the public room, or one of my own threads */
  function openForwardPicker(msg, source) {
    if (!msg) return;
    var options = [{ kind: 'room', label: 'Public room' }].concat((state.threads || []).map(function (t) {
      return { kind: 'dm', label: t.otherName || 'Private chat', convId: t.id, uid: t.otherUid };
    }));
    var root = $('#modalRoot');
    root.innerHTML =
      '<div class="modal-scrim" id="fwdScrim"><div class="modal">' +
      '<div class="modal-head"><h3>Forward to</h3><button class="icon-btn" id="fwdClose" aria-label="' + T('إغلاق', 'Close') + '">✕</button></div>' +
      '<div class="modal-body">' +
      '<p class="hint">' + (source === 'dm' ? 'From this private chat' : 'From the public room') + '. The message goes as it is, with its attachment, and says who wrote it.</p>' +
      '<div class="fwd-list">' + options.map(function (o, i) {
        return '<button type="button" class="fwd-target" data-i="' + i + '">' + esc(o.label) + '</button>';
      }).join('') + '</div>' +
      '</div>' +
      '<div class="modal-foot"><button type="button" class="btn ghost" id="fwdCancel">Cancel</button></div>' +
      '</div></div>';

    function close() { root.innerHTML = ''; }
    $('#fwdClose').addEventListener('click', close);
    $('#fwdCancel').addEventListener('click', close);
    $('#fwdScrim').addEventListener('click', function (ev) { if (ev.target.id === 'fwdScrim') close(); });
    root.querySelectorAll('.fwd-target').forEach(function (btn) {
      btn.addEventListener('click', function () {
        var target = options[Number(btn.getAttribute('data-i'))];
        btn.disabled = true;
        sendForward(msg, target).then(function () {
          close();
          toast(target.kind === 'room' ? T('اتحوّلت للروم.', 'Forwarded to the room.') : T('اتحوّلت في الخاص.', 'Forwarded privately.'));
        }).catch(function (err) {
          btn.disabled = false;
          var m = err && err.code === 'permission-denied'
            ? 'You cannot forward into that conversation.'
            : (friendlyError(err) || 'Could not forward that message.');
          toast(esc(m));
        });
      });
    });
  }

  function sendForward(msg, target) {
    var payload = {
      text: msg.text || '',
      media: msg.media || null,
      replyTo: null,
      /* additive field: the original author, never a re-upload of the file */
      forwardedFrom: { author: msg.forwardedFrom && msg.forwardedFrom.author ? msg.forwardedFrom.author : msg.author, at: Date.now() }
    };
    if (target.kind === 'room') return state.backend.sendMessage(payload);
    return state.backend.sendDirect(target.convId, target.uid, payload);
  }

  function openReactionPicker(anchor, msgId) {
    closeReactionPicker();
    var rect = anchor.getBoundingClientRect();
    var pop = document.createElement('div');
    pop.className = 'react-pop';
    pop.innerHTML = EMOJIS.map(function (e) {
      return '<button type="button" data-emoji="' + e + '">' + e + '</button>';
    }).join('');
    document.body.appendChild(pop);
    var top = rect.top - pop.offsetHeight - 6;
    if (top < 8) top = rect.bottom + 6;
    var left = Math.min(rect.left, window.innerWidth - pop.offsetWidth - 12);
    pop.style.top = top + 'px';
    pop.style.left = Math.max(8, left) + 'px';

    pop.addEventListener('click', function (ev) {
      var btn = ev.target.closest('[data-emoji]');
      if (!btn) return;
      var emoji = btn.getAttribute('data-emoji');
      closeReactionPicker();
      state.backend.setReaction(msgId, emoji).catch(function (err) { toast(esc(friendlyError(err))); });
    });
    setTimeout(function () {
      document.addEventListener('click', closeReactionPicker, { once: true });
    }, 0);
  }
  function closeReactionPicker() {
    $$('.react-pop').forEach(function (el) { el.remove(); });
  }

  /* ---------------- stickers ---------------- */

  function builtinStickers() {
    return (window.NOKVETH_STICKERS || []).map(function (s) {
      return {
        id: s.id,
        name: s.name,
        url: 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(s.svg),
        shared: true,
        owner: '',
        builtin: true
      };
    });
  }

  /* The stickers he made are emoji in every message he sends, and the map that
     draws them is rebuilt from this list. That map must survive a failed read:
     his Firestore reads can be refused for a whole day once the quota is gone,
     and a refused read used to empty the list, which blanked every custom emoji
     in the composer and in the next bubble. So a failure keeps what is already
     known, and the device keeps a copy so even a cold start draws them. */
  var STICKER_CACHE = 'nok_stickers_v1';

  function cachedStickers() {
    try {
      var raw = localStorage.getItem(STICKER_CACHE);
      if (!raw) return [];
      var list = JSON.parse(raw);
      return Array.isArray(list) ? list.filter(function (s) { return s && s.url && typeof s.code === 'number'; }) : [];
    } catch (e) { return []; }
  }

  function rememberStickers(list) {
    try {
      var keep = (list || []).filter(function (s) {
        return s && s.url && typeof s.code === 'number';
      }).map(function (s) {
        return { id: s.id, code: s.code, url: s.url, name: s.name, uid: s.uid, createdAt: s.createdAt };
      });
      localStorage.setItem(STICKER_CACHE, JSON.stringify(keep.slice(0, 400)));
    } catch (e) {}
  }

  /* his own stickers are his by account, not by the name they were saved under:
     a display name that changed used to drop every emoji made before it, with
     nothing anywhere to say why */
  function mineSticker(s) {
    if (!state.me) return false;
    if (s.uid && state.me.uid && s.uid === state.me.uid) return true;
    return same(s.owner, state.me.name);
  }

  function loadStickers() {
    /* what the device already knows draws first, so a slow or refused read is
       not a blank shelf */
    if (!state.stickers || !state.stickers.length) {
      var known = cachedStickers();
      if (known.length) {
        state.stickers = builtinStickers().concat(known);
        renderStickerPanel();
      }
    }
    /* one path, not two. The stream above already carries the shared library
       and his own stickers, and it carries them the moment it attaches - the
       getDocs that used to run here asked the identical question a second time
       and paid for every document again. It stays only as a fallback for a
       backend that has no stream at all. */
    if (state.backend.onStickers) return Promise.resolve();
    return state.backend.listStickers().then(function (list) {
      state.stickers = builtinStickers().concat((list || []).filter(function (s) {
        return s.shared || !s.owner || mineSticker(s) || (state.me && state.me.admin);
      }));
      rememberStickers(state.stickers);
      renderStickerPanel();
    }).catch(function () {
      /* keep the last good list. Only an empty shelf falls back to the built-ins,
         and even then the device copy is tried first. */
      if (!state.stickers || !state.stickers.length) {
        var kept = cachedStickers();
        state.stickers = builtinStickers().concat(kept);
      }
      renderStickerPanel();
    });
  }

  window.NOK_LOAD_STICKERS = loadStickers;

  function renderStickerPanel() {
    /* published for the picker: the sticker section is built outside this file
       now, and it needs the list the panel itself draws */
    window.NOK_STICKERS = state.stickers;
    var grid = $('#stickerGrid');
    if (!grid) return;
    if (window.NokvethEmoji) window.NokvethEmoji.fromStickers(state.stickers);
    /* the picker's own shelf of his emoji reads this list, and it has to be told
       when the list changes: the tab is usually built before the stickers land */
    if (window.NOKVETH_EMOJI_MINE) { try { window.NOKVETH_EMOJI_MINE(); } catch (e) {} }
    var html = state.stickers.map(function (s) {
      var canDelete = !s.builtin && state.me && (state.me.admin || same(s.owner, state.me.name));
      return '<button type="button" class="sticker-tile" data-sticker="' + esc(s.id) + '" title="' + esc(s.name) + '">' +
        (/^video\//i.test(s.type || '')
          ? '<video src="' + esc(s.url) + '" muted loop autoplay playsinline data-stk="' + esc(s.id) + '"></video>'
          : '<img src="' + esc(s.url) + '" alt="' + esc(s.name) + '" data-stk="' + esc(s.id) + '">') +
        (canDelete ? '<span class="sticker-del" data-del="' + esc(s.id) + '">✕</span>' : '') +
        '</button>';
    }).join('');
    grid.innerHTML = html + '<button type="button" class="sticker-tile add" id="stickerAdd" title="' + T('ارفع ستيكر', 'Upload a sticker') + '">＋</button>';
    /* a sticker whose file is gone leaves no torn cell behind: the picture
       reports itself and the tile goes, the same way the emoji sheet does it */
    grid.querySelectorAll('img[data-stk]').forEach(function (img) {
      function drop() {
        var tile = img.closest('.sticker-tile');
        if (tile) tile.remove();
      }
      img.addEventListener('error', drop);
      if (img.complete && img.naturalWidth === 0) drop();
    });
    /* the maker is the plans table's cutout row: a badge on the two ways in */
    markPlanLock(grid.querySelector('#stickerAdd'), 'cutout', 'free');
    markPlanLock(document.getElementById('stickerUpload'), 'cutout', 'free');
  }

  function toggleStickerPanel(force) {
    var panel = $('#stickerPanel');
    var open = force !== undefined ? force : panel.hidden;
    panel.hidden = !open;
    $('#stickerBtn').classList.toggle('active', open);
    if (open) {
      loadStickers();
      $('#attachMenu').hidden = true;
      $('#mentionMenu').hidden = true;
    }
  }

  function sendSticker(sticker) {
    if (!can('stickers')) return permRefused('Stickers');
    /* the type travels with the sticker: a video sticker has to arrive as a
       video, or the bubble draws an <img> over a file that is not one */
    var media = { url: sticker.url, name: sticker.name || 'sticker',
      type: sticker.type || 'image/png', size: 0, kind: 'sticker' };
    if (sticker.width && sticker.height) { media.width = sticker.width; media.height = sticker.height; }
    toggleStickerPanel(false);
    /* one function served both composers, and it always used the room's door: a
       sticker picked while a private chat was open went through sendMessage,
       which carries no conversation id, so it landed in whichever room was open -
       the public room, in front of everybody. A private chat is the view that is
       open, the same test handleFile uses, and then the sticker belongs to that
       conversation. The private-chat view already draws media.kind 'sticker'. */
    if (!state.room.open && state.dm.open && state.dm.convId) {
      return state.backend.sendDirect(state.dm.convId, state.dm.uid, { text: '', media: media })
        .catch(function (err) {
          toast(esc(friendlyError(err) || T('مش قادر أبعت الستيكر.', 'Could not send the sticker.')));
        });
    }
    var reply = state.replyTo ? {
      id: state.replyTo.id, author: state.replyTo.author, text: snippet(state.replyTo.text, 120)
    } : null;
    state.backend.sendMessage({
      text: '',
      media: media,
      replyTo: reply
    }).then(function () {
      clearReply();
    }).catch(function (err) {
      toast(esc(friendlyError(err) || T('مش قادر أبعت الستيكر.', 'Could not send the sticker.')));
    });
  }

  window.NOK_SEND_STICKER = sendSticker;

  /* the emoji picker's GIF tab asks the Worker for GIPHY data, and the Worker
     only answers a signed-in user: this is the one place the page hands out
     the account's token, and it hands out nothing else. */
  window.NOK_ID_TOKEN = function () { return state.backend.idToken(); };

  function processStickerImage(file) {
    return new Promise(function (resolve, reject) {
      var img = new Image();
      var objectUrl = URL.createObjectURL(file);
      img.onload = function () {
        var size = 256;
        var canvas = document.createElement('canvas');
        canvas.width = size;
        canvas.height = size;
        var ctx = canvas.getContext('2d');
        var scale = Math.max(size / img.width, size / img.height);
        var w = img.width * scale, h = img.height * scale;
        ctx.drawImage(img, (size - w) / 2, (size - h) / 2, w, h);
        URL.revokeObjectURL(objectUrl);
        canvas.toBlob(function (blob) {
          if (!blob) return reject(new Error('Could not read that image.'));
          var reader = new FileReader();
          reader.onload = function () { resolve({ dataUrl: reader.result, blob: blob }); };
          reader.onerror = function () { reject(new Error('Could not read that image.')); };
          reader.readAsDataURL(blob);
        }, 'image/png');
      };
      img.onerror = function () {
        URL.revokeObjectURL(objectUrl);
        reject(new Error('That file is not an image.'));
      };
      img.src = objectUrl;
    });
  }

  /* the sticker sheet: cut the photo out on the device, then name it.
     The plain 256 crop that shipped before stays behind this, so the button
     still works on a browser that cannot run the cutter. */
  function openStickerDialog(file) {
    var suggested = (file.name || 'my-sticker').replace(/\.[^.]+$/, '').slice(0, 40);
    var cut = window.NokvethCutout;
    if (!cut) return plainStickerDialog(file, suggested);
    if (!planAllows('cutout', 'free')) return lockToast(planNeed('cutout', 'free') || 'pro');
    cut.open(file, {
      mode: 'sticker',
      name: suggested,
      /* the cutter could not load: the plain crop, with no message about it */
      onFallback: function () { plainStickerDialog(file, suggested); },
      onDone: function (canvas, info) {
        canvas.toBlob(function (blob) {
          if (!blob) return toast(T('مش قادر أعمل الستيكر ده.', 'Could not make that sticker.'));
          state.backend.addSticker({
            name: info.name, shared: true, blob: blob
          }).then(function () {
            return loadStickers();
          }).then(function () {
            toggleStickerPanel(true);
            toast(T('الستيكر اتحفظ.', 'Sticker saved.'));
          }).catch(function (err) {
            toast(esc(friendlyError(err) || T('مش قادر أحفظ الستيكر.', 'Could not save the sticker.')));
          });
        }, 'image/png');
      }
    });
  }

  /* the emoji maker: same sheet as the sticker, a 128 square out of it, and
     the result becomes a shared sticker that carries a private-use code */
  function openEmojiDialog(file) {
    var cut = window.NokvethCutout;
    if (!cut) return toast(T('مش قادر أحمّل أداة القص.', 'Could not load the cutter.'));
    if (!planAllows('cutout', 'free')) return lockToast(planNeed('cutout', 'free') || 'pro');
    var suggested = (file.name || 'emoji').replace(/\.[^.]+$/, '').slice(0, 40) || 'emoji';
    cut.open(file, {
      mode: 'emoji',
      name: suggested,
      onFallback: function () { toast(T('مش قادر أحمّل أداة القص. جرّب تاني على نت أحسن.', 'Could not load the cutter. Try again on a better connection.')); },
      onDone: function (canvas) {
        var code = window.NokvethEmoji ? window.NokvethEmoji.nextCode() : 0;
        if (!code) return toast(T('رف الإيموجي اتملى.', 'The emoji shelf is full.'));
        canvas.toBlob(function (blob) {
          if (!blob) return toast(T('مش قادر أعمل الإيموجي ده.', 'Could not make that emoji.'));
          state.backend.addSticker({
            name: suggested, shared: true, blob: blob, code: code
          }).then(function () {
            return loadStickers();
          }).then(function () {
            var ch = window.NokvethEmoji ? window.NokvethEmoji.charOf(code) : '';
            if (ch) {
              var ta = document.activeElement && document.activeElement.id === 'dmInput'
                ? $('#dmInput') : $('#input');
              if (ta) {
                ta.value = ta.value + ch;
                try { ta.dispatchEvent(new Event('input', { bubbles: true })); } catch (e) {}
              }
            }
            toast(T('الإيموجي اتحفظ.', 'Emoji saved.'));
          }).catch(function (err) {
            toast(esc(friendlyError(err) || T('مش قادر أحفظ الإيموجي.', 'Could not save the emoji.')));
          });
        }, 'image/png');
      }
    });
  }

  function chooseEmojiFile() {
    var picker = $('#filePicker');
    picker.value = '';
    state.pickerMode = 'emoji';
    picker.accept = 'image/*';
    picker.click();
  }

  function plainStickerDialog(file, suggested) {
    processStickerImage(file).then(function (made) {
      $('#modalRoot').innerHTML =
        '<div class="modal-scrim" id="stickerScrim"><div class="modal">' +
        '<div class="modal-head"><h3>New sticker</h3><button class="icon-btn" id="stickerClose" aria-label="' + T('إغلاق', 'Close') + '">✕</button></div>' +
        '<div class="modal-body">' +
        '<div class="sticker-preview"><img src="' + made.dataUrl + '" alt="sticker preview"></div>' +
        '<div class="field"><label for="stickerName">Name</label><input id="stickerName" maxlength="40" value="' + esc(suggested) + '"></div>' +
        '</div>' +
        '<div class="modal-foot"><button type="button" class="btn ghost" id="stickerCancel">Cancel</button>' +
        '<button type="button" class="btn primary" id="stickerSave">Save sticker</button></div>' +
        '</div></div>';

      function close() { $('#modalRoot').innerHTML = ''; }
      $('#stickerClose').addEventListener('click', close);
      $('#stickerCancel').addEventListener('click', close);
      $('#stickerScrim').addEventListener('click', function (ev) { if (ev.target.id === 'stickerScrim') close(); });

      $('#stickerSave').addEventListener('click', function () {
        var name = $('#stickerName').value.trim() || 'sticker';
        $('#stickerSave').disabled = true;
        state.backend.addSticker({
          name: name,
          shared: true,
          dataUrl: made.dataUrl,
          blob: made.blob
        }).then(function () {
          close();
          return loadStickers();
        }).then(function () {
          toggleStickerPanel(true);
          toast(T('الستيكر اتحفظ.', 'Sticker saved.'));
        }).catch(function (err) {
          $('#stickerSave').disabled = false;
          toast(esc(friendlyError(err) || T('مش قادر أحفظ الستيكر.', 'Could not save the sticker.')));
        });
      });
    }).catch(function (err) {
      toast(esc(friendlyError(err) || T('مش قادر أستخدم الصورة دي.', 'Could not use that image.')));
    });
  }

  /* ---------------- composer ---------------- */

  /* 20,000 characters: a long message is sent whole, and the bubble clamps
     what it shows until the person asks for the rest */
  var MAX_LEN = 20000;
  /* Every box that can send a long message says how long it is, from the same
     limit: the public room, a room, and a private chat. Before this only the
     public room had a counter, so a private box stopped at the limit with
     nothing on screen saying why. */
  var COUNTER_BOXES = [['#input', '#charCount'], ['#roomInput', '#roomCharCount'], ['#dmInput', '#dmCharCount']];
  function paintCounter(inputSel, countSel) {
    var input = $(inputSel);
    var el = $(countSel);
    if (!input || !el) return;
    var len = input.value.length;
    if (len >= 3500) {
      el.hidden = false;
      /* one left-to-right number pair, and the limit from the limit itself */
      el.setAttribute('dir', 'ltr');
      el.textContent = len.toLocaleString('en-US') + ' / ' + MAX_LEN.toLocaleString('en-US');
      /* the warning belongs next to the limit, not at a number the limit left
         behind: it used to turn at 3,900 when the limit was 4,000 */
      el.classList.toggle('near', len >= MAX_LEN - 1000);
    } else {
      el.hidden = true;
    }
  }
  function updateCounter() {
    COUNTER_BOXES.forEach(function (pair) { paintCounter(pair[0], pair[1]); });
  }

  function autoGrow() {
    var el = $('#input');
    el.style.height = 'auto';
    el.style.height = Math.min(168, el.scrollHeight) + 'px';
  }

  /* the connection, said plainly: one strip, driven by the browser's own
     answer, so a person never has to guess why nothing is arriving */
  function paintOffline() {
    var bar = $('#offlineBar');
    if (!bar) return;
    var off = (typeof navigator !== 'undefined') && navigator.onLine === false;
    bar.hidden = !off;
    document.body.classList.toggle('is-offline', off);
  }

  function wireOffline() {
    paintOffline();
    window.addEventListener('online', function () { paintOffline(); resumeLive(); });
    window.addEventListener('offline', paintOffline);
    setInterval(paintOffline, 5000);
  }

  function sendMessage() {
    if (!can('chat')) return permRefused('Chat');
    if (navigator.onLine === false) {
      toast(T('مفيش نت. ابعتها تاني لما النت يرجع.', 'No connection. Send it again when the network is back.'));
      return;
    }
    var input = $('#input');
    var text = input.value.trim().slice(0, MAX_LEN);
    var media = state.pendingMedia;
    if (!text && !media) return;

    var reply = state.replyTo ? {
      id: state.replyTo.id,
      author: state.replyTo.author,
      text: snippet(state.replyTo.text, 120)
    } : null;

    $('#sendBtn').disabled = true;
    var whisper = state.whisperTo;
    var burn = !!state.burnRoom;
    /* a whisper and a burning message have their own look and their own
       rules, so only a plain message is drawn ahead of the server */
    var localMsg = null;
    if (!whisper && !burn && state.me) {
      localMsg = {
        id: 'local-' + Date.now().toString(36) + Math.random().toString(36).slice(2, 7),
        author: state.me.name, uid: state.me.uid,
        text: text, media: media, replyTo: reply, createdAt: Date.now(),
        reactions: {}, deleted: false, pending: true, failed: false, ack: false
      };
      state.pendingSends.push(localMsg);
      renderMessages({ keepScroll: false });
      scrollToBottom();
    }
    /* a refused send must not run the success step below, which is what empties
       the box: the words have to stay where the person can take the entry out */
    var refused = false;
    /* a send that failed for any other reason is not a refusal: the words go
       back in the box the same way, because the bubble below says "try again"
       and there is nothing there to press */
    var notSent = false;
    state.backend.sendMessage({
      text: text,
      media: media,
      mentions: mentionUids(text),
      replyTo: reply,
      whisper: whisper ? { uid: whisper.uid, name: whisper.name } : null,
      burn: burn
    }).catch(function (err) {
      $('#sendBtn').disabled = false;
      /* the words go back in the box: the message was refused, not lost, and
         the card says to take the entry out and send it again - which nobody
         can do if the text went with it */
      if (refusedText(err)) {
        refused = true;
        putBack(input, text);
        showRefusalNote('main');
        if (localMsg) pendingDrop(localMsg);
        return;
      }
      /* every failed send, with or without a bubble ahead of it: a whisper and
         a burning message never draw one, and their words were lost the same
         way */
      putBack(input, text);
      /* a send that failed leaves the words in the box and the keyboard where
         the person left it */
      focusComposer();
      notSent = true;
      if (localMsg) pendingDrop(localMsg);
      toast(esc(friendlyError(err) || T('مش قادر أبعت ده.', 'Could not send that. Try again.')));
    }).then(function () {
      if (refused || notSent) return;
      if (localMsg) pendingAck(localMsg);
      if (whisper) clearWhisper();
      if (burn) setBurnRoom(false);
      /* the visible composer mirrors the textarea only on input, so clearing the
         value alone left the words sitting under the sent message */
      input.value = '';
      try { input.dispatchEvent(new Event('input', { bubbles: true })); } catch (e) {}
      autoGrow();
      updateCounter();
      clearReply();
      /* the welcome is gone from this device from the first message on */
      if (!state.welcomed) {
        state.welcomed = true;
        try { localStorage.setItem('nokveth.welcomed.' + state.me.uid, '1'); } catch (e) {}
        renderMessages({ keepScroll: true });
      }
      clearPendingMedia();
      scrollToBottom();
      if (window.NokvethSound) window.NokvethSound.send();
      focusComposer();
    }).catch(function (err) {
      toast(esc(friendlyError(err) || T('مش قادر أبعت.', 'Could not send.')));
    }).then(function () {
      $('#sendBtn').disabled = false;
    });
  }

  /* the strip above the composer carries the three numbers that matter while
     a big file goes up: how far, how fast, how long is left. Cancelling stops
     the request itself, not just the drawing. */
  /* one strip per view - the public room, a user room and a private chat -
     and `where` says which one an upload or a failure belongs to. Without it
     a failure in a private chat was drawn above the room's composer, which is
     hidden at that moment, so it was nowhere. */
  function stripWhere(where) {
    return where === 'dm' ? 'dm' : where === 'room' ? 'room' : 'main';
  }
  function stripEl(where) {
    var w = stripWhere(where);
    return w === 'dm' ? $('#dmUploadStrip') : w === 'room' ? $('#roomUploadStrip') : $('#uploadStrip');
  }

  function showUploadStrip(name, progress, done, extra, where) {
    var w = stripWhere(where);
    var strip = stripEl(w);
    if (!strip) return;
    var pct = Math.max(0, Math.min(1, progress || 0));
    strip.hidden = false;
    var meta = '';
    if (!done && extra) {
      var bits = [];
      if (extra.speed) bits.push(extra.speed);
      if (extra.left) bits.push(extra.left);
      meta = bits.length ? '<span class="up-meta">' + esc(bits.join(' · ')) + '</span>' : '';
    }
    strip.innerHTML =
      '<div class="up-top"><span class="up-name">' + (done ? (ar() ? 'اترفع' : 'Attached') : (ar() ? 'بيرفع' : 'Uploading')) + ' <strong>' + esc(name) + '</strong></span>' +
        '<span class="up-pct">' + (done ? '' : Math.round(pct * 100) + '%') + '</span></div>' +
      (done ? '' : '<span class="bar"><i style="width:' + Math.round(pct * 100) + '%"></i></span>' + meta) +
      (done
        ? '<button type="button" class="icon-btn" id="clearAttach" aria-label="' + T('شيل', 'Remove') + '">✕</button>'
        : '<button type="button" class="up-cancel" id="cancelUpload" aria-label="إلغاء الرفع">' + window.NokvethI18n.t('Cancel') + '</button>');
    if (done) {
      var btn = $('#clearAttach');
      if (btn) btn.addEventListener('click', function () {
        /* V62-orphans - the file is uploaded and will never be sent: take it
           off Cloudinary as well, or it stays there for ever with nothing
           pointing at it */
        var pending = state.pendingMedia;
        if (pending && pending.publicId && state.backend && state.backend.destroyMedia) {
          Promise.resolve(state.backend.destroyMedia(pending.publicId)).catch(function () {});
        }
        clearPendingMedia(w);
      });
    } else {
      var cancel = $('#cancelUpload');
      if (cancel) cancel.addEventListener('click', function () {
        if (state.upload && state.upload.cancel) state.upload.cancel();
        state.upload = null;
        clearPendingMedia(w);
        toast(window.NokvethI18n.t(T('الرفع اتلغى.', 'Upload cancelled.')));
      });
    }
  }

  /* one place that talks to the uploader, so the strip, the cancel button and
     the chosen quality all agree */
  function uploadWithProgress(blob, where) {
    var M = window.NokvethMedia;
    if (!M || !M.uploader) {
      return state.backend.uploadMedia(blob, function (p) { showUploadStrip(blob.name || 'file', p, false, null, where); });
    }
    var handle = M.uploader(blob, {
      folder: 'nokveth',
      token: function () { return state.backend && state.backend.idToken ? state.backend.idToken() : null; },
      onProgress: function (p) {
        showUploadStrip(blob.name || 'file', p.pct, false, {
          speed: M.speedText(p.bytesPerSecond),
          left: p.secondsLeft ? (window.NokvethI18n.lang() === 'ar' ? 'باقي ' : '') + M.leftText(p.secondsLeft) : ''
        }, where);
      }
    });
    state.upload = handle;
    return handle.promise.then(function (r) { state.upload = null; return r; },
      function (e) { state.upload = null; throw e; });
  }
  /* ---- a clip shot straight into the room ------------------------------
     Filming outside and uploading works, but it is two apps and a wait. This
     is the camera, a record button and the same upload path underneath. */
  /* ---- the back button goes back inside the app --------------------------
   * A phone's back gesture and the browser's back arrow leave the page unless
   * the page has something in its own history. Every layer the app opens - a
   * modal, the lightbox, the games board, a room, a private chat, the sidebar -
   * puts one entry in the history while it is open, and the back press takes
   * the top one away. On the first screen there is nothing to take away, so the
   * press does what it always did and the page is left.
   *
   * The layers are read from the screen itself rather than from every place
   * that opens one: one list, one order, and no open path can forget to say it
   * happened. A layer closed by its own X gives its entry back, so the history
   * never grows past the layers that are really open. */
  var nkHist = { depth: 0, ignore: 0, settle: 0, list: [], snaps: [] };
  function nkDrawerOpen() {
    var sb = $('#sidebar');
    return !!(sb && sb.classList.contains('open'));
  }
  function nkLayers() {
    /* bottom to top, the order the screen stacks them: the drawer sits under
       the screens, the screens under the games board and the lightbox, and a
       modal sits above everything. The last one is the one a back press takes
       away, so the order is what makes the press feel right. */
    var list = [];
    if (nkDrawerOpen()) list.push('sidebar');
    if (state.room && state.room.open) list.push('room');
    if (state.dm && state.dm.open) list.push('dm');
    var gs = $('#gScrim');
    if (gs && !gs.hidden && getComputedStyle(gs).display !== 'none') list.push('games');
    var lb = $('#lightbox');
    if (lb && !lb.hidden) list.push('lightbox');
    var mr = $('#modalRoot');
    if (mr && !mr.hidden && mr.innerHTML) list.push('modal');
    return list;
  }
  /* the screen underneath a layer, as plain data: which of the three screens
     (the drawer, a room, a private chat) was showing when the entry was made */
  function nkSnapFrom(list) {
    function has(k) { return list.indexOf(k) >= 0; }
    var room = has('room') && state.room && state.room.open ? state.room.id : '';
    var dm = has('dm') && state.dm && state.dm.open ? state.dm.uid : '';
    var dmName = has('dm') && state.dm && state.dm.open ? state.dm.name : '';
    return { sb: has('sidebar'), room: room, dm: dm, dmName: dmName };
  }
  function nkRestoreSnap(s) {
    if (!s) return;
    if (s.sb && !nkDrawerOpen()) {
      var sb = $('#sidebar'), sc = $('#drawerScrim');
      if (sb) sb.classList.add('open');
      if (sc) sc.hidden = false;
    }
    if (s.room && (!state.room || !state.room.open) && roomById(s.room)) openRoom(s.room);
    if (s.dm && (!state.dm || !state.dm.open) && s.dmName) openDM(s.dm, s.dmName);
  }
  function nkCloseTop() {
    var list = nkLayers();
    var top = list[list.length - 1];
    if (!top) return false;
    try {
      if (top === 'modal') closeModal();
      else if (top === 'lightbox') closeLightbox();
      else if (top === 'games') { var gc = $('#gClose'); if (gc) gc.click(); else return false; }
      else if (top === 'room') closeRoomView();
      else if (top === 'dm') {
        /* the System screen lives inside the private-chat panel: a back press
           leaves the screen first, and the panel only on the press after it */
        if (!(SYS && SYS.screen >= 0 && sysCloseScreen())) closeDM();
      }
      else if (top === 'sidebar') {
        var sb = $('#sidebar'); if (sb) sb.classList.remove('open');
        var sc = $('#drawerScrim'); if (sc) sc.hidden = true;
      }
    } catch (e) { return false; }
    return true;
  }
  function nkPushEntry(snap) {
    try {
      history.pushState({ nokveth: nkHist.depth + 1 }, '');
      nkHist.depth++;
      nkHist.snaps.push(snap || null);
      return true;
    } catch (e) { return false; }
  }
  function nkSyncHistory() {
    /* a layer closes with an animation, so for a moment after a back press the
       screen still shows it: counting then would push the entry back on and the
       next press would leave the page */
    if (Date.now() < nkHist.settle) return;
    var now = nkLayers();
    var prev = nkHist.list || [];
    if (now.join('|') === prev.join('|')) return;
    var start = true, i;
    for (i = 0; i < prev.length && i < now.length; i++) {
      if (prev[i] !== now[i]) { start = false; break; }
    }
    if (start) {
      if (now.length > prev.length) {
        for (i = prev.length; i < now.length; i++) { if (!nkPushEntry(nkSnapFrom(prev))) break; }
      } else {
        for (i = now.length; i < prev.length; i++) {
          nkHist.depth--;
          nkHist.snaps.pop();
          nkHist.ignore++;
          try { history.back(); } catch (e) { nkHist.ignore--; nkHist.depth++; break; }
        }
      }
    } else {
      /* one screen made way for another - the drawer closes as a room opens -
         so the count never changed and no entry was made. That was the bug: the
         back press closed the room and left the person on the home screen, and
         the next press left the site. A swap gets its own entry now, and the
         entry remembers the screen it came from so back can put it back. */
      nkPushEntry(nkSnapFrom(prev));
    }
    nkHist.list = now;
  }
  window.addEventListener('popstate', function () {
    if (nkHist.ignore > 0) { nkHist.ignore--; nkHist.settle = Date.now() + 600; return; }
    if (nkHist.depth > 0) nkHist.depth--;
    var snap = nkHist.snaps.length ? nkHist.snaps.pop() : null;
    nkHist.settle = Date.now() + 800;
    nkCloseTop();
    try { nkRestoreSnap(snap); } catch (e) {}
    nkHist.list = nkLayers();
  });
  nkHist.list = nkLayers();
  setInterval(nkSyncHistory, 300);

  function openRecorder() {
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia || !window.MediaRecorder) {
      return toast(esc(ar() ? 'المتصفح ده مش بيسجّل فيديو.' : T('المتصفح ده مش بيسجل فيديو.', 'This browser cannot record video.')));
    }
    var root = $('#modalRoot');
    if (!root) return;
    var ar1 = ar();
    root.innerHTML =
      '<div class="modal-scrim" id="recvScrim"><div class="rec-modal">' +
        '<div class="rec-head"><span>' + (ar1 ? 'سجّل فيديو' : 'Record a video') + '</span>' +
          '<button type="button" class="icon-btn" id="recvClose" aria-label="' + T('إغلاق', 'Close') + '">✕</button></div>' +
        '<div class="rec-stage" id="recvStage">' +
          '<video id="recvPreview" autoplay muted playsinline></video>' +
          '<video id="recvPlayback" playsinline loop muted hidden></video>' +
          '<div class="rec-note" id="recvNote" hidden></div>' +
        '</div>' +
        '<div class="rec-actions">' +
          '<button type="button" class="rec-side" id="recvFlip" aria-label="' + T('اقلب الكاميرا', 'Flip camera') + '" title="' + T('اقلب الكاميرا', 'Flip camera') + '">⟲</button>' +
          '<button type="button" class="rec-start" id="recvStart" aria-label="' + T('ابدأ التسجيل', 'Start recording') + '">●</button>' +
          '<button type="button" class="rec-stop" id="recvStop" aria-label="' + T('وقّف', 'Stop') + '" disabled>■</button>' +
          '<button type="button" class="rec-send" id="recvSend" aria-label="' + T('إرسال', 'Send') + '" disabled>➤</button>' +
          '<button type="button" class="rec-side" id="recvRetake" aria-label="' + T('من جديد', 'Record again') + '" title="' + T('من جديد', 'Record again') + '" hidden>↺</button>' +
          '<span class="rec-time" id="recvTime">0:00</span>' +
        '</div>' +
        '<div class="rec-hint" id="recvHint" hidden></div>' +
      '</div></div>';
    root.hidden = false;
    var stream = null, rec = null, chunks = [], startedAt = 0, tick = 0;
    var facing = 'user', recording = false, clip = null, busy = false;

    function note(text, kind) {
      var el = $('#recvNote');
      if (!el) return;
      el.textContent = text;
      el.hidden = false;
      el.className = 'rec-note' + (kind ? ' ' + kind : '');
    }
    function clearNote() { var el = $('#recvNote'); if (el) { el.hidden = true; el.textContent = ''; } }
    function hint(text) {
      var el = $('#recvHint');
      if (!el) return;
      el.textContent = text;
      el.hidden = !text;
      el.style.cursor = text ? 'pointer' : '';
      el.onclick = text ? function () { retry(); } : null;
    }
    function timer() {
      if (!startedAt) return;
      var secs = Math.floor((Date.now() - startedAt) / 1000);
      var el = $('#recvTime');
      if (el) el.textContent = Math.floor(secs / 60) + ':' + String(secs % 60).padStart(2, '0');
      if (secs >= 180) stopRecording();
    }
    function startTick() { if (tick) clearInterval(tick); tick = setInterval(timer, 400); }
    function stopTick() { if (tick) { clearInterval(tick); tick = 0; } }

    function openCamera() {
      return navigator.mediaDevices.getUserMedia({ video: { facingMode: facing }, audio: true })
        .then(function (s) {
          stream = s;
          var preview = $('#recvPreview');
          if (preview) preview.srcObject = s;
          clearNote();
          hint('');
          return s;
        })
        .catch(function () {
          /* the camera is the one failure a person can fix, so it says what to
             do and offers the press that tries again */
          note(ar1
            ? 'الكاميرا مش بتفتح. اسمح للمتصفح بالكاميرا والمايك، وبعدين دوس هنا عشان تجرب تاني.'
            : 'The camera did not open. Allow the camera and the microphone in the browser, then press here to try again.', 'bad');
          hint(ar1 ? 'جرّب تاني' : 'Try again');
          return null;
        });
    }
    function retry() {
      hint('');
      if (stream) { stream.getTracks().forEach(function (t) { try { t.stop(); } catch (e) {} }); stream = null; }
      openCamera();
    }

    function close() {
      stopTick();
      try { if (rec && rec.state !== 'inactive') rec.stop(); } catch (e) {}
      if (stream) stream.getTracks().forEach(function (t) { try { t.stop(); } catch (e) {} });
      var pb = $('#recvPlayback');
      if (pb && pb.src) { try { URL.revokeObjectURL(pb.src); } catch (e) {} }
      root.innerHTML = '';
      root.hidden = true;
    }

    function mimeFor() {
      return ['video/webm;codecs=vp9,opus', 'video/webm;codecs=vp8,opus', 'video/webm', 'video/mp4']
        .filter(function (m) { return window.MediaRecorder.isTypeSupported && window.MediaRecorder.isTypeSupported(m); })[0] || '';
    }

    /* one recorder at a time: flipping the camera in the middle of a clip closes
       this one and opens the next on the other camera, and the pieces are joined
       into one clip when the person stops */
    function beginRecorder() {
      if (!stream) return false;
      var mime = mimeFor();
      try { rec = mime ? new MediaRecorder(stream, { mimeType: mime }) : new MediaRecorder(stream); }
      catch (e) { return false; }
      rec.ondataavailable = function (ev) { if (ev.data && ev.data.size) chunks.push(ev.data); };
      rec.start();
      recording = true;
      return true;
    }

    function stopRecording() {
      if (!recording) return;
      recording = false;
      stopTick();
      try { if (rec && rec.state !== 'inactive') rec.stop(); } catch (e) {}
      setTimeout(review, 300);
    }

    function review() {
      var type = (chunks[0] && chunks[0].type) || 'video/webm';
      var blob = new Blob(chunks, { type: type });
      var start = $('#recvStart'), stop = $('#recvStop'), send = $('#recvSend'), again = $('#recvRetake');
      if (stop) stop.disabled = true;
      if (!blob.size) {
        note(ar1
          ? 'المقطع طلع فاضي، يعني الكاميرا ما سجّلتش حاجة. دوس «من جديد» وجرّب تاني.'
          : 'That clip came out empty: the camera recorded nothing. Press Record again and try once more.', 'bad');
        if (again) again.hidden = false;
        if (start) start.disabled = true;
        return;
      }
      clip = new File([blob], 'clip-' + Date.now() + (/mp4/.test(type) ? '.mp4' : '.webm'), { type: type });
      var pb = $('#recvPlayback'), pv = $('#recvPreview');
      if (pb && pv) {
        pb.src = URL.createObjectURL(blob);
        pb.hidden = false;
        pv.hidden = true;
        try { pb.play(); } catch (e) {}
      }
      if (send) send.disabled = false;
      if (again) again.hidden = false;
      if (start) start.disabled = true;
      if (stream) { stream.getTracks().forEach(function (t) { try { t.stop(); } catch (e) {} }); stream = null; }
    }

    function reset() {
      chunks = []; clip = null; startedAt = 0;
      var pb = $('#recvPlayback'), pv = $('#recvPreview');
      if (pb) { if (pb.src) { try { URL.revokeObjectURL(pb.src); } catch (e) {} } pb.hidden = true; pb.removeAttribute('src'); }
      if (pv) pv.hidden = false;
      var send = $('#recvSend'); if (send) send.disabled = true;
      var again = $('#recvRetake'); if (again) again.hidden = true;
      var start = $('#recvStart'); if (start) start.disabled = false;
      var stop = $('#recvStop'); if (stop) stop.disabled = true;
      var tm = $('#recvTime'); if (tm) tm.textContent = '0:00';
      clearNote(); hint('');
      openCamera();
    }

    openCamera();

    $('#recvClose').addEventListener('click', close);

    $('#recvStart').addEventListener('click', function () {
      if (busy) return;
      if (!stream) {
        note(ar1 ? 'الكاميرا لسه ما فتحتش. دوس «جرّب تاني» فوق.' : 'The camera is not open yet. Press Try again above.', 'bad');
        return;
      }
      chunks = []; startedAt = Date.now();
      if (!beginRecorder()) {
        note(ar1 ? 'مش قادر أبدأ التسجيل على المتصفح ده.' : 'Could not start recording in this browser.', 'bad');
        return;
      }
      var start = $('#recvStart'); if (start) start.disabled = true;
      var stop = $('#recvStop'); if (stop) stop.disabled = false;
      startTick();
      timer();
    });

    $('#recvStop').addEventListener('click', function () { stopRecording(); });

    /* the flip works while the clip is running: the camera changes and the
       recording carries on into the same clip */
    $('#recvFlip').addEventListener('click', function () {
      if (busy) return;
      busy = true;
      var wasRecording = recording;
      facing = facing === 'user' ? 'environment' : 'user';
      if (wasRecording) { recording = false; try { if (rec && rec.state !== 'inactive') rec.stop(); } catch (e) {} }
      if (stream) { stream.getTracks().forEach(function (t) { try { t.stop(); } catch (e) {} }); stream = null; }
      setTimeout(function () {
        openCamera().then(function (s) {
          if (wasRecording && s) { if (!beginRecorder()) { stopRecording(); } }
          busy = false;
        });
      }, 240);
    });

    $('#recvRetake').addEventListener('click', function () { if (!busy) reset(); });

    $('#recvSend').addEventListener('click', function () {
      if (!clip) return;
      var file = clip;
      var send = $('#recvSend');
      if (send) send.disabled = true;
      note(ar1 ? 'بيتبعت…' : 'Sending…');
      var done = null;
      try { done = handleFile(file); } catch (e) { done = Promise.reject(e); }
      if (done && done.then) {
        /* handleFile uploads and hangs the clip on the composer; the message
           goes out when the clip is up, so one press sends the note */
        done.then(function () {
          /* the clip is on the composer now, and the composer's own send is the
             one door that knows about whispers, replies and the room view */
          try { sendMessage(); return; } catch (e) {}
          var btn = document.querySelector('#composer .send-btn') || document.querySelector('.send-btn');
          if (btn) { try { btn.click(); } catch (e) {} }
        }).catch(function (err) {
          /* the strip keeps the clip and offers one more try; say it here too */
          note((ar1 ? 'الرفع فشل: ' : 'The upload failed: ') +
            (friendlyError(err) || (ar1 ? 'جرّب تاني.' : 'try again.')), 'bad');
          var s2 = $('#recvSend'); if (s2) s2.disabled = false;
        });
      }
      close();
    });
  }

  function clearPendingMedia(where) {
    var w = stripWhere(where);
    if (w === 'main') { state.pendingMedia = null; paintSendMode(); }
    var strip = stripEl(w);
    if (strip) { strip.hidden = true; strip.innerHTML = ''; }
    /* a note that failed is not the pending attachment: it stays until it is
       sent or thrown away */
    if (failedSend && failedSend.where === w) paintFailedSend();
  }

  function handleFile(file) {
    if (!file) return;
    var M = window.NokvethMedia;
    var verdict = M ? M.check(file) : { ok: true, kind: 'file' };
    if (!verdict.ok) {
      clearPendingMedia();
      return toast(esc(verdict.reason));
    }
    var kind = verdict.kind;

    /* a private chat is the view that is open: its files go through its own
       door, which keeps them when the upload fails */
    if (!state.room.open && state.dm.open && state.dm.convId) return sendDmFile(file);

    var where = state.room.open ? 'room' : 'main';

    function upload(blob) {
      showUploadStrip(blob.name || file.name, 0.02, false, null, where);
      return uploadWithProgress(blob, where)
        .then(function (media) {
          /* the file follows the view that is open: a user room keeps its own */
          if (state.room.open) {
            state.room.pending = media;
            toast(ar() ? 'اتعلق برسالة الروم.' : T('اتربط برسالة الروم.', 'Attached to the room message.'));
          } else {
            state.pendingMedia = media;
            paintSendMode();
            showUploadStrip(media.name + ' · ' + formatBytes(media.size), 1, true, null, where);
          }
          $('#input').focus();
        })
        .catch(function (err) {
          /* the file stays too: a clip shot with the camera cannot be shot
             again, so it waits in the strip with one button to try once more */
          holdFailedSend({
            file: blob,
            label: (blob.name || file.name) + ' · ' + formatBytes(blob.size || 0),
            seconds: 0,
            where: where,
            retry: function () { return upload(blob); }
          }, err);
        });
    }

    if (kind === 'image' && M) {
      showUploadStrip(ar() ? 'بيصغّر الصورة…' : 'Compressing the photo…', 0.04, false, null, where);
      return M.compressImage(file).then(function (small) { return upload(small); })
        .catch(function () { return upload(file); });
    }

    if (kind === 'video' && M) {
      showUploadStrip(ar() ? 'بيشوف الفيديو…' : 'Checking the video…', 0.04, false, null, where);
      return M.probeVideo(file).then(function (info) {
        if (info.duration && info.duration > M.LIMITS.videoSeconds) {
          clearPendingMedia(where);
          return toast(esc(ar()
            ? 'الفيديو ده ' + M.videoSecondsText(info.duration) + '، والحد ' + M.videoSecondsText(M.LIMITS.videoSeconds) + '.'
            : 'That video is ' + M.videoSecondsText(info.duration) +
              '. The limit is ' + M.videoSecondsText(M.LIMITS.videoSeconds) + '.'));
        }
        /* a big clip is re-recorded at 720p first: below the threshold it goes up
           untouched. There is no switch any more - a video over the threshold is
           always shrunk, which is what the switch already did for anyone who
           never turned it off. */
        var wantsShrink = M.compressVideo && M.canCompressVideo &&
          (file.size / (1024 * 1024)) > M.LIMITS.compressVideoOverMB;
        if (!wantsShrink) return upload(file);
        showUploadStrip(ar() ? 'بيضغط الفيديو…' : 'Compressing the video…', 0.02, false, null, where);
        return M.compressVideo(file, {
          onProgress: function (p) {
            showUploadStrip(ar() ? 'بيضغط الفيديو…' : 'Compressing the video…', p, false, { left: Math.round((1 - p) * 100) + '%' }, where);
          }
        }).then(function (out) {
          return upload(out.file);
        }).catch(function () {
          /* if the browser cannot do it, the original still goes up */
          return upload(file);
        });
      });
    }

    return upload(file);
  }

  /* ---------------- a gif from the picker ---------------- */

  /* The picker calls this with two arguments: the gif's address, and the
     composer it was opened for - a textarea, or null when it had no target.
     The address is on Giphy, and a message may only point at our own storage,
     so the picture is fetched, checked and uploaded, and then it is the same
     pending media an attached picture becomes. The send path does the rest,
     and the message shows the picture instead of the address. */
  function gifUrl(first) {
    if (typeof first === 'string') return first.trim();
    if (first && typeof first === 'object') {
      /* tolerated extra: an object instead of a bare address */
      return String(first.url || first.src || first.gif || first.full || first.gifUrl || first.preview || '').trim();
    }
    return '';
  }

  function gifName(first) {
    if (first && typeof first === 'object') {
      var label = first.name || first.title || first.alt;
      if (label) return String(label).slice(0, 60);
    }
    return 'GIF';
  }

  /* the field the gif belongs to: the one the picker was opened for, the one
     being typed in, or the room's when a room is open */
  function gifComposer(ta) {
    var isField = function (el) {
      return !!el && el.nodeType === 1 && /^(textarea|input)$/i.test(el.tagName);
    };
    if (isField(ta)) return ta;
    if (isField(document.activeElement)) return document.activeElement;
    var roomInput = document.getElementById('roomInput');
    if (state.room.open && roomInput) return roomInput;
    return document.getElementById('input');
  }

  function gifInRoom(ta) {
    return !!(ta && ta.closest && ta.closest('#roomComposer'));
  }

  function holdGif(media, ta) {
    if (gifInRoom(ta)) {
      state.room.pending = media;
      toast(T('اتربط برسالة الروم.', 'Attached to the room message.'));
    } else {
      state.pendingMedia = media;
      paintSendMode();
      showUploadStrip((media.name || 'GIF') + ' · GIF', 1, true);
    }
    if (ta && ta.focus) ta.focus();
  }

  function insertGif(first, second) {
    /* the GIF tab is a row on the plans table, like the maker: when he moves
       it out of Free this is the refusal, and the picker's tab says why */
    if (!planAllows('gif', 'free')) {
      lockToast(planNeed('gif', 'free') || 'pro');
      return false;
    }
    var url = gifUrl(first);
    var name = gifName(first);
    var ta = gifComposer(second);
    if (!url) return false;

    /* already on our own storage: the message may point at it as it is */
    if (/^https:\/\/res\.cloudinary\.com\//i.test(url)) {
      holdGif({ url: url, name: name, kind: 'image', size: 0 }, ta);
      return true;
    }
    if (!/^https:\/\//i.test(url) && !/^data:image\//i.test(url)) return false;

    var M = window.NokvethMedia;
    if (!M || !M.uploader) return false;   /* without the uploader a link can never become a picture */

    showUploadStrip('Fetching the GIF…', 0.04, false);
    fetch(url, { mode: 'cors', credentials: 'omit' })
      .then(function (res) {
        if (!res.ok) throw new Error('gif_http_' + res.status);
        return res.blob();
      })
      .then(function (blob) {
        if (!blob || !blob.size) throw new Error('gif_empty');
        if (blob.size > M.LIMITS.imageMB * 1024 * 1024) throw new Error('gif_too_big');
        /* no compression here on purpose: re-encoding a GIF turns an animation
           into one still frame */
        var file = new File([blob], 'gif-' + Date.now() + '.gif', { type: blob.type || 'image/gif' });
        var verdict = M.check ? M.check(file) : { ok: true };
        if (verdict && verdict.ok === false) throw new Error('gif_refused');
        return uploadWithProgress(file);
      })
      .then(function (media) {
        if (!media || !media.url) throw new Error('gif_upload_empty');
        holdGif({ url: media.url, name: name, kind: 'image', size: media.size || 0 }, ta);
      })
      .catch(function (err) {
        clearPendingMedia();
        toast(esc(ar() ? 'مش قادر أجيب الـGIF ده. جرّب واحد تاني.'
          : 'Could not fetch that GIF. Try another one.'));
        if (window.console && console.warn) console.warn('gif insert failed:', err && err.message);
      });
    return true;
  }

  window.__nokGifReady(insertGif);

  /* ---------------- voice notes ---------------- */

  var recorder = null, recChunks = [], recTimer = null, recStart = 0, recStream = null, recStopTimer = null;
  /* a recording that is locked keeps going with the finger off the screen */
  var recLocked = false;

  /* while this is true the composer is off the screen and the red button is the
     send: the bar is the row */
  function recRunning() {
    return !!(recorder && recorder.state !== 'inactive');
  }

  /* the composer leaves the row for as long as a recording runs, in whichever
     of the three it is: the stylesheet hides everything in it but the bar and
     the send button */
  function recComposer(on, form) {
    var f = form || $('#composer');
    if (!f || !f.classList) return;
    /* the row must not change height when the bar replaces the pill. The button
       is centred in the row, so a row that loses 4px lifts the button 2px and a
       row that gains one drops it - which is exactly the 3px jump he saw. The
       height is measured once, while the pill is still there, and pinned for as
       long as the recording runs. No number is written down here on purpose:
       the pill's height depends on the text size and the screen. */
    if (on) {
      if (!f.__nkRecH) {
        var h = f.getBoundingClientRect().height;
        if (h) { f.__nkRecH = h; f.style.minHeight = h + 'px'; }
      }
    } else if (f.__nkRecH) {
      f.__nkRecH = 0;
      f.style.minHeight = '';
    }
    f.classList.toggle('rec-on', !!on);
  }
  var recAudio = null, recAnalyser = null, recRaf = null, recCap = null;
  var recSpeech = null, recTranscript = '';
  var REC_MAX = 300;      /* five minutes */
  var REC_WARN = 285;     /* the last fifteen seconds say so */
  /* which composer asked for the recording: the public room, or a user room */
  var recTarget = 'main';

  function micSupported() {
    return !!(navigator.mediaDevices && navigator.mediaDevices.getUserMedia && window.MediaRecorder);
  }

  /* every failure says what actually happened, so a blocked microphone never
     looks like a broken app */
  function micErrorText(err) {
    var name = (err && err.name) || '';
    if (name === 'NotAllowedError' || name === 'PermissionDeniedError' || name === 'SecurityError') {
      return 'The microphone is blocked for this site. Open the padlock in the address bar, set Microphone to Allow, then tap the mic again.';
    }
    if (name === 'NotFoundError' || name === 'DevicesNotFoundError') {
      return 'No microphone was found on this device.';
    }
    if (name === 'NotReadableError' || name === 'TrackStartError') {
      return 'The microphone is being used by another app. Close it and try again.';
    }
    if (name === 'OverconstrainedError') {
      return 'This device cannot give the page a usable microphone.';
    }
    return 'Could not start recording' + (name ? ' (' + name + ')' : '') + '.';
  }

  function startRecording() {
    if (!window.isSecureContext) {
      return toast(T('الفويس نوت محتاج صفحة آمنة. افتح الموقع على عنوان https://.', 'Voice notes need a secure page. Open the site on its https:// address.'));
    }
    if (!micSupported()) {
      return toast(T('المتصفح ده مش بيسجل صوت. استخدم كروم على أندرويد، أو سفاري 14.3 أو أحدث على الآيفون.', 'This browser cannot record audio. Use Chrome on Android, or Safari 14.3 or newer on iPhone.'));
    }
    navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } }).then(function (stream) {
      recStream = stream;
      recChunks = [];
      var mime = '';
      ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4', 'audio/ogg;codecs=opus'].forEach(function (m) {
        if (!mime && window.MediaRecorder.isTypeSupported && MediaRecorder.isTypeSupported(m)) mime = m;
      });
      try {
        recorder = mime ? new MediaRecorder(stream, { mimeType: mime }) : new MediaRecorder(stream);
      } catch (e) {
        try {
          recorder = new MediaRecorder(stream);
        } catch (e2) {
          stream.getTracks().forEach(function (t) { t.stop(); });
          recStream = null;
          return toast(T('المتصفح ده مش بيسجل صوت.', 'This browser cannot record audio.'));
        }
      }
      recorder.ondataavailable = function (ev) { if (ev.data && ev.data.size) recChunks.push(ev.data); };
      recorder.onerror = function (ev) {
        toast(esc('Recording stopped: ' + ((ev && ev.error && ev.error.name) || 'microphone error')));
        stopRecording(false);
      };
      recorder.onstop = finishRecording;
      recorder.start(250);
      recStart = Date.now();
      startMeter(stream);
      startTranscript();
      clearTimeout(recCap);
      recCap = setTimeout(function () {
        toast(window.NokvethI18n.lang() === 'ar' ? 'التسجيل وصل 5 دقايق، بيتبعت دلوقتي.' : T('خمس دقايق هو الحد، هبعتها دلوقتي.', 'Five minutes is the limit, sending now.'));
        stopRecording(true);
      }, REC_MAX * 1000);
      $('#recording').hidden = false;
      $('#voiceBtn').classList.add('live');
      /* the bar is the row now: the composer is hidden by the stylesheet and
         this button is the send for the note being recorded */
      recComposer(true);
      paintSendMode();
    /* a new recording is the person deciding to say it again: the old failed
       note goes, and the strip belongs to the new one */
    if (failedSend) { failedSend = null; stopFailedAudio(); }
    var stripNow = $('#uploadStrip');
    if (stripNow && !state.pendingMedia) { stripNow.hidden = true; stripNow.innerHTML = ''; }
      wireRecordDrag();
      recTimer = setInterval(function () {
        $('#recTime').textContent = formatDur((Date.now() - recStart) / 1000);
      }, 250);
    }).catch(function (err) {
      toast(esc(micErrorText(err)));
    });
  }

  /* drag the bar away and the note is thrown away, the way a voice message
     works in every messenger people already use */
  function wireRecordDrag() {
    var bar = $('#recording');
    var hint = $('#recHint');
    if (!bar) return;
    var startX = 0, dragging = false;
    bar.onpointerdown = function (ev) {
      if (ev.target.closest('button')) return;
      dragging = true;
      startX = ev.clientX;
      try { bar.setPointerCapture(ev.pointerId); } catch (e) {}
    };
    bar.onpointermove = function (ev) {
      if (!dragging) return;
      var dx = Math.abs(ev.clientX - startX);
      bar.classList.toggle('dragging', dx > 40);
      if (hint) hint.hidden = dx <= 40;
      bar.setAttribute('data-away', dx > 90 ? 'yes' : 'no');
    };
    bar.onpointerup = function (ev) {
      if (!dragging) return;
      dragging = false;
      var away = Math.abs(ev.clientX - startX) > 90;
      bar.classList.remove('dragging');
      if (hint) hint.hidden = true;
      if (away) stopRecording(false);
      /* a locked note keeps its words on the bar when the drag ends without
         throwing it away */
      else if (recLocked && hint) hint.hidden = false;
    };
    bar.onpointercancel = function () {
      dragging = false;
      bar.classList.remove('dragging');
      if (hint) hint.hidden = true;
    };
  }

  function stopRecording(send) {
    if (!recorder || recorder.state === 'inactive') return;
    recorder._send = send;
    try { recorder.stop(); } catch (e) { /* already stopping */ }
  }

  function stopMeter() {
    if (recRaf) cancelAnimationFrame(recRaf);
    recRaf = null;
    if (recAudio) { try { recAudio.close(); } catch (e) {} recAudio = null; }
    recAnalyser = null;
  }

  function stopTranscript() {
    if (recSpeech) { try { recSpeech.stop(); } catch (e) {} recSpeech = null; }
  }

  /* a real waveform: the analyser reads the microphone and the canvas draws
     what it hears, so the bar moves with the voice and not on a timer */
  function startMeter(stream) {
    var canvas = $('#recWave');
    if (!canvas) return;
    var Ctx = window.AudioContext || window.webkitAudioContext;
    if (!Ctx) return;
    try {
      recAudio = new Ctx();
      var source = recAudio.createMediaStreamSource(stream);
      recAnalyser = recAudio.createAnalyser();
      recAnalyser.fftSize = 128;
      recAnalyser.smoothingTimeConstant = 0.75;
      source.connect(recAnalyser);
    } catch (e) { recAnalyser = null; return; }
    /* the waveform comes from the shape of the sound itself (time domain),
       which is what a voice looks like; the frequency bins of speech sit low
       and read as a flat line */
    var data = new Uint8Array(recAnalyser.fftSize);
    var ctx2 = canvas.getContext('2d');
    var bars = 36;
    var levels = new Array(bars).fill(0);
    var peak = 0.02;   /* auto-gain: a quiet microphone still fills the bar */
    function draw() {
      recRaf = requestAnimationFrame(draw);
      if (!recAnalyser) return;
      recAnalyser.getByteTimeDomainData(data);
      var w = canvas.width, h = canvas.height;
      ctx2.clearRect(0, 0, w, h);
      var step = w / bars;
      var per = Math.floor(data.length / bars);
      var colour = getComputedStyle(document.documentElement).getPropertyValue('--accent').trim() || '#ff2b3d';
      for (var i = 0; i < bars; i++) {
        var sum = 0;
        for (var k = 0; k < per; k++) {
          var sample = (data[i * per + k] - 128) / 128;
          sum += sample * sample;
        }
        var rms = Math.sqrt(sum / per);
        peak = Math.max(peak * 0.995, rms, 0.02);
        var v = Math.min(1, Math.pow(rms / peak, 0.7));
        levels[i] = levels[i] * 0.55 + v * 0.45;
        var bh = Math.max(2, levels[i] * h);
        ctx2.fillStyle = colour;
        ctx2.globalAlpha = 0.35 + levels[i] * 0.65;
        ctx2.fillRect(i * step + 1, (h - bh) / 2, Math.max(1.5, step - 2), bh);
      }
    }
    draw();
  }

  /* the browser's own recogniser writes down what is said while the note is
     being recorded. If the browser has none, the feature is simply not there */
  function speechSupported() {
    return !!(window.SpeechRecognition || window.webkitSpeechRecognition);
  }

  function startTranscript() {
    var Rec = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!Rec) return;
    try {
      recSpeech = new Rec();
      recSpeech.lang = 'ar-EG';
      recSpeech.continuous = true;
      recSpeech.interimResults = true;
      recSpeech.onresult = function (ev) {
        var finalText = '';
        for (var i = 0; i < ev.results.length; i++) {
          if (ev.results[i].isFinal) finalText += ev.results[i][0].transcript + ' ';
        }
        if (finalText) recTranscript = finalText.trim();
      };
      recSpeech.onerror = function () {};
      recSpeech.start();
    } catch (e) { recSpeech = null; }
  }

  function finishRecording() {
    var finished = recorder;
    var shouldSend = !!(finished && finished._send);
    var seconds = (Date.now() - recStart) / 1000;
    /* where it was recorded, read now: the field is reset below, and the send
       itself happens a moment later */
    var target = recTarget;
    var targetRoom = state.room.id;
    var targetDm = { convId: state.dm.convId, uid: state.dm.uid };
    if (recStream) recStream.getTracks().forEach(function (t) { t.stop(); });
    recStream = null;
    clearInterval(recTimer);
    clearTimeout(recCap);
    stopMeter();
    stopTranscript();
    $('#recording').hidden = true;
    var roomBar = $('#roomRecBar');
    if (roomBar) roomBar.hidden = true;
    var dmBar = $('#dmRecBar');
    if (dmBar) dmBar.hidden = true;
    recTarget = 'main';
    $('#voiceBtn').classList.remove('live');
    $('#recTime').textContent = '0:00';
    /* the lock ends with the recording: the bar goes and the button goes back
       to meaning "record" */
    recLocked = false;
    recComposer(false);
    recComposer(false, $('#dmComposer'));
    recComposer(false, $('#roomComposer'));
    var lockBar = $('#recording');
    if (lockBar) { lockBar.classList.remove('rec-locked'); lockBar.setAttribute('data-away', 'no'); }
    var lockHint = $('#recHint');
    if (lockHint) {
      lockHint.hidden = true;
      lockHint.setAttribute('data-i18n', 'rec.dragCancel');
      lockHint.textContent = T('اسحب برة تلغي', 'Drag away to cancel');
    }
    recorder = null;
    paintSendMode();

    /* some browsers hand over the last chunk a moment after stop() */
    clearTimeout(recStopTimer);
    recStopTimer = setTimeout(function () {
      var chunks = recChunks;
      recChunks = [];
      var type = (finished && finished.mimeType) || (chunks[0] && chunks[0].type) || 'audio/webm';
      if (!shouldSend) return;
      var blob = new Blob(chunks, { type: type });
      if (!blob.size) return toast(T('التسجيل طلع فاضي. اتأكد إن المايك مسموح وبعدين جرّب تاني.', 'The recording came out empty. Check that the microphone is allowed, then try again.'));
      var ext = type.indexOf('mp4') >= 0 ? 'm4a' : type.indexOf('ogg') >= 0 ? 'ogg' : 'webm';
      var file = new File([blob], 'voice-note.' + ext, { type: type });
      sendVoiceNote({
        file: file,
        seconds: seconds,
        transcript: recTranscript,
        target: target,
        roomId: targetRoom,
        dm: targetDm
      });
      recTranscript = '';
    }, 250);
  }

  /* ---------------- a note that has to go, or the recording is kept -------
     Sending a voice note is two steps: the upload, then the message. Either
     can fail - no network, a refused file, a room that says no - and the old
     code answered with a toast and threw the recording away, so the thing he
     had just said was gone. A note that fails now stays in the strip above
     the composer, plays back from the phone, and goes again with one button.
     The same holder keeps a clip from the camera, which cannot be re-shot
     either. */
  var failedSend = null;
  var failedAudio = null;

  function stopFailedAudio() {
    if (failedAudio) { try { failedAudio.pause(); } catch (e) {} }
    failedAudio = null;
  }

  function sendVoiceNote(job) {
    stopFailedAudio();
    if (failedSend && failedSend.job === job) failedSend = null;
    job.where = job.target === 'dm' ? 'dm' : job.target === 'room' ? 'room' : 'main';
    showUploadStrip(ar() ? 'فويس نوت' : 'voice note', job.media ? 0.98 : 0.3, false, null, job.where);
    var up = job.media ? Promise.resolve(job.media) : uploadWithProgress(job.file, job.where);
    return up.then(function (media) {
      media.kind = 'audio';
      media.duration = Math.round(job.seconds || 0);
      if (job.transcript) media.transcript = job.transcript;
      job.media = media;
      if (job.target === 'room') {
        if (!state.room.open || state.room.id !== job.roomId) {
          var closed = new Error('room-closed');
          closed.code = 'room-closed';
          throw closed;
        }
        if (!roomPerm(state.room.data, 'voiceNotes')) {
          var no = new Error('voice notes are not allowed here');
          no.code = 'permission-denied';
          throw no;
        }
        return state.backend.sendRoomMessage(job.roomId, { text: '', media: media, replyTo: null });
      }
      if (job.target === 'dm' && job.dm && job.dm.convId) {
        return state.backend.sendDirect(job.dm.convId, job.dm.uid, { text: '', media: media, replyTo: null });
      }
      return state.backend.sendMessage({ text: '', media: media, replyTo: null });
    }).then(function () {
      if (failedSend && failedSend.job === job) failedSend = null;
      clearPendingMedia(job.where);
    }).catch(function (err) {
      holdFailedSend(job, err);
    });
  }

  /* why it did not go, in one short line: the reason is on the screen, the
     recording is still there, and the button says what it will do */
  function failedWhy(err) {
    var both = String((err && (err.code || err.name)) || '') + ' ' + String((err && err.message) || '');
    /* an upload that already wrote its reason in the page's own language
       keeps it: "the server has no key" is worth more than "it failed" */
    var said = String((err && err.message) || '');
    if (/[\u0600-\u06FF]/.test(said)) return said;
    if (navigator.onLine === false) return ar() ? 'مفيش نت — دوس إعادة لما يرجع' : 'No connection - try again when it is back';
    if (/room-closed/i.test(both)) return ar() ? 'الروم اتقفل قبل الإرسال' : 'The room closed before it was sent';
    if (/permission-denied|not allowed|blocked/i.test(both)) return ar() ? 'مش مسموح تبعت هنا' : 'You cannot send here';
    if (/cancelled|abort/i.test(both)) return ar() ? 'الرفع اتلغى' : 'The upload was cancelled';
    return ar() ? 'الرفع فشل' : 'The upload failed';
  }

  function holdFailedSend(job, err) {
    stopFailedAudio();
    failedSend = { job: job, why: failedWhy(err), where: stripWhere(job.where) };
    paintFailedSend();
  }

  function paintFailedSend() {
    var w = failedSend ? failedSend.where : 'main';
    var strip = stripEl(w);
    if (!strip) return;
    if (!failedSend || (w === 'main' && state.pendingMedia)) {
      strip.hidden = true;
      strip.innerHTML = '';
      return;
    }
    var job = failedSend.job;
    var audio = String(job.file && job.file.type || '').indexOf('audio/') === 0;
    var name = audio
      ? (ar() ? 'فويس نوت' : 'Voice note') + (job.seconds ? ' · ' + formatDur(Math.round(job.seconds)) : '')
      : (job.label || (ar() ? 'مرفق' : 'Attachment'));
    strip.hidden = false;
    strip.innerHTML =
      '<div class="up-top"><span class="up-name"><strong>' + esc(name) + '</strong></span>' +
        '<span class="up-pct up-fail">' + (ar() ? 'ماتبعتش' : 'not sent') + '</span></div>' +
      '<span class="up-meta">' + esc(failedSend.why) + '</span>' +
      '<div class="up-note-row">' +
        (audio ? '<button type="button" class="up-note-btn" id="noteHear" aria-label="' + (ar() ? 'اسمع التسجيل' : 'Play the recording') + '">▶</button>' : '') +
        '<button type="button" class="up-note-btn go" id="noteRetry">' + (ar() ? 'إعادة الإرسال' : 'Send again') + '</button>' +
        '<button type="button" class="up-note-btn" id="noteDrop" aria-label="' + (ar() ? 'امسح التسجيل' : 'Discard') + '">✕</button>' +
      '</div>';
    var hear = $('#noteHear');
    if (hear) hear.addEventListener('click', function () {
      if (failedAudio) { stopFailedAudio(); hear.textContent = '▶'; return; }
      try {
        failedAudio = new Audio(URL.createObjectURL(job.file));
        hear.textContent = '❚❚';
        failedAudio.onended = function () { hear.textContent = '▶'; failedAudio = null; };
        failedAudio.play().catch(function () { hear.textContent = '▶'; stopFailedAudio(); });
      } catch (e) { stopFailedAudio(); }
    });
    var retry = $('#noteRetry');
    if (retry) retry.addEventListener('click', function () {
      var again = failedSend && failedSend.job;
      if (!again) return;
      stopFailedAudio();
      if (again.retry) return again.retry(again);
      return sendVoiceNote(again);
    });
    var drop = $('#noteDrop');
    if (drop) drop.addEventListener('click', function () {
      stopFailedAudio();
      failedSend = null;
      clearPendingMedia(w);
    });
  }

  /* ---------------- direct messages ---------------- */

  function blockedUid(uid) {
    return state.blocks.uids.indexOf(uid) !== -1;
  }

  function loadBlocks() {
    if (!state.backend.getBlocks) return;
    state.backend.getBlocks().then(function (b) {
      state.blocks = { uids: (b && b.uids) || [], names: (b && b.names) || [] };
      renderMessages({ keepScroll: true });
      paintBlockButton();
    });
  }

  function unreadFor(uid) {
    var t = (state.threads || []).filter(function (x) { return x.otherUid === uid; })[0];
    return t ? (t.unread || 0) : 0;
  }

  function unreadBadge(uid) {
    var n = unreadFor(uid);
    if (!n) return '';
    return '<span class="unread-badge">' + (n > 99 ? '99+' : n) + '</span>';
  }

  /* A thread whose last line was cleared when the other person deleted their
     account used to read "no messages yet" while every message was still in
     it and still readable. The row says what is actually true instead: the
     text when there is one, otherwise when something last happened. It only
     says the thread is empty when nothing has ever happened in it. */
  function threadLine(t) {
    if (!t) return '';
    if (t.lastText) return t.lastText;
    if (t.lastAt) return T('آخر نشاط · ', 'Last activity · ') + formatTime(t.lastAt);
    return T('مفيش رسائل لسه', 'No messages yet');
  }

  function renderThreads(list) {
    state.threads = list || [];
    paintBadge();
    /* the list stays: a closed account still reads what reaches it */
    var dmBox = $('#dmThreads');
    if (dmBox && state.me && !canDm() && !(list || []).length) {
      dmBox.innerHTML = '<li class="empty-row">' + T('الخاص مقفول على حسابك.', 'Private chats are off for your account') + '</li>';
    }
    /* the other side's read mark moves the ticks in an open thread */
    if (state.dm && state.dm.open && state.dm.convId) {
      var open = state.threads.filter(function (x) { return x.id === state.dm.convId; })[0];
      var at = open ? (open.otherReadAt || 0) : 0;
      if (at !== state.dm.readAt) { state.dm.readAt = at; renderDM(); }
    }
    var box = $('#dmThreads');
    if (!box) return;
    $('#dmCount').textContent = state.threads.length;
    /* an empty section is not a section: the heading and a bare 0 drew a
       line of nothing above the action list. It stays when the account is
       refused private chats, because then the empty row is the explanation. */
    var dmSection = $('#dmSection');
    /* the owner always has one chat in this list - the System chat - so the
       section is never empty for him */
    var ownerHere = !!(state.me && (state.me.admin || isOwnerIdentity()));
    if (dmSection) dmSection.hidden = !state.threads.length && !(state.me && !canDm()) && !ownerHere;
    box.innerHTML = state.threads.map(function (t) {
      return '<li class="dm-thread" data-dm-uid="' + esc(t.otherUid) + '" data-dm-name="' + esc(t.otherName) + '" data-conv="' + esc(t.id) + '">' +
        avatarTag(t.otherName) +
        '<span><strong>' + esc(t.otherName || T('حساب مش معروف', 'Unknown')) + '</strong>' +
        '<span class="dm-last">' + esc(threadLine(t)) + '</span></span>' +
        (t.unread ? '<span class="unread-badge">' + (t.unread > 99 ? '99+' : t.unread) + '</span>' : '') +
        (canDeleteThread(t)
          ? '<button type="button" class="dm-del" data-dm-del="' + esc(t.id) + '" title="' + T('امسح المحادثة', 'Delete the conversation') + '" aria-label="' + T('امسح المحادثة', 'Delete the conversation') + '">' +
            '<svg class="ic" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 7h16"/><path d="M9 7V5.5A1.5 1.5 0 0 1 10.5 4h3A1.5 1.5 0 0 1 15 5.5V7"/><path d="M6.5 7l.8 12a1.6 1.6 0 0 0 1.6 1.5h6.2a1.6 1.6 0 0 0 1.6-1.5l.8-12"/><path d="M10 11v6M14 11v6"/></svg>' +
            '</button>'
          : '') + '</li>';
    }).join('') || (state.threadsFailed
      ? '<li class="empty-row">' + (ar()
          ? 'الشاتات الخاصة مقدرتش تتقرا دلوقتي. ده مش معناه إن مفيش شاتات — جرّب تحديث.'
          : 'Your private chats could not be read just now. That does not mean you have none. Reload and try again.') + '</li>'
      : '<li class="empty-row">No private chats yet</li>');
  }

  /* the rules let the owner take any thread away, and a member only when
     nobody else is left in it */
  function canDeleteThread(t) {
    if (!state.me || !t) return false;
    if (state.me.admin || isOwnerIdentity()) return true;
    var members = t.members || (t.otherUid ? [state.me.uid, t.otherUid] : [state.me.uid]);
    return members.length <= 1;
  }

  /* messages first, the thread second: the message rules look the thread up
     with get(), so a thread removed first leaves its messages stranded and
     impossible to read or remove */
  function deleteConversation(convId) {
    var be = state.backend;
    /* a backend that grew its own method wins; otherwise the SDK handle the
       backend already holds does the two deletes */
    if (be && typeof be.deleteConversation === 'function') return be.deleteConversation(convId);
    var fs = be && be._fs;
    var db = (be && be.db) || null;
    if (!fs || !convId) return Promise.reject(new Error('Could not delete it.'));
    var messages = fs.collection(db, 'conversations', convId, 'messages');
    return fs.getDocs(messages).then(function (snap) {
      var jobs = [];
      snap.forEach(function (d) {
        /* a message only its author (or the owner) may remove: one that is not
           mine is left alone instead of failing the whole delete */
        jobs.push(fs.deleteDoc(fs.doc(db, 'conversations', convId, 'messages', d.id)).catch(function () {}));
      });
      return Promise.all(jobs);
    }).then(function () {
      return fs.deleteDoc(fs.doc(db, 'conversations', convId));
    });
  }

  function paintBlockButton() {
    var btn = $('#dmBlock');
    if (!btn || !state.dm.uid) return;
    var on = blockedUid(state.dm.uid);
    btn.innerHTML = on ? ICON.unblock : ICON.block;
    btn.title = on ? 'Unblock this person' : 'Block this person';
    btn.setAttribute('aria-label', btn.title);
  }

  function dmMsgHtml(m) {
    var mine = state.me && same(m.author, state.me.name);
    var burn = burnState(m);
    if (burn === 'sealed' || burn === 'burned') {
      return '<article class="msg burn' + (mine ? ' mine' : '') + (burn === 'burned' ? ' burned' : '') + '" data-id="' + esc(m.id) + '" data-burn="' + burn + '">' +
        avatarTag(m.author) +
        '<div class="msg-body">' +
        '<div class="msg-head"><span class="name">' + esc(authorLabel(m.author)) + '</span><time>' + esc(formatTime(m.createdAt)) + '</time></div>' +
        '<div class="bubble burn-bubble"><div class="burn-note">' +
        (burn === 'burned' ? 'This message burned' : 'Burning message · tap once to open') +
        '</div></div></div></article>';
    }
    /* the sender's copy and the owner's view: never sealed, never burned */
    var burnLine = burn === 'kept'
      ? '<div class="burn-line">Burning message</div>' : '';
    if (m.deleted) return '';
    /* my own message shows whether the other person has opened the thread:
       one tick sent, two ticks read. Nothing is shown in the owner's view,
       because the other person's reading is not his business. */
    var seenHtml = '';
    if (mine && !state.dm.readOnly) {
      var read = !!(state.dm.readAt && m.createdAt && m.createdAt <= state.dm.readAt);
      seenHtml = '<div class="seen-line' + (read ? ' has' : '') + '" title="' +
        (read ? 'Read' : 'Sent') + '">' + (read ? '✓✓' : '✓') + '</div>';
    }
    return '<article class="msg' + (mine ? ' mine' : '') + mediaOnly(m) + '" data-id="' + esc(m.id) + '" style="' + colourVars(m.author) + '">' +
      avatarTag(m.author) +
      '<div class="msg-body">' +
      '<div class="msg-head"><span class="name">' + esc(authorLabel(m.author)) + '</span><time>' + esc(formatTime(m.createdAt)) + (m.editedAt ? '<span class="edited">edited</span>' : '') + '</time></div>' +
      '<div class="bubble">' +
      burnLine +
      forwardedHtml(m) +
      (parsePoll(m.text) ? pollHtml(m, 'room')
        : (m.text ? '<div class="msg-text" dir="auto">' + highlightMentions(m.text) + '</div>' : '')) +
      (m.text ? ytCardHtml(m) : '') +
      mediaHtml(m, m.media && m.media.url) +
      '</div>' + seenHtml +
      (mine && !state.dm.readOnly
        ? '<div class="msg-actions">' +
            '<button type="button" data-act="edit" data-id="' + esc(m.id) + '" title="Edit message">' + ICON.pencil + '</button>' +
            '<button type="button" data-act="delete" data-id="' + esc(m.id) + '" title="Delete message">' + ICON.trash + '</button>' +
          '</div>'
        : '') +
      '</div></article>';
  }


  /* The owner's card in his own chat: his words from settings/greeting, once,
     the first time a member opens the thread. Not a message - nothing is
     written, so it is never unread for him and no phone rings. It stops
     showing for good once the member has written here, and the device
     remembers that it was seen. While it shows it is the empty state too. */
  function loadOwnerChatText() {
    if (state.ownerChat !== undefined) return;
    var be = state.backend;
    if (!be || !be.getOwnerChat) { state.ownerChat = ''; return; }
    state.ownerChat = null;                      /* loading */
    be.getOwnerChat().then(function (text) {
      state.ownerChat = String(text || '');
      if (state.dm && state.dm.open) renderDM();
    }, function () { state.ownerChat = ''; });
  }

  function ownerIntroHtml() {
    if (!state.me || !state.dm || state.dm.readOnly) return '';
    var ownerUid = (state.backend && state.backend.ownerUid) || '';
    if (!ownerUid || state.dm.uid !== ownerUid) return '';
    /* never for the owner himself, whatever the account flags say */
    if (state.me.uid === ownerUid || state.me.admin) return '';
    /* wait for the thread to arrive: an empty list before the first snapshot
       would look like a member who has never written */
    if (!state.dm.loaded) return '';
    if (state.ownerChat === undefined || state.ownerChat === null) {
      loadOwnerChatText();
      return '';
    }
    /* no words, no card: the text is the owner's and it is not invented here */
    if (!state.ownerChat) return '';
    var wrote = (state.dm.messages || []).some(function (m) {
      return !m.deleted && same(m.author, state.me.name);
    });
    if (wrote) return '';
    var key = 'nokveth.ownerIntro.' + (state.dm.uid || '');
    try { if (localStorage.getItem(key)) return ''; } catch (e) {}
    try { localStorage.setItem(key, String(Date.now())); } catch (e) {}
    var line = String(state.ownerChat);
    if (state.me.name) line = line.split('[الاسم]').join(state.me.name);
    return '<article class="owner-intro" data-id="owner-intro">' +
      '<span class="owner-intro-mark" aria-hidden="true">\u25c6</span>' +
      '<div class="owner-intro-body">' +
      '<div class="msg-text" dir="auto">' + highlightMentions(line) + '</div>' +
      '<div class="owner-intro-who">Nokveth Chat</div>' +
      '</div></article>';
  }

  function renderDM() {
    /* the summary thread is not a conversation: it has its own renderer and
       nothing in it can be answered */
    if (state.dm && state.dm.summary) { paintOlderButtons(); return renderSummaryView(); }
    var box = $('#dmList');
    if (!box) return;
    var scroller = $('#dmMessages');
    /* the same rule as the room: follow the newest message at the end, hold
       the reading position when the person has scrolled up */
    var follow = state.dmAtBottom !== false && nearBottom(scroller);
    var keep = scroller ? scroller.scrollTop : 0;
    var rows = mergedFeed((state.dm.older || []).concat(state.dm.messages), dueAsMessages(state.sched.dmDue)).map(dmMsgHtml).join('');
    if (blockedUid(state.dm.uid)) {
      rows += '<div class="dm-empty dm-blocked-note">You blocked this person. Their private messages cannot reach you; what they say in the room still shows, and so does yours.</div>';
    }
    var dmIntro = ownerIntroHtml();
    box.innerHTML = dmIntro + (rows || (state.dm.readFailed
      ? '<div class="dm-empty">' + (ar()
          ? 'الشات الخاص مقدرش يتقرا دلوقتي. ده مش معناه إنه فاضي — اقفل الشات وافتحه تاني.'
          : 'This private chat could not be read just now. That is not an empty chat. Close it and open it again.') + '</div>'
      : (dmIntro ? '' : '<div class="dm-empty">' + T('مفيش رسايل خاصة لسه. ابدأ الكلام.', 'No private messages yet. Say hello.') + '</div>')));
    ownEmojiNow(box);
    fitCode(box);
    applyReadMore(box);
    if (scroller) {
      if (follow) { pinToBottom(scroller); hideDmJump(); }
      else scroller.scrollTop = keep;
    }
    /* the box follows the thread: the message that used the turn shuts it in
       the same frame the bubble lands */
    paintDmComposer();
    paintOlderButtons();
  }

  /* ---------------- the owner chat's gate ----------------
     The chat with the owner is one message per turn until he opens it from its
     own header; the rules hold that (ownerGate/<uid>). This side reads the same
     document: it says why the box is shut, it never leaves a box armed that
     cannot send, and it repaints the moment he presses the switch, so an
     unlock lands without a reload. */
  function ownerUidNow() {
    return (state.backend && state.backend.ownerUid) || (cfg.room && cfg.room.ownerUid) || '';
  }
  function isOwnerAccount() {
    return !!(state.me && (state.me.admin || isOwnerIdentity()));
  }
  /* the person on the other side of the open thread. openDM is called with a
     uid from the sidebar and with only a conversation id from the dashboard,
     and a conversation id is the two uids sorted, so both answer here. */
  function dmOtherUid() {
    if (!state.dm || !state.dm.open) return '';
    if (state.dm.uid) return state.dm.uid;
    var me = state.me && state.me.uid;
    var parts = String(state.dm.convId || '').split('_');
    for (var i = 0; i < parts.length; i++) if (parts[i] && parts[i] !== me) return parts[i];
    return '';
  }
  /* is the thread on screen the owner's door? For a member that is his thread
     with the owner; for the owner it is every thread of his, because each one
     of them is a member asking him something. */
  function inOwnerChat() {
    var o = ownerUidNow();
    if (!o || !state.dm || !state.dm.open) return false;
    if (dmOtherUid() === o) return true;
    return isOwnerAccount();
  }
  /* the member's side: has his one message for this turn gone in? The id of a
     gated message is the turn, so the thread itself answers, and there is no
     counter anywhere to drift out of step with it. */
  function gateLocked() {
    return !!(state.dm && state.dm.gate && state.dm.gate.locked !== false);
  }
  function gateUsed() {
    if (!state.dm || !state.dm.gate) return false;
    var id = 'g' + (Number(state.dm.gate.turn) || 0);
    var list = state.dm.messages || [];
    for (var i = 0; i < list.length; i++) if (list[i] && list[i].id === id) return true;
    return false;
  }
  function gateShut() {
    return inOwnerChat() && !isOwnerAccount() && gateLocked() && gateUsed();
  }
  function gateLine() {
    return T('رسالتك وصلت ✓ — عندك رسالة واحدة بس، فمش هتقدر تبعت تاني. استنى ردّي هنا.',
      'Your message is in. You get one message only, so you cannot send another. Wait for my reply here.');
  }
  /* one place that decides whether the private box is armed, so a shut gate and
     a closed account say two different things and neither looks ready to send */
  function paintDmComposer() {
    if (!state.dm || !state.dm.open) return;
    var ownerHere = isOwnerAccount();
    var mayWrite = ownerHere || canDm() || inOwnerChat();
    var shut = gateShut();
    var armed = mayWrite && !shut;
    /* a box that cannot send is not drawn at all: the line that says why sits
       where it was, so nothing here is a dead button without an explanation.
       On the member's side it also waits for the gate before it is drawn, so a
       chat that is already used does not open armed for a frame and then shut */
    var unknown = inOwnerChat() && !ownerHere && !!state.dm.gateUnsub && !state.dm.gate;
    var form = $('#dmComposer');
    if (form && !state.dm.readOnly) form.hidden = shut || unknown;
    var input = $('#dmInput');
    if (input) {
      input.disabled = !armed;
      input.placeholder = !mayWrite
        ? T('الخاص مش متاح لحسابك', 'Private chat is not available for your account')
        : (shut ? T('رسالتك وصلت', 'Message sent')
                : T('اكتب رسالتك', 'Private message'));
    }
    var send = $('#dmComposer .send-btn');
    if (send) send.disabled = !armed;
    /* a sticker, a voice note or a file is a message too: everything that sends
       goes off with the box, so nothing slips past the gate on another button */
    ['#dmAttach', '#dmStickerBtn', '#dmVoiceBtn', '#dmEmojiBtn', '#dmBurnBtn'].forEach(function (sel) {
      var el = $(sel);
      if (el) el.disabled = !armed;
    });
    /* a waiting message arrives later, which would be a second one: while the
       chat is locked, "send later" is not an offer */
    var sched = $('#dmScheduleBtn');
    if (sched) sched.disabled = !armed || (inOwnerChat() && gateLocked() && !ownerHere);
    var note = $('#dmGateNote');
    if (note) {
      note.hidden = !shut;
      if (shut) note.textContent = gateLine();
    }
  }
  /* his side: the switch in the header, in words, so the state is read rather
     than remembered from the last press */
  function paintDmGate() {
    var btn = $('#dmGate');
    if (!btn) return;
    var show = isOwnerAccount() && inOwnerChat() && !state.dm.summary;
    btn.hidden = !show;
    if (!show) return;
    /* until the document lands the state is unknown: say nothing rather than
       "locked" for a frame and then flip */
    var known = !!state.dm.gate;
    var open = known && state.dm.gate.locked === false;
    btn.disabled = !known;
    btn.classList.toggle('open', open);
    btn.setAttribute('aria-pressed', open ? 'true' : 'false');
    btn.title = open
      ? T('دوس عشان تقفله تاني على رسالة واحدة', 'Press to lock it again: one message')
      : T('دوس عشان تفتحله الكتابة يكتب براحته', 'Press to let them write freely');
    var label = $('#dmGateText');
    var word = !known ? '\u2026' : (open ? T('مفتوح', 'Open') : T('مقفول', 'Locked'));
    if (label) label.textContent = word;
    /* on a phone the word is hidden and the padlock says it: the label still
       carries it for a screen reader and for the tooltip */
    btn.setAttribute('aria-label', word + ' · ' + btn.title);
  }

  /* A thread and a user's room hold forty messages live. Anything older is one
     page at a time, so opening a conversation costs forty reads instead of two
     hundred, and the history above the window is still there when somebody
     scrolls for it. */
  function paintOlderButtons() {
    var d = $('#dmOlder');
    if (d) d.hidden = !(state.dm && state.dm.hasMore);
    var r = $('#roomOlder');
    if (r) r.hidden = !(state.room && state.room.hasMore);
  }

  function loadOlderDm() {
    if (state.dmOlderBusy || !state.dm.hasMore || !state.dm.convId) return;
    var list = (state.dm.older || []).concat(state.dm.messages || []);
    if (!list.length) return;
    state.dmOlderBusy = true;
    var scroller = $('#dmMessages');
    var beforeTop = scroller ? scroller.scrollTop : 0;
    var beforeHeight = scroller ? scroller.scrollHeight : 0;
    state.backend.loadDirectPage(state.dm.convId, list[0].id, THREAD_PAGE).then(function (page) {
      var known = {};
      list.forEach(function (m) { known[m.id] = true; });
      var older = (page.messages || []).filter(function (m) { return !known[m.id]; });
      state.dm.older = older.concat(state.dm.older || []);
      state.dm.hasMore = !!page.hasMore;
      state.dmOlderBusy = false;
      renderDM();
      if (scroller) scroller.scrollTop = beforeTop + (scroller.scrollHeight - beforeHeight);
    }).catch(function () {
      state.dmOlderBusy = false;
      toast(T('مش قادر أجيب الرسايل الأقدم دلوقتي. جرّب تاني.', 'Could not load older messages just now. Try again.'));
    });
  }

  function loadOlderRoom() {
    if (state.roomOlderBusy || !state.room.hasMore || !state.room.id) return;
    var list = (state.room.older || []).concat(state.room.messages || []);
    if (!list.length) return;
    state.roomOlderBusy = true;
    var scroller = $('#roomMsgs');
    var beforeTop = scroller ? scroller.scrollTop : 0;
    var beforeHeight = scroller ? scroller.scrollHeight : 0;
    state.backend.loadRoomPage(state.room.id, list[0].id, THREAD_PAGE).then(function (page) {
      var known = {};
      list.forEach(function (m) { known[m.id] = true; });
      var older = (page.messages || []).filter(function (m) { return !known[m.id]; });
      state.room.older = older.concat(state.room.older || []);
      state.room.hasMore = !!page.hasMore;
      state.roomOlderBusy = false;
      renderRoom();
      if (scroller) scroller.scrollTop = beforeTop + (scroller.scrollHeight - beforeHeight);
    }).catch(function () {
      state.roomOlderBusy = false;
      toast(T('مش قادر أجيب الرسايل الأقدم دلوقتي. جرّب تاني.', 'Could not load older messages just now. Try again.'));
    });
  }

  function openDM(uid, name, opts) {
    closeSystem();
    opts = opts || {};
    if (!opts.convId && (!uid || !name)) return;
    if (state.dm.unsub) { try { state.dm.unsub(); } catch (e) {} }
    var seed = opts.convId
      ? (state.threads || []).filter(function (x) { return x.id === opts.convId; })[0]
      : null;
    state.lastChat = { convId: opts.convId || '', name: name || '', uid: uid || '' };
    state.dm = { open: true, uid: uid, name: name, convId: opts.convId || '', messages: [], older: [], hasMore: false, unsub: null,
      readOnly: !!opts.readOnly, readAt: seed ? (seed.otherReadAt || 0) : 0, readFailed: false };
    state.dmAtBottom = true;
    hideDmJump();
    /* the bar belongs to the conversation on screen: without this the player
       stayed subscribed to whatever was open before */
    startWatch();
    $('#dmName').textContent = name;
    $('#dmSub').textContent = opts.readOnly ? 'Owner view · they cannot see that you opened this' : 'Private conversation';
    var dmAv = $('#dmAvatar');
    if (dmAv) dmAv.textContent = initials(name);
    $('#dmComposer').hidden = !!opts.readOnly;
    /* the gate belongs to the person on the other side of this thread: read it
       once, keep watching it, and let the header and the box follow it. An
       unlock he presses lands here without a reload. */
    if (state.dm.gateUnsub) { try { state.dm.gateUnsub(); } catch (e) {} }
    state.dm.gateUnsub = null;
    state.dm.gate = null;
    if (inOwnerChat() && state.backend.onOwnerGate) {
      var gateUid = isOwnerAccount() ? dmOtherUid() : (state.me && state.me.uid);
      if (!isOwnerAccount() && state.backend.ensureOwnerGate) {
        state.backend.ensureOwnerGate(state.me.uid).catch(function () {});
      }
      if (gateUid) {
        state.dm.gateUnsub = state.backend.onOwnerGate(gateUid, function (g) {
          state.dm.gate = g || { locked: true, turn: 0 };
          paintDmGate();
          renderDM();
        }, function () {
          /* the gate could not be read: one message is the safe assumption, and
             the rules still hold the line if that is the wrong one */
          state.dm.gate = { locked: true, turn: 0 };
          paintDmGate();
          renderDM();
        });
      }
    }
    paintDmGate();
    $('#dmBlock').hidden = !!opts.readOnly;
    $('#dmCall').hidden = !!opts.readOnly;
    $('#dmView').hidden = false;
    $('.chat').classList.add('dm-open');
    $('#sidebar').classList.remove('open');
    $('#drawerScrim').hidden = true;
    paintBlockButton();
    renderDM();
    if (state.dm.schedUnsub) { try { state.dm.schedUnsub(); } catch (e) {} state.dm.schedUnsub = null; }
    state.sched.dmDue = []; state.sched.dmMine = [];
    if (opts.convId && !opts.readOnly) {
      state.dm.schedUnsub = watchScheduledFor({ kind: 'dm', convId: opts.convId, toUid: uid }, 'dmDue', 'dmMine', function () {
        if (state.dm.open) renderDM();
      });
    }
    if (opts.convId) {
      state.dm.convId = opts.convId;
      /* Reading and replying are two different permissions. A closed account
         may open a thread and read it, and the other side has to see that it
         was read: the mark is written on open here as well. Only the owner's
         view writes nothing, because he must leave no trace. */
      if (!state.dm.readOnly && state.backend.markConversationRead) {
        var seedThread = (state.threads || []).filter(function (x) { return x.id === opts.convId; })[0];
        state.backend.markConversationRead(opts.convId, seedThread ? (seedThread.lastAt || 0) : 0);
      }
      state.dm.unsub = state.backend.onDirectMessages(opts.convId, function (list) {
        var before = (state.dm.messages || []).length;
        var follow = state.dmAtBottom !== false && nearBottom($('#dmMessages'));
        state.dm.readFailed = false;
        state.dm.loaded = true;
        state.dm.messages = list || [];
        /* once a page above the window has been loaded, that page is what
           knows whether there is more; the window only knows its own size */
        if (!(state.dm.older && state.dm.older.length)) state.dm.hasMore = (list || []).length >= THREAD_PAGE;
        renderDM();
        var added = Math.max(0, (list || []).length - before);
        if (added && !follow) showDmJump(state.dmUnread + added);
        noteDmArrivals(list, { convId: opts.convId, uid: state.dm.uid, name: state.dm.name });
        if (!state.dm.readOnly && state.dm.open && state.dm.convId === opts.convId
            && state.backend.markConversationRead) {
          var newest2 = (list || []).reduce(function (a, m) { return Math.max(a, m.createdAt || 0); }, 0);
          state.backend.markConversationRead(opts.convId, newest2);
        }
      }, function () {
        state.dm.readFailed = true;
        renderDM();
      });
      return;
    }
    state.backend.ensureConversation(uid, name).catch(function (err) {
      toast(esc(err && friendlyError(err) ? friendlyError(err) : 'Could not open that conversation.'));
      throw err;
    }).then(function (convId) {
      state.dm.convId = convId;
      if (!state.dm.readOnly && state.backend.markConversationRead) {
        var seed = (state.threads || []).filter(function (x) { return x.id === convId; })[0];
        state.backend.markConversationRead(convId, seed ? (seed.lastAt || 0) : 0);
      }
      state.dm.unsub = state.backend.onDirectMessages(convId, function (list) {
        var before = (state.dm.messages || []).length;
        var follow = state.dmAtBottom !== false && nearBottom($('#dmMessages'));
        state.dm.readFailed = false;
        state.dm.loaded = true;
        state.dm.messages = list || [];
        /* once a page above the window has been loaded, that page is what
           knows whether there is more; the window only knows its own size */
        if (!(state.dm.older && state.dm.older.length)) state.dm.hasMore = (list || []).length >= THREAD_PAGE;
        renderDM();
        var added = Math.max(0, (list || []).length - before);
        if (added && !follow) showDmJump(state.dmUnread + added);
        noteDmArrivals(list, { convId: convId, uid: state.dm.uid, name: state.dm.name });
        /* a message that arrives while the thread is open counts as read, so
           the badge clears on this side without a reload */
        if (!state.dm.readOnly && state.dm.open && state.dm.convId === convId
            && state.backend.markConversationRead) {
          var newest = (list || []).reduce(function (a, m) { return Math.max(a, m.createdAt || 0); }, 0);
          state.backend.markConversationRead(convId, newest);
        }
      }, function () {
        state.dm.readFailed = true;
        renderDM();
      });
    }).catch(function (err) {
      toast(esc(friendlyError(err) || 'Could not open that conversation.'));
    });
    setTimeout(function () { var i = $('#dmInput'); if (i) i.focus(); }, 120);
  }

  /* a picture, a video, a file or a clip shot with the camera, on its way to
     one person. It goes through the same uploader as the room - the same
     signature, the same progress and cancel - and it is drawn in the private
     chat's own strip. When it fails the file is held there with its name and
     size, the reason, a retry and a dismiss: nothing is thrown away and
     nothing is lost behind a hidden composer. */
  function sendDmFile(file) {
    var M = window.NokvethMedia;
    var verdict = M ? M.check(file) : { ok: true, kind: 'file' };
    if (!verdict.ok) return toast(esc(verdict.reason));
    if (!state.dm.convId) return toast(ar() ? 'افتح المحادثة الأول.' : T('افتح المحادثة الأول.', 'Open the conversation first.'));

    var job = {
      file: file,
      label: (file.name || (ar() ? 'ملف' : 'file')) + ' · ' + formatBytes(file.size || 0),
      seconds: 0,
      where: 'dm',
      convId: state.dm.convId,
      uid: state.dm.uid,
      retry: function () { return push(job); }
    };

    function push(j) {
      stopFailedAudio();
      if (failedSend && failedSend.job === j) failedSend = null;
      var up = j.media ? Promise.resolve(j.media) : uploadWithProgress(j.file, 'dm');
      if (!j.media) showUploadStrip(j.label, 0.05, false, null, 'dm');
      return up.then(function (media) {
        j.media = media;
        return state.backend.sendDirect(j.convId, j.uid, { text: '', media: media });
      }).then(function () {
        if (failedSend && failedSend.job === j) failedSend = null;
        clearPendingMedia('dm');
      }).catch(function (err) {
        holdFailedSend(j, err);
      });
    }

    function send(blob) {
      job.file = blob;
      job.label = (blob.name || file.name || (ar() ? 'ملف' : 'file')) + ' · ' + formatBytes(blob.size || 0);
      return push(job);
    }

    if (verdict.kind === 'image' && M) {
      showUploadStrip(ar() ? 'بيصغّر الصورة…' : 'Compressing the photo…', 0.04, false, null, 'dm');
      return M.compressImage(file).then(send).catch(function () { return send(file); });
    }
    if (verdict.kind === 'video' && M) {
      showUploadStrip(ar() ? 'بيشوف الفيديو…' : 'Checking the video…', 0.04, false, null, 'dm');
      return M.probeVideo(file).then(function (info) {
        if (info.duration && info.duration > M.LIMITS.videoSeconds) {
          clearPendingMedia('dm');
          return toast(esc(ar()
            ? 'الفيديو ده ' + M.videoSecondsText(info.duration) + '، والحد ' + M.videoSecondsText(M.LIMITS.videoSeconds) + '.'
            : 'That video is ' + M.videoSecondsText(info.duration) +
              '. The limit is ' + M.videoSecondsText(M.LIMITS.videoSeconds) + '.'));
        }
        return send(file);
      });
    }
    return send(file);
  }

  function closeDM() {
    if (state.dm.unsub) { try { state.dm.unsub(); } catch (e) {} }
    if (state.dm.schedUnsub) { try { state.dm.schedUnsub(); } catch (e) {} }
    state.sched.dmDue = []; state.sched.dmMine = [];
    var chips = $('#schedChips');
    if (chips) chips.remove();
    state.dm = { open: false, uid: '', name: '', convId: '', messages: [], unsub: null };
    startWatch();
    $('#dmView').hidden = true;
    $('#dmComposer').hidden = false;
    $('#dmBlock').hidden = false;
    $('.chat').classList.remove('dm-open');
  }

  /* ================= the room summary ==================================
     One button: he presses it, says his name if he wants, confirms, and the
     stretch of the room since his last visit arrives as a private note he
     cannot answer. The words are written in the Worker (the key lives there);
     this side only asks, waits, and puts the answer in a read-only thread.
     ==================================================================== */
  function T(ar, en) {
    return (window.NokvethI18n && window.NokvethI18n.lang() === 'en') ? en : ar;
  }

  /* "since my last visit" is the moment he was last here, not the moment he
     arrived: an hour of reading should not count as missed */
  function summarySince() {
    return state.lastVisitAt || (Date.now() - 24 * 3600 * 1000);
  }

  /* what the recap is about. The room is what the server can read today; a
     private chat needs the /summary route to take a conversation id, and until
     that is deployed the page says so instead of handing back a recap of the
     room under the name of the chat. */
  function summaryTarget() {
    var dm = state.dm;
    if (dm && dm.open && !dm.summary && dm.convId) {
      return { conv: dm.convId, label: dm.name || T('المحادثة', 'this chat'), dm: true, wanted: '' };
    }
    return { conv: '', label: T('الروم', 'the room'), dm: false, wanted: '' };
  }

  /* Arabic counts a noun differently at 1, 2, 3-10 and 11+, and "من 3 ساعة"
     reads like a machine wrote it */
  function arCount(n, one, two, few, many) {
    if (n === 1) return one;
    if (n === 2) return two;
    if (n >= 3 && n <= 10) return n + ' ' + few;
    return n + ' ' + many;
  }

  function sinceWords(at) {
    var mins = Math.max(1, Math.round((Date.now() - at) / 60000));
    if (mins < 60) return T('من ' + arCount(mins, 'دقيقة', 'دقيقتين', 'دقايق', 'دقيقة'), mins + ' min ago');
    var hours = Math.round(mins / 60);
    if (hours < 24) return T('من ' + arCount(hours, 'ساعة', 'ساعتين', 'ساعات', 'ساعة'), hours + 'h ago');
    var days = Math.round(hours / 24);
    if (days < 8) return T('من ' + arCount(days, 'يوم', 'يومين', 'أيام', 'يوم'), days + ' days ago');
    var d = new Date(at);
    return T('من ' + d.toLocaleDateString(localeTag(), { day: 'numeric', month: 'short' }),
      'since ' + d.toLocaleDateString(localeTag(), { day: 'numeric', month: 'short' }));
  }

  function firstLine(text) {
    var line = String(text || '').split('\n').map(function (l) { return l.trim(); })
      .filter(Boolean)[0] || '';
    return line.replace(/^[•\-*]\s*/, '').slice(0, 90);
  }

  function summaryStamp(s) {
    var d = new Date(s.createdAt || Date.now());
    return d.toLocaleDateString(localeTag(), { day: 'numeric', month: 'short' }) + ' · ' +
      d.toLocaleTimeString(localeTag(), { hour: '2-digit', minute: '2-digit' });
  }

  function summaryErrorText(code) {
    var c = String(code || '');
    if (c === 'summary_key_missing') {
      return T('الملخص محتاج مفتاح Gemini في السيرفر، ومش متظبط لسه. المفتاح بيتحط في الـWorker باسم GEMINI_API_KEY.',
        'The summary needs a Gemini key on the server, and it is not set yet. It goes in the Worker as GEMINI_API_KEY.');
    }
    if (c === 'not_found' || c === 'http_404') {
      return T('الملخص لسه مش متفعّل على السيرفر: نسخة الـWorker المتشغّلة مفيهاش مسار /summary. لما تتنشر نسخة الـWorker الجديدة ويتحط مفتاح Gemini فيها، هيشتغل من غير أي تعديل في الصفحة.',
        'The summary is not switched on at the server yet: the Worker that is deployed has no /summary route. Once the current Worker is deployed with the Gemini key set, it works with no change to the page.');
    }
    if (c === 'too_many') return T('عملت ملخصات كتير في الساعة الأخيرة. جرب بعد شوية.', 'That is a lot of summaries in one hour. Try again shortly.');
    if (c === 'summary_busy') return T('الخدمة مشغولة دلوقتي. جرب تاني بعد دقيقة.', 'The service is busy. Try again in a minute.');
    if (c === 'summary_empty') return T('الملخص رجع فاضي. جرب تاني.', 'The summary came back empty. Try again.');
    if (c === 'no_summary_endpoint') return T('السيرفر مش متظبط في التطبيق.', 'The server address is not set in the app.');
    if (c === 'summary_plan') return T('الملخص ده في خطة أعلى. افتح الترقية وشوف.', 'This one is in a higher plan. Open the upgrade screen to see.');
    if (c === 'ask_plan') return T('البحث بالفهم في خطة Pro. البحث بالكلمات شغال مع كل الباقات.', 'Search by meaning comes with Pro. Search by words works on every plan.');
    if (c === 'room_read_failed' || c === 'permission-denied') return T('مش قادر أقرا الرسايل دلوقتي.', 'The room could not be read just now.');
    if (/expired|unauthenticated|401/.test(c)) return T('الجلسة انتهت. سجل دخول تاني.', 'Your session ended. Sign in again.');
    return T('الملخص ما جاش. جرب تاني.', 'The summary did not come back. Try again.');
  }

  /* the confirmation step: nothing runs until he presses the button himself,
     because a mistaken tap should cost nothing */
  function openSummaryModal() {
    if (!state.me) return;
    /* the plan table decides: it ships in Free, and the owner can move it to
       Pro or Max from his own dashboard without touching this file */
    if (!planAllows('summary', 'free')) return lockToast(planNeed('summary', 'free') || 'pro');
    if (state.summaryBusy) return toast(T('في ملخص شغال…', 'A summary is already running…'));
    var since = summarySince();
    var target = summaryTarget();
    var root = $('#modalRoot');
    root.innerHTML = '<div class="modal-scrim" id="sumScrim"><div class="modal sum-modal" role="dialog" aria-modal="true" aria-labelledby="sumTitle">' +
      '<div class="modal-head"><h3 id="sumTitle">' +
        (target.dm ? T('لخّص «' + target.label + '»', 'Summarise “' + target.label + '”') : T('لخّص اللي اتقال', 'Summarise the room')) + '</h3>' +
        '<button class="icon-btn" id="sumClose" aria-label="' + T('إغلاق', 'Close') + '">✕</button></div>' +
      '<div class="modal-body">' +
        '<p class="sum-when">' + (target.dm
          ? T('آخر 24 ساعة من «' + target.label + '». ', 'The last 24 hours of “' + target.label + '”. ')
          : T('آخر زيارة ليك ', 'Your last visit was ')) +
          '<strong>' + esc(state.lastVisitAt ? sinceWords(since) : T('آخر 24 ساعة', 'the last 24 hours')) + '</strong></p>' +
        '<div class="field"><label for="sumName">' + T('اسمك (اختياري)', 'Your name (optional)') + '</label>' +
          '<input id="sumName" type="text" maxlength="60" autocomplete="off" spellcheck="false" placeholder="' +
            T('مثلاً: عبدالله', 'e.g. AbdAllah') + '">' +
          '<p class="hint">' + T('لو كتبته، أي حاجة اتقالت عنك تيجي في أول الملخص.',
            'If you fill it in, anything said about you comes first.') + '</p></div>' +
        '<p class="hint sum-note">' + T('بيوصلك في الخاص، مقروء بس.',
          'It arrives privately, read only.') + '</p>' +
        '<p class="sum-err" id="sumErr" hidden></p>' +
      '</div>' +
      '<div class="modal-foot"><button type="button" class="btn ghost" id="sumCancel">' + T('إلغاء', 'Cancel') + '</button>' +
        '<button type="button" class="btn primary" id="sumGo">' + T('لخّص', 'Summarise') + '</button></div>' +
      '</div></div>';
    function close() { root.innerHTML = ''; }
    $('#sumClose').addEventListener('click', close);
    $('#sumCancel').addEventListener('click', close);
    $('#sumScrim').addEventListener('click', function (ev) { if (ev.target.id === 'sumScrim') close(); });
    $('#sumGo').addEventListener('click', function () { runSummary($('#sumName').value, close); });
    $('#sumName').addEventListener('keydown', function (ev) {
      if (ev.key === 'Enter') { ev.preventDefault(); runSummary($('#sumName').value, close); }
    });
    setTimeout(function () { var i = $('#sumName'); if (i) i.focus(); }, 80);
  }

  function runSummary(name, close) {
    var be = state.backend;
    var go = $('#sumGo');
    var errBox = $('#sumErr');
    if (!be || !be.summarize) {
      if (errBox) { errBox.hidden = false; errBox.textContent = summaryErrorText('no_summary_endpoint'); }
      return;
    }
    state.summaryBusy = true;
    if (go) { go.disabled = true; go.textContent = T('بيلخص…', 'Summarising…'); }
    if (errBox) errBox.hidden = true;
    be.summarize({
      since: summarySince(),
      conv: summaryTarget().conv,
      name: String(name || '').trim(),
      lang: (window.NokvethI18n && window.NokvethI18n.lang() === 'en') ? 'en' : 'ar'
    }).then(function (res) {
      state.summaryBusy = false;
      if (close) close();
      if (res.empty) { toast(T('مفيش حاجة جديدة من آخر زيارة.', 'Nothing new since your last visit.')); return; }
      if (res.id) state.summaryFocus = res.id;
      /* the archive write can fail while the words are already written: show
         them anyway rather than throwing away the answer */
      if (!res.saved && res.text) {
        state.summaries = [{ id: 'live', text: res.text, createdAt: Date.now(), count: res.count || 0,
          name: '', lang: 'ar', live: true }].concat(state.summaries || []);
        state.summaryFocus = 'live';
      }
      openSummaryView(state.summaryFocus || '');
    }).catch(function (err) {
      state.summaryBusy = false;
      if (go) { go.disabled = false; go.textContent = T('لخّص', 'Summarise'); }
      var code = (err && (err.code || err.message)) || '';
      if (errBox) { errBox.hidden = false; errBox.textContent = summaryErrorText(code); }
      else toast(esc(summaryErrorText(code)));
    });
  }

  /* the private, read-only thread the summary arrives in: the composer, the
     block button and the two call buttons are gone, so there is nothing to
     answer with */
  function openSummaryView(id) {
    if (state.dm.unsub) { try { state.dm.unsub(); } catch (e) {} }
    if (state.dm.schedUnsub) { try { state.dm.schedUnsub(); } catch (e) {} }
    if (state.dm.gateUnsub) { try { state.dm.gateUnsub(); } catch (e) {} }
    state.dm = { open: true, uid: '', name: T('ملخص الروم', 'Room summary'), convId: '', messages: [],
      unsub: null, readOnly: true, summary: true };
    state.summaryFocus = id || '';
    $('#dmName').textContent = state.dm.name;
    $('#dmSub').textContent = T('ملخص · مقروء بس', 'Summary · read only');
    var av = $('#dmAvatar');
    if (av) av.textContent = '✳';
    $('#dmComposer').hidden = true;
    $('#dmBlock').hidden = true;
    $('#dmCall').hidden = true;
    /* a summary is not a conversation with anybody: no gate switch here */
    var gateBtn = $('#dmGate');
    if (gateBtn) gateBtn.hidden = true;
    $('#dmView').hidden = false;
    $('.chat').classList.add('dm-open');
    $('#sidebar').classList.remove('open');
    $('#drawerScrim').hidden = true;
    renderSummaryView();
  }

  function summaryCardHtml(s) {
    var lines = String(s.text || '').split('\n').map(function (l) { return l.trim(); }).filter(Boolean);
    var body = lines.map(function (line) {
      var bullet = /^[•\-*]\s*/.test(line);
      return '<p class="sum-line' + (bullet ? ' b' : '') + '">' + esc(line.replace(/^[•\-*]\s*/, '')) + '</p>';
    }).join('');
    return '<article class="sum-card" data-sum-id="' + esc(s.id) + '">' +
      '<div class="sum-card-head"><span class="sum-badge">' + T('ملخص', 'Summary') + '</span>' +
        '<time>' + esc(summaryStamp(s)) + '</time>' +
        (s.count ? '<span class="sum-count">' + s.count + T(' رسالة', ' messages') + '</span>' : '') +
        (s.live ? '<span class="sum-count">' + T('مش محفوظ', 'not kept') + '</span>' : '') + '</div>' +
      (s.name ? '<div class="sum-for">' + esc(T('مركز على: ', 'Focused on: ') + s.name) + '</div>' : '') +
      '<div class="sum-body">' + body + '</div>' +
      '<div class="sum-readonly">' + T('مقروء بس — مش بترد عليه', 'Read only — there is no reply') + '</div>' +
      '</article>';
  }

  function renderSummaryView() {
    var box = $('#dmList');
    if (!box) return;
    var list = state.summaries || [];
    box.innerHTML = list.length
      ? list.map(summaryCardHtml).join('')
      : '<div class="dm-empty">' + T('مفيش ملخصات لسه. دوس «لخّص اللي اتقال» وهو يجيبلك آخر حاجة حصلت.',
          'No summaries yet. Press “Summarise the room” and it brings you the last stretch.') + '</div>';
    var scroller = $('#dmMessages');
    if (scroller) scroller.scrollTop = 0;
  }

  /* the inbox of recaps had a renderer and no place to render into: the section
     the code looks for was never in the page, so the whole feature was
     unreachable. It is built here, once, next to the private chats. */
  function ensureSummarySection() {
    var section = $('#summarySection');
    if (section) return section;
    var anchor = $('#dmThreads');
    var host = anchor && anchor.closest ? anchor.closest('.side-section') : null;
    if (!host || !host.parentNode) return null;
    section = document.createElement('div');
    section.className = 'side-section';
    section.id = 'summarySection';
    section.hidden = true;
    section.innerHTML =
      '<div class="side-title"><span>' + T('الملخصات', 'Summaries') + '</span> <span class="pill" id="summaryCount">0</span></div>' +
      '<ul class="people" id="summaryList"></ul>' +
      '<button class="side-link" id="summarySideBtn">' +
        '<svg class="ic" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 3.5 13.6 9l5.4 1.6-5.4 1.6L12 17.6 10.4 12.2 5 10.6 10.4 9z"/><path d="M18.5 15.5 19.2 18l2.3.8-2.3.7-.7 2.5-.7-2.5-2.3-.7 2.3-.8z"/></svg>' +
        ' <span>' + T('لخّص اللي اتقال', 'Summarise the room') + '</span></button>';
    host.parentNode.insertBefore(section, host.nextSibling);
    var btn = $('#summarySideBtn');
    if (btn) btn.addEventListener('click', function () { openSummaryModal(); });
    return section;
  }

  function paintSummarySide() {
    var section = ensureSummarySection();
    if (!section) return;
    /* the owner asked for this one to go from his own sidebar: he reads the
       summary in the System chat instead. A member keeps it. */
    var show = !!(state.me && !state.me.guest && !isOwnerIdentity());
    section.hidden = !show;
    if (!show) return;
    var list = state.summaries || [];
    $('#summaryCount').textContent = list.length;
    var box = $('#summaryList');
    box.innerHTML = list.length
      ? list.slice(0, 6).map(function (s) {
          return '<li class="dm-thread sum-thread" data-sum="' + esc(s.id) + '">' +
            '<span class="sum-dot" aria-hidden="true">✳</span>' +
            '<span><strong>' + esc(summaryStamp(s)) + '</strong>' +
            '<span class="dm-last">' + esc(firstLine(s.text) || '—') + '</span></span></li>';
        }).join('')
      : '<li class="empty-row">' + T('مفيش ملخصات لسه', 'No summaries yet') + '</li>';
    box.querySelectorAll('[data-sum]').forEach(function (li) {
      li.addEventListener('click', function () { openSummaryView(li.getAttribute('data-sum')); });
    });
  }

  /* the badge on the two ways in, repainted whenever the owner moves the row
     in his plans table (markPlanLock wires that itself) */
  function paintSummaryLocks() {
    markPlanLock($('#summaryBtn'), 'summary', 'free');
    markPlanLock($('#summarySideBtn'), 'summary', 'free');
  }

  /* one listener for the inbox, one mark of when he was last here, and a beat
     so the mark means "the last time he was here" rather than "the moment he
     arrived" */
  function startSummary() {
    var be = state.backend;
    if (!be) return;
    /* the session settles a beat after the sign-in. Asking for the recaps
       before it lands is a read with no credential, which the rules refuse and
       Firestore then closes the listener for good — so wait for it rather than
       latch on the first call. */
    if (!be.session || !be.session.uid) {
      /* a bounded wait: if no session ever arrives, stop asking */
      state.summaryWaits = (state.summaryWaits || 0) + 1;
      if (!state.summaryWait && state.summaryWaits <= 40) {
        state.summaryWait = setTimeout(function () {
          state.summaryWait = null;
          startSummary();
        }, 300);
      }
      return;
    }
    state.summaryWaits = 0;
    if (!state.summaryWired) {
      state.summaryWired = true;
      paintSummaryLocks();
      if (be.lastVisit) {
        be.lastVisit().then(function (at) {
          state.lastVisitAt = at || 0;
          if (be.markVisit) be.markVisit();
        }).catch(function () {});
        clearInterval(state.summaryBeat);
        /* the mark says when he was last here, not what he is doing: writing
           it every two minutes all session was three hundred writes an hour
           for a timestamp nobody reads at that resolution */
        state.summaryBeat = setInterval(function () {
          if (document.visibilityState !== 'hidden' && be.markVisit) be.markVisit();
        }, 600000);
        if (!state.summaryAwayWired) {
          state.summaryAwayWired = true;
          window.addEventListener('pagehide', function () {
            if (state.backend && state.backend.markVisit) state.backend.markVisit();
          });
        }
      }
    }
    /* a listener that ended in a refusal is replaced instead of kept: coming
       back to the tab gets a fresh one, and so does the next room visit */
    var stale = state.summaryUnsub && state.summaryUnsub.ok === false;
    if (be.onSummaries && (!state.summaryUnsub || stale)) {
      if (stale) { try { state.summaryUnsub(); } catch (e) {} }
      state.summaryUnsub = be.onSummaries(function (list) {
        state.summaries = list || [];
        paintSummarySide();
        if (state.dm.open && state.dm.summary) renderSummaryView();
      });
    }
    paintSummarySide();
  }

  (function wireSummaryButtons() {
    var head = $('#summaryBtn');
    if (head) head.addEventListener('click', openSummaryModal);
    var side = $('#summarySideBtn');
    if (side) side.addEventListener('click', openSummaryModal);
  })();

  /* open a private thread from a search hit and land on the message itself */
  function openDmAndJump(convId, uid, name, id) {
    if (!convId) return;
    openDM(uid || '', name || '', { convId: convId });
    var tries = 0;
    (function look() {
      var el = document.querySelector('#dmList .msg[data-id="' + id + '"]');
      if (el) {
        el.scrollIntoView({ block: 'center', behavior: 'smooth' });
        el.classList.add('flash');
        setTimeout(function () { el.classList.remove('flash'); }, 1800);
        return;
      }
      if (tries++ < 24) setTimeout(look, 150);
    })();
  }

  /* rewriting a message: same box for the room and for a private chat */
  function openEditModal(msg, place) {
    /* the same rule the button follows, for a page cached from an older build */
    if (!msg || msg.whisper) return;
    var root = $('#modalRoot');
    root.innerHTML =
      '<div class="modal-scrim" id="editScrim"><div class="modal">' +
      '<div class="modal-head"><h3>Edit message</h3><button class="icon-btn" id="editClose" aria-label="' + T('إغلاق', 'Close') + '">✕</button></div>' +
      '<div class="modal-body">' +
      '<p class="hint">Everyone sees the new text, and the message is marked as edited.</p>' +
      '<textarea id="editText" rows="4" maxlength="20000">' + esc(msg.text || '') + '</textarea>' +
      /* the box has to give back exactly what was typed, private-use
         characters included, so the artwork is drawn underneath it instead */
      '<p class="hint" id="editPreview" dir="auto"></p>' +
      '<p class="lock-err" id="editErr" role="alert"></p>' +
      '</div>' +
      '<div class="modal-foot"><button type="button" class="btn ghost" id="editCancel">Cancel</button>' +
      '<button type="button" class="btn" id="editSave">Save</button></div>' +
      '</div></div>';
    var close = function () { root.innerHTML = ''; };
    root.querySelector('#editClose').addEventListener('click', close);
    root.querySelector('#editCancel').addEventListener('click', close);
    var box = root.querySelector('#editText');
    var preview = root.querySelector('#editPreview');
    var paintPreview = function () { if (preview) preview.innerHTML = emojiHtml(box.value); };
    box.addEventListener('input', paintPreview);
    paintPreview();
    box.focus();
    box.setSelectionRange(box.value.length, box.value.length);
    root.querySelector('#editSave').addEventListener('click', function () {
      var text = box.value.trim();
      if (!text) { root.querySelector('#editErr').textContent = 'A message cannot be empty.'; return; }
      var call = place === 'dm'
        ? state.backend.editDirect(state.dm.convId, msg.id, text)
        : state.backend.editMessage(msg.id, text);
      call.then(close).catch(function (err) { root.querySelector('#editErr').textContent = friendlyError(err) || 'Could not save.'; });
    });
  }

  /* ---------------- talking to the owner ---------------- */

  function openOwnerContact() {
    if (!can('contactOwner')) return permRefused('Contacting the owner');
    /* V58 — the chat with the owner is its own door, not a private chat between
       two members. It is a Free feature in his own plans table, so the private
       permission cannot decide it: before this a free member was refused here
       twice over, on a door his table says is open to everybody. */
    var uid = state.backend.ownerUid || '';
    var name = state.backend.ownerName || OWNER;
    if (!uid) return toast(T('المالك مش متاح دلوقتي.', 'The owner is not reachable right now.'));
    openDM(uid, name);
  }

  /* ---------------- app lock + alerts ---------------- */

  function paintLockLabel() {
    var Lock = window.NokvethLock;
    var label = $('#lockLabel');
    if (label) label.textContent = Lock && Lock.isEnabled() ? 'App lock on' : 'App lock';
  }

  /* ---------------- the alerts row ----------------
     The status row and its test button were a diagnostic, and the owner took
     them off the screen: one "Turn on alerts" button is all the sidebar shows.
     The elements are gone from index.html, so every call below is a quiet
     no-op; the relay is still asked, so a device that stopped being registered
     is fixed the next time the app opens. */
  function paintPushRow() {
    var row = $('#pushRow');
    var Push = window.NokvethPush;
    if (!row || !Push || !Push.status) return;
    var s = Push.status();
    var dot = $('#pushDot');
    var text = $('#pushText');
    var btn = $('#pushTestBtn');
    row.hidden = false;
    if (dot) dot.className = 'push-dot ' + (s.level || '');
    if (text) text.textContent = s.text || '';
    if (btn) btn.hidden = !s.canTest;
  }

  function showLocalTestAlert() {
    if (!navigator.serviceWorker) return;
    var Push = window.NokvethPush;
    var lang = (window.NokvethI18n && window.NokvethI18n.lang && window.NokvethI18n.lang()) || 'ar';
    var body = lang === 'en'
      ? 'A local alert from this device. If you can see this, the permission and the service worker are fine.'
      : 'تنبيه محلي من الجهاز ده. لو شايفه، يبقى السماح والـservice worker تمام.';
    navigator.serviceWorker.ready.then(function (reg) {
      try {
        reg.showNotification('Nokveth Chat', {
          body: body,
          tag: 'nokveth-test',
          icon: 'icons/icon-192.png',
          badge: 'favicon-32.png',
          data: { test: true },
          silent: false
        });
      } catch (e) {}
    }).catch(function () {});
  }

  function wirePushRow() {
    var btn = $('#pushTestBtn');
    if (!btn || state.pushRowWired) return;
    state.pushRowWired = true;
    btn.addEventListener('click', function () {
      var Push = window.NokvethPush;
      if (!Push) return;
      btn.disabled = true;
      /* the local alert first: it needs no network and proves this device
         shows notifications at all */
      showLocalTestAlert();
      var done = function (res) {
        btn.disabled = false;
        if (Push.setTest) Push.setTest(res);
        paintPushRow();
        if (Push.check) Push.check().then(paintPushRow).catch(function () {});
      };
      if (Push.test) Push.test().then(done, function () { done({ ok: false, code: 'network' }); });
      else done({ ok: false, code: 'unsupported' });
    });
  }

  function wireLockAndAlerts() {
    var Lock = window.NokvethLock;
    var Notify = window.NokvethNotify;

    if (Lock && !state.lockReady) {
      state.lockReady = true;
      Lock.init({
        userName: state.me.name,
        verifyPassword: function (pw) { return state.backend.verifyPassword(pw); },
        onUnlock: paintLockLabel,
        onPasswordUnlock: function () {
          toast(T('اتفتح. لو عايز، ظبّط PIN جديد من <strong>قفل التطبيق</strong>.', 'Unlocked. Set a new PIN in <strong>App lock</strong> if you want one.'));
        }
      });
      paintLockLabel();
    }

    /* push: the same switch as the alerts, but the message can arrive with the
       app shut. It stays quiet until the person turns alerts on. */
    var Push = window.NokvethPush;
    if (Push && state.backend && state.backend.session && !state.pushReady) {
      state.pushReady = true;
      Push.init({
        endpoint: (cfg.push && cfg.push.endpoint) || '',
        publicKey: (cfg.push && cfg.push.publicKey) || '',
        getUid: function () { return state.backend && state.backend.session && state.backend.session.uid; },
        getIdToken: function () { return state.backend.idToken(); },
        lang: (window.NokvethI18n && window.NokvethI18n.lang && window.NokvethI18n.lang()) || 'ar'
      }).then(function () {
        paintPushRow();
        /* ask the relay how many devices it really holds: a subscription that
           the browser made but the relay never stored looks identical from
           here, and that is exactly the case worth showing */
        if (window.NokvethPush && window.NokvethPush.check) {
          window.NokvethPush.check().then(paintPushRow).catch(function () {});
        }
      }).catch(function () { paintPushRow(); });
    }
    wirePushRow();

    if (Notify && !state.notifyReady) {
      state.notifyReady = true;
      Notify.init({
        onOpen: function (data) {
          if (!data) return;
          if (data.conv) openDmAndJump(data.conv, data.uid, data.name, data.id);
          else if (data.id) scrollToMessage(data.id);
        }
      });
      var btn = $('#notifyBtn');
      if (btn) {
        btn.hidden = !Notify.shouldOffer();
        btn.addEventListener('click', function () {
          Notify.ask().then(function (res) {
            btn.hidden = true;
            if (res === 'granted' && window.NokvethPush) {
              window.NokvethPush.enable().then(function () {
                paintPushRow();
                window.NokvethPush.check().then(paintPushRow).catch(function () {});
              }).catch(function () { paintPushRow(); });
            }
            if (res === 'granted') toast(T('التنبيهات شغالة على الجهاز ده.', 'Alerts are on for this device.'));
            else if (res === 'denied') toast(T('التنبيهات هتفضل مقفولة. تقدر تغيّرها من إعدادات المتصفح.', 'Alerts stay off. You can change that in the browser settings.'));
          });
        });
      }
    }

    if (!state.focusHooked) {
      state.focusHooked = true;
      var back = function () {
        if (document.hidden) return;
        clearTitle();
        paintBadge();
        paintPushRow();
        var b = $('#notifyBtn');
        if (b && window.NokvethNotify) b.hidden = !window.NokvethNotify.shouldOffer();
      };
      window.addEventListener('focus', back);
      document.addEventListener('visibilitychange', back);
    }
  }

  /* one modal for the whole lock: set, change, fingerprint, lock now, remove */
  function openLockModal(mode) {
    var Lock = window.NokvethLock;
    if (!Lock) return;
    var root = $('#modalRoot');
    var on = Lock.isEnabled();

    if (mode === 'set' || !on) {
      root.innerHTML =
        '<div class="modal-scrim" id="lockScrim"><div class="modal">' +
        '<div class="modal-head"><h3>' + (on ? 'Change your PIN' : 'Set an app lock') + '</h3>' +
        '<button class="icon-btn" id="lkClose" aria-label="' + T('إغلاق', 'Close') + '">✕</button></div>' +
        '<div class="modal-body">' +
        '<p class="hint">Six digits. They are stored only as a scrambled hash on this device, and the lock asks for them when the app comes back after a few minutes away.</p>' +
        '<label for="lkPin1">PIN</label><input id="lkPin1" type="password" inputmode="numeric" maxlength="6" autocomplete="new-password" placeholder="••••">' +
        '<label for="lkPin2">Repeat the PIN</label><input id="lkPin2" type="password" inputmode="numeric" maxlength="6" autocomplete="new-password" placeholder="••••">' +
        '<p class="lock-err" id="lkErr" role="alert"></p>' +
        '</div>' +
        '<div class="modal-foot"><button type="button" class="btn ghost" id="lkCancel">Cancel</button>' +
        '<button type="button" class="btn" id="lkSave">Turn on</button></div>' +
        '</div></div>';
      var err = root.querySelector('#lkErr');
      root.querySelector('#lkClose').addEventListener('click', closeModal);
      root.querySelector('#lkCancel').addEventListener('click', closeModal);
      root.querySelector('#lkSave').addEventListener('click', function () {
        var p1 = root.querySelector('#lkPin1').value;
        var p2 = root.querySelector('#lkPin2').value;
        if (!/^\d{6}$/.test(p1)) { err.textContent = 'Use six digits.'; return; }
        if (p1 !== p2) { err.textContent = 'The two PINs do not match.'; return; }
        Lock.enable(p1).then(function () {
          closeModal();
          paintLockLabel();
          toast(T('قفل التطبيق شغال.', 'App lock is on.'));
          openLockModal('manage');
        }).catch(function (e) { err.textContent = friendlyError(e) || 'Could not save the PIN.'; });
      });
      root.querySelector('#lkPin1').focus();
      return;
    }

    var bio = Lock.hasBiometric();
    var canBio = !!(window.PublicKeyCredential);
    root.innerHTML =
      '<div class="modal-scrim" id="lockScrim"><div class="modal">' +
      '<div class="modal-head"><h3>App lock</h3><button class="icon-btn" id="lkClose" aria-label="' + T('إغلاق', 'Close') + '">✕</button></div>' +
      '<div class="modal-body">' +
      '<p class="hint">' + (ar()
        ? 'التطبيق بيقفل نفسه بعد ' + Lock.lockAfter() + ' دقيقة برة، وكل مرة يتفتح من جديد.'
        : 'The app locks itself after ' + Lock.lockAfter() + ' minutes away, and every time it is opened fresh.') + '</p>' +
      '<button type="button" class="btn" id="lkNow">Lock now</button>' +
      '<button type="button" class="btn ghost" id="lkChange">Change PIN</button>' +
      (canBio
        ? '<button type="button" class="btn ghost" id="lkBio">' + (bio ? 'Turn off fingerprint' : 'Use fingerprint too') + '</button>'
        : '<p class="hint">This device has no fingerprint or face unlock the browser can use.</p>') +
      '<p class="lock-err" id="lkErr" role="alert"></p>' +
      '<label for="lkOff">Turn the lock off — enter your PIN</label>' +
      '<input id="lkOff" type="password" inputmode="numeric" maxlength="6" placeholder="••••">' +
      '<button type="button" class="btn danger" id="lkDisable">Turn off app lock</button>' +
      '</div>' +
      '<div class="modal-foot"><button type="button" class="btn ghost" id="lkDone">Done</button></div>' +
      '</div></div>';

    var err2 = root.querySelector('#lkErr');
    root.querySelector('#lkClose').addEventListener('click', closeModal);
    root.querySelector('#lkDone').addEventListener('click', closeModal);
    root.querySelector('#lkNow').addEventListener('click', function () {
      closeModal();
      Lock.lock();
    });
    root.querySelector('#lkChange').addEventListener('click', function () { openLockModal('set'); });
    var bioBtn = root.querySelector('#lkBio');
    if (bioBtn) bioBtn.addEventListener('click', function () {
      if (bio) {
        Lock.disableBiometric();
        toast(T('فتح القفل بالبصمة اتشال.', 'Fingerprint unlock is off.'));
        openLockModal('manage');
        return;
      }
      Lock.enableBiometric().then(function () {
        toast(T('فتح القفل بالبصمة شغال.', 'Fingerprint unlock is on.'));
        openLockModal('manage');
      }).catch(function (e) { err2.textContent = friendlyError(e) || 'Could not set up fingerprint unlock.'; });
    });
    root.querySelector('#lkDisable').addEventListener('click', function () {
      Lock.unlockWithPin(root.querySelector('#lkOff').value).then(function () {
        Lock.disable();
        closeModal();
        paintLockLabel();
        toast(T('قفل التطبيق اتشال.', 'App lock is off.'));
      }).catch(function (e) { err2.textContent = friendlyError(e) || 'Wrong PIN.'; });
    });
  }

  /* ---------------- search ---------------- */

  function toggleSearch(force) {
    var panel = $('#searchPanel');
    var open = force !== undefined ? force : panel.hidden;
    panel.hidden = !open;
    if (open) {
      $('#searchInput').value = '';
      $('#searchResults').innerHTML = '';
      state.searchHits = [];
      state.searchShown = 0;
      state.searchQuery = '';
      paintSearchGo(false);
      paintSearchModes();
      $('#searchInput').focus();
    }
  }

  /* two ways to look, one box. "Words" is the search that has always been here
     and needs nothing from the server but a read; "smart" asks the model which
     messages answer what he means, and the list says so, because a result that
     cannot be explained by its own words has to say where it came from. */
  function searchMode() {
    return state.searchMode === 'smart' ? 'smart' : 'words';
  }

  function paintSearchModes() {
    var bar = $('#searchModes');
    if (!bar) return;
    bar.querySelectorAll('.search-mode').forEach(function (b) {
      var on = b.getAttribute('data-mode') === searchMode();
      b.classList.toggle('on', on);
      b.setAttribute('aria-pressed', on ? 'true' : 'false');
    });
  }

  function setSearchMode(mode) {
    /* the smart look is the plans table's smartSearch row: the page says why,
       and the server refuses the call itself */
    if (mode === 'smart' && !planAllows('smartSearch', 'pro')) {
      lockToast(planNeed('smartSearch', 'pro') || 'pro');
      return;
    }
    state.searchMode = mode === 'smart' ? 'smart' : 'words';
    paintSearchModes();
    var q = $('#searchInput');
    if (q && q.value.trim()) runSearch(q.value);
  }

  function wireSearchModes() {
    var field = $('.search-field');
    if (!field || $('#searchModes')) return;
    var bar = document.createElement('div');
    bar.className = 'search-modes';
    bar.id = 'searchModes';
    bar.setAttribute('role', 'group');
    bar.innerHTML =
      '<button type="button" class="search-mode" data-mode="words">' + T('بالكلمات', 'Keywords') + '</button>' +
      '<button type="button" class="search-mode" data-mode="smart">' + T('بالفهم', 'Smart') + '</button>';
    field.insertAdjacentElement('afterend', bar);
    markPlanLock(bar.querySelector('[data-mode="smart"]'), 'smartSearch', 'pro');
    bar.addEventListener('click', function (ev) {
      var b = ev.target.closest('.search-mode');
      if (b) setSearchMode(b.getAttribute('data-mode'));
    });
    paintSearchModes();
  }

  function searchModeNote(mode, extra) {
    return '<div class="search-note ' + (mode === 'smart' ? 'smart' : '') + '">' +
      (mode === 'smart'
        ? T('بحث بالفهم — النتايج اللي تحت اختارها الموديل حسب المعنى، مش حسب الكلمة.', 'Smart search — the model picked these by meaning, not by the words.')
        : T('بحث بالكلمات — النتايج اللي تحت فيها كلمة البحث نفسها.', 'Keyword search — these contain the words you typed.')) +
      (extra ? ' ' + extra : '') + '</div>';
  }

  function runSmartSearch(query) {
    var box = $('#searchResults');
    var conv = (state.dm && state.dm.open && !state.dm.summary && state.dm.convId) ? state.dm.convId : '';
    box.innerHTML = searchModeNote('smart', T('بيدور…', 'Reading…'));
    var be = state.backend;
    if (!be || !be.smartSearch) { box.innerHTML = searchModeNote('smart', T('السيرفر مش متظبط.', 'The server address is not set.')); return; }
    be.smartSearch(query, {
      conv: conv,
      since: Date.now() - 14 * 24 * 3600 * 1000,
      lang: (window.NokvethI18n && window.NokvethI18n.lang() === 'en') ? 'en' : 'ar'
    }).then(function (res) {
      var hits = res.matches || [];
      if (!hits.length) {
        box.innerHTML = searchModeNote('smart') +
          '<div class="search-empty">' + T('مفيش رسالة بتجاوب على ده.', 'Nothing in the recent history answers that.') + '</div>';
        return;
      }
      box.innerHTML = searchModeNote('smart') + hits.map(function (m) {
        return '<button type="button" class="search-hit" data-id="' + esc(m.id) + '" data-place="' + (conv ? 'dm' : 'room') + '"' +
          (conv ? ' data-conv="' + esc(conv) + '" data-uid="' + esc(state.dm.uid || '') + '" data-name="' + esc(state.dm.name || '') + '"' : '') + '>' +
          '<span class="where">' + T('بالفهم', 'By meaning') + '</span>' +
          '<strong>' + esc(m.who || '') + '</strong>' +
          '<span>' + emojiHtml(snippet(m.text || '', 90)) + '</span>' +
          '<span class="why">' + esc(m.why || '') + '</span></button>';
      }).join('');
    }).catch(function (err) {
      var code = (err && (err.code || err.message)) || '';
      var why = (code === 'not_found' || code === 'ask_key_missing')
        ? T('البحث بالفهم محتاج تحديث على السيرفر لسه مش متنشر. البحث بالكلمات شغال دلوقتي.',
            'Smart search needs a server update that is not deployed yet. Keyword search works now.')
        : summaryErrorText(code);
      box.innerHTML = searchModeNote('smart') + '<div class="search-empty">' + esc(why) + '</div>';
    });
  }

  /* the word you searched for is marked in the row, so a flat list of
     sentences shows why each one is there. The text is escaped first and the
     escaped needle is marked, so markup can never come out of a message. */
  function markHit(text, q) {
    var safe = esc(String(text == null ? '' : text));
    var needle = esc(String(q == null ? '' : q).trim());
    if (!needle) return safe;
    var i = safe.toLowerCase().indexOf(needle.toLowerCase());
    if (i < 0) return safe;
    return safe.slice(0, i) + '<mark class="hl">' + safe.slice(i, i + needle.length) + '</mark>' +
      safe.slice(i + needle.length);
  }

  /* ---- the documents a press searches ----
   * Read once for the session, refreshed at most every ten minutes, matched in
   * memory. A search used to go back to the database on every 180ms typing
   * pause - up to six and a half thousand reads each time - which is what could
   * empty a day's quota in a minute. */
  var SEARCH_INDEX_MS = 10 * 60 * 1000;

  /* what is in memory, plus the room's live window, so a message that arrived
     a second ago is found without waiting for the index to be read again */
  function searchDocsNow() {
    var docs = state.searchDocs || [];
    var live = (state.backend.latestPage && state.backend.latestPage()) || [];
    if (!live.length) return docs;
    var known = {};
    docs.forEach(function (d) { if (d.place === 'room') known[d.id] = true; });
    var extra = live.filter(function (m) { return !known[m.id]; }).map(function (m) {
      var copy = {};
      for (var k in m) copy[k] = m[k];
      copy.place = 'room';
      return copy;
    });
    if (!extra.length) return docs;
    var merged = docs.concat(extra);
    /* concat builds a new array, and the flag that says a read failed lives on
       the array itself: carry it over or a partial index reads as a complete
       one and an empty answer stops saying it may be short */
    if (docs.partial) merged.partial = true;
    return merged;
  }

  function searchHits(query) {
    var stale = state.searchDocs && (Date.now() - (state.searchDocsAt || 0)) > SEARCH_INDEX_MS;
    if (!state.searchDocs || stale) {
      if (!state.searchDocsJob) {
        state.searchDocsJob = state.backend.searchIndex({ room: 500, threads: 10, perThread: 100 })
          .then(function (docs) {
            state.searchDocs = docs || [];
            state.searchDocsAt = Date.now();
            state.searchDocsJob = null;
            return state.searchDocs;
          })
          .catch(function (err) { state.searchDocsJob = null; throw err; });
      }
      return state.searchDocsJob.then(function () {
        return state.backend.matchIndex(searchDocsNow(), query);
      });
    }
    try { return Promise.resolve(state.backend.matchIndex(searchDocsNow(), query)); }
    catch (e) { return Promise.reject(e); }
  }

  /* the button says it is working while the one fetch is out, and it will not
     start a second one however hard it is pressed */
  function paintSearchGo(busy) {
    var btn = $('#searchGo');
    if (!btn) return;
    btn.disabled = !!busy;
    btn.textContent = busy ? T('بيدوّر…', 'Searching…') : T('ابحث', 'Search');
  }

  /* Nothing happens while he types. A search is a press - the button in the
     field, or Enter - and it reads once. */
  function runSearch(query) {
    var box = $('#searchResults');
    var q = String(query == null ? '' : query).trim();
    if (!q) {
      state.searchHits = [];
      state.searchShown = 0;
      state.searchQuery = '';
      box.innerHTML = '';
      return;
    }
    if (state.searchBusy) return;
    if (searchMode() === 'smart') return runSmartSearch(q);
    state.searchBusy = true;
    state.searchQuery = q;
    paintSearchGo(true);
    box.innerHTML = '<div class="search-empty">' + T('بندوّر…', 'Searching…') + '</div>';
    searchHits(q).then(function (hits) {
      state.searchBusy = false;
      paintSearchGo(false);
      state.searchHits = hits || [];
      state.searchShown = SEARCH_PAGE;
      paintSearchHits();
    }).catch(function () {
      state.searchBusy = false;
      paintSearchGo(false);
      state.searchHits = [];
      state.searchShown = 0;
      /* the read failed. "No messages match" is a different sentence, and it
         must not be used to cover for a read that never happened. */
      box.innerHTML = '<div class="search-empty">' + T('البحث ماعرفش يقرا الروم دلوقتي. دي مش نتيجة فاضية — جرّب تاني.',
        'The search could not read the room just now. That is not an empty result — try again.') + '</div>';
    });
  }

  /* the list itself: five at a time, newest first, and one control under it
     that is only there while there is more to show */
  function paintSearchHits() {
    var box = $('#searchResults');
    var hits = state.searchHits || [];
    var q = state.searchQuery;
    if (!hits.length) {
      box.innerHTML = searchModeNote('words') + '<div class="search-empty">' + T('مفيش رسالة فيها «', 'No messages match “') + esc(q) + T('».', '”.') + '</div>';
      return;
    }
    var partialNote = hits.partial
      ? '<div class="search-empty">' + T('فيه أماكن ماعرفناش نقراها دلوقتي، فالقايمة دي ممكن تكون ناقصة.',
          'Some places could not be read just now, so this list may be short.') + '</div>'
      : '';
    var shown = hits.slice(0, state.searchShown);
    var more = hits.length > shown.length;
    box.innerHTML = searchModeNote('words') + partialNote + shown.map(function (m) {
      var where = m.place === 'dm' ? (m.otherName || T('خاص', 'Private chat')) : T('الروم العام', 'Public room');
      return '<button type="button" class="search-hit" data-id="' + esc(m.id) + '" data-place="' + esc(m.place || 'room') + '"' +
        (m.place === 'dm' ? ' data-conv="' + esc(m.conv) + '" data-uid="' + esc(m.otherUid) + '" data-name="' + esc(m.otherName || '') + '"' : '') + '>' +
        '<span class="where">' + esc(where) + '</span>' +
        '<strong>' + esc(m.author) + '</strong>' +
        '<span>' + emojiMarkup(markHit(snippet(m.text || '[' + (m.media ? m.media.kind : 'message') + ']', 90), q)) + '</span>' +
        '<span class="t">' + esc(formatTime(m.createdAt)) + '</span></button>';
    }).join('') + (more
      ? '<div class="load-older"><button type="button" id="searchMore">' + T('اظهار مزيد', 'Show more') + '</button></div>'
      : (state.searchShown > SEARCH_PAGE
        ? '<div class="search-empty">' + T('دي كل النتايج.', 'That is everything found.') + '</div>'
        : ''));
    var moreBtn = box.querySelector('#searchMore');
    if (moreBtn) moreBtn.addEventListener('click', function () { showMoreHits(); });
  }

  /* the rest of the list is already in memory: this press reads nothing */
  function showMoreHits() {
    state.searchShown += SEARCH_PAGE;
    paintSearchHits();
  }

  /* ---------------- admin ---------------- */

  function loadPinned() {
    if (!state.backend.getPinned) return;
    state.backend.getPinned().catch(function () { return null; }).then(function (pin) {
      state.pinned = pin;
      renderPinned();
    });
  }

  /* The bar that used to sit above the room is gone: an announcement is a
     card in the flow now, drawn by renderMessages at the time it was sent.
     The device flag that hid the old bar is cleared once, so a member who
     dismissed an announcement under the old behaviour does not carry a
     dismissal that would hide the new card. Nothing else reads it. */
  function forgetAnnounceBar() {
    try { localStorage.removeItem('nokveth.announce.seen'); } catch (e) {}
  }

  /* the one pin the site used to have moves into the list the first time
     anybody opens the page; the old document is left exactly where it is */
  function migrateOldPin() {
    if (state.pinMigrated || !state.backend.setPinItem) return;
    if ((state.pinnedItems || []).length) return;
    var p = state.pinned;
    if (!p || !p.messageId) return;
    state.pinMigrated = true;
    state.backend.setPinItem({
      messageId: p.messageId,
      author: p.author,
      text: p.text,
      kind: p.kind || 'text'
    }).catch(function () { state.pinMigrated = false; });
  }

  /* the pin nearest the place the person is standing: the row closest to the
     top edge of the conversation, above it or below it, whichever is nearer */
  function pinNearest() {
    var items = state.pinnedItems || [];
    if (!items.length) return null;
    var list = $('#messageList');
    var sc = $('#messages');
    var last = { item: items[items.length - 1], idx: items.length - 1, total: items.length };
    if (!list || !sc) return last;
    var top = sc.getBoundingClientRect().top;
    var found = [];
    for (var i = 0; i < items.length; i++) {
      var id = String(items[i].messageId || '').replace(/"/g, '');
      var el = null;
      try {
        el = list.querySelector('[data-id="' + id + '"]') ||
             list.querySelector('[data-id="ann-' + id + '"]');
      } catch (e) { el = null; }
      if (!el) continue;
      var r = el.getBoundingClientRect();
      found.push({ item: items[i], top: r.top, bottom: r.bottom });
    }
    if (!found.length) return last;
    /* the conversation's own order, so the counter counts down the page and not
       the order the pins were made in */
    found.sort(function (a, b) { return a.top - b.top; });
    var best = found[0], bestD = Infinity, bestI = 0;
    for (var j = 0; j < found.length; j++) {
      var d = found[j].bottom < top ? (top - found[j].bottom)
            : (found[j].top > top ? (found[j].top - top) : 0);
      if (d < bestD) { bestD = d; best = found[j]; bestI = j; }
    }
    return { item: best.item, idx: bestI, total: found.length };
  }

  function renderPinned() {
    var bar = $('#pinnedBar');
    if (!bar) return;
    migrateOldPin();
    var items = state.pinnedItems || [];
    var pick = pinNearest();
    var live = !!(pick && pick.item && pick.item.messageId);
    state.pinShown = live ? pick.item : null;
    /* 246 - the card's own pin button reads the same state as the bar */
    Array.prototype.slice.call(document.querySelectorAll('.ann-pin')).forEach(function (b) {
      var annId = b.getAttribute('data-ann');
      var on = items.some(function (it) { return it.kind === 'announcement' && it.messageId === annId; });
      b.classList.toggle('on', on);
      var words = on
        ? T('شيل التثبيت', 'Unpin this announcement')
        : T('ثبّت الإعلان في كل الروم', 'Pin this announcement in every room');
      b.title = words;
      b.setAttribute('aria-label', words);
    });
    if (!live) { bar.hidden = true; return; }
    bar.hidden = false;
    $('#pinText').innerHTML = emojiHtml((pick.item.author ? pick.item.author + ': ' : '') + (pick.item.text || '[' + (pick.item.kind || 'message') + ']'));
    var cnt = $('#pinCount');
    if (cnt) {
      cnt.hidden = pick.total < 2;
      cnt.textContent = (pick.idx + 1) + '/' + pick.total;
    }
    $('#pinUnpin').hidden = !(state.me && state.me.admin);
  }

  /* the bar follows the scroll: whichever pin is nearest changes with the place
     the person is standing, and the bar redraws only when the pin it shows does */
  var pinScrollQueued = false;
  function pinOnScroll() {
    if (pinScrollQueued) return;
    pinScrollQueued = true;
    requestAnimationFrame(function () {
      pinScrollQueued = false;
      var pick = pinNearest();
      var now = pick && pick.item ? pick.item.messageId : null;
      var shown = state.pinShown ? state.pinShown.messageId : null;
      if (now !== shown) renderPinned();
    });
  }

  /* repaint the admin panel in place when the data under it changes */
  function paintAdminPanel() {
    var box = $('#adminAccounts');
    if (!box) return;
    var rows = state.accounts.filter(function (acc) { return !same(acc.name, OWNER); });
    box.innerHTML = rows.map(function (acc) {
      return '<div class="admin-acc" style="display:flex;align-items:center;justify-content:space-between;gap:8px;margin-bottom:6px">' +
        '<span>' + esc(acc.name) + '</span>' +
        '<span style="display:flex;align-items:center;gap:8px">' +
        '<label class="calls-switch" title="Allow calls for this account">' +
        '<input type="checkbox" data-calls-uid="' + esc(acc.uid) + '"' + (acc.callsEnabled ? ' checked' : '') + '> Calls</label>' +
        '<button type="button" class="btn danger" data-rm-uid="' + esc(acc.uid) + '" data-rm-name="' + esc(acc.name) + '" style="width:auto;padding:0 12px;height:32px">Remove</button>' +
        '</span></div>';
    }).join('') || '<p class="hint">No other accounts.</p>';
    paintAdminConvs();
    paintAdminCalls();
  }

  function paintAdminConvs() {
    var box = $('#adminConvs');
    if (!box || !state.backend.listAllConversations) return;
    state.backend.listAllConversations().then(function (list) {
      if (!$('#adminConvs')) return;
      box.innerHTML = list.map(function (c) {
        var who = (c.names || []).join('  -  ') || (c.members || []).join('  -  ');
        return '<button type="button" class="btn ghost admin-conv" data-conv="' + esc(c.id) + '" data-who="' + esc(who) + '"' +
          ' style="width:100%;justify-content:space-between;margin-bottom:6px">' +
          '<span>' + esc(who) + '</span><span class="hint">' + esc((c.lastText || '').slice(0, 40)) + '</span></button>';
      }).join('') || '<p class="hint">No private chats yet.</p>';
    }).catch(function () {});
  }

  /* the owner's window on calls in progress. Reading it leaves no trace in the
     call: nothing is written, nobody is told. */
  function paintAdminCalls() {
    var box = $('#adminCalls');
    if (!box || !state.backend.watchActiveCalls) return;
    if (state.adminCallsUnsub) { try { state.adminCallsUnsub(); } catch (e) {} }
    state.adminCallsUnsub = state.backend.watchActiveCalls(function (list) {
      if (!$('#adminCalls')) {
        if (state.adminCallsUnsub) { try { state.adminCallsUnsub(); } catch (e) {} state.adminCallsUnsub = null; }
        return;
      }
      /* the same rule as the room's strip: a call nobody is in is not a call,
         so it is not listed and it cannot be listened to */
      var calls = (list || []).filter(function (c) {
        return c && (c.members || []).filter(Boolean).length;
      });
      state.liveCalls = calls;
      $('#adminCalls').innerHTML = calls.map(function (c) {
        var names = (c.names || []).filter(Boolean);
        var inThere = (c.members || []).filter(Boolean).length;
        var who = names.length ? names.join('  /  ')
          : (inThere === 1 ? 'One member' : inThere + ' members');
        return '<div class="admin-acc" style="display:flex;align-items:center;justify-content:space-between;gap:8px;margin-bottom:6px">' +
          '<span>' + esc(who) + '</span>' +
          '<span style="display:flex;gap:6px">' +
          '<button type="button" class="btn ghost" data-listen="' + esc(c.id) + '" style="width:auto;padding:0 12px;height:32px">Listen</button>' +
          '</span></div>';
      }).join('') || '<p class="hint">No calls in progress.</p>';
    });
  }

  function openAdmin() {
    if (!state.me || !state.me.admin) return;
    var admin = state.admin || { blockedWords: [], blockedIps: [] };
    var root = $('#modalRoot');
    root.innerHTML =
      '<div class="modal-scrim" id="adminScrim"><div class="modal">' +
      '<div class="modal-head"><h3>Admin panel</h3><button class="icon-btn" id="adminClose" aria-label="' + T('إغلاق', 'Close') + '">✕</button></div>' +
      '<div class="modal-body">' +
      '<div class="field"><label for="wordsInput">Blocked words</label>' +
      '<textarea id="wordsInput" placeholder="one word per line">' + esc((admin.blockedWords || []).join('\n')) + '</textarea>' +
      '<p>Any message containing one of these is refused before it is sent.</p></div>' +
      '<div class="field"><label for="ipInput">Blocked devices / IPs</label>' +
      '<div style="display:flex;gap:8px"><input id="ipInput" placeholder="e.g. 41.32.118.7"><button type="button" class="btn ghost" id="ipAdd" style="width:auto;padding:0 14px">Block</button></div>' +
      '<div class="chips" id="ipChips"></div>' +
      '<p id="ipNote"></p></div>' +
      '<div class="field"><label>Accounts</label>' +
      '<div id="adminAccounts"><p class="hint">Loading…</p></div>' +
      '<p>Removing an account deletes its private chats and keeps its room messages, labelled "Deleted account". The name stays reserved.</p></div>' +
      '<div class="field"><label>Calls in progress</label>' +
      '<div id="adminCalls"><p class="hint">Loading...</p></div>' +
      '<p>Listen without appearing: no microphone, no name, nothing written into the call.</p></div>' +
      '<div class="field"><label>Private chats</label>' +
      '<div id="adminConvs"><p class="hint">Loading…</p></div>' +
      '<p>Read-only. Opening one writes nothing: no receipt, no presence, no typing flag.</p></div>' +
      '<div class="danger-note">To delete a message: hover it and press the bin. The owner can delete any message, members can delete their own.</div>' +
      '<div class="field" style="margin-top:16px"><label>Clear the room</label>' +
      '<button type="button" class="btn danger" id="clearRoom" style="width:auto;padding:0 16px;height:38px">Delete every message</button>' +
      '<p>Empties the room for everyone. Accounts and stickers stay.</p></div>' +
      '</div>' +
      '<div class="modal-foot"><button type="button" class="btn ghost" id="adminCancel">Close</button>' +
      '<button type="button" class="btn primary" id="adminSave">Save changes</button></div>' +
      '</div></div>';

    var ips = (admin.blockedIps || []).slice();
    function paintIps() {
      $('#ipChips').innerHTML = ips.map(function (ip, i) {
        return '<span class="chip">' + esc(ip) + '<button type="button" data-i="' + i + '">✕</button></span>';
      }).join('');
    }
    paintIps();

    $('#ipNote').textContent = 'Firestore cannot see a visitor IP address. Real IP blocking needs a Cloud Function (Blaze plan); until that exists, this list is stored and shown but does not block anyone yet.';

    $('#ipChips').addEventListener('click', function (ev) {
      var btn = ev.target.closest('[data-i]');
      if (!btn) return;
      ips.splice(Number(btn.getAttribute('data-i')), 1);
      paintIps();
    });
    $('#ipAdd').addEventListener('click', function () {
      var value = $('#ipInput').value.trim();
      if (!value) return;
      if (ips.indexOf(value) === -1) ips.push(value);
      $('#ipInput').value = '';
      paintIps();
    });
    $('#adminSave').addEventListener('click', function () {
      var words = $('#wordsInput').value.split('\n').map(function (w) { return w.trim(); }).filter(Boolean);
      state.backend.saveAdmin({ blockedWords: words, blockedIps: ips }).then(function (saved) {
        state.admin = saved;
        closeModal();
        toast(T('إعدادات الأدمن اتحفظت.', 'Admin settings saved.'));
      });
    });
    $('#clearRoom').addEventListener('click', function () {
      if (!confirm(window.NokvethI18n.t('room.clearConfirm'))) return;
      var btn = $('#clearRoom');
      btn.disabled = true;
      btn.textContent = 'Clearing…';
      state.backend.clearRoom().then(function (count) {
        closeModal();
        toast(ar() ? 'الروم اتفضّى — ' + count + ' رسالة اتمسحت.'
          : 'Room cleared — ' + count + ' messages deleted.');
      }).catch(function (err) {
        btn.disabled = false;
        btn.textContent = 'Delete every message';
        toast(esc(friendlyError(err) || T('مش قادر أفضّي الروم.', 'Could not clear the room.')));
      });
    });
    $('#adminClose').addEventListener('click', closeModal);
    $('#adminCalls').addEventListener('click', function (ev) {
      var btn = ev.target.closest('[data-listen]');
      if (!btn || !window.NokvethCalls) return;
      var callId = btn.getAttribute('data-listen');
      var call = (state.liveCalls || []).filter(function (c) { return c.id === callId; })[0];
      if (!call) return;
      closeModal();
      window.NokvethCalls.observe(callId, call.members || [], call.names || [], call.kind);
    });
    paintAdminPanel();
    $('#adminAccounts').addEventListener('change', function (ev) {
      var box = ev.target.closest('[data-calls-uid]');
      if (!box) return;
      var uid = box.getAttribute('data-calls-uid');
      var on = box.checked;
      box.disabled = true;
      /* the same door as the other twelve switches: it writes perms.calls and
         marks it as set by hand, so a later plan save cannot quietly undo it */
      state.backend.setPermission(uid, 'calls', on).then(function () {
        box.disabled = false;
        toast(on ? T('المكالمات اتفتحت للحساب ده.', 'Calls allowed for that account.') : T('المكالمات اتقفلت للحساب ده.', 'Calls turned off for that account.'));
        refreshAccounts();
      }).catch(function (err) {
        box.checked = !on;
        box.disabled = false;
        toast(esc(friendlyError(err) || T('مش قادر أغيّر ده.', 'Could not change that.')));
      });
    });
    $('#adminAccounts').addEventListener('click', function (ev) {
      var btn = ev.target.closest('[data-rm-uid]');
      if (!btn) return;
      var nm = btn.getAttribute('data-rm-name');
      if (!confirm(window.NokvethI18n.t('owner.removeConfirm', { name: nm }))) return;
      btn.disabled = true;
      state.backend.ownerRemoveAccount(btn.getAttribute('data-rm-uid'), nm).then(function () {
        toast(esc(ar() ? nm + ' اتشال.' : nm + ' was removed.'));
        return refreshAccounts();
      }).then(function () {
        renderMessages({ keepScroll: true });
        closeModal();
      }).catch(function (err) {
        btn.disabled = false;
        toast(esc(friendlyError(err) || T('مش قادر أشيل الحساب ده.', 'Could not remove that account.')));
      });
    });
    $('#adminConvs').addEventListener('click', function (ev) {
      var row = ev.target.closest('.admin-conv');
      if (!row) return;
      var conv = row.getAttribute('data-conv');
      var who = row.getAttribute('data-who');
      closeModal();
      openDM('', who, { convId: conv, readOnly: true });
    });

    $('#adminCancel').addEventListener('click', closeModal);
    $('#adminScrim').addEventListener('click', function (ev) {
      if (ev.target.id === 'adminScrim') closeModal();
    });
  }

  function openProfile() {
    try {
      profileModal();
    } catch (err) {
      try { if (window.console && console.error) console.error(err); } catch (e) {}
      toast(T('مش قادر أفتح ملفك دلوقتي. جرّب تاني.', 'Could not open your profile just now. Try again.'));
    }
  }

  function profileModal() {
    /* the screen needs the account it belongs to. It used to return here
       without a word, which reads exactly like a broken button: one line
       saying the account is not ready yet is the difference */
    if (!state.me) {
      toast(T('الحساب لسه بيحمّل. جرّب تاني بعد لحظة.', 'Your account is still loading. Try again in a moment.'));
      return;
    }
    if (state.me.guest) { toast(T('حساب الضيف مفيش فيه إعدادات.', 'A guest account has no settings.')); return; }
    var acct = state.accounts.filter(function (a) { return same(a.name, state.me.name); })[0] || {};
    var root = $('#modalRoot');
    root.innerHTML =
      '<div class="modal-scrim" id="profScrim"><div class="modal">' +
      '<div class="modal-head"><h3>' + T('ملفي', 'My profile') + '</h3><button class="icon-btn" id="profClose" aria-label="' + T('اقفل', 'Close') + '">✕</button></div>' +
      '<div class="modal-body">' +
      '<div class="profile-top">' + avatarTag(state.me.name) +
      '<div><strong>' + esc(state.me.name) + '</strong><span>' + T('الاسم مبيتغيرش.', 'Names cannot be changed.') + '</span></div></div>' +
      '<div class="field' + (planAllows('profile', 'pro') ? '' : ' locked') + '" style="margin-top:14px"' +
      (planAllows('profile', 'pro') ? '' : ' data-lock="Pro"') + '><label>' + T('صورة البروفايل', 'Profile picture') + '</label>' +
      '<div class="profile-actions"><button type="button" class="btn ghost" id="pickPhoto" style="width:auto;padding:0 14px;height:36px">' + T('اختار صورة', 'Choose a picture') + '</button>' +
      (acct.photoURL ? '<button type="button" class="btn ghost" id="clearPhoto" style="width:auto;padding:0 14px;height:36px">' + T('شيلها', 'Remove') + '</button>' : '') +
      '</div><p>' + T('الصورة بتترفع وبتظهر جنب رسايلك.', 'The picture is uploaded and shown next to your messages.') + '</p></div>' +
      '<div class="field' + (planAllows('profile', 'pro') ? '' : ' locked') + '"' +
      (planAllows('profile', 'pro') ? '' : ' data-lock="Pro"') + '><label>' + T('لون الرسايل', 'Message colour') + '</label>' +
      '<div class="swatches" id="swatches"></div>' +
      '<p>' + T('رسايلك بتطلع باللون ده. لون واحد لكل حساب، والأحمر للمالك.',
        'Your messages appear in this colour. One colour per account, and red is the owner\'s.') + '</p></div>' +
      '<div class="field"><label>' + window.NokvethI18n.t('lang.label') + '</label>' +
      '<div class="lang-row">' +
      '<button type="button" class="btn ghost lang-btn' + (window.NokvethI18n.lang() === 'ar' ? ' on' : '') + '" data-lang="ar">عربي</button>' +
      '<button type="button" class="btn ghost lang-btn' + (window.NokvethI18n.lang() === 'en' ? ' on' : '') + '" data-lang="en">English</button>' +
      '</div></div>' +
      '<div class="field"><label>' + T('تغيير الباسورد', 'Change password') + '</label>' +
      '<input id="oldPass" type="password" placeholder="' + T('الباسورد الحالي', 'Current password') + '" autocomplete="current-password">' +
      '<input id="newPass" type="password" placeholder="' + T('الباسورد الجديد (٦ حروف على الأقل)', 'New password (6+ characters)') + '" autocomplete="new-password" style="margin-top:8px">' +
      '<button type="button" class="btn ghost" id="changePass" style="width:auto;padding:0 14px;height:36px;margin-top:8px">' + T('حدّث الباسورد', 'Update password') + '</button></div>' +
      '</div>' +
      '<div class="modal-foot"><button type="button" class="btn primary" id="profDone">' + T('تمام', 'Done') + '</button></div>' +
      '</div></div>';

    function close() { $('#modalRoot').innerHTML = ''; }
    root.querySelectorAll('[data-lang]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        var pick = btn.getAttribute('data-lang');
        window.NokvethI18n.setLang(pick);
        try { localStorage.setItem('nokveth.lang', pick); } catch (e) {}
        window.NokvethI18n.paint();
        if (state.backend.setLanguage) {
          state.backend.setLanguage(pick).catch(function () {});
        }
        root.querySelectorAll('[data-lang]').forEach(function (b) {
          b.classList.toggle('on', b.getAttribute('data-lang') === pick);
        });
        /* the switch repaints the whole page in place: no reload, so a
           conversation being read is never interrupted */
        document.title = 'Nokveth Chat';
        renderMessages({ keepScroll: true });
        if (state.dm.open) renderDM();
        renderPresence(state.online);
        renderThreads(state.threads);
        renderRoomsSide();
        paintAdminPanel();
        /* the screen the switch was made on is rebuilt, not just repainted:
           its labels are written once, at build time, in the old language */
        profileModal();
        toast(window.NokvethI18n.t('lang.saved'));
      });
    });
    $('#profClose').addEventListener('click', close);
    $('#profDone').addEventListener('click', close);
    $('#profScrim').addEventListener('click', function (ev) { if (ev.target.id === 'profScrim') close(); });

    attachEyes(root);
    $('#pickPhoto').addEventListener('click', function () {
      if (!planAllows('profile', 'pro')) return lockToast('pro');
      var picker = $('#filePicker');
      picker.value = '';
      state.pickerMode = 'photo';
      picker.accept = 'image/*';
      picker.click();
    });
    function renderSwatches() {
      var box = $('#swatches');
      if (!box) return;
      var mine = (colourOf(state.me.name) || '').toLowerCase();
      var taken = {};
      state.accounts.forEach(function (acc) {
        if (acc.colour && !same(acc.name, state.me.name)) taken[acc.colour.toLowerCase()] = acc.name;
      });
      var list = [state.backend.ownerColour].concat(state.backend.colours || []);
      box.innerHTML = list.map(function (c) {
        var key = String(c).toLowerCase();
        var isMine = key === mine;
        var by = taken[key];
        var ownerOnly = key === String(state.backend.ownerColour).toLowerCase() && !state.me.admin;
        var off = (by && !isMine) || ownerOnly;
        var tip = isMine ? T('لونك', 'Your colour')
          : by ? T('مستخدم عند ', 'Used by ') + by
          : ownerOnly ? T('لون المالك', 'The owner\'s colour')
          : T('فاضي', 'Free');
        return '<button type="button" class="swatch' + (isMine ? ' on' : '') + (off ? ' off' : '') + '"' +
          ' data-colour="' + esc(key) + '"' + (off ? ' disabled' : '') +
          ' style="background:' + esc(key) + '" title="' + esc(tip) + '" aria-label="' + esc(tip) + '"></button>';
      }).join('');
    }
    renderSwatches();
    $('#swatches').addEventListener('click', function (ev) {
      if (!planAllows('profile', 'pro')) return lockToast('pro');
      var btn = ev.target.closest('.swatch');
      if (!btn || btn.disabled) return;
      var colour = btn.getAttribute('data-colour');
      btn.disabled = true;
      state.backend.setColour(colour).then(function () {
        return refreshAccounts();
      }).then(function () {
        renderSwatches();
        renderMessages({ keepScroll: true });
        toast(T('اللون اتغيّر.', 'Colour updated.'));
      }).catch(function (err) {
        var msg = err && err.code === 'permission-denied'
          ? T('تغيير اللون مش متفعّل على الموقع ده لسه.', 'Colour changes are not switched on for this site yet.')
          : (friendlyError(err) || T('مش قادر أغيّر اللون.', 'Could not change the colour.'));
        toast(esc(msg));
        renderSwatches();
      });
    });

    if ($('#clearPhoto')) {
      $('#clearPhoto').addEventListener('click', function () {
        state.backend.updateProfile({ photoURL: '' }).then(function () {
          return refreshAccounts();
        }).then(function () { close(); toast(T('الصورة اتشالت.', 'Picture removed.')); })
          .catch(function (err) { toast(esc(friendlyError(err) || T('مش قادر أحدّث البروفايل.', 'Could not update the profile.'))); });
      });
    }
    $('#changePass').addEventListener('click', function () {
      var current = $('#oldPass').value;
      var next = $('#newPass').value;
      if (next.length < 6) return toast(T('الباسورد الجديد لازم 6 حروف أو أكتر.', 'The new password needs 6 characters or more.'));
      $('#changePass').disabled = true;
      state.backend.changePassword(current, next).then(function () {
        close();
        toast(T('الباسورد اتغيّر.', 'Password updated.'));
      }).catch(function (err) {
        $('#changePass').disabled = false;
        toast(esc(err && err.code === 'auth/wrong-password' ? T('الباسورد الحالي مش صح.', 'The current password is not right.') : (friendlyError(err) || T('مش قادر أغيّر الباسورد.', 'Could not change the password.'))));
      });
    });
  }

  function openDeleteAccount() {
    if (!state.me) return;
    /* the owner account is the site: no modal, no password prompt, nothing */
    if (state.me.admin) { toast(T('حساب المالك ميتمسحش من التطبيق.', 'The owner account cannot be deleted from the app.')); return; }
    if (state.me.guest) { toast(T('حساب الضيف بيقفله المالك، مش من هنا.', 'A guest account is closed by the owner, not from here.')); return; }
    var root = $('#modalRoot');
    root.innerHTML =
      '<div class="modal-scrim" id="delScrim"><div class="modal">' +
      '<div class="modal-head"><h3>' + T('امسح حسابي', 'Delete my account') + '</h3><button class="icon-btn" id="delClose" aria-label="' + T('اقفل', 'Close') + '">✕</button></div>' +
      '<div class="modal-body">' +
      '<p class="hint">' + T('ده بيمسح <strong>' + esc(state.me.name) + '</strong> خالص: رسايلك في الروم، والستيكرات بتاعتك، والاسم نفسه، واللي ممكن حد تاني ياخده. ومش هينفع ترجعها.',
        'This removes <strong>' + esc(state.me.name) + '</strong> for good: your messages in the room, your stickers, and the name itself, which becomes free for someone else to take. It cannot be undone.') + '</p>' +
      '<div class="field"><label for="delPass">' + T('اكتب الباسورد بتاعك للتأكيد', 'Type your password to confirm') + '</label>' +
      '<input id="delPass" type="password" autocomplete="current-password" placeholder="' + T('الباسورد', 'Password') + '"></div>' +
      '</div>' +
      '<div class="modal-foot"><button type="button" class="btn ghost" id="delCancel">' + T('سيب حسابي', 'Keep my account') + '</button>' +
      '<button type="button" class="btn danger" id="delConfirm">' + T('امسح خالص', 'Delete forever') + '</button></div>' +
      '</div></div>';

    attachEyes(root);
    $('#delClose').addEventListener('click', closeModal);
    $('#delCancel').addEventListener('click', closeModal);
    $('#delScrim').addEventListener('click', function (ev) { if (ev.target.id === 'delScrim') closeModal(); });
    $('#delConfirm').addEventListener('click', function () {
      var password = $('#delPass').value;
      if (!password) { $('#delPass').focus(); return; }
      $('#delConfirm').disabled = true;
      $('#delConfirm').textContent = T('بيمسح…', 'Deleting…');
      state.backend.deleteAccount(password).then(function () {
        resetToAuth('Your account was deleted.');
      }).catch(function (err) {
        $('#delConfirm').disabled = false;
        $('#delConfirm').textContent = T('امسح خالص', 'Delete forever');
        toast(esc(err && err.code === 'auth/wrong-password' ? T('الباسورد ده مش صح.', 'That password is not right.') : (friendlyError(err) || T('مش قادر أمسح الحساب.', 'Could not delete the account.'))));
      });
    });
  }

  function closeModal() {
    if (state.adminCallsUnsub) {
      try { state.adminCallsUnsub(); } catch (e) {}
      state.adminCallsUnsub = null;
    }
    state.liveCalls = [];
    $('#modalRoot').innerHTML = '';
  }

  /* ---------------- wiring ---------------- */

  /* the sidebar on a wide screen: one button folds it away so the room takes
     the whole width, and the choice is remembered */
  function paintSidebar() {
    var folded = document.body.classList.contains('side-collapsed');
    var btn = $('#sideToggle');
    if (btn) {
      btn.setAttribute('aria-expanded', folded ? 'false' : 'true');
      var label = folded ? 'Show the sidebar' : 'Hide the sidebar';
      btn.title = label;
      btn.setAttribute('aria-label', label);
    }
  }

  function wireSidebar() {
    var btn = $('#sideToggle');
    if (!btn) return;
    try {
      if (localStorage.getItem('nokveth.sidebar') === 'folded') document.body.classList.add('side-collapsed');
    } catch (e) {}
    paintSidebar();
    btn.addEventListener('click', function () {
      var folded = document.body.classList.toggle('side-collapsed');
      try { localStorage.setItem('nokveth.sidebar', folded ? 'folded' : 'open'); } catch (e) {}
      paintSidebar();
    });
    document.addEventListener('keydown', function (ev) {
      if (ev.key === '[' && !/input|textarea/i.test((ev.target && ev.target.tagName) || '')) {
        ev.preventDefault();
        btn.click();
      }
    });
  }

  /* ------------------------------------------------------------------ palette
     Ctrl+K (or the button in the header) opens one box that searches the
     room, the private chats, the people and the rooms at once. Everything it
     needs is already in memory, so it answers as fast as the person types. */
  var paletteState = { open: false, items: [], active: 0, timer: null };

  function paletteUpsell() {
    var root = $('#modalRoot');
    if (!root) return;
    root.innerHTML =
      '<div class="modal-scrim" id="palScrim"><div class="modal">' +
      '<div class="modal-head"><h3>Quick search is in the Pro plan</h3>' +
      '<button class="icon-btn" id="palClose" aria-label="' + T('إغلاق', 'Close') + '">\u2715</button></div>' +
      '<div class="modal-body"><p class="hint">One box for every message, person and room, on Ctrl+K. It comes with Pro, along with rooms, whispers and the site themes.</p></div>' +
      '<div class="modal-foot"><button type="button" class="btn ghost" id="palLater">Not now</button>' +
      '<button type="button" class="btn primary" id="palAsk">Ask for Pro</button></div>' +
      '</div></div>';
    var close = function () { root.innerHTML = ''; };
    var c1 = $('#palClose'); if (c1) c1.addEventListener('click', close);
    var c2 = $('#palLater'); if (c2) c2.addEventListener('click', close);
    var c3 = $('#palScrim'); if (c3) c3.addEventListener('click', function (ev) { if (ev.target.id === 'palScrim') close(); });
    var ask = $('#palAsk');
    if (ask) ask.addEventListener('click', function () { close(); askOwnerForPlan('pro'); });
  }

  function paletteOpen() {
    var box = $('#palette');
    if (!box) return;
    if (!planAllows('palette', 'pro')) return paletteUpsell();
    paletteState.open = true;
    box.hidden = false;
    var input = $('#paletteInput');
    if (input) { input.value = ''; input.focus(); }
    paletteRender('');
  }

  function paletteClose() {
    var box = $('#palette');
    if (!box) return;
    paletteState.open = false;
    box.hidden = true;
    paletteState.items = [];
    paletteState.active = 0;
  }

  function paletteResults(query) {
    var q = String(query || '').trim().toLowerCase();
    var out = [];
    var seen = {};
    var push = function (item) {
      if (!item || seen[item.key]) return;
      seen[item.key] = true;
      out.push(item);
    };
    (state.accounts || []).forEach(function (a) {
      if (!a || !a.name) return;
      if (q && a.name.toLowerCase().indexOf(q) === -1) return;
      push({ key: 'p:' + a.uid, kind: 'person', title: a.name, sub: 'Open the private chat',
        run: function () { paletteClose(); openDM(a.uid, a.name); } });
    });
    (state.rooms || []).forEach(function (r) {
      if (!r || !r.name) return;
      if (q && r.name.toLowerCase().indexOf(q) === -1) return;
      push({ key: 'r:' + r.id, kind: 'room', title: r.name, sub: 'Open the room',
        run: function () { paletteClose(); openRoomView(r.id); } });
    });
    var scan = function (list, where) {
      (list || []).slice(-400).reverse().forEach(function (m) {
        if (!m || m.deleted) return;
        var text = m.text || (m.media ? '[' + m.media.kind + ']' : '');
        if (!text) return;
        if (q && (m.author + ' ' + text).toLowerCase().indexOf(q) === -1) return;
        push({ key: 'm:' + where + ':' + m.id, kind: 'message', title: text.slice(0, 90),
          sub: m.author + ' · ' + formatTime(m.createdAt),
          run: function () { paletteClose(); paletteGoTo(m, where); } });
      });
    };
    scan(state.messages, 'room');
    if (state.dm.open) scan(state.dm.messages, 'dm');
    return out.slice(0, 40);
  }

  function paletteGoTo(msg, where) {
    if (where === 'dm' && !state.dm.open) return;
    if (where === 'room' && (state.dm.open || state.room.open)) {
      closeDM();
    }
    setTimeout(function () {
      var el = document.querySelector('article.msg[data-id="' + msg.id + '"]');
      if (!el) return toast(T('الرسالة دي مش على الشاشة دلوقتي.', 'That message is not on the screen right now.'));
      el.scrollIntoView({ block: 'center', behavior: 'smooth' });
      el.classList.add('flash');
      setTimeout(function () { el.classList.remove('flash'); }, 1800);
    }, 180);
  }

  function paletteRender(query) {
    var list = $('#paletteList');
    if (!list) return;
    paletteState.items = paletteResults(query);
    paletteState.active = 0;
    if (!paletteState.items.length) {
      list.innerHTML = '<div class="palette-empty">' + esc(window.NokvethI18n.t('palette.none')) + '</div>';
      return;
    }
    list.innerHTML = paletteState.items.map(function (it, i) {
      return '<button type="button" class="palette-item' + (i === 0 ? ' active' : '') + '" data-i="' + i + '">' +
        '<span class="palette-kind">' + (it.kind === 'person' ? 'P' : it.kind === 'room' ? 'R' : 'M') + '</span>' +
        '<span class="palette-text"><strong>' + emojiHtml(it.title) + '</strong><span>' + esc(it.sub) + '</span></span>' +
        '</button>';
    }).join('');
    list.querySelectorAll('[data-i]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        var it = paletteState.items[Number(btn.getAttribute('data-i'))];
        if (it) it.run();
      });
    });
  }

  function paletteMove(step) {
    var list = $('#paletteList');
    if (!list || !paletteState.items.length) return;
    paletteState.active = (paletteState.active + step + paletteState.items.length) % paletteState.items.length;
    list.querySelectorAll('.palette-item').forEach(function (el, i) {
      el.classList.toggle('active', i === paletteState.active);
    });
    var active = list.querySelector('.palette-item.active');
    if (active && active.scrollIntoView) active.scrollIntoView({ block: 'nearest' });
  }

  function wirePalette() {
    /* the sparkles in the header are the way into a recap: the room, or the
       private chat that is open. The palette keeps Ctrl+K, which is how people
       who use it reach it anyway. */
    var btn = $('#paletteBtn');
    if (btn) {
      btn.setAttribute('title', T('لخّص اللي اتقال', 'Summarise the room'));
      btn.setAttribute('aria-label', T('لخّص اللي اتقال', 'Summarise the room'));
      btn.setAttribute('data-i18n-title', 'ui.summarise');
      btn.addEventListener('click', function () { openSummaryModal(); });
    }
    var input = $('#paletteInput');
    if (input) {
      input.addEventListener('input', function () {
        clearTimeout(paletteState.timer);
        paletteState.timer = setTimeout(function () { paletteRender(input.value); }, 120);
      });
      input.addEventListener('keydown', function (ev) {
        if (ev.key === 'ArrowDown') { ev.preventDefault(); paletteMove(1); }
        else if (ev.key === 'ArrowUp') { ev.preventDefault(); paletteMove(-1); }
        else if (ev.key === 'Enter') {
          ev.preventDefault();
          var it = paletteState.items[paletteState.active];
          if (it) it.run();
        } else if (ev.key === 'Escape') { ev.preventDefault(); paletteClose(); }
      });
    }
    var scrim = $('#paletteScrim');
    if (scrim) scrim.addEventListener('click', paletteClose);
    document.addEventListener('keydown', function (ev) {
      var k = (ev.key || '').toLowerCase();
      if ((ev.ctrlKey || ev.metaKey) && k === 'k') { ev.preventDefault(); paletteOpen(); }
      else if (ev.key === 'Escape' && paletteState.open) paletteClose();
    });
  }

  /* ---- the one-button composer, at the scope both of its users can see ----
     Empty box: the send button records - hold it and it records a voice note,
     tap it and it becomes the camera. Box with text or an attachment: it sends,
     and a hold opens the modes menu. The box decides, and a press keeps the
     meaning it started with, so nothing changes under a finger that is already
     down.

     This cluster used to live inside wireStaticHandlers(), and the recorder
     could not reach it: startRecording threw ReferenceError the moment a
     recording began, the counter never moved, and the drag to cancel was never
     wired. A function declaration belongs to the function it is written in, so
     the fix is to give the cluster to the controller itself, above both users.
     Nothing here reads anything from inside wireStaticHandlers: it uses $,
     state, T, recLocked and recRunning, all of which are already out here. */
  var sendVideoMode = false;
  var sendPress = null;   /* the press in progress */
  var sendLast = null;    /* the press that just ended, until its click arrives */

  var SEND_ICON_SEND = '<svg data-nk-mode="send" viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path fill-rule="evenodd" d="M3 3.4 20.4 12 3 20.6 7.9 12z M7.9 12 3.6 11.4 3.6 12.6z"/></svg>';
  var SEND_ICON_MIC = '<svg data-nk-mode="mic" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" style="transform:none"><rect x="9" y="3" width="6" height="11" rx="3" fill="none"/><path d="M5 11a7 7 0 0 0 14 0" fill="none"/><path d="M12 18v3" fill="none"/></svg>';
  /* the stylesheet mirrors every svg inside the send button for RTL, because the
     send arrow has to point the other way. A microphone and a camera are not
     arrows: both say transform:none, which replaces that rule, and stay as drawn */
  var SEND_ICON_CAM = '<svg data-nk-mode="cam" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" style="transform:none"><rect x="2.5" y="6" width="13" height="12" rx="2.5" fill="none"/><path d="M15.5 11l6-3.5v9L15.5 13z" fill="none"/></svg>';

  function sendHasContent() {
    var input = $('#input');
    return !!((input && input.value.trim()) || state.pendingMedia);
  }

  function sendModeNow() {
    /* a running recording is sent by this button, whatever the box holds */
    if (recLocked || recRunning()) return 'send';
    if (sendHasContent()) { sendVideoMode = false; return 'send'; }
    return sendVideoMode ? 'cam' : 'mic';
  }

  function paintSendMode() {
    var btn = $('#sendBtn');
    if (!btn) return;
    var mode = sendModeNow();
    /* a finger that is already down keeps the meaning it started with - unless
       the microphone has opened since it went down, and the button is the send */
    if (sendPress && !recRunning()) mode = sendPress.mode;
    /* composer.js rewrites this button's HTML when it loads, so the check is on
       what is drawn, not only on what was drawn last time */
    if (btn.__nkMode === mode && btn.querySelector('svg[data-nk-mode="' + mode + '"]')) return;
    btn.__nkMode = mode;
    btn.innerHTML = mode === 'send' ? SEND_ICON_SEND : (mode === 'cam' ? SEND_ICON_CAM : SEND_ICON_MIC);
    var label = mode === 'send'
      ? T('إرسال', 'Send')
      : (mode === 'cam'
        ? T('دوس للكاميرا · دوس مطول وسجّل', 'Tap for the camera, hold to record')
        : T('دوس للصوت · دوس مطول وسجّل', 'Tap for voice, hold to record'));
    btn.setAttribute('aria-label', label);
    btn.setAttribute('title', label);
  }

  function wireStaticHandlers() {
    wireRefusalNotes();
    if ($('#dmOlderBtn')) $('#dmOlderBtn').addEventListener('click', loadOlderDm);
    if ($('#roomOlderBtn')) $('#roomOlderBtn').addEventListener('click', loadOlderRoom);
    wireOffline();
    wireSidebar();
    wirePalette();
    $('#themeBtn').addEventListener('click', toggleTheme);
    if ($('#themeBtn2')) $('#themeBtn2').addEventListener('click', toggleTheme);

    $('#ownerForm').addEventListener('submit', function (e) { e.preventDefault(); createOwner(); });
    $('#signinForm').addEventListener('submit', function (e) { e.preventDefault(); signIn(); });
    $('#signupForm').addEventListener('submit', function (e) { e.preventDefault(); signUp(); });

    $$('.tab').forEach(function (tab) {
      tab.addEventListener('click', function () {
        $$('.tab').forEach(function (t) { t.classList.toggle('active', t === tab); });
        var isSignin = tab.getAttribute('data-tab') === 'signin';
        $('#signinForm').hidden = !isSignin;
        $('#signupForm').hidden = isSignin;
        /* the hero line promised "a name and a password, that is all" while the
           signup form asks for the password twice; the line follows the tab */
        var tag = $('[data-i18n="app.tagline"]');
        if (tag) {
          tag.textContent = isSignin
            ? window.NokvethI18n.t('app.tagline')
            : T('روم عام واحد. اسم وباسورد، ومرة كمان للتأكيد.',
                'One public room. A name, a password, and the same password again.');
        }
        showAuthError('');
      });
    });

    $('#signOutBtn').addEventListener('click', function () {
      state.backend.signOut().then(function () { resetToAuth(); });
    });

    /* the dashboard's button left the page with dash.js, and so did the
       handler that opened it. It was bound here, unguarded, to an id that no
       longer exists: that threw at the top of this function and every handler
       below it - the profile, the whisper, the lock, the upgrade, the
       delete-account and the rest - was never wired. The System chat is the
       owner's control surface now, and it opens from its own row. */
    $('#deleteAccountBtn').addEventListener('click', openDeleteAccount);
    attachEyes(document);
    $('#profileBtn').addEventListener('click', openProfile);
    /* the bar follows the scroll: the nearest pin changes with the place the
       person is standing */
    var pinScroller = $('#messages');
    if (pinScroller) pinScroller.addEventListener('scroll', pinOnScroll, { passive: true });

    $('#pinJump').addEventListener('click', function () {
      /* the bar shows the pin nearest the scroll, and this is the one it goes to */
      var shownPin = state.pinShown || state.pinned;
      if (!shownPin || !shownPin.messageId) return;
      /* 245 - an announcement pin points at a card, not at a message: the card
         is in the rooms the announcement was sent to, and nowhere else */
      if (shownPin.kind === 'announcement') {
        /* 250 - a pinned card never leaves the conversation, so "View" walks
           the history back until the card is drawn, and says it is not here
           only when the room has nothing older to give. */
        jumpTo('.ann-card[data-ann="' + shownPin.messageId + '"]', function () {
          toast(T('الإعلان ده مش في الروم اللي مفتوحة.', 'That announcement is not in this room.'));
        });
        return;
      }
      scrollToMessage(shownPin.messageId);
    });
    $('#pinUnpin').addEventListener('click', function () {
      var shown = state.pinShown;
      if (!shown || !state.backend.removePinItem) return;
      state.backend.removePinItem(shown.messageId).catch(function (err) { toast(esc(friendlyError(err))); });
    });
    /* 245 - the owner pins an announcement. One handler for the whole page: the
       card is drawn in the public room, in a room and in the owner's own chat,
       and all three draw the same card. The pin carries the card's own words
       and the site's signature, and it is one slot - pinning a second
       announcement replaces the first, the same way a message pin does. */
    document.addEventListener('click', function (ev) {
      var btn = ev.target && ev.target.closest ? ev.target.closest('[data-act="ann-pin"]') : null;
      if (!btn) return;
      ev.preventDefault();
      var annId = btn.getAttribute('data-ann');
      var ann = (state.announcements || []).filter(function (a) { return a && a.id === annId; })[0];
      if (!ann) return;
      /* an announcement is the site speaking: pinning one is the owner's */
      if (!(state.me && state.me.admin)) {
        return toast(T('تثبيت الإعلانات للمالك بس.', 'Only the owner pins an announcement.'));
      }
      var already = (state.pinnedItems || []).some(function (it) {
        return it.kind === 'announcement' && it.messageId === annId;
      });
      var job2 = already
        ? state.backend.removePinItem(annId)
        : state.backend.setPinItem({
            messageId: annId, author: 'Nokveth', text: ann.text, kind: 'announcement'
          });
      job2.then(function () {
        toast(already
          ? T('اتشال التثبيت.', 'Unpinned.')
          : T('الإعلان اتثبت فوق، وبيبان في كل الروم.', 'The announcement is pinned above, in every room.'));
      }).catch(function (err) { toast(esc(friendlyError(err))); });
    });

    $('#ownerContactBtn').addEventListener('click', openOwnerContact);
    $('#upgradeBtn').addEventListener('click', function () { openUpgrade(''); });
    $('#lockBtn').addEventListener('click', function () { openLockModal(); });
    $('#whisperBtn').addEventListener('click', function (ev) {
      if (!can('whisper')) { ev.preventDefault(); return permRefused('Whispers'); }
      if (state.whisperTo) { clearWhisper(); return; }
      hintOnce('whisper', window.NokvethI18n.t('hint.whisper'), ev.currentTarget);
      openWhisperPicker();
    });
    $('#whisperClear').addEventListener('click', clearWhisper);
    $('#burnClear').addEventListener('click', function () { setBurnRoom(false); });
    $('#burnBtn').addEventListener('click', function (ev) {
      if (!can('burn')) return permRefused('Burning messages');
      hintOnce('burn', window.NokvethI18n.t('hint.burn'), ev.currentTarget);
      setBurnRoom(!state.burnRoom);
    });
    $('#dmBurnBtn').addEventListener('click', function (ev) {
      if (!can('burn')) return permRefused('Burning messages');
      hintOnce('burn', window.NokvethI18n.t('hint.burn'), ev.currentTarget);
      setBurnDm(!state.burnDm);
    });
    $('#searchBtn').addEventListener('click', function () { toggleSearch(); });
    wireSearchModes();
    var mentionsBtn = $('#mentionsBtn');
    if (mentionsBtn) mentionsBtn.addEventListener('click', openMentions);
    var pollBtn = $('#pollBtn');
    if (pollBtn) pollBtn.addEventListener('click', function () { openPollComposer('main'); });
    $('#searchClose').addEventListener('click', function () { toggleSearch(false); });
    /* nothing happens while he types: no debounce, no fetch, no filtering */
    $('#searchInput').addEventListener('keydown', function (ev) {
      if (ev.key === 'Enter' || ev.keyCode === 13) {
        ev.preventDefault();
        runSearch(ev.target.value);
      }
    });
    if ($('#searchGo')) $('#searchGo').addEventListener('click', function () {
      runSearch($('#searchInput').value);
    });
    $('#searchResults').addEventListener('click', function (ev) {
      var hit = ev.target.closest('.search-hit');
      if (!hit) return;
      var id = hit.getAttribute('data-id');
      var place = hit.getAttribute('data-place');
      toggleSearch(false);
      if (place === 'dm') {
        openDmAndJump(hit.getAttribute('data-conv'), hit.getAttribute('data-uid'), hit.getAttribute('data-name'), id);
      } else {
        scrollToMessage(id);
      }
    });

    /* A burning message can land in three lists: the room, a private chat and a
       user's own room. The room's card was wired; the other two drew the same
       card and no handler, so a tap did nothing at all - no open, no error. */
    function wireBurnOpen(listId, find, convOf) {
      var el = document.getElementById(listId);
      if (!el) return;
      el.addEventListener('click', function (ev) {
        var card = ev.target.closest('.msg[data-burn]');
        if (!card || card.getAttribute('data-burn') !== 'sealed') return;
        var msg = find(card.getAttribute('data-id'));
        if (!msg) return;
        ev.preventDefault();
        openBurn(msg, convOf ? convOf() : null);
      });
    }
    wireBurnOpen('dmMessages', function (id) {
      return (state.dm.messages || []).filter(function (m) { return m.id === id; })[0];
    }, function () { return state.dm.convId; });
    wireBurnOpen('roomMsgs', function (id) {
      var list = (state.room && state.room.messages) || [];
      return list.filter(function (m) { return m.id === id; })[0];
    }, function () { return null; });

    $('#messageList').addEventListener('click', function (ev) {
      var burnCard = ev.target.closest('.msg[data-burn]');
      if (burnCard && burnCard.getAttribute('data-burn') === 'sealed') {
        var bid = burnCard.getAttribute('data-id');
        var bmsg = state.messages.filter(function (m) { return m.id === bid; })[0];
        openBurn(bmsg, null);
        return;
      }
      var actionBtn = ev.target.closest('[data-act]');
      if (actionBtn) {
        var id = actionBtn.getAttribute('data-id');
        var msg = state.messages.filter(function (m) { return m.id === id; })[0];
        var act = actionBtn.getAttribute('data-act');
        if (act === 'reply' && msg) {
          if (!can('reply')) return permRefused('Replies');
          setReply(msg);
        }
        if (act === 'forward' && msg) openForwardPicker(msg, 'room');
        if (act === 'copy' && msg) return copyText(msg.text || '');
        if (act === 'react') {
        if (!can('reactions')) return permRefused('Reactions');
        openReactionPicker(actionBtn, id);
      }
        if (act === 'pin' && msg) {
          /* more than one pin, and any member may pin any message: the list is
             one document each, and this press adds or takes away its own */
          var pinnedNow = (state.pinnedItems || []).some(function (it) { return it.messageId === id; });
          var job = pinnedNow
            ? state.backend.removePinItem(id)
            : state.backend.setPinItem({
                messageId: msg.id,
                author: msg.author,
                text: msg.text,
                kind: (msg.media && msg.media.kind) || 'text'
              });
          job.then(function () {
            toast(pinnedNow ? T('اتشال التثبيت.', 'Unpinned.') : T('اتثبتت فوق.', 'Pinned to the top.'));
          }).catch(function (err) { toast(esc(friendlyError(err))); });
        }
        if (act === 'edit' && msg) openEditModal(msg, 'room');
        if (act === 'delete') {
          var dRow0 = actionBtn.closest('.msg');
          askDelete().then(function (ok) {
          if (!ok) return;
          var dRow = dRow0;
          collapseThen(dRow, function () {
            /* the row leaves the screen because this code says so, not because
               a listener might notice later: the delete is already committed */
            var drop = function () {
              state.messages = (state.messages || []).filter(function (m) { return m.id !== id; });
              if (dRow && dRow.parentNode) dRow.remove();
              renderMessages({ keepScroll: true });
            };
            try {
              var job = state.backend.deleteMessage(id);
              if (job && job.then) job.then(drop).catch(function (err) { deleteFailed(dRow, err); });
              else drop();
            } catch (err) { deleteFailed(dRow, err); }
          });
          });
        }
        return;
      }
      var pollOpt = ev.target.closest('[data-poll]');
      if (pollOpt) {
        castVote(pollOpt.getAttribute('data-id'), Number(pollOpt.getAttribute('data-poll')), pollOpt.getAttribute('data-place') || 'main');
        return;
      }
      var reactionBtn = ev.target.closest('[data-react]');
      if (reactionBtn) {
        var rMsg = state.messages.filter(function (m) { return m.id === reactionBtn.getAttribute('data-id'); })[0];
        if (rMsg) openReactionInfo(reactionBtn, rMsg);
        return;
      }
      var burnCard = ev.target.closest('.msg[data-burn]');
      if (burnCard && burnCard.getAttribute('data-burn') === 'sealed') {
        var bid = burnCard.getAttribute('data-id');
        var bmsg = state.dm.messages.filter(function (m) { return m.id === bid; })[0];
        openBurn(bmsg, state.dm.convId);
        return;
      }
      var transcriptBtn = ev.target.closest('[data-transcript]');
      if (transcriptBtn) {
        var body = transcriptBtn.parentNode.querySelector('.voice-text-body');
        if (body) {
          body.hidden = !body.hidden;
          transcriptBtn.textContent = window.NokvethI18n.t(body.hidden ? 'rec.transcript' : 'rec.hideTranscript');
        }
        return;
      }
      var chatImg = ev.target.closest('.chat-img');
      if (chatImg) {
        openLightbox(chatImg.getAttribute('data-full') || chatImg.getAttribute('src'), chatImg.getAttribute('alt'), 'image');
        return;
      }
      var stickerVid = ev.target.closest('video.sticker-video');
      if (stickerVid) { tapStickerVideo(stickerVid); return; }
      var openMedia = ev.target.closest('[data-kind][data-full], .video-open');
      if (openMedia) {
        openLightbox(openMedia.getAttribute('data-full'), openMedia.getAttribute('data-name') || 'video', openMedia.getAttribute('data-kind') || 'video');
        return;
      }
      var playBtn = ev.target.closest('.voice-play');
      if (playBtn) { playVoice(playBtn); return; }

      var article = ev.target.closest('.msg');
      if (article) {
        var open = article.classList.contains('show-actions');
        $$('.msg.show-actions').forEach(function (m) { m.classList.remove('show-actions'); });
        if (open) {
          /* the second tap closes what the first one opened. Before this it
             closed the actions and opened a fresh popover, which the document
             listener armed by the first tap then removed on the same click -
             the panel flashed and came back empty, which is what he saw. */
          closeSeenPopover();
          return;
        }
        article.classList.add('show-actions');
        var tapped = state.messages.filter(function (m) { return m.id === article.getAttribute('data-id'); })[0];
        if (tapped) openSeenPopover(article, tapped);
        return;
      }

    });

    $('#messages').addEventListener('scroll', function () {
      var el = $('#messages');
      /* at the very top, ask even when the flag says there is nothing above:
         the flag is a guess and the room is the truth */
      if (el.scrollTop < 90) loadOlder(!state.hasMore);
      state.atBottom = isNearBottom();
      if (state.atBottom) hideJump();
    });

    $('#jumpLatest').addEventListener('click', function () { scrollToBottom(); });

    /* a private thread and a user room behave like the room: the view follows
       the newest message at the end, and holds still with a counter when the
       person is reading further up */
    var dmScroller = $('#dmMessages');
    if (dmScroller) {
      dmScroller.addEventListener('scroll', function () {
        state.dmAtBottom = nearBottom(dmScroller);
        if (state.dmAtBottom) hideDmJump();
      });
    }
    var dmJump = $('#dmJumpLatest');
    if (dmJump) dmJump.addEventListener('click', function () {
      pinToBottom($('#dmMessages'));
      state.dmAtBottom = true;
      hideDmJump();
    });
    var roomScroller = $('#roomMsgs');
    if (roomScroller) {
      roomScroller.addEventListener('scroll', function () {
        state.roomAtBottom = nearBottom(roomScroller);
        if (state.roomAtBottom) hideRoomJump();
      });
    }
    var roomJump = $('#roomJumpLatest');
    if (roomJump) roomJump.addEventListener('click', function () {
      pinToBottom($('#roomMsgs'));
      state.roomAtBottom = true;
      hideRoomJump();
    });

    /* a picture or a video grows its box after it decodes: a chat that is
       following the end has to keep following it, or the newest message ends
       up just below the fold */
    ['messages', 'dmMessages', 'roomMsgs'].forEach(function (id) {
      var el = document.getElementById(id);
      if (!el) return;
      el.addEventListener('load', function (ev) {
        if (!ev.target || ev.target.tagName !== 'IMG') return;
        if (id === 'messages') { if (state.atBottom) scrollToBottom(); return; }
        if (id === 'dmMessages') { if (state.dmAtBottom !== false) pinToBottom(el); return; }
        if (state.roomAtBottom !== false) pinToBottom(el);
      }, true);
    });

    /* a background tab can miss the tail of a live update: refresh when it
       comes back, and follow the newest message if the reader was at the end */
    function refreshOnReturn() {
      if (document.visibilityState === 'hidden') return;
      clearTitle();
      loadPinned();
      onLiveUpdate();
      if (state.atBottom) setTimeout(scrollToBottom, 400);
    }
    document.addEventListener('visibilitychange', refreshOnReturn);
    window.addEventListener('focus', refreshOnReturn);
    $('#loadOlderBtn').addEventListener('click', loadOlder);

    /* The send button must never take the focus. On Android a tapped button is
       focused, which blurs the composer and closes the keyboard; the focus()
       the send calls when it lands is then too late - the browser only lets a
       user gesture bring a keyboard back - and the box had to be tapped again
       after every message. Refusing the button's default press keeps the
       keyboard where it is, and the click that sends still fires. */
    var sendButton = $('#sendBtn');
    if (sendButton) {
      sendButton.addEventListener('mousedown', function (ev) { ev.preventDefault(); });
    }

    $('#replyCancel').addEventListener('click', clearReply);

    /* a message dragged toward the edge its line starts from is a reply, the
       way WhatsApp does it: the bubble follows the finger, a reply arrow lights
       up where it was, and letting go opens the reply bar the button opens -
       one reply state, two ways in. The gesture reads the page's direction, so
       the Arabic room drags right and the English room drags left. */
    if (window.NokvethSwipeReply) {
      window.NokvethSwipeReply.attach($('#messageList'), {
        find: function (id) {
          return (state.messages || []).filter(function (m) { return m.id === id; })[0];
        },
        canReply: function () { return can('reply'); },
        reply: setReply
      });
    }

    /* the games library reads the room through this small door and nothing else */
  window.NokvethGamesBridge = {
    me: function () { return state.me; },
    accounts: function () { return state.accounts; },
    backend: function () { return state.backend; },
    isOwner: function () {
      return !!(state.me && (state.me.admin ||
        (state.backend && state.backend.ownerUid && state.me.uid === state.backend.ownerUid)));
    },
    toast: toast,
    upgrade: function (tier) { openUpgrade(tier || 'pro'); },
    inviteLink: function (id) {
      return location.origin + location.pathname + '?game=' + id;
    },
    invite: function (text) {
      if (!state.backend) return;
      state.backend.sendMessage({
        text: text, media: null, replyTo: null
      }).catch(function () {});
    },
    /* an invite for one person goes down the private chat that already exists
       between the two accounts: same door as every other private message */
    inviteTo: function (uid, name, text) {
      var b = state.backend;
      if (!b || !b.ensureConversation || !b.sendDirect) return Promise.reject(new Error('No private chat.'));
      return b.ensureConversation(uid, name).then(function (convId) {
        return b.sendDirect(convId, uid, { text: text, media: null });
      });
    }
  };
  /* a link shared outside the chat still lands on the game */
  (function openGameFromLink() {
    var m = /[?&]game=([a-z0-9]{4,})/i.exec(location.search || '');
    if (!m) return;
    /* The session takes a few seconds to come back, and a blank screen for
       that long reads as a broken link. Say what is happening, then open the
       board the moment the session lands. If the session never resolves, the
       screen clears and nothing else happens — the old behaviour. */
    var veil = document.createElement('div');
    veil.className = 'game-veil';
    veil.setAttribute('role', 'status');
    veil.setAttribute('aria-live', 'polite');
    var word = document.createElement('p');
    word.textContent = (window.NokvethI18n && window.NokvethI18n.t)
      ? window.NokvethI18n.t('game.opening') : 'Opening the game…';
    veil.appendChild(word);
    document.body.appendChild(veil);
    var done = false;
    var open = function () {
      if (done || !window.NokvethGames || !state.me) return;
      done = true;
      veil.parentNode && veil.parentNode.removeChild(veil);
      window.NokvethGames.openById(m[1]);
    };
    sessionReadyQueue.push(open);
    setTimeout(function () {
      if (done) return;
      done = true;
      veil.parentNode && veil.parentNode.removeChild(veil);
    }, 12000);
    if (state.me) open();
  })();

  var gamesBtn = $('#gamesBtn');
  if (gamesBtn) gamesBtn.addEventListener('click', function () {
    if (window.NokvethGames) window.NokvethGames.open();
  });

  /* the shrink-big-files switch used to be built here and put in the attach
     menu. It is gone with the menu entry: compression is automatic, so there is
     nothing left to set. */


  function sendPressBegin(ev) {
    if (ev.button !== undefined && ev.button > 0) return;
    sendPress = { mode: sendModeNow(), x: ev.clientX, y: ev.clientY, away: false, held: false, live: false, up: false };
    window.addEventListener('pointermove', sendPressMove, true);
    window.addEventListener('pointerup', sendPressEnd, true);
    window.addEventListener('pointercancel', sendPressEnd, true);
  }

  /* lifting the finger up locks the recording hands-free: it keeps recording
     with nobody touching the screen, the bar stays, and the send button becomes
     the way to send it. The lift is measured up the screen and has to be the
     bigger of the two movements, so a sideways drag towards cancel never locks
     by accident. */
  var LOCK_LIFT = 56;

  function lockRecording(press) {
    if (!recorder || recorder.state === 'inactive') return;
    recLocked = true;
    if (press) { press.locked = true; press.away = false; }
    var bar = $('#recording');
    /* not the app's own 'locked', which draws the plan padlock in the corner */
    if (bar) { bar.classList.add('rec-locked'); bar.setAttribute('data-away', 'no'); }
    var hint = $('#recHint');
    if (hint) {
      hint.setAttribute('data-i18n', 'rec.locked');
      hint.textContent = T('مسكت · اضغط إرسال', 'Locked · press Send');
      hint.hidden = false;
    }
    /* the button changes meaning here, from record to send */
    paintSendMode();
  }

  /* dragging away throws the note away, at the same 90px the recorder's own bar
     uses, with the same hint, so it looks like the thing people already know */
  function sendPressMove(ev) {
    var press = sendPress;
    if (!press || !press.live) return;
    /* a locked note is no longer under the finger: the bar's cancel button and
       its own drag are what throw it away now */
    if (press.locked || recLocked) return;
    var dx = Math.abs(ev.clientX - press.x);
    if (dx > 90) press.away = true;
    if (press.y - ev.clientY > LOCK_LIFT && press.y - ev.clientY > dx) {
      lockRecording(press);
      return;
    }
    var bar = $('#recording');
    var hint = $('#recHint');
    if (bar) {
      bar.classList.toggle('dragging', dx > 40);
      bar.setAttribute('data-away', press.away ? 'yes' : 'no');
    }
    if (hint) hint.hidden = dx <= 40;
  }

  function sendPressEnd(ev) {
    var press = sendPress;
    window.removeEventListener('pointermove', sendPressMove, true);
    window.removeEventListener('pointerup', sendPressEnd, true);
    window.removeEventListener('pointercancel', sendPressEnd, true);
    if (!press) return;
    press.up = true;
    if (press.live) {
      var bar = $('#recording');
      if (bar) { bar.classList.remove('dragging'); bar.setAttribute('data-away', 'no'); }
      /* locked: the finger comes up and the note keeps recording */
      if (!recLocked) {
        stopRecording(ev.type !== 'pointercancel' && !press.away);
        var hint = $('#recHint');
        if (hint) hint.hidden = true;
      }
    }
    sendLast = { mode: press.mode, held: press.held };
    sendPress = null;
    paintSendMode();
  }

  function startHoldVoice(press) {
    if (!can('voiceNotes')) return permRefused('Voice notes');
    if (recorder && recorder.state !== 'inactive') return;
    startRecording();
    /* asking for the microphone can take a moment: if the finger is already up
       when the recorder lands, stop at once instead of recording with nobody
       holding the button */
    var tries = 0;
    var wait = setInterval(function () {
      tries += 1;
      var bar = $('#recording');
      if (bar && !bar.hidden) {
        clearInterval(wait);
        press.live = true;
        if (press.up) stopRecording(!press.away);
      } else if (tries > 60) {
        clearInterval(wait);
      }
    }, 100);
  }

  /* composer.js asks this before it opens the modes menu: in record mode the same
     long press records, and the menu must not open as well */
  window.NOK_SEND_HOLD = function (form) {
    if (!form || form.id !== 'composer') return false;
    var press = sendPress;
    if (!press || press.mode === 'send') return false;
    press.held = true;
    if (press.mode === 'cam') {
      sendVideoMode = false;   /* the camera is open: the next press is voice again */
      openRecorder();
    } else {
      startHoldVoice(press);
    }
    return true;
  };

  /* whisper, burning and send-later are behind a long press on Send, and one tip
     on the first visit says so. The button itself carries no mark any more: the
     small dot in its corner read as a dot on the record button, and it is gone.
     What stays is the guard under it - composer.js rewrites this button's HTML
     when it loads, which takes the mode icon with it, so the icon is put back. */
  function guardSendMode() {
    $$('.send-btn').forEach(function (btn) {
      if (btn.__nkGuard) return;
      btn.__nkGuard = 1;
      var paint = function () {
        /* a rewrite by composer.js takes the icon with it: put the mode back */
        if (btn.id === 'sendBtn' && !btn.querySelector('svg[data-nk-mode]')) {
          btn.__nkMode = null;
          paintSendMode();
        }
      };
      paint();
      if (window.MutationObserver) new MutationObserver(paint).observe(btn, { childList: true });
    });
  }

  function holdTipOnce() {
    var done = false;
    try { done = localStorage.getItem('nokveth.holdHint') === '1'; } catch (e) {}
    if (done) return;
    var btn = document.querySelector('#composer .send-btn') || document.querySelector('.send-btn');
    if (!btn) return;
    /* remembered per device; if the browser refuses storage the tip still shows
       once a visit rather than never */
    try { localStorage.setItem('nokveth.holdHint', '1'); } catch (e) {}
    hintOnce('hold', T('اضغط مطول على زرار الإرسال للهمسة والحرق والتأجيل',
      'Press and hold Send for whisper, burning and send later'), btn);
  }

  $('#composer').addEventListener('submit', function (e) {
    e.preventDefault();
    /* a voice note that is still running is sent by this button: it is the
       send for the recording, not for an empty box */
    if (recRunning()) { stopRecording(true); return; }
    sendMessage();
  });
  guardSendMode();
  var composerForm = $('#composer');
  if (composerForm) {
    composerForm.addEventListener('focusin', holdTipOnce, { once: true });
    /* the press is read on the way down, before composer.js sees it, so the mode
       is decided once and both gestures agree on what this press means */
    composerForm.addEventListener('pointerdown', function (ev) {
      if (!ev.target.closest || !ev.target.closest('#sendBtn')) return;
      sendPressBegin(ev);
    }, true);
    /* and the click that follows is the tap: it flips the record button, and it
       is not a send. After a hold composer.js has already swallowed it. */
    composerForm.addEventListener('click', function (ev) {
      if (!ev.target.closest || !ev.target.closest('#sendBtn')) return;
      var last = sendLast;
      sendLast = null;
      if (!last || last.mode === 'send') return;
      ev.preventDefault();
      if (!last.held) { sendVideoMode = !sendVideoMode; paintSendMode(); }
    }, true);
  }
  var mainInput = $('#input');
  if (mainInput) mainInput.addEventListener('input', paintSendMode);
  paintSendMode();

    /* ---- the typing row is a state, not a stream ----
     * The box wrote a typing document on every input event, so a thirty-letter
     * message was thirty writes, and because the row only lives six seconds the
     * next keystroke always looked like a change. Measured, the write itself
     * costs about a millisecond of the main thread - it is not what made the
     * box feel slow - but it is a write per keystroke against a project that
     * has already gone dark on its quota once.
     *
     * One write when typing starts, one when it stops, and a heartbeat inside
     * the window the row is read with, so a long message never goes quiet while
     * it is still being typed. */
    var TYPING_BEAT = 4000;
    function noteTyping(box) {
      var be = state.backend;
      if (!be || !be.setTyping) return;
      var on = !!(box && box.value.length);
      var now = Date.now();
      if (on === state.typingOn && now - (state.typingAt || 0) < TYPING_BEAT) return;
      state.typingOn = on;
      state.typingAt = now;
      be.setTyping(on);
    }
    var input = $('#input');
    input.addEventListener('input', function () {
      autoGrow();
      updateCounter();
      noteTyping(input);
      maybeMention();
    });
    /* the other two boxes count their own length the same way: a room and a
       private chat are where a long message is just as likely */
    COUNTER_BOXES.forEach(function (pair) {
      if (pair[0] === '#input') return;
      var box = $(pair[0]);
      if (!box) return;
      box.addEventListener('input', function () { paintCounter(pair[0], pair[1]); });
    });
    startWatch();
    input.addEventListener('keydown', function (e) {
      if (mentionKey(e, input, $('#mentionMenu'))) return;
      if (e.key === 'Enter' && !e.shiftKey) {
        e.preventDefault();
        sendMessage();
      }
      if (e.key === 'Escape') { $('#mentionMenu').hidden = true; clearReply(); }
    });

    /* the account chip opens the list of the smaller doors: theme, lock,
       alerts, the plan, and the way to delete the account */
    var moreBtn = $('#moreBtn');
    var sideActions = $('#sideActions');
    if (moreBtn && sideActions) {
      moreBtn.addEventListener('click', function (e) {
        e.stopPropagation();
        var open = sideActions.hidden;
        sideActions.hidden = !open;
        moreBtn.setAttribute('aria-expanded', open ? 'true' : 'false');
        moreBtn.classList.toggle('on', open);
      });
      document.addEventListener('click', function (ev) {
        if (!sideActions.hidden && !ev.target.closest('#sideActions') && !ev.target.closest('#moreBtn')) {
          sideActions.hidden = true;
          moreBtn.setAttribute('aria-expanded', 'false');
          moreBtn.classList.remove('on');
        }
      });

    }

    /* A narrow phone drops the games and the theme from the header, and there
       was no other way to reach them. They sit in the sidebar at every width,
       and each one presses the header button it stands for, so there is one
       implementation of each. The drawer closes behind the choice, the way a
       menu does on a phone. */
    function closeDrawerNow() {
      var sb = $('#sidebar'); if (sb) sb.classList.remove('open');
      var scrim = $('#drawerScrim'); if (scrim) scrim.hidden = true;
    }
    var gamesMore = $('#gamesMoreBtn');
    if (gamesMore) gamesMore.addEventListener('click', function () {
      closeDrawerNow();
      var b = $('#gamesBtn'); if (b) b.click();
    });
    var themeMore = $('#themeMoreBtn');
    if (themeMore) themeMore.addEventListener('click', function () {
      closeDrawerNow();
      var b = $('#themeBtn'); if (b) b.click();
    });

    $('#attachBtn').addEventListener('click', function (e) {
      e.stopPropagation();
      var menu = $('#attachMenu');
      menu.hidden = !menu.hidden;
    });
    document.addEventListener('click', function (ev) {
      if (!ev.target.closest('.attach-wrap')) $('#attachMenu').hidden = true;
      if (!ev.target.closest('.input-wrap')) {
        $('#mentionMenu').hidden = true;
        var roomMenu = $('#roomMentionMenu');
        if (roomMenu) roomMenu.hidden = true;
      }
    });
    $$('#attachMenu button').forEach(function (btn) {
      btn.addEventListener('click', function () {
        var kind = btn.getAttribute('data-kind');
        if (kind === 'record') { openRecorder(); return; }
        $('#attachMenu').hidden = true;
        if (kind === 'whisper') {
          /* the picker refuses a plan that has no whispers in it, in its own words */
          hintOnce('whisper', window.NokvethI18n.t('hint.whisper'), btn);
          openWhisperPicker();
          return;
        }
        if (kind === 'burn') {
          if (!can('burn')) return permRefused('Burning messages');
          hintOnce('burn', window.NokvethI18n.t('hint.burn'), btn);
          setBurnRoom(!state.burnRoom);
          return;
        }
        if (kind === 'poll') {
          openPollComposer('main');
          return;
        }
        if (kind === 'ascii') {
          /* a picture that becomes characters. This menu belongs to the public
             room's composer and to nothing else, so that is the chat it sends
             back to - named here, not guessed at send time. */
          if (window.NokvethAscii) window.NokvethAscii.open('public');
          return;
        }
        if (kind === 'sticker') {
          var stickerBtn = $('#stickerBtn');
          if (stickerBtn) stickerBtn.click();
          return;
        }
        if (kind === 'voice') {
          var voiceBtn = $('#voiceBtn');
          if (voiceBtn) voiceBtn.click();
          return;
        }
        if (kind === 'schedule') {
          var schedBtn = $('#scheduleBtn');
          if (schedBtn) schedBtn.click();
          return;
        }
        if (kind === 'image' && !can('images')) return permRefused('Pictures');
        if (kind === 'video' && !can('videos')) return permRefused('Video');
        if (kind === 'file' && !can('images')) return permRefused('Files');
        var picker = $('#filePicker');
        picker.value = '';
        state.pickerMode = 'message';
        picker.accept = kind === 'image' ? 'image/*' : kind === 'video' ? 'video/*' : '*/*';
        picker.click();
      });
    });
    $('#filePicker').addEventListener('change', function (ev) {
      var file = ev.target.files && ev.target.files[0];
      if (!file) return;
      if (state.pickerMode === 'sticker') {
        if (/^video\//i.test(file.type || '')) openVideoStickerDialog(file);
        else openStickerDialog(file);
      }
      else if (state.pickerMode === 'emoji') openEmojiDialog(file);
      else if (state.pickerMode === 'photo') uploadProfilePhoto(file);
      else if (state.pickerMode === 'dm') sendDmFile(file);
      else handleFile(file);
    });

    /* the emoji picker's "make one" tile lands here */
    /* a picture that does not load says so. A sticker or a photo whose file is
       gone used to draw an empty bubble: the bubble was built around an image
       that resolved to nothing, and nothing replaced it. This catches the load
       failing, wherever the picture came from - a message just drawn, one that
       arrived from a snapshot, a reply quote - and puts the same card the
       renderer already uses when the url is missing outright. Capture phase, so
       it sees the error before it reaches the document, and no inline handler,
       because the page's CSP does not allow one. */
    document.addEventListener('error', function (ev) {
      var img = ev.target;
      if (!img || !img.classList) return;
      if (img.tagName !== 'IMG' && img.tagName !== 'VIDEO') return;
      var card = null;
      if (img.classList.contains('sticker-img')) {
        var sName = img.getAttribute('alt') || 'Sticker';
        card = '<div class="file-card"><span class="fi">' + ICON.sticker + '</span>' +
          '<div><div class="fname">' + esc(sName) + '</div>' +
          '<div class="fsize">' + T('مش موجود', 'Unavailable') + '</div></div></div>';
        if (img.parentNode) img.parentNode.innerHTML = card;
        return;
      }
      if (img.classList.contains('sticker-video')) {
        var vName = img.getAttribute('data-name') || 'Sticker';
        card = '<div class="file-card"><span class="fi">' + ICON.sticker + '</span>' +
          '<div><div class="fname">' + esc(vName) + '</div>' +
          '<div class="fsize">' + T('مش موجود', 'Unavailable') + '</div></div></div>';
        if (img.parentNode) img.parentNode.innerHTML = card;
        return;
      }
      if (img.classList.contains('chat-img')) {
        var frame = img.closest ? img.closest('.media-frame') : null;
        var iName = img.getAttribute('alt') || 'image';
        card = '<div class="file-card"><span class="fi">' + ICON.image + '</span>' +
          '<div><div class="fname">' + esc(iName) + '</div>' +
          '<div class="fsize">' + T('الصورة مش موجودة', 'Image unavailable') + '</div></div></div>';
        var host = frame || img;
        if (host.parentNode) host.parentNode.innerHTML = card;
      }
    }, true);

    document.addEventListener('nokveth:new-emoji', function () {
      if (!planAllows('cutout', 'free')) return lockToast(planNeed('cutout', 'free') || 'pro');
      chooseEmojiFile();
    });

    $('#stickerBtn').addEventListener('click', function (ev) {
      ev.stopPropagation();
      toggleStickerPanel();
    });
    $('#stickerPanel').addEventListener('click', function (ev) {
      ev.stopPropagation();
      var del = ev.target.closest('[data-del]');
      if (del) {
        state.backend.deleteSticker(del.getAttribute('data-del'))
          .then(loadStickers)
          .catch(function (err) { toast(esc(friendlyError(err))); });
        return;
      }
      if (ev.target.closest('#stickerAdd') || ev.target.closest('#stickerUpload')) return chooseStickerFile();
      var tile = ev.target.closest('[data-sticker]');
      if (!tile) return;
      var sticker = state.stickers.filter(function (s) { return s.id === tile.getAttribute('data-sticker'); })[0];
      if (sticker) sendSticker(sticker);
    });
    document.addEventListener('click', function (ev) {
      if (!ev.target.closest('.sticker-wrap')) toggleStickerPanel(false);
    });

    document.addEventListener('visibilitychange', function () {
      if (document.visibilityState === 'visible') resumeLive();
    });
    window.addEventListener('online', resumeLive);
    window.addEventListener('focus', function () { if (document.visibilityState === 'visible') resumeLive(); });

    /* A new build has taken over. The page reloads itself once, so what is on
       screen is one build and not half of two - and it does that at a moment
       when nothing is lost: never with a half-typed message in the composer,
       never during a call, never while a file is going up. If it is not a good
       moment now it waits for the first one that is, and says so afterwards in
       one quiet line rather than reloading out of nowhere. */
    if ('serviceWorker' in navigator) {
      var hadController = !!navigator.serviceWorker.controller;
      var updatePending = false;
      var reloading = false;

      /* the composer has two shapes - the visible box the person types into
         and the textarea behind it - and a reload is the one thing that closes
         the keyboard under somebody's hands */
      var lastTypedAt = 0;
      var composerBoxes = function () {
        return [$('#input'), document.querySelector('.nk-edit')].filter(Boolean);
      };
      var inComposer = function (el) {
        if (!el) return false;
        return composerBoxes().some(function (box) { return box === el || box.contains(el); });
      };
      /* anything being typed into, anywhere: the composer, the name fields,
         the search box, the lock code */
      var typingSomewhere = function () {
        var el = document.activeElement;
        if (!el) return false;
        if (inComposer(el)) return true;
        if (el.isContentEditable) return true;
        var tag = String(el.tagName || '').toUpperCase();
        return tag === 'INPUT' || tag === 'TEXTAREA';
      };

      var safeToReload = function () {
        /* it waits while anything is focused for typing, and for two seconds
           after the last keystroke: a phone can drop focus for a moment
           without the keyboard going anywhere, and reloading into that moment
           is what made the keyboard open and shut on its own */
        try {
          if (state.upload) return false;
          if (document.body.classList.contains('in-call')) return false;
          if (typingSomewhere()) return false;
          if (Date.now() - lastTypedAt < 2000) return false;
          var box = $('#input');
          if (box && (box.value || '').trim()) return false;
          var edit = document.querySelector('.nk-edit');
          if (edit && String(edit.textContent || '').trim()) return false;
          return true;
        } catch (e) { return false; }
      };

      var applyUpdate = function () {
        if (reloading || !updatePending) return;
        if (!safeToReload()) return;
        reloading = true;
        try { sessionStorage.setItem('nokveth.updated', '1'); } catch (e) {}
        location.reload();
      };

      navigator.serviceWorker.addEventListener('controllerchange', function () {
        /* the first install changes the controller too: that is not an update */
        if (!hadController) { hadController = true; return; }
        updatePending = true;
        applyUpdate();
      });

      /* every natural pause is a chance to take the update, and a keystroke
         is not one of them: it only moves the clock the wait is measured by */
      ['visibilitychange', 'focusin', 'focusout', 'input', 'keydown', 'compositionstart', 'blur'].forEach(function (name) {
        document.addEventListener(name, function () {
          if (name === 'input' || name === 'keydown' || name === 'compositionstart') lastTypedAt = Date.now();
          setTimeout(applyUpdate, 0);
        }, true);
      });
      setInterval(applyUpdate, 4000);

      /* the quiet line that explains the reload, once it has happened */
      try {
        if (sessionStorage.getItem('nokveth.updated') === '1') {
          sessionStorage.removeItem('nokveth.updated');
          setTimeout(function () {
            try { toast(T('التطبيق اتحدّث لآخر نسخة.', 'The app has updated to the newest build.')); } catch (e) {}
          }, 1800);
        }
      } catch (e) {}
    }

    /* leaving the page must not leave "typing…" behind */
    window.addEventListener('pagehide', function () {
      state.typingOn = false;
      if (state.backend && state.backend.setTyping) state.backend.setTyping(false);
    });
    document.addEventListener('visibilitychange', function () {
      if (document.visibilityState === 'hidden' && state.backend && state.backend.setTyping) {
        state.typingOn = false;
        state.backend.setTyping(false);
      }
    });

    /* picture viewer: pinch or wheel to zoom, drag to move, save to download */
    (function () {
      var box = $('#lightbox');
      if (!box) return;
      var img = $('#lightboxImg');
      var scale = 1, x = 0, y = 0, dragging = false, sx = 0, sy = 0;
      function apply() { img.style.transform = 'scale(' + scale + ') translate(' + x + 'px,' + y + 'px)'; }
      function reset() { scale = 1; x = 0; y = 0; apply(); }
      box.addEventListener('click', function (ev) {
        if (ev.target === box || ev.target.id === 'lightboxClose') closeLightbox();
      });
      box.addEventListener('wheel', function (ev) {
        ev.preventDefault();
        scale = Math.min(6, Math.max(1, scale + (ev.deltaY < 0 ? 0.25 : -0.25)));
        if (scale === 1) { x = 0; y = 0; }
        apply();
      }, { passive: false });
      img.addEventListener('dblclick', function () { if (scale > 1) reset(); else { scale = 2.2; apply(); } });
      img.addEventListener('pointerdown', function (ev) {
        if (scale === 1) return;
        dragging = true; sx = ev.clientX - x; sy = ev.clientY - y;
        img.setPointerCapture(ev.pointerId);
      });
      img.addEventListener('pointermove', function (ev) {
        if (!dragging) return;
        x = ev.clientX - sx; y = ev.clientY - sy; apply();
      });
      img.addEventListener('pointerup', function () { dragging = false; });
      document.addEventListener('keydown', function (ev) {
        if (ev.key === 'Escape' && !$('#lightbox').hidden) closeLightbox();
      });
    })();

    /* direct messages */
    function wireDmDoor(root) {
      if (!root) return;
      root.addEventListener('click', function (ev) {
        var bin = ev.target.closest('[data-dm-del]');
        if (bin) {
          ev.preventDefault();
          ev.stopPropagation();
          var convId = bin.getAttribute('data-dm-del');
          if (!confirm(window.NokvethI18n.t('dm.deleteConfirm'))) return;
          bin.disabled = true;
          deleteConversation(convId).then(function () {
            state.threads = (state.threads || []).filter(function (x) { return x.id !== convId; });
            if (state.dm && state.dm.convId === convId) closeDM();
            renderThreads(state.threads);
            toast(T('المحادثة دي مش موجودة.', 'The conversation is gone.'));
          }).catch(function (err) {
            bin.disabled = false;
            toast(esc(friendlyError(err) || 'Could not delete it.'));
          });
          return;
        }
        var row = ev.target.closest('[data-dm-uid]');
        if (!row) return;
        var uid = row.getAttribute('data-dm-uid');
        var name = row.getAttribute('data-dm-name');
        var conv = row.getAttribute('data-conv');
        /* reading an existing thread is always allowed; only starting a new
           one needs the private permission */
        if (!conv && !canDmTo(uid)) return dmRefused();
        if (uid) openDM(uid, name, conv ? { convId: conv } : undefined);
      });
    }
    wireDmDoor($('#memberList'));
    if ($('#onlineList')) wireDmDoor($('#onlineList'));
    wireDmDoor($('#dmThreads'));
    (function () {
      function wireForwardGesture(list, source, find) {
        if (!list) return;
        var timer = null;
        function open(ev) {
          var art = ev.target.closest('article.msg');
          if (!art) return;
          var msg = find(art.getAttribute('data-id'));
          if (msg) openForwardPicker(msg, source);
        }
        list.addEventListener('contextmenu', function (ev) {
          var art = ev.target.closest('article.msg');
          if (!art) return;
          ev.preventDefault();
          open(ev);
        });
        list.addEventListener('touchstart', function (ev) {
          var art = ev.target.closest('article.msg');
          if (!art) return;
          timer = setTimeout(function () { open(ev); }, 550);
        }, { passive: true });
        ['touchend', 'touchmove', 'touchcancel'].forEach(function (t) {
          list.addEventListener(t, function () { clearTimeout(timer); }, { passive: true });
        });
      }
      wireForwardGesture($('#messageList'), 'room', function (id) {
        return state.messages.filter(function (m) { return m.id === id; })[0];
      });
      wireForwardGesture($('#dmList'), 'dm', function (id) {
        return state.dm.messages.filter(function (m) { return m.id === id; })[0];
      });
    })();

    $('#dmList').addEventListener('click', function (ev) {
      var actionBtn = ev.target.closest('[data-act]');
      if (actionBtn) {
        var id = actionBtn.getAttribute('data-id');
        var msg = state.dm.messages.filter(function (m) { return m.id === id; })[0];
        var act = actionBtn.getAttribute('data-act');
        if (act === 'edit' && msg) openEditModal(msg, 'dm');
        if (act === 'delete' && msg && state.dm.convId) {
          var dmRow0 = actionBtn.closest('.msg');
          askDelete().then(function (ok) {
          if (!ok) return;
          var dmRow = dmRow0;
          collapseThen(dmRow, function () {
            var drop = function () {
              state.dm.messages = (state.dm.messages || []).filter(function (m) { return m.id !== msg.id; });
              if (dmRow && dmRow.parentNode) dmRow.remove();
              renderDM();
            };
            try {
              var job = state.backend.deleteDirect(state.dm.convId, msg.id);
              if (job && job.then) job.then(drop).catch(function (err) { deleteFailed(dmRow, err); });
              else drop();
            } catch (err) { deleteFailed(dmRow, err); }
          });
          });
        }
        return;
      }
      var chatImg = ev.target.closest('.chat-img');
      if (chatImg) {
        openLightbox(chatImg.getAttribute('data-full') || chatImg.getAttribute('src'), chatImg.getAttribute('alt'), 'image');
        return;
      }
      var stickerVid = ev.target.closest('video.sticker-video');
      if (stickerVid) { tapStickerVideo(stickerVid); return; }
      var openMedia = ev.target.closest('[data-kind][data-full], .video-open');
      if (openMedia) {
        openLightbox(openMedia.getAttribute('data-full'), openMedia.getAttribute('data-name') || 'video', openMedia.getAttribute('data-kind') || 'video');
        return;
      }
      var playBtn = ev.target.closest('.voice-play');
      if (playBtn) playVoice(playBtn);
    });
    $('#dmBack').addEventListener('click', closeDM);
    $('#callAdd').addEventListener('click', openAddToCall);
    /* the button wears the plan it needs, and pressing it says so. It used to
       open the price list, which is not a call and not what the press asked
       for; the plans are one tap away in the sidebar for anyone who wants them. */
    markPlanLock($('#roomCallBtn'), 'calls', 'max');
    $('#roomCallBtn').addEventListener('click', function () {
      if (!window.NokvethCalls) return;
      if (!planAllows('calls', 'max')) {
        return toast(T('المكالمات في خطة Pro Max.', 'Calls are in the Pro Max plan.'));
      }
      if (!canCall()) return callsRefused();
      window.NokvethCalls.startRoom();
    });
    $('#roomCallJoin').addEventListener('click', function () {
      if (!state.roomCall || !window.NokvethCalls) return;
      /* for the owner this opens the quiet receive-only leg, never a seat.
         The button says Listen, so Listen must not hand him a microphone:
         observe() asks for no stream, publishes nothing and adds him to no
         member list. Speaking is a second, deliberate press inside the call
         (NokvethCalls.speak), and that is the only thing that opens a mic. */
      if (state.me && state.me.admin) {
        window.NokvethCalls.observe(
          state.roomCall.id,
          state.roomCall.members || [],
          state.roomCall.names || [],
          'room'
        );
        return;
      }
      window.NokvethCalls.joinRoom(state.roomCall.id);
    });
    $('#dmCall').addEventListener('click', function () {
      if (!state.dm.uid || !window.NokvethCalls) return;
      if (!planAllows('calls', 'max')) return lockToast('max');
      if (!canCall()) return callsRefused();
      if (!personCanCall(state.dm.uid)) return toast(T('المكالمات مش متاحة للحساب ده.', 'Calls are not available for that account.'));
      window.NokvethCalls.start(state.dm.uid, state.dm.name);
    });
    $('#dmBlock').addEventListener('click', function () {
      if (!state.dm.uid) return;
      var on = blockedUid(state.dm.uid);
      var call = on ? state.backend.unblockUser(state.dm.uid, state.dm.name)
        : state.backend.blockUser(state.dm.uid, state.dm.name);
      call.then(function () {
        return state.backend.getBlocks();
      }).then(function (b) {
        state.blocks = b;
        paintBlockButton();
        renderDM();
        renderMessages({ keepScroll: true });
        toast(on ? T('اتفك الحظر.', 'Unblocked.') : T('اتحظر.', 'Blocked.'));
      }).catch(function (err) { toast(esc(friendlyError(err) || T('مش قادر أحدّث الحظر.', 'Could not update the block.'))); });
    });
    /* the owner's switch in the header: one press opens the chat up, the next
       closes it again on one fresh message. The document is the truth and the
       button follows it, so the two can never disagree. */
    var gateBtn = $('#dmGate');
    if (gateBtn) gateBtn.addEventListener('click', function () {
      var btn = this;
      if (!isOwnerAccount() || !inOwnerChat()) return;
      var uid = dmOtherUid();
      if (!uid || !state.backend.setOwnerGate) return;
      var openNow = !!(state.dm.gate && state.dm.gate.locked === false);
      btn.disabled = true;
      state.backend.setOwnerGate(uid, openNow).then(function () {
        btn.disabled = false;
        toast(openNow
          ? T('قفلت الكتابة — مسموحله برسالة واحدة بس من دلوقتي.', 'Locked: one message from now on.')
          : T('فتحتله الكتابة — يقدر يكتب براحته دلوقتي.', 'Open: they can write freely now.'));
      }).catch(function (err) {
        btn.disabled = false;
        toast(esc(friendlyError(err) || T('مش قادر أغيّر الحالة. جرّب تاني.', 'Could not change it. Try again.')));
      });
    });

    $('#dmComposer').addEventListener('submit', function (ev) {
      ev.preventDefault();
      var input = $('#dmInput');
      var text = input.value.trim().slice(0, MAX_LEN);
      if (!text || !state.dm.convId) return;
      /* the chat with the owner is its own door, not a private chat between two
         members: it is a Free feature in his table, so the private permission
         does not decide it. Every other thread still does. */
      if (!inOwnerChat() && !canDm()) return dmRefused();
      /* the gate is the server's answer, but the box says it first: a refusal
         that only arrives as a toast after the words are gone is the dead
         button he asked me not to build */
      if (gateShut()) { toast(esc(gateLine())); return; }
      input.value = '';
      try { input.dispatchEvent(new Event('input', { bubbles: true })); } catch (e) {}
      var burnDm = !!state.burnDm;
      if (burnDm) setBurnDm(false);
      state.backend.sendDirect(state.dm.convId, dmOtherUid() || state.dm.uid, { text: text, burn: burnDm }).then(function (sent) {
        /* his own message is on screen the moment it is written. The stream
           normally brings it, but the stream can be late, and a reload being
           the only way to see what you just sent is not a thread. */
        if (!sent || !sent.message || !state.dm.open || state.dm.convId !== sent.convId) return;
        if (!state.dm.messages) state.dm.messages = [];
        /* the copy is keyed by the message's own id. Comparing against sent.id
           let this copy and the stream's copy of the same message sit on the
           screen together until the next snapshot replaced the list. */
        var mid = sent.message.id || sent.id;
        if (!mid) return;
        sent.message.id = mid;
        if (state.dm.messages.some(function (m) { return m && m.id === mid; })) return;
        state.dm.messages.push(sent.message);
        renderDM();
      }).catch(function (err) {
        /* the words are put back in the box, so nothing he typed is lost */
        input.value = text;
        try { input.dispatchEvent(new Event('input', { bubbles: true })); } catch (e) {}
        var blocked = err && String(err.code || '') === 'permission-denied';
        /* the gate refusing is not the other person blocking: say which one */
        if (inOwnerChat() && gateLocked()) { toast(esc(gateLine())); return; }
        /* a refused private message says so on the line above the box, and the
           text is already back in the box */
        if (refusedText(err)) { showRefusalNote('dm'); return; }
        toast(esc(ar()
          ? (blocked ? 'مش قادر يوصله: ممكن يكون عاملك بلوك.' : 'الرسالة ماتبعتتش. النص لسه في الخانة، جرّب تاني.')
          : (blocked ? 'This person has blocked you, so the message was not delivered.' : 'Could not send that message. Your text is back in the box.')));
      });
    });
    $('#dmAttach').addEventListener('click', function () {
      var picker = $('#filePicker');
      picker.value = '';
      state.pickerMode = 'dm';
      /* a picture, a video or a file: the same three the room offers, and the
         same limits — sendDmFile decides which one it is */
      picker.accept = '*/*';
      picker.click();
    });
    $('#dmStickerBtn').addEventListener('click', function () {
      if (!can('stickers')) return permRefused('Stickers');
      openDmStickers();
    });
    $('#dmVoiceBtn').addEventListener('click', function () {
      if (!can('voiceNotes')) return permRefused('Voice notes');
      if (!state.dm.convId) return toast(ar() ? 'افتح المحادثة الأول.' : T('افتح المحادثة الأول.', 'Open the conversation first.'));
      recTarget = 'dm';
      startRecording();
      var bar = $('#dmRecBar');
      if (bar) {
        bar.hidden = false;
        recComposer(true, $('#dmComposer'));
        $('#dmRecTime').textContent = '0:00';
        var tick = setInterval(function () {
          var el = $('#dmRecTime');
          if (!el || bar.hidden) { clearInterval(tick); return; }
          el.textContent = formatDur((Date.now() - recStart) / 1000);
        }, 250);
      }
    });
    $('#dmRecSend').addEventListener('click', function () {
      stopRecording(true);
      $('#dmRecBar').hidden = true;
    });
    $('#dmRecCancel').addEventListener('click', function () {
      stopRecording(false);
      $('#dmRecBar').hidden = true;
    });
    $('#dmInput').addEventListener('keydown', function (ev) {
      if (ev.key === 'Enter' && !ev.shiftKey) {
        ev.preventDefault();
        $('#dmComposer').requestSubmit();
      }
    });

    $('#voiceBtn').addEventListener('click', function () {
      if (!can('voiceNotes')) return permRefused('Voice notes');
      if ($('#recording').hidden) startRecording();
    });
    $('#recStop').addEventListener('click', function () { stopRecording(true); });
    $('#recCancel').addEventListener('click', function () { stopRecording(false); });

    /* mobile drawer */
    $('#menuBtn').addEventListener('click', function () {
      $('#sidebar').classList.add('open');
      $('#drawerScrim').hidden = false;
    });
    var closeDrawer = function () {
      $('#sidebar').classList.remove('open');
      $('#drawerScrim').hidden = true;
    };
    $('#closeDrawer').addEventListener('click', closeDrawer);
    $('#drawerScrim').addEventListener('click', closeDrawer);

    document.addEventListener('keydown', function (ev) {
      if (ev.key === 'Escape') { closeReactionPicker(); closeModal(); }
    });
  }

  function uploadProfilePhoto(file) {
    if (!file.type || file.type.indexOf('image/') !== 0) return toast(T('اختار صورة.', 'Pick an image.'));
    toast(T('بترفع صورتك…', 'Uploading your picture…'));
    state.backend.uploadMedia(file, null).then(function (media) {
      return state.backend.updateProfile({ photoURL: media.url });
    }).then(function () {
      return refreshAccounts();
    }).then(function () {
      $('#modalRoot').innerHTML = '';
      openProfile();
      toast(T('الصورة اتغيّرت.', 'Picture updated.'));
    }).catch(function (err) {
      toast(esc(friendlyError(err) || T('مش قادر أرفع الصورة دي.', 'Could not upload that picture.')));
    });
  }

  function chooseStickerFile() {
    var picker = $('#filePicker');
    picker.value = '';
    state.pickerMode = 'sticker';
    /* a picture makes a still sticker, a clip makes a video sticker. The
       dialog offers both; which one it is gets decided by the file that
       comes back, not by the filter. */
    picker.accept = 'image/*,video/*';
    picker.click();
  }

  /* ---------------- video stickers ----------------
   *
   * A clip becomes a sticker the way Telegram does it: at most ten seconds,
   * 512 on the long side, silent, looping. Everything happens on the device:
   * the frames are drawn to a canvas at that size and recorded from the
   * canvas, so what is stored is already the right size and has no audio
   * track at all, and nothing has to be re-encoded on a server.
   *
   * The container is whatever this device can encode. Chrome and Android give
   * WebM, Safari gives MP4, and the stored blob keeps its real type so the
   * player knows what it is. Picking one container would have locked a whole
   * family of phones out of making a sticker at all. */
  var VIDEO_STICKER_MAX = 10;     /* seconds, a ceiling: a shorter clip gives a shorter sticker */
  var VIDEO_STICKER_SIDE = 512;   /* the long side */

  function videoStickerMime() {
    if (!window.MediaRecorder) return '';
    /* the sound is part of the sticker now, so the container has to be one
       that can carry it: a video-only codec list records a silent clip even
       when an audio track is handed to the recorder */
    var tries = [
      'video/webm;codecs=vp9,opus', 'video/webm;codecs=vp8,opus', 'video/webm',
      'video/mp4;codecs=avc1.42E01E,mp4a.40.2', 'video/mp4'
    ];
    for (var i = 0; i < tries.length; i++) {
      try {
        if (window.MediaRecorder.isTypeSupported(tries[i])) return tries[i];
      } catch (e) {}
    }
    return '';
  }

  /* draw the clip into a canvas of the sticker's size and record that canvas
     from start to end. No audio element is ever connected, so the result is
     silent without having to strip a track afterwards.
     `crop` is the rectangle he framed, as fractions of the frame; every frame
     is cut to it before anything is scaled, so what leaves the canvas is only
     what was inside his rectangle, at his aspect, long side 512. */
  function encodeVideoSticker(video, start, end, mime, onProgress, crop) {
    return new Promise(function (resolve, reject) {
      var w = video.videoWidth, h = video.videoHeight;
      if (!w || !h) return reject(new Error('That clip did not load.'));
      var sx = 0, sy = 0, sw = w, sh = h;
      if (crop) {
        var cx = Math.min(Math.max(Number(crop.x) || 0, 0), 1);
        var cy = Math.min(Math.max(Number(crop.y) || 0, 0), 1);
        var cwn = Math.min(Math.max(Number(crop.w) || 0, 0.02), 1 - cx);
        var chn = Math.min(Math.max(Number(crop.h) || 0, 0.02), 1 - cy);
        sx = Math.round(cx * w);
        sy = Math.round(cy * h);
        sw = Math.max(2, Math.round(cwn * w));
        sh = Math.max(2, Math.round(chn * h));
        if (sx + sw > w) sw = w - sx;
        if (sy + sh > h) sh = h - sy;
      }
      var scale = VIDEO_STICKER_SIDE / Math.max(sw, sh);
      var cw = Math.max(2, Math.round(sw * scale) & ~1);
      var ch = Math.max(2, Math.round(sh * scale) & ~1);
      var canvas = document.createElement('canvas');
      canvas.width = cw;
      canvas.height = ch;
      var ctx = canvas.getContext('2d');
      var stream;
      try {
        stream = canvas.captureStream(25);
      } catch (e) {
        return reject(new Error('This browser cannot record a video.'));
      }
      /* the picture is drawn into a canvas, so the clip's own sound has to be
         lifted off the element and put into the same recording, or the sticker
         arrives silent. A muted element taps out silence, so the element is
         unmuted for the take - and nobody hears it: taking its audio into the
         graph is what plays it, and the graph's only output is the recorder. */
      var audioCtx = null;
      var audioAdded = false;
      try {
        var AC = window.AudioContext || window.webkitAudioContext;
        if (AC) {
          audioCtx = new AC();
          try { if (audioCtx.state === 'suspended') audioCtx.resume(); } catch (e) {}
          var srcNode = audioCtx.createMediaElementSource(video);
          var audioDest = audioCtx.createMediaStreamDestination();
          srcNode.connect(audioDest);
          var audioTrack = audioDest.stream.getAudioTracks()[0];
          if (audioTrack) {
            stream.addTrack(audioTrack);
            video.muted = false;
            audioAdded = true;
          }
        }
      } catch (e) {
        /* an element can be handed to the graph only once, so a second save in
           the same sheet takes the sound straight off the element instead */
        try {
          var cs = video.captureStream ? video.captureStream() : null;
          var ct = cs && cs.getAudioTracks()[0];
          if (ct) { stream.addTrack(ct); video.muted = false; audioAdded = true; }
        } catch (e2) {}
        audioCtx = null;
      }
      var rec;
      try {
        rec = new MediaRecorder(stream, { mimeType: mime, videoBitsPerSecond: 1200000, audioBitsPerSecond: 64000 });
      } catch (e) {
        try { rec = new MediaRecorder(stream, { mimeType: mime, videoBitsPerSecond: 1200000 }); }
        catch (e2) { return reject(new Error('This browser cannot record a video.')); }
      }
      var chunks = [];
      var drawTimer = null;
      var done = false;
      var stopAt = Math.min(end, start + VIDEO_STICKER_MAX);
      rec.ondataavailable = function (ev) { if (ev.data && ev.data.size) chunks.push(ev.data); };
      rec.onstop = function () {
        done = true;
        if (drawTimer) { clearInterval(drawTimer); drawTimer = null; }
        try { video.pause(); } catch (e) {}
        try { video.muted = true; } catch (e) {}
        if (audioCtx) { try { audioCtx.close(); } catch (e) {} audioCtx = null; }
        if (!chunks.length) return reject(new Error('Nothing was recorded.'));
        /* the size travels with the clip: the bubble can then hold the right
           box from the first paint instead of growing when the file reports
           its own dimensions a moment later */
        resolve({ blob: new Blob(chunks, { type: mime.split(';')[0] }), width: cw, height: ch });
      };
      rec.onerror = function () { if (!done) reject(new Error('The recording stopped.')); };

      function draw() {
        if (done) return;
        if (video.currentTime >= stopAt || video.ended) { try { rec.stop(); } catch (e) {} return; }
        try { ctx.drawImage(video, sx, sy, sw, sh, 0, 0, cw, ch); } catch (e) {}
        if (onProgress) onProgress(Math.min(1, (video.currentTime - start) / (stopAt - start)));
      }

      var began = false;
      function begin() {
        if (began) return;
        began = true;
        /* muting here is what silences the take: a muted element hands the
           graph nothing, so a sticker whose sound is already in the recording
           must keep the element unmuted from the first frame */
        video.muted = !audioAdded;
        function startTake() {
          rec.start(200);
          var p = video.play();
          if (p && p.catch) p.catch(function () { try { rec.stop(); } catch (e) {} });
          /* a timer, not a frame callback: a frame callback stops when the tab is
             not being painted, and a sticker that silently stopped recording
             halfway would be worse than one that takes a moment longer */
          drawTimer = setInterval(draw, 40);
        }
        if (audioAdded && audioCtx && audioCtx.state === 'suspended' && audioCtx.resume) {
          /* a context still waking up records silence just the same */
          audioCtx.resume().then(startTake, startTake);
        } else {
          startTake();
        }
      }
      /* seek first, then record: recording from wherever the preview happened
         to be would make the sticker start in the wrong place */
      video.pause();
      var seeked = false;
      video.addEventListener('seeked', function () {
        if (seeked) return;
        seeked = true;
        begin();
      }, { once: true });
      video.addEventListener('timeupdate', function () {
        if (!seeked && Math.abs(video.currentTime - start) < 0.05) begin();
      });
      try { video.currentTime = start; } catch (e) { begin(); }
      setTimeout(function () { if (!began) begin(); }, 900);
      setTimeout(function () {
        if (!done) { try { rec.stop(); } catch (e) {} }
      }, (VIDEO_STICKER_MAX + 2) * 1000);
    });
  }

  function openVideoStickerDialog(file) {
    var mime = videoStickerMime();
    if (!mime) return toast(T('المتصفح ده مش قادر يسجل فيديو.', 'This browser cannot record a video.'));
    var suggested = (file.name || 'video sticker').replace(/\.[^.]+$/, '').slice(0, 40) || 'video sticker';
    var url = URL.createObjectURL(file);
    var root = $('#modalRoot');
    root.innerHTML =
      '<div class="modal-scrim" id="vsScrim"><div class="modal vs-modal" role="dialog" aria-modal="true">' +
      '<div class="modal-head"><h3>' + T('ستيكر فيديو', 'Video sticker') + '</h3>' +
        '<button class="icon-btn" id="vsClose" aria-label="' + T('إغلاق', 'Close') + '">✕</button></div>' +
      '<div class="modal-body">' +
        '<div class="vs-preview" id="vsPreview">' +
          '<video id="vsVideo" muted playsinline autoplay loop preload="metadata" src="' + esc(url) + '"></video>' +
          /* the frame he drags: it is drawn over the clip, and everything
             outside it is dimmed, so what he sees inside it is what the
             sticker will show for the whole clip */
          '<div class="vs-crop" id="vsCrop">' +
            '<span class="vs-grip" data-g="nw"></span><span class="vs-grip" data-g="n"></span>' +
            '<span class="vs-grip" data-g="ne"></span><span class="vs-grip" data-g="e"></span>' +
            '<span class="vs-grip" data-g="se"></span><span class="vs-grip" data-g="s"></span>' +
            '<span class="vs-grip" data-g="sw"></span><span class="vs-grip" data-g="w"></span>' +
          '</div>' +
        '</div>' +
        '<p class="hint">' + T('اسحب الإطار على الحتة اللي عايزها تظهر، وكبّره من الأركان لو حابب.',
          'Drag the frame over the part you want to keep, and pull a corner to make it bigger.') + '</p>' +
        '<p class="hint">' + T('أول ١٠ ثواني من الفيديو، بصوته، وتلف لوحدها.',
          'The first ten seconds, with its sound, and it loops on its own.') + '</p>' +
        '<div class="field"><label for="vsStart">' + T('يبدأ من ', 'Starts at ') +
          '<span id="vsStartLabel">' + T('0.0 ثانية', '0.0s') + '</span></label>' +
          '<input id="vsStart" type="range" min="0" max="0" step="0.1" value="0"></div>' +
        '<div class="field"><label for="vsName">' + T('الاسم', 'Name') + '</label>' +
          '<input id="vsName" maxlength="40" value="' + esc(suggested) + '"></div>' +
        '<p class="sum-err" id="vsErr" hidden></p>' +
      '</div>' +
      '<div class="modal-foot"><button type="button" class="btn ghost" id="vsCancel">' + T('إلغاء', 'Cancel') + '</button>' +
        '<button type="button" class="btn primary" id="vsSave">' + T('اعمل الستيكر', 'Make the sticker') + '</button></div>' +
      '</div></div>';

    var video = $('#vsVideo');
    var start = 0;
    function close() {
      try { video.pause(); } catch (e) {}
      URL.revokeObjectURL(url);
      root.innerHTML = '';
    }
    $('#vsClose').addEventListener('click', close);
    $('#vsCancel').addEventListener('click', close);
    $('#vsScrim').addEventListener('click', function (ev) { if (ev.target.id === 'vsScrim') close(); });

    /* ---- framing ----
       The rectangle lives in fractions of the frame, so the same numbers hold
       at whatever size the preview is drawn, and the encoder turns them into
       pixels of the video itself. Every frame is cut to it, so what moves into
       the rectangle as the clip plays is what he sees. */
    var crop = { x: 0, y: 0, w: 1, h: 1 };
    var preview = $('#vsPreview');
    var cropEl = $('#vsCrop');
    function placeCrop() {
      if (!cropEl || !preview) return;
      var pr = preview.getBoundingClientRect();
      var dr = drawnRect();
      cropEl.style.left = (dr.left - pr.left + crop.x * dr.width) + 'px';
      cropEl.style.top = (dr.top - pr.top + crop.y * dr.height) + 'px';
      cropEl.style.width = (crop.w * dr.width) + 'px';
      cropEl.style.height = (crop.h * dr.height) + 'px';
    }
    function clampCrop() {
      var MIN = 0.08;
      crop.w = Math.min(Math.max(crop.w, MIN), 1);
      crop.h = Math.min(Math.max(crop.h, MIN), 1);
      crop.x = Math.min(Math.max(crop.x, 0), 1 - crop.w);
      crop.y = Math.min(Math.max(crop.y, 0), 1 - crop.h);
    }
    /* the picture's own rectangle inside the box. The video is drawn with
       object-fit: contain, so the box and the picture are not the same rect
       whenever their shapes differ, and a frame clamped to the box would cut
       something other than what he framed. Everything here - the pointer
       fractions, the clamping and the frame's own position - is measured
       against this rect, so the fractions handed to the encoder are fractions
       of the video and nothing else. */
    function drawnRect() {
      var er = video.getBoundingClientRect();
      var vw = video.videoWidth || 0, vh = video.videoHeight || 0;
      if (!vw || !vh || !er.width || !er.height) return er;
      var scale = Math.min(er.width / vw, er.height / vh);
      var w = vw * scale, h = vh * scale;
      return { left: er.left + (er.width - w) / 2, top: er.top + (er.height - h) / 2, width: w, height: h };
    }
    (function wireCrop() {
      if (!preview || !cropEl) return;
      var drag = null;
      function frac(ev) {
        var r = drawnRect();
        return {
          x: (ev.clientX - r.left) / Math.max(1, r.width),
          y: (ev.clientY - r.top) / Math.max(1, r.height)
        };
      }
      preview.addEventListener('pointerdown', function (ev) {
        var grip = (ev.target && ev.target.getAttribute) ? ev.target.getAttribute('data-g') : null;
        if (!grip && ev.target !== cropEl) return;
        ev.preventDefault();
        var p = frac(ev);
        drag = { g: grip || 'move', px: p.x, py: p.y, box: { x: crop.x, y: crop.y, w: crop.w, h: crop.h } };
        try { preview.setPointerCapture(ev.pointerId); } catch (e) {}
      });
      preview.addEventListener('pointermove', function (ev) {
        if (!drag) return;
        var p = frac(ev);
        var dx = p.x - drag.px, dy = p.y - drag.py;
        var b = drag.box, g = drag.g;
        if (g === 'move') {
          crop.x = b.x + dx;
          crop.y = b.y + dy;
        } else {
          if (g.indexOf('w') !== -1) { crop.x = b.x + dx; crop.w = b.w - dx; }
          if (g.indexOf('e') !== -1) { crop.w = b.w + dx; }
          if (g.indexOf('n') !== -1) { crop.y = b.y + dy; crop.h = b.h - dy; }
          if (g.indexOf('s') !== -1) { crop.h = b.h + dy; }
        }
        clampCrop();
        placeCrop();
      });
      function endDrag() { drag = null; }
      preview.addEventListener('pointerup', endDrag);
      preview.addEventListener('pointercancel', endDrag);
    })();

    video.addEventListener('loadedmetadata', function () {
      var dur = isFinite(video.duration) ? video.duration : 0;
      var slider = $('#vsStart');
      /* the box takes the clip's shape, so nothing is stretched and the frame
         sits on the picture and not on a letterbox */
      if (preview && video.videoWidth && video.videoHeight) {
        preview.style.aspectRatio = video.videoWidth + ' / ' + video.videoHeight;
        var maxH = Math.min(Math.round(window.innerHeight * 0.42), 320);
        var wantH = preview.clientWidth / (video.videoWidth / video.videoHeight);
        if (wantH > maxH) preview.style.width = Math.round(maxH * (video.videoWidth / video.videoHeight)) + 'px';
      }
      placeCrop();
      var play = video.play();
      if (play && play.catch) play.catch(function () {});
      if (!slider) return;
      slider.max = String(Math.max(0, dur - 0.2));
      slider.addEventListener('input', function () {
        start = Math.min(parseFloat(slider.value) || 0, Math.max(0, dur - 0.2));
        $('#vsStartLabel').textContent = start.toFixed(1) + T(' ثانية', 's');
        try { video.currentTime = start; } catch (e) {}
      });
    });
    video.addEventListener('error', function () {
      var err = $('#vsErr');
      if (err) { err.hidden = false; err.textContent = T('مش قادر أقرا الفيديو ده.', 'Could not read that video.'); }
    });

    $('#vsSave').addEventListener('click', function () {
      var btn = $('#vsSave');
      var err = $('#vsErr');
      btn.disabled = true;
      btn.textContent = T('بيتعمل…', 'Making it…');
      if (err) err.hidden = true;
      var name = ($('#vsName').value || 'video sticker').trim() || 'video sticker';
      var end = Math.min(start + VIDEO_STICKER_MAX, isFinite(video.duration) ? video.duration : start + VIDEO_STICKER_MAX);
      encodeVideoSticker(video, start, end, mime, function (p) {
        btn.textContent = T('بيتعمل… ', 'Making it… ') + Math.round(p * 100) + '%';
      }, crop).then(function (made) {
        return state.backend.addSticker({
          name: name, shared: true, blob: made.blob, type: made.blob.type,
          width: made.width, height: made.height
        });
      }).then(function () {
        close();
        return loadStickers();
      }).then(function () {
        toggleStickerPanel(true);
        toast(T('الستيكر اتحفظ.', 'Sticker saved.'));
      }).catch(function (e) {
        btn.disabled = false;
        btn.textContent = T('اعمل الستيكر', 'Make the sticker');
        if (err) { err.hidden = false; err.textContent = friendlyError(e) || T('مش قادر أعمل الستيكر ده.', 'Could not make that sticker.'); }
      });
    });
  }

  /* ---------------- @mention menu ---------------- */

  /* the names a composer offers: the people in the room when a room is being
     typed in, everybody otherwise, never the owner and never me */
  function mentionNames(input) {
    var me = (state.me && state.me.name) || '';
    var pool = state.accounts || [];
    if (input && input.id === 'roomInput' && state.room.open) {
      var members = (state.room.data && state.room.data.members) || [];
      pool = pool.filter(function (a) { return members.indexOf(a.uid) !== -1; });
    }
    return Array.from(new Set(pool
      .filter(function (a) { return a && a.name && !isOwnerName(a.name) && !same(a.name, me); })
      .map(function (a) { return a.name; })));
  }

  function mentionMenuOpen(menu) {
    return !!(menu && !menu.hidden && menu.__names && menu.__names.length);
  }

  function pickMention(input, menu, name) {
    if (!name) return false;
    var caret = input.selectionStart || 0;
    var before = input.value.slice(0, caret);
    var replaced = before.replace(/@([\p{L}\p{N}._-]*)$/u, '@' + name + ' ');
    input.value = replaced + input.value.slice(caret);
    menu.hidden = true;
    try { input.setSelectionRange(replaced.length, replaced.length); } catch (e) {}
    input.focus();
    input.dispatchEvent(new Event('input', { bubbles: true }));
    return true;
  }

  /* arrows move, Enter or Tab takes the name, Escape leaves it alone. Enter
     has to be caught here, or it would send "@ro" instead of naming the person */
  function mentionKey(ev, input, menu) {
    if (!mentionMenuOpen(menu)) return false;
    if (ev.key === 'ArrowDown' || ev.key === 'ArrowUp') {
      ev.preventDefault();
      var n = menu.__names.length;
      menu.__index = (menu.__index + (ev.key === 'ArrowDown' ? 1 : n - 1)) % n;
      $$('button', menu).forEach(function (b, i) { b.classList.toggle('active', i === menu.__index); });
      return true;
    }
    if (ev.key === 'Enter' || ev.key === 'Tab') {
      ev.preventDefault();
      return pickMention(input, menu, menu.__names[menu.__index]);
    }
    if (ev.key === 'Escape') { ev.preventDefault(); menu.hidden = true; return true; }
    return false;
  }

  function maybeMention(input, menu) {
    input = input || $('#input');
    menu = menu || $('#mentionMenu');
    if (!input || !menu) return;
    if (!planAllows('mentions', 'free')) { menu.hidden = true; return; }
    var caret = input.selectionStart || 0;
    var before = input.value.slice(0, caret);
    var match = /@([\p{L}\p{N}._-]*)$/u.exec(before);
    if (!match) { menu.hidden = true; return; }
    var query = match[1].toLowerCase();
    var hits = mentionNames(input).filter(function (n) { return n.toLowerCase().indexOf(query) === 0; }).slice(0, 6);
    if (!hits.length) { menu.hidden = true; return; }
    menu.innerHTML = hits.map(function (n, i) {
      return '<button type="button" class="' + (i === 0 ? 'active' : '') + '" data-name="' + esc(n) + '">' + avatarTag(n) + esc(n) + '</button>';
    }).join('');
    menu.__names = hits;
    menu.__index = 0;
    menu.hidden = false;
    $$('button', menu).forEach(function (btn, i) {
      btn.addEventListener('mousedown', function (ev) { ev.preventDefault(); });
      btn.addEventListener('mouseenter', function () {
        menu.__index = i;
        $$('button', menu).forEach(function (b, k) { b.classList.toggle('active', k === i); });
      });
      btn.addEventListener('click', function () { pickMention(input, menu, btn.getAttribute('data-name')); });
    });
  }


  /* ================================================================== rooms
   * A user room is a small group with a Supervisor: the account that made it.
   * He chooses the members and what each of them may send. What a person can
   * actually send is their own account permission AND the room's permission:
   * a room switch can only take away, never give. The rules check both.
   */
  var ROOM_PERM_LABELS = [
    ['chat', 'Chat'], ['voiceNotes', 'Voice notes'], ['stickers', 'Stickers'],
    ['images', 'Pictures'], ['videos', 'Video'], ['reply', 'Reply'], ['reactions', 'Reactions']
  ];

  function isPro() { return can('pro'); }
  function roomById(id) { return (state.rooms || []).filter(function (r) { return r.id === id; })[0] || null; }
  function roomSupervisor(room) { return !!(room && state.me && room.ownerUid === state.me.uid); }

  /* the account permission first, then the room's: both must allow it */
  function roomPerm(room, kind) {
    if (!room || !state.me) return false;
    if (!can(kind)) return false;
    if (roomSupervisor(room)) return true;
    var p = (room.perms || {})[state.me.uid] || {};
    return p[kind] === true;
  }

  function renderRoomsSide() {
    var section = $('#roomsSection');
    if (!section) return;
    var rooms = (state.rooms || []).slice().sort(function (x, y) { return x.name.localeCompare(y.name); });
    section.hidden = !rooms.length && !isPro();
    $('#roomsCount').textContent = rooms.length;
    $('#roomsList').innerHTML = rooms.map(function (r) {
      var sup = roomSupervisor(r);
      return '<li data-room-id="' + esc(r.id) + '"' + (state.room.open && state.room.id === r.id ? ' class="on"' : '') + '>' +
        '<span class="pname">' + esc(r.name) + (sup ? ' <em class="sup-tag">Supervisor</em>' : '') +
        (r.closed ? ' <em>(closed)</em>' : '') + '</span></li>';
    }).join('') || (state.roomsFailed
      ? '<li class="empty-row">' + (ar()
          ? 'الرومات مقدرتش تتقرا دلوقتي. ده مش معناه إن مفيش رومات — جرّب تحديث.'
          : 'The rooms could not be read just now. That does not mean you have none. Reload and try again.') + '</li>'
      : !state.roomsLoaded
        ? '<li class="empty-row">' + (ar() ? 'بنجيب الرومات…' : 'Loading the rooms…') + '</li>'
        : '<li class="empty-row">No rooms yet</li>');
    /* a room is a Pro thing: the button stays, with a lock, so a Free account
       can see that rooms exist */
    $('#newRoomBtn').hidden = false;
    markLock($('#newRoomBtn'), 'pro');
  }

  /* a room the site named itself ("Public room") is shown in the reader's own
     language; a room a person named keeps the name they typed */
  function roomLabel(room) {
    if (!room) return '';
    var name = room.name || '';
    if (window.NokvethI18n && /^public room$/i.test(name.trim())) return window.NokvethI18n.t('Public room');
    return name;
  }

  function paintRoomHeader() {
    var room = state.room.data;
    if (!room) return;
    $('#roomTitle').textContent = roomLabel(room);
    var T = window.NokvethI18n.t;
    var n = (room.members || []).length;
    var bits = [T('room.members') + ' ' + n];
    if (roomSupervisor(room)) bits.push(T('room.youSupervisor'));
    else bits.push(T('room.supervisor') + ': ' + (room.ownerName || T('someone')));
    if (room.closed) bits.push(T('room.closedShort'));
    $('#roomSub').textContent = bits.join(' · ');
    $('#roomSettingsBtn').hidden = !roomSupervisor(room);
    var send = $('#roomSend');
    var canSend = roomPerm(room, 'chat') && !room.closed;
    var input = $('#roomInput');
    if (input) {
      input.disabled = !canSend;
      input.placeholder = room.closed ? 'This room is closed' : (canSend ? 'Message the room' : 'You cannot send here');
    }
    if (send) send.disabled = !canSend;
  }

  function roomMsgHtml(m) {
    if (m.refusal) return refusalHtml(m);
    /* the site's card is not a message and has no sender: it lands in the room
       at the moment it was sent, the same card the public room draws */
    if (m.announcement) return announcementHtml(m);
    var room = state.room.data || {};
    var mine = state.me && same(m.author, state.me.name);
    var isSup = same(m.author, room.ownerName);
    var reactions = reactsOf(m);
    var reactionHtml = Object.keys(reactions).map(function (emoji) {
      var people = reactions[emoji] || [];
      if (!people.length) return '';
      /* reactors are uids; a row written before that was true holds names */
      var isMine = state.me && people.some(function (n) {
        return same(n, state.me.uid) || same(n, state.me.name);
      });
      /* the DM path already resolves a uid to the person's name
         (reactorNames); the room path joined the raw uids, so hovering a
         reaction in a room showed a Firebase id instead of who reacted */
      return '<button type="button" class="reaction' + (isMine ? ' mine' : '') + '" data-room-react="' + esc(emoji) +
        '" data-id="' + esc(m.id) + '" title="' + esc(reactorNames(people).join(', ')) + '"><span>' + emojiHtml(emoji) + '</span><span>' + people.length + '</span></button>';
    }).join('');
    var replyHtml = '';
    if (m.replyTo) {
      var missing = !m.replyTo.text && !m.replyTo.author;
      replyHtml = '<div class="reply-quote' + (missing ? ' missing' : '') + '">' +
        (missing ? '<span>original message was deleted</span>'
          : '<strong>' + esc(m.replyTo.author || 'unknown') + '</strong><span>' + emojiHtml(snippet(m.replyTo.text, 110)) + '</span>') +
        '</div>';
    }
    if (m.deleted) {
      return '<article class="msg deleted' + (mine ? ' mine' : '') + '" data-room-id="' + esc(m.id) + '">' +
        avatarTag(m.author) +
        '<div class="msg-body"><div class="msg-head"><span class="name">' + esc(authorLabel(m.author)) + '</span>' +
        '<time>' + esc(formatTime(m.createdAt)) + '</time></div>' +
        '<div class="bubble"><div class="msg-text deleted-note">This message was deleted</div></div></div></article>';
    }
    var actions = '<div class="msg-actions">' +
      (roomPerm(room, 'reactions') ? '<button type="button" data-room-act="react" data-id="' + esc(m.id) + '" title="React">' + ICON.smile + '</button>' : '') +
      (roomPerm(room, 'reply') ? '<button type="button" data-room-act="reply" data-id="' + esc(m.id) + '" title="Reply">' + ICON.reply + '</button>' : '') +
      ((mine && !room.closed) ? '<button type="button" data-room-act="edit" data-id="' + esc(m.id) + '" title="' + T('تعديل', 'Edit') + '">' + ICON.pencil + '</button>' : '') +
      ((mine || roomSupervisor(room)) ? '<button type="button" data-room-act="delete" data-id="' + esc(m.id) + '" title="Delete">' + ICON.trash + '</button>' : '') +
      '</div>';
    return '<article class="msg' + (mine ? ' mine' : '') + mediaOnly(m) + '" data-room-id="' + esc(m.id) + '" style="' + colourVars(m.author) + '">' +
      avatarTag(m.author) +
      '<div class="msg-body">' +
      '<div class="msg-head"><span class="name' + (isSup ? ' owner' : '') + '">' + esc(authorLabel(m.author)) +
      (isSup ? '<span class="sup-badge">' + T('مشرف', 'Supervisor') + '</span>' : '') + '</span>' +
      '<time>' + esc(formatTime(m.createdAt)) + (m.editedAt ? '<span class="edited">edited</span>' : '') + '</time></div>' +
      '<div class="bubble">' + replyHtml +
      /* a poll in a room is a poll, not its own source text: without this the
         message showed "[poll] Which day? - Friday - Saturday" and the votes
         had nowhere to appear */
      (parsePoll(m.text) ? pollHtml(m, 'room')
        : (m.text ? '<div class="msg-text" dir="auto">' + highlightMentions(m.text) + '</div>' : '')) +
      mediaHtml(m, m.media && m.media.url) +
      /* a video link in a room gets the same play card the main room gives it:
         without this a room could never start a watch at all */
      (m.text && !parsePoll(m.text) ? ytCardHtml(m) : '') +
      '</div>' +
      (reactionHtml && !parsePoll(m.text) ? '<div class="reactions">' + reactionHtml + '</div>' : '') +
      '</div>' + actions + '</article>';
  }

  /* the shape of a conversation while it is being read: avatar, name line,
     message line, at the rhythm the real messages land in, so the area is
     already the right height when they arrive */
  function roomSkeletonHtml() {
    var rows = '';
    for (var i = 0; i < 6; i++) {
      rows += '<div class="sk-msg' + (i % 3 === 1 ? ' mine' : '') + '">' +
        '<span class="sk-ava" aria-hidden="true"></span>' +
        '<span class="sk-lines">' +
          '<span class="sk-line" style="width:' + (46 + (i % 3) * 13) + '%"></span>' +
          '<span class="sk-line short" style="width:' + (24 + (i % 4) * 9) + '%"></span>' +
        '</span>' +
      '</div>';
    }
    return '<div class="msg-skeleton" role="status" aria-label="' +
      esc(T('بنجهّز الرسايل…', 'Loading the messages…')) + '">' + rows + '</div>';
  }

  function renderRoom() {
    watchReactions(state.room.messages);
    var box = $('#roomMsgList');
    if (!box) return;
    var room = state.room.data;
    var scroller = $('#roomMsgs');
    var follow = state.roomAtBottom !== false && nearBottom(scroller);
    var keep = scroller ? scroller.scrollTop : 0;
    var feed = mergedFeed(mergedFeed(mergedFeed((state.room.older || []).concat(state.room.messages), dueAsMessages(state.room.due)),
      inFlowAnnouncements(state.announcements, (state.room.older || []).concat(state.room.messages), state.room.id)),
      inFlowRefusals(state.room.refusals, (state.room.older || []).concat(state.room.messages)));
    /* a room being read is not an empty room: while the read is out, hold the
       message area at its height with a skeleton and say nothing about the room
       being empty. The empty line only belongs to a read that came back empty. */
    var reading = !!state.room.loading && !feed.length;
    box.setAttribute('aria-busy', reading ? 'true' : 'false');
    box.innerHTML = feed.map(roomMsgHtml).join('') || (reading
      ? roomSkeletonHtml()
      : state.room.readFailed
        ? '<div class="dm-empty">' + (ar()
            ? 'الروم دي مقدرتش تتقرا دلوقتي. ده مش معناه إنها اتمسحت — جرّب تفتحها تاني.'
            : 'This room could not be read just now. That does not mean it was deleted. Open it again.') + '</div>'
        : '<div class="dm-empty">' + (room && room.closed ? 'This room is closed.' : 'No messages here yet.') + '</div>');
    ownEmojiNow(box);
    fitCode(box);
    fillCardTitles(box);
    /* a room draws a long message the same way the public room does: the words
       are all there, the bubble just does not grow past a block of them */
    applyReadMore(box);
    if (scroller) {
      if (follow) { pinToBottom(scroller); hideRoomJump(); }
      else scroller.scrollTop = keep;
    }
    paintSchedChips();
    paintOlderButtons();
  }

  function openRoom(id, opts) {
    closeSystem();
    placeWatchStrip(document.getElementById('watchStrip'));
    placeWatchBar(document.getElementById('watchBar'));
    var room = roomById(id);
    if (!room) return;
    if (state.dm.open) closeDM();
    state.room.unsubs.forEach(function (u) { try { u(); } catch (e) {} });
    state.room = { open: true, id: id, data: room, messages: [], older: [], hasMore: false, due: [], mine: [], refusals: [], unsubs: [], replyTo: null, pending: null, readFailed: false, loading: true, seeded: false };
    state.roomAtBottom = true;
    hideRoomJump();
    /* a room replaces the private chat on screen. The DM panel was only closed
       when state.dm.open said so, so a panel left up (a summary, or a DM closed
       without the flag) stayed above the room: the room then rendered in the
       bottom half, and the watch player and the whole conversation were pushed
       down out of the screen */
    $('#dmView').hidden = true;
    $('#roomView').hidden = false;
    /* opened from the System list by somebody who is not in the room: the
       rules would refuse every send, so the box is not offered at all */
    var roomBox = document.getElementById('roomComposer');
    if (roomBox) roomBox.hidden = !!(opts && opts.readOnly);
    $('.chat').classList.add('dm-open');
    $('#sidebar').classList.remove('open');
    $('#drawerScrim').hidden = true;
    paintRoomHeader();
    renderRoom();
    /* a read that never answers must not leave the room on a skeleton for ever */
    setTimeout(function () {
      if (state.room.open && state.room.id === id && state.room.loading) {
        state.room.loading = false;
        renderRoom();
      }
    }, 4000);
    startWatch();
    /* the album belongs to the room on screen, so the sheet follows the room */
    if (window.NokvethAlbum && window.NokvethAlbum.roomChanged) window.NokvethAlbum.roomChanged(id);
    /* the bar belongs to this room now: place it here as well, because
       startWatch() returns early when the watch is already subscribed, and the
       bar then stayed in the previous view - under the conversation, above the
       composer, which is the card that "appears below" */
    placeWatchBar(document.getElementById('watchBar'));
    placeWatchStrip(document.getElementById('watchStrip'));
    var target = { kind: 'room2', roomId: id };
    state.room.unsubs.push(state.backend.watchRoom(id, function (r) {
      if (!r) { closeRoomView(); toast(T('الروم ده اتمسح.', 'That room was deleted.')); return; }
      state.room.data = r;
      state.room.readFailed = false;
      state.room.loading = false;
      paintRoomHeader();
      renderRoom();
      renderRoomsSide();
    }, function () {
      /* the read was refused, so the room is not gone: say which happened */
      state.room.readFailed = true;
      state.room.loading = false;
      renderRoom();
    }));
    if (state.backend.onRefusals) {
      state.room.unsubs.push(state.backend.onRefusals(id, function (list) {
        state.room.refusals = list || [];
        renderRoom();
      }));
    }
    state.room.unsubs.push(state.backend.onRoomMessages(id, function (list) {
      var before = (state.room.messages || []).length;
      var known = {};
      (state.room.messages || []).forEach(function (m) { known[m.id] = true; });
      var seeded = !!state.room.seeded;
      var follow = state.roomAtBottom !== false && nearBottom($('#roomMsgs'));
      state.room.readFailed = false;
      state.room.loading = false;
      state.room.messages = list || [];
      if (!(state.room.older && state.room.older.length)) state.room.hasMore = (list || []).length >= THREAD_PAGE;
      state.room.seeded = true;
      renderRoom();
      var added = Math.max(0, (list || []).length - before);
      if (added && !follow) showRoomJump(state.roomUnread + added);
      /* the room on screen rings for its own new messages and for nothing
         else: opening it, or reading it again, is not an event */
      if (seeded) {
        var fresh = (list || []).filter(function (m) {
          return !known[m.id] && !m.deleted && !(state.me && same(m.author, state.me.name));
        });
        var roomEl = $('#roomView');
        var dmEl = $('#dmView');
        var onScreen = !!(roomEl && !roomEl.hidden && (!dmEl || dmEl.hidden));
        var Notify = window.NokvethNotify;
        var focused = Notify ? Notify.focused() : (!document.hidden && document.hasFocus());
        if (fresh.length && onScreen && focused && window.NokvethSound) window.NokvethSound.receive();
      }
    }, function () {
      state.room.readFailed = true;
      state.room.loading = false;
      renderRoom();
    }));
    state.room.unsubs.push(state.backend.onScheduledDue(target, function (list) {
      state.room.due = list || [];
      renderRoom();
    }));
    state.room.unsubs.push(state.backend.onMyScheduled(target, function (list) {
      state.room.mine = list || [];
      paintSchedChips();
    }));
    renderRoomsSide();
  }

  function closeRoomView() {
    stopWatch();
    startWatch();
    /* back to the public room, which keeps an album of its own */
    if (window.NokvethAlbum && window.NokvethAlbum.roomChanged) window.NokvethAlbum.roomChanged('general');
    state.room.unsubs.forEach(function (u) { try { u(); } catch (e) {} });
    state.room = { open: false, id: '', data: null, messages: [], due: [], mine: [], unsubs: [], replyTo: null, pending: null, seeded: false };
    $('#roomView').hidden = true;
    $('.chat').classList.remove('dm-open');
    var chips = $('#schedChips');
    if (chips) chips.remove();
    renderRoomsSide();
  }

  function roomReply(msg) {
    state.room.replyTo = { id: msg.id, author: msg.author, text: msg.text || (msg.media ? '[' + msg.media.kind + ']' : '') };
    $('#roomReplyWho').textContent = msg.author;
    $('#roomReplySnippet').innerHTML = emojiHtml(snippet(state.room.replyTo.text, 90) || 'attachment');
    $('#roomReplyBar').hidden = false;
    $('#roomInput').focus();
  }

  function roomSend() {
    var room = state.room.data;
    if (!room) return;
    if (!roomPerm(room, 'chat') || room.closed) {
      return toast(room.closed ? T('الروم ده مقفول.', 'This room is closed.') : T('مش مسموح لك ترسل رسايل في الروم ده.', 'You cannot send messages in this room.'));
    }
    var input = $('#roomInput');
    var text = input.value.trim().slice(0, MAX_LEN);
    var media = state.room.pending;
    if (!text && !media) return;
    var reply = state.room.replyTo ? { id: state.room.replyTo.id, author: state.room.replyTo.author, text: snippet(state.room.replyTo.text, 120) } : null;
    $('#roomSend').disabled = true;
    state.backend.sendRoomMessage(state.room.id, { text: text, media: media, replyTo: reply, mentions: mentionUids(text) }).then(function () {
      input.value = '';
      try { input.dispatchEvent(new Event('input', { bubbles: true })); } catch (e) {}
      state.room.pending = null;
      state.room.replyTo = null;
      $('#roomReplyBar').hidden = true;
      var scroller = $('#roomMsgs');
      if (scroller) scroller.scrollTop = scroller.scrollHeight;
    }).catch(function (err) {
      if (refusedText(err)) {
        putBack(input, text);
        showRefusalNote('room');
        return;
      }
      toast(esc(friendlyError(err) || T('مش قادر أبعت.', 'Could not send.')));
    }).then(function () { $('#roomSend').disabled = false; });
  }

  /* ---------- the members panel: who is in, and what each may send ---------- */
  function openRoomMembers() {
    /* The panel belongs to a room, but the button that opens it lives in the
       room header - and a private chat hides that header. So the room is
       resolved here instead of assumed: the open room, else the last one
       opened, else the room this person supervises, else the first room they
       can see. With no room at all the same panel lists the people instead of
       doing nothing. */
    var room = state.room.data || roomById(state.room.id);
    if (!room) {
      var mine = (state.rooms || []).filter(function (r) { return roomSupervisor(r); });
      room = mine[0] || (state.rooms || [])[0] || null;
    }
    if (!room) { openPeoplePanel(); return; }
    var sup = roomSupervisor(room);
    var byUid = {};
    (state.accounts || []).forEach(function (acc) { byUid[acc.uid] = acc; });
    var rows = (room.members || []).map(function (uid) {
      var acc = byUid[uid] || { name: 'Unknown', perms: {} };
      var isMe = state.me && uid === state.me.uid;
      var isOwnerOfRoom = uid === room.ownerUid;
      var cells = ROOM_PERM_LABELS.map(function (pair) {
        var kind = pair[0];
        var roomOn = isOwnerOfRoom ? true : ((room.perms || {})[uid] || {})[kind] === true;
        var accountOn = acc.perms ? acc.perms[kind] !== false : true;
        var on = roomOn && accountOn;
        var disabled = !sup || isMe;
        return '<label class="room-perm' + (accountOn ? '' : ' blocked') + '" title="' + esc(pair[1]) +
          (accountOn ? '' : ' — off on the account itself') + '">' +
          '<input type="checkbox" data-member="' + esc(uid) + '" data-kind="' + esc(kind) + '"' +
          (roomOn ? ' checked' : '') + (disabled ? ' disabled' : '') + '>' +
          '<span>' + esc(pair[1]) + '</span></label>';
      }).join('');
      return '<div class="room-member" data-uid="' + esc(uid) + '">' +
        '<div class="room-member-head">' + avatarTag(acc.name) +
        '<strong>' + esc(acc.name) + (isMe ? ' (you)' : '') + '</strong>' +
        (isOwnerOfRoom ? '<span class="sup-badge">' + T('مشرف', 'Supervisor') + '</span>' : '') +
        (sup && !isOwnerOfRoom ? '<button type="button" class="room-kick" data-kick="' + esc(uid) + '" data-name="' + esc(acc.name) + '">Remove</button>' : '') +
        '</div>' +
        (isOwnerOfRoom ? '<p class="hint">The Supervisor can send everything his own account allows.</p>' : '<div class="room-perms">' + cells + '</div>') +
        '</div>';
    }).join('');

    var addable = (state.accounts || []).filter(function (acc) {
      return acc.uid && (room.members || []).indexOf(acc.uid) === -1 && !isOwnerName(acc.name);
    });
    var root = $('#modalRoot');
    root.innerHTML = '<div class="modal-scrim" id="rmScrim"><div class="modal wide">' +
      '<div class="modal-head"><h3>' + esc(room.name) + ' · ' + window.NokvethI18n.t('room.members') + '</h3><button class="icon-btn" id="rmClose" aria-label="' + T('إغلاق', 'Close') + '">✕</button></div>' +
      '<div class="modal-body">' +
      '<p class="hint">' + window.NokvethI18n.t('room.permsNotePre') + ' <strong>' + window.NokvethI18n.t('room.permsAnd') + '</strong> ' + window.NokvethI18n.t('room.permsNotePost') + '</p>' +
      '<div class="room-members">' + rows + '</div>' +
      (sup ? '<div class="field"><label for="rmAdd">' + T('ضيف حد', 'Add somebody') + '</label><select id="rmAdd"><option value="">' + T('اختار شخص…', 'Pick a person…') + '</option>' +
        addable.map(function (acc) { return '<option value="' + esc(acc.uid) + '">' + esc(acc.name) + '</option>'; }).join('') +
        '</select></div>' : '') +
      '</div>' +
      '<div class="modal-foot">' +
      (sup ? '<button type="button" class="btn primary" id="rmAddGo">' + T('ضيف', 'Add') + '</button>' : '') +
      '<button type="button" class="btn ghost" id="rmDone">' + T('تمام', 'Done') + '</button></div></div></div>';

    function close() { root.innerHTML = ''; }
    $('#rmClose').addEventListener('click', close);
    $('#rmDone').addEventListener('click', close);
    $('#rmScrim').addEventListener('click', function (ev) { if (ev.target.id === 'rmScrim') close(); });
    root.querySelectorAll('[data-member][data-kind]').forEach(function (box) {
      box.addEventListener('change', function () {
        state.backend.setRoomMemberPerm(room.id, box.getAttribute('data-member'), box.getAttribute('data-kind'), box.checked)
          .catch(function (err) { box.checked = !box.checked; toast(esc(friendlyError(err) || T('مش قادر أغيّر ده.', 'Could not change that.'))); });
      });
    });
    root.querySelectorAll('[data-kick]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        var uid = btn.getAttribute('data-kick');
        btn.disabled = true;
        state.backend.removeRoomMember(room.id, uid).then(function () {
          remember(uid, false);
          close();
          openRoomMembers();
          toast(T('اتشال.', 'Removed.'));
        }).catch(function (err) { btn.disabled = false; toast(esc(friendlyError(err) || T('مش قادر أشيلهم.', 'Could not remove them.'))); });
      });
    });
    /* The room's member list is one array that the header, the panel and the
       next open all read. It is moved here the moment the write lands, so the
       count never waits on a snapshot that may arrive after the person has
       already looked. */
    function remember(uid, inRoom) {
      var data = state.room.data;
      if (!data || data.id !== room.id) return;
      var list = (data.members || []).slice();
      var at = list.indexOf(uid);
      if (inRoom && at === -1) list.push(uid);
      if (!inRoom && at !== -1) list.splice(at, 1);
      data.members = list;
      if (data.perms) { if (inRoom) { if (!data.perms[uid]) data.perms[uid] = {}; } else { delete data.perms[uid]; } }
      paintRoomHeader();
    }

    var add = $('#rmAdd');
    var addGo = $('#rmAddGo');
    var adding = false;
    function doAdd() {
      var uid = add ? add.value : '';
      if (!uid) { toast(T('اختار شخص الأول.', 'Pick a person first.')); return; }
      if (adding) return;
      adding = true;
      if (addGo) addGo.disabled = true;
      if (add) add.disabled = true;
      state.backend.addRoomMember(room.id, uid).then(function () {
        adding = false;
        remember(uid, true);
        /* the panel comes back with the new row and the new count in it */
        close();
        openRoomMembers();
        toast(T('اتضاف.', 'Added.'));
      }).catch(function (err) {
        adding = false;
        if (addGo) addGo.disabled = false;
        if (add) add.disabled = false;
        toast(esc(friendlyError(err) || T('مش قادر أضيفهم.', 'Could not add them.')));
      });
    }
    if (add) add.addEventListener('change', doAdd);
    if (addGo) addGo.addEventListener('click', doAdd);
  }

  /* the members panel with no room behind it: the people on the site, which is
     what a person in a private chat is looking for anyway */
  function openPeoplePanel() {
    var rows = (state.accounts || []).filter(function (a) { return a.uid; })
      .sort(function (a, b) { return String(a.name).localeCompare(String(b.name)); })
      .map(function (a) {
        var isMe = state.me && a.uid === state.me.uid;
        return '<div class="room-member" data-uid="' + esc(a.uid) + '"><div class="room-member-head">' +
          avatarTag(a.name) + '<strong>' + esc(a.name) + (isMe ? ' (you)' : '') + '</strong></div></div>';
      }).join('');
    var root = $('#modalRoot');
    root.innerHTML = '<div class="modal-scrim" id="ppScrim"><div class="modal">' +
      '<div class="modal-head"><h3>' + window.NokvethI18n.t('side.members') + '</h3>' +
      '<button class="icon-btn" id="ppClose" aria-label="' + T('إغلاق', 'Close') + '">✕</button></div>' +
      '<div class="modal-body"><div class="room-members">' + (rows || '<p class="hint">' + window.NokvethI18n.t('side.noMembers') + '</p>') + '</div></div>' +
      '<div class="modal-foot"><button type="button" class="btn ghost" id="ppDone">' + T('تمام', 'Done') + '</button></div></div></div>';
    function close() { root.innerHTML = ''; }
    $('#ppClose').addEventListener('click', close);
    $('#ppDone').addEventListener('click', close);
    $('#ppScrim').addEventListener('click', function (ev) { if (ev.target.id === 'ppScrim') close(); });
  }

  /* ---------- the Supervisor's own room settings ---------- */
  function openRoomSettings() {
    var room = state.room.data;
    if (!room || !roomSupervisor(room)) return;
    var root = $('#modalRoot');
    root.innerHTML = '<div class="modal-scrim" id="rsScrim"><div class="modal">' +
      '<div class="modal-head"><h3>' + T('إعدادات الروم', 'Room settings') + '</h3><button class="icon-btn" id="rsClose" aria-label="' + T('اقفل', 'Close') + '">✕</button></div>' +
      '<div class="modal-body">' +
      '<div class="field"><label for="rsName">' + T('اسم الروم', 'Room name') + '</label><input id="rsName" maxlength="32" value="' + esc(room.name) + '"></div>' +
      '<p class="hint">' + T('كل اللي في الروم هيشوف الاسم الجديد. شارة «مشرف» بتفضل معاك.',
        'Everyone in the room sees the name change. The Supervisor badge stays with you.') + '</p>' +
      '<label class="opt-row"><input type="checkbox" id="rsClosed"' + (room.closed ? ' checked' : '') + '>' +
      '<div><strong>' + T('اقفل الروم', 'Close the room') + '</strong><span>' +
      T('الكل هيقرا اللي فيه، ومحدش يقدر يبعت حاجة جديدة.',
        'Everybody keeps reading what is there, nobody can send anything new.') + '</span></div></label>' +
      '<button type="button" class="btn danger" id="rsDelete">' + T('امسح الروم ده', 'Delete this room') + '</button>' +
      '</div>' +
      '<div class="modal-foot"><button type="button" class="btn ghost" id="rsCancel">' + T('إلغاء', 'Cancel') + '</button>' +
      '<button type="button" class="btn primary" id="rsSave">' + T('احفظ', 'Save') + '</button></div></div></div>';
    function close() { root.innerHTML = ''; }
    $('#rsClose').addEventListener('click', close);
    $('#rsCancel').addEventListener('click', close);
    $('#rsScrim').addEventListener('click', function (ev) { if (ev.target.id === 'rsScrim') close(); });
    $('#rsSave').addEventListener('click', function () {
      var patch = { name: $('#rsName').value, closed: $('#rsClosed').checked };
      state.backend.updateRoom(state.room.id, patch).then(function () { close(); toast(T('اتحفظ.', 'Saved.')); })
        .catch(function (err) { toast(esc(friendlyError(err) || T('مش قادر أحفظ.', 'Could not save.'))); });
    });
    $('#rsDelete').addEventListener('click', function () {
      var btn = $('#rsDelete');
      if (btn.getAttribute('data-armed') !== '1') {
        btn.setAttribute('data-armed', '1');
        btn.textContent = 'Tap again to delete for good';
        return;
      }
      btn.disabled = true;
      state.backend.deleteRoom(state.room.id).then(function () {
        close();
        closeRoomView();
        toast(T('الروم اتمسح.', 'Room deleted.'));
      }).catch(function (err) { btn.disabled = false; toast(esc(friendlyError(err) || 'Could not delete it.')); });
    });
  }

  /* Two doors, and both have to be open: the account's own pro permission,
     which is what the rules check, and the plans table's rooms row, which is
     what the owner moves on the Plans page. The row only restricts when it
     exists - an absent row leaves today's behaviour alone, so nobody who has
     rooms now loses them. */
  function roomsPlanAllows() {
    var P = window.NokvethPlans;
    var answer = (P && P.allows) ? P.allows('rooms', myTier()) : null;
    return answer == null ? true : !!answer;
  }

  function openCreateRoom() {
    if (!isPro()) return toast(T('الرومات لحسابات Pro. اطلب من المالك يفعّلها.', 'Rooms are for Pro accounts. Ask the owner to turn it on.'));
    if (!roomsPlanAllows()) return lockToast(myTier() === 'free' ? 'pro' : 'max');
    var root = $('#modalRoot');
    root.innerHTML = '<div class="modal-scrim" id="crScrim"><div class="modal">' +
      '<div class="modal-head"><h3>New room</h3><button class="icon-btn" id="crClose" aria-label="' + T('إغلاق', 'Close') + '">✕</button></div>' +
      '<div class="modal-body">' +
      '<div class="field"><label for="crName">Room name</label><input id="crName" maxlength="32" placeholder="For example: Study group"></div>' +
      '<p class="hint">' + window.NokvethI18n.t('room.supervisorIntro') + '</p>' +
      '</div>' +
      '<div class="modal-foot"><button type="button" class="btn ghost" id="crCancel">Cancel</button>' +
      '<button type="button" class="btn primary" id="crCreate">Create room</button></div></div></div>';
    function close() { root.innerHTML = ''; }
    $('#crClose').addEventListener('click', close);
    $('#crCancel').addEventListener('click', close);
    $('#crScrim').addEventListener('click', function (ev) { if (ev.target.id === 'crScrim') close(); });
    $('#crCreate').addEventListener('click', function () {
      var name = $('#crName').value;
      var btn = $('#crCreate');
      btn.disabled = true;
      state.backend.createRoom(name).then(function (id) {
        close();
        toast(T('الروم اتعمل. ضيف الناس بتوعك من الأعضاء.', 'Room created. Add your people from Members.'));
        setTimeout(function () { if (roomById(id)) openRoom(id); }, 900);
      }).catch(function (err) { btn.disabled = false; toast(esc(friendlyError(err) || T('مش قادر أعمل الروم.', 'Could not create the room.'))); });
    });
  }

  /* ============================================================== scheduled
   * A scheduled message is written to the server now and stays unreadable
   * until its time, by the rules. So it appears on time even if the sender
   * closed the app, and no device can show it early.
   */
  function dueAsMessages(list) {
    return (list || []).map(function (s) {
      return {
        id: s.id, author: s.fromName, text: s.text, media: s.media, replyTo: s.replyTo,
        createdAt: s.at, reactions: {}, deleted: false, scheduled: true
      };
    });
  }
  function mergedFeed(base, due) {
    var seen = {}, out = [];
    (base || []).forEach(function (m) { if (!seen[m.id]) { seen[m.id] = 1; out.push(m); } });
    (due || []).forEach(function (m) { if (!seen[m.id]) { seen[m.id] = 1; out.push(m); } });
    return out.sort(function (x, y) { return (x.createdAt || 0) - (y.createdAt || 0); });
  }

  function activeTarget() {
    if (state.room.open) return { kind: 'room2', roomId: state.room.id };
    if (state.dm.open && state.dm.convId) return { kind: 'dm', convId: state.dm.convId, toUid: state.dm.uid };
    return { kind: 'room' };
  }
  function pendingList() {
    if (state.room.open) return state.room.mine || [];
    if (state.dm.open) return state.sched.dmMine || [];
    return state.sched.mainMine || [];
  }
  function activeComposer() {
    if (state.room.open) return $('#roomComposer');
    if (state.dm.open) return $('#dmComposer');
    return $('#composer');
  }

  function paintSchedChips() {
    var composer = activeComposer();
    if (!composer) return;
    var chips = $('#schedChips');
    var list = pendingList().filter(function (s) { return s.at > Date.now() - 60000; });
    if (!list.length) { if (chips) chips.remove(); return; }
    if (!chips) {
      chips = document.createElement('div');
      chips.id = 'schedChips';
      chips.className = 'sched-chips';
      composer.parentNode.insertBefore(chips, composer);
    }
    chips.innerHTML = list.map(function (s) {
      return '<div class="sched-chip"><span class="sched-when">' + esc(whenLabel(s.at)) + '</span>' +
        '<span class="sched-text">' + emojiHtml(snippet(s.text || (s.media ? '[' + s.media.kind + ']' : ''), 60)) + '</span>' +
        '<button type="button" class="icon-btn" data-cancel-sched="' + esc(s.id) + '" title="Cancel">✕</button></div>';
    }).join('');
    chips.querySelectorAll('[data-cancel-sched]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        var id = btn.getAttribute('data-cancel-sched');
        state.backend.cancelScheduled(activeTarget(), id).then(function () { toast(T('اتلغى.', 'Cancelled.')); })
          .catch(function (err) { toast(esc(friendlyError(err) || T('مش قادر ألغي.', 'Could not cancel.'))); });
      });
    });
  }

  function whenLabel(at) {
    var d = new Date(at);
    var now = new Date();
    var sameDay = d.toDateString() === now.toDateString();
    var time = d.toLocaleTimeString(localeTag(), { hour: '2-digit', minute: '2-digit' });
    if (sameDay) return window.NokvethI18n.t('Today') + ' ' + time;
    return d.toLocaleDateString(localeTag(), { day: 'numeric', month: 'short' }) + ' ' + time;
  }

  /* the schedule dialog: one time field, then it is on the server */
  function openScheduleDialog(opts) {
    opts = opts || {};
    var target = activeTarget();
    var input = opts.input ? opts.input : $('#input');
    var text = (opts.text !== undefined ? opts.text : (input ? input.value : '')).trim().slice(0, MAX_LEN);
    var media = opts.media || null;
    if (!text && !media) return toast(T('اكتب الرسالة الأول وبعدين اختار وقت.', 'Write the message first, then pick a time.'));
    if (target.kind === 'room2') {
      var room = state.room.data;
      if (!roomPerm(room, 'chat') || room.closed) return toast(T('مش مسموح لك ترسل هنا.', 'You cannot send here.'));
    } else if (target.kind === 'dm' && !inOwnerChat() && !canDm()) return dmRefused();
    else if (target.kind === 'room' && !can('chat')) return permRefused('Chat');

    var soon = new Date(Date.now() + 10 * 60000);
    var pad = function (n) { return String(n).padStart(2, '0'); };
    var value = soon.getFullYear() + '-' + pad(soon.getMonth() + 1) + '-' + pad(soon.getDate()) +
      'T' + pad(soon.getHours()) + ':' + pad(soon.getMinutes());
    var root = $('#modalRoot');
    root.innerHTML = '<div class="modal-scrim" id="scScrim"><div class="modal">' +
      '<div class="modal-head"><h3>Send later</h3><button class="icon-btn" id="scClose" aria-label="' + T('إغلاق', 'Close') + '">✕</button></div>' +
      '<div class="modal-body">' +
      '<div class="sched-preview">' + emojiHtml(snippet(text, 160) || 'attachment') + '</div>' +
      '<div class="field"><label for="scWhen">When</label><input id="scWhen" type="datetime-local" value="' + value + '"></div>' +
      '<p class="hint">The message is on the server now and stays unreadable until that minute, for everybody, even with the console open. It arrives on time whether this app is open or not.</p>' +
      '</div>' +
      '<div class="modal-foot"><button type="button" class="btn ghost" id="scCancel">Cancel</button>' +
      '<button type="button" class="btn primary" id="scSet">Schedule</button></div></div></div>';
    function close() { root.innerHTML = ''; }
    $('#scClose').addEventListener('click', close);
    $('#scCancel').addEventListener('click', close);
    $('#scScrim').addEventListener('click', function (ev) { if (ev.target.id === 'scScrim') close(); });
    $('#scSet').addEventListener('click', function () {
      var when = $('#scWhen').value;
      var at = when ? new Date(when).getTime() : 0;
      if (!at || at < Date.now() + 30000) return toast(T('اختار وقت بعد نص دقيقة على الأقل.', 'Pick a time at least half a minute from now.'));
      if (at > Date.now() + 7 * 24 * 60 * 60 * 1000) return toast(T('أبعد وقت للجدولة أسبوع قدام.', 'The furthest you can schedule is one week ahead.'));
      var btn = $('#scSet');
      btn.disabled = true;
      state.backend.scheduleMessage(target, { text: text, media: media, at: at, replyTo: null }).then(function () {
        close();
        if (opts.input) opts.input.value = '';
        if (opts.clearMedia) opts.clearMedia();
        toast(T('اتظبط على ', 'Scheduled for ') + whenLabel(at) + '.');
        paintSchedChips();
      }).catch(function (err) {
        btn.disabled = false;
        if (refusedText(err)) { showRefusalNote(activeTarget().kind === 'dm' ? 'dm' : (state.room.open ? 'room' : 'main')); return; }
        toast(esc(friendlyError(err) || T('مش قادر أجدولها.', 'Could not schedule it.')));
      });
    });
  }

  /* the two streams for one target: what is due, and what is still mine */
  function watchScheduledFor(target, dueKey, mineKey, after) {
    var due = state.backend.onScheduledDue(target, function (list) {
      state.sched[dueKey] = list || [];
      if (after) after();
    });
    var mine = state.backend.onMyScheduled(target, function (list) {
      state.sched[mineKey] = list || [];
      paintSchedChips();
      if (after) after();
    });
    return function () { try { due(); } catch (e) {} try { mine(); } catch (e) {} };
  }


  /* ---------- the room view's own events ---------- */
  function openRoomReactionPicker(anchor, id) {
    closeReactionPicker();
    var rect = anchor.getBoundingClientRect();
    var pop = document.createElement('div');
    pop.className = 'react-pop';
    pop.innerHTML = EMOJIS.map(function (e) {
      return '<button type="button" data-emoji="' + e + '">' + e + '</button>';
    }).join('');
    document.body.appendChild(pop);
    var top = rect.top - pop.offsetHeight - 6;
    if (top < 8) top = rect.bottom + 6;
    pop.style.top = top + 'px';
    pop.style.left = Math.max(8, Math.min(rect.left, window.innerWidth - pop.offsetWidth - 12)) + 'px';
    pop.addEventListener('click', function (ev) {
      var btn = ev.target.closest('[data-emoji]');
      if (!btn) return;
      closeReactionPicker();
      state.backend.setRoomReaction(state.room.id, id, btn.getAttribute('data-emoji'))
        .catch(function (err) { toast(esc(friendlyError(err) || T('مش قادر أتفاعل.', 'Could not react.'))); });
    });
    setTimeout(function () { document.addEventListener('click', closeReactionPicker, { once: true }); }, 0);
  }

  function openRoomStickers() {
    var root = $('#modalRoot');
    var list = state.stickers || builtinStickers();
    root.innerHTML = '<div class="modal-scrim" id="rs2Scrim"><div class="modal">' +
      '<div class="modal-head"><h3>Stickers</h3><button class="icon-btn" id="rs2Close" aria-label="' + T('إغلاق', 'Close') + '">✕</button></div>' +
      '<div class="modal-body"><div class="sticker-grid">' +
      list.map(function (s, i) {
        return '<button type="button" class="sticker-tile" data-i="' + i + '"><img src="' + esc(s.url) + '" alt="' + esc(s.name || 'sticker') + '"></button>';
      }).join('') +
      '</div></div></div></div>';
    function close() { root.innerHTML = ''; }
    $('#rs2Close').addEventListener('click', close);
    $('#rs2Scrim').addEventListener('click', function (ev) { if (ev.target.id === 'rs2Scrim') close(); });
    root.querySelectorAll('[data-i]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        var sticker = list[Number(btn.getAttribute('data-i'))];
        close();
        if (!sticker) return;
        if (!roomPerm(state.room.data, 'stickers')) return toast(T('الستيكرات مش مسموحة لك في الروم ده.', 'Stickers are not allowed for you in this room.'));
        state.backend.sendRoomMessage(state.room.id, {
          text: '',
          media: { url: sticker.url, name: sticker.name || 'sticker', type: 'image/png', size: 0, kind: 'sticker' },
          replyTo: null
        }).catch(function (err) { toast(esc(friendlyError(err) || T('مش قادر أبعت الستيكر.', 'Could not send the sticker.'))); });
      });
    });
  }

  /* the same grid as the room, sent into the private thread instead */
  function openDmStickers() {
    if (!state.dm.open || !state.dm.convId) return toast(T('افتح المحادثة الأول.', 'Open the conversation first.'));
    var root = $('#modalRoot');
    var list = state.stickers || builtinStickers();
    root.innerHTML = '<div class="modal-scrim" id="dsScrim"><div class="modal">' +
      '<div class="modal-head"><h3>Stickers</h3><button class="icon-btn" id="dsClose" aria-label="' + T('إغلاق', 'Close') + '">✕</button></div>' +
      '<div class="modal-body"><div class="sticker-grid">' +
      list.map(function (s, i) {
        return '<button type="button" class="sticker-tile" data-i="' + i + '"><img src="' + esc(s.url) + '" alt="' + esc(s.name || 'sticker') + '"></button>';
      }).join('') +
      '</div></div></div></div>';
    function close() { root.innerHTML = ''; }
    $('#dsClose').addEventListener('click', close);
    $('#dsScrim').addEventListener('click', function (ev) { if (ev.target.id === 'dsScrim') close(); });
    root.querySelectorAll('[data-i]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        var sticker = list[Number(btn.getAttribute('data-i'))];
        close();
        if (!sticker || !state.dm.convId) return;
        state.backend.sendDirect(state.dm.convId, state.dm.uid, {
          text: '',
          media: { url: sticker.url, name: sticker.name || 'sticker', type: 'image/png', size: 0, kind: 'sticker' }
        }).catch(function (err) { toast(esc(friendlyError(err) || T('مش قادر أبعت الستيكر.', 'Could not send the sticker.'))); });
      });
    });
  }

  function roomEditDialog(msg) {
    var root = $('#modalRoot');
    root.innerHTML = '<div class="modal-scrim" id="reScrim"><div class="modal">' +
      '<div class="modal-head"><h3>Edit message</h3><button class="icon-btn" id="reClose" aria-label="' + T('إغلاق', 'Close') + '">✕</button></div>' +
      '<div class="modal-body"><div class="field"><label for="reText">Message</label>' +
      '<textarea id="reText" rows="4" maxlength="20000">' + esc(msg.text || '') + '</textarea></div></div>' +
      '<div class="modal-foot"><button type="button" class="btn ghost" id="reCancel">Cancel</button>' +
      '<button type="button" class="btn primary" id="reSave">Save</button></div></div></div>';
    function close() { root.innerHTML = ''; }
    $('#reClose').addEventListener('click', close);
    $('#reCancel').addEventListener('click', close);
    $('#reScrim').addEventListener('click', function (ev) { if (ev.target.id === 'reScrim') close(); });
    $('#reSave').addEventListener('click', function () {
      var text = $('#reText').value.trim();
      if (!text) return toast(T('اكتب حاجة الأول.', 'Write something first.'));
      state.backend.editRoomMessage(state.room.id, msg.id, text).then(close)
        .catch(function (err) { toast(esc(friendlyError(err) || T('مش قادر أعدّل.', 'Could not edit.'))); });
    });
  }

  function wireRoomsUI() {
    if (state.roomsWired) return;
    state.roomsWired = true;

    $('#newRoomBtn').addEventListener('click', openCreateRoom);
    $('#roomsList').addEventListener('click', function (ev) {
      var row = ev.target.closest('[data-room-id]');
      if (row) openRoom(row.getAttribute('data-room-id'));
    });
    $('#roomBack').addEventListener('click', closeRoomView);
    $('#roomMembersBtn').addEventListener('click', openRoomMembers);
    var dmMembers = $('#dmMembersBtn');
    if (dmMembers) dmMembers.addEventListener('click', openRoomMembers);
    $('#roomSettingsBtn').addEventListener('click', openRoomSettings);
    $('#roomReplyCancel').addEventListener('click', function () {
      state.room.replyTo = null;
      $('#roomReplyBar').hidden = true;
    });
    $('#roomComposer').addEventListener('submit', function (ev) { ev.preventDefault(); roomSend(); });
    $('#roomInput').addEventListener('input', function () {
      maybeMention($('#roomInput'), $('#roomMentionMenu'));
    });
    var roomPollBtn = $('#roomPollBtn');
    if (roomPollBtn) roomPollBtn.addEventListener('click', function () { openPollComposer('room'); });
    $('#roomInput').addEventListener('keydown', function (ev) {
      if (mentionKey(ev, $('#roomInput'), $('#roomMentionMenu'))) return;
      if (ev.key === 'Enter' && !ev.shiftKey) { ev.preventDefault(); roomSend(); }
    });
    $('#roomAttach').addEventListener('click', function () {
      var file = document.createElement('input');
      file.type = 'file';
      file.accept = 'image/*,video/*';
      file.addEventListener('change', function () {
        if (file.files && file.files[0]) handleFile(file.files[0]);
      });
      file.click();
    });
    $('#roomStickerBtn').addEventListener('click', openRoomStickers);
    $('#roomScheduleBtn').addEventListener('click', function (ev) {
      hintOnce('schedule', window.NokvethI18n.t('hint.schedule'), ev.currentTarget);
      openScheduleDialog({
        input: $('#roomInput'),
        media: state.room.pending,
        clearMedia: function () { state.room.pending = null; }
      });
    });
    $('#roomVoiceBtn').addEventListener('click', function () {
      if (!roomPerm(state.room.data, 'voiceNotes')) return toast(T('الفويس نوت مش مسموح لك في الروم ده.', 'Voice notes are not allowed for you in this room.'));
      recTarget = 'room';
      startRecording();
      var bar = $('#roomRecBar');
      if (bar) {
        bar.hidden = false;
        recComposer(true, $('#roomComposer'));
        $('#roomRecTime').textContent = '0:00';
        var tick = setInterval(function () {
          var el = $('#roomRecTime');
          if (!el || bar.hidden) { clearInterval(tick); return; }
          el.textContent = formatDur((Date.now() - recStart) / 1000);
        }, 250);
      }
    });
    $('#roomRecSend').addEventListener('click', function () {
      stopRecording(true);
      $('#roomRecBar').hidden = true;
    });
    $('#roomRecCancel').addEventListener('click', function () {
      stopRecording(false);
      $('#roomRecBar').hidden = true;
    });
    $('#roomMsgList').addEventListener('click', function (ev) {
      var pollOpt = ev.target.closest('[data-poll]');
      if (pollOpt) {
        castVote(pollOpt.getAttribute('data-id'), Number(pollOpt.getAttribute('data-poll')), pollOpt.getAttribute('data-place') || 'room');
        return;
      }
      var reactBtn = ev.target.closest('[data-room-react]');
      if (reactBtn) {
        state.backend.setRoomReaction(state.room.id, reactBtn.getAttribute('data-id'), reactBtn.getAttribute('data-room-react'))
          .catch(function (err) { toast(esc(friendlyError(err) || T('مش قادر أتفاعل.', 'Could not react.'))); });
        return;
      }
      var act = ev.target.closest('[data-room-act]');
      if (!act) return;
      var id = act.getAttribute('data-id');
      var msg = (state.room.messages || []).filter(function (m) { return m.id === id; })[0] ||
                dueAsMessages(state.room.due).filter(function (m) { return m.id === id; })[0];
      if (!msg) return;
      var kind = act.getAttribute('data-room-act');
      if (kind === 'react') return openRoomReactionPicker(act, id);
      if (kind === 'reply') return roomReply(msg);
      if (kind === 'edit') return roomEditDialog(msg);
      if (kind === 'delete') {
        askDelete().then(function (ok) {
          if (!ok) return;
          state.backend.deleteRoomMessage(state.room.id, id)
            .catch(function (err) { toast(esc(friendlyError(err) || T('مش قادر أمسح.', 'Could not delete.'))); });
        });
      }
    });

    /* the schedule buttons of the other two composers */
    $('#scheduleBtn').addEventListener('click', function (ev) {
      if (!planAllows('schedule', 'pro')) return lockToast('pro');
      hintOnce('schedule', window.NokvethI18n.t('hint.schedule'), ev.currentTarget);
      openScheduleDialog({ input: $('#input'), media: state.pendingMedia, clearMedia: clearPendingMedia });
    });
    $('#dmScheduleBtn').addEventListener('click', function (ev) {
      if (!planAllows('schedule', 'pro')) return lockToast('pro');
      hintOnce('schedule', window.NokvethI18n.t('hint.schedule'), ev.currentTarget);
      openScheduleDialog({ input: $('#dmInput') });
    });
  }

  /* ---------------- the assistant's door into the app --------------
   * The AI in the System chat is given this, and only this: the reads the
   * owner can do by hand, the screens he can open by hand, and the few writes
   * that app.js already has. It never holds a backend of its own, so nothing
   * it says can reach further than the person reading it could reach by hand.
   * Everything that changes what other people see is drawn by assets/ai.js as
   * a card with a button, and a button is pressed by a human.
   */
  /* the album's rank alphabet, written the way assets/album.js writes it:
     the same digits, the same middle, so an order set by the chat and an order
     set by the album screen are the same order */
  var SYS_RANK_DIGITS = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz';
  function sysRankAfter(a) {
    a = String(a || '');
    if (!a) return SYS_RANK_DIGITS.charAt(31);
    var i = a.length - 1;
    var d = SYS_RANK_DIGITS.indexOf(a.charAt(i));
    if (d < 0) return a + SYS_RANK_DIGITS.charAt(31);
    if (d < SYS_RANK_DIGITS.length - 1) return a.slice(0, i) + SYS_RANK_DIGITS.charAt(d + 1);
    return a + SYS_RANK_DIGITS.charAt(31);
  }

  window.NokvethSys = {
    t: T,
    me: function () { return state.me; },
    /* the assistant answers for the owner only, on top of the screen itself
       being owner-only: a signed-in member who reached the console by hand
       still cannot drive it */
    isOwner: function () { return !!(state.me && (state.me.admin || isOwnerIdentity())); },
    fold: sysFold,
    say: function (text) { sysPush(sysSay(text)); },
    card: function (o) { sysPush(sysCard(o)); },
    pushRaw: function (html) {
      SYS.log.push({ html: html, node: null, at: Date.now() });
      sysPaint();
      return SYS.log.length - 1;
    },
    dropAt: function (i) {
      if (i < 0 || i >= SYS.log.length) return;
      SYS.log.splice(i, 1);
      if (SYS.screen > i) SYS.screen -= 1;
      sysPaint();
    },
    handle: function (text) { sysHandle(text); },
    accounts: function () {
      return (state.accounts || []).map(function (a) { return { uid: a.uid, name: a.name }; });
    },
    rooms: function () {
      return (state.rooms || []).map(function (r) { return { id: r.id, name: r.name }; });
    },
    /* the assistant's own readers and writers: the album the room keeps, the
       threads a delete can reach, and the System chat's own log */
    albums: function () {
      var b = state.backend;
      if (!b || !b.albumsOnce) return Promise.resolve([]);
      /* one query per room he can read. Reading the whole collection at once
         is refused by the rules (an album is gated by its room), and the
         refusal was swallowed, so the assistant kept saying the site had no
         albums while the room had one. */
      var keys = ['general'];
      (state.rooms || []).forEach(function (r) { if (r && r.id && keys.indexOf(r.id) < 0) keys.push(r.id); });
      var seen = {};
      return Promise.all(keys.map(function (k) {
        return b.albumsOnce(k).catch(function () { return []; });
      })).then(function (lists) {
        var list = [];
        lists.forEach(function (l) {
          (l || []).forEach(function (a) {
            if (a && a.id && !seen[a.id]) { seen[a.id] = 1; list.push(a); }
          });
        });
        return Promise.all(list.slice(0, 12).map(function (a) {
          return b.albumItemsOnce(a.id).then(function (items) {
            items = items || [];
            return {
              id: a.id, name: a.name, roomKey: a.roomKey || '',
              count: items.length,
              titles: items.slice(0, 8).map(function (i) { return i.title || i.videoId; }),
              lastRank: items.length ? items[items.length - 1].rank : ''
            };
          });
        }));
      }).catch(function () { return []; });
    },
    addSong: function (albumId, row) {
      var b = state.backend;
      if (!b || !b.addAlbumItem) return Promise.reject(new Error('Not ready.'));
      /* the song lands at the end of the list, in the same rank alphabet the
         album screen writes, so the two never disagree about the order */
      return b.albumItemsOnce(albumId).then(function (items) {
        var last = items && items.length ? String(items[items.length - 1].rank || '') : '';
        row = row || {};
        row.rank = sysRankAfter(last);
        return b.addAlbumItem(albumId, row);
      });
    },
    /* the private list keeps the other person's name and uid under
       otherName/otherUid, not name: read as name it came back empty, so a
       clear aimed at a person could not find them and fell through to
       whatever conversation happened to be the only one. */
    threads: function () {
      return (state.threads || []).map(function (t) {
        return { id: t.id, name: t.otherName || t.name || t.title || '', uid: t.otherUid || '' };
      });
    },
    /* the private chat he was last inside. He opens the System chat to talk
       about it, and closing the conversation must not erase which one he
       meant a second later. */
    lastChat: function () { return state.lastChat || null; },
    /* the conversation he is sitting in: a private chat left open behind the
       System chat, a room, or the System chat itself. A clear he asks for in
       plain words means the one on screen unless he names another. */
    place: function () {
      if (state.dm && state.dm.open && state.dm.convId) {
        return { where: 'dm', name: state.dm.name || '', convId: state.dm.convId, uid: state.dm.uid || '' };
      }
      if (state.room && state.room.open && state.room.id) {
        return { where: 'room', name: (state.room.data && state.room.data.name) || '', roomId: state.room.id };
      }
      return { where: 'system', name: 'System', convId: '' };
    },
    /* no count: the whole log. A count: the newest that many rows before his
       own command, named by the id the chat read, and the number that comes
       back is measured by reading the log again - never the number of deletes
       that merely resolved. The feed is then rebuilt from that read, so what
       he sees is what the store holds. */
    clearSystemChat: function (count) {
      var b = state.backend;
      if (!b || !b.clearSystemLog) return Promise.reject(new Error('Not ready.'));
      var many = Number(count) > 0 ? Math.min(Number(count), 300) : 0;
      /* the store itself, not the cache: a cached read holds rows that are
         already gone, and deleting one of those resolves without removing
         anything */
      var read = function () {
        return b.systemLog ? Promise.resolve(b.systemLog(300, true)).catch(function () { return []; })
          : Promise.resolve([]);
      };
      var rebuild = function (rows) {
        SYS.log = (rows || []).map(function (n) { return { html: sysNodeHtml(n), node: n, at: Number(n && n.at) || 0 }; });
        SYS.screen = -1;
        SYS.reopen = null;
        sysPaint();
      };
      if (!many) {
        return b.clearSystemLog().then(function (n) {
          SYS.log = [];
          SYS.screen = -1;
          sysPaint();
          return n;
        });
      }
      var cut = Number(SYS.ownerAt) || 0;
      var want = [];
      var goneIn = function (rows) {
        var left = {};
        (rows || []).forEach(function (r) { left[r.id] = 1; });
        return want.filter(function (r) { return !left[r.id]; }).length;
      };
      return read().then(function (rows) {
        var older = (rows || []).filter(function (r) { return !cut || (Number(r.at) || 0) < cut; });
        /* a few more than asked for, so an id that turns out to be gone already
           does not eat into the count he asked for */
        want = older.slice(Math.max(0, older.length - (many + 6)));
        if (!want.length) return 0;
        /* newest first: a counted clear takes the rows closest to his command */
        if (b.deleteSystemNodes) return b.deleteSystemNodes(want.slice().reverse().map(function (r) { return r.id; }), many);
        return b.clearSystemLog(many, cut);
      }).then(function (gone) {
        /* the number is what the store confirmed row by row; the feed is then
           redrawn from a fresh read, and a read that fails leaves it alone
           rather than emptying it */
        return read().then(function (after) {
          if (after && after.length) rebuild(after);
          return gone;
        }, function () { return gone; });
      });
    },
    clearThread: function (convId) { return deleteConversation(convId); },
    /* the chat he is actually in: a private conversation left open behind the
       System chat, a room, or the public room. A clear he asks for in plain
       words needs to know which conversation he means, and the sentence alone
       often does not say. */
    place: function () {
      if (state.dm && state.dm.open && state.dm.convId) {
        return { where: 'dm', name: state.dm.name || '', convId: state.dm.convId, uid: state.dm.uid || '' };
      }
      if (state.room && state.room.open && state.room.id) {
        return { where: 'room', name: (state.room.data && state.room.data.name) || '', roomId: state.room.id, convId: '' };
      }
      return { where: 'system', name: 'System', convId: '' };
    },
    /* how many messages a conversation still holds, so a clear is reported as
       what actually happened instead of what was attempted */
    threadCount: function (convId) {
      var be = state.backend;
      var fs = be && be._fs;
      var db = (be && be.db) || null;
      if (!fs || !convId) return Promise.resolve(-1);
      return fs.getDocs(fs.collection(db, 'conversations', convId, 'messages'))
        .then(function (snap) { return snap.size; }).catch(function () { return -1; });
    },
    openDM: function (uid, name) { openDM(uid, name); },
    openRoom: function (id) { openRoom(id); },
    announce: function (text) { sysAnnounce(text); },
    summary: function () { sysSummary(); },
    backup: function () { sysBackup(); },
    screens: {
      commands: sysCmdList,
      list: sysListScreen,
      texts: sysTextsScreen,
      members: sysMembersScreen,
      plans: sysPlansScreen,
      prayer: sysPrayerScreen,
      lock: sysLockScreen,
      chats: sysChatsScreen,
      rooms: sysRoomsScreen,
      numbers: sysNumbers,
      song: function () {
        if (window.NokvethSong && window.NokvethSong.sysCommand) window.NokvethSong.sysCommand();
        else sysPush(sysSay(T('الصفحة مش محمّلة بالكامل.', 'The page is not fully loaded.')));
      },
      recordings: sysRecordingsScreen,
      backup: sysBackup,
      summary: sysSummary
    },
    counts: function () {
      var accounts = (state.accounts || []).length;
      var online = (state.online || []).length;
      var job = state.backend && state.backend.roomNumbers
        ? state.backend.roomNumbers() : Promise.resolve({ total: null });
      return Promise.resolve(job).then(function (n) {
        return { accounts: accounts, online: online, messages: (n && n.total != null) ? n.total : null };
      });
    },
    texts: function () {
      var b = state.backend || {};
      function read(fn) {
        if (!fn) return Promise.resolve('');
        return Promise.resolve(fn.call(b)).catch(function () { return ''; });
      }
      return Promise.all([read(b.getGreeting), read(b.getWarning), read(b.getOwnerChat)])
        .then(function (v) { return { greeting: v[0] || '', warning: v[1] || '', ownerChat: v[2] || '' }; });
    },
    setText: function (which, text) {
      var map = { greeting: 'setGreeting', warning: 'setWarning', ownerChat: 'setOwnerChat' };
      var fn = state.backend && state.backend[map[which]];
      if (!fn) return Promise.reject(new Error('unknown text'));
      return Promise.resolve(fn.call(state.backend, String(text || '')));
    },
    adminWords: function () {
      return sysAdmin().then(function (a) { return (a.blockedWords || []).slice(); });
    },
    saveWords: function (list) { return sysSaveWords(list); },
    prayer: function () { return sysPrayerDraftNow(); },
    prayerSave: function (d) { SYS.prayerDraft = d; sysPrayerSave(); },
    lock: function () { return sysLockDraftNow(); },
    lockSave: function (d) { SYS.lockDraft = d; sysLockSave(); },
    setTier: function (uid, tier) {
      if (!state.backend || !state.backend.setTier) return Promise.reject(new Error('not available'));
      return Promise.resolve(state.backend.setTier(uid, tier));
    },
    removeMember: function (uid, name) {
      if (!state.backend || !state.backend.ownerRemoveAccount) return Promise.reject(new Error('not available'));
      return Promise.resolve(state.backend.ownerRemoveAccount(uid, name));
    },
    /* ---- live reads ----
       Every one of these reads the same state the matching screen reads, so
       the assistant answers with the app's own numbers instead of sending him
       to open a screen. Nothing here writes. */
    nowInfo: function () {
      var d = new Date();
      function fmt(o) { try { return new Intl.DateTimeFormat('ar-EG', o).format(d); } catch (e) { return ''; } }
      return {
        time: fmt({ hour: '2-digit', minute: '2-digit', timeZone: 'Africa/Cairo' }),
        date: fmt({ weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Africa/Cairo' }),
        tz: 'Africa/Cairo'
      };
    },
    plansInfo: function () {
      return Promise.resolve(sysPlansLoad()).then(function () {
        var prices = (SYS.plans && SYS.plans.prices) || {};
        var hidden = (SYS.plans && SYS.plans.hidden) || {};
        return {
          rows: sysPlanRows().map(function (r) {
            return { id: r.id, ar: r.ar || r.en || r.k, en: r.en || r.ar || r.k, free: r.free, pro: r.pro, max: r.max };
          }),
          prices: { free: prices.free, pro: prices.pro, max: prices.max, per: prices.perAr || prices.perEn || '' },
          hidden: { free: !!hidden.free, pro: !!hidden.pro, max: !!hidden.max }
        };
      });
    },
    planPatch: function (op) {
      op = op || {};
      return Promise.resolve(sysPlansLoad()).then(function () {
        var rows = sysPlanRows();
        var prices = JSON.parse(JSON.stringify((SYS.plans && SYS.plans.prices) || {}));
        var hidden = JSON.parse(JSON.stringify((SYS.plans && SYS.plans.hidden) || {}));
        var tiers = ['free', 'pro', 'max'];
        if (op.op === 'cell') {
          rows.forEach(function (r) { if (r.id === op.row && tiers.indexOf(op.tier) >= 0) r[op.tier] = !!op.on; });
        } else if (op.op === 'price') {
          if (tiers.indexOf(op.tier) >= 0) prices[op.tier] = String(op.value == null ? '' : op.value);
        } else if (op.op === 'hide') {
          if (tiers.indexOf(op.tier) >= 0) hidden[op.tier] = !!op.on;
        } else if (op.op === 'add') {
          var label = String(op.ar || op.en || '').trim().slice(0, 60);
          if (!label) return Promise.reject(new Error('no label'));
          rows.push({
            id: 'r' + (rows.length + 1) + 'x' + Math.random().toString(36).slice(2, 6),
            k: '', g: 'custom', gAr: 'مخصص', en: label, ar: label,
            free: !!op.free, pro: !!op.pro, max: !!op.max
          });
        } else if (op.op === 'remove') {
          rows = rows.filter(function (r) { return r.id !== op.row; });
        }
        return sysPlansSave({ rows: rows, prices: prices, hidden: hidden, showOnUpgrade: !!(SYS.plans && SYS.plans.showOnUpgrade) });
      });
    },
    scheduled: function () {
      if (!state.backend || !state.backend.listScheduledAll) return Promise.resolve([]);
      return Promise.resolve(state.backend.listScheduledAll()).catch(function () { return []; });
    },
    onlineNames: function () {
      return (state.online || []).map(function (o) { return (o && o.name) || ''; }).filter(Boolean);
    },
    themeInfo: function () {
      var cur = normaliseTheme(document.documentElement.getAttribute('data-theme'));
      return {
        current: cur.id, name: cur.name,
        list: THEMES.map(function (t) { return { id: t.id, name: t.name, free: !!t.free }; })
      };
    },
    setTheme: function (id) { return pickTheme(String(id || '')); },
    /* a picture in a room: the same message a photo from the phone makes, with
       the media object the bubble already knows how to draw */
    sendPicture: function (roomId, url, name, caption) {
      if (!state.backend || !state.backend.sendRoomMessage) return Promise.reject(new Error('not available'));
      var u = String(url || '').trim();
      if (!/^https:\/\//i.test(u)) return Promise.reject(new Error('picture_url'));
      return Promise.resolve(state.backend.sendRoomMessage(roomId || PUBLIC_ROOM, {
        text: String(caption || ''),
        media: { kind: 'image', url: u, name: String(name || 'صورة'), type: 'image/jpeg', size: 0 },
        replyTo: null
      }));
    },
    sendRoomMessage: function (roomId, text) {
      if (!state.backend || !state.backend.sendRoomMessage) return Promise.reject(new Error('not available'));
      return Promise.resolve(state.backend.sendRoomMessage(roomId || PUBLIC_ROOM, {
        text: String(text || ''), media: null, replyTo: null
      }));
    },
    createRoom: function (name) {
      if (!state.backend || !state.backend.createRoom) return Promise.reject(new Error('not available'));
      return Promise.resolve(state.backend.createRoom(String(name || '')));
    },
    roomsInfo: function () {
      return (state.rooms || []).map(function (r) {
        return {
          id: r.id, name: r.name,
          owner: r.ownerName || r.owner || '',
          members: (r.members || []).length,
          at: r.at || r.lastAt || r.lastMessageAt || null
        };
      });
    },
    /* removing what the assistant can see, so a delete is always about a
       named thing: the list it reads, the search it uses, and the two deletes
       the app already has */
    announcements: function () {
      if (!state.backend || !state.backend.listAnnouncements) return Promise.resolve([]);
      return Promise.resolve(state.backend.listAnnouncements(30)).catch(function () { return []; });
    },
    findMessages: function (query) {
      if (!state.backend || !state.backend.searchMessages) return Promise.resolve([]);
      return Promise.resolve(state.backend.searchMessages(String(query || ''))).catch(function () { return []; });
    },
    deleteAnnouncement: function (id) {
      if (!state.backend || !state.backend.deleteAnnouncement) return Promise.reject(new Error('not available'));
      return Promise.resolve(state.backend.deleteAnnouncement(id));
    },
    deleteMessage: function (id) {
      if (!state.backend || !state.backend.deleteMessage) return Promise.reject(new Error('not available'));
      return Promise.resolve(state.backend.deleteMessage(id));
    },
    /* the assistant's own memory, kept in one owner-only document */
    memory: function () {
      if (!state.backend || !state.backend.getAIMemory) return Promise.resolve(null);
      return Promise.resolve(state.backend.getAIMemory()).catch(function () { return null; });
    },
    saveMemory: function (patch) {
      if (!state.backend || !state.backend.saveAIMemory) return Promise.resolve(false);
      return Promise.resolve(state.backend.saveAIMemory(patch)).catch(function () { return false; });
    },
    /* a private message from his own account, down the same door every other
       private message takes: the conversation is ensured first, then the send */
    sendDM: function (uid, text) {
      var b = state.backend;
      if (!b || !b.ensureConversation || !b.sendDirect) return Promise.reject(new Error('No private chat.'));
      var who = (state.accounts || []).filter(function (a) { return a && a.uid === uid; })[0];
      return b.ensureConversation(uid, who ? who.name : '').then(function (convId) {
        return b.sendDirect(convId, uid, { text: String(text || ''), media: null });
      });
    }
  };

  /* the dashboard opens a room the owner is not a member of: the rules let
     him read it, and the view stays read-only because he has no room perms */
  window.NokvethOpenRoom = function (id) {
    if (!state.backend || !state.backend.getRoom) return;
    state.backend.getRoom(id).catch(function (err) {
      toast(esc(err && friendlyError(err) ? friendlyError(err) : T('مش قادر أفتح الروم.', 'Could not open the room.')));
      return null;
    }).then(function (room) {
      if (!room) return;
      if (!room) return toast(T('الروم ده مش موجود.', 'That room is gone.'));
      state.rooms = (state.rooms || []).filter(function (r) { return r.id !== id; }).concat([room]);
      openRoom(id);
    });
  };

  /* ---------------- go ---------------- */

  if ('serviceWorker' in navigator && location.protocol !== 'file:') {
    window.addEventListener('load', function () {
      navigator.serviceWorker.register('sw.js').then(function (reg) {
        /* An installed app is never closed, so nothing would ever ask whether
           there is a new build: the browser only looks on a navigation, and an
           app that is already open does not navigate. Ask on a timer, and again
           whenever the app comes back to the front. */
        var check = function () { try { reg.update(); } catch (e) {} };
        setInterval(check, 60000);
        document.addEventListener('visibilitychange', function () {
          if (document.visibilityState === 'visible') check();
        });
        window.addEventListener('online', check);
        setTimeout(check, 8000);
      }).catch(function () {});
    });
  }

  /* The worst state this page can be in is a sign-in form whose every press is
     swallowed: a person presses sign in, gets no answer, and presses again.
     Nothing that throws during boot may leave it that way, so a boot that dies
     says so in Arabic in the form itself, and splash.js offers the reload. */
  function bootFailed() {
    try { var hero = $('#heroScreen'); if (hero) hero.hidden = true; } catch (e) {}
    try { $('#authScreen').hidden = false; } catch (e) {}
    try { showAuth(); } catch (e) {}
    try {
      var form = $('#signinForm');
      if (form) form.addEventListener('submit', function (e) {
        e.preventDefault();
        showAuthError(T('التطبيق مكملش التحميل. حدّث الصفحة وجرّب تاني.',
          'The app did not finish loading. Reload the page and try again.'));
      });
    } catch (e) {}
    try {
      showAuthError(T('التطبيق مكملش التحميل. حدّث الصفحة وجرّب تاني.',
        'The app did not finish loading. Reload the page and try again.'));
    } catch (e) {}
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', function () {
      try { boot(); } catch (e) { bootFailed(); }
    });
  } else {
    try { boot(); } catch (e) { bootFailed(); }
  }
})();

/* ---- a closed sheet must not swallow the next dialog --------------------
 * The sheets that close themselves (the song sheet, the poll, the mentions
 * list, the recorder) hide the shared modal root. Every dialog that opens
 * afterwards writes into that root without clearing the flag, so its text is
 * in the page and the page shows nothing: the profile, the delete confirm and
 * the summary button all read as dead taps. The root is shown again whenever
 * it gets content, so no sheet can leave the next dialog invisible.
 */
(function () {
  'use strict';
  function watch() {
    var root = document.getElementById('modalRoot');
    if (!root || !window.MutationObserver) return;
    new MutationObserver(function () {
      if (root.hidden && root.children.length) root.hidden = false;
    }).observe(root, { childList: true });
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', watch);
  else watch();
})();
