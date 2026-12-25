/* 交易行：买（按类别筛、一行一单）、卖（从背包挑一样，定数量和单价挂出去）、我的（自己的挂单 + 撤回、卖掉了的提示）。
   数据全走 game.backend.market.*，都是异步的：每一页都有“加载中 / 空 / 出错”三种样子。
   交易行不走 game.act，所以出错要自己 toast。
   完整版：卖的时候显示手续费（rules.marketFee，租着摊位免）；ui.open('market', { seller, sellerName }) 只看某个人的货；
   ui.open('market', { cat }) 直接停在某一类。 */
import { h, openPanel, itemIcon, uiIcon, button, stepper, tabs, coins, num, itemName, badge, divider, emptyState, loadingState, errorState, tooltip, sfx, currentPanel } from './core.js';
import { cssV2, lockTag } from './info.js';

const CATS = [
  { id: 'all', label: '全部', icon: 'ui:search' },
  { id: 'crop', label: '作物', icon: 'item:turnip' },
  { id: 'fish', label: '鱼', icon: 'item:crucian' },
  { id: 'forage', label: '采集', icon: 'item:berry' },
  { id: 'food', label: '食物', icon: 'item:bread' },
  { id: 'seed', label: '种子', icon: 'item:seed_turnip' },
  { id: 'gear', label: '工具', icon: 'item:kit2' },
  { id: 'cloth', label: '衣服', icon: 'item:shirt_4', also: ['material'] },   // 布和线也算在“衣服”这一类里
  { id: 'furniture', label: '家具', icon: 'item:f_chair' },
];
/** 某样东西属不属于某个类别（'all' 全算） */
function inCat(items, itemId, catId) {
  if (catId === 'all') return true;
  const it = items[itemId];
  if (!it) return false;
  const c = CATS.find((x) => x.id === catId);
  return it.cat === catId || !!(c && c.also && c.also.includes(it.cat));
}
const MAX_PAGES = 6;          // 一次最多翻 6 页（120 单），再多就点“再看看”
const MAX_LISTINGS = 10;      // 和后端一致：最多同时挂 10 单
const PRICE_MAX = 999999;

function useCss() {
  if (document.getElementById('tn-b-css')) return;
  document.head.appendChild(h('link', { id: 'tn-b-css', rel: 'stylesheet', href: new URL('./panels-b.css?v=bd34a578ca6a', import.meta.url).href }));
}
const errMsg = (r, fallback) => (r && r.error ? (typeof r.error === 'string' ? r.error : r.error.msg) : '') || fallback;
const icon = (s) => (s.startsWith('item:') ? itemIcon(s.slice(5)) : uiIcon(s.slice(3)));

