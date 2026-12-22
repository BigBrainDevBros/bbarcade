/* 跨玩家的东西在规则里的那一半：电车票、帮浇水、捐工程、工程好处、比赛奖、交易行手续费。
   这些都只改“自己”的状态；别人那一半由后端走托管表（见 ARCHITECTURE.md / V2_SPEC.md）。 */
import { ECON, HELP, PROJECTS, PERKS, PRIZES, CONTESTS, ITEMS, LIMITS, SMALL_XP } from '../data/content.js';
import { dayIndex, season, msToNextSeason } from './time.js';
import { deny, needQty, count, give, take, coinsMut, spend, addXp, has, weekOf, rollSeason } from './core.js';
import { applyHelpsMut } from './farm.js';

/** tram {}：坐电车，收车票 */
export function tram(st, a, now, ev) {
  if ((st.coins || 0) < ECON.tramFare) deny('no_coins', '车票要 ' + ECON.tramFare + ' 个铜板');
  coinsMut(st, -ECON.tramFare, ev);
  ev.push({ type: 'tram', fare: ECON.tramFare });
}

/** 帮别人浇一格：扣帮的人 1 体力，一天最多 10 次 */
export function helpCostMut(st, now, ev) {
  const d = dayIndex(now);
  const h = st.helps && st.helps.day === d ? st.helps : { day: d, n: 0 };
  if (h.n >= HELP.daily) deny('help_full', '今天帮了 ' + HELP.daily + ' 次了，明天再来');
  spend(st, HELP.stamina, now, ev);
  st.helps = { day: d, n: h.n + 1 };
  addXp(st, SMALL_XP.help, ev);
  ev.push({ type: 'help_given', left: HELP.daily - h.n - 1 });
}
export { applyHelpsMut };

/** 捐给小城工程：item 是物品 id 或 'coins' */
export function donateDebitMut(st, item, n, ev) {
  if (item === 'coins') { needQty(n, LIMITS.coins); coinsMut(st, -n, ev); return; }
  if (typeof item !== 'string' || !has(ITEMS, item)) deny('bad_item');
  needQty(n, LIMITS.stack);
  if (count(st, item) < n) deny('not_enough');
  take(st, item, n, ev);
}

/** 工程好处只由后端同步（hello、完工时）。不认识的 key 丢掉 */
export function setPerksMut(st, perks, ev) {
  const list = (Array.isArray(perks) ? perks : []).filter((k, i, a) => typeof k === 'string' && has(PERKS, k) && a.indexOf(k) === i);
  const before = JSON.stringify(st.perks || []);
  st.perks = list;
  if (before !== JSON.stringify(list) && ev) ev.push({ type: 'perks', perks: list.slice() });
}

/** 当前要盖的工程（done 是已盖好的 key 列表）；全盖完返回 null */
export function currentProject(done) {
  return PROJECTS.find((p) => !(done || []).includes(p.key)) || null;
}

/** 交易行手续费：卖家付 5%（至少 1）；租着摊位免 */
export function marketFee(total, hasStall) {
  if (hasStall || !(total > 0)) return 0;
  return Math.max(1, Math.round(total * ECON.marketFee));
}

/** 比赛：{ theme, name, what, week, score, endsAt, last: { id, score, claimed } | null } */
export function contestView(state, now) {
  const c = CONTESTS[season(now)];
  const w = weekOf(now);
  const s = state && state.season && typeof state.season === 'object' ? state.season : null;
  let score = 0, last = null;
  if (s && s.id === w) { score = s.score || 0; last = s.last || null; }
  else if (s && s.id === w - 1) last = { id: s.id, score: s.score || 0 };
  if (last) last = { ...last, claimed: !!(s && s.claimed === last.id) };
  return { theme: c.theme, name: c.name, what: c.what, week: w, score, endsAt: now + msToNextSeason(now), last };
}

/** 领上一季的奖：rank 由后端算（城里第几名，从 1 开始）。前三名有铜板，第一名再加奖杯 */
export function claimSeasonMut(st, rank, now, ev) {
  rollSeason(st, now);
  const last = st.season.last;
  if (!last) deny('no_prize');
  if (st.season.claimed === last.id) deny('claimed');
  if (!Number.isInteger(rank) || rank < 1 || rank > PRIZES.coins.length || !(last.score > 0)) deny('no_prize', '上一季没进前三，下一季加油');
  coinsMut(st, PRIZES.coins[rank - 1], ev);
  if (rank === 1) give(st, PRIZES.trophy, 1, ev);
  st.season.claimed = last.id;
  ev.push({ type: 'prize', rank, coins: PRIZES.coins[rank - 1], trophy: rank === 1, week: last.id });
}
