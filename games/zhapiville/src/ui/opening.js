/* 开头剧情：末班电车 → 车窗里的自己 → 自己家门口 → 门上钉着的信 → 写门牌 → 天亮，画面化成游戏里的自家门口。
   playOpening(game, { mode: 'first' | 'name' | 'replay', onEnd })  →  { end, next, skip, shot }
   - 'first'：新号第一次进来；'name'：看到一半刷新了，直接写门牌；'replay'：再看一遍，不问名字，什么也不存。
   - 一整张画布，1 美术像素放大整数倍铺满窗口；信和木牌上的字用网页的字，摆在画布上头。
   - 哪一步出了错都直接进游戏，不会把人卡在外面。
   什么时候放、放完记什么，在 story.js。这里只管演。 */
import { h, hold, sfx, uiIcon, button, setModal, useCss } from './core.js';
import { sheet2d, reduceMotion } from './sheet2d.js';
import { letterSheet, PAPER_W, PAPER_H } from './letter.js';

const DUR = { tram: 3500, face: 2300, home: 4700, letter: 7600, dawn: 1700 };
const LINE_AT = [900, 2350, 3800, 5250];                       /* 信上四句各在第几毫秒出来 */
/* 屋顶和门按自己住的那间房子染（和 props.png 里 house_a … house_e 一样）：[屋顶, 门] */
const HOUSE = [['#C2544E', '#A06038'], ['#4F86C0', '#4A72A8'], ['#5C9C58', '#A06A3C'], ['#A8683C', '#DE8A3E'], ['#8A62A8', '#8E5A9A']];
const NAMES = ['小满', '阿福', '豆包', '芝麻', '小橘', '团子', '阿树', '米饭', '小鹿', '青青', '阿木', '糖糖'];
const NIGHT = ['#33406F', '#4C4F86', '#7C6A9E', '#B98AA4', '#E8B2A0', '#FFD9B4', '#FFF0DC', '#FFFFFF'];   /* 夜 → 早上：盖在游戏画面上一起乘 */
const clamp = (v) => Math.max(0, Math.min(1, v)), out3 = (t) => 1 - (1 - clamp(t)) ** 3, io = (t) => { t = clamp(t); return t * t * (3 - 2 * t); };
const hash = (i) => { const x = Math.sin(i * 127.1 + 11.7) * 43758.5453; return x - Math.floor(x); };
const mk = (w, hh) => { const c = document.createElement('canvas'); c.width = Math.max(1, w); c.height = Math.max(1, hh); const g = c.getContext('2d'); g.imageSmoothingEnabled = false; return [c, g]; };

/** 像素画放大 2 倍或 3 倍，把锯齿抹成斜边（Scale2x / Scale3x） */
function epx(src, m) {
  const w = src.width, hh = src.height, [c, g] = mk(w * m, hh * m), a = new Uint32Array(src.getContext('2d').getImageData(0, 0, w, hh).data.slice().buffer), im = g.createImageData(w * m, hh * m), o = new Uint32Array(w * m * hh * m);
  const P = (x, y) => (x < 0 || y < 0 || x >= w || y >= hh ? 0 : a[y * w + x]);
  for (let y = 0; y < hh; y++) for (let x = 0; x < w; x++) {
    const B = P(x, y - 1), D = P(x - 1, y), E = P(x, y), F = P(x + 1, y), H = P(x, y + 1), q = B !== H && D !== F, W = w * m; let i = y * m * W + x * m;
    if (m === 2) { o[i] = q && D === B ? D : E; o[i + 1] = q && B === F ? F : E; o[i + W] = q && D === H ? D : E; o[i + W + 1] = q && H === F ? F : E; continue; }
    const A = P(x - 1, y - 1), C = P(x + 1, y - 1), G = P(x - 1, y + 1), I = P(x + 1, y + 1);
    o[i] = q && D === B ? D : E; o[i + 1] = q && ((D === B && E !== C) || (B === F && E !== A)) ? B : E; o[i + 2] = q && B === F ? F : E; i += W;
    o[i] = q && ((D === B && E !== G) || (D === H && E !== A)) ? D : E; o[i + 1] = E; o[i + 2] = q && ((B === F && E !== I) || (H === F && E !== C)) ? F : E; i += W;
    o[i] = q && D === H ? D : E; o[i + 1] = q && ((D === H && E !== I) || (H === F && E !== G)) ? H : E; o[i + 2] = q && H === F ? F : E;
  }
  im.data.set(new Uint8ClampedArray(o.buffer)); g.putImageData(im, 0, 0); return c;
}

