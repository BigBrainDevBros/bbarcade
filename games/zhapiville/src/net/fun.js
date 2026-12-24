/* 敲钟玩一局（联网这一半）：全镇一个广播频道 'cz-fun:<镇>'，只传三种小纸条，不碰数据库，也没有谁当主机。
     ring { id, g 玩法, s 开始的服务器时间, left 还有几毫秒开始, seed, by 谁敲的 }   敲钟；有人问的时候别人也替他再说一遍
     me   { id, c: [第几颗, 什么时候捡的, …], n 打了几下, a 第一下是什么时候, d 1=它倒了 }   “我自己”到现在为止的全部成绩
     who  {}                                                                      刚进来：现在有局吗
   每张纸条带 u = 自己的账号号。me 每次都报全部，丢一张、晚来的、中途断线的，下一张就补齐了。

   大家怎么对得上：
   - 差不多同时敲了两下：开始得早的那一局算数，一样早就比 id，所有人各自比，结果一样。已经开始了的局不换。
   - 一颗星几个人同时捡：捡得早的算，一样早就比账号号。
   - 没有总分这种纸条：别人的分是照他捡的、打的现算的。所以谁也没法替别人加分，写了多余的也没人看。
   只有这个镇的人敲得响这个镇的钟（Luffy 定的）：来串门的敲不了、也不替别人把“敲钟”再说一遍；收到的人还要查一查敲的人是不是住这儿，
   别的镇的人（没刷新的老网页会这样）敲的不理。来串门的可以一起玩。这个频道不过数据库，拦得住老网页和手滑，拦不住存心改程序的。
   别人写来的东西一律不信：认不得的形状、不可能的时间、发得太勤的都不理。名字和样子不看纸条，去库里查（P.people）。
   实时连接断着、或者根本没联网：这一局照样在自己这儿玩完；接上了再把成绩补报出去。 */
import { PARTY } from '../data/content.js';
import { STAR, BOSS, bossMax, starPlan, partyScore } from '../rules/party.js';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const TOWN_RE = /^T[1-9][0-9]{0,3}$/;
const ID_RE = /^[a-z0-9]{8,16}$/;
const SEND_MS = 260;          // 一个人两张纸条之间至少隔多久（每秒最多 4 张）
const SEND_EACH_MS = 45;      // 人多了每多一个人再慢一点
const TIE_MS = 3000;          // 星星被人捡了以后，这么久以内还能被“其实更早”的人拿回去
const SETTLE_MS = 1300;       // 打完等一等路上的纸条，再算名次
const RING_AGAIN_MS = 15000;  // 同一个人多久能敲一次
const REWIRE_MS = 45000;
const MANY = 60;              // 一局最多认多少人

const int = (v, lo, hi) => (Number.isInteger(v) && v >= lo && v <= hi ? v : null);
const unref = (t) => { if (t && typeof t.unref === 'function') t.unref(); return t; };

/** 联网的那一头（town-live.js 用）：开一个镇的频道。onMsg(纸条)、onLive(通没通) */
export function funWire(db) {
  return (town, onMsg, onLive) => {
    if (!db || !db.channel) return null;
    let ch = null, closed = false;
    try {
      ch = db.channel('cz-fun:' + town, { config: { broadcast: { self: false } } });
      ch.on('broadcast', { event: 'fun' }, (m) => { if (!closed) onMsg(m && m.payload); });
      ch.subscribe((s) => { if (closed) return; if (s === 'SUBSCRIBED') onLive(true); else if (s === 'CHANNEL_ERROR' || s === 'TIMED_OUT' || s === 'CLOSED') onLive(false); });
    } catch (e) { return null; }
    return {
      send(p) { try { Promise.resolve(ch.send({ type: 'broadcast', event: 'fun', payload: p })).then(() => {}, () => {}); } catch (e) { /* 不管 */ } },
      close() { closed = true; try { return Promise.resolve(db.removeChannel(ch)).then(() => {}, () => {}); } catch (e) { return Promise.resolve(); } },
    };
  };
}

