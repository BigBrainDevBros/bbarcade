/* 圣诞树下拆礼物（'xmas' 面板，点圣诞树打开）。一个账号一份，三样里开出一样，今年 12 月底前都能来拆。
   开出哪样由后端说了算：game.backend.xmas = { view() → { phase, until, mine }, claim() → { ok, id } | { ok:false, error, id? } }。
   画面是一张 240×128 的像素小场景：挑一个盒子 → 盒子滑到中间一边晃一边等后端 → 盖子飞开、礼物升上来 → 名字和按钮。
   没连上时盒子晃两下又放回去，礼物还在；已经拆过的，看到的是当时那一样。 */
import { h, openPanel, itemIcon, button, itemName, errText, toast, sfx, useCss } from './core.js';
import { sheet2d, rays, reduceMotion } from './sheet2d.js';

const W = 240, H = 128, BOX = ['r', 'b', 'g'], BOX_NAME = ['红色', '蓝色', '绿色'];
const BX = (i) => 35 + 62 * i, BY = 72, MX = 97, MY = 74;      /* 三个盒子站哪儿；要拆的那个滑到哪儿 */
const SHAKE_MIN = 1500;                                          /* 至少晃这么久才开 */
const CONF = ['#F5CB52', '#FFFFFF', '#E5677D', '#8CCBEE', '#7CC36A', '#D9483B'];
const LAMP = ['#FF7B6B', '#FFE28A', '#8FD0FF', '#A8F08A'];
/* 每样礼物：大图、一句话 */
const GIFTS = {
  hat_santa:   { art: 'gift_hat',   line: '戴上它，走到哪儿雪花飘到哪儿。' },
  f_snowglobe: { art: 'gift_globe', line: '摆在家里，整间屋子都下雪。' },
  f_train:     { art: 'gift_train', line: '摆在家里，小火车一圈圈地跑。' },
};
const ease = (u) => 1 - Math.pow(1 - Math.max(0, Math.min(1, u)), 3);
const back = (u) => { u = Math.max(0, Math.min(1, u)); const c = 1.9; return 1 + (c + 1) * Math.pow(u - 1, 3) + c * Math.pow(u - 1, 2); };

export function xmasCss() { useCss('tn-x-css', new URL('./panels-xmas.css?v=635e3f526730', import.meta.url).href); }

