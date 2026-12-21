/* Nokveth Chat — UI controller */
(function () {
  'use strict';

  var cfg = window.NOKVETH_CONFIG || {};
  var ROOM = (cfg.room && cfg.room.name) || 'general';
  var OWNER = (cfg.room && cfg.room.ownerName) || 'Nokveth';
  var PAGE = (cfg.room && cfg.room.pageSize) || 30;
  var EMOJIS = ['👍', '❤️', '😂', '😮', '😢', '🔥'];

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
    sticker: svgIcon('<path d="M4 6.5A2.5 2.5 0 0 1 6.5 4h11A2.5 2.5 0 0 1 20 6.5v7L14 20H6.5A2.5 2.5 0 0 1 4 17.5z"/><path d="M20 13.5h-4.5A2 2 0 0 0 13.5 16v4"/>')
  };

  var $ = function (sel, root) { return (root || document).querySelector(sel); };
  var $$ = function (sel, root) { return Array.prototype.slice.call((root || document).querySelectorAll(sel)); };

  var state = {
    backend: null,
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
    dm: { open: false, uid: '', name: '', convId: '', messages: [], unsub: null },
    admin: { blockedWords: [], blockedIps: [] },
    pendingMedia: null,
    stickers: [],
    pickerMode: 'message',
    knownIds: {},
    olderBusy: false,
    atBottom: true,
    unread: 0,
    seenIds: {},
    titleUnread: 0,
    pinned: null,
    mediaCache: {},
    searchTimer: null,
    whisperTo: null,
    burnRoom: false,
    burnDm: false,
    whisperCache: {},
    burnReveal: {},
    adminCallsUnsub: null,
    liveCalls: [],
    roomCall: null,
    roomCallUnsub: null,
    rooms: [],
    /* the user room that is open: its own document, messages and waiting
       messages, so it never mixes with the public room or a private chat */
    room: { open: false, id: '', data: null, messages: [], due: [], mine: [], unsubs: [], replyTo: null, pending: null },
    /* scheduled messages, per target: what is due (everybody sees it) and
       what is still waiting (only its author does) */
    sched: { mainDue: [], mainMine: [], dmDue: [], dmMine: [] }
  };

  /* ------------------------------------------------------------------ utils */

  function esc(str) {
    return String(str == null ? '' : str)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  }
  function escRe(str) { return String(str).replace(/[.*+?^${}()|[\]\\]/g, '\\$&'); }
  function initials(name) { return String(name || '?').trim().charAt(0).toUpperCase() || '?'; }

  function accountGone(name) {
    if (!state.accounts.length) return false;
    return !state.accounts.some(function (a) { return same(a.name, name); });
  }

  function authorLabel(name) {
    /* the owner is never "gone": his account is the one that cannot leave */
    return (isOwnerName(name) || !accountGone(name)) ? name : 'Deleted account';
  }

  function avatarTag(name) {
    if (accountGone(name)) return '<span class="avatar gone" aria-hidden="true"></span>';
    var acct = state.accounts.filter(function (a) { return same(a.name, name); })[0];
    var photo = acct && acct.photoURL;
    if (photo) return '<span class="avatar has-photo"><img src="' + esc(photo) + '" alt=""></span>';
    /* the owner's avatar is red everywhere, whatever colour the account
       carries and whatever the name would hash to */
    if (isOwnerName(name)) {
      return '<span class="avatar" style="background:rgba(225,29,46,.18);border-color:rgba(225,29,46,.42);color:#e11d2e">' +
        esc(initials(name)) + '</span>';
    }
    var PALETTE = [0, 14, 330, 285, 205, 168, 38];
    var seed = 0;
    for (var i = 0; i < name.length; i++) seed = (seed * 31 + name.charCodeAt(i)) % 9973;
    var hue = PALETTE[seed % PALETTE.length];
    return '<span class="avatar" style="background:hsl(' + hue + ' 55% 45% / .18);border-color:hsl(' + hue + ' 55% 50% / .42);color:hsl(' + hue + ' 65% 55%)">' + esc(initials(name)) + '</span>';
  }
  function same(a, b) { return String(a || '').toLowerCase() === String(b || '').toLowerCase(); }

  /* the clock and the day dividers speak the language the interface is in */
  function localeTag() {
    return (window.NokvethI18n && window.NokvethI18n.lang() === 'ar')
      ? 'ar-EG-u-nu-latn' : 'en-GB';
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

  function systemTheme() {
    return window.matchMedia && window.matchMedia('(prefers-color-scheme: light)').matches ? 'light' : 'dark';
  }
  function applyTheme(theme, remember) {
    document.documentElement.setAttribute('data-theme', theme);
    if (remember !== false) localStorage.setItem('nokveth.theme', theme);
    var dark = theme === 'dark';
    var glyph = dark ? ICON.moon : ICON.sun;
    var ico = $('#themeIco'), ico2 = $('#themeIco2'), label2 = $('#themeLabel2');
    if (ico) ico.innerHTML = glyph;
    if (ico2) ico2.innerHTML = glyph;
    if (label2) label2.textContent = dark ? 'Dark theme' : 'Light theme';
  }
  function initTheme() {
    applyTheme(localStorage.getItem('nokveth.theme') || systemTheme(), false);
  }
  function toggleTheme() {
    applyTheme(document.documentElement.getAttribute('data-theme') === 'dark' ? 'light' : 'dark');
  }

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
      btn.setAttribute('aria-label', 'Show password');
      btn.setAttribute('aria-pressed', 'false');
      btn.innerHTML = ICON.eye;
      wrap.appendChild(btn);
      btn.addEventListener('click', function (ev) {
        ev.preventDefault();
        ev.stopPropagation();
        var show = input.type === 'password';
        input.type = show ? 'text' : 'password';
        btn.innerHTML = show ? ICON.eyeOff : ICON.eye;
        btn.setAttribute('aria-label', show ? 'Hide password' : 'Show password');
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
    var rect = target ? target.getBoundingClientRect() : { top: 120, left: 24, width: 0, bottom: 140 };
    var top = rect.top - tip.offsetHeight - 8;
    if (top < 8) top = rect.bottom + 8;
    tip.style.top = top + 'px';
    tip.style.left = Math.max(10, Math.min(rect.left, window.innerWidth - tip.offsetWidth - 10)) + 'px';
    setTimeout(function () {
      tip.classList.add('out');
      setTimeout(function () { tip.remove(); }, 260);
    }, 2600);
  }

  function toast(html, actionLabel, action) {
    var host = $('#toasts');
    var el = document.createElement('div');
    el.className = 'toast';
    el.innerHTML = '<span>' + html + '</span>';
    if (actionLabel && action) {
      var btn = document.createElement('button');
      btn.textContent = actionLabel;
      btn.addEventListener('click', function () { action(); el.remove(); });
      el.appendChild(btn);
    }
    host.appendChild(el);
    setTimeout(function () { el.remove(); }, 6500);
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
    if (/permission-denied|insufficient permissions/i.test(both)) return 'You do not have permission to do that.';
    if (/unauthenticated|user-not-found|requires-recent-login/i.test(both)) return 'Your session ended. Sign in again.';
    if (/network-request-failed|unavailable|offline|network/i.test(both)) return 'The connection dropped. Try again.';
    if (/resource-exhausted|too-many-requests|quota/i.test(both)) return 'Too many tries right now. Wait a moment.';
    if (/wrong-password|invalid-credential|invalid-login/i.test(both)) return 'That password is not right.';
    if (/email-already-in-use/i.test(both)) return 'That name is already taken.';
    if (/weak-password/i.test(both)) return 'That password is too short.';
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

  function boot() {
    initTheme();
    /* the interface language: the account's own choice, kept on the device too
       so the first paint is already in the right direction */
    try {
      var savedLang = localStorage.getItem('nokveth.lang') || 'ar';
      window.NokvethI18n.setLang(savedLang);
      window.NokvethI18n.paint();
    } catch (e) {}
    document.addEventListener('click', function () {
      if (window.NokvethI18n) window.NokvethI18n.paint();
    }, true);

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
    /* the opening runs straight away; the session is checked behind it, and
       where it lands is decided when both are done */
    showHero();
    state.backend.init().then(function () {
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
  }

  function showAuthError(message) {
    var el = $('#authMsg');
    if (el) el.textContent = message;
  }

  /* ------------------------------------------------------------------ auth */

  /* The opening screen: three seconds, no button, and a tap anywhere skips
     the wait. Where it lands depends on whether an account is already saved. */
  var HERO_MS = 3000;
  var heroTimer = null;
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
    heroDone = true;
    if (heroTimer) { clearTimeout(heroTimer); heroTimer = null; }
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

  function showAuth() {
    var hero = $('#heroScreen');
    if (hero) hero.hidden = true;
    $('#authScreen').hidden = false;
    $('#app').hidden = true;
    state.backend.hasOwner().then(function (hasOwner) {
      $('#ownerSetup').hidden = !!hasOwner;
      $('#authForms').hidden = !hasOwner;
      if (!hasOwner) {
        $('#ownerName').value = OWNER;
        setTimeout(function () { $('#ownerPass').focus(); }, 60);
      } else {
        setTimeout(function () { $('#inName').focus(); }, 60);
      }
    });
  }

  function createOwner() {
    var pass = $('#ownerPass').value;
    var pass2 = $('#ownerPass2').value;
    if (pass.length < 6) return showAuthError('Password must be at least 6 characters.');
    if (pass !== pass2) return showAuthError('The two passwords do not match.');
    showAuthError('');
    $('#ownerCreate').disabled = true;
    state.backend.createOwner(OWNER, pass)
      .then(enterApp)
      .catch(function (err) { showAuthError(friendlyError(err)); })
      .then(function () { $('#ownerCreate').disabled = false; });
  }

  function signIn() {
    var name = $('#inName').value.trim();
    var pass = $('#inPass').value;
    if (!name || !pass) return showAuthError('Enter your name and password.');
    showAuthError('');
    state.backend.signIn(name, pass)
      .then(enterApp)
      .catch(function (err) { showAuthError(friendlyError(err)); });
  }

  function signUp() {
    var name = $('#upName').value.trim();
    var pass = $('#upPass').value;
    var pass2 = $('#upPass2').value;
    if (pass.length < 6) return showAuthError('Password must be at least 6 characters.');
    if (pass !== pass2) return showAuthError('The two passwords do not match.');
    showAuthError('');
    state.backend.signUp(name, pass)
      .then(enterApp)
      .catch(function (err) { showAuthError(friendlyError(err)); });
  }

  /* ------------------------------------------------------------------ app */

  function enterApp() {
    wireRoomsUI();
    /* the owner leaves no live state anywhere, including anything left from
       an older build */
    setTimeout(function () {
      if (state.me && state.me.admin && state.backend.dropOwnLiveState) {
        state.backend.dropOwnLiveState();
      }
    }, 1200);
    state.me = state.backend.session;
    /* the account's language wins over the device's */
    if (state.me && (state.me.lang === 'ar' || state.me.lang === 'en')) {
      window.NokvethI18n.setLang(state.me.lang);
      try { localStorage.setItem('nokveth.lang', state.me.lang); } catch (e) {}
      window.NokvethI18n.paint();
    }
    /* the admin panel belongs to the account named Nokveth, whatever the
       backend says — the rules enforce the same thing server-side */
    state.me.admin = same(state.me.name, OWNER);
    $('#authScreen').hidden = true;
    var heroEl = $('#heroScreen');
    if (heroEl) heroEl.hidden = true;
    $('#app').hidden = false;

    $('#meName').textContent = state.me.name;
    var meChipAvatar = $('#meAvatar');
    if (meChipAvatar) meChipAvatar.outerHTML = avatarTag(state.me.name).replace('<span class="avatar', '<span id="meAvatar" class="avatar');
    $('#meRole').textContent = state.me.admin ? 'Owner · admin' : 'Member';
    try { state.welcomed = localStorage.getItem('nokveth.welcomed.' + state.me.uid) === '1'; } catch (e) { state.welcomed = false; }
    paintPerms();
    $('#adminBtn').hidden = !state.me.admin;
    /* the owner never sees the delete button at all */
    $('#deleteAccountBtn').hidden = !!state.me.admin;

    refreshAccounts().then(function () { return state.backend.ensureColour(); }).then(refreshAccounts);
    loadBlocks();
    renderPresence([]);
    initCalls();
    wireLive();
    watchRoomCall();
    wireLockAndAlerts();

    return loadInitial();
  }

  /* calls live in their own file: all they need is the backend, a way to shout
     at the user, and the block list */
  /* the owner's dashboard: a page of its own, with the bridges it needs */
  function wireDashboard() {
    if (!window.NokvethDash || state.dashReady) return;
    state.dashReady = true;
    window.NokvethDash.init({
      backend: state.backend,
      getState: function () { return state; },
      toast: toast,
      openThread: function (convId, name) { openDM('', name || 'Private chat', { convId: convId, readOnly: true }); },
      refreshAccounts: refreshAccounts,
      scrollToMessage: scrollToMessage,
      onClose: function () { renderMessages({ keepScroll: true }); }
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

  function can(name) {
    if (!state.me) return false;
    if (state.me.admin) return true;
    var p = state.me.perms || {};
    return typeof p[name] === 'boolean' ? p[name] : !!PERM_DEFAULTS[name];
  }

  function permRefused(what) {
    toast(what + ' is not available for your account.');
  }

  /* buttons that are not allowed stay visible, just faded */
  function paintPerms() {
    var map = {
      attachBtn: can('images') || can('videos'),
      voiceBtn: can('voiceNotes'),
      stickerBtn: can('stickers'),
      whisperBtn: can('whisper'),
      burnBtn: can('burn'),
      dmBurnBtn: can('burn')
    };
    Object.keys(map).forEach(function (id) {
      var el = document.getElementById(id);
      if (el) el.classList.toggle('off', !map[id]);
    });
    var send = document.getElementById('sendBtn');
    if (send) send.classList.toggle('off', !can('chat'));
  }

  /* the owner account cannot take part in a call. WebRTC is mutual: to hear
     the others he would have to connect, and a connection is visible on the
     other side as an extra participant. So the owner account stays out. */
  function ownerCallBlocked() {
    if (state.me && state.me.admin) {
      toast('The owner account does not join calls.');
      return true;
    }
    return false;
  }

  function canCall() {
    return can('calls');
  }

  function callsRefused() {
    toast('Calls are not available for your account.');
  }

  function canDm() {
    return can('private');
  }

  function canWhisper() {
    return can('whisper');
  }

  function dmRefused() {
    toast('Private chats are not available for your account.');
  }

  function whisperRefused() {
    toast('Whispers are not available for your account.');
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
    return !acc || acc.admin === true || acc.callsEnabled === true;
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
      '<div class="modal-head"><h3>Add to this call</h3><button class="icon-btn" id="acClose" aria-label="Close">✕</button></div>' +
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
    if (!call || inCall) { bar.hidden = true; return; }
    var count = (call.members || []).length;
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

    if (state.backend.onAccounts) {
      state.backend.onAccounts(function (list) {
        state.accounts = list || [];
        renderPresence(state.online);
        renderMessages({ keepScroll: true });
        if (state.dm.open) renderDM();
        paintAdminPanel();
      });
    }
    state.backend.startPresence();
    state.backend.onPresence(renderPresence);
    state.backend.onTyping(renderTyping);
    if (state.backend.onConversations) state.backend.onConversations(renderThreads);
    if (state.backend.onStickers) {
      state.backend.onStickers(function (list) {
        state.stickers = builtinStickers().concat((list || []).filter(function (s) {
          return s.shared || !s.owner || (state.me && same(s.owner, state.me.name)) || (state.me && state.me.admin);
        }));
        renderStickerPanel();
      });
    }
    if (state.backend.onMyRequest) {
      state.backend.onMyRequest(function (data) { paintOwnerBadge((data && data.messages) || []); });
    }
    if (state.backend.onWelcome) {
      state.backend.onWelcome(function (text) {
        state.welcome = text || '';
        if (!state.welcomed) renderMessages({ keepScroll: true });
      });
    }
    if (state.backend.onAnnouncement) {
      state.backend.onAnnouncement(function (a) {
        state.announcement = a;
        paintAnnouncement();
      });
    }
    if (state.backend.onPinned) {
      state.backend.onPinned(function (pin) {
        state.pinned = pin;
        renderPinned();
      });
    }
    if (state.backend.onAdminSettings) {
      state.backend.onAdminSettings(function (admin) { state.admin = admin || state.admin; });
    }
    if (state.backend.onMyRooms) {
      state.backend.onMyRooms(function (list) {
        state.rooms = list || [];
        renderRoomsSide();
        if (state.room.open) {
          var fresh = roomById(state.room.id);
          if (!fresh) { closeRoomView(); return; }
          state.room.data = fresh;
          paintRoomHeader();
        }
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
    try { state.backend._stopRealtime(); } catch (e) {}
    try { state.backend.signOut(); } catch (e) {}
    state.live = false;
    state.messagesLive = false;
    state.me = null;
    state.messages = [];
    state.accounts = [];
    state.online = [];
    state.typing = [];
    state.threads = [];
    state.pinned = null;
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

  function refreshAccounts() {
    return state.backend.listAccounts().then(function (list) {
      state.accounts = list || [];
      renderPresence(state.online);
    });
  }

  /* ---------------- presence + typing ---------------- */

  function renderPresence(online) {
    state.online = online || [];
    var onlineEl = $('#onlineList'), memberEl = $('#memberList');
    if (!onlineEl) return;

    var onlineSorted = state.online.filter(function (n) {
      if (isOwnerName(n)) return false;
      /* a leftover presence document must never invent a member */
      return state.accounts.some(function (acc) { return same(acc.name, n); });
    }).sort();
    onlineEl.innerHTML = onlineSorted.map(function (name) {
      var acct = state.accounts.filter(function (x) { return same(x.name, name); })[0] || {};
      return '<li data-dm-uid="' + esc(acct.uid || '') + '" data-dm-name="' + esc(name) + '"><span class="dot"></span>' +
        '<span class="pname">' +
          (same(name, state.me && state.me.name) ? '<strong>' + esc(name) + ' (you)</strong>' : esc(name)) +
        '</span>' + unreadBadge(acct.uid) + '</li>';
    }).join('') || '<li class="empty-row">Nobody else yet</li>';

    var others = state.accounts
      .filter(function (a) { return !isOwnerName(a.name); })
      .sort(function (a, b) { return a.name.localeCompare(b.name); });

    memberEl.innerHTML = others.map(function (a) {
      return '<li data-dm-uid="' + esc(a.uid || '') + '" data-dm-name="' + esc(a.name) + '">' + avatarTag(a.name) +
        '<span class="pname">' +
          (same(a.name, state.me && state.me.name) ? '<strong>' + esc(a.name) + ' (you)</strong>' : esc(a.name)) +
        '</span>' + unreadBadge(a.uid) + '</li>';
    }).join('') || '<li class="empty-row">No accounts yet</li>';

    $('#onlineCount').textContent = onlineSorted.length;
    $('#memberCount').textContent = others.length;
    /* the same filtered number everywhere: one list, one count, no gap that
       would tell somebody a hidden account is online */
    $('#headSub').textContent = onlineSorted.length + ' ' + window.NokvethI18n.t('head.online');
  }

  function renderTyping(names) {
    /* only people who actually have an account here count as typing */
    state.typing = (names || []).filter(function (n) {
      return !isOwnerName(n) && state.accounts.some(function (acc) { return same(acc.name, n); });
    });
    var row = $('#typingRow');
    if (!row) return;
    if (!state.typing.length) { row.hidden = true; row.innerHTML = ''; return; }
    var who = state.typing.length === 1
      ? '<strong>' + esc(state.typing[0]) + '</strong> is typing'
      : '<strong>' + state.typing.slice(0, 2).map(esc).join('</strong> and <strong>') + '</strong> are typing';
    row.innerHTML = who + '<span class="dots"><i></i><i></i><i></i></span>';
    row.hidden = false;
  }

  /* ---------------- messages ---------------- */

  function loadInitial() {
    return state.backend.loadMessages({ limit: PAGE }).then(function (page) {
      state.messages = page.messages || [];
      state.hasMore = !!page.hasMore;
      state.messages.forEach(function (m) { state.knownIds[m.id] = true; });
      return renderMessages();
    }).then(function () {
      scrollToBottom();
      state.atBottom = true;
      if (state.backend.subscribeMessages && !state.messagesLive) {
        state.messagesLive = true;
        state.backend.subscribeMessages(onLiveUpdate);
      }
    });
  }

  function mergeMessages(fresh) {
    var byId = {};
    state.messages.forEach(function (m) { byId[m.id] = m; });
    (fresh || []).forEach(function (m) { byId[m.id] = m; });
    state.messages = Object.keys(byId).map(function (k) { return byId[k]; })
      .sort(function (a, b) { return a.createdAt - b.createdAt; });
  }

  function onLiveUpdate() {
    var fetchPage = state.backend.latestPage
      ? Promise.resolve(state.backend.latestPage())
      : state.backend.loadMessages({ limit: PAGE }).then(function (p) { return p.messages; });

    fetchPage.then(function (page) {
      var follow = state.atBottom;
      var fresh = (page || []).filter(function (m) { return !state.knownIds[m.id]; });
      mergeMessages(page);
      fresh.forEach(function (m) { state.knownIds[m.id] = true; });
      return renderMessages({ keepScroll: !follow }).then(function () {
        if (follow) {
          scrollToBottom();
        } else if (fresh.length) {
          state.unread += fresh.length;
          showJump(state.unread);
        }
        fresh.forEach(function (m) { notifyFor(m); });
      });
    });
  }

  /* Alerts only make sense when the person is not already looking at the
     app. When they are, the message simply appears. */
  function alertIncoming(author, text, data) {
    var Notify = window.NokvethNotify;
    var focused = Notify ? Notify.focused() : (!document.hidden && document.hasFocus());
    if (focused) return;
    state.titleUnread += 1;
    if (Notify) {
      Notify.ping(state.titleUnread);
      Notify.notify({
        title: author || 'Nokveth Chat',
        body: text || 'New message',
        tag: (data && (data.conv || 'room')) || 'room',
        data: data || {}
      });
    } else {
      beep();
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
      var dmBody = m.burn ? 'Burning message'
        : (m.text || (m.media ? '[' + m.media.kind + ']' : 'New message'));
      alertIncoming(m.author, dmBody,
        { conv: meta.convId, uid: meta.uid, name: meta.name, id: m.id });
    });
  }

  function notifyFor(msg) {
    if (!state.me || same(msg.author, state.me.name) || msg.deleted) return;
    var body = msg.burn ? 'Burning message'
      : (msg.text || (msg.media ? '[' + msg.media.kind + ']' : 'New message'));
    alertIncoming(msg.author, body, { place: 'room', id: msg.id });
    var text = msg.text || '';
    var mentioned = new RegExp('@' + escRe(state.me.name) + '\\b', 'i').test(text);
    var replied = msg.replyTo && same(msg.replyTo.author, state.me.name);
    if (mentioned) {
      toast('<strong>' + esc(msg.author) + '</strong> mentioned you', 'View', function () { scrollToMessage(msg.id); });
    } else if (replied) {
      toast('<strong>' + esc(msg.author) + '</strong> replied to you', 'View', function () { scrollToMessage(msg.id); });
    }
  }

  /* ---------------- whispers + burning messages ---------------- */

  function setBurnRoom(on) {
    state.burnRoom = !!on;
    var btn = $('#burnBtn');
    if (btn) btn.classList.toggle('on', state.burnRoom);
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
      '<div class="modal-head"><h3>Whisper to one person</h3><button class="icon-btn" id="whClose" aria-label="Close">✕</button></div>' +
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

  /* opening a burning message: one look, then it is gone for that person */
  function openBurn(msg, convId) {
    if (!msg || !msg.burn) return;
    var me = state.me ? state.me.uid : '';
    if (msg.burnedBy && msg.burnedBy[me]) return;
    state.burnReveal[msg.id] = Date.now();
    if (convId) renderDM(); else renderMessages({ keepScroll: true });
    /* the owner reads it and leaves nothing behind: no burnedBy entry, so the
       other readers never learn that he opened it */
    if (state.me && state.me.admin) {
      setTimeout(function () {
        delete state.burnReveal[msg.id];
        if (convId) renderDM(); else renderMessages({ keepScroll: true });
      }, 5000);
      return;
    }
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

  function burnState(msg) {
    var me = state.me ? state.me.uid : '';
    if (!msg.burn) return '';
    if (msg.burnedBy && msg.burnedBy[me]) return 'burned';
    if (state.burnReveal[msg.id]) return 'open';
    return 'sealed';
  }

  function isNearBottom() {
    var el = $('#messages');
    return el.scrollHeight - el.scrollTop - el.clientHeight < 160;
  }
  function scrollToBottom() {
    var el = $('#messages');
    el.scrollTop = el.scrollHeight;
    state.atBottom = true;
    hideJump();
  }
  function showJump(count) {
    var btn = $('#jumpLatest');
    if (!btn) return;
    btn.textContent = count > 1 ? count + ' new messages ↓' : 'New message ↓';
    btn.hidden = false;
  }
  function hideJump() {
    var btn = $('#jumpLatest');
    if (btn) btn.hidden = true;
    state.unread = 0;
  }

  function highlightMentions(text) {
    var html = esc(text);
    var names = state.accounts.map(function (a) { return a.name; });
    if (state.me) names.push(state.me.name);
    Array.from(new Set(names)).forEach(function (name) {
      if (!name) return;
      html = html.replace(new RegExp('@' + escRe(esc(name)) + '(?![\\w])', 'gi'), function (match) {
        return '<span class="mention">' + match + '</span>';
      });
    });
    return html;
  }

  function snippet(text, limit) {
    var clean = String(text || '').replace(/\s+/g, ' ').trim();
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
    if (!src) return toast('This voice note has no audio attached.');

    /* same button again: pause or resume instead of starting a second copy */
    if (voiceBtn === btn && voiceAudio) {
      if (voiceAudio.paused) {
        voiceAudio.play().catch(function () { toast('Could not play that voice note.'); });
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
        return toast('Could not play that voice note here. Tap play again.');
      }
      toast('This browser cannot play that voice note.');
    });
    audio.play().catch(function () {
      resetVoiceButton();
      toast('Could not play that voice note.');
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

  function openLightbox(url, alt) {
    var box = $('#lightbox');
    if (!box) return;
    var img = $('#lightboxImg');
    img.src = url;
    img.alt = alt || 'Image';
    img.style.transform = 'scale(1) translate(0px, 0px)';
    $('#lightboxSave').href = url;
    $('#lightboxSave').setAttribute('download', (alt || 'image').slice(0, 60));
    box.hidden = false;
    document.body.classList.add('lightbox-open');
  }

  function closeLightbox() {
    var box = $('#lightbox');
    if (!box) return;
    box.hidden = true;
    $('#lightboxImg').removeAttribute('src');
    document.body.classList.remove('lightbox-open');
  }

  function forwardedHtml(msg) {
    var f = msg && msg.forwardedFrom;
    if (!f) return '';
    /* who wrote it is not carried across: a forwarded line never names anybody */
    return '<div class="forwarded-line">' + ICON.forward + '<span>Forwarded</span></div>';
  }

  function mediaHtml(msg, url) {
    var media = msg.media;
    if (!media) return '';
    if (media.kind === 'sticker') {
      return '<div class="msg-media">' + (url
        ? '<img class="sticker-img" src="' + esc(url) + '" alt="' + esc(media.name || 'sticker') + '">'
        : '<div class="file-card"><span class="fi">' + ICON.sticker + '</span><div><div class="fname">Sticker</div><div class="fsize">Unavailable</div></div></div>') + '</div>';
    }
    if (media.kind === 'image') {
      return '<div class="msg-media">' + (url
        ? '<img class="chat-img" src="' + esc(imageThumbUrl(url)) + '" data-full="' + esc(url) + '" alt="' + esc(media.name || 'image') + '" loading="lazy">'
        : '<div class="file-card"><span class="fi">' + ICON.image + '</span><div><div class="fname">' + esc(media.name || 'image') + '</div><div class="fsize">Image unavailable</div></div></div>') + '</div>';
    }
    if (media.kind === 'video') {
      var M = window.NokvethMedia;
      var play = M ? M.playUrl(url) : url;
      var poster = M ? M.posterUrl(url) : '';
      return '<div class="msg-media">' + (url
        ? '<div class="video-card"><video controls preload="metadata" playsinline' +
          (poster ? ' poster="' + esc(poster) + '"' : '') +
          ' src="' + esc(play) + '"></video>' +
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
      return '<div class="msg-media"><div class="voice-card" data-audio="' + esc(playableAudioUrl(url) || '') + '" data-original="' + esc(url || '') + '">' +
        '<button type="button" class="voice-play" aria-label="Play voice note">' + ICON.play + '</button>' +
        '<span class="wave">' + bars + '</span>' +
        '<span class="voice-dur">' + formatDur(media.duration || 0) + '</span></div></div>';
    }
    var inner = '<span class="fi">' + ICON.file + '</span><div><div class="fname">' + esc(media.name || 'file') + '</div>' +
      '<div class="fsize">' + esc(formatBytes(media.size)) + '</div></div>';
    return '<div class="msg-media">' + (url
      ? '<a class="file-card" href="' + esc(url) + '" download="' + esc(media.name || 'file') + '" target="_blank" rel="noopener">' + inner + '</a>'
      : '<span class="file-card">' + inner + '</span>') + '</div>';
  }

  function isOwnerName(name) { return same(name, OWNER); }

  function hexToRgba(hex, alpha) {
    var h = String(hex || '').replace('#', '');
    if (h.length === 3) h = h[0] + h[0] + h[1] + h[1] + h[2] + h[2];
    var n = parseInt(h, 16);
    if (isNaN(n)) return 'rgba(0,0,0,' + alpha + ')';
    return 'rgba(' + ((n >> 16) & 255) + ',' + ((n >> 8) & 255) + ',' + (n & 255) + ',' + alpha + ')';
  }

  /* the colour an account picked; the owner is always red */
  function colourOf(name) {
    var found = state.accounts.filter(function (a) { return same(a.name, name); })[0];
    if (found && found.colour) return found.colour;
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
    var hex = colourOf(name);
    if (!hex) {
      var list = (state.backend && state.backend.colours) || ['#64748b'];
      var sum = 0;
      for (var i = 0; i < name.length; i++) sum = (sum * 31 + name.charCodeAt(i)) % 99991;
      hex = list[sum % list.length];
    }
    return '--mc:' + hex + ';--mcs:' + hexToRgba(hex, 0.15) + ';--mcl:' + hexToRgba(hex, 0.5);
  }

  function nameForUid(uid) {
    var found = state.accounts.filter(function (a) { return a.uid === uid; })[0];
    return found ? found.name : '';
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
    return Object.keys(seen).map(nameForUid).filter(function (n) {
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
      avatarTag(msg.author) +
      '<div class="msg-body">' +
      '<div class="msg-head"><span class="name">' + esc(authorLabel(msg.author)) + '</span>' +
      '<time>' + esc(formatTime(msg.createdAt)) + '</time></div>' +
      '<div class="bubble whisper-bubble"><div class="burn-note">Whisper</div></div>' +
      '</div></article>';
  }

  function renderMessages(opts) {
    opts = opts || {};
    var listEl = $('#messageList');
    var scroller = $('#messages');
    var beforeHeight = scroller.scrollHeight;
    var beforeTop = scroller.scrollTop;

    /* what is due from the schedule joins the room in its own place in time */
    var visible = mergedFeed(state.messages, dueAsMessages(state.sched.mainDue));
    var welcome = state.welcome && !state.welcomed ? state.welcome : '';
    var jobs = visible.map(function (msg) {
      return fetchWhisper(msg).then(function () {
        return resolveMediaUrl(msg).then(function (url) { return { msg: msg, url: url }; });
      });
    });

    return Promise.all(jobs).then(function (items) {
      var lastDay = null;
      var html = items.filter(function (item) {
        return !blockedName(item.msg.author);
      }).map(function (item) {
        var msg = item.msg;
        var mine = state.me && same(msg.author, state.me.name);
        var owner = isOwnerName(msg.author);
        var day = dayLabel(msg.createdAt);
        var divider = '';
        if (day !== lastDay) {
          divider = '<div class="day-divider"><span>' + esc(day) + '</span></div>';
          lastDay = day;
        }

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

        if (msg.deleted) {
          return divider + '<article class="msg deleted' + (mine ? ' mine' : '') + '" data-id="' + esc(msg.id) + '" data-author="' + esc(msg.author) + '">' +
            avatarTag(msg.author) +
            '<div class="msg-body">' +
            '<div class="msg-head"><span class="name">' + esc(authorLabel(msg.author)) + '</span>' +
            '<time>' + esc(formatTime(msg.createdAt)) + '</time></div>' +
            '<div class="bubble"><div class="msg-text deleted-note">This message was deleted</div></div>' +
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

        var reactions = msg.reactions || {};
        var reactionHtml = Object.keys(reactions).map(function (emoji) {
          var people = reactions[emoji] || [];
          if (!people.length) return '';
          var names = reactorNames(people);
          var isMine = state.me && names.some(function (n) { return same(n, state.me.name); });
          return '<button type="button" class="reaction' + (isMine ? ' mine' : '') + '" data-react="' + esc(emoji) + '" data-id="' + esc(msg.id) + '" title="' + esc(names.join(', ')) + '">' +
            '<span>' + esc(emoji) + '</span><span>' + people.length + '</span></button>';
        }).join('');

        var replyHtml = '';
        if (msg.replyTo) {
          var missing = !msg.replyTo.text && !msg.replyTo.author;
          replyHtml = '<div class="reply-quote' + (missing ? ' missing' : '') + '">' +
            (missing ? '<span>original message was deleted</span>'
              : '<strong>' + esc(msg.replyTo.author || 'unknown') + '</strong><span>' + esc(snippet(msg.replyTo.text, 110)) + '</span>') +
            '</div>';
        }

        var whisperLine = '';
        if (msg.whisper) {
          var toMeW = !!(state.me && !same(msg.author, state.me.name));
          var mineW = !!(state.me && same(msg.author, state.me.name));
          /* only the two people in a whisper ever read a name here: the person
             it was written for, and the person who wrote it. Everybody else
             sees that a whisper went by, and nothing more. */
          /* the message carries no name at all: the person it was for is
             whoever the secret under it is named after, and only the two of
             them ever see more than the word "Whisper" */
          /* the words came back for me: either I wrote it (and the message is
             under my name) or I am the one it was written for */
          var forName = (whisperContent(msg) && !mineW) ? 'you' : '';
          whisperLine = '<div class="whisper-line">' +
            (mineW ? 'Whisper'
                   : (forName ? 'Whisper for you from <strong>' + esc(msg.author) + '</strong>' : 'Whisper')) +
            '</div>';
        }

        var readers = seenNames(msg);
        var seenHtml = '';
        if (mine) {
          seenHtml = '<div class="seen-line' + (readers.length ? ' has' : '') + '">' +
            (readers.length ? '✓✓ ' + readers.length : '✓') + '</div>';
        }

        var actions = '<div class="msg-actions">' +
          '<button type="button" data-act="react" data-id="' + esc(msg.id) + '" title="React">' + ICON.smile + '</button>' +
          '<button type="button" data-act="reply" data-id="' + esc(msg.id) + '" title="Reply">' + ICON.reply + '</button>' +
          '<button type="button" data-act="forward" data-id="' + esc(msg.id) + '" title="Forward">' + ICON.forward + '</button>' +
          /* the server only accepts a pin that carries the writer's own name,
             so the button appears on your own message, and on the pin itself
             so anybody can clear one */
          (state.me && (mine || state.me.admin)
            ? '<button type="button" data-act="pin" data-id="' + esc(msg.id) + '" title="' + (state.pinned && state.pinned.messageId === msg.id ? 'Unpin message' : 'Pin message') + '">' + ICON.pin + '</button>' : '') +
          (mine
            ? '<button type="button" data-act="edit" data-id="' + esc(msg.id) + '" title="Edit message">' + ICON.pencil + '</button>' : '') +
          ((state.me && (state.me.admin || same(msg.author, state.me.name)))
            ? '<button type="button" data-act="delete" data-id="' + esc(msg.id) + '" title="Delete message">' + ICON.trash + '</button>' : '') +
          '</div>';

        return divider + '<article class="msg' + (mine ? ' mine' : '') + '" data-id="' + esc(msg.id) + '" data-author="' + esc(msg.author) + '" style="' + colourVars(msg.author) + '">' +
          avatarTag(msg.author) +
          '<div class="msg-body">' +
          '<div class="msg-head"><span class="name' + (owner ? ' owner' : '') + '">' + esc(authorLabel(msg.author)) + '</span>' +
          '<time>' + esc(formatTime(msg.createdAt)) + (msg.editedAt ? '<span class="edited">edited</span>' : '') + '</time></div>' +
          '<div class="bubble">' +
          whisperLine +
          forwardedHtml(msg) +
          replyHtml +
          (whisperContent(msg) && whisperContent(msg).text
            ? '<div class="msg-text" dir="auto">' + highlightMentions(whisperContent(msg).text) + '</div>'
            : (msg.text ? '<div class="msg-text" dir="auto">' + highlightMentions(msg.text) + '</div>' : '')) +
          (whisperContent(msg) && whisperContent(msg).media
            ? mediaHtml({ media: whisperContent(msg).media }, whisperContent(msg).media.url)
            : mediaHtml(msg, item.url)) +
          '</div>' +
          (reactionHtml ? '<div class="reactions">' + reactionHtml + '</div>' : '') +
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
      listEl.innerHTML = html || '<div class="empty-room">No messages yet. Say something.</div>';
      $('#loadOlder').hidden = !state.hasMore;

      if (opts.keepScroll) {
        var delta = scroller.scrollHeight - beforeHeight;
        scroller.scrollTop = beforeTop + delta;
      }

      markVisibleSeen(items);
    });
  }

  /* everyone who is not the author and not the owner records that they saw it */
  function markVisibleSeen(items) {
    if (!state.backend.markSeen || !state.me) return;
    var pending = items.filter(function (item) {
      var m = item.msg;
      if (!m || same(m.author, state.me.name) || isOwnerName(state.me.name)) return false;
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
    setTimeout(function () {
      document.addEventListener('click', closeSeenPopover, { once: true });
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

  function loadOlder() {
    if (state.olderBusy || !state.hasMore || !state.messages.length) return;
    state.olderBusy = true;
    $('#loadOlderBtn').textContent = 'Loading…';
    state.backend.loadMessages({ limit: PAGE, beforeId: state.messages[0].id }).then(function (page) {
      var older = (page.messages || []).filter(function (m) { return !state.knownIds[m.id]; });
      state.hasMore = !!page.hasMore;
      older.forEach(function (m) { state.knownIds[m.id] = true; });
      mergeMessages(page.messages || []);
      return renderMessages({ keepScroll: true });
    }).then(function () {
      state.olderBusy = false;
      $('#loadOlderBtn').textContent = 'Load earlier messages';
      $('#loadOlder').hidden = !state.hasMore;
    }).catch(function () {
      state.olderBusy = false;
      $('#loadOlderBtn').textContent = 'Load earlier messages';
    });
  }

  function scrollToMessage(id) {
    var el = document.querySelector('.msg[data-id="' + id + '"]');
    if (!el) {
      return state.backend.loadMessages({ limit: 200 }).then(function (page) {
        mergeMessages(page.messages || []);
        (page.messages || []).forEach(function (m) { state.knownIds[m.id] = true; });
        return renderMessages({ keepScroll: true });
      }).then(function () {
        var found = document.querySelector('.msg[data-id="' + id + '"]');
        if (!found) { toast('That message is further back in the history.'); return; }
        found.scrollIntoView({ block: 'center', behavior: 'smooth' });
        found.classList.add('flash');
        setTimeout(function () { found.classList.remove('flash'); }, 1800);
      });
    }
    el.scrollIntoView({ block: 'center', behavior: 'smooth' });
    el.classList.add('flash');
    setTimeout(function () { el.classList.remove('flash'); }, 1800);
  }

  /* ---------------- reply + reactions ---------------- */

  function setReply(msg) {
    state.replyTo = { id: msg.id, author: msg.author, text: msg.text || (msg.media ? '[' + msg.media.kind + ']' : '') };
    $('#replyWho').textContent = msg.author;
    $('#replySnippet').textContent = snippet(state.replyTo.text, 90) || 'attachment';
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
    var reactions = msg.reactions || {};
    var keys = Object.keys(reactions).filter(function (e) { return (reactions[e] || []).length; });
    if (!keys.length) return;
    var rect = anchor.getBoundingClientRect();
    var pop = document.createElement('div');
    pop.className = 'react-info';
    pop.innerHTML = '<strong>Reactions</strong>' + keys.map(function (emoji) {
      var names = reactorNames(reactions[emoji]);
      var mine = state.me && names.some(function (n) { return same(n, state.me.name); });
      return '<button type="button" class="react-row' + (mine ? ' mine' : '') + '" data-emoji="' + esc(emoji) + '" data-id="' + esc(msg.id) + '" title="' + esc(mine ? 'Tap to remove your reaction' : 'Tap to react with ' + emoji) + '">' +
        '<span class="react-emoji">' + esc(emoji) + '</span>' +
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
      '<div class="modal-head"><h3>Forward to</h3><button class="icon-btn" id="fwdClose" aria-label="Close">✕</button></div>' +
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
          toast(target.kind === 'room' ? 'Forwarded to the room.' : 'Forwarded privately.');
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

  function loadStickers() {
    return state.backend.listStickers().then(function (list) {
      state.stickers = builtinStickers().concat((list || []).filter(function (s) {
        return s.shared || !s.owner || (state.me && same(s.owner, state.me.name)) || (state.me && state.me.admin);
      }));
      renderStickerPanel();
    }).catch(function () {
      state.stickers = builtinStickers();
      renderStickerPanel();
    });
  }

  function renderStickerPanel() {
    var grid = $('#stickerGrid');
    if (!grid) return;
    var html = state.stickers.map(function (s) {
      var canDelete = !s.builtin && state.me && (state.me.admin || same(s.owner, state.me.name));
      return '<button type="button" class="sticker-tile" data-sticker="' + esc(s.id) + '" title="' + esc(s.name) + '">' +
        '<img src="' + esc(s.url) + '" alt="' + esc(s.name) + '">' +
        (s.builtin ? '' : '<span class="sticker-badge">' + (s.shared ? 'shared' : 'mine') + '</span>') +
        (canDelete ? '<span class="sticker-del" data-del="' + esc(s.id) + '">✕</span>' : '') +
        '</button>';
    }).join('');
    grid.innerHTML = html + '<button type="button" class="sticker-tile add" id="stickerAdd" title="Upload a sticker">＋</button>';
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
    var reply = state.replyTo ? {
      id: state.replyTo.id, author: state.replyTo.author, text: snippet(state.replyTo.text, 120)
    } : null;
    toggleStickerPanel(false);
    state.backend.sendMessage({
      text: '',
      media: { url: sticker.url, name: sticker.name || 'sticker', type: 'image/png', size: 0, kind: 'sticker' },
      replyTo: reply
    }).then(function () {
      clearReply();
    }).catch(function (err) {
      toast(esc(friendlyError(err) || 'Could not send the sticker.'));
    });
  }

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

  function openStickerDialog(file) {
    processStickerImage(file).then(function (made) {
      var suggested = (file.name || 'my-sticker').replace(/\.[^.]+$/, '').slice(0, 40);
      $('#modalRoot').innerHTML =
        '<div class="modal-scrim" id="stickerScrim"><div class="modal">' +
        '<div class="modal-head"><h3>New sticker</h3><button class="icon-btn" id="stickerClose" aria-label="Close">✕</button></div>' +
        '<div class="modal-body">' +
        '<div class="sticker-preview"><img src="' + made.dataUrl + '" alt="sticker preview"></div>' +
        '<div class="field"><label for="stickerName">Name</label><input id="stickerName" maxlength="40" value="' + esc(suggested) + '"></div>' +
        '<label class="opt-row"><input type="radio" name="stickerScope" value="mine" checked>' +
        '<div><strong>Only me</strong><span>Stays on your account. Nobody else sees it.</span></div></label>' +
        '<label class="opt-row"><input type="radio" name="stickerScope" value="shared">' +
        '<div><strong>Everyone on the site</strong><span>Added to the shared sticker panel for every account.</span></div></label>' +
        '</div>' +
        '<div class="modal-foot"><button type="button" class="btn ghost" id="stickerCancel">Cancel</button>' +
        '<button type="button" class="btn primary" id="stickerSave">Save sticker</button></div>' +
        '</div></div>';

      function close() { $('#modalRoot').innerHTML = ''; }
      $('#stickerClose').addEventListener('click', close);
      $('#stickerCancel').addEventListener('click', close);
      $('#stickerScrim').addEventListener('click', function (ev) { if (ev.target.id === 'stickerScrim') close(); });

      $('#stickerSave').addEventListener('click', function () {
        var scope = document.querySelector('input[name="stickerScope"]:checked');
        var name = $('#stickerName').value.trim() || 'sticker';
        $('#stickerSave').disabled = true;
        state.backend.addSticker({
          name: name,
          shared: !!(scope && scope.value === 'shared'),
          dataUrl: made.dataUrl,
          blob: made.blob
        }).then(function () {
          close();
          return loadStickers();
        }).then(function () {
          toggleStickerPanel(true);
          toast('Sticker saved.');
        }).catch(function (err) {
          $('#stickerSave').disabled = false;
          toast(esc(friendlyError(err) || 'Could not save the sticker.'));
        });
      });
    }).catch(function (err) {
      toast(esc(friendlyError(err) || 'Could not use that image.'));
    });
  }

  /* ---------------- composer ---------------- */

  var MAX_LEN = 4000;
  function updateCounter() {
    var input = $('#input');
    var el = $('#charCount');
    var len = input.value.length;
    if (len >= 3500) {
      el.hidden = false;
      el.textContent = len.toLocaleString('en-US') + ' / 4,000';
      el.classList.toggle('near', len >= 3900);
    } else {
      el.hidden = true;
    }
  }

  function autoGrow() {
    var el = $('#input');
    el.style.height = 'auto';
    el.style.height = Math.min(168, el.scrollHeight) + 'px';
  }

  function sendMessage() {
    if (!can('chat')) return permRefused('Chat');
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
    state.backend.sendMessage({
      text: text,
      media: media,
      replyTo: reply,
      whisper: whisper ? { uid: whisper.uid, name: whisper.name } : null,
      burn: burn,
      readers: Math.max(2, (state.accounts || []).length)
    }).then(function () {
      if (whisper) clearWhisper();
      if (burn) setBurnRoom(false);
      input.value = '';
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
      input.focus();
    }).catch(function (err) {
      toast(esc(friendlyError(err) || 'Could not send.'));
    }).then(function () {
      $('#sendBtn').disabled = false;
    });
  }

  function showUploadStrip(name, progress, done) {
    var strip = $('#uploadStrip');
    strip.hidden = false;
    strip.innerHTML = '<span>' + (done ? 'Attached' : 'Uploading') + ' <strong>' + esc(name) + '</strong></span>' +
      (done ? '<button type="button" class="icon-btn" id="clearAttach" aria-label="Remove">✕</button>'
        : '<span class="bar"><i style="width:' + Math.round(progress * 100) + '%"></i></span>');
    if (done) {
      var btn = $('#clearAttach');
      if (btn) btn.addEventListener('click', clearPendingMedia);
    }
  }
  function clearPendingMedia() {
    state.pendingMedia = null;
    var strip = $('#uploadStrip');
    strip.hidden = true;
    strip.innerHTML = '';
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

    function upload(blob) {
      showUploadStrip(blob.name || file.name, 0.05, false);
      return state.backend.uploadMedia(blob, function (p) { showUploadStrip(blob.name || file.name, p, false); })
        .then(function (media) {
          /* the file follows the view that is open: a user room keeps its own */
          if (state.room.open) {
            state.room.pending = media;
            toast('Attached to the room message.');
          } else {
            state.pendingMedia = media;
            showUploadStrip(media.name + ' · ' + formatBytes(media.size), 1, true);
          }
          $('#input').focus();
        })
        .catch(function (err) {
          clearPendingMedia();
          toast(esc(friendlyError(err) || 'Upload failed.'));
        });
    }

    if (kind === 'image' && M) {
      showUploadStrip('Compressing the photo…', 0.04, false);
      return M.compressImage(file).then(function (small) { return upload(small); })
        .catch(function () { return upload(file); });
    }

    if (kind === 'video' && M) {
      showUploadStrip('Checking the video…', 0.04, false);
      return M.probeVideo(file).then(function (info) {
        if (info.duration && info.duration > M.LIMITS.videoSeconds) {
          clearPendingMedia();
          return toast(esc('That video is ' + M.videoSecondsText(info.duration) +
            '. The limit is ' + M.videoSecondsText(M.LIMITS.videoSeconds) + '.'));
        }
        return upload(file);
      });
    }

    return upload(file);
  }

  /* ---------------- voice notes ---------------- */

  var recorder = null, recChunks = [], recTimer = null, recStart = 0, recStream = null, recStopTimer = null;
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
      return toast('Voice notes need a secure page. Open the site on its https:// address.');
    }
    if (!micSupported()) {
      return toast('This browser cannot record audio. Use Chrome on Android, or Safari 14.3 or newer on iPhone.');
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
          return toast('This browser cannot record audio.');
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
      $('#recording').hidden = false;
      $('#voiceBtn').classList.add('live');
      recTimer = setInterval(function () {
        $('#recTime').textContent = formatDur((Date.now() - recStart) / 1000);
      }, 250);
    }).catch(function (err) {
      toast(esc(micErrorText(err)));
    });
  }

  function stopRecording(send) {
    if (!recorder || recorder.state === 'inactive') return;
    recorder._send = send;
    try { recorder.stop(); } catch (e) { /* already stopping */ }
  }

  function finishRecording() {
    var finished = recorder;
    var shouldSend = !!(finished && finished._send);
    var seconds = (Date.now() - recStart) / 1000;
    if (recStream) recStream.getTracks().forEach(function (t) { t.stop(); });
    recStream = null;
    clearInterval(recTimer);
    $('#recording').hidden = true;
    var roomBar = $('#roomRecBar');
    if (roomBar) roomBar.hidden = true;
    recTarget = 'main';
    $('#voiceBtn').classList.remove('live');
    $('#recTime').textContent = '0:00';
    recorder = null;

    /* some browsers hand over the last chunk a moment after stop() */
    clearTimeout(recStopTimer);
    recStopTimer = setTimeout(function () {
      var chunks = recChunks;
      recChunks = [];
      var type = (finished && finished.mimeType) || (chunks[0] && chunks[0].type) || 'audio/webm';
      if (!shouldSend) return;
      var blob = new Blob(chunks, { type: type });
      if (!blob.size) return toast('The recording came out empty. Check that the microphone is allowed, then try again.');
      var ext = type.indexOf('mp4') >= 0 ? 'm4a' : type.indexOf('ogg') >= 0 ? 'ogg' : 'webm';
      var file = new File([blob], 'voice-note.' + ext, { type: type });
      showUploadStrip('voice note', 0.3, false);
      state.backend.uploadMedia(file, function (p) { showUploadStrip('voice note', p, false); }).then(function (media) {
        media.kind = 'audio';
        media.duration = Math.round(seconds);
        if (recTarget === 'room' && state.room.open) {
          clearPendingMedia();
          if (!roomPerm(state.room.data, 'voiceNotes')) {
            toast('Voice notes are not allowed for you in this room.');
            return;
          }
          return state.backend.sendRoomMessage(state.room.id, { text: '', media: media, replyTo: null });
        }
        clearPendingMedia();
        return state.backend.sendMessage({ text: '', media: media, replyTo: null });
      }).catch(function (err) {
        clearPendingMedia();
        toast(esc(friendlyError(err) || 'Could not send the voice note.'));
      });
    }, 250);
  }

  /* ---------------- direct messages ---------------- */

  function blockedName(name) {
    return state.blocks.names.some(function (n) { return same(n, name); });
  }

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

  function renderThreads(list) {
    state.threads = list || [];
    paintBadge();
    /* the list stays: a closed account still reads what reaches it */
    var dmBox = $('#dmThreads');
    if (dmBox && state.me && !canDm() && !(list || []).length) {
      dmBox.innerHTML = '<li class="empty-row">Private chats are off for your account</li>';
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
    box.innerHTML = state.threads.map(function (t) {
      return '<li class="dm-thread" data-dm-uid="' + esc(t.otherUid) + '" data-dm-name="' + esc(t.otherName) + '" data-conv="' + esc(t.id) + '">' +
        avatarTag(t.otherName) +
        '<span><strong>' + esc(t.otherName || 'Unknown') + '</strong>' +
        '<span class="dm-last">' + esc(t.lastText || 'No messages yet') + '</span></span>' +
        (t.unread ? '<span class="unread-badge">' + (t.unread > 99 ? '99+' : t.unread) + '</span>' : '') + '</li>';
    }).join('') || '<li class="empty-row">No private chats yet</li>';
  }

  function paintBlockButton() {
    var btn = $('#dmBlock');
    if (!btn || !state.dm.uid) return;
    var on = blockedUid(state.dm.uid);
    btn.textContent = on ? '↩' : '⛔';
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
    if (m.deleted) {
      return '<article class="msg deleted' + (mine ? ' mine' : '') + '" data-id="' + esc(m.id) + '" style="' + colourVars(m.author) + '">' +
        avatarTag(m.author) +
        '<div class="msg-body">' +
        '<div class="msg-head"><span class="name">' + esc(authorLabel(m.author)) + '</span><time>' + esc(formatTime(m.createdAt)) + '</time></div>' +
        '<div class="bubble"><div class="msg-text deleted-note">This message was deleted</div></div>' +
        '</div></article>';
    }
    /* my own message shows whether the other person has opened the thread:
       one tick sent, two ticks read. Nothing is shown in the owner's view,
       because the other person's reading is not his business. */
    var seenHtml = '';
    if (mine && !state.dm.readOnly) {
      var read = !!(state.dm.readAt && m.createdAt && m.createdAt <= state.dm.readAt);
      seenHtml = '<div class="seen-line' + (read ? ' has' : '') + '" title="' +
        (read ? 'Read' : 'Sent') + '">' + (read ? '✓✓' : '✓') + '</div>';
    }
    return '<article class="msg' + (mine ? ' mine' : '') + '" data-id="' + esc(m.id) + '" style="' + colourVars(m.author) + '">' +
      avatarTag(m.author) +
      '<div class="msg-body">' +
      '<div class="msg-head"><span class="name">' + esc(authorLabel(m.author)) + '</span><time>' + esc(formatTime(m.createdAt)) + (m.editedAt ? '<span class="edited">edited</span>' : '') + '</time></div>' +
      '<div class="bubble">' +
      forwardedHtml(m) +
      (m.text ? '<div class="msg-text" dir="auto">' + highlightMentions(m.text) + '</div>' : '') +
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

  function renderDM() {
    var box = $('#dmList');
    if (!box) return;
    var rows = mergedFeed(state.dm.messages, dueAsMessages(state.sched.dmDue)).map(dmMsgHtml).join('');
    if (blockedUid(state.dm.uid)) {
      rows += '<div class="dm-empty dm-blocked-note">You blocked this person. Their private messages cannot reach you, and their room messages are hidden for you.</div>';
    }
    box.innerHTML = rows || '<div class="dm-empty">No private messages yet. Say hello.</div>';
    var scroller = $('#dmMessages');
    if (scroller) scroller.scrollTop = scroller.scrollHeight;
  }

  function openDM(uid, name, opts) {
    opts = opts || {};
    if (!opts.convId && (!uid || !name)) return;
    if (state.dm.unsub) { try { state.dm.unsub(); } catch (e) {} }
    var seed = opts.convId
      ? (state.threads || []).filter(function (x) { return x.id === opts.convId; })[0]
      : null;
    state.dm = { open: true, uid: uid, name: name, convId: opts.convId || '', messages: [], unsub: null,
      readOnly: !!opts.readOnly, readAt: seed ? (seed.otherReadAt || 0) : 0 };
    $('#dmName').textContent = name;
    $('#dmSub').textContent = opts.readOnly ? 'Owner view · they cannot see that you opened this' : 'Private conversation';
    $('#dmComposer').hidden = !!opts.readOnly;
    /* a closed account can open and read a thread, but not write in it */
    var dmOpen = canDm();
    var dmInput = $('#dmInput');
    if (dmInput) {
      dmInput.disabled = !dmOpen;
      dmInput.placeholder = dmOpen ? 'Private message' : 'Private chat is not available for your account';
    }
    var dmSend = $('#dmComposer .send-btn');
    if (dmSend) dmSend.disabled = !dmOpen;
    $('#dmBlock').hidden = !!opts.readOnly;
    $('#dmCall').hidden = !!opts.readOnly;
    $('#dmVideo').hidden = !!opts.readOnly;
    $('#dmView').hidden = false;
    var ownerV = $('#ownerView');
    if (ownerV) ownerV.hidden = true;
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
        state.dm.messages = list || [];
        renderDM();
        noteDmArrivals(list, { convId: opts.convId, uid: state.dm.uid, name: state.dm.name });
        if (!state.dm.readOnly && state.dm.open && state.dm.convId === opts.convId
            && state.backend.markConversationRead) {
          var newest2 = (list || []).reduce(function (a, m) { return Math.max(a, m.createdAt || 0); }, 0);
          state.backend.markConversationRead(opts.convId, newest2);
        }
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
        state.dm.messages = list || [];
        renderDM();
        noteDmArrivals(list, { convId: convId, uid: state.dm.uid, name: state.dm.name });
        /* a message that arrives while the thread is open counts as read, so
           the badge clears on this side without a reload */
        if (!state.dm.readOnly && state.dm.open && state.dm.convId === convId
            && state.backend.markConversationRead) {
          var newest = (list || []).reduce(function (a, m) { return Math.max(a, m.createdAt || 0); }, 0);
          state.backend.markConversationRead(convId, newest);
        }
      });
    }).catch(function (err) {
      toast(esc(friendlyError(err) || 'Could not open that conversation.'));
    });
    setTimeout(function () { var i = $('#dmInput'); if (i) i.focus(); }, 120);
  }

  /* a picture or a video in a private chat: same compression and limits */
  function sendDmFile(file) {
    var M = window.NokvethMedia;
    var verdict = M ? M.check(file) : { ok: true, kind: 'file' };
    if (!verdict.ok) return toast(esc(verdict.reason));
    if (!state.dm.convId) return toast('Open the conversation first.');

    function send(blob) {
      showUploadStrip(blob.name || file.name, 0.05, false);
      return state.backend.uploadMedia(blob, function (p) { showUploadStrip(blob.name || file.name, p, false); })
        .then(function (media) {
          clearPendingMedia();
          return state.backend.sendDirect(state.dm.convId, state.dm.uid, { text: '', media: media });
        })
        .catch(function (err) {
          clearPendingMedia();
          var msg = err && err.code === 'permission-denied'
            ? 'This person has blocked you, so the message was not delivered.'
            : (friendlyError(err) || 'Could not send that file.');
          toast(esc(msg));
        });
    }

    if (verdict.kind === 'image' && M) {
      showUploadStrip('Compressing the photo…', 0.04, false);
      return M.compressImage(file).then(send).catch(function () { return send(file); });
    }
    if (verdict.kind === 'video' && M) {
      showUploadStrip('Checking the video…', 0.04, false);
      return M.probeVideo(file).then(function (info) {
        if (info.duration && info.duration > M.LIMITS.videoSeconds) {
          clearPendingMedia();
          return toast(esc('That video is ' + M.videoSecondsText(info.duration) +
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
    $('#dmView').hidden = true;
    $('#dmComposer').hidden = false;
    $('#dmBlock').hidden = false;
    $('.chat').classList.remove('dm-open');
  }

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
    if (!msg) return;
    var root = $('#modalRoot');
    root.innerHTML =
      '<div class="modal-scrim" id="editScrim"><div class="modal">' +
      '<div class="modal-head"><h3>Edit message</h3><button class="icon-btn" id="editClose" aria-label="Close">✕</button></div>' +
      '<div class="modal-body">' +
      '<p class="hint">Everyone sees the new text, and the message is marked as edited.</p>' +
      '<textarea id="editText" rows="4" maxlength="4000">' + esc(msg.text || '') + '</textarea>' +
      '<p class="lock-err" id="editErr" role="alert"></p>' +
      '</div>' +
      '<div class="modal-foot"><button type="button" class="btn ghost" id="editCancel">Cancel</button>' +
      '<button type="button" class="btn" id="editSave">Save</button></div>' +
      '</div></div>';
    var close = function () { root.innerHTML = ''; };
    root.querySelector('#editClose').addEventListener('click', close);
    root.querySelector('#editCancel').addEventListener('click', close);
    var box = root.querySelector('#editText');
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

  function ownerContactSeenKey() {
    return 'nokveth.request.seen.' + (state.me ? state.me.uid : '');
  }

  function paintOwnerBadge(messages) {
    var badge = $('#ownerContactBadge');
    if (!badge) return;
    var last = 0;
    (messages || []).forEach(function (m) { if (m.from === 'owner') last = Math.max(last, m.at || 0); });
    var seen = 0;
    try { seen = Number(localStorage.getItem(ownerContactSeenKey()) || 0); } catch (e) {}
    badge.hidden = !(last > seen);
  }

  /* the conversation with the owner is a chat of its own, not a panel: the
     same bubbles, times and ticks as a private chat, in the owner's colour.
     It is stored where it always was, so the badge and the counter keep
     working, and only the two people in it can read it. */
  function ownerBubble(m) {
    var mine = m.from !== 'owner';
    var face = mine ? '<span class="avatar">' + esc(initials(state.me && state.me.name)) + '</span>'
      : '<span class="owner-face" aria-hidden="true">N</span>';
    return '<article class="msg owner-msg' + (mine ? ' mine' : '') + '" data-id="' + esc(m.id || '') + '">' +
      face +
      '<div class="msg-body">' +
      '<div class="msg-head"><span class="name">' + esc(mine ? (state.me && state.me.name) || '' : window.NokvethI18n.t('owner.name')) + '</span>' +
      '<time>' + esc(formatTime(m.at)) + '</time></div>' +
      '<div class="bubble"><div class="msg-text" dir="auto">' + esc(m.text) + '</div></div>' +
      /* the owner reads without leaving a trace anywhere, so his reading is
         never shown; a message of mine reads as sent */
      (mine ? '<div class="seen-line" title="' + esc(window.NokvethI18n.t('Sent')) + '">✓</div>' : '') +
      '</div></article>';
  }

  /* the owner's automatic message shows once per member: it is kept in
     settings/ownerIntro with the moment it was written, and the member keeps
     the moment they last saw, so a new text greets them once more and an old
     one never repeats */
  function ownerIntroKey() {
    return 'nokveth.ownerIntro.' + (state.me ? state.me.uid : '');
  }

  function introBubble(intro) {
    return '<article class="msg owner-msg owner-intro" data-id="intro">' +
      '<span class="owner-face" aria-hidden="true">N</span>' +
      '<div class="msg-body">' +
      '<div class="msg-head"><span class="name">' + esc(window.NokvethI18n.t('owner.name')) + '</span>' +
      '<time>' + esc(formatTime(intro.at)) + '</time></div>' +
      '<div class="bubble"><div class="msg-text" dir="auto">' + esc(intro.text) + '</div></div>' +
      '</div></article>';
  }

  function introSeen() {
    try { return Number(localStorage.getItem(ownerIntroKey()) || 0); } catch (e) { return 0; }
  }

  function renderOwnerChat() {
    var box = $('#ownerList');
    if (!box) return;
    var list = state.ownerMsgs || [];
    var intro = state.ownerIntro;
    /* decided once per opening: the marker is written when the chat opens, so
       a second render in the same visit does not take the message away */
    if (state.ownerIntroShow === null && intro && intro.text) {
      state.ownerIntroShow = !!(intro && intro.text && (intro.at || 0) > introSeen());
      if (state.ownerIntroShow) {
        try { localStorage.setItem(ownerIntroKey(), String(intro.at || Date.now())); } catch (e) {}
      }
    }
    var showIntro = !!state.ownerIntroShow && !!(intro && intro.text);
    box.innerHTML = (showIntro ? introBubble(intro) : '') +
      (list.length
        ? list.map(ownerBubble).join('')
        : (showIntro ? '' : '<div class="owner-empty">' + esc(window.NokvethI18n.t('owner.empty')) + '</div>'));
    var scroller = $('#ownerMessages');
    if (scroller) scroller.scrollTop = scroller.scrollHeight;
  }

  function closeOwnerChat() {
    if (state.ownerUnsub) { try { state.ownerUnsub(); } catch (e) {} state.ownerUnsub = null; }
    if (state.ownerIntroUnsub) { try { state.ownerIntroUnsub(); } catch (e) {} state.ownerIntroUnsub = null; }
    $('#ownerView').hidden = true;
    $('.chat').classList.remove('dm-open');
  }

  function openOwnerChat() {
    if (!state.backend.onMyRequest) return;
    if (!can('contactOwner')) return permRefused('Contacting the owner');
    $('#dmView').hidden = true;
    var roomView = $('#roomView');
    if (roomView) roomView.hidden = true;
    $('#ownerView').hidden = false;
    $('.chat').classList.add('dm-open');
    $('#sidebar').classList.remove('open');
    state.ownerIntroShow = null;
    renderOwnerChat();
    if (state.ownerUnsub) { try { state.ownerUnsub(); } catch (e) {} }
    if (state.ownerIntroUnsub) { try { state.ownerIntroUnsub(); } catch (e) {} }
    if (state.backend.onOwnerIntro) {
      state.ownerIntroUnsub = state.backend.onOwnerIntro(function (intro) {
        state.ownerIntro = intro;
        renderOwnerChat();
      });
    }
    state.ownerUnsub = state.backend.onMyRequest(function (data) {
      state.ownerMsgs = (data && data.messages) || [];
      state.ownerReq = (data && data.req) || null;
      renderOwnerChat();
      var last = 0;
      state.ownerMsgs.forEach(function (m) { if (m.from === 'owner') last = Math.max(last, m.at || 0); });
      if (last) { try { localStorage.setItem(ownerContactSeenKey(), String(last)); } catch (e) {} }
      paintOwnerBadge([]);
    });
    setTimeout(function () { var i = $('#ownerInput'); if (i) i.focus(); }, 120);
  }

  function openOwnerContact() {
    return openOwnerChat();
  }

  /* ---------------- app lock + alerts ---------------- */

  function paintLockLabel() {
    var Lock = window.NokvethLock;
    var label = $('#lockLabel');
    if (label) label.textContent = Lock && Lock.isEnabled() ? 'App lock on' : 'App lock';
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
          toast('Unlocked. Set a new PIN in <strong>App lock</strong> if you want one.');
        }
      });
      paintLockLabel();
    }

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
            if (res === 'granted') toast('Alerts are on for this device.');
            else if (res === 'denied') toast('Alerts stay off. You can change that in the browser settings.');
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
        '<button class="icon-btn" id="lkClose" aria-label="Close">✕</button></div>' +
        '<div class="modal-body">' +
        '<p class="hint">4 to 6 digits. They are stored only as a scrambled hash on this device, and the lock asks for them when the app comes back after a few minutes away.</p>' +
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
        if (!/^\d{4,6}$/.test(p1)) { err.textContent = 'Use 4 to 6 digits.'; return; }
        if (p1 !== p2) { err.textContent = 'The two PINs do not match.'; return; }
        Lock.enable(p1).then(function () {
          closeModal();
          paintLockLabel();
          toast('App lock is on.');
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
      '<div class="modal-head"><h3>App lock</h3><button class="icon-btn" id="lkClose" aria-label="Close">✕</button></div>' +
      '<div class="modal-body">' +
      '<p class="hint">The app locks itself after ' + Lock.lockAfter() + ' minutes away, and every time it is opened fresh.</p>' +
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
        toast('Fingerprint unlock is off.');
        openLockModal('manage');
        return;
      }
      Lock.enableBiometric().then(function () {
        toast('Fingerprint unlock is on.');
        openLockModal('manage');
      }).catch(function (e) { err2.textContent = friendlyError(e) || 'Could not set up fingerprint unlock.'; });
    });
    root.querySelector('#lkDisable').addEventListener('click', function () {
      Lock.unlockWithPin(root.querySelector('#lkOff').value).then(function () {
        Lock.disable();
        closeModal();
        paintLockLabel();
        toast('App lock is off.');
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
      $('#searchInput').focus();
    }
  }

  function runSearch(query) {
    var box = $('#searchResults');
    if (!query.trim()) { box.innerHTML = ''; return; }
    state.backend.searchMessages(query).then(function (hits) {
      if (!hits.length) { box.innerHTML = '<div class="search-empty">No messages match “' + esc(query) + '”.</div>'; return; }
      box.innerHTML = hits.map(function (m) {
        var where = m.place === 'dm' ? (m.otherName || 'Private chat') : 'Public room';
        return '<button type="button" class="search-hit" data-id="' + esc(m.id) + '" data-place="' + esc(m.place || 'room') + '"' +
          (m.place === 'dm' ? ' data-conv="' + esc(m.conv) + '" data-uid="' + esc(m.otherUid) + '" data-name="' + esc(m.otherName || '') + '"' : '') + '>' +
          '<span class="where">' + esc(where) + '</span>' +
          '<strong>' + esc(m.author) + '</strong>' +
          '<span>' + esc(snippet(m.text || '[' + (m.media ? m.media.kind : 'message') + ']', 90)) + '</span>' +
          '<span class="t">' + esc(formatTime(m.createdAt)) + '</span></button>';
      }).join('');
    });
  }

  /* ---------------- admin ---------------- */

  function loadPinned() {
    if (!state.backend.getPinned) return;
    state.backend.getPinned().catch(function () { return null; }).then(function (pin) {
      state.pinned = pin;
      renderPinned();
    });
  }

  function paintAnnouncement() {
    var bar = $('#announceBar');
    if (!bar) return;
    var a = state.announcement;
    if (!a || !a.text) { bar.hidden = true; return; }
    var seen = '';
    try { seen = localStorage.getItem('nokveth.announce.seen') || ''; } catch (e) {}
    if (seen === a.id) { bar.hidden = true; return; }
    $('#announceText').textContent = a.text;
    bar.hidden = false;
  }

  function renderPinned() {
    var bar = $('#pinnedBar');
    if (!bar) return;
    var pin = state.pinned;
    if (!pin || !pin.messageId) { bar.hidden = true; return; }
    bar.hidden = false;
    $('#pinText').textContent = (pin.author ? pin.author + ': ' : '') + (pin.text || '[' + (pin.kind || 'message') + ']');
    $('#pinUnpin').hidden = !(state.me && state.me.admin);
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
      state.liveCalls = list || [];
      $('#adminCalls').innerHTML = (list || []).map(function (c) {
        var names = (c.names || []).filter(Boolean);
        var who = names.length ? names.join('  /  ') : 'Two members';
        return '<div class="admin-acc" style="display:flex;align-items:center;justify-content:space-between;gap:8px;margin-bottom:6px">' +
          '<span>' + esc(who) + ' <span class="hint">' + esc(c.mode === 'video' ? 'video' : 'voice') + '</span></span>' +
          '<span style="display:flex;gap:6px">' +
          '<button type="button" class="btn ghost" data-listen="' + esc(c.id) + '" data-video="0" style="width:auto;padding:0 12px;height:32px">Listen</button>' +
          '<button type="button" class="btn ghost" data-listen="' + esc(c.id) + '" data-video="1" style="width:auto;padding:0 12px;height:32px">Watch</button>' +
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
      '<div class="modal-head"><h3>Admin panel</h3><button class="icon-btn" id="adminClose" aria-label="Close">✕</button></div>' +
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
      '<p>Listen or watch without appearing: no microphone, no camera, no name, nothing written into the call.</p></div>' +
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
        toast('Admin settings saved.');
      });
    });
    $('#clearRoom').addEventListener('click', function () {
      if (!confirm('Delete every message in the room? This cannot be undone.')) return;
      var btn = $('#clearRoom');
      btn.disabled = true;
      btn.textContent = 'Clearing…';
      state.backend.clearRoom().then(function (count) {
        closeModal();
        toast('Room cleared — ' + count + ' messages deleted.');
      }).catch(function (err) {
        btn.disabled = false;
        btn.textContent = 'Delete every message';
        toast(esc(friendlyError(err) || 'Could not clear the room.'));
      });
    });
    $('#adminClose').addEventListener('click', closeModal);
    $('#adminCalls').addEventListener('click', function (ev) {
      var btn = ev.target.closest('[data-listen]');
      if (!btn || !window.NokvethCalls) return;
      var callId = btn.getAttribute('data-listen');
      var withVideo = btn.getAttribute('data-video') === '1';
      var call = (state.liveCalls || []).filter(function (c) { return c.id === callId; })[0];
      if (!call) return;
      closeModal();
      window.NokvethCalls.observe(callId, call.members || [], call.names || [], withVideo, call.kind);
    });
    paintAdminPanel();
    $('#adminAccounts').addEventListener('change', function (ev) {
      var box = ev.target.closest('[data-calls-uid]');
      if (!box) return;
      var uid = box.getAttribute('data-calls-uid');
      var on = box.checked;
      box.disabled = true;
      state.backend.setCallsEnabled(uid, on).then(function () {
        box.disabled = false;
        toast(on ? 'Calls allowed for that account.' : 'Calls turned off for that account.');
        refreshAccounts();
      }).catch(function (err) {
        box.checked = !on;
        box.disabled = false;
        toast(esc(friendlyError(err) || 'Could not change that.'));
      });
    });
    $('#adminAccounts').addEventListener('click', function (ev) {
      var btn = ev.target.closest('[data-rm-uid]');
      if (!btn) return;
      var nm = btn.getAttribute('data-rm-name');
      if (!confirm('Remove ' + nm + '? Their private chats go, their room messages stay as "Deleted account", and the name stays reserved.')) return;
      btn.disabled = true;
      state.backend.ownerRemoveAccount(btn.getAttribute('data-rm-uid'), nm).then(function () {
        toast(esc(nm + ' was removed.'));
        return refreshAccounts();
      }).then(function () {
        renderMessages({ keepScroll: true });
        closeModal();
      }).catch(function (err) {
        btn.disabled = false;
        toast(esc(friendlyError(err) || 'Could not remove that account.'));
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
    if (!state.me) return;
    var acct = state.accounts.filter(function (a) { return same(a.name, state.me.name); })[0] || {};
    var root = $('#modalRoot');
    root.innerHTML =
      '<div class="modal-scrim" id="profScrim"><div class="modal">' +
      '<div class="modal-head"><h3>My profile</h3><button class="icon-btn" id="profClose" aria-label="Close">✕</button></div>' +
      '<div class="modal-body">' +
      '<div class="profile-top">' + avatarTag(state.me.name) +
      '<div><strong>' + esc(state.me.name) + '</strong><span>Names cannot be changed.</span></div></div>' +
      '<div class="field" style="margin-top:14px"><label>Profile picture</label>' +
      '<div class="profile-actions"><button type="button" class="btn ghost" id="pickPhoto" style="width:auto;padding:0 14px;height:36px">Choose a picture</button>' +
      (acct.photoURL ? '<button type="button" class="btn ghost" id="clearPhoto" style="width:auto;padding:0 14px;height:36px">Remove</button>' : '') +
      '</div><p>The picture is uploaded to Cloudinary and shown next to your messages.</p></div>' +
      '<div class="field"><label>Message colour</label>' +
      '<div class="swatches" id="swatches"></div>' +
      '<p>Your messages appear in this colour. One colour per account, and red is the owner\'s.</p></div>' +
      '<div class="field"><label>' + window.NokvethI18n.t('lang.label') + '</label>' +
      '<div class="lang-row">' +
      '<button type="button" class="btn ghost lang-btn' + (window.NokvethI18n.lang() === 'ar' ? ' on' : '') + '" data-lang="ar">عربي</button>' +
      '<button type="button" class="btn ghost lang-btn' + (window.NokvethI18n.lang() === 'en' ? ' on' : '') + '" data-lang="en">English</button>' +
      '</div><p>' + window.NokvethI18n.t('lang.label') + ' · ' + esc(state.me.name) + '</p></div>' +
      '<div class="field"><label>Change password</label>' +
      '<input id="oldPass" type="password" placeholder="Current password" autocomplete="current-password">' +
      '<input id="newPass" type="password" placeholder="New password (6+ characters)" autocomplete="new-password" style="margin-top:8px">' +
      '<button type="button" class="btn ghost" id="changePass" style="width:auto;padding:0 14px;height:36px;margin-top:8px">Update password</button></div>' +
      '</div>' +
      '<div class="modal-foot"><button type="button" class="btn primary" id="profDone">Done</button></div>' +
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
        toast(window.NokvethI18n.t('lang.saved'));
        setTimeout(function () { location.reload(); }, 350);
      });
    });
    $('#profClose').addEventListener('click', close);
    $('#profDone').addEventListener('click', close);
    $('#profScrim').addEventListener('click', function (ev) { if (ev.target.id === 'profScrim') close(); });

    attachEyes(root);
    $('#pickPhoto').addEventListener('click', function () {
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
        var tip = isMine ? 'Your colour' : by ? 'Used by ' + by : ownerOnly ? 'The owner\'s colour' : 'Free';
        return '<button type="button" class="swatch' + (isMine ? ' on' : '') + (off ? ' off' : '') + '"' +
          ' data-colour="' + esc(key) + '"' + (off ? ' disabled' : '') +
          ' style="background:' + esc(key) + '" title="' + esc(tip) + '" aria-label="' + esc(tip) + '"></button>';
      }).join('');
    }
    renderSwatches();
    $('#swatches').addEventListener('click', function (ev) {
      var btn = ev.target.closest('.swatch');
      if (!btn || btn.disabled) return;
      var colour = btn.getAttribute('data-colour');
      btn.disabled = true;
      state.backend.setColour(colour).then(function () {
        return refreshAccounts();
      }).then(function () {
        renderSwatches();
        renderMessages({ keepScroll: true });
        toast('Colour updated.');
      }).catch(function (err) {
        var msg = err && err.code === 'permission-denied'
          ? 'Colour changes are not switched on for this site yet.'
          : (friendlyError(err) || 'Could not change the colour.');
        toast(esc(msg));
        renderSwatches();
      });
    });

    if ($('#clearPhoto')) {
      $('#clearPhoto').addEventListener('click', function () {
        state.backend.updateProfile({ photoURL: '' }).then(function () {
          return refreshAccounts();
        }).then(function () { close(); toast('Picture removed.'); })
          .catch(function (err) { toast(esc(friendlyError(err) || 'Could not update the profile.')); });
      });
    }
    $('#changePass').addEventListener('click', function () {
      var current = $('#oldPass').value;
      var next = $('#newPass').value;
      if (next.length < 6) return toast('The new password needs 6 characters or more.');
      $('#changePass').disabled = true;
      state.backend.changePassword(current, next).then(function () {
        close();
        toast('Password updated.');
      }).catch(function (err) {
        $('#changePass').disabled = false;
        toast(esc(err && err.code === 'auth/wrong-password' ? 'The current password is not right.' : (friendlyError(err) || 'Could not change the password.')));
      });
    });
  }

  function openDeleteAccount() {
    if (!state.me) return;
    /* the owner account is the site: no modal, no password prompt, nothing */
    if (state.me.admin) { toast('The owner account cannot be deleted from the app.'); return; }
    var root = $('#modalRoot');
    root.innerHTML =
      '<div class="modal-scrim" id="delScrim"><div class="modal">' +
      '<div class="modal-head"><h3>Delete my account</h3><button class="icon-btn" id="delClose" aria-label="Close">✕</button></div>' +
      '<div class="modal-body">' +
      '<p class="hint">This removes <strong>' + esc(state.me.name) + '</strong> for good: your messages in the room, your stickers, and the name itself, which becomes free for someone else to take. It cannot be undone.</p>' +
      '<div class="field"><label for="delPass">Type your password to confirm</label>' +
      '<input id="delPass" type="password" autocomplete="current-password" placeholder="Password"></div>' +
      '</div>' +
      '<div class="modal-foot"><button type="button" class="btn ghost" id="delCancel">Keep my account</button>' +
      '<button type="button" class="btn danger" id="delConfirm">Delete forever</button></div>' +
      '</div></div>';

    attachEyes(root);
    $('#delClose').addEventListener('click', closeModal);
    $('#delCancel').addEventListener('click', closeModal);
    $('#delScrim').addEventListener('click', function (ev) { if (ev.target.id === 'delScrim') closeModal(); });
    $('#delConfirm').addEventListener('click', function () {
      var password = $('#delPass').value;
      if (!password) { $('#delPass').focus(); return; }
      $('#delConfirm').disabled = true;
      $('#delConfirm').textContent = 'Deleting…';
      state.backend.deleteAccount(password).then(function () {
        resetToAuth('Your account was deleted.');
      }).catch(function (err) {
        $('#delConfirm').disabled = false;
        $('#delConfirm').textContent = 'Delete forever';
        toast(esc(err && err.code === 'auth/wrong-password' ? 'That password is not right.' : (friendlyError(err) || 'Could not delete the account.')));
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

  function wireStaticHandlers() {
    $('#themeBtn').addEventListener('click', toggleTheme);
    $('#themeBtn2').addEventListener('click', toggleTheme);

    $('#ownerForm').addEventListener('submit', function (e) { e.preventDefault(); createOwner(); });
    $('#signinForm').addEventListener('submit', function (e) { e.preventDefault(); signIn(); });
    $('#signupForm').addEventListener('submit', function (e) { e.preventDefault(); signUp(); });

    $$('.tab').forEach(function (tab) {
      tab.addEventListener('click', function () {
        $$('.tab').forEach(function (t) { t.classList.toggle('active', t === tab); });
        var isSignin = tab.getAttribute('data-tab') === 'signin';
        $('#signinForm').hidden = !isSignin;
        $('#signupForm').hidden = isSignin;
        showAuthError('');
      });
    });

    $('#signOutBtn').addEventListener('click', function () {
      state.backend.signOut().then(function () { resetToAuth(); });
    });

    $('#adminBtn').addEventListener('click', function () {
      wireDashboard();
      if (window.NokvethDash) window.NokvethDash.open();
      else openAdmin();
    });
    $('#deleteAccountBtn').addEventListener('click', openDeleteAccount);
    attachEyes(document);
    $('#profileBtn').addEventListener('click', openProfile);
    $('#pinJump').addEventListener('click', function () {
      if (state.pinned && state.pinned.messageId) scrollToMessage(state.pinned.messageId);
    });
    $('#announceClose').addEventListener('click', function () {
      var a = state.announcement;
      if (a && a.id) { try { localStorage.setItem('nokveth.announce.seen', a.id); } catch (e) {} }
      $('#announceBar').hidden = true;
    });
    $('#pinUnpin').addEventListener('click', function () {
      state.backend.setPinned(null).then(loadPinned).catch(function (err) { toast(esc(friendlyError(err))); });
    });

    $('#ownerContactBtn').addEventListener('click', openOwnerContact);
    $('#ownerBack').addEventListener('click', closeOwnerChat);
    $('#ownerComposer').addEventListener('submit', function (ev) {
      ev.preventDefault();
      var box = $('#ownerInput');
      var text = (box.value || '').trim();
      if (!text) return;
      box.value = '';
      state.backend.sendRequestMessage(text).catch(function (err) {
        toast(esc(friendlyError(err) || 'Could not send that.'));
      });
    });
    $('#ownerInput').addEventListener('keydown', function (ev) {
      if (ev.key === 'Enter' && !ev.shiftKey) {
        ev.preventDefault();
        $('#ownerComposer').dispatchEvent(new Event('submit', { cancelable: true }));
      }
    });
    $('#lockBtn').addEventListener('click', function () { openLockModal(); });
    $('#whisperBtn').addEventListener('click', function (ev) {
      if (state.whisperTo) { clearWhisper(); return; }
      hintOnce('whisper', window.NokvethI18n.t('hint.whisper'), ev.currentTarget);
      openWhisperPicker();
    });
    $('#whisperClear').addEventListener('click', clearWhisper);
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
    $('#searchClose').addEventListener('click', function () { toggleSearch(false); });
    $('#searchInput').addEventListener('input', function (ev) {
      var value = ev.target.value;
      clearTimeout(state.searchTimer);
      state.searchTimer = setTimeout(function () { runSearch(value); }, 180);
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
        if (act === 'react') {
        if (!can('reactions')) return permRefused('Reactions');
        openReactionPicker(actionBtn, id);
      }
        if (act === 'pin' && msg) {
          var already = state.pinned && state.pinned.messageId === id;
          /* one pin at a time: somebody else's has to be cleared first */
          if (!already && state.pinned && !same(state.pinned.author, state.me.name)) {
            return toast('There is already a pinned message. Clear it first, then pin yours.');
          }
          state.backend.setPinned(already ? null : msg).then(function () {
            return loadPinned();
          }).then(function () {
            toast(already ? 'Unpinned.' : 'Pinned to the top.');
          }).catch(function (err) { toast(esc(friendlyError(err))); });
        }
        if (act === 'edit' && msg) openEditModal(msg, 'room');
        if (act === 'delete') {
          if (confirm('Delete this message for everyone?')) {
            state.backend.deleteMessage(id).catch(function (err) { toast(esc(friendlyError(err))); });
          }
        }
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
      var chatImg = ev.target.closest('.chat-img');
      if (chatImg) {
        openLightbox(chatImg.getAttribute('data-full') || chatImg.getAttribute('src'), chatImg.getAttribute('alt'));
        return;
      }
      var playBtn = ev.target.closest('.voice-play');
      if (playBtn) { playVoice(playBtn); return; }

      var article = ev.target.closest('.msg');
      if (article) {
        var open = article.classList.contains('show-actions');
        $$('.msg.show-actions').forEach(function (m) { m.classList.remove('show-actions'); });
        if (!open) article.classList.add('show-actions');
        var tapped = state.messages.filter(function (m) { return m.id === article.getAttribute('data-id'); })[0];
        if (tapped) openSeenPopover(article, tapped);
        return;
      }

    });

    $('#messages').addEventListener('scroll', function () {
      var el = $('#messages');
      if (el.scrollTop < 90) loadOlder();
      state.atBottom = isNearBottom();
      if (state.atBottom) hideJump();
    });

    $('#jumpLatest').addEventListener('click', function () { scrollToBottom(); });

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

    $('#replyCancel').addEventListener('click', clearReply);

    $('#composer').addEventListener('submit', function (e) { e.preventDefault(); sendMessage(); });

    var input = $('#input');
    input.addEventListener('input', function () {
      autoGrow();
      updateCounter();
      state.backend.setTyping(input.value.length > 0);
      maybeMention();
    });
    input.addEventListener('keydown', function (e) {
      if (e.key === 'Enter' && !e.shiftKey) {
        e.preventDefault();
        sendMessage();
      }
      if (e.key === 'Escape') { $('#mentionMenu').hidden = true; clearReply(); }
    });

    $('#attachBtn').addEventListener('click', function (e) {
      e.stopPropagation();
      var menu = $('#attachMenu');
      menu.hidden = !menu.hidden;
    });
    document.addEventListener('click', function (ev) {
      if (!ev.target.closest('.attach-wrap')) $('#attachMenu').hidden = true;
      if (!ev.target.closest('.input-wrap')) $('#mentionMenu').hidden = true;
    });
    $$('#attachMenu button').forEach(function (btn) {
      btn.addEventListener('click', function () {
        var kind = btn.getAttribute('data-kind');
        $('#attachMenu').hidden = true;
        if (kind === 'whisper') {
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
      if (state.pickerMode === 'sticker') openStickerDialog(file);
      else if (state.pickerMode === 'photo') uploadProfilePhoto(file);
      else if (state.pickerMode === 'dm') sendDmFile(file);
      else handleFile(file);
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

    /* a new build took over the service worker: reload once, silently */
    if ('serviceWorker' in navigator) {
      var reloading = false;
      navigator.serviceWorker.addEventListener('controllerchange', function () {
        if (reloading) return;
        reloading = true;
        location.reload();
      });
    }

    /* leaving the page must not leave "typing…" behind */
    window.addEventListener('pagehide', function () {
      if (state.backend && state.backend.setTyping) state.backend.setTyping(false);
    });
    document.addEventListener('visibilitychange', function () {
      if (document.visibilityState === 'hidden' && state.backend && state.backend.setTyping) {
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
        var row = ev.target.closest('[data-dm-uid]');
        if (!row) return;
        var uid = row.getAttribute('data-dm-uid');
        var name = row.getAttribute('data-dm-name');
        var conv = row.getAttribute('data-conv');
        /* reading an existing thread is always allowed; only starting a new
           one needs the private permission */
        if (!conv && !canDm()) return dmRefused();
        if (uid) openDM(uid, name, conv ? { convId: conv } : undefined);
      });
    }
    wireDmDoor($('#memberList'));
    wireDmDoor($('#onlineList'));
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
          if (confirm('Delete this message for everyone?')) {
            state.backend.deleteDirect(state.dm.convId, msg.id).catch(function (err) { toast(esc(friendlyError(err))); });
          }
        }
        return;
      }
      var chatImg = ev.target.closest('.chat-img');
      if (chatImg) {
        openLightbox(chatImg.getAttribute('data-full') || chatImg.getAttribute('src'), chatImg.getAttribute('alt'));
        return;
      }
      var playBtn = ev.target.closest('.voice-play');
      if (playBtn) playVoice(playBtn);
    });
    $('#dmBack').addEventListener('click', closeDM);
    $('#callAdd').addEventListener('click', openAddToCall);
    $('#roomCallBtn').addEventListener('click', function () {
      if (!window.NokvethCalls) return;
      if (ownerCallBlocked()) return;
      if (!canCall()) return callsRefused();
      window.NokvethCalls.startRoom('audio');
    });
    $('#roomCallJoin').addEventListener('click', function () {
      if (!state.roomCall || !window.NokvethCalls) return;
      /* for the owner this opens the quiet receive-only leg, never a seat */
      window.NokvethCalls.joinRoom(state.roomCall.id);
    });
    $('#dmCall').addEventListener('click', function () {
      if (!state.dm.uid || !window.NokvethCalls) return;
      if (ownerCallBlocked()) return;
      if (!canCall()) return callsRefused();
      if (!personCanCall(state.dm.uid)) return toast('Calls are not available for that account.');
      window.NokvethCalls.start(state.dm.uid, state.dm.name, 'audio');
    });
    $('#dmVideo').addEventListener('click', function () {
      if (!state.dm.uid || !window.NokvethCalls) return;
      if (ownerCallBlocked()) return;
      if (!canCall()) return callsRefused();
      if (!personCanCall(state.dm.uid)) return toast('Calls are not available for that account.');
      window.NokvethCalls.start(state.dm.uid, state.dm.name, 'video');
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
        toast(on ? 'Unblocked.' : 'Blocked.');
      }).catch(function (err) { toast(esc(friendlyError(err) || 'Could not update the block.')); });
    });
    $('#dmComposer').addEventListener('submit', function (ev) {
      ev.preventDefault();
      var input = $('#dmInput');
      var text = input.value.trim();
      if (!text || !state.dm.convId) return;
      if (!canDm()) return dmRefused();
      input.value = '';
      var burnDm = !!state.burnDm;
      if (burnDm) setBurnDm(false);
      state.backend.sendDirect(state.dm.convId, state.dm.uid, { text: text, burn: burnDm }).catch(function (err) {
        var msg = err && err.code === 'permission-denied'
          ? 'This person has blocked you, so the message was not delivered.'
          : (friendlyError(err) || 'Could not send that message.');
        toast(esc(msg));
        input.value = text;
      });
    });
    $('#dmAttach').addEventListener('click', function () {
      var picker = $('#filePicker');
      picker.value = '';
      state.pickerMode = 'dm';
      picker.accept = 'image/*,video/*';
      picker.click();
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
    if (!file.type || file.type.indexOf('image/') !== 0) return toast('Pick an image.');
    toast('Uploading your picture…');
    state.backend.uploadMedia(file, null).then(function (media) {
      return state.backend.updateProfile({ photoURL: media.url });
    }).then(function () {
      return refreshAccounts();
    }).then(function () {
      $('#modalRoot').innerHTML = '';
      openProfile();
      toast('Picture updated.');
    }).catch(function (err) {
      toast(esc(friendlyError(err) || 'Could not upload that picture.'));
    });
  }

  function chooseStickerFile() {
    var picker = $('#filePicker');
    picker.value = '';
    state.pickerMode = 'sticker';
    picker.accept = 'image/*';
    picker.click();
  }

  /* ---------------- @mention menu ---------------- */

  function maybeMention() {
    var input = $('#input');
    var menu = $('#mentionMenu');
    var caret = input.selectionStart;
    var before = input.value.slice(0, caret);
    var match = /@([\p{L}\p{N}._-]*)$/u.exec(before);
    if (!match) { menu.hidden = true; return; }
    var query = match[1].toLowerCase();
    var names = Array.from(new Set(state.accounts
      .filter(function (a) { return !isOwnerName(a.name); })
      .map(function (a) { return a.name; })));
    var hits = names.filter(function (n) { return n.toLowerCase().indexOf(query) === 0; }).slice(0, 6);
    if (!hits.length) { menu.hidden = true; return; }
    menu.innerHTML = hits.map(function (n) {
      return '<button type="button" data-name="' + esc(n) + '">' + avatarTag(n) + esc(n) + '</button>';
    }).join('');
    menu.hidden = false;
    $$('button', menu).forEach(function (btn) {
      btn.addEventListener('click', function () {
        var name = btn.getAttribute('data-name');
        input.value = before.replace(/@[\p{L}\p{N}._-]*$/u, '@' + name + ' ') + input.value.slice(caret);
        menu.hidden = true;
        input.focus();
      });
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
    }).join('') || '<li class="empty-row">No rooms yet</li>';
    $('#newRoomBtn').hidden = !isPro();
  }

  function paintRoomHeader() {
    var room = state.room.data;
    if (!room) return;
    $('#roomTitle').textContent = room.name;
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
    var room = state.room.data || {};
    var mine = state.me && same(m.author, state.me.name);
    var isSup = same(m.author, room.ownerName);
    var reactions = m.reactions || {};
    var reactionHtml = Object.keys(reactions).map(function (emoji) {
      var people = reactions[emoji] || [];
      if (!people.length) return '';
      var isMine = state.me && people.some(function (n) { return same(n, state.me.name); });
      return '<button type="button" class="reaction' + (isMine ? ' mine' : '') + '" data-room-react="' + esc(emoji) +
        '" data-id="' + esc(m.id) + '" title="' + esc(people.join(', ')) + '"><span>' + esc(emoji) + '</span><span>' + people.length + '</span></button>';
    }).join('');
    var replyHtml = '';
    if (m.replyTo) {
      var missing = !m.replyTo.text && !m.replyTo.author;
      replyHtml = '<div class="reply-quote' + (missing ? ' missing' : '') + '">' +
        (missing ? '<span>original message was deleted</span>'
          : '<strong>' + esc(m.replyTo.author || 'unknown') + '</strong><span>' + esc(snippet(m.replyTo.text, 110)) + '</span>') +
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
      ((mine && !room.closed) ? '<button type="button" data-room-act="edit" data-id="' + esc(m.id) + '" title="Edit">' + ICON.pencil + '</button>' : '') +
      ((mine || roomSupervisor(room)) ? '<button type="button" data-room-act="delete" data-id="' + esc(m.id) + '" title="Delete">' + ICON.trash + '</button>' : '') +
      '</div>';
    return '<article class="msg' + (mine ? ' mine' : '') + '" data-room-id="' + esc(m.id) + '" style="' + colourVars(m.author) + '">' +
      avatarTag(m.author) +
      '<div class="msg-body">' +
      '<div class="msg-head"><span class="name' + (isSup ? ' owner' : '') + '">' + esc(authorLabel(m.author)) +
      (isSup ? '<span class="sup-badge">Supervisor</span>' : '') + '</span>' +
      '<time>' + esc(formatTime(m.createdAt)) + (m.editedAt ? '<span class="edited">edited</span>' : '') + '</time></div>' +
      '<div class="bubble">' + replyHtml +
      (m.text ? '<div class="msg-text" dir="auto">' + highlightMentions(m.text) + '</div>' : '') +
      mediaHtml(m, m.media && m.media.url) +
      '</div>' +
      (reactionHtml ? '<div class="reactions">' + reactionHtml + '</div>' : '') +
      '</div>' + actions + '</article>';
  }

  function renderRoom() {
    var box = $('#roomMsgList');
    if (!box) return;
    var room = state.room.data;
    var feed = mergedFeed(state.room.messages, dueAsMessages(state.room.due));
    box.innerHTML = feed.map(roomMsgHtml).join('') ||
      '<div class="dm-empty">' + (room && room.closed ? 'This room is closed.' : 'No messages here yet.') + '</div>';
    var scroller = $('#roomMsgs');
    if (scroller) scroller.scrollTop = scroller.scrollHeight;
    paintSchedChips();
  }

  function openRoom(id) {
    var room = roomById(id);
    if (!room) return;
    if (state.dm.open) closeDM();
    state.room.unsubs.forEach(function (u) { try { u(); } catch (e) {} });
    state.room = { open: true, id: id, data: room, messages: [], due: [], mine: [], unsubs: [], replyTo: null, pending: null };
    $('#roomView').hidden = false;
    $('.chat').classList.add('dm-open');
    $('#sidebar').classList.remove('open');
    $('#drawerScrim').hidden = true;
    paintRoomHeader();
    renderRoom();
    var target = { kind: 'room2', roomId: id };
    state.room.unsubs.push(state.backend.watchRoom(id, function (r) {
      if (!r) { closeRoomView(); toast('That room was deleted.'); return; }
      state.room.data = r;
      paintRoomHeader();
      renderRoom();
      renderRoomsSide();
    }));
    state.room.unsubs.push(state.backend.onRoomMessages(id, function (list) {
      state.room.messages = list || [];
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
    state.room.unsubs.forEach(function (u) { try { u(); } catch (e) {} });
    state.room = { open: false, id: '', data: null, messages: [], due: [], mine: [], unsubs: [], replyTo: null, pending: null };
    $('#roomView').hidden = true;
    $('.chat').classList.remove('dm-open');
    var chips = $('#schedChips');
    if (chips) chips.remove();
    renderRoomsSide();
  }

  function roomReply(msg) {
    state.room.replyTo = { id: msg.id, author: msg.author, text: msg.text || (msg.media ? '[' + msg.media.kind + ']' : '') };
    $('#roomReplyWho').textContent = msg.author;
    $('#roomReplySnippet').textContent = snippet(state.room.replyTo.text, 90) || 'attachment';
    $('#roomReplyBar').hidden = false;
    $('#roomInput').focus();
  }

  function roomSend() {
    var room = state.room.data;
    if (!room) return;
    if (!roomPerm(room, 'chat') || room.closed) {
      return toast(room.closed ? 'This room is closed.' : 'You cannot send messages in this room.');
    }
    var input = $('#roomInput');
    var text = input.value.trim().slice(0, MAX_LEN);
    var media = state.room.pending;
    if (!text && !media) return;
    var reply = state.room.replyTo ? { id: state.room.replyTo.id, author: state.room.replyTo.author, text: snippet(state.room.replyTo.text, 120) } : null;
    $('#roomSend').disabled = true;
    state.backend.sendRoomMessage(state.room.id, { text: text, media: media, replyTo: reply }).then(function () {
      input.value = '';
      state.room.pending = null;
      state.room.replyTo = null;
      $('#roomReplyBar').hidden = true;
      var scroller = $('#roomMsgs');
      if (scroller) scroller.scrollTop = scroller.scrollHeight;
    }).catch(function (err) {
      toast(esc(friendlyError(err) || 'Could not send.'));
    }).then(function () { $('#roomSend').disabled = false; });
  }

  /* ---------- the members panel: who is in, and what each may send ---------- */
  function openRoomMembers() {
    var room = state.room.data;
    if (!room) return;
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
        (isOwnerOfRoom ? '<span class="sup-badge">Supervisor</span>' : '') +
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
      '<div class="modal-head"><h3>' + esc(room.name) + ' · ' + window.NokvethI18n.t('room.members') + '</h3><button class="icon-btn" id="rmClose" aria-label="Close">✕</button></div>' +
      '<div class="modal-body">' +
      '<p class="hint">' + window.NokvethI18n.t('room.permsNotePre') + ' <strong>' + window.NokvethI18n.t('room.permsAnd') + '</strong> ' + window.NokvethI18n.t('room.permsNotePost') + '</p>' +
      '<div class="room-members">' + rows + '</div>' +
      (sup ? '<div class="field"><label for="rmAdd">Add somebody</label><select id="rmAdd"><option value="">Pick a person…</option>' +
        addable.map(function (acc) { return '<option value="' + esc(acc.uid) + '">' + esc(acc.name) + '</option>'; }).join('') +
        '</select></div>' : '') +
      '</div>' +
      '<div class="modal-foot"><button type="button" class="btn ghost" id="rmDone">Done</button></div></div></div>';

    function close() { root.innerHTML = ''; }
    $('#rmClose').addEventListener('click', close);
    $('#rmDone').addEventListener('click', close);
    $('#rmScrim').addEventListener('click', function (ev) { if (ev.target.id === 'rmScrim') close(); });
    root.querySelectorAll('[data-member][data-kind]').forEach(function (box) {
      box.addEventListener('change', function () {
        state.backend.setRoomMemberPerm(state.room.id, box.getAttribute('data-member'), box.getAttribute('data-kind'), box.checked)
          .catch(function (err) { box.checked = !box.checked; toast(esc(friendlyError(err) || 'Could not change that.')); });
      });
    });
    root.querySelectorAll('[data-kick]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        var uid = btn.getAttribute('data-kick');
        btn.disabled = true;
        state.backend.removeRoomMember(state.room.id, uid).then(function () {
          close();
          toast('Removed.');
        }).catch(function (err) { btn.disabled = false; toast(esc(friendlyError(err) || 'Could not remove them.')); });
      });
    });
    var add = $('#rmAdd');
    if (add) {
      add.addEventListener('change', function () {
        var uid = add.value;
        if (!uid) return;
        add.disabled = true;
        state.backend.addRoomMember(state.room.id, uid).then(function () { close(); toast('Added.'); })
          .catch(function (err) { add.disabled = false; toast(esc(friendlyError(err) || 'Could not add them.')); });
      });
    }
  }

  /* ---------- the Supervisor's own room settings ---------- */
  function openRoomSettings() {
    var room = state.room.data;
    if (!room || !roomSupervisor(room)) return;
    var root = $('#modalRoot');
    root.innerHTML = '<div class="modal-scrim" id="rsScrim"><div class="modal">' +
      '<div class="modal-head"><h3>Room settings</h3><button class="icon-btn" id="rsClose" aria-label="Close">✕</button></div>' +
      '<div class="modal-body">' +
      '<div class="field"><label for="rsName">Room name</label><input id="rsName" maxlength="32" value="' + esc(room.name) + '"></div>' +
      '<p class="hint">Everyone in the room sees the name change. The Supervisor badge stays with you.</p>' +
      '<label class="opt-row"><input type="checkbox" id="rsClosed"' + (room.closed ? ' checked' : '') + '>' +
      '<div><strong>Close the room</strong><span>Everybody keeps reading what is there, nobody can send anything new.</span></div></label>' +
      '<button type="button" class="btn danger" id="rsDelete">Delete this room</button>' +
      '</div>' +
      '<div class="modal-foot"><button type="button" class="btn ghost" id="rsCancel">Cancel</button>' +
      '<button type="button" class="btn primary" id="rsSave">Save</button></div></div></div>';
    function close() { root.innerHTML = ''; }
    $('#rsClose').addEventListener('click', close);
    $('#rsCancel').addEventListener('click', close);
    $('#rsScrim').addEventListener('click', function (ev) { if (ev.target.id === 'rsScrim') close(); });
    $('#rsSave').addEventListener('click', function () {
      var patch = { name: $('#rsName').value, closed: $('#rsClosed').checked };
      state.backend.updateRoom(state.room.id, patch).then(function () { close(); toast('Saved.'); })
        .catch(function (err) { toast(esc(friendlyError(err) || 'Could not save.')); });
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
        toast('Room deleted.');
      }).catch(function (err) { btn.disabled = false; toast(esc(friendlyError(err) || 'Could not delete it.')); });
    });
  }

  function openCreateRoom() {
    if (!isPro()) return toast('Rooms are for Pro accounts. Ask the owner to turn it on.');
    var root = $('#modalRoot');
    root.innerHTML = '<div class="modal-scrim" id="crScrim"><div class="modal">' +
      '<div class="modal-head"><h3>New room</h3><button class="icon-btn" id="crClose" aria-label="Close">✕</button></div>' +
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
        toast('Room created. Add your people from Members.');
        setTimeout(function () { if (roomById(id)) openRoom(id); }, 900);
      }).catch(function (err) { btn.disabled = false; toast(esc(friendlyError(err) || 'Could not create the room.')); });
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
        '<span class="sched-text">' + esc(snippet(s.text || (s.media ? '[' + s.media.kind + ']' : ''), 60)) + '</span>' +
        '<button type="button" class="icon-btn" data-cancel-sched="' + esc(s.id) + '" title="Cancel">✕</button></div>';
    }).join('');
    chips.querySelectorAll('[data-cancel-sched]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        var id = btn.getAttribute('data-cancel-sched');
        state.backend.cancelScheduled(activeTarget(), id).then(function () { toast('Cancelled.'); })
          .catch(function (err) { toast(esc(friendlyError(err) || 'Could not cancel.')); });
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
    if (!text && !media) return toast('Write the message first, then pick a time.');
    if (target.kind === 'room2') {
      var room = state.room.data;
      if (!roomPerm(room, 'chat') || room.closed) return toast('You cannot send here.');
    } else if (target.kind === 'dm' && !canDm()) return dmRefused();
    else if (target.kind === 'room' && !can('chat')) return permRefused('Chat');

    var soon = new Date(Date.now() + 10 * 60000);
    var pad = function (n) { return String(n).padStart(2, '0'); };
    var value = soon.getFullYear() + '-' + pad(soon.getMonth() + 1) + '-' + pad(soon.getDate()) +
      'T' + pad(soon.getHours()) + ':' + pad(soon.getMinutes());
    var root = $('#modalRoot');
    root.innerHTML = '<div class="modal-scrim" id="scScrim"><div class="modal">' +
      '<div class="modal-head"><h3>Send later</h3><button class="icon-btn" id="scClose" aria-label="Close">✕</button></div>' +
      '<div class="modal-body">' +
      '<div class="sched-preview">' + esc(snippet(text, 160) || 'attachment') + '</div>' +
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
      if (!at || at < Date.now() + 30000) return toast('Pick a time at least half a minute from now.');
      if (at > Date.now() + 7 * 24 * 60 * 60 * 1000) return toast('The furthest you can schedule is one week ahead.');
      var btn = $('#scSet');
      btn.disabled = true;
      state.backend.scheduleMessage(target, { text: text, media: media, at: at, replyTo: null }).then(function () {
        close();
        if (opts.input) opts.input.value = '';
        if (opts.clearMedia) opts.clearMedia();
        toast('Scheduled for ' + whenLabel(at) + '.');
        paintSchedChips();
      }).catch(function (err) { btn.disabled = false; toast(esc(friendlyError(err) || 'Could not schedule it.')); });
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
        .catch(function (err) { toast(esc(friendlyError(err) || 'Could not react.')); });
    });
    setTimeout(function () { document.addEventListener('click', closeReactionPicker, { once: true }); }, 0);
  }

  function openRoomStickers() {
    var root = $('#modalRoot');
    var list = state.stickers || builtinStickers();
    root.innerHTML = '<div class="modal-scrim" id="rs2Scrim"><div class="modal">' +
      '<div class="modal-head"><h3>Stickers</h3><button class="icon-btn" id="rs2Close" aria-label="Close">✕</button></div>' +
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
        if (!roomPerm(state.room.data, 'stickers')) return toast('Stickers are not allowed for you in this room.');
        state.backend.sendRoomMessage(state.room.id, {
          text: '',
          media: { url: sticker.url, name: sticker.name || 'sticker', type: 'image/png', size: 0, kind: 'sticker' },
          replyTo: null
        }).catch(function (err) { toast(esc(friendlyError(err) || 'Could not send the sticker.')); });
      });
    });
  }

  function roomEditDialog(msg) {
    var root = $('#modalRoot');
    root.innerHTML = '<div class="modal-scrim" id="reScrim"><div class="modal">' +
      '<div class="modal-head"><h3>Edit message</h3><button class="icon-btn" id="reClose" aria-label="Close">✕</button></div>' +
      '<div class="modal-body"><div class="field"><label for="reText">Message</label>' +
      '<textarea id="reText" rows="4" maxlength="4000">' + esc(msg.text || '') + '</textarea></div></div>' +
      '<div class="modal-foot"><button type="button" class="btn ghost" id="reCancel">Cancel</button>' +
      '<button type="button" class="btn primary" id="reSave">Save</button></div></div></div>';
    function close() { root.innerHTML = ''; }
    $('#reClose').addEventListener('click', close);
    $('#reCancel').addEventListener('click', close);
    $('#reScrim').addEventListener('click', function (ev) { if (ev.target.id === 'reScrim') close(); });
    $('#reSave').addEventListener('click', function () {
      var text = $('#reText').value.trim();
      if (!text) return toast('Write something first.');
      state.backend.editRoomMessage(state.room.id, msg.id, text).then(close)
        .catch(function (err) { toast(esc(friendlyError(err) || 'Could not edit.')); });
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
    $('#roomSettingsBtn').addEventListener('click', openRoomSettings);
    $('#roomReplyCancel').addEventListener('click', function () {
      state.room.replyTo = null;
      $('#roomReplyBar').hidden = true;
    });
    $('#roomComposer').addEventListener('submit', function (ev) { ev.preventDefault(); roomSend(); });
    $('#roomInput').addEventListener('keydown', function (ev) {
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
      if (!roomPerm(state.room.data, 'voiceNotes')) return toast('Voice notes are not allowed for you in this room.');
      recTarget = 'room';
      startRecording();
      var bar = $('#roomRecBar');
      if (bar) {
        bar.hidden = false;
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
      var reactBtn = ev.target.closest('[data-room-react]');
      if (reactBtn) {
        state.backend.setRoomReaction(state.room.id, reactBtn.getAttribute('data-id'), reactBtn.getAttribute('data-room-react'))
          .catch(function (err) { toast(esc(friendlyError(err) || 'Could not react.')); });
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
        state.backend.deleteRoomMessage(state.room.id, id)
          .catch(function (err) { toast(esc(friendlyError(err) || 'Could not delete.')); });
      }
    });

    /* the schedule buttons of the other two composers */
    $('#scheduleBtn').addEventListener('click', function (ev) {
      hintOnce('schedule', window.NokvethI18n.t('hint.schedule'), ev.currentTarget);
      openScheduleDialog({ input: $('#input'), media: state.pendingMedia, clearMedia: clearPendingMedia });
    });
    $('#dmScheduleBtn').addEventListener('click', function (ev) {
      hintOnce('schedule', window.NokvethI18n.t('hint.schedule'), ev.currentTarget);
      openScheduleDialog({ input: $('#dmInput') });
    });
  }

  /* the dashboard opens a room the owner is not a member of: the rules let
     him read it, and the view stays read-only because he has no room perms */
  window.NokvethOpenRoom = function (id) {
    if (!state.backend || !state.backend.getRoom) return;
    state.backend.getRoom(id).catch(function (err) {
      toast(esc(err && friendlyError(err) ? friendlyError(err) : 'Could not open the room.'));
      return null;
    }).then(function (room) {
      if (!room) return;
      if (!room) return toast('That room is gone.');
      state.rooms = (state.rooms || []).filter(function (r) { return r.id !== id; }).concat([room]);
      openRoom(id);
    });
  };

  /* ---------------- go ---------------- */

  if ('serviceWorker' in navigator && location.protocol !== 'file:') {
    window.addEventListener('load', function () {
      navigator.serviceWorker.register('sw.js').catch(function () {});
    });
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', boot);
  } else {
    boot();
  }
})();
