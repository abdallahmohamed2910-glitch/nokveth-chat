/* Local tests for worker.js — node test.mjs
 * No network, no Cloudflare account: KV, Google's keys, Firestore and the
 * phone's push endpoint are all stood up here. The push body is decrypted the
 * way a browser does (RFC 8291 / RFC 8188), so a wrong byte anywhere in the
 * encryption fails loudly instead of silently producing an unreadable push.
 */
import worker, { __test } from './worker.js';

let pass = 0, fail = 0;
function ok(name, cond, extra) {
  if (cond) { pass++; console.log('  ok   ' + name); }
  else { fail++; console.log('  FAIL ' + name + (extra ? '  -> ' + extra : '')); }
}
const b64u = (b) => Buffer.from(new Uint8Array(b)).toString('base64url');
const unb64u = (s) => new Uint8Array(Buffer.from(String(s), 'base64url'));
const utf8 = (s) => new TextEncoder().encode(s);
const cat = (...p) => { const o = new Uint8Array(p.reduce((n, x) => n + x.length, 0)); let a = 0; for (const x of p) { o.set(x, a); a += x.length; } return o; };

/* ---- a KV namespace ---- */
function makeKV() {
  const map = new Map();
  return {
    map,
    async get(k) { return map.has(k) ? map.get(k) : null; },
    async put(k, v) { map.set(k, v); },
    async delete(k) { map.delete(k); },
    async list({ prefix = '', limit = 1000 } = {}) {
      return { keys: [...map.keys()].filter((k) => k.startsWith(prefix)).slice(0, limit).map((name) => ({ name })) };
    }
  };
}

/* ---- Google's public keys + a signed ID token ---- */
const rsa = await crypto.subtle.generateKey(
  { name: 'RSASSA-PKCS1-v1_5', modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: 'SHA-256' },
  true, ['sign', 'verify']
);
const rsaJwk = await crypto.subtle.exportKey('jwk', rsa.publicKey);

async function idToken(uid, over) {
  const head = b64u(utf8(JSON.stringify({ alg: 'RS256', kid: 'kid-1', typ: 'JWT' })));
  const claims = Object.assign({
    aud: 'nokveth-chat', iss: 'https://securetoken.google.com/nokveth-chat',
    sub: uid, name: 'Abd', exp: Math.floor(Date.now() / 1000) + 3600
  }, over || {});
  const body = b64u(utf8(JSON.stringify(claims)));
  const sig = await crypto.subtle.sign({ name: 'RSASSA-PKCS1-v1_5' }, rsa.privateKey, utf8(head + '.' + body));
  return head + '.' + body + '.' + b64u(sig);
}

/* ---- the phone: subscription keys + a decryptor ---- */
const ua = await crypto.subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, true, ['deriveBits']);
const uaPub = new Uint8Array(await crypto.subtle.exportKey('raw', ua.publicKey));
const authSecret = crypto.getRandomValues(new Uint8Array(16));

async function decryptPush(body, endpointRecord) {
  const priv = endpointRecord.priv;
  const uaPub = endpointRecord.pub;
  const buf = new Uint8Array(body);
  const salt = buf.slice(0, 16);
  const idlen = buf[20];
  const keyid = buf.slice(21, 21 + idlen);
  const data = buf.slice(21 + idlen);
  const ephKey = await crypto.subtle.importKey('raw', keyid, { name: 'ECDH', namedCurve: 'P-256' }, false, []);
  const shared = new Uint8Array(await crypto.subtle.deriveBits({ name: 'ECDH', public: ephKey }, priv, 256));
  const ikm = await crypto.subtle.importKey('raw', shared, 'HKDF', false, ['deriveBits']);
  const prk = new Uint8Array(await crypto.subtle.deriveBits({
    name: 'HKDF', hash: 'SHA-256', salt: endpointRecord.auth,
    info: cat(utf8('WebPush: info'), new Uint8Array([0]), uaPub, keyid)
  }, ikm, 256));
  const prkKey = await crypto.subtle.importKey('raw', prk, 'HKDF', false, ['deriveBits']);
  const cek = new Uint8Array(await crypto.subtle.deriveBits({
    name: 'HKDF', hash: 'SHA-256', salt, info: cat(utf8('Content-Encoding: aes128gcm'), new Uint8Array([0]))
  }, prkKey, 128));
  const nonce = new Uint8Array(await crypto.subtle.deriveBits({
    name: 'HKDF', hash: 'SHA-256', salt, info: cat(utf8('Content-Encoding: nonce'), new Uint8Array([0]))
  }, prkKey, 96));
  const aes = await crypto.subtle.importKey('raw', cek, 'AES-GCM', false, ['decrypt']);
  const plain = new Uint8Array(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: nonce, tagLength: 128 }, aes, data));
  let end = plain.length;
  while (end > 0 && plain[end - 1] === 0) end--;
  if (plain[end - 1] !== 2) throw new Error('no last-record delimiter');
  return JSON.parse(new TextDecoder().decode(plain.slice(0, end - 1)));
}

