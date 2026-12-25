/* 村长在地图上的样子：身上斜挎一条绶带，头顶飘一枚小金章，家门口插一面旗。代班的那几天也一样。
   谁是村长由 net/mayor.js 说；认账号不认名字。图在 assets/mayor.png，镇上有村长才去取，没取到就什么也不画。
   绶带每个发型、每个动作一张，照着人物图里上衣的像素画的（tools/zv-mayor-art/build.py），直接叠在人上面就行。 */
import { loadAtlas, Z, zOf } from '../engine/gfx.js';
import { createNear, dxOf, dyOf } from './near.js';
import { plotOf } from './homekey.js';

export function createMayorArt(ctx) {
  const { game, art, gfx, time, myUid } = ctx, around = createNear(ctx);
  const net = () => (game.backend && game.backend.mayor) || null;
  let asked = false, ok = false;
  function load() {
    asked = true;
    loadAtlas(new URL('../../assets/', import.meta.url).href, 'mayor').then((a) => { if (a.missing) return; art.atlases.push(a); art.byName.mayor = a; ok = true; });
  }
  const who = () => { const m = net(), v = m && m.view(); return (v && v.who) || null; };
  const is = (uid) => { const w = who(); return !!(ok && w && uid != null && w.uid === String(uid)); };
  const at = (name, fps, t) => { const a = art.anim(name); return a ? art.frame(a.frames[Math.floor(t * (a.fps || fps)) % a.frames.length]) : art.frame(name + '_0'); };
  return {
    is,
    /** 画完一个人以后叫一声。f 是刚画的那一帧（骑着车是 null），lift 是人被抬高了多少，tall 是帽子高出来多少，name 是头顶有没有名字 */
    wear(dyn, uid, a, f, dir, lift, tall, name) {
      if (!is(uid)) return;
      if (f && f.key) { const s = 'my_s' + (((a.look && a.look.hairStyle) | 0)) + '/' + f.key; if (art.has(s)) dyn.add(art.frame(s), a.x, a.y, zOf(a.y) + 0.0001, { flipX: dir === 'left' }); }
      if (a.emote) return;                                 // 冒表情的时候让一让
      const up = name ? Math.ceil(19 / Math.max(1, gfx.view.css || 3)) : 0, bob = Math.round(Math.sin(time() * 2.4));
      dyn.add(at('my_medal', 7, time()), a.x, a.y - 31 - tall - lift - up + bob, Z.fx);
    },
    draw(dyn) {
      const w = who(); if (!w) return;
      if (!asked) load();
      if (!ok) return;
      for (const t of around.towns()) {
        if (!t.region) continue;
        let slot = -1;
        if (w.uid === String(myUid())) { if (t.mine) slot = game.state.slot; } else if (t.bySlot) for (const m of t.bySlot.values()) if (m && String(m.uid) === w.uid) { slot = m.slot; break; }
        const p = slot >= 0 && plotOf(t.region.map, slot); if (!p) continue;
        const x = Math.round(p.door.x + dxOf(t.region)) + 21, y = Math.round(p.door.y + dyOf(t.region)) - 2;          // 立在门右边的墙角，自行车后头
        dyn.add(at('my_flag', 5, time()), x, y, zOf(y));
      }
    },
  };
}
