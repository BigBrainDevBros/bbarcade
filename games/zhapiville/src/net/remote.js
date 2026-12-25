/* 联网模式后端：服务器（Edge Function，见 server/）说了算，浏览器只做预演。

   动作流程（act）：
   1. 用本地规则在“当前看到的状态”上预演，不行直接报错（省一次来回）；行就立刻换上预演的状态、发 'state' 和 'events'；
   2. 动作进队列，一个一个发给服务器（带请求号 req，网络重试时服务器不会重复执行）；
   3. 服务器说行：把服务器给的状态当成“已确认”，在它上面重放还没确认的动作，发 'state'；
      服务器驳回：同样以服务器状态为准重放剩下的（等于回滚掉这一个），发 'state' 和 'error'。
   时间：每次回复都带服务器时间，按来回延迟的一半估算偏移，backend.now() = 本机时间 + 偏移。

   opts（测试时用来换掉真东西）：
     server  Edge Function 的地址（window.TOWN_SERVER）
     auth    BB.auth：要有 status / name / user / client（supabase 客户端：auth.getSession、channel、removeChannel）/ on / signOut
     fetch   默认 globalThis.fetch
     clock   默认 Date.now
     retry   网络失败重试几次（默认 3），retryMs 第一次重试前等多久（默认 600，之后翻倍）
     pollMs  多久问一次有没有待领货款（默认 60 秒；0 = 不问） */
import * as rules from '../rules/index.js';
import { emitter, err, NET_MSG } from './util.js';
import { createPost } from './post.js';
import { createMayor } from './mayor.js';
import { createTownPlan } from './townplan.js';

