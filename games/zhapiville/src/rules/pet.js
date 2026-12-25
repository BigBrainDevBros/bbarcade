/* 蛋和小动物。家里的窝里总有一颗蛋：每天摸一下、做完当天的小事，它就热一点，热够了就破壳。
   少来一天只是不涨，不会少。窝空了的话，第二天自己又会有一颗普通的蛋。
   st.pet = {
     egg:  { kind, warm, need } | null    窝里的蛋
     next: [kind]                         买了还排着队的蛋
     own:  [{ id, c, day }]               孵出来的（c 毛色，day 哪天孵的）
     out:  下标 | -1                      现在带在身边的那只
     patDay, giftDay, hatchDay            上一次摸蛋、拿早上的礼物、破壳是哪天（dayIndex，没有过是 -1）
     fedDay: 上一次往饭盆里放吃的是哪天（老网页不认这一格，存一回就没了，最多今天能再喂一次，不会多得什么）
     bank: 窝空着的时候攒下的热度，下一颗蛋接着用
   } */
import { PETS, EGGS, PET, ITEMS, FURNITURE } from '../data/content.js';
import { deny, give, take, coinsMut, has, stat, perkSum } from './core.js';
import { dayIndex } from './time.js';
import { hashStr, randAt, next, pick } from './rng.js';

const int = (v, lo, hi, d) => (Number.isInteger(v) && v >= lo && v <= hi ? v : d);
const newEgg = (kind, need) => ({ kind, warm: 0, need: need || EGGS[kind].need });

export function newPet() { return { egg: newEgg('plain', PET.firstNeed), next: [], own: [], out: -1, patDay: -1, giftDay: -1, hatchDay: -1, fedDay: -1, bank: 0 }; }

/** 读档时洗一遍。以前的存档没有这一栏：窝里给第一颗蛋，跟新玩家一样 */
export function goodPet(p) {
  if (!p || typeof p !== 'object' || Array.isArray(p)) return newPet();
  const out = newPet();
  const e = p.egg;
  if (e === null) out.egg = null;
  else if (e && typeof e === 'object' && has(EGGS, e.kind)) { const need = int(e.need, 1, 99, EGGS[e.kind].need); out.egg = { kind: e.kind, warm: int(e.warm, 0, need, 0), need }; }
  out.next = Array.isArray(p.next) ? p.next.filter((k) => typeof k === 'string' && has(EGGS, k)).slice(0, PET.queue + 4) : [];
  out.own = Array.isArray(p.own) ? p.own.filter((o) => o && typeof o === 'object' && typeof o.id === 'string' && has(PETS, o.id) && Number.isInteger(o.c) && o.c >= 0 && o.c < PETS[o.id].c)
    .filter((o, i, a) => a.findIndex((x) => x.id === o.id && x.c === o.c) === i).map((o) => ({ id: o.id, c: o.c, day: int(o.day, -1, 1e7, -1) })) : [];
  out.out = int(p.out, -1, out.own.length - 1, out.own.length ? 0 : -1);
  for (const k of ['patDay', 'giftDay', 'hatchDay', 'fedDay']) out[k] = int(p[k], -1, 1e7, -1);
  out.bank = int(p.bank, 0, 99, 0);
  return out;
}

/** 窝空着、又过了一天：自己冒出一颗普通的蛋（只改传进来的这份） */
function tick(p, day) {
  if (p.egg || p.hatchDay >= day) return p;
  p.egg = newEgg('plain');
  settle(p);
  return p;
}
function settle(p) { const e = p.egg; if (!e || !p.bank) return; const n = Math.min(p.bank, e.need - e.warm); e.warm += n; p.bank -= n; }

/** 早上叼回来的是什么：看带在身边的那只（没带就第一只）、账号和日期，同一天怎么算都一样 */
function fetchOf(st, p, day) {
  const o = p.own[p.out] || p.own[0];
  if (!o) return null;
  const list = PETS[o.id].fetch.filter(([id]) => has(ITEMS, id)), [id, n] = list[Math.floor(randAt(hashStr(String(st.uid)), day) * list.length)];
  return { id, n: o.c === PETS[o.id].c - 1 ? n * 2 : n, pet: { id: o.id, c: o.c } };
}

/** 界面和世界用的（只读）：
 *  { egg: { kind, warm, need, ready } | null, next, own, out: { id, c } | null, i: 下标, canPat, fed: 今天喂过没有, gift: { id, n, pet } | null } */
export function petView(st, now) {
  const day = dayIndex(now), p = tick(JSON.parse(JSON.stringify(goodPet(st && st.pet))), day), e = p.egg;
  const fresh = p.own.some((o) => o.day < day);            // 昨天以前就有小动物了，今早才有东西叼回来
  return {
    egg: e ? { ...e, ready: e.warm >= e.need } : null, next: p.next, own: p.own, i: p.out, out: p.own[p.out] ? { id: p.own[p.out].id, c: p.own[p.out].c } : null,
    canPat: !!e && e.warm < e.need && p.patDay !== day, fed: p.fedDay === day,
    gift: fresh && p.giftDay !== day ? fetchOf(st, p, day) : null,
  };
}

const open = (st, now) => { st.pet = tick(goodPet(st.pet), dayIndex(now)); return st.pet; };

