/* a harness: run assets/ai.js in node with stubs and check what it asks the
   app to do. Not shipped with the site. */
const fs = require('fs');
const vm = require('vm');

function fold(src) {
  const drop = '\u064B\u064C\u064D\u064E\u064F\u0650\u0651\u0652\u0653\u0654\u0655\u0670\u0640\u200B\u200C\u200D\u200E\u200F\uFEFF';
  let out = '';
  for (const ch of String(src)) {
    if (drop.indexOf(ch) !== -1) continue;
    let f = ch;
    if ('\u0623\u0625\u0622'.includes(ch)) f = '\u0627';
    else if (ch === '\u0649') f = '\u064A';
    else if (ch === '\u0629') f = '\u0647';
    else if ('\u060C\u061B:\u2018\u2019\u201C\u201D\u00AB\u00BB"'.includes(ch)) f = ' ';
    if (/\s/.test(f)) { if (!out || out.endsWith(' ')) continue; f = ' '; }
    out += f.toLowerCase();
  }
  return { s: out.trim(), map: [], src: String(src) };
}

const calls = { say: [], card: [], openDM: [], openRoom: [], screens: [], announce: [], sendDM: [], dropAt: [] };

const bridge = {
  t: (ar) => ar,
  me: () => ({ name: 'Nokveth', uid: 'owner' }),
  fold,
  say: (t) => calls.say.push(t),
  card: (o) => calls.card.push(o),
  pushRaw: () => 7,
  dropAt: (i) => calls.dropAt.push(i),
  accounts: () => [{ uid: 'u1', name: 'أحمد' }, { uid: 'u2', name: 'سارة' }],
  rooms: () => [{ id: 'general', name: 'general' }],
  openDM: (u, n) => calls.openDM.push([u, n]),
  openRoom: (id) => calls.openRoom.push(id),
  announce: (t) => calls.announce.push(t),
  summary: () => {},
  backup: () => {},
  screens: {
    commands: () => calls.screens.push('commands'),
    list: () => calls.screens.push('list'),
    texts: () => calls.screens.push('texts'),
    members: () => calls.screens.push('members'),
    plans: () => calls.screens.push('plans'),
    prayer: () => calls.screens.push('prayer'),
    lock: () => calls.screens.push('lock'),
    chats: () => calls.screens.push('chats'),
    rooms: () => calls.screens.push('rooms'),
    numbers: () => calls.screens.push('numbers'),
    song: () => calls.screens.push('song'),
    recordings: () => calls.screens.push('recordings'),
    backup: () => calls.screens.push('backup'),
    summary: () => calls.screens.push('summary')
  },
  counts: () => Promise.resolve({ accounts: 2, online: 1, messages: 40 }),
  texts: () => Promise.resolve({ greeting: 'أهلا', warning: 'ممنوع', ownerChat: 'كارت' }),
  adminWords: () => Promise.resolve(['كلمة']),
  saveWords: (l) => { calls.saved = l; return Promise.resolve(); },
  prayer: () => ({ on: false, text: '', minutes: 10, prayers: { fajr: true } }),
  prayerSave: (d) => calls.prayerSave = d,
  lock: () => ({ on: false, from: '22:00', to: '06:00', closeText: '', openText: '' }),
  lockSave: (d) => calls.lockSave = d,
  setTier: (u, t) => { calls.tier = [u, t]; return Promise.resolve(); },
  removeMember: (u) => { calls.removed = u; return Promise.resolve(); },
  sendDM: (u, t) => { calls.sendDM.push([u, t]); return Promise.resolve(); },
  memory: () => Promise.resolve(calls.memDoc || null),
  saveMemory: (patch) => { calls.memDoc = JSON.parse(JSON.stringify(patch)); calls.memSaves = (calls.memSaves || 0) + 1; return Promise.resolve(true); }
};

let nextReply = 'ok';
const store = { nokv_ai_key: 'sk-test' };

