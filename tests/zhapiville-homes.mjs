#!/usr/bin/env node
/* 《扎啤小镇》家里的测试：屋子做大了，小动物住进屋里。
   前半是规则：老存档（刚注册、玩了几分钟、二十几天、体力用光）和一份顶格的（满级、屋里摆满 40 件、小动物全收齐），打开以后家具和小动物一样不少、一格不挪；
   新地方能摆、宠物角和壁炉那儿摆不了；喂饭一天一次；退回上线着的那一版也打得开。
   后半把真的镇子在 jsdom 里开起来：门口没有窝也没有小动物，它们都在屋里；摆、收、挪床、摸、喂；去别人家看不见人家的小动物；没拿到钥匙的，蛋还在门口。
   “假的浏览器”那一段和 tests/zhapiville-pet.mjs 是同一套写法（那边改了，这边照着改）。不真的画画面，好不好看要开真浏览器看。

   用法：node tests/zhapiville-homes.mjs <游戏文件夹或者拼好的网站文件夹> [装了 jsdom 和 @napi-rs/canvas 的 node_modules]
   不给第二个参数就只测前半。 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { createRequire, registerHooks } from 'node:module';
import { pathToFileURL, fileURLToPath } from 'node:url';

if (!process.argv[2]) { console.error('用法：node tests/zhapiville-homes.mjs <游戏文件夹> [node_modules]'); process.exit(2); }
let GAME = path.resolve(process.argv[2]);
if (!fs.existsSync(path.join(GAME, 'src', 'world', 'petroom.js')) && fs.existsSync(path.join(GAME, 'zhapiville', 'src', 'world', 'petroom.js'))) GAME = path.join(GAME, 'zhapiville');
if (!fs.existsSync(path.join(GAME, 'src', 'world', 'petroom.js'))) { console.error('这个文件夹里没有 src/world/petroom.js（要有大房子那一版的《扎啤小镇》）：' + GAME); process.exit(2); }
const SELF = path.dirname(fileURLToPath(import.meta.url)), LIVE = '37f20da';      /* 大房子以前上线着的那一版 */
const mod = (p) => import(pathToFileURL(path.join(GAME, 'src', p)).href);
const rules = await mod('rules/index.js'), C = rules.CONTENT, { HOME, FURNITURE, PETS, ITEMS } = C;
const SAVES = JSON.parse(fs.readFileSync(path.join(SELF, 'zhapiville-oldsaves.json'), 'utf8')), copy = (v) => JSON.parse(JSON.stringify(v)), J = JSON.stringify;

let pass = 0, fail = 0;
const ok = (cond, what) => { if (cond) { pass++; console.log('  ✓ ' + what); } else { fail++; console.log('  ✗ ' + what); } };
const section = (t) => console.log(t);
const unhandled = [];
process.on('unhandledRejection', (e) => { unhandled.push(e); });
const DAY = 86400000, NOW = SAVES.old.now + 20 * 3600e3;
const act = (st, a, now = NOW) => { const r = rules.apply(st, a, now); return { ok: !!r.ok, state: r.state || st, events: r.events || [], code: r.ok ? 'ok' : (r.error && r.error.code) || '?' }; };
const cellsOf = (it) => { const f = FURNITURE[it.id], l = []; for (let y = 0; y < f.h; y++) for (let x = 0; x < f.w; x++) l.push((it.x + x) + ',' + (it.y + y)); return l; };
const hits = (a, b) => cellsOf(a).some((c) => cellsOf(b).includes(c));

