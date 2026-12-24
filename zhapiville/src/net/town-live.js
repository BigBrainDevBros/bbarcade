/* 城里“别的人”从哪儿来 —— 联网的那一种：登录了的真人玩家（Supabase）。接口和 town-solo.js 一样。

   表都是 cz_ 开头（见网站仓库的 supabase/cozyville-town.sql）：
     cz_players   每个账号一行公开资料：名字、外观、哪座城第几户、地、家、比赛分、现在在哪儿
     cz_helps     谁帮谁浇了哪一格（主人上线时收下、删掉）
     cz_signs     留言本        cz_notes    留言板
     cz_listings  交易行的单子  cz_sales    卖出去等卖家来领的货款（只能经 cz_buy 这个函数写进去）
     cz_stalls    广场摊位      cz_gifts    给小城工程捐的东西      cz_wild   今天被采走的野外节点
     cz_ops       买、挂、撤、捐、租做成了的结果，浏览器算进背包、存好档以后销账（ops.js）
   规矩：登录了的人都能读；写只能写自己的那一行 / 以自己的名义写。
   游戏规则还是在各人的浏览器里跑（和云存档一样信任玩家自己的设备），这里只是把“别人能看到的那一面”摆出来。
   所以别人写的东西读进来一律先洗一遍（名字、外观、地、家具、留言），形状不对的丢掉，绝不直接拿来用。

   看得见彼此走动：每个地方一个 Realtime 频道 'cz:<地方>'。presence 报“谁在这儿、长什么样”，
   broadcast 报位置（动了才报，每秒最多 4 次；人多就慢一点；有新人进来时补报一次）。Realtime 连不上时退一步：每 5 秒把位置写进 cz_players，
   别人每 4 秒读一次 —— 慢一点，但还是看得见。 */
import { CROPS, FURNITURE, ITEMS, LOOK, PLOT, ECON, PETS } from '../data/content.js';
import { cleanText } from '../rules/text.js';
import { liveXmas } from './xmas.js';
import { liveChat } from './chat.js';
import { funWire } from './fun.js';
import { askName, peerNames } from './names.js';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const TOWN_RE = /^T[1-9][0-9]{0,3}$/;
const SLOTS = 10;
const ONLINE_MS = 75000;      // 多久没动静算不在线
const BEAT_MS = 25000;        // Realtime 通着时多久报一次“我还在”
const BEAT_SLOW_MS = 5000;    // Realtime 不通时多久把位置写一次库
const POLL_MS = 4000;         // Realtime 不通时多久读一次别人的位置
const POS_MS = 250;           // 位置广播的最小间隔（人少的时候）
const POS_EACH_MS = 100;      // 人多了就报得慢一点：每多一个人，间隔加这么多（实时连接每秒能走的条数有上限）
const KEEP_MS = 15000;        // 站着不动时多久补报一次
const PUBLISH_MS = 8000;      // 公开资料最多多久交一次
const IDLE_MS = 180000;       // 这么久没碰过键盘鼠标：人走开了，别再让别人看见我杵在那儿
const HIDE_MS = 15000;        // 切到别的标签页这么久：也算走开了（切一下就回来的不算）

const has = (o, k) => Object.prototype.hasOwnProperty.call(o, k);
const int = (v, lo, hi, d) => (Number.isInteger(v) && v >= lo && v <= hi ? v : d);
/** 别人身边带着的小动物：'cat:1' 这样的一小截，不认识的当没有 */
export const petTag = (v) => { const m = typeof v === 'string' && /^([a-z]{1,12}):([0-9])$/.exec(v); return m && has(PETS, m[1]) && +m[2] < PETS[m[1]].c ? v : ''; };
const num = (v, d = 0) => (typeof v === 'number' && Number.isFinite(v) ? v : d);

