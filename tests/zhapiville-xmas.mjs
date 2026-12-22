#!/usr/bin/env node
/* 《扎啤小镇》圣诞礼物和鱼的长度的测试。
   假的钟、假后台和“开一页进镇”的架子和 tests/cozyville-town.mjs 是同一套写法（那边改了，这边照着改）；假数据库在 tests/fake-cz-db.js。
   真的数据库函数（supabase/zhapiville-xmas.sql）另外在 Postgres 里测过。

   用法：node tests/zhapiville-xmas.mjs <游戏文件夹或者拼好的网站文件夹> */
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { createRequire } from 'node:module';
import { pathToFileURL, fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
if (!process.argv[2]) { console.error('用法：node tests/zhapiville-xmas.mjs <游戏文件夹>'); process.exit(2); }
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
/* ================================================================== 圣诞礼物 */
const X = C.XMAS;
const gifts = (p) => X.gifts.reduce((n, id) => n + inv(p, id), 0);
const view = (p) => p.b.xmas.view();
const rpcs = (uid, name) => S.calls.filter((c) => c.uid === uid && (c.table === name || c.op === name || c.name === name)).length;
section('圣诞礼物：每个账号一份，三样里随机一样');
{
  const p = await enter({ name: '小雪' });
  ok(view(p).phase === 'open' && view(p).mine === null, '十二月里：礼物在树下，还没领');
  const [a, b2] = await Promise.all([p.b.xmas.claim(), p.b.xmas.claim()]); await run(3000);
  ok(a.ok && X.gifts.includes(a.id) && gifts(p) === 1 && inv(p, a.id) === 1 && b2.id === a.id, '连点两下：只到手一份（' + C.ITEMS[a.id].name + '）');
  ok(p.evs('xmas_gift').length === 1 && view(p).mine === a.id, '界面收到一次“开出来了”，树上记着领的是哪样');
  ok(S.xmas[p.uid].gift === a.id && S.xmas[p.uid].got === true && p.st.xmas.ok === true, '东西存好以后，数据库才记“收到了”');
  const again = await p.b.xmas.claim(); await run(10);
  ok(code(again) === 'claimed' && again.id === a.id && gifts(p) === 1, '再来领：告诉你领过哪样，不多给');
  const q = await reboot(p); ok(gifts(q) === 1 && view(q).mine === a.id && code(await q.b.xmas.claim()) === 'claimed', '刷新页面：还是那一份');
  const r = await enter({ uid: p.uid, name: '重来的小雪' }); const c = await r.b.xmas.claim(); await run(1000);
  ok(code(c) === 'claimed' && c.id === a.id && gifts(r) === 0 && view(r).mine === a.id, '重新开一份存档再来：不给第二份');
  for (const x of [p, q, r]) x.b.destroy();
}
section('圣诞礼物：断网、丢回信、换设备，都不丢也不多');
{
  const p = await enter({ name: '断网的' });
  S.onCall = (i) => (JSON.stringify(i).includes('cz_xmas_claim') ? 'lost' : undefined);
  let r = await (async () => { const w = p.b.xmas.claim(); await run(60000); return w; })();
  ok(code(r) === 'offline' && gifts(p) === 0 && !!S.xmas[p.uid], '回信丢在路上：数据库已经抽好，手里还没有，提示再点一次');
  const was = S.xmas[p.uid].gift; S.onCall = null;
  const two = await enter({ uid: p.uid, name: '另一台设备' });
  r = await two.b.xmas.claim(); await run(2000);
  ok(r.ok && r.id === was && gifts(two) === 1, '换一台设备再点：还是抽好的那一样，拿到了');
  r = await p.b.xmas.claim(); await run(2000);
  ok(code(r) === 'claimed' && gifts(p) === 0, '原来那台再点：已经收到过，不会变成两份');
  p.b.destroy(); two.b.destroy();
  const q = await enter({ name: '全断的' });
  S.offline = true; r = await (async () => { const w = q.b.xmas.claim(); await run(60000); return w; })();
  ok(code(r) === 'offline' && gifts(q) === 0 && view(q).mine === null, '整个断网：礼物还在树下'); S.offline = false; await run(60000);
  r = await q.b.xmas.claim(); await run(2000); ok(r.ok && gifts(q) === 1, '网回来了：照样领');
  q.b.destroy();
  const g = await enter({ name: '没说成的' }); S.onCall = (i) => (JSON.stringify(i).includes('cz_xmas_got') ? 'offline' : undefined);
  r = await g.b.xmas.claim(); await run(2000); const gid = r.id;
  ok(r.ok && gifts(g) === 1 && !S.xmas[g.uid].got, '“收到了”没说成：东西照样在手里'); S.onCall = null;
  const g2 = await reboot(g); await run(20000);
  ok(gifts(g2) === 1 && inv(g2, gid) === 1 && code(await g2.b.xmas.claim()) === 'claimed' && S.xmas[g.uid].got === true, '下次进来自己补说一声，还是只有一份');
  g2.b.destroy();
}
section('圣诞礼物：能卖给别人，别人看得见');
{
  const a = await enter({ name: '卖礼物的', patch: { coins: 100 } }), b = await enter({ name: '买礼物的', patch: { coins: 9000 } });
  const r = await a.b.xmas.claim(); await run(2000); const id = r.id;
  ok(code(await a.b.act({ type: 'station_sell', item: id, n: 1 })) !== 'ok' && inv(a, id) === 1, '收购站不收礼物（免得手滑贱卖）');
  const l = await a.b.market.list(id, 1, 2500); await run(500);
  const row = (await b.b.market.search({ item: id })).rows.find((x) => x.item === id);
  ok(l.ok && inv(a, id) === 0 && row && row.price === 2500, '挂到交易行：别的玩家找得到');
  const had = inv(b, id); const bought = await b.b.market.buy(row.id, 1); await run(2000);
  ok(bought.ok && inv(b, id) === had + 1 && b.st.coins === 6500, '买得到：礼物到了买的人包里');
  const mine = await b.b.xmas.claim(); await run(2000);
  ok(mine.ok && gifts(b) === 2, '买来的不算领过：自己那份照样能领');
  ok(code(await a.b.xmas.claim()) === 'claimed', '卖掉以后不能再领一份');
  if (b.st.inv.hat_santa || true) { b.st.inv.hat_santa = b.st.inv.hat_santa || 1; const w = await b.b.act({ type: 'wear', item: 'hat_santa' }); await run(3000); ok(w.ok && b.st.look.hat === C.CLOTHES.hat_santa.idx && b.row() && b.row().look.hat === C.CLOTHES.hat_santa.idx, '戴上圣诞帽：数据库里那份样子也换了，同镇的人看得见'); }
  a.b.destroy(); b.b.destroy();
}
section('圣诞礼物：时间到了就收');
{
  const keep = clock.now;
  const late = await enter({ name: '抽了没拿到的' });
  S.onCall = (i) => (JSON.stringify(i).includes('cz_xmas_claim') ? 'lost' : undefined);
  { const w = late.b.xmas.claim(); await run(60000); await w; } S.onCall = null; late.b.destroy();
  clock.now = X.until - 1000; const last = await enter({ name: '最后一秒' });
  ok(view(last).phase === 'open' && new Date(X.until).toISOString() === '2026-12-31T16:00:00.000Z', '北京时间 12 月 31 日最后一秒还能领');
  await run(1500); ok(view(last).phase === 'over' && code(await last.b.xmas.claim()) === 'over' && gifts(last) === 0, '过了零点：收起来了');
  const l2 = await enter({ uid: late.uid, name: '抽了没拿到的' }); const r = await l2.b.xmas.claim(); await run(1000);
  ok(r.ok && gifts(l2) === 1, '之前抽好、只是没到手的：过了零点还能拿');
  last.b.destroy(); l2.b.destroy(); clock.now = keep;
  const s = await enter({ solo: true, name: '本机的' }); const r2 = await s.b.xmas.claim(); await run(10);
  ok(r2.ok && gifts(s) === 1 && code(await s.b.xmas.claim()) === 'claimed', '没登录的试玩：也是一份');
  s.b.destroy();
}
/* ================================================================== 鱼的长度 */
section('鱼的长度：越长越值钱');
{
  const bad = [];
  for (const [id, f] of Object.entries(C.FISH)) {
    if (id === 'boot') continue;
    const m = rules.fishMarks(id); let prev = -1;
    for (let cm = m.min; cm <= m.top + 1e-9; cm += 0.1) { const g = rules.fishGrade(id, Math.round(cm * 10) / 10); if (g < prev) bad.push(id + cm); prev = g; }
    const v = ['', '_l', '_xl'].map((k) => C.ITEMS[id + k].value);
    if (v[0] !== f.value || v[1] !== Math.round(f.value * 1.5) || v[2] !== f.value * 4) bad.push(id + v);
    if (!(m.min < m.big && m.big < m.max && m.max < m.giant && m.giant < m.top)) bad.push(id + JSON.stringify(m));
  }
  ok(!bad.length, '七种鱼：长度只会往上升档，普通 / 大 / 巨型 = 原价 / 1.5 倍 / 4 倍' + (bad.length ? '：' + bad.slice(0, 3) : ''));
  ok(C.ITEMS.boot && !C.ITEMS.boot_l && !C.ITEMS.boot_xl, '破靴子不分大小');
  /* 真的钓很多条 */
  let s = mkSave('钓鱼的', { crafts: ['fish', 'cook'], craftsDay: today(), trial: null }), now = clock.now; const seen = { 0: 0, 1: 0, 2: 0 }; let wrong = 0, n = 0;
  for (let i = 0; i < 9000; i++) {
    s.stamina = 100; let r = rules.apply(s, { type: 'fish_start', spot: i % 2 ? 'river' : 'pond' }, now); if (!r.ok) { wrong++; break; }
    s = r.state; now = s.fishing.biteAt + 5000; r = rules.apply(s, { type: 'fish_finish', token: s.fishing.token, quality: 1 }, now); if (!r.ok) { wrong++; break; }
    const e = r.events.find((x) => x.type === 'fish'); const before = s; s = r.state; now += 1000;
    if (!e || e.base === 'boot') continue; n++; seen[e.grade]++;
    if (e.id !== e.base + ['', '_l', '_xl'][e.grade] || rules.fishGrade(e.base, e.size) !== e.grade || (s.inv[e.id] || 0) !== (before.inv[e.id] || 0) + 1 || s.best[e.base] < e.size) wrong++;
  }
  ok(!wrong && n > 8000 && seen[2] / n > 0.015 && seen[2] / n < 0.035 && seen[1] / n > 0.2 && seen[1] / n < 0.45, `打满分钓 ${n} 条：大 ${(seen[1] / n * 100).toFixed(1)}%，巨型 ${(seen[2] / n * 100).toFixed(1)}%，进包的档次和长度对得上`);
  const old = mkSave('老存档', { inv: { crucian: 3, eel: 1 } }); delete old.xmas; const st = rules.normalize ? rules.normalize(old, clock.now) : old;
  ok(st.inv.crucian === 3 && st.inv.eel === 1 && C.ITEMS.crucian.value === 40 && C.ITEMS.eel.value === 300, '老存档里的鱼：数量和价钱都没变');
  const p = await enter({ name: '挂鱼的', patch: { inv: { eel_xl: 1, crucian_l: 2, crucian: 1, f_train: 1 } } });
  const c0 = p.st.coins; ok((await p.b.act({ type: 'station_sell', item: 'crucian_l', n: 1 })).ok && p.st.coins - c0 === 30, '收购站：大鲫鱼 30，普通的 20');
  const put = await p.b.act({ type: 'home_place', id: 'eel_xl', x: 0, y: 0 }), floor = await p.b.act({ type: 'home_place', id: 'f_train', x: 3, y: 0 });
  ok(put.ok && inv(p, 'eel_xl') === 0 && code(floor) === 'bad_spot_home', '巨型鱼挂得上后墙，小火车不能放墙上');
  const i = p.st.home.items.findIndex((x) => x.id === 'eel_xl'); const t = await p.b.act({ type: 'home_take', i });
  ok(t.ok && inv(p, 'eel_xl') === 1, '摘下来还是那条巨型鱼');
  const tags = Object.values(C.TAGS || {}).find((x) => x.ids && x.ids.includes('crucian'));
  ok(tags && tags.ids.includes('crucian_l') && !tags.ids.some((x) => /_xl$/.test(x)), '做饭用鱼：普通和大的都行，巨型鱼不会被拿去煮');
  p.b.destroy();
}
useClock(Real);
ok(unhandled.length === 0, '没有没人接的出错' + (unhandled.length ? '：' + unhandled.map((e) => (e && e.message) || e).join(' | ') : ''));
ok(clock.errors.length === 0, '定时器里没有抛出来的错' + (clock.errors.length ? '：' + clock.errors.map((e) => (e && e.message) || e).join(' | ') : ''));
console.log(`\n${pass} 项通过，${fail} 项没过`);
process.exitCode = fail ? 1 : 0;
