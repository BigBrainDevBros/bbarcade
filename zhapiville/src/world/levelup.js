/* 升级那一下：脚下荡开一圈金光，身后升起一道光柱，星星点点往上飘，头顶蹦出一颗大金星。
   图是运行时一格一格画的（不加新图片）。画面出错只关掉自己，不影响玩。
   面板开着时（在灶台边做菜升的级）先记着，等面板关了再放，免得白放。 */
import { THREE, Z, zOf } from '../engine/gfx.js';

const INK = '#2B2228', GOLD = '#F7C948', LIGHT = '#FFF0A8', DEEP = '#E09A2B', WHITE = '#FFFBEA';
export const LEVELUP_LIFE = 1.9;         /* 秒 */
const WAIT = 20;                         /* 等面板关最多等这么久 */
const BEAM_H = 78, BEAM_W = [6, 14, 24, 30], RINGS = [[9, 4], [15, 6], [21, 9], [27, 11]];
const STAR = [
  '........##........', '.......#ly#.......', '.......#ly#.......', '......#llyy#......', '......#llyy#......',
  '.######llyyy######', '#lllllllyyyyyyyyY#', '.#llllllyyyyyyyY#.', '..#lllllyyyyyyY#..', '...#llllyyyyyY#...',
  '...#llllyyyyyY#...', '..#llllyyyyyyyY#..', '..#lllyyyyyyyYY#..', '..#llyyyy##yyYYY#.', '.#llyyy##..##yYY#.',
  '.#lyy##......##YY#', '.###............##'];

function paint() {
  const W = 256, H = 128, c = document.createElement('canvas'); c.width = W; c.height = H;
  const g = c.getContext('2d'); if (!g) return null;
  const frames = {};
  const px = (x, y, w, h, col, a = 1) => { g.globalAlpha = a; g.fillStyle = col; g.fillRect(x, y, w, h); g.globalAlpha = 1; };
  const frame = (name, x, y, w, h, ax, ay) => { frames[name] = { x, y, w, h, ax, ay, name }; };
  /* 光柱：中间奶白、两边金、最外一层橙；越往上越淡，一段一段地淡（像素味），顶上参差 */
  let ox = 0;
  BEAM_W.forEach((w, i) => {
    for (let y = 0; y < BEAM_H; y++) {
      const up = Math.ceil((y + 1) / 13) / 6;                         /* 0.17 顶 … 1 底，六段 */
      for (let x = 0; x < w; x++) {
        const d = Math.abs(x + 0.5 - w / 2) / (w / 2);
        if (y < 26 && ((x * 7 + i * 3) % 5) * 5 > y + 3) continue;     /* 顶上长短不齐 */
        const [col, a] = d < 0.3 ? [WHITE, 0.86] : d < 0.62 ? [LIGHT, 0.78] : d < 0.86 ? [GOLD, 0.72] : [DEEP, 0.55];
        px(ox + x, y, 1, 1, col, a * up);
      }
    }
    frame('lu_beam' + i, ox, 0, w, BEAM_H, w / 2, BEAM_H - 2);
    ox += w + 2;
  });
  /* 地上的光圈：扁椭圆，一圈比一圈大 */
  ox = 90;
  RINGS.forEach(([rx, ry], i) => {
    const w = rx * 2 + 2, h = ry * 2 + 2, soft = [1, 0.95, 0.8, 0.55][i];
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const d = Math.hypot((x + 0.5 - w / 2) / rx, (y + 0.5 - h / 2) / ry);
      if (d > 1.04) continue;
      if (d > 0.84) px(ox + x, y, 1, 1, y < h / 2 ? DEEP : GOLD, soft);
      else px(ox + x, y, 1, 1, LIGHT, 0.4 * soft);
    }
    frame('lu_ring' + i, ox, 0, w, h, w / 2, h / 2);
    ox += w + 2;
  });
  /* 亮点：十字星大 / 小、一点 */
  px(92, 40, 1, 7, GOLD); px(89, 43, 7, 1, GOLD); px(92, 41, 1, 5, WHITE); px(90, 43, 5, 1, WHITE); px(91, 42, 3, 3, LIGHT); px(92, 43, 1, 1, WHITE); frame('lu_sp0', 89, 40, 7, 7, 3, 3);
  px(101, 40, 1, 5, GOLD); px(99, 42, 5, 1, GOLD); px(101, 41, 1, 3, WHITE); px(100, 42, 3, 1, WHITE); frame('lu_sp1', 99, 40, 5, 5, 2, 2);
  px(106, 40, 2, 2, LIGHT); frame('lu_sp2', 106, 40, 2, 2, 1, 1);
  /* 头顶那颗星：正面、侧一点、侧面（转一圈用） */
  const COL = { '#': INK, l: LIGHT, y: GOLD, Y: DEEP };
  [18, 12, 5].forEach((w, i) => {
    const sx = 116 + i * 22;
    STAR.forEach((row, y) => { for (let x = 0; x < w; x++) { const ch = w === 18 ? row[x] : row[Math.min(17, Math.floor((x + 0.5) * 18 / w))]; if (COL[ch]) px(sx + x, 40 + y, 1, 1, COL[ch]); } });
    frame('lu_star' + i, sx, 40, w, STAR.length, w / 2, STAR.length / 2);
  });
  const t = new THREE.Texture(c); t.magFilter = THREE.NearestFilter; t.minFilter = THREE.NearestFilter; t.generateMipmaps = false; t.flipY = false; t.colorSpace = THREE.SRGBColorSpace; t.premultiplyAlpha = false; t.needsUpdate = true;
  const atlas = { name: 'levelup', texture: t, image: c, size: [W, H], frames, anims: {} };
  for (const k in frames) frames[k].atlas = atlas;
  return atlas;
}

