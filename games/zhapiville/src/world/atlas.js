/* 大地图怎么摆（纯计算，不碰画面，Node 里也能跑）。
   大地图 = 一块一块的“地方”拼起来：广场在正中，双数镇一个接一个往南排、单数镇往北排，中间一条大路串着；
   每个镇往东走是它的野外，再往东是深林，深林往北是雪山。镇和镇之间的那段路叫 road:<n>（第 n 个镇靠广场这一头的路）。

   几个约定：
   - 每个地方有个名字（key），和从前“同一个场景的人用同一个频道”的名字一字不差：'plaza'、'town:T1'、'wild:T1'、'wild2:T1'、'wild3:T1'；新加的路是 'road:1'。
     每个地方里头的坐标也和从前一模一样（左上角是 0,0）。所以没刷新的老页面和新页面还是互相看得见，老存档里的房子、地一格都不挪。
   - 大地图坐标以格为单位，x 向右 y 向下，广场左上角是 (PLAZA_X, 0)。
   - 住的人多了，中心镇（T1）往西一条街一条街地长：'street:T1-1' 紧挨着镇的西边，'street:T1-2' 再往西。每条街和镇一样大，三条横路直接接上，
     中间没有空当。修了几条街、每条街什么样，看住户和镇规划（data/homes.js、data/townplan.js）。中心镇自己的坐标、房子一格不动。
   - 有几个镇（towns）决定路修到哪儿：第 n 个镇还没有，它那段路就修到一半，尽头拦着。来了新的镇，路自己往外长。 */

import { defaultPlan } from '../data/townplan.js';

export const SIZE = { plaza: [50, 38], town: [68, 54], street: [68, 54], wild: [60, 46], wild2: [56, 42], wild3: [48, 40] };
export const LEVEL = { wild: 1, wild2: 2, wild3: 3 };
export const PLAZA_X = 9;
export const ROAD_X = 39, ROAD_W = 3;          /* 大路在镇里（和路上）占哪几列：39、40、41，路面是 40、41 */
const NEAR = 16, FAR = 30;                     /* 广场到头两个镇的路多长；镇和镇之间的路多长 */
const PITCH = SIZE.town[1] + FAR;              /* 同一头的两个镇差多少格 */
const SIDE = { wild: [68, -7], wild2: [128, 0], wild3: [154, -40] };   /* 野外、深林、雪山相对自己镇的左上角 */

export const townNo = (town) => { const m = /^T([1-9]\d{0,3})$/.exec(String(town || '')); return m ? Number(m[1]) : 0; };
export const roadLen = (n) => (n <= 2 ? NEAR : FAR);
/* 现在修了几条街（只有 T1 往西长街），镇规划是哪一份。变了要叫 outdoor.js 的 layOut，别直接改 */
let streets = 0, plan = defaultPlan();
export const setStreets = (n) => { streets = Math.max(0, n | 0); };
export const streetCount = () => streets;
export const setPlan = (p) => { plan = p || defaultPlan(); };
export const townPlan = () => plan;
export const STREET_ROADS = [[15, 17], [33, 35], [50, 52]];   /* 镇和街、街和街之间通的三条横路（第几行，不含尾） */
const rank = (n) => (n - 1) >> 1;              /* 这一头的第几个（从 0 数） */
export const townY = (n) => (n & 1 ? -(NEAR + SIZE.town[1]) - PITCH * rank(n) : SIZE.plaza[1] + NEAR + PITCH * rank(n));

const cache = new Map();
/** 'wild:T3' → { key, kind, n, town, x, y, w, h }（格）；不认识的名字是 null */
export function place(key) {
  let p = cache.get(key); if (p !== undefined) return p;
  p = null;
  if (key === 'plaza') p = { key, kind: 'plaza', n: 0, town: '', x: PLAZA_X, y: 0, w: SIZE.plaza[0], h: SIZE.plaza[1] };
  else {
    const m = /^(town|wild|wild2|wild3):(T[1-9]\d{0,3})$/.exec(key), r = !m && /^road:([1-9]\d{0,3})$/.exec(key); let s;
    if (m) { const n = townNo(m[2]), s = SIDE[m[1]] || [0, 0]; p = { key, kind: m[1], n, town: m[2], x: s[0], y: townY(n) + s[1], w: SIZE[m[1]][0], h: SIZE[m[1]][1] }; }
    else if ((s = /^street:T1-([1-9]\d?)$/.exec(key))) p = { key, kind: 'street', n: 1, s: Number(s[1]), town: 'T1', x: -SIZE.street[0] * Number(s[1]), y: townY(1), w: SIZE.street[0], h: SIZE.street[1] };
    else if (r) { const n = Number(r[1]); p = { key, kind: 'road', n, town: '', x: 0, y: n & 1 ? townY(n) + SIZE.town[1] : townY(n) - roadLen(n), w: SIZE.town[0], h: roadLen(n) }; }
  }
  if (cache.size > 2000) cache.clear();
  cache.set(key, p); return p;
}
/** 名字：kind 是 'town' | 'wild' | … | 'plaza'；town 是 'T1'（路用数字） */
export const keyOf = (kind, town) => (kind === 'plaza' ? 'plaza' : kind + ':' + town);
/** 从一个地方到另一个地方，坐标要加多少（像素）：在 a 里的 (x, y) 就是在 b 里的 (x + dx, y + dy) */
export function offset(a, b) { const p = place(a), q = place(b); return p && q ? { x: (p.x - q.x) * 16, y: (p.y - q.y) * 16 } : null; }

