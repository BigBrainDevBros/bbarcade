#!/usr/bin/env node
/* 《扎啤小镇》（原名《小城》）“城里只有真人”的测试：把游戏的后端（src/net）接到一个放在内存里的假 Supabase 上，好几个“登录好的玩家”一起跑。
   假数据库在 tests/fake-cz-db.js，规矩照 supabase/cozyville-town.sql 写（列、能写哪些列、触发器、行级策略、cz_buy、cz_towns、带操作号的几个函数、Realtime 频道）。
   这里不连真的 Supabase；真表的权限另外在数据库里测过。

   用法：node tests/cozyville-town.mjs <游戏文件夹>
         （也可以给拼好的网站文件夹，会去找里面的 zhapiville/）

   时间是假的：setTimeout / setInterval / Date 都换成测试自己管的钟（run(毫秒) 往前拨），所以整份测试一两秒跑完，结果每次一样。
   最后把真的钟换回来再跑一小段，然后让进程自己退出（不调 process.exit）：要是哪个定时器还拖着，进程就退不掉，一眼看得出来。 */
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { createRequire } from 'node:module';
import { pathToFileURL, fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
if (!process.argv[2]) { console.error('用法：node tests/cozyville-town.mjs <游戏文件夹>'); process.exit(2); }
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

/* ================================================================== 没联网 */
section('没联网：城里一个别人也没有');
{
  const p = await enter({ solo: true, name: '独行侠', patch: { coins: 500, inv: { turnip: 5 } } });
  ok(p.b.people === 'solo' && p.b.invite.on === false && p.b.invite.link() === '' && (await p.b.invite.list()).length === 0, '没传登录好的客户端：是单人模式，没有邀请这回事');
  let ms = await p.b.town.members();
  ok(ms.length === 1 && ms[0].me === true && ms[0].uid === p.st.uid, '城里的人只有我自己');
  ok((await p.b.market.search()).rows.length === 0, '交易行是空的（没有假邻居挂的单）');
  let r = await p.b.market.list('turnip', 3, 20);
  let rows = (await p.b.market.search()).rows;
  ok(r.ok && inv(p, 'turnip') === 2 && rows.length === 1 && rows[0].mine === true && rows[0].qty === 3, '自己挂一单：货进了托管，交易行里只有这一单');
  ok(code(await p.b.market.buy(rows[0].id, 1)) === 'own_listing' && p.st.coins === 500, '自己的单买不了');
  r = await p.b.market.cancel(rows[0].id);
  ok(r.ok && inv(p, 'turnip') === 5 && (await p.b.market.mine()).length === 0, '撤单：货原样回来');
  ok(code(await p.b.friends.add('小芳')) === 'no_user' && (await p.b.friends.list()).length === 0, '加好友：没有这个人（以前的假邻居不在了）');
  const st = await p.b.stalls.list();
  ok(st.length === C.ECON.stallCount && st.every((x) => !x.uid), '广场摊位全空着');
  ok((await p.b.wild.taken(2)).length === 0 && (await p.b.wild.taken(3)).length === 0, '野外没有被别人采走的');
  r = await p.b.notes.post('今天天气不错');
  let ns = await p.b.notes.list();
  ok(r.ok && ns.length === 1 && ns[0].mine && ns[0].text === '今天天气不错', '留言板上只有自己写的');
  ok((await p.b.notes.remove(ns[0].id)).ok && (await p.b.notes.list()).length === 0, '自己的留言删得掉');
  const sea = await p.b.rank.season();
  ok(sea.town.length === 1 && sea.town[0].me && sea.towns.length === 1 && sea.towns[0].mine, '比赛榜上只有我和我的城');
  const tl = await p.b.town.list();
  ok(tl.length === 1 && tl[0].mine && tl[0].pop === 1, '电车站只有自己这座城');
  ok(code(await p.b.help.water('u_someone', 0, 0)) === 'no_home' && (await p.b.home.get('u_someone')) === null, '没有别人家可去、可帮');
  let peers = null; p.b.presence.onPeers((m) => { peers = m; }); p.b.presence.join('town:T1', { name: '独行侠' }); p.b.presence.update({ x: 3, y: 4 });
  ok(peers instanceof Map && peers.size === 0, '在场的别人：一个也没有');
  ok(S.calls.length === 0, '单人模式一次数据库也没碰');
  p.b.destroy();
}

/* ================================================================== 进城 */
section('进城：认领门牌');
let A = await enter();                                   // 全新的号，没有存档
ok(A.b.people === 'live' && A.st.uid === A.uid && A.st.town === 'T1' && A.st.slot === 0, '第一个玩家：T1 第 0 户，存档里的 uid 就是账号');
ok(A.row() && A.row().town === 'T1' && A.row().slot === 0 && A.row().name === '新来的' && A.row().invited_by === null && rowsOf('cz_players').length === 1, '数据库里有他那一行公开资料');
ok(A.log.modes.length === 0, '顺利进城：不用整页重来');
ok(A.b.invite.on === true && A.b.invite.link().includes('u=' + A.uid) && A.b.invite.link().startsWith('https://bbarcade.invalid/zhapiville/?from='), '邀请链接里带着他的账号');
{
  const ms = await A.b.town.members();
  ok(ms.length === 1 && ms[0].me, '这时候城里只有他自己');
  const r = await A.b.act({ type: 'set_name', name: '阿明' });
  await run(8000);
  ok(r.ok && A.row().name === '阿明', '改了名字：过一会儿公开资料跟着改');
}
A = await reboot(A, (s) => { Object.assign(s, { coins: RICH.coins }); Object.assign(s.inv, RICH.inv); });
ok(A.st.town === 'T1' && A.st.slot === 0 && rowsOf('cz_players').length === 1 && A.st.name === '阿明' && A.st.coins === 30000 && A.log.modes.length === 0, '同一个账号再进来：还是原来那一户，不多占一行');

const bPlot = { cells: {} };
for (let y = 0; y < 2; y++) for (let x = 0; x < 8; x++) bPlot.cells[x + ',' + y] = { tilled: true, wetUntil: 0, crop: null };
const WEEK = rules.weekOf(clock.now);
let B = await enter({ name: '小红', patch: { ...RICH, plot: bPlot, look: { skin: 1, hair: 3, hairStyle: 2, shirt: 1, pants: 2, hat: -1 }, season: { id: WEEK, score: 7, last: null, claimed: null } } });
ok(B.st.town === 'T1' && B.st.slot === 1, '第二个玩家：同一座城，另一户');
ok(B.st.uid === B.uid && B.storage.json('town.save.v1').uid === B.uid && B.st.coins === 30000 && inv(B, 'turnip') === 60, '以前没联网时建的档（随机 uid）：uid 换成账号，家当一样不少');
{
  const ms = await A.b.town.members();
  const b = ms.find((m) => m.uid === B.uid);
  ok(ms.length === 2 && ms[0].me && b && b.name === '小红' && b.slot === 1 && b.look.hair === 3 && b.plot.cells['3,1'] && b.plot.cells['3,1'].tilled, '两个人互相看得见：名字、门牌、长相、地');
  const mb = await B.b.town.members();
  ok(mb.length === 2 && mb.some((m) => m.uid === A.uid && m.name === '阿明' && m.slot === 0), '反过来也看得见');
}

/* ================================================================== 邀请 */
section('邀请');
let I = await enter({ name: '小邀', patch: RICH, invite: { u: A.uid, from: '阿明' } });
ok(I.st.town === 'T1' && I.st.slot === 2 && I.row().invited_by === A.uid, '被请来的人：落在请他的人那座城，记下是谁请的');
ok(I.evs('invite_welcome').length === 1 && I.evs('invite_welcome')[0].name === '阿明' && I.evs('invite_welcome')[0].sameTown === true && I.log.inviteUsed === 1, '他收到“某某请你来的”，邀请用掉了（onInviteUsed）');
{
  const fi = await I.b.friends.list();
  ok(fi.length === 1 && fi[0].uid === A.uid && fi[0].name === '阿明' && fi[0].town === 'T1', '他的好友里有请他的人');
  await A.b._settle();
  ok(A.evs('invite_joined').length === 0, '请人的那边 45 秒看一次有没有新到的（刚看过，这一下还不知道）');
  await run(46000); await A.b._settle();
  ok(A.evs('invite_joined').length === 1 && A.evs('invite_joined')[0].name === '小邀' && A.evs('invite_joined')[0].uid === I.uid, '请人的那边收到“某某来了”');
  const fa = await A.b.friends.list();
  ok(fa.length === 1 && fa[0].uid === I.uid && (await A.b.invite.list()).some((x) => x.uid === I.uid), '请人的那边也加上了好友');
  await run(46000); await A.b._settle();
  ok(A.evs('invite_joined').length === 1, '同一个人不会说第二遍');
}
let J = await enter({ name: '按名来', patch: RICH, invite: { from: '小红' } });
ok(J.st.town === 'T1' && J.st.slot === 3 && J.row().invited_by === B.uid && (await J.b.friends.list()).some((f) => f.uid === B.uid), '老式邀请链接（只有名字）：按名字找到人，也算数');
{
  const junk = await enter({ name: '乱链接', invite: { u: 'not-a-uuid<script>', from: '   ' } });
  ok(junk.st.town === 'T1' && junk.row().invited_by === null && junk.evs('invite_welcome').length === 0 && (await junk.b.friends.list()).length === 0, '邀请链接是乱写的：照常进城，不认');
  const selfInv = await reboot(junk, null, { invite: { u: junk.uid, from: '乱链接' } });
  ok(selfInv.evs('invite_welcome').length === 0 && (await selfInv.b.friends.list()).length === 0, '点了自己的邀请链接：不会和自己成好友');
  selfInv.b.destroy();
  S.tables.cz_players = S.tables.cz_players.filter((r) => r.uid !== junk.uid);    // 这个临时的人搬走，腾出第 4 户
}

/* ================================================================== 满城、脏数据 */
section('一座城十户：住满了开新城');
const iso = (ms) => new Date(ms).toISOString().replace('Z', '+00:00');
const G = newUid(), G2 = newUid(), G3 = newUid();
for (let slot = 4; slot <= 9; slot++) {
  if (slot === 5) {
    /* 一行不守规矩的（有人绕过游戏直接往库里写）：名字里夹标签和网址、外观乱填、地和家具乱填、分数乱填 */
    FakeCz.plant(S, 'cz_players', { uid: G, name: '<img src=x onerror=alert(1)>看 http://evil.example/x 这里这里这里这里这里这里', town: 'T1', slot,
      look: { skin: 99, hair: 'x', hairStyle: -3, shirt: 1.5, pants: null, hat: 7, extra: '<script>' },
      plot: JSON.parse('{"cells":{"0,0":{"tilled":true,"wetUntil":"soon","crop":{"id":"dragonfruit"}},"1,0":{"tilled":true,"wetUntil":-5,"crop":{"id":"turnip","grown":1e15,"at":"x","plantedAt":null,"harvests":-2}},"99,99":{"tilled":true},"__proto__":{"tilled":true},"2,0":"nope","3,0":{"tilled":false},"8,0":{"tilled":true},"0,6":{"tilled":true}}}'),
      home: [{ id: 'f_table', x: 2, y: 2 }, { id: 'f_bomb', x: 1, y: 1 }, { id: 'f_chair', x: 1.5, y: 1 }, { id: 'f_chair', x: 999, y: 1 }, null, 'x', { id: 'constructor', x: 1, y: 1 }],
      week: 'now', score: -50, last_week: 1e12, last_score: null, scene: 'town:T1', seen_at: iso(clock.now) });
  } else if (slot === 6) {
    FakeCz.plant(S, 'cz_players', { uid: G2, name: 12345, town: 'T1', slot, look: 'red', plot: 'flat', home: { id: 'f_bed' }, week: WEEK, score: 3 });
  } else FakeCz.plant(S, 'cz_players', { uid: newUid(), name: '住户' + slot, town: 'T1', slot, week: WEEK, score: slot });
}
FakeCz.plant(S, 'cz_players', { uid: G3, name: '第五百户', town: 'T1', slot: 500 });      // 门牌号不对的
FakeCz.plant(S, 'cz_players', { uid: newUid(), name: '改过的', town: 'T7777', slot: 0, week: WEEK, score: 99999999 });   // 有人把自己那一行改到一座不存在的城
let K = await enter({ name: '十一郎', patch: { ...RICH, season: { id: WEEK, score: 11, last: null, claimed: null } } });
ok(K.st.town === 'T2' && K.st.slot === 0, '第十一个人：T1 住满了，开出 T2（不去凭空冒出来的 T7777）');
S.tables.cz_players = S.tables.cz_players.filter((r) => r.town !== 'T7777');
let L = await enter({ name: '十二娘', patch: RICH });
ok(L.st.town === 'T2' && L.st.slot === 1, '再来一个：去还有空房、人最多的那座城');
let M = await enter({ name: '晚到的', patch: RICH, invite: { u: A.uid } });
ok(M.st.town === 'T2' && M.evs('invite_welcome').length === 1 && M.evs('invite_welcome')[0].sameTown === false && (await M.b.friends.list()).some((f) => f.uid === A.uid), '请他的人那座城满了：住别的城，还是成了好友');
{
  const tl = await A.b.town.list();
  ok(tl.length === 2 && tl[0].id === 'T1' && tl[0].mine && tl[0].pop === 11 && tl[1].id === 'T2' && tl[1].pop === 3, '电车站：两座城，各有多少人');
}

section('别人写的东西，读进来先洗');
{
  await run(3100);
  const ms = await A.b.town.members();
  const g = ms.find((m) => m.uid === G), g2 = ms.find((m) => m.uid === G2);
  ok(ms.length === 10 && !ms.some((m) => m.uid === G3) && ms.every((m) => Number.isInteger(m.slot) && m.slot >= 0 && m.slot <= 9), '门牌号不对的那一户不算数');
  ok(g && !/[<>]/.test(g.name) && !/http|evil/.test(g.name) && Array.from(g.name).length <= 24 && g.name.length > 0, '名字：标签和网址去掉，最多 24 个字');
  ok(g && Object.keys(g.look).sort().join() === Object.keys(C.LOOK).sort().join() && Object.entries(g.look).every(([k, v]) => Number.isInteger(v) && v < C.LOOK[k] && v >= (k === 'hat' ? -1 : 0)), '外观：只剩认识的那几项，值都在范围里');
  const cells = g ? g.plot.cells : {};
  ok(Object.keys(cells).sort().join('|') === '0,0|1,0' && cells['0,0'].crop === null && cells['0,0'].wetUntil === 0, '地：不在 8×6 里的格子、不成形的格子丢掉；不认识的作物当没种');
  ok(cells['1,0'] && cells['1,0'].crop && cells['1,0'].crop.id === 'turnip' && cells['1,0'].crop.grown === C.CROPS.turnip.growMs && cells['1,0'].crop.harvests === 0 && cells['1,0'].crop.at === 0 && cells['1,0'].wetUntil === 0, '作物的数字：乱填的归零、超出的截住');
  ok(g2 && g2.name === '邻居' && Object.keys(g2.plot.cells).length === 0 && g2.look.skin === 0 && g2.look.hat === -1, '整块形状不对的（名字不是字、地不是对象）：当成默认的');
  const h = await A.b.home.get(G), h2 = await A.b.home.get(G2);
  ok(h && h.items.length === 1 && h.items[0].id === 'f_table' && h2 && h2.items.length === 0, '家具：不认识的、位置不对的丢掉');
  const sea = await A.b.rank.season();
  const sg = sea.town.find((t) => t.uid === G);
  ok(sg && sg.score === 0 && sea.town.every((t) => Number.isInteger(t.score) && t.score >= 0), '比赛分：乱填的当 0 分');
  /* 交易行、留言、摊位、捐献、货款里的脏东西 */
  FakeCz.plant(S, 'cz_listings', { seller: G, seller_name: '<b>坏人</b>', item: 'no_such_item', qty: 5, price: 1, at: clock.now });
  FakeCz.plant(S, 'cz_listings', { seller: G, seller_name: '坏人', item: 'turnip', qty: -3, price: 10, at: clock.now });
  FakeCz.plant(S, 'cz_listings', { seller: G, seller_name: '坏人', item: 'turnip', qty: 2, price: 0, at: clock.now });
  FakeCz.plant(S, 'cz_listings', { seller: G, seller_name: '坏人', item: 12, qty: 2, price: 3, at: clock.now });
  await run(2100);
  const rows = (await A.b.market.search()).rows;
  ok(rows.length === 0, '交易行：不认识的东西、数量价钱不对的单不显示');
  FakeCz.plant(S, 'cz_notes', { uid: G, town: 'T1', name: '<i>斜</i>', look: { skin: 'a' }, text: '<script>alert(1)</script>去 www.evil.example 领奖哈哈哈哈哈哈哈哈', at: clock.now });
  FakeCz.plant(S, 'cz_notes', { uid: G, town: 'T1', name: '空', look: null, text: '<>', at: clock.now });
  const ns = await A.b.notes.list();
  ok(ns.length === 1 && !/[<>]/.test(ns[0].text + ns[0].name) && !/evil/.test(ns[0].text) && !/哈哈哈哈/.test(ns[0].text) && ns[0].look.skin === 0 && ns[0].mine === false, '留言板：标签、网址、刷屏的字去掉，洗完是空的不显示');
  S.tables.cz_notes = [];
  FakeCz.plant(S, 'cz_stalls', { slot: 99, uid: G, name: '坏摊', look: {}, until: clock.now + 5000 });
  FakeCz.plant(S, 'cz_stalls', { slot: 2.5, uid: G2, name: '坏摊', look: {}, until: clock.now + 5000 });
  FakeCz.plant(S, 'cz_stalls', { slot: 7, uid: G3, name: '<u>摊</u>', look: { hat: 99 }, until: 'forever' });
  const st = await A.b.stalls.list();
  ok(st.length === C.ECON.stallCount && st.every((x) => !x.uid), '摊位：号不对的、到期时间不是数的不算');
  S.tables.cz_stalls = [];
  FakeCz.plant(S, 'cz_gifts', { town: 'T1', key: 'clock_tower', item: 'wood', uid: G, name: '<b>捐</b>', n: -500 });
  FakeCz.plant(S, 'cz_gifts', { town: 'T1', key: 'no_such_project', item: 'wood', uid: G, name: '捐', n: 99999 });
  FakeCz.plant(S, 'cz_gifts', { town: 'T1', key: 'clock_tower', item: 'gold_bar', uid: G, name: '捐', n: 99999 });
  const pj = await A.b.town.project();
  ok(pj.key === 'clock_tower' && pj.have.wood === 0 && pj.have.stone === 0 && pj.have.coins === 0 && pj.top.length === 0 && pj.done.length === 0, '工程：负数、不认识的工程和东西不算进度');
  S.tables.cz_gifts = [];
  FakeCz.plant(S, 'cz_signs', { to_uid: A.uid, from_uid: G, name: '<b>签</b>', text: '<a href=x>点我</a> http://evil.example', at: 'x', day: today() });
  const gb = await A.b.home.guestbook();
  ok(gb.length === 1 && !/[<>]/.test(gb[0].text + gb[0].name) && !/evil/.test(gb[0].text) && gb[0].at === 0, '留言本：一样先洗');
  S.tables.cz_signs = [];
  FakeCz.plant(S, 'cz_wild', { town: 'T1', day: today(), node: '<script>', uid: G });
  FakeCz.plant(S, 'cz_wild', { town: 'T1', day: today(), node: 'w3:pearl:1', uid: G });
  ok((await A.b.wild.taken(2)).length === 0 && (await A.b.wild.taken(3)).join() === 'w3:pearl:1', '野外：只认这一级的节点');
  S.tables.cz_wild = [];
  ok(typeof liveMod.cleanName === 'function' && liveMod.cleanName('  ') === '邻居' && liveMod.cleanHome('x').length === 0 && Object.keys(liveMod.cleanPlot(null).cells).length === 0 && liveMod.cleanLook(undefined).hat === -1, '清洗用的小函数：什么都不给也不出错');
  S.tables.cz_listings = [];
}

/* ================================================================== 假后台自己守不守规矩 */
section('假后台的规矩（照 cozyville-town.sql）');
{
  const a = A.client, err = async (q) => { const r = await q; return r.error ? String(r.error.code) : 'ok'; };
  ok(await err(a.from('cz_helps').insert({ to_uid: B.uid, from_uid: A.uid, by_name: '阿明', x: 0, y: 0, at: 5 })) === '42501', '帮浇水带上时间（at）：这一列不让写');
  ok(await err(a.from('cz_listings').insert({ seller: A.uid, seller_name: '阿明', item: 'turnip', qty: 1, price: 1, id: 999 })) === '42501', '挂单自己编号：不让');
  ok(await err(a.from('cz_players').update({ invited_by: B.uid }).eq('uid', A.uid)) === '42501' && await err(a.from('cz_players').update({ seen_at: iso(0) }).eq('uid', A.uid)) === '42501', '“谁请来的”“最后动静”改不了');
  const r1 = await a.from('cz_players').update({ name: '黑客' }).eq('uid', B.uid).select('uid');
  ok(!r1.error && r1.data.length === 0 && B.row().name === '小红', '改别人的资料：一行也改不到');
  ok(await err(a.from('cz_players').delete().eq('uid', A.uid)) === '42501' && await err(a.from('cz_players').insert({ uid: B.uid, town: 'T3', slot: 0 })) === '42501', '资料删不了；替别人建不了');
  ok(await err(a.from('cz_players').insert({ uid: A.uid, town: 'T3', slot: 0 })) === '23505' && await err(a.from('cz_players').update({ town: 'T1', slot: 1 }).eq('uid', A.uid)) === '23505', '一个账号一行；一户只能住一个人');
  ok(await err(a.from('cz_sales').insert({ seller: A.uid, item: 'turnip', n: 1, gross: 999999 })) === '42501', '货款只有买卖函数写得进');
  const sale = FakeCz.plant(S, 'cz_sales', { seller: B.uid, item: 'turnip', n: 1, gross: 5, at: clock.now });
  const r2 = await a.from('cz_sales').select('id'), r3 = await a.from('cz_sales').delete().eq('seller', B.uid).select('id');
  ok(r2.data.length === 0 && r3.data.length === 0 && S.tables.cz_sales.includes(sale), '别人的货款看不到也领不走');
  S.tables.cz_sales = [];
  ok(await err(a.from('cz_notes').insert({ uid: A.uid, town: 'T2', name: '阿明', look: {}, text: '串门' })) === '42501', '别的城的留言板贴不了');
  ok(await err(a.from('cz_wild').insert({ town: 'T1', day: today() + 5, node: 'w2:amber:1', uid: A.uid })) === '42501' && await err(a.from('cz_wild').insert({ town: 'T2', day: today(), node: 'w2:amber:1', uid: A.uid })) === '42501', '野外：不能提前占、不能占别的城的');
  ok(await err(a.from('cz_stalls').insert({ slot: 3, uid: A.uid, name: '阿明', look: {}, until: clock.now - 1 })) === '42501' && await err(a.from('cz_stalls').insert({ slot: 3, uid: A.uid, name: '阿明', look: {}, until: clock.now + 3 * DAY })) === '42501', '摊位：到期时间要在两天以内');
  ok(await err(a.from('cz_listings').insert({ seller: A.uid, seller_name: '阿明', item: 'Bad Item', qty: 1, price: 1 })) === '23514' && await err(a.from('cz_helps').insert({ to_uid: B.uid, from_uid: A.uid, by_name: '阿明', x: 8, y: 0 })) === '23514', '检查约束：东西的名字、格子的范围');
  ok(await err(a.from('cz_helps').insert({ to_uid: newUid(), from_uid: A.uid, by_name: '阿明', x: 0, y: 0 })) === '23503' && await err(a.from('cz_helps').insert({ to_uid: A.uid, from_uid: A.uid, by_name: '阿明', x: 0, y: 0 })) === '42501', '帮不存在的人、帮自己：不行');
  ok(await err(a.from('cz_players').select('uid').eq('uid', 'npc_1')) === '22P02' && await err(a.from('cz_players').select('nickname')) === '42703' && await err(a.from('cz_stalls').delete()) === '21000', '类型不对、列名不对、不带条件的删除都报错');
  ok(await err(a.rpc('cz_buy', { p_id: 1 })) === 'PGRST202' && (await a.rpc('cz_buy', { p_id: 424242, p_qty: 1 })).data.code === 'no_listing', '买卖函数：参数要对，单子不在就说不在');
  const anon = FakeCz.client(S, () => null);
  ok(await err(anon.from('cz_players').select('uid')) === '42501' && await err(anon.rpc('cz_towns', { p_week: 0 })) === '42501', '没登录：什么都读不到');
  ok(rowsOf('cz_helps').length === 0 && rowsOf('cz_listings').length === 0 && rowsOf('cz_stalls').length === 0 && rowsOf('cz_wild').length === 0, '上面这些都没有真的写进去');
}

/* ================================================================== 帮浇水 */
section('帮浇水');
{
  await run(3100);
  await A.b.town.members();
  let r = await A.b.help.water(B.uid, 0, 0);
  ok(r.ok && rowsOf('cz_helps', (h) => h.to_uid === B.uid && h.from_uid === A.uid && h.x === 0 && h.y === 0 && h.at === clock.now).length === 1, 'A 帮 B 浇一格干地：记了一笔（时间是数据库盖的）');
  ok(code(await A.b.help.water(B.uid, 0, 0)) === 'not_dry' && rowsOf('cz_helps').length === 1, '同一格再帮一次：不用浇');
  let view = (await A.b.town.members()).find((m) => m.uid === B.uid);
  ok(rules.cellView({ plot: view.plot }, 0, 0, clock.now).wet === true && rules.cellView({ plot: view.plot }, 1, 0, clock.now).wet === false, 'A 这边看 B 的地：那一格已经是湿的');
  ok(code(await A.b.help.water(B.uid, 7, 5)) === 'no_cell' && code(await A.b.help.water(newUid(), 0, 0)) === 'no_home' && code(await A.b.help.water(A.uid, 0, 0)) === 'no_home' && code(await A.b.help.water(B.uid, 0.5, 0)) === 'no_cell', '没锄过的格子、不认识的人、自己：帮不了');
  /* 另一台设备上的 A（本机不记得帮过）：数据库的“同一格只记一次”拦着 */
  const a2 = await enter({ uid: A.uid, storage: device({ 'town.save.v1': A.storage.getItem('town.save.v1') }) });
  S.tables.cz_helps.forEach((h) => { h.keep = 1; });
  const viaDb = await a2.client.from('cz_helps').insert({ to_uid: B.uid, from_uid: A.uid, by_name: '阿明', x: 0, y: 0 });
  ok(viaDb.error && viaDb.error.code === '23505' && /cz_helps_once/.test(viaDb.error.message), '直接往库里再写一次同一格：被唯一约束挡住');
  a2.b.destroy();
  await B.b._settle();
  const cell = B.st.plot.cells['0,0'];
  ok(cell.wetUntil > clock.now && B.evs('helped').length === 1 && B.evs('helped')[0].by === '阿明' && B.evs('helped')[0].n === 1 && rowsOf('cz_helps').length === 0, 'B 这边：下一次检查时收到，那一格湿了，说了一声，账清了');
  ok(B.evs('helped')[0].uid === A.uid && B.b.folk.of(A.uid).a === 1 && B.b.folk.of(A.uid).b === 0 && A.b.folk.of(B.uid).b === 1 && A.b.folk.of(B.uid).a === 0, '两边都记住了是谁帮的谁');
  await B.b._settle();
  ok(B.evs('helped').length === 1, '不会收第二遍');
  /* 想帮多少次都行，不给铜板 */
  const coins0 = A.st.coins;
  for (let i = 1; i <= 9; i++) r = await A.b.help.water(B.uid, i % 8, i < 8 ? 0 : 1);
  ok(r.ok && A.st.helps.n === 10 && rowsOf('cz_helps').length === 9, '一共帮了 10 次');
  r = await A.b.help.water(B.uid, 2, 1);
  ok(r.ok && A.st.helps.n === 11 && rowsOf('cz_helps').length === 10 && A.st.coins === coins0, '第 11 次照样帮得成；帮忙不给铜板');
  /* 我帮过、又干了、主人还没回来收：库里同一格只记一次，说清楚，不假装“不用浇” */
  view = (await A.b.town.members()).find((m) => m.uid === B.uid);
  ok(view.helped.includes('2,1') && !view.helped.includes('5,1'), '认得出哪几格是自己帮过的');
  /* 以前的存档里体力是 0 的人：旧字段不管用了 */
  const tired = await enter({ name: '累坏了', patch: { stamina: 0, staminaDay: today() } });
  await tired.b.town.members('T1');
  const tx = tired.st.xp;
  r = await tired.b.help.water(B.uid, 5, 1);
  ok(tired.st.town === 'T2' && r.ok && rowsOf('cz_helps', (h) => h.from_uid === tired.uid && h.x === 5 && h.y === 1).length === 1 && rowsOf('cz_helps').length === 11, '存档里体力是 0：照样帮得成，库里记了一笔（跨城串门也一样）');
  ok(tired.st.stamina === 0 && tired.st.helps.n === 1 && tired.st.xp === tx + C.SMALL_XP.help, '旧的体力字段没人动，经验是满的，一样算今天帮过一次');
  ok(code(await tired.b.help.water(B.uid, 5, 1)) === 'not_dry' && rowsOf('cz_helps').length === 11, '同一格不能刷两遍');
  tired.b.destroy();
  await B.b._settle();
  ok(B.evs('helped').reduce((a, e) => a + e.n, 0) === 12 && Object.values(B.st.plot.cells).filter((c) => c.wetUntil > clock.now).length === 12, 'B 把 12 格都收下了（阿明 11 格，累坏了 1 格）');
  ok(B.b.folk.of(A.uid).a === 11 && B.b.folk.of(tired.uid).a === 1 && A.b.folk.of(B.uid).b === 11 && B.b.folk.of(newUid()).a === 0, '一人一行，格数对得上；没来往的人是 0');
  const kept = JSON.parse(B.storage.getItem('town.social.v1'));
  ok(kept.folk[A.uid].a === 11 && Array.isArray(kept.friends), '记在 town.social.v1 里，跟着存档走');
  { const F = await import(pathToFileURL(path.join(GAME, 'src/net/folk.js')).href), bad = F.goodFolk({ a1: { a: 3, b: -2, at: 'x' }, b1: { a: 0, b: 0 }, c1: null, 'x y': { a: 1 }, d1: { a: 1.5, b: 4, at: 9 } });
    ok([undefined, null, [], 'x', 7].every((v) => Object.keys(F.goodFolk(v)).length === 0) && JSON.stringify(bad) === '{"a1":{"a":3,"b":0,"at":0},"d1":{"a":0,"b":4,"at":9}}', '老存档没有这一栏就从空的开始；写坏的几行丢掉，好的留着');
    const many = {}; for (let k = 0; k < 230; k++) F.folkAdd(many, 'u' + k, 'a', 1, k + 1);
    ok(Object.keys(many).length === 200 && !many.u0 && many.u229 && !F.folkAdd(many, '__proto__', 'a', 1, 1) && !F.folkAdd(many, 'u229', 'a', -5, 1) && many.u229.a === 1, '最多记两百人，只增不减'); }
}

/* ================================================================== 留言本 */
section('留言本：到别人家留一句，一天一家一次');
{
  let r = await A.b.home.sign(B.uid, '  你家的地真整齐 <！>  ');
  let gb = await B.b.home.guestbook();
  ok(r.ok && gb.length === 1 && gb[0].name === '阿明' && gb[0].text === '你家的地真整齐 ！' && gb[0].mine === false && gb[0].uid === A.uid && !!gb[0].look && gb[0].at === clock.now, 'A 在 B 家留言：B 看得到（字洗过，时间是数据库盖的）');
  ok((await A.b.home.guestbook(B.uid))[0].mine === true, 'A 自己看：标着是自己写的');
  ok(code(await A.b.home.sign(B.uid, '再来一句')) === 'signed_today' && rowsOf('cz_signs').length === 1, '同一天同一家再留：不行');
  const a2 = await enter({ uid: A.uid, storage: device({ 'town.save.v1': A.storage.getItem('town.save.v1') }) });
  ok(code(await a2.b.home.sign(B.uid, '换台设备再留')) === 'signed_today' && rowsOf('cz_signs').length === 1, '换一台设备（本机不记得）：数据库拦着，还是不行');
  a2.b.destroy();
  ok(code(await A.b.home.sign(A.uid, '自夸')) === 'own_book' && code(await A.b.home.sign(B.uid, '   ')) === 'empty' && code(await A.b.home.sign(newUid(), '有人吗')) === 'no_home', '自己家、空话、没有的人家：不行');
  const hb = await A.b.home.get(B.uid);
  ok(hb && hb.name === '小红' && hb.mine === false && hb.items.some((i) => i.id === 'f_bed') && (await A.b.home.get()).mine === true, '去别人家：看得到主人和家具');
}

/* ================================================================== 留言板 */
section('留言板：每座城一块');
{
  let r = await A.b.notes.post('周末一起去钓鱼吗');
  const na = await A.b.notes.list(), nb = await B.b.notes.list(), nk = await K.b.notes.list();
  ok(r.ok && na.length === 1 && na[0].mine && na[0].name === '阿明' && nb.length === 1 && nb[0].mine === false && nb[0].text === '周末一起去钓鱼吗' && nb[0].uid === A.uid, 'A 贴一张：同城的 B 看得到');
  ok(nk.length === 0, '别的城（T2）的板上没有');
  ok(code(await A.b.notes.post('再贴一张')) === 'too_fast' && rowsOf('cz_notes').length === 1, '一分钟内再贴：太快了');
  ok(code(await B.b.notes.remove(na[0].id)) === 'not_mine' && rowsOf('cz_notes').length === 1, 'B 删不掉 A 的');
  const a2 = await enter({ uid: A.uid, storage: device({ 'town.save.v1': A.storage.getItem('town.save.v1') }) });
  r = await a2.b.notes.post('换台设备马上再贴');
  ok(code(r) === 'too_fast' && rowsOf('cz_notes').length === 1, '换一台设备马上再贴：数据库半分钟一张的规矩拦着，说的是“太快了”而不是“没连上”');
  a2.b.destroy();
  r = await K.b.notes.post('T2 的第一张');
  ok(r.ok && (await L.b.notes.list()).length === 1 && (await A.b.notes.list()).length === 1, 'T2 的人贴在 T2，两边互不相干');
  ok((await A.b.notes.remove(na[0].id)).ok && (await B.b.notes.list()).length === 0 && code(await A.b.notes.remove(na[0].id)) === 'not_mine', 'A 删掉自己的：大家都看不到了');
  await run(61000);
  ok((await A.b.notes.post('过一分钟再贴')).ok, '过了一分钟可以再贴');
}

/* ================================================================== 交易行 */
section('交易行：全服真人共用');
{
  const everyone = () => [A, B, I, J];
  const turnips = () => everyone().reduce((a, p) => a + inv(p, 'turnip'), 0) + rowsOf('cz_listings', (l) => l.item === 'turnip').reduce((a, l) => a + l.qty, 0);
  const T0 = turnips();
  let r = await A.b.market.list('turnip', 5, 20);
  const row0 = rowsOf('cz_listings')[0];
  ok(r.ok && inv(A, 'turnip') === 55 && row0 && row0.seller === A.uid && row0.seller_name === '阿明' && row0.qty === 5 && row0.price === 20 && row0.at === clock.now && A.evs('market_listed').length === 1, 'A 挂 5 个萝卜：货从背包扣走，库里有这一单');
  await run(2100);
  let rows = (await B.b.market.search({ item: 'turnip' })).rows;
  ok(rows.length === 1 && rows[0].mine === false && rows[0].sellerName === '阿明' && rows[0].seller === A.uid && rows[0].qty === 5 && (await A.b.market.mine()).length === 1 && (await B.b.market.mine()).length === 0, 'B 在交易行看得到，A 的“我的挂单”里也有');
  const id = rows[0].id;
  r = await B.b.market.buy(id, 2);
  ok(r.ok && B.st.coins === 30000 - 40 && inv(B, 'turnip') === 62 && rowsOf('cz_listings')[0].qty === 3 && B.evs('market_bought').length === 1, 'B 买 2 个：付 40，货到手，单上剩 3');
  ok(A.st.coins === 30000 && rowsOf('cz_sales', (s) => s.seller === A.uid).length === 1, 'A 的货款先记在库里');
  await A.b._settle();
  const sold = A.evs('market_sold');
  ok(A.st.coins === 30000 + 38 && sold.length === 1 && sold[0].coins === 38 && sold[0].fee === 2 && sold[0].buyer === '小红' && sold[0].n === 2 && rowsOf('cz_sales').length === 0, 'A 下次检查时到账：40 扣掉 5% 手续费是 38');
  await A.b._settle();
  ok(A.st.coins === 30038, '货款不会领两遍');
  ok(code(await A.b.market.buy(id, 1)) === 'own_listing' && (await A.client.rpc('cz_buy', { p_id: Number(id), p_qty: 1 })).data.code === 'own_listing' && A.st.coins === 30038, '自己的单买不了（数据库那边也拦着）');
  ok(code(await B.b.market.buy(id, 0)) === 'bad_qty' && code(await B.b.market.buy('nope', 1)) === 'no_listing' && code(await B.b.market.buy(id, 99)) === 'sold_out' && B.st.coins === 29960, '数量不对、单子不在、要的比剩的多：都买不成，钱不动');

  /* 两个人同时抢剩下的 3 个 */
  await run(2100);
  await I.b.market.search(); await J.b.market.search();
  const before = [I.st.coins, J.st.coins];
  const [ri, rj] = await Promise.all([I.b.market.buy(id, 3), J.b.market.buy(id, 2)]);
  const got = (ri.ok ? 3 : 0) + (rj.ok ? 2 : 0);
  ok(ri.ok !== rj.ok && rowsOf('cz_listings', (l) => String(l.id) === id).reduce((a, l) => a + l.qty, 0) === 3 - got, '两个人同时买（3 个和 2 个，一共只剩 3 个）：只成一个，不会卖重');
  ok(inv(I, 'turnip') === 60 + (ri.ok ? 3 : 0) && inv(J, 'turnip') === 60 + (rj.ok ? 2 : 0) && I.st.coins === before[0] - (ri.ok ? 60 : 0) && J.st.coins === before[1] - (rj.ok ? 40 : 0) && ['sold_out', 'no_listing'].includes(code(ri.ok ? rj : ri)), '没买成的那个：钱和背包都没动，说的是“不够了 / 没了”');
  ok(turnips() === T0, '萝卜一个没多、一个没少');
  await A.b._settle();
  S.tables.cz_listings = [];

  /* 撤单：只退真正剩下的 */
  await run(2100);
  const a0 = inv(A, 'turnip');
  await A.b.market.list('turnip', 5, 30);
  await run(2100);
  const mine = (await A.b.market.mine())[0];
  await B.b.market.search();
  r = await B.b.market.buy(mine.id, 2);                    // A 这边 2 秒内看到的还是 5 个
  const rc = await A.b.market.cancel(mine.id);
  ok(r.ok && rc.ok && inv(A, 'turnip') === a0 - 2 && rowsOf('cz_listings').length === 0 && A.evs('market_cancelled').slice(-1)[0].n === 3, '撤单的那一刻刚被买走 2 个：退回来的是剩下的 3 个，不是 5 个');
  ok(code(await A.b.market.cancel(mine.id)) === 'no_listing' && inv(A, 'turnip') === a0 - 2, '同一单撤第二次：没了，不会多退');
  const b1 = await enter({ uid: B.uid, storage: device({ 'town.save.v1': B.storage.getItem('town.save.v1') }) });
  await A.b.market.list('turnip', 1, 9); await run(2100);
  const other = (await b1.b.market.search()).rows[0];
  ok(code(await b1.b.market.cancel(other.id)) === 'no_listing' && rowsOf('cz_listings').length === 1, '别人的单撤不了');
  b1.b.destroy();
  await A.b.market.cancel(other.id);
  await A.b._settle();

  /* 手续费：租着摊位免 */
  const c0 = A.st.coins;
  r = await A.b.stalls.rent(3);
  await A.b.market.list('turnip', 4, 25); await run(2100);
  const m2 = (await B.b.market.search()).rows[0];
  await B.b.market.buy(m2.id, 4);
  await A.b._settle();
  ok(r.ok && A.st.coins === c0 - C.ECON.stallRent + 100 && A.evs('market_sold').slice(-1)[0].fee === 0 && rowsOf('cz_listings').length === 0, '租着摊位时卖出去：不收手续费，全卖完的单子没了');

  /* 最多同时挂 10 单 */
  await run(2100);
  const t0 = inv(A, 'turnip');
  let okN = 0;
  for (let i = 0; i < 10; i++) if ((await A.b.market.list('turnip', 1, 50 + i)).ok) okN++;
  const r11 = await A.b.market.list('turnip', 1, 99);
  ok(okN === 10 && code(r11) === 'too_many_listings' && inv(A, 'turnip') === t0 - 10 && rowsOf('cz_listings').length === 10, '挂满 10 单以后第 11 单挂不上，货还在背包里');
  await run(2100);
  const pg = await B.b.market.search({ sort: '-price' });
  ok(pg.rows.length === 10 && pg.rows[0].price === 59 && pg.rows[9].price === 50 && (await B.b.market.search({ item: 'wood' })).rows.length === 0 && (await B.b.market.search({ seller: A.uid })).rows.length === 10, '按价钱排、按东西和卖家筛');
  /* 另一台设备（这台 2 秒内看到的还是 0 单）：数据库的“最多 10 单”拦着 */
  const a2 = await enter({ uid: A.uid, storage: device({ 'town.save.v1': A.storage.getItem('town.save.v1') }) });
  await a2.b.market.mine();
  const kept = S.tables.cz_listings; S.tables.cz_listings = [];
  await run(2100); await a2.b.market.mine();
  S.tables.cz_listings = kept;
  const r12 = await a2.b.market.list('turnip', 1, 77);
  ok(code(r12) === 'too_many_listings' && inv(a2, 'turnip') === t0 - 10 && rowsOf('cz_listings').length === 10, '本机以为没挂满、数据库说满了：说“最多 10 单”，货不扣');
  a2.b.destroy();
  for (const l of await A.b.market.mine()) await A.b.market.cancel(l.id);
  ok(inv(A, 'turnip') === t0 && rowsOf('cz_listings').length === 0, '十单全撤：货一个不少地回来');

  /* 每一条失败的路上：背包和钱都不能变 */
  await A.b.market.list('turnip', 3, 10); await run(2100);
  const lid = (await B.b.market.search()).rows[0].id;
  let s0 = snap([A, B]);
  ok(code(await A.b.market.list('turnip', 1, 0)) === 'bad_price' && code(await A.b.market.list('turnip', 1, 1e7)) === 'bad_price' && code(await A.b.market.list('turnip', 999, 5)) === 'not_enough' && code(await A.b.market.list('no_such', 1, 5)) === 'bad_item' && code(await A.b.market.list('turnip', 1.5, 5)) === 'bad_qty' && snap([A, B]) === s0 && rowsOf('cz_listings').length === 1, '价钱不对、东西不够、不认识的东西、数量不对：挂不上，什么都不变');
  const poor = await enter({ name: '穷光蛋', patch: { coins: 5 } });
  ok(code(await poor.b.market.buy(lid, 1)) === 'no_coins' && poor.st.coins === 5 && rowsOf('cz_listings')[0].qty === 3 && rowsOf('cz_sales').length === 0, '钱不够：买不成，单子不动');
  poor.b.destroy();
  S.offline = true;
  const rOff = [await A.b.market.list('turnip', 1, 5), await B.b.market.buy(lid, 1), await A.b.market.cancel(lid)];
  S.offline = false;
  ok(rOff.every((x) => code(x) === 'offline') && snap([A, B]) === s0 && rowsOf('cz_listings').length === 1 && rowsOf('cz_listings')[0].qty === 3, '断网：挂、买、撤都说没连上，什么都不变');
  S.offline = 'throw';
  const rThrow = [await A.b.market.list('turnip', 1, 5), await B.b.market.buy(lid, 1), await A.b.market.cancel(lid)];
  S.offline = false;
  ok(rThrow.every((x) => code(x) === 'offline') && snap([A, B]) === s0, '网络库直接抛错（而不是回一个错）：也一样');
  /* 先查过了（读得到），真正写的那一下断了 */
  await run(2100);
  S.onCall = (c) => (c.kind === 'rpc' && ['cz_list2', 'cz_buy2', 'cz_cancel2'].includes(c.table) ? 'offline' : undefined);
  const rMid = [await A.b.market.list('turnip', 2, 5), await B.b.market.buy(lid, 1), await A.b.market.cancel(lid)];
  S.onCall = null;
  ok(rMid.every((x) => code(x) === 'offline') && snap([A, B]) === s0 && rowsOf('cz_listings').length === 1 && rowsOf('cz_listings')[0].qty === 3 && rowsOf('cz_sales').length === 0, '查的时候还通、写的那一下断了：背包和钱不变，库里也没多没少');
  await run(2100);
  ok((await A.b.market.cancel(lid)).ok && turnips() === T0 && rowsOf('cz_listings').length === 0, '连上以后撤回来：萝卜总数和一开始一样');
}

/* ================================================================== 摊位 */
section('广场摊位');
{
  const sa = await A.b.stalls.list(), sb = await B.b.stalls.list();
  ok(sa[3].mine === true && sa[3].uid === A.uid && sb[3].mine === false && sb[3].uid === A.uid && sb[3].name === '阿明' && sb[3].look && sb[3].until > clock.now && sb.filter((x) => x.uid).length === 1, 'A 租的 3 号摊：A 看是自己的，B 看是阿明的');
  const b0 = B.st.coins;
  ok(code(await B.b.stalls.rent(3)) === 'stall_taken' && B.st.coins === b0, 'B 也想租 3 号：有人了，钱不扣');
  ok(code(await A.b.stalls.rent(4)) === 'has_stall' && code(await A.b.stalls.rent(12)) === 'bad_slot' && code(await A.b.stalls.rent(-1)) === 'bad_slot', 'A 再租一个：已经有了；没有的摊位号：不行');
  const a2 = await enter({ uid: A.uid, storage: device({ 'town.save.v1': A.storage.getItem('town.save.v1') }) });
  const c0 = a2.st.coins;
  ok(code(await a2.b.stalls.rent(5)) === 'has_stall' && a2.st.coins === c0 && rowsOf('cz_stalls').length === 1, '换一台设备（本机不记得租过）再租：数据库说已经有了，钱不扣');
  a2.b.destroy();
  S.offline = true; const rOff = await B.b.stalls.rent(6); S.offline = false;
  ok(code(rOff) === 'offline' && B.st.coins === b0 && rowsOf('cz_stalls').length === 1, '断网：租不了，钱不扣');
  const poor = await enter({ name: '没钱租', patch: { coins: 100 } });
  ok(code(await poor.b.stalls.rent(6)) === 'no_coins' && rowsOf('cz_stalls').length === 1, '钱不够：租不了，摊位不占');
  poor.b.destroy();
  const r = await B.b.stalls.rent(6);
  ok(r.ok && B.st.coins === b0 - C.ECON.stallRent && rowsOf('cz_stalls').length === 2 && (await A.b.stalls.list())[6].uid === B.uid, 'B 租 6 号：成了');
}

/* ================================================================== 小城工程 */
section('小城工程：全城一本账');
{
  const def = C.PROJECTS[0];           // 钟楼：木头 200、石头 150、铜板 5000
  let r = await A.b.town.donate('wood', 120);
  let pb = await B.b.town.project();
  ok(r.ok && inv(A, 'wood') === 280 && pb.key === def.key && pb.have.wood === 120 && pb.top.length === 1 && pb.top[0].name === '阿明' && pb.top[0].n === 120 && !pb.top[0].me, 'A 捐 120 木头：B 看到进度和贡献榜');
  r = await B.b.town.donate('wood', 100);
  ok(r.ok && inv(B, 'wood') === 320 && (await A.b.town.project()).have.wood === 200, 'B 捐 100：只差 80，就只收 80');
  ok(code(await B.b.town.donate('wood', 1)) === 'enough' && code(await B.b.town.donate('turnip', 1)) === 'not_needed' && code(await B.b.town.donate('stone', 0)) === 'bad_qty' && code(await B.b.town.donate('stone', 1.5)) === 'bad_qty' && inv(B, 'wood') === 320 && inv(B, 'stone') === 400, '够了的、不要的、数量不对的：不收');
  {
    const poor = await enter({ name: '没东西捐', patch: { coins: 3 } });
    const r1 = await poor.b.town.donate('stone', 5), r2 = await poor.b.town.donate('coins', 50);
    ok(!r1.ok && !r2.ok && code(r1) !== 'offline' && poor.st.coins === 3 && rowsOf('cz_gifts', (g) => g.uid === poor.uid).length === 0, '自己没有的东西、不够的钱：捐不了，账上不记（' + code(r1) + ' / ' + code(r2) + '）');
    poor.b.destroy();
    S.tables.cz_players = S.tables.cz_players.filter((x) => x.uid !== poor.uid);
  }
  S.offline = true; const s0 = snap([A]); const rOff = await A.b.town.donate('stone', 10); S.offline = false;
  ok(code(rOff) === 'offline' && snap([A]) === s0, '断网：捐不了，东西不扣');
  S.onCall = (c) => (c.table === 'cz_give2' ? 'offline' : undefined);
  const rMid = await A.b.town.donate('stone', 10); S.onCall = null;
  ok(code(rMid) === 'offline' && snap([A]) === s0 && rowsOf('cz_gifts', (g) => g.item === 'stone').length === 0, '写的那一下断了：东西不扣，账上没有');
  await A.b.town.donate('stone', 100); await A.b.town.donate('stone', 50);
  ok(rowsOf('cz_gifts', (g) => g.uid === A.uid && g.item === 'stone').length === 1 && rowsOf('cz_gifts', (g) => g.uid === A.uid && g.item === 'stone')[0].n === 150, '同一样东西分两次捐：账上是一行，数加起来');
  await A.b.town.donate('coins', 2000);
  const pk = await K.b.town.project();
  ok(pk.key === def.key && Object.values(pk.have).every((n) => n === 0) && pk.top.length === 0, 'T2 的工程一点没动');
  const rate = (p) => rules.xpRate({ ...p.st, full: null }, clock.now), rA = rate(A), rB = rate(B);
  r = await B.b.town.donate('coins', 5000);
  ok(r.ok && B.st.coins < 30000 && rowsOf('cz_gifts', (g) => g.uid === B.uid && g.item === 'coins')[0].n === 3000, 'B 捐铜板把最后的缺口补上（多的不收）');
  ok(B.st.perks.join() === def.key && rB === 1 && rate(B) === 1.1, '盖好了：捐最后一笔的 B 马上有了好处（经验 +10%）');
  await A.b._settle();
  ok(A.st.perks.join() === def.key && rA === 1 && rate(A) === 1.1 && A.evs('project_done').length === 1 && A.evs('project_done')[0].key === def.key, 'A 下一次检查时也有了，还说了一声');
  await I.b._settle(); await K.b._settle();
  ok(I.st.perks.join() === def.key && K.st.perks.length === 0 && rate(K) === 1 && rate(L) === 1, '同城没捐的人也有；T2 的人没有');
  const p2 = await A.b.town.project();
  ok(p2.key === C.PROJECTS[1].key && p2.done.join() === def.key && p2.have.stone === 0, '接着盖下一个，进度从头算');
}

/* ================================================================== 野外 */
section('二三级野外：全城共用，今天谁先采到算谁的');
{
  const n2 = 'w2:amber:0', n3 = 'w3:pearl:0';
  let r = await A.b.act({ type: 'gather', node: n2 });
  ok(r.ok && inv(A, 'amber') === 1 && rowsOf('cz_wild', (w) => w.town === 'T1' && w.node === n2 && w.uid === A.uid && w.day === today()).length === 1, 'A 采了一个二级节点：库里记着今天是他的');
  const q0 = rules.wildQuota(B.st, 2, clock.now).used, s0 = snap([B]);
  r = await B.b.act({ type: 'gather', node: n2 });
  ok(code(r) === 'taken' && snap([B]) === s0 && rules.wildQuota(B.st, 2, clock.now).used === q0 && B.log.errors.some((e) => e.code === 'taken'), '同城的 B 再采同一个：被人抢先了，东西、今天的次数都不动');
  r = await K.b.act({ type: 'gather', node: n2 });
  ok(r.ok && inv(K, 'amber') === 1 && rowsOf('cz_wild', (w) => w.node === n2).length === 2, 'T2 的 K 采“同一个”节点：各城是各城的，采得到');
  ok((await A.b.wild.taken(2)).join() === n2 && (await B.b.wild.taken(2)).join() === n2 && (await L.b.wild.taken(2)).join() === n2 && (await I.b.wild.taken(3)).length === 0, '“被采走的”名单：同城的人都看得到');
  r = await B.b.act({ type: 'gather', node: n3 });
  ok(r.ok && inv(B, 'pearl') === 1 && code(await A.b.act({ type: 'gather', node: n3 })) === 'taken' && (await A.b.wild.taken(3)).join() === n3, '三级节点也一样');
  ok(code(await A.b.act({ type: 'gather', node: n2 })) === 'node_cooldown', '自己采过的今天不能再采');
  /* 占是占了、东西没到手（比如占完就断线）：还算他的 */
  FakeCz.plant(S, 'cz_wild', { town: 'T1', day: today(), node: 'w2:amber:1', uid: I.uid });
  r = await I.b.act({ type: 'gather', node: 'w2:amber:1' });
  ok(r.ok && inv(I, 'amber') === 1, '上次占了没采成：再来还是他的');
  /* 断网时先让采 */
  S.offline = true; r = await J.b.act({ type: 'gather', node: 'w2:amber:2' }); S.offline = false;
  ok(r.ok && inv(J, 'amber') === 1, '没连上：先让采（这一下不卡人）');
  /* 一级野外不用占 */
  const n = S.calls.length;
  r = await A.b.act({ type: 'gather', node: 'w1:grass:0' });
  ok(r.ok && !S.calls.slice(n).some((c) => c.table === 'cz_wild'), '一级野外是各人自己的，不去库里占');
  /* 占节点要等数据库回话：这当口别处改了状态（比如货款到账），采完不能把它盖掉 */
  await A.b.market.list('turnip', 2, 50); await run(2100);
  const lid = (await B.b.market.search()).rows[0].id;
  await B.b.market.buy(lid, 2);
  const c0 = A.st.coins, t0 = inv(A, 'turnip');
  const [g, ] = await Promise.all([A.b.act({ type: 'gather', node: 'w2:silk:0' }), A.b._settle()]);
  ok(g.ok && inv(A, 'silk') >= 1 && A.st.coins === c0 + 100 && inv(A, 'turnip') === t0 && rowsOf('cz_sales').length === 0, '采东西和货款到账撞在一起：两样都算数，钱没丢（' + (A.st.coins - c0) + '）');
}

/* ================================================================== 比赛榜 */
section('比赛榜：只有真人和真的城');
{
  await run(8100);
  const sea = await A.b.rank.season();
  const names = sea.town.map((t) => t.name);
  ok(sea.town.length === 10 && sea.town.filter((t) => t.me).length === 1 && !sea.town.some((t) => /^npc/.test(String(t.uid))) && sea.town.every((t) => t.me || rowsOf('cz_players', (p) => p.uid === t.uid && p.town === 'T1').length === 1), '城里的榜：就是这座城在库里的那些人加上我');
  ok(sea.town[0].score >= sea.town[1].score && sea.town.find((t) => t.uid === B.uid).score === 7 && names.includes('小红') && sea.town.find((t) => t.uid === G2).score === 3, '各人的分数是他们自己交上来的这一季的分');
  const t2 = sea.towns.find((t) => t.id === 'T2'), t1 = sea.towns.find((t) => t.id === 'T1');
  ok(sea.towns.length === 2 && t1.mine && t2 && t2.score === 11 && t1.score === sea.town.reduce((a, t) => a + t.score, 0), '各城的榜：只有真有人住的城，分数是城里人的总和');
  const seaK = await K.b.rank.season();
  ok(seaK.town.length === rowsOf('cz_players', (p) => p.town === 'T2').length && seaK.town[0].me && seaK.town[0].score === 11 && seaK.towns.find((t) => t.id === 'T1').score === rowsOf('cz_players', (p) => p.town === 'T1' && p.week === WEEK).reduce((a, p) => a + p.score, 0), 'T2 那边看也一样');
}

/* ================================================================== 在场 */
section('在场：同一个地方的人互相看得见');
const watch = (p) => { const w = { map: new Map(), n: 0 }; w.off = p.b.presence.onPeers((m) => { w.map = m; w.n++; }); return w; };
{
  const wa = watch(A), wb = watch(B), wk = watch(K);
  A.b.presence.update({ x: 10, y: 20, dir: 'up' });
  A.b.presence.join('town:T1', { name: A.st.name, look: A.st.look });
  B.b.presence.join('town:T1', { name: B.st.name, look: B.st.look });
  K.b.presence.join('town:T2', { name: K.st.name, look: K.st.look });
  await run(400);
  const a = wb.map.get(A.uid), b = wa.map.get(B.uid);
  ok(wa.map.size === 1 && wb.map.size === 1 && a && b && a.name === '阿明' && b.name === '小红' && b.look.hair === 3 && a.x === 10 && a.y === 20 && a.dir === 'up', '两个人都进了同一个地方：互相看得到名字、长相、站在哪');
  ok(wk.map.size === 0 && !wa.map.has(K.uid) && !wa.map.has(A.uid), '别的地方的人看不到；名单里没有自己');
  A.b.presence.update({ x: 55, y: 66, dir: 'left', anim: 'use', emote: 'emote_wave', emoteAt: 123 });
  await run(300);
  const a1 = wb.map.get(A.uid);
  ok(a1 && a1.x === 55 && a1.y === 66 && a1.dir === 'left' && a1.anim === 'use' && a1.emote === 'emote_wave' && a1.name === '阿明', 'A 走动：B 那边跟着动');
  await run(1200);       // 刚见面那一会儿各自会补报一次位置，等它过去再数
  const sends = () => S.calls.filter((c) => c.op === 'send').length;
  let n0 = sends();
  for (let i = 0; i < 20; i++) { A.b.presence.update({ x: 100 + i }); await run(20); }
  ok(sends() - n0 <= 3 && sends() - n0 >= 1, '走得再勤，位置每秒最多报 4 次');
  await run(300);
  ok(wb.map.get(A.uid).x === 119, '最后停在哪，别人看到的就是哪');
  /* 有人乱发：位置不是数、表情不认识、冒充不在场的人 */
  const evil = A.client.channel('cz:town:T1', { config: { presence: { key: 'not-a-uuid' }, broadcast: { self: false } } });
  evil.subscribe(); await run(10);
  evil.track({ name: '<b>鬼</b>', look: { hat: 99 }, x: 1, y: 1 });
  evil.send({ type: 'broadcast', event: 'pos', payload: { u: A.uid, x: 'NaN', y: Infinity, dir: 'sideways', anim: '<x>', emote: 'emote_<script>' } });
  evil.send({ type: 'broadcast', event: 'pos', payload: { u: newUid(), x: 1, y: 1 } });
  evil.send({ type: 'broadcast', event: 'pos', payload: null });
  await run(50);
  const a2 = wb.map.get(A.uid);
  ok(wb.map.size === 1 && a2 && Number.isFinite(a2.x) && Number.isFinite(a2.y) && a2.dir === 'down' && a2.anim === 'idle' && a2.emote === '', '乱发的消息：洗过才用，不在场的人、钥匙不是账号的人不认');
  A.client.removeChannel(evil);
  /* 一直站着不动：新来的人最多等 3 秒就知道他在哪 */
  A.b.presence.update({ x: 7, y: 8, dir: 'down', anim: 'idle', emote: '' }); await run(300);
  const wi = watch(I);
  I.b.presence.join('town:T1', { name: I.st.name, look: I.st.look });
  await run(3100);
  ok(wi.map.size === 2 && wi.map.get(A.uid).x === 7 && wa.map.size === 2 && wb.map.has(I.uid), '后来的人进来：三个人互相都看得到，站着不动的也知道在哪');
  I.b.presence.leave(); await run(50);
  ok(wa.map.size === 1 && wb.map.size === 1 && !wa.map.has(I.uid) && wi.map.size === 0, '有人走了：别人那边没有他了，他自己那边也清空');
  /* 换地方 */
  B.b.presence.join('wild:T1', { name: B.st.name, look: B.st.look });
  await run(400);
  ok(wa.map.size === 0 && wb.map.size === 0, 'B 换了地方：两边都看不到对方了');
  A.b.presence.join('wild:T1', { name: A.st.name, look: A.st.look });
  await run(400);
  ok(wa.map.has(B.uid) && wb.map.has(A.uid) && Object.keys(S.rooms['cz:town:T1'].presence).length === 0, 'A 跟过去：又看到了，原来那个地方没人了');
  ok(B.row().scene === 'wild:T1' && A.row().scene === 'wild:T1' && (await I.b.town.members()).find((m) => m.uid === A.uid).online === true, '在哪儿也记在公开资料里（居民名单上的“在线”靠它）');

  /* 进进出出好多次以后，“我还在”不能越报越勤 */
  for (let i = 0; i < 12; i++) { A.b.presence.join((i % 2 ? 'town' : 'wild') + ':T1', { name: A.st.name, look: A.st.look }); await turn(); }
  A.b.presence.join('wild:T1', { name: A.st.name, look: A.st.look });
  await run(1000);
  const beats = () => S.calls.filter((c) => c.uid === A.uid && c.table === 'cz_players' && c.op === 'update' && c.cols.includes('scene')).length;
  n0 = beats();
  await run(100000);
  ok(beats() - n0 <= 5 && beats() - n0 >= 3, '连着换了十几次地方以后：“我还在”还是 25 秒报一次，没有越报越勤（' + (beats() - n0) + ' 次 / 100 秒）');

  /* Realtime 中途断了：退一步靠读库 */
  FakeCz.dropRealtime(S);
  S.realtime = 'never';
  await run(12000);
  ok(wa.map.has(B.uid) && wb.map.has(A.uid) && wa.map.get(B.uid).name === '小红', 'Realtime 中途断线：改成读库，过几秒又互相看得见');
  S.realtime = 'ok';
  for (const w of [wa, wb, wk, wi]) w.off();
  for (const p of [A, B, K, I]) p.b.presence.leave();
  await run(6000);
}

section('Realtime 连不上：退一步靠读库，慢一点但看得见');
{
  S.realtime = 'never';
  const wa = watch(A), wb = watch(B), wk = watch(K);
  A.b.presence.update({ x: 30, y: 40, dir: 'right' }); B.b.presence.update({ x: 1, y: 2, dir: 'up' });
  A.b.presence.join('plaza', { name: A.st.name, look: A.st.look });
  B.b.presence.join('plaza', { name: B.st.name, look: B.st.look });
  K.b.presence.join('home:' + K.uid, { name: K.st.name, look: K.st.look });
  await run(9000);
  const a = wb.map.get(A.uid), b = wa.map.get(B.uid);
  ok(a && b && a.x === 30 && a.y === 40 && a.dir === 'right' && a.name === '阿明' && b.x === 1 && b.look.hair === 3 && wa.map.size === 1 && wk.map.size === 0, '订阅一直没有回音：几秒以后靠读库互相看到（名字、长相、位置），别处的人看不到');
  ok(S.calls.every((c) => c.op !== 'send' || c.table !== 'cz:plaza'), '没连上频道时不往频道里发消息');
  A.b.presence.update({ x: 31, y: 41 });
  await run(9500);
  ok(wb.map.get(A.uid) && wb.map.get(A.uid).x === 31, 'A 走动：B 那边过几秒跟上');
  A.b.presence.leave();
  ok(wa.map.size === 0, 'A 走了：自己这边马上清空');
  await run(9500);
  ok(!wb.map.has(A.uid) && A.row().scene === '', 'B 那边过几秒也没有他了，资料里写着不在线');
  /* 有人直接关了页面（没来得及说走）：十几秒没动静就不算在场 */
  B.b.presence.leave(); await run(6000);
  FakeCz.plant(S, 'cz_players', { uid: newUid(), name: '关页面的', town: 'T3', slot: 0, scene: 'plaza', x: 5, y: 5, seen_at: iso(clock.now - 60000) });
  FakeCz.plant(S, 'cz_players', { uid: newUid(), name: '刚还在的', town: 'T3', slot: 1, scene: 'plaza', x: 'x', y: null, dir: 'weird', look: [], seen_at: iso(clock.now) });
  B.b.presence.join('plaza', { name: B.st.name, look: B.st.look });
  await run(8500);
  const names = [...wb.map.values()].map((p) => p.name);
  ok(names.join() === '刚还在的' && [...wb.map.values()][0].x === 0 && [...wb.map.values()][0].dir === 'down', '读库看到的人：很久没动静的不算，位置乱填的归零');
  S.tables.cz_players = S.tables.cz_players.filter((r) => r.town !== 'T3');
  S.realtime = 'ok';
  for (const w of [wa, wb, wk]) w.off();
  for (const p of [A, B, K]) p.b.presence.leave();
  await run(6000);
}

/* ================================================================== 断网 */
section('断网时进城：先按存档里的开始，不卡在门口');
{
  /* 老玩家：库里有他那一行，这次开页面时网断了 */
  const dev = device({ 'town.save.v1': mkSave('离线的', { coins: 777, inv: { turnip: 9 } }) });
  let p = await enter({ storage: dev, tickMs: 60000 });
  p.b.destroy();
  S.offline = true;
  p = await enter({ uid: p.uid, storage: dev, tickMs: 60000 });
  ok(p.b.people === 'live' && p.st.coins === 777 && inv(p, 'turnip') === 9 && p.st.name === '离线的' && p.st.town === 'T2' && p.st.uid === p.uid, '网断着也进得了城：存档原样在');
  let r = await p.b.act({ type: 'till', x: 0, y: 0 });
  const quiet = await Promise.all([p.b.town.list(), p.b.town.project(), p.b.stalls.list(), p.b.wild.taken(2), p.b.rank.season(), p.b.home.guestbook(), p.b.invite.list(), p.b.home.get(A.uid)]);
  ok(r.ok && quiet[0].length === 1 && quiet[2].length === 12 && quiet[3].length === 0 && quiet[4].town.length === 1 && quiet[5].length === 0 && quiet[7] === null, '断着网：自己的地照样种；电车站、工程、摊位、野外、榜都给得出一个“空的”，不报错');
  const loud = await Promise.allSettled([p.b.town.members(), p.b.notes.list(), p.b.market.search(), p.b.friends.list()]);
  ok(loud[0].status === 'rejected' && loud[1].status === 'rejected' && loud[2].status === 'rejected' && loud[3].status === 'fulfilled', '居民名单、留言板、交易行读不到时抛错（界面自己接着，显示“没连上”）；好友是空的不用问');
  await run(61000);
  ok(p.log.modes.length === 0 && p.st.coins === 777, '一直连不上：就这么玩着，不出别的事');
  S.offline = false;
  await run(61000);
  ok(p.log.modes.length === 0 && p.st.town === 'T2' && rowsOf('cz_players', (x) => x.uid === p.uid).length === 1, '后来连上了，门牌和存档里的一样：不用整页重来');
  await run(8100);
  ok(p.row().plot.cells['0,0'] && p.row().plot.cells['0,0'].tilled === true, '断网时种的地，连上以后交上去了');
  p.b.destroy();

  /* 新号：第一次开页面就断网，先按 T1 第 0 户进；连上以后发现那一户早有人了 */
  S.offline = 'throw';
  const q = await enter({ name: '断网新人', tickMs: 60000 });
  ok(q.st.town === 'T1' && q.st.slot === 0 && q.row() === null && q.log.modes.length === 0, '新号断着网进城：先当自己是 T1 第 0 户');
  S.offline = false;
  await run(61000);
  ok(q.log.modes.join() === 'moved' && q.st.town === 'T2' && q.row() && q.row().slot === q.st.slot && q.storage.json('town.save.v1').town === 'T2', '连上以后认下的门牌不一样：存档跟着改，并且通知界面整页重来（mode）');
  await run(61000);
  ok(q.log.modes.length === 1, '只通知一次');
  q.b.destroy();

  /* 请求发出去一直没有回音 */
  S.offline = 'hang';
  const t0 = clock.now;
  const h = await enter({ name: '等不到', patch: { coins: 321 }, wait: 8000, tickMs: 60000 });
  ok(clock.now - t0 >= 8000 && clock.now - t0 < 8100 && h.st.coins === 321 && h.b.people === 'live', '认领门牌一直没回音：最多等 8 秒就先进城');
  S.offline = false;
  await run(61000);
  ok(h.row() && h.st.town === h.row().town && h.st.slot === h.row().slot && h.log.modes.join() === 'moved', '后来连上了：认下门牌，和存档不一样就整页重来');
  h.b.destroy();
  S.tables.cz_players = S.tables.cz_players.filter((x) => ![q.uid, h.uid].includes(x.uid));
}

/* ================================================================== 旧存档 */
section('以前（有假邻居时）留下的存档');
const oldSocial = () => ({ stall: null, project: { done: ['clock_tower'], key: 'fountain', startedAt: clock.now - 3 * DAY, mine: { stone: 30 }, donors: {} }, helped: { npc_1: { day: today(), cells: { '0,0': clock.now } } }, friends: ['npc_1', 'npc_t2_3'], notes: [{ id: 'me:1', text: '旧留言', at: clock.now - 5000000 }], lastNoteAt: clock.now - 5000000, signs: { npc_1: [{ text: '你好', at: 1, day: 1 }] }, npcHelpAt: clock.now - 1000, seq: 1 });
const oldMarket = () => ({ mine: [{ id: 'me:1', item: 'turnip', qty: 4, price: 20, at: clock.now - 9000, simAt: clock.now - 1000 }, { id: 'me:2', item: 'wood', qty: 0, price: 5, at: 1, simAt: 1 }], bought: { 'npc:1:npc_1:0': 2 }, day: today(), seq: 2, pending: [{ item: 'turnip', n: 2, coins: 38, fee: 2, buyer: '小芳', at: clock.now - 2000 }, { item: 'wood', n: 1, coins: 0, fee: 0, buyer: '老王', at: 1 }] });
const oldDevice = (name) => device({ 'town.save.v1': mkSave(name, { coins: 500, inv: { turnip: 3 }, perks: ['clock_tower'] }), 'town.market.v1': oldMarket(), 'town.social.v1': oldSocial() });
{
  /* 没联网 */
  const dev = oldDevice('老单机');
  let p = null, threw = null;
  try { p = await enter({ solo: true, storage: dev }); } catch (e) { threw = e; }
  ok(!threw && p && p.st.name === '老单机', '没联网打开旧存档：进得去' + (threw ? '（出错：' + threw.message + '）' : ''));
  if (p) {
    ok(p.st.coins === 538 && p.evs('market_sold').some((e) => e.coins === 38 && e.buyer === '小芳') && inv(p, 'turnip') === 3, '以前卖出去没领的货款：到账了');
    const mine = await p.b.market.mine();
    ok(mine.length === 1 && mine[0].item === 'turnip' && mine[0].qty === 4 && p.storage.json('town.market.v1').mine.length === 1 && !('pending' in p.storage.json('town.market.v1')), '以前挂着的单：还挂着（没人会来买，随时撤得回来）');
    ok((await p.b.market.cancel(mine[0].id)).ok && inv(p, 'turnip') === 7, '撤回来：货一个不少');
    ok(p.st.perks.join() === 'clock_tower' && (await p.b.town.project()).key === 'fountain' && (await p.b.town.project()).have.stone === 30 && (await p.b.town.project()).done.join() === 'clock_tower', '以前盖好的钟楼还算数，给喷泉捐的 30 块石头还记着');
    ok((await p.b.friends.list()).length === 0 && (await p.b.notes.list()).length === 1 && (await p.b.notes.list())[0].text === '旧留言', '假邻居好友没了；自己写的留言还在');
    const soc = () => p.storage.json('town.social.v1');
    await p.b.notes.post('新的一条');
    ok(!('helped' in soc()) && !('signs' in soc()) && !('npcHelpAt' in soc()) && soc().friends.length === 0, '给假邻居记的账清掉了');
    const p2 = await reboot(p);
    ok(p2.st.coins === 538 && inv(p2, 'turnip') === 7 && (await p2.b.market.mine()).length === 0 && p2.st.perks.join() === 'clock_tower', '再开一次：不会重复到账、重复退货');
    p2.b.destroy();
  }
}
{
  /* 联网 */
  const dev = oldDevice('老联网');
  const p = await enter({ storage: dev });
  ok(p.st.uid === p.uid && p.st.name === '老联网' && p.row() && p.row().name === '老联网', '联网打开旧存档：uid 换成账号，名字交上去了');
  ok(p.st.coins === 538 && inv(p, 'turnip') === 7 && rowsOf('cz_listings', (l) => l.seller === p.uid).length === 0 && p.storage.getItem('town.market.v1') === null, '没领的货款到账；本机挂着的单退回背包（联网以后单子都在全城的交易行上）');
  ok((await p.b.friends.list()).length === 0 && p.storage.json('town.social.v1').friends.length === 0, '假邻居好友没了');
  const pj = await p.b.town.project();
  ok(p.st.perks.join() === pj.done.join(), '工程的好处以全城的账本为准（现在这座城盖好了哪些，就有哪些）');
  const p2 = await reboot(p);
  ok(p2.st.coins === 538 && inv(p2, 'turnip') === 7 && rowsOf('cz_players', (x) => x.uid === p.uid).length === 1, '再开一次：不会重复到账、重复退货');
  p2.b.destroy();
  S.tables.cz_players = S.tables.cz_players.filter((x) => x.uid !== p.uid);
}
{
  /* 背包满了退不回来的单：留着，以后每次进城再试 */
  const dev = device({ 'town.save.v1': mkSave('背包满', { inv: { turnip: 9998 } }), 'town.market.v1': oldMarket() });
  let p = await enter({ storage: dev });
  ok(inv(p, 'turnip') === 9998 && p.storage.json('town.market.v1').mine.length === 1 && p.storage.json('town.market.v1').mine[0].qty === 4, '背包放不下：那一单先留在本机，不丢');
  p = await reboot(p, (s) => { s.inv.turnip = 100; });
  ok(inv(p, 'turnip') === 104 && p.storage.getItem('town.market.v1') === null, '腾出地方以后再进城：退回来了');
  p.b.destroy();
  S.tables.cz_players = S.tables.cz_players.filter((x) => x.uid !== p.uid);
  /* 没联网时在新版本里挂的单（账本里只有 mine），后来登录了 */
  const dev2 = device({ 'town.save.v1': mkSave('先单机', { inv: { turnip: 10 } }) });
  let s = await enter({ solo: true, storage: dev2 });
  await s.b.market.list('turnip', 6, 10);
  s.b.destroy();
  const s2 = await enter({ storage: dev2 });
  ok(inv(s2, 'turnip') === 10 && s2.storage.getItem('town.market.v1') === null && rowsOf('cz_listings', (l) => l.seller === s2.uid).length === 0, '没联网时挂的单，登录以后：退回背包，不会卡在本机再也拿不到');
  s2.b.destroy();
  S.tables.cz_players = S.tables.cz_players.filter((x) => x.uid !== s2.uid);
  /* 读不懂的存档：新开一个，旧的留底 */
  const dev3 = device({ 'town.save.v1': { v: 0, coins: 99999 } });
  const n = await enter({ storage: dev3 });
  ok(n.st.v === rules.STATE_VERSION && n.st.uid === n.uid && n.storage.json('town.save.v1.broken').coins === 99999, '版本不认识的存档：新开一个号，旧的那份留在另一个键里');
  n.b.destroy();
  S.tables.cz_players = S.tables.cz_players.filter((x) => x.uid !== n.uid);
}

/* ================================================================== 第二天 */
section('过了一天');
{
  const stallUntil = rowsOf('cz_stalls', (x) => x.uid === A.uid)[0].until;
  await jump(stallUntil - clock.now + 60000);
  ok((await B.b.stalls.list()).every((x) => !x.uid) && rowsOf('cz_stalls').length === 2, '摊位到期：大家看到的都是空的（库里那两行还没人收）');
  let r = await I.b.stalls.rent(3);
  ok(r.ok && rowsOf('cz_stalls').length === 1 && rowsOf('cz_stalls')[0].uid === I.uid && rowsOf('cz_stalls')[0].slot === 3, 'A 到期的 3 号摊：别人可以租走，到期的行顺手清掉');
  r = await A.b.stalls.rent(4);
  ok(r.ok && rowsOf('cz_stalls').length === 2, 'A 自己也能再租一个');
  ok((await A.b.home.sign(B.uid, '第二天又来了')).ok && (await B.b.home.guestbook()).length === 2, '留言本：第二天可以再留');
  ok((await A.b.wild.taken(2)).length === 0 && (await B.b.act({ type: 'gather', node: 'w2:amber:0' })).ok, '野外：昨天被采走的今天又有了，这回 B 先到');
  ok(code(await A.b.act({ type: 'gather', node: 'w2:amber:0' })) === 'taken', 'A 晚了一步');
  await A.b.town.members();
  ok((await A.b.help.water(B.uid, 4, 1)).ok && A.st.helps.n === 1, '帮浇水的次数第二天重新算');
  await jump(2 * DAY);
  ok(rowsOf('cz_wild', (w) => w.uid === A.uid).length >= 2, '（这时候库里还留着他前几天占的记录）');
  A = await reboot(A);
  await A.b.act({ type: 'gather', node: 'w2:dye:0' });
  await run(10);
  ok(rowsOf('cz_wild', (w) => w.uid === A.uid).length === 1, '前几天占过的野外记录，自己顺手清掉（表不会越攒越大）');
}

/* ================================================================== 收摊 */
section('关页面（destroy）：不留定时器，不再碰数据库');
{
  A.b.presence.join('town:T1', { name: A.st.name, look: A.st.look });
  A.b.presence.update({ x: 1 });
  A.b.act({ type: 'till', x: 5, y: 5 });
  B.b._settle();
  for (const p of all) p.b.destroy();
  const left = [...clock.timers.values()];
  ok(left.filter((t) => t.held).length === 0, '没有会拖住进程的定时器（' + left.filter((t) => t.held).length + ' 个）');
  await run(50);
  const n = S.calls.length;
  await run(120000);
  ok(S.calls.length === n, '关掉以后两分钟：一次数据库也没再碰（' + (S.calls.length - n) + ' 次）');
  ok(clock.timers.size === 0, '假的钟上一个定时器也不剩（' + clock.timers.size + ' 个）');
  ok(Object.values(S.rooms).every((r) => r.subs.length === 0 && Object.keys(r.presence).length === 0), '频道都退了');
}

/* ================================================================== 假浏览器里的假 supabase */
section('假浏览器用的假 supabase（tests/fake-supabase.js）也认得这些表');
{
  let idn = 0;
  const backend = { users: {}, tables: { cm_saves: {}, cm_board: {}, cz_saves: {} }, rooms: {}, calls: [], badDomains: [], offline: false, newId: () => '00000000-0000-4000-8000-' + String(++idn).padStart(12, '0') };
  const page = () => {
    const ls = device();
    const root = { __backend: backend, localStorage: ls, setTimeout: (fn) => Real.setImmediate(fn), clearTimeout() {}, console, Promise, JSON, Date, Math, Object, Number, String, Array, Error, TypeError, Map, Set };
    root.window = root;
    vm.runInNewContext(fs.readFileSync(path.join(HERE, 'fake-cz-db.js'), 'utf8') + '\n' + fs.readFileSync(path.join(HERE, 'fake-supabase.js'), 'utf8'), root);
    return root.supabase.createClient('https://x.invalid', 'k', { auth: { storageKey: 'bb.auth' } });
  };
  const signUp = async (name) => { const c = page(); const made = c.auth.signUp({ email: name + '@x.invalid', password: 'secret-123', options: { data: { username: name } } }); await drainB(); const r = await made; return { c, uid: r.data.user.id }; };
  const drainB = async () => { for (let i = 0; i < 30; i++) await turn(); };
  const go = async (u, name, invite) => {
    const log = [];
    const made = net.createBackend({ mode: 'local', storage: device({ 'town.save.v1': mkSave(name, RICH) }), auth: null, tickMs: 0, live: { client: u.c, uid: u.uid, invite: invite || null, base: 'https://bbarcade.invalid/zhapiville/' } });
    for (let i = 0; i < 40; i++) await turn();
    const b = await made; b.on('events', (ev) => log.push(...ev));
    await runB(1);
    return { b, log, uid: u.uid };
  };
  const runB = async (ms) => { const end = clock.now + ms; for (;;) { for (let i = 0; i < 40; i++) await turn(); let next = null; for (const t of clock.timers.values()) if (t.at <= end && (!next || t.at < next.at)) next = t; if (!next) break; clock.now = Math.max(clock.now, next.at); if (next.every) next.at = clock.now + next.every; else clock.timers.delete(next.id); next.fn(...next.args); } clock.now = end; for (let i = 0; i < 40; i++) await turn(); };
  const u1 = await signUp('浏览器甲'), u2 = await signUp('浏览器乙');
  const p1 = await go(u1, '浏览器甲'), p2 = await go(u2, '浏览器乙', { u: u1.uid });
  ok(p1.b.people === 'live' && p1.b.state.town === 'T1' && p1.b.state.slot === 0 && p2.b.state.town === 'T1' && p2.b.state.slot === 1 && backend.cz.tables.cz_players.length === 2, '两个登录好的假用户：认领门牌（hello）不出错');
  await p1.b.act({ type: 'till', x: 0, y: 0 }); await runB(8100);
  const ms = await p2.b.town.members();
  ok(ms.length === 2 && ms.some((m) => m.uid === u1.uid && m.name === '浏览器甲' && m.plot.cells['0,0']), '公开资料交得上去（publish），居民名单读得到');
  const r1 = await p1.b.market.list('turnip', 2, 15); await runB(2100);
  const rows = (await p2.b.market.search()).rows;
  const r2 = rows.length ? await p2.b.market.buy(rows[0].id, 1) : null;
  await p1.b._settle();
  ok(r1.ok && rows.length === 1 && r2 && r2.ok && p1.b.state.coins === 30000 + 14, '交易行：挂、看、买、到账');
  const r3 = await p1.b.stalls.rent(2), r4 = await p1.b.town.donate('wood', 5), r5 = await p1.b.notes.post('假浏览器里的一张');
  ok(r3.ok && (await p2.b.stalls.list())[2].uid === u1.uid && r4.ok && (await p2.b.town.project()).have.wood === 5 && r5.ok && (await p2.b.notes.list()).length === 1, '摊位、捐献、留言板都通');
  let seen = new Map();
  p2.b.presence.onPeers((m) => { seen = m; });
  p1.b.presence.update({ x: 12, y: 34 });
  p1.b.presence.join('town:T1', { name: '浏览器甲', look: p1.b.state.look }); p2.b.presence.join('town:T1', { name: '浏览器乙', look: p2.b.state.look });
  await runB(3200);
  ok(seen.size === 1 && seen.get(u1.uid) && seen.get(u1.uid).x === 12 && seen.get(u1.uid).name === '浏览器甲', '在场和位置广播都通');
  ok(p2.log.some((e) => e.type === 'invite_welcome'), '邀请也认');
  backend.offline = true;
  const off = await p1.b.market.list('turnip', 1, 15);
  backend.offline = false;
  ok(code(off) === 'offline', '假后台的断网开关对这些表也管用');
  const old = await u1.c.from('cz_saves').insert({ user_id: u1.uid, save: {}, saved_at: 1 }).select('saved_at');
  await drainB();
  ok(!old.error && backend.tables.cz_saves[u1.uid], '原来的云存档表（cz_saves）照旧走原来那一套');
  p1.b.destroy(); p2.b.destroy();
  ok(clock.timers.size === 0, '收摊以后不留定时器');
}

/* ================================================================== 回信丢了、两台设备、连点 */
/* 这一段把真的 cloud-save.js 也接上：一台设备一份 localStorage，云端一张 cz_saves。回信可以故意弄丢（库里做成了，浏览器没收到） */
for (const t of Object.keys(S.tables)) if (Array.isArray(S.tables[t])) S.tables[t].length = 0;
const CLOUD_SRC = fs.readFileSync([path.join(GAME, 'cloud-save.js'), path.join(HERE, '..', 'site-kit', 'cozyville', 'cloud-save.js')].find((f) => fs.existsSync(f)), 'utf8');
const saves = {}; let saveMode = null;       // saveMode：'offline' 存档那张表连不上；'lost' 写进去了但回信丢了
function withSaves(client, me) {
  return { rpc: (...a) => client.rpc(...a), channel: (...a) => client.channel(...a), removeChannel: (...a) => client.removeChannel(...a), auth: { getSession: async () => ({ data: { session: { access_token: 'tok' } } }) },
    from(t) {
      if (t !== 'cz_saves') return client.from(t);
      const f = {}, cp = (x) => JSON.parse(JSON.stringify(x)); let op = 'select', body = null;
      const q = { select() { return q; }, eq(c, v) { f[c] = v; return q; }, maybeSingle() { return q; }, insert(b) { op = 'insert'; body = b; return q; }, update(b) { op = 'update'; body = b; return q; },
        then(a, b) { S.inflight++; return turn().then(() => { S.inflight--;
          if (saveMode === 'offline' || S.offline) throw new TypeError('fetch failed');
          const r = saves[me]; let out;
          if (op === 'select') return { data: r ? cp(r) : null, error: null };
          if (op === 'insert') { if (r) return { data: null, error: { code: '23505' } }; saves[me] = cp(body); out = { data: [{ saved_at: body.saved_at }], error: null }; }
          else if (!r || (f.saved_at !== undefined && r.saved_at !== f.saved_at)) return { data: [], error: null };
          else { Object.assign(r, cp(body)); out = { data: [{ saved_at: r.saved_at }], error: null }; }
          if (saveMode === 'lost') { saveMode = null; throw new TypeError('fetch failed'); }
          return out;
        }).then(a, b); } };
      return q;
    } };
}
/** 在一台设备上开一页：取存档、进镇。返回的 crash() 是浏览器直接没了（最后几秒没存上） */
async function openPage(uid, dev, more = {}) {
  S.users[uid] = true;
  const client = withSaves(FakeCz.client(S, () => uid), uid);
  const auth = { status: 'in', user: { id: uid }, on: () => () => {}, client };
  const root = { BB: { auth, BACKEND: { url: 'https://x.invalid', key: 'k' } }, localStorage: dev, setTimeout, clearTimeout, console: { warn() {}, error() {} }, Promise, JSON, Date, Math, Object, Number, String, encodeURIComponent, fetch: more.fetch };
  root.window = root;
  vm.runInNewContext(CLOUD_SRC, root);
  const CZ = root.CZ, opening = CZ.open(); await drain(); const r = await opening;
  const log = { events: [], inviteUsed: 0 };
  const made = net.createBackend({ mode: 'local', storage: CZ.storage, auth: null, tickMs: 60000, commit: () => CZ.flush(), live: { client, uid, invite: more.invite || null, base: 'https://bbarcade.invalid/zhapiville/', onInviteUsed: () => { log.inviteUsed++; } } });
  await run(1); const b = await made;
  b.on('events', (ev) => log.events.push(...ev)); await run(1);
  const p = { CZ, b, uid, dev, log, opened: r, get st() { return b.state; }, row: () => S.tables.cz_players.find((x) => x.uid === uid), crash() { b.destroy(); CZ.state = 'closed'; }, async quit() { await CZ.flush(); b.destroy(); CZ.close(); } };
  all.push(p); return p;
}
const seed = (name, patch) => { const uid = newUid(), s = mkSave(name, patch); s.uid = uid; saves[uid] = { user_id: uid, save: { 'town.save.v1': JSON.stringify(s) }, saved_at: clock.now - 1000, device: 'seed' }; return uid; };
const cloudOf = (uid) => JSON.parse(saves[uid].save['town.save.v1']);
/** 接下来头一个对得上的请求坏一次：lost 做成了但回信丢了 / offline 没发出去。返回的函数收掉开关，并说有没有真的坏过 */
const breakOnce = (pred, how) => { let hit = false; S.onCall = (i) => { if (!hit && pred(i)) { hit = true; return how; } }; return () => { S.onCall = null; return hit; }; };
const rpcIs = (name) => (i) => i.table === name || i.fn === name || i.rpc === name;
const later = async (pr, ms = 20000) => { let out = { error: { code: 'pending' } }; Promise.resolve(pr).then((x) => { out = x; }, (e) => { out = { error: { code: 'threw ' + e.message } }; }); await run(ms); return out; };
const mine = (t, uid, col = 'uid') => rowsOf(t, (r) => r[col] === uid);

section('回信丢了：库里做成了，背包一定跟着算一次，不多不少');
{
  const a = await openPage(seed('丢信甲', RICH), device()), b = await openPage(seed('丢信乙', RICH), device());
  let off = breakOnce(rpcIs('cz_list2'), 'lost'), r = await later(a.b.market.list('turnip', 20, 10));
  ok(off() && code(r) === 'ok' && inv(a, 'turnip') === 40 && mine('cz_listings', a.uid, 'seller').length === 1, '挂单的回信丢了：查一次就知道挂上了，背包照扣 20 个');
  const id = String(mine('cz_listings', a.uid, 'seller')[0].id);
  off = breakOnce(rpcIs('cz_buy2'), 'lost'); r = await later(b.b.market.buy(id, 5));
  ok(off() && code(r) === 'ok' && inv(b, 'turnip') === 65 && b.st.coins < 30000, '买东西的回信丢了：货到了，钱付了一次');
  await run(70000);
  ok(a.st.coins > 30000 && mine('cz_sales', a.uid, 'seller').length === 0, '卖家照样收到货款');
  off = breakOnce(rpcIs('cz_cancel2'), 'lost'); r = await later(a.b.market.cancel(id));
  ok(off() && code(r) === 'ok' && inv(a, 'turnip') === 55 && mine('cz_listings', a.uid, 'seller').length === 0, '撤单的回信丢了：剩下的 15 个回到背包');
  off = breakOnce(rpcIs('cz_give2'), 'lost'); r = await later(a.b.town.donate('wood', 50));
  ok(off() && code(r) === 'ok' && inv(a, 'wood') === 350 && mine('cz_gifts', a.uid).reduce((n, g) => n + g.n, 0) === 50, '捐木头的回信丢了：捐了 50，扣了 50');
  const c0 = a.st.coins;
  off = breakOnce(rpcIs('cz_rent2'), 'lost'); r = await later(a.b.stalls.rent(3));
  ok(off() && code(r) === 'ok' && a.st.coins < c0 && mine('cz_stalls', a.uid).length === 1, '租摊的回信丢了：摊位是我的，租金付了一次');
  await run(130000);
  ok(rowsOf('cz_ops', (o) => !o.acked).length === 0, '过一阵子账都销干净了');
  await a.quit(); await b.quit();
}
section('连问都问不到：先当没成，连上以后自己补算');
{
  const dev = device(), a = await openPage(seed('断线甲', RICH), dev);
  let n = 0; S.onCall = (i) => (rpcIs('cz_list2')(i) ? 'lost' : n++ < 99 && i.table === 'cz_ops' ? 'offline' : undefined);
  const r = await later(a.b.market.list('turnip', 20, 10)); S.onCall = null;
  ok(code(r) === 'offline' && inv(a, 'turnip') === 60, '当时说没连上，背包先不动');
  await run(130000);
  ok(inv(a, 'turnip') === 40 && mine('cz_listings', a.uid, 'seller').length === 1, '连上以后对账：挂上去的 20 个从背包里扣掉');
  S.onCall = (i) => (rpcIs('cz_list2')(i) ? 'lost' : i.table === 'cz_ops' ? 'offline' : undefined);
  await later(a.b.market.list('wood', 100, 2)); a.crash(); S.onCall = null;
  const again = await openPage(a.uid, dev); await run(5000);
  ok(inv(again, 'wood') === 300 && mine('cz_listings', a.uid, 'seller').length === 2, '没对上账就关了页面：下次进来补算');
  const done = JSON.stringify([again.st.coins, again.st.inv]);
  await again.quit(); const third = await openPage(a.uid, device()); await run(130000);
  ok(JSON.stringify([third.st.coins, third.st.inv]) === done, '换台设备再进来：不会算第二遍');
  await third.quit();
}
section('库里动了、还没存档，浏览器就没了');
{
  const a = await openPage(seed('崩掉甲', RICH), device()), s = await openPage(seed('崩掉乙', RICH), device());
  await later(s.b.market.list('stone', 10, 100)); const id = String(mine('cz_listings', s.uid, 'seller')[0].id);
  saveMode = 'offline'; await later(a.b.market.buy(id, 10), 3000); a.crash(); saveMode = null;
  ok(cloudOf(a.uid).inv.stone === 400, '（云端的存档还是买之前的）');
  const other = await openPage(a.uid, device()); await run(5000);
  ok(inv(other, 'stone') === 410 && other.st.coins < 30000, '换一台设备进来：货补到，钱也补扣');
  await other.quit(); await s.quit();
}
section('货款和帮忙浇的水：进了存档才从库里删');
{
  const plot = { cells: { '0,0': { tilled: true, wetUntil: 0, crop: { id: 'turnip', plantedAt: clock.now, at: clock.now, grown: 0, harvests: 0 } } } };
  const a = await openPage(seed('收钱甲', { ...RICH, plot }), device()), b = await openPage(seed('收钱乙', RICH), device());
  await later(a.b.market.list('turnip', 20, 100)); await a.CZ.flush(); await run(3000);
  const id = String(mine('cz_listings', a.uid, 'seller')[0].id);
  saveMode = 'offline'; await later(b.b.market.buy(id, 20));
  S.tables.cz_helps.push({ id: 9001, to_uid: a.uid, from_uid: b.uid, by_name: '收钱乙', x: 0, y: 0, at: clock.now });
  await run(70000);
  const had = a.st.coins;
  ok(had > 30000 && mine('cz_sales', a.uid, 'seller').length === 1 && mine('cz_helps', a.uid, 'to_uid').length === 1, '存档存不上去的时候：钱先到手，库里那一笔留着');
  a.crash(); saveMode = null;
  const other = await openPage(a.uid, device()); await run(130000);
  ok(other.st.coins === had && other.st.plot.cells['0,0'].wetUntil > 0, '浏览器没了换设备：货款、浇的水都还在');
  ok(mine('cz_sales', a.uid, 'seller').length === 0 && mine('cz_helps', a.uid, 'to_uid').length === 0, '这回存上了，库里才删掉');
  await other.quit(); await b.quit();
}
section('两台设备同时开着：东西不会变多，也不会没了');
{
  const uid = seed('双机', RICH), pc = await openPage(uid, device()); await pc.CZ.flush(); const ph = await openPage(uid, device());
  await later(ph.b.act({ type: 'set_name', name: '双机二', quiet: true })); await ph.CZ.flush();
  await later(pc.b.market.list('turnip', 60, 1));
  const again = await openPage(uid, device()); await run(5000);
  ok(pc.CZ.state === 'taken' && inv(again, 'turnip') + mine('cz_listings', uid, 'seller').reduce((n, l) => n + l.qty, 0) === 60, '旧的那台挂单以后存档被顶掉：背包里的加挂着的还是 60 个');
  pc.crash(); ph.crash(); await again.quit();
  const u2 = seed('双机捐', RICH), x = await openPage(u2, device()), y = await openPage(u2, device());
  await Promise.all([later(x.b.town.donate('wood', 30)), later(y.b.town.donate('wood', 20))]);
  x.crash(); y.crash(); const z = await openPage(u2, device()); await run(5000);
  ok(mine('cz_gifts', u2).reduce((n, g) => n + g.n, 0) === 50 && inv(z, 'wood') === 350, '两台各捐一次：账上 50，背包也只少 50');
  await z.quit();
  /* 挑旧一点的那份：岔开以后别处挂的单、捐的东西照样扣，不会变多 */
  const u3 = seed('双机挑', RICH), d1 = device(), o1 = await openPage(u3, d1); await o1.CZ.flush(); await run(400000); const o2 = await openPage(u3, device());
  await later(o2.b.market.list('turnip', 60, 1)); await later(o2.b.town.donate('wood', 30)); await run(200000); await o2.CZ.flush();
  ok(inv(o2, 'turnip') === 0 && S.tables.cz_ops.filter((x) => x.uid === u3).every((x) => x.acked), '一台挂了单、捐了木头，账也销了');
  await later(o1.b.act({ type: 'set_name', name: '挑这份', quiet: true })); await o1.CZ.flush();
  ok(o1.CZ.state === 'taken' && o1.CZ.fork, '另一台停下来，摆出两份'); o1.CZ.keep('here'); o1.crash(); o2.crash();
  const o3 = await openPage(u3, d1); await run(130000);
  ok(o3.st.name === '挑这份' && inv(o3, 'turnip') === 0 && inv(o3, 'wood') === 370 && mine('cz_listings', u3, 'seller').reduce((n, l) => n + l.qty, 0) === 60, '挑了旧一点的那份：挂着的 60 个、捐掉的 30 根都从背包里扣了');
  await o3.quit(); const o4 = await openPage(u3, device()); await run(130000);
  ok(inv(o4, 'turnip') === 0 && inv(o4, 'wood') === 370 && !JSON.parse(o4.CZ.storage.getItem('town.ops.v1')).since, '再开一次也不会扣第二遍');
  await o4.quit();
}
section('连点');
{
  const s = await openPage(seed('连点卖', RICH), device()), b = await openPage(seed('连点买', { ...RICH, coins: 1000 }), device());
  await later(s.b.market.list('turnip', 10, 100)); await later(s.b.market.list('stone', 10, 100));
  const [l1, l2] = mine('cz_listings', s.uid, 'seller').map((l) => String(l.id));
  const both = await Promise.all([later(b.b.market.buy(l1, 10)), later(b.b.market.buy(l2, 10))]);
  ok(both.filter((r) => code(r) === 'ok').length === 1 && b.st.coins >= 0 && mine('cz_listings', s.uid, 'seller').length === 1, '只够买一单，两单一起点：成一单，另一单还在，钱不会变成负的');
  const w = inv(b, 'wood'), g0 = mine('cz_gifts', b.uid).reduce((n, g) => n + g.n, 0);
  const two = await Promise.all([later(b.b.town.donate('wood', 50)), later(b.b.town.donate('wood', 50))]);
  const given = mine('cz_gifts', b.uid).reduce((n, g) => n + g.n, 0) - g0;
  ok(two.some((r) => code(r) === 'ok') && w - inv(b, 'wood') === given, '捐献连点两下：账上多多少，背包就少多少（' + given + '）');
  await s.quit(); await b.quit();
}
section('两个人同时把一样东西捐满：多出来的退回背包');
{
  const a = await openPage(seed('捐满甲', RICH), device()), b = await openPage(seed('捐满乙', RICH), device());
  const pr = await later(a.b.town.project());
  const k = Object.keys(pr.need).find((x) => inv(a, x) >= pr.need[x] - (pr.have[x] || 0) && inv(b, x) >= pr.need[x] - (pr.have[x] || 0) && pr.need[x] > (pr.have[x] || 0));
  if (k && a.st.town === b.st.town) {
    const left = pr.need[k] - (pr.have[k] || 0), ia = inv(a, k), ib = inv(b, k);
    await Promise.all([later(a.b.town.donate(k, left)), later(b.b.town.donate(k, left))]);
    ok(ia - inv(a, k) + ib - inv(b, k) === left, '还差 ' + left + ' 个，两个人一起捐：加起来正好扣 ' + left);
  } else ok(false, '（没摆出“两个人都够捐满”的样子：' + k + '）');
  await a.quit(); await b.quit();
}
section('邀请：查朋友在哪个镇的时候断网，邀请留着，下次还算');
{
  const host = await openPage(seed('主人', RICH), device()); host.row().town = 'T77';
  const g = newUid(), dev = device(), inviteTo = { invite: { u: host.uid, from: '主人' } };
  S.onCall = (i) => (i.table === 'cz_players' && i.op === 'select' ? 'offline' : undefined);
  const g1 = await openPage(g, dev, inviteTo); S.onCall = null;
  ok(g1.log.inviteUsed === 0 && !(g1.row() && g1.row().town && g1.row().town !== 'T77'), '断网那次：没把邀请用掉，也没被塞进别的镇');
  g1.crash();
  const g2 = await openPage(g, dev, inviteTo); await run(3000);
  ok(g2.row() && g2.row().town === 'T77' && g2.log.inviteUsed > 0, '再进来：住进朋友的镇');
  await g2.quit(); await host.quit();
}
section('清档重来：以前没销的账不会算到新档上');
{
  const dev = device(), a = await openPage(seed('重来', RICH), dev);
  S.onCall = (i) => (i.table === 'cz_ack' || i.fn === 'cz_ack' ? 'offline' : undefined);
  await later(a.b.market.list('turnip', 20, 10)); S.onCall = null;
  if (typeof a.b.reset === 'function') { await later(a.b.reset()); await run(130000); ok(inv(a, 'turnip') >= 0 && Object.values(a.st.inv).every((n) => n >= 0), '清档以后背包没有负数'); }
  else ok(true, '（这一版没有清档）');
  await a.quit();
}

/* ================================================================== 真的钟 */
useClock(Real);
section('换回真的钟：进城、走动、关页面，进程自己退得掉');
{
  const S2 = FakeCz.createState({ users: {} });
  const mk = async (name) => { const uid = newUid(); S2.users[uid] = true; const b = await net.createBackend({ mode: 'local', storage: device({ 'town.save.v1': mkSave(name, RICH) }), auth: null, live: { client: FakeCz.client(S2, () => uid), uid, invite: null, base: 'https://bbarcade.invalid/zhapiville/' } }); return { b, uid }; };
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const p1 = await mk('真钟甲'), p2 = await mk('真钟乙');
  let seen = new Map(); p2.b.presence.onPeers((m) => { seen = m; });
  p1.b.presence.join('town:T1', { name: '真钟甲' }); p2.b.presence.join('town:T1', { name: '真钟乙' });
  p1.b.presence.update({ x: 3, y: 4 });
  await sleep(60); p1.b.presence.update({ x: 5, y: 6 }); await sleep(320);
  ok(p1.b.state.town === 'T1' && p2.b.state.slot === 1 && seen.get(p1.uid) && seen.get(p1.uid).x === 5, '真的定时器下也一样：进城、互相看得见、位置跟得上');
  await p1.b.act({ type: 'till', x: 1, y: 1 });
  p1.b.destroy(); p2.b.destroy();
  await sleep(30);
  const timers = process.getActiveResourcesInfo().filter((x) => x === 'Timeout').length;
  ok(timers === 0, '关掉以后没有还拖着进程的定时器（' + timers + ' 个）');
}

ok(unhandled.length === 0, '从头到尾没有没人接的出错（unhandledRejection）' + (unhandled.length ? '：' + unhandled.map((e) => (e && e.message) || e).join(' | ') : ''));
ok(clock.errors.length === 0, '定时器里没有抛出来的错' + (clock.errors.length ? '：' + clock.errors.map((e) => (e && e.message) || e).join(' | ') : ''));
console.log(`\n${pass} 项通过，${fail} 项没过`);
process.exitCode = fail ? 1 : 0;
/* 不调 process.exit：要是还有定时器、连接拖着，进程会停在这里退不掉。保险起见 30 秒后报出来 */
setTimeout(() => { console.log('  ✗ 进程 30 秒还没自己退出：有东西拖着'); process.exit(3); }, 30000).unref();
