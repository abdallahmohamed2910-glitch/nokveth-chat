/* ==========================================================================
   Nokveth Chat - the four games two people play together
   One document per game (games/{id}) holds the whole truth: who is in, whose
   turn it is, the board. Both players watch that document, so a closed tab or
   a dead battery costs nothing: the game is where you left it.
   ========================================================================== */
(function () {
  'use strict';
  var I = window.NokvethGames._internal;
  var esc = I.esc, t = I.t, save = I.save, watch = I.watch, me = I.me, toast = I.toast;

  /* the invite is a message, not a screen: the dictionary repaints screens,
     never what a person sends, so the words are chosen here */
  var AR_NAMES = {
    tictactoe: 'إكس أو', connect4: 'كونكت 4', memory: 'لعبة الذاكرة', rps: 'حجرة ورقة مقص',
    g2048: '2048', snake: 'ثعبان', hangman: 'المشنقة', guess: 'تخمين الرقم',
    wordle: 'كلمة السر', reaction: 'سرعة الرد', order: 'ترتيب الأرقام', slide: 'لغز الانزلاق'
  };
  function inviteText(g, id) {
    var b = window.NokvethGamesBridge || {};
    var link = b.inviteLink ? b.inviteLink(id) : '?game=' + id;
    var arabic = window.NokvethI18n && window.NokvethI18n.lang() === 'ar';
    if (arabic) return '🎮 ' + (AR_NAMES[g.id] || g.name) + ' — تعالى العب معايا\n' + link;
    return '🎮 ' + g.name + ' - join me\n' + link;
  }
  function uid() { return (me() && me().uid) || ''; }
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

  /* ---------- the shared frame ---------- */
  var shell = I.shell, close = I.close;
  var unsub = null;
  var current = null;

  function frame(title, body, foot) {
    return shell(title, body, foot);
  }

  function teardown() {
    if (unsub) { try { unsub(); } catch (e) {} unsub = null; }
  }

  /* ---------- the lobby ---------- */
  function lobby(g) {
    teardown();
    var lastKey = 'nokveth.game.' + g.id;
    var last = null;
    try { last = localStorage.getItem(lastKey); } catch (e) {}
    var h = frame(t(g.name),
      '<p class="g-hint">' + esc(t('Two players, turn by turn. The game is saved, so you can close the tab and come back.')) + '</p>' +
      '<div class="g-lobby">' +
        '<button type="button" class="g-btn primary big" id="gNew">' + esc(t('Start a new game')) + '</button>' +
        (last ? '<button type="button" class="g-btn big" id="gResume">' + esc(t('Open my last game')) + '</button>' : '') +
      '</div>' +
      '<div id="gLive"></div>');
    var n = h.querySelector('#gNew');
    if (n) n.addEventListener('click', function () { create(g); });
    var r = h.querySelector('#gResume');
    if (r) r.addEventListener('click', function () { open(g, last); });
    if (last) {
      /* a game the other side already left still opens; it just shows as done */
      watch(['games', last], function (doc) {
        if (!doc) { try { localStorage.removeItem(lastKey); } catch (e) {} return; }
        var box = h.querySelector('#gLive');
        if (!box) return;
        box.innerHTML = '<p class="g-hint">' + esc(t('Your last game')) + ': ' +
          esc(nameOf(doc, doc.hostUid)) + ' - ' + esc(doc.status) + '</p>';
      });
    }
  }

  function create(g) {
    var id = newId();
    var doc = {
      game: g.id,
      hostUid: uid(),
      players: [{ uid: uid(), name: myName() }],
      turn: uid(),
      status: 'waiting',
      state: initialState(g.id),
      createdAt: Date.now(),
      updatedAt: Date.now()
    };
    save(['games', id], doc).then(function () {
      try { localStorage.setItem('nokveth.game.' + g.id, id); } catch (e) {}
      if (window.NokvethGamesBridge && window.NokvethGamesBridge.invite) {
        window.NokvethGamesBridge.invite(inviteText(g, id));
      }
      open(g, id);
    }).catch(function () {});
  }

  function open(g, id) {
    teardown();
    current = { g: g, id: id };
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
    var iAmIn = (doc.players || []).some(function (p) { return p.uid === uid(); });
    var other = otherOf(doc);
    var mine = doc.turn === uid();

    if (doc.status === 'waiting') {
      box.innerHTML =
        '<div class="g-wait">' +
          '<p>' + esc(t('Waiting for a friend to join.')) + '</p>' +
          '<p class="g-code">#' + esc(id) + '</p>' +
          '<div class="g-row">' +
            '<button type="button" class="g-btn primary" id="gInvite">' + esc(t('Send the invite again')) + '</button>' +
            (iAmIn ? '' : '<button type="button" class="g-btn" id="gJoin">' + esc(t('Join this game')) + '</button>') +
          '</div>' +
        '</div>';
      var inv = box.querySelector('#gInvite');
      if (inv) inv.addEventListener('click', function () {
        if (window.NokvethGamesBridge && window.NokvethGamesBridge.invite) {
          window.NokvethGamesBridge.invite(inviteText(g, id));
          toast(t('Invite sent to the room.'));
        }
      });
      var j = box.querySelector('#gJoin');
      if (j) j.addEventListener('click', function () {
        if ((doc.players || []).length >= 2) { toast(t('This game already has two players.')); return; }
        var players = (doc.players || []).concat([{ uid: uid(), name: myName() }]);
        save(['games', id], {
          players: players,
          status: 'playing',
          turn: doc.hostUid,
          updatedAt: Date.now()
        }, true).then(function () {
          try { localStorage.setItem('nokveth.game.' + g.id, id); } catch (e) {}
        });
      });
      return;
    }

    var head =
      '<div class="g-versus">' +
        '<span class="' + (doc.turn === doc.players[0].uid ? 'on' : '') + '">' + esc(doc.players[0].name) + '</span>' +
        '<span class="g-vs">' + esc(t('versus')) + '</span>' +
        '<span class="' + (doc.players[1] && doc.turn === doc.players[1].uid ? 'on' : '') + '">' +
          esc(doc.players[1] ? doc.players[1].name : t('waiting')) + '</span>' +
      '</div>';

    var turnLine = doc.status === 'done'
      ? '<p class="g-turn done">' + esc(doc.winner ? t('Winner') + ': ' + doc.winner : t('Draw')) + '</p>'
      : '<p class="g-turn">' + (mine ? esc(t('Your turn')) : esc(t('Waiting for')) + ' ' + esc(nameOf(doc, doc.turn))) + '</p>';

    var body = BOARDS[g.id](doc, id, mine);
    box.innerHTML = head + turnLine + body;
    wire(g, id, doc, box, mine);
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
        html += '<span>' + esc(p.name) + ': <b>' + score + '</b></span>';
      });
      return html + '</p>';
    },
    rps: function (doc, id, mine) {
      var s = doc.state || { picks: {}, rounds: [] };
      var pick = s.picks[uid()] || '';
      var both = s.picks[doc.players[0].uid] && doc.players[1] && s.picks[doc.players[1].uid];
      var html = '<div class="g-rps">';
      ['rock', 'paper', 'scissors'].forEach(function (k) {
        html += '<button type="button" class="g-rpsbtn' + (pick === k ? ' on' : '') + '" data-pick="' + k + '"' +
          (both || doc.status === 'done' ? ' disabled' : '') + ' aria-label="' + esc(t(k)) + '">' +
          ({ rock: '✊', paper: '✋', scissors: '✌️' })[k] + '<span>' + esc(t(k)) + '</span></button>';
      });
      html += '</div><p class="g-say">' + (both ? esc(t('Both picked. Open the round.')) : pick ? esc(t('You picked') + ' ' + t(pick)) : '') + '</p>';
      var mineWins = 0, theirs = 0;
      (s.rounds || []).forEach(function (r) {
        if (r.winner === uid()) mineWins++;
        else if (r.winner) theirs++;
      });
      html += '<p class="g-scores"><span>' + esc(t('You')) + ': <b>' + mineWins + '</b></span>' +
        '<span>' + esc(nameOf(doc, otherUid(doc))) + ': <b>' + theirs + '</b></span></p>';
      if (both) html += '<button type="button" class="g-btn primary" id="gReveal">' + esc(t('Reveal')) + '</button>';
      return html;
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
          if (!s || s.open.length >= 2) return;
          var i = +b.getAttribute('data-card');
          if (s.taken.indexOf(i) !== -1 || s.open.indexOf(i) !== -1) return;
          var open = s.open.concat([i]);
          if (open.length < 2) {
            save(['games', id], { state: Object.assign({}, s, { open: open }), updatedAt: Date.now() }, true);
            return;
          }
          var a = open[0], c = open[1];
          var hit = s.deck[a] === s.deck[c];
          var taken = hit ? s.taken.concat([a, c]) : s.taken;
          var scores = Object.assign({}, s.scores);
          if (hit) scores[uid()] = (scores[uid()] || 0) + 1;
          var doneAll = taken.length === s.deck.length;
          var patch = { state: Object.assign({}, s, { open: [], taken: taken, scores: scores }) };
          var next = { state: patch.state, turn: hit ? uid() : otherUid(doc), updatedAt: Date.now() };
          if (doneAll) {
            var best = Object.keys(scores).sort(function (x, y) { return scores[y] - scores[x]; })[0];
            next.status = 'done';
            next.winner = best ? nameOf(doc, best) : '';
          }
          save(['games', id], next, true).catch(function () {});
        });
      });
    }
    if (g.id === 'rps') {
      box.querySelectorAll('[data-pick]').forEach(function (b) {
        b.addEventListener('click', function () {
          var s = doc.state || { picks: {}, rounds: [] };
          var picks = Object.assign({}, s.picks, { });
          picks[uid()] = b.getAttribute('data-pick');
          save(['games', id], { state: Object.assign({}, s, { picks: picks }), updatedAt: Date.now() }, true).catch(function () {});
        });
      });
      var rev = box.querySelector('#gReveal');
      if (rev) rev.addEventListener('click', function () {
        var s = doc.state || { picks: {}, rounds: [] };
        var a = s.picks[doc.players[0].uid], bb = s.picks[doc.players[1].uid];
        if (!a || !bb) return;
        var winner = a === bb ? '' : (beats(a, bb) ? doc.players[0].uid : doc.players[1].uid);
        var rounds = (s.rounds || []).concat([{ a: a, b: bb, winner: winner }]).slice(-50);
        var tally = { a: 0, b: 0 };
        rounds.forEach(function (r) {
          if (r.winner === doc.players[0].uid) tally.a++;
          else if (r.winner === doc.players[1].uid) tally.b++;
        });
        /* best of five ends at three; the 50-round ceiling is the rules' own
           limit, so a stalled series can never grow past it */
        var done = tally.a >= 3 || tally.b >= 3 || rounds.length >= 50;
        save(['games', id], {
          state: { picks: {}, rounds: rounds },
          status: done ? 'done' : 'playing',
          winner: done ? (tally.a >= 3 ? doc.players[0].name : doc.players[1].name) : '',
          updatedAt: Date.now()
        }, true).catch(function () {});
      });
    }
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

  function openOnline(g) { return lobby(g); }

  window.NokvethGames._internal.openOnline = openOnline;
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
      var g = window.NokvethGames.games.filter(function (x) { return x.id === doc.game; })[0];
      if (!g) return;
      open(g, id);
    });
  };
})();