/**
 * keep：{ get(), set(字) }，这一局记在哪儿（这个标签页自己的，关了就没）。玩到一半刷新了、奖还没领就刷新了，回来接着算；没有就不记
 * P：{ fun: funWire(db) | 没有, people(uids), skew() 服务器时间 - 本机时间 }
 * 给 world/party.js 用的：
 *   join(town)     在哪个镇（重复叫没关系）
 *   tick()         每帧叫一次
 *   view()         { phase: 'none'|'lead'|'run'|'settle'|'after', id, game, seed, by, t 开局以来的毫秒（倒数时是负的）, ms, end, late }
 *   waitMs()       还要等多久才能敲（0 = 现在就行）         ring(game) → true / false（在别的镇敲不响）
 *   claim(i)       我捡到了第 i 颗 → true / false            star(i) → 谁拿着 | null
 *   hit()          我打中了一下 → true / false               boss() → { hp, max, dead, deadAt }
 *   people()       [{ uid, me, n, place }]，多的在前          who(uid) → { name, look }
 *   result()       结完账的那一局：{ id, game, rows, won, me } | null
 *   prize()        该领的奖（一局只给一次）：{ game, score, players, place } | null
 *   on(fn)         fn({ type:'ring'|'swap'|'take'|'lost'|'hit'|'dead'|'end'|'names', … })
 */
