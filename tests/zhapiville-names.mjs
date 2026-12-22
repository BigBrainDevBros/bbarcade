#!/usr/bin/env node
/* 《扎啤小镇》名字屏蔽词的测试：前半是游戏里（改名、别人眼里的名字、不合规的名字在库里变成什么），后半是登录页和注册（要 jsdom）。
   假的钟和假后台和 tests/cozyville-town.mjs 是同一套写法；假数据库在 tests/fake-cz-db.js，那里用 badword 当替身，真的词表不在仓库里。
   真的数据库函数（supabase/zhapiville-names.sql）另外在 Postgres 里测过。

   用法：node tests/zhapiville-names.mjs <拼好的网站文件夹> [装了 jsdom 的 node_modules]
   不给第二个参数就只测前半。 */
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { createRequire } from 'node:module';
import { pathToFileURL, fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
if (!process.argv[2]) { console.error('用法：node tests/zhapiville-names.mjs <拼好的网站文件夹> [node_modules]'); process.exit(2); }
let GAME = path.resolve(process.argv[2]);
if (!fs.existsSync(path.join(GAME, 'src', 'net', 'index.js')) && fs.existsSync(path.join(GAME, 'zhapiville', 'src', 'net', 'index.js'))) GAME = path.join(GAME, 'zhapiville');
if (!fs.existsSync(path.join(GAME, 'src', 'net', 'town-live.js'))) { console.error('这个文件夹里没有 src/net/town-live.js（要“城里只有真人”那一版的《扎啤小镇》）：' + GAME); process.exit(2); }
const mod = (p) => import(pathToFileURL(path.join(GAME, 'src', p)).href);
const net = await mod('net/index.js');
const rules = await mod('rules/index.js');
const liveMod = await mod('net/town-live.js');
const FakeCz = createRequire(import.meta.url)('./fake-cz-db.js');

let pass = 0, fail = 0;
const ok = (cond, what) => { if (cond) { pass++; console.log('  ✓ ' + what); } else { fail++; console.log('  ✗ ' + what); } };
const section = (t) => console.log(t);
const unhandled = [];
process.on('unhandledRejection', (e) => { unhandled.push(e); });

/* ------------------------------------------------------------------ 假的钟 */
const Real = { setTimeout, clearTimeout, setInterval, clearInterval, setImmediate, Date };
const DAY = 86400000;
const clock = { now: Date.UTC(2026, 11, 22, 2, 0, 0), seq: 0, timers: new Map(), errors: [] };   // 北京时间上午十点
function addTimer(fn, ms, args, every) {
  const t = { id: ++clock.seq, at: clock.now + Math.max(0, Number(ms) || 0), fn, args, every, held: true, unref() { t.held = false; return t; }, ref() { t.held = true; return t; }, hasRef() { return t.held; } };
  clock.timers.set(t.id, t);
  return t;
}
const Fake = {
  setTimeout: (fn, ms, ...a) => addTimer(fn, ms, a, 0),
  setInterval: (fn, ms, ...a) => addTimer(fn, ms, a, Math.max(1, Number(ms) || 0)),
  clearTimeout: (t) => { if (t && t.id) clock.timers.delete(t.id); },
  Date: class extends Real.Date { constructor(...a) { if (a.length) super(...a); else super(clock.now); } static now() { return clock.now; } },
};
Fake.clearInterval = Fake.clearTimeout;
const useClock = (set) => { for (const k of ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'Date']) globalThis[k] = set[k]; };
useClock(Fake);

