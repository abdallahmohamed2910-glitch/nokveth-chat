/* ==========================================================================
   Nokveth Chat — the owner's plans table
   ---------------------------------------------------------------------------
   One page in the owner's dashboard: every feature the site has, and a tick
   in each of the three plans. The table is what the plans SAY. It is not what
   the site ALLOWS: a feature is opened or closed by the code that owns it
   (tierAtLeast in app.js, and the per-account switches the owner sets from
   Accounts). This page never touches either of those, and it says so at the
   top, so nobody mistakes a tick for a permission.

   The whole table lives in one document, settings/plans, so it survives a
   refresh, a new phone and a new browser. From it the owner downloads a PNG
   of the three plans, drawn here on a canvas with no library at all, to post
   wherever he likes.

   If he turns it on, the same table also fills the plans screen the members
   see ("Upgrade your plan"). That is still a display: the locks do not move.
   ========================================================================== */
(function (global) {
  'use strict';

  var DOC = ['settings', 'plans'];
  var MAX_ROWS = 400;

  /* ---- what the three plans say today -----------------------------------
     The words are the ones the site already uses, so the table, the plans
     screen and the image agree from the first minute. */
  /* Each row may carry a key. A row with a key is a real gate: the column it
     is ticked in is the plan that gets it, the rules read the same table, and
     the switches on every account are set from it. A row with no key is words
     on a page — an honest description of something the site does not price.
     The keys are the thirteen switch names the rules already use, plus four
     that only the client and the rules read: themes, profile, palette,
     schedule. */
  var DEFAULTS = [
    { g: 'Messaging', gAr: 'الرسائل', k: 'chat',
      en: 'The public room, open to everyone', ar: 'الروم العام المفتوح للجميع', free: true, pro: true, max: true },
    { g: 'Messaging', gAr: 'الرسائل', k: 'private',
      en: 'Private chats between any two people', ar: 'محادثات خاصة بين أي شخصين', free: true, pro: true, max: true },
    { g: 'Messaging', gAr: 'الرسائل', k: 'images',
      en: 'Pictures and files', ar: 'الصور والملفات', free: true, pro: true, max: true },
    { g: 'Messaging', gAr: 'الرسائل', k: 'videos',
      en: 'Video', ar: 'الفيديو', free: true, pro: true, max: true },
    { g: 'Messaging', gAr: 'الرسائل', k: 'voiceNotes',
      en: 'Voice notes', ar: 'رسائل صوتية', free: true, pro: true, max: true },
    { g: 'Messaging', gAr: 'الرسائل', k: 'stickers',
      en: 'Stickers', ar: 'ستيكرز', free: true, pro: true, max: true },
    { g: 'Messaging', gAr: 'الرسائل', k: 'reply',
      en: 'Replying to messages', ar: 'الرد على الرسائل', free: true, pro: true, max: true },
    { g: 'Messaging', gAr: 'الرسائل', k: 'reactions',
      en: 'Reactions', ar: 'التفاعلات', free: true, pro: true, max: true },
    { g: 'Messaging', gAr: 'الرسائل', k: 'bigReaction',
      en: 'A reaction that fills the screen', ar: 'ريأكشن بتملا الشاشة', free: true, pro: true, max: true },
    /* was: the row that shipped as words on a page. A saved table still holds
       it under the old name, so the key is given to that row instead of a
       second Mentions appearing under it */
    { g: 'Messaging', gAr: 'الرسائل', k: 'mentions',
      en: 'Mentioning somebody with @', ar: 'الإشارة لحد بـ@', free: true, pro: true, max: true,
      was: ['Mentions'], wasAr: ['المنشن'] },
    { g: 'Messaging', gAr: 'الرسائل', k: 'polls',
      en: 'Polls in the room', ar: 'استطلاعات في الروم', free: true, pro: true, max: true },
    { g: 'Messaging', gAr: 'الرسائل', k: 'palette',
      en: 'Quick search over every message and person', ar: 'بحث سريع في كل الرسائل والأشخاص', free: false, pro: true, max: true },
    { g: 'Messaging', gAr: 'الرسائل', k: 'schedule',
      en: 'Scheduling a message', ar: 'جدولة الرسائل', free: false, pro: true, max: true },
    { g: 'Messaging', gAr: 'الرسائل', k: 'whisper',
      en: 'Whispers', ar: 'الهمسات', free: false, pro: true, max: true },
    { g: 'Messaging', gAr: 'الرسائل', k: 'burn',
      en: 'Burning messages', ar: 'الرسائل المحروقة', free: false, pro: true, max: true },
    /* the room summary. It ships in Free: the row is here so the owner can move
       it to Pro or Max himself, and the client reads this same table */
    { g: 'Messaging', gAr: 'الرسائل', k: 'summary',
      en: 'A summary of what was said in the room', ar: 'ملخص اللي اتقال في الروم (زرار «لخّص اللي اتقال»)', free: true, pro: true, max: true },
    /* your own emoji in a message: the set he approved, not the maker */
    { g: 'Messaging', gAr: 'الرسائل', k: 'emojiCustom',
      en: 'Your own emoji, the Nokveth set', ar: 'إيموجيز نوكفيث الخاصة', free: true, pro: true, max: true },
    /* the maker: cutting a photo out of its background for a sticker or emoji */
    { g: 'Messaging', gAr: 'الرسائل', k: 'cutout',
      en: 'Cutting a photo out of its background (stickers and emoji)', ar: 'قص الصورة من الخلفية (ستيكر وإيموجي)', free: true, pro: true, max: true },
    /* the two animated things the picker already ships: the emoji tab (every
       tile animates) and the GIF tab. Both in Free until he moves them. */
    { g: 'Messaging', gAr: 'الرسائل', k: 'emoji',
      en: 'Animated emoji in the picker', ar: 'الإيموجيز المتحركة في البيكر', free: true, pro: true, max: true },
    { g: 'Messaging', gAr: 'الرسائل', k: 'gif',
      en: 'GIFs from the picker', ar: 'صور GIF من البيكر', free: true, pro: true, max: true },
    { g: 'Messaging', gAr: 'الرسائل',
      en: 'Formatting a message', ar: 'تنسيق الرسائل', free: false, pro: true, max: true },

    { g: 'Rooms', gAr: 'الرومات', k: 'watch',
      en: 'Watching YouTube together in the room', ar: 'اتفرجوا على يوتيوب مع بعض في الروم', free: true, pro: true, max: true },
    { g: 'Rooms', gAr: 'الرومات', k: 'pro',
      en: 'Creating and managing private rooms', ar: 'إنشاء رومات خاصة وإدارتها', free: false, pro: true, max: true },
    { g: 'Rooms', gAr: 'الرومات',
      en: 'Managing the members of a room', ar: 'إدارة أعضاء الرومات', free: false, pro: true, max: true },
    { g: 'Rooms', gAr: 'الرومات',
      en: 'A supervisor of its own for every room', ar: 'مشرف خاص لكل روم', free: false, pro: true, max: true },

    { g: 'Calls', gAr: 'المكالمات', k: 'calls',
      en: 'Voice calls', ar: 'مكالمات صوتية', free: false, pro: false, max: true },
    { g: 'Calls', gAr: 'المكالمات',
      en: 'Video calls', ar: 'مكالمات فيديو', free: false, pro: false, max: true },

    { g: 'Look and feel', gAr: 'الشكل', k: 'themes',
      en: 'Themes and colours for the site', ar: 'ثيمات وألوان للموقع', free: false, pro: true, max: true },
    { g: 'Look and feel', gAr: 'الشكل', k: 'profile',
      en: 'A picture and a colour for your profile', ar: 'صورة ولون للبروفايل', free: false, pro: true, max: true },
    { g: 'Look and feel', gAr: 'الشكل',
      en: 'Arabic and English', ar: 'العربية والإنجليزية', free: true, pro: true, max: true },
    { g: 'Look and feel', gAr: 'الشكل',
      en: 'LTR and RTL writing', ar: 'اتجاه الكتابة LTR وRTL', free: true, pro: true, max: true },

    { g: 'Privacy and the app', gAr: 'الخصوصية والتطبيق', k: 'contactOwner',
      en: 'Writing to the owner', ar: 'كلّم المالك', free: true, pro: true, max: true },
    { g: 'Privacy and the app', gAr: 'الخصوصية والتطبيق',
      en: 'App lock with a PIN or a fingerprint', ar: 'قفل التطبيق برقم PIN أو البصمة', free: true, pro: true, max: true },
    { g: 'Privacy and the app', gAr: 'الخصوصية والتطبيق',
      en: 'Notifications, here and on the phone', ar: 'الإشعارات هنا وعلى الموبايل', free: true, pro: true, max: true },
    { g: 'Privacy and the app', gAr: 'الخصوصية والتطبيق',
      en: 'Blocking the sender', ar: 'حظر المرسل', free: true, pro: true, max: true },
    { g: 'Privacy and the app', gAr: 'الخصوصية والتطبيق',
      en: 'Deleting your account', ar: 'حذف حسابك', free: true, pro: true, max: true },
    { g: 'Privacy and the app', gAr: 'الخصوصية والتطبيق',
      en: 'A backup of your data', ar: 'نسخة احتياطية من بياناتك', free: false, pro: true, max: true },

    { g: 'Games', gAr: 'الألعاب',
      en: 'Solo games: 2048, Snake, Sudoku, Jigsaw and more', ar: 'ألعاب فردية: 2048، ثعبان، سودوكو، بازل وغيرها', free: true, pro: true, max: true },
    /* the online games: this row is the one the Firestore rules read when a
       table is opened, joined or moved, so it is the gate itself and not a
       label. Its ticks are the gate the site already had (Free has the solo
       games, Pro and above get the tables), and the owner moves them here. */
    { g: 'Games', gAr: 'الألعاب', k: 'games',
      en: 'Games for two, turn by turn', ar: 'ألعاب لاتنين بالدور', free: false, pro: true, max: true },
    { g: 'Games', gAr: 'الألعاب',
      en: 'The bigger games: chess, cards, crossword', ar: 'الألعاب الكبيرة: شطرنج، كوتشينة، كلمات متقاطعة', free: false, pro: true, max: true },

    { g: 'Support', gAr: 'الدعم',
      en: 'A request for a plan, answered by hand', ar: 'طلب ترقية بيترد عليه بنفسه', free: true, pro: true, max: true }
  ];

  /* the thirteen the account document carries; the other four keys are read
     from the table itself, by the client and by the rules */
  var SWITCH_KEYS = ['chat', 'voiceNotes', 'stickers', 'images', 'videos', 'reply',
    'reactions', 'calls', 'private', 'whisper', 'burn', 'contactOwner', 'pro'];

  /* every key the site can actually enforce; a row whose key is not here is
     words on a page and is stored without a key */
  var REAL_KEYS = ['chat', 'voiceNotes', 'stickers', 'images', 'videos', 'reply',
    'reactions', 'calls', 'private', 'whisper', 'burn', 'contactOwner', 'pro',
    'themes', 'profile', 'palette', 'schedule',
    /* tonight's seven, all of them in Free until he moves them */
    'summary', 'emojiCustom', 'cutout', 'emoji', 'gif', 'mentions', 'bigReaction', 'polls', 'watch',
    'games'];

  var P = {
    api: null,          /* the backend */
    hooks: {},          /* the bridges the dashboard hands over: the account list */
    data: null,         /* the document as it is now */
    unsub: null,
    timer: 0,
    body: null,
    toast: function () {},
    esc: function (s) { return String(s == null ? '' : s); },
    preview: '',
    previewUrl: ''
  };

  function isAr() {
    return !!(global.NokvethI18n && global.NokvethI18n.lang && global.NokvethI18n.lang() === 'ar');
  }
  /* a literal the interface already knows, then the key dictionary */
  function tr(en, ar) {
    if (isAr()) return ar || en;
    return en;
  }
  function lang() { return isAr() ? 'ar' : 'en'; }
  function otherLang() { return isAr() ? 'en' : 'ar'; }

  function clone(list) { return JSON.parse(JSON.stringify(list)); }

  function defaults() {
    return clone(DEFAULTS).map(function (r, i) {
      var row = { id: 'r' + (i + 1), k: r.k || '', g: r.g, gAr: r.gAr, en: r.en, ar: r.ar,
                  free: !!r.free, pro: !!r.pro, max: !!r.max };
      /* the names this feature used to have on the page, only while the merge
         needs them: they are never saved with the table */
      if (r.was) row.was = r.was;
      if (r.wasAr) row.wasAr = r.wasAr;
      return row;
    });
  }

  /* the table as the one map the rules read in a single lookup */
  function flagsFrom(rows) {
    var out = {};
    (rows || []).forEach(function (r) {
      if (!r || !r.k) return;
      out[r.k] = { free: !!r.free, pro: !!r.pro, max: !!r.max };
    });
    return out;
  }

  function cleanRow(r, i) {
    r = r || {};
    function cut(v, n) { return String(v == null ? '' : v).slice(0, n); }
    var k = cut(r.k, 24);
    return {
      id: cut(r.id, 40) || ('r' + (i + 1)),
      k: REAL_KEYS.indexOf(k) === -1 ? '' : k,
      g: cut(r.g, 80) || 'Features',
      gAr: cut(r.gAr, 80),
      en: cut(r.en, 160),
      ar: cut(r.ar, 160),
      free: !!r.free, pro: !!r.pro, max: !!r.max
    };
  }

  function clean(raw) {
    raw = raw || {};
    var stored = Array.isArray(raw.rows) ? raw.rows.slice(0, MAX_ROWS).map(cleanRow) : [];
    /* V46 — a table saved before the keys existed cannot drive anything. It
       was words on a page then, so it is replaced by the keyed one once; from
       then on every save carries the keys and this never runs again. */
    var preV46 = stored.length && !stored.some(function (r) { return r.k; })
      && !(raw.flags && Object.keys(raw.flags).length);
    var rows = (stored.length && !preV46) ? stored : defaults();
    /* a feature that shipped after the table was last saved has to show up in
       it, or the owner could never move it: every keyed default the stored
       table does not mention is added once, with its own default columns */
    var added = false;
    if (stored.length && !preV46) {
      var have = {};
      rows.forEach(function (r) { if (r.k) have[r.k] = true; });
      defaults().forEach(function (d) {
        if (!d.k || have[d.k]) return;
        /* the same feature may already sit in the saved table as words on a
           page — Mentions shipped that way — so it is adopted there, with the
           ticks the owner already chose, instead of appearing twice */
        var twin = rows.filter(function (r) {
          return !r.k && (r.en === d.en || (!!r.ar && !!d.ar && r.ar === d.ar)
            || (d.was && d.was.indexOf(r.en) !== -1)
            || (d.wasAr && d.wasAr.indexOf(r.ar) !== -1));
        })[0];
        if (twin) {
          twin.k = d.k;
          added = true;
          /* his ticks stay; the wording moves to tonight's only where the row
             still wears the name it shipped with */
          if (d.was && d.was.indexOf(twin.en) !== -1) twin.en = d.en;
          if (d.wasAr && d.wasAr.indexOf(twin.ar) !== -1) twin.ar = d.ar;
          have[d.k] = true;
          return;
        }
        d.id = 'k-' + d.k;
        delete d.was;
        delete d.wasAr;
        rows.push(d);
        added = true;
      });
    }
    /* a row that was just added or adopted is written on the next load, so the
       flags the rules read carry it and every account is swept onto its plan's
       column: the page he sees and the document agree without him pressing
       anything. Only the rows that did not exist are touched. */
    P.migrate = !!preV46 || added;
    var pr = raw.prices || {};
    function num(v, d) {
      var s = String(v == null ? '' : v).replace(/[^\d.]/g, '').slice(0, 9);
      return s === '' ? d : s;
    }
    return {
      rows: rows,
      prices: {
        free: num(pr.free, '0'),
        pro: num(pr.pro, '100'),
        max: num(pr.max, '200'),
        perEn: String(pr.perEn == null ? 'a year' : pr.perEn).slice(0, 40) || 'a year',
        perAr: String(pr.perAr == null ? 'في السنة' : pr.perAr).slice(0, 40) || 'في السنة'
      },
      showOnUpgrade: !!raw.showOnUpgrade
    };
  }

  function label(row) {
    return (isAr() ? (row.ar || row.en) : (row.en || row.ar)) || '';
  }
  function groupName(rows, key) {
    var first = null;
    for (var i = 0; i < rows.length; i++) if (rows[i].g === key) { first = rows[i]; break; }
    if (!first) return key;
    return isAr() ? (first.gAr || first.g) : first.g;
  }
  function groupKeys(rows) {
    var out = [];
    rows.forEach(function (r) { if (out.indexOf(r.g) === -1) out.push(r.g); });
    return out;
  }

  /* ---------------------------------------------------------------- store */

  function backend() { return P.api; }

  /* the one copy of the table the rest of the app reads */
  function useCfg(raw) {
    P.data = clean(raw);
    /* the rules read this map; a document saved before the keys existed has
       none, so it is derived here and written on the next save */
    P.data.flags = (raw && raw.flags && typeof raw.flags === 'object')
      ? raw.flags
      : flagsFrom(P.data.rows);
    /* a row added for a feature the saved table predates has to answer too,
       otherwise the panel shows it and the site ignores it until the next save */
    var derived = flagsFrom(P.data.rows);
    Object.keys(derived).forEach(function (k) {
      if (!(k in P.data.flags)) P.data.flags[k] = derived[k];
    });
    global.NOKVETH_PLANS_CFG = P.data;
    hooks.forEach(function (fn) { try { fn(P.data); } catch (e) {} });
  }
  var hooks = [];

  function load() {
    var b = backend();
    if (!b || !b.getPlans) { useCfg(null); render(); return; }
    b.getPlans().then(function (raw) {
      useCfg(raw);
      render();
      if (P.migrate) {
        P.migrate = false;
        save().catch(function () {});
      }
    }).catch(function () {
      useCfg(null);
      render();
    });
  }

  function startWatch() {
    var b = backend();
    if (!b || !b.onPlans || P.unsub) return;
    try {
      P.unsub = b.onPlans(function (raw) {
        var wasOpen = !!P.data;
        useCfg(raw);
        /* the panel is the only writer here, so a snapshot that lands while
           the owner is typing must not wipe the field under his finger */
        if (!wasOpen || !P.typing) render();
      });
    } catch (e) { /* the panel still works from the last read */ }
  }

  function save() {
    var b = backend();
    if (!b || !b.savePlans || !P.data) return Promise.resolve();
    status(tr('Saving…', 'بيحفظ…'));
    return b.savePlans({
      rows: P.data.rows,
      flags: flagsFrom(P.data.rows),
      prices: P.data.prices,
      showOnUpgrade: P.data.showOnUpgrade
    }).then(function () {
      status(tr('Saved', 'اتحفظ'));
      return applyToAccounts();
    }).catch(function (e) {
      status(tr('Not saved', 'متحفظش'));
      P.toast((e && e.message) || tr('Could not save the table.', 'الجدول متحفظش.'));
      throw e;
    });
  }

  /* ---- putting the accounts on the table -------------------------------
     Every account whose plan the table covers is set to that plan's column,
     one document write each. A switch the owner set by hand on one account
     (permOverrides) is left exactly as he left it — the table never wins over
     his own hand. The owner and a guest are not touched: neither is on a plan. */
  function applyToAccounts() {
    var b = backend();
    if (!b || !b.setPlanPerms || !P.hooks.accounts) return Promise.resolve(0);
    var flags = P.data.flags || flagsFrom(P.data.rows);
    var list = [];
    try { list = P.hooks.accounts() || []; } catch (e) { list = []; }
    var jobs = [];
    var changed = 0;
    list.forEach(function (acc) {
      if (!acc || !acc.uid) return;
      if (acc.admin || acc.guest) return;
      var tier = acc.tier === 'pro' || acc.tier === 'max' ? acc.tier : 'free';
      var cur = acc.perms || {};
      var over = acc.permOverrides || {};
      var next = {};
      var diff = false;
      REAL_KEYS.forEach(function (key) {
        /* only the thirteen switch keys are stored on an account; themes,
           profile, palette and schedule are read straight from the table */
        if (SWITCH_KEYS.indexOf(key) === -1) return;
        var want = over[key] ? !!cur[key] : !!(flags[key] && flags[key][tier]);
        next[key] = want;
        if (!!cur[key] !== want) diff = true;
      });
      if (!diff) return;
      changed++;
      jobs.push(b.setPlanPerms(acc.uid, next).catch(function () { return null; }));
    });
    if (!jobs.length) return Promise.resolve(0);
    status(tr('Setting the accounts…', 'بيظبط الحسابات…'));
    return Promise.all(jobs).then(function () {
      status(tr('Saved, and ' + changed + ' account(s) set', 'اتحفظ، وظبط ' + changed + ' حساب'));
      if (P.hooks.refreshAccounts) { try { P.hooks.refreshAccounts(); } catch (e) {} }
      return changed;
    });
  }

  function saveSoon() {
    clearTimeout(P.timer);
    P.timer = setTimeout(function () { save().catch(function () {}); }, 700);
  }

  function status(text) {
    var el = P.body ? P.body.querySelector('#pfStatus') : null;
    if (el) el.textContent = text;
  }

  /* ------------------------------------------------------------------- ui */

  function render() {
    var body = P.body;
    if (!body || !P.data) return;
    var rows = P.data.rows;
    var keys = groupKeys(rows);
    var head = isAr()
      ? { f: 'الميزة (بالعربي)', free: 'Free', pro: 'Pro', max: 'Pro Max' }
      : { f: 'Feature (English)', free: 'Free', pro: 'Pro', max: 'Pro Max' };

    var html =
      '<div class="pf-top">' +
        '<div class="pf-say">' +
          '<strong>' + P.esc(tr('What each plan says', 'اللي كل باقة بتقوله')) + '</strong>' +
          '<p>' + P.esc(tr(
            'This table is the truth. A row marked “linked” is enforced — in the app and in the server rules: a tick means that plan and every plan above it gets the feature, no tick means nobody does. Saving it sets every account on a plan to that plan’s column; a switch you set by hand in Accounts is left as you left it. A row with no mark is words on the page only.',
            'الجدول ده بقى هو الحقيقة. الصفوف اللي عليها «مربوط» بتتنفّذ فعلاً — في التطبيق وفي قواعد السيرفر: العلامة معناها إن الباقة دي واللي فوقها ليها الميزة، ومن غير علامة مفيش حد ليه. ولما تحفظ، كل حساب على خطة بيتظبط على عمود خطته؛ وأي سويتش ظبطته بإيدك في Accounts بيفضل زي ما هو. الصفوف اللي من غير «مربوط» كلام على الورق بس.'
          )) + '</p>' +
        '</div>' +
        '<div class="pf-actions">' +
          '<button type="button" class="dash-open pf-primary" id="pfDownload">' + P.esc(tr('Download the picture', 'نزّل الصورة')) + '</button>' +
          '<button type="button" class="dash-open" id="pfReset">' + P.esc(tr('Back to the shipped list', 'رجّع القايمة الأصلية')) + '</button>' +
          '<span class="pf-status" id="pfStatus"></span>' +
        '</div>' +
      '</div>' +

      '<div class="pf-prices">' +
        priceField('free', tr('Free', 'Free')) +
        priceField('pro', 'Pro') +
        priceField('max', 'Pro Max') +
        '<label class="pf-per"><span>' + P.esc(tr('“per” on the card', 'كلمة «في السنة»')) + '</span>' +
          '<input type="text" id="pfPer" value="' + P.esc(isAr() ? P.data.prices.perAr : P.data.prices.perEn) + '" maxlength="40"></label>' +
        '<label class="pf-toggle"><span class="sw"><input type="checkbox" id="pfOnUpgrade"' + (P.data.showOnUpgrade ? ' checked' : '') + '><i></i></span>' +
          '<span>' + P.esc(tr('Show this table on the “Upgrade your plan” screen', 'ورّي الجدول ده في شاشة «ترقية الخطة»')) + '</span></label>' +
      '</div>' +

      '<div class="pf-table-wrap"><table class="pf-table">' +
        '<thead><tr><th class="pf-f">' + P.esc(head.f) + '</th>' +
          '<th>' + P.esc(head.free) + '</th><th>' + P.esc(head.pro) + '</th><th class="pf-max-h">' + P.esc(head.max) + '</th>' +
          '<th class="pf-tools"></th></tr></thead><tbody>' +
        keys.map(function (key) {
          var inGroup = rows.filter(function (r) { return r.g === key; });
          return '<tr class="pf-group"><td colspan="5"><div class="pf-gcell">' +
              '<input type="text" class="pf-gname" data-g="' + P.esc(key) + '" value="' + P.esc(groupName(rows, key)) + '" maxlength="80">' +
              '<span class="pf-count">' + inGroup.length + '</span>' +
              '<button type="button" class="pf-add" data-add="' + P.esc(key) + '">+ ' + P.esc(tr('feature', 'ميزة')) + '</button>' +
            '</div></td></tr>' +
            inGroup.map(function (r) {
              return '<tr data-id="' + P.esc(r.id) + '"' + (r.k ? ' class="pf-linked"' : '') + '>' +
                '<td class="pf-f">' +
                  (r.k ? '<span class="pf-tag" title="' + P.esc(tr('Enforced by the app and the rules', 'مربوط: التطبيق والقواعد بيمنعوه/بيسمحوه')) + '">' + P.esc(tr('linked', 'مربوط')) + '</span>' : '') +
                  '<input type="text" class="pf-name" value="' + P.esc(label(r)) + '" maxlength="160"></td>' +
                cell(r, 'free') + cell(r, 'pro') + cell(r, 'max') +
                '<td class="pf-tools">' +
                  '<button type="button" class="pf-mini" data-up="1" title="' + P.esc(tr('Up', 'فوق')) + '" aria-label="' + P.esc(tr('Up', 'فوق')) + '">↑</button>' +
                  '<button type="button" class="pf-mini" data-down="1" title="' + P.esc(tr('Down', 'تحت')) + '" aria-label="' + P.esc(tr('Down', 'تحت')) + '">↓</button>' +
                  '<button type="button" class="pf-mini pf-del" data-del="1" title="' + P.esc(tr('Remove', 'امسح')) + '" aria-label="' + P.esc(tr('Remove', 'امسح')) + '">✕</button>' +
                '</td></tr>';
            }).join('');
        }).join('') +
        '</tbody></table></div>' +
      '<div class="pf-foot">' +
        '<button type="button" class="dash-open" id="pfAddGroup">+ ' + P.esc(tr('A new group', 'مجموعة جديدة')) + '</button>' +
        '<span class="pf-hint">' + P.esc(tr('The picture follows the language the site is in right now.', 'الصورة بتطلع بلغة الموقع دلوقتي.')) + '</span>' +
      '</div>' +
      '<div class="pf-preview" id="pfPreview"></div>';

    body.innerHTML = html;
    wire();
    if (P.preview) paintPreview();
  }

  function priceField(id, title) {
    return '<label class="pf-price"><span>' + P.esc(title) + '</span>' +
      '<span class="pf-price-box"><input type="text" inputmode="decimal" data-price="' + id + '" value="' + P.esc(P.data.prices[id]) + '" maxlength="9">' +
      '<em>EGP</em></span></label>';
  }

  function cell(r, key) {
    var on = !!r[key];
    return '<td class="pf-cell-td"><button type="button" class="pf-cell' + (on ? ' on' : '') + '" data-cell="' + key + '"' +
      ' aria-pressed="' + on + '" aria-label="' + key + '">' + (on ? '\u2713' : '') + '</button></td>';
  }

  function rowOf(el) {
    var tr = el.closest ? el.closest('tr[data-id]') : null;
    if (!tr || !P.data) return null;
    var id = tr.getAttribute('data-id');
    for (var i = 0; i < P.data.rows.length; i++) if (P.data.rows[i].id === id) return P.data.rows[i];
    return null;
  }

  function wire() {
    var body = P.body;
    var rows = P.data.rows;

    body.querySelectorAll('.pf-name').forEach(function (input) {
      var row = rowOf(input);
      if (!row) return;
      input.addEventListener('input', function () {
        row[lang()] = input.value;
        P.typing = true;
        saveSoon();
      });
      input.addEventListener('blur', function () { P.typing = false; });
    });

    body.querySelectorAll('.pf-gname').forEach(function (input) {
      input.addEventListener('input', function () {
        var key = input.getAttribute('data-g');
        var v = input.value;
        rows.forEach(function (r) {
          if (r.g !== key) return;
          if (isAr()) r.gAr = v; else r.g = v;
        });
        /* a group renamed in Arabic keeps its English key, so the rows stay
           together when the site is switched to English */
        P.typing = true;
        saveSoon();
      });
      input.addEventListener('blur', function () { P.typing = false; });
    });

    body.querySelectorAll('[data-cell]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        var row = rowOf(btn);
        if (!row) return;
        var key = btn.getAttribute('data-cell');
        row[key] = !row[key];
        btn.classList.toggle('on', row[key]);
        btn.setAttribute('aria-pressed', row[key] ? 'true' : 'false');
        btn.textContent = row[key] ? '\u2713' : '';
        save().catch(function () {});
      });
    });

    body.querySelectorAll('[data-del]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        var row = rowOf(btn);
        if (!row) return;
        P.data.rows = rows.filter(function (r) { return r.id !== row.id; });
        render();
        save().catch(function () {});
      });
    });

    body.querySelectorAll('[data-up]').forEach(function (btn) {
      btn.addEventListener('click', function () { move(btn, -1); });
    });
    body.querySelectorAll('[data-down]').forEach(function (btn) {
      btn.addEventListener('click', function () { move(btn, 1); });
    });

    body.querySelectorAll('[data-add]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        var key = btn.getAttribute('data-add');
        var row = newRow(key);
        var at = -1;
        rows.forEach(function (r, i) { if (r.g === key) at = i; });
        rows.splice(at + 1, 0, row);
        render();
        save().catch(function () {});
        var box = P.body.querySelector('tr[data-id="' + row.id + '"] .pf-name');
        if (box) { box.focus(); box.select(); }
      });
    });

    var addGroup = body.querySelector('#pfAddGroup');
    if (addGroup) addGroup.addEventListener('click', function () {
      var name = tr('A new group', 'مجموعة جديدة');
      var row = newRow(name, name);
      P.data.rows.push(row);
      render();
      save().catch(function () {});
      var box = P.body.querySelector('tr[data-id="' + row.id + '"] .pf-name');
      if (box) { box.focus(); box.select(); }
    });

    body.querySelectorAll('[data-price]').forEach(function (input) {
      input.addEventListener('input', function () {
        var key = input.getAttribute('data-price');
        P.data.prices[key] = String(input.value).replace(/[^\d.]/g, '').slice(0, 9);
        P.typing = true;
        saveSoon();
      });
      input.addEventListener('blur', function () { P.typing = false; });
    });

    var per = body.querySelector('#pfPer');
    if (per) per.addEventListener('input', function () {
      if (isAr()) P.data.prices.perAr = per.value; else P.data.prices.perEn = per.value;
      P.typing = true;
      saveSoon();
    });
    if (per) per.addEventListener('blur', function () { P.typing = false; });

    var onUp = body.querySelector('#pfOnUpgrade');
    if (onUp) onUp.addEventListener('change', function () {
      P.data.showOnUpgrade = onUp.checked;
      save().catch(function () { onUp.checked = !onUp.checked; });
    });

    var dl = body.querySelector('#pfDownload');
    if (dl) dl.addEventListener('click', function () { download(); });

    var reset = body.querySelector('#pfReset');
    if (reset) reset.addEventListener('click', function () {
      if (!global.confirm(tr('Go back to the list the site ships with? Your ticks will be lost.',
        'ترجع للقايمة الأصلية اللي الموقع جاي بيها؟ التعديلات هتضيع.'))) return;
      P.data.rows = defaults();
      render();
      save().catch(function () {});
    });
  }

  function newRow(group, groupAr) {
    var n = Date.now().toString(36);
    var name = tr('A new feature', 'ميزة جديدة');
    return {
      id: 'r' + n + Math.random().toString(36).slice(2, 6),
      g: group, gAr: groupAr || (group === 'Features' ? 'مميزات' : ''),
      en: name, ar: name, free: true, pro: true, max: true
    };
  }

  function move(btn, dir) {
    var row = rowOf(btn);
    if (!row) return;
    var rows = P.data.rows;
    var i = rows.indexOf(row);
    var j = i + dir;
    /* inside its own group only: the picture keeps its sections in order */
    if (j < 0 || j >= rows.length || rows[j].g !== row.g) return;
    rows[i] = rows[j];
    rows[j] = row;
    render();
    save().catch(function () {});
  }

  /* -------------------------------------------------------------- the PNG */

  var C = {
    bg: '#0b0b0e', card: '#131318', line: '#26262e', text: '#f4f4f6', text2: '#a6a6b2',
    text3: '#6f6f7c', accent: '#ff2b3d', soft: 'rgba(255,43,61,0.13)', band: '#101014'
  };

  function roundRect(ctx, x, y, w, h, r) {
    ctx.beginPath();
    if (ctx.roundRect) { ctx.roundRect(x, y, w, h, r); return; }
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
  }

  function draw(d) {
    var ar = isAr();
    var rows = d.rows || [];
    var keys = groupKeys(rows);
    var W = 1200, pad = 54, colW = 186;
    var headH = 172, planH = 104, groupH = 52, rowH = 46, footH = 86;
    var H = headH + planH + keys.reduce(function (sum, k) {
      return sum + groupH + rows.filter(function (r) { return r.g === k; }).length * rowH;
    }, 0) + footH;

    var scale = 2;
    var cv = document.createElement('canvas');
    cv.width = W * scale;
    cv.height = Math.max(320, Math.round(H)) * scale;
    var ctx = cv.getContext('2d');
    ctx.scale(scale, scale);
    ctx.textBaseline = 'middle';
    if (ar && 'direction' in ctx) ctx.direction = 'rtl';

    var font = '"Segoe UI", system-ui, -apple-system, "Noto Sans Arabic", "Noto Kufi Arabic", Tahoma, Arial, sans-serif';
    function setFont(size, weight) { ctx.font = (weight || 400) + ' ' + size + 'px ' + font; }
    function text(str, x, y, opts) {
      opts = opts || {};
      setFont(opts.size || 16, opts.weight || 400);
      ctx.fillStyle = opts.color || C.text;
      ctx.textAlign = opts.align || (ar ? 'right' : 'left');
      ctx.fillText(String(str == null ? '' : str), x, y);
    }
    function fit(str, max) {
      str = String(str == null ? '' : str);
      if (ctx.measureText(str).width <= max) return str;
      var cut = str;
      while (cut.length > 1 && ctx.measureText(cut + '…').width > max) cut = cut.slice(0, -1);
      return cut + '…';
    }

    /* the page */
    ctx.fillStyle = C.bg;
    ctx.fillRect(0, 0, W, H);
    ctx.fillStyle = C.accent;
    ctx.fillRect(0, 0, W, 5);

    /* the header */
    roundRect(ctx, pad, 44, 46, 46, 13);
    ctx.fillStyle = C.accent;
    ctx.fill();
    setFont(26, 700);
    ctx.fillStyle = '#fff';
    ctx.textAlign = 'center';
    ctx.fillText('N', pad + 23, 68);

    var titleX = ar ? W - pad : pad + 62;
    text(tr('Plans and prices', 'الخطط والأسعار'), titleX, 62, { size: 31, weight: 700, align: ar ? 'right' : 'left' });
    text(tr('What each plan includes', 'اللي كل باقة بتشمله'), titleX, 92, { size: 17, color: C.text2, align: ar ? 'right' : 'left' });
    /* the address sits beside the mark, never under it */
    text('nokveth.podu.dev', ar ? pad + 60 : W - pad, ar ? 68 : 62,
      { size: 16, color: C.text3, align: ar ? 'left' : 'right' });

    /* the three plan heads */
    var plans = [
      { id: 'free', name: 'Free', price: d.prices.free, per: tr('forever', 'للأبد') },
      { id: 'pro', name: 'Pro', price: d.prices.pro, per: tr(d.prices.perEn, d.prices.perAr) },
      { id: 'max', name: 'Pro Max', price: d.prices.max, per: tr(d.prices.perEn, d.prices.perAr) }
    ];
    function colX(i) {
      return ar ? (W - pad - colW * (i + 0.5)) : (W - pad - colW * (3 - i) + colW * 0.5);
    }
    var nameX = ar ? (W - pad - 3 * colW - 18) : (pad + 18);

    /* the Pro Max column is tinted, so the eye lands on it first */
    var maxX = colX(2) - colW / 2;
    ctx.fillStyle = 'rgba(255,43,61,0.055)';
    ctx.fillRect(maxX, headH - 10, colW, H - headH - footH + 10);

    plans.forEach(function (p, i) {
      var x = colX(i);
      text(p.name, x, headH + 30, { size: 22, weight: 700, align: 'center' });
      text(p.price + ' EGP', x, headH + 60, { size: 19, weight: 600, color: p.id === 'max' ? C.accent : C.text, align: 'center' });
      text('/ ' + p.per, x, headH + 82, { size: 14, color: C.text3, align: 'center' });
    });
    text(tr('Feature', 'الميزة'), nameX, headH + 52, { size: 15, weight: 600, color: C.text3, align: ar ? 'right' : 'left' });

    /* the rows */
    var y = headH + planH;
    var band = 0;
    keys.forEach(function (k) {
      /* a section */
      ctx.fillStyle = C.band;
      ctx.fillRect(pad, y, W - pad * 2, groupH);
      ctx.fillStyle = C.accent;
      ctx.fillRect(ar ? W - pad - 3 : pad, y + 12, 3, groupH - 24);
      text(groupName(rows, k), ar ? W - pad - 16 : pad + 16, y + groupH / 2, { size: 15, weight: 700, color: C.text2, align: ar ? 'right' : 'left' });
      y += groupH;
      rows.filter(function (r) { return r.g === k; }).forEach(function (r) {
        if (band % 2 === 1) { ctx.fillStyle = 'rgba(255,255,255,0.017)'; ctx.fillRect(pad, y, W - pad * 2, rowH); }
        band++;
        ctx.fillStyle = C.line;
        ctx.fillRect(pad, y, W - pad * 2, 1);
        setFont(16);
        text(fit(label(r), W - pad * 2 - 3 * colW - 40), nameX, y + rowH / 2, { size: 16 });
        ['free', 'pro', 'max'].forEach(function (key, i) {
          var x = colX(i);
          if (r[key]) {
            ctx.beginPath();
            ctx.arc(x, y + rowH / 2, 13, 0, Math.PI * 2);
            ctx.fillStyle = C.soft;
            ctx.fill();
            ctx.beginPath();
            ctx.strokeStyle = C.accent;
            ctx.lineWidth = 2.4;
            ctx.lineCap = 'round';
            ctx.lineJoin = 'round';
            ctx.moveTo(x - 5.5, y + rowH / 2 + 0.5);
            ctx.lineTo(x - 1.5, y + rowH / 2 + 4.5);
            ctx.lineTo(x + 6, y + rowH / 2 - 4.5);
            ctx.stroke();
          } else {
            ctx.beginPath();
            ctx.strokeStyle = 'rgba(255,255,255,0.13)';
            ctx.lineWidth = 2;
            ctx.moveTo(x - 7, y + rowH / 2);
            ctx.lineTo(x + 7, y + rowH / 2);
            ctx.stroke();
          }
        });
        y += rowH;
      });
    });

    /* the footer */
    ctx.fillStyle = C.line;
    ctx.fillRect(pad, H - footH, W - pad * 2, 1);
    var today = new Date().toLocaleDateString(ar ? 'ar-EG-u-nu-latn' : 'en-GB', { year: 'numeric', month: 'long', day: 'numeric' });
    text('nokveth.podu.dev', ar ? W - pad : pad, H - footH + 34, { size: 15, color: C.text2, align: ar ? 'right' : 'left' });
    text(today, ar ? pad : W - pad, H - footH + 34, { size: 15, color: C.text3, align: ar ? 'left' : 'right' });
    text(tr('Prices in Egyptian pounds. Ask the owner for a plan and it is turned on for your account.',
      'الأسعار بالجنيه المصري. اطلب الخطة من المالك وهي بتتفعّل على حسابك.'),
      ar ? W - pad : pad, H - footH + 58, { size: 13.5, color: C.text3, align: ar ? 'right' : 'left' });

    return cv;
  }

  function download() {
    if (!P.data) return;
    var cv;
    try { cv = draw(P.data); } catch (e) { P.toast(tr('The picture did not come out.', 'الصورة مطلعتش.')); return; }
    var name = 'nokveth-plans-' + new Date().toISOString().slice(0, 10) + '.png';
    var url = cv.toDataURL('image/png');
    P.preview = url;
    paintPreview();
    try {
      var a = document.createElement('a');
      a.href = url;
      a.download = name;
      a.rel = 'noopener';
      document.body.appendChild(a);
      a.click();
      setTimeout(function () { a.remove(); }, 0);
    } catch (e) { /* the preview below is the way out */ }
    P.toast(tr('The picture is ready. If the download did not start, press and hold it to save.',
      'الصورة جاهزة. لو التحميل مبدأش، اضغط عليها مطوّل واحفظها.'));
  }

  function paintPreview() {
    var box = P.body ? P.body.querySelector('#pfPreview') : null;
    if (!box || !P.preview) return;
    box.innerHTML = '<div class="pf-preview-card"><h3>' + P.esc(tr('The picture', 'الصورة')) + '</h3>' +
      '<img alt="' + P.esc(tr('The plans, as a picture', 'الخطط كصورة')) + '" src="' + P.preview + '"></div>';
  }

  /* --------------------------------------------------------- the plans page */

  /* the members' plans screen reads this when the owner turned it on */
  function cfg() { return global.NOKVETH_PLANS_CFG || null; }

  function planFor(tier) {
    var c = cfg();
    if (!c || !c.showOnUpgrade || !Array.isArray(c.rows) || !c.rows.length) return null;
    var rows = c.rows;
    var mine = function (r) { return !!r[tier]; };
    var lower = function (r) { return tier === 'pro' ? !!r.free : tier === 'max' ? !!r.pro : false; };
    var list = rows.filter(function (r) { return mine(r) && !lower(r); })
      .map(function (r) { return label(r); });
    var price = (c.prices && c.prices[tier]) || null;
    var per = tier === 'free'
      ? tr('forever', 'للأبد')
      : (c.prices ? (isAr() ? c.prices.perAr : c.prices.perEn) : null);
    return { features: list, price: price, per: per };
  }

  function init(api) {
    if (api && api.backend) P.api = api.backend;
    if (api && api.toast) P.toast = api.toast;
    if (api && api.esc) P.esc = api.esc;
    load();
    startWatch();
  }

  global.NokvethPlans = {
    init: init,
    render: function (api) {
      P.body = api.body;
      P.api = api.backend || P.api;
      if (api.accounts) P.hooks.accounts = api.accounts;
      if (api.refreshAccounts) P.hooks.refreshAccounts = api.refreshAccounts;
      if (api.toast) P.toast = api.toast;
      if (api.esc) P.esc = api.esc;
      if (P.data) render(); else load();
      startWatch();
    },
    /* what the app asks instead of a hard-coded tier: the plan column for a
       keyed feature, or null when the table does not speak about it (then the
       caller keeps its old rule). tier is 'free' | 'pro' | 'max'. */
    allows: function (key, tier) {
      var c = cfg();
      if (!c || !c.flags || !c.flags[key]) return null;
      var row = c.flags[key];
      var t = tier === 'pro' || tier === 'max' ? tier : 'free';
      return !!row[t];
    },
    planFor: planFor,
    /* the finished canvas, so anything else on the site can use the same
       picture without drawing it a second way */
    picture: function () { return P.data ? draw(P.data) : null; },
    onCfg: function (fn) { if (typeof fn === 'function') hooks.push(fn); },
    ready: function () { return !!P.data; },
    download: download
  };
})(window);
