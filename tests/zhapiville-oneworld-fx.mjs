#!/usr/bin/env node
/* 《扎啤小镇》一张大地图：会动的、会画的那几块（怪、小动物、信箱、敲钟、圣诞树、牌子）跨过边界时不跳、不断、不重来。
   这里不开整个游戏：地图、图集、规则、atlas.js 都是真的，只有“地方”和“跨过去”是几行替身（照 design.md 第 2、3 节写的），
   所以 world/index.js 怎么改都不影响这一份。显卡换成空的，画了什么用一个记事本记下来。

   用法：node tests/zhapiville-oneworld-fx.mjs <游戏文件夹或者拼好的网站文件夹> <装了 jsdom 和 @napi-rs/canvas 的 node_modules> */
import fs from 'node:fs';
import path from 'node:path';
import { createRequire, registerHooks } from 'node:module';
import { pathToFileURL, fileURLToPath } from 'node:url';

if (!process.argv[3]) { console.error('用法：node tests/zhapiville-oneworld-fx.mjs <游戏文件夹> <node_modules>'); process.exit(2); }
let GAME = path.resolve(process.argv[2]);
if (!fs.existsSync(path.join(GAME, 'src', 'world', 'index.js')) && fs.existsSync(path.join(GAME, 'zhapiville', 'src', 'world', 'index.js'))) GAME = path.join(GAME, 'zhapiville');
if (!fs.existsSync(path.join(GAME, 'src', 'world', 'near.js'))) { console.error('这个文件夹里没有 src/world/near.js（要“一张大地图”那一版的《扎啤小镇》）：' + GAME); process.exit(2); }
const req = createRequire(path.join(path.resolve(process.argv[3]), 'x.js')), { JSDOM } = req('jsdom'), nc = req('@napi-rs/canvas');
const mod = (p) => import(pathToFileURL(path.join(GAME, 'src', p)).href);

let pass = 0, fail = 0;
const ok = (cond, what) => { if (cond) { pass++; console.log('  ✓ ' + what); } else { fail++; console.log('  ✗ ' + what); } };
const section = (t) => console.log(t);
const warns = []; console.warn = (...a) => warns.push(a.join(' '));
const unhandled = []; process.on('unhandledRejection', (e) => unhandled.push(e));

/* ------------------------------------------------------------------ 假的浏览器（只要画布、图片、几个元素） */
globalThis.__NoGL = class { setPixelRatio() {} setClearColor() {} setSize() {} render() {} };
const gfxUrl = pathToFileURL(path.join(GAME, 'src', 'engine', 'gfx.js')).href;
registerHooks({ load(url, ctx, next) { if (url !== gfxUrl) return next(url, ctx); return { format: 'module', shortCircuit: true, source: fs.readFileSync(fileURLToPath(url), 'utf8').replace('new THREE.WebGLRenderer(', 'new globalThis.__NoGL(') }; } });
const win = new JSDOM('<!doctype html><canvas id="game"></canvas><canvas id="snow" hidden></canvas><div id="glow" hidden></div><div id="signs"></div><div id="labels"></div>', { url: 'https://bbarcade.invalid/zhapiville/' }).window, doc = win.document;
Object.defineProperty(win, 'innerWidth', { value: 1280 }); Object.defineProperty(win, 'innerHeight', { value: 800 }); win.devicePixelRatio = 1; win.TOWN_XMAS = true; Object.defineProperty(doc, 'hidden', { value: false });
const flat = new WeakMap(), of = (el) => { let n = flat.get(el); if (!n || n.width !== el.width || n.height !== el.height) { n = nc.createCanvas(Math.max(1, el.width), Math.max(1, el.height)); flat.set(el, n); } return n; };
let onFill = null;                                  // 雪花画在哪儿：看 #snow 上的 fillRect
win.HTMLCanvasElement.prototype.getContext = function (kind) {
  if (kind !== '2d') return null; const el = this, g = of(this).getContext('2d'); if (g.__w) return g; g.__w = 1;
  const d = g.drawImage.bind(g), p = g.putImageData.bind(g), r = g.fillRect.bind(g);
  g.drawImage = (im, ...a) => d(im instanceof win.HTMLCanvasElement ? of(im) : im.__n || im, ...a);
  g.putImageData = (im, ...a) => p(im instanceof nc.ImageData ? im : new nc.ImageData(new Uint8ClampedArray(im.data), im.width, im.height), ...a);
  g.fillRect = (...a) => { if (onFill && el.id === 'snow') onFill(a); r(...a); }; return g;
};
class Img { set src(u) { nc.loadImage(fs.readFileSync(fileURLToPath(u.split('?')[0]))).then((n) => { this.__n = n; this.width = n.width; this.height = n.height; if (this.onload) this.onload(); }, (e) => this.onerror && this.onerror(e)); } }
const give = { window: win, document: doc, location: win.location, Image: Img, ImageData: nc.ImageData, matchMedia: () => ({ matches: false }), requestAnimationFrame: () => 0,
  fetch: async (u) => { const f = fileURLToPath(String(u)); return fs.existsSync(f) ? { ok: true, json: async () => JSON.parse(fs.readFileSync(f, 'utf8')) } : { ok: false, status: 404 }; } };
