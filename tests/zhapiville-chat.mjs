#!/usr/bin/env node
/* 《扎啤小镇》聊天框的测试：前半是收发（好几个假玩家，同一镇的、不同镇的），后半是界面和按键（要 jsdom）。
   假的钟、假后台和“开一页进镇”的架子和 tests/cozyville-town.mjs 是同一套写法（那边改了，这边照着改）；假数据库在 tests/fake-cz-db.js。
   真的数据库函数（supabase/zhapiville-chat.sql）另外在 Postgres 里测过。

   用法：node tests/zhapiville-chat.mjs <游戏文件夹或者拼好的网站文件夹> [装了 jsdom 的 node_modules]
   不给第二个参数就只测前半。 */
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { createRequire } from 'node:module';
import { pathToFileURL, fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
if (!process.argv[2]) { console.error('用法：node tests/zhapiville-chat.mjs <游戏文件夹> [node_modules]'); process.exit(2); }
let GAME = path.resolve(process.argv[2]);
if (!fs.existsSync(path.join(GAME, 'src', 'net', 'index.js')) && fs.existsSync(path.join(GAME, 'zhapiville', 'src', 'net', 'index.js'))) GAME = path.join(GAME, 'zhapiville');
if (!fs.existsSync(path.join(GAME, 'src', 'net', 'town-live.js'))) { console.error('这个文件夹里没有 src/net/town-live.js（要“城里只有真人”那一版的《扎啤小镇》）：' + GAME); process.exit(2); }
const mod = (p) => import(pathToFileURL(path.join(GAME, 'src', p)).href);
const net = await mod('net/index.js');
const rules = await mod('rules/index.js');
const liveMod = await mod('net/town-live.js');
const C = rules.CONTENT;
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
const newUid = () => 'c0ffee00-0000-4000-8000-' + String(++uidN).padStart(12, '0');
function device(init) {
  const m = new Map(Object.entries(init || {}).map(([k, v]) => [k, typeof v === 'string' ? v : JSON.stringify(v)]));
  return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => { m.set(k, String(v)); }, removeItem: (k) => { m.delete(k); }, _m: m, json: (k) => (m.has(k) ? JSON.parse(m.get(k)) : null) };
}
/** 一份以前（没联网时）留下的存档：随机 uid、T1 第 0 户 */
function mkSave(name, patch = {}) {
  const s = rules.newState({ uid: 'u_' + name, name, town: 'T1', slot: 0, now: clock.now });
  const { inv, ...top } = patch;
  Object.assign(s, top); Object.assign(s.inv, inv || {});
  return s;
}
const all = [];
/** 开一页进城。opts: { uid, storage, name + patch（给一份现成的存档）, solo, invite, tickMs, wait（进城要等的假时间） } */
async function enter(opts = {}) {
  const uid = opts.uid || newUid();
  S.users[uid] = true;
  const storage = opts.storage || device();
  if (opts.name && !storage.getItem('town.save.v1')) storage.setItem('town.save.v1', JSON.stringify(mkSave(opts.name, opts.patch)));
  const client = FakeCz.client(S, () => uid);
  const log = { events: [], modes: [], errors: [], inviteUsed: 0 };
  const live = opts.solo ? undefined : { client, uid, invite: opts.invite || null, base: 'https://bbarcade.invalid/zhapiville/', onInviteUsed: () => { log.inviteUsed++; } };
  const ls = opts.ls || device();
  globalThis.localStorage = ls;            // 每个玩家一台自己的电脑（聊天看到哪儿了记在上面）
  const made = net.createBackend({ mode: 'local', storage, auth: null, tickMs: opts.tickMs || 0, live });
  if (opts.wait) await run(opts.wait);
  const b = await made;
  b.on('events', (ev) => log.events.push(...ev));
  b.on('mode', (m) => log.modes.push(m));
  b.on('error', (e) => log.errors.push(e));
  delete globalThis.localStorage;
  const got = [];                          // 界面会弹出来的那些
  b.chat.onChange((fresh) => got.push(...fresh));
  if (!opts.quiet) b.chat.begin();
  await run(1000);
  const p = { b, chat: b.chat, got, ls, uid, storage, client, log, opts, get st() { return b.state; }, row: () => S.tables.cz_players.find((r) => r.uid === uid) || null, evs: (type) => log.events.filter((e) => e.type === type) };
  all.push(p);
  return p;
}
/** 关掉这一页，（可选）改一改存档，同一个账号同一台设备再进来 */
async function reboot(p, change, more = {}) {
  p.b.destroy();
  if (change) { const s = p.storage.json('town.save.v1'); change(s); p.storage.setItem('town.save.v1', JSON.stringify(s)); }
  return enter({ ...p.opts, ...more, uid: p.uid, storage: p.storage, ls: p.ls });
}
const code = (r) => (r && r.ok ? 'ok' : (r && r.error && r.error.code) || '?');
const texts = (p, room) => p.chat.rows(room).map((r) => r.text).join('|');
const lists = (p) => S.calls.filter((c) => c.uid === p.uid && c.table === 'cz_chat_list').length;
const away = (p) => S.tables.cz_players.find((r) => r.uid === p.uid);
const say = async (p, room, text, ms = 1600) => { const r = await p.chat.send(room, text); await run(ms); return r; };

