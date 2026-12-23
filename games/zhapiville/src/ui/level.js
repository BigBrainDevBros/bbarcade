/* 等级的界面：左上角的等级徽章和经验条、升级时跳出来的横幅、手艺面板里每门手艺几级的卡。
   数值都从规则来（R.levelInfo / R.upPoints / R.canUpgrade，数在 content.js 的 CRAFT_UP），这里只画。
   世界里的金光在 world/levelup.js，声音在 engine/audio.js 的 lvup。 */
import { h, uiRoot, uiIcon, tooltip, num, sfx, button } from './core.js';
import { craftInfo, trialOn } from './info.js';

const pc = (x) => Math.round(x * 100) + '%';
/** 学会以后升了 n 次，一共有什么好处（一句短话） */
export function upText(C, k, n) {
  const U = C.CRAFT_UP;
  switch (k) {
    case 'farm': return '多收一个的机会 +' + pc(U.farm * n);
    case 'fish': return '咬钩快 ' + pc(U.fishBite * n) + '，稀有鱼更多';
    case 'cook': return '每份 ' + pc(U.cook * n) + ' 机会多出一份';
    case 'wood': return '锻造少用 ' + pc(U.wood * n) + ' 材料';
    case 'tailor': return '每件 ' + pc(U.tailor * n) + ' 机会多出一件';
    case 'mine': return pc(U.mine * n) + ' 机会多挖一块';
    case 'hunt': return '每下多打 ' + U.huntDmg * n + ' 点，' + pc(U.huntDrop * n) + ' 机会多掉一个';
    default: return '';
  }
}
/** 等级徽章：图是画的，数字写在上面 */
export function lvBadge(level, cls) {
  return h('span', { class: ['tn-lv-badge', cls] }, uiIcon('pix:lvbadge'), h('b', { class: ['tn-num', level > 99 && 'long'] }, level));
}
export function stars(n, max, cls) {
  const el = h('span', { class: ['tn-lv-stars', cls], role: 'img', 'aria-label': n + ' 颗星，一共 ' + max + ' 颗' });
  for (let i = 0; i < max; i++) el.appendChild(uiIcon(i < n ? 'pix:star1' : 'pix:star0'));
  return el;
}
function barOf() {
  const fill = h('i'), el = h('span', { class: 'tn-lv-bar', role: 'meter', 'aria-label': '经验', 'aria-valuemin': 0, 'aria-valuemax': 100 }, fill);
  return { el, set(k) { const v = Math.max(0, Math.min(1, k)); fill.style.width = (v * 100).toFixed(2) + '%'; fill.classList.toggle('some', v > 0); el.setAttribute('aria-valuenow', Math.round(v * 100)); } };
}
const tipOf = (i) => (i.to === null ? i.level + ' 级 · 已经是最高级' : i.level + ' 级 · 再 ' + num(i.to - i.xp) + ' 经验升 ' + (i.level + 1) + ' 级');

// ===================================================================== 左上角那一行
export function createLevelRow(game, onClick) {
  const R = game.rules, bar = barOf();
  const badge = lvBadge(1), n = badge.querySelector('b');
  const el = h('button', { type: 'button', class: 'tn-lv-row', 'aria-label': '等级' }, badge, bar.el);
  el.addEventListener('click', () => { sfx('click'); onClick(); });
  tooltip(el, () => tipOf(R.levelInfo(game.state && game.state.xp)));
  let last = null;
  function draw() {
    const s = game.state; if (!s) return;
    const xp = s.xp || 0;
    if (last !== null && last.xp === xp) return;
    const i = R.levelInfo(xp), was = last;
    last = i;
    n.textContent = i.level;
    bar.set(i.k);
    el.setAttribute('aria-label', tipOf(i));
    if (!was || xp <= was.xp) return;
    const c = i.level > was.level ? 'up' : 'gain';
    el.classList.remove('up', 'gain'); void el.offsetWidth; el.classList.add(c);
  }
  return { el, draw };
}

// ===================================================================== 升级横幅
export function initLevelBanner(game) {
  const R = game.rules;
  let box = null, timer = 0;
  function show(level) {
    const C = game.content, s = game.state || {};
    const before = R.staminaMax({ ...s, xp: C.LEVELS[Math.max(0, level - 2)] }), add = R.staminaMax({ ...s, xp: C.LEVELS[level - 1] }) - before;
    const left = trialOn(game) ? 0 : R.upPoints(s).left, can = R.canUpgrade(s).length;
    const got = [];
    if (add > 0) got.push(h('span', { class: 'tn-lv-got' }, uiIcon('stamina'), h('b', { class: 'tn-num' }, '+' + add)));
    if (left && (can || (s.crafts || []).length < C.MASTERY.max)) got.push(h('span', { class: 'tn-lv-got star' }, uiIcon('pix:up'), h('span', null, can ? '点左上角，升级一门手艺' : '选好手艺就能升级一门')));
    if (box) box.remove();
    box = h('div', { class: 'tn-lv-ban', role: 'status' },
      lvBadge(level, 'big'),
      h('div', { class: 'tn-lv-rib' }, h('span', null, '升到 ' + level + ' 级')),
      got.length ? h('div', { class: 'tn-lv-gots' }, got) : null);
    uiRoot().appendChild(box);
    clearTimeout(timer);
    const me = box;
    timer = setTimeout(() => { me.classList.add('out'); setTimeout(() => { me.remove(); if (box === me) box = null; }, 220); }, left ? 3600 : 2600);
  }
  game.on('events', (evs) => {
    let lv = 0;
    for (const e of evs || []) if (e.type === 'levelup') lv = Math.max(lv, e.level);
    if (lv) show(lv);
  });
  return { show };
}

