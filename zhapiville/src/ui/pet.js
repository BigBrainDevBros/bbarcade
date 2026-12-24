/* 小动物（'pet' 面板，点自家门口的窝打开）：
   上半边是一张会动的小画：窝、蛋、几颗爱心（亮了几颗就是多热）、排着队的蛋、带在身边的那只；
   下半边是收藏册：24 格，没孵出来的只有影子，点一下带出门，再点一下留在家。
   破壳的画面也在这里：听到规则的 hatch 事件就放（谁发起的都一样），按任意键跳过。
   数字和规则在 rules/pet.js，门口的蛋和跟在身后的小动物在 world/pets.js。
   给别的文件用：petIcon(帧名, 边长) 一张小图（种子铺卖蛋也用它）。 */
import { h, openPanel, button, coins, sfx, tooltip, useCss, hold, uiRoot } from './core.js';
import { sheet2d, rays, reduceMotion } from './sheet2d.js';

export function petCss() { useCss('tn-pt-css', new URL('./panels-pet.css?v=bc2cce41783a', import.meta.url).href); }
const at = (S, g, name, x, y, o) => { const f = S.frames[name]; if (f) S.draw(g, name, x - (f.ax ?? f.w >> 1), y - (f.ay ?? f.h - 1), o); return f; };   // 按脚底放
/** 图集里的一帧，放在 size×size 的小画布正中（按 --u 放大；scale 给 'half' 就小一号） */
export function petIcon(frame, size = 16, o = {}) {
  const cv = h('canvas', { width: size, height: size, class: ['tn-pt-ico', o.half && 'half'], style: { '--n': size }, 'aria-hidden': 'true' }), g = cv.getContext('2d');
  g.imageSmoothingEnabled = false;
  sheet2d('pets').then((S) => { const f = S.frames[frame]; if (f) S.draw(g, frame, (size - f.w) / 2, o.foot ? size - f.h - o.foot : (size - f.h) / 2, o.sil ? { sil: o.sil } : null); });
  return cv;
}
const petName = (game, id, c) => { const p = game.content.PETS[id]; return p ? (c === p.c - 1 ? '闪亮的' : '') + p.name : ''; };
const CONF = ['#F5CB52', '#FFFFFF', '#E5677D', '#8CCBEE', '#7CC36A', '#C3BAE8'];
const ease = (u) => 1 - Math.pow(1 - Math.max(0, Math.min(1, u)), 3);

