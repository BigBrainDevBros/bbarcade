/* 界面地基：造节点、图集、图标、面板外壳、按钮、加减器、气泡、提示、飘字、键盘。
   A（hud / bag / shop）和 B（market / cook / fishing / look / notice / account / help / guide）都 import 这个文件。
   导出名定下来就不改（见 NOTES.md「界面 core 可用」）。

   设计约定（照 UI_SPEC.md）：
   - 一切尺寸都是“美术像素 × --px”，--px 宽屏 3、窄屏 2，由 ui.css 的媒体查询定；JS 里要数字时用 px()。
   - 框、按钮、格子一律用 assets/ui/*.png 做 border-image，类名见 ui.css（.tn-panel .tn-card .tn-inset .tn-btn .tn-slot …）。
   - 图集 JSON 运行时 fetch，坐标不抄进代码；图没到 / 缺帧时画带问号的纸色方块，不报错。 */

import { pix } from './pix.js';

const ASSETS = new URL('../../assets/', import.meta.url);
const ROOT_ID = 'ui';

// ---------------------------------------------------------------------------
// 造节点：h('div', { class: 'x', onClick: fn, style: { … } }, '文字', child, [更多])
// ---------------------------------------------------------------------------
export function h(tag, props, ...children) {
  const el = document.createElement(tag);
  if (props) {
    for (const [k, v] of Object.entries(props)) {
      if (v === undefined || v === null || v === false) continue;
      if (k === 'class' || k === 'className') el.className = Array.isArray(v) ? v.filter(Boolean).join(' ') : v;
      else if (k === 'style' && typeof v === 'object') { for (const [sk, sv] of Object.entries(v)) { if (sk.startsWith('--')) el.style.setProperty(sk, sv); else el.style[sk] = sv; } }
      else if (k === 'dataset') Object.assign(el.dataset, v);
      else if (k.startsWith('on') && typeof v === 'function') el.addEventListener(k.slice(2).toLowerCase(), v);
      else if (k === 'text') el.textContent = v;
      else if (k === 'html') el.innerHTML = v;
      else if (v === true) el.setAttribute(k, '');
      else el.setAttribute(k, v);
    }
  }
  append(el, children);
  return el;
}
function append(el, children) {
  for (const c of children) {
    if (c === null || c === undefined || c === false) continue;
    if (Array.isArray(c)) append(el, c);
    else el.appendChild(c instanceof Node ? c : document.createTextNode(String(c)));
  }
}

/** 当前像素倍数（3 或 2） */
export function px() {
  const v = parseInt(getComputedStyle(document.documentElement).getPropertyValue('--px'), 10);
  return v > 0 ? v : 3;
}

// ---------------------------------------------------------------------------
// 共享状态：game 对象、面板注册表
// ---------------------------------------------------------------------------
let G = null;
export function setGame(game) { G = game; }
export function getGame() { return G; }
export function sfx(name) { try { if (G && G.sfx) G.sfx.play(name); } catch (e) { /* 声音出错不影响 */ } }

export function uiRoot() {
  let r = document.getElementById(ROOT_ID);
  if (!r) { r = h('div', { id: ROOT_ID }); document.body.appendChild(r); }
  return r;
}

// ---------------------------------------------------------------------------
// 图集
// ---------------------------------------------------------------------------
const SHEETS = { items: 'items', icons: 'ui_icons', props: 'props', terrain: 'terrain', xmas: 'xmas', shoes: 'shoes', pets: 'pets', party: 'party', lux: 'lux', village: 'village' };
const sheetData = {};        // key → { url, w, h, frames }
let sheetsPromise = null;

/** 读图集 JSON（items、ui_icons）。只读一次；失败也兑现（图标会画成问号方块） */
export function loadSheets() {
  if (sheetsPromise) return sheetsPromise;
  sheetsPromise = Promise.all(Object.entries(SHEETS).map(async ([key, file]) => {
    try {
      const res = await fetch(new URL(file + '.json', ASSETS));
      const j = await res.json();
      sheetData[key] = { url: new URL(j.image || file + '.png', ASSETS).href, w: j.size[0], h: j.size[1], frames: j.frames || {} };
    } catch (e) {
      sheetData[key] = { url: '', w: 0, h: 0, frames: {} };
      if (typeof console !== 'undefined') console.warn('[ui] 图集没读到：' + file);
    }
  })).then(() => sheetData);
  return sheetsPromise;
}
export function sheetsReady() { return !!(sheetData.items && sheetData.icons); }

