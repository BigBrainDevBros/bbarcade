/* 村庄等级和它带来的东西：几档史莱姆、小活动、面包房、集市棚、许愿。
   等级不单独存：自己镇的从 state.perks（修好的工程，后端按捐献的账同步）数出来；别的镇的由后端盖在动作上（a.lv）。
   活动按“镇 + 哪一天 + 等级”算，和谁算、什么时候算都没关系，所以不用服务器，大家看到的一样。 */
import { has, deny, give, take, count, addXp, perkSum } from './core.js';
import { dayIndex, season } from './time.js';
import { hashStr, next, nextInt } from './rng.js';
import { TIERS, TIER_DROPS, EVENT_MOBS, EVENTS, EVENT_DAYS, EVENT_NUM, SWAPS, WISHES, NIGHT, MORE_PROJECTS } from '../data/village.js';

export const VILLAGE_MAX = 4 + MORE_PROJECTS.length;
const clamp = (n) => Math.max(1, Math.min(VILLAGE_MAX, n));
/** 修好了几项 → 几级 */
export const levelFor = (doneCount) => clamp(1 + (doneCount | 0));
/** 自己这个镇几级 */
export const villageLevel = (st) => levelFor(st && Array.isArray(st.perks) ? st.perks.length : 0);
const hourOf = (now) => ((now / 3600000 + 8) % 24 + 24) % 24;
export const isNight = (now) => { const h = hourOf(now); return h >= NIGHT[0] || h < NIGHT[1]; };

// ------------------------------------------------------------------ 史莱姆分档
/** 这个等级最高出到第几档 */
export function tierOf(level) { let t = 0; for (let i = 1; i < TIERS.length; i++) if (level >= TIERS[i].from) t = i; return t; }
/** 第 n 个刷新点出第几档：四个里头一个永远是最软的、一个低一档，新来的人在高等级的镇外也有得打 */
export function mobTier(kind, n, level) {
  if (!has(TIER_DROPS, kind)) return 0;
  const t = tierOf(level);
  return n % 4 === 3 ? 0 : n % 4 === 2 ? Math.max(0, t - 1) : t;
}
/** 某一档的数：0 档原样交回去 */
export function tierDef(kind, tier, def) {
  if (!tier || !has(TIER_DROPS, kind) || !TIERS[tier]) return def;
  const t = TIERS[tier];
  return { ...def, name: t.crown + def.name, hp: Math.round(def.hp * t.hp), atk: def.atk + t.atk, xp: def.xp + t.xp, tier };
}
/** 'm1:mini:3' 这种活动里才有的怪 → 和 parseMob 一样的形状 */
export function eventMob(level, kind, n) {
  if (level !== 1 || !has(EVENT_MOBS, kind) || n >= EVENT_MOBS[kind].count) return null;
  return { level, kind, n, def: EVENT_MOBS[kind].def, event: EVENT_MOBS[kind].ev };
}
/** 今天这个镇外多出来的怪：[{ id, kind }]（不在那一阵里就是空的） */
export function eventMobs(town, now, level) {
  const e = eventNow(town, now, level); if (!e) return [];
  const out = [];
  for (const [kind, m] of Object.entries(EVENT_MOBS)) if (m.ev === e) for (let i = 0; i < m.count; i++) out.push({ id: 'm1:' + kind + ':' + i, kind });
  return out;
}
/** hunt 里用：这只怪是哪一档、该不该有。动作里没写 tier 的（没刷新的旧网页）就是 0 档，照旧。
 *  报高了的一律不认：最高只到这个镇、这个刷新点该有的那一档。 */
export function villageMob(st, a, p, now) {
  const level = Number.isInteger(a.lv) ? clamp(a.lv) : villageLevel(st);
  const town = typeof a.town === 'string' && a.town ? a.town : st.town;
  if (p.event) { if (eventNow(town, now, level) !== p.event) deny('bad_mob'); return p.def; }
  if (a.tier === undefined || a.tier === 0) return p.def;
  if (!Number.isInteger(a.tier) || a.tier < 0 || a.tier > mobTier(p.kind, p.n, level)) deny('bad_mob');
  return tierDef(p.kind, a.tier, p.def);
}
/** 活动怪的掉落：只有料，不占每天的次数，也没有铜板 */
export function eventDrop(st, a, p, ev) {
  for (const [id, n] of p.def.drop) give(st, id, n, ev);
  ev.push({ type: 'hunt', mob: a.mob, kind: p.kind, n: p.def.drop[0][1], id: p.def.drop[0][0], coins: 0, rare: p.def.drop[1] ? p.def.drop[1][0] : null });
}
/** 高一档的怪多掷一次料 → 掉了什么（没有是 null）。0 档不掷，随机数的用法和从前一样 */
export function tierDrop(st, p, ev) {
  const d = p.def.tier ? TIER_DROPS[p.kind][p.def.tier] : null;
  if (!d || next(st) >= d[2]) return null;
  give(st, d[0], d[1], ev); return d[0];
}

