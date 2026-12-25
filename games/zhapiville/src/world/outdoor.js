/* 外头：连成一片的大地图，人走到哪儿就把哪儿搭出来，走远了就拆掉。
   三层东西，各走各的：
   - 地方（Region）：一个镇、一片野外、一段路……地图数据、挡路的、能不能走。离画面还有三屏远就先搭好，一帧最多搭一个。
   - 地皮：16×16 格一块，画面外一圈提前铺，一帧最多铺一块；走远了拆。
   - 树、房子这些站着的：只放画面附近的，每走几格重新摆一次。
   坐标：“活动坐标”就是我站着的那个地方（cur）自己的坐标。从一个地方走进另一个地方（go），所有东西一起挪一下，画面上什么都不动。
   这样不管大地图有多大，数字都很小，老存档、老页面用的坐标也一个不变。 */
import { THREE, TILE, Z, zOf, QuadBatch, Layer } from '../engine/gfx.js';
import * as maps from './maps.js';
import * as atlas from './atlas.js';
import { Ground } from './ground.js';
import { createOutskirts } from './outskirts.js';
import { buildStreet, openWest } from './streets.js';
import { layoutOf, streetLookOf } from '../data/homes.js';
import { SPOTS, decorAt } from '../data/townplan.js';
import { dress, flavour, toneInto, SITES } from './looks.js';
import { townPrecinct, plazaPrecinct, roadPrecinct } from './precinct.js';

const { T, TERRAIN_NAMES } = maps;
const C = 16;                                    /* 一块地皮多少格 */
const SOON = 8, AHEAD = 24, GONE = 40;           /* 地皮：画面外几格以内必须有、提前铺到多远、多远拆掉 */
const READY = 12, PRELOAD = 48, DROP = 90;       /* 地方：几格以内必须搭好、提前搭到多远、多远拆掉 */
const STEP = 8;                                  /* 站着的东西：走几格重摆一次 */
const PAD = [5, 3, 5, 9];                        /* 画面左、上、右、下各多放几格（树和房子往上长，所以下边多放） */
const LAYERS = [T.sand, T.dirt, T.grass, T.forest, T.snow, T.paving];
const BUILD = { town: maps.buildTown, wild: maps.buildWild, wild2: maps.buildWild2, wild3: maps.buildWild3 };

export function hash2(x, y) { let h = (x * 374761393 + y * 668265263) | 0; h = (h ^ (h >>> 13)) * 1274126177; return (h ^ (h >>> 16)) >>> 0; }

/* 每种地方只生成一次，别的镇照着抄一份：抄比生成快得多，地形那几张大表大家共用 */
const master = new Map();
function clone(v, memo) {
  if (!v || typeof v !== 'object' || ArrayBuffer.isView(v)) return v;
  let o = memo.get(v); if (o) return o;
  if (Array.isArray(v)) { o = new Array(v.length); memo.set(v, o); for (let i = 0; i < v.length; i++) o[i] = clone(v[i], memo); return o; }
  o = {}; memo.set(v, o); for (const k in v) o[k] = clone(v[k], memo); return o;
}
export function buildMap(key, towns) {
  const p = atlas.place(key), kind = p.kind; let m;
  if (kind === 'plaza') m = maps.buildPlaza(towns);
  else if (kind === 'road') m = maps.buildRoad(p.n, towns);
  else if (kind === 'street') m = buildStreet(p.s, layoutOf(atlas.townPlan(), p.s));
  else { if (!master.has(kind)) master.set(kind, BUILD[kind]()); m = clone(master.get(kind), new Map()); }
  m.key = key; m.town = p.town; dress(m, p, towns);
  if (kind === 'plaza') plazaPrecinct(m); if (key === 'road:1') roadPrecinct(m);
  if (key === 'town:T1') { if (atlas.streetCount()) openWest(m); townPrecinct(m, atlas.townPlan(), SITES, atlas.streetCount()); }
  return m;   /* 底图一样，每个镇再各自变装 */
}
/* 这个地方现在该长什么样，写成一句话：变了才重搭（路修通了、街往西长了、村长换了公共地上的东西） */
const shape = (key, towns) => {
  const p = atlas.place(key), plan = atlas.townPlan(), spots = (map) => SPOTS.filter((s) => s.map === map).map((s) => decorAt(plan, s.id)).join();
  if (p.kind === 'plaza' || p.kind === 'road') return atlas.doors(key, towns).map((d) => d.side).join('');
  if (key === 'town:T1') return (atlas.streetCount() ? 'w' : '') + spots('town');
  if (p.kind === 'street') return [atlas.streetCount() > p.s, layoutOf(plan, p.s), streetLookOf(plan, p.s), spots('street')].join('|');
  return '';
};

