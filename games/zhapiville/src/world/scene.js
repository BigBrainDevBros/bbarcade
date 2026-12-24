/* 一张地图变成能画、能撞、能寻路的场景。
   画：地形用双网格拼（每种地形一层，瓦片错开半格，看四个角）；物件按脚底的 y 定前后。
   撞：水和地图边缘挡路，物件按图集里写的 foot（脚下的矩形）挡路。
   寻路：按格子做 A*，给“点哪儿走哪儿”用。 */
import { THREE, TILE, Z, zOf, QuadBatch, Layer } from '../engine/gfx.js';
import { T, TERRAIN_NAMES } from './maps.js';

/* 栅栏和牌坊的挡路范围由这里定，不看美术给的（要和地图的摆法严丝合缝） */
const FOOT_OVERRIDE = { fence_v: [4, 16], fence_h: [16, 4], plot_sign: [6, 3], sign_indoor: [6, 3], mailbox: [6, 4] };
const hash2 = (x, y) => { let h = (x * 374761393 + y * 668265263) | 0; h = (h ^ (h >>> 13)) * 1274126177; return (h ^ (h >>> 16)) >>> 0; };

export class Scene {
  constructor(gfx, art, map) {
    this.gfx = gfx; this.art = art; this.map = map;
    this.group = new THREE.Group(); this.group.visible = false; gfx.scene.add(this.group);
    this.pxW = map.w * TILE; this.pxH = map.h * TILE;
    this.rects = []; this.buckets = new Map(); this.nav = new Uint8Array(map.w * map.h);
    this.waterQuads = []; this.waterFrame = -1;
    this.animProps = map.props.filter((p) => p.fx);
    this.extra = [];            /* 运行时加进来的物件：工程建筑、摊位、家具… */
    this.frameOf = null;
    this.clear = map.indoor ? 0x2B2228 : 0x8CCBEE;
    this.buildTerrain();
    this.props = new Layer(this.group, 1600, 'blend');
    this.resort();
    this.buildProps();
    this.buildCollision();
  }

  resort() {
    /* 从后到前，贴地的（点缀、地毯）最先 */
    const key = (p) => (p.deco || p.flat ? -1e6 : 0) + p.y;
    this.sorted = this.map.props.concat(this.extra).filter((p) => !p.fx && !p.hidden).sort((a, b) => key(a) - key(b));
  }
  /* 换掉运行时的物件（传整份新的） */
  setExtra(list) { this.extra = list || []; this.resort(); this.buildProps(this.frameOf); this.buildCollision(); }
  /* 把地图自带的某些物件藏起来 / 露出来（喷泉盖好以后藏掉水井） */
  setHidden(pred) { let ch = false; for (const p of this.map.props) { const h = !!pred(p); if (!!p.hidden !== h) { p.hidden = h; ch = true; } } if (ch) { this.resort(); this.buildProps(this.frameOf); this.buildCollision(); } }

