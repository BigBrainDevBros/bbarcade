#!/usr/bin/env node
/* 《扎啤小镇》一张大地图：在场（net/town-live.js 的 presence.move / watch）在假 Supabase 上跑。
   用法：node tests/zhapiville-oneworld-net.mjs <游戏文件夹或者拼好的网站文件夹> [--quick]
         （--quick 不跑最后的条数统计；要在仓库里跑，老页面的代码从 git 历史 7b065f7 里取）

   几个玩家各跑一份真的 town-live.js，照 world/atlas.js 在大地图上走：在边界上来回走、站在边界两边、老页面和新页面混着、
   Realtime 断了、人走开、关页面。查的是：别人不闪、不重影、at 说得对、频道不越攒越多、谁也不会留个影子在他已经不在的地方。
   假库开着 strict：同名频道没退干净就再要会接不通、一条频道报在场的次数有上限（见 tests/fake-cz-db.js）。
   时间是假的，每条消息在路上走 40～90 毫秒（同一个人的按先后到）。数字都是模拟出来的，不是在真的 Supabase 上量的。 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { pathToFileURL, fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url)), QUICK = process.argv.includes('--quick'), OLD_REV = '7b065f7';
if (!process.argv[2]) { console.error('用法：node tests/zhapiville-oneworld-net.mjs <游戏文件夹> [--quick]'); process.exit(2); }
let GAME = path.resolve(process.argv[2]);
if (!fs.existsSync(path.join(GAME, 'src')) && fs.existsSync(path.join(GAME, 'zhapiville', 'src'))) GAME = path.join(GAME, 'zhapiville');
const FakeCz = createRequire(import.meta.url)('./fake-cz-db.js');
const load = (dir, p) => import(pathToFileURL(path.join(dir, 'src', p)).href);
const NEW = await load(GAME, 'net/town-live.js'), atlas = await load(GAME, 'world/atlas.js');
/* 老页面：上线那一版的 src，原样取出来放在临时文件夹里 */
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'zv-old-'));
process.on('exit', () => { try { fs.rmSync(tmp, { recursive: true, force: true }); } catch (e) { /* 不管 */ } });
const tar = execFileSync('git', ['-C', path.dirname(HERE), 'archive', '--format=tar', OLD_REV + ':games/zhapiville/src'], { maxBuffer: 1 << 28 });
fs.mkdirSync(path.join(tmp, 'src')); execFileSync('tar', ['-x', '-C', path.join(tmp, 'src')], { input: tar });
const OLD = await load(tmp, 'net/town-live.js');

let pass = 0, fail = 0;
const ok = (c, what) => { if (c) { pass++; console.log('  ✓ ' + what); } else { fail++; console.log('  ✗ ' + what); } };
const section = (t) => console.log(t);
process.on('unhandledRejection', (e) => { ok(false, '没人接的错：' + (e && e.stack)); });

/* ------------------------------------------------------------------ 假的钟、固定的随机数 */
const Real = { setTimeout, clearTimeout, setInterval, clearInterval, setImmediate, Date };
const clock = { now: Date.UTC(2026, 11, 24, 2, 0, 0), seq: 0, timers: new Map() };
const addTimer = (fn, ms, args, every) => { const t = { id: ++clock.seq, at: clock.now + Math.max(0, Number(ms) || 0), fn, args, every, unref() { return t; }, ref() { return t; } }; clock.timers.set(t.id, t); return t; };
const offTimer = (t) => { if (t && t.id) clock.timers.delete(t.id); };
Object.assign(globalThis, {
  setTimeout: (fn, ms, ...a) => addTimer(fn, ms, a, 0), setInterval: (fn, ms, ...a) => addTimer(fn, ms, a, Math.max(1, Number(ms) || 0)), clearTimeout: offTimer, clearInterval: offTimer,
  Date: class extends Real.Date { constructor(...a) { if (a.length) super(...a); else super(clock.now); } static now() { return clock.now; } },
});
let seed = 7; const rnd = () => { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return seed / 0x7fffffff; };
Math.random = rnd;
const turn = () => new Promise((r) => Real.setImmediate(r));
async function run(ms, each) {
  const end = clock.now + ms;
  await turn();
  for (;;) {
    let next = null;
    for (const t of clock.timers.values()) if (t.at <= end && (!next || t.at < next.at || (t.at === next.at && t.id < next.id))) next = t;
    if (!next) break;
    clock.now = Math.max(clock.now, next.at);
    if (next.every) next.at = clock.now + next.every; else clock.timers.delete(next.id);
    next.fn(...next.args);
    await turn();
    if (each) each();
  }
  clock.now = end;
  await turn();
}

