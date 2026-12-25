/* Nokveth - «الابتكارات»: every emoji anyone has made, in the picker.
 *
 * One section, not two. Everything a person makes is for everybody, so there
 * is no mine-and-shared split any more: what he made and what the others made
 * sit in the same row, under the most used ones. The picker's own version of
 * this row is built when the tab is drawn, before the stickers have arrived
 * from the server, which is why this one rebuilds it whenever the list lands.
 *
 * Newest first, a cell whose picture does not load is taken out of the row by
 * the picker's own error handler rather than left as an empty box, and the +
 * tile is drawn only for someone the plans table lets make one - no button
 * that refuses, no button at all.
 */
(function () {
  'use strict';

  var LAST = null;

  function charOf(code) {
    if (window.NokvethEmoji && window.NokvethEmoji.charOf) {
      try { return window.NokvethEmoji.charOf(code) || ''; } catch (e) {}
    }
    return '';
  }

  /* everything anyone made, newest first: the stickers carry the private-use
     code and the moment they were made, and nothing else in the app has
     either. The owner is not read here on purpose - the row is everyone's. */
  function madeList() {
    var all = window.NOK_STICKERS || [];
    var out = [];
    for (var i = 0; i < all.length; i++) {
      var s = all[i];
      if (!s || typeof s.code !== 'number' || !s.url) continue;
      var ch = charOf(s.code);
      if (!ch) continue;
      out.push({ code: s.code, char: ch, url: s.url, name: s.name || 'emoji', at: s.createdAt || 0 });
    }
    out.sort(function (a, b) { return (b.at - a.at) || (b.code - a.code); });
    return out;
  }

  /* the same rule for every row in the picker, not only his: a cell whose
     picture did not load leaves the row, and a row that empties leaves the
     sheet. A picture that failed before this ran is caught by its own state,
     so a cell is never left standing with a broken placeholder in it. */
  function guardCells(pop) {
    Array.prototype.forEach.call(pop.querySelectorAll('.emoji-cell'), function (cell) {
      var img = cell.querySelector('img');
      if (!img || img.__nkGuard) return;
      img.__nkGuard = true;
      var drop = function () {
        var grid = cell.parentNode;
        if (grid) grid.removeChild(cell);
        if (grid && grid.classList && grid.classList.contains('emoji-grid') && !grid.children.length) {
          var sec = grid.closest ? grid.closest('.emoji-sec') : null;
          if (sec && sec.parentNode) sec.parentNode.removeChild(sec);
          LAST = null;
        }
      };
      img.addEventListener('error', drop);
      if (img.complete && img.naturalWidth === 0) drop();
    });
  }

  function ensure() {
    var pop = document.querySelector('.emoji-pop');
    if (!pop) { LAST = null; return; }
    var scroll = pop.querySelector('.emoji-scroll');
    if (!scroll) return;
    /* the sheet is rebuilt tab by tab, and this row belongs to the emoji tab:
       drawn there, never carried over into the sticker list */
    var sw = pop.querySelector('.emoji-sw[data-sw="emoji"]');
    if (!sw || !sw.classList.contains('on')) { LAST = null; return; }

    guardCells(pop);

    var list = madeList();
    var sig = list.map(function (e) { return e.code + ':' + e.url; }).join('|');
    var have = scroll.querySelector('[data-sec="mine"]');
    /* the section is drawn even with nothing in it. An empty row is where he
       learns the place exists; a missing section is a feature he cannot find,
       which is what happened. Only a rebuild with the same contents is skipped. */
    if (sig === LAST && have) return;
    LAST = sig;

    if (have && have.parentNode) have.parentNode.removeChild(have);

    /* making is gated, using is not: someone who may not make one gets no
       empty row and no +, only the emoji that are already there */
    var canMake = !window.NOKVETH_CAN_CREATE || window.NOKVETH_CAN_CREATE();
    /* one + is enough, and it lives in the row with the emoji: the picker puts
       its own in the search bar while the shelf is empty, and it stays there
       after the emoji arrive */
    var lone = pop.querySelector('.emoji-search [data-new-emoji]');
    if (lone && lone.parentNode) lone.parentNode.removeChild(lone);
    if (!list.length && !canMake) return;

    var sec = document.createElement('div');
    sec.className = 'emoji-sec';
    sec.setAttribute('data-sec', 'mine');

    var head = document.createElement('div');
    head.className = 'emoji-h';
    head.textContent = window.NOKVETH_INNOV ? window.NOKVETH_INNOV() : 'الابتكارات';
    sec.appendChild(head);

    var grid = document.createElement('div');
    grid.className = 'emoji-grid';
    list.forEach(function (e) {
      var cell = document.createElement('button');
      cell.type = 'button';
      cell.className = 'emoji-cell nke-cell';
      cell.setAttribute('data-e', e.char);
      cell.title = e.name;
      var img = document.createElement('img');
      img.className = 'nke';
      img.setAttribute('src', e.url);
      img.setAttribute('alt', '');
      img.setAttribute('loading', 'lazy');
      img.setAttribute('decoding', 'async');
      /* a picture that will not load takes its cell with it: the row keeps the
         emoji that are there instead of showing a hole where one used to be.
         The picker has its own handler for this; this one does not depend on
         which container the cell ended up in. */
      img.addEventListener('error', function () {
        if (cell.parentNode) cell.parentNode.removeChild(cell);
        var g = sec.querySelector('.emoji-grid');
        if (g && !g.children.length) {
          sec.parentNode && sec.parentNode.removeChild(sec);
          LAST = null;
        }
      });
      cell.appendChild(img);
      grid.appendChild(cell);
    });

    if (canMake) {
      var add = document.createElement('button');
      add.type = 'button';
      add.className = 'emoji-cell nke-add';
      add.setAttribute('data-new-emoji', '1');
      add.title = 'إيموجي جديد من صورة';
      add.textContent = '+';
      grid.appendChild(add);
      if (window.NOKVETH_MARK_PLAN_LOCK) window.NOKVETH_MARK_PLAN_LOCK(add, 'cutout', 'free');
    }

    sec.appendChild(grid);

    /* directly under the most used row, which is where he asked for it */
    var recent = scroll.querySelector('[data-sec="recent"]');
    if (recent && recent.parentNode) recent.parentNode.insertBefore(sec, recent.nextSibling);
    else scroll.insertBefore(sec, scroll.firstChild);
  }

  window.NOKVETH_EMOJI_MINE = ensure;

  try {
    new MutationObserver(function () { ensure(); })
      .observe(document.documentElement, { childList: true, subtree: true });
  } catch (e) {}
})();
