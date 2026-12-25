/* 地方和地方之间、最外头：走不进去的密林。
   地面接着最近那个地方的边往外长（草地接草地、深林接深林、雪接雪，中间掺着过渡，不是一刀切）；
   大河从镇里流出来，绕过广场东边，一路连到下一段路；野外的小溪往南流一截，汇成一个小水潭；广场的电车轨道往两头开出去，过河有桥。
   坐标全是大地图的格（见 atlas.js）。

   一格长什么只看这一格自己的坐标（按坐标抽签，不用 Math.random），所以不管一次要多大一块、先要哪块，结果都一样；
   人走着走着就会来要一块 16×16 的，所以地形按块存着，算过的不再算。 */
import { T, riverX, PLAZA_RIVER } from './maps.js';
import { SIZE, regionsIn, townY, streetCount } from './atlas.js';
import { tagAt, westProp, westWater } from './looks.js';

const B = 16, REACH = 24;                 /* 一块多大；离地方多远以内还接着它的地面长 */
const RAIL = [34, 35];                    /* 电车轨道占的两行（和广场里一样，铁轨在下面那行） */
const RAIL_X = [-64, 124];                /* 轨道画到哪儿为止（再远看不见，也别伸进别的镇的雪山） */
const RIVER_COL = [48, 74];               /* 大河只会在这几列里 */
const CREEK = SIZE.wild[1] - 1;           /* 野外的小溪从野外的最后一行流出来 */

const hash = (x, y, s) => { let h = (Math.imul(x, 374761393) + Math.imul(y, 668265263) + Math.imul(s, 1442695041)) | 0; h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };
/* 平滑的噪声，-1..1：给边界加点弯 */
function noise(x, y, s) {
  const x0 = Math.floor(x), y0 = Math.floor(y), u = x - x0, v = y - y0, a = u * u * (3 - 2 * u), b = v * v * (3 - 2 * v);
  const p = hash(x0, y0, s), q = hash(x0 + 1, y0, s), r = hash(x0, y0 + 1, s), t = hash(x0 + 1, y0 + 1, s);
  return (p + (q - p) * a + (r - p) * b + (p - q - r + t) * a * b) * 2 - 1;
}

/* 树：按地面挑。数组里重复的就是多一点 */
const GRASS_T = ['tree_oak_a', 'tree_oak_b', 'tree_pine', 'tree_oak_a', 'tree_oak_b'], DEEP_T = ['tree_pine', 'tree_hard', 'tree_pine', 'tree_oak_b', 'tree_hard'], SNOW_T = ['tree_snow', 'tree_snow', 'tree_pine', 'tree_snow', 'rock_snow'];
const FOOT = { tree_hard: [12, 6], tree_pine: [8, 6], tree_snow: [8, 6] };

/**
 * towns()：现在一共几个镇；regionTerrain(tx, ty)：这一格在某个地方里头时是什么地形，不在任何地方里是 -1。
 * 返回 { terrainAt(tx, ty), props(x0, y0, x1, y1), decals(x0, y0, x1, y1) }，x1、y1 不含。
 */
