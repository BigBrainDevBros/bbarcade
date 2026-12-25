/* 镇规划：村长给全镇定的那几样（街名、风景、排法、公共地上摆什么、提前开街）。数和规矩的形状在 data/townplan.js，这里只管存和取。

   能不能改由数据库说了算（supabase/zhapiville-townplan.sql），这边只问和转告：
     cz_town_view(p_town)                  现在的规划、第几版、上一次谁改了什么
     cz_town_set(p_town, p_patch, p_rev)   村长改一次。只送改了的那几样；手里的版本旧了，库里不收，先看新的再改
   patch：{ open?, streets?: { '1': { name?, look?, layout? } }, public?: { sq_nw: 'flowers' } }，值是 null = 放回本来的样子。
   改动几十秒之内传到每个人那儿（和村长一样，隔一会儿看一眼，切回来马上看）。
   库里还没有这两个函数时 status 是 'off'：全镇用本来的规划，面板照样看得了，只是定不下来。
   上一次看到的规划在本机留一份，下次进镇先照它搭，不会先搭一遍旧的再换。 */
import { err } from './util.js';
import { cleanLine } from './chat.js';
import { cleanPlan, defaultPlan, SPOTS } from '../data/townplan.js';
import { streetsFor, capacity, slotsOf, streetOf } from '../data/homes.js';

export const STREET_NAME_MAX = 8;
export const PLAN_KEY = 'town.plan.v1';       // 本机试玩的那份
const SEEN_KEY = 'zv.plan';                   // 联网时上一次看到的
const EVERY_MS = 60000, OFF_MS = 175000;
const NOT_READY = /^(PGRST202|PGRST205|42883|42P01|404)$/;

const MSG = {
  not_ready: '还没开放',
  not_mayor: '只有村长能改',
  rename: '先换个名字',
  stale: '刚有人改过，看一眼新的再定',
  lived: '这条街有人住了，排法不能再动',
  bad_name: '街名写 1 到 ' + STREET_NAME_MAX + ' 个字',
  bad_words: '这个名字不能用，换一个',
  bad_street: '这条街还没有',
  bad_open: '前面那条街还空着',
  bad: '这样改不了',
  slow: '改得太快了，歇一下再定',
  busy: '正在定，等一下',
  offline: '没连上，再试一次',
};
const fail = (code) => err(MSG[code] ? code : 'offline', MSG[code] || MSG.offline);
const has = (o, k) => Object.prototype.hasOwnProperty.call(o, k);
const obj = (v) => (v && typeof v === 'object' && !Array.isArray(v) ? v : {});

/** 把一份改动盖到规划上，得到新的一份（预览和本机试玩都用它，和库里算的一样） */
export function mergePlan(plan, patch) {
  const p = JSON.parse(JSON.stringify(plan || defaultPlan())), q = obj(patch);
  if (has(q, 'open')) p.open = q.open | 0;
  for (const [s, v] of Object.entries(obj(q.streets))) { const o = { ...p.streets[s] }; for (const k of ['name', 'look', 'layout']) if (has(obj(v), k)) { if (v[k] === null || v[k] === '') delete o[k]; else o[k] = v[k]; } p.streets[s] = o; }
  for (const [id, d] of Object.entries(obj(q.public))) { if (d === null) delete p.public[id]; else p.public[id] = d; }
  return cleanPlan(p);
}
/** 改来改去又改回原样的那几样去掉。什么都没剩 → null */
export function trimPatch(plan, patch) {
  const q = obj(patch), out = {}, st = {}, pb = {};
  if (has(q, 'open') && q.open !== plan.open) out.open = q.open;
  for (const [s, v] of Object.entries(obj(q.streets))) { const o = {}, was = plan.streets[s] || {}; for (const k of Object.keys(obj(v))) if ((v[k] || null) !== (was[k] || null)) o[k] = v[k] || null; if (Object.keys(o).length) st[s] = o; }
  for (const [id, d] of Object.entries(obj(q.public))) if ((d || null) !== (plan.public[id] || null)) pb[id] = d;
  if (Object.keys(st).length) out.streets = st;
  if (Object.keys(pb).length) out.public = pb;
  return Object.keys(out).length ? out : null;
}