/* ---------- 别人写的东西，读进来先洗 ---------- */
export function cleanLook(l) {
  const out = {};
  l = l && typeof l === 'object' ? l : {};
  for (const k of Object.keys(LOOK)) out[k] = k === 'hat' ? int(l.hat, -1, LOOK.hat - 1, -1) : int(l[k], 0, LOOK[k] - 1, 0);
  return out;
}
export const cleanName = (n) => cleanText(typeof n === 'string' ? n : '', 16) || '邻居';
export function cleanPlot(p) {
  const cells = {};
  const src = p && typeof p === 'object' && p.cells && typeof p.cells === 'object' && !Array.isArray(p.cells) ? p.cells : {};
  for (let y = 0; y < PLOT.h; y++) for (let x = 0; x < PLOT.w; x++) {
    const key = x + ',' + y;
    const c = has(src, key) ? src[key] : null;
    if (!c || typeof c !== 'object' || !c.tilled) continue;
    const cell = { tilled: true, wetUntil: Math.max(0, num(c.wetUntil)), crop: null };
    const cr = c.crop;
    if (cr && typeof cr === 'object' && typeof cr.id === 'string' && has(CROPS, cr.id)) {
      cell.crop = { id: cr.id, plantedAt: Math.max(0, num(cr.plantedAt)), at: Math.max(0, num(cr.at)), grown: Math.max(0, Math.min(CROPS[cr.id].growMs, num(cr.grown))), harvests: int(cr.harvests, 0, 9999, 0) };
    }
    cells[key] = cell;
  }
  return { cells };
}
export function cleanHome(items) {
  const out = [];
  for (const i of Array.isArray(items) ? items.slice(0, 80) : []) {
    if (!i || typeof i !== 'object' || typeof i.id !== 'string' || !has(FURNITURE, i.id) || !Number.isInteger(i.x) || !Number.isInteger(i.y) || i.x < -2 || i.y < -2 || i.x > 40 || i.y > 40) continue;
    out.push({ id: i.id, x: i.x, y: i.y });
  }
  return out;
}

/**
 * opts: { client（登录好的 supabase 客户端）, uid, invite: { u, from } | null, base（邀请链接的前半截）, clock, onInviteUsed() }
 */