/* ---- the world the worker sees ---- */
const pushes = [];
const secrets = new Map();
let deadEndpoint = '';
const fs = {
  'conversations/c1/messages/m1': { uid: 'u1', to: 'u2', author: 'Abd', text: 'hello there' },
  'conversations/c1/messages/m9': { uid: 'other', to: 'u2', author: 'X', text: 'not mine' },
  'messages/g1': { uid: 'u1', author: 'Abd', text: '', media: { kind: 'image' } },
  /* the broadcast now asks the profile itself: a removed account keeps its
     login, so a valid token is not a live member */
  'accounts/u1': { name: 'Abd', nameKey: 'abd', tier: 'free' },
  'rooms/r1': { members: ['u1', 'u3'], ownerUid: 'u1' },
  'rooms/r1/messages/rm1': { uid: 'u1', author: 'Abd', text: 'room hi' },
  'calls/k1': { members: ['u1', 'u2'], names: ['Abd', 'Sara'], callerUid: 'u1' },
  'calls/k2': { members: ['u1'], names: ['Abd'], hostUid: 'u1', room: 'general', kind: 'room' }
};
/* a document the way Firestore answers it: booleans stay booleans and maps
   stay maps, because the plans table is a map of booleans and a stringified
   "false" would quietly pass for a yes */
function enc(v) {
  if (typeof v === 'string') return { stringValue: v };
  if (typeof v === 'boolean') return { booleanValue: v };
  if (typeof v === 'number') return { integerValue: String(v) };
  if (Array.isArray(v)) return { arrayValue: { values: v.map(enc) } };
  if (v && typeof v === 'object') {
    const f = {};
    for (const [a, b] of Object.entries(v)) f[a] = enc(b);
    return { mapValue: { fields: f } };
  }
  return { nullValue: null };
}

