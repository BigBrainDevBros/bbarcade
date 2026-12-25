/* 上一个住户写的一张信纸：信纸和小画画在一块画布上，字在上面一句一句出来。
   开头剧情（opening.js）和信箱（story.js）用的是同一张。不是面板，不登记进 parts.js。
     const L = letterSheet(game, 'arrive');  L.el 摆进页面；L.next() 出下一句（没有了返回 false）；L.all() 全出来；L.stop() 收掉
   大小跟着 CSS 变量 --k（一格美术像素多大，默认 --u）。 */
import { h } from './core.js';
import { sheet2d, reduceMotion } from './sheet2d.js';

export const PAPER_W = 304, PAPER_H = 214;
const DRAW_MS = 620;                                           /* 一张小画从左到右画出来要多久 */
const ROWS = ['s_house', 's_turnip', 's_egg', 's_bell'];       /* 第一封：一句一张，左一张右一张 */
const BIG = { hatched: 'L_hatched', stars: 'L_stars', slime: 'L_slime', awake: 'L_awake' };
const at = (x, y, w) => ({ left: 'calc(' + x + ' * var(--k))', top: 'calc(' + y + ' * var(--k))', width: 'calc(' + w + ' * var(--k))' });

/* 信里那块门牌上的名字：牌子就那么宽，长名字小一号，再长就折成两行，写得全 */
function plate(name) {
  const units = Math.max(1, [...name].reduce((n, c) => n + (c.charCodeAt(0) > 0x2e7f ? 1 : 0.62), 0)), two = units > 11;
  return h('span', { class: ['tn-ls-plate', two && 'two'], style: { fontSize: 'calc(' + Math.min(8, 47 / (two ? units / 2 + 0.6 : units)).toFixed(2) + ' * var(--k))' }, 'aria-hidden': 'true' }, name);
}

export function letterSheet(game, id, o = {}) {
  const c = game.content.STORY.find((x) => x.id === id), still = reduceMotion(), big = BIG[id], n = c.text.length;
  const cv = h('canvas', { width: PAPER_W, height: PAPER_H, 'aria-hidden': 'true' }), g = cv.getContext('2d'); g.imageSmoothingEnabled = false;
  const step = n > 3 ? 22 : n > 2 ? 26 : 32, y0 = big ? (n > 3 ? 101 : 108) : 0;
  const lines = c.text.map((t, i) => h('p', { class: ['tn-ls-l', !big && (i % 2 ? 'r' : 'l')], style: big ? at(20, y0 + i * step, 264) : at(i % 2 ? 24 : 94, 22 + i * 48, 188) }, t));
  const name = id === 'awake' && game.state && game.state.name ? plate(game.state.name) : null;
  const el = h('div', { class: ['tn-ls', big ? 'big' : 'rows'] }, cv, name, lines);
  /* 画：谁、摆哪、从什么时候开始画 */
  const pics = big ? [{ f: big, x: 86, y: 12, from: null }] : ROWS.map((f, i) => ({ f, x: i % 2 ? 220 : 24, y: 11 + i * 48, from: null }));
  const star = { f: 'sign', x: big ? 270 : 142, y: big ? 182 : 188, from: null };
  let S = null, raf = 0, shown = 0, dead = false;
  function paint(now) {
    raf = 0; if (dead || !S) return;
    if (!S.ok) { g.fillStyle = '#F7E8C6'; g.fillRect(2, 2, PAPER_W - 4, PAPER_H - 4); return; }
    let more = false;
    g.clearRect(0, 0, PAPER_W, PAPER_H); S.draw(g, 'paper', 0, 0);
    for (const p of [...pics, star]) {
      if (p.from === null) continue; const r = S.frames[p.f], k = still ? 1 : Math.min(1, Math.max(0, (now - p.from) / DRAW_MS)); if (k < 1) more = true;
      const w = Math.round((r.w + 6) * k);
      for (let y = 0; y < r.h; y += 2) { const e = Math.max(0, Math.min(r.w, w - ((y * 7) % 11) * (k < 1 ? 1 : 0))); if (e > 0) g.drawImage(S.img, r.x, r.y + y, e, Math.min(2, r.h - y), p.x, p.y + y, e, Math.min(2, r.h - y)); }
    }
    if (o.pin) S.draw(g, 'pin', PAPER_W / 2 - 6, 2);
    if (name) name.classList.toggle('on', pics[0].from !== null && (still || now - pics[0].from > DRAW_MS * 0.9));
    if (more) raf = requestAnimationFrame(paint);
  }
  const kick = () => { if (!raf && !dead) raf = requestAnimationFrame(paint); };
  const L = {
    el, n, get shown() { return shown; }, get done() { return shown >= n; },
    /** 出下一句 */
    next() {
      if (shown >= n) return false; const now = performance.now();
      if (big) { if (pics[0].from === null) pics[0].from = now; } else pics[shown].from = now;
      lines[shown].classList.add('on'); shown++; if (shown >= n) star.from = now + (still ? 0 : 500);
      kick(); return true;
    },
    all() { let more = false; while (L.next()) more = true; return more; },
    stop() { dead = true; cancelAnimationFrame(raf); },
  };
  sheet2d('story').then((s) => { S = s; kick(); if (o.onReady) o.onReady(); });
  return L;
}
