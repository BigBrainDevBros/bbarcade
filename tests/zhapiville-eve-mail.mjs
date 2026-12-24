#!/usr/bin/env node
/* 《扎啤小镇》信箱里的字条，和交易行标价。
   前半是收发（几个假玩家，同一镇的、不同镇的；假数据库在 tests/fake-cz-db.js），中间是地图上的小旗，后半是界面（要 jsdom）。
   真的数据库函数（supabase/zhapiville-eve-mail.sql）另外在 Postgres 16 里测过：冒名、写给自己、一天两条、改日期、读别人的信、脏话、超长。

   用法：node tests/zhapiville-eve-mail.mjs <游戏文件夹或者拼好的网站文件夹> [装了 jsdom 的 node_modules] */
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { pathToFileURL } from 'node:url';

if (!process.argv[2]) { console.error('用法：node tests/zhapiville-eve-mail.mjs <网站> [node_modules]'); process.exit(2); }
let GAME = path.resolve(process.argv[2]);
if (!fs.existsSync(path.join(GAME, 'src', 'net', 'post.js'))) GAME = path.join(GAME, 'zhapiville');
const mod = (p) => import(pathToFileURL(path.join(GAME, 'src', p)).href);
const FakeCz = createRequire(import.meta.url)('./fake-cz-db.js');
const { livePost, createPost, POST_MAX } = await mod('net/post.js'), { liveChat, createChat } = await mod('net/chat.js'), net = await mod('net/index.js'), rules = await mod('rules/index.js');
let pass = 0, fail = 0;
const ok = (c, what) => { if (c) { pass++; console.log('  ✓ ' + what); } else { fail++; console.log('  ✗ ' + what); } };
const section = (t) => console.log(t);
const lost = []; process.on('unhandledRejection', (e) => lost.push(e));

/* ------------------------------------------------------------------ 假的钟：和 tests/zhapiville-chat.mjs 一个写法 */
const Real = { setTimeout, clearTimeout, setInterval, clearInterval, setImmediate, Date };
const DAY = 86400000, clock = { now: Date.UTC(2026, 11, 24, 12, 0, 0), seq: 0, timers: new Map() };       // 台北晚上八点
const add = (fn, ms, args, every) => { const t = { id: ++clock.seq, at: clock.now + Math.max(0, Number(ms) || 0), fn, args, every, unref() { return t; }, ref() { return t; }, hasRef: () => false }; clock.timers.set(t.id, t); return t; };
const Fake = { setTimeout: (fn, ms, ...a) => add(fn, ms, a, 0), setInterval: (fn, ms, ...a) => add(fn, ms, a, Math.max(1, Number(ms) || 0)), clearTimeout: (t) => { if (t && t.id) clock.timers.delete(t.id); },
  Date: class extends Real.Date { constructor(...a) { if (a.length) super(...a); else super(clock.now); } static now() { return clock.now; } } };
Fake.clearInterval = Fake.clearTimeout;
const useClock = (set) => { for (const k of ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'Date']) globalThis[k] = set[k]; };
useClock(Fake);
const S = FakeCz.createState({ users: {}, now: () => Date.now(), defer: (fn) => Real.setImmediate(fn) });
async function drain() { for (let quiet = 0, i = 0; quiet < 3 && i < 20000; i++) { await new Promise((r) => Real.setImmediate(r)); quiet = S.inflight === 0 ? quiet + 1 : 0; } }
async function run(ms = 0) {
  const end = clock.now + ms; await drain();
  for (;;) {
    let next = null; for (const t of clock.timers.values()) if (t.at <= end && (!next || t.at < next.at || (t.at === next.at && t.id < next.id))) next = t;
    if (!next) break;
    clock.now = Math.max(clock.now, next.at); if (next.every) next.at = clock.now + next.every; else clock.timers.delete(next.id);
    next.fn(...next.args); await drain();
  }
  clock.now = end; await drain();
}
const calls = (uid, table) => S.calls.filter((c) => (!uid || c.uid === uid) && (c.table === table || c.name === table || c.fn === table)).length;