// ===================================================================== 手艺面板：经验条 + 七门手艺各几级
/** 会不会都用同一种数法：几级就亮几颗星，0 级一颗都不亮 */
export function levelStars(C, n) { return stars(n, C.CRAFT_UP.max + 1); }
/** 「2 级」小牌子。cls: on 现在就是这一级 / next 升了就是 / off 还没学 */
export function lvTag(n, cls) { return h('b', { class: ['tn-lv-tag', cls] }, h('span', { class: 'tn-num' }, n), '级'); }

/** 面板最上面一条：我的等级、经验条、还能升几次 */
export function levelHead(game) {
  const R = game.rules, s = game.state;
  const p = R.upPoints(s), info = R.levelInfo(s.xp), can = R.canUpgrade(s);
  const bar = barOf(); bar.set(info.k);
  const head = h('div', { class: 'tn-lv-head' }, lvBadge(info.level), bar.el,
    h('span', { class: ['tn-lv-left', can.length && 'on'] }, uiIcon('pix:up'),
      h('span', null, can.length ? '能升 ' + p.left + ' 次' : p.left && (s.crafts || []).length < game.content.MASTERY.max ? '先选两门手艺' : p.nextAt ? p.nextAt + ' 级再升一次' : '都升过了')));
  tooltip(head.firstChild, tipOf(info)); tooltip(bar.el, tipOf(info));
  return h('div', { class: ['tn-card', 'tn-lv-strip', can.length && 'on'] }, head);
}

/** 七门手艺一门一张卡：现在几级、下一级有什么，有机会就能按。没学过的也一样：0 级，下一级是 1 级。
    onDone(k)：升完以后重画面板；extra：最后一格放什么 */
let restUntil = 0;
export function craftLevels(game, kinds, goods, onDone, extra) {
  const C = game.content, R = game.rules, s = game.state, top = C.CRAFT_UP.max + 1;
  const can = R.canUpgrade(s);
  const grid = h('div', { class: 'tn-lv-ups' });
  const line = (n, cls, what) => h('div', { class: ['tn-lv-line', cls] }, lvTag(n, cls), what);
  const says = (k, n) => h('span', { class: 'tn-lv-say' }, upText(C, k, n - 1));
  for (const k of kinds) {
    const n = R.craftLevel(s, k), to = R.craftNext(s, k), full = n >= top;
    const go = can.includes(k) ? button({ label: '升到 ' + to + ' 级', icon: 'pix:up', onClick: async () => {
      if (Date.now() < restUntil) return;                    /* 手快连点两下，只算一次：机会花掉就收不回来 */
      restUntil = Date.now() + 5000;
      const r = await game.act({ type: 'craft_up', craft: k });
      restUntil = Date.now() + 600;
      if (r && r.ok) { game.ui.toast(C.CRAFT_KINDS[k].name + '升到 ' + to + ' 级：' + (to > 1 ? upText(C, k, to - 1) : craftInfo(k).yes), 'good', 4200); onDone(k); }
    } }) : null;
    grid.appendChild(h('div', { class: ['tn-card', 'tn-lv-up', n ? 'mine' : 'zero', full && 'full', go && 'can'], dataset: { key: 'up:' + k } },
      h('div', { class: 'tn-lv-uh' }, h('span', { class: 'tn-inset tn-v-cbadge' }, uiIcon(craftInfo(k).icon)),
        h('div', { class: 'tn-lv-un' }, h('span', { class: 'tn-name' }, C.CRAFT_KINDS[k].name), levelStars(C, n)),
        h('b', { class: ['tn-lv-big', !n && 'zero'] }, h('span', { class: 'tn-num' }, n), '级')),
      h('div', { class: 'tn-lv-ub' },
        h('div', { class: 'tn-lv-lines' },
          n > 1 ? line(n, 'on', says(k, n)) : line(n, n ? 'on' : 'off', goods(k, n > 0)),
          full ? null : line(to, 'next', to > 1 ? says(k, to) : goods(k, true))),
        go ? h('div', { class: 'tn-lv-go' }, go) : null)));
  }
  if (extra) grid.appendChild(extra);
  return grid;
}
