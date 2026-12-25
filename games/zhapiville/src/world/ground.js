/* 一个地方的“能不能走”：挡路的东西、哪几格能站、找路。屋里（scene.js 的 Scene）和外头的每个地方（outdoor.js 的 Region）都从这里长出来。
   撞：水和地图边缘挡路，物件按图集里写的 foot（脚下的矩形）挡路。
   找路：按格子做 A*，给“点哪儿走哪儿”、指路的光带用。 */
import { TILE } from '../engine/gfx.js';
import { T } from './maps.js';

/* 栅栏和牌坊的挡路范围由这里定，不看美术给的（要和地图的摆法严丝合缝） */
const FOOT_OVERRIDE = { fence_v: [4, 16], fence_h: [16, 4], plot_sign: [6, 3], sign_indoor: [6, 3], mailbox: [6, 4] };

export class Ground {
  constructor(art, map) {
    this.art = art; this.map = map;
    this.pxW = map.w * TILE; this.pxH = map.h * TILE;
    this.dx = 0; this.dy = 0;   /* 自己的左上角在活动坐标里的哪儿（屋里、我站着的这个地方永远是 0,0） */
    this.rects = []; this.buckets = new Map(); this.nav = new Uint8Array(map.w * map.h);
    this.extra = [];            /* 运行时加进来的物件：工程建筑、摊位、家具… */
    this.frameOf = null;
    this.animProps = map.props.filter((p) => p.fx);
  }
  /* 换了一张新地图（路修通了） */
  setMap(map) { this.map = map; this.pxW = map.w * TILE; this.pxH = map.h * TILE; this.nav = new Uint8Array(map.w * map.h); this.animProps = map.props.filter((p) => p.fx); this.buildCollision(); }

  /** 换掉运行时的物件（传整份新的） */
  setExtra(list) { this.extra = list || []; this.touchProps(); this.buildCollision(); }
  /** 把地图自带的某些物件藏起来 / 露出来（喷泉盖好以后藏掉水井） */
  setHidden(pred) { let ch = false; for (const p of this.map.props) { const h = !!pred(p); if (!!p.hidden !== h) { p.hidden = h; ch = true; } } if (ch) { this.touchProps(); this.buildCollision(); } }
  /** 物件变了，要重画（两种地方画法不一样，各自实现） */
  touchProps() {}
  /** 这个物件现在画哪一帧 */
  frameFor(p) {
    const { art, frameOf } = this; let name = frameOf ? frameOf(p) || p.frame : p.frame;
    /* 院子的栅栏和门：主人挑的样子（yard.js）。木栅栏就是本来的，跟着镇的样子走 */
    if (p.gate) { const g = 'ygate' + (p.shut ? '_shut' : '') + '@'; name = art.has(g + (p.style || 'wood')) ? g + (p.style || 'wood') : g + 'wood'; } else if (p.style && p.style !== 'wood' && art.has(name + '@' + p.style)) return art.frame(name + '@' + p.style);
    /* 换皮：这个镇有自己的画就用自己的（looks.js） */
    const tag = p.tag || (this.map && this.map.tag); if (tag && art.has(name + tag)) return art.frame(name + tag);
    if (art.has(name)) return art.frame(name);
    /* 新的牌坊还没画好时先用一级野外那个顶着 */
    if (name === 'gate_wild2' || name === 'gate_wild3') name = 'gate_wild';
    /* 矿的图（combat 图集）没加载出来：先用石头顶着，照样能挖 */
    else if (name.startsWith('ore_')) name = name === 'ore_empty' ? 'deco_pebble' : 'rock_a';
    /* 路牌、路障、木桥是运行时画的（deco-art.js）；读不出像素、没画成的时候用 alt 顶着 */
    else if (p.alt) name = p.alt;
    return art.frame(name);
  }

