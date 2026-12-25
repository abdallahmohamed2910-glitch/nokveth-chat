/* Nokveth Chat — swipe a message to reply.
 * ---------------------------------------------------------------------------
 * WhatsApp's gesture, on the bubble itself: press a message and drag it, and
 * once it has travelled far enough it arms — a reply arrow lights up where the
 * message was — and letting go opens the same reply bar the reply button
 * opens. A drag that stops short slides back and changes nothing.
 *
 * Which way is "forward" is read from the page, never fixed here. The Arabic
 * room runs right to left, so the message is dragged toward the right edge,
 * which is the gesture he described; the English room runs left to right and
 * the same gesture is a drag toward the left edge. In both layouts the message
 * moves toward the edge its line starts from — the inline-start edge — so it
 * feels the same to the person doing it, and one threshold and one distance
 * serve both.
 *
 * Nothing else is taken away. A press that goes mostly up or down is left to
 * the browser, so the list still scrolls; a press that does not move is still
 * the long press that opens the forward picker and still the tap that opens the
 * action bar; and text selection is turned off only for as long as a drag is
 * actually running.
 */
(function (global) {
  'use strict';

  /* how far a press travels before it is a drag at all, and before a drag that
     is travelling up and down is handed back to the list */
  var SLOP = 9;
  /* how far the finger must travel for letting go to count as a reply */
  var ARM = 64;
  /* the furthest the message itself follows the finger */
  var MAX = 96;
  /* a message that already sits against the edge still nudges this far, so the
     gesture is never silent just because there is no room to slide into. It is
     small on purpose: past this the message would be cut off by the edge */
  var FLOOR = 12;
  /* how close to that edge the message is allowed to get */
  var GAP = 10;
  /* the reply arrow's own box, so it can be placed beside the message */
  var HINT = 30;

  var ARROW = '<svg class="ic" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" ' +
    'stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
    '<path d="M9 10l-5 4 5 4"/><path d="M4 14h9a7 7 0 0 0 7-7"/></svg>';

  /* +1 when the gesture is a drag to the right, -1 when it is a drag to the
     left. Read from the element, so a chat that switches language switches the
     gesture with it: the Arabic room drags right, the English room drags left,
     and both are "drag the message toward the edge its line starts from".
     The one knob for that decision lives here, in one place. */
  function signFor(el) {
    var dir = '';
    try { dir = global.getComputedStyle(el).direction; } catch (e) {}
    if (dir !== 'rtl' && dir !== 'ltr') {
      dir = (document.documentElement.getAttribute('dir') || 'rtl') === 'ltr' ? 'ltr' : 'rtl';
    }
    return dir === 'rtl' ? 1 : -1;
  }

  function attach(list, opts) {
    if (!list || !opts) return null;
    var drag = null;
    var quietUntil = 0;

    function snapBack(state) {
      var row = state.row;
      row.classList.remove('swipe-drag');
      row.classList.add('swipe-snap');
      if (state.body) state.body.style.transform = '';
      if (state.hint) {
        state.hint.classList.remove('on');
        state.hint.classList.add('gone');
        var hint = state.hint;
        setTimeout(function () { if (hint.parentNode) hint.parentNode.removeChild(hint); }, 190);
      }
      setTimeout(function () {
        row.classList.remove('swipe-snap');
        row.classList.remove('swipe-armed');
      }, 200);
      if (document.body.classList.contains('nok-swiping')) document.body.classList.remove('nok-swiping');
    }

    /* how far the message may travel before it would leave the screen: the
       edge of the scroller, measured rather than assumed, so a message that
       already sits against that edge still nudges instead of sliding out of
       sight. */
    function limitFor(body) {
      var host = (list.closest('.messages') || list).getBoundingClientRect();
      var box = body.getBoundingClientRect();
      var room = drag.sign > 0 ? (host.right - box.right) : (box.left - host.left);
      /* stop short of the edge: a message that slides under it is a message cut
         in half, and the gesture is meant to look like the message is being
         pulled, not pushed out of the screen */
      return Math.max(FLOOR, Math.min(MAX, Math.round(room - GAP)));
    }

    function begin(ev) {
      var row = drag.row;
      drag.active = true;
      drag.limit = limitFor(drag.body);
      row.classList.add('swipe-drag');
      /* a tap has already opened the action bar on this row: a drag closes it,
         so the two never sit on top of each other */
      var open = list.querySelectorAll('.msg.show-actions');
      for (var i = 0; i < open.length; i++) open[i].classList.remove('show-actions');
      document.body.classList.add('nok-swiping');
      var hint = document.createElement('span');
      hint.className = 'swipe-reply-hint';
      hint.setAttribute('aria-hidden', 'true');
      hint.innerHTML = ARROW;
      /* the arrow sits where the message was: just inside the edge it is
         leaving behind, at the height of the bubble */
      var host = list.getBoundingClientRect();
      var box = drag.body.getBoundingClientRect();
      if (drag.sign > 0) {
        hint.style.right = 'auto';
        hint.style.left = Math.max(4, Math.round(box.left - host.left - HINT - 8)) + 'px';
      } else {
        hint.style.left = 'auto';
        hint.style.right = Math.max(4, Math.round(host.right - box.right - HINT - 8)) + 'px';
      }
      row.appendChild(hint);
      drag.hint = hint;
      try { row.setPointerCapture(ev.pointerId); } catch (e) {}
    }

    function follow(progress) {
      var limit = drag.limit;
      /* the message follows the finger to its limit and then stops; the arrow
         and the arm keep going, so the rest of the drag still says something */
      var travel = Math.min(limit, progress);
      drag.progress = progress;
      drag.body.style.transform = 'translateX(' + (drag.sign * travel).toFixed(1) + 'px)';
      var hint = drag.hint;
      if (!hint) return;
      var near = Math.min(1, progress / ARM);
      hint.classList.toggle('on', near > 0.08);
      var armed = progress >= ARM;
      if (armed !== drag.armed) {
        drag.armed = armed;
        hint.classList.toggle('armed', armed);
        drag.row.classList.toggle('swipe-armed', armed);
        /* one short tap of the phone's own motor when the gesture is armed,
           the way WhatsApp does it. Silent where there is no motor. */
        if (armed && global.navigator && global.navigator.vibrate) {
          try { global.navigator.vibrate(8); } catch (e) {}
        }
      }
      hint.style.opacity = String(armed ? 1 : 0.2 + near * 0.6);
    }

    function onDown(ev) {
      if (drag) return;
      if (ev.button != null && ev.button !== 0) return;
      /* the drag belongs to the message itself: the bubble and the name above
         it, never the empty row beside them and never the avatar */
      if (!ev.target || !ev.target.closest || !ev.target.closest('.msg-body')) return;
      var row = ev.target.closest('article.msg');
      if (!row || !list.contains(row)) return;
      /* only a message that can be replied to can be dragged: the same test the
         reply button answers, so a burning, deleted or refused message is not
         given a gesture the button would not give */
      if (!row.querySelector('[data-act="reply"]')) return;
      if (opts.canReply && !opts.canReply()) return;
      /* the bubble is what moves: the name and the time above it stay where
         they are, so a drag never pushes a person's name off the screen */
      var body = row.querySelector('.bubble');
      if (!body) return;
      drag = {
        row: row,
        body: body,
        id: row.getAttribute('data-id'),
        sign: signFor(list),
        pointerId: ev.pointerId,
        x: ev.clientX,
        y: ev.clientY,
        active: false,
        armed: false,
        progress: 0,
        limit: MAX,
        hint: null
      };
    }

    function onMove(ev) {
      if (!drag || ev.pointerId !== drag.pointerId) return;
      var dx = ev.clientX - drag.x;
      var dy = ev.clientY - drag.y;
      if (!drag.active) {
        if (Math.abs(dx) < SLOP && Math.abs(dy) < SLOP) return;
        /* up and down belongs to the list, and the wrong way belongs to
           nothing: both hand the press back untouched */
        if (Math.abs(dy) >= Math.abs(dx)) { drag = null; return; }
        if (dx * drag.sign <= 0) { drag = null; return; }
        begin(ev);
      }
      if (ev.cancelable) ev.preventDefault();
      follow(Math.max(0, dx * drag.sign));
    }

    function onUp(ev) {
      if (!drag || (ev.pointerId != null && ev.pointerId !== drag.pointerId)) return;
      var state = drag;
      drag = null;
      if (!state.active) return;           /* a press, not a drag: nothing to undo */
      var travelled = Math.abs(ev.clientX - state.x);
      /* the click that follows a drag must not open the action bar or the seen
         list: it is the end of the gesture, not a tap */
      quietUntil = Date.now() + 400;
      try { state.row.releasePointerCapture(state.pointerId); } catch (e) {}
      var armed = state.armed || travelled >= ARM;
      snapBack(state);
      if (!armed) return;
      var msg = opts.find ? opts.find(state.id) : null;
      if (msg && opts.reply) opts.reply(msg);
    }

    function onCancel(ev) {
      if (!drag || (ev.pointerId != null && ev.pointerId !== drag.pointerId)) return;
      var state = drag;
      drag = null;
      if (state.active) { quietUntil = Date.now() + 400; snapBack(state); }
    }

    /* the tap at the end of a drag is not a tap */
    function onClick(ev) {
      if (Date.now() < quietUntil) {
        quietUntil = 0;
        ev.stopPropagation();
        ev.preventDefault();
      }
    }

    list.addEventListener('pointerdown', onDown, { passive: true });
    list.addEventListener('pointermove', onMove);
    list.addEventListener('pointerup', onUp);
    list.addEventListener('pointercancel', onCancel);
    list.addEventListener('click', onClick, true);

    return function detach() {
      list.removeEventListener('pointerdown', onDown, { passive: true });
      list.removeEventListener('pointermove', onMove);
      list.removeEventListener('pointerup', onUp);
      list.removeEventListener('pointercancel', onCancel);
      list.removeEventListener('click', onClick, true);
    };
  }

  global.NokvethSwipeReply = { attach: attach, arm: ARM };
})(window);
