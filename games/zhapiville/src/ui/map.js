/* 地图：右上角按钮下面一块跟着人走的小地图；按 M（或点小地图）打开大地图，拖着、两指滑着、方向键都能看遍整个世界。
   画从 world/chart.js 来（一块一块现画，存在自己这儿），不会让游戏去加载远处的地方，也不动主角。
   - 小地图（.tn-mm）：1 格 = 2 个 CSS 像素，一眼差不多一个镇。人没动就不重画；要画的新块放在浏览器空闲时画，一次一块。
   - 大地图：一格 4 / 8 / 12 / 16 像素四档。拖、甩、滚轮和触控板滑动 = 挪；捏合、双击、＋－ = 远近。
   - 图上的人只有游戏本来就知道的那些（自己、附近看得见的真人）；别的镇有谁、在哪儿，这里不知道，也不猜。
   ui.map = { mini, view(), go(tx, ty, z), chart }，给测试用。 */
import { h, uiRoot, uiIcon, anyIcon, avatar, useCss, iconButton, openPanel, closePanel, currentPanel, openByName, isOpen, bindKey, tooltip } from './core.js';
import { reduceMotion } from './sheet2d.js';
import { CH, createChart, extent, layoutSig } from '../world/chart.js';
import { SIZE, exists, place, regionsIn, streetCount, townNo, townPlan } from '../world/atlas.js';
import { homeKey, plotOf } from '../world/homekey.js';
import { layoutOf, streetName } from '../data/homes.js';
import { DISTRICTS, KINDS } from '../data/districts.js';
import { TREE_SPOTS } from '../world/deco-art.js';
import { flavour } from '../world/looks.js';

const INK = '#2B2228';
const NAME = { plaza: '广场', wild: '野外', wild2: '深林', wild3: '雪山' }, NEED = { wild2: 'kit2', wild3: 'kit3' };
export const ZOOMS = [4, 8, 12, 16];
const MINI = 2, KEEP = 700;                       /* 小地图一格几个像素；最多存几块 */
/* 小地图上的几个记号：一格 = 2 个 CSS 像素 */
const ARROW = ['....#....', '...#w#...', '...#w#...', '..#wrw#..', '..#wrw#..', '.#wrrrw#.', '.#wrrrw#.', '#wwwwwww#', '#########'];
const HOUSE = ['....#....', '...#r#...', '..#rrr#..', '.#rrrrr#.', '#rrrrrrr#', '.#wwwww#.', '.#wwdww#.', '.#wwdww#.', '.#######.'];
const FLAG = ['.####..', '#lyyy#.', '#lyyyY#', '#lyYY#.', '#w##...', '#w#....', '#w#....', '.#.....'];
const DOT = ['.##.', '#ly#', '#yY#', '.##.'];
/* 自己的车：四周自动描一圈奶油色，压在哪种地上都看得清 */
const BIKE = ((l) => { const at = (x, y) => (l[y] || '')[x] || '.', near = (x, y) => [[0, -1], [0, 1], [-1, 0], [1, 0]].some(([i, j]) => at(x + i, y + j) !== '.'); return Array.from({ length: l.length + 2 }, (_, y) => Array.from({ length: l[0].length + 2 }, (__, x) => { const c = at(x - 1, y - 1); return c !== '.' ? c : near(x - 1, y - 1) ? 'w' : '.'; }).join('')); })(
  ['.......##..', '..rrr...#..', '...######..', '.##..##.##.', '#ww#.#.#ww#', '#ww#...#ww#', '.##.....##.']);
const TINT = { '#': INK, w: '#FFF4DF', r: '#D9483B', d: '#A8703F', l: '#FFF0A8', y: '#F7C948', Y: '#E09A2B' };
export const turn = (rows, dir) => {              /* 箭头朝上画的，转到人脸朝的那边 */
  const n = rows.length, m = rows[0].length;
  if (dir === 'up') return rows; if (dir === 'down') return rows.slice().reverse();
  const r = Array.from({ length: m }, (_, y) => Array.from({ length: n }, (_, x) => rows[x][y]).join('')); return dir === 'left' ? r : r.map((s) => [...s].reverse().join(''));
};
/** 视野中心别跑出世界 */
export const clampView = (v, e, w = 0, hh = 0) => {      /* w, hh 视野有多大（格）：边上不留一大片空林子；视野比世界还大就摆在正中 */
  const fit = (c, a, b, half) => (b - a <= half * 2 ? (a + b) / 2 : Math.max(a + half, Math.min(b - half, c))); v.x = fit(v.x, e.x0, e.x1, w / 2); v.y = fit(v.y, e.y0, e.y1, hh / 2); return v;
};

