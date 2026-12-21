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

  function nameKey(name) {
    return String(name || '').trim().toLowerCase();
  }

  /* Username -> stable synthetic email. No email is ever sent or verified. */
  function emailFor(name) {
    var bytes = new TextEncoder().encode(nameKey(name));
    var hex = '';
    for (var i = 0; i < bytes.length; i++) hex += bytes[i].toString(16).padStart(2, '0');
    return 'u-' + hex + '@nokveth-chat.app';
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

  FirebaseBackend.prototype._claimRef = function (name) {
    return this._fs.doc(this.db, 'nameClaims', nameKey(name));
  };

  FirebaseBackend.prototype.hasOwner = function () {
    return this._fs.getDoc(this._claimRef(this.ownerName))
      .then(function (snap) { return snap.exists(); })
      .catch(function () { return false; });
  };

  FirebaseBackend.prototype.listAccounts = function () {
    return this._fs.getDocs(this._fs.collection(this.db, 'accounts'))
      .then(function (snap) {
        return snap.docs.map(function (d) {
          var v = d.data();
          return { name: v.name || d.id, admin: !!v.admin, uid: v.uid || d.id, photoURL: v.photoURL || '' };
        });
      });
  };

  FirebaseBackend.prototype._afterAuth = function (user, name, admin) {
    this.session = {
      name: name,
      admin: !!admin,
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
        email: emailFor(clean),
        createdAt: Date.now()
      });
    }).then(function () {
      /* 2. the profile the rules read to decide who the owner is */
      return self._fs.setDoc(self._accountRef(cred.user.uid), {
        name: clean,
        nameKey: nameKey(clean),
        email: emailFor(clean),
        uid: cred.user.uid,
        admin: !!isOwner,
        createdAt: Date.now()
      });
    }).then(function () {
      return self._afterAuth(cred.user, clean, isOwner);
    }).catch(function (err) {
      if (cred) {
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
      if (!snap.exists()) throw new Error('No account with that name.');
      var claim = snap.data();
      return self._authMod.signInWithEmailAndPassword(self.auth, claim.email, password)
        .then(function (cred) {
          return self._fs.getDoc(self._accountRef(cred.user.uid)).then(function (profile) {
            var data = profile.exists() ? profile.data() : claim;
            return self._afterAuth(cred.user, data.name || claim.name, data.admin);
          });
        })
        .catch(function () { throw new Error('Wrong password.'); });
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
          resolve(self._afterAuth(user, v.name, v.admin));
        }).catch(function () { resolve(null); });
      });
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
      reactions: v.reactions || {},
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
      return fs.addDoc(fs.collection(self.db, 'messages'), {
        author: self.session.name,
        authorId: nameKey(self.session.name),
        uid: self.session.uid,
        text: text,
        createdAt: fs.serverTimestamp(),
        replyTo: payload.replyTo || null,
        media: payload.media || null,
        reactions: {},
        deleted: false
      });
    });
  };

  FirebaseBackend.prototype.deleteMessage = function (id) {
    var fs = this._fs;
    return fs.updateDoc(fs.doc(this.db, 'messages', id), { deleted: true, text: '', media: null });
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
        var at = list.indexOf(self.session.name);
        if (at === -1) list.push(self.session.name); else list.splice(at, 1);
        if (list.length) reactions[emoji] = list; else delete reactions[emoji];
        tx.update(ref, { reactions: reactions });
      });
    });
  };

  FirebaseBackend.prototype.searchMessages = function (query) {
    var self = this;
    var fs = this._fs;
    var q = String(query || '').trim().toLowerCase();
    if (!q) return Promise.resolve([]);
    return fs.getDocs(fs.query(fs.collection(this.db, 'messages'),
      fs.orderBy('createdAt'), fs.limitToLast(300)))
      .then(function (snap) {
        return snap.docs.map(function (d) { return self._toMessage(d); })
          .filter(function (m) {
            return !m.deleted && ((m.text || '').toLowerCase().indexOf(q) !== -1 ||
              (m.author || '').toLowerCase().indexOf(q) !== -1);
          }).reverse().slice(0, 40);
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
    if (this.session) {
      this._fs.deleteDoc(this._fs.doc(this.db, 'presence', this.session.uid)).catch(function () {});
    }
  };

  FirebaseBackend.prototype.onPresence = function (cb) { this._presenceListeners.push(cb); };

  FirebaseBackend.prototype.setTyping = function (isTyping) {
    var self = this;
    if (!this.session) return;
    var fs = this._fs;
    var ref = fs.doc(this.db, 'typing', this.session.uid);
    var write = function () {
      fs.setDoc(ref, { name: self.session.name, ts: Date.now() }).catch(function () {});
    };
    if (!this._typingUnsub) {
      this._typingUnsub = fs.onSnapshot(fs.collection(this.db, 'typing'), function (snap) {
        var now = Date.now(), names = [];
        snap.docs.forEach(function (d) {
          var v = d.data();
          if (v.ts && now - v.ts < 5000 && v.name !== (self.session && self.session.name)) names.push(v.name);
        });
        var list = Array.from(new Set(names));
        self._typingListeners.forEach(function (fn) { try { fn(list); } catch (e) {} });
      });
      this._unsubs.push(this._typingUnsub);
    }
    if (isTyping && !this.isOwnerName(this.session.name)) write();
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

  FirebaseBackend.prototype.onStickers = function (cb) { this._stickerListener = cb; };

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
          if (data.error) return reject(new Error(data.error.message || 'Upload failed.'));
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
      return self.deleteMyMessages();
    }).then(function () {
      return fs.deleteDoc(fs.doc(self.db, 'accounts', user.uid)).catch(function () {});
    }).then(function () {
      return fs.deleteDoc(fs.doc(self.db, 'nameClaims', nameKey(name))).catch(function () {});
    }).then(function () {
      return au.deleteUser(user);
    }).then(function () {
      self._stopRealtime();
      self.session = null;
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

  FirebaseBackend.prototype.getPinned = function () {
    var fs = this._fs;
    return fs.getDoc(fs.doc(this.db, 'settings', 'pinned')).then(function (snap) {
      return snap.exists() ? snap.data() : null;
    }).catch(function () { return null; });
  };

  FirebaseBackend.prototype.setPinned = function (message) {
    var fs = this._fs;
    if (!this.session || !this.isOwnerName(this.session.name)) {
      return Promise.reject(new Error('Only the owner can pin a message.'));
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

  /* ---------------- teardown ---------------- */

  FirebaseBackend.prototype._stopRealtime = function () {
    this._unsubs.forEach(function (u) { try { u(); } catch (e) {} });
    this._unsubs = [];
    this.stopPresence();
  };

  global.FirebaseBackend = FirebaseBackend;
})(window);
