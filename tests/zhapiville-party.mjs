#!/usr/bin/env node
/* 《扎啤小镇》敲钟玩一局的测试：好几个玩家接在内存里的假 Supabase 上（tests/fake-cz-db.js），一起敲钟、捡星星、打大史莱姆。
   测的是 src/net/fun.js（谁先谁后、坏纸条、断线、晚来）、src/rules/party.js（一局怎么排、领奖），
   src/world/party.js 里算位置的那几个函数，还有 town-live.js 里“人走开了就别再显示在线”。
   时间是假的，不连真的 Supabase。

   用法：node tests/zhapiville-party.mjs <游戏文件夹>（也可以给拼好的网站文件夹，会去找里面的 zhapiville/） */
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { createRequire } from 'node:module';
import { pathToFileURL, fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
if (!process.argv[2]) { console.error('用法：node tests/zhapiville-party.mjs <游戏文件夹>'); process.exit(2); }
let GAME = path.resolve(process.argv[2]);
if (!fs.existsSync(path.join(GAME, 'src', 'net', 'index.js')) && fs.existsSync(path.join(GAME, 'zhapiville', 'src', 'net', 'index.js'))) GAME = path.join(GAME, 'zhapiville');
if (!fs.existsSync(path.join(GAME, 'src', 'net', 'town-live.js'))) { console.error('这个文件夹里没有 src/net/town-live.js（要“城里只有真人”那一版的《扎啤小镇》）：' + GAME); process.exit(2); }
const mod = (p) => import(pathToFileURL(path.join(GAME, 'src', p)).href);
const net = await mod('net/index.js');
const rules = await mod('rules/index.js');
const liveMod = await mod('net/town-live.js');
const funMod = await mod('net/fun.js');
const plans = await mod('rules/party.js');
const C = rules.CONTENT, PARTY = C.PARTY;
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
  const made = net.createBackend({ mode: 'local', storage, auth: null, tickMs: opts.tickMs || 0, live });
  if (opts.wait) await run(opts.wait);
  const b = await made;
  b.on('events', (ev) => log.events.push(...ev));
  b.on('mode', (m) => log.modes.push(m));
  b.on('error', (e) => log.errors.push(e));
  await run(1);
  const p = { b, uid, storage, client, log, opts, get st() { return b.state; }, row: () => S.tables.cz_players.find((r) => r.uid === uid) || null, evs: (type) => log.events.filter((e) => e.type === type) };
  all.push(p);
  return p;
}
const code = (r) => (r && r.ok ? 'ok' : (r && r.error && r.error.code) || '?');


const G = PARTY.games, LEAD = PARTY.leadMs;
const rooms = () => S.rooms['cz-fun:T1'] || { subs: [] };
const sendsOf = (uid) => S.calls.filter((c) => c.kind === 'channel' && c.op === 'send' && c.uid === uid && c.table.startsWith('cz-fun:')).length;
/** 一群人进同一个镇、都连上敲钟的频道 */
async function crowd(n, more = {}) {
  const ps = [];
  for (let i = 0; i < n; i++) { const p = await enter({ name: '住户' + (all.length + 1), ...more }); p.fun = p.b.fun; p.seen = []; p.fun.on((e) => p.seen.push(e)); ps.push(p); }
  /* 只有自己镇的人敲得响：镇满了会分到 T2 去，这里都算住在 T1 */
  for (const p of ps) { p.st.town = 'T1'; if (p.row()) p.row().town = 'T1'; p.fun.join('T1'); }
  await run(3000);
  return ps;
}
/** 像真的画面那样，每 100 毫秒给每个人叫一次 tick */
let beatN = 0;                 // 走了几个 100 毫秒
async function play(ps, ms, each) { for (let t = 0; t < ms; t += 100) { await run(100); beatN++; for (const p of ps) { p.fun.tick(); if (each) each(p, p.fun.view()); } } }
const same = (ps, f) => new Set(ps.map((p) => JSON.stringify(f(p)))).size === 1;
const board = (p) => p.fun.people().map((x) => [x.uid, x.n, x.place]);
const stars = (p) => plans.starPlan(p.fun.view().seed).map((_, i) => p.fun.star(i));
const quit = async (ps) => { for (const p of ps) p.b.destroy(); await run(10); };
/** 站在旁边乱喊的人：直接往频道里塞纸条 */
async function heckler(town = 'T1') {
  const uid = newUid(); S.users[uid] = true;
  const ch = FakeCz.client(S, () => uid).channel('cz-fun:' + town, { config: { broadcast: { self: false } } });
  ch.subscribe(() => {}); await run(5);
  return { uid, async say(p) { ch.send({ type: 'broadcast', event: 'fun', payload: p }); await run(1); }, close() { ch.unsubscribe(); } };
}