/* ============================== 一个地方 ============================== */
export class Region extends Ground {
  constructor(world, key, map) {
    super(world.art, map); this.world = world; this.key = key; this.p = atlas.place(key); this.kind = this.p.kind; this.town = this.p.town;
    /* 跟着这个地方走的画面（庄稼那一层挂在这里） */
    this.group = new THREE.Group(); world.gfx.scene.add(this.group);
    this.findDoors(); this.sort(); this.buildCollision();
  }
  /* 镇通到自己野外的那道门写上“要这个镇的票”；要不要、有没有，gear 说了算（world/toll.js，自己镇永远放行） */
  findDoors() { this.doors = atlas.doors(this.key, this.world.count); if (this.world.toll) for (const d of this.doors) if (this.kind === 'town' && d.to === 'wild:' + this.town) d.need = 'pass:' + this.town; }
  sort() {
    /* 按 y 排好存着，摆的时候只要挑，不用每次重排 */
    const l = this.map.props.concat(this.extra).filter((p) => !p.fx && !p.hidden), low = (p) => p.deco || p.flat;
    this.low = l.filter(low).sort((a, b) => a.y - b.y); this.tall = l.filter((p) => !low(p)).sort((a, b) => a.y - b.y);
  }
  setMap(map) { super.setMap(map); this.findDoors(); this.touchProps(); }
  touchProps() { this.sort(); this.world.stale = true; }
  buildProps(frameOf) { this.frameOf = frameOf || null; this.touchProps(); }
  place() { const c = this.world.cur; this.dx = (this.p.x - c.p.x) * TILE; this.dy = (this.p.y - c.p.y) * TILE; this.group.position.set(this.dx, this.dy, this.dy * 0.001); }

