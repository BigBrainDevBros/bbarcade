/* 各家院子的栅栏和院门：长什么样由主人挑（data/yards.js）。
   栅栏、门在地图数据里就有（props 里带 yard: 门牌号 的那些），这里只是换张皮、把门开关一下，不用重搭地图。
   院门关着：别人从外面进不来；自己照走；人已经在院子里的，一样走得出去。 */
import { cleanYard } from '../data/yards.js';

/** 给一户换上他挑的栅栏。region 是他家在的那张地图，mine 是不是自己家。什么都没变返回 false */
export function applyYard(region, slot, yard, mine = false) {
  const y = cleanYard(yard), all = region.yards || (region.yards = new Map()), old = all.get(slot); if (old && old.fence === y.fence && old.shut === y.shut && old.mine === mine) return false;
  all.set(slot, { fence: y.fence, shut: y.shut, mine });
  for (const p of region.map.props) if (p.yard === slot) { p.style = y.fence; if (p.gate) p.shut = y.shut; }
  if (region.touchYards) region.touchYards(); region.touchProps(); return true;
}