// 手（快捷栏第一格）：图集里没有，就地用调色板画一只 16×16 的像素手
const HAND = [
  '................',
  '......##........',
  '.....#cc#.##....',
  '.....#cc##cc#...',
  '.....#cc#cc#.##.',
  '..##.#cc#cc##cc#',
  '.#cc##cc#cc#cc#.',
  '.#ccc#cc#cc#cc#.',
  '..#ccccccccccc#.',
  '..#cccccccccccc#',
  '...#ccccccccccc#',
  '...#cccccccccc#.',
  '....#cccccccc#..',
  '....#ddddddd#...',
  '.....#######....',
  '................',
];
let handURL = null;
function handImage() {
  if (handURL) return handURL;
  try {
    const c = document.createElement('canvas'); c.width = 16; c.height = 16;
    const g = c.getContext('2d');
    const col = { '#': '#2B2228', c: '#FFD9B0', d: '#E5B07F' };
    HAND.forEach((row, y) => [...row].forEach((ch, x) => { if (col[ch]) { g.fillStyle = col[ch]; g.fillRect(x, y, 1, 1); } }));
    handURL = c.toDataURL();
  } catch (e) { handURL = ''; }
  return handURL;
}

function paintFrame(el, key, frame, scale) {
  let sh = sheetData[key], f = sh && sh.frames[frame];
  // 圣诞礼物、大鱼和巨型鱼的图标在另一张图里（xmas.png）
  // 跑鞋在 shoes.png 里
  if (!f && key === 'items') for (const k of ['xmas', 'shoes', 'pets', 'party', 'lux']) if (sheetData[k] && sheetData[k].frames[frame]) { sh = sheetData[k]; f = sh.frames[frame]; break; }
  el.classList.remove('tn-missing');
  if ((!f || !sh.url) && frame === 'icon_hand') {
    // 图集里没有手：用就地画的那只
    const u = handImage();
    if (u) { el.style.backgroundImage = 'url("' + u + '")'; for (const [k, v] of [['--fx', 0], ['--fy', 0], ['--sw', 16], ['--sh', 16]]) el.style.setProperty(k, v); return true; }
  }
  if (!f || !sh.url) { el.classList.add('tn-missing'); el.style.backgroundImage = ''; return false; }
  el.style.backgroundImage = 'url("' + sh.url + '")';
  el.style.setProperty('--fx', f.x); el.style.setProperty('--fy', f.y);
  el.style.setProperty('--fw', f.w); el.style.setProperty('--fh', f.h);
  el.style.setProperty('--sw', sh.w); el.style.setProperty('--sh', sh.h);
  if (scale) el.style.setProperty('--s', scale);
  return true;
}

function iconEl(key, frame, scale, extraClass) {
  const el = h('span', { class: ['tn-ico', extraClass], 'aria-hidden': 'true' });
  if (scale) el.style.setProperty('--s', scale);
  el.style.setProperty('--fw', 16); el.style.setProperty('--fh', 16);
  if (sheetsReady()) paintFrame(el, key, frame, scale);
  else { el.classList.add('tn-loading'); loadSheets().then(() => { el.classList.remove('tn-loading'); paintFrame(el, key, frame, scale); }); }
  return el;
}

