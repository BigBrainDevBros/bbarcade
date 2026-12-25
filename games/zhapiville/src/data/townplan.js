/* 镇规划：村长能改的那些事（只有数，没有画、没有网）。存成一份 jsonb：cz_town_plan.plan。
   {
     v: 1,
     open: 1,                                   // 村长提前开到第几条街（不写就照住户多少自己长）
     streets: { '1': { name: '枫叶街', look: 1, layout: 'mix' } },   // 没写的那样用本来的
     public: { sq_nw: 'flowers', park_e: 'arbor', … }                 // 公共地上每个位置摆什么，没写的用 SPOTS 里的 def
   }
   能改的都是公共的东西：谁家的房子、地、院子、摆件，这里一样都没有，镇规划碰不到。 */
import { LAYOUTS, STREET_MAX } from './homes.js';
import { LOOKS } from './looks.js';

/** 公共地上能摆的东西（world/public.js 照着摆，每样占地都在 3×2 格以内）。icon 用 assets/district.png 里同名的 deco_<id> */
export const DECOR = [
  { id: 'flowers', name: '花坛' }, { id: 'topiary', name: '修剪树' }, { id: 'fountain', name: '小喷泉' }, { id: 'statue', name: '石雕' },
  { id: 'arbor', name: '花架长椅' }, { id: 'picnic', name: '野餐桌' }, { id: 'swing', name: '秋千' }, { id: 'lantern', name: '灯柱' },
  { id: 'windmill', name: '小风车' }, { id: 'chess', name: '棋桌' }, { id: 'birdbath', name: '鸟浴盆' }, { id: 'empty', name: '草地' },
];
/** 公共地上的位置：map 是哪张图（'town' 中心镇，'street' 街，'plaza' 广场），x、y 是脚下那一格。公园在每条混排的街上都有一份，设一次全镇的公园都这样 */
export const SPOTS = [
  { id: 'sq_nw', map: 'town', area: 'square', name: '方场西北角', x: 19.5, y: 20.6, def: 'flowers' },
  { id: 'sq_ne', map: 'town', area: 'square', name: '方场东北角', x: 36.5, y: 20.6, def: 'flowers' },
  { id: 'sq_sw', map: 'town', area: 'square', name: '方场西南角', x: 19.5, y: 30.6, def: 'topiary' },
  { id: 'sq_se', map: 'town', area: 'square', name: '方场东南角', x: 36.5, y: 30.6, def: 'topiary' },
  { id: 'park_w', map: 'street', area: 'park', name: '公园西边', x: 22.5, y: 22.2, def: 'swing' },
  { id: 'park_s', map: 'street', area: 'park', name: '公园南边', x: 22.5, y: 30.6, def: 'picnic' },
  { id: 'park_e', map: 'street', area: 'park', name: '塘边', x: 42.5, y: 30.6, def: 'arbor' },
  { id: 'park_n', map: 'street', area: 'park', name: '公园北边', x: 42.5, y: 20.6, def: 'chess' },
];
export const defaultPlan = () => ({ v: 1, open: 0, streets: {}, public: {} });

/** 网上来的规划不能全信：不认识的丢掉，名字限长。旧的、坏的都收拾成能用的 */
export function cleanPlan(raw) {
  const p = defaultPlan(); if (!raw || typeof raw !== 'object') return p;
  if (Number.isInteger(raw.open)) p.open = Math.min(STREET_MAX, Math.max(0, raw.open));
  for (const [k, v] of Object.entries(raw.streets && typeof raw.streets === 'object' ? raw.streets : {})) {
    const s = Number(k); if (!(Number.isInteger(s) && s >= 1 && s <= STREET_MAX) || !v || typeof v !== 'object') continue; const o = {};
    if (typeof v.name === 'string' && v.name.trim()) o.name = [...v.name.trim()].slice(0, 8).join('');
    if (Number.isInteger(v.look) && v.look >= 1 && v.look < LOOKS.length) o.look = v.look;
    if (typeof v.layout === 'string' && Object.hasOwn(LAYOUTS, v.layout)) o.layout = v.layout;
    if (Object.keys(o).length) p.streets[s] = o;
  }
  for (const s of SPOTS) { const d = raw.public && typeof raw.public === 'object' ? raw.public[s.id] : null; if (DECOR.some((e) => e.id === d)) p.public[s.id] = d; }
  return p;
}
export const decorAt = (plan, id) => (plan && plan.public && plan.public[id]) || (SPOTS.find((s) => s.id === id) || {}).def || 'empty';
