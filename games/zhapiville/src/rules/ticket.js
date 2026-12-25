/* 别的镇的野外：门票，和在那边采过、打过的记录。
   st.pass = { day, towns: { T2: { nodes, mobs } } }：哪天买的票；在那个镇采过哪些点、打过哪些怪（编号和自己镇的一样，得分开记）。
   老存档没有这一栏 = 没有票。每人每天二三级野外采几处、怪身上拿几次，还是各自那一份，去哪个镇都算在一起。
   动作里带 town 才是去别的镇；不带（没刷新的旧网页、SQL 还没开）就是原来那一套，一点没变。 */
import { FARE } from '../data/shop.js';
import { deny, coinsMut } from './core.js';
import { dayIndex } from './time.js';
import { gather } from './wild.js';
import { hunt } from './hunt.js';

const TOWN = /^T[1-9]\d{0,3}$/;
const box = (v) => (v && typeof v === 'object' && !Array.isArray(v) ? v : null);
/** 今天的票：{ T2: { nodes, mobs } }；过了换日就是空的 */
function passes(st, now) { const p = box(st && st.pass); return (p && p.day === dayIndex(now) && box(p.towns)) || {}; }
/** 今天能不能进这个镇的野外：自己镇永远能 */
export function ticketOn(st, town, now) { return !!st && (town === st.town || !!(TOWN.test(town) && Object.prototype.hasOwnProperty.call(passes(st, now), town))); }
/** 看那个镇的点、怪在不在用的状态（nodeView / mobView 直接拿去算） */
export function abroad(st, town, now) {
  if (!st || town === st.town) return st;
  const b = box(passes(st, now)[town]) || {};
  return { ...st, nodes: box(b.nodes) || {}, mobs: box(b.mobs) || {} };
}
/** ticket { town, coins }：买一张今天的票。联网时由库里先记一张、再来扣钱（net/local-v2.js），coins 是实际扣多少 */
export function ticketMut(st, a, now, ev) {
  if (typeof a.town !== 'string' || !TOWN.test(a.town) || a.town === st.town) deny('bad_ticket');
  if (ticketOn(st, a.town, now)) return;                             // 已经有了：不收第二次
  const coins = a.coins === undefined ? FARE : a.coins;
  if (!Number.isSafeInteger(coins) || coins < 0 || coins > FARE) deny('bad_ticket');
  if (coins) coinsMut(st, -coins, ev);
  st.pass = { day: dayIndex(now), towns: { ...passes(st, now), [a.town]: { nodes: {}, mobs: {} } } };
  ev.push({ type: 'ticket', town: a.town, coins });
}
/* 在别的镇采 / 打：把那个镇的记录换上去，跑原来的规则，再换回来。规则半路抛错也不要紧，这份状态会整个丢掉 */
const away = (rule) => (st, a, now, ev) => {
  if (a.town === undefined || a.town === st.town) return rule(st, a, now, ev);
  if (typeof a.town !== 'string' || !ticketOn(st, a.town, now)) deny('no_ticket');
  const keep = { nodes: st.nodes, mobs: st.mobs }, there = abroad(st, a.town, now);
  st.nodes = there.nodes; st.mobs = there.mobs;
  rule(st, a, now, ev);
  st.pass.towns[a.town] = { nodes: st.nodes, mobs: st.mobs };
  st.nodes = keep.nodes; if (keep.mobs === undefined) delete st.mobs; else st.mobs = keep.mobs;
};
export const gatherIn = away(gather), huntIn = away(hunt);
