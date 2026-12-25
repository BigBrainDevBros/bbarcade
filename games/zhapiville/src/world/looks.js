/* 每个镇长得不一样：地图照旧是同一份（maps.js 的 buildTown：房子、地、采集点、随机的次序一个都不动），生成完再给这个镇“变装”。
   变装只碰空地：先画一张保留区（reserved），房子和地、路、广场、工地、码头、桥头、牌坊都在里头；保留区里的格子能不能走、
   立着什么，和变装前逐格一样。唯一会压到路上的是小溪和水渠过路的地方：地面换成水，上头架一座桥，照样能走（walkOver）。
   新挖的水就是真的水：走不过去、能钓鱼，和大河一样算。

   换皮：这个镇里的树、灯、篱笆、屋顶用自己那一套画（帧名后头加 ~k，画在 assets/looks/<k>.png）。物件本身的名字不改，
   所以挡不挡路、哪棵能砍、门牌和彩灯挂哪儿都还按原来的算；图没取到就画原来那张。
   新立的东西带 look: 1，自己写明脚下多大（foot），不靠图集。

   摆法的随机按镇的号码另开一套，和地图生成的那套没有关系：同一个镇谁来看都一样，第 11 个镇样子轮回来、摆法不一样。
   这个文件是纯计算，Node 里也能跑（tests/zhapiville-eve-looks.mjs 逐镇逐格查）。 */
import { T } from './maps.js';
import { LOOKS, lookNo } from '../data/looks.js';
import { SIZE, townNo, townY, streetCount, townPlan, PLAZA_X } from './atlas.js';
import { streetLookOf } from '../data/homes.js';

