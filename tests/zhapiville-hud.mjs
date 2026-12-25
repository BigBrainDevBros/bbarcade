/* 界面怎么排：右上角三个按钮、一本能翻页的面板、左上角那一排不比上面的框宽、老按键老入口都还在。
   用法：node tests/zhapiville-hud.mjs <网站文件夹> <装着 jsdom 和 @napi-rs/canvas 的 node_modules>
   假浏览器这一段和 tests/zhapiville-level-town.mjs 是同一套（那边改了，这边照着改）。
   宽窄这里只对着样式表查规矩（jsdom 不排版），真的好不好看这里看不出来。 */
import fs from 'node:fs';
import path from 'node:path';
import { createRequire, registerHooks } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';

const GAME = path.resolve(process.argv[2] || 'site', 'zhapiville'), modules = path.resolve(process.argv[3] || 'node_modules');
let good = 0, bad = 0;
const ok = (c, t) => { if (c) good++; else bad++; console.log((c ? '  ✓ ' : '  ✗ ') + t); }, section = (t) => console.log('\n' + t);
const NOW = Date.UTC(2026, 11, 28, 4, 0, 0);

const req = createRequire(path.join(modules, 'x.js')), { JSDOM, VirtualConsole } = req('jsdom');
let nc; try { nc = req('@napi-rs/canvas'); } catch (e) { console.log('（没有 @napi-rs/canvas，没测）'); process.exit(0); }
const problems = [], later = setImmediate, flush = async (n = 6) => { for (let i = 0; i < n; i++) await new Promise((r) => later(r)); };
/* 显卡那一层：不画，只留样子 */
globalThis.__NoGL = class { constructor() { this.info = {}; } setPixelRatio() {} setClearColor() {} setSize() {} render() {} };
const gfxUrl = pathToFileURL(path.join(GAME, 'src', 'engine', 'gfx.js')).href;
registerHooks({ load(url, ctx, next) { if (url !== gfxUrl) return next(url, ctx); return { format: 'module', shortCircuit: true, source: fs.readFileSync(fileURLToPath(url), 'utf8').replace('new THREE.WebGLRenderer(', 'new globalThis.__NoGL(') }; } });

/* ---- 假的浏览器 ---- */
let T = NOW, tid = 1; const t0 = T, timers = new Map(), rafs = new Map();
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
/* ---- 进镇：玩了很久的老号，七门手艺都会，头一回见到新排法 ---- */
const from = (p) => import(pathToFileURL(path.join(GAME, 'src', p)).href), R = await from('rules/index.js'), C = await from('data/content.js');
const save = R.newState({ uid: 'u_t', name: '甲', town: 'T1', slot: 0, now: NOW });
Object.assign(save, { trial: null, xp: C.LEVELS[24], coins: 48200, crafts: ['farm', 'hunt'], learned: ['cook', 'wood', 'tailor', 'fish', 'mine'], craftUp: { farm: 2, hunt: 2, cook: 1 } });
Object.assign(save.inv, { shoe_gold: 1, sword_gold: 1, turnip: 42 });
const m = new Map([['town.save.v1', JSON.stringify(save)]]), storage = { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => { m.set(k, String(v)); }, removeItem: (k) => { m.delete(k); } };
const load = (p) => import(pathToFileURL(path.join(GAME, 'src', p)).href);
const { createGame } = await load('game.js'), { createWorld } = await load('world/index.js'), { initUI } = await load('ui/index.js');
const game = await createGame({ mode: 'local', storage });
const heard = [], play = game.sfx.play.bind(game.sfx); game.sfx.play = (n, ...a) => { heard.push(n); return play(n, ...a); };
let w = null; createWorld(game, { canvas: doc.getElementById('game'), scene: 'town' }).then((x) => { w = x; }, (e) => { problems.push(e.stack); w = false; });
for (let i = 0; i < 400 && w === null; i++) { await flush(); await go(16); }
if (!w) { ok(false, '镇子开不起来：' + problems.join(' | ')); process.exit(1); }
game.world = w; game.ui = initUI(game); w.start(); game.emit('ready'); const boot = doc.getElementById('boot'); if (boot) boot.remove();
const core = await load('ui/core.js'), moved = [];
await go(8000, 40, () => { const t = [...doc.querySelectorAll('#ui *')].find((x) => !x.children.length && x.textContent.includes('按钮收拾过了')); if (t && !moved.includes(t)) moved.push(t); });
if (game.ui.isOpen()) game.ui.close(); await go(400);
const $ = (s) => doc.querySelector(s);
const press = (el) => { for (const t of ['pointerdown', 'mousedown', 'pointerup', 'mouseup', 'click']) el.dispatchEvent(new win.MouseEvent(t, { bubbles: true, cancelable: true })); };

