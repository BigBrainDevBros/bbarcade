/* 操作号：凡是“库里动了、背包也要跟着动”的事（挂单、买、撤单、捐、租摊），一件只算一次。

   会出错的地方只有一个：库里做成了，回信在路上丢了（断网、关页面、存档被别的设备顶掉）。
   所以每件事先起一个操作号 op 再发出去，库里把结果记在 cz_ops。浏览器把结果算进背包，等云存档存成功了才去销账（ack）。
   - 回信丢了：马上按 op 查一次，做成了就照结果补算；
   - 关了页面、换了设备、存档没存成：下次进来，库里还没销账的照样补算；
   - 补算过的 op 跟背包写在同一份存档里（town.ops.v1），再看到也不会算第二遍。
   - 两台设备各玩了一阵、玩家挑了旧一点的那份接着玩（cloud-save.js 的 CZ.keep）：存档里带着 since（从哪一刻岔开的），
     那以后库里做成的事，别处销过账的也要在这份背包里算一遍，不然挂出去的东西背包里还在。past 是最近销过账的，免得算两遍。
   没联网时（town-solo.js 没有 openOps）没有丢回信这回事，直接做、直接算。

   ctx: { store, P, commit() → 云存档存成功了吗, apply(kind, res, args) → { ok } | { ok:false, error } }
        apply 必须是同步的：背包和“算过了”要落在同一份存档里。算不进去（背包放不下）就返回失败，op 留着，下次再试。 */
export const OPS_KEY = 'town.ops.v1';

export function newOp() {
  const c = typeof crypto !== 'undefined' ? crypto : null;
  if (c && typeof c.randomUUID === 'function') return c.randomUUID();
  const b = new Uint8Array(16);
  if (c && typeof c.getRandomValues === 'function') c.getRandomValues(b); else for (let i = 0; i < 16; i++) b[i] = Math.floor(Math.random() * 256);
  b[6] = (b[6] & 15) | 64; b[8] = (b[8] & 63) | 128;
  const h = Array.from(b, (x) => x.toString(16).padStart(2, '0')).join('');
  return h.slice(0, 8) + '-' + h.slice(8, 12) + '-' + h.slice(12, 16) + '-' + h.slice(16, 20) + '-' + h.slice(20);
}

export function createOps({ store, P, commit, apply, clock = Date.now }) {
  const live = typeof P.openOps === 'function';
  const kept = store.get(OPS_KEY) || {}, strs = (a) => (Array.isArray(a) ? a.filter((x) => typeof x === 'string') : []);
  let done = strs(kept.done);              // 算进背包了、库里还没销账的
  let past = strs(kept.past);              // 最近销过账的（只记前 12 位，省地方）
  let since = kept.since > 0 ? +kept.since : 0;   // 这份存档是从哪一刻岔开的（0 = 没岔开）
  const counted = new Set(done);           // 这一页算过的全部（销了账也记着：晚到的旧名单里可能还有它）
  let unsure = false;                      // 有一件没问清楚成没成：下次先对账再做新的
  let skipAll = false;                     // 清档重来：以前没销的账一律不补算
  const save = () => store.set(OPS_KEY, since ? { done, past, since } : { done, past });
  const known = (op) => counted.has(op) || past.includes(op.slice(0, 12));
  const mark = (op) => { counted.add(op); if (!done.includes(op)) { done.push(op); if (done.length > 300) done = done.slice(-300); } save(); };

  /** 算一笔进背包。算过的直接当成功 */
  function settleOne(op, kind, res, args) {
    if (known(op)) return { ok: true };
    const r = apply(kind, res, args);
    if (r && r.ok) mark(op);
    return r || { ok: false };
  }

  /** 云存档存好了 → 去库里销账 */
  async function ack() {
    if (!live || !done.length) return;
    const ops = done.slice();
    if (!(await commit())) return;
    try { await P.ackOps(ops); } catch (e) { return; }   // 没销掉：下次再销
    done = done.filter((x) => !ops.includes(x));
    past = past.concat(ops.map((x) => x.slice(0, 12))).slice(-200);
    save();
  }

  /** 和库里对一遍账：没算过的补算。连不上就抛错 */
  async function catchUp() {
    const rows = (await P.openOps(since)) || [];
    let left = 0;
    for (const r of rows) {
      if (skipAll) { mark(r.op); continue; }
      if (r.res && r.res.ok && !settleOne(r.op, r.kind, r.res, null).ok) left++;
    }
    if (since && (!left || clock() - since > 48 * 3600000)) { since = 0; save(); }
    skipAll = false;
    unsure = false;
    return rows;
  }

  /** 做一件事：kind 是 P 上的方法名（list / buy / cancel / give / rent）→ { ok, res } | { ok:false, code } | { ok:false, error } */
  async function run(kind, args) {
    if (!live) {
      let res;
      try { res = await P[kind](args); } catch (e) { return { ok: false, code: 'offline' }; }
      if (!res || !res.ok) return { ok: false, code: (res && res.code) || 'offline' };
      const r = apply(kind, res, args);
      return r.ok ? { ...r, res } : r;
    }
    if (unsure) { try { await catchUp(); } catch (e) { return { ok: false, code: 'offline' }; } }
    const op = newOp();
    let res = null;
    try { res = await P[kind](args, op); } catch (e) {
      /* 没等到回信：不知道做成了没有，马上问一次 */
      unsure = true;
      try {
        const hit = ((await P.openOps()) || []).find((x) => x.op === op);
        unsure = false;
        res = hit ? hit.res : null;
      } catch (x) { res = null; }
      if (!res) return { ok: false, code: 'offline' };
    }
    if (!res || !res.ok) return { ok: false, code: (res && res.code) || 'offline' };
    const r = settleOne(op, kind, res, args);
    ack();                                    // 不等它：存档、销账在后面慢慢做
    return r.ok ? { ...r, res } : r;
  }

  return {
    run,
    /** 隔一阵、刚进来时：对一遍账，再把存好了的销掉 */
    async settle() { if (!live) return; try { await catchUp(); } catch (e) { /* 没连上：下次再对 */ } await ack(); },
    /** 清档重来：以前做的事都不再补算 */
    reset() { skipAll = live; done = []; since = 0; save(); },
  };
}