/** 物品图标（16×16 × scale；不传 scale 就跟着 --px）。id 是物品 id（'turnip'、'seed_corn'），'hand' 是空手 */
export function itemIcon(id, scale) { return id === 'hand' ? iconEl('icons', 'icon_hand', scale, 'tn-item') : iconEl('items', 'item_' + id, scale, 'tn-item'); }
/** 界面图标：'bag' 'coin' 'close' …（帧名 icon_<名>）；'pix:dice' 这种是 pix.js 里就地画的 */
export function uiIcon(name, scale) {
  if (typeof name === 'string' && name.startsWith('pix:')) { const p = pix(name.slice(4), 'tn-uiico'); if (scale) p.style.setProperty('--s', scale); return p; }
  if (typeof name === 'string' && name.startsWith('lux:')) return iconEl('lux', 'ic_' + name.slice(4), scale, 'tn-uiico');   // 皇冠、掉价箭头
  return iconEl('icons', 'icon_' + name, scale, 'tn-uiico');
}
/** 场景物件的整张图（props.png 里的帧，比如 'clock_tower' 'tram' 'stall_a'），按帧的真实大小 × scale */
export function propIcon(frame, scale) { return iconEl('props', frame, scale, 'tn-prop'); }
/** 村庄成长的图（village.png：新房子、等级牌、活动的小图标和画） */
export function vilIcon(frame, scale) { return iconEl('village', frame, scale, 'tn-prop'); }
/** 图集里一帧多大：{ w, h }；还没读到是 null */
export function frameSize(sheet, frame) { const sh = sheetData[sheet]; return (sh && sh.frames[frame]) || null; }
/** 图集里的一帧单独抠成一张小图（dataURL），给要横向平铺的东西用（比如铁轨）。读不到就兑现成 '' */
const frameURLs = new Map();
export function frameURL(sheet, frame) {
  const key = sheet + ':' + frame;
  if (frameURLs.has(key)) return frameURLs.get(key);
  const p = loadSheets().then(() => new Promise((ok) => {
    const sh = sheetData[sheet], f = sh && sh.frames[frame];
    if (!f || !sh.url) return ok('');
    const img = new Image();
    img.onload = () => { try { const c = document.createElement('canvas'); c.width = f.w; c.height = f.h; c.getContext('2d').drawImage(img, f.x, f.y, f.w, f.h, 0, 0, f.w, f.h); ok(c.toDataURL()); } catch (e) { ok(''); } };
    img.onerror = () => ok('');
    img.src = sh.url;
  }));
  frameURLs.set(key, p);
  return p;
}
/** 'item:turnip' / 'ui:coin' / 'prop:tram' 这种写法 → 图标 */
export function anyIcon(spec, scale) {
  const s = String(spec || '');
  if (s.startsWith('item:')) return itemIcon(s.slice(5), scale);
  if (s.startsWith('prop:')) return propIcon(s.slice(5), scale);
  if (s.startsWith('vil:')) return vilIcon(s.slice(4), scale);
  return uiIcon(s.startsWith('ui:') ? s.slice(3) : s, scale);
}

/**
 * 小人头像：从人物图里裁上半截（头 + 肩），画在一块小 canvas 上，按 --px 整数倍放大。
 * avatar(look, { w: 20, h: 18, scale: 数字（不给就跟着 --as / --u）, frame, class }) → <canvas>；世界没准备好时画一个纸色方块。
 */
export function avatar(look, o = {}) {
  const W = o.w || 20, H = o.h || 18;
  // 放大倍数默认跟着 --u；外面可以用 CSS 变量 --as 改（比如排行榜里小一号：calc((var(--px) - 1) * 1px)）
  const size = o.scale ? o.scale + 'px' : 'var(--as, var(--u))';
  const cv = h('canvas', { class: ['tn-ava', o.class], width: W, height: H, style: { width: 'calc(' + W + ' * ' + size + ')', height: 'calc(' + H + ' * ' + size + ')' }, 'aria-hidden': 'true' });
  const g = cv.getContext('2d'); g.imageSmoothingEnabled = false;
  let sp = null;
  try { sp = look && G && G.world && G.world.charSprite ? G.world.charSprite(look, o.frame || 'idle_down_0') : null; } catch (e) { sp = null; }
  // 帽子会往上伸：戴帽子时从帧的最上一行开始取，免得帽顶被切
  const dy = sp && sp.h > 32 ? sp.h - 34 : look && Number.isInteger(look.hat) && look.hat >= 0 ? 0 : 1;   // 圣诞帽特别高，往下挪几行才看得见脸
  if (sp) g.drawImage(sp.canvas, sp.x + 2 + Math.floor((20 - W) / 2), sp.y + dy, W, H, 0, 0, W, H);
  else { g.fillStyle = '#E8D7B0'; g.fillRect(4, 3, W - 8, H - 3); }
  return cv;
}

/** 还剩多久：“3 天 5 小时”“2 小时 10 分”“8 分钟” */
export function timeLeft(ms) {
  if (!(ms > 0)) return '马上';
  const d = Math.floor(ms / 86400000);
  if (d >= 1) { const hh = Math.floor((ms % 86400000) / 3600000); return d + ' 天' + (hh ? ' ' + hh + ' 小时' : ''); }
  return durationText(ms);
}
/** 多久以前：“刚刚”“5 分钟前”“3 小时前”“2 天前” */
export function agoText(at, now) {
  const ms = Math.max(0, (now || Date.now()) - at);
  if (ms < 60000) return '刚刚';
  if (ms < 3600000) return Math.floor(ms / 60000) + ' 分钟前';
  if (ms < 86400000) return Math.floor(ms / 3600000) + ' 小时前';
  return Math.floor(ms / 86400000) + ' 天前';
}
/** 往 <head> 里加一份样式表（同一个 id 只加一次） */
export function useCss(id, href) {
  if (typeof document === 'undefined' || document.getElementById(id)) return;
  document.head.appendChild(h('link', { id, rel: 'stylesheet', href }));
}
/** 后端返回的错误 → 能给玩家看的一句话 */
export function errText(r, fallback) { return (r && r.error ? (typeof r.error === 'string' ? r.error : r.error.msg) : '') || fallback || '没成功，等会儿再试'; }
/** 调一个可能抛错 / 可能不存在的后端方法：出错时返回 { ok:false, error } 或 fallback */
export async function call(fn, fallback) {
  try { const r = await fn(); return r === undefined ? fallback : r; }
  catch (e) { if (typeof console !== 'undefined') console.warn('[ui] 后端出错', e && e.message); return fallback !== undefined ? fallback : { ok: false, error: { code: 'net', msg: '没连上，等会儿再试' } }; }
}

