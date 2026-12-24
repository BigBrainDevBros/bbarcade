#!/usr/bin/env node
/* 《扎啤小镇》做完新手教学才分到房子（asks.md 第 11 条）的测试：
   没做完四步的新人不占门牌（cz_players 里没有他），做完了才分到一户，种的、卖的、挖的一样不丢；老玩家什么都不变。
   假的钟、假后台和 tests/cozyville-town.mjs 是同一套写法。真的数据库函数（supabase/zhapiville-eve-tutor.sql）另外在 Postgres 里测过。

   用法：node tests/zhapiville-eve-tutor.mjs <拼好的网站文件夹> [node_modules]（第二个参数用不到，和别的测试写法一样） */
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { pathToFileURL, fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
if (!process.argv[2]) { console.error('用法：node tests/zhapiville-eve-tutor.mjs <拼好的网站文件夹> [node_modules]'); process.exit(2); }
let GAME = path.resolve(process.argv[2]);
if (!fs.existsSync(path.join(GAME, 'src', 'net', 'index.js')) && fs.existsSync(path.join(GAME, 'zhapiville', 'src', 'net', 'index.js'))) GAME = path.join(GAME, 'zhapiville');
if (!fs.existsSync(path.join(GAME, 'src', 'rules', 'deed.js'))) { console.error('这个文件夹里没有 src/rules/deed.js：' + GAME); process.exit(2); }
const mod = (p) => import(pathToFileURL(path.join(GAME, 'src', p)).href);
const net = await mod('net/index.js');
const rules = await mod('rules/index.js');
const deed = await mod('rules/deed.js');
const lessons = await mod('guide/lessons.js');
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
const newUid = () => 'dee0f00d-0000-4000-8000-' + String(++uidN).padStart(12, '0');
function device(init) {
  const m = new Map(Object.entries(init || {}).map(([k, v]) => [k, typeof v === 'string' ? v : JSON.stringify(v)]));
  return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => { m.set(k, String(v)); }, removeItem: (k) => { m.delete(k); }, json: (k) => (m.has(k) ? JSON.parse(m.get(k)) : null), dump: () => Object.fromEntries(m) };
}
const cloud = new Map();                    // uid → 云存档（和 cz_saves.save 一样：每一格是一段 JSON 文字）
const all = [];
/** 开一页进镇。opts: { uid, storage, name + patch（现成的存档）, invite, old（没刷新的旧网页：不知道有借住这回事）, tickMs } */
async function enter(opts = {}) {
  const uid = opts.uid || newUid();
  S.users[uid] = true;
  const storage = opts.storage || device(cloud.get(uid));
  if (opts.name && !storage.getItem('town.save.v1')) storage.setItem('town.save.v1', JSON.stringify(Object.assign(rules.newState({ uid: 'u_' + uid, name: '先来的', town: 'T1', slot: 0, now: clock.now }), { name: opts.name, ...opts.patch })));
  const client = FakeCz.client(S, () => uid);
  const log = { events: [], modes: [], errors: [], lodge: [], used: 0, commits: 0 };
  const live = { client, uid, invite: opts.invite || null, base: 'https://bbarcade.invalid/zhapiville/', onInviteUsed() { log.used++; }, ...(opts.old ? {} : { lodge: true }) };
  const commit = async () => { log.commits++; if (S.offline) return false; cloud.set(uid, storage.dump()); return true; };
  globalThis.localStorage = device();
  const made = net.createBackend({ mode: 'local', storage, auth: null, tickMs: opts.tickMs || 0, live, commit });
  if (opts.wait) await run(opts.wait);
  const b = await made;
  delete globalThis.localStorage;
  b.on('events', (e) => log.events.push(...e)); b.on('mode', (m) => log.modes.push(m)); b.on('error', (e) => log.errors.push(e)); b.on('lodge', (m) => log.lodge.push(m));
  await run(1000);
  const p = { b, uid, storage, client, log, opts, get st() { return b.state; }, row: () => S.tables.cz_players.find((r) => r.uid === uid) || null, evs: (t) => log.events.filter((e) => e.type === t) };
  all.push(p); return p;
}
const reboot = (p, more = {}) => { p.b.destroy(); return enter({ ...p.opts, invite: null, ...more, uid: p.uid, storage: p.storage }); };
const code = (r) => (r && r.ok ? 'ok' : (r && r.error && r.error.code) || '?');
const wait = async (pr, ms = 2000) => { let r = null; pr.then((v) => { r = v; }, (e) => { r = { ok: false, error: { code: 'threw', msg: String(e) } }; }); await run(ms); return r; };
const act = async (p, a) => { const r = await wait(p.b.act(a), 1200); if (!r || !r.ok) throw new Error(a.type + ' 没做成：' + JSON.stringify(r && r.error)); return r; };
const ripe = (p) => Object.keys(p.st.plot.cells).map((k) => k.split(',').map(Number)).filter(([x, y]) => { const v = rules.cellView(p.st, x, y, clock.now); return v.crop && v.crop.ripe; });
const step = {
  harvest: async (p) => { for (const [x, y] of ripe(p)) await act(p, { type: 'harvest', x, y }); },
  sell: (p) => act(p, { type: 'station_sell', item: 'turnip', n: 2 }),
  egg: (p) => act(p, { type: 'egg_pat' }),
  farm: async (p) => { await act(p, { type: 'till', x: 1, y: 4 }); await act(p, { type: 'plant', x: 1, y: 4, seed: 'seed_turnip' }); await act(p, { type: 'water', x: 1, y: 4 }); },
};
const four = async (p, n = 4) => { for (const k of deed.KEY_STEPS.slice(0, n)) await step[k](p); };
const left = (p) => { const v = p.b.lodge.view(); return v ? v.left : null; };
const claim = (p) => wait(p.b.lodge.claim());
const rows = (t, fn) => S.tables[t].filter(fn || (() => true));
const RICH = { xp: 900, coins: 777, stats: { harvested: 40, sold: 30 } };

