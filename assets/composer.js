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
  /* a flag is a pair of regional indicators and a keycap is a digit plus a
     combining enclosing keycap: neither is Extended_Pictographic, so both were
     missed here and the layer showed the raw characters while the bubble drew a
     tile. The same three shapes the message pass knows. */
  var EMOJI = /\p{Extended_Pictographic}(?:\uFE0F|\u200D\p{Extended_Pictographic})*(?:[\u{1F3FB}-\u{1F3FF}])?|[\u{1F1E6}-\u{1F1FF}]{2}|[0-9#*]\uFE0F?\u20E3|[\u{E000}-\u{F8FF}]/gu;

  function esc(s) {
    return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  }
  function emojiOf(n) {
    if (n.nodeName === 'IMG') return n.getAttribute('data-e') || n.getAttribute('alt') || '';
    if (n.nodeType === 1 && n.classList && n.classList.contains('nkemo-anim')) return n.getAttribute('data-e') || '';
    /* a sprite tile is a span, and the character it stands for has to come back
       out of it: the textarea is what gets sent */
    if (n.nodeType === 1 && n.classList && n.classList.contains('nkemo')) return n.getAttribute('data-e') || '';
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
        /* the local animated file wins over the remote Lottie set: it is the
           same artwork the picker draws, it needs no network the page's policy
           may forbid, and it keeps the three surfaces on one renderer */
        if (hex && apngUrl) {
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
      } else if (img && img.nodeName === 'SPAN') {
        /* no animation for this character: the picker's tile, built by
           NOKVETH_EMOJIFY, so the composer and the bubble agree */
        frag.appendChild(img);
      } else {
        frag.appendChild(document.createTextNode(m[0]));
      }
      last = EMOJI.lastIndex;
      if (m[0] === '') break;
    }
    if (last < str.length) frag.appendChild(document.createTextNode(str.slice(last)));
    return frag;
  }

  /* the direction the page is written in right now. The layer used to take it
     once, at build time, from a textarea that had no dir of its own: the page
     switches to rtl a moment later, so an Arabic composer kept typing against
     the left edge. Read it from the document and follow it. */
  function pageDir() {
    return document.documentElement.getAttribute('dir') || 'rtl';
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
    /* this layer is what people read, and the page translates the textarea's
       placeholder after the layer is built - which is why an Arabic page showed
       an English "Message" in its composer. Follow the placeholder wherever it
       goes, in both directions. */
    if (window.MutationObserver) {
      new MutationObserver(function () {
        ed.setAttribute('data-ph', ta.getAttribute('placeholder') || '');
      }).observe(ta, { attributes: true, attributeFilter: ['placeholder'] });
    }
    ed.setAttribute('dir', pageDir());
    /* the language can change under a built composer (the switch in the sidebar),
       and the direction has to change with it */
    if (window.MutationObserver) {
      new MutationObserver(function () { ed.setAttribute('dir', pageDir()); })
        .observe(document.documentElement, { attributes: true, attributeFilter: ['dir', 'lang'] });
    }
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
      /* the textarea is hidden and the app still sizes it for its own layout;
         copying that height onto the layer people type into is what made the
         pill a tall box around a single line. The layer grows with its own text
         and the five-line cap in the stylesheet is what stops it. */
      ed.style.minHeight = '';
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
      /* the textarea is hidden and the app still sizes it for its own layout;
         copying that height onto the layer people type into is what made the
         pill a tall box around a single line. The layer grows with its own text
         and the five-line cap in the stylesheet is what stops it. */
      ed.style.minHeight = '';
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

    /* the app still calls focus() on the textarea - opening a chat, after a
       send, when a reply starts. The textarea is a 1px value holder now, so a
       focus that lands on it would type into something nobody can see: hand it
       to the layer people actually read. */
    ta.addEventListener('focus', function () {
      if (ed && document.activeElement === ta) { try { ed.focus(); } catch (e) {} }
    });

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
     The button says send with a mark instead of a word: the folded chevron, two
     strokes meeting in a fold, drawn in the button's own colour and mirrored in
     RTL so it points the way the text runs. It carries its own class so the row
     can be restyled without touching this, and the whole mark is one constant:
     swapping it is this string and nothing else. */
  var SEND_MARK = '<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">' +
    '<path fill-rule="evenodd" d="M3 3.4 20.4 12 3 20.6 7.9 12z M7.9 12 3.6 11.4 3.6 12.6z"/></svg>';
  function markSend() {
    Array.prototype.forEach.call(document.querySelectorAll('#sendBtn, .send-btn'), function (btn) {
      if (btn.__nkMark) return;
      btn.__nkMark = 1;
      btn.classList.add('nk-send');
      /* the page's translation pass writes the word back into any button that
         carries data-i18n, so the mark has to take the attribute away or it is
         overwritten with «إرسال» a moment later */
      btn.removeAttribute('data-i18n');
      btn.innerHTML = SEND_MARK;
      if (!btn.getAttribute('aria-label')) btn.setAttribute('aria-label', 'إرسال');
      btn.setAttribute('title', 'إرسال');
      /* if anything writes into the button after this — a translation pass, a
         re-render — put the mark back rather than let a word reappear */
      if (window.MutationObserver) {
        var mo = new MutationObserver(function () {
          if (btn.querySelector('svg')) return;
          btn.removeAttribute('data-i18n');
          btn.innerHTML = SEND_MARK;
        });
        mo.observe(btn, { childList: true, subtree: false });
      }
    });
  }

  /* ---- the row, shaped like the one he uses every day ----------------------
     One pill holds the field with a control at each end, and the send control sits
     beside it in a slot that never moves: it used to disappear when the field was
     empty and come back on the other side, so the thing you aim at moved while
     you typed. The row is app.js's markup, so nothing is rewritten
     there: the existing controls are moved into a pill at load and every id,
     class and handler stays exactly where the rest of the app expects it. If any
     piece is missing the move is skipped and the old row is left alone. */
  function pillify(form) {
    if (!form || form.__nkPill) return;
    var wrap = form.querySelector('.input-wrap');
    if (!wrap) return;
    var attach = form.querySelector('.attach-wrap') || form.querySelector('.attach-btn');
    if (!attach) return;
    var emoji = form.querySelector('.emoji-btn');
    /* the sticker control and the recorder belong to the row, not to the wide
       screen: on a phone they were folded away, so the sticker picker could not
       be reached at all while the sheet kept a ستيكرات tab pointing at it, and
       the recorder sat outside the pill looking like a stray button */
    var stickers = form.querySelector('.sticker-wrap') || form.querySelector('.sticker-btn');
    var mic = form.querySelector('.mic-btn');
    var pill = document.createElement('div');
    pill.className = 'nk-pill';
    form.insertBefore(pill, wrap);
    pill.appendChild(attach);
    pill.appendChild(wrap);
    if (stickers) pill.appendChild(stickers);
    if (emoji) pill.appendChild(emoji);
    if (mic) pill.appendChild(mic);
    form.__nkPill = pill;
    form.classList.add('nk-pilled');

    /* the character count belongs under the field, not floating over the text,
       so it moves out of the input box into its own quiet line */
    var counter = form.querySelector('.char-count');
    var under = form.querySelector('.nk-under');
    if (!under) {
      under = document.createElement('div');
      under.className = 'nk-under';
      form.appendChild(under);
    }
    if (counter && counter.parentNode !== under) under.appendChild(counter);

    /* a composer the account may not send from says why, in words: the row
       used to be a red ring and nothing else */
    var note = form.querySelector('.nk-note');
    if (!note) {
      note = document.createElement('div');
      note.className = 'nk-note';
      note.hidden = true;
      note.textContent = '\u0645\u0634 \u0645\u0633\u0645\u0648\u062d \u0644\u0643 \u062a\u0631\u0633\u0644 \u0647\u0646\u0627';
      under.appendChild(note);
    }
    var sendBtn = form.querySelector('.send-btn');
    if (sendBtn) {
      var paintNote = function () { note.hidden = !sendBtn.classList.contains('off'); };
      paintNote();
      if (window.MutationObserver) {
        new MutationObserver(paintNote).observe(sendBtn, { attributes: true, attributeFilter: ['class'] });
      }
    }
  }

  /* ---- the long press on the send control ---------------------------------
     The row keeps the pill and the send control, and the controls that used to
     sit beside them on a wide screen live here instead: whisper, send later,
     the burning message and the recorder. A tap still sends; the menu only
     opens when the press is held, and the click that follows a hold is
     swallowed so a long press never sends as well. Nothing new is invented:
     every entry presses the control the wide row already has. */
  var HOLD_MS = 480;
  function longPress(form) {
    var btn = form.querySelector('.send-btn');
    if (!btn || btn.__nkHold) return;
    btn.__nkHold = 1;
    var ITEMS = [
      { sel: '.whisper-btn', label: '\u0647\u0645\u0633\u0629 \u0644\u0648\u0627\u062d\u062f' },
      { sel: '#scheduleBtn, #dmScheduleBtn, #roomScheduleBtn', label: '\u0625\u0631\u0633\u0627\u0644 \u0641\u064a \u0648\u0642\u062a \u0644\u0627\u062d\u0642' },
      { sel: '.burn-btn', label: '\u0631\u0633\u0627\u0644\u0629 \u062a\u062a\u062d\u0631\u0642' }
    ];
    var timer = null, opened = false, menu = null;

    function closeMenu() {
      if (menu && menu.parentNode) menu.parentNode.removeChild(menu);
      menu = null;
      document.removeEventListener('pointerdown', onDoc, true);
      document.removeEventListener('keydown', onKey, true);
    }
    function onDoc(ev) { if (menu && !menu.contains(ev.target)) closeMenu(); }
    function onKey(ev) { if (ev.key === 'Escape') closeMenu(); }

    function openMenu() {
      closeMenu();
      var rows = [];
      ITEMS.forEach(function (it) {
        var ctrl = form.querySelector(it.sel);
        if (ctrl) rows.push({ ctrl: ctrl, label: it.label });
      });
      if (!rows.length) return;
      menu = document.createElement('div');
      menu.className = 'nk-hold-menu';
      menu.setAttribute('role', 'menu');
      rows.forEach(function (row) {
        var b = document.createElement('button');
        b.type = 'button';
        b.className = 'nk-hold-item';
        b.setAttribute('role', 'menuitem');
        b.textContent = row.label;
        b.addEventListener('click', function (ev) {
          ev.preventDefault();
          ev.stopPropagation();
          closeMenu();
          try { row.ctrl.click(); } catch (e) {}
        });
        menu.appendChild(b);
      });
      document.body.appendChild(menu);
      var r = btn.getBoundingClientRect();
      var h = menu.offsetHeight, w = menu.offsetWidth;
      var top = r.top - h - 8;
      if (top < 8) top = Math.min(window.innerHeight - h - 8, r.bottom + 8);
      var left = Math.min(Math.max(8, r.left + r.width / 2 - w / 2), Math.max(8, window.innerWidth - w - 8));
      menu.style.top = Math.round(top) + 'px';
      menu.style.left = Math.round(left) + 'px';
      setTimeout(function () {
        document.addEventListener('pointerdown', onDoc, true);
        document.addEventListener('keydown', onKey, true);
      }, 0);
    }

    function down(ev) {
      if (ev.button !== undefined && ev.button > 0) return;
      opened = false;
      clearTimeout(timer);
      timer = setTimeout(function () { opened = true; openMenu(); }, HOLD_MS);
    }
    function up() { clearTimeout(timer); }
    btn.addEventListener('pointerdown', down);
    btn.addEventListener('pointerup', up);
    btn.addEventListener('pointercancel', up);
    btn.addEventListener('pointerleave', up);
    btn.addEventListener('contextmenu', function (ev) { ev.preventDefault(); });
    btn.addEventListener('click', function (ev) {
      if (!opened) return;
      ev.preventDefault();
      ev.stopImmediatePropagation();
      opened = false;
    }, true);
  }

  function start() {
    markSend();
    Array.prototype.forEach.call(document.querySelectorAll('form.composer'), function (f) {
      pillify(f);
      longPress(f);
    });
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
