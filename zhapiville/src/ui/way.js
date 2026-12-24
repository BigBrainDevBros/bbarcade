/* 指路（界面这一半）：左上角一张小卡，永远写着眼下最值得做的那一件。
   做什么由 src/guide/goals.js 从存档里算；怎么走（脚下的光带、目的地的牌子）由 world/guide.js 画。这里管三件事：
   - 小卡：图标 + 几个字 + 一排「还差几个」的小图；点卡片 = 自己走过去；右边两个小按钮：换一件、收起来。
     收起来以后只剩一枚小路牌，按它或者按 G 又回来。体验日那七件小事做到哪儿了，在镇长的信里看（小信封就在旁边）。
     今天的三件小事、你不在的时候（today.js）点哪张画，也借这张卡带过去：ui.way.go(目标)。
   - 到了地方：快捷栏上该拿的那一格亮起来；打开面板，要点的那一行亮起来。
   - 剑：快捷栏右边一枚小剑。镇里、路上是收着的（带一个牌坊），走进野外就亮，按 E 挥；镇里点它 = 带去打小怪的地方。
   外头是连着的一张大地图：点卡片以后一直跟着光带走到底，中间走过几个地方都不停；自己按了方向键就听自己的。
   只在本地记两件事：localStorage['town.guide.v2'] = { off, skip: { 目标: 跳过的那天 }, sword: { 说过几回 } }。不往存档里写。 */
import { h, anyIcon, uiIcon, itemIcon, useCss, sfx, tooltip, currentPanel, isOpen, bindKey, itemName, uiRoot } from './core.js';
import { goals, pick, skipOne, reached } from '../guide/goals.js';

const KEY = 'town.guide.v2';
const PLACE = {
  station: ['ui:coin', '收购站'], market: ['ui:market', '交易行'], seedshop: ['ui:sprout', '种子铺'], stove: ['ui:cook', '灶台'], workbench: ['ui:craft_smith', '锻造台'],
  loom: ['ui:craft_tailor', '裁缝台'], door: ['ui:home', '自己家'], tram: ['ui:tram', '电车站'], project: ['ui:project', '小镇工程'], xmas_tree: ['ui:gift', '圣诞树下'],
  nest: ['pix:nest', '门口的窝'], bell: ['pix:bell', '喷泉边的钟'],
};
const WILD = { wild: ['pix:gate', '野外'], wild2: ['item:kit2', '深林'], wild3: ['item:kit3', '雪山'] };
const STRIDE = 1200, AHEAD = 260;   // 替他走的时候：隔多久（毫秒）往前接一截、一截多长（像素）
const ASK_EVERY = 4 * 60e3;   // 交易行里有没有人卖：隔这么久才再问一次

function read() { try { const v = JSON.parse(localStorage.getItem(KEY)); return v && typeof v === 'object' ? v : {}; } catch (e) { return {}; } }
function write(v) { try { localStorage.setItem(KEY, JSON.stringify(v)); } catch (e) { /* 隐私模式：这一局记得就行 */ } }

