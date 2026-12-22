/* 背包：左边按类别分组的格子，右边选中那样东西的卡片（大图标、名字、一句说明、收购价；食物能吃，种子能拿在手里）。
   完整版：衣服能“穿上”（动作 wear）；家具写怎么摆（在自己家里能直接拿在手里）；工具包、好工具写用处。 */
import { h, openPanel, itemIcon, uiIcon, badge, button, coins, itemName, durationText, emptyState, tooltip, SEASON_ZH, sfx } from './core.js';
import { cssV2, itemUse, lockTag } from './info.js';

const GROUPS = [
  ['seed', '种子'], ['crop', '作物'], ['fish', '鱼'], ['forage', '采集'], ['food', '食物'],
  ['gear', '工具'], ['material', '材料'], ['cloth', '衣服'], ['furniture', '家具'], ['junk', '杂物'],
];
const FORAGE_DESC = {
  wood: '野外的树上砍的，打木剑、做家具、捐给小镇都要它。', stone: '河边石头堆里捡的。', berry: '酸酸甜甜，四个能熬一罐果酱。',
  mushroom: '林子里阴凉处长的，炖菜很香。', herb: '嫩嫩的野菜，拌沙拉。', flower: '好看，能编花环、做盆栽。', fiber: '割草得来的，能搓成线做衣服，做跑鞋也要垫它。',
};
const QUIPS = ['背包空空的，像刚搬来的那天。', '空的。去地里转转？', '一点东西都没有，连根草都没有。'];

