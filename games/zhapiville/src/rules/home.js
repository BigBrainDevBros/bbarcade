/* 城里的事：做饭、吃东西、种子铺、收购站、改外观、改名。 */
import { RECIPES, TAGS, ITEMS, STAMINA, LOOK, LIMITS, MASTERY, CRAFT_UP, WARDROBE_FREE } from '../data/content.js';
import { dayIndex } from './time.js';
import { plantable } from './farm.js';
import { stationQuote, stationMarkMut } from './station.js';
import {
  deny, needQty, needItem, count, give, take, coinsMut, staminaNow, staminaMax, addXp, stat, has, masters, craftStars, extraMut, bumpContest,
} from './core.js';

/** 没精通做饭时只会这几道 */
export function canMakeRecipe(st, recipeId) {
  return MASTERY.freeRecipes.includes(recipeId) || masters(st, 'cook');
}

/** 某个原料要求在背包里能凑出几份 */
function haveFor(st, req) {
  if (req.tag) return TAGS[req.tag].ids.reduce((s, id) => s + count(st, id), 0);
  return count(st, req.id);
}

/** { ok, missing: [{ id, n }] }；标签原料的 id 写成标签名（例如 'fish'），界面查 CONTENT.TAGS 显示“任意一条鱼” */
export function canCook(state, recipeId, n = 1) {
  if (typeof recipeId !== 'string' || !has(RECIPES, recipeId)) return { ok: false, missing: [] };
  const locked = !canMakeRecipe(state, recipeId);
  const missing = [];
  for (const req of RECIPES[recipeId].in) {
    const need = req.n * n;
    const have = state ? haveFor(state, req) : 0;
    if (have < need) missing.push({ id: req.tag || req.id, n: need - have });
  }
  return locked ? { ok: false, missing, locked: true } : { ok: missing.length === 0, missing };
}

export function cook(st, a, now, ev) {
  if (typeof a.recipe !== 'string' || !has(RECIPES, a.recipe)) deny('bad_recipe');
  const n = needQty(a.n === undefined ? 1 : a.n);
  if (!canMakeRecipe(st, a.recipe)) deny('need_craft', '要精通做饭才能做这个');
  if (!canCook(st, a.recipe, n).ok) deny('missing_ingredients');
  for (const req of RECIPES[a.recipe].in) {
    let need = req.n * n;
    if (req.tag) {
      // 任意鱼：先用便宜的，免得把金鱼炖了
      const ids = TAGS[req.tag].ids.slice().sort((p, q) => ITEMS[p].value - ITEMS[q].value);
      for (const id of ids) {
        const k = Math.min(need, count(st, id));
        if (k > 0) { take(st, id, k, ev); need -= k; }
        if (!need) break;
      }
    } else take(st, req.id, need, ev);
  }
  // 做饭升过级：有机会多出几份（多出来的不算进比赛和经验）
  const more = extraMut(st, n, craftStars(st, 'cook') * CRAFT_UP.cook, a.recipe);
  give(st, a.recipe, n + more, ev);
  stat(st, 'cooked', n);
  bumpContest(st, 'cook', n, now);
  addXp(st, 2 * n, ev);
  ev.push(more ? { type: 'cook', id: a.recipe, n: n + more, more } : { type: 'cook', id: a.recipe, n });
}

export function eat(st, a, now, ev) {
  const id = needItem(a.item);
  const food = ITEMS[id];
  if (food.cat !== 'food' || !food.stamina) deny('not_food');
  if (count(st, id) < 1) deny('not_enough');
  const cur = staminaNow(st, now), max = staminaMax(st);
  if (cur >= max) deny('stamina_full');
  const day = dayIndex(now);
  const fed = st.fed && st.fed.day === day ? st.fed.n : 0;
  if (fed >= STAMINA.eatCapPerDay) deny('full_today');
  const gain = Math.min(food.stamina, max - cur, STAMINA.eatCapPerDay - fed);
  take(st, id, 1, ev);
  st.stamina = cur + gain;
  st.staminaDay = day;
  st.fed = { day, n: fed + gain };
  ev.push({ type: 'stamina', n: gain });
  ev.push({ type: 'eat', id });
}

export function shopBuy(st, a, now, ev) {
  const id = needItem(a.item);
  const n = needQty(a.n);
  const it = ITEMS[id];
  // 种子铺只卖种子，而且只卖当季的
  if (it.cat !== 'seed' || !it.buy) deny('not_sold_here');
  if (!plantable(id, now)) deny('not_in_season', '这季不卖这个种子');
  if ((st.coins || 0) < it.buy * n) deny('no_coins');
  give(st, id, n, ev);
  coinsMut(st, -it.buy * n, ev);
  ev.push({ type: 'buy', id, n });
}

export function stationSell(st, a, now, ev) {
  const id = needItem(a.item);
  const n = needQty(a.n, LIMITS.stack);
  const it = ITEMS[id];
  if (!it.sell) deny('cant_sell');
  take(st, id, n, ev);
  const { coins } = stationQuote(st, id, n, now);   // 同一样东西今天卖多了就便宜（rules/station.js）
  coinsMut(st, coins, ev);
  stationMarkMut(st, id, n, now);
  stat(st, 'sold', n);
  ev.push({ type: 'sell', id, n, coins });
}

/** 解锁了的衣服：人人都有的 + 穿过的 */
export function wardrobeOf(st) {
  const w = st && st.wardrobe && typeof st.wardrobe === 'object' ? st.wardrobe : {};
  const out = {};
  for (const k of ['shirt', 'pants', 'hat']) out[k] = [...new Set(WARDROBE_FREE[k].concat(Array.isArray(w[k]) ? w[k].filter(Number.isInteger) : []))].sort((a, b) => a - b);
  return out;
}

export function setLook(st, a, now, ev) {
  const l = a.look;
  if (!l || typeof l !== 'object' || Array.isArray(l)) deny('bad_look');
  const out = {};
  for (const k of Object.keys(LOOK)) {
    let v = l[k];
    if (k === 'hat') {
      // 帽子可以不传（老界面），不传就照旧；-1 = 不戴
      if (v === undefined) v = st.look && Number.isInteger(st.look.hat) ? st.look.hat : -1;
      if (!Number.isInteger(v) || v < -1 || v >= LOOK.hat) deny('bad_look');
    } else if (!Number.isInteger(v) || v < 0 || v >= LOOK[k]) deny('bad_look');
    out[k] = v;
  }
  const w = wardrobeOf(st);
  if (!w.shirt.includes(out.shirt) || !w.pants.includes(out.pants) || (out.hat !== -1 && !w.hat.includes(out.hat))) deny('locked_look', '这件还没解锁，先做出来穿上');
  st.look = out;
  ev.push({ type: 'look' });
}

/** 名字清洗：去掉首尾空白和控制字符，1..12 个字。返回清洗后的名字或 ''。 */
export function cleanName(name) {
  if (typeof name !== 'string') return '';
  // eslint-disable-next-line no-control-regex
  const s = name.replace(/[\u0000-\u001f\u007f-\u009f\u200b-\u200f\u2028-\u202e\u2066-\u2069]/g, '').trim();
  const len = Array.from(s).length;
  if (len < 1 || len > LIMITS.name) return '';
  if (/[<>&"'`]/.test(s)) return '';
  return s;
}

export function setName(st, a, now, ev) {
  const s = cleanName(a.name);
  if (!s) deny('bad_name', '名字要 1 到 12 个字，不能有特殊符号');
  st.name = s;
  ev.push({ type: 'name', name: s });
}
