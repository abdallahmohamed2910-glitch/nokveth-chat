/* Nokveth Chat — recording a call
 * ---------------------------------------------------------------------------
 * One file per person per call: that person's own microphone and everybody
 * else's voice, mixed by the browser into one stream and encoded to opus.
 *
 * Why the mix is built here and not taken from the call: a call is a mesh of
 * peer connections, so no single stream ever carries both sides. The Web Audio
 * graph below is the only place that holds them together: every microphone and
 * every remote voice is a source, they all meet in one MediaStreamDestination,
 * and the recorder listens to that.
 *
 * Nothing in this file talks to Firestore or Cloudinary. It starts, it stops,
 * and it hands back a Blob; calls.js decides what to do with it.
 *
 * The file is deliberately small. Speech at 32 kbps opus is about 14 MB an
 * hour, which is why a one hour cap costs nothing on the free plan, and why a
 * long call is cut at a limit instead of filling the phone's memory.
 */
(function (global) {
  'use strict';

  var MAX_MS = 60 * 60 * 1000;          /* an hour is the longest a call is kept */
  var MAX_BYTES = 40 * 1024 * 1024;     /* 40 MB: well under Cloudinary's 100 MB */
  var BPS = 32000;                      /* opus at 32 kbps: clear speech, small file */
  var SLICE_MS = 5000;                  /* a chunk every five seconds */
  var CHECK_MS = 5000;                  /* the size and length check */
  var SILENCE_BYTES = 2000;             /* less than this and there is nothing to keep */

  /* the first of these the browser supports wins. Safari has no webm, so the
     mp4 branch is what a call on an iPhone records into. */
  var MIMES = ['audio/webm;codecs=opus', 'audio/webm', 'audio/ogg;codecs=opus', 'audio/mp4'];

  function AudioCtx() {
    return global.AudioContext || global.webkitAudioContext || null;
  }

  function supported() {
    return !!(AudioCtx() && global.MediaRecorder && navigator && navigator.mediaDevices);
  }

  function pickMime() {
    if (!global.MediaRecorder) return '';
    if (!MediaRecorder.isTypeSupported) return '';
    for (var i = 0; i < MIMES.length; i++) {
      try {
        if (MediaRecorder.isTypeSupported(MIMES[i])) return MIMES[i];
      } catch (e) {}
    }
    return '';
  }

  /* the extension the upload needs: Cloudinary reads it to decide the format,
     and a nameless blob arrives as "blob" with nothing to read */
  function extFor(mime) {
    var m = String(mime || '').toLowerCase();
    if (m.indexOf('mp4') !== -1) return '.m4a';
    if (m.indexOf('ogg') !== -1) return '.ogg';
    if (m.indexOf('mpeg') !== -1) return '.mp3';
    return '.webm';
  }

  function Session(opts) {
    this.opts = opts || {};
    this.ctx = null;
    this.dest = null;
    this.nodes = {};          /* key -> { src, gain } */
    this.rec = null;
    this.chunks = [];
    this.bytes = 0;
    this.startedAt = 0;
    this.stopped = false;
    this.finished = false;
    this.reason = '';
    this.timer = null;
    this.mime = '';
    this.done = null;
    this.resolveDone = null;
  }

  /* the graph first, then the recorder on top of it: a recorder with no
     source records silence, which is worse than no file at all */
  Session.prototype.start = function () {
    var self = this;
    if (this.rec || this.finished) return false;
    var AC = AudioCtx();
    if (!AC) return false;
    try {
      this.ctx = new AC();
    } catch (e) {
      this.ctx = null;
    }
    if (!this.ctx) return false;
    try {
      this.dest = this.ctx.createMediaStreamDestination();
    } catch (e) {
      this.dest = null;
    }
    if (!this.dest) {
      this._closeContext();
      return false;
    }
    /* a page that was not opened by a tap starts its audio suspended, and a
       suspended context records silence. Resume, and let the promise settle
       on its own: the recording starts either way. */
    try {
      if (this.ctx.state === 'suspended' && this.ctx.resume) this.ctx.resume().catch(function () {});
    } catch (e) {}

    this.mime = pickMime();
    var options = { audioBitsPerSecond: BPS };
    if (this.mime) options.mimeType = this.mime;
    try {
      this.rec = new MediaRecorder(this.dest.stream, options);
    } catch (e) {
      try {
        this.rec = new MediaRecorder(this.dest.stream);
      } catch (e2) {
        this.rec = null;
      }
    }
    if (!this.rec) {
      this._closeContext();
      return false;
    }
    this.mime = this.rec.mimeType || this.mime || 'audio/webm';

    this.done = new Promise(function (resolve) { self.resolveDone = resolve; });

    this.rec.ondataavailable = function (ev) {
      if (!ev || !ev.data || !ev.data.size) return;
      /* a chunk that arrives while the recorder is already stopping is part of
         the file, but it must never start the stop again: a browser that fires
         one more dataavailable from inside stop() would otherwise call stop()
         from inside stop() and grow the file until the tab dies */
      if (self.finished) return;
      self.chunks.push(ev.data);
      self.bytes += ev.data.size;
      /* the size cap is checked on every chunk as well as on the timer: a
         burst of loud audio can cross it between two ticks */
      if (!self.stopped && self.bytes >= MAX_BYTES) self.stop('size');
    };
    this.rec.onstop = function () { self._finish(); };
    this.rec.onerror = function () { self.stop('error'); };

    try {
      this.rec.start(SLICE_MS);
    } catch (e) {
      this.rec = null;
      this._closeContext();
      return false;
    }
    this.startedAt = Date.now();
    this.timer = setInterval(function () { self._check(); }, CHECK_MS);
    return true;
  };

  /* one source: a microphone, or one other person's voice. Attaching the same
     key twice replaces the old source, which is what a renegotiated leg does. */
  Session.prototype.attach = function (key, stream) {
    if (!this.ctx || !this.dest || !stream) return false;
    var audio = stream.getAudioTracks ? stream.getAudioTracks() : [];
    if (!audio.length) return false;
    this.detach(key);
    try {
      var src = this.ctx.createMediaStreamSource(new MediaStream(audio));
      var gain = this.ctx.createGain();
      /* two voices at full scale can clip when they land together: a little
         headroom keeps a loud moment from distorting the whole file */
      gain.gain.value = 0.8;
      src.connect(gain);
      gain.connect(this.dest);
      this.nodes[key] = { src: src, gain: gain };
      return true;
    } catch (e) {
      return false;
    }
  };

  Session.prototype.detach = function (key) {
    var node = this.nodes[key];
    if (!node) return;
    try { node.src.disconnect(); } catch (e) {}
    try { node.gain.disconnect(); } catch (e) {}
    delete this.nodes[key];
  };

  Session.prototype.sources = function () {
    return Object.keys(this.nodes).length;
  };

  Session.prototype._check = function () {
    if (this.finished) return;
    if (Date.now() - this.startedAt >= MAX_MS) {
      this.stop('time');
      return;
    }
    if (this.bytes >= MAX_BYTES) this.stop('size');
  };

  /* stopping is always safe and always resolves: a call that ends, a limit
     that is reached and a browser that errors all take the same road, and the
     part that was recorded is kept */
  Session.prototype.stop = function (reason) {
    if (this.finished) return this.done || Promise.resolve(null);
    /* stopping is idempotent: the cap, the end of the call and a browser error
       can all ask at once, and only the first one takes effect */
    if (this.stopped) return this.done || Promise.resolve(null);
    this.reason = reason || 'ended';
    if (!this.rec) {
      this._finish();
      return this.done || Promise.resolve(null);
    }
    this.stopped = true;
    clearInterval(this.timer);
    try {
      if (this.rec.state !== 'inactive') this.rec.stop();
      else this._finish();
    } catch (e) {
      this._finish();
    }
    return this.done || Promise.resolve(null);
  };

  Session.prototype._finish = function () {
    if (this.finished) return;
    this.finished = true;
    clearInterval(this.timer);
    var ms = this.startedAt ? Math.max(0, Date.now() - this.startedAt) : 0;
    var type = this.mime || 'audio/webm';
    var blob = null;
    try {
      if (this.chunks.length) blob = new Blob(this.chunks, { type: type });
    } catch (e) {
      blob = null;
    }
    var out = {
      blob: blob,
      mime: type,
      ext: extFor(type),
      ms: ms,
      bytes: blob ? blob.size : 0,
      capped: this.reason === 'time' || this.reason === 'size',
      reason: this.reason,
      sources: Object.keys(this.nodes).length
    };
    this.chunks = [];
    this.rec = null;
    Object.keys(this.nodes).forEach(this.detach.bind(this));
    this._closeContext();
    if (this.resolveDone) this.resolveDone(out);
    this.resolveDone = null;
  };

  Session.prototype._closeContext = function () {
    var ctx = this.ctx;
    this.ctx = null;
    this.dest = null;
    this.nodes = {};
    if (!ctx) return;
    try { if (ctx.close) ctx.close().catch(function () {}); } catch (e) {}
  };

  global.NokvethRecorder = {
    supported: supported,
    mime: pickMime,
    ext: extFor,
    silence: SILENCE_BYTES,
    limits: { ms: MAX_MS, bytes: MAX_BYTES, bps: BPS },
    begin: function (opts) {
      var session = new Session(opts);
      if (!session.start()) return null;
      return session;
    }
  };
})(window);