/** 一共有 towns 个镇的时候，这个地方有没有。第 n 段路：紧挨着的里头那一个有了就有 */
export function exists(key, towns) {
  const p = place(key); if (!p) return false;
  if (p.kind === 'street') return p.s <= streets;
  return p.kind === 'plaza' || (p.kind === 'road' ? p.n <= 2 || p.n - 2 <= towns : p.n <= towns);
}
/** 这个地方通到哪儿：[{ to, side: 'n'|'s'|'w'|'e', lo, hi, need? }]。lo..hi 是那条边上从第几格到第几格（自己的坐标，不含 hi）。
    边上别的地方都走不过去。没修通的路少一头。 */
export function doors(key, towns) {
  const p = place(key), out = []; if (!p) return out;
  const add = (to, side, lo, hi, need) => { if (exists(to, towns)) out.push(need ? { to, side, lo, hi, need } : { to, side, lo, hi }); };
  const { kind, n, town } = p, R = [ROAD_X, ROAD_X + ROAD_W], inner = n & 1 ? 's' : 'n', outer = n & 1 ? 'n' : 's';
  if (kind === 'plaza') { add('road:1', 'n', R[0] - PLAZA_X, R[1] - PLAZA_X); add('road:2', 's', R[0] - PLAZA_X, R[1] - PLAZA_X); }
  else if (kind === 'road') { const [a, b] = n <= 2 ? [R[0], R[1]] : R; add(n <= 2 ? 'plaza' : 'town:T' + (n - 2), inner, a, b); add('town:T' + n, outer, R[0], R[1]); }
  else if (kind === 'town') { add('road:' + n, inner, R[0], R[1]); add('road:' + (n + 2), outer, R[0], R[1]); add('wild:' + town, 'e', 14, 18); if (n === 1) for (const [a, b] of STREET_ROADS) add('street:T1-1', 'w', a, b); }
  else if (kind === 'street') for (const [a, b] of STREET_ROADS) { add(p.s === 1 ? 'town:T1' : 'street:T1-' + (p.s - 1), 'e', a, b); add('street:T1-' + (p.s + 1), 'w', a, b); }
  else if (kind === 'wild') { add('town:' + town, 'w', 21, 25); add('wild2:' + town, 'e', 25, 29, 'kit2'); }
  else if (kind === 'wild2') { add('wild:' + town, 'w', 18, 22); add('wild3:' + town, 'n', 48, 53, 'kit3'); }
  else if (kind === 'wild3') add('wild2:' + town, 's', 22, 27);
  return out;
}
/** 门在自己坐标里的那条线：站在哪一格就算在门口（世界像素，门的正中，往自己这边 back 像素） */
export function doorPoint(key, door, back = 0) {
  const p = place(key), mid = (door.lo + door.hi) * 8;
  return door.side === 'n' ? { x: mid, y: back } : door.side === 's' ? { x: mid, y: p.h * 16 - back } : door.side === 'w' ? { x: back, y: mid } : { x: p.w * 16 - back, y: mid };
}

/** 和一块方框（大地图的格，x1、y1 不含）碰着的所有地方 */
export function regionsIn(x0, y0, x1, y1, towns) {
  const out = [], hit = (key) => { if (!exists(key, towns)) return; const p = place(key); if (p.x < x1 && p.x + p.w > x0 && p.y < y1 && p.y + p.h > y0) out.push(p); };
  hit('plaza');
  if (x0 < 0) for (let s = Math.max(1, Math.floor(-x1 / SIZE.street[0])); s <= streets && -SIZE.street[0] * (s - 1) > x0; s++) hit('street:T1-' + s);
  /* 只看可能碰着的那几个镇 */
  const near = new Set([1, 2]);
  const span = (y) => { const up = Math.floor((-(NEAR + SIZE.town[1]) - y) / PITCH), dn = Math.floor((y - SIZE.plaza[1] - NEAR) / PITCH); for (let d = -1; d <= 2; d++) { if (up + d >= 0) near.add((up + d) * 2 + 1); if (dn + d >= 0) near.add((dn + d) * 2 + 2); } };
  for (let y = y0; y < y1; y += PITCH) span(y); span(y1);
  for (const n of [...near].sort((a, b) => a - b)) { const t = 'T' + n; hit('road:' + n); hit('town:' + t); hit('wild:' + t); hit('wild2:' + t); hit('wild3:' + t); }
  return out;
}
/** 大地图的这一格属于哪个地方；树林子里（哪儿都不是）是 null */
export function regionAt(tx, ty, towns) { const l = regionsIn(tx, ty, tx + 1, ty + 1, towns); return l.length ? l[0] : null; }

/** 从一个地方走到另一个地方要依次经过哪些地方（两头都算）：['wild:T1', 'town:T1', 'road:1', 'plaza']。走不到是 null */
export function route(from, to, towns) {
  if (!exists(from, towns) || !exists(to, towns)) return null;
  const came = new Map([[from, null]]), q = [from];
  while (q.length) {
    const k = q.shift();
    if (k === to) { const out = []; for (let c = k; c; c = came.get(c)) out.push(c); return out.reverse(); }
    for (const d of doors(k, towns)) if (!came.has(d.to)) { came.set(d.to, k); q.push(d.to); }
  }
  return null;
}
