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

  function FirebaseBackend(config) {
    this.config = config || {};
    this.mode = 'firebase';
    this.room = (this.config.room && this.config.room.name) || 'general';
    this.ownerName = (this.config.room && this.config.room.ownerName) || 'Nokveth';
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
    burn: false, contactOwner: false, pro: false
  };
  var PERM_NAMES = Object.keys(PERM_DEFAULTS);
  function permsOf(raw, isOwner) {
    var out = {};
    PERM_NAMES.forEach(function (k) {
      out[k] = isOwner ? true : (raw && typeof raw[k] === 'boolean' ? raw[k] : PERM_DEFAULTS[k]);
    });
    return out;
  }

  var OWNER_COLOUR = '#e11d2e';
  var MEMBER_COLOURS = [
    '#2563eb', '#0ea5e9', '#06b6d4', '#14b8a6', '#10b981', '#22c55e',
    '#84cc16', '#eab308', '#f59e0b', '#f97316', '#a855f7', '#8b5cf6',
    '#d946ef', '#78716c', '#64748b'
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
    return String(name || '').trim().toLowerCase();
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

  /* ---------------- auth ---------------- */

  /* accounts/<uid> is the profile. nameClaims/<nameKey> reserves a name and can
     only ever be created once. Both documents are immutable, so nobody can
     rename themselves into the owner account later. The owner is simply the
     account whose profile says name == "Nokveth" — the rules read that
     document themselves, so no UID ever has to be pasted anywhere. */

  FirebaseBackend.prototype._accountRef = function (uid) {
    return this._fs.doc(this.db, 'accounts', uid);
  };

  FirebaseBackend.prototype.ownerColour = OWNER_COLOUR;
  FirebaseBackend.prototype.colours = MEMBER_COLOURS;

  FirebaseBackend.prototype._colourRef = function (colour) {
    return this._fs.doc(this.db, 'colourClaims', colourKeyOf(colour));
  };

  FirebaseBackend.prototype.listColours = function () {
    return this._fs.getDocs(this._fs.collection(this.db, 'colourClaims'))
      .then(function (snap) {
        return snap.docs.map(function (d) {
          var v = d.data();
          return { key: d.id, colour: v.colour || ('#' + d.id), uid: v.uid || '', name: v.name || '' };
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
      return self._fs.setDoc(self._colourRef(colour), {
        colour: colour,
        colourKey: colourKeyOf(colour),
        uid: uid,
        name: name,
        createdAt: Date.now()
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
    var ref = this._colourRef(colour);
    return this._fs.getDoc(ref).then(function (snap) {
      if (snap.exists()) {
        if (snap.data().uid === self.session.uid) return null;
        throw new Error('That colour is already taken.');
      }
      return self._fs.setDoc(ref, {
        colour: String(colour).toLowerCase(),
        colourKey: colourKeyOf(colour),
        uid: self.session.uid,
        name: self.session.name,
        createdAt: Date.now()
      });
    });
  };

  FirebaseBackend.prototype.releaseColour = function (colour) {
    if (!colour) return Promise.resolve();
    return this._fs.deleteDoc(this._colourRef(colour)).catch(function () {});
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
    var previous = this.session.colour || '';
    return this.claimColour(next).then(function () {
      return self._fs.updateDoc(self._accountRef(self.session.uid), {
        colour: next,
        colourKey: colourKeyOf(next)
      });
    }).then(function () {
      self.session.colour = next;
      if (previous && previous !== next) return self.releaseColour(previous);
    }).then(function () { return next; });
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
    return this._fs.doc(this.db, 'nameClaims', nameKey(name));
  };

  FirebaseBackend.prototype.hasOwner = function () {
    return this._fs.getDoc(this._claimRef(this.ownerName))
      .then(function (snap) { return snap.exists(); })
      .catch(function () { return false; });
  };

  function accountRow(d, ownerName) {
    var v = d.data();
    /* who the owner is comes from the reserved name, never from a stored flag:
       the account document carries no admin field and no address at all */
    var admin = nameKey(v.name || d.id) === nameKey(ownerName);
    return { name: v.name || d.id, admin: admin, uid: v.uid || d.id, photoURL: v.photoURL || '',
      colour: v.colour || '', perms: permsOf(v.perms, admin),
      callsEnabled: permsOf(v.perms, admin).calls,
      dmEnabled: permsOf(v.perms, admin)['private'],
      whisperEnabled: permsOf(v.perms, admin).whisper,
      createdAt: v.createdAt || 0 };
  }

  FirebaseBackend.prototype.listAccounts = function () {
    var owner = this.ownerName;
    return this._fs.getDocs(this._fs.collection(this.db, 'accounts'))
      .then(function (snap) {
        return snap.docs.map(function (d) { return accountRow(d, owner); });
      });
  };

  /* the members list is live: a new account shows up for everyone without a
     reload. One listener, dropped with the rest on sign-out. */
  FirebaseBackend.prototype.onAccounts = function (cb) {
    var fs = this._fs;
    var owner = this.ownerName;
    var unsub = fs.onSnapshot(fs.collection(this.db, 'accounts'), function (snap) {
      try { cb(snap.docs.map(function (d) { return accountRow(d, owner); })); } catch (e) { console.error(e); }
    }, function (err) { console.warn('[nokveth] accounts stream', err); });
    this._unsubs.push(unsub);
    return unsub;
  };

  FirebaseBackend.prototype._afterAuth = function (user, name, admin, colour, perms) {
    this.session = {
      name: name,
      admin: !!admin,
      /* the owner always may do everything; everybody else by permission */
      perms: permsOf(perms, !!admin),
      callsEnabled: permsOf(perms, !!admin).calls,
      dmEnabled: permsOf(perms, !!admin)['private'],
      whisperEnabled: permsOf(perms, !!admin).whisper,
      colour: colour || '',
      uid: user.uid,
      token: user.uid,
      deviceId: user.uid
    };
    return this.session;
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
    if (!/^[\p{L}\p{N} ._-]{2,24}$/u.test(clean)) {
      return Promise.reject(new Error('Use 2–24 characters: letters, numbers, spaces, . _ -'));
    }
    if (String(password || '').length < 6) {
      return Promise.reject(new Error('Password must be at least 6 characters.'));
    }
    var cred = null;
    return this._fs.getDoc(this._claimRef(clean)).then(function (snap) {
      if (snap.exists()) throw new Error('That name is already taken.');
      return self._authMod.createUserWithEmailAndPassword(self.auth, emailFor(clean), password);
    }).then(function (c) {
      cred = c;
      /* 1. reserve the name: a document can be created once and never replaced */
      return self._fs.setDoc(self._claimRef(clean), {
        name: clean,
        nameKey: nameKey(clean),
        uid: cred.user.uid,
        createdAt: Date.now()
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
        perms: permsOf(null, !!isOwner),
        callsEnabled: !!isOwner,
        dmEnabled: !!isOwner,
        whisperEnabled: !!isOwner,
        createdAt: Date.now()
      };
      if (colour) {
        account.colour = colour;
        account.colourKey = colourKeyOf(colour);
      }
      return self._fs.setDoc(self._accountRef(cred.user.uid), account);
    }).then(function () {
      return self._afterAuth(cred.user, clean, isOwner, self._colour || '', null);
    }).catch(function (err) {
      if (cred) {
        if (self._colour) self._fs.deleteDoc(self._colourRef(self._colour)).catch(function () {});
        self._fs.deleteDoc(self._accountRef(cred.user.uid)).catch(function () {});
        self._fs.deleteDoc(self._claimRef(clean)).catch(function () {});
        self._authMod.deleteUser(cred.user).catch(function () {});
      }
      throw err;
    });
  };

  FirebaseBackend.prototype.signIn = function (name, password) {
    var self = this;
    return this._fs.getDoc(this._claimRef(name)).then(function (snap) {
      /* one answer for a name that does not exist and a password that is
         wrong, so the form cannot be used to find out which names are taken */
      if (!snap.exists()) throw new Error('Wrong name or password.');
      var claim = snap.data();
      return self._authMod.signInWithEmailAndPassword(self.auth, claim.email || emailFor(claim.name), password)
        .catch(function () { throw new Error('Wrong name or password.'); })
        .then(function (cred) {
          return self._fs.getDoc(self._accountRef(cred.user.uid)).then(function (profile) {
            /* a profile that is gone means the owner removed this account */
            if (!profile.exists()) {
              return self._authMod.signOut(self.auth).then(function () {
                throw new Error('This account has been removed.');
              });
            }
            var data = profile.data();
            var name = data.name || claim.name;
            return self._afterAuth(cred.user, name, self.isOwnerName(name), data.colour, data.perms);
          });
        });
    });
  };

  FirebaseBackend.prototype.restore = function () {
    var self = this;
    return new Promise(function (resolve) {
      var stop = self._authMod.onAuthStateChanged(self.auth, function (user) {
        stop();
        if (!user) return resolve(null);
        self._fs.getDoc(self._accountRef(user.uid)).then(function (snap) {
          if (!snap.exists()) return resolve(null);
          var v = snap.data();
          resolve(self._afterAuth(user, v.name, self.isOwnerName(v.name), v.colour, v.perms));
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
    return fs.updateDoc(fs.doc(this.db, 'accounts', uid), patch);
  };

  FirebaseBackend.prototype.setCallsEnabled = function (uid, on) {
    return this.setPermission(uid, 'calls', on);
  };

  FirebaseBackend.prototype.permissionNames = function () { return PERM_NAMES.slice(); };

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
      deleted: !!v.deleted
    };
  };

  FirebaseBackend.prototype.loadMessages = function (opts) {
    var self = this;
    opts = opts || {};
    var fs = this._fs;
    var limit = opts.limit || 30;
    var constraints = [fs.orderBy('createdAt'), fs.limitToLast(limit)];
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
    return fs.getDocs(fs.query(fs.collection(this.db, 'messages'), constraints))
      .then(function (snap) {
        var list = snap.docs.map(function (d) { return self._toMessage(d); });
        if (snap.docs.length) {
          self._oldestDoc = snap.docs[0];
          self._newestDoc = snap.docs[snap.docs.length - 1];
        }
        return { messages: list, hasMore: snap.docs.length === limit };
      });
  };

  FirebaseBackend.prototype.subscribeMessages = function (cb) {
    var self = this;
    var fs = this._fs;
    var q = fs.query(fs.collection(this.db, 'messages'), fs.orderBy('createdAt'), fs.limitToLast(30));
    var unsub = fs.onSnapshot(q, function (snap) {
      self._live = true;
      self._latest = snap.docs.map(function (d) { return self._toMessage(d); });
      try { cb(); } catch (e) { console.error(e); }
    }, function (err) { console.warn('[nokveth] message stream error', err); });
    this._unsubs.push(unsub);
  };

  FirebaseBackend.prototype.latestPage = function () {
    return this._latest || [];
  };

  FirebaseBackend.prototype.sendMessage = function (payload) {
    var self = this;
    if (!this.session) return Promise.reject(new Error('You are signed out.'));
    var fs = this._fs;
    return this.getAdmin().then(function (admin) {
      var text = String(payload.text || '').trim();
      if (!text && !payload.media) throw new Error('Nothing to send.');
      var words = (admin.blockedWords || []).filter(Boolean);
      if (text && words.some(function (w) { return text.toLowerCase().indexOf(w.toLowerCase()) !== -1; })) {
        throw new Error('Message blocked: it contains a blocked word.');
      }
      self.setTyping(false);
      var whisper = payload.whisper || null;
      var burn = !!payload.burn;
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
      if (whisper) doc.whisper = { to: whisper.uid, toName: whisper.name || '' };
      if (burn) {
        doc.burn = true;
        doc.burnReaders = Math.max(1, payload.readers | 0);
        doc.burnedBy = {};
      }
      return fs.addDoc(fs.collection(self.db, 'messages'), doc).then(function (ref) {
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

  /* One person opens a burning message: their mark goes on the document, and
     the last person to open it takes the message out of the database for
     good, together with a whisper's secret. */
  FirebaseBackend.prototype.burnMessage = function (id, convId) {
    var self = this;
    var fs = this._fs;
    if (!this.session) return Promise.resolve({ deleted: false });
    var me = this.session.uid;
    var ref = convId
      ? fs.doc(this.db, 'conversations', convId, 'messages', id)
      : fs.doc(this.db, 'messages', id);
    return fs.runTransaction(this.db, function (tx) {
      return tx.get(ref).then(function (snap) {
        if (!snap.exists()) return { deleted: true };
        var v = snap.data() || {};
        var burned = Object.assign({}, v.burnedBy || {});
        if (burned[me]) return { deleted: false };
        burned[me] = Date.now();
        var all = Object.keys(burned).length >= (v.burnReaders || 1);
        if (all) {
          tx.delete(ref);
          return { deleted: true, whisperTo: (v.whisper || {}).to || '', convId: convId || '' };
        }
        tx.update(ref, { burnedBy: burned });
        return { deleted: false };
      });
    }).then(function (res) {
      if (res && res.deleted && res.whisperTo && !res.convId) {
        fs.deleteDoc(fs.doc(self.db, 'messages', id, 'secret', res.whisperTo)).catch(function () {});
      }
      return res || { deleted: false };
    }).catch(function () { return { deleted: false }; });
  };

  FirebaseBackend.prototype.deleteMessage = function (id) {
    var fs = this._fs;
    return fs.updateDoc(fs.doc(this.db, 'messages', id), { deleted: true, text: '', media: null });
  };

  /* the author may rewrite their own text; the original stays in the
     document's history for the server, and editedAt marks it in the UI */
  FirebaseBackend.prototype.editMessage = function (id, text) {
    var fs = this._fs;
    var clean = String(text == null ? '' : text).trim();
    if (!clean) return Promise.reject(new Error('A message cannot be empty.'));
    if (clean.length > 4000) return Promise.reject(new Error('That message is too long.'));
    return fs.updateDoc(fs.doc(this.db, 'messages', id), { text: clean, editedAt: fs.serverTimestamp() });
  };

  FirebaseBackend.prototype.editDirect = function (convId, id, text) {
    var fs = this._fs;
    var clean = String(text == null ? '' : text).trim();
    if (!clean) return Promise.reject(new Error('A message cannot be empty.'));
    if (clean.length > 4000) return Promise.reject(new Error('That message is too long.'));
    return fs.updateDoc(fs.doc(this.db, 'conversations', convId, 'messages', id),
      { text: clean, editedAt: fs.serverTimestamp() });
  };

  FirebaseBackend.prototype.deleteDirect = function (convId, id) {
    var fs = this._fs;
    return fs.updateDoc(fs.doc(this.db, 'conversations', convId, 'messages', id),
      { deleted: true, text: '', media: null });
  };

  FirebaseBackend.prototype.setReaction = function (id, emoji) {
    var self = this;
    var fs = this._fs;
    var ref = fs.doc(this.db, 'messages', id);
    return fs.runTransaction(this.db, function (tx) {
      return tx.get(ref).then(function (snap) {
        if (!snap.exists()) return;
        var reactions = snap.data().reactions || {};
        var list = (reactions[emoji] || []).slice();
        var me = self.session.uid;
        /* reactors are uids; drop any older entry that stored the name */
        list = list.filter(function (x) { return x !== self.session.name; });
        var at = list.indexOf(me);
        if (at === -1) list.push(me); else list.splice(at, 1);
        if (list.length) reactions[emoji] = list; else delete reactions[emoji];
        tx.update(ref, { reactions: reactions });
      });
    });
  };

  /* One search over everything this account can read: the room (the newest
     500 messages) and every private thread it belongs to (newest 300 each,
     up to 20 threads). Nothing is indexed on the server — the folding and the
     matching happen on the device, so a search costs no writes and works on
     Arabic as typed, with or without hamza, tashkeel or kashida. */
  FirebaseBackend.prototype.searchMessages = function (query) {
    var self = this;
    var fs = this._fs;
    var q = normalizeSearch(query);
    if (!q || !this.session) return Promise.resolve([]);
    var me = this.session.uid;

    function hit(m) {
      if (!m || m.deleted) return false;
      return normalizeSearch(m.text).indexOf(q) !== -1 ||
        normalizeSearch(m.author).indexOf(q) !== -1;
    }

    var room = fs.getDocs(fs.query(fs.collection(this.db, 'messages'),
      fs.orderBy('createdAt'), fs.limitToLast(500)))
      .then(function (snap) {
        return snap.docs.map(function (d) { return self._toMessage(d); })
          .filter(hit)
          .map(function (m) { m.place = 'room'; return m; });
      }).catch(function () { return []; });

    var dms = fs.getDocs(fs.query(fs.collection(this.db, 'conversations'),
      fs.where('members', 'array-contains', me)))
      .then(function (snap) {
        var threads = snap.docs.slice(0, 20).map(function (d) {
          var v = d.data() || {};
          var members = v.members || [];
          var other = members.filter(function (u) { return u !== me; })[0];
          var idx = members.indexOf(other);
          return { id: d.id, uid: other, name: (v.names || [])[idx] || '' };
        });
        return Promise.all(threads.map(function (t) {
          return fs.getDocs(fs.query(fs.collection(self.db, 'conversations', t.id, 'messages'),
            fs.orderBy('createdAt'), fs.limitToLast(300))).then(function (ms) {
              return ms.docs.map(function (d) { return self._toMessage(d); })
                .filter(hit)
                .map(function (m) {
                  m.place = 'dm';
                  m.conv = t.id;
                  m.otherUid = t.uid;
                  m.otherName = t.name;
                  return m;
                });
            }).catch(function () { return []; });
        }));
      }).catch(function () { return []; });

    return Promise.all([room, dms]).then(function (both) {
      var all = both[0].concat.apply([], both[1]);
      all.sort(function (a, b) { return (b.createdAt || 0) - (a.createdAt || 0); });
      return all.slice(0, 40);
    });
  };

  /* ---------------- presence + typing ---------------- */

  FirebaseBackend.prototype.isOwnerName = function (name) {
    return nameKey(name) === nameKey(this.ownerName);
  };

  FirebaseBackend.prototype.startPresence = function () {
    var self = this;
    var fs = this._fs;
    if (!this.session) return;
    var ref = fs.doc(this.db, 'presence', this.session.uid);
    /* the owner never announces himself: no heartbeat, no online entry */
    var beat = function () {
      if (!self.session || self.isOwnerName(self.session.name)) return;
      fs.setDoc(ref, { name: self.session.name, ts: Date.now() }).catch(function () {});
    };
    beat();
    clearInterval(this._heartbeat);
    this._heartbeat = setInterval(beat, 20000);

    this._live = true;
    var unsub = fs.onSnapshot(fs.collection(this.db, 'presence'), function (snap) {
      var now = Date.now(), names = [];
      snap.docs.forEach(function (d) {
        var v = d.data();
        if (!v.name || self.isOwnerName(v.name)) return;
        if (v.ts && now - v.ts < 70000) names.push(v.name);
      });
      var list = Array.from(new Set(names));
      self._presenceListeners.forEach(function (fn) { try { fn(list); } catch (e) {} });
    });
    this._unsubs.push(unsub);
  };

  FirebaseBackend.prototype.stopPresence = function () {
    clearInterval(this._heartbeat);
    clearInterval(this._typingTimer);
    this._typingRaw = [];
    if (this.session) {
      this._fs.deleteDoc(this._fs.doc(this.db, 'presence', this.session.uid)).catch(function () {});
    }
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

  FirebaseBackend.prototype.getAdmin = function () {
    var fs = this._fs;
    return fs.getDoc(fs.doc(this.db, 'settings', 'admin')).then(function (snap) {
      return snap.exists() ? snap.data() : { blockedWords: [], blockedIps: [] };
    }).catch(function () { return { blockedWords: [], blockedIps: [] }; });
  };

  FirebaseBackend.prototype.saveAdmin = function (patch) {
    var self = this;
    var fs = this._fs;
    return fs.setDoc(fs.doc(this.db, 'settings', 'admin'), {
      blockedWords: patch.blockedWords || [],
      blockedIps: patch.blockedIps || []
    }, { merge: true }).then(function () { return self.getAdmin(); });
  };

  /* ---------------- stickers ---------------- */

  FirebaseBackend.prototype.listStickers = function () {
    var fs = this._fs;
    return fs.getDocs(fs.query(fs.collection(this.db, 'stickers'), fs.orderBy('createdAt'))).then(function (snap) {
      return snap.docs.map(function (d) {
        var v = d.data();
        return { id: d.id, name: v.name, url: v.url, shared: !!v.shared, owner: v.owner, uid: v.uid, createdAt: toMillis(v.createdAt) };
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
        shared: !!sticker.shared,
        owner: self.session.name,
        uid: self.session.uid,
        createdAt: Date.now()
      };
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
  FirebaseBackend.prototype.onStickers = function (cb) {
    var self = this;
    var fs = this._fs;
    var unsub = fs.onSnapshot(fs.query(fs.collection(this.db, 'stickers'), fs.orderBy('createdAt')), function (snap) {
      var list = snap.docs.map(function (d) {
        var v = d.data();
        return { id: d.id, name: v.name, url: v.url, shared: !!v.shared, owner: v.owner, uid: v.uid, createdAt: toMillis(v.createdAt) };
      });
      try { cb(list); } catch (e) { console.error(e); }
    }, function (err) { console.warn('[nokveth] sticker stream', err); });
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
    return fs.getDoc(ref).then(function (snap) {
      if (snap.exists()) return id;
      return fs.setDoc(ref, {
        members: [self.session.uid, otherUid],
        names: [self.session.name, otherName || ''],
        createdAt: Date.now(),
        lastAt: Date.now(),
        lastText: '',
        lastAuthor: ''
      }).then(function () { return id; });
    });
  };

  FirebaseBackend.prototype.onConversations = function (cb) {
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
    }, function (err) { console.warn('[nokveth] conversations', err); });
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

  FirebaseBackend.prototype.onDirectMessages = function (convId, cb) {
    var self = this;
    var fs = this._fs;
    var q = fs.query(fs.collection(this.db, 'conversations', convId, 'messages'),
      fs.orderBy('createdAt'), fs.limitToLast(200));
    var unsub = fs.onSnapshot(q, function (snap) {
      cb(snap.docs.map(function (d) { return self._toMessage(d); }));
    }, function (err) { console.warn('[nokveth] dm stream', err); });
    this._unsubs.push(unsub);
    return unsub;
  };

  FirebaseBackend.prototype.sendDirect = function (convId, otherUid, payload) {
    var self = this;
    var fs = this._fs;
    if (!this.session) return Promise.reject(new Error('You are signed out.'));
    var text = String(payload.text || '').trim();
    if (!text && !payload.media) return Promise.reject(new Error('Nothing to send.'));
    var doc = {
      uid: this.session.uid,
      to: otherUid,
      author: this.session.name,
      text: text,
      media: payload.media || null,
      forwardedFrom: payload.forwardedFrom || null,
      createdAt: fs.serverTimestamp(),
      seen: {}
    };
    if (payload.burn) {
      doc.burn = true;
      doc.burnReaders = 2;
      doc.burnedBy = {};
    }
    return fs.addDoc(fs.collection(this.db, 'conversations', convId, 'messages'), doc).then(function (ref) {
      if (doc.burn) {
        fs.setDoc(fs.doc(self.db, 'conversations', convId, 'messages', ref.id, 'burncopy', 'owner'), {
          author: self.session.name,
          text: text,
          media: payload.media || null,
          at: Date.now(),
          forOwner: true
        }).catch(function () {});
      }
      var convRef = fs.doc(self.db, 'conversations', convId);
      return fs.runTransaction(self.db, function (tx) {
        return tx.get(convRef).then(function (snap) {
          if (!snap.exists()) return;
          var v = snap.data() || {};
          var unread = Object.assign({}, v.unread || {});
          unread[otherUid] = (unread[otherUid] || 0) + 1;
          tx.update(convRef, {
            lastAt: Date.now(),
            lastText: text.slice(0, 120) || ('[' + (payload.media ? payload.media.kind : 'message') + ']'),
            lastAuthor: self.session.name,
            unread: unread
          });
        });
      });
    });
  };

  /* opening a thread clears my own counter. It writes only my two entries,
     so the other side's count and read state are untouched. */
  FirebaseBackend.prototype.markConversationRead = function (convId) {
    var self = this;
    var fs = this._fs;
    if (!this.session || !convId) return Promise.resolve();
    /* the owner never leaves a trace: no read state is written for him, so
       the other side cannot tell that he opened a thread */
    if (this.session.admin) return Promise.resolve();
    var me = this.session.uid;
    var ref = fs.doc(this.db, 'conversations', convId);
    return fs.runTransaction(this.db, function (tx) {
      return tx.get(ref).then(function (snap) {
        if (!snap.exists()) return;
        var v = snap.data() || {};
        var unread = Object.assign({}, v.unread || {});
        var reads = Object.assign({}, v.reads || {});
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
    }).catch(function () {});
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

  FirebaseBackend.prototype.uploadMedia = function (file, onProgress) {
    var cfg = this.config.cloudinary || {};
    if (!cfg.cloudName || !cfg.uploadPreset) {
      return Promise.reject(new Error('Cloudinary is not configured yet (cloudName / uploadPreset).'));
    }
    var kind = file.type.indexOf('image/') === 0 ? 'image'
      : file.type.indexOf('video/') === 0 ? 'video'
        : file.type.indexOf('audio/') === 0 ? 'audio' : 'file';

    return new Promise(function (resolve, reject) {
      var form = new FormData();
      form.append('file', file);
      form.append('upload_preset', cfg.uploadPreset);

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
            height: data.height || null
          });
        } catch (e) { reject(new Error('Upload failed.')); }
      };
      xhr.onerror = function () { reject(new Error('Upload failed. Check your connection.')); };
      xhr.send(form);
    });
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
        /* the owner has not opened it for another message */
        throw new Error('Your request has been sent already.');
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
    var name = this.session.name;
    var credential = au.EmailAuthProvider.credential(emailFor(name), password);
    return au.reauthenticateWithCredential(user, credential).then(function () {
      return self._deleteMyConversations(user.uid);
    }).then(function () {
      return fs.deleteDoc(fs.doc(self.db, 'accounts', user.uid)).catch(function () {});
    }).then(function () {
      /* nothing of this account may linger in the live lists */
      return fs.deleteDoc(fs.doc(self.db, 'presence', user.uid)).catch(function () {});
    }).then(function () {
      return fs.deleteDoc(fs.doc(self.db, 'typing', user.uid)).catch(function () {});
    }).then(function () {
      return self.releaseColour(self.session.colour);
    }).then(function () {
      /* the name stays reserved: a new account must never inherit old messages */
    }).then(function () {
      return au.deleteUser(user);
    }).then(function () {
      self._stopRealtime();
      self.session = null;
    });
  };

  /* deleting an account takes its private conversations with it, and nothing
     else: the room keeps its messages, which then read "Deleted account" */
  FirebaseBackend.prototype._deleteMyConversations = function (uid) {
    var fs = this._fs;
    var db = this.db;
    return fs.getDocs(fs.query(fs.collection(db, 'conversations'), fs.where('members', 'array-contains', uid)))
      .then(function (snap) {
        return Promise.all(snap.docs.map(function (conv) {
          return fs.getDocs(fs.collection(db, 'conversations', conv.id, 'messages')).then(function (msgs) {
            return Promise.all(msgs.docs.map(function (m) { return fs.deleteDoc(m.ref).catch(function () {}); }));
          }).then(function () {
            return fs.deleteDoc(conv.ref).catch(function () {});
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
    return this._deleteMyConversations(uid)
      .then(function () {
        return fs.updateDoc(fs.doc(self.db, 'nameClaims', key), { uid: 'removed', removedAt: Date.now() }).catch(function () {});
      })
      .then(function () {
        return fs.deleteDoc(fs.doc(self.db, 'presence', uid)).catch(function () {});
      })
      .then(function () {
        return fs.deleteDoc(fs.doc(self.db, 'typing', uid)).catch(function () {});
      })
      .then(function () {
        return fs.deleteDoc(fs.doc(self.db, 'accounts', uid));
      });
  };

  /* ---------------- the owner's dashboard ---------------- */

  /* admin is not handed out: it belongs to the account that holds the reserved
     name, and no document carries the flag for anyone to read or to forge. */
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
  FirebaseBackend.prototype.sendAnnouncement = function (text) {
    var fs = this._fs;
    if (!this.session || !this.isOwnerName(this.session.name)) {
      return Promise.reject(new Error('Only the owner can announce.'));
    }
    var clean = String(text || '').trim();
    if (!clean) return Promise.reject(new Error('Write something first.'));
    if (clean.length > 400) return Promise.reject(new Error('Keep it under 400 characters.'));
    return fs.addDoc(fs.collection(this.db, 'announcements'), {
      text: clean,
      by: this.session.name,
      at: Date.now()
    });
  };

  FirebaseBackend.prototype.onAnnouncement = function (cb) {
    var fs = this._fs;
    var unsub = fs.onSnapshot(fs.query(fs.collection(this.db, 'announcements'),
      fs.orderBy('at', 'desc'), fs.limit(1)), function (snap) {
      var doc = snap.docs[0];
      var v = doc ? doc.data() : null;
      try { cb(v ? { id: doc.id, text: v.text || '', at: v.at || 0, by: v.by || '' } : null); } catch (e) { console.error(e); }
    }, function (err) { console.warn('[nokveth] announcement', err); });
    this._unsubs.push(unsub);
    return unsub;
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
    return Promise.all([room, dms]).then(function (out) {
      return {
        exportedAt: new Date().toISOString(),
        room: out[0],
        conversations: out[1]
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
    return fs.updateDoc(fs.doc(this.db, 'accounts', user.uid), data);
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
      kind: message.media ? message.media.kind : 'text',
      at: Date.now()
    });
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
   *   calls/<callId>             { members:[uidA,uidB], names:[...], mode,
   *                                state, callerUid, calleeUid, createdAt,
   *                                answeredAt, endedAt, endedBy, media }
   *   calls/<callId>/signals/*   one document per offer or answer. Signals are
   *                              append only: the rules refuse every update,
   *                              so a leg is negotiated with new documents.
   *
   * The sound and the picture never come near Firestore: a whole call costs a
   * handful of small writes.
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

  FirebaseBackend.prototype.startCall = function (otherUid, otherName, mode) {
    var fs = this._fs;
    if (!this.session) return Promise.reject(new Error('You are signed out.'));
    if (!otherUid) return Promise.reject(new Error('There is nobody to call.'));
    return fs.addDoc(fs.collection(this.db, 'calls'), {
      members: [this.session.uid, otherUid],
      names: [this.session.name, otherName || ''],
      mode: mode === 'video' ? 'video' : 'audio',
      state: 'ringing',
      callerUid: this.session.uid,
      calleeUid: otherUid,
      createdAt: Date.now(),
      answeredAt: null,
      endedAt: null,
      endedBy: '',
      media: {}
    }).then(function (ref) { return ref.id; });
  };

  /* a room call: one document with room == 'general', everybody who joins
     adds themselves to members. Five people at most. */
  FirebaseBackend.prototype.startRoomCall = function (mode) {
    var fs = this._fs;
    if (!this.session) return Promise.reject(new Error('You are signed out.'));
    return fs.addDoc(fs.collection(this.db, 'calls'), {
      members: [this.session.uid],
      names: [this.session.name],
      room: 'general',
      kind: 'room',
      hostUid: this.session.uid,
      mode: mode === 'video' ? 'video' : 'audio',
      state: 'active',
      createdAt: Date.now(),
      answeredAt: Date.now(),
      endedAt: null,
      endedBy: '',
      media: {}
    }).then(function (ref) { return ref.id; });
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

  /* my microphone and camera, kept on the call document under my own uid so
     the other side sees it the moment it changes */
  FirebaseBackend.prototype.setMyMedia = function (callId, row) {
    var fs = this._fs;
    if (!this.session) return Promise.resolve();
    var data = {};
    data['media.' + this.session.uid] = {
      name: this.session.name,
      muted: !!row.muted,
      camOff: !!row.camOff,
      hasCam: !!row.hasCam,
      at: Date.now()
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
    var unsub = fs.onSnapshot(fs.collection(this.db, 'calls', callId, 'signals'), function (snap) {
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
  FirebaseBackend.prototype.dropCall = function (callId) {
    var self = this;
    var fs = this._fs;
    return fs.getDocs(fs.collection(this.db, 'calls', callId, 'signals')).then(function (snap) {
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
  FirebaseBackend.prototype.onMyRooms = function (cb) {
    var self = this;
    var fs = this._fs;
    if (!this.session) return function () {};
    var q = fs.query(fs.collection(this.db, 'rooms'),
      fs.where('members', 'array-contains', this.session.uid));
    var unsub = fs.onSnapshot(q, function (snap) {
      try { cb(snap.docs.map(roomDoc)); } catch (e) { console.error(e); }
    }, function (err) { console.warn('[nokveth] rooms stream', err); });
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

  FirebaseBackend.prototype.watchRoom = function (roomId, cb) {
    var self = this;
    var fs = this._fs;
    var unsub = fs.onSnapshot(fs.doc(this.db, 'rooms', roomId), function (snap) {
      cb(snap.exists() ? roomDoc(snap) : null);
    }, function (err) { console.warn('[nokveth] room stream', err); cb(null); });
    this._unsubs.push(unsub);
    return unsub;
  };

  FirebaseBackend.prototype.onRoomMessages = function (roomId, cb) {
    var self = this;
    var fs = this._fs;
    var q = fs.query(fs.collection(this.db, 'rooms', roomId, 'messages'),
      fs.orderBy('createdAt'), fs.limitToLast(200));
    var unsub = fs.onSnapshot(q, function (snap) {
      cb(snap.docs.map(function (d) { return self._toMessage(d); }));
    }, function (err) { console.warn('[nokveth] room messages', err); });
    this._unsubs.push(unsub);
    return unsub;
  };

  FirebaseBackend.prototype.sendRoomMessage = function (roomId, payload) {
    var self = this;
    var fs = this._fs;
    if (!this.session) return Promise.reject(new Error('You are signed out.'));
    var text = String(payload.text || '').trim();
    if (!text && !payload.media) return Promise.reject(new Error('Nothing to send.'));
    return this.getAdmin().then(function (admin) {
      var words = (admin.blockedWords || []).filter(Boolean);
      if (text && words.some(function (w) { return text.toLowerCase().indexOf(w.toLowerCase()) !== -1; })) {
        throw new Error('Message blocked: it contains a blocked word.');
      }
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
      });
    });
  };

  FirebaseBackend.prototype.editRoomMessage = function (roomId, id, text) {
    var fs = this._fs;
    var clean = String(text || '').trim();
    if (!clean) return Promise.reject(new Error('Write something first.'));
    return fs.updateDoc(fs.doc(this.db, 'rooms', roomId, 'messages', id), {
      text: clean.slice(0, 4000), editedAt: Date.now()
    });
  };

  FirebaseBackend.prototype.deleteRoomMessage = function (roomId, id) {
    var fs = this._fs;
    return fs.updateDoc(fs.doc(this.db, 'rooms', roomId, 'messages', id), { deleted: true, text: '' });
  };

  FirebaseBackend.prototype.setRoomReaction = function (roomId, id, emoji) {
    var self = this;
    var fs = this._fs;
    if (!this.session) return Promise.reject(new Error('You are signed out.'));
    var ref = fs.doc(this.db, 'rooms', roomId, 'messages', id);
    var me = this.session.name;
    return fs.runTransaction(this.db, function (tx) {
      return tx.get(ref).then(function (snap) {
        if (!snap.exists()) return;
        var reactions = Object.assign({}, (snap.data() || {}).reactions || {});
        var who = (reactions[emoji] || []).slice();
        var i = who.indexOf(me);
        if (i === -1) who.push(me); else who.splice(i, 1);
        if (who.length) reactions[emoji] = who; else delete reactions[emoji];
        tx.update(ref, { reactions: reactions });
      });
    });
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
    var doc = {
      fromUid: this.session.uid,
      fromName: this.session.name,
      text: text.slice(0, 4000),
      media: payload.media || null,
      replyTo: payload.replyTo || null,
      at: at,
      createdAt: Date.now(),
      kind: target.kind || 'room'
    };
    if (target.kind === 'room2') doc.roomId = target.roomId;
    if (target.kind === 'dm') { doc.convId = target.convId; doc.toUid = target.toUid || ''; }
    return fs.addDoc(col, doc).then(function (ref) { return ref.id; });
  };

  FirebaseBackend.prototype.cancelScheduled = function (target, id) {
    var fs = this._fs;
    var path = schedPath(target);
    return fs.deleteDoc(fs.doc.apply(fs, [this.db].concat(path).concat([id])));
  };

  /* the messages whose time has come. The query is re-cut every half minute so
     a message that falls due while the app is open arrives without a reload. */
  FirebaseBackend.prototype.onScheduledDue = function (target, cb) {
    var self = this;
    var fs = this._fs;
    var path = schedPath(target);
    var col = fs.collection.apply(fs, [this.db].concat(path));
    var stop = null;
    var timer = null;
    var last = [];
    function run() {
      if (stop) { try { stop(); } catch (e) {} }
      var q = fs.query(col, fs.where('at', '<=', Date.now()));
      stop = fs.onSnapshot(q, function (snap) {
        last = snap.docs.map(function (d) {
          var v = d.data() || {};
          return { id: d.id, at: v.at || 0, fromUid: v.fromUid || '', fromName: v.fromName || '',
            text: v.text || '', media: v.media || null, replyTo: v.replyTo || null, kind: v.kind || '' };
        });
        try { cb(last.filter(function (m) { return m.at <= Date.now(); })); } catch (e) { console.error(e); }
      }, function (err) { console.warn('[nokveth] scheduled stream', err); });
    }
    run();
    timer = setInterval(run, 30000);
    var unsub = function () {
      clearInterval(timer);
      if (stop) { try { stop(); } catch (e) {} }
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
    var q = fs.query(col, fs.where('fromUid', '==', this.session.uid));
    var unsub = fs.onSnapshot(q, function (snap) {
      cb(snap.docs.map(function (d) {
        var v = d.data() || {};
        return { id: d.id, at: v.at || 0, fromUid: v.fromUid || '', fromName: v.fromName || '',
          text: v.text || '', media: v.media || null, replyTo: v.replyTo || null, kind: v.kind || '' };
      }));
    }, function (err) { console.warn('[nokveth] my scheduled stream', err); });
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

  FirebaseBackend.prototype.listScheduledAll = function () {
    var fs = this._fs;
    if (!this.session || !this.isOwnerName(this.session.name)) return Promise.resolve([]);
    return fs.getDocs(fs.collectionGroup(this.db, 'scheduled')).then(function (snap) {
      return snap.docs.map(function (d) {
        var v = d.data() || {};
        var where = d.ref.path.split('/');
        var target = where[0] === 'rooms' ? 'Room' : (where[0] === 'conversations' ? 'Private chat' : 'Public room');
        return { id: d.id, fromName: v.fromName || '', text: v.text || '', media: v.media || null,
          at: v.at || 0, target: target, path: d.ref.path };
      }).sort(function (x, y) { return x.at - y.at; });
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
