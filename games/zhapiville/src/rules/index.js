/* 小城 · 规则入口。纯函数：不碰 DOM、不碰网络、不读系统时间、不用 Math.random()。
   浏览器（游客模式 + 联网预演）和服务器（Edge Function）用的是同一份。

   apply(state, action, now) 不改传进来的 state：先克隆一份，在克隆上改，成功才把它交出去。
   规则深处遇到不行的情况直接 deny(code) 抛出，这里接住变成 { ok:false, error:{ code, msg } }，
   所以半路失败也不会留下改了一半的状态。 */
import { CONTENT, ITEMS, STARTER, LOOK, NODES, NODES2, NODES3, LIMITS, WARDROBE_FREE, CRAFT_KINDS, MASTERY, CRAFT_UP, PERKS, TRIAL } from '../data/content.js';
import { MAX_SLOT } from '../data/homes.js';
import * as time from './time.js';
import { hashStr } from './rng.js';
import {
  RuleError, fail, clone, MSG, needQty, needItem, count, give, take, coinsMut,
  maxHp, foodOf, fullView, xpRate, levelOf, levelInfo, craftStars, keptStars, upPoints, canUpgrade, ownsCraft, ownCrafts, craftLevel, craftNext, has, masters, hasGear, weekOf,
  trialOn, newTrial, endTrialMut, expireTrialMut, trackTrialMut, deny,
} from './core.js';
import { cellView, plantable, cropInfo, till, tillCells, plant, water, harvest, clear, canPlant, wetMsFor } from './farm.js';
import { nodeView, parseNode, gather, fishStart, fishFinish, fishCancel, fishTable, wildQuota } from './wild.js';
import { canCook, cook, eat, shopBuy, stationSell, setLook, setName, cleanName, canMakeRecipe, wardrobeOf } from './home.js';
import { setCrafts, craftUp, craft, wear, canCraft, needOf } from './craft.js';
import { homePlace, homeMove, homeTake, defaultHome, placeError } from './house.js';
import { tram, helpCostMut, applyHelpsMut, donateDebitMut, setPerksMut, currentProject, marketFee, contestView, claimSeasonMut } from './social.js';
import { cleanText } from './text.js';
import { xmasOf, xmasPhase, xmasGiveMut, xmasMarkMut, goodXmas } from './xmas.js';
import { fishKind, fishMarks, fishGrade } from './fishsize.js';
import { hunt, faint, parseMob, allMobs, mobView, weaponOf, hitDamage, huntQuota } from './hunt.js';
import { shoesOf, runOf } from './shoes.js';
import { newPet, goodPet, petView, eggPat, eggHatch, eggBuy, petOut, petGift, petFeed, petFood } from './pet.js';
import { goodToday, todayView, trackTodayMut, playedDay } from './today.js';
import { goodParty, partyView, partyEnd } from './party.js';
import { stationQuote } from './station.js';
import { luxBuy } from './lux.js';
import { ticketOn, abroad, ticketMut, gatherIn, huntIn } from './ticket.js';
import { luxSells, luxPrice, luxTier, FARE } from '../data/shop.js';
import { goodBike, bikeView, bikePark, bikeRide } from './bike.js';
import { setYard } from './yard.js';
import { cleanYard, defaultYard } from '../data/yards.js';
import { goodStory, storyView, storyRead } from './story.js';
import { goodLodge, trackLodgeMut, isNewcomer, newLodge, lodging, keyView } from './deed.js';

import { goodVillage, bread, swap, wish, villageLevel, levelFor, villageView, eventView, eventNow, eventMobs, forecast, eventOf, setFest, mobTier, tierDef, heartsOf, isNight } from './village.js';