/* 顶格的老存档：旧房子 9×6，能摆的地方全摆上，摆到 40 件（那时候的上限）；小动物每种每色都有；包里什么都有一堆 */
const heavy = () => {
  const s = copy(SAVES.old.st), items = [{ id: 'f_bed', x: 0, y: 1 }, { id: 'f_wardrobe', x: 8, y: 1 }, { id: 'f_train', x: 0, y: 4 }, { id: 'f_snowglobe', x: 8, y: 5 }, { id: 'f_rug', x: 3, y: 2 }, { id: 'f_rug', x: 7, y: 3 }];
  for (let x = 0; x < 9; x++) items.push({ id: x === 2 || x === 6 ? 'f_curtain' : 'f_painting', x, y: 0 });
  const small = ['f_chair', 'f_shelf', 'f_lamp', 'f_plant', 'f_clock', 'f_cushion', 'f_trophy'];
  for (let y = 1; y < 6; y++) for (let x = 0; x < 9 && items.length < 40; x++) { const it = { id: small[(x + y) % 7], x, y }; if ((x === 4 && y >= 2) || items.some((o) => !FURNITURE[o.id].flat && !FURNITURE[o.id].wall && hits(o, it))) continue; items.push(it); }
  s.home = { items }; s.xp = 5e7; for (const id of Object.keys(ITEMS)) s.inv[id] = 99;
  const day = rules.dayIndex(NOW), own = []; for (const id of Object.keys(PETS)) for (let c = 0; c < 3; c++) own.push({ id, c, day: day - 3 });
  s.pet = { egg: { kind: 'gold', warm: 3, need: 12 }, next: ['star'], own, out: 2, patDay: day - 1, giftDay: day - 1, hatchDay: day - 1, bank: 0 };
  return s;
};
const ALL = { ...Object.fromEntries(Object.entries(SAVES).map(([k, v]) => [k, { note: v.note, st: v.st }])), heavy: { note: '顶格的：满级、摆满、小动物收齐', st: heavy() } };