export default function register(ui, game) {
  cssV2();
  let selected = null;
  ui.registerPanel('bag', (params) => {
    if (params && params.item) selected = params.item;
    return openPanel({ name: 'bag', title: '背包', icon: 'bag', width: 250, live: true, render: (body, panel) => render(body, panel) });
  });

  function describe(id) {
    const C = game.content, it = C.ITEMS[id];
    if (!it) return '';
    if (it.cat === 'seed') {
      const c = C.CROPS[it.crop];
      return c ? c.seasons.map((s) => SEASON_ZH[s]).join('、') + '天能种，浇着水 ' + durationText(c.growMs) + '熟，一次收 ' + c.yield + ' 个' + (c.regrow ? '，收完还会再长' : '') + '。' : '';
    }
    if (it.cat === 'crop') { const c = C.CROPS[id]; return '自己种的' + (c && c.regrow ? '，一棵能收好几茬' : '') + '。可以卖，也能做菜。'; }
    if (it.cat === 'fish') { const k = C.FISH_KIND[id] || { base: id, grade: 0 }, f = C.FISH[k.base], top = (game.state.best || {})[k.base]; const where = f ? f.spots.map((s) => (C.SPOTS[s] || {}).name || s).join('、') : ''; return (f ? ((C.RARITY[f.rarity] || {}).name || '') + '的鱼，' + where + '里钓的。' : '') + (k.grade === 2 ? '太大了舍不得吃，挂在家里墙上给大家看！' : k.grade === 1 ? '个头大，比普通的值钱。' : '') + (top ? '钓过最长的 ' + top + ' 厘米。' : ''); }
    if (it.cat === 'forage') return FORAGE_DESC[id] || itemUse(id, C) || '野外采的。';
    if (['gear', 'material', 'cloth', 'furniture'].includes(it.cat)) return itemUse(id, C);
    if (it.cat === 'food') return '吃了补 ' + it.stamina + ' 点体力。';
    if (it.cat === 'junk') return '不知道谁扔河里的……收购站给 ' + it.sell + ' 个铜板。';
    return '';
  }

  function render(body, panel) {
    const s = game.state, C = game.content;
    const inv = s.inv || {};
    const ids = Object.keys(inv).filter((id) => inv[id] > 0 && C.ITEMS[id]);
    if (!ids.length) { body.appendChild(emptyState(QUIPS[(s.stats && s.stats.harvested || 0) % QUIPS.length], 'bag')); return; }
    if (!selected || !inv[selected]) selected = ids.sort(byOrder)[0];

    const groups = h('div', { class: 'tn-bag-groups' });
    for (const [cat, label] of GROUPS) {
      const list = ids.filter((id) => C.ITEMS[id].cat === cat).sort(byOrder);
      if (!list.length) continue;
      const grid = h('div', { class: 'tn-bag-grid' });
      for (const id of list) {
        const b = h('button', { type: 'button', class: ['tn-slot', id === selected && 'on'], 'aria-pressed': id === selected ? 'true' : 'false', 'aria-label': itemName(id) + ' ×' + inv[id], dataset: { key: 'bag:' + id } },
          itemIcon(id), h('span', { class: 'tn-n tn-num' }, String(inv[id])));
        tooltip(b, itemName(id));
        b.addEventListener('click', () => { if (selected === id) return; sfx('click'); selected = id; panel.rerender(); });
        b.addEventListener('dblclick', () => primary(id));
        grid.appendChild(b);
      }
      groups.appendChild(h('section', { class: 'tn-bag-group' }, h('h3', null, label, h('span', { class: 'tn-divider' })), grid));
    }
    body.appendChild(h('div', { class: 'tn-bag' }, groups, side(selected)));
  }

  // 物品按内容表里的顺序排（作物、种子、鱼、采集、食物……），每次打开位置都一样
  function byOrder(a, b) { const keys = Object.keys(game.content.ITEMS); return keys.indexOf(a) - keys.indexOf(b); }

  function side(id) {
    const C = game.content, it = C.ITEMS[id], s = game.state;
    const now = game.now();
    const card = h('div', { class: 'tn-bag-side tn-card' },
      h('div', { class: 'tn-inset' }, itemIcon(id)),
      h('div', { class: 'tn-name' }, itemName(id)),
      it.xmas ? badge('圣诞 ' + it.xmas) : null,
      h('div', { class: 'tn-bag-desc' }, describe(id)),
      // 自己种 / 钓 / 做要精通哪门（种子的按钮上已经写了，这里不重复）
      it.cat === 'seed' ? null : lockTag(game, id, true),
      h('div', { class: 'tn-kv' }, '有', h('b', { class: 'tn-num' }, '× ' + s.inv[id])),
      it.sell ? h('div', { class: 'tn-kv' }, '收购站', coins(it.sell)) : null,
    );
    if (it.cat === 'food') {
      const cur = game.rules.staminaNow(s, now), max = game.rules.staminaMax(s);
      const full = cur >= max;
      card.appendChild(button({ label: full ? '体力是满的' : '吃 · +' + Math.min(it.stamina, max - cur) + ' 体力', disabled: full, sound: 'eat', onClick: async () => {
        const r = await game.act({ type: 'eat', item: id });
        if (r.ok) ui.toast('好吃！体力 +' + ((r.events || []).find((e) => e.type === 'stamina') || { n: 0 }).n, 'good');
      } }));
    } else if (it.cat === 'seed') {
      const ok = game.rules.plantable(id, now) && (!game.rules.canPlant || game.rules.canPlant(s, it.crop));
      const holding = game.tool === id;
      const seasons = (C.CROPS[it.crop] || { seasons: [] }).seasons.map((x) => SEASON_ZH[x]).join('、');
      const why = !game.rules.plantable(id, now) ? seasons + '天才能种' : '要精通种地';
      card.appendChild(button({ label: holding ? '已经拿在手里' : ok ? '拿在手里' : why, disabled: holding || !ok, onClick: () => { game.setTool(id); ui.close(); ui.toast('拿着' + itemName(id) + '，去空地上播种', 'info'); } }));
    } else if (it.cat === 'cloth') {
      card.appendChild(button({ label: '穿上', icon: it.slot === 'hat' ? 'hat' : it.slot === 'pants' ? 'pants' : 'shirt', sound: 'buy', onClick: async () => {
        const r = await game.act({ type: 'wear', item: id });
        if (r.ok) ui.toast('穿上了' + itemName(id) + '！以后在家里的衣柜随时换', 'good');
      } }));
    } else if (C.FURNITURE[id]) {   // 家具，和能挂墙上的巨型鱼
      const w = game.world || {}, atHome = w.scene === 'home' && w.view && w.view.home && w.view.home.mine;
      const holding = game.tool === id;
      if (atHome) card.appendChild(button({ label: holding ? '已经拿在手里' : '拿着去摆', disabled: holding, onClick: () => { game.setTool(id); ui.close(); ui.toast('对着' + (C.FURNITURE[id].wall ? '后墙按 E 挂上' : '地板按 E 摆上') + itemName(id), 'info'); } }));
      else card.appendChild(h('p', { class: 'tn-v-baghint' }, uiIcon('home'), C.FURNITURE[id].wall ? '回家才能挂' : '回家才能摆'));
    }
    return card;
  }

  function primary(id) {
    const it = game.content.ITEMS[id];
    if (it && it.cat === 'seed' && game.rules.plantable(id, game.now()) && (!game.rules.canPlant || game.rules.canPlant(game.state, it.crop))) { game.setTool(id); ui.close(); }
  }
}
