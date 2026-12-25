/* 小地图、大地图上那张画（纯计算：不碰网页，Node 里也能跑；画布、图钉在 ui/map.js）。
   画的是同一个世界：地形、房子、树、桥、轨道都从 maps.js / outskirts.js 要数据，房子和树是把游戏自己的图按 4:1（或 8:1）缩小出来的，
   所以游戏里的画换了、下雪了、修了新的路，地图自己就跟着变，不用另外画一张。

   - 不搭“地方”（outdoor.js 的 Region）：看地图不会让游戏去加载远处。地形数据、外圈的林子都是自己另存一份，不碰游戏正在用的那份。
   - 一块一块地画：一块 = CH×CH 格。要哪块画哪块（paint），一块零点几到两毫秒，谁用谁自己分到好几帧里。
   - 两种大小：S = 4（一格四个像素，大地图用）和 S = 2（小地图、大地图缩到最小时用）。

   createChart({ towns, pixels, xmas }) → { paint(cx, cy, S), terrainAt(tx, ty), map(key), count() }
     towns()        现在一共几个镇
     pixels(name)   游戏图集里的一帧：{ w, h, ax, ay, data: RGBA }，没有就是 null
   extent(towns, y) → { x0, y0, x1, y1 }：地图拖到哪儿为止（格） */
import { T } from './maps.js';
import { SIZE, exists, place, regionAt, regionsIn, streetCount, townPlan, townY } from './atlas.js';
import { buildMap } from './outdoor.js';
import { LOOKS } from '../data/looks.js';
import { createOutskirts } from './outskirts.js';
import { flavour, toned } from './looks.js';

export const CH = 16;
const hash = (x, y, s) => { let h = (Math.imul(x, 374761393) + Math.imul(y, 668265263) + Math.imul(s, 1442695041)) | 0; h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };
const rgb = (s) => [1, 3, 5].map((i) => parseInt(s.slice(i, i + 2), 16));

/* 每种地面：底色、两种小点、和别的地面挨着的那一圈 */
const LAND = [];
LAND[T.water] = ['#8CCBEE', '#A9DCF5', '#7FC0E6', '#6BB1DC'];
LAND[T.sand] = ['#E8D7B0', '#D8C197', '#F1E4C4', '#CDB184'];
LAND[T.dirt] = ['#D8B98A', '#CBA876', '#E0C59B', '#BF9C6C'];
LAND[T.grass] = ['#7CC576', '#6DB868', '#8FD07A', '#5BA85A'];
LAND[T.forest] = ['#4D9070', '#438364', '#5A9E7A', '#386F57'];
LAND[T.snow] = ['#F4FAFD', '#E1EEF6', '#FFFFFF', '#C4DCEB'];
LAND[T.paving] = ['#DCD6CC', '#CEC6BA', '#E6E1D8', '#B3A797'];
for (const k in LAND) LAND[k] = LAND[k].map(rgb);
const LINE = new Set([T.water, T.sand, T.dirt, T.paving]);          /* 这几种挨着别的地面时描一条边、削圆角 */
const dyed = new Map(), FURROW = rgb('#C39A68'), INK = [0x4A, 0x30, 0x30], LEAF = rgb('#386F57'), SHADE = 0.8;

/* 太碎的东西不上地图：地图是用来认路的 */
const SKIP = /^(deco_|litter_|lotus_|rice|petals|steam|duck|egret|cones|bank_|bed_|basket|shoots|boards_|chimes|pennants|sails|mooring|ring|wash|grass_tuft|lilypad|reed|cattail|fence_post|home_sign|sign_|wall_post|prail_v|planter|tub|crates|bunting|banner|pillar|ygate)/;
const BIG = /^(tree_|house_|gate_|market_|station|seed_shop|lux_shop|well|bell|tram_stop|plaza_statue|stall_|rock_big|xmas_tree|fence_|ledge_|hedge|balus|canefence|steps|bridge_|arch|giant|fall|crag_|pagoda|pavilion|kiosk|spires|nesttree|hut|teahouse|grotto|wheel|mill|sailboat|footbridge|barricade|loom|workbench|wall_|prail|town_hall)/;
const HOUSE = /^(house_|town_hall|market_hall|station|seed_shop|lux_shop)/;

