/* 钓上来以后：把鱼放到尺子上量。鱼画得有多长，就是它真的有多长（每个长度都是单独画的）。
   尺子上两条线：银星 = 从这儿起算“大”，金冠 = 从这儿起算“巨型”；小旗 = 你以前钓过最长的。
   showCatch(card, game, got, old) → { skip(), done, stop() }
     got = { id 物品, base 哪种鱼, grade 0/1/2, size 厘米 }，old = 以前的纪录（没有就是 undefined） */
import { h, uiIcon, itemName, badge, coins, num, sfx, useCss } from './core.js';
import { sheet2d, rays, reduceMotion } from './sheet2d.js';

const RULER = 80, PAD = 6, W = PAD + RULER + 8, RH = 11;   /* 尺子多长（美术像素）、两边留多少、尺子多高 */
const INK = '#2B2228';
const COUNT = [480, 800, 1500];      /* 量一条要多久：普通 / 大 / 巨型 */
const HOLD = [1300, 2000, 7000];     /* 量完以后多留多久（点一下马上关） */
const RARE = { uncommon: '少见', rare: '稀有', legend: '很稀有' };
/** 开始钓的时候就先把图和样式备好，免得钓上来那一下才去下载 */
export function loadCatchArt() { useCss('tn-x-css', new URL('./panels-xmas.css?v=635e3f526730', import.meta.url).href); return Promise.all([sheet2d('fish'), sheet2d('xmas')]); }

/* 刻度隔几厘米一格：格子之间别挤 */
function tickOf(top) { for (const s of [1, 2, 5, 10, 20, 50]) if ((RULER / top) * s >= 5) return s; return 100; }