const ctx = {
  console,
  setTimeout, clearTimeout, Promise, JSON, Date, Math, String, Number, Object, Array, Error, RegExp,
  fetch: (url, opts) => {
    calls.fetch = (calls.fetch || 0) + 1;
    calls.lastBody = JSON.parse(opts.body);
    calls.lastHeaders = opts.headers || {};
    const content = typeof nextReply === 'function' ? nextReply() : nextReply;
    return Promise.resolve({ ok: true, status: 200, text: () => Promise.resolve(JSON.stringify({ choices: [{ message: { content } }] })) });
  },
  localStorage: {
    getItem: (k) => (k in store ? store[k] : null),
    setItem: (k, v) => { store[k] = String(v); },
    removeItem: (k) => { delete store[k]; }
  },
  MutationObserver: function () { this.observe = () => {}; },
  AbortController: function () { this.abort = () => {}; this.signal = null; },
  URL: { createObjectURL: () => 'blob:x', revokeObjectURL: () => {} },
  Image: function () { this.onload = null; },
  Event: function (n) { this.type = n; },
  document: {
    readyState: 'complete',
    addEventListener: () => {},
    getElementById: () => null,
    querySelector: () => null,
    createElement: () => ({ getContext: () => ({ fillRect() {}, drawImage() {} }), toDataURL: () => 'data:image/jpeg;base64,AA', style: {} })
  }
};
ctx.window = ctx;
ctx.window.NokvethSys = bridge;
ctx.globalThis = ctx;

vm.createContext(ctx);
vm.runInContext(fs.readFileSync('/workspace/nokveth/assets/ai-knowledge.js', 'utf8'), ctx, { filename: 'ai-knowledge.js' });
vm.runInContext(fs.readFileSync('/workspace/nokveth/assets/ai.js', 'utf8'), ctx, { filename: 'ai.js' });

const AI = ctx.window.NokvethAI;
function reset() { Object.keys(calls).forEach((k) => { if (Array.isArray(calls[k])) calls[k].length = 0; else delete calls[k]; }); }
function wait(ms) { return new Promise((r) => setTimeout(r, ms || 30)); }

