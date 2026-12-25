/* 还没拿到钥匙的新人：自己那间房子的门上挂一把小锁，隔一会儿闪一下。
   锁的图在 assets/keys.png，只有新人才用得着，所以到用的时候才取；没取到就不画，门照样进不去。 */
import { loadAtlas, zOf } from '../engine/gfx.js';
import { createNear, dxOf, dyOf } from './near.js';

export function createDeed(ctx) {
  const { game, art, time } = ctx, around = createNear(ctx);
  let asked = false, ok = false;
  function load() {
    asked = true;
    loadAtlas(new URL('../../assets/', import.meta.url).href, 'keys').then((a) => { if (a.missing) return; art.atlases.push(a); art.byName.keys = a; ok = true; });
  }
  return {
    draw(dyn) {
      const s = game.state; if (!s || !s.lodge || !game.rules.lodging(s)) return;
      if (!asked) load();
      if (!ok) return;
      const h = around.home(); if (!h) return;
      const d = h.plot.door, x = Math.round(d.x + dxOf(h.region)), y = Math.round(d.y + dyOf(h.region)), t = time() % 2.8;
      dyn.add(art.frame('lock_s'), x, y - 6, zOf(y - 4));
      if (t < 0.45) dyn.add(art.frame('kspark_' + Math.min(3, Math.floor(t * 9))), x + 3, y - 14, zOf(y - 3));
    },
  };
}