export { CONTENT };
export { time, MSG };
export { dayIndex, season, seasonDay, msToNextDay, msToNextSeason, year } from './time.js';
export { maxHp, foodOf, fullView, xpRate, tillCells, levelOf, cellView, plantable, cropInfo, nodeView, parseNode, fishTable, canCook, cleanName };
// 完整版
export { masters, trialOn, hasGear, canPlant, canMakeRecipe, canCraft, wardrobeOf, wildQuota, wetMsFor, placeError, currentProject, marketFee, contestView, cleanText, weekOf };
// 等级、职业升级
export { levelInfo, craftStars, keptStars, upPoints, canUpgrade, ownsCraft, ownCrafts, craftLevel, craftNext, needOf };
// 采矿、打怪
export { parseMob, allMobs, mobView, weaponOf, hitDamage, huntQuota };
// 跑鞋
export { shoesOf, runOf };
// 鱼的大小、圣诞礼物
export { fishKind, fishMarks, fishGrade, xmasOf, xmasPhase };
// 蛋和小动物、今天的小事、敲钟玩一局
export { playedDay, petView, petFood, todayView, partyView, storyView };
// 收购站今天的价（越卖越便宜）、无人小店、去别的镇野外的门票
export { stationQuote, luxSells, luxPrice, luxTier, FARE, ticketOn, abroad };
// 村庄等级、小活动
export { villageLevel, levelFor, villageView, eventView, eventNow, eventMobs, forecast, eventOf, setFest, mobTier, tierDef, heartsOf, isNight };
export { bikeView };
// 做完新手教学才分到房子
export { isNewcomer, newLodge, lodging, keyView };

export const STATE_VERSION = 1;

const ACTIONS = {
  till, plant, water, harvest, clear,
  gather: gatherIn,                 // 带 town = 去别的镇采，要有今天的票（rules/ticket.js）
  fish_start: fishStart, fish_finish: fishFinish, fish_cancel: fishCancel,
  cook, eat,
  shop_buy: shopBuy, station_sell: stationSell,
  set_look: setLook, set_name: setName,
  // 完整版
  set_crafts: setCrafts, craft_up: craftUp, craft, wear,
  home_place: homePlace, home_move: homeMove, home_take: homeTake,
  tram,
  trial_end: trialEnd,
  // 打怪
  hunt: huntIn, faint,
  // 蛋和小动物、敲钟
  egg_pat: eggPat, egg_hatch: eggHatch, egg_buy: eggBuy, pet_out: petOut, pet_gift: petGift, pet_feed: petFeed,
  party_end: partyEnd, story_read: storyRead,
  lux_buy: luxBuy,
  // 面包房、集市棚、流星夜许愿
  bread, swap, wish,
  bike_park: bikePark, bike_ride: bikeRide,
  yard: setYard,                    // 自己家的栅栏和院门
};

/** trial_end：结束体验日。换日以后界面发一个（apply 开头已经结束了，这里只是让状态落地）；体验日里发 = 不体验了。 */
function trialEnd(st, a, now, ev) {
  if (ev.some((e) => e.type === 'trial_end')) return;
  if (!trialOn(st)) deny('no_trial');
  endTrialMut(st, 'early', ev);
}
/** 动作名单（后端和测试用来检查“这个 type 认不认识”） */
export const ACTION_TYPES = Object.keys(ACTIONS);

function defaultLook() {
  return { skin: 0, hair: 0, hairStyle: 0, shirt: 0, pants: 0, hat: -1 };
}
function goodLook(l) {
  if (!l || typeof l !== 'object') return defaultLook();
  const out = {};
  for (const k of Object.keys(LOOK)) {
    if (k === 'hat') out.hat = Number.isInteger(l.hat) && l.hat >= -1 && l.hat < LOOK.hat ? l.hat : -1;
    else out[k] = Number.isInteger(l[k]) && l[k] >= 0 && l[k] < LOOK[k] ? l[k] : 0;
  }
  return out;
}