function fsDoc(path) {
  const key = decodeURIComponent(path.replace('/v1/projects/nokveth-chat/databases/(default)/documents/', '').replace(/^\/documents\//, ''));
  if (key === 'members') {
    return { documents: [{ name: 'projects/x/databases/(default)/documents/members/u2' }, { name: 'projects/x/databases/(default)/documents/members/u1' }] };
  }
  const doc = fs[key];
  if (!doc) return null;
  const fields = {};
  for (const [k, v] of Object.entries(doc)) fields[k] = enc(v);
  return { name: 'projects/x/databases/(default)/documents/' + key, fields };
}

/* ---- the room, and the model ---- */
const room = [
  { id: 'r1', author: 'Sara', text: 'هنقفل الحساب بكرة الساعة 9', createdAt: '2026-12-22T20:00:00.000Z' },
  { id: 'r2', author: 'Mona', text: 'تمام', createdAt: '2026-12-22T20:01:00.000Z' },
  { id: 'r3', author: 'Sara', text: 'عبدالله، انت هتاخد اللينك؟', createdAt: '2026-12-22T20:02:00.000Z' },
  { id: 'r4', author: 'Khaled', text: 'ويسبر', whisper: true, createdAt: '2026-12-22T20:03:00.000Z' },
  { id: 'r5', author: 'Khaled', text: 'محروقة', burn: true, createdAt: '2026-12-22T20:04:00.000Z' },
  { id: 'r6', author: 'Khaled', text: 'اتمسحت', deleted: true, createdAt: '2026-12-22T20:05:00.000Z' },
  { id: 'r7', author: 'Mona', text: '', media: { kind: 'image' }, createdAt: '2026-12-22T20:06:00.000Z' }
];
let geminiPrompts = [];
let geminiAnswer = '• سارة قالت إن الحساب هيتقفل بكرة 9.\n• سارة سألت عن اللينك.';
let geminiStatus = 200;
const saved = [];

let lastRunQueryUrl = '';
globalThis.fetch = async (url, init = {}) => {
  const u = String(url);
  if (u.includes(':runQuery')) lastRunQueryUrl = u;
  if (u.includes(':runQuery')) {
    const q = JSON.parse(init.body).structuredQuery;
    const since = Date.parse(q.where.fieldFilter.value.timestampValue);
    const rows = room
      .filter((m) => Date.parse(m.createdAt) > since)
      .sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt))
      .slice(0, q.limit)
      .map((m) => {
        const fields = { author: { stringValue: m.author }, createdAt: { timestampValue: m.createdAt } };
        if (m.text !== undefined) fields.text = { stringValue: m.text };
        if (m.media) fields.media = { mapValue: { fields: { kind: { stringValue: m.media.kind } } } };
        if (m.whisper) fields.whisper = { booleanValue: true };
        if (m.burn) fields.burn = { booleanValue: true };
        if (m.deleted) fields.deleted = { booleanValue: true };
        return { document: { name: 'projects/x/databases/(default)/documents/messages/' + m.id, fields } };
      });
    return new Response(JSON.stringify(rows), { status: 200 });
  }
  if (u.includes('generativelanguage.googleapis.com')) {
    geminiPrompts.push(JSON.parse(init.body));
    if (geminiStatus !== 200) return new Response('{"error":{"code":429}}', { status: geminiStatus });
    return new Response(JSON.stringify({ candidates: [{ content: { parts: [{ text: geminiAnswer }] } }] }), { status: 200 });
  }
  if (u.includes('/documents/summaries')) {
    saved.push(JSON.parse(init.body));
    return new Response(JSON.stringify({ name: 'projects/x/databases/(default)/documents/summaries/1' }), { status: 200 });
  }
  if (u.includes('securetoken@system.gserviceaccount.com')) {
    return new Response(JSON.stringify({ keys: [Object.assign({ kid: 'kid-1', use: 'sig', alg: 'RS256' }, { kty: rsaJwk.kty, n: rsaJwk.n, e: rsaJwk.e })] }), { status: 200 });
  }
  if (u.includes('firestore.googleapis.com')) {
    const path = u.split('/documents/')[1].split('?')[0];
    const doc = fsDoc('/documents/' + path);
    if (!doc) return new Response('{"error":{"code":404}}', { status: 404 });
    return new Response(JSON.stringify(doc), { status: 200 });
  }
  if (u.startsWith('https://fcm.googleapis.com/')) {
    if (u === deadEndpoint) return new Response('', { status: 410 });
    const rec = secrets.get(u) || { auth: authSecret, priv: ua.privateKey, pub: uaPub };
    let payload;
    try { payload = await decryptPush(init.body, rec); }
    catch (e) { console.log('  [push decrypt failed for ' + u + '] ' + e.message); throw e; }
    pushes.push({ url: u, headers: init.headers, payload });
    return new Response('', { status: 201 });
  }
  return new Response('{"error":"unexpected fetch ' + u + '"}', { status: 500 });
};

/* ---- the run ---- */
const env = { SUBS: makeKV() };
const call = (method, path, body, token, headers) => worker.fetch(new Request('https://relay.test' + path, {
  method,
  headers: Object.assign({ 'content-type': 'application/json', origin: 'https://nokveth.podu.dev' }, token ? { authorization: 'Bearer ' + token } : {}, headers || {}),
  body: body ? JSON.stringify(body) : undefined
}), env);

