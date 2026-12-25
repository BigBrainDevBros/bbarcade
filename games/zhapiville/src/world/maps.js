/* 每个地方的地图：镇（town）、三级野外（wild、wild2、wild3）、广场（plaza）、镇和镇之间的路（road）、屋里（home）。全部用代码按固定种子生成，每次结果一样。
   它们在大地图上怎么挨着看 atlas.js；为了接得上，每张图生成完以后再开口子、对齐路（openTown 那几个函数），随机数的次序和从前一样，老地图里的东西一格不挪。
   坐标：格子坐标 (tx, ty)，一格 16 像素；物件的 x、y 是它锚点（脚底）在世界里的像素位置。 */
import { TILE } from '../engine/gfx.js';
import { roadLen, ROAD_X } from './atlas.js';
import { townName, HOME } from '../data/content.js';
import { SITES, SITE_AT } from '../data/village.js';

/* 地形编号就是从下到上的叠放顺序 */
export const T = { water: 0, sand: 1, dirt: 2, grass: 3, forest: 4, snow: 5, paving: 6 };
export const TERRAIN_NAMES = ['water', 'sand', 'dirt', 'grass', 'forest', 'snow', 'paving'];
export const PLOT_W = 8, PLOT_H = 6;
/* 一级野外每种节点的数量，和 CONTENT.md 一致 */
export const WILD_NODES = { tree: 24, rock: 16, bush: 14, mushroom: 8, herb: 10, flower: 8, grass: 12 };
/* 矿点（和 content.js 的 NODES / NODES2 数量一致）。另用一个随机数摆，原来的树、石头、点缀一点不挪 */
export const WILD_ORES = { copper: 8, iron: 5 };
export const WILD2_ORES = { gold: 4 };
/* 怪的出生点（和 content.js 的 MOBS 一致）：level → { 种类: 只数 } */
export const MOB_SPAWNS = { 1: { slime: 8, shroom: 5 }, 2: { shroom: 5, slimep: 6 }, 3: { puff: 6 } };

function rng(seed) { let a = seed >>> 0; return () => { a |= 0; a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
const px = (t) => t * TILE;

function blank(id, w, h, fill) {
  const m = { id, w, h, terrain: new Uint8Array(w * h).fill(fill), decals: [], props: [], plots: [], spots: [], exits: [], nodes: [], walkOver: new Uint8Array(w * h), occ: new Uint8Array(w * h) };
  m.at = (x, y) => (x < 0 || y < 0 || x >= w || y >= h ? -1 : m.terrain[y * w + x]);
  m.set = (x, y, t) => { if (x >= 0 && y >= 0 && x < w && y < h) m.terrain[y * w + x] = t; };
  m.rect = (x0, y0, x1, y1, t) => { for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) m.set(x, y, t); };
  m.reserve = (x0, y0, x1, y1) => { for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) if (x >= 0 && y >= 0 && x < w && y < h) m.occ[y * w + x] = 1; };
  m.ground = fill; /* 这张图“能长东西的地面”是哪种地形 */
  m.free = (x, y) => { if (x < 0 || y < 0 || x >= w || y >= h || m.occ[y * w + x]) return false; const t = m.terrain[y * w + x]; return t === T.grass || t === T.forest || t === T.snow; };
  m.prop = (frame, tx, ty, extra) => { const p = Object.assign({ frame, x: px(tx), y: px(ty) }, extra || {}); m.props.push(p); return p; };
  return m;
}
/* 一格横栅栏：中间一根柱子，横栏左右各伸出去半格，一格接一格正好连上。
   一排的头和尾外面没有人接，横栏就得收在柱子上，不然会多伸出去一截（fence_h_l / fence_h_r 是同一张图裁掉那半边，props.json 里）。
   挡路的范围也跟着只到柱子为止：foot = [宽, 高, 中心往右挪几个像素]。柱子站的地方不变，星星落在哪儿、小地图都照旧 */
const RAIL_L = [11, 4, 2.5], RAIL_R = [11, 4, -2.5];
function rail(m, tx, ty, first, last) { return m.prop(first ? 'fence_h_l' : last ? 'fence_h_r' : 'fence_h', tx, ty, first ? { fence: 1, foot: RAIL_L, alt: 'fence_h' } : last ? { fence: 1, foot: RAIL_R, alt: 'fence_h' } : { fence: 1 }); }
/* 圆角的一块地形（比方角好看） */
function blob(m, cx, cy, rx, ry, t, wob, rnd) {
  for (let y = Math.floor(cy - ry - 2); y <= cy + ry + 2; y++) for (let x = Math.floor(cx - rx - 2); x <= cx + rx + 2; x++) {
    const a = Math.atan2(y - cy, x - cx);
    const k = 1 + (wob || 0) * (Math.sin(a * 3 + (rnd || 0)) * 0.5 + Math.sin(a * 5 + (rnd || 0) * 2) * 0.5);
    const dx = (x + 0.5 - cx) / (rx * k), dy = (y + 0.5 - cy) / (ry * k);
    if (dx * dx + dy * dy <= 1) m.set(x, y, t);
  }
}

/* 河的中线在第几列：镇里弯弯地从北流到南；到了广场，河从石板地东边绕过去（广场的图只到第 59 列，河在它外面，由 outskirts.js 画） */
export const riverX = (y) => 58 + Math.round(Math.sin(y * 0.21) * 1.2 + Math.sin(y * 0.09 + 1) * 0.8);
export const PLAZA_RIVER = 64;

