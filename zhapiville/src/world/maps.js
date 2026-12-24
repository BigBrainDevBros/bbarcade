/* 两张地图：小城（town）和一级野外（wild）。全部用代码按固定种子生成，每次结果一样。
   坐标：格子坐标 (tx, ty)，一格 16 像素；物件的 x、y 是它锚点（脚底）在世界里的像素位置。 */
import { TILE } from '../engine/gfx.js';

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
/* 圆角的一块地形（比方角好看） */
function blob(m, cx, cy, rx, ry, t, wob, rnd) {
  for (let y = Math.floor(cy - ry - 2); y <= cy + ry + 2; y++) for (let x = Math.floor(cx - rx - 2); x <= cx + rx + 2; x++) {
    const a = Math.atan2(y - cy, x - cx);
    const k = 1 + (wob || 0) * (Math.sin(a * 3 + (rnd || 0)) * 0.5 + Math.sin(a * 5 + (rnd || 0) * 2) * 0.5);
    const dx = (x + 0.5 - cx) / (rx * k), dy = (y + 0.5 - cy) / (ry * k);
    if (dx * dx + dy * dy <= 1) m.set(x, y, t);
  }
}

/* ============================== 小城 ============================== */
export function buildTown() {
  const W = 68, H = 54;
  const m = blank('town', W, H, T.grass);
  const r = rng(20261220);

  /* ---- 河：在东边，从北流到南，下游鼓成一个池塘 ---- */
  const riverX = (y) => 58 + Math.round(Math.sin(y * 0.21) * 1.2 + Math.sin(y * 0.09 + 1) * 0.8);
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
    for (let x = ox; x <= ox + 9; x++) { if (x === ox + 4 || x === ox + 5) continue; m.prop('fence_h', x + 0.5, oy + 11.75, { fence: 1 }); }
    m.prop('plot_sign', ox + 3.4, oy + 12.7, { kind: 'sign', slot });
    m.prop('nest', ox + 6.7, oy + 12.7, { kind: 'nest', slot });              /* 门右边的窝：里头有颗蛋 */
    const plot = { slot, ox, oy, farm, nest: { x: px(ox + 6.7), y: px(oy + 12.7) }, door: { x: px(ox + 5), y: px(oy + 4) + 6 }, gate: { x: px(ox + 5), y: px(oy + 12) }, sign: { x: px(ox + 3.4), y: px(oy + 12.7) } };
    m.plots.push(plot);
    m.spots.push({ kind: 'door', slot, x: plot.door.x, y: plot.door.y, r: 12 });
    m.spots.push({ kind: 'stove', slot, x: px(ox + 8.5), y: px(oy + 4.5), r: 13 });
    m.spots.push({ kind: 'mailbox', slot, x: px(ox + 1.2), y: px(oy + 4.5), r: 11 }); /* 自家信箱：镇长的信 */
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
  return m;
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
  return m;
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
  return m;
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
  return m;
}

/* ============================== 全服广场 ============================== */
export const STALLS = 12;
export function buildPlaza() {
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
  m.spawn = { x: px(25), y: px(32.6) };
  m.blockRows = [{ y0: px(35) - 2, y1: px(H) }]; /* 轨道以南不让走 */
  return m;
}

/* ============================== 房子里面 ============================== */
export const HOME_W = 9, HOME_H = 6;
export const HOME_ORIGIN = { x: 1, y: 2 };          /* 地板左上角在地图里的格子 */
export function buildHome() {
  const W = HOME_W + 2, H = HOME_H + 4;
  const m = blank('home', W, H, T.water);
  m.indoor = true;
  for (let y = HOME_ORIGIN.y; y < HOME_ORIGIN.y + HOME_H; y++) for (let x = HOME_ORIGIN.x; x < HOME_ORIGIN.x + HOME_W; x++) { m.set(x, y, T.paving); m.decals.push({ frame: (x * 7 + y * 3) % 5 === 0 ? 'floor_wood_b' : 'floor_wood', tx: x, ty: y }); }
  for (let x = HOME_ORIGIN.x; x < HOME_ORIGIN.x + HOME_W; x++) { m.decals.push({ frame: 'wall_in', tx: x, ty: 0 }); m.decals.push({ frame: x === 3 || x === 7 ? 'wall_in_window' : 'wall_in', tx: x, ty: 1 }); }
  /* 门在下边正中：多一格门垫，踩上去就出门 */
  const dx = HOME_ORIGIN.x + 4, dy = HOME_ORIGIN.y + HOME_H;
  /* 门厅：门垫左右各多一格地板，留言本立在右边那格，不占能摆家具的地方 */
  for (const ex of [dx - 1, dx + 1]) { m.set(ex, dy, T.paving); m.decals.push({ frame: 'floor_wood', tx: ex, ty: dy }); }
  m.set(dx, dy, T.paving); m.decals.push({ frame: 'floor_wood', tx: dx, ty: dy }); m.decals.push({ frame: 'mat_door', tx: dx, ty: dy });
  m.exits.push({ to: 'town', x0: px(dx) + 2, y0: px(dy) + 9, x1: px(dx + 1) - 2, y1: px(dy + 1), dir: 'down', door: true });
  m.spots.push({ kind: 'guestbook', x: px(dx + 1) + 8, y: px(dy) + 8, r: 13 });
  m.prop('plot_sign', dx + 1.5, dy + 0.9, { kind: 'guestbook' });
  m.spawn = { x: px(dx) + 8, y: px(dy) + 2 };
  return m;
}

/* 节点被采过（或者今天被别人采走了）以后换成哪一帧 */
Object.assign(NODE_EMPTY, { hardwood: 'tree_hard_stump', amber: 'rock_amber_empty', truffle: 'truffle_spot_empty', honey: 'beehive_empty', silk: 'bush_silk_empty', dye: 'flower_dye_empty', lingzhi: 'log_lingzhi_empty', goldwood: 'tree_gold_stump', lotus: 'lotus_snow_empty', pearl: 'clam_empty' });
