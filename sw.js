/* Nokveth Chat — offline shell.
 * Caches the app itself so it opens without a connection.
 * Messages still need the network: Firestore is never cached here.
 */
var CACHE = 'nokveth-shell-v359';
/* the build number is written once, here: index.html asks for its assets with
   the same ?v= and this list precaches those same URLs, so the page and the
   precache can never drift apart, and a new build is a URL no cache answers */
var BUILD = CACHE.replace('nokveth-shell-v', '');
var CUTTER = 'nokveth-cutter-v1';
var CUTTER_PATH = /\/assets\/(models|ort)\//;
var SHELL = [
  './',
  './index.html',
  './manifest.json',
  './assets/app.css?v=' + BUILD,
  './assets/album.js?v=' + BUILD,
  './assets/song.js?v=' + BUILD,
  './assets/swipe-reply.js?v=' + BUILD,
  './assets/app.js?v=' + BUILD,
  './assets/ai-knowledge.js?v=' + BUILD,
  './assets/ai.js?v=' + BUILD,
  './assets/ascii-art.js?v=' + BUILD,
  './assets/player.js?v=' + BUILD,
  './assets/gallery.js?v=' + BUILD,
  './assets/sound.js?v=' + BUILD,
  './assets/splash.js?v=' + BUILD,
  './assets/games.js?v=' + BUILD,
  './assets/games-solo.js?v=' + BUILD,
  './assets/games-online.js?v=' + BUILD,
  './assets/games-owner.js?v=' + BUILD,
  './assets/recorder.js?v=' + BUILD,
  './assets/calls.js?v=' + BUILD,
  './assets/i18n.js?v=' + BUILD,
  './assets/i18n-literals.js?v=' + BUILD,
  './assets/plans-owner.js?v=' + BUILD,
  './assets/guard.js?v=' + BUILD,
  './assets/later.js?v=' + BUILD,
  './assets/emoji-data.js?v=' + BUILD,
  './assets/nokveth/data.js?v=' + BUILD,
  './assets/emoji-inline.js?v=' + BUILD,
  './assets/composer.js?v=' + BUILD,
  './assets/emoji.js?v=' + BUILD,
  './assets/lottie_light.min.js?v=' + BUILD,
  './assets/emoji.css?v=' + BUILD,
  './assets/cutout.js?v=' + BUILD,
  './assets/emoji-custom.js?v=' + BUILD,
  './assets/cutout.css?v=' + BUILD,
  './assets/cutout-worker.js?v=' + BUILD,
  './assets/config.js?v=' + BUILD,
  './assets/firebase-backend.js?v=' + BUILD,
  './assets/offline.js?v=' + BUILD,
  './assets/drafts.js?v=' + BUILD,
  './assets/zoom.js?v=' + BUILD,
  './assets/media.js?v=' + BUILD,
  './assets/notify.js?v=' + BUILD,
  './assets/push.js?v=' + BUILD,
  './assets/lock.js?v=' + BUILD,
  './assets/stickers.js?v=' + BUILD,
  './assets/favicon.svg?v=' + BUILD,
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
    })
    /* a new build takes over as soon as it is installed. It used to wait for
       every page of the old build to close, which sounds polite and is not: an
       app that is left open - which is how an installed app is used - waits for
       ever and keeps serving the build it was opened with. That is how the
       installed app still had a dead sign-in button a day after the fix
       shipped. The page decides when to reload, not the worker. */
    .then(function () { return self.skipWaiting(); })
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

/* a navigation is the one thing that must never be stale. It is asked for from
   the network with the browser's own HTTP cache stepped over: the host serves
   index.html with a ten-minute max-age, and a plain fetch hands that stale copy
   back without ever asking the network, which is how a refresh could miss a
   whole deploy. The answer is raced against four seconds: a slow connection
   opens the copy already on the device instead of waiting on a blank screen,
   and the network answer still finishes and replaces that copy, so the open
   after it is the new build. Offline is unchanged: no network, the cache
   answers at once. */
var SHELL_WAIT = 4000;

function cachedShell(request) {
  return caches.match(request).then(function (hit) {
    return hit || caches.match('./index.html');
  });
}

function networkFirst(event) {
  var request = event.request;
  var network = fetch(request, { cache: 'no-store' }).then(function (response) {
    if (response && response.status === 200) {
      var copy = response.clone();
      caches.open(CACHE).then(function (cache) { cache.put(request, copy); });
    }
    return response;
  });
  return new Promise(function (resolve) {
    var settled = false;
    var timer = null;
    function done(value) {
      if (settled) return;
      settled = true;
      if (timer) clearTimeout(timer);
      resolve(value);
    }
    timer = setTimeout(function () {
      cachedShell(request).then(function (hit) {
        if (!hit) return;            /* nothing on the device: wait for the network */
        try { event.waitUntil(network.catch(function () {})); } catch (e) {}
        done(hit);
      });
    }, SHELL_WAIT);
    network.then(done, function () {
      cachedShell(request).then(function (hit) { done(hit || Response.error()); });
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
