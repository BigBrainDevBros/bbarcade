/* 今天：左边一张总在的小卡，和隔了一阵回来时上面那一条「你不在的时候」。两样都不是面板，开着也能走路。
   - 小卡：窝里的蛋（外圈亮多少就是热了多少）+ 三件小事三张画（外圈亮多少就是做了多少）。做完一件打个勾，一颗小心飞到蛋上。
     点哪张，就把去那儿的路照亮（way.js 的 ui.way.go）。每天换三件，没做完不扣什么，也不催。
   - 你不在的时候：隔了三个钟头以上、或者到了新的一天才有，只画真的事（菜熟了、蛋要破壳、今天还没摸过蛋、小动物叼了东西回来、谁帮你浇了水、
     谁给你留了言、什么卖掉了），一样都没有就不出来。点哪张，路就照到哪儿。
   规则在 src/rules/today.js、pet.js；这里只读，不改存档。本地记一件事：localStorage['town.today.v1'] = { seen: 上回在的时候 }。 */
import { h, uiRoot, uiIcon, anyIcon, useCss, sfx, toast, tooltip, itemName, avatar } from './core.js';

const KEY = 'town.today.v1';
const AWAY_MS = 3 * 3600e3, WAIT_MS = 2500, STAY_MS = 90e3;
const INK = '#2B2228', TRACK = '#D9C49A', TRACK_D = '#C2A677', DONE = '#6FBF62', DONE_L = '#A9E08F', WARM = '#F0A04B', WARM_L = '#FFD977', CREAM = '#FFF4DF';
function read() { try { const v = JSON.parse(localStorage.getItem(KEY)); return v && typeof v === 'object' ? v : {}; } catch (e) { return {}; } }
function write(v) { try { localStorage.setItem(KEY, JSON.stringify(v)); } catch (e) { /* 隐私模式：不记 */ } }

// ---------------------------------------------------------------- 一圈：圆角方框，从正上方顺着走，亮到哪儿就是做到哪儿
const R = 22;
const PATH = (() => {                                        /* 外圈的格子，一格一个美术像素，按顺时针排好 */
  const c = (R - 1) / 2, on = (x, y) => { if (x < 1 || y < 1 || x > R - 2 || y > R - 2) return false; const ex = Math.min(x - 1, R - 2 - x), ey = Math.min(y - 1, R - 2 - y); return ex + ey >= 3; };
  const cells = [];
  for (let y = 0; y < R; y++) for (let x = 0; x < R; x++) { if (!on(x, y)) continue; const deep = [[2, 0], [-2, 0], [0, 2], [0, -2], [1, 1], [-1, 1], [1, -1], [-1, -1]].every(([a, b]) => on(x + a, y + b)); if (!deep) cells.push([x, y, (Math.atan2(x - c, c - y) + Math.PI * 2) % (Math.PI * 2)]); }
  return { cells, on };
})();
function ring(cv, have, need, kind) {
  const g = cv.getContext && cv.getContext('2d'); if (!g) return;
  const f = need > 0 ? Math.max(0, Math.min(1, have / need)) : 0, [a, b] = kind === 'warm' ? [WARM, WARM_L] : [DONE, DONE_L], cut = need > 1 && need <= 8 ? need : 0;
  g.clearRect(0, 0, R, R);
  const put = (x, y, c) => { g.fillStyle = c; g.fillRect(x, y, 1, 1); };
  for (let y = 0; y < R; y++) for (let x = 0; x < R; x++) { if (PATH.on(x, y)) put(x, y, CREAM); else if ([[1, 0], [-1, 0], [0, 1], [0, -1]].some(([p, q]) => PATH.on(x + p, y + q))) put(x, y, INK); }
  for (const [x, y, t] of PATH.cells) {
    const k = t / (Math.PI * 2), lit = k < f - 1e-6 || f >= 1;
    put(x, y, lit ? (y < R / 2 && x > 1 && x < R - 2 ? b : a) : y < R / 2 ? TRACK_D : TRACK);
  }
  /* 分成几段：几件就几段，一眼看得出还差几个 */
  if (cut) for (let i = 0; i < cut; i++) { const t = i / cut * Math.PI * 2, c = (R - 1) / 2; for (let d = 7; d < 15; d += 0.5) { const x = Math.round(c + Math.sin(t) * d), y = Math.round(c - Math.cos(t) * d); if (PATH.cells.some((q) => q[0] === x && q[1] === y)) put(x, y, INK); } }
}