export function playOpening(game, o) {
  useCss('tn-css-story', new URL('./panels-story.css', import.meta.url).href);
  const still = reduceMotion(), replay = o.mode === 'replay', wasFocus = document.activeElement;
  const cv = h('canvas', { class: 'tn-op-cv', 'aria-hidden': 'true' }); let g = null;
  const say = h('p', { class: 'tn-op-say', 'aria-live': 'polite' }), seat = h('div', { class: 'tn-op-seat' });
  const skipB = h('button', { type: 'button', class: 'tn-op-skip', 'aria-label': '跳过（Esc）' }, uiIcon('pix:next'), h('b', null, '跳过'));
  const stage = h('div', { class: 'tn-op-stage' }, cv, say, seat), tint = h('div', { class: 'tn-op-tint', hidden: true });
  const layer = h('div', { id: 'story', class: ['tn-op', still && 'still'], role: 'dialog', 'aria-label': '开头', tabindex: '-1' }, stage, skipB);
  document.body.append(tint, layer); document.documentElement.classList.add('tn-story-on');
  const release = hold();
  let over = false, raf = 0, last = performance.now(), W = 0, H = 0, k = 3, A = null, shot = '', st = 0, clock = 0, cued = 0, sheet = null, form = null, quietT = 0;
  const timers = new Set(), later = (ms, fn) => { const t = setTimeout(() => { timers.delete(t); if (!over) guard(fn); }, ms); timers.add(t); };
  const guard = (fn) => { try { return fn(); } catch (e) { fail(e); return undefined; } };
  layer.focus({ preventScroll: true });

  function size() {
    const vw = window.innerWidth, vh = window.innerHeight;
    k = Math.max(1, Math.floor(Math.min(vh / 240, vw / 426)), Math.ceil(vw / 700)); if (vw < 980 && k < 2) k = 2;
    W = Math.ceil(vw / k); H = Math.ceil(vh / k); if (cv.width !== W || cv.height !== H) { cv.width = W; cv.height = H; }
    g = cv.getContext('2d'); g.imageSmoothingEnabled = false; cv.style.width = W * k + 'px'; cv.style.height = H * k + 'px';
    /* 信纸窄屏上放不下就小一号（字还是一样清楚） */
    const lk = Math.max(1, Math.min(k, Math.floor((vw / (PAPER_W + 8)) * 2) / 2)); layer.style.setProperty('--k', lk + 'px'); layer.style.setProperty('--ck', k + 'px');
    if (still && A) paintSafe();
  }

  /* ================================================================ 小工具 */
  const D = (f, x, y, q) => A.draw(g, f, x, y, q);
  const fr = (f) => A.frames[f];
  /** 横着铺一层：从图里截一段；图不够宽就接着铺 */
  function strip(f, off, y) { const r = fr(f); let x = -(((Math.round(off) % r.w) + r.w) % r.w); for (; x < W; x += r.w) g.drawImage(A.img, r.x, r.y, r.w, r.h, x, Math.round(y), r.w, r.h); }
  /** 居中铺一层（天空、镇子）：cx = 图里哪一列对着 x */
  const mid = (f, cx, x, y) => { const r = fr(f); g.drawImage(A.img, r.x, r.y, r.w, r.h, Math.round(x - cx), Math.round(y), r.w, r.h); };
  const cache = new Map(), memo = (key, fn) => { if (!cache.has(key)) cache.set(key, fn()); return cache.get(key); };
  /** 灰的图染个色 */
  const tinted = (f, color) => memo(f + color, () => { const r = fr(f), [c, q] = mk(r.w, r.h); q.drawImage(A.img, r.x, r.y, r.w, r.h, 0, 0, r.w, r.h); q.globalCompositeOperation = 'multiply'; q.fillStyle = color; q.fillRect(0, 0, r.w, r.h); q.globalCompositeOperation = 'destination-in'; q.drawImage(A.img, r.x, r.y, r.w, r.h, 0, 0, r.w, r.h); return c; });
  const house = () => { const w = game.world, s = (game.state && game.state.slot) || 0; return HOUSE[w && w.houseLook ? w.houseLook(s, game.state && game.state.town) : s % 5]; };
  const me = (f) => { try { return game.world.charSprite(game.state.look, f); } catch (e) { return null; } };
  /** 自己：脚踩在 (x, y)；hh = 只画上面多少行 */
  function hero(f, x, y, flip, hh) {
    const s = me(f); if (!s) return; const n = hh || s.h; x = Math.round(x - s.w / 2); y = Math.round(y - s.h + 2);
    if (!flip) return g.drawImage(s.canvas, s.x, s.y, s.w, n, x, y, s.w, n);
    g.save(); g.translate(x + s.w, y); g.scale(-1, 1); g.drawImage(s.canvas, s.x, s.y, s.w, n, 0, 0, s.w, n); g.restore();
  }
  const walk = (dir, t) => { const a = game.world.charAnims()['walk_' + dir]; return a ? a.frames[Math.floor(t * (a.fps || 8)) % a.frames.length] : 'idle_' + dir + '_0'; };
  /** 雪：n 片，wind 横着吹多快，fall 落多快；第几片在哪只看时间，不用记 */
  function snow(n, wind, fall, seed = 0, big = 0.25) {
    const t = still ? 2 : clock / 1000;
    for (let i = 0; i < n; i++) {
      const d = 0.35 + hash(i + seed) * 0.65, X = W + 20, Y = H + 20;
      const x = ((((hash(i * 3 + seed) * X + wind * d * t + Math.sin(t * 1.1 + i) * 5 * d) % X) + X) % X) - 10, y = ((hash(i * 7 + 1 + seed) * Y + fall * d * t) % Y) - 10;
      g.fillStyle = d > 0.72 ? '#FFFFFF' : d > 0.5 ? '#D6E4F6' : '#8CA4D0'; const s = d > 1 - big ? 2 : 1; g.fillRect(Math.round(x), Math.round(y), s, s);
    }
  }
  /** 开场、换镜头时的明暗：一格一格地变，不是平滑淡入 */
  function fade(a) { const q = Math.round(clamp(a) * 6) / 6; if (q > 0) { g.fillStyle = 'rgba(11,15,34,' + q + ')'; g.fillRect(0, 0, W, H); } }
  const edge = (t, dur, a = 260, b = 260) => fade(still ? 0 : Math.max(1 - t / a, 1 - (dur - t) / b));

  /** 一整辆电车。hide = 不画人 */
  function tram(x, y, t, hide, moving) {
    x = Math.round(x); y = Math.round(y) + (moving && !still && Math.floor(t * 7) % 9 === 0 ? 1 : 0);
    D('glow_flat', x + 20, y + 62, { a: 0.7 }); D('glow_flat', x + 110, y + 62, { a: 0.5 });
    D('tram_in', x + 1, y + 1);
    if (!hide) { g.save(); g.beginPath(); g.rect(x + 97, y + 26, 21, 22); g.clip(); hero('idle_down_' + (still ? 0 : Math.floor(t * 2) % 4), x + 107, y + 57); g.restore(); }
    D('tram_glass', x + 1, y + 1); D('tdoor_0', x + 68, y + 24); D('panto', x + 89, y - 24); D('tram', x, y);
    D('glow_s', x + 178, y + 34); g.fillStyle = '#FFFBE0'; g.fillRect(x + 199, y + 56, 3, 3);
  }

  /* ================================================================ 镜头 */
  const SHOTS = {
    /* 一、雪夜的山谷。月亮前头那口钟黑着；末班车从坡上开过来 */
    tram: { dur: DUR.tram, still: 2600, say: '末班车。', sayAt: 1300, cues: [[0, 'wind'], [200, 'tram'], [1700, 'tram']], draw(t) {
      const s = t / 1000, T = Math.round(H - 78 - (H - 240) * 0.3), cx = W / 2 + 26 - s * 5;
      g.fillStyle = '#10152F'; g.fillRect(0, 0, W, H); mid('sky', 360, W / 2, 0);
      const mx = W / 2 + 20 - s * 2, my = Math.max(3, T - 160 + s * 1.5); D('moonglow', mx - 80, my - 42); D('moon', mx - 38, my);
      strip('far', 100 + s * 3, T - 108); mid('town', fr('town').cx, cx, T - 128);
      strip('track', 60 + s * 96, T); g.fillStyle = '#2C3C66'; if (T + 110 < H) g.fillRect(0, T + 110, W, H - T - 110);
      const px = (x) => x - s * 96, x0 = -260 + 60;
      g.fillStyle = '#1B2038';
      for (let i = 0; i < 6; i++) { const a = px(x0 + i * 210), b = a + 210; if (b < 0 || a > W) continue; for (let x = Math.max(0, Math.floor(a)); x < Math.min(W, b); x++) { const u = (x - a) / 210; g.fillRect(x, Math.round(T - 65 + 5 * 4 * u * (1 - u)), 1, 1); } }
      const tx = -250 + (W / 2 + 92) * out3(s / 2.3) + s * 6; tram(tx, T - 41, s, false, true);
      for (let i = 0; i < 6; i++) { const a = px(x0 + i * 210); if (a > -30 && a < W + 10) D('pole', a - 13, T - 82); }
      strip('bank', 40 + s * 150, H - 52);
      snow(130, -46, 34); edge(t, this.dur, 600, 260);
    } },
    /* 二、凑近看：车窗里坐着自己 */
    face: { dur: DUR.face, cues: [[0, 'tram'], [900, 'tram']], draw(t) {
      const s = t / 1000, q = fr('closeup').hole, pan = still ? 0 : Math.round(8 - s * 7), jig = !still && Math.floor(s * 7) % 8 === 0 ? 1 : 0;
      const ox = Math.round(W / 2 - q[0] - q[2] / 2 + pan), oy = Math.round(H * 0.5 - q[1] - q[3] / 2 - 8) + jig, hx = ox + q[0], hy = oy + q[1];
      const night = memo('closeup-night', () => { const r = fr('closeup'), [c, z] = mk(r.w, r.h); z.drawImage(A.img, r.x, r.y, r.w, r.h, 0, 0, r.w, r.h); z.globalCompositeOperation = 'source-atop'; z.fillStyle = 'rgba(22,24,66,.46)'; z.fillRect(0, 0, r.w, r.h); return c; });
      g.fillStyle = '#1D2850'; g.fillRect(0, 0, W, H);
      for (const d of [-300, 300]) { D('seat', hx + d, hy); }
      D('seat', hx, hy);
      /* 对面窗外往后退的雪坡 */
      for (const d of [22, 142]) { g.fillStyle = '#D6E4F6'; for (let i = 0; i < 9; i++) { const x = hx + d + ((((hash(i + d) * 80 - s * 90 * (0.5 + hash(i))) % 80) + 80) % 80), y = hy + 45 + ((hash(i * 5 + d) * 50 + s * 26) % 50); g.fillRect(Math.round(x), Math.round(y), 1, 1); } }
      const sw = still ? 0 : Math.sin(s * 3.4); for (const x of [30, 78, 158, 206]) D('ring', hx + x - 10 + Math.round(sw * 3), hy + 15);
      const f = still ? 0 : Math.floor(s * 2) % 4, sp = me('idle_down_' + f);
      if (sp) {
        const face = memo('face' + sp.x + ',' + sp.y + sp.h, () => { const [c, z] = mk(sp.w, sp.h); z.drawImage(sp.canvas, sp.x, sp.y, sp.w, sp.h, 0, 0, sp.w, sp.h); return epx(epx(c, 3), 2); });
        g.save(); g.beginPath(); g.rect(hx, hy, q[2], q[3]); g.clip(); g.drawImage(face, Math.round(hx + q[2] / 2 - face.width / 2), hy + q[3] - face.height + 54 + (still ? 0 : Math.round(Math.sin(s * 5) * 0.8))); g.restore();
      }
      /* 玻璃：斜着两道亮，一盏路灯晃过去 */
      g.save(); g.beginPath(); g.rect(hx, hy, q[2], q[3]); g.clip(); g.fillStyle = 'rgba(255,255,255,.13)';
      const lamp = still ? 40 : ((s * 420) % 620) - 160;
      for (const [d, w] of [[26, 15], [48, 5], [lamp, 34], [lamp + 44, 8]]) for (let y = 0; y < q[3]; y++) g.fillRect(hx + d + Math.round((q[3] - y) * 0.5), hy + y, w, 1);
      g.restore();
      g.drawImage(night, ox, oy);
      /* 窗里的光漏到车身上 */
      g.save(); g.beginPath(); g.rect(0, hy + q[3] + 9, W, H); g.clip(); g.globalCompositeOperation = 'lighter'; for (const d of [-300, -56, 56, 300]) D('glow_l', hx + q[2] / 2 + d - 130, hy + q[3] - 118, { a: 0.55 }); g.restore();
      snow(100, -330, 60, 40, 0.4); edge(t, this.dur, 200, 220);
    } },
    /* 三、到家了：车停下，再开走，门口剩下自己 */
    home: { dur: DUR.home, still: 3900, cues: [[0, 'tram'], [600, 'brake'], [1250, 'ding'], [1900, 'tram'], [3050, 'steps'], [3500, 'steps']], draw(t) {
      const s = t / 1000, Y = Math.round(H * 0.56), hx = Math.round(W / 2 - 50), hy = Y - 140, [roof, door] = house(), dx = hx + 80;
      g.fillStyle = '#10152F'; g.fillRect(0, 0, W, H); mid('sky', 300, W / 2, 0);
      const mx = Math.round(W * 0.13), my = Math.round(H * 0.07); D('moonglow', mx - 42, my - 42); D('moon', mx, my);
      strip('hedge', 100, Y - 66); strip('yard', 60, Y); if (Y + 150 < H) { g.fillStyle = '#4D6498'; g.fillRect(0, Y + 150, W, H - Y - 150); }
      D('fence', hx - 88, Y - 14); D('fence', hx + 196, Y - 14); D('fence', hx - 178, Y - 14); D('fence', hx - 268, Y - 14); D('fence', hx + 286, Y - 14);
      D('chimney', hx + 124, hy); g.drawImage(tinted('house_door', door), hx + 59, hy + 93); D('house', hx, hy); g.drawImage(tinted('house_door', door), hx + 59, hy + 93); D('house_trim', hx + 59, hy + 93); D('house_letter', hx + 72, hy + 122);
      g.drawImage(tinted('house_roof', roof), hx, hy); D('house_snow', hx, hy);
      /* 屋前的小路和脚印 */
      D('sprouts', hx - 98, Y + 18);
      D('glow_flat', hx + 90, Y + 12, { a: 0.9 }); D('glow_m', hx + 118, Y - 86, { a: 0.95 }); D('lamp', hx + 165, Y - 50); D('postbox', hx + 12, Y - 10);
      const X0 = dx - 107, tx = s < 1.5 ? X0 - 360 * (1 - out3(s / 1.35)) : X0 + 640 * Math.max(0, (s - 1.85) / 1.7) ** 2.1, gone = s > 1.6;
      const up = s < 2.95 ? 0 : clamp((s - 2.95) / 1.05), y1 = Y + 46, y2 = Y + 27, hyy = y1 + (y2 - y1) * up;
      for (let i = 0; i < Math.floor(up * 6); i++) { g.fillStyle = '#6A83B6'; g.fillRect(dx - 4 + (i % 2) * 6, Math.round(y1 - 2 - i * 3.4), 3, 2); }
      if (gone) { g.fillStyle = 'rgba(30,40,84,.35)'; g.fillRect(dx - 8, Math.round(hyy) - 1, 16, 3); hero(s < 2.75 ? 'idle_side_0' : up > 0 && up < 1 ? walk('up', s) : 'idle_up_0', dx, hyy); }
      if (tx < W + 20) tram(tx, Y + 4, s, gone, s < 1.3 || s > 1.85);
      /* 车走远了，灯光还在雪地上拖一截 */
      if (s > 2.2) { const a = clamp(1 - (s - 2.2) / 1.7); if (a > 0) D('glow_l', Math.min(W - 90, tx - 60), Y - 60, { a: Math.round(a * 5) / 5 }); }
      strip('bank', 40, H - Math.min(46, (H - Y) * 0.34));
      snow(110, -14, 26, 90); edge(t, this.dur, 240, 300);
    } },
    /* 四、门上钉着一封信 */
    letter: { dur: DUR.letter, still: 1200, cues: [[380, 'paper'], [LINE_AT[1], 'pencil'], [LINE_AT[2], 'pencil'], [LINE_AT[3], 'pencil'], [LINE_AT[3] + 550, 'farbell']], enter() { sheet = letterSheet(game, 'arrive', { pin: true }); }, draw(t) {
      doorBack();
      const s = t / 1000, x = Math.round(W / 2 - 49), y = Math.round(H * 0.4 - 34);
      if (t < 560 && !still) { g.fillStyle = 'rgba(20,16,36,.4)'; g.fillRect(x + 4, y + 5, 98, 67); D('folded', x, y); D('nail', x + 45, y + 4); }
      else if (!sheet.el.parentNode) { seat.textContent = ''; seat.appendChild(sheet.el); }
      if (still) sheet.all(); else for (let i = 0; i < 4; i++) if (t >= LINE_AT[i] && sheet.shown <= i) sheet.next();
      snow(46, -10, 22, 200); edge(t, 1e9, 240, 1); void s;
    } },
    /* 五、写门牌 */
    name: { dur: 1e9, cues: [[240, 'plank']], enter: nameForm, draw(t) { plateScene(t); } },
    /* 再看一遍的时候不问名字：牌子上已经是你的名字了 */
    plate: { dur: 1700, still: 1500, cues: [[240, 'plank']], enter() { nameForm(true); }, draw(t) { plateScene(t); } },
    /* 六、天亮：这一层变透明，剩一层颜色盖在游戏画面上，从夜里走到早上 */
    dawn: { dur: DUR.dawn, still: 700, cues: [[0, 'dawn']], enter() { seat.textContent = ''; say.textContent = ''; skipB.hidden = true; tint.hidden = false; tint.style.backgroundColor = NIGHT[0]; stage.classList.add('go'); }, draw(t) {
      const i = still ? 6 : Math.min(NIGHT.length - 1, Math.floor(Math.max(0, t - 260) / (DUR.dawn - 260) * NIGHT.length)); if (tint.dataset.i !== String(i)) { tint.dataset.i = i; tint.style.backgroundColor = NIGHT[i]; }
    } },
  };
  const ORDER = replay ? ['tram', 'face', 'home', 'letter', 'plate', 'dawn'] : ['tram', 'face', 'home', 'letter', 'name', 'dawn'];
  const nameShot = replay ? 'plate' : 'name';

  /** 门板的近处：第四、五幕的底 */
  function doorBack() {
    const door = house()[1], r = fr('door'), bx = Math.round((W - r.w) / 2), t = still ? 0 : clock / 1000;
    const d = memo('door-night' + door, () => { const [c, z] = mk(r.w, r.h); z.drawImage(tinted('door', door), 0, 0); z.fillStyle = 'rgba(26,24,70,.42)'; z.fillRect(0, 0, r.w, r.h); return c; });
    g.fillStyle = '#2A2038'; g.fillRect(0, 0, W, H); for (let y = 0; y < H; y += r.h) g.drawImage(d, bx, y);
    D('strap', bx - 40 + Math.max(0, (r.w - W) / 2 - 20), 26); D('strap', bx - 40 + Math.max(0, (r.w - W) / 2 - 20), H - 58);
    /* 门边一盏灯：火苗跳一跳，光也跟着动 */
    const lx = W - 74, ly = 30, j = Math.sin(t * 9) + Math.sin(t * 13.7) > 0.9 ? 0.82 : 1;
    g.save(); g.globalCompositeOperation = 'lighter'; D('glow_l', lx - 106, ly - 84, { a: j * 0.9 }); D('glow_m', lx - 36, ly - 14, { a: j }); g.restore(); g.fillStyle = '#2B2228'; g.fillRect(lx + 23, 0, 4, ly + 2); g.fillStyle = '#6C789E'; for (let y = 1; y < ly; y += 5) g.fillRect(lx + 24, y, 2, 3); D('lantern', lx, ly);
    /* 四边压暗 */
    const v = memo('vig' + W + 'x' + H, () => { const [c, z] = mk(W, H); for (let i = 0; i < 5; i++) { z.fillStyle = 'rgba(14,12,34,.13)'; const m = i * 9; z.fillRect(0, 0, 44 - m, H); z.fillRect(W - 30 + m * 0.6, 0, 40, H); z.fillRect(0, H - 40 + m, W, 40); } return c; }); g.drawImage(v, 0, 0);
  }

  /* ================================================================ 门牌 */
  let shakeAt = -1e9, plateY = 0, busy = false, wrong = 0, painted = false;
  function plateScene(t) {
    doorBack();
    const s = t / 1000, r = fr('plate'), drop = still ? 1 : s < 0.34 ? (s / 0.34) ** 2 : 1 - Math.abs(Math.sin((s - 0.34) * 9)) * 0.07 * Math.max(0, 1 - (s - 0.34) / 0.7);
    const now = performance.now() - shakeAt, sx = now < 460 && !still ? Math.round(Math.sin(now / 24) * 5 * (1 - now / 460)) : 0, x = Math.round((W - r.w) / 2), top = Math.round(H * 0.5 - 104); plateY = Math.round(-r.h + (top + r.h) * drop);
    g.fillStyle = 'rgba(16,12,34,.38)'; g.fillRect(x + sx + 8, plateY + 48, r.w - 8, 104);
    D('plate', x + sx, plateY); for (const nx of [44, 202]) D('nail', x + nx - 2, Math.min(plateY - 1, top - 1));
    if (form && form.give && !painted) { g.fillStyle = '#7E5131'; for (let i = 0; i < 38; i++) g.fillRect(x + sx + 30 + i * 5, plateY + 118 + (i % 3 === 1 ? 1 : 0), 3, 1); }     /* 牌子上打的一条底线 */
    if (form) {
      form.el.style.transform = 'translate(' + sx * k + 'px,' + (plateY - top) * k + 'px)';
      form.el.style.top = (top + 40) * k + 'px';
      const n = form.width(); if (n >= 0 && s > 0.5) { const bx = Math.min(x + r.w - 30, Math.round(W / 2 + n / k / 2) + 3), dip = form.typed && performance.now() - form.typed < 220 && !still ? 2 : 0; if (!painted) D('brush', input0() ? bx : x + r.w - 58, plateY + 60 + dip); }
    }
    D('pot', x + r.w - 20, Math.min(H - 40, top + 152)); g.fillStyle = '#5C3A26'; g.fillRect(x + r.w - 30, Math.min(H - 40, top + 152) + 33, 60, 5); g.fillStyle = '#B07A4F'; g.fillRect(x + r.w - 30, Math.min(H - 40, top + 152) + 33, 60, 1);
    snow(46, -10, 22, 200); edge(t, 1e9, 200, 1);
  }
  const input0 = () => { const i = layer.querySelector('.tn-op-in'); return i && i.value; };
  function nameForm(shown) {
    say.textContent = ''; if (sheet) { sheet.stop(); sheet = null; } seat.textContent = '';
    const have = game.state && game.state.name;
    if (shown) { form = { el: h('div', { class: 'tn-op-name' }, h('b', { class: 'tn-op-read' }, have && have !== '新来的' ? have : '')), width: () => -1 }; seat.appendChild(form.el); return; }
    skipB.hidden = true;
    const input = h('input', { class: 'tn-op-in', type: 'text', maxlength: '24', autocomplete: 'off', spellcheck: 'false', 'aria-label': '门牌上写什么名字', placeholder: '写上你的名字', value: String(window.TOWN_LOGIN || '').slice(0, 24) });
    const bad = h('p', { class: 'tn-op-bad', role: 'alert', hidden: true });
    const dice = h('button', { type: 'button', class: 'tn-step-b tn-op-dice', 'aria-label': '随便起一个' }, uiIcon('pix:dice'));
    const ok = button({ label: '就叫这个', icon: 'check', class: 'tn-op-ok', onClick: () => give() });
    const el = h('form', { class: 'tn-op-name', novalidate: true }, input, bad, h('div', { class: 'tn-op-acts' }, dice, ok));
    el.addEventListener('submit', (e) => { e.preventDefault(); give(); });
    /* 字有多宽：汉字算一格，字母数字算半格多；长名字小一号，保证写得进木牌 */
    const units = () => Math.max(1, [...input.value].reduce((n, c) => n + (c.charCodeAt(0) > 0x2e7f ? 1 : 0.6), 0)), fs = () => Math.min(26, Math.floor(212 / units()));
    form = { el, typed: 0, width: () => (input.value ? units() * fs() * k : 0) };
    const fit = () => input.style.setProperty('--fs', fs()); fit();
    input.addEventListener('input', () => { fit(); form.typed = performance.now(); bad.hidden = true; if (performance.now() - quietT > 90) { quietT = performance.now(); sfx('pencil'); } if (still) paintSafe(); });
    dice.addEventListener('click', () => { let n; do { n = NAMES[Math.floor(Math.random() * NAMES.length)]; } while (n === input.value); input.value = n; fit(); bad.hidden = true; form.typed = performance.now(); sfx('pencil'); input.focus({ preventScroll: true }); });
    seat.appendChild(el); later(still ? 0 : 420, () => { input.focus({ preventScroll: true }); try { input.setSelectionRange(input.value.length, input.value.length); } catch (e) { /* 没关系 */ } });
    if (o.onName) guard(o.onName);
    const no = (text) => { shakeAt = performance.now(); bad.textContent = text; bad.hidden = false; sfx('bad'); el.classList.remove('no'); void el.offsetWidth; el.classList.add('no'); input.focus({ preventScroll: true }); if (still) paintSafe(); };
    async function give() {
      if (busy || over || painted) return; const name = input.value.trim();
      if (!name) return no('还空着呢');
      busy = true; el.classList.add('busy'); let r = null;
      try { r = await Promise.race([game.act({ type: 'set_name', name, quiet: true }), new Promise((no) => later(8000, () => no(null)))]); } catch (e) { r = null; }     /* 8 秒没回音也不干等 */
      busy = false; el.classList.remove('busy'); if (over) return;
      if (!r || !r.ok) {
        const e = r && r.error, code = e && e.code;
        /* 名字不行就换一个；是网络或别的毛病，试两回还不成就先放人进去玩（名字以后在衣柜里还能写） */
        if (code !== 'bad_name') { wrong++; if (code === 'name_locked' || wrong >= 2) return go('dawn'); return no('没写上，再试一下'); }
        return no('这个不能用，换一个');
      }
      painted = true; input.blur(); el.classList.add('ok'); sfx('nail'); later(720, () => go('dawn'));
    }
    form.give = give;
  }

  /* ================================================================ 往下走 */
  function go(id) {
    if (over) return; const S = SHOTS[id]; if (!S) return end();
    if (sheet && id !== 'letter') { sheet.stop(); sheet = null; } if (id !== nameShot) form = null; if (id !== nameShot) seat.textContent = '';
    shot = id; st = 0; cued = 0; say.textContent = ''; say.classList.remove('on'); layer.dataset.shot = id; api.shot = id;
    if (S.enter) S.enter(); if (still) { paintSafe(); clearTimeout(go.t); if (S.dur < 1e8) { go.t = setTimeout(() => guard(step), id === 'letter' ? 9000 : id === 'dawn' ? 700 : 2600); timers.add(go.t); } }
  }
  function step() { const i = ORDER.indexOf(shot); if (i < 0 || i >= ORDER.length - 1) end(); else go(ORDER[i + 1]); }
  /** 点一下、空格、回车：快进一步。信是一句一句快进的 */
  function next() {
    if (over || !shot) return; if (clock < 250) return;
    if (shot === 'name' || shot === 'dawn') return;
    if (shot === 'letter' && !still) { if (!sheet.el.parentNode) { st = 560; return; } const i = sheet.shown; if (i < 4) { st = LINE_AT[i]; return; } }
    sfx('tick'); step();
  }
  function skip() { if (over || shot === 'name' || shot === 'dawn') return; sfx('tick'); if (replay) return end(); if (!A) return void (skip.want = true); go('name'); }
  function key(e) {
    e.stopPropagation(); if (game.sfx && game.sfx.wake) game.sfx.wake();
    if (e.isComposing || e.keyCode === 229) return;
    if (e.code === 'Escape') { e.preventDefault(); return skip(); }
    const t = e.target, typing = t && t.tagName === 'INPUT', btn = t && t.tagName === 'BUTTON' && layer.contains(t);
    if (e.code === 'Tab') { trap(e); return; }
    if (typing) { if (e.code === 'Enter' || e.code === 'NumpadEnter') { e.preventDefault(); if (!e.repeat && form && form.give) form.give(); } return; }
    if (btn && /^(Space|Enter)$/.test(e.code)) return;       /* 按钮自己会按 */
    /* 写门牌的时候光标不在框里：回车照样算写好了，别的键先把光标放回去 */
    if (shot === 'name') { if (/Enter$/.test(e.code)) { e.preventDefault(); if (!e.repeat && form && form.give) form.give(); } else { const i = layer.querySelector('.tn-op-in'); if (i && !e.metaKey && !e.ctrlKey && !e.altKey) i.focus({ preventScroll: true }); } return; }
    if (/^(Space|Enter|NumpadEnter|KeyE|ArrowRight)$/.test(e.code)) { e.preventDefault(); if (!e.repeat) next(); return; }
    if (!e.metaKey && !e.ctrlKey && !e.altKey && !/^F\d+$/.test(e.code)) e.preventDefault();
  }
  /** Tab 只在这一层里转 */
  function trap(e) { const L = [...layer.querySelectorAll('input, button')].filter((b) => !b.hidden); if (!L.length) { e.preventDefault(); return; } const i = L.indexOf(document.activeElement); e.preventDefault(); L[(i + (e.shiftKey ? -1 : 1) + L.length) % L.length].focus({ preventScroll: true }); }

  /* ================================================================ 每一帧 */
  function paint() {
    const S = SHOTS[shot]; if (!S) return; if (!A || !A.ok) { g.fillStyle = '#5C3A46'; g.fillRect(0, 0, W, H); if (form) { form.el.style.top = Math.round(H * 0.5 - 64) * k + 'px'; } if (shot !== 'dawn') return; }
    S.draw(still ? S.still || 1200 : st);
  }
  function paintSafe() { guard(paint); }
  function frame() {
    if (over) return; const now = performance.now(), dt = Math.max(0, Math.min(60, now - last)); last = now; raf = requestAnimationFrame(frame);
    guard(() => {
      if (!shot) return; const S = SHOTS[shot]; clock += dt; st += dt;
      while (S.cues && cued < S.cues.length && st >= S.cues[cued][0]) sfx(S.cues[cued++][1]);
      if (S.say && st >= S.sayAt && !say.textContent) { say.textContent = S.say; say.classList.add('on'); }
      if (still) { if (shot === 'dawn' && st > 700) end(); return; }
      if (st >= S.dur) return step(); paint();
    });
  }
  function fail(e) { console.warn('[ui] 开头没放成，直接进游戏：' + (e && (e.stack || e.message))); end(true); }
  function end(broke) {
    if (over) return; over = true; cancelAnimationFrame(raf); for (const t of timers) clearTimeout(t); clearInterval(watch);
    if (sheet) sheet.stop(); setModal(null); window.removeEventListener('resize', onSize); layer.remove(); tint.remove(); document.documentElement.classList.remove('tn-story-on'); release();
    try { if (wasFocus && wasFocus.isConnected && wasFocus.focus && wasFocus !== document.body) wasFocus.focus({ preventScroll: true }); else if (document.activeElement && document.activeElement !== document.body) document.activeElement.blur(); } catch (x) { /* 没关系 */ }
    if (o.onEnd) try { o.onEnd(!!broke); } catch (x) { console.warn(x); }
  }
  const onSize = () => guard(size); window.addEventListener('resize', onSize);
  setModal(key);
  skipB.addEventListener('click', (e) => { e.stopPropagation(); skip(); });
  layer.addEventListener('pointerdown', (e) => { e.stopPropagation(); if (game.sfx && game.sfx.wake) setTimeout(() => game.sfx.wake(), 0); if (e.target.closest('button, input, .tn-op-acts')) return; if (shot === 'name') { e.preventDefault(); const i = layer.querySelector('.tn-op-in'); if (i) i.focus({ preventScroll: true }); return; } e.preventDefault(); next(); });
  for (const n of ['click', 'pointerup', 'wheel', 'contextmenu']) layer.addEventListener(n, (e) => e.stopPropagation());
  /* 图一直取不到：不等了，直接写门牌（没有图也写得了） */
  const begin = (S) => guard(() => { if (over || shot) return; A = S || { ok: false, frames: {} }; clock = 0; last = performance.now(); if (!A.ok && replay) return end(); go(!A.ok || o.mode === 'name' || skip.want ? 'name' : ORDER[0]); });
  const watch = setInterval(() => { if (!document.hidden && performance.now() - last > 4000) { last = performance.now(); if (shot && shot !== 'name') guard(step); } }, 1000);
  const api = { end: () => end(), next, skip, go, shot: '', layer };
  guard(size); if (game.sfx && game.sfx.wake) game.sfx.wake();
  later(6000, () => begin(null));
  Promise.all([sheet2d('intro'), sheet2d('story')]).then(([S]) => begin(S), () => begin(null));
  raf = requestAnimationFrame(frame);
  return api;
}