/* ============================== 小城 ============================== */
export function buildTown() {
  const W = 68, H = 54;
  const m = blank('town', W, H, T.grass);
  const r = rng(20261220);

  /* ---- 河：在东边，从北流到南，下游鼓成一个池塘 ---- */
  for (let y = 0; y < H; y++) {
    const c = riverX(y);
    m.rect(c - 3, y, c + 3, y, T.sand);
  }
  blob(m, 57.5, 41, 7.2, 6.2, T.sand, 0.06, 1.3);
  for (let y = 0; y < H; y++) { const c = riverX(y); m.rect(c - 2, y, c + 2, y, T.water); }
  blob(m, 57.5, 41, 6, 5, T.water, 0.08, 1.3);
  /* 水和沙滩本来就不是草地，不会被撒东西；这里只把桥头和码头前留空 */
  m.reserve(52, 13, 67, 18); m.reserve(49, 39, 53, 43);

  /* ---- 路 ---- */
  const road = (x0, y0, x1, y1) => { m.rect(x0, y0, x1, y1, T.dirt); m.reserve(x0, y0, x1, y1); };
  road(2, 15, 55, 16);            /* 北路，一直通到桥 */
  road(61, 15, W - 1, 16);        /* 桥东头到野外 */
  road(2, 33, 53, 34);            /* 中路 */
  road(2, 50, 53, 51);            /* 南路 */
  road(14, 15, 15, 51);           /* 西竖路 */
  road(40, 15, 41, 51);           /* 东竖路 */
  road(52, 34, 53, 41);           /* 去码头 */

  /* ---- 桥（盖在水上，能走） ---- */
  for (let x = 55; x <= 61; x++) for (let y = 15; y <= 16; y++) {
    if (m.at(x, y) === T.water || m.at(x, y) === T.sand) {
      m.decals.push({ frame: 'bridge_' + (y === 15 ? 'n_' : 's_') + (x === 55 ? 'l' : x === 61 ? 'r' : 'm'), tx: x, ty: y });
      m.walkOver[y * W + x] = 1;
    }
  }
  /* ---- 码头：从西岸伸进池塘 ---- */
  m.rect(51, 41, 52, 41, T.dirt);
  for (let x = 53; x <= 55; x++) { m.decals.push({ frame: x === 55 ? 'dock_h_end' : 'dock_h_m', tx: x, ty: 41 }); m.walkOver[41 * W + x] = 1; }

  /* ---- 广场 ---- */
  const PZ = { x0: 18, y0: 19, x1: 37, y1: 31 };
  /* 圆角矩形：四个角各切掉一点 */
  for (let y = PZ.y0; y <= PZ.y1; y++) { const e = Math.min(y - PZ.y0, PZ.y1 - y); const inset = e === 0 ? 3 : e === 1 ? 1 : 0; m.rect(PZ.x0 + inset, y, PZ.x1 - inset, y, T.paving); }
  m.reserve(PZ.x0 - 1, PZ.y0 - 1, PZ.x1 + 1, PZ.y1 + 1);
  /* 广场四面接到路上 */
  road(26, 17, 29, 18); road(26, 32, 29, 32); road(16, 24, 17, 26); road(38, 24, 39, 26);
  m.rect(26, 17, 29, 18, T.paving); m.rect(26, 32, 29, 32, T.paving);

  m.prop('well', 28, 26.2, { kind: 'well' });
  m.prop('market_board', 28, 21.6, { kind: 'market' });
  m.prop('station', 21.5, 22.4, { kind: 'station' });
  m.prop('seed_shop', 34.5, 22.4, { kind: 'seedshop' });
  m.prop('notice_board', 22.5, 30.2, { kind: 'notice' });
  m.prop('tram_stop', 33.5, 31, { kind: 'tram' });
  m.prop('lamp', 19.5, 20.4); m.prop('lamp', 36.5, 20.4); m.prop('lamp', 19.5, 31.2); m.prop('lamp', 36.5, 31.2);
  m.prop('bench', 23.6, 27.4); m.prop('bench', 32.4, 27.4);
  m.prop('crate', 24.4, 22.6); m.prop('barrel', 25.3, 22.3); m.prop('crate', 31.3, 22.6);
  m.spots.push({ kind: 'station', x: px(21.5), y: px(22.9), r: 22 });
  m.spots.push({ kind: 'seedshop', x: px(34.5) + 8, y: px(22.9), r: 18 }); /* 门在房子右半边 */
  m.spots.push({ kind: 'market', x: px(28), y: px(22.1), r: 22 });
  m.spots.push({ kind: 'notice', x: px(22.5), y: px(30.6), r: 14 });
  m.spots.push({ kind: 'tram', x: px(33.5), y: px(31.4), r: 16 });
  m.spots.push({ kind: 'well', x: px(28), y: px(26.6), r: 14 });
  /* 木工台和裁缝台在广场南边，工程告示牌在东边 */
  m.prop('workbench', 24.5, 30.6, { kind: 'workbench' }); m.spots.push({ kind: 'workbench', x: px(24.5), y: px(31), r: 16 });
  m.prop('loom', 30.5, 30.6, { kind: 'loom' }); m.spots.push({ kind: 'loom', x: px(30.5), y: px(31), r: 16 });
  m.prop('project_sign', 35.5, 27.2, { kind: 'project' }); m.spots.push({ kind: 'project', x: px(35.5), y: px(27.6), r: 14 });
  /* 喷泉南边的钟：敲一下，全镇一起玩一局 */
  m.prop('bell', 28, 29.3, { kind: 'bell' }); m.spots.push({ kind: 'bell', x: px(28), y: px(29.6), r: 15 });
  /* 工程盖好以后出现的建筑放哪儿（世界按进度往场景里加） */
  m.projectSites = { clock_tower: { x: px(35.5), y: px(25.4) }, fountain: { x: px(28), y: px(26.2) }, boat: { x: px(57.5), y: px(42.6) } };

  /* ---- 十块地 ---- */
  const origins = [
    [3, 2], [16, 2], [29, 2], [42, 2],       /* 北排 0..3 */
    [3, 20], [42, 20],                        /* 中间两块 4、5 */
    [3, 37], [16, 37], [29, 37], [42, 37],   /* 南排 6..9 */
  ];
  origins.forEach(([ox, oy], slot) => {
    const farm = { x: ox + 1, y: oy + 5, w: PLOT_W, h: PLOT_H };
    m.rect(farm.x, farm.y, farm.x + PLOT_W - 1, farm.y + PLOT_H - 1, T.dirt);
    m.rect(ox + 4, oy + 4, ox + 5, oy + 4, T.dirt);                       /* 门口到田里的小路 */
    m.rect(ox + 4, oy + 11, ox + 5, oy + 12, T.dirt);                     /* 田门到大路 */
    m.reserve(ox - 1, oy - 1, ox + 10, oy + 12);
    const house = 'house_' + 'abcde'[slot % 5];
    m.prop(house, ox + 5, oy + 4, { kind: 'house', slot });
    m.prop('stove', ox + 8.5, oy + 4.1, { kind: 'stove', slot });
    m.prop('mailbox', ox + 1.2, oy + 4.2, { kind: 'mailbox', slot });
    /* 栅栏：左右两条竖的，下面一条横的，中间留门 */
    for (let y = oy + 4; y <= oy + 10; y++) { m.prop('fence_v', ox + 0.5, y + 1.25, { fence: 1 }); m.prop('fence_v', ox + 9.5, y + 1.25, { fence: 1 }); }
    for (let x = ox; x <= ox + 9; x++) { if (x === ox + 4 || x === ox + 5) continue; rail(m, x + 0.5, oy + 11.75, x === ox || x === ox + 6, x === ox + 3 || x === ox + 9); }
    m.prop('plot_sign', ox + 3.4, oy + 12.7, { kind: 'sign', slot });
    m.prop('nest', ox + 6.7, oy + 12.7, { kind: 'nest', slot });              /* 门右边的窝：里头有颗蛋 */
    const plot = { slot, ox, oy, farm, nest: { x: px(ox + 6.7), y: px(oy + 12.7) }, door: { x: px(ox + 5), y: px(oy + 4) + 6 }, gate: { x: px(ox + 5), y: px(oy + 12) }, sign: { x: px(ox + 3.4), y: px(oy + 12.7) } };
    m.plots.push(plot);
    m.spots.push({ kind: 'door', slot, x: plot.door.x, y: plot.door.y, r: 12 });
    m.spots.push({ kind: 'stove', slot, x: px(ox + 8.5), y: px(oy + 4.5), r: 13 });
    m.spots.push({ kind: 'mailbox', slot, x: px(ox + 1.2), y: px(oy + 4.5), r: 11 }); /* 自家信箱：老镇长的信 */
    m.spots.push({ kind: 'nest', slot, x: plot.nest.x, y: plot.nest.y + 2, r: 12 });
    m.spots.push({ kind: 'sign', slot, x: plot.sign.x, y: plot.sign.y + 4, r: 10 });
  });

  /* ---- 去野外的牌坊和出口 ---- */
  m.prop('gate_wild', 64, 17.2, { kind: 'gate_wild' });
  m.exits.push({ to: 'wild', x0: px(W - 1) + 4, y0: px(14), x1: px(W), y1: px(18), spawn: { x: px(5), y: px(23) }, dir: 'right' });

  /* ---- 钓鱼点提示 ---- */
  m.prop('fishing_spot', 56.5, 41.6, { fx: 1 }); m.prop('fishing_spot', 58.5, 21.5, { fx: 1 }); m.prop('fishing_spot', 59, 29.5, { fx: 1 });
  m.prop('reeds', 54.2, 36.9); m.prop('reeds', 62.2, 44.6); m.prop('reeds', 55.3, 46.3); m.prop('reeds', 61.8, 8.5); m.prop('reeds', 55.5, 26.2);
  m.prop('lilypad', 58.5, 43.5, { fx: 1 }); m.prop('lilypad', 56.3, 39.2, { fx: 1 }); m.prop('lilypad', 60.2, 41.1, { fx: 1 });
  m.fishZone = (ty) => (ty >= 35 ? 'pond' : 'river');

  /* ---- 树和点缀：先围一圈边，再往空地上撒 ---- */
  const trees = ['tree_oak_a', 'tree_oak_b', 'tree_pine', 'tree_oak_a'];
  const place = (f, x, y, extra) => { m.prop(f, x + 0.5, y + 0.9, extra); m.reserve(x - 1, y - 1, x + 1, y); };
  for (let x = 0; x < W; x += 2) { for (const y of [0, H - 2]) if (m.free(x, y) && r() < 0.85) place(trees[(r() * 4) | 0], x + (r() - 0.5) * 0.6, y + (r() - 0.3) * 0.8); }
  for (let y = 2; y < H - 2; y += 2) { if (m.free(0, y) && r() < 0.85) place(trees[(r() * 4) | 0], 0.2, y + (r() - 0.5) * 0.6); if (m.free(W - 1, y) && r() < 0.85) place(trees[(r() * 4) | 0], W - 1.2, y + (r() - 0.5) * 0.6); }
  /* 广场四个角各一棵树，底下一圈花 */
  for (const [x, y] of [[17, 18.6], [39, 18.6], [17, 33], [39, 33]]) { m.prop(trees[(r() * 2) | 0], x, y); for (let k = 0; k < 4; k++) m.prop('deco_flower_' + 'abc'[(r() * 3) | 0], x - 1.2 + r() * 2.4, y + 0.2 + r() * 0.8, { deco: 1 }); }
  for (let i = 0; i < 1100; i++) {
    const x = 1 + ((r() * (W - 2)) | 0), y = 1 + ((r() * (H - 2)) | 0);
    if (!m.free(x, y) || !m.free(x - 1, y) || !m.free(x + 1, y) || !m.free(x, y - 1)) continue;
    const k = r();
    if (k < 0.16) place(trees[(r() * 4) | 0], x, y);
    else if (k < 0.2) place(r() < 0.5 ? 'rock_a' : 'rock_b', x, y);
    else if (k < 0.3) place('bush', x, y);
    else if (k < 0.7) m.prop('deco_flower_' + 'abc'[(r() * 3) | 0], x + r(), y + r(), { deco: 1 });
    else if (k < 0.95) m.prop('deco_grass_' + 'ab'[(r() * 2) | 0], x + r(), y + r(), { deco: 1 });
    else m.prop('deco_pebble', x + r(), y + r(), { deco: 1 });
  }
  /* 路边和广场边再撒点小花小草，不占位 */
  for (let i = 0; i < 160; i++) {
    const x = (r() * W) | 0, y = (r() * H) | 0;
    if (m.at(x, y) !== T.grass) continue;
    let nearPath = false;
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const t = m.at(x + dx, y + dy); if (t === T.dirt || t === T.paving) nearPath = true; }
    if (nearPath) m.prop(r() < 0.5 ? 'deco_grass_a' : 'deco_flower_' + 'abc'[(r() * 3) | 0], x + 0.2 + r() * 0.6, y + 0.3 + r() * 0.6, { deco: 1 });
  }
  m.spawn = { x: px(28), y: px(29) };
  return openTown(m);
}

