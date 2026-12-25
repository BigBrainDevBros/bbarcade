/* 小镇管理里那张大图：中心镇在最东边，街一条一条往西排，一格 = 2 个美术像素。
   地、路、水、树、谁家在哪儿都是从真的地图里抄来的（buildTown、buildStreet），街上什么样，图上就什么样；这里只管画小。
   画成一张普通的图，点哪儿归 townhall.js 上面铺的按钮管：hits() 告诉它每样东西在图上的哪一块。 */
import { buildTown, T } from '../world/maps.js';
import { buildStreet, openWest } from '../world/streets.js';
import { LOOKS } from '../data/looks.js';
import { DISTRICTS, KINDS } from '../data/districts.js';
import { layoutOf, streetLookOf, slotsOf, STREET_MAX } from '../data/homes.js';
import { SPOTS, decorAt } from '../data/townplan.js';

export const CELL = 2, BW = 136, BH = 108, EDGE = 16;          // 一格几个像素、一块多大、两头的林子多宽（两块加两头正好一整屏）
const INK = '#2B2228';
const FENCE = { wood: '#7E5131', picket: '#FFF8E6', hedge: '#3E8948', stone: '#A79C90', bamboo: '#8FA04A', iron: '#38425A' };
const hash = (x, y) => { let n = (x * 374761393 + y * 668265263) | 0; n = Math.imul(n ^ (n >>> 13), 1274126177); return ((n ^ (n >>> 16)) >>> 0) / 4294967296; };
const rgb = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
const mix = (a, b, k) => a.map((v, i) => Math.round(v + (b[i] - v) * k));
const canvas = (w, h) => { const c = document.createElement('canvas'); c.width = w; c.height = h; const g = c.getContext('2d'); g.imageSmoothingEnabled = false; return [c, g]; };

const maps = new Map();
/** 第 s 条街那张真地图（0 = 中心镇）。只看不改 */
export function mapOf(s, layout) { const k = s + layout; if (!maps.has(k)) maps.set(k, s < 1 ? openWest(buildTown()) : buildStreet(s, layout)); return maps.get(k); }

/* 地皮：每种地一个底色，零星几点深浅；岸边、路边压一条深色，看得出高低 */
function ground(m, look, out) {
  const im = new ImageData(BW, BH), d = im.data, G = LOOKS[look].ground, c = {}, dark = rgb(INK), white = [255, 255, 255];
  for (const [n, t] of Object.entries({ water: T.water, sand: T.sand, dirt: T.dirt, grass: T.grass, forest: T.forest, paving: T.paving })) c[t] = rgb(G[n]); c[T.snow] = [240, 246, 252];
  for (let y = 0; y < BH; y++) for (let x = 0; x < BW; x++) {
    const tx = x >> 1, ty = y >> 1, t = m.at(tx, ty), base = c[t] || c[T.grass], up = y % 2 === 0 && ty > 0 ? m.at(tx, ty - 1) : t, dn = y % 2 === 1 && ty < m.h - 1 ? m.at(tx, ty + 1) : t, h = hash(x + m.s * 977 | 0, y);
    let v = base;
    if (t === T.water) { v = up !== T.water ? mix(base, dark, .34) : h < .045 ? mix(base, white, .5) : (x + y * 3) % 17 < 3 ? mix(base, white, .14) : base; }
    else if (t === T.grass || t === T.forest) v = h < .07 ? mix(base, dark, .13) : h > .94 ? mix(base, white, .25) : base;
    else if (t === T.paving) v = (x + (ty % 2) * 2) % 4 === 0 || y % 4 === 3 ? mix(base, dark, .13) : mix(base, white, .1);
    else v = up !== t && (up === T.grass || up === T.forest) ? mix(base, dark, .2) : dn === T.water ? mix(base, dark, .3) : h < .05 ? mix(base, dark, .1) : base;
    if (t !== T.water && dn === T.water && t !== T.dirt) v = mix(base, dark, .24);
    const i = (y * BW + x) * 4; d[i] = v[0]; d[i + 1] = v[1]; d[i + 2] = v[2]; d[i + 3] = 255;
  }
  out.putImageData(im, 0, 0);
}
/* 三种区：淡淡一层颜色，四角各一个直角记号。lit 是现在这一页说的那种，描一圈虚线 */
function zones(g, kind, lit) {
  for (const z of DISTRICTS[kind] || []) for (const [a, b, c, e] of z.rects) {
    const K = KINDS[z.kind], x = a * CELL, y = b * CELL, w = (c - a + 1) * CELL, h = (e - b + 1) * CELL, on = lit === z.kind;
    g.globalAlpha = on ? .34 : lit ? .08 : .2; g.fillStyle = K.color; g.fillRect(x, y, w, h);
    g.globalAlpha = on ? .95 : lit ? .25 : .6; g.fillStyle = K.ink;
    if (on) { for (let i = 0; i < w; i += 4) { g.fillRect(x + i, y, Math.min(2, w - i), 1); g.fillRect(x + i, y + h - 1, Math.min(2, w - i), 1); } for (let i = 0; i < h; i += 4) { g.fillRect(x, y + i, 1, Math.min(2, h - i)); g.fillRect(x + w - 1, y + i, 1, Math.min(2, h - i)); } }
    for (const [i, j, p, q] of [[0, 0, 1, 1], [w - 1, 0, -1, 1], [0, h - 1, 1, -1], [w - 1, h - 1, -1, -1]]) { g.fillRect(x + (p > 0 ? i : i - 3), y + j, 4, 1); g.fillRect(x + i, y + (q > 0 ? j : j - 3), 1, 4); }
    g.globalAlpha = 1;
  }
}
/** 公共地上一个位置的圆牌子，正中在这一块的哪儿 */
export const spotAt = (p) => [Math.round(p.x * CELL), Math.round(p.y * CELL) - 5];
const FLOWER = ['#FFFFFF', '#F7A8BE', '#FFDD63'], CROP = ['#6FB653', '#F0A04B', '#D9483B', '#FFDD63'];
const PLACES = { well: 'b_well', market_board: 'b_board', notice_board: 'b_board', station: 'b_station', seed_shop: 'b_seed', tram_stop: 'b_tram', bell: 'b_bell', bench: 'b_bench' }, NUDGE = { station: 3, seed_shop: -2 };       // 铺子画得比真的大一圈，往里挪一点，别压住方场四角

