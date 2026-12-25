#!/usr/bin/env node
/* 《扎啤小镇》的开头剧情和后面几封信（rules/story.js、ui/story.js、ui/opening.js、ui/letter.js、world/letters.js）。
   先测规则：五封信各要什么条件、夹着什么、坏存档；再把真的 game.js、world 和 ui 装进 jsdom，显卡那一层换成空的，钟是假的，一帧一帧推着走。
   画得好不好看、声音好不好听，这里看不出来，要开真浏览器。
   用法：node tests/zhapiville-story.mjs <放了《扎啤小镇》的网站文件夹或游戏文件夹> <node_modules>
   每一种人单独开一个进程（--case 名字）。 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { createRequire, registerHooks } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';

let GAME = path.resolve(process.argv[2] || ''); if (!fs.existsSync(path.join(GAME, 'src/ui/opening.js'))) GAME = path.join(GAME, 'zhapiville');
const modules = path.resolve(process.argv[3] || 'node_modules'), at = process.argv.indexOf('--case'), CASE = at > 0 ? process.argv[at + 1] : null, FILE = at > 0 ? process.argv[at + 2] : null;
if (!fs.existsSync(path.join(GAME, 'src/ui/opening.js'))) { console.error('用法：node tests/zhapiville-story.mjs <游戏文件夹> <node_modules>'); process.exit(2); }
let pass = 0, fail = 0;
const ok = (c, what) => { if (c) { pass++; console.log('  ✓ ' + what); } else { fail++; console.log('  ✗ ' + what); } };

if (!CASE) {
  const R = await import(pathToFileURL(path.join(GAME, 'src/rules/index.js')).href), S = R.CONTENT.STORY, NOW = Date.parse('2026-12-24T15:00:00+08:00');
  const st = (stats, more) => { const s = R.newState({ uid: 'u_story', name: '小禾', now: NOW }); Object.assign(s.stats, stats); return Object.assign(s, more); };
  const read = (s, id) => { const r = R.apply(s, { type: 'story_read', id }, NOW); return { ok: r.ok, state: r.state, ev: r.events || [], code: r.error && r.error.code }; };
  const open = (s) => R.storyView(s).list.filter((c) => c.open).map((c) => c.id).join();
  console.log('五封信的条件');
  ok(S.length === 5 && S[0].id === 'arrive' && S[0].text.length === 4 && !S[0].gift, '五封，第一封是开头那封：四句话，不夹东西');
  ok(open(st({})) === 'arrive' && R.storyView(st({})).unread === null, '新号：只有开头那封，信箱里没有新的');
  const steps = [['hatched', { hatched: 1 }], ['stars', { hatched: 1, parties: 3 }], ['slime', { hatched: 1, parties: 8 }], ['awake', { hatched: 3, parties: 15 }]];
  for (const [i, [id, need]] of steps.entries()) {
    const less = Object.fromEntries(Object.entries(need).map(([k, n]) => [k, S.find((c) => c.id === id).need[k] ? n - 1 : n]));
    const had = { story: { read: S.slice(0, i + 1).map((c) => c.id) } };
    ok(R.storyView(st(need, had)).unread === id && R.storyView(st(less, had)).unread !== id && read(st(less, had), id).code === 'no_letter', '「' + id + '」：做到了才来，差一点看不了');
  }
  ok(open(st({ parties: 15 })) === 'arrive', '没破过壳：后面几封都等着，一封一封按顺序来');
  console.log('信里夹的东西');
  { let s = st({ hatched: 3, parties: 15 }, { story: { read: ['arrive'] } }); const c0 = s.coins, order = []; let eggs = [];
    for (let i = 0; i < 9; i++) { const id = R.storyView(s).unread; if (!id) break; const r = read(s, id); order.push(id); eggs = eggs.concat(r.ev.filter((e) => e.type === 'egg_gain').map((e) => e.kind)); s = r.state; }
    ok(order.join() === 'hatched,stars,slime,awake', '一封看完才轮到下一封'); ok(s.coins === c0 + 160 && eggs.join() === 'star,gold', '六十、一百铜板，一颗星星蛋，一颗金蛋');
    const n = JSON.stringify([s.coins, s.pet]); for (const id of order) { const r = read(s, id); ok.bad = ok.bad || !r.ok; s = r.state; } ok(!ok.bad && JSON.stringify([s.coins, s.pet]) === n, '再看多少遍都行，东西只给一次'); }
  ok(read(st({}), 'nope').code === 'no_letter' && read(st({}), '__proto__').code === 'no_letter', '没有的信：不行');
  { const bad = [null, 5, 'x', [], { read: 'arrive' }, { read: [1, null, {}, 'nope', 'arrive', 'arrive', 'hatched'] }, { read: { length: 9 } }, { list: 1 }].filter((v) => { const s = R.migrate ? R.migrate({ ...st({}), story: v }, NOW) : R.apply({ ...st({}), story: v }, { type: 'story_read', id: 'arrive' }, NOW).state, q = s.story; return !q || !Array.isArray(q.read) || q.read.some((x) => !S.some((c) => c.id === x)) || new Set(q.read).size !== q.read.length; });
    ok(!bad.length, '写坏的存档都洗得干净 ' + (bad.length ? JSON.stringify(bad) : '')); }
  ok(S.every((c) => c.text.every((t) => t.length <= 22)), '每句话都短');

  const tmp = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'zv-story-')), 'save.json');
  const run = (id) => new Promise((done) => { const p = spawn(process.execPath, [fileURLToPath(import.meta.url), GAME, modules, '--case', id, tmp]); let out = '', err = ''; p.stdout.on('data', (d) => { out += d; }); p.stderr.on('data', (d) => { err += d; }); const t = setTimeout(() => p.kill(), 120e3); p.on('close', (code) => { clearTimeout(t); done({ out, err, code }); }); });
  const show = (name, r) => { console.log(name); const lines = r.out.split('\n').filter((l) => /^ {2}[✓✗]/.test(l)); for (const l of lines) { console.log(l); if (l.includes('✓')) pass++; else fail++; } if (r.code !== 0 && !lines.some((l) => l.includes('✗')) || !lines.length) ok(false, '没跑完：' + r.err.slice(-500)); };
  const list = [['step', '新号第一次进来'], ['again', '刷新'], ['auto', '什么都不按'], ['skip', '跳过'], ['half', '看到一半刷新'], ['old', '老号'], ['wild', '一进来在野外'], ['replay', '再看一遍开头'], ['mail', '后面几封信'], ['still', '系统里关了动画'], ['noart', '图取不到'], ['broken', '脚本出错'], ['hang', '名字交上去没回音']], got = {};
  const line = async (ids) => { for (const id of ids) got[id] = await run(id); };       /* 三个三个地跑，别把机器占满；again 要用 step 留下的存档，排在它后头 */
  await Promise.all([line(['step', 'again', 'skip', 'half']), line(['mail', 'old', 'still', 'noart', 'broken']), line(['replay', 'auto', 'wild', 'hang'])]);
  for (const [id, name] of list) show(name, got[id]);
  fs.rmSync(path.dirname(tmp), { recursive: true, force: true });
  console.log(`\n${pass} 项通过，${fail} 项没过`); process.exit(fail ? 1 : 0);
}

