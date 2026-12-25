/* 在镇里看等级（tests/zhapiville-level.mjs 的后半，由它叫起来）。
   假浏览器这一段和 tests/zhapiville-shoes-town.mjs 是同一套（那边改了，这边照着改）：真的 game.js、world、ui 装进 jsdom，显卡换成空的，钟是假的。
   好不好看、声音好不好听这里看不出来。 */
import fs from 'node:fs';
import path from 'node:path';
import { createRequire, registerHooks } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';

export default async function town({ GAME, modules, ok, section, mk, C, R, NOW }) {
  const req = createRequire(path.join(modules, 'x.js')), { JSDOM, VirtualConsole } = req('jsdom');
  let nc; try { nc = req('@napi-rs/canvas'); } catch (e) { console.log('（没有 @napi-rs/canvas，后半没测）'); return; }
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
  /* ---- 进镇：差 1 点经验到 5 级，脚边一块干地 ---- */
  const save = mk({ xp: C.LEVELS[4] - 1, crafts: ['farm', 'wood'], coins: 640, inv: { wood: 40, fiber: 40, kit2: 1 }, plot: { cells: { '1,1': { tilled: true, wetUntil: 0, crop: null }, '2,1': { tilled: true, wetUntil: 0, crop: null } } } }, '升级的');
  const m = new Map([['town.save.v1', JSON.stringify(save)]]), storage = { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => { m.set(k, String(v)); }, removeItem: (k) => { m.delete(k); } };
  const load = (p) => import(pathToFileURL(path.join(GAME, 'src', p)).href);
  const { createGame } = await load('game.js'), { createWorld } = await load('world/index.js'), { initUI } = await load('ui/index.js');
  const game = await createGame({ mode: 'local', storage });
  const heard = [], play = game.sfx.play.bind(game.sfx); game.sfx.play = (n, ...a) => { heard.push(n); return play(n, ...a); };
  let w = null; createWorld(game, { canvas: doc.getElementById('game'), scene: 'town' }).then((x) => { w = x; }, (e) => { problems.push(e.stack); w = false; });
  for (let i = 0; i < 400 && w === null; i++) { await flush(); await go(16); }
  if (!w) { ok(false, '镇子开不起来：' + problems.join(' | ')); return; }
  game.world = w; game.ui = initUI(game); w.start(); game.emit('ready'); const boot = doc.getElementById('boot'); if (boot) boot.remove();
  await go(1500); if (game.ui.isOpen()) game.ui.close(); await go(400);
  const $ = (s) => doc.querySelector(s), row = $('.tn-lv-row'), fill = row && row.querySelector('.tn-lv-bar i');
  const press = (el) => { for (const t of ['pointerdown', 'mousedown', 'pointerup', 'mouseup', 'click']) el.dispatchEvent(new win.MouseEvent(t, { bubbles: true, cancelable: true })); };

  section('左上角的等级和经验条');
  ok(row && $('.tn-status').firstElementChild === row && row.textContent.trim() === '4' && parseFloat(fill.style.width) > 95, '左上角第一行：4 级，条快满了，只有数字和条');

  section('升级那一下');
  heard.length = 0;
  let r = await game.act({ type: 'water', x: 1, y: 1 }); await go(120);
  ok(r.ok && row.textContent.trim() === '5' && parseFloat(fill.style.width) === 0, '浇一格水升到 5 级：徽章变 5，条从头来');
  ok($('.tn-lv-ban') && $('.tn-lv-ban').textContent.includes('升到 5 级') && $('.tn-lv-gots'), '横幅跳出来，写着能升级一门手艺');
  ok(heard.filter((x) => x === 'lvup').length === 1, '升级的声音响一次（走游戏自己的声音开关）');
  await go(6000); ok(!$('.tn-lv-ban'), '横幅自己收走');
  r = await game.act({ type: 'water', x: 2, y: 1 }); await go(60); ok(r.ok && !$('.tn-lv-ban') && parseFloat(fill.style.width) > 0, '平时加经验：条往前走，不跳横幅');

  section('选一门升级');
  press(row); await go(400);
  const card = (k) => $('[data-key="up:' + k + '"]'), go1 = (k) => card(k).querySelector('.tn-lv-go button'), big = (k) => card(k).querySelector('.tn-lv-big').textContent;
  const kinds = Object.keys(C.CRAFT_KINDS);
  ok(game.ui.isOpen() && kinds.every((k) => card(k) && go1(k)) && big('farm') === '1级' && big('fish') === '0级' && go1('fish').textContent === '升到 1 级' && go1('wood').textContent === '升到 2 级', '点左上角：七门都写着几级，没学过的是 0 级，都能升');
  press(go1('wood')); await go(500); ok(game.state.craftUp.wood === 1 && R.upPoints(game.state).left === 0 && big('wood') === '2级' && card('wood').querySelectorAll('.tn-lv-line').length === 2, '点锻造师：1 级到 2 级');
  ok(!$('.tn-lv-go') && $('.tn-lv-strip').textContent.includes('10 级再升一次'), '机会用完：按钮收走，写着 10 级再升一次');
  game.state.xp = C.LEVELS[14]; game.emit('state', game.state); await go(400); game.ui.close(); await go(400); press(row); await go(400);
  const twice = go1('fish'); press(twice); press(twice); await go(900);
  ok(game.state.learned.join() === 'fish' && R.upPoints(game.state).left === 1 && big('fish') === '1级' && game.state.crafts.join() === 'farm,wood', '点钓鱼：0 级到 1 级，原来两门不动；手快连点两下只花一次');
  ok($('.tn-v-craftsb').style.display === '' && $('.tn-v-craftsb').querySelectorAll('.tn-v-cfan > *').length === 3 && $('.tn-v-craftsb').textContent.startsWith('升级手艺'), '左上角的小条：还能再升一次，画着现在会的三门');
  press($('.tn-lv-swap button')); await go(400);
  const kept = $('[data-key="craft:fish"]'); ok(kept && kept.disabled && doc.querySelectorAll('.tn-v-ccard.on').length === 2, '换手艺：学会的那门不占位子，点不了');
  press([...doc.querySelectorAll('.tn-v-foot button')][0]); await go(300); ok(card('fish'), '不换了：回到每门几级');
  game.ui.close(); await go(400); game.ui.open('craft', { by: 'wood' }); await go(400);
  const q = C.CRAFTS.shoe_wood.in[0], want = R.needOf(game.state, C.CRAFTS.shoe_wood, q); ok(want < q.n && $('.tn-panel, [role=dialog]').textContent.includes('/' + want), `锻造台上写的是打过折的数（${q.n} → ${want}）`);
  game.ui.close(); await go(3000);
  for (const lv of [10, 30]) { const s = game.state; s.xp = C.LEVELS[lv - 1]; game.emit('state', s); game.emit('events', [{ type: 'levelup', level: lv }]); await go(2500, 33); }
  ok(row.textContent.trim() === '30' && parseFloat(fill.style.width) === 100, '30 级：条是满的');
  ok(problems.length === 0, '控制台没有报错' + (problems.length ? '：' + problems.slice(0, 4).join(' | ') : ''));
}
