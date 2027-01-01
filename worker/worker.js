/* Nokveth Chat — push relay
 * ---------------------------------------------------------------------------
 * One Cloudflare Worker, no npm and no build step: paste this file into the
 * dashboard editor, bind one KV namespace, done. See README.md next to it.
 *
 * What it does
 *   GET    /vapid    the VAPID public key (the browser needs it to subscribe)
 *   POST   /sub      store one device subscription for the signed-in account
 *   DELETE /sub      forget one device (also happens by itself on 404/410)
 *   GET    /me       how many devices this account has on the relay
 *   POST   /notify   after a message or a call: fan a push out to the people
 *                    it is for (kind "test" wakes only the caller)
 *   POST   /summary  read the room since a moment and write the recap into the
 *                    caller's own inbox (needs GEMINI_API_KEY; see below)
 *   GET    /giphy/…  search, trending and categories for the GIF tab, with
 *                    GIPHY's key kept here (needs GIPHY_API_KEY)
 *
 * No secret of the owner's is used anywhere. The Firebase ID token the client
 * already holds is checked against Google's public signing keys, and the
 * Firestore documents are read with that same token, so the rules decide who
 * may read what. The VAPID key pair is made here on the first request and kept
 * in KV; only its public half ever leaves this Worker.
 *
 * Bindings (Settings -> Variables):
 *   KV namespace   SUBS                  (required)
 *   Secret         GEMINI_API_KEY        only for /summary; without it the
 *                                        route says so instead of failing
 *   SUBS var       FIREBASE_PROJECT_ID   default nokveth-chat
 *   SUBS var       OWNER_UID             default the owner account
 *   SUBS var       VAPID_SUB             default mailto:noreply@nokveth.podu.dev
 *   SUBS var       ALLOWED_ORIGIN        default https://nokveth.podu.dev
 */

const DEFAULTS = {
  FIREBASE_PROJECT_ID: 'nokveth-chat',
  OWNER_UID: 'PFs2SwBkwGOUlOq1bmOnMzRZH8G2',
  VAPID_SUB: 'mailto:noreply@nokveth.podu.dev',
  ALLOWED_ORIGIN: 'https://nokveth.podu.dev',
  /* the Cloudinary account the uploads go to. The secret is a Worker secret,
     never a file in this repo: without it /sign answers sign_missing and the
     page says so - there is no preset to fall back to. Every upload is signed
     here, and the unsigned upload preset the site once carried is not used by
     any code path. */
  CLOUDINARY_CLOUD: 'e1d5n0vi',
  CLOUDINARY_API_KEY: '',
  CLOUDINARY_API_SECRET: '',
  /* the GIF tab: GIPHY's key stays here, the page only ever sees GIPHY's own
     JSON. Without it /giphy answers giphy_key_missing and the tab keeps
     telling the reader it needs a key. */
  GIPHY_API_KEY: ''
};

const JWKS_URL = 'https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com';
const MAX_RECIPIENTS = 200;
const mem = { vapid: null, jwks: null, jwksAt: 0 };

/* ---------------- small helpers ---------------- */

function cfgOf(env) {
  const c = {};
  for (const k of Object.keys(DEFAULTS)) c[k] = (env && env[k]) || DEFAULTS[k];
  return c;
}

