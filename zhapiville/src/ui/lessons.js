/* 一步一步教：新玩家头几分钟，一次只说一件事，做完了才说下一件。
   教什么、什么时候算学会，在 src/guide/lessons.js（纯规则）；去哪儿由指路（way.js + world/guide.js）带。这里管看得见的：
   - 开课：新号捏完人先出一张大画，按「开始」就教；说「我会玩」就不教。老号从不自己弹，只有还没怎么上手的问一次。
   - 教学条：快捷栏上面一条。左边一张会动的小画（主角就是自己），中间是要按的键和几个字，底下一排是这几课学到哪儿了。
   - 小手：要点哪个按钮就指着哪个按钮，外面框四个角。面板里、钓鱼的时候、快捷栏上都是它。
   - 学会一件：打个勾，说一句「有什么用」。
   教的时候左上角的指路卡先收着；教完指给他看，以后就看那张卡。
   只记在本地：localStorage['town.lessons.v1'] = { on, tail, all, fold, at, hits, skip, list, asked }。不往存档里写。 */
import { h, uiRoot, uiIcon, anyIcon, useCss, sfx, tooltip, currentPanel, isOpen, openPanel, button, itemName } from './core.js';
import { cssV2 } from './info.js';
import { createScenes, DAY_STOPS, DAY_W } from './scenes.js';
import { COURSE, lessonOf, WALK_PX, hear, finished, lesson, plan, moment, payoff, missing } from '../guide/lessons.js';

const KEY = 'town.lessons.v1';
const PANEL_OF = { station: 'station', seedshop: 'seedshop', stove: 'cook', workbench: 'craft', loom: 'craft', xmas_tree: 'xmas', market: 'market' };
const PAY_MS = 2600, BYE_MS = 12e3, STRAY_MS = 3500;
const DAY = ['锄地', '播种', '浇水', '收菜', '卖钱'];
const coarse = () => typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches;
function read() { try { const v = JSON.parse(localStorage.getItem(KEY)); return v && typeof v === 'object' ? v : {}; } catch (e) { return {}; } }