export function createFun({ P, getState, clock = Date.now, rand = Math.random, keep = null }) {
  const subs = new Set(), dir = new Map(), vetting = new Set(), want = new Set(), quota = new Map(), rang = new Map(), done = [];
  let R = null, town = '', town0 = false, wire = null, live = false, wiring = 0, wiredAt = 0, dead = false;
  let last = null, owed = [], flood = { n: 0, at: 0 };
  let out = new Set(), sentAt = -1e9, timer = null, replyAt = 0, meAt = 0, whoAt = -1e9, nagAt = -1e9, fixes = 0, askAt = 0, asking = false;

  const me = () => String((getState() || {}).uid || '');
  /* 我是不是来串门的。存档里没写住哪儿的（测试、很老的存档）不拦 */
  const guest = () => { const t = String((getState() || {}).town || ''); return !!t && !!town && t !== town; };
  const skew = () => { try { const k = P && P.skew ? P.skew() : 0; return Number.isFinite(k) ? k : 0; } catch (e) { return 0; } };
  const fire = (e) => { for (const fn of [...subs]) { try { fn(e); } catch (err) { if (typeof console !== 'undefined') console.warn('[party] 监听器出错', err && err.message); } } };

  /* ---------- 一局 ---------- */
  function make(o) {
    return { ...o, ms: PARTY.games[o.game].ms, plan: o.game === 'star' ? starPlan(o.seed) : null, folk: new Map(), mine: { c: new Map(), n: 0, a: null }, took: new Map(), deadAt: null, closed: false, met: false };
  }
  const T = (r = R) => clock() - r.at;
  const endOf = (r) => (r.deadAt != null ? r.deadAt : r.ms);
  function phaseOf(r) {
    if (!r) return 'none';
    const t = T(r), e = endOf(r);
    return t < 0 ? 'lead' : t < e ? 'run' : t < e + SETTLE_MS ? 'settle' : t < e + PARTY.gapMs ? 'after' : 'none';
  }
  const playing = () => { const p = phaseOf(R); return p === 'lead' || p === 'run'; };
  const before = (a, b) => a.s < b.s || (a.s === b.s && a.id < b.id);
  const all = function* (r) { if (r.mine.c.size || r.mine.n) yield [me(), r.mine]; yield* r.folk; };

  /** 第 i 颗星是谁的：捡得最早的；一样早就看账号号 */
  function holder(r, i) {
    let u = null, best = 0;
    for (const [uid, f] of all(r)) { const t = f.c.get(i); if (t !== undefined && (u === null || t < best || (t === best && uid < u))) { u = uid; best = t; } }
    return u;
  }
  /** 谁拿着哪颗变了没有；变了就说一声 */
  function recount(r, list) {
    for (const i of list) {
      const u = holder(r, i), old = r.took.get(i);
      if ((old ? old.u : null) === u) continue;
      if (u) r.took.set(i, { u, seen: old ? old.seen : clock() }); else r.took.delete(i);
      if (r !== R) continue;
      if (old && old.u === me()) fire({ type: 'lost', i, uid: u });
      else if (u) fire({ type: 'take', i, uid: u, me: u === me() });
    }
  }
  function countOf(r, f, uid) {
    if (r.game === 'slime') return f.n;
    let n = 0; for (const i of f.c.keys()) if (holder(r, i) === uid) n += r.plan[i].big ? STAR.big : 1;
    return n;
  }
  function table(r) {
    const rows = [...all(r)].map(([uid, f]) => ({ uid, me: uid === me(), n: countOf(r, f, uid) })).filter((x) => x.n > 0).sort((a, b) => b.n - a.n || (a.uid < b.uid ? -1 : 1));
    rows.forEach((x, i) => { x.place = i && rows[i - 1].n === x.n ? rows[i - 1].place : i + 1; });
    return rows;
  }
  function bossOf(r) {
    let sum = 0, folk = 0;
    for (const [, f] of all(r)) { sum += f.n; if (f.n && f.a !== null && f.a <= BOSS.joinMs) folk++; }
    const max = bossMax(folk || 1);
    return { max, sum, hp: Math.max(0, max - sum), dead: r.deadAt != null, deadAt: r.deadAt };
  }
  function checkBoss(r, said) {
    if (r.game !== 'slime' || r.deadAt != null || T(r) < 0 || T(r) >= r.ms) return;
    const b = bossOf(r);
    if (b.hp > 0 && !(said && b.sum >= b.max * 0.6)) return;
    r.deadAt = Math.max(0, T(r));
    if (r === R) fire({ type: 'dead' });
  }
  /** 一局结账：名次定下来，轮到我领奖就记着 */
  function close(r) {
    if (!r || r.closed) return;
    r.closed = true; done.push(r.id); if (done.length > 20) done.shift();
    const rows = table(r), mine = rows.find((x) => x.me), won = r.game !== 'slime' || r.deadAt != null;
    /* stale：完了好一阵才回来看（页面一直在后台、刷新了一下）：奖照领，领奖台就别再弹了 */
    last = { id: r.id, game: r.game, rows, won, me: mine || null, stale: T(r) > endOf(r) + PARTY.gapMs };
    if (mine) owed.push({ id: r.id, game: r.game, score: partyScore(r.game, mine.n, won && r.game === 'slime'), players: Math.min(50, rows.length), place: Math.min(50, mine.place) });
    if (owed.length > 3) owed.shift();
    if (!mine) jot(true);
    fire({ type: 'end', result: last });
  }
  function start(o, how) {
    const old = R;
    if (old && !old.closed && (T(old) >= 0)) close(old);
    if (old && how === 'swap') done.push(old.id);
    R = make(o); fixes = 0; meAt = 0; replyAt = 0; last = null; jot();
    fire({ type: how, id: R.id, game: R.game, by: R.by });
  }

  /* ---------- 刷新了也接得上 ---------- */
  function jot(over) {
    if (!keep) return;
    try { keep.set(!over && R ? JSON.stringify({ u: me(), town, id: R.id, game: R.game, s: R.s, seed: R.seed, by: R.by, at: R.at, dead: R.deadAt, c: [...R.mine.c].flat(), n: R.mine.n, a: R.mine.a }) : ''); } catch (e) { /* 记不下就算了 */ }
  }
  /** 上一回这一局还没完、或者奖还没领：接回来 */
  function resume() {
    let v = null; try { v = keep ? JSON.parse(keep.get() || 'null') : null; } catch (e) { v = null; }
    if (!v || typeof v !== 'object' || v.u !== me() || v.town !== town || !Object.prototype.hasOwnProperty.call(PARTY.games, v.game) || !ID_RE.test(String(v.id)) || !Number.isFinite(v.at) || int(v.seed, 0, 4294967295) === null) return;
    const r = make({ id: v.id, game: v.game, s: v.s, seed: v.seed, by: String(v.by || ''), at: v.at, late: true }), t = T(r);
    if (t < -PARTY.leadMs - 1000 || t > r.ms + PARTY.gapMs) return jot(true);
    if (Array.isArray(v.c)) for (let k = 0; k + 1 < v.c.length; k += 2) if (r.plan && r.plan[v.c[k]] && Number.isInteger(v.c[k + 1])) r.mine.c.set(v.c[k], v.c[k + 1]);
    if (int(v.n, 0, 999) !== null) r.mine.n = v.n; if (Number.isInteger(v.a)) r.mine.a = v.a;
    if (Number.isFinite(v.dead)) r.deadAt = v.dead;
    R = r; for (const i of r.mine.c.keys()) r.took.set(i, { u: me(), seen: clock() });
  }

  /* ---------- 发 ---------- */
  function post(k) { out.add(k); pump(); }
  function payload(k) {
    const u = me();
    if (k === 'who') return { k, u };
    if (!R || (k === 'ring' && guest())) return null;
    if (k === 'ring') return { k, u, id: R.id, g: R.game, s: R.s, left: Math.round(R.at - clock()), seed: R.seed, by: R.by };
    const p = { k: 'me', u, id: R.id };
    if (R.game === 'star') { p.c = []; for (const [i, t] of R.mine.c) p.c.push(i, t); } else { p.n = R.mine.n; p.a = R.mine.a; if (R.deadAt != null) p.d = 1; }
    return p;
  }
  const gap = () => SEND_MS + (R ? Math.min(20, R.folk.size) * SEND_EACH_MS : 0);
  function pump() {
    if (dead || !out.size) return;
    if (!wire || !live || !UUID.test(me())) { out.clear(); return; }      // 断着：不攒，接上时会从头报一遍
    const wait = sentAt + gap() - clock();
    if (wait > 0) { if (!timer) timer = unref(setTimeout(() => { timer = null; pump(); }, Math.min(2000, wait + 5))); return; }
    const k = ['ring', 'me', 'who'].find((x) => out.has(x)); out.delete(k);
    const p = payload(k);
    if (p) { sentAt = clock(); wire.send(p); }
    if (out.size && !timer) timer = unref(setTimeout(() => { timer = null; pump(); }, gap() + 5));
  }

  /* ---------- 收 ---------- */
  function allowed(u) {
    const now = clock();
    if (now - flood.at > 1000 || now < flood.at) flood = { n: 0, at: now };
    if (++flood.n > 150) return false;
    let q = quota.get(u);
    if (!q) { if (quota.size > 200) quota.clear(); q = { n: 10, at: now }; quota.set(u, q); }
    q.n = Math.min(10, q.n + Math.max(0, now - q.at) * 0.006); q.at = now;
    if (q.n < 1) return false;
    q.n--; return true;
  }
  function onMsg(m) {
    if (dead || !m || typeof m !== 'object' || Array.isArray(m) || typeof m.u !== 'string' || !UUID.test(m.u)) return;
    tick();
    if (m.u === me()) {     // 有人拿我的号说话（或者我另开了一页）：把我真正的成绩再报一遍，别没完没了
      if (m.k === 'me' && R && m.id === R.id && fixes < 5 && !R.closed) { fixes++; meAt = clock() + 600; }
      return;
    }
    if (!allowed(m.u)) return;
    if (m.k === 'ring') onRing(m); else if (m.k === 'me') onMe(m); else if (m.k === 'who') onWho();
  }
  function onWho() {
    if (!R || !playing()) return;
    if (!replyAt) replyAt = clock() + 60 + rand() * 450;                  // 大家错开一点；有人先说了就不说了
    if (!meAt && (R.mine.c.size || R.mine.n)) meAt = clock() + 60 + rand() * 900;
  }
  /** 敲的人住哪个镇：查过的先用着；没查过就去库里查，查好了再当这张纸条刚到。查不到、查不成的不拦 */
  function vet(m) {
    const d = dir.get(m.by); if (d && clock() - d.at < 120000) return !d.town || d.town === town;
    if (!P || !P.people || m.by === me()) return true;
    if (vetting.has(m.by)) return false; vetting.add(m.by);
    const t0 = clock(), at = town;
    const ask1 = Promise.resolve().then(() => P.people([m.by])).catch(() => null), slow = new Promise((r) => unref(setTimeout(r, 2500)));     // 网慢：不等了，先当真
    Promise.race([ask1, slow]).then((rows) => {
      vetting.delete(m.by); if (dead || town !== at) return;
      const r = Array.isArray(rows) ? rows.find((x) => x && x.uid === m.by) : null;
      if (Array.isArray(rows)) learn(m.by, r);
      if (!r || !r.town || r.town === town) onRing({ ...m, left: Math.round(m.left - (clock() - t0)) }, true);
    });
    return false;
  }
  function onRing(m, sure) {
    const g = m.g, now = clock();
    if (typeof g !== 'string' || !Object.prototype.hasOwnProperty.call(PARTY.games, g) || typeof m.id !== 'string' || !ID_RE.test(m.id) || typeof m.by !== 'string' || !UUID.test(m.by)) return;
    const seed = int(m.seed, 0, 4294967295), left = int(m.left, -PARTY.games[g].ms, PARTY.leadMs + 3000);
    if (seed === null || left === null || !Number.isSafeInteger(m.s) || m.s <= 0) return;
    if (R && m.id === R.id) { replyAt = 0; R.met = true; return; }
    if (done.includes(m.id) || !(sure || vet(m))) return;
    /* 两边的钟都对过服务器、又和“还有几毫秒”说得上，就按服务器的时间（不受路上耽搁）；说不上就按还有几毫秒 */
    const a = now + left, b = m.s - skew(), N = { id: m.id, game: g, s: m.s, seed, by: m.by, at: Math.abs(a - b) <= TIE_MS ? b : a };
    const ph = phaseOf(R);
    if (ph === 'lead') { if (!before(N, R)) return nag(); }
    else if (ph === 'run' || ph === 'settle') { if (R.met || R.mine.c.size || R.mine.n || !before(N, R)) { if (left > 0) nag(); return; } }   // 自己这局没人也没玩：跟着大家走
    else if (R && ph === 'after' && N.at - PARTY.leadMs < R.at + endOf(R) + PARTY.gapMs - 8000) return;                                       // 上一局刚完，不能连着敲
    if (m.by !== me()) {
      const t = rang.get(m.by); if (t !== undefined && now - t.at < RING_AGAIN_MS && t.id !== m.id) return;
      if (rang.size > 100) rang.clear(); rang.set(m.by, { at: now, id: m.id });
    }
    start({ ...N, late: left < 0 }, ph === 'lead' ? 'swap' : 'ring');
    R.met = true;
  }
  function nag() { if (clock() - nagAt < 2500) return; nagAt = clock(); post('ring'); }
  function onMe(m) {
    const r = R;
    if (!r || m.id !== r.id || r.closed) return;
    const t = T(r); if (t < -500) return;
    let f = r.folk.get(m.u);
    if (!f) { if (r.folk.size >= MANY) return; f = { c: new Map(), n: 0, a: null }; }
    if (r.game === 'star') {
      if (!Array.isArray(m.c) || m.c.length % 2 || m.c.length > STAR.n * 2) return;
      const got = [], next = new Map();
      for (let k = 0; k < m.c.length; k += 2) {
        const i = int(m.c[k], 0, STAR.n - 1), at = int(m.c[k + 1], 0, r.ms + 500);
        if (i === null || at === null) return;                            // 形状不对：整张不要
        const p = r.plan[i];
        if (at < p.at || at > p.end + 400 || at > t + 4000) continue;     // 还没落地、早没了、来自以后的，不算
        got.push([i, at]);
      }
      got.sort((x, y) => x[1] - y[1]);
      let prev = -1e9;
      for (const [i, at] of got) {
        if (next.has(i) || at - prev < STAR.gapMs - 20) continue;         // 一口气捡一堆：只算第一颗
        const had = f.c.get(i), who = r.took.get(i);
        if (had === undefined && who && who.u !== m.u && (clock() - who.seen > TIE_MS || at < t - TIE_MS - 1000)) continue;   // 早就是别人的了，不能事后抢
        next.set(i, had === undefined ? at : had); prev = at;
      }
      const touched = new Set([...f.c.keys(), ...next.keys()]);
      f.c = next; r.folk.set(m.u, f); r.met = true;
      recount(r, touched);
    } else {
      const n = int(m.n, 0, 999), a = int(m.a, 0, r.ms);
      if (n === null || (n > 0 && a === null)) return;
      const cap = Math.max(0, Math.floor((Math.min(t, r.ms) + 2500 - (a || 0)) / BOSS.hitMs) + 1), old = f.n;
      if (n && a > t + 4000) return;
      f.n = Math.min(n, cap); if (f.a === null && n) f.a = a;
      r.folk.set(m.u, f); r.met = true;
      if (f.n > old) fire({ type: 'hit', uid: m.u, n: f.n - old });
      checkBoss(r, m.d === 1);
    }
  }

  /* ---------- 我自己做的 ---------- */
  function ring(game) {
    tick();
    if (dead || guest() || !Object.prototype.hasOwnProperty.call(PARTY.games, game) || waitMs() > 0) return false;
    let id = ''; while (id.length < 12) id += Math.floor(rand() * 36).toString(36);
    const at = clock() + PARTY.leadMs;
    start({ id, game, s: Math.round(at + skew()), seed: Math.floor(rand() * 4294967296) >>> 0, by: me(), at, late: false }, 'ring');
    post('ring');
    return true;
  }
  function waitMs() { const p = phaseOf(R); return p === 'none' ? 0 : Math.max(1, Math.round(R.at + endOf(R) + PARTY.gapMs - clock())); }
  let pickedAt = -1e9;
  function claim(i) {
    if (!R || R.game !== 'star' || phaseOf(R) !== 'run' || int(i, 0, STAR.n - 1) === null || done.includes(R.id)) return false;
    const p = R.plan[i], t = Math.round(T());
    if (t < p.at || t > p.end || R.took.has(i) || R.mine.c.has(i) || clock() - pickedAt < STAR.gapMs) return false;
    pickedAt = clock(); R.mine.c.set(i, t);
    recount(R, [i]); post('me'); jot();
    return true;
  }
  let hitAt = -1e9;
  function hit() {
    if (!R || R.game !== 'slime' || phaseOf(R) !== 'run' || clock() - hitAt < BOSS.hitMs - 20) return false;
    hitAt = clock(); if (R.mine.a === null) R.mine.a = Math.round(T());
    R.mine.n++; fire({ type: 'hit', uid: me(), me: true, n: 1 });
    checkBoss(R); post('me'); jot();
    return true;
  }

  /* ---------- 每帧 ---------- */
  function tick() {
    if (dead) return;
    const now = clock();
    if (R && !R.closed) {
      const ph = phaseOf(R), over = T() - endOf(R);
      if (replyAt && now >= replyAt) { replyAt = 0; if (playing()) post('ring'); }
      if (meAt && now >= meAt) { meAt = 0; post('me'); }
      if (over >= 0 && !R.lastWord) { R.lastWord = true; if (R.mine.c.size || R.mine.n) meAt = now + 150 + rand() * 350; }   // 完了再报一遍全部，路上丢过的就补上了
      if (ph === 'after' || ph === 'none') close(R);
    }
    if (out.size) pump();
    if (wire && !live && now - wiredAt > REWIRE_MS) rewire();
    if (want.size && !asking && now >= askAt) ask();
  }

  /* ---------- 名字和样子 ---------- */
  function who(uid) {
    if (uid === me()) { const s = getState() || {}; return { name: s.name || '我', look: s.look || null }; }
    const d = dir.get(uid);
    if ((!d || clock() - d.at > 120000) && UUID.test(String(uid))) want.add(uid);
    return d || { name: '邻居', look: null };
  }
  const learn = (id, r) => dir.set(id, { name: (r && r.name) || '邻居', look: (r && r.look) || null, town: (r && r.town) || '', at: clock() });
  async function ask() {
    const ids = [...want].slice(0, 50); want.clear(); asking = true;
    let rows = null;
    try { rows = P && P.people ? await P.people(ids) : []; } catch (e) { rows = null; }
    asking = false; askAt = clock() + (rows ? 1000 : 6000);
    if (dead) return;
    if (!rows) { for (const id of ids) want.add(id); return; }
    if (dir.size > 300) dir.clear();
    const got = new Map(rows.map((r) => [r.uid, r]));
    for (const id of ids) learn(id, got.get(id));
    fire({ type: 'names' });
  }

  /* ---------- 频道 ---------- */
  async function rewire() {
    const n = ++wiring, old = wire;
    wire = null; live = false; wiredAt = clock();
    if (old) await Promise.race([old.close(), new Promise((r) => unref(setTimeout(r, 2500)))]);
    if (dead || n !== wiring || !P || typeof P.fun !== 'function' || !TOWN_RE.test(town)) return;
    let w = null, up = null;                       // up：还没拿到 wire 就先通了
    const on = (v) => {
      if (n !== wiring) return;
      if (!w) { up = v; return; }
      if (v === live) return;
      live = v; wiredAt = clock();
      if (!v) return;
      if (playing()) { post('ring'); if (R.mine.c.size || R.mine.n) post('me'); }
      if (clock() - whoAt > 1500) { whoAt = clock(); post('who'); }
    };
    try { w = P.fun(town, (m) => { if (n === wiring) { try { onMsg(m); } catch (e) { /* 坏纸条 */ } } }, on); } catch (e) { w = null; }
    wire = w; if (up !== null && w) on(up);
  }
  function join(t) {
    t = String(t || ''); if (dead || t === town) return;
    town = t;
    if (R && !R.closed && T() >= 0) close(R);      // 换了一个镇：玩到哪儿算到哪儿
    const first = !town0; town0 = true; R = null; out.clear(); replyAt = meAt = 0;
    if (first) resume();
    rewire();
  }

  return {
    get live() { return live; }, get town() { return town; }, get pending() { return owed.length; },
    join, tick, ring, waitMs, claim, hit, who,
    view() { if (!R) return { phase: 'none', t: 0 }; return { phase: phaseOf(R), id: R.id, game: R.game, seed: R.seed, by: R.by, t: T(), ms: R.ms, end: endOf(R), late: R.late }; },
    plan: () => (R ? R.plan : null),
    star(i) { const o = R && R.took.get(i); return o ? o.u : null; },
    boss: () => (R && R.game === 'slime' ? bossOf(R) : null),
    people: () => (R ? table(R) : []),
    result: () => last,
    prize: () => { const o = owed.shift(); return o ? { id: o.id, game: o.game, score: o.score, players: o.players, place: o.place } : null; },
    /** 领到手了：这一局不用再记着 */
    paid(id) { if (R && R.id === id) jot(true); },
    /** 没领成（太快了、出错了）：放回去等会儿再领 */
    unprize(o) { if (o && owed.length < 3) owed.unshift(o); },
    on(fn) { subs.add(fn); return () => subs.delete(fn); },
    stop() { dead = true; wiring++; if (timer) clearTimeout(timer); timer = null; if (wire) wire.close(); wire = null; subs.clear(); },
  };
}