section('规则：哪四步、谁算新人');
{
  const t = clock.now, fresh = rules.newState({ uid: 'u', name: '新来的', town: 'T1', slot: 0, now: t });
  ok(deed.KEY_STEPS.join() === lessons.CORE.map((l) => l.id).join(), '拿钥匙要做的就是开场教的那四步，没多加一步');
  ok(rules.isNewcomer(fresh) && !rules.isNewcomer({ ...fresh, xp: 1 }) && !rules.isNewcomer({ ...fresh, crafts: ['fish'] }) && !rules.isNewcomer({ ...fresh, stats: { fished: 1 } }), '一点没玩过的才算新人：有经验、有手艺、做过一件事的都不算');
  ok(rules.keyView(fresh, t) === null && rules.lodging(fresh) === false, '存档里没有“借住”这一格（老玩家）：没有这回事');
  ok(rules.lodging({ ...fresh, lodge: rules.newLodge() }) === false, '还没问到库里：不说他没有房子');
  const n = rules.normalize({ ...fresh, lodge: { did: ['plant', '乱写', 'plant'], by: 7, at: 'x', more: 1 } });
  ok(n && JSON.stringify(n.lodge) === JSON.stringify({ did: ['plant'], by: null, at: 0 }), '存档里那一格写坏了：洗干净，不丢档');
  ok(!('lodge' in rules.normalize({ ...fresh })), '老存档读进来不会多出这一格'); ok(rules.STATE_VERSION === 1, '存档版本号没动');
}

