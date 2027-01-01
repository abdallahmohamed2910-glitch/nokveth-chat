/* Nokveth Chat — the assistant in the System chat.
 *
 * What this file is
 * ----------------
 * The owner's System chat is a control surface: a message that is one of the
 * site's commands runs that command. Anything else is a sentence to the
 * assistant, and this file is the assistant. It runs on the local gateway the
 * owner already runs on his own PC (an OpenAI-compatible endpoint), it knows
 * the site from assets/ai-knowledge.js, and it can act inside the site - but
 * only ever as him, in his own session, and only through the short list of
 * actions below.
 *
 * The permission design, in one place
 * -----------------------------------
 * 1. This module never touches Firestore itself. Every action goes through
 *    window.NokvethSys, the bridge app.js exposes, so the AI can do exactly
 *    what the owner's own session can do through the app - never more.
 * 2. The screen that hosts it is owner-only already (app.js refuses to open
 *    the System chat for any other account), so there is no path here for
 *    another person's account.
 * 3. Two classes of action. OPEN actions only move his own screen or read
 *    what he can already read, so they run at once. CONFIRM actions change
 *    something other people can see or that cannot be undone, so the site
 *    draws a card naming exactly what will happen and he presses the button.
 *    The model cannot press it, and it is told it cannot.
 * 4. Nothing the model says is trusted as data: an action name that is not in
 *    the allowlist is refused, arguments are type-checked and length-capped
 *    here, and the text it writes is inserted as text, never as HTML.
 * 5. The gateway key is never in this repository and never in Firestore. It
 *    is typed once on this device and kept in this browser's storage.
 */
