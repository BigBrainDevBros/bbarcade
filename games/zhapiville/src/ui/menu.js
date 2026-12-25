/* 菜单（面板 'menu'，右上角三道杠或 Esc）：一格一个大图标，去哪儿都是再点一下。
   格子不在这儿写：照着翻页签（book.js）里登记过的一张张画；谁新登记了一张，这里自己就多一格。
   只有地图是另外加的（它是整屏的，不在本子里）。有事等他的那格亮红点。 */
import { h, openPanel, anyIcon, sfx, openByName, hasPanel } from './core.js';

export default function register(ui, game) {
  const cell = (s) => {
    const b = h('button', { type: 'button', class: ['tn-card', 'tn-m-cell'], dataset: { key: 'menu:' + s.panel } }, h('span', { class: 'tn-m-ico' }, anyIcon(s.icon)), h('b', null, s.label), s.key ? h('kbd', { class: 'tn-m-key', 'aria-hidden': 'true' }, s.key) : null, s.need ? h('i', { class: 'tn-bk-dot' }) : null);
    b.addEventListener('click', () => { sfx('click'); s.go ? s.go() : openByName(s.panel); });
    return b;
  };
  ui.registerPanel('menu', () => openPanel({ name: 'menu', title: '菜单', icon: 'pix:menu', width: 306, coins: false, cls: 'tn-v-menu', render(body) {
    const all = Object.fromEntries(ui.book.cells().map((p) => [p.id, p.cells])), of = (id) => all[id] || [];
    const map = ui.map && hasPanel('map') ? [{ panel: 'map', label: '地图', icon: 'pix:globe', key: 'M' }] : [];
    // 自己的 → 人 → 镇上 → 设置；五个一排，多过十五格就六个一排（panels-book.css）
    body.appendChild(h('div', { class: 'tn-m-grid' }, [...of('bag'), ...of('crafts'), ...of('mail'), ...map, ...of('near'), ...of('town'), ...of('set').filter((c) => c.panel !== 'menu')].map(cell)));
  } }));
}
