#!/usr/bin/env node
/* 《扎啤小镇》“大家住进一个镇”镇外那一半的测试：门牌过了十号、街自己长、数据库还没放开时照旧。
   前半是分门牌、速度、门牌怎么念、老存档；后半把真的镇子在 jsdom 里开起来，中心十户、枫林街七户，自己住在街上。
   假的钟、假后台和“把镇子开起来”的架子跟 tests/zhapiville-eve-bike.mjs 是同一套写法（那边改了，这边照着改）；假数据库在 tests/fake-cz-db.js，
   S.maxSlot = 409 是跑过 supabase/zhapiville-bigtown.sql，不设就是还没跑。名字、编号都是编的。

   用法：node tests/zhapiville-bigtown-net.mjs <游戏文件夹或者拼好的网站文件夹> [装了 jsdom 和 @napi-rs/canvas 的 node_modules]
   不给第二个参数就只测前半。 */
import fs from 'node:fs';
import path from 'node:path';
import { createRequire, registerHooks } from 'node:module';
import { pathToFileURL, fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
if (!process.argv[2]) { console.error('用法：node tests/zhapiville-bigtown-net.mjs <游戏文件夹> [node_modules]'); process.exit(2); }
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
let S = FakeCz.createState({ users: {}, now: () => Date.now(), defer: (fn) => Real.setImmediate(fn) });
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

/* ------------------------------------------------------------------ 玩家 */
let uidN = 0;
const newUid = () => 'b16700fa-0000-4000-8000-' + String(++uidN).padStart(12, '0');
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
/** 关掉这一页，（可选）改一改存档，同一个账号同一台设备再进来 */
async function reboot(p, change, more = {}) {
  p.b.destroy();
  if (change) { const s = p.storage.json('town.save.v1'); change(s); p.storage.setItem('town.save.v1', JSON.stringify(s)); }
  return enter({ ...p.opts, ...more, uid: p.uid, storage: p.storage });
}
const code = (r) => (r && r.ok ? 'ok' : (r && r.error && r.error.code) || '?');
const H = await mod('data/homes.js'), atlas = await mod('world/atlas.js'), K = await mod('world/homekey.js'), PACE = await mod('world/pace.js'), B0 = await mod('data/bike.js'), { cleanPlan, defaultPlan } = await mod('data/townplan.js');
const fresh = (more = {}) => { S = FakeCz.createState({ users: {}, now: () => Date.now(), defer: (fn) => Real.setImmediate(fn), ...more }); };
const RICH = { xp: 900, coins: 777, stats: { harvested: 40, sold: 30 } }, N = (i) => '住户' + '一二三四五六七八九十甲乙丙丁戊己庚辛壬癸'[i % 20] + (i > 19 ? i : '');
/** 直接往库里放几户：fill('T1', [0, 1, 12]) → 他们的 uid */
const fill = (town, slots, more = {}) => slots.map((slot) => { const uid = newUid(); S.users[uid] = true; FakeCz.plant(S, 'cz_players', { uid, name: N(uidN), look: { skin: slot % 4, hat: -1 }, town, slot, ...more }); return uid; });
const seq = (a, b) => Array.from({ length: b - a + 1 }, (_, i) => a + i), rows = (town) => S.tables.cz_players.filter((r) => r.town === town).map((r) => r.slot).sort((a, b) => a - b);

section('哪一户在哪张图上');
{
  ok(K.homeKey('T1', 9) === 'town:T1' && K.homeKey('T1', 10) === 'street:T1-1' && K.homeKey('T1', 29) === 'street:T1-1' && K.homeKey('T1', 30) === 'street:T1-2' && K.homeKey('T2', 12) === 'town:T2' && K.homeKey('T1', undefined) === 'town:T1', '中心十户、一条街一张图；别的镇没有街');
  atlas.setStreets(2); ok(atlas.exists(K.homeKey('T1', 31), 2) && !atlas.exists(K.homeKey('T1', 51), 2), '街修到哪儿，图就有到哪儿');
  { const m = { plots: [{ slot: 14 }, { slot: 10 }] }; ok(K.plotOf(m, 10) === m.plots[1] && K.plotOf(m, 3) === null && K.plotOf(null, 3) === null, '找地看门牌，不看下标；没有就是 null'); }
  atlas.setStreets(0);
}
section('门牌怎么念');
{
  const plan = cleanPlan({ v: 1, streets: { 1: { name: '桂花街' } } });
  ok(H.homeLabel(2) === '中心街 3 号' && /^枫林街 1 号$/.test(H.homeLabel(10)) && H.homeLabel(12, plan) === '桂花街 3 号', [H.homeLabel(2), H.homeLabel(10), H.homeLabel(12, plan)].join('、'));
}
section('镇多大，走多快');
{
  const v = [0, 1, 2, 3, 4, 20].map(PACE.townPace); ok(v[0] === 1 && v[1] > 1.2 && v[1] < 1.3 && v.every((x, i) => !i || x >= v[i - 1]) && v[5] === 1.6, '没有街和从前一样，往后慢慢加，最多 1.6 倍：' + v.map((x) => x.toFixed(2)).join('、'));
  const at = (k, n = 1) => PACE.paceAt(atlas.place(k), n);
  ok(at('town:T1') === v[1] && at('street:T1-1') === v[1] && ['wild:T1', 'wild2:T1', 'wild3:T1', 'plaza', 'road:1', 'town:T2'].every((k) => at(k) === 1) && PACE.paceAt(null, 3) === 1, '只管这一个镇和它的街；野外、广场、大路、屋里照旧');
  let p = 1.6, worst = 0; for (let i = 0; i < 120; i++) { const q = PACE.easePace(p, 1, 1 / 60); worst = Math.max(worst, p - q); p = q; } ok(p === 1 && worst < 0.07, `走进野外是慢慢变回来的：一帧最多变 ${worst.toFixed(3)} 倍，两秒内到`);
}
section('自行车停在街上');
{
  ok(B0.bikeSpot('street:T1-3', 500, 500) && !B0.bikeSpot('street:T1-3', 5000, 5) && !B0.bikeSpot('street:T2-1', 5, 5) && !B0.bikeSpot('street:T1-0', 5, 5), '街上停得下，出了边、没有的街不行');
  const t = 'street:T1-12,400,300,1'; ok(B0.bikeTag(t) === t && B0.tagOf(B0.parked(t)) === t, '别人也看得见停在哪条街');
}

section('库里还没放开门牌：和从前一模一样');
{
  fresh(); fill('T1', seq(0, 7)); const a = await enter({ name: '老九', patch: RICH }), b = await enter({ name: '老十', patch: RICH }), c = await enter({ name: '十一', patch: RICH });
  ok(a.st.town + b.st.town === 'T1T1' && c.st.town === 'T2' && c.st.slot === 0, '前十个住 T1，第十一个开 T2');
  ok((await a.b.town.capacity()) === 10, '邀请面板照旧知道一个镇十户');
  const d = await enter({ name: '十二', patch: RICH, invite: { u: a.uid } }); ok(d.st.town === 'T2' && d.evs('invite_welcome').length === 1, '请他的人那个镇满了：住 T2，照样是好友');
  ok(S.tables.cz_players.every((r) => r.slot <= 9) && !a.log.errors.length && !c.log.errors.length, '没有人的门牌过九，也没有红字');
}
{
  /* 说是放开了，写的时候检查还是不让（脚本退回去了一半）：记住这回事，退回从前那套 */
  fresh({ saysWide: 409 }); fill('T1', seq(0, 9)); const n0 = S.calls.length, a = await enter({ name: '碰壁的', patch: RICH });
  const tries = S.calls.slice(n0).filter((q) => q.uid === a.uid && q.table === 'cz_players' && q.op === 'insert').length;
  ok(a.st.town === 'T2' && a.st.slot === 0 && tries === 2, `检查不让住过十号（23514）：碰一次就退回来，住 T2（写了 ${tries} 次）`);
  ok((await a.b.town.capacity()) === 10, '记住了：不再说住得下');
}
{
  fresh(); fill('T1', seq(0, 9)); let hits = 0; S.onCall = (q) => { if (q.table === 'cz_max_slot' && !hits++) return 'offline'; };
  const a = await enter({ name: '断了一下', patch: RICH, tickMs: 30000 }); const first = a.row(); S.onCall = null; S.maxSlot = 409; await run(31000);
  ok(!first && a.row() && a.row().town === 'T1' && a.row().slot >= 10, '问放没放开的时候断了网：先不住，连上再问，不会错分到 T2');
}

section('放开以后：都住 T1，住满了往西长');
let host;
{
  fresh({ maxSlot: 409 }); fill('T1', seq(0, 6)); fill('T2', [0, 1, 2]);
  const a = await enter({ name: '头一个', patch: RICH }); ok(a.st.town === 'T1' && a.st.slot === 7, 'T1 中心还有空：先住满中心，不去人少的 T2');
  await enter({ name: '第二个', patch: RICH }); await enter({ name: '第三个', patch: RICH }); const d = await enter({ name: '第四个', patch: RICH }); ok(d.st.town === 'T1' && d.st.slot === 10, '中心满了：住枫林街 1 号'); host = d;
  ok((await a.b.town.capacity()) === Infinity && (await a.b.town.capacity('T2')) === 10, '邀请面板：T1 永远住得下，T2 还是十户');
  fill('T1', [11, 12, 20]); const e = await enter({ name: '朋友', patch: RICH, invite: { u: d.uid } }); ok(e.st.slot === 13, '朋友请来的：住同一条街，离他最近的空房（' + e.st.slot + '）');
  const w = e.evs('invite_welcome')[0]; ok(w && w.sameTown === true, '欢迎的话说的是同一个镇');
  fill('T1', seq(14, 21).filter((x) => x !== 20)); const f = await enter({ name: '又一个', patch: RICH }); ok(f.st.slot === 30, '混排的街只有 12 户，住满了跳到第二条街的头一户（' + f.st.slot + '），不住进没有房子的号');
  await run(4000); const ms = (await a.b.town.members()).filter((m) => !m.me); ok(ms.length === rows('T1').length - 1 && ms.some((m) => m.slot === 30), `名单有全部 ${rows('T1').length} 户`);
  const g = await enter({ name: '老T2', patch: { ...RICH, town: 'T2', slot: 2 }, uid: S.tables.cz_players.find((r) => r.town === 'T2' && r.slot === 2).uid }); ok(g.st.town === 'T2' && g.st.slot === 2 && g.log.modes.length === 0, '本来住 T2 的，没搬之前还在 T2');
}
{
  /* 两个人同一刻看见同一间空房 */
  fresh({ maxSlot: 409 }); fill('T1', seq(0, 9)); const two = [enter({ name: '抢甲', patch: RICH }), enter({ name: '抢乙', patch: RICH }), enter({ name: '抢丙', patch: RICH })]; const l = await Promise.all(two);
  ok(new Set(l.map((p) => p.st.slot)).size === 3 && l.every((p) => p.st.town === 'T1' && p.st.slot >= 10 && p.st.slot <= 12), '三个人抢同一间：撞了的往下一间试（' + l.map((p) => p.st.slot) + '）');
}
{
  fresh({ maxSlot: 409 }); fill('T1', seq(0, 9)); const uid = newUid(); fill('T1', seq(100, 129).filter((x) => H.isHome(null, x))); const p = await enter({ uid, name: '远处', patch: RICH }); ok(p.st.slot === 10, '远处的街先有了人，近处的空房还是先住');
  FakeCz.plant(S, 'cz_players', { uid: newUid(), name: '没房子的', town: 'T1', slot: 25 }); FakeCz.plant(S, 'cz_players', { uid: newUid(), name: '号太大', town: 'T1', slot: 5000 }); await run(4000);
  const ms = await p.b.town.members(); ok(!ms.some((m) => m.name === '号太大') && ms.some((m) => m.slot === 25), '号大得离谱的不算；眼下排法里没有房子的号还在名单里（换回排法就又有了）');
}

section('拿以前版本的老存档试搬家');
{
  /* zhapiville-oldsaves.json：上一个大版本里真的一天一天玩出来的四份。每份开两个人，一个搬、一个不搬，最后除了门牌该一模一样 */
  const OLD = JSON.parse(fs.readFileSync(new URL('./zhapiville-oldsaves.json', import.meta.url), 'utf8')), bare = (s, un) => JSON.stringify(s, (k, v) => (['town', 'slot', 'uid', 'rev'].includes(k) || (typeof v === 'number' && v > 1.7e12) ? un : v));
  for (const [i, { st, now, note }] of Object.values(OLD).entries()) {
    fresh({ maxSlot: 409 }); fill('T1', seq(0, 9)); clock.now = Math.max(clock.now, now); const l = [];
    for (const go of [true, false]) {
      const [u] = fill('T2', [go ? 3 : 4], { plot: st.plot, home: st.home.items }), had = JSON.parse(JSON.stringify(st)); Object.assign(had, { uid: u, town: 'T2', slot: go ? 3 : 4 }); let p = await enter({ uid: u, storage: device({ 'town.save.v1': had }) }); await run(3000);
      const row = () => JSON.stringify([p.row().plot, p.row().home]), was = row(), first = bare(p.st); const move = async (town, slot) => { p.b.destroy(); if (go) Object.assign(p.row(), { town, slot }); p = await enter({ uid: u, storage: p.storage }); await run(3000); };
      await move('T1', 10); const at1 = p.st.town + p.st.slot, mid = bare(p.st), r1 = row(); await move('T2', 3); l.push({ at1, at2: p.st.town + p.st.slot, first, mid, end: bare(p.st), same: was === r1 && r1 === row(), items: p.st.home.items.length, cells: Object.keys(p.st.plot.cells).length, errs: p.log.errors.length, coins: p.st.coins });
    }
    const [a, b] = l; ok(a.at1 === 'T110' && a.at2 === 'T23' && b.at1 === 'T24' && !a.errs, note + '：搬到第一条街 1 号，再搬回 T2 4 号');
    ok(a.mid === a.first && a.end === a.first && a.end === b.end && a.same && a.items === st.home.items.length && a.cells === Object.keys(st.plot.cells).length && a.coins === st.coins, `  地里 ${a.cells} 格、屋里 ${a.items} 件、${a.coins} 铜板，存档从头到尾和没搬的人一样`);
  }
}

section('并镇的时候人正在玩');
{
  fresh({ maxSlot: 409 }); fill('T1', seq(0, 9)); const [u] = fill('T2', [4]); const save = { ...RICH, town: 'T2', slot: 4, plot: { cells: { '2,3': { tilled: true, wetUntil: 0, crop: { id: 'turnip', plantedAt: clock.now, at: clock.now, grown: 0, harvests: 0 } } } } };
  const p = await enter({ uid: u, name: '要搬的', patch: save }); ok(p.st.town === 'T2' && p.log.modes.length === 0, '进来的时候还在 T2');
  p.b.presence.update({ x: 1, y: 1 }); p.b.presence.join('town:T2', { name: '要搬的', look: {} }); await run(500);
  const r = p.row(), before = JSON.stringify([p.st.plot, p.st.coins, p.st.inv, p.st.home]); r.town = 'T1'; r.slot = 10; await run(60000);
  ok(p.st.town === 'T1' && p.st.slot === 10 && p.log.modes.includes('moved'), '库里门牌一换，下一次报“我还在”就知道了：页面自己重来，开门就在新家'); ok(JSON.stringify([p.st.plot, p.st.coins, p.st.inv, p.st.home]) === before, '地里种的、钱、背包、家具一样没动');
}
{
  /* 并镇的时候他没在玩：存档里还写着 T2，进来时以库里为准 */
  fresh({ maxSlot: 409 }); fill('T1', seq(0, 9)); const [u] = fill('T1', [13]), p = await enter({ uid: u, name: '睡着被搬的', patch: { ...RICH, coins: 9000, town: 'T2', slot: 7 } });
  ok(p.st.town === 'T1' && p.st.slot === 13 && p.st.coins === 9000 && p.log.modes.length === 0, '没在玩的人：下次进来直接在新家，不用再刷一遍');
  /* 他要去的 T2 已经没人了：那边是要票的野地 */
  await p.b.fares.check(); const t2 = await p.b.fares.buy('T2'), t3 = await p.b.fares.buy('T3'); ok(code(t2) === 'ok' && p.st.coins < 9000 && p.b.fares.has('T2') && code(t3) !== 'ok', 'T2 没人住了，野外的票照卖；没有过的镇还是没有票（' + code(t3) + '）');
  /* 全镇的信箱都能塞信，不管哪条街 */
  const q = await enter({ uid: fill('T1', [34])[0], name: '第二条街的', patch: RICH }); await run(3000); const r = await q.b.post.put(u, 'T1', '隔壁街的你好'), h = await q.b.post.put(S.tables.cz_players.find((x) => x.slot === 0).uid, 'T1', '中心的你好');
  ok(code(r) === 'ok' && code(h) === 'ok', '第二条街的人给第一条街、镇中心的人塞信：' + code(r) + '、' + code(h)); await run(180000); ok(p.b.post.rows().some((x) => x.text === '隔壁街的你好'), '收得到');
}
{
  /* 捐的人多，一次最多回一千行：少读一页，等级就会往下掉 */
  fresh({ maxSlot: 409 }); const us = fill('T1', seq(0, 9)), more = fill('T1', seq(100, 389).filter((x) => H.isHome(null, x))), P = (await mod('data/content.js')).PROJECTS[0], items = Object.keys(P.need);
  const each = [...us, ...more].flatMap((uid) => [0, 1, 2, 3, 4, 5, 6].map((k) => ({ town: 'T1', key: k ? 'old' + k : P.key, item: items[0], uid, name: 'x', n: 1 }))); for (const g of each) FakeCz.plant(S, 'cz_gifts', g);
  const p = await enter({ uid: us[3], name: '看账的', patch: RICH }), v = await p.b.town.project(), n = us.length + more.length;
  ok(each.length > 1000 && v.key === P.key && v.have[items[0]] === n, `账有 ${each.length} 行，${n} 个人各捐一份：数得到 ${v.have[items[0]]} 份，一行没漏、一行没重`);
}
section('老存档');
{
  const s = mkSave('老邻居', RICH), n = rules.normalize(JSON.parse(JSON.stringify(s))); ok(JSON.stringify(n) === JSON.stringify(rules.normalize(n)) && n.slot === 0 && n.town === 'T1' && rules.STATE_VERSION === 1, '老存档读进来不变，版本号没动');
  const far = rules.normalize({ ...s, slot: 217 }); ok(far && far.slot === 217, '门牌过了十号的存档读得回来'); ok(rules.newState({ uid: 'x', name: 'x', town: 'T1', slot: 409, now: 1 }).slot === 409 && rules.newState({ uid: 'x', name: 'x', town: 'T1', slot: 410, now: 1 }).slot === 0, '新存档认 0 到 409');
}
ok(clock.errors.length === 0 && unhandled.length === 0, '前半没有漏接的错' + [...clock.errors, ...unhandled].slice(0, 3).map((e) => ' ' + (e && e.stack || e)).join());
for (const p of all) try { p.b.destroy(); } catch (e) { /* 不管 */ }

async function town(modules) {
  const req = createRequire(path.join(modules, 'x.js')), { JSDOM, VirtualConsole } = req('jsdom');
  let nc; try { nc = req('@napi-rs/canvas'); } catch (e) { console.log('（没有 @napi-rs/canvas，后半“在镇里跑”没测）'); return; }
  const problems = [], later = setImmediate, flush = async (n = 6) => { for (let i = 0; i < n; i++) await new Promise((r) => later(r)); };
  /* 显卡那一层：不画，只留样子 */
  globalThis.__NoGL = class { constructor() { this.info = {}; } setPixelRatio() {} setClearColor() {} setSize() {} render() {} };
  const gfxUrl = pathToFileURL(path.join(GAME, 'src', 'engine', 'gfx.js')).href;
  registerHooks({ load(url, ctx, next) { if (url !== gfxUrl) return next(url, ctx); return { format: 'module', shortCircuit: true, source: fs.readFileSync(fileURLToPath(url), 'utf8').replace('new THREE.WebGLRenderer(', 'new globalThis.__NoGL(') }; } });

  /* ---- 假的浏览器 ---- */
  let T = clock.now, tid = 1; const t0 = T, timers = new Map(), rafs = new Map();
  const vc = new VirtualConsole(); vc.on('jsdomError', (e) => { if (!/Not implemented|stylesheet/i.test(e.message)) problems.push(e.message); });
  const win = new JSDOM(fs.readFileSync(path.join(GAME, 'index.html'), 'utf8').replace(/<script[\s\S]*?<\/script>/g, ''), { url: 'https://bbarcade.invalid/zhapiville/', virtualConsole: vc }).window, doc = win.document;
  Object.defineProperty(doc, 'hidden', { value: false, configurable: true });
  Object.defineProperty(win, 'innerWidth', { value: 1280 }); Object.defineProperty(win, 'innerHeight', { value: 800 }); win.devicePixelRatio = 1;
  for (let p = win; p; p = Object.getPrototypeOf(p)) if (Object.getOwnPropertyDescriptor(p, 'ontouchstart')) try { delete p.ontouchstart; } catch (e) { /* 留着也行 */ }
  const flat = new WeakMap(), of = (el) => { let n = flat.get(el); if (!n || n.width !== el.width || n.height !== el.height) { n = nc.createCanvas(Math.max(1, el.width), Math.max(1, el.height)); flat.set(el, n); } return n; };
  const cp = win.HTMLCanvasElement.prototype;
  cp.getContext = function (kind) { if (kind !== '2d') return null; const g = of(this).getContext('2d'); if (!g.__w) { g.__w = 1; const d = g.drawImage.bind(g), p = g.putImageData.bind(g); g.drawImage = (im, ...a) => d(im instanceof win.HTMLCanvasElement ? of(im) : im.__n || im, ...a); g.putImageData = (im, ...a) => p(im instanceof nc.ImageData ? im : new nc.ImageData(new Uint8ClampedArray(im.data), im.width, im.height), ...a); } return g; };
  cp.toDataURL = () => 'data:image/png;base64,AA=='; cp.toBlob = (cb) => cb(null);
  const fileOf = (u) => (u.startsWith('file:') ? fileURLToPath(u.split('?')[0]) : path.join(GAME, new URL(u, win.location.href).pathname.replace(/^\/zhapiville\//, '')));
  class Img { set src(u) { this._s = u; nc.loadImage(fs.readFileSync(fileOf(u))).then((n) => { this.__n = n; this.width = this.naturalWidth = n.width; this.height = this.naturalHeight = n.height; this.complete = true; if (this.onload) this.onload(); }, (e) => { problems.push('图 ' + u); if (this.onerror) this.onerror(e); }); } get src() { return this._s; } decode() { return Promise.resolve(); } }
  class FDate extends Date { constructor(...a) { if (a.length) super(...a); else super(T); } static now() { return T; } }
  const every = (fn, ms, a, loop) => { const id = tid++; ms = Math.max(loop ? 1 : 0, +ms || 0); timers.set(id, { id, at: T + ms, every: loop ? ms : 0, fn, a }); return id; };
  const give = {
    window: win, document: doc, location: win.location, history: win.history, navigator: win.navigator, localStorage: win.localStorage, self: win, Image: Img, ImageData: nc.ImageData, Date: FDate, performance: { now: () => T - t0 },
    setTimeout: (fn, ms, ...a) => every(fn, ms, a), setInterval: (fn, ms, ...a) => every(fn, ms, a, true), clearTimeout: (id) => timers.delete(id), clearInterval: (id) => timers.delete(id),
    requestAnimationFrame: (fn) => { const id = tid++; rafs.set(id, fn); return id; }, cancelAnimationFrame: (id) => rafs.delete(id), matchMedia: (q) => ({ matches: false, media: q, addEventListener() {}, removeEventListener() {} }),
    getComputedStyle: win.getComputedStyle.bind(win), addEventListener: win.addEventListener.bind(win), removeEventListener: win.removeEventListener.bind(win), CSS: { escape: (s) => String(s) },
    fetch: async (u) => { const f = fileOf(String(u)); return fs.existsSync(f) ? { ok: true, status: 200, json: async () => JSON.parse(fs.readFileSync(f, 'utf8')), text: async () => fs.readFileSync(f, 'utf8') } : { ok: false, status: 404, json: async () => null }; },
  };
  for (const k of ['Node', 'HTMLElement', 'Element', 'Event', 'KeyboardEvent', 'MouseEvent', 'CustomEvent', 'DOMRect']) give[k] = win[k];
  for (const [k, v] of Object.entries(give)) { Object.defineProperty(globalThis, k, { value: v, configurable: true, writable: true }); if (!['window', 'document', 'location', 'history', 'navigator', 'localStorage', 'self'].includes(k)) try { win[k] = v; } catch (e) { /* 只读的就算了 */ } }
  globalThis.innerWidth = 1280; globalThis.innerHeight = 800;
  console.error = (...a) => problems.push(a.map((x) => (x && x.stack) || String(x)).join(' ').slice(0, 400));
  new Function('window', fs.readFileSync(path.join(GAME, 'town-config.js'), 'utf8'))(win);
  /** 推着走 ms 毫秒，一帧 dt 毫秒；each 每一帧之后叫一次，回 true 就停 */
  async function go(ms, dt = 16, each) {
    for (const end = T + ms; T < end;) {
      T = Math.min(end, T + dt);
      for (const t of [...timers.values()].filter((x) => x.at <= T).sort((a, b) => a.at - b.at || a.id - b.id)) { if (!timers.has(t.id)) continue; if (t.every) t.at = T + t.every; else timers.delete(t.id); try { t.fn(...t.a); } catch (e) { problems.push(e.stack); } }
      const fs2 = [...rafs.values()]; rafs.clear(); for (const f of fs2) try { f(T - t0); } catch (e) { problems.push(e.stack); }
      await new Promise((r) => later(r));
      if (each && each()) break;
    }
    await flush(2);
  }
  const NAMES = { ShiftLeft: 'Shift', ShiftRight: 'Shift' }; let shifted = false;
  function key(code, down = true, at = doc.body) { if (NAMES[code]) shifted = down; at.dispatchEvent(new win.KeyboardEvent(down ? 'keydown' : 'keyup', { code, key: NAMES[code] || code.replace(/^Key|^Digit/, '').toLowerCase(), shiftKey: shifted, bubbles: true, cancelable: true })); }
  const up = () => { for (const k of ['KeyW', 'KeyA', 'KeyS', 'KeyD', 'ShiftLeft', 'ShiftRight', 'KeyE', 'KeyR', 'Space']) key(k, false); };

  /* ---- 库里：中心十户、枫林街七户，我住枫林街 5 号（14） ---- */
  const S2 = FakeCz.createState({ users: {}, now: () => Date.now(), defer: (fn) => later(fn), maxSlot: 409 }), id = (i) => 'b16b00b5-0000-4000-8000-' + String(i).padStart(12, '0'), ME = id(14);
  const dry = () => ({ cells: { '3,2': { tilled: true, wetUntil: 0, crop: { id: 'turnip', plantedAt: T - 60000, at: T - 60000, grown: 0, harvests: 0 } } } });
  for (const slot of [...seq(0, 9), 10, 11, 12, 13, 14, 16, 20]) { S2.users[id(slot)] = true; FakeCz.plant(S2, 'cz_players', { uid: id(slot), name: N(slot), look: { skin: slot % 4, hat: -1 }, town: 'T1', slot, plot: dry() }); }
  FakeCz.plant(S2, 'cz_players', { uid: id(77), name: '没房子的', town: 'T1', slot: 27 });
  const { createGame } = await import(pathToFileURL(path.join(GAME, 'src', 'game.js')).href), { createWorld } = await import(pathToFileURL(path.join(GAME, 'src', 'world', 'index.js')).href), { initUI } = await import(pathToFileURL(path.join(GAME, 'src', 'ui', 'index.js')).href);
  const save = { ...mkSave('住街上的', { ...RICH, trial: null, crafts: ['wood'], inv: { can: 1, wood: 9 } }), town: 'T1', slot: 14 };
  const game = await (async () => { const pr = createGame({ mode: 'local', storage: device({ 'town.save.v1': JSON.stringify(save) }), live: { client: FakeCz.client(S2, () => ME), uid: ME, base: 'https://bbarcade.invalid/zhapiville/' } }); let g = null, bad = null; pr.then((x) => { g = x; }, (e) => { bad = e; }); for (let i = 0; i < 400 && !g && !bad; i++) { await flush(); await go(16); } if (bad) throw bad; return g; })();
  let w = null; createWorld(game, { canvas: doc.getElementById('game'), scene: 'town' }).then((x) => { w = x; }, (e) => { problems.push(e.stack); w = false; });
  for (let i = 0; i < 600 && w === null; i++) { await flush(); await go(16); }
  if (!w) { ok(false, '镇子开不起来：' + problems.join(' | ')); return; }
  game.world = w; game.ui = initUI(game); w.start(); game.emit('ready'); const boot = doc.getElementById('boot'); if (boot) boot.remove();

  section('家在街上：刷新就在自己家门口');
  const o = w.outdoor, me = w.player, plot = () => K.plotOf(o.mapOf('street:T1-1'), 14), put = (x, y) => { up(); me.x = x; me.y = y; }, bad = () => (problems.length ? '：' + problems.slice(0, 3).join(' | ') : '');
  { const p = plot(); ok(w.place === 'street:T1-1' && w.scene === 'town' && p && Math.hypot(me.x - p.gate.x, me.y - p.gate.y) < 20, `一进来就站在 ${w.place} 自己家的院门口`); }
  ok(atlas.streetCount() === 1, '十七户：一条街'); await go(2500); if (game.ui.isOpen()) game.ui.close(); await go(400);
  ok(o.get('street:T1-1') && ['street:T1-1'].every((k) => o.get(k)), '自己家的街一直搭着');
  { const q = o.get('street:T1-1'), t = doc.getElementById('signs').textContent; ok(q.map.plots.length === 12 && t.includes('我的家') && t.includes(N(13)) && t.includes(N(16)), '十二块地，看得见的牌子上是自己和左右邻居的名字：' + t); }

  section('邻居的地');
  { const h = w.guide && w.guide.env().help; ok(h && h.length && h.every((x) => x.length === 3) && h.some((x) => x[2] === 'street:T1-1') && !h.some((x) => x[0] > (plot().farm.x) * 16 && x[0] < (plot().farm.x + 8) * 16 && x[1] > plot().farm.y * 16 && x[1] < (plot().farm.y + 6) * 16 && x[2] === 'street:T1-1'), `要帮忙浇水的地找得到，带着是哪张图（${h && h.length} 块），没有把自己的算进去`);
    const q = K.plotOf(o.mapOf('street:T1-1'), 13), dx = o.get('street:T1-1').dx || 0, dy = o.get('street:T1-1').dy || 0; put(q.farm.x * 16 + 3 * 16 + 8 + dx, q.farm.y * 16 + 3 * 16 + 10 + dy); me.dir = 'up'; game.setTool ? game.setTool('can') : (game.tool = 'can'); await go(120);
    ok(w.target && w.target.type !== 'spot', '站在 13 号邻居地里，对着他的菜：' + (w.hint() ? w.hint().text : '没有提示')); await go(60); key('KeyE'); await go(40); key('KeyE', false); await go(2500); const hl = S2.tables.cz_helps.find((r) => r.to_uid === id(13)); ok(hl && hl.x === 3 && hl.y === 2, '浇下去，记在他名下的那一格'); }

  section('自己的地、信箱、门');
  { const p = plot(), f = p.farm; put(f.x * 16 + 24, f.y * 16 + 40); me.dir = 'up'; game.setTool ? game.setTool('hoe') : (game.tool = 'hoe'); await go(100); key('KeyE'); await go(40); key('KeyE', false); await go(700); ok(Object.values(game.state.plot.cells).some((c) => c.tilled), '街上的自己家：锄得了自己的地'); 
    const s = o.mapOf('street:T1-1').spots.filter((q) => q.slot === 14).map((q) => q.kind); ok(['door', 'mailbox', 'stove'].every((k) => s.includes(k)), '门、信箱、灶台都有');
    put(p.door.x, p.door.y + 3); me.dir = 'up'; await go(100); ok(w.target && w.target.spot && w.target.spot.kind === 'door', '站在自己门口对着的是门'); key('KeyE'); await go(40); key('KeyE', false); await go(900); ok(w.scene === 'home', '进屋'); key('KeyS'); await go(2500, 16, () => w.scene === 'town'); up(); await go(300); ok(w.place === 'street:T1-1' && Math.hypot(me.x - p.door.x, me.y - p.door.y) < 30, '走出来：还在枫林街自己家门口（' + w.place + '）'); }

  section('走多快');
  { const cur = () => o.cur, blocked = (x, y) => cur().blocked(x - 4, y - 4, x + 4, y), lane = (len) => { const c = cur(); for (let y = 40; y < c.pxH - 20; y += 4) for (let x = 40; x < c.pxW - len - 40; x += 8) { let k = 0; while (k <= len && !blocked(x + k, y)) k += 4; if (k > len) return { x, y }; x += k; } return null; };
    const speed = async () => { const r = lane(330); put(r.x, r.y); await go(1200); key('KeyD'); await go(200); const x0 = me.x, a = T; await go(1000); const v = (me.x - x0) / ((T - a) / 1000); up(); await go(100); return v; };
    w.goto('street:T1-1'); await go(400); const a = await speed(); w.goto('town:T1'); await go(400); const b = await speed(), base = C.MOVE.walk; w.goto('wild:T1'); await go(400); const c = await speed();
    ok(Math.abs(a - base * 1.249) < 4 && Math.abs(b - a) < 2, `有一条街的镇：街上 ${a.toFixed(0)}、中心 ${b.toFixed(0)} 像素/秒（从前 ${base}）`); ok(Math.abs(c - base) < 2, `野外还是 ${c.toFixed(0)}`); }

  section('指路和自行车');
  { const g = w.guide, set = g.set, _ = (g.set = () => {}), at = async (place, x, y, st) => { w.goto(place); await go(500); put(x, y); set(null); await go(60); set(st); await go(900); return g.info(); }, C0 = atlas.place('town:T1').w * 16;
    let i = await at('town:T1', 300, 260, { scene: 'town', spot: 'door', own: true, icon: 'ui:home' }); ok(i.on && i.x < 0 && !i.gate, `在镇中心找自己家：光带一直铺到枫林街的门口（${Math.round(i.x)}）`);
    i = await at('street:T1-1', 900, 260, { scene: 'town', spot: 'market', icon: 'ui:market' }); ok(i.on && i.x > C0 && !i.gate, `在街上找交易行：往东，去镇中心（${Math.round(i.x)}）`);
    i = await at('town:T1', 300, 260, { scene: 'town', spot: 'door', slot: 12, icon: 'ui:heart' }); ok(i.on && i.x < 0, '去邻居家：他住哪条街就指到哪条街');
    i = await at('street:T1-1', 900, 260, { scene: 'wild', nodes: ['tree'], icon: 'ui:axe' }); ok(i.on && i.x > C0, '从街上去野外：先穿过镇中心'); const env = g.env(); ok(env.scene === 'town' && env.place === 'street:T1-1' && !env.visiting, '新手教学看来，街上也是在镇里'); set(null); g.set = set;
    const b = w.bike.where(); ok(b && b.home && b.at === 'street:T1-1', '自行车停在街上的自己家'); w.goto('street:T1-1'); await go(600); const m = w.bike.debug().mine; ok(m && m.home && Math.abs(m.x - (plot().ox * 16 + 112)) < 1, '车就停在自家房子旁边'); }

  section('门牌、地图');
  ok(w.homeLabel(14) === '枫林街 5 号' && w.homeLabel(2) === '中心街 3 号' && w.homeLabel(2, 'T2') === '3 号', w.homeLabel(14));
  { w.goto('street:T1-1'); await go(3000); game.ui.open('map'); await go(800); const t = [...doc.querySelectorAll('.tn-mp-name b')].map((e) => e.textContent), who = [...doc.querySelectorAll('.tn-mp-who')].length, h = game.ui.map.home();
    ok(t.includes('枫林街') && t.includes('柳溪'), '大地图上有枫林街：' + t.join('、')); ok(who === 16, `十六家邻居都标在自己房子底下（${who}）`); ok(h && h.x < 0, '“我的家”标在镇的西边'); ok(doc.querySelectorAll('.tn-mp-key span').length === 3, '三种区的颜色有说明'); game.ui.close(); await go(200); }

  section('小镇管理要看的');
  { const s = w.townState(); ok(s.town === 'T1' && s.streets === 1 && s.capacity === 22 && s.members.length === 18 && s.members.some((m) => m.uid === ME && m.slot === 14) && s.members.every((m) => m.uid && Number.isInteger(m.slot)) && s.free === 5, `一条街、住得下 ${s.capacity} 户、空 ${s.free} 户`); }

  section('来了新人：街当场长出来');
  { for (const slot of [15, 17, 18, 19]) { S2.users[id(slot)] = true; FakeCz.plant(S2, 'cz_players', { uid: id(slot), name: N(slot), look: {}, town: 'T1', slot, plot: dry() }); }
    const at = { x: me.x, y: me.y }; await go(75000, 50); ok(atlas.streetCount() === 2, '空房不到两户：第二条街修好了，没有刷新'); ok(w.place === 'street:T1-1' && Math.hypot(me.x - at.x, me.y - at.y) < 40, '我还站在原地'); ok(!w.setPlan(defaultPlan()), '同一份规划再给一次：什么都不动');
    ok(w.setPlan({ v: 1, streets: { 1: { name: '桂花街', layout: 'one' } } }) && w.homeLabel(14) === '桂花街 5 号' && o.mapOf('street:T1-1').plots.length === 15, '换规划：街名、排法当场换'); await go(1000); ok(w.place === 'street:T1-1' && K.plotOf(o.get('street:T1-1').map, 14), '人和家都还在');
    w.setPlan(defaultPlan()); await go(800); ok(o.mapOf('street:T1-1').plots.length === 12, '换回来也行'); }

  section('街口两边互相看得见');
  { const watched = new Set(); const P = game.backend.presence, wa = P.watch.bind(P); P.watch = (l) => { l.forEach((k) => watched.add(k)); return wa(l); }; w.goto('street:T1-1'); await go(700); const c = o.cur; put(c.pxW - 60, 16 * 16 + 4); await go(2500); ok(watched.has('town:T1'), '站在街口：听得见镇中心的频道（' + [...watched].join('、') + '）');
    const other = FakeCz.client(S2, () => id(3)); S2.users[id(3)] = true; const ch = other.channel('cz:town:T1', { config: { presence: { key: id(3) } } }); ch.on('presence', { event: 'sync' }, () => {}); ch.subscribe((s) => { if (s === 'SUBSCRIBED') { ch.track({ name: N(3), look: {}, x: 30, y: 262, dir: 'left', anim: 'idle' }); ch.send({ type: 'broadcast', event: 'pos', payload: { u: id(3), x: 30, y: 262, dir: 'left', anim: 'idle' } }); } }); await go(2500);
    const p = w.peers.get(id(3)); ok(p && p.actor && p.actor.x > c.pxW - 5 && p.actor.x < c.pxW + 80, '镇中心那边的人画在街口外头' + (p && p.actor ? `（${Math.round(p.actor.x)}）` : ''));
    key('KeyD'); await go(2500, 16, () => w.place === 'town:T1'); up(); ok(w.place === 'town:T1' && me.x < 80, '往东一步走进镇中心，坐标接得上'); }

  section('第二镇搬空以后');
  ok(o.count >= 2 && o.gear('pass:T2') !== undefined, '第二镇那片地还在（门票照旧由库里说了算）');
  ok(problems.length === 0, '控制台没有报错' + bad());
}
if (process.argv[3]) { useClock(Real); clock.now = Date.UTC(2026, 11, 22, 2, 0, 0); await town(path.resolve(process.argv[3])); } else console.log('（没给 node_modules，后半“把镇子开起来”没测）');
console.log(`\n${pass} 项通过，${fail} 项没过`);
process.exit(fail ? 1 : 0);
