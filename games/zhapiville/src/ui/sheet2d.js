/* 在普通画布上画图集里的一帧（钓鱼结果卡、拆礼物用）。不是面板，不登记进 parts.js。
   const S = await sheet2d('xmas');  S.draw(g, 'box_r_shut', x, y)      x、y 是左上角，单位是美术像素
   图没取到时 S.ok 是 false，draw 什么也不画，由用的人另外兜底。 */
const cache = new Map();
export function sheet2d(name) {
  if (cache.has(name)) return cache.get(name);
  const base = new URL('../../assets/', import.meta.url);
  const S = { ok: false, img: null, frames: {}, meta: {}, has: (f) => S.ok && !!S.frames[f],
    /* o: { flip 左右翻, a 透明度, sil 纯色剪影 } */
    draw(g, f, x, y, o) {
      const r = S.frames[f]; if (!S.ok || !r) return null;
      x = Math.round(x); y = Math.round(y);
      const src = o && o.sil ? silhouette(S, f, o.sil) : null;
      if (o && (o.flip || o.a != null)) {
        g.save(); if (o.a != null) g.globalAlpha *= o.a;
        if (o.flip) { g.translate(x + r.w, y); g.scale(-1, 1); x = 0; y = 0; }
        if (src) g.drawImage(src, x, y); else g.drawImage(S.img, r.x, r.y, r.w, r.h, x, y, r.w, r.h);
        g.restore();
      } else if (src) g.drawImage(src, x, y); else g.drawImage(S.img, r.x, r.y, r.w, r.h, x, y, r.w, r.h);
      return r;
    } };
  const p = fetch(new URL(name + '.json', base)).then((r) => { if (!r.ok) throw new Error(name + ' ' + r.status); return r.json(); }).then((j) => new Promise((ok, bad) => {
    const img = new Image();
    img.onload = () => { S.img = img; S.frames = j.frames || {}; S.meta = j; S.ok = true; ok(S); };
    img.onerror = () => bad(new Error(name + '.png'));
    img.src = new URL(j.image || name + '.png', new URL(name + '.json', base)).href;       // 跟着 json 走：'looks/1' 的图在 looks 里
  })).catch((e) => { cache.delete(name); if (typeof console !== 'undefined') console.warn('[ui] 图没取到：' + (e && e.message)); return S; });
  cache.set(name, p);
  return p;
}
const sils = new Map();
function silhouette(S, f, color) {
  const key = S.meta.image + f + color; if (sils.has(key)) return sils.get(key);
  const r = S.frames[f], c = document.createElement('canvas'); c.width = r.w; c.height = r.h;
  const g = c.getContext('2d'); g.drawImage(S.img, r.x, r.y, r.w, r.h, 0, 0, r.w, r.h);
  g.globalCompositeOperation = 'source-in'; g.fillStyle = color; g.fillRect(0, 0, r.w, r.h);
  sils.set(key, c); return c;
}

/** 从 (cx, cy) 向外转的光芒：一条条像素扇形，远处换颜色。n 条，k = 转到哪儿（弧度），r = 多长；颜色写 '#RRGGBB' 或 '#RRGGBBAA' */
let rayCv = null;
export function rays(g, W, H, cx, cy, n, k, r, colors) {
  if (!rayCv) rayCv = document.createElement('canvas');
  if (rayCv.width < W || rayCv.height < H) { rayCv.width = Math.max(W, rayCv.width); rayCv.height = Math.max(H, rayCv.height); }
  const q = rayCv.getContext('2d'), im = q.createImageData(W, H), d = im.data, step = (Math.PI * 2) / n, m = colors.length;
  const rgba = colors.map((c) => (c ? [1, 3, 5, 7].map((i) => (i === 7 && c.length < 9 ? 255 : parseInt(c.slice(i, i + 2), 16))) : null));
  for (let y = 0, o = 0; y < H; y++) for (let x = 0; x < W; x++, o += 4) {
    const dx = x + 0.5 - cx, dy = y + 0.5 - cy, l = Math.hypot(dx, dy); if (l > r) continue;
    if ((Math.atan2(dy, dx) + k + Math.PI * 4) % step > step / 2) continue;
    const c = rgba[Math.min(m - 1, Math.floor((l / r) * m))]; if (!c) continue;
    d[o] = c[0]; d[o + 1] = c[1]; d[o + 2] = c[2]; d[o + 3] = c[3];
  }
  q.putImageData(im, 0, 0); g.drawImage(rayCv, 0, 0, W, H, 0, 0, W, H);
}
export const reduceMotion = () => typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
