/* 规则内部共用的小工具：出错、克隆、校验、背包、经验。
   这里的函数要么是只读的，要么只改“已经克隆出来的那份”状态（名字以 mut 结尾或在 apply 内部用）。 */
import {
  ITEMS, FOOD, XP_FULL, HEART_UP, HUNT, PLOT, LIMITS, LEVELS, PERKS, CONTESTS, CRAFT_KINDS, MASTERY, TRIAL, CRAFT_UP,
} from '../data/content.js';
import { dayIndex, season, msToNextDay } from './time.js';
import { next } from './rng.js';

// ---------------------------------------------------------------------------
// 出错：每个出错分支都给一个稳定的 code（程序看）和一句中文短句（玩家看）
// ---------------------------------------------------------------------------
export const MSG = {
  bad_state: '存档坏了，刷新一下试试',
  xmas_claimed: '今年的礼物已经领过了',
  bad_time: '时间不对，刷新一下试试',
  bad_action: '这个操作不认识',
  bad_cell: '这里不是你的地',
  bad_item: '没有这种东西',
  bad_qty: '数量不对',
  no_coins: '铜板不够',
  not_enough: '东西不够',
  bag_full: '背包里放不下了',
  rich: '铜板太多，放不下了',
  not_tilled: '先锄地',
  already_tilled: '这块已经锄过了',
  occupied: '这里已经种了东西',
  not_seed: '这不是种子',
  not_in_season: '这个季节种不了',
  already_wet: '已经浇过了',
  no_crop: '这里没种东西',
  not_ripe: '还没熟呢',
  nothing_here: '这里没什么可铲的',
  bad_node: '这里采不了东西',
  node_cooldown: '还没长回来',
  bad_spot: '这里钓不了鱼',
  fishing_busy: '已经在钓了',
  not_fishing: '你没在钓鱼',
  bad_token: '这一竿不算数',
  bad_quality: '数据不对',
  bad_recipe: '没有这道菜',
  missing_ingredients: '材料不够',
  not_food: '这个不能吃',
  not_sold_here: '这里不卖这个',
  cant_sell: '这个不收',
  bad_look: '外观选项不对',
  bad_name: '名字不行',
  bad_bike: '车停不到那儿',
  bad_yard: '没有这种栅栏',
  // 完整版
  need_craft: '要精通这门手艺才行',
  craft_max: '这门手艺已经升满了',
  no_points: '还没有升级机会，再升几级就有了',
  pick_first: '先免费选满两门手艺，再用升级机会学别的',
  bad_crafts: '手艺选得不对',
  same_crafts: '没有变化',
  crafts_today: '今天已经改过手艺了，明天再来',
  no_trial: '体验日已经过完了',
  locked_look: '这件还没解锁',
  not_wearable: '这个不能穿',
  need_kit: '要有野外工具包才能来这里',
  wild_full: '今天采够了，明天再来',
  bad_spot_home: '这里放不下', pet_corner: '这儿是小动物的角落',
  not_furniture: '这不是家具',
  fixed: '床和衣柜不能收',
  home_full: '家里摆满了',
  bad_index: '没有这件家具',
  no_prize: '上一季没有奖可领',
  claimed: '已经领过了',
  taken: '被人抢先了',
  // 跨玩家的（后端用，local 和服务器同一套说法）
  stall_taken: '这个摊位有人了',
  has_stall: '你已经租着一个摊位了',
  bad_slot: '没有这个摊位',
  no_user: '没有叫这个名字的人',
  already: '已经是好友了',
  friends_full: '好友最多 30 个',
  self: '不能加自己',
  not_friend: '不是好友',
  empty: '写点什么吧',
  too_fast: '一分钟只能发一条',
  bad_words: '这句话不能写，换个说法',
  no_note: '这条留言没了',
  not_mine: '只能删自己的',
  signed_today: '今天已经给这家留过言了',
  own_book: '自己的留言本不用签',
  no_home: '找不到这户人家',
  no_cell: '这格不是地',
  not_dry: '这格不用浇',
  helped_cell: '这格你帮过了',
  project_done: '工程都盖完了',
  not_needed: '工程不要这个',
  enough: '这样东西已经够了',
  // 采矿、打怪
  bad_mob: '这里没有这只怪',
  mob_gone: '这只怪已经被打跑了，等它回来',
  too_fast_hunt: '打得太快了，歇口气',
  // 蛋和小动物、敲钟
  no_egg: '窝里现在没有蛋',
  fed: '今天喂过了，它们饱饱的', no_pet: '家里还没有小动物', no_petfood: '包里没有能喂的',
  patted: '今天摸过了，明天再来',
  not_warm: '还不够热',
  bad_egg: '没有这种蛋',
  eggs_full: '排着队的蛋够多了',
  bad_pet: '没有这只小动物',
  no_letter: '这封信还没寄到',
  no_gift: '今天的已经拿过了',
  bad_ticket: '这张票买不了',
  no_ticket: '要今天的门票，去野外门口买',
  bad_party: '这一局不算数',
  party_soon: '上一局刚完，歇一下',
};