/* ============================== 一级野外 ============================== */
export function buildWild() {
  const W = 60, H = 46;
  const m = blank('wild', W, H, T.grass);
  const r = rng(77001);

  /* 小溪和水塘 */
  blob(m, 45, 12, 7.5, 5.5, T.sand, 0.1, 0.7); blob(m, 45, 12, 6.3, 4.3, T.water, 0.12, 0.7);
  for (let y = 15; y < H; y++) { const c = 44 + Math.round(Math.sin(y * 0.3) * 2.2); m.rect(c - 2, y, c + 2, y, T.sand); }
  for (let y = 15; y < H; y++) { const c = 44 + Math.round(Math.sin(y * 0.3) * 2.2); m.rect(c - 1, y, c, y, T.water); }
  /* 两座小桥 */
  for (const by of [23, 37]) { const c = 44 + Math.round(Math.sin(by * 0.3) * 2.2); for (let x = c - 2; x <= c + 1; x++) { m.decals.push({ frame: x === c - 2 ? 'bridge_l' : x === c + 1 ? 'bridge_r' : 'bridge_m', tx: x, ty: by }); m.walkOver[by * W + x] = 1; } }
  m.reserve(36, 4, 54, 20); m.reserve(39, 15, 49, H - 1);

  /* 小路：从西边入口弯弯地往里走，分一条岔路去水塘 */
  const trail = (pts) => { for (let i = 0; i < pts.length - 1; i++) { const [x0, y0] = pts[i], [x1, y1] = pts[i + 1]; const n = Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0)) * 2; for (let k = 0; k <= n; k++) { const x = Math.round(x0 + ((x1 - x0) * k) / n), y = Math.round(y0 + ((y1 - y0) * k) / n); if (m.at(x, y) === T.grass) { m.set(x, y, T.dirt); } if (m.at(x, y + 1) === T.grass) m.set(x, y + 1, T.dirt); m.reserve(x - 1, y - 1, x + 1, y + 2); } } };
  trail([[0, 22], [8, 22], [14, 19], [22, 20], [30, 24], [40, 23], [50, 23], [56, 26], [59, 26]]);
  trail([[22, 20], [26, 13], [33, 10], [38, 11]]);
  trail([[30, 24], [28, 32], [34, 37], [41, 37], [50, 37], [54, 34]]);
  trail([[14, 19], [11, 30], [16, 38]]);
  /* 几块空地（沙土地），显得不是一片平草 */
  blob(m, 16, 39, 3.2, 2.2, T.dirt, 0.2, 2); blob(m, 55, 30, 3, 3.4, T.dirt, 0.2, 5);

  m.prop('gate_wild', 2.2, 24.2, { kind: 'gate_wild' });
  m.exits.push({ to: 'town', x0: 0, y0: px(21), x1: 11, y1: px(25), spawn: { x: px(61.4), y: px(16.2) }, dir: 'left' });
  /* 东头：通往二级野外（要有野外工具包） */
  m.prop('gate_wild2', 57.6, 28.2, { kind: 'gate_wild' });
  m.exits.push({ to: 'wild2', x0: px(W) - 11, y0: px(24), x1: px(W), y1: px(29), spawn: { x: px(5), y: px(20) }, dir: 'right', need: 'kit2', back: { x: px(54.5), y: px(26.6) } });
  m.prop('fishing_spot', 43.5, 13.5, { fx: 1 }); m.prop('fishing_spot', 47, 11, { fx: 1 });
  m.prop('reeds', 39.6, 14.2); m.prop('reeds', 50.8, 9.3); m.prop('reeds', 47.4, 16.4); m.prop('lilypad', 44.5, 10.4, { fx: 1 }); m.prop('lilypad', 46.6, 13.6, { fx: 1 });
  m.fishZone = () => 'pond';

  /* 边界：一圈密树，走不出去 */
  const trees = ['tree_oak_a', 'tree_pine', 'tree_oak_b', 'tree_pine'];
  const border = (x, y) => { if (m.at(x, y) !== T.grass || m.occ[y * W + x]) return; m.prop(trees[(r() * 4) | 0], x + 0.5 + (r() - 0.5) * 0.5, y + 0.95, { border: 1 }); m.reserve(x - 1, y - 1, x + 1, y); };
  for (let x = 0; x < W; x += 2) { border(x, 0); border(x + 1, 2); border(x, H - 1); border(x + 1, H - 3); }
  for (let y = 0; y < H; y += 2) { border(0, y); border(2, y + 1); border(W - 1, y); border(W - 3, y + 1); }

  /* 可采的节点：按种类一个一个找空位放，彼此留点距离 */
  const taken = [];
  const farEnough = (x, y, d) => taken.every(([a, b]) => (a - x) * (a - x) + (b - y) * (b - y) >= d * d);
  const variants = { tree: ['tree_oak_a', 'tree_oak_b', 'tree_pine'], rock: ['rock_a', 'rock_b', 'rock_big'], bush: ['bush_berry'], mushroom: ['mushroom_patch'], herb: ['herb_patch'], flower: ['flower_patch_a', 'flower_patch_b'], grass: ['grass_tuft'] };
  /* 每种东西偏爱的区域，这样野外有“蘑菇在林子里、野花在水边”的感觉 */
  const zones = { tree: [5, 5, 54, 40], rock: [26, 26, 56, 42], bush: [5, 5, 34, 20], mushroom: [5, 26, 26, 42], herb: [6, 6, 52, 40], flower: [30, 4, 56, 22], grass: [6, 8, 54, 40] };
  for (const kind of Object.keys(WILD_NODES)) {
    const [zx0, zy0, zx1, zy1] = zones[kind]; let n = 0, tries = 0;
    const gap = kind === 'tree' ? 3 : kind === 'rock' || kind === 'bush' ? 2.1 : 1.6;
    while (n < WILD_NODES[kind] && tries++ < 4000) {
      const wide = tries > 2500; /* 实在放不下就放宽到全图 */
      const x = (wide ? 4 : zx0) + ((r() * ((wide ? W - 5 : zx1) - (wide ? 4 : zx0))) | 0), y = (wide ? 4 : zy0) + ((r() * ((wide ? H - 5 : zy1) - (wide ? 4 : zy0))) | 0);
      if (!m.free(x, y) || !m.free(x - 1, y) || !m.free(x + 1, y) || !farEnough(x, y, gap)) continue;
      const v = variants[kind]; const frame = v[(r() * v.length) | 0];
      const id = 'w1:' + kind + ':' + n;
      const p = m.prop(frame, x + 0.5, y + 0.9, { node: id, kind, full: frame });
      m.nodes.push({ id, kind, x: p.x, y: p.y, prop: p });
      taken.push([x, y]); m.reserve(x, y, x, y); n++;
    }
    if (n < WILD_NODES[kind]) console.warn('[wild] ' + kind + ' 只放下了 ' + n + ' 个');
  }
  /* 矿点：铜矿在西南边的林子边上，铁矿往东往里走 */
  placeOres(m, rng(77002), 1, WILD_ORES, { copper: [6, 25, 36, 42], iron: [24, 30, 56, 43] }, farEnough, taken);
  /* 点缀 */
  for (let i = 0; i < 380; i++) {
    const x = 3 + ((r() * (W - 6)) | 0), y = 3 + ((r() * (H - 6)) | 0);
    if (m.at(x, y) !== T.grass) continue;
    const k = r();
    if (k < 0.45) m.prop('deco_grass_' + 'ab'[(r() * 2) | 0], x + r(), y + r(), { deco: 1 });
    else if (k < 0.8) m.prop('deco_flower_' + 'abc'[(r() * 3) | 0], x + r(), y + r(), { deco: 1 });
    else if (k < 0.9) m.prop('deco_pebble', x + r(), y + r(), { deco: 1 });
  }
  m.spawn = { x: px(5), y: px(23) };
  placeMobs(m, rng(77003), 1, { slime: [12, 5, 40, 43], shroom: [5, 26, 30, 43] });
  return openWild(m);
}

/* 节点被采过以后换成哪一帧 */
export const NODE_EMPTY = { tree: 'tree_stump', rock: 'deco_pebble', bush: 'bush', mushroom: 'mushroom_patch_empty', herb: 'herb_patch_empty', flower: 'flower_patch_empty', grass: 'grass_tuft_empty', copper: 'ore_empty', iron: 'ore_empty', gold: 'ore_empty' };

/* 矿点：和石头一样大，脚下挡路的范围写死（矿的图没加载出来时用石头的图顶着，照样挡路） */
function placeOres(m, r, level, counts, zones, far, taken) {
  for (const kind of Object.keys(counts)) {
    const [zx0, zy0, zx1, zy1] = zones[kind]; let n = 0, tries = 0; const mine = [];
    while (n < counts[kind] && tries++ < 5000) {
      const wide = tries > 3000;
      const x0 = wide ? 4 : zx0, x1 = wide ? m.w - 5 : zx1, y0 = wide ? 4 : zy0, y1 = wide ? m.h - 5 : zy1;
      const x = x0 + ((r() * (x1 - x0)) | 0), y = y0 + ((r() * (y1 - y0)) | 0);
      /* 离别的节点至少隔一格；同一种矿之间离远一点，别挤成一堆 */
      if (!m.free(x, y) || !m.free(x - 1, y) || !m.free(x + 1, y) || !far(x, y, 1.5) || !mine.every(([a, b]) => (a - x) * (a - x) + (b - y) * (b - y) >= 9)) continue;
      const id = 'w' + level + ':' + kind + ':' + n, frame = 'ore_' + kind;
      const p = m.prop(frame, x + 0.5, y + 0.9, { node: id, kind, full: frame, foot: [12, 6], ore: 1 });
      m.nodes.push({ id, kind, x: p.x, y: p.y, prop: p });
      taken.push([x, y]); mine.push([x, y]); m.reserve(x, y, x, y); n++;
    }
    if (n < counts[kind]) console.warn('[wild' + level + '] 矿 ' + kind + ' 只放下了 ' + n + ' 个');
  }
}
/* 怪的家：每只怪有个固定的家（id 对应规则里的 'm<级>:<种类>:<序号>'），在家附近转悠。
   不放在入口和牌坊附近（刚进来不会被围），彼此离开一点。怪不挡路，所以不占格子。 */