export function createLive(opts) {
  const db = opts.client, uid = String(opts.uid);
  const clock = opts.clock || (() => Date.now());
  const T = (name) => db.from(name);
  /** 跑一个查询：出错就抛（调用方当成“没连上”） */
  async function q(builder) {
    const r = await builder;
    if (r && r.error) { const e = new Error(r.error.message || 'db'); e.code = String(r.error.code || ''); e.detail = r.error; throw e; }
    return r ? r.data : null;
  }

  let me = null;                 // 我在 cz_players 里的那一行（只记用得上的）
  let skew = 0;                  // 服务器时间 - 本机时间
  let card = '';                 // 上次交上去的公开资料（一样就不交）
  let lastState = null, pubTimer = null, pubAt = 0;
  let dead = false;              // destroy 过了：不再排定时器、不再写库
  const serverNow = () => Date.now() + skew;
  const seenMs = (row) => { const t = Date.parse(row && row.seen_at); return Number.isFinite(t) ? t : 0; };
  const isOnline = (row) => !!row && typeof row.scene === 'string' && row.scene !== '' && serverNow() - seenMs(row) < ONLINE_MS;
  const person = (r) => ({ uid: String(r.uid), name: cleanName(r.name), look: cleanLook(r.look), town: TOWN_RE.test(r.town) ? r.town : 'T1', online: isOnline(r) });

  function cardOf(st) {
    const s = st.season && typeof st.season === 'object' ? st.season : {};
    const last = s.last && typeof s.last === 'object' ? s.last : null;
    return {
      name: cleanName(st.name), look: cleanLook(st.look),
      plot: cleanPlot(st.plot), home: cleanHome(st.home && st.home.items),
      week: int(s.id, 0, 1e7, 0), score: int(s.score, 0, 1e9, 0),
      last_week: last ? int(last.id, 0, 1e7, 0) : 0, last_score: last ? int(last.score, 0, 1e9, 0) : 0,
    };
  }

  /* ---------- 进城：认领门牌 ---------- */
  async function findInviter() {
    const inv = opts.invite;
    if (!inv) return null;
    let rows = [];
    if (typeof inv.u === 'string' && UUID.test(inv.u) && inv.u !== uid) rows = (await q(T('cz_players').select('uid,name,town').eq('uid', inv.u).limit(1))) || [];
    else if (typeof inv.from === 'string' && inv.from.trim()) rows = (await q(T('cz_players').select('uid,name,town').eq('name', inv.from.trim().slice(0, 16)).limit(1))) || [];
    const r = rows[0];
    return r && String(r.uid) !== uid && TOWN_RE.test(r.town) ? { uid: String(r.uid), name: cleanName(r.name), town: r.town } : null;
  }
  async function hello(state) {
    lastState = state;
    let row = await q(T('cz_players').select('uid,town,slot,invited_by').eq('uid', uid).maybeSingle());
    let fresh = false, inviter = null;
    if (opts.invite) inviter = await findInviter();   // 查不到人是 null；断网就抛出去，hello 整个重来，邀请不作废
    if (!row) {
      const c = cardOf(state);
      const towns = ((await q(db.rpc('cz_towns', { p_week: c.week }))) || []).map((t) => ({ id: String(t.town), pop: t.pop | 0 })).filter((t) => TOWN_RE.test(t.id));
      const maxN = towns.reduce((a, t) => Math.max(a, Number(t.id.slice(1)) || 0), 0);
      // 先去请我来的人那座城；再挑还有空房、人最多的城（真人凑在一起才热闹）；都满了就开一座新城
      const order = [];
      if (inviter) order.push(inviter.town);
      for (const t of towns.filter((t) => t.pop < SLOTS).sort((a, b) => b.pop - a.pop || a.id.localeCompare(b.id, undefined, { numeric: true }))) if (!order.includes(t.id)) order.push(t.id);
      order.push('T' + (maxN + 1), 'T' + (maxN + 2));
      for (const town of order) {
        const used = new Set(((await q(T('cz_players').select('slot').eq('town', town).limit(40))) || []).map((r) => r.slot));
        const free = Array.from({ length: SLOTS }, (_, i) => i).filter((i) => !used.has(i));
        for (const slot of free) {
          const ins = await T('cz_players').insert({ uid, town, slot, invited_by: inviter ? inviter.uid : null, ...c }).select('uid,town,slot,invited_by');
          if (!ins.error) { row = (ins.data || [])[0] || { uid, town, slot }; fresh = true; break; }
          if (String(ins.error.code) !== '23505') { const e = new Error(ins.error.message || 'db'); e.code = String(ins.error.code || ''); throw e; }
          // 撞了：要么这一户刚被别人占了（试下一户），要么我自己已经有一行了（别的设备刚建的）
          const mine = await q(T('cz_players').select('uid,town,slot,invited_by').eq('uid', uid).maybeSingle());
          if (mine) { row = mine; break; }
        }
        if (row) break;
      }
      if (!row) throw new Error('no_room');
      card = JSON.stringify(c);
    }
    me = { town: row.town, slot: row.slot };
    if (opts.invite && typeof opts.onInviteUsed === 'function') { try { opts.onInviteUsed(); } catch (e) { /* 不管 */ } }
    beat(true);
    return { town: row.town, slot: row.slot, fresh, inviter: inviter ? { uid: inviter.uid, name: inviter.name, sameTown: inviter.town === row.town } : null };
  }

  /* ---------- 把自己的公开资料交出去（变了才交，攒一攒） ---------- */
  function publish(state, now, force) {
    if (state) lastState = state;
    if (dead || !me || !lastState) return;
    if (pubTimer) return;
    const wait = force ? 0 : Math.max(0, PUBLISH_MS - (Date.now() - pubAt));
    pubTimer = setTimeout(async () => {
      pubTimer = null; pubAt = Date.now();
      const c = cardOf(lastState), text = JSON.stringify(c);
      if (text === card) return;
      try { await q(T('cz_players').update(c).eq('uid', uid)); card = text; cache.members.clear(); } catch (e) { /* 下次再交 */ }
    }, wait);
    if (pubTimer && typeof pubTimer.unref === 'function') pubTimer.unref();
  }

  /* ---------- 人 ---------- */
  const cache = { members: new Map(), listings: null, listingsAt: 0, invited: null, invitedAt: 0 };
  async function members(town) {
    if (!TOWN_RE.test(town)) return [];
    const hit = cache.members.get(town);
    if (hit && Date.now() - hit.at < 3000) return hit.rows;
    const rows = (await q(T('cz_players').select('uid,name,look,town,slot,plot,week,score,last_week,last_score,scene,seen_at').eq('town', town).limit(20))) || [];
    const ids = rows.map((r) => String(r.uid)).filter((id) => id !== uid);
    let helps = [];
    if (ids.length) { try { helps = (await q(T('cz_helps').select('to_uid,x,y,at,by_name').in('to_uid', ids).limit(600))) || []; } catch (e) { helps = []; } }
    const out = rows.filter((r) => String(r.uid) !== uid && Number.isInteger(r.slot) && r.slot >= 0 && r.slot < SLOTS).map((r) => ({
      ...person(r), slot: r.slot, plot: cleanPlot(r.plot),
      week: int(r.week, 0, 1e7, 0), score: int(r.score, 0, 1e9, 0), lastWeek: int(r.last_week, 0, 1e7, 0), lastScore: int(r.last_score, 0, 1e9, 0),
      helps: helps.filter((h) => String(h.to_uid) === String(r.uid) && Number.isInteger(h.x) && Number.isInteger(h.y)).map((h) => ({ x: h.x, y: h.y, by: cleanName(h.by_name), at: num(h.at) })),
    }));
    cache.members.set(town, { at: Date.now(), rows: out });
    return out;
  }
  async function towns(week) {
    const rows = (await q(db.rpc('cz_towns', { p_week: int(week, 0, 1e7, 0) }))) || [];
    return rows.filter((t) => TOWN_RE.test(String(t.town))).map((t) => ({ id: String(t.town), pop: t.pop | 0, score: Math.max(0, num(Number(t.score))) }));
  }
  const PERSON = 'uid,name,look,town,scene,seen_at';
  async function find(name) {
    const n = String(name || '').trim().slice(0, 16);
    if (!n) return null;
    const rows = (await q(T('cz_players').select(PERSON).eq('name', n).limit(5))) || [];
    const r = rows.find((x) => String(x.uid) !== uid);
    return r ? person(r) : null;
  }
  async function people(uids) {
    const ids = (Array.isArray(uids) ? uids : []).filter((x) => typeof x === 'string' && UUID.test(x)).slice(0, 60);
    if (!ids.length) return [];
    return ((await q(T('cz_players').select(PERSON).in('uid', ids).limit(60))) || []).map(person);
  }
  async function invited() {
    if (cache.invited && Date.now() - cache.invitedAt < 45000) return cache.invited;
    const rows = ((await q(T('cz_players').select(PERSON).eq('invited_by', uid).limit(50))) || []).map(person);
    cache.invited = rows; cache.invitedAt = Date.now();
    return rows;
  }

  /** 库里的屏蔽词把这句话挡下了（只说挡下了，不说是哪个词） */
  const badWords = (err) => String(err.code) === 'P0001' && /bad_words/.test(String(err.message || ''));

  /* ---------- 家、留言本 ---------- */
  async function home(id) {
    if (!UUID.test(String(id))) return null;
    const r = await q(T('cz_players').select('uid,name,look,home').eq('uid', id).maybeSingle());
    return r ? { uid: String(r.uid), name: cleanName(r.name), look: cleanLook(r.look), items: cleanHome(r.home) } : null;
  }
  async function signs(id) {
    if (!UUID.test(String(id))) return [];
    const rows = (await q(T('cz_signs').select('from_uid,name,text,at').eq('to_uid', id).order('at', { ascending: false }).limit(30))) || [];
    return rows.map((r) => ({ from: String(r.from_uid), name: cleanName(r.name), text: cleanText(String(r.text || ''), 40), at: num(r.at) })).filter((r) => r.text);
  }
  async function sign(id, { name, text, at, day }) {
    if (!UUID.test(String(id))) return { ok: false, code: 'no_home' };
    const r = await T('cz_signs').insert({ to_uid: id, from_uid: uid, name: cleanName(name), text, day });   // 时间由数据库盖
    if (!r.error) return { ok: true };
    const code = String(r.error.code || '');
    if (badWords(r.error)) return { ok: false, code: 'bad_words' };
    if (code === '23505') return { ok: false, code: 'signed_today' };
    if (code === '23503' || code === '23514' || code === '42501') return { ok: false, code: 'no_home' };
    throw new Error(r.error.message || 'db');
  }

  /* ---------- 帮浇水 ---------- */
  async function helpWater(id, x, y, by, at) {
    if (!UUID.test(String(id))) return { ok: false, code: 'no_home' };
    const r = await T('cz_helps').insert({ to_uid: id, from_uid: uid, by_name: cleanName(by), x, y });
    if (!r.error) { cache.members.clear(); return { ok: true }; }
    const code = String(r.error.code || '');
    if (code === '23505') return { ok: false, code: 'not_dry' };   // 这一格我刚帮过，主人还没收下
    if (code === '23503' || code === '23514' || code === '42501') return { ok: false, code: 'no_home' };
    throw new Error(r.error.message || 'db');
  }
  async function takeHelps() {
    const rows = (await q(T('cz_helps').select('id,x,y,by_name,at').eq('to_uid', uid).limit(200))) || [];
    return rows.filter((h) => Number.isInteger(h.x) && Number.isInteger(h.y)).map((h) => ({ id: Number(h.id), x: h.x, y: h.y, by: cleanName(h.by_name), at: num(h.at) }));
  }
  async function ackHelps(ids) { if (ids.length) await q(T('cz_helps').delete().eq('to_uid', uid).in('id', ids)); }

  /* ---------- 交易行 ---------- */
  async function listings() {
    if (cache.listings && Date.now() - cache.listingsAt < 2000) return cache.listings;
    const rows = (await q(T('cz_listings').select('id,seller,seller_name,item,qty,price,at').order('price', { ascending: true }).limit(500))) || [];
    const out = rows.filter((r) => typeof r.item === 'string' && has(ITEMS, r.item) && r.qty > 0 && r.price > 0).map((r) => ({ id: String(r.id), seller: String(r.seller), sellerName: cleanName(r.seller_name), item: r.item, qty: r.qty | 0, price: r.price | 0, at: num(r.at) }));
    cache.listings = out; cache.listingsAt = Date.now();
    return out;
  }
  const dropListings = () => { cache.listings = null; };
  /* 下面几件事都走数据库函数，带一个操作号 op：同一个 op 只做一次，结果记在 cz_ops，云存档存好了再销账（见 ops.js） */
  const did = async (fn, args) => { const r = await q(db.rpc(fn, args)); return r && typeof r === 'object' ? r : { ok: false, code: 'offline' }; };
  async function list({ item, qty, price }, op) {
    const r = await did('cz_list2', { p_op: op, p_item: item, p_qty: qty, p_price: price });
    dropListings();
    return r;
  }
  async function buy({ id, qty }, op) {
    const r = await did('cz_buy2', { p_op: op, p_id: Number(id), p_qty: qty });
    dropListings();
    return r;
  }
  async function cancel({ id }, op) {
    const r = await did('cz_cancel2', { p_op: op, p_id: Number(id) });
    dropListings();
    return r;
  }
  /** 库里做成了、还没销账的 */
  async function openOps() {
    const rows = (await q(T('cz_ops').select('op,kind,res').eq('uid', uid).eq('acked', false).order('at').limit(200))) || [];
    return rows.map((r) => ({ op: String(r.op), kind: String(r.kind), res: r.res && typeof r.res === 'object' ? r.res : null }));
  }
  async function ackOps(ops) { if (ops.length) await q(db.rpc('cz_ack', { p_ops: ops.slice(0, 300) })); }
  /* 货款分两步领：先读（带 id）、本机记上账，再删。
     以前是“删掉并拿回来”一步做：万一回话在路上丢了（断网、关页面），库里删了、本机没记，钱就没了 */
  async function takeSales() {
    const rows = (await q(T('cz_sales').select('id,item,n,gross,buyer_name,at').eq('seller', uid).order('id').limit(200))) || [];
    return rows.map((r) => ({ id: Number(r.id), item: String(r.item), n: r.n | 0, gross: Math.max(0, Math.floor(num(Number(r.gross)))), buyer: cleanName(r.buyer_name), at: num(r.at) }));
  }
  async function ackSales(ids) {
    const list = (ids || []).map(Number).filter((n) => Number.isFinite(n)).slice(0, 200);
    if (list.length) await q(T('cz_sales').delete().eq('seller', uid).in('id', list));
  }

  /* ---------- 摊位 ---------- */
  async function stalls(now) {
    const rows = (await q(T('cz_stalls').select('slot,uid,name,look,until').gt('until', now).limit(ECON.stallCount + 4))) || [];
    return rows.map((r) => ({ slot: r.slot, uid: String(r.uid), name: cleanName(r.name), look: cleanLook(r.look), until: num(r.until) }));
  }
  const rent = ({ slot, look, until }, op) => did('cz_rent2', { p_op: op, p_slot: slot, p_look: cleanLook(look), p_until: until });

  /* ---------- 小城工程 ---------- */
  async function gifts(town) {
    if (!TOWN_RE.test(town)) return [];
    const rows = (await q(T('cz_gifts').select('key,item,uid,name,n').eq('town', town).limit(1000))) || [];
    return rows.map((r) => ({ key: String(r.key), item: String(r.item), uid: String(r.uid), name: cleanName(r.name), n: Math.max(0, r.n | 0) }));
  }
  const give = ({ key, item, n, need }, op) => did('cz_give2', { p_op: op, p_key: key, p_item: item, p_add: n, p_need: need });

  /* ---------- 野外：今天被采走的节点 ---------- */
  async function wildTaken(town, day, level) {
    const rows = (await q(T('cz_wild').select('node').eq('town', town).eq('day', day).limit(400))) || [];
    return rows.map((r) => String(r.node)).filter((n) => n.startsWith('w' + level + ':'));
  }
  let swept = false;
  async function wildTake(town, day, node) {
    // 顺手把自己前几天占的记录清掉（表不会越攒越大）
    if (!swept) { swept = true; Promise.resolve(T('cz_wild').delete().eq('uid', uid).lt('day', day - 1)).then(() => {}, () => {}); }
    const r = await T('cz_wild').insert({ town, day, node, uid });
    if (!r.error) return true;
    if (String(r.error.code) !== '23505') throw new Error(r.error.message || 'db');
    // 已经有人占了：是我自己占的（上次占了没采成）就还算我的
    const rows = (await q(T('cz_wild').select('uid').eq('town', town).eq('day', day).eq('node', node).limit(1))) || [];
    return !!rows[0] && String(rows[0].uid) === uid;
  }
  /* ---------- 留言板 ---------- */
  async function notes(town) {
    if (!TOWN_RE.test(town)) return [];
    const rows = (await q(T('cz_notes').select('id,uid,name,look,text,at').eq('town', town).order('at', { ascending: false }).limit(30))) || [];
    return rows.map((r) => ({ id: String(r.id), uid: String(r.uid), name: cleanName(r.name), look: cleanLook(r.look), text: cleanText(String(r.text || ''), 60), at: num(r.at) })).filter((r) => r.text);
  }
  async function postNote({ town, name, look, text, at }) {
    const r = await T('cz_notes').insert({ uid, town, name: cleanName(name), look: cleanLook(look), text });
    // 库里的规矩：半分钟一张（别的设备刚贴过，本机不知道）。门牌还没认下来、城对不上时也是这个错，那种还是当“没连上”
    if (r.error && me && town === me.town && String(r.error.code) === '42501' && /row-level security/i.test(String(r.error.message || ''))) return { ok: false, code: 'too_fast' };
    if (r.error && badWords(r.error)) return { ok: false, code: 'bad_words' };
    await q(r);
    return { ok: true };
  }
  async function removeNote(id) {
    const rows = (await q(T('cz_notes').delete().eq('id', Number(id)).eq('uid', uid).select('id'))) || [];
    return rows.length ? { ok: true } : { ok: false, code: 'not_mine' };
  }

  /* ---------- 在场：看得见同一个地方的别的玩家 ---------- */
  let channel = null, sceneKey = '', meta = null, pos = { x: 0, y: 0, dir: 'down', anim: 'idle' };
  let away = false;              // 人走开了（见下面“人走开了没有”）
  let live = false, joinedAt = 0, lastPos = 0, lastSent = '', posTimer = null, beatTimer = null, pollTimer = null, helloTimer = null;
  const peerSubs = new Set();
  const rt = new Map();      // Realtime 来的：uid → { name, look, x, y, dir, anim, emote, emoteAt }
  let slow = new Map();      // 读库来的（Realtime 不通时）
  const small = (v, hi) => (Number.isInteger(v) && v > 0 && v <= hi ? v : 0);
  const cleanPos = (p) => ({ x: Math.round(num(p && p.x)), y: Math.round(num(p && p.y)), dir: ['up', 'down', 'left', 'right'].includes(p && p.dir) ? p.dir : 'down', anim: p && p.anim === 'use' ? 'use' : 'idle', emote: p && typeof p.emote === 'string' && /^emote_[a-z]{1,12}$/.test(p.emote) ? p.emote : '', emoteAt: num(p && p.emoteAt), w: small(p && p.w, 5), s: small(p && p.s, 999), shoe: small(p && p.shoe, 4), run: small(p && p.run, 1), pet: petTag(p && p.pet) });
  /* w = 在野外手上拿着哪一档（0 没拿，1 木棍 … 5 金剑），s = 挥到第几下了：只认不大的整数，别的当 0。
     shoe = 跑鞋是第几档（0 没穿），run = 是不是在跑。老页面不认这几样，会自己丢掉 */
  function firePeers() {
    const out = new Map(live ? rt : slow);
    out.delete(uid);
    for (const fn of peerSubs) { try { fn(out); } catch (e) { /* 不管 */ } }
  }
  /* 名字以库里的为准，presence 里报的只用来看“是不是改过名” */
  const names = peerNames(people, () => { for (const [key, p] of rt) rt.set(key, { ...p, name: names.get(key) }); if (live) firePeers(); });
  function syncPresence(ch) {
    if (channel !== ch) return;
    const st = (ch.presenceState && ch.presenceState()) || {};
    const here = new Set(), said = [];
    let newcomer = false;
    for (const [key, metas] of Object.entries(st)) {
      if (key === uid || !UUID.test(key) || !Array.isArray(metas) || !metas.length) continue;
      const m = metas[metas.length - 1] || {};
      here.add(key);
      const old = rt.get(key);
      if (!old) newcomer = true;
      said.push([key, cleanName(m.name)]);
      rt.set(key, { ...(old || cleanPos(m)), name: names.get(key), look: cleanLook(m.look) });
    }
    names.sync(said);
    for (const key of [...rt.keys()]) if (!here.has(key)) rt.delete(key);
    // 刚进来的人还不知道我站哪儿：补报一次。错开一点，别一屋子人同一刻一起发
    if (newcomer && live && !helloTimer) helloTimer = setTimeout(() => { helloTimer = null; sendPos(true); }, 200 + Math.floor(Math.random() * 1000));
    firePeers();
  }
  function sendPos(force) {
    posTimer = null;
    if (!channel || !live || away) return;
    const p = cleanPos(pos), text = JSON.stringify(p);
    if (!force && text === lastSent) return;
    lastSent = text; lastPos = Date.now();
    try { channel.send({ type: 'broadcast', event: 'pos', payload: { u: uid, ...p } }); } catch (e) { /* 不管 */ }
  }
  /** 隔一阵报一次“我还在这儿”（顺便对一下服务器的钟）。Realtime 不通时报得勤一点，别人靠它看见我 */
  let beatGen = 0;
  function beat(now) {
    if (dead || away) return;
    if (beatTimer) { clearTimeout(beatTimer); beatTimer = null; }
    const gen = ++beatGen;
    const run = async () => {
      beatTimer = null;
      if (me) {
        const p = cleanPos(pos);
        try {
          const rows = await q(T('cz_players').update({ scene: sceneKey.slice(0, 60), x: p.x, y: p.y, dir: p.dir }).eq('uid', uid).select('seen_at'));
          const t = Date.parse(rows && rows[0] && rows[0].seen_at);
          if (Number.isFinite(t)) skew = t - Date.now();
        } catch (e) { /* 下次再报 */ }
      }
      // 等回话的当口又起了新的一轮（换了地方）或者已经关了：这一轮到此为止，不然每换一次地方就多一轮，越报越勤
      if (away && !dead) signOff();
      if (dead || away || gen !== beatGen) return;
      beatTimer = setTimeout(run, live ? BEAT_MS : BEAT_SLOW_MS);
      if (beatTimer && typeof beatTimer.unref === 'function') beatTimer.unref();
    };
    if (now) run(); else { beatTimer = setTimeout(run, live ? BEAT_MS : BEAT_SLOW_MS); if (beatTimer && typeof beatTimer.unref === 'function') beatTimer.unref(); }
  }
  async function pollPeers() {
    if (!sceneKey || live || Date.now() - joinedAt < 3500) return;
    const key = sceneKey;
    try {
      const since = new Date(serverNow() - 16000).toISOString();
      const rows = (await q(T('cz_players').select('uid,name,look,x,y,dir,scene,seen_at').eq('scene', key).gt('seen_at', since).limit(40))) || [];
      if (key !== sceneKey || live) return;
      const next = new Map();
      for (const r of rows) { if (String(r.uid) === uid) continue; next.set(String(r.uid), { ...cleanPos(r), name: cleanName(r.name), look: cleanLook(r.look) }); }
      slow = next;
      firePeers();
    } catch (e) { /* 下次再读 */ }
  }
  const track = (ch) => { try { Promise.resolve(ch.track({ ...meta, ...cleanPos(pos) })).then(() => {}, () => {}); } catch (e) { /* 不管 */ } };
  /* ---------- 人走开了没有 ----------
     页面一直开着、人早就不在了：以前会一直“在线”，别人看见他站在那儿不动，喊也不应。
     现在三分钟没碰键盘鼠标、或者切到别的标签页一会儿，就从大家眼前消失、好友那边也不亮；一动马上回来。
     库里的列没有变：走开就是 scene 写成空的（和以前“不在任何地方”一样），之后不再报“我还在”。 */
  function page() { const p = opts.page || {}; return { win: p.win || (typeof window !== 'undefined' ? window : null), doc: p.doc || (typeof document !== 'undefined' ? document : null) }; }
  function goAway() {
    if (away || dead) return;
    away = true;
    if (beatTimer) { clearTimeout(beatTimer); beatTimer = null; }
    if (posTimer) { clearTimeout(posTimer); posTimer = null; }
    beatGen++;
    if (channel && live) { try { Promise.resolve(channel.untrack && channel.untrack()).then(() => {}, () => {}); } catch (e) { /* 不管 */ } }
    signOff();
  }
  /** 库里记成“不在任何地方”。回话的当口人又回来了：再报一次，免得两张条子在路上换了先后 */
  async function signOff() {
    if (!me) return;
    try { await q(T('cz_players').update({ scene: '' }).eq('uid', uid)); } catch (e) { /* 断着：反正过一分多钟就不算在线了 */ }
    if (!away && !dead) beat(true);
  }
  function comeBack() {
    if (!away || dead) return;
    away = false; lastSent = '';
    if (channel && live) { track(channel); sendPos(true); }
    if (sceneKey) beat(true);
  }
  const { win, doc } = page(), INPUTS = ['pointerdown', 'pointermove', 'keydown', 'wheel', 'touchstart'];
  const watching = !!(win && win.addEventListener && doc && doc.addEventListener);
  let inputAt = Date.now(), hiddenAt = 0, idleTimer = null;
  const touch = () => { inputAt = Date.now(); if (away && !doc.hidden) comeBack(); };
  const onVis = () => { if (doc.hidden) hiddenAt = Date.now(); else { hiddenAt = 0; touch(); } };
  function checkIdle() { const t = Date.now(); if (inputAt > t) inputAt = t; if (t - inputAt >= IDLE_MS || (doc.hidden && t - (hiddenAt || (hiddenAt = t)) >= HIDE_MS)) goAway(); }
  if (watching) {
    for (const e of INPUTS) win.addEventListener(e, touch, { passive: true, capture: true });
    doc.addEventListener('visibilitychange', onVis);
    idleTimer = setInterval(checkIdle, 5000); if (idleTimer && typeof idleTimer.unref === 'function') idleTimer.unref();
  }

  const presence = {
    join(key, info = {}) {
      presence.leave();
      sceneKey = String(key || '').slice(0, 60);
      meta = { name: cleanName(info.name), look: cleanLook(info.look) };
      joinedAt = Date.now(); live = false; lastSent = '';
      beat(true);
      if (!pollTimer && typeof setInterval === 'function') { pollTimer = setInterval(pollPeers, POLL_MS); if (pollTimer && typeof pollTimer.unref === 'function') pollTimer.unref(); }
      if (!db.channel) return;
      let ch;
      try { ch = db.channel('cz:' + sceneKey, { config: { presence: { key: uid }, broadcast: { self: false } } }); } catch (e) { return; }
      channel = ch;
      try {
        ch.on('presence', { event: 'sync' }, () => syncPresence(ch));
        ch.on('broadcast', { event: 'pos' }, (msg) => {
          if (channel !== ch) return;
          const p = msg && msg.payload;
          if (!p || typeof p.u !== 'string' || p.u === uid || !rt.has(p.u)) return;
          rt.set(p.u, { ...rt.get(p.u), ...cleanPos(p) });
          firePeers();
        });
        ch.subscribe((status) => {
          if (channel !== ch) return;
          if (status === 'SUBSCRIBED') {
            live = true; slow = new Map();
            if (!away) track(ch);
            sendPos(true);
          } else if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT' || status === 'CLOSED') {
            if (live) { live = false; beat(true); }
          }
        });
      } catch (e) { channel = null; }
    },
    update(p = {}) {
      pos = { ...pos, ...p };
      if (!channel || !live) return;
      const wait = Math.max(POS_MS, rt.size * POS_EACH_MS) - (Date.now() - lastPos);
      if (wait <= 0) sendPos(false);
      else if (!posTimer) posTimer = setTimeout(() => sendPos(false), wait);
    },
    onPeers(fn) { peerSubs.add(fn); try { fn(new Map()); } catch (e) { /* 不管 */ } return () => peerSubs.delete(fn); },
    leave() {
      if (posTimer) { clearTimeout(posTimer); posTimer = null; }
      if (helloTimer) { clearTimeout(helloTimer); helloTimer = null; }
      const ch = channel;
      channel = null; live = false; rt.clear(); slow = new Map(); sceneKey = '';
      if (ch) { try { Promise.resolve(db.removeChannel(ch)).then(() => {}, () => {}); } catch (e) { /* 不管 */ } }
      if (!dead) firePeers();   // 走了：告诉界面这里的人都不在眼前了（不然上一个地方的人影会留着）
    },
  };
  /* 站着不动也隔一阵补报一次：万一哪一条在路上丢了，别人看到的位置不会一直是错的 */
  let keepTimer = null;
  if (typeof setInterval === 'function') { keepTimer = setInterval(() => { if (channel && live && Date.now() - lastPos >= KEEP_MS - 1000) sendPos(true); }, KEEP_MS); if (keepTimer && typeof keepTimer.unref === 'function') keepTimer.unref(); }

  function inviteLink(state) {
    let base = opts.base || '';
    if (!base) { try { base = location.origin + location.pathname; } catch (e) { base = ''; } }
    if (!base) return '';
    return base + '?from=' + encodeURIComponent(cleanName(state && state.name)) + '&u=' + uid;
  }

  return {
    kind: 'live', uid,
    hello, publish, members, towns, find, people, invited, home, signs, sign,
    async helpsFor() { return []; }, helpWater, takeHelps, ackHelps,
    listings, list, buy, cancel, takeSales, ackSales, openOps, ackOps, stalls, rent, gifts, give, wildTaken, wildTake,
    notes, postNote, removeNote, inviteLink, presence,
    nameOk: (name) => askName(db, name),
    xmas: liveXmas(q, db),
    chat: liveChat(q, db, { cleanName, cleanLook }),
    fun: funWire(db), skew: () => skew,
    reset() { card = ''; },
    destroy() {
      dead = true;
      names.stop();
      presence.leave();
      for (const t of [pubTimer, beatTimer]) if (t) clearTimeout(t);
      for (const t of [pollTimer, keepTimer, idleTimer]) if (t) clearInterval(t);
      if (watching) { for (const e of INPUTS) win.removeEventListener(e, touch, { capture: true }); doc.removeEventListener('visibilitychange', onVis); }
      pubTimer = beatTimer = pollTimer = keepTimer = null;
    },
  };
}
