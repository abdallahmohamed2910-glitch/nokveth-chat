/* Nokveth composer: the typing bar shows the same animated emoji a message does.
 *
 * The textarea stays in the DOM and stays the source of truth, because the rest
 * of the app reads `textarea.value`, counts characters from it, inserts from the
 * picker into it and sends from it. What the user types into is a contenteditable
 * layer on top; every keystroke is copied down into the textarea, so nothing
 * downstream has to change. If anything goes wrong the layer removes itself and
 * the plain textarea is back exactly as it was.
 *
 * The browser owns the text; we only ever swap the emoji character it just
 * inserted for a picture, and the break for a newline. Nothing is ever
 * re-rendered from scratch, so the caret is never rebuilt and never drifts.
 */
(function () {
  'use strict';
  if (!window.NOK_EMOJIFY) return;
  var AREAS = ['input', 'dmInput', 'roomInput'];
  var EMOJI = /\p{Extended_Pictographic}(?:\uFE0F|\u200D\p{Extended_Pictographic})*(?:[\u{1F3FB}-\u{1F3FF}])?|[\u{E000}-\u{F8FF}]/gu;

  function esc(s) {
    return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  }
  function emojiOf(n) {
    if (n.nodeName === 'IMG') return n.getAttribute('data-e') || n.getAttribute('alt') || '';
    if (n.nodeType === 1 && n.classList && n.classList.contains('nkemo-anim')) return n.getAttribute('data-e') || '';
    return null;
  }

  function textOf(root) {
    var out = '';
    (function walk(node) {
      for (var n = node.firstChild; n; n = n.nextSibling) {
        if (n.nodeType === 3) out += n.nodeValue;
        else if (n.nodeName === 'BR') out += '\n';
        else if (emojiOf(n) !== null) out += emojiOf(n);
        else {
          if (/^(DIV|P|LI)$/.test(n.nodeName) && out && out.slice(-1) !== '\n') out += '\n';
          walk(n);
        }
      }
    })(root);
    return out.replace(/\u200b/g, '');
  }

  var LIVE = null;
  function liveSet() {
    if (!LIVE) {
      LIVE = {};
      (window.NOK_LOTTIE || []).forEach(function (h) { LIVE[h] = 1; });
    }
    return LIVE;
  }

  /* a string -> nodes. An emoji that has a real animation is mounted straight
     into its own host, so the composer shows the same moving emoji a message
     does and nothing ever has to be swapped out under the caret. An emoji with
     no animation stays a still picture. */
  function nodesFor(str) {
    var frag = document.createDocumentFragment(), last = 0, m;
    EMOJI.lastIndex = 0;
    while ((m = EMOJI.exec(str)) !== null) {
      if (m.index > last) frag.appendChild(document.createTextNode(str.slice(last, m.index)));
      var tmp = document.createElement('div');
      tmp.innerHTML = window.NOK_EMOJIFY(esc(m[0]));
      var img = tmp.firstChild;
      if (img && img.nodeName === 'IMG') {
        var mm = /assets\/emoji\/([^/]+)\.png/.exec(img.getAttribute('src') || '');
        var hex = mm ? mm[1] : '';
        var apng = window.NOK_APNG || {};
        var apngUrl = apng[hex] || apng[hex.replace(/-fe0f/g, '')] || '';
        if (hex && !liveSet()[hex] && apngUrl) {
          var im = document.createElement('img');
          im.className = 'nkemo' + (/[\uE000-\uE0FF]/.test(m[0]) ? ' nkv' : '');
          im.src = apngUrl;
          im.setAttribute('data-e', m[0]);
          im.alt = m[0];
          im.decoding = 'async';
          frag.appendChild(im);
        } else if (hex && (liveSet()[hex] || (window.NOK_NKV && window.NOK_NKV[hex])) && window.NOK_LOTTIE_INTO) {
          var host = document.createElement('span');
          host.className = 'nkemo-anim';
          host.setAttribute('data-e', m[0]);
          host.setAttribute('contenteditable', 'false');
          if (window.NOK_LOTTIE_INTO(host, hex)) frag.appendChild(host);
          else frag.appendChild(img);
        } else {
          frag.appendChild(img);
        }
      } else {
        frag.appendChild(document.createTextNode(m[0]));
      }
      last = EMOJI.lastIndex;
      if (m[0] === '') break;
    }
    if (last < str.length) frag.appendChild(document.createTextNode(str.slice(last)));
    return frag;
  }

  function enhance(ta) {
    if (!ta || ta.__nkComposer) return;
    var wrap = ta.parentNode;
    if (!wrap) return;
    var ed = document.createElement('div');
    ed.className = 'nk-edit';
    ed.setAttribute('contenteditable', 'true');
    ed.setAttribute('role', 'textbox');
    ed.setAttribute('aria-multiline', 'true');
    ed.setAttribute('data-ph', ta.getAttribute('placeholder') || '');
    ed.setAttribute('dir', ta.getAttribute('dir') || getComputedStyle(ta).direction || 'rtl');
    ta.__nkComposer = ed;
    ta.classList.add('nk-edit-src');
    wrap.insertBefore(ed, ta.nextSibling);

    var syncing = false;

    function insertNodes(frag) {
      var sel = window.getSelection();
      if (!sel || !sel.rangeCount) return;
      if (frag.nodeType === 3 || frag.nodeType === 1) {
        var box = document.createDocumentFragment();
        box.appendChild(frag);
        frag = box;
      }
      var r = sel.getRangeAt(0);
      r.deleteContents();
      var lastNode = frag.lastChild;
      /* a block that ends on a newline puts the caret in front of it, so the next
         keystroke lands on the wrong line; a zero-width space after the break
         gives the caret somewhere real to sit (and it is stripped from the text) */
      if (lastNode && lastNode.nodeType === 3 && /\n$/.test(lastNode.nodeValue)) {
        var zw = document.createTextNode('\u200b');
        frag.appendChild(zw);
        lastNode = zw;
      }
      r.insertNode(frag);
      if (lastNode) {
        var after = document.createRange();
        after.setStartAfter(lastNode);
        after.collapse(true);
        sel.removeAllRanges();
        sel.addRange(after);
      }
      sync();
    }

    function sync() {
      var text = textOf(ed);
      syncing = true;
      ta.value = text;
      var off = Math.min(text.length, caretOffset());
      try { ta.setSelectionRange(off, off); } catch (e) {}
      ta.dispatchEvent(new Event('input', { bubbles: true }));
      syncing = false;
      var h = parseInt(ta.style.height, 10);
      if (h) ed.style.minHeight = h + 'px';
    }

    /* caret position in text units, used only to mirror it into the textarea for
       the mention menu and the char counter */
    function caretOffset() {
      var sel = window.getSelection();
      if (!sel || !sel.rangeCount) return ta.value.length;
      var r = sel.getRangeAt(0);
      if (!ed.contains(r.startContainer)) return ta.value.length;
      var count = 0;
      (function walk(node) {
        for (var n = node.firstChild; n; n = n.nextSibling) {
          if (n === r.startContainer && n.nodeType === 3) { count += r.startOffset; return; }
          if (n.nodeType === 3) count += n.nodeValue.length;
          else if (n.nodeName === 'BR') count += 1;
          else if (emojiOf(n) !== null) count += emojiOf(n).length || 1;
          else walk(n);
        }
      })(ed);
      return count;
    }

    ed.addEventListener('beforeinput', function (e) {
      var t = e.inputType;
      if (t === 'insertParagraph' || t === 'insertLineBreak') {
        e.preventDefault();
        insertNodes(document.createTextNode('\n'));
        return;
      }
      if (t === 'insertText' && e.data && EMOJI.test(e.data)) {
        EMOJI.lastIndex = 0;
        e.preventDefault();
        insertNodes(nodesFor(e.data));
        return;
      }
      EMOJI.lastIndex = 0;
      if (t === 'insertFromPaste') {
        var cd = e.dataTransfer;
        if (cd) {
          e.preventDefault();
          insertNodes(nodesFor(cd.getData('text/plain')));
        }
      }
    });

    ed.addEventListener('input', function () { sync(); });

    /* the picker, a GIF insert or anything else writing into the textarea */
    ta.addEventListener('input', function () {
      if (syncing) return;
      ed.innerHTML = '';
      var frag = nodesFor(ta.value);
      /* newlines are real text here; pre-wrap renders them as breaks */
      ed.appendChild(frag);
      var h = parseInt(ta.style.height, 10);
      if (h) ed.style.minHeight = h + 'px';
    });

    ed.addEventListener('keydown', function (e) {
      if (e.key === 'Enter') {
        e.preventDefault();
        if (e.shiftKey) { insertNodes(document.createTextNode('\n')); return; }
        ta.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', code: 'Enter', keyCode: 13, which: 13, bubbles: true, cancelable: true }));
        setTimeout(function () {
          if (ta.value !== textOf(ed)) { ed.innerHTML = ''; if (ta.value) ed.appendChild(nodesFor(ta.value)); }
        }, 0);
        return;
      }
      ta.dispatchEvent(new KeyboardEvent('keydown', { key: e.key, code: e.code, keyCode: e.keyCode, which: e.which, bubbles: true, cancelable: true }));
    });

    ed.addEventListener('blur', function () { ta.setSelectionRange(ta.value.length, ta.value.length); });

    var form = ta.closest && ta.closest('form');
    if (form) form.addEventListener('submit', function () {
      setTimeout(function () {
        if (ta.value !== textOf(ed)) { ed.innerHTML = ''; if (ta.value) ed.appendChild(nodesFor(ta.value)); }
      }, 0);
    });

    if (ta.value) ed.appendChild(nodesFor(ta.value));
    return ed;
  }

  /* ---- the send mark -------------------------------------------------------
     The button says send with a mark instead of a word: a paper plane drawn in
     the button's own colour, mirrored in RTL so it points the way the text runs.
     It carries its own class so the row can be restyled without touching this. */
  var SEND_MARK = '<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">' +
    '<path d="M3.4 11.1 20.1 3.6c.9-.4 1.8.5 1.4 1.4l-7.5 16.7c-.4.9-1.7.8-1.9-.2l-1.6-6.1-6.1-1.6c-1-.2-1.1-1.5-.2-1.9z"/>' +
    '<path d="M10.6 13.4 20 4.1" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" opacity=".55"/></svg>';
  function markSend() {
    Array.prototype.forEach.call(document.querySelectorAll('#sendBtn, .send-btn'), function (btn) {
      if (btn.__nkMark) return;
      btn.__nkMark = 1;
      btn.classList.add('nk-send');
      btn.innerHTML = SEND_MARK;
      if (!btn.getAttribute('aria-label')) btn.setAttribute('aria-label', 'إرسال');
      btn.setAttribute('title', 'إرسال');
    });
  }

  function start() {
    markSend();
    document.addEventListener('submit', function (ev) {
      var form = ev.target;
      if (!form || form.id !== 'composer') return;
      /* the app reads the value in its own handler; clearing happens after it */
      setTimeout(function () {
        var ed = document.querySelector('.nk-edit');
        if (ed) ed.innerHTML = '';
        AREAS.forEach(function (id) {
          var ta = document.getElementById(id);
          if (ta) { ta.value = ''; try { ta.dispatchEvent(new Event('input', { bubbles: true })); } catch (e) {} }
        });
      }, 0);
    }, true);
    AREAS.forEach(function (id) {
      var ta = document.getElementById(id);
      if (!ta) return;
      try { enhance(ta); }
      catch (err) {
        try {
          if (ta.__nkComposer && ta.__nkComposer.parentNode) ta.__nkComposer.parentNode.removeChild(ta.__nkComposer);
          ta.classList.remove('nk-edit-src');
          ta.__nkComposer = null;
        } catch (e2) {}
      }
    });
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start);
  else start();
  window.NOK_COMPOSER = { start: start };
})();