export default function register(ui, game) {
  xmasCss();
  const api = () => (game.backend && game.backend.xmas) || null;
  const view = () => { try { return api() ? api().view() : { phase: 'over', mine: null }; } catch (e) { return { phase: 'over', mine: null }; } };

  ui.registerPanel('xmas', () => {
    let st = null;
    const p = openPanel({ name: 'xmas', title: '圣诞礼物', icon: 'gift', width: 262, coins: false, cls: 'tn-x', render: (body) => { if (st) st.stop(); st = mount(body); }, onClose: () => { if (st) st.stop(); } });
    return p;
  });

  function mount(body) {
    const v = view(), still = reduceMotion();
    /* 画到哪一步：idle 挑盒子 | shake 晃着等 | open 正在开 | show 开出来了 | mine 早就拆过 | shut 不在时间里 */
    let mode = v.mine ? 'mine' : v.phase === 'open' ? 'idle' : 'shut', t0 = performance.now(), pick = 1, hover = -1, gift = v.mine, dead = false, raf = 0, A = null, answer = null;
    let rattleAt = 0, last = t0;
    const bits = [], snow = [];
    const since = () => performance.now() - t0;
    const go = (m) => { mode = m; t0 = performance.now(); };

    const cv = h('canvas', { width: W, height: H, class: 'tn-x-cv', 'aria-hidden': 'true' });
    const g = cv.getContext('2d'); g.imageSmoothingEnabled = false;
    const hits = BOX.map((c, i) => {
      const b = h('button', { type: 'button', class: 'tn-x-hit', style: { left: 'calc(' + BX(i) + ' * var(--u))' }, 'aria-label': '拆' + BOX_NAME[i] + '盒子', dataset: { key: 'xbox' + i } });
      b.addEventListener('pointerenter', () => { hover = i; if (mode === 'idle') sfx('tick'); });
      b.addEventListener('pointerleave', () => { if (hover === i) hover = -1; });
      b.addEventListener('focus', () => { hover = i; }); b.addEventListener('blur', () => { if (hover === i) hover = -1; });
      b.addEventListener('click', () => start(i));
      return b;
    });
    const scene = h('div', { class: 'tn-inset tn-x-scene' }, h('div', { class: 'tn-x-in' }, cv, hits));
    const foot = h('div', { class: 'tn-x-foot', 'aria-live': 'polite' });
    body.append(scene, foot);
    footer();

    /* ---------- 画面下面 ---------- */
    function footer() {
      foot.textContent = '';
      const busy = mode === 'shake' || mode === 'open';
      for (const b of hits) { b.hidden = mode !== 'idle'; }
      foot.classList.toggle('busy', busy);
      if (mode === 'idle' || busy) {
        /* 三样可能开出来的，画给他看 */
        foot.append(h('div', { class: 'tn-x-three' }, (game.content.XMAS || { gifts: [] }).gifts.map((id) => h('span', { class: 'tn-x-one' }, h('span', { class: 'tn-inset' }, itemIcon(id)), h('b', null, itemName(id))))),
          h('div', { class: 'tn-x-say' }, h('b', null, '挑一个拆开'), h('span', { class: 'tn-muted' }, '每人一份，三样里开出一样'), h('span', { class: 'tn-muted' }, '12 月 31 日前都能来')));
      } else if (mode === 'shut') {
        foot.append(h('p', { class: 'tn-x-only' }, v.phase === 'soon' ? '12 月 1 日起，每人来拆一份。' : '今年的礼物都送完了。'));
      } else {
        const G = GIFTS[gift] || {}, have = ((game.state && game.state.inv) || {})[gift] > 0, fresh = mode === 'show';
        const say = h('div', { class: 'tn-x-say' }, h('b', { class: 'tn-x-name' }, (fresh ? '' : '你拆到了') + itemName(gift)), h('span', null, G.line || ''));
        const acts = h('div', { class: 'tn-x-acts' });
        if (have && gift === 'hat_santa') {
          say.append(h('span', { class: 'tn-muted' }, '也能拿去交易行卖；戴过就归你，不能再卖。'));
          acts.append(button({ label: '戴上', icon: 'hat', sound: 'buy', onClick: async () => { const r = await game.act({ type: 'wear', item: gift }); if (r && r.ok) { ui.close(); ui.toast('戴上了圣诞帽！想换的时候去衣柜', 'good'); } } }));
        } else if (have) say.append(h('span', { class: 'tn-muted' }, '也能拿去交易行，和别人换铜板。'));
        acts.append(button({ label: fresh ? '收进背包' : '好', kind: acts.childNodes.length ? 'plain' : null, onClick: () => ui.close() }));
        foot.append(say, acts);
      }
    }

    /* ---------- 拆 ---------- */
    function start(i) {
      if (mode !== 'idle') return;
      pick = i; answer = null; go('shake'); footer(); rattleAt = 0;
      const ask = Promise.resolve().then(() => api().claim()).catch(() => ({ ok: false, error: { msg: '没连上，礼物还在树下，再点一次' } }));
      const least = new Promise((ok) => setTimeout(ok, still ? 200 : SHAKE_MIN));
      Promise.all([ask, least]).then(([r]) => {
        if (r && r.ok) {
          gift = r.id;
          if (dead) { toast('圣诞礼物：' + itemName(r.id) + '，在背包里', 'good'); return; }
          go('open'); sfx('unwrap'); boom();
          setTimeout(() => { if (!dead) sfx('bells'); }, 260);
          setTimeout(() => { if (dead) return; go('show'); footer(); const b = foot.querySelector('button'); if (b) b.focus({ preventScroll: true }); }, still ? 0 : 1500);
        } else if (r && r.id) {                       /* 早就拆过了（换了台设备、重新开始玩的） */
          if (dead) return; gift = r.id; go('mine'); footer(); toast(errText(r), 'info');
        } else { if (dead) return; go('idle'); footer(); toast(errText(r), 'bad'); }
      });
    }
    function boom() { for (let i = 0; i < 70; i++) { const a = -Math.PI / 2 + (Math.random() - 0.5) * 2.2, v = 50 + Math.random() * 110; bits.push({ x: MX + 23 + (Math.random() - 0.5) * 20, y: MY + 14, vx: Math.cos(a) * v, vy: Math.sin(a) * v, c: CONF[i % CONF.length], t: 0, life: 1.6 + Math.random() * 1.6, big: Math.random() < 0.45, ph: Math.random() * 6 }); } }

    /* ---------- 一帧 ---------- */
    for (let i = 0; i < 46; i++) snow.push({ x: Math.random() * W, y: Math.random() * H, v: 7 + Math.random() * 13, ph: Math.random() * 6, big: Math.random() < 0.22 });
    function flakes(t, dt) {
      for (const f of snow) { f.y += f.v * dt; if (f.y > H) { f.y = -2; f.x = Math.random() * W; } g.fillStyle = f.big ? '#FFFFFF' : '#DCE8F5'; g.fillRect(Math.round(f.x + Math.sin(t * 0.8 + f.ph) * 4), Math.round(f.y), f.big ? 2 : 1, f.big ? 2 : 1); }
    }
    function lamps(t) { for (const [x, y, k] of A.meta.sceneLights || []) { const on = still || Math.floor(t * 1.6 + k) % 4 !== 0; if (!on) continue; g.fillStyle = LAMP[k % 4]; g.fillRect(x - 1, y, 3, 1); g.fillRect(x, y - 1, 1, 3); g.fillStyle = '#FFFFFF'; g.fillRect(x, y, 1, 1); } }
    function shadow(x, y, w, a) { g.fillStyle = 'rgba(40,58,96,' + a + ')'; g.fillRect(x + 3, y, w - 6, 3); g.fillRect(x + 1, y + 1, w - 2, 1); }
    function box(i, x, y, part, o) { A.draw(g, 'box_' + BOX[i] + '_' + part, x, y, o); }
    function giftArt(id, cx, cy, t, lit) {
      const G = GIFTS[id]; if (!G || !A.has(G.art)) return; const f = A.frames[G.art], x = Math.round(cx - f.w / 2), y = Math.round(cy - f.h / 2);
      if (lit) for (const [a, b] of [[-1, 0], [1, 0], [0, -1], [0, 1]]) A.draw(g, G.art, x + a, y + b, { sil: '#FFF6CF' });
      A.draw(g, G.art, x, y);
      if (still) return;
      if (id === 'f_snowglobe') { g.fillStyle = '#FFFFFF'; for (let k = 0; k < 9; k++) { const yy = (t * 9 + k * 7.3) % 27, xx = 19 + Math.sin(t * 1.2 + k * 2.4) * (13 - Math.abs(yy - 13) * 0.45); g.fillRect(x + Math.round(xx), y + 5 + Math.round(yy), 1, 1); } }
      if (id === 'f_train') for (let k = 0; k < 2; k++) { const u = (t * 0.9 + k * 0.5) % 1; A.draw(g, 'xpuff_' + Math.min(2, Math.floor(u * 3)), x + 11 + u * 9, y - 5 - u * 10, { a: 1 - u * 0.6 }); }
      if (id === 'hat_santa') for (let k = 0; k < 5; k++) { const u = (t * 0.45 + k * 0.2) % 1; g.fillStyle = '#FFFFFF'; g.fillRect(x + 4 + ((k * 13) % 44) + Math.round(Math.sin(t * 2 + k) * 2), y + 34 + Math.round(u * 16), k % 2 ? 1 : 2, k % 2 ? 1 : 2); }
      const s = Math.floor(t * 1.7); A.draw(g, 'xspark_' + (Math.floor(t * 8) % 3), x + ((s * 31) % f.w) - 3, y + ((s * 19) % f.h) - 3);
    }
    function dim(a) { g.fillStyle = 'rgba(18,24,52,' + a + ')'; g.fillRect(0, 0, W, H); }

    function paint(now) {
      if (dead) return;
      const dt = Math.min(0.05, (now - last) / 1000), t = now / 1000, ms = since(); last = now;
      g.imageSmoothingEnabled = false; g.clearRect(0, 0, W, H);
      A.draw(g, 'xmas_scene', 0, 0); if (A.ok) lamps(t);
      if (mode === 'idle' || (mode === 'shut' && v.phase === 'soon')) {
        BOX.forEach((c, i) => {
          const on = mode === 'idle' && hover === i, beat = (t * 0.7 + i / 3) % 1;
          /* 三个轮流轻轻蹦一下；指着哪个，哪个就跳起来 */
          const hop = still || mode === 'shut' ? 0 : on ? Math.round(Math.abs(Math.sin(t * 7)) * 5) : beat < 0.16 ? Math.round(Math.sin((beat / 0.16) * Math.PI) * 3) : 0;
          shadow(BX(i), BY + 45, 46, hop > 2 ? 0.22 : 0.34);
          if (on) for (const [a, b] of [[-1, 0], [1, 0], [0, -1], [0, 1]]) box(i, BX(i) + a, BY - hop + b, 'shut', { sil: '#FFF1A8' });
          box(i, BX(i), BY - hop, 'shut');
          if (on) A.draw(g, 'xspark_' + (Math.floor(t * 8) % 3), BX(i) + 2 + ((Math.floor(t * 2) * 17) % 40), BY - hop + ((Math.floor(t * 2) * 11) % 30));
        });
      } else if (mode === 'shake') {
        const u = still ? 1 : ease(ms / 420), k = Math.max(0, (ms - 420) / 1000);
        /* 另外两个退到雪里 */
        BOX.forEach((c, i) => { if (i !== pick && u < 1) { shadow(BX(i), BY + 45, 46, 0.34 * (1 - u)); box(i, BX(i), BY, 'shut', { a: 1 - u }); } });
        dim(0.34 * u);
        const amp = Math.min(3, 1 + k * 1.4), on = !still && k > 0 && (k * 2.2) % 1 < 0.62;
        const x = BX(pick) + (MX - BX(pick)) * u + (on ? Math.round(Math.sin(t * 46) * amp) : 0), y = BY + (MY - BY) * u - Math.round(Math.sin(Math.min(1, u) * Math.PI) * 14) - (on ? Math.abs(Math.round(Math.sin(t * 23) * amp)) : 0);
        if (on && now > rattleAt) { sfx('rattle'); rattleAt = now + 455; }
        if (k > 0) rays(g, W, H, MX + 23, MY + 16, 12, t * 0.5, 30 + Math.min(34, k * 26), ['#FFF1A860', '#F5CB5240', '#F5CB5220']);
        shadow(Math.round(x), MY + 45, 46, 0.4); box(pick, x, y, 'shut');
      } else if (mode === 'open' || mode === 'show' || mode === 'mine') {
        const s = mode === 'open' ? ms / 1000 : 9, up = back((s - 0.12) / 0.75), cx = MX + 23, cy = MY + 16 - 42 * (mode === 'open' ? up : 1), glow = mode === 'mine' ? 0.75 : 1;
        dim(mode === 'mine' ? 0.28 : 0.42);
        rays(g, W, H, cx, cy, 14, still ? 0 : t * 0.35, Math.min(110, 26 + s * 130) * glow, ['#FFF6CFB0', '#FFE28A90', '#F5CB5268', '#F5CB5238', '#F5CB5218']);
        if (mode === 'open' && s < 0.12) { g.fillStyle = 'rgba(255,250,225,' + (0.75 * (1 - s / 0.12)).toFixed(2) + ')'; g.fillRect(0, 0, W, H); }
        shadow(MX, MY + 45, 46, 0.4); box(pick, MX, MY, 'body');
        /* 盖子飞出去，落在旁边的雪地上 */
        const q = Math.min(1, s / 0.7), lx = MX + 58 * q, ly = MY - Math.sin(q * Math.PI) * 46 + 19 * q * q;
        if (q >= 1) shadow(MX + 58, MY + 45, 46, 0.3); box(pick, lx, ly, 'lid');
        /* 开的时候礼物先被盒子挡着，升过盒口才露全 */
        const bob = mode === 'open' || still ? 0 : Math.round(Math.sin(t * 2.1) * 2);
        g.save(); if (mode === 'open' && up < 0.75) { g.beginPath(); g.rect(0, 0, W, MY + 17); g.clip(); }
        giftArt(gift, cx, cy + bob, t, mode !== 'mine'); g.restore();
        if (mode === 'show' && !still && Math.random() < dt * 7) bits.push({ x: Math.random() * W, y: -2, vx: 0, vy: 18 + Math.random() * 16, c: CONF[(Math.random() * CONF.length) | 0], t: 0, life: 6, big: Math.random() < 0.45, ph: Math.random() * 6, fall: true });
      }
      for (let i = bits.length - 1; i >= 0; i--) {
        const b = bits[i]; b.t += dt; if (!b.fall) { b.vy += 120 * dt; if (b.vy > 26) b.vy = 26; b.vx *= 1 - 1.4 * dt; }
        b.x += (b.vx + Math.sin(b.t * 5 + b.ph) * 9) * dt; b.y += b.vy * dt; if (b.t > b.life || b.y > H) { bits.splice(i, 1); continue; }
        g.fillStyle = b.c; const flat = Math.sin(b.t * 11 + b.ph) > 0.2; g.fillRect(Math.round(b.x), Math.round(b.y), b.big ? 2 : 1, b.big && !flat ? 2 : 1);
      }
      flakes(t, still ? 0 : dt);
      raf = requestAnimationFrame(paint);
    }
    sheet2d('xmas').then((s) => { A = s; if (!dead) { last = performance.now(); raf = requestAnimationFrame(paint); } });
    return { stop() { dead = true; cancelAnimationFrame(raf); } };
  }
}
