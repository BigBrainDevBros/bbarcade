/* 分区的边界和装饰：住宅、商业、公共三种区（data/districts.js）看得出不同，又是一套画（assets/district.png）。
   · 全镇一圈矮石墙，代替原来密密的边树；路、河、码头的口子两边立墙墩
   · 商业区：暖色石板、牌坊、花箱、木桶盆栽、挂旗、小彩旗
   · 公共区：白木栏杆、绿牌坊、花坛、圆树，公园正中是镇公所；村长挑的摆设（SPOTS）也在这里摆
   · 住宅区：每家一圈院子（fenceYard），街和街之间一道矮墙
   只动空草地：先认清哪些格子有人用（房子、地、路、工地、摊位、水），那里一样都不摆。纯计算，Node 里也能跑。 */
import { SPOTS, decorAt } from '../data/townplan.js';
import { T } from './maps.js';

const TILE = 16;

/* 脚下多大（像素：宽、深、往右挪）。写在这里，不等图也知道挡不挡路 */
const FOOT = {
  wall_h: [32, 7], wall_v: [10, 16], wall_post: [12, 8], prail_h: [16, 4], prail_v: [4, 16], pillar: [10, 6], planter_h: [16, 6], planter_l: [16, 6], planter_r: [16, 6], tub: [12, 6], crates: [26, 8],
  banner_0: [6, 4], banner_1: [6, 4], banner_2: [6, 4], bed_f0: [32, 12], bed_f1: [32, 12], bed_f2: [32, 12], tree_r0: [10, 6], tree_r1: [10, 6], tree_r2: [10, 6], arch_market_l: [9, 6], arch_market_r: [9, 6], arch_park_l: [9, 6], arch_park_r: [9, 6], town_hall: [100, 26],
  deco_flowers: [20, 7], deco_topiary: [12, 6], deco_fountain: [22, 9], deco_statue: [18, 8], deco_arbor: [22, 7], deco_picnic: [22, 9], deco_swing: [22, 5], deco_lantern: [6, 4], deco_windmill: [12, 6], deco_chess: [22, 8], deco_birdbath: [10, 5],
};
/* 图没取到的时候用老图顶着：挡路的范围不变 */
const ALT = (f) => (/^wall_|^prail_|^planter_/.test(f) ? 'fence_h' : /^tree_r/.test(f) ? 'tree_oak_a' : /^bed_|^tub|^deco_/.test(f) ? 'bush' : /^pillar|^banner/.test(f) ? 'lamp' : 'rock_a');

/** 一户的院子：一圈栅栏，前面一道两格宽的门，房子后头也围上，进出只有这一道门。
    form：'' 单户，'l' / 'r' 连排的左右两户（中间那条共用，算左边那户的）。每根都记着是谁家的（yard），主人换样子、关门见 yard.js */
export function fenceYard(m, rail, slot, ox, oy, form = '') {
  const own = { fence: 1, yard: slot }, r = form === 'r', l = form === 'l', n0 = m.props.length;
  for (let x = r ? ox + 1 : ox; x <= ox + 9; x++) rail(m, x + 0.5, oy + 1.75, x === ox, x === ox + 9 && !l);
  for (let y = oy + 1; y <= oy + 10; y++) { if (!r) m.prop('fence_v', ox + 0.5, y + 1.25, own); m.prop('fence_v', ox + 9.5, y + 1.25, own); }
  for (let x = r ? ox + 1 : ox; x <= ox + 9; x++) { if (x === ox + 4 || x === ox + 5) continue; rail(m, x + 0.5, oy + 11.75, x === ox || x === ox + 6, x === ox + 3 || (x === ox + 9 && !l)); }
  for (let i = n0; i < m.props.length; i++) m.props[i].yard = slot;
  m.prop('ygate', ox + 5, oy + 11.75 + 1 / 16, { gate: 1, yard: slot, fence: 1, nofoot: true, alt: 'deco_pebble' });
}

