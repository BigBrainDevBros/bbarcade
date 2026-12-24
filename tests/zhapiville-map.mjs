#!/usr/bin/env node
/* 《扎啤小镇》的小地图和大地图：画对不对、拖到哪儿为止、按键听不听话、看地图会不会让游戏去加载别处。
   用法：node tests/zhapiville-map.mjs [放了 zhapiville 的文件夹，默认 games] [装了 jsdom 的 node_modules]
   只管行为和数据，不管好不好看：画布是假的，颜色和版式要在真浏览器里看。没给 jsdom 就只查前一半。 */
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..'), G = path.join(path.resolve(process.argv[2] || path.join(ROOT, 'games')), 'zhapiville'), MODULES = process.argv[3];
const read = (p) => fs.readFileSync(path.join(G, p), 'utf8'), mod = (p) => import(pathToFileURL(path.join(G, 'src', p)).href);
let pass = 0, fail = 0;
const ok = (c, what) => { if (c) { pass++; console.log('  ✓ ' + what); } else { fail++; console.log('  ✗ ' + what); } };
const bye = () => { console.log(`\n${fail ? '有 ' + fail + ' 条没过，' : '全过：'}${pass} 条过了`); process.exit(fail ? 1 : 0); };

const frames = {}; for (const f of fs.readdirSync(path.join(G, 'assets')).filter((n) => n.endsWith('.json'))) Object.assign(frames, JSON.parse(read('assets/' + f)).frames);
/* 图集的替身：尺寸和脚底是真的，颜色一律是桃红，画上去一眼认得出 */
const PINK = [255, 0, 170], asked = new Set(), solid = (w, h) => { const d = new Uint8ClampedArray(w * h * 4); for (let i = 0; i < d.length; i += 4) { d[i] = PINK[0]; d[i + 1] = PINK[1]; d[i + 2] = PINK[2]; d[i + 3] = 255; } return d; };
const pixels = (n) => { asked.add(n); const f = frames[n]; return f ? { w: f.w, h: f.h, ax: f.ax, ay: f.ay, data: solid(f.w, f.h) } : null; };

const { CH, createChart, extent, shrink } = await mod('world/chart.js'), atlas = await mod('world/atlas.js'), maps = await mod('world/maps.js'), { T } = maps;

console.log('画');
{
  const c = createChart({ towns: () => 2, pixels }), build = { plaza: maps.buildPlaza, 'town:T1': maps.buildTown, 'wild:T1': maps.buildWild, 'wild2:T2': maps.buildWild2, 'wild3:T1': maps.buildWild3 };
  let bad = 0; for (const [key, fn] of Object.entries(build)) { const p = atlas.place(key), a = c.map(key), b = fn(); for (let y = 6; y < p.h - 6; y += 3) for (let x = 6; x < p.w - 6; x += 3) if (c.terrainAt(p.x + x, p.y + y) !== a.terrain[y * p.w + x] || (key !== 'plaza' && a.w && b.at(x, y) !== a.terrain[y * p.w + x])) bad++; }
  ok(!bad, '每个地方的地面和游戏里是同一份');
  const e = extent(2, 0), t0 = performance.now(); let n = 0, hole = 0, pink = 0;
  for (let cy = Math.floor(e.y0 / CH); cy * CH < e.y1; cy++) for (let cx = Math.floor(e.x0 / CH); cx * CH < e.x1; cx++) { const p = c.paint(cx, cy, 2); n++; for (let i = 0; i < p.data.length; i += 4) { if (p.data[i + 3] !== 255) hole++; if (p.data[i] === PINK[0] && p.data[i + 2] === PINK[2]) pink++; } }
  const ms = performance.now() - t0;
  ok(!hole && pink > 1000 && n > 200, `整个世界 ${n} 块都画满了，没有洞，房子和树都在`); ok(ms < 4000, `从头画完一遍 ${Math.round(ms)} 毫秒`);
  const home = c.map('town:T1'), q = home.src.plots[0], X = home.p.x + q.door.x / 16, Y = home.p.y + q.door.y / 16 - 2, big = c.paint(Math.floor(X / CH), Math.floor(Y / CH), 4), k = (Math.floor((Y - Math.floor(Y / CH) * CH) * 4) * big.size + Math.floor((X - Math.floor(X / CH) * CH) * 4)) * 4;
  ok(big.size === CH * 4 && big.data[k] === PINK[0], '自己家的房子画在自己家门口上面');
  ok(JSON.stringify([...c.paint(1, -4, 4).data]) === JSON.stringify([...createChart({ towns: () => 2, pixels }).paint(1, -4, 4).data]), '同一块什么时候画都一样');
  const s = shrink({ w: 8, h: 8, ax: 4, ay: 7, data: solid(8, 8) }, 4); ok(s.data[3] === 255 && s.w >= 2 && s.h === 2, '缩小以后还是实心的像素');
  ok(!createChart({ towns: () => 2, pixels: () => null }).paint(1, -4, 4).data.some((v, i) => i % 4 === 3 && v !== 255), '图还没到的时候也能画，只是没有房子和树');
}

