/* ==========================================================================
   Nokveth Chat — the games library
   Twelve games: eight you play alone and four you play with somebody in the
   room. An online game keeps its whole state in one Firestore document
   (games/{id}), so closing the tab loses nothing: you come back and carry on.
   ========================================================================== */
(function () {
  'use strict';

  var GAMES = [
    { id: 'tictactoe', name: 'Tic-tac-toe',      icon: '⭕', mode: 'online', tier: 'pro' },
    { id: 'connect4',  name: 'Connect 4',        icon: '🔴', mode: 'online', tier: 'pro' },
    { id: 'memory',    name: 'Memory match',     icon: '🧠', mode: 'online', tier: 'pro' },
    { id: 'rps',       name: 'Rock paper scissors', icon: '✌️', mode: 'online', tier: 'pro' },
    { id: 'g2048',     name: '2048',             icon: '🔢', mode: 'solo',   tier: 'free' },
    { id: 'snake',     name: 'Snake',            icon: '🐍', mode: 'solo',   tier: 'free' },
    { id: 'hangman',   name: 'Hangman',          icon: '🪢', mode: 'solo',   tier: 'free' },
    { id: 'guess',     name: 'Guess the number', icon: '🎯', mode: 'solo',   tier: 'free' },
    { id: 'wordle',    name: 'Five-letter word', icon: '🅰️', mode: 'solo',   tier: 'free' },
    { id: 'reaction',  name: 'Reaction speed',   icon: '⚡', mode: 'solo',   tier: 'free' },
    { id: 'order',     name: 'Number order',     icon: '🔀', mode: 'solo',   tier: 'free' },
    { id: 'slide',     name: 'Sliding puzzle',   icon: '🧩', mode: 'solo',   tier: 'free' },
    { id: 'math',       name: 'Quick maths',     icon: '➗', mode: 'solo',   tier: 'free' },
    { id: 'numrace',    name: 'Number race',     icon: '🏁', mode: 'solo',   tier: 'free' },
    { id: 'sentence',   name: 'Order the sentence', icon: '📝', mode: 'solo', tier: 'free' },
    { id: 'picword',    name: 'Guess the picture', icon: '🖼️', mode: 'solo',  tier: 'free' },
    { id: 'song',       name: 'Guess the song',  icon: '🎵', mode: 'solo',   tier: 'free' },
    { id: 'sudoku',     name: 'Mini sudoku',     icon: '🔢', mode: 'solo',   tier: 'free' },
    { id: 'jigsaw',     name: 'Jigsaw',          icon: '🧩', mode: 'solo',   tier: 'free' },
    { id: 'domino',     name: 'Dominoes', seats: 4,        icon: '🁣', mode: 'solo',   tier: 'free' },
    { id: 'crossword',  name: 'Crossword',       icon: '📋', mode: 'solo',   tier: 'pro' },
    { id: 'cards',      name: 'Cards',    seats: 4,  icon: '🃏', mode: 'solo',   tier: 'pro' },
    { id: 'chess',      name: 'Small chess',     icon: '♟️', mode: 'solo',   tier: 'pro' },
    { id: 'rpslive',    name: 'Live rock paper scissors', icon: '⚔️', mode: 'online', tier: 'pro' }
  ];


  /* a small line-icon per game: emoji fonts are not on every phone, and a
     missing glyph would leave a blank square where the game should be */
  var SVG = {
    tictactoe: '<path d="M4 9h16M4 15h16M9 4v16M15 4v16"/>',
    connect4: '<circle cx="8" cy="8" r="3"/><circle cx="16" cy="8" r="3"/><circle cx="8" cy="16" r="3"/><circle cx="16" cy="16" r="3"/>',
    memory: '<rect x="4" y="4" width="7" height="10" rx="1.5"/><rect x="13" y="10" width="7" height="10" rx="1.5"/>',
    rps: '<path d="M8 13V6a1.6 1.6 0 0 1 3.2 0v5"/><path d="M11.2 11V5a1.6 1.6 0 0 1 3.2 0v6"/><path d="M14.4 11V7a1.6 1.6 0 0 1 3.2 0v7a5 5 0 0 1-5 5h-1.2a5 5 0 0 1-4-2l-2.3-3.2a1.6 1.6 0 0 1 2.4-2.1L9 14"/>',
    g2048: '<rect x="4" y="4" width="7" height="7" rx="1.5"/><rect x="13" y="4" width="7" height="7" rx="1.5"/><rect x="4" y="13" width="7" height="7" rx="1.5"/><rect x="13" y="13" width="7" height="7" rx="1.5"/>',
    snake: '<path d="M5 17h8a4 4 0 0 0 0-8H9a3 3 0 0 1 0-6h6"/><circle cx="18" cy="18" r="2"/>',
    hangman: '<path d="M5 20h14M8 20V5h8v3"/><circle cx="16" cy="11" r="2.5"/><path d="M16 13.5V17M13.8 15h4.4"/>',
    guess: '<circle cx="12" cy="12" r="8"/><circle cx="12" cy="12" r="3.4"/><path d="M12 4v3M12 17v3M4 12h3M17 12h3"/>',
    wordle: '<rect x="4" y="4" width="6" height="6" rx="1.2"/><rect x="14" y="4" width="6" height="6" rx="1.2"/><rect x="4" y="14" width="6" height="6" rx="1.2"/><rect x="14" y="14" width="6" height="6" rx="1.2"/>',
    reaction: '<path d="M13 3 6 13h5l-1 8 8-11h-5z"/>',
    order: '<path d="M4 7h7M4 12h5M4 17h7"/><path d="M17 6v12M14 15l3 3 3-3"/>',
    slide: '<rect x="4" y="4" width="16" height="16" rx="2"/><path d="M4 12h16M12 4v16"/>',
    math: '<path d="M6 8h6M9 5v6"/><path d="M15 16h6M15 5l6 6M21 5l-6 6"/>',
    numrace: '<path d="M5 20V5l9 3-9 3"/><path d="M14 13l4 4-4 4"/>',
    sentence: '<path d="M4 7h10M4 12h16M4 17h7"/><path d="M17 15l3 3-3 3"/>',
    picword: '<rect x="3" y="5" width="18" height="14" rx="2"/><circle cx="8.5" cy="10" r="1.5"/><path d="M21 16l-5-5-6 6"/>',
    song: '<path d="M9 18V6l10-2v12"/><circle cx="6.5" cy="18" r="2.5"/><circle cx="16.5" cy="16" r="2.5"/>',
    sudoku: '<rect x="3" y="3" width="18" height="18" rx="2"/><path d="M9 3v18M15 3v18M3 9h18M3 15h18"/>',
    jigsaw: '<path d="M9 4a2 2 0 1 1 4 0v1h3a1 1 0 0 1 1 1v3h1a2 2 0 1 1 0 4h-1v3a1 1 0 0 1-1 1h-3v-1a2 2 0 1 0-4 0v1H6a1 1 0 0 1-1-1v-3H4a2 2 0 1 1 0-4h1V6a1 1 0 0 1 1-1h3z"/>',
    domino: '<rect x="3" y="7" width="18" height="10" rx="2"/><path d="M12 7v10"/><circle cx="7.5" cy="10.5" r=".9"/><circle cx="7.5" cy="13.5" r=".9"/><circle cx="16.5" cy="12" r=".9"/>',
    crossword: '<rect x="3" y="3" width="8" height="8" rx="1"/><rect x="13" y="3" width="8" height="8" rx="1"/><rect x="3" y="13" width="8" height="8" rx="1"/><path d="M13 17h8M17 13v8"/>',
    cards: '<rect x="4" y="6" width="10" height="14" rx="1.5"/><rect x="10" y="4" width="10" height="14" rx="1.5"/>',
    chess: '<circle cx="12" cy="7" r="3"/><path d="M9 20h6M10 20l1-7h2l1 7"/>',
    rpslive: '<path d="M8 13V6a1.6 1.6 0 0 1 3.2 0v5"/><path d="M11.2 11V5a1.6 1.6 0 0 1 3.2 0v6"/><path d="M14.4 11V7a1.6 1.6 0 0 1 3.2 0v7a5 5 0 0 1-5 5h-1.2a5 5 0 0 1-4-2l-2.3-3.2a1.6 1.6 0 0 1 2.4-2.1L9 14"/><circle cx="19" cy="5" r="2"/>'
  };
  function icon(name) {
    var d = SVG[name] || '';
    return '<svg class="g-svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" ' +
      'stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + d + '</svg>';
  }

  /* the shelf the owner picks from: the twelve that are built, and twelve more
     that are listed here so the owner can see what is coming and what is off */
  var CATALOG = [
    { id: 'tictactoe', name: 'Tic-tac-toe', mode: 'online', tier: 'pro', ready: true },
    { id: 'connect4', name: 'Connect 4', mode: 'online', tier: 'pro', ready: true },
    { id: 'memory', name: 'Memory match', mode: 'online', tier: 'pro', ready: true },
    { id: 'rps', name: 'Rock paper scissors', mode: 'online', tier: 'pro', ready: true },
    { id: 'g2048', name: '2048', mode: 'solo', tier: 'free', ready: true },
    { id: 'snake', name: 'Snake', mode: 'solo', tier: 'free', ready: true },
    { id: 'hangman', name: 'Hangman', mode: 'solo', tier: 'free', ready: true },
    { id: 'guess', name: 'Guess the number', mode: 'solo', tier: 'free', ready: true },
    { id: 'wordle', name: 'Five-letter word', mode: 'solo', tier: 'free', ready: true },
    { id: 'reaction', name: 'Reaction speed', mode: 'solo', tier: 'free', ready: true },
    { id: 'order', name: 'Number order', mode: 'solo', tier: 'free', ready: true },
    { id: 'slide', name: 'Sliding puzzle', mode: 'solo', tier: 'free', ready: true },
    { id: 'domino', name: 'Dominoes', mode: 'solo', tier: 'free', ready: true, seats: 4 },
    { id: 'chess', name: 'Small chess', mode: 'solo', tier: 'pro', ready: true },
    { id: 'sudoku', name: 'Mini sudoku', mode: 'solo', tier: 'free', ready: true },
    { id: 'crossword', name: 'Crossword', mode: 'solo', tier: 'pro', ready: true },
    { id: 'picword', name: 'Guess the picture', mode: 'solo', tier: 'free', ready: true },
    { id: 'jigsaw', name: 'Jigsaw', mode: 'solo', tier: 'free', ready: true },
    { id: 'cards', name: 'Cards', mode: 'solo', tier: 'pro', ready: true, seats: 4 },
    { id: 'rpslive', name: 'Live rock paper scissors', mode: 'online', tier: 'pro', ready: true },
    { id: 'numrace', name: 'Number race', mode: 'solo', tier: 'free', ready: true },
    { id: 'song', name: 'Guess the song', mode: 'solo', tier: 'free', ready: true },
    { id: 'sentence', name: 'Order the sentence', mode: 'solo', tier: 'free', ready: true },
    { id: 'math', name: 'Quick maths', mode: 'solo', tier: 'free', ready: true }
  ];

  function bridge() { return window.NokvethGamesBridge || {}; }
  function t(k) {
    var L = window.NOKVETH_LITERALS || {};
    if (window.NokvethI18n && window.NokvethI18n.lang() === 'ar' && L[k] !== undefined) return L[k];
    return window.NokvethI18n ? window.NokvethI18n.t(k) : k;
  }
  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function me() { return (bridge().me && bridge().me()) || null; }
  function isOwner() { return !!(bridge().isOwner && bridge().isOwner()); }
  function toast(msg) { if (bridge().toast) bridge().toast(esc(msg)); }

  /* ---------- the little document store ---------------------------------
     The real site talks to Firestore through the backend object it already
     holds; the local harness has no Firestore, so the same calls fall back to
     storage on this device. One shape for both, so the games never care. */
  var listeners = {};

  function fsHandles() {
    var b = bridge().backend && bridge().backend();
    if (!b || !b._fs || !b.db) return null;
    return { fs: b._fs, db: b.db };
  }
  function lsKey(parts) { return 'nokveth.games.' + parts.join('.'); }

  function watch(parts, cb) {
    var h = fsHandles();
    if (h) {
      try {
        var ref = h.fs.doc.apply(null, [h.db].concat(parts));
        return h.fs.onSnapshot(ref, function (snap) { cb(snap.exists() ? snap.data() : null); },
          function () { cb(null); });
      } catch (e) { /* fall through to local */ }
    }
    var key = lsKey(parts);
    var read = function () {
      var raw = null;
      try { raw = localStorage.getItem(key); } catch (e) {}
      cb(raw ? JSON.parse(raw) : null);
    };
    read();
    listeners[key] = listeners[key] || [];
    listeners[key].push(read);
    var onStorage = function (ev) { if (ev.key === key) read(); };
    window.addEventListener('storage', onStorage);
    return function () {
      window.removeEventListener('storage', onStorage);
      listeners[key] = (listeners[key] || []).filter(function (f) { return f !== read; });
    };
  }

  function save(parts, data, merge) {
    var h = fsHandles();
    if (h) {
      var ref = h.fs.doc.apply(null, [h.db].concat(parts));
      return h.fs.setDoc(ref, data, merge ? { merge: true } : undefined).catch(function (err) {
        toast('Could not save that game: ' + (err && err.message ? err.message : 'unknown error'));
        throw err;
      });
    }
    var key = lsKey(parts);
    var cur = {};
    try { cur = JSON.parse(localStorage.getItem(key) || '{}') || {}; } catch (e) {}
    var next = merge ? Object.assign({}, cur, data) : data;
    try { localStorage.setItem(key, JSON.stringify(next)); } catch (e) {}
    (listeners[key] || []).forEach(function (f) { try { f(); } catch (e) {} });
    return Promise.resolve();
  }

  /* one field deep inside a document, without rewriting the rest of it: the
     only way two people can each put down their own answer in the same second */
  function setPath(obj, path, value) {
    var bits = path.split('.');
    var cur = obj;
    for (var i = 0; i < bits.length - 1; i++) {
      if (!cur[bits[i]] || typeof cur[bits[i]] !== 'object') cur[bits[i]] = {};
      cur = cur[bits[i]];
    }
    cur[bits[bits.length - 1]] = value;
  }
  function patch(parts, fields) {
    var h = fsHandles();
    if (h) {
      var ref = h.fs.doc.apply(null, [h.db].concat(parts));
      return h.fs.updateDoc(ref, fields).catch(function (err) {
        toast('Could not save that game: ' + (err && err.message ? err.message : 'unknown error'));
        throw err;
      });
    }
    var key = lsKey(parts);
    var cur = {};
    try { cur = JSON.parse(localStorage.getItem(key) || '{}') || {}; } catch (e) {}
    Object.keys(fields).forEach(function (p) { setPath(cur, p, fields[p]); });
    try { localStorage.setItem(key, JSON.stringify(cur)); } catch (e) {}
    (listeners[key] || []).forEach(function (f) { try { f(); } catch (e) {} });
    return Promise.resolve();
  }

  /* ---------- the shell -------------------------------------------------- */
  var root = null;
  function host() {
    if (root && document.body.contains(root)) return root;
    root = document.createElement('div');
    root.id = 'gameRoot';
    document.body.appendChild(root);
    return root;
  }
  function close() {
    var h = host();
    h.innerHTML = '';
    h.classList.remove('on');
    /* every game that holds a timer or a key listener registers the way to
       stop it here: closing the dialog by the X, by the backdrop or by Escape
       must leave nothing running behind it */
    var jobs = state.cleanups;
    state.cleanups = [];
    for (var i = 0; i < jobs.length; i++) { try { jobs[i](); } catch (e) {} }
    if (state.onClose) { try { state.onClose(); } catch (e) {} state.onClose = null; }
  }
  var state = { onClose: null, cleanups: [] };
  function onClose(fn) { if (typeof fn === 'function') state.cleanups.push(fn); }

  function shell(title, bodyHtml, footHtml) {
    var h = host();
    h.classList.add('on');
    h.innerHTML =
      '<div class="g-scrim" id="gScrim"></div>' +
      '<div class="g-modal" role="dialog" aria-modal="true" aria-label="' + esc(title) + '">' +
        '<div class="g-head"><h3>' + esc(title) + '</h3>' +
        '<button type="button" class="g-x" id="gClose" aria-label="' + esc(t('Close')) + '">✕</button></div>' +
        '<div class="g-body">' + bodyHtml + '</div>' +
        (footHtml ? '<div class="g-foot">' + footHtml + '</div>' : '') +
      '</div>';
    var x = h.querySelector('#gClose');
    if (x) x.addEventListener('click', close);
    var scrim = h.querySelector('#gScrim');
    if (scrim) scrim.addEventListener('click', close);
    document.addEventListener('keydown', escClose, true);
    state.cleanups = [];
    state.onClose = function () { document.removeEventListener('keydown', escClose, true); };
    return h;
  }
  function escClose(ev) { if (ev.key === 'Escape') { close(); } }

  /* ---------- the library ------------------------------------------------ */
  function tierOf(id, cfg) {
    var item = cfg && cfg.items && cfg.items.filter(function (i) { return i.id === id; })[0];
    var def = GAMES.filter(function (g) { return g.id === id; })[0];
    if (!item) return def ? def.tier : 'free';
    if (item.enabled === false) return 'off';
    return item.tier === 'pro' ? 'pro' : 'free';
  }

  var cfgCache = { items: [] };
  var cfgReady = false;
  var cfgSubs = [];

  function startConfigWatch() {
    if (cfgSubs.length) return;
    cfgSubs.push(watch(['config', 'games'], function (data) {
      cfgCache = data && Array.isArray(data.items) ? data : { items: [] };
      cfgReady = true;
      (window.NokvethGames.onConfig || []).forEach(function (fn) { try { fn(cfgCache); } catch (e) {} });
    }));
  }

  function myTier() {
    var m = me();
    if (!m) return 'free';
    if (m.admin) return 'max';
    return m.tier === 'pro' || m.tier === 'max' ? m.tier : 'free';
  }
  /* V52 — the plan's own row, when the owner has one. The rules read the same
     row when a table is opened, joined or moved, so a card that says "play"
     has to be one the server will accept. A table the plans page does not
     mention yet answers null, which is "keep the old rule". */
  function planAllowsGames() {
    if (!window.NokvethPlans || !window.NokvethPlans.allows) return null;
    try { return window.NokvethPlans.allows('games', myTier()); } catch (e) { return null; }
  }

  function canPlay(game) {
    var tier = tierOf(game.id, cfgCache);
    if (tier === 'off') return false;
    if (game.mode === 'online' && planAllowsGames() === false) return false;
    if (tier === 'free') return true;
    return myTier() === 'pro' || myTier() === 'max';
  }

  function openLibrary() {
    startConfigWatch();
    var cards = GAMES.map(function (g) {
      var tier = tierOf(g.id, cfgCache);
      if (tier === 'off') return '';
      var locked = !canPlay(g);
      return '<button type="button" class="g-card' + (locked ? ' locked' : '') + '" data-game="' + g.id + '">' +
        '<span class="g-ico" aria-hidden="true">' + icon(g.id) + '</span>' +
        '<span class="g-name">' + esc(t(g.name)) + '</span>' +
        '<span class="g-meta">' + (g.mode === 'online' ? esc(t('Two players')) : esc(t('Play alone'))) + '</span>' +
        (tier === 'pro' ? '<span class="g-tag">Pro</span>' : '') +
        '</button>';
    }).join('');
    var h = shell(t('Games'), '<div class="g-grid">' + cards + '</div>' +
      (isOwner() ? '<button type="button" class="g-owner-link" id="gOwner">' + esc(t('Games panel for the owner')) + '</button>' : ''));
    h.querySelectorAll('.g-card').forEach(function (btn) {
      btn.addEventListener('click', function () {
        var g = GAMES.filter(function (x) { return x.id === btn.getAttribute('data-game'); })[0];
        if (!g) return;
        if (!canPlay(g)) {
          close();
          toast(t('This game comes with Pro.'));
          if (bridge().upgrade) bridge().upgrade('pro');
          return;
        }
        openGame(g);
      });
    });
    var own = h.querySelector('#gOwner');
    if (own) own.addEventListener('click', openOwnerPanel);
  }

  /* a game that two people can play asks first: against the machine, or
     against somebody from the room. A game that is played alone has one way
     to play it, so it opens straight away. */
  /* a game sits two unless it says otherwise */
  function seatsOf(g) { return g.seats && g.seats > 2 ? g.seats : 2; }

  function chooseMode(g) {
    var max = seatsOf(g);
    var ways = '<button type="button" class="g-mode" data-mode="cpu">' +
        '<span class="g-mode-n">1</span>' +
        '<span class="g-mode-t">' + esc(t('Play against the computer')) + '</span>' +
        '<span class="g-mode-s">' + esc(t('You and the machine, right now')) + '</span>' +
      '</button>';
    /* a table is a plan feature: when the row says this plan has no games,
       the machine is still there and the table is not offered */
    var tables = planAllowsGames() !== false;
    if (max > 2 && tables) {
      /* three or four at one table: the count is the choice */
      for (var n = 2; n <= max; n++) {
        ways += '<button type="button" class="g-mode" data-mode="member" data-seats="' + n + '">' +
          '<span class="g-mode-n">' + (n === 2 ? 2 : n) + '</span>' +
          '<span class="g-mode-t">' + esc(t('Players') + ' ' + n) + '</span>' +
          '<span class="g-mode-s">' + esc(n === 2 ? t('Play with a member') : t('You and') + ' ' + (n - 1) + ' ' + t('members, each gets an invite')) +
        '</button>';
      }
    } else if (tables) {
      ways += '<button type="button" class="g-mode" data-mode="member">' +
          '<span class="g-mode-n">2</span>' +
          '<span class="g-mode-t">' + esc(t('Play with a member')) + '</span>' +
          '<span class="g-mode-s">' + esc(t('Pick someone, they get an invite')) + '</span>' +
        '</button>';
    }
    if (!tables) {
      ways += '<p class="g-hint">' + esc(t('This game comes with Pro.')) + '</p>';
    }
    var h = shell(t(g.name), '<div class="g-modes">' + ways + '</div>');
    h.querySelectorAll('[data-mode]').forEach(function (b) {
      b.addEventListener('click', function () {
        var seats = +(b.getAttribute('data-seats') || 2);
        if (b.getAttribute('data-mode') === 'cpu') {
          if (SOLO[g.id]) return SOLO[g.id](g);
          return window.NokvethGames._internal.openComputer(g);
        }
        return window.NokvethGames._internal.openOnline(g, seats);
      });
    });
    return h;
  }

  function openGame(g) {
    if (g.mode === 'online' || seatsOf(g) > 2) return chooseMode(g);
    return SOLO[g.id](g);
  }

  window.NokvethGames = {
    games: GAMES,
    catalog: CATALOG,
    open: openLibrary,
    openOwner: function () { openOwnerPanel(); },
    icon: icon,
    onConfig: [],
    config: function () { return cfgCache; },
    tierOf: function (id) { return tierOf(id, cfgCache); },
    startConfigWatch: startConfigWatch,
    close: close
  };
  var SOLO = {};

  /* filled in by the parts below */
  window.NokvethGames._internal = {
    shell: shell, close: close, esc: esc, t: t, save: save, watch: watch, me: me,
    isOwner: isOwner, toast: toast, SOLO: SOLO, onClose: onClose, patch: patch,
    openOnline: function () { return null; }
  };

  function openOwnerPanel() {
    if (!isOwner()) return;
    if (window.NokvethGamesOwner) return window.NokvethGamesOwner();
  }
})();
