/* 自家信箱上的动静：有上一个住户的信还没看，信箱侧面竖起小红旗，头顶冒一个小信封。
   哪封没看由规则算（rules/story.js 的 storyView）。图在 assets/story.png，没取到就什么也不画。
   自己家在画面附近就画（人在镇外的路上也看得见），位置现算，不存。 */
import { Z, zOf } from '../engine/gfx.js';
import { createNear, dxOf, dyOf } from './near.js';

export function createLetters(ctx) {
  const { game, art, time } = ctx, around = createNear(ctx);
  const ok = art.has('flag_0') && art.has('bubble');
  let old = true, on = false, boxOf = null, boxSlot = -1, box = null;   /* 信箱在那张地图里的哪儿：找过一次就记着 */
  game.on('state', () => { old = true; });
  /** 有没有没看的信：存档变了才重算 */
  function unread() {
    if (old && game.state) { old = false; try { on = !!game.rules.storyView(game.state).unread; } catch (e) { on = false; } }
    return on;
  }
  function mailbox(map, slot) {
    if (map !== boxOf || slot !== boxSlot) { boxOf = map; boxSlot = slot; box = map.spots.find((s) => s.kind === 'mailbox' && s.slot === slot) || null; }
    return box;
  }
  return {
    unread,
    draw(dyn) {
      if (!ok || !unread()) return;
      const h = around.home(); if (!h) return; const m = mailbox(h.region.map, h.plot.slot); if (!m) return;
      const t = time(), a = art.anim('flag'), x = Math.round(m.x + dxOf(h.region)), y = Math.round(m.y + dyOf(h.region));
      dyn.add(art.frame(a.frames[Math.floor(t * (a.fps || 4)) % a.frames.length]), x + 5, y - 9, zOf(y + 1));
      const s = t % 1.6, hop = s < 0.5 ? Math.round(Math.sin((s / 0.5) * Math.PI) * 4) : 0;
      dyn.add(art.frame('bubble'), x, y - 21 - hop, Z.fx);
    },
    shift() {},
  };
}
