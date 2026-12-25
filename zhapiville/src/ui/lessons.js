/* 一步一步教：新玩家头一分半钟，一次只说一件事，做完了才说下一件；然后「挑一个玩」。
   教什么、什么时候算学会，在 src/guide/lessons.js（纯规则）；去哪儿由指路（way.js + world/guide.js）带。这里管看得见的：
   - 开场：一点没玩过的号进来不弹任何面板，直接站在自己家门口，教学条就在底下。界面先只有这一条，
     别的一样一样出来（#ui.tn-fresh + .f-level .f-coins …，样子在 panels-lessons.css）。玩过的号从不藏东西，也从不自己弹，只有还没怎么上手的问一次。
   - 教学条：快捷栏上面一条。左边一张会动的小画（主角就是自己），中间是要按的键和几个字，底下一排是走到第几步了。
   - 小手：要点哪个按钮就指着哪个按钮，外面框四个角。面板里、钓鱼的时候、快捷栏上都是它。
   - 学会一件：打个勾，说一句「有什么用」。
   - 挑一个玩（面板 'choose'）：三张会动的大画，挑一张就带去、只教那一件。开场走完摆一次，以后从「怎么玩」里打开。
   教的时候左上角的指路卡先收着；教完指给他看，以后就看那张卡。
   只记在本地（跟着账号走）：localStorage['town.lessons.v1'] = { on, one, tail, all, fold, at, hits, skip, list, asked, fresh, walked, v }。不往游戏存档里写。 */
import { h, uiRoot, uiIcon, anyIcon, useCss, sfx, tooltip, currentPanel, isOpen, openPanel, button, itemName } from './core.js';
import { cssV2 } from './info.js';
import { createScenes } from './scenes.js';
import { lessonOf, WALK_PX, hear, finished, lesson, plan, moment, payoff, missing, brandNew, choices, handSeed, parts as partsOf } from '../guide/lessons.js';

const KEY = 'town.lessons.v1';
const PANEL_OF = { station: 'station', seedshop: 'seedshop', stove: 'cook', workbench: 'craft', loom: 'craft', xmas_tree: 'xmas', market: 'market' };
const PAY_MS = 2600, BYE_MS = 12e3, STRAY_MS = 3500;
const coarse = () => typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches;
function read() { try { const v = JSON.parse(localStorage.getItem(KEY)); return v && typeof v === 'object' ? v : {}; } catch (e) { return {}; } }