/** 联网的那一头（town-live.js 用） */
export function liveTownPlan(q, db, clean) {
  return {
    ...clean,
    view: (town) => q(db.rpc('cz_town_view', { p_town: town })),
    set: (town, patch, rev) => q(db.rpc('cz_town_set', { p_town: town, p_patch: patch, p_rev: rev })),
  };
}
/** 本机试玩：镇是自己的，想怎么改就怎么改，存在本机 */
export function soloTownPlan(store) {
  const load = () => { const b = store.get(PLAN_KEY); return b && typeof b === 'object' ? { plan: cleanPlan(b.plan), rev: b.rev | 0, last: b.last || null } : { plan: defaultPlan(), rev: 0, last: null }; };
  return {
    solo: true, cleanName: (n) => String(n || ''),
    async view() { return { ok: true, ...load() }; },
    async set(town, patch, rev, name) {
      const b = load(); if (b.rev !== rev) return { ok: false, code: 'stale' };
      const n = { plan: mergePlan(b.plan, patch), rev: rev + 1, last: { name, patch, at: Date.now() } }; store.set(PLAN_KEY, n); return { ok: true, ...n };
    },
  };
}

const unref = (t) => { if (t && typeof t.unref === 'function') t.unref(); return t; };

/**
 * 给界面和世界用的。
 *   status      'loading' 还没取到 | 'ok' | 'off' 库里还没有 | 'err' 没连上
 *   plan()      洗干净的规划（任何时候都有，没取到就是本来的样子）
 *   last()      null | { name, patch, at } 上一次谁改了什么
 *   canEdit()   我现在能不能改（联网时要是村长；代班的也算）
 *   save(patch) → { ok } 或 { ok:false, error }
 *   on(fn)      规划、状态变了叫一声；返回退订
 */