(async () => {
  const results = [];
  function check(name, cond, extra) { results.push([cond ? 'PASS' : 'FAIL', name, cond ? '' : (extra || '')]); }

  // 1. plain prose reply
  reset(); nextReply = 'أهلا بيك. الموقع فيه روم عام.';
  AI.ask('إيه الموقع ده؟'); await wait();
  check('prose reply is shown as said', calls.say.length === 1 && calls.say[0].indexOf('روم عام') > 0, JSON.stringify(calls.say));
  check('system prompt carries the site sheet', String(calls.lastBody.messages[0].content).indexOf('Nokveth Chat') > 0);
  check('the thinking bubble is removed', calls.dropAt.length === 1);

  // 2. open_dm with a name written without the hamza
  reset(); nextReply = '{"say":"بفتحلك الشات","action":{"name":"open_dm","args":{"name":"احمد"}}}';
  AI.ask('افتحلي شات مع احمد'); await wait();
  check('open_dm resolves a folded name', calls.openDM.length === 1 && calls.openDM[0][0] === 'u1', JSON.stringify(calls.openDM));
  check('open_dm says its line', calls.say[0] === 'بفتحلك الشات');

  // 3. a command asked for in words
  reset(); nextReply = '{"say":"دي الأرقام","action":{"name":"run_command","args":{"command":"الأرقام"}}}';
  AI.ask('هاتلي الأرقام'); await wait();
  check('run_command dispatches to the real handler', calls.screens.length === 1 && calls.screens[0] === 'numbers', JSON.stringify(calls.screens));

  reset(); nextReply = '{"say":"","action":{"name":"run_command","args":{"command":"القايمة"}}}';
  AI.ask('القايمة'); await wait();
  check('run_command القايمة opens the list', calls.screens[0] === 'list', JSON.stringify(calls.screens));

  reset(); nextReply = '{"say":"","action":{"name":"run_command","args":{"command":"المحادثات"}}}';
  AI.ask('وريني المحادثات'); await wait();
  check('run_command المحادثات', calls.screens[0] === 'chats', JSON.stringify(calls.screens));

  reset(); nextReply = '{"say":"","action":{"name":"run_command","args":{"command":"باك اب"}}}';
  AI.ask('اعمل باك اب'); await wait();
  check('run_command باك اب', calls.screens[0] === 'backup', JSON.stringify(calls.screens));

  // 4. announce needs the confirm card, and nothing is published
  reset(); nextReply = '{"say":"هجهزلك كارت","action":{"name":"run_command","args":{"command":"اعلن","text":"الموقع هيتقفل بكرة"}}}';
  AI.ask('اعلن للناس إن الموقع هيتقفل بكرة'); await wait();
  const ann = calls.card[calls.card.length - 1];
  check('announce is proposed, not published', calls.announce.length === 0 && ann && Array.isArray(ann.buttons) && ann.buttons.length === 2);
  check('announce card carries the exact words', ann && ann.text === 'الموقع هيتقفل بكرة');

  // 5. an action that does not exist is refused
  reset(); nextReply = '{"say":"","action":{"name":"delete_everything","args":{}}}';
  AI.ask('امسح كل حاجة'); await wait();
  check('unknown action refused', calls.say.some((t) => t.indexOf('مش من اللي أقدر') >= 0), JSON.stringify(calls.say));

  // 6. send_dm proposes with the resolved account
  reset(); nextReply = '{"say":"","action":{"name":"send_dm","args":{"name":"سارة","text":"إزيك"}}}';
  AI.ask('ابعت لسارة إزيك'); await wait();
  const dm = calls.card[calls.card.length - 1];
  check('send_dm proposes, does not send', calls.sendDM.length === 0 && dm && dm.text === 'إزيك');

  // 7. read goes back to the model once with a real number
  reset();
  let n = 0;
  nextReply = () => (n++ === 0
    ? '{"say":"","action":{"name":"read","args":{"what":"counts"}}}'
    : 'الحسابات 2 وواحد أونلاين.');
  AI.ask('كام واحد في الموقع؟'); await wait(60);
  check('read answers from the site, not from the model', calls.say.some((t) => t.indexOf('2') >= 0 && t.indexOf('واحد') >= 0), JSON.stringify(calls.say));
  check('read took a second turn', calls.fetch === 2, String(calls.fetch));

  // 8. a fenced JSON reply is still read
  reset(); nextReply = 'تمام\n```json\n{"say":"بفتح الرومات","action":{"name":"open_room","args":{"name":"general"}}}\n```';
  AI.ask('افتح الروم العام'); await wait();
  check('fenced json parsed', calls.openRoom.length === 1 && calls.openRoom[0] === 'general', JSON.stringify(calls.openRoom));

  // 9. no prompt for a key: the hosted gateway's key comes from config.js
  reset(); delete store.nokv_ai_key;
  ctx.window.NOKVETH_CONFIG = { ai: { endpoint: 'https://gw.example/v1', model: 'auto', key: 'sk-cfg' } };
  nextReply = 'تمام 👌';
  AI.ask('إيه ده'); await wait();
  check('the configured key is sent without asking him', calls.fetch === 1 && (calls.lastHeaders.Authorization === 'Bearer sk-cfg'), JSON.stringify(calls.lastHeaders));
  check('no key card is drawn', !calls.card.some((c) => String(c.label).indexOf('مفتاح') >= 0));
  ctx.window.NOKVETH_CONFIG = { ai: { endpoint: 'http://127.0.0.1:8791/v1', model: 'auto', key: '' } };
  store.nokv_ai_key = 'sk-test';

  // 10. memory: a fresh page loads the document, facts reach the prompt, and a
  //     new fact plus the turn are written back
  reset(); store.nokv_ai_key = 'sk-test';
  calls.memDoc = { facts: ['اسمه عبدالله', 'بيحب الاسم نوكفيث'], turns: [{ role: 'user', text: 'فاكرني؟' }, { role: 'assistant', text: 'طبعا 😄' }] };
  vm.runInContext(fs.readFileSync('/workspace/nokveth/assets/ai.js', 'utf8'), ctx, { filename: 'ai.js' });
  const AI2 = ctx.window.NokvethAI;
  nextReply = '{"say":"أيوه فاكرك 😄","action":null,"remember":["قرر يغيّر اسم الروم"]}';
  AI2.ask('فاكرني؟'); await wait(80);
  check('memory facts reach the prompt', String(calls.lastBody.messages[0].content).indexOf('اسمه عبدالله') > 0);
  check('earlier turns are replayed', calls.lastBody.messages.some((m) => m.role === 'assistant' && m.content === 'طبعا 😄'));
  check('a new fact is written back', calls.memDoc && calls.memDoc.facts.indexOf('قرر يغيّر اسم الروم') >= 0, JSON.stringify(calls.memDoc && calls.memDoc.facts));
  check('the turn is written back', calls.memDoc && calls.memDoc.turns.some((t) => t.text === 'فاكرني؟'), JSON.stringify(calls.memDoc && calls.memDoc.turns));
  check('the site snapshot is in the prompt', String(calls.lastBody.messages[0].content).indexOf('THE SITE RIGHT NOW') > 0);

  results.forEach((r) => console.log(r[0] + '  ' + r[1] + (r[2] ? '   << ' + r[2] : '')));
  const bad = results.filter((r) => r[0] === 'FAIL').length;
  console.log(bad ? '\n' + bad + ' FAILED' : '\nall passed');
  process.exit(bad ? 1 : 0);
})();
