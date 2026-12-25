/* 种子铺（像 CatNest 的 Fish Shop：每种当季种子一张卡；还卖两种好蛋）和收购站（一行一样东西，选好数量一起卖）。
   完整版：没精通种地时，萝卜土豆小麦以外的当季种子上锁（rules.canPlant），排在后面写“要精通种地”。 */
import { h, openPanel, itemIcon, uiIcon, button, stepper, coins, num, itemName, durationText, emptyState, badge, divider, SEASON_ZH, sfx, tooltip } from './core.js';
import { cssV2, trialLine } from './info.js';
import { petCss, petIcon } from './pet.js';

export default function register(ui, game) {
  registerSeedShop(ui, game);
  registerStation(ui, game);
}

// ===================================================================== 种子铺
function registerSeedShop(ui, game) {
  cssV2(); petCss();
  const qty = new Map();
  ui.registerPanel('seedshop', () => {
    qty.clear();
    return openPanel({ name: 'seedshop', title: '种子铺', icon: 'sprout', width: 250, live: true, render });
  });

  function render(body) {
    const C = game.content, s = game.state, now = game.now();
    const season = game.rules.time.season(now);
    const all = Object.keys(C.CROPS);
    const inSeason = all.filter((id) => game.rules.plantable('seed_' + id, now, game.state));
    const canPlant = (id) => !game.rules.canPlant || game.rules.canPlant(s, id);
    const on = inSeason.filter(canPlant);
    const locked = inSeason.filter((id) => !canPlant(id));
    const off = all.filter((id) => !inSeason.includes(id));

    const tl = trialLine(game, '今天什么种子都能种。买了没种下的，过了今天要精通种地才能种。');
    if (tl) body.appendChild(tl);
    body.appendChild(h('p', { class: 'tn-hint-line' }, uiIcon(season), '现在是' + SEASON_ZH[season] + '天，只卖这一季能种的种子。'));
    const grid = h('div', { class: 'tn-grid2' });
    for (const id of on) grid.appendChild(card(id));
    body.appendChild(grid);

    /* 好蛋：放进家里的窝，暖够了就破壳 */
    const eggs = Object.keys(C.EGGS || {}).filter((k) => C.EGGS[k].coins);
    if (eggs.length) {
      body.appendChild(h('div', { class: 'tn-shop-sub' }, petIcon('item_egg_star', 16, { half: true }), '放进家里的窝里孵', divider()));
      const eg = h('div', { class: 'tn-pt-eggs' });
      for (const k of eggs) eg.appendChild(eggCard(k));
      body.appendChild(eg);
    }

    if (locked.length) {
      body.appendChild(h('div', { class: 'tn-shop-sub' }, uiIcon('lock'), '要精通种地', divider()));
      body.appendChild(h('div', { class: 'tn-v-lockline' }, uiIcon('craft_farm'), h('span', null, '这几样要精通种地才能种。'),
        h('span', { class: 'tn-gap' }), button({ label: '去学手艺', small: true, kind: 'plain', onClick: () => ui.open('crafts') })));
      const lg = h('div', { class: 'tn-grid2' });
      for (const id of locked) lg.appendChild(card(id, true));
      body.appendChild(lg);
    }

    if (off.length) {
      body.appendChild(h('div', { class: 'tn-shop-sub' }, '别的季节', divider()));
      const og = h('div', { class: 'tn-offgrid' });
      for (const id of off) {
        const c = C.CROPS[id];
        og.appendChild(h('div', { class: 'tn-offcard' }, itemIcon('seed_' + id), h('div', { class: 'tn-col' },
          h('b', null, c.name), h('span', { class: 'tn-muted tn-small' }, c.seasons.map((x) => SEASON_ZH[x]).join('、') + '天才卖'))));
      }
      body.appendChild(og);
    }
  }

  /* 一颗蛋：大图、里头可能是谁（小脸）、价钱 */
  function eggCard(kind) {
    const C = game.content, s = game.state, E = C.EGGS[kind], v = game.rules.petView(s, game.now()), full = !!v.egg && v.next.length >= C.PET.queue;
    const btn = button({ label: '', kind: 'primary', sound: 'buy' });
    btn.textContent = ''; btn.dataset.key = 'egg:' + kind;
    if (full) { btn.disabled = true; btn.append(h('span', { class: 'tn-btn-t' }, '窝边放满了')); }
    else if (s.coins < E.coins) { btn.disabled = true; btn.append(h('span', { class: 'tn-btn-t' }, '还差 ' + num(E.coins - s.coins))); }
    else btn.append(h('span', { class: 'tn-btn-t' }, '买 ·'), coins(E.coins));
    btn.addEventListener('click', async () => {
      if (btn.disabled) return; btn.disabled = true;
      const r = await game.act({ type: 'egg_buy', kind });
      if (r.ok) ui.toast(v.egg ? E.name + '排在窝边了' : E.name + '放进窝里了', 'good'); else btn.disabled = false;
    });
    const can = h('div', { class: 'tn-pt-can', role: 'img', 'aria-label': '可能孵出' + Object.keys(E.w).map((id) => C.PETS[id].name).join('、') });
    for (const id of Object.keys(E.w)) can.appendChild(petIcon('item_pet_' + id + '_0', 16, { half: true }));
    return h('div', { class: 'tn-card tn-pt-eggcard' }, h('div', { class: 'tn-inset tn-pt-pic' }, petIcon('show_' + kind + '_0', 38)), h('div', { class: 'tn-col' }, h('span', { class: 'tn-name' }, E.name), can), btn);
  }

  function card(id, locked) {
    const C = game.content, s = game.state, c = C.CROPS[id], seed = 'seed_' + id, price = C.ITEMS[seed].buy;
    const have = s.inv[seed] || 0;
    const afford = Math.floor(s.coins / price);
    const max = Math.max(1, Math.min(99, afford));
    if (!qty.has(id)) qty.set(id, 1);
    const n = Math.min(qty.get(id), max);
    const btn = button({ label: '', kind: 'primary', sound: 'buy' });
    const st = stepper({ min: 1, max, value: n, onChange: (v) => { qty.set(id, v); label(v); } });
    function label(v) {
      btn.textContent = '';
      if (locked) { btn.disabled = true; btn.append(uiIcon('lock'), h('span', { class: 'tn-btn-t' }, '要精通种地')); return; }
      if (afford < 1) { btn.disabled = true; btn.append(h('span', { class: 'tn-btn-t' }, '还差 ' + num(price - s.coins))); return; }
      btn.disabled = false;
      btn.append(h('span', { class: 'tn-btn-t' }, '买 ·'), coins(price * v));
    }
    label(n);
    btn.addEventListener('click', async () => {
      if (btn.disabled) return;
      const k = st.value;
      btn.disabled = true;
      const r = await game.act({ type: 'shop_buy', item: seed, n: k });
      if (r.ok) { ui.toast('买了 ' + k + ' 包' + c.name + '种子', 'good'); qty.set(id, 1); }
      else btn.disabled = false;
    });
    const lines = [
      '浇着水 ' + durationText(c.growMs) + '熟 · 一次收 ' + c.yield + ' 个',
      c.regrow ? '收完还会再长，能收好几茬' : '收购站 ' + C.ITEMS[id].sell + ' 铜板一个',
    ];
    return h('div', { class: ['tn-card', 'tn-shopcard', locked && 'off tn-v-locked-card'], dataset: { key: 'seed:' + id } },
      h('div', { class: 'tn-inset' }, itemIcon(seed), locked ? h('span', { class: 'tn-v-cardlock' }, uiIcon('lock')) : null),
      h('div', { class: 'tn-info' },
        h('div', { class: 'tn-row' }, h('span', { class: 'tn-name' }, c.name), have ? badge('有 ' + have) : null),
        h('div', { class: 'tn-desc' }, lines[0], h('br'), lines[1]),
      ),
      h('div', { class: 'tn-buy' }, locked ? null : st, btn),
    );
  }
}

