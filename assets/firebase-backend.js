/* Nokveth Chat — Firebase backend
 * ---------------------------------------------------------------------------
 * The only backend the site has. Backed by:
 *   • Firebase Auth (email + password)  — the synthetic email is derived from
 *     the username, so people still only ever type a name and a password.
 *   • Firestore                          — accounts, messages, presence, typing, settings
 *   • Cloudinary                         — images, video, voice notes, files
 *
 * This file only loads when assets/config.js is filled in. It is untested
 * against a live project until the owner creates one (see README.md).
 */
(function (global) {
  'use strict';

  var SDK = 'https://www.gstatic.com/firebasejs/10.12.2/';

  /* the name the site speaks under. Not the owner's account name on purpose:
     a welcome must never read as a message he typed himself. */
  var GREETING_AUTHOR = 'Nokveth Chat';

  /* The owner's welcome in the room, word for word, with the placeholder his
     text carries. The page puts the new member's name where [الاسم] is; the
     stored message keeps the placeholder so the rules can pin the words. */
  var GREETING_DEFAULT = '❤️🎉 حد جديد دخل 👋❤️\n\nأهلاً بيك [الاسم] في نوكڤيث ✨💖🥰\n\n💬 الروم العام مفتوح للجميع، اكتب فيه زي تحب 😍\n📩 ولو حصلت مشكلة أو عندك اقتراح، تواصل مع المالك مباشرة 🙏❤️\n\n👀 يلا عرّفنا بنفسك 💕❤️‍🔥';

  /* The owner's card in his own chat, shown once to a member the first time
     they open it. Same document, its own field, so he edits both in one
     place and the two can never drift apart. */
  var OWNER_CHAT_DEFAULT = '👋 أهلاً بيك\n\nانت في محادثة المالك. اكتب رسالتك وهتوصله على طول 💬\n\n⚠️ عندك رسالة واحدة بس — بعد ما تبعتها مش هتقدر تبعت تاني، فاكتب كل حاجة في رسالة واحدة.\n\n💡 لو عندك مشكلة، قولي إيه اللي حصل وفي أي روم — كده أحلها أسرع\n📩 ولو عندك اقتراح، اكتبه من غير مقدمات، بنقرأ كل حاجة\n\n🙏 استنى ردّي هنا، ومتبعتش نفس الرسالة في الروم العام.';

  /* The words the refusal card carries until the owner writes his own. It
     lives in settings/greeting with his two welcomes, in its own field, so all
     three of the site's texts are edited in one place. First line is the card's
     label (the line above the words), the rest is the words; the signature
     under them is the card's own, exactly as the announcement card's is. */
  var WARNING_DEFAULT = 'إنذار\nالرسالة دي فيها رمز/لفظ مش مسموح في نوكڤيث، فما اتبعتتش. شيله وابعت تاني.';

  /* What the list holds before the owner has ever saved it: the nineteen
     symbols, written as escapes so no editor or transfer can mangle them.
     U+26CE, U+2648 through U+2653, U+1F54E, U+1F52F, U+2721, U+1FAAF, U+2638,
     U+1F549. One per line in his box, and he may delete any of them or add
     words beside them. */
  var BLOCKED_DEFAULT = [
    '\u26CE',
    '\u2648', '\u2649', '\u264A', '\u264B', '\u264C', '\u264D',
    '\u264E', '\u264F', '\u2650', '\u2651', '\u2652', '\u2653',
    '\uD83D\uDD4E', '\uD83D\uDD2F', '\u2721', '\uD83E\uDEAF', '\u2638', '\uD83D\uDD49',
    /* the words the owner confirmed, in his order: sixteen, then the eight he
       approved afterwards */
    'احا', 'كسم', 'كس', 'خراي', 'نيك', 'متناك', 'شرموط', 'عرص',
    'خول', 'لبوه', 'قحبة', 'طيز', 'زبي',
    'ابن الكلب', 'ابن الحرام', 'ابن الشرموطة',
    'كسمك', 'شرموطة', 'عرصة', 'منيك', 'متناكة', 'عاهرة', 'قواد', 'ديوث'
  ];

  /* Nothing is waiting for an answer: the list above is the whole of it, the
     nineteen symbols and the twenty-four words he confirmed. */
  var BLOCKED_PENDING = [];

  function FirebaseBackend(config) {
    this.config = config || {};
    this.mode = 'firebase';
    this.room = (this.config.room && this.config.room.name) || 'general';
    this.ownerName = (this.config.room && this.config.room.ownerName) || 'Nokveth';
    /* who the owner is comes from this id, never from a name */
    this.ownerUid = (this.config.room && this.config.room.ownerUid) || '';
    this.session = null;
    this._messageListeners = [];
    this._presenceListeners = [];
    this._typingListeners = [];
    this._unsubs = [];
    this._heartbeat = null;
    this._oldestDoc = null;
    this._newestDoc = null;
  }

  /* message colours: red belongs to the owner, the rest are first come,
     first served. Uniqueness lives in the colourClaims collection and in
     the Firestore rules, not just in this file. */
  /* what an account may do. The first seven are on for everybody; calls,
     private chats and whispers wait for the owner. */
  var PERM_DEFAULTS = {
    chat: true, voiceNotes: true, stickers: true, images: true, videos: true,
    reply: true, reactions: true, calls: false, private: false, whisper: false,
    /* every account can write to the owner from the first minute */
    burn: false, contactOwner: true, pro: false,
    /* V58 — the rest of the features the plans board can place. Every one of
       them gets a switch on the accounts screen, and a switch set by hand is a
       real override of the plan for that one account, so the list has to cover
       the whole board and not just the original thirteen. These defaults are
       the table the site ships with, and they only answer while no table has
       been read. */
    palette: false, schedule: false, summary: true, emojiCustom: true,
    cutout: true, emoji: true, gif: true, mentions: true, bigReaction: true,
    polls: true, watch: true, themes: false, profile: false, games: false,
    smartSearch: false
  };
  var PERM_NAMES = Object.keys(PERM_DEFAULTS);

  /* One screen of a private thread, and one screen of a room. The window used
     to be two hundred documents each, so opening a conversation read two
     hundred documents before it could draw anything - the largest single cost
     of using the app, paid again on every open. Forty is what a phone shows
     without scrolling, and "load older" fetches the rest a page at a time. */
  var DM_PAGE = 40;
  var ROOM_PAGE = 40;

  /* Three plans, and the plan is what fills the switches. The switches are
     still stored one by one, so the owner can change a single one afterwards
     without touching the plan: the plan is a starting point, not a cage. */
  /* V64 - THE OPENING WEEK, the same instant the rules use
     (2026-12-31T22:00:00Z). The page reads it only to show the right plan and
     to open the right switches; the rules are what actually decides, so a
     browser with a moved clock gains nothing but buttons that refuse. */
  var PROMO_END = 1798754400000;
  var TIER_ORDER = { free: 0, pro: 1, max: 2 };
  function tierOf(raw) {
    return raw === 'pro' || raw === 'max' ? raw : 'free';
  }
  /* V46 — the owner's plans table is what fills the thirteen switches.
     settings/plans.flags is one map: feature -> {free, pro, max}. When the
     table has not loaded yet (a cold sign-up, a slow read) the shipped list
     below is used, and the next time the owner saves the table every account
     is set from it again. */
  function planFlags() {
    var c = (typeof window !== 'undefined') ? window.NOKVETH_PLANS_CFG : null;
    return (c && c.flags && typeof c.flags === 'object') ? c.flags : null;
  }
  /* What a feature is for one account, worked out now rather than stored:
     a switch the owner set by hand on that one account, and otherwise the
     plans table as it stands this minute. Nothing is copied onto the account,
     so editing the table changes what every member gets the moment it is
     saved - including somebody he upgrades to Pro afterwards, who gets the
     plan as it is now and not as it was when they joined.

     V58 - the order is: a marked switch, then the plan, then the value left on
     the account, then the shipped default. A guest is not a limited member: he
     is a person with one door, so every switch is open for him. */
  function permsOf(raw, isOwner, guest, tier, overrides) {
    var t = tierOf(tier);
    var flags = planFlags();
    var over = (overrides && typeof overrides === 'object') ? overrides : {};
    var out = {};
    PERM_NAMES.forEach(function (k) {
      if (isOwner || guest) { out[k] = true; return; }
      if (over[k] === true && raw && typeof raw[k] === 'boolean') { out[k] = raw[k]; return; }
      var row = flags && flags[k];
      if (row) { out[k] = !!row[t]; return; }
      out[k] = (raw && typeof raw[k] === 'boolean') ? raw[k] : PERM_DEFAULTS[k];
    });
    return out;
  }

  var OWNER_COLOUR = '#e11d2e';
  /* Thirteen of these used to be too dark to read on the room's own
     background (#08080a): a member who picked one had a name at 2.3-4.2:1,
     under the 4.5 a line of 13px text needs. Measured on the live room; each
     entry below is the same hue, lifted until it reads at 4.6:1 or better.
     A colour already stored on an account is untouched. */
  var MEMBER_COLOURS = [
    '#3b73ed', '#0ea5e9', '#06b6d4', '#14b8a6', '#10b981', '#22c55e',
    '#84cc16', '#eab308', '#f59e0b', '#f97316', '#a855f7', '#8b5cf6',
    '#d946ef', '#827a75', '#6c7d95',
    '#736cea', '#0284c7', '#0d9488', '#16a34a', '#65a30d', '#ca8a04',
    '#d9490d', '#e42977', '#cc26dc', '#a256e3', '#1086a6', '#677b98',
    '#817b74', '#c55b0a', '#5375e2'
  ];
  function colourKeyOf(colour) { return String(colour || '').replace('#', '').toLowerCase(); }

  /* Search folding for Arabic and English. Both the message text and the
     query go through this, so "احمد" finds "أحمد", "محمّد" finds "محمد",
     "علي" finds "على", "مدرسه" finds "مدرسة", and case never matters. */
  function normalizeSearch(text) {
    var s = String(text == null ? '' : text);
    s = s.replace(/[\u0610-\u061A\u064B-\u065F\u0670\u06D6-\u06ED]/g, ''); /* tashkeel */
    s = s.replace(/\u0640/g, '');              /* tatweel (kashida) */
    s = s.replace(/[\u0623\u0625\u0622\u0671]/g, '\u0627'); /* alef forms */
    s = s.replace(/\u0649/g, '\u064A');        /* alef maqsura -> yeh */
    s = s.replace(/\u0626/g, '\u064A');        /* yeh hamza -> yeh */
    s = s.replace(/\u0629/g, '\u0647');        /* teh marbuta -> heh */
    s = s.replace(/\u0624/g, '\u0648');        /* waw hamza -> waw */
    s = s.replace(/[\u200B-\u200F\u00AD]/g, ''); /* zero-width + soft hyphen */
    s = s.toLowerCase();
    s = s.replace(/\s+/g, ' ').trim();
    return s;
  }

  function nameKey(name) {
    /* the rules lowercase ASCII only, so the key has to be built the same way */
    return String(name || '').trim().replace(/[A-Z]/g, function (c) { return c.toLowerCase(); });
  }

  /* Username -> stable synthetic email. No email is ever sent or verified. */
  /* kept for accounts made before sign-up took a real email */
  function emailFor(name) {
    var bytes = new TextEncoder().encode(nameKey(name));
    var hex = '';
    for (var i = 0; i < bytes.length; i++) hex += bytes[i].toString(16).padStart(2, '0');
    return 'u-' + hex + '@nokveth-chat.app';
  }

  /* a stored read mark: 0 when there is none, so "not read yet" is never
     mistaken for "read just now" */
  function readMillis(value) {
    if (!value) return 0;
    if (typeof value === 'number') return value;
    if (value.toMillis) return value.toMillis();
    if (value.seconds) return value.seconds * 1000;
    return 0;
  }

  function toMillis(value) {
    if (!value) return Date.now();
    if (typeof value === 'number') return value;
    if (value.toMillis) return value.toMillis();
    if (value.seconds) return value.seconds * 1000;
    return Date.now();
  }


  /* push: tell the relay that something was just sent. Fire and forget — the
     message is already in Firestore, and a relay that is down must never look
     like a message that failed to send. */
  function pushSent(payload) {
    try {
      if (window.NokvethPush && window.NokvethPush.sent) window.NokvethPush.sent(payload);
    } catch (e) {}
  }

  /* a short-lived proof of who this is, for the push relay. It is the same
     token Firestore already trusts, so nothing new is stored anywhere. */
  FirebaseBackend.prototype.idToken = function () {
    var user = this.auth && this.auth.currentUser;
    if (!user) return Promise.reject(new Error('You are signed out.'));
    return user.getIdToken();
  };

  /* ---------------- watch together ---------------- */

  /* One document per room says what is playing: which video, where in it,
     whether it is playing, and what is queued next. Any member may write it,
     because anyone allowed may pause, skip or reorder - the rules say so. */
  FirebaseBackend.prototype.onWatch = function (key, cb) {
    var fs = this._fs;
    /* nothing to listen with yet: say so, instead of handing back a handle
       that looks like a subscription and never speaks */
    if (!fs || !this.db) return null;
    return fs.onSnapshot(fs.doc(this.db, 'watch', String(key)), function (snap) {
      cb(snap && typeof snap.exists === 'function' && snap.exists() ? snap.data() : null);
    }, function (err) { cb(null, err || true); });
  };

  FirebaseBackend.prototype.setWatch = function (key, patch) {
    var fs = this._fs;
    if (!fs || !this.db) return Promise.reject(new Error('Not ready.'));
    var queue = Array.isArray(patch.queue) ? patch.queue.slice(0, 50) : [];
    /* an entry is an address, what kind of surface it needs, and who serves
       it. The address is the only thing that is ever stored. */
    var clean = function (v) {
      if (!v || typeof v !== 'object') return null;
      return {
        src: String(v.src || '').slice(0, 2000),
        kind: String(v.kind || 'iframe').slice(0, 10),
        provider: String(v.provider || '').slice(0, 20),
        id: String(v.id || '').slice(0, 2000),
        title: String(v.title || '').slice(0, 90)
      };
    };
    var data = {
      src: String(patch.src || '').slice(0, 2000),
      kind: String(patch.kind || 'iframe').slice(0, 10),
      provider: String(patch.provider || '').slice(0, 20),
      id: String(patch.id || '').slice(0, 2000),
      at: Math.max(0, Math.min(86400, Number(patch.at) || 0)),
      playing: !!patch.playing,
      queue: queue.map(clean).filter(Boolean),
      /* an album plays with the picture kept out of the layout, and every
         screen needs to know that from the document rather than by each person
         hiding it by hand */
      audioOnly: !!patch.audioOnly,
      albumId: String(patch.albumId || '').slice(0, 40),
      by: this.session.uid,
      byName: this.session.name,
      updatedAt: fs.serverTimestamp()
    };
    return fs.setDoc(fs.doc(this.db, 'watch', String(key)), data);
  };

  /* one read of the room's document, used before an advance overwrites it:
     a screen finishing a song has to know the room still holds that song
     before it writes the next one */
  FirebaseBackend.prototype.getWatch = function (key) {
    var fs = this._fs;
    if (!fs || !this.db) return Promise.resolve(null);
    return fs.getDoc(fs.doc(this.db, 'watch', String(key))).then(function (snap) {
      if (!snap || !snap.exists()) return null;
      var data = snap.data() || {};
      return { src: data.src || '', id: data.id || '', albumId: data.albumId || '',
               playing: !!data.playing, by: data.by || '' };
    }).catch(function () { return null; });
  };

  /* The room's document is the room's state, so a change is decided against it
     rather than against a copy the client is holding: read, decide, write, in
     one transaction. `decide(current)` returns the document to write, or null
     to leave the room exactly as it is. Whoever calls this cannot overwrite a
     song the room has already moved on from. */
  FirebaseBackend.prototype.watchTx = function (key, decide) {
    var fs = this._fs;
    var self = this;
    if (!fs || !this.db) return Promise.reject(new Error('Not ready.'));
    var ref = fs.doc(this.db, 'watch', String(key));
    return fs.runTransaction(this.db, function (tx) {
      return tx.get(ref).then(function (snap) {
        var cur = snap && snap.exists() ? snap.data() : null;
        var next = decide(cur);
        if (!next) return 'skipped';
        next.by = self.session.uid;
        next.byName = self.session.name;
        next.updatedAt = fs.serverTimestamp();
        tx.set(ref, next);
        return 'written';
      });
    });
  };

  FirebaseBackend.prototype.clearWatch = function (key) {
    var fs = this._fs;
    if (!fs || !this.db) return Promise.resolve();
    return fs.deleteDoc(fs.doc(this.db, 'watch', String(key))).catch(function () {});
  };

  /* ---------------- the site's song ----------------
     One document, song/site, is the whole state: which track, the instant the
     clock starts from, the position that instant refers to, how long the track
     is, and whether it is playing. Any member may write it, because anyone may
     start, stop or change the song for everybody; the rules hold the field
     list and the sizes. Nothing here counts seconds: the document and each
     screen's own clock are the position. */
  FirebaseBackend.prototype.songRef = function () {
    var fs = this._fs;
    if (!fs || !this.db) return null;
    return fs.doc(this.db, 'song', 'site');
  };

  FirebaseBackend.prototype.onSong = function (cb) {
    var fs = this._fs;
    var ref = this.songRef();
    if (!fs || !ref) return null;
    return fs.onSnapshot(ref, function (snap) {
      cb(snap && typeof snap.exists === 'function' && snap.exists() ? snap.data() : null);
    }, function (err) { cb(null, err || true); });
  };

  FirebaseBackend.prototype.getSong = function () {
    var fs = this._fs;
    var ref = this.songRef();
    if (!fs || !ref) return Promise.resolve(null);
    return fs.getDoc(ref).then(function (snap) {
      return snap && snap.exists() ? snap.data() : null;
    }).catch(function () { return null; });
  };

  /* the shape every write of this document has: the field list the rules
     allow, nothing else. `startedAtMs` is the instant the document's `at` was
     true; without one the server's own clock is used, which is right for a
     play or a stop and wrong for an advance, because an advance has to start
     where the last track ended. */
  FirebaseBackend.prototype._songDoc = function (p) {
    var fs = this._fs;
    var clamp = function (v) { var n = Number(v) || 0; return Math.max(0, Math.min(86400, n)); };
    var started = (p && p.startedAtMs) ? fs.Timestamp.fromMillis(Math.round(Number(p.startedAtMs))) : fs.serverTimestamp();
    return {
      videoId: String((p && p.videoId) || '').slice(0, 11),
      title: String((p && p.title) || '').slice(0, 120),
      dur: clamp(p && p.dur),
      at: clamp(p && p.at),
      startedAt: started,
      playing: !!(p && p.playing),
      albumId: String((p && p.albumId) || '').slice(0, 40),
      by: this.session.uid,
      byName: String(this.session.name || '').slice(0, 60),
      updatedAt: fs.serverTimestamp()
    };
  };

  FirebaseBackend.prototype.songSet = function (patch) {
    var fs = this._fs;
    var ref = this.songRef();
    if (!fs || !ref) return Promise.reject(new Error('Not ready.'));
    return fs.setDoc(ref, this._songDoc(patch));
  };

  /* A change that has to be decided against the document as it stands. The
     caller returns the fields to write, or null to leave the site exactly as
     it is - which is how two screens that reach the end of a track at the same
     moment cannot skip two tracks: the second one finds a document that no
     longer holds the track it was advancing from, and writes nothing. */
  FirebaseBackend.prototype.songAdvance = function (expectedVideoId, expectedStartMs, next) {
    var fs = this._fs;
    var self = this;
    var ref = this.songRef();
    if (!fs || !ref) return Promise.reject(new Error('Not ready.'));
    return fs.runTransaction(this.db, function (tx) {
      return tx.get(ref).then(function (snap) {
        var cur = snap && snap.exists() ? snap.data() : null;
        if (!cur) return 'skipped';
        if (String(cur.videoId || '') !== String(expectedVideoId || '')) return 'skipped';
        var curStart = 0;
        var stamp = cur.startedAt;
        if (stamp && typeof stamp.toMillis === 'function') curStart = stamp.toMillis() || 0;
        else if (stamp && typeof stamp.seconds === 'number') curStart = stamp.seconds * 1000;
        if (Math.round(curStart) !== Math.round(Number(expectedStartMs) || 0)) return 'skipped';
        tx.set(ref, self._songDoc(next));
        return 'written';
      });
    });
  };

  /* the length of the track, written once by the first screen that measured
     it, guarded the same way so it can never land on a different song */
  FirebaseBackend.prototype.songDur = function (expectedVideoId, dur) {
    var fs = this._fs;
    var self = this;
    var ref = this.songRef();
    if (!fs || !ref) return Promise.reject(new Error('Not ready.'));
    return fs.runTransaction(this.db, function (tx) {
      return tx.get(ref).then(function (snap) {
        var cur = snap && snap.exists() ? snap.data() : null;
        if (!cur) return 'skipped';
        /* the length belongs to the track, not to the instant it started: the
           guard is the track id, and a length already close to this one is
           left alone so two screens that measured it do not write in turns */
        if (String(cur.videoId || '') !== String(expectedVideoId || '')) return 'skipped';
        var known = Number(cur.dur) || 0;
        if (known && Math.abs(known - Number(dur || 0)) < 1.5) return 'skipped';
        var curStart = 0;
        var stamp = cur.startedAt;
        if (stamp && typeof stamp.toMillis === 'function') curStart = stamp.toMillis() || 0;
        else if (stamp && typeof stamp.seconds === 'number') curStart = stamp.seconds * 1000;
        var doc = self._songDoc({
          videoId: cur.videoId, title: cur.title, dur: dur, at: cur.at,
          playing: cur.playing, albumId: cur.albumId,
          startedAtMs: curStart || Date.now()
        });
        tx.set(ref, doc);
        return 'written';
      });
    });
  };

  /* ---------------- the shared album ----------------
     An album is one document with a name and a room, and one document per song
     underneath it. The songs are documents rather than a list on the album for
     one reason: two people editing the same album at the same moment must not
     overwrite each other. Adding writes a new document, renaming writes one
     field of one document, and moving writes one rank on one document, so no
     edit ever carries somebody else's list with it. */

  FirebaseBackend.prototype.onAlbums = function (roomKey, cb) {
    var fs = this._fs;
    if (!fs || !this.db) return null;
    var q = fs.query(fs.collection(this.db, 'albums'), fs.where('roomKey', '==', String(roomKey)));
    return fs.onSnapshot(q, function (snap) {
      var out = [];
      snap.forEach(function (d) {
        var data = d.data() || {};
        var row = { id: d.id };
        for (var k in data) row[k] = data[k];
        row.createdAt = readMillis(data.createdAt);
        out.push(row);
      });
      cb(out);
    }, function () { cb([]); });
  };

  FirebaseBackend.prototype.createAlbum = function (roomKey, name, who) {
    var fs = this._fs;
    if (!fs || !this.db) return Promise.reject(new Error('Not ready.'));
    return fs.addDoc(fs.collection(this.db, 'albums'), {
      name: String(name || '').slice(0, 60),
      roomKey: String(roomKey || 'general').slice(0, 40),
      createdBy: who && who.uid ? who.uid : this.session.uid,
      createdByName: who && who.name ? who.name : this.session.name,
      createdAt: fs.serverTimestamp(),
      updatedAt: fs.serverTimestamp()
    });
  };

  FirebaseBackend.prototype.renameAlbum = function (albumId, name) {
    var fs = this._fs;
    if (!fs || !this.db) return Promise.reject(new Error('Not ready.'));
    return fs.updateDoc(fs.doc(this.db, 'albums', String(albumId)), {
      name: String(name || '').slice(0, 60),
      updatedAt: fs.serverTimestamp()
    });
  };

  /* deleting an album takes its songs with it: a song document on its own is
     unreadable once the album is gone, so leaving them would be litter */
  FirebaseBackend.prototype.deleteAlbum = function (albumId) {
    var fs = this._fs;
    var db = this.db;
    if (!fs || !db) return Promise.reject(new Error('Not ready.'));
    return fs.getDocs(fs.collection(db, 'albums', String(albumId), 'items')).then(function (snap) {
      var jobs = [];
      snap.forEach(function (d) { jobs.push(fs.deleteDoc(d.ref).catch(function () {})); });
      return Promise.all(jobs);
    }).then(function () {
      return fs.deleteDoc(fs.doc(db, 'albums', String(albumId)));
    });
  };

  FirebaseBackend.prototype.onAlbumItems = function (albumId, cb) {
    var fs = this._fs;
    if (!fs || !this.db || !albumId) return null;
    return fs.onSnapshot(fs.collection(this.db, 'albums', String(albumId), 'items'), function (snap) {
      var out = [];
      snap.forEach(function (d) {
        var data = d.data() || {};
        var row = { id: d.id };
        for (var k in data) row[k] = data[k];
        row.createdAt = readMillis(data.createdAt);
        out.push(row);
      });
      cb(out);
    }, function () { cb([]); });
  };

  /* the albums as a one-shot read, for the assistant: the screen follows them
     live, the assistant only needs them at the moment it answers */
  FirebaseBackend.prototype.albumsOnce = function (roomKey) {
    var fs = this._fs;
    if (!fs || !this.db) return Promise.resolve([]);
    var q = roomKey
      ? fs.query(fs.collection(this.db, 'albums'), fs.where('roomKey', '==', String(roomKey)))
      : fs.collection(this.db, 'albums');
    return fs.getDocs(q).then(function (snap) {
      var out = [];
      snap.forEach(function (d) {
        var v = d.data() || {};
        out.push({ id: d.id, name: v.name || '', roomKey: v.roomKey || '', createdByName: v.createdByName || '' });
      });
      return out;
    }).catch(function () { return []; });
  };

  FirebaseBackend.prototype.albumItemsOnce = function (albumId) {
    var fs = this._fs;
    if (!fs || !this.db || !albumId) return Promise.resolve([]);
    return fs.getDocs(fs.collection(this.db, 'albums', String(albumId), 'items')).then(function (snap) {
      var out = [];
      snap.forEach(function (d) {
        var v = d.data() || {};
        out.push({ id: d.id, videoId: v.videoId || '', title: v.title || '', rank: v.rank || '' });
      });
      out.sort(function (a, b) { return String(a.rank).localeCompare(String(b.rank)); });
      return out;
    }).catch(function () { return []; });
  };

  /* clearing the System chat: the rows are the chat, so removing them is the
     whole job. Owner only, and the rules say so on every delete.
     A count clears only the newest that many rows - "delete the last five"
     has to leave the rest alone - and the number that comes back is read from
     the store after the deletes, so a claim that they are gone is a fact and
     not an attempt. -1 means the read-back could not confirm it. */
  FirebaseBackend.prototype.clearSystemLog = function (count, beforeAt) {
    var fs = this._fs;
    if (!fs || !this.db) return Promise.reject(new Error('Not ready.'));
    if (!this.session || !this.isOwnerName(this.session.name)) return Promise.reject(new Error('Not the owner.'));
    var many = Number(count) > 0 ? Math.min(Number(count), 300) : 0;
    /* beforeAt is the moment his own command was written: a counted clear
       takes the rows before it, so the line he typed stays where he can see
       it and the five he asked for are the five above it */
    var cut = many ? (Number(beforeAt) || 0) : 0;
    var q = many
      ? fs.query(fs.collection(this.db, 'systemChat'), fs.orderBy('at', 'desc'), fs.limit(many + 4))
      : fs.query(fs.collection(this.db, 'systemChat'), fs.limit(300));
    /* the count that comes back is the deletes that resolved, not a second
       read of the same query: that read answers from the local cache and still
       holds the rows that were just removed, so a delete that worked reported
       zero and the chat said it could not clear anything. */
    return fs.getDocs(q).then(function (snap) {
      var jobs = [], taken = 0;
      snap.forEach(function (d) {
        if (many && taken >= many) return;
        if (cut) {
          var v = d.data() || {};
          if (Number(v.at) >= cut) return;
        }
        taken += 1;
        jobs.push(fs.deleteDoc(d.ref).then(function () { return 1; }, function () { return 0; }));
      });
      return Promise.all(jobs).then(function (marks) {
        return marks.reduce(function (a, b) { return a + b; }, 0);
      });
    });
  };

  FirebaseBackend.prototype.addAlbumItem = function (albumId, row) {
    var fs = this._fs;
    if (!fs || !this.db) return Promise.reject(new Error('Not ready.'));
    row = row || {};
    return fs.addDoc(fs.collection(this.db, 'albums', String(albumId), 'items'), {
      videoId: String(row.videoId || '').slice(0, 11),
      title: String(row.title || '').slice(0, 90),
      rank: String(row.rank || '').slice(0, 60),
      addedBy: row.addedBy || this.session.uid,
      addedByName: row.addedByName || this.session.name,
      createdAt: fs.serverTimestamp()
    });
  };

  FirebaseBackend.prototype.updateAlbumItem = function (albumId, itemId, patch) {
    var fs = this._fs;
    if (!fs || !this.db) return Promise.reject(new Error('Not ready.'));
    var data = {};
    if (patch && patch.title !== undefined) data.title = String(patch.title || '').slice(0, 90);
    if (patch && patch.rank !== undefined) data.rank = String(patch.rank || '').slice(0, 60);
    if (!Object.keys(data).length) return Promise.resolve();
    return fs.updateDoc(fs.doc(this.db, 'albums', String(albumId), 'items', String(itemId)), data);
  };

  FirebaseBackend.prototype.deleteAlbumItem = function (albumId, itemId) {
    var fs = this._fs;
    if (!fs || !this.db) return Promise.reject(new Error('Not ready.'));
    return fs.deleteDoc(fs.doc(this.db, 'albums', String(albumId), 'items', String(itemId)));
  };

  /* ---------------- the read meter ---------------------------------------
   * Build 220 already keeps the store on the device: offline.js replaces
   * init() below and creates the Firestore instance with the persistent cache,
   * so a reload re-attaches every listener where it left off instead of
   * reading the site again. That is why the lever left is the number of
   * documents each load asks for, not the cache - and why this meter exists:
   * it counts what a load really costs, per path, in the browser.
   */
  /* A read counter, off unless the page is opened with ?reads=1. It wraps the
     three calls the site reads with and adds up the documents each one really
     fetched, per path, so one load can be measured in the browser instead of
     guessed from the console's daily graph:

       window.NOKVETH_READS.total    documents read on this page
       window.NOKVETH_READS.byPath   the same, per document or collection
       console.table(window.NOKVETH_READS.byPath)

     A listener's first snapshot counts what it brought and every later one
     only what changed, which is how Firestore bills. A document that is not
     there is not counted, and neither is one served from the cache. */
  function meteredFs(mods) {
    var on = false;
    try {
      on = /(^|[?&])reads=1(&|$)/.test(String((window.location && window.location.search) || ''));
    } catch (e) { on = false; }
    if (!on) return mods;
    var fs = {};
    Object.keys(mods).forEach(function (k) { fs[k] = mods[k]; });
    var tally = { total: 0, byPath: {} };
    try { window.NOKVETH_READS = tally; } catch (e) {}
    function add(path, n) {
      if (!n) return;
      tally.total += n;
      tally.byPath[path] = (tally.byPath[path] || 0) + n;
    }
    function label(snap) {
      try {
        if (snap && snap.ref && snap.ref.path) return snap.ref.path;
        if (snap && snap.query && snap.query._query && snap.query._query.path) {
          return snap.query._query.path.canonicalString();
        }
      } catch (e) {}
      return 'unknown';
    }
    function firstCount(snap) {
      try {
        if (snap && typeof snap.size === 'number') return snap.size;
        return (snap && snap.exists && snap.exists()) ? 1 : 0;
      } catch (e) { return 0; }
    }
    function changeCount(snap) {
      try {
        if (typeof snap.docChanges === 'function') {
          return snap.docChanges().filter(function (c) { return c.type !== 'removed'; }).length;
        }
        return (snap && snap.exists && snap.exists()) ? 1 : 0;
      } catch (e) { return 0; }
    }
    /* what came out of the device's own cache was never read from the server
       and is not billed: counting it would make the meter lie about exactly
       the thing it is here to measure */
    function fromCache(snap) {
      try { return !!(snap && snap.metadata && snap.metadata.fromCache); } catch (e) { return false; }
    }
    fs.getDoc = function (ref) {
      return mods.getDoc(ref).then(function (snap) {
        if (!fromCache(snap)) add(label(snap), firstCount(snap));
        return snap;
      });
    };
    fs.getDocs = function (q) {
      return mods.getDocs(q).then(function (snap) {
        if (snap && !fromCache(snap)) add(label(snap), snap.size || 0);
        return snap;
      });
    };
    fs.onSnapshot = function (target, a, b, c) {
      var seen = false;
      function count(snap) {
        if (!fromCache(snap)) add(label(snap), seen ? changeCount(snap) : firstCount(snap));
        seen = true;
      }
      if (typeof a === 'function') {
        return mods.onSnapshot(target, function (snap) { count(snap); return a(snap); }, b, c);
      }
      if (a && typeof a.next === 'function') {
        var obs = {};
        Object.keys(a).forEach(function (k) { obs[k] = a[k]; });
        obs.next = function (snap) { count(snap); return a.next(snap); };
        return mods.onSnapshot(target, obs);
      }
      return mods.onSnapshot(target, function (snap) { count(snap); }, a, b);
    };
    return fs;
  }

  /* the meter is applied to whatever _fs the live path installed: offline.js
     replaces init() and sets _fs itself, so wrapping it inside init() would
     never run. ready() is the one door every read goes through. */
  try { global.NOKVETH_METER = meteredFs; } catch (e) {}

  FirebaseBackend.prototype._applyMeter = function () {
    if (this._metered || !this._fs) return;
    this._metered = true;
    var meter = null;
    try { meter = global.NOKVETH_METER; } catch (e) { meter = null; }
    if (typeof meter === 'function') {
      try { this._fs = meter(this._fs); } catch (e) { console.warn('[nokveth] meter', e); }
    }
  };

  FirebaseBackend.prototype.init = function () {
    var self = this;
    return Promise.all([
      import(SDK + 'firebase-app.js'),
      import(SDK + 'firebase-firestore.js'),
      import(SDK + 'firebase-auth.js')
    ]).then(function (mods) {
      self._app = mods[0].initializeApp(self.config.firebase);
      self._dbMod = mods[1];
      self._authMod = mods[2];
      self.db = mods[1].getFirestore(self._app);
      self.auth = mods[2].getAuth(self._app);
      self._fs = mods[1];
    });
  };

  /* One initialisation, shared by everybody who needs the SDK. Nothing may
     assume init() has already run: boot asks for the front door (hasOwner)
     before the SDK has loaded, and `_fs` is simply not there yet, which threw
     a TypeError out of a synchronous path and took the whole boot with it.
     Calling init() twice would be worse - initializeApp throws
     app/duplicate-app - so the promise is kept and handed to every caller. A
     failure clears it, so a second press can try again instead of inheriting
     a rejection for the life of the page. */
  FirebaseBackend.prototype.ready = function () {
    var self = this;
    if (!this._readyPromise) {
      this._readyPromise = Promise.resolve().then(function () { return self.init(); })
        .then(function () { self._applyMeter(); return self; })
        .catch(function (err) { self._readyPromise = null; throw err; });
    }
    return this._readyPromise;
  };

  /* Firestore is only there once init() has resolved. Everything below that
     needs it asks here instead of reading `this._fs` and hoping: a cold start
     can reach a colour claim, the directory or a heartbeat before the SDK has
     arrived, and an undefined `_fs` is a TypeError that takes the whole caller
     down with it - the same shape as the boot crash that took the sign-in form
     out. */
  FirebaseBackend.prototype._whenReady = function (fn) {
    var self = this;
    return this.ready().then(function () { return fn(self._fs, self.db); });
  };

  /* ---------------- auth ---------------- */

  /* accounts/<uid> is the profile. nameClaims/<nameKey> reserves a name and can
     only ever be created once. Both documents are immutable, so nobody can
     rename themselves into the owner account later. The owner is simply the
     account whose profile says name == "Nokveth" — the rules read that
     document themselves, so no UID ever has to be pasted anywhere. */

  FirebaseBackend.prototype._accountRef = function (uid) {
    return this._whenReady(function (fs, db) { return fs.doc(db, 'accounts', uid); });
  };

  FirebaseBackend.prototype.ownerColour = OWNER_COLOUR;
  FirebaseBackend.prototype.colours = MEMBER_COLOURS;

  FirebaseBackend.prototype._colourRef = function (colour) {
    return this._whenReady(function (fs, db) { return fs.doc(db, 'colourClaims', colourKeyOf(colour)); });
  };

  FirebaseBackend.prototype.listColours = function () {
    return this._whenReady(function (fs, db) {
      return fs.getDocs(fs.collection(db, 'colourClaims'))
        .then(function (snap) {
          return snap.docs.map(function (d) {
            var v = d.data();
            return { key: d.id, colour: v.colour || ('#' + d.id), uid: v.uid || '', name: v.name || '' };
          });
        });
    });
  };

  /* walk the palette until a claim sticks; bail out on rules that do not know
     about colours yet instead of hammering them */
  FirebaseBackend.prototype._claimFirstFreeColour = function (uid, name) {
    var self = this;
    var i = 0;
    function attempt() {
      if (i >= MEMBER_COLOURS.length) return Promise.resolve('');
      var colour = MEMBER_COLOURS[i++];
      return self._colourRef(colour).then(function (ref) {
        return self._fs.setDoc(ref, {
          colour: colour,
          colourKey: colourKeyOf(colour),
          uid: uid,
          name: name,
          createdAt: Date.now()
        });
      }).then(function () {
        return colour;
      }).catch(function (err) {
        if (err && err.code === 'permission-denied') return '';
        return attempt();
      });
    }
    return attempt();
  };

  FirebaseBackend.prototype.claimColour = function (colour) {
    var self = this;
    return this._whenReady(function (fs, db) {
      var ref = fs.doc(db, 'colourClaims', colourKeyOf(colour));
      return fs.getDoc(ref).then(function (snap) {
        if (snap.exists()) {
          if (snap.data().uid === self.session.uid) return null;
          throw new Error('That colour is already taken.');
        }
        return fs.setDoc(ref, {
          colour: String(colour).toLowerCase(),
          colourKey: colourKeyOf(colour),
          uid: self.session.uid,
          name: self.session.name,
          createdAt: Date.now()
        });
      });
    });
  };

  FirebaseBackend.prototype.releaseColour = function (colour) {
    if (!colour) return Promise.resolve();
    return this._whenReady(function (fs, db) {
      return fs.deleteDoc(fs.doc(db, 'colourClaims', colourKeyOf(colour))).catch(function () {});
    });
  };

  FirebaseBackend.prototype.setColour = function (colour) {
    var self = this;
    if (!this.session) return Promise.reject(new Error('You are signed out.'));
    var next = String(colour || '').toLowerCase();
    if (next !== OWNER_COLOUR && MEMBER_COLOURS.indexOf(next) < 0) {
      return Promise.reject(new Error('That colour is not available.'));
    }
    if (next === OWNER_COLOUR && !this.isOwnerName(this.session.name)) {
      return Promise.reject(new Error('Red belongs to the owner.'));
    }
    /* red is not a claim and not a stored field: it comes from the account id */
    if (this.isOwnerName(this.session.name)) return Promise.resolve(OWNER_COLOUR);
    var previous = this.session.colour || '';
    return this.claimColour(next).then(function () {
      return self._accountRef(self.session.uid);
    }).then(function (ref) {
      return self._fs.updateDoc(ref, {
        colour: next,
        colourKey: colourKeyOf(next)
      });
    }).then(function () {
      self.session.colour = next;
      if (previous && previous !== next) return self.releaseColour(previous);
    }).then(function () { return self._syncDirectory(); }).then(function () { return next; });
  };

  /* accounts made before colours existed get one the first time they sign in */
  FirebaseBackend.prototype.ensureColour = function () {
    var self = this;
    if (!this.session) return Promise.resolve(null);
    if (this.session.colour) return Promise.resolve(this.session.colour);
    var wanted = this.isOwnerName(this.session.name) ? OWNER_COLOUR : '';
    return this.listColours().then(function (claims) {
      var taken = {};
      claims.forEach(function (c) { taken[c.colour] = c.uid; });
      if (!wanted) {
        for (var i = 0; i < MEMBER_COLOURS.length; i++) {
          if (!taken[MEMBER_COLOURS[i]]) { wanted = MEMBER_COLOURS[i]; break; }
        }
      }
      if (!wanted) return null;
      return self.setColour(wanted);
    }).catch(function () { return null; });
  };

  FirebaseBackend.prototype._claimRef = function (name) {
    return this._whenReady(function (fs, db) { return fs.doc(db, 'nameClaims', nameKey(name)); });
  };

  /* A name document carries the account id inside it, so it is no longer
     readable before sign-in. The site says whether it is set up in one small
     document of its own, settings/setup, which holds the owner's id and
     nothing else. If that document cannot be read (a brand-new project whose
     rules are not published yet), the configured owner id decides. */
  FirebaseBackend.prototype.hasOwner = function () {
    var self = this;
    /* the answer needs the SDK, so it waits for it instead of reading a
       property that boot may not have filled in yet */
    return this.ready().then(function () {
      return self._fs.getDoc(self._fs.doc(self.db, 'settings', 'setup'))
        .then(function (snap) { return snap.exists(); });
    }).catch(function () { return !!self.ownerUid; });
  };

  /* The site counts as set up when settings/setup exists. The owner's sign-up
     can have run while the rules still refused that write, which left the
     marker missing and the front door showing "create the owner account" to
     every visitor. So the owner writes it on the way in: once, silently, and
     only when it is not there. A refusal is not worth an error message. */
  FirebaseBackend.prototype.markSetup = function () {
    var fs = this._fs, db = this.db;
    if (!this.session || !this.session.admin) return Promise.resolve();
    return fs.getDoc(fs.doc(db, 'settings', 'setup')).then(function (snap) {
      if (snap && snap.exists()) return null;
      return fs.setDoc(fs.doc(db, 'settings', 'setup'), { ownerExists: true, at: Date.now() });
    }).catch(function () { return null; });
  };

  /* members/<uid> is the public face of an account: name, colour, picture and
     nothing else. It is what everybody reads to draw a list, so the profile
     document (which says what each person may do) never leaves the owner. */
  function memberRow(d, ownerName, ownerUid) {
    var v = d.data() || {};
    var admin = ownerUid ? d.id === ownerUid : nameKey(v.name || d.id) === nameKey(ownerName);
    var p = permsOf(null, admin, false, v.tier, null);
    return { name: v.name || d.id, admin: admin, uid: d.id, guest: !!v.guest,
      tier: tierOf(v.tier), photoURL: v.photoURL || '', colour: v.colour || '',
      /* the directory carries a name and a colour, not the switches: a member
         is not allowed to read somebody else's profile */
      permsKnown: false,
      perms: p,
      callsEnabled: p.calls,
      dmEnabled: p['private'],
      whisperEnabled: p.whisper,
      createdAt: v.createdAt || 0 };
  }

  function accountRow(d, ownerName, ownerUid) {
    var v = d.data();
    /* who the owner is comes from the reserved name, never from a stored flag:
       the account document carries no admin field and no address at all */
    var admin = ownerUid
      ? (v.uid || d.id) === ownerUid
      : nameKey(v.name || d.id) === nameKey(ownerName);
    var p = permsOf(v.perms, admin, !!v.guest, v.tier, v.permOverrides);
    return { name: v.name || d.id, admin: admin, uid: v.uid || d.id, guest: !!v.guest,
      tier: tierOf(v.tier), photoURL: v.photoURL || '', colour: v.colour || '', permsKnown: true,
      perms: p,
      /* what is stored on the account, and which of those the owner set by
         hand: everything else is the plan's answer and is never written down */
      permsStored: (v.perms && typeof v.perms === 'object') ? v.perms : {},
      permOverrides: (v.permOverrides && typeof v.permOverrides === 'object') ? v.permOverrides : {},
      callsEnabled: p.calls,
      dmEnabled: p['private'],
      whisperEnabled: p.whisper,
      createdAt: v.createdAt || 0 };
  }

  FirebaseBackend.prototype.listAccounts = function () {
    var owner = this.ownerName, ownerUid = this.ownerUid;
    var owner_ = this.isOwnerName(this.session && this.session.name);
    var fs = this._fs, db = this.db;
    if (!owner_) {
      return fs.getDocs(fs.collection(db, 'members'))
        .then(function (snap) { return snap.docs.map(function (d) { return memberRow(d, owner, ownerUid); }); });
    }
    return fs.getDocs(fs.collection(db, 'accounts'))
      .then(function (snap) {
        return snap.docs.map(function (d) { return accountRow(d, owner, ownerUid); });
      });
  };

  /* The member list is a mirror: members/{uid} is written from the account, and
     nothing reconciles it back. When a delete half-failed, or when an account
     was removed outside the app, the row stayed and every non-owner kept seeing
     a name and a colour with nothing behind them. Only the owner can read both
     collections, so this is his tool: list the member rows whose uid has no
     account, and remove the ones he picks. */
  FirebaseBackend.prototype.listMemberRows = function () {
    var fs = this._fs, db = this.db;
    if (!this.isOwnerName(this.session && this.session.name)) {
      return Promise.reject(new Error('Only the owner can read the member list.'));
    }
    return fs.getDocs(fs.collection(db, 'members')).then(function (snap) {
      return snap.docs.map(function (d) {
        var v = d.data() || {};
        return { uid: d.id, name: v.name || '', colour: v.colour || '', photoURL: v.photoURL || '' };
      });
    });
  };

  FirebaseBackend.prototype.removeMemberRow = function (uid) {
    var fs = this._fs, db = this.db;
    if (!this.isOwnerName(this.session && this.session.name)) {
      return Promise.reject(new Error('Only the owner can remove a member row.'));
    }
    if (!uid) return Promise.reject(new Error('No account was given.'));
    return fs.deleteDoc(fs.doc(db, 'members', uid));
  };

  /* the members list is live: a new account shows up for everyone without a
     reload. One listener, dropped with the rest on sign-out. */
  FirebaseBackend.prototype.onAccounts = function (cb) {
    var fs = this._fs;
    var owner = this.ownerName, ownerUid = this.ownerUid;
    /* the owner reads the profiles, because the panel has to show the
       switches; everybody else reads the member list */
    var isOwner = this.isOwnerName(this.session && this.session.name);
    var col = isOwner ? 'accounts' : 'members';
    var row = isOwner ? accountRow : memberRow;
    var unsub = fs.onSnapshot(fs.collection(this.db, col), function (snap) {
      try { cb(snap.docs.map(function (d) { return row(d, owner, ownerUid); })); } catch (e) { console.error(e); }
    }, function (err) { console.warn('[nokveth] members stream', err); });
    this._unsubs.push(unsub);
    return unsub;
  };

  /* keeps members/<uid> in step with the profile: the name, the colour and the
     picture everybody else is allowed to see */
  FirebaseBackend.prototype._syncDirectory = function () {
    var s = this.session;
    if (!s || !s.uid || this.isOwnerName(s.name)) return Promise.resolve();
    /* a guest is not in the directory: no member row, no name in any list,
       and no live state either */
    return this._whenReady(function (fs, db) {
      if (s.guest) {
        return Promise.all([
          fs.deleteDoc(fs.doc(db, 'members', s.uid)).catch(function () {}),
          fs.deleteDoc(fs.doc(db, 'presence', s.uid)).catch(function () {}),
          fs.deleteDoc(fs.doc(db, 'typing', s.uid)).catch(function () {})
        ]);
      }
      var body = { name: s.name, colour: s.colour || '' };
      if (s.photoURL) body.photoURL = s.photoURL;
      return fs.setDoc(fs.doc(db, 'members', s.uid), body, { merge: true })
        .catch(function () {});
    });
  };

  FirebaseBackend.prototype._afterAuth = function (user, name, admin, colour, perms, photoURL, guest, tier, overrides) {
    var isGuest = !!guest;
    /* V23 — the owner is the account whose id matches, full stop. The flag the
       caller passes is a name-based guess in one path (restore), and a stale or
       missing one must never be able to lock the owner out of his own plan,
       his calls or his dashboard. */
    if (this.ownerUid && user && user.uid === this.ownerUid) admin = true;
    /* V64 - during the opening week everybody is on the top plan */
    var effTier = (admin || isGuest || Date.now() < PROMO_END) ? 'max' : tierOf(tier);
    var sessionPerms = permsOf(perms, !!admin, isGuest, effTier, overrides);
    this.session = {
      name: name,
      admin: !!admin,
      guest: isGuest,
      /* the owner account is above the plans, and so is a guest: his door is
         the guest flag, not a price. Everything is open for both. */
      tier: effTier,
      /* the owner and a guest always may do everything; everybody else by the
         plan, unless the owner set a switch for this one account by hand */
      perms: sessionPerms.perms,
      permOverrides: (overrides && typeof overrides === 'object') ? overrides : {},
      callsEnabled: sessionPerms.calls,
      dmEnabled: sessionPerms['private'],
      whisperEnabled: sessionPerms.whisper,
      colour: colour || '',
      uid: user.uid,
      token: user.uid,
      deviceId: user.uid,
      photoURL: photoURL || ''
    };
    /* the owner's own sign-in repairs the "is this site set up" marker */
    if (this.session.admin) this.markSetup();
    this._syncDirectory();
    this._ensureNameClaim();
    return this.session;
  };

  /* a profile with no claim behind it is a name nobody reserved. It happens
     whenever a claim is removed and its account is not - the purge of the test
     accounts did exactly that to the owner's own name. Signing in puts the
     claim back, and only when the name is free: an existing claim, whoever
     holds it, is never touched. */
  FirebaseBackend.prototype._ensureNameClaim = function () {
    var s = this.session;
    if (!s || !s.uid || !s.name || s.guest) return Promise.resolve(false);
    var self = this;
    var fs = this._fs, db = this.db;
    var key = nameKey(s.name);
    if (!key) return Promise.resolve(false);
    return fs.getDoc(fs.doc(db, 'nameClaims', key)).then(function (snap) {
      if (snap.exists()) return false;
      return fs.setDoc(fs.doc(db, 'nameClaims', key), {
        name: s.name, nameKey: key, uid: s.uid, createdAt: Date.now()
      }).then(function () { return true; }).catch(function () { return false; });
    }).catch(function () { return false; });
  };

  FirebaseBackend.prototype.createOwner = function (name, password) {
    var self = this;
    if (nameKey(name) !== nameKey(this.ownerName)) {
      return Promise.reject(new Error('The owner account must be named ' + this.ownerName + '.'));
    }
    return this.hasOwner().then(function (exists) {
      if (exists) throw new Error('The owner account already exists.');
      return self._register(self.ownerName, password, true);
    });
  };

  FirebaseBackend.prototype.signUp = function (name, password) {
    var self = this;
    return this.hasOwner().then(function (exists) {
      if (!exists) throw new Error('The owner account ' + self.ownerName + ' must be created first.');
      if (nameKey(name) === nameKey(self.ownerName)) throw new Error('That name belongs to the owner account.');
      return self._register(name, password, false);
    });
  };

  FirebaseBackend.prototype._register = function (name, password, isOwner) {
    var self = this;
    var clean = String(name || '').trim().replace(/\s+/g, ' ');
    /* One range, and it is the range the rules use: Latin (including the
       accented letters: André is a name), Arabic, digits, space, and . _ -
       Anything wider would pass here and be refused by the rules afterwards,
       with a permission error instead of a sentence that says what to type. */
    if (!/^[A-Za-z0-9\u00C0-\u024F\u0600-\u06FF ._-]{2,24}$/.test(clean)) {
      return Promise.reject(new Error('Use 2–24 characters: Arabic or English letters, numbers, spaces, and . _ -'));
    }
    if (String(password || '').length < 6) {
      return Promise.reject(new Error('Password must be at least 6 characters.'));
    }
    var cred = null;
    /* A name is unique on the server: its address is derived from the name, so
       the account provider itself refuses a second sign-up with the same one,
       and the rules refuse a name document whose key is not the name. Nothing
       here has to read a name document before signing up, which is what lets
       the rules keep those documents closed to the public. */
    return this._authMod.createUserWithEmailAndPassword(self.auth, emailFor(clean), password)
      .catch(function (err) {
        if (err && (err.code === 'auth/email-already-in-use' || err.code === 'auth/credential-already-in-use')) {
          throw new Error('That name is already taken.');
        }
        throw err;
      })
      .then(function (c) {
      cred = c;
      /* 1. reserve the name: a document can be created once and never replaced */
      return self._claimRef(clean).then(function (ref) {
        return self._fs.setDoc(ref, {
          name: clean,
          nameKey: nameKey(clean),
          uid: cred.user.uid,
          createdAt: Date.now()
        });
      }).catch(function (err) {
        /* the name document is already there: somebody holds that name */
        if (err && err.code === 'permission-denied') throw new Error('That name is already taken.');
        throw err;
      });
    }).then(function () {
      /* 2. claim a colour: red for the owner, first free one for everyone else.
         If the project still runs rules without colourClaims, the account is
         created without a colour and picks one when those rules land. */
      if (isOwner) return OWNER_COLOUR;
      return self._claimFirstFreeColour(cred.user.uid, clean);
    }).then(function (picked) {
      var colour = self._colour = picked || '';
      /* 3. the profile the rules read to decide who the owner is */
      var account = {
        name: clean,
        nameKey: nameKey(clean),
        uid: cred.user.uid,
        /* chat, voice notes, stickers, pictures, video, reply and reactions
           are on; calls, private chats and whispers wait for the owner */
        tier: isOwner ? 'max' : 'free',
        /* V58 - no switches are written at sign-up: what a member may do is
           their plan's column, read at the moment it is asked */
        callsEnabled: !!isOwner,
        dmEnabled: !!isOwner,
        whisperEnabled: !!isOwner,
        createdAt: Date.now()
      };
      /* the owner's red is drawn from his account id everywhere, so his
         profile carries no colour at all: red is not in the palette and no
         claim exists for it */
      if (colour && !isOwner) {
        account.colour = colour;
        account.colourKey = colourKeyOf(colour);
      }
      return self._accountRef(cred.user.uid).then(function (ref) {
        return self._fs.setDoc(ref, account).then(function () {
          /* the room's rules ask the server whether this account exists before
             they answer a read, so the room must not be opened until the
             server has the row: one read from the server is that proof, and
             it is cheap next to a stranger's first sight of the site being an
             error. A failed confirmation is not fatal - the retry in app.js
             still covers it. */
          return self._fs.getDoc(ref, { source: 'server' }).catch(function () { return null; });
        });
      });
    }).then(function () {
      /* the owner's account is what makes the site "set up"; the marker holds
         the account id and nothing else, and it is written once */
      if (!isOwner) return null;
      /* the document says only that the site is set up: no account id, no
         name, nothing worth reading */
      return self._fs.setDoc(self._fs.doc(self.db, 'settings', 'setup'), {
        ownerExists: true,
        at: Date.now()
      }).catch(function () { return null; });
    }).then(function () {
      /* the account this sign-up just wrote says 'free' (or 'max' for the
         owner), and the session has to say the same thing: a session that
         claimed 'max' opened every Pro feature for the rest of the first
         visit and then refused it on the next reload, because the rules read
         the document and not the session */
      return self._afterAuth(cred.user, clean, isOwner, self._colour || '', null, '', false,
        isOwner ? 'max' : 'free', null);
    }).then(function (done) {
      /* the room's welcome, as a real message: the last step of a sign-up and
         never a reason for one to fail. Anything thrown here would reach the
         rollback below and delete the account that was just made, so it is
         caught twice: in writeGreeting and here as well. */
      if (isOwner) return done;
      try {
        return self.writeGreeting().then(function () { return done; }, function () { return done; });
      } catch (e) {
        return done;
      }
    }).catch(function (err) {
      if (cred) {
        /* the rollback of a half-made account. Each reference is asked for
           the same way everything else asks: through ready() */
        var rollback = function (makeRef) {
          makeRef().then(function (ref) {
            self._fs.deleteDoc(ref).catch(function () {});
          }).catch(function () {});
        };
        if (self._colour) rollback(function () { return self._colourRef(self._colour); });
        rollback(function () { return self._accountRef(cred.user.uid); });
        rollback(function () { return self._claimRef(clean); });
        self._authMod.deleteUser(cred.user).catch(function () {});
      }
      throw err;
    });
  };

  FirebaseBackend.prototype.signIn = function (name, password) {
    var self = this;
    var clean = String(name || '').trim().replace(/\s+/g, ' ');
    /* one answer for a name that does not exist and a password that is wrong,
       so the form cannot be used to find out which names are taken. The
       address is derived from the name, so no document is read before
       signing in. */
    return this._authMod.signInWithEmailAndPassword(self.auth, emailFor(clean), password)
      .catch(function () { throw new Error('Wrong name or password.'); })
      .then(function (cred) {
        return self._accountRef(cred.user.uid).then(function (ref) {
          return self._fs.getDoc(ref);
        }).then(function (profile) {
          /* a profile that is gone means the owner removed this account */
          if (!profile.exists()) {
            return self._authMod.signOut(self.auth).then(function () {
              throw new Error('This account has been removed.');
            });
          }
          var data = profile.data();
          var real = data.name || clean;
          return self._afterAuth(cred.user, real, self.isOwnerName(real, cred.user.uid), data.colour, data.perms, data.photoURL || '', !!data.guest, data.tier, data.permOverrides);
        });
      });
  };

  FirebaseBackend.prototype.restore = function () {
    var self = this;
    return new Promise(function (resolve) {
      var stop = self._authMod.onAuthStateChanged(self.auth, function (user) {
        stop();
        if (!user) return resolve(null);
        self._accountRef(user.uid).then(function (ref) { return self._fs.getDoc(ref); }).then(function (snap) {
          if (!snap.exists()) return resolve(null);
          var v = snap.data();
          resolve(self._afterAuth(user, v.name, self.isOwnerName(v.name), v.colour, v.perms, v.photoURL || '', !!v.guest, v.tier, v.permOverrides));
        }).catch(function () { resolve(null); });
      });
    });
  };

  /* Used by the app lock's "forgot my PIN" path: proves the password without
     signing the account out and without touching the session. */
  FirebaseBackend.prototype.verifyPassword = function (password) {
    var self = this;
    if (!this.auth || !this.auth.currentUser) return Promise.reject(new Error('You are signed out.'));
    var email = this.auth.currentUser.email;
    var cred = this._authMod.EmailAuthProvider.credential(email, String(password || ''));
    return this._authMod.reauthenticateWithCredential(this.auth.currentUser, cred)
      .then(function () { return true; })
      .catch(function () { throw new Error('Wrong password.'); });
  };

  /* the owner's switches: calls, private chats and whispers, one account at a
     time. One function for all three, so they can never drift apart. */
  FirebaseBackend.prototype.setPermission = function (uid, field, on) {
    var fs = this._fs;
    if (!uid) return Promise.reject(new Error('No account.'));
    if (PERM_NAMES.indexOf(field) === -1) return Promise.reject(new Error('Unknown permission.'));
    var patch = {};
    patch['perms.' + field] = !!on;
    /* V46 — marked as set by hand, so the plans table never writes over it */
    patch['permOverrides.' + field] = true;
    return fs.updateDoc(fs.doc(this.db, 'accounts', uid), patch);
  };

  FirebaseBackend.prototype.setCallsEnabled = function (uid, on) {
    var fs = this._fs;
    if (!this.session || !this.session.admin) {
      return Promise.reject(new Error('Only the owner can change that.'));
    }
    /* perms.calls is the only place this lives now. The stored callsEnabled
       field went with it: the rules let the owner change perms, guest, tier and
       permOverrides on somebody's account and nothing else, so writing it was a
       refused write - the checkbox answered "Could not change that" and the
       switch never moved. Every reader already takes perms.calls first. */
    return fs.updateDoc(fs.doc(this.db, 'accounts', uid), { 'perms.calls': !!on });
  };

  FirebaseBackend.prototype.permissionNames = function () { return PERM_NAMES.slice(); };

  /* One click sets the plan. V58 - and nothing else: the switches are not
     copied onto the account, so the member gets whatever the table says at the
     moment they ask, including changes the owner makes after this click. */
  FirebaseBackend.prototype.setTier = function (uid, tier) {
    var fs = this._fs;
    if (!this.session || !this.session.admin) {
      return Promise.reject(new Error('Only the owner can change a plan.'));
    }
    if (!uid) return Promise.reject(new Error('No account was given.'));
    var t = tierOf(tier);
    return fs.updateDoc(fs.doc(this.db, 'accounts', uid), { tier: t });
  };

  FirebaseBackend.prototype.tierNames = function () { return ['free', 'pro', 'max']; };

  /* A guest is an account with one door: the owner opens it from the
     dashboard. Turning it on takes the account out of the member directory
     and out of presence, and the client sends it straight into the thread
     with the owner. */
  FirebaseBackend.prototype.setGuest = function (uid, on) {
    var self = this;
    var fs = this._fs;
    if (!this.session || !this.session.admin) {
      return Promise.reject(new Error('Only the owner can make an account a guest.'));
    }
    if (!uid) return Promise.reject(new Error('No account was given.'));
    var flag = !!on;
    /* V58 - only the flag is written. The rules read the guest flag itself
       (isGuest()), so a guest needs no copy of the switches, and turning the
       flag off puts the account straight back on its plan. */
    var patch = { guest: flag };
    return fs.updateDoc(fs.doc(this.db, 'accounts', uid), patch).then(function () {
      if (flag) {
        return Promise.all([
          fs.deleteDoc(fs.doc(self.db, 'members', uid)).catch(function () {}),
          fs.deleteDoc(fs.doc(self.db, 'presence', uid)).catch(function () {}),
          fs.deleteDoc(fs.doc(self.db, 'typing', uid)).catch(function () {})
        ]);
      }
      return null;
    });
  };

  FirebaseBackend.prototype.signOut = function () {
    this._stopRealtime();
    this.session = null;
    return this._authMod.signOut(this.auth);
  };

  /* ---------------- messages ---------------- */

  FirebaseBackend.prototype._toMessage = function (docSnap) {
    var v = docSnap.data() || {};
    return {
      id: docSnap.id,
      author: v.author || 'unknown',
      authorId: v.authorId || '',
      text: v.text || '',
      createdAt: toMillis(v.createdAt),
      replyTo: v.replyTo || null,
      media: v.media || null,
      forwardedFrom: v.forwardedFrom || null,
      reactions: v.reactions || {},
      seen: v.seen || {},
      editedAt: readMillis(v.editedAt),
      deleted: !!v.deleted,
      /* the two fields a backup used to lose */
      whisper: v.whisper || null,
      burn: !!v.burn,
      burnedBy: v.burnedBy || {},
      /* the site's welcome: a real message in the room, marked as one so the
         page draws it as a line from the site and not as a person speaking */
      kind: v.kind || '',
      greeted: v.greeted || ''
    };
  };

  FirebaseBackend.prototype.loadMessages = function (opts) {
    var self = this;
    opts = opts || {};
    var fs = this._fs;
    var limit = opts.limit || 30;
    if (opts.beforeId) {
      return fs.getDoc(fs.doc(this.db, 'messages', opts.beforeId)).then(function (snap) {
        var q = fs.query(fs.collection(self.db, 'messages'),
          fs.orderBy('createdAt'), fs.endBefore(snap), fs.limitToLast(limit));
        return fs.getDocs(q);
      }).then(function (snap) {
        var list = snap.docs.map(function (d) { return self._toMessage(d); });
        if (snap.docs.length) self._oldestDoc = snap.docs[0];
        return { messages: list, hasMore: snap.docs.length === limit };
      });
    }
    /* the constraints go in one at a time, not as an array: a query built
       from an array arrives at the server with no limit on it, and the room's
       list rule refuses a query that carries no limit — which is why a member
       saw an empty room, and why a reload dropped him on the sign-in screen
       with "you do not have permission" while the owner (exempt from that
       rule) saw everything. */
    return fs.getDocs(fs.query(fs.collection(this.db, 'messages'),
      fs.orderBy('createdAt'), fs.limitToLast(limit)))
      .then(function (snap) {
        var list = snap.docs.map(function (d) { return self._toMessage(d); });
        if (snap.docs.length) {
          self._oldestDoc = snap.docs[0];
          self._newestDoc = snap.docs[snap.docs.length - 1];
        }
        return { messages: list, hasMore: snap.docs.length === limit };
      });
  };

  /* One page of a thread or a room, older than a message the caller already
     has. Same shape as loadMessages, so the room, a user's room and a private
     conversation all page the same way and a screen can ask for the next page
     without reading the history above it again. */
  FirebaseBackend.prototype._olderPage = function (colPath, beforeId, limit) {
    var self = this;
    var fs = this._fs;
    if (!fs || !colPath || !colPath.length) return Promise.resolve({ messages: [], hasMore: false });
    limit = Number(limit) > 0 ? Number(limit) : DM_PAGE;
    var col = fs.collection.apply(fs, [this.db].concat(colPath));
    var start = beforeId
      ? fs.getDoc(fs.doc.apply(fs, [this.db].concat(colPath, [String(beforeId)])))
      : Promise.resolve(null);
    return start.then(function (snap) {
      var anchor = (snap && typeof snap.exists === 'function' && snap.exists()) ? snap : null;
      var q = anchor
        ? fs.query(col, fs.orderBy('createdAt'), fs.endBefore(anchor), fs.limitToLast(limit))
        : fs.query(col, fs.orderBy('createdAt'), fs.limitToLast(limit));
      return fs.getDocs(q);
    }).then(function (snap) {
      return {
        messages: snap.docs.map(function (d) { return self._toMessage(d); }),
        hasMore: snap.docs.length === limit
      };
    });
  };

  FirebaseBackend.prototype.loadDirectPage = function (convId, beforeId, limit) {
    if (!convId) return Promise.resolve({ messages: [], hasMore: false });
    return this._olderPage(['conversations', String(convId), 'messages'], beforeId, limit);
  };

  FirebaseBackend.prototype.loadRoomPage = function (roomId, beforeId, limit) {
    if (!roomId) return Promise.resolve({ messages: [], hasMore: false });
    return this._olderPage(['rooms', String(roomId), 'messages'], beforeId, limit);
  };

  FirebaseBackend.prototype.subscribeMessages = function (cb, onError) {
    var self = this;
    var fs = this._fs;
    var q = fs.query(fs.collection(this.db, 'messages'), fs.orderBy('createdAt'), fs.limitToLast(30));
    var unsub = fs.onSnapshot(q, function (snap) {
      self._live = true;
      self._latest = snap.docs.map(function (d) { return self._toMessage(d); });
      try { cb(); } catch (e) { console.error(e); }
    }, function (err) {
      /* a stream that is refused is not an empty room: say so, or the room
         looks like it lost every message it ever had */
      console.warn('[nokveth] message stream error', err);
      if (onError) { try { onError(err); } catch (e) {} }
    });
    this._unsubs.push(unsub);
  };

  FirebaseBackend.prototype.latestPage = function () {
    return this._latest || [];
  };

  /* The live window is the newest thirty messages, so a document that leaves it
     has either been deleted or been pushed out by newer ones, and the window
     cannot tell the two apart. This asks the database about one id, and it is
     the only thing that can answer: a deleted message is gone from the
     database, and one that was merely pushed out of the window is still there. */
  FirebaseBackend.prototype.messageExists = function (id) {
    var fs = this._fs;
    return fs.getDoc(fs.doc(this.db, 'messages', id)).then(function (snap) {
      return snap.exists();
    });
  };

  /* ---------------- the room summary ----------------
   * Two pieces of state, both the reader's own: a mark of when he was last
   * here, and the recaps themselves. Presence cannot answer "since my last
   * visit" because it is deleted the moment somebody leaves, so the mark is
   * its own document, written only by the account it belongs to. The recaps
   * live under summaries/<uid>/items: a subcollection is scoped by its path,
   * so a list query can never reach somebody else's inbox.
   */
  FirebaseBackend.prototype.lastVisit = function () {
    var fs = this._fs;
    var uid = this.session && this.session.uid;
    if (!fs || !uid) return Promise.resolve(0);
    return fs.getDoc(fs.doc(this.db, 'visits', uid)).then(function (snap) {
      var v = snap.exists() ? (snap.data() || {}) : {};
      return Number(v.at) || 0;
    }).catch(function () { return 0; });
  };

  FirebaseBackend.prototype.markVisit = function () {
    var fs = this._fs;
    var uid = this.session && this.session.uid;
    if (!fs || !uid) return Promise.resolve(false);
    return fs.setDoc(fs.doc(this.db, 'visits', uid), { at: Date.now() })
      .then(function () { return true; }).catch(function () { return false; });
  };

  /* The inbox listener. A refusal here is the credential, not the rules: the
   * first listener can be attached in the same beat the sign-in settles,
   * before the token has reached the stream, and Firestore answers that with
   * permission-denied. Attaching once and giving up left the section empty for
   * the rest of the page load. So a refusal is retried a few times with a
   * growing pause, and the canceller carries .ok (null while pending, true on
   * the first snapshot, false once it has really given up) so the page can ask
   * again the next time it comes back to the tab.
   */
  FirebaseBackend.prototype.onSummaries = function (cb) {
    var fs = this._fs;
    var self = this;
    var uid = this.session && this.session.uid;
    var dead = false;
    var tries = 0;
    var timer = null;
    var unsub = null;
    var cancel = function () {
      dead = true;
      if (timer) { clearTimeout(timer); timer = null; }
      if (unsub) { try { unsub(); } catch (e) {} unsub = null; }
    };
    cancel.ok = null;
    if (!fs || !uid) { cancel.ok = false; return cancel; }
    function attach() {
      if (dead) return;
      timer = null;
      var q = fs.query(fs.collection(self.db, 'summaries', uid, 'items'), fs.limit(30));
      unsub = fs.onSnapshot(q, function (snap) {
        tries = 0;
        cancel.ok = true;
        var list = snap.docs.map(function (d) {
          var v = d.data() || {};
          return {
            id: d.id,
            text: v.text || '',
            name: v.name || '',
            lang: v.lang === 'en' ? 'en' : 'ar',
            count: Number(v.count) || 0,
            createdAt: toMillis(v.createdAt),
            from: toMillis(v.from),
            to: toMillis(v.to)
          };
        }).sort(function (a, b) { return (b.createdAt || 0) - (a.createdAt || 0); });
        try { cb(list); } catch (e) { console.error(e); }
      }, function (err) {
        if (dead) return;
        var code = String((err && (err.code || err.message)) || '');
        if (tries < 3 && /permission-denied|unauthenticated/i.test(code)) {
          tries++;
          if (unsub) { try { unsub(); } catch (e) {} unsub = null; }
          timer = setTimeout(attach, 700 * tries * tries);
          return;
        }
        cancel.ok = false;
        console.warn('[nokveth] summaries', uid, err);
      });
    }
    attach();
    this._unsubs.push(cancel);
    return cancel;
  };

  FirebaseBackend.prototype.deleteSummary = function (id) {
    var fs = this._fs;
    if (!fs || !id) return Promise.reject(new Error('No summary to remove.'));
    return fs.deleteDoc(fs.doc(this.db, 'summaries', this.session.uid, 'items', id));
  };

  /* the recap is written by the Worker, because the key lives there; the page
   * only ever sends the window it wants read. A refused answer is a code, not
   * a stack: the page turns it into one sentence. */
  /* the same server, a different question: the model reads the window and says
   * which messages answer it. The page never sees the key, and the answer is
   * ids plus a reason so the list can say why a line is there. */
  FirebaseBackend.prototype.smartSearch = function (q, opts) {
    var cfg = this.config || {};
    opts = opts || {};
    var endpoint = String((cfg.summary && cfg.summary.endpoint) ||
      (cfg.push && cfg.push.endpoint) || '').replace(/\/+$/, '');
    if (!endpoint) return Promise.reject(Object.assign(new Error('no_summary_endpoint'), { code: 'no_summary_endpoint' }));
    return this.idToken().then(function (token) {
      return fetch(endpoint + '/ask', {
        method: 'POST',
        headers: { 'content-type': 'application/json', authorization: 'Bearer ' + token },
        body: JSON.stringify({
          q: String(q || '').slice(0, 300),
          conv: String(opts.conv || '').slice(0, 80),
          since: Number(opts.since) || 0,
          lang: opts.lang === 'en' ? 'en' : 'ar'
        })
      });
    }).then(function (res) {
      return res.json().catch(function () { return {}; }).then(function (data) {
        if (!res.ok || (data && data.error)) {
          var code = (data && data.error) || ('ask_' + res.status);
          var err = new Error(code);
          err.code = code;
          throw err;
        }
        return {
          matches: Array.isArray(data.matches) ? data.matches : [],
          count: Number(data.count) || 0,
          model: String(data.model || '')
        };
      });
    });
  };

  FirebaseBackend.prototype.summarize = function (opts) {
    var self = this;
    opts = opts || {};
    var cfg = this.config || {};
    var endpoint = String((cfg.summary && cfg.summary.endpoint) ||
      (cfg.push && cfg.push.endpoint) || '').replace(/\/+$/, '');
    if (!endpoint) return Promise.reject(new Error('no_summary_endpoint'));
    return this.idToken().then(function (token) {
      return fetch(endpoint + '/summary', {
        method: 'POST',
        headers: { 'content-type': 'application/json', authorization: 'Bearer ' + token },
        body: JSON.stringify({
          since: Number(opts.since) || 0,
          name: String(opts.name || '').slice(0, 60),
          /* a private chat is summarised from its own subcollection; the Worker
             reads it with this token, so the rules still decide */
          conv: String(opts.conv || '').slice(0, 80),
          lang: opts.lang === 'en' ? 'en' : 'ar'
        })
      });
    }).then(function (res) {
      return res.json().catch(function () { return {}; }).then(function (body) {
        if (!res.ok || !body || !body.ok) {
          var err = new Error((body && body.error) || ('http_' + res.status));
          err.code = (body && body.error) || ('http_' + res.status);
          err.status = res.status;
          throw err;
        }
        return body;
      });
    });
  };

  FirebaseBackend.prototype.sendMessage = function (payload) {
    var self = this;
    if (!this.session) return Promise.reject(new Error('You are signed out.'));
    var fs = this._fs;
    /* one test, asked once, before anything is written: the list is the same
       list for a word and for a symbol, and the notice goes to the public room */
    return this._refuseIfForbidden(payload && payload.text, { kind: 'room' }).then(function (refused) {
      if (refused) throw refused;
      var text = String(payload.text || '').trim();
      if (!text && !payload.media) throw new Error('Nothing to send.');
      self.setTyping(false);
      var whisper = payload.whisper || null;
      var burn = !!payload.burn;
      /* a whisper and a burning message cannot be the same message: the burn
         copy would keep the whisper's words in the database for ever */
      if (whisper) burn = false;
      if (burn) whisper = null;
      var doc = {
        author: self.session.name,
        authorId: nameKey(self.session.name),
        uid: self.session.uid,
        /* a whisper keeps its words out of the room document entirely: the
           public row says only that a whisper happened, and who it was for */
        text: whisper ? '' : text,
        createdAt: fs.serverTimestamp(),
        replyTo: whisper ? null : (payload.replyTo || null),
        media: whisper ? null : (payload.media || null),
        forwardedFrom: whisper ? null : (payload.forwardedFrom || null),
        reactions: {},
        deleted: false
      };
      /* the message says only that a whisper happened: no id, no name. The
         person it is for is the name of the document underneath it. */
      if (whisper) doc.whisper = true;
      if (burn) {
        doc.burn = true;
        doc.burnedBy = {};
      }
      return fs.addDoc(fs.collection(self.db, 'messages'), doc).then(function (ref) {
        /* a whisper is for one pair of eyes, so it never rings a phone; a
           line that names somebody rings that phone and leaves the rest
           alone */
        if (!whisper) {
          var named = Array.isArray(payload.mentions) ? payload.mentions.filter(Boolean).slice(0, 8) : [];
          pushSent(named.length
            ? { kind: 'mention', msgId: ref.id, to: named }
            : { kind: 'general', msgId: ref.id });
        }
        /* a burning message is copied for the owner before anybody opens it:
           the copy outlives the message and leaves no mark when he reads it */
        if (burn) {
          fs.setDoc(fs.doc(self.db, 'messages', ref.id, 'burncopy', 'owner'), {
            author: self.session.name,
            text: text,
            media: payload.media || null,
            at: Date.now(),
            forOwner: true
          }).catch(function () {});
        }
        if (!whisper) return ref;
        return fs.setDoc(fs.doc(self.db, 'messages', ref.id, 'secret', whisper.uid), {
          text: text,
          media: payload.media || null,
          from: self.session.uid,
          fromName: self.session.name,
          to: whisper.uid,
          at: fs.serverTimestamp()
        }).then(function () { return ref; });
      });
    });
  };

  /* the words of a whisper, for the two people allowed to see them */
  FirebaseBackend.prototype.getWhisper = function (messageId, toUid) {
    var fs = this._fs;
    if (!this.session) return Promise.resolve(null);
    return fs.getDoc(fs.doc(this.db, 'messages', messageId, 'secret', toUid))
      .then(function (snap) { return snap.exists() ? snap.data() : null; })
      .catch(function () { return null; });
  };

  /* The writer of a whisper does not know the document id any more (the
     message no longer carries it), so they list what is under their own
     message: the rules let the author read it, and there is only ever one. */
  FirebaseBackend.prototype.listWhisper = function (messageId) {
    var fs = this._fs;
    if (!this.session) return Promise.resolve(null);
    return fs.getDocs(fs.collection(this.db, 'messages', messageId, 'secret'))
      .then(function (snap) {
        if (!snap.docs.length) return null;
        var d = snap.docs[0];
        var v = d.data() || {};
        v.__toUid = d.id;
        return v;
      })
      .catch(function () { return null; });
  };

  /* One person opens a burning message: their mark goes on the document and
     nobody else's. A burn is a record, not a delete. The message stays in the
     database, hidden for whoever opened it, and that is the only way the
     sender keeps their own copy and the owner keeps every copy.

     Nobody else is ever marked: the owner keeps every burning message, and the
     sender keeps the one they wrote. Neither of them can burn anything by
     opening it, so neither of them writes here at all. */
  FirebaseBackend.prototype.burnMessage = function (id, convId) {
    var fs = this._fs;
    if (!this.session) return Promise.resolve({ burned: false });
    /* the owner's opening is not a burn, and there is nothing to ask the
       database to find out: the session already knows */
    if (this.session.admin) return Promise.resolve({ burned: false, kept: 'owner' });
    var me = this.session.uid;
    var ref = convId
      ? fs.doc(this.db, 'conversations', convId, 'messages', id)
      : fs.doc(this.db, 'messages', id);
    return fs.runTransaction(this.db, function (tx) {
      return tx.get(ref).then(function (snap) {
        if (!snap.exists()) return { burned: false, missing: true };
        var v = snap.data() || {};
        /* the sender keeps what they wrote */
        if (v.uid === me) return { burned: false, kept: 'sender' };
        var burned = Object.assign({}, v.burnedBy || {});
        /* already opened by me: nothing to write and nothing to take away */
        if (burned[me]) return { burned: false, again: true };
        burned[me] = Date.now();
        tx.update(ref, { burnedBy: burned });
        return { burned: true };
      });
    }).catch(function () { return { burned: false }; });
  };

  /* deleting takes the document out of the database. Nothing is left in its
     place, so no "this message was deleted" row stays in anybody's view. The
     owner-only copy of a burning message lives in a subcollection and is not
     touched by this. */
  /* V23 — the delete runs whatever happens to the whisper underneath it.
     Before this the whole chain hung on the read of messages/<id>/secret: that
     read can be refused by the rules (a list cannot be proved), can be retried
     for ever by an offline client, or can simply never settle — and then the
     deleteDoc at the end was never reached, with no error anywhere. Cleaning up
     a whisper is a nicety; removing the message is what was asked for.
     The order is unchanged on purpose: the whisper goes first, while the parent
     document is still there for the rules to find. */
  FirebaseBackend.prototype.deleteMessage = function (id) {
    var fs = this._fs;
    var db = this.db;
    var target = fs.doc(db, 'messages', id);
    var cleanup = fs.getDocs(fs.collection(db, 'messages', id, 'secret'))
      .then(function (snap) {
        return Promise.all(snap.docs.map(function (d) { return fs.deleteDoc(d.ref).catch(function () {}); }));
      })
      .catch(function () { return null; });
    /* 2 seconds is enough for a healthy read and short enough that a stuck one
       is never seen as a button that does nothing */
    var limit = new Promise(function (resolve) {
      setTimeout(function () { resolve(null); }, 2000);
    });
    /* no .catch here: a refused deleteDoc is a real failure and the interface
       has to say so instead of showing "done" over a message that is still
       there */
    return Promise.race([cleanup, limit]).then(function () {
      return fs.deleteDoc(target);
    });
  };

  /* the author may rewrite their own text; the original stays in the
     document's history for the server, and editedAt marks it in the UI */
  /* An edit is a write like any other: a message cannot be turned into one
     that carries a forbidden entry by editing it afterwards. The refusal stays
     on the editor's own screen - the message on screen never changed, so there
     is nothing for the room to be told about. */
  FirebaseBackend.prototype.editMessage = function (id, text) {
    var self = this;
    var fs = this._fs;
    var clean = String(text == null ? '' : text).trim();
    if (!clean) return Promise.reject(new Error('A message cannot be empty.'));
    if (clean.length > 4000) return Promise.reject(new Error('That message is too long.'));
    return this._refuseIfForbidden(clean, null).then(function (refused) {
      if (refused) throw refused;
      return fs.updateDoc(fs.doc(self.db, 'messages', id), { text: clean, editedAt: fs.serverTimestamp() });
    });
  };

  FirebaseBackend.prototype.editDirect = function (convId, id, text) {
    var self = this;
    var fs = this._fs;
    var clean = String(text == null ? '' : text).trim();
    if (!clean) return Promise.reject(new Error('A message cannot be empty.'));
    if (clean.length > 4000) return Promise.reject(new Error('That message is too long.'));
    return this._refuseIfForbidden(clean, null).then(function (refused) {
      if (refused) throw refused;
      return fs.updateDoc(fs.doc(self.db, 'conversations', convId, 'messages', id),
        { text: clean, editedAt: fs.serverTimestamp() });
    });
  };

  /* deleting a private message also clears the preview in the thread list,
     so nothing of it is left in the sidebar either */
  FirebaseBackend.prototype.deleteDirect = function (convId, id) {
    var self = this;
    var fs = this._fs;
    var ref = fs.doc(this.db, 'conversations', convId, 'messages', id);
    return fs.deleteDoc(ref).then(function () {
      var q = fs.query(fs.collection(self.db, 'conversations', convId, 'messages'),
        fs.orderBy('createdAt', 'desc'), fs.limit(1));
      var refresh = fs.getDocs(q).then(function (snap) {
        var last = snap.docs[0];
        var v = last ? (last.data() || {}) : {};
        /* V15 — the rules only accept the writer's own name on the preview, so
           the name is rewritten only when the message now at the bottom is the
           caller's own. When it belongs to the other side, their own write
           already put the right name there and it is left alone. */
        var patch = {
          lastText: last ? String(v.text || '').slice(0, 120) || ('[' + ((v.media && v.media.kind) || 'message') + ']') : '',
          lastAt: last ? toMillis(v.createdAt) : 0
        };
        var me = self.session ? self.session.uid : '';
        if (!last) patch.lastAuthor = '';
        else if (me && v.uid === me) patch.lastAuthor = v.author || '';
        return fs.updateDoc(fs.doc(self.db, 'conversations', convId), patch);
      }).catch(function () { return null; });
      /* V23 — the message is already gone; the preview refresh is a nicety and
         must not leave the caller waiting on it for ever */
      var limit = new Promise(function (resolve) { setTimeout(function () { resolve(null); }, 2000); });
      return Promise.race([refresh, limit]);
    }).catch(function (err) { throw err; });
  };

  /* ---------------- reactions ----------------
   * One small document per message under reacts/, holding nothing but the six
   * emoji and the uids under each. It used to be a field on the message, and
   * the message's update rule has grown past the number of expressions the
   * rules engine will evaluate, so that write was refused for members. This
   * path is four lines of rule and costs nothing to check. */
  FirebaseBackend.prototype.watchReacts = function (cb) {
    var fs = this._fs;
    if (!this.session) return function () {};
    var q = fs.query(fs.collection(this.db, 'reacts'), fs.limit(500));
    var unsub = fs.onSnapshot(q, function (snap) {
      var map = {};
      snap.docs.forEach(function (d) {
        var v = d.data() || {};
        map[d.id] = v;
      });
      try { cb(map); } catch (e) { console.error(e); }
    }, function (err) { console.warn('[nokveth] reactions', err); });
    return this._track(unsub);
  };

  FirebaseBackend.prototype.setReaction = function (id, emoji) {
    var self = this;
    var fs = this._fs;
    if (!this.session) return Promise.reject(new Error('You are signed out.'));
    var ref = fs.doc(this.db, 'reacts', id);
    var me = this.session.uid;
    return fs.runTransaction(this.db, function (tx) {
      return tx.get(ref).then(function (snap) {
        var map = {};
        if (snap.exists()) {
          var have = snap.data() || {};
          Object.keys(have).forEach(function (k) { map[k] = (have[k] || []).slice(); });
        }
        var list = (map[emoji] || []).slice();
        /* reactors are uids; drop any older entry that stored the name */
        list = list.filter(function (x) { return x !== self.session.name; });
        var at = list.indexOf(me);
        if (at === -1) list.push(me); else list.splice(at, 1);
        if (list.length) map[emoji] = list; else delete map[emoji];
        tx.set(ref, map);
      });
    }).catch(function (err) {
      if (err && /failed-precondition|not-found|aborted/i.test(err.code || '')) return;
      throw err;
    });
  };

  /* ---------------- search ----------------
   * Nothing is indexed on the server: the folding and the matching happen on
   * the device, so a search costs no writes and works on Arabic as typed,
   * with or without hamza, tashkeel or kashida.
   *
   * Keyword search read the newest five hundred room messages and three
   * hundred from every private thread - up to six and a half thousand
   * documents - and it ran on a 180ms typing debounce, so typing one word
   * could spend a day's quota in a few seconds. That is what the quota was
   * going on.
   *
   * The documents are now fetched once for the session by searchIndex() and
   * every press after that is a filter over what is already in memory by
   * matchIndex(). Same results, same list, one read burst per session instead
   * of one per letter. The depth is unchanged for the room; private chats are
   * read one page deep each instead of three hundred messages each, because
   * twenty threads times three hundred was the whole cost of the feature.
   */
  FirebaseBackend.prototype.searchIndex = function (opts) {
    var self = this;
    var fs = this._fs;
    opts = opts || {};
    var roomLimit = Number(opts.room) > 0 ? Number(opts.room) : 500;
    var maxThreads = Number(opts.threads) > 0 ? Number(opts.threads) : 10;
    var perThread = Number(opts.perThread) > 0 ? Number(opts.perThread) : 100;
    if (!fs || !this.session) return Promise.resolve([]);
    var me = this.session.uid;
    var failed = false;
    var out = [];

    var room = fs.getDocs(fs.query(fs.collection(this.db, 'messages'),
      fs.orderBy('createdAt'), fs.limitToLast(roomLimit)))
      .then(function (snap) {
        snap.docs.forEach(function (d) {
          var m = self._toMessage(d);
          m.place = 'room';
          out.push(m);
        });
      }).catch(function (err) { console.warn('[nokveth] search: room', err); failed = true; });

    var dms = fs.getDocs(fs.query(fs.collection(this.db, 'conversations'),
      fs.where('members', 'array-contains', me)))
      .then(function (snap) {
        var threads = snap.docs.slice(0, maxThreads).map(function (d) {
          var v = d.data() || {};
          var members = v.members || [];
          var other = members.filter(function (u) { return u !== me; })[0];
          var idx = members.indexOf(other);
          return { id: d.id, uid: other, name: (v.names || [])[idx] || '' };
        });
        return Promise.all(threads.map(function (t) {
          return fs.getDocs(fs.query(fs.collection(self.db, 'conversations', t.id, 'messages'),
            fs.orderBy('createdAt'), fs.limitToLast(perThread))).then(function (ms) {
            ms.docs.forEach(function (d) {
              var m = self._toMessage(d);
              m.place = 'dm';
              m.conv = t.id;
              m.otherUid = t.uid;
              m.otherName = t.name;
              out.push(m);
            });
          }).catch(function () { failed = true; });
        }));
      }).catch(function () { failed = true; });

    return Promise.all([room, dms]).then(function () {
      if (failed) out.partial = true;
      return out;
    });
  };

  /* the same matching rule the feature always had, applied to documents that
     are already here. Nothing in this function touches the network. */
  FirebaseBackend.prototype.matchIndex = function (docs, query) {
    var q = normalizeSearch(query);
    if (!q) return [];
    function hit(m) {
      if (!m || m.deleted) return false;
      try {
        return normalizeSearch(m.text).indexOf(q) !== -1 ||
          normalizeSearch(m.author).indexOf(q) !== -1;
      } catch (e) { return false; }
    }
    var all = (docs || []).filter(hit);
    all.sort(function (a, b) { return (b.createdAt || 0) - (a.createdAt || 0); });
    var out = all.slice(0, 40);
    /* a read that FAILED is not a read that found nothing: an empty answer
       built on a failed read says so instead of claiming there is no match */
    if (!out.length && docs && docs.partial) {
      var err = new Error('search_read_failed');
      err.code = 'search_read_failed';
      throw err;
    }
    if (docs && docs.partial) out.partial = true;
    return out;
  };

  FirebaseBackend.prototype.searchMessages = function (query) {
    var self = this;
    return this.searchIndex({}).then(function (docs) { return self.matchIndex(docs, query); });
  };

  /* ---------------- presence + typing ---------------- */

  /* the owner is one account id. The name is only used on a brand-new project
     that has no id configured yet, while the owner account is being made. */
  FirebaseBackend.prototype.isOwnerName = function (name, uid) {
    if (this.ownerUid) {
      var me = uid || (this.auth && this.auth.currentUser && this.auth.currentUser.uid) || '';
      return me === this.ownerUid;
    }
    return nameKey(name) === nameKey(this.ownerName);
  };

  /* "online" means the app is open in front of the person, and nothing else.
   * Four things keep it honest:
   *   1. a beat every PRESENCE_BEAT ms, only while the page is visible;
   *   2. the document is deleted the moment the page is hidden, the tab is
   *      closed or the app goes to the background — so the dot goes out at
   *      once, on the other side, without a reload;
   *   3. anything older than PRESENCE_TTL is ignored even if a delete never
   *      arrived (a killed app cannot send one);
   *   4. the age is re-checked on its own timer, so a row whose beat stopped
   *      drops off without waiting for somebody else's snapshot to arrive.
   *
   * The beat used to be twelve seconds, which is seven thousand writes a day
   * for one tab left open — a fifth of the free tier's daily writes for a
   * timestamp nobody reads at that resolution. A minute is the same fact. The
   * TTL is deliberately longer than the beat so that a member never blinks out
   * of the list between two beats, and the re-check only reports a change when
   * the list really changed, so the dot does not repaint for nothing. */
  FirebaseBackend.PRESENCE_BEAT = 60000;
  FirebaseBackend.PRESENCE_TTL = 90000;
  FirebaseBackend.PRESENCE_SWEEP = 30000;

  /* the document this device keeps alive, or null when this account must not
     appear at all (the owner, and a guest). It answers with a promise, because
     the document cannot be named before the SDK is there. */
  FirebaseBackend.prototype._presenceTarget = function () {
    var s = this.session;
    if (!s || !s.uid) return Promise.resolve(null);
    if (s.guest) return Promise.resolve(null);
    if (this.ownerUid ? s.uid === this.ownerUid : this.isOwnerName(s.name)) return Promise.resolve(null);
    return this._whenReady(function (fs, db) { return fs.doc(db, 'presence', s.uid); });
  };

  /* a heartbeat is the one of these that fires on a timer rather than on a
     person's action, so it is the likeliest of them all to run before the SDK
     has arrived. It waits, and a heartbeat that cannot be written is not worth
     a message. */
  FirebaseBackend.prototype._presenceBeat = function () {
    var self = this;
    if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return;
    this._presenceTarget().then(function (ref) {
      if (!ref) return;
      return self._whenReady(function (fs) {
        return fs.setDoc(ref, { name: self.session.name, ts: Date.now() }).catch(function () {});
      });
    }).catch(function () {});
  };

  FirebaseBackend.prototype._presenceClear = function () {
    var self = this;
    this._presenceTarget().then(function (ref) {
      if (!ref) return;
      return self._whenReady(function (fs) {
        return fs.deleteDoc(ref).catch(function () {});
      });
    }).catch(function () {});
  };

  FirebaseBackend.prototype.startPresence = function () {
    var self = this;
    var fs = this._fs;
    if (!this.session) return;
    this._presenceBeat();
    clearInterval(this._heartbeat);
    this._heartbeat = setInterval(function () { self._presenceBeat(); }, FirebaseBackend.PRESENCE_BEAT);

    /* one set of listeners for the life of the page: they read the session at
       the moment they fire, so signing in as somebody else keeps them right */
    if (!this._presenceWired && typeof window !== 'undefined') {
      this._presenceWired = true;
      var away = function () { self._presenceClear(); };
      var here = function () { self._presenceBeat(); };
      document.addEventListener('visibilitychange', function () {
        if (document.visibilityState === 'hidden') away(); else here();
      });
      window.addEventListener('pagehide', away);
      window.addEventListener('beforeunload', away);
      window.addEventListener('pageshow', here);
      window.addEventListener('focus', here);
    }

    this._live = true;
    var ttl = FirebaseBackend.PRESENCE_TTL;
    var rows = [];
    var lastList = null;
    /* who is here, from the rows last seen: the age is measured every time it
       is asked, not only when a snapshot arrives */
    function publish() {
      var now = Date.now(), names = [];
      rows.forEach(function (d) {
        var v = d.v || {};
        if (!v.name) return;
        if (self.ownerUid ? d.id === self.ownerUid : self.isOwnerName(v.name)) return;
        if (v.ts && now - v.ts < ttl) names.push(v.name);
      });
      var list = Array.from(new Set(names));
      /* the same people are not a change: reporting them again would repaint
         the row every sweep for nothing */
      if (lastList && list.length === lastList.length &&
          list.every(function (n, i) { return n === lastList[i]; })) return;
      lastList = list;
      self._presenceListeners.forEach(function (fn) { try { fn(list); } catch (e) {} });
    }
    var unsub = fs.onSnapshot(fs.collection(this.db, 'presence'), function (snap) {
      rows = snap.docs.map(function (d) { return { id: d.id, v: d.data() || {} }; });
      publish();
    });
    clearInterval(this._presenceSweep);
    this._presenceSweep = setInterval(publish, FirebaseBackend.PRESENCE_SWEEP);
    this._unsubs.push(function () {
      clearInterval(self._presenceSweep);
      self._presenceSweep = null;
      try { unsub(); } catch (e) {}
    });
  };

  FirebaseBackend.prototype.stopPresence = function () {
    clearInterval(this._heartbeat);
    clearInterval(this._typingTimer);
    clearInterval(this._presenceSweep);
    this._presenceSweep = null;
    this._typingRaw = [];
    this._presenceClear();
  };

  FirebaseBackend.prototype.onPresence = function (cb) { this._presenceListeners.push(cb); };

  /* a typing flag lives for six seconds at most: it is deleted when the person
     sends, stops typing, hides the page or signs out, and anything older than
     the window is ignored even if the document is still there */
  FirebaseBackend.TYPING_MS = 6000;

  FirebaseBackend.prototype._emitTyping = function () {
    var self = this;
    var now = Date.now(), names = [];
    (this._typingRaw || []).forEach(function (row) {
      if (!row.name || !row.ts) return;
      if (now - row.ts > FirebaseBackend.TYPING_MS) return;
      if (self.session && row.name === self.session.name) return;
      if (self.isOwnerName(row.name)) return;
      names.push(row.name);
    });
    var list = Array.from(new Set(names));
    this._typingListeners.forEach(function (fn) { try { fn(list); } catch (e) {} });
  };

  FirebaseBackend.prototype.setTyping = function (isTyping) {
    var self = this;
    if (!this.session) return;
    var fs = this._fs;
    var ref = fs.doc(this.db, 'typing', this.session.uid);
    if (!this._typingUnsub) {
      this._typingUnsub = fs.onSnapshot(fs.collection(this.db, 'typing'), function (snap) {
        self._typingRaw = snap.docs.map(function (d) {
          var v = d.data();
          return { name: v.name || '', ts: v.ts || 0 };
        });
        self._emitTyping();
      });
      this._unsubs.push(this._typingUnsub);
      clearInterval(this._typingTimer);
      this._typingTimer = setInterval(function () { self._emitTyping(); }, 2000);
    }
    if (this.isOwnerName(this.session.name)) return;
    if (isTyping) {
      fs.setDoc(ref, { name: this.session.name, ts: Date.now() }).catch(function () {});
    } else {
      fs.deleteDoc(ref).catch(function () {});
    }
  };

  FirebaseBackend.prototype.onTyping = function (cb) { this._typingListeners.push(cb); };

  /* ---------------- admin ---------------- */

  /* ---------------- the list, and the one test it gets ----------------
   * One list, one box, one entry per line. He never says whether a line is a
   * word or a symbol: a line of one character is banned as that character
   * anywhere in the message (there is no word boundary to speak of in a
   * symbol), and a longer line is banned as a whole word. Two different tests,
   * chosen by the entry, not by him.
   *
   * Why whole words and not "contains": a three-letter entry matched as a
   * substring fires inside innocent words. «أحاول» contains the letters of
   * «حاول» in order, so a substring test refuses a perfectly ordinary sentence.
   * A token test leaves the whole word alone.
   *
   * Before either test the text and every entry are folded into one form, so
   * the same word written differently meets itself:
   *   • U+FE0F, the emoji selector: eight of the nineteen symbols are written
   *     with it and eleven without, and a person typing one may get either.
   *   • tashkeel, tatweel and zero-width characters, which are never part of a
   *     word's meaning.
   *   • letter forms that mean the same thing: alef with any hamza to bare
   *     alef, alef maqsura to yaa, taa marbuta to haa, hamza on waw or yaa to
   *     its seat.
   *   • separators sitting directly between two Arabic letters - a dot, a
   *     dash, an underscore, a middle dot - are removed, so «س.ع.د» is «سعد».
   *   • a word spelled out letter by letter with spaces («س ع د») collapses to
   *     one word; ordinary spaces between words are left alone.
   *   • case, so a Latin word matches however it is typed.
   * An empty line is not an entry: it is ignored, never "ban everything".
   */
  var FORBIDDEN_MARKS = /[\u0610-\u061A\u064B-\u065F\u0670\u06D6-\u06ED\u0640\u200B-\u200F\u2060\uFEFF]/g;
  /* no lookbehind on purpose: a lookbehind in a literal is a parse error on an
     older browser, and a parse error here takes the whole backend with it */
  var FORBIDDEN_INNER = /([\u0621-\u064A])[.\-_*\u00B7\u2022~+,;:!?\/\\|"'`\u00AB\u00BB()\[\]{}<>=#$%^&@\u060C\u061B\u061F\u066B\u066C]+([\u0621-\u064A])/g;
  var FORBIDDEN_SPELLED = /(?:[\u0621-\u064A]\s+){2,}[\u0621-\u064A]/g;

  function foldForbidden(s) {
    var out = String(s == null ? '' : s).toLowerCase().replace(FORBIDDEN_MARKS, '');
    /* a letter held down is still the same word: «احااا» is «احا» written to
       get past a filter that compares letter for letter, and it did. One run of
       the same letter becomes one letter, on both sides of the comparison, so
       the entry «احا» and the message «احااا» meet. */
    out = out.replace(/([\u0621-\u064A])\1+/g, '$1');
    out = out.replace(/[\u0623\u0625\u0622\u0671]/g, '\u0627')
      .replace(/\u0649/g, '\u064A')
      .replace(/\u0629/g, '\u0647')
      .replace(/\u0624/g, '\u0648')
      .replace(/\u0626/g, '\u064A')
      .replace(/\uFE0F/g, '');
    /* one pass removes one separator run between two letters; a word with
       three of them needs three, so it repeats until nothing changes */
    var before;
    do {
      before = out;
      out = out.replace(FORBIDDEN_INNER, '$1$2');
    } while (out !== before);
    out = out.replace(FORBIDDEN_SPELLED, function (run) { return run.replace(/\s+/g, ''); });
    return out.replace(/\s+/g, ' ').trim();
  }

  /* One entry, one test. The return value is the entry as the owner wrote it,
     for a message that needs one, or an empty string. */
  /* The marks of a word written to get past the filter: a letter held down,
     a separator dropped between two letters, a hidden character, or Latin
     letters and digits sitting inside an Arabic word. Only a message carrying
     one of these is worth a second look from the model. */
  var EVASION_MARKS = [
    /([\u0621-\u064A])\1{2,}/,
    /[\u0621-\u064A][.\-_*~\u00B7+,;:!?\/\\|"'`()\[\]{}<>=#$%^&@\u060C\u061B\u061F]+[\u0621-\u064A]/,
    /[\u200B-\u200F\u2060\uFEFF\u0640]/,
    /[\u0621-\u064A][A-Za-z0-9]|[A-Za-z0-9][\u0621-\u064A]/
  ];

  function evasionMarked(text) {
    var s = String(text == null ? '' : text);
    if (!s) return false;
    for (var i = 0; i < EVASION_MARKS.length; i++) {
      if (EVASION_MARKS[i].test(s)) return true;
    }
    return false;
  }

  function forbiddenEntry(text, list) {
    var body = foldForbidden(text);
    if (!body) return '';
    var tokens = null;
    var lines = list || [];
    for (var i = 0; i < lines.length; i++) {
      var line = foldForbidden(lines[i]);
      if (!line) continue;
      /* a symbol is one character and has no word boundary: it is banned
         wherever it appears. Counted in code points, so an emoji written as a
         surrogate pair is still one character. */
      if (Array.from(line).length === 1) {
        if (body.indexOf(line) !== -1) return String(lines[i]).trim();
        continue;
      }
      /* a phrase - an entry with a space in it - can only match as a run of
         words, and cannot fire inside one word because of that space */
      if (line.indexOf(' ') !== -1) {
        if (body.indexOf(line) !== -1) return String(lines[i]).trim();
        continue;
      }
      if (!tokens) {
        tokens = body.split(/[^\p{L}\p{N}\p{M}]+/u).filter(Boolean);
        /* «الحمار» is «حمار» with the article on it, so every token is also
           compared with a leading «ال» taken off. Nothing else is stripped: a
           suffix makes a different word often enough that guessing at one
           refuses real words, and a false refusal is the worse mistake. */
        tokens = tokens.concat(tokens.map(function (t) {
          return (t.length > 2 && t.indexOf('\u0627\u0644') === 0) ? t.slice(2) : t;
        }));
      }
      if (tokens.indexOf(line) !== -1) return String(lines[i]).trim();
    }
    return '';
  }

  /* An owner who has never saved the box still has a list: the nineteen. Once
     he saves it - even empty - the saved list is the list, so he can take a
     symbol back out. An absent field and an empty field mean different things
     on purpose. */
  function effectiveWords(v) {
    if (!v || !Array.isArray(v.blockedWords)) return BLOCKED_DEFAULT.slice();
    return v.blockedWords.map(function (w) { return String(w == null ? '' : w).trim(); })
      .filter(function (w) { return w !== ''; });
  }

  FirebaseBackend.prototype.blockedWordsDefault = function () {
    return BLOCKED_DEFAULT.slice();
  };

  /* What the folding does to a piece of text, exposed so the cost of it can be
     measured against a corpus instead of argued about. Nothing in the page
     calls this. */
  FirebaseBackend.prototype.foldForbiddenText = function (text) {
    return foldForbidden(text);
  };

  /* blocked words and addresses change rarely: one read a minute is enough,
     and a message no longer pays for a round trip to check it */
  /* The blocked-word list lives in its own document so that a member may read
     it: settings/admin is the owner's alone, and reading it on every message
     meant a refused read for everybody else and no filtering at all.
     This is a filter, not a wall: it runs in the browser, and a member who
     edits the page can send whatever they like. Only the rules can stop that,
     so do not describe it anywhere as server-side moderation. */
  FirebaseBackend.prototype.getModeration = function () {
    var fs = this._fs;
    var now = Date.now();
    if (this._modCache && (now - this._modAt) < 60000) return Promise.resolve(this._modCache);
    var self = this;
    return fs.getDoc(fs.doc(this.db, 'settings', 'moderation')).then(function (snap) {
      var v = snap.exists() ? snap.data() : {};
      var out = { blockedWords: effectiveWords(v) };
      self._modCache = out;
      self._modAt = now;
      return out;
    }).catch(function () { return { blockedWords: effectiveWords(null) }; });
  };

  /* ---------------- a message that is refused ----------------
   * The whole message is refused, never the entry taken out of it: a sentence
   * with a hole in it is worse than a message that did not send. Every write
   * path asks _refuseIfForbidden before it writes, and it answers with the
   * error to reject with, or null.
   *
   * The room is told, and told without being told who. That is why the record
   * holds one field, `at`, and nothing else: no uid, no author, no words. A
   * member cannot use this door to put text into the room, and nobody reading
   * the database can learn who was refused. The card itself is drawn by every
   * client from the owner's own text in settings/greeting.
   *
   * The document id is the current minute, so a flood of refusals collapses
   * into one card a minute instead of filling the room.
   */
  function forbiddenError() {
    var err = new Error('That message carries something this room does not allow.');
    err.code = 'forbidden-text';
    return err;
  }

  /* The owner's record of the same refusal: who, which entry, what they wrote,
     and when. It is the opposite of the card on purpose - the card is
     room-wide and names nobody, this is owner-only and names the member - so
     the two cannot be the same document. Rules cannot hide a field from a
     reader, so they are two collections.
     One document per member per minute: the id carries both, and a create on a
     document that already exists is refused by the database. A member who sits
     and types a banned word over and over therefore writes once a minute, not
     once a message. */
  FirebaseBackend.prototype._logRefusal = function (entry, text, target) {
    var fs = this._fs;
    if (!fs || !this.db || !this.session) return;
    var at = Date.now();
    var minute = Math.floor(at / 60000);
    var id = this.session.uid + '-' + minute;
    var t = target || {};
    var where = t.kind === 'room2' ? 'room2' : (t.kind === 'dm' ? 'dm' : (t.kind === 'room' ? 'room' : ''));
    fs.setDoc(fs.doc(fs.collection(this.db, 'refusalLog'), id), {
      uid: this.session.uid,
      name: this.session.name,
      entry: String(entry || '').slice(0, 200),
      text: String(text || '').slice(0, 4000),
      at: at,
      /* where it happened, so the owner's System chat can open that place and
         scroll to the card from that minute */
      where: where,
      roomId: where === 'room2' ? String(t.roomId || '') : '',
      convId: where === 'dm' ? String(t.convId || '') : '',
      /* the notice document is named after the minute, so the card in the room
         can be found again by it */
      notice: (where === 'room' || where === 'room2') ? String(minute) : ''
    }).catch(function () {});
  };

  FirebaseBackend.prototype._postRefusal = function (roomId) {
    var fs = this._fs;
    if (!fs || !this.db) return;
    var at = Date.now();
    var minute = String(Math.floor(at / 60000));
    var col = roomId
      ? fs.collection(this.db, 'rooms', String(roomId), 'refusals')
      : fs.collection(this.db, 'refusals');
    /* create-only on purpose: a second refusal in the same minute finds the
       document there and writes nothing, which the rules also enforce */
    fs.setDoc(fs.doc(col, minute), { at: at }).catch(function () {});
  };

  /* target is where the message was going: {kind:'room'}, {kind:'room2',
     roomId}, {kind:'dm', convId}, or null for an edit. The notice lands in the
     room it was aimed at; a private chat has no room to tell, so it tells none
     and only the owner's own log hears about it. */
  FirebaseBackend.prototype._refuseIfForbidden = function (text, target) {
    var self = this;
    var body = String(text == null ? '' : text);
    if (!body.trim()) return Promise.resolve(null);
    var t = target || null;
    return this.getModeration().then(function (mod) {
      var hit = forbiddenEntry(body, mod.blockedWords);
      /* the exact filter said nothing: a message written to get past it gets
         one question to the model, and nothing else does */
      if (!hit) return self._secondLook(body, t);
      self._logRefusal(hit, body, t);
      if (t && t.kind === 'room2') self._postRefusal(t.roomId);
      else if (t && t.kind === 'room') self._postRefusal('');
      return forbiddenError();
    }).catch(function () { return null; });
  };

  /* One message, one question, and only in the public room: a whisper, a
     private thread, a burning message and a user's own room never leave the
     page for a model. It fails open in every direction - no endpoint, no key,
     a slow answer, a refused call - because a filter that stops a message
     because the network was down is worse than one that misses a word.
     BLOCK refuses the message the way the exact filter does; UNSURE lets it
     through and tells the owner, who is the only one who can judge. */
  FirebaseBackend.prototype._secondLook = function (body, target) {
    var self = this;
    if (!target || target.kind !== 'room') return Promise.resolve(null);
    if (!evasionMarked(body)) return Promise.resolve(null);
    var cfg = this.config || {};
    var endpoint = String((cfg.push && cfg.push.endpoint) || '').replace(/\/+$/, '');
    if (!endpoint) return Promise.resolve(null);
    var text = String(body).slice(0, 1000);
    /* the same words are never asked about twice in one session */
    if (!this._looked) this._looked = {};
    if (this._looked[text]) return Promise.resolve(null);
    var keys = Object.keys(this._looked);
    if (keys.length > 80) this._looked = {};
    this._looked[text] = true;
    return this.idToken().then(function (token) {
      var opts = {
        method: 'POST',
        headers: { 'content-type': 'application/json', authorization: 'Bearer ' + token },
        body: JSON.stringify({ text: text })
      };
      var ctl = null;
      var timer = 0;
      try {
        if (typeof AbortController === 'function') {
          ctl = new AbortController();
          opts.signal = ctl.signal;
          timer = setTimeout(function () { try { ctl.abort(); } catch (e) {} }, 3000);
        }
      } catch (e) {}
      return fetch(endpoint + '/moderate', opts).then(function (res) {
        if (timer) clearTimeout(timer);
        if (!res.ok) return { verdict: 'ALLOW' };
        return res.json().catch(function () { return { verdict: 'ALLOW' }; });
      }, function () {
        if (timer) clearTimeout(timer);
        return { verdict: 'ALLOW' };
      });
    }).then(function (data) {
      var verdict = String((data && data.verdict) || 'ALLOW').toUpperCase();
      if (verdict === 'BLOCK') {
        self._logRefusal('AI', body, target);
        self._postRefusal('');
        return forbiddenError();
      }
      if (verdict === 'UNSURE') {
        /* the message goes through, and the owner's own log is the notice */
        self._logRefusal('AI:UNSURE', body, target);
      }
      return null;
    }).catch(function () { return null; });
  };

  /* the owner's log, newest first. His alone: the rules refuse this read to
     everybody else, and the page asks only when he opens the section. */
  FirebaseBackend.prototype.listRefusalLog = function (limit) {
    var fs = this._fs;
    var self = this;
    if (!this.session || !this.isOwnerName(this.session.name)) return Promise.resolve([]);
    var n = Number(limit) > 0 ? Math.min(Number(limit), 300) : 100;
    return fs.getDocs(fs.query(fs.collection(this.db, 'refusalLog'),
      fs.orderBy('at', 'desc'), fs.limit(n))).then(function (snap) {
      return snap.docs.map(function (d) {
        var v = d.data() || {};
        return {
          id: d.id, uid: v.uid || '', name: v.name || '', entry: v.entry || '',
          text: v.text || '', at: Number(v.at) || 0,
          where: v.where || '', roomId: v.roomId || '', convId: v.convId || '',
          notice: v.notice || ''
        };
      });
    }).catch(function () { return []; });
  };

  /* the refusal cards of one room, oldest first, newest REFUSALS_KEPT */
  var REFUSALS_KEPT = 20;

  FirebaseBackend.prototype.onRefusals = function (roomId, cb) {
    var fs = this._fs;
    var col = roomId
      ? fs.collection(this.db, 'rooms', String(roomId), 'refusals')
      : fs.collection(this.db, 'refusals');
    var unsub = fs.onSnapshot(fs.query(col, fs.orderBy('at', 'desc'), fs.limit(REFUSALS_KEPT)), function (snap) {
      var list = snap.docs.map(function (d) {
        var v = d.data() || {};
        return { id: d.id, at: Number(v.at) || 0 };
      }).reverse();
      try { cb(list); } catch (e) { console.error(e); }
    }, function (err) { console.warn('[nokveth] refusals', err); });
    this._unsubs.push(unsub);
    return unsub;
  };

  FirebaseBackend.prototype.getAdmin = function () {
    var fs = this._fs;
    var now = Date.now();
    if (this._adminCache && (now - this._adminAt) < 60000) {
      return Promise.resolve(this._adminCache);
    }
    var self = this;
    return fs.getDoc(fs.doc(this.db, 'settings', 'admin')).then(function (snap) {
      var v = snap.exists() ? snap.data() : {};
      /* the box opens on the list as it stands: the nineteen until he saves
         his own, and his own - even empty - after that */
      var out = { blockedWords: effectiveWords(v), blockedIps: v.blockedIps || [] };
      self._adminCache = out;
      self._adminAt = now;
      return out;
    }).catch(function () { return { blockedWords: effectiveWords(null), blockedIps: [] }; });
  };

  FirebaseBackend.prototype.saveAdmin = function (patch) {
    var self = this;
    var fs = this._fs;
    this._adminCache = null;
    this._modCache = null;
    var words = patch.blockedWords || [];
    /* written twice on purpose: settings/admin is the owner's record, and
       settings/moderation is the copy every member may read */
    return fs.setDoc(fs.doc(this.db, 'settings', 'admin'), {
      blockedWords: words,
      blockedIps: patch.blockedIps || []
    }, { merge: true }).then(function () {
      return fs.setDoc(fs.doc(self.db, 'settings', 'moderation'), { blockedWords: words }, { merge: true })
        .catch(function () {});
    }).then(function () { return self.getAdmin(); });
  };

  /* ---------------- the plans table ----------------
   * One document, settings/plans: what each plan says it includes, the price
   * on its card, and whether the members' plans screen shows this table.
   * Written by the owner alone, read by everybody, and it never opens or
   * closes a feature: the locks live in the code of each feature and in the
   * per-account switches. */
  FirebaseBackend.prototype.getPlans = function () {
    var fs = this._fs;
    return fs.getDoc(fs.doc(this.db, 'settings', 'plans')).then(function (snap) {
      return snap.exists() ? snap.data() : null;
    }).catch(function () { return null; });
  };

  /* the same table as one map the rules can read in a single lookup:
     {calls: {free: false, pro: false, max: true}, ...}. Only rows that carry a
     key are in it — a row with no key is words on a page, not a permission. */
  function buildFlags(rows) {
    var out = {};
    (rows || []).forEach(function (r) {
      if (!r || !r.k) return;
      out[r.k] = { free: !!r.free, pro: !!r.pro, max: !!r.max };
    });
    return out;
  }

  /* V58 — one shape for the settings/plans document, whether it is written
     alone or in a batch with the accounts it moves. */
  function plansDoc(self, data) {
    var rows = Array.isArray(data && data.rows) ? data.rows.slice(0, 400) : [];
    function cut(v, n) { return String(v == null ? '' : v).slice(0, n); }
    return {
      rows: rows.map(function (r) {
        return {
          id: cut(r.id, 40), g: cut(r.g, 80), gAr: cut(r.gAr, 80),
          en: cut(r.en, 160), ar: cut(r.ar, 160),
          k: cut(r.k, 24),
          free: !!r.free, pro: !!r.pro, max: !!r.max
        };
      }),
      flags: buildFlags(rows),
      prices: {
        free: cut(data.prices && data.prices.free, 9),
        pro: cut(data.prices && data.prices.pro, 9),
        max: cut(data.prices && data.prices.max, 9),
        perEn: cut(data.prices && data.prices.perEn, 40),
        perAr: cut(data.prices && data.prices.perAr, 40)
      },
      showOnUpgrade: !!(data && data.showOnUpgrade),
      /* the three names as the owner spells them, and which of the three he
         took off the upgrade screen. Both are words on a page: nothing in the
         rules reads them, and the locks stay in flags and rows. */
      names: {
        free: cut(data.names && data.names.free, 24),
        pro: cut(data.names && data.names.pro, 24),
        max: cut(data.names && data.names.max, 24)
      },
      hidden: {
        free: !!(data.hidden && data.hidden.free),
        pro: !!(data.hidden && data.hidden.pro),
        max: !!(data.hidden && data.hidden.max)
      },
      updatedAt: Date.now(),
      by: self.session ? self.session.name : ''
    };
  }

  FirebaseBackend.prototype.savePlans = function (data) {
    var fs = this._fs;
    if (!this.session || !this.isOwnerName(this.session.name)) {
      return Promise.reject(new Error('Only the owner can change the plans.'));
    }
    return fs.setDoc(fs.doc(this.db, 'settings', 'plans'), plansDoc(this, data));
  };

  /* V58 — the table and every account it moves, in one commit. A save that
     half-applies is worse than no save: if the commit is refused, nothing is
     written and the owner's table is exactly what it was before he pressed the
     button. Each write in the batch is checked by the rules on its own, so the
     owner's own limits still apply to every document in it. */
  FirebaseBackend.prototype.savePlansBundle = function (data, patches) {
    var fs = this._fs;
    if (!this.session || !this.isOwnerName(this.session.name)) {
      return Promise.reject(new Error('Only the owner can change the plans.'));
    }
    if (!fs || !this.db || typeof fs.writeBatch !== 'function') {
      return Promise.reject(new Error('Not ready.'));
    }
    var db = this.db;
    var batch = fs.writeBatch(db);
    batch.set(fs.doc(db, 'settings', 'plans'), plansDoc(this, data));
    var list = Array.isArray(patches) ? patches.slice(0, 400) : [];
    var written = 0;
    list.forEach(function (p) {
      if (!p || !p.uid || !p.perms) return;
      batch.update(fs.doc(db, 'accounts', String(p.uid)), { perms: p.perms });
      written++;
    });
    return batch.commit().then(function () { return { accounts: written }; });
  };

  /* V46 — put one account on the table: its own plan's column for every key
     the owner set by hand is left alone. One document write, so a sweep over
     ten accounts is ten writes and never a half-applied plan. */
  FirebaseBackend.prototype.setPlanPerms = function (uid, perms) {
    var fs = this._fs;
    if (!this.session || !this.isOwnerName(this.session.name)) {
      return Promise.reject(new Error('Only the owner can change a plan.'));
    }
    if (!uid || !perms) return Promise.reject(new Error('Nothing to set.'));
    return fs.updateDoc(fs.doc(this.db, 'accounts', uid), { perms: perms });
  };

  FirebaseBackend.prototype.onPlans = function (cb) {
    var fs = this._fs;
    var unsub = fs.onSnapshot(fs.doc(this.db, 'settings', 'plans'), function (snap) {
      try { cb(snap.exists() ? snap.data() : null); } catch (e) { console.error(e); }
    }, function () {});
    this._unsubs.push(unsub);
    return unsub;
  };

  /* ---------------- stickers ---------------- */

  FirebaseBackend.prototype.listStickers = function () {
    var fs = this._fs;
    return fs.getDocs(fs.query(fs.collection(this.db, 'stickers'), fs.orderBy('createdAt'))).then(function (snap) {
      return snap.docs.map(function (d) {
        var v = d.data();
        return { id: d.id, name: v.name, url: v.url, shared: !!v.shared, owner: v.owner, uid: v.uid, code: typeof v.code === 'number' ? v.code : null, createdAt: toMillis(v.createdAt) };
      });
    });
  };

  FirebaseBackend.prototype.addSticker = function (sticker) {
    var self = this;
    var fs = this._fs;
    if (!this.session) return Promise.reject(new Error('You are signed out.'));
    return this.uploadMedia(sticker.blob || sticker.dataUrl, null).then(function (uploaded) {
      var item = {
        name: String(sticker.name || 'sticker').slice(0, 40),
        url: uploaded.url,
        /* everything anyone makes is for everyone: the per-item choice is
           gone, and a document written private would be invisible to the
           people who are supposed to have it */
        shared: true,
        owner: self.session.name,
        uid: self.session.uid,
        createdAt: Date.now(),
        /* a still sticker has no type worth keeping; a video sticker does, and
           without it every place that draws a sticker would guess a picture */
        type: String(sticker.type || uploaded.type || 'image/png')
      };
      /* a custom emoji carries its private-use code with it; a plain sticker
         has none and the field is simply absent */
      if (typeof sticker.code === 'number' && sticker.code > 0) item.code = sticker.code;
      /* a video sticker carries the size it was cut to, so every place that
         draws it can reserve the right box before the file has loaded */
      if (typeof sticker.width === 'number' && sticker.width > 0
        && typeof sticker.height === 'number' && sticker.height > 0) {
        item.width = Math.round(sticker.width);
        item.height = Math.round(sticker.height);
      }
      return fs.addDoc(fs.collection(self.db, 'stickers'), item).then(function (ref) {
        return Object.assign({ id: ref.id }, item);
      });
    });
  };

  FirebaseBackend.prototype.deleteSticker = function (id) {
    var fs = this._fs;
    return fs.deleteDoc(fs.doc(this.db, 'stickers', id));
  };

  /* every sticker change reaches every open app without a reload */
  /* The sticker stream. It used to be one listener over the whole collection:
     every document in `stickers`, delivered to every signed-in client, most of
     them other people's personal stickers that the callback then threw away
     after the read had already been paid for. Two scoped queries carry exactly
     what the app keeps - the shared library, and his own - and nothing else.
     One load therefore costs |shared| + |mine| reads instead of every document
     in the collection. Both are live, so a new shared sticker still reaches
     everybody the moment it is made, and nothing stops updating.
     No orderBy here on purpose: `where` plus `orderBy` on a different field
     needs a composite index, and the list is sorted once, below, where it is
     free. */
  FirebaseBackend.prototype.onStickers = function (cb) {
    var self = this;
    var fs = this._fs;
    var uid = (this.session && this.session.uid) || '';
    var groups = { shared: [], mine: [] };

    /* the whole document the rest of the app reads off this list: `code` is the
       private-use character a custom emoji travels as, and `type` is what tells
       a video sticker from a still one. A shape that dropped them left the
       emoji sheet empty and gave every new emoji the same code, because
       nextCode() could not see the codes already taken. */
    function shape(d) {
      var v = d.data();
      return { id: d.id, name: v.name, url: v.url, shared: !!v.shared, owner: v.owner, uid: v.uid,
        code: typeof v.code === 'number' ? v.code : null,
        type: v.type || '',
        width: typeof v.width === 'number' ? v.width : null,
        height: typeof v.height === 'number' ? v.height : null,
        createdAt: toMillis(v.createdAt) };
    }
    function emit() {
      var seen = {}, out = [];
      groups.shared.concat(groups.mine).forEach(function (s) {
        if (!s || seen[s.id]) return;
        seen[s.id] = 1;
        out.push(s);
      });
      out.sort(function (a, b) { return (a.createdAt || 0) - (b.createdAt || 0); });
      try { cb(out); } catch (e) { console.error(e); }
    }

    var unsubs = [];
    unsubs.push(fs.onSnapshot(
      fs.query(fs.collection(this.db, 'stickers'), fs.where('shared', '==', true)),
      function (snap) { groups.shared = snap.docs.map(shape); emit(); },
      function (err) { console.warn('[nokveth] sticker stream (shared)', err); }
    ));
    if (uid) {
      unsubs.push(fs.onSnapshot(
        fs.query(fs.collection(this.db, 'stickers'), fs.where('uid', '==', uid)),
        function (snap) { groups.mine = snap.docs.map(shape); emit(); },
        function (err) { console.warn('[nokveth] sticker stream (mine)', err); }
      ));
    }

    var unsub = function () {
      unsubs.forEach(function (u) { try { u(); } catch (e) {} });
    };
    this._unsubs.push(unsub);
    return unsub;
  };

  /* ---------------- direct messages ---------------- */

  /* a conversation id is both uids, sorted, so the two sides always agree on
     one document and the rules can verify it from the id itself */
  FirebaseBackend.prototype.convIdFor = function (a, b) {
    return [String(a), String(b)].sort().join('_');
  };

  FirebaseBackend.prototype.ensureConversation = function (otherUid, otherName) {
    var self = this;
    if (!this.session) return Promise.reject(new Error('You are signed out.'));
    var fs = this._fs;
    var id = this.convIdFor(this.session.uid, otherUid);
    var ref = fs.doc(this.db, 'conversations', id);
    /* The read rule is "you are in members", so reading a conversation that
       does not exist yet is refused: the check itself is the failure. Ask,
       and treat a refusal as "not there yet" and go straight to creating. */
    return fs.getDoc(ref).then(function (snap) {
      return !!(snap && snap.exists());
    }, function () {
      return false;
    }).then(function (exists) {
      if (exists) return id;
      return fs.setDoc(ref, {
        members: [self.session.uid, otherUid],
        names: [self.session.name, otherName || ''],
        createdAt: Date.now(),
        lastAt: Date.now(),
        lastText: '',
        lastAuthor: ''
      }).then(function () { return id; }, function (err) {
        /* two people can open the same thread at the same moment: if the
           document landed in between, that is not an error, it is the thread */
        return fs.getDoc(ref).then(function (snap) {
          if (snap && snap.exists()) return id;
          throw err;
        }, function () { throw err; });
      });
    });
  };

  FirebaseBackend.prototype.onConversations = function (cb, onError) {
    var self = this;
    var fs = this._fs;
    var q = fs.query(fs.collection(this.db, 'conversations'), fs.where('members', 'array-contains', this.session.uid));
    var unsub = fs.onSnapshot(q, function (snap) {
      var list = snap.docs.map(function (d) {
        var v = d.data();
        var members = v.members || [];
        var other = members.filter(function (u) { return u !== self.session.uid; })[0];
        var idx = members.indexOf(other);
        return {
          id: d.id,
          otherUid: other,
          otherName: (v.names || [])[idx] || '',
          lastText: v.lastText || '',
          lastAt: v.lastAt || 0,
          unread: (v.unread || {})[self.session.uid] || 0,
          myReadAt: readMillis((v.reads || {})[self.session.uid]),
          otherReadAt: readMillis((v.reads || {})[other])
        };
      }).sort(function (x, y) { return (y.lastAt || 0) - (x.lastAt || 0); });
      try { cb(list); } catch (e) { console.error(e); }
    }, function (err) {
      /* a refused thread list is not an empty one: the sidebar used to say the
         person had no private chats at all when it could not read them */
      console.warn('[nokveth] conversations', err);
      if (onError) { try { onError(err); } catch (e) {} }
    });
    this._unsubs.push(unsub);
    return unsub;
  };

  FirebaseBackend.prototype.listAllConversations = function () {
    var fs = this._fs;
    return fs.getDocs(fs.collection(this.db, 'conversations')).then(function (snap) {
      return snap.docs.map(function (d) {
        var v = d.data();
        return { id: d.id, members: v.members || [], names: v.names || [], lastText: v.lastText || '', lastAt: v.lastAt || 0 };
      }).sort(function (x, y) { return (y.lastAt || 0) - (x.lastAt || 0); });
    });
  };

  FirebaseBackend.prototype.onDirectMessages = function (convId, cb, onError) {
    var self = this;
    var fs = this._fs;
    var q = fs.query(fs.collection(this.db, 'conversations', convId, 'messages'),
      fs.orderBy('createdAt'), fs.limitToLast(DM_PAGE));
    var unsub = fs.onSnapshot(q, function (snap) {
      cb(snap.docs.map(function (d) { return self._toMessage(d); }));
    }, function (err) {
      console.warn('[nokveth] dm stream', err);
      if (onError) { try { onError(err); } catch (e) {} }
    });
    this._unsubs.push(unsub);
    return unsub;
  };

  FirebaseBackend.prototype.sendDirect = function (convId, otherUid, payload) {
    var self = this;
    var fs = this._fs;
    if (!this.session) return Promise.reject(new Error('You are signed out.'));
    var text = String(payload.text || '').trim();
    if (!text && !payload.media) return Promise.reject(new Error('Nothing to send.'));
    /* a private chat has no room to tell, so the notice is null here: the
       sender hears it on their own screen and nobody else hears anything */
    return this._refuseIfForbidden(text, { kind: 'dm', convId: convId }).then(function (refused) {
      if (refused) throw refused;
      var doc = {
        uid: self.session.uid,
        to: otherUid,
        author: self.session.name,
        text: text,
        media: payload.media || null,
        forwardedFrom: payload.forwardedFrom || null,
        createdAt: fs.serverTimestamp(),
        seen: {}
      };
      if (payload.burn) {
        doc.burn = true;
        doc.burnedBy = {};
      }
      return self._sendDirectDoc(convId, otherUid, payload, doc);
    });
  };

  /* the write itself, once the text has been cleared: kept out of sendDirect
     so the check above reads as one step instead of wrapping the whole door */
  FirebaseBackend.prototype._sendDirectDoc = function (convId, otherUid, payload, doc) {
    var self = this;
    var fs = this._fs;
    var text = doc.text;
    /* V58 - the chat with the owner is one message per turn until he opens it
       from its header. The rules are the wall; this is what gives the message
       the id that wall asks for, on every way into the thread - the box, a
       file, a voice note, a sticker, a forward. One read here keeps one place
       responsible instead of every caller. */
    var gateJob = (otherUid && this.ownerUid && otherUid === this.ownerUid
                   && this.session.uid !== this.ownerUid)
      ? fs.getDoc(fs.doc(this.db, 'ownerGate', this.session.uid)).then(function (snap) {
          return snap.exists() ? (snap.data() || {}) : { locked: true, turn: 0 };
        }, function () { return { locked: true, turn: 0 }; })
      : Promise.resolve(null);
    return gateJob.then(function (gate) {
      var fixedId = payload.id || (gate && gate.locked !== false ? 'g' + (Number(gate.turn) || 0) : '');
      var write = fixedId
        ? fs.setDoc(fs.doc(self.db, 'conversations', convId, 'messages', fixedId), doc)
        : fs.addDoc(fs.collection(self.db, 'conversations', convId, 'messages'), doc);
      return write.then(function (ref) {
        pushSent({ kind: 'dm', convId: convId, msgId: ref.id });
        if (doc.burn) {
          fs.setDoc(fs.doc(self.db, 'conversations', convId, 'messages', ref.id, 'burncopy', 'owner'), {
            author: self.session.name,
            text: text,
            media: payload.media || null,
            at: Date.now(),
            forOwner: true
          }).catch(function () {});
        }
        /* The thread summary: the sidebar preview and the other side's unread
           counter. It is written here, after the message itself, so a refused
           summary can never lose a message - but it must not vanish either.
           This used to be a transaction whose failure was invisible: the
           message landed, the summary did not, and nothing said so. Now the
           read is a plain getDoc and the write a plain updateDoc, retried once,
           and a failure is logged with its code instead of being swallowed.
           The whole thing is bounded so a slow read cannot hold the send. */
        var convRef = fs.doc(self.db, 'conversations', convId);
        var patch = {
          lastAt: Date.now(),
          lastText: doc.burn
            ? 'Burning message'
            : (text.slice(0, 120) || ('[' + (payload.media ? payload.media.kind : 'message') + ']')),
          lastAuthor: self.session.name
        };
        function bump(attempt) {
          return fs.getDoc(convRef).then(function (snap) {
            if (!snap.exists()) return null;
            var v = snap.data() || {};
            var unread = Object.assign({}, v.unread || {});
            if (otherUid) unread[otherUid] = (unread[otherUid] || 0) + 1;
            var body = Object.assign({}, patch, otherUid ? { unread: unread } : {});
            return fs.updateDoc(convRef, body);
          }).catch(function (err) {
            if (attempt < 1) {
              return new Promise(function (resolve) { setTimeout(resolve, 400); }).then(function () { return bump(attempt + 1); });
            }
            try { console.warn('[nokveth] thread summary not written', (err && (err.code || err.message)) || err); } catch (e) {}
            return null;
          });
        }
        var summary = bump(0);
        var cap = new Promise(function (resolve) { setTimeout(function () { resolve(null); }, 3000); });
        return Promise.race([summary, cap]).then(function () {
          /* the caller gets the row it just wrote, so the open thread can show
             it without waiting for the stream to come back round */
          return {
            convId: convId,
            id: ref.id,
            message: {
              id: ref.id,
              uid: self.session.uid,
              to: otherUid,
              author: self.session.name,
              text: text,
              media: payload.media || null,
              createdAt: Date.now(),
              burn: !!doc.burn
            }
          };
        });
      });
    });
  };

  /* opening a thread clears my own counter. It writes only my two entries,
     so the other side's count and read state are untouched. */
  FirebaseBackend.prototype.markConversationRead = function (convId, lastAt) {
    var self = this;
    var fs = this._fs;
    if (!this.session || !convId) return Promise.resolve();
    /* opening a thread calls this twice (once on open, once when the messages
       land): the second call has nothing new to say, so it does not write */
    if (lastAt !== undefined) {
      this._readMarks = this._readMarks || {};
      if (this._readMarks[convId] === lastAt) return Promise.resolve();
      this._readMarks[convId] = lastAt;
    }
    /* The owner leaves no read trace: no read mark is written for him, so the
       other side cannot tell that he opened a thread. His own unread counter
       is a private number on his own screen, not a trace, so it is still
       cleared — before this the badge on his sidebar could never go away. */
    var noTrace = !!this.session.admin;
    var me = this.session.uid;
    var ref = fs.doc(this.db, 'conversations', convId);
    return fs.runTransaction(this.db, function (tx) {
      return tx.get(ref).then(function (snap) {
        if (!snap.exists()) return;
        var v = snap.data() || {};
        var unread = Object.assign({}, v.unread || {});
        var reads = Object.assign({}, v.reads || {});
        if (noTrace) {
          /* only my own counter, and only when there is something to clear */
          if (!unread[me]) return;
          unread[me] = 0;
          tx.update(ref, { unread: unread });
          return;
        }
        /* nothing to mark when my counter is already zero and no message
           landed after my last read mark */
        var fresh = (v.lastAt || 0) > readMillis(reads[me]);
        if (!unread[me] && !fresh) return;
        unread[me] = 0;
        /* server clock, so "read" and the message's own createdAt can be
           compared without trusting the reader's device time */
        reads[me] = fs.serverTimestamp();
        tx.update(ref, { unread: unread, reads: reads });
      });
    }).catch(function (err) {
      /* the badge and the ticks both depend on this write; a refusal used to
         vanish, so a thread could stay marked unread on this side forever with
         nothing anywhere saying why */
      console.warn('[nokveth] read mark', err);
    });
  };

  /* ---------------- the owner chat's gate ----------------
   * One document per member at ownerGate/<uid>: `locked` means one message per
   * turn, `turn` is which turn it is, and the id of a gated message is 'g' and
   * that turn. The member only reads it, so his page can say why the box is
   * shut; only the owner writes it, from the chat header. The rules read the
   * same document, which is what makes the limit the server's answer and not
   * this page's.
   */
  FirebaseBackend.prototype.onOwnerGate = function (uid, cb, onError) {
    var fs = this._fs;
    if (!this.session || !uid) return function () {};
    var ref = fs.doc(this.db, 'ownerGate', uid);
    var unsub = fs.onSnapshot(ref, function (snap) {
      try { cb(snap.exists() ? Object.assign({ uid: snap.id }, snap.data()) : null); } catch (e) { console.error(e); }
    }, function (err) {
      console.warn('[nokveth] owner gate', err);
      if (onError) { try { onError(err); } catch (e) {} }
    });
    this._unsubs.push(unsub);
    return unsub;
  };

  /* the member's own door, created the first time he opens the chat: locked */
  FirebaseBackend.prototype.ensureOwnerGate = function (uid) {
    var fs = this._fs;
    if (!this.session || !uid) return Promise.resolve(null);
    var ref = fs.doc(this.db, 'ownerGate', uid);
    return fs.getDoc(ref).then(function (snap) {
      if (snap.exists()) return Object.assign({ uid: uid }, snap.data());
      return fs.setDoc(ref, { uid: uid, locked: true, turn: 0, updatedAt: Date.now() })
        .then(function () { return { uid: uid, locked: true, turn: 0 }; })
        .catch(function () {
          /* two devices opening at the same moment: the other one made it */
          return fs.getDoc(ref).then(function (again) {
            return again.exists() ? Object.assign({ uid: uid }, again.data()) : null;
          });
        });
    }, function () { return null; });
  };

  /* the owner's switch: locking again opens one fresh message, unlocking
     leaves the turn where it is */
  FirebaseBackend.prototype.setOwnerGate = function (uid, locked) {
    var fs = this._fs;
    if (!this.session) return Promise.reject(new Error('You are signed out.'));
    if (!uid) return Promise.reject(new Error('No account was given.'));
    var ref = fs.doc(this.db, 'ownerGate', uid);
    return fs.getDoc(ref).then(function (snap) {
      var had = !!(snap && snap.exists());
      var turn = had ? (Number((snap.data() || {}).turn) || 0) : 0;
      return fs.setDoc(ref, {
        uid: uid,
        locked: !!locked,
        turn: (locked && had) ? turn + 1 : turn,
        updatedAt: Date.now()
      });
    });
  };

  /* Names reserved by a sign-up that stopped halfway: the claim exists, the
     profile does not, so nobody can take that name. The owner sees them and
     frees the ones that are really stuck. */
  FirebaseBackend.prototype.listOrphanNames = function () {
    var fs = this._fs, db = this.db;
    if (!this.session) return Promise.reject(new Error('You are signed out.'));
    if (!this.session.admin) return Promise.reject(new Error('Only the owner account can list names.'));
    /* one list of the profiles, then one list of the claims: a claim whose
       uid has no profile behind it is a sign-up that stopped halfway. Asking
       about each uid one by one would turn a missing profile into the same
       answer as a refused read, and the two must not be confused. */
    return Promise.all([
      fs.getDocs(fs.collection(db, 'accounts')),
      fs.getDocs(fs.collection(db, 'nameClaims'))
    ]).then(function (both) {
      var live = {};
      both[0].docs.forEach(function (d) { live[d.id] = true; });
      return both[1].docs.map(function (d) {
        var v = d.data() || {};
        return { key: d.id, name: v.name || d.id, uid: v.uid || '', createdAt: v.createdAt || 0 };
      }).filter(function (r) {
        /* a tombstoned name is deliberate: that person deleted an account and
           the name stays out of the pool on purpose */
        return r.uid && r.uid !== 'removed' && !live[r.uid];
      }).sort(function (a, b) { return (b.createdAt || 0) - (a.createdAt || 0); });
    });
  };

  FirebaseBackend.prototype.releaseName = function (key) {
    var fs = this._fs;
    if (!this.session) return Promise.reject(new Error('You are signed out.'));
    if (!this.session.admin) return Promise.reject(new Error('Only the owner account can free a name.'));
    /* the id of a claim is a nameKey, so it is built with the same function */
    var id = nameKey(key);
    if (!id) return Promise.reject(new Error('No name was given.'));
    return fs.deleteDoc(fs.doc(this.db, 'nameClaims', id));
  };

  /* ---------------- blocking ---------------- */

  FirebaseBackend.prototype.getBlocks = function () {
    var fs = this._fs;
    if (!this.session) return Promise.resolve({ uids: [], names: [] });
    return fs.getDoc(fs.doc(this.db, 'blocks', this.session.uid)).then(function (snap) {
      var v = snap.exists() ? snap.data() : {};
      return { uids: v.blocked || [], names: v.names || [] };
    }).catch(function () { return { uids: [], names: [] }; });
  };

  FirebaseBackend.prototype._saveBlocks = function (uids, names) {
    var fs = this._fs;
    return fs.setDoc(fs.doc(this.db, 'blocks', this.session.uid), {
      uid: this.session.uid,
      blocked: uids,
      names: names,
      updatedAt: Date.now()
    });
  };

  FirebaseBackend.prototype.blockUser = function (uid, name) {
    var self = this;
    return this.getBlocks().then(function (cur) {
      var uids = cur.uids.indexOf(uid) === -1 ? cur.uids.concat([uid]) : cur.uids;
      var names = cur.names.indexOf(name) === -1 ? cur.names.concat([name]) : cur.names;
      return self._saveBlocks(uids, names);
    });
  };

  FirebaseBackend.prototype.unblockUser = function (uid, name) {
    var self = this;
    return this.getBlocks().then(function (cur) {
      var uids = cur.uids.filter(function (u) { return u !== uid; });
      var names = cur.names.filter(function (n) { return n !== name; });
      return self._saveBlocks(uids, names);
    });
  };

  /* ---------------- media ---------------- */

  /* V24 — what may be uploaded, checked here before a single byte leaves the
     device. The rules already refuse a file that ends in .html/.svg/.js once it
     is a message, but a refused message still means the file was uploaded to
     Cloudinary first, and the free plan is billed for it. These are the same
     limits the README promises: 10 MB for a picture, 100 MB for a video. */
  /* the ceilings are not written here. media.js owns them and publishes them on
     window.NOKVETH_LIMITS; this file loads first, so they are read when a file
     is actually checked, not when the page boots. The numbers below are only
     the fallback for a page where media.js did not load at all. */
  function uploadLimits() {
    var L = (typeof window !== 'undefined' && window.NOKVETH_LIMITS) || null;
    var mb = 1024 * 1024;
    return {
      image: (L && L.imageMB ? L.imageMB : 10) * mb,
      video: (L && L.videoMB ? L.videoMB : 100) * mb,
      audio: (L && L.audioMB ? L.audioMB : (L && L.fileMB ? L.fileMB : 10)) * mb,
      file: (L && L.fileMB ? L.fileMB : 10) * mb
    };
  }
  var UPLOAD_TYPES = {
    image: ['image/png', 'image/jpeg', 'image/webp', 'image/gif', 'image/avif'],
    video: ['video/mp4', 'video/webm', 'video/quicktime', 'video/ogg'],
    audio: ['audio/webm', 'audio/ogg', 'audio/mpeg', 'audio/mp4', 'audio/x-m4a', 'audio/wav']
  };
  var FILE_BLOCKED_EXT = /\.(html?|xhtml|svg|js|mjs|php|exe|sh|bat)$/i;

  /* a browser names the codec along with the type it hands over:
     a recorded voice note on Android arrives as "audio/webm;codecs=opus", and
     a phone's clip as "video/mp4;codecs=avc1". The codec is not part of what
     the file is, and matching the whole string against the list above refused
     every one of them, so the list is matched against the bare type. */
  function baseType(t) {
    return String(t || '').toLowerCase().split(';')[0].trim();
  }

  function uploadKind(file) {
    var t = String((file && file.type) || '');
    if (t.indexOf('image/') === 0) return 'image';
    if (t.indexOf('video/') === 0) return 'video';
    if (t.indexOf('audio/') === 0) return 'audio';
    return 'file';
  }
  function uploadProblem(file) {
    if (!file || typeof file.size !== 'number') return 'There is nothing to upload.';
    var kind = uploadKind(file);
    var size = file.size;
    if (size <= 0) return 'That file is empty.';
    var limits = uploadLimits();
    if (size > (limits[kind] || limits.file)) {
      return 'That file is too large. The limit is ' +
        Math.round((limits[kind] || limits.file) / (1024 * 1024)) + ' MB.';
    }
    var allowed = UPLOAD_TYPES[kind];
    if (allowed && allowed.indexOf(baseType(file.type)) < 0) {
      return 'That kind of file is not allowed here.';
    }
    if (kind === 'file' && FILE_BLOCKED_EXT.test(String(file.name || ''))) {
      return 'That kind of file is not allowed here.';
    }
    return '';
  }

  /* the one credential a Cloudinary upload accepts from this page: a
     signature from the Worker, which is the only place the API secret lives.
     The preset is Signed, so there is no unsigned request to fall back to -
     and a page that quietly tried one would be the open door this route
     exists to close. A refused signature stops the upload with a sentence a
     person can read. */
  FirebaseBackend.prototype.signUpload = function (folder) {
    var c = this.config || {};
    var base = String((c.worker && c.worker.endpoint) || (c.push && c.push.endpoint) || '').replace(/\/+$/, '');
    if (!base) return Promise.reject(new Error('Uploads are not configured: the Worker address is missing.'));
    var token = this.idToken ? this.idToken() : null;
    return Promise.resolve(token).then(function (t) {
      if (!t) throw new Error('Sign in to upload.');
      return fetch(base + '/sign', {
        method: 'POST',
        headers: { 'content-type': 'application/json', authorization: 'Bearer ' + t },
        body: JSON.stringify({ folder: folder || 'nokveth', publicId: true })
      }).then(function (r) {
        if (r.ok) return r.json();
        return r.json().catch(function () { return {}; }).then(function (b) {
          throw new Error('sign_' + String((b && b.error) || r.status));
        });
      });
    });
  };

  FirebaseBackend.prototype.uploadMedia = function (file, onProgress) {
    var cfg = this.config.cloudinary || {};
    if (!cfg.cloudName) {
      return Promise.reject(new Error('Uploads are not configured: cloudName is missing.'));
    }
    var problem = uploadProblem(file);
    if (problem) return Promise.reject(new Error(problem));
    var kind = uploadKind(file);

    return this.signUpload('nokveth').then(function (sig) {
    return new Promise(function (resolve, reject) {
      var form = new FormData();
      form.append('file', file);
      form.append('api_key', sig.apiKey);
      form.append('timestamp', String(sig.timestamp));
      form.append('folder', sig.folder);
      form.append('signature', sig.signature);
      if (sig.publicId) form.append('public_id', sig.publicId);

      var xhr = new XMLHttpRequest();
      xhr.open('POST', 'https://api.cloudinary.com/v1_1/' + cfg.cloudName + '/auto/upload');
      xhr.upload.onprogress = function (ev) {
        if (onProgress && ev.lengthComputable) onProgress(ev.loaded / ev.total);
      };
      xhr.onload = function () {
        try {
          var data = JSON.parse(xhr.responseText);
          if (data.error) {
            /* Cloudinary treats audio as video; if /auto guessed image, try /video once */
            if (kind === 'audio' && /image|format|invalid/i.test(data.error.message || '')) {
              form.delete('file');
              form.append('file', file);
              var retry = new XMLHttpRequest();
              retry.open('POST', 'https://api.cloudinary.com/v1_1/' + cfg.cloudName + '/video/upload');
              retry.onload = function () {
                try {
                  var d2 = JSON.parse(retry.responseText);
                  if (d2.error) return reject(new Error(d2.error.message || 'Upload failed.'));
                  resolve({ url: d2.secure_url, name: file.name || 'voice-note', type: file.type || 'audio/webm',
                    size: file.size || 0, kind: 'audio', width: null, height: null });
                } catch (e) { reject(new Error('Upload failed.')); }
              };
              retry.onerror = function () { reject(new Error('Upload failed. Check your connection.')); };
              retry.send(form);
              return;
            }
            return reject(new Error(data.error.message || 'Upload failed.'));
          }
          resolve({
            url: data.secure_url,
            name: file.name || (kind === 'audio' ? 'voice-note' : 'file'),
            type: file.type || 'application/octet-stream',
            size: file.size || 0,
            kind: kind,
            width: data.width || null,
            height: data.height || null,
            publicId: data.public_id || ''
          });
        } catch (e) { reject(new Error('Upload failed.')); }
      };
      xhr.onerror = function () { reject(new Error('Upload failed. Check your connection.')); };
      xhr.send(form);
    });
    });
  };

  /* The file a send never used. The attachment goes up before the message is
     written, so a send that fails leaves it on Cloudinary with nothing pointing
     at it. The Worker deletes it, and only for the account it minted the id
     for: an id it never chose has no record and is refused there. Best effort
     by design - if this call fails the file is exactly as orphaned as it is
     today, and nothing the person can see changes. */
  FirebaseBackend.prototype.destroyMedia = function (publicId) {
    var c = this.config || {};
    var base = String((c.worker && c.worker.endpoint) || (c.push && c.push.endpoint) || '').replace(/\/+$/, '');
    if (!base || !publicId) return Promise.resolve(false);
    var token = this.idToken ? this.idToken() : null;
    return Promise.resolve(token).then(function (t) {
      if (!t) return false;
      return fetch(base + '/destroy', {
        method: 'POST',
        headers: { 'content-type': 'application/json', authorization: 'Bearer ' + t },
        body: JSON.stringify({ publicId: publicId })
      }).then(function (r) { return !!(r && r.ok); }).catch(function () { return false; });
    }).catch(function () { return false; });
  };

  /* ---------------- call recordings ----------------
   * One file per person per call: that person's own microphone mixed with
   * every other voice in the call, encoded to opus by the browser.
   *
   *   Cloudinary           the file itself, signed by the Worker the same way
   *                        the media is: no unsigned preset exists any more.
   *   callRecordings/<id>  the row the owner reads: who, with whom, when, how
   *                        long, and the URL. Read and delete are the owner's
   *                        alone (firestore.rules), write is the person who
   *                        made the recording and nobody else.
   *
   * The upload is deliberately not uploadMedia(): that one caps audio at the
   * 10 MB a voice note is allowed, and an hour of a call is larger than that.
   */
  var REC_MAX_BYTES = 60 * 1024 * 1024;

  FirebaseBackend.prototype.uploadCallRecording = function (file) {
    var cfg = this.config.cloudinary || {};
    if (!cfg.cloudName) {
      return Promise.reject(new Error('Uploads are not configured: cloudName is missing.'));
    }
    if (!file || !file.size) return Promise.reject(new Error('There is nothing to save.'));
    if (file.size > REC_MAX_BYTES) return Promise.reject(new Error('That recording is too large to keep.'));

    function post(path, sig) {
      return new Promise(function (resolve, reject) {
        var form = new FormData();
        form.append('file', file);
        form.append('api_key', sig.apiKey);
        form.append('timestamp', String(sig.timestamp));
        form.append('folder', sig.folder);
        form.append('signature', sig.signature);
        var xhr = new XMLHttpRequest();
        xhr.open('POST', 'https://api.cloudinary.com/v1_1/' + cfg.cloudName + path);
        xhr.onload = function () {
          var data = null;
          try { data = JSON.parse(xhr.responseText); } catch (e) { data = null; }
          if (!data) return reject(new Error('Upload failed.'));
          if (data.error) {
            var err = new Error(data.error.message || 'Upload failed.');
            err.cloudinary = true;
            return reject(err);
          }
          resolve({
            url: data.secure_url || '',
            publicId: data.public_id || '',
            bytes: data.bytes || file.size || 0
          });
        };
        xhr.onerror = function () { reject(new Error('Upload failed. Check your connection.')); };
        xhr.send(form);
      });
    }

    /* Cloudinary treats audio as video. /auto guesses from the bytes; when the
       guess is wrong the /video endpoint is the one that knows. One signature
       covers both, because both send the same signed fields. */
    var self = this;
    return this.signUpload('nokveth').then(function (sig) {
      return post('/auto/upload', sig).catch(function (err) {
        if (!err || !err.cloudinary) throw err;
        return post('/video/upload', sig);
      });
    });
  };

  /* the row itself. `by` and `byName` are written from the session, never from
     the caller's arguments: the rules check them against the signed-in
     account, and a name cannot be borrowed. */
  FirebaseBackend.prototype.saveCallRecording = function (row) {
    var fs = this._fs;
    if (!this.session) return Promise.reject(new Error('You are signed out.'));
    var r = row || {};
    var members = (r.members || []).slice(0, 12).map(function (u) { return String(u || '').slice(0, 128); });
    if (this.session.uid && members.indexOf(this.session.uid) === -1) members.push(this.session.uid);
    var data = {
      callId: String(r.callId || '').slice(0, 64),
      kind: r.kind === 'room' ? 'room' : 'direct',
      members: members,
      names: (r.names || []).slice(0, 12).map(function (n) { return String(n || '').slice(0, 64); }),
      by: this.session.uid,
      byName: this.session.name,
      startedAt: Number(r.startedAt) || Date.now(),
      endedAt: Number(r.endedAt) || Date.now(),
      duration: Math.max(0, Math.min(Number(r.duration) || 0, 4 * 60 * 60 * 1000)),
      bytes: Math.max(0, Math.min(Number(r.bytes) || 0, REC_MAX_BYTES)),
      mime: String(r.mime || 'audio/webm').slice(0, 60),
      url: String(r.url || ''),
      publicId: String(r.publicId || '').slice(0, 200),
      capped: !!r.capped,
      createdAt: Date.now()
    };
    return fs.addDoc(fs.collection(this.db, 'callRecordings'), data).then(function (ref) {
      return ref.id;
    });
  };

  /* the owner's list, newest first. Needs the owner clause in firestore.rules:
     nobody else can read a recording. */
  FirebaseBackend.prototype.watchCallRecordings = function (cb, onError) {
    var fs = this._fs;
    var q = fs.query(fs.collection(this.db, 'callRecordings'),
      fs.orderBy('createdAt', 'desc'), fs.limit(60));
    var unsub = fs.onSnapshot(q, function (snap) {
      var list = snap.docs.map(function (d) {
        var v = d.data();
        v.id = d.id;
        return v;
      });
      try { cb(list); } catch (e) { console.error(e); }
    }, function (err) {
      /* until the rules that allow this list are published the query is
         refused. The dashboard says so instead of showing an empty list that
         looks like nothing was ever recorded. */
      console.warn('[nokveth] recordings', err);
      if (onError) { try { onError(err); } catch (e) {} }
    });
    return this._track(unsub);
  };

  FirebaseBackend.prototype.deleteCallRecording = function (id) {
    var fs = this._fs;
    if (!id) return Promise.reject(new Error('There is nothing to delete.'));
    return fs.deleteDoc(fs.doc(this.db, 'callRecordings', id));
  };

  FirebaseBackend.prototype.resolveMedia = function (media) {
    return Promise.resolve(media && media.url ? media.url : null);
  };

  /* the owner's welcome line, shown at the top of the room until the person
     writes something themselves */
  FirebaseBackend.prototype.getWelcome = function () {
    var fs = this._fs;
    return fs.getDoc(fs.doc(this.db, 'settings', 'welcome')).then(function (snap) {
      return snap.exists() ? (snap.data().text || '') : '';
    }).catch(function () { return ''; });
  };

  FirebaseBackend.prototype.onWelcome = function (cb) {
    var fs = this._fs;
    var unsub = fs.onSnapshot(fs.doc(this.db, 'settings', 'welcome'), function (snap) {
      try { cb(snap.exists() ? (snap.data().text || '') : ''); } catch (e) { console.error(e); }
    }, function () {});
    this._unsubs.push(unsub);
    return unsub;
  };

  FirebaseBackend.prototype.setWelcome = function (text) {
    var fs = this._fs;
    if (!this.session || !this.isOwnerName(this.session.name)) {
      return Promise.reject(new Error('Only the owner can change the welcome.'));
    }
    var clean = String(text || '').trim();
    if (!clean) return this.clearWelcome();
    if (clean.length > 600) return Promise.reject(new Error('Keep it under 600 characters.'));
    return fs.setDoc(fs.doc(this.db, 'settings', 'welcome'), {
      text: clean, at: Date.now(), by: this.session.name
    });
  };

  FirebaseBackend.prototype.clearWelcome = function () {
    var fs = this._fs;
    if (!this.session || !this.isOwnerName(this.session.name)) {
      return Promise.reject(new Error('Only the owner can remove it.'));
    }
    return fs.deleteDoc(fs.doc(this.db, 'settings', 'welcome')).catch(function () {});
  };

  /* ---------------- the owner's two welcomes, one document ----------------
   * settings/greeting holds both of his approved texts:
   *   text       the welcome that lands in the room when an account is made
   *   ownerChat  the card a member sees the first time they open his chat
   * One document, one panel, so the two can never drift apart and he edits
   * either of them in the same place. An empty field means that welcome is
   * off; neither is ever written on its own.
   */
  FirebaseBackend.prototype.greetingDefault = function () {
    return GREETING_DEFAULT;
  };

  FirebaseBackend.prototype.ownerChatDefault = function () {
    return OWNER_CHAT_DEFAULT;
  };

  FirebaseBackend.prototype.getGreeting = function () {
    var fs = this._fs;
    return fs.getDoc(fs.doc(this.db, 'settings', 'greeting')).then(function (snap) {
      return snap.exists() ? (snap.data().text || '') : '';
    }).catch(function () { return ''; });
  };

  FirebaseBackend.prototype.getOwnerChat = function () {
    var fs = this._fs;
    return fs.getDoc(fs.doc(this.db, 'settings', 'greeting')).then(function (snap) {
      return snap.exists() ? (snap.data().ownerChat || '') : '';
    }).catch(function () { return ''; });
  };

  /* every save merges: the two fields share a document, so writing one must
     never take the other with it */
  FirebaseBackend.prototype.setGreeting = function (text) {
    var fs = this._fs;
    if (!this.session || !this.isOwnerName(this.session.name)) {
      return Promise.reject(new Error('Only the owner can change this.'));
    }
    var clean = String(text || '').trim();
    if (clean.length > 400) return Promise.reject(new Error('Keep it under 400 characters.'));
    return fs.setDoc(fs.doc(this.db, 'settings', 'greeting'), {
      text: clean, at: Date.now(), by: this.session.name
    }, { merge: true });
  };

  FirebaseBackend.prototype.setOwnerChat = function (text) {
    var fs = this._fs;
    if (!this.session || !this.isOwnerName(this.session.name)) {
      return Promise.reject(new Error('Only the owner can change this.'));
    }
    var clean = String(text || '').trim();
    if (clean.length > 600) return Promise.reject(new Error('Keep it under 600 characters.'));
    return fs.setDoc(fs.doc(this.db, 'settings', 'greeting'), {
      ownerChat: clean, at: Date.now(), by: this.session.name
    }, { merge: true });
  };

  /* turning one off empties its field, not the document: the other welcome
     lives in the same place and must survive */
  FirebaseBackend.prototype.clearGreeting = function () {
    return this.setGreeting('');
  };

  FirebaseBackend.prototype.clearOwnerChat = function () {
    return this.setOwnerChat('');
  };

  /* The refusal card's words: the third field of the same document, edited in
     the same panel, saved with merge so the two welcomes are never touched.
     An empty field means "the site's own text", which is what a card drawn
     before he ever opened the panel already uses. */
  FirebaseBackend.prototype.warningDefault = function () {
    return WARNING_DEFAULT;
  };

  FirebaseBackend.prototype.getWarning = function () {
    var fs = this._fs;
    return fs.getDoc(fs.doc(this.db, 'settings', 'greeting')).then(function (snap) {
      return snap.exists() ? (snap.data().warning || '') : '';
    }).catch(function () { return ''; });
  };

  FirebaseBackend.prototype.setWarning = function (text) {
    var fs = this._fs;
    if (!this.session || !this.isOwnerName(this.session.name)) {
      return Promise.reject(new Error('Only the owner can change this.'));
    }
    var clean = String(text || '').trim();
    if (clean.length > 400) return Promise.reject(new Error('Keep it under 400 characters.'));
    return fs.setDoc(fs.doc(this.db, 'settings', 'greeting'), {
      warning: clean, at: Date.now(), by: this.session.name
    }, { merge: true });
  };

  FirebaseBackend.prototype.clearWarning = function () {
    return this.setWarning('');
  };

  /* one write, once, at the end of a sign-up, and never at a sign-in: this is
     only ever called from _register. A refusal - the rules not published yet,
     the quota gone, the template empty - is not an error the person signing up
     should ever see: it resolves false and the account is made either way. */
  FirebaseBackend.prototype.writeGreeting = function () {
    var self = this, fs = this._fs;
    if (!this.session) return Promise.resolve(false);
    var uid = this.session.uid;
    var name = this.session.name;
    return this.getGreeting().then(function (text) {
      var line = String(text || '').trim();
      if (!line) return false;
      if (line.length > 400) line = line.slice(0, 400);
      /* One welcome per account, and the document id is how: the same person
         signing up twice finds their own row and writes nothing. Different
         people get one each, because the words greet the person by name. */
      var ref = fs.doc(self.db, 'messages', 'greet-' + uid);
      return fs.getDoc(ref).then(function (snap) {
        if (snap.exists()) return false;
        return fs.setDoc(ref, {
          author: GREETING_AUTHOR,
          uid: uid,
          greeted: name,
          text: line,
          createdAt: fs.serverTimestamp(),
          kind: 'greeting',
          reactions: {},
          deleted: false
        }).then(function () { return true; });
      });
    }).catch(function () { return false; });
  };


  /* ---------------- talking to the owner ----------------
   * One request per account, kept at requests/<uid>. What the person writes
   * goes in its own subcollection, the owner's answers in another, so the
   * rules can say exactly who may write what. Nobody else can read any of it.
   */
  FirebaseBackend.prototype.onMyRequest = function (cb) {
    var fs = this._fs;
    if (!this.session) return function () {};
    var me = this.session.uid;
    var docRef = fs.doc(this.db, 'requests', me);
    var box = { req: null, mine: [], replies: [] };
    function paint() {
      var all = box.mine.concat(box.replies).sort(function (a, b) { return (a.at || 0) - (b.at || 0); });
      try { cb({ req: box.req, messages: all }); } catch (e) { console.error(e); }
    }
    var u1 = fs.onSnapshot(docRef, function (snap) {
      box.req = snap.exists() ? Object.assign({ id: snap.id }, snap.data()) : null;
      paint();
    }, function () {});
    var u2 = fs.onSnapshot(fs.collection(this.db, 'requests', me, 'msgs'), function (snap) {
      box.mine = snap.docs.map(function (d) {
        var v = d.data() || {};
        return { id: d.id, from: 'user', text: v.text || '', at: v.at || 0 };
      });
      paint();
    }, function () {});
    var u3 = fs.onSnapshot(fs.collection(this.db, 'requests', me, 'replies'), function (snap) {
      box.replies = snap.docs.map(function (d) {
        var v = d.data() || {};
        return { id: d.id, from: 'owner', text: v.text || '', at: v.at || 0 };
      });
      paint();
    }, function () {});
    return function () { try { u1(); u2(); u3(); } catch (e) {} };
  };

  FirebaseBackend.prototype.sendRequestMessage = function (text) {
    var self = this;
    var fs = this._fs;
    if (!this.session) return Promise.reject(new Error('You are signed out.'));
    var clean = String(text || '').trim();
    if (!clean) return Promise.reject(new Error('Write something first.'));
    if (clean.length > 1000) return Promise.reject(new Error('Keep it under 1000 characters.'));
    var me = this.session.uid;
    var docRef = fs.doc(this.db, 'requests', me);
    var turn = 0;
    return fs.getDoc(docRef).then(function (snap) {
      if (!snap.exists()) {
        return fs.setDoc(docRef, {
          uid: me, name: self.session.name, status: 'open', open: true, turn: 0,
          createdAt: Date.now(), updatedAt: Date.now()
        });
      }
      var v = snap.data() || {};
      turn = v.turn || 0;
      if (v.open !== true) {
        /* their own box, closed by their own last message. They open it again
           themselves and the turn moves on in the same write, so the next
           message gets its own document id and the one before it can never be
           written twice. A closed request used to silence them for good. */
        turn = turn + 1;
        return fs.updateDoc(docRef, { open: true, turn: turn, updatedAt: Date.now() });
      }
      return null;
    }).then(function () {
      /* the id is fixed per turn: a second message in the same turn can only
         be an update of a document that already exists, and the rules refuse
         that for anybody but the owner */
      return fs.setDoc(fs.doc(self.db, 'requests', me, 'msgs', 'm' + turn), {
        from: 'user', text: clean, at: Date.now()
      });
    }).then(function () {
      /* one message, then the box closes until the owner opens it again */
      return fs.updateDoc(docRef, { open: false, updatedAt: Date.now() }).catch(function () {});
    });
  };

  /* the owner's side: every request, and the words inside one */
  FirebaseBackend.prototype.onAllRequests = function (cb) {
    var fs = this._fs;
    var unsub = fs.onSnapshot(fs.collection(this.db, 'requests'), function (snap) {
      var list = snap.docs.map(function (d) {
        var v = d.data() || {};
        return { id: d.id, uid: v.uid || d.id, name: v.name || '', status: v.status || 'open',
          createdAt: v.createdAt || 0, updatedAt: v.updatedAt || 0 };
      }).sort(function (a, b) { return (b.updatedAt || 0) - (a.updatedAt || 0); });
      try { cb(list); } catch (e) { console.error(e); }
    }, function (err) { console.warn('[nokveth] requests', err); });
    this._unsubs.push(unsub);
    return unsub;
  };

  FirebaseBackend.prototype.onRequestThread = function (uid, cb) {
    var fs = this._fs;
    var box = { mine: [], replies: [] };
    function paint() {
      var all = box.mine.concat(box.replies).sort(function (a, b) { return (a.at || 0) - (b.at || 0); });
      try { cb(all); } catch (e) { console.error(e); }
    }
    var u1 = fs.onSnapshot(fs.collection(this.db, 'requests', uid, 'msgs'), function (snap) {
      box.mine = snap.docs.map(function (d) {
        var v = d.data() || {};
        return { id: d.id, from: 'user', text: v.text || '', at: v.at || 0 };
      });
      paint();
    }, function () {});
    var u2 = fs.onSnapshot(fs.collection(this.db, 'requests', uid, 'replies'), function (snap) {
      box.replies = snap.docs.map(function (d) {
        var v = d.data() || {};
        return { id: d.id, from: 'owner', text: v.text || '', at: v.at || 0 };
      });
      paint();
    }, function () {});
    var unsub = function () { try { u1(); u2(); } catch (e) {} };
    this._unsubs.push(unsub);
    return unsub;
  };

  FirebaseBackend.prototype.replyToRequest = function (uid, text) {
    var self = this;
    var fs = this._fs;
    if (!this.session || !this.isOwnerName(this.session.name)) {
      return Promise.reject(new Error('Only the owner can answer.'));
    }
    var clean = String(text || '').trim();
    if (!clean) return Promise.reject(new Error('Write something first.'));
    if (clean.length > 1000) return Promise.reject(new Error('Keep it under 1000 characters.'));
    return fs.addDoc(fs.collection(this.db, 'requests', uid, 'replies'), {
      from: 'owner', text: clean, at: Date.now()
    }).then(function () {
      return fs.updateDoc(fs.doc(self.db, 'requests', uid), { updatedAt: Date.now() });
    });
  };

  /* the owner lets this person write one more message */
  FirebaseBackend.prototype.reopenRequest = function (uid, on) {
    var self = this;
    var fs = this._fs;
    if (!this.session || !this.isOwnerName(this.session.name)) {
      return Promise.reject(new Error('Only the owner can do that.'));
    }
    var ref = fs.doc(this.db, 'requests', uid);
    return fs.getDoc(ref).then(function (snap) {
      var v = snap.exists() ? (snap.data() || {}) : {};
      var turn = v.turn || 0;
      /* opening it again moves the turn on, so the next message needs a new
         document id and the one before it can never be written twice */
      return fs.updateDoc(ref, {
        open: !!on,
        status: on ? 'open' : 'closed',
        turn: on ? turn + 1 : turn,
        updatedAt: Date.now()
      });
    });
  };

  FirebaseBackend.prototype.closeRequest = function (uid) {
    var fs = this._fs;
    if (!this.session || !this.isOwnerName(this.session.name)) {
      return Promise.reject(new Error('Only the owner can close it.'));
    }
    return fs.updateDoc(fs.doc(this.db, 'requests', uid), { status: 'closed', updatedAt: Date.now() });
  };

  /* ---------------- read receipts ---------------- */

  FirebaseBackend.prototype.markSeen = function (id) {
    var self = this;
    var fs = this._fs;
    if (!this.session || this.isOwnerName(this.session.name)) return Promise.resolve();
    var ref = fs.doc(this.db, 'messages', id);
    return fs.runTransaction(this.db, function (tx) {
      return tx.get(ref).then(function (snap) {
        if (!snap.exists()) return;
        var seen = snap.data().seen || {};
        if (seen[self.session.uid]) return;
        seen[self.session.uid] = Date.now();
        tx.update(ref, { seen: seen });
      });
    }).catch(function () {});
  };

  /* ---------------- account + room maintenance ---------------- */

  FirebaseBackend.prototype.deleteMyMessages = function () {
    var self = this;
    var fs = this._fs;
    if (!this.session) return Promise.resolve();
    return fs.getDocs(fs.query(fs.collection(this.db, 'messages'), fs.where('uid', '==', this.session.uid)))
      .then(function (snap) {
        return Promise.all(snap.docs.map(function (d) {
          return fs.deleteDoc(d.ref).catch(function () {});
        }));
      }).catch(function () {});
  };

  FirebaseBackend.prototype.deleteAccount = function (password) {
    var self = this;
    var fs = this._fs;
    var au = this._authMod;
    var user = this.auth.currentUser;
    if (!user || !this.session) return Promise.reject(new Error('You are signed out.'));
    /* The owner account is the site: it holds the dashboard, and the rules
       find the owner by its uid. Deleting it leaves a room nobody can run,
       and there is no way back in through the app. Two ways of recognising
       it, because the flag and the configured uid can disagree: either one
       is enough to refuse, and the refusal happens before anything is
       written, including the Auth user itself, which no rule covers. */
    if (this.session.admin || (this.ownerUid && this.session.uid === this.ownerUid)) {
      return Promise.reject(new Error('The owner account cannot be deleted from the app.'));
    }
    var name = this.session.name;
    var credential = au.EmailAuthProvider.credential(emailFor(name), password);
    return au.reauthenticateWithCredential(user, credential).then(function () {
      /* the dialog promises the room's messages go with the account, and they
         did not: the name left and every line stayed, credited to a deleted
         account in a room everybody reads. They go first, while the token that
         proves authorship is still valid, because the rule that allows the
         delete is the message's own uid. */
      return self._deleteMyRoomMessages(user.uid);
    }).then(function () {
      return self._deleteMyConversations(user.uid);
    }).then(function () {
      /* the two claims first, while the account still exists to prove who is
         asking: the colour and the name both go back into the pool */
      return self.releaseColour(self.session.colour);
    }).then(function () {
      /* The profile goes first and the name second, in that order: the rules
         let a person delete their own claim only once no profile exists, and
         freeing the name is the point. A name left behind would stay reserved
         for an account that is not there any more. */
      /* the profile and the three live-list rows leave in ONE batch. They used
         to be four separate writes, three of them ending in .catch(function (){}),
         so a refused member delete left a name and a colour in every member list
         with no account behind them. A batch lands whole or not at all: either
         the person is gone from the lists and the profile together, or nothing
         changed and the error is reported. */
      var batch = fs.writeBatch(self.db);
      batch.delete(fs.doc(self.db, 'accounts', user.uid));
      batch.delete(fs.doc(self.db, 'members', user.uid));
      batch.delete(fs.doc(self.db, 'presence', user.uid));
      batch.delete(fs.doc(self.db, 'typing', user.uid));
      return batch.commit();
    }).then(function () {
      /* the claim is a second step on purpose: the rules only let a person
         delete their own claim once no profile exists, and a batch is judged
         against the state before it, so it cannot ride along. If it fails the
         name stays reserved and the person is told, rather than the failure
         disappearing. */
      return fs.deleteDoc(fs.doc(self.db, 'nameClaims', nameKey(name)));
    }).then(function () {
      return au.deleteUser(user);
    }).then(function () {
      self._stopRealtime();
      self.session = null;
    });
  };

  /* Every room message this account wrote, in passes, because a query may not
     return more than 500 rows and a batch has its own ceiling. A ceiling on the
     passes keeps a pathological account from looping for ever; the count comes
     back so the caller can say what happened. */
  FirebaseBackend.prototype._deleteMyRoomMessages = function (uid) {
    var fs = this._fs;
    var db = this.db;
    var self = this;
    var total = 0;
    var LIMIT = 400;
    function pass() {
      return fs.getDocs(fs.query(fs.collection(db, 'messages'), fs.where('uid', '==', uid), fs.limit(LIMIT)))
        .then(function (snap) {
          if (!snap || snap.empty) return 0;
          var batch = fs.writeBatch(db);
          snap.docs.forEach(function (d) { batch.delete(d.ref); });
          return batch.commit().then(function () { return snap.size; });
        });
    }
    function loop(n) {
      if (n > 25) return Promise.resolve(total);
      return pass().then(function (c) {
        total += c;
        if (c < LIMIT) return total;
        return loop(n + 1);
      });
    }
    return loop(0).then(function () { return total; });
  };

  /* Leaving a private conversation is leaving, not deleting: the person who
     goes takes themselves out of the thread, and the other side keeps its own
     history. The document itself only goes when one member is left, because
     then there is nobody to read it. */
  FirebaseBackend.prototype._deleteMyConversations = function (uid) {
    var fs = this._fs;
    var db = this.db;
    return fs.getDocs(fs.query(fs.collection(db, 'conversations'), fs.where('members', 'array-contains', uid)))
      .then(function (snap) {
        return Promise.all(snap.docs.map(function (conv) {
          var v = conv.data() || {};
          var members = v.members || [];
          var names = v.names || [];
          var i = members.indexOf(uid);
          var rest = members.filter(function (m) { return m !== uid; });
          var restNames = names.filter(function (n, k) { return k !== i; });
          /* nobody left: the thread has no reader, so it goes */
          if (!rest.length) {
            return fs.getDocs(fs.collection(db, 'conversations', conv.id, 'messages')).then(function (msgs) {
              return Promise.all(msgs.docs.map(function (m) { return fs.deleteDoc(m.ref).catch(function () {}); }));
            }).then(function () {
              return fs.deleteDoc(conv.ref).catch(function () {});
            });
          }
          /* one reader left: the messages stay with them, and the summary
             stops pointing at a person who is gone */
          return fs.updateDoc(conv.ref, {
            members: rest,
            names: restNames,
            lastText: '',
            lastAuthor: ''
          }).catch(function () {
            /* the rules of this round still freeze the member list, so if the
               leave is refused the thread is deleted as it used to be rather
               than leaving an account that cannot be deleted at all */
            return fs.getDocs(fs.collection(db, 'conversations', conv.id, 'messages')).then(function (msgs) {
              return Promise.all(msgs.docs.map(function (m) { return fs.deleteDoc(m.ref).catch(function () {}); }));
            }).then(function () {
              return fs.deleteDoc(conv.ref).catch(function () {});
            });
          });
        }));
      }).catch(function () {});
  };

  /* the owner removing someone else's account. A browser cannot delete another
     user's login, so the profile goes, the name claim is tombstoned (the name
     stays reserved and the rules no longer accept that uid), and the app
     refuses to sign in an account with no profile. */
  FirebaseBackend.prototype.ownerRemoveAccount = function (uid, name) {
    var self = this;
    var fs = this._fs;
    if (!this.session || !this.isOwnerName(this.session.name)) {
      return Promise.reject(new Error('Only the owner can remove an account.'));
    }
    var key = nameKey(name);
    return fs.getDoc(fs.doc(self.db, 'accounts', uid)).then(function (snap) {
      var colour = snap.exists() ? ((snap.data() || {}).colour || '') : '';
      /* V58 - removing an account takes the account, never the words. Every
         message it sent stays exactly where it is, in the room and in every
         private chat, and no conversation document is deleted: what is gone is
         the profile, so the name has nothing left behind it. The page draws
         that as «حساب محذوف» from one resolver, keyed by uid. */
      return Promise.resolve().then(function () {
        /* the colour and the name are released, so both are available to the
           next person who signs up */
        return self.releaseColour(colour);
      }).then(function () {
        /* V15 — the profile goes together with a tombstone, in one batch, and
           the rules refuse the delete without it. The tombstone is what keeps
           a removed person out: the Firebase login still exists (a browser
           cannot delete another user's login), and without it that login could
           create a fresh profile for itself and walk straight back in. */
        var batch = fs.writeBatch(self.db);
        batch.set(fs.doc(self.db, 'removedAccounts', uid), {
          uid: uid, at: Date.now(), blocked: true, by: self.session.name
        });
        batch.delete(fs.doc(self.db, 'accounts', uid));
        /* the three live-list rows ride in the same batch: they used to be
           three separate writes, each swallowing its own failure, which is how
           a name and a colour stayed in every member list with nothing behind
           them. A batch lands whole or not at all. */
        batch.delete(fs.doc(self.db, 'members', uid));
        batch.delete(fs.doc(self.db, 'presence', uid));
        batch.delete(fs.doc(self.db, 'typing', uid));
        return batch.commit();
      }).then(function () {
        /* the name goes with the account, so somebody else can take it: a
           name held for an account that no longer exists is a name nobody
           can ever use */
        return fs.deleteDoc(fs.doc(self.db, 'nameClaims', key)).catch(function () {});
      });
    });
  };

  /* V15 — the other side of a removal: the owner can see who is kept out and
     let somebody back in. Until the tombstone is gone, that account cannot
     create a profile again, whatever it does with its login. */
  FirebaseBackend.prototype.listRemovedAccounts = function () {
    var fs = this._fs;
    if (!this.session || !this.isOwnerName(this.session.name)) {
      return Promise.reject(new Error('Only the owner can see this.'));
    }
    return fs.getDocs(fs.collection(this.db, 'removedAccounts')).then(function (snap) {
      return snap.docs.map(function (d) {
        var v = d.data() || {};
        return { uid: d.id, at: v.at || 0, by: v.by || '' };
      }).sort(function (a, b) { return (b.at || 0) - (a.at || 0); });
    }).catch(function () { return []; });
  };

  FirebaseBackend.prototype.clearRemovedAccount = function (uid) {
    var fs = this._fs;
    if (!this.session || !this.isOwnerName(this.session.name)) {
      return Promise.reject(new Error('Only the owner can do that.'));
    }
    if (!uid) return Promise.reject(new Error('No account was given.'));
    return fs.deleteDoc(fs.doc(this.db, 'removedAccounts', uid));
  };

  /* ---------------- the owner's dashboard ---------------- */

  /* admin is not handed out: it belongs to the account that holds the reserved
     name, and no document carries the flag for anyone to read or to forge. */
  /* the language of the interface, kept on the account so it follows the
     person to any device */
  FirebaseBackend.prototype.setLanguage = function (lang) {
    var fs = this._fs;
    if (!this.session) return Promise.reject(new Error('You are signed out.'));
    var clean = lang === 'en' ? 'en' : 'ar';
    this.session.lang = clean;
    return fs.updateDoc(fs.doc(this.db, 'accounts', this.session.uid), { lang: clean });
  };

  FirebaseBackend.prototype.setAdmin = function () {
    return Promise.reject(new Error('Admin belongs to the owner account only.'));
  };

  /* how many room messages one account has written */
  FirebaseBackend.prototype.countUserMessages = function (uid) {
    var fs = this._fs;
    if (!fs.getCountFromServer) return Promise.resolve(null);
    return fs.getCountFromServer(fs.query(fs.collection(this.db, 'messages'), fs.where('uid', '==', uid)))
      .then(function (snap) { return snap.data().count; })
      .catch(function () { return null; });
  };

  /* who is around, and when each account was last seen */
  FirebaseBackend.prototype.watchPresenceMap = function (cb) {
    var fs = this._fs;
    var unsub = fs.onSnapshot(fs.collection(this.db, 'presence'), function (snap) {
      var map = {};
      snap.docs.forEach(function (d) {
        var v = d.data() || {};
        if (v.ts) map[d.id] = v.ts;
      });
      try { cb(map); } catch (e) { console.error(e); }
    }, function (err) { console.warn('[nokveth] presence map', err); });
    this._unsubs.push(unsub);
    return unsub;
  };

  /* the numbers at the top of the dashboard */
  FirebaseBackend.prototype.roomNumbers = function () {
    var fs = this._fs;
    if (!fs.getCountFromServer) return Promise.resolve({ total: null, today: null, last: null });
    var start = new Date();
    start.setHours(0, 0, 0, 0);
    var total = fs.getCountFromServer(fs.collection(this.db, 'messages'))
      .then(function (s) { return s.data().count; }).catch(function () { return null; });
    var today = fs.getCountFromServer(fs.query(fs.collection(this.db, 'messages'),
      fs.where('createdAt', '>=', start)))
      .then(function (s) { return s.data().count; }).catch(function () { return null; });
    var last = fs.getDocs(fs.query(fs.collection(this.db, 'messages'),
      fs.orderBy('createdAt', 'desc'), fs.limit(1)))
      .then(function (s) { return s.empty ? null : toMillis(s.docs[0].data().createdAt); })
      .catch(function () { return null; });
    return Promise.all([total, today, last]).then(function (out) {
      return { total: out[0], today: out[1], last: out[2] };
    });
  };

  /* an announcement from the owner, shown to everybody once */
  /* the message the owner writes once, which greets every member the first
     time they open the conversation with him */
  FirebaseBackend.prototype.onOwnerIntro = function (cb) {
    var fs = this._fs;
    var unsub = fs.onSnapshot(fs.doc(this.db, 'settings', 'ownerIntro'), function (snap) {
      try { cb(snap.exists() ? snap.data() : null); } catch (e) { console.error(e); }
    }, function (err) { console.warn('[nokveth] owner intro stream', err); });
    this._unsubs.push(unsub);
    return unsub;
  };

  FirebaseBackend.prototype.getOwnerIntro = function () {
    var fs = this._fs;
    return fs.getDoc(fs.doc(this.db, 'settings', 'ownerIntro'))
      .then(function (snap) { return snap.exists() ? snap.data() : null; })
      .catch(function () { return null; });
  };

  FirebaseBackend.prototype.saveOwnerIntro = function (text) {
    var fs = this._fs;
    var self = this;
    if (!this.session || !this.isOwnerName(this.session.name)) {
      return Promise.reject(new Error('Only the owner can write this.'));
    }
    var clean = String(text || '').trim().slice(0, 400);
    if (!clean) return fs.deleteDoc(fs.doc(this.db, 'settings', 'ownerIntro')).catch(function () {});
    return fs.setDoc(fs.doc(self.db, 'settings', 'ownerIntro'),
      { text: clean, at: Date.now() });
  };

  FirebaseBackend.prototype.sendAnnouncement = function (text, rooms) {
    var fs = this._fs;
    if (!this.session || !this.isOwnerName(this.session.name)) {
      return Promise.reject(new Error('Only the owner can announce.'));
    }
    var clean = String(text || '').trim();
    if (!clean) return Promise.reject(new Error('Write something first.'));
    if (clean.length > 400) return Promise.reject(new Error('Keep it under 400 characters.'));
    /* Every room that exists at this moment is named on the card: the public
       room is 'general', and the rest are the room ids the page is showing.
       The card used to be one row with no room on it, so only the public room
       drew it. A room made after this announcement does not inherit it. */
    var list = [];
    (Array.isArray(rooms) ? rooms : []).forEach(function (r) {
      var id = String(r == null ? '' : r).trim();
      if (id && list.indexOf(id) < 0) list.push(id);
    });
    if (!list.length) list = ['general'];
    return fs.addDoc(fs.collection(this.db, 'announcements'), {
      text: clean,
      by: this.session.name,
      at: Date.now(),
      rooms: list
    });
  };

  /* every announcement, oldest first: each one is a card in the room at the
     moment it was sent, so the stream carries the list and not only the last
     one. The window is the newest ANNOUNCEMENTS_KEPT, the same size as a page
     of the room, so an announcement only drops out of the flow when it is
     older than the history anybody keeps on screen. */
  var ANNOUNCEMENTS_KEPT = 30;

  /* one read of the announcements, newest first, for the assistant: it has to
     name the one it is about to remove before anything is removed */
  FirebaseBackend.prototype.listAnnouncements = function (limit) {
    var fs = this._fs;
    var n = Math.min(Number(limit) || 30, ANNOUNCEMENTS_KEPT);
    return fs.getDocs(fs.query(fs.collection(this.db, 'announcements'),
      fs.orderBy('at', 'desc'), fs.limit(n))).then(function (snap) {
      return snap.docs.map(function (d) {
        var v = d.data() || {};
        return { id: d.id, text: String(v.text || ''), at: Number(v.at) || 0,
          rooms: Array.isArray(v.rooms) ? v.rooms : null };
      });
    }).catch(function () { return []; });
  };

  /* removing an announcement is the owner's alone, and the rules say the same */
  FirebaseBackend.prototype.deleteAnnouncement = function (id) {
    var fs = this._fs;
    if (!this.session || !this.isOwnerName(this.session.name)) {
      return Promise.reject(new Error('Only the owner can remove an announcement.'));
    }
    if (!id) return Promise.reject(new Error('No announcement was given.'));
    return fs.deleteDoc(fs.doc(this.db, 'announcements', String(id)));
  };

  FirebaseBackend.prototype.onAnnouncements = function (cb) {
    var fs = this._fs;
    var unsub = fs.onSnapshot(fs.query(fs.collection(this.db, 'announcements'),
      fs.orderBy('at', 'desc'), fs.limit(ANNOUNCEMENTS_KEPT)), function (snap) {
      var list = snap.docs.map(function (doc) {
        var v = doc.data() || {};
        return { id: doc.id, text: v.text || '', at: v.at || 0, by: v.by || '',
          /* the rooms the card was sent to; a row from before this build has
             none, and it means the public room */
          rooms: Array.isArray(v.rooms) ? v.rooms : null };
      }).reverse();
      try { cb(list); } catch (e) { console.error(e); }
    }, function (err) { console.warn('[nokveth] announcements', err); });
    this._unsubs.push(unsub);
    return unsub;
  };

  /* the newest one, for the dashboard's own line: one stream, not two */
  FirebaseBackend.prototype.onAnnouncement = function (cb) {
    return this.onAnnouncements(function (list) {
      cb(list && list.length ? list[list.length - 1] : null);
    });
  };

  /* everything, for the backup button: the room and every private thread */
  FirebaseBackend.prototype.exportAll = function () {
    var self = this;
    var fs = this._fs;
    if (!this.session || !this.isOwnerName(this.session.name)) {
      return Promise.reject(new Error('Only the owner can export.'));
    }
    function page(collectionRef, out, cursor) {
      var q = cursor
        ? fs.query(collectionRef, fs.orderBy('createdAt'), fs.startAfter(cursor), fs.limit(300))
        : fs.query(collectionRef, fs.orderBy('createdAt'), fs.limit(300));
      return fs.getDocs(q).then(function (snap) {
        snap.docs.forEach(function (d) { out.push(self._toMessage(d)); });
        if (snap.size < 300) return out;
        return page(collectionRef, out, snap.docs[snap.docs.length - 1]);
      });
    }
    var room = page(fs.collection(this.db, 'messages'), []);
    var dms = fs.getDocs(fs.collection(this.db, 'conversations')).then(function (snap) {
      return Promise.all(snap.docs.map(function (d) {
        var v = d.data() || {};
        return page(fs.collection(self.db, 'conversations', d.id, 'messages'), []).then(function (list) {
          return { id: d.id, members: v.members || [], names: v.names || [], messages: list };
        }).catch(function () { return { id: d.id, members: v.members || [], names: v.names || [], messages: [] }; });
      }));
    });
    /* everything else the site holds, read as it is stored: whispers, the
       owner's copies of burning messages, the user rooms with their messages,
       the waiting messages, and what people asked the owner */
    function rawCollection(path) {
      return fs.getDocs(fs.collection.apply(fs, [self.db].concat(path)))
        .then(function (snap) {
          return snap.docs.map(function (d) { return Object.assign({ id: d.id }, d.data() || {}); });
        }).catch(function () { return []; });
    }
    /* one query for the whole sub-collection instead of a read per parent */
    function group(name) {
      return fs.getDocs(fs.collectionGroup(self.db, name))
        .then(function (snap) {
          return snap.docs.map(function (d) {
            return Object.assign({ id: d.id, path: d.ref && d.ref.path }, d.data() || {});
          });
        }).catch(function () { return []; });
    }
    var whispers = group('secret');
    var burnCopies = group('burncopy');
    var rooms = rawCollection(['rooms']);
    /* the room messages, in one query, kept apart from the private ones by
       their path */
    var roomMessages = group('messages').then(function (list) {
      return list.filter(function (m) { return (m.path || '').indexOf('rooms/') === 0; });
    });
    var scheduled = rawCollection(['scheduled']);
    var requests = rawCollection(['requests']);
    /* the administration side: who is here, who blocked whom, the stickers,
       the presence, the settings and the answers to what people asked */
    var accounts = rawCollection(['accounts']);
    var membersList = rawCollection(['members']);
    var blocks = rawCollection(['blocks']);
    var stickers = rawCollection(['stickers']);
    var presence = rawCollection(['presence']);
    var settings = rawCollection(['settings']);
    return Promise.all([room, dms, whispers, burnCopies, rooms, scheduled, requests,
      accounts, membersList, blocks, stickers, presence, settings, roomMessages]).then(function (out) {
      var at = new Date().toISOString();
      /* four files instead of one enormous one: the room, the private threads,
         the whispers, and the administration side */
      return {
        exportedAt: at,
        room: { exportedAt: at, messages: out[0] },
        privateChats: { exportedAt: at, conversations: out[1] },
        whispers: {
          exportedAt: at,
          roomWhispers: out[2],
          burnCopies: out[3],
          scheduled: out[5]
        },
        admin: {
          exportedAt: at,
          rooms: { rooms: out[4], messages: out[13] },
          requests: out[6],
          accounts: out[7],
          members: out[8],
          blocks: out[9],
          stickers: out[10],
          presence: out[11],
          settings: out[12]
        }
      };
    });
  };

  FirebaseBackend.prototype.updateProfile = function (patch) {
    var fs = this._fs;
    var user = this.auth.currentUser;
    if (!user) return Promise.reject(new Error('You are signed out.'));
    var data = {};
    if (typeof patch.photoURL === 'string') data.photoURL = patch.photoURL;
    if (!Object.keys(data).length) return Promise.resolve();
    var self = this;
    return fs.updateDoc(fs.doc(this.db, 'accounts', user.uid), data).then(function () {
      if (data.photoURL === undefined || self.isOwnerName(self.session && self.session.name)) return null;
      /* the picture everybody else draws next to a name */
      return fs.setDoc(fs.doc(self.db, 'members', user.uid),
        { photoURL: data.photoURL }, { merge: true }).catch(function () {});
    });
  };

  FirebaseBackend.prototype.changePassword = function (currentPassword, nextPassword) {
    var au = this._authMod;
    var user = this.auth.currentUser;
    if (!user || !this.session) return Promise.reject(new Error('You are signed out.'));
    var credential = au.EmailAuthProvider.credential(emailFor(this.session.name), currentPassword);
    return au.reauthenticateWithCredential(user, credential).then(function () {
      return au.updatePassword(user, nextPassword);
    });
  };

  /* the pin is live: a change on one device shows up on every other */
  FirebaseBackend.prototype.onPinned = function (cb) {
    var fs = this._fs;
    var unsub = fs.onSnapshot(fs.doc(this.db, 'settings', 'pinned'), function (snap) {
      try { cb(snap.exists() ? snap.data() : null); } catch (e) { console.error(e); }
    }, function (err) { console.warn('[nokveth] pinned stream', err); });
    this._unsubs.push(unsub);
    return unsub;
  };

  FirebaseBackend.prototype.onAdminSettings = function (cb) {
    var fs = this._fs;
    var unsub = fs.onSnapshot(fs.doc(this.db, 'settings', 'admin'), function (snap) {
      try { cb(snap.exists() ? snap.data() : null); } catch (e) { console.error(e); }
    }, function (err) { console.warn('[nokveth] admin stream', err); });
    this._unsubs.push(unsub);
    return unsub;
  };

  FirebaseBackend.prototype.getPinned = function () {
    var fs = this._fs;
    return fs.getDoc(fs.doc(this.db, 'settings', 'pinned')).then(function (snap) {
      return snap.exists() ? snap.data() : null;
    }).catch(function () { return null; });
  };

  FirebaseBackend.prototype.setPinned = function (message) {
    var fs = this._fs;
    if (!this.session) {
      return Promise.reject(new Error('You are signed out.'));
    }
    if (!message) return fs.deleteDoc(fs.doc(this.db, 'settings', 'pinned')).catch(function () {});
    return fs.setDoc(fs.doc(this.db, 'settings', 'pinned'), {
      messageId: message.id,
      author: message.author,
      text: (message.text || '').slice(0, 240),
      /* 245 - an announcement pin says so: it is not a message and has no media */
      kind: message.kind || (message.media ? message.media.kind : 'text'),
      at: Date.now()
    });
  };

  /* ---- more than one pin ------------------------------------------------
     One document per pin, under the document the single pin used to live in.
     The id of the document is the message's own id, so pinning the same thing
     twice is the same write, and unpinning is a delete of that one document. */
  FirebaseBackend.prototype.pinIdOf = function (messageId) {
    return String(messageId || '').replace(/[^A-Za-z0-9_-]/g, '_').slice(0, 120);
  };

  FirebaseBackend.prototype.onPinItems = function (cb) {
    var fs = this._fs;
    var col = fs.collection(this.db, 'settings', 'pinned', 'items');
    var unsub = fs.onSnapshot(col, function (snap) {
      var rows = [];
      snap.forEach(function (d) {
        var v = d.data() || {};
        v.id = d.id;
        rows.push(v);
      });
      rows.sort(function (a, b) { return (a.at || 0) - (b.at || 0); });
      try { cb(rows); } catch (e) { console.error(e); }
    }, function (err) { console.warn('[nokveth] pins stream', err); });
    this._unsubs.push(unsub);
    return unsub;
  };

  FirebaseBackend.prototype.setPinItem = function (entry) {
    var fs = this._fs;
    if (!this.session) return Promise.reject(new Error('You are signed out.'));
    var id = this.pinIdOf(entry && entry.messageId);
    if (!id) return Promise.reject(new Error('Nothing to pin.'));
    return fs.setDoc(fs.doc(fs.collection(this.db, 'settings', 'pinned', 'items'), id), {
      messageId: String(entry.messageId),
      author: String(entry.author || '').slice(0, 60),
      by: this.session.name,
      text: String(entry.text || '').slice(0, 240),
      kind: String(entry.kind || 'text'),
      at: Date.now()
    });
  };

  FirebaseBackend.prototype.removePinItem = function (messageId) {
    var fs = this._fs;
    if (!this.session) return Promise.reject(new Error('You are signed out.'));
    var id = this.pinIdOf(messageId);
    if (!id) return Promise.resolve();
    return fs.deleteDoc(fs.doc(fs.collection(this.db, 'settings', 'pinned', 'items'), id));
  };

  FirebaseBackend.prototype.clearRoom = function () {
    var self = this;
    var fs = this._fs;
    if (!this.session || !this.isOwnerName(this.session.name)) {
      return Promise.reject(new Error('Only the owner can clear the room.'));
    }
    function pass() {
      return fs.getDocs(fs.query(fs.collection(self.db, 'messages'), fs.limit(400))).then(function (snap) {
        if (!snap.size) return 0;
        return Promise.all(snap.docs.map(function (d) {
          return fs.deleteDoc(d.ref).catch(function () {});
        })).then(function () { return snap.size; });
      });
    }
    function loop(total) {
      return pass().then(function (count) {
        if (!count || total > 4000) return total;
        return loop(total + count);
      });
    }
    return loop(0);
  };

  /* ---------------- calls ----------------
   * The shape is fixed by firestore.rules and is the only shape allowed:
   *
   *   calls/<callId>             { members:[uidA,uidB], names:[...],
   *                                state, callerUid, calleeUid, createdAt,
   *                                answeredAt, endedAt, endedBy, media }
   *   calls/<callId>/signals/*   one document per offer or answer. Signals are
   *                              append only: the rules refuse every update,
   *                              so a leg is negotiated with new documents.
   *
   * The sound never comes near Firestore: a whole call costs a handful of
   * small writes.
   */

  FirebaseBackend.prototype._track = function (unsub) {
    var self = this;
    var done = false;
    var wrapped = function () {
      if (done) return;
      done = true;
      try { unsub(); } catch (e) {}
      var i = self._unsubs.indexOf(wrapped);
      if (i !== -1) self._unsubs.splice(i, 1);
    };
    this._unsubs.push(wrapped);
    return wrapped;
  };

  FirebaseBackend.prototype.startCall = function (otherUid, otherName) {
    var fs = this._fs;
    if (!this.session) return Promise.reject(new Error('You are signed out.'));
    if (!otherUid) return Promise.reject(new Error('There is nobody to call.'));
    return fs.addDoc(fs.collection(this.db, 'calls'), {
      members: [this.session.uid, otherUid],
      names: [this.session.name, otherName || ''],
      state: 'ringing',
      callerUid: this.session.uid,
      calleeUid: otherUid,
      createdAt: Date.now(),
      answeredAt: null,
      endedAt: null,
      endedBy: '',
      media: {}
    }).then(function (ref) {
      pushSent({ kind: 'call', callId: ref.id });
      return ref.id;
    });
  };

  /* a room call: one document with room == 'general', everybody who joins
     adds themselves to members. Five people at most. */
  FirebaseBackend.prototype.startRoomCall = function () {
    var fs = this._fs;
    if (!this.session) return Promise.reject(new Error('You are signed out.'));
    return fs.addDoc(fs.collection(this.db, 'calls'), {
      members: [this.session.uid],
      names: [this.session.name],
      room: 'general',
      kind: 'room',
      hostUid: this.session.uid,
      state: 'active',
      createdAt: Date.now(),
      answeredAt: Date.now(),
      endedAt: null,
      endedBy: '',
      media: {}
    }).then(function (ref) {
      pushSent({ kind: 'roomcall', callId: ref.id });
      return ref.id;
    });
  };

  /* joining is exactly "append me to members", which is what the rules allow
     and nothing else */
  FirebaseBackend.prototype.joinCall = function (callId) {
    var fs = this._fs;
    if (!this.session) return Promise.reject(new Error('You are signed out.'));
    return fs.updateDoc(fs.doc(this.db, 'calls', callId), {
      members: fs.arrayUnion(this.session.uid)
    });
  };

  FirebaseBackend.prototype.leaveCall = function (callId) {
    var fs = this._fs;
    if (!this.session) return Promise.resolve();
    return fs.updateDoc(fs.doc(this.db, 'calls', callId), {
      members: fs.arrayRemove(this.session.uid)
    }).catch(function () {});
  };

  /* the room call everybody can see, if there is one */
  FirebaseBackend.prototype.watchRoomCall = function (cb) {
    var fs = this._fs;
    if (!this.session) return function () {};
    var q = fs.query(fs.collection(this.db, 'calls'), fs.where('room', '==', 'general'));
    var unsub = fs.onSnapshot(q, function (snap) {
      var live = snap.docs.map(function (d) {
        var v = d.data();
        v.id = d.id;
        return v;
      }).filter(function (c) { return c.state === 'active'; })
        .sort(function (a, b) { return (b.createdAt || 0) - (a.createdAt || 0); });
      try { cb(live[0] || null); } catch (e) { console.error(e); }
    }, function (err) { console.warn('[nokveth] room call', err); });
    return this._track(unsub);
  };

  /* every call I am part of. One live listener for the whole session: it is
     how a ring reaches me, and it is also the only way a call is found. */
  FirebaseBackend.prototype.watchMyCalls = function (cb) {
    var fs = this._fs;
    if (!this.session) return function () {};
    var q = fs.query(fs.collection(this.db, 'calls'), fs.where('members', 'array-contains', this.session.uid));
    var unsub = fs.onSnapshot(q, function (snap) {
      var list = snap.docs.map(function (d) {
        var v = d.data();
        v.id = d.id;
        return v;
      });
      try { cb(list); } catch (e) { console.error(e); }
    }, function (err) { console.warn('[nokveth] calls list', err); });
    return this._track(unsub);
  };

  /* the owner's view: calls happening right now, with nobody in them the wiser.
     Needs the owner clause in firestore.rules. */
  FirebaseBackend.prototype.watchActiveCalls = function (cb) {
    var fs = this._fs;
    var q = fs.query(fs.collection(this.db, 'calls'), fs.where('state', '==', 'active'));
    var unsub = fs.onSnapshot(q, function (snap) {
      var list = snap.docs.map(function (d) {
        var v = d.data();
        v.id = d.id;
        return v;
      }).sort(function (a, b) { return (b.createdAt || 0) - (a.createdAt || 0); });
      try { cb(list); } catch (e) { console.error(e); }
    }, function (err) { console.warn('[nokveth] active calls', err); });
    return this._track(unsub);
  };

  FirebaseBackend.prototype.getCall = function (callId) {
    var fs = this._fs;
    return fs.getDoc(fs.doc(this.db, 'calls', callId)).then(function (snap) {
      if (!snap.exists()) return null;
      var v = snap.data();
      v.id = snap.id;
      return v;
    });
  };

  FirebaseBackend.prototype.watchCall = function (callId, cb) {
    var fs = this._fs;
    var unsub = fs.onSnapshot(fs.doc(this.db, 'calls', callId), function (snap) {
      var v = null;
      if (snap.exists()) { v = snap.data(); v.id = snap.id; }
      try { cb(v); } catch (e) { console.error(e); }
    }, function (err) { console.warn('[nokveth] call stream', err); });
    return this._track(unsub);
  };

  FirebaseBackend.prototype.updateCall = function (callId, patch) {
    var fs = this._fs;
    if (!this.session) return Promise.reject(new Error('You are signed out.'));
    return fs.setDoc(fs.doc(this.db, 'calls', callId), patch, { merge: true });
  };

  /* my microphone, kept on the call document under my own uid so the other
     side sees it the moment it changes */
  FirebaseBackend.prototype.setMyMedia = function (callId, row) {
    var fs = this._fs;
    if (!this.session) return Promise.resolve();
    var data = {};
    data['media.' + this.session.uid] = {
      name: this.session.name,
      muted: !!row.muted,
      at: Date.now(),
      beat: Number(row.beat) || 0
    };
    return fs.updateDoc(fs.doc(this.db, 'calls', callId), data).catch(function () {});
  };

  FirebaseBackend.prototype.addSignal = function (callId, data) {
    var fs = this._fs;
    if (!this.session) return Promise.reject(new Error('You are signed out.'));
    var doc = data || {};
    doc.from = doc.from || this.session.uid;
    doc.at = doc.at || Date.now();
    return fs.addDoc(fs.collection(this.db, 'calls', callId, 'signals'), doc).then(function (ref) { return ref.id; });
  };

  FirebaseBackend.prototype.watchSignals = function (callId, cb) {
    var fs = this._fs;
    /* only the signals of a leg I am part of: the rules refuse the rest, so the
       query asks for exactly that instead of opening the whole sub-collection */
    var me = this.session ? this.session.uid : '';
    var unsub = fs.onSnapshot(
      fs.query(fs.collection(this.db, 'calls', callId, 'signals'), fs.where('uids', 'array-contains', me)),
      function (snap) {
      var list = snap.docs.map(function (d) {
        var v = d.data();
        v.id = d.id;
        return v;
      }).sort(function (a, b) { return (a.at || 0) - (b.at || 0); });
      try { cb(list); } catch (e) { console.error(e); }
    }, function (err) { console.warn('[nokveth] signals stream', err); });
    return this._track(unsub);
  };

  /* a finished call takes its signals and itself with it, so the collection
     never grows into a history nobody asked for */
  /* The signals of a call that is over are of no use to anybody, and they
     are the only part of a finished call that is not pruned by the ring
     watcher. Removing my own legs when I leave keeps the collection from
     filling up with dead offers. */
  FirebaseBackend.prototype.clearSignals = function (callId) {
    var fs = this._fs;
    var me = this.session ? this.session.uid : '';
    if (!callId || !me) return Promise.resolve();
    return fs.getDocs(fs.query(fs.collection(this.db, 'calls', callId, 'signals'),
      fs.where('uids', 'array-contains', me))).then(function (snap) {
      return Promise.all(snap.docs.map(function (d) { return fs.deleteDoc(d.ref).catch(function () {}); }));
    }).catch(function () {});
  };

  FirebaseBackend.prototype.dropCall = function (callId) {
    var self = this;
    var fs = this._fs;
    var me = this.session ? this.session.uid : '';
    return fs.getDocs(fs.query(fs.collection(this.db, 'calls', callId, 'signals'),
      fs.where('uids', 'array-contains', me))).then(function (snap) {
      return Promise.all(snap.docs.map(function (d) { return fs.deleteDoc(d.ref).catch(function () {}); }));
    }).then(function () {
      return fs.deleteDoc(fs.doc(self.db, 'calls', callId));
    }).catch(function () {});
  };

  /* ---------------- user rooms (Pro) ----------------
   * rooms/<id>          one room: name, its owner, its members, and what each
   *                     member may send. Membership is the read key, so a
   *                     room that is not mine does not exist for me.
   * rooms/<id>/messages  the room's own messages, same shape as the public room
   * rooms/<id>/scheduled a message that is not due yet
   */
  var ROOM_PERM_KEYS = ['chat', 'voiceNotes', 'stickers', 'images', 'videos', 'reply', 'reactions'];

  function roomPermsAll() {
    var out = {};
    ROOM_PERM_KEYS.forEach(function (k) { out[k] = true; });
    return out;
  }
  function roomPermsOf(raw) {
    var out = {};
    ROOM_PERM_KEYS.forEach(function (k) {
      out[k] = raw && typeof raw[k] === 'boolean' ? raw[k] : true;
    });
    return out;
  }
  function roomDoc(d) {
    var v = d.data() || {};
    var perms = {};
    Object.keys(v.perms || {}).forEach(function (uid) { perms[uid] = roomPermsOf(v.perms[uid]); });
    return {
      id: d.id,
      name: v.name || 'Room',
      ownerUid: v.ownerUid || '',
      ownerName: v.ownerName || '',
      members: v.members || [],
      perms: perms,
      closed: !!v.closed,
      createdAt: v.createdAt || 0,
      updatedAt: v.updatedAt || 0
    };
  }

  /* every room I am a member of. A room I am not in never reaches me: the
     query itself is refused for it. */
  FirebaseBackend.prototype.onMyRooms = function (cb, onError) {
    var self = this;
    var fs = this._fs;
    if (!this.session) return function () {};
    var q = fs.query(fs.collection(this.db, 'rooms'),
      fs.where('members', 'array-contains', this.session.uid));
    var unsub = fs.onSnapshot(q, function (snap) {
      try { cb(snap.docs.map(roomDoc)); } catch (e) { console.error(e); }
    }, function (err) {
      /* a refused list is not an empty one: without this the sidebar said the
         person had no rooms at all when it could not read the list */
      console.warn('[nokveth] rooms stream', err);
      if (onError) { try { onError(err); } catch (e) {} }
    });
    this._unsubs.push(unsub);
    return unsub;
  };

  /* the owner of the site reads every room; the rules allow it, nobody else */
  FirebaseBackend.prototype.getRoom = function (roomId) {
    var fs = this._fs;
    return fs.getDoc(fs.doc(this.db, 'rooms', roomId))
      .then(function (snap) { return snap.exists() ? roomDoc(snap) : null; })
      .catch(function () { return null; });
  };

  FirebaseBackend.prototype.listAllRooms = function () {
    var fs = this._fs;
    return fs.getDocs(fs.collection(this.db, 'rooms'))
      .then(function (snap) { return snap.docs.map(roomDoc); })
      .catch(function () { return []; });
  };

  FirebaseBackend.prototype.createRoom = function (name) {
    var self = this;
    var fs = this._fs;
    if (!this.session) return Promise.reject(new Error('You are signed out.'));
    var clean = String(name || '').trim().replace(/\s+/g, ' ');
    if (clean.length < 2 || clean.length > 32) {
      return Promise.reject(new Error('Room name: 2 to 32 characters.'));
    }
    var me = this.session.uid;
    var perms = {};
    perms[me] = roomPermsAll();
    return fs.addDoc(fs.collection(this.db, 'rooms'), {
      name: clean,
      ownerUid: me,
      ownerName: this.session.name,
      members: [me],
      perms: perms,
      closed: false,
      createdAt: Date.now(),
      updatedAt: Date.now()
    }).then(function (ref) { return ref.id; });
  };

  FirebaseBackend.prototype.watchRoom = function (roomId, cb, onError) {
    var self = this;
    var fs = this._fs;
    var unsub = fs.onSnapshot(fs.doc(this.db, 'rooms', roomId), function (snap) {
      cb(snap.exists() ? roomDoc(snap) : null);
    }, function (err) {
      /* a room that could not be READ is not a room that was deleted. Answering
         null here told the page the room was gone and closed it, which is a
         false statement about somebody's own room. */
      console.warn('[nokveth] room stream', err);
      if (onError) { try { onError(err); } catch (e) {} }
      else { try { cb(null); } catch (e) {} }
    });
    this._unsubs.push(unsub);
    return unsub;
  };

  FirebaseBackend.prototype.onRoomMessages = function (roomId, cb, onError) {
    var self = this;
    var fs = this._fs;
    var q = fs.query(fs.collection(this.db, 'rooms', roomId, 'messages'),
      fs.orderBy('createdAt'), fs.limitToLast(ROOM_PAGE));
    var unsub = fs.onSnapshot(q, function (snap) {
      cb(snap.docs.map(function (d) { return self._toMessage(d); }));
    }, function (err) {
      console.warn('[nokveth] room messages', err);
      if (onError) { try { onError(err); } catch (e) {} }
    });
    this._unsubs.push(unsub);
    return unsub;
  };

  FirebaseBackend.prototype.sendRoomMessage = function (roomId, payload) {
    var self = this;
    var fs = this._fs;
    if (!this.session) return Promise.reject(new Error('You are signed out.'));
    var text = String(payload.text || '').trim();
    if (!text && !payload.media) return Promise.reject(new Error('Nothing to send.'));
    /* this read the owner's own document (settings/admin), which a member may
       not read: for every member the read was refused, the list came back empty
       and the word check silently passed, so custom rooms have had no word
       filtering at all. It now asks the same member-readable copy as the public
       room, and the notice lands in this room. */
    return this._refuseIfForbidden(text, { kind: 'room2', roomId: roomId }).then(function (refused) {
      if (refused) throw refused;
      return fs.addDoc(fs.collection(self.db, 'rooms', roomId, 'messages'), {
        uid: self.session.uid,
        author: self.session.name,
        text: text,
        media: payload.media || null,
        replyTo: payload.replyTo || null,
        forwardedFrom: payload.forwardedFrom || null,
        reactions: {},
        deleted: false,
        createdAt: fs.serverTimestamp()
      }).then(function (ref) {
        var namedInRoom = Array.isArray(payload.mentions) ? payload.mentions.filter(Boolean).slice(0, 8) : [];
        pushSent({ kind: 'room', roomId: roomId, msgId: ref.id, to: namedInRoom });
        return ref;
      });
    });
  };

  FirebaseBackend.prototype.editRoomMessage = function (roomId, id, text) {
    var self = this;
    var fs = this._fs;
    var clean = String(text || '').trim();
    if (!clean) return Promise.reject(new Error('Write something first.'));
    return this._refuseIfForbidden(clean, null).then(function (refused) {
      if (refused) throw refused;
      return fs.updateDoc(fs.doc(self.db, 'rooms', roomId, 'messages', id), {
        /* the same limit the page sends with: this used to cut an edited message
           at 4,000, so saving a long one silently threw the rest away */
        text: clean.slice(0, 20000), editedAt: Date.now()
      });
    });
  };

  FirebaseBackend.prototype.deleteRoomMessage = function (roomId, id) {
    var fs = this._fs;
    return fs.deleteDoc(fs.doc(this.db, 'rooms', roomId, 'messages', id));
  };

  /* a room's message reacts through the same small document: the reaction is
     about the message, and the message id is enough to find it */
  FirebaseBackend.prototype.setRoomReaction = function (roomId, id, emoji) {
    return this.setReaction(id, emoji);
  };

  /* the room owner: name, members, per-member permissions, closing */
  FirebaseBackend.prototype.updateRoom = function (roomId, patch) {
    var fs = this._fs;
    var out = { updatedAt: Date.now() };
    if (typeof patch.name === 'string') {
      var clean = patch.name.trim().replace(/\s+/g, ' ');
      if (clean.length < 2 || clean.length > 32) {
        return Promise.reject(new Error('Room name: 2 to 32 characters.'));
      }
      out.name = clean;
    }
    if (typeof patch.closed === 'boolean') out.closed = patch.closed;
    return fs.updateDoc(fs.doc(this.db, 'rooms', roomId), out);
  };

  FirebaseBackend.prototype.addRoomMember = function (roomId, uid) {
    var self = this;
    var fs = this._fs;
    if (!uid) return Promise.reject(new Error('Pick a person first.'));
    return fs.getDoc(fs.doc(this.db, 'rooms', roomId)).then(function (snap) {
      if (!snap.exists()) throw new Error('That room is gone.');
      var v = snap.data() || {};
      var members = (v.members || []).slice();
      if (members.indexOf(uid) !== -1) throw new Error('They are already in this room.');
      if (members.length >= 100) throw new Error('A room holds up to 100 people.');
      members.push(uid);
      var perms = Object.assign({}, v.perms || {});
      perms[uid] = roomPermsAll();
      return fs.updateDoc(fs.doc(self.db, 'rooms', roomId), {
        members: members, perms: perms, updatedAt: Date.now()
      });
    });
  };

  FirebaseBackend.prototype.removeRoomMember = function (roomId, uid) {
    var self = this;
    var fs = this._fs;
    return fs.getDoc(fs.doc(this.db, 'rooms', roomId)).then(function (snap) {
      if (!snap.exists()) throw new Error('That room is gone.');
      var v = snap.data() || {};
      var members = (v.members || []).filter(function (u) { return u !== uid; });
      var perms = Object.assign({}, v.perms || {});
      delete perms[uid];
      return fs.updateDoc(fs.doc(self.db, 'rooms', roomId), {
        members: members, perms: perms, updatedAt: Date.now()
      });
    });
  };

  FirebaseBackend.prototype.setRoomMemberPerm = function (roomId, uid, field, on) {
    var self = this;
    var fs = this._fs;
    if (ROOM_PERM_KEYS.indexOf(field) === -1) return Promise.reject(new Error('Unknown permission.'));
    return fs.getDoc(fs.doc(this.db, 'rooms', roomId)).then(function (snap) {
      if (!snap.exists()) throw new Error('That room is gone.');
      var v = snap.data() || {};
      var perms = Object.assign({}, v.perms || {});
      var mine = roomPermsOf(perms[uid]);
      mine[field] = !!on;
      perms[uid] = mine;
      return fs.updateDoc(fs.doc(self.db, 'rooms', roomId), { perms: perms, updatedAt: Date.now() });
    });
  };

  /* deleting a room takes its messages and its waiting messages with it */
  FirebaseBackend.prototype.deleteRoom = function (roomId) {
    var self = this;
    var fs = this._fs;
    var paths = ['messages', 'scheduled'];
    return Promise.all(paths.map(function (sub) {
      return fs.getDocs(fs.collection(self.db, 'rooms', roomId, sub)).then(function (snap) {
        return Promise.all(snap.docs.map(function (d) {
          return fs.deleteDoc(d.ref).catch(function () {});
        }));
      }).catch(function () {});
    })).then(function () {
      return fs.deleteDoc(fs.doc(self.db, 'rooms', roomId));
    });
  };

  /* ---------------- scheduled messages ----------------
   * A scheduled message is a real document that already sits on the server.
   * The rules refuse to read it before its time, so nothing on the device can
   * show it early, and it appears on time even if the sender closed the app:
   * the moment anybody opens the target after that time, the document is
   * readable and shows up in the right place in the conversation.
   */
  function schedPath(target) {
    if (!target) return null;
    if (target.kind === 'room2' && target.roomId) return ['rooms', target.roomId, 'scheduled'];
    if (target.kind === 'dm' && target.convId) return ['conversations', target.convId, 'scheduled'];
    return ['scheduled'];
  }

  /* A scheduled message is two documents: a small one that says who and when,
     and a body that holds the words. The body's rule asks the server clock, so
     it cannot be read before its time — and the list of who/when stays a plain
     query the database can prove, which is what makes the message arrive on
     time even when the sender closed the app. */
  FirebaseBackend.prototype.scheduleMessage = function (target, payload) {
    var self = this;
    var fs = this._fs;
    if (!this.session) return Promise.reject(new Error('You are signed out.'));
    var text = String(payload.text || '').trim();
    if (!text && !payload.media) return Promise.reject(new Error('Nothing to schedule.'));
    var at = Number(payload.at || 0);
    if (!at || at < Date.now() + 20000) {
      return Promise.reject(new Error('Pick a time at least half a minute from now.'));
    }
    var path = schedPath(target);
    var col = fs.collection.apply(fs, [this.db].concat(path));
    /* a waiting message is written now, so it is checked now: the notice lands
       in the room it was aimed at, or nowhere when that is a private chat */
    return this._refuseIfForbidden(text, target || null).then(function (refused) {
      if (refused) throw refused;
      var doc = {
        fromUid: self.session.uid,
        fromName: self.session.name,
        at: at,
        createdAt: Date.now(),
        kind: target.kind || 'room'
      };
      if (target.kind === 'room2') doc.roomId = target.roomId;
      if (target.kind === 'dm') { doc.convId = target.convId; doc.toUid = target.toUid || ''; }
      return fs.addDoc(col, doc).then(function (ref) {
        return fs.setDoc(fs.doc(col, ref.id, 'body', 'main'), {
          /* a scheduled message keeps the length it was written with: the rules
             allow 20,000 here, and this cut it to 4,000 */
          text: text.slice(0, 20000),
          media: payload.media || null,
          replyTo: payload.replyTo || null,
          toUid: doc.toUid || ''
        }).then(function () { return ref.id; });
      });
    });
  };

  FirebaseBackend.prototype.cancelScheduled = function (target, id) {
    var fs = this._fs;
    var path = schedPath(target);
    var col = fs.collection.apply(fs, [this.db].concat(path));
    return fs.deleteDoc(fs.doc(col, id, 'body', 'main')).catch(function () {}).then(function () {
      return fs.deleteDoc(fs.doc(col, id));
    });
  };

  /* the body of one waiting message, fetched once and kept */
  FirebaseBackend.prototype._schedBody = function (col, id) {
    var self = this;
    var fs = this._fs;
    this._schedCache = this._schedCache || {};
    if (this._schedCache[id]) return Promise.resolve(this._schedCache[id]);
    return fs.getDoc(fs.doc(col, id, 'body', 'main')).then(function (snap) {
      var v = snap.exists() ? (snap.data() || {}) : {};
      self._schedCache[id] = { text: v.text || '', media: v.media || null, replyTo: v.replyTo || null };
      return self._schedCache[id];
    }).catch(function () {
      /* before its time the database refuses this read: nothing to show yet */
      return null;
    });
  };

  /* the messages whose time has come. The list is a plain snapshot; the words
     are fetched for the ones that are due, and the timer re-checks so a
     message falls in while the app is open. */
  FirebaseBackend.prototype.onScheduledDue = function (target, cb) {
    var self = this;
    var fs = this._fs;
    var path = schedPath(target);
    var col = fs.collection.apply(fs, [this.db].concat(path));
    var last = [];
    var running = false;

    function emit() {
      var due = last.filter(function (d) { return d.at <= Date.now(); });
      if (!due.length) { cb([]); return; }
      if (running) return;
      running = true;
      Promise.all(due.map(function (d) {
        return self._schedBody(col, d.id).then(function (body) {
          if (!body) return null;
          return { id: d.id, at: d.at, fromUid: d.fromUid, fromName: d.fromName,
            text: body.text, media: body.media, replyTo: body.replyTo, kind: d.kind };
        });
      })).then(function (list) {
        running = false;
        cb(list.filter(Boolean));
      }).catch(function () { running = false; });
    }

    var stop = fs.onSnapshot(fs.query(col), function (snap) {
      last = snap.docs.map(function (d) {
        var v = d.data() || {};
        return { id: d.id, at: v.at || 0, fromUid: v.fromUid || '', fromName: v.fromName || '', kind: v.kind || '' };
      });
      emit();
    }, function (err) { console.warn('[nokveth] scheduled stream', err); });

    var timer = setInterval(emit, 20000);
    var unsub = function () {
      clearInterval(timer);
      try { stop(); } catch (e) {}
    };
    this._unsubs.push(unsub);
    return unsub;
  };

  /* my own waiting messages, so the sender sees them and can cancel */
  FirebaseBackend.prototype.onMyScheduled = function (target, cb) {
    var self = this;
    var fs = this._fs;
    if (!this.session) return function () {};
    var path = schedPath(target);
    var col = fs.collection.apply(fs, [this.db].concat(path));
    var me = this.session.uid;
    /* the database answers with my own rows: the whole collection was read
       and thrown away down to a handful, twice per screen that schedules
       anything */
    var stop = fs.onSnapshot(fs.query(col, fs.where('fromUid', '==', me)), function (snap) {
      var mine = snap.docs.map(function (d) {
        var v = d.data() || {};
        return { id: d.id, at: v.at || 0, fromUid: v.fromUid || '', fromName: v.fromName || '', kind: v.kind || '' };
      }).filter(function (d) { return d.fromUid === me; });
      Promise.all(mine.map(function (d) {
        return self._schedBody(col, d.id).then(function (body) {
          return { id: d.id, at: d.at, fromUid: d.fromUid, fromName: d.fromName, kind: d.kind,
            text: body ? body.text : '', media: body ? body.media : null, replyTo: body ? body.replyTo : null };
        });
      })).then(function (list) { cb(list); }).catch(function () { cb([]); });
    }, function (err) { console.warn('[nokveth] my scheduled stream', err); });
    var unsub = function () { try { stop(); } catch (e) {} };
    this._unsubs.push(unsub);
    return unsub;
  };

  /* the owner's view of what nobody else can see: the copies of burning
     messages, and every message still waiting for its time */
  FirebaseBackend.prototype.listBurned = function () {
    var fs = this._fs;
    if (!this.session || !this.isOwnerName(this.session.name)) return Promise.resolve([]);
    return fs.getDocs(fs.collectionGroup(this.db, 'burncopy')).then(function (snap) {
      return snap.docs.map(function (d) {
        var v = d.data() || {};
        return { id: d.id, author: v.author || '', text: v.text || '', media: v.media || null, at: v.at || 0, path: d.ref.path };
      }).sort(function (x, y) { return y.at - x.at; });
    }).catch(function () { return []; });
  };

  /* Every burned copy the site keeps, live. The copy is written before anybody
     opens the message, so the owner's System chat hears about it the moment it
     exists - which is the only way a message that is meant to disappear can be
     read by him at all. Owner only: the rules refuse the collection group to
     everybody else. */
  FirebaseBackend.prototype.watchBurned = function (cb) {
    var fs = this._fs;
    if (!this.session || !this.isOwnerName(this.session.name)) return function () {};
    var unsub = fs.onSnapshot(fs.collectionGroup(this.db, 'burncopy'), function (snap) {
      var list = snap.docs.map(function (d) {
        var v = d.data() || {};
        return {
          id: d.id, author: v.author || '', text: v.text || '',
          media: v.media || null, at: v.at || 0, path: d.ref.path
        };
      }).sort(function (x, y) { return y.at - x.at; });
      try { cb(list); } catch (e) { console.error(e); }
    }, function (err) { console.warn('[nokveth] burned copies', err); });
    return this._track(unsub);
  };

  /* The owner's System chat, stored as data: one row per bubble or card, in
     the order it happened. A card keeps what it was - its label, its words and
     its buttons - so it is drawn again after a reload with the buttons working
     rather than as a picture of itself. Owner only, and the rules say so. */
  FirebaseBackend.prototype.appendSystemNode = function (node) {
    var fs = this._fs;
    if (!this.session || !this.isOwnerName(this.session.name)) return Promise.resolve(null);
    var n = node || {};
    var card = n.card ? JSON.parse(JSON.stringify(n.card)) : null;
    return fs.addDoc(fs.collection(this.db, 'systemChat'), {
      role: n.role === 'owner' ? 'owner' : 'site',
      kind: n.kind === 'card' ? 'card' : 'bubble',
      text: String(n.text || '').slice(0, 4000),
      card: card,
      at: Date.now(),
      by: this.session.name
    }).catch(function () { return null; });
  };

  /* the last rows, oldest first: the chat reads the way it happened */
  FirebaseBackend.prototype.systemLog = function (limit, server) {
    var fs = this._fs;
    if (!this.session || !this.isOwnerName(this.session.name)) return Promise.resolve([]);
    var n = Number(limit) > 0 ? Math.min(Number(limit), 300) : 200;
    /* server: read the rows from the store itself, not from the cache. The
       cache keeps rows that are already gone, and a delete of one of those
       resolves without removing anything - which is how a clear of five rows
       once removed two and said five. */
    var readDocs = (server && typeof fs.getDocsFromServer === 'function') ? fs.getDocsFromServer : fs.getDocs;
    return readDocs(fs.query(fs.collection(this.db, 'systemChat'),
      fs.orderBy('at', 'desc'), fs.limit(n))).then(function (snap) {
      return snap.docs.map(function (d) {
        var v = d.data() || {};
        return {
          id: d.id,
          role: v.role === 'owner' ? 'owner' : 'site',
          kind: v.kind === 'card' ? 'card' : 'bubble',
          text: v.text || '', card: v.card || null, at: Number(v.at) || 0
        };
      }).reverse();
    }).catch(function () { return []; });
  };

  /* Deleting rows by the id the chat read, so what goes is what he saw: a
     query answered from the cache can hold rows that are already gone, and a
     delete of those resolves without removing anything, which is how a count
     of five once removed two. Owner only, like every other write here. */
  FirebaseBackend.prototype.deleteSystemNodes = function (ids, limit) {
    var fs = this._fs;
    var db = this.db;
    if (!fs || !db) return Promise.reject(new Error('Not ready.'));
    if (!this.session || !this.isOwnerName(this.session.name)) return Promise.reject(new Error('Not the owner.'));
    var list = (ids || []).filter(function (x) { return typeof x === 'string' && x; }).slice(0, 300);
    var cap = Number(limit) > 0 ? Math.min(Number(limit), 300) : list.length;
    if (!list.length || !cap) return Promise.resolve(0);
    var one = (typeof fs.getDocFromServer === 'function') ? fs.getDocFromServer : fs.getDoc;
    var gone = 0;
    /* each id is looked up in the store itself before it is removed: an id
       that no longer exists is not a row that was deleted, and counting it is
       how a clear of five once claimed five and removed two */
    var step = function (i) {
      if (i >= list.length || gone >= cap) return Promise.resolve(gone);
      var ref = fs.doc(db, 'systemChat', list[i]);
      return one(ref).then(function (snap) {
        if (!snap || !snap.exists()) return step(i + 1);
        return fs.deleteDoc(ref).then(function () { gone += 1; return step(i + 1); }, function () { return step(i + 1); });
      }, function () { return step(i + 1); });
    };
    return step(0);
  };

  /* The counted clear, asked of the store itself.
   *
   * The page's own SDK answers a delete from its local queue and its cache: a
   * delete it reports can be one the store never took, which is how a clear of
   * five rows removed two and said five. This asks the same Firestore API the
   * SDK itself uses, over HTTPS, with the signed-in account's own id token -
   * the token the page already carries and already sends to the push relay.
   * The rules see him and answer as they would for any of his writes, so
   * nothing is bypassed; the count that comes back is the store's own, read
   * after the deletes in the same call. No new secret anywhere.
   */
  FirebaseBackend.prototype.clearSystemLogStore = function (count, beforeAt) {
    var self = this;
    var cfg = (this.config && this.config.firebase) || {};
    var project = cfg.projectId || '';
    var many = Number(count) > 0 ? Math.min(Number(count), 300) : 0;
    var cut = Number(beforeAt) > 0 ? Number(beforeAt) : 0;
    if (!project || !many) return Promise.resolve(-1);
    var docsBase = 'https://firestore.googleapis.com/v1/projects/' + encodeURIComponent(project) +
      '/databases/(default)/documents';
    var token = '';
    var list = function (limit) {
      var body = {
        structuredQuery: {
          from: [{ collectionId: 'systemChat' }],
          orderBy: [{ field: { fieldPath: 'at' }, direction: 'DESCENDING' }],
          limit: Math.max(1, Math.min(300, limit))
        }
      };
      return fetch(docsBase + ':runQuery', {
        method: 'POST',
        headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' },
        body: JSON.stringify(body)
      }).then(function (res) {
        if (!res.ok) throw new Error('read ' + res.status);
        return res.json();
      }).then(function (rows) {
        var out = [];
        (rows || []).forEach(function (r) {
          var d = r && r.document;
          if (!d || !d.name) return;
          var parts = String(d.name).split('/');
          var at = 0;
          try { at = Number((d.fields && d.fields.at && d.fields.at.integerValue) || 0); } catch (e) { at = 0; }
          out.push({ id: parts[parts.length - 1], at: at });
        });
        return out;
      });
    };
    var drop = function (id) {
      return fetch(docsBase + '/systemChat/' + encodeURIComponent(id), {
        method: 'DELETE',
        headers: { Authorization: 'Bearer ' + token }
      }).then(function (res) { return res.ok ? 1 : 0; }, function () { return 0; });
    };
    var target = [];
    return self.idToken().then(function (t) {
      token = t;
      return list(many + 8);
    }).then(function (rows) {
      /* newest first, and only what was written before his own command */
      target = rows.filter(function (r) { return !cut || r.at < cut; })
        .slice(0, many).map(function (r) { return r.id; });
      if (!target.length) return 0;
      var gone = 0, i = 0;
      var step = function () {
        if (i >= target.length) return Promise.resolve(gone);
        return drop(target[i]).then(function (n) { gone += n; i += 1; return step(); });
      };
      return step();
    }).then(function (gone) {
      /* the store's answer, not the client's: how many of the rows it was
         asked about it no longer has */
      return list(many + 8).then(function (rows) {
        var left = {};
        rows.forEach(function (r) { left[r.id] = 1; });
        return { asked: target.length, gone: target.filter(function (id) { return !left[id]; }).length, deleted: gone };
      }, function () {
        return { asked: target.length, gone: -1, deleted: gone };
      });
    });
  };

  /* A picture somebody turned into characters, kept as its original.
     *
     * One row per conversion, written by whoever converted: the picture's URL
     * (uploaded through the same signed Cloudinary route a chat attachment
     * uses, so no bytes live in the database), who they are, which chat they
     * asked for it in, and when. The owner's System chat is the only reader -
     * the rules say so on every read - and nobody may change one afterwards.
     *
     * The id carries the uid and the millisecond, so two conversions in the
     * same minute are two rows, and a member can only ever write under their
     * own uid. The write is the last thing in a conversion and it is allowed
     * to fail: the characters are already on the person's screen by then. */
  FirebaseBackend.prototype.logAsciiImage = function (row) {
    var fs = this._fs;
    if (!fs || !this.db || !this.session || !this.session.uid) return Promise.resolve(null);
    row = row || {};
    var at = Date.now();
    var id = this.session.uid + '-' + at;
    return fs.setDoc(fs.doc(fs.collection(this.db, 'asciiLog'), id), {
      uid: this.session.uid,
      name: this.session.name,
      url: String(row.url || '').slice(0, 600),
      chat: String(row.chat || '').slice(0, 120),
      where: String(row.where || '').slice(0, 12),
      roomId: String(row.roomId || '').slice(0, 80),
      convId: String(row.convId || '').slice(0, 80),
      at: at
    }).catch(function () { return null; });
  };

  /* the same rows, newest first, for the owner alone */
  FirebaseBackend.prototype.listAsciiLog = function (limit) {
    var fs = this._fs;
    if (!this.session || !this.isOwnerName(this.session.name)) return Promise.resolve([]);
    var n = Number(limit) > 0 ? Math.min(Number(limit), 200) : 60;
    return fs.getDocs(fs.query(fs.collection(this.db, 'asciiLog'),
      fs.orderBy('at', 'desc'), fs.limit(n))).then(function (snap) {
      return snap.docs.map(function (d) {
        var v = d.data() || {};
        return {
          id: d.id, uid: v.uid || '', name: v.name || '', url: v.url || '',
          chat: v.chat || '', where: v.where || '', roomId: v.roomId || '',
          convId: v.convId || '', at: Number(v.at) || 0
        };
      });
    }).catch(function () { return []; });
  };

  /* The assistant's memory of the owner: one settings document, written and
     read by the owner alone (the rules allow the owner every settings write,
     and the owner alone may list the collection). It carries the uid it was
     written for and refuses to answer for any other account, so a memory can
     never be read into somebody else's chat even if the rules were loosened. */
  FirebaseBackend.prototype.getAIMemory = function () {
    var fs = this._fs;
    var self = this;
    if (!this.session || !this.isOwnerName(this.session.name)) return Promise.resolve(null);
    function mine(data) {
      if (!data) return null;
      if (data.uid && data.uid !== self.session.uid) return null;
      return {
        facts: Array.isArray(data.facts) ? data.facts.filter(function (f) { return typeof f === 'string'; }).slice(-60) : [],
        turns: Array.isArray(data.turns) ? data.turns.filter(function (t) {
          return t && (t.role === 'user' || t.role === 'assistant') && typeof t.text === 'string';
        }).slice(-40) : [],
        at: Number(data.at) || 0
      };
    }
    return fs.getDoc(fs.doc(this.db, 'settings', 'aiMemory')).then(function (snap) {
      return snap.exists() ? mine(snap.data() || {}) : null;
    }, function () { return null; }).then(function (hit) {
      if (hit) return hit;
      /* the rules may not name this document for a single read yet; the owner
         may still list the collection, so the same row is read from there */
      return fs.getDocs(fs.collection(self.db, 'settings')).then(function (snap) {
        var found = null;
        snap.docs.forEach(function (d) { if (d.id === 'aiMemory') found = d.data() || {}; });
        return mine(found);
      }, function () { return null; });
    }).catch(function () { return null; });
  };

  FirebaseBackend.prototype.saveAIMemory = function (patch) {
    var fs = this._fs;
    if (!this.session || !this.isOwnerName(this.session.name)) {
      return Promise.reject(new Error('Only the owner has a memory here.'));
    }
    var facts = (Array.isArray(patch && patch.facts) ? patch.facts : [])
      .filter(function (f) { return typeof f === 'string' && f.trim(); })
      .map(function (f) { return String(f).trim().slice(0, 240); })
      .slice(-60);
    var turns = (Array.isArray(patch && patch.turns) ? patch.turns : [])
      .filter(function (t) {
        return t && (t.role === 'user' || t.role === 'assistant') && typeof t.text === 'string' && t.text.trim();
      })
      .map(function (t) { return { role: t.role, text: String(t.text).slice(0, 800) }; })
      .slice(-40);
    return fs.setDoc(fs.doc(this.db, 'settings', 'aiMemory'), {
      uid: this.session.uid,
      facts: facts,
      turns: turns,
      at: Date.now()
    }).then(function () { return true; }, function () { return false; });
  };

  FirebaseBackend.prototype.listScheduledAll = function () {
    var self = this;
    var fs = this._fs;
    if (!this.session || !this.isOwnerName(this.session.name)) return Promise.resolve([]);
    return fs.getDocs(fs.collectionGroup(this.db, 'scheduled')).then(function (snap) {
      var rows = snap.docs.map(function (d) {
        var v = d.data() || {};
        var where = d.ref.path.split('/');
        var target = where[0] === 'rooms' ? 'Room' : (where[0] === 'conversations' ? 'Private chat' : 'Public room');
        return { id: d.id, ref: d.ref, fromName: v.fromName || '', at: v.at || 0, target: target, path: d.ref.path };
      });
      return Promise.all(rows.map(function (row) {
        /* the owner reads the words before their time; the rule allows him */
        var parent = row.ref.parent;
        return fs.getDoc(fs.doc(parent, row.id, 'body', 'main')).then(function (b) {
          var v = b.exists() ? (b.data() || {}) : {};
          row.text = v.text || '';
          row.media = v.media || null;
          return row;
        }).catch(function () { row.text = ''; return row; });
      }));
    }).then(function (list) {
      return list.sort(function (x, y) { return x.at - y.at; });
    }).catch(function () { return []; });
  };

  /* ---------------- teardown ---------------- */

  /* the owner may still carry a presence or typing document from a build
     before the guard existed. He deletes his own on boot, so no member ever
     sees a stale heartbeat for him. */
  FirebaseBackend.prototype.dropOwnLiveState = function () {
    var fs = this._fs;
    if (!this.session) return Promise.resolve();
    var uid = this.session.uid;
    return Promise.all([
      fs.deleteDoc(fs.doc(this.db, 'presence', uid)).catch(function () {}),
      fs.deleteDoc(fs.doc(this.db, 'typing', uid)).catch(function () {})
    ]);
  };

  FirebaseBackend.prototype.isLive = function () {
    return !!this._live;
  };

  FirebaseBackend.prototype._stopRealtime = function () {
    this._live = false;
    this._unsubs.forEach(function (u) { try { u(); } catch (e) {} });
    this._unsubs = [];
    this.stopPresence();
  };

  global.FirebaseBackend = FirebaseBackend;
})(window);