export default function register(ui, game) {
  useCss('tn-map-css', new URL('./panels-map.css', import.meta.url).href);
  const still = reduceMotion(), W = () => game.world || {}, O = () => W().outdoor;
  const now = () => performance.now(), dpr = () => Math.max(1, Math.min(3, window.devicePixelRatio || 1));

  // ================================================================ 画：一块一块存着
  let chart = null, seenTowns = '';
  const tiles = new Map();
  /* 整张图集只读一次、留着（最大 512×512）：一帧一帧地读，每读一次浏览器都要把整张图重新解开，会卡 */
  const sheets = new Map();
  function sheet(img) {
    let q = sheets.get(img); if (q) return q;
    const w = img.naturalWidth || img.width, hh = img.naturalHeight || img.height, c = document.createElement('canvas'); c.width = w; c.height = hh; const g = c.getContext('2d', { willReadFrequently: true }); if (!g || !w || !hh) return null;
    g.drawImage(img, 0, 0); q = { w, h: hh, data: g.getImageData(0, 0, w, hh).data }; sheets.set(img, q); return q;
  }
  const imgOf = (name) => { const art = W().art, f = art && art.has(name) && art.frame(name); return (f && f.atlas && f.atlas.texture && f.atlas.texture.image) || null; };
  /* 先在后台线程里把要用的几张图集读好（主线程读会停一下）。开不了后台线程就算了，用到时 sheet() 自己读 */
  async function warm(names) {
    let w = null, url = '';
    try {
      url = URL.createObjectURL(new Blob(['onmessage=(e)=>{const b=e.data,g=new OffscreenCanvas(b.width,b.height).getContext("2d",{willReadFrequently:true});g.drawImage(b,0,0);const d=g.getImageData(0,0,b.width,b.height).data;postMessage(d,[d.buffer])}'], { type: 'text/javascript' })); w = new Worker(url);
      for (const img of new Set(names.map(imgOf))) if (img && !sheets.has(img)) {
        const b = await createImageBitmap(img), wd = b.width, ht = b.height;
        const data = await new Promise((yes, no) => { w.onmessage = (e) => yes(e.data); w.onerror = no; setTimeout(no, 3000); w.postMessage(b, [b]); }); sheets.set(img, { w: wd, h: ht, data });
      }
    } catch (e) { /* 用老办法 */ }
    if (w) w.terminate(); if (url) URL.revokeObjectURL(url);
  }
  function pixels(name) {
    const img = imgOf(name), q = img && sheet(img), f = q && W().art.frame(name); if (!q) return null;
    const data = new Uint8ClampedArray(f.w * f.h * 4); for (let y = 0; y < f.h; y++) { const o = ((f.y + y) * q.w + f.x) * 4; data.set(q.data.subarray(o, o + f.w * 4), y * f.w * 4); }
    return { w: f.w, h: f.h, ax: f.ax, ay: f.ay, data };
  }
  const towns = () => (O() && O().count) || 1;
  function getChart() {
    if (!chart) { chart = createChart({ towns, pixels, trees: W().art.has('xmas_tree') ? TREE_SPOTS : null }); if (W().looks) W().looks.on(() => { chart.forget(); tiles.clear(); }); }   /* 又取到一个镇的画：换上重画 */
    const lay = towns() + '|' + layoutSig(); if (lay !== seenTowns) { seenTowns = lay; tiles.clear(); }          /* 多了一个镇、多了一条街、镇规划改了：重画 */
    return chart;
  }
  const idOf = (S, cx, cy) => S + ':' + cx + ':' + cy;
  function paint(S, cx, cy) {
    const near = flavour((cx + 0.5) * CH, (cy + 0.5) * CH, towns())[0]; if (near && W().looks) W().looks.need(near);
    const p = getChart().paint(cx, cy, S), c = document.createElement('canvas'); c.width = c.height = p.size;
    c.getContext('2d').putImageData(new ImageData(p.data, p.size, p.size), 0, 0);
    if (tiles.size >= KEEP) { let n = 60; for (const k of tiles.keys()) { tiles.delete(k); if (!--n) break; } }
    tiles.set(idOf(S, cx, cy), c); return c;
  }
  /** 有就给，顺便挪到最后（最久没用的先扔） */
  function tile(S, cx, cy) { const k = idOf(S, cx, cy), c = tiles.get(k); if (c) { tiles.delete(k); tiles.set(k, c); } return c || null; }

  // ================================================================ 我在哪儿、家在哪儿（格）
  const myTown = () => townNo((game.state && game.state.town) || 'T1') || 1;
  const doorOf = (n, slot) => { const m = getChart().map(homeKey('T' + n, slot)), q = m && plotOf(m.src, slot); return q ? { x: m.p.x + q.door.x / 16, y: m.p.y + q.door.y / 16 } : null; };
  function me() {
    const w = W(), o = O(), v = w.view || {};
    if (String(w.place || '').startsWith('home')) { const d = v.home && doorOf(townNo(v.town) || myTown(), v.home.slot); if (d) return { x: d.x, y: d.y, dir: 'down', inside: true }; }
    const c = o && o.cur; if (!c || !w.player) return null;
    return { x: c.p.x + w.player.x / 16, y: c.p.y + w.player.y / 16, dir: w.player.dir || 'down', inside: false };
  }
  const home = () => (game.state && Number.isInteger(game.state.slot) ? doorOf(myTown(), game.state.slot) : null);
  /* 自己的车停在哪儿：在外头就是那个地方，在家就在房子旁边；正骑着就不标 */
  function bike() {
    const b = W().bike && W().bike.where(); if (!b) return null;
    if (b.home) { const m = getChart().map(homeKey('T' + myTown(), game.state.slot)), q = m && plotOf(m.src, game.state.slot); return q ? { x: m.p.x + q.ox + 7, y: m.p.y + q.oy + 4, home: true } : null; }
    const p = place(b.at); return p ? { x: p.x + b.x / 16, y: p.y + b.y / 16, home: false } : null;
  }
  /* 附近看得见的真人；屋里的人不在街上 */
  function folk() {
    const w = W(), c = O() && O().cur, l = []; if (!c || !w.peers || String(w.place || '').startsWith('home')) return l;
    for (const [uid, p] of w.peers) if (p.actor) l.push({ uid, name: p.actor.name || '邻居', look: p.actor.look, x: c.p.x + p.actor.x / 16, y: c.p.y + p.actor.y / 16 });
    return l;
  }
  /* 指路的光带要去的地方 */
  function goal() {
    const c = O() && O().cur; let i = null; try { i = W().guide && W().guide.info(); } catch (e) { i = null; }
    const m = c && i && i.on ? me() : null; return m && Math.hypot(c.p.x + i.x / 16 - m.x, c.p.y + i.y / 16 - m.y) > 5 && Number.isFinite(i.x) && Number.isFinite(i.y) && !String(W().place || '').startsWith('home') ? { x: c.p.x + i.x / 16, y: c.p.y + i.y / 16 } : null;
  }
  const whereName = () => { const k = String(W().place || ''), kind = k.split(':')[0]; return kind === 'town' ? game.content.townName(k.slice(5)) : kind === 'street' ? streetName(townPlan(), Number(k.split('-')[1])) : kind === 'home' ? '屋里' : kind === 'road' ? '大路' : NAME[kind] || ''; };

  /** 把 v = { x, y, z } 这一眼画到 g 上（设备像素）。没画好的块：先拿粗的顶上，都没有就空着底色。返回还差哪几块 */
  function draw(g, w, hh, v, S) {
    const k = dpr() * v.z, half = { x: w / 2 / k, y: hh / 2 / k }, miss = [];
    const ox = Math.round(v.x * k - w / 2), oy = Math.round(v.y * k - hh / 2), at = (t, o) => Math.round(t * CH * k) - o;
    g.imageSmoothingEnabled = false;
    for (let cy = Math.floor((v.y - half.y) / CH); cy <= Math.floor((v.y + half.y) / CH); cy++) for (let cx = Math.floor((v.x - half.x) / CH); cx <= Math.floor((v.x + half.x) / CH); cx++) {
      const X = at(cx, ox), Y = at(cy, oy), c = tile(S, cx, cy) || (miss.push([S, cx, cy]), tiles.get(idOf(6 - S, cx, cy)));
      if (c) g.drawImage(c, X, Y, at(cx + 1, ox) - X, at(cy + 1, oy) - Y); else { g.fillStyle = '#5A9E68'; g.fillRect(X, Y, at(cx + 1, ox) - X, at(cy + 1, oy) - Y); }
    }
    return miss;
  }
  /** 三种区各染一层淡淡的颜色，边上描一道（只有大地图画；小地图太小，染了反而看不清路） */
  function zones(g, w, hh, v) {
    const k = dpr() * v.z, half = { x: w / 2 / k, y: hh / 2 / k }, X = (x) => Math.round((x - v.x) * k + w / 2), Y = (y) => Math.round((y - v.y) * k + hh / 2), e = Math.max(1, Math.round(dpr() * 2));
    for (const p of regionsIn(Math.floor(v.x - half.x), Math.floor(v.y - half.y), Math.ceil(v.x + half.x), Math.ceil(v.y + half.y), towns())) {
      for (const d of DISTRICTS[p.kind === 'street' ? layoutOf(townPlan(), p.s) : p.kind] || []) for (const [x0, y0, x1, y1] of d.rects) {
        const a = X(p.x + x0), b = Y(p.y + y0), c = X(p.x + x1 + 1), f = Y(p.y + y1 + 1); g.fillStyle = KINDS[d.kind].color;
        g.globalAlpha = 0.2; g.fillRect(a, b, c - a, f - b); g.globalAlpha = 0.8; g.fillRect(a + e, b, c - a - 2 * e, e); g.fillRect(a + e, f - e, c - a - 2 * e, e); g.fillRect(a, b + e, e, f - b - 2 * e); g.fillRect(c - e, b + e, e, f - b - 2 * e);
      }
    }
    g.globalAlpha = 1;
  }

  // ================================================================ 小地图
  const mm = { cv: null, g: null, sig: '', name: '', on: false, left: 0 };
  const plate = h('span', { class: 'tn-mm-name' });
  mm.cv = h('canvas', { class: 'tn-mm-cv', 'aria-hidden': 'true' });
  const mini = h('button', { class: 'tn-mm', type: 'button', 'aria-label': '地图（M）', hidden: true, onclick: () => { mini.blur(); openByName('map'); } },
    h('span', { class: 'tn-mm-frame' }, mm.cv), h('span', { class: 'tn-mm-plate' }, plate, h('kbd', { class: 'tn-mm-key' }, 'M')));
  uiRoot().appendChild(mini);
  const stamp = (g, rows, x, y, s) => { const X = Math.round(x - rows[0].length * s / 2), Y = Math.round(y - rows.length * s / 2); rows.forEach((r, j) => { for (let i = 0; i < r.length; i++) if (TINT[r[i]]) { g.fillStyle = TINT[r[i]]; g.fillRect(X + i * s, Y + j * s, s, s); } }); };
  let idle = 0;
  const later = window.requestIdleCallback ? (f) => window.requestIdleCallback(f, { timeout: 400 }) : (f) => setTimeout(f, 30);
  /* 空闲时画一块（先画看得见的，再画四周一圈，走过去就不用等） */
  function fill(list) {
    if (idle || !list.length) return;
    idle = later(() => { idle = 0; const [S, cx, cy] = list.shift(); if (!tiles.has(idOf(S, cx, cy))) paint(S, cx, cy); mm.sig = ''; fill(list); });
  }
  function miniDraw() {
    const m = me(); if (!m) return;
    const r = dpr(), cw = mm.cv.clientWidth, ch = mm.cv.clientHeight; if (!cw || !ch) return;
    const s = 2 * r, k = MINI * r, f = folk(), hm = home(), gl = goal(), bk = bike();
    m.x = Math.round(m.x * MINI) / MINI; m.y = Math.round(m.y * MINI) / MINI;      /* 一个 CSS 像素一步 */
    let sig = m.x + ',' + m.y + m.dir + cw + ch + r + towns() + layoutSig() + (gl ? Math.round(gl.x) + ',' + Math.round(gl.y) : '') + (bk ? 'b' + Math.round(bk.x * MINI) + ',' + Math.round(bk.y * MINI) : '');
    for (const p of f) sig += ';' + Math.round(p.x * MINI) + ',' + Math.round(p.y * MINI);
    if (sig === mm.sig) return; mm.sig = sig;
    const w = Math.round(cw * r), hh = Math.round(ch * r);
    if (mm.cv.width !== w || mm.cv.height !== hh) { mm.cv.width = w; mm.cv.height = hh; }
    const g = mm.g || (mm.g = mm.cv.getContext('2d')); if (!g) return;
    getChart(); const v = clampView({ x: m.x, y: m.y, z: MINI }, extent(towns(), m.y), cw / MINI, ch / MINI), miss = draw(g, w, hh, v, 2);   /* 走到世界边上：图停住，人往边上走 */
    const X = (t) => (t.x - v.x) * k + w / 2, Y = (t) => (t.y - v.y) * k + hh / 2;
    /* 出了边就贴在边上，告诉你往哪边走 */
    const pin = (rows, t, dy, stay, low = 0) => { const a = rows[0].length * s / 2 + s, b = rows.length * s / 2 + s, x = X(t), y = Y(t) + dy * s, u = Math.max(a, Math.min(w - a, x)), v = Math.max(b, Math.min(hh - b - low, y)); if (stay || (u === x && v === y)) stamp(g, rows, u, v, s); };
    if (hm) pin(HOUSE, hm, -3, true);
    if (bk) pin(BIKE, bk.home ? { x: hm.x + 11.5, y: hm.y } : bk, bk.home ? -3 : 0, !bk.home, 12 * r);      /* 在家：挨着小房子放，别叠在一块儿。出了下边就贴高一点，让开地名牌 */
    if (gl) pin(FLAG, gl, -4, true);
    for (const p of f) pin(DOT, p, 0, false);
    stamp(g, turn(ARROW, m.dir), X(m), Y(m), s);
    const nm = whereName(); if (nm !== mm.name) { mm.name = nm; plate.textContent = nm; }
    const ring = [];
    if (!miss.length) for (let y = Math.floor((v.y - ch / 2 / MINI) / CH) - 1; y <= Math.floor((v.y + ch / 2 / MINI) / CH) + 1; y++) for (let x = Math.floor((v.x - cw / 2 / MINI) / CH) - 1; x <= Math.floor((v.x + cw / 2 / MINI) / CH) + 1; x++) if (!tiles.has(idOf(2, x, y))) ring.push([2, x, y]);
    fill(miss.length ? miss : ring);
  }

  // ================================================================ 大地图
  let big = null;                      /* { cv, g, box, pins, v, S, to, vx, vy, drag, keys, w, h } */
  const held = new Set(), ARROWS = { KeyW: [0, -1], ArrowUp: [0, -1], KeyS: [0, 1], ArrowDown: [0, 1], KeyA: [-1, 0], ArrowLeft: [-1, 0], KeyD: [1, 0], ArrowRight: [1, 0] };
  let lastZ = 12;
  const range = () => { const m = me(); return extent(towns(), m ? m.y : 0); };

  /* ---- 图钉：DOM，好看、能悬停。只有落在视野里的才摆出来 */
  function mobIcon(kind) { const p = pixels(kind + '_idle_0'); if (!p) return null; const c = h('canvas', { class: 'tn-mp-mob', width: p.w, height: p.h, style: { '--w': p.w, '--h': p.h } }); c.getContext('2d').putImageData(new ImageData(new Uint8ClampedArray(p.data), p.w, p.h), 0, 0); return c; }
  function pinsOf(n) {
    const l = [], c = getChart(), e = range(), add = (x, y, el, min = 0, o = {}) => { el.hidden = true; l.push({ x, y, el, min, ...o }); return el; };
    const plaque = (key, name, o = {}) => {
      const p = place(key), id = NEED[p.kind], shut = id && O().gear && !O().gear(id), mobs = [...new Set((c.map(key).src.mobs || []).map((m) => m.kind))];
      const el = h('span', { class: ['tn-mp-name', shut && 'shut', o.mine && 'mine'] }, shut ? uiIcon('lock') : o.mine ? uiIcon('home') : null, h('b', null, name), mobs.length ? h('span', { class: 'tn-mp-mobs' }, mobs.map(mobIcon)) : null);
      if (shut) { const it = (game.content.ITEMS || {})[id]; tooltip(el, '有了' + ((it && it.name) || '更好的装备') + '才能进去'); el.classList.add('live'); }
      let y = p.y + (o.top || 0); const hm = home(), x = p.x + p.w / 2;      /* 自己家正好在牌子底下：牌子往上让一让，别和「我的家」叠在一起 */
      if (hm && Math.abs(hm.x - x) < 9 && Math.abs(hm.y - 4.6 - y) < 4) y = hm.y - 11;
      add(x, y, el);
    };
    const spot = (key, kind, ico, name, up) => { const m = c.map(key), s = m && m.src.spots.find((q) => q.kind === kind); if (!s) return; const el = h('span', { class: 'tn-mp-pin live' }, anyIcon(ico)); tooltip(el, name); add(m.p.x + s.x / 16, m.p.y + s.y / 16 - up, el, 12); };
    const seen = (p) => p.y < e.y1 && p.y + p.h > e.y0;
    if (seen(place('plaza'))) { plaque('plaza', NAME.plaza, { top: -1 }); spot('plaza', 'market', 'market', '交易行', 5); spot('plaza', 'tram', 'tram', '电车站', 3); }
    const lo = Math.max(1, n > 24 ? myTown() - 12 : 1), hi = Math.min(n, lo + 24), list = new Set([1, 2]); for (let i = lo; i <= hi; i++) list.add(i);
    for (const i of list) {
      const T = 'T' + i, key = 'town:' + T; if (i > n || !exists(key, n) || !seen(place(key))) continue;
      plaque(key, game.content.townName(T), { top: -1, mine: i === myTown() && homeKey(T, (game.state && game.state.slot) | 0) === key });
      for (const k of ['wild', 'wild2', 'wild3']) if (exists(k + ':' + T, n)) plaque(k + ':' + T, NAME[k], { top: 3 });
      spot(key, 'market', 'market', '交易行', 4); spot(key, 'seedshop', 'sprout', '种子铺', 5); spot(key, 'station', 'coin', '收购站', 5); spot(key, 'tram', 'tram', '电车站', 3); spot(key, 'bell', 'pix:bell', '大钟', 3);
    }
    /* 往西的街：和镇中心是一个镇，每条街挂自己的名字 */
    const sg = homeKey('T1', (game.state && game.state.slot) | 0), inT1 = myTown() === 1;
    for (let s = 1; s <= streetCount(); s++) { const key = 'street:T1-' + s; if (seen(place(key))) plaque(key, streetName(townPlan(), s), { top: -1, mine: inT1 && key === sg }); }
    /* 这个镇的邻居：名字写在自家房子底下（不管住在哪条街） */
    const w = W(), t = townNo((w.view && w.view.town) || (game.state && game.state.town)) || myTown();
    for (const m of w.members || []) { const mt = c.map(homeKey('T' + t, m.slot)), q = mt && plotOf(mt.src, m.slot); if (!q || (t === myTown() && game.state && m.slot === game.state.slot)) continue; add(mt.p.x + q.farm.x + q.farm.w / 2, mt.p.y + q.farm.y + q.farm.h / 2, h('span', { class: 'tn-mp-who' }, m.name || '邻居'), 8); }
    const hm = home(); if (hm) add(hm.x, hm.y - 4.6, h('span', { class: 'tn-mp-home' }, uiIcon('home'), h('b', null, '我的家')), 0, { z: 3 });
    return l;
  }
  const people = new Map();
  /* 大地图上的小车：和街上停着的那辆一模一样（颜色也是自己的） */
  function wheels() { const p = pixels((W().bike && W().bike.frame()) || ''); const c = h('canvas', { width: p ? p.w : 1, height: p ? p.h : 1 }), g = p && c.getContext('2d'); if (g) g.putImageData(new ImageData(new Uint8ClampedArray(p.data), p.w, p.h), 0, 0); return c; }
  function walkers() {                 /* 会动的：自己、附近的人、指路的终点 */
    const b = big, m = me(), seen = new Set();
    const put = (id, x, y, make, z) => { seen.add(id); let p = people.get(id); if (!p) { p = { el: make(), min: 0, z }; p.el.hidden = true; people.set(id, p); b.pins.appendChild(p.el); } if (p.x !== x || p.y !== y) { p.x = x; p.y = y; b.dirty = true; } };
    const gl = goal(); if (gl) put('goal', gl.x, gl.y, () => { const c = h('canvas', { class: 'tn-mp-flag', width: 7, height: 8 }), g = c.getContext('2d'); if (g) stamp(g, FLAG, 3.5, 4, 1); return c; }, 4);
    const bk = bike(); if (bk) put('bike', bk.x, bk.y, () => { const e = h('span', { class: 'tn-mp-bike' }, wheels()); tooltip(e, '你的自行车'); return e; }, 3);
    for (const p of folk()) put('p:' + p.uid, p.x, p.y, () => h('span', { class: 'tn-mp-peer' }, h('span', { class: 'tn-mp-face' }, avatar(p.look, { w: 18, h: 17 })), h('b', null, p.name)), 5);
    if (m) put('me', m.x, m.y, () => h('span', { class: 'tn-mp-me' }, h('span', { class: 'tn-mp-face' }, avatar((game.state && game.state.look) || W().player.look, { w: 18, h: 17 })), h('i')), 6);
    for (const [id, p] of people) if (!seen.has(id)) { p.el.remove(); people.delete(id); b.dirty = true; }
  }
  function placePins() {
    const b = big, v = b.v, near = b.to.z;
    const set = (p) => {
      const x = (p.x - v.x) * v.z + b.w / 2, y = (p.y - v.y) * v.z + b.h / 2, off = near < p.min || x < -90 || y < -30 || x > b.w + 90 || y > b.h + 40;
      if (p.el.hidden !== off) p.el.hidden = off;
      if (!off) p.el.style.transform = 'translate(' + Math.round(x) + 'px,' + Math.round(y) + 'px)';
    };
    b.list.forEach(set); people.forEach(set);
    const m = me(), out = m && (Math.abs(m.x - v.x) * v.z > b.w / 2 || Math.abs(m.y - v.y) * v.z > b.h / 2); if (b.lost !== out) { b.lost = out; b.meBtn.classList.toggle('call', !!out); }
  }
  /* 远近：按着的那一点不动 */
  function zoom(dir, px, py) {
    const b = big; if (!b) return; const i = Math.max(0, Math.min(ZOOMS.length - 1, ZOOMS.indexOf(b.to.z) + dir)), z = ZOOMS[i]; if (z === b.to.z) return;
    const ax = (px === undefined ? b.w / 2 : px) - b.w / 2, ay = (py === undefined ? b.h / 2 : py) - b.h / 2;
    b.anim = { t: now(), z0: b.v.z, ax, ay, wx: b.v.x + ax / b.v.z, wy: b.v.y + ay / b.v.z }; b.to = { z }; lastZ = z; b.S = z <= 4 ? 2 : 4; b.vx = b.vy = 0; b.fly = null; b.dirty = true;
    b.box.dataset.z = z; b.plus.disabled = i === ZOOMS.length - 1; b.minus.disabled = i === 0;
  }
  function flyTo(x, y) { const b = big; if (!b) return; b.vx = b.vy = 0; b.fly = still ? null : { t: now(), x0: b.v.x, y0: b.v.y, x, y }; if (still) { b.v.x = x; b.v.y = y; } b.dirty = true; }

  function step(t) {
    const b = big, dt = Math.min(0.05, (t - b.last) / 1000 || 0); b.last = t;
    const w = b.box.clientWidth, hh = b.box.clientHeight, r = dpr(); if (!w || !hh) return;
    if (w !== b.w || hh !== b.h || r !== b.r) { b.w = w; b.h = hh; b.r = r; b.cv.width = Math.round(w * r); b.cv.height = Math.round(hh * r); b.dirty = true; }
    if (b.anim) {
      const a = b.anim, q = still ? 1 : Math.min(1, (t - a.t) / 150), e = 1 - (1 - q) * (1 - q); b.v.z = a.z0 + (b.to.z - a.z0) * e; b.v.x = a.wx - a.ax / b.v.z; b.v.y = a.wy - a.ay / b.v.z; if (q >= 1) { b.v.z = b.to.z; b.anim = null; } b.dirty = true;
    }
    if (b.fly) { const f = b.fly, q = Math.min(1, (t - f.t) / 320), e = 1 - Math.pow(1 - q, 3); b.v.x = f.x0 + (f.x - f.x0) * e; b.v.y = f.y0 + (f.y - f.y0) * e; if (q >= 1) b.fly = null; b.dirty = true; }
    let kx = 0, ky = 0; for (const c of held) { kx += ARROWS[c][0]; ky += ARROWS[c][1]; }
    if (kx || ky) { b.v.x += kx * 900 * dt / b.v.z; b.v.y += ky * 900 * dt / b.v.z; b.vx = b.vy = 0; b.fly = null; b.dirty = true; }
    if (!b.drag && (b.vx || b.vy)) { b.v.x -= b.vx * dt / b.v.z; b.v.y -= b.vy * dt / b.v.z; const d = Math.exp(-dt * 4.5); b.vx *= d; b.vy *= d; if (Math.hypot(b.vx, b.vy) < 12) b.vx = b.vy = 0; b.dirty = true; }
    if (t - b.seen > 120) { b.seen = t; walkers(); }
    if (b.dirty) {
      b.dirty = false; const x = b.v.x, y = b.v.y; clampView(b.v, b.range, b.w / b.v.z, b.h / b.v.z); if (b.v.x !== x) b.vx = 0; if (b.v.y !== y) b.vy = 0;
      b.miss = draw(b.g, b.cv.width, b.cv.height, b.v, b.S); zones(b.g, b.cv.width, b.cv.height, b.v); placePins();
      const cx = b.v.x / CH - 0.5, cy = b.v.y / CH - 0.5; b.miss.sort((p, q) => Math.hypot(p[1] - cx, p[2] - cy) - Math.hypot(q[1] - cx, q[2] - cy));
    }
    /* 新块：从中间往外画，一帧只花这么几毫秒，拖着的时候也不顿 */
    if (b.miss.length) { const t0 = now(); do { const [S, cx, cy] = b.miss.shift(); if (!tiles.has(idOf(S, cx, cy))) paint(S, cx, cy); } while (b.miss.length && now() - t0 < 10); b.dirty = true; }
  }

  function openMap() {
    if (!me()) return null;
    getChart();
    const m = me(), cv = h('canvas', { class: 'tn-mp-cv' }), pins = h('div', { class: 'tn-mp-pins' }), box = h('div', { class: 'tn-mp-box', 'data-z': lastZ }, cv, pins);
    const btn = (icon, title, fn, cls) => iconButton({ icon, title, onClick: fn, class: cls });
    const plus = btn('plus', '近一点', () => zoom(1)), minus = btn('minus', '远一点', () => zoom(-1));
    const homeBtn = btn('home', '看看我的家', () => { const q = home(); if (q) flyTo(q.x, q.y); }), meBtn = btn('user', '回到我这儿', () => { const q = me(); if (q) flyTo(q.x, q.y); }, 'tn-mp-find');
    const tools = h('div', { class: 'tn-mp-tools' }, meBtn, homeBtn, h('span', { class: 'tn-mp-gap' }), plus, minus);
    const b = { cv, g: cv.getContext('2d'), box, pins, plus, minus, meBtn, v: { x: m.x, y: m.y, z: lastZ }, to: { z: lastZ }, S: lastZ <= 4 ? 2 : 4, vx: 0, vy: 0, drag: null, anim: null, fly: null, w: 0, h: 0, r: 0, last: now(), seen: 0, dirty: true, miss: [], list: [], range: range(), lost: null };
    plus.disabled = lastZ === ZOOMS[ZOOMS.length - 1]; minus.disabled = lastZ === ZOOMS[0];
    const legend = h('div', { class: 'tn-mp-key' }, Object.values(KINDS).map((k) => h('span', null, h('i', { style: { background: k.color } }), k.name)));
    const panel = openPanel({ name: 'map', title: '地图', icon: 'map', cls: 'tn-mp', coins: false, render(body) { body.append(h('div', { class: 'tn-mp-frame' }, box, legend, tools)); }, onClose() { big = null; held.clear(); people.clear(); mm.sig = ''; } });
    const gap = panel.head.querySelector('.tn-pgap'); if (gap) gap.after(h('span', { class: 'tn-mp-how', 'aria-hidden': 'true' }, h('span', null, uiIcon('hand'), '拖着看'), h('span', null, h('kbd', { class: 'tn-mm-key' }, 'M'), '收起来')));
    big = b; b.list = pinsOf(towns()); b.list.sort((p, q) => (p.z || 1) - (q.z || 1)); b.list.forEach((p) => pins.appendChild(p.el)); walkers();

    /* ---- 拖：松手还会滑一小段 */
    box.addEventListener('pointerdown', (e) => {
      if (e.button > 0) return; b.drag = { id: e.pointerId, x: e.clientX, y: e.clientY, log: [[now(), e.clientX, e.clientY]] }; b.vx = b.vy = 0; b.fly = null; if (b.anim) { b.v.z = b.to.z; b.anim = null; }
      try { box.setPointerCapture(e.pointerId); } catch (er) { /* 老浏览器 */ } box.classList.add('grab'); e.preventDefault(); panel.el.focus({ preventScroll: true });
    });
    box.addEventListener('pointermove', (e) => {
      const d = b.drag; if (!d || e.pointerId !== d.id) return;
      b.v.x -= (e.clientX - d.x) / b.v.z; b.v.y -= (e.clientY - d.y) / b.v.z; clampView(b.v, b.range, b.w / b.v.z, b.h / b.v.z); d.x = e.clientX; d.y = e.clientY; d.log.push([now(), d.x, d.y]); if (d.log.length > 8) d.log.shift(); b.dirty = true;
    });
    const drop = (e) => {
      const d = b.drag; if (!d || e.pointerId !== d.id) return; b.drag = null; box.classList.remove('grab');
      const t = now(), l = d.log.filter((q) => t - q[0] < 90); if (still || l.length < 2 || e.type !== 'pointerup') return;
      const a = l[0], z = l[l.length - 1], s = Math.max(0.016, (z[0] - a[0]) / 1000), cap = (v) => Math.max(-2600, Math.min(2600, v)); b.vx = cap((z[1] - a[1]) / s); b.vy = cap((z[2] - a[2]) / s);
    };
    box.addEventListener('pointerup', drop); box.addEventListener('pointercancel', drop);
    box.addEventListener('dblclick', (e) => { const r = box.getBoundingClientRect(); zoom(e.shiftKey ? -1 : 1, e.clientX - r.left, e.clientY - r.top); });
    /* ---- 触控板两指滑、滚轮：挪；捏合（浏览器会带上 ctrlKey）：远近 */
    let pinch = 0, rest = 0;
    box.addEventListener('wheel', (e) => {
      e.preventDefault(); e.stopPropagation(); const u = e.deltaMode === 1 ? 24 : e.deltaMode === 2 ? b.h : 1;
      if (e.ctrlKey || e.metaKey) { const t = now(); if (t - rest > 250) pinch = 0; rest = t; pinch -= e.deltaY * u; if (Math.abs(pinch) > 22 && !b.anim) { const r = box.getBoundingClientRect(); zoom(pinch > 0 ? 1 : -1, e.clientX - r.left, e.clientY - r.top); pinch = 0; } return; }
      const sx = e.shiftKey && !e.deltaX; b.v.x += (sx ? e.deltaY : e.deltaX) * u / b.v.z; b.v.y += (sx ? 0 : e.deltaY) * u / b.v.z; clampView(b.v, b.range, b.w / b.v.z, b.h / b.v.z); b.vx = b.vy = 0; b.fly = null; b.dirty = true;
    }, { passive: false });
    let gs = 1; box.addEventListener('gesturestart', (e) => { e.preventDefault(); gs = 1; }); box.addEventListener('gesturechange', (e) => { e.preventDefault(); const q = e.scale / gs; if ((q > 1.35 || q < 0.74) && !b.anim) { const r = box.getBoundingClientRect(); zoom(q > 1 ? 1 : -1, e.clientX - r.left, e.clientY - r.top); gs = e.scale; } });
    try { step(now()); } catch (er) { console.error('[map]', er); }
    return panel;
  }
  ui.registerPanel('map', openMap);

  // ================================================================ 键
  const mine = () => { const p = currentPanel(); return p && p.name === 'map' && big; };
  bindKey('KeyM', (e) => { if (mine()) { if (!e.repeat) closePanel(); return true; } if (isOpen() || e.repeat || !mm.on || document.documentElement.classList.contains('tn-story-on')) return false; openByName('map'); return true; });
  for (const c in ARROWS) bindKey(c, () => { if (!mine()) return false; held.add(c); return true; });
  for (const c of ['Equal', 'NumpadAdd']) bindKey(c, () => mine() && (zoom(1), true)); for (const c of ['Minus', 'NumpadSubtract']) bindKey(c, () => mine() && (zoom(-1), true));
  window.addEventListener('keyup', (e) => held.delete(e.code), true); window.addEventListener('blur', () => held.clear());

  // ================================================================ 转起来：进了游戏、忙过开头那一阵再说
  let bad = 0, look = 0;
  function loop(t) {
    requestAnimationFrame(loop);
    try { const n = now(); if (big) step(n); else if (mm.on && n - look >= 80) { look = n; miniDraw(); } } catch (e) { if (bad++ < 3) console.error('[map]', e); }
  }
  const wait = setInterval(() => {
    if (!game.state || !W().art || !O() || !O().cur || !W().place) return;
    clearInterval(wait); setTimeout(async () => { await warm(['tree_oak_a', 'bridge_l', 'mini_b', 'slime_hop_2', 'bell', 'nest', 'xmas_tree']); later(() => { mm.on = true; mini.hidden = false; loop(0); }); }, 700);
  }, 250);
  ui.map = { mini, open: openMap, view: () => big && { x: big.v.x, y: big.v.y, z: big.to.z, w: big.w, h: big.h, wait: big.miss.length }, go(x, y, z) { if (!big) return; if (z && ZOOMS.includes(z)) { big.to.z = big.v.z = lastZ = z; big.S = z <= 4 ? 2 : 4; big.box.dataset.z = z; } big.v.x = x; big.v.y = y; big.dirty = true; }, me, home, tiles: () => tiles.size, get chart() { return getChart(); } };
}