// ===================================================================== 收购站
function registerStation(ui, game) {
  const qty = new Map();
  let selling = false;
  ui.registerPanel('station', () => {
    qty.clear();
    return openPanel({ name: 'station', title: '收购站', icon: 'coin', width: 250, live: true, render });
  });

  // 能卖的东西：作物、鱼、采集、杂物在前，食物、种子在后（种子、食物默认不卖）
  const CAT_ORDER = ['crop', 'fish', 'forage', 'junk', 'food', 'material', 'gear', 'cloth', 'furniture', 'seed'];
  const BULK = ['crop', 'fish']; // “作物和鱼全选”只选这两类：木头石头矿石要留着做东西，别一键卖掉
  const bulk = (id) => { const C = game.content; return BULK.includes(C.ITEMS[id].cat) && (C.FISH_KIND[id] || {}).grade !== 2; }; // 巨型鱼难得，要卖自己点

  function render(body) {
    const C = game.content, s = game.state, inv = s.inv || {};
    const ids = Object.keys(inv).filter((id) => inv[id] > 0 && C.ITEMS[id] && C.ITEMS[id].sell > 0);
    const keys = Object.keys(C.ITEMS);
    ids.sort((a, b) => CAT_ORDER.indexOf(C.ITEMS[a].cat) - CAT_ORDER.indexOf(C.ITEMS[b].cat) || keys.indexOf(a) - keys.indexOf(b));

    body.appendChild(h('p', { class: 'tn-hint-line' }, uiIcon('market'), '这里什么都收，但价钱低，同一样卖多了还会掉价，明天恢复。想卖贵点去交易行。'));
    if (!ids.length) { body.appendChild(emptyState('背包里没有能卖的东西。去地里或者野外转转吧。', 'bag')); return; }

    const total = h('b', { class: 'tn-total' });
    const sellB = button({ label: '卖掉', kind: 'primary', sound: 'coin', onClick: () => sell() });
    const anyBulk = ids.some(bulk);
    const allB = !anyBulk ? null : button({ label: '作物和鱼全选', kind: 'plain', small: true, onClick: () => {
      for (const id of ids) if (bulk(id)) qty.set(id, inv[id]);
      const p = ui.core.currentPanel(); if (p) p.rerender();
    } });
    const rows = h('div', { class: 'tn-sellrows' });
    const subs = new Map();
    for (const id of ids) {
      const now1 = game.rules.stationQuote(s, id, 1, game.now()), low = now1.unit < now1.base;   // 今天这样东西卖多了，价钱掉下来了
      const v = Math.min(qty.get(id) || 0, inv[id]);
      qty.set(id, v);
      const sub = h('b', { class: 'tn-sub tn-num' });
      subs.set(id, sub);
      const row = h('div', { class: ['tn-card', 'tn-sellrow', v > 0 && 'on'], dataset: { key: 'sell:' + id } },
        h('div', { class: 'tn-inset' }, itemIcon(id)),
        h('div', { class: 'tn-col' }, h('span', { class: 'tn-name' }, itemName(id)),
          h('span', { class: 'tn-muted tn-small tn-row' }, '有 ' + inv[id] + ' · 一个', coins(now1.unit), low ? tooltip(uiIcon('lux:down'), '今天卖多了，明天恢复原价') : null)),
        stepper({ min: 0, max: inv[id], value: v, all: true, onChange: (n) => { qty.set(id, n); row.classList.toggle('on', n > 0); draw(); } }),
        sub,
      );
      rows.appendChild(row);
    }
    body.appendChild(rows);
    body.appendChild(h('div', { class: 'tn-sellfoot' }, allB, h('span', { class: 'tn-gap' }), h('span', { class: 'tn-muted' }, '合计'), total, sellB));
    function draw() {
      let sum = 0, n = 0; const ahead = {};
      for (const id of ids) {
        const k = qty.get(id) || 0, q1 = game.rules.stationQuote(s, id, 0, game.now()), v = k ? game.rules.stationQuote(s, id, k, game.now(), ahead[q1.key] || 0).coins : 0;
        ahead[q1.key] = (ahead[q1.key] || 0) + k * q1.w; sum += v; n += k;
        const sub = subs.get(id); sub.textContent = ''; sub.appendChild(k ? coins(v) : h('span', { class: 'tn-muted' }, '—'));
      }
      total.textContent = ''; total.appendChild(coins(sum));
      sellB.setDisabled(n === 0 || selling, n === 0 ? '卖掉' : selling ? '正在卖…' : '卖掉 ' + n + ' 个');
    }
    draw();
  }

  async function sell() {
    if (selling) return;
    const list = [...qty.entries()].filter(([, n]) => n > 0);
    if (!list.length) return;
    selling = true;
    let got = 0, kinds = 0;
    try {
      for (const [id, n] of list) {
        const have = (game.state.inv || {})[id] || 0;
        const k = Math.min(n, have);
        if (k <= 0) continue;
        const r = await game.act({ type: 'station_sell', item: id, n: k });
        if (!r.ok) break;
        for (const e of r.events || []) if (e.type === 'sell') got += e.coins;
        kinds++;
        qty.set(id, 0);
      }
    } finally { selling = false; }
    if (got) { sfx('coin'); ui.toast('卖了 ' + kinds + ' 样，+' + num(got) + ' 铜板', 'good'); }
    const p = ui.core.currentPanel();
    if (p && p.name === 'station') p.rerender();
  }
}