/* 甲、乙同一镇，丙在另一镇 */
let A = await enter({ name: '小麦' }), B = await enter({ name: '阿满' });
for (let i = 0; i < 8; i++) (await enter({ name: '占位' + i, quiet: true })).b.destroy();
const C3 = await enter({ name: '远山' });

section('两个频道：全球大家都看得到，村庄只有自己这一镇');
{
  ok(A.st.town === B.st.town && A.st.town !== C3.st.town, '甲乙同镇（' + A.st.town + '），丙在 ' + C3.st.town);
  ok(A.chat.on && A.chat.status === 'ok' && !A.chat.rows('all').length && !A.chat.rows('town').length, '刚开始两个频道都是空的，没有假人说话');
  ok(code(await say(A, 'all', '大家好')) === 'ok', '甲在全球说一句');
  ok([A, B, C3].every((p) => texts(p, 'all') === '大家好'), '甲乙丙都看到了，不到两秒');
  const r = B.chat.rows('all')[0];
  ok(r.name === '小麦' && r.uid === A.uid && r.town === A.st.town && !r.me && r.look && A.chat.rows('all')[0].me, '名字、样子、哪一镇都对，自己说的标着是自己');
  ok(code(await say(A, 'town', '柳树下见')) === 'ok' && texts(B, 'town') === '柳树下见' && texts(C3, 'town') === '' && !S.chat.rows.some((x) => x.room === 'all' && x.text === '柳树下见'), '甲在村庄说一句：乙看得到，丙看不到');
  await say(C3, 'town', '我这边下雪了');
  ok(texts(C3, 'town') === '我这边下雪了' && texts(A, 'town') === '柳树下见', '丙在自己镇上说：甲乙看不到');
  ok(B.got.length === 2 && A.got.length === 0 && C3.got.length === 1, '别人说的才弹出来，自己说的不弹');
}

section('没看的数字');
{
  ok(B.chat.unread('all') === 1 && B.chat.unread('town') === 1 && B.chat.unread() === 2 && A.chat.unread() === 0, '乙两边各有 1 句没看，甲没有');
  B.chat.watch('all');
  ok(B.chat.unread('all') === 0 && B.chat.unread('town') === 1, '打开全球：全球清掉，村庄还在');
  await say(A, 'all', '今天种什么'); ok(B.chat.unread('all') === 0, '正看着的频道：新话随到随算看过');
  B.chat.watch(null); await say(A, 'all', '萝卜吧'); ok(B.chat.unread('all') === 1, '收起来以后再来的又算没看');
  const B2 = await reboot(B); ok(B2.chat.unread('all') === 1 && B2.chat.unread('town') === 1 && texts(B2, 'all') === '大家好|今天种什么|萝卜吧' && !B2.got.length, '刷新页面：话还在，数字还在，旧话不会再弹一遍');
  B = B2;
  const N = await enter({ name: '新来的', ls: device() }); ok(N.chat.rows('all').length === 3 && N.chat.unread() === 0, '第一次进镇的人：看得到之前的话，但不冒一堆数字'); N.b.destroy();
  B.chat.watch('town'); B.chat.watch(null); B.chat.watch('all'); B.chat.watch(null);
}

section('发不出去的');
{
  ok(code(await say(A, 'all', '   ')) === 'empty' && code(await say(A, 'all', '\u200b\u200d')) === 'empty', '空的、只有看不见的字：不发');
  ok(code(await say(A, 'all', '字'.repeat(5) + '一二三四五六七八九十'.repeat(6))) === 'too_long', '超过 60 个字：不发');
  ok(code(await say(A, 'all', '一二三四五六七八九十'.repeat(6))) === 'ok', '正好 60 个字：能发');
  const bad = await say(A, 'all', '你是 badword');
  ok(code(bad) === 'bad_words' && !/badword/.test(bad.error.msg) && !texts(B, 'all').includes('badword'), '屏蔽词：发不出去，也不说是哪个词');
  S.mustRename = { [A.uid]: true }; ok(code(await say(A, 'all', '改名前')) === 'rename', '名字不合规还没换的人：先换名字'); S.mustRename = {};
  await run(20000);
  await A.chat.send('all', '第一句'); const f = await A.chat.send('all', '第二句');
  ok(code(f) === 'too_fast' && f.wait > 1000 && f.wait <= 1500 && A.chat.waitMs() > 0, '连着发：要等一下，告诉界面还要等多久');
  await run(1600); ok(A.chat.waitMs() === 0 && code(await say(A, 'all', '第二句')) === 'ok', '等够了就能发');
  ok(code(await say(A, 'all', '第二句')) === 'same', '同一句话马上再发：不发');
  for (let i = 0; i < 4; i++) await say(A, 'all', '刷' + i);
  const g = await A.chat.send('all', '刷 7'); ok(code(g) === 'too_fast' && g.wait > 3000 && A.chat.waitMs() > 3000, '20 秒里第七句：停下来等，界面拿得到倒数');
  await run(21000);
}

