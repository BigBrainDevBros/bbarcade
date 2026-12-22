/* 专精、锻造（原来的木工，内部 id 还是 'wood'）、裁缝、穿衣服。 */
import { CRAFT_KINDS, MASTERY, CRAFTS, CLOTHES, ITEMS, craftSkill } from '../data/content.js';
import { dayIndex } from './time.js';
import { deny, needQty, count, give, take, coinsMut, addXp, stat, has, masters, trialOn, endTrialMut } from './core.js';
import { wardrobeOf } from './home.js';

/** set_crafts { crafts: ['farm', 'cook'] }：第一次选（或者只是补上第二门）免费；换掉一门收 500，一天最多换一次。
 *  体验日里选 = 提前结束体验日（体验日里 crafts 还是空的，所以照样免费） */
export function setCrafts(st, a, now, ev) {
  const want = a.crafts;
  if (!Array.isArray(want) || want.length < 1 || want.length > MASTERY.max) deny('bad_crafts', '要选 1 到 ' + MASTERY.max + ' 门手艺');
  if (want.some((k) => typeof k !== 'string' || !has(CRAFT_KINDS, k)) || new Set(want).size !== want.length) deny('bad_crafts');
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

/** 这张锻造 / 裁缝配方现在能不能做：{ ok, missing: [{ id, n }], locked } */
export function canCraft(state, recipeId, n = 1) {
  if (typeof recipeId !== 'string' || !has(CRAFTS, recipeId)) return { ok: false, missing: [] };
  const r = CRAFTS[recipeId];
  const missing = [];
  for (const q of r.in) { const have = state ? count(state, q.id) : 0; if (have < q.n * n) missing.push({ id: q.id, n: q.n * n - have }); }
  const locked = !masters(state, r.by);
  return { ok: !locked && missing.length === 0, missing, locked };
}

export function craft(st, a, now, ev) {
  if (typeof a.recipe !== 'string' || !has(CRAFTS, a.recipe)) deny('bad_recipe', '没有这个做法');
  const r = CRAFTS[a.recipe];
  const n = needQty(a.n === undefined ? 1 : a.n);
  if (!masters(st, r.by)) deny('need_craft', '要精通' + craftSkill(r.by) + '才能做这个');
  if (!canCraft(st, a.recipe, n).ok) deny('missing_ingredients');
  for (const q of r.in) take(st, q.id, q.n * n, ev);
  give(st, r.out.id, r.out.n * n, ev);
  stat(st, 'crafted', n);
  addXp(st, 3 * n, ev);
  ev.push({ type: 'craft', id: a.recipe, out: r.out.id, n: r.out.n * n, by: r.by });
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
