#!/usr/bin/env node
/* 老存档：重做以前（版本 0b9f7da）的四份存档，在新版里打开，一样东西都不能少；新版存下来的，万一要退回老版也打得开。
   存档在 zhapiville-oldsaves.json，是拿那一版的规则真的一天一天玩出来的（刚注册、玩了几分钟、二十几天、体力用光），名字是编的。
   用法：node tests/zhapiville-oldsave.mjs <放了《扎啤小镇》的网站文件夹或游戏文件夹> <node_modules> [那一版的 games/zhapiville]
   不给第三个参数就从 git 里取那一版的规则；取不到（没有那段历史）就不测“退回老版”那一段，并且说一声。 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { isDeepStrictEqual as same } from 'node:util';
import { execFileSync, spawnSync } from 'node:child_process';
import { createRequire, registerHooks } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';

const OLD_REV = '0b9f7da', SELF = path.dirname(fileURLToPath(import.meta.url));
let GAME = path.resolve(process.argv[2] || ''); if (!fs.existsSync(path.join(GAME, 'src/ui/today.js'))) GAME = path.join(GAME, 'zhapiville');
const modules = path.resolve(process.argv[3] || 'node_modules'), at = process.argv.indexOf('--case'), CASE = at > 0 ? process.argv[at + 1] : null;
if (!fs.existsSync(path.join(GAME, 'src/ui/today.js'))) { console.error('用法：node tests/zhapiville-oldsave.mjs <游戏文件夹> <node_modules> [老版的 games/zhapiville]'); process.exit(2); }
const SAVES = JSON.parse(fs.readFileSync(path.join(SELF, 'zhapiville-oldsaves.json'), 'utf8')), copy = (v) => JSON.parse(JSON.stringify(v));
const HOUR = 3600e3, DAY = 24 * HOUR;
let pass = 0, fail = 0;
const ok = (c, what) => { if (c) { pass++; console.log('  ✓ ' + what); } else { fail++; console.log('  ✗ ' + what); } };
/** 老存档里的每一样，新的里头都得在、都得一样（新的可以多，不能少） */
function lost(a, b, at = '') {
  if (a === null || typeof a !== 'object') return Object.is(a, b) ? [] : [at + '：' + JSON.stringify(a) + ' → ' + JSON.stringify(b)];
  if (!b || typeof b !== 'object' || Array.isArray(a) !== Array.isArray(b)) return [at + ' 没了'];
  if (Array.isArray(a) && a.length !== b.length) return [at + ' 个数变了 ' + a.length + ' → ' + b.length];
  return Object.keys(a).flatMap((k) => lost(a[k], b[k], at + '/' + k));
}