/* ------------------------------------------------------------------ 玩家：真的 town-live.js + 一双会走路的脚 */
const T = 16, TOWNS = 4, VIEW = [30, 17], MARGIN = 5;      // 画面 30×17 格，再多看 5 格
let S = null, uidN = 0, folks = [];
const fresh = (over) => { S = FakeCz.createState({ users: {}, now: () => Date.now(), strict: true, meter: {}, ...over }); folks = []; };
const lane = () => { let last = 0; return (fn) => { last = Math.max(last, clock.now + 40 + Math.floor(rnd() * 50)); addTimer(fn, last - clock.now, [], 0); }; };
function fakePage() { const l = {}, on = { addEventListener: (e, f) => { (l[e] = l[e] || new Set()).add(f); }, removeEventListener: (e, f) => { if (l[e]) l[e].delete(f); } }; return { win: on, doc: Object.assign({ hidden: false }, on), fire: (e) => { for (const f of [...(l[e] || [])]) f({}); }, count: () => Object.values(l).reduce((a, v) => a + v.size, 0) }; }
/** x、y 是大地图上的像素 */
async function enter(name, x, y, opts = {}) {
  const uid = 'c0ffee00-0000-4000-8000-' + String(++uidN).padStart(12, '0'); S.users[uid] = true;
  const client = FakeCz.client(S, () => uid, { defer: lane() }), page = fakePage();
  const live = (opts.old ? OLD : NEW).createLive({ client, uid, page: opts.idle ? page : { win: {}, doc: {} } });
  const st = { name, look: { hair: 1 }, plot: { cells: {} }, home: { items: [] } };
  let h = null; live.hello(st).then((r) => { h = r; }, (e) => { h = { e }; });
  for (let i = 0; i < 80 && !h; i++) await run(100);
  if (!h || h.e) throw h && h.e ? h.e : new Error('进不了镇');
  const p = { uid, name, live, P: live.presence, client, page, old: !!opts.old, x, y, key: '', map: new Map(), watching: [], since: new Map(), fires: 0, dir: 'down' };
  p.P.onPeers((m) => { p.map = m; p.fires++; });
  place(p, 'join'); folks.push(p);
  return p;
}
const keyAt = (x, y) => { const r = atlas.regionAt(Math.floor(x / T), Math.floor(y / T), TOWNS); return r ? r.key : ''; };
const local = (p) => { const r = atlas.place(p.key); return { x: p.x - r.x * T, y: p.y - r.y * T, dir: p.dir, anim: 'idle' }; };
/** 换了地方：和 index.js 会做的一样，先报新坐标，再 move（老页面是 leave + join） */
function place(p, how) {
  p.key = keyAt(p.x, p.y) || p.key;
  const info = { name: p.name, look: { hair: 1 } };
  if (how === 'join' || p.old) { p.P.leave(); p.P.update(local(p)); p.P.join(p.key, info); } else { p.P.update(local(p)); p.P.move(p.key, info); }
  look(p);
}
/** 画面边上有哪些地方 */
function look(p) {
  if (p.old) return;
  const cx = p.x / T, cy = p.y / T, w = VIEW[0] / 2 + MARGIN, h = VIEW[1] / 2 + MARGIN;
  const l = atlas.regionsIn(Math.floor(cx - w), Math.floor(cy - h), Math.ceil(cx + w), Math.ceil(cy + h), TOWNS).map((r) => r.key).filter((k) => k !== p.key);
  p.watching = l; p.P.watch(l);
}
function go(p, x, y) {
  p.dir = Math.abs(x - p.x) > Math.abs(y - p.y) ? (x > p.x ? 'right' : 'left') : y > p.y ? 'down' : 'up';
  p.x = x; p.y = y;
  if (keyAt(x, y) && keyAt(x, y) !== p.key) place(p); else p.P.update(local(p));
  if ((p.steps = (p.steps || 0) + 1) % 8 === 0) look(p);       // 名单一秒左右看一次
}
/** 走到 (x, y)：每 130 毫秒报一次，和 index.js 一样 */
async function walk(p, x, y, each, speed = 90) {
  for (;;) {
    const d = Math.hypot(x - p.x, y - p.y), step = speed * 0.13; if (d < 0.5) return;
    const k = Math.min(1, step / d); go(p, p.x + (x - p.x) * k, p.y + (y - p.y) * k);
    await run(130, each);
  }
}
const world = (v) => { const r = atlas.place(v.at); return { x: v.x + r.x * T, y: v.y + r.y * T }; };
const far = (o, p) => { const v = o.map.get(p.uid); if (!v) return Infinity; const w = o.old ? { x: v.x + atlas.place(o.key).x * T, y: v.y + atlas.place(o.key).y * T } : world(v); return Math.hypot(w.x - p.x, w.y - p.y); };
const trackedIn = (p) => Object.keys(S.rooms).filter((n) => n.startsWith('cz:') && S.rooms[n].presence[p.uid]).map((n) => n.slice(3));
const subsOf = (p) => Object.keys(S.rooms).filter((n) => S.rooms[n].subs.some((c) => c._key === p.uid)).map((n) => n.slice(3)).sort();
const RX = 40.5 * T, EDGE = -16 * T;     // T1 南门和路的边界（大地图像素）
const calls = (p, op) => S.calls.filter((c) => c.uid === p.uid && c.op === op).length;