/* ---------- 摆东西的手 ---------- */
function hand(m, busy = []) {
  const W = m.w, Hh = m.h, no = new Uint8Array(W * Hh);
  const box = (x, y, w, h) => { for (let j = Math.max(0, Math.floor(y)); j < Math.min(Hh, y + h); j++) for (let i = Math.max(0, Math.floor(x)); i < Math.min(W, x + w); i++) no[j * W + i] = 1; };
  for (const p of m.plots) box(p.ox, p.oy, 10, 13);
  for (const p of m.props) if (p.kind && !p.fx) box(p.x / TILE - 1, (p.y - 1) / TILE - 1, 3, 2);
  for (const b of busy) box(...b);
  const land = (x, y) => { const t = x < 0 || y < 0 || x >= W || y >= Hh ? -1 : m.terrain[y * W + x]; return (t === T.grass || t === T.forest || t === T.snow) && !m.walkOver[y * W + x]; };
  const free = (x, y) => land(x, y) && !no[y * W + x];
  const put = (f, x, y, o) => { const foot = FOOT[f], p = { frame: f, x: Math.round(x * TILE), y: Math.round(y * TILE), zone: 1, ...(foot ? { foot } : { nofoot: true }), alt: ALT(f), ...o }; m.props.push(p); return p; };   /* 不能用 m.prop：抄来的图上它还指着母版 */
  /* 地图自己撒的树、灌木、石头、小花给新东西让位（能砍的、有用处的不动） */
  const LOOSE = /^(tree_oak|tree_pine|bush$|rock_|deco_flower|deco_grass|deco_pebble|litter_)/;
  const loose = (p) => !p.kind && !p.node && !p.fence && !p.fx && !p.zone && LOOSE.test(p.frame);
  const D = {
    m, box, land, free, put,
    /** 清掉 [x0,x1]×[y0,y1]（格）里自己撒的东西；only 可以再挑一道 */
    clear(x0, y0, x1, y1, only) { m.props = m.props.filter((p) => { const x = p.x / TILE, y = p.y / TILE; return !(loose(p) && x > x0 && x < x1 && y > y0 && y < y1 && (!only || only.test(p.frame))); }); },
    /** 地方够就摆：脚下那几格都是没人用的草地 */
    fit(f, x, y, o) {
      const [w, h] = FOOT[f] || [12, 6]; for (let j = Math.floor(y - h / TILE); j <= Math.floor(y - 0.01); j++) for (let i = Math.floor(x - w / 32); i <= Math.floor(x + w / 32 - 0.01); i++) if (!free(i, j)) return null;
      D.clear(x - w / 32 - 0.6, y - h / 16 - 0.5, x + w / 32 + 0.6, y + 0.7); box(x - w / 32, y - h / 16, w / 16, h / 16); return put(f, x, y, o);
    },
    /** 一道横墙（墙脚在 y）：草地上才砌，遇到路和水断开，断口两边立墩子；每隔十来格也立一个 */
    wallRow(y, x0, x1, ends = [1, 1]) {
      const j = Math.floor(y - 0.01); let a = x0;
      while (a <= x1) {
        if (!land(a, j)) { a++; continue; } let b = a; while (b < x1 && land(b + 1, j)) b++;
        D.clear(a - 0.5, y - 1.2, b + 1.5, y + 0.6);
        for (let x = a; x + 1 <= b; x += 2) put('wall_h', x + 1, y); if ((b - a) % 2 === 0) put('wall_h', Math.max(a + 1, b), y);
        const n = Math.max(1, Math.round((b - a) / 11)); for (let k = 0; k <= n; k++) { if ((k === 0 && a === x0 && !ends[0]) || (k === n && b === x1 && !ends[1])) continue; put('wall_post', a + 0.4 + (b - a + 0.2) * k / n, y + 1 / 16); }
        for (let x = a; x <= b; x++) no[j * W + x] = 1; a = b + 1;
      }
    },
    wallCol(x, y0, y1) {
      const i = Math.floor(x); let a = y0;
      while (a <= y1) { if (!land(i, a)) { a++; continue; } let b = a; while (b < y1 && land(i, b + 1)) b++; D.clear(x - 0.9, a - 0.2, x + 0.9, b + 1.8); for (let y = a; y <= b; y++) { put('wall_v', x, y + 1); no[y * W + i] = 1; } put('wall_post', x, a + 0.7); put('wall_post', x, b + 1); a = b + 1; }
    },
    /** 公园的白木栏杆 */
    railRow(y, x0, x1) { const j = Math.floor(y - 0.01); for (let x = x0; x <= x1; x++) if (free(x, j)) { D.clear(x - 0.1, y - 0.8, x + 1.1, y + 0.4); put('prail_h', x + 0.5, y); no[j * W + x] = 1; } },
    railCol(x, y0, y1) { const i = Math.floor(x); for (let y = y0; y <= y1; y++) if (free(i, y)) { D.clear(x - 0.6, y - 0.1, x + 0.6, y + 1.2); put('prail_v', x, y + 1); no[y * W + i] = 1; } },
    planters(y, x0, x1) { const j = Math.floor(y - 0.01); for (let x = x0; x <= x1; x++) put(x === x0 ? 'planter_l' : x === x1 ? 'planter_r' : 'planter_h', x + 0.5, y); for (let x = x0; x <= x1; x++) no[j * W + x] = 1; },
    arch(kind, x, y) { put('arch_' + kind + '_l', x - 53 / 32, y); put('arch_' + kind + '_r', x + 53 / 32, y); },
    /** 村长能换的那几个位置（data/townplan.js 的 SPOTS） */
    decor(map, plan) { for (const s of SPOTS) if (s.map === map) { const d = decorAt(plan, s.id); D.clear(s.x - 1, s.y - 1, s.x + 1, s.y + 0.5); put('deco_' + d, s.x, s.y, d === 'empty' ? { flat: 1 } : null); } },
  };
  return D;
}