function placeMobs(m, r, level, zones) {
  m.mobs = [];
  const counts = MOB_SPAWNS[level] || {};
  const pts = [];
  const nearExit = (x, y) => m.exits.some((e) => { const ex = (e.x0 + e.x1) / 2 / TILE, ey = (e.y0 + e.y1) / 2 / TILE; return Math.hypot(ex - x, ey - y) < 9; }) || Math.hypot(m.spawn.x / TILE - x, m.spawn.y / TILE - y) < 10;
  for (const kind of Object.keys(counts)) {
    const [zx0, zy0, zx1, zy1] = zones[kind] || [4, 4, m.w - 5, m.h - 5]; let n = 0, tries = 0;
    while (n < counts[kind] && tries++ < 6000) {
      const wide = tries > 3500;
      const x0 = wide ? 4 : zx0, x1 = wide ? m.w - 5 : zx1, y0 = wide ? 4 : zy0, y1 = wide ? m.h - 5 : zy1;
      const x = x0 + ((r() * (x1 - x0)) | 0), y = y0 + ((r() * (y1 - y0)) | 0);
      const t = m.at(x, y);
      if (!(t === T.grass || t === T.forest || t === T.snow || t === T.dirt) || nearExit(x, y)) continue;
      if (pts.some(([a, b]) => (a - x) * (a - x) + (b - y) * (b - y) < 16)) continue;
      pts.push([x, y]);
      m.mobs.push({ id: 'm' + level + ':' + kind + ':' + n, kind, x: px(x + 0.5), y: px(y + 0.8) });
      n++;
    }
    if (n < counts[kind]) console.warn('[wild' + level + '] 怪 ' + kind + ' 只放下了 ' + n + ' 只');
  }
}

/* ============================== 二级野外：更深的林子 ============================== */
export const WILD2_NODES = { hardwood: 10, amber: 6, truffle: 6, honey: 4, silk: 8, dye: 6 };
export const WILD3_NODES = { lingzhi: 4, goldwood: 3, lotus: 3, pearl: 2 };
function scatterNodes(m, r, level, counts, variants, zones, gaps) {
  const taken = [];
  const far = (x, y, d) => taken.every(([a, b]) => (a - x) * (a - x) + (b - y) * (b - y) >= d * d);
  for (const kind of Object.keys(counts)) {
    const [zx0, zy0, zx1, zy1] = zones[kind] || [4, 4, m.w - 5, m.h - 5]; let n = 0, tries = 0;
    while (n < counts[kind] && tries++ < 6000) {
      const wide = tries > 3500;
      const x0 = wide ? 4 : zx0, x1 = wide ? m.w - 5 : zx1, y0 = wide ? 4 : zy0, y1 = wide ? m.h - 5 : zy1;
      const x = x0 + ((r() * (x1 - x0)) | 0), y = y0 + ((r() * (y1 - y0)) | 0);
      if (variants[kind].shore) { /* 要挨着水 */
        if (m.at(x, y) !== T.sand || ![[1, 0], [-1, 0], [0, 1], [0, -1]].some(([dx, dy]) => m.at(x + dx, y + dy) === T.water)) continue;
      } else if (!m.free(x, y) || !m.free(x - 1, y) || !m.free(x + 1, y)) continue;
      if (!far(x, y, gaps[kind] || 2.4)) continue;
      const id = 'w' + level + ':' + kind + ':' + n;
      const p = m.prop(variants[kind].full, x + 0.5, y + 0.9, { node: id, kind, full: variants[kind].full });
      m.nodes.push({ id, kind, x: p.x, y: p.y, prop: p });
      taken.push([x, y]); m.reserve(x, y, x, y); n++;
    }
    if (n < counts[kind]) console.warn('[wild' + level + '] ' + kind + ' 只放下了 ' + n + ' 个');
  }
}
export function buildWild2() {
  const W = 56, H = 42;
  const m = blank('wild2', W, H, T.forest);
  const r = rng(220022);
  /* 一片林中湖和两块透光的草地 */
  blob(m, 38, 28, 8, 5.5, T.sand, 0.1, 2.1); blob(m, 38, 28, 6.8, 4.3, T.water, 0.12, 2.1); m.reserve(28, 21, 48, 35);
  blob(m, 14, 30, 6, 4, T.grass, 0.2, 1); blob(m, 40, 10, 7, 4, T.grass, 0.2, 3); blob(m, 22, 9, 4, 3, T.grass, 0.25, 5);
  const trail = (pts) => { for (let i = 0; i < pts.length - 1; i++) { const [x0, y0] = pts[i], [x1, y1] = pts[i + 1]; const n = Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0)) * 2; for (let k = 0; k <= n; k++) { const x = Math.round(x0 + ((x1 - x0) * k) / n), y = Math.round(y0 + ((y1 - y0) * k) / n); for (const yy of [y, y + 1]) { const t = m.at(x, yy); if (t === T.forest || t === T.grass) m.set(x, yy, T.dirt); } m.reserve(x - 1, y - 1, x + 1, y + 2); } } };
  trail([[0, 19], [8, 19], [15, 22], [24, 20], [30, 16], [40, 15], [48, 12], [50, 6], [50, 0]]);
  trail([[15, 22], [14, 30], [22, 34], [30, 35]]);
  trail([[30, 16], [26, 9], [20, 8]]);
  m.prop('gate_wild2', 2.2, 21.2, { kind: 'gate_wild' });
  m.exits.push({ to: 'wild', x0: 0, y0: px(18), x1: 11, y1: px(22), spawn: { x: px(54.5), y: px(26.6) }, dir: 'left' });
  m.prop('gate_wild3', 50.5, 3.2, { kind: 'gate_wild' });
  m.exits.push({ to: 'wild3', x0: px(48), y0: 0, x1: px(53), y1: 11, spawn: { x: px(24), y: px(34.6) }, dir: 'up', need: 'kit3', back: { x: px(50.5), y: px(5) } });
  m.prop('fishing_spot', 36.5, 29.5, { fx: 1 }); m.prop('fishing_spot', 40.5, 27, { fx: 1 }); m.prop('lilypad', 38.4, 26.3, { fx: 1 }); m.prop('reeds', 31.6, 30.2); m.prop('reeds', 45.2, 26.6);
  m.fishZone = () => 'pond';
  const trees = ['tree_pine', 'tree_hard', 'tree_pine', 'tree_oak_b'];
  const border = (x, y) => { if (!m.free(x, y)) return; m.prop(trees[(r() * 4) | 0], x + 0.5 + (r() - 0.5) * 0.5, y + 0.95, { border: 1 }); m.reserve(x - 1, y - 1, x + 1, y); };
  for (let x = 0; x < W; x += 2) { border(x, 0); border(x + 1, 2); border(x, H - 1); border(x + 1, H - 3); }
  for (let y = 0; y < H; y += 2) { border(0, y); border(2, y + 1); border(W - 1, y); border(W - 3, y + 1); }
  scatterNodes(m, r, 2, WILD2_NODES,
    { hardwood: { full: 'tree_hard' }, amber: { full: 'rock_amber' }, truffle: { full: 'truffle_spot' }, honey: { full: 'beehive' }, silk: { full: 'bush_silk' }, dye: { full: 'flower_dye' } },
    { hardwood: [5, 4, 50, 38], amber: [28, 4, 50, 20], truffle: [5, 24, 26, 38], honey: [5, 4, 26, 18], silk: [8, 24, 30, 38], dye: [30, 5, 50, 16] },
    { hardwood: 3.4, amber: 2.6, truffle: 2.4, honey: 3, silk: 2.2, dye: 2 });
  /* 不能采的装饰：密一点，才像深林 */
  for (let i = 0; i < 520; i++) {
    const x = 3 + ((r() * (W - 6)) | 0), y = 3 + ((r() * (H - 6)) | 0); const k = r();
    if (k < 0.16 && m.free(x, y) && m.free(x - 1, y) && m.free(x + 1, y) && m.free(x, y - 1)) { m.prop(['tree_pine', 'tree_oak_a', 'tree_pine', 'mushroom_big', 'log_moss'][(r() * 5) | 0], x + 0.5, y + 0.9); m.reserve(x - 1, y - 1, x + 1, y); }
    else if (m.at(x, y) === T.forest || m.at(x, y) === T.grass) m.prop(k < 0.5 ? 'fern' : k < 0.8 ? 'deco_grass_' + 'ab'[(r() * 2) | 0] : 'deco_flower_' + 'abc'[(r() * 3) | 0], x + r(), y + r(), { deco: 1 });
  }
  /* 金矿：东北边的石头坡上（最后放、另用一个随机数，原来的树和点缀一点不挪） */
  { const taken2 = m.nodes.map((n) => [Math.floor(n.x / TILE), Math.floor(n.y / TILE)]); const far2 = (x, y, d) => taken2.every(([a, b]) => (a - x) * (a - x) + (b - y) * (b - y) >= d * d);
    placeOres(m, rng(220024), 2, WILD2_ORES, { gold: [26, 4, 50, 20] }, far2, taken2); }
  m.spawn = { x: px(5), y: px(20) };
  placeMobs(m, rng(220025), 2, { shroom: [5, 22, 30, 38], slimep: [14, 4, 50, 22] });
  return openWild2(m);
}