// ---------------------------------------------------------------------------
// 文字小工具
// ---------------------------------------------------------------------------
export function itemName(id) {
  if (id === 'hand') return '空手';
  const it = G && G.content && G.content.ITEMS && Object.prototype.hasOwnProperty.call(G.content.ITEMS, id) ? G.content.ITEMS[id] : null;
  if (it) return it.name;
  const tag = G && G.content && G.content.TAGS && G.content.TAGS[id];
  return tag ? tag.name : id;
}
/** 毫秒 → “6 分钟” “2 小时” “1 小时 30 分” */
export function durationText(ms) {
  const m = Math.max(1, Math.ceil(ms / 60000));
  if (m < 60) return m + ' 分钟';
  const hh = Math.floor(m / 60), mm = m % 60;
  return hh + ' 小时' + (mm ? ' ' + mm + ' 分' : '');
}
/** 数字加千分位：12,345 */
export function num(n) { return Number(n || 0).toLocaleString('en-US'); }
/** 铜板：图标 + 数字 */
export function coins(n, opts = {}) { return h('span', { class: ['tn-coins', opts.class] }, uiIcon('coin', opts.scale), h('b', { class: 'tn-num' }, num(n))); }
export const SEASON_ZH = { spring: '春', summer: '夏', autumn: '秋', winter: '冬' };

// ---------------------------------------------------------------------------
// 按钮、加减器、标签页、徽章、空状态
// ---------------------------------------------------------------------------
/**
 * button({ label, icon, item, onClick, kind, disabled, title, small })
 * kind: 'primary'（黄油色，默认）| 'plain'（纸色）| 'danger'；icon 是界面图标名，item 是物品 id。
 * 返回 <button>，多一个 .setDisabled(bool, label?) 方法。
 */
export function button(o = {}) {
  const b = h('button', { type: 'button', class: ['tn-btn', o.kind && 'tn-btn-' + o.kind, o.small && 'tn-btn-sm', o.class], title: o.title || null, 'aria-label': o.title || o.label || null });
  const fill = (label) => {
    b.textContent = '';
    if (o.icon) b.appendChild(uiIcon(o.icon));
    if (o.item) b.appendChild(itemIcon(o.item));
    if (label !== undefined && label !== null && label !== '') b.appendChild(h('span', { class: 'tn-btn-t' }, label));
  };
  fill(o.label);
  b.setLabel = (label) => fill(label);
  b.setDisabled = (dis, label) => { b.disabled = !!dis; if (label !== undefined) fill(label); };
  if (o.disabled) b.disabled = true;
  b.addEventListener('click', (e) => { if (b.disabled) return; sfx(o.sound || 'click'); if (o.onClick) o.onClick(e); });
  if (o.title && o.tip !== false) tooltip(b, o.title);
  return b;
}

/** 方形图标按钮（右上角那排、面板关闭叉） */
export function iconButton(o = {}) {
  const b = button({ ...o, label: null, class: ['tn-ibtn', o.class].filter(Boolean).join(' ') });
  return b;
}

/**
 * stepper({ min, max, value, step, onChange, all })：[-] 数字 [+]（all: true 时再加一个“全部”）
 * 返回元素，带 .value（读）、.set(v)、.setMax(max)
 */
