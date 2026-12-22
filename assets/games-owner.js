/* ==========================================================================
   Nokveth Chat - the owner's games panel
   Only the room owner sees this. Every game carries a name, an icon, a place
   in the list and one switch: Free or Pro. The whole setting is a single
   document, config/games, that the plans screen also listens to - so a change
   here moves the plans on every screen at once, with no reload.
   ========================================================================== */
(function () {
  'use strict';
  var I = window.NokvethGames._internal;
  var esc = I.esc, save = I.save, watch = I.watch, isOwner = I.isOwner, toast = I.toast;

  /* a small set of marks the owner can put on a game */
  var ICONS = {
    grid: '<rect x="4" y="4" width="7" height="7" rx="1.5"/><rect x="13" y="4" width="7" height="7" rx="1.5"/><rect x="4" y="13" width="7" height="7" rx="1.5"/><rect x="13" y="13" width="7" height="7" rx="1.5"/>',
    circle: '<circle cx="12" cy="12" r="8"/><circle cx="12" cy="12" r="3"/>',
    bolt: '<path d="M13 3 6 13h5l-1 8 8-11h-5z"/>',
    star: '<path d="M12 3.5l2.6 5.4 5.9.8-4.3 4.2 1 5.9L12 17l-5.2 2.8 1-5.9L3.5 9.7l5.9-.8z"/>',
    heart: '<path d="M12 20s-7-4.4-7-9a4 4 0 0 1 7-2.6A4 4 0 0 1 19 11c0 4.6-7 9-7 9z"/>',
    flag: '<path d="M6 4v16"/><path d="M6 5h11l-2 4 2 4H6z"/>',
    dice: '<rect x="4" y="4" width="16" height="16" rx="3"/><circle cx="9" cy="9" r="1.2"/><circle cx="15" cy="15" r="1.2"/><circle cx="15" cy="9" r="1.2"/><circle cx="9" cy="15" r="1.2"/>',
    key: '<circle cx="9" cy="12" r="3.5"/><path d="M12.5 12H20M17 12v3M14.5 12v2.5"/>'
  };
  /* the panel's own small marks, drawn the same way as the library icons */
  var MARKS = {
    up: '<path d="M12 19V5M6 11l6-6 6 6"/>',
    down: '<path d="M12 5v14M6 13l6 6 6-6"/>',
    palette: '<path d="M12 3a9 9 0 1 0 0 18h1.6a2 2 0 0 0 0-4H13a2 2 0 0 1 0-4h3.4A4.6 4.6 0 0 0 21 8.4C21 5.3 17 3 12 3z"/><circle cx="8" cy="9" r="1"/><circle cx="12" cy="7" r="1"/><circle cx="16" cy="9.5" r="1"/>',
    eye: '<path d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12z"/><circle cx="12" cy="12" r="3"/>',
    undo: '<path d="M4 9h9a5 5 0 0 1 0 10H8"/><path d="M8 5 4 9l4 4"/>'
  };
  function mark(name, label) {
    return '<svg class="g-svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" ' +
      'stroke-linecap="round" stroke-linejoin="round" aria-label="' + esc(label) + '" role="img">' +
      (MARKS[name] || '') + '</svg>';
  }

  function iconSvg(name) {
    var d = ICONS[name] || ICONS.grid;
    return '<svg class="g-svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" ' +
      'stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + d + '</svg>';
  }

  function ar() { return !window.NokvethI18n || window.NokvethI18n.lang() === 'ar'; }
  function T(en, arabic) { return ar() ? arabic : en; }
  function gameName(id) {
    var g = (window.NokvethGames.catalog || []).filter(function (x) { return x.id === id; })[0];
    return g ? g.name : id;
  }
  function arName(id) {
    var map = {
      tictactoe: 'إكس أو', connect4: 'كونكت 4', memory: 'لعبة الذاكرة', rps: 'حجرة ورقة مقص',
      g2048: '2048', snake: 'ثعبان', hangman: 'المشنقة', guess: 'تخمين الرقم',
      wordle: 'كلمة السر', reaction: 'سرعة الرد', order: 'ترتيب الأرقام', slide: 'لغز الانزلاق',
      domino: 'دومينو', chess: 'شطرنج مبسّط', sudoku: 'سودوكو مصغّر', crossword: 'كلمات متقاطعة',
      picword: 'خمّن الصورة', jigsaw: 'بازل', cards: 'كوتشينة', rpslive: 'حجرة ورقة مقص أونلاين',
      numrace: 'سباق الأرقام', song: 'خمّن الأغنية', sentence: 'رتّب الجملة', math: 'رياضيات سريعة'
    };
    return ar() ? (map[id] || gameName(id)) : gameName(id);
  }

  function items(cfg) {
    var list = (cfg && cfg.items) || [];
    var out = window.NokvethGames.games.map(function (g, i) {
      var found = list.filter(function (x) { return x.id === g.id; })[0] || {};
      /* a game the owner has never touched keeps the plan it ships with, not
         a silent free: saving must never downgrade a Pro game */
      var cat = (window.NokvethGames.catalog || []).filter(function (c) { return c.id === g.id; })[0];
      var defaultTier = cat ? cat.tier : g.tier;
      return {
        id: g.id,
        name: found.name || arName(g.id),
        icon: found.icon || 'grid',
        /* any spelling of Pro counts as Pro: 'max', 'Pro' and 'pro' were all
           being written back as free */
        tier: found.tier ? (String(found.tier).toLowerCase() === 'free' ? 'free' : 'pro')
          : (defaultTier === 'pro' ? 'pro' : 'free'),
        enabled: found.enabled !== false,
        order: typeof found.order === 'number' ? found.order : i
      };
    });
    return out.sort(function (a, b) { return a.order - b.order; });
  }

  window.NokvethGamesOwner = function () {
    if (!isOwner()) return;
    var h = I.shell(T('Games panel', 'لوحة الألعاب'),
      '<p class="g-hint">' + esc(T('Pick which games every plan gets. The plans screen follows this list.',
        'اختار كل لعبة تروح لأي خطة. شاشة الخطط بتتعدل فورًا.')) + '</p>' +
      '<div class="g-panel" id="gPanel"><p class="g-hint">' + esc(T('Loading', 'بيحمّل')) + '</p></div>' +
      '<div class="g-catalog" id="gCatalog"></div>',
      '<button type="button" class="g-btn primary" id="gSave">' + esc(T('Save', 'حفظ')) + '</button>');

    var panel = h.querySelector('#gPanel');
    var catalogBox = h.querySelector('#gCatalog');
    var draft = null;
    var unsub = watch(['config', 'games'], function (cfg) {
      if (draft) return;
      draft = items(cfg);
      render();
    });

    function render() {
      var freeCount = draft.filter(function (i) { return i.enabled && i.tier === 'free'; }).length;
      var proCount = draft.filter(function (i) { return i.enabled && i.tier === 'pro'; }).length;
      panel.innerHTML =
        '<div class="g-panel-top"><span>' + esc(T('Free', 'Free')) + ': <b>' + freeCount + '</b></span>' +
        '<span>' + esc(T('Pro', 'Pro')) + ': <b>' + proCount + '</b></span></div>' +
        '<ul class="g-plist">' + draft.map(function (it, idx) {
          return '<li class="g-pitem' + (it.enabled ? '' : ' off') + '" data-id="' + it.id + '">' +
            '<span class="g-pico" aria-hidden="true">' + iconSvg(it.icon) + '</span>' +
            '<input class="g-pname-in" type="text" value="' + esc(it.name) + '" maxlength="28" ' +
              'aria-label="' + esc(T('Game name', 'اسم اللعبة')) + '" data-rename="1">' +
            '<span class="g-pctrl">' +
              '<button type="button" data-up="1" aria-label="' + esc(T('Move up', 'طلّع فوق')) + '"' + (idx === 0 ? ' disabled' : '') + '>' +
                mark('up', T('Move up', 'طلّع فوق')) + '</button>' +
              '<button type="button" data-down="1" aria-label="' + esc(T('Move down', 'نزّل تحت')) + '"' + (idx === draft.length - 1 ? ' disabled' : '') + '>' +
                mark('down', T('Move down', 'نزّل تحت')) + '</button>' +
            '</span>' +
            '<span class="g-pswitch" role="group" aria-label="' + esc(T('Plan for', 'الخطة لـ') + ' ' + it.name) + '">' +
              '<button type="button" data-tier="free" class="' + (it.tier === 'free' ? 'on' : '') + '" aria-pressed="' + (it.tier === 'free') + '">Free</button>' +
              '<button type="button" data-tier="pro" class="' + (it.tier === 'pro' ? 'on' : '') + '" aria-pressed="' + (it.tier === 'pro') + '">Pro</button>' +
            '</span>' +
            '<button type="button" class="g-poff" data-icon="1" aria-label="' + esc(T('Change the icon', 'غيّر الأيقونة')) + '">' +
              mark('palette', T('Change the icon', 'غيّر الأيقونة')) + '</button>' +
            '<button type="button" class="g-poff" data-toggle="1" aria-label="' + esc(it.enabled ? T('Hide this game', 'اخفي اللعبة') : T('Bring it back', 'رجّعها')) + '">' +
              mark(it.enabled ? 'eye' : 'undo', it.enabled ? T('Hide this game', 'اخفي اللعبة') : T('Bring it back', 'رجّعها')) + '</button>' +
          '</li>';
        }).join('') + '</ul>';

      catalogBox.innerHTML = '<h4 class="g-cat-head">' + esc(T('More games to add', 'ألعاب تانية تضيفها')) + '</h4>' +
        '<ul class="g-catlist">' + (window.NokvethGames.catalog || []).filter(function (c) {
          return c.ready && !draft.some(function (d) { return d.id === c.id; });
        }).map(function (c) {
          return '<li><span>' + esc(arName(c.id)) + '</span><button type="button" class="g-btn small" data-add="' + c.id + '">' + esc(T('Add', 'ضيف')) + '</button></li>';
        }).join('') +
        (window.NokvethGames.catalog || []).filter(function (c) { return !c.ready; }).map(function (c) {
          return '<li class="soon"><span>' + esc(arName(c.id)) + '</span><em>' + esc(T('coming', 'قريبًا')) + '</em></li>';
        }).join('') + '</ul>';

      wireRows();
    }

    function wireRows() {
      panel.querySelectorAll('.g-pitem').forEach(function (li) {
        var id = li.getAttribute('data-id');
        var find = function () { return draft.filter(function (x) { return x.id === id; })[0]; };
        var input = li.querySelector('[data-rename]');
        if (input) {
          input.addEventListener('input', function () { var it = find(); if (it) it.name = input.value.slice(0, 28); });
          input.addEventListener('click', function (ev) { ev.stopPropagation(); });
        }
        li.querySelectorAll('[data-tier]').forEach(function (b) {
          b.addEventListener('click', function () { var it = find(); if (it) { it.tier = b.getAttribute('data-tier'); render(); } });
        });
        var up = li.querySelector('[data-up]');
        if (up) up.addEventListener('click', function () { move(id, -1); });
        var down = li.querySelector('[data-down]');
        if (down) down.addEventListener('click', function () { move(id, 1); });
        var tg = li.querySelector('[data-toggle]');
        if (tg) tg.addEventListener('click', function () { var it = find(); if (it) { it.enabled = !it.enabled; render(); } });
        var ic = li.querySelector('[data-icon]');
        if (ic) ic.addEventListener('click', function () {
          var it = find();
          if (!it) return;
          var keys = Object.keys(ICONS);
          it.icon = keys[(keys.indexOf(it.icon) + 1) % keys.length];
          render();
        });
      });
      catalogBox.querySelectorAll('[data-add]').forEach(function (b) {
        b.addEventListener('click', function () {
          var id = b.getAttribute('data-add');
          var cat = window.NokvethGames.catalog.filter(function (c) { return c.id === id; })[0];
          if (!cat) return;
          draft.push({ id: cat.id, name: arName(cat.id), icon: 'grid', tier: cat.tier, enabled: true, order: draft.length });
          render();
        });
      });
    }

    function move(id, dir) {
      var idx = draft.findIndex(function (x) { return x.id === id; });
      var to = idx + dir;
      if (idx < 0 || to < 0 || to >= draft.length) return;
      var tmp = draft[idx];
      draft[idx] = draft[to];
      draft[to] = tmp;
      draft.forEach(function (x, i) { x.order = i; });
      render();
    }

    var saveBtn = h.querySelector('#gSave');
    if (saveBtn) saveBtn.addEventListener('click', function () {
      var payload = {
        items: draft.map(function (i, idx) {
          return { id: i.id, name: i.name, icon: i.icon, tier: i.tier, enabled: i.enabled, order: idx };
        }),
        updatedAt: Date.now()
      };
      /* merge: a panel open in another tab must not wipe the other's edits */
      save(['config', 'games'], payload, { merge: true }).then(function () {
        toast(T('Saved. The plans follow this now.', 'اتحفظ. الخطط بقت ماشية على كده.'));
      }).catch(function () {});
    });

    var x = h.querySelector('#gClose');
    if (x) x.addEventListener('click', function () { if (unsub) { try { unsub(); } catch (e) {} } });
  };
})();
