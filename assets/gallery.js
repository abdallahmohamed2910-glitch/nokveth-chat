/* ==========================================================================
   Nokveth Chat - the photo gallery
   Every picture in the room is one gallery: open one and the rest come along,
   with the wheel or two fingers to zoom, a drag to move, arrows to step
   between them, a counter, and the original one tap away.
   ========================================================================== */
(function () {
  'use strict';

  var root = null;
  var items = [];
  var at = 0;
  var zoom = 1;
  var panX = 0;
  var panY = 0;

  function ar() { return !window.NokvethI18n || window.NokvethI18n.lang() === 'ar'; }
  function L(en, arText) { return ar() ? arText : en; }
  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }

  function build() {
    if (root && document.body.contains(root)) return root;
    root = document.createElement('div');
    root.id = 'galleryRoot';
    root.className = 'gal-root';
    root.setAttribute('hidden', '');
    root.innerHTML =
      '<div class="gal-scrim" id="galScrim"></div>' +
      '<div class="gal-top">' +
        '<span class="gal-count" id="galCount" dir="ltr"></span>' +
        '<span class="gal-gap"></span>' +
        '<button type="button" class="gal-btn" id="galZoomOut" aria-label="' + esc(L('Zoom out', 'تصغير')) + '">−</button>' +
        '<button type="button" class="gal-btn" id="galZoomIn" aria-label="' + esc(L('Zoom in', 'تكبير')) + '">+</button>' +
        '<button type="button" class="gal-btn" id="galReset" aria-label="' + esc(L('Fit to screen', 'ملء الشاشة')) + '">⤢</button>' +
        '<a class="gal-btn" id="galDl" download aria-label="' + esc(L('Download the original', 'تنزيل الأصل')) + '">' +
          '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 4v10M8 11l4 4 4-4"/><path d="M4 19h16"/></svg></a>' +
        '<button type="button" class="gal-btn" id="galClose" aria-label="' + esc(L('Close', 'إغلاق')) + '">✕</button>' +
      '</div>' +
      '<div class="gal-stage" id="galStage"><img id="galImg" alt=""></div>' +
      '<button type="button" class="gal-nav prev" id="galPrev" aria-label="' + esc(L('Previous photo', 'الصورة السابقة')) + '">‹</button>' +
      '<button type="button" class="gal-nav next" id="galNext" aria-label="' + esc(L('Next photo', 'الصورة التالية')) + '">›</button>';
    document.body.appendChild(root);
    wire();
    return root;
  }

  function apply() {
    var img = root.querySelector('#galImg');
    img.style.transform = 'translate(' + panX + 'px,' + panY + 'px) scale(' + zoom + ')';
    img.style.cursor = zoom > 1 ? 'grab' : 'zoom-in';
  }

  function reset() { zoom = 1; panX = 0; panY = 0; apply(); }

  function show(i) {
    if (!items.length) return;
    at = (i + items.length) % items.length;
    var item = items[at];
    var img = root.querySelector('#galImg');
    img.src = item.src;
    img.alt = item.name || '';
    root.querySelector('#galCount').textContent = (at + 1) + ' / ' + items.length;
    var dl = root.querySelector('#galDl');
    dl.href = item.original || item.src;
    dl.setAttribute('download', item.name || 'photo.jpg');
    root.querySelector('#galPrev').disabled = items.length < 2;
    root.querySelector('#galNext').disabled = items.length < 2;
    reset();
  }

  function wire() {
    root.querySelector('#galClose').addEventListener('click', close);
    root.querySelector('#galScrim').addEventListener('click', close);
    root.querySelector('#galPrev').addEventListener('click', function () { show(at - 1); });
    root.querySelector('#galNext').addEventListener('click', function () { show(at + 1); });
    root.querySelector('#galZoomIn').addEventListener('click', function () { zoom = Math.min(5, zoom + 0.35); apply(); });
    root.querySelector('#galZoomOut').addEventListener('click', function () { zoom = Math.max(1, zoom - 0.35); if (zoom === 1) { panX = 0; panY = 0; } apply(); });
    root.querySelector('#galReset').addEventListener('click', reset);

    var stage = root.querySelector('#galStage');
    stage.addEventListener('wheel', function (ev) {
      ev.preventDefault();
      var next = zoom * (ev.deltaY < 0 ? 1.12 : 0.89);
      zoom = Math.max(1, Math.min(5, next));
      if (zoom === 1) { panX = 0; panY = 0; }
      apply();
    }, { passive: false });

    var dragging = false, startX = 0, startY = 0, baseX = 0, baseY = 0;
    stage.addEventListener('pointerdown', function (ev) {
      if (zoom <= 1) return;
      dragging = true;
      startX = ev.clientX; startY = ev.clientY; baseX = panX; baseY = panY;
      stage.setPointerCapture(ev.pointerId);
      stage.querySelector('#galImg').style.cursor = 'grabbing';
    });
    stage.addEventListener('pointermove', function (ev) {
      if (!dragging) return;
      panX = baseX + (ev.clientX - startX);
      panY = baseY + (ev.clientY - startY);
      apply();
    });
    stage.addEventListener('pointerup', function () { dragging = false; apply(); });

    /* two fingers: pinch to zoom, exactly like a photo app */
    var pinch = null;
    stage.addEventListener('touchstart', function (ev) {
      if (ev.touches.length === 2) {
        pinch = { dist: distOf(ev.touches), zoom: zoom };
      }
    }, { passive: true });
    stage.addEventListener('touchmove', function (ev) {
      if (ev.touches.length === 2 && pinch) {
        ev.preventDefault();
        var ratio = distOf(ev.touches) / pinch.dist;
        zoom = Math.max(1, Math.min(5, pinch.zoom * ratio));
        apply();
      }
    }, { passive: false });
    stage.addEventListener('touchend', function () { pinch = null; }, { passive: true });

    /* a double tap or double click toggles between fit and 2x */
    stage.addEventListener('dblclick', function () {
      if (zoom > 1) reset();
      else { zoom = 2; apply(); }
    });
  }

  function distOf(touches) {
    var dx = touches[0].clientX - touches[1].clientX;
    var dy = touches[0].clientY - touches[1].clientY;
    return Math.sqrt(dx * dx + dy * dy) || 1;
  }

  function onKey(ev) {
    if (!root || root.hasAttribute('hidden')) return;
    if (ev.key === 'Escape') { ev.preventDefault(); close(); return; }
    if (ev.key === 'ArrowRight') { ev.preventDefault(); show(at - 1); return; }
    if (ev.key === 'ArrowLeft') { ev.preventDefault(); show(at + 1); return; }
    if (ev.key === '+' || ev.key === '=') { zoom = Math.min(5, zoom + 0.35); apply(); return; }
    if (ev.key === '-') { zoom = Math.max(1, zoom - 0.35); apply(); return; }
  }

  function open(list, index) {
    build();
    items = list && list.length ? list : [];
    if (!items.length) return;
    root.removeAttribute('hidden');
    document.body.classList.add('gal-open');
    show(index || 0);
    document.addEventListener('keydown', onKey, true);
  }

  function close() {
    if (!root) return;
    root.setAttribute('hidden', '');
    var img = root.querySelector('#galImg');
    if (img) img.removeAttribute('src');
    document.body.classList.remove('gal-open');
    document.removeEventListener('keydown', onKey, true);
  }

  /* every picture in the room, in the order they were sent */
  function fromElement(el) {
    var all = Array.prototype.map.call(document.querySelectorAll('.media-frame[data-kind="image"] img.chat-img'), function (img) {
      return {
        src: img.getAttribute('data-full') || img.getAttribute('src'),
        name: img.getAttribute('alt') || 'photo.jpg',
        original: img.getAttribute('data-full') || img.getAttribute('src')
      };
    }).filter(function (x) { return x.src; });
    var mine = el.getAttribute('data-full') || el.getAttribute('src');
    var index = 0;
    for (var i = 0; i < all.length; i++) if (all[i].src === mine) index = i;
    open(all, index);
  }

  document.addEventListener('click', function (ev) {
    var frame = ev.target.closest && ev.target.closest('.media-frame[data-kind="image"]');
    if (!frame) return;
    var img = frame.querySelector('img');
    if (!img) return;
    ev.preventDefault();
    ev.stopPropagation();
    fromElement(img);
  }, true);

  window.NokvethGallery = { open: open, close: close, fromElement: fromElement };
})();