export function stepper(o = {}) {
  let min = o.min ?? 1, max = o.max ?? 99, val = clamp(o.value ?? min, min, max);
  const step = o.step || 1;
  const out = h('b', { class: 'tn-step-n tn-num' }, String(val));
  const minus = h('button', { type: 'button', class: 'tn-step-b', 'aria-label': '少一点' }, uiIcon('minus'));
  const plus = h('button', { type: 'button', class: 'tn-step-b', 'aria-label': '多一点' }, uiIcon('plus'));
  const allB = o.all ? h('button', { type: 'button', class: 'tn-step-all' }, '全部') : null;
  const el = h('span', { class: 'tn-step' }, minus, out, plus, allB);
  function clamp(v, a, b) { return Math.max(a, Math.min(b, v)); }
  function sync() {
    out.textContent = String(val);
    minus.disabled = val <= min; plus.disabled = val >= max;
    if (allB) allB.disabled = val >= max;
    el.classList.toggle('tn-off', max < min);
  }
  function set(v, quiet) { const nv = clamp(Math.round(v), min, Math.max(min, max)); if (nv === val && quiet !== false) { sync(); return; } val = nv; sync(); if (!quiet && o.onChange) o.onChange(val); }
  // 按住连加：先停一下，再越来越快
  function hold(btn, d) {
    let t = null;
    const go = (delay) => { set(val + d * step); t = setTimeout(() => go(Math.max(40, delay * 0.7)), delay); };
    btn.addEventListener('pointerdown', (e) => { if (btn.disabled) return; e.preventDefault(); sfx('click'); go(380); });
    const stop = () => { if (t) clearTimeout(t); t = null; };
    btn.addEventListener('pointerup', stop); btn.addEventListener('pointerleave', stop); btn.addEventListener('pointercancel', stop);
    // 键盘（回车 / 空格）触发的 click：detail 是 0；鼠标的已经在 pointerdown 里加过了
    btn.addEventListener('click', (e) => { if (e.detail === 0 && !btn.disabled) { sfx('click'); set(val + d * step); } });
  }
  hold(minus, -1); hold(plus, 1);
  if (allB) allB.addEventListener('click', () => { sfx('click'); set(max); });
  el.set = (v) => set(v, true);
  el.setMax = (m) => { max = m; if (val > max) val = Math.max(min, max); sync(); };
  Object.defineProperty(el, 'value', { get: () => val });
  sync();
  return el;
}

/** tabs({ items: [{ id, label, icon }], value, onChange }) → 元素（.set(id)） */
export function tabs(o) {
  let cur = o.value;
  const btns = new Map();
  const el = h('div', { class: 'tn-tabs', role: 'tablist' });
  for (const it of o.items) {
    const b = h('button', { type: 'button', class: 'tn-tab', role: 'tab' }, it.icon ? uiIcon(it.icon) : null, h('span', null, it.label));
    b.addEventListener('click', () => { if (cur === it.id) return; sfx('tab'); set(it.id); if (o.onChange) o.onChange(it.id); });
    btns.set(it.id, b); el.appendChild(b);
  }
  function set(id) { cur = id; for (const [k, b] of btns) { b.classList.toggle('on', k === id); b.setAttribute('aria-selected', k === id ? 'true' : 'false'); } }
  set(cur);
  el.set = set;
  return el;
}

export function badge(text, kind) { return h('span', { class: ['tn-badge', kind && 'tn-badge-' + kind] }, text); }
export function divider() { return h('div', { class: 'tn-divider' }); }

/** 今天是哪一季第几天：'冬 4/7'。T = 规则里的 time */
export const dayText = (T, now) => (SEASON_ZH[T.season(now)] || '') + ' ' + (T.seasonDay(now) + 1) + '/7';
/** 空状态 / 加载中 / 出错（B 的交易行要用） */
export function emptyState(text, icon = 'search') { return h('div', { class: 'tn-empty' }, uiIcon(icon, Math.max(2, px())), h('p', null, text)); }
export function loadingState(text = '正在翻账本…') { return h('div', { class: 'tn-empty tn-loadingbox' }, h('i', { class: 'tn-dots' }, h('i'), h('i'), h('i')), h('p', null, text)); }
export function errorState(text = '没连上，等会儿再试', retry) {
  return h('div', { class: 'tn-empty tn-err' }, uiIcon('close', Math.max(2, px())), h('p', null, text), retry ? button({ label: '再试一次', kind: 'plain', small: true, onClick: retry }) : null);
}