/* ================================================================== */
section('在边界上来回走一百趟');
{
  fresh();
  const A = await enter('走的', RX, EDGE - 60), B = await enter('镇口的', RX + 40, EDGE - 40), C = await enter('路上的', RX - 40, EDGE + 40), D = await enter('镇里头的', 6 * T, -45 * T);
  const E = await enter('镇口老页面', RX + 60, EDGE - 50, { old: true }), F = await enter('路上老页面', RX - 60, EDGE + 60, { old: true });
  await run(4000);
  ok(B.watching.includes('road:1') && C.watching.includes('town:T1') && D.watching.length === 0, '边界两边的人听着对面，镇深处的只听自己这儿');
  ok([B, C].every((o) => folks.filter((p) => p !== o && p !== D).every((p) => o.map.has(p.uid))) && far(B, F) < 1 && far(C, E) < 1, '新页面看得见边界两边所有的人（老页面也在内），位置对');
  ok(E.map.has(A.uid) && E.map.has(B.uid) && !E.map.has(C.uid) && F.map.has(C.uid) && !F.map.has(A.uid), '老页面照旧：只看得见自己这个地方的人，新页面也在里面');
  /* 盯着看：B、C 眼里的 A 一刻也不能没有，也不能一下子跳出去老远；at 最多晚半秒多 */
  let gone = 0, jump = 0, worst = 0, wrongAt = 0, crossedAt = clock.now, key = A.key, two = 0, twoFrom = 0, twoMax = 0, ghost = 0, chansMax = 0; const prev = new Map();
  const eye = () => {
    if (A.key !== key) { key = A.key; crossedAt = clock.now; }
    for (const o of [B, C]) {
      const v = o.map.get(A.uid); if (!v) { gone++; continue; }
      const w = world(v), q = prev.get(o); if (q) { const d = Math.hypot(w.x - q.x, w.y - q.y); worst = Math.max(worst, d); if (d > 60) jump++; } prev.set(o, w);
      if (v.at !== A.key && clock.now - crossedAt > 500) wrongAt++;
    }
    const tr = trackedIn(A); if (tr.length > 1) { if (!twoFrom) twoFrom = clock.now; two++; twoMax = Math.max(twoMax, clock.now - twoFrom); } else twoFrom = 0;
    if (tr.length && !tr.includes(A.key) && clock.now - crossedAt > 700) ghost++;
    for (const o of [E, F]) if (clock.now - crossedAt > 900 && o.map.has(A.uid) !== (o.key === A.key)) oldWrong++;
    chansMax = Math.max(chansMax, subsOf(A).length);
  };
  let oldWrong = 0;
  const subs0 = calls(A, 'subscribe');
  let n = 0;
  for (let i = 0; i < 50; i++) { await walk(A, RX, EDGE + 60, eye); n++; await walk(A, RX, EDGE - 60, eye); n++; }
  await run(1500, eye);
  ok(n === 100 && gone === 0, '走了 100 趟：边界两边的人眼里，他一刻也没消失过（消失 ' + gone + ' 次）');
  ok(jump === 0, '也没有闪到别处去：相邻两次最多挪 ' + worst.toFixed(0) + ' 像素（他每秒走 90）');
  ok(wrongAt === 0, 'at 总是说对他在哪边（过界半秒以后再看）');
  ok(oldWrong === 0, '老页面：他一过来就看得见、一过去就没了，没有影子留在边上（' + oldWrong + '）');
  ok(ghost === 0 && twoMax < 700, '服务器那边：他只记在自己站的地方；两边都有他的时间最长 ' + twoMax + ' 毫秒');
  ok(!S.kicks, '没有因为报到太勤被服务器关掉频道');
  ok(chansMax <= 3, '频道最多 ' + chansMax + ' 条（自己站的 + 画面边上的），没有越攒越多');
  const s1 = calls(A, 'subscribe') - subs0;
  console.log('    （100 趟里重进频道 ' + s1 + ' 次：报到次数快用完时换一条新的）');
  ok(s1 <= 50, '一秒多就过一次界这么折腾，重进的次数也不到从前的一半（从前是每趟一次）');
  ok(trackedIn(A).join() === 'town:T1', '最后只记在镇里');

  /* 一眨眼来回：还没进去就又回来 */
  for (let i = 0; i < 12; i++) { go(A, RX, EDGE + (i % 2 ? -4 : 4)); await run(70 + (i % 3) * 60, eye); }
  await run(4000, eye);
  ok(gone === 0 && trackedIn(A).join() === A.key && !S.kicks && far(B, A) < 1 && far(C, A) < 1, '在线上飞快地来回蹦：也没闪，停下来以后只记在一个地方，位置对');
  /* 站一会儿再一步跨过去：新地方的坐标不能发到旧地方去（会看见他一下子闪到老远） */
  jump = 0; prev.clear();
  for (let i = 0; i < 6; i++) { go(A, RX, EDGE + (A.y < EDGE ? 5 : -5)); await run(1400, eye); }
  ok(jump === 0 && gone === 0, '站住了再跨过去：没有闪到别处');
  /* 老页面的人过边界是先退再进，中间空着一下 */
  let lost = 0, oldAt = 0;
  for (let i = 0; i < 6; i++) { go(F, RX - 60, EDGE + (F.y < EDGE ? 30 : -30)); await run(2500, () => { for (const o of [B, C]) if (!o.map.has(F.uid)) lost++; }); if (B.map.get(F.uid)?.at !== F.key || far(C, F) > 1) oldAt++; }
  ok(lost === 0 && oldAt === 0, '老页面的人过边界：新页面看他也不闪，at 对（消失 ' + lost + '）');
  /* 走远：不用听的十秒以后退掉 */
  await walk(A, RX, -40 * T); await run(1000);
  const soon = subsOf(A).length; await run(11000);
  ok(soon === 2 && subsOf(A).join() === 'town:T1', '走进镇里头：路那边先留着，十秒以后退掉');
  ok(C.map.get(A.uid)?.at === 'town:T1' && far(C, A) < 1, '站在路上、还在听镇里的人照样看得见他，位置对');
  for (const p of folks) p.live.destroy();
  await run(3000);
  ok(Object.values(S.rooms).every((r) => r.subs.length === 0 && Object.keys(r.presence).length === 0) && clock.timers.size === 0, '全关了：频道退干净，不留定时器');
}