/* ================================================================== 一局怎么排 */
section('一局怎么排：同一个种子到哪儿都一样');
{
  const a = plans.starPlan(12345), b = plans.starPlan(12345), c = plans.starPlan(54321);
  ok(JSON.stringify(a) === JSON.stringify(b) && JSON.stringify(a) !== JSON.stringify(c), '星星：种子一样就一模一样，种子不同就不同');
  ok(a.length === plans.STAR.n && a.every((s, i) => s.at > 0 && s.end > s.at && s.end <= G.star.ms && s.r >= 0 && s.r < 1 && (!i || s.at >= a[i - 1].at - 800)), '每颗都在这一局里落下来、也在这一局里消失');
  ok(a.filter((s) => s.big).length === 5, '一局五颗大星');
  let good = true;
  for (let k = 0; k < 50; k++) { const p = plans.slimePlan(k * 7919); if (!p.every((h, i) => h.warn < h.jump && h.jump < h.land && h.land < G.slime.ms && (!i || h.warn - p[i - 1].land >= 2000))) good = false; }
  ok(good, '大史莱姆：每一下都先亮红圈再跳，两下之间至少歇两秒');
  ok(plans.bossMax(1) < 45 && plans.bossMax(2) > plans.bossMax(1) && plans.bossMax(5) < plans.bossMax(1) * 5, '血跟着人数涨，但是人越多越好打');
  ok(plans.partyScore('slime', 0, true) === 0 && plans.partyScore('star', 12) === 12 && plans.partyScore('star', 42) === 42 && plans.partyScore('star', 999) === 70 && plans.partyScore('slime', 40, true) <= 30 && plans.partyScore('slime', 40, true) > plans.partyScore('slime', 40, false), '领奖报的分：没动手是 0，封顶 30，打倒了多一点');
}

/* ================================================================== 位置 */
section('星星掉在走得到的地方');
{
  const w = await mod('world/party.js'), { buildTown } = await mod('world/maps.js').catch(() => ({}));
  const maps = await mod('world/maps.js'), build = buildTown || (maps.BUILDERS && maps.BUILDERS.town);
  const map = build(), spots = w.starSpots(map);
  ok(spots.length > 120, '钟楼广场一带有 ' + spots.length + ' 个能落星星的地方');
  ok(JSON.stringify(spots) === JSON.stringify(w.starSpots(build())), '谁来算都是同一份');
  const bell = map.spots.find((s) => s.kind === 'bell');
  ok(!!bell && spots.every((p) => Math.hypot(p.x - bell.x, p.y - bell.y) < 330), '都离钟不远');
  const at = w.starPlaces(spots, plans.starPlan(777));
  let near = 1e9; for (let i = 1; i < at.length; i++) near = Math.min(near, Math.hypot(at[i].x - at[i - 1].x, at[i].y - at[i - 1].y));
  ok(at.length === plans.STAR.n && near >= 30, '前后两颗不会落在一块儿（最近隔 ' + Math.round(near) + '）');
  const hop = w.bossPlaces(map, plans.slimePlan(777));
  ok(hop.length === plans.slimePlan(777).length && hop.every((p) => Math.hypot(p.x - bell.x, p.y - bell.y) < 200), '大史莱姆一直在广场上');
}