section('新人：进镇先借住，不占门牌');
const L0 = await enter({ name: '阿福', patch: RICH }), L1 = await enter({ name: '豆包', patch: RICH });
ok(L0.row() && L1.row() && L0.b.lodge.view() === null && !('lodge' in L0.st), '老玩家：进来就有门牌，跟以前一样，看不到钥匙');
const A = await enter();
{
  ok(!A.row() && rows('cz_players').length === 2, '新号进了镇：库里没有他那一行');
  const v = A.b.lodge.view(); ok(v && v.left === 4 && v.steps.every((s) => !s.ok) && A.st.lodge.at > 0, '还差四步');
  ok(A.st.town === 'T1' && ![0, 1].includes(A.st.slot), '借住在阿福他们那个镇的一间空房子里（' + A.st.town + ' ' + A.st.slot + '）');
  ok(ripe(A).length > 0 && A.st.coins > 0, '地里有熟着的萝卜，兜里有钱');
  const seen = await wait(L0.b.town.members('T1')); ok(Array.isArray(seen) && !seen.some((m) => m.uid === A.uid), '镇上的人看那间还是空房子');
  const mine = await wait(A.b.town.members('T1')); ok(mine.some((m) => m.me && m.slot === null) && mine.filter((m) => !m.me).length === 2, '他自己看得见两位邻居，自己不算一户');
  const t0 = rows('cz_players').length; await run(120000); ok(rows('cz_players').length === t0 && S.calls.filter((c) => c.uid === A.uid && c.table === 'cz_players' && c.op !== 'select').length === 0, '站两分钟就走：一次都没往门牌里写');
}

section('没领到房子前：要跟别人打交道的先不行，只说一句短话');
{
  const say = '先领到房子再来', n = JSON.stringify(Object.keys(S.tables).map((t) => S.tables[t].length));
  const list = [['看交易行', () => A.b.market.list('turnip', 1, 5)], ['捐东西', () => A.b.town.donate('wood', 1)], ['摆摊', () => A.b.stalls.rent(0, [])], ['留言板', () => A.b.notes.post('大家好')], ['聊天', () => A.b.chat.send('all', '大家好')], ['在别人家留话', () => A.b.home.sign(L0.uid, '来过')], ['帮别人浇水', () => A.b.help.water(L0.uid, 0, 0)]];
  for (const [what, fn] of list) { const r = await wait(fn()); ok(code(r) === 'no_key' && r.error.msg === say, what + '：' + (r && r.error ? r.error.msg : JSON.stringify(r))); }
  ok(A.b.invite.on === false, '还不能请人');
  ok(JSON.stringify(Object.keys(S.tables).map((t) => S.tables[t].length)) === n && A.log.errors.length === 0, '库里一张表都没多一行，也没有红字');
  ok(code(await claim(A)) === 'no_key' && !A.row(), '四步没做完就来领：不给');
}

section('四步做完：分到一户，东西一样不少');
{
  for (let i = 0; i < 4; i++) { await step[deed.KEY_STEPS[i]](A); ok(left(A) === 3 - i, '做完“' + lessons.CORE[i].name + '”，还差 ' + (3 - i) + ' 步'); }
  ok(!A.row(), '还没去领：库里还是没有');
  const before = JSON.parse(JSON.stringify(A.st)), was = [A.st.town, A.st.slot].join();
  const r = await claim(A);
  ok(r && r.ok && A.row() && [A.row().town, A.row().slot].join() === was, '领到了：就是借住的那一间（' + was + '）');
  ok(A.evs('deed').length === 1 && A.evs('deed')[0].slot === A.row().slot && A.evs('deed')[0].town === 'T1', '放一次“拿到钥匙”');
  ok(!('lodge' in A.st) && A.b.lodge.view() === null, '从这以后跟老玩家一模一样');
  ok(['coins', 'xp', 'inv', 'plot', 'pet', 'stats', 'home', 'trial'].every((k) => JSON.stringify(A.st[k]) === JSON.stringify(before[k])), '钱、经验、背包、地里种的、蛋、屋里摆的：一样没变');
  await run(20000); ok(JSON.stringify(Object.keys(A.row().plot.cells)).includes('1,4'), '别人从街上看得到他新种的那一格');
  ok(!('lodge' in JSON.parse(cloud.get(A.uid)['town.save.v1'])), '云存档也存上了');
  const seen = await wait(L0.b.town.members('T1')); ok(seen.some((m) => m.uid === A.uid && m.slot === A.row().slot), '邻居那边：空房子变成有人住的了');
  ok(code(await wait(A.b.notes.post('大家好'))) === 'ok' && A.b.invite.on === true, '能留言、能请人了');
  const n = rows('cz_players').length, a2 = await reboot(A); ok(a2.row().slot === r.slot && rows('cz_players').length === n && a2.evs('deed').length === 0 && a2.b.lodge.view() === null, '再进来：还是这一间，不再放一遍');
}