console.log('vapid');
const v1 = await (await call('GET', '/vapid')).json();
ok('public key is 65 bytes, uncompressed P-256', unb64u(v1.key).length === 65 && unb64u(v1.key)[0] === 4, v1.key);
const v2 = await (await call('GET', '/vapid')).json();
ok('same key on the next request', v1.key === v2.key);

console.log('subscribe');
const token = await idToken('u2');
const sub = { endpoint: 'https://fcm.googleapis.com/fcm/send/abc', keys: { p256dh: b64u(uaPub), auth: b64u(authSecret) } };
let r = await call('POST', '/sub', { subscription: sub, ua: 'test' }, token);
ok('subscription accepted', r.status === 200, r.status);
ok('stored under the caller only', [...env.SUBS.map.keys()].filter((k) => k.startsWith('sub:')).every((k) => k.startsWith('sub:u2:')));
r = await call('POST', '/sub', { subscription: { endpoint: 'http://plain.test/x', keys: sub.keys } }, token);
ok('a non-https endpoint is refused', r.status === 400);

console.log('auth');
ok('no token -> 401', (await call('POST', '/sub', { subscription: sub })).status === 401);
const wrongAud = await idToken('u2', { aud: 'someone-else' });
ok('token for another project -> 401', (await call('POST', '/sub', { subscription: sub }, wrongAud)).status === 401);
const good = await idToken('u2');
const gp = good.split('.');
const sigBytes = unb64u(gp[2]);
sigBytes[5] = sigBytes[5] ^ 0xff;
const forged = gp[0] + '.' + gp[1] + '.' + b64u(sigBytes);
ok('tampered signature -> 401', (await call('POST', '/sub', { subscription: sub }, forged)).status === 401);

console.log('notify: private message');
const t1 = await idToken('u1');
r = await call('POST', '/notify', { kind: 'dm', convId: 'c1', msgId: 'm1' }, t1);
const out1 = await r.json();
ok('accepted', r.status === 200 && out1.sent === 1, JSON.stringify(out1));
const p1 = pushes[pushes.length - 1];
ok('arrived at the callee device', p1 && p1.url === sub.endpoint);
ok('title is the sender name', p1.payload.title === 'Abd', p1 && p1.payload.title);
ok('body is the message text', p1.payload.body === 'hello there', p1 && p1.payload.body);
ok('tap opens that thread', p1.payload.data.conv === 'c1' && p1.payload.data.id === 'm1', JSON.stringify(p1.payload.data));
ok('vapid header present', /^vapid t=.+, k=/.test(p1.headers.Authorization || ''), p1.headers.Authorization);
ok('encrypted as aes128gcm', p1.headers['Content-Encoding'] === 'aes128gcm');

console.log('notify: refusals');
r = await call('POST', '/notify', { kind: 'dm', convId: 'c1', msgId: 'm9' }, t1);
ok('somebody else\'s message -> 403', r.status === 403);
const t2 = await idToken('u2');
r = await call('POST', '/notify', { kind: 'dm', convId: 'c1', msgId: 'm1' }, t2);
ok('replaying another person\'s message -> 403', r.status === 403);
r = await call('POST', '/notify', { kind: 'nonsense' }, t1);
ok('unknown kind -> 400', r.status === 400);

console.log('notify: room + media preview');
/* the second member of the room, on his own device */
const t3 = await idToken('u3');
const ua3 = await crypto.subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, true, ['deriveBits']);
const ua3Pub = new Uint8Array(await crypto.subtle.exportKey('raw', ua3.publicKey));
const auth3 = crypto.getRandomValues(new Uint8Array(16));
secrets.set('https://fcm.googleapis.com/fcm/send/u3dev', { auth: auth3, priv: ua3.privateKey, pub: ua3Pub });
await call('POST', '/sub', { subscription: { endpoint: 'https://fcm.googleapis.com/fcm/send/u3dev', keys: { p256dh: b64u(ua3Pub), auth: b64u(auth3) } } }, t3);
r = await call('POST', '/notify', { kind: 'room', roomId: 'r1', msgId: 'rm1' }, t1);
const roomOut = await r.json();
ok('room message reaches the other member', roomOut.sent === 1, JSON.stringify(roomOut));
ok('room body is the text', pushes[pushes.length - 1].payload.body === 'room hi');
r = await call('POST', '/notify', { kind: 'general', msgId: 'g1', lang: 'en' }, t1);
ok('a picture says "Sent Photo"', pushes[pushes.length - 1].payload.body === 'Sent Photo', pushes[pushes.length - 1].payload.body);

