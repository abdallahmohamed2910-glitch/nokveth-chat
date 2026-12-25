/* Nokveth Chat — the site's song.
 *
 * One document, song/site, is the whole state: which track, the instant the
 * clock starts from (`startedAt`), the position that instant refers to (`at`),
 * how long the track is (`dur`), and whether it is playing. Nobody counts
 * seconds locally and tells the others: every screen asks the document and its
 * own clock, so every screen is at the same second. A screen that reloads, or
 * comes back from a dead connection, lands where the site is - not where it was
 * when it left.
 *
 * Two kinds of control, and the difference is the whole point:
 *   - play and stop are the site's: they write the document, and every screen
 *     follows within a snapshot (about a second).
 *   - mute is the device's: it silences this screen and writes nothing at all.
 *     A person who has just arrived hears nothing until they press it, and
 *     pressing it starts their own sound at the position everyone else is at.
 *     Joining never writes, so it cannot restart the song for anybody.
 *
 * The sound is YouTube's own player, because that is what an album holds: one
 * instance plays, and a second hidden one holds the next track cued so the end
 * of a song does not start from nothing.
 *
 * Every state the document can be in, and what a screen does with it:
 *   playing, startedAt in the past  -> position = at + (now - startedAt); join
 *                                      there, seek if more than TOL off.
 *   playing, startedAt in the future -> the clock is ahead of this device;
 *                                      position = at, and the next beat fixes it.
 *   playing, past `dur`             -> the track should have ended and nobody
 *                                      advanced it (everybody asleep): any
 *                                      screen that sees it advances, guarded.
 *   paused                          -> position = at, player paused there.
 *   track no longer in the album     -> still named and played from the
 *                                      document; the next track is the album's
 *                                      first, or stop if the album is empty.
 *   album empty / no document        -> no strip, nothing playing.
 *   two screens reach the end at once-> both write; the transaction only
 *                                      accepts the one whose expected track and
 *                                      start still match, so no double skip.
 *   a track that will not play       -> one quiet line, then advance, so the
 *                                      site is never left on a dead track.
 */