/* ------------------------------------------------------------------ 玩家 */
let n = 0;
function person(name, town = 'T1', o = {}) {
  const uid = o.uid || 'c0ffee33-0000-4000-8000-' + String(++n).padStart(12, '0'); S.users[uid] = true;
  if (!S.tables.cz_players.some((p) => p.uid === uid)) FakeCz.plant(S, 'cz_players', { uid, name, look: { hat: 1 }, town, slot: (n - 1) % 10 });
  const db = FakeCz.client(S, () => uid), q = async (p) => { const r = await p; if (r.error) throw r.error; return r.data; }, clean = { cleanName: (x) => String(x || '邻居').slice(0, 16), cleanLook: (l) => l || {} };
  const P = { uid, chat: liveChat(q, db, clean), post: livePost(q, db, clean) };
  const chat = createChat({ P, getState: () => ({ name, look: {}, town }), ls: null }), post = createPost({ P, chat, clock: () => clock.now }), fresh = [];
  post.onChange((l) => fresh.push(...l));
  if (!o.noChat) { chat.enter(); chat.begin(); } if (!o.away) post.enter();
  return { uid, name, town, chat, post, fresh, db };
}
const rowsOf = () => (S.post ? S.post.rows : []);

section('还没开张：库里没跑那份 SQL');
{
  S.noPost = true; const a = person('早来的', 'T5'), b = person('他邻居', 'T5'); await run(2000);
  const v = await a.post.view(b.uid), p = await a.post.put(b.uid, 'T5', '嗨');
  ok(a.post.status === 'off' && a.post.rows().length === 0 && a.post.unread() === 0, '状态是还没开张，信箱是空的');
  ok(!v.ok && v.error.code === 'not_ready' && v.error.msg === '信箱还没开张' && !p.ok && p.error.code === 'not_ready', '点别人信箱、硬塞：都是“信箱还没开张”');
  S.noPost = false; const w = await a.post.view(b.uid); await run(3000);
  ok(w.ok && w.note === null && a.post.status === 'ok', '之后开张了：不用刷新，再点一次就能用');
  a.post.stop(); b.post.stop(); a.chat.stop(); b.chat.stop();
}
section('塞一条');
const A = person('小麦'), B = person('阿满'), Y = person('远山', 'T2'); await run(3000);
{
  const r = await A.post.put(B.uid, 'T1', '  明天一起钓鱼\n别忘了  ');
  ok(r.ok && r.note.text === '明天一起钓鱼 别忘了' && A.post.sentTo(B.uid), '塞进去了，前后空格和换行收拾干净');
  await run(3000);
  const l = B.post.rows();
  ok(l.length === 1 && l[0].name === '小麦' && l[0].uid === A.uid && !l[0].seen && B.post.unread() === 1 && B.fresh.length === 1, '对方在线：三秒内就收到，知道是谁塞的');
  ok(Y.post.rows().length === 0 && A.post.rows().length === 0, '别人和写信的人自己信箱里都没有');
  const again = await A.post.put(B.uid, 'T1', '再来一条');
  ok(!again.ok && again.error.code === 'today' && again.note.text === '明天一起钓鱼 别忘了' && rowsOf().filter((x) => x.to_uid === B.uid).length === 1, '同一天第二条：塞不进，看到的是今天那条');
  const v = await A.post.view(B.uid); ok(v.ok && v.note.text === '明天一起钓鱼 别忘了', '再开这家信箱：直接看到今天塞的那条');
  ok((await A.post.put(Y.uid, 'T2', '换一家可以')).ok, '同一天塞给另一户可以'); await run(4000);
  ok(Y.post.unread() === 1, '住在别的镇也马上收得到');
  ok((await B.post.put(A.uid, 'T1', '好')).ok, '阿满回塞一条可以');
}
const many = (k) => Array.from({ length: k }, (_, i) => '天地玄黄宇宙洪荒'[i % 8]).join('');      // 同一个字连着写会被收成六个，所以换着写
section('不让塞的');
{
  const code = async (to, t) => { const r = await A.post.put(to, 'T1', t); return r.ok ? 'ok' : r.error.code; }, c = person('空信箱'); await run(100);
  ok(await code(A.uid, '写给自己') === 'self', '写给自己');
  ok(await code(c.uid, '   ') === 'empty' && await code(c.uid, '\u200b') === 'empty', '没写字、只有看不见的字');
  ok(await code(c.uid, many(POST_MAX + 1)) === 'too_long', '61 个字');
  const before = calls(A.uid, 'cz_post_put');
  ok(await code(c.uid, '你这个 badword') === 'bad_words' && calls(A.uid, 'cz_post_put') === before, '屏蔽词：浏览器这边先问了，没往库里塞');
  S.noNames = true; ok(await code(c.uid, '你这个 badword') === 'bad_words', '问不到词表：库里自己再拦一次'); S.noNames = false;
  ok(await A.post.check('你好') === true && await A.post.check('badword') === false, '边写边问：能写 / 不能写');
  S.mustRename = { [A.uid]: true }; ok(await code(c.uid, '嗨') === 'rename', '名字不合规还没换的：先换名字'); S.mustRename = {};
  ok(await code('c0ffee33-0000-4000-8000-999999999999', '嗨') === 'no_home', '没这户');
  ok(await code(c.uid, many(POST_MAX)) === 'ok', '正好 60 个字可以');
  const raw = await A.db.rpc('cz_post_mark', { p_ids: rowsOf().filter((r) => r.to_uid === B.uid).map((r) => r.id), p_toss: true }); ok(raw.data && raw.data.n === 0 && !rowsOf().some((r) => r.tossed), '写信的人扔不掉别人信箱里的');
  c.post.stop(); c.chat.stop();
}
section('看过、扔掉');
{
  const id = B.post.rows()[0].id; B.post.read(id);
  ok(B.post.unread() === 0, '看过了：旗子马上落下'); await run(100); ok(rowsOf().find((r) => r.id === id).seen, '库里也记上了');
  B.post.toss(id); ok(B.post.rows().length === 0, '扔掉：马上就没了'); await run(5000); await B.post.pull();
  ok(B.post.rows().length === 0 && rowsOf().find((r) => r.id === id).tossed, '再取一次也没有');
  ok((await A.post.put(B.uid, 'T1', '扔了再塞')).error.code === 'today', '对方扔了，当天也不能再塞一条');
  // 记的时候断网：屏幕上算看过，连上以后补记
  const y = Y.post.rows()[0]; S.offline = true; Y.post.read(y.id); await run(500); S.offline = false; await Y.post.pull(); await run(100);
  ok(Y.post.unread() === 0 && rowsOf().find((r) => r.id === y.id).seen, '没连上时看的：连上以后补记');
}
section('不在线、换日、别的情形');
{
  const off = person('下线的人', 'T1', { away: true, noChat: true });
  await A.post.put(off.uid, 'T1', '你不在，先塞这儿'); off.post.enter(); await run(500);
  ok(off.post.unread() === 1 && off.fresh.length === 0, '不在线时塞的：上线就看到旗子，不当成刚来的吵一声');
  await B.post.put(off.uid, 'T1', '我也塞一条'); await run(56000 + 15000);
  ok(off.post.unread() === 2 && off.fresh.length === 1, '实时连接用不了：一分钟左右自己去看一眼也能收到');
  // 台北 4 点换日，和留言本同一套
  const to4 = 1704052800000 + (Math.floor((clock.now - 1704052800000) / DAY) + 1) * DAY - clock.now;
  await run(to4 - 1000); ok((await A.post.put(B.uid, 'T1', '还是今天')).error.code === 'today', '台北 03:59：还算今天');
  await run(1000); const r = await A.post.put(B.uid, 'T1', '新的一天'); ok(r.ok, '04:00 一过就能再塞');
  await run(200000); ok(!A.post.sentTo(Y.uid) && A.post.sentTo(B.uid), '昨天塞过的那几户，今天不再算塞过');
  // 回话丢了
  const c = person('丢信的'); await run(100); S.onCall = (i) => ((i.name || i.fn || i.table) === 'cz_post_put' ? 'lost' : undefined);
  const l1 = await A.post.put(c.uid, 'T1', '到了没'); S.onCall = null; const l2 = await A.post.put(c.uid, 'T1', '到了没');
  ok(!l1.ok && l1.error.code === 'offline' && l2.ok && rowsOf().filter((x) => x.to_uid === c.uid).length === 1, '塞进去了但回话丢了：再按一次算成功，不会两条');
  // 上限
  for (let i = 0; i < 50; i++) { const uid = 'c0ffee44-0000-4000-8000-' + String(i).padStart(12, '0'); FakeCz.plant(S, 'cz_players', { uid, name: '客' + i, look: {}, town: 'T' + (20 + Math.floor(i / 10)), slot: i % 10 }); if (i < 49) S.post.rows.push({ id: ++S.post.seq, to_uid: c.uid, from_uid: uid, text: '第' + i, day: 1, at: clock.now, seen: false, tossed: false }); }
  ok((await B.post.put(c.uid, 'T1', '挤一挤')).error.code === 'full', '压着 50 封没看的：塞不进，请他先看'); await c.post.pull(); await run(3000); await c.post.pull();
  ok(c.post.rows().length === 50, '50 封一封没少'); c.post.read(c.post.rows()[0].id); await run(100); ok((await B.post.put(c.uid, 'T1', '挤一挤')).ok, '看过一封又能塞了');
  // 吵不动
  const c0 = calls(B.uid, 'cz_post_list'); for (let i = 0; i < 200; i++) A.chat.nudge('T1', B.uid); await run(5000);
  ok(calls(B.uid, 'cz_post_list') - c0 <= 4, '有人对着实时频道狂叫：五秒里最多去取两三次');
  for (const p of [off, c]) { p.post.stop(); p.chat.stop(); }
  const s0 = S.calls.length; const z = person('走的人'); await run(100); z.post.stop(); z.chat.stop(); const s1 = calls(z.uid, 'cz_post_list'); await run(400000); ok(calls(z.uid, 'cz_post_list') === s1 && S.calls.length > s0, '关掉页面以后不再去取');
}
section('接到几种后台上');
{
  const device = () => { const m = new Map(); return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k) }; };
  globalThis.localStorage = device();
  const solo = await net.createBackend({ mode: 'local', storage: device(), auth: null, tickMs: 0 });
  ok(solo.post && !solo.post.on && solo.post.status === 'off' && (await solo.post.put(A.uid, 'T1', '嗨')).error.msg === '信箱还没开张', '没联网的试玩：信箱还没开张');
  const uid = 'c0ffee55-0000-4000-8000-000000000001'; S.users[uid] = true; const st = device(); st.setItem('town.save.v1', JSON.stringify(rules.newState({ uid: 'u_x', name: '真后台', town: 'T1', slot: 0, now: clock.now })));
  const made = net.createBackend({ mode: 'local', storage: st, auth: null, tickMs: 0, live: { client: FakeCz.client(S, () => uid), uid, base: 'https://bbarcade.invalid/zhapiville/' } }); await run(4000); const b = await made; b.chat.begin(); await run(3000);
  ok(b.post.on && b.post.status === 'ok' && (await b.post.put(A.uid, 'T1', '从整套后台塞的')).ok, '联网的整套后台：进了镇自己就去取信，也塞得出去'); await run(4000);
  ok(A.post.rows().some((r) => r.uid === uid && r.name === '真后台'), '名字以库里的为准'); b.destroy(); solo.destroy();
}
section('一共多少实时消息');
{
  S.meter = {}; const c = person('数数的'); await run(5000); const joins = S.meter.joins; S.meter.msgs = 0; S.meter.bcast = 0; await A.post.put(c.uid, 'T1', '数一下'); await run(5000);
  const heard = S.meter.bcast || S.meter.msgs; ok(heard > 0 && heard <= 12, '塞一条只叫一声，最多传给同镇的人（这次 ' + heard + ' 条）');
  ok(joins <= 2, '信箱没有另开频道（进来时一共 ' + joins + ' 条，都是聊天的）'); S.meter = null; c.post.stop(); c.chat.stop();
}