/* ================================================================== 敲钟 */
section('敲钟：全镇都收到，同时敲也只有一局');
{
  const ps = await crowd(4), [a, b, c, d] = ps;
  ok(rooms().subs.length === 4 && ps.every((p) => p.fun.live), '四个人都在镇上的频道里');
  ok(ps.every((p) => p.fun.view().phase === 'none' && p.fun.waitMs() === 0), '没人敲的时候什么也没有，谁都能敲');
  ok(a.fun.ring('nope') === false && a.fun.ring('__proto__') === false && a.fun.ring('star') === true && a.fun.ring('star') === false, '不认识的玩法敲不响；敲了一下不能马上再敲');
  await play(ps, 500);
  ok(same(ps, (p) => [p.fun.view().id, p.fun.view().game, p.fun.view().seed, p.fun.view().by]) && b.fun.view().phase === 'lead' && b.fun.view().by === a.uid, '大家看到的是同一局，也知道是谁敲的');
  ok(ps.every((p) => Math.abs(p.fun.view().t - a.fun.view().t) < 50), '倒数对得上');
  ok(b.fun.ring('slime') === false, '别人敲过了，就等这一局');
  ok(b.seen.filter((e) => e.type === 'ring').length === 1 && a.seen.filter((e) => e.type === 'ring').length === 1, '每人只提醒一次');
  await quit(ps);

  const qs = await crowd(5);
  qs[3].fun.ring('slime'); qs[1].fun.ring('star'); qs[4].fun.ring('star');
  ok(!same(qs.slice(1), (p) => p.fun.view().id), '三个人同一刻敲：一开始各有各的');
  await play(qs, 1500);
  ok(same(qs, (p) => [p.fun.view().id, p.fun.view().seed, p.fun.view().game]), '半秒以后五个人都是同一局');
  await play(qs, LEAD);
  ok(same(qs, (p) => p.fun.view().phase) && qs[0].fun.view().phase === 'run', '一起开局');
  await quit(qs);

  /* 一个的钟快三分钟、一个慢四分钟（服务器的钟没对上时）：照“还有几毫秒开始”来 */
  const mk = (off) => { const uid = newUid(); S.users[uid] = true; const client = FakeCz.client(S, () => uid); const seen = []; const fun = funMod.createFun({ P: { fun: funMod.funWire(client), people: async () => [], skew: () => 0 }, getState: () => ({ uid, name: 'x' }), clock: () => clock.now + off }); fun.join('T1'); fun.on((e) => seen.push(e)); return { uid, fun, seen }; };
  const e = [mk(0), mk(180000), mk(-240000)]; await run(2500);
  e[1].fun.ring('star'); await play(e, 800);
  ok(same(e, (p) => p.fun.view().id) && e.every((p) => Math.abs(p.fun.view().t - e[1].fun.view().t) < 60), '各人的钟差几分钟，倒数照样对得上');
  for (const p of e) p.fun.stop();
}

