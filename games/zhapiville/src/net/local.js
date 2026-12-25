/* local 后端：规则在浏览器里直接跑，进度存进给它的 storage（默认 localStorage；网站上是云存档）。
   城里没有假人。别的人从 P 来：没联网 → town-solo.js（一个别人也没有）；
   传了 opts.live（登录好的 Supabase 客户端）→ town-live.js（别的真人玩家）。 */
import * as rules from '../rules/index.js';
import { LIMITS } from '../data/content.js';
import { emitter, makeStore, err, NET_MSG, PRICE_MAX, MAX_LISTINGS, PAGE_SIZE } from './util.js';
import { createLocalV2 } from './local-v2.js';
import { createSolo, MARKET_KEY } from './town-solo.js';
import { createLive } from './town-live.js';
import { createXmas } from './xmas.js';
import { createChat } from './chat.js';
import { createPost } from './post.js';
import { createMayor } from './mayor.js';
import { createTownPlan } from './townplan.js';
import { createFun } from './fun.js';
import { BAD_NAME } from './names.js';
import { createOps, OPS_KEY } from './ops.js';

/* 只在这个标签页里记着的一张小纸条（刷新还在，关了就没）。没有 sessionStorage 就不记 */
const tabNote = (key) => { const s = () => (typeof sessionStorage !== 'undefined' ? sessionStorage : null); return { get() { try { return s() && s().getItem(key); } catch (e) { return null; } }, set(v) { try { if (s()) { if (v) s().setItem(key, v); else s().removeItem(key); } } catch (e) { /* 隐私模式：不记 */ } } }; };

export const SAVE_KEY = 'town.save.v1';
export const SALES_KEY = 'town.sales.v1';
export { MARKET_KEY, OPS_KEY };

/**
 * opts:
 *   storage   localStorage 的替身（测试用）；null = 只放内存
 *   clock     () => 毫秒时间（测试用），默认 Date.now
 *   auth      BB.auth（可选），有的话 backend.account 就转给它
 *   tickMs    多久检查一次挂单有没有被买走、有没有人来帮忙，默认 60 秒；0 = 不自动检查
 *   commit    () => 云存档存成功了吗（网站上是 CZ.flush）。库里的货款、别人帮的水、买卖的账，存成功了才销
 *   live      { client, uid, invite, base }：登录好的 Supabase 客户端。有它，城里就是别的真人玩家
 *   town      直接给一个“别的人从哪儿来”（测试用），形状见 town-solo.js
 */