section('刚开始听一个地方：站着不动的人站在哪儿');
{
  fresh();
  const N = await enter('新页面站着', RX, EDGE - 300), O = await enter('老页面站着', RX + 30, EDGE - 300, { old: true });
  await run(2000);
  for (let y = EDGE - 300; y < EDGE - 40; y += 12) { go(N, RX, y); go(O, RX + 30, y); await run(130); }       // 进来以后走开了：presence 里那个还是进来时的位置
  await run(16000);
  const W = await enter('来看的', RX, 10 * T); await run(2000);
  ok(W.key === 'plaza' && !W.map.has(N.uid), '从广场走过来，先看不见');
  const n0 = S.meter.bcast;
  let firstAt = 0, off = 0;
  const eye = () => { if (!W.map.has(N.uid)) return; if (!firstAt) firstAt = clock.now; if (clock.now - firstAt > 600) off = Math.max(off, far(W, N)); };
  await walk(W, RX, EDGE + 60, eye);
  ok(firstAt > 0 && off < 1, '新页面的人站着不动：看见他以后 0.6 秒内就在对的地方（差 ' + off.toFixed(0) + ' 像素）');
  await run(25000);
  ok(far(W, O) < 1, '老页面的人站着不动：最多二十几秒也对上了（靠库里那一行和他自己十五秒一次的补报）');
  ok(!trackedIn(W).includes('town:T1') && !O.map.has(W.uid) && !N.map.has(W.uid) === !N.watching.includes('road:1'), '只听不说：没有让人以为我在镇里');
  for (const p of folks) p.live.destroy(); await run(2000);
}