/**
 * 一块。o: { s, look, layout, plan, homes: Map(slot → 住户), me: 我家的 slot, lit: 'home'|'public'|null }
 * 先垫地，再从北往南一样一样摆，南边的压住北边的
 */
function block(S, o) {
  const [cv, g] = canvas(BW, BH), m = mapOf(o.s, o.layout), k = o.look, kind = o.s < 1 ? 'town' : o.layout, list = [];
  ground(m, k, g); zones(g, kind, o.lit);
  const add = (f, cx, by, extra) => { const r = S.frames[f]; if (r) list.push({ y: by, draw: () => S.draw(g, f, cx - r.w / 2, by - r.h + 1, extra) }); };
  for (const p of m.plots) {                                              // 院子：栅栏一圈、地里几垄
    const who = o.homes.get(p.slot), x = p.ox * CELL, y = p.oy * CELL, f = p.farm, w = p.form ? 19 : 20, x0 = p.form === 'r' ? x + 1 : x;
    g.fillStyle = FENCE[(who && who.yard && who.yard.fence) || 'wood']; g.globalAlpha = who ? 1 : .5; const top = y + 9, bot = y + 24, gate = x + 8;
    g.fillRect(x0, top, 1, bot - top + 1); g.fillRect(x0 + w - 1, top, 1, bot - top + 1); g.fillRect(x0, bot, gate - x0, 1); g.fillRect(gate + 4, bot, x0 + w - gate - 4, 1); if (who && who.yard && who.yard.shut) g.fillRect(gate, bot, 4, 1); g.globalAlpha = 1;
    const fx = f.x * CELL, fy = f.y * CELL; g.fillStyle = who ? '#9A6A44' : '#C9A878'; g.fillRect(fx, fy, f.w * CELL, f.h * CELL); g.fillStyle = who ? '#7E5131' : '#B8956A'; for (let j = 2; j < f.h * CELL; j += 3) g.fillRect(fx, fy + j, f.w * CELL, 1);
    if (who) for (let j = 0; j < 4; j++) for (let i = 0; i < 7; i++) { const n = hash(p.slot * 31 + i, j + 5); if (n < .62) { g.fillStyle = CROP[n < .4 ? 0 : 1 + ((p.slot + j) % 3)]; g.fillRect(fx + 1 + i * 2, fy + j * 3, 1, 2); } }
  }
  for (const p of m.props) {
    const x = p.x / 16 * CELL, y = p.y / 16 * CELL, f = p.frame;
    if (p.kind === 'house') { if (p.side === 'r') continue; const l = f.slice(-1); add((p.side ? 'd' : 'h') + k + l, p.side ? x + 3 : x, y + 2); }
    else if (/^tree_|^giant/.test(f)) add('t' + k + '_' + (f === 'tree_pine' ? 2 : f === 'tree_oak_b' ? 1 : 0), x, y + 1);
    else if (/^(deco_flower|flower_patch)/.test(f)) { g.fillStyle = FLOWER[(p.x | 0) % 3]; g.fillRect(Math.round(x), Math.round(y) - 1, 1, 1); }
    else if (f === 'wall_h') { list.push({ y, draw: () => { g.fillStyle = '#7E8A8C'; g.fillRect(Math.round(x) - 2, Math.round(y) - 1, 4, 1); g.fillStyle = '#E4E1D6'; g.fillRect(Math.round(x) - 2, Math.round(y) - 2, 4, 1); g.fillStyle = '#58A052'; g.fillRect(Math.round(x) - 2, Math.round(y) - 3, 4, 1); } }); }
    else if (f === 'wall_v') { g.fillStyle = '#C9C8BE'; g.fillRect(Math.round(x), Math.round(y) - 2, 1, 2); }
    else if (/^prail_/.test(f)) { g.fillStyle = '#2F6B52'; if (f === 'prail_h') g.fillRect(Math.round(x) - 1, Math.round(y) - 1, 2, 1); else g.fillRect(Math.round(x), Math.round(y) - 2, 1, 2); }
    else if (/^(bed_|planter_)/.test(f)) { const w = f[0] === 'b' ? 4 : 2, n = p.x | 0; g.fillStyle = f[0] === 'b' ? '#D5D2C6' : '#B4593F'; g.fillRect(Math.round(x) - w / 2, Math.round(y) - 1, w, 1); g.fillStyle = '#58A052'; g.fillRect(Math.round(x) - w / 2, Math.round(y) - 2, w, 1); g.fillStyle = FLOWER[n % 3]; g.fillRect(Math.round(x) - w / 2 + n % w, Math.round(y) - 2, 1, 1); }
    else if (/^bush/.test(f)) { g.fillStyle = '#48914A'; g.fillRect(Math.round(x) - 1, Math.round(y) - 1, 3, 2); }
    else if (/^bridge/.test(f)) add('b_bridge', x, y);
    else if (PLACES[f]) add(PLACES[f], x + (NUDGE[f] || 0), y + 1);
  }
  const hall = m.spots.find((p) => p.kind === 'hall'); if (hall) add('b_hall', hall.x / 16 * CELL, hall.y / 16 * CELL);
  if (o.s < 1 || o.layout === 'mix') for (const p of SPOTS) if (p.map === (o.s < 1 ? 'town' : 'street')) add('m_' + decorAt(o.plan, p.id), p.x * CELL, p.y * CELL + 1);
  const pins = o.lit === 'public' && (o.s < 1 || o.layout === 'mix') ? SPOTS.filter((p) => p.map === (o.s < 1 ? 'town' : 'street')) : [];
  list.sort((a, b) => a.y - b.y).forEach((e) => e.draw());
  for (const p of pins) { const f = 'm_' + decorAt(o.plan, p.id), r = S.frames[f], [x, y] = spotAt(p); S.draw(g, p.id === o.spot ? 'pad_on' : 'pad', x - 9, y - 9); S.draw(g, f, x - r.w / 2 + .5, y - r.h / 2 + .5); }
  for (const p of m.plots) { const x = p.ox * CELL + 10, y = p.oy * CELL + 21; if (p.slot === o.me && o.signs) S.draw(g, 'pin_me', x - 4, y - 10); else if (!o.homes.get(p.slot) && o.signs) S.draw(g, 'pin_free', x - 5, y - 10); }
  return cv;
}
/* 还没修的那一条：林子里圈出来一块，蓝图纸上画着路和房子的白线 */
function blueprint(S, g, x, o) {
  const m = mapOf(o.s, o.layout), k = o.look;
  woods(S, g, x, BW, k, 91 + o.s);
  g.fillStyle = INK; g.fillRect(x + 5, 5, BW - 10, BH - 10); g.fillStyle = '#3F78B8'; g.fillRect(x + 6, 6, BW - 12, BH - 12);
  g.fillStyle = '#5790CC'; for (let i = 12; i < BW - 12; i += 8) g.fillRect(x + i, 6, 1, BH - 12); for (let j = 12; j < BH - 8; j += 8) g.fillRect(x + 6, j, BW - 12, 1);
  g.fillStyle = '#CFE6FA'; for (const y of [15, 33, 50]) for (let i = 8; i < BW - 8; i += 4) { g.fillRect(x + i, y * CELL, 2, 1); g.fillRect(x + i, y * CELL + 4, 2, 1); }
  const box = (a, b, w, h) => { g.fillRect(a, b, w, 1); g.fillRect(a, b + h - 1, w, 1); g.fillRect(a, b, 1, h); g.fillRect(a + w - 1, b, 1, h); };
  g.fillStyle = '#FFFFFF';
  for (const p of m.plots) if (p.form !== 'r') {
    const X = x + p.ox * CELL + (p.form ? 8 : 3), Y = p.oy * CELL + 5, w = p.form ? 22 : 13; box(X, Y + 6, w, 8);
    for (let i = 0; i < 6; i++) { g.fillRect(X + i, Y + 5 - i, 1, 1); g.fillRect(X + w - 1 - i, Y + 5 - i, 1, 1); } g.fillRect(X + 5, Y, w - 10, 1); if (p.form) g.fillRect(X + (w >> 1), Y + 6, 1, 8);
  }
  if (o.layout === 'mix') { for (const [cx, r] of [[68, 7], [92, 6]]) for (let a = 0; a < 40; a++) g.fillRect(x + Math.round(cx + Math.cos(a / 40 * 6.283) * r), Math.round(50 + Math.sin(a / 40 * 6.283) * r), 1, 1); }
}
function woods(S, g, x, w, k, seed) {
  const G = LOOKS[k].ground, f = rgb(G.forest); g.fillStyle = G.forest; g.fillRect(x, 0, w, BH);
  const d = mix(f, rgb(INK), .2); g.fillStyle = 'rgb(' + d + ')'; for (let i = 0; i < w * 4; i++) g.fillRect(x + ((hash(i, seed) * w) | 0), (hash(seed, i) * BH) | 0, 1, 1);
  g.save(); g.beginPath(); g.rect(x, 0, w, BH); g.clip();
  for (let y = 4, r = 0; y < BH + 12; y += 6, r++) for (let i = -1; i < w / 9 + 1; i++) { const n = hash(i + seed, r); S.draw(g, 't' + k + '_' + ((n * 3) | 0), x + i * 9 + (r % 2) * 4 + n * 2 - 3, y - 11 + n * 2); }
  g.restore();
}