/** 新玩家：新手礼包（萝卜种子 + 一点铜板）+ 体验日小礼包，第一天是体验日 */
export function newState({ uid, name, look, town, slot, now } = {}) {
  uid = typeof uid === 'string' && uid ? uid : 'u_guest';
  now = Number.isFinite(now) ? now : time.ORIGIN;
  return {
    v: STATE_VERSION,
    uid,
    name: cleanName(name) || '新来的',
    look: goodLook(look),
    town: typeof town === 'string' && town ? town : 'T1',
    slot: Number.isInteger(slot) && slot >= 0 && slot <= MAX_SLOT ? slot : 0,
    coins: STARTER.coins,
    inv: kitPlus(STARTER.inv, TRIAL.kit),
    plot: { cells: ripeCells(now), yard: defaultYard() },
    nodes: {},
    fishing: null,
    stats: { harvested: 0, fished: 0, cooked: 0, sold: 0, gathered: 0 },
    xp: 0,
    best: {},
    // 随机种子由 uid 和建号时间定：同一个玩家同一串动作重放结果一样
    rng: { s: hashStr(uid + ':' + now), n: 0 },
    createdAt: now,
    // 完整版
    crafts: [], craftsDay: null, craftUp: {}, learned: [],
    wardrobe: { shirt: WARDROBE_FREE.shirt.slice(), pants: WARDROBE_FREE.pants.slice(), hat: [] },
    home: defaultHome(),
    season: { id: weekOf(now), score: 0, last: null, claimed: null },
    perks: [],
    wild: { day: time.dayIndex(now), n2: 0, n3: 0 },
    helps: { day: time.dayIndex(now), n: 0 },
    // 打怪：每只怪的冷却（打倒的时刻）、今天拿了几次掉落
    mobs: {},
    hunt: { day: time.dayIndex(now), n: 0 },
    // 体验日：所有手艺今天都算精通（见 content.js TRIAL）
    trial: newTrial(now),
    // 门口的蛋、今天的小事（null = 今天还没动过）、敲钟
    pet: newPet(), today: null, party: goodParty(null), story: goodStory(null),
    bike: null,
  };
}
/** 新玩家的地里先长好的那几格 */
function ripeCells(now) {
  const out = {}, { crop, cells } = STARTER.ripe, ms = CONTENT.CROPS[crop].growMs;
  for (const [x, y] of cells) out[x + ',' + y] = { tilled: true, wetUntil: now + CONTENT.WATER.wetMs, crop: { id: crop, plantedAt: now - ms, at: now, grown: ms, harvests: 0 } };
  return out;
}
function kitPlus(a, b) {
  const out = { ...a };
  for (const [k, n] of Object.entries(b || {})) if (has(ITEMS, k)) out[k] = (out[k] || 0) + n;
  return out;
}
/** 存档里的体验日记录：形状不对就当没有；已经选了手艺的不再有体验日 */
function goodTrial(t, crafts) {
  if (!t || typeof t !== 'object' || Array.isArray(t) || !Number.isInteger(t.day)) return null;
  const ids = TRIAL.steps.map((x) => x.id);
  const out = {
    day: t.day,
    done: Array.isArray(t.done) ? t.done.filter((k, i, a) => ids.includes(k) && a.indexOf(k) === i) : [],
    got: Array.isArray(t.got) ? t.got.filter((k, i, a) => typeof k === 'string' && a.indexOf(k) === i).slice(0, 32) : [],
  };
  if (t.over || crafts.length) out.over = true;
  return out;
}

/** 职业升级的星（这次更新以前的存档没有 → {}，机会按等级算出来，老玩家该有几次就有几次）。多过等级能给的就从后往前减掉。 */
function goodUp(u, xp) {
  const out = {};
  if (!u || typeof u !== 'object' || Array.isArray(u)) return out;
  let left = Math.floor(levelOf(xp) / CRAFT_UP.every);
  for (const k of Object.keys(CRAFT_KINDS)) {
    const n = has(u, k) && Number.isInteger(u[k]) ? Math.max(0, Math.min(CRAFT_UP.max, u[k], left)) : 0;
    if (n) { out[k] = n; left -= n; }
  }
  return out;
}