// ---------------------------------------------------------------------------
// 气泡（悬着出名字）。触屏上不出。
// ---------------------------------------------------------------------------
let tipEl = null, tipFor = null;
export function tooltip(el, text) {
  el.dataset.tip = typeof text === 'function' ? '' : text;
  if (typeof text === 'function') el._tipFn = text;
  if (el._tipBound) return el;
  el._tipBound = true;
  el.addEventListener('pointerenter', (e) => { if (e.pointerType === 'touch') return; showTip(el); });
  el.addEventListener('pointerleave', () => hideTip(el));
  el.addEventListener('pointerdown', () => hideTip(el));
  el.addEventListener('focus', () => { if (el.matches(':focus-visible')) showTip(el); });
  el.addEventListener('blur', () => hideTip(el));
  return el;
}
function showTip(el) {
  const text = el._tipFn ? el._tipFn() : el.dataset.tip;
  if (!text) return;
  if (!tipEl) { tipEl = h('div', { class: 'tn-tip', role: 'tooltip' }); uiRoot().appendChild(tipEl); }
  tipFor = el;
  tipEl.textContent = text;
  tipEl.classList.add('on');
  const r = el.getBoundingClientRect(), t = tipEl.getBoundingClientRect(), p = px();
  const below = r.top < t.height + 12 * p;
  let x = Math.round(r.left + r.width / 2 - t.width / 2);
  x = Math.max(4 * p, Math.min(window.innerWidth - t.width - 4 * p, x));
  const y = below ? r.bottom + 2 * p : r.top - t.height - 2 * p;
  tipEl.style.transform = 'translate(' + x + 'px,' + Math.round(y) + 'px)';
}
function hideTip(el) { if (tipEl && (!el || tipFor === el)) { tipEl.classList.remove('on'); tipFor = null; } }

// ---------------------------------------------------------------------------
// 提示（toast）：从下面弹出，最多同时 3 条
// ---------------------------------------------------------------------------
let toastBox = null;
export function toast(text, kind = 'info', ms) {
  if (!text) return;
  // ms：这条多留一会儿（字多的提示用）；不给就按老样子
  const stay = ms > 0 ? ms : kind === 'bad' ? 2600 : 2200;
  if (!toastBox) { toastBox = h('div', { class: 'tn-toasts', 'aria-live': 'polite' }); uiRoot().appendChild(toastBox); }
  // 同一句话连着来：不叠，只让旧的那条跳一下
  const last = toastBox.lastElementChild;
  if (last && last.dataset.text === text && !last.classList.contains('out')) {
    last.classList.remove('bump'); void last.offsetWidth; last.classList.add('bump');
    clearTimeout(last._t); last._t = setTimeout(() => dismiss(last), stay);
    return;
  }
  const icon = kind === 'good' ? 'check' : kind === 'bad' ? 'close' : null;
  const el = h('div', { class: 'tn-toast tn-toast-' + kind, dataset: { text } }, icon ? uiIcon(icon) : null, h('span', null, text));
  toastBox.appendChild(el);
  while (toastBox.children.length > 3) toastBox.firstElementChild.remove();
  seatToasts();
  el._t = setTimeout(() => dismiss(el), stay);
  if (kind === 'bad') sfx('bad');
}
function dismiss(el) { el.classList.add('out'); setTimeout(() => el.remove(), 200); }
/** 开着面板时提示条让开标题和页签：面板上面放得下就贴在它上面，放不下（矮窗口）就贴着屏幕底边。没开面板时听 ui.css 的 */
function seatToasts() {
  if (!toastBox || !toastBox.children.length) return;
  const st = toastBox.style;
  if (!current) { st.top = st.bottom = ''; return; }
  const el = current.el, rail = el.querySelector('.tn-bk-rail');
  const top = el.offsetTop + Math.min(0, rail ? el.clientTop + rail.offsetTop : 0);      // 窄窗口的页签立在面板头顶上
  const fits = () => toastBox.offsetHeight + 2 <= top;
  while (!fits() && toastBox.children.length > 1) toastBox.firstElementChild.remove();
  st.top = fits() ? top - toastBox.offsetHeight - 2 + 'px' : 'auto'; st.bottom = fits() ? 'auto' : '2px';
}
if (typeof window !== 'undefined') window.addEventListener('resize', () => seatToasts());

// ---------------------------------------------------------------------------
// 飘字：格子坐标 → 屏幕，往上飘，最多同时 4 条（多的把最早的挤掉）；'xp' 是一颗小星加数字
// ---------------------------------------------------------------------------
let floatBox = null;
export function floatText(text, tx, ty, kind = 'info') {
  if (!G || !G.world || !G.world.toScreen) return;
  let p;
  try { p = G.world.toScreen(tx, ty); } catch (e) { return; }
  if (!p || !Number.isFinite(p.x)) return;
  if (!floatBox) { floatBox = h('div', { class: 'tn-floats' }); uiRoot().appendChild(floatBox); }
  const el = h('div', { class: 'tn-float tn-float-' + kind }, kind === 'xp' ? uiIcon('pix:xp') : null, text);
  el.style.left = Math.round(p.x) + 'px';
  el.style.top = Math.round(p.y) + 'px';
  floatBox.appendChild(el);
  while (floatBox.children.length > 4) floatBox.firstElementChild.remove();
  setTimeout(() => el.remove(), 1100);
}