const TILE = 16;
const rng = (seed) => { let a = seed >>> 0; return () => { a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; };
const cellHash = (x, y, s) => { let h = (Math.imul(x, 374761393) + Math.imul(y, 668265263) + Math.imul(s, 1442695041)) | 0; h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };

/* ============================== 颜色：地皮上乘多少 ============================== */
const KINDS = ['water', 'sand', 'dirt', 'grass', 'forest', 'snow', 'paving'], BASE = { water: '#8CCBEE', sand: '#E8D7B0', dirt: '#D8B98A', grass: '#7CC576', forest: '#4D9070', paving: '#DCD6CC' };
const rgb = (s) => [1, 3, 5].map((i) => parseInt(s.slice(i, i + 2), 16)), lin = (v) => (v <= 10.3 ? v / 255 / 12.92 : ((v / 255 + 0.055) / 1.055) ** 2.4);
/* TONE[第几种样子][哪种地面] = 线性空间里乘的三个数；雪地不变 */
const TONE = LOOKS.map((l) => KINDS.map((k) => { const a = l.ground[k] && rgb(BASE[k]), b = a && rgb(l.ground[k]); return a ? a.map((v, i) => lin(b[i]) / lin(v)) : [1, 1, 1]; }));
const ease = (t) => (t <= 0 ? 0 : t >= 1 ? 1 : t * t * (3 - 2 * t));
/** 大地图的这一点（格，可以是小数）离哪个镇近、那个镇的味道有多重：[第几个镇, 0..1]，没有是 [0, 0]。
    镇里是 1；路上往外十几格淡完；往东的野外还留六成，到雪山没有了 */
export function flavour(x, y, towns) { const f = near(x, y, towns); if (warm(x, y)) f[2] = 1; return f; }
/* 商业区的石板暖一点（中心镇的集市、南边的广场）：第三个数是 1 */
const warm = (x, y) => { const Y = townY(1); return (x > 15 && x < 41 && y > Y + 15 && y < Y + 34) || (x > PLAZA_X && x < PLAZA_X + SIZE.plaza[0] && y > 0 && y < SIZE.plaza[1] - 5); };
const WARM = ['#F0D3A6', '#DCD6CC'].map((s) => rgb(s).map(lin)).reduce((a, b) => a.map((v, i) => v / b[i]));
function near(x, y, towns) {
  const PITCH = SIZE.town[1] + 30, up = y < SIZE.plaza[1] / 2; let best = 0, w = 0;
  const base = up ? (townY(1) + SIZE.town[1] - y) / PITCH : (y - townY(2)) / PITCH, r = Math.max(0, Math.floor(base));
  for (const q of [r - 1, r, r + 1]) {
    if (q < 0) continue; const n = q * 2 + (up ? 1 : 2); if (n > towns) continue;
    const Y = townY(n), e = ease((x - 60) / 14), d = Math.max(Y - 7 * e - y, y - (Y + SIZE.town[1] - 4 * e), 0), v = ease(1 - d / 13) * (1 - 0.4 * ease((x - 68) / 26)) * (1 - ease((x - 124) / 30));
    if (v > w) { w = v; best = n; }
  }
  if (up && x < 0 && streetCount()) return streetFlavour(x, y, best, w);
  return [best, w];
}
/* 往西的街：每条街一种样子。换样子的那条线在街这一边（中心镇里头还是老样子），两边各淡几格 */
function streetFlavour(x, y, n, w) {
  const Wd = SIZE.street[0], s = Math.min(streetCount(), Math.max(1, Math.ceil(-x / Wd))), into = -x - (s - 1) * Wd, Y = townY(1), out = Math.max(0, -x - streetCount() * Wd), d = Math.max(Y - y, y - Y - SIZE.town[1], out, 0), v = ease(1 - d / 13);
  if (into < 4) { const e = 0.35 + 0.65 * ease(1 - into / 4); return s === 1 ? [n, w * e] : [streetLookOf(townPlan(), s - 1) + 1, v * e]; }
  return [streetLookOf(townPlan(), s) + 1, v * (0.35 + 0.65 * ease((into - 4) / 5))];
}
/** 这一点上某种地面乘多少（写进 out[at..at+2]） */
export function toneInto(out, at, f, terrain) {
  const t = f[1] > 0 ? TONE[lookNo(f[0])][terrain] : null;
  const h = f[2] && terrain === T.paving; for (let i = 0; i < 3; i++) out[at + i] = (t && !h ? 1 + (t[i] - 1) * f[1] : 1) * (h ? WARM[i] : 1);
}
/** 给一个 0..255 的颜色上这一点的色（小地图用） */
export function toned(c, f, terrain) {
  const h = f[2] && terrain === T.paving; if (!(f[1] > 0) && !h) return c; const t = f[1] > 0 ? TONE[lookNo(f[0])][terrain] : [1, 1, 1];
  return c.map((v, i) => { const l = Math.min(1, lin(v) * (h ? WARM[i] : 1 + (t[i] - 1) * f[1])); return Math.round(255 * (l <= 0.0031308 ? 12.92 * l : 1.055 * l ** (1 / 2.4) - 0.055)); });
}
/** 镇外的一棵树、一盏灯要不要穿这个镇的衣服：越远越少。返回 '~k' 或者 undefined */
export function tagAt(x, y, towns) { const f = flavour(x, y, towns); return f[1] > 0.05 && cellHash(Math.floor(x * 4), Math.floor(y * 4), 77) < f[1] ? '~' + lookNo(f[0]) : undefined; }

/* ============================== 保留区 ============================== */
/* 镇上的工地（盖好的、以后要盖的）占的格：x, y, 宽, 高 */
export const SITES = [[33, 21, 5, 5], [26, 24, 4, 3], [54, 38, 7, 6], [8, 17, 5, 3], [42, 17, 5, 3], [47, 17, 5, 3], [54, 30, 2, 6], [17, 35, 9, 2], [62, 18, 5, 6]];
/* 广场一带连着敲钟落星星的那片（16..39 × 19..34）、桥头和牌坊、去野外那个口的售票亭、码头、上下两条边、东边和野外接着的那两列 */
const HOLD = [[65, 12, 3, 4], [16, 19, 24, 16], [54, 13, 14, 5], [49, 38, 8, 6], [0, 0, 68, 2], [0, 52, 68, 2], [66, 0, 2, 54]];
/** 一格一个数：0 随便用；1 保留（原来什么样就还什么样）；2 原来就是水（还是水，能在水面上摆东西） */
export function reserved(m) {
  const k = new Uint8Array(m.w * m.h), box = (x, y, w, h) => { for (let j = Math.max(0, y); j < Math.min(m.h, y + h); j++) for (let i = Math.max(0, x); i < Math.min(m.w, x + w); i++) k[j * m.w + i] = 1; };
  for (let i = 0; i < k.length; i++) { const t = m.terrain[i]; if (t === T.dirt || t === T.paving || m.walkOver[i]) k[i] = 1; }
  for (const p of m.plots) box(p.ox, p.oy, 10, 13);
  for (const p of m.props) if (p.kind && !p.fx) box(Math.floor(p.x / TILE) - 1, Math.floor((p.y - 1) / TILE) - 1, 3, 3);
  for (const s of m.spots) box(Math.floor((s.x - s.r) / TILE), Math.floor((s.y - s.r) / TILE), Math.ceil(s.r / 8), Math.ceil(s.r / 8));
  for (let i = 0; i < k.length; i++) if (m.terrain[i] === T.water && !m.walkOver[i]) k[i] = 2;
  for (const r of HOLD.concat(SITES)) box(...r);          /* 工地占着的水面也不摆东西 */
  return k;
}

/* ============================== 摆东西的手 ============================== */
/* 立着的东西脚下多大（像素：宽、深）；和画图脚本里写的一样，写在这里是为了不等图也能算挡不挡路 */
const FOOT = { giant: [22, 9], fall: [46, 30], crag_0: [38, 14], crag_1: [28, 14], leafpile: [18, 6], woodpile: [30, 8], pagoda: [44, 14], slantern: [16, 7], basin: [28, 9], balus: [16, 6], hedge: [16, 7], pavilion: [46, 16], kiosk: [46, 16], swing: [30, 5], bed_0: [32, 8], bed_1: [32, 8], basket: [14, 6],
  spires: [46, 18], menhir_0: [14, 7], menhir_1: [10, 6], menhir_2: [26, 7], cairn: [16, 6], nesttree: [16, 8], hut: [46, 18], teahouse: [46, 18], spout: [40, 8], canefence: [16, 6], shoots: [18, 5], grotto: [46, 20], wheel: [30, 8], mooring: [8, 5], mill: [38, 14], chimes: [44, 5], reedbig_0: [22, 6], reedbig_1: [16, 6], bank_0: [15, 5], bank_1: [15, 5],
  ledge_0: [16, 12], ledge_1: [16, 12], ledge_l: [16, 12], ledge_r: [16, 12], tree_oak_a: [10, 6], tree_oak_b: [10, 6], tree_pine: [8, 6], rock_a: [12, 6], rock_b: [12, 6], bush: [12, 6] };
const TALL_ALT = { ledge_0: 'fence_h', ledge_1: 'fence_h', ledge_l: 'fence_h', ledge_r: 'fence_h', balus: 'fence_h', canefence: 'fence_h', hedge: 'bush', bed_0: 'bush', bed_1: 'bush', reedbig_0: 'reeds', reedbig_1: 'reeds', giant: 'tree_oak_a', slantern: 'lamp' };
const LOOSE = /^(tree_|bush$|rock_|reeds$|deco_)/;            /* 地图自己撒的、没有用处的点缀：给新东西让位 */

function kit(m, n) {
  const k = lookNo(n), tag = '~' + k, r = rng(0x51ED270B ^ Math.imul(n, 2654435761)), keep = reserved(m), W = m.w, busy = new Uint8Array(W * m.h);
  const at = (x, y) => (x < 0 || y < 0 || x >= W || y >= m.h ? 1 : keep[y * W + x]), used = (x, y) => busy[y * W + x];
  /* 点缀让位：脚下碰着这个方块（像素）的拿掉 */
  /* 按格子先分好堆，只翻附近几格；拿掉的先记着，全摆完一起去掉（sweep） */
  const pile = new Map(), gone = new Set();
  for (const p of m.props) if (!p.kind && !p.fence && !p.fx && LOOSE.test(p.frame)) { const q = Math.floor(p.y / TILE) * 1000 + Math.floor(p.x / TILE), l = pile.get(q); if (l) l.push(p); else pile.set(q, [p]); }
  const clear = (x0, y0, x1, y1) => { for (let j = Math.floor(y0 / TILE); j <= Math.floor((y1 + 6) / TILE); j++) for (let i = Math.floor((x0 - 6) / TILE); i <= Math.floor((x1 + 6) / TILE); i++) for (const p of pile.get(j * 1000 + i) || []) { const w = p.deco ? 3 : p.frame === 'reeds' ? 4 : 6, h = p.deco ? 3 : 6; if (p.x + w > x0 && p.x - w < x1 && p.y > y0 && p.y - h < y1) gone.add(p); } };
  const name = (f) => (/^(tree_|rock_|bush$|reeds$)/.test(f) ? f : f + tag);
  const D = {
    m, k, r, at, clear, sweep() { if (gone.size) m.props = m.props.filter((p) => !gone.has(p)); }, free: (x, y) => at(x, y) === 0 && !used(x, y),
    wet: (x, y) => m.at(x, y) === T.water,
    /** 挖一格水；不是空地就不挖 */
    water(x, y) { if (at(x, y) !== 0 || used(x, y)) return false; m.set(x, y, T.water); clear(x * TILE - 2, y * TILE - 2, x * TILE + 18, y * TILE + 18); return true; },
    pool(cx, cy, rx, ry, wob = 0.14) { const ph = r() * 6; for (let y = Math.floor(cy - ry - 1); y <= cy + ry + 1; y++) for (let x = Math.floor(cx - rx - 1); x <= cx + rx + 1; x++) { const a = Math.atan2(y + 0.5 - cy, x + 0.5 - cx), q = 1 + wob * Math.sin(a * 3 + ph); if (Math.hypot((x + 0.5 - cx) / rx, (y + 0.5 - cy) / ry) < q) D.water(x, y); } },
    land(x, y, t) { if (at(x, y) === 0 && m.at(x, y) !== T.water) m.set(x, y, t); },
    /** 水从路底下过：x0..x1 × y0..y1 都是路，换成水、架上桥，照样能走。way：人往哪个方向走 */
    ford(x0, y0, x1, y1, way) {
      for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) { const t = m.at(x, y); if (t !== T.dirt && t !== T.paving) throw new Error('这儿不是路：' + x + ',' + y); }
      for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) { m.set(x, y, T.water); m.walkOver[y * W + x] = 1; }
      const f = 'bridge_' + way + Math.max(2, way === 'ew' ? x1 - x0 + 1 : y1 - y0 + 1);
      m.props.push(way === 'ew' ? { frame: f + tag, x: (x0 + x1 + 1) * 8, y: (y1 + 1) * TILE + 3, flat: 1, nofoot: true, look: 1, alt: 'deco_pebble' } : { frame: f + tag, x: (x0 + x1 + 1) * 8, y: (y0 + y1 + 1) * 8 + 20, flat: 1, nofoot: true, look: 1, alt: 'deco_pebble' });
    },
    /** 立一样东西（tx, ty 是脚底正中，格）。脚下的格子得全是空地；wet：立在水里的也行 */
    stand(f, tx, ty, o = {}) {
      const w = FOOT[f] || [12, 6], x = Math.round(tx * TILE), y = Math.round(ty * TILE), x0 = x - w[0] / 2, x1 = x + w[0] / 2, y0 = y - w[1];
      for (let j = Math.floor(y0 / TILE); j <= Math.floor((y - 0.01) / TILE); j++) for (let i = Math.floor(x0 / TILE); i <= Math.floor((x1 - 0.01) / TILE); i++) { const a = at(i, j), sea = m.at(i, j) === T.water; if (a === 1 || (sea && !o.wet) || (!sea && o.wet === 2) || (used(i, j) && !o.share)) return null; }
      clear(x0 - 3, y0 - 3, x1 + 3, y + (o.front || 3)); const { wet, share, front, fx, ...rest } = o;
      if (!o.share) for (let j = Math.floor(y0 / TILE); j <= Math.floor((y - 0.01) / TILE); j++) for (let i = Math.floor(x0 / TILE); i <= Math.floor((x1 - 0.01) / TILE); i++) busy[j * W + i] = 1;
      const p = { frame: name(f), x, y, foot: w, look: 1, alt: TALL_ALT[f] || (/^tree_/.test(f) ? undefined : 'rock_a'), ...rest }; if (!p.alt) delete p.alt;
      if (fx) { p.fx = 1; p.up = 1; }
      m.props.push(p); return p;
    },
    /** 会动的、不挡路的小东西。up：立着的，和人一样按脚底分前后；over：再往前提多少像素 */
    fx(f, tx, ty, o) { const p = { frame: f + tag, x: Math.round(tx * TILE), y: Math.round(ty * TILE), fx: 1, look: 1, ...o }; m.props.push(p); return p; },
    flat(f, tx, ty, o) { const p = { frame: f + tag, x: Math.round(tx * TILE), y: Math.round(ty * TILE), flat: 1, nofoot: true, look: 1, alt: 'deco_pebble', ...o }; m.props.push(p); return p; },
    /** 一道坎：x0..x1 格，坎脚在 y（格）。两头收边；中间断开的地方也收 */
    ledge(x0, x1, y) { const row = Math.floor(y - 0.01), ok = (x) => x >= x0 && x <= x1 && D.free(x, row); const l = []; for (let x = x0; x <= x1; x++) l.push(ok(x)); for (let i = 0; i < l.length; i++) if (l[i]) D.stand(!l[i - 1] ? 'ledge_l' : !l[i + 1] ? 'ledge_r' : 'ledge_' + (i & 1), x0 + i + 0.5, y); },
    steps(x, y) { D.flat('steps', x, y); },
    /** 一排东西，隔 step 格一个 */
    row(f, x0, x1, step, y, o) { for (let x = x0; x <= x1 + 0.01; x += step) D.stand(Array.isArray(f) ? f[Math.floor(r() * f.length)] : f, x, y, o); },
    /** 在一块地方里撒：试 tries 次，挑得上空地的就立 */
    sow(list, x0, y0, x1, y1, tries, o) { for (let i = 0; i < tries; i++) { const f = list[Math.floor(r() * list.length)], x = x0 + r() * (x1 - x0), y = y0 + r() * (y1 - y0); D.stand(f, x, y, o); } },
    /** 水边长的：在这块地方里找挨着岸的水格 */
    shore(list, x0, y0, x1, y1, chance, o) { for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) if (at(x, y) !== 1 && m.at(x, y) === T.water && !m.walkOver[y * W + x] && (m.at(x - 1, y) > T.water || m.at(x + 1, y) > T.water || m.at(x, y - 1) > T.water) && r() < chance) D.stand(list[Math.floor(r() * list.length)], x + 0.5, y + 0.55 + r() * 0.3, { wet: 2, ...o }); },
    /** 水面上漂的 */
    float(list, x0, y0, x1, y1, chance, o) { for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) { const w = (i, j) => m.at(i, j) === T.water && !m.walkOver[j * W + i] && at(i, j) !== 1; if (w(x, y) && w(x + 1, y) && !used(x, y) && !used(x + 1, y) && r() < chance) { busy[y * W + x] = busy[y * W + x + 1] = 1; const f = list[Math.floor(r() * list.length)]; if (f === 'duck' || f === 'fishing') D.fx(f, x + 1, y + 0.8, o); else D.flat(f, x + 1, y + 1 - r() * 0.15, o); } } },
  };
  return D;
}
/* ============================== 十个镇 ============================== */
/* 镇里能用的空地：A 列 x13–15（北排第一、二家中间）、B 列 x26–28（第二、三家中间，正对广场北口）、南边的 D 列 x26–28 y37–49，
   北路南边一条 y17–18，中路南边一条 y35–36，西竖路旁边的 x13，河两岸。 */