/* ============================== 三级野外：雪线上的高山草甸 ============================== */
export function buildWild3() {
  const W = 48, H = 40;
  const m = blank('wild3', W, H, T.grass);
  const r = rng(330033);
  /* 越往北雪越多 */
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const k = Math.sin(x * 0.31) * 2.2 + Math.sin(x * 0.13 + 1.7) * 3; if (y < 15 + k) m.set(x, y, T.snow); }
  blob(m, 12, 24, 4, 3, T.snow, 0.3, 1); blob(m, 36, 26, 5, 3, T.snow, 0.3, 4); blob(m, 26, 30, 3, 2, T.snow, 0.3, 2);
  /* 一汪冰湖，湖边有蚌 */
  blob(m, 30, 12, 8.5, 5.5, T.sand, 0.08, 0.4); blob(m, 30, 12, 7.2, 4.3, T.water, 0.1, 0.4); m.reserve(20, 5, 40, 19);
  const trail = (pts) => { for (let i = 0; i < pts.length - 1; i++) { const [x0, y0] = pts[i], [x1, y1] = pts[i + 1]; const n = Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0)) * 2; for (let k = 0; k <= n; k++) { const x = Math.round(x0 + ((x1 - x0) * k) / n), y = Math.round(y0 + ((y1 - y0) * k) / n); for (const xx of [x, x + 1]) { const t = m.at(xx, y); if (t === T.grass || t === T.snow) m.set(xx, y, T.dirt); } m.reserve(x - 1, y - 1, x + 2, y + 1); } } };
  trail([[24, H - 1], [24, 33], [20, 27], [14, 21], [16, 14], [22, 9]]);
  trail([[20, 27], [30, 24], [38, 20], [40, 14]]);
  m.prop('gate_wild3', 25, 38.4, { kind: 'gate_wild' });
  m.exits.push({ to: 'wild2', x0: px(22), y0: px(H) - 9, x1: px(27), y1: px(H), spawn: { x: px(50.5), y: px(5.2) }, dir: 'down' });
  m.prop('fishing_spot', 28.5, 13.5, { fx: 1 }); m.prop('fishing_spot', 33, 11, { fx: 1 });
  m.fishZone = () => 'pond';
  const trees = ['tree_snow', 'tree_pine', 'tree_snow', 'rock_snow'];
  const border = (x, y) => { if (!m.free(x, y)) return; m.prop(trees[(r() * 4) | 0], x + 0.5 + (r() - 0.5) * 0.5, y + 0.95, { border: 1 }); m.reserve(x - 1, y - 1, x + 1, y); };
  for (let x = 0; x < W; x += 2) { border(x, 0); border(x + 1, 2); border(x, H - 1); border(x + 1, H - 3); }
  for (let y = 0; y < H; y += 2) { border(0, y); border(2, y + 1); border(W - 1, y); border(W - 3, y + 1); }
  scatterNodes(m, r, 3, WILD3_NODES,
    { lingzhi: { full: 'log_lingzhi' }, goldwood: { full: 'tree_gold' }, lotus: { full: 'lotus_snow' }, pearl: { full: 'clam', shore: true } },
    { lingzhi: [5, 22, 42, 35], goldwood: [5, 20, 42, 35], lotus: [5, 4, 18, 16], pearl: [20, 5, 40, 19] },
    { lingzhi: 6, goldwood: 7, lotus: 4, pearl: 6 });
  for (let i = 0; i < 300; i++) {
    const x = 3 + ((r() * (W - 6)) | 0), y = 3 + ((r() * (H - 6)) | 0); const k = r(), t = m.at(x, y);
    if (k < 0.14 && m.free(x, y) && m.free(x - 1, y) && m.free(x + 1, y) && m.free(x, y - 1)) { m.prop(t === T.snow ? ['tree_snow', 'rock_snow', 'tree_snow', 'ruin_pillar'][(r() * 4) | 0] : ['tree_pine', 'rock_a', 'ruin_pillar', 'tree_pine'][(r() * 4) | 0], x + 0.5, y + 0.9); m.reserve(x - 1, y - 1, x + 1, y); }
    else if (t === T.grass) m.prop(k < 0.6 ? 'deco_flower_' + 'abc'[(r() * 3) | 0] : 'deco_grass_a', x + r(), y + r(), { deco: 1 });
    else if (t === T.snow && k > 0.85) m.prop('deco_pebble', x + r(), y + r(), { deco: 1 });
  }
  m.spawn = { x: px(24), y: px(34.6) };
  placeMobs(m, rng(330034), 3, { puff: [5, 4, 44, 32] });
  return openWild3(m);
}

/* ============================== 全服广场 ============================== */
export const STALLS = 12;
/* towns：现在几个镇（只用来定南口的路牌：2 号镇还没有就不写它的名字） */
export function buildPlaza(towns = 2) {
  const W = 50, H = 38;
  const m = blank('plaza', W, H, T.grass);
  const r = rng(909090);
  /* 一大片石板，圆角 */
  for (let y = 6; y <= 31; y++) { const e = Math.min(y - 6, 31 - y); const inset = e === 0 ? 4 : e === 1 ? 2 : e === 2 ? 1 : 0; m.rect(5 + inset, y, 44 - inset, y, T.paving); }
  m.reserve(3, 3, 46, 33);
  /* 交易行大厅在北边正中 */
  m.prop('market_hall', 25, 11.4, { kind: 'market' });
  m.spots.push({ kind: 'market', x: px(25), y: px(11.9), r: 26 });
  m.prop('plaza_statue', 25, 21.6); m.prop('bench', 21, 22); m.prop('bench', 29, 22);
  for (const [x, y] of [[8, 9], [42, 9], [8, 29.4], [42, 29.4], [17.5, 30], [32.5, 30]]) m.prop('lamp', x, y);
  /* 12 个摊位：大道两边各两排，每排 3 个 */
  m.stalls = [];
  const cols = [9.5, 14.5, 19.5, 30.5, 35.5, 40.5], rows = [18.2, 27];
  let slot = 0;
  for (const y of rows) for (const x of cols) {
    const st = { slot, x: px(x), y: px(y) }; m.stalls.push(st);
    m.spots.push({ kind: 'stall', slot, x: st.x, y: st.y + 8, r: 18 });
    slot++;
  }
  m.prop('flag_line', 13, 13.6, { deco2: 1 }); m.prop('flag_line', 37, 13.6, { deco2: 1 });
  /* 电车：南边一条轨道，站台在正中 */
  m.rect(0, 34, W - 1, 35, T.dirt);
  for (let x = 0; x < W; x++) m.decals.push({ frame: 'tram_track', tx: x, ty: 35 });
  m.rect(22, 32, 28, 33, T.paving);
  m.prop('tram_stop', 28.6, 34, { kind: 'tram' }); m.spots.push({ kind: 'tram', x: px(28.6), y: px(34.3), r: 18 });
  m.tramAt = { x: px(24), y: px(36.2) };
  for (let x = 0; x < W; x++) m.walkOver[35 * W + x] = 0;
  /* 四周的树 */
  const trees = ['tree_oak_a', 'tree_oak_b', 'tree_pine'];
  for (let x = 0; x < W; x += 2) for (const y of [0, 2, H - 1]) if (r() < 0.8) m.prop(trees[(r() * 3) | 0], x + 0.5 + (r() - 0.5) * 0.6, y + 1 + (r() - 0.5) * 0.5);
  for (let y = 4; y < H - 4; y += 2) for (const x of [0, 2, W - 1, W - 3]) if (r() < 0.8) m.prop(trees[(r() * 3) | 0], x + 0.5, y + 0.9 + (r() - 0.5) * 0.5);
  for (let i = 0; i < 120; i++) { const x = (r() * W) | 0, y = (r() * H) | 0; if (m.at(x, y) === T.grass) m.prop('deco_flower_' + 'abc'[(r() * 3) | 0], x + r(), y + r(), { deco: 1 }); }
  /* 无人小店：西北角那片空石板。排在最后摆，不动前面随机数的顺序 */
  m.prop('lux_carpet', 13, 9.9, { flat: 1, nofoot: true }); m.prop('lux_shop', 13, 9.9, { kind: 'lux', foot: [62, 22] });
  m.prop('lux_rope', 11.35, 11.3, { foot: [18, 4] }); m.prop('lux_rope', 14.65, 11.3, { foot: [18, 4] });
  m.spots.push({ kind: 'lux', x: px(13), y: px(10.5), r: 20 });
  m.spawn = { x: px(25), y: px(32.6) };
  m.blockRows = [{ y0: px(35) - 2, y1: px(H) }]; /* 轨道以南不让走 */
  return openPlaza(m, towns);
}

/* ============================== 接缝：一张大地图，走过去不断 ==============================
   都是图生成完以后再改：拿掉口子上挡路、挡眼的边树，把路接到边上。拿掉的只有没人管的树和点缀；
   节点、地、房子、出生点、怪一个不碰。 */