// ---------------------------------------------------------------------------
// 面板
// ---------------------------------------------------------------------------
const registry = new Map();   // name → fn(params)
let current = null;           // { name, el, body, close, … }
let overlayEl = null;
const openSubs = new Set();

/** 注册面板：fn(params) 里调用 openPanel(...)。B 的文件里写 ui.registerPanel('market', (p) => openPanel({...})) */
export function registerPanel(name, fn) { registry.set(name, fn); }
export function hasPanel(name) { return registry.has(name); }
export function panelNames() { return [...registry.keys()]; }
export function currentPanel() { return current; }
export function isOpen() { return !!current || busy > 0; }
/** 打开 / 关闭时通知（index.js 用它同步 game.paused、HUD 用它高亮按钮） */
export function onPanelChange(fn) { openSubs.add(fn); return () => openSubs.delete(fn); }
function notify() { const r = typeof document !== 'undefined' ? document.getElementById(ROOT_ID) : null; if (r) r.classList.toggle('tn-has-panel', !!current); seatToasts(); for (const fn of openSubs) { try { fn(current ? current.name : null); } catch (e) { console.error(e); } } }

// 不是面板但也要挡住世界输入的东西（钓鱼浮层）：hold() 计数，release() 还回去
let busy = 0;
export function hold() { busy++; notify(); let done = false; return () => { if (done) return; done = true; busy = Math.max(0, busy - 1); notify(); }; }

/**
 * openPanel({ name, title, icon, width, render(body, panel), onClose, live, coins: true, cls })
 *  - width：美术像素宽（默认 320，乘 --px；窄屏自动占满）
 *  - live：true 时状态一变就重画（render 会被再调一次；滚动位置保留）
 *  - 返回 panel：{ name, el, body, head, rerender(), close(), setTitle(t) }
 */
/** 面板开出来以后再给它穿一层（ui/book.js 的翻页签）：fn(panel, 换下来的那个面板的名字) */
let dress = null;
export function setDress(fn) { dress = fn; }
export function openPanel(o) {
  const was = current ? current.name : null;
  closePanel(true);
  const root = uiRoot();
  if (!overlayEl) {
    overlayEl = h('div', { class: 'tn-overlay' });
    overlayEl.addEventListener('pointerdown', (e) => { if (e.target === overlayEl) closePanel(); });
    root.appendChild(overlayEl);
  }
  const titleEl = h('h2', { class: 'tn-ptitle' }, o.title || '');
  const coinEl = o.coins === false ? null : h('span', { class: 'tn-pcoins' });
  const closeB = iconButton({ icon: 'close', title: '关上（Esc）', onClick: () => closePanel(), class: 'tn-pclose', sound: 'close', tip: false });
  const head = h('div', { class: 'tn-phead' }, o.icon ? h('span', { class: 'tn-picon' }, o.icon.startsWith && o.icon.startsWith('item:') ? itemIcon(o.icon.slice(5)) : uiIcon(o.icon)) : null, titleEl, h('span', { class: 'tn-pgap' }), coinEl, closeB);
  const body = h('div', { class: 'tn-pbody' });
  const el = h('section', { class: ['tn-panel', 'tn-p-' + o.name, o.cls], role: 'dialog', 'aria-label': o.title || o.name, style: { '--pw': o.width || 320 } }, head, h('div', { class: 'tn-divider' }), body);
  overlayEl.textContent = '';
  overlayEl.appendChild(el);
  overlayEl.classList.add('on');
  const panel = {
    name: o.name, el, body, head,
    setTitle(t) { titleEl.textContent = t; el.setAttribute('aria-label', t); },
    rerender() {
      if (current !== panel) return;
      const y = body.scrollTop;
      const focusKey = document.activeElement && document.activeElement.dataset ? document.activeElement.dataset.key : null;
      body.textContent = '';
      try { o.render(body, panel); } catch (e) { console.error('[ui] 面板画错了', o.name, e); body.appendChild(errorState('这个面板出了点问题')); }
      body.scrollTop = y;
      if (focusKey) { const f = body.querySelector('[data-key="' + CSS.escape(focusKey) + '"]'); if (f) f.focus({ preventScroll: true }); }
      drawCoins(); seatToasts();
    },
    close: () => { if (current === panel) closePanel(); },
    onClose: o.onClose,
    unsub: [],
  };
  function drawCoins() { if (coinEl && G && G.state) { coinEl.textContent = ''; coinEl.appendChild(coins(G.state.coins)); } }
  current = panel;
  if (dress) { try { dress(panel, was); } catch (e) { console.error('[ui] 翻页签', e); } }
  panel.rerender();
  if (G && G.on) {
    panel.unsub.push(G.on('state', () => { if (o.live) panel.rerender(); else drawCoins(); }));
  }
  if (typeof ResizeObserver !== 'undefined') { const ro = new ResizeObserver(() => seatToasts()); ro.observe(el); panel.unsub.push(() => ro.disconnect()); }      // 图晚一点到，面板会长高
  sfx('open');
  // 焦点放进面板：键盘用户能直接 Tab；但别把焦点放在会被空格误触的按钮上
  el.tabIndex = -1;
  el.focus({ preventScroll: true });
  notify();
  return panel;
}

