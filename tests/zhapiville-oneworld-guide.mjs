#!/usr/bin/env node
/* 《扎啤小镇》一张大地图上的指路（world/guide.js、world/trail.js）、地名牌（ui/place.js）、路上和串门时界面怎么说。
   用法：node tests/zhapiville-oneworld-guide.mjs <放了《扎啤小镇》的网站文件夹> [装着 jsdom 的 node_modules]
   地方（Region）用替身：真的地图、真的摆法（atlas.js），一块一块拼起来，走过边界就把坐标整个平移，和 design.md 说的一样。
   查的事：光带穿过好几个地方铺到目的地、门选得对、没工具包停在门口、广场和远的镇该走还是该坐车、平移的时候一个像素都不跳、
   站在路上和别人镇上也只指我自己的镇、花的时间；地名牌真走进去才亮、来回踩边界不闪。 */
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const G = path.join(path.resolve(process.argv[2] || ''), 'zhapiville'), NM = process.argv[3] ? path.resolve(process.argv[3]) : '';
const read = (p) => fs.readFileSync(path.join(G, p), 'utf8'), url = (p) => pathToFileURL(path.join(G, p)).href;
let pass = 0, fail = 0;
const ok = (c, what) => { if (c) { pass++; console.log('  ✓ ' + what); } else { fail++; console.log('  ✗ ' + what); } };
const solid = (g) => { g.buildCollision(); return g; };
const section = (t) => console.log('\n' + t);

// ================================================================ 画图的部分换成记账的
const pics = globalThis.__pics = [];
const stub = `
const V3 = () => ({ x: 0, y: 0, z: 0, set(x, y, z) { this.x = x; this.y = y; this.z = z; } });
const THREE = { Group: class { add() {} }, Texture: class { constructor(i) { this.image = i; } }, DataTexture: class { constructor(d, w, h) { this.data = d; this.w = w; this.h = h; this.times = 0; } set needsUpdate(v) { this.times++; } dispose() {} },
  BufferGeometry: class { setAttribute() {} setIndex() {} dispose() {} }, BufferAttribute: class {}, MeshBasicMaterial: class { constructor(o) { this.map = o.map; } dispose() {} },
  Mesh: class { constructor(g, m) { this.geometry = g; this.material = m; this.position = V3(); this.visible = true; if (m && m.map && m.map.data) globalThis.__pics.push(this); } } };
const TILE = 16, Z = { fx: 5, shadow: 1 }, zOf = () => 0; class Layer { begin() {} add() {} end() {} } const QuadBatch = Layer; const loadAtlas = async () => ({ missing: true });`;
const js = (src) => 'data:text/javascript;base64,' + Buffer.from(src).toString('base64');
const swap = (p, more = (s) => s) => more(read(p).replace(/import \{[^}]*\} from '\.\.\/engine\/gfx\.js[^']*';/, stub).replace(/from '\.\/maps\.js[^']*'/, `from '${url('src/world/maps.js')}'`));
const trailURL = js(swap('src/world/trail.js'));
globalThis.document = { createElement: () => ({ getContext: () => ({ fillRect() {} }) }) };
const { Ground } = await import(url('src/world/ground.js'));
const { makeRoute } = await import(trailURL);
const { createGuide } = await import(js(swap('src/world/guide.js', (s) => s.replace("'./homekey.js'", `'${url('src/world/homekey.js')}'`).replace("'./trail.js'", `'${trailURL}'`).replace("'../ui/pix.js'", `'${url('src/ui/pix.js')}'`))));
const maps = await import(url('src/world/maps.js')), atlas = await import(url('src/world/atlas.js')), T = maps.T;
const frames = {}; for (const f of fs.readdirSync(path.join(G, 'assets')).filter((n) => n.endsWith('.json'))) Object.assign(frames, JSON.parse(read('assets/' + f)).frames);
const art = { has: (n) => n in frames, frame: (n) => ({ ax: 0, ay: 20, ...frames[n] }), anim: () => null };