export function createOutskirts({ towns, regionTerrain }) {
  let n = -1, was = -1; const blocks = new Map();   /* 'bx,by' → { t: 地形, d: 离最近的地方几格（0 = 在地方里）, props } */

  /* 大河在这一行的中线；这一行外头没有河是 NaN。镇和路的那几列都被地方占着，所以只管两处：广场那一段、两头最远的路再往外 */
  function riverAt(ty) {
    if (ty >= 0 && ty < SIZE.plaza[1]) { const k = (ty + 0.5) / SIZE.plaza[1]; return PLAZA_RIVER + Math.round(Math.sin(k * Math.PI) * Math.sin(k * 7 + 0.6) * 1.3); }
    const up = ty < 0, base = up ? riverX(SIZE.town[1] - 1) : riverX(0), edge = up ? endY(1) : endY(2), far = up ? edge - ty : ty - edge + 1;
    return far > 0 ? base + Math.round(Math.sin(far * 0.19) * Math.min(1.6, far * 0.12)) : NaN;
  }
  /* 北头（side = 1）最外面那段路的上沿、南头（2）的下沿 */
  function endY(side) { let k = side; while (k <= n) k += 2; return side === 1 ? townY(k) + SIZE.town[1] : townY(k); }

  function build(bx, by) {
    const x0 = bx * B, y0 = by * B, t = new Uint8Array(B * B).fill(T.grass), d = new Uint8Array(B * B).fill(255);
    const near = regionsIn(x0 - REACH, y0 - REACH, x0 + B + REACH, y0 + B + REACH, n);
    const riverCols = x0 < RIVER_COL[1] && x0 + B > RIVER_COL[0];
    for (let j = 0; j < B; j++) {
      const y = y0 + j, c = riverCols ? riverAt(y) : NaN;
      for (let i = 0; i < B; i++) {
        const x = x0 + i, k = j * B + i;
        let best = 1e9, bp = null, in_ = false;
        for (const p of near) {
          const ex = x < p.x ? p.x - x : x >= p.x + p.w ? x - p.x - p.w + 1 : 0, ey = y < p.y ? p.y - y : y >= p.y + p.h ? y - p.y - p.h + 1 : 0, e = ex > ey ? ex + ey * 0.4 : ey + ex * 0.4;
          if (e === 0) { in_ = true; break; } if (e < best) { best = e; bp = p; }
        }
        if (in_) { d[k] = 0; t[k] = 0; continue; }
        d[k] = Math.min(254, Math.ceil(best));
        let v = T.grass;
        if (bp && best <= REACH) {
          /* 往回找到最近的边上那一格；越远，找的位置偏得越多，两种地面的交界就弯了 */
          const w = Math.min(5, best * 0.6), qx = Math.round(x + noise(x * 0.17, y * 0.17, 3) * w), qy = Math.round(y + noise(x * 0.17, y * 0.17, 9) * w);
          v = regionTerrain(Math.max(bp.x, Math.min(bp.x + bp.w - 1, qx)), Math.max(bp.y, Math.min(bp.y + bp.h - 1, qy)));
          /* 路、石板、沙滩不接着长；挨着深林、雪山的那几边，就长那边的地 */
          if (v !== T.forest && v !== T.snow) v = bp.kind === 'wild2' ? T.forest : T.grass;
          /* 离得远了，草地底下慢慢暗成林地：看着就是走不进去的老林子 */
          if (v === T.grass && best > 4 + noise(x * 0.21, y * 0.21, 5) * 3) v = T.forest;
        } else v = T.forest;
        /* 镇子西边：有的镇是一大片湖、一片芦苇荡（最贴边的那一格不是水：站在镇里不会对着一片钓不了的水） */
        if (bp && bp.kind === 'town' && !(bp.n === 1 && streetCount()) && x < bp.x && y >= bp.y && y < bp.y + bp.h && westWater(bp.n, bp.x - x, y - bp.y, noise)) v = T.water;
        /* 水：大河和小溪。两边各一格沙 */
        if (c === c) { const e = Math.abs(x - c); if (e <= 2) v = T.water; else if (e === 3) v = T.sand; }
        for (const p of near) if (p.kind === 'wild') {
          const f = y - p.y - p.h; if (f < 0 || f > 15) continue;
          const cx = p.x + 44 + Math.round(Math.sin((CREEK + 1 + f) * 0.3) * 2.2), pool = Math.hypot((x + 0.5 - cx) / 5.2, (f - 10.5) / 3.6);   /* 和 buildWild 里小溪的弯法一样 */
          if (f <= 10) { if (x === cx - 1 || x === cx) v = T.water; else if (x >= cx - 2 && x <= cx + 2 && v !== T.water) v = T.sand; }
          if (pool < 0.78 + noise(x * 0.3, y * 0.3, 7) * 0.1) v = T.water; else if (pool < 1.08 && v !== T.water) v = T.sand;
        }
        /* 电车的路基 */
        if ((y === RAIL[0] || y === RAIL[1]) && x >= RAIL_X[0] && x < RAIL_X[1] && v !== T.water && v !== T.sand) v = T.dirt;
        t[k] = v;
      }
    }
    return { t, d, props: null, x0, y0, near };
  }
  function block(bx, by) {
    const now = (towns() | 0) * 100 + streetCount(); if (now !== was) { was = now; n = towns() | 0; blocks.clear(); }   /* 来了新的镇、长了新的街：林子重新算 */
    const key = bx + ',' + by; let b = blocks.get(key);
    if (!b) { if (blocks.size > 600) blocks.clear(); b = build(bx, by); blocks.set(key, b); }
    return b;
  }
  const cell = (tx, ty) => { const b = block(Math.floor(tx / B), Math.floor(ty / B)); return [b, (ty - b.y0) * B + (tx - b.x0)]; };
  function terrainAt(tx, ty) { const [b, k] = cell(tx, ty); return b.d[k] ? b.t[k] : regionTerrain(tx, ty); }
  const open = (tx, ty) => { const [b, k] = cell(tx, ty); return b.d[k] > 0 && b.t[k] >= T.grass; };
  const inside = (tx, ty) => { const [b, k] = cell(tx, ty); return b.d[k] === 0; };

  /* 这一格里长什么（最多一样）。树两格一棵、一行隔一行错开，树冠正好盖严 */
  function grow(tx, ty, out) {
    const [b, k] = cell(tx, ty), t = b.t[k], d = b.d[k];
    if (!d || t === T.water) return;
    const h = hash(tx, ty, 1), g = hash(tx, ty, 2);
    if (t === T.sand) { if (h < 0.24 && ty & 1 && (ty < RAIL[0] - 1 || ty > RAIL[1] + 1)) out.push({ frame: 'reeds', x: tx * 16 + 8, y: ty * 16 + 14 }); return; }
    if (t === T.dirt) return;
    const x = tx * 16 + 8 + Math.round((g - 0.5) * 9), y = ty * 16 + 9 + Math.round(h * 6);
    if (t === T.snow ? ((tx + ty) & 1) === 0 && h < 0.86 : !(ty & 1) && ((tx + (ty >> 1)) & 1) === 0) {   /* 雪松瘦，种密一倍 */
      /* 站得住树的地方：左右不挨水；树冠往上三格，不能遮住上面那个地方的边（往北两格以内有地方的，只长矮的） */
      const low = inside(tx, ty - 1) || inside(tx, ty - 2) || walled(b, tx, ty) || rail(tx, ty) || !open(tx - 1, ty) && !inside(tx - 1, ty) || !open(tx + 1, ty) && !inside(tx + 1, ty);
      if (!low) {
        const l = t === T.snow ? SNOW_T : t === T.forest ? DEEP_T : GRASS_T, f = l[(h * 997 | 0) % l.length];
        const home = b.near.find((p) => p.kind === 'town' && !(p.n === 1 && streetCount()) && tx < p.x && ty >= p.y && ty < p.y + p.h), own = home && westProp(home.n, hash(tx, ty, 41));   /* 镇子西边的林子里夹着自己的石山、芦苇 */
        out.push(own ? { frame: own, x, y, border: 1, foot: [28, 14], alt: f } : { frame: f, x, y, border: 1, foot: FOOT[f] || [10, 6] }); return;
      }
      if (t === T.snow) { if (h < 0.7) out.push({ frame: 'rock_snow', x, y }); } else if (h < 0.85) out.push({ frame: h < 0.6 ? 'bush' : h < 0.72 ? 'rock_a' : 'bush', x, y });
      return;
    }
    /* 树底下：靠近地方的那一圈看得见地面，撒点蕨、灌木、花草；里头盖严了就不用 */
    if (d > 5 || g > 0.42) return;
    if (t === T.snow) { if (g < 0.05) out.push({ frame: 'deco_pebble', x, y, deco: 1 }); return; }
    if (g < 0.1 && d > 1 && !rail(tx, ty)) out.push({ frame: 'bush', x, y });
    else out.push({ frame: t === T.forest ? (h < 0.7 ? 'fern' : 'deco_grass_a') : h < 0.5 ? 'deco_grass_' + (h < 0.25 ? 'a' : 'b') : 'deco_flower_' + 'abc'[(h * 97 | 0) % 3], x, y, deco: 1 });
  }
  /* 大镇一圈是矮石墙：墙南边再让出两格，树冠别盖住墙 */
  const walled = (b, tx, ty) => b.near.some((p) => (p.kind === 'street' || (p.kind === 'town' && p.n === 1)) && tx >= p.x - 1 && tx <= p.x + p.w && ty >= p.y + p.h && ty < p.y + p.h + 4);
  /* 轨道南边三格以内不长高树，不然树冠把铁轨盖住了 */
  const rail = (tx, ty) => ty > RAIL[1] && ty <= RAIL[1] + 3 && tx >= RAIL_X[0] && tx < RAIL_X[1];
  function propsOf(b) { if (!b.props) { const l = []; for (let j = 0; j < B; j++) for (let i = 0; i < B; i++) if (b.d[j * B + i]) grow(b.x0 + i, b.y0 + j, l); for (const p of l) { const t = tagAt(p.x / 16, p.y / 16, n); if (t) p.tag = t; } b.props = l; } return b.props; }

  function props(x0, y0, x1, y1) {
    const out = [];
    for (let by = Math.floor(y0 / B); by * B < y1; by++) for (let bx = Math.floor(x0 / B); bx * B < x1; bx++) {
      for (const p of propsOf(block(bx, by))) { const tx = Math.floor(p.x / 16), ty = Math.floor(p.y / 16); if (tx >= x0 && tx < x1 && ty >= y0 && ty < y1) out.push(Object.assign({}, p)); }
    }
    return out;
  }
  function decals(x0, y0, x1, y1) {
    const out = [];
    for (const ty of RAIL) if (ty >= y0 && ty < y1) for (let tx = Math.max(x0, RAIL_X[0]); tx < Math.min(x1, RAIL_X[1]); tx++) {
      if (inside(tx, ty)) continue;
      const wet = (x) => { if (inside(x, ty)) return false; const v = terrainAt(x, ty); return v === T.water || v === T.sand; };
      if (wet(tx)) out.push({ frame: 'bridge_' + (ty === RAIL[0] ? 'n_' : 's_') + (!wet(tx - 1) ? 'l' : !wet(tx + 1) ? 'r' : 'm'), tx, ty });
      if (ty === RAIL[1]) out.push({ frame: 'tram_track', tx, ty });
    }
    return out;
  }
  return { terrainAt, props, decals };
}
