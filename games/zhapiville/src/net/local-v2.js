/* local 后端的完整版部分：野外先到先得、摊位、电车城、工程、比赛、家、留言本、帮浇水、好友、留言板。
   城里没有假人。“别的人”全部来自 P（town-solo.js：一个人也没有；town-live.js：登录了的真人玩家）。
   玩家自己做过的事存在 storage['town.social.v1']。
   接口形状见 V2_SPEC.md「后端接口汇总」，失败一律 { ok:false, error:{ code, msg } }。 */
import * as rules from '../rules/index.js';
import { ECON, PROJECTS, PRIZES, SOCIAL, CONTESTS, townName } from '../data/content.js';
import { dayIndex, dayStart, season, msToNextSeason, DAY_MS } from '../rules/time.js';
import { err, NET_MSG } from './util.js';
import { goodFolk, folkAdd, folkOf } from './folk.js';

export const SOCIAL_KEY = 'town.social.v1';
const CLAIM_MS = 3000;

export const V2_MSG = rules.MSG; // 说法统一放在规则里（服务器也用）
const EXTRA_MSG = { offline: NET_MSG.offline, no_user: '没找到叫这个名字的人', self: '这是你自己' };
const e = (code, msg) => err(code, msg || V2_MSG[code] || rules.MSG[code] || EXTRA_MSG[code] || '不行');
const off = () => e('offline');

/**
 * ctx: { store, clock, P（城里别的人从哪儿来）, getState(), setState(state, events), commit() 云存档存成功了吗, ops() 操作号那一套（ops.js）, emit(evt, data) }
 * 返回 { wild, stalls, town2, home, help, rank, friends, notes, invite, claimNode(action, now), stallActive(now), tick(now), welcome(info) }
 */
