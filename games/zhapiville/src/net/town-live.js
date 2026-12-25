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
   broadcast 报位置（动了才报，每秒最多 4 次；人多就慢一点；有新人进来时补报一次）。
   大地图上地方和地方是连着的：我只在自己站的那个地方报（在场和位置），画面边上看得见的隔壁几个地方只听不说；
   走过边界时先进新的、再出旧的，频道不断（见下面“在场”那一段）。
   Realtime 连不上时退一步：每 5 秒把位置写进 cz_players，
   别人每 4 秒读一次 —— 慢一点，但还是看得见。 */
import { CROPS, FURNITURE, ITEMS, LOOK, PLOT, ECON, PETS } from '../data/content.js';
import { CENTER_HOMES, MAX_SLOT, isHome, streetOf } from '../data/homes.js';
import { townPlan } from '../world/atlas.js';
import { cleanText } from '../rules/text.js';
import { bikeTag } from '../data/bike.js';
import { liveXmas } from './xmas.js';
import { liveChat } from './chat.js';
import { livePost } from './post.js';
import { liveMayor } from './mayor.js';
import { liveTownPlan } from './townplan.js';
import { cleanYard } from '../data/yards.js';
import { funWire } from './fun.js';
import { askName, peerNames } from './names.js';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const TOWN_RE = /^T[1-9][0-9]{0,3}$/;
const HOMETOWN = 'T1';        // 大家住的那一个镇：住满了往西长街（data/homes.js）。别的镇还是老样子，一个镇十户
const SLOTS = CENTER_HOMES;
const ONLINE_MS = 75000;      // 多久没动静算不在线
const BEAT_MS = 25000;        // Realtime 通着时多久报一次“我还在”
const BEAT_SLOW_MS = 5000;    // Realtime 不通时多久把位置写一次库
const POLL_MS = 4000;         // Realtime 不通时多久读一次别人的位置
const POS_MS = 250;           // 位置广播的最小间隔（人少的时候）
const POS_EACH_MS = 100;      // 人多了就报得慢一点：每多一个人，间隔加这么多（实时连接每秒能走的条数有上限）
const ROOM_PER_S = 80;        // 眼前这些人全在走的时候，大家加起来每秒最多过多少条（免费档整个项目每秒 100 条，收和发都算）
const POS_SLOW_MS = 5000;     // 再挤，自己的位置也至少这么久报一次
const KEEP_MS = 15000;        // 站着不动时多久补报一次
const SEEN_MS = 30000;        // 读库时多久没动静的人不算在场：实时通着的人 25 秒才写一次库，比这再短他就会一闪一闪
const WATCH_MAX = 4;          // 除了自己站的地方，最多再听几个地方
const LINGER_MAX = 3;         // 刚走开、还没退掉的最多留几个
const DROP_MS = 10000;        // 不用听了以后多久才真的退出来：在边界上来回走，不会一直进进出出
const GRACE_MS = 2000;        // 从一个地方出来、还没在另一个地方出现的人，先替他留这么久
const EARLY_MS = 3000;        // 位置比“他进来了”先到的人，先认这么久
const OUT_MS = 3000;          // 新地方迟迟进不去：最多等这么久，就从旧的那边出来（人已经不在那儿了）
const CALLS = 4, CALL_MS = 6500;   // 一个频道里报“我在 / 我走了”的次数：服务器一条频道只给 5 次、每 6 秒补 1 次，用完了会把频道关掉；这里留一点余地
const SETTLE_MS = 3000;       // 站定这么久，就把站的地方写进库里：刚开始听这个地方的人靠它知道我站哪儿
const SETTLE_GAP = 10000;     // 这种写法最多多久一次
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
export const cleanName = (n) => cleanText(typeof n === 'string' ? n : '', 24) || '邻居';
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
  return { cells, yard: cleanYard(p && p.yard) };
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
  async function findInviter(inv) {
    if (!inv) return null;
    let rows = [];
    if (typeof inv.u === 'string' && UUID.test(inv.u) && inv.u !== uid) rows = (await q(T('cz_players').select('uid,name,town,slot').eq('uid', inv.u).limit(1))) || [];
    else if (typeof inv.from === 'string' && inv.from.trim()) rows = (await q(T('cz_players').select('uid,name,town,slot').eq('name', inv.from.trim().slice(0, 24)).limit(1))) || [];
    const r = rows[0];
    return r && String(r.uid) !== uid && TOWN_RE.test(r.town) ? { uid: String(r.uid), name: cleanName(r.name), town: r.town, slot: r.slot } : null;
  }
  /** 库里放没放开门牌（supabase/zhapiville-bigtown.sql）：没跑那份脚本时 cz_players_slot 只让 0..9，照从前那样一个镇十户、住满了开新镇。
      问一次记住。只有“没有这个函数”才算没放开；断网照旧抛出去，不能当成没放开、把人分到别的镇去 */
  let wide = null;
  const missing = (err, status) => /^(PGRST202|42883|42501)$/.test(String((err && err.code) || '')) || status === 404;
  async function isWide() {
    if (wide !== null) return wide;
    const r = await db.rpc('cz_max_slot');
    if (r && r.error) { if (!missing(r.error, r.status)) return q(r); wide = false; } else wide = Number(r && r.data) >= MAX_SLOT;
    return wide;
  }
  const taken = async (town) => new Set(((await q(T('cz_players').select('slot').eq('town', town).limit(MAX_SLOT + 41))) || []).map((r) => r.slot));
  /** 那一个镇里空着的房子，先挑的在前：先住满靠近镇中心的街；朋友请来的先挑朋友那条街，离他越近越好 */
  function freeHomes(used, inviter) {
    const plan = townPlan(), out = []; for (let i = 0; i <= MAX_SLOT; i++) if (isHome(plan, i) && !used.has(i)) out.push(i);
    if (!inviter || inviter.town !== HOMETOWN || !isHome(plan, inviter.slot)) return out;
    const s = streetOf(inviter.slot), near = (i) => (streetOf(i) === s ? Math.abs(i - inviter.slot) : 1000 + i); return out.sort((a, b) => near(a) - near(b));
  }
  /** 借住的时候给他看哪一间空房子：按 uid 挑，两个新人同时来不会总挤在同一间 */
  const pickFree = (free) => free[[...uid].reduce((a, c) => (a * 31 + c.charCodeAt(0)) >>> 0, 7) % free.length];
  /** 借住看房子：没人请就在最近的那条街上挑；有人请就在离他最近的三户里挑 */
  const handy = (free, inviter) => (inviter && inviter.town === HOMETOWN ? free.slice(0, 3) : free.filter((i) => streetOf(i) === streetOf(free[0])));
  /** 正常开出来的城：号码是一座挨一座开的（最多隔一个）。凭空冒出来的大号码（有人改了自己那一行）不算，新人不往那儿分 */
  function realTowns(towns) {
    let last = 0; const out = [];
    for (const t of [...towns].sort((a, b) => Number(a.id.slice(1)) - Number(b.id.slice(1)))) { const n = Number(t.id.slice(1)); if (n - last > 2) break; last = n; out.push(t); }
    return out;
  }
  /**
   * claim：true = 教学做完了，来领门牌。
   * 新人（state.lodge，见 rules/deed.js）没做完教学时不往库里写，只挑一间空着的房子先借住：
   * 返回 { town, slot, guest: true, inviter }。me 一直是空的，所以公开资料、在线时间也都不会往库里写。
   */
  async function hello(state, claim) {
    lastState = state;
    let row = await q(T('cz_players').select('uid,town,slot,invited_by').eq('uid', uid).maybeSingle());
    let fresh = false, inviter = null;
    const lodge = state.lodge || null;
    const inv = opts.invite || (lodge && lodge.by ? { u: lodge.by } : null);   // 隔天、换台设备再来做完教学：谁请来的记在存档里
    if (inv) inviter = await findInviter(inv);   // 查不到人是 null；断网就抛出去，hello 整个重来，邀请不作废
    if (!row) {
      const c = cardOf(state);
      const towns = realTowns(((await q(db.rpc('cz_towns', { p_week: c.week }))) || []).map((t) => ({ id: String(t.town), pop: t.pop | 0 })).filter((t) => TOWN_RE.test(t.id)));
      const maxN = towns.reduce((a, t) => Math.max(a, Number(t.id.slice(1)) || 0), 0);
      // 先去请我来的人那座城；再挑还有空房、人最多的城（真人凑在一起才热闹）；都满了就开一座新城
      const big = await isWide(), order = [];
      if (big) order.push(HOMETOWN);                                            // 只有一个镇：谁来都住这儿，住满了街往西长
      if (inviter && !order.includes(inviter.town)) order.push(inviter.town);
      const kept = lodge && lodge.at > 0 && (towns.some((t) => t.id === state.town) || state.town === 'T' + (maxN + 1)) ? state.town : null;   // 借住过的那一间还空着就还是它
      if (kept && !order.includes(kept)) order.push(kept);
      for (const t of towns.filter((t) => t.pop < SLOTS).sort((a, b) => b.pop - a.pop || a.id.localeCompare(b.id, undefined, { numeric: true }))) if (!order.includes(t.id)) order.push(t.id);
      order.push('T' + (maxN + 1), 'T' + (maxN + 2));
      for (const town of order) {
        const used = await taken(town), grows = wide && town === HOMETOWN;
        const free = grows ? freeHomes(used, inviter) : Array.from({ length: SLOTS }, (_, i) => i).filter((i) => !used.has(i));
        if (town === kept && free.includes(state.slot)) free.sort((a, b) => (b === state.slot) - (a === state.slot) || a - b);
        if (lodge && !claim) {
          if (!free.length) continue;
          return { town, slot: town === kept && free[0] === state.slot ? state.slot : pickFree(grows ? handy(free, inviter) : free), guest: true, inviter: inviter ? { uid: inviter.uid, name: inviter.name, sameTown: inviter.town === town } : null };
        }
        for (const slot of free) {
          const ins = await T('cz_players').insert({ uid, town, slot, invited_by: inviter ? inviter.uid : null, ...c }).select('uid,town,slot,invited_by');
          if (!ins.error) { row = (ins.data || [])[0] || { uid, town, slot }; fresh = true; break; }
          /* 说是放开了，这一户还是不让住（脚本退回去了）：记住，照从前那样从头挑一遍 */
          if (slot >= SLOTS && String(ins.error.code) === '23514') { wide = false; return hello(state, claim); }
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
    const rows = (await q(T('cz_players').select('uid,name,look,town,slot,plot,week,score,last_week,last_score,scene,seen_at').eq('town', town).limit(MAX_SLOT + 41))) || [];
    const ids = rows.map((r) => String(r.uid)).filter((id) => id !== uid);
    let helps = [];
    /* 名单写在网址里，人多了一条装不下：一百个一问 */
    for (let i = 0; i < ids.length; i += 100) { try { helps = helps.concat((await q(T('cz_helps').select('to_uid,from_uid,x,y,at,by_name').in('to_uid', ids.slice(i, i + 100)).order('at', { ascending: false }).limit(1000))) || []); } catch (e) { /* 这一批没问到就算了 */ } }
    const out = rows.filter((r) => String(r.uid) !== uid && Number.isInteger(r.slot) && r.slot >= 0 && r.slot <= (town === HOMETOWN ? MAX_SLOT : SLOTS - 1)).map((r) => ({
      ...person(r), slot: r.slot, plot: cleanPlot(r.plot),
      week: int(r.week, 0, 1e7, 0), score: int(r.score, 0, 1e9, 0), lastWeek: int(r.last_week, 0, 1e7, 0), lastScore: int(r.last_score, 0, 1e9, 0),
      helps: helps.filter((h) => String(h.to_uid) === String(r.uid) && Number.isInteger(h.x) && Number.isInteger(h.y)).map((h) => ({ x: h.x, y: h.y, by: cleanName(h.by_name), at: num(h.at), mine: String(h.from_uid) === uid })),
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
    const n = String(name || '').trim().slice(0, 24);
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
    if (code === '23505') return { ok: false, code: 'helped_cell' };   // 这一格我帮过了，主人还没回来收
    if (code === '23503' || code === '23514' || code === '42501') return { ok: false, code: 'no_home' };
    throw new Error(r.error.message || 'db');
  }
  async function takeHelps() {
    const rows = (await q(T('cz_helps').select('id,x,y,from_uid,by_name,at').eq('to_uid', uid).limit(200))) || [];
    return rows.filter((h) => Number.isInteger(h.x) && Number.isInteger(h.y)).map((h) => ({ id: Number(h.id), x: h.x, y: h.y, from: String(h.from_uid || ''), by: cleanName(h.by_name), at: num(h.at) }));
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
  /** 库里做成了、还没销账的；since：从那一刻起的全都要，销过账的也算（往前多看五分钟，两边的钟不一定一样准） */
  async function openOps(since) {
    const all = T('cz_ops').select('op,kind,res').eq('uid', uid);
    const rows = (await q((since ? all.gte('at', new Date(since - 300000).toISOString()) : all.eq('acked', false)).order('at').limit(since ? 1000 : 200))) || [];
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

  /* ---------- 门票：去别的镇的野外（表和函数在 supabase/zhapiville-eve-shop.sql） ---------- */
  /** 我今天买了哪几个镇的票；表还没建 → null */
  async function tickets(day) {
    const r = await T('cz_tickets').select('town').eq('uid', uid).eq('day', day).limit(50);
    if (r.error) { if (/^(42P01|42501|PGRST205|PGRST202)$/.test(String(r.error.code || '')) || r.status === 404) return null; throw new Error(r.error.message || 'db'); }
    return (r.data || []).map((x) => String(x.town)).filter((t) => TOWN_RE.test(t));
  }
  const ticket = ({ town }, op) => did('cz_ticket', { p_op: op, p_town: town });

  /* ---------- 小城工程 ---------- */
  async function gifts(town) {
    if (!TOWN_RE.test(town)) return [];
    /* 一次最多回一千行。大镇捐的人多，少读一页等级就会往下掉，所以满一千就接着读：最后那个人可能只读到一半，从他重新读起 */
    let rows = [];
    for (let from = null, i = 0; i < 20; i++) {
      let sel = T('cz_gifts').select('key,item,uid,name,n').eq('town', town); if (from) sel = sel.gte('uid', from);
      const got = (await q(sel.order('uid').limit(1000))) || [], last = got.length ? got[got.length - 1].uid : null;
      if (got.length < 1000 || last === from) { rows = rows.concat(got); break; }
      rows = rows.concat(got.filter((r) => r.uid !== last)); from = last;
    }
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
    if (String(r.error.code) !== '23505') throw Object.assign(new Error(r.error.message || 'db'), { code: String(r.error.code || '') });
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

  /* ---------- 在场：看得见附近的别的玩家 ----------
     places：现在开着的频道，一个地方一个。own 是我站的那个地方：只有它知道“我在这儿”、只往它那里报位置，坐标是那个地方自己的。
     别的都是只听不说的：watch() 点名要的，和刚走开、还没退掉的。
     没刷新的老页面只认“presence 里有的人 + pos 广播”，所以走到新的地方照旧是 track + pos，老页面照样看得见。

     服务器对 track / untrack 管得很紧（每条频道 5 次、6 秒补 1 次，超了就关频道）。在边界上来回走几趟就用完了，
     所以自己记着数：快没了就把这条频道退掉重进一次 —— 退掉等于 untrack，重进以后次数是满的。这样永远不会有“人走了、影子还留在那边”。 */
  const places = new Map();      // key → { key, ch, up 通没通, upAt, openedAt, synced, tracked 我报没报在这儿, fullAt, dropAt, folk, gone, timer, dead }
  const closing = new Map();     // key → 正在退的那一条。同一个名字没退干净就再要，supabase 给的还是旧的那条，永远接不通；所以要等
  let own = null, sceneKey = '', meta = null, pos = { x: 0, y: 0, dir: 'down', anim: 'idle' }, wanted = [];
  let away = false;              // 人走开了（见下面“人走开了没有”）
  let lastPos = 0, lastSent = '', gapMs = POS_MS, posTimer = null, posSoon = false, beatTimer = null, pollTimer = null, helloTimer = null, outTimer = null, peekTimer = null;
  let movedAt = 0, beatAt = 0, rowAt = '', settleTimer = null, sweepTimer = null, sweepAt = 0;
  const peerSubs = new Set();
  const lastAt = new Map();      // uid → { at 上次说他在哪儿, was 再上次, since }
  let crowd = [];                // 上次交出去的那些人最近一次挪地方是什么时候（算报得多勤用）
  const live = () => !!(own && own.up);
  const quiet = (p) => { try { return Promise.resolve(p).then(() => {}, () => {}); } catch (e) { return Promise.resolve(); } };
  const unref = (t) => { if (t && typeof t.unref === 'function') t.unref(); return t; };
  const small = (v, hi) => (Number.isInteger(v) && v > 0 && v <= hi ? v : 0);
  const cleanPos = (p) => ({ x: Math.round(num(p && p.x)), y: Math.round(num(p && p.y)), dir: ['up', 'down', 'left', 'right'].includes(p && p.dir) ? p.dir : 'down', anim: p && p.anim === 'use' ? 'use' : 'idle', emote: p && typeof p.emote === 'string' && /^emote_[a-z]{1,12}$/.test(p.emote) ? p.emote : '', emoteAt: num(p && p.emoteAt), w: small(p && p.w, 5), s: small(p && p.s, 999), shoe: small(p && p.shoe, 4), run: small(p && p.run, 1), pet: petTag(p && p.pet), b: bikeTag(p && p.b) });
  /* w = 在野外手上拿着哪一档（0 没拿，1 木棍 … 5 金剑），s = 挥到第几下了：只认不大的整数，别的当 0。
     shoe = 跑鞋是第几档（0 没穿），run = 是不是在跑。老页面不认这几样，会自己丢掉。
     b = 自行车：骑着、停在哪儿（写法见 data/bike.js） */

  /* ---- 开频道、退频道 ---- */
  function shut(key, ch) {
    let r = null;
    try { r = db.removeChannel(ch); } catch (e) { /* 不管 */ }
    const p = quiet(r).then(() => { if (closing.get(key) === p) closing.delete(key); });      // 最多十秒一定有回话（supabase 自己会算超时）
    closing.set(key, p);
  }
  function open(key) {
    let c = places.get(key);
    if (!c) { c = { key, ch: null, up: false, upAt: 0, openedAt: Date.now(), synced: false, tracked: false, fullAt: 0, dropAt: 0, folk: new Map(), gone: new Map(), timer: null, dead: false }; places.set(key, c); wire(c); }
    c.dropAt = 0;
    return c;
  }
  function close(c) {
    c.dead = true; places.delete(c.key);
    if (c.timer) { clearTimeout(c.timer); c.timer = null; }
    const ch = c.ch; c.ch = null; c.up = c.tracked = false;
    if (ch) shut(c.key, ch);
  }
  /** 退掉重进（人还留着，看不出来）：“我在 / 我走了”的次数用完的时候 */
  function swap(c) { const ch = c.ch; c.ch = null; c.up = c.tracked = false; c.openedAt = Date.now(); if (ch) shut(c.key, ch); wire(c); }
  function wire(c) {
    if (c.dead || dead || c.ch || !db.channel) return;
    const wait = closing.get(c.key);
    if (wait) { wait.then(() => wire(c)); return; }
    let ch;
    try { ch = db.channel('cz:' + c.key, { config: { presence: { key: uid }, broadcast: { self: false } } }); } catch (e) { return; }
    c.ch = ch;
    try {
      ch.on('presence', { event: 'sync' }, () => syncPresence(c, ch));
      ch.on('broadcast', { event: 'pos' }, (msg) => { if (c.ch === ch) onPos(c, msg && msg.payload); });
      ch.subscribe((status) => {
        if (c.ch !== ch) return;
        if (status === 'SUBSCRIBED') {
          c.up = true; c.upAt = Date.now(); c.synced = c.tracked = false; c.fullAt = 0;     // 断了自己接回来的也走这里：服务器那边是新的一条，要重新报到
          if (c === own) stepIn();
        } else if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT' || status === 'CLOSED') {
          const was = c.up; c.up = c.tracked = false;
          /* 出错、超时 supabase 会自己再连；CLOSED 是服务器把这条关了，不会自己回来，过一会儿重新开 */
          if (status === 'CLOSED') { c.ch = null; if (c.timer) clearTimeout(c.timer); c.timer = unref(setTimeout(() => { c.timer = null; wire(c); }, 5000 + Math.floor(Math.random() * 5000))); }
          if (was && c === own) beat(true);
        }
      });
    } catch (e) { c.ch = null; }
  }

  /* ---- 我在这儿 / 我走了 ---- */
  /** 这条频道还能不能再报一次在场（和服务器一样的算法） */
  function spend(c) { const now = Date.now(), t = Math.max(c.fullAt, now); if (t - now > (CALLS - 1) * CALL_MS) return false; c.fullAt = t + CALL_MS; return true; }
  /** 这里的人站在哪儿我都已经知道了（听了一阵了）：报到时带上 k，大家就不用为我各自补报一遍 */
  function known(c) { if (!c.synced) return false; if (Date.now() - c.upAt > KEEP_MS * 2) return true; for (const e of c.folk.values()) if (e.heard < 2) return false; return true; }
  function trackMe(c) {
    if (!c.up || away || !meta) return;
    if (!spend(c)) { swap(c); return; }                 // 接上以后会再走到 stepIn
    c.tracked = true;
    let r = null;
    try { r = c.ch.track({ ...meta, ...cleanPos(pos), ...(known(c) ? { k: 1 } : {}) }); } catch (e) { /* 不管 */ }
    quiet(r).then(() => { if (own === c && c.tracked) stepOut(); });
  }
  function untrackMe(c) {
    if (!c.tracked) return;
    c.tracked = false;
    if (!c.up) return;
    if (!spend(c)) { swap(c); return; }
    try { quiet(c.ch.untrack && c.ch.untrack()); } catch (e) { /* 不管 */ }
  }
  /** 我站的地方通了（或者人回来了）：报到，再报位置 */
  function stepIn() {
    if (away || !live()) return;
    if (own.tracked) stepOut(); else trackMe(own);
    sendPos(true);
  }
  /** 新地方已经报上到了：从别的地方出来 */
  function stepOut() { if (outTimer) { clearTimeout(outTimer); outTimer = null; } for (const c of [...places.values()]) if (c !== own) untrackMe(c); }

  /* ---- 收 ---- */
  /* 名字以库里的为准，presence 里报的只用来看“是不是改过名” */
  const names = peerNames(people, () => firePeers());
  function syncPresence(c, ch) {
    if (c.ch !== ch) return;
    const st = (ch.presenceState && ch.presenceState()) || {}, now = Date.now(), first = !c.synced;
    const here = new Set();
    let newcomer = false, ask = false;
    for (const [key, metas] of Object.entries(st)) {
      if (key === uid || !UUID.test(key) || !Array.isArray(metas) || !metas.length) continue;
      const m = metas[metas.length - 1] || {};
      here.add(key);
      let old = c.folk.get(key);
      if ((!old || old.early) && m.k !== 1) newcomer = true;
      /* heard：他的位置有多可信。2 = 听他自己报的；1 = 刚进来时报的、或者库里记的；0 = 我来之前他就在了，presence 里那个是他进来时的位置，早就不对了 */
      if (!old) old = { ...cleanPos(m), seen: now, movedAt: now, heard: first ? 0 : 1 };
      if (!old.heard) ask = true;
      c.folk.set(key, { ...old, look: cleanLook(m.look), said: cleanName(m.name), name: '', early: 0, polled: false });
      c.gone.delete(key);
    }
    c.synced = true;
    for (const [key, e] of [...c.folk]) {
      if (here.has(key) || (e.early && now - e.early < EARLY_MS)) continue;
      c.folk.delete(key);
      if (places.size > 1) { c.gone.set(key, { e, until: now + GRACE_MS }); wake(now + GRACE_MS); }       // 也许正往隔壁走：等一等。只听一个地方的时候等了也没用
    }
    sayNames();
    // 刚进来的人还不知道我站哪儿：补报一次。错开一点，别一屋子人同一刻一起发
    if (newcomer && c === own && c.up && !helloTimer) helloTimer = setTimeout(() => { helloTimer = null; sendPos(true); }, 200 + Math.floor(Math.random() * 1000));
    /* 只听不说的地方，那边的人不知道我在听，不会补报：去库里看一眼他们站在哪儿（老页面也写库，一样管用） */
    if (ask && c !== own && !peekTimer) peekTimer = setTimeout(() => { peekTimer = null; peek(); }, 60);
    firePeers();
  }
  const sayNames = () => { const l = new Map(); for (const c of places.values()) for (const [id, e] of c.folk) if (!e.polled) l.set(id, e.said); names.sync([...l]); };
  /** 在别的地方（或者刚从哪儿出来）的这个人 */
  function elsewhere(id) { for (const c of places.values()) { const e = c.folk.get(id) || (c.gone.get(id) || {}).e; if (e && !e.polled) return e; } return null; }
  function onPos(c, p) {
    if (!p || typeof p.u !== 'string' || p.u === uid) return;
    const now = Date.now();
    let e = c.folk.get(p.u);
    if (!e) {      // 位置比“他进来了”先到（那种消息服务器要攒一攒才发）：是我认得的人就先认下，不认得的照旧不理
      const o = elsewhere(p.u); if (!o) return;
      e = { look: o.look, said: o.said, name: '', early: now, movedAt: now }; wake(now + EARLY_MS);
    }
    const n = cleanPos(p);
    c.folk.set(p.u, { ...e, ...n, seen: now, heard: 2, movedAt: n.x !== e.x || n.y !== e.y ? now : e.movedAt });
    firePeers();
  }
  async function peek() {
    const cs = [...places.values()].filter((c) => c.up && c !== own && [...c.folk.values()].some((e) => !e.heard));
    if (!cs.length) return;
    let rows = null;
    try { rows = await q(T('cz_players').select('uid,scene,x,y,dir').in('scene', cs.map((c) => c.key)).gt('seen_at', new Date(serverNow() - ONLINE_MS).toISOString()).limit(200)); } catch (e) { return; }
    if (dead) return;
    const at = new Map((rows || []).map((r) => [String(r.uid), r]));
    let changed = false;
    for (const c of cs) for (const [id, e] of c.folk) {
      if (e.heard) continue;                                   // 等回话的当口他自己报过了：听他的
      const r = at.get(id), v = r && r.scene === c.key ? cleanPos(r) : null;
      c.folk.set(id, { ...e, ...(v ? { x: v.x, y: v.y, dir: v.dir } : {}), heard: 1 }); if (v) changed = true;
    }
    if (changed) firePeers();
  }
  /** 几个地方合成一份：一个人只出现一次，听最新的那一处；刚出来还没到的，先留在原地一小会儿 */
  function firePeers() {
    if (dead) return;
    const now = Date.now(), best = new Map(), out = new Map();
    for (const c of places.values()) for (const [id, e] of c.folk) { const b = best.get(id); if (!b || e.seen > b.e.seen) best.set(id, { e, at: c.key }); }
    const left = new Map();
    for (const c of places.values()) for (const [id, g] of c.gone) { if (best.has(id) || g.until <= now) continue; const b = left.get(id); if (!b || g.e.seen > b.e.seen) left.set(id, { e: g.e, at: c.key }); }
    for (const [id, b] of left) best.set(id, b);
    best.delete(uid);
    crowd = [];
    for (let [id, b] of best) {
      const l = lastAt.get(id);
      if (!l) lastAt.set(id, { at: b.at, was: '', since: now });
      else if (l.at !== b.at) {
        /* 刚说他到了 B，紧跟着又来一条 A 的：多半是旧的那条在路上落在了后面，不信；真的走回去了，马上会有下一条 */
        const c = l.was === b.at && now - l.since < 600 ? places.get(l.at) : null, still = c && c.folk.get(id);
        if (still) { b = { e: still, at: l.at }; wake(l.since + 600); } else lastAt.set(id, { at: b.at, was: l.at, since: now });
      }
      const { seen, heard, movedAt: mv, early, polled, said, name, ...p } = b.e;
      crowd.push(mv);
      out.set(id, { ...p, name: polled ? name : names.get(id), at: b.at });
    }
    for (const id of [...lastAt.keys()]) if (!out.has(id)) lastAt.delete(id);
    for (const fn of [...peerSubs]) { try { fn(new Map(out)); } catch (e) { /* 不管 */ } }
  }
  /** 到点要收拾的事（留着的人到时候了、不用听的地方该退了）：只定一个闹钟，定在最早的那件 */
  function wake(at) { if (dead || (sweepTimer && sweepAt <= at)) return; if (sweepTimer) clearTimeout(sweepTimer); sweepAt = at; sweepTimer = unref(setTimeout(sweep, Math.max(1, at - Date.now()))); }
  function sweep() {
    sweepTimer = null;
    const now = Date.now();
    let next = Infinity;
    for (const c of [...places.values()]) {
      if (c !== own && c.dropAt) { if (c.dropAt <= now) { close(c); continue; } next = Math.min(next, c.dropAt); }
      for (const [id, g] of c.gone) { if (g.until <= now) c.gone.delete(id); else next = Math.min(next, g.until); }
      for (const [id, e] of c.folk) if (e.early) { if (now - e.early >= EARLY_MS) c.folk.delete(id); else next = Math.min(next, e.early + EARLY_MS); }
    }
    if (next < Infinity) wake(next);
    firePeers();
  }

  /* ---- 发 ---- */
  function sendPos(force) {
    if (posTimer) { clearTimeout(posTimer); posTimer = null; }
    if (!live() || away) return;
    const p = cleanPos(pos), text = JSON.stringify(p);
    if (!force && text === lastSent) return;
    lastSent = text; lastPos = Date.now();
    try { quiet(own.ch.send({ type: 'broadcast', event: 'pos', payload: { u: uid, ...p } })); } catch (e) { /* 不管 */ }
  }
  /** 隔多久报一次位置。一条广播算 1 + 听的人数 条，整个项目每秒能过的条数有上限：
      看得见的人越多越慢（和从前一样）；而且要是这么多人都在走，再按大家加起来不超过 ROOM_PER_S 算。只会比从前慢，不会比从前快。 */
  function posGap() {
    const now = Date.now(), n = crowd.length;
    let m = 1; for (const t of crowd) if (now - t < gapMs * 2 + 1500) m++;
    return (gapMs = Math.min(POS_SLOW_MS, Math.max(POS_MS, n * POS_EACH_MS, (m * (n + 1) * 1000) / ROOM_PER_S)));
  }
  /** 站定了就把位置写进库里一次（平时 25 秒才写一次，刚开始听这个地方的人会看到我还在半路上） */
  function settle(ms) {
    if (settleTimer || dead || away) return;
    settleTimer = unref(setTimeout(() => {
      settleTimer = null;
      if (!live() || away || dead || rowAt === rowText()) return;
      const wait = Math.max(movedAt + SETTLE_MS, beatAt + SETTLE_GAP) - Date.now();
      if (wait > 0) settle(wait); else beat(true);
    }, ms));
  }
  const rowText = () => { const p = cleanPos(pos); return sceneKey + '|' + p.x + '|' + p.y; };
  /** 隔一阵报一次“我还在这儿”（顺便对一下服务器的钟）。Realtime 不通时报得勤一点，别人靠它看见我 */
  let beatGen = 0, movedFn = null;
  function beat(now) {
    if (dead || away) return;
    if (beatTimer) { clearTimeout(beatTimer); beatTimer = null; }
    const gen = ++beatGen;
    const run = async () => {
      beatTimer = null;
      if (me) {
        const p = cleanPos(pos);
        beatAt = Date.now(); rowAt = rowText();
        try {
          const rows = await q(T('cz_players').update({ scene: sceneKey.slice(0, 60), x: p.x, y: p.y, dir: p.dir }).eq('uid', uid).select('seen_at,town,slot'));
          const t = Date.parse(rows && rows[0] && rows[0].seen_at);
          if (Number.isFinite(t)) skew = t - Date.now();
          /* 两个镇并成一个的时候人正在玩：库里的门牌换了，页面要跟着搬过去 */
          const at = rows && rows[0]; if (me && at && at.town && Number.isInteger(at.slot) && (at.town !== me.town || at.slot !== me.slot)) { me = null; if (movedFn) movedFn(); }
        } catch (e) { rowAt = ''; /* 没写进去，下次再报 */ }
      }
      // 等回话的当口又起了新的一轮（换了地方）或者已经关了：这一轮到此为止，不然每换一次地方就多一轮，越报越勤
      if (away && !dead) signOff();
      if (dead || away || gen !== beatGen) return;
      beatTimer = unref(setTimeout(run, live() ? BEAT_MS : BEAT_SLOW_MS));
    };
    if (now) run(); else beatTimer = unref(setTimeout(run, live() ? BEAT_MS : BEAT_SLOW_MS));
  }
  /** Realtime 没通的那几个地方（自己站的、在听的都算）：读库 */
  let polling = 0;                 // 上一次什么时候开始读的（0 = 读完了）；网慢的时候别叠着读
  async function pollPeers() {
    const cs = [...places.values()].filter((c) => !c.up && Date.now() - c.openedAt >= 3500);
    if (!cs.length || (polling && Date.now() - polling < 20000)) return;
    const mine = polling = Date.now();
    try {
      const since = new Date(serverNow() - SEEN_MS).toISOString();
      const rows = (await q(T('cz_players').select('uid,name,look,x,y,dir,scene,seen_at').in('scene', cs.map((c) => c.key)).gt('seen_at', since).limit(40 * cs.length))) || [];
      const now = Date.now();
      for (const c of cs) {
        if (c.dead || c.up) continue;
        const next = new Map();
        for (const r of rows) {
          const id = String(r.uid); if (id === uid || r.scene !== c.key) continue;
          const p = cleanPos(r), old = c.folk.get(id), same = old && old.x === p.x && old.y === p.y;       // 没挪过的不算新消息：别盖过别处刚听到的
          next.set(id, { ...p, look: cleanLook(r.look), name: cleanName(r.name), said: '', early: 0, polled: true, heard: 1, seen: same ? old.seen : now, movedAt: same ? old.movedAt : now });
        }
        c.folk = next; c.gone.clear();
      }
      if (!dead) firePeers();
    } catch (e) { /* 下次再读 */ }
    if (polling === mine) polling = 0;
  }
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
    for (const c of [...places.values()]) untrackMe(c);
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
    stepIn();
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

  const keyText = (key) => String(key || '').slice(0, 60);
  const metaOf = (info) => ({ name: cleanName(info && info.name), look: cleanLook(info && info.look) });
  /** 不用听的地方排好队等着退；攒多了就先退最早的 */
  function letGo() {
    const now = Date.now();
    for (const c of places.values()) { if (c === own || wanted.includes(c.key)) c.dropAt = 0; else if (!c.dropAt) { c.dropAt = now + DROP_MS; wake(c.dropAt); } }
    const l = [...places.values()].filter((c) => c.dropAt).sort((a, b) => a.dropAt - b.dropAt);
    while (l.length > LINGER_MAX) close(l.shift());
  }
  const presence = {
    /** 传送：别的地方全退掉，进这一个。先 update(新坐标) 再 join */
    join(key, info = {}) {
      presence.leave();
      if (dead || !keyText(key)) return;
      sceneKey = keyText(key); meta = metaOf(info); lastSent = '';
      own = open(sceneKey);
      beat(true);
      if (!pollTimer && typeof setInterval === 'function') pollTimer = unref(setInterval(pollPeers, POLL_MS));
    },
    /** 走过边界：先进新的，再出旧的，中间不断。旧的那个地方接着听（过一阵没人要再退）。先 update(新坐标) 再 move */
    move(key, info = {}) {
      key = keyText(key);
      if (dead || !key) return;
      if (!own) { presence.join(key, info); return; }
      const m = metaOf(info), renamed = JSON.stringify(m) !== JSON.stringify(meta);
      meta = m;
      if (key === own.key) { if (renamed && live() && !away) trackMe(own); return; }
      if (posTimer) { clearTimeout(posTimer); posTimer = null; }
      if (helloTimer) { clearTimeout(helloTimer); helloTimer = null; }
      sceneKey = key; lastSent = '';
      own = open(key);
      letGo();
      beat(true);
      if (outTimer) clearTimeout(outTimer);
      outTimer = unref(setTimeout(stepOut, OUT_MS));
      stepIn();                                              // 本来就在听的：现在就报到；还没通的，通了再报
      firePeers();
    },
    /** 除了自己站的地方，还要听哪几个（每次给整份名单，近的在前，最多 4 个）。只听，不说我在那儿。同样的名单叫多少次都行 */
    watch(keys) {
      if (dead || !own) return;
      const l = [];
      for (const k of Array.isArray(keys) ? keys : []) { const key = keyText(k); if (key && key !== own.key && !l.includes(key) && l.length < WATCH_MAX) l.push(key); }
      if (l.length === wanted.length && l.every((k, i) => k === wanted[i] && places.has(k))) return;
      wanted = l;
      for (const k of l) open(k);
      letGo();
    },
    update(p = {}) {
      const x = pos.x, y = pos.y;
      pos = { ...pos, ...p };
      if (pos.x !== x || pos.y !== y) { movedAt = Date.now(); settle(SETTLE_MS); }
      if (!live() || away || posTimer) return;
      const wait = posGap() - (Date.now() - lastPos);
      if (wait > 0) posTimer = setTimeout(() => { posTimer = null; sendPos(false); }, wait);
      /* 晚一丁点再发：过边界时是“先 update 新坐标、紧接着 move”，马上发就会把新地方的坐标发到旧地方去，别人看见我闪到老远 */
      else if (!posSoon) { posSoon = true; Promise.resolve().then(() => { posSoon = false; sendPos(false); }); }
    },
    /** fn(Map uid → { name, look, x, y, dir, anim, emote, emoteAt, w, s, shoe, run, pet, b, at })：at = 他在哪个地方，x、y 是那个地方自己的坐标 */
    onPeers(fn) { peerSubs.add(fn); try { fn(new Map()); } catch (e) { /* 不管 */ } return () => peerSubs.delete(fn); },
    leave() {
      for (const t of [posTimer, helloTimer, outTimer, peekTimer, settleTimer, sweepTimer]) if (t) clearTimeout(t);
      posTimer = helloTimer = outTimer = peekTimer = settleTimer = sweepTimer = null;
      own = null; sceneKey = ''; wanted = [];
      for (const c of [...places.values()]) close(c);
      firePeers();   // 走了：告诉界面这里的人都不在眼前了（不然上一个地方的人影会留着）
    },
  };
  /* 站着不动也隔一阵补报一次：万一哪一条在路上丢了，别人看到的位置不会一直是错的 */
  let keepTimer = null;
  if (typeof setInterval === 'function') keepTimer = unref(setInterval(() => { if (live() && Date.now() - lastPos >= KEEP_MS - 1000) sendPos(true); }, KEEP_MS));

  function inviteLink(state) {
    let base = opts.base || '';
    if (!base) { try { base = location.origin + location.pathname; } catch (e) { base = ''; } }
    if (!base) return '';
    return base + '?from=' + encodeURIComponent(cleanName(state && state.name)) + '&u=' + uid;
  }

  return {
    kind: 'live', uid,
    /** 一个镇能住几户：那一个镇会长街，没有数（Infinity） */
    async capacity(town) { return town === HOMETOWN && (await isWide()) ? Infinity : SLOTS; },
    /** 库里我的门牌被挪了（并镇）：叫一声，重新认一遍 */
    onMoved(fn) { movedFn = fn; },
    hello, publish, members, towns, find, people, invited, home, signs, sign,
    async helpsFor() { return []; }, helpWater, takeHelps, ackHelps,
    listings, list, buy, cancel, takeSales, ackSales, openOps, ackOps, stalls, rent, tickets, ticket, gifts, give, wildTaken, wildTake,
    notes, postNote, removeNote, inviteLink, presence,
    nameOk: (name) => askName(db, name),
    xmas: liveXmas(q, db),
    chat: liveChat(q, db, { cleanName, cleanLook }),
    post: livePost(q, db, { cleanName, cleanLook }),
    mayor: liveMayor(q, db, { cleanName, cleanLook }),
    townplan: liveTownPlan(q, db, { cleanName }),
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
