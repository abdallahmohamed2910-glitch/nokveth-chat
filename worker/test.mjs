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
  'rooms/r1': { members: ['u1', 'u3'], ownerUid: 'u1' },
  'rooms/r1/messages/rm1': { uid: 'u1', author: 'Abd', text: 'room hi' },
  'calls/k1': { members: ['u1', 'u2'], names: ['Abd', 'Sara'], callerUid: 'u1', mode: 'video' },
  'calls/k2': { members: ['u1'], names: ['Abd'], hostUid: 'u1', room: 'general', kind: 'room', mode: 'audio' }
};
function fsDoc(path) {
  const key = decodeURIComponent(path.replace('/v1/projects/nokveth-chat/databases/(default)/documents/', '').replace(/^\/documents\//, ''));
  if (key === 'members') {
    return { documents: [{ name: 'projects/x/databases/(default)/documents/members/u2' }, { name: 'projects/x/databases/(default)/documents/members/u1' }] };
  }
  const doc = fs[key];
  if (!doc) return null;
  const fields = {};
  for (const [k, v] of Object.entries(doc)) {
    if (typeof v === 'string') fields[k] = { stringValue: v };
    else if (typeof v === 'number') fields[k] = { integerValue: String(v) };
    else if (Array.isArray(v)) fields[k] = { arrayValue: { values: v.map((x) => ({ stringValue: x })) } };
    else if (v && typeof v === 'object') { const m = {}; for (const [a, b] of Object.entries(v)) m[a] = { stringValue: String(b) }; fields[k] = { mapValue: { fields: m } }; }
  }
  return { name: 'projects/x/databases/(default)/documents/' + key, fields };
}

globalThis.fetch = async (url, init = {}) => {
  const u = String(url);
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
ok('call body names the caller and the mode', /Abd is calling \(video\)/.test(pc.payload.body), pc.payload.body);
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

console.log('\n' + pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