console.log('notify: call');
r = await call('POST', '/notify', { kind: 'call', callId: 'k1', lang: 'en' }, t1);
ok('ring accepted', r.status === 200);
const pc = pushes[pushes.length - 1];
ok('call body names the caller', pc.payload.body === 'Abd is calling', pc.payload.body);
ok('a call goes out as urgent', pc.headers.Urgency === 'high');
ok('tap carries the call id', pc.payload.data.call === 'k1');

console.log('notify: room call');
r = await call('POST', '/notify', { kind: 'roomcall', callId: 'k2', lang: 'ar' }, t1);
const rc = await r.json();
ok('room call reaches the other members', r.status === 200 && rc.people >= 1, JSON.stringify(rc));
ok('a room call says who opened it', /فتح مكالمة/.test(pushes[pushes.length - 1].payload.body), pushes[pushes.length - 1].payload.body);

console.log('topic length (RFC 8030 5.4)');
/* a real conversation id is two 28-character uids, so "dm-<convId>" is 60
   characters and FCM answers 400 to a Topic over 32: every private-message
   push was dropped at the push service before it could reach a phone. */
const conv = 'PFs2SwBkwGOUlOq1bmOnMzRZH8G2_xYz9QwErTyUiOpAsDfGhJkLzXcV';
fs['conversations/' + conv + '/messages/big1'] = { uid: 'u1', to: 'u2', author: 'Abd', text: 'long topic' };
r = await call('POST', '/notify', { kind: 'dm', convId: conv, msgId: 'big1' }, t1);
const bigPush = pushes[pushes.length - 1];
ok('the Topic header fits in 32 characters', /^[A-Za-z0-9_-]{1,32}$/.test(bigPush.headers.Topic || ''),
  bigPush.headers.Topic + ' (' + String(bigPush.headers.Topic || '').length + ')');
ok('and the message still arrives', bigPush.payload.body === 'long topic', bigPush.payload.body);

console.log('a test push to the caller only');
r = await call('POST', '/notify', { kind: 'test', lang: 'en' }, t2);
const testOut = await r.json();
ok('accepted, one person', r.status === 200 && testOut.people === 1, JSON.stringify(testOut));
ok('it reaches the caller device', pushes[pushes.length - 1].payload.data.test === true);
ok('and says it is a test', /push works/.test(pushes[pushes.length - 1].payload.body), pushes[pushes.length - 1].payload.body);

console.log('how many devices the relay holds');
const meOut = await (await call('GET', '/me', null, t2)).json();
ok('one device for u2', meOut.devices === 1, JSON.stringify(meOut));
ok('no token -> 401', (await call('GET', '/me')).status === 401);

console.log('dead devices');
deadEndpoint = sub.endpoint;
r = await call('POST', '/notify', { kind: 'dm', convId: 'c1', msgId: 'm1' }, t1);
const outDead = await r.json();
ok('410 is counted', outDead.gone === 1, JSON.stringify(outDead));
ok('and the subscription is dropped', ![...env.SUBS.map.keys()].some((k) => k.startsWith('sub:u2:')));

console.log('room summary');
/* no key: one clear answer, nothing thrown */
r = await call('POST', '/summary', { since: Date.now() - 3600000 }, t1);
ok('no key -> 503 summary_key_missing', r.status === 503 && (await r.json()).error === 'summary_key_missing', r.status);
ok('and the model was never called', geminiPrompts.length === 0);

