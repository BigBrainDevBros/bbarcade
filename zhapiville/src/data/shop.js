/* 三样和铜板有关的数，都在这一个文件里：
   1. 收购站：同一样东西一天里越卖越便宜（STATION）
   2. 无人小店：什么都卖，贵得要命（LUX、luxPrice）
   3. 别的镇野外的门票（FARE）
   数是照 tools/zv-coins.mjs 算出来的总账定的。 */
import { ITEMS, CROPS, CRAFTS, RECIPES, TAGS, FISH_KIND, FISH_SIZE } from './content.js';

// ---------------------------------------------------------------------------
// 1. 收购站。干活没有上限以后，钓鱼和萝卜就成了没有底的钱袋子：站着不动一直钓，想要多少有多少。
//    所以每样东西每天先按原价收一批（够正常人卖一整天），再往后一档一档降，第二天 04:00 恢复。
//    只看自己卖了多少，和别人无关；换一样东西卖又是原价，逼人换着花样种、换着花样钓。
// ---------------------------------------------------------------------------
export const STATION = {
  full: 1000,                        // 每样东西每天前这么多铜板按原价收（换算成个数，见 stationBatch）
  min: 6, max: 100,                  // 个数最少、最多
  fishMin: 4,                        // 鱼另算最少几条：金鱼一条顶别人一篮子
  cropCells: 120,                    // 作物另算：两整块地还多的收成都按原价，不让种地的人亏种子钱
  steps: [1, 0.75, 0.5, 0.25, 0.05], // 一批一批往下降，最后一档一直用下去
};
/** 敲钟玩一局：给足奖的三局以后，每局还给 5 个，但一天只再给这么多局。不封的话挂着机一直敲，一天能敲出一千多 */
export const PARTY_MORE = 10;

/** 记在哪样东西的账上、算几个：大鱼和巨型鱼跟普通的是同一种鱼，按值几条普通的算，不然一种鱼能拆成三份原价 */
export function stationSlot(id) {
  const k = Object.prototype.hasOwnProperty.call(FISH_KIND, id) ? FISH_KIND[id] : null;
  return k ? { key: k.base, w: FISH_SIZE.grades[k.grade].mul } : { key: id, w: 1 };
}
/** 一批是多少个 */
export function stationBatch(id) {
  const { key } = stationSlot(id), it = ITEMS[key]; if (!it || !it.sell) return STATION.max;
  if (it.cat === 'crop') return STATION.cropCells * CROPS[key].yield;
  return Math.max(it.cat === 'fish' ? STATION.fishMin : STATION.min, Math.min(STATION.max, Math.round(STATION.full / it.sell)));
}
/** 账上已经有 sold 个，下一个给多少 */
export function stationUnit(id, sold) {
  const it = ITEMS[id]; if (!it || !it.sell) return 0;
  const k = Math.min(STATION.steps.length - 1, Math.floor(Math.max(0, sold) / stationBatch(id)));
  return Math.max(1, Math.round(it.sell * STATION.steps[k]));
}
/** 账上已经有 sold 个，再卖 n 个一共给多少 */
export function stationSum(id, sold, n) {
  const B = stationBatch(id), { w } = stationSlot(id), last = (STATION.steps.length - 1) * B; let sum = 0, at = Math.max(0, sold);
  while (n > 0) { const k = at >= last ? n : Math.min(n, Math.ceil((B - (at % B)) / w)); sum += k * stationUnit(id, at); at += k * w; n -= k; }
  return sum;
}

// ---------------------------------------------------------------------------
// 2. 无人小店：种子、作物、鱼、菜、木石矿、布线、工具、剑、鞋、衣服帽子、家具都卖，贵得要命。
//    价钱不手写：先算这样东西正常值多少（luxWorth），再乘一个很大的倍数。以后加了新东西自动就有价、自动就卖。
//    倍数往大了定：买来转手卖、买原料做成成品卖，都连本钱的零头也回不来（tests/zhapiville-eve-shop.mjs 把每条路都走一遍）。
// ---------------------------------------------------------------------------
export const LUX = {
  times: [25, 30, 40],               // 普通、少见、稀罕
  make: 1.25,                        // 要手艺做的：原料钱再加两成半手工费（正常价比这个高就按正常价）
  rareAt: 250, treasureAt: 700,      // 正常价值到了这个数，就算少见 / 稀罕
  not: ['f_bed', 'f_wardrobe', 'f_trophy'],   // 床和衣柜人人自带、搬不走；奖杯是比出来的
  cats: ['seed', 'crop', 'food', 'fish', 'forage', 'material', 'gear', 'cloth', 'furniture'],   // 手上的基本工具（tool）和破靴子（junk）不卖
};
const own = (o, k) => Object.prototype.hasOwnProperty.call(o, k);
/** 这家店卖不卖它。节日的、奖杯、送不掉的（绑定）、任务和故事里的都没有收购价或者带记号，一律不卖 */
export function luxSells(id) {
  if (typeof id !== 'string' || !own(ITEMS, id)) return false;
  const it = ITEMS[id];
  return LUX.cats.includes(it.cat) && !LUX.not.includes(id) && it.sell > 0 && !it.xmas && !it.bound && !it.quest && !it.story;
}
/* 做它要的原料：做法表里有就按最便宜的一种做法算 */
const MADE = new Map();
for (const [id, r] of Object.entries(RECIPES)) MADE.set(id, [{ in: r.in, n: 1 }]);
for (const r of Object.values(CRAFTS)) MADE.set(r.out.id, (MADE.get(r.out.id) || []).concat({ in: r.in, n: r.out.n }));
/** 正常值多少铜板：标价、收购价、种子铺价、（原料 + 手工）里最高的那个 */
export function luxWorth(id, deep = 0) {
  if (!own(ITEMS, id)) return 0;
  const it = ITEMS[id]; let w = Math.max(it.value || 0, it.sell || 0, it.buy || 0);
  if (deep < 6) for (const m of MADE.get(id) || []) w = Math.max(w, m.in.reduce((a, q) => a + q.n * (q.id ? luxWorth(q.id, deep + 1) : cheapest(q.tag, deep + 1)), 0) * LUX.make / m.n);
  return w;
}
const cheapest = (tag, deep) => (TAGS[tag] ? Math.min(...TAGS[tag].ids.map((x) => luxWorth(x, deep))) : 0);
/** 0 普通、1 少见、2 稀罕。巨型鱼不管多便宜都算稀罕 */
export function luxTier(id) {
  const w = luxWorth(id), k = own(FISH_KIND, id) ? FISH_KIND[id].grade : 0;
  return w >= LUX.treasureAt || k === 2 ? 2 : w >= LUX.rareAt || k === 1 ? 1 : 0;
}
const PRICE = new Map();
/** 店里卖多少。往上取个整数，看着像个标价 */
export function luxPrice(id) {
  if (!luxSells(id)) return 0;
  if (!PRICE.has(id)) { const p = luxWorth(id) * LUX.times[luxTier(id)], q = p < 1000 ? 10 : p < 10000 ? 100 : 500; PRICE.set(id, Math.ceil(p / q) * q); }
  return PRICE.get(id);
}

// ---------------------------------------------------------------------------
// 3. 门票：去别的镇的野外。一张管一个镇、管到换日（04:00），自己镇永远不要票。
//    2400：正常玩一天能赚一万多，去一趟花掉五分之一；在那边从头到尾采一圈能卖两千左右，光靠卖是挣不回票钱的。
// ---------------------------------------------------------------------------
export const FARE = 2400;
