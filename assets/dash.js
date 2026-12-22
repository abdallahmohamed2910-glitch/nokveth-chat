/* Nokveth Chat — the owner's dashboard
 * ---------------------------------------------------------------------------
 * A full page of its own, not a tab inside the chat: sections down the side,
 * a table for each thing, and nothing here ever tells anybody that the owner
 * is looking. Reading a thread writes nothing; every destructive action asks
 * twice.
 *
 * app.js hands it the backend and a few small bridges (toast, open a thread
 * read-only, refresh the account list).
 */
(function (global) {
  'use strict';
  /* app.js owns the mapping; dash.js only borrows it */
  function friendly(err) {
    if (global.friendlyError) return global.friendlyError(err) || '';
    return (err && err.message) || '';
  }


  var D = {
    api: null,
    root: null,
    section: 'accounts',
    presence: {},
    counts: {},
    unsubs: [],
    announcement: null
  };

  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function $(sel) { return D.root ? D.root.querySelector(sel) : null; }
  function $$(sel) { return D.root ? Array.prototype.slice.call(D.root.querySelectorAll(sel)) : []; }
  function backend() { return D.api && D.api.backend; }
  function state() { return D.api && D.api.getState ? D.api.getState() : {}; }
  function toast(m) { if (D.api && D.api.toast) D.api.toast(esc(m)); }

  /* a time that may be in the future: a waiting message shows when it lands */
  function whenAt(ts) {
    if (!ts) return '—';
    var d = new Date(ts);
    if (ts > Date.now() + 60000) {
      return d.toLocaleDateString(localeTag()) + ' ' + d.toLocaleTimeString(localeTag(), { hour: '2-digit', minute: '2-digit' });
    }
    return when(ts);
  }
  function localeTag() {
    return (window.NokvethI18n && window.NokvethI18n.lang() === 'ar') ? 'ar-EG-u-nu-latn' : 'en-GB';
  }
  function T(key, vars) {
    return window.NokvethI18n ? window.NokvethI18n.t(key, vars) : key;
  }
  function when(ts) {
    if (!ts) return '—';
    var d = new Date(ts);
    var diff = Date.now() - ts;
    if (diff < 60000) return T('dash.justNow');
    if (diff < 3600000) return T('dash.minAgo', { n: Math.round(diff / 60000) });
    if (diff < 86400000) return T('dash.hAgo', { n: Math.round(diff / 3600000) });
    return d.toLocaleDateString(localeTag()) + ' ' + d.toLocaleTimeString(localeTag(), { hour: '2-digit', minute: '2-digit' });
  }
  function day(ts) {
    if (!ts) return '—';
    return new Date(ts).toLocaleDateString(localeTag());
  }

  /* ------------------------------------------------------------------ shell */

  function open() {
    if (!D.api) return;
    if (!D.root) build();
    D.root.hidden = false;
    document.body.classList.add('dash-open');
    paint();
    if (backend().watchPresenceMap) {
      D.unsubs.push(backend().watchPresenceMap(function (map) {
        D.presence = map || {};
        if (D.section === 'accounts') paintAccounts();
      }));
    }
    if (backend().onAnnouncement) {
      D.unsubs.push(backend().onAnnouncement(function (a) {
        D.announcement = a;
        if (D.section === 'room') paintRoom();
      }));
    }
    go('accounts');
  }

  function close() {
    if (!D.root) return;
    D.numbers = null;
    D.numbersAt = 0;
    D.root.hidden = true;
    document.body.classList.remove('dash-open');
    D.unsubs.forEach(function (u) { try { u(); } catch (e) {} });
    D.unsubs = [];
    /* the two watchers of the Calls section are not in D.unsubs: they are
       replaced every time the section is painted, so they are closed here */
    if (D.callsUnsub) { try { D.callsUnsub(); } catch (e) {} D.callsUnsub = null; }
    if (D.recsUnsub) { try { D.recsUnsub(); } catch (e) {} D.recsUnsub = null; }
    if (D.api.onClose) D.api.onClose();
  }

  function build() {
    D.root = document.createElement('section');
    D.root.className = 'dash';
    D.root.id = 'dash';
    D.root.innerHTML =
      '<aside class="dash-rail">' +
        '<div class="dash-brand"><span class="mark"><img src="assets/favicon.svg" alt="" width="30" height="30"></span>' +
          '<div><strong>Nokveth</strong><span>Owner dashboard</span></div></div>' +
        '<nav class="dash-nav">' +
          navBtn('accounts', 'Accounts', '<circle cx="9" cy="8" r="3.5"/><path d="M3 20c0-3.3 2.7-5.5 6-5.5s6 2.2 6 5.5"/><path d="M17 11h4M19 9v4"/>') +
          navBtn('messages', 'Messages', '<path d="M4 5h16v11H9l-4 4V5z"/>') +
          navBtn('room', 'Room', '<path d="M4 7h16M4 12h16M4 17h10"/>') +
          navBtn('calls', 'Calls', '<rect x="2.5" y="6" width="13" height="12" rx="2.5"/><path d="M15.5 11l6-3.5v9L15.5 13z"/>') +
          navBtn('rooms', 'Rooms', '<path d="M4 6h16v10H9l-5 4V6z"/><circle cx="12" cy="11" r="2.2"/>') +
          navBtn('hidden', 'Hidden', '<path d="M12 4c-4.4 0-8 3.6-8 8s3.6 8 8 8 8-3.6 8-8"/><path d="M12 9v4M12 16h.01"/>') +
          navBtn('plans', 'Plans', '<rect x="3" y="4" width="18" height="16" rx="2.5"/><path d="M7.5 9.5l1.6 1.6L12 8.2"/><path d="M7.5 15.5l1.6 1.6L12 14.2"/><path d="M15 10h3M15 16h3"/>') +
          navBtn('backup', 'Backup', '<path d="M12 3v11"/><path d="M8 10l4 4 4-4"/><path d="M4 19h16"/>') +
        '</nav>' +
        '<div class="dash-foot"><button type="button" class="dash-back" id="dashClose">Back to the room</button></div>' +
      '</aside>' +
      '<div class="dash-main">' +
        '<header class="dash-head"><div><h1 id="dashTitle">Accounts</h1><p id="dashSub">Everybody with an account</p></div>' +
        '<div class="dash-live"><span class="dot"></span>live</div></header>' +
        '<div class="dash-body" id="dashBody"></div>' +
      '</div>';
    document.body.appendChild(D.root);
    D.root.querySelector('#dashClose').addEventListener('click', close);
    $$('.dash-nav button').forEach(function (btn) {
      btn.addEventListener('click', function () { go(btn.getAttribute('data-sec')); });
    });
  }

  /* "7 of 10 on", plus the three that matter most at a glance */
  function permSummary(acc) {
    var p = acc.perms || {};
    var on = PERM_LABELS.filter(function (pair) {
      return typeof p[pair[0]] === 'boolean' ? p[pair[0]] : !!PERM_DEFAULTS[pair[0]];
    }).length;
    /* "7 of 13": the counter itself is a word, so it is translated here
       rather than through the sentence dictionary */
    var ofWord = (window.NokvethI18n && window.NokvethI18n.lang() === 'ar') ? 'من' : 'of';
    return on + ' ' + ofWord + ' ' + PERM_LABELS.length;
  }

  /* one labelled switch, so the three permissions never look the same */
  function sw(acc, field, label, disabled) {
    return '<label class="perm" title="' + esc(label) + '">' +
      '<span>' + esc(label) + '</span>' +
      '<span class="sw"><input type="checkbox" data-perm="' + esc(field) + '" data-uid="' + esc(acc.uid) + '" data-label="' + esc(label) + '"' +
      (acc[field] ? ' checked' : '') + (disabled ? ' disabled' : '') + '><i></i></span></label>';
  }

  function navBtn(id, label, icon) {
    return '<button type="button" data-sec="' + id + '">' +
      '<svg class="ic" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + icon + '</svg>' +
      '<span>' + label + '</span></button>';
  }

  var TITLES = {
    accounts: ['Accounts', 'Everybody with an account'],
    messages: ['Messages', 'Private threads, read-only'],
    room: ['Room', 'Pinned message, blocked words, one announcement'],
    calls: ['Calls', 'What is running right now, and every recording'],
    plans: ['Plans', 'What each plan says, and a picture of it'],
    backup: ['Backup', 'Everything, as one file']
  };

  function go(section) {
    D.section = section;
    $$('.dash-nav button').forEach(function (b) {
      b.classList.toggle('on', b.getAttribute('data-sec') === section);
    });
    var t = TITLES[section] || TITLES.accounts;
    $('#dashTitle').textContent = t[0];
    $('#dashSub').textContent = t[1];
    var body = $('#dashBody');
    body.classList.remove('in');
    void body.offsetWidth;
    body.classList.add('in');
    if (section === 'accounts') paintAccounts();
    if (section === 'messages') paintMessages();
    if (section === 'room') paintRoom();
    if (section === 'calls') paintCalls();
    if (section === 'rooms') paintRooms();
    if (section === 'hidden') paintHidden();
    if (section === 'plans') paintPlans();
    if (section === 'backup') paintBackup();
    paint();
  }

  /* the four numbers that sit above everything */
  function paint() {
    var s = state();
    var accounts = (s.accounts || []).length;
    var online = (s.online || []).length;
    var strip = D.root.querySelector('.dash-strip');
    if (!strip) {
      strip = document.createElement('div');
      strip.className = 'dash-strip';
      $('.dash-main').insertBefore(strip, $('#dashBody'));
    }
    strip.innerHTML =
      card('Accounts', accounts, 'in the room') +
      card('Online now', online, 'app open right now') +
      card('Room messages', D.numbers ? D.numbers.total : '—', 'all time') +
      card('Today', D.numbers ? D.numbers.today : '—', 'since midnight');
    /* counted fresh every time the dashboard opens, and again whenever the
       numbers are older than half a minute, so the strip never goes stale */
    if (backend().roomNumbers && !D.numbersBusy && (!D.numbers || Date.now() - (D.numbersAt || 0) > 30000)) {
      D.numbersBusy = true;
      backend().roomNumbers().then(function (n) {
        D.numbersBusy = false;
        D.numbers = n;
        D.numbersAt = Date.now();
        paint();
      }).catch(function () { D.numbersBusy = false; });
    }
  }

  function card(label, value, note) {
    return '<div class="dash-card"><span>' + esc(label) + '</span><strong>' + esc(value) + '</strong><em>' + esc(note) + '</em></div>';
  }

  /* --------------------------------------------------------------- accounts */

  var PERM_LABELS = [
    ['chat', 'Chat'], ['voiceNotes', 'Voice notes'], ['stickers', 'Stickers'],
    ['images', 'Pictures'], ['videos', 'Video'], ['reply', 'Reply'],
    ['reactions', 'Reactions'], ['calls', 'Calls'], ['private', 'Private chat'],
    ['whisper', 'Whisper'], ['burn', 'Burning messages'], ['contactOwner', 'Contact the owner'],
    ['pro', 'Rooms (Pro)']
  ];
  var PERM_DEFAULTS = {
    chat: true, voiceNotes: true, stickers: true, images: true, videos: true,
    reply: true, reactions: true, calls: false, 'private': false, whisper: false,
    burn: false, contactOwner: false, pro: false
  };

  /* one account, every permission, on its own page */
  function openPerms(acc) {
    var panel = document.createElement('div');
    panel.className = 'dash-confirm';
    panel.innerHTML =
      '<div class="dash-perms-card">' +
        '<div class="dash-perms-head"><div><h3>' + esc(acc.name) + '</h3>' +
        '<p>joined ' + esc(day(acc.createdAt)) + '</p></div>' +
        '<button type="button" class="dash-open" id="permsClose">Close</button></div>' +
        '<div class="dash-perms-grid">' +
        PERM_LABELS.map(function (pair) {
          var key = pair[0];
          var on = acc.perms && typeof acc.perms[key] === 'boolean' ? acc.perms[key] : !!PERM_DEFAULTS[key];
          return '<label class="perm-row"><span>' + esc(pair[1]) + '</span>' +
            '<span class="sw"><input type="checkbox" data-p="' + esc(key) + '"' + (on ? ' checked' : '') + '><i></i></span></label>';
        }).join('') +
        '</div>' +
        '<p class="dash-note">Every switch is enforced by the server, not just hidden in the app. The owner always has everything.</p>' +
      '</div>';
    D.root.appendChild(panel);
    panel.querySelector('#permsClose').addEventListener('click', function () { panel.remove(); });
    panel.querySelectorAll('[data-p]').forEach(function (box) {
      box.addEventListener('change', function () {
        var key = box.getAttribute('data-p');
        box.disabled = true;
        backend().setPermission(acc.uid, key, box.checked).then(function () {
          box.disabled = false;
          acc.perms = acc.perms || {};
          acc.perms[key] = box.checked;
          toast(PERM_LABELS.filter(function (p) { return p[0] === key; })[0][1] +
            (box.checked ? ' allowed.' : ' turned off.'));
          if (D.api.refreshAccounts) D.api.refreshAccounts();
        }).catch(function (e) {
          box.checked = !box.checked;
          box.disabled = false;
          toast(friendly(e) || 'Could not change that.');
        });
      });
    });
  }

  function paintAccounts() {
    var body = $('#dashBody');
    var s = state();
    var rows = (s.accounts || []).slice().sort(function (a, b) { return (b.createdAt || 0) - (a.createdAt || 0); });
    if (!rows.length) {
      body.innerHTML = empty('Nobody has signed up yet.', 'Accounts appear here the moment somebody joins.');
      return;
    }
    body.innerHTML =
      '<div class="dash-table-wrap"><table class="dash-table"><thead><tr>' +
      '<th>Account</th><th>Joined</th><th>Last seen</th><th>Messages</th>' +
      '<th>Permissions</th><th>Plan</th><th>Guest</th><th></th></tr></thead><tbody>' +
      rows.map(function (acc) {
        var last = D.presence[acc.uid] || 0;
        var isMe = s.me && acc.uid === s.me.uid;
        return '<tr data-uid="' + esc(acc.uid) + '">' +
          '<td><span class="who"><span class="avatar">' + esc((acc.name || '?')[0]) + '</span>' + esc(acc.name) + (isMe ? ' <em>(you)</em>' : '') + '</span></td>' +
          '<td class="muted">' + esc(day(acc.createdAt)) + '</td>' +
          '<td class="muted">' + esc(last ? when(last) : 'never seen') + '</td>' +
          '<td class="num" data-count="' + esc(acc.uid) + '">' + (D.counts[acc.uid] == null ? '…' : D.counts[acc.uid]) + '</td>' +
          '<td class="perms">' +
            '<button type="button" class="dash-open" data-perms="' + esc(acc.uid) + '">' +
            permSummary(acc) + '</button>' +
          '</td>' +
          '<td class="tier">' + (isMe ? '<em class="muted">owner</em>' :
            ['free', 'pro', 'max'].map(function (t) {
              return '<button type="button" class="dash-tier' + ((acc.tier || 'free') === t ? ' on' : '') +
                '" data-tier="' + t + '" data-uid="' + esc(acc.uid) + '">' + (t === 'max' ? 'Pro Max' : t === 'pro' ? 'Pro' : 'Free') + '</button>';
            }).join('')) + '</td>' +
          '<td class="guest">' + (isMe ? '' :
            '<label class="dash-guest"><input type="checkbox" data-guest="' + esc(acc.uid) + '"' +
            (acc.guest ? ' checked' : '') + '> Guest</label>') + '</td>' +
          '<td class="right">' + (isMe ? '' : '<button type="button" class="dash-danger" data-del="' + esc(acc.uid) + '" data-name="' + esc(acc.name) + '">Remove</button>') + '</td>' +
          '</tr>';
      }).join('') + '</tbody></table></div>';

    rows.forEach(function (acc) {
      if (D.counts[acc.uid] != null || !backend().countUserMessages) return;
      backend().countUserMessages(acc.uid).then(function (n) {
        D.counts[acc.uid] = n == null ? '—' : n;
        var cell = D.root.querySelector('[data-count="' + acc.uid + '"]');
        if (cell) cell.textContent = D.counts[acc.uid];
      });
    });

    body.querySelectorAll('[data-perms]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        var acc = rows.filter(function (x) { return x.uid === btn.getAttribute('data-perms'); })[0];
        if (acc) openPerms(acc);
      });
    });
    body.querySelectorAll('[data-perm]').forEach(function (box) {
      box.addEventListener('change', function () {
        var uid = box.getAttribute('data-uid');
        var field = box.getAttribute('data-perm');
        var label = box.getAttribute('data-label');
        backend().setPermission(uid, field, box.checked).then(function () {
          toast(esc(label) + (box.checked ? ' allowed.' : ' turned off.'));
          if (D.api.refreshAccounts) D.api.refreshAccounts();
        }).catch(function (e) { box.checked = !box.checked; toast(friendly(e) || 'Could not change that.'); });
      });
    });
    body.querySelectorAll('[data-tier]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        var uid = btn.getAttribute('data-uid');
        var tier = btn.getAttribute('data-tier');
        if (!backend().setTier) return;
        backend().setTier(uid, tier).then(function () {
          toast('Plan: ' + (tier === 'max' ? 'Pro Max' : tier === 'pro' ? 'Pro' : 'Free') + '.');
          if (D.api.refreshAccounts) D.api.refreshAccounts();
        }).catch(function (e) { toast(friendly(e) || 'Could not change the plan.'); });
      });
    });
    body.querySelectorAll('[data-guest]').forEach(function (box) {
      box.addEventListener('change', function () {
        var uid = box.getAttribute('data-guest');
        var on = box.checked;
        if (!backend().setGuest) { box.checked = !on; return; }
        backend().setGuest(uid, on).then(function () {
          toast(on ? 'This account is a guest now.' : 'This account is a normal member again.');
          if (D.api.refreshAccounts) D.api.refreshAccounts();
        }).catch(function (e) {
          box.checked = !on;
          toast(friendly(e) || 'Could not change that.');
        });
      });
    });
    body.querySelectorAll('[data-del]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        var uid = btn.getAttribute('data-del');
        var name = btn.getAttribute('data-name');
        askTwice('Remove ' + name + '?',
          'Their private chats go, their room messages stay as “Deleted account”, and both the name and the colour go back into the pool — somebody new could take that name.',
          'Remove account', function () {
            return backend().ownerRemoveAccount(uid, name).then(function () {
              toast(esc(name) + ' is gone.');
              if (D.api.refreshAccounts) D.api.refreshAccounts();
              paintAccounts();
            });
          });
      });
    });

    /* names left behind by a sign-up that never finished: no account exists,
       so the name is stuck until somebody frees it */
    if (backend().listOrphanNames) {
      var orphans = document.createElement('div');
      orphans.className = 'dash-orphans';
      orphans.innerHTML = '<h3 class="dash-h3">Names without an account</h3><div class="dash-loading" id="orphanBody">Loading…</div>';
      body.appendChild(orphans);
      backend().listOrphanNames().then(function (list) {
        var box = document.getElementById('orphanBody');
        if (!box) return;
        if (!list.length) {
          box.innerHTML = '<p class="dash-note">Nothing stuck. Every name has an account behind it.</p>';
          return;
        }
        box.innerHTML = '<p class="dash-note">These names were reserved by a sign-up that failed halfway. Freeing one makes it available again.</p>' +
          list.map(function (row) {
            return '<div class="hidden-row"><div class="hidden-head"><strong>' + esc(row.name) + '</strong>' +
              '<span class="muted">' + esc(when(row.createdAt)) + '</span></div>' +
              '<div class="dash-row-actions"><button type="button" class="dash-open" data-free-name="' + esc(row.key) + '" data-name="' + esc(row.name) + '">Free the name</button></div></div>';
          }).join('');
        box.querySelectorAll('[data-free-name]').forEach(function (btn) {
          btn.addEventListener('click', function () {
            var key = btn.getAttribute('data-free-name');
            var name = btn.getAttribute('data-name');
            btn.disabled = true;
            backend().releaseName(key).then(function () {
              toast(esc(name) + ' is free again.');
              paintAccounts();
            }).catch(function (err) {
              btn.disabled = false;
              toast(friendly(err) || 'Could not free that name.');
            });
          });
        });
      });
    }
  }

  /* --------------------------------------------------------------- messages */

  function paintMessages() {
    var body = $('#dashBody');
    body.innerHTML = '<p class="dash-note">Loading the threads…</p>';
    backend().listAllConversations().then(function (list) {
      if (!list.length) {
        body.innerHTML = empty('No private chats yet.', 'Every direct conversation between two people shows up here, read-only.');
        return;
      }
      body.innerHTML =
        '<p class="dash-note">Opening a thread here writes nothing: no read receipt, no presence, no typing flag. The owner can read, never write.</p>' +
        '<div class="dash-table-wrap"><table class="dash-table"><thead><tr>' +
        '<th>Between</th><th>Last message</th><th>When</th><th></th></tr></thead><tbody>' +
        list.map(function (c) {
          var names = (c.names || []).filter(Boolean).join('  ·  ') || 'Two people';
          return '<tr><td>' + esc(names) + '</td>' +
            '<td class="muted">' + esc(String(c.lastText || '').slice(0, 70) || '—') + '</td>' +
            '<td class="muted">' + esc(when(c.lastAt)) + '</td>' +
            '<td class="right"><button type="button" class="dash-open" data-open="' + esc(c.id) + '" data-name="' + esc((c.names || []).filter(Boolean).join(' & ')) + '">Open</button></td></tr>';
        }).join('') + '</tbody></table></div>' +
        '<div class="dash-danger-zone"><div><strong>Clear the room</strong>' +
        '<p>Every message in the public room is deleted for everybody. Accounts and stickers stay.</p></div>' +
        '<button type="button" class="dash-danger" id="dashClearRoom">Delete every room message</button></div>';
      body.querySelectorAll('[data-open]').forEach(function (btn) {
        btn.addEventListener('click', function () {
          close();
          if (D.api.openThread) D.api.openThread(btn.getAttribute('data-open'), btn.getAttribute('data-name'));
        });
      });
      var clear = body.querySelector('#dashClearRoom');
      if (clear) clear.addEventListener('click', function () {
        askTwice('Delete every room message?',
          'This cannot be undone. Everybody loses the room history at once.',
          'Delete it all', function () {
            return backend().clearRoom().then(function (n) { toast('Room cleared — ' + n + ' messages.'); });
          });
      });
    }).catch(function (e) {
      body.innerHTML = empty('Could not load the threads.', friendly(e) || '');
    });
  }

  /* ------------------------------------------------------------------- room */

  function paintRoom() {
    var body = $('#dashBody');
    var s = state();
    var pin = s.pinned;
    body.innerHTML =
      '<div class="dash-cols">' +
        '<div class="dash-panel"><h2>Pinned message</h2>' +
          (pin && pin.messageId
            ? '<p class="dash-pin">' + esc(pin.text || '[' + (pin.kind || 'message') + ']') + '</p>' +
              '<div class="row"><button type="button" class="dash-open" id="pinGo">Show in the room</button>' +
              '<button type="button" class="dash-danger" id="pinOff">Unpin</button></div>'
            : '<p class="dash-note">Nothing is pinned right now. Hover a message in the room and press the pin.</p>') +
        '</div>' +
        '<div class="dash-panel"><h2>Blocked words</h2>' +
          '<p class="dash-note">One per line. A message that contains any of them is refused before it is sent.</p>' +
          '<textarea id="dashWords" rows="6" placeholder="one word per line"></textarea>' +
          '<button type="button" class="dash-open" id="dashWordsSave">Save words</button>' +
        '</div>' +
      '</div>' +
      '<div class="dash-panel"><h2>Welcome message</h2>' +
        '<p class="dash-note">Shown to everybody at the top of the room as a message from you, until they send their first message.</p>' +
        '<textarea id="dashWelcome" rows="3" maxlength="600" placeholder="Welcome to the room…"></textarea>' +
        '<div class="row"><button type="button" class="dash-open" id="dashWelcomeSave">Save welcome</button>' +
        '<button type="button" class="dash-danger" id="dashWelcomeOff">Remove it</button></div>' +
      '</div>' +
      '<div class="dash-panel"><h2>Announcement</h2>' +
        '<p class="dash-note">One line from you that everybody sees at the top of the room. It replaces the last one.</p>' +
        (D.announcement
          ? '<div class="dash-announce"><strong>Right now</strong><span>' + esc(D.announcement.text) + '</span><em>' + esc(when(D.announcement.at)) + '</em></div>'
          : '') +
        '<textarea id="dashAnn" rows="3" maxlength="400" placeholder="Say it in one line…"></textarea>' +
        '<button type="button" class="dash-open" id="dashAnnSend">Send to everybody</button>' +
      '</div>';

    backend().getAdmin().then(function (admin) {
      var box = $('#dashWords');
      if (box) box.value = (admin.blockedWords || []).join('\n');
    });

    var wordsSave = $('#dashWordsSave');
    if (wordsSave) wordsSave.addEventListener('click', function () {
      var words = $('#dashWords').value.split('\n').map(function (w) { return w.trim(); }).filter(Boolean);
      backend().getAdmin().then(function (admin) {
        return backend().saveAdmin({ blockedWords: words, blockedIps: admin.blockedIps || [] });
      }).then(function () { toast('Blocked words saved.'); })
        .catch(function (e) { toast(friendly(e) || 'Could not save.'); });
    });

    var pinGo = $('#pinGo');
    if (pinGo) pinGo.addEventListener('click', function () {
      close();
      if (D.api.scrollToMessage && pin) D.api.scrollToMessage(pin.messageId);
    });
    var pinOff = $('#pinOff');
    if (pinOff) pinOff.addEventListener('click', function () {
      backend().setPinned(null).then(function () { toast('Unpinned.'); paintRoom(); });
    });

    backend().getWelcome().then(function (text) {
      var box = $('#dashWelcome');
      if (box) box.value = text || '';
    });
    var wSave = $('#dashWelcomeSave');
    if (wSave) wSave.addEventListener('click', function () {
      backend().setWelcome($('#dashWelcome').value).then(function () { toast('Welcome saved.'); })
        .catch(function (e) { toast(friendly(e) || 'Could not save it.'); });
    });
    var wOff = $('#dashWelcomeOff');
    if (wOff) wOff.addEventListener('click', function () {
      backend().clearWelcome().then(function () { $('#dashWelcome').value = ''; toast('Welcome removed.'); })
        .catch(function (e) { toast(friendly(e) || 'Could not remove it.'); });
    });

    var annSend = $('#dashAnnSend');
    if (annSend) annSend.addEventListener('click', function () {
      var text = $('#dashAnn').value.trim();
      if (!text) return toast('Write something first.');
      backend().sendAnnouncement(text).then(function () {
        $('#dashAnn').value = '';
        toast('Sent to everybody.');
      }).catch(function (e) { toast(friendly(e) || 'Could not send it.'); });
    });
  }

  /* ------------------------------------------------------------------ calls */

  function paintCalls() {
    var body = $('#dashBody');
    body.innerHTML = '<div id="callsLive"></div><div id="callsRecs"></div>';
    if (D.callsUnsub) { try { D.callsUnsub(); } catch (e) {} D.callsUnsub = null; }
    if (D.recsUnsub) { try { D.recsUnsub(); } catch (e) {} D.recsUnsub = null; }
    paintLiveCalls();
    paintRecordings();
  }

  /* what is running right now, and the door into it */
  function paintLiveCalls() {
    var box = $('#callsLive');
    if (!box) return;
    if (!backend().watchActiveCalls) {
      box.innerHTML = empty('No call list available.', '');
      return;
    }
    box.innerHTML = '<p class="dash-note">Watching the calls…</p>';
    D.callsUnsub = backend().watchActiveCalls(function (list) {
      var box = $('#callsLive');
      if (!box || D.section !== 'calls') return;
      if (!list.length) {
        box.innerHTML = empty('No calls right now.', 'A call appears here the moment somebody starts one.');
        return;
      }
      box.innerHTML =
        '<p class="dash-note">Listen or watch without appearing: no microphone, no camera, no name, nothing written into the call. Listening in records nothing.</p>' +
        '<div class="dash-table-wrap"><table class="dash-table"><thead><tr>' +
        '<th>People</th><th>Kind</th><th>Started</th><th></th></tr></thead><tbody>' +
        list.map(function (c) {
          var names = (c.names || []).filter(Boolean).join('  ·  ') || 'Two people';
          return '<tr><td>' + esc(names) + '</td>' +
            '<td class="muted">' + esc(c.mode === 'video' ? 'video' : 'voice') + '</td>' +
            '<td class="muted">' + esc(when(c.createdAt)) + '</td>' +
            '<td class="right">' +
            '<button type="button" class="dash-open" data-listen="' + esc(c.id) + '" data-video="0">Listen</button> ' +
            '<button type="button" class="dash-open" data-listen="' + esc(c.id) + '" data-video="1">Watch</button></td></tr>';
        }).join('') + '</tbody></table></div>';
      box.querySelectorAll('[data-listen]').forEach(function (btn) {
        btn.addEventListener('click', function () {
          var call = list.filter(function (c) { return c.id === btn.getAttribute('data-listen'); })[0];
          if (!call || !global.NokvethCalls) return;
          close();
          global.NokvethCalls.observe(call.id, call.members || [], call.names || [],
            btn.getAttribute('data-video') === '1', call.kind);
        });
      });
    });
  }

  /* mm:ss, or h:mm:ss on the long ones: the length of a call read at a glance */
  function length(ms) {
    var total = Math.max(0, Math.round((Number(ms) || 0) / 1000));
    var h = Math.floor(total / 3600);
    var m = Math.floor((total % 3600) / 60);
    var sec = total % 60;
    var two = function (n) { return (n < 10 ? '0' : '') + n; };
    return h ? h + ':' + two(m) + ':' + two(sec) : m + ':' + two(sec);
  }

  /* a Cloudinary URL that downloads instead of playing in the tab */
  function downloadUrl(url) {
    var u = String(url || '');
    if (u.indexOf('/upload/') === -1) return u;
    return u.replace('/upload/', '/upload/fl_attachment/');
  }

  /* every recording in the room, newest first. The file is on Cloudinary and
     the row is in callRecordings; both are the owner's alone to read. */
  function recordingsHead() {
    return '<h2 class="dash-sub-h">Recordings</h2>' +
      '<p class="dash-note">Both people see REC while a call records. A recording is kept here for the owner alone.</p>';
  }

  function paintRecordings() {
    var box = $('#callsRecs');
    if (!box) return;
    if (!backend().watchCallRecordings) return;
    box.innerHTML = recordingsHead() + '<p class="dash-note">Loading…</p>';
    D.recsUnsub = backend().watchCallRecordings(function (list) {
      var box = $('#callsRecs');
      if (!box || D.section !== 'calls') return;
      var head = recordingsHead();
      if (!list.length) {
        box.innerHTML = head + empty('No recordings yet.', 'A call records itself while it is answered, and lands here when it ends.');
        return;
      }
      box.innerHTML = head +
        '<div class="dash-table-wrap"><table class="dash-table"><thead><tr>' +
        '<th>People</th><th>Recorded by</th><th>When</th><th>Length</th><th>Listen</th><th></th></tr></thead><tbody>' +
        list.map(function (r) {
          var names = (r.names || []).filter(Boolean).join('  ·  ') || 'Two people';
          var url = String(r.url || '');
          var safe = url.indexOf('https://res.cloudinary.com/') === 0 ? url : '';
          return '<tr class="dash-rec-row"><td>' + esc(names) +
            (r.kind === 'room' ? ' <span class="muted">(room)</span>' : '') + '</td>' +
            '<td class="muted">' + esc(r.byName || '—') + '</td>' +
            '<td class="muted">' + esc(when(r.createdAt)) + '</td>' +
            '<td class="muted">' + esc(length(r.duration)) +
            (r.capped ? ' <span class="muted">' + esc('· cut at the limit') + '</span>' : '') + '</td>' +
            '<td>' + (safe
              ? '<audio class="dash-rec" controls preload="none" src="' + esc(safe) + '"></audio>'
              : '<span class="muted">—</span>') + '</td>' +
            '<td class="right">' + (safe
              ? '<a class="dash-open" href="' + esc(downloadUrl(safe)) + '" target="_blank" rel="noopener">Download</a> '
              : '') +
            '<button type="button" class="dash-open" data-del-rec="' + esc(r.id) + '">Delete</button></td></tr>';
        }).join('') + '</tbody></table></div>';
      box.querySelectorAll('[data-del-rec]').forEach(function (btn) {
        btn.addEventListener('click', function () {
          var row = list.filter(function (r) { return r.id === btn.getAttribute('data-del-rec'); })[0];
          if (!row) return;
          askTwice('Delete this recording?',
            'The row goes from this list. The file itself stays in the Cloudinary media library until it is deleted there.',
            'Delete the recording', function () {
              return backend().deleteCallRecording(row.id).then(function () { toast('Deleted.'); });
            });
        });
      });
    }, function (err) {
      var box = $('#callsRecs');
      if (!box || D.section !== 'calls') return;
      var text = String((err && err.code) || '') + ' ' + String((err && err.message) || '');
      if (!/permission|insufficient/i.test(text)) return;
      /* the rows are there to read but the rules refuse the list: an empty
         table would look like nothing was ever recorded */
      box.innerHTML = recordingsHead() +
        empty('Recordings cannot be read yet.',
          'The Firestore rules that allow this list have not been published. Calls still record and upload, and the rows appear here as soon as those rules are live.');
    });
  }

  /* ---------------------------------------------------------------- rooms */

  /* every room that exists, with its Supervisor and its size. The owner reads
     any room without being in it, and never writes in one. */
  function paintRooms() {
    var body = $('#dashBody');
    $('#dashTitle').textContent = 'Rooms';
    $('#dashSub').textContent = 'Every room and who runs it';
    body.innerHTML = '<p class="dash-note">A room is a private group with a Supervisor of its own. You read every one of them, and you never write in them.</p>' +
      '<div class="dash-loading" id="roomsBody">Loading…</div>';
    backend().listAllRooms().then(function (rooms) {
      var box = $('#roomsBody');
      if (!box) return;
      if (!rooms.length) {
        box.innerHTML = empty('No rooms yet.', 'A Pro account can create one from its sidebar.');
        return;
      }
      box.innerHTML = '<div class="dash-table-wrap"><table class="dash-table"><thead><tr>' +
        '<th>Room</th><th>Supervisor</th><th>Members</th><th>State</th><th></th></tr></thead><tbody>' +
        rooms.map(function (r) {
          return '<tr><td><strong>' + esc(r.name) + '</strong></td>' +
            '<td class="muted">' + esc(r.ownerName || '—') + '</td>' +
            '<td class="num">' + (r.members || []).length + '</td>' +
            '<td class="muted">' + (r.closed ? 'closed' : 'open') + '</td>' +
            '<td class="right"><button type="button" class="dash-open" data-open-room="' + esc(r.id) + '">Read</button></td></tr>';
        }).join('') + '</tbody></table></div>';
      box.querySelectorAll('[data-open-room]').forEach(function (btn) {
        btn.addEventListener('click', function () {
          var id = btn.getAttribute('data-open-room');
          if (window.NokvethOpenRoom) {
            close();
            window.NokvethOpenRoom(id);
          }
        });
      });
    });
  }

  /* --------------------------------------------------------------- hidden */

  /* what nobody else can see: the copies of burning messages, and every
     message still waiting for its time. Reading them changes nothing. */
  function paintHidden() {
    var body = $('#dashBody');
    $('#dashTitle').textContent = 'Hidden';
    $('#dashSub').textContent = 'Burned copies and messages waiting for their time';
    body.innerHTML =
      '<p class="dash-note">A burning message is copied here the moment it is sent, before anyone opens it, so its words outlive it. A scheduled message is here before it reaches anybody. Your reading leaves no mark: nothing burns, nothing is marked read, and the sender is never told.</p>' +
      '<h3 class="dash-h3">Burning messages</h3><div id="burnBody" class="dash-loading">Loading…</div>' +
      '<h3 class="dash-h3">Scheduled</h3><div id="schedBody" class="dash-loading">Loading…</div>';

    backend().listBurned().then(function (list) {
      var box = $('#burnBody');
      if (!box) return;
      if (!list.length) { box.innerHTML = empty('Nothing burned yet.', 'A burning message lands here before it is opened.'); return; }
      box.innerHTML = list.map(function (b) {
        return '<div class="hidden-row"><div class="hidden-head"><strong>' + esc(b.author || 'unknown') + '</strong>' +
          '<span class="muted">' + esc(when(b.at)) + '</span></div>' +
          '<p>' + esc(b.text || (b.media ? '[' + b.media.kind + ']' : '')) + '</p></div>';
      }).join('');
    });

    backend().listScheduledAll().then(function (list) {
      var box = $('#schedBody');
      if (!box) return;
      if (!list.length) { box.innerHTML = empty('Nothing waiting.', 'A message scheduled for later shows up here.'); return; }
      box.innerHTML = list.map(function (s) {
        var late = s.at <= Date.now();
        return '<div class="hidden-row"><div class="hidden-head"><strong>' + esc(s.fromName || 'someone') + '</strong>' +
          '<span class="muted">' + esc(s.target) + ' · ' + esc(whenAt(s.at)) + (late ? ' · sent' : ' · waiting') + '</span></div>' +
          '<p>' + esc(s.text || (s.media ? '[' + s.media.kind + ']' : '')) + '</p></div>';
      }).join('');
    });
  }

  /* ----------------------------------------------------------------- backup */

  function paintBackup() {
    var body = $('#dashBody');
    body.innerHTML =
      '<div class="dash-panel"><h2>Download everything</h2>' +
      '<p class="dash-note">Four JSON files: the room, the private threads, the whispers, and the administration side (accounts, rooms, requests, settings). They download to this device and are not uploaded anywhere.</p>' +
      '<p class="dash-warn"><strong>This file holds every whisper, every private message and every burning message, in plain text.</strong> Keep it somewhere only you can open, and delete it when you are done with it.</p>' +
      '<button type="button" class="dash-open" id="dashExport">Download the backup</button>' +
      '<p class="dash-note" id="dashExportNote"></p></div>';
    var btn = $('#dashExport');
    if (btn) btn.addEventListener('click', function () {
      var note = $('#dashExportNote');
      btn.disabled = true;
      note.textContent = 'Collecting…';
      backend().exportAll().then(function (data) {
        var day = new Date().toISOString().slice(0, 10);
        var parts = ['room', 'privateChats', 'whispers', 'admin'].filter(function (k) { return data[k]; });
        parts.forEach(function (k, i) {
          setTimeout(function () {
            var blob = new Blob([JSON.stringify(data[k], null, 2)], { type: 'application/json' });
            var url = URL.createObjectURL(blob);
            var a = document.createElement('a');
            a.href = url;
            a.download = 'nokveth-' + k + '-' + day + '.json';
            document.body.appendChild(a);
            a.click();
            a.remove();
            setTimeout(function () { URL.revokeObjectURL(url); }, 4000);
          }, i * 400);
        });
        setTimeout(function () { URL.revokeObjectURL(url); }, 4000);
        note.textContent = 'Done — ' + (data.room || []).length + ' room messages and ' +
          (data.conversations || []).length + ' private threads.';
        btn.disabled = false;
      }).catch(function (e) {
        note.textContent = friendly(e) || 'Could not build the file.';
        btn.disabled = false;
      });
    });
  }

  /* ------------------------------------------------------------------ plans
     The table is long and it draws a picture, so it lives in its own file and
     this only hands it the page it should fill. */
  function paintPlans() {
    var body = $('#dashBody');
    if (window.NokvethPlans) {
      window.NokvethPlans.render({
        body: body, backend: backend(), toast: toast, esc: esc,
        accounts: function () { return (state().accounts || []); },
        refreshAccounts: function () { if (D.api.refreshAccounts) D.api.refreshAccounts(); }
      });
      return;
    }
    body.innerHTML = empty('The plans panel did not load.', 'Reload the page and open it again.');
  }

  /* ------------------------------------------------------------------ parts */

  function empty(title, note) {
    return '<div class="dash-empty"><div class="dash-empty-mark">◍</div><strong>' + esc(title) + '</strong>' +
      (note ? '<p>' + esc(note) + '</p>' : '') + '</div>';
  }

  /* two steps, always: a description first, then the button that does it */
  function askTwice(title, detail, confirmLabel, run) {
    var box = document.createElement('div');
    box.className = 'dash-confirm';
    box.innerHTML =
      '<div class="dash-confirm-card"><h3>' + esc(title) + '</h3><p>' + esc(detail) + '</p>' +
      '<label class="dash-confirm-check"><input type="checkbox" id="dcSure"> I understand, this cannot be undone</label>' +
      '<div class="row"><button type="button" class="dash-open" id="dcNo">Cancel</button>' +
      '<button type="button" class="dash-danger" id="dcYes" disabled>' + esc(confirmLabel) + '</button></div></div>';
    D.root.appendChild(box);
    var sure = box.querySelector('#dcSure');
    var yes = box.querySelector('#dcYes');
    sure.addEventListener('change', function () { yes.disabled = !sure.checked; });
    box.querySelector('#dcNo').addEventListener('click', function () { box.remove(); });
    yes.addEventListener('click', function () {
      yes.disabled = true;
      yes.textContent = 'Working…';
      run().then(function () { box.remove(); }).catch(function (e) {
        toast(friendly(e) || 'That did not work.');
        box.remove();
      });
    });
  }

  global.NokvethDash = {
    init: function (api) { D.api = api; },
    open: open,
    close: close,
    isOpen: function () { return !!(D.root && !D.root.hidden); }
  };
})(window);
