/* 门牌怎么排：一共有哪些房子、每一户在哪张地图上。
   中心镇 10 户（0..9，和从前一模一样）；再往后住进往西长出来的街，住满一条就再长一条，所以镇永远住得下。
   每条街在门牌里占 STREET_SPAN 个号，这条街有几户就用前几个，剩下的空着：这样哪条街换一种排法（独门独院、连排、混排），别的街的门牌一个都不用动。
   样子：第 1 条街是枫林，往后按 LOOKS 的次序轮，跳过中心镇自己的柳溪。镇规划（data/townplan.js）里可以改名字、样子和排法。 */
import { LOOKS } from './looks.js';

export const CENTER_HOMES = 10;
export const STREET_SPAN = 20;
export const STREET_MAX = 20;
export const MAX_SLOT = CENTER_HOMES + STREET_SPAN * STREET_MAX - 1;   /* 409：数据库里 cz_players_slot 放到这么大 */
/** 三种排法各有几户 */
export const LAYOUTS = { mix: { name: '混排', homes: 12 }, one: { name: '独门独院', homes: 15 }, duo: { name: '两户连排', homes: 18 } };
export const DEFAULT_LAYOUT = 'mix';
const FREE = 2;                                /* 至少空着几户，新来的人才有地方挑 */

/** 第几户 → 第几条街（0 是中心镇） */
export const streetOf = (slot) => (slot < CENTER_HOMES ? 0 : 1 + Math.floor((slot - CENTER_HOMES) / STREET_SPAN));
/** 第几条街本来长什么样（LOOKS 的下标） */
export const streetLook = (s) => 1 + ((s - 1) % (LOOKS.length - 1) + LOOKS.length - 1) % (LOOKS.length - 1);
/** 这条街第一户的号 */
export const firstSlot = (s) => (s < 1 ? 0 : CENTER_HOMES + STREET_SPAN * (s - 1));
const street = (plan, s) => (plan && plan.streets && plan.streets[s]) || {};
export const layoutOf = (plan, s) => (LAYOUTS[street(plan, s).layout] ? street(plan, s).layout : DEFAULT_LAYOUT);
export const streetLookOf = (plan, s) => { const k = street(plan, s).look; return Number.isInteger(k) && k >= 1 && k < LOOKS.length ? k : streetLook(s); };
export const homesIn = (plan, s) => (s < 1 ? CENTER_HOMES : LAYOUTS[layoutOf(plan, s)].homes);
export const slotsOf = (plan, s) => Array.from({ length: homesIn(plan, s) }, (_, i) => firstSlot(s) + i);
/** 这个号有没有房子（不管那条街修了没有） */
export const isHome = (plan, slot) => Number.isInteger(slot) && slot >= 0 && slot <= MAX_SLOT && slot - firstSlot(streetOf(slot)) < homesIn(plan, streetOf(slot));
/** 街名：村长起过就用那个，不然是风景名；同一种风景轮第二遍加个数 */
const NUM = ['', '', '二', '三'];
export const streetName = (plan, s) => (s < 1 ? '中心街' : street(plan, s).name || LOOKS[streetLookOf(plan, s)].name + NUM[Math.min(3, 1 + Math.floor((s - 1) / (LOOKS.length - 1)))] + '街');
/** 门牌：'中心街 3 号'、'枫林街 12 号' */
export const homeNo = (slot) => slot - firstSlot(streetOf(slot)) + 1;
export const homeLabel = (slot, plan) => streetName(plan, streetOf(slot)) + ' ' + homeNo(slot) + ' 号';
/** 现在该修几条街：住得最远的那户要有街，还要空出至少两户；村长提前开了就听村长的。谁算都一样，不用商量 */
export function streetsFor(slots, plan) {
  const used = new Set(slots); let s = 0;
  for (const n of used) s = Math.max(s, streetOf(n));
  s = Math.min(STREET_MAX, Math.max(s, (plan && plan.open) | 0));
  for (; s < STREET_MAX; s++) { let free = 0; for (let k = 0; k <= s; k++) for (const n of slotsOf(plan, k)) if (!used.has(n)) free++; if (free >= FREE) break; }
  return s;
}
/** 修了 streets 条街，一共能住几户 */
export const capacity = (streets, plan) => { let n = 0; for (let s = 0; s <= streets; s++) n += homesIn(plan, s); return n; };
