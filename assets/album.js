/* Nokveth Chat — the shared album.
 *
 * One album is a list of songs a room keeps: one YouTube link per song, in an
 * order the room can change, with a name the room can change. Everybody in the
 * room adds, renames, reorders and removes; the album itself is deleted by the
 * person who made it or by the room's supervisor.
 *
 * Nothing here plays anything. The room already has one player, the watch
 * player, and an album is played by handing it a song: app.js writes the watch
 * document with `audioOnly` and `albumId` on it, mounts the same YouTube API
 * player it mounts for a video, and keeps the picture out of the layout. That
 * is why this file owns the list and the sheet, and app.js owns the sound.
 *
 * The order is a string per song, not a position number, so two people moving
 * two songs at the same moment never rewrite each other's list. A tie is broken
 * by when the song was added and then by its document id, so the order a room
 * sees is the same on every screen even when two ranks collide.
 */
!function () {
  'use strict';

  var A = window.NokvethAlbum = {};

  /* what app.js hands over at boot: the backend, who is looking, and the two
     verbs that make sound (play a song, stop the room). Nothing here reaches
     into app.js's own variables. */
  var bridge = null;

  var state = {
    roomKey: '',
    albumId: '',
    albums: [],
    items: [],
    open: false,
    /* the delete question is asked in the sheet, not in a browser dialog */
    confirmDelete: false,
    unsubAlbums: null,
    unsubItems: null,
    /* which album the songs below belong to: without this the sheet opened on
       the room's first album with its list never subscribed, so an album with
       songs in it said «الألبوم فاضي» until its chip was pressed */
    itemsFor: '',
    /* the album the room is playing right now, kept subscribed even with the
       sheet closed, because the queue has to know what comes next */
    following: '',
    followingItems: [],
    unsubFollowing: null,
    current: null,
    typing: false
  };

  /* ---- text ------------------------------------------------------------- */
  function ar() {
    return !(window.NokvethI18n && window.NokvethI18n.lang && window.NokvethI18n.lang() === 'en');
  }
  function T(arText, enText) { return ar() ? arText : enText; }
  function esc(v) {
    return String(v == null ? '' : v).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function toast(text) {
    if (bridge && bridge.toast) bridge.toast(text);
  }
  function backend() { return bridge && bridge.backend ? bridge.backend() : null; }
  function me() { return bridge && bridge.me ? bridge.me() : null; }

  /* ---- a link is a song -------------------------------------------------
   * One address, one song. A playlist is refused on purpose: the album's whole
   * point is that a person chose the order, and a playlist would arrive with an
   * order of its own that this page cannot read without a YouTube key. */
  var YT_ID = /^[A-Za-z0-9_-]{11}$/;

  function parseLink(text) {
    var raw = String(text || '').trim();
    if (!raw) return { error: 'empty' };
    var found = raw.match(/https?:\/\/[^\s"'<>]+/i);
    var s = found ? found[0].replace(/[.,;:!?]+$/, '') : raw;
    var m;
    var id = '';
    if ((m = /(?:youtube\.com|youtube-nocookie\.com)\/(?:watch\?(?:[^#\s]*&)?v=|embed\/|shorts\/|live\/|v\/)([A-Za-z0-9_-]{11})/i.exec(s))) {
      id = m[1];
    } else if ((m = /youtu\.be\/([A-Za-z0-9_-]{11})/i.exec(s))) {
      id = m[1];
    } else if (YT_ID.test(s)) {
      id = s;
    }
    if (id) return { id: id };
    /* a list with no song in it, or a song link that only carries a list */
    if (/[?&]list=/i.test(s) || /youtube\.com\/playlist/i.test(s)) return { error: 'playlist' };
    return { error: 'notyoutube' };
  }

  /* the provider's own name for the song: no key, no quota, and the same call
     the room's video cards already make */
  function fetchTitle(id) {
    var url = 'https://www.youtube.com/oembed?format=json&url=' +
      encodeURIComponent('https://www.youtube.com/watch?v=' + id);
    return fetch(url, { mode: 'cors', credentials: 'omit' })
      .then(function (r) { return r.ok ? r.json() : null; })
      .then(function (j) { return j && j.title ? String(j.title).slice(0, 90) : ''; })
      .catch(function () { return ''; });
  }

  function thumbOf(videoId) {
    return videoId ? 'https://i.ytimg.com/vi/' + videoId + '/mqdefault.jpg' : '';
  }

  /* ---- the order --------------------------------------------------------
   * A rank is a base-62 fraction: the strings sort in the order the room sees,
   * and a song that moves gets a rank between its new neighbours. Nothing else
   * is touched, so two people moving two songs at the same moment write two
   * different documents and neither can destroy the other's list.
   *
   * Three moves are all this needs: a rank below the first song, a rank above
   * the last, and a rank between two. "Between" can run out of room when two
   * neighbours are already adjacent ('0' and '00'), and that is what re-ranking
   * is for: the whole list is respaced in one pass, rarely, and the move is
   * retried. */
  var DIGITS = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz';
  var MID = 31;                                  /* 'V', the middle digit */
  var MAX_RANK = 32;

  /* a rank strictly between a and b, both given, a < b. Empty string means
     there is no room left between them. */
  function midRank(a, b) {
    a = String(a || '');
    b = String(b || '');
    var out = '';
    var i = 0;
    while (i < 60) {
      var da = i < a.length ? DIGITS.indexOf(a.charAt(i)) : -1;
      var db = i < b.length ? DIGITS.indexOf(b.charAt(i)) : DIGITS.length;
      if (db - da > 1) return out + DIGITS.charAt((da + db) >> 1);
      if (da < 0) {
        /* a has ended, so every extension of it is above a. Going deeper under
           a zero keeps us below b; a digit below b's ends it. */
        if (db === DIGITS.length) return '';
        if (db === 0) { out += DIGITS.charAt(0); i++; continue; }
        return out + DIGITS.charAt(0);
      }
      if (db === DIGITS.length) return '';
      /* equal digits: keep a's and look one digit deeper */
      out += DIGITS.charAt(da);
      i++;
    }
    return '';
  }

  /* a rank below b. Empty string means b is the smallest rank there is. */
  function rankBelow(b) {
    b = String(b || '');
    if (!b) return DIGITS.charAt(MID);
    var i = b.length - 1;
    while (i >= 0 && b.charAt(i) === DIGITS.charAt(0)) i--;
    if (i < 0) return b.length > 1 ? b.slice(0, -1) : '';
    return b.slice(0, i) + DIGITS.charAt(0);
  }

  /* a rank above a */
  function rankAfter(a) {
    a = String(a || '');
    if (!a) return DIGITS.charAt(MID);
    var i = a.length - 1;
    var d = DIGITS.indexOf(a.charAt(i));
    if (d < DIGITS.length - 1) return a.slice(0, i) + DIGITS.charAt(d + 1);
    return a + DIGITS.charAt(MID);
  }

  /* the rank for a song landing at `index` in `list` (the list without it) */
  function rankAt(list, index) {
    if (!list.length) return DIGITS.charAt(MID);
    if (index <= 0) return rankBelow(list[0].rank);
    if (index >= list.length) return rankAfter(list[list.length - 1].rank);
    return midRank(list[index - 1].rank, list[index].rank);
  }

  function rankAtEnd(list) {
    return rankAfter(list.length ? list[list.length - 1].rank : '');
  }

  /* no room left between two neighbours, or the ranks are getting long: give
     the whole list even spacing in one pass and carry on. Rare by design, and
     every rank is written in the same breath, so a screen that is open sees one
     clean order rather than a half-moved list. */
  function reRank(albumId, list, then) {
    var b = backend();
    if (!b || !albumId) { if (then) then(); return; }
    var rank = '';
    var jobs = [];
    list.forEach(function (it) {
      rank = rankAfter(rank);
      it.rank = rank;
      jobs.push(b.updateAlbumItem(albumId, it.id, { rank: rank }).catch(function () {}));
    });
    Promise.all(jobs).then(function () { if (then) then(); });
  }

  function sortItems(list) {
    return list.slice().sort(function (x, y) {
      var rx = String(x.rank || '');
      var ry = String(y.rank || '');
      if (rx !== ry) return rx < ry ? -1 : 1;
      var cx = Number(x.createdAt) || 0;
      var cy = Number(y.createdAt) || 0;
      if (cx !== cy) return cx - cy;
      return String(x.id) < String(y.id) ? -1 : 1;
    });
  }

  function stamp(v) {
    if (v && v.toMillis) return v.toMillis();
    if (v && v.seconds) return v.seconds * 1000;
    if (typeof v === 'number') return v;
    return 0;
  }

  function clean(list) {
    return sortItems((list || []).map(function (it) {
      return {
        id: it.id,
        videoId: String(it.videoId || ''),
        title: String(it.title || ''),
        rank: String(it.rank || ''),
        addedBy: String(it.addedBy || ''),
        addedByName: String(it.addedByName || ''),
        createdAt: stamp(it.createdAt)
      };
    }));
  }

  /* ---- the room's albums ------------------------------------------------ */
  function subscribeAlbums() {
    var b = backend();
    if (!b || !b.onAlbums) return;
    if (state.unsubAlbums) { try { state.unsubAlbums(); } catch (e) {} state.unsubAlbums = null; }
    state.unsubAlbums = b.onAlbums(state.roomKey, function (list) {
      state.albums = (list || []).slice().sort(function (x, y) {
        return (Number(x.createdAt) || 0) - (Number(y.createdAt) || 0);
      });
      if (!state.albumId && state.albums.length) state.albumId = state.albums[0].id;
      if (state.albumId && !state.albums.some(function (a) { return a.id === state.albumId; })) {
        state.albumId = state.albums.length ? state.albums[0].id : '';
      }
      /* the album that ends up selected is the one whose songs are shown, so
         it has to be subscribed here and not only when its chip is pressed */
      if (state.albumId && state.itemsFor !== state.albumId) subscribeItems(state.albumId);
      else if (!state.albumId && state.itemsFor) subscribeItems('');
      if (state.open) render();
    });
  }

  function subscribeItems(albumId) {
    var b = backend();
    if (state.unsubItems) { try { state.unsubItems(); } catch (e) {} state.unsubItems = null; }
    state.itemsFor = albumId || '';
    state.items = [];
    if (!b || !b.onAlbumItems || !albumId) return;
    state.unsubItems = b.onAlbumItems(albumId, function (list) {
      state.items = clean(list);
      if (state.open) render();
    });
  }

  function currentAlbum() {
    for (var i = 0; i < state.albums.length; i++) {
      if (state.albums[i].id === state.albumId) return state.albums[i];
    }
    return null;
  }

  /* ---- what plays next --------------------------------------------------
   * Called by app.js when a song ends. The list is the live one, so a song
   * somebody added a second ago is in the queue without anyone pressing
   * anything again. */
  A.follow = function (albumId) {
    var b = backend();
    if (state.following === albumId && state.unsubFollowing) return;
    if (state.unsubFollowing) { try { state.unsubFollowing(); } catch (e) {} state.unsubFollowing = null; }
    state.following = albumId || '';
    state.followingItems = [];
    if (!albumId || !b || !b.onAlbumItems) return;
    state.unsubFollowing = b.onAlbumItems(albumId, function (list) {
      state.followingItems = clean(list);
      /* the room's strip names the song from this list, and it was drawn
         before the list arrived: tell it the names are here */
      if (bridge && bridge.albumTitles) { try { bridge.albumTitles(); } catch (e) {} }
    });
  };

  /* the song after this one, or null at the end of the album */
  A.nextAfter = function (videoId) {
    var list = state.followingItems;
    for (var i = 0; i < list.length; i++) {
      if (list[i].videoId === videoId) {
        return i + 1 < list.length ? list[i + 1] : null;
      }
    }
    /* the playing song is no longer in the album (somebody removed it): carry
       on with the first one rather than stopping the room */
    return list.length ? list[0] : null;
  };

  A.titleOf = function (videoId) {
    var list = state.followingItems;
    for (var i = 0; i < list.length; i++) if (list[i].videoId === videoId) return list[i].title;
    return '';
  };

  /* ---- writing ---------------------------------------------------------- */
  function addSong(raw, then) {
    var b = backend();
    if (!b) return;
    var parsed = parseLink(raw);
    if (parsed.error) {
      toast(parsed.error === 'playlist'
        ? T('ده لينك قائمة. حط لينك أغنية واحدة.', 'That is a playlist link. Paste one song.')
        : T('مش لينك يوتيوب. حط لينك من يوتيوب أو يوتيوب ميوزيك.', 'Not a YouTube link. Paste one from YouTube or YouTube Music.'));
      return;
    }
    if (state.items.some(function (it) { return it.videoId === parsed.id; })) {
      toast(T('الأغنية دي في الألبوم خلاص.', 'That song is already in the album.'));
      return;
    }
    var albumId = state.albumId;
    var rank = rankAtEnd(state.items);
    if (!rank || rank.length > MAX_RANK) {
      /* the tail of the list is out of room: respace it, then add */
      reRank(albumId, state.items, function () { addSong(raw, then); });
      return;
    }
    var who = me();
    /* the title is asked for in the same breath as the write: the song shows up
       in the list at once under its address, and takes its name a moment later */
    var row = {
      videoId: parsed.id,
      title: '',
      rank: rank,
      addedBy: who ? who.uid : '',
      addedByName: who ? who.name : ''
    };
    b.addAlbumItem(albumId, row).then(function (ref) {
      var id = ref && ref.id ? ref.id : '';
      /* the local list takes the song at once, before the snapshot comes back:
         two links pasted one after the other must not both land on the same
         rank, and the person who pasted them should see them straight away */
      if (id) {
        state.items = sortItems(state.items.concat([{
          id: id, videoId: parsed.id, title: '', rank: rank,
          addedBy: row.addedBy, addedByName: row.addedByName, createdAt: Date.now()
        }]));
        if (state.open) render();
      }
      if (then) then(id);
      return fetchTitle(parsed.id).then(function (title) {
        if (!title || !id) return;
        return b.updateAlbumItem(albumId, id, { title: title });
      });
    }).catch(function (err) {
      toast(friendly(err));
    });
  }

  function friendly(err) {
    var code = err && err.code ? String(err.code) : '';
    if (code.indexOf('permission-denied') > -1) {
      return T('مش مسموح لك تعدّل الألبوم ده.', 'You are not allowed to edit this album.');
    }
    if (code.indexOf('unavailable') > -1 || code.indexOf('network') > -1) {
      return T('النت وقع. جرّب تاني.', 'The connection dropped. Try again.');
    }
    return T('مش قادر أحفظ. جرّب تاني.', 'Could not save. Try again.');
  }

  function moveItem(itemId, toIndex) {
    var b = backend();
    var list = state.items;
    var from = -1;
    for (var i = 0; i < list.length; i++) if (list[i].id === itemId) from = i;
    if (from < 0 || !b) return;
    if (toIndex < 0) toIndex = 0;
    if (toIndex > list.length - 1) toIndex = list.length - 1;
    if (toIndex === from) return;
    /* the neighbours the song will sit between, taken from the list without it */
    var without = list.filter(function (it) { return it.id !== itemId; });
    var moved = list[from];
    var rank = rankAt(without, toIndex);
    if (!rank || rank.length > MAX_RANK) {
      /* no room between those two, or the ranks have grown long: respace the
         list with the song already in its new place, which is the whole move */
      reRank(state.albumId, without.concat([moved]), function () {
        state.items = sortItems(without.concat([moved]));
        render();
      });
      return;
    }
    /* one document changes: everybody else's list is untouched */
    moved.rank = rank;
    state.items = sortItems(without.concat([moved]));
    render();
    b.updateAlbumItem(state.albumId, itemId, { rank: rank }).catch(function (err) {
      toast(friendly(err));
    });
  }

  /* ---- the sheet --------------------------------------------------------
   * The bar is a few pixels tall, so everything a person can do to an album
   * happens here, on a sheet that covers the screen and nothing else. */
  function root() { return document.getElementById('modalRoot'); }

  function close() {
    var r = root();
    if (r) { r.hidden = true; r.innerHTML = ''; }
    state.open = false;
  }
  A.close = close;

  function render() {
    var r = root();
    if (!r) return;
    /* somebody else adding a song must not throw away a link half typed here */
    var typed = document.getElementById('alLink');
    if (typed) state.draft = typed.value;
    var album = currentAlbum();
    var items = state.items;
    var playing = state.current && state.current.albumId === state.albumId ? state.current : null;

    var chips = state.albums.map(function (a) {
      return '<button type="button" class="al-chip' + (a.id === state.albumId ? ' on' : '') +
        '" data-album="' + esc(a.id) + '">' + esc(a.name) + '</button>';
    }).join('');

    var rows = items.map(function (it, i) {
      var isNow = !!(playing && playing.id === it.videoId);
      var label = it.title || T('أغنية يوتيوب', 'A YouTube song');
      return '<li class="al-row' + (isNow ? ' now' : '') + '" data-item="' + esc(it.id) + '" data-i="' + i + '">' +
        '<span class="al-grip" data-grip="1" aria-hidden="true">⋮⋮</span>' +
        '<img class="al-thumb" src="' + esc(thumbOf(it.videoId)) + '" alt="" loading="lazy">' +
        '<span class="al-name" data-name="1" title="' + esc(label) + '">' + esc(label) +
          (it.addedByName ? '<em>' + esc(it.addedByName) + '</em>' : '') + '</span>' +
        '<span class="al-tools">' +
          '<button type="button" data-up="1" aria-label="' + T('فوق', 'Up') + '"' + (i === 0 ? ' disabled' : '') + '>↑</button>' +
          '<button type="button" data-down="1" aria-label="' + T('تحت', 'Down') + '"' + (i === items.length - 1 ? ' disabled' : '') + '>↓</button>' +
          '<button type="button" data-play="1" aria-label="' + T('شغّل', 'Play') + '">▶</button>' +
          '<button type="button" data-del="1" aria-label="' + T('امسح', 'Remove') + '">✕</button>' +
        '</span>' +
      '</li>';
    }).join('');

    var nowLine = '';
    if (playing) {
      nowLine = '<div class="al-now">' +
        '<img class="al-thumb" src="' + esc(thumbOf(playing.id)) + '" alt="">' +
        '<div class="al-now-text"><strong id="alNowTitle"></strong>' +
          '<span>' + esc(playing.byName || '') + '</span></div>' +
        '<button type="button" class="al-btn" id="alToggle">' + (playing.playing ? '⏸' : '▶') + '</button>' +
        '<button type="button" class="al-btn" id="alNext">⏭</button>' +
      '</div>';
    }

    var canDelete = false;
    if (album) {
      var who = me();
      canDelete = !!(who && (album.createdBy === who.uid || (bridge && bridge.canDeleteAlbum && bridge.canDeleteAlbum(album))));
    }

    r.innerHTML =
      '<div class="modal-scrim" id="alScrim"><div class="modal al-sheet" role="dialog" aria-modal="true" aria-label="' +
        esc(T('الألبوم', 'The album')) + '">' +
        '<div class="modal-head">' +
          '<h3>' + esc(T('الألبوم', 'The album')) + '</h3>' +
          '<button type="button" class="icon-btn" id="alClose" aria-label="' + esc(T('إغلاق', 'Close')) + '">✕</button>' +
        '</div>' +
        '<div class="modal-body al-body">' +
          (state.albums.length
            ? '<div class="al-chips">' + chips +
                '<button type="button" class="al-chip add" id="alNew">+ ' + esc(T('ألبوم جديد', 'New album')) + '</button></div>'
            : '') +
          (album
            ? '<div class="al-title-row"><input type="text" id="alName" maxlength="60" value="' + esc(album.name) + '" aria-label="' +
                esc(T('اسم الألبوم', 'Album name')) + '"></div>'
            : (state.albumId
                ? '<p class="al-empty">…</p>'
                : '<p class="al-empty">' + esc(T('لسه مفيش ألبوم في الروم ده.', 'No album in this room yet.')) + '</p>')) +
          (album ? nowLine : '') +
          (album
            ? '<div class="al-add">' +
                '<input type="url" id="alLink" inputmode="url" autocomplete="off" placeholder="' +
                  esc(T('حط لينك أغنية من يوتيوب', 'Paste a YouTube song link')) + '">' +
                '<button type="button" class="al-btn primary" id="alAdd">' + esc(T('ضيف', 'Add')) + '</button>' +
              '</div>'
            : '<div class="al-add"><input type="text" id="alNewName" maxlength="60" placeholder="' +
                esc(T('اسم الألبوم', 'Album name')) + '"><button type="button" class="al-btn primary" id="alCreate">' +
                esc(T('اعمل ألبوم', 'Create album')) + '</button></div>') +
          (album
            ? '<ul class="al-list" id="alList">' + (rows || '<li class="al-empty">' + esc(T('الألبوم فاضي. حط أول لينك.', 'The album is empty. Add the first link.')) + '</li>') + '</ul>'
            : '') +
          (album && canDelete
            ? (state.confirmDelete
                ? '<div class="al-foot al-confirm">' +
                    '<span>' + esc(T('تمسح الألبوم ده لكل الروم؟', 'Delete this album for the whole room?')) + '</span>' +
                    '<button type="button" class="al-btn danger" id="alDeleteYes">' + esc(T('امسح', 'Delete')) + '</button>' +
                    '<button type="button" class="al-btn" id="alDeleteNo">' + esc(T('إلغاء', 'Cancel')) + '</button>' +
                  '</div>'
                : '<div class="al-foot"><button type="button" class="al-btn danger" id="alDelete">' +
                    esc(T('امسح الألبوم', 'Delete the album')) + '</button></div>')
            : '') +
        '</div>' +
      '</div></div>';

    r.hidden = false;
    state.open = true;
    var again = document.getElementById('alLink');
    if (again && state.draft) again.value = state.draft;
    wire(album, items, playing);
  }

  function wire(album, items, playing) {
    var r = root();
    if (!r) return;
    var scrim = document.getElementById('alScrim');
    if (scrim) scrim.addEventListener('click', function (ev) { if (ev.target.id === 'alScrim') close(); });
    var x = document.getElementById('alClose');
    if (x) x.addEventListener('click', close);

    Array.prototype.forEach.call(r.querySelectorAll('[data-album]'), function (btn) {
      btn.addEventListener('click', function () {
        state.confirmDelete = false;
        state.albumId = btn.getAttribute('data-album');
        subscribeItems(state.albumId);
        render();
      });
    });

    var newBtn = document.getElementById('alNew');
    if (newBtn) newBtn.addEventListener('click', function () {
      state.albumId = '';
      state.items = [];
      if (state.unsubItems) { try { state.unsubItems(); } catch (e) {} state.unsubItems = null; }
      render();
      var f = document.getElementById('alNewName');
      if (f) f.focus();
    });

    var createBtn = document.getElementById('alCreate');
    if (createBtn) createBtn.addEventListener('click', createAlbum);
    var nameField = document.getElementById('alNewName');
    if (nameField) nameField.addEventListener('keydown', function (ev) {
      if (ev.key === 'Enter') { ev.preventDefault(); createAlbum(); }
    });

    var name = document.getElementById('alName');
    if (name && album) {
      /* Enter renames. Anything else puts the name back. A field that commits
         when it loses focus takes a name nobody meant to give it, and there is
         no undo: type in it, click the songs, and the album is called something
         else. Escape and a plain blur both revert. */
      var committing = false;
      var commitName = function () {
        var v = String(name.value || '').trim().slice(0, 60);
        if (!v || v === album.name) { name.value = album.name; return; }
        var b = backend();
        if (b) b.renameAlbum(album.id, v).catch(function (err) { toast(friendly(err)); });
      };
      name.addEventListener('keydown', function (ev) {
        if (ev.key === 'Enter') { ev.preventDefault(); committing = true; commitName(); name.blur(); return; }
        if (ev.key === 'Escape') { ev.preventDefault(); name.value = album.name; name.blur(); }
      });
      name.addEventListener('blur', function () {
        if (committing) { committing = false; return; }
        name.value = album.name;
      });
    }

    var link = document.getElementById('alLink');
    var addBtn = document.getElementById('alAdd');
    function doAdd() {
      if (!link || !album) return;
      var v = link.value;
      if (!String(v || '').trim()) return;
      link.value = '';
      state.draft = '';
      addSong(v);
    }
    if (addBtn) addBtn.addEventListener('click', doAdd);
    if (link) link.addEventListener('keydown', function (ev) {
      if (ev.key === 'Enter') { ev.preventDefault(); doAdd(); }
    });

    var toggle = document.getElementById('alToggle');
    if (toggle) toggle.addEventListener('click', function () {
      if (bridge && bridge.toggleWatch) bridge.toggleWatch();
    });
    var next = document.getElementById('alNext');
    if (next) next.addEventListener('click', function () {
      if (bridge && bridge.nextWatch) bridge.nextWatch();
    });

    var list = document.getElementById('alList');
    if (list) {
      list.addEventListener('click', function (ev) {
        var btn = ev.target.closest ? ev.target.closest('button') : null;
        var row = ev.target.closest ? ev.target.closest('[data-item]') : null;
        if (!row) return;
        var id = row.getAttribute('data-item');
        var i = Number(row.getAttribute('data-i'));
        if (btn && btn.hasAttribute('data-up')) { moveItem(id, i - 1); return; }
        if (btn && btn.hasAttribute('data-down')) { moveItem(id, i + 1); return; }
        if (btn && btn.hasAttribute('data-del')) {
          var b = backend();
          if (b) b.deleteAlbumItem(state.albumId, id).catch(function (err) { toast(friendly(err)); });
          return;
        }
        if (btn && btn.hasAttribute('data-play')) { playFrom(id); return; }
        /* a press on the name renames it in place */
        if (ev.target.closest('[data-name]')) startRename(row, id);
      });
      wireDrag(list);
    }

    /* deleting asks inside the sheet, never in a browser dialog: a native
       confirm is dropped by some browsers and by anything driving the page, and
       a dropped dialog looks exactly like a button that does nothing */
    var del = document.getElementById('alDelete');
    if (del) del.addEventListener('click', function () {
      state.confirmDelete = true;
      render();
    });
    var delYes = document.getElementById('alDeleteYes');
    if (delYes) delYes.addEventListener('click', function () {
      /* the album is read now, not from the closure: the confirm button is
         drawn by the render that shows it, and a listener wired before an
         album was chosen held null and returned without a word - a button
         that looked live and did nothing */
      var cur = currentAlbum();
      if (!cur) {
        toast(T('اختار الألبوم الأول.', 'Pick the album first.'));
        return;
      }
      var b = backend();
      if (!b || !b.deleteAlbum) {
        toast(T('مش قادر أمسح الألبوم دلوقتي.', 'Could not delete the album right now.'));
        return;
      }
      delYes.disabled = true;
      var gone = function () {
        state.confirmDelete = false;
        state.albumId = '';
        state.items = [];
        render();
        toast(T('الألبوم اتمسح.', 'The album is deleted.'));
      };
      var failed = function (err) {
        state.confirmDelete = false;
        render();
        toast(friendly(err));
      };
      /* a throw here would leave the button looking inert, which is the whole
         defect: every failure ends in something the person can read */
      try {
        b.deleteAlbum(cur.id).then(gone).catch(failed);
      } catch (err) {
        failed(err);
      }
    });
    var delNo = document.getElementById('alDeleteNo');
    if (delNo) delNo.addEventListener('click', function () {
      state.confirmDelete = false;
      render();
    });

    /* the playing song's real name arrives from the room's own lookup; until
       then the row says what the album calls it */
    var nowTitle = document.getElementById('alNowTitle');
    if (nowTitle && playing) {
      var known = '';
      for (var i = 0; i < items.length; i++) if (items[i].videoId === playing.id) known = items[i].title;
      nowTitle.textContent = known || T('شغال', 'Playing');
    }
  }

  function startRename(row, id) {
    var nameEl = row.querySelector('[data-name]');
    if (!nameEl || nameEl.querySelector('input')) return;
    var current = '';
    for (var i = 0; i < state.items.length; i++) if (state.items[i].id === id) current = state.items[i].title;
    nameEl.innerHTML = '<input type="text" maxlength="90" value="' + esc(current) + '">';
    var input = nameEl.querySelector('input');
    input.focus();
    input.select();
    var done = function (save) {
      var v = String(input.value || '').trim().slice(0, 90);
      if (save && v && v !== current) {
        var b = backend();
        if (b) b.updateAlbumItem(state.albumId, id, { title: v }).catch(function (err) { toast(friendly(err)); });
      } else {
        render();
      }
    };
    input.addEventListener('keydown', function (ev) {
      if (ev.key === 'Enter') { ev.preventDefault(); done(true); }
      if (ev.key === 'Escape') { ev.preventDefault(); done(false); }
    });
    input.addEventListener('blur', function () { done(true); });
  }

  /* ---- drag -------------------------------------------------------------
   * A press and a pull on the grip reorders the list under the finger; the
   * document is written once, on the release, with one new rank. */
  function wireDrag(list) {
    var drag = null;
    list.addEventListener('pointerdown', function (ev) {
      var grip = ev.target.closest ? ev.target.closest('[data-grip]') : null;
      if (!grip) return;
      var row = grip.closest('[data-item]');
      if (!row) return;
      ev.preventDefault();
      drag = { row: row, id: row.getAttribute('data-item'), startY: ev.clientY, moved: false };
      row.classList.add('dragging');
      try { row.setPointerCapture(ev.pointerId); } catch (e) {}
    });
    list.addEventListener('pointermove', function (ev) {
      if (!drag) return;
      var dy = ev.clientY - drag.startY;
      if (Math.abs(dy) > 6) drag.moved = true;
      drag.row.style.transform = 'translateY(' + dy + 'px)';
      /* the row under the finger decides where it would land */
      var rows = Array.prototype.slice.call(list.querySelectorAll('[data-item]'));
      var target = null;
      for (var i = 0; i < rows.length; i++) {
        if (rows[i] === drag.row) continue;
        var box = rows[i].getBoundingClientRect();
        if (ev.clientY >= box.top && ev.clientY <= box.bottom) { target = rows[i]; break; }
      }
      if (target) {
        var box2 = target.getBoundingClientRect();
        var after = ev.clientY > box2.top + box2.height / 2;
        if (after) list.insertBefore(drag.row, target.nextSibling);
        else list.insertBefore(drag.row, target);
      }
    });
    var end = function () {
      if (!drag) return;
      var row = drag.row;
      row.classList.remove('dragging');
      row.style.transform = '';
      if (drag.moved) {
        var rows = Array.prototype.slice.call(list.querySelectorAll('[data-item]'));
        var index = rows.indexOf(row);
        if (index > -1) moveItem(drag.id, index);
      }
      drag = null;
    };
    list.addEventListener('pointerup', end);
    list.addEventListener('pointercancel', end);
  }

  /* ---- creating and playing --------------------------------------------- */
  function createAlbum() {
    var field = document.getElementById('alNewName');
    var name = String(field && field.value || '').trim().slice(0, 60);
    if (!name) { toast(T('اكتب اسم الألبوم الأول.', 'Write the album name first.')); if (field) field.focus(); return; }
    var b = backend();
    var who = me();
    if (!b || !who) return;
    b.createAlbum(state.roomKey, name, who).then(function (ref) {
      var id = ref && ref.id ? ref.id : '';
      if (!id) return;
      state.albumId = id;
      subscribeItems(id);
      render();
    }).catch(function (err) { toast(friendly(err)); });
  }

  function playFrom(itemId) {
    var album = currentAlbum();
    if (!album) return;
    var videoId = '';
    for (var i = 0; i < state.items.length; i++) if (state.items[i].id === itemId) videoId = state.items[i].videoId;
    if (!videoId) return;
    if (!bridge || !bridge.playSong) return;
    bridge.playSong(album.id, videoId);
    close();
  }

  /* the top of the sheet: play the first song of this album */
  A.playAlbum = function () {
    var album = currentAlbum();
    if (!album || !state.items.length) {
      toast(T('الألبوم فاضي.', 'The album is empty.'));
      return;
    }
    if (!bridge || !bridge.playSong) return;
    bridge.playSong(album.id, state.items[0].videoId);
  };

  /* ---- opening ----------------------------------------------------------- */
  A.openSheet = function (albumId) {
    if (albumId && albumId !== state.albumId) {
      state.confirmDelete = false;
      state.albumId = albumId;
      subscribeItems(albumId);
    }
    render();
  };

  /* the room's albums, and optionally the one the room is already playing: a
     press on the strip has to land on that album, not on whichever one happens
     to be first in the list */
  A.open = function (roomKey, albumId) {
    state.roomKey = roomKey || state.roomKey || 'general';
    if (!state.unsubAlbums) subscribeAlbums();
    if (albumId) {
      state.albumId = albumId;
      subscribeItems(albumId);
    } else if (state.albumId && !state.unsubItems) {
      subscribeItems(state.albumId);
    }
    render();
  };

  /* app.js says what the room is playing, so the sheet can mark the song and
     the bar can be told which album to follow */
  A.onWatch = function (doc) {
    var next = doc && doc.albumId ? doc : null;
    var prev = state.current;
    state.current = next;
    if (doc && doc.albumId) A.follow(doc.albumId);
    /* the document beats every three seconds while it plays. Redrawing on each
       beat would take the keyboard out of the add field and close a rename, so
       the sheet is redrawn only when the song, its album or its playing state
       really changed. */
    var changed = !prev !== !next
      || (prev && next && (prev.id !== next.id || prev.playing !== next.playing || prev.albumId !== next.albumId));
    if (state.open && changed) render();
  };

  A.init = function (opts) {
    bridge = opts || {};
  };

  A.roomChanged = function (roomKey) {
    if (roomKey === state.roomKey) return;
    state.roomKey = roomKey;
    state.albumId = '';
    state.albums = [];
    state.items = [];
    state.itemsFor = '';
    if (state.unsubItems) { try { state.unsubItems(); } catch (e) {} state.unsubItems = null; }
    if (state.unsubAlbums) { try { state.unsubAlbums(); } catch (e) {} state.unsubAlbums = null; }
    subscribeAlbums();
    if (state.open) render();
  };
}();
