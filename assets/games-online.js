/* ==========================================================================
   Nokveth Chat - the four games two people play together
   One document per game (games/{id}) holds the whole truth: who is in, whose
   turn it is, the board. Both players watch that document, so a closed tab or
   a dead battery costs nothing: the game is where you left it.
   ========================================================================== */
(function () {
  'use strict';
  var I = window.NokvethGames._internal;
  var esc = I.esc, t = I.t, remoteSave = I.save, remotePatch = I.patch, watch = I.watch, me = I.me, toast = I.toast;
  /* a table played against the computer keeps its whole document in memory and
     runs the same moves through the same renderers: only the save underneath
     changes, so nothing else in this file has to know the difference */
  var cpuTable = null;
  function save(parts, data, merge) {
    if (cpuTable) return cpuTable(parts, data, merge);
    return remoteSave(parts, data, merge);
  }
  function bridge() { return window.NokvethGamesBridge || {}; }
  function members() {
    var b = bridge();
    var list = (b.accounts && b.accounts()) || [];
    var mine = uid();
    return list.filter(function (a) { return a && a.uid && a.uid !== mine; })
      .map(function (a) { return { uid: a.uid, name: a.name || '?' }; });
  }

  /* the invite is a message, not a screen: the dictionary repaints screens,
     never what a person sends, so the words are chosen here */
  var AR_NAMES = {
    tictactoe: 'إكس أو', connect4: 'كونكت 4', memory: 'لعبة الذاكرة', rps: 'حجرة ورقة مقص',
    g2048: '2048', snake: 'ثعبان', hangman: 'المشنقة', guess: 'تخمين الرقم',
    wordle: 'كلمة السر', reaction: 'سرعة الرد', order: 'ترتيب الأرقام', slide: 'لغز الانزلاق',
    rpslive: 'حجرة ورقة مقص أونلاين'
  };
  function inviteText(g, id, invitee) {
    var b = bridge();
    var link = b.inviteLink ? b.inviteLink(id) : '?game=' + id;
    var arabic = window.NokvethI18n && window.NokvethI18n.lang() === 'ar';
    var who = (me() && me().name) || '';
    if (arabic) {
      return '🎮 ' + who + ' دعاك للعبة ' + (AR_NAMES[g.id] || g.name) + '\n' +
        'لو موافق افتح اللعبة من هنا:\n' + link;
    }
    return '🎮 ' + who + ' invited you to ' + g.name + '\nOpen it to join:\n' + link;
  }
  function uid() { return (me() && me().uid) || ''; }
  function seatsOfDoc(doc) {
    var n = Number(((doc && doc.state) || {}).seats) || 2;
    return n < 2 ? 2 : n > 4 ? 4 : n;
  }
  /* a line with a name or a number in it cannot be looked up in the literal
     table after the fact, so it is translated here, when it is built */
  function tr(key) {
    var L = window.NOKVETH_LITERALS || {};
    if (window.NokvethI18n && window.NokvethI18n.lang() === 'ar' && L[key]) return L[key];
    return t(key);
  }
  /* the rules compare players[i].name with the account's own name letter for
     letter, so this is the session value untouched: no trim, no casing, no
     display name */
  function myName() { return (me() && me().name) || ''; }
  function newId() {
    return 'g' + Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
  }
  function nameOf(gdoc, u) {
    var p = (gdoc.players || []).filter(function (x) { return x.uid === u; })[0];
    return p ? p.name : '?';
  }
  function otherOf(gdoc) {
    return (gdoc.players || []).filter(function (x) { return x.uid !== uid(); })[0] || null;
  }


  /* ---------- dominoes at a table of two, three or four ---------- */
  var DPIPS = { 0: [], 1: [4], 2: [0, 8], 3: [0, 4, 8], 4: [0, 2, 6, 8], 5: [0, 2, 4, 6, 8], 6: [0, 2, 3, 5, 6, 8] };
  function halfHtml(n) {
    var on = DPIPS[n] || [];
    var out = '<span class="g-dom-half">';
    for (var i = 0; i < 9; i++) out += '<i' + (on.indexOf(i) !== -1 ? ' class="on"' : '') + '></i>';
    return out + '</span>';
  }
  function domHtml(a, b, cls, attrs) {
    return '<button type="button" class="g-dom ' + (cls || '') + '" ' + (attrs || '') + '>' +
      halfHtml(a) + halfHtml(b) + '</button>';
  }
  function chainEnds(chain) {
    return chain.length ? [chain[0][0], chain[chain.length - 1][1]] : [null, null];
  }
  function fitsTile(chain, tile) {
    if (!chain.length) return ['first'];
    var e = chainEnds(chain), out = [];
    if (tile[0] === e[0] || tile[1] === e[0]) out.push('left');
    if (tile[0] === e[1] || tile[1] === e[1]) out.push('right');
    return out;
  }
  var RANKS = ['2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K', 'A'];
  var SUITS = ['♠', '♥', '♦', '♣'];
  function cardRank(c) { return String(c).replace(/[♠♥♦♣]/g, ''); }
  function cardSuit(c) { var m = /[♠♥♦♣]/.exec(String(c)); return m ? m[0] : ''; }
  function cardRed(c) { return cardSuit(c) === '♥' || cardSuit(c) === '♦'; }
  function fitsCard(top, card) {
    if (!top) return true;
    return cardSuit(card) === cardSuit(top) || cardRank(card) === cardRank(top);
  }
  function nextUid(doc) {
    var players = doc.players || [];
    if (!players.length) return '';
    var at = players.map(function (p) { return p.uid; }).indexOf(doc.turn);
    return players[(at + 1) % players.length].uid;
  }
  function handPips(list) {
    return (list || []).reduce(function (sum, tile) { return sum + tile[0] + tile[1]; }, 0);
  }

  /* ---------- the shared frame ---------- */
  var shell = I.shell, close = I.close, onClose = I.onClose;
  var unsub = null;
  var current = null;
  /* the newest document any board has seen, so a timed step can look at the
     real current state instead of the snapshot it was scheduled with */
  var latest = { id: null, doc: null };
  var memTimer = null;
  /* the live game: one round window, then the next; the host is the one who
     turns the page so two clients can never score the same round twice */
  var LIVE_MS = 7000;
  var liveTimer = null;
  var resolvingRound = 0;
  onClose(function () { clearTimeout(memTimer); memTimer = null; });

  function frame(title, body, foot) {
    return shell(title, body, foot);
  }

  function teardown() {
    if (unsub) { try { unsub(); } catch (e) {} unsub = null; }
  }

  /* ---------- the lobby ---------- */
  function lobby(g, seats) {
    teardown();
    cpuTable = null;
    var want = seats || 2;
    var lastKey = 'nokveth.game.' + g.id;
    var last = null;
    try { last = localStorage.getItem(lastKey); } catch (e) {}
    var list = members();
    var picks = [];
    var many = want > 2;
    var h = frame(t(g.name),
      '<p class="g-hint">' + esc(many
        ? t('Pick') + ' ' + (want - 1) + ' ' + t('members, each gets an invite')
        : t('Pick a member and they get an invite in your private chat.')) + '</p>' +
      (list.length
        ? '<div class="g-members' + (many ? ' multi' : '') + '">' + list.map(function (m) {
            return '<button type="button" class="g-member" data-uid="' + esc(m.uid) + '">' +
              '<span class="g-mface">' + esc(String(m.name).slice(0, 1)) + '</span>' +
              '<span class="g-mname">' + esc(m.name) + '</span></button>';
          }).join('') + '</div>'
        : '<p class="g-hint">' + esc(t('Nobody else has an account here yet.')) + '</p>') +
      '<div class="g-lobby">' +
        (many ? '<button type="button" class="g-btn primary" id="gSend" disabled>' +
          esc(t('Send the invites')) + '</button>' : '') +
        '<button type="button" class="g-btn" id="gNew">' + esc(t('Invite with a link in the room instead')) + '</button>' +
        (last ? '<button type="button" class="g-btn" id="gResume">' + esc(t('Open my last game')) + '</button>' : '') +
      '</div>' +
      '<div id="gLive"></div>');
    var n = h.querySelector('#gNew');
    if (n) n.addEventListener('click', function () { create(g, [], want); });
    var send = h.querySelector('#gSend');
    function syncSend() {
      if (!send) return;
      send.disabled = picks.length === 0;
      send.textContent = picks.length
        ? t('Send the invites') + ' (' + picks.length + '/' + (want - 1) + ')'
        : t('Send the invites');
    }
    if (send) send.addEventListener('click', function () {
      create(g, picks.slice(), want);
    });
    h.querySelectorAll('.g-member').forEach(function (b) {
      b.addEventListener('click', function () {
        var uid2 = b.getAttribute('data-uid');
        var who = list.filter(function (m) { return m.uid === uid2; })[0];
        if (!many) return create(g, who ? [who] : [], want);
        var at = picks.map(function (m) { return m.uid; }).indexOf(uid2);
        if (at !== -1) { picks.splice(at, 1); b.classList.remove('on'); }
        else if (picks.length < want - 1) { picks.push(who); b.classList.add('on'); }
        syncSend();
      });
    });
    syncSend();
    var r = h.querySelector('#gResume');
    if (r) r.addEventListener('click', function () { open(g, last); });
    if (last) {
      /* a game the other side already left still opens; it just shows as done */
      var stop = watch(['games', last], function (doc) {
        if (!doc) { try { localStorage.removeItem(lastKey); } catch (e) {} return; }
        var box = h.querySelector('#gLive');
        if (!box) return;
        box.innerHTML = '<p class="g-hint">' + esc(t('Your last game')) + ': ' +
          esc(t(nameOf(doc, doc.hostUid))) + ' - ' + esc(t(doc.status)) + '</p>';
      });
      /* the lobby's own listener must go when the lobby does, or every visit
         to a game leaves another one behind */
      onClose(function () { try { stop(); } catch (e) {} });
    }
  }

  function create(g, invitees, seats) {
    var id = newId();
    var want = seats || 2;
    /* the seat count is state, not a new field on the document: the rules
       only accept the keys they already know */
    var state = Object.assign({}, initialState(g.id));
    if (want > 2) state.seats = want;
    var doc = {
      kind: g.id,
      hostUid: uid(),
      players: [{ uid: uid(), name: myName() }],
      turn: uid(),
      status: 'waiting',
      state: state,
      createdAt: Date.now(),
      updatedAt: Date.now()
    };
    save(['games', id], doc).then(function () {
      try { localStorage.setItem('nokveth.game.' + g.id, id); } catch (e) {}
      (invitees || []).forEach(function (who) { sendInvite(g, id, who); });
      open(g, id, invitees || []);
    }).catch(function () {});
  }

  /* the invite is a private message to the person who was picked: the same
     door every other private message goes through */
  function sendInvite(g, id, invitee) {
    var b = bridge();
    var text = inviteText(g, id, invitee);
    if (invitee && b.inviteTo) {
      b.inviteTo(invitee.uid, invitee.name, text).catch(function () {
        toast(t('The invite could not be sent.'));
      });
      return;
    }
    if (b.invite) b.invite(text);
  }

  function open(g, id, invitees) {
    teardown();
    current = { g: g, id: id, invitees: invitees || [] };
    var h = frame(t(g.name), '<div class="g-online" id="gBoard"><p class="g-hint">' + esc(t('Loading')) + '</p></div>');
    unsub = watch(['games', id], function (doc) {
      var box = h.querySelector('#gBoard');
      if (!box) return;
      if (!doc) {
        box.innerHTML = '<p class="g-hint">' + esc(t('That game is gone.')) + '</p>';
        return;
      }
      paint(box, g, id, doc);
    });
  }

  function paint(box, g, id, doc) {
    latest = { id: id, doc: doc };
    var players = Array.isArray(doc.players) ? doc.players : [];
    doc = Object.assign({}, doc, { players: players });
    var iAmIn = players.some(function (p) { return p.uid === uid(); });
    var other = otherOf(doc);
    var mine = doc.turn === uid();

    if (doc.status === 'waiting') {
      var host = players[0] || { uid: '', name: '?' };
      var iAmHost = host.uid === uid();
      var want = seatsOfDoc(doc);
      var invited = (current && current.invitees) || [];
      var pending = invited.filter(function (p) {
        return !players.some(function (q) { return q.uid === p.uid; });
      });
      var names = pending.map(function (p) { return p.name; }).join(' و ');
      var roster = players.map(function (p) {
        return '<span class="g-seat' + (p.uid === uid() ? ' me' : '') + '">' + esc(t(p.name)) + '</span>';
      }).join('');
      for (var seat = players.length; seat < want; seat++) {
        roster += '<span class="g-seat empty">' + esc(t('Empty seat')) + '</span>';
      }
      box.innerHTML =
        '<div class="g-wait">' +
          (iAmIn
            ? '<p>' + esc(names ? tr('Waiting for') + ' ' + names + ' ' + tr('to accept.') : t('Waiting for a friend to join.')) + '</p>'
            : '<p class="g-invited">' + esc(tr('invited you to') + ' ' + t(g.name)) + '</p>' +
              '<p>' + esc(t(host.name)) + '</p>') +
          '<div class="g-seats">' + roster + '</div>' +
          (want > 2 ? '<p class="g-code">' + esc(players.length + ' / ' + want) + '</p>' : '') +
          '<p class="g-code">#' + esc(id) + '</p>' +
          '<div class="g-row">' +
            (iAmIn
              ? (iAmHost && players.length >= 2 && players.length < want
                  ? '<button type="button" class="g-btn primary" id="gStart">' + esc(t('Start with whoever is here')) + '</button>' : '') +
                '<button type="button" class="g-btn' + (iAmHost && players.length >= 2 && players.length < want ? '' : ' primary') + '" id="gInvite">' + esc(t('Send the invite again')) + '</button>' +
                '<button type="button" class="g-btn" id="gToCpu">' + esc(t('Play against the computer')) + '</button>'
              : '<button type="button" class="g-btn primary big" id="gJoin">' + esc(tr('Accept and play')) + '</button>' +
                '<button type="button" class="g-btn" id="gLeave">' + esc(tr('Not now')) + '</button>') +
          '</div>' +
        '</div>';
      var start = box.querySelector('#gStart');
      if (start) start.addEventListener('click', function () {
        save(['games', id], { status: 'playing', updatedAt: Date.now() }, true).catch(function () {});
      });
      var inv = box.querySelector('#gInvite');
      if (inv) inv.addEventListener('click', function () {
        var targets = pending.length ? pending : invited;
        if (!targets.length) return toast(t('Share the link in the room instead.'));
        targets.forEach(function (who) { sendInvite(g, id, who); });
        toast(t('Invite sent again.'));
      });
      var cpu = box.querySelector('#gToCpu');
      if (cpu) cpu.addEventListener('click', function () {
        close();
        openComputer(g, { state: doc.state });
      });
      var leave = box.querySelector('#gLeave');
      if (leave) leave.addEventListener('click', function () { close(); });
      var j = box.querySelector('#gJoin');
      if (j) j.addEventListener('click', function () {
        if ((doc.players || []).length >= seatsOfDoc(doc)) { toast(t('This table is full.')); return; }
        var players = (doc.players || []).concat([{ uid: uid(), name: myName() }]);
        /* players, status, updatedAt: the only three keys a seat may write.
           The turn is already the host's, and the host opens the first round
           from its own clock. */
        var fields = {
          players: players,
          status: players.length >= seatsOfDoc(doc) ? 'playing' : 'waiting',
          updatedAt: Date.now()
        };
        save(['games', id], fields, true).then(function () {
          try { localStorage.setItem('nokveth.game.' + g.id, id); } catch (e) {}
        });
      });
      return;
    }

    var head =
      '<div class="g-versus">' +
        '<span class="' + (doc.turn === doc.players[0].uid ? 'on' : '') + '">' + esc(t(doc.players[0].name)) + '</span>' +
        '<span class="g-vs">' + esc(t('versus')) + '</span>' +
        '<span class="' + (doc.players[1] && doc.turn === doc.players[1].uid ? 'on' : '') + '">' +
          esc(doc.players[1] ? t(doc.players[1].name) : t('waiting')) + '</span>' +
      '</div>';

    var turnLine = TURN[g.id] ? TURN[g.id](doc) : (doc.status === 'done'
      ? '<p class="g-turn done">' + esc(tr('Winner') + ': ' + (doc.winner ? t(doc.winner) : tr('Draw'))) + '</p>'
      : '<p class="g-turn">' + (mine ? esc(tr('Your turn')) : esc(tr('Waiting for') + ' ' + t(nameOf(doc, doc.turn)))) + '</p>');

    var body = BOARDS[g.id](doc, id, mine);
    var escape = (doc.status === 'playing' && doc.players[0] && doc.players[0].uid === uid())
      ? '<div class="g-escape"><button type="button" class="g-btn small" id="gToCpu">' +
        esc(t('Play against the computer')) + '</button></div>' : '';
    box.innerHTML = head + turnLine + body + escape;
    wire(g, id, doc, box, mine);
    var swap = box.querySelector('#gToCpu');
    if (swap) swap.addEventListener('click', function () {
      close();
      openComputer(g, { state: doc.state, turn: doc.turn });
    });
  }

  function move(g, id, doc, patch, extra) {
    if (doc.turn !== uid()) { toast(t('It is not your turn yet.')); return; }
    var next = Object.assign({ state: patch, turn: otherUid(doc), updatedAt: Date.now() }, extra || {});
    save(['games', id], next, true).catch(function () {});
  }
  function otherUid(doc) {
    var o = otherOf(doc);
    return o ? o.uid : doc.hostUid;
  }

  /* ---------- per-game state ---------- */
  function initialState(kind) {
    if (kind === 'tictactoe') return { board: new Array(9).fill('') };
    if (kind === 'connect4') return { board: new Array(42).fill(''), last: -1 };
    if (kind === 'memory') {
      var deck = [];
      for (var p = 1; p <= 8; p++) { deck.push(p); deck.push(p); }
      deck.sort(function () { return Math.random() - 0.5; });
      return { deck: deck, open: [], taken: [], scores: {} };
    }
    if (kind === 'rps') return { picks: {}, rounds: [] };
    if (kind === 'rpslive') return { round: 0, endsAt: 0, picks: {}, scores: {}, rounds: [], last: null };
    if (kind === 'domino') return { deck: [], hands: {}, chain: [], passed: [], last: null, scores: {}, dealt: 0 };
    if (kind === 'cards') return { deck: [], hands: {}, discard: [], suit: '', last: null, scores: {}, dealt: 0 };
    return {};
  }

  var LINES = [[0, 1, 2], [3, 4, 5], [6, 7, 8], [0, 3, 6], [1, 4, 7], [2, 5, 8], [0, 4, 8], [2, 4, 6]];

  var BOARDS = {
    tictactoe: function (doc, id, mine) {
      var s = doc.state || {};
      /* the board is written by whoever's turn it is: a string where a list
         belongs must not throw in the middle of a render */
      var board = Array.isArray(s.board) ? s.board : [];
      var marks = {};
      marks[doc.players[0].uid] = 'X';
      if (doc.players[1]) marks[doc.players[1].uid] = 'O';
      var html = '<div class="g-ttt" role="grid" aria-label="' + esc(t('Board')) + '">';
      for (var i = 0; i < 9; i++) {
        var v = board[i] || '';
        /* the board comes from the other player's document: only a real mark
           may become a class name, and the label is escaped like any text */
        var mark = /^[xo]$/i.test(String(v)) ? String(v).toLowerCase() : '';
        html += '<button type="button" class="g-tcell' + (mark ? ' ' + mark : '') + '" data-i="' + i + '"' +
          ' aria-label="' + esc(t('Square')) + ' ' + (i + 1) + (mark ? ': ' + mark.toUpperCase() : '') + '"' +
          (v || doc.status === 'done' || !mine ? ' disabled' : '') + '>' + esc(v) + '</button>';
      }
      return html + '</div>';
    },
    connect4: function (doc, id, mine) {
      var s = doc.state || {};
      var board = Array.isArray(s.board) ? s.board : [];
      var html = '<div class="g-c4" role="grid" aria-label="' + esc(t('Board')) + '">';
      for (var r = 0; r < 6; r++) {
        for (var c = 0; c < 7; c++) {
          var v = board[r * 7 + c] || '';
          var owner = /^[12]$/.test(String(v)) ? String(v) : '';
          html += '<span class="g-c4cell' + (owner ? ' p' + owner : '') + '"></span>';
        }
      }
      html += '</div><div class="g-c4drop">';
      for (var col = 0; col < 7; col++) {
        html += '<button type="button" class="g-btn small" data-col="' + col + '"' +
          (doc.status === 'done' || !mine ? ' disabled' : '') + ' aria-label="' +
          esc(t('Drop in column')) + ' ' + (col + 1) + '">' + (col + 1) + '</button>';
      }
      return html + '</div>';
    },
    memory: function (doc, id, mine) {
      var s = doc.state || {};
      var deck = Array.isArray(s.deck) ? s.deck : [];
      var open = Array.isArray(s.open) ? s.open : [];
      var taken = Array.isArray(s.taken) ? s.taken : [];
      var scores = (s.scores && typeof s.scores === 'object') ? s.scores : {};
      var html = '<div class="g-mem" role="grid" aria-label="' + esc(t('Cards')) + '">';
      deck.forEach(function (card, i) {
        var shown = taken.indexOf(i) !== -1 || open.indexOf(i) !== -1;
        html += '<button type="button" class="g-mcard' + (shown ? ' up' : '') + '" data-card="' + i + '"' +
          (shown || open.length >= 2 || doc.status === 'done' ? ' disabled' : '') + ' aria-label="' +
          esc(shown ? t('Card') + ' ' + card : t('Hidden card')) + '">' + (shown ? esc(card) : '?') + '</button>';
      });
      html += '</div><p class="g-scores">';
      (doc.players || []).forEach(function (p) {
        var score = Number(scores[p.uid]) || 0;
        html += '<span>' + esc(t(p.name)) + ': <b>' + score + '</b></span>';
      });
      return html + '</p>';
    },
    rps: function (doc, id, mine) {
      var s = doc.state || { picks: {}, rounds: [] };
      var pick = s.picks[uid()] || '';
      var both = s.picks[doc.players[0].uid] && doc.players[1] && s.picks[doc.players[1].uid];
      /* the rules let only the account that holds the turn write to a game in
         play, so a pick has to be handed on: each pick passes the turn to the
         other player, and the round is opened by whoever holds it last */
      var myTurn = !doc.turn || doc.turn === uid();
      var html = '<div class="g-rps">';
      ['rock', 'paper', 'scissors'].forEach(function (k) {
        html += '<button type="button" class="g-rpsbtn' + (pick === k ? ' on' : '') + '" data-pick="' + k + '"' +
          (both || pick || !myTurn || doc.status === 'done' ? ' disabled' : '') + ' aria-label="' + esc(t(k)) + '">' +
          ({ rock: '✊', paper: '✋', scissors: '✌️' })[k] + '<span>' + esc(t(k)) + '</span></button>';
      });
      var sayRps = both ? t('Both picked. Open the round.')
        : pick ? t('You picked') + ' ' + t(pick)
        : myTurn ? '' : t('Waiting for') + ' ' + t(nameOf(doc, doc.turn));
      html += '</div><p class="g-say">' + esc(sayRps) + '</p>';
      var mineWins = 0, theirs = 0;
      (s.rounds || []).forEach(function (r) {
        if (r.winner === uid()) mineWins++;
        else if (r.winner) theirs++;
      });
      html += '<p class="g-scores"><span>' + esc(t('You')) + ': <b>' + mineWins + '</b></span>' +
        '<span>' + esc(t(nameOf(doc, otherUid(doc)))) + ': <b>' + theirs + '</b></span></p>';
      if (both && myTurn) html += '<button type="button" class="g-btn primary" id="gReveal">' + esc(t('Reveal')) + '</button>';
      return html;
    },
    domino: function (doc, id, mine) {
      var st = doc.state || {};
      var chain = Array.isArray(st.chain) ? st.chain : [];
      var hands = st.hands || {};
      var myHand = Array.isArray(hands[uid()]) ? hands[uid()] : [];
      var players = doc.players || [];
      var deck = Array.isArray(st.deck) ? st.deck : [];
      var html = '<div class="g-chain">' + (chain.length
        ? chain.map(function (tile) { return domHtml(tile[0], tile[1], 'chain'); }).join('')
        : '<span class="g-hint">' + esc(t('Play any tile to start')) + '</span>') + '</div>';
      var counts = players.filter(function (p) { return p.uid !== uid(); }).map(function (p) {
        return t(p.name) + ': ' + (Array.isArray(hands[p.uid]) ? hands[p.uid].length : 0);
      }).join(' · ');
      html += '<p class="g-say">' + esc(tr('Your tiles') + ': ' + myHand.length +
        (counts ? ' · ' + counts : '') + ' · ' + tr('Boneyard') + ': ' + deck.length) + '</p>';
      html += '<div class="g-hand">' + myHand.map(function (tile, i) {
        var ok = mine && fitsTile(chain, tile).length > 0;
        return domHtml(tile[0], tile[1], ok ? 'playable' : '', 'data-t="' + i + '"');
      }).join('') + '</div>';
      if (mine && doc.status === 'playing') {
        var canPlay = myHand.some(function (tile) { return fitsTile(chain, tile).length > 0; });
        if (!canPlay && deck.length) {
          html += '<button type="button" class="g-btn primary" id="gDraw">' + esc(t('Draw a tile')) + '</button>';
        } else if (!canPlay && !deck.length) {
          html += '<button type="button" class="g-btn" id="gPass">' + esc(t('Pass')) + '</button>';
        }
      }
      return html;
    },
    cards: function (doc, id, mine) {
      var st = doc.state || {};
      var hands = st.hands || {};
      var myHand = Array.isArray(hands[uid()]) ? hands[uid()] : [];
      var players = doc.players || [];
      var deck = Array.isArray(st.deck) ? st.deck : [];
      var pile = Array.isArray(st.discard) ? st.discard : [];
      var top = pile.length ? pile[pile.length - 1] : '';
      var html = '<div class="g-table">' +
        '<span class="g-pile">' + (top ? '<b class="' + (cardRed(top) ? 'red' : '') + '">' + esc(top) + '</b>' : '—') + '</span>' +
        '<span class="g-pile back">' + deck.length + '</span>' +
        '</div>';
      var counts = players.filter(function (p) { return p.uid !== uid(); }).map(function (p) {
        return t(p.name) + ': ' + (Array.isArray(hands[p.uid]) ? hands[p.uid].length : 0);
      }).join(' · ');
      html += '<p class="g-say">' + esc(tr('Your cards') + ': ' + myHand.length + (counts ? ' · ' + counts : '')) + '</p>';
      html += '<div class="g-hand">' + myHand.map(function (card, i) {
        var ok = mine && fitsCard(top, card);
        return '<button type="button" class="g-play' + (cardRed(card) ? ' red' : '') + (ok ? ' playable' : '') +
          '" data-c="' + i + '">' + esc(card) + '</button>';
      }).join('') + '</div>';
      if (mine && doc.status === 'playing') {
        var canPlay = myHand.some(function (card) { return fitsCard(top, card); });
        if (!canPlay && deck.length) html += '<button type="button" class="g-btn primary" id="gTake">' + esc(t('Take a card')) + '</button>';
      }
      return html;
    },
    /* the live game: one round at a time, both picks hidden until the round
       closes. Everything it needs lives inside state, the way the rules ask */
    rpslive: function (doc, id, mine) {
      var st = doc.state || {};
      var picks = (st.picks && typeof st.picks === 'object') ? st.picks : {};
      var players = Array.isArray(doc.players) ? doc.players : [];
      var myUid = uid();
      var myPick = picks[myUid] || '';
      var round = Number(st.round) || 0;
      var myTurn = doc.turn === myUid;
      var last = st.last && st.last.round ? st.last : null;
      var html = '<div class="g-live">' +
        '<div class="g-livebar"><i id="gLiveBar"></i></div>' +
        '<p class="g-liveleft" id="gLiveLeft"></p>' +
        '<div class="g-rps">';
      ['rock', 'paper', 'scissors'].forEach(function (k) {
        html += '<button type="button" class="g-rpsbtn' + (myPick === k ? ' on' : '') + '" data-pick="' + k + '"' +
          (myPick || doc.status !== 'playing' || !round || !myTurn ? ' disabled' : '') + ' aria-label="' + esc(t(k)) + '">' +
          ({ rock: '✊', paper: '✋', scissors: '✌️' })[k] + '<span>' + esc(t(k)) + '</span></button>';
      });
      html += '</div><p class="g-say">' +
        (myPick ? esc(tr('You picked') + ' ' + tr(myPick) + ' — ' + tr('waiting for the other side'))
          : myTurn ? esc(tr('Pick before the time runs out'))
            : esc(tr('Waiting for') + ' ' + t(nameOf(doc, doc.turn)) + ' ' + tr('to pick'))) + '</p>';
      if (last && (!round || last.round <= round)) {
        var who = last.winner ? t(nameOf(doc, last.winner)) : '';
        html += '<p class="g-last">' + esc(tr('Round') + ' ' + last.round + ': ' +
          (last.a ? tr(last.a) : '—') + ' / ' + (last.b ? tr(last.b) : '—') + ' — ' +
          (who ? tr('Winner') + ': ' + who : tr('Draw'))) + '</p>';
      }
      return html + '</div>';
    }
  };

  function wire(g, id, doc, box, mine) {
    if (g.id === 'tictactoe') {
      box.querySelectorAll('.g-tcell').forEach(function (b) {
        b.addEventListener('click', function () {
          var i = +b.getAttribute('data-i');
          var s = doc.state || { board: [] };
          if (s.board[i]) return;
          var board = s.board.slice();
          var marks = {};
          marks[doc.players[0].uid] = 'X';
          if (doc.players[1]) marks[doc.players[1].uid] = 'O';
          board[i] = marks[uid()];
          var win = null;
          LINES.forEach(function (l) {
            if (board[l[0]] && board[l[0]] === board[l[1]] && board[l[1]] === board[l[2]]) win = board[l[0]];
          });
          var full = board.every(function (v) { return v; });
          var patch = { board: board };
          if (win || full) {
            save(['games', id], {
              state: patch,
              status: 'done',
              winner: win ? nameOf(doc, uid()) : '',
              updatedAt: Date.now()
            }, true).catch(function () {});
          } else move(g, id, doc, patch);
        });
      });
    }
    if (g.id === 'connect4') {
      box.querySelectorAll('[data-col]').forEach(function (b) {
        b.addEventListener('click', function () {
          var col = +b.getAttribute('data-col');
          var s = doc.state || { board: [] };
          var board = s.board.slice();
          var row = -1;
          for (var r = 5; r >= 0; r--) if (!board[r * 7 + col]) { row = r; break; }
          if (row < 0) { toast(t('That column is full.')); return; }
          board[row * 7 + col] = doc.players[0].uid === uid() ? '1' : '2';
          var win = c4win(board, row, col, board[row * 7 + col]);
          var full = board.every(function (v) { return v; });
          if (win || full) {
            save(['games', id], {
              state: { board: board, last: row * 7 + col },
              status: 'done',
              winner: win ? nameOf(doc, uid()) : '',
              updatedAt: Date.now()
            }, true).catch(function () {});
          } else move(g, id, doc, { board: board, last: row * 7 + col });
        });
      });
    }
    if (g.id === 'memory') {
      box.querySelectorAll('.g-mcard').forEach(function (b) {
        b.addEventListener('click', function () {
          var s = doc.state;
          if (!s || !Array.isArray(s.open) || s.open.length >= 2) return;
          if (doc.turn !== uid()) { toast(t('It is not your turn yet.')); return; }
          var i = +b.getAttribute('data-card');
          if (s.taken.indexOf(i) !== -1 || s.open.indexOf(i) !== -1) return;
          var open = s.open.concat([i]);
          if (open.length < 2) {
            save(['games', id], {
              state: Object.assign({}, s, { open: open, flipper: uid() }),
              updatedAt: Date.now()
            }, true).catch(function () {});
            return;
          }
          /* both cards are written first and scored a moment later, so the
             other player's screen shows them too */
          save(['games', id], {
            state: Object.assign({}, s, { open: open, flipper: uid(), revealUntil: Date.now() + 1100 }),
            updatedAt: Date.now()
          }, true).catch(function () {});
          scheduleMemory(id, 1100);
        });
      });
      scheduleMemory(id, 0);
    }
    if (g.id === 'cards') {
      var cst = doc.state || {};
      if (doc.status === 'playing' && !cst.dealt && doc.players[0] && doc.players[0].uid === uid()) {
        var cdeck = [];
        SUITS.forEach(function (su) { RANKS.forEach(function (rk) { cdeck.push(rk + su); }); });
        for (var ci = cdeck.length - 1; ci > 0; ci--) {
          var cj = Math.floor(Math.random() * (ci + 1));
          var ct = cdeck[ci]; cdeck[ci] = cdeck[cj]; cdeck[cj] = ct;
        }
        var chands = {}, cleft = cdeck.slice();
        doc.players.forEach(function (p) { chands[p.uid] = cleft.splice(0, 7); });
        save(['games', id], {
          state: Object.assign({}, cst, { deck: cleft, hands: chands, discard: [cleft.pop()], dealt: 1 }),
          updatedAt: Date.now()
        }, true).catch(function () {});
        return;
      }
      box.querySelectorAll('[data-c]').forEach(function (b) {
        b.addEventListener('click', function () {
          var doc2 = latest.id === id ? latest.doc : doc;
          var st2 = doc2.state || {};
          if (doc2.status !== 'playing') return;
          if (doc2.turn !== uid()) { toast(t('It is not your turn yet.')); return; }
          var hand = (st2.hands || {})[uid()] || [];
          var at = +b.getAttribute('data-c');
          var card = hand[at];
          if (!card) return;
          var pile = (st2.discard || []).slice();
          var top = pile.length ? pile[pile.length - 1] : '';
          if (!fitsCard(top, card)) { toast(t('That card does not match.')); return; }
          pile.push(card);
          var hands = Object.assign({}, st2.hands);
          hands[uid()] = hand.filter(function (x, k) { return k !== at; });
          var out = {
            state: Object.assign({}, st2, { discard: pile, hands: hands, last: { uid: uid(), card: card } }),
            turn: nextUid(doc2),
            updatedAt: Date.now()
          };
          if (!hands[uid()].length) { out.status = 'done'; out.winner = myName(); }
          save(['games', id], out, true).catch(function () {});
        });
      });
      var takeBtn = box.querySelector('#gTake');
      if (takeBtn) takeBtn.addEventListener('click', function () {
        var doc2 = latest.id === id ? latest.doc : doc;
        var st2 = doc2.state || {};
        if (doc2.turn !== uid()) { toast(t('It is not your turn yet.')); return; }
        var deck2 = (st2.deck || []).slice();
        if (!deck2.length) return;
        var got = deck2.pop();
        var hands = Object.assign({}, st2.hands);
        hands[uid()] = (hands[uid()] || []).concat([got]);
        save(['games', id], {
          state: Object.assign({}, st2, { deck: deck2, hands: hands }),
          updatedAt: Date.now()
        }, true).catch(function () {});
      });
    }
    if (g.id === 'domino') {
      var dst = doc.state || {};
      /* the host deals once, as soon as the last seat sits down */
      if (doc.status === 'playing' && !dst.dealt && doc.players[0] && doc.players[0].uid === uid()) {
        var deck = [], da, db;
        for (da = 0; da <= 6; da++) for (db = da; db <= 6; db++) deck.push([da, db]);
        for (var di = deck.length - 1; di > 0; di--) {
          var dj = Math.floor(Math.random() * (di + 1));
          var dt = deck[di]; deck[di] = deck[dj]; deck[dj] = dt;
        }
        var each = doc.players.length > 2 ? 5 : 7;
        var dhands = {}, left = deck.slice();
        doc.players.forEach(function (p) { dhands[p.uid] = left.splice(0, each); });
        save(['games', id], {
          state: Object.assign({}, dst, { deck: left, hands: dhands, chain: [], passed: [], dealt: 1 }),
          updatedAt: Date.now()
        }, true).catch(function () {});
        return;
      }
      box.querySelectorAll('[data-t]').forEach(function (b) {
        b.addEventListener('click', function () {
          var doc2 = latest.id === id ? latest.doc : doc;
          var st2 = doc2.state || {};
          if (doc2.status !== 'playing') return;
          if (doc2.turn !== uid()) { toast(t('It is not your turn yet.')); return; }
          var hand = (st2.hands || {})[uid()] || [];
          var at = +b.getAttribute('data-t');
          var tile = hand[at];
          if (!tile) return;
          var fits = fitsTile(st2.chain || [], tile);
          if (!fits.length) { toast(t('That tile does not fit.')); return; }
          var chain = (st2.chain || []).slice();
          if (!chain.length) {
            chain.push([tile[0], tile[1]]);
          } else {
            var ends = chainEnds(chain);
            if (fits.indexOf('left') !== -1) chain.unshift(tile[0] === ends[0] ? [tile[1], tile[0]] : [tile[0], tile[1]]);
            else chain.push(tile[1] === ends[1] ? [tile[0], tile[1]] : [tile[1], tile[0]]);
          }
          var hands = Object.assign({}, st2.hands);
          hands[uid()] = hand.filter(function (x, k) { return k !== at; });
          var out = {
            state: Object.assign({}, st2, { chain: chain, hands: hands, passed: [], last: { uid: uid(), tile: tile } }),
            turn: nextUid(doc2),
            updatedAt: Date.now()
          };
          if (!hands[uid()].length) { out.status = 'done'; out.winner = myName(); }
          save(['games', id], out, true).catch(function () {});
        });
      });
      var drawBtn = box.querySelector('#gDraw');
      if (drawBtn) drawBtn.addEventListener('click', function () {
        var doc2 = latest.id === id ? latest.doc : doc;
        var st2 = doc2.state || {};
        if (doc2.turn !== uid()) { toast(t('It is not your turn yet.')); return; }
        var deck2 = (st2.deck || []).slice();
        if (!deck2.length) return;
        var got = deck2.pop();
        var hands = Object.assign({}, st2.hands);
        hands[uid()] = (hands[uid()] || []).concat([got]);
        save(['games', id], {
          state: Object.assign({}, st2, { deck: deck2, hands: hands }),
          updatedAt: Date.now()
        }, true).catch(function () {});
      });
      var passBtn = box.querySelector('#gPass');
      if (passBtn) passBtn.addEventListener('click', function () {
        var doc2 = latest.id === id ? latest.doc : doc;
        var st2 = doc2.state || {};
        if (doc2.turn !== uid()) { toast(t('It is not your turn yet.')); return; }
        var passed = (Array.isArray(st2.passed) ? st2.passed : []).concat([uid()]);
        var players2 = doc2.players || [];
        var out = {
          state: Object.assign({}, st2, { passed: passed }),
          turn: nextUid(doc2),
          updatedAt: Date.now()
        };
        if (passed.length >= players2.length) {
          var hands2 = st2.hands || {};
          var best = players2.slice().sort(function (x, y) {
            return handPips(hands2[x.uid]) - handPips(hands2[y.uid]);
          })[0];
          out.status = 'done';
          out.winner = best ? best.name : '';
        }
        save(['games', id], out, true).catch(function () {});
      });
    }
    if (g.id === 'rpslive') {
      box.querySelectorAll('[data-pick]').forEach(function (b) {
        b.addEventListener('click', function () {
          var doc2 = latest.id === id ? latest.doc : doc;
          var st2 = (doc2 && doc2.state) || {};
          if (!doc2 || doc2.status !== 'playing' || !st2.round) return;
          if ((st2.picks || {})[uid()]) return;
          /* only the player holding the turn may write, so the pick carries
             the turn to the other side with it */
          if (doc2.turn !== uid()) { toast(t('It is not your turn yet.')); return; }
          var other = otherOf(doc2);
          var fields = { updatedAt: Date.now() };
          fields['state.picks.' + uid()] = b.getAttribute('data-pick');
          if (other) fields.turn = other.uid;
          patch(['games', id], fields).catch(function () {});
        });
      });
      startLiveTick(id);
    }
    if (g.id === 'rps') {
      box.querySelectorAll('[data-pick]').forEach(function (b) {
        b.addEventListener('click', function () {
          var s = doc.state || { picks: {}, rounds: [] };
          var picks = Object.assign({}, s.picks, { });
          picks[uid()] = b.getAttribute('data-pick');
          /* the turn moves with the pick: the rules only let the holder of the
             turn write, and a round where both pick at once would otherwise
             leave the other side unable to answer at all */
          var next = otherUid(doc);
          save(['games', id], { state: Object.assign({}, s, { picks: picks }), turn: next || doc.turn, updatedAt: Date.now() }, true).catch(function () {});
        });
      });
      var rev = box.querySelector('#gReveal');
      if (rev) rev.addEventListener('click', function () {
        var s = doc.state || {};
        var picks = s.picks || {};
        var a = picks[doc.players[0].uid], bb = doc.players[1] ? picks[doc.players[1].uid] : null;
        if (!a || !bb) return;
        var winner = a === bb ? '' : (beats(a, bb) ? doc.players[0].uid : doc.players[1].uid);
        var rounds = (Array.isArray(s.rounds) ? s.rounds : []).concat([{ a: a, b: bb, winner: winner }]).slice(-50);
        var tally = { a: 0, b: 0 };
        rounds.forEach(function (r) {
          if (r.winner === doc.players[0].uid) tally.a++;
          else if (r.winner === doc.players[1].uid) tally.b++;
        });
        /* best of five ends at three; the 50-round ceiling is the rules' own
           limit, so a stalled series can never grow past it */
        var done = tally.a >= 3 || tally.b >= 3 || rounds.length >= 50;
        /* the other side opens the next round, so the first pick alternates
           instead of always landing on the host */
        var opensNext = otherUid(doc);
        save(['games', id], {
          state: { picks: {}, rounds: rounds },
          turn: opensNext || doc.turn,
          status: done ? 'done' : 'playing',
          winner: done ? (tally.a >= 3 ? doc.players[0].name : doc.players[1].name) : '',
          updatedAt: Date.now()
        }, true).catch(function () {});
      });
    }
  }

  /* ---------- the one timed step in the games: turning two cards back ---------- */
  function scheduleMemory(id, extra) {
    clearTimeout(memTimer);
    memTimer = null;
    var doc = latest.id === id ? latest.doc : null;
    if (!doc) return;
    var s = doc.state || {};
    if (!Array.isArray(s.open) || s.open.length !== 2) return;
    var mine = s.flipper === uid();
    var wait = Math.max(0, (Number(s.revealUntil) || 0) - Date.now());
    memTimer = setTimeout(function () { memoryResolve(id); }, wait + (mine ? 60 : (extra || 0) + 900));
  }

  function memoryResolve(id) {
    var doc = latest.id === id ? latest.doc : null;
    if (!doc) return;
    var s = doc.state || {};
    if (!Array.isArray(s.open) || s.open.length !== 2) return;
    if (Date.now() < (Number(s.revealUntil) || 0)) { scheduleMemory(id, 200); return; }
    var a = s.open[0], c = s.open[1];
    var deck = Array.isArray(s.deck) ? s.deck : [];
    var hit = deck[a] === deck[c];
    var taken = hit ? s.taken.concat([a, c]) : s.taken;
    var scores = Object.assign({}, s.scores);
    if (hit) scores[s.flipper] = (scores[s.flipper] || 0) + 1;
    /* the turn goes to whoever did not flip: taking it from "not me" gave it
       straight back to the flipper whenever the flipper was the computer */
    var flipper = s.flipper || '';
    var rest = (doc.players || []).filter(function (p) { return p.uid !== flipper; })[0];
    var next = {
      state: Object.assign({}, s, { open: [], taken: taken, scores: scores, revealUntil: 0, flipper: '' }),
      turn: hit ? flipper : (rest ? rest.uid : otherUid(doc)),
      updatedAt: Date.now()
    };
    if (taken.length >= deck.length) {
      var best = Object.keys(scores).sort(function (x, y) { return scores[y] - scores[x]; })[0];
      next.status = 'done';
      next.winner = best ? nameOf(doc, best) : '';
    }
    save(['games', id], next, true).catch(function () {});
  }

  /* ---------- the live game's clock ---------- */
  function startLiveTick(id) {
    clearInterval(liveTimer);
    liveTimer = setInterval(function () {
      var doc = latest.id === id ? latest.doc : null;
      if (!doc || doc.kind !== 'rpslive') return;
      var players = Array.isArray(doc.players) ? doc.players : [];
      var host = players[0];
      var st = doc.state || {};
      var picks = st.picks || {};
      var left = Math.max(0, (Number(st.endsAt) || 0) - Date.now());
      var bar = document.getElementById('gLiveBar');
      var label = document.getElementById('gLiveLeft');
      if (bar) bar.style.width = (left / LIVE_MS) * 100 + '%';
      if (label) {
        label.textContent = doc.status === 'done' ? '' :
          doc.status === 'waiting' ? tr('Waiting for a friend to join.') :
            !st.round ? tr('Starting…') :
              tr('Round') + ' ' + st.round + ' · ' + Math.ceil(left / 1000) + 's';
      }
      if (doc.status !== 'playing') return;
      if (!host || host.uid !== uid()) { /* the opener is still the host */ }
      /* the opener starts the clock, and the player holding the turn closes
         the round: both are writes the rules allow that one player to make */
      if (!st.round) {
        if (uid() !== doc.turn) return;
        save(['games', id], {
          state: { round: 1, endsAt: Date.now() + LIVE_MS, picks: {}, scores: {}, rounds: [], last: null },
          updatedAt: Date.now()
        }, true).catch(function () {});
        return;
      }
      if (uid() !== doc.turn) return;
      var both = players.length === 2 && players.every(function (p) { return picks[p.uid]; });
      if (!both && Date.now() < (Number(st.endsAt) || 0)) return;
      if (resolvingRound === st.round) return;
      resolvingRound = st.round;
      resolveLiveRound(id, doc);
    }, 200);
    onClose(function () { clearInterval(liveTimer); liveTimer = null; });
  }

  function resolveLiveRound(id, doc) {
    var players = Array.isArray(doc.players) ? doc.players : [];
    if (players.length < 2) return;
    var st = doc.state || {};
    var picks = st.picks || {};
    var a = picks[players[0].uid] || '';
    var b = picks[players[1].uid] || '';
    var winner = '';
    if (a && b) winner = a === b ? '' : (beats(a, b) ? players[0].uid : players[1].uid);
    else if (a && !b) winner = players[0].uid;
    else if (b && !a) winner = players[1].uid;
    var scores = Object.assign({}, st.scores || {});
    if (winner) scores[winner] = (scores[winner] || 0) + 1;
    var rounds = (Array.isArray(st.rounds) ? st.rounds : [])
      .concat([{ round: st.round, a: a, b: b, winner: winner }]).slice(-50);
    var next = {
      round: Number(st.round) || 1,
      endsAt: 0,
      picks: {},
      scores: scores,
      rounds: rounds,
      last: { round: st.round, a: a, b: b, winner: winner }
    };
    var out = { state: next, turn: players[0].uid, updatedAt: Date.now() };
    if (scores[players[0].uid] >= 3 || scores[players[1].uid] >= 3) {
      out.status = 'done';
      out.winner = scores[players[0].uid] >= 3 ? players[0].name : players[1].name;
    } else {
      next.round = (Number(st.round) || 1) + 1;
      next.endsAt = Date.now() + LIVE_MS;
    }
    save(['games', id], out, true).catch(function () {});
  }

  /* ---------- the line above the board, for games that count rounds ---------- */
  var TURN = {
    cards: function (doc) {
      if (doc.status === 'done') {
        return '<p class="g-turn done">' + esc(tr('Winner') + ': ' + (doc.winner ? t(doc.winner) : tr('Draw'))) + '</p>';
      }
      return '<p class="g-turn">' + (doc.turn === uid()
        ? esc(tr('Your turn'))
        : esc(tr('Waiting for') + ' ' + t(nameOf(doc, doc.turn)))) + '</p>';
    },
    domino: function (doc) {
      if (doc.status === 'done') {
        return '<p class="g-turn done">' + esc(tr('Winner') + ': ' + (doc.winner ? t(doc.winner) : tr('Draw'))) + '</p>';
      }
      var mine = doc.turn === uid();
      return '<p class="g-turn">' + (mine ? esc(tr('Your turn')) : esc(tr('Waiting for') + ' ' + t(nameOf(doc, doc.turn)))) + '</p>';
    },
    rpslive: function (doc) {
      var players = doc.players || [];
      var a = players[0], b = players[1];
      if (doc.status === 'done') {
        return '<p class="g-turn done">' + esc(tr('Winner') + ': ' + (doc.winner || tr('Draw'))) + '</p>';
      }
      var st = doc.state || {};
      var scores = st.scores || {};
      var score = function (p) { return p ? (Number(scores[p.uid]) || 0) : 0; };
      return '<p class="g-turn">' + esc(a ? a.name : '?') + ' <b>' + score(a) + '</b> — <b>' + score(b) + '</b> ' +
        esc(b ? b.name : '?') + '</p>';
    }
  };

  /* ---------- one field inside state, without touching the rest of it ------
     The rules let a player change the state field; a shallow merge would wipe
     the other player's pick, so a pick is written as a path: state.picks.<uid> */
  function patch(parts, fields) {
    if (cpuTable && cpuPatch) return cpuPatch(parts, fields);
    return remotePatch(parts, fields);
  }
  function applyPath(obj, path, value) {
    var bits = path.split('.');
    var cur = obj;
    for (var i = 0; i < bits.length - 1; i++) {
      if (!cur[bits[i]] || typeof cur[bits[i]] !== 'object') cur[bits[i]] = {};
      cur = cur[bits[i]];
    }
    cur[bits[bits.length - 1]] = value;
  }

  /* ---------- a table against the computer ----------
     The document is the same shape the network writes and the board is drawn
     by the same renderers; only the save underneath changes. */
  var cpuTimer = null;
  var memSeen = {};
  var cpuPatch = null;

  function openComputer(g, seed) {
    teardown();
    var meUid = uid();
    var doc = {
      kind: g.id,
      hostUid: meUid,
      players: [{ uid: meUid, name: myName() }, { uid: 'cpu', name: 'Computer' }],
      turn: meUid,
      status: 'playing',
      state: seed && seed.state ? seed.state : initialState(g.id),
      createdAt: Date.now(),
      updatedAt: Date.now()
    };
    if (seed && seed.turn && seed.turn !== meUid) doc.turn = 'cpu';
    if (g.id === 'rpslive' && !(doc.state && doc.state.round)) {
      doc.state = { round: 1, endsAt: Date.now() + LIVE_MS, picks: {}, scores: {}, rounds: [], last: null };
    }
    memSeen = {};
    var h = frame(t(g.name), '<div class="g-online" id="gBoard"></div>');
    function render() {
      latest = { id: 'cpu', doc: doc };
      var box = h.querySelector('#gBoard');
      if (!box) return;
      if (g.id === 'memory') {
        var ms = doc.state || {};
        var deck = Array.isArray(ms.deck) ? ms.deck : [];
        (Array.isArray(ms.open) ? ms.open : []).forEach(function (i) { memSeen[i] = deck[i]; });
        /* there is no document listener on this table, so the reveal has to
           arm its own timer the moment the second card goes down */
        if (Array.isArray(ms.open) && ms.open.length === 2) {
          clearTimeout(memTimer);
          var wait = Math.max(0, (Number(ms.revealUntil) || 0) - Date.now());
          memTimer = setTimeout(function () { memoryResolve('cpu'); }, wait + 60);
        }
      }
      paint(box, g, 'cpu', doc);
      var cpuTurn = doc.status === 'playing' && (
        doc.turn === 'cpu' ||
        (g.id === 'rpslive' && doc.state && doc.state.round && doc.turn === 'cpu') ||
        (g.id === 'rps' && doc.state && Object.keys(doc.state.picks || {}).length > 0 && !((doc.state.picks || {}).cpu))
      );
      if (cpuTurn) {
        clearTimeout(cpuTimer);
        cpuTimer = setTimeout(function () {
          var out = CPU[g.id] ? CPU[g.id](doc) : null;
          if (!out) return;
          if (out.dot) {
            Object.keys(out.dot).forEach(function (k) { applyPath(doc, k, out.dot[k]); });
            /* a move can carry both: the pick inside state and the turn it hands over */
            Object.keys(out).forEach(function (k) { if (k !== 'dot') doc[k] = out[k]; });
          } else {
            Object.keys(out).forEach(function (k) { doc[k] = out[k]; });
          }
          render();
        }, 480);
      }
    }
    cpuTable = function (parts, data, merge) {
      Object.keys(data).forEach(function (k) {
        if (merge) applyPath(doc, k, data[k]); else doc[k] = data[k];
      });
      render();
      return Promise.resolve();
    };
    cpuPatch = function (parts, fields) {
      Object.keys(fields).forEach(function (k) { applyPath(doc, k, fields[k]); });
      render();
      return Promise.resolve();
    };
    onClose(function () {
      clearTimeout(cpuTimer);
      cpuTimer = null;
      clearTimeout(memTimer);
      cpuTable = null;
      cpuPatch = null;
    });
    render();
    return h;
  }

  /* one entry per game the computer can sit at: each returns the patch a
     person's move would have written */
  var CPU = {
    tictactoe: function (doc) {
      var st = doc.state || {};
      var board = Array.isArray(st.board) ? st.board.slice() : new Array(9).fill('');
      var cpuMark = 'O', humanMark = 'X';
      var best = -Infinity, pick = -1;
      for (var i = 0; i < 9; i++) {
        if (board[i]) continue;
        board[i] = cpuMark;
        var sc = tttScore(board, 0, false, cpuMark, humanMark);
        board[i] = '';
        if (sc > best) { best = sc; pick = i; }
      }
      if (pick < 0) return null;
      board[pick] = cpuMark;
      var w = tttWinner(board);
      var out = { state: { board: board }, updatedAt: Date.now() };
      if (w) {
        out.status = 'done';
        out.winner = w === 'draw' ? '' : nameOf(doc, 'cpu');
      } else {
        out.turn = doc.players[0].uid;
      }
      return out;
    },
    connect4: function (doc) {
      var st = doc.state || {};
      var board = Array.isArray(st.board) ? st.board.slice() : new Array(42).fill('');
      var col = c4Best(board, '2', '1', 4);
      if (col < 0) return null;
      var row = -1;
      for (var r = 5; r >= 0; r--) if (!board[r * 7 + col]) { row = r; break; }
      if (row < 0) return null;
      board[row * 7 + col] = '2';
      var win = c4win(board, row, col, '2');
      var full = board.every(Boolean);
      var out = { state: { board: board, last: row * 7 + col }, updatedAt: Date.now() };
      if (win || full) {
        out.status = 'done';
        out.winner = win ? nameOf(doc, 'cpu') : '';
      } else {
        out.turn = doc.players[0].uid;
      }
      return out;
    },
    memory: function (doc) {
      var st = doc.state || {};
      var deck = Array.isArray(st.deck) ? st.deck : [];
      var open = Array.isArray(st.open) ? st.open : [];
      var taken = Array.isArray(st.taken) ? st.taken : [];
      if (open.length === 0) {
        var first = memPick(deck, taken, [], -1);
        if (first < 0) return null;
        memSeen[first] = deck[first];
        return { state: Object.assign({}, st, { open: [first], flipper: 'cpu' }), updatedAt: Date.now() };
      }
      if (open.length === 1) {
        var second = memPick(deck, taken, open, open[0]);
        if (second < 0) return null;
        memSeen[second] = deck[second];
        return {
          state: Object.assign({}, st, { open: [open[0], second], flipper: 'cpu', revealUntil: Date.now() + 900 }),
          updatedAt: Date.now()
        };
      }
      return null;
    },
    rps: function (doc) {
      var st = doc.state || {};
      var picks = Object.assign({}, st.picks || {});
      picks.cpu = ['rock', 'paper', 'scissors'][Math.floor(Math.random() * 3)];
      return { state: Object.assign({}, st, { picks: picks }), updatedAt: Date.now() };
    },
    rpslive: function (doc) {
      var st = doc.state || {};
      if (!st.round || (st.picks || {}).cpu) return null;
      if (doc.turn !== 'cpu') return null;
      return {
        dot: { 'state.picks.cpu': ['rock', 'paper', 'scissors'][Math.floor(Math.random() * 3)] },
        turn: doc.players[0].uid
      };
    }
  };

  function memPick(deck, taken, open, wantMatch) {
    var free = [];
    for (var i = 0; i < deck.length; i++) {
      if (taken.indexOf(i) !== -1 || open.indexOf(i) !== -1) continue;
      free.push(i);
    }
    if (!free.length) return -1;
    if (wantMatch >= 0) {
      for (var k = 0; k < free.length; k++) {
        if (memSeen[free[k]] === deck[wantMatch]) return free[k];
      }
    } else {
      for (var a = 0; a < free.length; a++) {
        for (var b = a + 1; b < free.length; b++) {
          if (memSeen[free[a]] !== undefined && memSeen[free[a]] === memSeen[free[b]]) return free[a];
        }
      }
    }
    return free[Math.floor(Math.random() * free.length)];
  }

  function tttWinner(board) {
    for (var i = 0; i < LINES.length; i++) {
      var l = LINES[i];
      if (board[l[0]] && board[l[0]] === board[l[1]] && board[l[1]] === board[l[2]]) return board[l[0]];
    }
    for (var k = 0; k < 9; k++) if (!board[k]) return '';
    return 'draw';
  }

  function tttScore(board, depth, cpuTurn, cpuMark, humanMark) {
    var w = tttWinner(board);
    if (w === cpuMark) return 10 - depth;
    if (w === humanMark) return depth - 10;
    if (w === 'draw') return 0;
    var best = cpuTurn ? -Infinity : Infinity;
    for (var i = 0; i < 9; i++) {
      if (board[i]) continue;
      board[i] = cpuTurn ? cpuMark : humanMark;
      var sc = tttScore(board, depth + 1, !cpuTurn, cpuMark, humanMark);
      board[i] = '';
      if (cpuTurn) { if (sc > best) best = sc; }
      else if (sc < best) best = sc;
    }
    return best;
  }

  var C4_WINDOWS = (function () {
    var w = [];
    for (var r = 0; r < 6; r++) {
      for (var c = 0; c < 7; c++) {
        if (c + 3 < 7) w.push([r * 7 + c, r * 7 + c + 1, r * 7 + c + 2, r * 7 + c + 3]);
        if (r + 3 < 6) w.push([r * 7 + c, (r + 1) * 7 + c, (r + 2) * 7 + c, (r + 3) * 7 + c]);
        if (r + 3 < 6 && c + 3 < 7) w.push([r * 7 + c, (r + 1) * 7 + c + 1, (r + 2) * 7 + c + 2, (r + 3) * 7 + c + 3]);
        if (r + 3 < 6 && c - 3 >= 0) w.push([r * 7 + c, (r + 1) * 7 + c - 1, (r + 2) * 7 + c - 2, (r + 3) * 7 + c - 3]);
      }
    }
    return w;
  })();

  function c4Eval(board, cpu, human) {
    var sc = 0;
    for (var i = 0; i < C4_WINDOWS.length; i++) {
      var w = C4_WINDOWS[i], a = 0, b = 0;
      for (var j = 0; j < 4; j++) {
        if (board[w[j]] === cpu) a++;
        else if (board[w[j]] === human) b++;
      }
      if (a && b) continue;
      if (a === 4) sc += 5000;
      else if (a === 3) sc += 30;
      else if (a === 2) sc += 5;
      else if (a === 1) sc += 1;
      if (b === 4) sc -= 5000;
      else if (b === 3) sc -= 35;
      else if (b === 2) sc -= 6;
      else if (b === 1) sc -= 1;
    }
    return sc;
  }

  function c4Search(board, depth, cpu, human, turn) {
    var full = true;
    for (var i = 0; i < 42; i++) if (!board[i]) { full = false; break; }
    if (full) return 0;
    if (depth === 0) return c4Eval(board, cpu, human);
    var best = turn === cpu ? -Infinity : Infinity;
    for (var c = 0; c < 7; c++) {
      var r = -1;
      for (var rr = 5; rr >= 0; rr--) if (!board[rr * 7 + c]) { r = rr; break; }
      if (r < 0) continue;
      var idx = r * 7 + c;
      board[idx] = turn;
      var sc = c4win(board, r, c, turn)
        ? (turn === cpu ? 100000 + depth : -100000 - depth)
        : c4Search(board, depth - 1, cpu, human, turn === cpu ? human : cpu);
      board[idx] = '';
      if (turn === cpu) { if (sc > best) best = sc; }
      else if (sc < best) best = sc;
    }
    return best;
  }

  function c4Best(board, cpu, human, depth) {
    var bestScore = -Infinity, ties = [];
    for (var c = 0; c < 7; c++) {
      var r = -1;
      for (var rr = 5; rr >= 0; rr--) if (!board[rr * 7 + c]) { r = rr; break; }
      if (r < 0) continue;
      var idx = r * 7 + c;
      board[idx] = cpu;
      var sc = c4win(board, r, c, cpu) ? 100000 : c4Search(board, depth - 1, cpu, human, human);
      board[idx] = '';
      if (sc > bestScore + 0.5) { bestScore = sc; ties = [c]; }
      else if (Math.abs(sc - bestScore) <= 0.5) ties.push(c);
    }
    if (!ties.length) return -1;
    return ties[Math.floor(Math.random() * ties.length)];
  }

  function beats(a, b) {
    return (a === 'rock' && b === 'scissors') || (a === 'paper' && b === 'rock') || (a === 'scissors' && b === 'paper');
  }
  function c4win(board, row, col, who) {
    var dirs = [[0, 1], [1, 0], [1, 1], [1, -1]];
    for (var d = 0; d < dirs.length; d++) {
      var n = 1;
      for (var s = 1; s <= 3; s++) {
        var r = row + dirs[d][0] * s, c = col + dirs[d][1] * s;
        if (r < 0 || r > 5 || c < 0 || c > 6 || board[r * 7 + c] !== who) break;
        n++;
      }
      for (var s2 = 1; s2 <= 3; s2++) {
        var r2 = row - dirs[d][0] * s2, c2 = col - dirs[d][1] * s2;
        if (r2 < 0 || r2 > 5 || c2 < 0 || c2 > 6 || board[r2 * 7 + c2] !== who) break;
        n++;
      }
      if (n >= 4) return true;
    }
    return false;
  }

  function openOnline(g, seats) { return lobby(g, seats); }

  window.NokvethGames._internal.openOnline = openOnline;
  window.NokvethGames._internal.openComputer = openComputer;
  /* the board renderers take a document written by the other player; this
     hook exists so a test can hand one a hostile document and look at what
     comes back */
  window.NokvethGames._internal.renderBoard = function (id, doc, mine) {
    return BOARDS[id] ? BOARDS[id](doc, 'test-game', mine !== false) : '';
  };
  window.NokvethGames.openById = function (id) {
    watch(['games', id], function (doc) {
      if (unsub) { try { unsub(); } catch (e) {} unsub = null; }
      if (!doc) { toast(t('That game is gone.')); return; }
      var g = window.NokvethGames.games.filter(function (x) { return x.id === (doc.kind || doc.game); })[0];
      if (!g) return;
      open(g, id);
    });
  };
})();