section('做到一半就走、刷新、隔天再来');
{
  let B = await enter(); await four(B, 2); const at = [B.st.town, B.st.slot].join(), coins = B.st.coins;
  B = await reboot(B); ok(left(B) === 2 && [B.st.town, B.st.slot].join() === at && B.st.coins === coins && !B.row(), '刷新：还差两步，还是那一间，钱没少');
  B.b.destroy(); await jump(3 * DAY); B = await enter({ uid: B.uid, storage: B.storage }); ok(left(B) === 2 && !B.row(), '过三天再来：还差两步，接着做');
  await step.egg(B); await step.farm(B); ok((await claim(B)).ok && B.row(), '做完就分到了');
  ok(rows('cz_players', (r) => r.uid === B.uid).length === 1, '只占一户');
  /* 种在湿着的地里：不用再浇 */
  let st = { ...rules.newState({ uid: 'u', name: '甲', town: 'T1', slot: 0, now: clock.now }), lodge: rules.newLodge() }; const go = (a) => { const r = rules.apply(st, a, clock.now); st = r.ok ? r.state : st; return r.ok; };
  ok(go({ type: 'till', x: 0, y: 5 }) && go({ type: 'water', x: 0, y: 5 }) && go({ type: 'plant', x: 0, y: 5, seed: 'seed_turnip' }) && rules.keyView(st, clock.now).steps[3].ok, '先浇水再种也算');
}

section('被请来的人');
{
  const H = await enter({ name: '远方', patch: RICH }); const at = S.tables.cz_players.find((r) => r.uid === H.uid); at.town = 'T3'; at.slot = 6; S.tables.cz_players.push({ ...at, uid: newUid(), town: 'T2', slot: 0 });
  let C = await enter({ invite: { u: H.uid, from: '远方' } });
  ok(!C.row() && C.st.town === 'T3' && C.st.lodge.by === H.uid && C.log.used === 0, '先借住在请他的人那个镇；邀请记着，还没用掉');
  await four(C, 1); C.b.destroy(); await jump(DAY);
  C = await enter({ uid: C.uid, invite: null, storage: device(C.storage.dump()) });     // 隔天、换了台设备：网址里没有邀请了
  ok(C.st.town === 'T3' && left(C) === 3, '隔天从别处进来：还是那个镇');
  await step.sell(C); await step.egg(C); await step.farm(C); const r = await claim(C);
  ok(r.ok && C.row().town === 'T3' && C.row().invited_by === H.uid, '做完了：住进请他的人的镇，记下是谁请的');
  ok(C.evs('invite_welcome').length === 1 && C.evs('invite_welcome')[0].name === '远方', '“远方请你来的”这时候才说');
  /* 请他的人那个镇在他做教学的时候住满了 */
  let D = await enter({ invite: { u: H.uid, from: '远方' } }); await four(D);
  for (let s = 0; s < 10; s++) if (!rows('cz_players', (r) => r.town === 'T3' && r.slot === s).length) S.tables.cz_players.push({ ...at, uid: newUid(), slot: s });
  const d = await claim(D); ok(d.ok && d.moved && D.row().town !== 'T3' && D.row().invited_by === H.uid, '那个镇满了：分到别的镇（' + D.row().town + '），是谁请的照样记着');
}

