/* 聊天：两个频道，全球（all）和村庄（town，自己这一镇）。只有登录了的真人；没人说话就是空的。

   话都存在数据库里（supabase/zhapiville-chat.sql）：
     cz_chat_send(p_room, p_text)  发一句。名字、住哪一镇、屏蔽词、多快能再发，都由它说了算
     cz_chat_list(p_after)         取第 p_after 号以后的话
   怎么知道有人说话了：发完的人在实时频道里“叮”一声（只有编号，没有内容），别人听见了再去库里取。
   所以有人在频道里假装别人说话是没用的：屏幕上的每一句都是从库里取来的。
   实时连接断着的时候隔几秒去看一眼，慢一点，但还是收得到。 */
import { err } from './util.js';

export const CHAT_MAX = 60;                 // 一句最多几个字（库里也是这个数）
const KEEP = 100;                           // 每个频道在本机最多留几句
const GAP_MS = 1500;                        // 两句之间至少隔多久
const PULL_GAP_MS = 1000;                   // 两次去取之间至少隔多久（叮得再快也不多跑）
const LIVE_MS = 45000, NEAR_MS = 5000, FAR_MS = 20000, OFF_MS = 120000;   // 多久去看一眼：连着 / 断着而且正看着聊天框 / 断着没在看 / 库里还没有这个功能
const REWIRE_MS = 60000;                    // 实时连接断了多久还没自己接回来，就重新接一次
const LS_KEY = 'zv.chat';                   // 看到第几句了、不看谁说话：只记在这台设备上
const ROOMS = ['all', 'town'];
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const NOT_READY = /^(PGRST202|42883|404)$/;

const MSG = {
  empty: '还没写字',
  too_long: '太长了，最多 ' + CHAT_MAX + ' 个字',
  too_fast: '说得太快了，歇一下',
  same: '这句刚说过',
  bad_words: '这句发不出去，换个说法',
  rename: '先换个名字再来聊天',
  busy: '上一句还在路上',
  offline: '没连上，再按一次回车',
  not_ready: '聊天马上就开，过一会儿再来',
};
const say = (code) => MSG[code] || MSG.offline;

/** 写给别人看的一句话：控制字符、看不见的字、叠上去的音标去掉，网址换成“…”，同一个字连着最多 6 个。和库里洗的是一个意思 */
export function cleanLine(text) {
  if (typeof text !== 'string') return '';
  const s = text.slice(0, 400)
    .replace(/[\u200b-\u200f\u202a-\u202e\u2060-\u206f\ufeff\u00ad]/g, '')
    .replace(/[\u0300-\u036f\u0483-\u0489\u1ab0-\u1aff\u1dc0-\u1dff\u20d0-\u20ff\ufe20-\ufe2f]/g, '')
    .replace(/[\u0000-\u001f\u007f-\u00a0\u2028\u2029\u2800\u3000\u3164\uffa0]/g, ' ')
    .replace(/(?:https?:\/\/|www\.)\S+|\b[a-z0-9-]{2,}\.(?:com|net|org|cn|io|me|xyz|top|cc|tv|gg|app|link|site|info|co)\b(?:\/\S*)?/gi, '…')
    .replace(/(.)\1{6,}/gu, '$1$1$1$1$1$1')
    .replace(/ {2,}/g, ' ');
  return s.trim();
}
export const lineLength = (s) => Array.from(s).length;

