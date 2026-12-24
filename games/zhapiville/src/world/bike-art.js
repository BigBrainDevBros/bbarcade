/* 骑车的人：一人一张小图集，用到的时候才拼。
   上半身直接用这个人自己的贴图（发型、帽子、衣服都在里头，新出的帽子也不用另画），抬高一点坐到座上；
   车和腿用 assets/bike.png 里的 ride_*（标记色和 chars.png 一样），换成这个人的裤子、鞋、皮肤和车的颜色。
   一格 40×52，原点（轮子着地的那一点）在 (20, 48)。样子 × 车的颜色只拼一次。 */
import { THREE } from '../engine/gfx.js';

const W = 40, H = 52, AX = 20, AY = 48, COLS = 7;
const CUT = 8;                                   /* 上半身：脚底往上第 8 行以上的都要，再往下是站着的腿 */
const KEEP = 60;                                 /* 最多留几个人的 */
const POSES = [];
for (let i = 0; i < 8; i++) POSES.push(['side', i, 0]);
for (const d of ['down', 'up']) for (let i = 0; i < 4; i++) POSES.push([d, i, 0]);
for (const d of ['side', 'down', 'up']) for (let i = 0; i < 2; i++) POSES.push([d, 's', i]);       /* 停着：两帧，跟着喘气 */

const rgb = (s) => { const n = parseInt(s.slice(1), 16); return [(n >> 16) & 255, (n >> 8) & 255, n & 255]; };
const num = (s) => parseInt(s.slice(1), 16);

/** atlas：bike 图集；factory：chars.js 的（build 出上半身、swapOf 给换色表） */
export function createRiders(atlas, factory) {
  const raw = (atlas && atlas.raw) || {}, ok = !!(atlas && !atlas.missing && atlas.image && raw.dye && raw.lift), cache = new Map();
  function paint(look, color) {
    const who = factory.build(look); if (!who) return null;
    const cv = document.createElement('canvas'); cv.width = W * COLS; cv.height = H * Math.ceil(POSES.length / COLS);
    const g = cv.getContext('2d', { willReadFrequently: true }); g.imageSmoothingEnabled = false;
    /* 先把腿和车换好色，再一层一层叠：标记色只在 ride_* 里，不会碰到身子上本来的颜色 */
    const dye = document.createElement('canvas'); dye.width = atlas.image.width; dye.height = atlas.image.height;
    const q = dye.getContext('2d', { willReadFrequently: true }); q.imageSmoothingEnabled = false; q.drawImage(atlas.image, 0, 0);
    const map = new Map(factory.swapOf(look)); raw.dye.from.forEach((c, i) => map.set(num(c), rgb(raw.dye.to[color][i])));
    const im = q.getImageData(0, 0, dye.width, dye.height), d = im.data;
    for (let i = 0; i < d.length; i += 4) { if (d[i + 3] < 128) continue; const b = map.get((d[i] << 16) | (d[i + 1] << 8) | d[i + 2]); if (b) { d[i] = b[0]; d[i + 1] = b[1]; d[i + 2] = b[2]; } }
    q.putImageData(im, 0, 0);
    const mine = { name: 'rider#' + factory.lookKey(look) + '#' + color, image: cv, texture: null, frames: {}, anims: {} };
    POSES.forEach(([dir, k, breath], n) => {
      const X = (n % COLS) * W, Y = Math.floor(n / COLS) * H, lay = (l) => { const f = atlas.frames['ride_' + dir + '_' + k + '_' + l]; if (f) g.drawImage(dye, f.x, f.y, f.w, f.h, X + AX - f.ax, Y + AY - f.ay, f.w, f.h); };
      const b = who.frames['hold_' + dir + '_' + breath] || who.frames['hold_' + dir + '_0'] || who.frames['idle_' + dir + '_0'];
      lay('a');
      if (b) g.drawImage(who.image, b.x, b.y, b.w, b.ay - CUT, X + AX - b.ax, Y + AY - b.ay - raw.lift[dir], b.w, b.ay - CUT);
      lay('b');
      const key = dir + '_' + k + (k === 's' ? breath : ''); mine.frames[key] = { x: X, y: Y, w: W, h: H, ax: AX, ay: AY, atlas: mine, key };
    });
    const t = new THREE.CanvasTexture(cv);
    t.magFilter = THREE.NearestFilter; t.minFilter = THREE.NearestFilter; t.generateMipmaps = false; t.flipY = false; t.colorSpace = THREE.SRGBColorSpace; t.needsUpdate = true;
    mine.texture = t;
    return mine;
  }
  return {
    ok,
    /** 这个人骑着第 color 种颜色的车的一套帧；拼不出来是 null */
    of(look, color) {
      if (!ok) return null;
      const key = factory.lookKey(look) + '#' + color; let s = cache.get(key);
      if (s === undefined) { if (cache.size >= KEEP) cache.clear(); s = paint(look, color); cache.set(key, s); }
      return s;
    },
  };
}
