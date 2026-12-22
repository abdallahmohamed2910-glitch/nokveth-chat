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
 *
 * Every step leaves a note behind (permission, subscription, whether the relay
 * holds this device, what the last test did), because "the notifications do
 * not work" is unanswerable without it: the failure could be the browser
 * refusing, the device never subscribing, the relay refusing, or the push
 * service dropping it.
 */
(function (global) {
  'use strict';

  var LS_PUB = 'nokveth.push.key';
  var LS_STATE = 'nokveth.push.state';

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

  /* a phone browser that is not the installed app: iOS refuses push there, so
     the answer is "add it to the home screen", not "something is broken" */
  function iosNeedsInstall() {
    var ua = navigator.userAgent || '';
    var ios = /iPad|iPhone|iPod/.test(ua) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
    if (!ios) return false;
    var standalone = global.navigator.standalone === true ||
      (global.matchMedia && global.matchMedia('(display-mode: standalone)').matches);
    return !standalone;
  }

  var Push = {
    _endpoint: '',
    _key: '',
    _getUid: null,
    _getIdToken: null,
    _lang: 'ar',
    _busy: null,
    _last: 'idle',
    /* what actually happened, kept on the device so the row still tells the
       truth after a reload */
    _state: { permission: '', subscribed: false, registered: false, devices: -1, code: '', at: 0 },
    _test: null,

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
      this._load();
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
      if (!this._endpoint || !this.supported()) return Promise.resolve('unsupported');
      if (Notification.permission !== 'granted') return Promise.resolve(Notification.permission || 'default');
      return this.sync();
    },

    /* the whole subscribe-and-register path; safe to call as often as wanted */
    sync: function () {
      var self = this;
      if (this._busy) return this._busy;
      this._busy = this._register()
        .then(function (r) { self._last = r; self._busy = null; self._save(); return r; })
        .catch(function (e) {
          self._last = 'error';
          self._state.code = (e && (e.name || e.message)) || 'error';
          self._busy = null;
          self._save();
          return 'error';
        });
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
          self._state.subscribed = true;
          self._state.code = '';
          return self._post(sub);
        });
      }).catch(function (e) {
        /* the browser refused to make a subscription: keep the reason, it is
           the whole answer to "why is nothing arriving" */
        var name = (e && (e.name || e.message)) || 'subscribe-failed';
        self._state.subscribed = false;
        self._state.code = iosNeedsInstall() ? 'ios-install' : name;
        self._save();
        return 'error';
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
          if (res.ok) {
            self._state.registered = true;
            self._state.code = '';
            self._save();
            return 'on';
          }
          return res.json().catch(function () { return {}; }).then(function (b) {
            self._state.registered = false;
            self._state.code = (b && b.error) || ('http-' + res.status);
            self._save();
            return 'error';
          });
        });
      });
    },

    /* after a message or a call: tell the relay who to wake. Fire and forget —
       a failed push must never show up as a failed message.
       The sender's own notification setting is deliberately NOT checked: a
       message sent from a phone that never turned alerts on must still wake
       the person it is for. */
    sent: function (payload) {
      var self = this;
      if (!this._endpoint || !this.supported()) return Promise.resolve(false);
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

    /* how many devices the relay really holds for this account */
    check: function () {
      var self = this;
      if (!this._endpoint || !this.supported()) return Promise.resolve(null);
      if (Notification.permission !== 'granted') return Promise.resolve(null);
      return this._token().then(function (token) {
        if (!token) return null;
        return fetch(self._endpoint + '/me', { headers: { authorization: 'Bearer ' + token } })
          .then(function (res) { return res.ok ? res.json() : null; })
          .then(function (b) {
            if (b && typeof b.devices === 'number') {
              self._state.devices = b.devices;
              self._save();
            }
            return b;
          });
      }).catch(function () { return null; });
    },

    /* "try an alert": one push through the relay to this same account, so the
       whole path can be proved without a second phone. */
    test: function () {
      var self = this;
      if (!this._endpoint || !this.supported()) return Promise.resolve({ ok: false, code: 'unsupported' });
      if (Notification.permission !== 'granted') return Promise.resolve({ ok: false, code: 'default' });
      return this._token().then(function (token) {
        if (!token) return { ok: false, code: 'signed-out' };
        return fetch(self._endpoint + '/notify', {
          method: 'POST',
          headers: { 'content-type': 'application/json', authorization: 'Bearer ' + token },
          body: JSON.stringify({ kind: 'test', lang: self._lang })
        }).then(function (res) {
          return res.json().catch(function () { return {}; }).then(function (b) {
            if (!res.ok) return { ok: false, code: (b && b.error) || ('http-' + res.status) };
            return { ok: true, sent: (b && b.sent) || 0, people: (b && b.people) || 0 };
          });
        });
      }).catch(function (e) { return { ok: false, code: (e && (e.name || e.message)) || 'network' }; });
    },

    setTest: function (res) {
      this._test = { ok: !!(res && res.ok), code: (res && res.code) || '', sent: (res && res.sent) || 0, at: Date.now() };
      this._save();
      return this._test;
    },

    /* the one line the sidebar shows */
    status: function () {
      var ar = this._lang !== 'en';
      var perm = this.permission();
      var s = this._state || {};
      var out = { level: 'warn', text: '', canTest: false };

      if (!this._endpoint) {
        out.level = 'bad';
        out.text = ar ? 'الإشعارات مش متظبطة على السيرفر (مفيش endpoint).' : 'Push is not configured (no endpoint).';
        return out;
      }
      if (!this.supported()) {
        out.level = 'bad';
        out.text = ar ? 'المتصفح ده مش بيدعم إشعارات الويب.' : 'This browser has no web push.';
        return out;
      }
      if (perm === 'denied') {
        out.level = 'bad';
        out.text = ar ? 'المتصفح رافض الإشعارات للموقع ده. من إعدادات الموقع ← الإشعارات ← السماح.' : 'The browser blocks alerts for this site. Site settings → Notifications → Allow.';
        return out;
      }
      if (perm === 'default') {
        out.level = 'warn';
        out.text = ar ? 'الإشعارات لسه مش مسموحة. دوس «شغّل التنبيهات».' : 'Alerts are not allowed yet. Press “Turn on alerts”.';
        return out;
      }
      if (s.code === 'ios-install') {
        out.level = 'bad';
        out.text = ar ? 'على الآيفون: ضيف الموقع للشاشة الرئيسية وافتحه من هناك، وبعدها اسمح بالإشعارات.' : 'On iPhone: add the site to the home screen, open it from there, then allow alerts.';
        return out;
      }
      if (!s.subscribed) {
        out.level = 'bad';
        out.text = ar ? 'الجهاز ده مش متسجل في الريلاي' + (s.code ? ' (' + s.code + ')' : '') + '. دوس «جرّب إشعار» ليعيد المحاولة.' : 'This device is not registered with the relay' + (s.code ? ' (' + s.code + ')' : '') + '. Press “Send a test alert” to retry.';
        out.canTest = true;
        return out;
      }
      if (!s.registered) {
        out.level = 'bad';
        out.text = ar ? 'الاشتراك اتعمل بس الريلاي رفضه' + (s.code ? ': ' + s.code : '') + '.' : 'Subscribed, but the relay refused it' + (s.code ? ': ' + s.code : '') + '.';
        out.canTest = true;
        return out;
      }
      out.level = 'ok';
      out.canTest = true;
      out.text = (s.devices > 0
        ? (ar ? 'الإشعارات شغالة على ' + s.devices + ' جهاز ✓' : 'Push works on ' + s.devices + ' device(s) ✓')
        : (ar ? 'الإشعارات شغالة على الجهاز ده ✓' : 'Push works on this device ✓'));
      if (this._test && this._test.at) {
        var line = this._test.ok
          ? (ar ? 'آخر تجربة: الريلاي قبلها (' + this._test.sent + ' جهاز).' : 'Last test: the relay accepted it (' + this._test.sent + ' device).')
          : (ar ? 'آخر تجربة فشلت: ' + this._reason(this._test.code, ar) : 'Last test failed: ' + this._reason(this._test.code, ar));
        out.text += '\n' + line;
      }
      return out;
    },

    /* a short reason a person can act on, not an HTTP status */
    _reason: function (code, ar) {
      var c = String(code || '');
      var arMap = {
        'bad_kind': 'الـWorker لسه على النسخة القديمة (لازم رفع worker.js الجديد)',
        'kv_missing': 'الـKV مش مربوط في الـWorker',
        'bad_endpoint': 'عنوان الاشتراك مرفوض',
        'no_token': 'التوكن مش مقبول',
        'expired': 'التوكن انتهى — سجّل خروج ودخول',
        'bad_audience': 'التوكن مش بتاع المشروع ده',
        'not_found': 'المسار مش موجود في الـWorker',
        'network': 'مفيش اتصال بالريلاي',
        'not_allowed': 'المتصفح رفض الاشتراك',
        'NotAllowedError': 'المتصفح رفض الاشتراك',
        'AbortError': 'المتصفح وقف الاشتراك',
        'default': 'الإشعارات مش مسموحة',
        'signed-out': 'مش مسجل دخول'
      };
      var enMap = {
        'bad_kind': 'the Worker is still the old build (deploy worker.js)',
        'kv_missing': 'the KV binding is missing on the Worker',
        'bad_endpoint': 'the push endpoint was refused',
        'no_token': 'the token was refused',
        'expired': 'the token expired — sign out and in',
        'bad_audience': 'the token belongs to another project',
        'not_found': 'that route is not on the Worker',
        'network': 'the relay is unreachable',
        'not_allowed': 'the browser refused the subscription',
        'NotAllowedError': 'the browser refused the subscription',
        'AbortError': 'the browser aborted the subscription',
        'default': 'alerts are not allowed',
        'signed-out': 'not signed in'
      };
      var map = ar ? arMap : enMap;
      return map[c] || c || (ar ? 'سبب غير معروف' : 'unknown reason');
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
    },

    _load: function () {
      try {
        var raw = localStorage.getItem(LS_STATE);
        if (!raw) return;
        var v = JSON.parse(raw) || {};
        if (v.state) this._state = Object.assign(this._state, v.state);
        if (v.test) this._test = v.test;
      } catch (e) {}
    },

    _save: function () {
      try {
        localStorage.setItem(LS_STATE, JSON.stringify({ state: this._state, test: this._test }));
      } catch (e) {}
    }
  };

  global.NokvethPush = Push;
})(window);