/** 把一帧缩小 D 倍：一格里挑最多的那个颜色（不是搅匀），所以缩小了还是干净的像素画。脚底那一点对齐到整像素 */
export function shrink(src, D, trunk = true, ink = INK, caps = true) {
  const { w, h, data } = src, L = Math.ceil(src.ax / D), U = Math.ceil((src.ay + 1) / D), ox = L * D - src.ax, oy = U * D - src.ay - 1, W = Math.ceil((ox + w) / D), H = Math.ceil((oy + h) / D);
  const out = new Uint8ClampedArray(W * H * 4), cut = trunk ? h : h - 10;
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    let n = 0, dark = 0, best = 0, bk = -1; const seen = new Map();
    for (let v = 0; v < D; v++) for (let u = 0; u < D; u++) {
      const X = x * D + u - ox, Y = y * D + v - oy; if (X < 0 || Y < 0 || X >= w || Y >= cut) continue;
      const k = (Y * w + X) * 4; if (data[k + 3] < 128) continue; n++;
      if (data[k] + data[k + 1] + data[k + 2] < 150) { dark++; continue; }
      if (!caps && data[k] + data[k + 1] + data[k + 2] > 660) continue;                /* 缩到这么小，树顶上的雪只剩一片白点：不画 */
      const c = (data[k] << 16) | (data[k + 1] << 8) | data[k + 2], m = (seen.get(c) || 0) + 1; seen.set(c, m); if (m > best) { best = m; bk = c; }
    }
    if (n < D * D * 0.45) continue;
    const o = (y * W + x) * 4, c = bk < 0 || dark > n * 0.55 ? ink : [bk >> 16, (bk >> 8) & 255, bk & 255];
    out[o] = c[0]; out[o + 1] = c[1]; out[o + 2] = c[2]; out[o + 3] = 255;
  }
  return { w: W, h: H, ax: L, ay: U - 1, data: out };
}
/* 房子描一圈墨线：在一片树里一眼看得见 */
function outline(s) {
  const W = s.w + 2, H = s.h + 1, out = new Uint8ClampedArray(W * H * 4), on = (x, y) => x >= 0 && y >= 0 && x < s.w && y < s.h && s.data[(y * s.w + x) * 4 + 3] > 0;
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const o = (y * W + x) * 4, X = x - 1, Y = y - 1;
    if (on(X, Y)) { const k = (Y * s.w + X) * 4; for (let i = 0; i < 4; i++) out[o + i] = s.data[k + i]; } else if (on(X - 1, Y) || on(X + 1, Y) || on(X, Y + 1)) { out[o] = 0x5A; out[o + 1] = 0x3A; out[o + 2] = 0x34; out[o + 3] = 255; }
  }
  return { w: W, h: H, ax: s.ax + 1, ay: s.ay + 1, data: out };
}

/* 世界摆成什么样，写成一句话：修了几条街、镇规划是哪一份。变了，画好的块就都作废。规划没换就不重新算 */
let planWas = null, planSig = '';
export const layoutSig = () => { const p = townPlan(); if (p !== planWas) { planWas = p; planSig = JSON.stringify(p); } return streetCount() + '|' + planSig; };
const MARGIN = 12, FAR_TOWNS = 24, WINDOW = 420;
/** 地图能拖到哪儿。镇的号码离谱地大时（库里混进去过这样的一行），只给自己周围那一截，不然要拖上几千屏 */
export function extent(towns, y = 0) {
  const x0 = -SIZE.street[0] * streetCount() - MARGIN, x1 = place('wild3:T1').x + SIZE.wild3[0] + MARGIN; let lo = 0, hi = SIZE.plaza[1];
  for (let n = 1; n <= Math.min(towns, FAR_TOWNS) + 2; n++) for (const k of ['road:' + n, 'town:T' + n, 'wild:T' + n, 'wild3:T' + n]) if (exists(k, towns)) { const p = place(k); lo = Math.min(lo, p.y); hi = Math.max(hi, p.y + p.h); }
  if (towns > FAR_TOWNS) { lo = Math.max(Math.min(lo, townY(towns | 1)), y - WINDOW); hi = Math.min(Math.max(hi, townY(towns + (towns & 1)) + SIZE.town[1]), y + WINDOW); if (hi - lo < 200) { lo = y - WINDOW; hi = y + WINDOW; } }
  return { x0, y0: Math.floor(lo) - MARGIN, x1, y1: Math.ceil(hi) + MARGIN };
}