/** 蛋热 n 下（窝空着就先攒着）。给今天的小事用 */
export function warmMut(st, n, now, ev) {
  const p = open(st, now), e = p.egg;
  if (!e) { p.bank = Math.min(99, p.bank + n); return; }
  const was = e.warm; e.warm = Math.min(e.need, e.warm + n); p.bank = Math.min(99, p.bank + n - (e.warm - was));
  ev.push({ type: 'egg_warm', n: e.warm - was, warm: e.warm, need: e.need, ready: e.warm >= e.need });
}

/** egg_pat：摸一下蛋，一天一次 */
export function eggPat(st, a, now, ev) {
  const p = open(st, now), day = dayIndex(now);
  if (!p.egg) deny('no_egg');
  if (p.patDay === day) deny('patted');
  p.patDay = day;
  ev.push({ type: 'egg_pat' });
  warmMut(st, PET.pat + perkSum(st, 'pat'), now, ev);
}

/** egg_hatch：热够了，破壳。没有过的先出；都有了就换成铜板 */
export function eggHatch(st, a, now, ev) {
  const p = open(st, now), e = p.egg;
  if (!e) deny('no_egg');
  if (e.warm < e.need) deny('not_warm');
  const def = EGGS[e.kind], shiny = next(st) < def.shiny, all = [];
  for (const [id, w] of Object.entries(def.w)) for (let c = 0; c < PETS[id].c; c++) all.push({ id, c, w: w * (c === PETS[id].c - 1 ? (shiny ? 1000 : 0.001) : 1) });
  const mine = (x) => p.own.some((o) => o.id === x.id && o.c === x.c);
  const left = all.filter((x) => !mine(x)), got = pick(st, left.length ? left : all), isNew = left.length > 0, day = dayIndex(now);
  if (isNew) { p.own.push({ id: got.id, c: got.c, day }); p.out = p.own.length - 1; } else coinsMut(st, PET.again, ev);
  p.hatchDay = day;
  p.egg = p.next.length ? newEgg(p.next.shift()) : null;
  settle(p);
  stat(st, 'hatched', 1);
  ev.push({ type: 'hatch', id: got.id, c: got.c, kind: e.kind, isNew, shiny: got.c === PETS[got.id].c - 1 });
}

/** egg_buy { kind }：买一颗好蛋。窝空着就放进去，不然排队 */
export function eggBuy(st, a, now, ev) {
  if (typeof a.kind !== 'string' || !has(EGGS, a.kind) || !EGGS[a.kind].coins) deny('bad_egg');
  const p = open(st, now);
  if (p.egg && p.next.length >= PET.queue) deny('eggs_full');
  coinsMut(st, -EGGS[a.kind].coins, ev);
  if (p.egg) p.next.push(a.kind); else { p.egg = newEgg(a.kind); settle(p); }
  ev.push({ type: 'egg_buy', kind: a.kind, queued: p.next.length });
}

/** 送一颗好蛋：窝空着就放进去，不然排队（送的不受排队上限管） */
export function gainEggMut(st, kind, now, ev) {
  const p = open(st, now);
  if (p.egg) p.next.push(kind); else { p.egg = newEgg(kind); settle(p); }
  ev.push({ type: 'egg_gain', kind, queued: p.next.length });
}

/** pet_out { i }：带哪一只出门（-1 = 都留在家） */
export function petOut(st, a, now, ev) {
  const p = open(st, now);
  if (!Number.isInteger(a.i) || a.i < -1 || a.i >= p.own.length) deny('bad_pet');
  p.out = a.i;
  ev.push({ type: 'pet_out', i: a.i });
}

/** pet_gift：小动物早上叼回来的东西，一天一次 */
export function petGift(st, a, now, ev) {
  const p = open(st, now), v = petView(st, now);
  if (!v.gift) deny('no_gift');
  give(st, v.gift.id, v.gift.n, ev);
  p.giftDay = dayIndex(now);
  ev.push({ type: 'pet_gift', id: v.gift.id, n: v.gift.n, pet: v.gift.pet });
}

/** 喂小动物用包里的哪一样：地里的、鱼、野外采的、做好的菜里最不值钱的。家具、矿、大鱼、贵的（60 铜板以上）都不动，别一不小心喂掉宝贝 */
export function petFood(st) {
  let best = null, low = Infinity;
  for (const [id, n] of Object.entries((st && st.inv) || {})) {
    const it = has(ITEMS, id) && ITEMS[id]; if (!(n > 0) || !it || !eats(id, it) || !((it.sell || 0) < low) || it.sell > 60) continue;
    best = id; low = it.sell || 0;
  }
  return best;
}
const eats = (id, it) => !FURNITURE[id] && ((it.cat === 'crop' && id !== 'cotton') || it.cat === 'fish' || (it.cat === 'food' && !!it.fill) || WILDFOOD.includes(id));
const WILDFOOD = ['berry', 'mushroom', 'herb', 'honey'];

/** pet_feed：往饭盆里放一样吃的，一天一次。只图它们高兴，不给铜板、经验，也不焐蛋 */
export function petFeed(st, a, now, ev) {
  const p = open(st, now), day = dayIndex(now);
  if (!p.own.length) deny('no_pet');
  if (p.fedDay === day) deny('fed');
  const id = petFood(st); if (!id) deny('no_petfood');
  take(st, id, 1);
  p.fedDay = day;
  ev.push({ type: 'pet_feed', id });
}
