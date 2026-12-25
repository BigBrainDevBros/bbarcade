/* 村长：谁在当、他贴的公告、这一周的小活动，和周末的投票。

   规矩都在数据库里（supabase/zhapiville-mayor.sql），一号一票、谁能当、什么时候能投，都由它说了算，这边只问和转告：
     cz_mayor_view()            谁是村长、公告、小活动、投票开没开
     cz_mayor_ballot()          能选谁、各有几票（谁投了谁没人看得到）
     cz_mayor_vote(p_pick)      投一票 / 改投
     cz_mayor_note(p_text)      村长贴公告（一天一条），null = 撕下来
     cz_mayor_fest(p_day, p_kind) 村长挑一天开小活动
   村长挑的那天盖在按日子算的小活动上面（rules/village.js 的 setFest），所以大家看到的、规则里算的是同一个。
   库里还没有这几个函数时 status 是 'off'：没有村长，入口也不出现，别的照常。 */
import { err } from './util.js';
import { cleanLine, lineLength } from './chat.js';
import { setFest } from '../rules/village.js';
import { dayIndex } from '../rules/time.js';
import { EVENTS } from '../data/village.js';

export const MAYOR_NOTE_MAX = 40;           // 公告最多几个字（库里也是这个数）
const EVERY_MS = 90000, OFF_MS = 175000;    // 多久自己去看一眼
const ASK_MS = 4000;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const NOT_READY = /^(PGRST202|42883|404)$/;

const MSG = {
  not_ready: '镇上还没有村长',
  closed: '投票关门了，周六再来',
  self: '不能投给自己',
  no_pick: '他现在不能选，换一个人',
  no_player: '领到钥匙才能投票',
  new: '住满三天才能投票',
  level: '升到 3 级才能投票',
  rename: '先换个名字',
  not_mayor: '现在不是你当村长',
  empty: '还没写字',
  too_long: '写不下了，最多 ' + MAYOR_NOTE_MAX + ' 个字',
  bad_words: '这句贴不出去，换个说法',
  today: '今天贴过了，明天再来',
  bad_day: '那天来不及了，换一天',
  bad_kind: '没有这种活动',
  picked: '这一周已经挑过了',
  busy: '等一下，上一件还没办完',
  offline: '没连上，再试一次',
};
const fail = (code) => err(MSG[code] ? code : 'offline', MSG[code] || MSG.offline);
export const barText = (code) => MSG[code] || '';

/** 联网的那一头（town-live.js 用）。q 跑一个查询（出错就抛），db 是登录好的客户端；clean 是洗别人名字和样子的那两个 */
export function liveMayor(q, db, clean) {
  return {
    ...clean,
    view: () => q(db.rpc('cz_mayor_view', {})),
    ballot: () => q(db.rpc('cz_mayor_ballot', {})),
    vote: (uid) => q(db.rpc('cz_mayor_vote', { p_pick: uid })),
    note: (text) => q(db.rpc('cz_mayor_note', { p_text: text })),
    fest: (day, kind) => q(db.rpc('cz_mayor_fest', { p_day: day, p_kind: kind })),
    textOk: (text) => q(db.rpc('cz_text_ok', { p_text: text })),
  };
}
const unref = (t) => { if (t && typeof t.unref === 'function') t.unref(); return t; };

/**
 * 给界面和世界用的。没有真人后台（本机试玩）时 status 一直是 'off'。
 *   status        'loading' 还没取到 | 'ok' | 'off' 库里还没有 | 'err' 没连上
 *   view()        null | { day, who: 现在管事的 { uid, name, look, town } | null, acting: 在代班, of: 代谁的班, how, votes,
 *                 note: { day, uid, text, at } | null, noted 今天贴过了, fest: { day, kind } | null,
 *                 voteFrom: 第几周起投票 | null, voting 正在投, voted 我投过了, mine 就是我 }
 *   ballot()      → { ok, open, rows: [{ uid, name, look, town, n }], mine, bar }（bar：我为什么不能投，能投是 null）
 *   vote(uid) / note(text | null) / fest(day, kind)  → { ok } 或 { ok:false, error }
 *   onChange(fn)
 */
