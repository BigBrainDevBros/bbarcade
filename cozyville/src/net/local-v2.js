/* 游客模式（local）的完整版部分：野外被抢、摊位、电车城、工程、比赛、家、留言本、帮浇水、好友、留言板。
   全是假邻居，能确定的都按（日子、邻居、时间）算出来；玩家自己做过的事存在 localStorage['town.social.v1']。
   接口形状见 V2_SPEC.md「后端接口汇总」，失败一律 { ok:false, error:{ code, msg } }。 */
import * as rules from '../rules/index.js';
import { ECON, PROJECTS, PRIZES, SOCIAL, CONTESTS, HELP, townName } from '../data/content.js';
import { dayIndex, dayStart, season, msToNextDay, msToNextSeason, ORIGIN, DAY_MS } from '../rules/time.js';
import { randAt, hashStr } from '../rules/rng.js';
import { err } from './util.js';
import {
  NEIGHBORS, NEIGHBORS2, ALL_NPCS, npcById, FAKE_TOWNS, neighborPlot, neighborOnline, wildTaken, npcStalls,
  npcScore, NPC_DONATE_PER_DAY, NPC_DONORS, npcNotes, npcHome, npcSigns,
} from './fake-town.js';

export const SOCIAL_KEY = 'town.social.v1';
const WEEK_MS = 7 * DAY_MS;

export const V2_MSG = rules.MSG; // 说法统一放在规则里（服务器也用）
const e = (code, msg) => err(code, msg || V2_MSG[code] || rules.MSG[code] || '不行');

/**
 * ctx: { store, clock, getState(), setState(state, events), market（local 的账本，读摊位用）, emit(evt, data) }
 * 返回 { wild, stalls, town2, home, help, rank, friends, notes, takenCheck(action, now), stallActive(now), tick(now), plotFor(nb, now) }
 */