/* ================================================================== 规则 */
section('屋子');
{
  ok(HOME.w * HOME.h >= 9 * 6 * 2.5 && HOME.w >= 9 && HOME.h >= 6, `地板 ${HOME.w}×${HOME.h}，是以前的 ${(HOME.w * HOME.h / 54).toFixed(1)} 倍`);
  const bad = []; for (let y = 1; y < 6; y++) for (let x = 0; x < 9; x++) if (rules.placeError([], 'f_chair', x, y)) bad.push(x + ',' + y); for (let x = 0; x < 9; x++) if (rules.placeError([], 'f_painting', x, 0)) bad.push('墙' + x);
  ok(!bad.length, '以前能摆东西的每一格，现在都还能摆 ' + bad);
}
let O = null;
try { const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'zv-live-')); execFileSync('tar', ['-x', '-C', dir, '--strip-components=2'], { input: execFileSync('git', ['archive', LIVE, 'games/zhapiville/src/rules', 'games/zhapiville/src/data'], { cwd: path.dirname(SELF), maxBuffer: 1 << 26, stdio: ['ignore', 'pipe', 'ignore'] }) }); O = await import(pathToFileURL(path.join(dir, 'src/rules/index.js')).href); } catch (e) { console.log('  （取不到 ' + LIVE + ' 的规则，“退回去”那几项这回没测）'); }
for (const { note, st } of Object.values(ALL)) {
  section(note + '（家具 ' + st.home.items.length + ' 件，小动物 ' + ((st.pet && st.pet.own) || []).length + ' 只）');
  let s = rules.normalize(copy(st)); ok(s && J(s.home.items) === J(st.home.items), '家具一件不少，都在原来的位置');
  if (st.pet) ok(J(s.pet.own) === J(st.pet.own) && s.pet.out === st.pet.out && J(s.pet.egg) === J(st.pet.egg) && J(s.pet.next) === J(st.pet.next), '小动物一只不少，带着哪只、窝里的蛋、排着队的蛋都一样'); else ok(!!s.pet && !!s.pet.egg, '窝里有一颗蛋');
  ok(J(rules.normalize(copy(s))) === J(copy(s)), '存回去再读一遍，一个字不差');
  /* 一件一件收回背包，再一件一件摆到新地方 */
  const had = {}; for (const it of s.home.items) had[it.id] = (had[it.id] || 0) + 1; const inv0 = { ...s.inv }; let taken = 0, stuck = 0;
  for (let i = s.home.items.length - 1; i >= 0; i--) { if (FURNITURE[s.home.items[i].id].fixed) { stuck++; continue; } const r = act(s, { type: 'home_take', i }); if (r.ok) { s = r.state; taken++; } }
  ok(taken + stuck === st.home.items.length && Object.keys(had).every((id) => FURNITURE[id].fixed || (s.inv[id] || 0) === (inv0[id] || 0) + had[id]), `收得回来的 ${taken} 件都进了背包，床和衣柜留着`);
  let put = 0; for (const id of Object.keys(had)) if (!FURNITURE[id].fixed) for (let n = had[id]; n--;) { const f = FURNITURE[id]; let done = false; for (let y = f.wall ? 0 : HOME.h - f.h; y >= (f.wall ? 0 : 1) && !done; y--) for (let x = HOME.w - f.w; x >= 0 && !done; x--) if (!rules.placeError(s.home.items, id, x, y)) { const r = act(s, { type: 'home_place', id, x, y }); if (r.ok) { s = r.state; done = true; put++; } } }
  ok(put === taken, '挪到屋里别的地方，全摆得下');
  const far = s.home.items.filter((i) => i.x >= 9 || i.y >= 6).length;
  if (O) { const b = O.normalize(copy(s)); ok(!!b && J(b.home.items) === J(s.home.items) && J(b.pet.own) === J(s.pet.own), `万一退回上线着的那一版：打得开，家具（有 ${far} 件摆在新地方）和小动物都还在`); }
}
section('摆东西');
{
  let s = rules.normalize(heavy()); s.home.items = []; const E = (id, x, y) => rules.placeError(s.home.items, id, x, y), k = HOME.keep;
  ok(E('f_chair', k.x, k.y) === 'pet_corner' && E('f_table', k.x - 1, k.y) === 'pet_corner' && !E('f_chair', k.x - 1, k.y), '宠物角留给小动物，边上能摆');
  ok(HOME.nohang.every((x) => E('f_painting', x, 0) === 'bad_spot_home') && !E('f_painting', 16, 0), '柱子、壁炉那儿挂不了画，别的墙上能挂');
  ok(E('f_chair', HOME.door.x, HOME.door.y) === 'bad_spot_home' && E('f_chair', HOME.w, 3) === 'bad_spot_home' && E('f_chair', 3, HOME.h) === 'bad_spot_home' && E('f_chair', 3, 0) === 'bad_spot_home', '挡门、摆到外头、摆到墙上都不行');
  let n = 0; for (let y = 1; y < HOME.h; y++) for (let x = 0; x < HOME.w; x++) { const r = act(s, { type: 'home_place', id: 'f_chair', x, y }); if (r.ok) { s = r.state; n++; } }
  ok(n === 60 && act(s, { type: 'home_place', id: 'f_rug', x: 0, y: 1 }).code === 'home_full', '最多摆 60 件（以前 40）'); ok(Buffer.byteLength(J(s.home)) < 8000, '摆满了，存进库里也不超长（' + Buffer.byteLength(J(s.home)) + ' 字节，上限 8000）');
}
section('喂小动物');
{
  const s = rules.normalize(heavy()), c0 = s.coins, x0 = s.xp, r = act(s, { type: 'pet_feed' }), e = r.events.find((v) => v.type === 'pet_feed'), it = e && ITEMS[e.id];
  ok(r.ok && it && r.state.inv[e.id] === 98 && Object.keys(ITEMS).every((id) => id === e.id || r.state.inv[id] === s.inv[id]), '喂了一样最不值钱的吃的（' + (it && it.name) + '），别的一样没动');
  ok(r.state.coins === c0 && r.state.xp === x0 && J(r.state.pet.egg) === J(s.pet.egg), '不多给铜板、经验，也不焐蛋'); ok(act(r.state, { type: 'pet_feed' }).code === 'fed' && rules.petView(r.state, NOW).fed, '一天一次'); ok(act(r.state, { type: 'pet_feed' }, NOW + DAY).ok, '第二天又能喂');
  const poor = copy(s); poor.inv = { gold_bar: 3, f_table: 2, wood: 50, cotton: 9 }; ok(act(poor, { type: 'pet_feed' }).code === 'no_petfood' && !rules.petFood(poor), '家具、木头、棉花不会被喂掉'); const none = copy(s); none.pet.own = []; none.pet.out = -1; ok(act(none, { type: 'pet_feed' }).code === 'no_pet', '还没有小动物：不用喂');
}

