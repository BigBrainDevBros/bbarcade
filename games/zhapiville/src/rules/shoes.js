/* 小城 · 跑鞋。鞋子就是背包里的东西（inv 里一个数），不用存别的：有就穿着，自动穿最好的那双。
   跑多快只在浏览器里用（走路不经过规则），这里只管“穿的是哪双、跑起来是走路的几倍”。 */
import { MOVE, SHOES } from '../data/content.js';
import { count } from './core.js';

/** 现在穿的鞋：背包里最好的那双（没有就是 null） */
export function shoesOf(state) {
  let best = null;
  for (const [id, w] of Object.entries(SHOES)) if (count(state || {}, id) > 0 && (!best || w.tier > SHOES[best].tier)) best = id;
  return best;
}
/** 按住 Shift 是走路的几倍 */
export function runOf(state) {
  const id = shoesOf(state);
  return id ? SHOES[id].run : MOVE.jog;
}
