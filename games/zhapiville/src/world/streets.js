/* 往西长出来的街：和中心镇一样大的一块（68×54），三条横路和镇里的三条路直接接上。
   一块地还是 10×13（院子里地、栅栏、门、信箱、炉子的相对位置照中心镇的来），所以住到哪一户，存档里的地和家具都不用动。
   连排：两户背靠背，房子连成一栋、中间共用一条栅栏，左右对称：两家的炉子靠里、信箱在两头。门牌、门口、地还是各家各的。
   图上的房子还叫 house_a…（挡路、花环、彩灯都照旧），只是换上 house_a_l~k / house_a_r~k 这张皮（tools/zv-looks-art 的 duos）。 */
import { T, PLOT_W, PLOT_H, blank, rng, px, blob, rail, clearBox, verge } from './maps.js';
import { streetCount } from './atlas.js';
import { CENTER_HOMES, STREET_HOMES, streetLook } from '../data/homes.js';

const W = 68, H = 54;
/* 三种排法：one = 独门独院，duo = 两户连排（占 19 格宽）；up = 竖路 [列, 从第几行, 到第几行] */
const PLANS = {
  mix: { one: [[29, 2], [5, 20], [53, 20], [29, 37]], duo: [[5, 2], [44, 2], [5, 37], [44, 37]], up: [[26, 35, 49], [40, 35, 49]], green: 1 },
  one: { one: [2, 37, 20].flatMap((y) => [2, 14, 28, 42, 54].map((x) => [x, y])), duo: [], up: [[25, 17, 49], [39, 17, 49]] },
  duo: { one: [], duo: [2, 20, 37].flatMap((y) => [2, 24, 46].map((x) => [x, y])), up: [[21, 17, 49], [43, 17, 49]] },
};

/** 一块地。form：'' 单户，'l' 连排左边那户，'r' 右边那户 */
export function putPlot(m, slot, ox, oy, form, skin, tag) {
  const farm = { x: ox + 1, y: oy + 5, w: PLOT_W, h: PLOT_H }, dx = form === 'l' ? 8 : form === 'r' ? 2 : 5, box = form === 'r' ? 8.8 : 1.2, st = form === 'l' ? 4 : form === 'r' ? 6 : 8.5;
  m.rect(farm.x, farm.y, farm.x + PLOT_W - 1, farm.y + PLOT_H - 1, T.dirt);
  m.rect(ox + dx - 1, oy + 4, ox + dx, oy + 4, T.dirt); m.rect(ox + 4, oy + 11, ox + 5, oy + 12, T.dirt);
  m.reserve(ox - 1, oy - 1, ox + 10, oy + 12);
  const house = m.prop('house_' + skin, ox + dx, oy + 4, { kind: 'house', slot }); if (form) { house.tag = '_' + form + tag; house.side = form; }
  m.prop('stove', ox + st, oy + 4.1, { kind: 'stove', slot }); m.prop('mailbox', ox + box, oy + 4.2, { kind: 'mailbox', slot });
  for (let y = oy + 4; y <= oy + 10; y++) { if (form !== 'r') m.prop('fence_v', ox + 0.5, y + 1.25, { fence: 1 }); m.prop('fence_v', ox + 9.5, y + 1.25, { fence: 1 }); }
  for (let x = form === 'r' ? ox + 1 : ox; x <= ox + 9; x++) { if (x === ox + 4 || x === ox + 5) continue; rail(m, x + 0.5, oy + 11.75, (x === ox) || x === ox + 6, x === ox + 3 || (x === ox + 9 && form !== 'l')); }
  m.prop('plot_sign', ox + 3.4, oy + 12.7, { kind: 'sign', slot }); m.prop('nest', ox + 6.7, oy + 12.7, { kind: 'nest', slot });
  const plot = { slot, ox, oy, farm, form, nest: { x: px(ox + 6.7), y: px(oy + 12.7) }, door: { x: px(ox + dx), y: px(oy + 4) + 6 }, gate: { x: px(ox + 5), y: px(oy + 12) }, sign: { x: px(ox + 3.4), y: px(oy + 12.7) } };
  m.plots.push(plot);
  m.spots.push({ kind: 'door', slot, x: plot.door.x, y: plot.door.y, r: 12 }, { kind: 'stove', slot, x: px(ox + st), y: px(oy + 4.5), r: 13 }, { kind: 'mailbox', slot, x: px(ox + box), y: px(oy + 4.5), r: 11 },
    { kind: 'nest', slot, x: plot.nest.x, y: plot.nest.y + 2, r: 12 }, { kind: 'sign', slot, x: plot.sign.x, y: plot.sign.y + 4, r: 10 });
  return plot;
}