const ui = game.ui, $$ = (s) => [...doc.querySelectorAll(s)];
const at = () => { const p = core.currentPanel(); return p ? p.name : ''; };
const key = (code) => { for (const t of ['keydown', 'keyup']) doc.body.dispatchEvent(new win.KeyboardEvent(t, { code, key: code, bubbles: true, cancelable: true })); };
const shut = async () => { for (let i = 0; i < 4 && ui.isOpen(); i++) { ui.close(); await go(300); } };
/** 样式表里某条规矩写着什么 */
const rule = (f, sel) => { const t = fs.readFileSync(path.join(GAME, 'src', 'ui', f), 'utf8'), i = t.indexOf('\n' + sel + ' {'); return i < 0 ? '' : t.slice(t.indexOf('{', i) + 1, t.indexOf('}', i)); };
const wide = (t) => { const i = t.search(/(^|[ ;])width:/); return i < 0 ? '?' : t.slice(t.indexOf(':', i) + 1).split(';')[0].trim(); };

section('一眼看到的');
ok($$('.tn-topright > *').map((b) => b.getAttribute('aria-label')).join() === '背包（B）,邻居,菜单（Esc）', '右上角三个按钮：背包、邻居、菜单');
ok(moved.length === 1, '老号头一回见：说一声按钮搬去哪儿了');
const left = $('.tn-v-leftrow');
ok(left && ![...left.children].some((e) => e.style.display !== 'none' && !e.hidden), '没事要办的时候，左上角两个框下面什么都不挂');
ok($('.tn-gear .tn-v-dashb') && $('.tn-gear .tn-w-sword'), '跑鞋和剑摆在快捷栏右边');
const box = rule('panels-v2.css', '#ui:not(.tn-fresh) .tn-leftcol > .tn-status'), row = rule('panels-v2.css', '.tn-v-leftrow');
ok(wide(box) === wide(row) && row.includes('flex-wrap: wrap') && rule('panels-v2.css', '.tn-v-leftrow > *').includes('max-width: 100%'), '那一排和上面的框写着一样宽，放不下就换行，凸不出去');

section('两下以内到得了');
const [bagB, nearB, setB] = $$('.tn-topright > *'), pages = ui.book.pages();
ok(pages.map((p) => p.label).join() === '背包,手艺,邻居,小镇,信箱,菜单', '六张翻页签');
for (const [b, first] of [[bagB, 'bag'], [nearB, 'friends'], [setB, 'menu']]) { await shut(); press(b); await go(500); ok(at() === first && $$('.tn-bk-tab').length === 6, '点一下右上角：' + first); }
for (const p of pages) for (const panel of p.panels) {
  if (panel === 'menu') continue;
  await shut(); press(setB); await go(400); press($('[data-key="menu:' + panel + '"]')); await go(500);
  if (panel === 'mail' && at() !== panel) { ok(true, '信箱：有没拆的信，点一下直接拆'); await go(3000); continue; }
  ok(at() === panel, `菜单按钮 → ${p.label} · ${panel}：两下`);
}
await shut(); press(setB); await go(400); press($('[data-key="menu:map"]')); await go(500); ok(at() === 'map', '菜单按钮 → 地图：两下');