export function createLocalV2(ctx) {
  const { store, clock, P } = ctx;
  let soc = store.get(SOCIAL_KEY);
  if (!soc || typeof soc !== 'object') soc = {};
  soc.stall = soc.stall || null;                              // { slot, until }
  // 工程：自己给每个工程捐过多少（没联网时进度只看这个；联网时以全城的账本为准）
  if (!soc.project || typeof soc.project !== 'object') soc.project = {};
  if (!soc.project.gifts || typeof soc.project.gifts !== 'object') {
    // 以前的存档：{ done, key, mine }。自己捐的那部分带过来；以前盖好的记着（没联网时还算盖好）
    const old = soc.project;
    soc.project = { gifts: {}, legacyDone: Array.isArray(old.done) ? old.done.slice() : [], seen: null };
    if (old.key && old.mine && typeof old.mine === 'object') soc.project.gifts[old.key] = { ...old.mine };
  }
  soc.friends = Array.isArray(soc.friends) ? soc.friends.filter((x) => typeof x === 'string' && !x.startsWith('npc')) : [];
  soc.notes = Array.isArray(soc.notes) ? soc.notes : [];      // 没联网时自己发的 [{ id, text, at }]
  soc.lastNoteAt = soc.lastNoteAt || 0;
  soc.signed = soc.signed && typeof soc.signed === 'object' ? soc.signed : {};   // 我哪天在谁家签过：uid → day
  soc.invited = Array.isArray(soc.invited) ? soc.invited : [];                   // 已经知道的、我请来的人
  soc.seq = soc.seq || 0;
  soc.folk = goodFolk(soc.folk);                              // 我和每个人之间发生过的事（folk.js）
  delete soc.helped; delete soc.signs; delete soc.npcHelpAt;  // 以前给假邻居记的账
  const save = () => store.set(SOCIAL_KEY, soc);
  const state = () => ctx.getState();
  const apply = (r, extra = []) => { if (!r.ok) return r; ctx.setState(r.state, r.events.concat(extra)); save(); return { ok: true }; };

  // 最近一次看到的各家（帮浇水时要对着那家的地判断）
  const seen = new Map();
  function withHelps(m, now) {
    if (!m.helps || !m.helps.length) return m.plot || { cells: {} };
    const r = rules.applyHelps({ v: rules.STATE_VERSION, plot: m.plot || { cells: {} } }, m.helps, now);
    return r.ok ? r.state.plot : m.plot;
  }
  function memberView(m, now) {
    seen.set(m.uid, m);
    return { uid: m.uid, name: m.name, slot: m.slot, look: m.look, online: !!m.online, plot: withHelps(m, now), helped: (m.helps || []).filter((h) => h.mine).map((h) => h.x + ',' + h.y) };
  }

  // ------------------------------------------------------------------ 野外
  async function taken(level, now, town) {
    const st = rules.abroad(state(), town || state().town, now);
    const mineToday = Object.keys(st.nodes || {}).filter((k) => k.startsWith('w' + level + ':') && dayIndex(st.nodes[k]) === dayIndex(now));
    let others = [];
    try { others = (await P.wildTaken(town || st.town, dayIndex(now), level)) || []; } catch (x) { others = []; }
    return [...new Set(others.concat(mineToday))];
  }
  /** local 的 act：规则说“能采”以后，再去全城的账上占这个节点。别人先占了 → 返回错误；没连上就先让采 */
  async function claimNode(action, now) {
    if (!action || action.type !== 'gather' || typeof action.node !== 'string') return null;
    const p = rules.parseNode(action.node);
    if (!p || p.level === 1) return null;
    const st = state(), town = typeof action.town === 'string' ? action.town : st.town;   // 拿着票去别的镇采：占的是那个镇的
    if (rules.lodging(st)) return null;   // 新人还没有门牌，占不了全镇的账：先让他采
    // 最多等 3 秒：网卡住时先让采，别让后面的动作都排着队等
    let t = null;
    const slow = new Promise((ok) => { t = setTimeout(() => ok(true), CLAIM_MS); });
    try { return (await Promise.race([P.wildTake(town, dayIndex(now), action.node), slow])) ? null : { code: 'taken', msg: V2_MSG.taken }; }
    catch (x) { return town !== st.town && x && x.code === '42501' ? { code: 'no_ticket', msg: V2_MSG.no_ticket } : null; }   // 别的镇：库里说没票就是没票
    finally { clearTimeout(t); }
  }
  const wild = { async taken(level, town) { return taken(level === 3 ? 3 : 2, clock(), town); } };

  // ------------------------------------------------------------------ 摊位
  function stallActive(now) { return !!(soc.stall && soc.stall.until > now); }
  const stalls = {
    async list() {
      const now = clock(), st = state();
      const rows = Array.from({ length: ECON.stallCount }, (_, slot) => ({ slot, uid: null, name: null, look: null, until: 0, mine: false }));
      let got = [];
      try { got = (await P.stalls(now)) || []; } catch (x) { got = []; }
      for (const s of got) {
        if (!Number.isInteger(s.slot) || s.slot < 0 || s.slot >= ECON.stallCount || !(s.until > now) || s.uid === st.uid) continue;
        rows[s.slot] = { slot: s.slot, uid: s.uid, name: s.name, look: s.look, until: s.until, mine: false };
      }
      if (stallActive(now)) rows[soc.stall.slot] = { slot: soc.stall.slot, uid: st.uid, name: st.name, look: st.look, until: soc.stall.until, mine: true };
      return rows;
    },
    async rent(slot) {
      const now = clock();
      if (!Number.isInteger(slot) || slot < 0 || slot >= ECON.stallCount) return e('bad_slot');
      if (stallActive(now)) return e('has_stall');
      const pre = rules.payRent(state(), ECON.stallRent);
      if (!pre.ok) return pre;
      const until = dayStart(now) + DAY_MS;
      const out = await ctx.ops().run('rent', { slot, name: state().name, look: state().look, until, now });
      if (!out.ok) return out.error ? out : e(out.code || 'stall_taken');
      return { ok: true };
    },
  };

  // ------------------------------------------------------------------ 门票：去别的镇的野外
  /* open：库里有没有票据那张表。null 还没问到 / 没连上，false 还没建（SQL 没跑）→ 跟以前一样，牌子上说一句还没开放 */
  const fares = {
    open: null,
    has(town) { return rules.ticketOn(state(), town, clock()); },
    async check() {
      const now = clock();
      try {
        /* 只问表在不在。买了、存档却没存上的那种，由操作账（ops.js）补，这里补就成白送了 */
        fares.open = Array.isArray(await P.tickets(dayIndex(now)));
      } catch (x) { /* 没连上：先当不知道 */ }
      return fares.open;
    },
    async buy(town) {
      const now = clock();
      if (fares.has(town)) return { ok: true };
      if (!fares.open && !(await fares.check())) return fares.open === false ? e('not_open', '还没开放') : off();
      const pre = rules.buyTicket(state(), town, now);
      if (!pre.ok) return pre;
      const out = await ctx.ops().run('ticket', { town, day: dayIndex(now) });
      if (!out.ok) return out.error ? out : out.code === 'bad_ticket' ? e('bad_ticket') : off();
      return { ok: true };
    },
  };

  // ------------------------------------------------------------------ 城、工程
  /** 全城给工程捐的东西：[{ key, item, uid, name, n }]。没联网时只有自己捐的 */
  async function giftRows() {
    const st = state();
    const town = await P.gifts(st.town);
    if (Array.isArray(town)) return town;
    const rows = [];
    for (const [key, items] of Object.entries(soc.project.gifts)) for (const [item, n] of Object.entries(items || {})) if (n > 0) rows.push({ key, item, uid: st.uid, name: st.name, n });
    return rows;
  }
  /** 按顺序一个个盖：前一个凑齐了才轮到下一个。→ { done[], def（正在盖的，全盖完是 null）, have{}, rows[] } */
  function ledger(rows) {
    const done = P.kind === 'solo' ? soc.project.legacyDone.filter((k) => PROJECTS.some((p) => p.key === k)) : [];
    let def = null, have = {};
    for (const p of PROJECTS) {
      if (done.includes(p.key)) continue;
      const h = {};
      for (const [k, need] of Object.entries(p.need)) h[k] = Math.min(need, rows.reduce((a, r) => a + (r.key === p.key && r.item === k ? Math.max(0, r.n | 0) : 0), 0));
      if (Object.keys(p.need).every((k) => h[k] >= p.need[k])) { done.push(p.key); continue; }
      def = p; have = h; break;
    }
    return { done, def, have, rows };
  }
  /** 盖好的工程同步成好处；这次才看到盖好的，说一声 */
  function syncProject(L) {
    const st = state();
    if (JSON.stringify(st.perks || []) !== JSON.stringify(L.done)) {
      const r = rules.setPerks(st, L.done);
      if (r.ok) ctx.setState(r.state, r.events);
    }
    /* vseen：这一版记的“看到过盖好的”。没刷新的旧网页只认识前三项，会把 seen 改短；另记一份，来回换着开也不会把老工程再庆祝一遍 */
    const before = Array.isArray(soc.project.vseen) ? soc.project.vseen : soc.project.seen;
    if (!Array.isArray(before) || !Array.isArray(soc.project.vseen) || before.join() !== L.done.join()) {
      if (Array.isArray(before)) for (const k of L.done) if (!before.includes(k)) { const d = PROJECTS.find((x) => x.key === k); ctx.emit('events', [{ type: 'project_done', key: k, name: d ? d.name : k, level: rules.levelFor(L.done.length) }]); }
      soc.project.seen = L.done.slice(); soc.project.vseen = L.done.slice(); save();
    }
  }
  async function projectNow() { const L = ledger(await giftRows()); syncProject(L); return L; }

  /** 正在修的这一项到几成了（0..1）：每样东西各算各的，再平均。铜板数大，不能让它一个人说了算 */
  const pctOf = (L) => { const k = L.def ? Object.keys(L.def.need) : []; return k.length ? k.reduce((a, x) => a + (L.have[x] || 0) / L.def.need[x], 0) / k.length : 0; };
  const nextOf = (L) => { const i = L.def ? PROJECTS.indexOf(L.def) : -1, n = i >= 0 ? PROJECTS[i + 1] : null; return n ? { key: n.key, name: n.name, perk: n.perk } : null; };
  /* 别的镇修到哪儿了：一分钟问一次。问不到就用上回的 */
  const others = new Map();
  /** 打的是别的镇野外的怪：把那个镇的等级盖上去（规则按它认档次）。只信自己查到的，不信动作里带来的 */
  function stampLevel(a) {
    if (!a || a.type !== 'hunt') return a;
    const { lv, ...b } = a;
    if (typeof b.town !== 'string' || b.town === state().town) { delete b.town; return b; }
    const o = others.get(b.town); return { ...b, lv: o ? o.level : 1 };
  }

  const town2 = {
    /** 某个镇的样子：{ level, done, key, pct }。世界画房子、放怪用 */
    async village(town) {
      const o = others.get(town);
      if (o && clock() - o.at < 60000) return o;
      let rows = null; try { rows = await P.gifts(town); } catch (x) { rows = null; }
      if (!Array.isArray(rows)) return o || null;
      const L = ledger(rows), v = { level: rules.levelFor(L.done.length), done: L.done.slice(), key: L.def ? L.def.key : null, pct: pctOf(L), at: clock() };
      others.set(town, v); return v;
    },
    async list() {
      const st = state(), now = clock();
      let rows = [];
      try { rows = (await P.towns(rules.contestView(st, now).week)) || []; } catch (x) { rows = []; }
      const out = rows.filter((t) => t && typeof t.id === 'string' && t.pop > 0).map((t) => ({ id: t.id, name: townName(t.id), pop: t.pop, mine: t.id === st.town }));
      if (!out.some((t) => t.mine)) out.unshift({ id: st.town, name: townName(st.town), pop: 1, mine: true });
      return out.sort((a, b) => (b.mine - a.mine) || (b.pop - a.pop) || a.id.localeCompare(b.id));
    },
    /** 这座城里别的人（不含自己）。没连上就抛错，调用方决定怎么办 */
    async members(townId) {
      const st = state(), now = clock();
      const rows = (await P.members(townId || st.town)) || [];
      return rows.filter((m) => m && m.uid !== st.uid).map((m) => memberView(m, now));
    },
    async raw(townId) { const st = state(); return ((await P.members(townId || st.town)) || []).filter((m) => m && m.uid !== st.uid); },
    async project() {
      const st = state();
      let L;
      try { L = await projectNow(); } catch (x) { L = ledger([]); L.done = (st.perks || []).slice(); L.def = rules.currentProject(L.done); L.have = {}; }
      const def = L.def;
      const grow = { level: rules.levelFor(L.done.length), pct: pctOf(L), next: nextOf(L) };
      if (!def) return { key: null, name: null, need: {}, have: {}, done: L.done.slice(), top: [], ...grow };
      const by = new Map();
      for (const r of L.rows) if (r.key === def.key && r.n > 0 && Object.prototype.hasOwnProperty.call(def.need, r.item)) { const t = by.get(r.uid) || { name: r.name, n: 0, me: r.uid === st.uid }; t.n += r.n; by.set(r.uid, t); }
      const top = [...by.values()].sort((a, b) => b.n - a.n);
      // 前五名；自己捐过但没进前五，也接在后面（界面上能看到自己捐了多少）
      const shown = top.slice(0, 5);
      const me = top.find((t) => t.me);
      if (me && !shown.includes(me)) shown.push(me);
      const have = {};
      for (const k of Object.keys(def.need)) have[k] = L.have[k] || 0;
      return { key: def.key, name: def.name, perk: def.perk, need: { ...def.need }, have, done: L.done.slice(), top: shown.map((t) => (t.me ? { name: st.name, n: t.n, me: true } : { name: t.name, n: t.n })), ...grow };
    },
    async donate(item, n) {
      let L;
      try { L = await projectNow(); } catch (x) { return off(); }
      const def = L.def;
      if (!def) return e('project_done');
      if (!Object.prototype.hasOwnProperty.call(def.need, item)) return e('not_needed');
      const left = def.need[item] - (L.have[item] || 0);
      if (left <= 0) return e('enough');
      if (!Number.isSafeInteger(n) || n < 1) return e('bad_qty');
      const k = Math.min(n, left); // 多捐的部分不收
      const st = state();
      const pre = rules.donateDebit(st, item, k);
      if (!pre.ok) return pre;
      // 传的是“这次加多少”和“一共要多少”：两个人抢着捐满时，库里只收差的那点，收多少扣多少
      const out = await ctx.ops().run('give', { town: st.town, key: def.key, item, n: k, need: def.need[item], name: st.name });
      if (!out.ok) return out.error ? out : out.code === 'enough' ? e('enough') : off();
      try { await projectNow(); } catch (x) { /* 下次再同步 */ }
      return { ok: true };
    },
  };

  /** 把库里的结果算进自己这边（ops.js 调）：捐出去的扣掉，租金付掉。补算时东西可能不够了，有多少扣多少 */
  function applyOp(kind, res, args) {
    if (kind === 'give') {
      const item = res.item !== undefined ? res.item : args.item, key = res.key !== undefined ? res.key : args.key;
      const n = Math.max(0, Math.floor(Number(res.n !== undefined ? res.n : args.n)) || 0);
      const st = state(), have = item === 'coins' ? st.coins : (st.inv && st.inv[item]) || 0;
      const k = Math.min(n, Math.max(0, have));
      const r = k > 0 ? rules.donateDebit(st, item, k) : { ok: true, state: st, events: [] };
      if (!r.ok) return r;
      const g = soc.project.gifts[key] || (soc.project.gifts[key] = {});
      g[item] = (g[item] || 0) + n;
      return apply(r);
    }
    if (kind === 'ticket') {
      const town = res.town !== undefined ? res.town : args.town, day = Number(res.day !== undefined ? res.day : args.day), now = clock();
      if (day !== dayIndex(now) || town === state().town) return { ok: true };      // 补算得太晚，票过期了：不收钱
      /* 库里早就有这张票（have）：钱是买的那次收的，这次只把票补上 */
      return apply(rules.buyTicket(state(), town, now, res.have ? 0 : Math.min(rules.FARE, Math.max(0, state().coins))));
    }
    if (kind === 'rent') {
      const slot = res.slot !== undefined ? res.slot : args.slot, until = Number(res.until !== undefined ? res.until : args.until);
      if (!(until > clock()) || !Number.isInteger(slot)) return { ok: true };       // 补算得太晚，摊位已经到期：不收钱
      const k = Math.min(ECON.stallRent, Math.max(0, state().coins));
      const r = k > 0 ? rules.payRent(state(), k) : { ok: true, state: state(), events: [] };
      if (!r.ok) return r;
      soc.stall = { slot, until };
      return apply(r, [{ type: 'stall', slot, until }]);
    }
    return { ok: false };
  }

  // ------------------------------------------------------------------ 家、留言本
  const home = {
    async get(uid) {
      const st = state();
      if (!uid || uid === st.uid) return { uid: st.uid, name: st.name, look: st.look, items: (st.home && st.home.items || []).slice(), mine: true };
      let h = null;
      try { h = await P.home(uid); } catch (x) { h = null; }
      if (!h) return null;
      return { uid, name: h.name, look: h.look, items: Array.isArray(h.items) ? h.items : [], mine: false };
    },
    async guestbook(uid) {
      const st = state();
      uid = uid || st.uid;
      let rows = [];
      try { rows = (await P.signs(uid)) || []; } catch (x) { rows = []; }
      /* 写的人现在叫什么、长什么样、住哪个镇：问得到就用新的，问不到就用当时写下的名字 */
      const ids = [...new Set(rows.map((x) => x.from).filter((id) => id && id !== st.uid))];
      let who = new Map();
      if (ids.length) { try { who = new Map(((await P.people(ids)) || []).map((p) => [p.uid, p])); } catch (x) { /* 没脸也能看字 */ } }
      const of = (x) => who.get(x.from) || {};
      return rows.map((x) => ({ uid: x.from, name: of(x).name || x.name, look: of(x).look || null, town: of(x).town || null, text: x.text, at: x.at, mine: x.from === st.uid })).sort((a, b) => b.at - a.at).slice(0, 30);
    },
    async sign(uid, text) {
      const st = state(), now = clock();
      if (!uid || uid === st.uid) return e('own_book');
      const t = rules.cleanText(text, SOCIAL.signLen);
      if (!t) return e('empty');
      if (soc.signed[uid] === dayIndex(now)) return e('signed_today');
      let res;
      try { res = await P.sign(uid, { name: st.name, text: t, at: now, day: dayIndex(now) }); } catch (x) { return off(); }
      if (!res || !res.ok) return e((res && res.code) || 'no_home');
      soc.signed[uid] = dayIndex(now);
      save();
      return { ok: true };
    },
  };

  // ------------------------------------------------------------------ 帮浇水
  const help = {
    async water(uid, x, y) {
      const now = clock(), st = state();
      const m = seen.get(uid);
      if (!m || uid === st.uid) return e('no_home');
      if (!Number.isInteger(x) || !Number.isInteger(y)) return e('no_cell');
      const v = rules.cellView({ plot: withHelps(m, now) }, x, y, now);
      if (!v.tilled) return e('no_cell');
      if (v.wet) return e('not_dry');
      const pre = rules.helpCost(st, now);
      if (!pre.ok) return pre;
      let res;
      try { res = await P.helpWater(uid, x, y, st.name, now); } catch (x2) { return off(); }
      if (!res || !res.ok) return e((res && res.code) || 'no_home');
      const r = rules.helpCost(state(), now);
      if (!r.ok) return r;
      m.helps = (m.helps || []).concat([{ x, y, by: st.name, at: now, mine: true }]);
      folkAdd(soc.folk, uid, 'b', 1, now);
      return apply(r, [{ type: 'help_water', uid, name: m.name, x, y }]);
    },
  };
  /** 别人来帮我浇的水：收下来，算进自己的地里 */
  async function takeHelps(now) {
    let helps = [];
    try { helps = (await P.takeHelps()) || []; } catch (x) { return; }
    if (!helps.length) return;
    // 收过、库里还没删掉的（上次存档没存成）：不再收第二遍，只等着删
    if (!Array.isArray(soc.gotHelps)) soc.gotHelps = [];
    const fresh = helps.filter((h) => !soc.gotHelps.includes(h.id));
    if (fresh.length) {
      const r = rules.applyHelps(state(), fresh, now);
      if (!r.ok) return;
      soc.gotHelps = soc.gotHelps.concat(fresh.map((h) => h.id)).slice(-400);
      /* 是谁帮的：规则只认名字，这里把账号号补上，界面才画得出那个人、才去得了 TA 家 */
      for (const ev of r.events) if (ev.type === 'helped') { const f = fresh.find((h) => h.by === ev.by && h.from); if (f) { ev.uid = f.from; folkAdd(soc.folk, f.from, 'a', ev.n, now); } }
      apply(r);
    }
    // 云存档存成功了才从库里删：没存成就留着，换台设备进来还收得到
    if (!P.ackHelps || !(await ctx.commit())) return;
    const ids = helps.map((h) => h.id);
    try { await P.ackHelps(ids); } catch (x) { return; }
    soc.gotHelps = soc.gotHelps.filter((id) => !ids.includes(id));
    save();
  }

  // ------------------------------------------------------------------ 比赛
  const scoreAt = (m, week) => (m.week === week ? m.score | 0 : 0);
  const lastScoreAt = (m, week) => (m.lastWeek === week ? m.lastScore | 0 : m.week === week ? m.score | 0 : 0);
  function lastResult(st, now, others) {
    const v = rules.contestView(st, now);
    if (!v.last) return null;
    const rank = 1 + others.filter((m) => lastScoreAt(m, v.last.id) > v.last.score).length;
    return { rank, score: v.last.score, coins: rank <= 3 && v.last.score > 0 ? PRIZES.coins[rank - 1] : 0, trophy: rank === 1 && v.last.score > 0, claimed: v.last.claimed, week: v.last.id };
  }
  const rank = {
    async season() {
      const now = clock(), st = state();
      const v = rules.contestView(st, now);
      const c = CONTESTS[season(now)];
      let others = [];
      try { others = await town2.raw(); } catch (x) { others = []; }
      const town = others.map((m) => ({ uid: m.uid, name: m.name, look: m.look, score: scoreAt(m, v.week), me: false }));
      town.push({ uid: st.uid, name: st.name, look: st.look, score: v.score, me: true });
      town.sort((a, b) => b.score - a.score || (a.me ? -1 : 1));
      const mine = town.reduce((a, b) => a + b.score, 0);
      let rows = [];
      try { rows = (await P.towns(v.week)) || []; } catch (x) { rows = []; }
      const towns = rows.filter((t) => t && t.id !== st.town && t.pop > 0).map((t) => ({ id: t.id, name: townName(t.id), mine: false, score: t.score | 0 }));
      towns.push({ id: st.town, name: townName(st.town), mine: true, score: mine });
      towns.sort((a, b) => b.score - a.score || (a.mine ? -1 : 1));
      return { theme: c.theme, name: c.name, what: c.what, endsAt: now + msToNextSeason(now), town, towns, last: lastResult(st, now, others) };
    },
    async claim() {
      const now = clock(), st = state();
      let others;
      try { others = await town2.raw(); } catch (x) { return off(); }
      const last = lastResult(st, now, others);
      if (!last) return e('no_prize');
      const r = rules.claimSeason(state(), last.rank, now);
      return apply(r);
    },
  };

  // ------------------------------------------------------------------ 好友
  function addFriend(uid) {
    if (!uid || uid === state().uid || soc.friends.includes(uid) || soc.friends.length >= SOCIAL.friendsMax) return false;
    soc.friends.push(uid); save(); return true;
  }
  const friends = {
    async list() {
      if (!soc.friends.length) return [];
      const rows = (await P.people(soc.friends)) || [];
      const by = new Map(rows.map((p) => [p.uid, p]));
      return soc.friends.map((uid) => by.get(uid)).filter(Boolean).map((p) => ({ uid: p.uid, name: p.name, look: p.look, town: p.town, online: !!p.online }));
    },
    async add(name) {
      const st = state();
      const n = typeof name === 'string' ? name.trim() : '';
      if (!n) return e('no_user');
      if (n === st.name) return e('self');
      let p;
      try { p = await P.find(n); } catch (x) { return off(); }
      if (!p || p.uid === st.uid) return e('no_user');
      if (soc.friends.includes(p.uid)) return e('already');
      if (soc.friends.length >= SOCIAL.friendsMax) return e('friends_full');
      soc.friends.push(p.uid);
      save();
      return { ok: true, uid: p.uid };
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
      const st = state();
      const town = await P.notes(st.town);
      const rows = Array.isArray(town)
        ? town.map((x) => ({ id: x.id, uid: x.uid, name: x.name, look: x.look, text: x.text, at: x.at, mine: x.uid === st.uid }))
        : soc.notes.map((x) => ({ id: x.id, uid: st.uid, name: st.name, look: st.look, text: x.text, at: x.at, mine: true }));
      return rows.sort((a, b) => b.at - a.at).slice(0, SOCIAL.notesShown);
    },
    async post(text) {
      const now = clock(), st = state();
      const t = rules.cleanText(text, SOCIAL.noteLen);
      if (!t) return e('empty');
      if (now - soc.lastNoteAt < SOCIAL.noteGapMs) return e('too_fast');
      if (P.kind === 'live') {
        let res;
        try { res = await P.postNote({ town: st.town, name: st.name, look: st.look, text: t, at: now }); } catch (x) { return off(); }
        if (!res || !res.ok) return res && (res.code === 'too_fast' || res.code === 'bad_words') ? e(res.code) : off();
      } else {
        soc.seq += 1;
        soc.notes.push({ id: 'me:' + soc.seq, text: t, at: now });
        soc.notes = soc.notes.slice(-SOCIAL.notesShown);
      }
      soc.lastNoteAt = now;
      save();
      return { ok: true };
    },
    async remove(id) {
      if (P.kind === 'live') {
        let res;
        try { res = await P.removeNote(id); } catch (x) { return off(); }
        return res && res.ok ? { ok: true } : e((res && res.code) || 'no_note');
      }
      const n = soc.notes.find((x) => x.id === id);
      if (!n) return e('no_note');
      soc.notes = soc.notes.filter((x) => x !== n);
      save();
      return { ok: true };
    },
  };

  // ------------------------------------------------------------------ 邀请
  /** 进城时：是被谁请来的 → 互相加好友，说一声 */
  function welcome(info) {
    if (!info || !info.inviter) return;
    if (addFriend(info.inviter.uid)) ctx.emit('events', [{ type: 'invite_welcome', name: info.inviter.name, uid: info.inviter.uid, sameTown: !!info.inviter.sameTown }]);
  }
  /** 我请来的人里有没有新到的 → 加好友，说一声 */
  async function checkInvited() {
    let rows = [];
    try { rows = (await P.invited()) || []; } catch (x) { return; }
    const fresh = rows.filter((p) => p && p.uid && !soc.invited.includes(p.uid));
    if (!fresh.length) return;
    for (const p of fresh) { soc.invited.push(p.uid); addFriend(p.uid); }
    soc.invited = soc.invited.slice(-200);
    save();
    ctx.emit('events', fresh.map((p) => ({ type: 'invite_joined', name: p.name, uid: p.uid, town: p.town })));
  }
  const invite = {
    get on() { return P.kind === 'live' && !rules.lodging(state()); },   // 自己还没分到房子：先别请人
    link() { return P.inviteLink(state()) || ''; },
    async list() { try { return (await P.invited()) || []; } catch (x) { return []; } },
  };

  /** 我和某个人之间：{ a: TA 帮我浇过几格, b: 我帮 TA 浇过几格, at } */
  const folk = { of: (uid) => folkOf(soc.folk, uid) };

  let ticking = false;
  async function tick(now) {
    if (ticking) return; ticking = true;
    try {
      try { await projectNow(); } catch (x) { /* 没连上：下次再说 */ }
      await takeHelps(now);
      await checkInvited();
    } finally { ticking = false; }
  }

  return { wild, stalls, fares, town2, home, help, rank, friends, folk, notes, invite, claimNode, stampLevel, stallActive, applyOp, tick, welcome, soc: () => soc, resetSoc() { soc = { stall: null, project: { gifts: {}, legacyDone: [], seen: null }, friends: [], notes: [], lastNoteAt: 0, signed: {}, invited: [], seq: 0, folk: {} }; } };
}
