/* Nokveth Chat — offline shell.
 * Caches the app itself so it opens without a connection.
 * Messages still need the network: Firestore is never cached here.
 */
var CACHE = 'nokveth-shell-v57';
var CUTTER = 'nokveth-cutter-v1';
var CUTTER_PATH = /\/assets\/(models|ort)\//;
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
  './assets/guard.js',
  './assets/emoji-data.js',
  './assets/nokveth/data.js',
  './assets/emoji-inline.js',
  './assets/composer.js',
  './assets/emoji.js',
  './assets/lottie_light.min.js',
  './assets/emoji.css',
  './assets/cutout.js',
  './assets/emoji-custom.js',
  './assets/cutout.css',
  './assets/cutout-worker.js',
  './assets/config.js',
  './assets/firebase-backend.js',
  './assets/offline.js',
  './assets/drafts.js',
  './assets/zoom.js',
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
      return Promise.all(keys.filter(function (k) { return k !== CACHE && k !== CUTTER; })
        .map(function (k) { return caches.delete(k); }));
    }).then(function () { return self.clients.claim(); })
  );
});

/* a navigation is the one thing that must never be stale: the page is fetched
   from the network first, so a new build is live on the next load, and the
   cache is the fallback for offline and for slow connections */
function networkFirst(event) {
  return fetch(event.request).then(function (response) {
    if (response && response.status === 200) {
      var copy = response.clone();
      caches.open(CACHE).then(function (cache) { cache.put(event.request, copy); });
    }
    return response;
  }).catch(function () {
    return caches.match(event.request).then(function (hit) {
      return hit || caches.match('./index.html');
    });
  });
}

/* everything else is a file that changes only when a build changes it: the
   copy on the device is served at once and the network copy replaces it in the
   background. The cache name carries the build, and the install step fills it
   with that build's files, so a new version never mixes an old app.js with a
   new index.html. */
function staleWhileRevalidate(event) {
  return caches.open(CACHE).then(function (cache) {
    return cache.match(event.request).then(function (hit) {
      var network = fetch(event.request).then(function (response) {
        if (response && response.status === 200) cache.put(event.request, response.clone());
        return response;
      }).catch(function () { return hit; });
      if (hit) {
        try { event.waitUntil(network.catch(function () {})); } catch (e) {}
        return hit;
      }
      return network;
    });
  });
}

self.addEventListener('fetch', function (event) {
  var url = new URL(event.request.url);
  if (event.request.method !== 'GET') return;
  if (url.origin !== self.location.origin) return;

  /* a media element asks for a byte range, and the cache holds whole files:
     answering a range out of the cache hands the player the wrong bytes and
     breaks seeking. Those requests go to the network and are never cached. */
  if (event.request.headers.get('range')) return;

  /* the cutter's weights (4.6 MB) and its wasm runtime (11 MB) are the two
     biggest files on the site and they never change between builds. They get
     their own cache, filled the first time somebody taps "cut out" and kept
     across every app update after that, so the download is paid once. */
  if (CUTTER_PATH.test(url.pathname)) {
    event.respondWith(caches.open(CUTTER).then(function (cache) {
      return cache.match(event.request).then(function (hit) {
        if (hit) return hit;
        return fetch(event.request).then(function (res) {
          if (res && res.status === 200) cache.put(event.request, res.clone());
          return res;
        });
      });
    }));
    return;
  }

  var navigating = event.request.mode === 'navigate'
    || /\/(index\.html)?$/.test(url.pathname)
    || /\.html$/.test(url.pathname);

  event.respondWith(navigating ? networkFirst(event) : staleWhileRevalidate(event));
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