section('presence 的消息晚 1.5 秒才到（服务器不在同一台机器上）');
{
  fresh({ lag: 1500 });
  const A = await enter('走的', RX, EDGE - 60), B = await enter('镇口的', RX + 40, EDGE - 40), C = await enter('路上的', RX - 40, EDGE + 40);
  await run(6000);
  let gone = 0, wrong = 0, crossedAt = clock.now, key = A.key;
  const eye = () => { if (A.key !== key) { key = A.key; crossedAt = clock.now; } for (const o of [B, C]) { const v = o.map.get(A.uid); if (!v) gone++; else if (v.at !== A.key && clock.now - crossedAt > 700) wrong++; } };
  for (let i = 0; i < 12; i++) { await walk(A, RX, EDGE + 60, eye); await run(1000, eye); await walk(A, RX, EDGE - 60, eye); await run(1000, eye); }
  ok(gone === 0 && wrong === 0, '位置先到、“他进来了”后到：一样不闪，at 也对（消失 ' + gone + '，说错 ' + wrong + '）');
  for (const p of folks) p.live.destroy(); await run(4000);
}

section('Realtime 断了：自己站的和在听的都改成读库');
{
  fresh();
  const A = await enter('甲', RX, EDGE - 40), B = await enter('乙', RX, EDGE + 40); await run(3000);
  ok(A.map.get(B.uid)?.at === 'road:1' && B.map.get(A.uid)?.at === 'town:T1', '断之前：隔着边界互相看得见');
  S.realtime = 'never'; FakeCz.dropRealtime(S);
  let gone = 0; const eye = () => { if (!A.map.has(B.uid) || !B.map.has(A.uid)) gone++; };
  await run(12000, eye); go(A, RX + 20, EDGE - 40); await run(10000, eye);
  ok(gone === 0 && far(B, A) < 1 && B.map.get(A.uid).at === 'town:T1', '断了以后没有闪，走动几秒以后跟得上');
  await walk(A, RX, EDGE + 20, eye); await run(10000, eye);
  ok(gone === 0 && B.map.get(A.uid).at === 'road:1' && far(B, A) < 1 && A.map.get(B.uid).at === 'road:1', '断着的时候过边界：at 跟着变，也没闪');
  const sends = S.calls.filter((c) => c.op === 'send').length; await run(5000);
  ok(S.calls.filter((c) => c.op === 'send').length === sends, '没通的频道不往里发');
  /* 只有甲那边断着（学校的网常这样）：甲靠读库看别人，别人 25 秒才写一次库，也不能一闪一闪 */
  for (const p of folks) p.live.destroy(); await run(2000); fresh();
  S.realtime = 'never'; const X = await enter('断着的', RX, EDGE - 40); S.realtime = 'ok'; const Y = await enter('通着的', RX, EDGE + 40); await run(9000);
  let blink = 0; await run(80000, () => { if (!X.map.has(Y.uid)) blink++; });
  ok(blink === 0, '只有自己断着：看别人不会每隔二十几秒消失一阵');
  for (const p of folks) p.live.destroy(); await run(2000);
  /* 服务器把一条频道关了：过一会儿自己重新开 */
  fresh(); const K = await enter('被关的', RX, EDGE - 40), L = await enter('看着的', RX, EDGE + 40); await run(2000);
  const ch = S.rooms['cz:town:T1'].subs.find((c) => c._key === K.uid); for (let i = 0; i < 9; i++) ch.track({ name: 'x', x: i, y: 0 });
  await run(1000); ok(S.kicks >= 1 && !subsOf(K).includes('town:T1'), '（摆场景：服务器把他站的那条频道关了）');
  await run(12000); ok(trackedIn(K).join() === 'town:T1' && far(L, K) < 1, '十来秒以后自己接回来，别人又看得见他');
  for (const p of folks) p.live.destroy(); await run(2000);
}

