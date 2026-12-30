/* ---------- the opening ----------
 * The splash itself is markup in index.html, so it is painted with the first
 * frame of the page: nothing is added by a script after the app has already
 * shown through. This file owns only the end of it.
 *
 * The cover leaves on one animation of three seconds, and the node is dropped
 * the moment that animation ends - so the app is never covered a frame longer
 * than three seconds, and nothing flashes when the cover goes. A device that
 * asks for reduced motion gets no movement at all: the mark and the name are
 * simply there, the cover fades out at the end, and the clock is the same. */
!function () {
  "use strict";
  if (window.__nokvethSplashLoaded) return;
  window.__nokvethSplashLoaded = true;
  var el = document.getElementById('nkSplash');
  var done = false;
  /* the clock starts where the markup is: the cover is on screen from the
     first frame, so the three seconds are counted from here, not from the
     moment a later callback happens to run */
  var t0 = (window.performance && performance.now) ? performance.now() : Date.now();
  function left(ms) {
    var now = (window.performance && performance.now) ? performance.now() : Date.now();
    return Math.max(0, Math.round(t0 + ms - now));
  }
  var reduced = false;
  try { reduced = !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches); } catch (e) {}
  function drop() {
    if (done) return;
    done = true;
    try { if (el && el.parentNode) el.parentNode.removeChild(el); } catch (e) {}
    el = null;
  }
  /* the opening belongs to a cold start. A page that comes back from the back
     forward cache, or a tab that was only in the background, is not a cold
     start: the cover goes at once and the app is simply there. */
  function dismissNow() {
    if (done || !el) return;
    try { el.className += ' nk-out'; } catch (e) {}
    setTimeout(drop, 170);
  }
  window.addEventListener('pageshow', function (ev) {
    if (ev && ev.persisted) dismissNow();
  });
  document.addEventListener('visibilitychange', function () {
    if (!document.hidden) dismissNow();
  });
  function start() {
    if (!el) return;
    /* the first frame the page painted is the moment the cover appeared, and
       it is the only honest place to count three seconds from */
    try {
      var paints = window.performance && performance.getEntriesByType ? performance.getEntriesByType('paint') : null;
      if (paints && paints.length) t0 = paints[0].startTime;
    } catch (e) {}
    if (reduced) {
      setTimeout(function () { if (el) el.className += ' nk-out'; }, left(2820));
      setTimeout(drop, left(3000));
      return;
    }
    el.addEventListener('animationend', function (ev) {
      /* an animation that ends almost at once was not the three second one:
         a media query swapped it, and it must not take the cover with it */
      if (ev.target !== el || ev.elapsedTime < 2.9) return;
      drop();
    });
    /* a background tab, an engine that never fires animationend, or a page
       that lost its animations: the cover still gives the page back */
    setTimeout(drop, 3060);
  }
  if (el) {
    if (document.readyState === 'complete' || document.readyState === 'interactive') {
      requestAnimationFrame(function () { requestAnimationFrame(start); });
    } else {
      document.addEventListener('DOMContentLoaded', function () {
        requestAnimationFrame(function () { requestAnimationFrame(start); });
      }, { once: true });
    }
  }
  /* the app asks these two when it wires itself up. The opening no longer ends
     on either of them: it ends on its own three seconds. */
  window.NokvethSplash = { ready: function () {}, finish: function () {} };
  document.addEventListener('submit', function (e) {
    window.__nokvethWired || e.preventDefault();
  }, true);
}();
/* ---------- a boot that never finishes has to say so ----------
 * The submit guard above cancels every form submit until the app has finished
 * wiring itself. When wiring never finishes, that guard turns the sign-in form
 * into buttons that do nothing and say nothing: a person presses sign in, gets
 * no answer, and presses again. That is the worst state this page can be in, so
 * after twelve seconds - or the moment a blocked submit happens - the page says
 * it in Arabic and offers the one thing that helps. */
!function () {
  var shown = false;
  function say() {
    if (shown || window.__nokvethWired) return;
    shown = true;
    var el = document.getElementById('bootStuck');
    if (!el) {
      el = document.createElement('div');
      el.id = 'bootStuck';
      el.className = 'boot-stuck';
      el.setAttribute('role', 'alert');
      el.innerHTML = '<p>التطبيق مكملش التحميل. حدّث الصفحة وجرّب تاني.</p>' +
        '<button type="button" id="bootReload">حدّث الصفحة</button>';
      (document.body || document.documentElement).appendChild(el);
      var b = document.getElementById('bootReload');
      if (b) b.addEventListener('click', function () { location.reload(); });
    }
    el.hidden = false;
  }
  window.NokvethBootStuck = say;
  setTimeout(say, 12000);
  document.addEventListener('submit', function () {
    if (window.__nokvethWired) return;
    setTimeout(say, 1500);
  }, true);
}();
