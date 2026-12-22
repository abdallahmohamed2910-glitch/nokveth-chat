/* Nokveth Chat — push that arrives while the app is closed
 * ---------------------------------------------------------------------------
 * assets/notify.js handles the alerts that need the page to be alive: a sound,
 * a badge, a system notification while a tab is in the background. That is all
 * a browser can do on its own. This file adds the other half: a Web Push
 * subscription, so a message or a call reaches the phone with the app shut.
 *
 * Nothing here is FCM-specific and nothing here needs a Google account: the
 * browser hands us a push endpoint, we keep it, and a small Cloudflare Worker
 * (worker/worker.js) signs the push with a VAPID key. The local alerts are
 * untouched — notify.js keeps doing exactly what it did.
 *
 * Turning it on never happens on its own: the browser permission is only ever
 * asked for from the same button notify.js already offers.
 */
(function (global) {
  'use strict';

  var LS_PUB = 'nokveth.push.key';

  function urlB64ToBytes(value) {
    var s = String(value || '').replace(/-/g, '+').replace(/_/g, '/');
    var pad = s + '='.repeat((4 - (s.length % 4)) % 4);
    var raw = global.atob(pad);
    var out = new Uint8Array(raw.length);
    for (var i = 0; i < raw.length; i++) out[i] = raw.charCodeAt(i);
    return out;
  }

  function bytesToB64u(bytes) {
    if (!bytes) return '';
    var a = new Uint8Array(bytes);
    var s = '';
    for (var i = 0; i < a.length; i++) s += String.fromCharCode(a[i]);
    return global.btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  }

  function sameBytes(a, b) {
    if (!a || !b || a.length !== b.length) return false;
    for (var i = 0; i < a.length; i++) if (a[i] !== b[i]) return false;
    return true;
  }

  var Push = {
    _endpoint: '',
    _key: '',
    _getUid: null,
    _getIdToken: null,
    _lang: 'ar',
    _busy: null,
    _last: 'idle',

    supported: function () {
      return !!(global.PushManager && global.Notification && 'serviceWorker' in navigator);
    },

    permission: function () {
      return this.supported() ? Notification.permission : 'unsupported';
    },

    state: function () { return this._last; },

    /* opts: { endpoint, publicKey, getUid(), getIdToken(), lang } */
    init: function (opts) {
      opts = opts || {};
      this._endpoint = String(opts.endpoint || '').replace(/\/+$/, '');
      this._key = String(opts.publicKey || '');
      this._getUid = opts.getUid || null;
      this._getIdToken = opts.getIdToken || null;
      this._lang = opts.lang === 'en' ? 'en' : 'ar';
      if (!this._endpoint || !this.supported()) { this._last = 'off'; return Promise.resolve(this._last); }
      /* permission was granted on an earlier visit: re-register quietly, the
         subscription can be gone (a new browser build, a cleared profile) */
      if (Notification.permission === 'granted') return this.sync();
      this._last = 'idle';
      return Promise.resolve(this._last);
    },

    /* called after the person said yes to notifications, from the click that
       asked — the same click notify.js uses, never on its own */
    enable: function () {
      var self = this;
      if (!this._endpoint || !this.supported()) return Promise.resolve('unsupported');
      if (Notification.permission !== 'granted') return Promise.resolve(Notification.permission || 'default');
      return this.sync();
    },

    /* the whole subscribe-and-register path; safe to call as often as wanted */
    sync: function () {
      var self = this;
      if (this._busy) return this._busy;
      this._busy = this._register()
        .then(function (r) { self._last = r; self._busy = null; return r; })
        .catch(function () { self._last = 'error'; self._busy = null; return 'error'; });
      return this._busy;
    },

    _register: function () {
      var self = this;
      var uid = '';
      try { uid = (self._getUid && self._getUid()) || ''; } catch (e) { uid = ''; }
      if (!uid) return Promise.resolve('signed-out');
      if (!navigator.serviceWorker) return Promise.resolve('unsupported');

      return navigator.serviceWorker.ready.then(function (reg) {
        if (!reg || !reg.pushManager) return 'unsupported';
        return self._publicKey().then(function (keyBytes) {
          if (!keyBytes) return 'no-key';
          return reg.pushManager.getSubscription().then(function (existing) {
            if (existing) {
              var used = existing.options && existing.options.applicationServerKey;
              if (used && !sameBytes(new Uint8Array(used), keyBytes)) {
                /* the key pair behind the site changed: the old subscription
                   can never be decrypted, so it is thrown away first */
                return existing.unsubscribe().catch(function () {}).then(function () {
                  return reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: keyBytes });
                });
              }
              return existing;
            }
            return reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: keyBytes });
          });
        }).then(function (sub) {
          if (!sub || typeof sub === 'string') return sub || 'error';
          return self._post(sub);
        });
      });
    },

    /* the VAPID public key: whatever config.js carries, or what the worker
       hands out (so the owner never has to paste a key anywhere) */
    _publicKey: function () {
      var self = this;
      if (this._key) return Promise.resolve(urlB64ToBytes(this._key));
      var cached = '';
      try { cached = localStorage.getItem(LS_PUB) || ''; } catch (e) {}
      if (cached) return Promise.resolve(urlB64ToBytes(cached));
      return fetch(this._endpoint + '/vapid', { method: 'GET' })
        .then(function (res) { return res.ok ? res.json() : null; })
        .then(function (body) {
          var key = body && body.key ? String(body.key) : '';
          if (!key) return null;
          try { localStorage.setItem(LS_PUB, key); } catch (e) {}
          return urlB64ToBytes(key);
        })
        .catch(function () { return null; });
    },

    _token: function () {
      try {
        var p = this._getIdToken && this._getIdToken();
        return p && p.then ? p : Promise.resolve(p || '');
      } catch (e) { return Promise.resolve(''); }
    },

    _post: function (sub) {
      var self = this;
      return this._token().then(function (token) {
        if (!token) return 'signed-out';
        var json = null;
        try { json = sub.toJSON ? sub.toJSON() : null; } catch (e) { json = null; }
        if (!json || !json.keys || !json.keys.p256dh) {
          json = {
            endpoint: sub.endpoint,
            keys: { p256dh: bytesToB64u(sub.getKey && sub.getKey('p256dh')), auth: bytesToB64u(sub.getKey && sub.getKey('auth')) }
          };
        }
        return fetch(self._endpoint + '/sub', {
          method: 'POST',
          headers: { 'content-type': 'application/json', authorization: 'Bearer ' + token },
          body: JSON.stringify({ subscription: json, ua: navigator.userAgent })
        }).then(function (res) {
          return res.ok ? 'on' : 'error';
        });
      });
    },

    /* after a message or a call: tell the relay who to wake. Fire and forget —
       a failed push must never show up as a failed message. */
    sent: function (payload) {
      var self = this;
      if (!this._endpoint || !this.supported()) return Promise.resolve(false);
      if (Notification.permission !== 'granted') return Promise.resolve(false);
      var body = Object.assign({ lang: this._lang }, payload || {});
      return this._token().then(function (token) {
        if (!token) return false;
        return fetch(self._endpoint + '/notify', {
          method: 'POST',
          keepalive: true,
          headers: { 'content-type': 'application/json', authorization: 'Bearer ' + token },
          body: JSON.stringify(body)
        }).then(function (res) { return res.ok; }).catch(function () { return false; });
      }).catch(function () { return false; });
    },

    /* signing out of this device: it must stop receiving that account */
    stop: function () {
      var self = this;
      if (!this._endpoint || !this.supported() || !navigator.serviceWorker) return Promise.resolve(false);
      return navigator.serviceWorker.ready.then(function (reg) {
        return reg.pushManager.getSubscription();
      }).then(function (sub) {
        if (!sub) return false;
        var endpoint = sub.endpoint;
        return self._token().then(function (token) {
          var done = sub.unsubscribe().catch(function () { return false; });
          if (!token) return done;
          fetch(self._endpoint + '/sub', {
            method: 'DELETE',
            headers: { 'content-type': 'application/json', authorization: 'Bearer ' + token },
            body: JSON.stringify({ endpoint: endpoint })
          }).catch(function () {});
          return done;
        });
      }).catch(function () { return false; });
    }
  };

  global.NokvethPush = Push;
})(window);