export function createMayor({ P = {}, clock = Date.now } = {}) {
  const src = P.mayor || null, me = String(P.uid || ''), subs = new Set();
  let status = src ? 'loading' : 'off', V = null, fails = 0, entered = false, dead = false, pulling = null, pulledAt = -1e12, beat = null, busy = false, askedDay = -1;
  setFest(null);
  const fire = () => { for (const fn of Array.from(subs)) { try { fn(); } catch (e) { if (typeof console !== 'undefined') console.error('[town] 村长监听器出错', e); } } };
  const hidden = () => typeof document !== 'undefined' && !!document.hidden;
  const person = (x) => (x && typeof x === 'object' && UUID.test(String(x.uid)) ? { uid: String(x.uid), name: src.cleanName(x.name), look: src.cleanLook(x.look), town: /^T[1-9]\d{0,3}$/.test(x.town) ? x.town : '' } : null);
  const noteOf = (x) => { const text = x ? Array.from(cleanLine(x.text)).slice(0, MAYOR_NOTE_MAX).join('') : ''; return text ? { day: x.day | 0, uid: String(x.uid || ''), text, at: Number.isFinite(x.at) ? x.at : clock() } : null; };
  const festOf = (x) => (x && Number.isInteger(x.day) && Object.prototype.hasOwnProperty.call(EVENTS, x.kind) ? { day: x.day, kind: x.kind } : null);
  function take(r) {
    const of = person(r.mayor), stand = person(r.acting), who = stand || of;
    V = { day: r.day | 0, who, acting: !!stand, of, how: String(r.how || ''), votes: Math.max(0, r.votes | 0), note: noteOf(r.note), noted: !!r.noted, fest: festOf(r.fest),
      voteFrom: Number.isInteger(r.vote_from) ? r.vote_from : null, voting: !!r.voting, voted: !!r.voted, mine: !!who && who.uid === me };
    setFest(V.fest);
  }
  function pull() {
    if (!src || dead || !entered) return Promise.resolve();
    if (pulling) return pulling;
    pulledAt = Date.now(); askedDay = dayIndex(clock());
    const was = status + JSON.stringify(V);
    pulling = Promise.resolve().then(() => src.view()).then((r) => { if (dead) return; if (!r || !r.ok) throw new Error('view'); take(r); status = 'ok'; fails = 0; })
      .catch((e) => { if (dead) return; if (NOT_READY.test(String(e && e.code))) { status = 'off'; V = null; setFest(null); } else { fails++; if (status !== 'ok') status = fails > 2 ? 'err' : 'loading'; } })
      .then(() => { pulling = null; if (!dead && was !== status + JSON.stringify(V)) fire(); });
    return pulling;
  }
  /* 换日那一下早点去看：周一换人、周六开门、公告到期都在凌晨四点。大家错开几秒 */
  const due = () => { if (hidden()) return; const gap = Date.now() - pulledAt; if (gap > (status === 'off' ? OFF_MS : status === 'ok' ? EVERY_MS : 8000) || (status === 'ok' && dayIndex(clock()) !== askedDay)) pull(); };

  /** 做一件事：一次一件；库里说不行就把原因翻成一句话 */
  async function doing(fn, after) {
    if (!src) return fail('not_ready');
    if (busy) return fail('busy');
    busy = true;
    try {
      const r = await fn();
      if (r && r.error) return r;
      if (!r || !r.ok) { const code = String((r && r.code) || 'offline'); if (/^(closed|not_mayor|today|picked|bad_day)$/.test(code)) { await pulling; await pull(); } return fail(code); }
      if (V) { after(r); fire(); }
      return { ok: true };
    } catch (e) { return fail(NOT_READY.test(String(e && e.code)) ? 'not_ready' : 'offline'); } finally { busy = false; }
  }
  const check = (text) => Promise.race([
    Promise.resolve().then(() => src.textOk(text)).then((v) => (typeof v === 'boolean' ? v : null), () => null),
    new Promise((r) => unref(setTimeout(() => r(null), ASK_MS))),
  ]);

  return {
    max: MAYOR_NOTE_MAX, on: !!src, me,
    get status() { return status; },
    view: () => (status === 'ok' || V ? V : null),
    /** 这个人现在是不是村长（代班的也算） */
    is: (uid) => !!(V && V.who && V.who.uid === String(uid)),
    async ballot() {
      if (!src) return fail('not_ready');
      try {
        const r = await src.ballot();
        if (!r || !r.ok) return fail(r && r.code);
        if (!r.open) return { ok: true, open: false, rows: [], mine: null, bar: null };
        const rows = (Array.isArray(r.rows) ? r.rows.slice(0, 300) : []).map((x) => { const p = person(x); return p && { ...p, n: Math.max(0, x.n | 0) }; }).filter(Boolean);
        return { ok: true, open: true, rows, mine: UUID.test(String(r.mine)) ? String(r.mine) : null, bar: r.bar ? String(r.bar) : null };
      } catch (e) { return fail(NOT_READY.test(String(e && e.code)) ? 'not_ready' : 'offline'); }
    },
    vote(uid) {
      if (String(uid) === me) return Promise.resolve(fail('self'));
      return doing(() => src.vote(uid), () => { V = { ...V, voted: true }; });
    },
    check: (text) => { const t = cleanLine(text); return !src || !t ? Promise.resolve(true) : check(t); },
    note(text) {
      if (text === null) return doing(() => src.note(null), () => { V = { ...V, note: null, noted: true }; });
      const t = cleanLine(text);
      if (!t) return Promise.resolve(fail('empty'));
      if (lineLength(t) > MAYOR_NOTE_MAX) return Promise.resolve(fail('too_long'));
      return doing(async () => ((await check(t)) === false ? fail('bad_words') : src.note(t)), (r) => { V = { ...V, note: noteOf(r.note) || { day: V.day, uid: me, text: t, at: clock() }, noted: true }; });
    },
    fest: (day, kind) => doing(() => src.fest(day, kind), (r) => { V = { ...V, fest: festOf(r.fest) || { day, kind } }; setFest(V.fest); }),
    pull,
    onChange(fn) { subs.add(fn); return () => subs.delete(fn); },
    /** 进了镇（库里有我这一行）以后 local.js 叫一声；借住的人也叫：看得见村长，只是不能投 */
    enter() {
      if (entered || dead || !src) return;
      entered = true;
      beat = unref(setInterval(due, 15000));
      if (typeof document !== 'undefined' && document.addEventListener) document.addEventListener('visibilitychange', due);
      pull();
    },
    stop() {
      dead = true; if (beat) clearInterval(beat); beat = null; setFest(null);
      if (typeof document !== 'undefined' && document.removeEventListener) document.removeEventListener('visibilitychange', due);
    },
  };
}