/** 读进来的存档先过一遍：缺字段补上、类型不对的修正。不认识的存档返回 null。 */
export function normalize(st) {
  if (!st || typeof st !== 'object' || Array.isArray(st)) return null;
  if (st.v !== STATE_VERSION) return null;
  const out = clone(st);
  if (!Number.isSafeInteger(out.coins) || out.coins < 0) out.coins = 0;
  if (!out.inv || typeof out.inv !== 'object' || Array.isArray(out.inv)) out.inv = {};
  for (const k of Object.keys(out.inv)) if (!has(ITEMS, k) || !Number.isSafeInteger(out.inv[k]) || out.inv[k] <= 0) delete out.inv[k];
  if (!out.plot || typeof out.plot !== 'object') out.plot = { cells: {} };
  if (!out.plot.cells || typeof out.plot.cells !== 'object') out.plot.cells = {};
  out.plot.yard = cleanYard(out.plot.yard);    // 以前的存档没有 → 木栅栏、门开着
  if (!out.nodes || typeof out.nodes !== 'object') out.nodes = {};
  if (out.fishing !== null && (typeof out.fishing !== 'object' || !out.fishing)) out.fishing = null;
  out.stats = out.stats && typeof out.stats === 'object' ? out.stats : {};
  out.look = goodLook(out.look);
  if (!out.rng || typeof out.rng.s !== 'number' || !Number.isSafeInteger(out.rng.n)) out.rng = { s: hashStr(String(out.uid)), n: 0 };
  if (!Number.isFinite(out.xp)) out.xp = 0;
  // ---- 完整版字段（老存档没有）
  const kinds = (l) => (Array.isArray(l) ? l.filter((k, i, a) => typeof k === 'string' && has(CRAFT_KINDS, k) && a.indexOf(k) === i) : []);
  // 花升级机会学会的手艺（以前的存档没有这一栏）：一次机会一门，不会比等级给得起的多
  out.learned = kinds(out.learned).slice(0, Math.floor(levelOf(out.xp) / CRAFT_UP.every));
  // 免费选的两门。以前的版本不知道哪些是学会的，可能又花铜板把它换进了这两门：学会的留着，这个位子空出来，再免费挑一门
  out.crafts = kinds(out.crafts).slice(0, MASTERY.max).filter((k) => !out.learned.includes(k));
  if (!Number.isInteger(out.craftsDay)) out.craftsDay = null;
  out.craftUp = goodUp(out.craftUp, out.xp);
  // 衣柜：人人都有的 + 穿过的 + 第一版时已经选过的颜色（老号不能因为升级被扒了衣服）
  const w = wardrobeOf(out);
  for (const k of ['shirt', 'pants']) if (!w[k].includes(out.look[k])) w[k].push(out.look[k]);
  if (out.look.hat >= 0 && !w.hat.includes(out.look.hat)) w.hat.push(out.look.hat);
  for (const k of ['shirt', 'pants', 'hat']) { w[k] = w[k].filter((v) => Number.isInteger(v) && v >= 0 && v < LOOK[k]); w[k].sort((a, b) => a - b); }
  out.wardrobe = w;
  if (!out.home || typeof out.home !== 'object' || !Array.isArray(out.home.items)) out.home = defaultHome();
  else out.home.items = out.home.items.filter((i) => i && typeof i === 'object' && typeof i.id === 'string' && Number.isInteger(i.x) && Number.isInteger(i.y));
  if (!out.season || typeof out.season !== 'object' || !Number.isInteger(out.season.id)) out.season = { id: -1, score: 0, last: null, claimed: null };
  out.perks = Array.isArray(out.perks) ? out.perks.filter((k) => typeof k === 'string' && has(PERKS, k)) : [];
  if (!out.wild || typeof out.wild !== 'object') out.wild = { day: -1, n2: 0, n3: 0 };
  if (!out.helps || typeof out.helps !== 'object') out.helps = { day: -1, n: 0 };
  // 打怪（这次更新以前的存档没有）：每只怪的冷却、今天拿了几次掉落
  if (!out.mobs || typeof out.mobs !== 'object' || Array.isArray(out.mobs)) out.mobs = {};
  for (const k of Object.keys(out.mobs)) if (!parseMob(k) || !Number.isFinite(out.mobs[k])) delete out.mobs[k];
  if (!out.hunt || typeof out.hunt !== 'object' || Array.isArray(out.hunt)) out.hunt = { day: -1, n: 0 };
  // 体验日：这次更新以前的老存档没有这个字段 → null（不补体验日）
  out.trial = goodTrial(out.trial, out.crafts);
  // 门口的蛋和小动物、今天的小事、敲钟（以前的存档没有：蛋从头给一颗）
  out.pet = goodPet(out.pet);
  out.today = goodToday(out.today);
  out.party = goodParty(out.party);
  out.bike = goodBike(out.bike);               // 以前的存档没有 → null = 车停在家里
  out.story = goodStory(out.story);
  const vil = goodVillage(out.village); if (vil) out.village = vil; else delete out.village;
  if (!(out.xpBit > 0 && out.xpBit < 1)) delete out.xpBit;
  // 吃饱了（饱到什么时候）、今天各样重复的事做了几次：以前的存档没有。
  // 体力那几个旧字段（stamina、staminaDay、fed）不用了，也不删：没刷新的旧网页还在读
  if (!out.full || typeof out.full !== 'object' || !Number.isFinite(out.full.until)) delete out.full;
  if (!out.xpDay || typeof out.xpDay !== 'object' || !Number.isInteger(out.xpDay.day)) delete out.xpDay;
  // 圣诞礼物：领过哪样（没领过就没有这个字段）
  const xm = goodXmas(out.xmas);
  if (xm) out.xmas = xm; else delete out.xmas;
  // 还没分到房子的新人才有这一格
  const lodge = goodLodge(out.lodge);
  if (lodge) out.lodge = lodge; else delete out.lodge;
  return out;
}

