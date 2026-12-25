/* 地名牌：走进另一个地方，顶上正中落下来一小幅画 + 一块写着地名的木牌，停一会儿自己走。不是面板，不挡点击。
   - 只在真的走进去了才亮：站在里头够一小会儿（DWELL）才算；在边界上来回踩、刚离开不久又回来（AGAIN 以内）都不亮。
     镇外的大路没有牌子；从屋里出来还是原来那个镇，也不亮；刚打开游戏站在自己镇上，也不用告诉他。
   - 顶上正中已经有别的卡（敲钟、你不在的时候、升级）、开着面板、在钓鱼、放着开头剧情：先等一等，等太久就算了。
   画是用游戏自己的房子、树、牌坊拼的，跟着钟点变天色；每个镇的几栋房子不一样。
   听 game.on('scene')，在哪儿看 world.place（'town:T1'）；从前的一张图一张图的版本没有 place，就用 scene 和 view 拼一个。 */
import { h, uiRoot, uiIcon, useCss, isOpen } from './core.js';
import { sheet2d, reduceMotion } from './sheet2d.js';
import { homeKey } from '../world/homekey.js';
import { streetName } from '../data/homes.js';
import { townPlan } from '../world/atlas.js';

const DWELL = 1100, AGAIN = 20e3, SHOW = 2800, LATE = 6000;
const NAME = { plaza: '广场', wild: '野外', wild2: '深林', wild3: '雪山' };
const kindOf = (key) => String(key || '').split(':')[0];

/** 该不该亮（纯计算）：每隔一会儿问一次 at(我在哪儿, 现在)，该亮了就返回那个地方的名字，亮过这一回就不再说 */
export function createTeller() {
  let cur = null, since = 0, told = true; const seen = new Map();   /* 每个地方最后一次待在里头是什么时候 */
  return {
    at(key, now) {
      if (!key || kindOf(key) === 'home') { if (cur) seen.set(cur, now); return null; }      /* 在屋里：还算在这个镇 */
      if (key !== cur) {
        const first = cur === null, last = seen.get(key);
        cur = key; since = now; told = first || !(NAME[kindOf(key)] || kindOf(key) === 'town' || kindOf(key) === 'street') || (last !== undefined && now - last < AGAIN);
      }
      if (now - since >= DWELL || told) seen.set(key, now);          /* 踩了一脚就退回去的，不算来过 */
      return !told && now - since >= DWELL ? key : null;
    },
    /** 亮过了 / 等太久不亮了 */
    done() { told = true; },
    waited: (now) => now - since,
  };
}

// ================================================================ 画：外框 116×48，里头 108×38
export const W = 116, H = 58;
const X0 = 4, Y0 = 4, SW = 108, SH = 38;
const INK = '#2B2228', GOLD = '#E5B565', BUTTER = '#FFE2A8', ORANGE = '#C46F2A';
const SKY = { day: ['#86C5EA', '#A6D8F2', '#CBEAF6', '#E9F6F4'], dusk: ['#7C74AE', '#C98AA0', '#F0AE84', '#FAD59A'], night: ['#1B2546', '#263560', '#364A7E', '#4A6298'] };
const HILL = { day: ['#9CCFB4', '#7DBE8C'], dusk: ['#A98BA0', '#8C8A78'], night: ['#2F4670', '#2A4A5C'] };
export const timeOf = (hour) => (hour < 5.2 || hour >= 19.4 ? 'night' : hour < 7 || hour >= 17.2 ? 'dusk' : 'day');
const rnd = (n) => { const x = Math.sin(n * 127.1 + 311.7) * 43758.5453; return x - Math.floor(x); };