// ===================================================================== 假的浏览器（和 zhapiville-today.mjs 同一套，那边改了这边照着改）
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
  requestAnimationFrame: (fn) => { const id = tid++; rafs.set(id, fn); return id; }, cancelAnimationFrame: (id) => rafs.delete(id), matchMedia: (q) => ({ matches: CASE === 'still' && /reduced-motion/.test(q), media: q, addEventListener() {}, removeEventListener() {} }),
  getComputedStyle: win.getComputedStyle.bind(win), addEventListener: win.addEventListener.bind(win), removeEventListener: win.removeEventListener.bind(win), CSS: { escape: (s) => String(s) },
  fetch: async (u) => { const f = CASE === 'noart' && /intro\.json/.test(u) ? '/没有' : fileOf(String(u)); return fs.existsSync(f) ? { ok: true, status: 200, json: async () => JSON.parse(fs.readFileSync(f, 'utf8')), text: async () => fs.readFileSync(f, 'utf8') } : { ok: false, status: 404, json: async () => null }; },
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

// ===================================================================== 进镇
const R = await mod('rules/index.js'), C = R.CONTENT, L = await mod('guide/lessons.js');
const m = new Map(), storage = { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => { m.set(k, String(v)); }, removeItem: (k) => { m.delete(k); } };
const $ = (q) => doc.querySelector(q), $$ = (q) => [...doc.querySelectorAll(q)], html = doc.documentElement;
const played = (stats, more) => { const s = R.newState({ uid: 'u_vet', name: '小禾', town: 'T1', slot: 0, now: T0 - 6 * DAY }); Object.assign(s, { xp: 900, crafts: ['farm', 'wood'], trial: null, coins: 400 }); s.stats = { ...s.stats, harvested: 40, fished: 12, sold: 30, cooked: 9, ...stats }; s.plot = { cells: {} }; return Object.assign(s, more); };
async function enter(st, { ls = {}, scene = 'town', hook } = {}) {
  if (st) storage.setItem('town.save.v1', JSON.stringify(st)); for (const [k, v] of Object.entries(ls)) win.localStorage.setItem(k, typeof v === 'string' ? v : JSON.stringify(v));
  const { createGame } = await mod('game.js'), { createWorld } = await mod('world/index.js'), { initUI } = await mod('ui/index.js');
  const game = await createGame({ mode: 'local', storage }); let w = null;
  createWorld(game, { canvas: doc.getElementById('game'), scene }).then((x) => { w = x; }, (e) => { problems.push(e.stack); w = false; });
  for (let i = 0; i < 400 && w === null; i++) { await flush(); await go(16, null, 16); }
  if (!w) { ok(false, '镇子开不起来：' + problems.join(' | ')); process.exit(1); }
  game.world = w; game.acts = []; const real = game.act.bind(game); game.act = (a) => { game.acts.push(a.type); return game.no && a.type === 'set_name' && game.no[a.name] ? game.no[a.name]() : real(a); };
  if (hook) hook(game); game.ui = initUI(game); w.start(); game.emit('ready'); const b = doc.getElementById('boot'); if (b) b.remove(); await Promise.race([game.ui.ready, go(3000)]); await go(200); return game;
}
const layer = () => $('#story'), shot = () => (layer() ? layer().dataset.shot : null);
const type = (v) => { const i = $('.tn-op-in'); i.value = v; i.dispatchEvent(new win.Event('input', { bubbles: true })); };
const hit = async (code) => { const t = doc.activeElement || doc.body; t.dispatchEvent(new win.KeyboardEvent('keydown', { code, key: code, bubbles: true, cancelable: true })); await go(60); t.dispatchEvent(new win.KeyboardEvent('keyup', { code, key: code, bubbles: true, cancelable: true })); };
const over = (game) => !game.ui.story.playing() && !layer() && !$('.tn-op-tint') && !html.classList.contains('tn-story-on');
const canMove = async (game) => { const x = game.world.player.x; key('KeyA'); await go(500); key('KeyA', false); await go(100); return Math.abs(game.world.player.x - x) > 8; };
const done = () => { ok(!problems.length, '一路没有报错' + (problems.length ? '：' + problems.slice(0, 2).join(' | ') : '')); process.exit(fail ? 1 : 0); };

