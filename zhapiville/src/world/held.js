/* 拿在手上的剑：出了城门，人手里就一直拿着最好的那把（没剑是木棍），挥的时候看得见剑在动。
   图在 assets/held.png（tools/zhapiville-held-art.py 画的）：每一档 16 个角度，0 朝右、4 朝下、8 朝左、12 朝上，锚点在握把上。
   人物的手在每一帧的哪儿，所有发型、帽子都一样（同一个身子），所以记一张表就够：HAND[帧名] = 右手那 2×2 个像素的左上角（从脚底算）。
   剑画在手后面还是身子前面看朝向；画在前面时，再把手那几个像素从人物自己的图上盖回去，看着就是攥在手里，什么肤色都对。
   朝左 = 朝右整个左右翻过来。 */
import { zOf } from '../engine/gfx.js';

export const SWING_SHOW = 0.28;          /* 挥一下，剑在外面留多久（秒）：弧光 0.2 秒，剩下是收势 */
const ARC = 0.2;
const TIERS = ['stick', 'wood', 'copper', 'iron', 'gold', 'axe', 'pick'];      /* 砍树的斧头、敲石头的镐也这么拿（图在 tools.png） */
/* 报给别的玩家用的号码：0 没拿，1 木棍 … 5 金剑，6 斧头，7 镐（没刷新的旧网页不认识 6、7，就当空着手） */
export const tierNo = (t) => TIERS.indexOf(t) + 1;
export const tierOf = (n) => (Number.isInteger(n) && n > 0 && TIERS[n - 1]) || null;

const HAND = {
  idle_down_0: [-6, -8], idle_down_1: [-6, -8], idle_down_2: [-6, -8], idle_down_3: [-6, -8],
  walk_down_0: [-6, -10], walk_down_1: [-6, -8], walk_down_2: [-6, -8], walk_down_3: [-6, -8],
  use_down_0: [-10, -18], use_down_1: [-6, -6], use_down_2: [-6, -7],
  idle_up_0: [4, -8], idle_up_1: [4, -8], walk_up_0: [4, -8], walk_up_1: [4, -8], walk_up_2: [4, -10], walk_up_3: [4, -8],
  use_up_0: [8, -18], use_up_1: [4, -8], use_up_2: [4, -9],
  idle_side_0: [-1, -8], idle_side_1: [-1, -8], walk_side_0: [-3, -8], walk_side_1: [-1, -9], walk_side_2: [1, -8], walk_side_3: [-1, -9],
  use_side_1: [4, -8], use_side_2: [1, -8], hold_side_0: [4, -11],
};
/* 平时怎么拿：正面剑尖朝左上，侧面朝前微微抬着，背面朝右上 */
const CARRY = { down: 10, side: 15, up: 14 };
/* 挥的三步：[人用哪一帧, 剑朝哪个角度]。先举起来，再劈下去，最后收住 */
const SWING = {
  down: [['use_down_0', 11], ['use_down_1', 6], ['use_down_1', 3]],
  side: [['hold_side_0', 13], ['use_side_1', 0], ['use_side_1', 3]],
  up: [['use_up_2', 0], ['use_up_0', 14], ['use_up_0', 12]],
};
/* 斧头、镐砍在东西上就停住，不像剑那样一路扫下去 */
const STUCK = { down: 5, side: 1, up: 13 };
const sideOf = (dir) => (dir === 'left' || dir === 'right' ? 'side' : dir === 'up' ? 'up' : 'down');
const phase = (t) => (t < 0.05 ? 0 : t < 0.12 ? 1 : 2);

export function createHeld(art) {
  /* 这个人现在该画哪一帧、剑在哪儿、朝哪边。不拿剑（城里、钓鱼时、图没加载出来）时是 null */
  function pose(a, tier, swing) {
    if (!tier || !a.sheet || a.anim === 'hold') return null;
    if (swing && swing.t >= ARC && a.moving) swing = null;          /* 收势的时候已经走起来了：不摆姿势了 */
    const t = swing ? swing.tier : tier, s = sideOf(swing ? swing.dir : a.dir);
    if (!art.has('held_' + t + '_0')) return null;
    let frame = a.frame(), angle = CARRY[s], k = -1;
    if (swing) k = phase(swing.t);
    else if (frame && frame.key === 'use_' + s + '_0') k = 0;        /* 采东西也是抡起来、落下去 */
    else if (frame && frame.key === 'use_' + s + '_1') k = 1;
    if (k >= 0) { const [name, g] = SWING[s][k]; const f = a.sheet.frames[name]; if (f) { frame = f; angle = k === 2 && (t === 'axe' || t === 'pick') ? STUCK[s] : g; } }
    const hand = frame && HAND[frame.key];
    if (!hand) return null;
    return { frame, tier: t, angle, hand, side: s, front: s === 'side' || (s === 'down' && k > 0), dir: swing ? swing.dir : a.dir, arc: swing && swing.t < ARC ? k : -1 };
  }
  function draw(dyn, a, h) {
    const flip = h.dir === 'left', m = flip ? -1 : 1, [hx, hy] = h.hand, z = zOf(a.y);
    const top = h.front && h.arc >= 0 ? zOf(a.y + 10) : z;            /* 挥的时候剑压在弧光上面，别被光糊住 */
    const b = h.tier === 'axe' && h.side !== 'side' ? 'b' : '';       /* 斧头只有一边有刃：正面、背面是反着抡的 */
    dyn.add(art.frame('held_' + h.tier + b + '_' + h.angle), a.x + m * hx + (h.side === 'down' ? 1 : 0), a.y + hy + 1, top + (h.front ? 0.0002 : -0.0002), { flipX: flip });
    if (h.front) { const f = h.frame; dyn.add({ atlas: f.atlas, x: f.x + f.ax + hx, y: f.y + f.ay + hy, w: 2, h: 2, ax: -hx, ay: -hy }, a.x, a.y, top + 0.0003, { flipX: flip }); }
    /* 弧光：从拿剑的那只手起，扫到前面。朝上挥时在人后面，抬高一点，不然全让脑袋挡住了 */
    if (h.arc >= 0) {
      const f = 'slash_' + h.tier + '_' + (h.side === 'side' ? 'right' : h.side) + '_' + h.arc;
      if (art.has(f)) dyn.add(art.frame(f), Math.round(a.x), Math.round(a.y - (h.side === 'up' ? 18 : 11)), h.side === 'up' ? z - 0.0004 : zOf(a.y + 10), { flipX: h.side === 'side' ? flip : true });
    }
  }
  return { pose, draw, shift() {} };       /* 剑跟着人画，不记位置 */
}
