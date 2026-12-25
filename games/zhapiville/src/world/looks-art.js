/* 每个镇自己那套画（assets/looks/<k>.png，十来 KB 一张）：走到哪个镇附近才去取，不拖慢开门。
   取来之前先画原来的树和房子，取到了那一片自己换上；取不到就一直是原来的样子，照样能玩。 */
import { loadAtlas } from '../engine/gfx.js';
import { lookNo } from '../data/looks.js';
import { snowCaps } from './deco-art.js';

export function createLooksArt({ base, snow = false }) {
  const asked = new Map(), subs = [], early = []; let art = null;
  function put(a) { if (!art) { early.push(a); return; } art.atlases.push(a); art.byName[a.name] = a; for (const f of subs) f(a); }
  /* 下雪的时候：屋顶、树梢、石头顶上盖一层。盖几层写在图集里（cap），这里不认名字 */
  function whiten(a) {
    const c = document.createElement('canvas'); c.width = a.image.width; c.height = a.image.height; const g = c.getContext('2d', { willReadFrequently: true }); g.drawImage(a.image, 0, 0);
    const d = g.getImageData(0, 0, c.width, c.height), cap = (n) => a.frames[n].cap; snowCaps(d, a.frames, cap, cap); g.putImageData(d, 0, 0);
    a.image = c; a.texture.image = c; a.texture.needsUpdate = true;
  }
  return {
    /** 和哪个镇都没关系、但也要盖雪的一套（分区的墙、栏杆、院子栅栏：district）。取不到就用老图顶着，过一会儿不再要 */
    sheet(name) { return loadAtlas(base, name).then((a) => { if (a.missing) return; if (snow) { try { whiten(a); } catch (e) { console.warn('[looks] 雪没盖上：' + e.message); } } put(a); }); },
    /** 第 n 个镇要用到了。同一套只取一次；没取到的下回再要时重来 */
    need(n) {
      const k = lookNo(n); let p = asked.get(k); if (p) return p;
      p = loadAtlas(base, 'looks/' + k).then((a) => { if (a.missing) { setTimeout(() => asked.delete(k), 15000); return; } if (snow) { try { whiten(a); } catch (e) { console.warn('[looks] 雪没盖上：' + e.message); } } put(a); });
      asked.set(k, p); return p;
    },
    join(a) { art = a; for (const x of early.splice(0)) put(x); },
    /** 又来了一套画：fn(图集) */
    on(fn) { subs.push(fn); },
  };
}
