/* 在镇里跑（tests/zhapiville-shoes.mjs 的后半，由它叫起来）。
   把真的 game.js、world/index.js 和 ui/index.js 装进 jsdom，画布用 @napi-rs/canvas，显卡那一层换成空的，钟是假的：一帧一帧推着走。
   走路、碰撞、出口、别人的平滑、按键和界面都是真代码；好不好看、真键盘的手感这里看不出来（那要开真浏览器）。 */
import fs from 'node:fs';
import path from 'node:path';
import { createRequire, registerHooks } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';

export default async function town({ GAME, modules, ok, section, mkSave, device, C, clock }) {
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
  const up = () => { for (const k of ['KeyW', 'KeyA', 'KeyS', 'KeyD', 'ShiftLeft', 'ShiftRight', 'KeyE']) key(k, false); };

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

  section('在镇里：走路和跑的快慢');
  const speed = async (keys, ms = 1000, dt = 16) => { put(road.x, road.y); for (const k of keys) key(k); const x0 = me.x, y0 = me.y, a = T; await go(ms, dt); const v = Math.hypot(me.x - x0, me.y - y0) / ((T - a) / 1000); up(); await go(60); return v; };
  const near = (v, want, tol = 0.03) => Math.abs(v - want) <= want * tol;
  wear(null); let v = await speed(['KeyD']); ok(near(v, C.MOVE.walk), `不按 Shift：${v.toFixed(0)} 像素/秒`);
  const told = () => doc.body.textContent.split('没有跑鞋').length - 1;
  v = await speed(['ShiftLeft', 'KeyD']); ok(near(v, C.MOVE.walk * C.MOVE.jog), `没有鞋按 Shift：${v.toFixed(0)}`);
  const first = told(); await go(8000); await speed(['ShiftLeft', 'KeyD'], 400); ok(first === 1 && told() === 0, '没有鞋第一次按 Shift：提醒去锻造台，只说一次');
  const seen = [];
  for (const [id, s] of Object.entries(C.SHOES)) { wear(id); await go(50); const a = await speed(['KeyD']), b = await speed(['ShiftLeft', 'KeyD'], 1000); seen.push(near(a, C.MOVE.walk) && near(b, C.MOVE.walk * s.run)); ok(seen[seen.length - 1], `${s.name}：平时 ${a.toFixed(0)}，按住 Shift ${b.toFixed(0)}（×${s.run}）`); }
  v = await speed(['ShiftRight', 'KeyD'], 1000, 50); ok(near(v, C.MOVE.walk * 2, 0.06), `画面卡到一秒 20 帧、按右边的 Shift，也一样快：${v.toFixed(0)}`);
  put(road.x, road.y); key('ShiftLeft'); w.walkTo(road.x + 300, road.y); let took = T; await go(4000, 16, () => Math.abs(me.x - road.x - 300) < 4 && !me.moving); took = (T - took) / 1000; up();
  ok(Math.abs(me.x - road.x - 300) < 4 && took < 2.3, `点地面走，按住 Shift 也是跑：300 像素用了 ${took.toFixed(1)} 秒`);

  section('在镇里：穿墙、出口');
  const steps = [], DIR = [['KeyD'], ['KeyA'], ['KeyW'], ['KeyS'], ['KeyD', 'KeyW'], ['KeyD', 'KeyS'], ['KeyA', 'KeyW'], ['KeyA', 'KeyS']];
  for (const name of ['town', 'wild', 'wild2', 'wild3', 'plaza', 'home']) {
    w.goto(name); await go(400); let hits = 0, runs = 0, bad = null; const sc = cur(), home = w.scene;
    if (home !== name) { ok(false, name + ' 去不了'); continue; }
    for (let i = 0; i < 70; i++) {
      const a = (i * 0.618034) % 1, b = (i * 0.754877) % 1; let x = 20 + a * (sc.pxW - 40), y = 20 + b * (sc.pxH - 40), k = 0;
      while (blocked(x, y) && k++ < 60) { x = (x + 37) % sc.pxW; y = (y + 23) % sc.pxH; } if (blocked(x, y)) continue;
      put(x, y); runs++; key('ShiftLeft'); for (const c of DIR[i % 8]) key(c); let px = me.x, py = me.y;
      await go(600, 50, () => { if (w.scene !== home) return true; const n = Math.ceil(Math.hypot(me.x - px, me.y - py)); if (n > 14) { px = me.x; py = me.y; return false; } for (let j = 0; j <= n; j++) { const qx = px + ((me.x - px) * j) / (n || 1), qy = py + ((me.y - py) * j) / (n || 1); if (blocked(me.x, me.y) || (blocked(qx, py) && blocked(qx, me.y) && blocked(px, qy) && blocked(me.x, qy))) { hits++; bad = bad || [px, py, me.x, me.y]; break; } } px = me.x; py = me.y; return false; });
      up(); if (w.scene !== home) { await go(500); w.goto(home); await go(400); }
    }
    steps.push([name, runs, hits, bad]);
  }
  ok(steps.length === 6 && steps.every((s) => s[1] > 30 && s[2] === 0), '六个地方各处乱跑（金翅靴、一秒 20 帧）：没有卡进墙里、没有穿过去' + (steps.some((s) => s[2]) ? JSON.stringify(steps.filter((s) => s[2])) : `（${steps.reduce((n, s) => n + s[1], 0)} 段）`));
  /* 每个出口：从里面朝它跑，都出得去 */
  const outs = [];
  for (const name of ['town', 'wild', 'wild2', 'wild3', 'home']) for (let e = 0; ; e++) {
    w.goto(name); await go(400); const ex = cur().map.exits[e]; if (!ex) break;
    const d = { left: [-1, 0, 'KeyA'], right: [1, 0, 'KeyD'], up: [0, -1, 'KeyW'], down: [0, 1, 'KeyS'] }[ex.dir], cx = (ex.x0 + ex.x1) / 2, cy = (ex.y0 + ex.y1) / 2;
    for (const off of [0, 1.3, 2.7, 4.1]) {
      if (w.scene !== name) { w.goto(name); await go(400); }
      put(d[0] ? cx - d[0] * (30 + off) : cx, d[1] ? cy - d[1] * (30 + off) : cy); if (blocked(me.x, me.y)) put(d[0] ? cx - d[0] * (20 + off) : cx, d[1] ? cy - d[1] * (20 + off) : cy);
      key('ShiftLeft'); key(d[2]); await go(1500, 50, () => w.scene !== name); up(); outs.push([name + '→' + ex.to, w.scene === ex.to]); await go(500);
    }
  }
  ok(outs.length >= 24 && outs.every((o) => o[1]), `${outs.length / 4} 个出口都跑得出去` + (outs.some((o) => !o[1]) ? '：' + outs.filter((o) => !o[1]).map((o) => o[0]).join('，') : ''));

  section('在镇里：Shift 不碍别的事');
  w.goto('town'); await go(500); wear('shoe_gold');
  const chip = doc.querySelector('.tn-v-dashb'); put(road.x, road.y); key('ShiftLeft'); await go(200); ok(chip && !chip.classList.contains('on') && me.x === road.x, '光按 Shift 不动，快捷栏旁边的鞋不亮');
  key('KeyD'); await go(200); ok(chip.classList.contains('on') && sent[sent.length - 1].run === 1 && sent[sent.length - 1].shoe === 4, '一跑就亮，也报给别人了');
  key('ShiftLeft', false); await go(200); ok(!chip.classList.contains('on') && sent[sent.length - 1].run === 0, '松开就灭，接着走');
  up(); key('ShiftLeft'); key('ShiftRight'); shifted = false; doc.body.dispatchEvent(new win.KeyboardEvent('keyup', { code: 'ShiftLeft', key: 'Shift', shiftKey: false, bubbles: true })); put(road.x, road.y); key('KeyD'); let x0 = me.x; await go(1000); ok(near(me.x - x0, C.MOVE.walk, 0.05), '两个 Shift 一起按、只收到一个松开：不会一直跑'); up();
  const box = doc.createElement('input'); doc.body.append(box); box.focus(); put(road.x, road.y); shifted = false; key('ShiftLeft', true, box); key('KeyD', true, box); await go(500); ok(me.x === road.x && !w.input.shift(), '在输入框里按 Shift 打大写：人不动'); key('KeyD', false, box); key('ShiftLeft', false, box); box.remove();
  put(road.x, road.y); key('ShiftLeft'); key('KeyD'); await go(300); win.dispatchEvent(new win.Event('blur')); shifted = false; x0 = me.x; await go(400); ok(me.x === x0 && !w.input.shift(), '切到别的窗口：停下来');
  up(); put(road.x, road.y); game.ui.open('craft', { by: 'wood' }); await go(300); key('ShiftLeft'); key('KeyD'); await go(300); ok(me.x === road.x, '开着锻造台：人不动');
  const card = [...doc.querySelectorAll('.tn-panel *, [role=dialog] *')].filter((n) => n.children.length === 0).map((n) => n.textContent).join('|');
  ok(Object.values(C.SHOES).every((s) => card.includes(s.name) && card.includes('+' + Math.round((s.run - 1) * 100) + '%')), '锻造台里四双鞋都在，写着快多少'); up(); game.ui.close(); await go(300);

  w.goto('wild'); await go(500); wear('shoe_iron'); game.state.inv.sword_iron = 1; game.emit('state', game.state); await go(50); const wide = lane(200); put(wide.x, wide.y); key('ShiftLeft'); key('KeyD'); await go(300); const s1 = sent[sent.length - 1];
  ok(s1.w === 4 && s1.shoe === 3 && s1.run === 1, '野外拿着铁剑、穿着铁掌靴一起跑：两样都报对'); key('KeyE'); await go(300); ok(sent[sent.length - 1].s > s1.s, '跑着按 E 照样挥剑'); up(); await go(400); w.goto('town'); await go(500);

  section('联机：别人跑起来顺不顺');
  const uid = 'c0ffee22-0000-4000-8000-000000000001';
  for (const [what, gaps, tier] of [['一秒报四次', [250], 4], ['人多，一秒一次', [1000], 4], ['网络忽快忽慢', [250, 600, 250, 900, 300, 250], 4], ['只是走路', [250], 0]]) {
    const vv = C.MOVE.walk * (tier ? Object.values(C.SHOES)[tier - 1].run : 1); peersIn(new Map()); put(road.x + 200, road.y + 40); await go(50);
    const look = { skin: 0 }, base = { name: '阿满', look, dir: 'right', anim: 'idle', emote: '', emoteAt: 0, shoe: tier, run: tier ? 1 : 0 }, start = T, real = () => road.x + (vv * (T - start)) / 1000;
    let next = T, i = 0, worst = 0, jumpMax = 0, stops = 0, last = null, steps2 = 0;
    await go(5000, 16, () => {
      if (T >= next) { peersIn(new Map([[uid, { ...base, x: Math.round(real()), y: Math.round(road.y) }]])); next = T + gaps[i++ % gaps.length]; }
      const a = w.peers.get(uid).actor; if (T - start > 2000) { worst = Math.max(worst, Math.abs(real() - a.x)); if (last !== null) { jumpMax = Math.max(jumpMax, Math.abs(a.x - last)); steps2++; if (!a.moving) stops++; } } last = a.x; return false;
    });
    const maxGap = Math.max(...gaps) / 1000;
    ok(jumpMax <= 340 * 0.017 && stops / steps2 < 0.05 && worst < vv * (maxGap + 0.35) + 12, `${what}：最多落后 ${worst.toFixed(0)} 像素，一帧最多挪 ${jumpMax.toFixed(1)}，腿停了 ${((stops / steps2) * 100).toFixed(0)}% 的时候`);
  }
  ok(problems.length === 0, '控制台没有报错' + (problems.length ? '：' + problems.slice(0, 4).join(' | ') : ''));
}