section('地图上的小旗');
{
  const { createLetters } = await mod('world/letters.js'), J = (f) => JSON.parse(fs.readFileSync(path.join(GAME, 'assets', f), 'utf8')), F = {}, AN = {}; for (const f of ['story.json', 'post.json']) { const j = J(f); Object.assign(F, j.frames); Object.assign(AN, j.anims); }
  const spots = [0, 1, 2].map((slot) => ({ kind: 'mailbox', slot, x: 100 * slot + 50, y: 60 })), region = { dx: 7, dy: 0, map: { spots, plots: [{ slot: 0 }, { slot: 1 }, { slot: 2 }] } };
  let t = 0, story = null, unread = 0; const sent = new Set();
  const post = { unread: () => unread, sentTo: (u) => sent.has(u) }, on = {};
  const L = createLetters({ art: { has: (k) => !!F[k], anim: (k) => AN[k], frame: (k) => k }, time: () => t, cur: () => region, towns: () => [{ region, town: 'T1', mine: true, bySlot: new Map([[0, { uid: 'u0' }], [1, { uid: 'n1' }], [2, { uid: 'n2' }]]) }], game: { state: { slot: 0 }, backend: { post }, rules: { storyView: () => ({ unread: story }) }, on: (k, f) => { on[k] = f; } } });
  const draw = () => { const l = []; L.draw({ add: (f, x, y) => l.push(f + '@' + x) }); return l; }, play = (s) => { const seen = new Set(); let l = []; for (let i = 0; i < s * 60; i++) { t += 1 / 60; l = draw(); for (const f of l) seen.add(f.split('@')[0]); } return { l, seen }; };
  ok(draw().length === 0, '没有信：什么也不画');
  unread = 1; const up = play(1); ok(['pw_r0', 'pw_r1'].every((f) => up.seen.has(f)) && up.l.some((f) => /^pw_f\d@62$/.test(f)) && up.l.some((f) => f === 'pw_bubble@57'), '来了字条：小蓝旗一格格升起来，头顶冒信封');
  story = 'stars'; on.state(); const both = play(7); ok(both.seen.has('bubble') && both.seen.has('pw_bubble') && both.seen.has('flag_0'), '旧信也没看：红旗和蓝旗轮着亮'); story = null; on.state();
  play(1); unread = 0; const down = play(1); ok(down.seen.has('pw_r0') && down.l.length === 0, '看完：旗子落下去，收掉');
  sent.add('n1'); const nb = play(1); ok(nb.l.length === 1 && /^pw_f\d@162$/.test(nb.l[0]), '我今天塞过的那户：他家信箱竖着小蓝旗，别家没有');
}