/* ============================== 中心镇 ============================== */
/** sites：镇上的工地（looks.js 的 SITES），盖没盖都空着 */
export function townPrecinct(m, plan, sites, streets) {
  const D = hand(m, sites);
  /* 原来的边树换成矮墙。东边挨着河，那边是河滨，树留着 */
  /* 墙贴着地图的边：墙外不留一条谁也进不去的缝 */
  D.clear(-2, -2, 53, 2.4, /^(tree_|bush|rock_)/); D.clear(-2, 51.9, 53, 56, /^(tree_|bush|rock_)/); D.clear(-2, -2, 1.8, 56, /^(tree_|bush|rock_)/);
  D.wallRow(0.65, streets ? 0 : 1, 53, [!streets, 1]); D.wallRow(53.95, streets ? 0 : 1, 53, [!streets, 1]);
  D.wallCol(0.5, 1, 52);
  /* 商业区：集市 */
  D.clear(15.6, 16.9, 40.6, 33.8, /^(tree_|bush|rock_)/);
  D.planters(18.5, 18, 24); D.planters(18.5, 31, 37); D.planters(32.8, 18, 24); D.planters(32.8, 31, 37);
  D.arch('market', 28, 18.3); D.put('pillar', 25.6, 32.9); D.put('pillar', 30.4, 32.9);      /* 南口不立牌坊：不然挡住钟和裁缝台 */
  for (const [x, y, k] of [[16.9, 18.7, 0], [39.1, 18.7, 1], [16.9, 32.9, 1], [39.1, 32.9, 0]]) D.put('tree_r' + k, x, y);
  for (const x of [17.1, 38.9]) { D.put('pillar', x, 23.7); D.put('pillar', x, 27.8); D.put('tub', x, 21.4); D.put('tub', x, 30.3); }
  D.put('banner_0', 25.6, 18.9); D.put('banner_1', 30.4, 18.9);
  D.put('crates', 18.9, 23.2); D.put('tub', 31.4, 22.3); D.put('bunting', 24.4, 20.7); D.put('bunting', 31.6, 20.7);
  D.decor('town', plan);
  /* 住宅区：几排房子中间的空当，圆树和花坛 */
  D.clear(1, 2, 53, 14.8, /^(tree_|bush)/); D.clear(1, 17, 16, 32.8, /^(tree_|bush)/); D.clear(39.5, 17, 53, 32.8, /^(tree_|bush)/); D.clear(1, 35, 53, 50, /^(tree_|bush)/);
  for (const [f, x, y] of [['tree_r0', 27.5, 5], ['bed_f0', 27.5, 6.6], ['tree_r1', 27.5, 39.6], ['bed_f1', 53.2, 12.8], ['bed_f2', 4.4, 18.5], ['bed_f1', 10.4, 18.5], ['bed_f0', 43.4, 18.5], ['tree_r2', 53, 24.6], ['tree_r0', 53, 45]]) D.fit(f, x, y);
  /* 公共区：河滨 */
  for (const [f, x, y] of [['bed_f1', 53.4, 21], ['bed_f2', 53.4, 31.4]]) D.fit(f, x, y);
  return m;
}

/** 镇南头那段路最北边的几棵树往后让两格：树冠别盖住镇子的矮墙 */
export function roadPrecinct(m) { hand(m).clear(-2, -2, m.w + 2, 3, /^(tree_|rock_)/); return m; }

/* ============================== 广场（交易行、摆摊） ==============================
   和镇中心的集市一套：矮墙围一圈，墙根花坛圆树，进门立牌坊，石板边上花箱、盆栽、挂旗 */