section('挤：镇满了、两个人看上同一间、两台设备一起开');
{
  S.tables.cz_players.length = 0; for (let s = 0; s < 9; s++) await enter({ name: '住户' + s, patch: RICH });
  const a = await enter(), b = await enter();
  ok(rows('cz_players').length === 9 && a.st.slot === 9 && b.st.slot === 9 && a.st.town === 'T1' && b.st.town === 'T1', '只剩一间：两个新人都先借住在那儿，谁也没占');
  await four(a); await four(b, 3);
  ok((await claim(a)).ok && a.row().slot === 9, '先做完的那个分到');
  await wait(b.b.town.members('T1')); await run(3000); ok(!b.row() && b.st.town === 'T2' && left(b) === 1, '另一个马上换到下一个镇的空房子，做过的三步还在（' + b.st.town + ' ' + b.st.slot + '）');
  await step.farm(b); ok((await claim(b)).ok && b.row().town === 'T2', '做完照样分到');
  /* 同一个号，两台设备 */
  const x = await enter(); await four(x); const y = await enter({ uid: x.uid, storage: device(x.storage.dump()) });
  let r1 = null, r2 = null; x.b.lodge.claim().then((v) => { r1 = v; }); y.b.lodge.claim().then((v) => { r2 = v; }); await run(3000);
  ok(r1 && r1.ok && r2 && r2.ok && rows('cz_players', (r) => r.uid === x.uid).length === 1 && x.st.slot === y.st.slot && x.st.town === y.st.town, '两台一起领：只占一户，两边是同一间');
  /* 一台领了，另一台还在做 */
  const p = await enter({ tickMs: 45000 }), q = await enter({ uid: p.uid, storage: device(p.storage.dump()), tickMs: 45000 }); await four(p); await claim(p); await run(50000);
  ok(q.b.lodge.view() === null && q.st.slot === p.st.slot && q.evs('deed').length === 0, '一台领到了，另一台过一会儿也知道已经有房子'); p.b.destroy(); q.b.destroy();
  /* 连点 */
  const z = await enter(); await four(z); const rs = []; for (let i = 0; i < 5; i++) z.b.lodge.claim().then((v) => rs.push(v)); await run(3000); ok(rs.length === 5 && rs.every((r) => r.ok) && z.evs('deed').length === 1 && rows('cz_players', (r) => r.uid === z.uid).length === 1, '连点五下：只领一次、只放一次');
}

section('断网');
{
  const a = await enter({ tickMs: 45000 }); await four(a); const keep = JSON.stringify([a.st.coins, a.st.inv, a.st.plot]);
  S.offline = true; const r = await claim(a); ok(code(r) === 'offline' && left(a) === 0 && !a.row() && a.evs('deed').length === 0, '领的时候断网：没领成，四步还算做完，不放钥匙');
  S.offline = false; await run(60000); ok(a.row() && a.evs('deed').length === 1 && JSON.stringify([a.st.coins, a.st.inv, a.st.plot]) === keep, '网回来了：自己就领到了，东西没少'); a.b.destroy();
  /* 写进去了、回信丢了 */
  const c = await enter(); await four(c); let lost = 0; S.onCall = (i) => (i.table === 'cz_players' && i.op === 'insert' && i.uid === c.uid && !lost++ ? 'lost' : undefined);
  const r1 = await claim(c); S.onCall = null; ok(code(r1) === 'offline' && c.row(), '分到了但回信丢了：这一下说没连上'); const n = rows('cz_players').length, r2 = await claim(c);
  ok(r2.ok && r2.slot === c.row().slot && rows('cz_players').length === n && c.evs('deed').length === 1, '再领一次：认得出已经分到的那一间，不多占一户');
  /* 新号一进来就断网：不能说他没房子，也不能乱写 */
  S.offline = true; const d = await enter({ wait: 9000, tickMs: 45000 }); ok(d.b.lodge.view() === null, '一进来就没网：先不提钥匙（说不定是老玩家换了台设备）'); await four(d);
  S.offline = false; await run(100000); ok(d.row() && !('lodge' in d.st) && d.evs('deed').length === 1, '断网做完四步，网回来：分到房子，照样放一次钥匙'); d.b.destroy();
}