section('人走开、回来');
{
  fresh();
  const A = await enter('会走开的', RX, EDGE - 40, { idle: true }), B = await enter('乙', RX, EDGE + 40), O = await enter('老页面', RX + 20, EDGE - 60, { old: true }); await run(3000);
  A.page.doc.hidden = true; A.page.fire('visibilitychange'); await run(24000);
  ok(!B.map.has(A.uid) && !O.map.has(A.uid) && trackedIn(A).length === 0 && S.tables.cz_players.find((r) => r.uid === A.uid).scene === '', '切到别的标签页一会儿：边界两边的人都看不见他了，库里也写着不在');
  const sends = calls(A, 'send'); look(A); await run(40000); look(A);
  ok(calls(A, 'send') === sends && trackedIn(A).length === 0, '走开的时候 watch 照叫：什么也不发，也不会又冒出来');
  A.page.doc.hidden = false; A.page.fire('visibilitychange'); await run(1000);
  ok(B.map.get(A.uid)?.at === 'town:T1' && far(B, A) < 1 && O.map.has(A.uid), '回来：马上又看得见');
  A.page.doc.hidden = true; A.page.fire('visibilitychange'); await run(24000); go(A, RX, EDGE + 10); await run(5000);
  ok(trackedIn(A).length === 0 && !B.map.has(A.uid), '走开的时候过了边界（自动走路走过去的）：不会冒出来');
  A.page.fire('pointermove'); A.page.doc.hidden = false; A.page.fire('visibilitychange'); await run(1500);
  ok(trackedIn(A).join() === 'road:1' && B.map.get(A.uid)?.at === 'road:1', '回来时在新的地方');
  for (let i = 0; i < 12; i++) { A.page.doc.hidden = true; A.page.fire('visibilitychange'); await run(21000); A.page.doc.hidden = false; A.page.fire('visibilitychange'); await run(400); }
  await run(2000); ok(!S.kicks && trackedIn(A).join() === 'road:1', '来来回回切十几次标签页：不会被服务器关掉');
  A.P.leave(); await run(400);
  ok(subsOf(A).length === 0 && A.map.size === 0 && trackedIn(A).length === 0, 'leave()：自己站的、在听的全退了');
  A.P.watch(['plaza']); await run(300); ok(subsOf(A).length === 0, '哪儿也不在的时候 watch 不算数');
  A.P.move('town:T1', { name: 'x' }); await run(600); ok(trackedIn(A).join() === 'town:T1', '哪儿也不在的时候 move = join');
  A.P.join('town:T1', { name: 'x' }); await run(900); ok(trackedIn(A).join() === 'town:T1', '同一个地方马上再 join 一次：等旧的退干净再进，接得通');
  A.P.watch(['road:1', 'plaza', 'wild:T1', 'wild2:T1', 'wild3:T1', 'town:T2', 5, null, '', 'plaza']); await run(600);
  ok(subsOf(A).length === 5, '最多听四个别的地方');
  for (const k of ['town:T2', 'town:T3', 'wild:T2', 'wild:T3', 'road:2', 'road:3']) { A.P.watch([k]); await run(300); }
  ok(subsOf(A).length <= 5, '名单一直变：留着没退的也有个数（' + subsOf(A).length + ' 条）');
  for (const p of folks) p.live.destroy(); await run(2000);
  ok(Object.values(S.rooms).every((r) => r.subs.length === 0) && clock.timers.size === 0 && A.page.count() === 0, '关页面：什么也没剩下');
}

