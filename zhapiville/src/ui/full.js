/* 吃饱了：吃过东西以后一阵子经验多一点（规则在 rules/core.js 的 fullView，数在 content.js 的 FOOD）。
   这里画状态卡上那只小碗：外面一圈是还剩多久，走完一圈就没了；不写字，鼠标放上去才说。
   也给背包、灶台、教学用同一套说法，免得一处一个样。 */
import { h, uiIcon, tooltip } from './core.js';
import { paintPix } from './pix.js';

export const RING = 20;                      /* 画多大（像素点） */
const INK = '#2B2228', CREAM = '#FFF4DF', REST = '#8A6B58', GOLD = '#F7C948', LIGHT = '#FFF0A8', DEEP = '#E09A2B';
/** 画一只带圈的小碗，左上角在 x、y；k = 还剩几成。从正上方顺时针数，用掉的那段变暗 */
export function paintRing(g, x, y, k) {
  const c = (RING - 1) / 2;
  for (let j = 0; j < RING; j++) for (let i = 0; i < RING; i++) {
    const dx = i - c, dy = j - c, d = Math.hypot(dx, dy); if (d > 10) continue;
    let col = CREAM;
    if (d > 9) col = INK;
    else if (d > 6.6) { const a = (Math.atan2(dx, -dy) / (Math.PI * 2) + 1) % 1; col = a <= k ? (dx + dy < -7 ? LIGHT : dx + dy > 7 ? DEEP : GOLD) : REST; }
    else if (d > 5.9) col = INK;
    g.fillStyle = col; g.fillRect(x + i, y + j, 1, 1);
  }
  paintPix(g, 'bowl', x + 5, y + 6);
}

const more = (C) => '经验多' + ({ 0.1: '一', 0.2: '两', 0.3: '三', 0.5: '五' }[C.FOOD.xp] || Math.round(C.FOOD.xp * 10)) + '成';
const long = (ms) => { const m = Math.max(1, Math.ceil(ms / 60000)); return m >= 60 ? Math.floor(m / 60) + ' 小时' + (m % 60 ? ' ' + (m % 60) + ' 分' : '') : m + ' 分钟'; };
/** 背包里那句说明 */
export function foodText(game, id) { const f = game.rules.foodOf(id); return '吃了饱 ' + long(f.ms) + '，' + more(game.content) + '。在野外还能回 ' + f.hearts + ' 颗心。'; }
/** 菜的小牌子：几颗心、饱多久 */
export function foodBadge(game, id) {
  const f = game.rules.foodOf(id), b = h('span', { class: 'tn-f-worth' }, uiIcon('heart'), h('b', { class: 'tn-num' }, f.hearts), uiIcon('pix:full'), h('b', { class: 'tn-num' }, Math.round(f.ms / 60000) + ' 分'));
  b.setAttribute('aria-label', foodText(game, id));
  return b;
}
/** 灶台顶上那句 */
export const cookText = (game) => '吃饱了' + more(game.content) + '，在野外还能回心。做好的菜在背包里。';

/** 状态卡上的小碗。饱着才露出来 */
export function createFull(game) {
  const cv = h('canvas', { width: RING, height: RING, 'aria-hidden': 'true' }), el = h('span', { class: 'tn-f-ring', role: 'img', hidden: true }, cv);
  let sig = '', wild = null;
  game.on('hp', (v) => { wild = v; });
  const view = () => { try { return game.rules.fullView(game.state, game.now()); } catch (e) { return null; } };
  const tip = () => { const f = view(); return f ? '吃饱了 · ' + more(game.content) + ' · 还有 ' + long(f.left) : ''; };
  tooltip(el, tip);
  return {
    el,
    draw() {
      const f = view(), k = f ? Math.max(1, Math.ceil(f.k * 48)) : 0;   /* 一圈分 48 小格，走一格才重画 */
      if (sig === String(k)) return; const was = sig; sig = String(k);
      el.hidden = !f; if (!f) return;
      const g = cv.getContext('2d'); g.clearRect(0, 0, RING, RING); paintRing(g, 0, 0, k / 48);
      el.setAttribute('aria-label', tip());
      if (was !== '' && Number(was) < k) { el.classList.remove('pop'); void el.offsetWidth; el.classList.add('pop'); }
    },
    /** 这会儿吃这份有没有用：掉了心，或者还没饱到顶 */
    useful() { const f = view(), C = game.content.FOOD; return !!(wild && wild.wild && wild.hp < wild.max) || !f || f.left < C.maxMs - 60000; },
    /** 吃完那一句 */
    said() { return wild && wild.wild ? '好吃！回了心，也吃饱了' : '好吃！吃饱了，' + more(game.content); },
  };
}