export function fail(code, msg) {
  return { ok: false, error: { code, msg: msg || MSG[code] || '不行' } };
}

/** 规则里用的“抛错”：深处直接 throw，apply 外层接住变成 { ok:false } */
export class RuleError extends Error {
  constructor(code, msg) {
    super(code);
    this.code = code;
    this.msg = msg || MSG[code] || '不行';
  }
}
export function deny(code, msg) {
  throw new RuleError(code, msg);
}

// 状态保证能 JSON 序列化，所以 JSON 克隆够用，三个运行环境都一样，还顺手丢掉 undefined
export function clone(st) {
  return JSON.parse(JSON.stringify(st));
}

// ---------------------------------------------------------------------------
// 校验
// ---------------------------------------------------------------------------
const own = (o, k) => o != null && Object.prototype.hasOwnProperty.call(o, k);
export const isItem = id => typeof id === 'string' && own(ITEMS, id);
export const has = own;

/** 正整数（1..max），不接受 1.5、'3'、NaN、Infinity */
export function needQty(n, max = LIMITS.perAction) {
  if (!Number.isSafeInteger(n) || n < 1 || n > max) deny('bad_qty');
  return n;
}

export function needCell(x, y) {
  if (!Number.isInteger(x) || !Number.isInteger(y) || x < 0 || y < 0 || x >= PLOT.w || y >= PLOT.h) deny('bad_cell');
  return x + ',' + y;
}

export function needItem(id) {
  if (!isItem(id)) deny('bad_item');
  return id;
}

// ---------------------------------------------------------------------------
// 背包和铜板（改克隆出来的状态）
// ---------------------------------------------------------------------------
export function count(st, id) {
  const n = st.inv && own(st.inv, id) ? st.inv[id] : 0;
  return Number.isSafeInteger(n) && n > 0 ? n : 0;
}

export function give(st, id, n, events) {
  if (!isItem(id)) deny('bad_item');
  const have = count(st, id);
  if (have + n > LIMITS.stack) deny('bag_full');
  st.inv[id] = have + n;
  if (events) events.push({ type: 'item', id, n });
}

/** 做 n 份、每份有 p 的机会多一份：这次多几份。p 是 0 就不掷随机数（没升过级的人，随机数的用法和以前一样）。
 *  一批只掷一次：整数部分一定给，零头掷。背包装不下就不多给，不能因为多出来的那份做不成。 */
export function extraMut(st, n, p, id) {
  if (!(p > 0)) return 0;
  const want = n * p;
  const base = Math.floor(want + 1e-9);
  const more = base + (next(st) < want - base ? 1 : 0);
  return Math.max(0, Math.min(more, LIMITS.stack - count(st, id) - n));
}

export function take(st, id, n, events) {
  const have = count(st, id);
  if (have < n) deny('not_enough');
  if (have === n) delete st.inv[id];
  else st.inv[id] = have - n;
  if (events) events.push({ type: 'item', id, n: -n });
}

export function coinsMut(st, n, events) {
  const c = (Number.isSafeInteger(st.coins) ? st.coins : 0) + n;
  if (c < 0) deny('no_coins');
  if (c > LIMITS.coins) deny('rich');
  st.coins = c;
  if (events && n !== 0) events.push({ type: 'coins', n });
}

