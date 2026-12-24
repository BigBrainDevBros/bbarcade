/* 配方：一样东西怎么做、能拿去做成什么。背包里点“配方”看的就是这一页（bag.js 用它）。
   不是面板模块（不登记进 parts.js），谁要用谁 import。样式 panels-recipes.css 从这里挂上，类名一律 .tn-r-*。
   配方全部从内容表现读：灶台 RECIPES、工作台 CRAFTS（不管哪门手艺）、“任意一条鱼”TAGS、种子种出作物。
   以后内容表里加一条，这里自己就多一条，不用改这个文件。
   工程捐的材料不算：那是全镇一起盖的，不是做出一样东西。 */
import { h, itemIcon, uiIcon, propIcon, iconButton, itemName, tooltip, useCss, sfx } from './core.js';
import { craftInfo, BENCH } from './info.js';

const indexes = new WeakMap();
const own = (o, k) => !!o && Object.prototype.hasOwnProperty.call(o, k);

/**
 * 整张内容表的配方，按东西查：
 *   made[id] 怎么做出它；uses[id] 能拿它做什么；tagUses[tag] 要“任意一条鱼”的那几条。
 * 一条配方：{ key, by: 'cook' | 'farm' | 手艺 id, grow, in: [{ id 或 tag, n }], out: { id, n } }，次序就是内容表的次序。
 */
export function recipeIndex(C) {
  if (indexes.has(C)) return indexes.get(C);
  const ix = { all: [], made: {}, uses: {}, tagUses: {} };
  const put = (box, k, r) => { const l = own(box, k) ? box[k] : (box[k] = []); if (!l.includes(r)) l.push(r); };
  const add = (r) => {
    if (!own(C.ITEMS, r.out.id)) return;   // 做出来的东西不在内容表里：不显示
    ix.all.push(r);
    put(ix.made, r.out.id, r);
    for (const q of r.in) {
      if (q.tag) { put(ix.tagUses, q.tag, r); for (const id of tagIds(C, q.tag)) put(ix.uses, id, r); }
      else put(ix.uses, q.id, r);
    }
  };
  for (const [id, it] of Object.entries(C.ITEMS)) if (it.cat === 'seed' && own(C.CROPS, it.crop)) add({ key: 'grow:' + it.crop, by: 'farm', grow: true, in: [{ id, n: 1 }], out: { id: it.crop, n: C.CROPS[it.crop].yield || 1 } });
  for (const [id, r] of Object.entries(C.RECIPES || {})) add({ key: 'cook:' + id, by: 'cook', id, in: r.in, out: { id, n: 1 } });
  for (const [id, r] of Object.entries(C.CRAFTS || {})) add({ key: 'craft:' + id, by: r.by, id, in: r.in, out: r.out });
  indexes.set(C, ix);
  return ix;
}
const tagIds = (C, tag) => (own(C.TAGS, tag) && C.TAGS[tag].ids) || [];
const of = (box, k) => (own(box, k) ? box[k] : []);

/** 这样东西有没有配方可看 */
export function hasRecipes(C, id) { const ix = recipeIndex(C); return of(ix.made, id).length + of(ix.uses, id).length > 0; }

/** 能不能拿它做成别的东西 */
export function usedIn(C, id) { return of(recipeIndex(C).uses, id).length > 0; }

/** 在哪儿做：名字、那张台子的图 */
function station(C, by) {
  if (by === 'cook') return { title: '灶台', icon: propIcon('stove', 1) };
  if (by === 'farm') return { title: '种在地里', icon: uiIcon('sprout', 1) };
  if (BENCH[by]) return { title: BENCH[by].title, icon: propIcon(BENCH[by].prop, 1) };
  return { title: (C.CRAFT_KINDS[by] || {}).name || '做东西', icon: uiIcon(craftInfo(by).icon, 1) };
}

