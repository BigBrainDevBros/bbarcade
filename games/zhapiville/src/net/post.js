/* 信箱里的字条：走到别人家门口写一句塞进去，一人一天给同一户一条。

   信都在数据库里（supabase/zhapiville-eve-mail.sql），谁写的、今天是哪天、能不能塞，都由它说了算：
     cz_post_put(p_to, p_text)      塞一条
     cz_post_list()                 我家信箱里的，加上我今天塞过哪几户
     cz_post_sent(p_to)             我今天塞给这一户的那条
     cz_post_mark(p_ids, p_toss)    看过了 / 扔了
   对方在线时怎么马上知道：借聊天那两条广播频道叫一声“这户有新字条”（chat.nudge），不另开频道；
   叫的那一声里没有内容，信一律从库里取，所以有人乱叫也只是让人多看一眼信箱。
   叫不到（实时连接断着、聊天没开）就靠每分钟去看一次。库里还没有这几个函数时 status 是 'off'，别的照常。 */
import { err } from './util.js';
import { cleanLine, lineLength } from './chat.js';

export const POST_MAX = 60;                 // 一条最多几个字（库里也是这个数）
const PULL_GAP_MS = 2500;                   // 两次去取之间至少隔多久（叫得再快也不多跑）
const SLOW_MS = 175000, FAST_MS = 55000;    // 多久自己去看一眼：叫得到我的时候 / 叫不到的时候
const ASK_MS = 4000;                        // 问一句话行不行最多等多久
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const NOT_READY = /^(PGRST202|42883|404)$/;

const MSG = {
  not_ready: '信箱还没开张',
  empty: '还没写字',
  too_long: '写不下了，最多 ' + POST_MAX + ' 个字',
  bad_words: '这句塞不进去，换个说法',
  today: '今天塞过了，明天再来',
  full: '他家信箱塞满了，等他看完再来',
  self: '这是你自己家的信箱',
  no_home: '这户现在没人住',
  rename: '先换个名字再来塞',
  busy: '还在塞',
  offline: '没连上，再试一次',
};
const fail = (code, more) => ({ ...err(MSG[code] ? code : 'offline', MSG[code] || MSG.offline), ...more });

/** 联网的那一头（town-live.js 用）。q 跑一个查询（出错就抛），db 是登录好的客户端；clean 是洗别人名字和样子的那两个 */
export function livePost(q, db, clean) {
  return {
    ...clean,
    list: () => q(db.rpc('cz_post_list', {})),
    sent: (to) => q(db.rpc('cz_post_sent', { p_to: to })),
    put: (to, text) => q(db.rpc('cz_post_put', { p_to: to, p_text: text })),
    mark: (ids, toss) => q(db.rpc('cz_post_mark', { p_ids: ids, p_toss: toss })),
    textOk: (text) => q(db.rpc('cz_text_ok', { p_text: text })),
  };
}

const unref = (t) => { if (t && typeof t.unref === 'function') t.unref(); return t; };

/**
 * 给界面用的信箱。没有真人后台（本机试玩）时 status 一直是 'off'。
 *   status              'loading' 还没取到 | 'ok' | 'off' 还没开张 | 'err' 没连上
 *   rows()              我收到的 [{ id, uid, name, look, town, text, at, seen }]，新的在前
 *   unread()            没看过的有几封
 *   sentTo(uid)         今天给这一户塞过没有（照上次取到的说）
 *   view(uid)           → { ok, note: { text, at } | null } 今天塞给这一户的那条
 *   check(text)         → true 能塞 / false 有不能写的话 / null 没问到（没问到就先放行，塞的时候库里还会再查）
 *   put(uid, town, text) → { ok, note } | { ok:false, error, note? }（今天塞过了会带上那一条）
 *   read(id) / toss(id) 看过了 / 扔了：屏幕上马上就变，库里没记成的下次再补
 *   onChange(fn)        fn(新来的那几封)
 */