env.GEMINI_API_KEY = 'test-key';
const windowStart = Date.parse('2026-12-22T19:00:00.000Z');
r = await call('POST', '/summary', { since: windowStart, name: 'عبدالله', lang: 'ar' }, t1);
const sum = await r.json();
ok('a summary comes back', r.status === 200 && sum.ok === true, JSON.stringify(sum));
ok('with the model text', /الحساب هيتقفل/.test(sum.text || ''), sum.text);
ok('and a count of what was read', sum.count === 4, String(sum.count));
ok('it is written to the caller inbox', sum.saved === true && saved.length === 1);
ok('the document belongs to the caller', saved[0].fields.uid.stringValue === 'u1');
ok('and carries the window it covers', saved[0].fields.from.timestampValue === '2026-12-22T19:00:00.000Z');

const sent = geminiPrompts[geminiPrompts.length - 1];
const promptText = sent.contents[0].parts[0].text;
ok('a whisper is not in the recap', !/ويسبر/.test(promptText), promptText);
ok('a burning message is not in the recap', !/محروقة/.test(promptText));
ok('a deleted message is not in the recap', !/اتمسحت/.test(promptText));
ok('a picture is marked, not dropped', /\[image\]/.test(promptText), promptText);
ok('the person name goes into the prompt', /عبدالله/.test(promptText));
ok('the transcript is oldest first', promptText.indexOf('هنقفل') < promptText.indexOf('اللينك'));
ok('the rules are in the system prompt', /مفيش مقدمة/.test(sent.systemInstruction.parts[0].text));
/* the thinking budget is a 2.5-model thing: the default is 3.5-flash-lite now,
   so the check speaks only when a 2.5 model is the one answering */
const answeredBy25 = /^gemini-2\.5/.test(process.env.GEMINI_MODEL || 'gemini-3.5-flash-lite');
ok('a 2.5 model is told not to think first', !answeredBy25 || sent.generationConfig.thinkingConfig.thinkingBudget === 0);

/* the name is optional: blank means no name line at all */
geminiPrompts = [];
await call('POST', '/summary', { since: windowStart, name: '  ', lang: 'ar' }, t1);
ok('a blank name adds no name line', !/اسمه/.test(geminiPrompts[0].contents[0].parts[0].text));

/* a window with nothing in it: no model call, no charge */
geminiPrompts = [];
r = await call('POST', '/summary', { since: Date.parse('2026-12-22T21:00:00.000Z') }, t1);
const none = await r.json();
ok('an empty window says so', none.ok === true && none.empty === true && none.count === 0, JSON.stringify(none));
ok('and costs nothing', geminiPrompts.length === 0);

/* the model failing is one clear code, not a stack */
geminiStatus = 429;
r = await call('POST', '/summary', { since: windowStart }, t1);
ok('a busy model -> 429 summary_busy', r.status === 429 && (await r.json()).error === 'summary_busy', r.status);
geminiStatus = 200;

/* the ceiling per account */
let limited = 0;
const t9 = await idToken('u9');
for (let i = 0; i < 9; i++) {
  const rr = await call('POST', '/summary', { since: windowStart }, t9);
  if (rr.status === 429) limited++;
}
ok('nine in an hour from one account -> the last is refused', limited >= 1, String(limited));
ok('the window is clamped, never the future', __test.clampSince(Date.now() + 86400000) < Date.now());

console.log('room summary: the plan table');
/* the same table the page reads. The owner moved the recap to Pro, and one
   Free account tries it anyway: the client gate is what a person sees, this
   one is what a direct call meets. */
/* V64 — the opening week puts every account on the top plan until its own
   instant, so these two assertions have to run with the clock past it.
   Without this the suite reports two failures on a correct Worker for the
   whole promo week (it did on 2026-12-31). */
const realNow = Date.now;
Date.now = () => 1798754400000 + 1000;
fs['settings/plans'] = { flags: { summary: { free: false, pro: true, max: true } } };
fs['accounts/u7'] = { tier: 'free' };
const t7 = await idToken('u7');
geminiPrompts = [];
r = await call('POST', '/summary', { since: windowStart }, t7);
ok('a Free account is refused once it is moved to Pro', r.status === 403 && (await r.json()).error === 'summary_plan', r.status);
ok('and the model is never called for it', geminiPrompts.length === 0);