/* ------------------------------------------------------------------ 假后台（全体玩家共用一份） */
const S = FakeCz.createState({ users: {}, now: () => Date.now(), defer: (fn) => Real.setImmediate(fn) });
const turn = () => new Promise((r) => Real.setImmediate(r));
/** 等到发出去的请求都回来了、后面跟着的事也做完了 */
async function drain() { for (let quiet = 0, i = 0; quiet < 3 && i < 20000; i++) { await turn(); quiet = S.inflight === 0 ? quiet + 1 : 0; } }
/** 把钟往前拨 ms 毫秒：到点的定时器按先后一个个响，每响一个都等它引出来的事做完 */
async function run(ms = 0) {
  const end = clock.now + ms;
  await drain();
  for (;;) {
    let next = null;
    for (const t of clock.timers.values()) if (t.at <= end && (!next || t.at < next.at || (t.at === next.at && t.id < next.id))) next = t;
    if (!next) break;
    clock.now = Math.max(clock.now, next.at);
    if (next.every) next.at = clock.now + next.every; else clock.timers.delete(next.id);
    try { next.fn(...next.args); } catch (e) { clock.errors.push(e); }
    await drain();
  }
  clock.now = end;
  await drain();
}
/** 一下子跳过一大段（像电脑合上盖子又打开）：中间的定时器不一个个响，到点的之后各响一次 */
async function jump(ms) { clock.now += ms; for (const t of clock.timers.values()) if (t.every && t.at < clock.now) t.at = clock.now; await run(1); }
/* ------------------------------------------------------------------ 玩家 */
let uidN = 0;
const newUid = () => 'badf00d0-0000-4000-8000-' + String(++uidN).padStart(12, '0');
function device(init) {
  const m = new Map(Object.entries(init || {}).map(([k, v]) => [k, typeof v === 'string' ? v : JSON.stringify(v)]));
  return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => { m.set(k, String(v)); }, removeItem: (k) => { m.delete(k); }, json: (k) => (m.has(k) ? JSON.parse(m.get(k)) : null) };
}
async function enter(opts = {}) {
  const uid = opts.uid || newUid();
  S.users[uid] = true;
  const storage = opts.storage || device();
  if (opts.name && !storage.getItem('town.save.v1')) storage.setItem('town.save.v1', JSON.stringify(Object.assign(rules.newState({ uid: 'u_' + uid, name: '先来的', town: 'T1', slot: 0, now: clock.now }), { name: opts.name, coins: 777 })));
  const client = FakeCz.client(S, () => uid);
  const live = opts.solo ? undefined : { client, uid, invite: null, base: 'https://bbarcade.invalid/zhapiville/', onInviteUsed() {} };
  globalThis.localStorage = device();
  const b = await net.createBackend({ mode: 'local', storage, auth: null, tickMs: 0, live });
  delete globalThis.localStorage;
  const errors = []; b.on('error', (e) => errors.push(e));
  await run(1000);
  return { b, uid, storage, client, errors, get st() { return b.state; }, row: () => S.tables.cz_players.find((r) => r.uid === uid) || null };
}
const code = (r) => (r && r.ok ? 'ok' : (r && r.error && r.error.code) || '?');
const rename = async (p, name) => { let r = null; p.b.act({ type: 'set_name', name }).then((v) => { r = v; }); await run(0); if (!r) await run(4100); return r; };
/** p 眼里的 q 叫什么 */
const watch = (p) => { const w = { map: new Map() }; p.b.presence.onPeers((m) => { w.map = m; }); w.name = (q) => (w.map.get(q.uid) || {}).name; return w; };
const askedNames = () => S.calls.filter((c) => c.table === 'cz_name_ok').length;

section('在镇上改名');
const A = await enter({ name: '小麦' }), B = await enter({ name: '阿满' });
{
  let r = await rename(A, '麦子');
  ok(code(r) === 'ok' && A.st.name === '麦子', '好名字：改得了');
  await run(20000); ok(A.row().name === '麦子' && A.row().must_rename === false, '过几秒交到库里');
  r = await rename(A, 'Bad.Word');
  ok(code(r) === 'bad_name' && r.error.msg === '这个名字不能用，换一个吧' && A.st.name === '麦子', '带屏蔽词的：改不了，名字没变，只说不能用');
  ok(!/bad.?word/i.test(JSON.stringify(A.errors)) && A.errors.some((e) => e.code === 'bad_name'), '提示里不说是哪个词');
  await run(20000); ok(A.row().name === '麦子', '库里也没变');
  ok(code(await rename(A, '新邻居')) === 'bad_name', '“新邻居”是垫给不合规名字的，自己不能起');
  ok(code(await rename(A, ' b a d w o r d ')) === 'bad_name', '中间隔空格也认得出来');
  const n = askedNames(); let done = null; A.b.act({ type: 'plant_nothing' }).then((v) => { done = v; }); await run(0); ok(done && askedNames() === n, '别的动作不去问名字');
}

