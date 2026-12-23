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
 *
 * No secret of the owner's is used anywhere. The Firebase ID token the client
 * already holds is checked against Google's public signing keys, and the
 * Firestore documents are read with that same token, so the rules decide who
 * may read what. The VAPID key pair is made here on the first request and kept
 * in KV; only its public half ever leaves this Worker.
 *
 * Bindings (Settings -> Variables):
 *   KV namespace   SUBS                  (required)
 *   SUBS var       FIREBASE_PROJECT_ID   default nokveth-chat
 *   SUBS var       OWNER_UID             default the owner account
 *   SUBS var       VAPID_SUB             default mailto:noreply@nokveth.podu.dev
 *   SUBS var       ALLOWED_ORIGIN        default https://nokveth.podu.dev
 */

const DEFAULTS = {
  FIREBASE_PROJECT_ID: 'nokveth-chat',
  OWNER_UID: 'PFs2SwBkwGOUlOq1bmOnMzRZH8G2',
  VAPID_SUB: 'mailto:noreply@nokveth.podu.dev',
  ALLOWED_ORIGIN: 'https://nokveth.podu.dev'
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
  return ar ? 'أرسل ' + word : 'Sent ' + word;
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
      body: (ar ? who + ' بيتصل بيك' : who + ' is calling') + (call.data.mode === 'video' ? (ar ? ' (فيديو)' : ' (video)') : ''),
      data: { call: body.callId, from: uid, name: who, mode: call.data.mode || 'audio' },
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
      title: ar ? 'مكالمة في الغرفة' : 'Room call',
      body: ar ? who + ' فتح مكالمة في الغرفة' : who + ' started a room call',
      data: { call: body.callId, from: uid, name: who, mode: call.data.mode || 'audio' },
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

      if (request.method === 'POST' && route === '/notify') {
        const who = await verifyIdToken(bearer(request), env);
        if (!(await underNotifyLimit(env, who.uid))) return json({ error: 'too_many' }, 429, cors);
        const body = await readJson(request);
        const plan = await planFor(env, String(body.kind || ''), body, who.uid, bearer(request));
        if (!plan.to.length) return json({ ok: true, people: 0, sent: 0 }, 200, cors);
        const result = await deliver(env, plan);
        return json(Object.assign({ ok: true }, result), 200, cors);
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
  planFor, saveSub, deliver, endpointOk, previewOf, mem
};