for (const [k, v] of Object.entries(give)) Object.defineProperty(globalThis, k, { value: v, configurable: true, writable: true });
win.matchMedia = give.matchMedia;

const solid = (g) => { g.buildCollision(); return g; };
/* 随机数固定下来：同一段路走两遍，结果一样 */
let seed = 1; const reseed = (n) => { seed = n >>> 0; };
Math.random = () => { seed = (seed + 0x6D2B79F5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };

const { createGfx, loadAtlas, createArt } = await mod('engine/gfx.js');
const rules = await mod('rules/index.js'), petRules = await mod('rules/pet.js'), plans = await mod('rules/party.js'), { createFun } = await mod('net/fun.js');
const maps = await mod('world/maps.js'), { Ground } = await mod('world/ground.js'), atlas = await mod('world/atlas.js');
const W = {}; for (const f of ['combat', 'pets', 'letters', 'party', 'xmas', 'deco', 'levelup', 'held']) W[f] = await mod('world/' + f + '.js');
const C = rules.CONTENT, NOW = Date.UTC(2026, 11, 22, 2, 0, 0);
const base = pathToFileURL(path.join(GAME, 'assets') + '/').href, gfx = createGfx(doc.getElementById('game'));
const art = createArt(await Promise.all(['terrain', 'props', 'crops', 'items', 'fx', 'combat', 'xmas', 'held', 'pets', 'party', 'story'].map((n) => loadAtlas(base, n))));
const deco = W.deco.createDeco(gfx, art, { xmas: true });
ok(!warns.length, '图都加载出来了' + (warns.length ? '：' + warns[0] : ''));

/* ------------------------------------------------------------------ 替身：地方、大地图、跨过去 */
const BUILD = { town: maps.buildTown, wild: maps.buildWild, wild2: maps.buildWild2, wild3: maps.buildWild3, plaza: maps.buildPlaza };
/* 路：主线程的 buildRoad 还没来，先用一块空草地 */
function road(n) {
  const w = 68, h = atlas.roadLen(n);
  return { id: 'road', w, h, terrain: new Uint8Array(w * h).fill(maps.T.grass), decals: [], props: [], plots: [], spots: [], exits: [], nodes: [], walkOver: new Uint8Array(w * h), texts: [{ text: '路牌' + n, size: 9, x: 40 * 16, y: 50, w: 40, h: 12, footY: 60 }] };
}
function build(key) {
  const p = atlas.place(key), map = p.kind === 'road' ? road(p.n) : BUILD[p.kind](); map.key = key; map.town = p.town;
  const r = solid(new Ground(art, deco.decorate(map))); r.dx = r.dy = 0;
  r.buildProps = () => {}; r.blocked = (x0, y0, x1, y1) => { const inside = x0 >= 0 && y0 >= 0 && x1 <= r.pxW && y1 <= r.pxH; return inside && r.blockedIn(x0, y0, x1, y1); };
  return r;
}
/** 一个小世界：站在 cur，附近有 near 这几个地方 */
function world(state, mineTown = 'T1', wire = null) {
  const all = new Map(), subs = {}, log = { fun: [], hp: [], party: [], toast: [], walk: [], ride: 0 };
  const clock = { t: NOW };
  const game = { state, content: C, rules, now: () => clock.t, sfx: { play() {} }, tool: 'hoe', paused: false,
    on(e, f) { (subs[e] = subs[e] || []).push(f); }, emit(e, v) { if (log[e]) log[e].push(v); for (const f of subs[e] || []) f(v); },
    async act(a) { const r = rules.apply(game.state, a, clock.t); if (r.ok) { game.state = r.state; game.emit('state', r.state); game.emit('events', r.events || []); } return r; },
    ui: { toast: (m) => log.toast.push(m), open() {} } };
  const player = { x: 0, y: 0, dir: 'down', moving: false, anim: 'idle', lock: 0, look: {}, play() {}, say() {}, frame: () => null };
  const peers = new Map(), effects = [], view = { town: mineTown, visiting: false };
  const o = { game, player, peers, effects, view, log, clock, cur: null, near: [], time: 0, mods: [] };
  const region = (key) => { if (!all.has(key)) all.set(key, build(key)); return all.get(key); };
  const place = () => { for (const r of o.near) { const q = atlas.offset(r.map.key, o.cur.map.key); r.dx = q.x; r.dy = q.y; } };
  const names = { T1: [[0, '小满'], [1, '阿禾']], T3: [[0, '木木']] }, book = {}, slots = (t) => book[t] || (book[t] = new Map((names[t] || []).map(([s, n]) => [s, { slot: s, name: n, uid: t + s }])));
  const ctx = o.ctx = { game, art, gfx, effects, player, peers, view, cur: () => o.cur, time: () => o.time, myUid: () => state.uid, atHomeTown: () => !view.visiting, plot: () => null, bySlot: () => slots(view.town),
    blocked: (...a) => o.cur.blocked(...a), say() {}, atlas, townCount: () => 4, region: (k) => all.get(k) || null, regions: () => o.near,
    towns: () => o.near.filter((r) => r.map.id === 'town').map((r) => ({ region: r, town: r.map.town, mine: r.map.town === mineTown, bySlot: slots(r.map.town) })) };
  o.slots = slots; o.region = region;
  const look = () => { const id = o.cur.map.id; view.town = o.cur.map.town || mineTown; view.visiting = view.town !== mineTown; return id; };
  /** 传送：站到 key 的 (x, y)，附近是 near */
  o.enter = (key, near, x, y) => { o.near = near.map(region); o.cur = region(key); place(); look(); player.x = x; player.y = y; for (const m of o.mods) if (m.enter) m.enter(o.cur); if (o.combat) o.combat.sync(o.near); };
  /** 走着跨过去：原点整个平移 */
  o.cross = (key, near) => {
    const d = atlas.offset(o.cur.map.key, key); if (near) o.near = near.map(region); o.cur = region(key); place(); look();
    for (const a of [player, ...[...peers.values()].map((p) => p.actor), ...effects]) { a.x += d.x; a.y += d.y; }
    for (const m of o.mods) m.shift(d.x, d.y);
    if (o.combat) { o.combat.cross(o.cur); o.combat.sync(o.near); }
    return d;
  };
  /** 大地图坐标：不管站在哪个地方看，都是同一个数 */
  o.abs = (p) => { const q = atlas.place(o.cur.map.key); return { x: p.x + q.x * 16, y: p.y + q.y * 16 }; };
  o.run = (sec, each, dt = 1 / 60) => { for (let t = 0; t < sec; t += dt) { o.time += dt; clock.t += dt * 1000; if (each) each(dt); for (const m of o.mods) if (m.step) m.step(dt); } };
  if (wire) game.backend = { fun: createFun({ P: { fun: wire }, getState: () => game.state, clock: () => clock.t }) };
  return o;
}
const fresh = (patch = {}) => Object.assign(rules.newState({ uid: 'c0ffee00-0000-4000-8000-000000000001', name: '小满', town: 'T1', slot: 0, now: NOW }), { trial: null }, patch);
/* 记事本：画了哪一帧、画在哪儿 */
const pad = () => { const l = []; return { l, add(f, x, y) { l.push({ n: f.name || '?', x, y }); }, of: (re) => l.filter((q) => re.test(q.n)) }; };
const near = (a, b, e = 0.01) => Math.abs(a - b) <= e, same = (a, b, e) => near(a.x, b.x, e) && near(a.y, b.y, e);
const tile = (t) => t * 16;

/* ================================================================== 怪 */
section('怪：在镇里就看得见，走进走出都在原地');
{
  const w = world(fresh({ inv: { sword_wood: 1 } })), out = [];
  const c = w.combat = W.combat.createCombat({ game: w.game, art, player: w.player, effects: w.effects, scene: () => w.cur, move: (dx, dy) => { w.player.x += dx; w.player.y += dy; }, faint: async () => { out.push(1); } });
  w.mods = [{ enter: c.enter, shift: c.shift, step: (dt) => c.update(dt, false) }];
  const NEAR = ['town:T1', 'wild:T1'];
  w.enter('town:T1', NEAR, tile(60), tile(16));
  const pk = () => c.debug().packs.get('wild:T1'), q = atlas.offset('wild:T1', 'town:T1');
  const mobs = pk() && pk().mobs, map = w.region('wild:T1').map;
  ok(mobs && mobs.length === map.mobs.length && mobs.every((m, i) => m.x === map.mobs[i].x + q.x && m.y === map.mobs[i].y + q.y), '站在镇里，野外的怪已经在了，位置 = 野外的坐标 + 偏移');
  ok(!c.active() && c.weapon() === null && c.list().length === 0 && !c.swing() && c.mobAt(mobs[0].x, mobs[0].y - 5, 9) === null && c.hp().wild === false, '人在镇里：不算在野外，剑收着，打不着');
  { const b = pad(), d = pad(); c.draw(d, b); ok(b.l.length === mobs.length, '画出来了（' + b.l.length + ' 只）'); }
  w.run(3); const at0 = mobs.map((m) => w.abs(m)), hp = w.log.hp.length;
  w.player.x = tile(68) - 1; w.player.y = tile(16); w.cross('wild:T1');
  ok(pk().mobs === mobs && mobs.every((m, i) => same(w.abs(m), at0[i])) && mobs.every((m, i) => same({ x: m.hx, y: m.hy }, map.mobs[i])), '跨进野外：还是那群怪，一只没挪（家也跟着换了坐标）');
  ok(c.active() && c.weapon() === 'wood' && c.hp().wild && w.log.hp.length === hp + 1 && w.log.hp.at(-1).wild, '心出来了，剑拿在手上，只报了一次');
  /* 引一只过来，挨一下，再跑出去 */
  const m = mobs.find((x) => x.kind === 'slime'); Object.assign(m, { x: 60, y: tile(23), hx: 100, hy: tile(23), gx: 60, gy: tile(23), mode: 'idle', stun: 0 }); w.player.x = 30; w.player.y = tile(23);
  w.run(4); ok(c.hp().hp < c.hp().max, '在野外：它追过来，挨了一下（' + c.hp().hp + ' / ' + c.hp().max + '）');
  Object.assign(m, { x: 24, y: tile(23), kx: -300, ky: 0, mode: 'chase', stun: 0, rest: 0 }); w.player.x = 1; const rel = { x: m.x - w.player.x, y: m.y - w.player.y };
  w.cross('town:T1'); w.player.x -= 6;
  ok(near(m.x - (w.player.x + 6), rel.x) && near(m.y - w.player.y, rel.y), '往外跑：人和怪之间的距离一点没变');
  ok(!c.active() && c.weapon() === null && c.hp().hp === c.hp().max && w.log.hp.at(-1).wild === false, '出了野外：心回满，剑收起来');
  let minX = 1e9, hurt = 0; w.run(8, () => { minX = Math.min(minX, m.x - w.region('wild:T1').dx); if (c.hp().hp < c.hp().max) hurt++; });
  ok(minX >= 3 && !hurt && Math.hypot(m.x - m.hx, m.y - m.hy) < 60, '它追到边上就停住，回家去了，没进镇、也没再打人（离边最近 ' + minX.toFixed(1) + '）');
  /* 每一只都往四面八方撞，撞两分钟 */
  let wild = 0; w.run(120, () => { for (const x of mobs) { if (Math.random() < 0.01) { x.kx = (Math.random() - 0.5) * 900; x.ky = (Math.random() - 0.5) * 900; } const r = w.region('wild:T1'), lx = x.x - r.dx, ly = x.y - r.dy; if (lx < 3 || ly < 3 || lx > r.pxW - 3 || ly > r.pxH) wild++; } }, 1 / 30);
  ok(!wild, '怎么撞都不出自己的野外');
  /* 两个野外一起 */
  w.enter('wild:T1', ['town:T1', 'wild:T1', 'wild2:T1'], tile(58), tile(26));
  ok(c.debug().packs.size === 2 && c.debug().mine.key === 'wild:T1' && c.list().length === map.mobs.length, '野外和深林两群都在，指路、打怪只认脚下这一处的');
  const deep = c.debug().packs.get('wild2:T1').mobs, d0 = deep.map((x) => w.abs(x)); w.cross('wild2:T1');
  ok(c.debug().mine.mobs === deep && deep.every((x, i) => same(w.abs(x), d0[i])) && c.debug().mine.level === 2, '走进深林：换成那一群，按二级算');
  c.debug().nums.push({ n: 1, x: 5, y: 6, t: 0 }); c.debug().poofs.push({ x: 7, y: 8, t: 0 }); c.shift(10, -20); const z = c.debug();
  ok(same(z.nums[0], { x: 15, y: -14 }) && same(z.poofs[0], { x: 17, y: -12 }), '飘着的数字和烟也平移');
  c.sync(w.near); ok(deep.every((x, i) => same(w.abs(x), d0[i])), '漏了一次、多了一次平移，下次 sync 自己对回来');
  c.sync([w.region('wild2:T1')]); ok(c.debug().packs.size === 1 && !c.debug().packs.has('wild:T1'), '走远了的收掉');
  c.sync([]); ok(c.debug().packs.size === 1, '脚下这一处的不会被收掉');
  c.enter(w.region('town:T1')); ok(!c.debug().packs.size && !c.active(), '传送：全清掉');
  c.enter(w.region('wild:T1').map); ok(c.active() && c.list().length === map.mobs.length, '老写法 enter(地图) 也行');
  ok(!c.debug().broken, '没出过错');
}

/* ================================================================== 小动物 */
section('小动物：跨过边界照样一步一步跟着');
{
  const pet = (p) => ({ ...petRules.newPet(), giftDay: rules.dayIndex(NOW), ...p });
  const boot = (state) => { const w = world(state); const p = w.pets = W.pets.createPets(w.ctx); w.mods = [{ enter: p.enter, shift: p.shift, step: (dt) => p.tick(dt) }]; return w; };
  const own = [{ id: 'cat', c: 1, day: 1 }, { id: 'fox', c: 0, day: 1 }, { id: 'duck', c: 0, day: 1 }];
  /* 同一段路走两遍：一遍在边界上换原点，一遍不换。每一帧的大地图坐标都要一样 */
  const NEAR = ['town:T1', 'road:3', 'road:1', 'wild:T1'], uid = 'c0ffee22-0000-4000-8000-000000000001';
  const walk = (flip) => {
    reseed(7); const w = boot(fresh({ pet: pet({ own, out: 0 }) })), tr = []; w.enter('town:T1', NEAR, 640, 60);
    w.peers.set(uid, { pet: 'dog:0', actor: { x: 660, y: 80, moving: false } });
    w.run(1); let k = 0, joys = 0; const first = w.pets.debug().me;
    w.run(4, (dt) => {
      const a = w.peers.get(uid).actor; w.player.y -= 90 * dt; w.player.moving = true; a.y -= 90 * dt; a.moving = true; k++;
      const me = w.pets.debug().me; if (me.hopT > 0 || me.joy > 0) joys++;
      const yy = w.abs(w.player).y / 16 - atlas.place('town:T1').y;
      if (flip && ((yy < 0 && w.cur.map.id === 'town') || (k % 40 === 0 && k > 60))) w.cross({ town: 'road:3', road: 'wild:T1', wild: 'town:T1' }[w.cur.map.id]);      /* 边上来回换原点，横的竖的都有 */
      const o = w.pets.debug().others.get(uid); tr.push([w.abs(me), o && o.pet ? w.abs(o.pet) : null, me.dir, me.moving]);
    });
    return { w, tr, first, joys };
  };
  const a = walk(false), b = walk(true), off = a.tr.findIndex((t, i) => !same(t[0], b.tr[i][0], 0.02) || t[2] !== b.tr[i][2] || t[3] !== b.tr[i][3]), off2 = a.tr.findIndex((t, i) => i > 1 && !same(t[1], b.tr[i][1], 0.02));
  ok(a.tr.length > 200 && off === -1, '自己的那只：来回跨了好几次边界，每一帧都和没跨一样' + (off >= 0 ? '（第 ' + off + ' 帧不一样）' : ''));
  ok(off2 === -1, '别人带的那只也一样');
  ok(b.w.pets.debug().me === b.first && b.joys === 0, '还是那一只，没有重新冒出来、也没有蹦');
  /* 在家的、蛋、信箱：站在镇外的路上也画在对的地方 */
  const w = boot(fresh({ pet: pet({ own, out: 0, egg: { kind: 'star', warm: 5, need: 10 } }) })); w.enter('town:T1', NEAR, 640, 60);
  w.run(0.5); const nest = w.cur.map.plots[0].nest, yard = w.pets.debug().yard;
  const draw = () => { const d = pad(), s = pad(); w.pets.draw(d, s); return d; };
  const egg0 = draw().of(/^egg_/)[0]; w.cross('road:3'); const egg1 = draw().of(/^egg_/)[0], o3 = atlas.offset('town:T1', 'road:3');
  ok(egg0 && egg1 && same(egg0, { x: nest.x, y: nest.y - 2 }) && same(egg1, { x: nest.x + o3.x, y: nest.y - 2 + o3.y }), '自家窝里的蛋：人站在路上，还画在自家门口');
  ok(yard.length === 2 && w.pets.debug().yard === yard && draw().of(/^pet_(duck|fox)/).length === 2, '在家的两只也还在院子里');
  w.near = [w.region('road:3')]; w.run(0.1); ok(!draw().of(/^egg_/).length && !w.pets.debug().yard.length, '家不在附近了：不画');
  /* 隔壁镇的窝也绕着走 */
  w.enter('town:T3', ['town:T3', 'town:T1'], nest.x, nest.y + 2); w.player.moving = false; w.run(4); const me = w.pets.debug().me;
  ok(Math.abs(me.x - nest.x) >= 13 || me.y <= nest.y - 8 || me.y >= nest.y + 11, '在别的镇也不踩人家的窝');
  const n1 = draw().of(/^egg_/)[0], o13 = atlas.offset('town:T1', 'town:T3'); ok(n1 && same(n1, { x: nest.x + o13.x, y: nest.y - 2 + o13.y }), '两个镇都在附近：蛋只在自己那个镇的窝里，隔着 ' + o13.y / 16 + ' 格');
  /* 早上叼着东西等的那只：在家等，跨出去也不跟来、不凭空冒出来 */
  const g = boot(fresh({ pet: pet({ own, out: 0, giftDay: 0 }) })); g.enter('town:T1', NEAR, 640, 60); g.run(0.3); const wt = g.pets.debug().waiter;
  g.cross('road:3'); g.run(0.3); ok(wt && g.pets.debug().waiter === wt && g.pets.tag() === '' && !g.pets.debug().me, '叼着东西等的那只：人走到路上，它还在窝边等');
  ok(!w.pets.debug().broken && !g.pets.debug().broken, '没出过错');
  /* 信 */
  const s = fresh(), L = world(s), let1 = W.letters.createLetters({ ...L.ctx, game: { ...L.game, on() {}, get state() { return s; }, rules: { ...rules, storyView: () => ({ unread: 1 }) } } });
  L.enter('town:T1', NEAR, 640, 60); const box = L.cur.map.spots.find((x) => x.kind === 'mailbox' && x.slot === 0), f = () => { const d = pad(); let1.draw(d); return d.of(/^flag_/)[0]; };
  const f0 = f(); L.cross('road:3'); const f1 = f(); let1.shift(1, 1); L.near = [L.cur]; const f2 = f();
  ok(f0 && f1 && same(f0, { x: Math.round(box.x) + 5, y: Math.round(box.y) - 9 }) && same(f1, { x: f0.x + o3.x, y: f0.y + o3.y }) && !f2, '信箱上的小红旗：在路上也看得见，家不在附近就没有');
}

/* ================================================================== 敲钟 */
section('敲钟玩一局：一局是一个镇的');
{
  const wires = [], wire = (town, onMsg, onLive) => { const x = { town, open: true }; wires.push(x); setImmediate(() => onLive(true)); return { send() {}, close() { x.open = false; return Promise.resolve(); } }; };
  const boot = () => { const w = world(fresh(), 'T1', wire); const p = w.party = W.party.createParty(w.ctx); w.game.world = { hour: () => 23, walkTo: (x, y) => w.log.walk.push([x, y]), travel: () => { w.log.ride++; } }; w.mods = [{ enter: p.enter, shift: p.shift, step: (dt) => p.tick(dt, false) }]; return w; };
  const draw = (w) => { const d = pad(), s = pad(); w.party.draw(d, s); return { d, s }; };
  const NEAR = ['town:T1', 'road:3', 'town:T3'], LEAD = C.PARTY.leadMs / 1000;
  const w = boot(); w.enter('town:T1', NEAR, 640, 60); w.run(0.2);
  const bell = w.cur.map.props.find((p) => p.frame === 'bell'), o13 = atlas.offset('town:T3', 'town:T1');
  let b = draw(w).d.of(/^bell_b/); ok(b.length === 2 && same(b[0], { x: bell.x, y: bell.y - 30 }) && same(b[1], { x: bell.x + o13.x, y: bell.y - 30 + o13.y }), '附近两个镇的钟都挂着');
  ok(wires.length === 1 && wires[0].town === 'T1', '进镇：接上自己镇的频道');
  /* 边界上来回走：频道不断 */
  for (let i = 0; i < 12; i++) { w.cross(i % 2 ? 'road:3' : 'town:T3', NEAR); w.run(1); } ok(wires.length === 1, '在边界上来回走十二趟：频道一次没断');
  w.enter('town:T1', NEAR, 448, 460); w.run(0.1); w.party.ring('star'); w.run(0.3);
  b = draw(w).d.of(/^bell_b/); ok(b.filter((x) => x.n !== 'bell_b0').length <= 1 && b.find((x) => x.n !== 'bell_b0' && x.y > 0), '敲了：只有这个镇的钟在晃');
  w.run(LEAD + 2); const plan = plans.starPlan(w.game.backend.fun.view().seed);
  const shot = () => draw(w).d.of(/^(star_|big_)/).map((s) => ({ n: s.n, ...w.abs(s) })), s0 = shot(); w.cross('road:3'); const s1 = shot();
  ok(s0.length > 0 && s0.length === s1.length && s0.every((s, i) => s.n === s1[i].n && same(s, s1[i])), '走到路上：地上的 ' + s0.length + ' 颗星还在原来的地方');
  const spots = W.party.starSpots(w.region('town:T1').map), at = W.party.starPlaces(spots, plan), T = () => w.game.backend.fun.view().t;
  const grab = () => { const i = plan.findIndex((s, k) => T() > s.at + 50 && T() < s.end - 500 && !w.game.backend.fun.star(k)); if (i < 0) return -1; const r = w.region('town:T1'); w.player.x = at[i].x + r.dx; w.player.y = at[i].y + r.dy; w.run(0.4); return i; };
  const i0 = grab(); ok(i0 >= 0 && !w.game.backend.fun.star(i0), '人不算在镇里：不会捡到');
  w.cross('town:T1'); const i1 = grab(); ok(i1 >= 0 && !!w.game.backend.fun.star(i1), '回到镇里：位置对，走过去就捡到');
  ok(wires.length === 1 && w.game.backend.fun.view().phase === 'run', '这一局没断');
  /* 正玩着走进别的镇：等一会儿，回来接着玩；不回来就算到这儿 */
  w.cross('town:T3'); w.run(5); ok(w.game.backend.fun.town === 'T1', '玩到一半走进隔壁镇 5 秒：还等着'); w.cross('town:T1'); w.run(1); ok(w.game.backend.fun.view().phase === 'run', '回来接着玩');
  const ends = w.log.party.filter((e) => e.type === 'end').length; w.cross('town:T3'); w.run(9.5); await new Promise((r) => setTimeout(r, 5));
  const end = w.log.party.filter((e) => e.type === 'end'); ok(w.game.backend.fun.town === 'T3' && end.length === ends + 1 && end.at(-1).result.me && end.at(-1).result.me.n > 0 && wires.length === 2, '真走了：换到那个镇的频道，捡了几颗算几颗');
  ok(!draw(w).d.of(/^star_/).length, '换了镇：不画那一局的星了');
  w.cross('road:3'); w.run(1); w.cross('town:T1'); w.run(3); await new Promise((r) => setTimeout(r, 5)); ok(wires.length === 3 && w.game.backend.fun.town === 'T1', '没在玩：站稳两秒半就换回来');
  w.cross('town:T3'); w.run(0.2); ok(w.party.bellHint().text && w.game.backend.fun.town === 'T3', '站到钟跟前了：不用等，马上换');
  /* 大史莱姆 */
  const g = boot(); g.enter('town:T1', NEAR, 448, 460); g.run(0.1); g.party.ring('slime'); g.run(LEAD + 6); const b0 = g.party.boss(), A0 = g.abs(b0); g.cross('road:3'); const b1 = g.party.boss();
  ok(b0 && b1 && same(A0, g.abs(b1)) && g.party.at(b1.x, b1.y - 10) === null && g.party.ahead() === null, '大史莱姆：人在镇外也在原地，打不着'); g.cross('town:T1'); const b2 = g.party.boss(); g.player.x = b2.x + 34; g.player.y = b2.y + 8; ok(!!g.party.at(b2.x, b2.y - 10), '回来就能打');
  g.enter('town:T3', ['town:T3', 'town:T1'], 640, 60); ok(g.party.boss() && same(A0, g.abs(g.party.boss()), 200) && g.party.bellAt() === null, '传送以后没人告诉它平移，也自己对上');
  g.run(0.1); ok(g.game.backend.fun.town === 'T3', '坐电车过来的：马上换频道');
  /* “去”：一个地方一个地方地走 */
  const h = boot(); h.enter('wild:T1', ['wild:T1', 'town:T1'], 300, 300); h.run(0.1); h.party.go(); await new Promise((r) => setTimeout(r, 80)); const d = atlas.doors('wild:T1', 4).find((x) => x.to === 'town:T1'), dp = atlas.doorPoint('wild:T1', d, -14);
  ok(h.log.walk.length === 1 && near(h.log.walk[0][0], dp.x) && near(h.log.walk[0][1], dp.y) && dp.x < 0, '按“去”：在野外就往镇门口走');
  h.cross('town:T1'); h.run(0.1); await new Promise((r) => setTimeout(r, 80)); ok(h.log.walk.length === 2 && Math.abs(h.log.walk[1][0] - bell.x) < 30 && Math.abs(h.log.walk[1][1] - bell.y) < 60, '跨进镇：接着走到钟边上');
}

/* ================================================================== 圣诞 */
section('圣诞树、飘着的雪花');
{
  const w = world(fresh()); w.game.backend = { xmas: { view: () => ({ phase: 'open', mine: false }) } };
  const x = W.xmas.createXmasWorld({ game: w.game, art, gfx, effects: w.effects }); w.mods = [{ enter: x.leave, shift: x.shift }];
  w.enter('town:T1', ['town:T1', 'town:T3', 'road:3'], 320, 460); gfx.lookAt(w.player.x, w.player.y, null);
  const show = () => { const d = pad(); x.draw(d, w.cur, [], w.near); return d; }, tree = w.cur.map.spots.find((s) => s.kind === 'xmas_tree');
  x.tick(1.1, w.cur, [], []); let l = show().of(/^xptr_2/); const o = atlas.offset('town:T3', 'town:T1');
  ok(l.length === 2 && near(l[1].x - l[0].x, o.x) && near(l[1].y - l[0].y, o.y, 5) && near(l[0].x, tree.x), '附近两个镇的树上头都漂着礼物盒');
  w.cross('road:3'); gfx.lookAt(w.player.x, w.player.y, null); l = show().of(/^xptr_2/); ok(l.length === 2 && near(w.abs(l[0]).x, tree.x + atlas.place('town:T1').x * 16), '站在路上也看得见，屏幕边上不多画箭头');
  const hat = C.CLOTHES.hat_santa.idx, who = { x: 100, y: 200, moving: true, look: { hat } }; for (let i = 0; i < 20; i++) x.tick(0.05, w.cur, [who], []);
  const fl = () => show().of(/^xflake_/).map((f) => ({ x: f.x, y: f.y })), a = fl(); x.shift(-32, 480); const b = fl(); ok(a.length > 5 && a.length === b.length && a.every((f, i) => near(f.x - 32, b[i].x) && near(f.y + 480, b[i].y)), '帽子上飘下来的 ' + a.length + ' 片雪花一起平移');
  x.tick(0.05, w.cur, [], []); ok(fl().length >= a.length - 4, '平移以后没有一下子全落地');
  const d1 = pad(); x.draw(d1, w.region('town:T1'), []); ok(d1.of(/^xptr_/).length >= 1, '不给 regions 的老写法也行');
}

/* ================================================================== 牌子 */
section('牌子上的字、晚上的灯');
{
  const w = world(fresh()), signs = doc.getElementById('signs'), glow = doc.getElementById('glow');
  w.mods = [{ shift: deco.shift }];
  const NEAR = ['town:T1', 'town:T3', 'road:3'], cam = () => gfx.lookAt(w.player.x, w.player.y, null), T1 = 'town:T1';
  w.enter(T1, NEAR, 640, 100); for (const t of w.ctx.towns()) deco.setHomes(t.region, t.bySlot, 0, t.mine); cam();
  const spot = (el) => { const m = /translate\((-?\d+)px, ?(-?\d+)px\)/.exec(el.style.transform); return m && { x: +m[1] / gfx.view.css + gfx.view.x, y: +m[2] / gfx.view.css + gfx.view.y }; };
  const list = () => [...signs.children].map((el) => ({ text: el.textContent, el, ...spot(el) }));
  const go = (h = 12) => { cam(); deco.draw(w.near, w.player, h); return list(); };
  /* 每块牌子都去看一眼：字正好在“自己的坐标 + 偏移”上 */
  const miss = []; let most = 0;
  for (const key of ['town:T1', 'town:T3']) for (const p of w.region(key).map.props.filter((q) => q.homeSign)) {
    const r = w.region(key), m = w.slots(key.slice(5)).get(p.slot), want = key === T1 && p.slot === 0 ? '我的家' : m ? m.name + '的家' : '空房子';
    w.player.x = p.x + r.dx; w.player.y = p.y + r.dy; const l = go(), hit = l.find((s) => s.text === want && Math.abs(s.x - p.x - r.dx) < 30 && Math.abs(s.y - p.y - r.dy) < 20); if (!hit) miss.push(key + p.slot + want); most = Math.max(most, l.length);
  }
  ok(!miss.length, '两个镇的门牌都在各自的房子上，名字没串' + (miss.length ? '：' + miss : ''));
  const total = ['town:T1', 'town:T3'].reduce((n, k) => n + w.region(k).map.props.filter((q) => q.homeSign || q.decoOf).length, 0);
  ok(most > 0 && most < total, '页面里只放画面边上的（最多 ' + most + ' 块，一共 ' + total + ' 块）');
  const or = atlas.offset('road:3', T1); w.player.x = 640; w.player.y = or.y + 100;
  ok(go().some((s) => s.text === '路牌3' && near(s.x, 640 + or.x, 1) && near(s.y, 50 + or.y, 1)), '路自己带来的字（map.texts）也挂上了');
  /* 什么都没变：不碰页面 */
  let touched = 0; const mo = new win.MutationObserver((r) => { touched += r.length; }); mo.observe(signs, { childList: true, subtree: true, attributes: true, characterData: true }); mo.observe(glow, { childList: true, subtree: true, attributes: true });
  go(); go(); await Promise.resolve(); await new Promise((r) => setTimeout(r, 2)); ok(touched === 0, '画面没动：一个元素都不碰');
  for (const t of w.ctx.towns()) deco.setHomes(t.region, t.bySlot, 0, t.mine); go(); await new Promise((r) => setTimeout(r, 2)); ok(touched === 0, '住户没变，再来一份名单也不碰');
  /* 跨过去：屏幕上一动不动 */
  w.player.x = 640; w.player.y = 60; const p0 = go(23).map((s) => s.text + s.el.style.transform), g0 = [...glow.children].map((e) => e.style.transform); await new Promise((r) => setTimeout(r, 2)); touched = 0;
  w.cross('road:3'); const p1 = go(23).map((s) => s.text + s.el.style.transform), g1 = [...glow.children].map((e) => e.style.transform); await new Promise((r) => setTimeout(r, 2));
  ok(p0.length > 0 && p0.join() === p1.join() && g0.join() === g1.join() && touched === 0, '跨过边界：屏幕上的字和灯一动不动（' + p0.length + ' 块字、' + g0.length + ' 盏灯）'); mo.disconnect();
  /* 晚上的灯在对的地方 */
  w.enter(T1, NEAR, 448, 460); w.player.x = 448; w.player.y = 460; go(23); const r3 = w.region('town:T3');
  const lamp = w.cur.map.props.find((p) => p.frame === 'lamp'); const lit = (r) => { w.player.x = lamp.x + r.dx; w.player.y = lamp.y + r.dy; go(23); const css = gfx.view.css; return [...glow.children].some((e) => { const m = /translate\((-?\d+)px, ?(-?\d+)px\)/.exec(e.style.transform), R = parseFloat(e.style.width) / 2; return m && e.style.display !== 'none' && Math.abs((+m[1] + R) / css + gfx.view.x - lamp.x - r.dx) < 1 && Math.abs((+m[2] + R) / css + gfx.view.y - (lamp.y - 30) - r.dy) < 1; }); };
  ok(lit(w.cur) && lit(r3), '两个镇的路灯晚上都亮在灯上');
  /* 拆掉、走远、进屋 */
  deco.forget('town:T3'); w.near = [w.region(T1), r3]; w.player.x = r3.dx + 448; w.player.y = r3.dy + 400; ok(!go(23).length && ![...glow.children].some((e) => e.style.display !== 'none'), '拆掉的地方：字和灯都收走了');
  const np = r3.map.props.length; deco.decorate(r3.map); ok(r3.map.props.length === np && go().length > 0 && list().some((s) => /的家|空房子|种子|收购/.test(s.text)), '同一张地图又搭起来：牌子没摆两遍，字又挂上了'); deco.forget('town:T3');
  w.player.x = 448; w.player.y = 400; ok(go().length > 0, '自己镇的还在'); w.near = [{ map: { id: 'home', key: 'home', indoor: true }, dx: 0, dy: 0 }]; ok(!go().length && !glow.children.length, '进屋：全收走');
  deco.draw(w.region(T1), w.player, 12); ok(signs.children.length > 0, '只给一个场景的老写法也行');
  /* 雪 */
  w.near = [w.region(T1)]; const town = w.region(T1); let dots = []; onFill = (a) => dots.push(a.join()); const snap = (dt) => { dots = []; deco.tick(dt, town); return dots.join('|'); };
  cam(); snap(0.016); const q0 = snap(0); gfx.lookAt(w.player.x - 32, w.player.y + 48, null); deco.shift(-32, 48); const q1 = snap(0);
  gfx.lookAt(w.player.x - 12, w.player.y + 48, null); const q2 = snap(0); onFill = null;
  ok(q0.length > 100 && q0 === q1 && q1 !== q2, '跨过边界：飘着的雪一片没跳；镜头真的走了才挪');
}
section('没有位置可记的');
{
  const lv = W.levelup.createLevelUp({ game: { on() {} } }), h = W.held.createHeld(art); lv.shift(5, 5); h.shift(5, 5);
  ok(typeof lv.draw === 'function' && typeof h.pose === 'function', '升级的金光、手上的剑：shift 叫了也没事');
}
ok(!warns.length, '没有哪一块出错把自己关掉' + (warns.length ? '：' + warns.slice(0, 3).join(' | ') : ''));
ok(!unhandled.length, '没有没人接的出错' + (unhandled.length ? '：' + unhandled.map((e) => (e && e.stack) || e).join(' | ') : ''));
console.log(`\n${pass} 项通过，${fail} 项没过`);
process.exit(fail ? 1 : 0);