// ---------------------------------------------------------------------------
// 等级、“吃饱了”、经验有几倍
// ---------------------------------------------------------------------------
export function levelOf(xp) {
  let lv = 1;
  for (let i = 1; i < LEVELS.length; i++) if ((xp || 0) >= LEVELS[i]) lv = i + 1;
  return lv;
}

/** 经验条要用的：{ level, xp, from, to, k }。to = 下一级要累计到多少（满级是 null），k = 这一级走了几成 */
export function levelInfo(xp) {
  xp = Number.isFinite(xp) && xp > 0 ? xp : 0;
  const level = levelOf(xp);
  const from = LEVELS[level - 1];
  const to = level < LEVELS.length ? LEVELS[level] : null;
  return { level, xp, from, to, k: to === null ? 1 : (xp - from) / (to - from) };
}

/** 在野外有多少血（2 点一颗心）：5 颗，升到 HEART_UP 那几级各多一颗。血量不进存档，只有浏览器用 */
export function maxHp(st) {
  const lv = levelOf(st && st.xp);
  return HUNT.hp + 2 * (lv < HEART_UP.from ? 0 : 1 + Math.floor((lv - HEART_UP.from) / HEART_UP.every));
}

/** 吃一份东西：{ hearts 在野外回几颗心, ms 能饱多久 } */
export function foodOf(id) {
  const fill = (own(ITEMS, id) && ITEMS[id].fill) || 0;
  return { hearts: fill ? Math.max(1, Math.round(fill / FOOD.fillPerHeart)) : 0, ms: fill * FOOD.msPerFill };
}
/** 还饱着吗：null 或 { from, until, left, k 还剩几成 }。st.full = { from 从什么时候算, until 饱到什么时候 }，以前的存档没有 → 没吃 */
export function fullView(st, now) {
  const f = st && st.full;
  if (!f || typeof f !== 'object' || !Number.isFinite(f.until) || f.until <= now) return null;
  const until = Math.min(f.until, now + FOOD.maxMs);            // 改过电脑时间、存档写坏了：最多也就是攒满
  const from = Number.isFinite(f.from) && f.from <= now ? f.from : now;
  return { from, until, left: until - now, k: Math.min(1, (until - now) / Math.max(1, until - from)) };
}
/** 现在经验几倍：吃饱了多两成，钟楼盖好了全镇再多一成 */
export function xpRate(st, now) {
  return 1 + (fullView(st, now) ? FOOD.xp : 0) + perkSum(st, 'xp');
}

// ---------------------------------------------------------------------------
// 完整版：专精、工具、工程好处、比赛
// ---------------------------------------------------------------------------
/** 精通了这门手艺没有。体验日里 CRAFT_KINDS 的每一门都算精通。
 *  now 可以不传：规则里 apply 一开头已经把过期的体验日结束掉了，不传也准；界面想更准就传 now。 */
export function masters(st, kind, now) {
  if (!st) return false;
  if (own(CRAFT_KINDS, kind) && trialOn(st, now)) return true;
  return ownsCraft(st, kind);
}

// 手艺的级数只有一种数法：0 级 = 没学过，1 级 = 学会了（免费选的两门，或者花一次升级机会学的），往上每升一次加一级，最多 CRAFT_UP.max + 1 级。
//   st.crafts   免费选的两门（可以花铜板换）
//   st.learned  花升级机会学会的，不占那两门，换手艺也换不掉。单独放一栏：以前的版本不认识它，读进来再存回去还在；放进 crafts 会被它截掉
//   st.craftUp  学会以后又升了几次（换掉的手艺也记着）
/** 会不会这门手艺（体验日不算） */
export function ownsCraft(st, kind) {
  return !!st && ((Array.isArray(st.crafts) && st.crafts.includes(kind)) || learnedOf(st).includes(kind));
}
/** 花升级机会学会的几门 */
export function learnedOf(st) { return st && Array.isArray(st.learned) ? st.learned : []; }
/** 会的所有手艺：免费选的在前，学来的在后 */
export function ownCrafts(st) {
  const picks = st && Array.isArray(st.crafts) ? st.crafts : [];
  return picks.concat(learnedOf(st).filter((k) => !picks.includes(k)));
}
/** 这门手艺几级：0 = 没学过 */
export function craftLevel(st, kind) { return ownsCraft(st, kind) ? 1 + keptStars(st, kind) : 0; }
/** 用一次机会以后是几级（换掉过的手艺以前升的还在，学回来就接着算） */
export function craftNext(st, kind) { return ownsCraft(st, kind) ? 2 + keptStars(st, kind) : 1 + keptStars(st, kind); }

