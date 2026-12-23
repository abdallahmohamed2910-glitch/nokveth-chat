/* Nokveth Chat — the background cutter, off the main thread.
 * ---------------------------------------------------------------------------
 * A 320x320 salient-object network (U^2-Netp, Apache-2.0) run by
 * onnxruntime-web (MIT), both served from this site. Nothing is uploaded: the
 * pixels never leave the device, which is the whole point of doing it here.
 *
 * It lives in a worker so the room keeps scrolling while a photo is cut, and
 * so a slow phone never freezes on the first tap. The main thread owns the
 * pixels; this file only turns a photo into a mask and hands it back.
 *
 * Messages in:  {type:'init', id, ortUrl, wasmDir, modelUrl}
 *               {type:'cut', id, bitmap}          (ImageBitmap, transferred)
 * Messages out: {type:'ready', id, ms}
 *               {type:'progress', id, stage, pct, loaded, total}
 *               {type:'mask', id, mask, size, ms}  (Float32Array, transferred)
 *               {type:'error', id, message}
 */
'use strict';

var SIZE = 320;          /* the graph is fixed at 320x320 */
var ort = null;
var session = null;
var inputName = '';
var outputName = '';

function reply(id, body, transfer) {
  body.id = id;
  self.postMessage(body, transfer || []);
}

/* the runtime and the weights arrive once per page: the browser caches both,
   so this is a first-use cost and nothing after it */
function init(msg) {
  var id = msg.id;
  var started = Date.now();
  try {
    if (!ort) {
      importScripts(msg.ortUrl);
      ort = self.ort;
      if (!ort) throw new Error('runtime');
      ort.env.wasm.wasmPaths = msg.wasmDir;
      /* one thread: the site is not cross-origin isolated, so a threaded build
         would silently fall back anyway. Saying so keeps the load predictable. */
      ort.env.wasm.numThreads = 1;
      ort.env.logLevel = 'error';
    }
  } catch (e) {
    reply(id, { type: 'error', message: 'runtime' });
    return;
  }

  /* both files are fetched here, by hand, so the person sees one honest
     progress line for the whole 15.8 MB and nothing is downloaded twice: the
     runtime is handed to onnxruntime as bytes instead of letting it fetch the
     wasm again behind our back. */
  warm(msg.wasmDir + 'ort-wasm-simd-threaded.wasm', id, 'runtime', 0, 0.72).then(function (wasm) {
    ort.env.wasm.wasmBinary = wasm;
    return warm(msg.modelUrl, id, 'model', 0.72, 1);
  }).then(function (bytes) {
    return ort.InferenceSession.create(bytes, {
      executionProviders: ['wasm'],
      graphOptimizationLevel: 'all'
    });
  }).then(function (s) {
    session = s;
    inputName = s.inputNames[0];
    outputName = s.outputNames[0];
    reply(id, { type: 'ready', ms: Date.now() - started });
  }).catch(function (err) {
    reply(id, { type: 'error', message: (err && err.message) || 'model' });
  });
}

/* one file, read by hand: the bytes come back for the caller and the fraction
   of the whole download is reported as it goes, so the bar moves for both the
   runtime and the weights instead of sitting still for the big one */
function warm(url, id, stage, from, to) {
  return fetch(url, { credentials: 'same-origin' }).then(function (res) {
    if (!res.ok) throw new Error(stage + ' ' + res.status);
    var total = parseInt(res.headers.get('content-length') || '0', 10) || 0;
    if (!res.body || !res.body.getReader) {
      return res.arrayBuffer().then(function (buf) {
        reply(id, { type: 'progress', stage: stage, pct: to, loaded: buf.byteLength, total: buf.byteLength });
        return buf;
      });
    }

    var reader = res.body.getReader();
    var chunks = [];
    var loaded = 0;
    var lastSent = 0;

    function step() {
      return reader.read().then(function (r) {
        if (r.done) {
          var all = new Uint8Array(loaded);
          var at = 0;
          chunks.forEach(function (c) { all.set(c, at); at += c.length; });
          return all.buffer;
        }
        chunks.push(r.value);
        loaded += r.value.length;
        var now = Date.now();
        if (now - lastSent > 90) {
          lastSent = now;
          var part = total ? Math.min(1, loaded / total) : 0;
          reply(id, {
            type: 'progress', stage: stage,
            pct: from + (to - from) * part,
            loaded: loaded, total: total
          });
        }
        return step();
      });
    }
    return step();
  });
}

/* the photo goes in squashed to the graph's square input, exactly as the
   weights were trained: 0..1, then ImageNet stats.
   A plain /255, not rembg's divide-by-the-brightest-pixel: on a photo whose
   brightest pixel is 204 that variant brightens the whole frame and the
   network collapses to a dot on the eye. Measured on five photos; /255 cut
   every one of them. */
function cut(msg) {
  var id = msg.id;
  if (!session) { reply(id, { type: 'error', message: 'not ready' }); return; }
  var started = Date.now();

  var canvas = new OffscreenCanvas(SIZE, SIZE);
  var ctx = canvas.getContext('2d');
  /* a photo is usually far bigger than 320: a cheap filter here aliases the
     face into noise and the mask goes to pieces, so ask for the good one */
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(msg.bitmap, 0, 0, SIZE, SIZE);
  var px = ctx.getImageData(0, 0, SIZE, SIZE).data;

  var mean = [0.485, 0.456, 0.406];
  var std = [0.229, 0.224, 0.225];
  var plane = SIZE * SIZE;
  var input = new Float32Array(3 * plane);
  for (var p = 0, j = 0; p < plane; p++, j += 4) {
    var r = px[j] / 255, g = px[j + 1] / 255, b = px[j + 2] / 255;
    input[p] = (r - mean[0]) / std[0];
    input[plane + p] = (g - mean[1]) / std[1];
    input[2 * plane + p] = (b - mean[2]) / std[2];
  }

  var tensor = new ort.Tensor('float32', input, [1, 3, SIZE, SIZE]);
  var feeds = {};
  feeds[inputName] = tensor;

  session.run(feeds).then(function (out) {
    var raw = out[outputName].data;
    /* the first output is the fused saliency map; stretch it to 0..1 so a
       timid model still cuts something out */
    var lo = Infinity, hi = -Infinity;
    for (var k = 0; k < raw.length; k++) {
      var v = raw[k];
      if (v < lo) lo = v;
      if (v > hi) hi = v;
    }
    var span = hi - lo || 1;
    var mask = new Float32Array(raw.length);
    for (var m = 0; m < raw.length; m++) mask[m] = (raw[m] - lo) / span;
    reply(id, { type: 'mask', mask: mask, size: SIZE, ms: Date.now() - started }, [mask.buffer]);
  }).catch(function (err) {
    reply(id, { type: 'error', message: (err && err.message) || 'inference' });
  });
}

self.onmessage = function (ev) {
  var msg = ev.data || {};
  if (msg.type === 'init') init(msg);
  else if (msg.type === 'cut') cut(msg);
};