/* 「你不在的时候」不写字，画一条天：左边是夜里（月亮、星星），右边天亮了（太阳从屋顶后面出来） */
function dawn() {
  const W = 78, H = 15, cv = h('canvas', { class: 'tn-y-dawn', width: W, height: H, 'aria-hidden': 'true' }), g = cv.getContext && cv.getContext('2d'); if (!g) return cv;
  const sky = ['#2E3763', '#3F4C82', '#6A6BA6', '#A97FAE', '#E79A8F', '#FBBF7E', '#FFDD94', '#FFEBB8'], put = (c, x, y, w = 1, t = 1) => { g.fillStyle = c; g.fillRect(x, y, w, t); };
  for (let y = 1; y < H - 1; y++) for (let x = 1; x < W - 1; x++) { const f = ((x + y * 0.6) / W) * (sky.length - 0.6), i = Math.min(sky.length - 1, Math.floor(f)); put(sky[Math.min(sky.length - 1, i + (f - i > 0.7 && (x + y) % 2 ? 1 : 0))], x, y); }
  for (let y = -4; y <= 4; y++) for (let x = -4; x <= 4; x++) if (x * x + y * y < 19 && (x - 2.4) ** 2 + (y + 1.2) ** 2 > 12.5) put(x < -2 ? '#FFF0A8' : '#FFE28A', 10 + x, 7 + y);
  for (const [x, y] of [[18, 3], [24, 8], [30, 4], [4, 3], [36, 9]]) put('#FFF4DF', x, y);
  put('#FFF4DF', 21, 5, 3); put('#FFF4DF', 22, 4, 1, 3);
  const sx = 62, sy = 9;
  for (let y = -5; y <= 5; y++) for (let x = -5; x <= 5; x++) { const d = x * x + y * y; if (d < 28 && sy + y < H - 1) put(d < 14 && y < 1 ? '#FFF4C8' : '#F7C948', sx + x, sy + y); }
  for (const [x, y, w, t] of [[62, 1, 1, 2], [54, 3, 1, 1], [55, 4, 1, 1], [70, 3, 1, 1], [69, 4, 1, 1], [52, 9, 2, 1], [71, 9, 2, 1]]) put('#F09A3E', x, y, w, t);
  for (const [x, c] of [[43, '#7A5A8E'], [53, '#B0705E'], [66, '#C97B4A']]) for (let k = 0; k < 4; k++) put(c, x - k, 10 + k, 2 + k * 2);
  put('#FFE28A', 43, 12, 2); put('#7A5A8E', 1, 13, 40); put('#B0705E', 41, 13, W - 42);
  put(INK, 1, 0, W - 2); put(INK, 1, H - 1, W - 2); put(INK, 0, 1, 1, H - 2); put(INK, W - 1, 1, 1, H - 2);
  return cv;
}

