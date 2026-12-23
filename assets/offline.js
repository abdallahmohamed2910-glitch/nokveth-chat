/* Nokveth Chat — the offline store
 * ---------------------------------------------------------------------------
 * Firestore keeps what this device has already read in IndexedDB, so the app
 * opens on its own messages with no connection at all, and a message written
 * while the signal is gone is queued and sent the moment it is back. Three
 * tabs share the one cache; a browser that refuses IndexedDB (some private
 * modes) falls back to the memory-only store the site always had.
 *
 * It lives in its own file so the backend itself does not change: this only
 * replaces the two steps that need the SDK in hand - building the Firestore
 * client, and signing out - and does exactly what the original does plus the
 * cache. Nothing here throws into the page: if the SDK cannot do it, the
 * original path runs and the site behaves as it always did.
 *
 * The cache is wiped on sign-out. A shared phone must not hand the next person
 * the last person's room, threads or member list, and Firestore does not clear
 * its local cache when a user signs out on its own.
 */
(function () {
  'use strict';

  var FB = window.FirebaseBackend;
  if (!FB || !FB.prototype || typeof FB.prototype.init !== 'function') return;

  /* the same build the backend loads; kept in step with assets/firebase-backend.js */
  var SDK = 'https://www.gstatic.com/firebasejs/10.12.2/';
  var origInit = FB.prototype.init;
  var origSignOut = FB.prototype.signOut;

  FB.prototype.init = function () {
    var self = this;
    var run;
    try {
      run = Promise.all([
        import(SDK + 'firebase-app.js'),
        import(SDK + 'firebase-firestore.js'),
        import(SDK + 'firebase-auth.js')
      ]);
    } catch (e) {
      /* the build this file names is not there any more: boot the way the
         backend always did instead of leaving a blank page */
      return origInit.call(this);
    }
    return run.catch(function (err) {
      /* a module that would not load, before anything was built */
      if (self._app) throw err;
      return origInit.call(self);
    }).then(function (mods) {
      if (!mods) return;
      self._app = mods[0].initializeApp(self.config.firebase);
      self._dbMod = mods[1];
      self._authMod = mods[2];
      self._fs = mods[1];
      self.auth = mods[2].getAuth(self._app);
      try {
        self.db = mods[1].initializeFirestore(self._app, {
          localCache: mods[1].persistentLocalCache({
            tabManager: mods[1].persistentMultipleTabManager()
          })
        });
        self.offlineCache = true;
      } catch (e) {
        /* no IndexedDB, or a client already built: the memory store, as before */
        self.db = mods[1].getFirestore(self._app);
        self.offlineCache = false;
      }
    });
  };

  if (typeof origSignOut === 'function') {
    FB.prototype.signOut = function () {
      var self = this;
      var done = origSignOut.apply(this, arguments);
      return Promise.resolve(done).then(function (value) {
        try {
          if (self.offlineCache && self._fs && self._fs.clearIndexedDbPersistence) {
            return self._fs.clearIndexedDbPersistence(self.db)
              .catch(function () { return null; })
              .then(function () { return value; });
          }
        } catch (e) {}
        return value;
      });
    };
  }
})();