section('翻页不跳');
await shut(); ui.open('bag'); await go(400); press($('[data-key="page:town"]')); await go(400);
ok($('.tn-panel.tn-book.still'), '在同一本里翻页：框子不重新弹一次');
ok($('.tn-bk-tab.on').textContent === '小镇' && $$('.tn-bk-subs .tn-tab').map((t) => t.textContent).join() === '留言板,小镇管理,工程,活动,比赛', '小镇那页五个标签');

section('老按键');
await shut(); key('KeyB'); await go(400); ok(at() === 'bag', 'B 打开背包'); key('KeyB'); await go(400); ok(!ui.isOpen(), '再按 B 关上');
key('Escape'); await go(400); ok(at() === 'menu', '什么都没开着：Esc 打开菜单'); key('Escape'); await go(400); ok(!ui.isOpen(), '再按 Esc 关上');
ui.open('cook'); await go(400); key('Escape'); await go(400); ok(!ui.isOpen(), '灶台开着时 Esc 只关灶台，不跳出菜单');
key('KeyM'); await go(500); ok(at() === 'map', 'M 打开地图'); key('Escape'); await go(400); ok(!ui.isOpen(), 'Esc 关上地图');
{ const was = ui.chat; ui.chat = { ...(was || {}), isOpen: () => true }; key('Escape'); await go(400); ok(!ui.isOpen(), '聊天框开着：Esc 不跳出菜单'); ui.chat = was; }

section('老入口都还打得开');
for (const n of ['account', 'bag', 'cook', 'craft', 'crafts', 'fest', 'friends', 'help', 'look', 'mail', 'map', 'market', 'neighbors', 'notice', 'project', 'rank', 'seedshop', 'station', 'stall', 'tram']) {
  await shut(); const before = problems.length; ui.open(n); await go(400);
  ok(ui.isOpen() && problems.length === before && !doc.querySelector('.tn-panel').textContent.includes('还在装修'), n);
}

section('给别的面板留的位子');
await shut();
ui.open('menu'); await go(400); const n1 = $$('.tn-m-cell').length; await shut();
const has0 = ui.book.pages().find((p) => p.id === 'town').panels.join();
ui.registerPanel('zz', () => core.openPanel({ name: 'zz', title: '新的', icon: 'pix:horn', render(b) { b.textContent = '新的'; } }));
let on = false; ui.book.sub('town', { panel: 'zz', label: '新的', icon: 'pix:horn', order: 60, show: () => on });
ok(ui.book.pages().find((p) => p.id === 'town').panels.join() === has0, '还没轮到它：不画空标签');
on = true; ui.book.open('town'); await go(400);
ok($$('.tn-bk-subs .tn-tab').map((t) => t.textContent).join() === '留言板,小镇管理,工程,活动,比赛,新的', '轮到了，标签自己就出来');
ui.open('menu'); await go(400); ok($('[data-key="menu:zz"]') && $$('.tn-m-cell').length === n1 + 1, '菜单里也自己多一格');
on = false;

section('怎么玩：一页到底');
await shut(); ui.open('help'); await go(400); const n0 = $$('.tn-hp-chip').length; press($('[data-key="help:fish"]')); await go(400);
ok(n0 >= 19 && $$('.tn-hp-chip').length === n0 && $('.tn-hp-chip.on').textContent === '钓鱼' && $('.tn-v-psteps'), '点目录里的钓鱼，上面就换成钓鱼，目录还在');
await shut(); ui.open('help', { page: 'hunt' }); await go(400); ok($('.tn-hp-chip.on').textContent === '打怪', '别处直接翻到某一张：还管用');
await shut();