function b64u(bytes) {
  const a = new Uint8Array(bytes);
  let s = '';
  for (let i = 0; i < a.length; i++) s += String.fromCharCode(a[i]);
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function unb64u(str) {
  const s = String(str || '').replace(/-/g, '+').replace(/_/g, '/');
  const pad = s + '='.repeat((4 - (s.length % 4)) % 4);
  const raw = atob(pad);
  const out = new Uint8Array(raw.length);
  for (let i = 0; i < raw.length; i++) out[i] = raw.charCodeAt(i);
  return out;
}

function utf8(str) { return new TextEncoder().encode(str); }

/* Cloudinary signs with SHA-1 over the parameters it will receive, sorted by
   name, followed by the API secret. The secret never leaves this Worker. */
async function sha1hex(str) {
  const d = await crypto.subtle.digest('SHA-1', utf8(str));
  return [...new Uint8Array(d)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

async function sha256hex(str) {
  const d = await crypto.subtle.digest('SHA-256', utf8(str));
  return [...new Uint8Array(d)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

function concat(...parts) {
  let len = 0;
  for (const p of parts) len += p.length;
  const out = new Uint8Array(len);
  let at = 0;
  for (const p of parts) { out.set(p, at); at += p.length; }
  return out;
}

function json(body, status, extra) {
  const headers = Object.assign({ 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' }, extra || {});
  return new Response(JSON.stringify(body), { status: status || 200, headers });
}

class HttpError extends Error {
  constructor(status, code) { super(code); this.status = status; this.code = code; }
}

/* ---------------- VAPID: made here, kept here ---------------- */

async function ensureVapid(env) {
  if (mem.vapid) return mem.vapid;
  let raw = await env.SUBS.get('vapid');
  if (!raw) {
    /* ECDSA P-256: the key pair Web Push wants for VAPID */
    const pair = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify']);
    const jwk = await crypto.subtle.exportKey('jwk', pair.privateKey);
    const pub = new Uint8Array(await crypto.subtle.exportKey('raw', pair.publicKey));
    const rec = { d: jwk.d, x: jwk.x, y: jwk.y, pub: b64u(pub), at: Date.now() };
    await env.SUBS.put('vapid', JSON.stringify(rec));
    /* two first requests at the same moment would each write one; whoever
       lost the race still sends with the pair that is now in KV */
    raw = await env.SUBS.get('vapid');
  }
  const rec = JSON.parse(raw);
  mem.vapid = {
    pub: rec.pub,
    key: await crypto.subtle.importKey(
      'jwk', { kty: 'EC', crv: 'P-256', d: rec.d, x: rec.x, y: rec.y },
      { name: 'ECDSA', namedCurve: 'P-256' }, false, ['sign']
    )
  };
  return mem.vapid;
}

async function vapidHeaders(env, endpoint, urgency, topic) {
  const vapid = await ensureVapid(env);
  const c = cfgOf(env);
  const aud = new URL(endpoint).origin;
  const head = b64u(utf8(JSON.stringify({ typ: 'JWT', alg: 'ES256' })));
  const body = b64u(utf8(JSON.stringify({
    aud,
    exp: Math.floor(Date.now() / 1000) + 12 * 3600,
    sub: c.VAPID_SUB
  })));
  const signingInput = utf8(head + '.' + body);
  const sig = new Uint8Array(await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, vapid.key, signingInput));
  const jwt = head + '.' + body + '.' + b64u(sig);
  const headers = {
    Authorization: 'vapid t=' + jwt + ', k=' + vapid.pub,
    TTL: urgency === 'high' ? '600' : '3600',
    Urgency: urgency || 'normal',
    'Content-Encoding': 'aes128gcm',
    'Content-Type': 'application/octet-stream'
  };
  if (topic) headers.Topic = topic;
  return headers;
}

/* ---------------- RFC 8291 payload encryption ---------------- */

async function encryptPayload(payload, p256dhB64, authB64) {
  const uaPublic = unb64u(p256dhB64);          /* 65 bytes, uncompressed */
  const authSecret = unb64u(authB64);          /* 16 bytes */
  const uaKey = await crypto.subtle.importKey('raw', uaPublic, { name: 'ECDH', namedCurve: 'P-256' }, false, []);
  const eph = await crypto.subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, true, ['deriveBits']);
  const asPublic = new Uint8Array(await crypto.subtle.exportKey('raw', eph.publicKey));
  const shared = new Uint8Array(await crypto.subtle.deriveBits({ name: 'ECDH', public: uaKey }, eph.privateKey, 256));

  /* PRK_key = HKDF(salt = auth secret, ikm = ECDH secret,
                   info = "WebPush: info" 0x00 ua_public as_public, 32) */
  const ikm = await crypto.subtle.importKey('raw', shared, 'HKDF', false, ['deriveBits']);
  const prk = new Uint8Array(await crypto.subtle.deriveBits(
    { name: 'HKDF', hash: 'SHA-256', salt: authSecret, info: concat(utf8('WebPush: info'), new Uint8Array([0]), uaPublic, asPublic) },
    ikm, 256
  ));

  const salt = crypto.getRandomValues(new Uint8Array(16));
  const prkKey = await crypto.subtle.importKey('raw', prk, 'HKDF', false, ['deriveBits']);
  const cek = new Uint8Array(await crypto.subtle.deriveBits(
    { name: 'HKDF', hash: 'SHA-256', salt, info: concat(utf8('Content-Encoding: aes128gcm'), new Uint8Array([0])) }, prkKey, 128
  ));
  const nonce = new Uint8Array(await crypto.subtle.deriveBits(
    { name: 'HKDF', hash: 'SHA-256', salt, info: concat(utf8('Content-Encoding: nonce'), new Uint8Array([0])) }, prkKey, 96
  ));

  const aesKey = await crypto.subtle.importKey('raw', cek, 'AES-GCM', false, ['encrypt']);
  /* 0x02 marks the last (and only) record */
  const plain = concat(utf8(JSON.stringify(payload)), new Uint8Array([2]));
  const sealed = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv: nonce, tagLength: 128 }, aesKey, plain));

  const rs = new Uint8Array(4);
  new DataView(rs.buffer).setUint32(0, 4096);
  return concat(salt, rs, new Uint8Array([asPublic.length]), asPublic, sealed);
}

/* ---------------- who is calling: a Firebase ID token ---------------- */

async function googleKeys() {
  if (mem.jwks && Date.now() - mem.jwksAt < 6 * 3600 * 1000) return mem.jwks;
  const res = await fetch(JWKS_URL, { cf: { cacheTtl: 3600 } });
  if (!res.ok) throw new HttpError(503, 'keys_unavailable');
  const body = await res.json();
  mem.jwks = body.keys || [];
  mem.jwksAt = Date.now();
  return mem.jwks;
}

async function verifyIdToken(idToken, env) {
  const c = cfgOf(env);
  const parts = String(idToken || '').split('.');
  if (parts.length !== 3) throw new HttpError(401, 'no_token');
  let head, claims;
  try {
    head = JSON.parse(new TextDecoder().decode(unb64u(parts[0])));
    claims = JSON.parse(new TextDecoder().decode(unb64u(parts[1])));
  } catch (e) { throw new HttpError(401, 'bad_token'); }
  if (head.alg !== 'RS256') throw new HttpError(401, 'bad_token');

  const now = Math.floor(Date.now() / 1000);
  if (!claims.exp || claims.exp < now - 60) throw new HttpError(401, 'expired');
  if (claims.aud !== c.FIREBASE_PROJECT_ID) throw new HttpError(401, 'bad_audience');
  if (claims.iss !== 'https://securetoken.google.com/' + c.FIREBASE_PROJECT_ID) throw new HttpError(401, 'bad_issuer');
  if (!claims.sub || typeof claims.sub !== 'string') throw new HttpError(401, 'bad_subject');

  const keys = await googleKeys();
  let jwk = keys.find((k) => k.kid === head.kid);
  if (!jwk) { mem.jwks = null; jwk = (await googleKeys()).find((k) => k.kid === head.kid); }
  if (!jwk) throw new HttpError(401, 'unknown_key');

  const key = await crypto.subtle.importKey(
    'jwk', { kty: 'RSA', n: jwk.n, e: jwk.e, alg: 'RS256', ext: true },
    { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, false, ['verify']
  );
  const ok = await crypto.subtle.verify(
    { name: 'RSASSA-PKCS1-v1_5' }, key, unb64u(parts[2]), utf8(parts[0] + '.' + parts[1])
  );
  if (!ok) throw new HttpError(401, 'bad_signature');
  return { uid: claims.sub, name: claims.name || '' };
}

function bearer(request) {
  const h = request.headers.get('authorization') || '';
  const m = /^Bearer\s+(.+)$/i.exec(h.trim());
  return m ? m[1].trim() : '';
}

/* ---------------- Firestore, read as the caller ---------------- */

function decodeValue(v) {
  if (!v || typeof v !== 'object') return null;
  if ('nullValue' in v) return null;
  if ('stringValue' in v) return v.stringValue;
  if ('booleanValue' in v) return v.booleanValue;
  if ('integerValue' in v) return Number(v.integerValue);
  if ('doubleValue' in v) return Number(v.doubleValue);
  if ('timestampValue' in v) return v.timestampValue;
  if ('referenceValue' in v) return v.referenceValue;
  if ('arrayValue' in v) return (v.arrayValue.values || []).map(decodeValue);
  if ('mapValue' in v) {
    const out = {};
    const f = v.mapValue.fields || {};
    for (const k of Object.keys(f)) out[k] = decodeValue(f[k]);
    return out;
  }
  return null;
}

function decodeFields(fields) {
  const out = {};
  for (const k of Object.keys(fields || {})) out[k] = decodeValue(fields[k]);
  return out;
}

function fsUrl(env, path) {
  const c = cfgOf(env);
  return 'https://firestore.googleapis.com/v1/projects/' + c.FIREBASE_PROJECT_ID +
    '/databases/(default)/documents/' + path;
}

async function fsGet(env, path, token) {
  const res = await fetch(fsUrl(env, path), { headers: { Authorization: 'Bearer ' + token } });
  if (res.status === 404) return null;
  if (!res.ok) throw new HttpError(res.status === 403 ? 403 : 502, 'read_failed');
  const body = await res.json();
  return { id: String(body.name || '').split('/').pop(), data: decodeFields(body.fields) };
}

async function fsList(env, path, token) {
  const res = await fetch(fsUrl(env, path) + '?pageSize=300', { headers: { Authorization: 'Bearer ' + token } });
  if (!res.ok) throw new HttpError(res.status === 403 ? 403 : 502, 'list_failed');
  const body = await res.json();
  return (body.documents || []).map((d) => String(d.name || '').split('/').pop());
}

/* ---------------- what a message should say ---------------- */

const MEDIA_WORDS = { image: 'Photo', video: 'Video', voice: 'Voice note', audio: 'Voice note', file: 'File', sticker: 'Sticker' };

function previewOf(doc, lang) {
  const ar = lang !== 'en';
  const text = String((doc && doc.text) || '').replace(/\s+/g, ' ').trim();
  if (text) return text.length > 140 ? text.slice(0, 139) + '…' : text;
  const media = (doc && doc.media) || null;
  const kind = media && media.kind ? String(media.kind) : '';
  const word = MEDIA_WORDS[kind] || (ar ? 'رسالة' : 'Message');
  return ar ? 'بعت ' + word : 'Sent ' + word;
}

function nameOf(doc) {
  const n = String((doc && doc.author) || '').trim();
  return n || 'Nokveth Chat';
}

/* who the push is for, decided here from the documents themselves: the client
   never gets to name a recipient, so the relay cannot be used to poke a
   stranger */
/* A push is about something that just happened. The message document is read
   here anyway, so its own time is the cheapest proof: replaying a week-old
   message id would otherwise wake everybody for nothing. */
function justHappened(doc) {
  const at = doc && doc.createdAt ? Date.parse(doc.createdAt) : 0;
  if (!at) return true;                      /* no time on it: let it through */
  return Date.now() - at < 10 * 60 * 1000;
}

async function planFor(env, kind, body, uid, token) {
  const c = cfgOf(env);
  if (kind === 'dm') {
    const msg = await fsGet(env, 'conversations/' + encodeURIComponent(body.convId) + '/messages/' + encodeURIComponent(body.msgId), token);
    if (!msg || msg.data.uid !== uid) throw new HttpError(403, 'not_your_message');
    const to = String(msg.data.to || '');
    if (!to || to === uid) throw new HttpError(400, 'no_recipient');
    return {
      to: [to],
      title: nameOf(msg.data),
      body: previewOf(msg.data, body.lang),
      data: { conv: body.convId, uid, name: nameOf(msg.data), id: body.msgId },
      urgency: 'normal',
      topic: 'dm-' + body.convId
    };
  }
  if (kind === 'general' || kind === 'mention') {
    /* a removed account keeps its Firebase login, so a valid token is not the
       same thing as a live member. The broadcast is the one path that reaches
       everybody, so it asks the profile itself: no profile, or a guest, and
       there is nobody to wake the room for. */
    const me = await fsGet(env, 'accounts/' + encodeURIComponent(uid), token);
    if (!me || me.data.guest === true) throw new HttpError(403, 'not_a_member');
    const msg = await fsGet(env, 'messages/' + encodeURIComponent(body.msgId), token);
    if (!msg || msg.data.uid !== uid) throw new HttpError(403, 'not_your_message');
    if (!justHappened(msg.data)) throw new HttpError(409, 'stale_message');
    const members = await fsList(env, 'members', token);
    const everyone = members.concat([c.OWNER_UID]).filter((m) => m && m !== uid);
    /* a line that names somebody is delivered to the people it names, and to
       nobody else: the client never chooses a recipient, it only says which
       names were in the words, and the member list says who may be woken */
    const named = Array.isArray(body.to)
      ? body.to.map(String).filter((u) => everyone.includes(u))
      : [];
    const to = named.length ? Array.from(new Set(named)) : (kind === 'mention' ? [] : everyone);
    return {
      to,
      title: nameOf(msg.data),
      body: previewOf(msg.data, body.lang),
      data: named.length ? { id: body.msgId, mention: '1' } : { id: body.msgId },
      urgency: named.length ? 'high' : 'normal',
      topic: named.length ? 'mention-' + String(body.msgId) : 'room-general'
    };
  }
  if (kind === 'room') {
    const room = await fsGet(env, 'rooms/' + encodeURIComponent(body.roomId), token);
    if (!room || !Array.isArray(room.data.members) || !room.data.members.includes(uid)) throw new HttpError(403, 'not_a_member');
    const msg = await fsGet(env, 'rooms/' + encodeURIComponent(body.roomId) + '/messages/' + encodeURIComponent(body.msgId), token);
    if (!msg || msg.data.uid !== uid) throw new HttpError(403, 'not_your_message');
    /* the same rule inside a user room: a named person, or the whole room */
    const roomNamed = Array.isArray(body.to)
      ? body.to.map(String).filter((m) => room.data.members.includes(m) && m !== uid)
      : [];
    return {
      to: roomNamed.length ? Array.from(new Set(roomNamed)) : room.data.members.filter((m) => m && m !== uid),
      title: nameOf(msg.data),
      body: previewOf(msg.data, body.lang),
      data: { id: body.msgId, room: body.roomId },
      urgency: 'normal',
      topic: 'room-' + body.roomId
    };
  }
  /* a push to the caller's own devices, so the path can be proved from one
     phone: nothing is read from Firestore and nobody else is woken */
  if (kind === 'test') {
    const ar = body.lang !== 'en';
    return {
      to: [uid],
      title: ar ? 'إشعار تجريبي' : 'Test notification',
      body: ar ? 'لو الإشعار ده وصل، الإشعارات شغالة على الجهاز ده.' : 'If this arrived, push works on this device.',
      data: { test: true },
      urgency: 'normal',
      topic: 'test-' + String(uid).slice(-10)
    };
  }
  if (kind === 'call') {
    const call = await fsGet(env, 'calls/' + encodeURIComponent(body.callId), token);
    if (!call || call.data.callerUid !== uid) throw new HttpError(403, 'not_your_call');
    const members = Array.isArray(call.data.members) ? call.data.members : [];
    const to = members.filter((m) => m && m !== uid);
    const ar = body.lang !== 'en';
    const who = String((call.data.names && call.data.names[0]) || '').trim() || (ar ? 'حد' : 'Someone');
    return {
      to,
      title: ar ? 'مكالمة واردة' : 'Incoming call',
      body: ar ? who + ' بيتصل بيك' : who + ' is calling',
      data: { call: body.callId, from: uid, name: who },
      urgency: 'high',
      topic: 'call-' + body.callId
    };
  }
  if (kind === 'roomcall') {
    const call = await fsGet(env, 'calls/' + encodeURIComponent(body.callId), token);
    if (!call || call.data.hostUid !== uid) throw new HttpError(403, 'not_your_call');
    const members = await fsList(env, 'members', token);
    const to = members.concat([c.OWNER_UID]).filter((m) => m && m !== uid);
    const ar = body.lang !== 'en';
    const who = String((call.data.names && call.data.names[0]) || '').trim() || (ar ? 'حد' : 'Someone');
    return {
      to,
      title: ar ? 'مكالمة في الروم' : 'Room call',
      body: ar ? who + ' فتح مكالمة في الروم' : who + ' started a room call',
      data: { call: body.callId, from: uid, name: who },
      urgency: 'high',
      topic: 'roomcall-' + body.callId
    };
  }
  throw new HttpError(400, 'bad_kind');
}

/* ---------------- one device ---------------- */

const PUSH_HOSTS = [
  'fcm.googleapis.com',
  'android.googleapis.com',
  'updates.push.services.mozilla.com',
  'push.services.mozilla.com',
  'notify.windows.com',
  'notify.tips.hp.com',
  'web.push.apple.com',
  'push.apple.com'
];

function endpointOk(endpoint) {
  let u;
  try { u = new URL(endpoint); } catch (e) { return false; }
  if (u.protocol !== 'https:') return false;
  return PUSH_HOSTS.some((h) => u.hostname === h || u.hostname.endsWith('.' + h));
}

function subKey(uid, endpoint) {
  return sha256hex(endpoint).then((h) => 'sub:' + uid + ':' + h.slice(0, 40));
}

/* one account, ten devices. A phone, a laptop, a tablet and a spare - more
   than that is a script filling the KV namespace with subscriptions nobody
   will ever read. The oldest is dropped first, so the newest device always
   gets its pushes. */
const MAX_DEVICES = 10;

async function trimDevices(env, uid) {
  const list = await env.SUBS.list({ prefix: 'sub:' + uid + ':', limit: 100 });
  if (list.keys.length < MAX_DEVICES) return;
  const rows = [];
  for (const k of list.keys) {
    const raw = await env.SUBS.get(k.name);
    let at = 0;
    try { at = JSON.parse(raw).at || 0; } catch (e) {}
    rows.push({ name: k.name, at });
  }
  rows.sort((a, b) => a.at - b.at);
  const drop = rows.slice(0, Math.max(0, rows.length - MAX_DEVICES + 1));
  for (const r of drop) {
    await env.SUBS.delete(r.name);
    await env.SUBS.delete('dev:' + r.name.split(':').pop());
  }
}

async function saveSub(env, uid, sub, ua) {
  const endpoint = String((sub && sub.endpoint) || '');
  const keys = (sub && sub.keys) || {};
  if (!endpointOk(endpoint)) throw new HttpError(400, 'bad_endpoint');
  if (!keys.p256dh || !keys.auth) throw new HttpError(400, 'bad_keys');
  const key = await subKey(uid, endpoint);
  /* one device belongs to one account: signing in as somebody else on the
     same phone moves the subscription instead of leaving the old account
     able to push to it */
  const devKey = 'dev:' + key.split(':').pop();
  const previous = await env.SUBS.get(devKey);
  if (previous && previous !== uid) await env.SUBS.delete(await subKey(previous, endpoint));
  await env.SUBS.put(devKey, uid);
  await trimDevices(env, uid);
  const rec = {
    uid,
    endpoint,
    keys: { p256dh: String(keys.p256dh), auth: String(keys.auth) },
    ua: String(ua || '').slice(0, 180),
    at: Date.now()
  };
  await env.SUBS.put(key, JSON.stringify(rec));
  return key;
}

async function dropSub(env, uid, endpoint) {
  if (!endpoint) throw new HttpError(400, 'bad_endpoint');
  const key = await subKey(uid, endpoint);
  await env.SUBS.delete(key);
  await env.SUBS.delete('dev:' + key.split(':').pop());
}

/* one account, so many wakes a minute: /notify is the only endpoint that
   spends somebody else's battery and somebody else's bandwidth, so it is the
   only one that needs a ceiling. The count lives in KV in five-minute buckets
   (a fresh key every bucket, so nothing has to be cleaned up by hand) and the
   answer is a plain 429 the app treats as "no push this time" - the message
   itself has already been written to Firestore by then, so a refused push
   never loses a message. */
const NOTIFY_LIMIT = 30;          /* pushes per account per five minutes */
const NOTIFY_WINDOW = 300000;     /* five minutes */

async function underNotifyLimit(env, uid) {
  const bucket = 'rate:' + uid + ':' + Math.floor(Date.now() / NOTIFY_WINDOW);
  const raw = await env.SUBS.get(bucket);
  const used = parseInt(raw || '0', 10) || 0;
  if (used >= NOTIFY_LIMIT) return false;
  await env.SUBS.put(bucket, String(used + 1), { expirationTtl: 600 });
  return true;
}

/* a person uploads a handful of files in an evening, not a thousand: the
   signature is minted here so the secret stays here, and it is minted for
   somebody who is signed in, a few times an hour */
const SIGN_LIMIT = 40;            /* a burst: a handful of files at once */
const SIGN_WINDOW = 10 * 60 * 1000;
/* The burst ceiling alone still lets one account park 5,760 files a day in the
   owner's Cloudinary account. Two more ceilings: 150 uploads a day for an
   established account, and 5 in the first hour of a new one. */
const SIGN_DAY_LIMIT = 150;
const DAY_MS = 24 * 60 * 60 * 1000;
const SIGN_NEW_LIMIT = 5;
/* a call asks for a credential once per session; sixty a day is a ceiling,
   not a limit anybody real meets */
const TURN_DAY_LIMIT = 60;
const NEW_ACCOUNT_MS = 60 * 60 * 1000;

/* one generic fixed-window counter, so a new ceiling is one call and not one
   copy of the same code. Same KV bucket shape as the ones above. */
async function underBucket(env, name, uid, limit, windowMs) {
  const bucket = name + ':' + uid + ':' + Math.floor(Date.now() / windowMs);
  const raw = await env.SUBS.get(bucket);
  const used = parseInt(raw || '0', 10) || 0;
  if (used >= limit) return false;
  await env.SUBS.put(bucket, String(used + 1), { expirationTtl: Math.max(60, Math.ceil(windowMs / 1000) * 2) });
  return true;
}

async function underSignLimit(env, uid) {
  const bucket = 'sign:' + uid + ':' + Math.floor(Date.now() / SIGN_WINDOW);
  const raw = await env.SUBS.get(bucket);
  const used = parseInt(raw || '0', 10) || 0;
  if (used >= SIGN_LIMIT) return false;
  await env.SUBS.put(bucket, String(used + 1), { expirationTtl: 900 });
  return true;
}

async function subsOf(env, uid) {
  const list = await env.SUBS.list({ prefix: 'sub:' + uid + ':', limit: 50 });
  const out = [];
  for (const k of list.keys) {
    const raw = await env.SUBS.get(k.name);
    if (!raw) continue;
    try { out.push({ key: k.name, rec: JSON.parse(raw) }); } catch (e) { await env.SUBS.delete(k.name); }
  }
  return out;
}

/* RFC 8030 §5.4: the Topic header may carry at most 32 characters from the
   URL-safe base64 alphabet, and a push service MUST answer 400 to anything
   longer. A conversation id is two 28-character uids, so "dm-<convId>" is 60
   characters and FCM rejected every private-message push with it. The topic is
   only a collapse key, so a hash of it is the same key, short enough. */
async function topicFor(name) {
  const h = await sha256hex('nokveth:' + String(name || 'push'));
  return h.slice(0, 32);
}

async function sendOne(env, rec, plan) {
  const payload = { title: plan.title, body: plan.body, data: plan.data, tag: plan.topic };
  const headers = await vapidHeaders(env, rec.endpoint, plan.urgency, await topicFor(plan.topic));
  const body = await encryptPayload(payload, rec.keys.p256dh, rec.keys.auth);
  const res = await fetch(rec.endpoint, { method: 'POST', headers, body });
  return { status: res.status, gone: res.status === 404 || res.status === 410 };
}

async function deliver(env, plan) {
  const targets = plan.to.slice(0, MAX_RECIPIENTS);
  let sent = 0, gone = 0, failed = 0;
  const jobs = [];
  for (const uid of targets) {
    jobs.push((async () => {
      const subs = await subsOf(env, uid);
      for (const s of subs) {
        try {
          const r = await sendOne(env, s.rec, plan);
          if (r.gone) { await env.SUBS.delete(s.key); await env.SUBS.delete('dev:' + s.key.split(':').pop()); gone++; }
          else if (r.status >= 200 && r.status < 300) sent++;
          else failed++;
        } catch (e) { failed++; }
      }
    })());
  }
  await Promise.all(jobs);
  return { people: targets.length, sent, gone, failed };
}

/* ---------------- the room summary ---------------- */
/*
 * POST /summary  { since: <ms>, name: <string>, lang: 'ar'|'en' }
 *
 * The client sends only the window it wants read; the Worker reads the room
 * itself, with the caller's own ID token, so the rules decide what can be
 * read. The model's key lives here and never in the page, and swapping the
 * provider is one variable: SUMMARY_PROVIDER (see PROVIDERS below).
 *
 * Bindings (Settings -> Variables):
 *   Secret   GEMINI_API_KEY      the key from aistudio.google.com (free tier)
 *   Var      SUMMARY_PROVIDER    default gemini
 *   Var      GEMINI_MODEL        default gemini-3.5-flash-lite
 *
 * With no key the route answers 503 summary_key_missing and the app says so
 * in one sentence; nothing throws and nothing half-works.
 */

const SUMMARY = {
  MAX_MESSAGES: 400,     /* as far back as one recap reads */
  PER_MESSAGE: 420,      /* characters kept from one message */
  MAX_CHARS: 14000,      /* characters of transcript handed to the model */
  LIMIT: 8,              /* summaries per account per hour */
  WINDOW: 3600000
};

async function underSummaryLimit(env, uid) {
  const bucket = 'sum:' + uid + ':' + Math.floor(Date.now() / SUMMARY.WINDOW);
  const raw = await env.SUBS.get(bucket);
  const used = parseInt(raw || '0', 10) || 0;
  if (used >= SUMMARY.LIMIT) return false;
  await env.SUBS.put(bucket, String(used + 1), { expirationTtl: SUMMARY.WINDOW / 1000 * 2 });
  return true;
}

/* the window the client asked for, bounded: never the future, never further
   back than a recap is worth reading */
function clampSince(value) {
  const n = Number(value) || 0;
  const now = Date.now();
  const floor = now - 14 * 24 * 3600 * 1000;
  if (!n || n > now) return now - 24 * 3600 * 1000;
  return Math.max(n, floor);
}

/* the room, since a moment, read as the caller: one runQuery, newest first so
   a cut-off window keeps the messages nearest to now */
async function fsSince(env, token, sinceMs, limit, convId) {
  const c = cfgOf(env);
  /* a private chat is a subcollection, so the parent moves from the database to
     the conversation. It goes in the URL, not in the body: runQuery reads the
     parent from its path, and a body parent was quietly ignored — the recap of
     a private chat came back with the room's messages and the room's count. */
  const url = 'https://firestore.googleapis.com/v1/projects/' + c.FIREBASE_PROJECT_ID +
    '/databases/(default)/documents' +
    (convId ? '/conversations/' + encodeURIComponent(convId) : '') + ':runQuery';
  const body = {
      structuredQuery: {
        from: [{ collectionId: 'messages' }],
        where: {
          fieldFilter: {
            field: { fieldPath: 'createdAt' },
            op: 'GREATER_THAN',
            value: { timestampValue: new Date(sinceMs).toISOString() }
          }
        },
        orderBy: [{ field: { fieldPath: 'createdAt' }, direction: 'DESCENDING' }],
        limit
      }
  };
  const res = await fetch(url, {
    method: 'POST',
    headers: { Authorization: 'Bearer ' + token, 'content-type': 'application/json' },
    body: JSON.stringify(body)
  });
  if (!res.ok) throw new HttpError(res.status === 403 ? 403 : 502, 'room_read_failed');
  const rows = await res.json();
  const out = [];
  for (const row of Array.isArray(rows) ? rows : []) {
    if (!row || !row.document) continue;
    const v = decodeFields(row.document.fields);
    v.createdAt = Date.parse(v.createdAt || '') || 0;
    out.push({ id: String(row.document.name || '').split('/').pop(), data: v });
  }
  return out.reverse();            /* oldest first, the way a transcript reads */
}

/* what a recap may say about a message. A whisper is for the two people in
   it, and a burning message is sealed until somebody opens it: neither has
   any business in a paragraph somebody else may read later. */
function summaryLines(docs, lang, perMessage) {
  const ar = lang !== 'en';
  const cap = Number(perMessage) || SUMMARY.PER_MESSAGE;
  const out = [];
  for (const d of docs || []) {
    const v = (d && d.data) || {};
    if (v.deleted || v.whisper || v.burn) continue;
    const who = String(v.author || '').slice(0, 40) || (ar ? 'حد' : 'someone');
    let text = String(v.text || '').replace(/\s+/g, ' ').trim();
    if (text.length > cap) text = text.slice(0, cap - 1) + '…';
    const media = v.media && v.media.kind ? '[' + String(v.media.kind).slice(0, 12) + ']' : '';
    if (!text && !media) continue;
    out.push({ id: String((d && d.id) || ''), who, text: (text + ' ' + media).trim(), at: v.createdAt || 0 });
  }
  return out;
}

function clockIn(ms) {
  if (!ms) return '';
  try {
    return new Intl.DateTimeFormat('en-GB', {
      timeZone: 'Africa/Cairo', hour: '2-digit', minute: '2-digit', hour12: false
    }).format(new Date(ms));
  } catch (e) { return ''; }
}

/* one prompt, two languages. The rules the owner asked for are the numbered
   ones: his own name first, then what actually moved, then nothing. */
function buildSummaryPrompt(lines, opts) {
  opts = opts || {};
  const ar = opts.lang !== 'en';
  const name = String(opts.name || '').trim();
  const system = ar
    ? 'انت بتقرا رسايل غرفة دردشة صغيرة اسمها نوكفيث، وبتكتب ملخص قصير لشخص واحد كان مش موجود.\n' +
      'قواعدك:\n' +
      '1. لو فيه حاجة اتقالت عن الشخص اللي بتلخص له، أو سؤال/طلب مستني رد منه، أو قرار محتاج يعرفه — دي أول نقطة، قبل أي حاجة تانية.\n' +
      '2. بعد كده المهم بس: اتفاق، موعد، لينك، فلوس، مشكلة، حاجة اتكسرت، وعد، أو طلب من حد.\n' +
      '3. سيب الكلام الفاضي: التحيات، الضحك، الستيكرات، و"تمام/ماشي" اللي مش وراها حاجة.\n' +
      '4. كل نقطة سطر واحد، تبدأ بـ"• "، وتقول مين قال أو طلب أو وعد.\n' +
      '5. لو مفيش حاجة مهمة، اكتب سطر واحد: "مفيش حاجة مهمة اتقالت."\n' +
      '6. مفيش مقدمة ولا خاتمة ولا "الملخص:" — النقط بس، وأقصى 8 نقط.\n' +
      '7. متخترعش حاجة مش في الرسايل، ومتنقلش كلام خاص (ويسبر) حتى لو شفته.'
    : 'You read a small group chat called Nokveth and write a short recap for one person who was away.\n' +
      'Rules:\n' +
      '1. Anything said about that person, anything addressed to them, or any decision they need to know comes first.\n' +
      '2. Then only what moved: agreements, times, links, money, problems, promises, requests of a specific person.\n' +
      '3. Leave out the filler: greetings, laughter, stickers, "ok"/"sure" with nothing behind it.\n' +
      '4. One line per point, each starting with "• ", and say who said, asked or promised it.\n' +
      '5. If nothing mattered, write one line: "Nothing important was said."\n' +
      '6. No preamble, no closing line, no "Summary:" — the bullets only, at most 8.\n' +
      '7. Invent nothing that is not in the messages.';

  let kept = lines.slice();
  const render = (list) => list.map((l) => (clockIn(l.at) ? clockIn(l.at) + ' ' : '') + l.who + ': ' + l.text).join('\n');
  let transcript = render(kept);
  /* the tail is the part that matters, so a long window loses its head */
  while (transcript.length > SUMMARY.MAX_CHARS && kept.length > 20) {
    kept = kept.slice(Math.ceil(kept.length / 10));
    transcript = render(kept);
  }

  const bits = [];
  bits.push((ar ? 'رسايل الغرفة (' : 'Room messages (') + kept.length +
    (ar ? ' رسالة)، من الأقدم للأحدث:\n' : ' messages), oldest first:\n') + transcript);
  if (name) {
    bits.push(ar
      ? 'الشخص اللي الملخص ده ليه اسمه: ' + name + '. أي حاجة اتقالت عنه تبقى أول نقطة، حتى لو صغيرة.'
      : 'The person this recap is for is called ' + name + '. Anything said about them goes first, even if small.');
  }
  if (opts.truncated) {
    bits.push(ar
      ? 'ملاحظة: الفترة أطول من كده، ودي آخر ' + kept.length + ' رسالة فيها.'
      : 'Note: the window is longer than this; these are the last ' + kept.length + ' messages in it.');
  }
  bits.push(ar ? 'اكتب الملخص دلوقتي.' : 'Write the recap now.');
  return { system, user: bits.join('\n\n') };
}

/* ---------------- finding a message by what it means ---------------- */
/*
 * POST /ask  { q: <string>, conv?: <conversation id>, since?: <ms>, lang: 'ar'|'en' }
 *
 * The same shape as the recap, for a different question: the client sends the
 * words it is looking for, the Worker reads the same capped window with the
 * caller's token, and the model is asked which of those messages answer it.
 * The model never sees anything the recap would not see - no whispers, no
 * burning messages, no deleted ones - and it answers with message numbers and
 * a reason, so the page can show which ones it picked and why.
 */
/* the second look: one question about one message, only when the page's own
   filter saw a word written to get past it. The list lives in
   settings/moderation and is read here with the caller's own token, so the
   worker holds no copy of it. */
const MOD = {
  MAX_TEXT: 1000,        /* characters of one message handed to the model */
  LIMIT: 120,            /* checks per account per hour */
  WINDOW: 3600000
};

const ASK = {
  MAX_MESSAGES: 300,     /* as far back as one question reads */
  PER_MESSAGE: 300,      /* characters kept from one message */
  MAX_CHARS: 12000,      /* characters of transcript handed to the model */
  MAX_MATCHES: 8,        /* answers returned */
  LIMIT: 30,             /* questions per account per hour */
  WINDOW: 3600000
};

async function underModerateLimit(env, uid) {
  const bucket = 'mod:' + uid + ':' + Math.floor(Date.now() / MOD.WINDOW);
  const raw = await env.SUBS.get(bucket);
  const used = parseInt(raw || '0', 10) || 0;
  if (used >= MOD.LIMIT) return false;
  await env.SUBS.put(bucket, String(used + 1), { expirationTtl: MOD.WINDOW / 1000 * 2 });
  return true;
}

/* The instruction is the same every time, so the list rides in the system
   instruction and never in the message: one question about one message costs
   the message and nothing else. */
function moderationSystem(list) {
  return [
    'You are the second look at one message in an Arabic chat room.',
    'A first, exact filter has already run and let this message through, and',
    'the message shows a sign of being written to get past it.',
    'The list below holds the words and symbols this room does not allow.',
    '',
    list,
    '',
    'Answer with exactly one word and nothing else:',
    'BLOCK  - the message clearly carries an entry from the list, including when',
    '         it is drawn out with repeated letters, split by dots, spaces or',
    '         symbols, written with diacritics, or spelled in Latin letters.',
    'ALLOW  - it carries none of them.',
    'UNSURE - it is close enough that a person should look at it.',
    'Never explain. Never add punctuation. One word.'
  ].join('\n');
}

function parseVerdict(raw) {
  const word = String(raw || '').trim().toUpperCase();
  if (word.indexOf('BLOCK') === 0) return 'BLOCK';
  if (word.indexOf('ALLOW') === 0) return 'ALLOW';
  return 'UNSURE';
}

async function underAskLimit(env, uid) {
  const bucket = 'ask:' + uid + ':' + Math.floor(Date.now() / ASK.WINDOW);
  const raw = await env.SUBS.get(bucket);
  const used = parseInt(raw || '0', 10) || 0;
  if (used >= ASK.LIMIT) return false;
  await env.SUBS.put(bucket, String(used + 1), { expirationTtl: ASK.WINDOW / 1000 * 2 });
  return true;
}

/* a conversation id is two account ids: never trust the shape, only what the
   rules will let the caller read anyway */
function safeConv(value) {
  const v = String(value || '').trim();
  return /^[A-Za-z0-9_-]{8,80}$/.test(v) ? v : '';
}

function buildAskPrompt(lines, opts) {
  opts = opts || {};
  const ar = opts.lang !== 'en';
  const q = String(opts.q || '').slice(0, 300);
  const system = ar
    ? 'انت بتدور في رسايل شات صغير على الرسالة اللي الشخص قصده.\n' +
      'هتاخد سؤال بالعامية ورسايل مرقّمة، وترجّع أرقام الرسايل اللي فعلاً بتجاوب على السؤال، حتى لو الكلمات مختلفة.\n' +
      'قواعدك:\n' +
      '1. المعنى أهم من الكلمات: "الفيديو اللي روكا بعتت عنه في الخناقة" يعني رسالة فيها لينك فيديو وحوالينها كلام خناقة.\n' +
      '2. لو مفيش رسالة بتجاوب، ارجع مصفوفة فاضية.\n' +
      '3. أقصى 6 نتايج، الأقرب للسؤال الأول.\n' +
      '4. ردك JSON بس، من غير أي كلام حواليه: [{"n": 12, "why": "سطر واحد"}]\n' +
      '5. الـwhy سطر واحد قصير يقول ليه الرسالة دي هي المطلوبة.'
    : 'You are searching a small chat for the message the person means.\n' +
      'You get a plain-language question and numbered messages, and you return the numbers of the messages that actually answer it, even when the words differ.\n' +
      'Rules:\n' +
      '1. Meaning beats words: "the video Roka sent about the fight" means a message with a video link and the argument around it.\n' +
      '2. If nothing answers it, return an empty array.\n' +
      '3. At most 6 results, closest first.\n' +
      '4. Answer with JSON only, nothing around it: [{"n": 12, "why": "one line"}]\n' +
      '5. The why is one short line saying why that message is the one.';

  let kept = lines.slice();
  const render = (list) => list.map((l, i) => (i + 1) + '. ' + l.who + ': ' + l.text).join('\n');
  let transcript = render(kept);
  while (transcript.length > ASK.MAX_CHARS && kept.length > 20) {
    kept = kept.slice(Math.ceil(kept.length / 10));
    transcript = render(kept);
  }
  const user = (ar ? 'السؤال: ' : 'The question: ') + q +
    '\n\n' + (ar ? 'الرسايل:\n' : 'The messages:\n') + transcript +
    '\n\n' + (ar ? 'رجّع الـJSON بس.' : 'Return the JSON only.');
  return { system, user };
}

/* the model is asked for JSON and usually gives it; when it wraps the array in
   prose or answers as a numbered list, the numbers are still the answer */
function parsePicks(raw, max) {
  const out = [];
  const text = String(raw || '');
  const a = text.indexOf('['), b = text.lastIndexOf(']');
  let arr = null;
  if (a !== -1 && b > a) { try { arr = JSON.parse(text.slice(a, b + 1)); } catch (e) { arr = null; } }
  if (!Array.isArray(arr)) {
    arr = [];
    const re = /(?:^|\n)\s*#?(\d{1,4})\s*[-:.)]?\s*(.*)/g;
    let m;
    while ((m = re.exec(text)) !== null) arr.push({ n: Number(m[1]), why: m[2] });
  }
  for (const it of arr) {
    const n = Number(it && (it.n != null ? it.n : it.index));
    if (!Number.isFinite(n) || n < 1 || n > max) continue;
    if (out.some((x) => x.n === n)) continue;
    const why = String((it && (it.why || it.reason || '')) || '').replace(/\s+/g, ' ').trim().slice(0, 160);
    out.push({ n, why });
    if (out.length >= ASK.MAX_MATCHES) break;
  }
  return out;
}

/* one entry per provider. Adding one is this object plus SUMMARY_PROVIDER. */
const PROVIDERS = {
  gemini: {
    name: 'gemini',
    key: (env) => String((env && env.GEMINI_API_KEY) || ''),
    model: (env) => String((env && env.GEMINI_MODEL) || 'gemini-3.5-flash-lite'),
    async ask(env, prompt) {
      const model = this.model(env);
      const generationConfig = { temperature: 0.35, topP: 0.9, maxOutputTokens: 800 };
      /* 2.5-flash thinks before it answers unless told not to: a recap of one
         chat does not need it, and the thinking time is what a person on a
         phone feels */
      if (/^gemini-2\.5/.test(model)) generationConfig.thinkingConfig = { thinkingBudget: 0 };
      const res = await fetch('https://generativelanguage.googleapis.com/v1beta/models/' +
        encodeURIComponent(model) + ':generateContent', {
        method: 'POST',
        headers: { 'content-type': 'application/json', 'x-goog-api-key': this.key(env) },
        body: JSON.stringify({
          systemInstruction: { parts: [{ text: prompt.system }] },
          contents: [{ role: 'user', parts: [{ text: prompt.user }] }],
          generationConfig
        })
      });
      if (!res.ok) {
        throw new HttpError(res.status === 429 ? 429 : 502, res.status === 429 ? 'summary_busy' : 'summary_failed');
      }
      const data = await res.json();
      const cand = (data.candidates || [])[0] || {};
      const parts = (cand.content && cand.content.parts) || [];
      return parts.map((p) => String(p.text || '')).join('').trim();
    }
  }
};

function providerFor(env) {
  const want = String((env && env.SUMMARY_PROVIDER) || 'gemini').toLowerCase();
  return PROVIDERS[want] || PROVIDERS.gemini;
}

/* the same table the page reads, checked here as well: the client gate is the
   one a person sees, this one is the one a direct call meets. A feature the
   table does not mention stays open (Free), and a read that fails is not a
   refusal — the page already asked, and a rules change must not break it. */
/* V64 - the opening week's deadline (now Thursday 31 December 2026, 22:00Z),
   in the server's own clock */
const PROMO_END = 1798754400000;

async function planAllows(env, token, uid, key) {
  const c = cfgOf(env);
  if (uid === c.OWNER_UID) return true;
  try {
    const acct = await fsGet(env, 'accounts/' + encodeURIComponent(uid), token);
    /* V64 - the opening week, the same instant the rules use
       (2026-12-28T22:00:00Z): everybody is on the top plan until it passes. */
    const tier = Date.now() < PROMO_END ? 'max'
      : (acct && (acct.data.tier === 'pro' || acct.data.tier === 'max') ? acct.data.tier : 'free');
    const plans = await fsGet(env, 'settings/plans', token);
    const flags = plans && plans.data && plans.data.flags;
    const row = flags && flags[key || 'summary'];
    if (!row || typeof row !== 'object') return true;
    return !!row[tier];
  } catch (e) { return true; }
}

/* the two callers name their own row in the table */
async function planAllowsSummary(env, token, uid) {
  return planAllows(env, token, uid, 'summary');
}

/* the summary is kept in the reader's own inbox, written with his token, so
   the rules can prove whose it is. A failed write is not a lost summary: the
   caller still gets the text back. */
async function saveSummary(env, token, rec) {
  /* summaries/<uid>/items: a subcollection is scoped by its own path, so a list
     query from the page can never reach somebody else's inbox */
  const url = fsUrl(env, 'summaries/' + encodeURIComponent(rec.uid) + '/items') +
    '?documentId=' + encodeURIComponent(rec.id);
  const fields = {
    uid: { stringValue: String(rec.uid) },
    text: { stringValue: String(rec.text).slice(0, 8000) },
    name: { stringValue: String(rec.name || '') },
    lang: { stringValue: rec.lang === 'en' ? 'en' : 'ar' },
    model: { stringValue: String(rec.model || '') },
    count: { integerValue: String(rec.count | 0) },
    from: { timestampValue: new Date(rec.from).toISOString() },
    to: { timestampValue: new Date(rec.to).toISOString() },
    createdAt: { timestampValue: new Date().toISOString() }
  };
  const res = await fetch(url, {
    method: 'POST',
    headers: { Authorization: 'Bearer ' + token, 'content-type': 'application/json' },
    body: JSON.stringify({ fields })
  });
  return res.ok;
}

/* ---------------- routes ---------------- */

function corsFor(request, env) {
  const c = cfgOf(env);
  const allowed = String(c.ALLOWED_ORIGIN || '').split(',').map((s) => s.trim()).filter(Boolean);
  const origin = request.headers.get('origin') || '';
  const pick = allowed.includes(origin) ? origin : (allowed[0] || '*');
  return {
    'access-control-allow-origin': pick,
    'access-control-allow-methods': 'GET, POST, DELETE, OPTIONS',
    'access-control-allow-headers': 'authorization, content-type',
    'access-control-max-age': '86400',
    vary: 'Origin'
  };
}

async function readJson(request) {
  try { return await request.json(); } catch (e) { throw new HttpError(400, 'bad_json'); }
}

export default {
  async fetch(request, env) {
    const cors = corsFor(request, env);
    const url = new URL(request.url);
    const route = url.pathname.replace(/\/+$/, '') || '/';
    /* every route below reads config and secrets through c; without this
       line /ai and /turn threw "c is not defined" before they could answer */
    const c = cfgOf(env);
    if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors });

    try {
      if (!env || !env.SUBS) return json({ error: 'kv_missing' }, 500, cors);

      if (request.method === 'GET' && (route === '/vapid' || route === '/key')) {
        const v = await ensureVapid(env);
        return json({ key: v.pub, alg: 'ES256' }, 200, Object.assign({ 'cache-control': 'public, max-age=300' }, cors));
      }

      if (request.method === 'GET' && route === '/') {
        return json({ ok: true, service: 'nokveth-push' }, 200, cors);
      }

      /* the assistant's door: the gateway key lives here as a Worker secret and
         never in the page. Only a signed-in visitor gets through, and only the
         site's own origin may call it, so the key cannot be borrowed by a
         stranger who reads the source. */
      if (request.method === 'POST' && (route === '/ai' || route === '/ai/chat/completions')) {
        if (!env.AI_GATEWAY_KEY) return json({ error: 'ai_key_missing' }, 501, cors);
        const who = await verifyIdToken(bearer(request), env);
        const body = await request.text();
        const target = String(c.AI_GATEWAY_URL || 'https://shinigami-gateway.abdallah-mohamed2910.workers.dev/v1/chat/completions');
        /* the gateway is a service binding when one is configured: a Worker
           fetching its own account's workers.dev host is refused (1042), which
           is what broke /ai the first time. The plain fetch stays as the
           fallback for a deploy that has no binding. */
        const up = env.GATEWAY
          ? await env.GATEWAY.fetch(target, {
              method: 'POST',
              headers: { 'content-type': 'application/json', authorization: 'Bearer ' + env.AI_GATEWAY_KEY, origin: 'https://nokveth.podu.dev' },
              body
            })
          : await fetch(target, {
              method: 'POST',
              headers: { 'content-type': 'application/json', authorization: 'Bearer ' + env.AI_GATEWAY_KEY, origin: 'https://nokveth.podu.dev' },
              body
            });
        const out = new Headers(cors);
        out.set('content-type', up.headers.get('content-type') || 'application/json');
        /* the search's own findings travel to the page: the video it picked,
           and any picture it found, so the chat can add the song without
           guessing and draw the picture without a second call */
        out.set('access-control-expose-headers', 'X-YouTube-Id, X-YouTube-Url, X-YouTube-Title, X-Image-Url, X-Image-Page, X-Video-Url, X-Video-Page');
        ['x-youtube-id', 'x-youtube-url', 'x-youtube-title', 'x-image-url', 'x-image-page', 'x-video-url', 'x-video-page'].forEach((h) => {
          const v = up.headers.get(h);
          if (v) out.set(h, v);
        });
        return new Response(await up.text(), { status: up.status, headers: out });
      }

      /* the channel index: the gateway holds the posts, the key stays here.
         Same door as /ai - a signed-in account, and the site's own origin. */
      if (request.method === 'GET' && route === '/search') {
        const who = await verifyIdToken(bearer(request), env);
        if (!who) return json({ error: 'no_token' }, 401, cors);
        const qs = url.searchParams.toString();
        const target = String(c.SEARCH_URL || 'https://shinigami-gateway.abdallah-mohamed2910.workers.dev/search');
        let up;
        try {
          const headers = { authorization: 'Bearer ' + env.AI_GATEWAY_KEY, accept: 'application/json', origin: 'https://nokveth.podu.dev' };
          up = env.GATEWAY
            ? await env.GATEWAY.fetch(target + (qs ? '?' + qs : ''), { headers })
            : await fetch(target + (qs ? '?' + qs : ''), { headers });
        } catch (e) {
          return json({ error: 'search_failed', detail: String(e && e.message || e) }, 502, cors);
        }
        const out = new Headers(cors);
        out.set('content-type', up.headers.get('content-type') || 'application/json');
        out.set('cache-control', 'no-store');
        return new Response(await up.text(), { status: up.status, headers: out });
      }

      /* short-lived TURN credentials: metered's API mints them here, so no
         static credential is ever published in the page. Without the secret
         the client is told plainly and falls back to STUN. */
      /* V66 - a TURN credential is minted for a caller, so the caller has to
         be one of ours. Without this line the route hands a relay credential
         to anybody on the internet: the key stays on the server, but the door
         it opens is the owner's metered quota, and the same hole the static
         credential had comes back through it. */
      if (request.method === 'GET' && route === '/turn') {
        const who = await verifyIdToken(bearer(request), env);
        if (!(await underBucket(env, 'turn', who.uid, TURN_DAY_LIMIT, DAY_MS))) {
          return json({ error: 'too_many', iceServers: [] }, 429, cors);
        }
        const key = env.METERED_API_KEY;
        const domain = String(c.METERED_DOMAIN || 'global.relay.metered.ca');
        if (!key) return json({ error: 'turn_missing', iceServers: [] }, 200, cors);
        const r = await fetch('https://' + domain + '/api/v1/turn/credentials?apiKey=' + encodeURIComponent(key));
        if (!r.ok) return json({ error: 'turn_failed', iceServers: [] }, 200, cors);
        const list = await r.json().catch(() => []);
        return json({ iceServers: Array.isArray(list) ? list : [] }, 200, Object.assign({ 'cache-control': 'no-store' }, cors));
      }

      if (request.method === 'POST' && route === '/sub') {
        const who = await verifyIdToken(bearer(request), env);
        const body = await readJson(request);
        const key = await saveSub(env, who.uid, body.subscription, body.ua || request.headers.get('user-agent'));
        return json({ ok: true, key: key.slice(-12) }, 200, cors);
      }

      if ((request.method === 'DELETE' && route === '/sub') || (request.method === 'POST' && route === '/unsub')) {
        const who = await verifyIdToken(bearer(request), env);
        const body = await readJson(request);
        const endpoint = String(body.endpoint || (body.subscription && body.subscription.endpoint) || '');
        await dropSub(env, who.uid, endpoint);
        return json({ ok: true }, 200, cors);
      }

      /* how many devices this account has on the relay: the app shows it, so
         "is it even subscribed" has an answer */
      if (request.method === 'GET' && route === '/me') {
        const who = await verifyIdToken(bearer(request), env);
        const subs = await subsOf(env, who.uid);
        return json({ ok: true, uid: who.uid, devices: subs.length }, 200, cors);
      }

      /* the upload signature: Cloudinary's API secret lives here as a Worker
         secret, and the page only ever receives one signature for one upload.
         Without this, the unsigned preset let anybody upload into the account. */
      if (request.method === 'POST' && route === '/sign') {
        const token = bearer(request);
        const who = await verifyIdToken(token, env);
        /* A signature is for a live member, not for anybody who can hold a
           token. Sign-up takes any address, needs no verification and has no
           cap, so "valid token" alone let a throwaway account mint uploads
           against the owner's Cloudinary account. The profile is read with
           the caller's own token, so the rules answer for it. */
        const me = await fsGet(env, 'accounts/' + encodeURIComponent(who.uid), token);
        if (!me) throw new HttpError(403, 'not_a_member');
        /* an account in its first hour is the shape of an abuse run, not of a
           person: five files, then the normal ceiling applies. The clock is
           the Worker's own first sighting, not the profile's createdAt: a
           client writes that field and could date itself to 1970. */
        const seenKey = 'first:' + who.uid;
        let firstAt = parseInt((await env.SUBS.get(seenKey)) || '0', 10) || 0;
        if (!firstAt) { firstAt = Date.now(); await env.SUBS.put(seenKey, String(firstAt)); }
        const age = Date.now() - firstAt;
        if (age < NEW_ACCOUNT_MS
          && !(await underBucket(env, 'signnew', who.uid, SIGN_NEW_LIMIT, NEW_ACCOUNT_MS))) {
          return json({ error: 'too_many' }, 429, cors);
        }
        if (!(await underBucket(env, 'signday', who.uid, SIGN_DAY_LIMIT, DAY_MS))) {
          return json({ error: 'too_many' }, 429, cors);
        }
        if (!(await underSignLimit(env, who.uid))) return json({ error: 'too_many' }, 429, cors);
        const c = cfgOf(env);
        if (!c.CLOUDINARY_API_SECRET || !c.CLOUDINARY_API_KEY || !c.CLOUDINARY_CLOUD) {
          return json({ error: 'sign_missing' }, 503, cors);
        }
        const body = await readJson(request);
        const timestamp = Math.floor(Date.now() / 1000);
        const folder = String(body.folder || 'nokveth').replace(/[^A-Za-z0-9_\/-]/g, '').slice(0, 60) || 'nokveth';
        const params = { folder, timestamp };
        const toSign = Object.keys(params).sort().map((k) => k + '=' + params[k]).join('&');
        const signature = await sha1hex(toSign + c.CLOUDINARY_API_SECRET);
        return json({ cloud: c.CLOUDINARY_CLOUD, apiKey: c.CLOUDINARY_API_KEY, timestamp, folder, signature }, 200, cors);
      }

      /* the GIF tab's proxy: GIPHY's key stays here and the page gets GIPHY's
         own JSON back unchanged, so the client needs no translation layer.
         Three calls, the same three the tab makes:
           GET /giphy/search?q=&limit=&offset=&rating=&lang=
           GET /giphy/trending?limit=&offset=&rating=
           GET /giphy/categories?limit=
         Every one of them needs the caller's Firebase ID token. */
      if (request.method === 'GET' && (route === '/giphy' || route.indexOf('/giphy/') === 0)) {
        const who = await verifyIdToken(bearer(request), env);
        const c = cfgOf(env);
        if (!c.GIPHY_API_KEY) return json({ error: 'giphy_key_missing' }, 503, cors);
        const sub = route.replace(/^\/giphy\/?/, '');
        const which = sub === '' ? 'trending' : sub;
        if (which !== 'search' && which !== 'trending' && which !== 'categories') {
          return json({ error: 'bad_kind' }, 400, cors);
        }
        if (which === 'search' && !String(url.searchParams.get('q') || '').trim()) {
          return json({ error: 'no_q' }, 400, cors);
        }
        const up = new URL('https://api.giphy.com/v1/gifs/' + which);
        up.searchParams.set('api_key', c.GIPHY_API_KEY);
        const pass = which === 'categories' ? ['limit', 'offset'] : ['q', 'limit', 'offset', 'rating', 'lang'];
        for (const k of pass) {
          const v = url.searchParams.get(k);
          if (v) up.searchParams.set(k, String(v).slice(0, 120));
        }
        if (!up.searchParams.get('limit')) up.searchParams.set('limit', which === 'categories' ? '12' : '30');
        if (which !== 'categories' && !up.searchParams.get('rating')) up.searchParams.set('rating', 'pg-13');
        const g = await fetch(up.toString(), { headers: { accept: 'application/json' } });
        const text = await g.text();
        return new Response(text, {
          status: g.status,
          headers: Object.assign({ 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' }, cors)
        });
      }

      if (request.method === 'POST' && route === '/notify') {
        const who = await verifyIdToken(bearer(request), env);
        if (!(await underNotifyLimit(env, who.uid))) return json({ error: 'too_many' }, 429, cors);
        const body = await readJson(request);
        const plan = await planFor(env, String(body.kind || ''), body, who.uid, bearer(request));
        if (!plan.to.length) return json({ ok: true, people: 0, sent: 0 }, 200, cors);
        const result = await deliver(env, plan);
        return json(Object.assign({ ok: true }, result), 200, cors);
      }

      /* the recap of the room: the client names the window, the Worker reads
         the room and asks the model, the summary lands in the caller's own
         inbox as a document only he can read */
      if (request.method === 'POST' && route === '/summary') {
        const who = await verifyIdToken(bearer(request), env);
        const provider = providerFor(env);
        if (!provider.key(env)) return json({ error: 'summary_key_missing' }, 503, cors);
        if (!(await planAllowsSummary(env, bearer(request), who.uid))) {
          return json({ error: 'summary_plan' }, 403, cors);
        }
        const body = await readJson(request);
        const lang = body.lang === 'en' ? 'en' : 'ar';
        const since = clampSince(body.since);
        const name = String(body.name || '').trim().slice(0, 60);
        if (!(await underSummaryLimit(env, who.uid))) return json({ error: 'too_many' }, 429, cors);

        const conv = safeConv(body.conv);
        const docs = await fsSince(env, bearer(request), since, SUMMARY.MAX_MESSAGES, conv);
        const lines = summaryLines(docs, lang);
        if (!lines.length) return json({ ok: true, empty: true, count: 0, from: since }, 200, cors);

        const prompt = buildSummaryPrompt(lines, {
          lang, name, truncated: docs.length >= SUMMARY.MAX_MESSAGES
        });
        const text = await provider.ask(env, prompt);
        if (!text) return json({ error: 'summary_empty' }, 502, cors);

        const now = Date.now();
        const id = 's' + now.toString(36) + Math.random().toString(36).slice(2, 8);
        const saved = await saveSummary(env, bearer(request), {
          id, uid: who.uid, text, from: since, to: now, conv,
          count: lines.length, name, lang, model: provider.model(env)
        });
        return json({ ok: true, id, saved, text, count: lines.length, from: since, to: now, conv }, 200, cors);
      }

      if (request.method === 'POST' && route === '/ask') {
        const who = await verifyIdToken(bearer(request), env);
        /* V65 - smart search is the plans table's 'palette' row, and the page's
           own gate is not a gate: a request that never went through the button
           meets the same answer here. Same table, same reader as /summary. */
        if (!(await planAllows(env, bearer(request), who.uid, 'smartSearch'))) {
          return json({ error: 'ask_plan' }, 403, cors);
        }
        const provider = providerFor(env);
        if (!provider.key(env)) return json({ error: 'ask_key_missing' }, 503, cors);
        const body = await readJson(request);
        const q = String(body.q || '').replace(/\s+/g, ' ').trim().slice(0, 300);
        if (!q) return json({ error: 'ask_empty' }, 400, cors);
        if (!(await underAskLimit(env, who.uid))) return json({ error: 'too_many' }, 429, cors);
        const lang = body.lang === 'en' ? 'en' : 'ar';
        const conv = safeConv(body.conv);
        const since = clampSince(body.since);
        const docs = await fsSince(env, bearer(request), since, ASK.MAX_MESSAGES, conv);
        const lines = summaryLines(docs, lang, ASK.PER_MESSAGE);
        if (!lines.length) return json({ ok: true, count: 0, matches: [], from: since, to: Date.now() }, 200, cors);
        const prompt = buildAskPrompt(lines, { q, lang });
        const raw = await provider.ask(env, prompt);
        const picks = parsePicks(raw, lines.length);
        const matches = picks.map((p) => {
          const l = lines[p.n - 1];
          if (!l) return null;
          return { id: l.id, at: l.at, who: l.who, text: l.text, why: p.why };
        }).filter(Boolean);
        return json({ ok: true, count: matches.length, matches, from: since, to: Date.now(), model: provider.model(env) }, 200, cors);
      }

      if (request.method === 'POST' && route === '/moderate') {
        const who = await verifyIdToken(bearer(request), env);
        const provider = providerFor(env);
        /* no key, no second look: the page's own filter is the one that runs */
        if (!provider.key(env)) return json({ verdict: 'UNSURE', why: 'no_key' }, 200, cors);
        const body = await readJson(request);
        const text = String(body.text || '').slice(0, MOD.MAX_TEXT);
        if (!text.trim()) return json({ verdict: 'ALLOW' }, 200, cors);
        if (!(await underModerateLimit(env, who.uid))) return json({ verdict: 'UNSURE', why: 'too_many' }, 200, cors);
        let words = [];
        try {
          const mod = await fsGet(env, 'settings/moderation', bearer(request));
          words = (mod && mod.data && Array.isArray(mod.data.blockedWords)) ? mod.data.blockedWords : [];
        } catch (e) { words = []; }
        const list = words.filter((w) => typeof w === 'string' && w.trim()).join('\n');
        if (!list) return json({ verdict: 'ALLOW', why: 'empty_list' }, 200, cors);
        const raw = await provider.ask(env, { system: moderationSystem(list), user: text });
        return json({ verdict: parseVerdict(raw), model: provider.model(env) }, 200, cors);
      }

      return json({ error: 'not_found' }, 404, cors);
    } catch (err) {
      const status = err && err.status ? err.status : 500;
      return json({ error: (err && err.code) || 'failed' }, status, cors);
    }
  }
};

/* the tests next door import these; a dashboard paste is unaffected */
export const __test = {
  b64u, unb64u, encryptPayload, verifyIdToken, ensureVapid, vapidHeaders,
  planFor, saveSub, deliver, endpointOk, previewOf, mem,
  SUMMARY, ASK, clampSince, summaryLines, buildSummaryPrompt, buildAskPrompt, parsePicks, safeConv, providerFor, PROVIDERS,
  underSummaryLimit, planAllowsSummary
};