  /** 那条边上、占着 lo..hi（像素）的门；没有就是 null。locked：装备不够的也算没有 */
  door(side, lo, hi, locked) { for (const d of this.doors) if (d.side === side && lo >= d.lo * TILE && hi <= d.hi * TILE && !(locked && d.need && !this.world.gear(d.need))) return d; return null; }
  /* 坐标可以越过自己的边：越过去就看隔壁 */
  blocked(x0, y0, x1, y1) {
    if (x0 >= 0 && y0 >= 0 && x1 <= this.pxW && y1 <= this.pxH) return this.blockedIn(x0, y0, x1, y1);
    const ox = this.p.x * TILE, oy = this.p.y * TILE, r = this.world.at(Math.floor(((x0 + x1) / 2 + ox) / TILE), Math.floor(((y0 + y1) / 2 + oy) / TILE));
    if (!r) return true;
    /* 锁着的门只拦进去的人：从里头出来、半个身子还在门里，都不拦 */
    if (r !== this) for (const d of this.doors) if (d.to === r.key && d.need && !this.world.gear(d.need)) return true;
    const mx = ox - r.p.x * TILE, my = oy - r.p.y * TILE; return r.cross(x0 + mx, y0 + my, x1 + mx, y1 + my);
  }
  /* 中心在自己这儿的一个小方块，可能有一截伸到隔壁：只能从门口伸过去 */
  cross(x0, y0, x1, y1) {
    const w = x0 < 0, n = y0 < 0, e = x1 > this.pxW, s = y1 > this.pxH; if (!w && !n && !e && !s) return this.blockedIn(x0, y0, x1, y1);
    if ((w || e) && (n || s)) return true;
    const side = w ? 'w' : e ? 'e' : n ? 'n' : 's', d = w || e ? this.door(side, y0, y1) : this.door(side, x0, x1); if (!d) return true;
    const q = this.world.loaded.get(d.to); if (!q) return true;
    if (this.blockedIn(Math.max(0, x0), Math.max(0, y0), Math.min(this.pxW, x1), Math.min(this.pxH, y1))) return true;
    const mx = (this.p.x - q.p.x) * TILE, my = (this.p.y - q.p.y) * TILE;
    return q.blockedIn(Math.max(0, x0 + mx), Math.max(0, y0 + my), Math.min(q.pxW, x1 + mx), Math.min(q.pxH, y1 + my));
  }
  /* 关着的院门（yard.js）：只拦从外头往里走的。门的主人、已经在院子里的人、半个身子在门里的，都不拦 */
  blockedIn(x0, y0, x1, y1) { return super.blockedIn(x0, y0, x1, y1) || (!!this.shut && !this.shut.every((g) => x1 <= g.x0 || x0 >= g.x1 || y1 <= g.y0 || y0 >= g.y1 || this.within(g))); }
  /** 我现在是不是在这家院子里头 */
  within(g) { const me = this.world.me(this); return !!me && me.x > g.ox * TILE && me.x < (g.ox + 10) * TILE && me.y > g.oy * TILE && me.y - 4 < g.y1; }
  /** 院子的门换了样子：把关着的、又不是我家的门记下来 */
  touchYards() { const l = []; for (const p of this.map.plots) { const y = this.yards && this.yards.get(p.slot); if (y && y.shut && !y.mine) l.push({ slot: p.slot, ox: p.ox, oy: p.oy, x0: (p.ox + 4) * TILE, x1: (p.ox + 6) * TILE, y0: (p.oy + 11.5) * TILE, y1: (p.oy + 11.75) * TILE }); } this.shut = l.length ? l : null; }
  /* 找路也一样：院门关着，从门外那一格迈不进门里那一格；往外走照走 */
  gap(ax, ay, bx, by, px, py) { return !(this.shut && by < ay && this.shut.some((g) => by === g.oy + 11 && (bx === g.ox + 4 || bx === g.ox + 5))) && super.gap(ax, ay, bx, by, px, py); }
  own(tx, ty) { return tx >= 0 && ty >= 0 && tx < this.map.w && ty < this.map.h; }
  walkable(tx, ty) {
    if (this.own(tx, ty)) return !this.nav[ty * this.map.w + tx];
    const x = tx + this.p.x, y = ty + this.p.y, r = this.world.at(x, y); return !!r && !r.nav[(y - r.p.y) * r.map.w + x - r.p.x];
  }
  isWater(tx, ty) { if (this.own(tx, ty)) return super.isWater(tx, ty); const x = tx + this.p.x, y = ty + this.p.y, r = this.world.at(x, y); return !!r && Ground.prototype.isWater.call(r, x - r.p.x, y - r.p.y); }
  terrainAt(tx, ty) { return this.own(tx, ty) ? this.map.terrain[ty * this.map.w + tx] : this.world.terrainAt(tx + this.p.x, ty + this.p.y); }
  /** 找路：从一格迈到挨着的一格，跨地方只能走门、不能斜着跨 */
  passable(ax, ay, bx, by, px, py) {
    const a = this.own(ax, ay), b = this.own(bx, by); if (a && b) return this.gap(ax, ay, bx, by, px, py);
    const wd = this.world, x = ax + this.p.x, y = ay + this.p.y, p = a ? this : wd.at(x, y), q = b ? this : wd.at(bx + this.p.x, by + this.p.y);
    if (!p || !q) return false; if (p === q) { const mx = this.p.x - p.p.x, my = this.p.y - p.p.y; return p.gap(ax + mx, ay + my, bx + mx, by + my, px === undefined ? px : px + mx * TILE, py === undefined ? py : py + my * TILE); }
    if ((ax !== bx && ay !== by)) return false;
    const side = bx > ax ? 'e' : bx < ax ? 'w' : by > ay ? 's' : 'n', k = (side === 'e' || side === 'w' ? y - p.p.y : x - p.p.x) * TILE, d = p.door(side, k, k + TILE, true);
    return !!d && d.to === q.key;
  }
  /* 找路最多看多大：两头框起来再往外放一圈 */
  reach(ax, ay, bx, by) { const M = 34; return [Math.min(ax, bx) - M, Math.min(ay, by) - M, Math.max(ax, bx) + M + 1, Math.max(ay, by) + M + 1]; }
}