/* ================================================================== 抢星星 */
section('抢星星：一颗只归一个人，到哪儿都是同一个结果');
{
  const ps = await crowd(3), [a, b, c] = ps;
  a.fun.ring('star'); await play(ps, LEAD + 200);
  const plan = plans.starPlan(a.fun.view().seed);
  ok(a.fun.claim(0) === false || plan[0].at <= a.fun.view().t, '还没落地的星星捡不了');
  while (a.fun.view().t < plan[0].at + 50) await play(ps, 100);
  ok(a.fun.claim(0) && b.fun.claim(0), '两个人同一刻踩上同一颗：手上都先亮一下');
  await play(ps, 700);
  const own = a.fun.star(0);
  ok(same(ps, (p) => p.fun.star(0)) && (own === a.uid || own === b.uid) && own === [a.uid, b.uid].sort()[0], '路上走一圈以后，三个人都认定是同一个人的');
  const loser = own === a.uid ? b : a;
  ok(loser.seen.some((e) => e.type === 'lost' && e.i === 0), '没抢到的那个知道自己没抢到');
  ok(c.fun.claim(0) === false, '被人捡走的，别人再踩也没用');
  /* 三个人各捡各的，差几毫秒 */
  const before = ps.map((p) => sendsOf(p.uid)); const t0 = clock.now; let burst = 0;
  await play(ps, 45000, (p, v) => { plan.forEach((s, i) => { if (v.t >= s.at + 200 * ps.indexOf(p) && v.t < s.end && !p.fun.star(i) && (i % 3 === ps.indexOf(p) || i % 5 === 0)) p.fun.claim(i); }); });
  ps.forEach((p, i) => { burst = Math.max(burst, (sendsOf(p.uid) - before[i]) / ((clock.now - t0) / 1000)); });
  ok(burst <= 4, '一个人每秒最多发四张（这里最忙的是 ' + burst.toFixed(1) + '）');
  await play(ps, G.star.ms - a.fun.view().t + 2500);
  ok(same(ps, (p) => p.fun.result().rows.map((r) => [r.uid, r.n, r.place])) && a.fun.result().rows.length === 3, '名次三个人看到的一样');
  const sum = a.fun.result().rows.reduce((n, r) => n + r.n, 0), all = plan.reduce((n, s) => n + (s.big ? 3 : 1), 0);
  ok(sum > 20 && sum <= all, '加起来不会比天上掉的多（' + sum + ' / ' + all + '）');
  ok(ps.every((p) => p.fun.view().phase === 'after' && p.fun.waitMs() > 10000 && p.fun.ring('star') === false), '刚玩完，要歇一会儿才能再敲');

  /* 领奖 */
  const coins = a.st.coins, prize = a.fun.prize(), me = a.fun.result().me;
  ok(prize && prize.game === 'star' && prize.score === me.n && prize.id === a.fun.result().id && prize.players === 3 && prize.place === me.place, '该领的奖：自己的分、几个人玩的、第几名');
  ok(a.fun.prize() === null, '一局只给一次');
  let r = await a.b.act({ type: 'party_end', ...prize });
  ok(r.ok && a.st.coins > coins && a.evs('party').length === 1 && rules.partyView(a.st, clock.now).n === 1, '规则收下了，铜板到手');
  r = await a.b.act({ type: 'party_end', ...prize });
  ok(code(r) === 'party_done' && rules.partyView(a.st, clock.now).n === 1, '同一局再报一次：规则不认（party_done）');
  r = await a.b.act({ type: 'party_end', ...prize, id: 'anotherone12' });
  ok(code(r) === 'party_soon' && rules.partyView(a.st, clock.now).n === 1, '别的局报得太快：也不认（party_soon）');
  { const st = JSON.parse(JSON.stringify(a.st)), late = clock.now + 10 * 60000, again = (q) => { try { return rules.apply(st, { type: 'party_end', ...q }, late); } catch (e) { return { error: e }; } }, one = again(prize), two = again({ ...prize, id: 'anotherone12' });
    ok(code(one) === 'party_done' && (two.ok !== false && !two.error), '开着两个标签页：同一局过了十分钟再领也只算一次，新的一局照领'); }
  await play(ps, 21000);
  ok(a.fun.waitMs() === 0 && b.fun.ring('slime') === true, '歇够了，又能敲了');
  await play(ps, 600);
  ok(same(ps, (p) => p.fun.view().id), '第二局大家也都收到了');
  await quit(ps);
}

