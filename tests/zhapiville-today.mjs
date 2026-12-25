#!/usr/bin/env node
/* 《扎啤小镇》一进门、今天的小卡、你不在的时候（ui/lessons.js、ui/today.js、ui/guide.js、ui/way.js）。
   把真的 game.js、world 和 ui 装进 jsdom，显卡那一层换成空的，钟是假的，一帧一帧推着走。好不好看、真键盘的手感这里看不出来。
   用法：node tests/zhapiville-today.mjs <放了《扎啤小镇》的网站文件夹或游戏文件夹> <node_modules>
   每一种人单独开一个进程（--case 名字）：新号、玩过的号、第二天回来、什么都没发生、刚走开一会儿。 */
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { createRequire, registerHooks } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';

let GAME = path.resolve(process.argv[2] || ''); if (!fs.existsSync(path.join(GAME, 'src/ui/today.js'))) GAME = path.join(GAME, 'zhapiville');
const modules = path.resolve(process.argv[3] || 'node_modules'), at = process.argv.indexOf('--case'), CASE = at > 0 ? process.argv[at + 1] : null;
if (!fs.existsSync(path.join(GAME, 'src/ui/today.js'))) { console.error('用法：node tests/zhapiville-today.mjs <游戏文件夹> <node_modules>'); process.exit(2); }
let pass = 0, fail = 0;
const ok = (c, what) => { if (c) { pass++; console.log('  ✓ ' + what); } else { fail++; console.log('  ✗ ' + what); } };

if (!CASE) {
  for (const [id, name] of [['fresh', '新号一进门'], ['old', '玩过的号'], ['back', '第二天回来'], ['quiet', '回来了，什么都没发生'], ['soon', '走开一会儿就回来'], ['thank', '同镇的人帮过我']]) {
    console.log(name);
    const r = spawnSync(process.execPath, [fileURLToPath(import.meta.url), GAME, modules, '--case', id], { encoding: 'utf8', timeout: 100e3 });
    const lines = (r.stdout || '').split('\n').filter((l) => /^ {2}[✓✗]/.test(l)); for (const l of lines) { console.log(l); if (l.includes('✓')) pass++; else fail++; }
    if (r.status !== 0 && !lines.some((l) => l.includes('✗')) || !lines.length) ok(false, '没跑完：' + (r.stderr || r.error || r.signal || '').toString().slice(-500));
  }
  console.log(`\n${pass} 项通过，${fail} 项没过`); process.exit(fail ? 1 : 0);
}

// ===================================================================== 假的浏览器
const req = createRequire(path.join(modules, 'x.js')), { JSDOM, VirtualConsole } = req('jsdom'), nc = req('@napi-rs/canvas');
const HOUR = 3600e3, DAY = 24 * HOUR, T0 = Date.parse('2026-12-24T15:00:00+08:00');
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
function played(patch) {                                       /* 玩了几天的人 */
  const st = R.newState({ uid: 'u_vet', name: '小禾', town: 'T1', slot: 0, now: T0 - 6 * DAY });
  Object.assign(st, { xp: 900, crafts: ['farm', 'wood'], trial: null, coins: 400 }); st.stats = { ...st.stats, harvested: 40, fished: 12, sold: 30, cooked: 9 };
  st.plot = { cells: {} }; st.staminaDay = R.dayIndex(T0 - DAY); if (patch) patch(st); return st;
}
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
const news = () => $$('.tn-y-back:not([hidden]) .tn-y-n').map((b) => b.dataset.key.slice(5));
const done = () => { ok(!problems.length, '一路没有报错' + (problems.length ? '：' + problems.slice(0, 2).join(' | ') : '')); process.exit(fail ? 1 : 0); };