export default function register(ui, game) {
  cssV2();
  useCss('tn-lessons-css', new URL('./panels-lessons.css?v=bd34a578ca6a', import.meta.url).href);
  const save = Object.assign({ hits: {}, skip: [], list: [] }, read());
  const write = () => { try { localStorage.setItem(KEY, JSON.stringify(save)); } catch (e) { /* 隐私模式：这一局记得就行 */ } };
  const running = () => !!(save.on || save.tail) && !save.fold;
  const guide = () => (game.world && game.world.guide) || null;

  let cur = null, thinkAt = 0, hold = 0, bye = 0, offer = false, sig = null, panelAt = 0, panelWas = null, stray = 0, bag = {}, broken = false, want = false, pickSoon = false;

  // ================================================================ 开课、下课
  const env = () => (ui.way && ui.way.env ? ui.way.env() : {});
  const reset = () => { offer = false; want = false; bye = 0; hold = 0; cur = null; sig = null; pickSoon = false; };
  function begin(all) {                                      /* 开场那四步。all = 从「怎么玩」里点进来重学 */
    Object.assign(save, { on: true, one: null, tail: false, all: !!all, fold: false, at: null, hits: {}, skip: [], asked: true });
    save.list = plan(save, game.state, game.now(), env());
    reset(); write(); dress();
    if (isOpen()) ui.close();
    sfx('open'); think(true); game.emit('way', true);
  }
  function learn(id) {                                       /* 挑中了一张：带去，只教这一件 */
    if (isOpen()) ui.close();
    if (id === 'look') { reset(); ui.open('look'); return; }
    Object.assign(save, { on: true, one: id, tail: false, all: true, fold: false, at: null, hits: {}, skip: [], list: [id], asked: true });
    reset(); write(); think(true); tick(); game.emit('way', true);
  }
  function stop() {                                          /* 不学了 */
    Object.assign(save, { on: false, one: null, tail: false, fold: false, at: null, asked: true, fresh: false });
    reset(); write(); dress(); lead(null); tick();
  }
  function finish() {                                        /* 开场走完：摆三张大画；挑的那一件学完：问要不要再挑一个 */
    const one = save.one;
    Object.assign(save, { on: false, one: null, tail: true, at: null, fresh: false }); write(); dress();
    cur = null; lead(null);
    if (ui.way && !ui.way.on()) ui.way.turnOn();
    if (one) { bye = Date.now() + BYE_MS; byeOf = 'one'; } else pickSoon = true;
    sfx('star'); tick();
  }
  let byeOf = '';
  function choose() { if (isOpen()) ui.close(); reset(); lead(null); ui.open('choose'); }

  /* 界面一样一样出来：新露出来的那块跳一下。露到哪儿只看做过什么，刷新了也接得上 */
  let shown = null;
  function dress() {
    const st = game.state, on = !!(save.fresh && st && missing(st) >= 2 && !(st.crafts || []).length), root = uiRoot(), was = shown;
    const list = on ? [...new Set([...partsOf(save), ...(st.xp > 0 ? ['level'] : []), ...((st.stats || {}).sold > 0 ? ['coins'] : [])])] : null, k = list ? list.sort().join() : '';
    if (was !== null && k === was) return;
    shown = k;
    root.classList.toggle('tn-fresh', on);
    for (const x of ['level', 'bag', 'coins', 'today', 'hotbar']) root.classList.toggle('f-' + x, !!(list && list.includes(x)));
    if (was !== null && was !== k) { root.classList.remove('tn-grow'); void root.offsetWidth; root.classList.add('tn-grow'); clearTimeout(dress.t); dress.t = setTimeout(() => root.classList.remove('tn-grow'), 900); sfx('tab'); }
  }
  function fold(on) { save.fold = !!on; write(); sfx(on ? 'close' : 'open'); cur = null; if (on) lead(null); sig = null; think(true); tick(); }
  let led = false;                                           /* 指路现在归这儿管着 */
  const lead = (g) => { if (!g && !led) return; led = !!g; if (ui.way && ui.way.lead) ui.way.lead(g); };

  /** 重新算现在上哪一课；force = 不等下一拍 */
  function think(force) {
    const st = game.state, t = Date.now();
    if (!st || broken || (!force && t < thinkAt)) return;
    thinkAt = t + 500;
    if (!running()) { if (cur) { cur = null; lead(null); } return; }
    if (t < hold || bye) return;
    let next = null;
    dress();
    try {
      const e = env(), now = game.now(), l = save.at && lessonOf(save.at);
      if (l && finished(l, save, st, now, e)) { learned(l.id); return; }
      next = lesson(save, st, now, e, save.at);
    } catch (err) { broken = true; console.warn('[lessons] 出错，先不教了：' + (err && err.message)); cur = null; lead(null); show(null); return; }
    if (!next) { if (save.on) finish(); else { cur = null; lead(null); if (save.at) { save.at = null; write(); } } return; }
    if (next.id !== save.at) { save.at = next.id; bag = {}; write(); }
    cur = next; lead({ goal: next.goal });
    /* 光顾着锄地：锄了三格就把种子递到手上 */
    const seed = handSeed(cur, save.hits, game.tool); if (seed) game.setTool(seed);
  }
  function learned(id) {
    const skipped = save.skip.includes(id);
    save.at = null; write(); cur = null; lead({ goal: null });
    dress();
    if (skipped) { think(true); return; }
    hold = Date.now() + PAY_MS; if (id !== 'sell') sfx('coin');
    pay(payoff(id, { ...bag, name: itemName }));
    setTimeout(() => { hold = 0; pay(null); think(true); tick(); }, PAY_MS);
  }
  function skip() {
    if (!cur) return;
    sfx('tab'); save.skip = [...save.skip, cur.id]; save.at = null; write(); cur = null; dress(); think(true); tick();
  }

  // ================================================================ 教学条
  const scenes = createScenes(game);
  const pic = h('div', { class: 'tn-l-pic', 'aria-hidden': 'true' });
  const line = h('div', { class: 'tn-l-line', 'aria-live': 'polite' }), sub = h('div', { class: 'tn-l-sub' });
  const name = h('span', { class: 'tn-l-name' }), pips = h('span', { class: 'tn-l-pips', 'aria-hidden': 'true' });
  const skipB = h('button', { type: 'button', class: 'tn-w-b', 'aria-label': '这一步会了，跳过' }, uiIcon('pix:next'));
  const foldB = h('button', { type: 'button', class: 'tn-w-b', 'aria-label': '先收起来（G）' }, uiIcon('pix:fold'));
  const head = h('div', { class: 'tn-l-head' }, name, pips, h('span', { class: 'tn-l-side' }, skipB, foldB));
  const strip = h('section', { class: 'tn-l-strip', 'aria-label': '一步一步教', hidden: true }, pic, h('div', { class: 'tn-l-body' }, head, line));
  const mini = h('button', { type: 'button', class: 'tn-w-mini tn-l-mini', 'aria-label': '接着学（G）', hidden: true }, uiIcon('pix:book'));
  tooltip(skipB, '会了，跳过'); tooltip(foldB, '先收起来（G）'); tooltip(mini, '接着学（G）');
  skipB.addEventListener('click', (e) => { if (e.detail) skipB.blur(); skip(); });
  foldB.addEventListener('click', (e) => { if (e.detail) foldB.blur(); fold(true); });
  mini.addEventListener('click', (e) => { if (e.detail) mini.blur(); fold(false); });
  const kcap = (t) => (t === 'mouse' ? h('span', { class: 'tn-l-mouse', dataset: { k: t } }, uiIcon('pix:mouse')) : kbd(t));     /* 野外动手是按左键：画个小鼠标 */
  const kbd = (t) => h('kbd', { class: ['tn-b-kc', 'tn-l-k'], dataset: { k: t } }, t);

  function mount() {
    const row = document.querySelector('.tn-v-leftrow'), root = uiRoot();
    if (row && mini.parentNode !== row) row.appendChild(mini);
    if (point.parentNode !== root) { root.appendChild(strip); root.appendChild(ring); root.appendChild(point); root.appendChild(paid); }
  }
  /** 画一条。m = { pic, keys, text, say, parts, btns } */
  function show(m) {
    const k = m ? JSON.stringify([m.key, m.pic, m.keys, m.text, m.say, m.parts, (m.btns || []).map((b) => b.label), save.at, save.skip.length, Object.keys(save.hits).length, m.act]) : '';
    if (k === sig) return;
    const was = strip.dataset.key; sig = k;
    strip.hidden = !m; uiRoot().classList.toggle('tn-l-on', !!m); uiRoot().classList.toggle('tn-l-do', !!(m && !m.plain));
    if (!m) { strip.dataset.key = ''; return; }
    strip.dataset.key = m.key + '|' + (save.at || '');
    if (pic.dataset.id !== m.pic) { pic.dataset.id = m.pic; pic.textContent = ''; pic.appendChild(scenes.canvas(m.pic, 1)); }
    line.textContent = '';
    if (m.keys && m.keys.length) line.appendChild(m.keys.length === 4
      ? h('span', { class: 'tn-b-cluster tn-l-wasd' }, h('span'), kcap(m.keys[0]), h('span'), kcap(m.keys[1]), kcap(m.keys[2]), kcap(m.keys[3]))
      : h('span', { class: ['tn-l-keys', m.act && 'hit'] }, m.keys.map(kcap)));
    line.appendChild(h('div', { class: 'tn-l-col' }, h('b', { class: 'tn-l-text' }, m.text), sub));
    sub.textContent = '';
    if (m.say) sub.appendChild(h('span', null, m.say));
    for (const p of m.parts || []) sub.appendChild(ui.way.chip(p));
    for (const b of m.btns || []) sub.appendChild(button({ small: true, ...b }));
    sub.hidden = !sub.firstChild;
    /* 上面一行：这是哪一课，一共几课，学到第几课（一课一小格） */
    skipB.hidden = !save.one && !!(ui.keys && ui.keys.need());          /* 跳过去就等于白拿房子：没领到钥匙之前，这四步不能跳 */
    head.hidden = !!m.plain; name.textContent = ''; pips.textContent = '';
    const now = lessonOf(save.at); if (now && !m.plain) name.append(anyIcon(now.icon), h('b', null, now.name));
    pips.hidden = !!save.tail || !!save.one || save.list.length < 2;
    if (!pips.hidden) { const e = env(); for (const id of save.list) { const l = lessonOf(id); if (l) pips.appendChild(h('i', { class: [(save.skip.includes(id) || finished(l, save, game.state, game.now(), e)) && 'on', id === save.at && 'cur'] })); } }
    seat();
    if (was !== strip.dataset.key) { strip.classList.remove('pop'); void strip.offsetWidth; strip.classList.add('pop'); }
  }

  /* 摆在正中间，对齐到整像素（半个像素上九宫格皮肤会裂一条缝）；聊天框开着又挤的时候往右让一让 */
  function seat() {
    if (strip.hidden) return;
    const W = window.innerWidth, w = strip.offsetWidth, chat = document.querySelector('.tn-ch-box'), c = chat && chat.getBoundingClientRect();
    let x = Math.round((W - w) / 2);
    if (c && c.width > 0 && c.right + 6 > x) x = Math.min(Math.round(c.right + 6), Math.max(0, W - w - 6));
    if (x !== seat.x) { seat.x = x; strip.style.left = x + 'px'; }
  }

  // ================================================================ 学会了：打个勾，说有什么用
  const paid = h('div', { class: 'tn-l-paid', role: 'status', hidden: true });
  function pay(p) {
    mount(); paid.textContent = ''; paid.hidden = !p; if (!p) return;
    /* 平常摆在教学条的位置，眼睛不用挪，也不挡升级的横幅；开着面板、钓着鱼的时候那儿有东西，摆到上面去 */
    paid.dataset.at = currentPanel() || document.querySelector('.tn-b-fishing') ? 'top' : 'low';
    paid.append(h('span', { class: 'tn-l-pico' }, anyIcon(p[0]), h('i', null, uiIcon('check'))), h('b', null, p[1]));
    paid.classList.remove('pop'); void paid.offsetWidth; paid.classList.add('pop');
  }

  // ================================================================ 小手和四个角
  const tagT = h('span', { class: 'tn-l-tag' }), point = h('div', { class: 'tn-l-point', hidden: true, 'aria-hidden': 'true' }, h('span', { class: 'tn-l-hand' }, uiIcon('pix:point')), tagT);
  const ring = h('div', { class: 'tn-l-ring', hidden: true, 'aria-hidden': 'true' }, h('i'), h('i'), h('i'), h('i'));
  let tagSig = '';
  /** p = { el, text, keys, dir: 'left'（手在右边，指左）| 'down'（手在上面，指下）| 'none'（没有手，只有一句话挂在上面）, over: 那句话挂在谁上面（不写就是 el 自己，写了 el 就只框四个角） } */
  function aim(p) {
    let r = p && p.el && p.el.isConnected ? p.el.getBoundingClientRect() : null;
    if (r && !(r.width > 0 && r.height > 0)) r = null;
    point.hidden = !r; ring.hidden = !r || (p.dir === 'none' && !p.over);
    if (!r) { tagSig = ''; return; }
    const s = JSON.stringify([p.text, p.keys, p.dir]);
    if (s !== tagSig) { tagSig = s; tagT.textContent = ''; for (const k of p.keys || []) tagT.appendChild(kcap(k)); if (p.text) tagT.appendChild(h('span', null, p.text)); tagT.hidden = !tagT.firstChild; }
    const u = ui.core && ui.core.px ? ui.core.px() : 3, W = window.innerWidth, w = point.offsetWidth || 1, hh = point.offsetHeight || 1;
    let dir = p.dir || 'left';
    if (dir === 'left' && r.right + w + 4 * u > W) dir = 'down';
    if (point.dataset.dir !== dir) { point.dataset.dir = dir; }
    const pw = point.offsetWidth || w, ph = point.offsetHeight || hh;
    const box = r; if (p.over) r = p.over.getBoundingClientRect();
    let x, y;
    if (dir === 'left') { x = r.right + 2 * u; y = r.top + r.height / 2 - ph / 2; }
    else { x = r.left + r.width / 2 - pw / 2; y = r.top - ph - (dir === 'none' ? 3 : 2) * u; }
    x = Math.max(2 * u, Math.min(W - pw - 2 * u, x)); y = Math.max(2 * u, y);
    point.style.transform = 'translate(' + Math.round(x) + 'px,' + Math.round(y) + 'px)';
    ring.style.cssText = 'left:' + Math.round(box.left - 2 * u) + 'px;top:' + Math.round(box.top - 2 * u) + 'px;width:' + Math.round(box.width + 4 * u) + 'px;height:' + Math.round(box.height + 4 * u) + 'px';
  }
  const slotEl = (tool) => { const i = ui.hud.slots().indexOf(tool); return i < 0 ? null : document.querySelectorAll('.tn-hotbar .tn-slot')[i]; };

  /** 面板开着：该点哪儿 */
  function inPanel(p) {
    const s = cur && cur.goal && cur.goal.step, want = s && (s.panel || PANEL_OF[s.spot]), q = (sel) => p.el.querySelector(sel), t = Date.now();
    if (p.name === 'choose' || p.name === 'look') return null;
    /* 锻造台和裁缝台是同一个面板：开错了台子，要做的那一行就不在里头 */
    if (p.name !== want || (p.name === 'craft' && !q('[data-key="' + s.row + '"]'))) {
      const got = p.name === 'xmas' && q('.tn-x-acts .tn-btn'); if (got) return { el: got, text: '收好' };
      /* 刚学完那件事的面板还开着，或者自己点开了别的：过一会儿才提醒关上，不催 */
      return t - Math.max(panelAt, stray) > (p.el === panelWas ? 300 : STRAY_MS) ? { el: q('.tn-pclose'), text: '关上，接着走', keys: ['Esc'] } : null;
    }
    const row = s.row ? q('[data-key="' + s.row + '"]') : null, buy = row && row.querySelector('.tn-buy .tn-btn:not(:disabled), .tn-btn:not(:disabled):not(.tn-step-b)');
    if (p.name === 'station') {
      if (!row) return null;
      if (!row.classList.contains('on')) { const all = [...row.querySelectorAll('button')].filter((b) => !b.disabled).pop(); return { el: all, text: '全部都卖' }; }
      return { el: q('.tn-sellfoot .tn-btn-primary') || q('.tn-sellfoot .tn-btn:last-child'), text: '卖掉' };
    }
    if (p.name === 'cook') return buy ? { el: buy, text: '点这里' } : null;
    if (p.name === 'craft') return buy ? { el: buy, text: '点这里' } : null;
    if (p.name === 'seedshop') return buy ? { el: buy, text: '买种子' } : null;
    if (p.name === 'xmas') {
      const hits = [...p.el.querySelectorAll('.tn-x-hit')].filter((b) => b.offsetWidth > 0 && getComputedStyle(b).visibility !== 'hidden');
      if (hits.length) return { el: hits[1] || hits[0], text: '挑一个拆开', dir: 'none' };
      const acts = q('.tn-x-acts .tn-btn'); return acts ? { el: acts, text: '收好' } : null;
    }
    if (p.name === 'crafts') {
      if (cur.id === 'star') {                               /* 两门都能升就让他自己挑 */
        const can = [...p.el.querySelectorAll('.tn-lv-go .tn-btn')].filter((b) => !b.disabled);
        return can.length > 1 ? { el: q('.tn-lv-ups'), text: '挑一门，加一颗星', dir: 'down' } : can.length ? { el: can[0], text: '加一颗星', dir: 'down' } : null;
      }
      const n = p.el.querySelectorAll('.tn-v-ccard.on').length, ok = q('.tn-v-foot .tn-btn:not(:disabled)');
      return n >= 2 && ok ? { el: ok, text: '就这两门' } : { el: p.el, text: '挑两门最喜欢的（' + n + '/2）', dir: 'none' };
    }
    return null;
  }
  /** 正在钓鱼：漂没沉别按；沉了，游标走到绿色里按 */
  function inFishing(f) {
    const ph = f.dataset.phase;
    if (ph === 'wait') return { el: f.querySelector('.tn-b-fcard'), text: '先别按，等鱼漂沉下去', dir: 'none' };
    if (ph === 'bite') return { el: f.querySelector('.tn-b-zone'), over: f.querySelector('.tn-b-fcard'), text: '箭头到绿色里就按', keys: ['E'], dir: 'none' };
    return null;
  }

  // ================================================================ 每一拍：现在该说哪一句
  let waiting = false, againAt = 0;
  function tick() {
    if (!game.state || !game.world) return;
    /* 开头剧情在放：这一课从放完那一刻才开始算 */
    if (ui.story && ui.story.playing()) { waiting = true; mount(); show(null); aim(null); mini.hidden = true; return; }
    if (waiting) { waiting = false; panelAt = Date.now(); }
    mount(); walked(); think();
    const p = currentPanel(), f = document.querySelector('.tn-b-fishing');
    if (p !== tick.p) { tick.p = p; panelAt = Date.now(); }
    mini.hidden = !(save.fold && (save.on || save.tail));
    const quiet = Date.now() < hold;
    /* 开场走完：手头没开着东西了，摆出三张大画 */
    if (pickSoon && !quiet && !f && !p && !(ui.keys && ui.keys.busy())) { pickSoon = false; ui.open('choose'); return; }
    if (quiet) panelWas = p ? p.el : null;
    if (f || p || quiet || !(cur || bye || offer)) {
      show(null); aim(!cur || quiet ? null : f ? inFishing(f) : p ? inPanel(p) : null);
      /* 老号：从不自己弹面板。只有最要紧的四件事里还差两件以上的，等手头没开着东西的时候在条上问一次 */
      if (ui.keys && ui.keys.need() && !save.on && !bye && !f && !p && !quiet && Date.now() - againAt > 2e4 && Date.now() - panelAt > 1500) { againAt = Date.now(); begin(false); return; }   /* 还没领到房子：不问要不要学，接着教 */
      if (want && !f && !p && Date.now() - panelAt > 2000 && !(ui.today && ui.today.busy())) { want = false; if (!save.asked) { save.asked = true; write(); offer = true; } }
      return;
    }
    if (offer) { aim(null); show({ key: 'offer', plain: true, pic: 'walk', text: '要一步一步带你玩吗？', btns: [{ label: '好，教我', onClick: () => begin(false) }, { label: '我会玩', kind: 'plain', onClick: stop }] }); return; }
    if (bye) {
      const card = document.querySelector('.tn-w-card'), one = byeOf === 'one';
      if (Date.now() > bye) { bye = 0; aim(null); show(null); return; }
      if (one) { show({ key: 'bye', plain: true, pic: 'contest', text: '会了，真能干！', btns: [{ label: '再挑一个', icon: 'pix:next', onClick: choose }, { label: '自己玩', kind: 'plain', onClick: () => { bye = 0; tick(); } }] }); aim(null); return; }
      show({ key: 'bye', plain: true, pic: 'follow', text: '想不起做什么，看这儿', btns: [{ label: '知道了', onClick: () => { bye = 0; tick(); } }] });
      aim(card && !card.hidden ? { el: card, text: '点一下，自己走过去', dir: 'left' } : null); return;
    }
    const g = guide(), e = g ? g.env() : {}, s = cur.goal && cur.goal.step;
    const m = moment({ id: cur.id, goal: cur.goal, scene: e.scene || 'town', info: g ? g.info() : {}, tool: game.tool, slot: (t) => ui.hud.slots().indexOf(t) + 1, place: ui.way.place(s), hits: save.hits, walked: !save.fresh || !!save.walked });
    if (!m) { show(null); aim(null); return; }
    if (coarse()) m.keys = [];
    if (m.open) m.btns = [{ label: '去挑', icon: m.open === 'look' ? 'shirt' : 'star', onClick: () => ui.open(m.open) }];
    if (!m.say && !m.btns && cur.goal && m.key !== 'walk') m.parts = cur.goal.parts;
    show(m); seat();
    aim(m.at && m.at.slot ? { el: slotEl(m.at.slot), dir: 'down' } : m.at && m.at.hud ? { el: document.querySelector('.tn-v-craftsb'), dir: 'left' } : null);
  }

  /* 头一回走路：真的走出去一小段，按键的提示才收掉；按着的键亮起来 */
  let px0 = null, gone = 0;
  function walked() {
    if (!save.fresh || save.walked || isOpen()) { px0 = null; return; }
    const p = game.world.player; if (!p) return;
    if (px0) { const d = Math.hypot(p.x - px0[0], p.y - px0[1]); if (d < 60) gone += d; }
    px0 = [p.x, p.y];
    if (gone >= WALK_PX) { save.walked = true; write(); }
  }
  const CODE = { KeyW: 'W', ArrowUp: 'W', KeyA: 'A', ArrowLeft: 'A', KeyS: 'S', ArrowDown: 'S', KeyD: 'D', ArrowRight: 'D' };
  const lit = (e, on) => { const k = CODE[e.code]; if (k && !strip.hidden) line.querySelectorAll('.tn-l-wasd [data-k="' + k + '"]').forEach((b) => { b.classList.toggle('down', on); if (on) b.classList.add('ok'); }); };
  window.addEventListener('resize', () => { sig = null; tick(); });
  window.addEventListener('keydown', (e) => lit(e, true)); window.addEventListener('keyup', (e) => lit(e, false));

  game.on('events', (evs) => {
    if (!save.on && !save.tail) return;
    const before = save.hits;
    for (const e of evs || []) {
      save.hits = hear(save.hits, e);
      if (e.type === 'sell') bag.coins = (bag.coins || 0) + (e.coins || 0);
      if (e.type === 'fish') bag.item = e.id;
    }
    if (save.hits !== before) { write(); stray = Date.now(); }
    think(true); tick();
  });
  game.on('scene', () => { think(true); });
  /* 钟敲响了（party.js 会说一声）：这一课就算会了，等着开玩就好 */
  game.on('ring', () => { if (save.on && !(save.hits.bell > 0)) { save.hits = { ...save.hits, bell: 1 }; write(); think(true); tick(); } });

  // ================================================================ 挑一个玩：三张大画
  ui.registerPanel('choose', () => {
    const stage = createScenes(game);
    let page = 0, chose = false;
    return openPanel({ name: 'choose', title: '挑一个玩', icon: 'star', width: 336, coins: false, cls: 'tn-l-choose', onClose: () => { stage.stop(); if (!chose && !save.on) { bye = Date.now() + BYE_MS; byeOf = 'card'; } },
      render(body, panel) {
        const all = choices(game.state, game.now(), env()), n = Math.max(1, Math.ceil(all.length / 3));
        const list = all.slice(page * 3, page * 3 + 3); for (let i = 0; list.length < 3 && i < page * 3 && all[i]; i++) list.push(all[i]);     /* 最后一页不满三张：从头补 */
        body.appendChild(h('div', { class: 'tn-l-picks' }, list.map((l) => {
          const b = h('button', { type: 'button', class: ['tn-l-pick', l.ok && 'ok'], dataset: { key: 'pick:' + l.id } },
            stage.canvas(l.pic, 1, 'tn-l-big'), h('span', { class: 'tn-l-pname' }, anyIcon(l.icon), h('b', null, l.name), l.ok ? h('i', { class: 'tn-l-pok' }, uiIcon('check')) : null));
          b.addEventListener('click', () => { chose = true; sfx('click'); learn(l.id); });
          return b;
        })));
        body.appendChild(h('div', { class: 'tn-l-foot' },
          n > 1 ? h('span', { class: 'tn-l-dots', 'aria-hidden': 'true' }, Array.from({ length: n }, (_, i) => h('i', { class: i === page && 'on' }))) : null,
          n > 1 ? button({ label: '换三张', icon: 'pix:dice', kind: 'plain', class: 'tn-l-more', onClick: () => { sfx('tab'); page = (page + 1) % n; panel.rerender(); } }) : null));
      } });
  });

  ui.lessons = {
    /** 正在教（没收起来）：信和提示先别抢着说话 */
    on: () => !!save.on && !save.fold,
    /** 正在开场（界面还没出全）：别的东西先别抢着说话 */
    fresh: () => !!save.fresh,
    begin, stop, learn, choose,
    /** G：教的时候是收起 / 接着学 */
    key: () => { if (!(save.on || save.tail && cur)) return false; fold(!save.fold); return true; },
    now: () => ({ on: !!save.on, tail: !!save.tail, fold: !!save.fold, at: save.at, goal: cur && cur.goal, one: save.one || null, hits: save.hits, list: save.list, offer, fresh: !!save.fresh }),
  };
  /* 一点没玩过：不问、不弹，直接开始带。要赶在第一次画界面之前，免得先闪出来再藏回去 */
  if (brandNew(game.state) && save.v !== 2) {
    Object.assign(save, { on: true, one: null, tail: false, all: false, fold: false, at: null, hits: {}, skip: [], asked: true, fresh: true, walked: false });
    save.v = 2; save.list = ['harvest', 'sell', 'egg', 'farm']; write();
  }
  /* 以前的课表学到一半的：按现在的四步接着来 */
  else if (save.v !== 2) { save.v = 2; if (save.on) { save.at = null; save.list = plan(save, game.state, game.now(), {}); } }
  /* 自己挑的那一件，隔了一天还没学完：不拖着，今天想玩什么再说（开场那四步接着走） */
  if (save.on && save.one && game.state && game.rules.dayIndex(game.now()) > (game.rules.playedDay(game.state) || 0)) { Object.assign(save, { on: false, one: null, at: null, list: [] }); write(); }
  dress();
  Promise.resolve(ui.ready).then(() => {
    mount(); panelAt = Date.now();
    want = !save.asked && !save.on && missing(game.state) >= 2;
    setInterval(tick, 130);
  });
}