export default function register(ui, game) {
  useCss('tn-today-css', new URL('./panels-today.css', import.meta.url).href);
  const G = game.rules, T = G.time, was = read(), s0 = game.state || {};
  const fresh = () => !!(ui.lessons && ui.lessons.fresh());
  const go = (want) => {
    sfx('click'); const l = ui.lessons;
    if (l && l.now().one) l.stop();                          /* 自己挑的那一课学到一半，点了别的：听他的 */
    const r = ui.way && ui.way.go ? ui.way.go(want) : null;
    if (r === null && l && l.on()) toast('先学完这一件'); else if (r === false && typeof want === 'string') toast('现在做不了，先玩别的');
  };
  const letGo = (b) => b.addEventListener('click', (e) => { if (e.detail) b.blur(); });
  const pic = (id) => (id === 'party' ? uiIcon('pix:bell') : id === 'craft' ? uiIcon('craft_wood') : null);

  // ================================================================ 小卡
  const mkRing = () => h('canvas', { class: 'tn-y-ring', width: R, height: R, 'aria-hidden': 'true' });
  const eggRing = mkRing(), eggIn = h('span', { class: 'tn-y-in' }), eggMark = h('i', { class: 'tn-y-mark', hidden: true });
  const eggB = h('button', { type: 'button', class: 'tn-y-b tn-y-egg' }, eggRing, eggIn, eggMark);
  const items = h('span', { class: 'tn-y-items' });
  const card = h('section', { class: 'tn-y-card', 'aria-label': '今天' }, items, h('i', { class: 'tn-y-to', 'aria-hidden': 'true' }, uiIcon('arrow_r')), eggB);
  let sig = '', eggSig = '', list = [], btn = {};

  function mount() {
    const box = document.querySelector('.tn-todo');
    if (box && card.parentNode !== box) box.appendChild(card);
  }
  function draw() {
    const st = game.state; if (!st) return;
    mount();
    const now = game.now(); list = G.todayView(st, now);
    const k = JSON.stringify(list);
    if (k !== sig) {
      const same = list.every((x) => btn[x.id]) && Object.keys(btn).length === list.length; sig = k;
      if (!same) {
        items.textContent = ''; btn = {};
        for (const x of list) {
          const cv = mkRing(), b = h('button', { type: 'button', class: 'tn-y-b', dataset: { key: 'today:' + x.id } }, cv, h('span', { class: 'tn-y-in' }, pic(x.id) || anyIcon(x.icon)), h('i', { class: 'tn-y-ok' }, uiIcon('check')));
          b.addEventListener('click', () => { const y = list.find((z) => z.id === x.id); if (y && !y.done) go('y:' + x.id); else sfx('tab'); });
          letGo(b); tooltip(b, () => { const y = list.find((z) => z.id === x.id); return !y ? '' : y.done ? y.name + '：做好了' : y.name; });
          btn[x.id] = b; b._cv = cv; items.appendChild(b);
        }
      }
      for (const x of list) { const b = btn[x.id]; b.classList.toggle('done', x.done); b.setAttribute('aria-label', x.name + '，' + (x.done ? '做好了' : x.have + '/' + x.need)); ring(b._cv, x.have, x.need); }
      card.classList.toggle('full', list.length > 0 && list.every((x) => x.done));
    }
    const p = G.petView(st, now), e = p.egg, ek = JSON.stringify([e, p.canPat, !!p.gift, p.out]);
    if (ek !== eggSig) {
      eggSig = ek;
      ring(eggRing, e ? e.warm : 0, e ? e.need : 1, 'warm');
      eggIn.textContent = ''; eggIn.append(uiIcon('pix:nest')); if (e) eggIn.append(h('span', { class: 'tn-y-shell' }, uiIcon('pix:egg'))); else if (p.out) eggIn.append(h('span', { class: 'tn-y-shell' }, uiIcon('pix:paw')));
      eggB.classList.toggle('ready', !!(e && e.ready)); eggB.classList.toggle('pat', !!p.canPat);
      const m = p.gift ? 'gift' : e && e.ready ? null : p.canPat ? 'hand' : null;
      eggMark.textContent = ''; eggMark.hidden = !m; if (m) eggMark.appendChild(uiIcon(m));
      eggB.setAttribute('aria-label', !e ? '窝空着' : e.ready ? '蛋要破壳了' : '窝里的蛋');
    }
  }
  tooltip(eggB, () => { const p = G.petView(game.state, game.now()), e = p.egg; return p.gift ? '叼了东西回来，去看看' : !e ? '窝空着' : e.ready ? '要破壳了，去看看' : p.canPat ? '去摸摸它' : '做完小事，蛋就热一点'; });
  letGo(eggB);
  eggB.addEventListener('click', () => {
    const p = G.petView(game.state, game.now());
    if (p.egg && p.egg.ready) go('hatch'); else if (p.gift) go('petgift'); else if (p.canPat) go('pat');
    else go({ id: 'pin:nest', title: '去看看蛋', icon: 'pix:egg', step: G.lodging && G.lodging(game.state) ? { scene: 'town', spot: 'nest', own: true, icon: 'pix:egg' } : { scene: 'home', spot: 'nest', icon: 'pix:egg' } });
  });

  /** 做好了一件：打勾跳一下，一颗小心从那张画飞到蛋上，蛋热一点 */
  function hop(el, cls, ms) { if (!el) return; el.classList.remove(cls); void el.offsetWidth; el.classList.add(cls); setTimeout(() => el.classList.remove(cls), ms); }
  function warm(id) {
    draw();
    const from = id && btn[id]; hop(from, 'won', 900);
    const a = from && from.getBoundingClientRect(), b = eggB.getBoundingClientRect(), root = uiRoot();
    if (!a || !(a.width > 0) || !(b.width > 0)) { hop(eggB, 'warmer', 900); return; }
    const fly = h('i', { class: 'tn-y-fly', style: { left: Math.round(a.left + a.width / 2) + 'px', top: Math.round(a.top + a.height / 2) + 'px', '--dx': Math.round(b.left - a.left) + 'px', '--dy': Math.round(b.top - a.top) + 'px' } }, uiIcon('heart'));
    root.appendChild(fly); setTimeout(() => { fly.remove(); hop(eggB, 'warmer', 900); }, 700);
  }

  // ================================================================ 你不在的时候
  const seenAt = Number(was.seen) || 0, now0 = game.now(), day0 = T.dayIndex(now0);
  const away = !(s0.xp > 0) ? false : seenAt ? now0 - seenAt >= AWAY_MS || T.dayIndex(seenAt) !== day0 : (game.rules.playedDay(s0) ?? day0) < day0;
  const got = { helped: {}, uid: {}, folk: new Map(), sold: [], book: [] };
  const hear = (evs) => { for (const e of evs || []) { if (e.type === 'helped' && e.n) got.helped[e.by || '邻居'] = (got.helped[e.by || '邻居'] || 0) + e.n, e.uid && (got.uid[e.by || '邻居'] = e.uid); else if (e.type === 'market_sold') got.sold.push(e); } };
  const row = h('div', { class: 'tn-y-row' }), shut = h('button', { type: 'button', class: 'tn-y-x', 'aria-label': '收起来' }, uiIcon('close'));
  const back = h('section', { class: 'tn-y-back', 'aria-label': '你不在的时候', hidden: true }, dawn(), row, shut);
  let open = false, shown = [], until = 0;

  const field = (icon) => ({ scene: 'town', cells: Array.from({ length: game.content.PLOT.w }, (_, x) => [x, game.content.PLOT.h - 1]), icon });
  /** 真发生过的事，一件一张：{ id, icon, n, tip, name, want, over() } */
  function news() {
    const st = game.state, now = game.now(), out = [], p = G.petView(st, now), P = game.content.PLOT, ripe = {};
    for (let y = 0; y < P.h; y++) for (let x = 0; x < P.w; x++) { const v = G.cellView(st, x, y, now); if (v.crop && v.crop.ripe) ripe[v.crop.id] = (ripe[v.crop.id] || 0) + 1; }
    const top = Object.keys(ripe).sort((a, b) => ripe[b] - ripe[a])[0];
    if (p.egg && p.egg.ready) out.push({ id: 'egg', icon: 'pix:egg', cls: 'hatch', warm: [p.egg.need, p.egg.need], tip: '蛋要破壳了', want: 'hatch' });
    else if (p.canPat) out.push({ id: 'pat', icon: 'pix:egg', badge: 'ui:hand', warm: [p.egg.warm, p.egg.need], tip: p.egg.warm + 1 >= p.egg.need ? '再摸一下就要破壳了' : '摸摸它，再热一点', want: 'pat' });
    if (p.gift) out.push({ id: 'gift', icon: 'item:' + p.gift.id, n: p.gift.n, badge: 'pix:paw', tip: '小动物叼回来的', want: 'petgift' });
    if (top) out.push({ id: 'ripe', icon: 'item:' + top, n: Object.values(ripe).reduce((a, b) => a + b, 0), tip: '熟了，去收', want: 'harvest' });
    const who = Object.keys(got.helped);
    if (who.length) {
      /* 帮得最多的那位：画 TA 的脸。住同一个镇就把路照到 TA 家门口，去回个礼；别的镇的、认不出的，照到自己地里 */
      const top1 = who.sort((a, b) => got.helped[b] - got.helped[a])[0], m = got.folk.get(got.uid[top1]);
      out.push({ id: 'helped', icon: 'item:can', face: m && m.look, badge: m ? 'item:can' : 'ui:heart', name: top1, tip: who.join('、') + '帮你浇了水' + (m ? '，去TA家看看' : ''),
        want: m ? { id: 'pin:thank', title: '去' + top1 + '家', icon: 'ui:heart', step: { scene: 'town', spot: 'door', slot: m.slot, icon: 'ui:heart' } } : { id: 'pin:field', title: '看看地里', icon: 'item:can', step: field('item:can') } });
    }
    if (got.book.length) out.push({ id: 'book', icon: 'pix:book', face: got.book[0].look, badge: got.book[0].look ? 'pix:book' : 'ui:chat', name: got.book[0].name, tip: '给你留了言', want: { id: 'pin:book', title: '看看留言本', icon: 'pix:book', step: { scene: 'town', spot: 'door', own: true, icon: 'pix:book' } } });
    const coins = got.sold.reduce((a, e) => a + (e.coins || 0), 0);
    if (coins > 0) out.push({ id: 'sold', icon: 'item:' + got.sold[0].item, badge: 'ui:coin', n: coins, coin: true, tip: '卖掉了' + itemName(got.sold[0].item), want: { id: 'pin:market', title: '交易行', icon: 'ui:market', step: { scene: 'town', spot: 'market', icon: 'ui:market' } } });
    return out.slice(0, 5);
  }
  function show() {
    shown = news(); if (!shown.length) { hide(); return; }
    row.textContent = '';
    for (const x of shown) {
      const b = h('button', { type: 'button', class: ['tn-y-n', x.cls], dataset: { key: 'back:' + x.id }, 'aria-label': x.tip }, h('span', { class: ['tn-y-npic', x.face && 'face'] }, x.face ? avatar(x.face) : anyIcon(x.icon), x.badge ? h('i', { class: 'tn-y-badge' }, anyIcon(x.badge)) : null),
        x.warm ? h('span', { class: 'tn-y-nt tn-y-pips' }, Array.from({ length: x.warm[1] }, (_, i) => h('i', { class: i >= x.warm[0] && 'no' }, uiIcon(i < x.warm[0] ? 'heart' : 'heart_empty')))) : h('span', { class: 'tn-y-nt' }, x.name ? h('b', null, x.name) : x.n ? h('b', { class: 'tn-num' }, (x.coin ? '+' : '×') + x.n) : null), h('i', { class: 'tn-y-ok' }, uiIcon('check')));
      b.addEventListener('click', () => { b.classList.add('went'); go(x.want); }); letGo(b); tooltip(b, x.tip); row.appendChild(b); x.b = b;
    }
    if (back.parentNode !== uiRoot()) uiRoot().appendChild(back);
    if (!open) { open = true; until = Date.now() + STAY_MS; back.hidden = false; back.classList.add('pop'); uiRoot().classList.add('tn-y-on'); sfx('open'); }
    seat();
  }
  /** 正中间；右上角的按钮挤过来了就往左让一让 */
  function seat() {
    const W = window.innerWidth, w = back.offsetWidth, tr = document.querySelector('.tn-topright'), r = tr && tr.getBoundingClientRect();
    back.style.left = Math.round(r && r.width > 0 && w > 0 ? Math.min(W / 2, r.left - 9 - w / 2) : W / 2) + 'px';
  }
  window.addEventListener('resize', () => { if (open) seat(); });
  function hide() { if (!open) return; open = false; back.hidden = true; uiRoot().classList.remove('tn-y-on'); }
  /** 做掉一件就打勾；都看过了、过了一阵，自己收起来 */
  function keep() {
    if (!open) return;
    const now = news(), left = shown.filter((x) => now.some((y) => y.id === x.id) && !(typeof x.want === 'object' && x.b.classList.contains('went')));
    for (const x of shown) x.b.classList.toggle('done', !left.includes(x));
    if (!left.length || Date.now() > until) setTimeout(hide, 1200);
  }
  shut.addEventListener('click', () => { sfx('close'); hide(); }); letGo(shut);

  game.on('events', (evs) => {
    let hit = false;
    for (const e of evs || []) if (e.type === 'today') { warm(e.id); hit = true; } else if (e.type === 'egg_pat') { draw(); hop(eggB, 'warmer', 900); hit = true; }
    if (away && !open && Date.now() < bootT + 12e3) { hear(evs); }
    if (!hit) draw(); keep();
  });
  game.on('state', draw);
  const stamp = () => { was.seen = game.now(); write(was); };
  const bootT = Date.now();
  Promise.resolve(ui.ready).then(async () => {
    draw(); setInterval(() => { draw(); keep(); }, 1000);
    if (away && !fresh()) {
      try { const l = await game.backend.home.guestbook(game.state.uid); got.book = (l || []).filter((x) => !x.mine && x.at > (seenAt || now0 - 864e5)); } catch (e) { got.book = []; }
      setTimeout(async () => {
        if (Object.keys(got.uid).length) { try { for (const m of (await game.backend.town.members()) || []) if (m && m.uid !== game.state.uid && Number.isInteger(m.slot)) got.folk.set(m.uid, m); } catch (e) { /* 认不出脸就画水壶 */ } }
        show();
      }, Math.max(0, WAIT_MS - (Date.now() - bootT)));
    }
    stamp(); setInterval(stamp, 60e3);
    window.addEventListener('pagehide', stamp); document.addEventListener('visibilitychange', () => { if (document.hidden) stamp(); });
  });
  ui.today = { el: card, news: () => (open ? shown.map((x) => x.id) : []), busy: () => open || (away && Date.now() - bootT < WAIT_MS + 1500), show, hide };
}