const TREE_BOX = { tree_oak_a: [15, 46], tree_oak_b: [16, 46], tree_pine: [11, 46], tree_hard: [17, 54], tree_snow: [11, 46], ruin_pillar: [8, 31], mushroom_big: [10, 23] };
/* 把 [x0,x1)×[y0,y1) 这块（格）清干净：树冠伸进来 slack 像素以内不算 */
function clearBox(m, x0, y0, x1, y1, slack = 4) {
  const a = px(x0), b = px(y0), c = px(x1), d = px(y1);
  m.props = m.props.filter((p) => {
    if (p.node || p.kind || p.fence || p.fx || !/^(tree_|bush$|rock_|deco_|fern$|log_moss|mushroom_big|ruin_pillar)/.test(p.frame)) return true;
    if (p.deco) return !(p.x > a && p.x < c && p.y > b && p.y < d + 4);
    const [hw, h] = TREE_BOX[p.frame] || [9, 14];
    return !(p.x + hw > a + slack && p.x - hw < c - slack && p.y > b + slack && p.y - h < d - slack);
  });
}
/* 路口两边撒几朵花，像是有人打理过 */
function verge(m, r, x0, y0, x1, y1, n) {
  for (let i = 0; i < n; i++) { const x = x0 + r() * (x1 - x0), y = y0 + r() * (y1 - y0), t = m.at(Math.floor(x), Math.floor(y)); if (t === T.grass || t === T.forest) m.prop(r() < 0.55 ? 'deco_flower_' + 'abc'[(r() * 3) | 0] : 'deco_grass_' + 'ab'[(r() * 2) | 0], x, y, { deco: 1 }); }
}
/* 指路牌：木桩上钉一两块板子，箭头是画的，字是地名。way：'ud' 两块（上、下）| 'u' | 'd' | 'l' | 'r'；最后一个字母是板子长短 */
export function waySign(m, way, tx, ty, label) {
  const f = 'way_' + way + (label.some((s) => [...s].length > 3) ? '_l' : '_s');
  return m.prop(f, tx, ty, { kind: 'way', label, foot: [6, 4], alt: 'plot_sign' });
}
/* 边上除了门口，两棵树中间还空着的格子补一丛灌木（沙地上放石头）：过不去的地方看着就过不去。只补一侧，接着的两张图就都严了 */
function seal(m, r, side, lo, hi) {
  const across = side === 'w' || side === 'e', F = { bush: [16, 6], rock_a: [12, 6], rock_b: [12, 6], rock_snow: [12, 6] };
  for (let k = 0; k < (across ? m.h : m.w); k++) {
    if (k >= lo && k < hi) continue;
    const x = side === 'w' ? 0 : side === 'e' ? m.w - 1 : k, y = side === 'n' ? 0 : side === 's' ? m.h - 1 : k, t = m.at(x, y); if (t === T.water || t === T.dirt || t === T.paving) continue;
    const stuck = m.props.some((p) => { if (p.deco || p.flat || p.fx || p.kind === 'gate_wild') return false; const f = p.foot || F[p.frame] || (/^tree_/.test(p.frame) ? [8, 6] : null); return f && p.x + f[0] / 2 > px(x) + 3 && p.x - f[0] / 2 < px(x) + 13 && p.y > px(y) + 4 && p.y - f[1] < px(y) + 14; });
    if (!stuck) m.prop(t === T.sand ? 'rock_b' : r() < 0.86 ? 'bush' : 'rock_a', x + 0.5, y + 0.86, { border: 1, foot: [16, 11] });
  }
}
function openTown(m) {
  const x = ROAD_X, r = rng(20261224);
  clearBox(m, x, 0, x + 3, 15); clearBox(m, x, 52, x + 3, m.h);
  m.rect(x + 1, 0, x + 2, 14, T.dirt); m.rect(x + 1, 52, x + 2, m.h - 1, T.dirt);
  verge(m, r, x + 0.2, 0.5, x + 0.9, 14.6, 16); verge(m, r, x + 3.05, 0.5, x + 3.3, 14.6, 5);
  /* 第四项往后的工地（data/village.js）：地方都是空草地，把长在上面的树和花清走就行。随机的次序不动 */
  for (const [k, [tx, ty]] of Object.entries(SITE_AT)) { const s = SITES.find((q) => q.key === k); clearBox(m, s.x, s.y, s.x + s.w, s.y + s.h); m.projectSites[k] = { x: px(tx), y: px(ty) }; }
  return m;
}
function openPlaza(m, towns) {
  const x = 30, r = rng(20261225), W = m.w, H = m.h;
  clearBox(m, x, 0, x + 3, 6); clearBox(m, x, 32, x + 3, H);
  m.rect(x + 1, 0, x + 2, 5, T.paving); m.rect(x + 1, 32, x + 2, 33, T.paving); m.rect(x + 1, 36, x + 2, H - 1, T.dirt);
  clearBox(m, 0, 35, W, 35.9); m.props = m.props.filter((p) => !(p.x > px(x - 3.4) && p.x < px(x + 6.4) && p.y > px(35) && /^tree_/.test(p.frame)));   /* 树冠别盖住铁轨；道口两边敞开 */
  /* 过铁道的道口：轨道中间和两边铺上木板，两头各立一个叉形的道口牌；道口以外还是不让上轨道，用矮栅栏拦着 */
  m.prop('crossing', x + 2, 35 + 19 / TILE, { flat: 1, nofoot: true, alt: 'deco_pebble' });
  m.prop('rail_sign', x + 3.7, 33.9, { foot: [4, 3], alt: 'fence_post' }); m.prop('rail_sign', x - 0.5, 36.95, { foot: [4, 3], alt: 'fence_post' });
  for (const fx of [x - 2.7, x - 1.7, x + 3.5, x + 4.5, x + 5.5]) rail(m, fx, 36.85, fx === x - 2.7 || fx === x + 3.5, fx === x - 1.7 || fx === x + 5.5);
  m.blockRows = [{ y0: px(35) - 2, y1: px(H), x0: 0, x1: px(x) }, { y0: px(35) - 2, y1: px(H), x0: px(x + 3), x1: px(W) }];
  verge(m, r, x - 0.6, 0.6, x + 0.8, 5.6, 9); verge(m, r, x + 3.1, 0.6, x + 4.2, 5.6, 9);
  waySign(m, 'u', x + 4.1, 5.2, [townName('T1')]); if (towns > 1) waySign(m, 'd', x + 5.6, 33, [townName('T2')]);
  return m;
}
/* 两块地挨着、地面不一样的（草地和深林）：边上掺着长一点，不要一刀切 */
const ragged = (k, a, b) => a + (b - a) * (0.5 + 0.28 * Math.sin(k * 0.55 + 1) + 0.22 * Math.sin(k * 1.27 + 4));
function openWild(m) {
  const W = m.w, H = m.h;
  clearBox(m, 0, 21, 5, 25); clearBox(m, W - 5, 25, W, 29);
  /* 牌坊一道门只留一座（镇那边的“去野外”），这边换成指回去的路牌，不然并排两座 */
  m.props = m.props.filter((p) => p.frame !== 'gate_wild');
  waySign(m, 'l', 3.6, 21.5, ['小镇']);
  for (let y = 0; y < H; y++) for (let x = W - Math.round(ragged(y, 1, 6)); x < W; x++) if (m.at(x, y) === T.grass) m.set(x, y, T.forest);
  verge(m, rng(77009), 0.3, 20.6, 7, 25.4, 16); seal(m, rng(77010), 'w', 21, 25);
  return m;
}
function openWild2(m) {
  clearBox(m, 0, 18, 5, 22); clearBox(m, 48, 0, 53, 6.6);
  m.props = m.props.filter((p) => p.frame !== 'gate_wild2');
  waySign(m, 'l', 3.6, 18.5, ['野外']);
  /* 去雪山的小路上去就是两格宽，这边口子上也放宽 */
  for (let y = 0; y < 6; y++) if (m.at(51, y) === T.forest || m.at(51, y) === T.grass) m.set(51, y, T.dirt);
  verge(m, rng(220029), 0.3, 17.6, 6, 22.4, 12); seal(m, rng(220030), 'w', 18, 22);
  return m;
}
function openWild3(m) {
  const W = m.w, H = m.h;
  clearBox(m, 22, H - 5, 27, H);
  m.props = m.props.filter((p) => p.frame !== 'gate_wild3');
  waySign(m, 'd', 22.6, 36.6, ['深林']);
  for (let x = 0; x < W; x++) for (let y = H - Math.round(ragged(x, 1, 6)); y < H; y++) if (m.at(x, y) === T.grass || m.at(x, y) === T.snow) m.set(x, y, T.forest);
  verge(m, rng(330039), 21.6, 34, 27.4, 39.6, 14); seal(m, rng(330040), 's', 22, 27);
  return m;
}

/* ============================== 镇和镇之间的路 ==============================
   第 n 段路：两头对着大路口（40、41 列），中间弯一弯；东边是从镇里流出来的河，西边是密林。
   每一段长得不一样（弯法、有没有小溪和木桥、路边有什么），都由 n 定。
   towns 是现在有几个镇：第 n 个镇还没有，外头那一端就拦着“前面还在修路”。 */
