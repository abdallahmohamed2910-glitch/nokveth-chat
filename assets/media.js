/* Nokveth Chat — image and video helpers.
 * Kept in its own file so the chat code stays small: compression, limits and
 * Cloudinary URL derivations live here and nowhere else.
 */
(function () {
  'use strict';

  /* THE ONE PLACE the upload ceilings live. Cloudinary's Free plan, read from
     the account's own dashboard: 10 MB an image, 10 MB a raw file, 100 MB a
     video, per file. A file over the ceiling is refused by Cloudinary with a
     message nobody can read, so the picker stops it here first, in the person's
     own language, and the backend reads the same numbers through
     window.NOKVETH_LIMITS instead of keeping a second copy that can disagree.
     Note for later: Free is 25 monthly credits, so a big video is a real
     ceiling for this account, not just a number in a form. */
  var LIMITS = {
    imageMB: 10,
    videoMB: 100,
    fileMB: 10,
    videoSeconds: 180,
    imageEdge: 1600,      /* longest side after compression */
    imageQuality: 0.82,
    compressVideoOverMB: 40   /* below this the re-encode costs more than it saves */
  };

  /* published so firebase-backend.js reads the same numbers rather than its
     own copy; it loads before this file, so it reads this lazily */
  window.NOKVETH_LIMITS = LIMITS;

  function arabic() { return !window.NokvethI18n || window.NokvethI18n.lang() === 'ar'; }

  function mb(bytes) { return bytes / (1024 * 1024); }

  function kindOf(file) {
    var t = (file && file.type) || '';
    if (t.indexOf('image/') === 0) return 'image';
    if (t.indexOf('video/') === 0) return 'video';
    if (t.indexOf('audio/') === 0) return 'audio';
    return 'file';
  }

  /* is this file allowed at all, before any work is done */
  function check(file) {
    var kind = kindOf(file);
    var size = mb(file.size).toFixed(1);
    if (kind === 'image' && mb(file.size) > LIMITS.imageMB) {
      return { ok: false, kind: kind, reason: arabic()
        ? 'الصورة دي ' + size + ' ميجا، والحد الأقصى للصور ' + LIMITS.imageMB + ' ميجا. صغّرها شوية وجرّب تاني.'
        : 'That image is ' + size + ' MB. The limit is ' + LIMITS.imageMB + ' MB. Make it smaller and try again.' };
    }
    if (kind === 'video' && mb(file.size) > LIMITS.videoMB) {
      return { ok: false, kind: kind, reason: arabic()
        ? 'الفيديو ده ' + size + ' ميجا، والحد الأقصى ' + LIMITS.videoMB + ' ميجا. قصّره أو سجّل مقطع أقصر.'
        : 'That video is ' + size + ' MB. The limit is ' + LIMITS.videoMB + ' MB. Trim it or record a shorter clip.' };
    }
    if ((kind === 'audio' || kind === 'file') && mb(file.size) > LIMITS.fileMB) {
      return { ok: false, kind: kind, reason: arabic()
        ? 'الملف ده ' + size + ' ميجا، والحد الأقصى للملفات ' + LIMITS.fileMB + ' ميجا.'
        : 'That file is ' + size + ' MB. The limit is ' + LIMITS.fileMB + ' MB.' };
    }
    return { ok: true, kind: kind };
  }

  /* photos are resized and re-encoded before they ever leave the phone.
     createImageBitmap applies the EXIF orientation, so a portrait photo stays
     portrait instead of arriving sideways. */
  function compressImage(file) {
    var name = (file.name || 'photo').replace(/\.[^.]+$/, '') + '.jpg';
    if (file.type === 'image/gif') return Promise.resolve(file); /* keep animation */

    function draw(source, width, height) {
      var scale = Math.min(1, LIMITS.imageEdge / Math.max(width, height));
      var w = Math.max(1, Math.round(width * scale));
      var h = Math.max(1, Math.round(height * scale));
      var canvas = document.createElement('canvas');
      canvas.width = w;
      canvas.height = h;
      var ctx = canvas.getContext('2d');
      ctx.imageSmoothingQuality = 'high';
      /* a white base so transparent PNGs do not turn black in JPEG */
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, w, h);
      ctx.drawImage(source, 0, 0, w, h);
      return new Promise(function (resolve, reject) {
        canvas.toBlob(function (blob) {
          if (!blob) return reject(new Error('Could not compress that image.'));
          resolve(new File([blob], name, { type: 'image/jpeg' }));
        }, 'image/jpeg', LIMITS.imageQuality);
      });
    }

    if (window.createImageBitmap) {
      return createImageBitmap(file, { imageOrientation: 'from-image' })
        .then(function (bitmap) {
          var out = draw(bitmap, bitmap.width, bitmap.height);
          return out.then(function (f) { bitmap.close && bitmap.close(); return f; });
        })
        .catch(function () { return viaImage(); });
    }
    return viaImage();

    function viaImage() {
      return new Promise(function (resolve, reject) {
        var url = URL.createObjectURL(file);
        var img = new Image();
        img.onload = function () {
          draw(img, img.naturalWidth, img.naturalHeight)
            .then(function (f) { URL.revokeObjectURL(url); resolve(f); })
            .catch(function (e) { URL.revokeObjectURL(url); reject(e); });
        };
        img.onerror = function () { URL.revokeObjectURL(url); reject(new Error('That image could not be read.')); };
        img.src = url;
      });
    }
  }

  /* read a video's length without uploading it */
  function probeVideo(file) {
    return new Promise(function (resolve) {
      var url = URL.createObjectURL(file);
      var v = document.createElement('video');
      var done = false;
      function finish(result) {
        if (done) return;
        done = true;
        URL.revokeObjectURL(url);
        resolve(result);
      }
      v.preload = 'metadata';
      v.onloadedmetadata = function () {
        var d = v.duration;
        finish({ duration: isFinite(d) ? d : 0 });
      };
      v.onerror = function () { finish({ duration: 0, error: true }); };
      setTimeout(function () { finish({ duration: 0, timeout: true }); }, 8000);
      v.src = url;
    });
  }

  function videoSecondsText(seconds) {
    var m = Math.floor(seconds / 60);
    var s = Math.round(seconds % 60);
    return m + ':' + (s < 10 ? '0' + s : s);
  }

  /* Cloudinary derivations: the chat never streams the original video */
  function isCloudinary(url) { return typeof url === 'string' && url.indexOf('/video/upload/') !== -1; }

  function splitUrl(url) {
    var marker = '/video/upload/';
    var at = url.indexOf(marker);
    if (at === -1) return null;
    var head = url.slice(0, at + marker.length);
    var tail = url.slice(at + marker.length);
    /* drop an existing transformation segment (anything with an underscore) */
    var parts = tail.split('/');
    if (parts.length > 1 && /[,_]/.test(parts[0]) && !/^v\d+$/.test(parts[0])) parts.shift();
    return { head: head, rest: parts.join('/') };
  }

  /* a compressed mp4 rendition for playback inside the chat */
  function playUrl(url) {
    if (!isCloudinary(url)) return url;
    var p = splitUrl(url);
    if (!p) return url;
    var noExt = p.rest.replace(/\.[^.]+$/, '');
    return p.head + 'q_auto,f_mp4,w_720/' + noExt + '.mp4';
  }

  /* a still from one second in, used as the cover before anyone presses play */
  function posterUrl(url) {
    if (!isCloudinary(url)) return '';
    var p = splitUrl(url);
    if (!p) return '';
    var noExt = p.rest.replace(/\.[^.]+$/, '');
    return p.head + 'so_1,w_720/' + noExt + '.jpg';
  }


  /* ---------- the upload ------------------------------------------------
     One XHR to Cloudinary's unsigned endpoint, with the three numbers a
     person actually needs while a big file is going up: how far, how fast,
     and how long is left. Cancelling aborts the request, so nothing keeps
     running in the background after they change their mind. */
  /* ---- what the file really is ----------------------------------------
     The browser's idea of a file's type is only the name it was given, so a
     page can hand over an .html renamed .jpg and every check that reads
     file.type waves it through. The first sixteen bytes are what the file
     actually is; they are read here, on the device, before a byte leaves it.
     A picture is a picture, a video is a video, and anything that turns out
     to be markup is refused whatever it was called. */
  function classify(head) {
    if (!head || head.length < 4) return '';
    var b = head;
    var ascii = '';
    for (var i = 0; i < b.length; i++) ascii += String.fromCharCode(b[i]);
    if (b[0] === 0xFF && b[1] === 0xD8 && b[2] === 0xFF) return 'image';           /* jpeg */
    if (b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4E && b[3] === 0x47) return 'image'; /* png */
    if (b[0] === 0x47 && b[1] === 0x49 && b[2] === 0x46) return 'image';           /* gif */
    if (b[0] === 0x42 && b[1] === 0x4D) return 'image';                            /* bmp */
    if (ascii.indexOf('RIFF') === 0 && ascii.indexOf('WEBP') === 8) return 'image';
    if (ascii.indexOf('RIFF') === 0 && ascii.indexOf('WAVE') === 8) return 'audio';
    if (b[0] === 0x1A && b[1] === 0x45 && b[2] === 0xDF && b[3] === 0xA3) return 'video'; /* webm/mkv */
    if (ascii.indexOf('OggS') === 0) return 'audio';
    if (b[0] === 0x49 && b[1] === 0x44 && b[2] === 0x33) return 'audio';           /* mp3 with id3 */
    if (b[0] === 0xFF && (b[1] & 0xE0) === 0xE0) return 'audio';                   /* bare mp3 frame */
    if (ascii.indexOf('%PDF') === 0) return 'file';
    if (ascii.indexOf('ftyp') === 4) {
      /* one container carries photos, videos and voice memos: the brand says
         which. An iPhone photo (heic/avif) must never be read as a video. */
      var brand = ascii.slice(8, 12);
      if (brand === 'heic' || brand === 'heix' || brand === 'hevc' || brand === 'hevx'
        || brand === 'mif1' || brand === 'msf1' || brand === 'avif' || brand === 'avis') return 'image';
      if (brand === 'M4A ' || brand === 'M4B ') return 'audio';
      return 'video';
    }
    /* svg is a picture the browser draws in an <img>, so a real one is allowed;
       a page is not, whatever it was called. The test is on the bytes, so an
       .html renamed .svg is still refused. */
    if (ascii.indexOf('<svg') !== -1) return 'svg';
    if (/^\s*<(!doctype|html|script|head|body|\?xml)/i.test(ascii)) return 'markup';
    return '';
  }

  function sniffKind(file) {
    return new Promise(function (resolve) {
      try {
        var fr = new FileReader();
        fr.onload = function () { resolve(classify(new Uint8Array(fr.result))); };
        fr.onerror = function () { resolve(''); };
        fr.readAsArrayBuffer(file.slice(0, 64));
      } catch (e) { resolve(''); }
    });
  }

  /* an unknown signature is not proof of anything, so it is allowed through:
     the only thing refused is a file whose bytes say it is something else */
  function bytesAgree(real, expected) {
    if (!real) return true;
    if (real === 'markup') return false;
    if (real === 'svg') return expected === 'image';
    if (expected === 'file') return true;
    if (expected === 'audio' && real === 'video') return true;
    return real === expected;
  }

  /* EVERY upload is signed by the Worker, which is the only place the
     Cloudinary API secret exists. There is no unsigned path any more: the
     preset is Signed, and a page that could still fall back to it would be
     the open door this route exists to close. A refused signature is an
     upload that stops with a sentence a person can read, not a silent retry
     against the open preset. */
  function workerBase() {
    var c = window.NOKVETH_CONFIG || {};
    var base = (c.worker && c.worker.endpoint) || (c.push && c.push.endpoint) || '';
    return String(base).replace(/\/+$/, '');
  }

  function signFail(code, arText, enText) {
    var e = new Error(arabic() ? arText : enText);
    e.code = code;
    return e;
  }

  function signUpload(opts) {
    var base = workerBase();
    if (!base) {
      return Promise.reject(signFail('no_worker',
        'الرفع مش مضبوط: عنوان السيرفر مش في assets/config.js.',
        'Uploads are not configured: the server address is missing in assets/config.js.'));
    }
    var token = typeof opts.token === 'function' ? opts.token() : opts.token;
    return Promise.resolve(token).then(function (t) {
      if (!t) {
        throw signFail('no_token',
          'لازم تكون داخل بحسابك عشان ترفع. سجّل دخول وجرّب تاني.',
          'Sign in to your account to upload, then try again.');
      }
      return fetch(base + '/sign', {
        method: 'POST',
        headers: { 'content-type': 'application/json', authorization: 'Bearer ' + t },
        body: JSON.stringify({ folder: opts.folder || 'nokveth' })
      }).then(function (r) {
        if (r.ok) return r.json();
        return r.json().catch(function () { return {}; }).then(function (body) {
          var code = String((body && body.error) || ('http_' + r.status));
          if (code === 'sign_missing') {
            throw signFail('sign_missing',
              'الرفع مش شغال دلوقتي: السيرفر مش لاقي مفتاح Cloudinary. المشكلة عنده مش عندك — جرّب بعد شوية.',
              'Uploads are down right now: the server has no Cloudinary key. Nothing is wrong on your side.');
          }
          if (code === 'too_many') {
            throw signFail('too_many',
              'رفعت كتير في وقت قصير. استنى دقيقتين وجرّب تاني.',
              'Too many uploads in a short time. Wait a couple of minutes.');
          }
          throw signFail(code,
            'السيرفر مارضيش يوقّع الرفع. جرّب تاني بعد شوية.',
            'The server did not sign the upload. Try again in a moment.');
        });
      });
    }).catch(function (err) {
      if (err && err.code) throw err;
      throw signFail('network',
        'مش قادر أوصل للسيرفر عشان يوقّع الرفع. اتأكد من النت وجرّب تاني.',
        'Could not reach the server to sign the upload. Check your connection and try again.');
    });
  }

  function uploader(file, opts) {
    opts = opts || {};
    var cfg = (window.NOKVETH_CONFIG && window.NOKVETH_CONFIG.cloudinary) || {};
    var cloud = cfg.cloudName;
    if (!cloud) {
      return {
        promise: Promise.reject(new Error(arabic()
          ? 'الرفع مش مضبوط: محتاج cloudName في assets/config.js.'
          : 'Upload is not configured: cloudName is missing in assets/config.js.')),
        cancel: function () {}
      };
    }

    var started = Date.now();
    var lastAt = started, lastLoaded = 0, speed = 0;
    var xhr = new XMLHttpRequest();
    var aborted = false;

    var promise = new Promise(function (resolve, reject) {
      xhr.open('POST', 'https://api.cloudinary.com/v1_1/' + cloud + '/auto/upload');
      xhr.upload.onprogress = function (ev) {
        if (!ev.lengthComputable) return;
        var now = Date.now();
        var dt = (now - lastAt) / 1000;
        if (dt >= 0.4) {
          var instant = (ev.loaded - lastLoaded) / dt;
          speed = speed ? speed * 0.6 + instant * 0.4 : instant;
          lastAt = now;
          lastLoaded = ev.loaded;
        }
        var left = speed > 0 ? (ev.total - ev.loaded) / speed : 0;
        if (opts.onProgress) opts.onProgress({
          loaded: ev.loaded, total: ev.total, pct: ev.loaded / ev.total,
          bytesPerSecond: speed, secondsLeft: left
        });
      };
      xhr.onload = function () {
        if (aborted) return;
        var data = null;
        try { data = JSON.parse(xhr.responseText); } catch (e) {}
        if (!data || data.error) {
          return reject(new Error((data && data.error && data.error.message) || (arabic()
            ? 'الرفع فشل. جرّب تاني.' : 'Upload failed. Try again.')));
        }
        var kind = kindOf(file);
        resolve({
          url: data.secure_url,
          name: file.name || (kind === 'audio' ? 'voice-note' : 'file'),
          type: file.type || 'application/octet-stream',
          size: file.size || 0, kind: kind,
          width: data.width || null, height: data.height || null,
          duration: data.duration || null, publicId: data.public_id || ''
        });
      };
      xhr.onerror = function () {
        if (aborted) return;
        reject(new Error(arabic() ? 'الرفع فشل. اتأكد من النت وجرّب تاني.' : 'Upload failed. Check your connection and try again.'));
      };
      xhr.onabort = function () {
        aborted = true;
        var err = new Error(arabic() ? 'الرفع اتلغى.' : 'Upload cancelled.');
        err.cancelled = true;
        reject(err);
      };
      var form = new FormData();
      form.append('file', file);
      sniffKind(file).then(function (real) {
        if (aborted) return;
        if (!bytesAgree(real, kindOf(file))) {
          reject(new Error(arabic()
            ? 'الملف ده مش زي ما اسمه بيقول. اختار ملف تاني.'
            : 'That file is not the kind its name says. Pick another one.'));
          return;
        }
        /* the one credential a Cloudinary upload accepts from this page: the
           Worker's signature for this request. No signature, no upload. */
        return signUpload(opts).then(function (sig) {
          if (aborted) return;
          form.append('api_key', sig.apiKey);
          form.append('timestamp', String(sig.timestamp));
          form.append('folder', sig.folder);
          form.append('signature', sig.signature);
          xhr.send(form);
        }).catch(function (err) {
          if (!aborted) reject(err);
        });
      }).catch(function (err) {
        if (!aborted) reject(err || new Error(arabic() ? 'الرفع فشل.' : 'Upload failed.'));
      });
    });

    return { promise: promise, cancel: function () { if (xhr.readyState !== 4) xhr.abort(); } };
  }

  function speedText(bytesPerSecond) {
    if (!bytesPerSecond) return '';
    var mbs = bytesPerSecond / (1024 * 1024);
    if (mbs >= 1) return mbs.toFixed(1) + ' MB/s';
    return Math.max(1, Math.round(bytesPerSecond / 1024)) + ' KB/s';
  }
  function leftText(seconds) {
    if (!seconds || !isFinite(seconds)) return '';
    if (seconds < 60) return Math.max(1, Math.round(seconds)) + (arabic() ? ' ث' : 's');
    return Math.floor(seconds / 60) + (arabic() ? ' د ' : 'm ') + Math.round(seconds % 60) + (arabic() ? ' ث' : 's');
  }

  /* the same clip at a chosen height. 0 means the original, untouched. */
  function qualityUrl(url, height) {
    if (!isCloudinary(url) || !height) return url;
    var p = splitUrl(url);
    if (!p) return url;
    var noExt = p.rest.replace(/\.[^.]+$/, '');
    return p.head + 'q_auto,f_mp4,w_' + height + '/' + noExt + '.mp4';
  }


  /* ---------- shrinking a big video in the browser ----------------------
     A clip over 40 MB is re-recorded at 720p from a canvas that draws the
     video frame by frame, with its own audio track carried over. It runs in
     real time, so it is only done for files big enough to be worth the wait,
     and the original is kept as the download either way. */
  function canCompressVideo() {
    return !!(window.MediaRecorder && HTMLCanvasElement.prototype.captureStream);
  }

  function compressVideo(file, opts) {
    opts = opts || {};
    if (!canCompressVideo()) return Promise.reject(new Error(arabic()
      ? 'المتصفح ده مش قادر يضغط الفيديو.' : 'This browser cannot compress video.'));
    var url = URL.createObjectURL(file);
    var video = document.createElement('video');
    video.src = url;
    video.muted = false;
    video.volume = 0;
    video.playsInline = true;
    video.preload = 'auto';

    return new Promise(function (resolve, reject) {
      video.onerror = function () {
        URL.revokeObjectURL(url);
        reject(new Error(arabic() ? 'مش قادر أقرأ الفيديو ده.' : 'That video could not be read.'));
      };
      video.onloadedmetadata = function () {
        var scale = Math.min(1, 720 / (video.videoHeight || 720));
        var w = Math.max(2, Math.round((video.videoWidth || 1280) * scale / 2) * 2);
        var h = Math.max(2, Math.round((video.videoHeight || 720) * scale / 2) * 2);
        var canvas = document.createElement('canvas');
        canvas.width = w;
        canvas.height = h;
        var ctx = canvas.getContext('2d');
        var stream = canvas.captureStream(30);
        /* the sound of the original comes along with the picture */
        try {
          var fromVideo = video.captureStream ? video.captureStream() : null;
          if (fromVideo) fromVideo.getAudioTracks().forEach(function (track) { stream.addTrack(track); });
        } catch (e) {}
        var mime = ['video/webm;codecs=vp9,opus', 'video/webm;codecs=vp8,opus', 'video/webm']
          .filter(function (m) { return window.MediaRecorder.isTypeSupported && MediaRecorder.isTypeSupported(m); })[0] || '';
        var rec = new MediaRecorder(stream, mime ? { mimeType: mime, videoBitsPerSecond: 2500000 } : undefined);
        var chunks = [];
        rec.ondataavailable = function (ev) { if (ev.data && ev.data.size) chunks.push(ev.data); };
        rec.onstop = function () {
          URL.revokeObjectURL(url);
          var blob = new Blob(chunks, { type: 'video/webm' });
          var name = (file.name || 'clip').replace(/\.[^.]+$/, '') + '.webm';
          resolve({ file: new File([blob], name, { type: 'video/webm' }), width: w, height: h });
        };
        rec.start(1000);
        video.currentTime = 0;
        video.play().catch(function () {});
        var draw = function () {
          if (video.ended) { try { rec.stop(); } catch (e) {} return; }
          ctx.drawImage(video, 0, 0, w, h);
          if (opts.onProgress) opts.onProgress(video.duration ? video.currentTime / video.duration : 0);
          requestAnimationFrame(draw);
        };
        requestAnimationFrame(draw);
      };
    });
  }

  window.NokvethMedia = {
    LIMITS: LIMITS,
    kindOf: kindOf,
    check: check,
    compressImage: compressImage,
    probeVideo: probeVideo,
    videoSecondsText: videoSecondsText,
    playUrl: playUrl,
    posterUrl: posterUrl,
    uploader: uploader,
    compressVideo: compressVideo,
    canCompressVideo: canCompressVideo,
    speedText: speedText,
    leftText: leftText,
    qualityUrl: qualityUrl
  };
})();
