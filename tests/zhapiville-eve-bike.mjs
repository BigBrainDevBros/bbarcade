#!/usr/bin/env node
/* 《扎啤小镇》自行车的测试：前半是规则、旧存档、坏数据、十分钟回家和联机报的那一小截；后半把真的镇子在 jsdom 里开起来骑（要 jsdom 和 @napi-rs/canvas）。
   假的钟、假后台和“开一页进镇”的架子和 tests/zhapiville-shoes.mjs、zhapiville-shoes-town.mjs 是同一套写法（那边改了，这边照着改）；假数据库在 tests/fake-cz-db.js。
   后半不真的画画面（显卡那一层换成空的），上车下车、碰撞、按键、界面、别人的平滑都是真的代码；好不好看要开真浏览器。

   用法：node tests/zhapiville-eve-bike.mjs <游戏文件夹或者拼好的网站文件夹> [装了 jsdom 和 @napi-rs/canvas 的 node_modules]
   不给第二个参数就只测前半。 */
import fs from 'node:fs';
import path from 'node:path';
import { createRequire, registerHooks } from 'node:module';
import { pathToFileURL, fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
if (!process.argv[2]) { console.error('用法：node tests/zhapiville-eve-bike.mjs <游戏文件夹> [node_modules]'); process.exit(2); }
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
/** 关掉这一页，（可选）改一改存档，同一个账号同一台设备再进来 */
async function reboot(p, change, more = {}) {
  p.b.destroy();
  if (change) { const s = p.storage.json('town.save.v1'); change(s); p.storage.setItem('town.save.v1', JSON.stringify(s)); }
  return enter({ ...p.opts, ...more, uid: p.uid, storage: p.storage });
}
const code = (r) => (r && r.ok ? 'ok' : (r && r.error && r.error.code) || '?');
/* ================================================================== 规则 */
const D = await mod('data/bike.js'), atlas = await mod('world/atlas.js');
const { BIKE, bikeSpot, bikeTag, parked, tagOf } = D, MIN = 60000;
section('规则：每人一辆，停在哪儿、什么时候回家');
{
  const st = rules.newState({ uid: 'u1', name: '甲', town: 'T1', slot: 0, now: clock.now }), t0 = clock.now;
  ok(st.bike === null && rules.bikeView(st, t0) === null, '新玩家：车在自己家');
  const best = Math.max(...Object.values(C.SHOES).map((s) => s.run)); ok(BIKE.ride > best && BIKE.ride < best * 1.25, `骑车 ×${BIKE.ride}，比最好的鞋 ×${best} 快一点`);
  const before = JSON.stringify(st), r = rules.apply(st, { type: 'bike_park', at: 'road:1', x: 640, y: 120, f: 1 }, t0);
  ok(r.ok && JSON.stringify(st) === before && JSON.stringify(r.state.bike) === JSON.stringify({ at: 'road:1', x: 640, y: 120, f: 1, t: t0 }), '停在大路上：记下地方、坐标、车头和时间，原来那份存档不动');
  const strip = (s) => { const { bike, ...o } = s; return JSON.stringify(o); }; ok(strip(r.state) === strip(st), '别的一样没动：不花体力，不给东西');
  ok(rules.bikeView(r.state, t0 + 10 * MIN - 1) && rules.bikeView(r.state, t0 + 10 * MIN) === null, '满十分钟整就回家，差一毫秒都还在');
  ok(rules.normalize(r.state).bike.x === 640 && rules.bikeView(rules.normalize(JSON.parse(JSON.stringify(r.state))), t0 + 99 * MIN) === null, '关着页面过了十分钟：进来时车已经在家');
  ok(rules.bikeView({ bike: { ...r.state.bike, t: t0 + 99 * MIN } }, t0) === null, '电脑的钟调过、时间在老后头：当在家，不会永远回不来');
  const b = rules.apply(r.state, { type: 'bike_park', at: 'road:1', x: 640, y: 120, f: 1 }, t0 + 9 * MIN); ok(rules.bikeView(b.state, t0 + 15 * MIN), '在旁边又记了一次：从那时重新算十分钟');
  ok(rules.apply(b.state, { type: 'bike_ride' }, t0).state.bike === null, '骑上：存档里算在家（刷新以后人在家门口，车也在）');
  for (const [what, a] of [['没有这个地方', { at: 'moon', x: 1, y: 1 }], ['屋里', { at: 'home:u1', x: 1, y: 1 }], ['出了边', { at: 'plaza', x: 801, y: 5 }], ['负的', { at: 'plaza', x: -1, y: 5 }], ['半个像素', { at: 'plaza', x: 1.5, y: 5 }], ['头一段路没那么长', { at: 'road:1', x: 5, y: 300 }], ['什么都没给', {}]]) {
    const q = rules.apply(st, { type: 'bike_park', ...a }, t0); ok(!q.ok && q.error.code === 'bad_bike', '停不了：' + what);
  }
  ok(rules.apply(st, { type: 'bike_park', at: 'road:3', x: 5, y: 300 }, t0).ok, '镇和镇之间那段长路停得下');
  const bads = [undefined, 0, 'x', [], {}, { at: 'town:T1' }, { at: 'town:T1', x: 'a', y: 2, t: 5 }, { at: 'town:T1', x: 5, y: 5 }, { at: 'town:T1', x: 5, y: 5, t: NaN }, { at: 'town:T0', x: 5, y: 5, t: 5 }, { at: '__proto__', x: 5, y: 5, t: 5 }, { at: 'wild3:T1', x: 99999, y: 5, t: 5 }];
  ok(bads.every((x) => rules.normalize({ ...JSON.parse(JSON.stringify(st)), bike: x }).bike === null), `存档里 ${bads.length} 种坏数据：都当车在家，不报错`);
  const old = JSON.parse(JSON.stringify(st)); delete old.bike; ok(rules.normalize(old).bike === null && rules.bikeView(old, t0) === null && rules.apply(old, { type: 'bike_park', at: 'plaza', x: 9, y: 9 }, t0).ok, '以前的存档没有这一栏：车在家，马上能用');
}
section('地方的大小和画面那边对得上');
{
  ok(Object.keys(atlas.SIZE).every((k) => String(atlas.SIZE[k]) === String(D.BIKE_LAND[k])), '广场、镇、三片野外一样大');
  ok([1, 2, 3, 4, 9].every((n) => { const p = atlas.place('road:' + n); return bikeSpot(p.key, p.w * 16, p.h * 16) && !bikeSpot(p.key, 0, p.h * 16 + 1); }), '每一段路一样长');
}
section('联机：别人看得见我骑车、停在哪儿');
{
  ok(['', 'r0', 'r9', 'plaza,1,2,0', 'road:12,3,4,1', 'wild2:T1234,5,6,0'].every((s) => bikeTag(s) === s), '像样的都放行');
  ok([null, 5, {}, 'r', 'r10', 'rx', 'plaza,1,2', 'plaza,1,2,3', 'moon,1,2,0', 'plaza,9999,2,0', 'plaza,-1,2,0', 'town:T1,1,2,0<b>', 'x'.repeat(99)].every((s) => bikeTag(s) === ''), '乱写的都当在家');
  ok(tagOf(parked('town:T3,400,300,1')) === 'town:T3,400,300,1' && tagOf(null) === '', '写出去再读回来一样');
  const A = await enter({ name: '骑车的' }), B = await enter({ name: '看着的' });
  let seen = new Map(); B.b.presence.onPeers((m) => { seen = m; });
  A.b.presence.update({ x: 10, y: 20, dir: 'right' });
  A.b.presence.join('town:T1', { name: '骑车的', look: A.st.look }); B.b.presence.join('town:T1', { name: '看着的', look: B.st.look }); await run(500);
  const say = async (o) => { A.b.presence.update({ x: 60, y: 20, dir: 'right', anim: 'idle', ...o }); await run(600); return seen.get(A.uid); };
  let v = await say({ b: 'r3', run: 1 }); ok(v && v.b === 'r3' && v.x === 60, '骑着');
  v = await say({ b: 'r4', pet: 'cat:1', shoe: 2 }); ok(v.b === 'r4' && v.pet === 'cat:1' && v.shoe === 2, '站着不动按铃也报得出去；小动物、鞋互不顶掉');
  v = await say({ b: 'town:T1,300,400,0' }); ok(v.b === 'town:T1,300,400,0', '停在哪儿');
  v = await say({ b: 'moon,1,2,0' }); ok(v.b === '', '乱报的当在家');
  v = await say({}); ok(v.b === '' && v.x === 60, '老页面不报这一样：照常看见他走，车在他家');
  let r = await A.b.act({ type: 'bike_park', at: 'plaza', x: 100, y: 200, f: 0 }); await run(3000); const again = await reboot(A); ok(r.ok && again.st.bike && again.st.bike.at === 'plaza' && again.st.bike.x === 100, '停好以后刷新：还在原地'); again.b.destroy(); B.b.destroy();
}
useClock(Real);
if (process.argv[3]) await town(path.resolve(process.argv[3])); else console.log('（没给 node_modules，后半“在镇里骑”没测）');
ok(unhandled.length === 0, '没有没人接的出错' + (unhandled.length ? '：' + unhandled.map((e) => (e && e.stack) || e).join(' | ') : ''));
ok(clock.errors.length === 0, '定时器里没有抛出来的错' + (clock.errors.length ? '：' + clock.errors.map((e) => (e && e.message) || e).join(' | ') : ''));
console.log(`\n${pass} 项通过，${fail} 项没过`);
process.exit(fail ? 1 : 0);

/* ================================================================== 把镇子开起来 */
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

  /* ---- 进镇 ---- */
  const save = mkSave('跑步的', { crafts: ['wood'], trial: null, coins: 5000, inv: { kit2: 1, kit3: 1, wood: 40, fiber: 40 } });
  const { createGame } = await import(pathToFileURL(path.join(GAME, 'src', 'game.js')).href), { createWorld } = await import(pathToFileURL(path.join(GAME, 'src', 'world', 'index.js')).href), { initUI } = await import(pathToFileURL(path.join(GAME, 'src', 'ui', 'index.js')).href);
  const game = await createGame({ mode: 'local', storage: device({ 'town.save.v1': JSON.stringify(save) }) });
  let peersIn = null; const sent = []; const P = game.backend.presence, upd = P.update.bind(P); P.onPeers = (fn) => { peersIn = fn; return () => {}; }; P.update = (x) => { sent.push({ t: T, ...x }); return upd(x); };
  let w = null; createWorld(game, { canvas: doc.getElementById('game'), scene: 'town' }).then((x) => { w = x; }, (e) => { problems.push(e.stack); w = false; });
  for (let i = 0; i < 400 && w === null; i++) { await flush(); await go(16); }
  if (!w) { ok(false, '镇子开不起来：' + problems.join(' | ')); return; }
  game.world = w; game.ui = initUI(game); w.start(); game.emit('ready'); const boot = doc.getElementById('boot'); if (boot) boot.remove();
  await go(1500); if (game.ui.isOpen()) game.ui.close(); await go(400);
  const me = w.player, cur = () => w.scenes[w.scene], blocked = (x, y) => cur().blocked(x - 4, y - 4, x + 4, y);
  const wear = (id) => { const s = game.state; for (const k of Object.keys(C.SHOES)) delete s.inv[k]; if (id) s.inv[id] = 1; game.emit('state', s); };
  const put = (x, y) => { up(); me.x = x; me.y = y; };
  /* 找一条空的横路：往右 len 像素都没东西挡 */
  const lane = (len, sc = cur()) => { for (let y = 40; y < sc.pxH - 20; y += 4) for (let x = 40; x < sc.pxW - len - 40; x += 8) { let k = 0; while (k <= len && !blocked(x + k, y)) k += 4; if (k > len) return { x, y }; x += k; } return null; };
  const road = lane(420);

  const bike = w.bike, st = () => game.state, plotOf = () => cur().map.plots[st().slot], tap = async (c, ms = 60) => { key(c); await go(40); key(c, false); await go(ms); };
  const last = () => sent[sent.length - 1], near = (v, want, tol) => Math.abs(v - want) <= want * tol, spot = () => { const m = bike.debug().mine; return m && { x: m.x, y: m.y, home: m.home }; };
  const toHome = async () => { if (bike.on()) { await tap('KeyE', 300); } w.goto('town'); await go(500); if (st().bike) { await game.act({ type: 'bike_ride' }); await go(100); } const h = spot(); put(h.x - 8, h.y + 3); me.dir = 'right'; await go(60); };
  const getOn = async () => { await toHome(); await tap('KeyE', 400); return bike.on(); };

  section('在镇里：骑上、下来');
  await toHome(); const p0 = plotOf(), h0 = spot();
  ok(bike.debug().ok && h0.home && h0.x === p0.ox * 16 + 112 && h0.y === p0.oy * 16 + 73, '车停在自家灶台左边');
  { const c = cur(), sp = c.map.spots.filter((s) => s.slot === st().slot), d = (k) => Math.hypot(h0.x - sp.find((s) => s.kind === k).x, h0.y - sp.find((s) => s.kind === k).y);
    ok(d('door') > 24 && d('stove') > 20 && d('mailbox') > 60 && d('nest') > 60, '离门、灶台、信箱、窝都有一截'); ok(!blocked(h0.x, h0.y), '停着的车不挡路');
    put(p0.door.x, p0.door.y + 2); me.dir = 'up'; await go(60); ok(w.target && w.target.type === 'spot' && w.target.spot.kind === 'door', '站在门口对着的是门'); const sv = sp.find((s) => s.kind === 'stove'); put(sv.x, sv.y + 4); me.dir = 'up'; await go(60); ok(w.target && w.target.spot && w.target.spot.kind === 'stove', '站在灶台前对着的是灶台'); }
  await toHome(); ok(w.target && w.target.type === 'bike' && w.hint().text === '骑车', '走到旁边：提示“骑车”'); key('KeyE'); await go(40); key('KeyE', false); await go(400);
  ok(bike.on() && st().bike === null && last().b[0] === 'r' && last().run === 1, '按 E 骑上，也报给别人了'); ok(/下车/.test(w.hint().text), '提示怎么下车');
  await tap('KeyE', 300); ok(!bike.on() && st().bike === null && spot().home && !game.ui.isOpen(), '还没走开再按一次：下车停回家里，没有顺手打开灶台');
  await getOn(); game.sfx.play = ((f) => (n) => { rang.push(n); return f(n); })(game.sfx.play); const rang = []; const r0 = last().b; await tap('KeyR', 200); ok(rang.includes('bikebell') && last().b !== r0 && last().b[0] === 'r', '按 R 响铃，那个数换一个，别人就知道了');

  section('在镇里：快慢、碰撞、转弯');
  const speed = async (keys, dt = 16) => { put(road.x, road.y); for (const k of keys) key(k); await go(600, dt); put(road.x, road.y); for (const k of keys) key(k); const x0 = me.x, a = T; await go(1000, dt); const v = Math.abs(me.x - x0) / ((T - a) / 1000); up(); await go(200); return v; };
  let v = await speed(['KeyD']); ok(near(v, C.MOVE.walk * BIKE.ride, 0.03), `骑车 ${v.toFixed(0)} 像素/秒（走路 ${C.MOVE.walk}，金翅靴 ${C.MOVE.walk * 2}）`);
  v = await speed(['KeyD', 'ShiftLeft']); ok(near(v, C.MOVE.walk * BIKE.ride, 0.03), '按着 Shift 也是这么快'); v = await speed(['KeyD'], 50); ok(near(v, C.MOVE.walk * BIKE.ride, 0.06), '一秒 20 帧也一样快');
  let hits = 0, runs = 0; const DIR = [['KeyD'], ['KeyA'], ['KeyW'], ['KeyS'], ['KeyD', 'KeyW'], ['KeyA', 'KeyS']];
  for (const name of ['town', 'wild', 'plaza']) { w.goto(name); await go(400); const sc = cur();
    for (let i = 0; i < 40; i++) { let x = 20 + ((i * 0.618034) % 1) * (sc.pxW - 40), y = 20 + ((i * 0.754877) % 1) * (sc.pxH - 40), k = 0; while (blocked(x, y) && k++ < 60) { x = (x + 37) % sc.pxW; y = (y + 23) % sc.pxH; } if (blocked(x, y)) continue;
      put(x, y); if (!bike.on()) { await game.act({ type: 'bike_park', at: w.place, x: Math.round(x), y: Math.round(y), f: 0 }); await go(30); bike.mount(); await go(300); put(x, y); } runs++; for (const c of DIR[i % 6]) key(c); await go(500, 50, () => { if (cur().blocked(me.x - 4, me.y - 4, me.x + 4, me.y)) hits++; return hits > 0; }); up(); if (w.scene !== name) { w.goto(name); await go(400); } } }
  ok(runs > 80 && hits === 0, `三个地方骑着乱冲 ${runs} 段：不能过的地方一样过不去`);
  await getOn(); put(road.x + 100, road.y); key('KeyD'); await go(200); key('KeyD', false); key('KeyA'); await go(17); const mid = me.ride.dir; await go(120); ok(mid === 'down' && me.ride.dir === 'left', '掉头：先转过正面'); up();

  section('在镇里：骑着干别的');
  await getOn(); put(road.x, road.y); key('KeyD'); await go(700); up(); await go(200); await tap('KeyE', 300); let b = st().bike;
  ok(!bike.on() && b && b.at === 'town:T1' && Math.hypot(b.x - me.x, b.y - me.y) < 24 && last().b === tagOf(b), '路上按 E：下车，车停在脚边，也报给别人了'); const o = game.world.bike.where(); ok(o && !o.home && o.x === b.x, '地图上标在那儿');
  me.dir = 'up'; await go(60); if (!w.target || w.target.type !== 'bike') { put(b.x - 6, b.y + 4); await go(60); } await tap('KeyE', 400); ok(bike.on() && st().bike === null, '再按一次又骑上');
  const tram = cur().map.spots.find((s) => s.kind === 'tram'); put(tram.x + 60, tram.y + 8); key('KeyA'); await go(260); up(); me.dir = 'left'; put(tram.x + 12, tram.y + 6); await go(300); ok(w.hint() && w.hint().text === '电车站', '骑到电车站：提示照常'); await tap('KeyE', 300);
  ok(!bike.on() && st().bike && game.ui.isOpen(), '按 E：下了车，直接打开电车'); game.ui.close(); await go(300); b = { ...st().bike }; w.travel({ to: 'plaza' }); await go(6000); ok(w.scene === 'plaza' && st().bike.at === 'town:T1' && st().bike.x === b.x, '坐电车走了：车留在原地');
  await getOn(); const f0 = plotOf().farm, cell = { x: f0.x * 16 + 24, y: f0.y * 16 + 24 }; put(cell.x - 14, cell.y + 3); await go(60); game.setTool ? game.setTool('hoe') : (game.tool = 'hoe'); me.dir = 'right'; await go(60); const tilled = () => Object.values(st().plot.cells).filter((c) => c.tilled).length, n0 = tilled();
  await tap('KeyE', 300); ok(!bike.on() && tilled() === n0 && spot().home, '在自家地里按 E：先下车，不会误锄一下；车停回车位'); await tap('KeyE', 500); ok(tilled() === n0 + 1, '再按 E 才锄地');
  await getOn(); put(road.x, road.y); w.goto('home'); await go(700); ok(w.scene === 'home' && !bike.on() && me.ride === null, '进屋：人进去，车不进去'); await tap('KeyR'); w.goto('town'); await go(500); ok(st().bike && Math.abs(st().bike.x - road.x) < 24, '出来还在原地');
  { const other = plotOf().slot === 1 ? 2 : 1, q = cur().map.plots[other]; await getOn(); put(q.farm.x * 16 + 40, q.farm.y * 16 + 40); await go(60); await tap('KeyE', 400); const k = st().bike; ok(k && k.y > q.oy * 16 + 196, '在别人家地里下车：车推到人家门口外头，不压菜'); }
  await getOn(); put(road.x, road.y); await go(100);

  section('在镇里：十分钟回家');
  await tap('KeyE', 300); b = { ...st().bike }; w.goto('plaza'); await go(2000); const left = st().bike.t; ok(left >= b.t, '人走开的那一刻起算'); await go(8 * MIN, 1000); ok(rules.bikeView(st(), T) !== null, '八分钟：还在'); await go(2 * MIN + 1000, 1000); ok(rules.bikeView(st(), T) === null && w.bike.where().home && last().b === '', '满十分钟：回家了，地图上也在家'); w.goto('town'); await go(500); ok(spot().home, '回镇上一看，车在灶台边');
  await getOn(); put(road.x, road.y); await go(100); await tap('KeyE', 300); await go(14 * MIN, 1000); ok(st().bike && rules.bikeView(st(), T), '一直站在车旁边十四分钟：车不走');

  section('联机：别人骑车顺不顺，谁都骑不走别人的车');
  await toHome(); const uid = 'c0ffee22-0000-4000-8000-000000000001', base = { name: '阿满', look: { skin: 1, hat: 0 }, dir: 'right', anim: 'idle', emote: '', emoteAt: 0, shoe: 0, run: 1, pet: 'cat:1' };
  for (const [what, gaps] of [['一秒报四次', [250]], ['人多，一秒一次', [1000]], ['网络忽快忽慢', [250, 600, 250, 900, 300]]]) {
    const vv = C.MOVE.walk * BIKE.ride; peersIn(new Map()); put(road.x + 200, road.y + 40); await go(50); const start = T, real = () => road.x + (vv * (T - start)) / 1000; let next = T, i = 0, worst = 0, jumpMax = 0, stops = 0, prev = null, n = 0;
    await go(5000, 16, () => { if (T >= next) { peersIn(new Map([[uid, { ...base, b: 'r1', x: Math.round(real()), y: Math.round(road.y) }]])); next = T + gaps[i++ % gaps.length]; } const a = w.peers.get(uid).actor; if (T - start > 2000) { worst = Math.max(worst, Math.abs(real() - a.x)); if (prev !== null) { jumpMax = Math.max(jumpMax, Math.abs(a.x - prev)); n++; if (!a.ride || a.ride.still > 0.1) stops++; } } prev = a.x; return false; });
    ok(jumpMax <= 340 * 0.017 && stops / n < 0.05 && worst < vv * (Math.max(...gaps) / 1000 + 0.35) + 12, `${what}：最多落后 ${worst.toFixed(0)} 像素，一帧最多挪 ${jumpMax.toFixed(1)}，轮子停了 ${((stops / n) * 100).toFixed(0)}% 的时候`);
  }
  rang.length = 0; const say = async (o) => { peersIn(new Map([[uid, { ...base, x: Math.round(road.x + 150), y: Math.round(road.y), ...o }]])); await go(100); }; await say({ b: 'r1' }); await say({ b: 'r1' }); const quiet = rang.includes('bikebell'); await say({ b: 'r2' }); ok(!quiet && rang.includes('bikebell'), '他按铃，我听得到（只响一声）');
  const hx = Math.round(road.x + 160), hy = Math.round(road.y); await say({ b: `town:T1,${hx},${hy},0` }); ok(w.peers.get(uid).actor.ride === null && bike.debug().last.get(uid).tag.startsWith('town:T1'), '他下车：人站着，车停在那儿'); put(hx - 8, hy + 3); me.dir = 'right'; peersIn(new Map([[uid, { ...base, x: 40, y: 40, b: `town:T1,${hx},${hy},0` }]])); await go(100); await tap('KeyE', 300); ok(!bike.on() && !(w.target && w.target.type === 'bike'), '站在别人的车旁边按 E：骑不走');
  peersIn(new Map()); await go(200); ok(bike.debug().last.get(uid).tag.startsWith('town:T1'), '他走远了，车还停在那儿'); for (const bad of ['r1', '<b>', 5, null, 'moon,1,2,0', {}]) await say({ b: bad }); ok(!bike.debug().broken, '乱报的不会弄坏');

  section('小地图、怎么玩');
  await go(3000); game.ui.open('map'); await go(500); ok(!!doc.querySelector('.tn-mp-bike'), '大地图上有自己的小车'); game.ui.close(); await go(200); await getOn(); game.ui.open('map'); await go(500); ok(!doc.querySelector('.tn-mp-bike'), '正骑着就不标'); game.ui.close(); await go(200);
  game.ui.open('help', { page: 'bike' }); await go(300); ok(/自行车/.test(doc.body.textContent) && doc.querySelectorAll('.tn-v-pstep').length === 4, '怎么玩里有一页自行车'); game.ui.close(); await go(200);
  ok(!bike.debug().broken, '从头到尾没有出错关掉'); ok(problems.length === 0, '控制台没有报错' + (problems.length ? '：' + problems.slice(0, 4).join(' | ') : ''));
}