export function plazaPrecinct(m) {
  const D = hand(m), LOOSE = /^(tree_|bush|rock_)/;
  D.clear(-2, -2, 52, 5.9, LOOSE); D.clear(-2, 4, 4.9, 33.9, LOOSE); D.clear(45, 4, 52, 33.9, LOOSE);
  D.wallRow(2.4, 1, 48); D.wallCol(1.5, 3, 32); D.wallCol(48.5, 3, 32);
  for (const [f, x, y] of [['tree_r0', 5, 5], ['bed_f0', 8, 4.6], ['tree_r1', 11, 5], ['bed_f1', 14, 4.6], ['tree_r2', 17, 5], ['bed_f2', 20, 4.6], ['tree_r0', 23, 5], ['bed_f0', 29, 4.6], ['tree_r1', 32, 5], ['tree_r2', 45, 5],
    ['tree_r1', 3.6, 11], ['bed_f1', 3.5, 13], ['tree_r2', 3.6, 17], ['bed_f2', 3.5, 19], ['tree_r0', 3.6, 23], ['bed_f0', 3.5, 25], ['tree_r1', 3.6, 29], ['tree_r2', 46.4, 11], ['bed_f0', 46.5, 13], ['tree_r0', 46.4, 17], ['bed_f1', 46.5, 19], ['tree_r1', 46.4, 23], ['bed_f2', 46.5, 25], ['tree_r2', 46.4, 29]]) D.fit(f, x, y);
  for (const x of [21.4, 28.6]) D.put(x < 25 ? 'banner_0' : 'banner_1', x, 12); for (const x of [20.2, 29.8]) D.put('tub', x, 11.8);
  for (const x of [22.6, 27.4]) { D.put('pillar', x, 16.4); D.put('pillar', x, 29); } for (const x of [23.4, 26.6]) D.put('tub', x, 22.1);
  D.planters(31, 11, 15); D.planters(31, 34, 38); D.planters(22.6, 9, 14); D.planters(22.6, 36, 41);
  for (const [x, y, k] of [[6.4, 13.4, 0], [43.6, 13.4, 1], [6.4, 25, 1], [43.6, 25, 0]]) D.put('tree_r' + k, x, y);
  D.put('crates', 19, 11.8);
  return m;
}

/* ============================== 往西的街 ============================== */
/** hall：这条街的公园里有镇公所（第一条街） */
export function streetPrecinct(m, plan, { open, park, hall }) {
  const D = hand(m), W = m.w, x0 = open ? 0 : 1;
  D.wallRow(0.65, x0, W - 1, [!open, 0]); D.wallRow(53.95, x0, W - 1, [!open, 0]); D.wallCol(open ? 0.5 : 1.5, 1, 52);
  for (const [f, x, y] of park ? [['tree_r0', 26.4, 6], ['bed_f0', 26.4, 7.6], ['tree_r1', 41.6, 6], ['bed_f1', 41.6, 7.6], ['tree_r1', 26.4, 12.6], ['tree_r0', 41.6, 12.6], ['tree_r2', 65.6, 6], ['bed_f2', 65.6, 7.6], ['tree_r0', 65.6, 12.6], ['tree_r2', 3, 6], ['tree_r1', 3, 12.6],
    ['tree_r2', 24.9, 41], ['bed_f1', 24.6, 42.6], ['tree_r0', 43.2, 41], ['tree_r0', 28, 36.4], ['tree_r1', 39.4, 36.4], ['tree_r2', 65.6, 41], ['bed_f0', 65.6, 42.6], ['tree_r1', 65.6, 47], ['tree_r1', 3, 41], ['bed_f2', 3, 42.6], ['tree_r0', 3, 47], ['tree_r0', 3, 24], ['bed_f1', 3, 25.6], ['tree_r1', 65.6, 24], ['bed_f2', 65.6, 25.6], ['bed_f0', 10, 18.6], ['bed_f1', 58, 18.6]]
    : [13, 27, 41, 53].flatMap((x, i) => [6, 24, 41].map((y) => ['tree_r' + ((i + y) % 3), x, y]))) D.fit(f, x, y);
  if (park) {
    if (hall) { D.arch('park', 34, 32.9); for (const x of [30.2, 37.8]) for (const y of [27.6, 30.6]) D.put('tree_r' + (x < 34 ? 0 : 1), x, y); D.put('banner_0', 29.5, 25.2); D.put('banner_1', 38.5, 25.2); }
    else D.arch('park', 34, 32.9);
    D.railRow(18.4, 17, 50); D.railRow(32.7, 17, 50); D.railCol(16.5, 18, 23); D.railCol(16.5, 26, 32); D.railCol(51.5, 18, 32);
    D.decor('street', plan);
    for (const [f, x, y] of [['bed_f1', 28.4, 32], ['bed_f2', 39.8, 32]]) D.fit(f, x, y);
  }
  return m;
}