if (CASE === 'step') {
  win.TOWN_LOGIN = '小溪'; const game = await enter(null), at0 = game.world.player.x; game.no = { 坏名字: async () => ({ ok: false, error: { code: 'bad_name', msg: '这个名字不能用，换一个吧' } }) };
  ok(game.ui.story.playing() && shot() === 'tram' && html.classList.contains('tn-story-on'), '自己放起来，第一幕是末班电车');
  await go(500); key('KeyA'); await go(400); key('KeyA', false); for (const k of ['KeyB', 'KeyT', 'KeyG', 'KeyM', 'Digit2']) await hit(k);
  ok(game.world.player.x === at0 && !$('.tn-panel') && game.tool !== 'hoe' && !$('.tn-l-strip:not([hidden])'), '放着的时候：人不动、快捷键不管用、不上课');
  ok(!!$('.tn-op-skip') && !$('.tn-op-skip').hidden && /跳过/.test($('.tn-op-skip').textContent) && $$('.tn-op-skip canvas, .tn-op-skip svg, .tn-op-skip i').length > 0, '右上角一直有“跳过”，画着图标');
  ok(shot() === 'tram', '乱按不会往下走'); const seen = [shot()], put = (s) => { if (s !== seen[seen.length - 1]) seen.push(s); };
  await hit('Space'); await go(300); put(shot()); layer().dispatchEvent(new win.MouseEvent('pointerdown', { bubbles: true, cancelable: true })); await go(300); put(shot()); await hit('Enter'); await go(300); put(shot());
  ok(seen.join() === 'tram,face,home,letter', '空格、点一下、回车，都快进一步：' + seen.join(' → '));
  const lines = []; for (let i = 0; i < 5; i++) { await hit('Space'); await go(120); lines.push(shot() === 'letter' ? $$('.tn-ls-l.on').length : 'x'); }
  ok(lines.includes(1) && lines.includes(2) && lines.includes(3) && lines.includes(4) && $$('.tn-ls-l').map((x) => x.textContent).join() === C.STORY[0].text.join(), '信一句一句出来，四句一句不落 ' + lines);
  for (let i = 0; i < 3 && shot() === 'letter'; i++) { await hit('Space'); await go(120); } await go(700);
  const box = $('.tn-op-in'); ok(shot() === 'name' && box && box.value === '小溪' && +box.getAttribute('maxlength') === 24 && doc.activeElement === box, '写门牌：先垫着登录名，最长二十四个字，光标在里面');
  ok(!game.acts.includes('set_name') && game.state.name === '新来的', '没点头之前不会自己用登录名');
  await hit('KeyB'); await hit('Space'); await hit('Escape'); await go(200); ok(shot() === 'name' && !$('.tn-panel') && !game.acts.some((a) => a !== 'set_look'), '在框里打字：不会开背包，也不会跳走');
  type(''); await hit('Enter'); await go(100); ok(shot() === 'name' && !$('.tn-op-bad').hidden, '空着不行：「' + $('.tn-op-bad').textContent + '」');
  type('坏名字'); ok($('.tn-op-bad').hidden, '一动手改，提示就收起来'); await hit('Enter'); await go(200);
  ok(shot() === 'name' && !$('.tn-op-bad').hidden && $('.tn-op-bad').textContent.length <= 10 && $('.tn-op-in').value === '坏名字', '不能用的名字：「' + $('.tn-op-bad').textContent + '」，留在这儿换一个');
  type('a<b'); await hit('Enter'); await go(200); ok(shot() === 'name' && !$('.tn-op-bad').hidden, '规则不认的字也一样');
  $('.tn-op-dice').click(); await go(60); ok($('.tn-op-in').value && $('.tn-op-in').value !== 'a<b', '骰子随便起一个：' + $('.tn-op-in').value);
  $('.tn-op-in').blur(); type(''); await hit('Enter'); await go(60); ok(!$('.tn-op-bad').hidden && doc.activeElement === $('.tn-op-in'), '光标不在框里按回车：也算，光标回到框里');
  type('小麦'); $('.tn-op-ok').click(); await go(300); ok(game.state.name === '小麦', '好名字：写上了'); await go(900); ok(shot() === 'dawn', '天亮');
  await go(6000, () => over(game)); ok(over(game) && doc.activeElement === doc.body, '收干净了，焦点还给游戏');
  await go(600); ok(game.state.story.read.join() === 'arrive' && JSON.parse(win.localStorage.getItem('town.story.v1')).seen === 1, '记下看过了：存档一份，这台设备一份');
  ok($('.tn-l-strip:not([hidden])') && /萝卜/.test($('.tn-l-text').textContent) && !game.ui.isOpen(), '新手课马上开始：' + $('.tn-l-text').textContent);
  ok(L.brandNew(game.state) && game.world.scene === 'town', '人还在自己家门口，什么都没被动过'); ok(await canMove(game), '能走了');
  await go(3000); fs.writeFileSync(FILE, JSON.stringify({ save: [...m], ls: Object.fromEntries(Object.keys(win.localStorage).map((k) => [k, win.localStorage.getItem(k)])) })); done();
}
if (CASE === 'again') {
  const f = JSON.parse(fs.readFileSync(FILE, 'utf8')); for (const [k, v] of f.save) m.set(k, v); const game = await enter(null, { ls: f.ls }); await go(1200);
  ok(over(game) && game.state.name === '小麦' && game.state.xp === 0, '同一个号再进来：不再放'); ok($('.tn-l-strip:not([hidden])'), '接着上课'); ok(await canMove(game), '能走'); done();
}
if (CASE === 'auto') {
  const game = await enter(null), t0 = T, seen = []; await go(30e3, () => { const s = shot(); if (s && s !== seen[seen.length - 1]) seen.push(s); return s === 'name'; });
  const a = T - t0; ok(seen.join() === 'tram,face,home,letter,name', '自己一幕一幕放：' + seen.join(' → ')); await go(9000); ok(shot() === 'name', '在门牌这里等着，不催'); ok($('.tn-op-in').value === '' && $('.tn-op-in').placeholder, '没有登录名：框是空的');
  type('小满'); await hit('Enter'); const t1 = T; await go(9000, () => over(game)); ok(over(game) && a + T - t1 < 21e3, '不算写名字，一共 ' + ((a + T - t1) / 1000).toFixed(1) + ' 秒'); done();
}
if (CASE === 'skip') {
  const game = await enter(null); await go(300); $('.tn-op-skip').click(); await go(700); ok(shot() === 'name' && $('.tn-op-in'), '点“跳过”：直接到门牌，名字还是要问'); ok($('.tn-op-skip').hidden, '到了这一步就没有可跳的了');
  type('小满'); await hit('Enter'); await go(9000, () => over(game)); await go(300); ok(over(game) && game.state.name === '小满' && game.state.story.read.join() === 'arrive', '写完就进镇，也算看过了'); ok(await canMove(game), '能走'); done();
}
if (CASE === 'half') { const game = await enter(null, { ls: { 'town.story.v1': { v: 1, seen: 1 } } }); await go(600); ok(shot() === 'name', '看过了、名字还没写：直接写门牌，不从头放'); type('小满'); await hit('Enter'); await go(9000, () => over(game)); await go(200); ok(over(game) && game.state.story.read.join() === 'arrive', '写完进镇'); done(); }
if (CASE === 'old') {
  const s = played(); delete s.story; const game = await enter(s), before = game.acts.length; await go(3000); ok(over(game) && !before && !game.acts.includes('story_read'), '玩过的号：不放，也不碰存档'); ok($('.tn-m-badge') && $('.tn-m-badge').hidden && !game.ui.isOpen(), '没有新信：没有跳着的信封，也不弹东西'); ok(await canMove(game), '能走'); done();
}
if (CASE === 'wild') { const game = await enter(null, { scene: 'wild' }); await go(1200); ok(over(game), '不在镇上：不放'); ok(game.ui.story.replay() === false && over(game), '在野外点“再看一遍”：也不放，说一句'); done(); }
if (CASE === 'replay') {
  const game = await enter(played({ hatched: 1 })); await go(500); const s0 = JSON.stringify(game.state), l0 = win.localStorage.getItem('town.story.v1'); game.acts.length = 0;
  const fun = game.world.party.fun, v0 = fun.view; fun.view = () => ({ ...v0.call(fun), phase: 'play' }); ok(game.ui.story.replay() === false && over(game), '敲钟玩着一局：不放'); fun.view = v0;
  game.ui.open('help'); await go(300); const b = $$('.tn-panel .tn-btn').find((x) => /再看一遍开头/.test(x.textContent)); ok(!!b, '“怎么玩”里有「再看一遍开头」'); if (b) b.click(); await go(500);
  ok(game.ui.story.playing() && !$('.tn-panel') && shot() === 'tram', '面板收起来，从头放');
  const seen = []; let asked = 0; await go(30e3, () => { const s = shot(); if (s && s !== seen[seen.length - 1]) seen.push(s); if ($('.tn-op-in')) asked++; return over(game); });
  ok(seen.join() === 'tram,face,home,letter,plate,dawn' && !asked, '一样的几幕，不问名字，牌子上已经写着了'); await go(300);
  ok(over(game) && JSON.stringify(game.state) === s0 && !game.acts.length && win.localStorage.getItem('town.story.v1') === l0, '存档一个字没动'); ok(await canMove(game), '放完能走');
  game.ui.story.replay(); await go(500); await hit('Escape'); await go(200); ok(over(game), '再看的时候按 Esc：马上回来');
  game.ui.story.replay(); await go(500); fun.view = () => ({ ...v0.call(fun), phase: 'play' }); await go(900); ok(over(game), '看着看着有人敲钟了：自己收掉，不耽误'); fun.view = v0; done();
}
if (CASE === 'mail') {
  const game = await enter(played({}, { story: { read: ['arrive'] } })), row = () => $('.tn-v-leftrow .tn-m-badge'), use = async () => { await hit('KeyE'); await go(300); }; await go(500);
  ok(row() && row().hidden, '没有新信'); game.ui.mail(); await go(300); ok($('.tn-m-rack') && $$('.tn-m-env.ghost').length === 4 && $$('.tn-m-env.ghost .tn-m-hint canvas').length >= 4 && !/\d/.test($('.tn-m-rack').textContent), '信箱：没到的四封是影子，旁边画着要去干嘛，没有数字');
  ok($('.tn-m-env.mayor') && $$('.tn-m-env.read').length === 1, '镇长的信在上面一格，开头那封能再看'); $('.tn-m-env.mayor').click(); await go(300); ok(!!$('.tn-v-letter'), '镇长的信没丢，点开还是那封'); game.ui.close(); await go(300);
  game.state.stats.hatched = 1; game.emit('state', game.state); await go(300); ok(!row().hidden && $$('.tn-toast').some((x) => /信/.test(x.textContent)), '破了壳：左上角的小信封跳起来了');
  { const p = (await mod('world/maps.js')).buildTown().spots.find((s) => s.kind === 'mailbox' && s.slot === game.state.slot); game.world.walkTo(p.x + 2, p.y + 12); await go(4000); await press('KeyW'); let h = null; await go(8000, () => { h = game.world.hint(); return h && /拆信/.test(h.text); }); if (h && /拆信/.test(h.text)) { ok(true, '走到自家信箱：写着「拆信」'); await use(); } else { ok(false, '走到自家信箱：没有「拆信」 ' + JSON.stringify(h)); game.ui.mail(); } }
  const c0 = game.state.coins; ok(!!$('.tn-ls.big') && $$('.tn-ls-l.on').length < 3, '按 E：直接拆开那一封，一句一句出来'); await go(9000, () => !$('.tn-m-gift').hidden);
  ok(!$('.tn-m-gift').hidden && /60/.test($('.tn-m-gift').textContent) && game.state.coins === c0 + 60, '看完，铜板掉出来：' + $('.tn-m-gift').textContent); ok(row().hidden && game.state.story.read.join() === 'arrive,hatched', '小信封收起来了');
  game.ui.close(); await go(300); game.ui.open('story', { id: 'hatched' }); await go(1500); ok($$('.tn-ls-l.on').length === 3 && $('.tn-m-gift').hidden && game.state.coins === c0 + 60, '再看一遍：字都在，不再给钱'); game.ui.close(); await go(200);
  Object.assign(game.state.stats, { hatched: 3, parties: 15 }); game.state.story.read = ['arrive', 'hatched', 'stars', 'slime']; game.emit('state', game.state); await go(200); row().click(); await go(500); ok($('.tn-ls-plate') && $('.tn-ls-plate').textContent === '小禾', '最后一封：画里的门牌上是你的名字');
  $('.tn-m-sheet').dispatchEvent(new win.MouseEvent('click', { bubbles: true })); await go(1200); ok(!$('.tn-m-gift').hidden && /蛋/.test($('.tn-m-gift').textContent), '点一下全出来，一颗蛋掉出来：' + $('.tn-m-gift').textContent);
  game.ui.close(); await go(200); game.ui.open('story', { id: 'nope' }); await go(200); ok(!!$('.tn-ls'), '叫不出名字的信：给他看能看的'); game.ui.close(); done();
}
if (CASE === 'still') {
  const game = await enter(null); await go(300); ok(shot() === 'tram' && layer().classList.contains('still'), '静止的几张画'); await hit('Space'); await go(300); await hit('Space'); await go(300); await hit('Space'); await go(300);
  ok(shot() === 'letter' && $$('.tn-ls-l.on').length === 4, '信上四句一起摆出来'); await hit('Space'); await go(300); ok(shot() === 'name', '再点就到门牌'); type('小满'); await hit('Enter'); await go(6000, () => over(game)); ok(over(game) && await canMove(game), '写完进镇，能走'); done();
}
if (CASE === 'noart') { const game = await enter(null); await go(7000, () => shot() === 'name'); ok(shot() === 'name' && $('.tn-op-in'), '没有图：不放画，名字照样能写'); type('小满'); await hit('Enter'); await go(6000, () => over(game)); problems.splice(0, problems.length, ...problems.filter((x) => !/intro/.test(x))); ok(over(game) && game.state.name === '小满' && await canMove(game), '进得了镇，能走'); done(); }
if (CASE === 'broken') {
  const warn = console.warn; let said = 0; console.warn = (...a) => { if (/开头没放成/.test(a.join(' '))) said++; else warn(...a); };
  const game = await enter(null, { hook: (g) => { g.world.charAnims = () => { throw new Error('坏了'); }; } }); await go(9000, () => over(game)); ok(over(game) && said === 1, '半路出错：马上收掉，直接进游戏'); await go(300); ok(game.state.story.read.join() === 'arrive' && $('.tn-l-strip:not([hidden])'), '不会下回又卡在同一个地方，课照上'); ok(await canMove(game), '能走'); done();
}
if (CASE === 'hang') { const game = await enter(null); game.no = { 小满: () => new Promise(() => {}) }; await hit('Escape'); await go(600); type('小满'); await hit('Enter'); await go(9000); ok(shot() === 'name' && !$('.tn-op-bad').hidden, '八秒没回音：「' + $('.tn-op-bad').textContent + '」'); await hit('Enter'); await go(14e3, () => over(game)); ok(over(game) && await canMove(game), '再试还是没回音：先放人进去玩'); done(); }
ok(false, '没有这一种：' + CASE); process.exit(1);
