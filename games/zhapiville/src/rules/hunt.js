/* 打怪：规则只管“打倒了哪只怪”这一件事，一刀一刀的打斗由浏览器演（位置、走位没法逐帧验证）。

   和一级野外的节点一样防作弊：
   - 每只怪有固定的 id（'m1:slime:3'），打倒以后这个人自己的冷却里记一笔，没刷新出来不认；
   - 打倒一只扣体力，每天从怪身上拿东西有次数上限（HUNT.daily），打够了还能打，只是不掉东西；
   - 限速：打倒一只怪至少要挥 ceil(血 / 伤害) 刀，每刀 swingMs。用一个“存量”记着（最多 burstMs），
     一刀扫倒两只、连着打几只都认，脚本一秒报一片就不行。全看传进来的 now，重放结果一样。
   - 掉多少用确定性随机（rng.js），精通打怪多掉、才有稀有掉落。
   faint：在野外被打晕。体力掉一半，什么东西都不掉（只会让自己吃亏，所以不用防）。 */
import { MOBS, MOB_KINDS, HUNT, WEAPONS, CRAFT_UP, WILD_LEVELS } from '../data/content.js';
import { dayIndex } from './time.js';
import { next, nextInt } from './rng.js';
import { eventMob, villageMob, eventDrop, tierDrop } from './village.js';
import { deny, give, spend, addXp, stat, has, masters, craftStars, extraMut, hasGear, count, coinsMut, staminaNow } from './core.js';

const MOB_RE = /^m([123]):([a-z]+):(\d{1,3})$/;

/** 'm1:slime:3' → { level, kind, n, def }，不合法返回 null */
export function parseMob(id) {
  if (typeof id !== 'string') return null;
  const m = MOB_RE.exec(id);
  if (!m) return null;
  const level = Number(m[1]), table = MOBS[level];
  if (String(Number(m[3])) === m[3]) { const e = eventMob(level, m[2], Number(m[3])); if (e) return e; }   // 活动里才有的怪（史莱姆雨、金史莱姆）
  if (!table || !has(table, m[2]) || !has(MOB_KINDS, m[2])) return null;
  const n = Number(m[3]);
  if (String(n) !== m[3] || n >= table[m[2]]) return null;   // 不接受 '03'，免得一只怪有两个 id
  return { level, kind: m[2], n, def: MOB_KINDS[m[2]] };
}

/** 某一级野外全部怪的 id（地图和测试用） */
export function allMobs(level) {
  const out = [];
  for (const [kind, n] of Object.entries(MOBS[level] || {})) for (let i = 0; i < n; i++) out.push('m' + level + ':' + kind + ':' + i);
  return out;
}

/** 这只怪现在在不在：{ ready, msLeft }。id 不对时 ready=false、msLeft=Infinity */
export function mobView(state, id, now) {
  const p = parseMob(id);
  if (!p) return { ready: false, msLeft: Infinity };
  const mobs = state && state.mobs && typeof state.mobs === 'object' ? state.mobs : null;
  const last = mobs && has(mobs, id) ? mobs[id] : 0;
  const left = last ? last + p.def.cdMs - now : 0;
  return left > 0 ? { ready: false, msLeft: left } : { ready: true, msLeft: 0 };
}

/** 现在用的武器：背包里最好的那把剑（没有就是 null = 木棍） */
export function weaponOf(state) {
  let best = null;
  for (const [id, w] of Object.entries(WEAPONS)) if (count(state || {}, id) > 0 && (!best || w.tier > WEAPONS[best].tier)) best = id;
  return best;
}

/** 一刀打掉几点血：没剑 1；有剑没精通打怪 2；精通了按剑算 */
export function hitDamage(state, now) {
  const w = weaponOf(state);
  const up = craftStars(state, 'hunt') * CRAFT_UP.huntDmg; // 打怪升级：每颗星多打一点
  if (!w) return HUNT.stick + up;
  return masters(state, 'hunt', now) ? WEAPONS[w].dmg + up : Math.min(WEAPONS[w].dmg, HUNT.unskilled);
}