/** 关掉当前面板（quiet：换面板时不放音效、不通知） */
export function closePanel(quiet) {
  if (!current) return;
  const p = current;
  current = null;
  for (const f of p.unsub) { try { f(); } catch (e) { /* 不管 */ } }
  hideTip();
  if (overlayEl) {
    if (quiet) { overlayEl.textContent = ''; }
    else {
      overlayEl.classList.remove('on');
      p.el.classList.add('out');
      setTimeout(() => { if (p.el.parentNode && !current) overlayEl.textContent = ''; else if (p.el.parentNode) p.el.remove(); }, 110);
    }
  }
  try { if (p.onClose) p.onClose(); } catch (e) { console.error(e); }
  if (!quiet) { sfx('close'); notify(); }
}

/** 按名字打开（index.js 的 ui.open 就是它）。没注册的面板显示“还在装修” */
/** 这个面板现在能不能开：fn(name) 返回 true = 先不开（它自己说一句为什么）。新人还没领到房子时用（ui/keys.js） */
let doorman = null;
export function setDoorman(fn) { doorman = fn; }
export function openByName(name, params) {
  if (doorman && doorman(name)) return null;
  const fn = registry.get(name);
  if (!fn) return openPanel({ name, title: PLACEHOLDER_TITLE[name] || '这里', icon: 'lock', width: 220, render(b) { b.appendChild(emptyState('还在装修，过几天再来', 'lock')); } });
  try { return fn(params || {}); } catch (e) {
    console.error('[ui] 打开面板出错', name, e);
    toast('这个还在装修', 'info');
    return null;
  }
}
const PLACEHOLDER_TITLE = { market: '交易行', cook: '灶台', look: '换衣服', notice: '留言板', neighbors: '同镇的人', account: '账号', help: '怎么玩', bag: '背包', seedshop: '种子铺', station: '收购站',
  crafts: '选手艺', craft: '工作台', letter: '老镇长的信', tram: '电车站', stall: '摊位', project: '小镇工程', rank: '节日比赛', friends: '邻居', guestbook: '留言本', invite: '邀请朋友' };

// ---------------------------------------------------------------------------
// 键盘：Esc 关、B / Tab 背包、数字键给快捷栏；面板开着时 E / 空格 / 回车不穿到世界
// ---------------------------------------------------------------------------
const keyHandlers = new Map(); // code → fn(e) → true 表示吃掉了
/** bindKey('Digit1', fn)：fn(e) 返回 true 就算处理了（会阻止默认和往下传） */
export function bindKey(code, fn) {
  if (!keyHandlers.has(code)) keyHandlers.set(code, new Set());
  keyHandlers.get(code).add(fn);
  return () => keyHandlers.get(code).delete(fn);
}
let keysOn = false;
// 全屏的东西（开头剧情）放着的时候，所有按键先只给它：fn(e) 自己决定拦不拦；放完 setModal(null)
let modal = null;
export function setModal(fn) { modal = fn; }
export function installKeys() {
  if (keysOn) return;
  keysOn = true;
  window.addEventListener('keydown', (e) => {
    if (modal) { modal(e); return; }
    if (e.metaKey || e.ctrlKey || e.altKey) return;
    const t = e.target;
    const typing = t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT' || t.isContentEditable);
    if (e.code === 'Escape') {
      if (current) { e.preventDefault(); e.stopPropagation(); closePanel(); return; }
    }
    if (!typing) {
      const set = keyHandlers.get(e.code);
      if (set) for (const fn of [...set]) { if (fn(e)) { e.preventDefault(); e.stopPropagation(); return; } }
    }
    // 面板 / 钓鱼开着：交互键和走路键别穿到世界（按钮自己的回车、空格默认动作不受影响）。
    // 正在输入框里打字时不在这里拦：拦在捕获阶段的话，输入框自己的回车（提交）也收不到了；输入框自己会 stopPropagation
    if (isOpen() && !typing && /^(KeyE|Space|Enter|KeyW|KeyA|KeyS|KeyD|Arrow\w+)$/.test(e.code)) e.stopPropagation();
  }, true);
}