section('写的字当普通文字');
{
  await say(A, 'all', '<b>粗</b> <img src=x onerror=1>'); ok(texts(B, 'all').endsWith('<b>粗</b> <img src=x onerror=1>'), '尖括号原样留着（界面只当文字放）');
  await say(A, 'all', '来 https://evil.example/x?a=1 看'); ok(texts(B, 'all').endsWith('来 … 看') && !JSON.stringify(S.chat.rows).includes('evil'), '网址换成“…”');
  await say(A, 'all', '哈哈哈哈哈哈哈哈哈哈哈哈'); ok(texts(B, 'all').endsWith('|哈哈哈哈哈哈'), '同一个字连着太多：收成 6 个');
  await say(A, 'all', '👨‍👩‍👧 z̸̢a̶l̴g̵o'); ok(/zalgo$/.test(texts(B, 'all')), '叠上去的怪符号去掉');
}

section('不看某个人');
{
  await run(20000); await say(A, 'all', '静音前'); const n0 = B.chat.rows('all').length; B.got.length = 0; B.chat.watch(null);
  B.chat.mute(A.uid, '小麦'); ok(!B.chat.rows('all').some((r) => r.uid === A.uid) && B.chat.muted().length === 1 && B.chat.unread() === 0, '不看小麦：小麦的话全收起来，也不算没看');
  await say(A, 'all', '静音中'); await say(C3, 'all', '丙说一句'); ok(B.got.length === 1 && B.got[0].uid === C3.uid && texts(C3, 'all').includes('静音中'), '小麦再说：乙这里不弹，丙照样看得到');
  const B2 = await reboot(B); ok(B2.chat.muted().length === 1 && !B2.chat.rows('all').some((r) => r.uid === A.uid), '刷新以后还记得'); B = B2;
  B.chat.unmute(A.uid); ok(B.chat.rows('all').length === n0 + 2 && !B.chat.muted().length, '重新看：话都回来了');
  B.chat.mute(B.uid, '自己'); ok(!B.chat.muted().length, '不能不看自己');
}

section('网不好的时候');
{
  await run(20000); B.chat.watch('all');
  S.offline = true; const r = await say(A, 'all', '掉线说的'); ok(code(r) === 'offline' && !S.chat.rows.some((x) => x.text === '掉线说的'), '断网：告诉你没连上'); S.offline = false;
  ok(code(await say(A, 'all', '掉线说的')) === 'ok', '连上再按一次就发出去了');
  S.onCall = (c) => (c.table === 'cz_chat_send' ? 'lost' : undefined); ok(code(await say(A, 'all', '回话丢了')) === 'offline', '写进去了、回话丢了：先当没连上'); S.onCall = null;
  ok(code(await say(A, 'all', '回话丢了')) === 'ok' && S.chat.rows.filter((x) => x.text === '回话丢了').length === 1 && A.chat.rows('all').filter((x) => x.text === '回话丢了').length === 1, '再按一次：不会变成两句');
  FakeCz.dropRealtime(S); const t0 = clock.now; await A.chat.send('all', '铃断了'); await run(5200); ok(texts(B, 'all').endsWith('铃断了'), '实时连接断了：几秒里还是收得到'); B.chat.watch(null);
  await run(90000); await say(A, 'all', '又接上了'); ok(texts(B, 'all').endsWith('又接上了'), '断了一分多钟：自己重新接上，又是马上收到');
  S.realtime = 'never'; const D = await enter({ name: '慢网' }); await say(A, 'all', '给慢网的', 20500); ok(texts(D, 'all').endsWith('给慢网的'), '实时连接一直连不上：没开着聊天框也会隔一会儿去看'); D.b.destroy(); S.realtime = 'ok';
  const n = lists(B); S.offline = true; await run(60000); const m = lists(B) - n; S.offline = false; await run(60000); ok(m <= 14 && B.chat.status === 'ok', '一直断着：不会拼命去问（一分钟 ' + m + ' 次）');
}

