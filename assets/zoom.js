/* Nokveth Chat — zoom in the picture viewer
 * ---------------------------------------------------------------------------
 * The viewer already opens a picture full screen. This adds the two things a
 * hand reaches for once it is open: pinch or scroll to zoom in, drag to move
 * around the enlarged picture, and double-tap to go back to fit. It is a
 * separate file so the chat controller does not change, and it only ever
 * touches the one <img> inside #lightbox: nothing else on the page moves.
 */
(function () {
  'use strict';

  var img = null, box = null;
  var scale = 1, min = 1, max = 5;
  var x = 0, y = 0;
  var start = null, pinch = null;

  function clamp() {
    /* how far the picture may be dragged: half of what does not fit */
    var w = img.clientWidth || 1, h = img.clientHeight || 1;
    var maxX = Math.max(0, (w * scale - box.clientWidth) / 2);
    var maxY = Math.max(0, (h * scale - box.clientHeight) / 2);
    if (x > maxX) x = maxX;
    if (x < -maxX) x = -maxX;
    if (y > maxY) y = maxY;
    if (y < -maxY) y = -maxY;
  }

  function paint() {
    if (!img) return;
    clamp();
    img.style.transform = 'translate(' + x + 'px,' + y + 'px) scale(' + scale + ')';
    img.style.cursor = scale > 1 ? 'grab' : 'zoom-in';
  }

  function reset() {
    scale = 1; x = 0; y = 0;
    if (img) img.style.transform = '';
    paint();
  }

  function zoomAt(factor, cx, cy) {
    var before = scale;
    scale = Math.min(max, Math.max(min, scale * factor));
    if (scale === before) return;
    /* keep the point under the fingers where it is */
    if (cx != null) {
      var r = img.getBoundingClientRect();
      var ox = cx - (r.left + r.width / 2);
      var oy = cy - (r.top + r.height / 2);
      x -= ox * (scale / before - 1);
      y -= oy * (scale / before - 1);
    }
    paint();
  }

  function distance(touches) {
    var a = touches[0], b = touches[1];
    return Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY);
  }

  function onWheel(ev) {
    if (!img || !img.src) return;
    ev.preventDefault();
    zoomAt(ev.deltaY < 0 ? 1.15 : 1 / 1.15, ev.clientX, ev.clientY);
  }

  function onDouble(ev) {
    ev.preventDefault();
    if (scale > 1) reset();
    else zoomAt(2.2, ev.clientX, ev.clientY);
  }

  function onTouchStart(ev) {
    if (ev.touches.length === 2) {
      pinch = distance(ev.touches);
      return;
    }
    if (ev.touches.length === 1 && scale > 1) {
      start = { x: ev.touches[0].clientX, y: ev.touches[0].clientY, ox: x, oy: y };
    }
  }

  function onTouchMove(ev) {
    if (ev.touches.length === 2 && pinch) {
      ev.preventDefault();
      var d = distance(ev.touches);
      if (d > 0) zoomAt(d / pinch, (ev.touches[0].clientX + ev.touches[1].clientX) / 2,
        (ev.touches[0].clientY + ev.touches[1].clientY) / 2);
      pinch = d;
      return;
    }
    if (start && ev.touches.length === 1 && scale > 1) {
      ev.preventDefault();
      x = start.ox + (ev.touches[0].clientX - start.x);
      y = start.oy + (ev.touches[0].clientY - start.y);
      paint();
    }
  }

  function onTouchEnd(ev) {
    if (ev.touches.length < 2) pinch = null;
    if (!ev.touches.length) start = null;
  }

  function onMouseDown(ev) {
    if (scale <= 1) return;
    start = { x: ev.clientX, y: ev.clientY, ox: x, oy: y };
    img.style.cursor = 'grabbing';
    ev.preventDefault();
  }
  function onMouseMove(ev) {
    if (!start) return;
    x = start.ox + (ev.clientX - start.x);
    y = start.oy + (ev.clientY - start.y);
    paint();
  }
  function onMouseUp() {
    start = null;
    if (img) img.style.cursor = scale > 1 ? 'grab' : 'zoom-in';
  }

  function start2() {
    box = document.getElementById('lightbox');
    img = document.getElementById('lightboxImg');
    if (!box || !img) return;

    box.addEventListener('wheel', onWheel, { passive: false });
    img.addEventListener('dblclick', onDouble);
    box.addEventListener('touchstart', onTouchStart, { passive: true });
    box.addEventListener('touchmove', onTouchMove, { passive: false });
    box.addEventListener('touchend', onTouchEnd);
    box.addEventListener('touchcancel', onTouchEnd);
    img.addEventListener('mousedown', onMouseDown);
    document.addEventListener('mousemove', onMouseMove);
    document.addEventListener('mouseup', onMouseUp);

    /* a new picture, or the viewer closing, starts from fit again */
    if (window.MutationObserver) {
      new MutationObserver(function () {
        if (box.hidden) reset();
      }).observe(box, { attributes: true, attributeFilter: ['hidden'] });
    }
    img.addEventListener('load', reset);
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start2);
  else start2();
})();