/** 联网的那一头（town-live.js 用）。q 跑一个查询（出错就抛），db 是登录好的客户端 */
export function liveChat(q, db, clean) {
  return {
    ...clean,   // cleanName、cleanLook：别人的名字和样子读进来先洗
    list: (after) => q(db.rpc('cz_chat_list', { p_after: after })),
    send: (room, text) => q(db.rpc('cz_chat_send', { p_room: room, p_text: text })),
    /** 听铃：onPing(编号) 有人说话了；onLive(true/false) 实时连接通没通 */
    listen(town, onPing, onLive, onMail) {
      const chans = {}, up = {};
      let closed = false;
      const tell = () => { if (!closed) onLive(ROOMS.every((r) => up[r])); };
      if (db.channel) for (const r of ROOMS) {
        try {
          const ch = db.channel('cz-chat:' + (r === 'all' ? 'all' : town), { config: { broadcast: { self: false } } });
          ch.on('broadcast', { event: 'ding' }, (m) => { if (!closed) onPing(m && m.payload ? Number(m.payload.i) : NaN); });
          if (onMail) ch.on('broadcast', { event: 'mail' }, (m) => { if (!closed && m && m.payload) onMail(m.payload.u); });   // 信箱（net/post.js）借这条线叫一声，不另开频道
          ch.subscribe((s) => {
            if (s === 'SUBSCRIBED') up[r] = true; else if (s === 'CHANNEL_ERROR' || s === 'TIMED_OUT' || s === 'CLOSED') up[r] = false; else return;
            tell();
          });
          chans[r] = ch;
        } catch (e) { /* 这一路听不了：靠隔几秒看一眼 */ }
      }
      return {
        ding(room, id) { if (chans[room] && up[room]) { try { Promise.resolve(chans[room].send({ type: 'broadcast', event: 'ding', payload: { i: id } })).then(() => {}, () => {}); } catch (e) { /* 不管 */ } } },
        /** 告诉这户人“你有新字条”：同一镇的走镇里那条（听的人少），别的镇走全球那条 */
        mail(to, uid) { const c = to === town && up.town ? chans.town : up.all ? chans.all : null; if (c) { try { Promise.resolve(c.send({ type: 'broadcast', event: 'mail', payload: { u: uid } })).then(() => {}, () => {}); } catch (e) { /* 对方过一会儿自己也会去取 */ } } },
        /** 等真的退出来了再接新的：同一个名字的频道没退干净就再要一次，拿到的还是旧的那个 */
        close() { closed = true; return Promise.all(ROOMS.map((r) => { try { return chans[r] ? Promise.resolve(db.removeChannel(chans[r])).then(() => {}, () => {}) : null; } catch (e) { return null; } })); },
      };
    },
  };
}

const unref = (t) => { if (t && typeof t.unref === 'function') t.unref(); return t; };
function deviceStore() { try { return typeof localStorage !== 'undefined' ? localStorage : null; } catch (e) { return null; } }

/**
 * 给界面用的聊天。没有真人后台（本机试玩）时 on 是 false，界面整个不出来。
 *   status            'loading' 还没取到 | 'ok' | 'off' 库里还没有这个功能 | 'err' 一直没连上
 *   rows(room)        [{ id, uid, me, name, look, town, text, at }]，旧的在前；不看的人说的不在里面
 *   unread(room?)     还没看的有几句（不给频道就是两边加起来）
 *   watch(room|null)  现在正看着哪个频道：看着的随到随算看过
 *   send(room, text)  → { ok:true } | { ok:false, error:{code,msg}, wait? }
 *   waitMs()          还要等多久才能再说一句
 *   mute(uid, name) / unmute(uid) / muted()
 *   onChange(fn)      fn(新来的话，每句多带一个 room；没有新话就是空的)
 */