/** 这门手艺学会以后又升了几次，好处按这个算。只有会的才算（换掉的先放着不算，体验日也不送）。 */
export function craftStars(st, kind) {
  if (!ownsCraft(st, kind)) return 0;
  return keptStars(st, kind);
}
/** 升过几次，不管现在会不会（换掉的手艺也记着） */
export function keptStars(st, kind) {
  const u = st && st.craftUp;
  const n = u && typeof u === 'object' && own(u, kind) ? u[kind] : 0;
  return Number.isInteger(n) && n > 0 ? Math.min(CRAFT_UP.max, n) : 0;
}
/** 职业升级的机会：{ earned 一共得过几次, used, left, nextAt 下一次在几级（没有了是 null） } */
export function upPoints(st) {
  const lv = levelOf(st && st.xp);
  const earned = Math.floor(lv / CRAFT_UP.every);
  const used = Object.keys(CRAFT_KINDS).reduce((s, k) => s + keptStars(st, k), learnedOf(st).length);
  const nextAt = (earned + 1) * CRAFT_UP.every;
  return { earned, used, left: Math.max(0, earned - used), nextAt: nextAt <= LEVELS.length ? nextAt : null };
}
/** 现在能升的手艺：会的、没升满的在前，没学过的在后（0 级到 1 级）。
 *  免费的两门还没选满就先不给升：能白拿的，不该花机会去学。 */
export function canUpgrade(st) {
  if (!st || !Array.isArray(st.crafts) || st.crafts.length < MASTERY.max || !upPoints(st).left) return [];
  const mine = ownCrafts(st);
  return mine.concat(Object.keys(CRAFT_KINDS).filter((k) => !mine.includes(k))).filter((k) => own(CRAFT_KINDS, k) && (!mine.includes(k) || keptStars(st, k) < CRAFT_UP.max));
}