export function buildRoad(n, towns) {
  const W = 68, H = roadLen(n), r = rng(550000 + n * 977), north = !!(n & 1), shut = n > towns, long = H > 20;
  const m = blank('road', W, H, T.grass);
  m.n = n; m.shut = shut;
  /* 上头、下头各是什么：地名和河的位置。镇的图都一样，所以河在镇北头总是 59、南头总是 56 */
  const inner = n <= 2 ? '广场' : townName('T' + (n - 2)), outer = townName('T' + n);
  const [cTop, cBot] = north ? [riverX(53), n <= 2 ? PLAZA_RIVER : riverX(0)] : [n <= 2 ? PLAZA_RIVER : riverX(53), riverX(0)];
  const ease = (t) => t * t * (3 - 2 * t), ph = r() * 6;
  const river = []; for (let y = 0; y < H; y++) { const t = (y + 0.5) / H; river.push(Math.round(cTop + (cBot - cTop) * ease(t) + Math.sin(t * Math.PI) * (long ? 1.6 : 0.6) * Math.sin(t * 9 + ph))); }
  for (let y = 0; y < H; y++) m.rect(river[y] - 3, y, river[y] + 3, y, T.sand);
  for (let y = 0; y < H; y++) m.rect(river[y] - 2, y, river[y] + 2, y, T.water);

  /* 大路：side 往哪边弯。长的有三种：0、2 弯出去过一座木桥，1 是 S 形 */
  const kind = long ? n % 3 : 3, side = n % 4 < 2 ? 1 : -1, amp = long ? (kind === 1 ? 3.4 : 5) : 2.4, pad = long ? 5 : 2;
  const roadAt = (y) => { const t = Math.max(0, Math.min(1, (y - pad) / (H - 1 - pad * 2))); return ROAD_X + 1 + Math.round(side * amp * (kind === 1 ? Math.sin(t * Math.PI * 2) : ease(Math.sin(t * Math.PI)))); };
  const by = (H >> 1) - 1;                                   /* 小溪的水在 by、by+1 两行 */
  const brook = long && kind !== 1;
  if (brook) {
    const bx = roadAt(by), x0 = 25, off = (x) => (Math.abs(x - bx - 0.5) < 4 ? 0 : Math.round(Math.sin((x - bx) * 0.42) * 1.2 * Math.min(1, (Math.abs(x - bx) - 3) / 3)));
    blob(m, x0, by + 1, 4.6, 3.6, T.sand, 0.1, ph); for (let x = x0; x < river[by] - 1; x++) for (let y = by - 1 + off(x); y <= by + 2 + off(x); y++) if (m.at(x, y) !== T.water) m.set(x, y, T.sand);
    blob(m, x0, by + 1, 3.5, 2.5, T.water, 0.1, ph); for (let x = x0; x < river[by] - 1; x++) m.rect(x, by + off(x), x, by + 1 + off(x), T.water);
    m.pond = [x0, by + 1];
  }
  for (let y = 0; y < H; y++) for (const yy of [y, y + 1]) { if (yy >= H) continue; const a = roadAt(y); for (const x of [a, a + 1]) if (m.at(x, yy) !== T.water) m.set(x, yy, T.dirt); m.reserve(a - 1, yy, a + 2, yy); }
  if (brook) { const a = roadAt(by); for (let y = by - 1; y <= by + 2; y++) for (const x of [a, a + 1]) m.walkOver[y * W + x] = 1; m.prop('footbridge', a + 1, by + 3.1, { flat: 1, nofoot: true, alt: 'deco_pebble' }); m.reserve(a - 2, by - 2, a + 3, by + 3); }

  /* 去河边的小岔路，尽头一个小码头：坐一坐、钓钓鱼 */
  const dy = long ? (kind === 1 ? (H >> 1) + 1 : north ? 6 : H - 8) : (H >> 1) + (north ? 1 : -1), dx = river[dy] - 3;
  for (let x = roadAt(dy) + 2; x <= dx; x++) { m.set(x, dy, T.dirt); m.reserve(x, dy - 1, x, dy + 1); }
  for (let x = dx + 1; x <= dx + 3; x++) { m.decals.push({ frame: x === dx + 3 ? 'dock_h_end' : 'dock_h_m', tx: x, ty: dy }); m.walkOver[dy * W + x] = 1; }
  m.reserve(dx - 6, dy - 3, dx + 2, dy + 2);
  m.prop('bench', dx - 4, dy - 0.5); m.prop('lamp', dx - 2, dy - 0.4); m.prop('barrel', dx - 1.4, dy + 1.8);
  m.prop('fishing_spot', dx + 4.2, dy + 1.6, { fx: 1 }); m.prop('fishing_spot', river[Math.min(H - 2, dy + 5)] + 0.5, Math.min(H - 2, dy + 5), { fx: 1 });
  m.prop('lilypad', river[3] + 1.4, 3.4, { fx: 1 }); m.prop('lilypad', river[H - 4] - 0.6, H - 3.6, { fx: 1 });
  m.fishZone = () => 'river';

  /* 修路的那一头：路铺到半截，栅栏拦着，后面是土堆和料 */
  if (shut) {
    const end = north ? 0 : H - 1, on = (k) => (north ? end + k : end - k);
    for (let k = 0; k < 2; k++) for (const x of [ROAD_X, ROAD_X + 1, ROAD_X + 2]) m.set(x, on(k), T.grass);
    m.set(ROAD_X + 1, on(2), T.grass);
    const y = north ? 5.6 : H - 4.7;
    m.prop('barricade', ROAD_X + 2, y, { kind: 'barricade', label: ['前面还在修路'], foot: [62, 6], alt: 'fence_h' });
    m.prop('dirt_pile', ROAD_X + 1.4, north ? 3.4 : H - 3, { foot: [22, 6], alt: 'rock_a' }); m.prop('crate', ROAD_X + 3.1, north ? 3.6 : H - 3.1);
    m.reserve(ROAD_X - 1, Math.min(on(0), on(5)), ROAD_X + 4, Math.max(on(0), on(5)));
  }

  /* 密林：西边一大片、东岸一条、上下两头各一排，中间围出一块草地。
     林子里的树两格一棵，脚下的范围给到两格宽，走不进去；林子边弯弯曲曲的 */
  const wave = (k, s) => Math.sin(k * 0.37 + ph + s) * 0.6 + Math.sin(k * 0.83 + ph * 2 + s) * 0.4;
  const west = (y) => (brook && Math.abs(y - by - 1) < 5 ? 18 : 24) + wave(y, 0) * 2.6;
  const lip = (x, top) => { const near = Math.abs(x - ROAD_X - 2), shutHere = shut && top === north; if (shutHere && near < 9) return 5.2; return 2 + Math.max(0, Math.min(2, (32 - x) / 5)) + (wave(x, top ? 2 : 5) > 0.45 ? 1 : 0); };
  const gapAt = (y, top) => !(shut && top === north);
  const wood = (x, y) => x < west(y) || x > river[Math.max(0, Math.min(H - 1, Math.round(y)))] + 3.4 || y < lip(x, true) || y >= H - lip(x, false) + (shut && !north ? 0 : 0.6);
  const oak = ['tree_oak_a', 'tree_oak_b'], mix = kind === 1 ? ['tree_pine', 'tree_pine', ...oak] : kind === 2 ? ['tree_oak_b', 'tree_pine', ...oak] : [...oak, 'tree_oak_a', 'tree_pine'];
  const wet = (x0, y0, x1, y1) => { for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) { const t = m.at(x, y); if (t === T.water || t === T.sand) return true; } return false; };
  const taken = m.occ.slice();   /* 树挨着树没关系，只避开路、码头、牌子 */
  for (let cy = 0; cy * 2 < H; cy++) for (let x = (cy & 1) - 1; x < W; x += 2) {
    const y = cy * 2 + 1, jx = (r() - 0.5) * 0.7, jy = (r() - 0.5) * 0.4, f = mix[(r() * mix.length) | 0], skip = r();
    if (x < 0 || !wood(x + 0.5, y)) continue;
    const top = y < H / 2, fx = x + 1 + jx, fy = Math.min(H - 0.1, y + 0.8 + jy);
    if (gapAt(y, top) ? Math.abs(fx - ROAD_X - 1.6) < 2.6 && (y < 6 || y > H - 5) : (Math.abs(fx - ROAD_X - 2) < 2.7 && (north ? y > 2 : y < H - 2))) continue;
    if (wet(Math.floor(fx - 0.6), Math.floor(fy - 0.5), Math.floor(fx + 0.6), Math.floor(fy)) || (taken[Math.floor(fy) * W + Math.floor(fx)] && !(shut && (north ? y < 3 : y > H - 3)))) continue;
    /* 林子外沿偶尔换成一丛灌木，看着松一点 */
    const edge = x > west(y) - 2.5 && x < 30 && y > 4 && y < H - 4;
    if (edge && skip < 0.22) { m.prop('bush', fx, fy, { foot: [30, 14] }); m.reserve(x, y - 1, x + 1, y); continue; }
    m.prop(f, fx, fy, { border: 1, foot: [34, 30] }); m.reserve(x - 1, y - 2, x + 2, y + 1);
  }
  for (const e of ['n', 's']) seal(m, r, e, ROAD_X, shut && (e === 'n') === north ? ROAD_X : ROAD_X + 3);
  /* 林子深处地面暗下去，和外头的老林子接上 */
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (m.at(x, y) === T.grass && x < west(y) - 5 - wave(y, 9) * 2 && Math.min(y, H - 1 - y) > 1.6 + wave(x, 3) * 1.4 + Math.max(0, x - west(y) + 9) * 0.4) m.set(x, y, T.forest);

  /* 路灯、指路牌 */
  const sx = (y, k) => (k > 0 ? roadAt(y) + 3 : roadAt(y) - 1);
  const lampY = long ? [8, brook ? by - 2 : (H >> 1) - 2, H - (shut && !north ? 10 : 6)] : [H >> 1];
  lampY.forEach((y, i) => { const k = i & 1 ? 1 : -1; if (brook && i === 1) m.prop('lamp', roadAt(by) + 2.8, by - 1.3); else m.prop('lamp', sx(y, k) + (k > 0 ? 0.4 : -0.1), y + 0.4); m.reserve(sx(y, k) - 1, y - 1, sx(y, k) + 1, y); });
  const names = north ? [outer, inner] : [inner, outer];
  const post = (y) => { const x = roadAt(y) + 4; m.reserve(x - 1, y - 2, x + 2, y); if (shut) waySign(m, north ? 'd' : 'u', x, y + 0.6, [inner]); else waySign(m, 'ud', x, y + 0.6, names); };
  if (long) { post(5 + (shut && north ? 3 : 0)); post(H - 5 - (shut && !north ? 3 : 0)); } else post(north !== shut ? 4 : H - 4);

  /* 路边的景：每段不一样 */
  const put = (f, x, y, o) => { m.prop(f, x, y, o); m.reserve(Math.floor(x) - 1, Math.floor(y) - 1, Math.floor(x) + 1, Math.floor(y)); };
  const free = (x, y) => m.free(x, y) && m.at(x, y) === T.grass;
  if (m.pond) { const [x, y] = m.pond; put('bench', x + 6, y - 3.2); put('reeds', x - 3.2, y + 2.6); put('reeds', x + 3.4, y + 3); put('reeds', x + 2.6, y - 1.7); m.prop('lilypad', x - 1.2, y + 0.4, { fx: 1 }); m.prop('lilypad', x + 1.2, y + 1.3, { fx: 1 }); m.prop('fishing_spot', x + 0.2, y + 0.8, { fx: 1 }); }
  if (kind === 1) { const x = 31, y = side > 0 ? 9 : H - 8; blob(m, x, y - 0.5, 3.4, 2.4, T.paving, 0.25, ph); put('ruin_pillar', x - 2.4, y - 1); put('ruin_pillar', x + 2.2, y - 1.4); put('ruin_pillar', x + 2.7, y + 1.4); put('log_moss', x - 1.6, y + 1.8); put('mushroom_big', x + 0.2, y - 1.8); m.reserve(x - 4, y - 4, x + 4, y + 2); }
  if (kind === 2) { const x = 30, y = H - 7; for (const [a, b] of [[-2, 0], [-1, -1.6], [1, -1.9], [2.2, -0.5], [1.4, 1.1], [-0.8, 1.3]]) put('mushroom_big', x + a, y + b); }
  if (kind === 0) { const x = 31, y = 7; put('scarecrow', x, y); for (let i = 0; i < 46; i++) { const a = r() * 7, d = Math.sqrt(r()); m.prop('deco_flower_' + 'abc'[Math.floor(a * 0.45) % 3], x + Math.cos(a) * d * 4.2, y + Math.sin(a) * d * 2.3, { deco: 1 }); } m.reserve(x - 3, y - 2, x + 3, y + 1); }
  if (!long) { const x = 31, y = H >> 1; put('log_moss', x, y + 1.6); put('bench', x + 1.4, y - 1); m.reserve(x - 2, y - 2, x + 3, y + 2); }
  for (const y of [2, 5, H - 6, H - 3, (H >> 1) + 5]) if (y > 1 && y < H - 1 && Math.abs(y - dy) > 2) m.prop('reeds', river[y] - 2.6 + r() * 0.3, y + 0.8);
  /* 草地：零星几棵树、几丛灌木、几块石头；花一片一片地开，不是到处撒匀 */
  for (let i = 0, trees = 0; i < 240; i++) {
    const x = 20 + ((r() * 34) | 0), y = 3 + ((r() * (H - 6)) | 0), k = r();
    if (!free(x, y) || !free(x - 1, y) || !free(x + 1, y) || !free(x, y - 1)) continue;
    if (k < 0.3 && trees < (long ? 9 : 4) && free(x, y - 2)) { put(mix[(r() * mix.length) | 0], x + 0.5, y + 0.9); m.reserve(x - 2, y - 2, x + 2, y + 1); trees++; }
    else if (k < 0.42) put('bush', x + 0.5, y + 0.9); else if (k < 0.48) put(r() < 0.5 ? 'rock_a' : 'rock_b', x + 0.5, y + 0.9);
  }
  for (let g = 0; g < (long ? 13 : 7); g++) {
    const cx = 26 + r() * 27, cy = 2 + r() * (H - 4), c = 'abc'[(r() * 3) | 0], c2 = 'abc'[(r() * 3) | 0];
    for (let i = 0; i < 13; i++) { const a = r() * 6.3, d = Math.sqrt(r()) * 2.6, x = cx + Math.cos(a) * d, y = cy + Math.sin(a) * d * 0.62; if (m.at(Math.floor(x), Math.floor(y)) === T.grass) m.prop('deco_flower_' + (r() < 0.75 ? c : c2), x, y, { deco: 1 }); }
  }
  for (let i = 0; i < H * 5; i++) { const x = 18 + r() * 38, y = 1 + r() * (H - 2); if (m.at(Math.floor(x), Math.floor(y)) === T.grass) m.prop(r() < 0.88 ? 'deco_grass_' + 'ab'[(r() * 2) | 0] : 'deco_pebble', x, y, { deco: 1 }); }
  m.spawn = { x: px(roadAt(H >> 1) + 1), y: px((H >> 1) + (brook ? 4 : 0)) + 8 };
  return m;
}

