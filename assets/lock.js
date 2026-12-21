/* Nokveth Chat — app lock
 * ---------------------------------------------------------------------------
 * A local gate on this device, not a second password for the account:
 *
 *   • a PIN of 4–6 digits, stored only as a PBKDF2-SHA-256 hash with a random
 *     salt, so the digits themselves are never written anywhere
 *   • a fingerprint / face unlock through the platform authenticator, when the
 *     device has one (WebAuthn, local only, no server involved)
 *   • the app locks again when it comes back after a few minutes away, and on
 *     a fresh load
 *   • a way back in with the account password, so a forgotten PIN can never
 *     shut somebody out of their own account
 *
 * The Firebase session is untouched: the lock hides the app, it does not sign
 * anybody out, and it can never open a different account.
 */
(function (global) {
  'use strict';

  var LS = 'nokveth.lock.v1';
  var ITER = 120000;
  var DEFAULT_AFTER = 5; /* minutes away before it locks again */

  function b64(bytes) {
    var s = '';
    var arr = new Uint8Array(bytes);
    for (var i = 0; i < arr.length; i++) s += String.fromCharCode(arr[i]);
    return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  }
  function unb64(str) {
    var s = String(str || '').replace(/-/g, '+').replace(/_/g, '/');
    while (s.length % 4) s += '=';
    var raw = atob(s);
    var out = new Uint8Array(raw.length);
    for (var i = 0; i < raw.length; i++) out[i] = raw.charCodeAt(i);
    return out;
  }
  function rand(n) {
    var a = new Uint8Array(n);
    (global.crypto || global.msCrypto).getRandomValues(a);
    return a;
  }
  function subtle() {
    return (global.crypto && global.crypto.subtle) || null;
  }

  function read() {
    try {
      var raw = localStorage.getItem(LS);
      return raw ? JSON.parse(raw) : null;
    } catch (e) { return null; }
  }
  function write(cfg) {
    try { localStorage.setItem(LS, JSON.stringify(cfg)); } catch (e) {}
  }

  function hashPin(pin, saltB64, iter) {
    var s = subtle();
    if (!s) return Promise.reject(new Error('This browser cannot store a PIN safely here. Open the site over https.'));
    var enc = new TextEncoder();
    return s.importKey('raw', enc.encode(String(pin)), 'PBKDF2', false, ['deriveBits'])
      .then(function (key) {
        return s.deriveBits({ name: 'PBKDF2', salt: unb64(saltB64), iterations: iter || ITER, hash: 'SHA-256' }, key, 256);
      })
      .then(function (bits) { return b64(bits); });
  }

  var Lock = {
    _opts: {},
    _locked: false,
    _hiddenAt: 0,
    _overlay: null,

    init: function (opts) {
      var self = this;
      this._opts = opts || {};
      if (this.isEnabled()) this.lock();
      /* going away starts the clock; coming back after the limit locks again */
      document.addEventListener('visibilitychange', function () {
        if (document.hidden) { self._hiddenAt = Date.now(); return; }
        if (!read() || self._locked) return;
        var after = (read().after || DEFAULT_AFTER) * 60000;
        if (self._hiddenAt && Date.now() - self._hiddenAt > after) self.lock();
      });
      global.addEventListener('focus', function () {
        if (!read() || self._locked || !self._hiddenAt) return;
        var after = (read().after || DEFAULT_AFTER) * 60000;
        if (Date.now() - self._hiddenAt > after) self.lock();
      });
    },

    isEnabled: function () { return !!read(); },
    isLocked: function () { return this._locked; },
    hasBiometric: function () { var c = read(); return !!(c && c.bio); },
    lockAfter: function () { var c = read(); return (c && c.after) || DEFAULT_AFTER; },

    setLockAfter: function (minutes) {
      var cfg = read();
      if (!cfg) return;
      cfg.after = Math.max(1, Math.min(60, minutes | 0));
      write(cfg);
    },

    enable: function (pin) {
      var self = this;
      pin = String(pin || '');
      if (!/^\d{4,6}$/.test(pin)) return Promise.reject(new Error('Use 4 to 6 digits.'));
      var salt = b64(rand(16));
      return hashPin(pin, salt, ITER).then(function (hash) {
        var prev = read();
        write({ v: 1, salt: salt, hash: hash, iter: ITER, bio: prev && prev.bio ? prev.bio : '',
          after: (prev && prev.after) || DEFAULT_AFTER, at: Date.now() });
        return true;
      });
    },

    disable: function () {
      try { localStorage.removeItem(LS); } catch (e) {}
      this._locked = false;
      if (this._overlay) { this._overlay.remove(); this._overlay = null; }
    },

    enableBiometric: function () {
      var self = this;
      var cfg = read();
      if (!cfg) return Promise.reject(new Error('Set a PIN first.'));
      if (!global.PublicKeyCredential) return Promise.reject(new Error('This device has no fingerprint or face unlock for the browser.'));
      return global.PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable()
        .then(function (ok) {
          if (!ok) throw new Error('This device has no fingerprint or face unlock for the browser.');
          return navigator.credentials.create({
            publicKey: {
              challenge: rand(32),
              rp: { name: 'Nokveth Chat', id: location.hostname },
              user: { id: rand(16), name: (self._opts.userName || 'nokveth'), displayName: self._opts.userName || 'Nokveth Chat' },
              pubKeyCredParams: [{ type: 'public-key', alg: -7 }, { type: 'public-key', alg: -257 }],
              authenticatorSelection: { authenticatorAttachment: 'platform', userVerification: 'required', residentKey: 'preferred' },
              timeout: 60000,
              attestation: 'none'
            }
          });
        })
        .then(function (cred) {
          cfg.bio = b64(cred.rawId);
          write(cfg);
          return true;
        });
    },

    disableBiometric: function () {
      var cfg = read();
      if (!cfg) return;
      cfg.bio = '';
      write(cfg);
    },

    unlockWithPin: function (pin) {
      var self = this;
      var cfg = read();
      if (!cfg) return Promise.resolve(true);
      return hashPin(String(pin || ''), cfg.salt, cfg.iter).then(function (hash) {
        if (hash !== cfg.hash) throw new Error('Wrong PIN.');
        self._unlocked();
        return true;
      });
    },

    unlockWithBiometric: function () {
      var self = this;
      var cfg = read();
      if (!cfg || !cfg.bio) return Promise.reject(new Error('No fingerprint is set up on this device.'));
      return navigator.credentials.get({
        publicKey: {
          challenge: rand(32),
          allowCredentials: [{ type: 'public-key', id: unb64(cfg.bio) }],
          userVerification: 'required',
          timeout: 60000
        }
      }).then(function (assertion) {
        if (!assertion) throw new Error('Fingerprint was not recognised.');
        self._unlocked();
        return true;
      });
    },

    unlockWithPassword: function (password) {
      var self = this;
      if (!this._opts.verifyPassword) return Promise.reject(new Error('Not available right now.'));
      return this._opts.verifyPassword(password).then(function () {
        self._unlocked();
        return true;
      });
    },

    _unlocked: function () {
      this._locked = false;
      if (this._overlay) { this._overlay.remove(); this._overlay = null; }
      if (this._opts.onUnlock) { try { this._opts.onUnlock(); } catch (e) {} }
    },

    lock: function () {
      if (!this.isEnabled() || this._locked) return;
      this._locked = true;
      this._paint();
    },

    _paint: function () {
      var self = this;
      if (this._overlay) return;
      var wrap = document.createElement('div');
      wrap.className = 'lock-screen';
      wrap.setAttribute('role', 'dialog');
      wrap.setAttribute('aria-modal', 'true');
      wrap.innerHTML =
        '<div class="lock-card">' +
        '<div class="lock-brand"><img src="assets/favicon.svg" alt="" width="40" height="40"><strong>Nokveth Chat</strong></div>' +
        '<p class="lock-sub">Locked. Enter your PIN to continue.</p>' +
        '<input id="lockPin" class="lock-pin" type="password" inputmode="numeric" autocomplete="off" maxlength="6" placeholder="••••" aria-label="PIN">' +
        '<p class="lock-err" id="lockErr" role="alert"></p>' +
        '<button type="button" class="btn" id="lockGo">Unlock</button>' +
        (this.hasBiometric() ? '<button type="button" class="btn ghost" id="lockBio">Use fingerprint</button>' : '') +
        '<button type="button" class="link-btn" id="lockForgot">Forgot your PIN?</button>' +
        '<div class="lock-pass" id="lockPass" hidden>' +
        '<p class="hint">Enter your account password. It proves the account is yours, and you can set a new PIN after.</p>' +
        '<input id="lockPw" type="password" autocomplete="current-password" placeholder="Account password">' +
        '<button type="button" class="btn" id="lockPwGo">Unlock with password</button>' +
        '</div>' +
        '</div>';
      document.body.appendChild(wrap);
      this._overlay = wrap;

      var pin = wrap.querySelector('#lockPin');
      var err = wrap.querySelector('#lockErr');
      var go = function () {
        err.textContent = '';
        self.unlockWithPin(pin.value).catch(function (e) { err.textContent = e.message || 'Wrong PIN.'; });
      };
      wrap.querySelector('#lockGo').addEventListener('click', go);
      pin.addEventListener('keydown', function (ev) { if (ev.key === 'Enter') go(); });
      var bio = wrap.querySelector('#lockBio');
      if (bio) bio.addEventListener('click', function () {
        err.textContent = '';
        self.unlockWithBiometric().catch(function (e) { err.textContent = e.message || 'Fingerprint failed.'; });
      });
      wrap.querySelector('#lockForgot').addEventListener('click', function () {
        var box = wrap.querySelector('#lockPass');
        box.hidden = !box.hidden;
        if (!box.hidden) wrap.querySelector('#lockPw').focus();
      });
      var pwGo = function () {
        err.textContent = '';
        self.unlockWithPassword(wrap.querySelector('#lockPw').value)
          .then(function () {
            if (self._opts.onPasswordUnlock) { try { self._opts.onPasswordUnlock(); } catch (e) {} }
          })
          .catch(function (e) { err.textContent = e.message || 'Wrong password.'; });
      };
      wrap.querySelector('#lockPwGo').addEventListener('click', pwGo);
      wrap.querySelector('#lockPw').addEventListener('keydown', function (ev) { if (ev.key === 'Enter') pwGo(); });
      setTimeout(function () { pin.focus(); }, 80);
    }
  };

  global.NokvethLock = Lock;
})(window);