  /* ---------- 地形 ---------- */
  buildTerrain() {
    const { map, art } = this; const W = map.w, H = map.h;
    const terrainAtlas = art.byName.terrain;
    const cap = W * H + 4 * (W + 1) * (H + 1) + map.decals.length + 8;
    const b = (this.terrain = new QuadBatch(terrainAtlas.texture, cap, 'cut'));
    b.begin();
    const at = (x, y) => map.terrain[Math.max(0, Math.min(H - 1, y)) * W + Math.max(0, Math.min(W - 1, x))];
    /* 水铺满整张图当底（上面的地形会盖住它），多铺一圈免得镜头到边上露底 */
    const w0 = art.frame('water_0');
    if (!map.indoor) for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      let near = false;
      for (let dy = -1; dy <= 1 && !near; dy++) for (let dx = -1; dx <= 1; dx++) if (at(x + dx, y + dy) <= T.sand) { near = true; break; }
      if (!near) continue; /* 四周都是实地的格子不用铺水 */
      const i = b.add(w0, x * TILE, y * TILE, Z.water, { noAnchor: true });
      if (i >= 0) this.waterQuads.push(i);
    }
    /* 这张图里出现过的地形才铺；屋里不铺地形，地板和墙都是贴上去的整块瓦片 */
    const used = new Set(map.terrain);
    const order = map.indoor ? [] : [T.sand, T.dirt, T.grass, T.forest, T.snow, T.paving].filter((t) => t <= T.grass || used.has(t));
    for (const t of order) {
      const name = TERRAIN_NAMES[t], z = Z[name];
      for (let j = 0; j <= H; j++) for (let i = 0; i <= W; i++) {
        /* 位：左上 1，右上 2，左下 4，右下 8。这一层在“自己或更高的地形”上都铺，下层才不会在交界处露缝。
           石板广场例外：它是铺在草地上的，草地层在石板下面照铺。 */
        /* 林地和雪地只盖自己（上面不会再压别的自然地形），草地及以下照“自己或更高”铺 */
        const on = (x, y) => { const c = at(x, y); return t >= T.forest ? c === t : c >= t; };
        const m = (on(i - 1, j - 1) ? 1 : 0) | (on(i, j - 1) ? 2 : 0) | (on(i - 1, j) ? 4 : 0) | (on(i, j) ? 8 : 0);
        if (!m) continue;
        let f;
        if (m === 15) { const v = hash2(i, j) % 16; f = art.frame(name + '_15_' + (v < 9 ? 'a' : v < 12 ? 'b' : v < 14 ? 'c' : 'd')); }
        else f = art.frame(name + '_' + m);
        b.add(f, i * TILE - TILE / 2, j * TILE - TILE / 2, z, { noAnchor: true });
      }
    }
    for (const d of map.decals) b.add(art.frame(art.has(d.frame) ? d.frame : d.frame.replace('dock_h_', 'dock_')), d.tx * TILE, d.ty * TILE, Z.decal, { noAnchor: true });
    b.end();
    this.group.add(b.mesh);
  }
  animateWater(time) {
    const a = this.art.anim('water'); if (!a || !this.waterQuads.length) return;
    const k = Math.floor(time * (a.fps || 3)) % a.frames.length;
    if (k === this.waterFrame) return;
    this.waterFrame = k;
    const f = this.art.frame(a.frames[k]);
    for (const i of this.waterQuads) this.terrain.setFrame(i, f);
    this.terrain.touchUV();
  }

  /* ---------- 物件 ---------- */
  /* frameOf(p)：野外的节点被采过以后要换一帧，由外面告诉这里画哪一帧 */
  buildProps(frameOf) {
    const { art, map } = this;
    this.frameOf = frameOf || null;
    this.props.begin();
    for (const p of this.sorted) {
      let name = frameOf ? frameOf(p) || p.frame : p.frame;
      /* 新的牌坊还没画好时先用一级野外那个顶着 */
      if ((name === 'gate_wild2' || name === 'gate_wild3') && !art.has(name)) name = 'gate_wild';
      /* 矿的图（combat 图集）没加载出来：先用石头顶着，照样能挖 */
      else if (name.startsWith('ore_') && !art.has(name)) name = name === 'ore_empty' ? 'deco_pebble' : 'rock_a';
      /* 路牌、路障、木桥是运行时画的（deco-art.js）；读不出像素、没画成的时候用 alt 顶着 */
      else if (p.alt && !art.has(name)) name = p.alt;
      const f = art.frame(name);
      /* 地上的小花小草、地毯贴着地，不参与前后遮挡（免得盖在人脚上） */
      this.props.add(f, p.x, p.y, p.deco || p.flat ? Z.ground + (p.y / this.pxH) * 0.5 : zOf(p.y), p.tint ? { tint: p.tint } : undefined);
    }
    this.props.end();
  }

  /* ---------- 碰撞和寻路 ---------- */
  buildCollision() {
    const { map, art } = this;
    this.rects.length = 0; this.buckets.clear();
    const add = (x0, y0, x1, y1) => {
      const r = { x0, y0, x1, y1 }; this.rects.push(r);
      for (let ty = Math.floor(y0 / TILE); ty <= Math.floor((y1 - 0.01) / TILE); ty++) for (let tx = Math.floor(x0 / TILE); tx <= Math.floor((x1 - 0.01) / TILE); tx++) {
        const k = ty * map.w + tx; if (!this.buckets.has(k)) this.buckets.set(k, []); this.buckets.get(k).push(r);
      }
    };
    for (const p of map.props.concat(this.extra)) {
      if (p.fx || p.deco || p.flat || p.hidden || p.nofoot) continue;
      if (p.kind === 'gate_wild') { add(p.x - 22, p.y - 5, p.x - 14, p.y); add(p.x + 14, p.y - 5, p.x + 22, p.y); continue; }
      const foot = p.foot || FOOT_OVERRIDE[p.frame] || (art.has(p.frame) ? art.frame(p.frame).foot : null);
      if (!foot) continue;
      add(p.x - foot[0] / 2, p.y - foot[1], p.x + foot[0] / 2, p.y);
    }
    /* 格子能不能走（寻路用）：水不行；被物件占了一大块的也不行 */
    for (let ty = 0; ty < map.h; ty++) for (let tx = 0; tx < map.w; tx++) {
      const k = ty * map.w + tx;
      let bad = (map.terrain[k] === T.water && !map.walkOver[k]) || (map.blockRows && map.blockRows.some((b) => ty * TILE + 12 > b.y0 && ty * TILE + 4 < b.y1 && (b.x0 == null || (tx * TILE + 12 > b.x0 && tx * TILE + 4 < b.x1))));
      if (!bad) { const list = this.buckets.get(k); if (list) for (const r of list) { const ox = Math.min(r.x1, tx * TILE + 13) - Math.max(r.x0, tx * TILE + 3), oy = Math.min(r.y1, ty * TILE + 14) - Math.max(r.y0, ty * TILE + 4); if (ox > 0 && oy > 0) { bad = true; break; } } }
      this.nav[k] = bad ? 1 : 0;
    }
  }
  /* 这个矩形（世界像素）里有没有挡路的东西 */
  blocked(x0, y0, x1, y1) {
    const { map } = this;
    if (x0 < 0 || y0 < 0 || x1 > this.pxW || y1 > this.pxH) return true;
    if (map.blockRows) for (const b of map.blockRows) if (y1 > b.y0 && y0 < b.y1 && (b.x0 == null || (x1 > b.x0 && x0 < b.x1))) return true;
    const tx0 = Math.floor(x0 / TILE), tx1 = Math.floor((x1 - 0.01) / TILE), ty0 = Math.floor(y0 / TILE), ty1 = Math.floor((y1 - 0.01) / TILE);
    for (let ty = ty0; ty <= ty1; ty++) for (let tx = tx0; tx <= tx1; tx++) {
      const k = ty * map.w + tx;
      if (map.terrain[k] === T.water && !map.walkOver[k]) return true;
      const list = this.buckets.get(k);
      if (list) for (const r of list) if (x0 < r.x1 && x1 > r.x0 && y0 < r.y1 && y1 > r.y0) return true;
    }
    return false;
  }
  walkable(tx, ty) { const { map } = this; return tx >= 0 && ty >= 0 && tx < map.w && ty < map.h && !this.nav[ty * map.w + tx]; }
  isWater(tx, ty) { const { map } = this; if (tx < 0 || ty < 0 || tx >= map.w || ty >= map.h) return false; const k = ty * map.w + tx; return map.terrain[k] === T.water && !map.walkOver[k]; }
  /* 离 (tx, ty) 最近的能站的格子（目标本身不能站时用） */
  nearestWalkable(tx, ty, fromX, fromY, maxR = 3) {
    if (this.walkable(tx, ty)) return [tx, ty];
    let best = null, bd = 1e9;
    for (let r = 1; r <= maxR && !best; r++) for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) {
      if (Math.max(Math.abs(dx), Math.abs(dy)) !== r) continue;
      const x = tx + dx, y = ty + dy; if (!this.walkable(x, y)) continue;
      const d = Math.hypot(x - tx, y - ty) * 4 + Math.hypot(x - fromX, y - fromY);
      if (d < bd) { bd = d; best = [x, y]; }
    }
    return best;
  }
  /* A*，八个方向，不许斜着擦过墙角。返回世界像素的路点（每格的中心偏下，人的脚踩在那儿）。
     cost(k)：第 k 格走起来几倍费劲（最少 1；不给就都一样），指路用它让线顺着大路走。 */
  findPath(sx, sy, gx, gy, limit = 4000, cost = null) {
    const W = this.map.w, H = this.map.h;
    const s = [Math.floor(sx / TILE), Math.floor((sy - 3) / TILE)], g = [Math.floor(gx / TILE), Math.floor((gy - 3) / TILE)];
    if (!this.walkable(g[0], g[1])) { const n = this.nearestWalkable(g[0], g[1], s[0], s[1], 4); if (!n) return null; g[0] = n[0]; g[1] = n[1]; }
    const start = s[1] * W + s[0], goal = g[1] * W + g[0];
    if (start === goal) return [{ x: gx, y: gy }];
    const open = [start], came = new Map(), gs = new Map([[start, 0]]), fs = new Map([[start, 0]]), closed = new Set();
    const hfn = (k) => { const x = k % W, y = (k / W) | 0; const dx = Math.abs(x - g[0]), dy = Math.abs(y - g[1]); return Math.max(dx, dy) + 0.414 * Math.min(dx, dy); };
    let n = 0;
    while (open.length && n++ < limit) {
      let bi = 0; for (let i = 1; i < open.length; i++) if (fs.get(open[i]) < fs.get(open[bi])) bi = i;
      const cur = open.splice(bi, 1)[0];
      if (cur === goal) {
        const out = []; let k = cur;
        while (k !== start) { out.push({ x: (k % W) * TILE + 8, y: ((k / W) | 0) * TILE + 11 }); k = came.get(k); }
        out.reverse();
        /* 最后一个路点换成真正点的位置（如果它就在那个格子里而且能站） */
        if (Math.floor(gx / TILE) === g[0] && Math.floor((gy - 3) / TILE) === g[1] && !this.blocked(gx - 4, gy - 4, gx + 4, gy)) out[out.length - 1] = { x: gx, y: gy };
        return out;
      }
      closed.add(cur);
      const cx = cur % W, cy = (cur / W) | 0;
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
        if (!dx && !dy) continue;
        const x = cx + dx, y = cy + dy; if (x < 0 || y < 0 || x >= W || y >= H) continue;
        if (!this.walkable(x, y) && !(x === s[0] && y === s[1])) continue;
        if (dx && dy && (!this.walkable(cx + dx, cy) || !this.walkable(cx, cy + dy))) continue;
        const k = y * W + x; if (closed.has(k)) continue;
        const ng = gs.get(cur) + (dx && dy ? 1.414 : 1) * (cost ? cost(k) : 1);
        if (ng < (gs.has(k) ? gs.get(k) : 1e9)) { came.set(k, cur); gs.set(k, ng); fs.set(k, ng + hfn(k)); if (!open.includes(k)) open.push(k); }
      }
    }
    return null;
  }
  setActive(on) { this.group.visible = on; if (on) this.gfx.setClear(this.clear); }
}