section('老玩家、旧网页');
{
  const o = await enter({ name: '老张', patch: RICH }); const spot = [o.row().town, o.row().slot].join(); const o2 = await enter({ uid: o.uid, storage: device() });
  ok([o2.st.town, o2.st.slot].join() === spot && o2.b.lodge.view() === null && !('lodge' in o2.st), '老玩家在一台空的新设备上进来（云存档还没到）：门牌还是他的，看不到钥匙');
  const p = await enter({ name: '小李', patch: { xp: 3 } }); ok(p.row() && p.b.lodge.view() === null, '有一点点进度、还没有门牌的（没登录时玩过）：当老玩家，马上分');
  const n = rows('cz_players').length, w = await enter({ old: true }); ok(w.row() && rows('cz_players').length === n + 1 && w.b.lodge.view() === null, '没刷新的旧网页：照旧一进来就有门牌');
  const v = await enter(); await four(v, 3); { const x = v.storage.json('town.save.v1'); delete x.lodge; v.storage.setItem('town.save.v1', JSON.stringify(x)); }   // 旧代码不认得这一格
  const w2 = await reboot(v, { old: true }); ok(w2.row() && w2.st.coins === v.st.coins && w2.b.lodge.view() === null, '借住到一半、回到旧网页：旧网页照旧给门牌，钱还在');
  const w3 = await reboot(w2, { old: false }); ok(w3.b.lodge.view() === null && !('lodge' in w3.st) && w3.row(), '再回到新网页：已经有房子了');
}

section('库里那一道（跑了 zhapiville-eve-tutor.sql 以后）');
{
  S.keySaves = (uid) => cloud.get(uid) || null;
  const a = await enter(); await four(a, 3);
  const c = a.client, put = (town, slot) => wait(c.from('cz_players').insert({ uid: a.uid, town, slot, name: '硬塞' }).select('uid'));
  ok(((await put('T9', 1)).error || {}).message === 'no_key', '绕过网页直接往库里塞一行：没有存档，不给');
  cloud.set(a.uid, a.storage.dump()); ok(((await put('T9', 1)).error || {}).message === 'no_key' && !a.row(), '存档说还差一步：也不给');
  await step.farm(a); ok((await claim(a)).ok && a.row(), '四步做完再领：先存云，再分到');
  const o = await enter({ name: '老李', patch: RICH }); ok(o.row() && o.b.lodge.view() === null, '没登录时玩过的人头一回登录：云存档还没传上去，传完马上分到');
  const old = all.find((p) => p.row() && p.opts.name === '老张'), e = await reboot(old); ok(e.row() && e.st.coins === 777, '早就有门牌的：一样进得来');
  S.keySaves = null;
}

section('街上的名字');
{
  const a = await enter(), z = await enter({ name: '老赵', patch: RICH }), seen = new Map(); a.b.act({ type: 'set_name', name: '小满' }); await run(4000);
  const town = z.st.town; z.b.presence.onPeers((m) => { seen.clear(); for (const [k, v] of m) seen.set(k, v.name); });
  z.b.presence.join('town:' + town, { name: z.st.name, look: z.st.look }); a.b.presence.join('town:' + town, { name: a.st.name, look: a.st.look }); await run(3000);
  ok(seen.has(a.uid) && seen.get(a.uid) === '邻居', '新人走在街上，别人看得到他，头上先写“邻居”');
  await four(a); await claim(a); await run(45000); ok(seen.get(a.uid) === '小满', '领到房子以后，名字自己就出来了');
}

for (const p of all) try { p.b.destroy(); } catch (e) { /* 关过了 */ }
ok(unhandled.length === 0 && clock.errors.length === 0, '从头到尾没有没接住的错' + (unhandled[0] || clock.errors[0] ? '：' + String((unhandled[0] || clock.errors[0]).stack).slice(0, 300) : ''));
useClock(Real);
console.log(pass + ' 项通过，' + fail + ' 项没过');
process.exit(fail ? 1 : 0);