// ================================================================ 替身：一块一块的地方
const BUILD = { town: 'buildTown', wild: 'buildWild', wild2: 'buildWild2', wild3: 'buildWild3', plaza: 'buildPlaza' };
let TOWNS = 6; const made = new Map();
function mapOf(key) {
  const p = atlas.place(key); let m;
  if (p.kind === 'road') {
    m = { id: 'road', w: p.w, h: p.h, terrain: new Uint8Array(p.w * p.h).fill(T.grass), decals: [], props: [], plots: [], spots: [], exits: [], nodes: [], walkOver: new Uint8Array(p.w * p.h) };
    for (let y = 0; y < p.h; y++) m.terrain[y * p.w + 40] = m.terrain[y * p.w + 41] = T.dirt;
  } else m = maps[BUILD[p.kind]]();
  /* 开口：把门口那几格的边树拿掉、铺上路，一直接到里头 */
  for (const d of atlas.doors(key, 9999)) if (d.side === 'n' || d.side === 's') {
    if (p.kind !== 'town' && p.kind !== 'plaza') continue;
    const y0 = d.side === 'n' ? 0 : m.h - (p.kind === 'town' ? 4 : 6), y1 = d.side === 'n' ? (p.kind === 'town' ? 15 : 7) : m.h - 1;
    m.props = m.props.filter((q) => !(q.x > (d.lo - 1) * 16 && q.x < (d.hi + 1) * 16 && q.y > (y0 - 1) * 16 && q.y < (y1 + 2) * 16));
    for (let y = y0; y <= y1; y++) for (let x = d.hi - 2; x < d.hi; x++) m.terrain[y * m.w + x] = T.dirt;
  }
  m.key = key; m.town = p.town; return m;
}
class Region {
  constructor(key) { this.key = key; this.p = atlas.place(key); this.s = solid(new Ground(art, mapOf(key))); this.map = this.s.map; this.pxW = this.map.w * 16; this.pxH = this.map.h * 16; }
  own(tx, ty) {
    const { w, h } = this.map;
    if (this.p.kind === 'road' && (tx < 36 || tx > 45)) return false;
    const side = tx === 0 ? 'w' : ty === 0 ? 'n' : tx === w - 1 ? 'e' : ty === h - 1 ? 's' : '';
    if (side && !atlas.doors(this.key, TOWNS).some((d) => d.side === side && (side === 'n' || side === 's' ? tx >= d.lo && tx < d.hi : ty >= d.lo && ty < d.hi))) return false;
    return this.s.walkable(tx, ty);
  }
  find(tx, ty) { if (tx >= 0 && ty >= 0 && tx < this.map.w && ty < this.map.h) return [this, tx, ty]; const q = atlas.regionAt(tx + this.p.x, ty + this.p.y, TOWNS); return q ? [region(q.key), tx + this.p.x - q.x, ty + this.p.y - q.y] : null; }
  walkable(tx, ty) { const f = this.find(tx, ty); return !!f && f[0].own(f[1], f[2]); }
  isWater(tx, ty) { const f = this.find(tx, ty); return !!f && f[0].s.isWater(f[1], f[2]); }
  terrainAt(tx, ty) { const f = this.find(tx, ty); return f ? f[0].map.terrain[f[2] * f[0].map.w + f[1]] : T.forest; }
  blocked(x0, y0, x1, y1) {
    const hit = new Set(), at = (x, y) => { const f = this.find(Math.floor(x / 16), Math.floor(y / 16)); if (f) hit.add(f[0]); return !!f; };
    if (![[x0, y0], [x1, y0], [x0, y1], [x1, y1]].every(([x, y]) => at(x, y))) return true;
    for (const r of hit) { const ox = (this.p.x - r.p.x) * 16, oy = (this.p.y - r.p.y) * 16; if (r.s.blocked(Math.max(0, x0 + ox), Math.max(0, y0 + oy), Math.min(r.pxW - 0.01, x1 + ox), Math.min(r.pxH - 0.01, y1 + oy))) return true; }
    return false;
  }
  nearestWalkable(tx, ty, fx, fy, max = 4) { if (this.walkable(tx, ty)) return [tx, ty]; let best = null, bd = 1e9; for (let y = -max; y <= max; y++) for (let x = -max; x <= max; x++) if (this.walkable(tx + x, ty + y)) { const d = Math.hypot(x, y) + Math.hypot(tx + x - fx, ty + y - fy) * 0.05; if (d < bd) { bd = d; best = [tx + x, ty + y]; } } return best; }
  /* A*：格子可以越过自己的边；cost(tx, ty) 两个参数 */
  findPath(sx, sy, gx, gy, limit = 4000, cost = null) {
    finds++;
    const K = (x, y) => (y + 4096) * 16384 + x + 4096, s = [Math.floor(sx / 16), Math.floor((sy - 3) / 16)]; let g = [Math.floor(gx / 16), Math.floor((gy - 3) / 16)];
    if (!this.walkable(...g)) { g = this.nearestWalkable(g[0], g[1], s[0], s[1], 4); if (!g) return null; }
    if (s[0] === g[0] && s[1] === g[1]) return [{ x: gx, y: gy }];
    const hf = (x, y) => { const a = Math.abs(x - g[0]), b = Math.abs(y - g[1]); return Math.max(a, b) + 0.414 * Math.min(a, b); };
    const nodes = new Map(), heap = [], push = (n) => { let i = heap.push(n) - 1; while (i) { const p = (i - 1) >> 1; if (heap[p].f <= n.f) break; heap[i] = heap[p]; i = p; } heap[i] = n; };
    const pop = () => { const top = heap[0], n = heap.pop(); if (heap.length) { let i = 0; for (;;) { let c = i * 2 + 1; if (c >= heap.length) break; if (c + 1 < heap.length && heap[c + 1].f < heap[c].f) c++; if (heap[c].f >= n.f) break; heap[i] = heap[c]; i = c; } heap[i] = n; } return top; };
    const st = { x: s[0], y: s[1], g: 0, f: 0, from: null }; nodes.set(K(...s), st); push(st); let n = 0;
    while (heap.length && n < limit) {
      const c = pop(); if (c.done) continue; c.done = true; n++;
      if (c.x === g[0] && c.y === g[1]) { const out = []; for (let q = c; q.from; q = q.from) out.push({ x: q.x * 16 + 8, y: q.y * 16 + 11 }); out.reverse(); if (!this.blocked(gx - 4, gy - 4, gx + 4, gy) && Math.floor(gx / 16) === g[0]) out[out.length - 1] = { x: gx, y: gy }; return out; }
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
        if (!dx && !dy) continue; const x = c.x + dx, y = c.y + dy; if (!this.walkable(x, y) || (dx && dy && (!this.walkable(x, c.y) || !this.walkable(c.x, y)))) continue;
        const ng = c.g + (dx && dy ? 1.414 : 1) * (cost ? cost(x, y) : 1), k = K(x, y), o = nodes.get(k); if (o && (o.done || o.g <= ng)) continue;
        const q = { x, y, g: ng, f: ng + hf(x, y), from: c }; if (o) o.done = true; nodes.set(k, q); push(q);
      }
    }
    return null;
  }
}
let finds = 0;
const region = (key) => { if (!made.has(key)) made.set(key, new Region(key)); return made.get(key); };