section('别人看到的名字');
{
  const see = watch(B);
  A.b.presence.join('town:T1', { name: A.st.name, look: A.st.look }); B.b.presence.join('town:T1', { name: B.st.name, look: B.st.look });
  A.b.presence.update({ x: 10, y: 20 }); await run(3000);
  ok(see.name(A) === '麦子', '在街上碰到：头上写着库里的名字');
  /* 有人改了自己浏览器里的代码，在实时频道里报一个脏名字 */
  const E = await enter({ name: '老实人' });
  const ch = E.client.channel('cz:town:T1', { config: { presence: { key: E.uid }, broadcast: { self: false } } });
  ch.subscribe((s) => { if (s === 'SUBSCRIBED') ch.track({ name: 'badword', x: 5, y: 5 }); });
  let seen = new Set(); const off = B.b.presence.onPeers((m) => { const p = m.get(E.uid); if (p) seen.add(p.name); });
  await run(3000); ok(see.name(E) === '老实人', '在频道里报假名字：别人看到的还是库里的');
  await run(40000); ok(see.name(E) === '老实人' && ![...seen].includes('badword'), '过很久也一样，脏名字一下都没露出来（见过：' + [...seen].join('、') + '）');
  const calls = S.calls.length; await run(60000);
  ok(S.calls.slice(calls).filter((c) => c.uid === B.uid && c.table === 'cz_players').length < 12, '对不上的名字只多看一次，不会一直问库');
  if (typeof off === 'function') off();
  /* 真的改名：对面过一会儿也跟着变 */
  await rename(A, '青麦'); A.b.presence.join('town:T1', { name: A.st.name, look: A.st.look });
  await run(45000); ok(A.row().name === '青麦' && see.name(A) === '青麦', '正常改名：对面头上的名字跟着变');
  E.b.destroy();
}

section('名字早就不合规的老玩家');
{
  const O = await enter({ name: 'badword' });
  ok(O.row() && O.row().name === '新邻居' && O.row().must_rename === true, '库里直接变成“新邻居”，记着要改名');
  const see = watch(B); O.b.presence.join('town:T1', { name: O.st.name, look: O.st.look }); await run(20000);
  ok(see.name(O) === '新邻居', '街上的人看到的是“新邻居”');
  O.b.chat.begin(); let r = null; O.b.chat.send('all', '大家好').then((v) => { r = v; }); await run(1500);
  ok(code(r) === 'rename', '换名字之前不能聊天');
  ok(O.st.coins === 777 && O.row().town && O.row().slot >= 0, '钱和地都在');
  const own = await O.client.from('cz_players').update({ must_rename: false }).eq('uid', O.uid); ok(own.error && own.error.code === '42501' && O.row().must_rename === true, '自己改不掉“要改名”这个记号');
  const spot = [O.row().town, O.row().slot].join('/');
  ok(code(await rename(O, '晚风')) === 'ok', '换一个好名字'); await run(20000);
  ok(O.row().name === '晚风' && O.row().must_rename === false && [O.row().town, O.row().slot].join('/') === spot && O.st.coins === 777, '换好了：记号没了，还是原来那块地，钱没少');
  O.b.chat.send('all', '大家好').then((v) => { r = v; }); await run(1500); ok(code(r) === 'ok', '可以聊天了');
  O.b.destroy();
}