export function createChat({ P, getState, ls = deviceStore() }) {
  const src = P.chat || null;
  const me = String(P.uid || '');
  const book = { all: [], town: [] };
  const subs = new Set(), mailSubs = new Set();
  let status = 'loading', top = 0, first = true, town = '', wire = null, live = false, watching = null, wiring = 0, wiredAt = 0;
  let wanted = false, entered = false, started = false, dead = false, timer = null, pulling = false, again = false, pulledAt = -1e12, fails = 0;
  let sending = false, nextAt = 0, lost = null;

  /* ---------- 这台设备上记的 ---------- */
  let mark = { all: -1, town: -1 }, mutes = new Map();   // -1 = 这台设备还没看过：头一次取到的旧话都算看过
  try {
    const j = JSON.parse((ls && ls.getItem(LS_KEY)) || 'null');
    if (j && j.u === me) {
      for (const r of ROOMS) if (Number.isInteger(j[r]) && j[r] >= 0) mark[r] = j[r];
      for (const [k, v] of Object.entries(j.mute || {})) if (UUID.test(k)) mutes.set(k, String(v).slice(0, 16));
    }
  } catch (e) { /* 坏了就当没记 */ }
  function keep() { try { if (ls) ls.setItem(LS_KEY, JSON.stringify({ u: me, all: mark.all, town: mark.town, mute: Object.fromEntries(mutes) })); } catch (e) { /* 隐私模式 */ } }

  const fire = (fresh) => { for (const fn of Array.from(subs)) { try { fn(fresh || []); } catch (e) { if (typeof console !== 'undefined') console.error('[town] 聊天监听器出错', e); } } };
  const seen = (r) => !mutes.has(r.uid);
  const unread = (room) => (room ? book[room].reduce((n, r) => n + (r.id > mark[room] && !r.me && seen(r) ? 1 : 0), 0) : unread('all') + unread('town'));
  function readNow() {
    if (!watching || hidden()) return;
    const l = book[watching], last = l.length ? l[l.length - 1].id : 0;
    if (last > mark[watching]) { mark[watching] = last; keep(); }
  }

  /* ---------- 收 ---------- */
  function tidy(x) {
    if (!x || typeof x !== 'object' || !ROOMS.includes(x.room) || !Number.isInteger(x.id) || !UUID.test(String(x.uid))) return null;
    const text = cleanLine(x.text);
    if (!text) return null;
    return { room: x.room, id: x.id, uid: String(x.uid), me: String(x.uid) === me, name: src.cleanName(x.name), look: src.cleanLook(x.look), town: /^T[1-9]\d{0,3}$/.test(x.town) ? x.town : 'T1', text: Array.from(text).slice(0, CHAT_MAX).join(''), at: Number.isFinite(x.at) ? x.at : 0 };
  }
  function put(row) {
    const { room, ...r } = row, l = book[room];
    const i = l.findIndex((o) => o.id === r.id);
    // 名字和样子以最新的为准：换了名字、换了衣服，旧话也跟着换
    for (const k of ROOMS) for (const o of book[k]) if (o.uid === r.uid) { o.name = r.name; o.look = r.look; o.town = r.town; }
    if (i >= 0) { l[i] = r; return false; }
    l.push(r); l.sort((a, b) => a.id - b.id);
    if (l.length > KEEP) l.splice(0, l.length - KEEP);
    return true;
  }
  let changed = false;                       // 这一次取回来的东西让本子变了没有（自己在别处说的、搬家后的旧话也算）
  function take(res) {
    let moved = false;
    if (typeof res.town === 'string' && res.town !== town) {
      if (town) { changed = true; book.town = []; mark.town = -1; top = 0; first = true; again = moved = true; }   // 搬家了：换成新镇的话，从头再取一次
      town = res.town;
      rewire();
    } else if (wire && !live && Date.now() - wiredAt > REWIRE_MS) rewire();   // 断了一阵自己没接回来：重新接一次

    if (moved) return [];
    const fresh = [];
    for (const x of Array.isArray(res.rows) ? res.rows.slice(0, 200) : []) {
      const r = tidy(x);
      if (!r) continue;
      if (r.id > top) top = r.id;
      if (!put(r)) continue;
      changed = true;
      if (!first && !r.me && seen(r)) fresh.push(r);
    }
    if (first) {
      first = false;
      for (const r of ROOMS) { const l = book[r], last = l.length ? l[l.length - 1].id : 0; if (mark[r] < 0 || (last && mark[r] > last)) mark[r] = last; }
      keep();
    }
    return fresh;
  }
  async function rewire() {
    const n = ++wiring, old = wire, on = (up) => { if (n !== wiring || up === live) return; live = up; wiredAt = Date.now(); if (up) soon(0); else plan(); };
    wire = null; live = false; wiredAt = Date.now();
    if (old) await Promise.race([old.close(), new Promise((r) => unref(setTimeout(r, 3000)))]);
    if (!dead && n === wiring) wire = src.listen(town, ding, on, (uid) => { if (uid === me) for (const fn of mailSubs) fn(); });
  }
  const hidden = () => typeof document !== 'undefined' && !!document.hidden;
  async function pull() {
    if (dead) return;
    if (pulling) { again = true; return; }
    pulling = true; pulledAt = Date.now();
    let fresh = [];
    const before = status;
    changed = false;
    try {
      const res = await src.list(top);
      if (dead) return;
      if (res && res.ok) { fresh = take(res); status = 'ok'; fails = 0; } else { fails++; if (status !== 'ok') status = fails > 2 ? 'err' : 'loading'; }
    } catch (e) {
      if (NOT_READY.test(String(e && e.code))) status = 'off'; else { fails++; if (status !== 'ok') status = fails > 2 ? 'err' : 'loading'; }
    }
    pulling = false;
    readNow();
    if (changed || status !== before) fire(fresh);
    if (again) { again = false; soon(PULL_GAP_MS); } else plan();
  }
  /** 排下一次 */
  let dueAt = 0;
  function at(ms) { if (timer) clearTimeout(timer); dueAt = Date.now() + ms; timer = unref(setTimeout(() => { timer = null; pull(); }, ms)); }
  function plan() {
    if (dead || !started || pulling) return;
    if (hidden()) { if (timer) clearTimeout(timer); timer = null; return; }   // 切到别的页面：先不看，回来马上看
    at(status === 'off' ? OFF_MS : status !== 'ok' ? Math.min(60000, 3000 * Math.pow(2, Math.min(5, fails))) : live ? LIVE_MS : watching ? NEAR_MS : FAR_MS);
  }
  /** 快点去取一次（但两次之间至少隔一秒） */
  function soon(ms) {
    if (dead || !started) return;
    if (pulling) { again = true; return; }
    const wait = Math.max(ms, PULL_GAP_MS - (Date.now() - pulledAt), 0);
    if (!timer || dueAt > Date.now() + wait) at(wait);
  }
  function ding(id) { if (hidden() || (Number.isInteger(id) && id <= top)) return; soon(40 + Math.floor(Math.random() * 200)); }   // 错开一点，别一屋子人同一刻一起去取
  const onVis = () => { if (!hidden()) { readNow(); soon(0); } };

  /* ---------- 发 ---------- */
  async function send(room, text) {
    const bad = (code, more) => ({ ...err(code, say(code)), ...more });
    if (!src || !ROOMS.includes(room)) return bad('not_ready');
    const t = cleanLine(text);
    if (!t) return bad('empty');
    if (lineLength(t) > CHAT_MAX) return bad('too_long');
    if (sending) return bad('busy');
    const left = nextAt - Date.now();
    if (left > 0) return bad('too_fast', { wait: left });
    sending = true;
    let r;
    try { r = await src.send(room, t); } catch (e) {
      sending = false;
      if (NOT_READY.test(String(e && e.code))) return bad('not_ready');
      lost = { room, t, at: Date.now() };   // 也可能写进去了、只是回话丢了
      return bad('offline');
    }
    sending = false;
    if (!r || !r.ok) {
      const code = String((r && r.code) || 'offline');
      if (code === 'same' && lost && lost.room === room && lost.t === t && Date.now() - lost.at < 30000) { lost = null; soon(0); return { ok: true }; }   // 上次其实发出去了
      if (code === 'too_fast') { const w = Math.max(300, Math.min(20000, Number(r.wait) || GAP_MS)); nextAt = Date.now() + w; return bad(code, { wait: w }); }
      return bad(code);
    }
    lost = null; nextAt = Date.now() + GAP_MS;
    const st = getState() || {};
    const row = tidy({ room, id: r.id, uid: me, name: st.name, look: st.look, town: st.town, text: r.text, at: r.at });
    if (row) { put(row); readNow(); fire([]); }
    if (wire) wire.ding(room, r.id);
    soon(300);   // 顺便把同时别人说的也取回来（编号比我小的可能还没看到，所以 top 只跟着取来的走）
    return { ok: true };
  }

  function go() {
    if (!wanted || !entered || started || dead) return;
    started = true;
    if (typeof document !== 'undefined' && document.addEventListener) document.addEventListener('visibilitychange', onVis);
    soon(0);
  }
  const none = () => {};
  if (!src) return { on: false, status: 'off', town: '', max: CHAT_MAX, rows: () => [], unread: () => 0, watch: none, send, nudge: none, onNudge: () => none, live: false, waitMs: () => 0, mute: none, unmute: none, muted: () => [], onChange: () => none, enter: none, begin: none, stop: none };
  return {
    on: true, max: CHAT_MAX,
    get status() { return status; },
    get town() { return town; },
    get live() { return live; },
    /** 信箱用：叫某一镇的某一户去看信箱；有人叫我的时候告诉我 */
    nudge(to, uid) { if (wire && wire.mail) wire.mail(to, uid); },
    onNudge(fn) { mailSubs.add(fn); return () => mailSubs.delete(fn); },
    rows: (room) => (book[room] || []).filter(seen),
    unread,
    watch(room) { const was = watching; watching = ROOMS.includes(room) ? room : null; readNow(); if (watching && !was && !live) soon(0); },
    send,
    waitMs: () => Math.max(0, nextAt - Date.now()),
    mute(uid, name) { if (!UUID.test(String(uid)) || uid === me) return; mutes.set(String(uid), String(name || '邻居').slice(0, 16)); while (mutes.size > 100) mutes.delete(mutes.keys().next().value); keep(); fire([]); },
    unmute(uid) { if (mutes.delete(String(uid))) { keep(); fire([]); } },
    muted: () => Array.from(mutes, ([uid, name]) => ({ uid, name })),
    onChange(fn) { subs.add(fn); return () => subs.delete(fn); },
    /** 开始收话要两头都好了：进了镇（库里有我这一行，local.js 叫 enter）、界面上真有聊天框（ui/chat.js 叫 begin）。叫几遍都一样 */
    enter() { entered = true; go(); },
    begin() { wanted = true; go(); },
    stop() {
      dead = true; wiring++;
      if (timer) clearTimeout(timer); timer = null;
      if (wire) wire.close(); wire = null;
      if (typeof document !== 'undefined' && document.removeEventListener) document.removeEventListener('visibilitychange', onVis);
    },
  };
}