/* ================================================================== 界面 */
if (process.argv[3]) {
  const { JSDOM } = createRequire(path.join(path.resolve(process.argv[3]), 'x.js'))('jsdom');
  const win = new JSDOM('<!doctype html><body><div class="tn-v-leftrow"></div><div id="ui"></div></body>', { url: 'https://bbarcade.invalid/zhapiville/' }).window, doc = win.document, $ = (q) => doc.querySelector(q), $$ = (q) => [...doc.querySelectorAll(q)];
  win.HTMLCanvasElement.prototype.getContext = () => ({ drawImage() {}, fillRect() {}, clearRect() {} }); win.matchMedia = (q) => ({ matches: false, media: q, addEventListener() {}, removeEventListener() {} });
  for (const k of ['document', 'localStorage', 'matchMedia', 'Node', 'HTMLElement', 'getComputedStyle']) Object.defineProperty(globalThis, k, { value: win[k], configurable: true, writable: true });
  Object.defineProperty(globalThis, 'window', { value: win, configurable: true, writable: true }); globalThis.addEventListener = win.addEventListener.bind(win); if (!globalThis.CSS) globalThis.CSS = { escape: (s) => String(s).replace(/["\\]/g, '\\$&') };
  const realFetch = globalThis.fetch; globalThis.fetch = async () => ({ ok: false, status: 404 }); const warn = console.warn; console.warn = () => {};
  const core = await mod('ui/core.js'), story = (await mod('ui/story.js')).default, reg = (await mod('ui/post.js')).default;
  const me = A, st = rules.newState({ uid: me.uid, name: '小麦', town: 'T1', slot: 0, now: clock.now }); st.xp = 50;
  const game = { state: st, rules, content: rules.CONTENT, backend: { post: me.post, now: () => clock.now }, on: () => () => {}, emit() {}, act: async () => ({ ok: true }), sfx: { play() {} }, world: { scene: 'home', charSprite: () => null } };
  core.setGame(game); const ui = { open: core.openByName, close: core.closePanel, registerPanel: core.registerPanel }; story(ui, game); reg(ui, game); await run(100);
  const type = (t) => { const i = $('.tn-n-in'); i.value = t; i.dispatchEvent(new win.Event('input', { bubbles: true })); }, click = (e) => e.dispatchEvent(new win.MouseEvent('click', { bubbles: true, cancelable: true })), key = (k, more = {}) => { const e = new win.KeyboardEvent('keydown', { key: k, bubbles: true, cancelable: true, ...more }); $('.tn-n-in').dispatchEvent(e); return e; }, shut = () => { core.closePanel(); };

  section('界面：写一条');
  const d = person('大树'), owner = { uid: d.uid, name: '大树', look: {} }; await run(100);
  ok(ui.post.hint(owner) === '给大树塞张字条', '走到跟前：脚下写着给大树塞张字条');
  ui.post.write(owner, 'T1'); await run(200);
  ok(!!$('.tn-n-in') && $('.tn-n-to').textContent === '给大树' && $('.tn-n-go').disabled, '打开是一张空信纸，没写字按不了');
  let out = 0; doc.addEventListener('keydown', () => { out++; }); key('w'); ok(out === 0, '打字的键不会漏出去让人走路'); 
  type('字'.repeat(70)); ok(Array.from($('.tn-n-in').value).length === 60 && $('.tn-n-count').textContent === '60/60', '最多写 60 个字');
  type('badword'); await run(1000); ok($('.tn-n-bad').textContent === '这句塞不进去，换个说法' && $('.tn-n-go').disabled, '写了不能写的：停一下就提醒，按不了');
  type('你家的树真高'); shut(); ui.post.write(owner, 'T1'); await run(200); ok($('.tn-n-in').value === '你家的树真高', '写了一半关掉：再打开还在');
  key('Enter', { isComposing: true }); await run(100); ok(rowsOf().every((r) => r.to_uid !== d.uid), '拼音选字的回车不算');
  key('Enter'); await run(6000);
  ok(rowsOf().some((r) => r.to_uid === d.uid && r.from_uid === me.uid && r.text === '你家的树真高') && !$('.tn-n-in') && $('.tn-n-text').textContent === '你家的树真高' && !!$('.tn-n-mark'), '回车塞进去：纸上盖了邮戳，不能再写');
  shut(); ui.post.write(owner, 'T1'); await run(300); ok(/今天塞过了/.test($('.tn-n-foot').textContent) && $('.tn-n-text').textContent === '你家的树真高' && /今天塞过了/.test(ui.post.hint(owner)), '再去开：今天塞过了，还有自己写的那条'); shut();
  S.noPost = true; const e = person('新镇', 'T7'); game.backend.post = e.post; await run(500); ui.post.write(owner, 'T1'); await run(300);
  ok(!core.currentPanel() && /信箱还没开张/.test(doc.body.textContent), 'SQL 没跑：只弹一句“信箱还没开张”，不开面板'); S.noPost = false; game.backend.post = me.post; e.post.stop(); e.chat.stop();

  section('界面：自己家的信箱');
  for (const r of me.post.rows()) me.post.toss(r.id); await run(3000);
  ui.open('mail'); ok(!$('.tn-n-shelf') && !!$('.tn-m-still') && !!$('[data-key="mayor"]') && $$('.tn-m-env').length === 6, '没有字条：镇长的信、旧住户的五格都在，和原来一样'); shut();
  for (let i = 0; i < 6; i++) S.post.rows.push({ id: ++S.post.seq, to_uid: me.uid, from_uid: 'c0ffee44-0000-4000-8000-' + String(i).padStart(12, '0'), text: '第 ' + i + ' 封', day: 2, at: clock.now - (6 - i) * 1000, seen: i < 1, tossed: false });
  await me.post.pull(); await run(3000); const badge = $('.tn-n-badge');
  ok(!badge.hidden && badge.textContent === '5', '左上角跳出小信封，写着 5 封没看');
  ui.open('mail'); ok($$('.tn-n-one').length === 3 && !!$('[data-key="mayor"]') && $$('.tn-m-env').length === 6 && $('.tn-n-name').textContent === '客5', '字条单独一格，写着谁塞的；原来的信一封不少');
  click($$('.tn-n-turn')[1]); ok($$('.tn-n-one').map((x) => x.querySelector('.tn-n-name').textContent).join() === '客2,客1,客0' && $$('.tn-n-one.read').length === 1, '翻到后几封，看过的是拆开的信封'); shut();
  ui.mail(); ok($('.tn-n-text').textContent === '第 1 封' && $('.tn-n-to').textContent === '客1' && me.post.unread() === 4, '走到信箱按 E：先拆最早那封没看的，算看过');
  click($('.tn-m-nav.l')); ok($('.tn-n-text').textContent === '第 2 封' && me.post.unread() === 3, '往新的翻');
  click($('.tn-n-bin')); ok(me.post.rows().length === 6, '废纸篓点一下只是晃一晃'); click($('.tn-n-bin')); await run(1500); ok(me.post.rows().length === 5 && $('.tn-n-text').textContent === '第 1 封', '再点一下才扔，接着看旁边那封');
  ui.post.open(); ui.post.open(); ui.post.open(); ok(me.post.unread() === 0 && badge.hidden, '都看完：小信封收起来'); shut();

  section('交易行标价：没有压价，直接打数字');
  globalThis.fetch = realFetch; core.setGame(game);
  st.inv.turnip = 9; const market = (await mod('ui/market.js')).default; game.backend.market = { listings: async () => [], mine: async () => [], sold: async () => [] }; game.backend.stalls = null; market(ui, game); ui.open('market', { tab: 'sell' }); await run(500);
  let inp = $('.tn-b-pricef input'); if (!inp) { const t = $$('.tn-tab').find((x) => /卖/.test(x.textContent)); if (t) { click(t); await run(300); inp = $('.tn-b-pricef input'); } }
  const put = (v) => { inp.value = v; inp.dispatchEvent(new win.Event('input', { bubbles: true })); }, [minus, plus] = $$('.tn-b-pricef .tn-step-b');
  put('888888'); ok(inp.value === '888888' && !/多半不会买/.test(doc.body.textContent), '直接打 888888：收下，不吓唬人');
  put('１２００'); ok(inp.value === '1200', '全角数字也认'); put('5000000'); ok(inp.value === '999999' && plus.disabled, '超过库里能存的：停在 999999');
  put('100'); let k = 0; while (inp.value !== '999999' && k < 400) { click(plus); k++; } ok(k < 90, '只按加号，从 100 加到顶也就 ' + k + ' 下'); put('1200'); click(plus); const u = inp.value; click(minus); ok(u === '1300' && inp.value === '1200', '加一下减一下回到原处');
  put('1'); click(minus); ok(inp.value === '1', '最低一个铜板'); shut(); console.warn = warn; d.post.stop(); d.chat.stop();
} else console.log('（没给 node_modules：界面那一半没测）');
ok(!lost.length, '全程没有漏掉的错' + (lost[0] ? '：' + (lost[0].stack || lost[0]) : ''));
useClock(Real);
console.log('\n' + pass + ' 项通过，' + fail + ' 项没过');
process.exit(fail ? 1 : 0);
