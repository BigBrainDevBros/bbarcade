/* 专精、锻造（原来的木工，内部 id 还是 'wood'）、裁缝、穿衣服。 */
import { CRAFT_KINDS, MASTERY, CRAFT_UP, CRAFTS, CLOTHES, ITEMS, craftSkill } from '../data/content.js';
import { dayIndex } from './time.js';
import { deny, needQty, count, give, take, coinsMut, addXp, stat, has, masters, craftStars, keptStars, upPoints, ownsCraft, learnedOf, extraMut, trialOn, endTrialMut } from './core.js';
import { wardrobeOf } from './home.js';

/** set_crafts { crafts: ['farm', 'cook'] }：第一次选（或者只是补上第二门）免费；换掉一门收 500，一天最多换一次。
 *  体验日里选 = 提前结束体验日（体验日里 crafts 还是空的，所以照样免费） */
export function setCrafts(st, a, now, ev) {
  const want = a.crafts;
  if (!Array.isArray(want) || want.length < 1 || want.length > MASTERY.max) deny('bad_crafts', '要选 1 到 ' + MASTERY.max + ' 门手艺');
  if (want.some((k) => typeof k !== 'string' || !has(CRAFT_KINDS, k)) || new Set(want).size !== want.length) deny('bad_crafts');
  if (want.some((k) => learnedOf(st).includes(k))) deny('bad_crafts', '这门已经学会了，不用再占一个位子');
  const old = Array.isArray(st.crafts) ? st.crafts : [];
  const removed = old.filter((k) => !want.includes(k));
  if (!removed.length && want.length === old.length) deny('same_crafts');
  if (removed.length) {
    const d = dayIndex(now);
    if (st.craftsDay === d) deny('crafts_today');
    coinsMut(st, -MASTERY.changeFee * removed.length, ev);
    st.craftsDay = d;
  }
  st.crafts = want.slice();
  ev.push({ type: 'crafts', crafts: st.crafts.slice(), fee: MASTERY.changeFee * removed.length });
  if (trialOn(st)) endTrialMut(st, 'picked', ev);
}

/** craft_up { craft }：花一次升级机会，一门手艺升一级。没学过的从 0 级升到 1 级 = 学会，加在原来两门之外，不收铜板。
 *  事件里 level 是升到了几级，learn 是不是刚学会 */
export function craftUp(st, a, now, ev) {
  const k = a.craft;
  if (typeof k !== 'string' || !has(CRAFT_KINDS, k)) deny('bad_crafts');
  const stars = keptStars(st, k);
  if (!ownsCraft(st, k)) {
    if (!Array.isArray(st.crafts) || st.crafts.length < MASTERY.max) deny('pick_first');
    if (upPoints(st).left < 1) deny('no_points');
    st.learned = learnedOf(st).concat(k);
    ev.push({ type: 'craft_up', craft: k, stars, level: stars + 1, learn: true });
    return;
  }
  if (stars >= CRAFT_UP.max) deny('craft_max');
  if (upPoints(st).left < 1) deny('no_points');
  if (!st.craftUp || typeof st.craftUp !== 'object') st.craftUp = {};
  st.craftUp[k] = stars + 1;
  ev.push({ type: 'craft_up', craft: k, stars: stars + 1, level: stars + 2 });
}

/** 一样材料做一个要几个：锻造升过级就省一点，至少还要 1 个（界面和规则都用这个） */
export function needOf(state, recipe, q) {
  const s = recipe.by === 'wood' ? craftStars(state, 'wood') : 0;
  return s ? Math.max(1, Math.round(q.n * (1 - s * CRAFT_UP.wood))) : q.n;
}

/** 这张锻造 / 裁缝配方现在能不能做：{ ok, missing: [{ id, n }], locked } */
export function canCraft(state, recipeId, n = 1) {
  if (typeof recipeId !== 'string' || !has(CRAFTS, recipeId)) return { ok: false, missing: [] };
  const r = CRAFTS[recipeId];
  const missing = [];
  for (const q of r.in) { const have = state ? count(state, q.id) : 0; const need = needOf(state, r, q) * n; if (have < need) missing.push({ id: q.id, n: need - have }); }
  const locked = !masters(state, r.by);
  return { ok: !locked && missing.length === 0, missing, locked };
}

export function craft(st, a, now, ev) {
  if (typeof a.recipe !== 'string' || !has(CRAFTS, a.recipe)) deny('bad_recipe', '没有这个做法');
  const r = CRAFTS[a.recipe];
  const n = needQty(a.n === undefined ? 1 : a.n);
  if (!masters(st, r.by)) deny('need_craft', '要精通' + craftSkill(r.by) + '才能做这个');
  if (!canCraft(st, a.recipe, n).ok) deny('missing_ingredients');
  for (const q of r.in) take(st, q.id, needOf(st, r, q) * n, ev);
  // 裁缝升过级：有机会多出几件
  const more = r.by === 'tailor' ? extraMut(st, r.out.n * n, craftStars(st, 'tailor') * CRAFT_UP.tailor, r.out.id) : 0;
  give(st, r.out.id, r.out.n * n + more, ev);
  stat(st, 'crafted', n);
  addXp(st, 3 * n, ev);
  ev.push({ type: 'craft', id: a.recipe, out: r.out.id, n: r.out.n * n + more, by: r.by, ...(more ? { more } : {}) });
}

/** wear { item }：消耗这件衣服，解锁对应的外观并立刻换上 */
export function wear(st, a, now, ev) {
  const id = a.item;
  if (typeof id !== 'string' || !has(ITEMS, id)) deny('bad_item');
  if (!has(CLOTHES, id)) deny('not_wearable');
  if (count(st, id) < 1) deny('not_enough');
  const c = CLOTHES[id];
  take(st, id, 1, ev);
  const w = wardrobeOf(st);
  if (!w[c.slot].includes(c.idx)) w[c.slot].push(c.idx);
  w[c.slot].sort((x, y) => x - y);
  st.wardrobe = w;
  st.look = { ...(st.look || {}), [c.slot]: c.idx };
  ev.push({ type: 'wear', item: id, slot: c.slot, idx: c.idx });
  ev.push({ type: 'look' });
}