fs['accounts/u7'] = { tier: 'pro' };
r = await call('POST', '/summary', { since: windowStart }, t7);
ok('the same account on Pro gets it', r.status === 200, r.status);

r = await call('POST', '/summary', { since: windowStart }, await idToken('PFs2SwBkwGOUlOq1bmOnMzRZH8G2'));
ok('the owner is never locked out of his own feature', r.status === 200, r.status);

Date.now = realNow;
fs['settings/plans'] = { flags: { chat: { free: true, pro: true, max: true } } };
fs['accounts/u7'] = { tier: 'free' };
r = await call('POST', '/summary', { since: windowStart }, t7);
ok('a table that does not mention it leaves it Free', r.status === 200, r.status);

/* a plan the Worker cannot read is not a refusal: the page already asked */
delete fs['settings/plans'];
delete fs['accounts/u7'];
r = await call('POST', '/summary', { since: windowStart }, t7);
ok('an unreadable table does not lock anybody out', r.status === 200, r.status);

/* ---- the smart search: what the model's answer is read as ---- */
console.log('ask');
ok('a bare JSON array is read', JSON.stringify(__test.parsePicks('[{"n":2,"why":"it is the link"}]', 5)) === JSON.stringify([{ n: 2, why: 'it is the link' }]));
ok('prose around the array is ignored', __test.parsePicks('Sure! Here you go:\n[{"n":1,"why":"a"}]\nhope that helps', 5).length === 1);
ok('a numbered list still answers', __test.parsePicks('3 - the video\n4 - the fight', 5).map((p) => p.n).join(',') === '3,4');
ok('out of range numbers are dropped', __test.parsePicks('[{"n":0},{"n":9},{"n":3,"why":"x"}]', 5).map((p) => p.n).join(',') === '3');
ok('the same message is not returned twice', __test.parsePicks('[{"n":2},{"n":2},{"n":3}]', 5).length === 2);
ok('an empty answer is an empty list', __test.parsePicks('[]', 5).length === 0);
ok('nonsense answers nothing rather than guessing', __test.parsePicks('I could not find it.', 5).length === 0);
ok('a conversation id that is not one is refused', __test.safeConv('../../accounts/x') === '' && __test.safeConv('a b c') === '');
ok('a real conversation id passes', __test.safeConv('u1u1u1u1u1u1u1u1u1u1u1u1u1u1') === 'u1u1u1u1u1u1u1u1u1u1u1u1u1u1');
const askNoToken = await call('POST', '/ask', { q: 'x' });
ok('asking needs a token', askNoToken.status === 401, askNoToken.status);
const askEmpty = await call('POST', '/ask', { q: '   ' }, t7);
ok('an empty question is refused', askEmpty.status === 400, askEmpty.status);

/* a private chat's recap must read the conversation, not the room */
console.log('the conversation, not the room');
lastRunQueryUrl = '';
const convRes = await call('POST', '/summary', { since: windowStart, conv: 'u1u1u1u1u1u1u1u1u1u1u1u1u1u1' }, t7);
ok('a recap with a conversation answers', convRes.status === 200, convRes.status);
ok('the read goes to that conversation', lastRunQueryUrl.indexOf('/documents/conversations/u1u1u1u1u1u1u1u1u1u1u1u1u1u1:runQuery') !== -1, lastRunQueryUrl);
lastRunQueryUrl = '';
await call('POST', '/summary', { since: windowStart }, t7);
ok('a recap without one still reads the room', /\/documents:runQuery$/.test(lastRunQueryUrl), lastRunQueryUrl);
lastRunQueryUrl = '';
await call('POST', '/ask', { q: 'x', conv: 'u1u1u1u1u1u1u1u1u1u1u1u1u1u1' }, t7);
ok('a question in a conversation reads it too', lastRunQueryUrl.indexOf('/conversations/u1u1u1u1u1u1u1u1u1u1u1u1u1u1:runQuery') !== -1, lastRunQueryUrl);

console.log('\n' + pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