export function createLocal(opts = {}) {
  const clock = opts.clock || (() => Date.now());
  const store = makeStore(opts.storage);
  const bus = emitter();
  const auth = opts.auth || null;
  const P = opts.town || (opts.live && opts.live.client && opts.live.uid ? createLive({ ...opts.live, clock }) : createSolo({ store }));

  // ---- 读档：坏档 / 旧版本就新开一个，旧的那份留在另一个键里，以后要救还救得回来
  let state = rules.normalize(store.get(SAVE_KEY));
  if (!state) {
    const old = store.get(SAVE_KEY);
    if (old) store.set(SAVE_KEY + '.broken', old);
    const uid = P.uid || 'u_' + Math.floor(clock()).toString(36) + Math.floor(Math.random() * 1e9).toString(36);
    state = rules.newState({ uid, name: '新来的', town: 'T1', slot: 0, now: clock() });
    store.set(SAVE_KEY, state);
  }
  /* 新号先借住：开场四步做完才分门牌（rules/deed.js）。只给一点没玩过的号记上；有进度的一律当老玩家，照旧马上有门牌 */
  const lodges = P.kind === 'live' && !!(opts.live && opts.live.lodge);
  if (lodges && !state.lodge && rules.isNewcomer(state)) { state = { ...state, lodge: rules.newLodge() }; store.set(SAVE_KEY, state); }
  /* 联网时，别人认的是账号：存档里的 uid 跟着账号走（以前没联网时建的档是随机 uid） */
  if (P.uid && state.uid !== P.uid) { state = { ...state, uid: P.uid }; store.set(SAVE_KEY, state); }

  // 交易行：卖出去还没进口袋的货款（背包钱满了会留在这儿）
  let sales = store.get(SALES_KEY);
  if (!sales || typeof sales !== 'object' || !Array.isArray(sales.pending)) sales = { pending: [] };
  {
    /* 以前的本地账本（那时候有假邻居来买）：没领的货款带过来；联网以后单子都挂在全城的交易行上，本机挂着的退回背包 */
    const old = store.get(MARKET_KEY);
    if (old && typeof old === 'object' && Array.isArray(old.pending) && old.pending.length) { sales.pending = sales.pending.concat(old.pending.filter((p) => p && p.coins > 0)); store.set(SALES_KEY, sales); }
    // （联网时只要本机还有挂着的单就再退一次：上次背包满了没退完的、没联网时新挂的，都不能卡在本机）
    if (old && typeof old === 'object' && (old.pending || old.bought || old.day !== undefined || (P.kind === 'live' && Array.isArray(old.mine)))) {
      let mine = Array.isArray(old.mine) ? old.mine.filter((l) => l && l.qty > 0) : [];
      if (P.kind === 'live' && mine.length) {
        const kept = [];
        for (const l of mine) { const r = rules.marketCredit(state, l.item, l.qty); if (r.ok) state = r.state; else kept.push(l); }
        mine = kept;
        store.set(SAVE_KEY, state);
      }
      if (mine.length || P.kind !== 'live') store.set(MARKET_KEY, { mine: mine.map((l) => ({ id: l.id, item: l.item, qty: l.qty, price: l.price, at: l.at })), seq: old.seq || 0 });
      else store.del(MARKET_KEY);
      if (P.reload) P.reload();
    }
  }

  /** 现在这份进度已经安全存到云端了吗 */
  const commit = async () => { try { return typeof opts.commit === 'function' ? !!(await opts.commit()) : true; } catch (e) { return false; } };
  const saveAll = () => { store.set(SAVE_KEY, state); store.set(SALES_KEY, sales); };
  const setState = (s, events) => {
    state = s;
    saveAll();
    try { P.publish(state, clock()); } catch (e) { /* 交不上去不耽误玩 */ }
    bus.emit('state', state);
    if (events && events.length) bus.emit('events', events);
  };

  // ---- 完整版的那些（野外被抢、摊位、工程、比赛、家、帮浇水、好友、留言）
  const xmas = createXmas({ P, clock, getState: () => state, setState, commit });
  const chat = createChat({ P, getState: () => state });
  const post = createPost({ P, chat, clock });   // 信箱里的字条
  const mayor = createMayor({ P, clock });       // 村长、投票
  const townplan = createTownPlan({ P, mayor, getState: () => state });   // 镇规划：村长定的街名、风景、公共地
  const fun = createFun({ P, getState: () => state, clock, keep: tabNote('town.fun.v1') });   // 敲钟玩一局
  const v2 = createLocalV2({ store, clock, P, getState: () => state, setState, commit, ops: () => ops, emit: (evt, d) => bus.emit(evt, d) });

  /* 挂单、买、撤单、捐、租摊：每件带一个操作号，库里做成了没做成都对得上账，一件只算一次（见 ops.js）。
     这里是“把库里的结果算进背包”。正常时先查过够不够才去做；补算的时候东西可能已经用掉了，就有多少扣多少 */
  const known = (item) => Object.prototype.hasOwnProperty.call(rules.CONTENT.ITEMS, item);
  function applyOp(kind, res, args) {
    if (kind === 'give' || kind === 'rent' || kind === 'ticket') return v2.applyOp(kind, res, args);
    const item = res.item !== undefined ? res.item : args && args.item;
    if (!known(item)) return err('bad_item', rules.MSG.bad_item);   // 这一版还不认识的东西：留着，等刷新到新版再算
    const qty = Math.floor(Number(res.qty !== undefined ? res.qty : args && args.qty)) || 0;
    if (kind === 'list') {
      const have = Math.max(0, Math.floor(Number(state.inv && state.inv[item]) || 0));
      if (args && have < qty) return { ok: true, short: true };     // 等回信的当口货被用掉了：单子由 list() 撤下来
      const n = Math.min(have, qty);
      const r = n > 0 ? rules.marketDebit(state, item, n) : { ok: true, state, events: [] };
      if (!r.ok) return r;
      setState(r.state, r.events.concat([{ type: 'market_listed', item, n: qty, price: res.price !== undefined ? res.price : args && args.price }]));
      return { ok: true };
    }
    if (kind === 'cancel') {
      if (args && args.keep) return { ok: true };                   // 货没进过托管：撤下来就行，不退东西
      const r = rules.marketCredit(state, item, qty);
      if (!r.ok) return r;
      setState(r.state, r.events.concat([{ type: 'market_cancelled', item, n: qty }]));
      return { ok: true };
    }
    if (kind === 'buy') {
      const got = rules.marketCredit(state, item, qty);
      if (!got.ok) return got;
      const cost = Math.max(0, Math.floor(Number(res.price) || 0)) * qty;
      const pay = Math.min(cost, Math.max(0, state.coins | 0));
      const paid = pay > 0 ? rules.payCoins(got.state, pay) : { ok: true, state: got.state, events: [] };
      if (!paid.ok) return paid;
      setState(paid.state, paid.events.concat(got.events, [{ type: 'market_bought', item, n: qty, coins: cost }]));
      return { ok: true };
    }
    return { ok: false };
  }
  const ops = createOps({ store, P, commit, apply: applyOp, clock });

  // ---- 动作排队：一个跑完再跑下一个（本地虽然是同步的，也照联网的样子排，行为一致）
  let chain = Promise.resolve();
  /** 改名字先问一声库里的词表（names.js），问不到就放行；别的动作直接排队 */
  async function act(action) {
    if (action && action.type === 'set_name' && P.nameOk && (await P.nameOk(rules.cleanName(action.name))) === false) { bus.emit('error', BAD_NAME); return { ok: false, error: { ...BAD_NAME } }; }
    return run(action);
  }
  function run(action) {
    action = v2.stampLevel(action);
    const p = chain.then(async () => {
      const now = clock();
      const before = state;
      let res = rules.apply(state, action, now);
      if (!res.ok) { bus.emit('error', res.error); return { ok: false, error: res.error }; }
      // 二三级野外全城共用、先到先得：规则说能采以后，再去全城的账上占这个节点
      const taken = await v2.claimNode(action, now);
      if (taken) { bus.emit('error', taken); return { ok: false, error: taken }; }
      // 等回话的当口状态可能被别处改过（货款到账、收下别人帮的水）：按最新的再算一遍，别拿旧的盖掉
      if (state !== before) {
        res = rules.apply(state, action, now);
        if (!res.ok) { bus.emit('error', res.error); return { ok: false, error: res.error }; }
      }
      setState(res.state, res.events);
      return { ok: true, events: res.events };
    });
    chain = p.catch(() => {});
    return p;
  }

  // ---- 交易行：单子挂在 P 那边（联网时是全城真人共用的一张表），这里只管自己的背包和钱
  const off = () => err('offline', NET_MSG.offline);

  /** 领货款：别人买走的部分记进待领；加铜板并发提示事件 */
  let settling = null;
  function settleMine(claim = true) {
    if (settling) return settling;
    settling = (async () => {
      let got = [];
      try { got = (await P.takeSales()) || []; } catch (e) { got = []; }
      const ack = [];
      if (!Array.isArray(sales.done)) sales.done = [];
      for (const s of got) {
        if (!s) continue;
        // 带 id 的（联网）：记过账的不再记第二遍，只等着从库里删掉
        if (s.id != null) { ack.push(s.id); if (sales.done.includes(s.id)) continue; sales.done.push(s.id); }
        if (!(s.n > 0)) continue;
        // 手续费：卖家付 5%（至少 1）；成交那一刻租着摊位就免
        const gross = Math.max(0, Math.floor(Number(s.gross) || 0));
        const fee = rules.marketFee(gross, v2 && v2.stallActive(s.at));
        sales.pending.push({ item: s.item, n: s.n, coins: gross - fee, fee, buyer: s.buyer, at: s.at });
      }
      if (sales.done.length > 400) sales.done = sales.done.slice(-400);
      if (got.length) saveAll();
      if (claim && sales.pending.length) {
        let s = state;
        const events = [];
        const left = [];
        for (const p of sales.pending) {
          if (!(p.coins > 0)) { events.push({ type: 'market_sold', item: p.item, n: p.n, coins: 0, fee: p.fee || 0, buyer: p.buyer, at: p.at }); continue; }
          const r = rules.addCoins(s, p.coins);
          if (!r.ok) { left.push(p); continue; }
          s = r.state;
          events.push({ type: 'market_sold', item: p.item, n: p.n, coins: p.coins, fee: p.fee || 0, buyer: p.buyer, at: p.at });
          events.push({ type: 'coins', n: p.coins });
        }
        sales.pending = left;
        if (events.length) setState(s, events);
      }
      // 先让云存档存成功，再删库里那几笔。没存成（断网、进度被别的设备顶掉）就留着，下次照样领得到
      if (ack.length && P.ackSales && await commit()) {
        try { await P.ackSales(ack); sales.done = sales.done.filter((id) => !ack.includes(id)); store.set(SALES_KEY, sales); } catch (e) { /* 下次再删 */ }
      }
    })().then(() => { settling = null; }, () => { settling = null; });
    return settling;
  }

  const rowOf = (l) => ({ id: l.id, item: l.item, qty: l.qty, price: l.price, sellerName: l.seller === state.uid ? state.name : l.sellerName, seller: l.seller, mine: l.seller === state.uid });
  async function allRows() { return ((await P.listings()) || []).filter((l) => l && l.qty > 0).map(rowOf); }
  const sameId = (a, b) => String(a) === String(b);

  const marketApi = {
    async search({ item, seller, sort, page } = {}) {
      await settleMine();
      let rows = await allRows();
      if (item) rows = rows.filter(r => r.item === item);
      if (seller) rows = rows.filter(r => r.seller === seller);
      const tie = (a, b) => String(a.id).localeCompare(String(b.id), undefined, { numeric: true });
      if (sort === '-price') rows.sort((a, b) => b.price - a.price || tie(a, b));
      else rows.sort((a, b) => a.price - b.price || tie(a, b));
      const pg = Number.isInteger(page) && page >= 0 ? page : 0;
      const slice = rows.slice(pg * PAGE_SIZE, pg * PAGE_SIZE + PAGE_SIZE);
      return { rows: slice, more: rows.length > (pg + 1) * PAGE_SIZE };
    },
    async list(item, qty, price) {
      const now = clock();
      await settleMine();
      if (!Number.isSafeInteger(price) || price < 1 || price > PRICE_MAX) return err('bad_price', NET_MSG.bad_price);
      let rows;
      try { rows = await allRows(); } catch (e) { return off(); }
      if (rows.filter(r => r.mine).length >= MAX_LISTINGS) return err('too_many_listings', NET_MSG.too_many_listings);
      const pre = rules.marketDebit(state, item, qty);
      if (!pre.ok) return pre;
      const out = await ops.run('list', { item, qty, price, at: now, sellerName: state.name });
      if (!out.ok) return out.error ? out : out.code === 'too_many_listings' ? err('too_many_listings', NET_MSG.too_many_listings) : off();
      if (out.short) { await ops.run('cancel', { id: out.res.id, keep: true }); return err('not_enough', rules.MSG.not_enough); }
      return { ok: true };
    },
    async buy(id, qty) {
      await settleMine();
      if (!Number.isSafeInteger(qty) || qty < 1 || qty > LIMITS.stack) return err('bad_qty', rules.MSG.bad_qty);
      let rows;
      try { rows = await allRows(); } catch (e) { return off(); }
      const row = rows.find(r => sameId(r.id, id));
      if (!row) return err('no_listing', NET_MSG.no_listing);
      if (row.mine) return err('own_listing', NET_MSG.own_listing);
      if (row.qty < qty) return err('sold_out', NET_MSG.sold_out);
      // 先看付不付得起、背包放不放得下，再去全城的账上真的买
      const pay0 = rules.payCoins(state, row.price * qty);
      if (!pay0.ok) return pay0;
      const got0 = rules.marketCredit(pay0.state, row.item, qty);
      if (!got0.ok) return got0;
      const out = await ops.run('buy', { id: row.id, qty });
      if (!out.ok) return out.error ? out : out.code === 'offline' ? off() : err(out.code || 'no_listing', NET_MSG[out.code] || NET_MSG.no_listing);
      return { ok: true };
    },
    async cancel(id) {
      await settleMine();
      let rows;
      try { rows = await allRows(); } catch (e) { return off(); }
      const l = rows.find(r => r.mine && sameId(r.id, id));
      if (!l) return err('no_listing', NET_MSG.no_listing);
      const pre = rules.marketCredit(state, l.item, l.qty);
      if (!pre.ok) return pre;
      // 撤的那一刻可能刚被人买走一部分：退回来的是库里真正剩下的
      const out = await ops.run('cancel', { id: l.id, item: l.item, qty: l.qty });
      if (!out.ok) return out.error ? out : out.code === 'offline' ? off() : err('no_listing', NET_MSG.no_listing);
      return { ok: true };
    },
    async mine() {
      await settleMine();
      return (await allRows()).filter(r => r.mine);
    },
  };

  // 花钱、动货的几件事一件做完再做下一件（连点两下不会用同一笔钱）
  let line = Promise.resolve();
  const queued = (fn) => (...a) => { const p = line.then(() => fn(...a)); line = p.catch(() => {}); return p; };
  for (const k of ['list', 'buy', 'cancel']) marketApi[k] = queued(marketApi[k].bind(marketApi));
  v2.town2.donate = queued(v2.town2.donate); v2.stalls.rent = queued(v2.stalls.rent); v2.fares.buy = queued(v2.fares.buy);
  /* 借住的人在库里还没有那一行，下面这些表都指着它：说一句短话，不去库里碰壁 */
  const housed = (fn) => async (...a) => (rules.lodging(state) ? err('no_key', NET_MSG.no_key) : fn(...a));
  for (const [o, ks] of [[marketApi, ['list', 'buy', 'cancel']], [v2.town2, ['donate']], [v2.stalls, ['rent']], [v2.home, ['sign']], [v2.help, ['water']], [v2.notes, ['post']], [post, ['put']], [mayor, ['vote', 'note', 'fest']], [v2.fares, ['buy']], [chat, ['send']]]) for (const k of ks) o[k] = housed(o[k].bind(o));
  const settleOps = queued(() => ops.settle());
  /** 对账：货款、买卖、别人帮的水 */
  const settleAll = () => settleMine().then(settleOps).then(() => v2.tick(clock()));

  // ---- 城里的人：自己 + 这座城里别的真人玩家
  const town = {
    async members(townId) {
      if (townId && townId !== state.town) return v2.town2.members(townId);
      const guest = rules.lodging(state);          // 借住的不算一户：那间房子在名单里还是空的
      const me = { uid: state.uid, name: state.name, slot: guest ? null : state.slot, look: state.look, online: true, plot: state.plot, me: true };
      const all = await v2.town2.members(state.town), others = all.filter((m) => guest || m.slot !== state.slot);
      if (guest && all.some((m) => m.slot === state.slot)) setTimeout(() => { if (rules.lodging(state)) hello(true); }, 0);   // 借住的这间先被别人领走了：换旁边一间
      return [me].concat(others);
    },
    /** 这个镇能住几户（Infinity = 住满了会再长一条街） */
    capacity: (townId) => P.capacity(townId || state.town),
    list: () => v2.town2.list(),
    project: () => v2.town2.project(),
    village: (townId) => v2.town2.village(townId || state.town),
    donate: (item, n) => v2.town2.donate(item, n),
  };

  // ---- 在场同步：联网时看得到同一个地方的别的玩家；没联网时一个人也没有
  const presence = P.presence;

  // ---- 账号：有 BB.auth 就转给它，没有就只有游客
  const account = {
    get status() { return auth && auth.status === 'in' ? 'in' : 'guest'; },
    get name() { return auth && auth.status === 'in' ? auth.name : state.name; },
    signIn: (n, p) => (auth && auth.signIn ? auth.signIn(n, p) : Promise.resolve(err('no_auth', NET_MSG.no_auth))),
    signUp: (n, p) => (auth && auth.signUp ? auth.signUp(n, p) : Promise.resolve(err('no_auth', NET_MSG.no_auth))),
    /* 改用户名；镇上的名字一起换。没有 rename 的旧账号文件就当没有这回事 */
    canRename: !!(auth && auth.rename),
    async rename(n) {
      const r = await auth.rename(n);
      if (r.ok && state.name !== r.name) await backend.act({ type: 'set_name', name: r.name, quiet: true });
      return r;
    },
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
    fares: v2.fares,
    home: v2.home,
    help: v2.help,
    rank: v2.rank,
    friends: v2.friends,
    folk: v2.folk,
    notes: v2.notes,
    invite: v2.invite,
    /** 新人借住：view() 还差几步（早就有房子的是 null），claim() 做完了来领门牌（见 ui/keys.js） */
    lodge: { view: () => (rules.lodging(state) ? { ...rules.keyView(state, clock()), town: state.town, slot: state.slot } : null), claim: () => claimKey() },
    xmas,
    chat,
    post,
    mayor,
    townplan,
    fun,
    /** 城里别的人是不是真人玩家（联网了）：'live' | 'solo' */
    people: P.kind,
    persistent: store.persistent,
    /** 测试 / 调试用：立刻结算一次挂单 */
    _settle: settleAll,
    /** 清档重来（界面“重新开始”可以用） */
    reset() {
      store.del(SAVE_KEY); store.del(MARKET_KEY); store.del(SALES_KEY); store.del('town.social.v1');
      sales = { pending: [] };
      if (P.reset) P.reset();
      ops.reset();
      v2.resetSoc();
      const uid = P.uid || 'u_' + Math.floor(clock()).toString(36) + Math.floor(Math.random() * 1e9).toString(36);
      setState({ ...rules.newState({ uid, name: '新来的', town: state.town, slot: state.slot, now: clock() }), ...(state.lodge ? { lodge: { ...state.lodge, did: [] } } : {}) }, []);
    },
    destroy() { if (timer) clearInterval(timer); timer = null; chat.stop(); post.stop(); mayor.stop(); townplan.stop(); fun.stop(); try { P.destroy(); } catch (e) { /* 不管 */ } },
  };

  /* 进城：联网时去认领自己的门牌（哪座城、第几户）。认下来的和存档里的不一样，就按认下来的改。
     createBackend 会等这一步（最多几秒）；没连上就先按存档里的进城，之后连上了发现门牌不一样再整页重来。 */
  let joined = false, started = false, greet = null;
  async function hello(late) {
    let info = null;
    try { info = await P.hello(state); } catch (e) {
      /* 有进度的人头一回来（没登录时玩的），云存档还没传上去，库里看不到他玩过：先传，再领一次 */
      if (!/no_key/.test(String(e && e.message)) || !(await commit())) return false;
      try { info = await P.hello(state); } catch (x) { return false; }
    }
    joined = true;
    mayor.enter();
    townplan.enter();
    if (info && info.guest) return lodge(info, late);
    if (state.lodge) { const was = rules.lodging(state); setState(housedState(), []); if (was) bus.emit('lodge', {}); }   // 库里早就有门牌（老号、别的设备刚领的）
    chat.enter();
    post.enter();
    if (info && typeof info.town === 'string' && Number.isInteger(info.slot) && (info.town !== state.town || info.slot !== state.slot)) {
      const next = rules.normalize({ ...state, town: info.town, slot: info.slot });
      if (next) { setState(next, []); if (late || started) bus.emit('mode', 'moved'); }
    }
    try { P.publish(state, clock(), true); } catch (e) { /* 不管 */ }
    if (late || started) v2.welcome(info); else greet = info;   // 一开始的那次：等界面挂好监听再说（见下面）
    return true;
  }
  const housedState = (at) => { const s = { ...state, ...at }; delete s.lodge; return s; };
  /** 库里还没有门牌：先住在 info 那间空房子里，不占门牌 */
  function lodge(info, late) {
    const old = state, l = state.lodge || rules.newLodge();
    setState({ ...state, town: info.town, slot: info.slot, lodge: { ...l, by: info.inviter ? info.inviter.uid : l.by, at: l.at || clock() } }, []);
    if ((late || started) && info.town !== old.town) bus.emit('mode', 'moved');
    else if (info.slot !== old.slot || !l.at) bus.emit('lodge', { moved: l.at > 0 && info.slot !== old.slot });
    return true;
  }
  /** 四步做完了，来领门牌：先把进度存上云（库里照着存档核对），再真的占一户。连不上就下次再来，进度不会丢 */
  let claiming = null;
  function claimKey() { if (!claiming) claiming = doClaim().finally(() => { claiming = null; }); return claiming; }
  async function doClaim() {
    if (!state.lodge) return { ok: true, town: state.town, slot: state.slot };
    if (!rules.keyView(state, clock()).ready) return err('no_key', NET_MSG.no_key);
    if (!(await commit())) return off();
    let info;
    try { info = await P.hello(state, true); } catch (e) { return /no_key/.test(String(e && e.message)) ? err('no_key', NET_MSG.no_key) : off(); }
    const was = { town: state.town, slot: state.slot };
    joined = true;
    const ev = { type: 'deed', town: info.town, slot: info.slot, moved: info.town !== was.town || info.slot !== was.slot };
    setState(housedState({ town: info.town, slot: info.slot }), [ev]);
    try { P.publish(state, clock(), true); } catch (e) { /* 不管 */ }
    chat.enter(); v2.welcome(info); commit();
    return { ok: true, ...ev };
  }
  backend.ready = hello(false);
  if (P.onMoved) P.onMoved(() => { joined = false; hello(true); });       /* 并镇：门牌在库里换了，照“门牌对不上”整页重来，一开门就在新家 */
  /** createBackend 等够了、不等了：之后才认下门牌的话，按“晚到”处理（门牌变了就整页重来） */
  backend.started = () => { started = true; };
  const tickAll = () => {
    if (!joined) hello(true);
    else if (rules.lodging(state) && !claiming) { if (rules.keyView(state, clock()).ready) claimKey(); else hello(true); }   // 别的设备先领到了、这间被人先住了：看一眼
    settleAll(); xmas.ack();
  };
  // （用 setTimeout 而不是微任务：createBackend 是 async 的，调用方 await 完才挂监听）
  setTimeout(() => { backend.ready.then(() => { started = true; if (greet) { v2.welcome(greet); greet = null; } return settleAll(); }).catch(() => {}); xmas.ack(); }, 0);
  if (tickMs > 0 && typeof setInterval === 'function') {
    timer = setInterval(tickAll, tickMs);
    // Node 里别让这个定时器拖住进程
    if (timer && typeof timer.unref === 'function') timer.unref();
  }
  return backend;
}