/* ================================================================== 刷新、一直在后台 */
section('玩到一半刷新了、一直切在别的页面');
{
  const uid = newUid(); S.users[uid] = true; let note = '', off = 0;
  const open = () => { const seen = [], f = funMod.createFun({ P: { people: async () => [] }, getState: () => ({ uid, name: 'x' }), clock: () => clock.now + off, keep: { get: () => note, set: (v) => { note = v; } } }); f.join('T1'); f.on((e) => seen.push(e)); return { fun: f, seen }; };
  let a = open(); a.fun.ring('star'); const plan = plans.starPlan(a.fun.view().seed), id = a.fun.view().id;
  off += LEAD + plan[0].at + 60; a.fun.tick(); ok(a.fun.claim(0), '捡到一颗');
  a.fun.stop(); a = open(); a.fun.tick();
  ok(a.fun.view().id === id && a.fun.view().phase === 'run' && a.fun.star(0) === uid && a.fun.people()[0].n === (plan[0].big ? 3 : 1), '玩到一半刷新：还是这一局，捡到的还在');
  off += 5000; const j = plan.findIndex((x, i) => i && a.fun.view().t > x.at && a.fun.view().t < x.end); a.fun.tick(); ok(a.fun.claim(j), '接着捡');
  off += G.star.ms; a.fun.tick(); a.fun.stop(); a = open(); a.fun.tick();
  const p = a.fun.prize(); ok(p && p.id === id && p.score >= 2, '刚完就刷新，奖还没领：回来补上');
  a.fun.paid(id); a.fun.stop(); a = open(); a.fun.tick(); ok(note === '' && a.fun.view().phase === 'none' && !a.fun.prize(), '领过了：再刷新就没有了');
  a.fun.ring('star'); off += LEAD + plans.starPlan(a.fun.view().seed)[0].at + 60; a.fun.claim(0); off += 10 * 60000; a.fun.tick();
  const end = a.seen.find((e) => e.type === 'end'); ok(end && end.result.stale && a.fun.pending === 1, '切走十分钟才回来：奖照领，领奖台不再弹出来');
  for (const bad of ['{', '5', '[]', JSON.stringify({ u: uid, town: 'T1', id: '<x>', game: 'star', seed: 1, at: clock.now + off }), JSON.stringify({ u: uid, town: 'T1', id: 'abcdefgh12', game: 'constructor', seed: 1, at: clock.now + off })]) { note = bad; const q = open(); q.fun.tick(); if (q.fun.view().phase !== 'none') ok(false, '坏掉的纸条不认：' + bad); q.fun.stop(); }
  note = JSON.stringify({ u: newUid(), town: 'T1', id: 'abcdefgh12', game: 'star', s: 1, seed: 1, by: uid, at: clock.now + off, c: [], n: 0 }); const q = open(); ok(q.fun.view().phase === 'none', '换了一个号登录：不接别人那一局'); q.fun.stop(); a.fun.stop();
}

