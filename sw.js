/* Nokveth Chat — offline shell.
 * Caches the app itself so it opens without a connection.
 * Messages still need the network: Firestore is never cached here.
 */
var CACHE = 'nokveth-shell-v48';
var SHELL = [
  './',
  './index.html',
  './manifest.json',
  './assets/app.css',
  './assets/app.js',
  './assets/player.js',
  './assets/gallery.js',
  './assets/sound.js',
  './assets/splash.js',
  './assets/games.js',
  './assets/games-solo.js',
  './assets/games-online.js',
  './assets/games-owner.js',
  './assets/recorder.js',
  './assets/calls.js',
  './assets/i18n.js',
  './assets/i18n-literals.js',
  './assets/dash.js',
  './assets/plans-owner.js',
  './assets/config.js',
  './assets/firebase-backend.js',
  './assets/media.js',
  './assets/notify.js',
  './assets/push.js',
  './assets/lock.js',
  './assets/stickers.js',
  './assets/favicon.svg',
  './favicon-32.png',
  './apple-touch-icon.png',
  './icons/icon-192.png',
  './icons/icon-512.png',
  './icons/icon-maskable-192.png',
  './icons/icon-maskable-512.png'
];

self.addEventListener('install', function (event) {
  event.waitUntil(
    caches.open(CACHE).then(function (cache) {
      return Promise.all(SHELL.map(function (url) {
        return cache.add(url).catch(function () {});
      }));
    }).then(function () { return self.skipWaiting(); })
  );
});

self.addEventListener('activate', function (event) {
  event.waitUntil(
    caches.keys().then(function (keys) {
      return Promise.all(keys.filter(function (k) { return k !== CACHE; })
        .map(function (k) { return caches.delete(k); }));
    }).then(function () { return self.clients.claim(); })
  );
});

self.addEventListener('fetch', function (event) {
  var url = new URL(event.request.url);
  if (event.request.method !== 'GET') return;
  if (url.origin !== self.location.origin) return;

  /* network first, so a new build is live on the next load; the cache is the
     fallback for offline and for slow connections */
  event.respondWith(
    fetch(event.request).then(function (response) {
      if (response && response.status === 200) {
        var copy = response.clone();
        caches.open(CACHE).then(function (cache) { cache.put(event.request, copy); });
      }
      return response;
    }).catch(function () {
      return caches.match(event.request).then(function (hit) {
        return hit || caches.match('./index.html');
      });
    })
  );
});

/* ---------- push that arrives from outside ----------
 * The relay (worker/worker.js) sends a small JSON payload: {title, body, data,
 * tag}. When the app is on screen the page already knows about the message,
 * so nothing pops; when it is closed or in the background, the notification
 * appears and a tap opens the right thread through the handler below. */
self.addEventListener('push', function (event) {
  var payload = {};
  try { payload = event.data ? event.data.json() : {}; } catch (e) {
    try { payload = { body: event.data.text() }; } catch (e2) { payload = {}; }
  }
  var title = payload.title || 'Nokveth Chat';
  var body = String(payload.body || '').slice(0, 180);
  var data = payload.data || {};
  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(function (list) {
      for (var i = 0; i < list.length; i++) {
        if (list[i].visibilityState === 'visible') return;   /* being read right now */
      }
      return self.registration.showNotification(title, {
        body: body,
        tag: payload.tag || 'nokveth',
        renotify: true,
        icon: 'icons/icon-192.png',
        badge: 'favicon-32.png',
        data: data,
        silent: false
      });
    }).catch(function () {})
  );
});

/* ---------- local alerts ----------
 * The page asks for a notification while it is still open in a background
 * tab or window. Nothing arrives from outside: there is no push service. */
self.addEventListener('message', function (event) {
  var d = event.data || {};
  if (d.type !== 'nokveth-notify') return;
  self.registration.showNotification(d.title || 'Nokveth Chat', {
    body: String(d.body || '').slice(0, 180),
    tag: d.tag || 'nokveth',
    renotify: true,
    icon: 'icons/icon-192.png',
    badge: 'favicon-32.png',
    data: d.data || {},
    silent: false
  });
});

/* tapping the notification opens the app on the right thread */
self.addEventListener('notificationclick', function (event) {
  event.notification.close();
  var data = event.notification.data || {};
  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(function (list) {
      var target = null;
      for (var i = 0; i < list.length; i++) {
        if (list[i].url.indexOf(self.registration.scope) === 0) { target = list[i]; break; }
      }
      if (!target) {
        return self.clients.openWindow('./').then(function (win) {
          if (!win) return;
          setTimeout(function () {
            win.postMessage({ type: 'nokveth-open', data: data });
          }, 1200);
        });
      }
      return target.focus().then(function () {
        target.postMessage({ type: 'nokveth-open', data: data });
      });
    })
  );
});
