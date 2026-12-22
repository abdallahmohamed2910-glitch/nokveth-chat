/* Nokveth Chat — frame guard
 * ---------------------------------------------------------------------------
 * The page refuses to run inside somebody else's frame. This is the page's
 * own clickjacking guard: the CSP in index.html asks for the same thing
 * (frame-ancestors), but a policy delivered in a <meta> tag is ignored for
 * that one directive, so the browser is told here as well.
 *
 * Nothing on this site is ever meant to be embedded, so a page that finds
 * itself in a frame blanks itself instead of offering a real sign-in button
 * or a real delete button to whoever is holding the frame.
 */
(function () {
  'use strict';
  var framed = false;
  try {
    framed = window.top !== window.self;
  } catch (e) {
    /* a cross-origin parent cannot be read at all, which is itself the answer */
    framed = true;
  }
  if (!framed) return;

  window.__nokvethFramed = true;
  function blank() {
    try {
      var root = document.documentElement;
      while (root.firstChild) root.removeChild(root.firstChild);
      var body = document.createElement('body');
      body.style.cssText = 'margin:0;height:100vh;display:flex;align-items:center;justify-content:center;' +
        'background:#0a0a0c;color:#e7e7ea;font:16px/1.5 system-ui,sans-serif;text-align:center;padding:24px';
      body.textContent = 'Open Nokveth Chat in its own tab.';
      root.appendChild(body);
    } catch (e) {}
  }
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', blank);
  } else {
    blank();
  }
})();
