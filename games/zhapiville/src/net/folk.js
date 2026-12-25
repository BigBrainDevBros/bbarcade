/* 我和每个玩家之间发生过的事：一人一行，记在 town.social.v1 的 folk 里（跟着存档上云）。
     { 账号号: { a: TA 帮我浇过几格, b: 我帮 TA 浇过几格, at: 最近一次是什么时候 } }
   只记真的发生过的；只增不减，没有“好久不来就掉下去”这回事。不给铜板，也不影响任何规则。
   以前的存档没有这一栏：从空的开始记。旧网页不认识它，会原样留着。 */
const MAX = 200;                                   /* 最多记这么多人，满了先忘最久没来往的 */
const UID = /^[\w-]{1,64}$/;
const n0 = (v) => (Number.isSafeInteger(v) && v > 0 ? Math.min(v, 1e6) : 0);

export function goodFolk(v) {
  const out = {};
  if (!v || typeof v !== 'object' || Array.isArray(v)) return out;
  for (const [uid, r] of Object.entries(v)) {
    if (!UID.test(uid) || uid === '__proto__' || !r || typeof r !== 'object') continue;
    const a = n0(r.a), b = n0(r.b); if (a || b) out[uid] = { a, b, at: Number.isFinite(r.at) && r.at > 0 ? r.at : 0 };
  }
  return out;
}
/** 记一笔。k：'a' TA 帮了我，'b' 我帮了 TA */
export function folkAdd(folk, uid, k, n, at) {
  if (typeof uid !== 'string' || !UID.test(uid) || uid === '__proto__' || !(n0(n) > 0) || (k !== 'a' && k !== 'b')) return false;
  const r = Object.prototype.hasOwnProperty.call(folk, uid) ? folk[uid] : (folk[uid] = { a: 0, b: 0, at: 0 });
  r[k] = n0(r[k] + n); r.at = Math.max(r.at, at || 0);
  const all = Object.keys(folk);
  if (all.length > MAX) for (const id of all.filter((x) => x !== uid).sort((x, y) => folk[x].at - folk[y].at).slice(0, all.length - MAX)) delete folk[id];
  return true;
}
/** 只读：{ a, b, at }，没来往过就都是 0 */
export const folkOf = (folk, uid) => (Object.prototype.hasOwnProperty.call(folk, uid) ? { ...folk[uid] } : { a: 0, b: 0, at: 0 });