/** 一局：我住 T1 第 3 户，gear = 有哪些工具包 */
function play({ at, x, y, town = 'T1', slot = 3, gear = [], coins = 50, view: vw = 480, viewH = 270 }) {
  const player = { x: x * 16 + 8, y: y * 16 + 11 }, view = { town, visiting: false }, gfx = { scene: { add() {} }, view: { x: 0, y: 0, w: vw, h: viewH, css: 2 } };
  let cur = region(at), now = null, mobs = [];
  const game = { state: { town, slot, coins }, tool: '', content: { ECON: { tramFare: 2 } }, rules: { hasGear: (_, k) => gear.includes(k) } };
  const cam = () => { gfx.view.x = Math.round(player.x - vw / 2); gfx.view.y = Math.round(player.y - viewH / 2); };
  const w = {
    cur: () => cur, player, view, atlas, townCount: () => TOWNS, plot: () => null, target: () => now, hint: () => ({ can: true }), fishing: () => false, project: () => null, mobs: () => mobs, gone: () => new Set(), help: () => [],
    regions: () => atlas.regionsIn(cur.p.x + Math.floor(gfx.view.x / 16) - 6, cur.p.y + Math.floor(gfx.view.y / 16) - 6, cur.p.x + Math.ceil((gfx.view.x + vw) / 16) + 6, cur.p.y + Math.ceil((gfx.view.y + viewH) / 16) + 6, TOWNS).map((p) => region(p.key)),
  };
  const seat = () => { const p = cur.p; view.visiting = !!p.town && p.town !== town; view.town = p.town || town; cam(); };
  const guide = createGuide({ gfx, art, game, w, base: '' }), signs = [], layer = { add: (f, sx, sy) => signs.push([f.name, sx - gfx.view.x, sy - gfx.view.y]) }; seat();
  const o = {
    player, view, game, guide, gfx, crossed: [], signs,
    get at() { return cur.key; }, set mobs(l) { mobs = l; }, set now(t) { now = t; },
    /** 传送：坐车、进出屋（不平移，直接换） */
    jump(key, tx, ty) { cur = region(key); player.x = tx * 16 + 8; player.y = ty * 16 + 11; seat(); },
    frame(dt = 1 / 30) { cam(); guide.tick(dt); signs.length = 0; guide.draw(layer, layer); },
    /** 走过边界：先平移，再换地方 */
    border() {
      const tx = Math.floor(player.x / 16), ty = Math.floor((player.y - 3) / 16); if (tx >= 0 && ty >= 0 && tx < cur.map.w && ty < cur.map.h) return false;
      const q = atlas.regionAt(tx + cur.p.x, ty + cur.p.y, TOWNS); if (!q) return false;
      const d = atlas.offset(cur.key, q.key); player.x += d.x; player.y += d.y; for (const m of mobs) { m.x += d.x; m.y += d.y; } guide.shift(d.x, d.y); cur = region(q.key); seat(); o.crossed.push(q.key); return true;
    },
    /** 照着光带走；each 每一帧看一眼 */
    walk(sec, each) {
      for (let t = 0; t < sec; t += 1 / 30) {
        o.frame(); const i = guide.info(); if (each && each(i) === false) return i;
        if (i.arrived && i.dist < 12) return i;
        const a = guide.ahead(10); if (!a) continue; const d = Math.hypot(a.x - player.x, a.y - player.y), s = Math.min(d, 3); if (d > 0.5) { player.x += (a.x - player.x) / d * s; player.y += (a.y - player.y) / d * s; }
        o.border();
      }
      return guide.info();
    },
  };
  return o;
}
const DOOR = { scene: 'town', spot: 'door', own: true, icon: 'ui:home' }, STATION = { scene: 'town', spot: 'station', icon: 'ui:coin' };
const trailPic = () => pics[pics.length - 1];

