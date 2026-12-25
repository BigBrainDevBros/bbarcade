/* 今天的小事：每天三件，做完一件蛋就热一点。按账号和日期定，刷新不变；隔天换新的，没做完不扣什么。
   st.today = { day, ids: [三件], got: { id: 做了多少 }, done: [做完的] } */
import { TODAY, PET } from '../data/content.js';
import { addXp, coinsMut, has, stat } from './core.js';
import { dayIndex } from './time.js';
import { hashStr, randAt } from './rng.js';
import { warmMut } from './pet.js';

function choose(st, day) {
  if (Number.isFinite(st.createdAt) && dayIndex(st.createdAt) === day) return TODAY.first.slice();
  const seed = hashStr('today:' + st.uid), left = Object.keys(TODAY.pool).filter((k) => k !== 'craft' || (st.crafts || []).some((c) => c === 'wood' || c === 'tailor')), out = [];
  for (let i = 0; out.length < TODAY.count && left.length; i++) out.push(left.splice(Math.floor(randAt(seed, day * 8 + i) * left.length), 1)[0]);
  return out;
}
export function goodToday(t) {
  if (!t || typeof t !== 'object' || Array.isArray(t) || !Number.isInteger(t.day) || !Array.isArray(t.ids)) return null;
  const ids = t.ids.filter((k, i, a) => typeof k === 'string' && has(TODAY.pool, k) && a.indexOf(k) === i).slice(0, TODAY.count);
  if (ids.length < TODAY.count) return null;
  const got = {}; for (const k of ids) { const n = t.got && t.got[k]; if (Number.isSafeInteger(n) && n > 0) got[k] = Math.min(n, TODAY.pool[k].n); }
  return { day: t.day, ids, got, done: (Array.isArray(t.done) ? t.done : []).filter((k, i, a) => ids.includes(k) && a.indexOf(k) === i) };
}
const current = (st, now) => { const d = dayIndex(now), t = goodToday(st.today); return t && t.day === d ? t : { day: d, ids: choose(st, d), got: {}, done: [] }; };

/** 只读：[{ id, icon, name, have, need, done }] × 3 */
export function todayView(st, now) {
  if (!st) return [];
  const t = current(st, now);
  return t.ids.map((id) => { const d = TODAY.pool[id], done = t.done.includes(id); return { id, icon: d.icon, name: d.name, have: done ? d.n : Math.min(d.n, t.got[id] || 0), need: d.n, done }; });
}

/** 上一次动过手是哪天（没有就是 null）：每天头一个动作都会记下 today.day；staminaDay 是以前的存档里的 */
export function playedDay(st) {
  const l = [st && st.today && st.today.day, st && st.staminaDay, st && Number.isFinite(st.createdAt) ? dayIndex(st.createdAt) : null].filter(Number.isInteger);
  return l.length ? Math.max(...l) : null;
}

/** 动作成功以后调一次：看这次的事件，把今天的小事往前推 */
export function trackTodayMut(st, now, ev) {
  if (!ev.length) return;
  /* 今天头一回动手就把三件定下来：选了手艺、学了新的，今天这三件也不半路换（选手艺本身就是头一回动手的，按选之前算） */
  const had = goodToday(st.today), set = !had || had.day !== dayIndex(now), t = current(set && ev.some((e) => e.type === 'crafts' && !e.fee) ? { ...st, crafts: [] } : st, now), list = ev.slice();
  let hit = set;
  for (const id of t.ids) {
    if (t.done.includes(id)) continue;
    const d = TODAY.pool[id];
    let n = 0;
    for (const e of list) if (Object.keys(d.on).every((k) => e[k] === d.on[k])) n += d.by ? Math.max(0, Math.floor(Number(e[d.by]) || 0)) : 1;
    if (!n) continue;
    hit = true;
    t.got[id] = Math.min(d.n, (t.got[id] || 0) + n);
    if (t.got[id] < d.n) continue;
    t.done.push(id);
    ev.push({ type: 'today', id, done: t.done.length, of: t.ids.length });
    try { coinsMut(st, TODAY.coins, ev); } catch (e) { /* 铜板满了就不加 */ }
    addXp(st, TODAY.xp, ev);
    warmMut(st, PET.task, now, ev);
    if (t.done.length === t.ids.length) stat(st, 'fullDays', 1);
  }
  if (hit) st.today = t;
}