export default function register(ui, game) {
  useCss(); cssV2();
  const M = () => game.backend.market;
  const C = () => game.content;

  // 面板关掉再开，停在上次的标签页
  const st = {
    tab: 'buy', cat: 'all', item: null,
    buy: { status: 'idle', rows: [], more: false, page: 0, err: '' },
    mine: { status: 'idle', rows: [], err: '' },
    qty: new Map(),            // 买：每单想买几个
    sell: { item: null, n: 1, price: 0, low: null, lowFor: null },
    busy: false,
    seller: null,              // { uid, name }：只看这个人的货
    stall: undefined,          // 我租着的摊位（undefined = 还没问；null = 没租）
    sold: [],                  // 这次上线以来卖掉的（我的页顶上提示）
  };
  let gen = 0;                 // 防止旧请求回来覆盖新结果
  let offState = null, pending = false;
  const typing = () => { const a = document.activeElement; return !!(a && a.tagName === 'INPUT' && a.closest('.tn-p-market')); };

  // 挂单被别的玩家买走（买家都是真人，没人会自动来买）：不管面板开没开都提示一句
  game.on('events', (evs) => {
    for (const e of evs || []) {
      if (e.type !== 'market_sold') continue;
      st.sold.unshift(e);
      st.sold.length = Math.min(st.sold.length, 4);
      ui.toast((e.buyer ? e.buyer + '买走了 ' : '卖掉了 ') + e.n + ' 个' + itemName(e.item) + '，+' + num(e.coins) + ' 铜板' + (e.fee ? '（手续费 ' + num(e.fee) + '）' : ''), 'good');
      if (st.mine.status === 'ok') loadMine();
    }
  });

  ui.registerPanel('market', (params) => {
    if (params && params.tab) st.tab = params.tab;
    if (params && params.item) { st.tab = 'sell'; st.sell.item = params.item; }
    if (params && params.cat && CATS.some((c) => c.id === params.cat)) { st.cat = params.cat; st.item = null; }
    st.seller = params && params.seller ? { uid: params.seller, name: params.sellerName || '' } : null;
    if (st.seller) { st.tab = 'buy'; st.cat = 'all'; st.item = null; }
    st.buy.status = 'idle'; st.mine.status = 'idle'; st.stall = undefined;
    // 不开 live：“卖”页有输入框，状态一变整块重画会打断打字。自己听 state，正在打字就等失焦再画
    const p = openPanel({ name: 'market', title: '交易行', icon: 'market', width: 300, cls: 'tn-b-market', render, onClose: () => { if (offState) offState(); offState = null; } });
    if (offState) offState();
    offState = game.on('state', () => {
      if (typing()) { pending = true; return; }
      rerender();
    });
    load();
    loadStall();
    return p;
  });
  // 租着摊位就免手续费：开面板时问一次
  async function loadStall() {
    try { const rows = (await game.backend.stalls.list()) || []; st.stall = rows.find((r) => r.mine && r.uid) || null; }
    catch (e) { st.stall = null; }
    if (st.tab === 'sell') rerender();
  }

  function rerender() { const p = currentPanel(); if (p && p.name === 'market') { pending = false; p.rerender(); } }
  function load() { if (st.tab === 'buy') loadBuy(); else loadMine(); }

  // ------------------------------------------------------------------ 数据
  async function loadBuy(append) {
    const my = ++gen;
    const b = st.buy;
    if (!append) { b.status = 'loading'; b.rows = []; b.page = 0; }
    else b.loadingMore = true;
    rerender();
    try {
      let page = append ? b.page + 1 : 0, more = true, pages = 0;
      const got = append ? b.rows.slice() : [];
      while (more && pages < (append ? 1 : MAX_PAGES)) {
        const r = await M().search(st.seller ? { seller: st.seller.uid, page } : { page });
        if (my !== gen) return;
        got.push(...(r.rows || []));
        more = !!r.more; b.page = page; page++; pages++;
      }
      b.rows = got; b.more = more; b.status = 'ok';
    } catch (e) {
      if (my !== gen) return;
      b.status = 'err'; b.err = (e && e.message) || '';
    }
    b.loadingMore = false;
    rerender();
  }
  async function loadMine() {
    const m = st.mine;
    if (m.status !== 'ok') { m.status = 'loading'; rerender(); }
    try { m.rows = (await M().mine()) || []; m.status = 'ok'; }
    catch (e) { m.status = 'err'; m.err = (e && e.message) || ''; }
    rerender();
  }
  async function lowestFor(item) {
    const s = st.sell;
    if (s.lowFor === item) return;
    s.lowFor = item; s.low = undefined;
    try {
      const r = await M().search({ item });
      const rows = (r.rows || []).filter((x) => !x.mine);
      s.low = rows.length ? Math.min(...rows.map((x) => x.price)) : null;
    } catch (e) { s.low = null; }
    if (st.tab === 'sell' && s.item === item) rerender();
  }

  // ------------------------------------------------------------------ 画
  function render(body) {
    const t = tabs({
      items: [{ id: 'buy', label: '买', icon: 'search' }, { id: 'sell', label: '卖', icon: 'coin' }, { id: 'mine', label: '我的', icon: 'user' }],
      value: st.tab,
      onChange: (id) => { st.tab = id; if (id === 'buy' && st.buy.status !== 'ok') loadBuy(); if (id === 'mine') loadMine(); rerender(); },
    });
    const mineN = st.mine.status === 'ok' ? st.mine.rows.length : null;
    if (mineN) t.lastElementChild.appendChild(h('span', { class: 'tn-b-tabn tn-num' }, String(mineN)));
    const box = h('div', { class: 'tn-b-tabbox' });
    body.append(t, box);
    if (st.tab === 'buy') renderBuy(box);
    else if (st.tab === 'sell') renderSell(box);
    else renderMine(box);
  }

  // ---------------- 买
  function renderBuy(box) {
    const b = st.buy, items = C().ITEMS;
    // 类别：图标小按钮
    const chips = h('div', { class: 'tn-b-chips', role: 'radiogroup', 'aria-label': '类别' });
    for (const c of CATS) {
      const on = st.cat === c.id;
      const n = b.status === 'ok' ? b.rows.filter((r) => inCat(items, r.item, c.id)).length : null;
      const chip = h('button', { type: 'button', class: ['tn-b-chip', on && 'on'], role: 'radio', 'aria-checked': on ? 'true' : 'false', dataset: { key: 'cat:' + c.id } }, icon(c.icon), h('span', { class: 'tn-b-chipt' }, c.label));
      if (n === 0 && c.id !== 'all') chip.classList.add('none');
      chip.addEventListener('click', () => { if (on) return; sfx('tab'); st.cat = c.id; st.item = null; rerender(); });
      chips.appendChild(chip);
    }
    box.appendChild(chips);
    // 只看某个人的货：顶上一条，点叉回到全部
    if (st.seller) {
      const name = st.seller.name || (b.rows[0] && b.rows[0].sellerName) || '这个人';
      const x = h('button', { type: 'button', class: 'tn-v-sellerx', 'aria-label': '看全部的货' }, uiIcon('close'));
      x.addEventListener('click', () => { sfx('tab'); st.seller = null; loadBuy(); });
      box.appendChild(h('div', { class: 'tn-v-sellerbar' }, uiIcon('stall'), h('span', null, '只看 ', h('b', null, name), ' 的货'), h('span', { class: 'tn-gap' }), x));
    }

    if (b.status === 'loading' || b.status === 'idle') { box.appendChild(loadingState('正在翻账本…')); return; }
    if (b.status === 'err') { box.appendChild(errorState('没连上交易行，等会儿再试', () => loadBuy())); return; }

    let rows = b.rows.filter((r) => inCat(items, r.item, st.cat));
    // 这一类里有哪些东西：再给一排物品小图标，点一下只看这一样
    const kinds = [...new Set(rows.map((r) => r.item))];
    const order = Object.keys(items);
    kinds.sort((a, z) => order.indexOf(a) - order.indexOf(z));
    if (st.cat !== 'all' && kinds.length > 1) {
      const strip = h('div', { class: 'tn-b-kinds' });
      for (const id of kinds) {
        const on = st.item === id;
        const k = h('button', { type: 'button', class: ['tn-slot', 'tn-b-kind', on && 'on'], 'aria-pressed': on ? 'true' : 'false', 'aria-label': itemName(id), dataset: { key: 'kind:' + id } }, itemIcon(id));
        tooltip(k, itemName(id));
        k.addEventListener('click', () => { sfx('click'); st.item = on ? null : id; rerender(); });
        strip.appendChild(k);
      }
      box.appendChild(strip);
    }
    if (st.item) rows = rows.filter((r) => r.item === st.item);
    // 同一样东西放在一起，便宜的在前
    rows = rows.slice().sort((a, z) => order.indexOf(a.item) - order.indexOf(z.item) || a.price - z.price || (a.mine ? 1 : 0) - (z.mine ? 1 : 0));

    if (!rows.length) {
      box.appendChild(emptyState(st.seller ? '这个人现在没挂东西' : st.cat === 'all' ? '今天还没人挂东西。你来当第一个？' : '这一类今天没人卖，过会儿再来看看', 'search'));
      if (st.cat === 'all' && !st.seller) box.appendChild(h('div', { class: 'tn-b-center' }, button({ label: '我去挂一单', kind: 'plain', small: true, onClick: () => { st.tab = 'sell'; rerender(); } })));
    } else {
      const list = h('div', { class: 'tn-b-list' });
      for (const r of rows) list.appendChild(buyRow(r));
      box.appendChild(list);
    }
    if (b.more) {
      box.appendChild(h('div', { class: 'tn-b-center' }, b.loadingMore ? loadingState('再翻一页…')
        : button({ label: '再看看', kind: 'plain', small: true, onClick: () => loadBuy(true) })));
    }
  }

  function buyRow(r) {
    const s = game.state;
    const afford = Math.floor(s.coins / r.price);
    const max = Math.max(1, Math.min(r.qty, afford, 99));
    const n = Math.min(st.qty.get(r.id) || 1, max);
    const btn = button({ label: '', sound: 'buy' });
    const step = r.mine ? null : stepper({ min: 1, max, value: n, onChange: (v) => { st.qty.set(r.id, v); label(v); } });
    function label(v) {
      btn.textContent = '';
      if (r.mine) { btn.disabled = true; btn.append(h('span', { class: 'tn-btn-t' }, '自己的')); return; }
      if (afford < 1) { btn.disabled = true; btn.append(h('span', { class: 'tn-btn-t' }, '还差 ' + num(r.price - s.coins))); return; }
      btn.disabled = st.busy;
      btn.append(h('span', { class: 'tn-btn-t' }, '买 ·'), coins(r.price * v));
    }
    label(n);
    if (step && afford < 1) step.classList.add('tn-b-hide');
    btn.addEventListener('click', async () => {
      if (btn.disabled || st.busy) return;
      const k = step ? step.value : 1;
      st.busy = true; btn.disabled = true;
      let res;
      try { res = await M().buy(r.id, k); } catch (e) { res = { ok: false, error: { msg: '没连上，等会儿再试' } }; }
      st.busy = false;
      if (res && res.ok) {
        sfx('buy');
        ui.toast('买到了 ' + itemName(r.item) + ' ×' + k, 'good');
        st.qty.delete(r.id);
        r.qty -= k;
        if (r.qty <= 0) st.buy.rows = st.buy.rows.filter((x) => x !== r);
      } else {
        ui.toast(errMsg(res, '没买成'), 'bad');
        loadBuy();
      }
      rerender();
    });
    const it = C().ITEMS[r.item] || {};
    return h('div', { class: ['tn-card', 'tn-b-row', r.mine && 'mine'], dataset: { key: 'row:' + r.id } },
      h('div', { class: 'tn-inset' }, itemIcon(r.item), h('span', { class: 'tn-b-qty tn-num' }, '×' + r.qty)),
      h('div', { class: 'tn-col tn-b-mwho' },
        h('div', { class: 'tn-row' }, h('span', { class: 'tn-name' }, itemName(r.item)), r.mine ? badge('我的') : null),
        h('span', { class: 'tn-muted tn-small tn-b-seller' }, uiIcon('user'), r.mine ? '我挂的' : (r.sellerName || '别的玩家')),
        // 种子买回去也得会种：没精通种地的种子标出来
        it.cat === 'seed' ? lockTag(game, r.item) : null,
      ),
      h('div', { class: 'tn-b-price' }, coins(r.price), h('span', { class: 'tn-muted tn-small' }, priceNote(r.price, it.value))),
      h('div', { class: 'tn-b-act' }, step, btn),
    );
  }
  // 和“合理价”比一比：便宜 / 贵（多用一个字少用一句话）
  function priceNote(p, v) {
    if (!v) return '一个';
    const k = p / v;
    return k <= 0.95 ? '一个 · 划算' : k >= 1.25 ? '一个 · 偏贵' : '一个';
  }

  // ---------------- 卖
  function renderSell(box) {
    const s = game.state, items = C().ITEMS, inv = s.inv || {};
    const order = ['crop', 'fish', 'forage', 'food', 'gear', 'cloth', 'furniture', 'material', 'junk', 'seed'];
    const keys = Object.keys(items);
    const ids = Object.keys(inv).filter((id) => inv[id] > 0 && items[id] && items[id].cat !== 'tool')
      .sort((a, z) => order.indexOf(items[a].cat) - order.indexOf(items[z].cat) || keys.indexOf(a) - keys.indexOf(z));
    if (!ids.length) { box.appendChild(emptyState('背包里还没有能卖的东西。先去地里或者野外转转吧。', 'bag')); return; }
    const sv = st.sell;
    if (!sv.item || !inv[sv.item]) { sv.item = ids[0]; sv.n = 1; sv.price = 0; }
    const id = sv.item, it = items[id], have = inv[id];
    const suggest = Math.max(1, it.value || it.sell * 2 || 1);
    if (!sv.price || sv.priceFor !== id) { sv.price = suggest; sv.priceFor = id; sv.n = Math.min(Math.max(1, sv.n), have); }
    sv.n = Math.min(sv.n, have);
    lowestFor(id);

    const wrap = h('div', { class: 'tn-b-sell' });
    // 左边：背包里能卖的
    const grid = h('div', { class: 'tn-b-pick' });
    for (const k of ids) {
      const on = k === id;
      const b = h('button', { type: 'button', class: ['tn-slot', on && 'on'], 'aria-pressed': on ? 'true' : 'false', 'aria-label': itemName(k) + ' ×' + inv[k], dataset: { key: 'pick:' + k } }, itemIcon(k), h('span', { class: 'tn-n tn-num' }, String(inv[k])));
      tooltip(b, itemName(k));
      b.addEventListener('click', () => { if (on) return; sfx('click'); sv.item = k; sv.n = 1; rerender(); });
      grid.appendChild(b);
    }
    // 右边：挂单表
    const used = st.mine.status === 'ok' ? st.mine.rows.length : null;
    const full = used !== null && used >= MAX_LISTINGS;
    const total = h('b', { class: 'tn-b-total' });
    const go = button({ label: '挂出去', sound: 'coin', onClick: () => list() });
    const qty = stepper({ min: 1, max: have, value: sv.n, all: true, onChange: (v) => { sv.n = v; draw(); } });
    const price = priceField(sv.price, Math.max(1, Math.round(suggest * 0.05)), (v) => { sv.price = v; draw(); });
    function draw() {
      const gross = sv.n * sv.price;
      const fee = game.rules.marketFee ? game.rules.marketFee(gross, !!st.stall) : 0;
      total.textContent = ''; total.appendChild(coins(gross - fee));
      feeEl.textContent = '';
      if (st.stall === undefined) feeEl.appendChild(h('i', { class: 'tn-dots tn-b-dots' }, h('i'), h('i'), h('i')));
      else if (st.stall) feeEl.appendChild(h('b', { class: 'tn-good' }, '租着摊位 · 免'));
      else feeEl.append(h('span', { class: 'tn-muted' }, '5% ·'), coins(fee));
      const vs = sv.price / suggest;
      note.className = 'tn-small tn-b-pnote ' + (vs <= 0.5 ? 'tn-bad' : 'tn-muted');
      // 买家都是别的玩家：这里只说价钱高低，卖不卖得掉由他们定
      note.textContent = vs >= 1.25 ? '有点贵，要等有人愿意出这个价' : vs <= it.sell / suggest + 0.001 ? '比收购站还便宜？亏啦' : vs <= 0.85 ? '便宜，别的玩家看到容易出手' : '价钱公道';
      go.setDisabled(full || st.busy, full ? '已经挂满 10 单了' : st.busy ? '正在挂…' : undefined);
    }
    const note = h('span');
    const feeEl = h('span', { class: 'tn-row tn-v-fee' });
    const low = sv.low;
    const form = h('div', { class: 'tn-card tn-b-form' },
      h('div', { class: 'tn-row tn-b-formhead' },
        h('div', { class: 'tn-inset' }, itemIcon(id)),
        h('div', { class: 'tn-col' }, h('span', { class: 'tn-name' }, itemName(id)), h('span', { class: 'tn-muted tn-small' }, '背包里有 ' + have + ' 个'))),
      h('div', { class: 'tn-b-tips' },
        h('div', { class: 'tn-kv' }, '收购站只给', coins(it.sell)),
        h('div', { class: 'tn-kv' }, '建议价', h('span', { class: 'tn-row tn-b-sugg' }, coins(suggest), button({ label: '用这个', kind: 'plain', small: true, class: 'tn-b-mini', onClick: () => { price.set(suggest); sv.price = suggest; draw(); } }))),
        h('div', { class: 'tn-kv' }, '交易行最低', low === undefined ? h('i', { class: 'tn-dots tn-b-dots' }, h('i'), h('i'), h('i')) : low === null ? h('b', { class: 'tn-muted' }, '没人卖') : coins(low)),
      ),
      h('div', { class: 'tn-b-field' }, h('span', { class: 'tn-b-lab' }, '数量'), qty),
      h('div', { class: 'tn-b-field' }, h('span', { class: 'tn-b-lab' }, '单价'), price),
      note,
      h('div', { class: 'tn-kv tn-v-feerow' }, h('span', { class: 'tn-row tn-v-feelab' }, uiIcon('fee'), '手续费'), feeEl),
      h('div', { class: 'tn-b-sum' }, h('span', { class: 'tn-muted' }, '全卖掉到手'), total),
      go,
      used !== null ? h('span', { class: 'tn-muted tn-small tn-b-center' }, '已挂 ' + used + ' / ' + MAX_LISTINGS + ' 单') : null,
    );
    wrap.append(h('div', { class: 'tn-b-pickcol' }, h('div', { class: 'tn-shop-sub tn-b-picksub' }, '从背包里挑一样', divider()), grid), form);
    box.appendChild(wrap);
    if (st.mine.status === 'idle') loadMine();
    draw();

    async function list() {
      if (st.busy) return;
      const n = Math.min(sv.n, (game.state.inv || {})[id] || 0), p = sv.price;
      if (n < 1 || !(p >= 1)) return;
      st.busy = true; draw();
      let res;
      try { res = await M().list(id, n, p); } catch (e) { res = { ok: false, error: { msg: '没连上，等会儿再试' } }; }
      st.busy = false;
      if (res && res.ok) {
        ui.toast('挂上去了：' + itemName(id) + ' ×' + n + '，一个 ' + num(p), 'good');
        sv.n = 1; st.tab = 'mine'; st.buy.status = 'idle';
        loadMine();
      } else { ui.toast(errMsg(res, '没挂上'), 'bad'); rerender(); }
    }
  }

  /* 单价：[-] 输入框 [+]。标多少由玩家定：直接打数字，1 到 999999 都行。
     加减一次至少走“建议价的 5%”，标得高了步子也跟着变大（1200 走 100，3000 走 500，6 万走 1 万），不然想标高价得点几百下 */
  const stride = (v, base) => { const p = Math.pow(10, Math.max(0, Math.floor(Math.log10(Math.max(1, v))) - 1)), big = v >= p * 50 ? p * 10 : v >= p * 20 ? p * 5 : p; return Math.max(base, big); };
  function priceField(value, step, onChange) {
    let v = value;
    const input = h('input', { class: 'tn-b-input tn-num', type: 'text', inputmode: 'numeric', 'aria-label': '单价', value: String(v), maxlength: 9, dataset: { key: 'price' } });
    const minus = h('button', { type: 'button', class: 'tn-step-b', 'aria-label': '便宜一点' }, uiIcon('minus'));
    const plus = h('button', { type: 'button', class: 'tn-step-b', 'aria-label': '贵一点' }, uiIcon('plus'));
    const el = h('span', { class: 'tn-step tn-b-pricef' }, minus, h('span', { class: 'tn-b-inwrap' }, uiIcon('coin'), input), plus);
    const set = (nv, quiet) => { v = Math.max(1, Math.min(PRICE_MAX, Math.round(nv) || 1)); input.value = String(v); minus.disabled = v <= 1; plus.disabled = v >= PRICE_MAX; if (!quiet) onChange(v); };
    minus.addEventListener('click', () => { sfx('click'); const d = stride(v - 1, step); set(d > step ? (Math.ceil(v / d) - 1) * d : v - step); });
    plus.addEventListener('click', () => { sfx('click'); const d = stride(v, step); set(d > step ? (Math.floor(v / d) + 1) * d : v + step); });
    input.addEventListener('input', () => { let d = input.value.normalize('NFKC').replace(/\D/g, ''); if (Number(d) > PRICE_MAX) d = String(PRICE_MAX); if (d !== input.value) input.value = d; if (d) { v = Math.max(1, Number(d)); minus.disabled = v <= 1; plus.disabled = v >= PRICE_MAX; onChange(v); } });
    input.addEventListener('blur', () => { set(Number(input.value) || 1); if (pending) { pending = false; setTimeout(rerender, 0); } });
    input.addEventListener('keydown', (e) => { if (e.key === 'Enter') { input.blur(); } e.stopPropagation(); });
    input.addEventListener('focus', () => input.select());
    set(v, true);
    el.set = (nv) => set(nv, true);
    return el;
  }

  // ---------------- 我的
  function renderMine(box) {
    const m = st.mine;
    for (const e of st.sold) {
      box.appendChild(h('div', { class: 'tn-b-sold' }, uiIcon('check'), h('span', null, (e.buyer || '有人') + '买走了 ' + e.n + ' 个' + itemName(e.item)), h('span', { class: 'tn-gap' }), h('b', { class: 'tn-good tn-num' }, '+' + num(e.coins))));
    }
    if (m.status === 'loading' || m.status === 'idle') { box.appendChild(loadingState('正在找你的挂单…')); return; }
    if (m.status === 'err') { box.appendChild(errorState('没连上交易行，等会儿再试', () => loadMine())); return; }
    if (!m.rows.length) {
      box.appendChild(emptyState('还没挂东西。挂出去的货，别的玩家买走以后，钱自动进口袋。', 'market'));
      box.appendChild(h('div', { class: 'tn-b-center' }, button({ label: '去挂一单', kind: 'plain', small: true, onClick: () => { st.tab = 'sell'; rerender(); } })));
      return;
    }
    box.appendChild(h('p', { class: 'tn-hint-line' }, uiIcon('clock'), '挂着 ' + m.rows.length + ' / ' + MAX_LISTINGS + ' 单。有玩家买走，钱就自动进口袋。'));
    const list = h('div', { class: 'tn-b-list' });
    for (const r of m.rows) {
      const back = button({ label: '撤回', kind: 'plain', small: true, onClick: async () => {
        if (st.busy) return;
        st.busy = true; back.setDisabled(true, '撤回中…');
        let res;
        try { res = await M().cancel(r.id); } catch (e) { res = { ok: false, error: { msg: '没连上，等会儿再试' } }; }
        st.busy = false;
        if (res && res.ok) { ui.toast(itemName(r.item) + ' ×' + r.qty + ' 回到背包了', 'info'); st.buy.status = 'idle'; }
        else ui.toast(errMsg(res, '没撤回来'), 'bad');
        loadMine();
      } });
      list.appendChild(h('div', { class: 'tn-card tn-b-row tn-b-minerow', dataset: { key: 'mine:' + r.id } },
        h('div', { class: 'tn-inset' }, itemIcon(r.item), h('span', { class: 'tn-b-qty tn-num' }, '×' + r.qty)),
        h('div', { class: 'tn-col tn-b-mwho' }, h('span', { class: 'tn-name' }, itemName(r.item)), h('span', { class: 'tn-muted tn-small tn-row' }, '一个', coins(r.price))),
        h('div', { class: 'tn-b-price' }, h('span', { class: 'tn-muted tn-small' }, '全卖掉'), coins(r.price * r.qty)),
        h('div', { class: 'tn-b-act' }, back),
      ));
    }
    box.appendChild(list);
  }
}