// ------------------------------------------------------------------ 小活动
/* 村长一周能挑一天开一种小活动（net/mayor.js 从库里取来放在这儿）。没有就是 null，照日子算 */
let fest = null;
export const setFest = (f) => { fest = f && Number.isInteger(f.day) && has(EVENTS, f.kind) ? { day: f.day, kind: f.kind } : null; };
/** 某个镇、第 day 天、几级的时候是什么活动（没有是 null）。
 *  一周七天按哈希排个队，等级越高取得越多：升了级只会多出几天，原来有的那几天还在。一周里不重样。 */
export function eventOf(town, day, level) {
  level = clamp(level);
  if (fest && fest.day === day && EVENTS[fest.kind].from <= level) return fest.kind;      // 村长挑的那天
  const week = Math.floor(day / 7), dow = day - week * 7, key = 'ev:' + town + ':' + week;
  const rank = [0, 1, 2, 3, 4, 5, 6].map((d) => [hashStr(key + ':d' + d), d]).sort((x, y) => x[0] - y[0] || x[1] - y[1]).map((x) => x[1]);
  const on = rank.slice(0, EVENT_DAYS[level]);
  if (!on.includes(dow)) return null;
  const used = [];
  for (let d = 0; d <= dow; d++) {
    if (!on.includes(d)) continue;
    let best = null, bh = -1;
    for (const k of Object.keys(EVENTS)) { if (EVENTS[k].from > level || used.includes(k)) continue; const h = hashStr(key + ':' + d + ':' + k); if (h > bh) { bh = h; best = k; } }
    used.push(best);
  }
  return used[used.length - 1] || null;
}
/** 这一刻正在进行的活动（白天的一整天都算，晚上的到点才算） */
export function eventNow(town, now, level) {
  const k = eventOf(town, dayIndex(now), level); if (!k) return null;
  return inHours(k, now) ? k : null;
}
function inHours(k, now) {
  const w = EVENTS[k].h; if (!w) return true;
  let h = hourOf(now); if (h < 4) h += 24;             // 一天从 04:00 开始：半夜两点还算昨天，记成 26 点
  return h >= w[0] && h < w[1];
}
/** 界面用：{ kind, name, say, on } | null */
export function eventView(town, now, level) {
  const k = eventOf(town, dayIndex(now), level);
  return k ? { kind: k, name: EVENTS[k].name, say: EVENTS[k].say, on: inHours(k, now) } : null;
}
/** 观星台：从今天起七天的活动 [kind | null] × 7 */
export function forecast(town, now, level) { const d = dayIndex(now); return [0, 1, 2, 3, 4, 5, 6].map((i) => eventOf(town, d + i, level)); }
const mine = (st, now) => eventNow(st.town, now, villageLevel(st));

// ------------------------------------------------------------------ 插在别的规则里的几处
/** 这种菜现在能不能长：当季，或者镇上有温室（冬天也能种夏天的） */
export function inSeason(def, now, st) {
  const s = season(now);
  return def.seasons.includes(s) || (s === 'winter' && perkSum(st, 'green') > 0 && def.seasons.includes('summer'));
}
/** 刚种下就长了几成（丰收日） */
export const headStart = (st, growMs, now) => (mine(st, now) === 'harvest' ? Math.floor(growMs * EVENT_NUM.harvest) : 0);
/** 采东西多几个（萤火虫夜、矿光日）。只管一级野外：二三级野外的东西贵，全镇抢着采 */
const EXTRA = { firefly: ['bush', 'mushroom', 'herb', 'flower'], ore: ['rock', 'copper', 'iron'] };
export function gatherPlus(st, p, now) { const e = mine(st, now); return p.level === 1 && e && has(EXTRA, e) && EXTRA[e].includes(p.kind) ? 1 : 0; }
/** 好鱼的权重乘几倍：灯塔（夜里）、大帆船、渔汛。加在一起最多两倍 */
export function fishPlus(st, rarity, now) {
  if (!st || rarity === 'common' || rarity === 'junk') return 1;
  let k = 1;
  if (perkSum(st, 'nightFish') && isNight(now)) k *= perkSum(st, 'nightFish');
  if (perkSum(st, 'rareFish') && rarity !== 'uncommon') k *= perkSum(st, 'rareFish');
  if (mine(st, now) === 'tide') k *= EVENT_NUM.tide;
  return Math.min(EVENT_NUM.fishCap, k);
}
/** 野外一共几点心（一颗 = 2 点）：大钟楼多一颗 */
export const heartsOf = (st, base) => base + perkSum(st, 'hp');