/* ============================== 大地图 ============================== */
/* gear(need)：有没有那件装备；onLoad(region) / onDrop(region)：搭好了、要拆了，外面跟着加东西、收东西；keep(key)：这个地方走多远都别拆（自己的镇） */
export function createOutdoor({ gfx, art, deco, towns = 1, gear = () => true, onLoad = () => {}, onDrop = () => {}, keep = () => false, toll = false, me = () => null }) {
  const root = new THREE.Group(); gfx.scene.add(root);
  const ground = new THREE.Group(); root.add(ground);
  const props = new Layer(root, 2400, 'blend');
  const chunks = new Map(), loaded = new Map(), raw = new Map();
  let near = [], last = null, win = null, view = null, waterAt = -1, frame = 0, building = 0;
  const log = { regions: 0, chunks: 0, props: 0, placed: 0 };

  const W = {
    gfx, art, gear, toll, loaded, me, count: Math.max(1, towns), cur: null, stale: true, on: false,
    /** 大地图的这一格在哪个搭好了的地方里；没有是 null */
    at(x, y) {
      if (last && last.own(x - last.p.x, y - last.p.y)) return last;
      for (const r of loaded.values()) if (r.own(x - r.p.x, y - r.p.y)) return (last = r);
      return null;
    },
    terrainAt: (x, y) => { const t = inland(x, y); return t >= 0 ? t : outskirts.terrainAt(x, y); },
  };
  /* 地图数据比“地方”先要到：铺边上的树林子得知道隔壁长什么样 */
  const mapOf = (key) => { let m = raw.get(key); if (!m) { m = buildMap(key, W.count); raw.set(key, m); } return m; };
  let lp = null;
  function inland(x, y) {
    if (!lp || x < lp.x || y < lp.y || x >= lp.x + lp.w || y >= lp.y + lp.h) lp = atlas.regionAt(x, y, W.count);
    if (!lp) return -1;
    return mapOf(lp.key).terrain[(y - lp.y) * lp.w + x - lp.x];
  }
  const outskirts = createOutskirts({ towns: () => W.count, regionTerrain: inland });

  /* ---------- 地方 ---------- */
  function load(key) {
    let r = loaded.get(key); if (r) return r;
    const map = mapOf(key); deco.decorate(map);
    r = new Region(W, key, map); loaded.set(key, r); if (W.cur) r.place(); log.regions++;
    W.stale = true; onLoad(r); return r;
  }
  function drop(r) { onDrop(r); deco.forget(r.key); loaded.delete(r.key); raw.delete(r.key); if (last === r) last = null; gfx.scene.remove(r.group); }
  /** 把活动坐标换到另一个地方；返回所有坐标要加多少像素 */
  function go(key) {
    const r = load(key), old = W.cur; W.cur = r; view = null; W.stale = true;
    for (const q of loaded.values()) q.place();
    for (const c of chunks.values()) c.place();
    return old && old !== r ? atlas.offset(old.key, key) : { x: 0, y: 0 };
  }
  /** 一共有几个镇（路修到哪儿）、往西修了几条街、镇规划是哪一份：没写的不变。样子变了的地方重搭、地皮重铺；什么都没变返回 false。
      重搭一个镇、一条街：先 onDrop 再 onLoad，外面跟着收东西、放东西 */
  function layOut({ towns = W.count, streets = atlas.streetCount(), plan = atlas.townPlan() } = {}) {
    towns = Math.max(1, towns | 0);
    const was = new Map([...raw.keys()].map((k) => [k, shape(k, W.count)])), n = atlas.streetCount(), looks = (p) => JSON.stringify(p.streets), old = looks(atlas.townPlan());
    const grew = towns !== W.count || streets !== n || looks(plan) !== old; W.count = towns; atlas.setStreets(streets); atlas.setPlan(plan); lp = null;
    let moved = grew; for (const [key, s] of was) if (!atlas.exists(key, towns) || shape(key, towns) !== s) { raw.delete(key); moved = true; }
    if (!moved) return false;
    for (const r of [...loaded.values()]) {
      if (!atlas.exists(r.key, towns)) { if (r !== W.cur) drop(r); continue; }
      if (raw.has(r.key)) { r.findDoors(); continue; }
      const homes = r.kind === 'town' || r.kind === 'street'; if (homes) onDrop(r);
      deco.forget(r.key); const m = mapOf(r.key); deco.decorate(m); r.setMap(m); onLoad(r);
    }
    for (const c of chunks.values()) c.free(); chunks.clear(); W.stale = true; win = null; return true;
  }
  const setTowns = (n) => layOut({ towns: n });

  /* ---------- 地皮 ---------- */
  const S = C + 3, sample = new Int8Array(S * S);
  /* 这一块每个角上各种地面乘什么颜色：整块一个样（镇里、远处）只算一次，在两头中间的才逐格算。
     格子的角：i 从 0 到 C + 1，第 i 个在 i - 0.5 格处（地形的小方块正好错开半格）；水的小方块就近取 */
  const N = C + 2, tint = new Float32Array(N * N * 3 * 7), flat7 = new Float32Array(21);
  function tones(X, Y, seen) {
    const f = [[0, 0], [C + 1, 0], [0, C + 1], [C + 1, C + 1]].map(([i, j]) => flavour(X + i - 0.5, Y + j - 0.5, W.count)), same = f.every((q) => q[0] === f[0][0] && q[1] === f[0][1] && q[2] === f[0][2]);
    if (same) { if (!(f[0][1] > 0) && !f[0][2]) return 0; for (let t = 0; t < 7; t++) toneInto(flat7, t * 3, f[0], t); return 1; }
    for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) { const q = flavour(X + i - 0.5, Y + j - 0.5, W.count); for (const t of seen) toneInto(tint, (t * N * N + j * N + i) * 3, q, t); }
    return 2;
  }
  function chunk(cx, cy) {
    const X = cx * C, Y = cy * C, seen = new Set(), list = [], wet = [];
    for (let j = 0; j < S; j++) for (let i = 0; i < S; i++) { const t = W.terrainAt(X + i - 1, Y + j - 1); sample[j * S + i] = t; seen.add(t); }
    /* 水当底：自己和周围八格有水或沙的才铺 */
    for (let j = 0; j < C; j++) for (let i = 0; i < C; i++) {
      let by = false; for (let b = 0; b < 3 && !by; b++) for (let a = 0; a < 3; a++) if (sample[(j + b) * S + i + a] <= T.sand) { by = true; break; }
      if (by) wet.push(i * TILE, j * TILE);
    }
    for (const t of LAYERS) {
      /* 位：左上 1，右上 2，左下 4，右下 8。草地及以下在“自己或更高的地形”上都铺，下层才不会在交界处露缝；林地、雪地、石板只盖自己 */
      if (t >= T.forest ? !seen.has(t) : ![...seen].some((c) => c >= t)) continue;
      const name = TERRAIN_NAMES[t], z = Z[name], exact = t >= T.forest;
      for (let j = 0; j < C; j++) for (let i = 0; i < C; i++) {
        const k = j * S + i, a = sample[k], b = sample[k + 1], c = sample[k + S], d = sample[k + S + 1];
        const m = exact ? (a === t ? 1 : 0) | (b === t ? 2 : 0) | (c === t ? 4 : 0) | (d === t ? 8 : 0) : (a >= t ? 1 : 0) | (b >= t ? 2 : 0) | (c >= t ? 4 : 0) | (d >= t ? 8 : 0);
        if (!m) continue;
        let n = name + '_' + m; if (m === 15) { const v = hash2(X + i, Y + j) % 16; n += v < 9 ? '_a' : v < 12 ? '_b' : v < 14 ? '_c' : '_d'; }
        list.push(art.frame(n), i * TILE - TILE / 2, j * TILE - TILE / 2, z, t);
      }
    }
    const flat = (d, x, y) => { if (x >= 0 && y >= 0 && x < C && y < C) list.push(art.frame(art.has(d.frame) ? d.frame : d.frame.replace('dock_h_', 'dock_')), x * TILE, y * TILE, Z.decal, -1); };
    for (const p of atlas.regionsIn(X, Y, X + C, Y + C, W.count)) for (const d of mapOf(p.key).decals) flat(d, d.tx + p.x - X, d.ty + p.y - Y);
    for (const d of outskirts.decals(X, Y, X + C, Y + C)) flat(d, d.tx - X, d.ty - Y);
    const b = new QuadBatch(art.byName.terrain.texture, wet.length / 2 + list.length / 5, 'ground'), w = waterFrame(), o = { noAnchor: true };
    seen.add(T.water); for (const t of LAYERS) if ([...seen].some((c) => c >= t)) seen.add(t);
    const how = tones(X, Y, seen), paint = (n, t, x, y) => {
      if (!how || t < 0) return; if (how === 1) return b.setTint(n, flat7, t * 3, t * 3, t * 3, t * 3);
      const i = Math.max(0, Math.min(C, Math.floor(x / TILE + 0.5))), j = Math.max(0, Math.min(C, Math.floor(y / TILE + 0.5))), a = (t * N * N + j * N + i) * 3; b.setTint(n, tint, a, a + 3, a + N * 3, a + N * 3 + 3);
    };
    for (let i = 0; i < wet.length; i += 2) paint(b.add(w, wet[i], wet[i + 1], Z.water, o), T.water, wet[i], wet[i + 1]);
    for (let i = 0; i < list.length; i += 5) paint(b.add(list[i], list[i + 1], list[i + 2], list[i + 3], o), list[i + 4], list[i + 1], list[i + 2]);
    b.end(); ground.add(b.mesh); log.chunks++;
    const c = { cx, cy, b, wet: wet.length / 2, place() { b.mesh.position.set((X - W.cur.p.x) * TILE, (Y - W.cur.p.y) * TILE, 0); }, free() { b.dispose(); } };
    c.place(); chunks.set(cx + ',' + cy, c); return c;
  }
  const waterFrame = () => { const a = art.anim('water'); return art.frame(a && waterAt >= 0 ? a.frames[waterAt] : 'water_0'); };
  function animateWater(time) {
    const a = art.anim('water'); if (!a) return;
    const k = Math.floor(time * (a.fps || 3)) % a.frames.length; if (k === waterAt) return; waterAt = k;
    const f = waterFrame(); for (const c of chunks.values()) if (c.wet) { for (let i = 0; i < c.wet; i++) c.b.setFrame(i, f); c.b.touchUV(); }
  }

  /* ---------- 站着的东西 ---------- */
  function placeProps() {
    const [x0, y0, x1, y1] = win, c = W.cur.p, low = [], tall = []; W.stale = false; log.placed++;
    const take = (list, out, r, dx, dy) => { const a = x0 * TILE - dx, b = x1 * TILE - dx, t = y0 * TILE - dy, u = y1 * TILE - dy; for (const p of list) if (p.y >= t && p.y < u && p.x >= a && p.x < b) out.push({ p, f: r ? r.frameFor(p) : null, x: p.x + dx, y: p.y + dy }); };
    for (const p of atlas.regionsIn(x0, y0, x1, y1, W.count)) { const r = loaded.get(p.key); if (r) { take(r.low, low, r, p.x * TILE, p.y * TILE); take(r.tall, tall, r, p.x * TILE, p.y * TILE); } }
    const wild = outskirts.props(x0, y0, x1, y1); take(wild.filter((p) => p.deco || p.flat), low, null, 0, 0); take(wild.filter((p) => !(p.deco || p.flat)), tall, null, 0, 0);
    const byY = (a, b) => a.y - b.y; low.sort(byY); tall.sort(byY);
    const ox = c.x * TILE, oy = c.y * TILE; props.begin();
    /* 地上的小花小草贴着地，不参与前后遮挡（免得盖在人脚上） */
    for (const q of low) props.add(q.f || Ground.prototype.frameFor.call(W, q.p), q.x - ox, q.y - oy, Z.ground + 0.25 + (q.y - oy) * 0.0002, q.p.tint ? { tint: q.p.tint } : undefined);
    for (const q of tall) props.add(q.f || Ground.prototype.frameFor.call(W, q.p), q.x - ox, q.y - oy, zOf(q.y - oy), q.p.tint ? { tint: q.p.tint } : undefined);
    props.end(); log.props = low.length + tall.length;
  }

  /* ---------- 每一帧：v 是画面（活动坐标，像素 { x, y, w, h }） ---------- */
  const span = (v, k) => { const p = W.cur.p; return [Math.floor(v.x / TILE) + p.x - k, Math.floor(v.y / TILE) + p.y - k, Math.ceil((v.x + v.w) / TILE) + p.x + k, Math.ceil((v.y + v.h) / TILE) + p.y + k]; };
  const far = (p, w, h, b) => p.x >= b[2] || p.y >= b[3] || p.x + w <= b[0] || p.y + h <= b[1];
  function update(v) {
    if (!W.on || !W.cur) return; frame++;
    const first = !view; view = v; building = 0;
    /* 地方 */
    const must = span(v, READY); near = atlas.regionsIn(must[0], must[1], must[2], must[3], W.count).map((p) => load(p.key));
    if (!near.includes(W.cur)) near.push(W.cur);
    const n0 = log.regions;
    if (!first) { const b = span(v, PRELOAD); for (const p of atlas.regionsIn(b[0], b[1], b[2], b[3], W.count)) if (!loaded.has(p.key)) { load(p.key); break; } }
    if (frame % 40 === 0) { const b = span(v, DROP); for (const r of [...loaded.values()]) if (r !== W.cur && !keep(r.key) && far(r.p, r.p.w, r.p.h, b)) drop(r); for (const k of [...raw.keys()]) if (!loaded.has(k) && far(atlas.place(k), atlas.place(k).w, atlas.place(k).h, b)) raw.delete(k); }
    /* 地皮：画面边上的马上铺，远一点的一帧铺一块（刚搭过地方的那一帧就先不铺） */
    const s = span(v, SOON), a = span(v, AHEAD), at = (b, f) => { for (let cy = Math.floor(b[1] / C); cy * C < b[3]; cy++) for (let cx = Math.floor(b[0] / C); cx * C < b[2]; cx++) if (!chunks.has(cx + ',' + cy) && f(cx, cy) === false) return; };
    at(s, (x, y) => { chunk(x, y); building++; });
    if (!building && log.regions === n0) { let best = null, bd = 1e9; const mx = (a[0] + a[2]) / 2, my = (a[1] + a[3]) / 2; at(a, (x, y) => { const d = Math.hypot((x + 0.5) * C - mx, (y + 0.5) * C - my); if (d < bd) { bd = d; best = [x, y]; } }); if (best) chunk(best[0], best[1]); }
    const eye = span(v, 1), g = span(v, GONE);
    for (const [k, c] of chunks) { const p = { x: c.cx * C, y: c.cy * C }; if (far(p, C, C, g)) { c.free(); chunks.delete(k); } else c.b.mesh.visible = !far(p, C + 1, C + 1, eye); }
    /* 站着的东西：窗口按 STEP 格对齐，跨过一条线才重摆 */
    const t = span(v, 0), w = [Math.floor((t[0] - PAD[0]) / STEP) * STEP, Math.floor((t[1] - PAD[1]) / STEP) * STEP, Math.ceil((t[2] + PAD[2]) / STEP) * STEP, Math.ceil((t[3] + PAD[3]) / STEP) * STEP];
    if (W.stale || !win || w.some((q, i) => q !== win[i])) { win = w; placeProps(); }
  }
  function setActive(on) { W.on = on; root.visible = on; for (const r of loaded.values()) r.group.visible = on; if (on) gfx.setClear(0x8CCBEE); }

  return Object.assign(W, {
    load, go, setTowns, layOut, update, animateWater, setActive, mapOf, outskirts, log,
    /** 画面附近的地方（含我站着的） */
    near: () => (W.on ? near : []),
    get: (key) => loaded.get(key) || null,
    stats: () => ({ ...log, loaded: loaded.size, ground: chunks.size }),
  });
}
