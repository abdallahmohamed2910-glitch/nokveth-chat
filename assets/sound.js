/* ==========================================================================
   Nokveth Chat - sound, haptics and the little confirmations
   Every sound is made in the browser with an oscillator: no files to download,
   nothing to cache, and each one can be tuned in a line. The audio context is
   only created on the first real gesture, because a browser refuses to make a
   sound before that.
   ========================================================================== */
(function () {
  'use strict';

  var ctx = null;
  var unlocked = false;

  function ar() { return !window.NokvethI18n || window.NokvethI18n.lang() === 'ar'; }
  function L(en, arabic) { return ar() ? arabic : en; }

  function settings() {
    var muted = localStorage.getItem('nokveth.sound') === '0';
    var vol = parseFloat(localStorage.getItem('nokveth.soundVolume'));
    var haptics = localStorage.getItem('nokveth.haptics') !== '0';
    return { muted: muted, volume: isFinite(vol) ? vol : 0.6, haptics: haptics };
  }
  function setSound(on) { localStorage.setItem('nokveth.sound', on ? '1' : '0'); }
  function setVolume(v) { localStorage.setItem('nokveth.soundVolume', String(Math.max(0, Math.min(1, v)))); }
  function setHaptics(on) { localStorage.setItem('nokveth.haptics', on ? '1' : '0'); }

  function audio() {
    if (!unlocked) return null;
    if (ctx) return ctx;
    var Ctx = window.AudioContext || window.webkitAudioContext;
    if (!Ctx) return null;
    ctx = new Ctx();
    return ctx;
  }

  /* one note: a frequency, a length and a shape */
  function note(freq, startAt, duration, type, peak) {
    var c = audio();
    if (!c) return;
    var s = settings();
    if (s.muted) return;
    var osc = c.createOscillator();
    var gain = c.createGain();
    osc.type = type || 'sine';
    osc.frequency.setValueAtTime(freq, c.currentTime + startAt);
    var level = Math.max(0.0001, (peak || 0.12) * s.volume);
    gain.gain.setValueAtTime(0.0001, c.currentTime + startAt);
    gain.gain.exponentialRampToValueAtTime(level, c.currentTime + startAt + 0.012);
    gain.gain.exponentialRampToValueAtTime(0.0001, c.currentTime + startAt + duration);
    osc.connect(gain);
    gain.connect(c.destination);
    osc.start(c.currentTime + startAt);
    osc.stop(c.currentTime + startAt + duration + 0.02);
  }

  function buzz(pattern) {
    var s = settings();
    if (!s.haptics || !navigator.vibrate) return;
    try { navigator.vibrate(pattern); } catch (e) {}
  }

  var SOUNDS = {
    send: function () { note(1200, 0, 0.06, 'sine', 0.10); buzz(10); },
    receive: function () { note(880, 0, 0.09, 'sine', 0.11); note(1320, 0.09, 0.12, 'sine', 0.09); buzz([10, 20, 10]); },
    notify: function () { note(1760, 0, 0.3, 'sine', 0.09); },
    error: function () { note(220, 0, 0.14, 'square', 0.07); buzz([14, 30, 14]); },
    win: function () { [523, 659, 784, 1047].forEach(function (f, i) { note(f, i * 0.09, 0.18, 'sine', 0.10); }); buzz([10, 40, 10, 40, 20]); },
    join: function () { note(660, 0, 0.1, 'sine', 0.09); },
    copy: function () { note(1046, 0, 0.07, 'sine', 0.08); }
  };

  function play(kind) {
    var fn = SOUNDS[kind];
    if (!fn) return;
    try { fn(); } catch (e) {}
  }

  /* the first gesture of any kind opens the audio context for the session */
  function unlock() {
    if (unlocked) return;
    unlocked = true;
    var c = audio();
    if (c && c.state === 'suspended') c.resume().catch(function () {});
    document.removeEventListener('pointerdown', unlock, true);
    document.removeEventListener('keydown', unlock, true);
    document.removeEventListener('touchstart', unlock, true);
  }
  document.addEventListener('pointerdown', unlock, true);
  document.addEventListener('keydown', unlock, true);
  document.addEventListener('touchstart', unlock, true);

  /* an arriving message makes the receive sound once per new bubble */
  var seen = new WeakSet();
  function watchMessages() {
    var list = document.getElementById('messageList');
    if (!list) return;
    var first = true;
    var obs = new MutationObserver(function (records) {
      if (first) { first = false; return; }
      var fresh = 0;
      records.forEach(function (r) {
        Array.prototype.forEach.call(r.addedNodes || [], function (n) {
          if (n.nodeType !== 1) return;
          if (!n.classList || !n.classList.contains('msg')) return;
          if (seen.has(n)) return;
          seen.add(n);
          /* my own message is already covered by the send sound */
          if (!n.classList.contains('mine')) fresh++;
        });
      });
      if (fresh) play('receive');
    });
    obs.observe(list, { childList: true });
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', watchMessages);
  else watchMessages();

  /* a small panel in the sidebar: sound, its level, and the buzz */
  function settingsPanel() {
    var host = document.getElementById('modalRoot');
    if (!host) return;
    var s = settings();
    host.innerHTML =
      '<div class="modal-scrim" id="sndScrim"><div class="modal snd-modal">' +
        '<div class="modal-head"><h3>' + L('Sound and buzz', 'الصوت والهزاز') + '</h3>' +
        '<button class="icon-btn" id="sndClose" aria-label="' + L('Close', 'إغلاق') + '">✕</button></div>' +
        '<div class="modal-body">' +
          '<label class="snd-row"><span>' + L('Sounds', 'الأصوات') + '</span>' +
            '<input type="checkbox" id="sndOn" ' + (s.muted ? '' : 'checked') + ' role="switch"></label>' +
          '<label class="snd-row"><span>' + L('Level', 'مستوى الصوت') + '</span>' +
            '<input type="range" id="sndVol" min="0" max="1" step="0.05" value="' + s.volume + '"></label>' +
          '<label class="snd-row"><span>' + L('Buzz', 'الهزاز') + '</span>' +
            '<input type="checkbox" id="sndHap" ' + (s.haptics ? 'checked' : '') + ' role="switch"></label>' +
          '<p class="hint">' + L('Each sound is made in the browser, so nothing is downloaded.',
            'كل صوت بيتعمل في المتصفح نفسه، مفيش ملفات بتتحمل.') + '</p>' +
        '</div>' +
      '</div></div>';
    var close = function () { host.innerHTML = ''; };
    host.querySelector('#sndClose').addEventListener('click', close);
    host.querySelector('#sndScrim').addEventListener('click', function (ev) { if (ev.target.id === 'sndScrim') close(); });
    host.querySelector('#sndOn').addEventListener('change', function (ev) { setSound(ev.target.checked); if (ev.target.checked) play('copy'); });
    host.querySelector('#sndVol').addEventListener('input', function (ev) { setVolume(parseFloat(ev.target.value)); play('copy'); });
    host.querySelector('#sndHap').addEventListener('change', function (ev) { setHaptics(ev.target.checked); if (ev.target.checked) buzz(15); });
  }

  window.NokvethSound = {
    play: play,
    send: function () { play('send'); },
    receive: function () { play('receive'); },
    notify: function () { play('notify'); },
    error: function () { play('error'); },
    win: function () { play('win'); },
    join: function () { play('join'); },
    copy: function () { play('copy'); },
    buzz: buzz,
    settings: settings,
    setSound: setSound,
    setVolume: setVolume,
    setHaptics: setHaptics,
    openSettings: settingsPanel
  };
})();