console.log('有多大');
{
  const inside = (e, p) => p.x >= e.x0 && p.y >= e.y0 && p.x + p.w <= e.x1 && p.y + p.h <= e.y1;
  for (const n of [1, 2, 5]) { const e = extent(n), l = ['plaza']; for (let i = 0; i < l.length; i++) for (const d of atlas.doors(l[i], n)) if (!l.includes(d.to)) l.push(d.to); ok(l.every((k) => inside(e, atlas.place(k))), `${n} 个镇：走得到的 ${l.length} 个地方都拖得到`); }
  /* 库里混进去过号码大得离谱的镇（T7777）：不能拖上几千屏，也不能卡住 */
  const far = atlas.place('town:T7777'), a = extent(7777, 0), b = extent(7777, far.y + 20), t0 = performance.now(), c = createChart({ towns: () => 7777, pixels });
  ok(a.y1 - a.y0 < 1200 && inside(a, atlas.place('town:T1')) && inside(a, atlas.place('plaza')), '有 7777 号镇的时候，在 1 号镇看的还是自己这一片');
  ok(b.y1 - b.y0 < 1200 && inside(b, far), '真有人站在 7777 号镇，看的是那一片');
  c.paint(1, -4, 2); c.paint(Math.floor(far.x / CH), Math.floor(far.y / CH), 2); ok(performance.now() - t0 < 1500, `这时候画两块 ${Math.round(performance.now() - t0)} 毫秒，不卡`);
}

if (!MODULES) { console.log('没给 jsdom：按键那一半跳过'); bye(); }

// ================================================================ 装上真的 ui/core.js、engine/input.js、ui/map.js
const { JSDOM } = createRequire(path.join(path.resolve(MODULES), 'x.js'))('jsdom');
const win = new JSDOM('<!doctype html><body><canvas id="game"></canvas><div id="ui"></div></body>', { url: 'https://bbarcade.invalid/zhapiville/', pretendToBeVisual: true }).window, doc = win.document, $ = (q) => doc.querySelector(q), $$ = (q) => [...doc.querySelectorAll(q)];
let drawn = 0; class ImageData { constructor(d, w, h) { this.data = d; this.width = w; this.height = h; } }
win.HTMLCanvasElement.prototype.getContext = function () { return this._g || (this._g = { canvas: this, drawImage() { drawn++; }, fillRect() {}, clearRect() {}, putImageData() {}, getImageData: (x, y, w, h) => ({ data: solid(w, h) }), createImageData: (w, h) => new ImageData(new Uint8ClampedArray(w * h * 4), w, h), save() {}, restore() {}, translate() {}, scale() {}, setTransform() {}, beginPath() {}, rect() {}, clip() {}, fill() {} }); };
win.matchMedia = (q) => ({ matches: /reduce/.test(q), media: q, addEventListener() {}, removeEventListener() {} });
for (const [k, v] of [['clientWidth', 1200], ['clientHeight', 700]]) Object.defineProperty(win.HTMLElement.prototype, k, { get() { return this.classList.contains('tn-mm-cv') ? (k === 'clientWidth' ? 178 : 136) : v; }, configurable: true });
win.requestIdleCallback = (f) => win.setTimeout(f, 1);
for (const k of ['document', 'localStorage', 'matchMedia', 'Node', 'HTMLElement', 'getComputedStyle', 'requestAnimationFrame', 'cancelAnimationFrame', 'Image']) Object.defineProperty(globalThis, k, { value: typeof win[k] === 'function' && /^(get|req|can)/.test(k) ? win[k].bind(win) : win[k], configurable: true, writable: true });
Object.defineProperty(globalThis, 'window', { value: win, configurable: true, writable: true }); globalThis.ImageData = ImageData; globalThis.addEventListener = win.addEventListener.bind(win);
const core = await mod('ui/core.js'), { createInput } = await mod('engine/input.js'), { default: register, clampView, turn, ZOOMS } = await mod('ui/map.js');
const wait = (ms) => new Promise((r) => setTimeout(r, ms)), until = async (f, ms = 8000) => { const t = Date.now(); while (!f() && Date.now() - t < ms) await wait(20); return !!f(); };

