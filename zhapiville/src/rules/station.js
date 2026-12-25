/* 收购站今天的价：st.station = { day, n: { 物品: 今天卖了几个 } }（大鱼记在普通鱼的账上，见 stationSlot）。老存档没有这一栏，就当今天还没卖过。 */
import { stationSum, stationUnit, stationBatch, stationSlot } from '../data/shop.js';
import { ITEMS } from '../data/content.js';
import { dayIndex } from './time.js';
import { has } from './core.js';

export function soldToday(st, id, now) {
  const { key } = stationSlot(id), s = st && st.station, n = s && typeof s === 'object' && s.day === dayIndex(now) && s.n && typeof s.n === 'object' && has(s.n, key) ? s.n[key] : 0;
  return Number.isFinite(n) && n > 0 ? n : 0;
}
/** 界面和规则都问它：{ coins 卖 n 个一共给多少, unit 这会儿一个多少, base 原价, left 原价还收几个, key 记在谁的账上, w 一个算几个 }。
 *  ahead = 同一笔账上排在它前头、这次一起卖的有多少（界面算合计用：普通的和大的是同一种鱼） */
export function stationQuote(st, id, n, now, ahead = 0) {
  const it = has(ITEMS, id) ? ITEMS[id] : null; if (!it || !it.sell) return { coins: 0, unit: 0, base: 0, left: 0, key: id, w: 1 };
  const sold = soldToday(st, id, now) + ahead;
  return { coins: stationSum(id, sold, n), unit: stationUnit(id, sold), base: it.sell, left: Math.max(0, Math.ceil((stationBatch(id) - sold) / stationSlot(id).w)), ...stationSlot(id) };
}
export function stationMarkMut(st, id, n, now) {
  const { key, w } = stationSlot(id), day = dayIndex(now), sold = soldToday(st, id, now);
  if (!st.station || st.station.day !== day || !st.station.n || typeof st.station.n !== 'object') st.station = { day, n: {} };
  st.station.n[key] = sold + n * w;
}