/**
 * 跑一个动作。→ { ok: true, state, events } | { ok: false, error: { code, msg } }
 */
export function apply(state, action, now) {
  if (!state || typeof state !== 'object' || state.v !== STATE_VERSION) return fail('bad_state');
  if (typeof now !== 'number' || !Number.isFinite(now) || now <= 0) return fail('bad_time');
  if (!action || typeof action !== 'object' || typeof action.type !== 'string' || !has(ACTIONS, action.type)) return fail('bad_action');
  const st = clone(state);
  const events = [];
  events.rate = xpRate(st, now);           // 这一下经验几倍（吃饱了、钟楼）
  try {
    expireTrialMut(st, now, events);       // 体验日过了就先结束（只看传进来的 now，重放一样）
    ACTIONS[action.type](st, action, now, events);
    trackTrialMut(st, events);             // 这一步碰到了哪些体验步骤
    trackTodayMut(st, now, events);        // 今天的小事往前推
    trackLodgeMut(st, events, now);        // 离拿到钥匙还差几步（deed.js）
  } catch (e) {
    if (e instanceof RuleError) return { ok: false, error: { code: e.code, msg: e.msg } };
    // 规则自己的 bug：别把堆栈给玩家看，但要让开发者看得到
    return { ok: false, error: { code: 'internal', msg: '出了点问题，再试一次', detail: String(e && e.message || e) } };
  }
  return { ok: true, state: st, events };
}

/** 收购站价 sell、种子铺价 buy（不卖就是 null）、合理市场价 value */
export function priceOf(itemId) {
  if (!has(ITEMS, itemId)) return { sell: 0, buy: null, value: 0 };
  const it = ITEMS[itemId];
  return { sell: it.sell, buy: it.buy || null, value: it.value };
}