const GB = [27.5, 13.6], BANK = [62, 1, 65, 52];
/* 从大河引一条水出来：过码头那条路、东竖路，顺着中路南边往西，到 D 列往南拐，汇成一个塘 */
function canal(D, wide = false) {
  for (let x = 54; x >= 26; x--) { if (x === 53 || x === 40) continue; if (x === 52 || x === 41) continue; const bend = !wide && Math.sin(x * 0.55) > 0.55; D.water(x, 36); if (!bend) D.water(x, 35); }
  D.ford(52, 35, 53, 36, 'ns'); D.ford(40, 35, 41, 36, 'ns');
}
function west(D, wide = false) { for (let x = 0; x <= 13; x++) { D.water(x, 36); if (wide || x < 2 || Math.sin(x * 0.6 + 1) < 0.7) D.water(x, 35); } }
/* 贴着西竖路往南的一条小水沟：从北路底下、中路底下穿过去 */
function runnel(D) { D.ford(13, 15, 13, 16, 'ew'); for (let y = 17; y <= 32; y++) D.water(13, y); D.ford(13, 33, 13, 34, 'ew'); }
const TOWNS = [
  function willow(D) {
    /* 泉眼在北边，弯弯地下来，过两座小桥，往西流进湖里；另一头从大河引过来 */
    for (let y = 3, c = 14; y <= 14; y++) { const to = y > 11 ? 13 : 14 + Math.round(Math.sin(y * 0.75) * 0.8); for (let x = Math.min(c, to); x <= Math.max(c, to); x++) D.water(x, y); c = to; if (y < 6) { D.water(14, y); D.water(15, y); } }
    runnel(D); west(D); canal(D);
    for (let y = 37; y <= 49; y++) { const c = 27 + Math.round(Math.sin(y * 0.8)); if (y < 41) D.water(c, y); } D.pool(27.5, 44, 1.75, 4);
    D.stand('giant', ...GB); D.stand('tree_oak_a', 27.4, 6.4); D.stand('tree_oak_b', 26.9, 3.6); D.stand('bank_0', 13.6, 2.9);
    D.stand('tree_oak_a', 3.5, 18.8); D.stand('tree_oak_b', 6.4, 18.6); D.row('tree_oak_a', 18.6, 25, 5, 18.7); D.row('tree_oak_b', 31.4, 39, 5, 18.7);
    D.pool(64.2, 31, 2.1, 4.5); D.pool(64, 48, 1.8, 2.2);
    D.sow(['tree_oak_a', 'tree_oak_b', 'tree_oak_a', 'bush'], 62, 3, 66, 52, 26); D.sow(['tree_oak_a', 'bush'], 52.4, 3, 55.6, 12, 5); D.sow(['tree_oak_b', 'bush'], 52.4, 19, 54, 29, 3);
    D.flat('rowboat', 58, 26.4); D.float(['lotus_0', 'lotus_1', 'duck'], 0, 3, 51, 49, 0.17); D.float(['lotus_0', 'lotus_1', 'duck'], 53, 3, 65, 49, 0.09); D.shore(['reedbig_1', 'bank_0', 'bank_1', 'reedbig_0'], 0, 3, 65, 51, 0.13);
    D.flat('wash', 27.6, 48.6);
  },
  function maple(D) {
    D.stand('fall', ...GB, { fx: 1 }); D.stand('giant', 14.4, 9.4, { front: 20 }); D.flat('ring', 14.4, 9.9); D.stand('crag_1', 14.6, 4.2); D.stand('leafpile', 13.8, 12.8); D.stand('crag_0', 27.4, 4.6);
    D.ledge(2, 7, 18.9); D.ledge(16, 25, 18.9); D.ledge(30, 39, 18.9); D.steps(15, 19); D.steps(27, 19); D.steps(29, 19); D.steps(41, 19);
    D.ledge(2, 13, 36.9); D.ledge(26, 39, 36.9); D.ledge(42, 51, 36.9); D.steps(15, 37); D.steps(41, 37); D.steps(53, 37);
    D.stand('crag_0', 27.5, 41.4); D.stand('tree_oak_a', 27.4, 45); D.stand('woodpile', 27.3, 48.4); D.stand('leafpile', 26.8, 46.6);
    D.row(['tree_oak_a', 'tree_oak_b', 'tree_pine'], 3, 7, 2.1, 17.6, { share: 1 }); D.row(['tree_oak_b', 'tree_oak_a'], 17.6, 25, 2.9, 17.6, { share: 1 }); D.row(['tree_oak_a', 'tree_pine'], 31, 39, 2.9, 17.6, { share: 1 });
    for (const [f, x, y] of [['crag_0', 64, 7.5], ['crag_1', 65, 28.5], ['crag_0', 63.8, 36], ['crag_1', 65, 46], ['crag_1', 53.6, 6.6], ['crag_1', 53.2, 24.5]]) D.stand(f, x, y);
    D.sow(['tree_oak_a', 'tree_oak_b', 'tree_pine', 'tree_oak_a', 'leafpile'], 62, 3, 66, 52, 34); D.sow(['tree_oak_a', 'tree_pine'], 52.4, 3, 55.6, 12, 5);
  },
  function stone(D) {
    const { m } = D;
    /* 大路全铺成石板（自家门口那一小截还是土的） */
    const inPlot = (x, y) => m.plots.some((p) => x >= p.ox && x < p.ox + 10 && y >= p.oy && y < p.oy + 13);
    for (let y = 0; y < m.h; y++) for (let x = 0; x < m.w; x++) if (m.at(x, y) === T.dirt && !inPlot(x, y)) m.set(x, y, T.paving);
    canal(D, true); west(D, true);
    for (let y = 37; y <= 46; y++) { D.water(27, y); D.water(28, y); if (y > 41) D.water(26, y); }
    D.row('balus', 2.5, 13.5, 1, 35.5, { wet: 1 }); D.row('balus', 26.5, 39.5, 1, 35.5, { wet: 1 }); D.row('balus', 42.5, 51.5, 1, 35.5, { wet: 1 });
    /* 石拱桥：跨过大河，对岸一座小石园 */
    for (let y = 26; y <= 27; y++) for (let x = 52; x <= 65; x++) { if (D.at(x, y) === 2) m.walkOver[y * m.w + x] = 1; else D.land(x, y, T.paving); }
    D.clear(52 * TILE, 24.6 * TILE, 62.4 * TILE, 28.6 * TILE); D.flat('arch', 57.0, 28.3, { alt: 'deco_pebble' });
    for (let y = 28; y <= 31; y++) for (let x = 62; x <= 65; x++) D.land(x, y, T.paving);
    for (const [f, x, y] of [['slantern', 62.7, 25.7], ['slantern', 53.4, 25.7], ['basin', 64.4, 30.4], ['slantern', 65.2, 25.7], ['slantern', 53.4, 29.3]]) D.stand(f, x, y);
    D.stand('pagoda', ...GB); D.stand('tree_pine', 26.9, 5.4); D.stand('tree_oak_b', 28.1, 4.2);
    D.stand('basin', 14.5, 10.4); D.stand('tree_oak_b', 14.4, 6); D.stand('slantern', 13.7, 13.6); D.stand('slantern', 15.3, 13.6); D.stand('tree_oak_a', 14.6, 3.6);
    D.row('hedge', 16.5, 24.5, 1, 18.85); D.row('hedge', 31.5, 39.5, 1, 18.85); D.stand('slantern', 25.5, 18.8); D.stand('slantern', 30.5, 18.8); D.row('tree_oak_b', 17.5, 24.5, 3.5, 17.7, { share: 1 }); D.row('tree_oak_b', 32.5, 39.5, 3.5, 17.7, { share: 1 }); D.row('hedge', 2.5, 7.5, 1, 18.85);
    D.stand('slantern', 13.5, 21); D.stand('slantern', 13.5, 27); D.stand('slantern', 27, 48.6); D.stand('slantern', 39.5, 40); D.stand('slantern', 39.5, 46); D.stand('slantern', 39.5, 9); D.stand('slantern', 13.5, 42); D.stand('slantern', 13.5, 47);
    D.sow(['tree_pine', 'tree_oak_a', 'tree_pine', 'rock_a', 'rock_b'], 62, 3, 66, 52, 30); D.sow(['tree_pine', 'rock_a'], 52.4, 3, 55.6, 12, 5);
    D.float(['lotus_0', 'lotus_1'], 2, 35, 51, 47, 0.13);
  },
  function apricot(D) {
    D.stand('pavilion', ...GB); D.row(['bed_0', 'bed_1'], 27.1, 28, 2, 6.6); D.stand('tree_oak_a', 27.5, 5); D.stand('tree_oak_b', 26.9, 3);
    D.stand('giant', 14.5, 8.6, { front: 20 }); D.flat('ring', 14.5, 9.1); D.stand('swing', 14.5, 12.8, { fx: 1 });
    const T3 = ['tree_oak_a', 'tree_oak_b', 'tree_oak_a'];
    D.row(T3, 3, 7.4, 2.1, 18.4); D.row(T3, 17.4, 25.4, 2.7, 17.9); D.row(T3, 30.9, 39.4, 2.7, 17.9); D.row(['bed_0', 'bed_1'], 17, 25, 2, 18.95, { share: 1 }); D.row(['bed_0', 'bed_1'], 31, 39, 2, 18.95, { share: 1 });
    D.row(['bed_0', 'bed_1'], 27, 39, 2, 35.75); D.row('hedge', 26.5, 39.5, 1, 36.8, { share: 1 }); D.row(['bed_0', 'bed_1'], 3, 13, 2, 35.75); D.row(['bed_0', 'bed_1'], 43, 51, 2, 35.75); D.row(T3, 3.2, 13.4, 3.4, 36.9, { share: 1 }); D.row(T3, 43.4, 51, 3.4, 36.9, { share: 1 });
    /* 花瓣塘：一汪小水，边上一圈花畦 */
    D.pool(27.5, 43.4, 1.7, 2.5, 0.04); D.flat('petals', 27.4, 43.4); D.flat('petals', 27.8, 45); D.stand('bed_0', 27.5, 40.4); D.stand('bed_1', 27.5, 47.4); D.stand(T3[0], 26.9, 39); D.stand(T3[1], 28, 49); D.stand('basket', 26.9, 48.9);
    for (let y = 20; y <= 32; y++) D.stand('hedge', 13.5, y);
    /* 东岸一片果园：一行一行种得整整齐齐 */
    for (let y = 26; y <= 50; y += 3) for (let x = 62.8; x < 66; x += 1.9) D.stand(T3[(y + (x | 0)) % 3], x + (y & 1 ? 0.5 : 0), y);
    D.sow(T3, 62, 3, 66, 13, 8); D.sow(T3, 52.4, 3, 55.6, 12, 6); D.row(T3, 53, 53, 1, 21.5); D.row(T3, 53.2, 54, 2, 25);
  },
  function mist(D) {
    D.stand('spires', ...GB); D.stand('menhir_1', 26.7, 6.4); D.stand('tree_oak_a', 27.8, 5.2); D.stand('tree_oak_b', 26.8, 3.4);
    D.stand('menhir_0', 13.8, 6); D.stand('menhir_1', 15.3, 7.8); D.stand('cairn', 14.4, 10.4); D.stand('menhir_2', 14.6, 13); D.stand('tree_pine', 14.6, 3.6);
    D.fx('pennants', 28, 18.7, { up: 1 });
    D.ledge(2, 7, 18.9); D.ledge(16, 25, 18.9); D.ledge(30, 39, 18.9); D.steps(15, 19); D.steps(41, 19);
    D.row(['tree_pine', 'menhir_1', 'tree_oak_b'], 17.5, 25, 3.1, 17.6, { share: 1 }); D.row(['tree_oak_a', 'menhir_1', 'tree_pine'], 31.4, 39, 3.1, 17.6, { share: 1 });
    /* 温泉：石头围一圈，冒着热气 */
    D.pool(27.5, 42.6, 1.75, 3.6, 0.05); for (const [x, y] of [[27, 41.4], [28.1, 43.6], [27.2, 45.3]]) D.fx('steam', x, y, { up: 1 });
    D.stand('crag_1', 27.5, 38.7); D.stand('cairn', 26.8, 48.2); D.stand('menhir_1', 28.2, 48.6);
    D.ledge(2, 13, 36.9); D.ledge(42, 51, 36.9); D.row(['menhir_2', 'rock_a', 'cairn'], 27.4, 39, 3.3, 36.6);
    D.pool(64, 31, 2, 3.2); for (let i = 0; i < 8; i++) { const a = i * 0.785; D.stand(i & 1 ? 'menhir_1' : 'menhir_0', 64 + Math.cos(a) * 1.7, 41.5 + Math.sin(a) * 2.6); }
    for (const [f, x, y] of [['crag_0', 64, 6.5], ['crag_1', 53.6, 6.6], ['crag_1', 64.6, 48.6], ['crag_1', 53.3, 24.6], ['cairn', 53, 28.5]]) D.stand(f, x, y);
    D.shore(['bank_0', 'bank_1'], 14, 24, 65, 50, 0.3); D.sow(['tree_oak_a', 'tree_oak_b', 'tree_pine', 'rock_a'], 62, 3, 66, 52, 26); D.sow(['tree_oak_a', 'tree_pine'], 52.4, 3, 55.6, 12, 5);
  },
  function egret(D) {
    const { r } = D;
    /* 一汪一汪的水，大大小小，边上全是芦苇；高脚屋立在水里 */
    D.pool(27.5, 8.6, 1.8, 5.2, 0.05); for (let x = 26; x <= 28; x++) D.water(x, 13); D.stand('hut', GB[0], 13.5, { wet: 1 });
    D.pool(14.5, 5.5, 1.7, 2.6); D.pool(14.4, 11.6, 1.5, 2.2); D.pool(6, 36, 4.2, 1.1); D.pool(12, 36, 1.8, 1.1); D.pool(30, 36, 3.6, 1.1); D.pool(37, 36, 2.6, 1.1); D.pool(47, 36, 3.8, 1.1); D.pool(27.5, 40.5, 1.8, 2.5); D.pool(27.4, 46.6, 1.6, 2.2); D.pool(20.5, 17.8, 3, 0.9); D.pool(35, 17.8, 3, 0.9); D.pool(4.6, 18.2, 2, 1);
    for (let y = 18; y <= 31; y++) if (r() < 0.72) D.water(13, y);
    /* 大河两岸也泡软了；东岸一条木栈道通到水中间 */
    for (let y = 3; y <= 51; y++) for (const x of [54, 55, 61, 62]) if (Math.sin(y * 0.7 + x) > -0.1) D.water(x, y);
    D.pool(64.4, 30, 2, 4.6); D.pool(64, 42, 2.3, 5); D.pool(64.6, 8, 1.8, 3);
    D.stand('nesttree', 14.6, 8.9); D.stand('nesttree', 65, 37); D.stand('nesttree', 53.3, 27.5);
    for (let y = 24; y <= 46; y++) if (D.m.at(65, y) === T.water && D.at(65, y) === 0) { D.m.walkOver[y * D.m.w + 65] = 1; D.flat('boards_v', 65.5, y + 0.95); }
    for (const [x, y] of [[14.2, 4.6], [27, 5.6], [5, 35.9], [31, 35.8], [47.5, 35.9], [27.6, 40.6], [20.2, 18], [63.6, 29], [63.4, 43], [61.4, 34.5], [55, 10], [34.6, 18]]) if (D.wet(Math.floor(x), Math.floor(y))) D.fx(r() < 0.5 ? 'egreta' : 'egretb', x, y + 0.2, { up: 1 });
    D.shore(['reedbig_0', 'reedbig_1', 'reeds', 'reedbig_1'], 0, 3, 65, 51, 0.32); D.float(['lotus_1'], 0, 3, 65, 51, 0.05);
    D.sow(['tree_oak_a', 'tree_oak_b', 'bush'], 62, 3, 66, 52, 20); D.sow(['tree_oak_a', 'reedbig_0'], 52.4, 3, 54, 12, 5); D.sow(['tree_pine', 'reedbig_0'], 2, 17.6, 8, 18.9, 5);
  },
  function bamboo(D) {
    const B = ['tree_oak_a', 'tree_oak_b', 'tree_pine', 'tree_oak_a'];
    D.stand('teahouse', ...GB); D.row(B, 26.6, 28.6, 1, 9.2, { share: 1 }); D.row(B, 26.5, 28.6, 1, 6.4); D.row(B, 26.7, 28.6, 0.9, 3.6);
    for (let y = 3; y <= 13; y += 2) D.row(B, 13.5 + (y & 2 ? 0.4 : 0), 15.6, 1.05, y + 0.4); D.stand('shoots', 14.6, 14.6);
    for (const [a, b] of [[16, 25], [30, 39], [2, 7]]) { D.row('canefence', a + 0.5, b + 0.5, 1, 18.95); D.row(B, a + 1, b + 0.4, 3.2, 17.95, { share: 1 }); D.row('shoots', a + 2.6, b, 3.2, 17.9, { share: 1 }); }          /* 一丛一丛隔开：太密了会把北路上的人挡住 */
    D.ledge(2, 13, 36.9); D.ledge(42, 51, 36.9); D.row('canefence', 26.5, 39.5, 1, 36.8); D.row('shoots', 27.5, 39, 2.9, 35.8);
    D.stand('spout', 27.5, 42.4, { fx: 1 }); D.stand('bank_0', 26.7, 43.8); D.stand('shoots', 28, 44.3); for (const y of [39.4, 46, 48]) D.row(B, 26.6, 28.6, 1, y);
    for (let y = 19; y <= 32; y += 1.6) D.stand(B[(y | 0) & 3], 13.5, y); for (let y = 39; y <= 49; y += 2) { D.stand(B[(y >> 1) & 3], 13.5, y); D.stand(B[(y >> 1) & 3], 39.5, y); } for (let y = 4; y <= 14; y += 2.2) D.stand('shoots', 39.5, y);
    /* 东岸整片竹海，中间留一条小路 */
    for (let y = 3; y <= 51; y += 1.5) for (let x = 62.4; x < 66; x += 1.15) if (Math.abs(x - 64.2 - Math.sin(y * 0.35) * 1.2) > 0.85) D.stand(B[(D.r() * 4) | 0], x + D.r() * 0.3, y + D.r() * 0.3);
    D.sow(B, 52.4, 3, 55.6, 12.5, 12); D.sow(B, 52.4, 19, 54, 29, 8);
  },
  function peach(D) {
    D.stand('grotto', ...GB); D.stand('tree_oak_a', 26.9, 7); D.stand('tree_oak_b', 28.1, 5.4); D.stand('tree_oak_a', 27, 3.6);
    D.stand('giant', 14.5, 8.6, { front: 20 }); D.flat('ring', 14.5, 9.1); D.stand('basket', 13.7, 11.2); D.stand('basket', 15.3, 12); D.stand('tree_oak_b', 14.5, 13.9);
    /* 梯田：一层坎、一层水，水里插着秧 */
    const paddy = (x0, y0, x1, y1) => { for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) if (D.water(x, y)) D.flat('rice', x + 0.5, y + 0.95); };
    for (const [a, b] of [[2, 13], [42, 51], [26, 39]]) { D.ledge(a, b, 35.95); for (let x = a; x < b; x += 4) paddy(x + (x > a ? 1 : 0), 36, Math.min(b, x + 3), 36); }
    for (const [a, b] of [[3, 7], [17, 24], [31, 39]]) { D.ledge(a, b, 18.95); D.row(['tree_oak_a', 'tree_oak_b'], a + 0.8, b + 0.4, 2.6, 17.7, { share: 1 }); }
    for (let y = 38; y <= 47; y += 3) { D.ledge(26, 28, y + 0.95); paddy(26, y + 1, 28, y + 2); }
    for (let y = 25; y <= 49; y += 4) { D.ledge(63, 66, y + 0.95); paddy(63, y + 1, 65, y + 2); }
    D.stand('wheel', 57.2, 24.4, { fx: 1, wet: 2 }); D.stand('wheel', 58.6, 8.4, { fx: 1, wet: 2 });
    D.sow(['tree_oak_a', 'tree_oak_b', 'tree_oak_a'], 61.5, 3, 66, 13, 9); D.sow(['tree_oak_a', 'tree_oak_b', 'basket'], 52.4, 3, 55.6, 12, 7); D.sow(['tree_oak_a', 'bed_0'], 52.6, 19, 54, 29, 4); D.sow(['tree_oak_b', 'tree_pine'], 61.5, 26, 63, 51, 6);
    for (let y = 21; y < 32; y += 3) D.stand('basket', 13.5, y);
  },
  function lake(D) {
    const { m } = D;
    /* 大河在这儿铺开成一片湖；另有水渠穿镇而过 */
    for (let y = 19; y <= 50; y++) for (let x = 54; x <= 65; x++) { const e = 65.6 - Math.max(0, 23 - y) * 1.2 - Math.max(0, y - 46) * 1.1 + Math.sin(y * 0.6) * 0.5, l = 54 + (y > 44 ? (y - 44) * 0.6 : 0) + Math.sin(y * 0.8) * 0.4; if (x < e && x >= l) D.water(x, y); }
    canal(D, true); west(D, true); D.pool(27.5, 43.5, 1.8, 4.4, 0.05); for (let y = 37; y <= 40; y++) { D.water(27, y); D.water(28, y); }
    D.pool(14.5, 7, 1.8, 4.6, 0.06); D.pool(27.5, 6, 1.8, 3.2, 0.06);
    D.stand('kiosk', ...GB); D.stand('tree_oak_a', 14.4, 13.8); D.stand('tree_pine', 14.8, 2.9);
    D.row(['tree_oak_a', 'tree_oak_b'], 17.5, 25, 3.4, 18.7); D.row(['tree_oak_a', 'tree_oak_b'], 31.5, 39, 3.4, 18.7); D.row(['tree_oak_b', 'bush'], 3.4, 7, 2, 18.7); 
    D.fx('sailboat', 62.6, 28.4); D.fx('sailboat', 58.6, 48.4); D.flat('rowboat', 63.6, 42.2); D.flat('rowboat', 28, 45); D.flat('rowboat', 57.2, 21.2);
    /* 岸边伸出去的小木台 */
    for (const y of [22, 27]) { for (let x = 54; x <= 56; x++) if (m.at(x, y) === T.water && D.at(x, y) !== 1) { m.decals.push({ frame: x === 56 ? 'dock_h_end' : 'dock_h_m', tx: x, ty: y }); m.walkOver[y * m.w + x] = 1; } D.stand('mooring', 55.8, y + 1.5, { wet: 2 }); }
    D.sow(['tree_oak_a', 'tree_oak_b', 'tree_pine', 'bush'], 61.5, 3, 66, 13, 10); D.sow(['tree_oak_a', 'tree_pine'], 52.4, 3, 55.6, 12, 6); D.sow(['bush', 'tree_oak_b'], 52.4, 18, 53.8, 29, 4);
    D.float(['lotus_0', 'lotus_1'], 0, 3, 53, 51, 0.12); D.float(['lotus_0', 'lotus_1'], 54, 3, 65, 51, 0.045); D.shore(['reedbig_1', 'bank_0', 'bank_1'], 0, 3, 65, 51, 0.12);
  },
  function pine(D) {
    const P = ['tree_oak_a', 'tree_pine', 'tree_oak_b', 'tree_pine'];
    D.stand('mill', ...GB); D.fx('sails', GB[0], GB[1] - 3.9, { up: 1, over: 66 }); D.stand('tree_pine', 26.8, 6); D.stand('tree_pine', 28.2, 4.4); D.stand('woodpile', 27.4, 8.2);
    D.stand('giant', 14.4, 11.4); D.flat('cones', 13.4, 12.6); D.flat('cones', 15.4, 13.2); D.stand('rock_a', 13.8, 4); D.stand('tree_pine', 15, 5); D.stand('rock_b', 15.2, 13.9);
    D.ledge(2, 7, 18.9); D.ledge(16, 25, 18.9); D.ledge(30, 39, 18.9); D.steps(15, 19); D.steps(27, 19); D.steps(29, 19); D.steps(41, 19);
    D.row(P, 17.4, 25, 2.5, 17.6, { share: 1 }); D.row(P, 31, 39, 2.5, 17.6, { share: 1 }); D.row(P, 3, 7.4, 2.1, 17.6, { share: 1 });
    D.stand('chimes', 27.5, 41, { fx: 1 }); D.stand('chimes', 27.5, 46.6, { fx: 1 }); D.stand('tree_pine', 27.4, 39); D.stand('woodpile', 27.5, 43.7); D.stand('tree_pine', 26.8, 49); D.flat('cones', 28.3, 48.6);
    D.ledge(2, 13, 36.9); D.ledge(42, 51, 36.9); D.row(['rock_a', 'rock_b', 'bush', 'woodpile'], 27.5, 39, 2.6, 36.5);
    D.stand('chimes', 64, 27.4, { fx: 1 }); for (let y = 21; y < 32; y += 3) D.stand('rock_b', 13.5, y);
    D.sow(P, 62, 3, 66, 52, 44); D.sow(P, 52.4, 3, 55.6, 12, 9); D.sow(['tree_pine', 'rock_a'], 52.4, 19, 54, 29, 4);
  },
];
/* 树底下、路边落的叶子和花瓣；一片一片地聚着。不挡路，铺在哪儿都行（田里、水里、房子里头不铺） */
const LITTER = [0.1, 0.62, 0.12, 0.6, 0.16, 0.1, 0.3, 0.6, 0.08, 0.42];
function litter(D) {
  const { m, k, r } = D, tag = '~' + k, inPlot = (x, y) => m.plots.some((p) => x > p.ox - 0.6 && x < p.ox + 10.6 && y > p.oy - 0.2 && y < p.oy + 13), add = [];
  const drop = (x, y, v) => { const c = [[-1, 0], [1, 0], [0, 0], [0, -0.6]]; if (inPlot(x, y) || c.some(([a, b]) => m.at(Math.floor(x + a), Math.floor(y + b)) < T.dirt)) return; add.push({ frame: 'litter_' + v + tag, x: Math.round(x * TILE), y: Math.round(y * TILE), deco: 1, look: 1, alt: 'deco_pebble' }); };
  for (const p of m.props) if (/^(tree_oak|giant)/.test(p.frame) && r() < LITTER[k]) drop(p.x / TILE + (r() - 0.5) * 0.8, p.y / TILE + 0.3 + r() * 0.3, r() < 0.5 ? 0 : 1);
  for (let i = 0; i < 90 * LITTER[k]; i++) drop(1 + r() * 65, 2 + r() * 50, 1 + (r() < 0.6 ? 1 : 0));
  m.props.push(...add);
}

