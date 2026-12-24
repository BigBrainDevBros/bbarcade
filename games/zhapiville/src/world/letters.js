/* 自家信箱上的动静：有上一个住户的信还没看，信箱侧面竖起小红旗，头顶冒一个小信封。
   哪封没看由规则算（rules/story.js 的 storyView）。图在 assets/story.png，没取到就什么也不画。
   自己家在画面附近就画（人在镇外的路上也看得见），位置现算，不存。

   邻居塞的字条是另一套：小蓝旗升起来、泡泡里是贴爱心邮票的信封（图在 assets/post.png，信在 net/post.js）。
   看完旗子落下去。两种都有的时候轮着亮。我今天塞过字条的那几户，他们的信箱也竖着小蓝旗：一眼看得出哪家塞过了。 */
import { Z, zOf } from '../engine/gfx.js';
import { createNear, dxOf, dyOf } from './near.js';

export function createLetters(ctx) {
  const { game, art, time } = ctx, around = createNear(ctx);
  const ok = art.has('flag_0') && art.has('bubble');
  const okPost = art.has('pw_f0') && art.has('pw_bubble'), lifts = new Map(), RISE = 0.36;   /* lifts：哪一户 → 旗子升到几成（0 到 1），升降都慢慢来 */
  let last = 0, old = true, on = false, boxOf = null, boxSlot = -1, box = null;   /* 信箱在那张地图里的哪儿：找过一次就记着 */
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
  const post = () => (game.backend && game.backend.post) || null;
  /** 有没有邻居塞的、还没看的 */
  const notes = () => { const p = post(); return p ? p.unread() : 0; };
  const hopOf = (t) => { const s = t % 1.6; return s < 0.5 ? Math.round(Math.sin((s / 0.5) * Math.PI) * 4) : 0; };
  /** 小蓝旗：up 是这一刻该不该竖着，升降走几格 */
  function blue(dyn, key, up, x, y, t, dt) {
    const was = lifts.get(key) || 0; if (!up && !was) return;
    const k = Math.max(0, Math.min(1, was + (up ? dt : -dt) / RISE)); if (k) lifts.set(key, k); else { lifts.delete(key); return; }
    const a = art.anim('post_flag'), f = k < 0.4 ? 'pw_r0' : k < 0.8 ? 'pw_r1' : a.frames[Math.floor(t * (a.fps || 4)) % a.frames.length];
    dyn.add(art.frame(f), x + 5, y - 9, zOf(y + 1));
  }
  function drawNotes(dyn, red) {
    const p = post(); if (!okPost || !p) return;
    const t = time(), dt = Math.max(0, Math.min(0.1, t - last)); last = t;
    const n = p.unread(), turn = red ? Math.floor(t / 3.2) % 2 === 1 : true, h = around.home(), m = h && mailbox(h.region.map, h.plot.slot);
    if (m) {
      const x = Math.round(m.x + dxOf(h.region)), y = Math.round(m.y + dyOf(h.region));
      blue(dyn, 'me', n > 0 && turn, x, y, t, dt);
      if (n > 0 && turn) dyn.add(art.frame('pw_bubble'), x, y - 21 - hopOf(t), Z.fx);
    }
    for (const b of around.towns()) {
      if (!b.region || !b.bySlot) continue;
      for (const [slot, who] of b.bySlot) {
        if (!who || !(p.sentTo(who.uid) || lifts.has(who.uid))) continue;
        const s = b.region.map.spots.find((q) => q.kind === 'mailbox' && q.slot === slot); if (!s) continue;
        blue(dyn, who.uid, p.sentTo(who.uid), Math.round(s.x + dxOf(b.region)), Math.round(s.y + dyOf(b.region)), t, dt);
      }
    }
  }
  return {
    unread, notes,
    draw(dyn) {
      drawNotes(dyn, ok && unread());
      if (!ok || !unread() || (okPost && notes() && Math.floor(time() / 3.2) % 2 === 1)) return;
      const h = around.home(); if (!h) return; const m = mailbox(h.region.map, h.plot.slot); if (!m) return;
      const t = time(), a = art.anim('flag'), x = Math.round(m.x + dxOf(h.region)), y = Math.round(m.y + dyOf(h.region));
      dyn.add(art.frame(a.frames[Math.floor(t * (a.fps || 4)) % a.frames.length]), x + 5, y - 9, zOf(y + 1));
      const s = t % 1.6, hop = s < 0.5 ? Math.round(Math.sin((s / 0.5) * Math.PI) * 4) : 0;
      dyn.add(art.frame('bubble'), x, y - 21 - hop, Z.fx);
    },
    shift() {},
  };
}