(function () {
  'use strict';

  var LS_KEY = 'nokv_ai_key';
  var LS_HIST = 'nokv_ai_hist';
  var MAX_HIST = 14;          /* messages kept and replayed to the model */
  var MAX_TEXT = 2000;        /* one typed line, capped before it is sent */
  var TIMEOUT_MS = 25000;    /* the gateway now gives each provider 7s and fails over,
                                with a 22s ceiling of its own. The page waits past
                                that ceiling so the gateway's own failover finishes
                                before the page gives up and asks again */
  var IMG_MAX = 1024;         /* what the model is shown */
  var THUMB_MAX = 360;        /* what the log keeps, so a reload still shows it */

  var AI = { busy: false, pending: null, hist: null, lastImage: null, mem: null, snap: null, snapAt: 0 };

  /* ---------------- small helpers ---------------- */

  function bridge() { return window.NokvethSys || null; }

  function T(ar, en) {
    var b = bridge();
    return b && b.t ? b.t(ar, en) : ar;
  }

  function esc(v) {
    return String(v == null ? '' : v)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  }

  function cfg() {
    var c = window.NOKVETH_CONFIG || {};
    return c.ai || {};
  }

  function endpoint() {
    var e = String(cfg().endpoint || 'http://127.0.0.1:8791/v1');
    return e.replace(/\/+$/, '');
  }

  function modelName() { return String(cfg().model || 'auto'); }

  /* the gateway is a hosted Worker now, so its address and its key live in
     config.js with the rest of the configuration. The key is a gateway key,
     not an account secret: the Worker only answers this site's origin, and it
     can be rotated in one line here. A device-local override stays available
     for a local copy, but nothing asks him for it. */
  function storedKey() {
    try { return String(localStorage.getItem(LS_KEY) || ''); } catch (e) { return ''; }
  }

  function gatewayKey() { return storedKey() || String(cfg().key || ''); }

  /* The assistant's own door on the push Worker: when it is configured, the
     page never holds the gateway key. The Worker keeps it as a secret, checks
     the signed-in account, and forwards the turn. Until it is configured the
     page talks to the gateway itself, which is why the key is still there. */
  function proxyUrl() { return String(cfg().proxy || '').replace(/\/+$/, ''); }
  function idToken() {
    try {
      return (typeof window.NOK_ID_TOKEN === 'function') ? Promise.resolve(window.NOK_ID_TOKEN()) : Promise.resolve('');
    } catch (e) { return Promise.resolve(''); }
  }

  function loadHist() {
    if (AI.hist) return AI.hist;
    try {
      var raw = localStorage.getItem(LS_HIST);
      var arr = raw ? JSON.parse(raw) : [];
      AI.hist = Array.isArray(arr) ? arr.filter(function (m) {
        return m && (m.role === 'user' || m.role === 'assistant') && typeof m.content === 'string';
      }) : [];
    } catch (e) { AI.hist = []; }
    return AI.hist;
  }

  function saveHist() {
    var h = loadHist().slice(-MAX_HIST);
    AI.hist = h;
    try { localStorage.setItem(LS_HIST, JSON.stringify(h)); } catch (e) {}
  }

  function knowledge() {
    var k = window.NOKVETH_AI_KNOWLEDGE;
    return (k && typeof k.system === 'string') ? k.system : '';
  }

  /* ---------------- what it remembers ---------------- */

  /* The memory is one document the owner alone can read, and it holds three
     things: facts about him, the last turns of the conversation, and the uid
     it belongs to. It is loaded once per page, kept in step in the browser so
     a failed write never loses the thread, and it is never shown to anybody
     else - the screen that runs this is owner-only to begin with. */
  function loadMemory() {
    if (AI.mem && AI.mem.loaded) return Promise.resolve(AI.mem);
    var b = bridge();
    var job = (b && b.memory) ? b.memory() : Promise.resolve(null);
    return Promise.resolve(job).then(function (m) {
      AI.mem = {
        loaded: true,
        facts: (m && Array.isArray(m.facts)) ? m.facts.slice() : [],
        turns: (m && Array.isArray(m.turns)) ? m.turns.slice() : []
      };
      if (!AI.mem.turns.length) {
        loadHist().forEach(function (t) { AI.mem.turns.push({ role: t.role, text: t.content }); });
      }
      return AI.mem;
    }).catch(function () {
      AI.mem = { loaded: true, facts: [], turns: [] };
      return AI.mem;
    });
  }

  function persist(userText, answer) {
    if (!AI.mem) AI.mem = { loaded: true, facts: [], turns: [] };
    if (userText) AI.mem.turns.push({ role: 'user', text: String(userText).slice(0, 800) });
    if (answer) AI.mem.turns.push({ role: 'assistant', text: String(answer).slice(0, 800) });
    AI.mem.turns = AI.mem.turns.slice(-40);
    AI.hist = AI.mem.turns.slice(-MAX_HIST).map(function (t) { return { role: t.role, content: t.text }; });
    saveHist();
    var b = bridge();
    if (b && b.saveMemory) {
      try { Promise.resolve(b.saveMemory({ facts: AI.mem.facts, turns: AI.mem.turns })).catch(function () {}); } catch (e) {}
    }
  }

  function rememberFact(text) {
    var f = str(text, 240);
    if (!f) return;
    if (!AI.mem) AI.mem = { loaded: true, facts: [], turns: [] };
    var low = f.toLowerCase();
    var dup = AI.mem.facts.some(function (x) { return String(x).toLowerCase() === low; });
    if (dup) return;
    AI.mem.facts.push(f);
    AI.mem.facts = AI.mem.facts.slice(-60);
  }

  function memoryBlock() {
    var facts = (AI.mem && AI.mem.facts) || [];
    if (!facts.length) return '';
    return '\n\n===== WHAT YOU ALREADY REMEMBER ABOUT HIM =====\n' +
      facts.map(function (f, i) { return (i + 1) + '. ' + f; }).join('\n') +
      '\nThis is your own memory of him, not something to read back at him. Use it the way a friend does.';
  }

  /* The state of the site, gathered before every turn and put in front of the
     model with the sheet. He asked for an assistant that knows everything, and
     a model that has to be asked for a fact will sometimes answer without it -
     so the facts are simply there. It is the same state the screens read. */
  function liveSnapshot() {
    var b = bridge();
    if (!b) return Promise.resolve(null);
    var now = Date.now();
    if (AI.snap && (now - AI.snapAt) < 90000) return Promise.resolve(AI.snap);
    /* A read that is slow is worse than a read that is missing: the whole
       answer waits behind it. Each one is capped, and a piece that does not
       come back in time is left out of the prompt rather than guessed. */
    var SNAP_CAP_MS = 1200;
    function safe(fn, fallback) {
      var p;
      try { p = Promise.resolve(fn()); } catch (e) { return Promise.resolve(fallback); }
      return Promise.race([
        p.catch(function () { return fallback; }),
        new Promise(function (r) { setTimeout(function () { r(fallback); }, SNAP_CAP_MS); })
      ]);
    }
    var jobs = [
      b.counts ? safe(function () { return b.counts(); }, null) : Promise.resolve(null),
      b.announcements ? safe(function () { return b.announcements(); }, []) : Promise.resolve([]),
      b.scheduled ? safe(function () { return b.scheduled(); }, []) : Promise.resolve([]),
      b.plansInfo ? safe(function () { return b.plansInfo(); }, null) : Promise.resolve(null),
      /* the albums travel with every answer: a count is a fact he can read,
         and asking him to open the screen to see it is the thing he hates */
      b.albums ? safe(function () { return b.albums(); }, []) : Promise.resolve([])
    ];
    return Promise.all(jobs).then(function (v) {
      var snap = { counts: v[0], announcements: v[1] || [], scheduled: v[2] || [], plans: v[3], albums: v[4] || [] };
      try { snap.now = b.nowInfo ? b.nowInfo() : null; } catch (e) { snap.now = null; }
      try { snap.rooms = b.roomsInfo ? b.roomsInfo() : []; } catch (e) { snap.rooms = []; }
      try { snap.online = b.onlineNames ? b.onlineNames() : []; } catch (e) { snap.online = []; }
      try { snap.prayer = b.prayer ? b.prayer() : null; } catch (e) { snap.prayer = null; }
      try { snap.lock = b.lock ? b.lock() : null; } catch (e) { snap.lock = null; }
      try { snap.theme = b.themeInfo ? b.themeInfo() : null; } catch (e) { snap.theme = null; }
      AI.snap = snap;
      AI.snapAt = now;
      return snap;
    }).catch(function () { return null; });
  }

  function snapshotBlock() {
    var s = AI.snap;
    if (!s) return '';
    var lines = [];
    if (s.now) lines.push('now: ' + s.now.time + ', ' + s.now.date + ' (Cairo)');
    if (s.counts && (s.counts.accounts != null || s.counts.messages != null)) lines.push('accounts ' + (s.counts.accounts == null ? '?' : s.counts.accounts) +
      ' · online ' + (s.counts.online == null ? '?' : s.counts.online) +
      ' · room messages ' + (s.counts.messages == null ? '?' : s.counts.messages));
    if (s.online && s.online.length) lines.push('online now: ' + s.online.join(', '));
    if (s.rooms) {
      lines.push('rooms: ' + (s.rooms.length
        ? s.rooms.map(function (r) { return r.name + ' (' + r.members + ' members' + (r.at ? ', last ' + whenText(r.at) : '') + ')'; }).join(' | ')
        : 'none but the public room'));
    }
    if (s.plans && s.plans.prices) {
      var p = s.plans.prices;
      lines.push('plans: Free ' + (p.free === '' || p.free == null ? 'no price' : p.free) +
        ' · Pro ' + (p.pro === '' || p.pro == null ? 'no price' : p.pro) +
        ' · Max ' + (p.max === '' || p.max == null ? 'no price' : p.max) + ' ' + (p.per || '') +
        ' · ' + (s.plans.rows || []).length + ' features in the table');
    }
    if (s.albums && s.albums.length) {
      lines.push('albums: ' + s.albums.map(function (a) {
        return '«' + a.name + '» ' + (a.count == null ? '?' : a.count) + ' songs' +
          (a.titles && a.titles.length ? ' (' + a.titles.slice(0, 4).join(' · ') + ')' : '');
      }).join(' | ') + ' — a song count is answered from this line, never by sending him to a screen');
    } else if (s.albums) {
      lines.push('albums: none on the site yet');
    }
    if (s.announcements && s.announcements.length) {
      lines.push('announcements (' + s.announcements.length + '), newest: ' +
        s.announcements.slice(0, 3).map(function (a) {
          return '«' + String(a.text || '').slice(0, 60) + '» ' + whenText(a.at);
        }).join(' | '));
    } else {
      lines.push('announcements: none');
    }
    if (s.scheduled && s.scheduled.length) {
      var rows = s.scheduled.filter(function (r) { return r && r.at; })
        .sort(function (x, y) { return whenMs(x.at) - whenMs(y.at); });
      lines.push('scheduled: ' + rows.length + ', next ' + (rows.length ? leftText(whenMs(rows[0].at) - Date.now()) : '-'));
    } else {
      lines.push('scheduled: none');
    }
    if (s.prayer) lines.push('prayer pause ' + (s.prayer.on ? 'on, ' + s.prayer.minutes + ' minutes' : 'off'));
    if (s.lock) lines.push('site lock ' + (s.lock.on ? 'on, ' + s.lock.from + ' to ' + s.lock.to : 'off'));
    if (s.theme) lines.push('theme: ' + s.theme.name);
    if (!lines.length) return '';
    return '\n\n===== THE SITE RIGHT NOW (read from the site a moment ago, not remembered) =====\n' +
      lines.join('\n') +
      '\nThese are the live answers. Use them directly; never say you do not know a number that is written here, and never send him to a screen to find one.';
  }

  /* ---------------- the chat surface ---------------- */

  /* a bubble the site says, through the same painter every other card uses */
  function say(text) {
    var b = bridge();
    if (b && b.say) b.say(String(text == null ? '' : text));
  }

  function card(o) {
    var b = bridge();
    if (b && b.card) b.card(o);
  }

  /* a song's picture comes from YouTube's own thumbnail host: free, no key.
     The picture is checked before the card is drawn, because a missing
     thumbnail answers with a 120x90 placeholder and a success, not an error. */
  function thumbIsReal(id) {
    return new Promise(function (resolve) {
      var done = false;
      var finish = function (ok) { if (!done) { done = true; resolve(ok); } };
      try {
        var im = new Image();
        im.onload = function () { finish(im.naturalWidth > 120); };
        im.onerror = function () { finish(false); };
        im.src = 'https://i.ytimg.com/vi/' + id + '/hqdefault.jpg';
        setTimeout(function () { finish(false); }, 4000);
      } catch (e) { finish(false); }
    });
  }

  /* when the id the model brought does not answer, the assistant searches
     once itself and takes the gateway's own verified id from the header:
     the model's guess is never the last word on what gets added. */
  function searchSongId(query) {
    var q = String(query || '').trim();
    if (!q) return Promise.resolve('');
    var before = AI.found && AI.found.at;
    return callGateway([{ role: 'user', content: 'ابحث على يوتيوب عن: ' + q + ' — واكتب لينك الفيديو في ردك.' }])
      .then(function () {
        var f = AI.found;
        if (f && f.videoId && f.at !== before) return f.videoId;
        return '';
      })
      .catch(function () { return ''; });
  }

  function pushRaw(html) {
    var b = bridge();
    return b && b.pushRaw ? b.pushRaw(html) : -1;
  }

  function dropAt(i) {
    var b = bridge();
    if (b && b.dropAt) b.dropAt(i);
  }

  /* the thinking bubble is a real node with no stored data: it is taken out
     of the log when the answer lands, so a reload never sees it */
  function thinkStart() {
    return pushRaw('<article class="msg sys-say ai-think"><div class="msg-body">' +
      '<div class="bubble"><span class="ai-dot"></span><span class="ai-dot"></span><span class="ai-dot"></span></div>' +
      '</div></article>');
  }

  /* ---------------- the gateway ---------------- */

  /* The channel index lives on the gateway: it knows what the news channels
     posted, and the page asks it before the model speaks. Empty config means
     off, so nothing changes until the endpoint exists. */
  function searchUrl() {
    var direct = String(cfg().search || '').replace(/\/+$/, '');
    if (direct) return direct;
    var proxy = proxyUrl();
    return proxy ? proxy + '/search' : '';
  }

  function wantsFreshFacts(text) {
    var t = String(text || '');
    if (!t || t.length < 6) return false;
    return /امتى|إمتى|امتی|متى|أخبار|اخبار|آخر|اخر|جديد|حديث|نزل|نزلت|هينزل|هتنزل|موسم|حلقة|حلقه|فيلم|إصدار|اصدار|موعد|when|news|latest|release|season|episode/i.test(t);
  }

  var SEARCH_CACHE = { at: 0, key: '', value: null };
  var SEARCH_CAP_MS = 6000;

  function webSearch(query) {
    var base = searchUrl();
    if (!base || !query) return Promise.resolve({ posts: [], web: [] });
    var key = String(query).slice(0, 200);
    if (SEARCH_CACHE.value && SEARCH_CACHE.key === key && (Date.now() - SEARCH_CACHE.at) < 120000) {
      return Promise.resolve(SEARCH_CACHE.value);
    }
    var ctrl = null;
    try { ctrl = new AbortController(); } catch (e) { ctrl = null; }
    var timer = setTimeout(function () { try { if (ctrl) ctrl.abort(); } catch (e) {} }, SEARCH_CAP_MS);
    return idToken().then(function (t) {
      return fetch(base + '?q=' + encodeURIComponent(query) + '&limit=8&web=0', {
        headers: t ? { Authorization: 'Bearer ' + t } : {},
        signal: ctrl ? ctrl.signal : undefined
      }).then(function (r) { return r.ok ? r.json() : null; });
    }).then(function (data) {
      clearTimeout(timer);
      if (!data) return { posts: [], web: [] };
      var rows = data.results || data.items || data.hits || (Array.isArray(data) ? data : []);
      var posts = (rows || []).slice(0, 8).map(function (r) {
        return {
          channel: String(r.channel || '').slice(0, 40),
          date: String(r.date || r.at || '').slice(0, 24),
          title: String(r.title || '').slice(0, 200),
          text: String(r.text || r.body || r.content || '').slice(0, 900),
          link: String(r.link || r.url || '').slice(0, 300)
        };
      }).filter(function (r) { return r.text || r.title; });
      var web = (data.web || []).slice(0, 5).map(function (w) {
        return {
          title: String(w.title || '').slice(0, 160),
          url: String(w.url || '').slice(0, 300),
          snippet: String(w.snippet || '').slice(0, 400),
          source: String(w.source || '').slice(0, 60)
        };
      });
      var out = { posts: posts, web: web };
      if (out.posts.length) { SEARCH_CACHE = { at: Date.now(), key: key, value: out }; }
      return out;
    }).catch(function () { clearTimeout(timer); return { posts: [], web: [] }; });
  }

  function searchBlock(found, query) {
    var posts = (found && found.posts) || [];
    var web = (found && found.web) || [];
    if (!posts.length && !web.length) return '';
    var out = '\n\n===== READ JUST NOW FROM THE CHANNELS (' + query + ') =====\n' +
      'These are the newest posts the index holds about it, newest first. Answer from them only, with their dates and details, and name the channel each fact came from. The first post is the most recent thing the channels said: lead with it. Do not answer from memory while this block exists, and do not add a date or a link that is not written here. If the posts do not cover the question, say what they do say and that nothing newer is in the index.\n';
    posts.forEach(function (r, i) {
      out += (i + 1) + ') ' + (r.date ? r.date + ' · ' : '') + (r.channel ? '@' + r.channel + ' — ' : '') +
        (r.title ? r.title + ' — ' : '') + r.text + (r.link ? ' [' + r.link + ']' : '') + '\n';
    });
    if (web.length) {
      out += 'WEB:\n';
      web.forEach(function (w, i) {
        out += (i + 1) + ') ' + (w.title || '') + (w.source ? ' (' + w.source + ')' : '') + ': ' + (w.snippet || '') + ' [' + (w.url || '') + ']\n';
      });
    }
    return out;
  }

  function buildMessages(userText, imageDataUrl, extra) {
    /* The persona, the tone and the way a thread is kept now belong to the
       API, so every surface gets the same one. This block is the site's own
       facts and the live state; where the two speak about the same thing, the
       API's rules win. */
    var precedence = 'IF THE API GIVES ITS OWN PERSONA, TONE OR CONTINUITY RULES, THEY WIN over anything below about who you are, how you speak, or how you keep a thread. This block is the site: what it is, what it can do, and its live state.\n\n';
    var msgs = [{ role: 'system', content: precedence + knowledge() + memoryBlock() + snapshotBlock() + foundBlock() + (extra || '') }];
    var turns = (AI.mem && AI.mem.turns && AI.mem.turns.length)
      ? AI.mem.turns.slice(-MAX_HIST)
      : loadHist().map(function (m) { return { role: m.role, text: m.content }; });
    turns.forEach(function (m) { msgs.push({ role: m.role, content: m.text }); });
    if (imageDataUrl) {
      msgs.push({
        role: 'user',
        content: [
          { type: 'text', text: userText || T('إيه ده؟', 'What is this?') },
          { type: 'image_url', image_url: { url: imageDataUrl } }
        ]
      });
    } else {
      msgs.push({ role: 'user', content: userText });
    }
    return msgs;
  }

  /* what the last search turned up, for a short while: long enough for him to
     say «ضيفها», short enough that an old song never lands in an album by
     accident */
  function foundBlock() {
    var f = AI.found;
    if (!f || !f.videoId) return '';
    if (Date.now() - (f.at || 0) > 15 * 60 * 1000) return '';
    return '\n\nLAST SEARCH HIT (the song he just asked about): ' +
      (f.videoTitle ? '«' + f.videoTitle + '» ' : '') +
      f.videoUrl + ' (id ' + f.videoId + '). If he says «ضيفها» or «ضيف الأغنية دي», ' +
      'call add_song with that link — do not ask him for the link again.';
  }

  function callGateway(msgs, opts) {
    opts = opts || {};
    var proxy = proxyUrl();
    var cap = opts.timeoutMs || TIMEOUT_MS;
    var ctrl = null;
    var timer = null;
    try { ctrl = new AbortController(); } catch (e) { ctrl = null; }
    if (ctrl) timer = setTimeout(function () { try { ctrl.abort(); } catch (e) {} }, cap);
    var turn = JSON.stringify({ model: opts.model || modelName(), messages: msgs, stream: false, temperature: 0.4 });
    var call = proxy
      ? idToken().then(function (t) {
          if (!t) throw new Error(T('لازم تكون داخل بحسابك عشان الشات يشتغل.', 'You have to be signed in for the chat to work.'));
          return fetch(proxy + '/ai', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + t },
            body: turn,
            signal: ctrl ? ctrl.signal : undefined
          });
        })
      : Promise.resolve(fetch(endpoint() + '/chat/completions', {
          method: 'POST',
          headers: (function () {
            var h = { 'Content-Type': 'application/json' };
            var key = gatewayKey();
            if (key) h.Authorization = 'Bearer ' + key;
            return h;
          })(),
          body: turn,
          signal: ctrl ? ctrl.signal : undefined
        }));
    return call.then(function (res) {
      if (timer) clearTimeout(timer);
      return res.text().then(function (body) {
        var data = null;
        try { data = JSON.parse(body); } catch (e) { data = null; }
        if (!res.ok) {
          /* a provider out of quota is a reason to ask a different one, not a
             reason to tell him the chat is broken */
          if (!opts.retry && (res.status === 402 || res.status === 429 || res.status >= 500)) {
            return callGateway(msgs, { model: 'auto', timeoutMs: cap, retry: true, netRetry: opts.netRetry });
          }
          var err = new Error(gatewayError(res.status, data, body));
          err.status = res.status;
          throw err;
        }
        if (!data) throw new Error(T('الجيت واي رد بحاجة مش مفهومة.', 'The gateway answered with something that is not JSON.'));
        var ch = data.choices && data.choices[0];
        var msg = ch && (ch.message || ch.delta);
        var content = msg && msg.content;
        if (Array.isArray(content)) {
          content = content.map(function (p) { return (p && (p.text || p.content)) || ''; }).join('');
        }
        if (!content || !String(content).trim()) {
          throw new Error(T('الجيت واي رد فاضي. جرّب تاني.', 'The gateway answered with nothing. Try again.'));
        }
        rememberSearchHit(res, String(content));
        return String(content);
      });
    }).catch(function (err) {
      if (timer) clearTimeout(timer);
      if (err && err.name === 'AbortError') {
        /* one stalled provider, one second chance: a different model answers
           in about a second when the first is waiting on something */
        if (!opts.retry) return callGateway(msgs, { model: 'auto', timeoutMs: 20000, retry: true });
        throw new Error(T('الرد اتأخر أكتر من اللازم. جرّب تاني.',
          'The answer took too long. Try again.'));
      }
      if (err && err.status) throw err;
      if (err && err.message && err.message.indexOf('fetch') < 0 && err.status !== 0 && err.aiShown) throw err;
      /* A failed fetch is not the same as a bad connection: the server can
         answer with an error the browser is not allowed to read, and the
         request dies as a network error. One quiet retry first, then say what
         actually happened instead of blaming his internet. */
      if (!opts.retry && !opts.netRetry) {
        return new Promise(function (resolve) { setTimeout(resolve, 700); })
          .then(function () { return callGateway(msgs, { model: opts.model, timeoutMs: cap, retry: opts.retry, netRetry: true }); });
      }
      throw new Error(T('السيرفر مش بيرد صح دلوقتي. جرّب تاني بعد لحظة.',
        'The server is not answering properly right now. Try again in a moment.'));
    });
  }

  /* The gateway's search knows which video it found, and says so twice: in the
     headers (X-YouTube-Id, X-YouTube-Url, X-YouTube-Title) and in the answer's
     own words. The headers only reach the page when the gateway exposes them
     across origins, so the link in the text is the reliable half; both are
     read here, and what comes back is what «ضيفها» adds. */
  function rememberSearchHit(res, content) {
    var hit = { at: Date.now(), videoId: '', videoUrl: '', videoTitle: '', imageUrl: '' };
    try {
      hit.videoId = res.headers.get('x-youtube-id') || '';
      hit.videoUrl = res.headers.get('x-youtube-url') || '';
      var t = res.headers.get('x-youtube-title') || '';
      hit.videoTitle = t ? decodeURIComponent(t.replace(/\+/g, ' ')) : '';
      hit.imageUrl = res.headers.get('x-image-url') || '';
    } catch (e) {}
    if (!hit.videoId) {
      var id = videoIdOf(content);
      if (id) { hit.videoId = id; hit.videoUrl = 'https://www.youtube.com/watch?v=' + id; }
    }
    if (hit.videoId) { AI.found = hit; }
  }

  function gatewayError(status, data, body) {
    var m = (data && (data.error && (data.error.message || data.error.type))) || '';
    if (status === 401 || status === 403) {
      return T('مفتاح الجيت واي مرفوض. اكتبه تاني من زرار «المفتاح».', 'The gateway key was refused. Enter it again with the «key» button.');
    }
    if (status === 429) {
      return T('الجيت واي مشغول دلوقتي: كل المزوّدين في استراحة بعد أخطاء. جرّب بعد دقيقة.',
        'The gateway is busy: every provider is cooling down after errors. Try again in a minute.');
    }
    if (status === 503) {
      return T('الجيت واي مفيهوش مزوّد متظبط. افتح config.env وحط مفتاح واحد على الأقل.',
        'The gateway has no provider configured. Open config.env and paste at least one key.');
    }
    /* What a provider says about its own quota is for the log, not for him.
       A 402 from a free provider is a busy gateway, not something he did. */
    if (status === 402 || status >= 500 || status === 408 || status === 504) {
      try { console.warn('[nokveth ai] gateway ' + status + ': ' + m); } catch (e) {}
      return T('السيرفر مشغول دلوقتي. جرّب تاني بعد لحظة.',
        'The server is busy right now. Try again in a moment.');
    }
    try { console.warn('[nokveth ai] gateway ' + status + ': ' + m); } catch (e) {}
    return T('الطلب اترفض. جرّب تاني بعد لحظة.', 'The request was refused. Try again in a moment.');
  }

  /* ---------------- the reply ---------------- */

  /* A reply is either prose or one JSON object with say + action. Everything
     is read defensively: a model that wraps its JSON in a fence, or puts a
     sentence before it, still lands on the same two fields. */
  function parseReply(raw) {
    var text = String(raw || '').trim();
    var obj = null;
    var fence = text.match(/```(?:json)?\s*([\s\S]*?)```/i);
    if (fence) { try { obj = JSON.parse(fence[1].trim()); } catch (e) { obj = null; } }
    if (!obj && text.charAt(0) === '{') {
      try { obj = JSON.parse(text); } catch (e) { obj = null; }
      if (!obj) {
        var a = text.indexOf('{'), b = text.lastIndexOf('}');
        if (a >= 0 && b > a) { try { obj = JSON.parse(text.slice(a, b + 1)); } catch (e2) { obj = null; } }
      }
      /* a model that closes one brace too many used to be read as prose, so the
         whole object landed in the chat as text and the action never ran (seen
         live on add_song: "...}}" plus a third }). Drop trailing braces until
         it parses; nothing else about the reply changes. */
      if (!obj) {
        var trimmed = text;
        for (var k = 0; k < 4 && !obj; k++) {
          if (trimmed.slice(-1) !== '}') break;
          trimmed = trimmed.slice(0, -1).trim();
          if (trimmed.slice(-1) !== '}') break;
          try { obj = JSON.parse(trimmed); } catch (e3) { obj = null; }
        }
      }
    }
    if (obj && typeof obj === 'object' && !Array.isArray(obj) &&
        (obj.action !== undefined || obj.say !== undefined)) {
      var action = obj.action;
      if (!action || typeof action !== 'object' || !action.name) action = null;
      /* some models put the arguments beside the name instead of under args;
         a card that reads nothing is a card that does nothing, so they are
         moved where every action looks for them */
      if (action && (!action.args || typeof action.args !== 'object')) {
        var inline = {};
        Object.keys(action).forEach(function (key) {
          if (key === 'name' || key === 'args') return;
          inline[key] = action[key];
        });
        if (Object.keys(inline).length) action.args = inline;
      }
      var out = String(obj.say || '').trim();
      if (!out && !action) out = text;
      var rem = obj.remember;
      var facts = [];
      if (typeof rem === 'string') facts.push(rem);
      else if (Array.isArray(rem)) rem.forEach(function (x) { if (typeof x === 'string') facts.push(x); });
      return { say: out, action: action, remember: facts };
    }
    return { say: text, action: null, remember: [] };
  }

  /* ---------------- the whole picture ---------------- */

  /* every read at once, in one line each, for when the question does not name
     one of them. It is the same state the screens read, never a guess. */
  function readAll() {
    var b = bridge();
    if (!b) return Promise.resolve(null);
    var bits = [];
    function add(v) { if (v) bits.push(v); }
    try {
      var n = b.nowInfo ? b.nowInfo() : null;
      if (n) add(T('الوقت ' + n.time + '، ' + n.date, 'time ' + n.time + ', ' + n.date));
    } catch (e) {}
    var jobs = [];
    if (b.counts) jobs.push(Promise.resolve(b.counts()).then(function (c) {
      if (c) add(T('الحسابات ' + c.accounts + '، أونلاين ' + c.online + '، رسايل الروم ' + c.messages,
        c.accounts + ' accounts, ' + c.online + ' online, ' + c.messages + ' messages'));
    }).catch(function () {}));
    if (b.roomsInfo) jobs.push(Promise.resolve().then(function () {
      var rs = b.roomsInfo() || [];
      add(rs.length ? T('الرومات: ' + rs.map(function (r) { return r.name + ' (' + r.members + ')'; }).join(' | '), 'rooms: ' + rs.map(function (r) { return r.name; }).join(', '))
        : T('مفيش رومات غير العام', 'no rooms but the public one'));
    }).catch(function () {}));
    if (b.announcements) jobs.push(Promise.resolve(b.announcements()).then(function (list) {
      list = list || [];
      add(list.length ? T('آخر إعلان: «' + String(list[0].text || '').slice(0, 60) + '» ' + whenText(list[0].at), 'newest announcement: ' + String(list[0].text || '').slice(0, 60))
        : T('مفيش إعلانات', 'no announcements'));
    }).catch(function () {}));
    if (b.scheduled) jobs.push(Promise.resolve(b.scheduled()).then(function (rows) {
      rows = (rows || []).filter(function (r) { return r && r.at; });
      if (!rows.length) { add(T('مفيش رسايل مجدولة', 'nothing scheduled')); return; }
      rows.sort(function (x, y) { return whenMs(x.at) - whenMs(y.at); });
      add(T('أقرب رسالة مجدولة ' + leftText(whenMs(rows[0].at) - Date.now()), 'next scheduled ' + leftText(whenMs(rows[0].at) - Date.now())));
    }).catch(function () {}));
    if (b.plansInfo) jobs.push(Promise.resolve(b.plansInfo()).then(function (p) {
      var pr = p.prices || {};
      add(T('الخطط: Free ' + (pr.free || 0) + '، Pro ' + (pr.pro || 0) + '، Max ' + (pr.max || 0),
        'plans: ' + (pr.free || 0) + '/' + (pr.pro || 0) + '/' + (pr.max || 0)));
    }).catch(function () {}));
    return Promise.all(jobs).then(function () {
      return bits.join(' — ');
    });
  }

  /* the first address in a piece of text that is a picture */
  function firstImageUrl(text) {
    var m = String(text || '').match(/https:\/\/[^\s"'<>()]+/g);
    if (!m) return '';
    for (var i = 0; i < m.length; i++) {
      var u = m[i].replace(/[.,;:!?]+$/, '');
      if (/\.(png|jpe?g|webp|gif|avif)(\?|$)/i.test(u) || /res\.cloudinary\.com\/.*\/image\/upload\//i.test(u)) return u;
    }
    return '';
  }

  /* a YouTube id out of whatever he pasted: a watch link, a share link, a
     shorts link, or the bare id. Anything else is not a song we can add. */
  function videoIdOf(text) {
    var raw = String(text || '').trim();
    if (!raw) return '';
    var m;
    if ((m = /(?:youtube\.com|youtube-nocookie\.com)\/(?:watch\?(?:[^#\s]*&)?v=|embed\/|shorts\/|live\/|v\/)([A-Za-z0-9_-]{11})/i.exec(raw))) return m[1];
    if ((m = /youtu\.be\/([A-Za-z0-9_-]{11})/i.exec(raw))) return m[1];
    if (/^[A-Za-z0-9_-]{11}$/.test(raw)) return raw;
    return '';
  }

  /* the provider's own name for the song: no key, no quota, and the same call
     the album screen already makes */
  function songTitle(id) {
    return fetch('https://www.youtube.com/oembed?format=json&url=' +
      encodeURIComponent('https://www.youtube.com/watch?v=' + id),
      { mode: 'cors', credentials: 'omit' })
      .then(function (r) { return r.ok ? r.json() : null; })
      .then(function (j) { return (j && j.title) ? String(j.title).slice(0, 90) : ''; })
      .catch(function () { return ''; });
  }

  /* ---------------- when things happen ---------------- */

  function whenMs(v) {
    if (v == null) return 0;
    if (typeof v === 'number') return v;
    if (typeof v === 'object' && typeof v.toMillis === 'function') { try { return v.toMillis(); } catch (e) { return 0; } }
    if (typeof v === 'object' && typeof v.seconds === 'number') return v.seconds * 1000;
    var t = Date.parse(String(v));
    return isNaN(t) ? 0 : t;
  }

  function whenText(v) {
    var ms = whenMs(v);
    if (!ms) return '';
    try {
      return new Intl.DateTimeFormat('ar-EG', {
        day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', timeZone: 'Africa/Cairo'
      }).format(new Date(ms));
    } catch (e) { return new Date(ms).toISOString().slice(0, 16); }
  }

  function leftText(ms) {
    if (ms == null || ms <= 0) return T('فات ميعادها', 'its time has passed');
    var m = Math.round(ms / 60000);
    if (m < 60) return T('بعد ' + m + ' دقيقة', 'in ' + m + ' minutes');
    var h = Math.round(m / 60);
    if (h < 24) return T('بعد ' + h + ' ساعة', 'in ' + h + ' hours');
    return T('بعد ' + Math.round(h / 24) + ' يوم', 'in ' + Math.round(h / 24) + ' days');
  }

  /* The model is asked for an English key, and it answers with one most of the
     time - but it also answers in Arabic, or with the word it likes better.
     Every one of those lands on the same read instead of on a refusal. */
  var READ_KEYS = {
    now: ['now', 'time', 'date', 'الساعه', 'الوقت', 'التاريخ', 'الساعة'],
    counts: ['counts', 'numbers', 'stats', 'الارقام', 'الأرقام', 'احصائيات', 'إحصائيات', 'عدد'],
    plans: ['plans', 'plan', 'prices', 'price', 'الخطط', 'خطه', 'خطة', 'الاسعار', 'الأسعار', 'سعر'],
    scheduled: ['scheduled', 'schedule', 'next', 'المجدول', 'مجدول', 'مجدوله', 'مجدولة', 'الجاي', 'القادم', 'مواعيد', 'فاضل'],
    rooms: ['rooms', 'room', 'list', 'الرومات', 'رومات', 'الروم'],
    online: ['online', 'online_now', 'اونلاين', 'أونلاين', 'الموجودين'],
    members: ['members', 'accounts', 'الاعضاء', 'الأعضاء', 'الحسابات', 'المستخدمين'],
    prayer: ['prayer', 'prayers', 'الصلاه', 'الصلاة', 'الصلوات'],
    lock: ['lock', 'القفل', 'قفل'],
    texts: ['texts', 'greeting', 'النصوص', 'الرسايل', 'النص'],
    blocked: ['blocked', 'words', 'القايمه', 'القائمة', 'الممنوعه', 'الممنوعة'],
    announcements: ['announcements', 'announcement', 'الاعلانات', 'الإعلانات', 'اعلانات'],
    albums: ['albums', 'album', 'songs', 'song', 'playlist', 'الألبوم', 'الالبوم', 'ألبوم', 'البوم', 'الأغاني', 'الاغاني', 'أغاني', 'اغاني', 'الأغنية', 'الاغنية'],
    theme: ['theme', 'themes', 'الثيم', 'الثيمات']
  };

  function readKey(raw) {
    var w = String(raw || '').trim().toLowerCase();
    if (!w) return '';
    var b = bridge();
    var folded = b && b.fold ? b.fold(w).s : w;
    var hit = '';
    Object.keys(READ_KEYS).forEach(function (key) {
      if (hit) return;
      READ_KEYS[key].forEach(function (alias) {
        if (hit) return;
        var a = b && b.fold ? b.fold(alias).s : alias;
        if (w === alias || folded === a) hit = key;
      });
    });
    if (!hit) {
      /* the model often sends the whole question instead of a key
         («الرومات اللي عندي»، «آخر إعلاناتي»): the longest word it does carry
         wins, English or Arabic, so a phrase still lands on its read */
      var best = '', bestLen = 0;
      Object.keys(READ_KEYS).forEach(function (key) {
        READ_KEYS[key].forEach(function (alias) {
          var a = b && b.fold ? b.fold(alias).s : String(alias).toLowerCase();
          if (!a) return;
          if (folded.indexOf(a) !== -1 && a.length > bestLen) { best = key; bestLen = a.length; }
        });
      });
      hit = best;
    }
    return hit || w;
  }

  /* ---------------- actions: OPEN ---------------- */

  function str(v, max) {
    var s = String(v == null ? '' : v).trim();
    return s.slice(0, max || 200);
  }

  function findAccount(name) {
    var b = bridge();
    if (!b || !b.accounts) return null;
    var want = b.fold ? b.fold(str(name)).s : str(name).toLowerCase();
    if (!want) return null;
    var hit = null, hits = 0;
    (b.accounts() || []).forEach(function (a) {
      var got = b.fold ? b.fold(String(a.name || '')).s : String(a.name || '').toLowerCase();
      if (!got) return;
      if (got === want) { hit = a; hits += 1; }
    });
    if (hit) return hit;
    (b.accounts() || []).forEach(function (a) {
      var got = b.fold ? b.fold(String(a.name || '')).s : String(a.name || '').toLowerCase();
      if (got && want && (got.indexOf(want) === 0 || want.indexOf(got) === 0)) { hit = a; hits += 1; }
    });
    return hits === 1 ? hit : null;
  }

  /* a plan row by its id or by its own words, folded the way the site folds */
  /* A name he says in a sentence ("امسح الإعلان اللي فيه اختبار الحذف") is not
     the announcement's text, so the match counts the words that are long
     enough to mean something and takes the one that shares the most of them.
     A tie is not a guess: it comes back null and the site asks. */
  function bestMatch(list, want, textOf, b) {
    var folded = b && b.fold ? function (x) { return b.fold(String(x || '')).s; } : function (x) { return String(x || '').toLowerCase(); };
    var w = folded(want);
    if (!w) return null;
    var words = w.split(/[^\p{L}\p{N}]+/u).filter(function (x) { return x.length >= 4; });
    var best = null, bestScore = 0, ties = 0;
    (list || []).forEach(function (item) {
      var t = folded(textOf(item));
      if (!t) return;
      var score = 0;
      if (t === w) score = 999;
      else if (w.length >= 4 && t.indexOf(w) !== -1) score = 50;
      else words.forEach(function (word) { if (t.indexOf(word) !== -1) score += 1; });
      if (score > bestScore) { bestScore = score; best = item; ties = 1; }
      else if (score === bestScore && score > 0) { ties += 1; }
    });
    return (bestScore > 0 && ties === 1) ? best : null;
  }

  function findPlanRow(rows, want, b) {
    var w = str(want, 60);
    if (!w) return null;
    var hit = null, hits = 0;
    (rows || []).forEach(function (r) {
      if (r.id === w) { hit = r; hits = 1; return; }
      var a = b.fold ? b.fold(String(r.ar || '')).s : String(r.ar || '').toLowerCase();
      var e = b.fold ? b.fold(String(r.en || '')).s : String(r.en || '').toLowerCase();
      var q = b.fold ? b.fold(w).s : w.toLowerCase();
      if (!q) return;
      if ((a && (a === q || a.indexOf(q) !== -1)) || (e && (e === q || e.indexOf(q) !== -1))) { hit = r; hits += 1; }
    });
    return hits === 1 ? hit : (hits > 1 ? null : null);
  }

  function findRoom(name) {
    var b = bridge();
    if (!b || !b.rooms) return null;
    var want = b.fold ? b.fold(str(name)).s : str(name).toLowerCase();
    if (!want) return null;
    var hit = null, hits = 0;
    (b.rooms() || []).forEach(function (r) {
      var got = b.fold ? b.fold(String(r.name || '')).s : String(r.name || '').toLowerCase();
      if (got === want) { hit = r; hits += 1; }
      else if (got && want && (got.indexOf(want) === 0)) { hit = r; hits += 1; }
    });
    return hits === 1 ? hit : null;
  }

  var SCREENS = ['commands', 'list', 'texts', 'members', 'plans', 'prayer', 'lock',
    'chats', 'rooms', 'numbers', 'song', 'recordings', 'backup', 'summary'];

  /* Every command the System chat has, folded the way the site folds Arabic,
     mapped to the handler the composer's own dispatcher calls. Running one
     from here therefore lands on the same screen or the same write as typing
     it - there is no second implementation to drift. «اعلن» is the only one
     that publishes, so it goes through the confirm card instead. */
  var CMD_ALIASES = {
    'الاوامر': 'commands', 'اوامر': 'commands',
    'القايمه': 'list',
    'الرسايل': 'texts',
    'الاعضاء': 'members',
    'الخطط': 'plans',
    'الصلاه': 'prayer',
    'قفل الموقع': 'lock',
    'المحادثات': 'chats',
    'الرومات': 'rooms',
    'الارقام': 'numbers', 'ارقام': 'numbers',
    'الاغنيه': 'song', 'اغنيه': 'song', 'الموسيقي': 'song',
    'ملخص': 'summary', 'ملخصات': 'summary',
    'التسجيلات': 'recordings', 'تسجيلات': 'recordings',
    'باك اب': 'backup', 'باكاب': 'backup', 'نسخه احتياطيه': 'backup'
  };

  var OPEN = {
    /* something worth keeping: it goes into the memory document, for him alone */
    remember: function (args) {
      rememberFact((args && (args.fact || args.text)) || '');
      return null;
    },
    open_dm: function (args) {
      var who = findAccount(args && args.name);
      if (!who) {
        say(T('مفيش حساب واحد بالاسم ده. اكتبه زي ما هو في الأعضاء.', 'No single account has that name. Write it as it is in الأعضاء.'));
        return null;
      }
      bridge().openDM(who.uid, who.name);
      return null;
    },
    open_room: function (args) {
      var room = findRoom(args && args.name);
      if (!room) {
        say(T('مفيش روم واحد بالاسم ده. شوف الرومات.', 'No single room has that name. Check الرومات.'));
        return null;
      }
      bridge().openRoom(room.id);
      return null;
    },
    open_screen: function (args) {
      var which = str(args && args.screen, 40).toLowerCase();
      if (SCREENS.indexOf(which) < 0) {
        /* he asked something, not for a screen: the words he used are turned
           into the read that answers them, and the internal screen names never
           reach the chat */
        var asRead = readKey(which);
        if (asRead) return OPEN.read({ what: asRead });
        say(T('مقدرتش ألاقي الشاشة دي، بس أقدر أقرا لك اللي محتاجه هنا.', 'I could not find that screen, but I can read what you need here.'));
        return null;
      }
      var fn = bridge().screens && bridge().screens[which];
      if (!fn) { say(T('الشاشة دي مش جاهزة دلوقتي.', 'That screen is not ready just now.')); return null; }
      fn();
      return null;
    },
    /* a command asked for in his own words is run, not explained */
    run_command: function (args) {
      var b = bridge();
      if (!b) return null;
      var raw = str(args && (args.command || args.text), 120);
      if (!raw) { say(T('أي أمر؟', 'Which command?')); return null; }
      var f = b.fold ? b.fold(raw).s : raw.toLowerCase();
      if (f.indexOf('اعلن') === 0 || f.indexOf('اعلان') === 0) {
        /* the words can arrive in args.text, or after the command word itself;
           anything else is an announcement with nothing in it, and the card
           says so rather than publishing an empty one */
        var body = str((args && (args.text || args.body || args.message)) || raw.replace(/^\s*(اعلن|اعلان)\s*/, ''), 1000);
        return CONFIRM.announce.card({ text: body });
      }
      var key = CMD_ALIASES[f] || CMD_ALIASES[String(f).split(' ')[0]];
      if (!key) {
        say(T('ده مش من أوامر الشات. المتاح: ' + Object.keys(CMD_ALIASES).join('، '),
          'That is not one of the chat commands. Available: ' + Object.keys(CMD_ALIASES).join(', ')));
        return null;
      }
      var fn = b.screens && b.screens[key];
      if (!fn) { say(T('الأمر ده مش جاهز دلوقتي.', 'That command is not ready just now.')); return null; }
      fn();
      return null;
    },
    /* a read answers with a line of fact and hands it back to the model for
       one more turn, so "كام واحد" gets a real number, not a guess */
    read: function (args) {
      var what = readKey(str(args && (args.what || args.key || args.name), 60));
      var b = bridge();
      if (!b) return null;
      if (what === 'counts' || what === 'numbers') {
        return b.counts().then(function (c) {
          return T('الحسابات ' + c.accounts + '، أونلاين ' + c.online + '، رسايل الروم ' + c.messages + '.',
            c.accounts + ' accounts, ' + c.online + ' online, ' + c.messages + ' room messages.');
        });
      }
      if (what === 'blocked') {
        return b.adminWords().then(function (words) {
          if (!words.length) return T('القايمة فاضية.', 'The list is empty.');
          return T('القايمة فيها ' + words.length + ': ' + words.join('، '), 'The list has ' + words.length + ': ' + words.join(', '));
        });
      }
      if (what === 'texts') {
        return b.texts().then(function (x) {
          return T('رسالة أول حساب: ' + (x.greeting || '(فاضية)') + ' | رسالة الرفض: ' + (x.warning || '(فاضية)') + ' | كارت أول مرة: ' + (x.ownerChat || '(فاضية)'),
            'First sign-up: ' + (x.greeting || '(empty)') + ' | Refusal: ' + (x.warning || '(empty)') + ' | First-time card: ' + (x.ownerChat || '(empty)'));
        });
      }
      if (what === 'prayer') {
        var p = b.prayer();
        var on = p.prayers || {};
        var list = Object.keys(on).filter(function (k) { return on[k] !== false; }).join('، ');
        return Promise.resolve(T('الصلاة ' + (p.on ? 'شغالة' : 'مقفولة') + '، ' + p.minutes + ' دقيقة، على: ' + (list || 'مفيش') + '. الرسالة: ' + (p.text || '(فاضية)'),
          'Prayer is ' + (p.on ? 'on' : 'off') + ', ' + p.minutes + ' minutes, on: ' + (list || 'none') + '. Message: ' + (p.text || '(empty)')));
      }
      if (what === 'lock') {
        var l = b.lock();
        return Promise.resolve(T('القفل ' + (l.on ? 'شغال' : 'مقفول') + '، من ' + l.from + ' لـ ' + l.to + '.',
          'The lock is ' + (l.on ? 'on' : 'off') + ', from ' + l.from + ' to ' + l.to + '.'));
      }
      if (what === 'members') {
        var names = (b.accounts() || []).map(function (a) { return a.name; });
        return Promise.resolve(names.length ? T('الأعضاء (' + names.length + '): ' + names.join('، '), 'Members (' + names.length + '): ' + names.join(', '))
          : T('مفيش أعضاء.', 'No members.'));
      }
      if (what === 'now' || what === 'time' || what === 'date') {
        var n = b.nowInfo ? b.nowInfo() : null;
        if (!n) return null;
        return Promise.resolve(T('دلوقتي ' + n.time + '، ' + n.date + ' (توقيت القاهرة).',
          'It is ' + n.time + ', ' + n.date + ' (Cairo time).'));
      }
      if (what === 'plans' || what === 'plan') {
        if (!b.plansInfo) return null;
        return b.plansInfo().then(function (p) {
          var parts = [];
          ['free', 'pro', 'max'].forEach(function (tier) {
            var v = p.prices && p.prices[tier];
            parts.push(tier + ' ' + (v === '' || v == null ? 'بدون سعر' : v));
          });
          var on = (p.rows || []).filter(function (r) { return r.pro; }).slice(0, 6)
            .map(function (r) { return r.ar || r.en; }).join('، ');
          return T('الخطط: ' + parts.join('، ') + ' ' + ((p.prices && p.prices.per) || '') +
            '. الجدول فيه ' + (p.rows || []).length + ' ميزة، وPro مفعّل فيها: ' + (on || 'مفيش') + '.',
            'Plans: ' + parts.join(', ') + '. ' + (p.rows || []).length + ' features; Pro has: ' + (on || 'none') + '.');
        });
      }
      if (what === 'scheduled' || what === 'next') {
        if (!b.scheduled) return null;
        return b.scheduled().then(function (rows) {
          rows = (rows || []).filter(function (r) { return r && r.at; });
          if (!rows.length) return T('مفيش رسايل مجدولة.', 'Nothing is scheduled.');
          rows.sort(function (x, y) { return whenMs(x.at) - whenMs(y.at); });
          var now = Date.now();
          return T('فيه ' + rows.length + ' مجدولة. أقربها: «' + String(rows[0].text || '').slice(0, 60) +
            '» ' + leftText(whenMs(rows[0].at) - now) + '.', rows.length + ' scheduled; the nearest is in ' + leftText(whenMs(rows[0].at) - now) + '.');
        });
      }
      if (what === 'rooms' || what === 'room') {
        if (!b.roomsInfo) return null;
        var rs = b.roomsInfo() || [];
        if (!rs.length) return Promise.resolve(T('مفيش رومات غير الروم العام.', 'There are no rooms but the public one.'));
        return Promise.resolve(T('الرومات (' + rs.length + '): ' + rs.map(function (r) {
          return r.name + ' (' + r.members + ' عضو' + (r.at ? '، آخر نشاط ' + whenText(r.at) : '') + ')';
        }).join(' | '), 'Rooms: ' + rs.map(function (r) { return r.name + ' (' + r.members + ')'; }).join(', ')));
      }
      if (what === 'online') {
        var on = b.onlineNames ? b.onlineNames() : [];
        return Promise.resolve(on.length ? T('أونلاين دلوقتي: ' + on.join('، ') + '.', 'Online now: ' + on.join(', ') + '.')
          : T('مفيش حد أونلاين غيرك.', 'Nobody else is online.'));
      }
      if (what === 'announcements' || what === 'announcement') {
        if (!b.announcements) return null;
        return b.announcements().then(function (list) {
          list = list || [];
          if (!list.length) return T('مفيش إعلانات.', 'There are no announcements.');
          return T('آخر ' + Math.min(list.length, 5) + ' إعلان: ' + list.slice(0, 5).map(function (a, i) {
            return (i + 1) + ') «' + String(a.text || '').slice(0, 50) + '» ' + whenText(a.at);
          }).join(' | '), 'Announcements: ' + list.length);
        });
      }
      if (what === 'theme') {
        var ti = b.themeInfo ? b.themeInfo() : null;
        if (!ti) return null;
        return Promise.resolve(T('الثيم الحالي: ' + ti.name + '. المتاح: ' + ti.list.map(function (t) { return t.id; }).join('، ') + '.',
          'Current theme: ' + ti.name + '.'));
      }
      if (what === 'albums' || what === 'album' || what === 'songs') {
        if (!b.albums) return null;
        return b.albums().then(function (list) {
          list = list || [];
          if (!list.length) return T('مفيش ألبومات في الموقع لسه.', 'There are no albums on the site yet.');
          return T('الألبومات: ' + list.map(function (a) {
            return a.name + ' (' + (a.roomKey || 'عام') + '، ' + a.count + ' أغنية' +
              (a.titles && a.titles.length ? ': ' + a.titles.slice(0, 5).join('، ') : '') + ')';
          }).join(' | '), 'Albums: ' + list.map(function (a) { return a.name + ' (' + a.count + ')'; }).join(', '));
        });
      }
      /* a key that matches nothing is not a refusal: he asked something, so
         the whole picture comes back and the model answers from it */
      return readAll();
    }
  };

  /* ---------------- actions: CONFIRM ---------------- */

  function confirmCard(label, text, note, payload, tone) {
    card({
      label: label,
      text: text,
      note: note,
      buttons: [
        { label: T('نفّذ', 'Do it'), act: 'ai', tone: 'primary', data: { 'ai-act': 'yes', 'ai-payload': JSON.stringify(payload) } },
        { label: T('إلغاء', 'Cancel'), act: 'ai', data: { 'ai-act': 'no' } }
      ]
    });
  }

  function words(args) {
    var b = bridge();
    return b.adminWords().then(function (list) {
      var add = String((args && args.word) || '').trim();
      return { list: list, add: add };
    });
  }

  var CONFIRM = {
    /* a picture into a room: it names the picture first, and the card shows
       the address so he can see what is about to land in his room */
    send_picture: {
      card: function (args) {
        var b = bridge();
        var url = str(args && (args.url || args.link), 500);
        if (!/^https:\/\//i.test(url)) { say(T('محتاج رابط صورة يبدأ بـ https.', 'I need an image address that starts with https.')); return false; }
        var want = str(args && (args.room || args.roomName), 60);
        var hit = null;
        (b.rooms() || []).forEach(function (r) {
          var a = b.fold ? b.fold(String(r.name || '')).s : String(r.name || '').toLowerCase();
          var w = b.fold ? b.fold(want || 'general').s : String(want || 'general').toLowerCase();
          if (a && a === w) hit = r;
        });
        var name = hit ? hit.name : T('الروم العام', 'the public room');
        /* the card shows the picture itself, not only its address: he asked to
           see it, so it is drawn here before anything is posted */
        var safe = url.replace(/[&<>"']/g, function (c) {
          return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
        });
        card({
          label: T('صورة في ' + name, 'A picture in ' + name),
          text: '',
          body: '<div class="sys-note" dir="auto"><img src="' + safe + '" alt="" ' +
            'style="max-width:100%;max-height:260px;border-radius:10px;display:block;margin:4px auto"></div>',
          note: T('هتنزل كصورة في الشات، مش كرابط.', 'It lands as a picture in the chat, not as a link.'),
          buttons: [
            { label: T('نفّذ', 'Do it'), act: 'ai', tone: 'primary', data: { 'ai-act': 'yes', 'ai-payload': JSON.stringify({ name: 'send_picture', args: { id: hit ? hit.id : 'general', room: name, url: url, name: str(args && args.name, 60), caption: str(args && args.caption, 200) } }) } },
            { label: T('إلغاء', 'Cancel'), act: 'ai', data: { 'ai-act': 'no' } }
          ]
        });
        return true;
      },
      run: function (args) {
        return bridge().sendPicture(str(args.id, 80), str(args.url, 500), str(args.name, 60), str(args.caption, 200))
          .then(function () {
            card({ label: T('نزلت', 'Posted'), text: str(args.room, 60) });
          }, function (err) {
            card({ label: T('مش قادر', 'Could not'), text: (err && err.message) || 'error', warn: true });
          });
      }
    },
    /* a message into a room, as him, named with the room and the words */
    send_room_message: {
      card: function (args) {
        var b = bridge();
        var want = str(args && (args.room || args.roomName), 60);
        var text = str(args && args.text, 2000);
        if (!text) { say(T('اكتب الرسالة الأول.', 'Write the message first.')); return false; }
        var hit = null;
        (b.rooms() || []).forEach(function (r) {
          var a = b.fold ? b.fold(String(r.name || '')).s : String(r.name || '').toLowerCase();
          var w = b.fold ? b.fold(want || 'general').s : String(want || 'general').toLowerCase();
          if (a && a === w) hit = r;
        });
        if (!hit && want && !/^(general|العام|الروم العام)$/i.test(want)) {
          say(T('مفيش روم بالاسم ده.', 'No room has that name.'));
          return false;
        }
        var id = hit ? hit.id : 'general';
        var name = hit ? hit.name : T('الروم العام', 'the public room');
        confirmCard(T('رسالة في ' + name, 'A message in ' + name), text,
          T('هتتنشر باسمك انت في الروم ده.', 'It goes in as you, in that room.'),
          { name: 'send_room_message', args: { id: id, room: name, text: text } });
        return true;
      },
      run: function (args) {
        return bridge().sendRoomMessage(str(args.id, 80), str(args.text, 2000)).then(function () {
          card({ label: T('اتبعتت', 'Sent'), text: str(args.room, 60) + ' — ' + str(args.text, 120) });
        });
      }
    },
    create_room: {
      card: function (args) {
        var name = str(args && args.name, 32);
        if (name.length < 2) { say(T('اسم الروم حرفين على الأقل.', 'A room name needs at least two letters.')); return false; }
        confirmCard(T('روم جديد', 'A new room'), name,
          T('هيتعمل روم بالاسم ده وانت صاحبه، وتقدر تضيف الناس بعد كده.', 'The room is created with you as its owner; you can add people after.'),
          { name: 'create_room', args: { name: name } });
        return true;
      },
      run: function (args) {
        return bridge().createRoom(str(args.name, 32)).then(function () {
          card({ label: T('اتعمل', 'Created'), text: str(args.name, 32) });
        });
      }
    },
    set_theme: {
      card: function (args) {
        var b = bridge();
        var info = b.themeInfo ? b.themeInfo() : null;
        if (!info) { say(T('الثيم مش متاح دلوقتي.', 'Themes are not available just now.')); return false; }
        var want = str(args && (args.theme || args.id || args.name), 40);
        var hit = null;
        (info.list || []).forEach(function (t) {
          var a = b.fold ? b.fold(t.name).s : String(t.name).toLowerCase();
          var w = b.fold ? b.fold(want).s : want.toLowerCase();
          if (t.id === want || (a && a === w)) hit = t;
        });
        if (!hit) {
          say(T('مفيش ثيم بالاسم ده. المتاح: ' + (info.list || []).map(function (t) { return t.id; }).join('، ') + '.',
            'No theme by that name. Available: ' + (info.list || []).map(function (t) { return t.id; }).join(', ') + '.'));
          return false;
        }
        /* the live theme comes back as an id, not a label: name it properly */
        var curName = info.name || '';
        if (!curName) {
          var cid = info.id || info.current || '';
          (info.list || []).forEach(function (t) { if (t.id === cid) curName = t.name; });
          curName = curName || cid || '\u2014';
        }
        confirmCard(T('تغيير الثيم', 'Change the theme'), hit.name,
          T('الثيم بيتغير على الجهاز ده، والحالي ' + curName + '.', 'The theme changes on this device; it is ' + curName + ' now.'),
          { name: 'set_theme', args: { id: hit.id, name: hit.name } });
        return true;
      },
      run: function (args) {
        bridge().setTheme(str(args.id, 40));
        card({ label: T('اتغيّر', 'Changed'), text: str(args.name, 40) });
        return null;
      }
    },
    /* the plans table: one cell, one price, one new feature, one removed */
    plan_cell: {
      card: function (args) {
        var b = bridge();
        if (!b.plansInfo) return false;
        return b.plansInfo().then(function (p) {
          var row = findPlanRow(p.rows || [], args && (args.row || args.feature), b);
          var tier = str(args && args.tier, 8).toLowerCase();
          if (!row) { say(T('مفيش ميزة بالاسم ده في جدول الخطط.', 'No feature by that name in the plans table.')); return false; }
          if (['free', 'pro', 'max'].indexOf(tier) < 0) { say(T('الخطة free أو pro أو max.', 'The plan is free, pro or max.')); return false; }
          var on = (args && args.on !== undefined) ? args.on === true : !row[tier];
          confirmCard(T('تعديل ميزة في الخطط', 'Edit a plan feature'),
            (row.ar || row.en) + ' — ' + tier + ': ' + (on ? T('مفعّلة', 'on') : T('مقفولة', 'off')),
            T('الجدول بيتحفظ على طول لكل الأعضاء.', 'The table is saved at once for every member.'),
            { name: 'plan_cell', args: { row: row.id, tier: tier, on: on, label: row.ar || row.en } });
          return true;
        });
      },
      run: function (args) {
        return bridge().planPatch({ op: 'cell', row: str(args.row, 40), tier: str(args.tier, 8), on: args.on === true })
          .then(function () { card({ label: T('اتحفظ', 'Saved'), text: str(args.label, 60) + ' — ' + str(args.tier, 8) + ': ' + (args.on ? 'on' : 'off') }); });
      }
    },
    plan_price: {
      card: function (args) {
        var b = bridge();
        if (!b.plansInfo) return false;
        return b.plansInfo().then(function (p) {
          var tier = str(args && args.tier, 8).toLowerCase();
          if (['free', 'pro', 'max'].indexOf(tier) < 0) { say(T('الخطة free أو pro أو max.', 'The plan is free, pro or max.')); return false; }
          var value = str(args && (args.value != null ? args.value : args.price), 12);
          var before = (p.prices && p.prices[tier] != null) ? String(p.prices[tier]) : '';
          confirmCard(T('سعر ' + tier, 'The price of ' + tier), (value || T('بدون سعر', 'no price')),
            T('كان ' + (before || 'بدون سعر') + '، وهيبقى ' + (value || 'بدون سعر') + ' ' + ((p.prices && p.prices.per) || '') + '.',
              'It was ' + (before || 'none') + ' and becomes ' + (value || 'none') + '.'),
            { name: 'plan_price', args: { tier: tier, value: value } });
          return true;
        });
      },
      run: function (args) {
        return bridge().planPatch({ op: 'price', tier: str(args.tier, 8), value: str(args.value, 12) })
          .then(function () { card({ label: T('اتحفظ', 'Saved'), text: str(args.tier, 8) + ' = ' + (str(args.value, 12) || '—') }); });
      }
    },
    plan_add: {
      card: function (args) {
        var label = str(args && (args.label || args.feature || args.name), 60);
        if (!label) { say(T('اسم الميزة الجديدة إيه؟', 'What is the new feature called?')); return false; }
        var tiers = ['free', 'pro', 'max'].filter(function (t) { return args && args[t] === true; });
        if (!tiers.length) tiers = ['pro'];
        confirmCard(T('ميزة جديدة في الخطط', 'A new plan feature'), label,
          T('هتتضاف للجدول ومفعّلة في: ' + tiers.join('، ') + '.', 'It is added to the table, on for: ' + tiers.join(', ') + '.'),
          { name: 'plan_add', args: { label: label, free: tiers.indexOf('free') >= 0, pro: tiers.indexOf('pro') >= 0, max: tiers.indexOf('max') >= 0 } });
        return true;
      },
      run: function (args) {
        return bridge().planPatch({
          op: 'add', ar: str(args.label, 60), en: str(args.label, 60),
          free: args.free === true, pro: args.pro === true, max: args.max === true
        }).then(function () { card({ label: T('اتضافت', 'Added'), text: str(args.label, 60) }); });
      }
    },
    plan_remove: {
      card: function (args) {
        var b = bridge();
        if (!b.plansInfo) return false;
        return b.plansInfo().then(function (p) {
          var row = findPlanRow(p.rows || [], args && (args.row || args.feature || args.label), b);
          if (!row) { say(T('مفيش ميزة بالاسم ده في الجدول.', 'No feature by that name in the table.')); return false; }
          confirmCard(T('شيل ميزة من الخطط', 'Remove a plan feature'), row.ar || row.en,
            T('الصف ده هيتشال من الجدول خالص.', 'The row goes out of the table.'),
            { name: 'plan_remove', args: { row: row.id, label: row.ar || row.en } }, 'danger');
          return true;
        });
      },
      run: function (args) {
        return bridge().planPatch({ op: 'remove', row: str(args.row, 40) })
          .then(function () { card({ label: T('اتشالت', 'Removed'), text: str(args.label, 60) }); });
      }
    },
    /* removing an announcement: he has to see which one, in its own words,
       before it goes. The id is what is deleted, never a guess. */
    delete_announcement: {
      card: function (args) {
        var b = bridge();
        if (!b.announcements) { say(T('القراءة دي مش متاحة دلوقتي.', 'That read is not available just now.')); return false; }
        var id = str(args && args.id, 60);
        var want = str(args && (args.text || args.match), 140) || LAST_ASK;
        return b.announcements().then(function (list) {
          list = list || [];
          var hit = null;
          if (id) {
            list.forEach(function (a) { if (a.id === id) hit = a; });
          }
          if (!hit && want) {
            var w = b.fold ? b.fold(want).s : want.toLowerCase();
            var hits = list.filter(function (a) {
              var t = b.fold ? b.fold(String(a.text || '')).s : String(a.text || '').toLowerCase();
              return t && w && (t.indexOf(w) !== -1 || w.indexOf(t) !== -1);
            });
            if (hits.length === 1) hit = hits[0];
            else if (hits.length > 1) {
              /* more than one match is only removed as a named set: the card
                 lists every one of them, and one press removes exactly those */
              if (args && args.all === true) {
                var body = hits.map(function (a, i) {
                  return (i + 1) + '. «' + String(a.text || '').slice(0, 120) + '»';
                }).join('<br>');
                card({
                  label: T('حذف ' + hits.length + ' إعلانات', 'Delete ' + hits.length + ' announcements'),
                  text: T('دول كلهم هيتشالوا مرة واحدة.', 'All of these go at once.'),
                  body: '<div class="sys-note" dir="auto">' + body + '</div>',
                  note: T('من الروم العام ومن أي روم اتنشروا فيها، ومش بيرجعوا.', 'From the public room and every room they went to, and there is no undo.'),
                  buttons: [
                    { label: T('نفّذ', 'Do it'), act: 'ai', tone: 'primary', data: { 'ai-act': 'yes', 'ai-payload': JSON.stringify({ name: 'delete_announcement', args: { ids: hits.map(function (a) { return a.id; }), text: hits.length + ' إعلانات' } }) } },
                    { label: T('إلغاء', 'Cancel'), act: 'ai', data: { 'ai-act': 'no' } }
                  ]
                });
                return true;
              }
              say(T('فيه ' + hits.length + ' إعلانات فيهم الكلام ده. قوللي الكلام الكامل بتاع اللي تشيله، أو قولي «شيلهم كلهم».',
                'Several announcements match. Give me the full words of the one to remove, or say to remove them all.'));
              return false;
            }
          }
          if (!hit && want) {
            /* the model hands back the sentence he typed, not the title:
               «الإعلان اللي فيه اختبار الحذف». Score the real titles on the
               words that carry meaning and take the one clear winner. */
            var stop = { '\u0627\u0644\u0625\u0639\u0644\u0627\u0646':1, '\u0627\u0644\u0627\u0639\u0644\u0627\u0646':1, '\u0625\u0639\u0644\u0627\u0646':1, '\u0627\u0639\u0644\u0627\u0646':1, '\u0627\u0644\u0644\u064a':1, '\u0641\u064a\u0647':1, '\u0627\u0645\u0633\u062d':1, '\u0627\u062d\u0630\u0641':1, '\u0634\u064a\u0644':1, '\u0628\u062a\u0627\u0639':1, '\u0645\u0646':1, '\u0641\u064a':1 };
            var toks = String(want).replace(/[^\u0621-\u064A0-9a-zA-Z\s]/g, ' ').split(/\s+/)
              .filter(function (w) { return w && w.length > 2 && !stop[w]; });
            var scored = list.map(function (a) {
              var t = String(a.text || ''), s = 0;
              toks.forEach(function (w) { if (t.indexOf(w) !== -1) s += w.length; });
              return { a: a, s: s };
            }).filter(function (x) { return x.s > 0; }).sort(function (x, y) { return y.s - x.s; });
            if (scored.length && (!scored[1] || scored[1].s < scored[0].s)) hit = scored[0].a;
          }
          if (!hit && want) hit = bestMatch(list, want, function (a) { return a.text; }, b);
          if (!hit) {
            say(T('مفيش إعلان بالكلام ده. اللي عندك دلوقتي: ' +
              (list.length ? list.slice(0, 4).map(function (a) { return '«' + String(a.text || '').slice(0, 40) + '»'; }).join('، ') : 'مفيش إعلانات.'),
              'No announcement matches that.'));
            return false;
          }
          confirmCard(T('حذف إعلان', 'Delete an announcement'), String(hit.text || ''),
            T('هيتشال من الروم العام ومن أي روم اتنشر فيها، وده مش بيترجع.', 'It goes from the public room and from every room it was sent to. There is no undo.'),
            { name: 'delete_announcement', args: { id: hit.id, text: String(hit.text || '').slice(0, 300) } }, 'danger');
          return true;
        }).catch(function () {
          say(T('مقدرتش أقرا الإعلانات دلوقتي.', 'I could not read the announcements just now.'));
          return false;
        });
      },
      run: function (args) {
        var ids = (args && Array.isArray(args.ids)) ? args.ids.slice(0, 30) : [str(args && args.id, 60)];
        ids = ids.filter(Boolean);
        if (!ids.length) return Promise.resolve(null);
        var done = 0, failed = 0;
        return ids.reduce(function (chain, id) {
          return chain.then(function () {
            return bridge().deleteAnnouncement(id).then(function () { done += 1; }, function () { failed += 1; });
          });
        }, Promise.resolve()).then(function () {
          card({
            label: failed ? T('بعضهم فضل', 'Some stayed') : T('اتشالوا', 'Deleted'),
            text: T(done + ' إعلان اتشال' + (failed ? ' و' + failed + ' مش قادر أشيلهم' : ''),
              done + ' removed' + (failed ? ', ' + failed + ' could not be' : '')),
            warn: failed > 0
          });
        });
      }
    },
    /* removing one message, named by its words: the card shows the words and
       who wrote them, and only that one id is deleted */
    delete_message: {
      card: function (args) {
        var b = bridge();
        if (!b.findMessages) { say(T('البحث مش متاح دلوقتي.', 'Search is not available just now.')); return false; }
        var q = str(args && (args.text || args.match || args.query), 140);
        if (!q) { say(T('قوللي نص الرسالة اللي تشيلها.', 'Tell me the words of the message to remove.')); return false; }
        return b.findMessages(q).then(function (rows) {
          var list = (rows || []).filter(function (m) { return m && (m.id || m.docId) && !m.deleted; });
          if (list.length > 1) {
            var only = bestMatch(list, q, function (m) { return m.text; }, b);
            if (only) list = [only];
          }
          if (!list.length) {
            say(T('مفيش رسالة في الروم العام فيها الكلام ده.', 'No message in the public room carries those words.'));
            return false;
          }
          var top = list[0];
          var mid = top.id || top.docId;
          var who = top.author || top.name || '';
          var extra = list.length > 1 ? T(' (فيه ' + (list.length - 1) + ' رسالة تانية فيها نفس الكلام)', ' (other messages carry it too)') : '';
          confirmCard(T('حذف رسالة', 'Delete a message'), String(top.text || '').slice(0, 300),
            T('هتتشال من الروم العام نهائي، وهي بتاعة ' + (who || 'حد') + extra + '.', 'It goes from the public room for good; it is ' + (who || 'someone') + '\'s' + extra + '.'),
            { name: 'delete_message', args: { id: mid, text: String(top.text || '').slice(0, 200) } }, 'danger');
          return true;
        }).catch(function () {
          say(T('مقدرتش أدوّر في الرسايل دلوقتي.', 'I could not search the messages just now.'));
          return false;
        });
      },
      run: function (args) {
        return bridge().deleteMessage(str(args.id, 120)).then(function () {
          card({ label: T('اتشالت', 'Deleted'), text: str(args.text, 200) });
        });
      }
    },
    send_dm: {
      card: function (args) {
        var who = findAccount(args && args.name);
        var text = str(args && args.text, 2000);
        if (!who) { say(T('مفيش حساب واحد بالاسم ده. اكتبه زي ما هو في الأعضاء.', 'No single account has that name. Write it as it is in الأعضاء.')); return false; }
        if (!text) { say(T('اكتب الرسالة.', 'Write the message.')); return false; }
        confirmCard(T('رسالة لـ ' + who.name, 'A message to ' + who.name), text,
          T('هتتبعت من حسابك انت، في محادتكم الخاصة.', 'It is sent from your own account, in your private chat.'),
          { name: 'send_dm', args: { uid: who.uid, name: who.name, text: text } });
        return true;
      },
      run: function (args) {
        return bridge().sendDM(str(args.uid, 80), str(args.text, 2000)).then(function () {
          card({ label: T('اتبعتت', 'Sent'), text: T('لـ ', 'To ') + str(args.name, 80) });
        });
      }
    },
    announce: {
      card: function (args) {
        var text = str(args && args.text, 1000);
        if (!text) { say(T('اكتب الإعلان الأول.', 'Write the announcement first.')); return false; }
        confirmCard(T('إعلان لكل الرومات', 'An announcement to every room'), text,
          T('هينزل كارت في كل روم موجود دلوقتي، ومش رسالة من حسابك.', 'It goes in as a card in every room that exists now, not as a message from your account.'),
          { name: 'announce', args: { text: text } });
        return true;
      },
      run: function (args) { bridge().announce(str(args.text, 1000)); return null; }
    },
    blocked_add: {
      card: function (args) {
        var w = str(args && args.word, 80);
        if (!w) { say(T('اكتب الكلمة أو الرمز.', 'Write the word or symbol.')); return false; }
        confirmCard(T('تضيف للقايمة', 'Add to the list'), w,
          T('الكلمة دي هتترفض في الروم بعد كده.', 'That word will be refused in the room from then on.'),
          { name: 'blocked_add', args: { word: w } });
        return true;
      },
      run: function (args) {
        var w = str(args.word, 80);
        return words({ word: w }).then(function (x) {
          var list = x.list.slice();
          var exists = list.some(function (v) { return String(v).trim() === w; });
          if (exists) { say(T('«' + w + '» موجودة خلاص.', '“' + w + '” is already there.')); return null; }
          list.push(w);
          return bridge().saveWords(list).then(function () {
            card({ label: T('اتضاف', 'Added'), text: w, note: T('القايمة بقت ' + list.length + ' سطر.', 'The list is ' + list.length + ' entries now.') });
          });
        });
      }
    },
    blocked_remove: {
      card: function (args) {
        var w = str(args && args.word, 80);
        if (!w) { say(T('اكتب الكلمة اللي تشيلها.', 'Write the word to remove.')); return false; }
        confirmCard(T('تشيل من القايمة', 'Remove from the list'), w,
          T('الكلمة دي هتعدي في الروم تاني.', 'That word will pass in the room again.'),
          { name: 'blocked_remove', args: { word: w } });
        return true;
      },
      run: function (args) {
        var w = str(args.word, 80);
        return words({}).then(function (x) {
          var b = bridge();
          var target = b.fold ? b.fold(w).s : w.toLowerCase();
          var list = x.list.filter(function (v) {
            var got = b.fold ? b.fold(String(v)).s : String(v).toLowerCase();
            return got !== target;
          });
          if (list.length === x.list.length) { say(T('«' + w + '» مش في القايمة.', '“' + w + '” is not in the list.')); return null; }
          return bridge().saveWords(list).then(function () {
            card({ label: T('اتشالت', 'Removed'), text: w, note: T('القايمة بقت ' + list.length + ' سطر.', 'The list is ' + list.length + ' entries now.') });
          });
        });
      }
    },
    set_text: {
      card: function (args) {
        var which = str(args && args.which, 20);
        var names = { greeting: T('رسالة أول حساب', 'First sign-up message'), warning: T('رسالة الرفض', 'Refusal message'), ownerChat: T('كارت أول مرة', 'First-time card') };
        if (!names[which]) { say(T('النص لازم يكون greeting أو warning أو ownerChat.', 'The text must be greeting, warning or ownerChat.')); return false; }
        var text = str(args && args.text, 600);
        if (!text) { say(T('اكتب النص.', 'Write the text.')); return false; }
        confirmCard(T('تغيير ' + names[which], 'Change: ' + names[which]), text,
          T('ده اللي هيتكتب مكان النص الحالي.', 'This replaces the current text.'),
          { name: 'set_text', args: { which: which, text: text } });
        return true;
      },
      run: function (args) {
        var which = str(args.which, 20), text = str(args.text, 600);
        return bridge().setText(which, text).then(function () {
          card({ label: T('اتحفظ', 'Saved'), text: text });
        });
      }
    },
    prayer: {
      card: function (args) {
        var cur = bridge().prayer();
        var on = args && args.on !== undefined ? args.on === true : cur.on;
        var text = args && args.text !== undefined ? str(args.text, 400) : cur.text;
        var mins = args && args.minutes !== undefined ? Math.max(1, Math.min(180, parseInt(args.minutes, 10) || cur.minutes)) : cur.minutes;
        confirmCard(T('وقفة الصلاة', 'The prayer pause'), on ? T('تشغيل، ' + mins + ' دقيقة', 'On, ' + mins + ' minutes') : T('قفل', 'Off'),
          text || T('من غير رسالة.', 'With no message.'),
          { name: 'prayer', args: { on: on, text: text, minutes: mins } });
        return true;
      },
      run: function (args) {
        var cur = bridge().prayer();
        var d = {
          on: args.on === true,
          text: args.text !== undefined ? str(args.text, 400) : cur.text,
          minutes: Math.max(1, Math.min(180, parseInt(args.minutes, 10) || cur.minutes)),
          prayers: cur.prayers
        };
        bridge().prayerSave(d);
        return null;
      }
    },
    lock: {
      card: function (args) {
        var cur = bridge().lock();
        var on = args && args.on !== undefined ? args.on === true : cur.on;
        var from = args && args.from ? str(args.from, 5) : cur.from;
        var to = args && args.to ? str(args.to, 5) : cur.to;
        if (!/^\d{1,2}:\d{2}$/.test(from) || !/^\d{1,2}:\d{2}$/.test(to)) {
          say(T('الوقت لازم يكون زي 22:00.', 'A time has to look like 22:00.'));
          return false;
        }
        confirmCard(T('قفل الموقع', 'The site lock'), on ? T('من ' + from + ' لـ ' + to, from + ' to ' + to) : T('قفل', 'Off'),
          T('نافذة على السيرفر: الموقع بيفتح لوحده في الميعاد.', 'A window on the server: the site opens by itself at the time.'),
          { name: 'lock', args: { on: on, from: from, to: to } });
        return true;
      },
      run: function (args) {
        var cur = bridge().lock();
        bridge().lockSave({
          on: args.on === true,
          from: str(args.from, 5) || cur.from,
          to: str(args.to, 5) || cur.to,
          closeText: cur.closeText,
          openText: cur.openText
        });
        return null;
      }
    },
    member_tier: {
      card: function (args) {
        var who = findAccount(args && args.name);
        var tier = str(args && args.tier, 8).toLowerCase();
        if (!who) { say(T('مفيش حساب واحد بالاسم ده.', 'No single account has that name.')); return false; }
        if (['free', 'pro', 'max'].indexOf(tier) < 0) { say(T('الخطة لازم تكون free أو pro أو max.', 'The plan has to be free, pro or max.')); return false; }
        confirmCard(T('تغيير خطة ' + who.name, 'Plan for ' + who.name), tier,
          T('الحساب ده هيمشي على الخطة دي من دلوقتي.', 'That account follows this plan from now on.'),
          { name: 'member_tier', args: { uid: who.uid, name: who.name, tier: tier } });
        return true;
      },
      run: function (args) {
        return bridge().setTier(str(args.uid, 80), str(args.tier, 8)).then(function () {
          card({ label: T('اتغيّرت', 'Changed'), text: str(args.name, 80) + ' → ' + str(args.tier, 8) });
        });
      }
    },
    remove_member: {
      card: function (args) {
        var who = findAccount(args && args.name);
        if (!who) { say(T('مفيش حساب واحد بالاسم ده.', 'No single account has that name.')); return false; }
        confirmCard(T('شيل حساب', 'Remove an account'), who.name,
          T('الحساب هيتشال من الموقع. ده مش بيترجع بالزرار.', 'The account is removed from the site. There is no undo button.'),
          { name: 'remove_member', args: { uid: who.uid, name: who.name } }, 'danger');
        return true;
      },
      run: function (args) {
        return bridge().removeMember(str(args.uid, 80), str(args.name, 80)).then(function () {
          card({ label: T('اتشال', 'Removed'), text: str(args.name, 80) });
        });
      }
    },
    /* a song into the album the room keeps: the card shows the song's own
       picture and name before anything is written */
    add_song: {
      card: function (args) {
        var b = bridge();
        if (!b.albums) { say(T('قراءة الألبومات مش متاحة دلوقتي.', 'The album list is not available just now.')); return false; }
        var id = videoIdOf(str(args && (args.link || args.url || args.videoId || args.id), 300));
        if (!id && AI.found && (Date.now() - (AI.found.at || 0)) < 15 * 60 * 1000) {
          id = videoIdOf(AI.found.videoId || AI.found.videoUrl);
          if (id && !str(args && args.title, 90)) args = { album: args && args.album, title: AI.found.videoTitle || '' };
        }
        if (!id) {
          say(T('محتاج لينك يوتيوب للأغنية يا عبدالله، وأنا أضيفها.', 'I need a YouTube link for the song and I will add it.'));
          return false;
        }
        return b.albums().then(function (list) {
          list = list || [];
          if (!list.length) {
            say(T('مفيش ألبوم في الموقع لسه. اعمل ألبوم في الروم الأول وأنا أضيف فيه.', 'There is no album on the site yet. Make one in the room first and I will add to it.'));
            return false;
          }
          var want = str(args && (args.album || args.albumName), 60);
          var fold = function (x) { return b.fold ? b.fold(String(x || '')).s : String(x || '').toLowerCase(); };
          var hit = null;
          if (want) list.forEach(function (a) { if (fold(a.name) === fold(want)) hit = a; });
          if (!hit && !want && list.length === 1) hit = list[0];
          if (!hit && !want) hit = list.filter(function (a) { return !a.roomKey || a.roomKey === 'general'; })[0] || list[0];
          if (!hit) {
            say(T('فيه أكتر من ألبوم: ' + list.map(function (a) { return a.name; }).join('، ') + '. قوللي أضيفها في أنهي واحد.',
              'More than one album: ' + list.map(function (a) { return a.name; }).join(', ') + '. Which one?'));
            return false;
          }
          var given = str(args && args.title, 90);
          return Promise.all([songTitle(id), thumbIsReal(id)]).then(function (both) {
            var real = both[0], okPicture = both[1];
            if (okPicture) return { id: id, title: (given || real || id).slice(0, 90), picture: true };
            /* the model's id does not answer on YouTube: search once, here */
            return searchSongId(given || LAST_ASK).then(function (found) {
              if (!found || found === id) return { id: id, title: (given || real || id).slice(0, 90), picture: false };
              return Promise.all([songTitle(found), thumbIsReal(found)]).then(function (again) {
                return { id: found, title: (given || again[0] || found).slice(0, 90), picture: again[1] };
              });
            });
          }).then(function (pick) {
            var finalId = pick.id;
            var title = pick.title;
            var realPicture = pick.picture;
            var thumb = 'https://i.ytimg.com/vi/' + finalId + '/hqdefault.jpg';
            card({
              label: T('أغنية في ' + hit.name, 'A song in ' + hit.name),
              text: title,
              body: realPicture
                ? '<div class="sys-note" dir="auto"><img src="' + thumb + '" alt="" ' +
                  'style="max-width:100%;max-height:200px;border-radius:10px;display:block;margin:4px auto"></div>'
                : '',
              note: realPicture
                ? T('هتنزل آخر قايمة الأغاني في الألبوم ده، والناس هتشوفها على طول.', 'It goes to the end of that album, and everyone sees it at once.')
                : T('اللينك ده مش شغال على يوتيوب. ابعتلي لينك تاني وأنا أضيفه.', 'That link does not answer on YouTube. Send me another one and I will add it.'),
              buttons: [
                { label: T('نفّذ', 'Do it'), act: 'ai', tone: 'primary', data: { 'ai-act': 'yes', 'ai-payload': JSON.stringify({ name: 'add_song', args: { albumId: hit.id, album: hit.name, videoId: finalId, title: title } }) } },
                { label: T('إلغاء', 'Cancel'), act: 'ai', data: { 'ai-act': 'no' } }
              ]
            });
            return true;
          });
        }).catch(function () {
          say(T('مقدرتش أقرا الألبومات دلوقتي.', 'I could not read the albums just now.'));
          return false;
        });
      },
      run: function (args) {
        var b = bridge();
        var albumId = str(args && args.albumId, 80);
        var videoId = videoIdOf(str(args && args.videoId, 40));
        if (!albumId || !videoId) return Promise.resolve(null);
        return b.addSong(albumId, {
          videoId: videoId,
          title: str(args && args.title, 90),
          addedBy: (b.me && b.me() && b.me().uid) || undefined,
          addedByName: (b.me && b.me() && b.me().name) || undefined
        }).then(function () {
          card({ label: T('نزلت', 'Added'), text: str(args && args.title, 90) + ' — ' + str(args && args.album, 60) });
        }, function (err) {
          card({ label: T('مش قادر', 'Could not'), text: (err && err.message) || 'error', warn: true });
        });
      }
    },
    /* clearing a conversation: named first, and the card says which one and
       that nothing comes back */
    clear_chat: {
      card: function (args) {
        var b = bridge();
        var which = str(args && (args.thread || args.who || args.name || args.target), 60);
        var sys = !which || /system|\u0633\u064a\u0633\u062a\u0645|\u0627\u0644\u0634\u0627\u062a \u062f\u0647/i.test(which);
        if (sys) {
          card({
            label: T('مسح الشات', 'Clear the chat'),
            text: T('شات السيستم كله', 'The whole System chat'),
            note: T('كل الرسايل والكروت اللي فيه هتتشال، ومش بترجع. الرومات والمحادثات مع الناس مش بتتأثر.',
              'Every message and card in it goes, and none of it comes back. Rooms and conversations with people are not touched.'),
            buttons: [
              { label: T('نفّذ', 'Do it'), act: 'ai', tone: 'danger', data: { 'ai-act': 'yes', 'ai-payload': JSON.stringify({ name: 'clear_chat', args: { target: 'system' } }) } },
              { label: T('إلغاء', 'Cancel'), act: 'ai', data: { 'ai-act': 'no' } }
            ]
          });
          return true;
        }
        var list = (b.threads ? b.threads() : []) || [];
        var fold = function (x) { return b.fold ? b.fold(String(x || '')).s : String(x || '').toLowerCase(); };
        var want = fold(which);
        var hits = list.filter(function (t) { return t.name && fold(t.name) === want; });
        if (hits.length !== 1) {
          /* he said the name inside a sentence, or in another script: accept a
             name that sits inside what he wrote, or the only conversation he
             has, instead of asking him to say it again */
          hits = list.filter(function (t) { return t.name && want && (want.indexOf(fold(t.name)) >= 0 || fold(t.name).indexOf(want) >= 0); });
        }
        if (hits.length !== 1 && list.length === 1) hits = list.slice();
        if (hits.length !== 1) {
          say(T('قوللي شات مين بالظبط: ' + (list.map(function (t) { return t.name; }).join('، ') || 'مفيش محادثات') + ' — أو «امسح شات السيستم».',
            'Which conversation exactly: ' + (list.map(function (t) { return t.name; }).join(', ') || 'none') + ' — or «clear the System chat».'));
          return false;
        }
        var t = hits[0];
        card({
          label: T('مسح محادثة', 'Clear a conversation'),
          text: t.name,
          note: T('المحادثة كلها هتتشال من عندك، ومش بترجع.', 'The whole conversation goes from your side, and it does not come back.'),
          buttons: [
            { label: T('نفّذ', 'Do it'), act: 'ai', tone: 'danger', data: { 'ai-act': 'yes', 'ai-payload': JSON.stringify({ name: 'clear_chat', args: { target: 'thread', convId: t.id, who: t.name } }) } },
            { label: T('إلغاء', 'Cancel'), act: 'ai', data: { 'ai-act': 'no' } }
          ]
        });
        return true;
      },
      run: function (args) {
        var b = bridge();
        if (str(args && args.target, 20) === 'thread') {
          var convId = str(args && args.convId, 120);
          if (!convId || !b.clearThread) return Promise.resolve(null);
          return b.clearThread(convId).then(function () {
            card({ label: T('اتمسحت', 'Cleared'), text: str(args && args.who, 60) });
          }, function (err) {
            card({ label: T('مش قادر', 'Could not'), text: (err && err.message) || 'error', warn: true });
          });
        }
        if (!b.clearSystemChat) return Promise.resolve(null);
        return b.clearSystemChat().then(function (n) {
          card({ label: T('اتمسح', 'Cleared'), text: T('شات السيستم اتفرغ — ' + (n || 0) + ' رسالة.', 'The System chat is empty — ' + (n || 0) + ' rows.') });
        }, function (err) {
          card({ label: T('مش قادر', 'Could not'), text: (err && err.message) || 'error', warn: true });
        });
      }
    }
  };

  /* what he actually typed this turn, so a card can still find its
     target when the model sends the intent without the words */
  var LAST_ASK = '';

  function propose(action) {
    var name = str(action && action.name, 40);
    var spec = CONFIRM[name];
    if (!spec) {
      var open = OPEN[name];
      if (open) return { kind: 'open', result: open(action.args || {}) };
      return { kind: 'refused', result: null };
    }
    var args = (action.args && typeof action.args === 'object') ? action.args : {};
    var shown = spec.card(args);
    return { kind: shown ? 'confirm' : 'nothing', result: null };
  }

  /* Arabic and Latin spellings of one name: روكا and Roka are the same person,
     and a delete that cannot match them asks a question he already answered. */
  var AR2LAT = {'\u0627':'a','\u0623':'a','\u0625':'a','\u0622':'a','\u0628':'b','\u062a':'t','\u062b':'th','\u062c':'j','\u062d':'h','\u062e':'kh','\u062f':'d','\u0630':'dh','\u0631':'r','\u0632':'z','\u0633':'s','\u0634':'sh','\u0635':'s','\u0636':'d','\u0637':'t','\u0638':'dh','\u0639':'a','\u063a':'gh','\u0641':'f','\u0642':'q','\u0643':'k','\u0644':'l','\u0645':'m','\u0646':'n','\u0647':'h','\u0648':'o','\u064a':'i','\u0649':'a','\u0629':'a','\u0621':'','\u0624':'o','\u0626':'i','\u064b':'','\u064c':'','\u064d':'','\u064e':'','\u064f':'','\u0650':'','\u0651':'','\u0652':''};
  function latinise(x) {
    var out = '';
    String(x || '').toLowerCase().split('').forEach(function (c) {
      out += (AR2LAT[c] !== undefined ? AR2LAT[c] : c);
    });
    return out.replace(/[^a-z0-9]/g, '');
  }
  function nearName(a, b) {
    var x = latinise(a), y = latinise(b);
    if (!x || !y) return false;
    if (x === y) return true;
    if (Math.abs(x.length - y.length) > 2) return false;
    var d = [], i, j;
    for (i = 0; i <= x.length; i += 1) { d[i] = [i]; }
    for (j = 0; j <= y.length; j += 1) { d[0][j] = j; }
    for (i = 1; i <= x.length; i += 1) {
      for (j = 1; j <= y.length; j += 1) {
        d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (x.charAt(i - 1) === y.charAt(j - 1) ? 0 : 1));
      }
    }
    var dist = d[x.length][y.length];
    return dist <= (Math.max(x.length, y.length) >= 5 ? 2 : 1);
  }

  /* Clearing is decided here, not by the model: he says it in one sentence,
     in his own words, and the answer used to be a question about which chat he
     meant while he was telling us exactly that. Three shapes are understood:
     a count ("احذف آخر ٥ من الشات"), a person he names ("امسح الشات بيني وبين
     روكا"), and the chat he is sitting in when he names nobody. A count never
     turns into "clear the whole conversation" - a request for five rows once
     cleared the whole System chat - and the line afterwards says only what the
     store confirms is gone. */
  var CLEAR_ASK = { at: 0 };

  var CLEAR_NUM_WORDS = {
    'صفر': 0, 'واحد': 1, 'واحده': 1, 'اتنين': 2, 'اثنين': 2, 'اثنتين': 2, 'تلاته': 3, 'ثلاثه': 3,
    'ثلاث': 3, 'اربعه': 4, 'خمسه': 5, 'خمس': 5, 'سته': 6, 'ست': 6, 'سبعه': 7, 'سبع': 7,
    'تمنيه': 8, 'ثمانيه': 8, 'تسعه': 9, 'تسع': 9, 'عشره': 10, 'عشر': 10
  };

  /* how many rows he asked for: a digit run, Latin or Arabic-Indic, or the
     number written as a word. Zero means he named no number, which is a
     different request from "one". */
  function clearCount(flat) {
    var digits = String(flat || '').replace(/[\u0660-\u0669]/g, function (c) {
      return String(c.charCodeAt(0) - 0x0660);
    });
    var m = digits.match(/(?:^|\s)(\d{1,3})(?=\s|$)/);
    if (m) return Math.max(0, Math.min(300, parseInt(m[1], 10)));
    var words = digits.split(/\s+/), i, n;
    for (i = 0; i < words.length; i++) {
      n = CLEAR_NUM_WORDS[words[i]];
      if (n) return n;
    }
    return 0;
  }

  /* A name is written in the script of whoever typed it: he writes «روكا» for
     a thread whose name is "Roka", and neither the letters nor the order are
     the same. Both sides are cut to their consonants, and the Arabic letters
     are read as the Latin ones they stand for, so «روكا» and "Roka" meet at
     "rk" and «ميراكلوس» and "Miraculous" at "mrkls". */
  var CLEAR_LETTER = {
    '\u0627': '', '\u0623': '', '\u0625': '', '\u0622': '', '\u0628': 'b', '\u062a': 't',
    '\u062b': 't', '\u062c': 'j', '\u062d': 'h', '\u062e': 'k', '\u062f': 'd', '\u0630': 'd',
    '\u0631': 'r', '\u0632': 'z', '\u0633': 's', '\u0634': 's', '\u0635': 's', '\u0636': 'd',
    '\u0637': 't', '\u0638': 'z', '\u0639': '', '\u063a': 'g', '\u0641': 'f', '\u0642': 'k',
    '\u0643': 'k', '\u0644': 'l', '\u0645': 'm', '\u0646': 'n', '\u0647': '', '\u0629': '',
    '\u0648': '', '\u064a': '', '\u0649': '', '\u0621': '', '\u0626': '', '\u0624': ''
  };

  function clearSkeleton(str) {
    var low = String(str || '').toLowerCase(), out = '', i, ch;
    for (i = 0; i < low.length; i++) {
      ch = low.charAt(i);
      if (CLEAR_LETTER[ch] !== undefined) { out += CLEAR_LETTER[ch]; continue; }
      if (ch === 'c' || ch === 'q') { out += 'k'; continue; }
      if (ch >= 'a' && ch <= 'z') { if ('aeiouy'.indexOf(ch) < 0) out += ch; }
    }
    return out;
  }

  /* the words that say what to clear, not who: anything else of three letters
     or more is read as a name he is naming */
  var CLEAR_STOP = { 'شات': 1, 'الشات': 1, 'الرسايل': 1, 'رسايل': 1, 'رسائل': 1, 'الرسائل': 1,
    'محادثة': 1, 'المحادثة': 1, 'محادثه': 1, 'بتاعي': 1, 'بتاعتي': 1, 'انا': 1, 'و': 1, 'مع': 1,
    'بيني': 1, 'وبين': 1, 'بين': 1, 'في': 1, 'ده': 1, 'دي': 1, 'دا': 1, 'اللي': 1, 'كله': 1,
    'كل': 1, 'هنا': 1, 'على': 1, 'من': 1, 'يا': 1, 'خاص': 1, 'خاصة': 1, 'الخاص': 1,
    'اشعار': 1, 'الاشعار': 1, 'اشعارات': 1, 'الاشعارات': 1, 'تنبيه': 1, 'تنبيهات': 1,
    'كارت': 1, 'كروت': 1, 'اخر': 1, 'آخر': 1, 'اول': 1, 'أول': 1, 'اقدم': 1, 'أقدم': 1,
    'مسح': 1, 'امسح': 1, 'احذف': 1, 'حذف': 1, 'شيل': 1, 'فرغ': 1, 'فرّغ': 1,
    'clear': 1, 'delete': 1, 'wipe': 1, 'remove': 1, 'empty': 1, 'erase': 1, 'last': 1,
    'the': 1, 'my': 1, 'chat': 1, 'messages': 1, 'message': 1, 'conversation': 1, 'thread': 1,
    'with': 1, 'and': 1, 'here': 1, 'this': 1, 'all': 1, 'our': 1, 'between': 1, 'me': 1,
    'please': 1, 'notifications': 1, 'notification': 1, 'cards': 1, 'card': 1 };

  function localClear(text) {
    var t = String(text || '');
    if (!t) return false;
    var b = bridge();
    if (!b) return false;
    var fold = function (x) { return b.fold ? b.fold(String(x || '')).s : String(x || '').toLowerCase(); };
    var flat = fold(t);
    var words = flat.split(/\s+/).filter(function (x) { return x; });
    var list = (b.threads ? b.threads() : []) || [];
    var here = b.place ? b.place() : null;

    /* the person he means, if he names one: the folded name first, then the
       consonant skeleton of a whole word, so an Arabic name finds a Latin
       thread without "rk" from Roka hiding inside any other name */
    var hit = null;
    var tokens = words.map(clearSkeleton).filter(function (x) { return x; });
    list.forEach(function (th) {
      if (hit || !th) return;
      var nm = fold(th.name || '');
      if (nm && flat.indexOf(nm) >= 0) { hit = th; return; }
      var sk = clearSkeleton(th.name || '');
      if (!sk || sk.length < 2) return;
      if (tokens.indexOf(sk) >= 0) { hit = th; return; }
      for (var i = 0; i + 1 < tokens.length; i++) {
        if (tokens[i] + tokens[i + 1] === sk) { hit = th; return; }
      }
    });

    /* did he name somebody at all? a name that matched nothing must never fall
       through to "the only conversation he has" - that would clear the wrong
       person's chat, and a deleted conversation does not come back */
    var namedSomebody = words.some(function (w) { return w.length >= 3 && !CLEAR_STOP[w]; });

    var saysClear = /(امسح|مسح|فرغ|فضي|شيل|حذف|clear|delete|wipe|remove|erase|empty)/.test(flat);
    var saysChat = /(شات|محادث|chat|conversation|thread)/.test(flat);
    /* he is answering the question this asked a moment ago: he names the chat
       instead of repeating "امسح" */
    var answering = CLEAR_ASK.at && (Date.now() - CLEAR_ASK.at < 180000) && hit && saysChat &&
      !/(افتح|open|وريني|show|ابعت|send|اقرا|read)/.test(flat);
    if (!saysClear && !answering) return false;
    var saysThing = /(شات|رسايل|رساله|محادث|كلام|دردش|هستوري|اشعار|تنبيه|كارت|كروت|chat|messages?|conversation|thread|history|notifications?|cards?)/.test(flat);
    if (!saysThing) return false;

    var n = clearCount(flat);
    var saysSystem = /(system|سيستم|شات النظام)/.test(flat);
    var saysNotices = /(اشعار|تنبيه|كارت|كروت|notification|notices|cards?)/.test(flat);
    var done = function () { CLEAR_ASK.at = Date.now(); };

    /* a count is a count: the newest N rows of the System chat, never the
       whole conversation and never a different conversation */
    if (n > 0) {
      if (hit || (!saysSystem && !saysNotices && here && here.where === 'dm')) {
        say(T('المسح بالعدد بيشتغل في شات السيستم. لو عايز تمسح المحادثة كلها قول «امسح المحادثة».',
          'Deleting a set number of rows works in the System chat. To clear the whole conversation, say «clear the conversation».'));
        done();
        return true;
      }
      if (!b.clearSystemChat) return false;
      Promise.resolve(b.clearSystemChat(n)).then(function (gone) {
        if (gone === n) say(T('امسحت آخر ' + n + ' من شات السيستم.', 'Deleted the newest ' + n + ' rows of the System chat.'));
        else if (gone > 0) say(T('امسحت ' + gone + ' من ' + n + '، والباقي مش قادر أوصله.', 'Deleted ' + gone + ' of ' + n + '; the rest I could not reach.'));
        else say(T('مقدرتش أمسح حاجة دلوقتي.', 'I could not delete anything just now.'));
      }, function () { say(T('مقدرتش أمسح دلوقتي.', 'I could not delete just now.')); });
      done();
      return true;
    }

    /* he named somebody, and there is no conversation with them: say so
       instead of clearing whichever chat happens to be open */
    if (!hit && namedSomebody) {
      var known = list.map(function (x) { return x.name; }).filter(Boolean).join('، ');
      if (!known) say(T('مفيش محادثة خاصة عندك أمسحها.', 'You have no private conversations to clear.'));
      else say(T('مفيش محادثة بالاسم ده. عندك: ' + known + '.', 'There is no conversation by that name. You have: ' + known + '.'));
      done();
      return true;
    }

    /* the System chat: by name, or because that is the chat he is sitting in */
    if (saysSystem || (!hit && (!here || here.where === 'system'))) {
      if (!b.clearSystemChat) return false;
      Promise.resolve(b.clearSystemChat()).then(function (gone) {
        if (gone > 0) say(T('امسحت شات السيستم كله — ' + gone + ' رسالة.', 'The System chat is cleared — ' + gone + ' rows.'));
        else if (gone === 0) say(T('شات السيستم فاضي خلاص.', 'The System chat is already empty.'));
        else say(T('مش قادر أتأكد إنه اتمسح.', 'I cannot confirm it was cleared.'));
      }, function () { say(T('مقدرتش أمسحه دلوقتي.', 'I could not clear it just now.')); });
      done();
      return true;
    }

    /* nobody named: the conversation he is sitting in, the one he left a
       moment ago to ask about it here, or the only one he has */
    if (!hit && here && here.where === 'dm' && here.convId) hit = { id: here.convId, name: here.name || '' };
    if (!hit && b.lastChat) {
      var last = b.lastChat();
      if (last && last.convId) hit = { id: last.convId, name: last.name || '' };
    }
    if (!hit && list.length === 1) hit = list[0];
    if (!hit) {
      var knownList = list.map(function (x) { return x.name; }).filter(Boolean).join('، ');
      if (!knownList) { say(T('مفيش محادثة خاصة عندك أمسحها.', 'You have no private conversations to clear.')); return true; }
      say(T('مفيش محادثة بالاسم ده. عندك: ' + knownList + '.',
        'There is no conversation by that name. You have: ' + knownList + '.'));
      return true;
    }
    if (!b.clearThread) return false;
    var who = hit.name || T('الشخص ده', 'that person');
    Promise.resolve(b.clearThread(hit.id)).then(function () {
      return b.threadCount ? b.threadCount(hit.id) : 0;
    }).then(function (left) {
      if (left === 0) {
        say(T('امسحت المحادثة اللي بينك وبين ' + who + '.', 'The conversation with ' + who + ' is cleared.'));
      } else if (left > 0) {
        say(T('مسحت المحادثة مع ' + who + '، وفضل ' + left + ' رسالة مش مسموحلي أمسحها.',
          'I cleared the conversation with ' + who + '; ' + left + ' message(s) are left that I am not allowed to remove.'));
      } else {
        say(T('طلبت مسح المحادثة مع ' + who + '، ومش قادر أتأكد إنها اتشالت.',
          'I asked to clear the conversation with ' + who + ', and I cannot confirm it went.'));
      }
    }).catch(function () { say(T('مقدرتش أمسحها دلوقتي.', 'I could not clear it just now.')); });
    done();
    return true;
  }

  /* ---------------- one turn ---------------- */

  function ask(raw) {
    LAST_ASK = String(raw || '');
    var b = bridge();
    if (!b) return;
    if (b.isOwner && !b.isOwner()) return;
    if (AI.busy) {
      say(T('لسه برد على اللي قبله. استنى ثانية.', 'Still answering the last one. One second.'));
      return;
    }
    var text = str(raw, MAX_TEXT);
    var image = AI.pending;
    AI.pending = null;
    clearChip();
    if (!text && !image) return;
    /* a clear he asked for in plain words is done here, before any model sees it */
    if (!image && localClear(text)) { AI.busy = false; return; }

    /* the picture stays in the log as a small copy, so a reload still shows
       what was sent; the model gets the larger one below */
    if (image && image.thumb) {
      card({ label: T('صورة', 'Picture'), text: image.name || '', view: 'aiimage', data: { url: image.thumb } });
    }

    AI.busy = true;
    var slot = thinkStart();
    /* the site's own emoji are private-use characters that stand for a
       picture, and a model reads nothing in them: they are dropped from what
       is sent, and the words around them are what it answers */
    var words = String(text || '').replace(/[\uE000-\uF8FF]/g, '').replace(/\s+/g, ' ').trim();
    var firstUser = words || (image ? T('[صورة]', '[an image]') : T('[إيموجي]', '[emoji]'));
    var said = '';

    Promise.all([loadMemory(), liveSnapshot(), wantsFreshFacts(firstUser) ? webSearch(firstUser) : Promise.resolve({ posts: [], web: [] })]).then(function (prep) {
      var fresh = searchBlock(prep[2], firstUser);
      return step(buildMessages(firstUser, image && image.dataUrl, fresh), 0).catch(function (err) {
        /* not every provider on the gateway takes a picture. When it does not,
           the turn still answers: the words go on their own and he is told */
        if (!image) throw err;
        say(T('المزوّد اللي رد دلوقتي مش بيقرا الصور، فهرد على الكلام بس.', 'The provider that answered cannot read pictures, so I answer the words only.'));
        return step(buildMessages(firstUser, null), 0);
      });
    }).then(function () {
      AI.busy = false;
      dropAt(slot);
      persist(text || firstUser, said);
    }).catch(function (err) {
      AI.busy = false;
      dropAt(slot);
      say(err && err.message ? err.message : T('حصلت مشكلة. جرّب تاني.', 'Something went wrong. Try again.'));
    });

    function step(msgs, depth) {
      return callGateway(msgs).then(function (reply) {
        var out = parseReply(reply);
        (out.remember || []).forEach(rememberFact);
        /* a read is one answer, not a "one second" line and then the answer:
           the first turn of a read keeps its words back and only the turn that
           has the facts speaks */
        var isRead = !!(out.action && out.action.name === 'read');
        if (out.say && !isRead) { say(out.say); said = out.say; }
        /* an image the assistant names in its own words lands as a picture in
           the chat: a link in a bubble is not a picture */
        if (!isRead && out.say) {
          var pic = firstImageUrl(out.say);
          if (pic) card({ label: T('صورة', 'Picture'), text: '', view: 'aiimage', data: { url: pic } });
        }
        else if (reply) { said = said || String(reply).slice(0, 400); }
        if (!out.action) return null;
        var acted = propose(out.action);
        if (acted.kind === 'refused') {
          say(T('الأمر ده مش من اللي أقدر أعمله. الأوامر المتاحة في الشيت، والباقي شاشات.', 'That is not one of the things I can do. The rest are screens.'));
          return null;
        }
        if (acted.kind === 'open' && acted.result && typeof acted.result.then === 'function') {
          if (depth >= 1) return null;
          return acted.result.then(function (fact) {
            if (!fact) return null;
            var next = msgs.concat([
              { role: 'assistant', content: reply },
              { role: 'user', content: T('نتيجة القراءة من الموقع: ', 'The site read: ') + fact + T(' — قولها له في سطر.', ' — tell him in one line.') }
            ]);
            return step(next, depth + 1);
          });
        }
        return null;
      });
    }
  }

  /* ---------------- the connection ---------------- */

  function testConnection() {
    var key = gatewayKey();
    var headers = {};
    if (key) headers.Authorization = 'Bearer ' + key;
    fetch(endpoint() + '/health', { headers: headers }).then(function (res) {
      return res.text().then(function (body) {
        var d = null;
        try { d = JSON.parse(body); } catch (e) {}
        if (!res.ok) {
          card({ label: T('مش شغال', 'Not working'), text: gatewayError(res.status, d, body), warn: true });
          return;
        }
        var provs = (d && d.configured_providers) || [];
        card({
          label: T('شغال', 'Working'),
          text: T('الجيت واي ' + ((d && d.version) || '') + ' على ' + endpoint(), 'Gateway ' + ((d && d.version) || '') + ' at ' + endpoint()),
          note: provs.length ? T('المزوّدين المتظبطين: ' + provs.join('، '), 'Configured providers: ' + provs.join(', '))
            : T('مفيش مزوّد متظبط في config.env.', 'No provider is configured in config.env.')
        });
      });
    }).catch(function () {
      card({
        label: T('مش قادر أوصل', 'Cannot reach it'),
        text: T('مفيش رد من ' + endpoint() + '. شغّل الجيت واي (Start.cmd) ولو المتصفح سأل عن الشبكة المحلية اسمح له.',
          'No answer from ' + endpoint() + '. Start the gateway (Start.cmd), and if the browser asks about the local network, allow it.'),
        warn: true
      });
    });
  }

  /* ---------------- images ---------------- */

  function shrink(file, max, quality, cb) {
    var url = null;
    try { url = URL.createObjectURL(file); } catch (e) { cb(null); return; }
    var img = new Image();
    img.onload = function () {
      try {
        var w = img.naturalWidth || img.width, h = img.naturalHeight || img.height;
        var scale = Math.min(1, max / Math.max(w, h));
        var cw = Math.max(1, Math.round(w * scale)), ch = Math.max(1, Math.round(h * scale));
        var c = document.createElement('canvas');
        c.width = cw; c.height = ch;
        var ctx = c.getContext('2d');
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, cw, ch);
        ctx.drawImage(img, 0, 0, cw, ch);
        var out = c.toDataURL('image/jpeg', quality);
        try { URL.revokeObjectURL(url); } catch (e) {}
        cb(out, cw, ch);
      } catch (e) {
        try { URL.revokeObjectURL(url); } catch (e2) {}
        cb(null);
      }
    };
    img.onerror = function () {
      try { URL.revokeObjectURL(url); } catch (e) {}
      cb(null);
    };
    img.src = url;
  }

  function takeImage(file) {
    if (!file) return;
    if (!/^image\//.test(file.type || '')) {
      say(T('ده مش ملف صورة.', 'That is not an image.'));
      return;
    }
    if (file.size > 12 * 1024 * 1024) {
      say(T('الصورة كبيرة. خليها أقل من 12 ميجا.', 'That image is too big. Keep it under 12 MB.'));
      return;
    }
    shrink(file, IMG_MAX, 0.82, function (big, w, h) {
      if (!big) { say(T('مقدرتش أقرا الصورة دي.', 'I could not read that image.')); return; }
      shrink(file, THUMB_MAX, 0.6, function (thumb) {
        AI.pending = { dataUrl: big, thumb: thumb || null, w: w, h: h, name: file.name || 'image' };
        drawChip();
      });
    });
  }

  function clearChip() {
    AI.pending = null;
    var chip = document.getElementById('aiChip');
    if (chip) { chip.innerHTML = ''; chip.hidden = true; }
  }

  function drawChip() {
    var chip = document.getElementById('aiChip');
    if (!chip) return;
    var p = AI.pending;
    if (!p) { chip.hidden = true; chip.innerHTML = ''; return; }
    chip.hidden = false;
    chip.innerHTML = '<span class="ai-chip-thumb"><img alt="" src="' + esc(p.thumb || p.dataUrl) + '"></span>' +
      '<span class="ai-chip-name">' + esc(p.name) + '</span>' +
      '<button type="button" class="ai-chip-x" data-ai-act="img-clear" aria-label="' + esc(T('شيل', 'Remove')) + '">×</button>';
  }

  /* ---------------- the wiring ---------------- */

  function onAct(ev) {
    var el = ev.target && ev.target.closest ? ev.target.closest('[data-ai-act]') : null;
    if (!el) return;
    var act = el.getAttribute('data-ai-act') || '';
    if (act === 'yes') {
      var payload = el.getAttribute('data-ai-payload') || '';
      ev.preventDefault();
      var parsed = null;
      try { parsed = JSON.parse(payload); } catch (e) { parsed = null; }
      if (!parsed || !parsed.name) return;
      var spec = CONFIRM[parsed.name];
      if (!spec) return;
      el.disabled = true;
      el.textContent = T('بنفّذ…', 'Doing it…');
      var res = spec.run(parsed.args || {});
      if (res && typeof res.then === 'function') {
        res.catch(function (err) {
          card({ label: T('مش قادر', 'Could not'), text: (err && err.message) || T('حاول تاني.', 'Try again.'), warn: true });
        });
      }
      return;
    }
    if (act === 'no') { ev.preventDefault(); return; }
    if (act === 'key-test') { ev.preventDefault(); testConnection(); return; }
    if (act === 'img-pick') {
      ev.preventDefault();
      var picker = document.getElementById('aiImgInput');
      if (picker) picker.click();
      return;
    }
    if (act === 'img-clear') { ev.preventDefault(); clearChip(); return; }
    if (act === 'forget') {
      ev.preventDefault();
      AI.hist = [];
      try { localStorage.removeItem(LS_HIST); } catch (e) {}
      card({ label: T('اتمسحت', 'Cleared'), text: T('ذاكرة المحادثة اتمسحت.', 'The conversation memory is cleared.') });
      return;
    }
  }

  function wire() {
    var form = document.getElementById('sysComposer');
    var input = document.getElementById('sysInput');
    if (!form || !input || form.__nkAiWired) return;
    form.__nkAiWired = 1;

    /* an image on its own has no text to submit, and the composer refuses an
       empty send before the app ever sees it - so that one case is handled
       here, before the app's own submit runs */
    form.addEventListener('submit', function (ev) {
      var text = String(input.value || '').trim();
      if (text || !AI.pending) return;
      ev.preventDefault();
      ev.stopPropagation();
      ask('');
    }, true);

    input.addEventListener('paste', function (ev) {
      var items = (ev.clipboardData && ev.clipboardData.items) || [];
      for (var i = 0; i < items.length; i++) {
        if (items[i] && items[i].kind === 'file' && /^image\//.test(items[i].type || '')) {
          var f = items[i].getAsFile();
          if (f) { ev.preventDefault(); takeImage(f); return; }
        }
      }
    });

    var picker = document.getElementById('aiImgInput');
    if (picker) {
      picker.addEventListener('change', function () {
        var f = picker.files && picker.files[0];
        picker.value = '';
        if (f) takeImage(f);
      });
    }

  }

  /* the app rebuilds the System chat every time it opens; the buttons live in
     the markup, so only the handlers are wired, and only once */
  function boot() {
    document.addEventListener('click', onAct);
    wire();
    var obs = new MutationObserver(function () { wire(); });
    var view = document.getElementById('dmView');
    if (view && window.MutationObserver) obs.observe(view, { childList: true, subtree: true });
  }

  window.NokvethAI = {
    ask: ask,
    test: testConnection,
    forget: function () { AI.hist = []; try { localStorage.removeItem(LS_HIST); } catch (e) {} },
    hasKey: function () { return !!gatewayKey(); },
    endpoint: endpoint,
    /* used by the composer's own buttons in index.html */
    pickImage: function () { var p = document.getElementById('aiImgInput'); if (p) p.click(); }
  };

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
})();