export default function register(ui, game) {
  petCss();
  const R = game.rules, C = game.content;
  ui.registerPanel('pet', () => {
    let st = null;
    const p = openPanel({ name: 'pet', title: '小动物', icon: 'home', width: 237, coins: false, live: true, cls: 'tn-pt', render: (body) => { const keep = st ? st.stop() : null; st = mount(body, keep); }, onClose: () => { if (st) st.stop(); } });
    const ic = p.head.querySelector('.tn-picon'); if (ic) { ic.textContent = ''; ic.appendChild(petIcon('item_pet_cat_0')); }
    return p;
  });
  game.on('events', (list) => { const e = Array.isArray(list) && list.find((x) => x.type === 'hatch'); if (e) hatchShow(game, e); });

  /* ================================================================ 收藏册 */
  const W = 215, H = 64, NX = 40, NY = 57;
  function mount(body, keep) {
    const v = R.petView(game.state, game.now()), still = reduceMotion(), t00 = keep ? keep.t : performance.now();
    let dead = false, raf = 0, A = null, P = null, last = performance.now(), joy = keep ? keep.joy : 0, over = false;
    const bits = keep ? keep.bits : [];
    const cv = h('canvas', { width: W, height: H, class: 'tn-pt-cv', 'aria-hidden': 'true' }), g = cv.getContext('2d'); g.imageSmoothingEnabled = false;
    const e = v.egg, act = e && e.ready ? 'hatch' : v.canPat ? 'pat' : null;
    async function touch() {
      if (act === 'hatch') { await game.act({ type: 'egg_hatch' }); return; }
      if (act !== 'pat') { sfx('pop'); joy = performance.now(); return; }
      joy = performance.now(); puff(NX, NY - 36, 7);
      await game.act({ type: 'egg_pat' });
    }
    const eggB = e ? h('button', { type: 'button', class: 'tn-pt-egg', 'aria-label': act === 'hatch' ? '破壳' : '摸摸蛋', dataset: { key: 'egg' }, onClick: touch }) : null;
    if (eggB) { eggB.addEventListener('pointerenter', () => { over = true; }); eggB.addEventListener('pointerleave', () => { over = false; }); }
    const say = h('div', { class: 'tn-pt-say' }, e ? null : h('b', null, '明天又会有一颗蛋'),
      act ? button({ label: act === 'hatch' ? '破壳' : '摸一摸', small: true, class: act === 'hatch' ? 'tn-pt-go' : '', onClick: touch }) : null);
    body.append(h('div', { class: 'tn-inset tn-pt-scene' }, h('div', { class: 'tn-pt-in' }, cv, eggB, say)));

    /* 24 格 */
    const book = h('div', { class: 'tn-pt-book' });
    for (let c = 0; c < 3; c++) for (const id of Object.keys(C.PETS)) {
      const i = v.own.findIndex((o) => o.id === id && o.c === c), on = i >= 0 && i === v.i, shiny = c === C.PETS[id].c - 1;
      const cell = h('button', { type: 'button', class: ['tn-slot', 'tn-pt-cell', on && 'on', i < 0 && 'no'], dataset: { key: id + c }, 'aria-label': i < 0 ? '还没孵出来' : petName(game, id, c) + (on ? '，带在身边' : ''), 'aria-pressed': on ? 'true' : 'false' },
        petIcon('pet_' + id + '_' + c + (on ? '_joy' : '_sit'), 24, { foot: 2, sil: i < 0 ? '#DBC294' : null }), shiny ? petIcon('glint_1', 5) : null);
      tooltip(cell, i < 0 ? '还没孵出来' : on ? petName(game, id, c) + '，点一下留在家' : petName(game, id, c) + '，点一下带出门');
      cell.addEventListener('click', async () => { if (i < 0) { sfx('tick'); return; } sfx('pop'); await game.act({ type: 'pet_out', i: on ? -1 : i }); });
      book.appendChild(cell);
    }
    body.append(book);

    /* ---------- 上面那张小画 ---------- */
    function puff(x, y, n) { for (let i = 0; i < n; i++) bits.push({ x: x - 14 + Math.random() * 28, y: y + Math.random() * 14, v: 13 + Math.random() * 14, t: -i * 0.07, life: 0.8 + Math.random() * 0.5, ph: Math.random() * 6 }); }
    function ground() {
      g.fillStyle = '#86CB72'; g.fillRect(0, 0, W, H);
      g.fillStyle = '#79BF67'; for (let i = 0; i < 46; i++) { const x = (i * 53) % W, y = 14 + ((i * 29) % (H - 16)); g.fillRect(x, y, 2, 1); g.fillRect(x + 1, y - 1, 1, 1); }
      g.fillStyle = '#9BD886'; for (let i = 0; i < 24; i++) g.fillRect((i * 71 + 9) % W, 16 + ((i * 37) % (H - 18)), 1, 1);
      if (!P.ok) return;
      for (let x = 8; x < W + 16; x += 16) at(P, g, 'fence_h', x, 12);
      at(P, g, 'bush', 8, 18); at(P, g, 'bush', W - 6, 19); at(P, g, 'deco_flower_a', 84, 21); at(P, g, 'deco_flower_b', 206, 60); at(P, g, 'deco_grass_a', 130, 20); at(P, g, 'deco_flower_a', 5, 60); at(P, g, 'deco_grass_a', 156, 60); at(P, g, 'deco_pebble', 158, 24);
    }
    function shade(x, y, w) { g.fillStyle = 'rgba(38,66,40,.28)'; g.fillRect(Math.round(x - w / 2) + 2, y - 1, w - 4, 3); g.fillRect(Math.round(x - w / 2), y, w, 1); }
    function paint() {
      if (dead) return; const now = performance.now();
      const t = (now - t00) / 1000, dt = Math.min(0.05, (now - last) / 1000); last = now;
      ground();
      shade(NX, NY + 1, 60); at(A, g, 'nest_big', NX, NY);
      if (e) {
        const k = e.warm / e.need, br = still ? 0.7 : 0.5 + 0.5 * Math.sin(t * (e.ready ? 5 : 1.8));
        if (e.warm > 0) { const s = A.frames.glow_2; A.draw(g, 'glow_2', NX - s.ax, NY - 24 - s.ay, { a: (0.4 + 0.6 * k) * (0.6 + 0.4 * br) }); }
        const T = e.ready ? 1.4 : k > 0.55 ? 3.4 : 6, wig = !still && ((t % T) < (e.ready ? 0.7 : 0.4) || now - joy < 650), s = Math.floor(t * 11) % 4;
        const n = wig ? (s === 0 ? 'l' : s === 2 ? 'r' : e.ready ? 'c2' : '0') : e.ready ? 'c1' : '0';
        if (over && act) { for (const [a, b] of [[-1, 0], [1, 0], [0, -1]]) at(A, g, 'show_' + e.kind + '_' + n, NX + a, NY - 7 + b, { sil: '#FFF6CF' }); }
        at(A, g, 'show_' + e.kind + '_' + n, NX, NY - 7);
        at(A, g, 'nest_big_front', NX, NY);
        /* 爱心：亮了几颗就是多热 */
        const per = e.need > 6 ? Math.ceil(e.need / 2) : e.need;
        for (let i = 0; i < e.need; i++) { const x = 78 + (i % per) * 10, y = 24 + Math.floor(i / per) * 9, on = i < e.warm, hop = on && !still ? Math.round(Math.max(0, Math.sin(t * 2.4 - i * 0.45)) * (e.ready ? 2 : 0.8)) : 0; A.draw(g, on ? 'warm_on' : 'warm_off', x, y - hop); }
      } else at(A, g, 'nest_big_front', NX, NY);
      /* 排着队的蛋 */
      v.next.forEach((k, i) => { const x = 122 + i * 13; shade(x, NY + 1, 12); at(A, g, 'egg_' + k + '_' + (!still && (t + i * 0.7) % 5 < 0.12 ? 'l' : '0'), x, NY); });
      /* 带在身边的 */
      if (v.out) {
        const x = 185, hop = still ? 0 : Math.max(0, Math.sin(t * 5)) * ((t % 4.2) < 1.26 ? 5 : 0), n = 'big_' + v.out.id + '_' + v.out.c + (hop > 0 ? '_joy' : '_sit');
        shade(x, NY + 1, hop > 2 ? 22 : 28); at(A, g, n, x, NY - Math.round(hop));
        if (v.out.c === C.PETS[v.out.id].c - 1 && !still) { const s = Math.floor(t * 2); A.draw(g, 'glint_' + (Math.floor(t * 8) % 3), x - 16 + ((s * 13) % 30), NY - 32 + ((s * 17) % 28)); }
      }
      for (let i = bits.length - 1; i >= 0; i--) { const b = bits[i]; b.t += dt; if (b.t < 0) continue; b.y -= b.v * dt; if (b.t > b.life) { bits.splice(i, 1); continue; } A.draw(g, b.t < 0.12 || b.t > b.life - 0.2 ? 'pat_0' : 'pat_1', b.x + Math.sin(b.t * 5 + b.ph) * 2, b.y); }
      raf = requestAnimationFrame(paint);
    }
    Promise.all([sheet2d('pets'), sheet2d('props')]).then(([a, p]) => { A = a; P = p; if (!dead && A.ok) { last = performance.now(); paint(); } });
    return { stop() { dead = true; cancelAnimationFrame(raf); return { t: t00, joy, bits }; } };
  }
}

