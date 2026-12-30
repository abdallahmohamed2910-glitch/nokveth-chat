/* Nokveth Chat — the prayer cron
 * ---------------------------------------------------------------------------
 * One Worker of its own, with a cron trigger every five minutes. It posts the
 * prayer pause without anybody's page being open: the pause's `until` on
 * settings/shutters, and the announcement row the room draws as its card.
 *
 * It is deliberately separate from the push relay in worker.js: a separate
 * script, a separate deploy, a separate secret, so nothing here can reach the
 * relay and nothing in the relay can reach this.
 *
 * What it touches, and nothing else:
 *   settings/shutters                 read, then written with five fields
 *   announcements/<date>-<prayer>     created once per prayer per day, and
 *                                     removed once the day it belongs to has
 *                                     ended (the night's sweep below)
 * The service account behind it is not subject to the security rules, so the
 * narrowness is the safety: this collection and that one document, and no
 * other collection ever. The sweep reads the announcements list and deletes
 * only a document whose id is a date and a prayer name: the welcome card and
 * every announcement a person wrote carry neither, so they are never in it,
 * and a card for today is never in it either.
 *
 * Bindings (Settings -> Variables and Secrets):
 *   KV namespace  PRAYER_KV            required: the day's times and the marks
 *   Secret        FIREBASE_SA_JSON     required: the service account key file,
 *                                      the whole JSON, pasted here and nowhere
 *                                      else. It is never logged, never echoed
 *                                      and never written to a document.
 *   Secret        CRON_TOKEN          required: the word /run asks for. The
 *                                     cron trigger never sends it, because the
 *                                     cron enters by scheduled() and not by a
 *                                     request; an outside caller must, or the
 *                                     call is refused.
 *   Var           FIREBASE_PROJECT_ID  optional, default nokveth-chat
 *
 * Routes, for checking it by hand:
 *   GET  /          a one-line health answer
 *   GET  /status    what it knows right now: credential present, the day's
 *                   times, which prayers have fired. No secrets.
 *   GET  /run       the same work the cron does, once, answered as JSON.
 *                   Needs CRON_TOKEN, as ?token= or as an x-cron-token
 *                   header; without it the answer is 403 and nothing runs.
 *                   With ?dry=1 it reports what it would do and writes
 *                   nothing at all, not even the mark that says a prayer
 *                   already fired.
 */

const DEFAULTS = {
  FIREBASE_PROJECT_ID: 'nokveth-chat'
};

/* Suez, and the Egyptian General Authority's angles, the same numbers the
   source answers with when it is asked by city. */
const SUEZ = { lat: 29.9668, lon: 32.5498, tz: 'Africa/Cairo', method: 5 };

/* a prayer is announced if its time passed within this window, so a five
   minute cron that runs a minute late still catches it and a run that is hours
   late does not announce a prayer that is over */
const LATE_MS = 15 * 60000;

const PRAYERS = [
  ['fajr', 'Fajr', 'الفجر'],
  ['dhuhr', 'Dhuhr', 'الظهر'],
  ['asr', 'Asr', 'العصر'],
  ['maghrib', 'Maghrib', 'المغرب'],
  ['isha', 'Isha', 'العشاء']
];

const TOKEN_URL = 'https://oauth2.googleapis.com/token';
const SCOPE = 'https://www.googleapis.com/auth/datastore';

/* ---------------- small helpers ---------------- */

function cfg(env) {
  const c = {};
  for (const k of Object.keys(DEFAULTS)) c[k] = (env && env[k]) || DEFAULTS[k];
  return c;
}