  /* ---------- 碰撞 ---------- */
  buildCollision() {
    const { map, art } = this;
    this.rects.length = 0; this.buckets.clear();
    const add = (x0, y0, x1, y1) => {
      const r = { x0, y0, x1, y1 }; this.rects.push(r);
      for (let ty = Math.max(0, Math.floor(y0 / TILE)); ty <= Math.min(map.h - 1, Math.floor((y1 - 0.01) / TILE)); ty++) for (let tx = Math.max(0, Math.floor(x0 / TILE)); tx <= Math.min(map.w - 1, Math.floor((x1 - 0.01) / TILE)); tx++) {
        const k = ty * map.w + tx, l = this.buckets.get(k); if (l) l.push(r); else this.buckets.set(k, [r]);
      }
    };
    for (const p of map.props.concat(this.extra)) {
      if ((p.fx && !p.foot) || p.deco || p.flat || p.hidden || p.nofoot) continue;   /* 会动的东西（瀑布、水车）写了脚下多大的也挡路 */
      if (p.kind === 'gate_wild') { add(p.x - 22, p.y - 5, p.x - 14, p.y); add(p.x + 14, p.y - 5, p.x + 22, p.y); continue; }
      const foot = p.foot || FOOT_OVERRIDE[p.frame] || (art.has(p.frame) ? art.frame(p.frame).foot : null);
      if (!foot) continue;
      const fx = p.x + (foot[2] || 0);          /* 第三个数：不对称的（栅栏头尾），中心往右挪一点 */
      add(fx - foot[0] / 2, p.y - foot[1], fx + foot[0] / 2, p.y);
    }
    /* 格子能不能走（寻路用）：水不行；被物件占了一大块的也不行 */
    for (let ty = 0; ty < map.h; ty++) for (let tx = 0; tx < map.w; tx++) {
      const k = ty * map.w + tx;
      let bad = (map.terrain[k] === T.water && !map.walkOver[k]) || (map.blockRows && map.blockRows.some((b) => ty * TILE + 12 > b.y0 && ty * TILE + 4 < b.y1 && (b.x0 == null || (tx * TILE + 12 > b.x0 && tx * TILE + 4 < b.x1))));
      if (!bad) { const list = this.buckets.get(k); if (list) for (const r of list) { const ox = Math.min(r.x1, tx * TILE + 13) - Math.max(r.x0, tx * TILE + 3), oy = Math.min(r.y1, ty * TILE + 14) - Math.max(r.y0, ty * TILE + 4); if (ox > 0 && oy > 0) { bad = true; break; } } }
      this.nav[k] = bad ? 1 : 0;
    }
  }
  /** 只看这个地方自己：矩形（自己的像素坐标）里有没有挡路的东西；伸出边去也算挡住 */
  blockedIn(x0, y0, x1, y1) {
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
  /* 下面这几个，外头的地方会改成连隔壁一起看 */
  blocked(x0, y0, x1, y1) { return this.blockedIn(x0, y0, x1, y1); }
  walkable(tx, ty) { const { map } = this; return tx >= 0 && ty >= 0 && tx < map.w && ty < map.h && !this.nav[ty * map.w + tx]; }
  /** 从一格迈到挨着的一格，中间有没有墙（两格都能站的前提下） */
  passable(ax, ay, bx, by, px, py) { return this.gap(ax, ay, bx, by, px, py); }
  /* 两格都站得住，可挡路的东西正好压在两格中间（邻居家的信箱就是）：照人脚的大小顺着量过去，过不去就不算通。
     (px, py)：从哪儿起步（像素），不给就是格子正中间；NaN 是不量 */
  gap(ax, ay, bx, by, px = ax * TILE + 8, py = ay * TILE + 11) {
    const w = this.map.w, b = this.buckets; if (!b.has(ay * w + ax) && !b.has(by * w + bx) && (ax === bx || ay === by || (!b.has(ay * w + bx) && !b.has(by * w + ax)))) return true;
    const dx = bx * TILE + 8 - px, dy = by * TILE + 11 - py;
    for (let i = 1; i <= 4; i++) { const x = px + dx * i / 4, y = py + dy * i / 4; if (this.hits(x - 4, y - 4, x + 4, y)) return false; }
    return true;
  }
  /** 这个小方块碰没碰着东西（只看物件，不管水和边） */
  hits(x0, y0, x1, y1) {
    for (let ty = Math.floor(y0 / TILE); ty <= Math.floor((y1 - 0.01) / TILE); ty++) for (let tx = Math.floor(x0 / TILE); tx <= Math.floor((x1 - 0.01) / TILE); tx++) {
      const l = this.buckets.get(ty * this.map.w + tx); if (l) for (const r of l) if (x0 < r.x1 && x1 > r.x0 && y0 < r.y1 && y1 > r.y0) return true;
    }
    return false;
  }
  terrainAt(tx, ty) { const { map } = this; return map.terrain[Math.max(0, Math.min(map.h - 1, ty)) * map.w + Math.max(0, Math.min(map.w - 1, tx))]; }
  /** 找路时最多看多大一块（格，x1、y1 不含） */
  reach() { return [0, 0, this.map.w, this.map.h]; }
  isWater(tx, ty) { const { map } = this; if (tx < 0 || ty < 0 || tx >= map.w || ty >= map.h) return false; const k = ty * map.w + tx; return map.terrain[k] === T.water && !map.walkOver[k]; }

  /* ---------- 寻路 ---------- */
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
  /* A*，八个方向，不许斜着擦过墙角。返回像素的路点（每格的中心偏下，人的脚踩在那儿）；走不到是 null。
     cost(tx, ty)：这一格走起来几倍费劲（最少 1；不给就都一样），指路用它让线顺着大路走。 */
  findPath(sx, sy, gx, gy, limit = 6000, cost = null, loose = false) {
    const s0 = Math.floor(sx / TILE), s1 = Math.floor((sy - 3) / TILE); let g0 = Math.floor(gx / TILE), g1 = Math.floor((gy - 3) / TILE);
    if (!this.walkable(g0, g1)) { const n = this.nearestWalkable(g0, g1, s0, s1, 4); if (!n) return null; g0 = n[0]; g1 = n[1]; }
    if (s0 === g0 && s1 === g1) return [{ x: gx, y: gy }];
    const [X0, Y0, X1, Y1] = this.reach(s0, s1, g0, g1), W = X1 - X0, H = Y1 - Y0;
    if (s0 < X0 || s1 < Y0 || s0 >= X1 || s1 >= Y1 || g0 < X0 || g1 < Y0 || g0 >= X1 || g1 >= Y1) return null;
    const M = room(W * H), { g: gs, from, mark } = M, OPEN = M.gen, DONE = M.gen + 1; heap.n = 0;
    const at = (x, y) => (y - Y0) * W + (x - X0), start = at(s0, s1), goal = at(g0, g1);
    const h = (x, y) => { const dx = Math.abs(x - g0), dy = Math.abs(y - g1); return dx > dy ? dx + 0.414 * dy : dy + 0.414 * dx; };
    gs[start] = 0; from[start] = -1; mark[start] = OPEN; push(start, h(s0, s1));
    let n = 0;
    while (heap.n && n < limit) {
      const c = pop(); if (mark[c] === DONE) continue; n++;
      if (c === goal) {
        const out = [];
        for (let k = c; k !== start; k = from[k]) out.push({ x: (k % W + X0) * TILE + 8, y: (((k / W) | 0) + Y0) * TILE + 11 });
        out.reverse();
        /* 最后一个路点换成真正点的位置（如果它就在那个格子里而且能站） */
        if (Math.floor(gx / TILE) === g0 && Math.floor((gy - 3) / TILE) === g1 && !this.blocked(gx - 4, gy - 4, gx + 4, gy)) out[out.length - 1] = { x: gx, y: gy };
        return out;
      }
      mark[c] = DONE;
      const cx = c % W + X0, cy = ((c / W) | 0) + Y0, here = gs[c];
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
        if (!dx && !dy) continue;
        const x = cx + dx, y = cy + dy; if (x < X0 || y < Y0 || x >= X1 || y >= Y1) continue;
        const k = at(x, y); if (mark[k] === DONE) continue;
        if (!this.walkable(x, y) && !(x === s0 && y === s1)) continue;
        if (dx && dy && (!this.walkable(x, cy) || !this.walkable(cx, y))) continue;
        /* 头一步从人真站着的地方量，不从格子正中间量；站的这格挤着东西、量下来哪头都不通，就不量这一步再找一回 */
        if (c === start ? !this.passable(cx, cy, x, y, loose ? NaN : sx, sy) : !this.passable(cx, cy, x, y)) continue;
        const ng = here + (dx && dy ? 1.414 : 1) * (cost ? cost(x, y) : 1);
        if (mark[k] === OPEN && ng >= gs[k]) continue;
        gs[k] = ng; from[k] = c; mark[k] = OPEN; push(k, ng + h(x, y));
      }
    }
    return loose || this.walkable(s0, s1) ? null : this.findPath(sx, sy, gx, gy, limit, cost, true);
  }
}

