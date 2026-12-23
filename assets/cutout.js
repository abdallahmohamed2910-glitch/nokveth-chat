/* Nokveth Chat — cut a photo out of its background.
 * ---------------------------------------------------------------------------
 * Two ways to get a transparent sticker, on one screen, with no second app:
 * the phone does the first pass on its own (a small model, no server, no
 * account, nothing uploaded), and a brush fixes whatever the model got wrong.
 * Undo, brush size and zoom are there because a brush without them is useless
 * on a phone.
 *
 * Everything the network pays for is fetched once and cached by the service
 * worker: the weights (4.6 MB) and the wasm runtime (11 MB), and only when
 * somebody actually taps "remove background" for the first time.
 *
 *   NokvethCutout.open(fileOrBitmap, {
 *     mode: 'sticker' | 'emoji',
 *     name: 'suggested name',
 *     onDone: function (canvas, info) {}      info = { name, shared }
 *   })
 */
(function () {
  'use strict';

  var BASE = (function () {
    var s = document.currentScript;
    var src = (s && s.src) || 'assets/cutout.js';
    return src.replace(/[^/]*$/, '');
  })();

  var MODEL = BASE + 'models/u2netp.onnx';
  var ORT_JS = BASE + 'ort/ort.wasm.min.js';
  var ORT_DIR = BASE + 'ort/';
  var WORKER = BASE + 'cutout-worker.js';
  var MAX_EDGE = 1600;      /* the same ceiling the photo uploader uses */

  function ar() { return !window.NokvethI18n || window.NokvethI18n.lang() === 'ar'; }
  function t(a, e) { return ar() ? a : e; }
  function esc(s) {
    return String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;')
      .replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  }

  /* ---------------- the worker ---------------- */

  var worker = null;
  var seq = 0;
  var waiting = {};
  var readyPromise = null;
  var readyMs = 0;

  function spawn() {
    if (worker) return worker;
    worker = new Worker(WORKER);
    worker.onmessage = function (ev) {
      var msg = ev.data || {};
      var job = waiting[msg.id];
      if (!job) return;
      if (msg.type === 'progress') {
        if (job.onProgress) job.onProgress(msg);
        return;
      }
      delete waiting[msg.id];
      if (msg.type === 'error') job.reject(new Error(msg.message || 'cutout'));
      else if (msg.type === 'ready') job.resolve(msg);
      else if (msg.type === 'mask') job.resolve(msg);
    };
    worker.onerror = function () {
      Object.keys(waiting).forEach(function (k) {
        waiting[k].reject(new Error('worker'));
        delete waiting[k];
      });
    };
    return worker;
  }

  function ask(message, transfer, onProgress) {
    var w = spawn();
    var id = 'c' + (++seq);
    return new Promise(function (resolve, reject) {
      waiting[id] = { resolve: resolve, reject: reject, onProgress: onProgress };
      message.id = id;
      w.postMessage(message, transfer || []);
    });
  }

  /* one download per page: the browser and the service worker keep both files */
  function ready(onProgress) {
    if (readyPromise) return readyPromise;
    readyPromise = ask({
      type: 'init', ortUrl: ORT_JS, wasmDir: ORT_DIR, modelUrl: MODEL
    }, [], onProgress).then(function (msg) {
      readyMs = msg.ms || 0;
      return true;
    }).catch(function (err) {
      readyPromise = null;      /* a second try is allowed after a failure */
      throw err;
    });
    return readyPromise;
  }

  function cut(bitmap, onProgress) {
    return ask({ type: 'cut', bitmap: bitmap }, [bitmap], onProgress);
  }

  /* ---------------- pixels ---------------- */

  function canvasOf(w, h) {
    var c = document.createElement('canvas');
    c.width = Math.max(1, Math.round(w));
    c.height = Math.max(1, Math.round(h));
    return c;
  }

  function decode(source) {
    if (window.createImageBitmap) {
      if (source instanceof Blob) {
        return createImageBitmap(source, { imageOrientation: 'from-image' })
          .catch(function () { return createImageBitmap(source); });
      }
      if (typeof ImageBitmap !== 'undefined' && source instanceof ImageBitmap) return Promise.resolve(source);
      return createImageBitmap(source);
    }
    return new Promise(function (resolve, reject) {
      var img = new Image();
      var url = URL.createObjectURL(source);
      img.onload = function () { URL.revokeObjectURL(url); resolve(img); };
      img.onerror = function () { URL.revokeObjectURL(url); reject(new Error('image')); };
      img.src = url;
    });
  }

  /* the model answers 320x320; this turns that into an alpha mask at the
     photo's own size, with the haze near zero pushed away so the edge is not
     a grey halo */
  function maskCanvas(mask, size, w, h) {
    var small = canvasOf(size, size);
    var sctx = small.getContext('2d');
    var img = sctx.createImageData(size, size);
    var d = img.data;
    for (var i = 0, j = 0; i < mask.length; i++, j += 4) {
      var a = mask[i];
      a = a <= 0.06 ? 0 : a >= 0.94 ? 1 : (a - 0.06) / 0.88;
      a = a * a * (3 - 2 * a);                 /* smoothstep: a clean edge */
      d[j] = 255; d[j + 1] = 255; d[j + 2] = 255; d[j + 3] = Math.round(a * 255);
    }
    sctx.putImageData(img, 0, 0);

    var out = canvasOf(w, h);
    var ctx = out.getContext('2d');
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(small, 0, 0, out.width, out.height);
    return out;
  }

  function fullMask(w, h) {
    var c = canvasOf(w, h);
    var ctx = c.getContext('2d');
    ctx.fillStyle = '#fff';
    ctx.fillRect(0, 0, w, h);
    return c;
  }

  function compose(image, mask) {
    var out = canvasOf(image.width, image.height);
    var ctx = out.getContext('2d');
    ctx.drawImage(image, 0, 0);
    ctx.globalCompositeOperation = 'destination-in';
    ctx.drawImage(mask, 0, 0);
    ctx.globalCompositeOperation = 'source-over';
    return out;
  }

  /* the graph takes a square 320. Resizing here, from the original bitmap with
     the browser's own high-quality filter, matters more than it sounds: a cheap
     downscale turns a face into noise and the mask collapses onto one eye.
     Measured: a cheap resize left 177k of 307k input values away from a
     reference resize and the mask covered 1% of the frame; this one is within
     0.3 and covers the face. */
  function smallBitmap(source) {
    if (window.createImageBitmap) {
      return createImageBitmap(source, {
        resizeWidth: 320, resizeHeight: 320, resizeQuality: 'high'
      }).catch(function () {
        return createImageBitmap(source);
      });
    }
    return Promise.resolve(source);
  }

  /* where the subject actually is, read from the composed picture: the same
     alpha that goes into the file, not the model's idea of an edge. Whatever
     is left after the brush counts too, so a trimmed piece fills its tile
     instead of sitting small in the middle of empty space. */
  function contentBox(cut) {
    var w = cut.width, h = cut.height;
    var pw = Math.max(1, Math.min(240, w));
    var ph = Math.max(1, Math.round(pw * h / w));
    var probe = canvasOf(pw, ph);
    var pctx = probe.getContext('2d');
    pctx.drawImage(cut, 0, 0, pw, ph);
    var d = pctx.getImageData(0, 0, pw, ph).data;
    var minX = pw, minY = ph, maxX = -1, maxY = -1;
    for (var y = 0; y < ph; y++) {
      for (var x = 0; x < pw; x++) {
        if (d[(y * pw + x) * 4 + 3] > 12) {
          if (x < minX) minX = x;
          if (x > maxX) maxX = x;
          if (y < minY) minY = y;
          if (y > maxY) maxY = y;
        }
      }
    }
    if (maxX < 0) return { x: 0, y: 0, w: w, h: h };
    var sx = w / pw, sy = h / ph;
    return {
      x: Math.max(0, Math.floor(minX * sx)),
      y: Math.max(0, Math.floor(minY * sy)),
      w: Math.min(w, Math.ceil((maxX - minX + 1) * sx)),
      h: Math.min(h, Math.ceil((maxY - minY + 1) * sy))
    };
  }

  /* the square that gets saved: cropped to what is left, then scaled to fill.
     A tall piece fills the height, a wide piece fills the width, and the tile
     never changes size. When the cut already covers the frame it is placed as
     it is: blowing a whole photo up to fill a padded square would eat its
     edges for nothing. */
  function squareOut(image, mask, target) {
    var cut = compose(image, mask);
    var box = contentBox(cut);
    var out = canvasOf(target, target);
    var ctx = out.getContext('2d');
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';

    var full = box.w >= cut.width * 0.97 && box.h >= cut.height * 0.97;
    if (full) {
      var f = Math.min(target / cut.width, target / cut.height);
      var fw = cut.width * f, fh = cut.height * f;
      ctx.drawImage(cut, (target - fw) / 2, (target - fh) / 2, fw, fh);
      return out;
    }

    var pad = Math.round(target * 0.04);
    var scale = Math.min((target - pad * 2) / box.w, (target - pad * 2) / box.h);
    var dw = box.w * scale, dh = box.h * scale;
    ctx.drawImage(cut, box.x, box.y, box.w, box.h, (target - dw) / 2, (target - dh) / 2, dw, dh);
    return out;
  }

  /* ---------------- the editor ---------------- */

  function open(source, opts) {
    opts = opts || {};
    var mode = opts.mode === 'emoji' ? 'emoji' : 'sticker';

    decode(source).then(function (bitmap) {
      var scale = Math.min(1, MAX_EDGE / Math.max(bitmap.width, bitmap.height));
      var W = Math.max(1, Math.round(bitmap.width * scale));
      var H = Math.max(1, Math.round(bitmap.height * scale));

      var image = canvasOf(W, H);
      image.getContext('2d').drawImage(bitmap, 0, 0, W, H);

      var mask = canvasOf(W, H);          /* the live alpha mask */
      var mctx = mask.getContext('2d');
      var base = fullMask(W, H);          /* what "auto" last produced */
      mctx.drawImage(base, 0, 0);

      var strokes = [];
      var tool = 'erase';
      var brush = Math.round(Math.max(14, Math.min(W, H) * 0.07));
      var zoom = 1, panX = 0, panY = 0;
      var busy = false;
      var comparing = false;

      var root = document.createElement('div');
      root.className = 'cut-scrim';
      root.innerHTML =
        '<div class="cut-sheet" role="dialog" aria-modal="true">' +
          '<div class="cut-head">' +
            '<span class="cut-result" title="' + t('شكل الستيكر في الشات', 'How it will look') + '">' +
              '<img alt="" width="40" height="40">' +
            '</span>' +
            '<h3>' + t('قص الصورة', 'Cut it out') + '</h3>' +
            '<button type="button" class="cut-x" aria-label="' + t('إغلاق', 'Close') + '">✕</button>' +
          '</div>' +
          '<div class="cut-stage">' +
            '<div class="cut-frame"><canvas class="cut-canvas"></canvas></div>' +
            '<div class="cut-busy" hidden><span class="cut-busy-text"></span>' +
              '<i class="cut-bar"><b></b></i></div>' +
            '<span class="cut-brush-dot"></span>' +
            '<button type="button" class="cut-compare" title="' + t('شوف الأصل', 'See the photo') + '">' +
              t('الأصل', 'Photo') + '</button>' +
            '<button type="button" class="cut-unzoom" hidden>' + t('الحجم الأصلي', 'Fit') + '</button>' +
          '</div>' +
          '<div class="cut-tools">' +
            '<button type="button" class="cut-tool on" data-tool="erase">' + t('امسح', 'Erase') + '</button>' +
            '<button type="button" class="cut-tool" data-tool="restore">' + t('رجّع', 'Restore') + '</button>' +
            '<label class="cut-brush">' +
              '<input type="range" min="8" max="120" step="1" value="' + brush + '" aria-label="' + t('حجم الفرشاة', 'Brush size') + '">' +
            '</label>' +
            '<button type="button" class="cut-tool cut-icon" data-act="undo" disabled aria-label="' + t('تراجع', 'Undo') + '" title="' + t('تراجع', 'Undo') + '">' +
              '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 9h11a4.5 4.5 0 0 1 0 9H9"/><path d="M8 5 4 9l4 4"/></svg>' +
            '</button>' +
            '<button type="button" class="cut-tool" data-act="auto">' + t('تلقائي', 'Auto') + '</button>' +
          '</div>' +
          (mode === 'sticker'
            ? '<div class="cut-foot">' +
                '<input class="cut-name" maxlength="40" value="' + esc(opts.name || 'sticker') + '" aria-label="' + t('اسم الستيكر', 'Sticker name') + '">' +
                '<button type="button" class="cut-scope" data-shared="0">' + t('ليّا بس', 'Only me') + '</button>' +
              '</div>'
            : '') +
          '<div class="cut-actions">' +
            '<button type="button" class="btn ghost cut-cancel">' + t('إلغاء', 'Cancel') + '</button>' +
            '<button type="button" class="btn primary cut-save">' +
              (mode === 'emoji' ? t('استخدمه إيموجي', 'Use as emoji') : t('حفظ الستيكر', 'Save sticker')) +
            '</button>' +
          '</div>' +
        '</div>';
      document.body.appendChild(root);

      var sheet = root.querySelector('.cut-sheet');
      var view = root.querySelector('.cut-canvas');
      var frame = root.querySelector('.cut-frame');
      var busyBox = root.querySelector('.cut-busy');
      var busyText = root.querySelector('.cut-busy-text');
      var busyBar = root.querySelector('.cut-bar b');
      var undoBtn = root.querySelector('[data-act="undo"]');
      var autoBtn = root.querySelector('[data-act="auto"]');
      var unzoom = root.querySelector('.cut-unzoom');
      var saveBtn = root.querySelector('.cut-save');
      var scopeBtn = root.querySelector('.cut-scope');
      var nameInput = root.querySelector('.cut-name');
      var brushDot = root.querySelector('.cut-brush-dot');
      var resultImg = root.querySelector('.cut-result img');
      var previewTimer = 0;
      var range = root.querySelector('.cut-brush input');

      view.width = W;
      view.height = H;
      var vctx = view.getContext('2d');
      var shared = false;

      function paint() {
        vctx.setTransform(1, 0, 0, 1, 0, 0);
        vctx.clearRect(0, 0, W, H);
        vctx.drawImage(image, 0, 0);
        if (!comparing) {
          vctx.globalCompositeOperation = 'destination-in';
          vctx.drawImage(mask, 0, 0);
          vctx.globalCompositeOperation = 'source-over';
        }
      }

      function applyZoom() {
        view.style.transform = 'translate(' + panX + 'px,' + panY + 'px) scale(' + zoom + ')';
        unzoom.hidden = zoom <= 1.01;
      }

      function setBusy(on, text, pct) {
        busy = on;
        busyBox.hidden = !on;
        if (text != null) busyText.textContent = text;
        busyBar.style.width = Math.max(0, Math.min(1, pct || 0)) * 100 + '%';
        busyBar.parentNode.hidden = pct == null;
      }

      function strokeOne(st, upto) {
        var pts = st.pts;
        var n = upto == null ? pts.length : upto;
        if (!n) return;
        mctx.save();
        mctx.globalCompositeOperation = st.erase ? 'destination-out' : 'source-over';
        mctx.strokeStyle = '#fff';
        mctx.fillStyle = '#fff';
        mctx.lineCap = 'round';
        mctx.lineJoin = 'round';
        /* a soft shoulder first, so a cut edge is not a stair */
        mctx.globalAlpha = 0.4;
        mctx.lineWidth = st.size * 1.35;
        drawPath(pts, n);
        mctx.globalAlpha = 1;
        mctx.lineWidth = st.size;
        drawPath(pts, n);
        mctx.restore();
      }

      function drawPath(pts, n) {
        mctx.beginPath();
        if (n === 1) {
          mctx.arc(pts[0][0], pts[0][1], mctx.lineWidth / 2, 0, Math.PI * 2);
          mctx.fill();
          return;
        }
        mctx.moveTo(pts[0][0], pts[0][1]);
        for (var i = 1; i < n; i++) mctx.lineTo(pts[i][0], pts[i][1]);
        mctx.stroke();
      }

      /* the little tile shows exactly what saving produces: the same trim, the
         same fill, at the size he will see it in the room */
      function refreshPreview() {
        if (!resultImg) return;
        if (previewTimer) clearTimeout(previewTimer);
        previewTimer = setTimeout(function () {
          try {
            resultImg.src = squareOut(image, mask, mode === 'emoji' ? 40 : 40).toDataURL('image/png');
          } catch (e) {}
        }, 60);
      }

      function rebuild() {
        mctx.setTransform(1, 0, 0, 1, 0, 0);
        mctx.globalCompositeOperation = 'source-over';
        mctx.clearRect(0, 0, W, H);
        mctx.drawImage(base, 0, 0);
        strokes.forEach(function (s) { strokeOne(s); });
        undoBtn.disabled = strokes.length === 0;
        paint();
        refreshPreview();
      }

      /* --- the automatic pass --- */

      function auto() {
        if (busy) return;
        /* the first tap pays for the whole tool: say so, show how far it is,
           and say that it does not happen again */
        var first = !readyMs;
        var once = t('بنزّل أداة القص مرة واحدة (١٥ ميجا)، وبعد كده بتفضل على جهازك',
                     'Downloading the cutter once (15 MB). It stays on your device after this.');
        setBusy(true, first ? once : t('بفصل الخلفية…', 'Cutting the background…'), first ? 0 : null);
        saveBtn.disabled = true;
        ready(function (p) {
          setBusy(true, once + ' · ' + Math.round((p.pct || 0) * 100) + '%', p.pct || 0);
        }).then(function () {
          setBusy(true, t('بفصل الخلفية…', 'Cutting the background…'), null);
          return smallBitmap(image);
        }).then(function (bmp) {
          return cut(bmp);
        }).then(function (res) {
          var next = maskCanvas(res.mask, res.size, W, H);
          base = next;
          strokes = [];
          rebuild();
          setBusy(false);
          saveBtn.disabled = false;
        }).catch(function (err) {
          if (window.console) console.log('cutout failed: ' + (err && err.message));
          /* no download, no cutter: the plain sticker crop still works, and it
             is better to land there than to sit on a broken sheet */
          if (!strokes.length && opts.onFallback) {
            close();
            opts.onFallback();
            return;
          }
          base = fullMask(W, H);
          strokes = [];
          rebuild();
          setBusy(false);
          saveBtn.disabled = false;
          toast(t('مش قادر أنزّل أداة القص دلوقتي. تقدر تشيل الخلفية بالفرشاة.',
                  'Could not load the cutter. You can still erase by hand.'));
        });
      }

      /* --- the brush --- */

      var drawing = null;
      var pointers = {};
      var pinch = null;

      function toImage(clientX, clientY) {
        var r = view.getBoundingClientRect();
        return {
          x: (clientX - r.left) / r.width * W,
          y: (clientY - r.top) / r.height * H
        };
      }

      /* the ring under the finger is the brush at the size it will actually
         paint, in screen pixels, so a zoomed-in photo does not lie about it */
      function dotAt(clientX, clientY) {
        var r = view.getBoundingClientRect();
        var d = Math.max(8, brush * (r.width / W));
        brushDot.style.width = brushDot.style.height = d + 'px';
        brushDot.style.margin = (-d / 2) + 'px 0 0 ' + (-d / 2) + 'px';
        brushDot.style.transform = 'translate(' + clientX + 'px,' + clientY + 'px)';
        brushDot.style.opacity = '1';
      }

      frame.addEventListener('pointerdown', function (ev) {
        if (busy) return;
        pointers[ev.pointerId] = ev;
        if (Object.keys(pointers).length === 2) {
          /* two fingers: pinch and move, and the stroke that was starting is
             dropped so a pinch never leaves a scar */
          if (drawing) {
            strokes.pop();
            rebuild();
            drawing = null;
          }
          var ids = Object.keys(pointers);
          var a = pointers[ids[0]], b = pointers[ids[1]];
          pinch = {
            dist: Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY) || 1,
            zoom: zoom,
            cx: (a.clientX + b.clientX) / 2,
            cy: (a.clientY + b.clientY) / 2,
            panX: panX, panY: panY
          };
          return;
        }
        if (pinch) return;
        ev.preventDefault();
        frame.setPointerCapture(ev.pointerId);
        var p = toImage(ev.clientX, ev.clientY);
        drawing = { erase: tool === 'erase', size: brush, pts: [[p.x, p.y]] };
        strokes.push(drawing);
        strokeOne(drawing);
        undoBtn.disabled = false;
        paint();
        dotAt(ev.clientX, ev.clientY);
      });

      frame.addEventListener('pointermove', function (ev) {
        if (pointers[ev.pointerId]) pointers[ev.pointerId] = ev;
        if (pinch) {
          var ids = Object.keys(pointers);
          if (ids.length < 2) return;
          var a = pointers[ids[0]], b = pointers[ids[1]];
          var dist = Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY) || 1;
          var z = Math.max(1, Math.min(4, pinch.zoom * dist / pinch.dist));
          zoom = z;
          panX = pinch.panX + ((a.clientX + b.clientX) / 2 - pinch.cx);
          panY = pinch.panY + ((a.clientY + b.clientY) / 2 - pinch.cy);
          applyZoom();
          return;
        }
        if (!drawing) {
          dotAt(ev.clientX, ev.clientY);
          return;
        }
        ev.preventDefault();
        var p = toImage(ev.clientX, ev.clientY);
        var last = drawing.pts[drawing.pts.length - 1];
        if (Math.hypot(p.x - last[0], p.y - last[1]) < Math.max(1.2, brush / 8)) return;
        drawing.pts.push([p.x, p.y]);
        strokeOne({ erase: drawing.erase, size: drawing.size, pts: [last, [p.x, p.y]] });
        paint();
        dotAt(ev.clientX, ev.clientY);
      });

      function endPointer(ev) {
        delete pointers[ev.pointerId];
        if (Object.keys(pointers).length < 2) pinch = null;
        if (drawing) { drawing = null; refreshPreview(); }
      }
      frame.addEventListener('pointerup', endPointer);
      frame.addEventListener('pointercancel', endPointer);
      frame.addEventListener('pointerleave', function (ev) {
        if (!drawing) brushDot.style.opacity = '0';
        endPointer(ev);
      });
      frame.addEventListener('pointerenter', function () { brushDot.style.opacity = '1'; });

      /* a desktop trackpad: ctrl+wheel or plain wheel zooms */
      frame.addEventListener('wheel', function (ev) {
        if (busy) return;
        ev.preventDefault();
        zoom = Math.max(1, Math.min(4, zoom * (ev.deltaY < 0 ? 1.15 : 1 / 1.15)));
        if (zoom <= 1.01) { zoom = 1; panX = 0; panY = 0; }
        applyZoom();
      }, { passive: false });

      /* --- the controls --- */

      root.querySelectorAll('[data-tool]').forEach(function (btn) {
        btn.addEventListener('click', function () {
          tool = btn.getAttribute('data-tool');
          root.querySelectorAll('[data-tool]').forEach(function (b) {
            b.classList.toggle('on', b === btn);
          });
        });
      });

      range.addEventListener('input', function () {
        brush = parseInt(range.value, 10) || 24;
      });

      undoBtn.addEventListener('click', function () {
        if (!strokes.length) return;
        strokes.pop();
        rebuild();
      });

      autoBtn.addEventListener('click', auto);

      root.querySelector('.cut-compare').addEventListener('pointerdown', function () {
        comparing = true;
        paint();
      });
      ['pointerup', 'pointerleave', 'pointercancel'].forEach(function (evt) {
        root.querySelector('.cut-compare').addEventListener(evt, function () {
          comparing = false;
          paint();
        });
      });

      unzoom.addEventListener('click', function () {
        zoom = 1; panX = 0; panY = 0; applyZoom();
      });

      if (scopeBtn) {
        scopeBtn.addEventListener('click', function () {
          shared = !shared;
          scopeBtn.setAttribute('data-shared', shared ? '1' : '0');
          scopeBtn.textContent = shared ? t('للجميع', 'Everyone') : t('ليّا بس', 'Only me');
        });
      }

      function close() {
        if (root.parentNode) root.parentNode.removeChild(root);
        document.removeEventListener('keydown', onKey);
      }
      function onKey(ev) { if (ev.key === 'Escape') close(); }
      document.addEventListener('keydown', onKey);

      root.querySelector('.cut-x').addEventListener('click', close);
      root.querySelector('.cut-cancel').addEventListener('click', close);

      saveBtn.addEventListener('click', function () {
        if (busy) return;
        var out = squareOut(image, mask, mode === 'emoji' ? 128 : 256);
        close();
        if (opts.onDone) opts.onDone(out, {
          name: (nameInput && nameInput.value.trim()) || 'sticker',
          shared: shared
        });
      });

      paint();
      applyZoom();
      refreshPreview();
      auto();
    }).catch(function () {
      toast(t('مش قادر أفتح الصورة دي.', 'Could not open that image.'));
    });
  }

  function toast(message) {
    if (window.NokvethToast) return window.NokvethToast(message);
    var el = document.createElement('div');
    el.className = 'cut-toast';
    el.textContent = message;
    document.body.appendChild(el);
    setTimeout(function () { el.remove(); }, 3200);
  }

  window.NokvethCutout = {
    open: open,
    ready: ready,
    cut: cut,
    squareOut: squareOut,
    /* for the emoji maker: the same cut, exported at the size the picker wants */
    cutToSquare: function (source, target) {
      return decode(source).then(function (bitmap) {
        var scale = Math.min(1, MAX_EDGE / Math.max(bitmap.width, bitmap.height));
        var W = Math.max(1, Math.round(bitmap.width * scale));
        var H = Math.max(1, Math.round(bitmap.height * scale));
        var image = canvasOf(W, H);
        image.getContext('2d').drawImage(bitmap, 0, 0, W, H);
        return ready().then(function () { return smallBitmap(image); })
          .then(function (bmp) { return cut(bmp); })
          .then(function (res) { return squareOut(image, maskCanvas(res.mask, res.size, W, H), target || 128); });
      });
    }
  };
})();