!function () {
  'use strict';

  var S = window.NokvethSong = {};

  /* what app.js hands over at boot: the backend, who is looking, the toast and
     the System chat's screen builders. Nothing here reaches into app.js. */
  var bridge = null;

  /* Seconds of drift tolerated before a seek. It was 2.5, and that was wider
     than the drift a screen actually carries: the player starts a new track
     when its own buffer is ready, so two screens in one room land up to two
     seconds apart on the track that follows an automatic advance - measured
     at 9.39 against 11.41 - and each screen sat inside the 2.5s window, so
     neither ever corrected. The document's clock was already right; the two
     screens just agreed with it from opposite ends of the tolerance. 0.4 is
     well under the gap and still above the player's own reporting step
     (getCurrentTime answers in about a quarter of a second), so ordinary
     jitter does not turn into a seek. */
  var TOL = 0.4;             /* seconds of drift tolerated before a seek */
  var SEEK_GAP = 800;        /* ms between two corrections: a seek takes a
                                moment to show in getCurrentTime, and a
                                tolerance this tight must not chase its own
                                seek into a storm */
  var TICK = 1000;           /* how often the strip and the clock are painted */
  var STORE_HEAR = 'nokveth.song.hear';

  var st = {
    doc: null,
    tracks: [],              /* the album's songs, in order */
    albums: [],
    albumId: '',             /* the album the list is showing */
    unsubAlbums: null,
    unsubItems: null,
    main: null,              /* the player that is heard */
    pre: null,               /* the hidden one holding the next track */
    api: null,
    ready: false,            /* the player that is heard has reported ready */
    pending: null,           /* a load that arrived before it was ready */
    dragging: false,         /* a finger is moving a row: do not redraw the list */
    video: '',               /* the video id in the main player */
    playing: false,          /* what the main player is really doing */
    hear: false,             /* this device is making sound */
    muted: false,            /* this device was told to be quiet */
    seen: false,             /* a document has arrived at least once */
    advanceAt: 0,
    seekAt: 0,               /* the last drift correction, so a tight tolerance
                                corrects instead of chasing itself */
    timer: 0,
    sheet: false,
    preFor: '',              /* the id cued in the preload player */
    kick: 0,                 /* a nudge to start the player again */
    quiet: '',               /* one line about a track that will not play */
    failed: {},              /* the ids that would not play, given up on once each */
    retried: '',             /* the id an error already moved the site past */
    lastBy: ''
  };

  /* ---- text ------------------------------------------------------------- */
  function ar() {
    return !(window.NokvethI18n && window.NokvethI18n.lang && window.NokvethI18n.lang() === 'en');
  }
  function T(a, e) { return ar() ? a : e; }
  function esc(v) {
    return String(v == null ? '' : v).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function toast(text) { if (bridge && bridge.toast) bridge.toast(text); }
  function backend() { return bridge && bridge.backend ? bridge.backend() : null; }
  function me() { return bridge && bridge.me ? bridge.me() : null; }
  function root() { return document.getElementById('modalRoot'); }

  /* ---- the document's own numbers --------------------------------------- */
  /* a stamp is a Firestore timestamp, the object a page that has never seen
     Firestore hands back, or a number: one reading for all three */
  function ms(v) {
    if (!v) return 0;
    if (typeof v === 'number') return v;
    if (typeof v.toMillis === 'function') { try { return v.toMillis() || 0; } catch (e) { return 0; } }
    if (typeof v.seconds === 'number') return v.seconds * 1000 + Math.round((v.nanoseconds || 0) / 1e6);
    if (typeof v === 'string') { var p = Date.parse(v); return isNaN(p) ? 0 : p; }
    return 0;
  }
  function num(v) { var n = Number(v); return isFinite(n) && n > 0 ? n : 0; }
  function fmt(sec) {
    sec = Math.max(0, Math.floor(num(sec) || (Number(sec) > 0 ? Number(sec) : 0)));
    var m = Math.floor(sec / 60), s = sec % 60;
    return m + ':' + (s < 10 ? '0' : '') + s;
  }

  /* where the site is in this track, unclamped: past `dur` means the track
     ended and nobody advanced it, which is a state a screen acts on */
  function posRaw(doc) {
    doc = doc || st.doc || {};
    var at = Number(doc.at) || 0;
    if (!doc.playing) return at;
    var started = ms(doc.startedAt);
    if (!started) return at;
    var p = at + (Date.now() - started) / 1000;
    /* a clock that is ahead of this device puts the start in the future: the
       honest answer is the position the document names, not a negative one */
    return p < at ? at : p;
  }
  function pos(doc) {
    var p = posRaw(doc);
    var dur = num((doc || st.doc || {}).dur);
    if (dur && p > dur) p = dur;
    return p;
  }

  /* ---- what the track is called ----------------------------------------
   * The name travels with the document, written from the album's own title at
   * the moment the song was started, so the strip never has to wait for a
   * lookup and never falls back to an address. A track nobody named is still a
   * song; the embed URL is never shown anywhere on this strip. */
  function fromAlbum(videoId) {
    var list = st.tracks || [];
    for (var i = 0; i < list.length; i++) if (list[i].videoId === videoId) return list[i];
    return null;
  }
  function looksLikeUrl(s) {
    return /^(https?:\/\/|www\.)/i.test(String(s || '')) || /youtu\.?be|youtube\.com/i.test(String(s || ''));
  }
  function titleOf(doc) {
    doc = doc || st.doc || {};
    var t = String(doc.title || '');
    if (t && !looksLikeUrl(t)) return t;
    var it = fromAlbum(String(doc.videoId || ''));
    if (it && it.title && !looksLikeUrl(it.title)) return it.title;
    return T('أغنية من الألبوم', 'A song from the album');
  }
  /* "Artist - Song" is how a music video is named on YouTube, and the album
     keeps that name; the two halves are shown as artist and track */
  /* a bracket that opens and never closes, or the other way round, is how a
     half of a title reads once it has been cut in the wrong place */
  function balanced(s) {
    function count(c) { return (String(s).match(new RegExp('\\' + c, 'g')) || []).length; }
    return count('(') === count(')') && count('[') === count(']');
  }
  function parts(doc) {
    var t = titleOf(doc);
    var m = /^(.{1,60}?)\s+[-–—]\s+(.+)$/.exec(t);
    /* "Artist - Song" is the shape of a music video's name, but not every
       upload keeps it: one of them puts a line of the lyric first. A left half
       with a bracket left open, a bar in it, or more than forty letters is not
       a name, so nothing is named and the whole title is the track - better
       than naming a song after half a lyric. */
    if (m) {
      var left = m[1].trim();
      if (left.length <= 40 && balanced(left) && balanced(t) && left.indexOf('|') === -1) {
        return { artist: left, name: m[2].trim() };
      }
    }
    return { artist: '', name: t };
  }

  /* ---- the strip --------------------------------------------------------
   * One strip for the whole site, at the top of the conversation column: the
   * track and its artist, the red play/stop that is everyone's, and the mute
   * that is only yours. No name of whoever started it, no address. */
  function stripEl() {
    var el = document.getElementById('songStrip');
    if (el) return el;
    el = document.createElement('div');
    el.id = 'songStrip';
    el.className = 'song-strip';
    el.hidden = true;
    el.innerHTML =
      '<span class="song-dot" aria-hidden="true"></span>' +
      '<button type="button" class="song-open" id="songOpen">' +
        '<span class="song-name" id="songName"></span>' +
        '<span class="song-artist" id="songArtist"></span>' +
      '</button>' +
      '<button type="button" class="song-transport" id="songTransport" aria-label="' + esc(T('تشغيل أو وقف للكل', 'Play or stop for everyone')) + '">▶</button>' +
      '<button type="button" class="song-mute" id="songMute" aria-label="' + esc(T('الصوت عندي', 'My sound')) + '">🔇</button>';
    var chat = document.querySelector('.chat');
    var head = chat ? chat.querySelector('.chat-head') : null;
    if (head && head.parentNode) head.parentNode.insertBefore(el, head.nextSibling);
    else document.body.appendChild(el);
    document.getElementById('songTransport').addEventListener('click', function () { toggleGlobal(); });
    document.getElementById('songMute').addEventListener('click', function () { toggleHear(); });
    document.getElementById('songOpen').addEventListener('click', function () { openSheet(); });
    /* the whole strip is the door, not only the words in it */
    el.addEventListener('click', function (ev) {
      var b = ev.target && ev.target.closest ? ev.target.closest('button') : null;
      if (b && b.id !== 'songOpen') return;
      /* a device that was silent joins on the same press that opens the list:
         the song is there, the person asked for it, and a tap that leaves them
         silent is the same defect as a play button that does not play */
      if (!st.hear || st.muted) joinHere(pos(st.doc));
      openSheet();
    });
    return el;
  }

  function paint() {
    var el = stripEl();
    var doc = st.doc;
    var app = document.getElementById('app');
    if (!doc || !doc.videoId || (app && app.hidden)) { el.hidden = true; paintSheet(); paintSys(); return; }
    var p = parts(doc);
    var name = document.getElementById('songName');
    var artist = document.getElementById('songArtist');
    if (name) name.textContent = p.name;
    if (artist) artist.textContent = p.artist;
    var t = document.getElementById('songTransport');
    if (t) {
      t.textContent = doc.playing ? '❚❚' : '▶';
      t.classList.toggle('on', !!doc.playing);
      t.setAttribute('aria-label', doc.playing ? T('وقّف للكل', 'Stop for everyone') : T('شغّل للكل', 'Play for everyone'));
    }
    var m = document.getElementById('songMute');
    if (m) {
      m.textContent = st.hear && !st.muted ? '🔊' : '🔇';
      m.classList.toggle('on', st.hear && !st.muted);
      m.setAttribute('aria-label', st.hear && !st.muted ? T('اسكت عندي', 'Silence it here') : T('اسمع عندي', 'Hear it here'));
    }
    el.hidden = false;
    el.classList.toggle('paused', !doc.playing);
    paintSheet();
    paintSys();
  }

  /* ---- the song list ----------------------------------------------------
   * A press on the strip opens this: the album's songs, the two controls that
   * are everyone's, and the field that adds a song. */
  function openSheet() {
    st.sheet = true;
    renderSheet();
  }
  function closeSheet() {
    st.sheet = false;
    var r = root();
    /* only the content goes: the root's hidden flag is what left every dialog
       after this sheet invisible, and the empty root hides itself */
    if (r) { r.innerHTML = ''; }
  }
  S.closeSheet = closeSheet;
  S.playTrack = playTrack;
  S.toggleGlobal = toggleGlobal;
  S.openSheet = openSheet;

  function renderSheet() {
    var r = root();
    if (!r) return;
    var doc = st.doc || {};
    var p = parts(doc);
    var dur = num(doc.dur);
    var here = pos(doc);
    var rows = (st.tracks || []).map(function (it, i) {
      var on = it.videoId === doc.videoId;
      return '<li class="song-row' + (on ? ' now' : '') + '" data-v="' + esc(it.videoId) + '" data-i="' + i + '">' +
        '<span class="song-grip" aria-hidden="true">⋮⋮</span>' +
        '<button type="button" class="song-row-play" data-play="1" aria-label="' + esc(T('شغّل للكل', 'Play for everyone')) + '">' + (on && doc.playing ? '❚❚' : '▶') + '</button>' +
        '<span class="song-row-name">' + esc(it.title || T('أغنية من الألبوم', 'A song from the album')) + '</span>' +
        '<button type="button" class="song-row-del" data-del="1" aria-label="' + esc(T('شيل من الألبوم', 'Remove from the album')) + '">✕</button>' +
      '</li>';
    }).join('');

    var chips = st.albums.length > 1 ? '<div class="song-chips">' + st.albums.map(function (a) {
      return '<button type="button" class="al-chip' + (a.id === st.albumId ? ' on' : '') + '" data-album="' + esc(a.id) + '">' + esc(a.name) + '</button>';
    }).join('') + '</div>' : '';

    r.innerHTML =
      '<div class="modal-scrim" id="songScrim"><div class="modal al-sheet song-sheet" role="dialog" aria-modal="true" aria-label="' + esc(T('أغنية الموقع', "The site's song")) + '">' +
        '<div class="modal-head"><h3>' + esc(T('أغنية الموقع', "The site's song")) + '</h3>' +
          '<button type="button" class="icon-btn" id="songClose" aria-label="' + esc(T('إغلاق', 'Close')) + '">✕</button></div>' +
        '<div class="modal-body song-body">' +
          (doc.videoId
            ? '<div class="song-now">' +
                '<img class="song-art" src="https://i.ytimg.com/vi/' + esc(doc.videoId) + '/mqdefault.jpg" alt="">' +
                '<div class="song-now-text"><strong id="songSheetName">' + esc(p.name) + '</strong>' +
                  '<span id="songSheetArtist">' + esc(p.artist) + '</span></div>' +
                '<span class="song-clock" id="songSheetClock">' + esc(fmt(here)) + (dur ? ' / ' + esc(fmt(dur)) : '') + '</span>' +
              '</div>' +
              '<div class="song-progress"><i id="songSheetFill" style="width:' + (dur ? Math.min(100, (here / dur) * 100) : 0) + '%"></i></div>' +
              '<div class="song-controls">' +
                '<button type="button" class="song-big' + (doc.playing ? ' on' : '') + '" id="songSheetPlay">' + (doc.playing ? '❚❚ ' + T('وقّف للكل', 'Stop for everyone') : '▶ ' + T('شغّل للكل', 'Play for everyone')) + '</button>' +
                '<button type="button" class="song-big ghost" id="songSheetMute">' + (st.hear && !st.muted ? '🔊 ' + T('اسكت عندي', 'Silence here') : '🔇 ' + T('اسمع هنا', 'Hear it here')) + '</button>' +
              '</div>' +
              (st.quiet ? '<p class="song-hint warn">' + esc(st.quiet) + '</p>' : '') +
              '<p class="song-hint">' + esc(T('التشغيل والوقف لكل الناس. الصوت عندك لوحدك.', 'Play and stop are for everyone. The sound is yours alone.')) + '</p>'
            : '<p class="song-empty">' + esc(T('لسه مفيش أغنية. اختار واحدة من تحت.', 'No song yet. Pick one below.')) + '</p>') +
          chips +
          '<ul class="song-list" id="songList">' + (rows || '<li class="song-empty">' + esc(T('الألبوم فاضي. حط لينك أغنية تحت.', 'The album is empty. Paste a song link below.')) + '</li>') + '</ul>' +
          '<div class="song-add"><input type="url" id="songLink" inputmode="url" autocomplete="off" placeholder="' + esc(T('حط لينك أغنية من يوتيوب', 'Paste a YouTube song link')) + '">' +
            '<button type="button" class="song-add-btn" id="songAdd">' + esc(T('ضيف', 'Add')) + '</button></div>' +
        '</div></div></div>';
    r.hidden = false;
    wireSheet();
  }

  function wireSheet() {
    var r = root();
    if (!r) return;
    var scrim = document.getElementById('songScrim');
    if (scrim) scrim.addEventListener('click', function (ev) { if (ev.target.id === 'songScrim') closeSheet(); });
    var x = document.getElementById('songClose');
    if (x) x.addEventListener('click', closeSheet);
    var play = document.getElementById('songSheetPlay');
    if (play) play.addEventListener('click', function () { toggleGlobal(); });
    var mute = document.getElementById('songSheetMute');
    if (mute) mute.addEventListener('click', function () { toggleHear(); });
    Array.prototype.forEach.call(r.querySelectorAll('[data-album]'), function (btn) {
      btn.addEventListener('click', function () {
        st.albumId = btn.getAttribute('data-album');
        subscribeItems(st.albumId);
        renderSheet();
      });
    });
    var list = document.getElementById('songList');
    if (list) wireList(list);
    var add = document.getElementById('songAdd');
    var link = document.getElementById('songLink');
    function doAdd() {
      if (!link) return;
      var v = String(link.value || '').trim();
      if (!v) return;
      link.value = '';
      addSong(v);
    }
    if (add) add.addEventListener('click', doAdd);
    if (link) link.addEventListener('keydown', function (ev) { if (ev.key === 'Enter') { ev.preventDefault(); doAdd(); } });
  }

  /* ---- the order --------------------------------------------------------
   * The list is the album's own list, so there is one order and everyone hears
   * the same one: the order of the rows is the play order, and the end of the
   * list wraps to the first song. A move writes one rank on one song - the same
   * base-62 rank the album writes - so two people dragging at the same moment
   * change two different documents and neither can throw away the other's
   * list. A collision is broken by when the song was added and then by its
   * document id, so every screen still shows the same order. */
  var DIGITS = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz';
  var MID = 31;

  function midRank(a, b) {
    a = String(a || ''); b = String(b || '');
    var out = '', i = 0;
    while (i < 60) {
      var da = i < a.length ? DIGITS.indexOf(a.charAt(i)) : -1;
      var db = i < b.length ? DIGITS.indexOf(b.charAt(i)) : DIGITS.length;
      if (db - da > 1) return out + DIGITS.charAt((da + db) >> 1);
      if (da < 0) {
        if (db === DIGITS.length) return '';
        if (db === 0) { out += DIGITS.charAt(0); i++; continue; }
        return out + DIGITS.charAt(0);
      }
      if (db === DIGITS.length) return '';
      out += DIGITS.charAt(da);
      i++;
    }
    return '';
  }
  function rankBelow(b) {
    b = String(b || '');
    if (!b) return DIGITS.charAt(MID);
    var i = b.length - 1;
    while (i >= 0 && b.charAt(i) === DIGITS.charAt(0)) i--;
    if (i < 0) return b.length > 1 ? b.slice(0, -1) : '';
    return b.slice(0, i) + DIGITS.charAt(0);
  }
  function rankAfter(a) {
    a = String(a || '');
    if (!a) return DIGITS.charAt(MID);
    var i = a.length - 1, d = DIGITS.indexOf(a.charAt(i));
    if (d < DIGITS.length - 1) return a.slice(0, i) + DIGITS.charAt(d + 1);
    return a + DIGITS.charAt(MID);
  }
  function rankAt(list, index) {
    if (!list.length) return DIGITS.charAt(MID);
    if (index <= 0) return rankBelow(list[0].rank);
    if (index >= list.length) return rankAfter(list[list.length - 1].rank);
    return midRank(list[index - 1].rank, list[index].rank);
  }

  function moveTrack(from, to) {
    var b = backend();
    var albumId = currentAlbumId();
    var list = (st.tracks || []).slice();
    if (!b || !b.updateAlbumItem || !albumId) return;
    if (from < 0 || from >= list.length) return;
    var moved = list[from];
    var without = list.filter(function (_, i) { return i !== from; });
    if (to < 0) to = 0;
    if (to > without.length) to = without.length;
    var rank = rankAt(without, to);
    if (!rank) return;
    b.updateAlbumItem(albumId, moved.id, { rank: rank }).catch(function (err) { refused(err); });
  }

  function wireList(list) {
    var drag = null;
    /* the row's own buttons still answer: a delete and the little play arrow */
    list.addEventListener('click', function (ev) {
      var row = ev.target.closest ? ev.target.closest('[data-v]') : null;
      if (!row) return;
      if (ev.target.closest('[data-del]')) { removeTrack(row.getAttribute('data-v')); return; }
      if (ev.target.closest('[data-play]')) { playTrack(row.getAttribute('data-v'), true); }
    });
    list.addEventListener('pointerdown', function (ev) {
      if (ev.target.closest('button')) return;
      var row = ev.target.closest('[data-i]');
      if (!row) return;
      drag = { row: row, y: ev.clientY, moved: false, from: Number(row.getAttribute('data-i')) };
      try { row.setPointerCapture(ev.pointerId); } catch (e) {}
    });
    list.addEventListener('pointermove', function (ev) {
      if (!drag) return;
      if (!drag.moved && Math.abs(ev.clientY - drag.y) < 7) return;
      if (!drag.moved) { drag.moved = true; st.dragging = true; drag.row.classList.add('dragging'); }
      drag.row.style.transform = 'translateY(' + (ev.clientY - drag.y) + 'px)';
      var rows = Array.prototype.slice.call(list.querySelectorAll('[data-i]'));
      for (var i = 0; i < rows.length; i++) {
        if (rows[i] === drag.row) continue;
        var box = rows[i].getBoundingClientRect();
        if (ev.clientY >= box.top && ev.clientY <= box.bottom) {
          if (ev.clientY > box.top + box.height / 2) list.insertBefore(drag.row, rows[i].nextSibling);
          else list.insertBefore(drag.row, rows[i]);
          break;
        }
      }
    });
    var end = function () {
      if (!drag) return;
      var d = drag;
      drag = null;
      st.dragging = false;
      d.row.classList.remove('dragging');
      d.row.style.transform = '';
      if (!d.moved) { playTrack(d.row.getAttribute('data-v'), true); return; }
      var rows = Array.prototype.slice.call(list.querySelectorAll('[data-i]'));
      var to = rows.indexOf(d.row);
      if (to > -1 && to !== d.from) moveTrack(d.from, to);
      else renderSheet();
    };
    list.addEventListener('pointerup', end);
    list.addEventListener('pointercancel', end);
  }

  /* the sheet's own clock: the strip is a line, this is where a person watches
     the song move */
  function paintSheet() {
    if (!st.sheet) return;
    var doc = st.doc;
    if (!doc || !doc.videoId) return;
    var clock = document.getElementById('songSheetClock');
    var fill = document.getElementById('songSheetFill');
    var play = document.getElementById('songSheetPlay');
    var mute = document.getElementById('songSheetMute');
    var dur = num(doc.dur);
    var here = pos(doc);
    if (clock) clock.textContent = fmt(here) + (dur ? ' / ' + fmt(dur) : '');
    if (fill) fill.style.width = (dur ? Math.min(100, (here / dur) * 100) : 0) + '%';
    if (play) {
      play.textContent = doc.playing ? '❚❚ ' + T('وقّف للكل', 'Stop for everyone') : '▶ ' + T('شغّل للكل', 'Play for everyone');
      play.classList.toggle('on', !!doc.playing);
    }
    if (mute) mute.textContent = st.hear && !st.muted ? '🔊 ' + T('اسكت عندي', 'Silence here') : '🔇 ' + T('اسمع هنا', 'Hear it here');
    /* the row of the track that is playing says so without a redraw */
    var rows = document.querySelectorAll('#songList .song-row');
    Array.prototype.forEach.call(rows, function (row) {
      var on = row.getAttribute('data-v') === doc.videoId;
      row.classList.toggle('now', on);
      var b = row.querySelector('[data-play]');
      if (b) b.textContent = on && doc.playing ? '❚❚' : '▶';
    });
  }

  /* ---- the players ------------------------------------------------------
   * One instance is heard. The second is never heard: it holds the next track
   * cued, so the end of a song does not begin from nothing. */
  function api() {
    if (st.api) return Promise.resolve(st.api);
    if (window.YT && window.YT.Player) { st.api = window.YT; return Promise.resolve(st.api); }
    return new Promise(function (resolve) {
      var prev = window.onYouTubeIframeAPIReady;
      window.onYouTubeIframeAPIReady = function () {
        if (typeof prev === 'function') { try { prev(); } catch (e) {} }
        st.api = window.YT;
        resolve(st.api);
      };
      if (!document.querySelector('script[src="https://www.youtube.com/iframe_api"]')) {
        var tag = document.createElement('script');
        tag.src = 'https://www.youtube.com/iframe_api';
        tag.async = true;
        document.head.appendChild(tag);
      }
    });
  }

  function stage() {
    var box = document.getElementById('songStage');
    if (box) return box;
    box = document.createElement('div');
    box.id = 'songStage';
    box.setAttribute('aria-hidden', 'true');
    var a = document.createElement('div');
    a.id = 'songPlayerA';
    var b = document.createElement('div');
    b.id = 'songPlayerB';
    box.appendChild(a);
    box.appendChild(b);
    document.body.appendChild(box);
    return box;
  }

  function makePlayer(hostId, which) {
    return api().then(function (YT) {
      stage();
      var p = new YT.Player(hostId, {
        width: 2, height: 2,
        playerVars: {
          autoplay: 0, controls: 0, disablekb: 1, playsinline: 1,
          rel: 0, modestbranding: 1, iv_load_policy: 3, origin: location.origin
        },
        events: {
          onReady: function () {
            if (which === 'main') {
              st.main = p;
              st.ready = true;
              var held = st.pending;
              st.pending = null;
              if (held) load(held.doc, held.at, held.play);
            } else { st.pre = p; }
          },
          onStateChange: function (ev) { onState(which, ev && ev.data); },
          onError: function (ev) { onError(which, ev && ev.data); }
        }
      });
      if (which === 'main') { st.main = p; }
      else { st.pre = p; try { p.mute(); } catch (e) {} }
      return p;
    });
  }

  function onState(which, code) {
    if (which !== 'main') return;
    st.playing = code === 1;
    if (code === 1) {
      /* the track is running: the duration is known now, and the document may
         not have it yet */
      noteDuration();
      st.quiet = '';
      paint();
    }
    if (code === 0) { ended(); return; }
    if (code === 2) { paint(); }
  }

  function onError(which, code) {
    if (which !== 'main') return;
    /* 100 gone, 101/150 the owner refuses embedding, 2 a malformed id, 5 the
       player gave up, 153 no referer: none of them is fixed by waiting, and a
       site song that sits on one is a site with no song. Say it once, move on. */
    var reasons = {
      2: T('الرابط مش مظبوط.', 'That link is not right.'),
      5: T('المشغّل مش قادر يشغّل الأغنية دي.', 'The player could not play this song.'),
      100: T('الأغنية اتشالت أو خاصة.', 'That song is gone or private.'),
      101: T('صاحب الأغنية مانع تشغيلها على مواقع تانية.', 'The owner does not allow this song on other sites.'),
      150: T('صاحب الأغنية مانع تشغيلها على مواقع تانية.', 'The owner does not allow this song on other sites.'),
      153: T('المزوّد رفض الطلب.', 'The provider refused the request.')
    };
    st.quiet = reasons[code] || T('مش قادر أشغّل الأغنية دي.', 'Could not play that song.');
    paint();
    /* A track that will not play is not retried for ever. The same id is given
       up on once per session, and a one-track album has nowhere to advance to:
       without this, a broken song advanced to itself every second and a half,
       writing the document each time - and this site's Firestore quota is
       already the thing that takes it down. */
    var bad = String((st.doc && st.doc.videoId) || '');
    if (!bad) return;
    st.failed[bad] = true;
    var all = (st.tracks || []).map(function (t) { return t.videoId; });
    var dead = all.length && all.every(function (v) { return st.failed[v]; });
    /* every song in the album refusing to play: the honest end state is a
       stopped document, never a clock running over silence */
    if (dead || all.length <= 1) { setTimeout(function () { stopAll(); }, 800); return; }
    if (st.retried === bad) { setTimeout(function () { stopAll(); }, 800); return; }
    st.retried = bad;
    setTimeout(function () { advance('error'); }, 1200);
  }

  /* the position the player is really at, or null when it cannot say yet */
  function localPos() {
    var p = st.main;
    if (!p || !p.getCurrentTime) return null;
    try {
      var c = p.getCurrentTime();
      return typeof c === 'number' && c >= 0 ? c : null;
    } catch (e) { return null; }
  }
  function localDur() {
    var p = st.main;
    if (!p || !p.getDuration) return 0;
    try { return num(p.getDuration()); } catch (e) { return 0; }
  }

  /* the one place a track is put into the player that is heard */
  function load(doc, at, andPlay) {
    var id = String(doc.videoId || '');
    if (!/^[A-Za-z0-9_-]{11}$/.test(id)) return;
    var start = Math.max(0, Number(at) || 0);
    if (!st.main) {
      makePlayer('songPlayerA', 'main').then(function () { load(doc, start, andPlay); });
      return;
    }
    /* a command sent to a player that has not reported ready is answered with
       error 2, "that link is not right", which is a lie about a link that is
       fine: the load waits for the player instead */
    if (!st.ready) { st.pending = { doc: doc, at: start, play: andPlay }; return; }
    st.video = id;
    st.quiet = '';
    try {
      if (andPlay) st.main.loadVideoById({ videoId: id, startSeconds: start });
      else { st.main.cueVideoById({ videoId: id, startSeconds: start }); st.playing = false; }
    } catch (e) {}
    if (!st.hear || st.muted) { try { st.main.mute(); } catch (e) {} }
    else { try { st.main.unMute(); st.main.setVolume(100); } catch (e) {} }
  }

  function seek(at) {
    if (!st.main || !st.main.seekTo) return;
    try { st.main.seekTo(Math.max(0, at), true); } catch (e) {}
  }

  function startSound(at) {
    if (!st.main) return;
    try {
      st.main.unMute();
      st.main.setVolume(100);
    } catch (e) {}
    if (at != null) seek(at);
    try { st.main.playVideo(); } catch (e) {}
  }

  function stopSound() {
    if (!st.main || !st.main.pauseVideo) return;
    try { st.main.pauseVideo(); } catch (e) {}
  }

  /* the next track, cued in the hidden player */
  function preload(doc) {
    var next = nextTrack(doc);
    if (!next) { st.preFor = ''; return; }
    if (st.preFor === next.videoId) return;
    var id = String(next.videoId || '');
    if (!/^[A-Za-z0-9_-]{11}$/.test(id)) return;
    st.preFor = id;
    if (!st.pre) { makePlayer('songPlayerB', 'pre').then(function () { preload(doc); }); return; }
    try { st.pre.mute(); st.pre.cueVideoById({ videoId: id }); } catch (e) { st.preFor = ''; }
  }

  /* ---- following the document ------------------------------------------- */
  function applyDoc(doc) {
    var first = !st.seen;
    st.seen = true;
    var prev = st.doc;
    st.doc = doc || null;
    if (!doc || !doc.videoId) {
      stopSound();
      st.video = '';
      st.preFor = '';
      paint();
      return;
    }
    var at = pos(doc);
    var changed = String(doc.videoId) !== String(st.video || (prev && prev.videoId) || '');
    if (!st.main) {
      /* the player is built on the first document, and a person who has not
         pressed anything hears nothing: the browser would refuse it anyway */
      makePlayer('songPlayerA', 'main').then(function () {
        load(doc, at, !!doc.playing && st.hear && !st.muted);
        preload(doc);
        paint();
      });
      paint();
      return;
    }
    if (changed) {
      /* a different song: into the player that is already there, so the press
         that started the site's song still counts as the gesture */
      load(doc, at, !!doc.playing && st.hear && !st.muted);
    } else if (!!doc.playing !== !!st.playing) {
      if (doc.playing) {
        if (st.hear && !st.muted) startSound(at); else stopSound();
      } else {
        stopSound();
        seek(at);
      }
    } else if (doc.playing && st.hear && !st.muted) {
      var here = localPos();
      if (here != null && Math.abs(here - at) > TOL) seek(at);
    } else if (!doc.playing) {
      seek(at);
    }
    preload(doc);
    paint();
  }

  /* ---- joining, and the two verbs that are everyone's -------------------
   * The write is for everyone; the sound is the person's. A control that leaves
   * the person who pressed it silent is a control that does not work, so every
   * transport press joins this device in the same action, before the write. */
  function joinHere(at) {
    st.hear = true;
    st.muted = false;
    if (st.main) {
      try { st.main.unMute(); st.main.setVolume(100); } catch (e) {}
    }
    if (at != null) seek(at);
  }

  function currentAlbumId() {
    var doc = st.doc || {};
    return String(doc.albumId || st.albumId || (st.albums[0] && st.albums[0].id) || '');
  }

  /* start a track for the whole site. `videoId` is the song; the title and the
     album travel with it, so every other screen has the name without a lookup */
  function playTrack(videoId, force) {
    var id = String(videoId || '');
    if (!/^[A-Za-z0-9_-]{11}$/.test(id)) return;
    var b = backend();
    if (!b || !b.songSet) { toast(T('الصفحة مش موصولة بالسيرفر.', 'The page is not connected to the server.')); return; }
    var it = fromAlbum(id);
    var doc = st.doc || {};
    if (!force && doc.videoId === id && doc.playing) { joinHere(pos(doc)); paint(); return; }
    /* the press is the gesture the browser wants, so the sound starts here and
       not a promise later: a player started after the gesture is over is the
       silence this used to leave behind */
    var already = !!st.main && st.video === id;
    joinHere(already ? null : 0);
    if (already) { try { st.main.playVideo(); } catch (e) {} }
    var payload = {
      videoId: id,
      title: it && it.title ? String(it.title).slice(0, 120) : '',
      dur: doc.videoId === id ? num(doc.dur) : 0,
      at: 0,
      playing: true,
      albumId: currentAlbumId()
    };
    b.songSet(payload).then(function () {
      /* this screen moves at once rather than waiting for its own snapshot */
      var pressedAt = Date.now();
      var local = {
        videoId: id, title: payload.title, dur: payload.dur, at: 0, playing: true,
        albumId: payload.albumId, by: me() ? me().uid : '', byName: me() ? me().name : '',
        startedAt: { toMillis: function () { return pressedAt; } }
      };
      st.doc = local;
      applyDoc(local);
    }).catch(function (err) { refused(err); });
  }

  function toggleGlobal() {
    var doc = st.doc;
    if (!doc || !doc.videoId) {
      /* nothing playing yet: start the album's first song for everyone */
      if (st.tracks.length) { playTrack(st.tracks[0].videoId, true); return; }
      openSheet();
      return;
    }
    if (doc.playing) stopAll();
    else resumeAll();
  }

  function stopAll() {
    var doc = st.doc || {};
    if (!doc.videoId) return;
    var b = backend();
    if (!b || !b.songSet) return;
    var at = pos(doc);
    b.songSet({
      videoId: doc.videoId, title: doc.title || '', dur: num(doc.dur),
      at: at, playing: false, albumId: doc.albumId || ''
    }).then(function () {
      var stoppedAt = Date.now();
      st.doc = { videoId: doc.videoId, title: doc.title || '', dur: num(doc.dur), at: at, playing: false, albumId: doc.albumId || '', startedAt: { toMillis: function () { return stoppedAt; } } };
      applyDoc(st.doc);
    }).catch(function (err) { refused(err); });
  }

  function resumeAll() {
    var doc = st.doc || {};
    if (!doc.videoId) return;
    var b = backend();
    if (!b || !b.songSet) return;
    var at = pos(doc);
    joinHere(at);
    if (st.main && st.video === doc.videoId) { try { st.main.playVideo(); } catch (e) {} }
    b.songSet({
      videoId: doc.videoId, title: doc.title || '', dur: num(doc.dur),
      at: at, playing: true, albumId: doc.albumId || ''
    }).then(function () {
      var resumedAt = Date.now();
      st.doc = { videoId: doc.videoId, title: doc.title || '', dur: num(doc.dur), at: at, playing: true, albumId: doc.albumId || '', startedAt: { toMillis: function () { return resumedAt; } } };
      applyDoc(st.doc);
    }).catch(function (err) { refused(err); });
  }

  function refused(err) {
    var code = String((err && (err.code || err.message)) || '');
    toast(/permission-denied|insufficient/i.test(code)
      ? T('مش مسموح لك تغيّر الأغنية.', 'You are not allowed to change the song.')
      : T('مش قادر أحدّث الأغنية. جرّب تاني.', 'Could not update the song. Try again.'));
  }

  /* ---- mute and the personal join ---------------------------------------
   * Nothing here writes. A person who has just arrived has the sound off; the
   * press that turns it on seeks to where the site is and starts this device
   * only, so the room is not restarted and nobody else hears anything change. */
  function toggleHear() {
    if (st.hear && !st.muted) {
      st.hear = false;
      st.muted = true;
      if (st.main) { try { st.main.mute(); } catch (e) {} }
      try { localStorage.setItem(STORE_HEAR, '0'); } catch (e) {}
      paint();
      return;
    }
    st.hear = true;
    st.muted = false;
    try { localStorage.setItem(STORE_HEAR, '1'); } catch (e) {}
    var doc = st.doc;
    if (!doc || !doc.videoId) { paint(); return; }
    var at = pos(doc);
    if (!st.main) { load(doc, at, true); paint(); return; }
    if (st.video !== doc.videoId) { load(doc, at, true); paint(); return; }
    if (doc.playing) startSound(at);
    else { seek(at); }
    paint();
  }

  /* ---- the end of a track -----------------------------------------------
   * One transaction, guarded on the track and the instant the caller saw, so
   * two screens reaching the end together cannot skip two tracks: the second
   * one finds a document that no longer matches and writes nothing. The next
   * track starts where this one ended, so the site's clock has no hole in it. */
  function nextTrack(doc) {
    var list = st.tracks || [];
    if (!list.length) return null;
    var i = -1;
    for (var k = 0; k < list.length; k++) if (list[k].videoId === doc.videoId) i = k;
    if (i < 0) return list[0];
    return list[(i + 1) % list.length];
  }

  function ended() {
    advance('end');
  }

  function advance(reason) {
    var doc = st.doc;
    if (!doc || !doc.videoId) return;
    /* a failure with nowhere to go is a stop, not a loop */
    if (reason === 'error' && (st.tracks || []).length <= 1) return;
    var now = Date.now();
    if (st.advanceAt && now - st.advanceAt < 1500) return;
    st.advanceAt = now;
    var b = backend();
    if (!b || !b.songAdvance) return;
    var next = nextTrack(doc);
    if (!next) { stopAll(); return; }
    /* the document's own length is the shared truth: the player's measurement
       is only what filled it in the first place, and a screen whose player
       never loaded would otherwise invent a different end time */
    var dur = num(doc.dur) || localDur();
    var at = Number(doc.at) || 0;
    var startMs = ms(doc.startedAt) + Math.max(0, dur - at) * 1000;
    /* the end of the track is in the past (this screen woke up late, or the
       duration was unknown): the next one starts now rather than half way in */
    if (!(startMs > now)) startMs = now;
    var payload = {
      videoId: String(next.videoId),
      title: next.title ? String(next.title).slice(0, 120) : '',
      dur: 0, at: 0, playing: true,
      albumId: doc.albumId || st.albumId || '',
      startedAtMs: startMs
    };
    b.songAdvance(String(doc.videoId), ms(doc.startedAt), payload).then(function (r) {
      if (r !== 'written') return;   /* somebody else moved the site on: follow it */
      var local = {
        videoId: payload.videoId, title: payload.title, dur: 0, at: 0, playing: true,
        albumId: payload.albumId, by: me() ? me().uid : '', byName: me() ? me().name : '',
        startedAt: { toMillis: function () { return startMs; } }
      };
      st.doc = local;
      /* this screen moves at once instead of waiting for the snapshot: the
         player is the one that is already there, loaded with the next song in
         the same breath the old one ended */
      load(local, 0, st.hear && !st.muted);
      preload(local);
      paint();
    }).catch(function () { /* the snapshot is still the truth; nothing to do */ });
  }

  /* the length of the track, written once by the first screen that measured it,
     guarded the same way so it can never land on a different song */
  function noteDuration() {
    var doc = st.doc;
    if (!doc || !doc.videoId) return;
    var d = localDur();
    if (!d) return;
    if (num(doc.dur) && Math.abs(num(doc.dur) - d) < 1.5) return;
    var b = backend();
    if (!b || !b.songDur) return;
    /* the length is a fact about the track, so the write is guarded on the
       track and nothing else: guarding it on the start instant as well refused
       every write that came a moment after the document's own stamp, which is
       exactly when the player learns the length */
    b.songDur(String(doc.videoId), Math.round(d)).catch(function () {});
  }

  /* ---- adding and removing songs ----------------------------------------
   * The list is the room's album: adding a song here is adding it there, so
   * the album a person edits in one place is the album they see in the other */
  function parseLink(text) {
    var raw = String(text || '').trim();
    if (!raw) return '';
    var found = raw.match(/https?:\/\/[^\s"'<>]+/i);
    var s = found ? found[0].replace(/[.,;:!?]+$/, '') : raw;
    var m;
    if ((m = /(?:youtube\.com|youtube-nocookie\.com)\/(?:watch\?(?:[^#\s]*&)?v=|embed\/|shorts\/|live\/|v\/)([A-Za-z0-9_-]{11})/i.exec(s))) return m[1];
    if ((m = /youtu\.be\/([A-Za-z0-9_-]{11})/i.exec(s))) return m[1];
    if (/^[A-Za-z0-9_-]{11}$/.test(s)) return s;
    return '';
  }

  function addSong(raw) {
    var b = backend();
    var id = parseLink(raw);
    if (!b || !b.addAlbumItem) return;
    if (!id) {
      toast(T('حط لينك أغنية من يوتيوب.', 'Paste a YouTube song link.'));
      return;
    }
    var albumId = currentAlbumId();
    if (!albumId) { toast(T('مفيش ألبوم في الروم ده.', 'There is no album in this room yet.')); return; }
    if ((st.tracks || []).some(function (t) { return t.videoId === id; })) {
      toast(T('الأغنية دي في الألبوم خلاص.', 'That song is already in the album.'));
      return;
    }
    var who = me();
    var rank = (st.tracks.length ? st.tracks[st.tracks.length - 1].rank : '');
    /* the same base-62 order the album uses: after the last song */
    rank = rank ? rank + 'V' : 'V';
    b.addAlbumItem(albumId, {
      videoId: id, title: '', rank: rank,
      addedBy: who ? who.uid : '', addedByName: who ? who.name : ''
    }).then(function (ref) {
      var newId = ref && ref.id ? ref.id : '';
      return fetch('https://www.youtube.com/oembed?format=json&url=' + encodeURIComponent('https://www.youtube.com/watch?v=' + id), { mode: 'cors', credentials: 'omit' })
        .then(function (r) { return r.ok ? r.json() : null; })
        .then(function (j) { return j && j.title ? String(j.title).slice(0, 90) : ''; })
        .catch(function () { return ''; })
        .then(function (title) { if (title && newId && b.updateAlbumItem) return b.updateAlbumItem(albumId, newId, { title: title }); });
    }).catch(function (err) { refused(err); });
  }

  function removeTrack(videoId) {
    var b = backend();
    var albumId = currentAlbumId();
    if (!b || !b.deleteAlbumItem || !albumId) return;
    var id = '';
    (st.tracks || []).forEach(function (t) { if (t.videoId === videoId) id = t.id; });
    if (!id) return;
    b.deleteAlbumItem(albumId, id).catch(function (err) { refused(err); });
  }

  /* ---- the album behind the list ---------------------------------------- */
  function subscribeAlbums() {
    var b = backend();
    if (!b || !b.onAlbums) return;
    if (st.unsubAlbums) { try { st.unsubAlbums(); } catch (e) {} st.unsubAlbums = null; }
    st.unsubAlbums = b.onAlbums('general', function (list) {
      st.albums = (list || []).slice().sort(function (x, y) {
        return (Number(x.createdAt) || 0) - (Number(y.createdAt) || 0);
      });
      var doc = st.doc || {};
      var want = String(doc.albumId || st.albumId || (st.albums[0] && st.albums[0].id) || '');
      if (want && want !== st.albumId) { st.albumId = want; subscribeItems(want); }
      else if (!want && st.albumId) { st.albumId = ''; subscribeItems(''); }
      if (st.sheet && !st.dragging) renderSheet();
    });
  }

  function subscribeItems(albumId) {
    var b = backend();
    if (st.unsubItems) { try { st.unsubItems(); } catch (e) {} st.unsubItems = null; }
    st.tracks = [];
    if (!b || !b.onAlbumItems || !albumId) { if (st.sheet) renderSheet(); return; }
    st.unsubItems = b.onAlbumItems(albumId, function (list) {
      st.tracks = (list || []).slice().sort(function (x, y) {
        var rx = String(x.rank || ''), ry = String(y.rank || '');
        if (rx !== ry) return rx < ry ? -1 : 1;
        return (Number(x.createdAt) || 0) - (Number(y.createdAt) || 0);
      }).map(function (it) {
        return { id: it.id, videoId: String(it.videoId || ''), title: String(it.title || ''), rank: String(it.rank || '') };
      });
      /* the strip's name may have been waiting for this list */
      paint();
      if (st.sheet && !st.dragging) renderSheet();
      var doc = st.doc;
      if (doc && doc.videoId) preload(doc);
    });
  }

  /* ---- the clock -------------------------------------------------------- */
  function tick() {
    if (!st.doc || !st.doc.videoId) { paint(); return; }
    var doc = st.doc;
    /* the length is written from the player, and a write that lost a race is
       tried again here every second instead of once at the moment the track
       loaded: a track whose length never reached the document could never end,
       which is a clock that runs to four minutes on a two minute song */
    if (doc.playing && !num(doc.dur)) noteDuration();
    /* the end of a track, whichever length is known: the document's, or the one
       this screen's own player measured. Without the second, a document still
       carrying dur 0 could never be past its end, so nothing ever advanced. */
    var len = num(doc.dur) || localDur();
    if (doc.playing && len && posRaw(doc) > len + 2) {
      /* only a screen whose own player is at the end may move the site on: the
         position above is measured with this device's clock, and a device a
         minute fast would otherwise end everybody's song a minute early. A
         screen that woke from sleep has already been put back on the document's
         second by the seek below, so it reaches this with the player at the end */
      var at = localPos();
      if (at != null && at > len - 3) { advance('stale'); return; }
    }
    /* the site is playing and this device was told to hear it, but the player
       is not running: nudge it, and say so if it keeps refusing */
    if (doc.playing && st.hear && !st.muted && st.main) {
      var here = localPos();
      var s = null;
      try { s = st.main.getPlayerState ? st.main.getPlayerState() : null; } catch (e) {}
      var want = pos(doc);
      /* A player that is buffering has no position worth correcting yet: the
         seek would throw the buffer away and start the wait over. Every other
         state is corrected, because a screen a fraction of a second off the
         document is a screen the room hears behind. */
      if (here != null && s !== 3 && Math.abs(here - want) > TOL && Date.now() - st.seekAt > SEEK_GAP) {
        st.seekAt = Date.now();
        seek(want);
      }
      if (s !== null && s !== 1 && s !== 3 && s !== -1) {
        try { st.main.playVideo(); } catch (e) {}
      }
    }
    paint();
  }

  function startClock() {
    if (st.timer) return;
    st.timer = setInterval(tick, TICK);
  }

  /* ---- the System chat screen ------------------------------------------
   * The same state, in the owner's chat, with the two verbs that are
   * everyone's and the door to the list. */
  function paintSys() {
    var box = document.getElementById('sysSongNow');
    if (!box) return;
    var doc = st.doc;
    var name = document.getElementById('sysSongName');
    var sub = document.getElementById('sysSongSub');
    var state = document.getElementById('sysSongState');
    if (!doc || !doc.videoId) {
      if (name) name.textContent = T('مفيش أغنية', 'No song');
      if (sub) sub.textContent = T('اختار أغنية من القايمة تحت.', 'Pick one from the list below.');
      if (state) state.textContent = '';
      return;
    }
    var p = parts(doc);
    if (name) name.textContent = p.name;
    if (sub) sub.textContent = [p.artist, fmt(pos(doc)) + (num(doc.dur) ? ' / ' + fmt(num(doc.dur)) : '')].filter(Boolean).join(' · ');
    if (state) state.textContent = doc.playing ? T('شغالة', 'Playing') : T('واقفة', 'Stopped');
  }

  S.sysCommand = function () {
    if (!bridge || !bridge.sys) return;
    var doc = st.doc || {};
    var rows = (st.tracks || []).map(function (it) {
      return '<div class="sys-row"><span class="sys-who">' + esc(it.title || T('أغنية من الألبوم', 'A song from the album')) + '</span>' +
        '<span class="sys-row-acts">' + bridge.sys.btn(T('شغّل للكل', 'Play for everyone'), 'song-track', { v: it.videoId }, 'small') + '</span></div>';
    }).join('');
    var acts = bridge.sys.btn(doc.playing ? T('وقّف للكل', 'Stop for everyone') : T('شغّل للكل', 'Play for everyone'), 'song-toggle', null, 'primary') +
      bridge.sys.btn(T('افتح القايمة', 'Open the list'), 'song-list', null) +
      bridge.sys.btn(T('رجوع', 'Back'), 'back');
    bridge.sys.screen('<section class="sys-screen">' +
      '<header class="sys-screen-head"><strong>' + esc(T('أغنية الموقع', "The site's song")) + '</strong>' +
      '<span class="sys-count" id="sysSongState"></span></header>' +
      '<p class="sys-note">' + esc(T('أغنية واحدة لكل الموقع. التشغيل والوقف لكل الناس، والصوت لكل واحد لوحده.',
        'One song for the whole site. Play and stop are for everyone; the sound is each person\'s own.')) + '</p>' +
      '<div class="sys-rows"><div class="sys-row"><span class="sys-who" id="sysSongNow"><strong id="sysSongName"></strong><em id="sysSongSub"></em></span></div></div>' +
      (rows ? '<div class="sys-rows">' + rows + '</div>' : '<p class="sys-note">' + esc(T('الألبوم فاضي.', 'The album is empty.')) + '</p>') +
      '<div class="sys-acts">' + acts + '</div></section>',
      { label: T('أغنية الموقع', "The site's song"), text: T('الشاشة اتقفلت. افتحها تاني.', 'The screen closed. Open it again.'),
        buttons: [{ label: T('افتح', 'Open'), act: 'song-screen' }] });
    paintSys();
  };

  /* the buttons that live inside that screen; returns true when it was one of
   * ours, so app.js does not have to know them */
  S.sysAct = function (act, btn) {
    if (act === 'song-screen') { S.sysCommand(); return true; }
    if (act === 'song-toggle') { toggleGlobal(); setTimeout(paintSys, 400); return true; }
    if (act === 'song-list') { openSheet(); return true; }
    if (act === 'song-track') {
      var v = btn && btn.getAttribute ? btn.getAttribute('data-v') : '';
      if (v) playTrack(v, true);
      setTimeout(paintSys, 400);
      return true;
    }
    return false;
  };

  /* ---- boot ------------------------------------------------------------- */
  S.init = function (opts) {
    bridge = opts || {};
    try { st.hear = localStorage.getItem(STORE_HEAR) === '1'; } catch (e) { st.hear = false; }
    /* the sound starts off on every load: the browser would refuse it anyway,
       and a site that starts talking the moment a page opens is worse */
    st.hear = false;
    st.muted = !st.hear;
    var b = backend();
    if (!b || !b.onSong) return;
    b.onSong(function (doc, err) {
      if (err) { return; }
      applyDoc(doc);
      startClock();
    });
    subscribeAlbums();
    startClock();
    window.addEventListener('online', function () { resync(); });
    document.addEventListener('visibilitychange', function () { if (!document.hidden) resync(); });
  };

  /* a device that comes back from a dead connection or a background tab asks
     the document again: the state is the page's, not the player's */
  function resync() {
    var b = backend();
    if (!b || !b.getSong) return;
    b.getSong().then(function (doc) { if (doc) applyDoc(doc); }).catch(function () {});
  }
  S.resync = resync;

  /* app.js says when a room's video takes the sound: the site's song steps
     aside on this device only, and comes back when the video is done */
  S.roomBusy = function (busy) {
    if (busy) {
      if (st.playing) stopSound();
      return;
    }
    var doc = st.doc;
    if (doc && doc.videoId && doc.playing && st.hear && !st.muted) startSound(pos(doc));
  };

  S.state = function () {
    return {
      doc: st.doc, tracks: st.tracks.length, hear: st.hear, muted: st.muted,
      playing: st.playing, video: st.video, pos: st.doc ? pos(st.doc) : 0
    };
  };
}();