/* ================================================================== 在镇里 */
async function town(modules) {
  const req = createRequire(path.join(modules, 'x.js')), { JSDOM, VirtualConsole } = req('jsdom');
  let nc; try { nc = req('@napi-rs/canvas'); } catch (e) { console.log('（没有 @napi-rs/canvas，后半“在镇里”没测）'); return; }
  const clock = { now: NOW }, problems = [], later = setImmediate, flush = async (n = 6) => { for (let i = 0; i < n; i++) await new Promise((r) => later(r)); };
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
    requestAnimationFrame: (fn) => { const id = tid++; rafs.set(id, fn); return id; }, cancelAnimationFrame: (id) => rafs.delete(id), matchMedia: (q) => ({ matches: /reduced-motion/.test(q) && globalThis.__still === true, media: q, addEventListener() {}, removeEventListener() {} }),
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
  const up = () => { for (const k of ['KeyW', 'KeyA', 'KeyS', 'KeyD', 'ShiftLeft', 'ShiftRight', 'KeyE']) key(k, false); };

  const device = (init) => { const m = new Map(Object.entries(init)); return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => { m.set(k, String(v)); }, removeItem: (k) => { m.delete(k); } }; };
  /* ---- 进镇 ---- */
  const { createGame } = await mod('game.js'), { createWorld } = await mod('world/index.js'), { initUI } = await mod('ui/index.js');
  const S0 = heavy(); S0.pet.own = S0.pet.own.filter((o) => o.c === 0).slice(0, 6); S0.pet.out = 2; S0.pet.giftDay = rules.dayIndex(NOW); S0.trial = null; S0.name = '阿福'; S0.home.items = S0.home.items.filter((i) => ['f_bed', 'f_wardrobe', 'f_rug', 'f_train', 'f_painting', 'f_curtain'].includes(i.id));
  /* 每分钟“去问一次服务器”的那个定时器先不装：这里没有服务器，它会把后面装出来的借住状态改掉，测试就时好时坏 */
  const interval0 = globalThis.setInterval; globalThis.setInterval = (f, ms, ...r) => (ms === 60000 ? 0 : interval0(f, ms, ...r));
  const game = await createGame({ mode: 'local', storage: device({ 'town.save.v1': JSON.stringify(S0) }) });
  globalThis.setInterval = interval0;
  let w = null; createWorld(game, { canvas: doc.getElementById('game'), scene: 'town' }).then((x) => { w = x; }, (e) => { problems.push(e.stack); w = false; });
  for (let i = 0; i < 400 && w === null; i++) { await flush(); await go(16); }
  if (!w) { ok(false, '镇子开不起来：' + problems.join(' | ')); return; }
  game.world = w; game.ui = initUI(game); w.start(); game.emit('ready'); const boot = doc.getElementById('boot'); if (boot) boot.remove();
  await go(1500); if (game.ui.isOpen()) game.ui.close(); await go(400);
  const me = w.player, dbg = () => w.pets.debug(), Omap = (await mod('world/maps.js')).HOME_ORIGIN, at = async (x, y, dir) => { me.x = x; me.y = y; me.dir = dir; await go(200); };
  const hit = async (code) => { key(code); await go(60); key(code, false); await go(400); }, hint = () => (w.hint() || {}).text || '', px = (tx, ty) => [(Omap.x + tx + 0.5) * 16, (Omap.y + ty + 0.5) * 16];
  const goHome = async (o) => { w.travel({ to: 'home', ...o }); await go(1500); };

  section('门口');
  const plot = w.scenes.town.map.plots[game.state.slot];
  ok(w.scene === 'town' && dbg().yard.length === 0, '家里有 6 只，门口一只都不站着'); await at(plot.nest.x - 14, plot.nest.y + 6, 'right');
  ok(!/蛋|小动物|叼来/.test(hint()), '门口原来放窝的地方，什么也按不出来'); ok(dbg().me && w.pets.tag() === S0.pet.own[2].id + ':0', '带着的那只还跟在身后');

  section('屋里');
  await goHome(); const room = w.scenes.home;
  ok(w.scene === 'home' && dbg().yard.length === 5 && new Set(dbg().yard.map((f) => f.key)).size === 5, '进了家：没带出门的 5 只都在屋里');
  const inside = (f) => f.x > Omap.x * 16 - 2 && f.x < (Omap.x + HOME.w) * 16 + 2 && f.y > Omap.y * 16 && f.y < (Omap.y + HOME.h) * 16 + 2;
  let outN = 0, stuckN = 0, most = 0, moved = new Set(), naps = 0; const from = new Map(dbg().yard.map((f) => [f.key, [f.x, f.y]]));
  await at(...px(8, 7), 'down'); await go(90000, 50, () => { let k = 0; for (const f of dbg().yard) { if (!inside(f)) outN++; if (f.plan === 'walk') k++; else if (f.plan === 'stay' && !f.seat && room.blocked(f.x - 3, f.y - 3, f.x + 3, f.y)) stuckN++; if (f.still > 14) naps++; const a = from.get(f.key); if (Math.hypot(a[0] - f.x, a[1] - f.y) > 24) moved.add(f.key); } most = Math.max(most, k); return false; });
  ok(moved.size >= 4 && naps > 50, `过了一分半：${moved.size} 只溜达过，也打过盹`); ok(!outN && !stuckN && most <= 3, `没有一只走到屋外、卡在家具里；最多 ${most} 只同时在走`);
  const f0 = dbg().yard.find((f) => f.plan === 'stay' && !f.seat) || dbg().yard[0]; await at(f0.x - 13, f0.y, 'right'); const patted = /^摸摸/.test(hint()); if (patted) await hit('KeyE'); ok(patted && dbg().yard.some((f) => f.joy > 0), '走到跟前：' + hint() + '，按 E 它就高兴');
  const b = room.map.bowl; await at(b.x, b.y + 12, 'up'); const feedHint = hint(); await hit('KeyE'); let eating = 0; await go(9000, 50, () => { eating = Math.max(eating, dbg().yard.filter((f) => f.plan === 'eat').length); return false; });
  ok(/^喂小动物/.test(feedHint) && game.state.pet.fedDay === rules.dayIndex(T), '饭盆边：' + feedHint); ok(eating >= 3, `一放吃的，都跑过来围着吃（同时 ${eating} 只）`); await at(b.x, b.y + 12, 'up'); ok(hint() === '它们吃饱了', '喂过了：' + hint());

  section('屋里：摆、收、挪');
  const list = () => game.state.home.items, n0 = list().length; game.setTool('f_table'); await at(...px(11, 4), 'right'); ok(hint() === '摆在这儿', '拿着桌子站在里屋：摆在这儿'); await hit('KeyE'); const t = list().find((i) => i.id === 'f_table');
  ok(list().length === n0 + 1 && t && t.x === 12 && t.y === 4, '桌子摆进了新屋子（' + (t && t.x + ',' + t.y) + '）'); game.setTool('hand'); await go(200); ok(hint() === '收起桌子', '空着手对着它：收起'); await hit('KeyE'); ok(list().length === n0 && game.tool === 'f_table', '收起来就拿在手上，接着能摆'); game.setTool('hand');
  const bed = () => list().find((i) => i.id === 'f_bed'); await at((Omap.x + 2) * 16 + 7, (Omap.y + 1.7) * 16, 'left'); ok(hint() === '给床挪个地方', '床边：给床挪个地方'); await hit('KeyR'); await at(...px(11, 3), 'right'); ok(/^摆在这儿/.test(hint()), '拿着床走到里屋'); await hit('KeyE'); ok(bed().x === 12 && bed().y === 3 && list().length === n0, '床挪过去了，一件没多没少');
  await at(...px(11, 3), 'right'); await hit('KeyR'); await hit('KeyR'); ok(bed().x === 12 && bed().y === 3 && list().length === n0, '再按一次 R：放回原处');
  game.setTool('f_chair'); for (const f of dbg().yard) { f.x = 60; f.y = 150; f.plan = 'stay'; f.wait = 99; f.path = null; } await at(...px(16, 5), 'down'); ok(hint() === '这儿留给小动物', '对着宠物角：' + hint()); await hit('KeyE'); ok(list().length === n0, '摆不下去'); game.setTool('hand');

  section('屋里：礼物、破壳、开着的指路');
  const setPet = async (p) => { const s = game.state; s.pet = { ...s.pet, ...p }; game.emit('state', s); await go(1200); }, nest = room.map.nest; const day = rules.dayIndex(T);
  await setPet({ out: 0, giftDay: day - 1, own: game.state.pet.own.map((o) => ({ ...o, day: day - 2 })) }); await at(nest.x + 14, nest.y + 6, 'left'); ok(dbg().waiter && hint() === '收下它叼来的东西', '早上的礼物：它在屋里窝边等'); await hit('KeyE'); await go(600); ok(game.state.pet.giftDay === day && !dbg().waiter, '收下了');
  await setPet({ egg: { kind: 'star', warm: 10, need: 10 } }); const env = { scene: 'town' }, G = await mod('guide/goals.js'), goal = JSON.stringify(G.goals ? G.goals(game.state, T, env) : ''); ok(!G.goals || /"scene":"home","spot":"nest"/.test(goal), '蛋要破壳：指路带回屋里'); await at(nest.x + 14, nest.y + 6, 'left'); ok(hint() === '蛋要破壳了', '蛋要破壳了');

  section('别人家、没拿到钥匙的');
  const real = game.backend.home; game.backend.home = { ...real, get: async () => ({ name: '小满', items: copy(ALL.old.st.home.items), pets: game.state.pet.own }) }; await goHome({ uid: 'u_other' });
  ok(w.scene === 'home' && w.view.home && !w.view.home.mine && dbg().yard.length === 0, '去邻居家：看得见家具，看不见人家的小动物'); await at(nest.x + 14, nest.y + 6, 'left'); ok(!/蛋|叼来|喂/.test(hint()), '也动不了人家的窝和饭盆'); game.backend.home = real;
  w.goto('town'); await go(1500); const s = game.state; s.lodge = { ...rules.newLodge(), at: T }; game.emit('state', s); w.goto('wild'); await go(1500); w.goto('town'); await go(1500); w.refreshMembers(); await go(600); await at(plot.nest.x - 14, plot.nest.y + 6, 'right'); ok(/蛋/.test(hint()), '还没拿到钥匙、进不了屋的新玩家：蛋先放在门口（' + hint() + '）');
  delete s.lodge; game.emit('state', s); w.refreshMembers(); await go(800); await at(plot.nest.x - 14, plot.nest.y + 6, 'right'); ok(!/蛋/.test(hint()), '拿到钥匙：门口的窝也收走了');
  ok(!dbg().broken, '小动物这一块没出过错'); ok(problems.length === 0, '控制台没有报错' + (problems.length ? '：' + problems.slice(0, 4).join(' | ') : ''));
}
if (process.argv[3]) await town(path.resolve(process.argv[3])); else console.log('（没给 node_modules，后半“在镇里”没测）');
ok(unhandled.length === 0, '没有没人接的出错' + (unhandled.length ? '：' + unhandled.map((e) => (e && e.stack) || e).join(' | ') : ''));
console.log(`\n${pass} 项通过，${fail} 项没过`);
process.exit(fail ? 1 : 0);