/* 找路用的草稿纸：整个游戏共用一份，不够大才换大的；用过的不清，靠 gen 认是不是这一趟写的 */
const memo = { g: new Float64Array(0), from: new Int32Array(0), mark: new Uint32Array(0), gen: 0 };
function room(n) {
  if (memo.g.length < n) { const m = Math.max(n, 8192); memo.g = new Float64Array(m); memo.from = new Int32Array(m); memo.mark = new Uint32Array(m); memo.gen = 0; }
  memo.gen += 2; return memo;
}
/* 二叉堆：一样近的，先放进来的先出 */
const heap = { n: 0, key: [], f: [], seq: [], count: 0 };
const less = (i, j) => heap.f[i] < heap.f[j] || (heap.f[i] === heap.f[j] && heap.seq[i] < heap.seq[j]);
function swap(i, j) { for (const a of [heap.key, heap.f, heap.seq]) { const t = a[i]; a[i] = a[j]; a[j] = t; } }
function push(k, f) { let i = heap.n++; heap.key[i] = k; heap.f[i] = f; heap.seq[i] = heap.count++; while (i) { const p = (i - 1) >> 1; if (!less(i, p)) break; swap(i, p); i = p; } }
function pop() {
  const k = heap.key[0], n = --heap.n; if (n) { swap(0, n); let i = 0; for (;;) { const l = i * 2 + 1, r = l + 1; let m = i; if (l < n && less(l, m)) m = l; if (r < n && less(r, m)) m = r; if (m === i) break; swap(i, m); i = m; } }
  return k;
}