if (CASE === 'fresh') {
  const game = await enter(null); await go(1200);
  /* 新号先看一段开头（细的在 zhapiville-story.mjs）：放着的时候不上课。跳过、写好名字，才算进了门 */
  ok(game.ui.story.playing() && !$('.tn-l-strip:not([hidden])'), '新号先放开头剧情，这时候还不上课');
  await press('Escape'); await go(700); $('.tn-op-in').value = '小禾'; await press('Enter'); await go(9000, () => !game.ui.story.playing());
  ok(!game.ui.story.playing() && game.state.name === '小禾' && !$('#story'), '写好门牌，天亮，进镇');
  const born = T; let opened = 0; await go(1500, () => { if (game.ui.isOpen()) opened++; return false; });
  ok(!opened && !$('.tn-panel'), '一进门没有东西自己弹出来：不捏脸、不看信、没有欢迎页');
  ok(ui.classList.contains('tn-fresh') && !['level', 'bag', 'coins', 'today', 'hotbar'].some((x) => ui.classList.contains('f-' + x)), '界面先收着，只留一条教学');
  ok(!L.plainLook(game.state.look) && JSON.stringify(game.state.look) === JSON.stringify(L.freshLook(game.state)), '已经有一身自己的样子');
  ok(/萝卜/.test($('.tn-l-text').textContent) && $$('.tn-l-wasd kbd').length === 4, '第一句：' + $('.tn-l-text').textContent + '，旁边画着四个键');
  ok(!news().length, '新号没有“你不在的时候”');
  /* 照着最近的那颗走过去，按 E */
  const info = game.world.guide.info(); game.world.walkTo(info.x, info.y); let got = 0;
  game.on('events', (evs) => { for (const e of evs) if (e.type === 'crop' && !got) got = T; });
  await go(6000, () => { const g = game.world.guide.info(); if (!g.arrived || !g.facing) return false; key('KeyE'); key('KeyE', false); return !!got; });
  ok(got && got - born < 8000, '进来 ' + ((got - born) / 1000).toFixed(1) + ' 秒就收了第一颗萝卜');
  await go(300); ok(ui.classList.contains('f-level') && ui.classList.contains('f-bag') && !ui.classList.contains('f-coins'), '收了菜：等级和背包冒出来，铜板还没有');
  const slot = game.state.slot; for (const [x, y] of C.STARTER.ripe.cells) await game.act({ type: 'harvest', x, y }); await go(4000);
  ok(game.ui.lessons.now().at === 'sell', '摘完了：去卖');
  await game.act({ type: 'station_sell', item: 'turnip', n: game.state.inv.turnip }); await go(4000);
  ok(ui.classList.contains('f-coins') && game.ui.lessons.now().at === 'egg' && !ui.classList.contains('f-today'), '卖完：铜板出来了，接着去摸蛋');
  await game.act({ type: 'egg_pat' }); await go(4000);
  ok(ui.classList.contains('f-today') && ui.classList.contains('f-hotbar') && game.ui.lessons.now().at === 'farm', '摸完蛋：今天的小卡和工具栏出来了，接着种地');
  game.setTool('hoe'); for (const x of [2, 3, 4]) { await game.act({ type: 'till', x, y: 4 }); await go(700); }
  ok(game.tool === 'seed_turnip', '光顾着锄地：锄了三格，种子自己拿到手上');
  await game.act({ type: 'plant', x: 3, y: 4, seed: 'seed_turnip' }); await go(300); await game.act({ type: 'water', x: 3, y: 4 }); await go(4500);
  ok($('.tn-l-choose') && $$('.tn-l-pick').length === 3 && $$('.tn-l-pick canvas').length >= 3, '四步走完：摆出三张大画「' + ($('.tn-ptitle') || {}).textContent + '」 ' + $$('.tn-l-pname').map((x) => x.textContent).join('、'));
  ok(!ui.classList.contains('tn-fresh'), '界面都出来了');
  const seen = new Set(); for (let i = 0; i < 4; i++) { $$('.tn-l-pick').forEach((b) => seen.add(b.dataset.key.slice(5))); const n = $('.tn-l-more'); if (n) n.click(); await go(100); }
  ok(seen.size >= 9 && ['fish', 'bell', 'gift', 'cook', 'sword', 'copper', 'look'].every((x) => seen.has(x)), '换三张，九样都翻得到');
  await press('Escape'); await go(400); ok(!game.ui.isOpen(), '不想挑：关上就好'); await go(12e3);
  game.ui.open('help'); await go(300); const again = $$('.tn-panel .tn-btn').find((b) => /挑一个玩/.test(b.textContent)); ok(!!again && $$('.tn-panel .tn-btn').some((b) => /一步一步教我/.test(b.textContent)), '“怎么玩”里随时能再打开');
  if (again) again.click(); await go(300); const fish = $('[data-key="pick:fish"]'); ok(!!fish, '再打开还是那几张'); if (fish) fish.click(); await go(1500);
  ok(!game.ui.isOpen() && game.ui.lessons.now().one === 'fish' && game.world.guide.info().on, '挑了钓鱼：关上面板，路亮了，只教这一件');
  ok($('.tn-v-trialcard.new') && !$('.tn-v-letter'), '镇长的信在信封里等着，没有自己打开');
  game.ui.lessons.stop(); await go(300);
  /* 今天的小卡 */
  const items = $$('.tn-y-items .tn-y-b'); ok(items.length === 3 && !!$('.tn-y-egg'), '今天的小卡：三张画加一颗蛋');
  $('[data-key="y:party"], .tn-y-items .tn-y-b:nth-child(2)').click(); await go(300); ok(game.world.guide.info().on && game.ui.way.goal().id === 'y:party', '点一张画，路就照过去');
  T += 60e3; const warm0 = R.petView(game.state, game.now()).egg.warm; await game.act({ type: 'party_end', game: 'star', score: 6, players: 1, place: 1 }); await go(200);
  ok($$('.tn-y-items .tn-y-b.done').length === 1 && R.petView(game.state, game.now()).egg.warm > warm0, '做完一件：打了勾，蛋热了一点'); await go(1500);
  ok(game.ui.way.goal() === null || game.ui.way.goal().id !== 'y:party', '做完了路就收掉');
  done();
}
if (CASE === 'old') {
  const game = await enter(played((s) => { s.staminaDay = R.dayIndex(T0); s.look = { ...s.look, hair: 3 }; }), { ls: { 'town.today.v1': { seen: T0 - 60e3 } } }), look = JSON.stringify(game.state.look); await go(6000);
  ok(!ui.classList.contains('tn-fresh') && !game.ui.lessons.on() && !game.ui.isOpen(), '界面一样不少，不上课，也不弹东西');
  ok($$('.tn-l-strip:not([hidden])').length === 0, '连问都不问要不要教');
  ok(JSON.stringify(game.state.look) === look, '样子没被动过');
  ok($('.tn-w-card') && !$('.tn-w-card').hidden && $$('.tn-y-items .tn-y-b').length === 3, '左上角一件事、今天三件小事，都在');
  ok(!$('.tn-w-pips'), '小卡上不再挤着七个手艺点');
  for (let i = 0; i < 3; i++) { $$('.tn-y-items .tn-y-b')[i].click(); await go(300); const g = game.ui.way.goal(); if (!g || !g.step) ok(false, '第 ' + (i + 1) + ' 张画点了没反应'); }
  ok(true, '三张画都点得动');
  done();
}
if (CASE === 'back') {
  const kind = Object.keys(C.PETS)[0], grow = C.CROPS.turnip.growMs;
  const st = played((s) => { for (const x of [2, 3, 4]) s.plot.cells[x + ',5'] = { tilled: true, wetUntil: 0, crop: { id: 'turnip', plantedAt: T0 - DAY, at: T0 - DAY, grown: grow, harvests: 0 } }; s.pet = { ...R.newState({ uid: 'x', name: 'x', now: T0 }).pet, own: [{ id: kind, c: 0, day: R.dayIndex(T0) - 3 }], out: 0, egg: { kind: 'plain', warm: 5, need: 5 } }; });
  const game = await enter(st, { ls: { 'town.today.v1': { seen: T0 - 20 * HOUR } }, book: [{ name: '小鱼', text: '你家真好看', at: T0 - HOUR, mine: false }, { name: '旧话', text: '很久以前', at: T0 - 90 * HOUR, mine: false }, { name: '小禾', text: '我自己写的', at: T0 - HOUR, mine: true }] });
  game.emit('events', []); await go(900); game.emit('events', [{ type: 'helped', by: '阿禾', n: 2 }, { type: 'market_sold', item: 'crucian', n: 1, coins: 35 }]); await go(2500);
  ok(news().slice(0, 5).join() === 'egg,gift,ripe,helped,book', '只画发生过的事：' + $$('.tn-y-back .tn-y-n').map((b) => b.getAttribute('aria-label')).join('、'));
  ok(!game.ui.isOpen() && !$('.tn-y-back').closest('.tn-panel'), '不是面板，不挡走路');
  const p = game.world.player, x0 = p.x; key('KeyD'); await go(500); key('KeyD', false); ok(p.x > x0 + 10, '那条开着也照样走');
  const say = $('.tn-y-back').textContent; ok(!/错过|可惜|该|快|没来/.test(say), '没有一句催人、怪人的话');
  const click = async (id) => { $('[data-key="back:' + id + '"]').click(); await go(300); return game.world.guide.info(); };
  ok((await click('egg')).on && game.ui.way.goal().id === 'hatch', '点蛋：路照到窝边');
  ok((await click('ripe')).on && game.ui.way.goal().id === 'harvest', '点萝卜：路照到地里');
  ok((await click('book')).on, '点留言：路照到家门口');
  await game.act({ type: 'egg_hatch' }); await go(1200); if (game.ui.isOpen()) game.ui.close();
  ok($('[data-key="back:egg"]').classList.contains('done') && !$('[data-key="back:ripe"]').classList.contains('done'), '破了壳：那张打勾，别的还在');
  $('.tn-y-x').click(); await go(200); ok(!news().length && !ui.classList.contains('tn-y-on'), '一点就收起来');
  done();
}
if (CASE === 'thank') {
  const game = await enter(played((s) => { s.stats.harvested = 5; }), { ls: { 'town.today.v1': { seen: T0 - 20 * HOUR } }, book: [] });
  const them = { uid: 'u-ahe', name: '阿禾', slot: 3, look: { ...game.state.look, hair: 2 }, online: false, plot: { cells: {} } };
  const real = game.backend.town.members; game.backend.town.members = async (t) => (await real(t)).concat([them]);
  await go(900); game.emit('events', [{ type: 'helped', by: '小鱼', uid: 'u-other', n: 1 }, { type: 'helped', by: '阿禾', uid: 'u-ahe', n: 4 }]); await go(3500);
  const b = $('[data-key="back:helped"]'); ok(b && /阿禾/.test(b.textContent) && b.querySelector('.tn-ava'), '画的是帮得最多的那位的脸和名字');
  b.click(); await go(600); const g = game.ui.way.goal();
  ok(g && g.id === 'pin:thank' && g.step.slot === 3 && game.world.guide.info().on, '点一下：路照到 TA 家门口');
  const at = game.world.guide.info(), own = game.state.slot; ok(own !== 3 && at.on, '不是照到自己家门口');
  done();
}
if (CASE === 'quiet') {
  const game = await enter(played((s) => { s.stats.harvested = 5; }), { ls: { 'town.today.v1': { seen: T0 - 30 * HOUR } }, book: [] }); await go(5000);
  ok(news().join() === 'pat' && $('[data-key="back:pat"] .tn-y-pips').children.length === game.rules.petView(game.state, game.now()).egg.need, '隔了一天，什么都没发生：窝里的蛋还等着摸，画着差几颗心');
  await game.act({ type: 'egg_pat' }); await go(2500); ok(!news().length, '摸过了，自己收起来'); game.ui.today.show(); ok(!news().length, '真的一样都没有：不出来');
  ok(!game.ui.isOpen(), '也没有别的东西弹出来'); done();
}
if (CASE === 'soon') {
  const st = played((s) => { s.plot.cells['2,5'] = { tilled: true, wetUntil: 0, crop: { id: 'turnip', plantedAt: T0 - DAY, at: T0 - DAY, grown: C.CROPS.turnip.growMs, harvests: 0 } }; s.staminaDay = R.dayIndex(T0); });
  await enter(st, { ls: { 'town.today.v1': { seen: T0 - HOUR } } }); await go(5000); ok(!news().length, '才走开一个钟头：不出来'); 
  ok(JSON.parse(win.localStorage.getItem('town.today.v1')).seen >= T0, '记下了这回来过'); done();
}
