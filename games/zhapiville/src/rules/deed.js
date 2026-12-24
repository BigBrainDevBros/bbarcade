/* 做完新手教学才分到房子（门牌）。
   为什么：有人注册了号、站一下就走，却白占着一户（一个镇只有十户）。所以新号先“借住”：
   地、萝卜、窝里的蛋都在，进度照样进自己的存档，只是库里还没有他那一行（不占门牌）；
   开场四步做完才真的分到一户。种下的、挖到的、摆好的全在存档里，跟门牌没关系，所以分到以后一样不少。

   存档里多一格 lodge（没有这一格 = 早就有房子了，老玩家一律是这样）：
     { did: ['plant', 'water'], by: 邀请人的 uid 或 null, at: 库里确认过“这个号还没有门牌”的时刻，0 = 还没问到 }
   纯函数：不碰网络，不读时间。去库里分门牌在 net/town-live.js 和 net/local.js。 */
import { petView } from './pet.js';

/** 拿钥匙要做的四步，就是开场教的那四步（guide/lessons.js 的 CORE），一分半钟 */
export const KEY_STEPS = ['harvest', 'sell', 'egg', 'farm'];
const DID = ['plant', 'water'];

/** 一点没玩过的号。有一点进度的（经验、做过的事、手艺）一律当成老玩家，绝不拦 */
export function isNewcomer(st) {
  if (!st || typeof st !== 'object' || st.xp > 0 || (st.crafts || []).length) return false;
  return !Object.values(st.stats || {}).some((n) => n > 0);
}
export const newLodge = () => ({ did: [], by: null, at: 0 });
/** 读档：形状不对的修好；没有就没有 */
export function goodLodge(l) {
  if (!l || typeof l !== 'object' || Array.isArray(l)) return null;
  return {
    did: DID.filter((k) => Array.isArray(l.did) && l.did.includes(k)),
    by: typeof l.by === 'string' && l.by ? l.by.slice(0, 64) : null,
    at: Number.isFinite(l.at) && l.at > 0 ? l.at : 0,
  };
}
/** 正在借住（问过库里，确实还没有门牌）。断网没问到的不算：绝不能让有房子的人看见“你还没有房子” */
export const lodging = (st) => !!(st && st.lodge && st.lodge.at > 0);

/** 每个动作以后：记下种过、浇过（种在湿地里的，不用浇也算） */
export function trackLodgeMut(st, ev, now) {
  const l = st.lodge; if (!l || !Array.isArray(l.did)) return;
  const add = (k) => { if (!l.did.includes(k)) l.did.push(k); };
  for (const e of ev) {
    if (e.type === 'water') add('water');
    if (e.type !== 'plant') continue;
    add('plant');
    const c = st.plot && st.plot.cells && st.plot.cells[e.x + ',' + e.y];
    if (c && c.wetUntil > now) add('water');
  }
}

const TEST = {
  harvest: (st) => (st.stats || {}).harvested > 0,
  sell: (st) => (st.stats || {}).sold > 0,
  egg: (st, now) => { const p = petView(st, now); return p.i > 0 || p.own.length > 0 || !!p.egg && p.egg.warm > 0; },
  farm: (st) => { const d = (st.lodge && st.lodge.did) || [], t = st.trial; return DID.every((k) => d.includes(k)) || !!(t && (t.done || []).includes('farm')) || (st.stats || {}).harvested > 10; },
};
/** 还差几步：{ steps: [{ id, ok }], left, ready }；早就有房子的 → null */
export function keyView(st, now) {
  if (!st || !st.lodge) return null;
  const steps = KEY_STEPS.map((id) => ({ id, ok: !!TEST[id](st, now) })), left = steps.filter((s) => !s.ok).length;
  return { steps, left, ready: left === 0 };
}