section('留言和告示');
{
  const say = async (p) => { let r = null; p.then((v) => { r = v; }); await run(2000); return r; }, rows = (t) => S.tables[t].length, WHY = '这句话不能写，换个说法';
  const n0 = rows('cz_notes'), s0 = rows('cz_signs');
  let r = await say(A.b.notes.post('你是 BadWord 吧'));
  ok(code(r) === 'bad_words' && r.error.msg === WHY && rows('cz_notes') === n0, '告示里有屏蔽词：贴不上，说得明白，不说是哪个词');
  r = await say(A.b.notes.post('周末一起钓鱼')); ok(code(r) === 'ok' && rows('cz_notes') === n0 + 1, '换个说法马上就能贴，不用等一分钟');
  r = await say(A.b.home.sign(B.uid, 'b a d w o r d')); ok(code(r) === 'bad_words' && r.error.msg === WHY && rows('cz_signs') === s0, '留言本也一样：写不上');
  r = await say(A.b.home.sign(B.uid, '你家真好看')); ok(code(r) === 'ok' && rows('cz_signs') === s0 + 1, '今天那一次没被用掉，换个说法照样能写');
  /* 有人绕过页面直接往库里写 */
  const raw = await say(A.client.from('cz_signs').insert({ to_uid: B.uid, from_uid: A.uid, name: 'x', text: 'badword', day: Math.floor(clock.now / 86400000) }));
  ok(raw.error && raw.error.message === 'bad_words' && rows('cz_signs') === s0 + 1, '绕过页面直接写库：库里也挡着');
  await run(61000); S.offline = true; ok(code(await say(A.b.notes.post('断网时贴'))) !== 'bad_words', '断网还是说没连上，不会说成话不能写'); S.offline = false;
  await run(61000); S.noNames = true; ok(code(await say(A.b.notes.post('badword'))) === 'ok', '库里还没装：照常贴，不出错'); S.noNames = false; S.tables.cz_notes.pop();
}

section('问不到的时候');
{
  S.noNames = true;
  ok(code(await rename(A, '小满')) === 'ok', '库里还没装词表：照常改名'); S.noNames = false;
  S.offline = true; ok(code(await rename(A, '立春')) === 'ok' && A.st.name === '立春', '断网：照常改名，不卡住'); S.offline = false; await run(60000);
  ok(A.row().name === '立春', '连上以后交到库里');
  S.offline = true; await rename(A, 'badword'); await run(9000); S.offline = false; A.b.act({ type: 'set_look', look: A.st.look }); await run(20000);   // 没交上去的，下回有动静时一起交
  ok(A.row().name === '新邻居' && A.row().must_rename === true, '断网时偷着改成脏名字：一交到库里就变成“新邻居”');
  await rename(A, '小麦'); await run(20000); ok(A.row().name === '小麦' && !A.row().must_rename, '再换回来就好了');
  const solo = await enter({ name: '独行侠', solo: true }); ok(code(await rename(solo, '自己玩')) === 'ok', '没联网的单人版：不受影响'); solo.b.destroy();
}
A.b.destroy(); B.b.destroy();
await run(5000);
ok(clock.errors.length === 0 && unhandled.length === 0, '没有漏掉的报错' + (clock.errors.concat(unhandled).length ? '：' + clock.errors.concat(unhandled).map((e) => e && e.message).join(' | ') : ''));
useClock(Real);