export function buildStreet(s, plan = 'mix') {
  const m = blank('street', W, H, T.grass), P = PLANS[plan], k = streetLook(s), tag = '~' + k, r = rng(0x5EED + s * 7919), open = streetCount() > s;
  m.s = s; m.tag = tag; m.look = k;
  const own = (f, x, y, foot, o) => m.prop(f + tag, x, y, Object.assign({ look: 1, foot }, o));
  const road = (x0, y0, x1, y1, t = T.dirt) => { m.rect(x0, y0, x1, y1, t); m.reserve(x0, y0, x1, y1); };
  const west = open ? 0 : 3;
  for (const y of [15, 33, 50]) road(west, y, W - 1, y + 1);
  for (const [x, a, b] of P.up) road(x, a, x + 1, b);
  /* 一排一排地排号：左上起，往右，再下一排 */
  const all = P.one.map(([x, y]) => [x, y, '']).concat(P.duo.flatMap(([x, y]) => [[x, y, 'l'], [x + 9, y, 'r']])).sort((a, b) => a[1] - b[1] || a[0] - b[0]);
  let c = s; all.forEach(([x, y, f], i) => { if (f !== 'r') c++; putPlot(m, CENTER_HOMES + (s - 1) * STREET_HOMES + i, x, y, f, 'abcde'[(c * 3 + (y > 30 ? 1 : 0)) % 5], tag); });

  if (P.green) green(m, r, own, road, tag); else brook(m, 48);
  /* 边上一圈树，空地上撒点树和花 */
  const trees = ['tree_oak_a', 'tree_oak_b', 'tree_pine', 'tree_oak_a'], put = (f, x, y) => { m.prop(f, x + 0.5, y + 0.9); m.reserve(x - 1, y - 1, x + 1, y); };
  for (let x = 0; x < W; x += 2) for (const y of [0, H - 2]) if (m.free(x, y) && r() < 0.9) put(trees[(r() * 4) | 0], x + (r() - 0.5) * 0.6, y + (r() - 0.3) * 0.8);
  if (!open) for (let y = 2; y < H - 2; y += 2) if (m.free(0, y)) put(trees[(r() * 4) | 0], 0.2, y + (r() - 0.5) * 0.6);
  for (let i = 0; i < 900; i++) {
    const x = 1 + ((r() * (W - 2)) | 0), y = 1 + ((r() * (H - 2)) | 0); if (!m.free(x, y) || !m.free(x - 1, y) || !m.free(x + 1, y) || !m.free(x, y - 1)) continue;
    const q = r();
    if (q < 0.2) put(trees[(r() * 4) | 0], x, y); else if (q < 0.24) put(r() < 0.5 ? 'rock_a' : 'rock_b', x, y); else if (q < 0.33) put('bush', x, y);
    else m.prop(q < 0.72 ? 'deco_flower_' + 'abc'[(r() * 3) | 0] : 'deco_grass_' + 'ab'[(r() * 2) | 0], x + r(), y + r(), { deco: 1 });
  }
  /* 路灯：每条横路隔一段一盏，立在路南边 */
  for (const [y, xs] of [[17, [3.5, 18, 32, 47, 61]], [35, [4, 18, 33, 48, 62]]]) for (const x of xs) { if (m.at(Math.floor(x), y) !== T.grass) continue; clearBox(m, x - 1, y - 1, x + 1, y + 1.2); m.prop('lamp', x, y + 0.75); }
  for (const y of [15, 33, 50]) { verge(m, r, 2, y - 0.6, W - 1, y - 0.1, 30); verge(m, r, 2, y + 2.1, W - 1, y + 2.6, 30); }
  for (const p of m.props) if (/^tree_oak/.test(p.frame) && r() < 0.5) { const x = p.x / 16 + (r() - 0.5) * 0.8, y = p.y / 16 + 0.35; if (m.at(Math.floor(x), Math.floor(y)) === T.grass) m.prop('litter_' + ((r() * 2) | 0) + tag, x, y, { deco: 1, look: 1, alt: 'deco_pebble' }); }
  m.spawn = { x: px(34), y: px(34) };
  return m;
}