/**
 * 一本翻得动的配方：open(id) 翻到一样，里头每个图标点了就翻到那一样，走过的排在最上面，一路能退回来。
 *   card(id, foot)     右边那张卡，由背包画（和平时看这样东西是同一张）
 *   tagCard(tag, foot) “任意一条鱼”没有自己的卡，也由背包画
 * 页的记号：道具就是道具 id，“任意一条鱼”是 'tag:fish'。
 */
export function recipeBook(game, { card, tagCard, turned }) {
  useCss('tn-r-css', new URL('./panels-recipes.css?v=9026032dcf9a', import.meta.url).href);
  let trail = [];

  const book = {
    get on() { return trail.length > 0; },
    open(id) { trail = [id]; turned(); },
    close() { const was = trail.length > 0; trail = []; if (was) turned(); },
    reset() { trail = []; },
    render,
  };

  function go(at) {
    if (at === trail[trail.length - 1] || (!at.startsWith('tag:') && !own(game.content.ITEMS, at))) return;
    sfx('click');
    const i = trail.indexOf(at);
    if (i >= 0) trail.length = i + 1; else trail.push(at);   // 翻回走过的那一页，后面的就收起来
    turned();
  }
  function back() { if (trail.length > 1) { trail.pop(); turned(); } else book.close(); }

  function render(body) {
    const C = game.content, ix = recipeIndex(C);
    const at = trail[trail.length - 1];
    const tag = at.startsWith('tag:') ? at.slice(4) : null;
    const left = h('div', { class: 'tn-r-page' }, crumbs());

    if (tag) {
      left.appendChild(section('哪一样都行', null, h('div', { class: 'tn-bag-grid' }, tagIds(C, tag).map((id) => slot(id, { key: 'any', n: have(id) || null, dim: !have(id) })))));
    } else {
      for (const r of of(ix.made, at)) { const st = station(C, r.by); left.appendChild(section(r.grow ? '怎么种' : '怎么做', st, making(r, at))); }
    }
    const uses = of(tag ? ix.tagUses : ix.uses, tag || at);
    for (const by of [...new Set(uses.map((r) => r.by))]) {
      const list = uses.filter((r) => r.by === by);
      left.appendChild(section(list[0].grow ? '能种出' : '能做成', station(C, by), h('div', { class: 'tn-r-list' }, list.map((r) => (r.grow ? making(r, at) : row(r, at))))));
    }

    const foot = { key: 'rcp:home', onClick: () => book.close() };
    body.appendChild(h('div', { class: 'tn-bag tn-r' }, left, tag ? tagCard(tag, foot) : card(at, foot)));
  }

  /* 走过的路：退一步 + 一排小格，点哪个回到哪个。太长就只留最后几个 */
  function crumbs() {
    const from = Math.max(0, trail.length - 6);
    return h('nav', { class: 'tn-r-trail', 'aria-label': '看过的配方' },
      iconButton({ icon: 'arrow_l', title: trail.length > 1 ? '退一步' : '回背包', small: true, kind: 'plain', class: 'tn-r-back', onClick: back }),
      from ? h('span', { class: 'tn-r-more' }, '…') : null,
      trail.slice(from).map((at, i) => [i ? h('span', { class: 'tn-r-step' }, uiIcon('arrow_r', 1)) : null, slot(at, { key: 'trail', on: at === trail[trail.length - 1] })]));
  }

  function section(title, st, inner) {
    return h('section', { class: 'tn-r-sec' }, h('h3', null, title, st ? h('span', { class: 'tn-r-st' }, st.icon, st.title) : null, h('span', { class: 'tn-divider' })), inner);
  }

  /* 大的一条：原料一格一格带名字，箭头，做出来的东西 */
  function making(r, here) {
    const cell = (s, name) => h('div', { class: 'tn-r-cell' }, s, h('span', null, name));
    return h('div', { class: 'tn-r-making' },
      r.in.map((q) => cell(need(r, q, here), nameOf(q))),
      h('span', { class: 'tn-r-arrow' }, uiIcon('arrow_r')),
      cell(product(r, here), itemName(r.out.id)));
  }

  /* 小的一条：做出来的东西 + 名字在左，原料在右 */
  function row(r, here) {
    const lock = locked(r), ready = !lock && r.in.every((q) => got(q) >= want(r, q));
    const tick = ready ? h('span', { class: 'tn-r-tick' }, uiIcon('check')) : null;
    if (tick) tooltip(tick, '材料够了，去' + station(game.content, r.by).title + '就能做');
    return h('div', { class: ['tn-r-row', ready && 'ready'], dataset: { recipe: r.key } },
      product(r, here), h('span', { class: 'tn-r-name' }, itemName(r.out.id), tick),
      h('div', { class: 'tn-r-ins' }, r.in.map((q) => need(r, q, here))));
  }

  function product(r, here) {
    const lock = locked(r);
    return slot(r.out.id, { key: r.key, on: r.out.id === here, n: r.out.n > 1 ? '×' + r.out.n : null, lock,
      tip: itemName(r.out.id) + (lock ? ' · 要精通' + (game.content.craftSkill ? game.content.craftSkill(r.by) : (game.content.CRAFT_KINDS[r.by] || {}).name) : '') });
  }
  /* 一样材料要几个：锻造升过级会省一点，跟工作台上写的一样 */
  function want(r, q) { return game.rules.needOf ? game.rules.needOf(game.state, r, q) : q.n; }
  function need(r, q, here) {
    const g = got(q), m = want(r, q), name = q.tag ? (game.content.TAGS[q.tag] || {}).name || '任意' : itemName(q.id);
    const on = q.tag ? here === 'tag:' + q.tag || tagIds(game.content, q.tag).includes(here) : q.id === here;
    return slot(pageOf(q), { key: r.key, on: on && r.grow, here: on, cls: r.grow ? null : g >= m ? 'ok' : 'no', n: r.grow ? null : Math.min(g, 999) + '/' + m,
      tip: r.grow ? name : name + ' · 要 ' + m + ' 个，有 ' + g + ' 个' });
  }

  /* 一格：点了翻到那一页 */
  function slot(at, o) {
    const C = game.content, tag = at.startsWith('tag:') ? at.slice(4) : null;
    const name = tag ? (C.TAGS[tag] || {}).name || '任意' : itemName(at);
    const b = h('button', { type: 'button', class: ['tn-slot', o.on && 'on', o.cls, o.dim && 'tn-r-dim', o.here && 'tn-r-here'], 'aria-label': (o.tip || name) + (tag || hasRecipes(C, at) ? '，看配方' : ''), dataset: { key: 'rcp:' + o.key + ':' + at, at } },
      tag ? uiIcon(tag === 'fish' ? 'fish' : 'help') : itemIcon(at),
      o.n ? h('span', { class: 'tn-n tn-num' }, String(o.n)) : null,
      o.lock ? h('span', { class: 'tn-v-slotlock' }, uiIcon('lock')) : null);
    tooltip(b, o.tip || name);
    b.addEventListener('click', () => go(at));
    return b;
  }

  // “河虾”这种标签本身就是一样东西，直接翻到它；“任意一条鱼”有自己的一页
  function pageOf(q) { return !q.tag ? q.id : own(game.content.ITEMS, q.tag) ? q.tag : 'tag:' + q.tag; }
  function nameOf(q) { return !q.tag ? itemName(q.id) : q.tag === 'fish' ? '任意鱼' : (game.content.TAGS[q.tag] || {}).name || '任意'; }
  function have(id) { const inv = (game.state && game.state.inv) || {}; return own(inv, id) ? inv[id] : 0; }
  function got(q) { return q.tag ? tagIds(game.content, q.tag).reduce((s, id) => s + have(id), 0) : have(q.id); }
  function locked(r) {
    const R = game.rules, s = game.state, C = game.content;
    if (r.grow) return !!R.canPlant && !R.canPlant(s, r.out.id);
    if (r.by === 'cook') return !!R.canCook(s, r.id).locked;
    return own(C.CRAFT_KINDS, r.by) && !R.masters(s, r.by, game.now());
  }
  return book;
}