/* ================================================================== 坏纸条 */
section('别人写来的一律不信');
{
  const ps = await crowd(2), [a, b] = ps, x = await heckler();
  const good = { k: 'ring', u: x.uid, id: 'abcdefgh1234', g: 'star', s: clock.now + LEAD, left: LEAD, seed: 7, by: x.uid };
  const bad = [null, 5, 'x', [], {}, { k: 'ring' }, { ...good, u: 'me' }, { ...good, g: 'constructor' }, { ...good, g: ['star'] }, { ...good, id: '<img>' }, { ...good, id: 'a' }, { ...good, seed: -1 }, { ...good, seed: 1.5 }, { ...good, seed: '7' },
    { ...good, left: 9e9 }, { ...good, left: NaN }, { ...good, left: -9e6 }, { ...good, by: 'someone' }, { ...good, s: 'now' }, { ...good, s: Infinity }, { k: '__proto__', u: x.uid }, { k: 'me', u: x.uid, id: 'none' }];
  for (const m of bad) { await x.say(m); await run(400); }
  ok(ps.every((p) => p.fun.view().phase === 'none' && p.seen.length === 0), bad.length + ' 张坏纸条，一张也没当真');
  a.fun.ring('star'); await play(ps, LEAD + 3000);
  const id = a.fun.view().id, plan = plans.starPlan(a.fun.view().seed);
  const i0 = plan.findIndex((s) => s.at < a.fun.view().t);
  a.fun.claim(i0); await play(ps, 600);
  const was = JSON.stringify(board(b));
  const T = () => a.fun.view().t | 0;
  for (const c of [[0], 'x', { 0: 1 }, [99, 100], [-1, 100], [1.5, 100], [0, '5'], Array(400).fill(1), [plan.length - 1, 100], [1, 9e9]]) { await x.say({ k: 'me', u: x.uid, id, c }); await run(300); }
  ok(JSON.stringify(board(b)) === was, '认不得的形状、还没落地的星星：一颗也不算');
  await x.say({ k: 'me', u: x.uid, id, c: [], n: 999, score: 999, scores: { [a.uid]: 500, [b.uid]: 500 }, uid: a.uid, name: '<b>假名</b>' }); await run(400);
  ok(JSON.stringify(board(a)) === was && JSON.stringify(board(b)) === was, '纸条里写着别人的总分：没人看，谁的分也没变');
  await play(ps, 6000);
  await x.say({ k: 'me', u: x.uid, id, c: [i0, plan[i0].at] }); await run(300);
  ok(a.fun.star(i0) === a.uid && b.fun.star(i0) === a.uid, '过了好几秒才说“其实是我先捡的”：不算');
  const many = []; plan.forEach((s, i) => { if (s.at < T()) many.push(i, T()); });
  await x.say({ k: 'me', u: x.uid, id, c: many }); await run(300);
  const xn = (p) => (p.fun.people().find((r) => r.uid === x.uid) || { n: 0 }).n;
  ok(many.length > 6 && xn(b) <= 3 && xn(a) === xn(b), '一口气说自己捡了 ' + many.length / 2 + ' 颗：只认一颗');
  /* 冒充 a 说话：a 自己的分只看自己做了什么；别人那边 a 会马上更正 */
  const mine = a.fun.people().find((r) => r.uid === a.uid).n;
  await x.say({ k: 'me', u: a.uid, id, c: [] }); await run(100);
  await play(ps, 1500);
  ok(a.fun.people().find((r) => r.uid === a.uid).n === mine && (b.fun.people().find((r) => r.uid === a.uid) || {}).n === mine, '有人冒充我清掉我的分：我这儿不变，别人那儿一秒就更正');
  const k0 = b.seen.length; for (let k = 0; k < 300; k++) await x.say({ k: 'ring', u: x.uid, id: 'spamspam' + String(k).padStart(4, '0'), g: 'slime', s: 1, left: 5000, seed: k, by: x.uid });
  ok(b.fun.view().id === id && b.seen.slice(k0).every((e) => e.type !== 'ring' && e.type !== 'swap'), '开了局以后一直乱敲：不换局，也不提醒');
  ok(b.fun.who(x.uid).name === '邻居', '名字不看纸条，库里没有这个人就叫“邻居”');
  b.fun.who(a.uid); await play(ps, 1500);
  ok(b.fun.who(a.uid).name === a.st.name && b.fun.who(a.uid).look, '库里有的，名字和样子从库里来');
  x.close(); await quit(ps);
}