export async function createRemote(opts = {}) {
  const server = opts.server;
  const auth = opts.auth;
  const doFetch = opts.fetch || (typeof fetch === 'function' ? fetch.bind(globalThis) : null);
  const clock = opts.clock || (() => Date.now());
  const retries = opts.retry === undefined ? 3 : opts.retry;
  const retryMs = opts.retryMs === undefined ? 600 : opts.retryMs;
  const pollMs = opts.pollMs === undefined ? 60000 : opts.pollMs;
  if (!server) throw new Error('没有配置 TOWN_SERVER');
  if (!auth || auth.status !== 'in' || !auth.client) throw new Error('没有登录');
  if (!doFetch) throw new Error('没有 fetch');

  const bus = emitter();
  let offset = 0;          // 服务器时间 - 本机时间
  let bestRtt = Infinity;  // 用来回最快的那次来定偏移，最准
  let reqSeq = 0;
  const tabId = Math.floor(clock()).toString(36) + Math.random().toString(36).slice(2, 8);
  const now = () => clock() + offset;

  async function token() {
    const r = await auth.client.auth.getSession();
    const s = r && r.data && r.data.session;
    return s ? s.access_token : null;
  }

  /** 发一次请求。网络错误抛 { net: true }；服务器回了就返回 JSON（不管 ok 不 ok） */
  async function call(op, body = {}) {
    const tok = await token();
    if (!tok) { const e = new Error('no session'); e.code = 'not_signed_in'; throw e; }
    const t0 = clock();
    let res, data;
    try {
      res = await doFetch(server, {
        method: 'POST',
        headers: { 'content-type': 'application/json', authorization: 'Bearer ' + tok },
        body: JSON.stringify({ op, ...body }),
      });
      data = await res.json();
    } catch (e) {
      const x = new Error('network'); x.net = true; throw x;
    }
    const t1 = clock();
    if (data && typeof data.now === 'number') {
      const rtt = t1 - t0;
      // 只在这次来回比以前都快（或者差得不多）时更新偏移，网络抖的那次不算
      if (rtt <= bestRtt * 1.5 + 20) { offset = data.now - (t0 + rtt / 2) ; bestRtt = Math.min(bestRtt, rtt); }
    }
    if (res.status === 401) { const e = new Error('unauthorized'); e.code = 'not_signed_in'; throw e; }
    if (res.status >= 500 && !(data && data.error)) { const x = new Error('server'); x.net = true; throw x; }
    return data;
  }

  /** 带重试的请求：只在网络错误时重试（同一个 req 号，服务器会去重） */
  async function callRetry(op, body) {
    let wait = retryMs;
    for (let i = 0; ; i++) {
      try { return await call(op, body); } catch (e) {
        if (!e.net || i >= retries) throw e;
        await new Promise(r => setTimeout(r, wait));
        wait *= 2;
      }
    }
  }

  // ---- 上线
  const first = await callRetry('hello', { req: 'h' + tabId });
  if (!first || !first.ok || !first.state) throw new Error('hello 失败：' + JSON.stringify(first && first.error));
  let confirmed = first.state;
  let version = first.version;
  let view = confirmed;
  const pending = []; // [{ action }]：已经预演、还没确认的动作

  function rebase() {
    let s = confirmed;
    for (const p of pending) {
      if (!p.action) continue; // 交易行操作没有预演
      const r = rules.apply(s, p.action, now());
      if (r.ok) s = r.state;
    }
    view = s;
    bus.emit('state', view);
  }

  function adopt(resp) {
    if (resp && resp.state && typeof resp.state === 'object') {
      confirmed = resp.state;
      if (typeof resp.version === 'number') version = resp.version;
    }
  }

  // ---- 队列：一次只有一个请求在路上
  let chain = Promise.resolve();
  function enqueue(job) {
    const p = chain.then(job, job);
    chain = p.catch(() => {});
    return p;
  }

  function act(action) {
    const pre = rules.apply(view, action, now());
    if (!pre.ok) { bus.emit('error', pre.error); return Promise.resolve({ ok: false, error: pre.error }); }
    const entry = { action };
    pending.push(entry);
    view = pre.state;
    bus.emit('state', view);
    if (pre.events.length) bus.emit('events', pre.events);
    const req = tabId + ':' + (++reqSeq);
    return enqueue(async () => {
      let resp;
      try {
        resp = await callRetry('act', { action, req });
      } catch (e) {
        // 连不上：这一个和后面排着的都确认不了，全部回滚到服务器上次确认的样子
        const idx = pending.indexOf(entry);
        if (idx >= 0) pending.splice(idx, 1);
        rebase();
        const error = e.code === 'not_signed_in' ? { code: 'not_signed_in', msg: NET_MSG.not_signed_in } : { code: 'offline', msg: NET_MSG.offline };
        bus.emit('error', error);
        return { ok: false, error };
      }
      const idx = pending.indexOf(entry);
      if (idx >= 0) pending.splice(idx, 1);
      adopt(resp);
      rebase();
      if (!resp.ok) {
        const error = resp.error || { code: 'server', msg: NET_MSG.server };
        bus.emit('error', error);
        return { ok: false, error };
      }
      return { ok: true, events: resp.events || [] };
    });
  }

  /** 交易行之类不预演的写操作：排队、等服务器、换状态 */
  function serverWrite(op, body, eventsToo = true) {
    const entry = { action: null };
    pending.push(entry);
    const req = tabId + ':' + (++reqSeq);
    return enqueue(async () => {
      let resp;
      try { resp = await callRetry(op, { ...body, req }); } catch (e) {
        pending.splice(pending.indexOf(entry), 1);
        rebase();
        return e.code === 'not_signed_in' ? err('not_signed_in', NET_MSG.not_signed_in) : err('offline', NET_MSG.offline);
      }
      pending.splice(pending.indexOf(entry), 1);
      adopt(resp);
      rebase();
      if (resp.ok && eventsToo && resp.events && resp.events.length) bus.emit('events', resp.events);
      return resp.ok ? { ok: true } : { ok: false, error: resp.error || { code: 'server', msg: NET_MSG.server } };
    });
  }

  async function read(op, body) {
    try {
      const r = await callRetry(op, body);
      return r;
    } catch (e) {
      return { ok: false, error: { code: 'offline', msg: NET_MSG.offline } };
    }
  }

  const market = {
    async search({ item, seller, sort, page } = {}) {
      const r = await read('market_search', { item: item || null, seller: seller || null, sort, page });
      return r.ok ? { rows: r.rows || [], more: !!r.more } : { rows: [], more: false, error: r.error };
    },
    list: (item, qty, price) => serverWrite('market_list', { item, qty, price }),
    buy: (id, qty) => serverWrite('market_buy', { id, qty }),
    cancel: (id) => serverWrite('market_cancel', { id }),
    async mine() { const r = await read('market_mine', {}); return r.ok ? r.rows || [] : []; },
  };

  const town = {
    async members(townId) {
      const r = await read('members', townId ? { town: townId } : {});
      if (!r.ok) return [];
      // 在线与否以 presence 为准（如果加入了场景的话）
      return (r.members || []).map(m => ({ ...m, online: m.me || peersSeen.has(m.uid) || !!m.online }));
    },
  };

  // ---- 完整版：读的直接问，改自己状态的走队列（serverWrite），不改状态的写（留言、好友）直接发
  async function simple(op, body) {
    const r = await read(op, body);
    return r.ok ? { ok: true, ...(r.id ? { id: r.id } : {}), ...(r.uid ? { uid: r.uid } : {}) } : { ok: false, error: r.error || { code: 'server', msg: NET_MSG.server } };
  }
  async function data(op, body, key, fallback) {
    const r = await read(op, body);
    return r.ok ? (r[key] ?? fallback) : fallback;
  }
  town.list = () => data('towns_list', {}, 'towns', []);
  town.project = () => data('project', {}, 'project', null);
  town.donate = (item, n) => serverWrite('donate', { item, n });
  const wild = { taken: (level) => data('wild_taken', { level: level === 3 ? 3 : 2 }, 'nodes', []) };
  const stalls = { list: () => data('stalls_list', {}, 'rows', []), rent: (slot) => serverWrite('stall_rent', { slot }) };
  const home = {
    get: (uid) => data('home_get', { uid: uid || null }, 'home', null),
    guestbook: (uid) => data('guestbook', { uid: uid || null }, 'rows', []),
    sign: (uid, text) => simple('sign', { uid, text }),
  };
  const help = { water: (uid, x, y) => serverWrite('help_water', { uid, x, y }) };
  const rank = { season: () => data('rank_season', {}, 'season', null), claim: () => serverWrite('rank_claim', {}) };
  const friends = {
    list: () => data('friends_list', {}, 'rows', []),
    add: (name) => simple('friend_add', { name }),
    remove: (uid) => simple('friend_remove', { uid }),
  };
  const notes = {
    list: () => data('notes_list', {}, 'rows', []),
    post: (text) => simple('note_post', { text }),
    remove: (id) => simple('note_remove', { id }),
  };

  // ---- 在场同步：Supabase Realtime 的 presence。每个场景一个频道 'tn:town:T1'
  let channel = null, me = null, last = null, lastSent = 0, trailing = null;
  const peerSubs = new Set();
  const peersSeen = new Set();
  const uid = () => (auth.user && auth.user.id) || confirmed.uid;
  const THROTTLE = 125; // 每秒最多 8 次

  function peersMap() {
    const out = new Map();
    if (!channel || !channel.presenceState) return out;
    const st = channel.presenceState() || {};
    for (const [key, metas] of Object.entries(st)) {
      if (key === uid() || !Array.isArray(metas) || !metas.length) continue;
      const m = metas[metas.length - 1];
      out.set(key, { name: m.name, look: m.look, x: m.x, y: m.y, dir: m.dir, anim: m.anim, t: m.t });
    }
    return out;
  }
  function firePeers() {
    const m = peersMap();
    peersSeen.clear();
    for (const k of m.keys()) peersSeen.add(k);
    for (const fn of peerSubs) { try { fn(m); } catch (e) { /* 不管 */ } }
  }
  function send() {
    trailing = null;
    if (!channel || !me || !last) return;
    lastSent = clock();
    try { channel.track({ ...me, ...last, t: now() }); } catch (e) { /* 不管 */ }
  }

  const presence = {
    join(scene, info = {}) {
      presence.leave();
      me = { name: info.name || view.name, look: info.look || view.look };
      last = { x: info.x || 0, y: info.y || 0, dir: info.dir || 'down', anim: info.anim || 'idle' };
      const ch = auth.client.channel('tn:' + String(scene).slice(0, 40), { config: { presence: { key: uid() } } });
      channel = ch;
      ch.on('presence', { event: 'sync' }, () => { if (channel === ch) firePeers(); });
      ch.subscribe(status => { if (status === 'SUBSCRIBED' && channel === ch) send(); });
    },
    update(pos = {}) {
      last = { ...last, ...pos };
      const wait = THROTTLE - (clock() - lastSent);
      if (wait <= 0) send();
      else if (!trailing) trailing = setTimeout(send, wait);
    },
    onPeers(fn) { peerSubs.add(fn); return () => peerSubs.delete(fn); },
    leave() {
      if (trailing) { clearTimeout(trailing); trailing = null; }
      if (channel) {
        const ch = channel;
        channel = null;
        try { ch.untrack && ch.untrack(); } catch (e) { /* 不管 */ }
        try { auth.client.removeChannel(ch); } catch (e) { /* 不管 */ }
      }
      peersSeen.clear();
    },
  };

  const account = {
    get status() { return auth.status === 'in' ? 'in' : 'guest'; },
    get name() { return auth.name || view.name; },
    signIn: (n, p) => auth.signIn(n, p),
    signUp: (n, p) => auth.signUp(n, p),
    signOut: async () => { presence.leave(); await auth.signOut(); },
  };

  // 账号变了（别处退出、换号）：告诉游戏换模式，由 game.js 重新建后端
  let offAuth = null;
  if (typeof auth.on === 'function') {
    const who = uid();
    offAuth = auth.on(() => {
      if (auth.status !== 'in' || !auth.user || auth.user.id !== who) bus.emit('mode', { mode: 'local', reason: 'signed_out' });
    });
  }

  // 定时领货款
  let poll = null;
  if (pollMs > 0) {
    poll = setInterval(() => { serverWrite('claim', {}); }, pollMs);
    if (poll && poll.unref) poll.unref();
  }

  const backend = {
    mode: 'remote',
    now,
    get state() { return view; },
    get version() { return version; },
    on: bus.on,
    act,
    town,
    market,
    presence,
    account,
    wild, stalls, home, help, rank, friends, notes,
    mayor: createMayor(),
    townplan: createTownPlan(),
    post: createPost(),   // 这一种后台没有信箱：别人家的信箱只说“还没开张”
    /** 立刻问一次货款（界面打开“通知”时可以调） */
    claim: () => serverWrite('claim', {}),
    /** 重新对一次时（时间漂了的时候） */
    async syncTime() { await read('time', {}); return offset; },
    get clockOffset() { return offset; },
    destroy() { if (poll) clearInterval(poll); poll = null; presence.leave(); if (offAuth) offAuth(); },
  };

  // 上线时领到的货款：下一拍发出去，让调用方先挂好监听
  // （用 setTimeout 而不是微任务：createBackend 是 async 的，调用方 await 完才挂监听）
  if (first.events && first.events.length) setTimeout(() => bus.emit('events', first.events), 0);
  return backend;
}
