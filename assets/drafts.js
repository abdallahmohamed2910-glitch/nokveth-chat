/* Nokveth Chat — drafts
 * ---------------------------------------------------------------------------
 * A half-written message survives a reload, a dead battery and a tap on the
 * wrong tab. The text is kept on this device only (localStorage), one entry for
 * the public room and one for each private thread, and it is thrown away the
 * moment the message is sent - so nothing is ever restored on top of a message
 * that already went out.
 *
 * It lives in its own file so the chat controller does not change: it only
 * listens to the two composers and fills them back in when a thread opens.
 */
(function () {
  'use strict';

  var ROOM_KEY = 'nokveth.draft.room';
  var DM_KEY = 'nokveth.draft.dm.';
  var MAX = 4000;

  function store() {
    try { return window.localStorage; } catch (e) { return null; }
  }
  function get(key) {
    var s = store();
    if (!s || !key) return '';
    try { return s.getItem(key) || ''; } catch (e) { return ''; }
  }
  function put(key, value) {
    var s = store();
    if (!s || !key) return;
    try {
      if (value) s.setItem(key, value);
      else s.removeItem(key);
    } catch (e) {}
  }

  /* which thread is on screen: the room, or the private chat whose header is
     showing. The name in the header is the key, so two threads never share a
     draft. */
  function dmName() {
    var head = document.querySelector('#dmView .dm-who');
    if (!head) return '';
    var name = (head.querySelector('strong') || head).innerText || '';
    return String(name).split('\n')[0].trim().slice(0, 40);
  }
  function dmVisible() {
    var v = document.getElementById('dmView');
    return !!v && !v.hidden && v.offsetParent !== null;
  }
  function dmKey() {
    var n = dmName();
    return n ? DM_KEY + n.toLowerCase() : '';
  }

  function setField(el, text) {
    if (!el || !text) return;
    if (el.value) return;                      /* never overwrite what is typed now */
    el.value = text.slice(0, MAX);
    try { el.dispatchEvent(new Event('input', { bubbles: true })); } catch (e) {}
  }

  function restoreRoom() {
    var input = document.getElementById('input');
    if (!input) return;
    setField(input, get(ROOM_KEY));
  }
  function restoreDm() {
    var input = document.getElementById('dmInput');
    if (!input) return;
    setField(input, get(dmKey()));
  }

  function wireInput(el, keyFn) {
    if (!el) return;
    var timer = null;
    el.addEventListener('input', function () {
      clearTimeout(timer);
      timer = setTimeout(function () { put(keyFn(), el.value.trim() ? el.value : ''); }, 350);
    });
  }

  function start() {
    var room = document.getElementById('input');
    var dm = document.getElementById('dmInput');
    var roomForm = document.getElementById('composer');
    var dmForm = document.getElementById('dmComposer');

    wireInput(room, function () { return ROOM_KEY; });
    wireInput(dm, dmKey);

    /* sending clears the draft: the message is out, nothing to restore */
    if (roomForm) roomForm.addEventListener('submit', function () {
      put(ROOM_KEY, '');
    }, true);
    if (dmForm) dmForm.addEventListener('submit', function () {
      put(dmKey(), '');
    }, true);

    /* the app clears the field itself after a send; a field that is empty now
       means there is no draft, whatever was there a moment ago */
    if (room) room.addEventListener('input', function () {
      if (!room.value) put(ROOM_KEY, '');
    });
    if (dm) dm.addEventListener('input', function () {
      if (!dm.value) put(dmKey(), '');
    });

    restoreRoom();

    /* a private thread opens by taking the hidden attribute off its view */
    var view = document.getElementById('dmView');
    if (view && window.MutationObserver) {
      var wasOpen = dmVisible();
      new MutationObserver(function () {
        var open = dmVisible();
        if (open && !wasOpen) restoreDm();
        wasOpen = open;
      }).observe(view, { attributes: true, attributeFilter: ['hidden', 'class'] });
    }
  }

  /* a shared phone: the moment the sign-in screen comes back the drafts go
     with it. A half-written private message is nobody else's to read. */
  function wipeOnSignOut() {
    var auth = document.getElementById('authScreen');
    if (!auth || !window.MutationObserver) return;
    new MutationObserver(function () {
      if (auth.hidden) return;
      var s = store();
      if (!s) return;
      try {
        var keys = [];
        for (var i = 0; i < s.length; i++) {
          var k = s.key(i);
          if (k && k.indexOf('nokveth.draft.') === 0) keys.push(k);
        }
        keys.forEach(function (k) { s.removeItem(k); });
      } catch (e) {}
    }).observe(auth, { attributes: true, attributeFilter: ['hidden', 'class'] });
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', function () { start(); wipeOnSignOut(); });
  else { start(); wipeOnSignOut(); }
})();