/** 一共几块：中心镇 + 街 + 下一条（修满了就没有下一条） */
export const blocksOf = (streets) => streets + 1 + (streets < STREET_MAX ? 1 : 0);
export const widthOf = (streets) => blocksOf(streets) * BW + EDGE * 2;
/** 第 s 条街那一块的左边在哪儿 */
export const blockX = (streets, s) => EDGE + (blocksOf(streets) - 1 - s) * BW;

/** 画整张。o: { streets, plan, homes, me, lit, signs, spot } */
export function drawTown(cv, S, o) {
  const N = o.streets, W = widthOf(N); if (cv.width !== W) cv.width = W; if (cv.height !== BH) cv.height = BH; const g = cv.getContext('2d'); g.imageSmoothingEnabled = false;
  const last = N < STREET_MAX ? N + 1 : N, look = (s) => (s < 1 ? 0 : streetLookOf(o.plan, s));
  woods(S, g, 0, EDGE, look(last), 7); 
  for (let s = 0; s <= N; s++) g.drawImage(block(S, { s, look: look(s), layout: s < 1 ? 'mix' : layoutOf(o.plan, s), plan: o.plan, homes: o.homes, me: o.me, lit: o.lit, signs: o.signs, spot: o.spot }), blockX(N, s), 0);
  if (last > N) blueprint(S, g, blockX(N, last), { s: last, look: look(last), layout: layoutOf(o.plan, last) });
  woods(S, g, W - EDGE, EDGE, 0, 13);
}
/** 图上点得到的东西，单位是美术像素：[{ id, x, y, w, h, … }] */
export function hits(tab, { streets: N, plan }) {
  const out = [];
  if (tab === 'home') for (let s = 0; s <= N; s++) for (const p of mapOf(s, s < 1 ? 'mix' : layoutOf(plan, s)).plots) out.push({ id: 'h' + p.slot, slot: p.slot, x: blockX(N, s) + p.ox * CELL, y: Math.max(3, p.oy * CELL - 2), w: p.form ? 19 : 20, h: p.oy * CELL + 26 - Math.max(3, p.oy * CELL - 2) });
  if (tab === 'area') for (let s = 0; s <= Math.min(STREET_MAX, N + 1); s++) out.push({ id: 's' + s, s, x: blockX(N, s) + 2, y: 2, w: BW - 4, h: BH - 4 });
  if (tab === 'public') for (let s = 0; s <= N; s++) if (s < 1 || layoutOf(plan, s) === 'mix') for (const p of SPOTS) if (p.map === (s < 1 ? 'town' : 'street')) out.push({ id: 'p' + p.id + (s > 1 ? s : ''), spot: p.id, x: blockX(N, s) + spotAt(p)[0] - 9, y: spotAt(p)[1] - 9, w: 19, h: 19 });
  if (tab === 'grow' && N < STREET_MAX) out.push({ id: 'next', s: N + 1, x: blockX(N, N + 1) + 5, y: 5, w: BW - 10, h: BH - 10 });
  return out;
}
/** 这一户是哪张皮：house_b → 'b'；连着的也用同一个字母 */
export function skinOf(slot, s, layout) { const m = mapOf(s, layout), p = m.props.find((x) => x.kind === 'house' && x.slot === slot); return p ? { skin: p.frame.slice(-1), side: p.side || '' } : { skin: 'a', side: '' }; }
export const homesOn = (plan, s) => slotsOf(plan, s).length;
