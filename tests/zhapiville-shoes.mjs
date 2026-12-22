#!/usr/bin/env node
/* 《扎啤小镇》跑鞋和按住 Shift 加速的测试：前半是规则、锻造、存档、买卖和联机报的位置，后半把真的镇子在 jsdom 里开起来跑（要 jsdom 和 @napi-rs/canvas）。
   假的钟、假后台和“开一页进镇”的架子和 tests/zhapiville-xmas.mjs 是同一套写法（那边改了，这边照着改）；假数据库在 tests/fake-cz-db.js。
   后半不真的画画面（显卡那一层换成空的），走路、碰撞、出口、怪、别人的平滑、界面都是真的代码。

   用法：node tests/zhapiville-shoes.mjs <游戏文件夹或者拼好的网站文件夹> [装了 jsdom 和 @napi-rs/canvas 的 node_modules]
   不给第二个参数就只测前半。 */
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { createRequire } from 'node:module';
import { pathToFileURL, fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
if (!process.argv[2]) { console.error('用法：node tests/zhapiville-shoes.mjs <游戏文件夹> [node_modules]'); process.exit(2); }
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
const RICH = { coins: 30000, inv: { turnip: 60, wood: 400, stone: 400, kit2: 1, kit3: 1 } };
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
const inv = (p, id) => (p.st.inv && p.st.inv[id]) || 0;
const code = (r) => (r && r.ok ? 'ok' : (r && r.error && r.error.code) || '?');
const rowsOf = (t, fn) => S.tables[t].filter(fn || (() => true));
const today = () => rules.dayIndex(clock.now);
const snap = (ps) => JSON.stringify(ps.map((p) => [p.st.coins, p.st.inv]));
/* ================================================================== 规则 */
const IDS = ['shoe_wood', 'shoe_copper', 'shoe_iron', 'shoe_gold'];
const needs = (id) => C.CRAFTS[id].in;
section('鞋子：四档，越好跑得越快');
{
  const runs = IDS.map((id) => C.SHOES[id].run);
  ok(runs.every((r, i) => r > (i ? runs[i - 1] : C.MOVE.jog)) && C.MOVE.jog > 1, `光脚小跑 ×${C.MOVE.jog}，四双鞋 ×${runs.join(' ×')}，一双比一双快`);
  ok(C.MOVE.walk > 74, `默认走路 74 → ${C.MOVE.walk} 像素/秒`);
  ok(IDS.every((id, i) => C.SHOES[id].tier === i + 1 && C.ITEMS[id] && C.ITEMS[id].name && /^[a-z0-9_]{1,40}$/.test(id)), '名字都有，物品 id 是数据库认的写法（不用改库）');
  const st = rules.newState({ uid: 'u', name: '甲', town: 'T1', slot: 0, now: clock.now });
  ok(rules.shoesOf(st) === null && rules.runOf(st) === C.MOVE.jog && rules.shoesOf(null) === null, '新玩家没有鞋');
  st.inv.shoe_iron = 1; st.inv.shoe_wood = 2; ok(rules.shoesOf(st) === 'shoe_iron' && rules.runOf(st) === C.SHOES.shoe_iron.run, '背包里有好几双：穿最好的');
  st.inv.shoe_iron = 0; ok(rules.shoesOf(st) === 'shoe_wood', '好的没了，换回剩下的那双');
  const mobs = Object.values(C.MOB_KINDS), top = Math.max(...mobs.map((m) => m.speed || 0));
  ok(top > 0 && top < C.MOVE.walk * 0.6, `最快的怪 ${top}：不穿鞋走路也甩得掉`);
}
section('锻造台做鞋');
{
  const all4 = {}; for (const id of IDS) for (const q of needs(id)) all4[q.id] = (all4[q.id] || 0) + q.n;
  const no = await enter({ name: '不会的', patch: { crafts: ['cook'], trial: null, inv: { wood: 50, fiber: 50 } } });
  let r = await no.b.act({ type: 'craft', recipe: 'shoe_wood', n: 1 });
  ok(!r.ok && inv(no, 'shoe_wood') === 0 && inv(no, 'wood') === 50, '不会锻造的做不了，材料不动（' + code(r) + '）');
  const p = await enter({ name: '小铁匠', patch: { crafts: ['wood'], trial: null, inv: all4 } });
  for (const id of IDS) {
    const was = needs(id).map((q) => inv(p, q.id));
    r = await p.b.act({ type: 'craft', recipe: id, n: 1 }); await run(10);
    ok(r.ok && inv(p, id) === 1 && needs(id).every((q, i) => inv(p, q.id) === was[i] - q.n), `${C.ITEMS[id].name}：做出一双，材料扣得对`);
  }
  ok(rules.shoesOf(p.st) === 'shoe_gold', '做到金翅靴，自动穿上');
  const val = (id) => C.ITEMS[id].value, cost = (id) => needs(id).reduce((n, q) => n + C.ITEMS[q.id].value * q.n, 0);
  ok(IDS.every((id) => val(id) >= cost(id) && C.ITEMS[id].sell < cost(id)), '价钱：成品比材料值钱，但拆成收购站的价不会白赚（' + IDS.map((id) => cost(id) + '→' + val(id) + '/' + C.ITEMS[id].sell).join('，') + '）');
  const q = await reboot(p); ok(IDS.every((id) => inv(q, id) === 1), '刷新：四双都在');
  /* 挂到交易行、别人买走 */
  r = await q.b.market.list('shoe_gold', 1, 900); await run(2100);
  ok(r.ok && rules.shoesOf(q.st) === 'shoe_iron', '把金翅靴挂出去：脚上换成铁掌靴');
  const buyer = await enter({ name: '买鞋的', patch: { coins: 5000 } });
  const row = (await buyer.b.market.search()).rows.find((x) => x.item === 'shoe_gold');
  r = row ? await buyer.b.market.buy(row.id, 1) : { ok: false }; await run(2100);
  ok(r.ok && rules.shoesOf(buyer.st) === 'shoe_gold', '别人买走：他穿上了');
  for (const x of [no, q, buyer]) x.b.destroy();
}
section('旧存档');
{
  const old = mkSave('老玩家', { coins: 321, inv: { sword_iron: 1, turnip: 4 } });
  const p = await enter({ name: '老玩家', patch: { coins: 321, inv: { sword_iron: 1, turnip: 4 } } });
  ok(p.st.coins === 321 && inv(p, 'sword_iron') === 1 && inv(p, 'turnip') === 4 && rules.shoesOf(p.st) === null && !Object.keys(old).some((k) => /shoe/.test(k)), '没有鞋的旧存档照常进来，存档里没有多出新的一栏');
  const s = JSON.parse(JSON.stringify(p.st)); s.inv.shoe_gold = 'x'; s.inv.shoe_iron = -3; s.inv.shoe_wood = 1.5;
  let n; try { n = rules.normalize(s); } catch (e) { n = null; }
  ok(n && [null, 'shoe_wood'].includes(rules.shoesOf(n)), '鞋的数目被写坏了：不报错，也不会凭空有双好鞋');
  p.b.destroy();
}
section('联机：别人看得见我穿什么、在不在跑');
{
  const A = await enter({ name: '跑步的' }), B = await enter({ name: '看着的' });
  let seen = new Map(); B.b.presence.onPeers((m) => { seen = m; });
  A.b.presence.update({ x: 10, y: 20, dir: 'right' });
  A.b.presence.join('town:T1', { name: '跑步的', look: A.st.look }); B.b.presence.join('town:T1', { name: '看着的', look: B.st.look }); await run(500);
  A.b.presence.update({ x: 60, y: 20, dir: 'right', anim: 'idle', shoe: 4, run: 1 }); await run(600);
  let v = seen.get(A.uid); ok(v && v.x === 60 && v.shoe === 4 && v.run === 1, '在跑、穿的是金翅靴');
  A.b.presence.update({ x: 60, y: 20, dir: 'right', shoe: 4, run: 0 }); await run(600); v = seen.get(A.uid); ok(v.run === 0 && v.shoe === 4, '停下来：不跑了，鞋还穿着');
  for (const bad of [{ shoe: 99, run: 5 }, { shoe: '4', run: '1' }, { shoe: -1, run: true }, { shoe: 2.5, run: null }]) { A.b.presence.update({ x: 61, y: 20, dir: 'right', ...bad }); await run(600); v = seen.get(A.uid); if (v.shoe || v.run) break; }
  ok(v.shoe === 0 && v.run === 0, '乱报的（第 99 档、写成文字）一律当没有');
  A.b.presence.update({ x: 61, y: 21, dir: 'right', shoe: 2, run: 1, w: 4, s: 7 }); await run(600); v = seen.get(A.uid); ok(v.shoe === 2 && v.run === 1 && v.w === 4 && v.s === 7, '手上的剑和脚上的鞋一起报，互不顶掉');
  let back = new Map(); A.b.presence.onPeers((m) => { back = m; }); B.b.presence.update({ x: 62, y: 20, dir: 'right' }); await run(600); v = back.get(B.uid); ok(v && v.x === 62 && v.shoe === 0 && v.run === 0, '老页面不报这两样：照常看见他走');
  A.b.destroy(); B.b.destroy();
}
useClock(Real);
if (process.argv[3]) await import(pathToFileURL(path.join(HERE, 'zhapiville-shoes-town.mjs')).href).then((m) => m.default({ GAME, ok, section, mkSave, device, modules: path.resolve(process.argv[3]), C, clock }));
else console.log('（没给 node_modules，后半“在镇里跑”没测）');
ok(unhandled.length === 0, '没有没人接的出错' + (unhandled.length ? '：' + unhandled.map((e) => (e && e.stack) || e).join(' | ') : ''));
ok(clock.errors.length === 0, '定时器里没有抛出来的错' + (clock.errors.length ? '：' + clock.errors.map((e) => (e && e.message) || e).join(' | ') : ''));
console.log(`\n${pass} 项通过，${fail} 项没过`);
process.exit(fail ? 1 : 0);