if (!CASE) {
  const N = await import(pathToFileURL(path.join(GAME, 'src/rules/index.js')).href);
  let O = null;
  try {
    let dir = process.argv[4];
    if (!dir) { dir = fs.mkdtempSync(path.join(os.tmpdir(), 'zv-old-')); const tar = execFileSync('git', ['archive', OLD_REV, 'games/zhapiville/src/rules', 'games/zhapiville/src/data'], { cwd: path.dirname(SELF), maxBuffer: 1 << 26, stdio: ['ignore', 'pipe', 'ignore'] }); execFileSync('tar', ['-x', '-C', dir], { input: tar }); fs.writeFileSync(path.join(dir, 'package.json'), '{"type":"module"}'); dir = path.join(dir, 'games/zhapiville'); }
    O = await import(pathToFileURL(path.join(dir, 'src/rules/index.js')).href);
  } catch (e) { console.log('  （取不到老版 ' + OLD_REV + ' 的规则，“退回老版”那一段这回没测：' + String(e && e.message).slice(0, 120) + '）'); }

  for (const [id, { st, now, note }] of Object.entries(SAVES)) {
    console.log(note + '（' + st.name + '，' + N.levelOf(st.xp) + ' 级）');
    const s = N.normalize(copy(st)), next = now + 20 * HOUR; ok(!!s, '新版认得');
    const gone = lost(st, s); ok(!gone.length, '铜板、背包、地里的菜、家具、手艺和星、学会的、鞋、鱼的长短、礼物、纪录，一样没少' + (gone.length ? '：' + gone.slice(0, 4).join('；') : ''));
    ok(same(copy(N.normalize(copy(s))), copy(s)), '存回去再读一遍，一个字不差');
    const p = N.petView(s, now), t = N.todayView(s, now);
    ok(p.egg && p.egg.kind === 'plain' && !p.egg.ready && p.canPat && !p.own.length && !p.gift, '窝里补上了一颗蛋，还没摸过'); ok(t.length === 3 && t.every((x) => x.icon && x.name && !x.done), '今天的三件小事补上了：' + t.map((x) => x.name).join('、'));
    ok(N.levelInfo(s.xp).level === N.levelOf(st.xp) && N.shoesOf(s) === N.shoesOf(st) && N.upPoints(s).left >= 0 && same(N.xmasOf(s), N.xmasOf(st)), '等级、脚上的鞋、升级机会、圣诞礼物看着也对');
    if (O) ok(N.levelOf(st.xp) === O.levelOf(st.xp) && N.shoesOf(s) === O.shoesOf(st) && same(N.upPoints(s), O.upPoints(st)) && same(N.ownCrafts(s), O.ownCrafts(st)) && same([s.stamina, s.staminaDay, s.fed], [st.stamina, st.staminaDay, st.fed]) && (!O.staminaNow || O.staminaNow(s, now) === O.staminaNow(st, now)), '等级、鞋、升级机会、会的手艺，和老版算出来的一样；体力那几个旧字段原样留着，老网页读得懂');

    /* 在新版里玩一阵：摸蛋、种地、玩一局、做三件小事，第二天破壳 */
    let q = s, at = now; const act = (a) => { const r = N.apply(q, a, (at += 1500)); if (r.ok) q = r.state; return r; };
    act({ type: 'egg_pat' }); for (let x = 0; x < 9; x++) { act({ type: 'till', x, y: 0 }); act({ type: 'water', x, y: 0 }); } act({ type: 'party_end', id: 'abcdefgh12', game: 'star', score: 12, players: 2, place: 1 });
    if (q.pet && q.pet.egg) q.pet.egg.warm = q.pet.egg.need || 99; at = next; const h = act({ type: 'egg_hatch' });
    ok(h.ok || N.petView(q, at).own.length === 0, '接着在新版里玩：摸蛋、种地、敲钟、' + (h.ok ? '破壳' : '等着破壳')); const played = copy(q); ok(same(copy(N.normalize(copy(played))), played), '玩过以后存回去再读，也不差');
    if (O) {
      const b = O.normalize(copy(played)); ok(!!b, '要是退回老版：新版存下来的，老版打得开');
      const g = lost(played, b); ok(!g.length, '退回去，铜板等级背包地都在；蛋、小动物、今天的事、玩过几局老版看不见，可是原样留着' + (g.length ? '：' + g.slice(0, 4).join('；') : ''));
      const r = O.apply(b, { type: 'till', x: 4, y: 2 }, at + 5000), w = r.ok ? r : O.apply(b, { type: 'water', x: 0, y: 0 }, at + 5000); ok(w.ok || !/internal|bad_state/.test(w.error.code), '在老版里接着玩不出错（' + (w.ok ? '好的' : w.error.code) + '）');
      const back = N.normalize(copy(w.ok ? w.state : b)); ok(same(back.pet, played.pet) && same(back.party, played.party), '老版里玩过再回到新版：小动物和纪录还在');
    }
  }

  console.log('写坏了、写到一半的');
  const base = SAVES.old.st, now = SAVES.old.now, junk = [undefined, null, 0, -1, 'x', [], {}, NaN, [null], { a: 1 }];
  let bad = [], n = 0;
  for (const k of Object.keys(base).filter((k) => k !== 'v')) for (const j of junk) {
    const s = copy(base); if (j === undefined) delete s[k]; else s[k] = j; n++;
    try { const r = N.normalize(s); if (!r) { bad.push(k + ' 打不开'); continue; } const p = N.petView(r, now), t = N.todayView(r, now); if (!p.egg || t.length !== 3) bad.push(k); if (!same(copy(N.normalize(copy(r))), copy(r))) bad.push(k + '=' + JSON.stringify(j) + ' 存回去变了');
      for (const a of [{ type: 'egg_pat' }, { type: 'till', x: 1, y: 1 }]) { const w = N.apply(r, a, now + 1000); if (!w.ok && w.error.code === 'internal') bad.push(k + '=' + JSON.stringify(j) + ' ' + a.type + ' ' + w.error.detail); } } catch (e) { bad.push(k + '=' + JSON.stringify(j) + ' ' + e.message); }
  }
  ok(!bad.length, '二十几个字段一个一个写坏（' + n + ' 种），都打得开、蛋和今天的事都补得上' + (bad.length ? '：' + [...new Set(bad)].slice(0, 8).join('；') : ''));
  for (const [k, j] of [['pet', { egg: 5, own: 'x' }], ['today', { day: 'x', ids: [1] }], ['party', [1]], ['pet', { egg: { kind: '__proto__', warm: -3 }, own: [{ id: 'constructor' }], next: Array(99).fill('star') }]]) { const r = N.normalize({ ...copy(base), [k]: j }); ok(r && N.petView(r, now).own.length === 0 && N.todayView(r, now).length === 3 && N.partyView(r, now).n === 0 && r.coins === base.coins, '新字段写坏了（' + k + '）：当没有，别的不动'); }

  if (process.argv[3]) for (const [id, { note }] of Object.entries(SAVES)) {
    console.log('进镇：' + note);
    const r = spawnSync(process.execPath, [fileURLToPath(import.meta.url), GAME, modules, '--case', id], { encoding: 'utf8', timeout: 100e3 }), lines = (r.stdout || '').split('\n').filter((l) => /^ {2}[✓✗]/.test(l));
    for (const l of lines) { console.log(l); if (l.includes('✓')) pass++; else fail++; }
    if (r.status !== 0 && !lines.some((l) => l.includes('✗')) || !lines.length) ok(false, '没跑完：' + (r.stderr || r.error || r.signal || '').toString().slice(-500));
  }
  console.log(`\n${pass} 项通过，${fail} 项没过`); process.exit(fail ? 1 : 0);
}