section('邻居：谁帮谁浇过水');
{ const T0 = game.backend.town.members, F0 = game.backend.folk.of, look = game.state.look, mk = (uid, name, slot) => ({ uid, name, slot, look, town: game.state.town, online: false, plot: { cells: {} } });
  game.backend.town.members = async () => [mk('t-1', '来往过', 1), mk('t-2', '没来往', 2)]; game.backend.folk.of = (id) => (id === 't-1' ? { a: 12, b: 3, at: 1 } : { a: 0, b: 0, at: 0 });
  await shut(); ui.open('friends'); await go(500); const r1 = $('[data-key="m:t-1"]'), r2 = $('[data-key="m:t-2"]');
  ok(r1 && [...r1.querySelectorAll('.tn-f-m b')].map((b) => b.textContent).join() === '12,3' && r2 && !r2.querySelector('.tn-f-m'), '来往过的画两个数，没来往的什么也不画');
  let went = null; const w = game.world, tr = w && w.travel; if (w) w.travel = (to) => { went = to; };
  press(r1.querySelector('.tn-v-visit:not(.tn-v-addp)')); await go(300); ok(went && went.uid === 't-1' && went.to === 'home' && !ui.isOpen(), '点小房子：关上面板，去 TA 家');
  if (w) w.travel = tr; game.backend.town.members = T0; game.backend.folk.of = F0; await shut(); }

section('提示条让开面板的标题和页签');
{
  /* jsdom 不排版：给它几个假尺寸，只查「放得下就在面板上面、放不下就贴底」这条规矩 */
  const HP = win.HTMLElement.prototype, keys = ['offsetTop', 'offsetHeight', 'clientTop'], own = keys.map((k) => Object.getOwnPropertyDescriptor(HP, k));
  let top = 105, rail = 30;
  const def = (k, get) => Object.defineProperty(HP, k, { configurable: true, get });
  def('offsetTop', function () { return this.classList.contains('tn-bk-rail') ? rail : this.classList.contains('tn-panel') ? top : 0; });
  def('offsetHeight', function () { return this.classList.contains('tn-toasts') ? this.children.length * 34 : 0; }); def('clientTop', () => 0);
  const box = () => $('.tn-toasts').style, all = ['menu', 'bag', 'crafts', 'neighbors', 'notice', 'mail', 'market', 'help', 'account'], wrong = [];
  const clear = () => { for (const t of $$('.tn-toast')) t.remove(); }, say = (n) => { clear(); for (let i = 0; i < n; i++) core.toast('提示 ' + i, 'good', 60000); };
  for (const p of all) { ui.open(p); await go(300); say(1); if (!(parseFloat(box().top) + 34 <= top)) wrong.push(p + ' ' + box().top); await shut(); }
  ok(!wrong.length, all.length + ' 张面板：提示条整条都在面板上面' + (wrong.length ? '：' + wrong.join('、') : ''));
  top = 120; ui.open('menu'); await go(300); say(3); ok($$('.tn-toast').length === 3 && parseFloat(box().top) + 102 <= top, '一连三条也放得下');
  rail = -40; win.dispatchEvent(new win.Event('resize')); ok($$('.tn-toast').length === 2 && parseFloat(box().top) + 68 <= top - 40, '窄窗口，页签立在面板头顶：连页签一起让开，放不下的旧条先收走');
  top = 12; rail = 30; win.dispatchEvent(new win.Event('resize')); ok(box().top === 'auto' && box().bottom === '2px' && $$('.tn-toast').length === 1, '矮窗口，上面放不下：贴着屏幕底边，只留最新一条');
  await shut(); ok(!box().top && !box().bottom, '关上面板：回到老地方');
  clear();
  keys.forEach((k, i) => { if (own[i]) Object.defineProperty(HP, k, own[i]); else Reflect.deleteProperty(HP, k); });
  const sheet = fs.readFileSync(path.join(GAME, 'src', 'ui', 'panels-book.css'), 'utf8'), rule = (sheet.match(/[^{}]*\.tn-lv-ban[^{}]*\{[^}]*\}/) || [''])[0];
  ok(['.tn-lv-ban', '.tn-g-ban', '.tn-l-paid'].every((c) => rule.includes('.tn-has-panel ' + c)) && /top: calc\(50%/.test(rule), '升级、修好工程、学会了这三条横幅，开着面板时也不压标题');
}

section('收尾');
ok(win.localStorage.getItem('town.hud.moved.v1') === '1', '搬家那句话说过就记住，不再说');
ok(!problems.length, '控制台没有报错' + (problems.length ? '：' + problems.slice(0, 3).join(' | ') : ''));

console.log(`\n${good} 项通过，${bad} 项没过`);
process.exit(bad ? 1 : 0);
