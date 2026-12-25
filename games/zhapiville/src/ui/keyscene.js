/* 拿到钥匙：夜里锁着的房子 → 一把金钥匙落下来 → 开锁 → 门开了，窗一盏一盏亮，烟囱冒烟 → 雪地里立起写着自己名字的门牌。
   playKeys(game, { town, slot, onEnd }) → { end, next, shot }
   房子、雪地、灯用开头剧情的 intro.png（同一间房子、同一种染色），叠上去的在 keys.png（tools/zv-key-art）。
   一整张画布，1 美术像素放大整数倍；门牌上的字用网页的字。哪一步出了错都直接回到游戏。
   点一下、空格、回车：先快进到最后一幕，再按一下回镇上。开了“减少动态效果”的直接看最后一幕。 */
import { h, hold, sfx, button, setModal } from './core.js';
import { sheet2d, rays, reduceMotion } from './sheet2d.js';

/* 屋顶和门：和 opening.js 的 HOUSE、props.png 的 house_a … house_e 一样 */
const HOUSE = [['#C2544E', '#A06038'], ['#4F86C0', '#4A72A8'], ['#5C9C58', '#A06A3C'], ['#A8683C', '#DE8A3E'], ['#8A62A8', '#8E5A9A']];
/* 每件事什么时候发生（毫秒） */
const AT = { key: 500, fly: 2350, turn: 3000, fall: 3300, door: 3650, r: 4150, l: 4500, attic: 4850, board: 5350, text: 5850, end: 6300 };
const CUES = [[AT.key, 'crown'], [AT.fly, 'swing'], [AT.turn, 'nail'], [AT.fall, 'pop'], [AT.door, 'door'], [AT.r, 'star'], [AT.l, 'star'], [AT.attic, 'star'], [AT.board, 'plank'], [AT.text, 'partywin']];
const clamp = (v) => Math.max(0, Math.min(1, v)), out3 = (t) => 1 - (1 - clamp(t)) ** 3, io = (t) => { t = clamp(t); return t * t * (3 - 2 * t); };
const hash = (i) => { const x = Math.sin(i * 127.1 + 11.7) * 43758.5453; return x - Math.floor(x); };

