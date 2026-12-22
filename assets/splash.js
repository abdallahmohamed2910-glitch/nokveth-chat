/* ==========================================================================
   Nokveth Chat - the opening
   The mark draws itself, the name comes up out of a blur, a thin line fills,
   and it is gone. It is a layer over the app, never a gate in front of it: the
   app boots underneath the whole time.

   One opening, once per visitor. A second visit on this device gets nothing at
   all - not on a reload, not on a navigation, not from the service worker's
   cached copy. If this file ever ends up on the page twice, or the page carries
   an older opening of its own, only one of them survives: the copy already in
   the DOM is removed before this one is built.
   ========================================================================== */
(function () {
  'use strict';

  /* a duplicate <script> tag must not build a second opening */
  if (window.__nokvethSplashLoaded) return;
  window.__nokvethSplashLoaded = true;

  var SHOW = 5000;      /* how long the opening stays, at the very least */
  var FADE = 240;       /* how long it takes to leave */
  var KEY = 'nokveth.splash.v2';

  var api = { ready: function () {}, finish: function () {} };

  /* anything at all going wrong here must leave the site usable, so the whole
     thing is one guarded block that gives up quietly */
  try {
    var seen = false;
    try { seen = localStorage.getItem(KEY) === '1'; } catch (e) {}
    if (seen) { window.NokvethSplash = api; return; }

    var started = Date.now();
    var el = null;
    var done = false;
    var reduced = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    function clearOlder() {
      /* an older opening in the markup, or one built by a copy of this file
         that ran before: there is only ever room for one */
      var old = document.querySelectorAll('#splash, .splash');
      Array.prototype.forEach.call(old, function (n) {
        if (n && n.parentNode) n.parentNode.removeChild(n);
      });
    }

    function build() {
      if (!document.body || el) return;
      clearOlder();
      el = document.createElement('div');
      el.id = 'splash';
      el.className = 'splash' + (reduced ? ' still' : '');
      el.setAttribute('aria-hidden', 'true');
      el.innerHTML =
        '<div class="sp-wrap">' +
          '<svg class="sp-mark" viewBox="0 0 64 64" fill="none" aria-hidden="true">' +
            '<path class="sp-n" d="M16 50V14l32 36V14" stroke="currentColor" stroke-width="6" ' +
              'stroke-linecap="round" stroke-linejoin="round"/>' +
          '</svg>' +
          '<div class="sp-name">Nokveth</div>' +
          '<div class="sp-line"><i></i></div>' +
        '</div>';
      document.body.appendChild(el);
    }

    function finish() {
      if (done) return;
      done = true;
      try { localStorage.setItem(KEY, '1'); } catch (e) {}
      if (!el) return;
      el.classList.add('out');
      setTimeout(function () {
        if (el && el.parentNode) el.parentNode.removeChild(el);
        el = null;
      }, reduced ? 80 : FADE);
    }

    function start() {
      try {
        if (!document.body) return;
        build();
        /* one timer, no waiting on the app: the opening is decoration, and the
           app has been loading underneath it the whole time */
        setTimeout(finish, Math.max(200, SHOW - (Date.now() - started)));
      } catch (e) {
        try { finish(); } catch (e2) {}
      }
    }

    api = { ready: function () { /* the app's call; the opening never waits */ }, finish: finish };

    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start);
    else start();
  } catch (e) {
    api = { ready: function () {}, finish: function () {} };
  }

  window.NokvethSplash = api;
})();
