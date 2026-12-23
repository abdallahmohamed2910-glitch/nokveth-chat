/* Nokveth Chat — the room's own scripts, fetched when the room is reached.
 * ---------------------------------------------------------------------------
 * The sign-in screen needs nine files. Everything else — the emoji picker and
 * its 2.8 MB sprite, the games, the calls, the dashboard, the plans, the
 * player, the gallery, the cutout, the composer, notifications — used to run
 * before the sign-in text could paint, and on a phone that was most of the
 * wait. None of it is on screen until somebody is signing in or signed in, so
 * none of it is in index.html any more: it is here, in the order the old
 * script tags had it, and the app asks for it at the moment it needs it.
 *
 * The files are still in the service worker's shell list, so on a second visit
 * this is a cache read, not a download.
 */
(function () {
  'use strict';
  if (window.NokvethLater) return;

  var V = '109';

  var SCRIPTS = [
    'assets/emoji-data.js',
    'assets/lottie-index.js',
    'assets/anim-index.js',
    'assets/emoji-inline.js',
    'assets/composer.js',
    'assets/emoji.js',
    'assets/stickers.js',
    'assets/media.js',
    'assets/notify.js',
    'assets/push.js',
    'assets/dash.js',
    'assets/plans-owner.js',
    'assets/recorder.js',
    'assets/calls.js',
    'assets/emoji-custom.js',
    'assets/cutout.js',
    'assets/drafts.js',
    'assets/zoom.js',
    'assets/player.js',
    'assets/gallery.js',
    'assets/sound.js',
    'assets/games.js',
    'assets/games-solo.js',
    'assets/games-online.js',
    'assets/games-owner.js'
  ];

  var STYLES = ['assets/emoji.css', 'assets/cutout.css'];

  var started = null, done = false, waiters = [];

  function after() {
    if (done) return;
    done = true;
    var list = waiters;
    waiters = [];
    list.forEach(function (fn) { try { fn(); } catch (e) {} });
  }

  function load() {
    if (done) return Promise.resolve();
    if (started) return started;
    loadStyles();
    started = new Promise(function (resolve) {
      var i = 0;
      (function next() {
        if (i >= SCRIPTS.length) { after(); return resolve(); }
        var s = document.createElement('script');
        /* async = false keeps them in this order even where the browser would
           otherwise run them as they arrive */
        s.async = false;
        s.src = SCRIPTS[i] + '?v=' + V;
        i += 1;
        s.onload = s.onerror = next;
        (document.head || document.documentElement).appendChild(s);
      })();
    });
    return started;
  }

  function loadStyles() {
    STYLES.forEach(function (href) {
      var l = document.createElement('link');
      l.rel = 'stylesheet';
      l.href = href + '?v=' + V;
      (document.head || document.documentElement).appendChild(l);
    });
  }

  /* the first touch of the sign-in form is the earliest honest signal that
     this person is going to need the room: the files come down while they
     type, not after they press the button */
  function arm() {
    var once = function () {
      document.removeEventListener('pointerdown', once, true);
      document.removeEventListener('keydown', once, true);
      document.removeEventListener('input', once, true);
      load();
    };
    document.addEventListener('pointerdown', once, true);
    document.addEventListener('keydown', once, true);
    document.addEventListener('input', once, true);
  }

  window.NokvethLater = {
    load: load,
    isReady: function () { return done; },
    whenReady: function (fn) { if (done) { try { fn(); } catch (e) {} } else waiters.push(fn); }
  };

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', arm);
  else arm();
})();