export function createChart({ towns, pixels, trees = null }) {
  const maps = new Map(), small = new Map(); let lp = null, n = -1, laid = '';
  const count = () => Math.max(1, towns() | 0);
  const fresh = () => { const c = count(), s = layoutSig(); if (c !== n || s !== laid) { n = c; laid = s; maps.clear(); lp = null; } };
  /** 一个地方的数据：地形、上头的东西（大地图的像素坐标，按块分好）、铺在地上的（桥、轨道、码头） */
  function map(key) {
    let m = maps.get(key); if (m) return m;
    const p = place(key), src = buildMap(key, n), at = new Map(), put = (o) => { const k = Math.floor(o.x / 16 / CH) + ',' + Math.floor(o.y / 16 / CH); let l = at.get(k); if (!l) at.set(k, (l = [])); l.push(o); };
    const X = p.x * 16, Y = p.y * 16;
    for (const q of src.props) if (!SKIP.test(q.frame)) put({ frame: q.frame, alt: q.alt, tag: q.tag || src.tag, flat: !!q.flat, x: q.x + X, y: q.y + Y });
    for (const q of src.stalls || []) put({ frame: 'stall_empty', x: q.x + X, y: q.y + Y });
    for (const q of (trees && trees[p.kind]) || []) put({ frame: q.frame, x: q.tx * 16 + X, y: q.ty * 16 + Y });
    m = { key, p, terrain: src.terrain, props: at, decals: src.decals.map((d) => ({ frame: d.frame, tx: d.tx + p.x, ty: d.ty + p.y })), farms: src.plots.map((q) => q.farm), src };
    if (maps.size > 60) { maps.clear(); lp = null; }
    maps.set(key, m); return m;
  }
  function inland(x, y) {
    if (!lp || x < lp.x || y < lp.y || x >= lp.x + lp.w || y >= lp.y + lp.h) lp = regionAt(x, y, n);
    return lp ? map(lp.key).terrain[(y - lp.y) * lp.w + x - lp.x] : -1;
  }
  const outskirts = createOutskirts({ towns: () => n, regionTerrain: inland });
  const terrain = (x, y) => { const t = inland(x, y); return t >= 0 ? t : outskirts.terrainAt(x, y); };

  function sprite(q, S) {
    const k = q.frame + (q.tag || '') + '@' + S; let s = small.get(k); if (s !== undefined) return s;
    /* 先找这个镇自己的画；会动的（瀑布、水车）画第一帧 */
    const src = (q.tag && pixels(q.frame + q.tag)) || pixels(q.frame) || (/~/.test(q.frame) && pixels(q.frame.replace('~', '_0~'))) || (q.alt ? pixels(q.alt) : null), D = 16 / S;
    s = null;
    if (src && src.w && src.h && (S > 2 || BIG.test(q.frame))) { const far = S <= 2 && /^tree_/.test(q.frame); s = shrink(src, D, !far, far ? LEAF : INK, !far || q.frame === 'tree_snow'); if (S > 2 && HOUSE.test(q.frame)) s = outline(s); }
    if (s) { s.foot = s.h; for (let e = 1; e && s.foot > 1;) { e = 1; for (let x = 0; x < s.w; x++) if (s.data[((s.foot - 1) * s.w + x) * 4 + 3]) e = 0; if (e) s.foot--; } }
    small.set(k, s); return s;
  }

  /** 画一块（cx, cy 是第几块）：{ size, data }，RGBA */
  function paint(cx, cy, S) {
    fresh();
    const N = CH * S, data = new Uint8ClampedArray(N * N * 4), x0 = cx * CH, y0 = cy * CH, R = CH + 2, t = new Uint8Array(R * R);
    for (let j = 0; j < R; j++) for (let i = 0; i < R; i++) t[j * R + i] = terrain(x0 + i - 1, y0 + j - 1);
    const near = regionsIn(x0 - 4, y0 - 4, x0 + CH + 4, y0 + CH + 7, n).map((p) => map(p.key));
    const farm = (x, y) => { for (const m of near) if (m.farms.length) for (const f of m.farms) if (x >= m.p.x + f.x && y >= m.p.y + f.y && x < m.p.x + f.x + f.w && y < m.p.y + f.y + f.h) return true; return false; };
    /* 每个镇的草和水颜色不一样：一格一格地问（world/looks.js）；同样浓淡的颜色只调一次 */
    const land = (x, y, v) => { const f = flavour(x, y, n); const warm = f[2] ? 1 : 0; if (!(f[1] > 0) && !(warm && v === T.paving)) return LAND[v]; const w = Math.ceil(f[1] * 16) / 16, k = f[0] % LOOKS.length * 1000 + v * 100 + w * 16 + warm * 20000; let c = dyed.get(k); if (!c) dyed.set(k, (c = LAND[v].map((q) => toned(q, [f[0], w, f[2]], v)))); return c; };
    const set = (x, y, c) => { const o = (y * N + x) * 4; data[o] = c[0]; data[o + 1] = c[1]; data[o + 2] = c[2]; data[o + 3] = 255; };
    for (let j = 0; j < CH; j++) for (let i = 0; i < CH; i++) {
      const k = (j + 1) * R + i + 1, v = t[k], L = land(x0 + i + 0.5, y0 + j + 0.5, v), up = t[k - R], dn = t[k + R], le = t[k - 1], ri = t[k + 1], X = i * S, Y = j * S, tx = x0 + i, ty = y0 + j;
      for (let b = 0; b < S; b++) for (let a = 0; a < S; a++) set(X + a, Y + b, L[0]);
      const h = hash(tx, ty, 21), g = hash(tx, ty, 22);
      if (v === T.paving) { if (S > 2) { const c = L[1]; for (let a = 0; a < S; a++) set(X + a, Y + S - 1, c); set(X + (ty & 1 ? 0 : 2), Y, c); set(X + (ty & 1 ? 0 : 2), Y + 1, c); } else if ((tx + ty) & 1) set(X, Y + 1, L[1]); }
      else if (v === T.water) { if (h < (S > 2 ? 0.16 : 0.08)) { const a = Math.floor(g * (S - 1)), b = Math.floor(g * 97) % S; set(X + a, Y + b, L[1]); set(X + a + 1, Y + b, L[1]); } }
      else { if (h < 0.34) set(X + Math.floor(g * S), Y + (Math.floor(g * 977) % S), L[1]); if (S > 2 && h > 0.8) set(X + Math.floor(g * S), Y + (Math.floor(g * 977) % S), L[2]); }
      if (v === T.dirt && S > 2 && farm(tx, ty)) { for (let a = 0; a < S; a++) if ((a + tx) % 4 !== 3) set(X + a, Y + 2, FURROW); }
      if (S > 2 && LINE.has(v)) {
        const c = L[3];
        if (up !== v) for (let a = 0; a < S; a++) { set(X + a, Y, c); if (v === T.water) set(X + a, Y + 1, L[2]); }
        if (v !== T.water) { if (dn !== v && dn !== T.water) for (let a = 0; a < S; a++) set(X + a, Y + S - 1, c); if (le !== v && le !== T.water) for (let b = 0; b < S; b++) set(X, Y + b, c); if (ri !== v && ri !== T.water) for (let b = 0; b < S; b++) set(X + S - 1, Y + b, c); }
        /* 拐角削掉一个像素 */
        if (up !== v && up === le) set(X, Y, land(tx, ty, up)[0]); if (up !== v && up === ri) set(X + S - 1, Y, land(tx, ty, up)[0]);
        if (dn !== v && dn === le) set(X, Y + S - 1, land(tx, ty, dn)[0]); if (dn !== v && dn === ri) set(X + S - 1, Y + S - 1, land(tx, ty, dn)[0]);
      } else if (v === T.water && up !== v) for (let a = 0; a < S; a++) set(X + a, Y, L[3]);
      else if (v === T.snow && dn !== v && S > 2) for (let a = 0; a < S; a++) set(X + a, Y + S - 1, L[3]);
    }
    /* 铺在地上的：左上角对齐到格 */
    const stamp = (s, X, Y) => {
      for (let y = Math.max(0, -Y); y < s.h && Y + y < N; y++) for (let x = Math.max(0, -X); x < s.w && X + x < N; x++) {
        const k = (y * s.w + x) * 4; if (!s.data[k + 3]) continue; const o = ((Y + y) * N + X + x) * 4; data[o] = s.data[k]; data[o + 1] = s.data[k + 1]; data[o + 2] = s.data[k + 2];
      }
    };
    const D = 16 / S, tile = (d) => { const k = '#' + d.frame + '@' + S; let s = small.get(k); if (s === undefined) { const f = pixels(d.frame); s = f ? shrink({ w: f.w, h: f.h, data: f.data, ax: 0, ay: D - 1 }, D) : null; small.set(k, s); } if (s) stamp(s, (d.tx - x0) * S, (d.ty - y0) * S); };
    for (const d of outskirts.decals(x0 - 1, y0 - 1, x0 + CH + 1, y0 + CH + 1)) tile(d);
    for (const m of near) for (const d of m.decals) if (d.tx >= x0 - 3 && d.ty >= y0 - 3 && d.tx < x0 + CH && d.ty < y0 + CH) tile(d);
    /* 立着的：从远到近 */
    const list = [];
    for (const m of near) for (let v = cy - 1; v <= cy + 1; v++) for (let u = cx - 1; u <= cx + 1; u++) { const l = m.props.get(u + ',' + v); if (l) list.push(...l); }
    for (const q of outskirts.props(x0 - 3, y0 - 1, x0 + CH + 3, y0 + CH + 5)) if (!SKIP.test(q.frame)) list.push(q);
    list.sort((a, b) => (b.flat ? 1 : 0) - (a.flat ? 1 : 0) || a.y - b.y || a.x - b.x);
    for (const q of list) {
      const s = sprite(q, S); if (!s) continue;
      const fx = Math.round(q.x / D) - x0 * S, fy = Math.round(q.y / D) - y0 * S, X = fx - s.ax, Y = fy - s.ay;
      if (X >= N || Y >= N || X + s.w <= 0 || Y + s.h + 1 <= 0) continue;
      /* 脚底一道影子 */
      if (!q.flat && s.w > 2) { const y = Y + s.foot, hw = Math.max(1, Math.round(s.w * 0.32)), mid = X + (s.w >> 1); if (y >= 0 && y < N) for (let x = Math.max(0, mid - hw); x < Math.min(N, mid + hw); x++) { const o = (y * N + x) * 4; data[o] *= SHADE; data[o + 1] *= SHADE; data[o + 2] *= SHADE; } }
      stamp(s, X, Y);
    }
    return { size: N, data };
  }
  return { paint, count, map(key) { fresh(); return exists(key, n) ? map(key) : null; }, terrainAt(x, y) { fresh(); return terrain(x, y); }, forget() { small.clear(); } };
}