// ===================================================================== 假的浏览器（和 zhapiville-today.mjs 是同一套，那边改了这边照着改）
const S0 = SAVES[CASE], T0 = S0.now + 20 * HOUR;
const req = createRequire(path.join(modules, 'x.js')), { JSDOM, VirtualConsole } = req('jsdom'), nc = req('@napi-rs/canvas');

let T = T0, tid = 1; const later = setImmediate, timers = new Map(), rafs = new Map(), problems = [];
const flush = async (n = 6) => { for (let i = 0; i < n; i++) await new Promise((r) => later(r)); };
globalThis.__NoGL = class { constructor() { this.info = {}; } setPixelRatio() {} setClearColor() {} setSize() {} render() {} };
const gfxUrl = pathToFileURL(path.join(GAME, 'src/engine/gfx.js')).href;
registerHooks({ load(url, ctx, next) { if (url !== gfxUrl) return next(url, ctx); return { format: 'module', shortCircuit: true, source: fs.readFileSync(fileURLToPath(url), 'utf8').replace('new THREE.WebGLRenderer(', 'new globalThis.__NoGL(') }; } });
const mod = (p) => import(pathToFileURL(path.join(GAME, 'src', p)).href);

const vc = new VirtualConsole(); vc.on('jsdomError', (e) => { if (!/Not implemented|stylesheet/i.test(e.message)) problems.push(e.message); });
const win = new JSDOM(fs.readFileSync(path.join(GAME, 'index.html'), 'utf8').replace(/<script[\s\S]*?<\/script>/g, ''), { url: 'https://bbarcade.invalid/zhapiville/', virtualConsole: vc }).window, doc = win.document;
Object.defineProperty(doc, 'hidden', { value: false, configurable: true });
Object.defineProperty(win, 'innerWidth', { value: 1280 }); Object.defineProperty(win, 'innerHeight', { value: 720 }); win.devicePixelRatio = 1;
for (let p = win; p; p = Object.getPrototypeOf(p)) if (Object.getOwnPropertyDescriptor(p, 'ontouchstart')) try { delete p.ontouchstart; } catch (e) { /* 留着也行 */ }
const flat = new WeakMap(), of = (el) => { let n = flat.get(el); if (!n || n.width !== el.width || n.height !== el.height) { n = nc.createCanvas(Math.max(1, el.width), Math.max(1, el.height)); flat.set(el, n); } return n; };
const cp = win.HTMLCanvasElement.prototype;
cp.getContext = function (kind) { if (kind !== '2d') return null; const g = of(this).getContext('2d'); if (!g.__w) { g.__w = 1; const d = g.drawImage.bind(g), p = g.putImageData.bind(g); g.drawImage = (im, ...a) => d(im instanceof win.HTMLCanvasElement ? of(im) : im.__n || im, ...a); g.putImageData = (im, ...a) => p(im instanceof nc.ImageData ? im : new nc.ImageData(new Uint8ClampedArray(im.data), im.width, im.height), ...a); } return g; };
cp.toDataURL = () => 'data:image/png;base64,AA=='; cp.toBlob = (cb) => cb(null);
const fileOf = (u) => (u.startsWith('file:') ? fileURLToPath(u.split('?')[0]) : path.join(GAME, new URL(u, win.location.href).pathname.replace(/^\/zhapiville\//, '')));
class Img { set src(u) { this._s = u; nc.loadImage(fs.readFileSync(fileOf(u))).then((n) => { this.__n = n; this.width = this.naturalWidth = n.width; this.height = this.naturalHeight = n.height; this.complete = true; if (this.onload) this.onload(); }, (e) => { problems.push('图 ' + u); if (this.onerror) this.onerror(e); }); } get src() { return this._s; } decode() { return Promise.resolve(); } }
class FDate extends Date { constructor(...a) { if (a.length) super(...a); else super(T); } static now() { return T; } }
const every = (fn, ms, a, loop) => { const id = tid++; ms = Math.max(loop ? 1 : 0, +ms || 0); timers.set(id, { id, at: T + ms, every: loop ? ms : 0, fn, a }); return id; };
let bootAt = T0;
const give = {
  window: win, document: doc, location: win.location, history: win.history, navigator: win.navigator, localStorage: win.localStorage, self: win, Image: Img, ImageData: nc.ImageData, Date: FDate, performance: { now: () => T - bootAt },
  setTimeout: (fn, ms, ...a) => every(fn, ms, a), setInterval: (fn, ms, ...a) => every(fn, ms, a, true), clearTimeout: (id) => timers.delete(id), clearInterval: (id) => timers.delete(id),
  requestAnimationFrame: (fn) => { const id = tid++; rafs.set(id, fn); return id; }, cancelAnimationFrame: (id) => rafs.delete(id), matchMedia: (q) => ({ matches: false, media: q, addEventListener() {}, removeEventListener() {} }),
  getComputedStyle: win.getComputedStyle.bind(win), addEventListener: win.addEventListener.bind(win), removeEventListener: win.removeEventListener.bind(win), CSS: { escape: (s) => String(s) },
  fetch: async (u) => { const f = fileOf(String(u)); return fs.existsSync(f) ? { ok: true, status: 200, json: async () => JSON.parse(fs.readFileSync(f, 'utf8')), text: async () => fs.readFileSync(f, 'utf8') } : { ok: false, status: 404, json: async () => null }; },
};
for (const k of ['Node', 'HTMLElement', 'Element', 'Event', 'KeyboardEvent', 'MouseEvent', 'CustomEvent', 'DOMRect']) give[k] = win[k];
for (const [k, v] of Object.entries(give)) { Object.defineProperty(globalThis, k, { value: v, configurable: true, writable: true }); if (!['window', 'document', 'location', 'history', 'navigator', 'localStorage', 'self'].includes(k)) try { win[k] = v; } catch (e) { /* 只读的就算了 */ } }
globalThis.innerWidth = 1280; globalThis.innerHeight = 720;
console.error = (...a) => problems.push(a.map((x) => (x && x.stack) || String(x)).join(' ').slice(0, 400));
new Function('window', fs.readFileSync(path.join(GAME, 'town-config.js'), 'utf8'))(win);
async function go(ms, stop, dt = 33) {
  const end = T + ms;
  while (T < end) {
    T = Math.min(end, T + dt);
    for (const t of [...timers.values()].filter((x) => x.at <= T).sort((a, b) => a.at - b.at || a.id - b.id)) { if (!timers.has(t.id)) continue; if (t.every) t.at = T + t.every; else timers.delete(t.id); try { t.fn(...t.a); } catch (e) { problems.push(e.stack.slice(0, 400)); } }
    const rs = [...rafs.values()]; rafs.clear(); for (const f of rs) { try { f(T); } catch (e) { problems.push(e.stack.slice(0, 400)); } }
    await new Promise((r) => later(r)); if (stop && stop()) return true;
  }
  await flush(); return false;
}
const key = (code, down = true) => doc.body.dispatchEvent(new win.KeyboardEvent(down ? 'keydown' : 'keyup', { code, key: code.replace(/^Key|^Digit/, '').toLowerCase(), bubbles: true, cancelable: true }));
const press = async (code) => { key(code); await go(80); key(code, false); await go(60); };

// ===================================================================== 一份存档 → 进镇
const R = await mod('rules/index.js'), C = R.CONTENT, L = await mod('guide/lessons.js');
const m = new Map(), storage = { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => { m.set(k, String(v)); }, removeItem: (k) => { m.delete(k); } };
const $ = (q) => doc.querySelector(q), $$ = (q) => [...doc.querySelectorAll(q)], ui = $('#ui');
async function enter(st, { now = T0, ls = {}, book } = {}) {
  T = bootAt = now; if (st) storage.setItem('town.save.v1', JSON.stringify(st)); for (const [k, v] of Object.entries(ls)) win.localStorage.setItem(k, JSON.stringify(v));
  const { createGame } = await mod('game.js'), { createWorld } = await mod('world/index.js'), { initUI } = await mod('ui/index.js');
  const game = await createGame({ mode: 'local', storage }); let w = null;
  if (book) game.backend.home.guestbook = async () => book;
  createWorld(game, { canvas: doc.getElementById('game'), scene: 'town' }).then((x) => { w = x; }, (e) => { problems.push(e.stack); w = false; });
  for (let i = 0; i < 400 && w === null; i++) { await flush(); await go(16, null, 16); }
  if (!w) { ok(false, '镇子开不起来：' + problems.join(' | ')); process.exit(1); }
  game.world = w; game.ui = initUI(game); w.start(); game.emit('ready'); const b = doc.getElementById('boot'); if (b) b.remove();
  return game;
}
const done = () => { ok(!problems.length, '一路没有报错' + (problems.length ? '：' + problems.slice(0, 2).join(' | ') : '')); process.exit(fail ? 1 : 0); };

const before = copy(S0.st), vis = (q) => { const e = $(q); return !!e && !e.closest('[hidden]'); };
{
  const game = await enter(copy(S0.st), { now: T0 }), st = () => game.state; let opened = 0; await go(9000, () => { if (game.ui.isOpen()) opened++; return false; });
  ok(!opened && !$('.tn-panel'), '一进门没有大面板自己弹出来');
  const same0 = ['coins', 'xp', 'inv', 'crafts', 'learned', 'craftUp', 'home', 'best', 'xmas', 'look', 'name', 'slot', 'town', 'wardrobe', 'perks'].filter((k) => !same(st()[k], before[k])); ok(!same0.length, '进了镇，东西一样没动' + (same0.length ? '：' + same0.join('、') : ''));
  const pl = game.world.player, plot = game.world.scenes.town.map.plots[st().slot]; ok(game.world.scene === 'town' && Math.hypot(pl.x - plot.gate.x, pl.y - plot.gate.y) < 60, '站在自家门口');
  if (CASE === 'new') {
    ok(ui.classList.contains('tn-fresh') && vis('.tn-l-strip'), '一下都没玩过：和新号一样从第一步带起'); const i = game.world.guide.info(); ok(i.on, '第一步去得了：' + $('.tn-l-text').textContent);
  } else {
    ok(!ui.classList.contains('tn-fresh') && !game.ui.lessons.on(), '玩过的：界面一样不少，不逼着上课');
    ok(['.tn-lv-row', '.tn-st-coin', '.tn-st-date', '.tn-y-card', '.tn-hotbar'].every(vis) && $('.tn-st-coin').textContent.includes(String(before.coins).slice(0, 2)) && $$('.tn-y-items .tn-y-b').length === 3 && $$('.tn-todo').length === 1, '左上角：等级、铜板、日子、要做的一张卡，都在');
    ok($$('.tn-hotbar .tn-slot').length >= 4, '工具栏 ' + $$('.tn-hotbar .tn-slot').length + ' 格');
    ok(!!$('.tn-y-back:not([hidden]) [data-key="back:pat"]'), '隔天回来：窝里的蛋等着摸');
    await press('Digit2'); ok(game.tool && game.tool !== 'hand', '数字键照样换工具'); const x0 = pl.x; key('KeyD'); await go(500); key('KeyD', false); ok(pl.x > x0 + 8, '走得动');
    game.ui.open('bag'); await go(300); ok($$('.tn-panel .tn-slot').length >= Object.keys(before.inv).length, '背包打开，' + Object.keys(before.inv).length + ' 样都摆着'); game.ui.close(); await go(200);
  }
  await go(1500); const saved = JSON.parse(storage.getItem('town.save.v1')); ok(!lost({ coins: before.coins, xp: before.xp, inv: before.inv, home: before.home, best: before.best }, saved).length, '存回去的也没少');
  done();
}