export default function register(ui, game) {
  useCss('tn-way-css', new URL('./panels-way.css?v=bc2cce41783a', import.meta.url).href);
  const R = game.rules, C = game.content;
  const save = read(); save.skip = save.skip || {}; save.sword = save.sword || {};
  const guide = () => (game.world && game.world.guide) || null;
  const today = () => R.time.dayIndex(game.now());

  let warned = false, cur = null, list = [], scene = null, pin = null, led = null, going = false, outside = false, kept = null, trek = null, hold = 0, holdT = 0, sig = '';

  // ================================================================ 该做什么
  /* 交易行里最便宜的多少钱：goals 用到哪样才去问哪样 */
  const offers = {}, asked = {}, wanted = new Set();
  const offerBox = new Proxy(offers, { get(t, k) { if (typeof k === 'string' && C.ITEMS[k]) wanted.add(k); return t[k]; } });
  async function askOffers() {
    for (const id of [...wanted]) {
      if (Date.now() - (asked[id] || 0) < ASK_EVERY) continue;
      asked[id] = Date.now();
      try {
        const r = await game.backend.market.search({ item: id }), rows = ((r && r.rows) || []).filter((x) => x.item === id && !x.mine);
        offers[id] = rows.length ? { price: Math.min(...rows.map((x) => x.price)) } : null;
      } catch (e) { offers[id] = null; }
    }
  }
  function env() {
    const g = guide(), e = (g && g.env()) || {};
    let x = null; try { x = game.backend.xmas && game.backend.xmas.view(); } catch (err) { x = null; }
    return { ...e, xmas: !!(x && x.phase === 'open' && !x.mine), offers: offerBox };
  }

  function think() {
    const st = game.state, g = guide();
    if (!st || !g) return;
    const e = env(), now = game.now(), at = e.scene || 'town', moved = scene !== null && scene !== at;
    scene = at;
    /* 出来玩 = 广场、镇外的大路、别人镇上。从自己这边刚走出来，和已经在外头、只是换个地方，是两回事 */
    const was = outside; outside = at === 'plaza' || at === 'road' || !!e.visiting;
    sword(at);
    /* 正在一步一步教（lessons.js）：去哪儿由那一课说了算，左上角的小卡先收着 */
    if (led) { cur = led.goal || null; pin = null; g.set(cur && cur.step && !cur.step.panel ? cur.step : null); draw(); return; }
    /* 点名要去的那一件：自己从家里跑去广场、别人镇上 = 不去了；本来就在外头、正往回走的，路过哪儿都接着带 */
    if (pin) { if (pin.far === undefined) pin.far = outside; if (!pin.far && moved && (at === 'plaza' || e.visiting)) pin = null; else if (!outside) pin.far = false; }
    if (save.off && !pin) { cur = null; g.set(null); draw(); return; }
    if (Date.now() < hold) return;
    /* 在广场、大路上、别人镇上：是自己跑出来玩的，不催；想回家点一下卡片，一路带到家门口 */
    if (outside && !pin) {
      if (!was) { going = false; if (cur && cur.id !== 'back') kept = cur.id; }
      cur = { id: 'back', title: '回自己镇', icon: 'ui:home', parts: [], step: { scene: 'town', spot: 'door', own: true, icon: 'ui:home' } };
      g.set(going ? cur.step : null); draw(); return;
    }
    if (pin && pin.want) {                                   /* 今天的小事、你不在的时候：点名要做的那一件，一步一步算到做成为止 */
      let next = null;
      try { next = pin.want.startsWith('y:') ? goals(st, now, { ...e, today: pin.want.slice(2) })[0] : goals(st, now, e).find((x) => x.id === pin.want); } catch (err) { next = null; }
      if (next && !(pin.want.startsWith('y:') && reached(pin.want, st, now, e))) {   /* 单子上还有 = 还没做完 */
        cur = next; pin.goal = next; g.set(next.step.panel ? null : next.step); draw(); return; }
      const did = pin.goal && reached(pin.want, st, now, e) ? pin.goal : null; pin = null; cur = null;
      if (did) { cheer(did); return; }
      if (save.off) { g.set(null); draw(); return; }
    }
    if (pin) {
      cur = pin; const i = g.info();
      if (pin.until === 'there' && i.arrived) { pin = null; cur = null; } else { g.set(pin.step); draw(); return; }
    }
    try { list = goals(st, now, e); } catch (err) { if (!warned) { warned = true; console.warn('[way] 算不出下一步：' + (err && err.message)); } list = []; }   /* 指路坏了也不能碍着玩 */
    if (cur && cur.id !== 'back' && !list.some((x) => x.id === cur.id) && reached(cur.id, st, now, e)) { cheer(cur); return; }
    cur = pick(list, cur && cur.id === 'back' ? kept : cur && cur.id, {   /* 出去转了一圈回来：还是出门前那一件 */ scene: at, moved, skip: save.skip, day: today() });
    g.set(cur && !cur.step.panel ? cur.step : null);
    draw();
    askOffers();
  }
  /** 做成了：卡片打个勾停一下，再换下一件 */
  function cheer(goal) {
    const g = guide(); if (g) g.set(null);
    hold = Date.now() + 1300; cur = null; draw({ ...goal, ok: true });
    if (!goal.id.startsWith('t:')) sfx('coin');
    clearTimeout(holdT); holdT = setTimeout(() => { hold = 0; think(); }, 1350);
  }

  // ================================================================ 左上角的小卡
  const ico = h('span', { class: 'tn-w-ico' }), title = h('b', { class: 'tn-w-title' }), to = h('span', { class: 'tn-w-to', 'aria-hidden': 'true' });
  const parts = h('span', { class: 'tn-w-parts' });
  const main = h('button', { type: 'button', class: 'tn-w-main' }, ico, h('span', { class: 'tn-w-col' }, h('span', { class: 'tn-w-top' }, title, to), parts));
  const nextB = h('button', { type: 'button', class: 'tn-w-b' }), offB = h('button', { type: 'button', class: 'tn-w-b', 'aria-label': '收起来（G）' }, uiIcon('pix:fold'));
  const card = h('section', { class: 'tn-w-card', 'aria-label': '现在做什么', hidden: true }, main, h('span', { class: 'tn-w-side' }, nextB, offB));
  const mini = h('button', { type: 'button', class: 'tn-w-mini', 'aria-label': '指路（G）', hidden: true }, uiIcon('pix:sign'));
  let nextIcon = '';

  const placeOf = (s) => {
    if (!s || s.panel || (s.scene === scene && scene !== 'town')) return null;   /* 已经在那儿了 */
    if (s.scene !== 'town') return s.scene === 'home' ? PLACE.door : WILD[s.scene] || null;
    if (s.spot) return PLACE[s.spot] || null;
    if (s.water) return ['ui:fish', '水边'];
    if (s.cells) return ['ui:craft_farm', '自己的地'];
    if (s.points) return ['ui:friends', '邻居的地'];
    return null;
  };
  function chip(p) {
    if (p.need !== undefined) { const ok = p.have >= p.need; return h('span', { class: ['tn-w-chip', ok && 'ok', p.cur && 'cur'] }, anyIcon(p.icon), h('span', { class: 'tn-num' }, p.have + '/' + p.need)); }
    if (p.n !== undefined) return h('span', { class: 'tn-w-chip' }, anyIcon(p.icon), h('span', { class: 'tn-num' }, '×' + p.n));
    return h('span', { class: ['tn-w-chip', 'one', p.on && 'ok'] }, anyIcon(p.icon), p.on ? h('i', { class: 'tn-w-tick' }, uiIcon('check')) : null);
  }
  function mount() {
    const box = document.querySelector('.tn-todo'), row = document.querySelector('.tn-v-leftrow');
    if (box && card.parentNode !== box) box.insertBefore(card, box.firstChild);      /* 和「今天」合成一张：上半是眼下这一件，下半是今天三件 */
    if (row && mini.parentNode !== row) row.appendChild(mini);
  }
  function draw(g = cur) {
    mount();
    const show = (!save.off || !!pin || !!(g && g.ok)) && !led && !!g, place = g && !g.ok ? placeOf(g.step) : null;
    const k = JSON.stringify([show, save.off, !!led, g && [g.id, g.icon, g.title, g.parts, g.ok, g.step && g.step.panel], place && place[0], !!pin]);
    if (k === sig) return;
    const fresh = !sig || !g || card.dataset.goal !== g.id + (g.ok ? '!' : '');
    sig = k;
    card.hidden = !show; mini.hidden = !save.off || !!led || show;
    uiRoot().classList.toggle('tn-w-on', show);
    uiRoot().classList.toggle('tn-w-pick', show && g.id === 'crafts');
    if (!show) { card.dataset.goal = ''; return; }
    card.dataset.goal = g.id + (g.ok ? '!' : '');
    ico.textContent = ''; ico.appendChild(g.ok ? uiIcon('check') : anyIcon(g.icon));
    title.textContent = g.title;
    to.textContent = ''; if (place && place[0] !== g.icon) { to.appendChild(uiIcon('arrow_r')); to.appendChild(anyIcon(place[0])); }
    parts.textContent = ''; if (!g.ok) for (const p of g.parts || []) parts.appendChild(chip(p));
    parts.hidden = !parts.firstChild;
    card.classList.toggle('ok', !!g.ok);
    card.classList.toggle('tap', !g.ok && !!g.step.panel);
    main.setAttribute('aria-label', g.title + (place ? '，去' + place[1] : ''));
    const ni = pin ? 'pix:drop' : 'pix:next'; if (ni !== nextIcon) { nextIcon = ni; nextB.textContent = ''; nextB.appendChild(uiIcon(ni)); }
    nextB.setAttribute('aria-label', pin ? '不去了' : '换一件'); nextB.hidden = !!g.ok || g.id === 'back';
    if (fresh) { card.classList.remove('pop'); void card.offsetWidth; card.classList.add('pop'); }
  }
  tooltip(main, () => { const p = cur && placeOf(cur.step); return !cur ? '' : cur.step.panel ? '点开' : p ? '点一下，走去' + p[1] : ''; });
  tooltip(nextB, () => (pin ? '不去了' : '换一件')); tooltip(offB, '收起来（G）'); tooltip(mini, '指路（G）');

  /* 点卡片：面板的事就打开面板，要走路的就替他走过去 */
  main.addEventListener('click', () => {
    if (!cur) return;
    sfx('click');
    if (cur.step.panel) { ui.open(cur.step.panel, cur.step.params); return; }
    const g = guide(); going = true; think();
    /* 刚换的目的地要等下一帧才找得到 */
    trek = null; setTimeout(() => { trek = { next: 0, still: 0, x: 0, y: 0 }; stride(); }, 60);
  });
  /* 跟着光带走，一截一截往前接：走过边界、光带又往前铺了，都不用再点一次。走到、按了方向键、点了别处、走不动了就停 */
  function stride() {
    if (!trek) return;
    const g = guide(), i = g ? g.info() : {}, p = game.world && game.world.player, now = Date.now();
    if (!p || isOpen() || !cur || (i.on && i.near)) { trek = null; return; }
    if (now < trek.next) return;
    trek.still = Math.hypot(p.x - trek.x, p.y - trek.y) < 8 ? trek.still + 1 : 0; trek.x = p.x; trek.y = p.y;
    if (trek.still > 2) { trek = null; return; }
    if (i.gate && i.dist < 30) { if (trek.gate === i.id) { trek = null; return; } trek.gate = i.id; }      /* 到了一道过不去的门：不一直往上撞 */
    trek.next = now + STRIDE;
    const q = i.on && (g.ahead ? g.ahead(AHEAD) : i); if (q) game.world.walkTo(q.x, q.y);
  }
  const mine = () => { trek = null; };
  window.addEventListener('keydown', (e) => { if (/^(Key[WASD]|Arrow)/.test(e.code)) mine(); }, true);
  window.addEventListener('pointerdown', (e) => { if (!main.contains(e.target)) mine(); }, true);
  nextB.addEventListener('click', () => {
    sfx('tab');
    if (pin) { pin = null; cur = null; } else if (cur) { save.skip = skipOne(list, cur.id, save.skip, today()); write(save); cur = null; }
    think();
  });
  function toggle(off) {
    save.off = !!off; if (!save.off) save.skip = {}; write(save);
    sfx(save.off ? 'close' : 'open'); cur = null; pin = null; sig = '';
    think(); game.emit('way', !save.off);
  }
  offB.addEventListener('click', () => toggle(true));
  mini.addEventListener('click', () => toggle(false));
  /* 用鼠标点过的按钮不留焦点：接着按回车是要挥剑、互动，不是再点它一次 */
  const letGo = (b) => b.addEventListener('click', (e) => { if (e.detail) b.blur(); });
  [main, nextB, offB, mini].forEach(letGo);
  bindKey('KeyG', () => { if (isOpen()) return false; if (ui.lessons && ui.lessons.key()) return true; toggle(!save.off); return true; });

  // ================================================================ 快捷栏右边的剑
  const sIco = h('span', { class: 'tn-w-sico' }), sMark = h('span', { class: 'tn-w-smark' }), sSay = h('span', { class: 'tn-w-say', hidden: true });
  const sB = h('button', { type: 'button', class: 'tn-slot tn-w-sword', hidden: true }, sIco, sMark, sSay);
  let sKey = '', sayT = 0;
  const out = () => /^wild/.test(scene || '');
  function sword(at) {
    const dock = document.querySelector('.tn-dock'); if (!dock) return;
    if (sB.parentNode !== dock) dock.appendChild(sB);
    const id = R.weaponOf(game.state), wild = /^wild/.test(at), k = (id || '') + '|' + wild;
    if (k === sKey) return;
    const got = id && !sKey.startsWith(id + '|'); sKey = k;
    sB.hidden = !id; if (!id) return;
    sIco.textContent = ''; sIco.appendChild(itemIcon(id));
    sMark.textContent = ''; sMark.appendChild(wild ? h('kbd', { class: 'tn-key' }, 'E') : uiIcon('pix:gate'));
    sB.classList.toggle('lit', wild);
    sB.setAttribute('aria-label', itemName(id) + (wild ? '，按 E 挥' : '，到了野外自动拿着'));
    sB.classList.remove('pop'); void sB.offsetWidth; sB.classList.add('pop');
    /* 头几回说一句：镇里刚有剑说一次，走进野外说三次 */
    const w = wild ? 'out' : id, n = save.sword[w] || 0;
    if (save.off || (wild ? n >= 3 : n >= 1 || !got)) { say(null); return; }
    save.sword[w] = n + 1; write(save);
    say(wild ? [h('kbd', { class: 'tn-key' }, 'E'), '挥剑'] : [uiIcon('pix:gate'), '到野外自动拿着']);
  }
  function say(kids) {
    clearTimeout(sayT); sSay.textContent = ''; sSay.hidden = !kids; if (!kids) return;
    for (const c of kids) sSay.append(c);
    sayT = setTimeout(() => { sSay.hidden = true; }, 7000);
  }
  letGo(sB);
  tooltip(sB, () => { const id = R.weaponOf(game.state); return !id ? '' : itemName(id) + (out() ? '：对着小怪按 E' : '：到了野外自动拿着，按 E 挥'); });
  sB.addEventListener('click', () => {
    sfx('click'); say(null);
    if (save.off) toggle(false);
    const id = R.weaponOf(game.state);
    pin = { id: 'pin:sword', until: 'hunt', title: '打小怪', icon: 'item:' + id, parts: [], step: { scene: out() ? scene : 'wild', mobs: Object.keys(C.MOBS[out() ? { wild: 1, wild2: 2, wild3: 3 }[scene] : 1]), icon: 'item:' + id } };
    think();
  });

  // ================================================================ 到了地方：该拿的工具、该点的那一行
  function mark() {
    const g = guide(); if (!g) return;
    const i = (led || !save.off || pin) && cur && !isOpen() ? g.info() : null, tool = i && (i.arrived || (cur.step.scene === 'home' && scene === 'home')) ? cur.step.tool : null;
    const at = tool && game.tool !== tool ? ui.hud.slots().indexOf(tool) : -1;
    document.querySelectorAll('.tn-hotbar .tn-slot').forEach((b, n) => b.classList.toggle('tn-w-want', n === at));
    const m = out() && !isOpen() && game.world.target && game.world.target.type === 'mob';
    sB.classList.toggle('hot', !!m);
    /* 打开的面板里要点的那一行 */
    const p = currentPanel(), row = p && (led || !save.off || pin) && cur && cur.step.row, el = row ? p.el.querySelector('[data-key="' + row + '"]') : null;
    p && p.el.querySelectorAll('.tn-w-row').forEach((x) => { if (x !== el) x.classList.remove('tn-w-row'); });
    if (el && !el.classList.contains('tn-w-row')) { el.classList.add('tn-w-row'); if (p._way !== row) { p._way = row; try { el.scrollIntoView({ block: 'nearest' }); } catch (e) { /* 老浏览器 */ } } }
  }
  /* 牌子别画到界面底下：把几块界面的位置告诉世界 */
  function boxes() {
    const g = guide(); if (!g) return;
    g.keys((t) => { const i = ui.hud.slots().indexOf(t); return i >= 0 && i < 9 ? i + 1 : 0; });
    g.avoid(['.tn-status', '.tn-w-card', '.tn-y-card', '.tn-y-back', '.tn-v-leftrow', '.tn-topright', '.tn-mm', '.tn-hotbar', '.tn-w-sword', '.tn-w-say', '.tn-l-strip', '.tn-ch-box', '.tn-ch-btn'].map((q) => document.querySelector(q)).filter((e) => e && !e.hidden)
      .map((e) => e.getBoundingClientRect()).filter((r) => r.width > 0).map((r) => [r.left, r.top, r.right, r.bottom]));
  }

  // ================================================================ 什么时候重新想
  let soon = 0;
  const later = () => { if (!soon) soon = setTimeout(() => { soon = 0; think(); }, 30); };
  game.on('events', (evs) => {
    if (pin && pin.until === 'hunt' && (evs || []).some((e) => e.type === 'hunt' && !e.full)) { pin = null; cur = null; }
    later();
  });
  game.on('state', later); game.on('scene', later);
  setInterval(() => { think(); boxes(); }, 1000);
  setInterval(() => { mark(); stride(); }, 200);
  ui.way = {
    on: () => !save.off || !!led, goal: () => cur, list: () => list, think,
    /** 一步一步教的时候借过去用：lead({ goal }) = 带去做这件事（goal 可以是 null：先哪儿也不去），lead(null) = 还给左上角的小卡 */
    lead(v) { const was = !!led; led = v || null; hold = 0; if (!led) cur = null; think(); if (was !== !!led) game.emit('way', !save.off); },
    /** 点了一张画：把路照亮。要么给目标的名字（goals 里的 id，或者 'y:' + 今天小事的 id），做成了才算完；要么给一个 { id, title, icon, step }，走到就算完 */
    go(want) { if (led) return null; pin = typeof want === 'string' ? { want } : { parts: [], until: 'there', ...want }; hold = 0; cur = null; going = true; think(); return !!pin; },
    turnOn() { if (save.off) toggle(false); },
    env, chip, place: (s) => { const p = placeOf(s); return p ? p[1] : ''; },
  };
  Promise.resolve(ui.ready).then(() => { boxes(); think(); game.emit('way', !save.off); });
}