console.log('小地图和大地图');
let towns = 2; const gear = new Set(), touched = new Set(), P = atlas.place('town:T1'), Q = maps.buildTown().plots;
/* 户外的替身：地图只许看这几样，碰了别的（搭地方、挪镜头）就记下来 */
const outdoor = new Proxy({ cur: { key: 'town:T1', p: P }, get count() { return towns; }, gear: (id) => gear.has(id) }, { get(o, k) { if (!(k in o) && typeof k === 'string') touched.add(k); return o[k]; } });
const player = { x: Q[2].door.x, y: Q[2].door.y + 40, dir: 'down', look: {} }, peers = new Map([['u2', { actor: { name: '阿满', look: {}, x: player.x + 64, y: player.y } }]]);
const input = createInput($('#game')), art = { has: (n) => n in frames, frame: (n) => (frames[n] ? { ...frames[n], atlas: { texture: { image: {} } } } : null) };
const world = { art, outdoor, input, player, peers, scene: 'town', place: 'town:T1', view: { town: 'T1' }, members: [{ slot: 0, name: '远山' }, { slot: 2, name: '小麦' }], gfx: { toScreen: () => ({ x: 0, y: 0 }) } };
const game = { state: { name: '小麦', town: 'T1', slot: 2, look: {}, xp: 5 }, world, content: { townName: (t) => ({ T1: '柳溪', T2: '枫林' })[t] || t, ITEMS: { kit2: { name: '进山装备' }, kit3: { name: '雪地装备' } } }, sfx: { play() {} }, now: () => Date.now(), on() { return () => {}; } };
core.setGame(game); core.installKeys(); const api = { registerPanel: core.registerPanel }; register(api, game);
const M = () => api.map, at = () => doc.activeElement || doc.body, open = () => !!M().view();
const down = (code, more = {}) => { const e = new win.KeyboardEvent('keydown', { code, key: code.slice(-1).toLowerCase(), bubbles: true, cancelable: true, ...more }); at().dispatchEvent(e); return e; }, up = (code) => at().dispatchEvent(new win.KeyboardEvent('keyup', { code, bubbles: true }));
const tap = async (code) => { const e = down(code); up(code); await wait(30); return e; };