section('别人乱写的');
{
  fresh();
  const A = await enter('甲', RX, EDGE - 40), B = await enter('乙', RX, EDGE + 40); await run(3000);
  const evil = FakeCz.client(S, () => 'c0ffee00-0000-4000-8000-0000000fffff', { defer: lane() }).channel('cz:road:1', { config: { presence: { key: 'not-a-uuid' }, broadcast: { self: false } } });
  evil.subscribe(); await run(200); evil.track({ name: '<b>', x: 'a', k: 1 });
  for (const p of [null, 5, {}, { u: 5 }, { u: 'c0ffee00-0000-4000-8000-0000000eeeee', x: 1, y: 1 }, { u: A.uid, x: 1 }, { u: B.uid, x: 'NaN', y: {}, dir: '<x>', emote: 'emote_<i>', at: 'evil', heard: 9, seen: 9e15, polled: true, name: '<b>坏</b>', look: { hat: 9 } }]) evil.send({ type: 'broadcast', event: 'pos', payload: p });
  await run(400);
  const v = A.map.get(B.uid);
  ok(A.map.size === 1 && v && v.at === 'road:1' && v.name === '乙' && v.x === 0 && v.y === 0 && v.dir === 'down' && v.emote === '' && v.look.hat === -1, '不认得的人不理；at、名字、样子改不了；坐标洗过');
  await run(16000); ok(far(A, B) < 1, '本人下一次补报就改回来了');
  ok(Object.keys(v).sort().join() === 'anim,at,b,dir,emote,emoteAt,look,name,pet,run,s,shoe,w,x,y', '交出去的只有该有的那几样');
  evil.unsubscribe(); for (const p of folks) p.live.destroy(); await run(2000);
}