/* ================================================================== 一个人、断线、晚来 */
section('一个人也能玩；断线照样玩完；晚来的接得上');
{
  const p = await enter({ solo: true, name: '独行侠' }); p.fun = p.b.fun; p.fun.join(p.st.town);
  ok(p.fun.ring('slime') && p.fun.live === false, '没联网：一个人也敲得响');
  await play([p], LEAD + 100);
  let hits = 0; await play([p], 74000, (q) => { if (beatN % 6 === 0 && q.fun.hit()) hits++; });
  const res = p.fun.result(), z = p.fun.prize();
  ok(res && res.won && res.rows.length === 1 && hits === plans.bossMax(1), '一个人慢慢打（一秒不到两下）也打得倒：' + hits + ' 下');
  ok(z && z.players === 1 && z.place === 1 && z.score > 15 && z.score <= 30, '分数 ' + (z && z.score));
  ok((await p.b.act({ type: 'party_end', ...z })).ok, '领到奖');
  p.b.destroy();

  S.realtime = 'never';
  const ps = await crowd(1), [a] = ps;
  ok(a.fun.live === false && a.fun.ring('star'), 'Realtime 连不上：照样敲得响');
  await play(ps, LEAD + 4000, (q) => { for (let i = 0; i < 10; i++) q.fun.claim(i); });
  const n = a.fun.people()[0].n;
  ok(n > 0, '自己捡得到');
  S.realtime = 'ok';
  const [b] = await crowd(1);
  await play([a, b], 47000);
  ok(a.fun.live && b.fun.view().id === a.fun.view().id && b.fun.view().late && JSON.stringify(board(a)) === JSON.stringify(board(b)), '接上以后，别人也看到这一局和他的分');
  await quit([a, b]);

  const qs = await crowd(2); qs[0].fun.ring('star'); await play(qs, LEAD + 15000, (q, v) => { if (v.phase === 'run') plans.starPlan(v.seed).forEach((s, i) => { if (v.t > s.at + 300 && i % 2 === qs.indexOf(q)) q.fun.claim(i); }); });
  const [late] = await crowd(1); await play([...qs, late], 1500);
  ok(late.fun.view().phase === 'run' && late.fun.view().late === true && JSON.stringify(stars(late)) === JSON.stringify(stars(qs[0])), '开局半分钟才进来：接着玩，谁捡了哪颗都知道');
  const plan = plans.starPlan(late.fun.view().seed), free = plan.findIndex((s, i) => late.fun.view().t > s.at + 30 && late.fun.view().t < s.end - 500 && !late.fun.star(i));
  await play([...qs, late], 3000); const f2 = plan.findIndex((s, i) => late.fun.view().t > s.at && late.fun.view().t < s.end && !late.fun.star(i));
  late.fun.claim(free >= 0 && !late.fun.star(free) ? free : f2); await play([...qs, late], 800);
  ok(same([...qs, late], board) && late.fun.people().some((r) => r.me), '晚来的也能得分');
  /* 中途走了一个：他的分留着，局照常完 */
  await quit([qs[1]]);
  await play([qs[0], late], 50000);
  ok(same([qs[0], late], (q) => q.fun.result().rows.map((r) => [r.uid, r.n])) && qs[0].fun.result().rows.length === 3, '有人中途走了：别人照样玩完，他的分还在榜上');
  /* 断一下线，期间捡的，最后那张纸条会补上 */
  await play([qs[0], late], 22000);
  qs[0].fun.ring('slime'); await play([qs[0], late], LEAD + 1000, (q) => q.fun.hit());
  FakeCz.dropRealtime(S); await play([qs[0], late], 3000, (q) => { if (q === late) q.fun.hit(); });
  ok(!qs[0].fun.live && late.fun.people().find((r) => r.me).n > 5, '线断了，手上不停');
  await play([qs[0], late], 47000);
  ok(qs[0].fun.live && same([qs[0], late], board), '接回来以后分又对上了');
  await quit([qs[0], late]);

  /* 换镇：到这儿为止算一局 */
  const [m, k] = await crowd(2); m.fun.ring('slime'); await play([m, k], LEAD + 5000, (q) => q.fun.hit());
  m.fun.join('T2'); const pz = m.fun.prize();
  ok(m.fun.view().phase === 'none' && pz && pz.score > 0 && pz.players === 2, '打到一半去了别的镇：打了几下算几下');
  m.fun.join('T1'); await play([m, k], 2500);
  ok(m.fun.prize() === null, '再回来也不会领第二回');
  await quit([m, k]);
}

/* ================================================================== 大史莱姆 */
section('大史莱姆：血大家一起打，倒了都知道');
{
  const ps = await crowd(4);
  ps[2].fun.ring('slime'); await play(ps, LEAD + 200);
  await play(ps, 6000, (p) => { if (beatN % 7 === 0) p.fun.hit(); });
  ok(same(ps, (p) => p.fun.boss().max) && ps[0].fun.boss().max === plans.bossMax(4), '四个人动手：血是四个人的量');
  const x = await heckler(); await x.say({ k: 'me', u: x.uid, id: ps[0].fun.view().id, n: 999, a: 0, d: 1 }); await run(300);
  const xn = ps[0].fun.people().find((r) => r.uid === x.uid);
  ok(!ps[0].fun.boss().dead && (!xn || xn.n < 45), '有人说自己打了 999 下、它已经倒了：只按这段时间打得出的下数算（' + (xn ? xn.n : 0) + '）');
  x.close();
  await play(ps, 45000, (p) => { if (beatN % 7 === 0) p.fun.hit(); });
  ok(ps.every((p) => p.fun.result() && p.fun.result().won) && same(ps, (p) => p.fun.result().rows.map((r) => [r.uid, r.n])), '倒了，榜单一样');
  ok(ps.every((p) => p.seen.filter((e) => e.type === 'dead').length === 1 && p.seen.filter((e) => e.type === 'end').length === 1), '每个人只看它倒一次、结一次账');
  await quit(ps);
}