export function playKeys(game, o) {
  const still = reduceMotion(), was = document.activeElement;
  const cv = h('canvas', { class: 'tn-kd-cv', 'aria-hidden': 'true' }), say = h('p', { class: 'tn-kd-say', 'aria-live': 'polite' });
  const layer = h('div', { id: 'keys', class: 'tn-kd', role: 'dialog', 'aria-label': '拿到钥匙了', tabindex: '-1' }, cv, say);
  document.body.append(layer); document.documentElement.classList.add('tn-story-on');
  const release = hold(), slot = o.slot || 0, tint = HOUSE[game.world && game.world.houseLook ? game.world.houseLook(slot, o.town) : slot % 5];
  let over = false, leaving = false, raf = 0, last = performance.now(), t = 0, cued = 0, W = 0, H = 0, k = 3, g = null, A = null, K = null, board = null, go = null;
  layer.focus({ preventScroll: true });

  function size() {
    const vw = window.innerWidth, vh = window.innerHeight;
    k = Math.max(1, Math.floor(Math.min(vh / 240, vw / 400))); W = Math.ceil(vw / k); H = Math.ceil(vh / k);
    cv.width = W; cv.height = H; g = cv.getContext('2d'); g.imageSmoothingEnabled = false; cv.style.width = W * k + 'px'; cv.style.height = H * k + 'px';
    layer.style.setProperty('--ck', k + 'px'); seat();
  }
  /* ---------- 摆在哪儿：左边房子，右边门牌 ---------- */
  const place = () => { const x = Math.round((W - 172 - 26 - 168) / 2), y = Math.round(Math.min(H * 0.74, H - 58)); return { hx: x, hy: y - 146, Y: y, bx: x + 198, by: y - 74 }; };
  function seat() {
    const p = place(); layer.style.setProperty('--sy', Math.max(6, Math.round(p.hy / 2 - 6)));
    if (say.dataset.n === '2') { say.style.left = p.bx * k + 'px'; say.style.width = 168 * k + 'px'; layer.style.setProperty('--sy', Math.max(6, p.by - 26)); }   // 后一句在门牌正上方，不压着烟囱的烟
    if (board) { board.style.left = p.bx * k + 'px'; board.style.top = (p.by + 6) * k + 'px'; }
    if (go) { go.style.left = p.bx * k + 'px'; go.style.width = 168 * k + 'px'; go.style.top = Math.min((p.by + 124) * k, window.innerHeight - 78) + 'px'; }
  }

  const cache = new Map();
  /** 灰的图染个色（和 opening.js 一样） */
  function tinted(S, f, color) {
    const key = f + color; if (cache.has(key)) return cache.get(key);
    const r = S.frames[f], c = document.createElement('canvas'); c.width = r.w; c.height = r.h; const q = c.getContext('2d'), put = () => q.drawImage(S.img, r.x, r.y, r.w, r.h, 0, 0, r.w, r.h);
    put(); q.globalCompositeOperation = 'multiply'; q.fillStyle = color; q.fillRect(0, 0, r.w, r.h); q.globalCompositeOperation = 'destination-in'; put(); cache.set(key, c); return c;
  }
  /** 两截雪地的接缝：上下各撒一层越来越稀的网点，看不出一条直线（和雪地本来的画法一样） */
  function seam() {
    const key = 'seam' + W; if (cache.has(key)) return cache.get(key);
    const B = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5], c = document.createElement('canvas'); c.width = W; c.height = 36; const q = c.getContext('2d');
    for (let y = 0; y < 36; y++) for (let x = 0; x < W; x++) { const p = (y + 0.5 + 5 * Math.sin(x / 46) + 3 * Math.sin(x / 17)) / 36, up = y < 18, b = (B[(y & 3) * 4 + (x & 3)] + 0.5) / 16; if (up ? b < p : b > p) { q.fillStyle = up ? '#6A83B6' : '#8CA4D0'; q.fillRect(x, y, 1, 1); } }
    cache.set(key, c); return c;
  }
  const strip = (f, off, y) => { const r = A.frames[f]; for (let x = -(off % r.w); x < W; x += r.w) g.drawImage(A.img, r.x, r.y, r.w, r.h, Math.round(x), Math.round(y), r.w, r.h); };
  const light = (S, f, x, y, a) => { if (a <= 0) return; g.save(); g.globalCompositeOperation = 'lighter'; S.draw(g, f, x, y, { a }); g.restore(); };
  /** 一格一格地亮 */
  const lit = (at, d = 260) => Math.round(clamp((t - at) / d) * 4) / 4;
  const blink = (x, y, seed) => { const q = (t / 1000 * 1.3 + hash(seed) * 3) % 3; if (q < 0.45) K.draw(g, 'kspark_' + Math.min(3, Math.floor(q * 9)), x - 5, y - 5); };
  /** 刚亮起来时迸一圈小星 */
  function burst(x, y, at, n = 8, r = 30) { const q = (t - at) / 520; if (q < 0 || q >= 1) return; for (let i = 0; i < n; i++) { const a = (i / n) * 6.283 + 0.3, d = 6 + r * out3(q); K.draw(g, 'kspark_' + Math.min(3, Math.floor(q * 4)), Math.round(x + Math.cos(a) * d) - 5, Math.round(y + Math.sin(a) * d * 0.8) - 5); } }
  function hero(f, x, y) { let s = null; try { s = game.world.charSprite(game.state.look, f); } catch (e) { s = null; } if (s) g.drawImage(s.canvas, s.x, s.y, s.w, s.h, Math.round(x - s.w / 2), Math.round(y - s.h + 2), s.w, s.h); }

  function draw() {
    const { hx, hy, Y, bx, by } = place(), dx = hx + 80, ly = hy + 126, s = t / 1000;
    /* 天、松林、雪地 */
    g.fillStyle = '#10152F'; g.fillRect(0, 0, W, H); { const r = A.frames.sky; g.drawImage(A.img, r.x, r.y, r.w, r.h, Math.round(W / 2 - 300), 0, r.w, r.h); if (r.w - 300 < W / 2) g.drawImage(A.img, r.x, r.y, r.w, r.h, Math.round(W / 2 - 300) + r.w, 0, r.w, r.h); }
    const mx = Math.round(W * 0.8), my = Math.max(4, Math.round(H * 0.06)); A.draw(g, 'moonglow', mx - 42, my - 42); A.draw(g, 'moon', mx, my);
    strip('hedge', 100, Y - 66);
    { /* 剧情那条雪地中间有电车轨道：跳过那几行，上下两半的颜色正好接得上 */
      const r = A.frames.yard; g.fillStyle = '#4D6498'; g.fillRect(0, Y, W, H);
      for (let x = -60; x < W; x += r.w) { g.drawImage(A.img, r.x, r.y, r.w, 50, x, Y, r.w, 50); g.drawImage(A.img, r.x, r.y + 68, r.w, r.h - 68, x, Y + 50, r.w, r.h - 68); }
      g.drawImage(seam(), 0, Y + 32); }
    for (const x of [hx - 100, hx - 190, hx - 280, hx + 176, hx + 266, hx + 356, hx + 446]) A.draw(g, 'fence', x, Y - 14);
    /* 房子 */
    const door = clamp((t - AT.door) / 320), open = t >= AT.door;
    A.draw(g, 'chimney', hx + 124, hy);
    A.draw(g, 'house', hx, hy);
    g.drawImage(tinted(A, 'house_door', tint[1]), hx + 59, hy + 93);
    if (!open) A.draw(g, 'house_trim', hx + 59, hy + 93);
    else { /* 门往里推：先露出一条，再全开 */
      const w = Math.max(6, Math.round(36 * io(door)) + 3), r = K.frames.doorway; g.drawImage(K.img, r.x, r.y, w, r.h, hx + 59, hy + 93, w, r.h);
      if (door >= 1) g.drawImage(tinted(K, 'doorleaf', tint[1]), hx + 59, hy + 93); else { g.fillStyle = '#FFFBE0'; g.fillRect(hx + 58 + w, hy + 100, 1, 50); }
    }
    g.drawImage(tinted(A, 'house_roof', tint[0]), hx, hy); A.draw(g, 'house_snow', hx, hy);
    for (const [f, at] of [['win_r', AT.r], ['win_l', AT.l], ['attic', AT.attic]]) { const a = lit(at), q = K.frames[f].at; if (a > 0) K.draw(g, f, hx + q[0], hy + q[1], { a }); }
    /* 光洒出来 */
    const fl = Math.sin(s * 9) + Math.sin(s * 13.7) > 0.9 ? 0.85 : 1;
    if (open) { light(A, 'glow_flat', dx - 90, Y + 4, door * fl); light(A, 'glow_m', dx - 60, hy + 70, door * 0.55 * fl); }
    light(A, 'glow_m', hx + 72, hy + 50, lit(AT.r) * 0.75); light(A, 'glow_m', hx - 23, hy + 50, lit(AT.l) * 0.75); light(A, 'glow_s', hx + 62, hy + 36, lit(AT.attic) * 0.9);
    burst(hx + 132, hy + 110, AT.r); burst(hx + 37, hy + 110, AT.l); burst(hx + 86, hy + 60, AT.attic, 10, 40);
    /* 烟囱冒烟 */
    if (t > AT.attic) for (let i = 0; i < 4; i++) { const q = ((s * 0.5 + i / 4) % 1), age = t - AT.attic - i * 500; if (age > 0) { const f = 'smoke_' + Math.min(3, Math.floor(q * 4)), r = K.frames[f]; K.draw(g, f, hx + 134 + Math.sin(q * 4 + i) * 3 + q * 12 - r.w / 2, hy - 4 - q * 40 - r.h / 2); } }
    A.draw(g, 'glow_flat', hx + 90, Y + 12, { a: 0.5 }); A.draw(g, 'glow_m', hx - 62, Y - 86, { a: 0.8 }); A.draw(g, 'lamp', hx - 15, Y - 50);
    /* 锁：开了就掉下来 */
    if (t < AT.fall + 420) {
      const f = t < AT.turn + 160 ? 'lock_big' : 'lock_big_open', r = K.frames[f], q = Math.max(0, (t - AT.fall) / 420), shake = t > AT.turn && t < AT.turn + 160 ? (Math.floor(t / 40) % 2 ? 1 : -1) : 0;
      if (q < 1) K.draw(g, f, dx - r.w / 2 + shake + q * 14, ly + 14 - r.h - 10 * Math.sin(q * 3.1) + q * q * 34, { a: q > 0.7 ? 0.5 : 1 });
      if (t < AT.key) blink(dx + 8, ly - 8, 3);
    }
    /* 主角：先仰头看钥匙，灯亮了转过来跳两下 */
    const hop = t > AT.r ? Math.abs(Math.sin((t - AT.r) / 170)) * (t < AT.board ? 5 : 0) : 0, hy2 = Y + 34;
    g.fillStyle = 'rgba(30,40,84,.35)'; g.fillRect(dx - 37, hy2 - 1, 16, 3); hero(t < AT.r ? 'idle_up_0' : 'idle_down_' + Math.floor(s * 2) % 4, dx - 29, hy2 - Math.round(hop));
    /* 钥匙：带着光从天上落下来，停一停，飞去开锁 */
    if (t > AT.key && t < AT.turn + 200) {
      const b = K.frames.key_big, u = K.frames.key_on, cx = Math.round(W / 2), cy = Math.round(H * 0.42), q = clamp((t - AT.key) / 700), y = cy - (cy + 40) * (1 - out3(q)) + Math.round(Math.sin(s * 4) * 2);
      if (t < AT.fly) {
        g.save(); g.globalAlpha = Math.round(q * 4) / 4 * 0.8; rays(g, W, H, cx, cy, 12, s * 0.35, 150, ['#FFF0A8AA', '#FFE28A77', '#FFD85C44', '#FFD85C1C']); g.restore();
        light(A, 'glow_m', cx - 60, y - 60, q); K.draw(g, 'key_big', cx - b.w / 2, y - b.h / 2); blink(cx - 34, y - 14, 1); blink(cx + 40, y + 8, 5); blink(cx - 8, y - 2, 9); burst(cx, cy, AT.key + 640, 12, 60);
      } else {
        const p = clamp((t - AT.fly) / (AT.turn - AT.fly)), e = io(p), x = cx + (dx - cx) * e, yy = cy + (ly - cy) * e - Math.sin(p * 3.14) * 26;
        for (let i = 1; i < 5; i++) { const e2 = io(clamp(p - i * 0.05)); K.draw(g, 'kspark_' + (i % 3), cx + (dx - cx) * e2 - 5, cy + (ly - cy) * e2 - Math.sin(clamp(p - i * 0.05) * 3.14) * 26 - 5); }
        if (p < 0.55) K.draw(g, 'key_on', x - u.w / 2, yy - u.h / 2);
        else { const turn = t < AT.turn ? 1 : Math.abs(Math.cos((t - AT.turn) / 200 * 3.14)), hh = Math.max(3, Math.round(u.h * turn)); g.drawImage(K.img, u.x, u.y, u.w, u.h, Math.round(x - u.w + 4), Math.round(yy - hh / 2), u.w, hh); }
      }
    }
    if (t >= AT.turn) burst(dx, ly, AT.turn + 100, 10, 34);
    /* 门牌从雪里立起来 */
    if (t > AT.board) { const q = (t - AT.board) / 420, up = q >= 1 ? 1 : 1 - (1 - clamp(q)) ** 2 + Math.sin(clamp(q) * 3.14) * 0.08, r = K.frames.board, n = Math.min(r.h, Math.round(r.h * up)); g.drawImage(K.img, r.x, r.y, r.w, n, bx, by + r.h - Math.round(r.h * up), r.w, n); if (q < 1) burst(bx + 84, by + 108, AT.board, 9, 70); else { blink(bx + 14, by + 12, 21); blink(bx + 150, by + 70, 25); } }
    /* 雪 */
    for (let i = 0; i < 90; i++) { const d = 0.35 + hash(i) * 0.65, x = ((hash(i * 3) * (W + 20) - 14 * d * s + Math.sin(s * 1.1 + i) * 5 * d) % (W + 20) + W + 20) % (W + 20) - 10, y = (hash(i * 7 + 1) * (H + 20) + 24 * d * s) % (H + 20) - 10; g.fillStyle = d > 0.72 ? '#FFFFFF' : d > 0.5 ? '#D6E4F6' : '#8CA4D0'; const z = d > 0.85 ? 2 : 1; g.fillRect(Math.round(x), Math.round(y), z, z); }
    const dark = still ? 0 : Math.round(clamp(1 - t / 420) * 6) / 6; if (dark) { g.fillStyle = 'rgba(11,15,34,' + dark + ')'; g.fillRect(0, 0, W, H); }
  }

  /* ---------- 字 ---------- */
  const town = () => { try { return game.content.townName(o.town); } catch (e) { return ''; } };
  function words() {
    if (t > AT.key + 500 && t < AT.fly + 200 ? say.dataset.n !== '1' : false) { say.dataset.n = '1'; say.textContent = '拿到钥匙了！'; say.classList.add('on'); }
    if (t > AT.fly + 200 && t < AT.board && say.classList.contains('on')) say.classList.remove('on');
    if (t > AT.text && !board) {
      const name = (game.state && game.state.name) || '', wide = [...name].reduce((n, c) => n + (c.charCodeAt(0) > 0x2e7f ? 1 : 0.6), 0);
      board = h('div', { class: 'tn-kd-board' }, h('b', { class: 'tn-kd-name' }, name + '的家'), h('span', { class: 'tn-kd-addr' }, town() + ' · ' + (game.world && game.world.homeLabel ? game.world.homeLabel(slot, o.town) : (slot + 1) + ' 号')));
      board.style.setProperty('--fs', Math.min(22, Math.floor(138 / Math.max(1, wide + 2))));
      say.dataset.n = '2'; say.textContent = '这间是你的家了'; say.classList.remove('on'); void say.offsetWidth; say.classList.add('on'); layer.appendChild(board); seat();
    }
    if (t > AT.end && !go) { go = h('div', { class: 'tn-kd-go' }, button({ label: '回家', icon: 'check', kind: 'primary', onClick: () => close() })); layer.appendChild(go); seat(); layer.dataset.done = '1'; const b = go.querySelector('button'); if (b) b.focus({ preventScroll: true }); }
  }
  function next() { if (over || leaving) return; if (t < 300 && !still) return; if (t < AT.end) { t = AT.end + 1; cued = CUES.length; sfx('partywin'); return; } close(); }
  function key(e) {
    e.stopPropagation(); if (e.metaKey || e.ctrlKey || e.altKey || /^F\d+$/.test(e.code)) return;
    e.preventDefault(); if (e.repeat) return;
    if (/^(Space|Enter|NumpadEnter|KeyE|Escape)$/.test(e.code)) next();
  }
  function frame() {
    if (over) return; raf = requestAnimationFrame(frame);
    const now = performance.now(); t += Math.max(0, Math.min(60, now - last)); last = now;
    try { while (cued < CUES.length && t >= CUES[cued][0]) sfx(CUES[cued++][1]); draw(); words(); } catch (e) { console.warn('[ui] 拿到钥匙没放成：' + (e && e.message)); end(); }
  }
  function close() { if (leaving || over) return; leaving = true; layer.classList.add('go'); setTimeout(end, still ? 0 : 480); }
  function end() {
    if (over) return; over = true; cancelAnimationFrame(raf); setModal(null); window.removeEventListener('resize', size); layer.remove(); document.documentElement.classList.remove('tn-story-on'); release();
    try { if (was && was.isConnected && was !== document.body && was.focus) was.focus({ preventScroll: true }); } catch (e) { /* 没关系 */ }
    if (o.onEnd) try { o.onEnd(); } catch (e) { console.warn(e); }
  }
  setModal(key); window.addEventListener('resize', size); size();
  layer.addEventListener('pointerdown', (e) => { e.stopPropagation(); if (e.target.closest('button')) return; e.preventDefault(); next(); });
  for (const n of ['click', 'pointerup', 'wheel', 'contextmenu']) layer.addEventListener(n, (e) => e.stopPropagation());
  Promise.race([Promise.all([sheet2d('intro'), sheet2d('keys')]), new Promise((r) => setTimeout(() => r([]), 6000))]).then(([a, b]) => {
    if (over) return; A = a; K = b;
    if (!A || !A.ok || !K || !K.ok) { end(); game.ui.toast('拿到钥匙了，这间是你的家！', 'good'); return; }     /* 图没取到：说一声就行，房子照样是他的 */
    if (still) { t = AT.end + 1; cued = CUES.length; } last = performance.now(); frame();
  });
  return { end, next, get t() { return t; } };
}