/* ============================== 房子里面 ============================== */
export const HOME_W = HOME.w, HOME_H = HOME.h;
export const HOME_ORIGIN = { x: 2, y: 3 };          /* 地板左上角在地图里的格子 */
/* 整间屋子是一张画（tools/zv-house-art/build.py 的 house_room）：墙、地板、壁炉都在里头，位置要对得上。
   下面一格一格铺的墙和地板垫在它底下，那张画没加载出来的时候还能看 */
export const HEARTH = { x: 240, y: 46 };            /* 炉火在哪儿 */
export function buildHome() {
  const O = HOME_ORIGIN, W = HOME_W + 4, H = HOME_H + 6;
  const m = blank('home', W, H, T.water);
  m.indoor = true; m.shell = 'house_room';
  for (let y = O.y; y < O.y + HOME_H; y++) for (let x = O.x; x < O.x + HOME_W; x++) { m.set(x, y, T.paving); m.decals.push({ frame: (x * 7 + y * 3) % 5 === 0 ? 'floor_wood_b' : 'floor_wood', tx: x, ty: y }); }
  for (let x = O.x; x < O.x + HOME_W; x++) for (let y = 0; y < O.y; y++) m.decals.push({ frame: y === 1 && HOME.win.includes(x - O.x) ? 'wall_in_window' : 'wall_in', tx: x, ty: y });
  /* 炉台伸到地板上一点，旁边一篮柴 */
  m.blockRows = [{ y0: px(O.y), y1: px(O.y) + 10, x0: 218, x1: 281 }];
  /* 门在下边正中：多一格门垫，踩上去就出门 */
  const dx = O.x + HOME.door.x, dy = O.y + HOME_H;
  /* 门厅：门垫左右各多一格地板，留言本立在右边那格、伞架在左边那格，不占能摆家具的地方 */
  for (const ex of [dx - 1, dx, dx + 1]) { m.set(ex, dy, T.paving); m.decals.push({ frame: 'floor_wood', tx: ex, ty: dy }); }
  m.decals.push({ frame: 'mat_door', tx: dx, ty: dy, over: 1 });
  m.exits.push({ to: 'town', x0: px(dx) + 2, y0: px(dy) + 9, x1: px(dx + 1) - 2, y1: px(dy + 1), dir: 'down', door: true });
  m.spots.push({ kind: 'guestbook', x: px(dx + 1) + 8, y: px(dy) + 8, r: 13 });
  m.prop('plot_sign', dx + 1.5, dy + 0.9, { kind: 'guestbook' });
  m.prop('stand', dx - 1 + 0.45, dy + 0.85, { kind: 'stand' });
  /* 宠物角：狗窝在最里头，前头是饭盆，左边是蛋窝。串门的只看得到狗窝和空盆（index.js） */
  const kx = O.x + HOME.keep.x, ky = O.y + HOME.keep.y;
  m.prop('kennel', kx + 2.9, ky + 1.7, { kind: 'kennel' });
  m.bowl = { x: px(kx) + 24, y: px(ky) + 41 };
  m.spots.push({ kind: 'bowl', x: m.bowl.x, y: m.bowl.y, r: 11 });
  m.nest = { x: px(kx) + 16, y: px(ky) + 15 };
  m.prop('nest', kx + 1, ky + 15 / 16, { kind: 'nest' });
  m.spots.push({ kind: 'nest', x: m.nest.x, y: m.nest.y + 2, r: 13 });
  m.spawn = { x: px(dx) + 8, y: px(dy) + 2 };
  return m;
}

/* 节点被采过（或者今天被别人采走了）以后换成哪一帧 */
Object.assign(NODE_EMPTY, { hardwood: 'tree_hard_stump', amber: 'rock_amber_empty', truffle: 'truffle_spot_empty', honey: 'beehive_empty', silk: 'bush_silk_empty', dye: 'flower_dye_empty', lingzhi: 'log_lingzhi_empty', goldwood: 'tree_gold_stump', lotus: 'lotus_snow_empty', pearl: 'clam_empty' });