// ------------------------------------------------------------------ 面包房、集市棚、许愿
/* st.village = { bread: 哪天领的, wish: { day, n }, swap: { day, got: [第几样] } }。老存档没有，用到才有 */
export function goodVillage(v) {
  if (!v || typeof v !== 'object' || Array.isArray(v)) return null;
  const out = {};
  if (Number.isInteger(v.bread)) out.bread = v.bread;
  if (v.wish && Number.isInteger(v.wish.day) && Number.isInteger(v.wish.n)) out.wish = { day: v.wish.day, n: Math.max(0, v.wish.n) };
  if (v.swap && Number.isInteger(v.swap.day) && Array.isArray(v.swap.got)) out.swap = { day: v.swap.day, got: v.swap.got.filter((i, k, a) => Number.isInteger(i) && i >= 0 && i < 9 && a.indexOf(i) === k) };
  return Object.keys(out).length ? out : null;
}
const box = (st) => (st.village = goodVillage(st.village) || {});

/** 今天集市棚能换的几样：[{ give: [id, n], get: [id, n] }] */
export function swapsOf(town, day, n = 3) {
  return SWAPS.map((s, i) => [hashStr('swap:' + town + ':' + day + ':' + i), s]).sort((a, b) => a[0] - b[0]).slice(0, n).map(([, s]) => ({ give: s[0], get: s[1] }));
}
/** bread：面包房，一天一个热面包 */
export function bread(st, a, now, ev) {
  if (!perkSum(st, 'bread')) deny('no_build', '面包房还没盖好');
  const v = box(st), d = dayIndex(now);
  if (v.bread === d) deny('no_gift', '今天的面包领过了，明天再来');
  give(st, 'bread', perkSum(st, 'bread'), ev); v.bread = d;
  ev.push({ type: 'bread' });
}
/** swap { i }：集市棚，拿一样换一样 */
export function swap(st, a, now, ev) {
  const n = perkSum(st, 'swap'), d = dayIndex(now);
  if (!n) deny('no_build', '集市棚还没盖好');
  const o = Number.isInteger(a.i) ? swapsOf(st.town, d, n)[a.i] : null;
  if (!o) deny('bad_action');
  const v = box(st); if (!v.swap || v.swap.day !== d) v.swap = { day: d, got: [] };
  if (v.swap.got.includes(a.i)) deny('no_gift', '这样今天换过了，明天再来');
  take(st, o.give[0], o.give[1], ev); give(st, o.get[0], o.get[1], ev); v.swap.got.push(a.i);
  ev.push({ type: 'swap', give: o.give[0], get: o.get[0], n: o.get[1] });
}
/** wish：流星夜许愿，一天一个；有观星台两个 */
export function wish(st, a, now, ev) {
  if (mine(st, now) !== 'meteor') deny('no_meteor', '现在天上没有流星');
  const v = box(st), d = dayIndex(now), w = v.wish && v.wish.day === d ? v.wish : { day: d, n: 0 };
  if (w.n >= 1 + perkSum(st, 'wish')) deny('no_gift', '今晚的愿望许过了');
  const [id, n] = WISHES[nextInt(st, 0, WISHES.length - 1)];
  give(st, id, n, ev); v.wish = { day: d, n: w.n + 1 };
  ev.push({ type: 'wish', id, n });
  addXp(st, EVENT_NUM.wishXp, ev);
}
/** 界面一次要的全在这里 */
export function villageView(st, now) {
  const level = villageLevel(st), d = dayIndex(now), v = (st && goodVillage(st.village)) || {}, n = perkSum(st, 'swap');
  const got = v.swap && v.swap.day === d ? v.swap.got : [], w = v.wish && v.wish.day === d ? v.wish.n : 0;
  return {
    level, event: eventView(st.town, now, level),
    bread: perkSum(st, 'bread') > 0 ? { ready: v.bread !== d } : null,
    swaps: n ? swapsOf(st.town, d, n).map((o, i) => ({ ...o, i, done: got.includes(i), can: !got.includes(i) && count(st, o.give[0]) >= o.give[1] })) : null,
    wish: mine(st, now) === 'meteor' ? Math.max(0, 1 + perkSum(st, 'wish') - w) : 0,
    week: perkSum(st, 'wish') ? forecast(st.town, now, level) : null,
  };
}