/* ==================================================================== 登录页、注册、换名字的卡片 */
const NM = process.argv[3], SITE = path.dirname(GAME);
if (NM && fs.existsSync(path.join(GAME, 'gate.js'))) {
  const http = await import('node:http');
  const { JSDOM, VirtualConsole } = createRequire(path.resolve(NM) + '/')('jsdom');
  const FAKE = ['fake-cz-db.js', 'fake-supabase.js'].map((f) => fs.readFileSync(path.join(HERE, f), 'utf8')).join('\n');
  const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json' };
  const server = http.createServer((req, res) => {
    let p = decodeURIComponent(new URL(req.url, 'http://x').pathname); if (p.endsWith('/')) p += 'index.html';
    if (p === '/bb/vendor/supabase.js') { res.writeHead(200, { 'content-type': TYPES['.js'] }); return res.end(FAKE); }
    const f = path.join(SITE, p);
    if (!f.startsWith(SITE) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { res.writeHead(404); return res.end('no'); }
    let body = fs.readFileSync(f); if (f.endsWith('.html')) body = Buffer.from(body.toString('utf8').replace(/<link[^>]+fonts\.g[^>]+>\n?/g, ''));
    res.writeHead(200, { 'content-type': TYPES[path.extname(f)] || 'application/octet-stream' }); res.end(body);
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const BASE = 'http://127.0.0.1:' + server.address().port, sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  let idn = 0; const errors = [];
  const fake = { users: {}, tables: { cm_saves: {}, cm_board: {}, cz_saves: {} }, rooms: {}, calls: [], badDomains: [], offline: false, newId: () => '00000000-0000-4000-8000-' + String(++idn).padStart(12, '0') };
  const until = async (fn, what, ms = 4000) => { const t = Date.now(); while (Date.now() - t < ms) { if (fn()) return true; await sleep(10); } console.log('    等不到：' + what); return false; };
  const open = async (url, store) => {
    const vc = new VirtualConsole(); vc.on('jsdomError', (e) => { if (!/Not implemented|Could not parse CSS/.test(String(e.message))) errors.push(String(e.message)); });
    const dom = await JSDOM.fromURL(BASE + url, { runScripts: 'dangerously', resources: 'usable', pretendToBeVisual: true, virtualConsole: vc,
      beforeParse(w) { w.__backend = fake; for (const [k, v] of Object.entries(store || {})) w.localStorage.setItem(k, v); w.fetch = (u) => Promise.resolve({ json: () => Promise.resolve(JSON.parse(fs.readFileSync(path.join(GAME, String(u)), 'utf8'))) }); } });
    await new Promise((r) => { if (dom.window.document.readyState === 'complete') r(); else dom.window.addEventListener('load', r); });
    return dom.window;
  };
  const $ = (w, s) => w.document.querySelector(s), gate = (w) => { const g = { in: false }; w.CZ.gate().then(() => { g.in = true; }); return g; };
  const signUps = () => fake.calls.filter((c) => c[0] === 'signUp').length;
  const card = (w) => $(w, '.cz-gate form.cz-card'), nick = (w) => $(w, '.cz-gate input[name="nickname"]'), err = (w) => ($(w, '.cz-gate .cz-err') || {}).textContent || '';
  const submit = (w, v) => { nick(w).value = v; card(w).dispatchEvent(new w.Event('submit', { cancelable: true })); };
  /** 一个只会改名的假游戏：名字行不行和真游戏一样去问库 */
  const gameOf = (w, state) => ({ state, acts: [], async act(m) { this.acts.push(m); if ((await w.BB.auth.nameAllowed(m.name)) === false) return { ok: false, error: { code: 'bad_name', msg: '这个名字不能用，换一个吧' } }; state.name = m.name; return { ok: true }; } });
  const boot = (w, game) => { const g = { in: false }; w.CZ.afterBoot(game, false).then(() => { g.in = true; }); return g; };

  section('注册');
  let w = await open('/zhapiville/'), g = gate(w);
  await until(() => card(w), '登录页');
  const fill = (name, pw) => { const [u, p] = card(w).querySelectorAll('input'); u.value = name; p.value = pw; card(w).querySelectorAll('button')[0].click(); };
  fill('Bad_Word', 'secret-123');
  ok(await until(() => err(w) === '这个名字不能用，换一个吧', '报错') && !g.in && signUps() === 0, '带屏蔽词的名字：注册不了，根本没发到账号那边');
  ok(!/bad.?word/i.test(err(w)), '不说是哪个词');
  fill('Bad_Word', 'abc'); await until(() => /6 位/.test(err(w)), '密码太短'); ok(/6 位/.test(err(w)) && signUps() === 0, '密码太短还是先说密码');
  fill('小溪', 'secret-123'); ok(await until(() => g.in, '注册后进镇') && signUps() === 1, '换个好名字：注册成功');
  const session = w.localStorage.getItem('bb.auth'), uid = w.BB.auth.user.id;

  section('新来的起名字');
  let game = gameOf(w, { name: '新来的', xp: 0 }), b = boot(w, game);
  ok(await until(() => nick(w), '起名字的卡片') && nick(w).value === '小溪', '登录名没问题：垫在框里');
  submit(w, 'badword'); ok(await until(() => err(w), '报错') && err(w) === '这个名字不能用，换一个吧' && !b.in && nick(w) && !card(w).querySelector('button').disabled, '起了个不能用的：留在卡片上再起一个');
  nick(w).value = '小'; nick(w).dispatchEvent(new w.Event('input', { bubbles: true })); ok(err(w) === '', '一动手改，提示就收起来');
  submit(w, '小溪'); ok(await until(() => b.in, '进镇') && game.state.name === '小溪', '好名字：进镇'); w.close();

  section('存档里的名字不能用');
  const save = (name) => { fake.tables.cz_saves[uid] = { user_id: uid, save: { 'town.save.v1': JSON.stringify({ name, coins: 777, xp: 50 }) }, saved_at: 1 }; };
  save('badword');
  w = await open('/zhapiville/', { 'bb.auth': session }); g = gate(w); await until(() => g.in, '存档打开');
  game = gameOf(w, { name: 'badword', coins: 777, xp: 50 }); b = boot(w, game);
  ok(await until(() => nick(w), '换名字的卡片') && !b.in, '进镇前先出一张换名字的卡片');
  ok(/换一个再进镇/.test(card(w).textContent) && /钱、地和东西都还在/.test(card(w).textContent) && nick(w).value === '' && !/badword/i.test(card(w).textContent), '说得明白，框是空的，不把那个词再写一遍');
  ok(!!card(w).querySelector('a.cz-home, a[href]') , '不想改也能回游戏厅');
  submit(w, ''); await sleep(20); ok(/先起个名字/.test(err(w)) && !b.in && game.acts.length === 0, '空着不行');
  submit(w, 'BADWORD1'); await until(() => /不能用/.test(err(w)), '报错'); ok(/不能用/.test(err(w)) && !b.in, '再起一个不能用的：还是进不去');
  submit(w, '新的我'); ok(await until(() => b.in, '进镇') && game.state.name === '新的我' && game.state.coins === 777, '换好了：进镇，进度没动'); w.close();

  save('小溪'); w = await open('/zhapiville/', { 'bb.auth': session }); g = gate(w); await until(() => g.in, '存档打开');
  b = boot(w, gameOf(w, { name: '小溪', xp: 50 })); ok(await until(() => b.in, '进镇') && !nick(w), '名字没问题的老玩家：什么都不出，直接进'); w.close();
  save('badword'); fake.cz.noNames = true; w = await open('/zhapiville/', { 'bb.auth': session }); g = gate(w); await until(() => g.in, '存档打开');
  b = boot(w, gameOf(w, { name: 'badword', xp: 50 })); ok(await until(() => b.in, '进镇') && !nick(w), '库里还没装词表：照常进，不会把人挡在外面'); w.close(); fake.cz.noNames = false;

  section('登录名不能用的老账号、邀请链接');
  fake.users['old@x'] = { id: fake.newId(), email: 'old@x', pass: 'x', meta: { username: 'badword' } };
  w = await open('/zhapiville/', { 'bb.auth': JSON.stringify({ access_token: 't', user: { id: fake.users['old@x'].id, email: 'old@x', user_metadata: { username: 'badword' } } }) }); g = gate(w); await until(() => g.in, '老账号登录');
  b = boot(w, gameOf(w, { name: '新来的', xp: 0 })); ok(await until(() => nick(w), '起名字的卡片') && nick(w).value === '' && !b.in, '别的游戏里注册的脏登录名：登录得了，但不垫在框里，得另起一个'); w.close();
  const from = (n) => '/zhapiville/?from=' + encodeURIComponent(n) + '&u=11111111-2222-4333-8444-555555555555', line = (x) => ($(x, '.cz-invite-t') || {}).textContent || '';
  w = await open(from('阿明')); gate(w); await until(() => /阿明/.test(line(w)), '邀请条'); ok(line(w) === '阿明 邀请你来扎啤小镇做邻居', '好名字的邀请：写着是谁请的'); w.close();
  w = await open(from('badword')); gate(w); await until(() => line(w), '邀请条'); await sleep(80); ok(line(w) === '朋友邀请你来扎啤小镇做邻居', '有人把脏话塞进邀请链接：只写“朋友”'); w.close();
  server.close();
  ok(errors.length === 0, '页面脚本没有报错' + (errors.length ? '：' + errors.join(' | ') : ''));
}

/* 仓库和网站都是公开的：词表不能跑到里头去 */
section('页面里没有词表');
{
  const files = []; (function walk(d) { for (const e of fs.readdirSync(d, { withFileTypes: true })) { const p = path.join(d, e.name); if (e.isDirectory()) walk(p); else if (/\.(js|html|json)$/.test(e.name)) files.push(p); } })(GAME);
  ok(files.filter((f) => /cz_words|cz_word_add/.test(fs.readFileSync(f, 'utf8'))).length === 0, '网页文件里没有词表，也没有加词的入口');
}

console.log(`\n${pass} 项通过，${fail} 项没过`);
process.exit(fail ? 1 : 0);
