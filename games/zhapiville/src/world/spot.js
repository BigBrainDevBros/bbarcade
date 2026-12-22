/* 记住人站在哪儿（localStorage 的 town.pos.v1），下次打开放回原处；还有“被压住了就挪到最近的空地方”。
   位置要原样记，不能取整：人贴着树站的时候，差半个像素就算站进树里了，下次就放不回去。 */
export const HALF = 4, FEET = 4;   /* 碰撞盒：脚下 8 宽、4 高 */

/** 这一点站不站得下 */
export const fits = (sc, x, y) => !sc.blocked(x - HALF, y - FEET, x + HALF, y);

/** 离 (x, y) 最近的能站的地方，96 像素以内；没有就返回 null。ok(x, y) 是另外的条件（比如走不走得出去） */
export function nearestSpot(sc, x, y, ok) {
  if (fits(sc, x, y)) return { x, y };
  for (let r = 2; r <= 96; r += 2) for (let k = 0; k < 24; k++) {
    const a = (k / 24) * Math.PI * 2, nx = x + Math.cos(a) * r, ny = y + Math.sin(a) * r;
    if (!fits(sc, nx, ny)) continue;
    /* 别挪到出口上（一挪就换了场景） */
    if (sc.map.exits.some((e) => nx >= e.x0 && nx <= e.x1 && ny >= e.y0 && ny <= e.y1)) continue;
    if (ok && !ok(nx, ny)) continue;
    return { x: nx, y: ny };
  }
  return null;
}

/** 读回上次的位置。不是这个账号的、地方不认得的、附近一点空地都没有的：返回 null（从自己家地门口开始） */
export function readSpot(raw, uid, known, sceneOf) {
  let s = null; try { s = JSON.parse(raw || 'null'); } catch (e) { return null; }
  if (!s || s.uid !== uid || !known(s.scene) || !Number.isFinite(s.x) || !Number.isFinite(s.y)) return null;
  const at = nearestSpot(sceneOf(s.scene), s.x, s.y);
  return at && { scene: s.scene, x: at.x, y: at.y, dir: ['up', 'down', 'left', 'right'].includes(s.dir) ? s.dir : 'down' };
}
