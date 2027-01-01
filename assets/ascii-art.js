/* Nokveth — a picture, written in characters.
 *
 * What this file owns:
 *   - the conversion itself (pixelsToText), with no DOM in it at all,
 *   - the dialog: pick a picture, see it in characters, copy it, download it,
 *     or put it into the conversation as a monospaced block.
 *
 * No model, no server, no upload. It is one pass over a canvas a few dozen
 * pixels wide: greyscale, averaged per cell, mapped onto ten characters. That
 * is why it lands in milliseconds and costs nothing, and why the two bots can
 * use the same arithmetic later without asking anybody.
 *
 * The ramp and the cell shape are the ones he settled on himself: " .:-=+*#%@"
 * at about 70 columns for Telegram and 40 for WhatsApp, inside a code block so
 * the spaces survive.
 */
(function (global) {
  'use strict';

  /* dark to bright: a space is the darkest cell, "@" the brightest. A cell is
     about twice as tall as it is wide in every monospace face, so a column of
     characters covers two of its own widths vertically - that is the 0.5. */
  var RAMP = ' .:-=+*#%@';
  var CELL = 0.5;
  var COLS = { whatsapp: 40, telegram: 70, wide: 110, max: 140 };
  /* the width a device can actually show. A phone bubble is about a third of a
     desktop one, so the same 110 columns would be a smear of dots there; the
     dialog opens on the widest picture that still reads on the screen in front
     of him, and he can pick any of the presets on top of that. */
  function deviceCols() {
    var w = (global.innerWidth || 1024);
    if (w <= 520) return 60;
    if (w <= 900) return 96;
    return 110;
  }
  var MAX_COLS = 160;

  /* ---- the arithmetic ---------------------------------------------------- */

  /* data: RGBA bytes, w*h*4. Returns the picture as text, one string. */
  function pixelsToText(data, w, h, opts) {
    opts = opts || {};
    var ramp = opts.ramp || RAMP;
    var levels = ramp.length;
    var cols = Math.max(4, Math.min(MAX_COLS, Math.round(opts.cols || COLS.telegram)));
    var aspect = opts.cell == null ? CELL : opts.cell;
    /* a caller that already holds the cell grid - the page's canvas - says how
       many rows there are. Left to work it out again from h/w it would apply
       the cell shape a second time and squash the picture by half. */
    var rows = opts.rows ? Math.max(1, Math.round(opts.rows))
      : Math.max(1, Math.round(cols * (h / w) * aspect));
    var luma = new Float32Array(cols * rows);
    var min = 1, max = 0, x, y, i;

    for (y = 0; y < rows; y++) {
      var y0 = Math.floor(y * h / rows);
      var y1 = Math.max(y0 + 1, Math.floor((y + 1) * h / rows));
      for (x = 0; x < cols; x++) {
        var x0 = Math.floor(x * w / cols);
        var x1 = Math.max(x0 + 1, Math.floor((x + 1) * w / cols));
        var sum = 0, count = 0;
        for (var py = y0; py < y1 && py < h; py++) {
          for (var px = x0; px < x1 && px < w; px++) {
            i = (py * w + px) * 4;
            /* a transparent pixel is the page behind the picture, not black
               ink: it is multiplied by its own alpha so a cut-out png reads
               the way it looks */
            var a = data[i + 3] / 255;
            sum += (0.2126 * data[i] + 0.7152 * data[i + 1] + 0.0722 * data[i + 2]) * a / 255;
            count++;
          }
        }
        var v = count ? sum / count : 0;
        luma[y * cols + x] = v;
        if (v < min) min = v;
        if (v > max) max = v;
      }
    }

    /* one gentle pass over the cells before they become characters. A picture
       with a flat background and a lot of line work - a drawing, a screenshot,
       a photo with grain - turns into a wall of speckle without it, because
       every cell disagrees with the one next to it. A 3x3 blur settles that and
       keeps the edges: it is the difference between a picture you can read and
       one that looks like noise. */
    if (opts.smooth !== false && cols > 8 && rows > 8) {
      var soft = new Float32Array(cols * rows);
      var weights = [1, 2, 1, 2, 4, 2, 1, 2, 1];
      for (y = 0; y < rows; y++) {
        for (x = 0; x < cols; x++) {
          var acc = 0, wsum = 0, wi = 0;
          for (var dy = -1; dy <= 1; dy++) {
            for (var dx = -1; dx <= 1; dx++) {
              var yy = y + dy, xx = x + dx, wt = weights[wi++];
              if (yy < 0 || yy >= rows || xx < 0 || xx >= cols) continue;
              acc += luma[yy * cols + xx] * wt;
              wsum += wt;
            }
          }
          soft[y * cols + x] = wsum ? acc / wsum : luma[y * cols + x];
        }
      }
      luma = soft;
    }

    /* auto levels. A dark picture has its detail packed into the bottom fifth
       of the range, and a straight ramp throws all of it at the same two
       characters - which is exactly the "it went dark and lost everything" he
       hit. Stretching the range first is what keeps the detail. The gain is
       capped: on a picture that is nearly one shade - a dark screenshot, a
       black background - an unbounded stretch turns sensor noise into
       characters and the picture disappears inside it. */
    var span = max - min;
    var floor = 0.35;
    var lo = min, hi = max;
    if (span < floor) {
      hi = Math.min(1, lo + floor);
      lo = Math.max(0, hi - floor);
    }
    var range = hi - lo;
    var flat = range < 0.04;

    /* equalisation, off by default - it is kept as an option, not as the way
       in, because on a drawing it made the picture noisier than the plain
       stretch did. A drawing is mostly one flat background and
       a few lines: a straight stretch spends nine of the ten characters on the
       background and draws the faces with two. Spreading the cells evenly over
       the ramp gives every character about the same amount of the picture, so
       the detail that was squeezed into the middle comes back. It is the same
       trick as auto levels, one step further. */
    var curve = null;
    if (opts.equalize === true && !flat) {
      var bins = 64, hist = new Float32Array(bins), total = cols * rows, k, at;
      for (k = 0; k < total; k++) {
        var b = Math.floor(((luma[k] - lo) / range) * (bins - 1));
        if (b < 0) b = 0;
        if (b > bins - 1) b = bins - 1;
        hist[b] += 1;
      }
      curve = new Float32Array(bins);
      var run = 0;
      for (k = 0; k < bins; k++) { run += hist[k]; curve[k] = run / total; }
    }
    var invert = !!opts.invert;
    var out = [];
    for (y = 0; y < rows; y++) {
      var line = '';
      for (x = 0; x < cols; x++) {
        var t = flat ? 0 : (luma[y * cols + x] - lo) / range;
        if (curve) {
          var bi = Math.floor(t * (curve.length - 1));
          if (bi < 0) bi = 0;
          if (bi > curve.length - 1) bi = curve.length - 1;
          t = curve[bi];
        }
        if (invert) t = 1 - t;
        var idx = Math.round(t * (levels - 1));
        if (idx < 0) idx = 0;
        if (idx > levels - 1) idx = levels - 1;
        line += ramp.charAt(idx);
      }
      /* trailing spaces are invisible and would only make the message longer;
         the leading ones are the picture and stay */
      out.push(line.replace(/\s+$/, ''));
    }
    return { text: out.join('\n'), cols: cols, rows: rows };
  }

  /* ---- the browser side -------------------------------------------------- */

  function canvasPixels(source, cols, rows) {
    var canvas = document.createElement('canvas');
    canvas.width = cols;
    canvas.height = rows;
    var ctx = canvas.getContext('2d');
    if (!ctx) return null;
    ctx.imageSmoothingEnabled = true;
    try { ctx.imageSmoothingQuality = 'high'; } catch (e) {}
    /* the canvas is the average: a browser downscale to the cell grid is a box
       filter, so every pixel we then read is already one cell */
    ctx.drawImage(source, 0, 0, cols, rows);
    try { return ctx.getImageData(0, 0, cols, rows); } catch (e) { return null; }
  }

  function loadImage(file) {
    if (global.createImageBitmap) {
      return global.createImageBitmap(file)['catch'](function () { return imageElement(file); });
    }
    return imageElement(file);
  }

  function imageElement(file) {
    return new Promise(function (resolve, reject) {
      var url = URL.createObjectURL(file);
      var img = new Image();
      img.onload = function () { URL.revokeObjectURL(url); resolve(img); };
      img.onerror = function () { URL.revokeObjectURL(url); reject(new Error('image')); };
      img.src = url;
    });
  }

  /* file -> text, with the time it took, measured from the call to the last
     character. Everything the page does after that is drawing. */
  function render(file, opts) {
    opts = opts || {};
    var started = (global.performance && performance.now) ? performance.now() : Date.now();
    return loadImage(file).then(function (img) {
      var w = img.width || img.naturalWidth;
      var h = img.height || img.naturalHeight;
      if (!w || !h) throw new Error('image');
      var cols = Math.max(4, Math.min(MAX_COLS, Math.round(opts.cols || COLS.telegram)));
      var rows = Math.max(1, Math.round(cols * (h / w) * CELL));
      var data = canvasPixels(img, cols, rows);
      if (!data) throw new Error('canvas');
      var out = pixelsToText(data.data, cols, rows, {
        cols: cols, rows: rows, invert: opts.invert, ramp: opts.ramp
      });
      out.ms = ((global.performance && performance.now) ? performance.now() : Date.now()) - started;
      /* a message holds 20000 characters. A tall picture at the widest setting
         can run past that, and a message that is cut in the middle is not a
         picture any more: the width comes down until the whole thing fits. */
      while (out.text.length > 18000 && cols > 24) {
        cols = Math.max(24, Math.round(cols * 0.85));
        rows = Math.max(1, Math.round(cols * (h / w) * CELL));
        data = canvasPixels(img, cols, rows);
        if (!data) break;
        out = pixelsToText(data.data, cols, rows, { cols: cols, rows: rows, invert: opts.invert, ramp: opts.ramp });
      }
      out.width = w;
      out.height = h;
      if (img.close) { try { img.close(); } catch (e) {} }
      return out;
    });
  }

  /* ---- the words --------------------------------------------------------- */

  function ar() {
    var lang = (document.documentElement.getAttribute('lang') || 'ar').toLowerCase();
    return lang.indexOf('ar') === 0;
  }
  function T(en, arabic) { return ar() ? arabic : en; }

  /* ---- the dialog -------------------------------------------------------- */

  var state = { file: null, art: null, cols: COLS.telegram, invert: false, place: 'main', busy: false };

  function allowed() {
    var gate = global.NOKVETH_PLAN_ALLOWS;
    return typeof gate === 'function' ? !!gate('ascii', 'free') : true;
  }

  function toast(line) {
    if (typeof global.NOKVETH_TOAST === 'function') { global.NOKVETH_TOAST(line); return; }
    var el = document.getElementById('asciiNote');
    if (el) { el.textContent = line; el.hidden = false; }
  }

  function shell() {
    return '<div class="modal-scrim" id="asciiScrim"><div class="modal ascii-modal">' +
      '<div class="modal-head"><h3>' + T('A picture in characters', 'صورة لرسم حروف') + '</h3>' +
      '<button class="icon-btn" id="asciiClose" aria-label="' + T('Close', 'إغلاق') + '">✕</button></div>' +
      '<div class="modal-body">' +
      '<input type="file" id="asciiFile" accept="image/*" hidden>' +
      '<button type="button" class="btn primary ascii-pick" id="asciiChoose">' +
      T('Choose a picture', 'اختار صورة') + '</button>' +
      '<p class="ascii-hint" id="asciiHint">' +
      T('Any picture. It turns into characters here, in the page - nothing is uploaded.',
        'أي صورة. بتتحول لحروف هنا في الصفحة، من غير ما تترفع لأي حاجة.') + '</p>' +
      '<div class="ascii-tools" id="asciiTools" hidden>' +
      '<span class="ascii-label">' + T('Width', 'العرض') + '</span>' +
      '<button type="button" class="ascii-size" data-cols="40">' + T('40 · WhatsApp', '٤٠ · واتساب') + '</button>' +
      '<button type="button" class="ascii-size" data-cols="70">' + T('70 · Telegram', '٧٠ · تيليجرام') + '</button>' +
      '<button type="button" class="ascii-size" data-cols="110">' + T('110 · wide', '١١٠ · واسع') + '</button>' +
      '<button type="button" class="ascii-size" data-cols="140">' + T('140 · most detail', '١٤٠ · أكبر تفاصيل') + '</button>' +
      '<button type="button" class="ascii-size" id="asciiInvert">' + T('Invert', 'اعكس') + '</button>' +
      '</div>' +
      '<pre class="ascii-out" id="asciiOut" hidden></pre>' +
      (state.place === 'system'
        ? '<p class="ascii-hint">' + T('The System chat does not post into a room, so here it is copy or download only.',
            'شات السيستم مش بيبعت في روم، فمن هنا انسخ أو نزّل بس.') + '</p>'
        : '') +
      '<p class="ascii-stat" id="asciiStat" hidden></p>' +
      '<div class="ascii-acts" id="asciiActs" hidden>' +
      '<button type="button" class="btn ghost" id="asciiCopy">' + T('Copy', 'انسخ') + '</button>' +
      '<button type="button" class="btn ghost" id="asciiSave">' + T('Download .txt', 'نزّل txt') + '</button>' +
      (state.place === 'system' ? '' :
        '<button type="button" class="btn primary" id="asciiSend">' + T('Send it here', 'ابعتها هنا') + '</button>') +
      '</div>' +
      '</div></div></div>';
  }

  function open(place) {
    if (!allowed()) { toast(T('This one is not in your plan.', 'الحاجة دي مش في خطتك.')); return; }
    var root = document.getElementById('modalRoot');
    if (!root) return;
    state.place = place || 'main';
    state.cols = deviceCols();
    state.invert = false;
    state.file = null;
    state.art = null;
    root.innerHTML = shell();
    root.hidden = false;
    wire(root);
    var pick = document.getElementById('asciiChoose');
    if (pick) pick.focus();
  }

  function close() {
    var root = document.getElementById('modalRoot');
    if (!root) return;
    root.innerHTML = '';
    root.hidden = true;
  }

  function paint() {
    var out = document.getElementById('asciiOut');
    var stat = document.getElementById('asciiStat');
    var tools = document.getElementById('asciiTools');
    var acts = document.getElementById('asciiActs');
    var hint = document.getElementById('asciiHint');
    if (!out || !state.art) return;
    out.textContent = state.art.text;
    out.hidden = false;
    if (tools) tools.hidden = false;
    if (acts) acts.hidden = false;
    if (hint) hint.hidden = true;
    if (stat) {
      stat.hidden = false;
      stat.textContent = T(
        state.art.cols + ' wide, ' + state.art.rows + ' lines, ' + state.art.text.length +
        ' characters · done in ' + (state.art.ms / 1000).toFixed(2) + 's',
        state.art.cols + ' عرض، ' + state.art.rows + ' سطر، ' + state.art.text.length +
        ' حرف · اتعملت في ' + (state.art.ms / 1000).toFixed(2) + ' ثانية');
    }
    Array.prototype.forEach.call(document.querySelectorAll('.ascii-size[data-cols]'), function (b) {
      b.classList.toggle('on', Number(b.getAttribute('data-cols')) === state.cols);
    });
    var inv = document.getElementById('asciiInvert');
    if (inv) inv.classList.toggle('on', state.invert);
  }

  function convert() {
    if (!state.file || state.busy) return;
    state.busy = true;
    var file = state.file;
    var opts = { cols: state.cols, invert: state.invert };
    var started = (global.performance && performance.now) ? performance.now() : Date.now();
    render(file, opts).then(function (art) {
      if (file !== state.file) return;
      state.art = art;
      state.busy = false;
      paint();
      /* the one number he asked for: picture picked to characters on screen */
      var total = ((global.performance && performance.now) ? performance.now() : Date.now()) - started;
      var stat = document.getElementById('asciiStat');
      if (stat && total > art.ms + 30) {
        stat.textContent += T(' (all of it: ' + (total / 1000).toFixed(2) + 's)',
          ' (الكلام كله: ' + (total / 1000).toFixed(2) + ' ثانية)');
      }
      document.documentElement.setAttribute('data-ascii-ms', String(Math.round(art.ms)));
    }, function () {
      state.busy = false;
      toast(T('That file did not open as a picture.', 'الملف ده مش صورة أقدر أقراها.'));
    });
  }

  /* the message is the block, fences and all: the renderer draws a fenced
     block in the monospace face with its spaces kept, which is the only way a
     picture made of characters holds its shape in a chat bubble */
  function asMessage() { return '```\n' + (state.art ? state.art.text : '') + '\n```'; }

  /* Which composer a picture goes back to is decided by where it was asked
     for, and by nothing else. The public room's composer exists on every
     screen - it is only hidden behind a private chat - so falling back to it
     sent a picture typed in the System chat into the public room, where
     everybody could read it. There is no fallback here: if the composer the
     dialog was opened from is not the one on screen, nothing is sent. */
  function targetFor(place) {
    if (place === 'room') return { form: 'roomComposer', input: 'roomInput' };
    if (place === 'dm') return { form: 'dmComposer', input: 'dmInput' };
    if (place === 'public') return { form: 'composer', input: 'input' };
    return null;
  }

  function visible(el) {
    return !!(el && el.offsetParent !== null && !el.hidden);
  }

  function send() {
    if (!state.art) return;
    var pair = targetFor(state.place);
    if (!pair) return;
    var form = document.getElementById(pair.form);
    var input = document.getElementById(pair.input);
    if (!visible(form) || !visible(input)) {
      toast(T('The chat this was opened from is not on screen any more. Open it again.',
        'الشات اللي فتحت منه الأداة مش مفتوح دلوقتي. افتحه تاني وابعتها.'));
      return;
    }
    var text = asMessage();
    close();
    input.value = text;
    try { input.dispatchEvent(new Event('input', { bubbles: true })); } catch (e) {}
    if (form.requestSubmit) form.requestSubmit();
    else form.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
  }

  function wire(root) {
    var closeBtn = document.getElementById('asciiClose');
    var scrim = document.getElementById('asciiScrim');
    var file = document.getElementById('asciiFile');
    var choose = document.getElementById('asciiChoose');
    if (closeBtn) closeBtn.addEventListener('click', close);
    if (scrim) scrim.addEventListener('click', function (ev) { if (ev.target.id === 'asciiScrim') close(); });
    if (choose && file) choose.addEventListener('click', function () { file.value = ''; file.click(); });
    if (file) file.addEventListener('change', function () {
      var f = file.files && file.files[0];
      if (!f) return;
      state.file = f;
      state.art = null;
      convert();
    });
    Array.prototype.forEach.call(root.querySelectorAll('.ascii-size[data-cols]'), function (b) {
      b.addEventListener('click', function () {
        state.cols = Number(b.getAttribute('data-cols')) || COLS.telegram;
        convert();
      });
    });
    var inv = document.getElementById('asciiInvert');
    if (inv) inv.addEventListener('click', function () { state.invert = !state.invert; convert(); });
    var copy = document.getElementById('asciiCopy');
    if (copy) copy.addEventListener('click', function () {
      if (!state.art) return;
      var text = state.art.text;
      var done = function () { copy.textContent = T('Copied', 'اتنسخت'); setTimeout(function () {
        copy.textContent = T('Copy', 'انسخ');
      }, 1600); };
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(text).then(done, function () { selectOut(); });
      } else selectOut();
      function selectOut() {
        var out = document.getElementById('asciiOut');
        if (!out) return;
        var range = document.createRange();
        range.selectNodeContents(out);
        var sel = global.getSelection();
        if (sel) { sel.removeAllRanges(); sel.addRange(range); }
        toast(T('Selected it - copy it from the keyboard.', 'اتحددت، انسخها من الكيبورد.'));
      }
    });
    var save = document.getElementById('asciiSave');
    if (save) save.addEventListener('click', function () {
      if (!state.art) return;
      var blob = new Blob([state.art.text], { type: 'text/plain;charset=utf-8' });
      var url = URL.createObjectURL(blob);
      var a = document.createElement('a');
      a.href = url;
      a.download = 'nokveth-ascii.txt';
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      setTimeout(function () { URL.revokeObjectURL(url); }, 4000);
    });
    var sendBtn = document.getElementById('asciiSend');
    if (sendBtn) sendBtn.addEventListener('click', send);
  }

  /* the two composers that have no paperclip menu of their own get their own
     door, wired here so app.js only has to carry the markup */
  function boot() {
    var pairs = [['dmAscii', 'dm'], ['roomAscii', 'room'], ['sysAscii', 'system']];
    pairs.forEach(function (pair) {
      var btn = document.getElementById(pair[0]);
      if (!btn || btn.__nkAscii) return;
      btn.__nkAscii = 1;
      btn.addEventListener('click', function () { open(pair[1]); });
    });
  }

  var api = {
    RAMP: RAMP,
    COLS: COLS,
    pixelsToText: pixelsToText,
    render: render,
    open: open,
    close: close,
    message: asMessage
  };

  global.NokvethAscii = api;
  /* the bots are node processes: the same function, no page */
  if (typeof module !== 'undefined' && module.exports) module.exports = api;

  if (typeof document !== 'undefined') {
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
    else boot();
  }
})(typeof window !== 'undefined' ? window : globalThis);
