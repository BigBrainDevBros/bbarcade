/* 游客模式后端：规则在浏览器里直接跑，进度存 localStorage。
   城里的 9 个邻居和交易行都是 fake-town.js 算出来的假人。 */
import * as rules from '../rules/index.js';
import { ITEMS, LIMITS } from '../data/content.js';
import { dayIndex } from '../rules/time.js';
import { emitter, makeStore, err, NET_MSG, PRICE_MAX, MAX_LISTINGS, PAGE_SIZE } from './util.js';
import { NEIGHBORS, neighborPlot, neighborOnline, npcListings, simulateBuyers } from './fake-town.js';
import { createLocalV2 } from './local-v2.js';

export const SAVE_KEY = 'town.save.v1';
export const MARKET_KEY = 'town.market.v1';

/**
 * opts:
 *   storage   localStorage 的替身（测试用）；null = 只放内存
 *   clock     () => 毫秒时间（测试用），默认 Date.now
 *   auth      BB.auth（可选），有的话 backend.account 就转给它
 *   tickMs    多久检查一次挂单有没有被买走，默认 60 秒；0 = 不自动检查
 */
export function createLocal(opts = {}) {
  const clock = opts.clock || (() => Date.now());
  const store = makeStore(opts.storage);
  const bus = emitter();
  const auth = opts.auth || null;

  // ---- 读档：坏档 / 旧版本就新开一个，旧的那份留在另一个键里，以后要救还救得回来
  let state = rules.normalize(store.get(SAVE_KEY));
  if (!state) {
    const old = store.get(SAVE_KEY);
    if (old) store.set(SAVE_KEY + '.broken', old);
    const uid = 'u_' + Math.floor(clock()).toString(36) + Math.floor(Math.random() * 1e9).toString(36);
    state = rules.newState({ uid, name: '新来的', town: 'T1', slot: 0, now: clock() });
    store.set(SAVE_KEY, state);
  }

  // 交易行的本地账本：自己挂的单、买走的假挂单、上次结算时间、待领货款
  let market = store.get(MARKET_KEY);
  if (!market || typeof market !== 'object' || !Array.isArray(market.mine)) market = { mine: [], bought: {}, day: dayIndex(clock()), seq: 0, pending: [] };
  if (!Array.isArray(market.pending)) market.pending = [];
  if (!market.bought || typeof market.bought !== 'object') market.bought = {};

  const saveAll = () => { store.set(SAVE_KEY, state); store.set(MARKET_KEY, market); };
  const setState = (s, events) => {
    state = s;
    saveAll();
    bus.emit('state', state);
    if (events && events.length) bus.emit('events', events);
  };

  // ---- 完整版的那些（野外被抢、摊位、工程、比赛、家、帮浇水、好友、留言）
  const v2 = createLocalV2({ store, clock, getState: () => state, setState, emit: (evt, d) => bus.emit(evt, d) });

  // ---- 动作排队：一个跑完再跑下一个（本地虽然是同步的，也照联网的样子排，行为一致）
  let chain = Promise.resolve();
  function act(action) {
    const p = chain.then(() => {
      // 二三级野外：先问假邻居是不是已经采走了（联网时由服务器在同一个事务里占位）
      const taken = v2.takenCheck(action, clock());
      if (taken) { bus.emit('error', taken); return { ok: false, error: taken }; }
      const res = rules.apply(state, action, clock());
      if (!res.ok) { bus.emit('error', res.error); return { ok: false, error: res.error }; }
      setState(res.state, res.events);
      return { ok: true, events: res.events };
    });
    chain = p.catch(() => {});
    return p;
  }

  // ---- 交易行
  function rollDay(now) {
    const d = dayIndex(now);
    if (market.day !== d) { market.day = d; market.bought = {}; }
  }

  /** 结算自己挂的单：被买走的部分记进待领货款；领款（加铜板）并发提示事件 */
  function settleMine(now, claim = true) {
    let changed = false;
    for (const l of market.mine) {
      const from = l.simAt || l.at;
      if (now <= from) continue;
      const sales = simulateBuyers(l, from, now);
      l.simAt = now;
      changed = true;
      for (const s of sales) {
        l.qty -= s.n;
        // 手续费：卖家付 5%（至少 1）；成交那一刻租着摊位就免
        const gross = s.n * l.price;
        const fee = rules.marketFee(gross, v2 && v2.stallActive(s.at));
        market.pending.push({ item: l.item, n: s.n, coins: gross - fee, fee, buyer: s.buyer, at: s.at });
      }
    }
    market.mine = market.mine.filter(l => l.qty > 0);
    if (claim && market.pending.length) {
      let s = state;
      const events = [];
      const left = [];
      for (const p of market.pending) {
        if (!(p.coins > 0)) { events.push({ type: 'market_sold', item: p.item, n: p.n, coins: 0, fee: p.fee || 0, buyer: p.buyer, at: p.at }); continue; }
        const r = rules.addCoins(s, p.coins);
        if (!r.ok) { left.push(p); continue; }
        s = r.state;
        events.push({ type: 'market_sold', item: p.item, n: p.n, coins: p.coins, fee: p.fee || 0, buyer: p.buyer, at: p.at });
        events.push({ type: 'coins', n: p.coins });
      }
      market.pending = left;
      if (events.length) { setState(s, events); return; }
    }
    if (changed) saveAll();
  }

  function rowOf(l, mine) {
    return { id: l.id, item: l.item, qty: l.qty, price: l.price, sellerName: mine ? state.name : l.sellerName, seller: mine ? state.uid : l.sellerUid, mine };
  }

  function allRows(now) {
    rollDay(now);
    const npc = npcListings(now)
      .map(l => ({ ...l, qty: l.qty - (market.bought[l.id] || 0) }))
      .filter(l => l.qty > 0)
      .map(l => rowOf(l, false));
    return npc.concat(market.mine.map(l => rowOf(l, true)));
  }

  const marketApi = {
    async search({ item, seller, sort, page } = {}) {
      const now = clock();
      settleMine(now);
      let rows = allRows(now);
      if (item) rows = rows.filter(r => r.item === item);
      if (seller) rows = rows.filter(r => r.seller === seller);
      if (sort === '-price') rows.sort((a, b) => b.price - a.price || a.id.localeCompare(b.id));
      else rows.sort((a, b) => a.price - b.price || a.id.localeCompare(b.id));
      const pg = Number.isInteger(page) && page >= 0 ? page : 0;
      const slice = rows.slice(pg * PAGE_SIZE, pg * PAGE_SIZE + PAGE_SIZE);
      return { rows: slice, more: rows.length > (pg + 1) * PAGE_SIZE };
    },
    async list(item, qty, price) {
      const now = clock();
      settleMine(now);
      if (!Number.isSafeInteger(price) || price < 1 || price > PRICE_MAX) return err('bad_price', NET_MSG.bad_price);
      if (market.mine.length >= MAX_LISTINGS) return err('too_many_listings', NET_MSG.too_many_listings);
      const r = rules.marketDebit(state, item, qty);
      if (!r.ok) return r;
      market.seq = (market.seq || 0) + 1;
      market.mine.push({ id: 'me:' + market.seq, item, qty, price, at: now, simAt: now });
      setState(r.state, r.events.concat([{ type: 'market_listed', item, n: qty, price }]));
      return { ok: true };
    },
    async buy(id, qty) {
      const now = clock();
      settleMine(now);
      if (!Number.isSafeInteger(qty) || qty < 1 || qty > LIMITS.stack) return err('bad_qty', rules.MSG.bad_qty);
      if (market.mine.some(l => l.id === id)) return err('own_listing', NET_MSG.own_listing);
      const row = allRows(now).find(r => r.id === id);
      if (!row) return err('no_listing', NET_MSG.no_listing);
      if (row.qty < qty) return err('sold_out', NET_MSG.sold_out);
      const paid = rules.payCoins(state, row.price * qty);
      if (!paid.ok) return paid;
      const got = rules.marketCredit(paid.state, row.item, qty);
      if (!got.ok) return got;
      market.bought[id] = (market.bought[id] || 0) + qty;
      setState(got.state, paid.events.concat(got.events, [{ type: 'market_bought', item: row.item, n: qty, coins: row.price * qty }]));
      return { ok: true };
    },
    async cancel(id) {
      const now = clock();
      settleMine(now);
      const l = market.mine.find(x => x.id === id);
      if (!l) return err('no_listing', NET_MSG.no_listing);
      const back = rules.marketCredit(state, l.item, l.qty);
      if (!back.ok) return back;
      market.mine = market.mine.filter(x => x !== l);
      setState(back.state, back.events.concat([{ type: 'market_cancelled', item: l.item, n: l.qty }]));
      return { ok: true };
    },
    async mine() {
      settleMine(clock());
      return market.mine.map(l => rowOf(l, true));
    },
  };

  // ---- 城里的人
  const town = {
    async members(townId) {
      if (townId && townId !== state.town) return v2.town2.members(townId);
      const now = clock();
      const me = { uid: state.uid, name: state.name, slot: state.slot, look: state.look, online: true, plot: state.plot, me: true };
      const others = NEIGHBORS.filter(n => n.slot !== state.slot).map(nb => ({
        uid: nb.uid, name: nb.name, slot: nb.slot, look: nb.look, online: neighborOnline(nb, now), plot: v2.plotFor(nb, now),
      }));
      return [me].concat(others);
    },
    list: () => v2.town2.list(),
    project: () => v2.town2.project(),
    donate: (item, n) => v2.town2.donate(item, n),
  };

  // ---- 在场同步：游客模式没有真人，邻居走路由世界那边自己演
  const presence = {
    join() {}, update() {}, leave() {},
    onPeers(fn) { try { fn(new Map()); } catch (e) { /* 不管 */ } return () => {}; },
  };

  // ---- 账号：有 BB.auth 就转给它，没有就只有游客
  const account = {
    get status() { return auth && auth.status === 'in' ? 'in' : 'guest'; },
    get name() { return auth && auth.status === 'in' ? auth.name : state.name; },
    signIn: (n, p) => (auth && auth.signIn ? auth.signIn(n, p) : Promise.resolve(err('no_auth', NET_MSG.no_auth))),
    signUp: (n, p) => (auth && auth.signUp ? auth.signUp(n, p) : Promise.resolve(err('no_auth', NET_MSG.no_auth))),
    signOut: () => (auth && auth.signOut ? auth.signOut() : Promise.resolve()),
  };

  // 开局先结算一次：离线时被买走的单现在到账，界面会收到 'events' 里的 market_sold 提示
  // （放到下一拍，让调用方先挂好监听）
  let timer = null;
  const tickMs = opts.tickMs === undefined ? 60000 : opts.tickMs;
  const backend = {
    mode: 'local',
    now: () => clock(),
    get state() { return state; },
    on: bus.on,
    act,
    town,
    market: marketApi,
    presence,
    account,
    wild: v2.wild,
    stalls: v2.stalls,
    home: v2.home,
    help: v2.help,
    rank: v2.rank,
    friends: v2.friends,
    notes: v2.notes,
    persistent: store.persistent,
    /** 测试 / 调试用：立刻结算一次挂单 */
    _settle: () => { settleMine(clock()); v2.tick(clock()); },
    /** 清档重来（界面“重新开始”可以用） */
    reset() {
      store.del(SAVE_KEY); store.del(MARKET_KEY); store.del('town.social.v1');
      market = { mine: [], bought: {}, day: dayIndex(clock()), seq: 0, pending: [] };
      const uid = 'u_' + Math.floor(clock()).toString(36) + Math.floor(Math.random() * 1e9).toString(36);
      setState(rules.newState({ uid, name: '新来的', town: 'T1', slot: 0, now: clock() }), []);
    },
    destroy() { if (timer) clearInterval(timer); timer = null; },
  };
  // （用 setTimeout 而不是微任务：createBackend 是 async 的，调用方 await 完才挂监听）
  setTimeout(() => { settleMine(clock()); v2.tick(clock()); }, 0);
  if (tickMs > 0 && typeof setInterval === 'function') {
    timer = setInterval(() => { settleMine(clock()); v2.tick(clock()); }, tickMs);
    // Node 里别让这个定时器拖住进程
    if (timer && typeof timer.unref === 'function') timer.unref();
  }
  return backend;
}