/** 画一幅。key 'town:T2'；t 秒（会动的东西看它）；P、T：props、terrain 两张图（sheet2d） */
export function paintPlace(g, P, T, key, t, hour) {
  const kind = kindOf(key), n = Number((/\d+$/.exec(key) || [1])[0]) || 1, when = timeOf(hour), night = when === 'night';
  const px = (x, y, w, h_, c) => { g.fillStyle = c; g.fillRect(x, y, w, h_); };
  const put = (f, cx, foot, o) => { const r = P.frames[f]; if (r) P.draw(g, f, X0 + cx - Math.floor(r.w / 2), Y0 + foot - r.h, o); };
  const at = (fn) => { g.save(); g.beginPath(); g.rect(X0, Y0, SW, SH); g.clip(); fn(); g.restore(); };
  const hill = (base, amp, len, ph, c) => { for (let x = 0; x < SW; x++) { const y = Math.round(base - amp * (0.6 * Math.sin((x + ph) / len) + 0.4 * Math.sin((x + ph * 2) / len * 2.3))); px(X0 + x, Y0 + y, 1, SH - y, c); } };
  const cloud = (x, y, w) => { const c = night ? '#5C74A8' : when === 'dusk' ? '#FFE3C2' : '#FFFFFF', d = night ? '#46608F' : when === 'dusk' ? '#EBB59C' : '#D7EEF8'; px(X0 + x + 3, Y0 + y, w - 8, 2, c); px(X0 + x, Y0 + y + 2, w, 2, c); px(X0 + x + 2, Y0 + y + 4, w - 5, 1, d); };
  const ground = (f, y) => { for (let x = 0; x < SW; x += 16) for (let v = y; v < SH; v += 16) T.draw(g, f + '_15_' + 'abcd'[Math.floor(rnd(x + v + n) * 4)], X0 + x, Y0 + v); };
  const peak = (cx, top, half, snow) => {        /* 雪峰：左边迎光、右边背光，雪线是锯齿的 */
    const rock = night ? ['#42557F', '#34456C'] : when === 'dusk' ? ['#A98AA2', '#8A6F8E'] : ['#8FB2CC', '#6F93B4'], cap = night ? ['#A9BEE2', '#8099C6'] : when === 'dusk' ? ['#FFEBDD', '#E3B7BD'] : ['#FFFFFF', '#CFE6F4'];
    for (let y = 0; top + y < SH; y++) { const w = Math.floor(y * half / (SH - top)), edge = snow + [0, 2, 3, 1, -1, 1, 3, 2][(y * 3) & 7]; for (let x = -w; x <= w; x++) { const s = y < edge + ((x + 40) % 7 > 3 ? 2 : -2); px(X0 + cx + x, Y0 + top + y, 1, 1, (s ? cap : rock)[x > (y & 3) - 1 ? 1 : 0]); } }
  };

  g.clearRect(0, 0, W, H);
  at(() => {
    const sky = SKY[when], step = Math.ceil(SH * 0.8 / sky.length);
    sky.forEach((c, i) => { px(X0, Y0 + i * step, SW, SH, c); if (i) for (let x = i & 1; x < SW; x += 2) px(X0 + x, Y0 + i * step - 1, 1, 1, c); });      /* 两层之间隔一个点掺着，不是硬边 */
    if (night) for (let i = 0; i < 16; i++) { if (Math.floor(t * 2 + i) % 7) px(X0 + Math.floor(rnd(i + n) * SW), Y0 + Math.floor(rnd(i + 40) * 16), 1, 1, i % 3 ? '#B9C9EE' : '#FFF4DF'); }
    const drift = Math.floor(t * 2);
    if (kind === 'town' || kind === 'street') {
      cloud(8 + drift, 5, 20); cloud(72 + drift, 9, 16);
      hill(27, 4, 13, n * 17, HILL[when][0]); hill(31, 3, 9, n * 29 + 8, HILL[when][1]); ground('grass', 33);
      for (let x = 44; x < 66; x++) px(X0 + x, Y0 + 33, 1, SH, x === 44 || x === 65 ? '#C39468' : '#DDB483');
      const H_ = ['house_a', 'house_b', 'house_c', 'house_d', 'house_e'], a = (n - 1) % 5;
      put('tree_oak_a', 3, SH + 6); put(n & 1 ? 'tree_oak_b' : 'tree_pine', 55, SH - 6); put('tree_pine', 106, SH + 4);
      put(H_[a], 26, SH + 21); put(H_[(a + 2) % 5], 83, SH + 24); put('lamp', 54, SH + 9);
    } else if (kind === 'plaza') {
      cloud(4 + drift, 7, 18); cloud(84 + drift, 4, 18);
      hill(30, 3, 12, 20, HILL[when][1]); ground('paving', 34);
      put('tree_oak_a', 4, SH + 9); put('tree_oak_a', 104, SH + 9);
      put('flag_line', 24, 19 + (Math.floor(t * 2) & 1)); put('flag_line', 84, 19 + (Math.floor(t * 2 + 0.5) & 1)); put('market_hall', 54, SH + 35);
      put('lamp', 7, SH + 8); put('plaza_statue', 95, SH + 9);
    } else if (kind === 'wild') {
      cloud(12 + drift, 4, 18); cloud(80 + drift, 7, 20);
      hill(24, 5, 15, 4, HILL[when][0]); hill(29, 3, 10, 30, HILL[when][1]); ground('grass', 31);
      for (let x = 45; x < 63; x++) px(X0 + x, Y0 + 32, 1, SH, x === 45 || x === 62 ? '#C39468' : '#DDB483');
      put('tree_pine', 12, SH - 1); put('tree_oak_a', 25, SH + 6); put('tree_pine', 84, SH - 2); put('tree_oak_b', 98, SH + 5); put('bush_berry', 6, SH + 1); put('rock_big', 76, SH + 3);
      put('gate_wild', 54, SH + 9);
    } else if (kind === 'wild2') {
      px(X0, Y0, SW, SH, night ? '#16283A' : '#2C5A50'); px(X0, Y0 + 12, SW, SH, night ? '#1B3344' : '#376B5B'); px(X0, Y0 + 24, SW, SH, night ? '#21404C' : '#437D67');
      for (let i = 0; i < 9; i++) { const x = Math.floor(i * 13 + rnd(i) * 7), w = 3 + (i % 3); px(X0 + x, Y0, w, SH, night ? '#122030' : '#234A44'); }                                    /* 远处一根根树干 */
      if (!night) for (const [x, w] of [[30, 9], [47, 5], [70, 11]]) for (let y = 0; y < SH; y++) { g.globalAlpha = 0.2 * (1 - y / SH) + 0.05 * (Math.sin(t * 1.4 + x) + 1) / 2; px(X0 + x - (y >> 1), Y0 + y, w, 1, '#FFF1A8'); } g.globalAlpha = 1;
      ground('forest', 30);
      put('tree_hard', 6, SH + 12); put('tree_hard', 34, SH + 1); put('tree_hard', 78, SH); put('tree_hard', 103, SH + 13); put('gate_wild2', 56, SH + 9);
      put('mushroom_big', 24, SH + 3); put('fern', 88, SH + 2); put('fern', 15, SH + 6); put('log_moss', 84, SH + 9);
    } else {
      cloud(4 + drift, 12, 18); peak(12, 13, 34, 8); peak(98, 14, 30, 7); peak(30, 5, 34, 11); peak(82, 3, 36, 12); ground('snow', 32);
      put('tree_snow', 7, SH + 8); put('tree_snow', 102, SH + 6); put('rock_snow', 21, SH + 1); put('ruin_pillar', 91, SH + 8);
      put('gate_wild3', 54, SH + 10);
      for (let i = 0; i < 22; i++) { const y = (rnd(i) * SH + t * (7 + (i % 3) * 4)) % SH, x = (rnd(i + 50) * SW + Math.sin(t * 1.2 + i) * 3 + SW) % SW; px(X0 + Math.floor(x), Y0 + Math.floor(y), i % 5 ? 1 : 2, i % 5 ? 1 : 2, '#FFFFFF'); }
    }
    /* 天色盖在地上的东西上；夜里灯和窗子还亮着 */
    if (night) { g.globalAlpha = kind === 'wild2' ? 0.3 : 0.42; px(X0, Y0, SW, SH, '#1C2752'); g.globalAlpha = 1; } else if (when === 'dusk') { g.globalAlpha = 0.14; px(X0, Y0, SW, SH, '#E0703C'); g.globalAlpha = 1; }
    if (night) for (const [x, y] of kind === 'town' || kind === 'street' ? [[54, SH - 21]] : kind === 'plaza' ? [[7, SH - 22]] : []) { g.fillStyle = '#FFD977'; for (const [r, a] of [[11, 0.1], [8, 0.14], [5, 0.22]]) { g.globalAlpha = a; for (let v = -r; v <= r; v++) { const w = Math.floor(Math.sqrt(r * r - v * v)); g.fillRect(X0 + x - w, Y0 + y + v, w * 2 + 1, 1); } } g.globalAlpha = 1; px(X0 + x - 2, Y0 + y - 3, 5, 6, '#FFF1C4'); }
    if (kind === 'wild2') for (let i = 0; i < 7; i++) if (Math.sin(t * 2.4 + i * 2) > -0.2) { const x = X0 + 8 + Math.floor((rnd(i + 3) * 92 + Math.sin(t + i) * 4)), y = Y0 + 9 + Math.floor(rnd(i + 9) * 20 + Math.sin(t * 1.3 + i * 3) * 2); px(x, y, 1, 1, '#F6F3A2'); g.globalAlpha = 0.35; px(x - 1, y, 3, 1, '#D6F08A'); px(x, y - 1, 1, 3, '#D6F08A'); g.globalAlpha = 1; }      /* 萤火虫：自己会亮，盖在天色上头 */
    /* 上沿一道影子：画在框里头，不是贴在外面 */
    g.globalAlpha = 0.22; px(X0, Y0, SW, 1, INK); px(X0, Y0, 1, SH, INK); g.globalAlpha = 1;
  });
  /* ---- 画框：墨线、金边，四角削一格 ---- */
  const FW = SW + 8, FH = SH + 8, side = (x, y, w, h_, c) => px(x, y, w, h_, c);
  side(2, 0, FW - 4, 1, INK); side(2, FH - 1, FW - 4, 1, INK); side(0, 2, 1, FH - 4, INK); side(FW - 1, 2, 1, FH - 4, INK);
  for (const [x, y] of [[1, 1], [FW - 2, 1], [1, FH - 2], [FW - 2, FH - 2]]) px(x, y, 1, 1, INK);
  side(2, 1, FW - 4, 2, GOLD); side(2, FH - 3, FW - 4, 2, GOLD); side(1, 2, 2, FH - 4, GOLD); side(FW - 3, 2, 2, FH - 4, GOLD);
  side(2, 1, FW - 4, 1, BUTTER); side(1, 2, 1, FH - 4, BUTTER); side(2, FH - 2, FW - 4, 1, ORANGE); side(FW - 2, 2, 1, FH - 4, ORANGE);
  side(3, 3, FW - 6, 1, INK); side(3, FH - 4, FW - 6, 1, INK); side(3, 3, 1, FH - 6, INK); side(FW - 4, 3, 1, FH - 6, INK);
  /* ---- 木牌：压在画框下沿 ---- */
  const BW = 66, BH = 19, bx = (W - BW) >> 1, by = H - BH;
  px(bx + 2, by, BW - 4, BH, INK); px(bx, by + 2, BW, BH - 4, INK); px(bx + 1, by + 1, BW - 2, BH - 2, INK);
  px(bx + 2, by + 1, BW - 4, BH - 2, '#B07A4F'); px(bx + 1, by + 2, BW - 2, BH - 4, '#B07A4F');
  px(bx + 2, by + 1, BW - 4, 1, '#DDA876'); px(bx + 1, by + 2, BW - 2, 1, '#D29A68'); px(bx + 2, by + BH - 3, BW - 4, 2, '#8A5A38'); px(bx + 1, by + BH - 4, BW - 2, 1, '#9A6842');
  for (const [x, y, w] of [[6, 5, 9], [18, 5, 3], [44, 6, 12], [9, 13, 5], [30, 14, 11], [52, 13, 7]]) px(bx + x, by + y, w, 1, '#9A6842');
  for (const x of [4, BW - 6]) { px(bx + x, by + 8, 2, 2, INK); px(bx + x, by + 8, 1, 1, '#FFE2A8'); }                   /* 两颗钉子 */
}