export function createTownPlan({ P = {}, mayor = null, getState = () => ({}) } = {}) {
  const src = P.townplan || null, subs = new Set(), solo = !!(src && src.solo);
  const keep = { get() { try { return JSON.parse(localStorage.getItem(SEEN_KEY)); } catch (e) { return null; } }, set(v) { try { if (v) localStorage.setItem(SEEN_KEY, JSON.stringify(v)); else localStorage.removeItem(SEEN_KEY); } catch (e) { /* 记不住就算了 */ } } };
  const town = () => String(getState().town || 'T1');
  const seen = src && !solo ? keep.get() : null;
  let status = src ? 'loading' : 'off', plan = seen && seen.town === town() ? cleanPlan(seen.plan) : defaultPlan(), rev = 0, last = null, at = '';
  let entered = false, dead = false, pulling = null, pulledAt = -1e12, beat = null, busy = false, fails = 0;
  const fire = () => { for (const fn of Array.from(subs)) { try { fn(); } catch (e) { if (typeof console !== 'undefined') console.error('[town] 镇规划监听器出错', e); } } };
  const sig = () => status + rev + JSON.stringify(plan) + JSON.stringify(last);
  const hidden = () => typeof document !== 'undefined' && !!document.hidden;
  function take(r) {
    const l = r.last;
    plan = cleanPlan(r.plan); rev = r.rev | 0; at = town(); status = 'ok'; fails = 0;
    last = l && typeof l === 'object' && Number.isFinite(l.at) ? { name: src.cleanName(l.name), patch: obj(l.patch), at: l.at } : null;
    if (!solo) keep.set({ town: at, plan });
  }
  function pull() {
    if (!src || dead || !entered) return Promise.resolve();
    if (pulling) return pulling;
    pulledAt = Date.now(); const was = sig(), t = town(), r0 = rev;
    pulling = Promise.resolve().then(() => src.view(t))
      .then((r) => { if (dead) return; if (!r || !r.ok) throw new Error('view'); if (r0 === rev || at !== t || (r.rev | 0) > rev) take(r); })       // 问的时候自己刚定了新的：别拿旧的盖掉
      .catch((e) => { if (dead) return; if (NOT_READY.test(String(e && e.code))) { status = 'off'; plan = defaultPlan(); rev = 0; last = null; keep.set(null); } else { fails++; if (status !== 'ok') status = fails > 2 ? 'err' : 'loading'; } })
      .then(() => { pulling = null; if (!dead && was !== sig()) fire(); });
    return pulling;
  }
  const due = () => { if (!hidden() && Date.now() - pulledAt > (status === 'off' ? OFF_MS : status === 'ok' ? EVERY_MS : 8000)) pull(); };

  return {
    get status() { return status; },
    solo,
    plan: () => plan,
    last: () => last,
    canEdit: () => solo || !!(src && mayor && mayor.is(String(P.uid || ''))),
    async save(patch) {
      if (!src || status === 'off') return fail('not_ready');
      if (busy) return fail('busy');
      const q = trimPatch(plan, patch); if (!q) return { ok: true };
      for (const v of Object.values(q.streets || {})) if (v.name) { const n = cleanLine(v.name); if (!n || Array.from(n).length > STREET_NAME_MAX) return fail('bad_name'); v.name = n; }
      busy = true;
      try {
        if (status !== 'ok') { await pull(); if (status !== 'ok') return fail(status === 'off' ? 'not_ready' : 'offline'); }
        const r = await src.set(town(), q, rev, getState().name);
        if (!r || !r.ok) { const code = String((r && r.code) || 'offline'); if (/^(stale|not_mayor|lived|bad_open|bad_street)$/.test(code)) { await pulling; await pull(); if (mayor && code === 'not_mayor') mayor.pull(); } return fail(code); }
        take(r); fire(); return { ok: true };
      } catch (e) { return fail(NOT_READY.test(String(e && e.code)) ? 'not_ready' : 'offline'); } finally { busy = false; }
    },
    pull,
    on(fn) { subs.add(fn); return () => subs.delete(fn); },
    /** 进了镇以后 local.js 叫一声；借住的人也叫，看得见街名和风景 */
    enter() {
      if (entered || dead || !src) return;
      entered = true; pull(); if (solo) return;
      beat = unref(setInterval(due, 15000));
      if (typeof document !== 'undefined' && document.addEventListener) document.addEventListener('visibilitychange', due);
    },
    stop() { dead = true; if (beat) clearInterval(beat); beat = null; if (typeof document !== 'undefined' && document.removeEventListener) document.removeEventListener('visibilitychange', due); },
  };
}

/** 世界跟着规划走：现在给一次，以后变一次给一次（main.js 搭好世界叫） */
export function wirePlan(game) {
  const t = game.backend && game.backend.townplan; if (!t) return;
  const set = () => { if (game.world && game.world.setPlan) game.world.setPlan(t.plan()); };
  t.on(set); set();
}
/** 镇现在什么样：{ town, streets, plan, members, capacity, free }。世界那边有 townState 就听它的，没有就照名单自己算；plan 传进来就按那份算（预览） */
export function townInfo(game, members, plan) {
  const w = game.world && game.world.townState ? game.world.townState() : null, list = (members || (w && w.members) || []).filter((m) => m && Number.isInteger(m.slot));
  const p = plan || (w && w.plan) || (game.backend.townplan ? game.backend.townplan.plan() : defaultPlan()), slots = list.map((m) => m.slot), streets = streetsFor(slots, p), cap = capacity(streets, p);
  let used = 0; const taken = new Set(slots); for (let s = 0; s <= streets; s++) for (const n of slotsOf(p, s)) if (taken.has(n)) used++;
  return { town: String((w && w.town) || (game.state && game.state.town) || 'T1'), streets, plan: p, members: list, capacity: cap, free: cap - used, used };
}
/** 这条街上有没有人住（有人住就不能换排法） */
export const livedIn = (members, s) => members.some((m) => streetOf(m.slot) === s);
export const SPOT_IDS = SPOTS.map((s) => s.id);