/** 某一级野外全部节点 id（地图和测试用）；不传 = 一级 */
export function allNodes(level = 1) {
  const table = { 1: NODES, 2: NODES2, 3: NODES3 }[level] || {};
  const out = [];
  for (const [kind, def] of Object.entries(table)) for (let n = 0; n < def.count; n++) out.push('w' + level + ':' + kind + ':' + n);
  return out;
}

// ---------------------------------------------------------------------------
// 交易行给后端用的小函数（交易行跨玩家，不走 apply）。返回值和 apply 一样的形状。
// ---------------------------------------------------------------------------
function wrap(state, fn) {
  if (!state || typeof state !== 'object' || state.v !== STATE_VERSION) return fail('bad_state');
  const st = clone(state);
  const events = [];
  try { fn(st, events); } catch (e) {
    if (e instanceof RuleError) return { ok: false, error: { code: e.code, msg: e.msg } };
    return { ok: false, error: { code: 'internal', msg: '出了点问题，再试一次' } };
  }
  return { ok: true, state: st, events };
}

/** 挂单：货从背包里扣出来放进托管 */
export function marketDebit(state, item, n) {
  return wrap(state, (st, ev) => {
    const id = needItem(item);
    if (ITEMS[id].cat === 'tool') throw new RuleError('cant_sell');
    needQty(n, LIMITS.stack);
    if (count(st, id) < n) throw new RuleError('not_enough');
    take(st, id, n, ev);
  });
}

/** 买到 / 撤单退回：货进背包 */
export function marketCredit(state, item, n) {
  return wrap(state, (st, ev) => { needQty(n, LIMITS.stack); give(st, needItem(item), n, ev); });
}

/** 付钱（买单）：铜板不够就失败 */
export function payCoins(state, n) {
  return wrap(state, (st, ev) => { needQty(n, LIMITS.coins); coinsMut(st, -n, ev); });
}

/** 收钱（领货款） */
export function addCoins(state, n) {
  return wrap(state, (st, ev) => { needQty(n, LIMITS.coins); coinsMut(st, n, ev); });
}

// ---------------------------------------------------------------------------
// 完整版给后端用的小函数（跨玩家的东西，不走 apply）。返回值和 apply 一样的形状。
// ---------------------------------------------------------------------------
/** 帮别人浇水：记一次、给经验（不限次数） */
export function helpCost(state, now) { return wrap(state, (st, ev) => helpCostMut(st, now, ev)); }
/** 别人帮我浇的水入账：helps = [{ x, y, by, at }]；events 里是 { type: 'helped', by, n } */
export function applyHelps(state, helps, now) { return wrap(state, (st, ev) => applyHelpsMut(st, helps, now, ev)); }
/** 捐工程：item 是物品 id 或 'coins' */
export function donateDebit(state, item, n) { return wrap(state, (st, ev) => { donateDebitMut(st, item, n, ev); ev.push({ type: 'donate', item, n }); }); }
/** 同步工程好处（只给后端用） */
export function setPerks(state, perks) { return wrap(state, (st, ev) => setPerksMut(st, perks, ev)); }
/** 领上一季比赛的奖（rank 由后端算） */
export function claimSeason(state, rank, now) { return wrap(state, (st, ev) => claimSeasonMut(st, rank, now, ev)); }
/** 圣诞礼物：放进背包（giftId 由后端抽）；mark = 只记“收到了” */
export function xmasGive(state, giftId) { return wrap(state, (st, ev) => xmasGiveMut(st, giftId, ev)); }
export function xmasMark(state, giftId) { return wrap(state, (st) => xmasMarkMut(st, giftId)); }
/** 租摊位：付一天租金 */
export function payRent(state, n) { return wrap(state, (st, ev) => { needQty(n, LIMITS.coins); coinsMut(st, -n, ev); ev.push({ type: 'stall_rent', coins: n }); }); }
/** 门票记上、钱扣掉。coins 不给就是原价 */
export function buyTicket(state, town, now, coins) { return wrap(state, (st, ev) => ticketMut(st, { town, coins }, now, ev)); }