/** 今天从怪身上拿了几次：{ used, max } */
export function huntQuota(state, now) {
  const h = state && state.hunt && typeof state.hunt === 'object' && state.hunt.day === dayIndex(now) ? state.hunt : null;
  return { used: h ? h.n || 0 : 0, max: HUNT.daily };
}

/** hunt { mob }：打倒了一只怪 */
export function hunt(st, a, now, ev) {
  const p = parseMob(a.mob);
  if (!p) deny('bad_mob');
  p.def = villageMob(st, a, p, now);   // 这个镇的等级该有的那一档（报高了不认）
  if (p.level > 1) {
    const cfg = WILD_LEVELS[p.level];
    if (!hasGear(st, cfg.kit)) deny('need_kit', p.level === 3 ? '要有高级工具包才能来这里' : '要有野外工具包才能来这里');
  }
  if (!mobView(st, a.mob, now).ready) deny('mob_gone');
  // 限速：存量随时间回来，最多 burstMs（一只怪本身要挥更久时，上限就是这只怪要的时间）；这一只要 ceil(血 / 伤害) 刀
  const dmg = Math.max(1, hitDamage(st));
  const cost = Math.ceil(p.def.hp / dmg) * HUNT.swingMs;
  const cap = Math.max(HUNT.burstMs, cost);
  const h0 = st.hunt && typeof st.hunt === 'object' ? st.hunt : {};
  const last = Number.isFinite(h0.at) ? h0.at : 0;
  const credit = Math.min(cap, (Number.isFinite(h0.credit) ? h0.credit : HUNT.burstMs) + Math.max(0, now - last));
  if (credit < cost) deny('too_fast_hunt');
  spend(st, p.def.stamina, now, ev);
  const d = dayIndex(now);
  const used = h0.day === d ? h0.n || 0 : 0;
  st.hunt = { day: d, n: used, at: now, credit: credit - cost };
  st.mobs = st.mobs && typeof st.mobs === 'object' ? st.mobs : {};
  st.mobs[a.mob] = now;
  // 早就刷新了的旧记录顺手清掉
  for (const k of Object.keys(st.mobs)) {
    if (k === a.mob) continue;
    const q = parseMob(k);
    if (!q || now - st.mobs[k] >= q.def.cdMs) delete st.mobs[k];
  }
  stat(st, 'hunted', 1);
  addXp(st, p.def.xp, ev);
  if (p.event) { eventDrop(st, a, p, ev); return; }
  if (used >= HUNT.daily) {
    // 今天拿够了：照样能打，只是不掉东西
    ev.push({ type: 'hunt', mob: a.mob, kind: p.kind, n: 0, full: true });
    return;
  }
  st.hunt.n = used + 1;
  const pro = masters(st, 'hunt');
  const dr = pro ? p.def.drop.pro : p.def.drop.n;
  let n = nextInt(st, dr[0], dr[1]);
  n += extraMut(st, 1, craftStars(st, 'hunt') * CRAFT_UP.huntDrop, p.def.drop.id);
  give(st, p.def.drop.id, n, ev);
  const cr = pro ? p.def.coinsPro : p.def.coins;
  const coins = nextInt(st, cr[0], cr[1]);
  coinsMut(st, coins, ev);
  // 稀有掉落：只有精通打怪才掷（不精通就不掷，随机数的用法照样固定）
  let rare = null;
  if (pro && p.def.rare && next(st) < p.def.rare.p) { give(st, p.def.rare.id, 1, ev); rare = p.def.rare.id; }
  const more = tierDrop(st, p, ev); if (more) rare = more;
  ev.push({ type: 'hunt', mob: a.mob, kind: p.kind, n, id: p.def.drop.id, coins, rare });
}

/** faint：在野外被打晕了。体力掉一半（向下取整），东西一样不掉 */
export function faint(st, a, now, ev) {
  const cur = staminaNow(st, now);
  const lost = Math.floor(cur * HUNT.faintLoss);
  if (lost > 0) {
    st.stamina = cur - lost;
    st.staminaDay = dayIndex(now);
    ev.push({ type: 'stamina', n: -lost });
  }
  stat(st, 'fainted', 1);
  ev.push({ type: 'faint', lost });
}