export default function register(ui, game) {
  useCss('tn-place-css', new URL('./panels-place.css', import.meta.url).href);
  const still = reduceMotion(), teller = createTeller();
  let P = null, T = null, box = null, cv = null, name = null, key = '', t0 = 0, timer = 0, bye = 0, out = 0;
  const where = () => { const w = game.world || {}; return w.place || (w.scene === 'town' ? 'town:' + ((w.view && w.view.town) || (game.state && game.state.town) || 'T1') : w.scene || ''); };
  const hour = () => { try { return game.world.hour(); } catch (e) { return 12; } };
  const nameOf = (k) => (kindOf(k) === 'town' ? game.content.townName(k.slice(5)) : kindOf(k) === 'street' ? streetName(townPlan(), Number(k.split('-')[1])) : NAME[kindOf(k)] || '');
  /* 顶上正中有别的在说话，或者人正忙着 */
  const seen = (q) => [...document.querySelectorAll(q)].some((e) => !e.hidden);
  const busy = () => isOpen() || game.paused || document.documentElement.classList.contains('tn-story-on') || uiRoot().classList.contains('tn-z-play') || seen('.tn-b-fishing, .tn-z-top, .tn-z-res, .tn-y-back, .tn-lv-ban, .tn-pt-show, .tn-l-paid');

  function build() {
    cv = h('canvas', { width: W, height: H, class: 'tn-pl-cv', 'aria-hidden': 'true' }); name = h('span', { class: 'tn-pl-name' });
    box = h('div', { class: 'tn-pl', role: 'status', hidden: true }, cv, name); uiRoot().appendChild(box);
  }
  function show(k) {
    if (!box) build();
    clearInterval(timer); clearTimeout(bye); clearTimeout(out); key = k; t0 = performance.now();
    name.textContent = ''; if (game.state && k === homeKey(game.state.town, game.state.slot)) name.append(uiIcon('home')); name.append(h('b', null, nameOf(k))); if (kindOf(k) === 'town' && ui.villageBadge) name.append(ui.villageBadge(k.slice(5)));
    box.classList.remove('out', 'in'); box.hidden = false; void box.offsetWidth; box.classList.add('in');
    paint(); if (!still) timer = setInterval(paint, 125);
    bye = setTimeout(hide, SHOW);
  }
  function paint() { const g = cv.getContext('2d'); if (!g || !P || !P.ok || !T.ok) return; g.imageSmoothingEnabled = false; paintPlace(g, P, T, key, still ? 1 : (performance.now() - t0) / 1000 + 1, hour()); }
  function hide() {
    clearTimeout(bye); if (!key) return; key = '';
    box.classList.add('out'); out = setTimeout(() => { clearInterval(timer); box.hidden = true; }, still ? 0 : 320);
  }
  function look() {
    if (!game.world || !game.state) return;
    const now = Date.now(), k = where(), tell = teller.at(k, now);
    if (key && (k !== key || isOpen())) hide();                       /* 还亮着就又走出去了、打开了面板：马上收 */
    if (!tell) return;
    if (!P) { P = {}; Promise.all([sheet2d('props'), sheet2d('terrain')]).then(([a, b]) => { T = b; P = a; }); return; }      /* 头一回要用的时候才拿图 */
    if (!P.frames) return;
    if (busy()) { if (teller.waited(now) > LATE) teller.done(); return; }
    teller.done(); show(tell);
  }
  game.on('scene', look);
  setInterval(look, 200);
  ui.placeSign = { now: () => key, look };
}
