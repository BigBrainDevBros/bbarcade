/* 晚上自己会发光的东西：天色那一层（#tint）是盖在整张画布上的，画布里头画得再亮也会跟着变暗。
   所以要发光的东西（星星）在天色层上面再画一遍：一圈一圈的光晕垫底，上头是没被压暗的原图。
   画布和游戏画面一样大、一个格子就是一个美术像素，跟着镜头走，边是硬的。白天什么都不画。 */
const RINGS = { s: [[15, .15], [11, .19], [8, .25]], b: [[25, .15], [19, .19], [13, .25]] };   /* [半径, 多亮]，一层压一层 */
export function createLit(gfx) {
  let cv = null, g = null, used = false, k = 0; const pools = {};
  function open() {
    if (cv || typeof document === 'undefined') return;
    const before = document.getElementById('labels'); if (!before || !before.parentNode) return;
    cv = document.createElement('canvas'); cv.id = 'lit'; cv.setAttribute('aria-hidden', 'true');
    cv.style.cssText = 'position:fixed;left:0;top:0;pointer-events:none;image-rendering:pixelated';
    before.parentNode.insertBefore(cv, before); cv.width = 1;
  }
  /* 光晕：一格一格填的椭圆，画一次存着 */
  function pool(big) {
    const key = big ? 'b' : 's'; if (pools[key]) return pools[key];
    const c = document.createElement('canvas'), W = RINGS[key][0][0]; c.width = W * 2; c.height = W * 2; const q = c.getContext('2d'); q.fillStyle = '#FFE58A';
    for (const [rx, a] of RINGS[key]) { q.globalAlpha = a; for (let y = -rx; y < rx; y++) { const w = Math.round(Math.sqrt(Math.max(0, rx * rx - (y + .5) * (y + .5)))); if (w > 0) q.fillRect(W - w, W + y, w * 2, 1); } }
    return (pools[key] = { c, r: W });
  }
  return {
    /** night：0 白天 … 1 深夜 */
    begin(night) {
      k = night > .02 ? Math.min(1, night) : 0;
      if (used) { used = false; g.clearRect(0, 0, cv.width, cv.height); }
      if (cv) cv.hidden = !k;
    },
    /** 一颗发光的：f 帧，锚点落在 (x, y)；glow：0 不垫光晕，1 小的，2 大的；beat 这一下亮不亮 */
    add(f, x, y, glow, beat) {
      if (!k || !f || !f.atlas || !f.atlas.image) return;
      open(); if (!cv) return;
      const v = gfx.view; if (!g || cv.width !== v.w || cv.height !== v.h) { cv.width = v.w; cv.height = v.h; cv.style.width = v.w * v.css + 'px'; cv.style.height = v.h * v.css + 'px'; g = cv.getContext('2d'); if (!g) return; }
      const X = Math.round(x - f.ax) - v.x, Y = Math.round(y - f.ay) - v.y; if (X < -40 || Y < -40 || X > v.w + 40 || Y > v.h + 40) return;
      cv.hidden = false; used = true; g.imageSmoothingEnabled = false;
      if (glow) { const p = pool(glow > 1), cx = X + (f.w >> 1), cy = Y + (f.h >> 1), r = p.r + (beat ? 1 : 0); g.globalAlpha = k * (beat ? 1 : .82); g.drawImage(p.c, cx - r, cy - r, r * 2, r * 2); }
      g.globalAlpha = k; g.drawImage(f.atlas.image, f.x, f.y, f.w, f.h, X, Y, f.w, f.h); g.globalAlpha = 1;
    },
  };
}
/* 晚上有多“黑”：0 白天 … 1 深夜（和 index.js 的天色表对得上） */
export function nightOf(h) { return h >= 19.6 || h < 4.5 ? 1 : h >= 18.2 ? (h - 18.2) / 1.4 : h < 6 ? 1 - (h - 4.5) / 1.5 : 0; }