// ================================================================
section('光带穿过好几个地方，一路铺到目的地');
{
  const g = play({ at: 'plaza', x: 25, y: 20 }); g.guide.set(DOOR); g.frame(); g.frame();
  const i = g.guide.info(), p = g.guide.path();
  ok(i.on && i.gate && !!p, `广场上想回家：先铺到大路口（${Math.round(p.n / 16)} 格）`);
  let lost = 0, thin = 0, sharp = 0, seen = 0; const ends = new Set();
  const e = g.walk(60, (q) => { ends.add(q.id); if (!q.on) lost++; const r = g.guide.path(); if (!r && q.dist > 30) thin++; if (r) { seen++; const m = trailPic(); if (!m.visible && q.dist > 60) thin++; for (let k = 1; k < r.n; k += 7) if (Math.hypot(r.x[k] - r.x[k - 1], r.y[k] - r.y[k - 1]) > 1.6) sharp++; } });
  ok(e.arrived && g.at === 'town:T1' && g.crossed.join() === 'road:1,town:T1', '一路走到自己家门口：' + g.crossed.join(' → '));
  ok(!lost && !thin && !sharp, `路上每一帧光带都在、不断开（${seen} 帧，经过 ${[...ends].length} 段）`);
}
{
  const g = play({ at: 'town:T1', x: 30, y: 25, gear: ['kit2', 'kit3'] }), n0 = region('wild3:T1').map.nodes[0];
  g.guide.set({ scene: 'wild3', nodes: [n0.kind], icon: 'item:' + n0.kind }); const e = g.walk(140);
  ok(e.arrived && g.crossed.join() === 'wild:T1,wild2:T1,wild3:T1', '从镇上一直走到雪山里要采的东西跟前：' + g.crossed.join(' → '));
}
section('缺工具包：停在那道门口');
{
  const g = play({ at: 'wild:T1', x: 30, y: 23 }), n0 = region('wild2:T1').map.nodes[0]; g.guide.set({ scene: 'wild2', nodes: [n0.kind], icon: 'x' });
  let bad = 0; g.walk(25, (i) => { if (!i.gate || i.arrived) bad++; });
  const door = atlas.doorPoint('wild:T1', atlas.doors('wild:T1', TOWNS).find((d) => d.need));
  ok(!bad && g.at === 'wild:T1' && Math.hypot(g.player.x - door.x, g.player.y - door.y) < 40, '没有工具包：光带只铺到深林的牌坊底下，不算到了');
}
section('走着去还是坐电车');
{
  const g = play({ at: 'plaza', x: 25, y: 28 }); g.guide.set(DOOR); g.frame(); ok(!g.guide.info().tram && g.guide.info().gate, '广场 → 紧挨着的一号镇：走着去');
  const far = play({ at: 'plaza', x: 25, y: 28, town: 'T5' }); far.guide.set(DOOR); far.frame(); const i = far.guide.info();
  ok(i.tram && Math.hypot(i.x - 28.6 * 16, i.y - 34.3 * 16) < 20, '广场 → 隔着两个镇的五号镇：去广场的电车站');
  const e = far.walk(20, (q) => !q.near); far.now = { type: 'spot', spot: region('plaza').map.spots.find((s) => s.kind === 'tram') }; far.frame();
  ok(e.near && !e.arrived && far.signs.some((s) => /^g_keyE/.test(s[0])), '走到电车跟前：牌子上亮出 E（但这儿还不是目的地）');
  far.jump('town:T5', 33, 32); far.now = null; far.frame(); far.frame(); const j = far.guide.info(), r = far.guide.path();
  ok(!j.tram && !j.gate && r && Math.hypot(r.x[0] - far.player.x, r.y[0] - far.player.y) < 3, '下了车：光带从脚下重新铺到自己家');
  const poor = play({ at: 'plaza', x: 25, y: 28, town: 'T5', coins: 1 }); poor.guide.set(DOOR); poor.frame(); ok(!poor.guide.info().tram, '买不起车票的：不指电车站，走着回');
  /* 站在主意最难拿的地方来回走，不变来变去 */
  const flip = play({ at: 'road:3', x: 40, y: 15, town: 'T5' }); flip.guide.set(DOOR); let was = null, n = 0;
  for (let k = 0; k < 400; k++) { flip.player.y = (15 + Math.sin(k / 9) * 5) * 16; flip.frame(0.1); const q = flip.guide.info().tram; if (was !== null && q !== was) n++; was = q; } ok(n <= 1, `在路上来回走：主意最多变一次（${n} 次）`);
}
section('站在别的地方，指的还是我自己的镇');
{
  const g = play({ at: 'town:T2', x: 30, y: 25 }); g.guide.set(DOOR); g.frame(); g.frame(); const i = g.guide.info(); ok(g.view.visiting && i.on && i.id !== 'spot:door:3', '串门时想回自己家：不会指成别人镇上同一个位置的房子');
  g.guide.set(STATION); g.frame(); ok(g.guide.info().id === 'spot:station:' && !g.guide.info().gate, '串门时去收购站：就用眼前这个镇的');
  g.guide.set({ scene: 'town', cells: [[1, 1]], tool: 'hoe', icon: 'x' }); g.frame(); ok(g.guide.info().id !== 'cell:1,1', '串门时去自己的地：不会指到别人的地里');
  const r = play({ at: 'road:1', x: 40, y: 6 }); r.guide.set(STATION); const e = r.walk(30); ok(e.arrived && r.at === 'town:T1', '站在大路上：往自己镇走，走得到收购站');
  ok(r.guide.env().scene === 'town' && r.guide.env().place === 'town:T1', 'env() 说得出现在在哪个地方');
}
{
  const g = play({ at: 'town:T1', x: 62, y: 15 }); g.guide.set({ scene: 'wild', mobs: ['slime'], icon: 'x' }); g.frame(); ok(g.guide.info().gate, '小怪还没看见：先指野外的门口');
  g.walk(6, () => g.at !== 'wild:T1'); const id = g.guide.info().id; g.mobs = [{ id: 7, kind: 'slime', x: g.player.x + 100, y: g.player.y }]; g.frame(0.3); g.frame(); ok(g.at === 'wild:T1' && g.guide.info().id === 'mob:7', `一走进野外就改成指小怪（刚才是 ${id}）`);
}
{ /* 钓鱼的岸边：每个镇各记各的，坐标不串 */
  const g = play({ at: 'road:1', x: 40, y: 2, town: 'T1' }); g.guide.set({ scene: 'town', water: true, tool: 'rod', icon: 'x' }); const e = g.walk(40);
  ok(e.arrived && g.at === 'town:T1' && region('town:T1').walkable(Math.floor(g.player.x / 16), Math.floor((g.player.y - 3) / 16)), '从大路上去水边钓鱼：走得到、站得住');
}
section('坐标平移：一个像素都不跳');
{
  const g = play({ at: 'plaza', x: 31, y: 3 }); g.guide.set(DOOR); for (let k = 0; k < 20; k++) g.frame();
  let checked = 0, jump = 0, repaint = 0, phase = 0; const inner = g.border;
  const same = (a, b) => { let n = 0; for (let k = 0; k < a.length; k++) if (a[k] !== b[k]) n++; return n; };
  g.border = null;
  /* 自己一步步走，走过边界的那一下前后各画一次：时间不走，画面应该一模一样 */
  for (let t = 0; t < 900 && checked < 2; t++) {
    const a = g.guide.ahead(10); const d = Math.hypot(a.x - g.player.x, a.y - g.player.y); g.player.x += (a.x - g.player.x) / d * 3; g.player.y += (a.y - g.player.y) / d * 3;
    g.frame(); const m = trailPic(), sx = m.position.x - g.gfx.view.x, sy = m.position.y - g.gfx.view.y, data = m.material.map.data.slice(), times = m.material.map.times, sg = JSON.stringify(g.signs), path0 = g.guide.path();
    const was = g.guide.info(), px = g.player.x; if (!inner()) continue; checked++;
    g.frame(0);
    const now = trailPic(); if (Math.abs(now.position.x - g.gfx.view.x - sx) > 0.01 || Math.abs(now.position.y - g.gfx.view.y - sy) > 0.01 || same(data, now.material.map.data)) jump++;
    if (now.material.map.times !== times || g.guide.path() !== path0) repaint++;
    if (JSON.stringify(g.signs) !== sg) phase++;
    void was; void px;
  }
  ok(checked === 2 && !jump, `走过 ${checked} 道边界：光带在画面上的位置和每个像素都没变`); ok(!repaint, '没有重画，也没有重新找路'); ok(!phase, '牌子和箭头也停在原处');
  /* 路往前接一段的时候：脚边那一截的花样接得上 */
  const h = play({ at: 'plaza', x: 31, y: 6 }); h.guide.set(DOOR); for (let k = 0; k < 12; k++) h.frame(); let last = null, grew = 0, off = 0, dim = 0;
  h.walk(40, () => { const r = h.guide.path(); if (!r) return; const m = trailPic(); let max = 0; const D = m.material.map.data; for (let k = 3; k < D.length; k += 4) if (D[k] > max) max = D[k]; if (last && max < 250 && h.guide.info().dist > 60) dim++;
    if (last && r !== last.r) { grew++; /* 找出人脚下这一点在新旧两条线上的相位 */ const at = (q) => { let b = 0, bd = 1e9; for (let k = 0; k < q.n; k++) { const d = Math.hypot(q.x[k] - h.player.x, q.y[k] - h.player.y); if (d < bd) { bd = d; b = k; } } return b - (q.n - 1) + (q.ph || 0); }; const c = ((at(r) - last.ph(h.player)) % 38 + 38) % 38, z = Math.min(c, 38 - c); if (z > 4) off++; }
    const copy = { n: r.n, x: r.x.slice(), y: r.y.slice(), ph: r.ph || 0 }; last = { r, ph: (p) => { let b = 0, bd = 1e9; for (let k = 0; k < copy.n; k++) { const d = Math.hypot(copy.x[k] - p.x, copy.y[k] - p.y); if (d < bd) { bd = d; b = k; } } return b - (copy.n - 1) + copy.ph; } }; });
  ok(grew >= 1 && !off && !dim, `路往前接了 ${grew} 次：流动的花样接得上（错开的 ${off} 次），也没有从头亮起（暗下去 ${dim} 帧）`);
}
section('花多少时间');
{
  const g = play({ at: 'town:T1', x: 5, y: 50, gear: ['kit2', 'kit3'] }); let worst = 0, sum = 0, n = 0; g.guide.set({ scene: 'wild2', nodes: [region('wild2:T1').map.nodes[0].kind], icon: 'x' }); finds = 0;
  g.walk(120, () => { const t = performance.now(); g.frame(0); const d = performance.now() - t; worst = Math.max(worst, d); });
  const f = finds; ok(f < 60, `走上百格的一趟只找了 ${f} 段路（不是每一帧都找）`);
  const s = region('town:T1'), o = atlas.offset('plaza', 'town:T1'), via = [{ x: 648, y: 54 * 16 }, { x: 648, y: 70 * 16 }];
  for (let k = 0; k < 20; k++) { const t = performance.now(), r = makeRoute(s, { x: 60, y: 260 }, { x: 28.6 * 16 + o.x, y: 34 * 16 + o.y }, via), d = performance.now() - t; if (!r) { n = -99; break; } sum += d; n++; worst = Math.max(worst, d); if (!k) console.log(`    镇的西北角 → 广场电车站：${Math.round(r.n / 16)} 格`); }
  ok(n === 20 && sum / n < 40, `一口气铺过三个地方：平均 ${(sum / n).toFixed(1)} 毫秒`);
}

