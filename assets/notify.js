/* Nokveth Chat — local alerts
 * ---------------------------------------------------------------------------
 * No server, no push service, no third-party account: everything here runs on
 * the device while the page itself is still alive.
 *
 *   • a system notification (through the service worker) when a message lands
 *     while the tab is in the background or another window has the focus
 *   • a badge on the app icon with the number of things not looked at yet
 *   • a short sound, and the tab title, for the same event
 *   • clicking the notification focuses the app and opens the right thread
 *
 * The permission prompt is never shown on first load. The app offers a button
 * once the person has actually used the room; if they say no, it is never
 * asked again on that device.
 */
(function (global) {
  'use strict';

  var LS_ASKED = 'nokveth.notify.asked';

  var Notify = {
    _onOpen: null,
    _room: 0,
    _dm: 0,
    _sw: null,

    supported: function () {
      return typeof global.Notification !== 'undefined' && 'serviceWorker' in navigator;
    },

    permission: function () {
      return this.supported() ? Notification.permission : 'unsupported';
    },

    /* the button only appears when asking can still change something */
    shouldOffer: function () {
      if (!this.supported()) return false;
      if (this.permission() !== 'default') return false;
      try { return localStorage.getItem(LS_ASKED) !== '1'; } catch (e) { return false; }
    },

    /* must be called from a click: browsers ignore permission prompts that
       come out of nowhere */
    ask: function () {
      var self = this;
      if (!this.supported()) return Promise.resolve('unsupported');
      try { localStorage.setItem(LS_ASKED, '1'); } catch (e) {}
      return Notification.requestPermission().then(function (res) {
        if (res === 'granted') self._wire();
        return res;
      });
    },

    /* "not now": stop offering, without burning the browser permission */
    dismissOffer: function () {
      try { localStorage.setItem(LS_ASKED, '1'); } catch (e) {}
    },

    init: function (opts) {
      var self = this;
      this._onOpen = (opts && opts.onOpen) || null;
      this._wire();
      ['focus', 'visibilitychange'].forEach(function (ev) {
        global.addEventListener(ev, function () { if (self.focused()) self.clearBadge(); });
      });
      if (navigator.serviceWorker) {
        navigator.serviceWorker.addEventListener('message', function (ev) {
          var d = ev.data || {};
          if (d.type === 'nokveth-open' && self._onOpen) {
            try { self._onOpen(d.data || {}); } catch (e) {}
          }
        });
      }
    },

    _wire: function () {
      var self = this;
      if (!navigator.serviceWorker) return;
      navigator.serviceWorker.ready.then(function (reg) {
        self._sw = reg;
      }).catch(function () {});
    },

    focused: function () {
      return !document.hidden && (document.hasFocus ? document.hasFocus() : true);
    },

    /* room and private counts are kept apart and added up for the icon */
    setRoomUnread: function (n) {
      this._room = Math.max(0, n | 0);
      this._paint();
    },
    setDmUnread: function (n) {
      this._dm = Math.max(0, n | 0);
      this._paint();
    },

    _paint: function () {
      var total = this._room + this._dm;
      if (!('setAppBadge' in navigator)) return;
      try {
        if (total > 0) navigator.setAppBadge(total).catch(function () {});
        else navigator.clearAppBadge().catch(function () {});
      } catch (e) {}
    },

    clearBadge: function () {
      this._room = 0;
      this._paint();
    },

    /* title + a short tone; the caller decides when a message is "new" */
    ping: function (unread) {
      try {
        document.title = (unread > 0 ? '(' + unread + ') ' : '') + 'Nokveth Chat';
      } catch (e) {}
      this.tone();
    },

    tone: function () {
      try {
        var Ctx = global.AudioContext || global.webkitAudioContext;
        if (!Ctx) return;
        if (!this._ctx) this._ctx = new Ctx();
        var ctx = this._ctx;
        if (ctx.state === 'suspended') ctx.resume();
        var osc = ctx.createOscillator();
        var gain = ctx.createGain();
        osc.type = 'sine';
        osc.frequency.value = 740;
        gain.gain.setValueAtTime(0.0001, ctx.currentTime);
        gain.gain.exponentialRampToValueAtTime(0.11, ctx.currentTime + 0.01);
        gain.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + 0.22);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start();
        osc.stop(ctx.currentTime + 0.24);
      } catch (e) {}
    },

    /* a system notification, only when the tab is not the thing being looked
       at — a message in the open, focused app needs no popup */
    notify: function (payload) {
      if (!this.supported() || this.permission() !== 'granted') return;
      if (this.focused()) return;
      var data = payload.data || {};
      var body = String(payload.body || '').slice(0, 180);
      var send = function (reg) {
        if (!reg) return;
        try {
          reg.showNotification(payload.title || 'Nokveth Chat', {
            body: body,
            tag: payload.tag || 'nokveth',
            renotify: true,
            icon: 'icons/icon-192.png',
            badge: 'favicon-32.png',
            data: data,
            silent: false
          });
        } catch (e) {}
      };
      if (this._sw) return send(this._sw);
      if (navigator.serviceWorker) {
        navigator.serviceWorker.ready.then(function (reg) { this._sw = reg; send(reg); }.bind(this)).catch(function () {});
      }
    }
  };

  global.NokvethNotify = Notify;
})(window);