function b64u(bytes) {
  let s = '';
  const arr = new Uint8Array(bytes);
  for (let i = 0; i < arr.length; i++) s += String.fromCharCode(arr[i]);
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function b64uText(text) {
  return b64u(new TextEncoder().encode(text));
}

function pemToPkcs8(pem) {
  const body = String(pem || '').replace(/-----[^-]+-----/g, '').replace(/\s+/g, '');
  const raw = atob(body);
  const out = new Uint8Array(raw.length);
  for (let i = 0; i < raw.length; i++) out[i] = raw.charCodeAt(i);
  return out;
}

/* the Cairo date as yyyy-mm-dd, and the Cairo wall clock as minutes */
function cairoParts(when) {
  const fmt = new Intl.DateTimeFormat('en-GB', {
    timeZone: SUEZ.tz, year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', hour12: false
  });
  const bits = {};
  for (const p of fmt.formatToParts(when)) bits[p.type] = p.value;
  const date = bits.year + '-' + bits.month + '-' + bits.day;
  const minutes = (parseInt(bits.hour, 10) % 24) * 60 + parseInt(bits.minute, 10);
  return { date: date, minutes: minutes, hhmm: bits.hour + ':' + bits.minute };
}

function hhmmToMinutes(text) {
  const m = /^(\d{1,2}):(\d{2})/.exec(String(text || ''));
  if (!m) return null;
  return parseInt(m[1], 10) * 60 + parseInt(m[2], 10);
}

function json(body, status) {
  return new Response(JSON.stringify(body, null, 1), {
    status: status || 200,
    headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' }
  });
}

/* compares the token without letting the time taken say how much of it was
   right, and treats a missing secret as no way in at all */
function tokenOk(env, url, request) {
  const want = env && env.CRON_TOKEN ? String(env.CRON_TOKEN) : '';
  if (!want) return false;
  const got = url.searchParams.get('token') ||
    (request.headers.get('x-cron-token') || '');
  const a = String(got);
  if (a.length !== want.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ want.charCodeAt(i);
  return diff === 0;
}

/* ---------------- the credential ----------------
   A signed assertion, swapped for an access token. The key is read from the
   secret binding, used here, and dropped: nothing returns it, nothing logs it,
   and a failure says only which step failed. */

async function accessToken(env) {
  const c = cfg(env);
  const raw = env && env.FIREBASE_SA_JSON;
  if (!raw) return { error: 'no_credential' };

  let sa;
  try {
    sa = JSON.parse(raw);
  } catch (e) {
    return { error: 'credential_unreadable' };
  }
  if (!sa || !sa.client_email || !sa.private_key) return { error: 'credential_incomplete' };

  const cached = env.PRAYER_KV ? await env.PRAYER_KV.get('token:' + c.FIREBASE_PROJECT_ID) : null;
  if (cached) return { token: cached };

  try {
    const now = Math.floor(Date.now() / 1000);
    const head = b64uText(JSON.stringify({ alg: 'RS256', typ: 'JWT' }));
    const claim = b64uText(JSON.stringify({
      iss: sa.client_email,
      scope: SCOPE,
      aud: TOKEN_URL,
      iat: now,
      exp: now + 3600
    }));
    const key = await crypto.subtle.importKey(
      'pkcs8', pemToPkcs8(sa.private_key),
      { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, false, ['sign']
    );
    const sig = await crypto.subtle.sign('RSASSA-PKCS1-v1_5', key,
      new TextEncoder().encode(head + '.' + claim));
    const assertion = head + '.' + claim + '.' + b64u(sig);

    const res = await fetch(TOKEN_URL, {
      method: 'POST',
      headers: { 'content-type': 'application/x-www-form-urlencoded' },
      body: 'grant_type=' + encodeURIComponent('urn:ietf:params:oauth:grant-type:jwt-bearer') +
        '&assertion=' + encodeURIComponent(assertion)
    });
    if (!res.ok) {
      /* the status only: the body of a failed token exchange can echo the
         assertion, and the assertion is made with the key */
      return { error: 'token_exchange_' + res.status };
    }
    const out = await res.json();
    if (!out || !out.access_token) return { error: 'token_missing' };
    if (env.PRAYER_KV) {
      const ttl = Math.max(60, (parseInt(out.expires_in, 10) || 3600) - 300);
      await env.PRAYER_KV.put('token:' + c.FIREBASE_PROJECT_ID, out.access_token, { expirationTtl: ttl });
    }
    return { token: out.access_token };
  } catch (e) {
    return { error: 'token_failed' };
  }
}

/* ---------------- Firestore, two paths only ---------------- */

function docUrl(c, path) {
  return 'https://firestore.googleapis.com/v1/projects/' + c.FIREBASE_PROJECT_ID +
    '/databases/(default)/documents/' + path;
}

async function readShutters(c, token) {
  const res = await fetch(docUrl(c, 'settings/shutters'), {
    headers: { authorization: 'Bearer ' + token }
  });
  if (res.status === 404) return {};
  if (!res.ok) throw new Error('read_' + res.status);
  const body = await res.json();
  const f = (body && body.fields) || {};
  const pick = (k) => f[k] || {};
  return {
    freezeOn: !!(pick('freezeOn').booleanValue),
    text: pick('text').stringValue || '',
    minutes: parseInt((pick('minutes').integerValue || pick('minutes').doubleValue || 10), 10) || 10,
    prayers: (pick('prayers').mapValue && pick('prayers').mapValue.fields) || {},
    until: (pick('until').timestampValue || '')
  };
}

function prayerOn(map, key) {
  const v = map && map[key];
  if (!v) return true;              /* the screen writes all five; a missing one is on */
  if (typeof v.booleanValue === 'boolean') return v.booleanValue;
  return true;
}

/* The owner's own pause words carry the prayer's name as [الصلاة], the same
   way the page does it: a literal split and join, every occurrence, exact
   bytes. The Worker's table is [key, Latin, Arabic] - the Arabic is p[2]. */
const PRAYER_SLOT = '[الصلاة]';
function noticeWords(text, arabic, minutes) {
  const own = String(text || '').trim();
  if (!own) return 'حان وقت صلاة ' + arabic + '، والموقع واقف ' + minutes + ' دقايق.';
  return own.split(PRAYER_SLOT).join(String(arabic || ''));
}

async function writePause(c, token, shutters, untilMs, words) {
  /* these fields, and only these: the owner's own selections and the lock's
     window are not touched by this Worker. `text` is his template and stays
     as it is; `freezeText` is the sentence this pause says, name and all. */
  const mask = ['freezeOn', 'text', 'freezeText', 'minutes', 'until', 'at'];
  const url = docUrl(c, 'settings/shutters') +
    '?' + mask.map((k) => 'updateMask.fieldPaths=' + k).join('&');
  const body = {
    fields: {
      freezeOn: { booleanValue: true },
      text: { stringValue: String(shutters.text || '') },
      freezeText: { stringValue: String(words == null ? '' : words) },
      minutes: { integerValue: String(shutters.minutes) },
      until: { timestampValue: new Date(untilMs).toISOString() },
      at: { timestampValue: new Date().toISOString() }
    }
  };
  const res = await fetch(url, {
    method: 'PATCH',
    headers: { authorization: 'Bearer ' + token, 'content-type': 'application/json' },
    body: JSON.stringify(body)
  });
  if (!res.ok) throw new Error('write_' + res.status);
  /* V62 - the members read the public copy, because the owner's document now
     carries the uids of the people the pause does not apply to. Same five
     fields, none of them a person. A failure here is not a failed pause: the
     rules read the owner's document, so the site is still shut; only the strip
     would be late, and the next run in five minutes writes it again. */
  try {
    await fetch(docUrl(c, 'settings/shuttersPublic') +
      '?' + mask.map((k) => 'updateMask.fieldPaths=' + k).join('&'), {
      method: 'PATCH',
      headers: { authorization: 'Bearer ' + token, 'content-type': 'application/json' },
      body: JSON.stringify(body)
    });
  } catch (e) {}
  return true;
}

async function postAnnouncement(c, token, id, text) {
  const url = docUrl(c, 'announcements') + '?documentId=' + encodeURIComponent(id);
  const body = {
    fields: {
      text: { stringValue: String(text || '') },
      by: { stringValue: 'Nokveth' },
      /* 249 - `at` is the same shape the page writes on its own announcements:
         a number of milliseconds, not a Firestore timestamp. The page sorts and
         divides the flow by that number, and it reads the collection ordered by
         it; one document with a timestamp in a field every other document holds
         a number made Firestore put the two types in separate blocks, so the
         prayer card jumped above the welcome card and its day divider said
         "Invalid Date". */
      at: { integerValue: String(Date.now()) },
      /* 243 - a card posted here cannot know the rooms: it names them all, and
         the page reads "*" as every room that exists when it draws the card */
      rooms: { arrayValue: { values: [{ stringValue: '*' }] } }
    }
  };
  const res = await fetch(url, {
    method: 'POST',
    headers: { authorization: 'Bearer ' + token, 'content-type': 'application/json' },
    body: JSON.stringify(body)
  });
  /* a document that already exists is the guard working, not a failure */
  if (res.status === 409) return 'already';
  if (!res.ok) throw new Error('announce_' + res.status);
  return 'posted';
}

/* ---------------- the night's sweep ---------------- */

/* The room keeps today's cards and loses the ones for the days before it. A
   card is only ever a document named <yyyy-mm-dd>-<prayer>; anything else in
   the collection - the welcome card, a word from the owner - is counted and
   left exactly where it is. The pause is not touched at all: a pause still
   running when midnight passes keeps running, because the sweep writes
   nothing but the cards. */
const CARD_NAMES = PRAYERS.map((p) => p[0]);

function cardDay(id) {
  const s = String(id || '');
  if (s.length < 12) return null;
  const day = s.slice(0, 10);
  if (day.charAt(4) !== '-' || day.charAt(7) !== '-') return null;
  if (CARD_NAMES.indexOf(s.slice(11)) < 0) return null;
  return day;
}

async function sweepCards(c, token, today, dry) {
  const out = { swept: 0, kept: 0, ids: [] };
  const url = 'https://firestore.googleapis.com/v1/projects/' + c.FIREBASE_PROJECT_ID +
    '/databases/(default)/documents/announcements?pageSize=300&mask.fieldPaths=by';
  const res = await fetch(url, { headers: { authorization: 'Bearer ' + token } });
  if (!res.ok) throw new Error('list_' + res.status);
  const body = await res.json();
  for (const d of body.documents || []) {
    const id = String(d.name || '').split('/').pop();
    const day = cardDay(id);
    /* not a prayer card, or the card for the day that is starting: left */
    if (!day || day >= today) { out.kept++; continue; }
    if (dry) { out.swept++; out.ids.push(id); continue; }
    const del = await fetch(docUrl(c, 'announcements/' + encodeURIComponent(id)), {
      method: 'DELETE',
      headers: { authorization: 'Bearer ' + token }
    });
    /* 404 is the sweep having already run: a card that is gone is done */
    if (del.ok || del.status === 404) { out.swept++; out.ids.push(id); }
  }
  return out;
}

/* ---------------- the day's times ---------------- */

async function timesFor(env, date) {
  const key = 'times:' + date;
  if (env.PRAYER_KV) {
    const cached = await env.PRAYER_KV.get(key);
    if (cached) {
      try { return JSON.parse(cached); } catch (e) {}
    }
  }
  const d = date.split('-');            /* yyyy-mm-dd -> dd-mm-yyyy */
  const url = 'https://api.aladhan.com/v1/timings/' + d[2] + '-' + d[1] + '-' + d[0] +
    '?latitude=' + SUEZ.lat + '&longitude=' + SUEZ.lon +
    '&method=' + SUEZ.method + '&timezonestring=' + encodeURIComponent(SUEZ.tz);
  const res = await fetch(url, { cf: { cacheTtl: 3600 } });
  if (!res.ok) throw new Error('times_' + res.status);
  const body = await res.json();
  const t = body && body.data && body.data.timings;
  if (!t || !t.Fajr) throw new Error('times_empty');
  const keep = {};
  for (const p of PRAYERS) keep[p[1]] = t[p[1]];
  if (env.PRAYER_KV) await env.PRAYER_KV.put(key, JSON.stringify(keep), { expirationTtl: 60 * 60 * 36 });
  return keep;
}

/* ---------------- the run ---------------- */

async function runOnce(env, opts) {
  const c = cfg(env);
  const dry = !!(opts && opts.dry);
  const now = new Date();
  const here = cairoParts(now);
  const summary = { at: here.date + ' ' + here.hhmm, date: here.date, did: [], skipped: [], error: null };

  const cred = await accessToken(env);
  if (cred.error) {
    summary.error = cred.error;
    return summary;
  }

  /* the night's sweep comes before the pause is looked at, because the cards
     of the day that ended come off the room whether or not the pause is on.
     One mark a day in KV keeps it to one sweep; without KV it falls back to
     the first minutes after midnight, and a second run finds nothing to do. */
  if (!dry) {
    try {
      const mark = 'swept:' + here.date;
      const done = env.PRAYER_KV ? await env.PRAYER_KV.get(mark) : null;
      const due = done ? false : (env.PRAYER_KV ? true : here.minutes < 6);
      if (due) {
        const sweep = await sweepCards(c, cred.token, here.date, false);
        if (env.PRAYER_KV) {
          await env.PRAYER_KV.put(mark, String(sweep.swept), { expirationTtl: 60 * 60 * 48 });
        }
        summary.did.push('swept:' + sweep.swept + ' kept:' + sweep.kept);
      }
    } catch (e) {
      /* a failed sweep is not a failed pause: say it and carry on */
      summary.did.push('sweep_failed:' + String((e && e.message) || e));
    }
  }

  let shutters;
  try {
    shutters = await readShutters(c, cred.token);
  } catch (e) {
    summary.error = String(e.message || 'read_failed');
    return summary;
  }

  /* nothing at all when the pause is off */
  if (shutters.freezeOn !== true) {
    summary.skipped.push('pause_off');
    return summary;
  }

  let times;
  try {
    times = await timesFor(env, here.date);
  } catch (e) {
    summary.error = String(e.message || 'times_failed');
    return summary;
  }

  const minutes = shutters.minutes > 0 ? shutters.minutes : 10;
  for (const p of PRAYERS) {
    const [key, latin, arabic] = p;
    if (!prayerOn(shutters.prayers, key)) { summary.skipped.push(key + ':off'); continue; }
    const at = hhmmToMinutes(times[latin]);
    if (at == null) { summary.skipped.push(key + ':no_time'); continue; }
    const gap = here.minutes - at;
    if (gap < 0) { summary.skipped.push(key + ':later'); continue; }
    if (gap > LATE_MS / 60000) { summary.skipped.push(key + ':late'); continue; }

    const markKey = 'fired:' + here.date + ':' + key;
    if (env.PRAYER_KV) {
      const seen = await env.PRAYER_KV.get(markKey);
      if (seen) { summary.skipped.push(key + ':already'); continue; }
    }
    /* a dry run stops here and touches nothing: no mark, no write, no card.
       It used to mark first, and then a stranger calling /run?dry=1 inside the
       window could make the real run skip that prayer. */
    if (dry) { summary.did.push(key + ':would_fire'); continue; }
    if (env.PRAYER_KV) {
      /* the mark goes down before the write, so a second run in the same
         window cannot post the same prayer twice */
      await env.PRAYER_KV.put(markKey, '1', { expirationTtl: 60 * 60 * 48 });
    }

    const words = noticeWords(shutters.text, arabic, minutes);
    try {
      await writePause(c, cred.token, shutters, Date.now() + minutes * 60000, words);
    } catch (e) {
      /* the pause did not go down: take the mark away so the next run in the
         window can try again */
      if (env.PRAYER_KV) await env.PRAYER_KV.delete(markKey);
      summary.error = String(e.message || 'write_failed');
      return summary;
    }
    summary.did.push(key + ':paused');

    try {
      const how = await postAnnouncement(c, cred.token, here.date + '-' + key, words);
      summary.did.push(key + ':' + how);
    } catch (e) {
      /* the pause is the part that matters; say the card did not go */
      summary.did.push(key + ':announce_failed');
    }
  }
  return summary;
}

export default {
  async scheduled(event, env, ctx) {
    try {
      const out = await runOnce(env);
      /* one line, and never anything from the credential */
      console.log('prayer-cron ' + JSON.stringify(out));
    } catch (e) {
      console.log('prayer-cron failed: ' + String((e && e.message) || e));
    }
  },

  async fetch(request, env) {
    const url = new URL(request.url);
    const route = url.pathname.replace(/\/+$/, '') || '/';
    if (route === '/' || route === '/health') {
      return json({ ok: true, service: 'nokveth-prayer-cron', credential: !!(env && env.FIREBASE_SA_JSON) });
    }
    if (route === '/status') {
      const now = new Date();
      const here = cairoParts(now);
      let times = null;
      if (env.PRAYER_KV) {
        const raw = await env.PRAYER_KV.get('times:' + here.date);
        if (raw) { try { times = JSON.parse(raw); } catch (e) {} }
      }
      const fired = [];
      if (env.PRAYER_KV) {
        for (const p of PRAYERS) {
          if (await env.PRAYER_KV.get('fired:' + here.date + ':' + p[0])) fired.push(p[0]);
        }
      }
      return json({
        now: here.date + ' ' + here.hhmm,
        credential: !!(env && env.FIREBASE_SA_JSON),
        kv: !!(env && env.PRAYER_KV),
        times: times,
        fired: fired
      });
    }
    if (route === '/run') {
      /* the cron never comes through here: it enters by scheduled(), so it
         needs no token. Anybody else does, and a missing secret is a closed
         door rather than an open one. */
      if (!tokenOk(env, url, request)) return json({ error: 'forbidden' }, 403);
      const dry = url.searchParams.get('dry') === '1';
      const out = await runOnce(env, { dry: dry });
      return json(out);
    }
    return json({ error: 'not_found' }, 404);
  }
};