// ================================================================ 界面
section('地名牌：什么时候亮');
const plain = (p) => js(read(p).replace(/^import .*$/gm, ''));
{
  const { createTeller, timeOf } = await import(plain('src/ui/place.js')); let now = 0, t = createTeller();
  /* 一串 [在哪儿, 待几秒] → 亮过哪几块 */
  const run = (list) => { const out = []; for (const [k, s] of list) for (let i = 0; i < s * 5; i++) { now += 200; const r = t.at(k, now); if (r) { out.push(r); t.done(); } } return out.join(); };
  ok(run([['town:T1', 5]]) === '', '刚打开游戏站在自己镇上：不亮');
  ok(run([['road:1', 4], ['plaza', 5]]) === 'plaza', '走过大路（不亮）进广场：亮一次');
  ok(run([['road:1', 0.4], ['plaza', 0.4], ['road:1', 0.4], ['plaza', 3], ['road:1', 6], ['plaza', 3]]) === '', '在边界上来回踩、二十秒里又回来：都不亮');
  ok(run([['road:1', 30], ['town:T1', 0.6], ['road:1', 2], ['town:T1', 4]]) === 'town:T1', '只踩进去一脚不算；真走进去才亮');
  ok(run([['home', 60], ['town:T1', 5]]) === '', '在屋里待了一分钟再出来：还是这个镇，不亮');
  ok(run([['wild:T1', 3], ['wild2:T1', 3], ['wild3:T1', 3]]) === 'wild:T1,wild2:T1,wild3:T1', '一路往里走：野外、深林、雪山各亮一次');
  ok(timeOf(12) === 'day' && timeOf(18) === 'dusk' && timeOf(23) === 'night' && timeOf(3) === 'night', '天色跟着钟点');
}
section('教学条怎么说');
{
  globalThis.document = undefined; const L = await import(url('src/guide/lessons.js')), R = await import(url('src/rules/index.js'));
  const go = (scene, step, info = {}) => L.moment({ id: 'x', goal: { step }, scene, info, walked: true, hits: {} }).text;
  ok(go('road', { scene: 'town', spot: 'station' }) === '跟着光走，回镇里' && go('town', { scene: 'wild', nodes: ['copper'] }) === '跟着光走，去野外' && go('home', { scene: 'wild', nodes: ['copper'] }) === '跟着光走，先出屋', '大路上、镇上、屋里各说各的');
  ok(go('plaza', { scene: 'town', spot: 'station' }, { tram: true }) === '跟着光走，去电车站', '太远要坐车的时候说清楚是去电车站');
  const st = R.newState({ uid: 'u', name: 'a', town: 'T1', slot: 0, now: Date.UTC(2026, 11, 20) }), book = { tail: true, hits: {}, skip: [] };
  ok(L.lesson(book, st, Date.UTC(2026, 11, 28), { scene: 'road' }) === null && L.lesson(book, st, Date.UTC(2026, 11, 28), { scene: 'town', visiting: true }) === null, '在大路上、在别人镇上玩着：不冒出新的课');
}
if (NM) {
  section('左上角的小卡、电车、地名牌（真的界面代码）');
  const { createRequire } = await import('node:module'), { JSDOM } = createRequire(path.join(NM, 'x.js'))('jsdom');
  const dom = new JSDOM('<!doctype html><body><canvas id="game"></canvas><div id="ui"><div class="tn-todo"></div><div class="tn-v-leftrow"></div><div class="tn-dock"></div></div></body>', { url: 'http://localhost/', pretendToBeVisual: false }), win = dom.window;
  let now = Date.UTC(2026, 11, 24, 4); const every = [], once = [];
  const put = (k, v) => Object.defineProperty(globalThis, k, { value: v, configurable: true, writable: true });
  win.HTMLCanvasElement.prototype.getContext = () => new Proxy({}, { get: (_, k) => (k === 'createImageData' ? (w, h) => ({ data: new Uint8ClampedArray(w * h * 4) }) : () => {}), set: () => true }); win.Element.prototype.scrollIntoView = () => {};
  for (const k of ['document', 'localStorage', 'Node', 'HTMLElement', 'Element', 'Event', 'KeyboardEvent', 'MouseEvent', 'CustomEvent']) put(k, win[k]);
  put('window', win); put('navigator', win.navigator); put('matchMedia', () => ({ matches: false, addEventListener() {} })); put('getComputedStyle', win.getComputedStyle.bind(win)); put('requestAnimationFrame', () => 0);
  put('Image', class { set src(v) { queueMicrotask(() => this.onload && this.onload()); } });
  put('fetch', async (u) => { const f = String(u).replace(/^file:\/\//, '').replace(/\?.*/, ''); return fs.existsSync(f) ? { ok: true, json: async () => JSON.parse(fs.readFileSync(f, 'utf8')) } : { ok: false, status: 404, json: async () => null }; });
  const later = globalThis.setImmediate; Date.now = () => now; performance.now = () => now;
  put('setInterval', (fn, ms) => { every.push({ fn, ms, at: now + ms }); return every.length; }); put('clearInterval', (i) => { if (every[i - 1]) every[i - 1].fn = null; });
  put('setTimeout', (fn, ms = 0) => { once.push({ fn, at: now + ms }); return once.length; }); put('clearTimeout', (i) => { if (once[i - 1]) once[i - 1].fn = null; });
  const run = async (ms) => { for (const end = now + ms; now < end;) { now += 50; for (const t of once) if (t.fn && t.at <= now) { const f = t.fn; t.fn = null; f(); } for (const t of every) if (t.fn && t.at <= now) { t.at = now + t.ms; t.fn(); } await new Promise((r) => later(r)); } };
  const R = await import(url('src/rules/index.js')), C = R.CONTENT, st = R.newState({ uid: 'u_vet', name: '小禾', town: 'T1', slot: 0, now: now - 6 * 864e5 }); Object.assign(st, { xp: 900, crafts: ['farm', 'wood'], trial: null, coins: 400, story: { read: ['arrive'] } });
  const subs = {}, on = (n, f) => (subs[n] = subs[n] || []).push(f), emit = (n, v) => (subs[n] || []).forEach((f) => f(v));
  let info = { on: true, near: false, id: 'a', dist: 300, x: 900, y: 40 }, set = null; const walks = [], rode = [];
  const world = { scene: 'town', place: 'town:T1', view: { town: 'T1', visiting: false }, player: { x: 0, y: 0 }, hour: () => 12, walkTo: (x, y) => walks.push([x, y]), travel: async (o) => { rode.push(o); return true; }, target: null,
    guide: { env: () => ({ scene: world.scene, place: world.place, visiting: world.view.visiting, gone: new Set(), help: [], project: null }), set: (s) => { set = s; }, info: () => (set ? info : {}), ahead: (d) => ({ x: world.player.x + d, y: 7 }), keys() {}, avoid() {} } };
  const game = { state: st, rules: R, content: C, tool: 'hand', now: () => now, on, emit, setTool() {}, world, sfx: { play() {} }, backend: { market: { search: async () => ({ rows: [] }) }, town: { list: async () => [{ id: 'T1', pop: 2 }, { id: 'T2', pop: 3 }] } } };
  const ui = game.ui = { hud: { slots: () => ['hand', 'hoe'] }, panels: {}, registerPanel(n, f) { this.panels[n] = f; }, open(n) { this.panels[n](); }, close() {}, toast() {} };
  const at = async (scene, place, visiting = false, ms = 300) => { world.scene = scene; world.place = place; world.view = { town: visiting ? place.slice(5) : 'T1', visiting }; emit('scene', scene); await run(ms); };
  const $ = (q) => win.document.querySelector(q);
  for (const m of ['place', 'way', 'travel']) (await import(url('src/ui/' + m + '.js'))).default(ui, game);
  ui.way.turnOn(); await run(1500);

  const first = ui.way.goal(), sign = () => { const b = $('.tn-pl'); return b && !b.hidden && !b.classList.contains('out') ? b.textContent : ''; };
  ok(first && first.id !== 'back' && (set || first.step.panel) && !sign(), '在自己镇上：小卡写着该做的事，没有地名牌');
  await at('road', 'road:1', false, 2500); ok(ui.way.goal().id === 'back' && !set && !sign(), '走上大路：小卡只留「回自己镇」，地上不催，没有地名牌');
  await at('plaza', 'plaza', false, 2000); ok(sign() === '广场', '走进广场：地名牌「' + sign() + '」'); await run(3500); ok(!sign() && $('.tn-pl').hidden, '停一会儿自己走了');
  walks.length = 0; $('.tn-w-main').click(); await run(400); ok(set && set.spot === 'door' && walks.length >= 1, '点「回自己镇」：路亮了，人也走起来');
  for (let k = 0; k < 8; k++) { world.player.x += 60; await run(500); } const n = walks.length; ok(n >= 3, `一路自己往前接（${n} 截），不用再点`);
  await at('road', 'road:1'); ok(ui.way.goal().id === 'back' && !!set, '走上大路：还接着带');
  world.player.x += 60; await run(1300); ok(walks.length > n, '走过边界以后还在走'); const k0 = walks.length;
  win.dispatchEvent(new win.KeyboardEvent('keydown', { code: 'KeyW' })); for (let k = 0; k < 6; k++) { world.player.x += 60; await run(500); } ok(walks.length === k0, '自己按了方向键：就听自己的');
  await at('town', 'town:T1', false, 1500); ok(ui.way.goal().id === first.id, '回到自己镇：还是出门前那一件');
  await at('road', 'road:2', false, 1500); await at('town', 'town:T2', true, 2000); ok(ui.way.goal().id === 'back' && sign() === C.townName('T2'), '走进别人的镇：牌子「' + sign() + '」，小卡写着回自己镇');
  world.player.x += 60; ui.way.go({ id: 'pin:nest', title: '去看看蛋', icon: 'pix:egg', step: { scene: 'town', spot: 'nest', own: true, icon: 'pix:egg' } }); await at('road', 'road:2'); await at('plaza', 'plaza'); ok(ui.way.goal().id === 'pin:nest', '在外头点了「去看看蛋」：往回走路过广场，还接着带');
  await at('town', 'town:T1', false, 1500); await at('road', 'road:1', false, 1500); ok(ui.way.goal().id === 'pin:nest', '点了要去的地方，刚出镇门还记着'); await at('plaza', 'plaza', false, 300); ok(ui.way.goal().id === 'back', '一直走到广场去了：就不去了');
  /* 电车站：站在哪儿，哪一站就写着你在这儿 */
  const here = async () => { ui.open('tram'); await run(300); const s = [...win.document.querySelectorAll('.tn-v-stop.here')].map((x) => x.dataset.key); const p = await import(url('src/ui/core.js')); (p.closePanel || (() => {}))(); await run(300); return s.join(); };
  await at('plaza', 'plaza'); const a = await here(); await at('town', 'town:T2', true); const b = await here(); await at('road', 'road:2'); const c = await here();
  ok(a === 'stop:plaza' && b === 'stop:T2' && c === '', `电车线路图：广场「${a}」、走着进别的镇「${b}」、大路上不乱说`);
}
console.log(`\n${pass} 项通过，${fail} 项没过`); process.exit(fail ? 1 : 0);
