/* ==========================================================================
   Nokveth Chat - the opening
   The mark draws itself, the name comes up out of a blur, a thin line fills,
   and it is gone. It is a layer over the app, never a gate in front of it: the
   app boots underneath the whole time, and the whole thing is over inside a
   second. A second visit in the same session gets nothing at all.
   ========================================================================== */
(function () {
  'use strict';

  var SHOW = 900;      /* the whole opening, from first paint */
  var FADE = 240;      /* how long it takes to leave */

  var started = Date.now();
  var el = null;
  var done = false;
  var reduced = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  var returning = false;
  try { returning = sessionStorage.getItem('nokveth.splash') === '1'; } catch (e) {}

  /* a return visit in the same session: no opening at all */
  if (returning) {
    window.NokvethSplash = { ready: function () {}, finish: function () {} };
    return;
  }

  function build() {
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
    try { sessionStorage.setItem('nokveth.splash', '1'); } catch (e) {}
    if (!el) return;
    el.classList.add('out');
    setTimeout(function () {
      if (el && el.parentNode) el.parentNode.removeChild(el);
      el = null;
    }, reduced ? 80 : FADE);
  }

  function start() {
    if (!document.body) return;
    build();
    /* one timer, no waiting on the app: the opening is decoration, and the app
       has been loading underneath it the whole time */
    setTimeout(finish, Math.max(120, SHOW - (Date.now() - started)));
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start);
  else start();

  window.NokvethSplash = {
    ready: function () { /* kept for the app's call; the opening no longer waits */ },
    finish: finish
  };
})();