/* ================================================================== 条数 */
if (!QUICK) {
  section('每个人每分钟多少条（模拟，不是实测）：走六成时间，在镇、野外、路、广场之间来来去去');
  const line = [[98, -54], [69, -54], [67, -54], [40.5, -43], [40.5, -17], [40.5, 1], [34, 19]].map(([x, y]) => [x * T, y * T]);
  const cum = [0]; for (let i = 1; i < line.length; i++) cum.push(cum[i - 1] + Math.hypot(line[i][0] - line[i - 1][0], line[i][1] - line[i - 1][1]));
  const total = cum[cum.length - 1], point = (d) => { let i = 1; while (i < line.length - 1 && cum[i] < d) i++; const k = (d - cum[i - 1]) / (cum[i] - cum[i - 1]); return [line[i - 1][0] + (line[i][0] - line[i - 1][0]) * k, line[i - 1][1] + (line[i][1] - line[i - 1][1]) * k]; };
  const MIN = 5;
  const rows = [];
  for (const how of ['散着走', '全挤在边界两边一直走']) for (const n of how === '散着走' ? [1, 4, 10, 30] : [4, 10, 30]) for (const old of [true, false]) {
    fresh(); seed = 99;
    const wide = how === '散着走', ps = [], lo = wide ? 0 : cum[4] - 90, hi = wide ? total : cum[4] + 90;
    for (let i = 0; i < n; i++) { const d = lo + rnd() * (hi - lo), [x, y] = point(d); const p = await enter('人' + i, x, y, { old }); Object.assign(p, { d, to: d, rest: rnd() * 3000 }); ps.push(p); }
    await run(3000); S.meter = {}; S.calls.length = 0; let cross = 0, chans = 0, chanMax = 0, ticks = 0;
    const steps = Math.round(MIN * 60000 / 130);
    for (let s = 0; s < steps; s++) {
      for (const p of ps) {
        if (p.rest > 0) { p.rest -= 130; if (p.rest <= 0) p.to = lo + rnd() * (hi - lo); p.P.update(local(p)); continue; }
        const k = p.key; p.d += Math.sign(p.to - p.d) * Math.min(Math.abs(p.to - p.d), 103 * 0.13); const [x, y] = point(p.d); go(p, x, y); if (p.key !== k) cross++;
        if (Math.abs(p.to - p.d) < 0.5) p.rest = wide ? Math.abs(rnd()) * 12000 : 1;
      }
      if (s % 8 === 0) { for (const p of ps) { look(p); const c = subsOf(p).length; chans += c; chanMax = Math.max(chanMax, c); ticks++; } }
      await run(130);
    }
    const m = S.meter, sec = Object.values(m.sec || {}).sort((a, b) => a - b), psec = Object.values(m.psec || {}), avg5 = []; const t0 = Math.floor(clock.now / 1000) - MIN * 60;
    for (let t = t0; t < t0 + MIN * 60 - 5; t += 5) { let a = 0; for (let i = 0; i < 5; i++) a += (m.sec || {})[t + i] || 0; avg5.push(a / 5); }
    const f = (v) => (v / n / MIN).toFixed(v / n / MIN < 10 ? 1 : 0), db = S.calls.filter((c) => c.table === 'cz_players').length;
    rows.push({ how, n, ver: old ? '从前' : '现在', 过界: f(cross), 平均频道: (chans / ticks).toFixed(1), 最多频道: chanMax, 进频道: f(m.joins || 0), 发: f(S.calls.filter((c) => c.op === 'send').length), 广播条数: f(m.bcast || 0), 在场条数: f(m.pres || 0), 合计: f(m.msgs || 0), 全体每秒: (m.msgs / MIN / 60).toFixed(1), 最忙5秒: Math.max(...avg5).toFixed(0), 在场每秒最多: Math.max(0, ...psec), 读写库: f(db), 被关: S.kicks || 0, 二百万够几人时: (2e6 / (m.msgs / n / MIN * 60)).toFixed(0) });
    for (const p of ps) p.live.destroy(); await run(3000);
    if (clock.timers.size) ok(false, '统计 ' + how + n + '：还有定时器 ' + clock.timers.size);
  }
  console.table(rows);
  ok(rows.every((r) => r.ver === '从前' || r.被关 === 0), '哪一种走法都没有被服务器关过频道');
  ok(rows.every((r) => r.最多频道 <= 8), '每个人最多 ' + Math.max(...rows.map((r) => r.最多频道)) + ' 条在场频道（免费档一个连接最多 100 条）');
}
console.log('\n' + pass + ' 项通过，' + fail + ' 项没过');
process.exitCode = fail ? 1 : 0;