export function showCatch(card, game, got, old) {
  const R = game.rules, C = game.content, def = C.FISH[got.base] || {}, m = R.fishMarks(got.base), it = C.ITEMS[got.id] || {};
  const grade = got.grade | 0, record = old && got.size > old, still = reduceMotion();
  const X = (cm) => PAD + Math.round((Math.min(cm, m.top) / m.top) * RULER);
  const want = Math.max(8, X(got.size) - PAD);
  let F = null, A = null, fr = null, H = 44;

  const cv = h('canvas', { class: 'tn-c-cv', width: W, height: H, role: 'img', 'aria-label': itemName(got.id) + ' ' + got.size + ' 厘米' });
  const g = cv.getContext('2d'); g.imageSmoothingEnabled = false;
  const numEl = h('b', { class: 'tn-num' }, '0');
  const sizeEl = h('div', { class: 'tn-c-size' }, numEl, h('span', null, '厘米'));
  const plain = (C.ITEMS[got.base] || {}).sell || 0;
  /* 大鱼：先划掉普通的价钱，再写这条的，一眼看出多值了多少 */
  const price = h('div', { class: 'tn-c-price' }, grade > 0 && plain ? h('s', { class: 'tn-c-was tn-num', title: '普通的卖 ' + plain }, num(plain)) : null, coins(it.sell || 0));
  const flags = h('div', { class: 'tn-c-flags' }, record ? h('span', { class: 'tn-c-rec' }, uiIcon('star'), '新纪录') : null, RARE[def.rarity] ? badge(RARE[def.rarity]) : null);
  const stage = h('div', { class: 'tn-b-fstage' }, h('b', { class: 'tn-b-ftitle' }, itemName(got.id)), sizeEl, h('div', { class: 'tn-c-row' }, price, flags),
    grade === 2 ? h('span', { class: 'tn-c-tip' }, uiIcon('home'), '能挂在家里墙上') : null);
  card.classList.add('tn-c-card');
  card.append(h('div', { class: 'tn-inset tn-c-board' }, cv), stage);

  /* 找宽度最接近的那一张 */
  const pick = () => { let best = null, bd = 1e9; for (const k in F.frames) { if (!k.startsWith(got.base + '_')) continue; const d = Math.abs(F.frames[k].w - want); if (d < bd) { bd = d; best = k; } } return best; };

  /* ---------- 画 ---------- */
  const bits = [];                    /* 水花、彩纸 */
  const burst = (n, x, y, cols, up) => { for (let i = 0; i < n; i++) { const a = Math.random() * Math.PI * 2, v = 14 + Math.random() * 34; bits.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v * 0.7 - up * (0.5 + Math.random()), c: cols[i % cols.length], t: 0, life: 0.5 + Math.random() * 0.7, big: Math.random() < 0.3 }); } };
  function ruler(u) {
    const y = H - RH, tail = X(got.size), at = PAD + Math.round((tail - PAD) * u), t = tickOf(m.top);
    g.fillStyle = INK; g.fillRect(PAD - 2, y, RULER + 5, RH - 1);
    const zone = (a, b, c0, c1) => { g.fillStyle = c0; g.fillRect(a, y + 1, b - a, RH - 4); g.fillStyle = c1; g.fillRect(a, y + RH - 3, b - a, 1); };
    const xb = X(m.big), xg = X(m.giant), xe = PAD + RULER + 2;
    zone(PAD - 1, xb, '#F6E7C6', '#D9C08E'); zone(xb, xg, '#CFE0F2', '#9DB6D2'); zone(xg, xe, '#FFE28A', '#DDA63A');
    /* 量到哪儿，哪儿就亮起来 */
    g.fillStyle = grade === 2 && at >= xg ? '#FFF6D0' : '#FFFFFF'; g.fillRect(PAD - 1, y + 1, Math.max(0, at - PAD + 1), 2);
    g.fillStyle = INK;
    for (let c = 0, i = 0; c <= m.top + 1e-6; c += t, i++) { const x = PAD + Math.round((c / m.top) * RULER); g.fillRect(x, y + 1, 1, i % 5 === 0 ? 5 : 3); }
    if (A.ok) {
      A.draw(g, 'mk_big', Math.round((xb + xg) / 2) - 3, y + 1);
      A.draw(g, 'mk_giant', Math.round((xg + xe) / 2) - 3, y + 2);
    }
    /* 以前的纪录：一面小旗 */
    if (old) { const x = X(old); g.fillStyle = INK; g.fillRect(x, y - 7, 1, 8); g.fillStyle = '#D9483B'; g.fillRect(x + 1, y - 7, 4, 2); g.fillRect(x + 1, y - 5, 2, 1); }
    /* 量到的地方：一根红线 */
    if (u > 0) { g.fillStyle = '#D9483B'; for (let yy = 3; yy < y; yy += 3) g.fillRect(at, yy, 1, 2); g.fillRect(at - 1, y, 3, 2); }
  }
  let spinK = 0;
  function paint(t, u, inK) {
    const y0 = H - RH;
    g.fillStyle = grade === 2 && u >= 1 ? '#2E5E96' : '#57A0D3'; g.fillRect(0, 0, W, H);
    if (grade === 2 && u >= 1) rays(g, W, y0, W / 2 - 4, y0 / 2, 12, spinK, 90, ['#F5CB52', '#C9A24E', '#7F8E7C', '#4B7391']);
    else if (grade === 1 && u >= 1) rays(g, W, y0, X(got.size) / 2 + 3, y0 / 2, 14, 0, 60, ['#8CCBEE', '#7ABDE4', '#67ADDA']);
    else { g.fillStyle = '#8CCBEE'; for (let i = 0; i * 11 + 5 < y0; i++) { const off = Math.round(((t * (i % 2 ? 3 : -2)) % 16 + 16) % 16); for (let x = -16 + off; x < W; x += 16) g.fillRect(x + i * 5, 5 + i * 11, 6, 1); } }
    ruler(u);
    if (fr) {
      const f = F.frames[fr], wig = u < 1 || grade === 2 ? Math.round(Math.sin(t * 22) * (u < 1 ? 1 : 0.6)) : 0;
      /* 从右下角跳进来，落在尺子上：嘴顶着零 */
      const k = 1 - inK, fx = X(got.size) - f.w + 1 + Math.round(k * 60), fy = y0 - f.h - 1 + wig - Math.round(Math.sin(inK * Math.PI) * 9);
      if (grade === 2 && u >= 1) for (const [a, b] of [[-1, 0], [1, 0], [0, -1], [0, 1]]) F.draw(g, fr, fx + a, fy + b, { sil: '#FFF1A8' });
      F.draw(g, fr, fx, fy);
      if (grade === 2 && u >= 1 && A.ok) A.draw(g, 'xspark_' + (Math.floor(t * 8) % 3), fx + ((Math.floor(t * 1.4) * 29) % f.w), fy + ((Math.floor(t * 1.4) * 17) % f.h));
    }
    for (const b of bits) { g.fillStyle = b.c; g.fillRect(Math.round(b.x), Math.round(b.y), b.big ? 2 : 1, b.big ? 2 : 1); }
  }

  /* ---------- 时间线 ---------- */
  let raf = 0, over = false, full = false, resolve; const done = new Promise((ok) => { resolve = ok; });
  let holdT = 0, passed = 0, tickAt = 0;
  const CONF = ['#F5CB52', '#FFFFFF', '#E5677D', '#8CCBEE', '#7CC36A'];
  function reach(k) {
    /* 过了银星那条线、过了金冠那条线 */
    if (k <= passed) return; passed = k;
    const x = X(k === 1 ? m.big : m.giant);
    burst(k === 1 ? 8 : 26, x, H - RH - 2, k === 1 ? ['#FFFFFF', '#CFE0F2', '#A9C6E8'] : CONF, k === 1 ? 20 : 34);
    sfx(k === 1 ? 'star' : 'crown');
    if (k === 2) card.classList.add('tn-c-shake');
  }
  function finish() {
    if (full) return; full = true;
    numEl.textContent = String(got.size);
    if (grade > 0) reach(1); if (grade > 1) reach(2);
    card.classList.add('tn-c-on', 'tn-c-g' + grade);
    if (grade === 2) {
      sfx('giant'); burst(40, W / 2, H / 2, CONF, 30);
      /* 附近的真人也看得见：头顶冒出一顶金冠 */
      try { game.world.player.say('emote_crown', 4); } catch (e) { /* 没有世界也没关系 */ }
    } else sfx(grade ? 'levelup' : 'catch');
    holdT = setTimeout(end, HOLD[grade]);
  }
  function end() { if (over) return; over = true; clearTimeout(holdT); cancelAnimationFrame(raf); resolve(); }

  loadCatchArt().then(([f, a]) => {
    if (over) return;
    F = f; A = a; fr = F.ok ? pick() : null;
    H = Math.max(36, (fr ? F.frames[fr].h : 20) + 9 + RH); cv.height = H; cv.style.setProperty('--ch', H); g.imageSmoothingEnabled = false;
    const t0 = performance.now(), IN = still ? 0 : 260, N = still ? 0 : COUNT[grade];
    let last = t0; sfx('splash');
    if (!still) burst(10, W - 10, H - RH - 4, ['#FFFFFF', '#CDEBFA'], 26);
    const step = (now) => {
      if (over) return;
      const t = (now - t0) / 1000, dt = Math.min(0.05, (now - last) / 1000); last = now;
      const inK = IN ? Math.min(1, (now - t0) / IN) : 1, u = full ? 1 : N ? Math.max(0, Math.min(1, (now - t0 - IN) / N)) : 1;
      /* 越量越慢：最后几厘米最揪心 */
      const e = 1 - Math.pow(1 - u, 2.2), cm = got.size * e;
      if (!full) {
        numEl.textContent = (u < 1 ? cm.toFixed(1) : String(got.size));
        if (grade > 0 && cm >= m.big) reach(1); if (grade > 1 && cm >= m.giant) reach(2);
        if (u > 0 && now - tickAt > 60 + 90 * u) { tickAt = now; if (u < 1) sfx('tick'); }
        if (u >= 1) finish();
      }
      spinK = t * 0.35;
      if (grade === 2 && full && !still && Math.random() < dt * 9) bits.push({ x: Math.random() * W, y: -2, vx: 0, vy: 12 + Math.random() * 10, c: CONF[(Math.random() * CONF.length) | 0], t: 0, life: 3, big: Math.random() < 0.4, fall: true });
      for (let i = bits.length - 1; i >= 0; i--) { const b = bits[i]; b.t += dt; if (!b.fall) b.vy += 90 * dt; b.x += (b.vx + (b.fall ? Math.sin(b.t * 5 + b.y) * 6 : 0)) * dt; b.y += b.vy * dt; if (b.t > b.life || b.y > H) bits.splice(i, 1); }
      paint(t, full ? 1 : e, inK);
      raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
  });

  return {
    done,
    /** 点了一下：普通的直接收起来；大鱼先跳到量完，再点一下才收 */
    skip() { if (!full && grade > 0) finish(); else end(); },
    stop: end,
  };
}
