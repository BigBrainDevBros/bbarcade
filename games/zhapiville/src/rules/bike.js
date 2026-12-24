/* 自行车：每人一辆，平时停在自家灶台左边。
   st.bike = null                          在家，或者正骑着
           | { at, x, y, f, t }            停在外头：哪个地方（'road:1'）、那个地方自己的坐标、车头朝左 1 / 朝右 0、最后一次在它旁边是什么时候
   骑着的时候存档里也算在家：每次打开都从自家门口开始，人回来了，骑着的车也就跟着回来了。
   停在外头、离开满十分钟（BIKE.awayMs）就当它自己回家了：只看时间戳，关着页面也一样算，不用谁来收。
   以前的存档没有这一栏：车就在家，所以老玩家下次进来就有。不花体力、不给东西。 */
import { BIKE, bikeSpot } from '../data/bike.js';
import { deny } from './core.js';

/** 读档时洗一遍：地方不认识、坐标出了边、没有时间的，都当车在家 */
export function goodBike(b) {
  if (!b || typeof b !== 'object' || Array.isArray(b) || !bikeSpot(b.at, b.x, b.y) || !Number.isFinite(b.t) || b.t <= 0) return null;
  return { at: b.at, x: b.x, y: b.y, f: b.f ? 1 : 0, t: b.t };
}

/** 车现在停在外头哪儿（只读）：{ at, x, y, f, t }；在家是 null。时间比现在还晚很多的（改过电脑的钟）也当在家，不然它永远回不来 */
export function bikeView(st, now) {
  const b = goodBike(st && st.bike), gone = b ? now - b.t : 0;
  return b && gone < BIKE.awayMs && gone > -BIKE.awayMs ? b : null;
}

/** bike_park { at, x, y, f }：下车，停在这儿。人还在车旁边时隔一阵再报一次，十分钟就从离开它那会儿算起 */
export function bikePark(st, a, now) {
  if (!bikeSpot(a.at, a.x, a.y)) deny('bad_bike');
  st.bike = { at: a.at, x: a.x, y: a.y, f: a.f ? 1 : 0, t: now };
}
/** bike_ride：骑上，或者停回家里 */
export function bikeRide(st) { st.bike = null; }