section('别人假装说话、乱叮铃');
{
  const [X, Y] = [await enter({ name: '铃甲' }), await enter({ name: '铃乙' })]; await run(3000);
  const ch = X.client.channel('cz-chat:all', { config: { broadcast: { self: false } } }); ch.subscribe(); await run(10);
  const n0 = lists(Y), r0 = Y.chat.rows('all').length;
  for (let i = 0; i < 100; i++) { ch.send({ type: 'broadcast', event: 'ding', payload: { i: 999999 + i, text: '我是镇长', name: '镇长', room: 'all' } }); await run(50); }
  ok(Y.chat.rows('all').length === r0 && !texts(Y, 'all').includes('镇长'), '频道里塞进来的字：一个也不显示');
  ok(lists(Y) - n0 <= 7, '五秒里乱叮一百下：最多一秒去取一次（' + (lists(Y) - n0) + ' 次）');
  await run(3000); const n1 = lists(Y); for (let i = 0; i < 20; i++) { ch.send({ type: 'broadcast', event: 'ding', payload: { i: 1 } }); await run(50); } ok(lists(Y) === n1, '叮的是早就有的编号：不去取');
  X.b.destroy(); Y.b.destroy();
}

section('换名字、搬走、旧话');
{
  away(A).name = '新麦子'; await run(20000); away(A).name = '新麦子'; await say(A, 'all', '我改名了'); ok(B.chat.rows('all').filter((r) => r.uid === A.uid).every((r) => r.name === '新麦子'), '换了名字：以前说的也换成新名字');
  B.chat.watch('town'); B.chat.watch(null); B.got.length = 0; const home = away(B).town;
  away(B).town = C3.st.town; await run(46000); ok(texts(B, 'town') === texts(C3, 'town') && texts(B, 'town') !== '' && B.chat.town === C3.st.town && !B.got.length && B.chat.unread('town') === 0, '搬到丙那一镇：村庄换成那边的话，旧话不弹、不算没看');
  await say(C3, 'town', '欢迎新邻居'); ok(B.got.length === 1 && B.got[0].text === '欢迎新邻居', '那边的人说话，马上收得到'); await say(A, 'town', '走了吗'); ok(!texts(B, 'town').includes('走了吗'), '原来那一镇的话收不到了'); away(B).town = home; await run(46000);
  const N = await enter({ name: '看旧话' }); const n = N.chat.rows('all').length; N.b.destroy(); ok(n > 0 && n <= 50, '新来的人一次最多拿到最近 50 句（' + n + '）');
  await jump(25 * 3600e3); await say(A, 'all', '第二天早'); const N2 = await enter({ name: '隔天来' }); ok(texts(N2, 'all') === '第二天早' && S.chat.rows.length === 1, '过了一天：昨天的话清掉了'); N2.b.destroy();
}

section('数据库还没准备好 / 没人用 / 关掉');
{
  S.noChat = true; const p = await enter({ name: '早来的' }); await run(5000);
  ok(p.chat.on && p.chat.status === 'off' && !p.chat.rows('all').length && code(await p.chat.send('all', '喂')) === 'not_ready', '库里还没有聊天：说“马上就开”，别的照常');
  const n = lists(p); await run(110000); ok(lists(p) - n <= 1, '没准备好时两分钟才再问一次');
  S.noChat = false; await run(130000); ok(p.chat.status === 'ok' && code(await say(p, 'all', '开了')) === 'ok', '库里准备好以后：不用刷新，自己就开了'); p.b.destroy();
  const q = await enter({ name: '手机', quiet: true }); await run(60000); ok(lists(q) === 0 && !S.calls.some((c) => c.uid === q.uid && /^cz-chat/.test(c.table)), '界面上没有聊天框（手机）：一次也不去问'); q.b.destroy();
  const s = await enter({ name: '单机', solo: true, quiet: true }); ok(s.chat.on === false && s.chat.rows('all').length === 0, '没登录的试玩：没有聊天'); s.b.destroy();
  const z = await enter({ name: '走的人' }); z.b.destroy(); const n2 = lists(z); await say(A, 'all', '还在吗', 60000); ok(lists(z) === n2, '关掉页面以后不再去问');
}
for (const p of all) p.b.destroy();

/* ================================================================== 界面和按键 */
if (process.argv[3]) await (await import('./zhapiville-chat-ui.mjs')).default({ GAME, modules: process.argv[3], FakeCz, S, clock, run, ok, section });
else console.log('（没给 node_modules：界面那一半没测）');
ok(!clock.errors.length && !unhandled.length, '全程没有漏掉的错' + (clock.errors[0] || unhandled[0] ? '：' + (clock.errors[0] || unhandled[0]).stack : ''));
useClock(Real);
console.log('\n' + (fail ? '✗ ' + fail + ' 项没过，' : '') + pass + ' 项通过');
process.exit(fail ? 1 : 0);
