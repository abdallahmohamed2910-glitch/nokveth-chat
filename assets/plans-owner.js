/* Nokveth — the owner's plans board.
 *
 * What this file owns:
 *   - the table the site ships with (the owner's own list of features),
 *   - reading settings/plans and telling a failed read from an empty one,
 *   - the board the owner drags features on, and saving it,
 *   - the picture of the table, and the list of switches the accounts screen
 *     shows for one person.
 *
 * The table is one document, settings/plans:
 *   rows: [{ id, g, gAr, en, ar, k, free, pro, max }]
 *   flags: { <key>: { free, pro, max } }   the same thing the rules read
 *   prices: { free, pro, max, perEn, perAr }
 *   showOnUpgrade: boolean
 *
 * A row sits in exactly one plan, and that plan and every plan above it carry
 * it: a row in Free is ticked free/pro/max, a row in Pro is ticked pro/max, a
 * row in Pro Max only max. A row in no plan is ticked nowhere and nobody gets
 * it. That is the shape the rules and the app already read, so the board only
 * has to decide which column a row is in.
 *
 * A row with a `k` is wired to code and rules. A row without one is words on
 * the plans screen: it is listed, it is draggable, and it gates nothing until
 * somebody gives it a key.
 */
!function (global) {
  'use strict';

  /* ---- the table the site ships with ------------------------------------
     22 in Free, 16 in Pro, 4 in Pro Max only. `k` is the key the app and the
     server rules know the feature by; the rows without one are labels. */
  var SHIPPED = [
    /* Free — 22 */
    { g: 'Messaging', gAr: 'الرسائل', k: 'chat', en: 'The public room, open to everyone', ar: 'دخول الروم الجماعي', free: 1, pro: 1, max: 1 },
    { g: 'Messaging', gAr: 'الرسائل', k: 'images', en: 'Pictures and files', ar: 'الصور والمرفقات', free: 1, pro: 1, max: 1 },
    { g: 'Messaging', gAr: 'الرسائل', k: 'videos', en: 'Video', ar: 'إرسال الفيديو', free: 1, pro: 1, max: 1 },
    { g: 'Messaging', gAr: 'الرسائل', k: 'voiceNotes', en: 'Voice notes', ar: 'الرسائل الصوتية', free: 1, pro: 1, max: 1 },
    { g: 'Messaging', gAr: 'الرسائل', k: 'stickers', en: 'Stickers', ar: 'الملصقات', free: 1, pro: 1, max: 1 },
    { g: 'Messaging', gAr: 'الرسائل', k: 'reply', en: 'Replying to messages', ar: 'الردود على الرسائل', free: 1, pro: 1, max: 1 },
    { g: 'Messaging', gAr: 'الرسائل', k: 'reactions', en: 'Reactions', ar: 'التفاعلات', free: 1, pro: 1, max: 1 },
    { g: 'Messaging', gAr: 'الرسائل', k: 'mentions', en: 'Mentioning somebody with @', ar: 'الإشارة لشخص بـ@', free: 1, pro: 1, max: 1, was: ['Mentions'], wasAr: ['المنشن'] },
    { g: 'Messaging', gAr: 'الرسائل', k: 'bigReaction', en: 'A reaction that fills the screen', ar: 'تفاعل كبير يملأ الشاشة', free: 1, pro: 1, max: 1 },
    { g: 'Messaging', gAr: 'الرسائل', k: 'polls', en: 'Polls in the room', ar: 'استطلاعات الروم', free: 1, pro: 1, max: 1 },
    /* a picture turned into characters. It is in Free on purpose: it costs the
       site nothing - the page does the work, no model and no upload - so it is
       the kind of thing that belongs to everybody. `ascii` is the key app.js
       and the paperclip's menu read. */
    { g: 'Messaging', gAr: 'الرسائل', k: 'ascii', en: 'A picture turned into characters (ASCII)', ar: 'تحويل صورة لرسم حروف (ASCII)', free: 1, pro: 1, max: 1 },
    { g: 'Messaging', gAr: 'الرسائل', k: 'emoji', en: 'Animated emoji in the picker', ar: 'الإيموجي المتحركة', free: 1, pro: 1, max: 1 },
    { g: 'Messaging', gAr: 'الرسائل', k: 'gif', en: 'GIFs from the picker', ar: 'صور GIF', free: 1, pro: 1, max: 1 },
    { g: 'Look and feel', gAr: 'الشكل', k: '', en: 'Arabic and English', ar: 'العربي والإنجليزي', free: 1, pro: 1, max: 1 },
    { g: 'Look and feel', gAr: 'الشكل', k: '', en: 'LTR and RTL writing', ar: 'اتجاه الكتابة LTR وRTL', free: 1, pro: 1, max: 1 },
    { g: 'Privacy and the app', gAr: 'الخصوصية والتطبيق', k: 'contactOwner', en: 'Writing to the owner', ar: 'مراسلة المالك', free: 1, pro: 1, max: 1 },
    { g: 'Privacy and the app', gAr: 'الخصوصية والتطبيق', k: '', en: 'App lock with a PIN or a fingerprint', ar: 'قفل التطبيق برقم سري أو بصمة', free: 1, pro: 1, max: 1 },
    { g: 'Privacy and the app', gAr: 'الخصوصية والتطبيق', k: '', en: 'Notifications, here and on the phone', ar: 'الإشعارات', free: 1, pro: 1, max: 1 },
    { g: 'Privacy and the app', gAr: 'الخصوصية والتطبيق', k: '', en: 'Blocking the sender', ar: 'حظر المرسل', free: 1, pro: 1, max: 1 },
    { g: 'Privacy and the app', gAr: 'الخصوصية والتطبيق', k: '', en: 'Deleting your account', ar: 'حذف الحساب', free: 1, pro: 1, max: 1 },
    { g: 'Games', gAr: 'الألعاب', k: '', en: 'Solo games: 2048, Snake, Sudoku, Jigsaw and more', ar: 'ألعاب فردية', free: 1, pro: 1, max: 1 },
    { g: 'Support', gAr: 'الدعم', k: '', en: 'A request for a plan, answered by hand', ar: 'طلب ترقية يرد عليه المالك', free: 1, pro: 1, max: 1 },

    /* Pro — 16 */
    { g: 'Messaging', gAr: 'الرسائل', k: 'private', en: 'Private chats between any two people', ar: 'مراسلة شخص لشخص', free: 0, pro: 1, max: 1 },
    { g: 'Messaging', gAr: 'الرسائل', k: 'palette', en: 'Quick search over every message and person', ar: 'البحث السريع', free: 0, pro: 1, max: 1 },
    { g: 'Messaging', gAr: 'الرسائل', k: 'smartSearch', en: 'Search by meaning: the model reads the room and picks', ar: 'البحث بالفهم: الموديل يقرا الروم ويختار', free: 0, pro: 1, max: 1 },
    { g: 'Messaging', gAr: 'الرسائل', k: 'schedule', en: 'Scheduling a message', ar: 'جدولة إرسال الرسائل', free: 0, pro: 1, max: 1 },
    { g: 'Messaging', gAr: 'الرسائل', k: 'whisper', en: 'Whispers', ar: 'الهمسات', free: 0, pro: 1, max: 1 },
    { g: 'Messaging', gAr: 'الرسائل', k: 'burn', en: 'Burning messages', ar: 'الرسائل اللي تختفي', free: 0, pro: 1, max: 1 },
    { g: 'Messaging', gAr: 'الرسائل', k: '', en: 'Formatting a message', ar: 'تنسيق الرسالة', free: 0, pro: 1, max: 1 },
    { g: 'Messaging', gAr: 'الرسائل', k: 'summary', en: 'A summary of what was said in the room', ar: 'تلخيص الروم', free: 0, pro: 1, max: 1 },
    { g: 'Messaging', gAr: 'الرسائل', k: 'emojiCustom', en: 'Your own emoji, the Nokveth set', ar: 'الإيموجي المخصصة', free: 0, pro: 1, max: 1 },
    { g: 'Messaging', gAr: 'الرسائل', k: 'cutout', en: 'Cutting a photo out of its background', ar: 'إزالة خلفية الصورة', free: 0, pro: 1, max: 1 },
    { g: 'Rooms', gAr: 'الرومات', k: '', en: 'A shared music album', ar: 'ألبوم موسيقى مشترك', free: 1, pro: 1, max: 1 },
    { g: 'Look and feel', gAr: 'الشكل', k: 'themes', en: 'Themes and colours for the site', ar: 'الثيمات وألوان الموقع', free: 0, pro: 1, max: 1 },
    { g: 'Look and feel', gAr: 'الشكل', k: 'profile', en: 'A picture and a colour for your profile', ar: 'صورة ولون البروفايل', free: 0, pro: 1, max: 1 },
    { g: 'Privacy and the app', gAr: 'الخصوصية والتطبيق', k: '', en: 'A backup of your data', ar: 'نسخة احتياطية من البيانات', free: 0, pro: 1, max: 1 },
    { g: 'Games', gAr: 'الألعاب', k: 'games', en: 'Games for two, turn by turn', ar: 'ألعاب لشخصين بالدور', free: 0, pro: 1, max: 1 },
    { g: 'Games', gAr: 'الألعاب', k: '', en: 'The bigger games: chess, cards, crossword', ar: 'الألعاب الكبيرة (شطرنج، كوتشينة، كلمات متقاطعة)', free: 0, pro: 1, max: 1 },

    /* Pro Max only — 5 */
    { g: 'Rooms', gAr: 'الرومات', k: 'pro', en: 'Creating and managing private rooms', ar: 'إنشاء وإدارة رومات خاصة', free: 0, pro: 0, max: 1 },
    { g: 'Rooms', gAr: 'الرومات', k: '', en: 'Managing the members of a room', ar: 'إدارة أعضاء الرومات', free: 0, pro: 0, max: 1 },
    { g: 'Rooms', gAr: 'الرومات', k: '', en: 'A supervisor of its own for every room', ar: 'مشرف لكل روم', free: 0, pro: 0, max: 1 },
    { g: 'Calls', gAr: 'المكالمات', k: 'calls', en: 'Voice calls', ar: 'المكالمات الصوتية', free: 0, pro: 0, max: 1 }
  ];

  /* Rows the site has taken out. A table saved before that still carries them,
     and a save must drop them rather than keep a row the owner can no longer
     see or move. Video calls went this way: the feature itself was removed, so
     the row goes with it and leaves nothing behind. */
  var RETIRED = [
    { en: ['Video calls', 'Video calling'], ar: ['مكالمات الفيديو', 'مكالمات فيديو'],
      /* a row the owner retyped still goes: both words in the same label, in
         either language, is a video call and nothing else. "الفيديو" on its own
         is video messages and "المكالمات الصوتية" is voice calls; neither one
         carries both words, so neither is touched. */
      both: [['video', 'call'], ['فيديو', 'مكالم']] },
    { k: ['watch'], en: ['Watching YouTube together in the room'], ar: ['مشاهدة يوتيوب مع بعض'] }
  ];

  function normName(v) { return String(v == null ? '' : v).replace(/\s+/g, ' ').trim().toLowerCase(); }

  function isRetired(row) {
    if (!row) return false;
    var en = normName(row.en), ar = normName(row.ar), k = normName(row.k);
    return RETIRED.some(function (r) {
      if (r.k && k && r.k.indexOf(k) !== -1) return true;
      if (r.en && r.en.some(function (x) { return normName(x) === en; })) return true;
      if (r.ar && r.ar.some(function (x) { return normName(x) === ar; })) return true;
      return (r.both || []).some(function (pair) {
        return (en.indexOf(pair[0]) !== -1 && en.indexOf(pair[1]) !== -1) ||
          (ar.indexOf(pair[0]) !== -1 && ar.indexOf(pair[1]) !== -1);
      });
    });
  }

  /* the upgrade screen in app.js reads the table too, and it draws the labels
     itself. It asks this, so a retired row cannot come back through it. */
  global.NOKVETH_PLANS_IS_RETIRED = isRetired;

  /* the keys the app and the rules know. A stored row whose k is not one of
     these is a label: it is kept, it just gates nothing. */
  var KEYS = [];
  SHIPPED.forEach(function (r) { if (r.k && KEYS.indexOf(r.k) === -1) KEYS.push(r.k); });

  var COLORS = {
    bg: '#0b0b0e', card: '#131318', line: '#26262e', text: '#f4f4f6',
    text2: '#a6a6b2', text3: '#6f6f7c', accent: '#ff2b3d',
    soft: 'rgba(255,43,61,0.13)', band: '#101014'
  };

  var PLANS = ['free', 'pro', 'max'];

  var state = {
    api: null, hooks: {}, cfgHooks: [],
    data: null, source: 'idle', error: null, migrate: false,
    firstWait: null, firstFinish: null,
    unsub: null, body: null, toast: function () {}, esc: function (v) { return String(v == null ? '' : v); },
    preview: '', sig: '', dirty: false, saving: false, loading: false,
    sel: null, status: '', docWired: false, attempts: 0
  };

  /* ---- small helpers ---------------------------------------------------- */

  function isAr() {
    return !!(global.NokvethI18n && global.NokvethI18n.lang && global.NokvethI18n.lang() === 'ar');
  }
  function tr(en, ar) { return (isAr() && ar) ? ar : en; }
  function esc(v) { return state.esc(v); }
  function toast(msg) { try { state.toast(msg); } catch (e) {} }
  function cut(v, n) { return String(v == null ? '' : v).slice(0, n); }
  function each(list, fn) { Array.prototype.forEach.call(list || [], fn); }
  function msgOf(err) { return (err && err.message) ? String(err.message) : ''; }

  function featureLabel(row) {
    if (!row) return '';
    return (isAr() ? (row.ar || row.en) : (row.en || row.ar)) || '';
  }
  function groupLabel(rows, g) {
    for (var i = 0; i < rows.length; i++) {
      if (rows[i].g === g) return (isAr() && rows[i].gAr) ? rows[i].gAr : rows[i].g;
    }
    return g;
  }
  /* the order the groups are listed in, so the picture and the plans screen
     read the way the table always has: talking first, support last. A group
     the owner invents lands at the end, in the order he made them. */
  var GROUP_ORDER = ['Messaging', 'Rooms', 'Calls', 'Look and feel', 'Privacy and the app', 'Games', 'Support'];

  function groupNames(rows) {
    var out = [];
    (rows || []).forEach(function (r) { if (out.indexOf(r.g) === -1) out.push(r.g); });
    return out.sort(function (a, b) {
      var ia = GROUP_ORDER.indexOf(a);
      var ib = GROUP_ORDER.indexOf(b);
      if (ia === -1) ia = GROUP_ORDER.length + out.indexOf(a);
      if (ib === -1) ib = GROUP_ORDER.length + out.indexOf(b);
      return ia - ib;
    });
  }

  /* ---- the table in memory ---------------------------------------------- */

  function sanitizeRow(raw, i) {
    raw = raw || {};
    var k = cut(raw.k, 24);
    return {
      id: cut(raw.id, 40) || ('r' + (i + 1)),
      k: KEYS.indexOf(k) === -1 ? '' : k,
      g: cut(raw.g, 80) || 'Features',
      gAr: cut(raw.gAr, 80),
      en: cut(raw.en, 160),
      ar: cut(raw.ar, 160),
      free: !!raw.free, pro: !!raw.pro, max: !!raw.max
    };
  }

  function shippedRows() {
    return SHIPPED.map(function (r, i) {
      var row = {
        id: 'r' + (i + 1), k: r.k || '', g: r.g, gAr: r.gAr,
        en: r.en, ar: r.ar, free: !!r.free, pro: !!r.pro, max: !!r.max
      };
      if (r.was) row.was = r.was;
      if (r.wasAr) row.wasAr = r.wasAr;
      return row;
    });
  }

  function flagsOf(rows) {
    var out = {};
    (rows || []).forEach(function (r) {
      if (r && r.k) out[r.k] = { free: !!r.free, pro: !!r.pro, max: !!r.max };
    });
    return out;
  }

  /* which column a row sits in. A row ticked for Free is in Free whatever
     else it says, because the column is what the board shows and what a save
     writes back. */
  function planOf(row) {
    if (row.free) return 'free';
    if (row.pro) return 'pro';
    if (row.max) return 'max';
    return 'none';
  }
  function setPlan(row, plan) {
    row.free = plan === 'free';
    row.pro = plan === 'free' || plan === 'pro';
    row.max = plan === 'free' || plan === 'pro' || plan === 'max';
  }

  function money(v, dflt) {
    var s = String(v == null ? '' : v).replace(/[^\d.]/g, '').slice(0, 9);
    return s === '' ? dflt : s;
  }

  function signatureNow() {
    var d = state.data;
    if (!d) return '';
    return JSON.stringify({
      r: d.rows.map(function (r) { return [r.id, r.k, r.free, r.pro, r.max, r.ar, r.en]; }),
      p: d.prices, u: !!d.showOnUpgrade
    });
  }

  /* Take a settings/plans document (or null for "no table saved") and make it
     the table in memory. A stored row that predates the keys is matched to the
     shipped row it came from, so the owner's edits survive the upgrade. */
  function applyDoc(doc) {
    doc = doc || {};
    /* filtered before sanitizeRow as well as after: sanitizeRow blanks a k the
       shipped table no longer knows, and the k is what retires a watch row */
    var stored = (Array.isArray(doc.rows) ? doc.rows.slice(0, 400)
      .filter(function (r) { return !isRetired(r); })
      .map(sanitizeRow) : [])
      .filter(function (r) { return !isRetired(r); });
    var legacy = stored.length > 0 &&
      !stored.some(function (r) { return r.k; }) &&
      !(doc.flags && Object.keys(doc.flags).length);
    var rows = (stored.length && !legacy) ? stored : shippedRows();
    var changed = false;

    if (stored.length && !legacy) {
      var have = {};
      rows.forEach(function (r) { if (r.k) have[r.k] = true; });
      shippedRows().forEach(function (s) {
        if (!s.k || have[s.k]) return;
        var twin = rows.filter(function (r) {
          return !r.k && (
            r.en === s.en ||
            (!!s.ar && !!r.ar && r.ar === s.ar) ||
            (s.was && s.was.indexOf(r.en) !== -1) ||
            (s.wasAr && s.wasAr.indexOf(r.ar) !== -1)
          );
        })[0];
        if (twin) {
          twin.k = s.k;
          if (s.was && s.was.indexOf(twin.en) !== -1) twin.en = s.en;
          if (s.wasAr && s.wasAr.indexOf(twin.ar) !== -1) twin.ar = s.ar;
          have[s.k] = true;
          changed = true;
          return;
        }
        s.id = 'k-' + s.k;
        delete s.was;
        delete s.wasAr;
        rows.push(s);
        changed = true;
      });
    }

    state.migrate = !!legacy || changed;

    var prices = doc.prices || {};
    var flags = (doc.flags && typeof doc.flags === 'object') ? doc.flags : flagsOf(rows);
    var computed = flagsOf(rows);
    Object.keys(computed).forEach(function (k) { if (!(k in flags)) flags[k] = computed[k]; });

    state.data = {
      rows: rows,
      prices: {
        free: money(prices.free, '0'),
        pro: money(prices.pro, '100'),
        max: money(prices.max, '200'),
        perEn: cut(prices.perEn == null ? 'a year' : prices.perEn, 40) || 'a year',
        perAr: cut(prices.perAr == null ? 'في السنة' : prices.perAr, 40) || 'في السنة'
      },
      showOnUpgrade: !!doc.showOnUpgrade,
      flags: flags
    };

    global.NOKVETH_PLANS_CFG = state.data;
    state.sig = signatureNow();
    state.cfgHooks.forEach(function (fn) { try { fn(state.data); } catch (e) {} });
  }

  /* ---- reading the table ------------------------------------------------
     getPlans() used to answer null both for "no table saved" and for "the read
     failed", and a board drawn on the second one would overwrite the owner's
     real table with the shipped defaults. So the read here goes straight to
     the document and keeps the difference: the promise rejecting means the
     read failed, a snapshot that does not exist means there is no table yet.
     A backend that has no handle on the SDK falls back to getPlans(), and a
     null answer there is confirmed against a live snapshot before it is
     allowed to mean "empty". */
  function readDoc() {
    var api = state.api;
    var fs = api && api._fs;
    var db = api && api.db;

    if (fs && db && typeof fs.getDoc === 'function' && typeof fs.doc === 'function') {
      return fs.getDoc(fs.doc(db, 'settings', 'plans')).then(function (snap) {
        var exists = false;
        try { exists = typeof snap.exists === 'function' ? snap.exists() : !!snap.exists; } catch (e) { exists = false; }
        return { ok: true, data: exists ? snap.data() : null };
      }).catch(function (err) {
        return { ok: false, error: err };
      });
    }

    if (api && typeof api.getPlans === 'function') {
      return api.getPlans().then(function (d) {
        if (d) return { ok: true, data: d };
        return confirmEmpty().then(function (proof) {
          return proof.ok ? { ok: true, data: proof.data || null } : { ok: false, error: new Error('no-read') };
        });
      }).catch(function (err) {
        return { ok: false, error: err };
      });
    }

    return Promise.resolve({ ok: false, error: new Error('no-backend') });
  }

  /* a snapshot that arrives at all proves the read works; one that says the
     document is not there proves there is no table yet */
  function confirmEmpty() {
    return new Promise(function (resolve) {
      var api = state.api;
      if (!api || typeof api.onPlans !== 'function') return resolve({ ok: false });
      var done = false, un = null, timer = 0;
      function finish(res) {
        if (done) return;
        done = true;
        clearTimeout(timer);
        try { if (un) un(); } catch (e) {}
        resolve(res);
      }
      try {
        un = api.onPlans(function (cfg) { finish({ ok: true, data: cfg || null }); });
      } catch (e) {
        return finish({ ok: false });
      }
      timer = setTimeout(function () { finish({ ok: false }); }, 4000);
    });
  }

  /* The live listener and this read ask for the very same document. load()
     used to read settings/plans with getDoc and listen() then opened a
     listener on it in the same breath: one table, paid for twice on every
     load, and paid again on every screen that asked for the board. The
     listener's first snapshot IS the answer, so it is used; a listener that
     has not answered in LISTEN_WAIT, or one that is not there at all, falls
     back to the single read exactly as before. A read that fails is still told
     apart from a table that is not there, because the listener reports its own
     failure. */
  var LISTEN_WAIT = 4000;

  function firstSnapshot() {
    var api = state.api;
    if (!api || typeof api.onPlans !== 'function') return null;
    if (state.firstWait) return state.firstWait;
    state.firstWait = new Promise(function (resolve) {
      var done = false, timer = 0;
      function finish(v) {
        if (done) return;
        done = true;
        if (timer) { clearTimeout(timer); timer = 0; }
        if (state.firstFinish === finish) state.firstFinish = null;
        state.firstWait = null;
        resolve(v);
      }
      state.firstFinish = finish;
      timer = setTimeout(function () { finish(null); }, LISTEN_WAIT);
    });
    return state.firstWait;
  }

  function load() {
    if (state.loading) return;
    state.loading = true;
    state.attempts++;
    paintLoading();
    /* the listener has to be up before its answer is waited for */
    listen();
    var answer = firstSnapshot();
    (answer || readDoc()).then(function (res) {
      return res || readDoc();
    }).then(function (res) {
      state.loading = false;
      if (!res.ok) {
        state.source = 'failed';
        state.error = msgOf(res.error);
        /* the shipped table still goes out to the app, so a member's locks
           behave as they did before the table existed — but the board itself
           is not drawn from it, and saving is refused */
        applyDoc(null);
        paint();
        return;
      }
      applyDoc(res.data);
      state.source = res.data ? 'server' : 'empty';
      state.error = null;
      paint();
    }).catch(function (err) {
      state.loading = false;
      state.source = 'failed';
      state.error = msgOf(err);
      applyDoc(null);
      paint();
    });
  }

  /* ---- the board -------------------------------------------------------- */

  function countOf(plan) {
    return state.data.rows.filter(function (r) { return planOf(r) === plan; }).length;
  }

  function chipHtml(row) {
    var linked = !!row.k;
    var plan = planOf(row);
    var title = groupLabel(state.data.rows, row.g) + ' · ' +
      (linked ? tr('wired to the code', 'مربوط بالكود') : tr('words only', 'كلام بس'));
    return '<button type="button" class="pfb-chip' + (linked ? ' pfb-linked' : ' pfb-words') +
      (state.sel === row.id ? ' pfb-sel' : '') + '" data-id="' + esc(row.id) + '" data-plan-of="' + plan +
      '" title="' + esc(title) + '" aria-pressed="' + (state.sel === row.id ? 'true' : 'false') + '">' +
      '<span class="pfb-name">' + esc(featureLabel(row)) + '</span>' +
      '<span class="pfb-tag">' + (linked ? tr('linked', 'مربوط') : tr('words', 'كلام بس')) + '</span>' +
      '</button>';
  }

  function emptyHtml(plan) {
    if (plan === 'none') {
      return '<p class="pfb-drop">' + esc(tr('Drag a feature here to take it out of every plan.', 'اسحب ميزة هنا عشان تشيلها من كل الخطط.')) + '</p>';
    }
    return '<p class="pfb-drop">' + esc(tr('Drag a feature here.', 'اسحب ميزة هنا.')) + '</p>';
  }

  function planTitle(plan) {
    if (plan === 'free') return 'Free';
    if (plan === 'pro') return 'Pro';
    if (plan === 'max') return 'Pro Max';
    return tr('In no plan', 'مش في أي خطة');
  }

  function boardHtml() {
    var prices = state.data.prices;
    function column(plan, note) {
      return '<section class="pfb-col pfb-col-' + plan + '" data-plan="' + plan + '">' +
        '<header class="pfb-head"><strong>' + esc(planTitle(plan)) + '</strong>' +
        (plan !== 'none' ? '<span class="pfb-price">' + esc(prices[plan] || '0') + ' EGP</span>' : '') +
        '<span class="pfb-count" data-count="' + plan + '">' + countOf(plan) + '</span></header>' +
        (note ? '<p class="pfb-note">' + esc(note) + '</p>' : '') +
        '<div class="pfb-list" data-list="' + plan + '"></div>' +
        '</section>';
    }

    return '' +
      '<div class="pf-top">' +
        '<div class="pf-say"><strong>' + esc(tr('Plans and features', 'الخطط والميزات')) + '</strong>' +
          '<p>' + esc(tr(
            'Drag a feature onto the plan you want it in. You can move it from one plan to another, or drag it out of every plan. On a phone you can also tap a feature and pick the plan. Save, and every account gets exactly its own plan’s column.',
            'اسحب أي ميزة وحطها على الخطة اللي تحبها. وتقدر تنقلها من خطة لخطة، أو تسحبها بره الخطط كلها. ولو السحب صعب، دوس على الميزة واختار الخطة. ولما تدوس «حفظ» كل حساب بياخد ميزات خطته بالظبط.'
          )) + '</p></div>' +
        '<div class="pf-actions">' +
          '<button type="button" class="dash-open pf-primary" id="pfSave">' + esc(tr('Save', 'حفظ')) + '</button>' +
          '<span class="pf-status" id="pfStatus"></span>' +
          '<button type="button" class="dash-open" id="pfDownload">' + esc(tr('Download the picture', 'نزّل الصورة')) + '</button>' +
          '<button type="button" class="dash-open" id="pfReset">' + esc(tr('Back to the shipped list', 'رجّع القايمة الأصلية')) + '</button>' +
        '</div>' +
      '</div>' +
      (state.source === 'empty'
        ? '<p class="pf-banner">' + esc(tr(
            'This table is not saved on the server yet — this is the list the site ships with. Press Save to make it the real one.',
            'الجدول ده لسه مش محفوظ على السيرفر — ده الشكل اللي الموقع جاي بيه. دوس «حفظ» عشان يتحفظ ويبقى هو الحقيقة.'
          )) + '</p>'
        : '') +
      '<p class="pfb-legend">' +
        '<span class="pfb-tag">' + esc(tr('linked', 'مربوط')) + '</span>' +
        esc(tr('really on: the code and the server rules check it. ', 'شغالة فعلاً: الكود وقواعد السيرفر بيشيكوا عليها. ')) +
        '<span class="pfb-tag pfb-tag-soft">' + esc(tr('words', 'كلام بس')) + '</span>' +
        esc(tr('written in the table only, no code behind it yet.', 'مكتوبة في الجدول بس، لسه مفيش كود وراها.')) +
      '</p>' +
      '<div class="pfb" id="pfBoard">' +
        column('none', tr('Nobody gets a feature that is here.', 'الميزات اللي هنا محدش بياخدها.')) +
        '<div class="pfb-cols">' + column('free') + column('pro') + column('max') + '</div>' +
      '</div>' +
      '<div class="pfb-pick" id="pfPick" hidden>' +
        '<div class="pfb-pick-in">' +
          '<span class="pfb-pick-name" id="pfPickName"></span>' +
          '<button type="button" data-move="free">Free</button>' +
          '<button type="button" data-move="pro">Pro</button>' +
          '<button type="button" data-move="max">Pro Max</button>' +
          '<button type="button" data-move="none">' + esc(tr('No plan', 'بره الخطط')) + '</button>' +
          '<button type="button" data-move="" class="pfb-pick-x" aria-label="' + esc(tr('Cancel', 'إلغاء')) + '" title="' + esc(tr('Cancel', 'إلغاء')) + '">✕</button>' +
        '</div>' +
      '</div>' +
      '<div class="pf-prices">' +
        priceField('free', 'Free') + priceField('pro', 'Pro') + priceField('max', 'Pro Max') +
        '<label class="pf-per"><span>' + esc(tr('“per” on the card', 'كلمة «في السنة»')) + '</span>' +
          '<input type="text" id="pfPer" value="' + esc(isAr() ? prices.perAr : prices.perEn) + '" maxlength="40"></label>' +
        '<label class="pf-toggle"><span class="sw"><input type="checkbox" id="pfOnUpgrade"' +
          (state.data.showOnUpgrade ? ' checked' : '') + '><i></i></span><span>' +
          esc(tr('Show this table on the “Upgrade your plan” screen', 'ورّي الجدول ده في شاشة «رقّي خطتك»')) +
        '</span></label>' +
      '</div>' +
      '<div class="pf-preview" id="pfPreview"></div>';
  }

  function priceField(plan, label) {
    return '<label class="pf-price"><span>' + esc(label) + '</span>' +
      '<span class="pf-price-box"><input type="text" inputmode="decimal" data-price="' + plan + '" value="' +
      esc(state.data.prices[plan]) + '" maxlength="9"><em>EGP</em></span></label>';
  }

  function failedHtml() {
    return '<div class="pf-top"><div class="pf-say"><strong>' + esc(tr('The table did not load', 'الجدول مفتحش')) + '</strong>' +
      '<p>' + esc(tr(
        'Firestore is refusing the read right now, so this is not your table. Nothing is drawn from a guess and nothing can be saved over it — that is how a save would wipe the real table.',
        'فايربيز رافض يقرا دلوقتي، فاللي هنا مش جدولك. مش هرسم حاجة من دماغي ومش هينفع أحفظ فوقه — كده الحفظ كان هيمسح جدولك الحقيقي.'
      )) + '</p>' +
      (state.error ? '<p class="pf-fail-err">' + esc(state.error) + '</p>' : '') +
      '</div><div class="pf-actions"><button type="button" class="dash-open pf-primary" id="pfRetry">' +
      esc(tr('Try again', 'جرّب تاني')) + '</button></div></div>';
  }

  function paintLoading() {
    if (!state.body) return;
    state.body.innerHTML = '<p class="pf-loading">' + esc(tr('Reading the table…', 'بيقرا الجدول…')) + '</p>';
  }

  function paint() {
    if (!state.body) return;
    if (state.source === 'failed') {
      state.body.innerHTML = failedHtml();
      var retry = state.body.querySelector('#pfRetry');
      if (retry) retry.addEventListener('click', function () { load(); });
      return;
    }
    if (!state.data) { paintLoading(); return; }
    state.body.innerHTML = boardHtml();
    wire();
    paintLists();
    setStatus(state.status || (state.dirty ? tr('Not saved yet', 'لسه متحفظش') : ''));
    if (state.preview) paintPreview();
  }

  function paintLists() {
    if (!state.body || !state.data) return;
    ['none', 'free', 'pro', 'max'].forEach(function (plan) {
      var list = state.body.querySelector('[data-list="' + plan + '"]');
      var count = state.body.querySelector('[data-count="' + plan + '"]');
      if (!list) return;
      var rows = state.data.rows.filter(function (r) { return planOf(r) === plan; });
      list.innerHTML = rows.map(chipHtml).join('') || emptyHtml(plan);
      if (count) count.textContent = rows.length;
    });
    var save = state.body.querySelector('#pfSave');
    if (save) {
      save.disabled = !state.dirty || state.saving;
      save.classList.toggle('pf-dirty', !!state.dirty && !state.saving);
    }
    paintPick();
  }

  function setStatus(text) {
    state.status = text || '';
    var el = state.body && state.body.querySelector('#pfStatus');
    if (el) el.textContent = state.status;
  }

  /* ---- the tap-to-move path --------------------------------------------- */

  function paintPick() {
    var bar = state.body && state.body.querySelector('#pfPick');
    var name = state.body && state.body.querySelector('#pfPickName');
    if (!bar) return;
    var shown = !!(state.sel && state.data);
    if (shown && !state.data.rows.filter(function (r) { return r.id === state.sel; })[0]) {
      state.sel = null;
      shown = false;
    }
    bar.hidden = !shown;
    document.body.classList.toggle('pfb-picking', shown);
    if (!shown) return;
    var row = state.data.rows.filter(function (r) { return r.id === state.sel; })[0];
    if (name) {
      name.textContent = tr('Move “', '«') + featureLabel(row) + tr('” to:', '» تروح فين؟');
    }
    each(bar.querySelectorAll('[data-move]'), function (btn) {
      var plan = btn.getAttribute('data-move');
      btn.classList.toggle('on', !!plan && planOf(row) === plan);
    });
  }

  function selectChip(id) {
    state.sel = (state.sel === id) ? null : id;
    paintLists();
  }

  /* ---- moving a feature -------------------------------------------------- */

  function moveTo(id, plan, beforeId) {
    if (!state.data) return;
    var rows = state.data.rows;
    var row = null, at = -1, i;
    for (i = 0; i < rows.length; i++) if (rows[i].id === id) { row = rows[i]; at = i; break; }
    if (!row) return;

    var same = planOf(row) === plan;
    var before = null;
    if (beforeId) {
      for (i = 0; i < rows.length; i++) if (rows[i].id === beforeId) { before = rows[i]; break; }
    }
    if (same && (!before || before === row)) { state.sel = null; paintLists(); return; }

    rows.splice(at, 1);
    setPlan(row, plan);
    var pos = rows.length;
    if (before) pos = rows.indexOf(before);
    if (pos < 0) pos = rows.length;
    rows.splice(pos, 0, row);

    state.sel = null;
    state.dirty = true;
    setStatus(tr('Not saved yet', 'لسه متحفظش'));
    paintLists();
  }

  /* ---- dragging ----------------------------------------------------------
     A finger has to hold the chip for a moment before it lifts, otherwise a
     drag would steal the page scroll. A mouse lifts it as soon as it moves. */

  var drag = null;

  function onDown(ev) {
    if (ev.button != null && ev.button > 0) return;
    var chip = ev.target && ev.target.closest ? ev.target.closest('.pfb-chip') : null;
    if (!chip) return;
    var rect = chip.getBoundingClientRect();
    drag = {
      id: chip.getAttribute('data-id'), el: chip, rect: rect,
      x0: ev.clientX, y0: ev.clientY, x: ev.clientX, y: ev.clientY,
      pointerId: ev.pointerId, started: false, ghost: null,
      timer: 0, target: null, raf: 0
    };
    if (ev.pointerType === 'mouse') return;
    drag.timer = setTimeout(function () {
      if (drag && !drag.started) beginDrag();
    }, 260);
  }

  function beginDrag() {
    if (!drag || drag.started) return;
    drag.started = true;
    clearTimeout(drag.timer);
    var ghost = drag.el.cloneNode(true);
    ghost.className = drag.el.className + ' pfb-ghost';
    ghost.removeAttribute('data-id');
    ghost.style.width = drag.rect.width + 'px';
    ghost.style.height = drag.rect.height + 'px';
    document.body.appendChild(ghost);
    drag.ghost = ghost;
    drag.el.classList.add('pfb-lift');
    document.body.classList.add('pfb-dragging');
    moveGhost(drag.x0, drag.y0);
    if (navigator.vibrate) { try { navigator.vibrate(12); } catch (e) {} }
    drag.raf = setInterval(tick, 16);
  }

  function moveGhost(x, y) {
    if (!drag || !drag.ghost) return;
    drag.ghost.style.left = (x - drag.rect.width / 2) + 'px';
    drag.ghost.style.top = (y - drag.rect.height / 2) + 'px';
  }

  function scroller() {
    var el = state.body;
    while (el && el !== document.body) {
      var st = getComputedStyle(el);
      if (/(auto|scroll)/.test(st.overflowY) && el.scrollHeight > el.clientHeight + 4) return el;
      el = el.parentElement;
    }
    return null;
  }

  function tick() {
    if (!drag || !drag.started) return;
    var box = scroller();
    var y = drag.y;
    var top = box ? box.getBoundingClientRect().top : 0;
    var bottom = box ? box.getBoundingClientRect().bottom : window.innerHeight;
    var step = 0;
    if (y < top + 70) step = -12;
    else if (y > bottom - 70) step = 12;
    if (!step) return;
    if (box) box.scrollTop += step; else window.scrollBy(0, step);
    hitTest(drag.x, drag.y);
  }

  function clearMarks() {
    if (!state.body) return;
    each(state.body.querySelectorAll('.pfb-over'), function (el) { el.classList.remove('pfb-over'); });
  }

  function hitTest(x, y) {
    if (!drag) return;
    var el = document.elementFromPoint(x, y);
    var zone = el && el.closest ? el.closest('[data-plan]') : null;
    if (!zone) { drag.target = null; clearMarks(); return; }
    var plan = zone.getAttribute('data-plan');
    var list = zone.querySelector('[data-list]');
    clearMarks();
    zone.classList.add('pfb-over');
    drag.target = { plan: plan, before: insertBefore(list, y) };
  }

  function insertBefore(list, y) {
    if (!list) return null;
    var chips = list.querySelectorAll('.pfb-chip');
    for (var i = 0; i < chips.length; i++) {
      if (chips[i] === (drag && drag.el)) continue;
      var r = chips[i].getBoundingClientRect();
      if (y < r.top + r.height / 2) return chips[i].getAttribute('data-id');
    }
    return null;
  }

  function endDrag() {
    if (drag && drag.ghost) { drag.ghost.remove(); drag.ghost = null; }
    if (drag && drag.el) drag.el.classList.remove('pfb-lift');
    clearInterval(drag && drag.raf);
    document.body.classList.remove('pfb-dragging');
    clearMarks();
  }

  function onMove(ev) {
    if (!drag || ev.pointerId !== drag.pointerId) return;
    drag.x = ev.clientX;
    drag.y = ev.clientY;
    if (!drag.started) {
      var far = Math.abs(ev.clientX - drag.x0) > 8 || Math.abs(ev.clientY - drag.y0) > 8;
      if (!far) return;
      if (ev.pointerType === 'mouse') beginDrag();
      else { clearTimeout(drag.timer); drag = null; return; }  /* the finger is scrolling */
    }
    if (ev.cancelable) ev.preventDefault();
    moveGhost(ev.clientX, ev.clientY);
    hitTest(ev.clientX, ev.clientY);
  }

  function onUp(ev) {
    if (!drag || (ev.pointerId != null && ev.pointerId !== drag.pointerId)) return;
    clearTimeout(drag.timer);
    var moved = drag.started;
    var target = drag.target;
    var id = drag.id;
    if (moved) {
      endDrag();
      drag = null;
      suppressClick();
      if (target) moveTo(id, target.plan, target.before);
      return;
    }
    drag = null;
  }

  function onCancel() {
    if (!drag) return;
    clearTimeout(drag.timer);
    if (drag.started) endDrag();
    drag = null;
  }

  var clickGuard = 0;
  function suppressClick() { clickGuard = Date.now(); }

  function onClick(ev) {
    var chip = ev.target && ev.target.closest ? ev.target.closest('.pfb-chip') : null;
    if (!chip) return;
    if (Date.now() - clickGuard < 400) return;
    selectChip(chip.getAttribute('data-id'));
  }

  /* ---- wiring ----------------------------------------------------------- */

  function wire() {
    var body = state.body;
    var saveBtn = body.querySelector('#pfSave');
    if (saveBtn) saveBtn.addEventListener('click', save);

    var dl = body.querySelector('#pfDownload');
    if (dl) dl.addEventListener('click', download);

    var reset = body.querySelector('#pfReset');
    if (reset) {
      reset.addEventListener('click', function () {
        var ok = global.confirm(tr(
          'Go back to the list the site ships with? The order you made will be lost.',
          'ترجع للقايمة الأصلية اللي الموقع جاي بيها؟ الترتيب اللي عملته هيضيع.'
        ));
        if (!ok) return;
        applyDoc(null);
        state.dirty = true;
        paint();
        setStatus(tr('Not saved yet', 'لسه متحفظش'));
      });
    }

    each(body.querySelectorAll('[data-price]'), function (input) {
      input.addEventListener('input', function () {
        state.data.prices[input.getAttribute('data-price')] =
          String(input.value).replace(/[^\d.]/g, '').slice(0, 9);
        markDirty();
      });
    });

    var per = body.querySelector('#pfPer');
    if (per) {
      per.addEventListener('input', function () {
        if (isAr()) state.data.prices.perAr = per.value;
        else state.data.prices.perEn = per.value;
        markDirty();
      });
    }

    var up = body.querySelector('#pfOnUpgrade');
    if (up) {
      up.addEventListener('change', function () {
        state.data.showOnUpgrade = up.checked;
        markDirty();
      });
    }

    var board = body.querySelector('#pfBoard');
    if (board) {
      board.addEventListener('pointerdown', onDown);
      board.addEventListener('click', onClick);
    }

    var pick = body.querySelector('#pfPick');
    if (pick) {
      pick.addEventListener('click', function (ev) {
        var btn = ev.target && ev.target.closest ? ev.target.closest('[data-move]') : null;
        if (!btn) return;
        var plan = btn.getAttribute('data-move');
        var id = state.sel;
        if (!plan || !id) { state.sel = null; paintLists(); return; }
        moveTo(id, plan, null);
      });
    }

    if (!state.docWired) {
      state.docWired = true;
      document.addEventListener('pointermove', onMove, { passive: false });
      document.addEventListener('pointerup', onUp);
      document.addEventListener('pointercancel', onCancel);
      /* a chip that has been lifted keeps the page still under the finger.
         touch-action alone cannot do it once the gesture has begun, so the
         move itself is cancelled while a chip is in the air. */
      document.addEventListener('touchmove', function (ev) {
        if (drag && drag.started && ev.cancelable) ev.preventDefault();
      }, { passive: false });
    }
  }

  function markDirty() {
    state.dirty = true;
    setStatus(tr('Not saved yet', 'لسه متحفظش'));
    var save = state.body && state.body.querySelector('#pfSave');
    if (save) { save.disabled = false; save.classList.add('pf-dirty'); }
  }

  /* ---- saving -----------------------------------------------------------
     One commit: the table and every account it moves. A save that half-lands
     is worse than no save, so the accounts are in the same batch as the table.
     A backend without the batch still saves, and then reports plainly which
     half happened. */

  function payload() {
    var d = state.data;
    return {
      rows: d.rows.map(function (r) {
        return {
          id: r.id, k: r.k, g: r.g, gAr: r.gAr, en: r.en, ar: r.ar,
          free: !!r.free, pro: !!r.pro, max: !!r.max
        };
      }),
      prices: {
        free: d.prices.free, pro: d.prices.pro, max: d.prices.max,
        perEn: d.prices.perEn, perAr: d.prices.perAr
      },
      showOnUpgrade: !!d.showOnUpgrade
    };
  }

  function accountsList() {
    try { return (state.hooks.accounts && state.hooks.accounts()) || []; } catch (e) { return []; }
  }

  /* What each account keeps on its own document once this table is saved: the
     switches he set by hand on that one person, and nothing else.

     Nothing about a plan is copied onto an account. A member's features are
     their plan's column, read at the moment they are asked for, so an edit
     reaches everybody the moment it is saved, and somebody upgraded to Pro
     afterwards gets the plan as it is then. The only write left here is a
     cleanup: an account that still carries a copy of an older table has those
     keys removed, so nothing can answer in the plan's place. */
  function accountPatches() {
    var out = [];
    accountsList().forEach(function (acc) {
      if (!acc || !acc.uid || acc.admin || acc.guest) return;
      var stored = acc.permsStored || {};
      var over = acc.permOverrides || {};
      var keep = {}, dropped = false;
      Object.keys(stored).forEach(function (k) {
        if (over[k] === true && typeof stored[k] === 'boolean') keep[k] = stored[k];
        else dropped = true;
      });
      if (!dropped) return;
      out.push({ uid: acc.uid, perms: keep });
    });
    return out;
  }

  function save() {
    if (!state.data || state.saving) return;
    if (state.source !== 'server' && state.source !== 'empty') {
      toast(tr('The table has not loaded. Nothing was saved.', 'الجدول مفتحش. مفيش حاجة اتحفظت.'));
      return;
    }
    var api = state.api;
    if (!api || typeof api.savePlans !== 'function') {
      toast(tr('The backend is not ready yet.', 'السيرفر لسه مش جاهز.'));
      return;
    }

    state.saving = true;
    setStatus(tr('Saving…', 'بيحفظ…'));
    var saveBtn = state.body.querySelector('#pfSave');
    if (saveBtn) saveBtn.disabled = true;

    var data = payload();
    var patches = accountPatches();
    var work;

    if (typeof api.savePlansBundle === 'function') {
      work = api.savePlansBundle(data, patches).then(function (res) {
        return { saved: true, accounts: (res && res.accounts) || 0 };
      });
    } else {
      work = api.savePlans(data).then(function () {
        return sweep(patches).then(function (done) { return { saved: true, accounts: done, partial: done < patches.length }; });
      });
    }

    work.then(function (res) {
      var wasEmpty = state.source === 'empty';
      state.saving = false;
      state.dirty = false;
      state.source = 'server';
      state.sig = signatureNow();
      state.sel = null;
      var text = res.accounts
        ? tr('Saved, and ' + res.accounts + ' account(s) cleaned of an older copy',
             'اتحفظ، ونضّفت ' + res.accounts + ' حساب من نسخة قديمة')
        : tr('Saved', 'اتحفظ');
      if (res.partial) text = tr('Saved, but some accounts did not follow', 'اتحفظ، بس فيه حسابات ما اظبطتش');
      state.status = text;
      /* a table that had never been saved loses its “not saved yet” banner the
         moment it is; anything else only needs the lists repainted */
      if (wasEmpty) paint(); else paintLists();
      setStatus(text);
      if (state.hooks.refreshAccounts) { try { state.hooks.refreshAccounts(); } catch (e) {} }
    }).catch(function (err) {
      state.saving = false;
      paintLists();
      setStatus(tr('Not saved', 'متحفظش'));
      toast(msgOf(err) || tr('The table was not saved.', 'الجدول متحفظش.'));
    });
  }

  function sweep(patches) {
    var api = state.api;
    if (!patches.length || !api.setPlanPerms) return Promise.resolve(0);
    return patches.reduce(function (chain, p) {
      return chain.then(function (done) {
        return api.setPlanPerms(p.uid, p.perms).then(function () { return done + 1; }).catch(function () { return done; });
      });
    }, Promise.resolve(0));
  }

  /* ---- the picture ------------------------------------------------------
     The shareable image of the table. It reads the same rows the board does,
     so a feature moved to Pro is ticked for Pro here too. */

  var C = COLORS;

  function roundRect(g, x, y, w, h, r) {
    g.beginPath();
    if (g.roundRect) g.roundRect(x, y, w, h, r);
    else {
      g.moveTo(x + r, y);
      g.arcTo(x + w, y, x + w, y + h, r);
      g.arcTo(x + w, y + h, x, y + h, r);
      g.arcTo(x, y + h, x, y, r);
      g.arcTo(x, y, x + w, y, r);
      g.closePath();
    }
  }

  function picture(data) {
    var ar = isAr();
    var rows = data.rows || [];
    var groups = groupNames(rows);
    var W = 1200;
    var pad = 54;
    var foot = 86;
    var H = 276 + groups.reduce(function (sum, g) {
      return sum + 52 + 46 * rows.filter(function (r) { return r.g === g; }).length;
    }, 0) + foot;

    var canvas = document.createElement('canvas');
    canvas.width = 2 * W;
    canvas.height = 2 * Math.max(320, Math.round(H));
    var g = canvas.getContext('2d');

    function font(size, weight) {
      g.font = (weight || 400) + ' ' + size +
        'px "Segoe UI", system-ui, -apple-system, "Noto Sans Arabic", "Noto Kufi Arabic", Tahoma, Arial, sans-serif';
    }
    function text(str, x, y, opt) {
      opt = opt || {};
      font(opt.size || 16, opt.weight || 400);
      g.fillStyle = opt.color || C.text;
      g.textAlign = opt.align || (ar ? 'right' : 'left');
      g.fillText(String(str == null ? '' : str), x, y);
    }
    function fit(str, max) {
      str = String(str == null ? '' : str);
      if (g.measureText(str).width <= max) return str;
      var s = str;
      while (s.length > 1 && g.measureText(s + '…').width > max) s = s.slice(0, -1);
      return s + '…';
    }

    g.scale(2, 2);
    g.textBaseline = 'middle';
    if (ar && 'direction' in g) g.direction = 'rtl';
    g.fillStyle = C.bg;
    g.fillRect(0, 0, W, H);
    g.fillStyle = C.accent;
    g.fillRect(0, 0, W, 5);

    roundRect(g, pad, 44, 46, 46, 13);
    g.fillStyle = C.accent;
    g.fill();
    font(26, 700);
    g.fillStyle = '#fff';
    g.textAlign = 'center';
    g.fillText('N', 77, 68);

    var edge = ar ? 1146 : 116;
    var side = ar ? 'right' : 'left';
    text(tr('Plans and prices', 'الخطط والأسعار'), edge, 62, { size: 31, weight: 700, align: side });
    text(tr('What each plan includes', 'اللي كل باقة بتشمله'), edge, 92, { size: 17, color: C.text2, align: side });
    text('nokveth.podu.dev', ar ? 114 : 1146, ar ? 68 : 62, { size: 16, color: C.text3, align: ar ? 'left' : 'right' });

    var cards = [
      { id: 'free', name: 'Free', price: data.prices.free, per: tr('forever', 'للأبد') },
      { id: 'pro', name: 'Pro', price: data.prices.pro, per: tr(data.prices.perEn, data.prices.perAr) },
      { id: 'max', name: 'Pro Max', price: data.prices.max, per: tr(data.prices.perEn, data.prices.perAr) }
    ];
    function colX(i) { return ar ? 1146 - 186 * (i + 0.5) : 1146 - 186 * (3 - i) + 93; }

    var labelX = ar ? 570 : 72;
    g.fillStyle = 'rgba(255,43,61,0.055)';
    g.fillRect(colX(2) - 93, 162, 186, H - 172 - foot + 10);

    cards.forEach(function (c, i) {
      var x = colX(i);
      text(c.name, x, 202, { size: 22, weight: 700, align: 'center' });
      text(c.price + ' EGP', x, 232, { size: 19, weight: 600, color: c.id === 'max' ? C.accent : C.text, align: 'center' });
      text('/ ' + c.per, x, 254, { size: 14, color: C.text3, align: 'center' });
    });
    text(tr('Feature', 'الميزة'), labelX, 224, { size: 15, weight: 600, color: C.text3, align: side });

    var y = 276;
    var alt = 0;
    groups.forEach(function (group) {
      g.fillStyle = C.band;
      g.fillRect(pad, y, 1092, 52);
      g.fillStyle = C.accent;
      g.fillRect(ar ? 1143 : pad, y + 12, 3, 28);
      text(groupLabel(rows, group), ar ? 1130 : 70, y + 26, { size: 15, weight: 700, color: C.text2, align: side });
      y += 52;

      rows.filter(function (r) { return r.g === group; }).forEach(function (row) {
        if (alt % 2 === 1) {
          g.fillStyle = 'rgba(255,255,255,0.017)';
          g.fillRect(pad, y, 1092, 46);
        }
        alt++;
        g.fillStyle = C.line;
        g.fillRect(pad, y, 1092, 1);
        font(16);
        text(fit(featureLabel(row), 494), labelX, y + 23, { size: 16 });

        PLANS.forEach(function (plan, i) {
          var x = colX(i);
          if (row[plan]) {
            g.beginPath();
            g.arc(x, y + 23, 13, 0, Math.PI * 2);
            g.fillStyle = C.soft;
            g.fill();
            g.beginPath();
            g.strokeStyle = C.accent;
            g.lineWidth = 2.4;
            g.lineCap = 'round';
            g.lineJoin = 'round';
            g.moveTo(x - 5.5, y + 23.5);
            g.lineTo(x - 1.5, y + 27.5);
            g.lineTo(x + 6, y + 18.5);
            g.stroke();
          } else {
            g.beginPath();
            g.strokeStyle = 'rgba(255,255,255,0.13)';
            g.lineWidth = 2;
            g.moveTo(x - 7, y + 23);
            g.lineTo(x + 7, y + 23);
            g.stroke();
          }
        });
        y += 46;
      });
    });

    g.fillStyle = C.line;
    g.fillRect(pad, H - foot, 1092, 1);
    var today = new Date().toLocaleDateString(ar ? 'ar-EG-u-nu-latn' : 'en-GB', { year: 'numeric', month: 'long', day: 'numeric' });
    text('nokveth.podu.dev', ar ? 1146 : pad, H - foot + 34, { size: 15, color: C.text2, align: side });
    text(today, ar ? pad : 1146, H - foot + 34, { size: 15, color: C.text3, align: ar ? 'left' : 'right' });
    text(tr(
      'Prices in Egyptian pounds. Ask the owner for a plan and it is turned on for your account.',
      'الأسعار بالجنيه المصري. اطلب الخطة من المالك وهي بتتفعّل على حسابك.'
    ), ar ? 1146 : pad, H - foot + 58, { size: 13.5, color: C.text3, align: side });

    return canvas;
  }

  function paintPreview() {
    var box = state.body && state.body.querySelector('#pfPreview');
    if (!box || !state.preview) return;
    box.innerHTML = '<div class="pf-preview-card"><h3>' + esc(tr('The picture', 'الصورة')) + '</h3>' +
      '<img alt="' + esc(tr('The plans, as a picture', 'الخطط كصورة')) + '" src="' + state.preview + '"></div>';
  }

  function download() {
    if (!state.data) return;
    var canvas;
    try { canvas = picture(state.data); } catch (e) {
      toast(tr('The picture did not come out.', 'الصورة مطلعتش.'));
      return;
    }
    var url = canvas.toDataURL('image/png');
    state.preview = url;
    paintPreview();
    try {
      var a = document.createElement('a');
      a.href = url;
      a.download = 'nokveth-plans-' + new Date().toISOString().slice(0, 10) + '.png';
      a.rel = 'noopener';
      document.body.appendChild(a);
      a.click();
      setTimeout(function () { a.remove(); }, 0);
    } catch (e) {}
    toast(tr('The picture is ready. If the download did not start, press and hold it to save.',
      'الصورة جاهزة. لو التحميل مبدأش، اضغط عليها مطوّل واحفظها.'));
  }

  /* ---- what the rest of the site asks ----------------------------------- */

  function cfg() { return global.NOKVETH_PLANS_CFG || null; }

  global.NokvethPlans = {
    init: function (opts) {
      opts = opts || {};
      if (opts.backend) state.api = opts.backend;
      if (opts.toast) state.toast = opts.toast;
      if (opts.esc) state.esc = opts.esc;
      if (!state.data) load();
      listen();
    },

    render: function (opts) {
      opts = opts || {};
      state.body = opts.body;
      if (opts.backend) state.api = opts.backend;
      if (opts.accounts) state.hooks.accounts = opts.accounts;
      if (opts.refreshAccounts) state.hooks.refreshAccounts = opts.refreshAccounts;
      if (opts.toast) state.toast = opts.toast;
      if (opts.esc) state.esc = opts.esc;
      listen();
      if (state.source === 'failed') { load(); return; }
      if (state.data) { paint(); return; }
      load();
    },

    /* the column a feature sits in, for anything that wants to show it */
    allows: function (key, tier) {
      var c = cfg();
      if (!c || !c.flags || !c.flags[key]) return null;
      var t = (tier === 'pro' || tier === 'max') ? tier : 'free';
      return !!c.flags[key][t];
    },

    planFor: function (tier) {
      var c = cfg();
      if (!c || !c.showOnUpgrade || !Array.isArray(c.rows) || !c.rows.length) return null;
      var above = function (row) {
        return tier === 'pro' ? !!row.free : (tier === 'max' && !!row.pro);
      };
      return {
        features: c.rows.filter(function (r) { return !!r[tier] && !above(r); }).map(featureLabel),
        price: (c.prices && c.prices[tier]) || null,
        per: tier === 'free' ? tr('forever', 'للأبد') : (c.prices ? (isAr() ? c.prices.perAr : c.prices.perEn) : null),
        /* the name he gave the plan, and whether he took it off the screen */
        name: (c.names && c.names[tier]) || '',
        hidden: !!(c.hidden && c.hidden[tier])
      };
    },

    /* every switch the accounts screen should show for one person: one per
       feature the app and the rules know, in board order */
    permList: function () {
      var rows = (state.data && state.data.rows) || shippedRows();
      var order = { none: 0, free: 1, pro: 2, max: 3 };
      return rows.filter(function (r) { return !!r.k; })
        .map(function (r, i) {
          return { k: r.k, ar: r.ar || r.en, en: r.en || r.ar, g: r.g, gAr: r.gAr, plan: planOf(r), i: i };
        })
        .sort(function (a, b) {
          return (order[a.plan] - order[b.plan]) || (a.i - b.i);
        });
    },

    picture: function () { return state.data ? picture(state.data) : null; },

    /* the table the site ships with, as rows: what a save starts from when the
       owner has never saved one, so a price he sets is not written onto an
       empty table with no features in it */
    defaults: function () { return shippedRows(); },
    onCfg: function (fn) { if (typeof fn === 'function') state.cfgHooks.push(fn); },
    ready: function () { return !!state.data; },
    download: download
  };

  /* a live copy of the table keeps every open lock badge honest. Our own save
     comes back through here too, and it must not repaint the board under the
     owner's finger, so an unchanged table is ignored. */
  function listen() {
    var api = state.api;
    if (!api || typeof api.onPlans !== 'function' || state.unsub) return;
    try {
      state.unsub = api.onPlans(function (doc) {
        /* the first snapshot is also the answer load() was waiting for */
        if (state.firstFinish) state.firstFinish({ ok: true, data: doc || null });
        if (state.saving) return;
        var before = state.sig;
        var source = doc ? 'server' : 'empty';
        applyDoc(doc);
        if (state.sig === before) { state.source = source; return; }
        if (!state.data) return;
        state.source = source;
        if (state.dirty) return;
        if (state.body) paint();
      });
    } catch (e) {}
  }
}(window);