/* 镇里那条小溪往西流过来的一截 */
function brook(m, x0) { for (let x = x0; x < W; x++) { m.set(x, 36, T.water); if (x > W - 3 || Math.sin(x * 0.6 + 1) < 0.7) m.set(x, 35, T.water); } m.reserve(x0 - 1, 35, W - 1, 36); }
/* 街心的公共草地（x 17..50，y 18..32）：正中一棵大树、一圈石板和长椅；东边一口塘，水从镇里那条小溪引过来；西边一片花 */
function green(m, r, own, road, tag) {
  for (let y = 20; y <= 30; y++) { const e = Math.min(y - 20, 30 - y), n = e === 0 ? 4 : e === 1 ? 2 : e === 2 ? 1 : 0; m.rect(27 + n, y, 40 - n, y, T.paving); m.reserve(26 + n, y, 41 - n, y); }
  for (let y = 23; y <= 26; y++) m.rect(31, y, 36, y, T.grass); m.rect(32, 22, 35, 22, T.grass); m.rect(32, 27, 35, 27, T.grass);
  road(33, 17, 34, 19, T.paving); road(33, 31, 34, 32, T.paving); road(20, 24, 26, 25); m.rect(17, 23, 20, 26, T.dirt); m.rect(18, 22, 19, 27, T.dirt); m.reserve(16, 21, 21, 28); road(41, 24, 42, 25);
  own('ring', 34, 26.4, null, { flat: 1, nofoot: true, alt: 'deco_pebble' }); own('giant', 34, 26, [22, 9], { alt: 'tree_oak_a' }); m.reserve(31, 21, 36, 27);
  for (const [x, y] of [[29.4, 23], [38.6, 23], [29.4, 29], [38.6, 29]]) m.prop('bench', x, y);
  for (const [x, y] of [[29, 20.9], [39, 20.9], [28.6, 31.3], [39.4, 31.3]]) m.prop('lamp', x, y);
  /* 塘和引水的渠 */
  blob(m, 46.3, 25.2, 5.1, 5, T.sand, 0.06, 1.3); blob(m, 46.3, 25.2, 4, 3.9, T.water, 0.08, 1.3); m.reserve(41, 19, 51, 31);
  for (let y = 28; y <= 36; y++) { m.set(46, y, T.water); m.set(47, y, T.water); }
  brook(m, 48); m.reserve(45, 31, W - 1, 36);
  const bridge = (x0, y0, x1, y1, f, x, y) => { for (let j = y0; j <= y1; j++) for (let i = x0; i <= x1; i++) { m.set(i, j, T.water); m.walkOver[j * W + i] = 1; } m.prop(f + tag, x, y, { flat: 1, nofoot: true, look: 1, alt: 'deco_pebble' }); };
  bridge(46, 33, 47, 34, 'bridge_ew2', 47, 35 + 3 / 16);
  m.prop('lilypad', 45, 24, { fx: 1 }); m.prop('lilypad', 47.6, 26.6, { fx: 1 }); m.prop('lilypad', 58.5, 36.8, { fx: 1 }); m.prop('fishing_spot', 46.6, 25.4, { fx: 1 }); m.prop('reeds', 49.6, 28.6); m.prop('reeds', 43.6, 22.4); m.prop('reeds', 48.8, 21.8); m.prop('bench', 43, 30.4); m.fishZone = () => 'pond';
  /* 花地 */
  own('giant', 19, 25.4, [22, 9], { alt: 'tree_oak_b' });
  for (const [x, y, n] of [[21.8, 21.4, 4], [21.8, 28.2, 4], [17, 30.6, 3]]) for (let i = 0; i < n; i++) for (let j = 0; j < 2; j++) { m.prop('flower_patch_' + ((i + j) & 1 ? 'a' : 'b'), x + i * 1.1, y + j * 0.95, { deco: 1 }); m.reserve(Math.floor(x + i * 1.1) - 1, Math.floor(y + j) - 1, Math.floor(x + i * 1.1) + 1, Math.floor(y + j)); }
  m.prop('bench', 22.6, 23.8); m.prop('bench', 22.6, 27.3);
}

/** 中心镇西边开口：三条横路接到街上。只动最西边那两列 */
export function openWest(m) {
  for (const y of [15, 33, 50]) { clearBox(m, 0, y, 3, y + 2); for (let j = y; j < y + 2; j++) for (let x = 0; x < 2; x++) m.set(x, j, T.dirt); }   /* 这张是抄来的，m.rect 还指着母版，只能一格一格 set */
  return m;
}
