/* Nokveth Chat — image and video helpers.
 * Kept in its own file so the chat code stays small: compression, limits and
 * Cloudinary URL derivations live here and nowhere else.
 */
(function () {
  'use strict';

  var LIMITS = {
    imageMB: 20,
    videoMB: 60,
    videoSeconds: 180,
    imageEdge: 1600,      /* longest side after compression */
    imageQuality: 0.82
  };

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
    if (kind === 'image' && mb(file.size) > LIMITS.imageMB) {
      return { ok: false, kind: kind, reason: 'That image is ' + mb(file.size).toFixed(1) + ' MB. The limit is ' + LIMITS.imageMB + ' MB.' };
    }
    if (kind === 'video' && mb(file.size) > LIMITS.videoMB) {
      return { ok: false, kind: kind, reason: 'That video is ' + mb(file.size).toFixed(1) + ' MB. The limit is ' + LIMITS.videoMB + ' MB — trim it or record a shorter clip.' };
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

  window.NokvethMedia = {
    LIMITS: LIMITS,
    kindOf: kindOf,
    check: check,
    compressImage: compressImage,
    probeVideo: probeVideo,
    videoSecondsText: videoSecondsText,
    playUrl: playUrl,
    posterUrl: posterUrl
  };
})();