export default function register(ui, game) {
  cssV2();
  useCss('tn-lessons-css', new URL('./panels-lessons.css?v=635e3f526730', import.meta.url).href);
  const save = Object.assign({ hits: {}, skip: [], list: [] }, read());
  const write = () => { try { localStorage.setItem(KEY, JSON.stringify(save)); } catch (e) { /* 隐私模式：这一局记得就行 */ } };
  const running = () => !!(save.on || save.tail) && !save.fold;
  const guide = () => (game.world && game.world.guide) || null;

  let cur = null, thinkAt = 0, hold = 0, bye = 0, offer = false, sig = null, panelAt = 0, panelWas = null, stray = 0, bag = {}, broken = false, want = false;

  // ================================================================ 开课、下课
  const env = () => (ui.way && ui.way.env ? ui.way.env() : {});
  function begin(all) {
    Object.assign(save, { on: true, tail: false, all: !!all, fold: false, at: null, hits: {}, skip: [], asked: true });
    save.list = plan(save, game.state, game.now(), env());
    offer = false; want = false; bye = 0; hold = 0; cur = null; sig = null; write();
    if (isOpen()) ui.close();
    sfx('open'); think(true); game.emit('way', true);
  }
  function stop() {                                          /* 不学了 */
    Object.assign(save, { on: false, tail: false, fold: false, at: null, asked: true });
    offer = false; want = false; bye = 0; cur = null; write(); lead(null); tick();
  }
  function finish() {                                        /* 主课上完：指一指左上角的卡 */
    save.on = false; save.tail = !save.all; save.at = null; write();
    cur = null; lead(null);
    if (ui.way && !ui.way.on()) ui.way.turnOn();
    bye = Date.now() + BYE_MS; sfx('star'); tick();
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
    try {
      const e = env(), now = game.now(), l = save.at && lessonOf(save.at);
      if (l && finished(l, save, st, now, e)) { learned(l.id); return; }
      next = lesson(save, st, now, e, save.at);
    } catch (err) { broken = true; console.warn('[lessons] 出错，先不教了：' + (err && err.message)); cur = null; lead(null); show(null); return; }
    if (!next) { if (save.on) finish(); else { cur = null; lead(null); if (save.at) { save.at = null; write(); } } return; }
    if (next.id !== save.at) { save.at = next.id; bag = {}; write(); }
    cur = next; lead({ goal: next.goal });
  }
  function learned(id) {
    const skipped = save.skip.includes(id);
    save.at = null; write(); cur = null; lead({ goal: null });
    if (skipped) { think(true); return; }
    hold = Date.now() + PAY_MS; if (id !== 'sell') sfx('coin');
    pay(payoff(id, { ...bag, name: itemName }));
    setTimeout(() => { hold = 0; pay(null); think(true); tick(); }, PAY_MS);
  }
  function skip() {
    if (!cur) return;
    sfx('tab'); save.skip = [...save.skip, cur.id]; save.at = null; write(); cur = null; think(true); tick();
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
  const kcap = (t) => h('kbd', { class: ['tn-b-kc', 'tn-l-k'], dataset: { k: t } }, t);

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
    head.hidden = !!m.plain; name.textContent = ''; pips.textContent = '';
    const now = lessonOf(save.at); if (now && !m.plain) name.append(anyIcon(now.icon), h('b', null, now.name));
    pips.hidden = !!save.tail || save.list.length < 2;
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
    if (p.name === 'lessons' || p.name === 'look') return null;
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
  function tick() {
    if (!game.state || !game.world) return;
    mount(); walked(); think();
    const p = currentPanel(), f = document.querySelector('.tn-b-fishing');
    if (p !== tick.p) { tick.p = p; panelAt = Date.now(); }
    mini.hidden = !(save.fold && (save.on || save.tail));
    const quiet = Date.now() < hold;
    if (quiet) panelWas = p ? p.el : null;
    if (f || p || quiet || !(cur || bye || offer)) {
      show(null); aim(!cur || quiet ? null : f ? inFishing(f) : p ? inPanel(p) : null);
      /* 老号：从不自己弹面板。只有最要紧的四件事里还差两件以上的，等手头没开着东西的时候在条上问一次 */
      if (want && !f && !p && Date.now() - panelAt > 2000) { want = false; if (!save.asked) { save.asked = true; write(); offer = true; } }
      return;
    }
    if (offer) { aim(null); show({ key: 'offer', plain: true, pic: 'walk', text: '要一步一步带你玩吗？', btns: [{ label: '好，教我', onClick: () => begin(false) }, { label: '我会玩', kind: 'plain', onClick: stop }] }); return; }
    if (bye) {
      const card = document.querySelector('.tn-w-card');
      if (Date.now() > bye) { bye = 0; aim(null); show(null); return; }
      show({ key: 'bye', plain: true, pic: 'follow', text: '都学会了，真厉害！', say: '以后想不起做什么，就看左上角', btns: [{ label: '知道了', onClick: () => { bye = 0; tick(); } }] });
      aim(card && !card.hidden ? { el: card, text: '点一下，自己走过去', dir: 'left' } : null); return;
    }
    const g = guide(), e = g ? g.env() : {}, s = cur.goal && cur.goal.step;
    const m = moment({ id: cur.id, goal: cur.goal, scene: e.scene || 'town', info: g ? g.info() : {}, tool: game.tool, slot: (t) => ui.hud.slots().indexOf(t) + 1, place: ui.way.place(s), hits: save.hits });
    if (!m) { show(null); aim(null); return; }
    if (coarse()) { m.keys = []; if (cur.id === 'walk') { m.text = '点地面，走两步试试'; m.say = ''; } }
    if (m.open) m.btns = [{ label: '去挑', icon: 'star', onClick: () => ui.open(m.open) }];
    if (!m.say && !m.btns && cur.goal) m.parts = cur.goal.parts;
    show(m); seat();
    aim(m.at && m.at.slot ? { el: slotEl(m.at.slot), dir: 'down' } : m.at && m.at.hud ? { el: document.querySelector('.tn-v-craftsb'), dir: 'left' } : null);
  }

  /* 走路那一课：真的走出去一段才算；按着的键亮起来 */
  let px0 = null, gone = 0;
  function walked() {
    if (!cur || cur.id !== 'walk' || isOpen()) { px0 = null; return; }
    const p = game.world.player; if (!p) return;
    if (px0) { const d = Math.hypot(p.x - px0[0], p.y - px0[1]); if (d < 60) gone += d; }
    px0 = [p.x, p.y];
    if (gone >= WALK_PX) { gone = 0; save.hits = { ...save.hits, walk: 1 }; write(); think(true); }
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

  // ================================================================ 开课那一张
  ui.registerPanel('lessons', () => {
    const stage = createScenes(game);
    let chose = false;
    return openPanel({ name: 'lessons', title: '欢迎来到扎啤小镇', icon: 'home', width: 306, coins: false, cls: 'tn-l-start', onClose: () => { stage.stop(); if (!chose && !save.asked) { save.asked = true; write(); } },
      render(body) {
        body.appendChild(h('figure', { class: 'tn-v-day' }, stage.canvas('day'),
          h('figcaption', { class: 'tn-v-daycap' }, DAY.map((t, i) => h('span', { style: { left: (DAY_STOPS[i] / DAY_W * 100).toFixed(2) + '%' } }, h('b', { class: 'tn-num' }, String(i + 1)), t)))));
        body.appendChild(h('div', { class: 'tn-l-course', 'aria-hidden': 'true' }, COURSE.filter((l) => !['walk', 'farm', 'harvest', 'sell'].includes(l.id)).map((l) => h('span', null, h('i', { class: 'tn-inset' }, anyIcon(l.icon)), l.name))));
        body.appendChild(h('div', { class: 'tn-l-foot' },
          button({ label: '我会玩', kind: 'plain', onClick: () => { chose = true; stop(); ui.close(); } }),
          button({ label: '开始，一步一步教我', kind: 'primary', class: 'tn-l-go', onClick: () => { chose = true; begin(false); } })));
      } });
  });

  ui.lessons = {
    /** 正在教（没收起来）：信和提示先别抢着说话 */
    on: () => !!save.on && !save.fold,
    /** 这个号要不要一进来就问「开始」：没问过、也没怎么玩过 */
    fresh: () => !save.asked && missing(game.state) >= 4,
    begin, stop,
    /** G：教的时候是收起 / 接着学 */
    key: () => { if (!(save.on || save.tail && cur)) return false; fold(!save.fold); return true; },
    now: () => ({ on: !!save.on, tail: !!save.tail, fold: !!save.fold, at: save.at, goal: cur && cur.goal, hits: save.hits, list: save.list, offer }),
  };
  Promise.resolve(ui.ready).then(() => {
    mount(); panelAt = Date.now();
    want = !save.asked && !save.on && missing(game.state) >= 2;
    setInterval(tick, 130);
  });
}