export function createLocalV2(ctx) {
  const { store, clock } = ctx;
  let soc = store.get(SOCIAL_KEY);
  if (!soc || typeof soc !== 'object') soc = {};
  soc.stall = soc.stall || null;                              // { slot, until }
  soc.project = soc.project || { done: [], key: PROJECTS[0].key, startedAt: dayStart(clock()), mine: {}, donors: {} };
  soc.helped = soc.helped || {};                              // uid → { day, cells: { 'x,y': at } }
  soc.friends = Array.isArray(soc.friends) ? soc.friends : [];
  soc.notes = Array.isArray(soc.notes) ? soc.notes : [];      // 自己发的 [{ id, text, at }]
  soc.lastNoteAt = soc.lastNoteAt || 0;
  soc.signs = soc.signs || {};                                // 我签过的：uid → [{ text, at, day }]
  soc.npcHelpAt = soc.npcHelpAt || clock();                   // 假邻居上次来帮我浇水的结算时间
  soc.seq = soc.seq || 0;
  const save = () => store.set(SOCIAL_KEY, soc);
  const state = () => ctx.getState();
  const apply = (r, extra = []) => { if (!r.ok) return r; ctx.setState(r.state, r.events.concat(extra)); save(); return { ok: true }; };

  // ------------------------------------------------------------------ 野外
  function taken(level, now) {
    const st = state();
    const mineToday = Object.keys(st.nodes || {}).filter((k) => k.startsWith('w' + level + ':') && dayIndex(st.nodes[k]) === dayIndex(now));
    return [...new Set(wildTaken(level, now, st.town).filter((id) => !mineToday.includes(id)).concat(mineToday))];
  }
  /** local 的 act 在跑规则之前问一下：这个节点是不是被假邻居采走了 */
  function takenCheck(action, now) {
    if (!action || action.type !== 'gather' || typeof action.node !== 'string') return null;
    const p = rules.parseNode(action.node);
    if (!p || p.level === 1) return null;
    const st = state();
    if (st.nodes && st.nodes[action.node] && dayIndex(st.nodes[action.node]) === dayIndex(now)) return null; // 自己采过的让规则去说
    return wildTaken(p.level, now, st.town).includes(action.node) ? { code: 'taken', msg: V2_MSG.taken } : null;
  }
  const wild = { async taken(level) { return taken(level === 3 ? 3 : 2, clock()); } };

  // ------------------------------------------------------------------ 摊位
  function stallActive(now) { return !!(soc.stall && soc.stall.until > now); }
  const stalls = {
    async list() {
      const now = clock(), st = state();
      const rows = Array.from({ length: ECON.stallCount }, (_, slot) => ({ slot, uid: null, name: null, look: null, until: 0, mine: false }));
      for (const s of npcStalls(now)) rows[s.slot] = { ...s, mine: false };
      if (stallActive(now)) rows[soc.stall.slot] = { slot: soc.stall.slot, uid: st.uid, name: st.name, look: st.look, until: soc.stall.until, mine: true };
      return rows;
    },
    async rent(slot) {
      const now = clock();
      if (!Number.isInteger(slot) || slot < 0 || slot >= ECON.stallCount) return e('bad_slot');
      if (stallActive(now)) return e('has_stall');
      if (npcStalls(now).some((s) => s.slot === slot)) return e('stall_taken');
      const r = rules.payRent(state(), ECON.stallRent);
      if (!r.ok) return r;
      soc.stall = { slot, until: dayStart(now) + DAY_MS };
      return apply(r, [{ type: 'stall', slot, until: soc.stall.until }]);
    },
  };

  // ------------------------------------------------------------------ 城、工程
  function helpedCells(uid, now) {
    const h = soc.helped[uid];
    return h && h.day === dayIndex(now) ? h.cells : null;
  }
  function plotFor(nb, now) { return neighborPlot(nb, now, helpedCells(nb.uid, now)); }

  /** 工程推进：假邻居每天捐需要量的一部分；够了就完工、换下一个、同步好处 */
  function advanceProject(now) {
    const p = soc.project;
    let changed = false;
    for (let guard = 0; guard < PROJECTS.length; guard++) {
      const def = PROJECTS.find((x) => x.key === p.key);
      if (!def) break;
      const have = projectHave(def, now);
      if (!Object.keys(def.need).every((k) => have[k] >= def.need[k])) break;
      // 完工时间：只靠假邻居的话哪天凑齐（玩家捐的那部分先扣掉）；比现在晚说明是玩家刚捐满的，就是现在。
      // 下一个工程从完工那一刻开工，这样离线很久回来，几个工程会接连盖好
      let days = 0;
      for (const [k, need] of Object.entries(def.need)) days = Math.max(days, Math.max(0, need - (p.mine[k] || 0)) / (need * NPC_DONATE_PER_DAY));
      const doneAt = Math.min(now, p.startedAt + Math.ceil(days * DAY_MS));
      p.done.push(def.key);
      const next = PROJECTS.find((x) => !p.done.includes(x.key));
      p.key = next ? next.key : null;
      p.startedAt = doneAt;
      p.mine = {}; p.donors = {};
      changed = true;
      ctx.emit('events', [{ type: 'project_done', key: def.key, name: def.name }]);
      if (!next) break;
    }
    const st = state();
    if (JSON.stringify(st.perks || []) !== JSON.stringify(p.done)) {
      const r = rules.setPerks(st, p.done);
      if (r.ok) ctx.setState(r.state, r.events);
    }
    if (changed) save();
  }
  function projectHave(def, now) {
    const days = Math.max(0, (now - soc.project.startedAt) / DAY_MS);
    const have = {};
    for (const [k, need] of Object.entries(def.need)) have[k] = Math.min(need, Math.floor(need * NPC_DONATE_PER_DAY * days) + (soc.project.mine[k] || 0));
    return have;
  }

  const town2 = {
    async list() {
      const st = state();
      return FAKE_TOWNS.map((t) => ({ id: t.id, name: t.name, pop: t.id === 'T2' ? NEIGHBORS2.length : NEIGHBORS.length + 1, mine: t.id === st.town }));
    },
    async members(townId) {
      const now = clock();
      const list = townId === 'T2' ? NEIGHBORS2 : NEIGHBORS;
      return list.map((nb) => ({ uid: nb.uid, name: nb.name, slot: nb.slot, look: nb.look, online: neighborOnline(nb, now), plot: plotFor(nb, now) }));
    },
    async project() {
      const now = clock();
      advanceProject(now);
      const p = soc.project;
      const def = PROJECTS.find((x) => x.key === p.key);
      if (!def) return { key: null, name: null, need: {}, have: {}, done: p.done.slice(), top: [] };
      const days = Math.max(0, (now - p.startedAt) / DAY_MS);
      const st = state();
      const top = NPC_DONORS.map((nb, i) => ({ name: nb.name, n: Math.floor(Object.values(def.need).reduce((a, b) => a + b, 0) * NPC_DONATE_PER_DAY * days * (0.28 - i * 0.035)) }));
      const mineN = Object.values(p.mine).reduce((a, b) => a + b, 0);
      if (mineN) top.push({ name: st.name, n: mineN, me: true });
      top.sort((a, b) => b.n - a.n);
      // 前五名；自己捐过但没进前五，也接在后面（界面上能看到自己捐了多少）
      const shown = top.filter((t) => t.n > 0).slice(0, 5);
      const me = top.find((t) => t.me);
      if (me && !shown.includes(me)) shown.push(me);
      return { key: def.key, name: def.name, perk: def.perk, need: { ...def.need }, have: projectHave(def, now), done: p.done.slice(), top: shown };
    },
    async donate(item, n) {
      const now = clock();
      advanceProject(now);
      const def = PROJECTS.find((x) => x.key === soc.project.key);
      if (!def) return e('project_done');
      if (!Object.prototype.hasOwnProperty.call(def.need, item)) return e('not_needed');
      const left = def.need[item] - projectHave(def, now)[item];
      if (left <= 0) return e('enough');
      if (!Number.isSafeInteger(n) || n < 1) return e('bad_qty');
      const k = Math.min(n, left); // 多捐的部分不收
      const r = rules.donateDebit(state(), item, k);
      if (!r.ok) return r;
      soc.project.mine[item] = (soc.project.mine[item] || 0) + k;
      const out = apply(r);
      advanceProject(now);
      return out;
    },
  };

  // ------------------------------------------------------------------ 家、留言本
  const home = {
    async get(uid) {
      const st = state();
      if (!uid || uid === st.uid) return { uid: st.uid, name: st.name, look: st.look, items: (st.home && st.home.items || []).slice(), mine: true };
      const nb = npcById(uid);
      if (!nb) return null;
      return { uid, name: nb.name, look: nb.look, items: npcHome(nb), mine: false };
    },
    async guestbook(uid) {
      const st = state(), now = clock();
      uid = uid || st.uid;
      let list;
      if (uid === st.uid) list = npcSigns(uid, now);
      else if (npcById(uid)) list = (soc.signs[uid] || []).map((x) => ({ name: st.name, text: x.text, at: x.at, mine: true }));
      else return [];
      return list.sort((a, b) => b.at - a.at).slice(0, 30);
    },
    async sign(uid, text) {
      const st = state(), now = clock();
      if (!uid || uid === st.uid) return e('own_book');
      if (!npcById(uid)) return e('no_home');
      const t = rules.cleanText(text, SOCIAL.signLen);
      if (!t) return e('empty');
      const mine = soc.signs[uid] || [];
      if (mine.some((x) => x.day === dayIndex(now))) return e('signed_today');
      mine.push({ text: t, at: now, day: dayIndex(now) });
      soc.signs[uid] = mine.slice(-30);
      save();
      return { ok: true };
    },
  };

  // ------------------------------------------------------------------ 帮浇水
  const help = {
    async water(uid, x, y) {
      const now = clock(), st = state();
      const nb = npcById(uid);
      if (!nb) return e('no_home');
      if (!Number.isInteger(x) || !Number.isInteger(y)) return e('no_cell');
      const v = rules.cellView({ plot: plotFor(nb, now) }, x, y, now);
      if (!v.tilled) return e('no_cell');
      if (v.wet) return e('not_dry');
      const r = rules.helpCost(st, now);
      if (!r.ok) return r;
      const d = dayIndex(now);
      if (!soc.helped[uid] || soc.helped[uid].day !== d) soc.helped[uid] = { day: d, cells: {} };
      soc.helped[uid].cells[x + ',' + y] = now;
      return apply(r, [{ type: 'help_water', uid, name: nb.name, x, y }]);
    },
  };

  /** 假邻居偶尔来帮你浇水：每过一小时，有两成机会某个邻居帮你浇最多 3 格干着的、种着东西的地 */
  function npcHelps(now) {
    const from = soc.npcHelpAt || now;
    soc.npcHelpAt = now;
    const st = state();
    const firstH = Math.floor(from / 3600e3) + 1, lastH = Math.floor(now / 3600e3);
    const helps = [];
    for (let h = Math.max(firstH, lastH - 24); h <= lastH; h++) {
      if (randAt(hashStr(st.uid + ':help'), h) >= 0.2) continue;
      const nb = NEIGHBORS[Math.floor(randAt(hashStr(st.uid + ':helper'), h) * NEIGHBORS.length)];
      const at = h * 3600e3;
      let k = 0;
      for (const key of Object.keys(st.plot.cells)) {
        const c = st.plot.cells[key];
        if (!c.tilled || !c.crop || (c.wetUntil || 0) > at || k >= 3) continue;
        const [x, y] = key.split(',').map(Number);
        helps.push({ x, y, by: nb.name, at });
        k++;
      }
    }
    save();
    if (!helps.length) return;
    const r = rules.applyHelps(st, helps, now);
    if (r.ok && r.events.length) ctx.setState(r.state, r.events);
  }

  // ------------------------------------------------------------------ 比赛
  function lastResult(st, now) {
    const v = rules.contestView(st, now);
    if (!v.last) return null;
    const final = NEIGHBORS.map((nb) => npcScore(nb, v.last.id, ORIGIN + (v.last.id + 1) * WEEK_MS));
    const rank = 1 + final.filter((s) => s > v.last.score).length;
    return { rank, score: v.last.score, coins: rank <= 3 && v.last.score > 0 ? PRIZES.coins[rank - 1] : 0, trophy: rank === 1 && v.last.score > 0, claimed: v.last.claimed, week: v.last.id };
  }
  const rank = {
    async season() {
      const now = clock(), st = state();
      const v = rules.contestView(st, now);
      const c = CONTESTS[season(now)];
      const town = NEIGHBORS.map((nb) => ({ uid: nb.uid, name: nb.name, look: nb.look, score: npcScore(nb, v.week, now), me: false }));
      town.push({ uid: st.uid, name: st.name, look: st.look, score: v.score, me: true });
      town.sort((a, b) => b.score - a.score || (a.me ? -1 : 1));
      const towns = FAKE_TOWNS.map((t) => ({
        id: t.id, name: t.name, mine: t.id === st.town,
        score: t.id === st.town ? town.reduce((a, b) => a + b.score, 0) : NEIGHBORS2.reduce((a, nb) => a + npcScore(nb, v.week, now), 0),
      })).sort((a, b) => b.score - a.score);
      return { theme: c.theme, name: c.name, what: c.what, endsAt: now + msToNextSeason(now), town, towns, last: lastResult(st, now) };
    },
    async claim() {
      const now = clock(), st = state();
      const last = lastResult(st, now);
      if (!last) return e('no_prize');
      const r = rules.claimSeason(st, last.rank, now);
      return apply(r);
    },
  };

  // ------------------------------------------------------------------ 好友
  const friends = {
    async list() {
      const now = clock();
      return soc.friends.map((uid) => npcById(uid)).filter(Boolean).map((nb) => ({ uid: nb.uid, name: nb.name, look: nb.look, town: nb.town, online: neighborOnline(nb, now) }));
    },
    async add(name) {
      const st = state();
      const n = typeof name === 'string' ? name.trim() : '';
      if (n && n === st.name) return e('self');
      const nb = ALL_NPCS.find((x) => x.name === n);
      if (!nb) return e('no_user');
      if (soc.friends.includes(nb.uid)) return e('already');
      if (soc.friends.length >= SOCIAL.friendsMax) return e('friends_full');
      soc.friends.push(nb.uid);
      save();
      return { ok: true, uid: nb.uid };
    },
    async remove(uid) {
      if (!soc.friends.includes(uid)) return e('not_friend');
      soc.friends = soc.friends.filter((x) => x !== uid);
      save();
      return { ok: true };
    },
  };

  // ------------------------------------------------------------------ 留言板
  const notes = {
    async list() {
      const now = clock(), st = state();
      const mine = soc.notes.map((x) => ({ id: x.id, uid: st.uid, name: st.name, look: st.look, text: x.text, at: x.at, mine: true }));
      return npcNotes(now, st.town).concat(mine).sort((a, b) => b.at - a.at).slice(0, SOCIAL.notesShown);
    },
    async post(text) {
      const now = clock();
      const t = rules.cleanText(text, SOCIAL.noteLen);
      if (!t) return e('empty');
      if (now - soc.lastNoteAt < SOCIAL.noteGapMs) return e('too_fast');
      soc.seq += 1;
      soc.notes.push({ id: 'me:' + soc.seq, text: t, at: now });
      soc.notes = soc.notes.slice(-SOCIAL.notesShown);
      soc.lastNoteAt = now;
      save();
      return { ok: true };
    },
    async remove(id) {
      const n = soc.notes.find((x) => x.id === id);
      if (!n) return typeof id === 'string' && id.startsWith('npc:') ? e('not_mine') : e('no_note');
      soc.notes = soc.notes.filter((x) => x !== n);
      save();
      return { ok: true };
    },
  };

  function tick(now) { advanceProject(now); npcHelps(now); }

  return { wild, stalls, town2, home, help, rank, friends, notes, takenCheck, stallActive, tick, plotFor, soc: () => soc };
}