export function createPost({ P = {}, chat = null, clock = Date.now } = {}) {
  const src = P.post || null, me = String(P.uid || '');
  const subs = new Set();
  let status = src ? 'loading' : 'off', list = [], sent = new Map(), day = -1, first = true, fails = 0;
  let entered = false, dead = false, pulling = false, again = false, pulledAt = -1e12, timer = null, beat = null, putting = false;
  const read = new Set(), tossed = new Set();   // 这边已经看过 / 扔了的。库里没记上的，下次取信时补一遍

  const fire = (fresh) => { for (const fn of Array.from(subs)) { try { fn(fresh || []); } catch (e) { if (typeof console !== 'undefined') console.error('[town] 信箱监听器出错', e); } } };
  const hidden = () => typeof document !== 'undefined' && !!document.hidden;
  const note = (x) => { const text = x ? Array.from(cleanLine(x.text)).slice(0, POST_MAX).join('') : ''; return text ? { text, at: Number.isFinite(x.at) ? x.at : clock() } : null; };
  function tidy(x) {
    const n = x && typeof x === 'object' && Number.isInteger(x.id) && UUID.test(String(x.uid)) ? note(x) : null;
    return n && { id: x.id, uid: String(x.uid), name: src.cleanName(x.name), look: src.cleanLook(x.look), town: /^T[1-9]\d{0,3}$/.test(x.town) ? x.town : '', text: n.text, at: n.at, seen: !!x.seen };
  }

  function mark(ids, toss) {
    if (!src || !ids.length) return;
    Promise.resolve().then(() => src.mark(ids.slice(0, 100), toss)).then(() => {}, () => {});   // 没记成不要紧：read / tossed 里还记着，下次取信时再补
  }
  function take(res) {
    const had = new Set(list.map((r) => r.id)), fresh = [], lateRead = [], lateToss = [];
    const rows = [];
    for (const x of Array.isArray(res.rows) ? res.rows.slice(0, 100) : []) {
      const r = tidy(x);
      if (!r) continue;
      if (tossed.has(r.id)) { lateToss.push(r.id); continue; }
      if (read.has(r.id) && !r.seen) { r.seen = true; lateRead.push(r.id); }
      if (!first && !had.has(r.id) && !r.seen) fresh.push(r);
      rows.push(r);
    }
    rows.sort((a, b) => b.id - a.id);
    const was = JSON.stringify([list, [...sent.keys()]]);
    list = rows;
    if (res.day !== day) { day = res.day; sent = new Map(); }        // 换日了：昨天塞过的不算
    for (const u of Array.isArray(res.sent) ? res.sent.slice(0, 500) : []) if (!sent.has(String(u))) sent.set(String(u), null);
    first = false;
    mark(lateRead, false); mark(lateToss, true);
    return { fresh, moved: was !== JSON.stringify([list, [...sent.keys()]]) };
  }
  async function pull() {
    if (!src || dead || !entered) return;
    if (pulling) { again = true; return; }
    pulling = true; pulledAt = Date.now();
    const before = status;
    let r = { fresh: [], moved: false };
    try {
      const res = await src.list();
      if (dead) return;
      if (res && res.ok) { r = take(res); status = 'ok'; fails = 0; } else throw new Error('list');
    } catch (e) {
      if (NOT_READY.test(String(e && e.code))) status = 'off'; else { fails++; if (status !== 'ok') status = fails > 2 ? 'err' : 'loading'; }
    } finally { pulling = false; }
    if (r.moved || status !== before) fire(r.fresh);
    if (again) { again = false; soon(); }
  }
  /** 有人叫了：尽快取一次，但两次之间隔一会儿 */
  function soon() {
    if (dead || timer) return;
    timer = unref(setTimeout(() => { timer = null; pull(); }, Math.max(60, PULL_GAP_MS - (Date.now() - pulledAt))));
  }
  const due = () => { if (!hidden() && Date.now() - pulledAt > (status === 'off' || (status === 'ok' && chat && chat.live) ? SLOW_MS : status === 'ok' ? FAST_MS : 8000)) pull(); };
  const offNudge = src && chat && chat.onNudge ? chat.onNudge(soon) : () => {};

  return {
    max: POST_MAX, on: !!src,
    get status() { return status; },
    rows: () => list.slice(),
    unread: () => list.reduce((n, r) => n + (r.seen ? 0 : 1), 0),
    sentTo: (uid) => sent.has(String(uid)),
    async view(uid) {
      if (!src || !UUID.test(String(uid))) return fail('not_ready');
      if (String(uid) === me) return fail('self');
      try {
        const r = await src.sent(uid);
        if (!r || !r.ok) return fail(r && r.code);
        const n = note(r.note), had = sent.has(String(uid));
        if (n) sent.set(String(uid), n); else sent.delete(String(uid));
        if (had !== !!n) fire([]);
        if (status === 'off') { status = 'loading'; pull(); }        // 刚刚开张
        return { ok: true, note: n };
      } catch (e) { return fail(NOT_READY.test(String(e && e.code)) ? 'not_ready' : 'offline'); }
    },
    check(text) {
      const t = cleanLine(text);
      if (!src || !t) return Promise.resolve(true);
      return Promise.race([
        Promise.resolve().then(() => src.textOk(t)).then((v) => (typeof v === 'boolean' ? v : null), () => null),
        new Promise((r) => unref(setTimeout(() => r(null), ASK_MS))),
      ]);
    },
    async put(uid, town, text) {
      if (!src || !UUID.test(String(uid))) return fail('not_ready');
      if (String(uid) === me) return fail('self');
      const t = cleanLine(text);
      if (!t) return fail('empty');
      if (lineLength(t) > POST_MAX) return fail('too_long');
      if (putting) return fail('busy');
      putting = true;
      try {
        if ((await this.check(t)) === false) return fail('bad_words');
        const r = await src.put(uid, t);
        if (!r || !r.ok) {
          const code = String((r && r.code) || 'offline'), n = code === 'today' ? note(r) : null;
          if (n) {
            sent.set(String(uid), n); fire([]);
            if (n.text === t) return { ok: true, note: n };          // 上一次其实塞进去了，只是回话丢了
          }
          return fail(code, n ? { note: n } : {});
        }
        const n = note(r) || { text: t, at: clock() };
        sent.set(String(uid), n);
        if (chat && chat.nudge) chat.nudge(town, String(uid));
        fire([]);
        return { ok: true, note: n };
      } catch (e) { return fail(NOT_READY.test(String(e && e.code)) ? 'not_ready' : 'offline'); } finally { putting = false; }
    },
    read(id) { const r = list.find((x) => x.id === id); if (!r || r.seen) return; r.seen = true; read.add(id); mark([id], false); fire([]); },
    toss(id) { if (!list.some((x) => x.id === id)) return; list = list.filter((x) => x.id !== id); tossed.add(id); mark([id], true); fire([]); },
    pull,
    onChange(fn) { subs.add(fn); return () => subs.delete(fn); },
    /** 进了镇（库里有我这一行）以后 local.js 叫一声；叫几遍都一样 */
    enter() {
      if (entered || dead || !src) return;
      entered = true;
      beat = unref(setInterval(due, 15000));
      if (typeof document !== 'undefined' && document.addEventListener) document.addEventListener('visibilitychange', due);
      pull();
    },
    stop() {
      dead = true; offNudge();
      if (timer) clearTimeout(timer); if (beat) clearInterval(beat); timer = beat = null;
      if (typeof document !== 'undefined' && document.removeEventListener) document.removeEventListener('visibilitychange', due);
    },
  };
}
