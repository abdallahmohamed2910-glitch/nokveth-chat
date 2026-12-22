/* ==========================================================================
   Nokveth Chat - the video player
   The browser's own controls are replaced with ours: speed, jump back and
   forward, a scrub bar with a real frame under the finger, volume, full
   screen, picture in picture and a download of the original. The video starts
   on metadata only, so pressing play begins before the file has arrived.
   ========================================================================== */
(function () {
  'use strict';

  var root = null;
  var state = { list: [], index: 0, drag: false, hideTimer: null, previewAt: 0 };

  function ar() { return !window.NokvethI18n || window.NokvethI18n.lang() === 'ar'; }
  function L(en, arText) { return ar() ? arText : en; }

  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function clock(sec) {
    if (!isFinite(sec) || sec < 0) sec = 0;
    var h = Math.floor(sec / 3600);
    var m = Math.floor((sec % 3600) / 60);
    var s = Math.floor(sec % 60);
    var out = (m < 10 && h ? '0' : '') + m + ':' + (s < 10 ? '0' : '') + s;
    return h ? h + ':' + (m < 10 ? '0' + m : m) + ':' + (s < 10 ? '0' + s : s) : out;
  }

  var SPEEDS = [0.5, 0.75, 1, 1.25, 1.5, 2];
  /* the three heights Cloudinary can hand back; 0 is the file as uploaded */
  var QUALITIES = [720, 480, 0];
  function savedQuality() {
    var v = parseInt(localStorage.getItem('nokveth.videoQuality'), 10);
    return QUALITIES.indexOf(v) === -1 ? 720 : v;
  }
  function qualityLabel(q) { return q ? q + 'p' : L('Original', 'الأصلي'); }

  /* a dark frame: without a poster the browser paints its own grey media icon
     in the corner of the video, which reads as a broken button */
  var DARK_POSTER = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(
    '<svg xmlns="http://www.w3.org/2000/svg" width="16" height="9"><rect width="16" height="9" fill="#08080b"/></svg>');

  function build() {
    if (root && document.body.contains(root)) return root;
    root = document.createElement('div');
    root.id = 'playerRoot';
    root.className = 'pl-root';
    root.setAttribute('hidden', '');
    document.body.appendChild(root);
    return root;
  }

  function current() { return state.list[state.index] || null; }

  function open(opts) {
    var host = build();
    if (opts.list && opts.list.length) {
      state.list = opts.list;
      state.index = Math.max(0, opts.index || 0);
    } else {
      state.list = [opts];
      state.index = 0;
    }
    host.innerHTML =
      '<div class="pl-scrim" id="plScrim"></div>' +
      '<div class="pl-modal" role="dialog" aria-modal="true" aria-label="' + esc(L('Video player', 'مشغّل الفيديو')) + '">' +
        '<div class="pl-top">' +
          '<span class="pl-title" id="plTitle"></span>' +
          '<button type="button" class="pl-x" id="plClose" aria-label="' + esc(L('Close', 'إغلاق')) + '">✕</button>' +
        '</div>' +
        '<div class="pl-stage" id="plStage">' +
          '<video id="plVideo" playsinline preload="metadata"></video>' +
          '<div class="pl-cover" id="plCover" aria-hidden="true"></div>' +
          '<button type="button" class="pl-bigplay" id="plBigPlay" aria-label="' + esc(L('Play', 'تشغيل')) + '">' +
            '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M8 5v14l11-7z"/></svg>' +
          '</button>' +
          '<div class="pl-spinner" id="plSpin" hidden></div>' +
        '</div>' +
        '<div class="pl-bar">' +
          '<div class="pl-track" id="plTrack" role="slider" tabindex="0" aria-label="' + esc(L('Seek', 'شريط التقدم')) + '"' +
            ' aria-valuemin="0" aria-valuemax="100" aria-valuenow="0">' +
            '<span class="pl-buffer" id="plBuffer"></span>' +
            '<span class="pl-played" id="plPlayed"><i class="pl-knob"></i></span>' +
            '<span class="pl-tip" id="plTip" hidden><canvas id="plTipCanvas" width="160" height="90"></canvas><b id="plTipTime">0:00</b></span>' +
          '</div>' +
          '<div class="pl-row">' +
            '<button type="button" class="pl-btn" id="plPlay" aria-label="' + esc(L('Play', 'تشغيل')) + '"></button>' +
            '<span class="pl-extra" id="plExtra">' +
              '<button type="button" class="pl-btn" id="plBack" aria-label="' + esc(L('Back 10 seconds', 'تأخير 10 ثواني')) + '">' + svgBack() + '</button>' +
              '<button type="button" class="pl-btn" id="plFwd" aria-label="' + esc(L('Forward 10 seconds', 'تقديم 10 ثواني')) + '">' + svgFwd() + '</button>' +
            '</span>' +
            '<span class="pl-time" dir="ltr"><b id="plNow">--:--</b> / <span id="plTotal">--:--</span></span>' +
            '<span class="pl-gap"></span>' +
            '<button type="button" class="pl-btn wide" id="plQual" aria-label="' + esc(L('Video quality', 'جودة الفيديو')) + '">720p</button>' +
            '<button type="button" class="pl-btn wide" id="plSpeed" aria-label="' + esc(L('Playback speed', 'سرعة التشغيل')) + '">1×</button>' +
            '<button type="button" class="pl-btn" id="plMute" aria-label="' + esc(L('Mute', 'كتم الصوت')) + '">' + svgVol() + '</button>' +
            '<input type="range" class="pl-vol" id="plVol" min="0" max="1" step="0.05" value="1" aria-label="' + esc(L('Volume', 'مستوى الصوت')) + '">' +
            '<button type="button" class="pl-btn" id="plFs" aria-label="' + esc(L('Full screen', 'ملء الشاشة')) + '">' + svgFs() + '</button>' +
            '<span class="pl-extra" id="plExtra2">' +
              '<button type="button" class="pl-btn" id="plPip" aria-label="' + esc(L('Picture in picture', 'صورة داخل صورة')) + '">' + svgPip() + '</button>' +
              '<a class="pl-btn" id="plDl" download aria-label="' + esc(L('Download the original', 'تنزيل الأصل')) + '">' + svgDl() + '</a>' +
            '</span>' +
            '<button type="button" class="pl-btn pl-more-btn" id="plMore" aria-label="' + esc(L('More controls', 'باقي الأزرار')) + '" aria-expanded="false">⋯</button>' +
          '</div>' +
        '</div>' +
        (state.list.length > 1 ? '<button type="button" class="pl-nav prev" id="plPrev" aria-label="' + esc(L('Previous', 'السابق')) + '">‹</button>' +
          '<button type="button" class="pl-nav next" id="plNext" aria-label="' + esc(L('Next', 'التالي')) + '">›</button>' : '') +
      '</div>';

    host.removeAttribute('hidden');
    document.body.classList.add('pl-open');
    load();
    wire();
    return host;
  }

  function svgPlay() { return '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M8 5v14l11-7z"/></svg>'; }
  function svgPause() { return '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M7 5h4v14H7zM13 5h4v14h-4z"/></svg>'; }
  function svgBack() { return '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M11 8 7 12l4 4"/><path d="M7 12h7a4 4 0 0 1 0 8h-1"/></svg>'; }
  function svgFwd() { return '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m13 8 4 4-4 4"/><path d="M17 12h-7a4 4 0 0 0 0 8h1"/></svg>'; }
  function svgVol() { return '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 10v4h3l4 3V7L7 10z"/><path d="M15 9a4 4 0 0 1 0 6"/></svg>'; }
  function svgMute() { return '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 10v4h3l4 3V7L7 10z"/><path d="m15 9 5 6M20 9l-5 6"/></svg>'; }
  function svgPip() { return '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="5" width="18" height="14" rx="2"/><rect x="12" y="11" width="6" height="5" rx="1"/></svg>'; }
  function svgFs() { return '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 9V4h5M20 15v5h-5M15 4h5v5M9 20H4v-5"/></svg>'; }
  function svgDl() { return '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 4v10M8 11l4 4 4-4"/><path d="M4 19h16"/></svg>'; }

  function load() {
    var item = current();
    if (!item) return;
    var v = root.querySelector('#plVideo');
    v.poster = item.poster || DARK_POSTER;
    v.src = item.src;
    v.playbackRate = 1;
    root.querySelector('#plTitle').textContent = item.name || L('Video', 'فيديو');
    root.querySelector('#plSpeed').textContent = '1×';
    var q = savedQuality();
    root.querySelector('#plQual').textContent = qualityLabel(q);
    applyQuality(v, q, item);
    root.querySelector('#plNow').textContent = '--:--';
    root.querySelector('#plTotal').textContent = '--:--';
    var dl = root.querySelector('#plDl');
    dl.href = item.original || item.src;
    dl.setAttribute('download', item.name || 'video.mp4');
    setPlayIcon(false);
    var prev = root.querySelector('#plPrev'), next = root.querySelector('#plNext');
    if (prev) prev.disabled = state.index === 0;
    if (next) next.disabled = state.index >= state.list.length - 1;
  }

  /* the height the person asked for, applied to the clip they are watching */
  function applyQuality(v, height, item) {
    var M = window.NokvethMedia;
    var base = (item && item.original) || v.getAttribute('data-base') || v.src;
    if (!v.getAttribute('data-base')) v.setAttribute('data-base', base);
    var next = M && M.qualityUrl ? M.qualityUrl(base, height) : base;
    if (next !== v.src) v.src = next;
  }

  function setPlayIcon(playing) {
    var b = root.querySelector('#plPlay');
    if (b) b.innerHTML = playing ? svgPause() : svgPlay();
    var big = root.querySelector('#plBigPlay');
    if (big) big.hidden = playing;
  }

  function wire() {
    var v = root.querySelector('#plVideo');
    var track = root.querySelector('#plTrack');
    var played = root.querySelector('#plPlayed');
    var buffer = root.querySelector('#plBuffer');
    var tip = root.querySelector('#plTip');
    var tipTime = root.querySelector('#plTipTime');
    var tipCanvas = root.querySelector('#plTipCanvas');
    var spin = root.querySelector('#plSpin');

    var qualBtn = root.querySelector('#plQual');
    if (qualBtn) qualBtn.addEventListener('click', function () {
      var item = current();
      if (!item) return;
      var at = v.currentTime;
      var wasPlaying = !v.paused;
      var q = savedQuality();
      var next = QUALITIES[(QUALITIES.indexOf(q) + 1) % QUALITIES.length];
      localStorage.setItem('nokveth.videoQuality', String(next));
      qualBtn.textContent = qualityLabel(next);
      applyQuality(v, next, item);
      /* the same moment in the new height, not back to the start */
      var resume = function () {
        v.removeEventListener('loadedmetadata', resume);
        try { v.currentTime = at; } catch (e) {}
        if (wasPlaying) v.play().catch(function () {});
      };
      v.addEventListener('loadedmetadata', resume);
    });

    var moreBtn = root.querySelector('#plMore');
    if (moreBtn) moreBtn.addEventListener('click', function () {
      var row = root.querySelector('.pl-row');
      var open = row.classList.toggle('more-open');
      moreBtn.setAttribute('aria-expanded', open ? 'true' : 'false');
    });

    root.querySelector('#plClose').addEventListener('click', close);
    root.querySelector('#plScrim').addEventListener('click', close);

    function toggle() { if (v.paused) v.play().catch(function () {}); else v.pause(); }
    root.querySelector('#plPlay').addEventListener('click', toggle);
    root.querySelector('#plBigPlay').addEventListener('click', toggle);
    v.addEventListener('click', toggle);

    root.querySelector('#plBack').addEventListener('click', function () { v.currentTime = Math.max(0, v.currentTime - 10); });
    root.querySelector('#plFwd').addEventListener('click', function () { v.currentTime = Math.min(v.duration || 0, v.currentTime + 10); });

    root.querySelector('#plSpeed').addEventListener('click', function () {
      var i = SPEEDS.indexOf(v.playbackRate);
      var next = SPEEDS[(i + 1) % SPEEDS.length];
      v.playbackRate = next;
      root.querySelector('#plSpeed').textContent = (next === 1 ? '1' : String(next)) + '×';
    });

    var mute = root.querySelector('#plMute');
    var vol = root.querySelector('#plVol');
    mute.addEventListener('click', function () {
      v.muted = !v.muted;
      mute.innerHTML = v.muted ? svgMute() : svgVol();
      mute.setAttribute('aria-label', v.muted ? L('Unmute', 'إلغاء الكتم') : L('Mute', 'كتم الصوت'));
      vol.value = v.muted ? 0 : v.volume;
    });
    vol.addEventListener('input', function () {
      v.volume = parseFloat(vol.value);
      v.muted = v.volume === 0;
      mute.innerHTML = v.muted ? svgMute() : svgVol();
    });

    root.querySelector('#plPip').addEventListener('click', function () {
      if (!document.pictureInPictureEnabled || !v.requestPictureInPicture) {
        toast(L('Picture in picture is not available in this browser.', 'الصورة داخل صورة مش متاحة في المتصفح ده.'));
        return;
      }
      if (document.pictureInPictureElement) document.exitPictureInPicture().catch(function () {});
      else v.requestPictureInPicture().catch(function () {});
    });

    root.querySelector('#plFs').addEventListener('click', function () {
      var modal = root.querySelector('.pl-modal');
      if (document.fullscreenElement) document.exitFullscreen().catch(function () {});
      else if (modal.requestFullscreen) modal.requestFullscreen().catch(function () {});
    });

    v.addEventListener('play', function () { setPlayIcon(true); });
    v.addEventListener('pause', function () { setPlayIcon(false); });
    v.addEventListener('waiting', function () { spin.hidden = false; });
    v.addEventListener('playing', function () { spin.hidden = true; hideCover(); });
    v.addEventListener('loadeddata', hideCover);
    function hideCover() {
      var cover = root && root.querySelector('#plCover');
      if (cover) cover.classList.add('gone');
    }
    /* the time follows a seek too, not only playback */
    v.addEventListener('seeked', function () {
      var el = root && root.querySelector('#plNow');
      if (el) el.textContent = clock(v.currentTime);
    });
    v.addEventListener('loadedmetadata', function () {
      var el = root && root.querySelector('#plTotal');
      if (el) el.textContent = clock(v.duration);
    });
    v.addEventListener('timeupdate', function () {
      if (!root || !root.querySelector('#plNow')) return; /* closed mid-play */
      var pct = v.duration ? (v.currentTime / v.duration) * 100 : 0;
      played.style.width = pct + '%';
      track.setAttribute('aria-valuenow', Math.round(pct));
      track.setAttribute('aria-valuetext', clock(v.currentTime) + ' / ' + clock(v.duration));
      root.querySelector('#plNow').textContent = clock(v.currentTime);
      var dl = root.querySelector('#plDl');
      if (dl && !dl.getAttribute('download')) dl.setAttribute('download', 'video.mp4');
    });
    v.addEventListener('progress', function () {
      if (!root || !root.querySelector('#plBuffer')) return;
      try {
        if (v.buffered.length) {
          var end = v.buffered.end(v.buffered.length - 1);
          buffer.style.width = (v.duration ? (end / v.duration) * 100 : 0) + '%';
        }
      } catch (e) {}
    });
    v.addEventListener('ended', function () {
      setPlayIcon(false);
      if (state.list.length > 1 && state.index < state.list.length - 1) { state.index++; load(); v.play().catch(function () {}); }
    });

    function seekTo(clientX) {
      var r = track.getBoundingClientRect();
      var ratio = Math.min(1, Math.max(0, (clientX - r.left) / r.width));
      if (v.duration) v.currentTime = ratio * v.duration;
    }
    track.addEventListener('pointerdown', function (ev) {
      state.drag = true;
      track.setPointerCapture(ev.pointerId);
      seekTo(ev.clientX);
    });
    track.addEventListener('pointermove', function (ev) {
      var r = track.getBoundingClientRect();
      var ratio = Math.min(1, Math.max(0, (ev.clientX - r.left) / r.width));
      tip.hidden = false;
      var left = Math.min(r.width - 40, Math.max(0, ratio * r.width));
      tip.style.left = left + 'px';
      tipTime.textContent = clock((v.duration || 0) * ratio);
      drawTip((v.duration || 0) * ratio);
      if (state.drag) seekTo(ev.clientX);
    });
    track.addEventListener('pointerleave', function () { tip.hidden = true; });
    window.addEventListener('pointerup', function () { state.drag = false; });

    track.addEventListener('keydown', function (ev) {
      if (ev.key === 'ArrowRight') { ev.preventDefault(); v.currentTime = Math.min(v.duration || 0, v.currentTime + (ev.shiftKey ? 10 : 5)); }
      if (ev.key === 'ArrowLeft') { ev.preventDefault(); v.currentTime = Math.max(0, v.currentTime - (ev.shiftKey ? 10 : 5)); }
      if (ev.key === 'Home') { ev.preventDefault(); v.currentTime = 0; }
    });

    /* a frame under the finger: a second, silent video is seeked and drawn.
       When the browser refuses to draw it, the time alone is still shown. */
    var tipVideo = document.createElement('video');
    tipVideo.preload = 'metadata';
    tipVideo.muted = true;
    tipVideo.src = v.src;
    var tipBusy = false;
    function drawTip(at) {
      if (tipBusy || !at) return;
      tipBusy = true;
      var done = function () { tipBusy = false; };
      tipVideo.addEventListener('seeked', function once() {
        tipVideo.removeEventListener('seeked', once);
        try {
          var ctx = tipCanvas.getContext('2d');
          ctx.drawImage(tipVideo, 0, 0, tipCanvas.width, tipCanvas.height);
          tipCanvas.style.opacity = '1';
        } catch (e) { tipCanvas.style.opacity = '0'; }
        done();
      });
      try { tipVideo.currentTime = Math.min(at, (tipVideo.duration || at) - 0.05); } catch (e) { done(); }
      setTimeout(done, 600);
    }

    var prev = root.querySelector('#plPrev'), next = root.querySelector('#plNext');
    if (prev) prev.addEventListener('click', function () { if (state.index > 0) { state.index--; load(); } });
    if (next) next.addEventListener('click', function () { if (state.index < state.list.length - 1) { state.index++; load(); } });

    document.addEventListener('keydown', onKey, true);
  }

  function onKey(ev) {
    if (!root || root.hasAttribute('hidden')) return;
    var v = root.querySelector('#plVideo');
    if (!v) return;
    var tag = (ev.target && ev.target.tagName) || '';
    if (tag === 'INPUT' && ev.target.id === 'plVol') return;
    var step = ev.shiftKey ? 10 : 5;
    if (ev.key === 'Escape') { ev.preventDefault(); close(); return; }
    if (ev.key === ' ' || ev.code === 'Space') {
      ev.preventDefault();
      if (v.paused) v.play().catch(function () {}); else v.pause();
      return;
    }
    if (ev.key === 'ArrowRight') { ev.preventDefault(); v.currentTime = Math.min(v.duration || 0, v.currentTime + step); return; }
    if (ev.key === 'ArrowLeft') { ev.preventDefault(); v.currentTime = Math.max(0, v.currentTime - step); return; }
    if (ev.key === 'ArrowUp') { ev.preventDefault(); v.volume = Math.min(1, v.volume + 0.1); return; }
    if (ev.key === 'ArrowDown') { ev.preventDefault(); v.volume = Math.max(0, v.volume - 0.1); return; }
    if (ev.key === 'm' || ev.key === 'M') { v.muted = !v.muted; return; }
    if (ev.key === 'f' || ev.key === 'F') {
      var modal = root.querySelector('.pl-modal');
      if (document.fullscreenElement) document.exitFullscreen().catch(function () {});
      else if (modal.requestFullscreen) modal.requestFullscreen().catch(function () {});
    }
  }

  function close() {
    if (!root) return;
    var v = root.querySelector('#plVideo');
    if (v) { v.pause(); v.removeAttribute('src'); v.load(); }
    root.setAttribute('hidden', '');
    root.innerHTML = '';
    document.body.classList.remove('pl-open');
    document.removeEventListener('keydown', onKey, true);
  }

  function toast(msg) {
    if (window.NokvethGamesBridge && window.NokvethGamesBridge.toast) window.NokvethGamesBridge.toast(msg);
  }

  /* every video on the page opens here; the room's other videos come along,
     so the arrows move between clips */
  function openFrom(el) {
    var list = Array.prototype.map.call(document.querySelectorAll('.chat-video'), function (vid) {
      return {
        src: vid.getAttribute('data-src') || vid.currentSrc || vid.getAttribute('src'),
        poster: vid.getAttribute('poster') || '',
        name: vid.getAttribute('data-name') || L('Video', 'فيديو'),
        original: vid.getAttribute('data-original') || ''
      };
    }).filter(function (x) { return x.src; });
    var mine = el.getAttribute('data-src') || el.currentSrc || el.getAttribute('src');
    var index = 0;
    for (var i = 0; i < list.length; i++) if (list[i].src === mine) index = i;
    open({ list: list.length ? list : null, index: index, src: mine,
      poster: el.getAttribute('poster') || '', name: el.getAttribute('data-name') || L('Video', 'فيديو'),
      original: el.getAttribute('data-original') || '' });
  }

  document.addEventListener('click', function (ev) {
    var frame = ev.target.closest && ev.target.closest('.video-frame');
    if (!frame) return;
    var vid = frame.querySelector('video');
    if (!vid) return;
    /* anywhere on the still, the clip or the expand mark opens the player */
    ev.preventDefault();
    openFrom(vid);
  }, true);

  window.NokvethPlayer = { open: open, openFrom: openFrom, close: close };
})();
