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
    moon: svgIcon('<path d="M20 14.5A8.5 8.5 0 1 1 9.5 4a6.8 6.8 0 0 0 10.5 10.5z"/>'),
    sun: svgIcon('<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/>'),
    smile: svgIcon('<circle cx="12" cy="12" r="9"/><path d="M8.5 14.5a4.5 4.5 0 0 0 7 0"/><path d="M9 9.5h.01M15 9.5h.01"/>'),
    reply: svgIcon('<path d="M9 10l-5 4 5 4"/><path d="M4 14h9a7 7 0 0 0 7-7"/>'),
    trash: svgIcon('<path d="M4 7h16"/><path d="M9 7V5a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2"/><path d="M6 7l1 13a1 1 0 0 0 1 1h8a1 1 0 0 0 1-1l1-13"/><path d="M10 11v6M14 11v6"/>'),
    play: svgIcon('<path d="M8 5.5v13l11-6.5z" fill="currentColor" stroke="none"/>'),
    pause: svgIcon('<path d="M8 5h3v14H8zM13 5h3v14h-3z" fill="currentColor" stroke="none"/>'),
    image: svgIcon('<rect x="3" y="4" width="18" height="16" rx="2.5"/><circle cx="8.5" cy="9.5" r="1.6"/><path d="M21 15.5l-4.5-4.5L7 20"/>'),
    video: svgIcon('<rect x="3" y="5" width="13" height="14" rx="2.5"/><path d="M16 10l5-3v10l-5-3z"/>'),
    file: svgIcon('<path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z"/><path d="M14 3v5h5"/>'),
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
    admin: { blockedWords: [], blockedIps: [] },
    pendingMedia: null,
    stickers: [],
    pickerMode: 'message',
    knownIds: {},
    olderBusy: false,
    mediaCache: {},
    searchTimer: null
  };

  /* ------------------------------------------------------------------ utils */

  function esc(str) {
    return String(str == null ? '' : str)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  }
  function escRe(str) { return String(str).replace(/[.*+?^${}()|[\]\\]/g, '\\$&'); }
  function initials(name) { return String(name || '?').trim().charAt(0).toUpperCase() || '?'; }
  function same(a, b) { return String(a || '').toLowerCase() === String(b || '').toLowerCase(); }

  function formatTime(ts) {
    var d = new Date(ts), now = new Date();
    var t = d.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
    if (d.toDateString() === now.toDateString()) return t;
    var yesterday = new Date(now.getTime() - 86400000);
    if (d.toDateString() === yesterday.toDateString()) return 'Yesterday ' + t;
    return d.toLocaleDateString([], { month: 'short', day: 'numeric' }) + ' ' + t;
  }
  function dayLabel(ts) {
    var d = new Date(ts), now = new Date();
    if (d.toDateString() === now.toDateString()) return 'Today';
    var y = new Date(now.getTime() - 86400000);
    if (d.toDateString() === y.toDateString()) return 'Yesterday';
    return d.toLocaleDateString([], { weekday: 'short', month: 'short', day: 'numeric' });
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

  /* ------------------------------------------------------------------ toasts */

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

  /* ------------------------------------------------------------------ boot */

  function pickBackend() {
    var fb = cfg.firebase || {};
    var configured = fb.apiKey && fb.projectId && String(fb.apiKey).indexOf('<') !== 0;
    if (!configured || !window.FirebaseBackend) return null;
    return new window.FirebaseBackend(cfg);
  }

  function showSetupNeeded() {
    $('#authScreen').hidden = false;
    $('#app').hidden = true;
    $('#ownerSetup').hidden = true;
    $('#authForms').hidden = true;
    $('#setupNeeded').hidden = false;
  }

  function boot() {
    initTheme();

    var params = new URLSearchParams(location.search);
    if (params.get('theme') === 'light' || params.get('theme') === 'dark') {
      applyTheme(params.get('theme'));
    }

    state.backend = pickBackend();
    if (!state.backend) {
      showSetupNeeded();
      wireStaticHandlers();
      return;
    }
    state.backend.init().then(function () {
      return state.backend.restore();
    }).then(function (session) {
      if (session) return enterApp();
      return showAuth();
    }).catch(function (err) {
      showAuthError(err && err.message ? err.message : 'Could not start Nokveth Chat.');
      showAuth();
    });

    wireStaticHandlers();
  }

  function showAuthError(message) {
    var el = $('#authMsg');
    if (el) el.textContent = message;
  }

  /* ------------------------------------------------------------------ auth */

  function showAuth() {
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
      .catch(function (err) { showAuthError(err.message); })
      .then(function () { $('#ownerCreate').disabled = false; });
  }

  function signIn() {
    var name = $('#inName').value.trim();
    var pass = $('#inPass').value;
    if (!name || !pass) return showAuthError('Enter your name and password.');
    showAuthError('');
    state.backend.signIn(name, pass)
      .then(enterApp)
      .catch(function (err) { showAuthError(err.message); });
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
      .catch(function (err) { showAuthError(err.message); });
  }

  /* ------------------------------------------------------------------ app */

  function enterApp() {
    state.me = state.backend.session;
    /* the admin panel belongs to the account named Nokveth, whatever the
       backend says — the rules enforce the same thing server-side */
    state.me.admin = same(state.me.name, OWNER);
    $('#authScreen').hidden = true;
    $('#app').hidden = false;

    $('#meName').textContent = state.me.name;
    $('#meAvatar').textContent = initials(state.me.name);
    $('#meRole').textContent = state.me.admin ? 'Owner · admin' : 'Member';
    $('#adminBtn').hidden = !state.me.admin;

    refreshAccounts();
    state.backend.startPresence();
    state.backend.onPresence(renderPresence);
    state.backend.onTyping(renderTyping);
    renderPresence([]);

    state.backend.getAdmin().then(function (admin) { state.admin = admin || state.admin; });
    if (state.backend.onStickers) state.backend.onStickers(loadStickers);
    loadStickers();

    return loadInitial();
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

    var onlineSorted = state.online.slice().sort();
    onlineEl.innerHTML = onlineSorted.map(function (name) {
      return '<li><span class="dot"></span>' +
        (same(name, state.me && state.me.name) ? '<strong>' + esc(name) + ' (you)</strong>' : esc(name)) +
        (same(name, OWNER) ? '<span class="tag-owner">OWNER</span>' : '') + '</li>';
    }).join('') || '<li class="empty-row">Nobody else yet</li>';

    var others = state.accounts
      .filter(function (a) { return !state.online.some(function (n) { return same(n, a.name); }); })
      .sort(function (a, b) { return a.name.localeCompare(b.name); });

    memberEl.innerHTML = others.map(function (a) {
      return '<li><span class="avatar">' + esc(initials(a.name)) + '</span>' + esc(a.name) +
        (a.admin ? '<span class="tag-owner">OWNER</span>' : '') + '</li>';
    }).join('') || '<li class="empty-row">No other accounts yet</li>';

    $('#onlineCount').textContent = state.online.length;
    $('#memberCount').textContent = state.accounts.length;
    $('#headSub').textContent = state.online.length + ' online · everyone sees everything';
  }

  function renderTyping(names) {
    state.typing = names || [];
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
      state.backend.subscribeMessages(onLiveUpdate);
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
      var nearBottom = isNearBottom();
      var fresh = (page || []).filter(function (m) { return !state.knownIds[m.id]; });
      mergeMessages(page);
      fresh.forEach(function (m) { state.knownIds[m.id] = true; });
      return renderMessages({ keepScroll: !nearBottom }).then(function () {
        if (nearBottom) scrollToBottom();
        fresh.forEach(function (m) { notifyFor(m); });
      });
    });
  }

  function notifyFor(msg) {
    if (!state.me || same(msg.author, state.me.name) || msg.deleted) return;
    var text = msg.text || '';
    var mentioned = new RegExp('@' + escRe(state.me.name) + '\\b', 'i').test(text);
    var replied = msg.replyTo && same(msg.replyTo.author, state.me.name);
    if (mentioned) {
      toast('<strong>' + esc(msg.author) + '</strong> mentioned you', 'View', function () { scrollToMessage(msg.id); });
    } else if (replied) {
      toast('<strong>' + esc(msg.author) + '</strong> replied to you', 'View', function () { scrollToMessage(msg.id); });
    }
  }

  function isNearBottom() {
    var el = $('#messages');
    return el.scrollHeight - el.scrollTop - el.clientHeight < 120;
  }
  function scrollToBottom() {
    var el = $('#messages');
    el.scrollTop = el.scrollHeight;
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
        ? '<img src="' + esc(url) + '" alt="' + esc(media.name || 'image') + '" loading="lazy">'
        : '<div class="file-card"><span class="fi">' + ICON.image + '</span><div><div class="fname">' + esc(media.name || 'image') + '</div><div class="fsize">Image unavailable</div></div></div>') + '</div>';
    }
    if (media.kind === 'video') {
      return '<div class="msg-media">' + (url
        ? '<video src="' + esc(url) + '" controls preload="metadata"></video>'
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
      return '<div class="msg-media"><div class="voice-card" data-audio="' + esc(url || '') + '">' +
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

  function renderMessages(opts) {
    opts = opts || {};
    var listEl = $('#messageList');
    var scroller = $('#messages');
    var beforeHeight = scroller.scrollHeight;
    var beforeTop = scroller.scrollTop;

    var jobs = state.messages.filter(function (m) { return !m.deleted; }).map(function (msg, index, arr) {
      var prev = arr[index - 1];
      var grouped = prev && same(prev.author, msg.author) && (msg.createdAt - prev.createdAt) < 5 * 60 * 1000
        && !msg.replyTo;
      return resolveMediaUrl(msg).then(function (url) {
        return { msg: msg, grouped: grouped, url: url };
      });
    });

    return Promise.all(jobs).then(function (items) {
      var lastDay = null;
      var html = items.map(function (item) {
        var msg = item.msg;
        var isOwner = same(msg.author, OWNER);
        var day = dayLabel(msg.createdAt);
        var divider = '';
        if (day !== lastDay) {
          divider = '<div class="day-divider"><span>' + esc(day) + '</span></div>';
          lastDay = day;
        }
        var reactions = msg.reactions || {};
        var reactionHtml = Object.keys(reactions).map(function (emoji) {
          var people = reactions[emoji] || [];
          if (!people.length) return '';
          var mine = state.me && people.some(function (n) { return same(n, state.me.name); });
          return '<button type="button" class="reaction' + (mine ? ' mine' : '') + '" data-react="' + esc(emoji) + '" data-id="' + esc(msg.id) + '" title="' + esc(people.join(', ')) + '">' +
            '<span>' + emoji + '</span><span>' + people.length + '</span></button>';
        }).join('');

        var replyHtml = '';
        if (msg.replyTo) {
          var missing = !msg.replyTo.text && !msg.replyTo.author;
          replyHtml = '<div class="reply-quote' + (missing ? ' missing' : '') + '">' +
            (missing ? '<span>original message was deleted</span>'
              : '<strong>' + esc(msg.replyTo.author || 'unknown') + '</strong><span>' + esc(snippet(msg.replyTo.text, 110)) + '</span>') +
            '</div>';
        }

        var actions = '<div class="msg-actions">' +
          '<button type="button" data-act="react" data-id="' + esc(msg.id) + '" title="React">' + ICON.smile + '</button>' +
          '<button type="button" data-act="reply" data-id="' + esc(msg.id) + '" title="Reply">' + ICON.reply + '</button>' +
          ((state.me && (state.me.admin || same(msg.author, state.me.name)))
            ? '<button type="button" data-act="delete" data-id="' + esc(msg.id) + '" title="Delete message">' + ICON.trash + '</button>' : '') +
          '</div>';

        return divider + '<article class="msg' + (item.grouped ? ' grouped' : '') + '" data-id="' + esc(msg.id) + '" data-author="' + esc(msg.author) + '">' +
          '<span class="avatar">' + esc(initials(msg.author)) + '</span>' +
          '<div class="msg-body">' +
          '<div class="msg-head"><span class="name' + (isOwner ? ' owner' : '') + '">' + esc(msg.author) + '</span>' +
          (isOwner ? '<span class="tag-owner">OWNER</span>' : '') +
          '<time>' + esc(formatTime(msg.createdAt)) + '</time></div>' +
          replyHtml +
          (msg.text ? '<div class="msg-text">' + highlightMentions(msg.text) + '</div>' : '') +
          mediaHtml(msg, item.url) +
          (reactionHtml ? '<div class="reactions">' + reactionHtml + '</div>' : '') +
          '</div>' + actions +
          '</article>';
      }).join('');

      listEl.innerHTML = html || '<div class="empty-room">No messages yet. Say something.</div>';
      $('#loadOlder').hidden = !state.hasMore;

      if (opts.keepScroll) {
        var delta = scroller.scrollHeight - beforeHeight;
        scroller.scrollTop = beforeTop + delta;
      }
    });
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
      state.backend.setReaction(msgId, emoji).catch(function (err) { toast(esc(err.message)); });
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
      toast(esc(err.message || 'Could not send the sticker.'));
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
          toast(esc(err.message || 'Could not save the sticker.'));
        });
      });
    }).catch(function (err) {
      toast(esc(err.message || 'Could not use that image.'));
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
    state.backend.sendMessage({ text: text, media: media, replyTo: reply }).then(function () {
      input.value = '';
      autoGrow();
      updateCounter();
      clearReply();
      clearPendingMedia();
      input.focus();
    }).catch(function (err) {
      toast(esc(err.message || 'Could not send.'));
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
    var kind = file.type.indexOf('image/') === 0 ? 'image'
      : file.type.indexOf('video/') === 0 ? 'video'
        : file.type.indexOf('audio/') === 0 ? 'audio' : 'file';
    var max = kind === 'video' ? 100 * 1024 * 1024 : 10 * 1024 * 1024;
    if (file.size > max) {
      return toast('Too big. Max ' + formatBytes(max) + ' for ' + kind + 's.');
    }
    showUploadStrip(file.name, 0.05, false);
    state.backend.uploadMedia(file, function (p) { showUploadStrip(file.name, p, false); })
      .then(function (media) {
        state.pendingMedia = media;
        showUploadStrip(media.name + ' · ' + formatBytes(media.size), 1, true);
        $('#input').focus();
      })
      .catch(function (err) {
        clearPendingMedia();
        toast(esc(err.message || 'Upload failed.'));
      });
  }

  /* ---------------- voice notes ---------------- */

  var recorder = null, recChunks = [], recTimer = null, recStart = 0, recStream = null;

  function startRecording() {
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia || !window.MediaRecorder) {
      return toast('Recording is not available in this browser.');
    }
    navigator.mediaDevices.getUserMedia({ audio: true }).then(function (stream) {
      recStream = stream;
      recChunks = [];
      recorder = new MediaRecorder(stream);
      recorder.ondataavailable = function (ev) { if (ev.data && ev.data.size) recChunks.push(ev.data); };
      recorder.onstop = finishRecording;
      recorder.start();
      recStart = Date.now();
      $('#recording').hidden = false;
      $('#voiceBtn').classList.add('live');
      recTimer = setInterval(function () {
        $('#recTime').textContent = formatDur((Date.now() - recStart) / 1000);
      }, 250);
    }).catch(function () {
      toast('Microphone permission was refused.');
    });
  }

  function stopRecording(send) {
    if (!recorder) return;
    recorder._send = send;
    recorder.stop();
  }

  function finishRecording() {
    var shouldSend = recorder && recorder._send;
    var seconds = (Date.now() - recStart) / 1000;
    if (recStream) recStream.getTracks().forEach(function (t) { t.stop(); });
    clearInterval(recTimer);
    $('#recording').hidden = true;
    $('#voiceBtn').classList.remove('live');
    $('#recTime').textContent = '0:00';

    var blob = new Blob(recChunks, { type: (recorder && recorder.mimeType) || 'audio/webm' });
    recorder = null;
    recChunks = [];
    if (!shouldSend || !blob.size) return;

    var file = new File([blob], 'voice-note.webm', { type: blob.type });
    showUploadStrip('voice note', 0.3, false);
    state.backend.uploadMedia(file, function (p) { showUploadStrip('voice note', p, false); }).then(function (media) {
      media.kind = 'audio';
      media.duration = Math.round(seconds);
      clearPendingMedia();
      return state.backend.sendMessage({ text: '', media: media, replyTo: null });
    }).catch(function (err) {
      clearPendingMedia();
      toast(esc(err.message || 'Could not send the voice note.'));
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
        return '<button type="button" class="search-hit" data-id="' + esc(m.id) + '">' +
          '<strong>' + esc(m.author) + '</strong>' +
          '<span>' + esc(snippet(m.text || '[' + (m.media ? m.media.kind : 'message') + ']', 90)) + '</span>' +
          '<span class="t">' + esc(formatTime(m.createdAt)) + '</span></button>';
      }).join('');
    });
  }

  /* ---------------- admin ---------------- */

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
      '<div class="danger-note">To delete a message: hover it and press the bin. The owner can delete any message, members can delete their own.</div>' +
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
    $('#adminClose').addEventListener('click', closeModal);
    $('#adminCancel').addEventListener('click', closeModal);
    $('#adminScrim').addEventListener('click', function (ev) {
      if (ev.target.id === 'adminScrim') closeModal();
    });
  }

  function closeModal() { $('#modalRoot').innerHTML = ''; }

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
      state.backend.signOut().then(function () { location.reload(); });
    });

    $('#adminBtn').addEventListener('click', openAdmin);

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
      toggleSearch(false);
      scrollToMessage(hit.getAttribute('data-id'));
    });

    $('#messageList').addEventListener('click', function (ev) {
      var actionBtn = ev.target.closest('[data-act]');
      if (actionBtn) {
        var id = actionBtn.getAttribute('data-id');
        var msg = state.messages.filter(function (m) { return m.id === id; })[0];
        var act = actionBtn.getAttribute('data-act');
        if (act === 'reply' && msg) setReply(msg);
        if (act === 'react') openReactionPicker(actionBtn, id);
        if (act === 'delete') {
          if (confirm('Delete this message for everyone?')) {
            state.backend.deleteMessage(id).catch(function (err) { toast(esc(err.message)); });
          }
        }
        return;
      }
      var reactionBtn = ev.target.closest('[data-react]');
      if (reactionBtn) {
        state.backend.setReaction(reactionBtn.getAttribute('data-id'), reactionBtn.getAttribute('data-react'))
          .catch(function (err) { toast(esc(err.message)); });
        return;
      }
      var article = ev.target.closest('.msg');
      if (article) {
        var open = article.classList.contains('show-actions');
        $$('.msg.show-actions').forEach(function (m) { m.classList.remove('show-actions'); });
        if (!open) article.classList.add('show-actions');
      }

      var playBtn = ev.target.closest('.voice-play');
      if (playBtn) {
        var card = playBtn.closest('.voice-card');
        var src = card.getAttribute('data-audio');
        if (!src) return toast('This voice note has no audio attached.');
        var audio = new Audio(src);
        audio.play().catch(function () { toast('Could not play that voice note.'); });
        playBtn.innerHTML = ICON.pause;
        audio.onended = function () { playBtn.innerHTML = ICON.play; };
      }
    });

    $('#messages').addEventListener('scroll', function () {
      if ($('#messages').scrollTop < 90) loadOlder();
    });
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
          .catch(function (err) { toast(esc(err.message)); });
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

    $('#voiceBtn').addEventListener('click', function () {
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
    var names = Array.from(new Set(state.accounts.map(function (a) { return a.name; })));
    var hits = names.filter(function (n) { return n.toLowerCase().indexOf(query) === 0; }).slice(0, 6);
    if (!hits.length) { menu.hidden = true; return; }
    menu.innerHTML = hits.map(function (n) {
      return '<button type="button" data-name="' + esc(n) + '">' +
        '<span class="avatar">' + esc(initials(n)) + '</span>' + esc(n) + '</button>';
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

  /* ---------------- go ---------------- */

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', boot);
  } else {
    boot();
  }
})();