// ---------------------------------------------------------------------------
// 体验日（数据见 content.js 的 TRIAL）。state.trial = { day, done, got, over? }：
//   day 体验日最后一天的 dayIndex；done 做完的步骤 id；got 碰到过的条件（'步骤:第几条'）；over 结束了（留着给信里看做过哪些）。
//   老存档没有这个字段 → null，永远没有体验日。
// ---------------------------------------------------------------------------
/** 体验日还开着没有（不传 now 就只看有没有结束的记号） */
export function trialOn(st, now) {
  const t = st && st.trial;
  if (!t || typeof t !== 'object' || t.over) return false;
  return now === undefined || dayIndex(now) <= t.day;
}
/** 新号的体验日：今天；离换日不到 lateMs 就顺延到明天 */
export function newTrial(now) {
  const d = dayIndex(now);
  return { day: msToNextDay(now) < TRIAL.lateMs ? d + 1 : d, done: [], got: [] };
}
export function endTrialMut(st, why, ev) {
  if (!st.trial || st.trial.over) return;
  st.trial.over = true;
  if (ev) ev.push({ type: 'trial_end', why });
}
/** 过了体验日最后一天就结束（apply 每个动作开头调一次） */
export function expireTrialMut(st, now, ev) {
  if (st.trial && !st.trial.over && dayIndex(now) > st.trial.day) endTrialMut(st, 'day', ev);
}
function matches(e, m) {
  for (const k of Object.keys(m)) {
    if (k === 'not') { if (m.not && Object.keys(m.not).every((q) => e[q] === m.not[q])) return false; continue; }
    if (e[k] !== m[k]) return false;
  }
  return true;
}
/** 动作成功以后：看这次的事件碰到了哪些体验步骤，做完一步发 trial_step，全做完再发 trial_all */
export function trackTrialMut(st, ev) {
  const t = st.trial;
  if (!t || t.over || !ev.length) return;
  const added = [];
  for (const step of TRIAL.steps) {
    if (t.done.includes(step.id)) continue;
    step.need.forEach((m, i) => {
      const key = step.id + ':' + i;
      if (!t.got.includes(key) && ev.some((e) => matches(e, m))) t.got.push(key);
    });
    if (step.need.every((m, i) => t.got.includes(step.id + ':' + i))) {
      t.done.push(step.id);
      t.got = t.got.filter((k) => !k.startsWith(step.id + ':'));
      added.push(step.id);
    }
  }
  for (const id of added) ev.push({ type: 'trial_step', id, done: t.done.length, of: TRIAL.steps.length });
  if (added.length && t.done.length >= TRIAL.steps.length) ev.push({ type: 'trial_all' });
}
/** 背包里有这件好工具（放着就生效，不消耗） */
export function hasGear(st, id) { return count(st, id) > 0; }
/** 全城工程的好处：把已盖好的工程里某一项加起来（乘法项见 perkMul） */
export function perkSum(st, key) {
  let t = 0;
  for (const p of (st && Array.isArray(st.perks) ? st.perks : [])) if (own(PERKS, p) && typeof PERKS[p][key] === 'number') t += PERKS[p][key];
  return t;
}
export function perkMul(st, key) {
  let t = 1;
  for (const p of (st && Array.isArray(st.perks) ? st.perks : [])) if (own(PERKS, p) && typeof PERKS[p][key] === 'number') t *= PERKS[p][key];
  return t;
}
/** 第几周（= 第几季，比赛按这个分） */
export function weekOf(now) { return Math.floor(dayIndex(now) / 7); }
/** 换季了就把分数清零，上一季的分数留在 last 里等着领奖 */
export function rollSeason(st, now) {
  const w = weekOf(now);
  const cur = st.season && typeof st.season === 'object' ? st.season : null;
  if (cur && cur.id === w) return;
  st.season = { id: w, score: 0, last: cur && cur.id === w - 1 ? { id: cur.id, score: cur.score || 0 } : null, claimed: cur ? cur.claimed ?? null : null };
}
/** 比赛记分：只有这一季的主题对得上才加 */
export function bumpContest(st, theme, n, now) {
  if (!n) return;
  const c = CONTESTS[season(now)];
  if (!c || c.theme !== theme) return;
  rollSeason(st, now);
  st.season.score += n;
}

/** 加经验。events.rate = 这一下经验几倍（动作开头由 xpRate 算好）；经验都是一两点的小数目，零头攒在 st.xpBit 里，凑够 1 再给 */
export function addXp(st, n, events) {
  if (!n) return;
  const rate = events && events.rate > 0 ? events.rate : 1;
  if (rate !== 1) {
    const v = n * rate + (st.xpBit || 0);
    n = Math.floor(v + 1e-6);
    st.xpBit = Math.max(0, Math.round((v - n) * 1e6) / 1e6);
    if (!n) return;
  }
  const before = levelOf(st.xp);
  st.xp = (st.xp || 0) + n;
  const after = levelOf(st.xp);
  if (events) events.push({ type: 'xp', n });
  if (after > before && events) events.push({ type: 'levelup', level: after });
}

/** 只花时间就能一直重复的那几件事（XP_FULL）走这里：一天前 N 次给满，往后只给一点点。
 *  st.xpDay = { day, water, plant, help, fish } 今天各做了几次，以前的存档没有 → 从 0 数 */
export function addXpDaily(st, kind, n, now, events) {
  const t = xpDayMut(st, now);
  const k = t[kind] = (Number.isSafeInteger(t[kind]) && t[kind] > 0 ? t[kind] : 0) + 1;
  if (k <= XP_FULL[kind]) return addXp(st, n, events);
  const rate = events.rate;
  events.rate = (rate > 0 ? rate : 1) * XP_FULL.rest;
  addXp(st, n, events);
  events.rate = rate;
}
export function xpDayMut(st, now) {
  const day = dayIndex(now);
  if (!st.xpDay || typeof st.xpDay !== 'object' || st.xpDay.day !== day) st.xpDay = { day };
  return st.xpDay;
}

export function stat(st, key, n = 1) {
  st.stats = st.stats || {};
  st.stats[key] = (st.stats[key] || 0) + n;
}
