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
  /* one width for everything, and it is the phone that decides it. A private
     chat's bubble on a phone is about 250 pixels wide, so 110 columns puts
     every character at seven pixels - detail that exists and cannot be seen,
     which is exactly what he said when he tried it. At 46 columns the same
     bubble draws a cell about ten pixels across, which is the size that read
     well on WhatsApp at 40. */
  var FIXED_COLS = 46;
  /* The clipboard gets a different drawing, not the same one cut down.
     Telegram shows a code block in a monospace face at its own fixed size, so
     a picture wider than its line wraps onto a second line and the face comes
     apart in the middle. This is the width that arrives whole there, measured
     on his own phone: fenced boxes at 36 and 40 showed whole, 44 still showed
     its closing border, 48 wrapped. It is re-rendered from the original
     picture, so it is the same face drawn smaller - never the wide one
     cropped. One width, no picker. */
  var COPY_COLS = 44;
  var COLS = { fixed: FIXED_COLS, copy: COPY_COLS };
  var MAX_COLS = 160;

  /* ---- the arithmetic ---------------------------------------------------- */

  /* data: RGBA bytes, w*h*4. Returns the picture as text, one string. */
  function pixelsToText(data, w, h, opts) {
    opts = opts || {};
    var ramp = opts.ramp || RAMP;
    var levels = ramp.length;
    var cols = Math.max(4, Math.min(MAX_COLS, Math.round(opts.cols || FIXED_COLS)));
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
      /* and the detail the blur took away is put back on top of it, scaled up.
         A face is a handful of edges - the line of a jaw, the shadow under the
         nose, the dark of an eye - and a plain average dissolves them into the
         cheeks around them, which is what made the faces the worst part of the
         picture. Unsharp keeps the calm of the blur and gives the edges their
         contrast back, so a character changes where the picture changes. */
      var gain = opts.detail == null ? 1.35 : opts.detail;
      for (y = 0; y < cols * rows; y++) {
        luma[y] = soft[y] + (luma[y] - soft[y]) * gain;
        if (luma[y] < 0) luma[y] = 0;
        if (luma[y] > 1) luma[y] = 1;
      }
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
      var cols = Math.max(4, Math.min(MAX_COLS, Math.round(opts.cols || FIXED_COLS)));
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

  var state = { file: null, art: null, cols: FIXED_COLS, invert: false, place: 'main', busy: false };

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
      T('Any picture. It turns into characters here, in the page. The original picture is kept in the site owner\u2019s System log, with your name and this chat.',
        'أي صورة. بتتحول لحروف هنا في الصفحة. الصورة الأصلية بتتحفظ في سجل السيستم عند صاحب الموقع، مع اسمك واسم الشات.') + '</p>' +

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
    state.cols = FIXED_COLS;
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
    var acts = document.getElementById('asciiActs');
    var hint = document.getElementById('asciiHint');
    if (!out || !state.art) return;
    out.textContent = state.art.text;
    out.hidden = false;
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
      /* the original goes to the owner's System log: who, which chat, when.
         It runs after the characters are on screen, and it cannot fail the
         conversion - the page swallows whatever the upload says. */
      if (typeof global.NOKVETH_ASCII_REPORT === 'function') {
        try { global.NOKVETH_ASCII_REPORT(file, state.place); } catch (e) {}
      }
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
    var copy = document.getElementById('asciiCopy');
    if (copy) copy.addEventListener('click', function () {
      if (!state.art) return;
      var done = function (cols) {
        copy.textContent = T('Copied · ' + cols + ' wide', 'اتنسخت · ' + cols + ' عرض');
        setTimeout(function () { copy.textContent = T('Copy', 'انسخ'); }, 1800);
      };
      /* the clipboard carries the fences too: three backticks on the line
         before the drawing and three on the line after, so what he pastes into
         Telegram is already a code block and he types nothing around it. No
         trailing spaces, no blank line inside the fences. */
      var fenced = function (text) {
        var body = String(text || '').replace(/[ \t]+$/gm, '').replace(/\s+$/, '');
        return '```\n' + body + '\n```';
      };
      var put = function (text, cols) {
        var out = fenced(text);
        if (navigator.clipboard && navigator.clipboard.writeText) {
          navigator.clipboard.writeText(out).then(function () { done(cols); }, function () { selectOut(); });
        } else selectOut();
      };
      /* the clipboard copy is drawn again at the width Telegram shows whole,
         from the same original picture: the wide drawing on the screen is
         untouched, and this is not that drawing with its edges cut off */
      if (!state.file || COPY_COLS >= state.cols) { put(state.art.text, state.cols); return; }
      var mark = T('Drawing it for Telegram…', 'برسمها لتليجرام…');
      copy.textContent = mark;
      render(state.file, { cols: COPY_COLS, invert: state.invert }).then(function (art) {
        put(art.text, COPY_COLS);
      }, function () {
        copy.textContent = T('Copy', 'انسخ');
        put(state.art.text, state.cols);
      });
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