export function createLevelUp({ game }) {
  let own = null, t = -1, wait = -1, dead = false, small = false;
  const F = (k) => own.frames[k];
  const calm = () => { try { return matchMedia('(prefers-reduced-motion: reduce)').matches; } catch (e) { return false; } };
  /** 开始放一次；min = 只要小的那种（手艺升星用：没有光柱） */
  function play(min) { if (dead) return; if (wait >= 0 && !small) min = false; small = !!min; wait = 0; }
  game.on('events', (list) => {
    if (!Array.isArray(list)) return;
    if (list.some((e) => e && e.type === 'levelup')) play(false);
    else if (list.some((e) => e && e.type === 'craft_up')) play(true);
  });
  function tick(dt, busy) {
    if (dead) return;
    if (wait >= 0) { if (!busy) { wait = -1; t = 0; } else if ((wait += dt) > WAIT) wait = -1; return; }
    if (t >= 0 && (t += dt) > LEVELUP_LIFE) t = -1;
  }
  function draw(dyn, soft, p) {
    if (dead || t < 0 || !p) return;
    try {
      own = own || paint();
      if (!own) { dead = true; return; }
      const x = Math.round(p.x), y = Math.round(p.y), k = t / LEVELUP_LIFE, still = calm();
      /* 光圈：两道，前后脚荡出去 */
      if (!still) for (const d of small ? [0] : [0, 0.28]) { const i = Math.floor((t - d) / 0.09); if (i >= 0 && i < 6) soft.add(F('lu_ring' + Math.min(3, i)), x, y - 1, Z.ground + 0.5); }
      if (!small) {
        /* 光柱：0.2 秒长满，亮一会儿，再收细 */
        const w = t < 0.2 ? Math.floor(t / 0.07) : t < 1.15 ? 3 - (Math.floor(t * 9) % 4 === 3 ? 1 : 0) : 3 - Math.floor((t - 1.15) / 0.1);
        if (w >= 0) soft.add(F('lu_beam' + Math.min(3, still ? 3 : w)), x, y + 2, zOf(y) - 0.0004);
      }
      /* 星星点点：绕着人往上飘 */
      const n = small ? 8 : 16;
      if (!still) for (let i = 0; i < n; i++) {
        const u = (t - (i % 5) * 0.09) / (0.85 + (i % 3) * 0.22);
        if (u < 0 || u > 1) continue;
        const a = i * 2.4 + t * 2.2, r = 9 + (i % 4) * 3.4;
        const f = u < 0.12 || u > 0.8 ? 'lu_sp2' : (i + Math.floor(t * 8)) % 3 ? 'lu_sp1' : 'lu_sp0';
        dyn.add(F(f), Math.round(x + Math.cos(a) * r), Math.round(y - 2 - u * (38 + (i % 3) * 10) + Math.sin(a) * 3), Z.fx + 0.2);
      }
      /* 大金星：蹦出来，转一圈，停住 */
      if (k < 0.93) {
        const rise = t < 0.18 ? t / 0.18 : 1, hop = t < 0.36 ? Math.sin(Math.min(1, t / 0.36) * Math.PI) * 9 : Math.round(Math.sin(t * 5));
        const spin = t < 0.62 && !still ? [0, 1, 2, 1][Math.floor(t / 0.07) % 4] : 0;
        dyn.add(F('lu_star' + spin), x, Math.round(y - 22 - rise * 22 - hop), Z.fx + 0.4);
      }
    } catch (e) { dead = true; console.warn('[level]', e && e.message); }
  }
  return { tick, draw, play, shift() {} /* 永远画在人身上，不记位置 */, get on() { return t >= 0 || wait >= 0; }, get atlas() { return own || (own = paint()); } };
}