/* ================================================================== 走开的人 */
section('人走开了就别再显示在线');
{
  const page = () => { const L = {}; const t = { addEventListener: (e, f) => (L[e] = L[e] || new Set()).add(f), removeEventListener: (e, f) => L[e] && L[e].delete(f), fire: (e) => { for (const f of [...(L[e] || [])]) f({}); }, count: () => Object.values(L).reduce((n, s) => n + s.size, 0) }; return t; };
  const mk = async (name) => { const uid = newUid(); S.users[uid] = true; const win = page(), doc = page(); doc.hidden = false; const live = liveMod.createLive({ client: FakeCz.client(S, () => uid), uid, page: { win, doc } }); const st = { ...mkSave(name), uid }; await live.hello(st); live.presence.join('town:T1', { name, look: st.look }); let here = new Map(); live.presence.onPeers((m) => { here = m; }); await run(1500); return { uid, win, doc, live, here: () => here, row: () => S.tables.cz_players.find((r) => r.uid === uid) }; };
  const a = await mk('小甲'), b = await mk('小乙');
  const seesB = async () => a.here().has(b.uid), online = async () => (await a.live.people([b.uid]))[0].online;
  const wiggle = async (ms) => { for (let t = 0; t < ms; t += 20000) { a.win.fire('pointermove'); await run(20000); } };
  ok(await seesB() && await online(), '两个人都在：互相看得见');
  await wiggle(160000);
  ok(await seesB() && await online(), '两分多钟没动：还在');
  await wiggle(40000);
  ok(!(await seesB()) && !(await online()), '三分钟没动：从眼前消失了，也不显示在线');
  ok(b.here().has(a.uid), '他那边还看得见别人');
  const beats = S.calls.filter((c) => c.uid === b.uid && c.op === 'update').length;
  await wiggle(120000);
  ok(S.calls.filter((c) => c.uid === b.uid && c.op === 'update').length === beats, '走开以后不再往库里报');
  b.win.fire('keydown'); await run(300);
  ok(await seesB() && await online(), '一按键马上回来');
  b.doc.hidden = true; b.doc.fire('visibilitychange'); await wiggle(20000); await run(5000);
  ok(!(await seesB()) && !(await online()), '切到别的标签页二十几秒：也算走开');
  b.win.fire('pointermove'); await run(300); ok(!(await online()), '页面还藏着，不算回来');
  b.doc.hidden = false; b.doc.fire('visibilitychange'); await run(300);
  ok(await seesB() && await online() && b.row().scene === 'town:T1', '切回来马上在');
  b.doc.hidden = true; b.doc.fire('visibilitychange'); await run(6000); b.doc.hidden = false; b.doc.fire('visibilitychange'); await run(10000);
  ok(await online(), '切出去几秒就回来：没掉过线');
  a.live.destroy(); b.live.destroy();
  ok(a.win.count() + a.doc.count() + b.win.count() + b.doc.count() === 0, '关掉以后不留监听');
}

/* ================================================================== 收尾 */
section('收尾');
{
  await run(200);
  ok(clock.errors.length === 0 && unhandled.length === 0, '没有漏掉的错' + (clock.errors[0] ? '：' + clock.errors[0].stack : unhandled[0] ? '：' + (unhandled[0].stack || unhandled[0]) : ''));
  ok([...clock.timers.values()].filter((t) => t.every).length === 0, '没有还在响的定时器');
  useClock(Real);
}
console.log('\n' + pass + ' 过，' + fail + ' 没过');
process.exitCode = fail ? 1 : 0;
