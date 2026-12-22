/* 圣诞礼物：每个账号一份。抽到哪样、领没领过由数据库定（联网时），这里只管把东西放进背包、记一笔。
   存档里：st.xmas = { year, id, ok }。ok = 已经告诉数据库“收到了”（见 net/xmas.js）。
   这几个不是玩家能发的动作，只给后端用（和领比赛奖一样）。 */
import { XMAS } from '../data/content.js';
import { deny, give } from './core.js';

/** 今年领到的礼物：{ id, ok }，没领过是 null */
export function xmasOf(state) {
  const x = state && state.xmas;
  return x && typeof x === 'object' && x.year === XMAS.year && XMAS.gifts.includes(x.id) ? { id: x.id, ok: !!x.ok } : null;
}

/** 现在能不能领：'soon' 还没到 | 'open' 能领 | 'over' 过了 */
export function xmasPhase(now) { return now < XMAS.from ? 'soon' : now < XMAS.until ? 'open' : 'over'; }

export function xmasGiveMut(st, id, ev) {
  if (!XMAS.gifts.includes(id)) deny('bad_item');
  if (xmasOf(st)) deny('xmas_claimed');
  give(st, id, 1, ev);
  st.xmas = { year: XMAS.year, id };
  ev.push({ type: 'xmas_gift', id });
}
/** 这个账号早就领过了（东西在以前那份进度里）：只记一笔，不再给 */
export function xmasMarkMut(st, id) {
  if (!XMAS.gifts.includes(id)) deny('bad_item');
  st.xmas = { year: XMAS.year, id, ok: true };
}
export function goodXmas(x) {
  if (!x || typeof x !== 'object' || Array.isArray(x) || !Number.isInteger(x.year) || typeof x.id !== 'string' || x.id.length > 40) return null;
  return x.ok ? { year: x.year, id: x.id, ok: true } : { year: x.year, id: x.id };
}