/** 给一张刚抄好的地图变装。towns：一共几个镇（路上看两头各是谁） */
export function dress(m, p, towns) {
  if (m.id === 'town' || m.id === 'wild') m.tag = '~' + lookNo(p.n);
  if (m.id === 'town') {
    /* 抄来的地图，地形那两张大表和母版是同一份，at / set 也还指着母版：先换成自己的，再动土 */
    const t = (m.terrain = m.terrain.slice()), W = m.w, H = m.h; m.walkOver = m.walkOver.slice();
    m.at = (x, y) => (x < 0 || y < 0 || x >= W || y >= H ? -1 : t[y * W + x]); m.set = (x, y, v) => { if (x >= 0 && y >= 0 && x < W && y < H) t[y * W + x] = v; };
    m.look = lookNo(p.n); const D = kit(m, p.n); TOWNS[m.look](D); D.sweep(); litter(D);
  }
  /* 路上的树、灯、篱笆：离哪个镇近就像哪个镇，中间慢慢掺着 */
  if (m.id === 'road') for (const q of m.props) { const t = tagAt(p.x + q.x / TILE, p.y + q.y / TILE, towns); if (t) q.tag = t; }
  return m;
}

/* ============================== 镇子西边走不进去的那一片（outskirts.js 问） ============================== */
/** 这一格该不该是水：(x 离镇的西边几格, 从 1 数；y 在镇里第几行；nz 噪声函数) */
export function westWater(n, x, y, nz) {
  const l = LOOKS[lookNo(n)].west, brook = [0, 8, 2].includes(lookNo(n)) && (y === 35 || y === 36);
  if (l === 'lake') { const d = 3.4 + nz(0, y * 0.16, 31) * 1.6 + Math.max(0, 6 - y) * 0.9 + Math.max(0, y - 47) * 0.9; return (x > d && x < 19 + nz(5, y * 0.13, 33) * 3) || (brook && x <= 6); }
  if (l === 'marsh') return x > 1.5 && x < 20 && y > 2 && y < 51 && nz(x * 0.23, y * 0.27, 35) > 0.12;
  return false;
}
/** 林子里偶尔换成这个镇自己的石头、芦苇 */
export function westProp(n, h) { const k = lookNo(n), l = LOOKS[k].west; return l === 'crag' ? (h < 0.16 ? 'crag_0~' + k : h < 0.34 ? 'crag_1~' + k : null) : l === 'marsh' && h < 0.4 ? 'reedbig_0~' + k : null; }
export const lookOf = (town) => lookNo(townNo(town) || 1);