down('KeyM'); up('KeyM'); ok(!open(), '还没进到镇上，按 M 没反应');
ok(await until(() => !M().mini.hidden), '进了镇，小地图自己出来'); ok(await until(() => $('.tn-mm-name').textContent === '柳溪'), '牌子上写着这是哪儿');
await until(() => M().tiles() > 20); await wait(300); drawn = 0; await wait(300); ok(!drawn, '人站着不动，小地图一笔都不重画'); player.x += 32; await wait(80); ok(drawn > 0, '走一步，小地图跟着动');
{
  const s = { x: player.x, y: player.y }; await tap('KeyM'); ok(open() && !!$('.tn-p-map'), '按 M 打开大地图'); const v = M().view(), m = M().me(); ok(Math.abs(v.y - m.y) < 40 && v.w === 1200, '一打开看的是自己这儿');
  ok(await until(() => !M().view().wait), '看得见的地方都画出来了');
  const box = $('.tn-mp-box'), ptr = (type, x, y) => { const e = new win.MouseEvent(type, { bubbles: true, cancelable: true, clientX: x, clientY: y, button: 0 }); Object.defineProperty(e, 'pointerId', { value: 1 }); box.dispatchEvent(e); };
  M().go(80, 10); await wait(40); const a = M().view(); ptr('pointerdown', 600, 300); ptr('pointermove', 480, 240); await wait(120); ptr('pointerup', 480, 240); await wait(60); const b = M().view();
  ok(Math.abs(b.x - a.x - 120 / a.z) < 0.01 && Math.abs(b.y - a.y - 60 / a.z) < 0.01, '按住往左上拖 120、60 像素，图就挪那么多');
  box.dispatchEvent(new win.WheelEvent('wheel', { deltaX: 48, deltaY: 24, bubbles: true, cancelable: true })); await wait(40); const c = M().view(); ok(Math.abs(c.x - b.x - 48 / b.z) < 0.01 && Math.abs(c.y - b.y - 24 / b.z) < 0.01 && c.z === b.z, '触控板两指滑：挪，不是缩放');
  for (let i = 0; i < 3; i++) box.dispatchEvent(new win.WheelEvent('wheel', { deltaY: -12, ctrlKey: true, bubbles: true, cancelable: true })); await wait(60); ok(M().view().z > c.z, '捏合：放大');
  while (M().view().z > ZOOMS[0]) await tap('Minus'); ok(M().view().z === ZOOMS[0], '减号一直缩到最小就停'); const lo = M().view(); box.dispatchEvent(new win.WheelEvent('wheel', { deltaX: -99999, deltaY: -99999, bubbles: true, cancelable: true })); await wait(40);
  const e = extent(2, 0), w = M().view(); ok(w.y - w.h / 2 / w.z >= e.y0 - 0.01 && w.x >= e.x0, '拖到头就停在世界边上');
  await tap('Equal'); await tap('Equal'); M().go(80, 10); const d0 = M().view(); down('KeyD'); await wait(200); up('KeyD'); await wait(30); const d1 = M().view(); await wait(100); ok(d1.x > d0.x && Math.abs(M().view().x - d1.x) < 0.01, '按着 D 往右看，松手就停');
  ok(player.x === s.x && player.y === s.y && outdoor.cur.key === 'town:T1', '怎么拖，人都没动'); ok(!touched.size, '没让游戏去搭别的地方' + (touched.size ? '：碰了 ' + [...touched] : ''));
  const text = $('.tn-mp-pins').textContent; ok(['柳溪', '枫林', '广场', '野外', '深林', '雪山', '远山', '阿满', '我的家'].every((n) => text.includes(n)), '镇名、野外、邻居、附近的人、自己家都标上了'); ok($$('.tn-mp-who').every((q) => q.textContent !== '小麦'), '自己家不重复写自己的名字');
  ok($$('.tn-mp-name.shut').length === 4, '还没有装备的时候，两边的深林和雪山都挂着锁');
  await tap('KeyM'); ok(!open() && !core.isOpen() && await until(() => !$('.tn-p-map'), 2000), '再按 M 收起来'); gear.add('kit2'); await tap('KeyM'); ok($$('.tn-mp-name.shut').length === 2, '有了进山装备，深林的锁就没了'); await tap('Escape'); core.closePanel(); await wait(30);
}
{
  const i = doc.createElement('input'); doc.body.appendChild(i); i.focus(); const e = await tap('KeyM'); ok(!open() && !e.defaultPrevented, '在输入框里打 m（聊天、留言、起名字）：就是个字母'); i.remove();
  down('KeyM', { repeat: true }); ok(!open(), '按着 M 不放，不会一开一关地闪'); up('KeyM');
  for (const k of ['ctrlKey', 'metaKey']) { down('KeyM', { [k]: true }); up('KeyM'); } ok(!open(), 'Ctrl、Command 加 M 还是浏览器自己的');
  core.openPanel({ name: 'x', title: 'x', render() {} }); await tap('KeyM'); ok(!open(), '开着别的面板，按 M 不抢'); core.closePanel(); await wait(30);
  doc.documentElement.classList.add('tn-story-on'); await tap('KeyM'); ok(!open(), '放开头的时候，按 M 不打断'); doc.documentElement.classList.remove('tn-story-on');
}
{
  world.place = 'home'; world.view = { town: 'T1', home: { slot: 0 } }; const m = M().me(), p = Q[0]; ok(Math.abs(m.x - P.x - p.door.x / 16) < 0.01, '在别人屋里：标在那家门口'); await tap('KeyM'); ok(open(), '在屋里也能看地图'); await tap('KeyM'); world.place = 'town:T1'; world.view = { town: 'T1' };
  towns = 7777; await tap('KeyM'); ok(open() && $$('.tn-mp-name').length < 120 && await until(() => !M().view().wait), `库里有 7777 号镇：照样打得开（${$$('.tn-mp-name').length} 块牌子）`); await tap('KeyM');
}
{
  const v = clampView({ x: -999, y: 999, z: 4 }, { x0: 0, y0: 0, x1: 100, y1: 100 }, 40, 300); ok(v.x === 20 && v.y === 50, '看的范围比世界还大，就摆在正中');
  const r = ['a.', 'b.', 'cd']; ok(turn(r, 'up') === r && turn(r, 'down')[0] === 'cd' && turn(r, 'left')[0] === 'abc' && turn(r, 'right')[0] === 'cba', '箭头朝着人脸的方向');
}
bye();