/* ==================================================================== 破壳
   0 出现 → 晃一下裂一道 → 再晃裂一圈 → 光漏出来 → 上半壳飞走，小家伙从壳里冒出头 → 跳到你面前。约 3 秒，按任意键跳到最后，再按一下关掉。 */
const SW = 240, SH = 180, CX = SW / 2, SNY = 114, PAN = 52;      /* PAN：它跳出来时画面跟着它往右挪多少 */
const T1 = 750, T2 = 1450, T3 = 2050, OPEN = 2500, OUT = 3400, LAND = 3800, END = 8200;
let showing = null;
export function hatchShow(game, ev) {
  petCss();
  if (showing) showing();
  const still = reduceMotion(), key = ev.id + '_' + ev.c, name = petName(game, ev.id, ev.c), shiny = !!ev.shiny;
  const cv = h('canvas', { width: SW, height: SH, class: 'tn-pt-hcv', 'aria-hidden': 'true' }), g = cv.getContext('2d'); g.imageSmoothingEnabled = false;
  const label = h('div', { class: ['tn-pt-name', shiny && 'shiny'] }, h('b', null, name), ev.isNew ? null : coins(game.content.PET.again));
  const layer = h('div', { class: 'tn-pt-show', role: 'dialog', 'aria-label': name, tabindex: '-1' }, h('div', { class: 'tn-pt-stage' }, cv, label));
  const release = hold(), before = document.activeElement;
  uiRoot().appendChild(layer); layer.focus({ preventScroll: true });
  let A = null, raf = 0, t0 = performance.now(), last = t0, over = false, step = 0, bornAt = t0; const bits = [];
  if (still) t0 -= LAND + 200;

  const burst = (n, x, y, v, up) => { for (let i = 0; i < n; i++) { const a = Math.random() * Math.PI * 2, q = v * (0.35 + Math.random()); bits.push({ x, y, vx: Math.cos(a) * q, vy: Math.sin(a) * q * 0.8 - up, c: CONF[i % CONF.length], t: 0, life: 0.9 + Math.random() * 1.1, big: Math.random() < 0.4, ph: Math.random() * 6 }); } };
  const shell = (n, x, y) => { const c = ev.kind === 'gold' ? ['#FBD457', '#DDA03A'] : ev.kind === 'star' ? ['#7F7BC8', '#B9B4F0'] : ['#FFF1D6', '#E8CDA0']; for (let i = 0; i < n; i++) bits.push({ x: x - 10 + Math.random() * 20, y, vx: (Math.random() - 0.5) * 60, vy: -20 - Math.random() * 40, c: c[i % 2], t: 0, life: 0.6 + Math.random() * 0.4, big: true, ph: 0 }); };
  function beats(ms) {          /* 到点了响一声、掉点壳渣 */
    const go = (k, at, fn) => { if (step < k && ms >= at) { step = k; if (!still) fn(); } };
    go(1, 60, () => sfx('open')); go(2, T1, () => { sfx('rattle'); shell(4, CX, SNY - 26); }); go(3, T2, () => { sfx('rattle'); shell(8, CX, SNY - 26); }); go(4, T3, () => { sfx('rattle'); shell(10, CX, SNY - 26); });
    go(5, OPEN, () => { sfx('unwrap'); burst(46, CX, SNY - 28, 105, 40); shell(12, CX, SNY - 28); }); go(6, OUT, () => sfx('pop')); go(7, LAND, () => { sfx(shiny ? 'giant' : 'levelup'); burst(shiny ? 40 : 16, CX, SNY + 6, 70, 34); });
    layer.classList.toggle('named', ms >= LAND - 120);
  }
  function shade(x, y, w, a) { g.fillStyle = 'rgba(20,14,24,' + a + ')'; g.fillRect(Math.round(x - w / 2) + 3, y - 1, w - 6, 4); g.fillRect(Math.round(x - w / 2), y, w, 2); }
  function paint() {
    if (over) return;
    const now = performance.now(), ms = now - t0, t = now / 1000, dt = Math.min(0.05, (now - last) / 1000); last = now;
    if (ms > END + (shiny ? 1500 : 0)) return close();
    beats(ms);
    g.clearRect(0, 0, SW, SH);
    const open = ms >= OPEN, grow = open ? Math.min(1, (ms - OPEN) / 500) : ms > T2 ? 0.14 + 0.3 * ((ms - T2) / (OPEN - T2)) : 0, walk = Math.max(0, Math.min(1, (ms - OUT) / (LAND - OUT))), cam = Math.round(PAN * ease(walk)), NX = CX - cam, cy = SNY - 28 + Math.round(18 * ease(walk));
    if (grow > 0) rays(g, SW, SH, CX, cy, shiny && open ? 18 : 14, still ? 0 : t * 0.3, 16 + 64 * grow, shiny ? ['#FFFFFFE0', '#FFF1A8C0', '#FFD45CA0', '#F9A9C080', '#B9A8F060'] : ['#FFF6CFC0', '#FFE28A98', '#F5CB5268', '#F5CB5238', '#F5CB5218']);
    const pop = Math.min(1, ms / 260), ny = SNY + Math.round((1 - ease(pop)) * 30);
    shade(NX, ny - 1, 58, 0.34); at(A, g, 'nest_big', NX, ny);
    if (!open) {
      /* 三回：每回晃得更厉害，歇一口气，再晃 */
      const n = ms < T1 ? '0' : ms < T2 ? 'c1' : ms < T3 ? 'c2' : 'c3', seg = ms < T1 ? [280, T1] : ms < T2 ? [T1 + 260, T2] : ms < T3 ? [T2 + 180, T3] : [T3, OPEN], on = ms > seg[0] && ms < seg[1], amp = ms < T1 ? 1 : ms < T2 ? 2 : 3;
      const dx = on ? Math.round(Math.sin(t * 42) * amp) : 0, up = on ? Math.abs(Math.round(Math.sin(t * 21) * (amp - 1))) : 0;
      at(A, g, 'show_' + ev.kind + '_' + (n === '0' && on ? (dx < 0 ? 'l' : dx > 0 ? 'r' : '0') : n), CX + dx, ny - 7 - up);
      if (ms > T3) at(A, g, 'show_' + ev.kind + '_c3', CX + dx, ny - 7 - up, { sil: '#FFFFFF', a: Math.min(0.95, ((ms - T3) / (OPEN - T3)) ** 2) });
      at(A, g, 'nest_big_front', CX, ny);
    } else {
      const q = (ms - OPEN) / 1000, out = walk, rise = ease(q / 0.35), f = A.frames['big_' + key + '_d0'];
      const joyful = ms >= LAND && (still || Math.floor((ms - LAND) / 1250) % 2 === 0), hop = joyful && !still ? Math.abs(Math.sin((ms - LAND) / 208)) * 7 : 0;
      const shellY = ny - 7;
      if (out <= 0) {          /* 还在壳里：只露出半个身子，左看看右看看 */
        const peek = still ? 0 : ms > OPEN + 420 && ms < OPEN + 760 ? (Math.floor((ms - OPEN - 420) / 170) ? 2 : -2) : 0, y = shellY - 14 + Math.round((1 - rise) * 16);
        g.save(); g.beginPath(); g.rect(0, 0, SW, shellY - 6); g.clip(); at(A, g, 'big_' + key + '_d0', CX + peek, y); g.restore();
      }
      at(A, g, 'show_' + ev.kind + '_bot', NX, shellY); at(A, g, 'nest_big_front', NX, ny);
      /* 上半壳翻着飞出去，落在旁边 */
      const u = Math.min(1, q / 0.75), tx = NX + 100 * u, ty = shellY - 16 - Math.sin(u * Math.PI) * 58 + 46 * u * u;
      if (u >= 1) shade(NX + 100, SNY + 5, 28, 0.32); at(A, g, 'show_' + ev.kind + '_top', tx, ty);
      if (out > 0) {
        const y = shellY - 14 + (SNY + 14 - (shellY - 14)) * out - Math.sin(out * Math.PI) * 30 - hop;
        if (out >= 1) shade(CX, SNY + 14, 30 - Math.round(hop), 0.4);
        const pose = joyful || out < 1 ? '_joy' : '_d0';
        for (const [a, b] of [[-1, 0], [1, 0], [0, -1], [0, 1]]) at(A, g, 'big_' + key + pose, CX + a, Math.round(y) + b, { sil: shiny ? '#FFE28A' : '#FFF9EC' });
        at(A, g, 'big_' + key + pose, CX, Math.round(y));
        if (shiny) for (let i = 0; i < 3; i++) { const s = Math.floor(t * 2.2 + i / 3); A.draw(g, 'glint_' + (Math.floor(t * 8 + i) % 3), CX - 24 + ((s * 17 + i * 19) % 46), y - 34 + ((s * 23 + i * 11) % 36)); }
        if (ms > LAND && !still && Math.random() < dt * (shiny ? 14 : 5)) bits.push({ x: Math.random() * SW, y: -2, vx: 0, vy: 16 + Math.random() * 16, c: CONF[(Math.random() * CONF.length) | 0], t: 0, life: 6, big: Math.random() < 0.4, ph: Math.random() * 6, fall: true });
      } else if (f && q < 0.16) { const rr = 26 + q * 260; g.fillStyle = 'rgba(255,250,230,' + (0.9 * (1 - q / 0.16)).toFixed(2) + ')'; for (let y = -Math.floor(rr); y < rr; y += 2) { const w = Math.sqrt(rr * rr - y * y) | 0; g.fillRect(CX - w, cy + y, w * 2, 2); } }
    }
    for (let i = bits.length - 1; i >= 0; i--) {
      const b = bits[i]; b.t += dt; if (!b.fall) { b.vy += 130 * dt; b.vx *= 1 - 1.2 * dt; }
      b.x += (b.vx + (b.fall ? Math.sin(b.t * 5 + b.ph) * 8 : 0)) * dt; b.y += b.vy * dt; if (b.t > b.life || b.y > SH) { bits.splice(i, 1); continue; }
      g.fillStyle = b.c; g.fillRect(Math.round(b.x), Math.round(b.y), b.big ? 2 : 1, b.big && Math.sin(b.t * 11 + b.ph) < 0.4 ? 2 : 1);
    }
    raf = requestAnimationFrame(paint);
  }
  function close() {
    if (over) return; over = true; showing = null;
    cancelAnimationFrame(raf); clearTimeout(safety); window.removeEventListener('keydown', onKey, true);
    layer.classList.add('out'); setTimeout(() => layer.remove(), 170); release();
    try { if (before && before.isConnected && before.focus) before.focus({ preventScroll: true }); } catch (e) { /* 没关系 */ }
  }
  function skip() {
    const now = performance.now(); if (now - bornAt < 300) return;     /* 按 E 破壳的那一下别算进来 */
    if (now - t0 < LAND) { t0 = now - LAND; bits.length = 0; step = Math.max(step, 6); bornAt = now; } else close();
  }
  function onKey(e) { if (['Shift', 'Control', 'Alt', 'Meta'].includes(e.key)) return; e.preventDefault(); e.stopPropagation(); if (!e.repeat) skip(); }
  window.addEventListener('keydown', onKey, true);
  layer.addEventListener('pointerdown', (e) => { e.preventDefault(); e.stopPropagation(); skip(); });
  /* 图没取到、页面切到后台：到时间也一定会收掉，不会把人锁住 */
  const safety = setTimeout(close, 14000);
  showing = close;
  sheet2d('pets').then((S) => { if (over) return; if (!S.ok || !S.frames['big_' + key + '_d0']) { game.ui.toast('孵出了' + name, 'good'); return close(); } A = S; const d = performance.now() - last; t0 += d; last = performance.now(); raf = requestAnimationFrame(paint); });
  return close;
}
