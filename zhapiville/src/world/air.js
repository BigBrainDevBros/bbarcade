/* 空气里飘的东西：柳絮、枫叶、花瓣、竹叶、松针、雾，水边镇子上空偶尔飞过几只白鹭，天热的夜里有萤火虫。
   只看镜头站在哪儿：越往镇外走越稀（和地皮的颜色一样淡出去）。东西的坐标跟着画面绕圈（飘出左边从右边回来），所以换原点也不用挪它们。
   全画在半透明那一层，不挡任何东西，也不写进存档。 */
import { Z } from '../engine/gfx.js';
import { LOOKS, lookNo } from '../data/looks.js';
import { flavour } from './looks.js';

/* n 几片；vx vy 每秒走多少像素；sway 左右晃多大；fog 几条雾；fly 白鹭；dot 萤火虫 */
const AIR = {
  willow: { n: 16, vx: 7, vy: 3, sway: 7, dot: 1 }, maple: { n: 24, vx: 9, vy: 15, sway: 10 }, mote: { n: 9, vx: 4, vy: -2, sway: 5 }, apricot: { n: 30, vx: 12, vy: 13, sway: 8 }, mist: { n: 8, vx: 5, vy: 2, sway: 5, fog: 5, thick: 0.62 },
  egret: { n: 6, vx: 5, vy: -2, sway: 5, fog: 2, thick: 0.34, fly: 1, dot: 1 }, bamboo: { n: 16, vx: 8, vy: 14, sway: 8 }, peach: { n: 30, vx: 11, vy: 13, sway: 9 }, lake: { n: 8, vx: 9, vy: -2, sway: 4, fog: 3, thick: 0.36 }, pine: { n: 15, vx: 14, vy: 15, sway: 5 },
};
const M = 90;                                     /* 画面外多宽还算数：雾很宽，得在外头换边 */
const mod = (a, b) => ((a % b) + b) % b;

export function createAir({ art, gfx }) {
  const bits = Array.from({ length: 30 }, () => ({ x: Math.random(), y: Math.random(), s: 0.7 + Math.random() * 0.6, ph: Math.random() * 6.3, k: Math.random() }));
  const birds = []; let time = 0, next = 6, n = 0, w = 0, warm = false, night = 0, cx = 0, cy = 0, ox = 0, oy = 0;
  /** region：我站着的地方（屋里传 null）；hot：不是冬天；dark：夜有多深 0..1 */
  function tick(dt, region, towns, hot, dark) {
    time += dt; w = 0; warm = hot; night = dark; if (!region || !region.p) { birds.length = 0; return; }
    const v = gfx.view; ox = region.p.x * 16; oy = region.p.y * 16; cx = v.x + ox; cy = v.y + oy;
    [n, w] = flavour((cx + v.w / 2) / 16, (cy + v.h / 2) / 16, towns); if (!(w > 0)) return;
    if (AIR[LOOKS[lookNo(n)].air].fly && night < 0.6 && w > 0.5 && (next -= dt) < 0) { next = 16 + Math.random() * 16; const y = cy + v.h * (0.1 + Math.random() * 0.45); for (let i = 0; i < 2 + (Math.random() * 2 | 0); i++) birds.push({ x: cx + v.w + 20 + i * 24, y: y + (i & 1 ? 11 : 0) + i * 5, ph: i * 1.7 }); }
    for (let i = birds.length - 1; i >= 0; i--) { birds[i].x -= 46 * dt; if (birds[i].x < cx - 60 || birds[i].x > cx + v.w + 400) birds.splice(i, 1); }
  }
  function draw(soft) {
    if (!(w > 0)) return; const k = lookNo(n), t = '~' + k, A = AIR[LOOKS[k].air]; if (!art.has('air_0' + t)) return;
    const v = gfx.view, W = v.w + M * 2, H = v.h + M; let kinds = 1; while (art.has('air_' + kinds + t)) kinds++;
    /* 都按大地图的坐标算好位置再折回画面里：镜头动，它们留在原地 */
    const wrap = (x, y) => [mod(x - cx + M, W) - M + v.x, mod(y - cy + M / 2, H) - M / 2 + v.y];
    for (let i = 0; i < (A.fog || 0); i++) { const b = bits[i], [x, y] = wrap(b.x * W + time * (4 + b.s * 5), b.y * H + Math.sin(time * 0.2 + b.ph) * 5); soft.add(art.frame('air_fog' + (i & 1) + t), x, y, Z.fx + 0.5, { alpha: A.thick * w * (0.8 + 0.2 * Math.sin(time * 0.4 + b.ph)) }); }
    for (let i = 0; i < Math.round(A.n * w); i++) { const b = bits[i], [x, y] = wrap(b.x * W + time * A.vx * b.s + Math.sin(time * 1.3 + b.ph) * A.sway, b.y * H + time * A.vy * b.s); soft.add(art.frame('air_' + Math.floor((b.k + Math.floor(time * 2 * b.s) * 0.5) * kinds) % kinds + t), x, y, Z.fx + 0.6, { alpha: 0.95 }); }
    if (A.dot && warm && night > 0.3) for (let i = 0; i < 14; i++) { const b = bits[29 - i], g = Math.sin(time * 1.1 * b.s + b.ph); if (g < 0) continue; const [x, y] = wrap(b.x * W + Math.sin(time * 0.5 + b.ph) * 18, b.y * H + Math.cos(time * 0.37 + b.ph) * 12); soft.add(art.frame('air_dot' + t), x, y, Z.fx + 0.6, { alpha: g * w }); }
    const a = art.anim('air_fly' + t); if (a) for (const b of birds) soft.add(art.frame(a.frames[Math.floor(time * a.fps + b.ph) % a.frames.length]), b.x - ox, b.y - oy, Z.fx + 0.8);
  }
  return { tick, draw, stat: () => ({ n, w, birds: birds.length }) };
}
