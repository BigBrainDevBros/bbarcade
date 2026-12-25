/* 翻页签：常去的面板都在同一本里，左边一排签，点哪张翻哪张，不用关了再开。
   哪一页放什么只写在这儿。规矩：从右上角的按钮出发，点两下以内到得了任何一张（菜单那张把每一张都摆成一格，menu.js）。

     背包   bag                              （B）
     手艺   crafts                           （点左上角的等级也是它）
     邻居   friends · bonds 交情 · invite 邀请
     小镇   notice 留言板 · townhall 小镇管理 · mayor 村长 · project 工程 · fest 活动 · rank 比赛
     信箱   mail
     菜单   menu 全部一格一格摆着 · sound 声音按键 · account 账号 · help 怎么玩   （Esc）

   一页（page）里有几张（sub）就在标题那儿画成几个标签。没人 registerPanel 过的那张不画，
   所以 mayor、bonds 先占着位子，写好了面板自己就出来。别的文件想加一张：ui.book.sub('town', { panel, label, icon, order })。
     show()  现在画不画这一张      need()  有事等他：签上亮一个红点
     go()    有事等他的时候，点签直接去办（有新信就拆信），不先开面板
   灶台、交易行、工作台这些要走到跟前才开的，不在这本里。 */
import { h, anyIcon, tabs, sfx, hasPanel, currentPanel, openByName, closePanel, setDress, useCss, uiRoot, tooltip } from './core.js';
import { canInvite } from './invite.js';
import { trialOn } from './info.js';

export function createBook(ui, game) {
  useCss('tn-book-css', new URL('./panels-book.css', import.meta.url).href);
  const pages = [];
  const page = (id, label, icon, key) => { const p = { id, label, icon, key, subs: [] }; pages.push(p); return p; };
  const at = (id) => pages.find((p) => p.id === id);
  function sub(id, s) { const p = at(id); if (!p) return; p.subs = p.subs.filter((x) => x.panel !== s.panel).concat({ order: 50, ...s }).sort((a, b) => a.order - b.order); }

  page('bag', '背包', 'ui:bag', 'B'); sub('bag', { panel: 'bag' });
  page('crafts', '手艺', 'ui:star'); sub('crafts', { panel: 'crafts', need: () => !trialOn(game) && game.rules.canUpgrade(game.state).length > 0 });
  page('near', '邻居', 'ui:friends');
  sub('near', { panel: 'friends', label: '邻居', icon: 'friends', order: 10 });
  sub('near', { panel: 'bonds', label: '交情', icon: 'heart', order: 20 });
  sub('near', { panel: 'invite', label: '邀请', icon: 'pix:invite', order: 30, show: () => canInvite(game), need: () => alone });
  page('town', '小镇', 'pix:village');
  sub('town', { panel: 'notice', label: '留言板', icon: 'pix:board', order: 10 });
  sub('town', { panel: 'mayor', label: '村长', icon: 'pix:horn', order: 20 });
  sub('town', { panel: 'project', label: '工程', icon: 'project', order: 30 });
  sub('town', { panel: 'fest', label: '活动', icon: 'gift', order: 40 });
  sub('town', { panel: 'rank', label: '比赛', icon: 'trophy', order: 50 });
  page('mail', '信箱', 'pix:letter'); sub('mail', { panel: 'mail', need: () => !!(ui.mailNew && ui.mailNew()), go: () => ui.mail() });
  page('set', '菜单', 'pix:menu', 'Esc');
  sub('set', { panel: 'menu', label: '全部', icon: 'pix:menu', order: 5 });
  sub('set', { panel: 'sound', label: '声音按键', icon: 'pix:tune', order: 10 });
  sub('set', { panel: 'account', label: '账号', icon: 'user', order: 20 });
  sub('set', { panel: 'help', label: '怎么玩', icon: 'help', order: 30 });

  let alone = false;      /* 镇上只有自己：邀请那儿亮一下（topbar.js 隔一会儿问一次） */
  const fresh = () => uiRoot().classList.contains('tn-fresh');
  const live = (p) => p.subs.filter((s) => hasPanel(s.panel) && (!s.show || s.show()));
  /** 刚来的号只看得见菜单这一页，别的跟着教学一样一样出来 */
  const open_ = (p) => (fresh() && p.id !== 'set' && !(p.id === 'bag' && uiRoot().classList.contains('f-bag')) ? [] : live(p));
  const pageOf = (panel) => pages.find((p) => p.subs.some((s) => s.panel === panel));
  const wants = (s) => { try { return !!(s.need && game.state && s.need()); } catch (e) { return false; } };
  const need = (id) => { const p = at(id); return !!p && open_(p).some(wants); };

  /** 翻到某一页（第一张）。菜单那页，刚来的号先看怎么玩 */
  function open(id) {
    const p = at(id), l = p ? open_(p) : []; if (!l.length) return null;
    const s = (id === 'set' && fresh() && l.find((x) => x.panel === 'help')) || l[0];
    return s.go && wants(s) ? s.go() : openByName(s.panel);
  }
  function toggle(id) { const c = currentPanel(); if (c && pageOf(c.name) === at(id)) closePanel(); else open(id); }

  setDress((panel, was) => {
    const p = pageOf(panel.name); if (!p) return;
    panel.el.classList.add('tn-book'); if (was && pageOf(was)) panel.el.classList.add('still');      /* 同一本里翻页：不再从头弹一次 */
    const list = pages.filter((x) => x === p || open_(x).length);
    if (list.length > 1) panel.el.prepend(h('nav', { class: 'tn-bk-rail', 'aria-label': '翻页' }, list.map((x) => {
      const b = h('button', { type: 'button', class: ['tn-bk-tab', x === p && 'on'], dataset: { key: 'page:' + x.id }, 'aria-current': x === p ? 'page' : null, 'aria-label': x.label }, h('span', { class: 'tn-bk-ico' }, anyIcon(x.icon)), h('b', null, x.label), x !== p && need(x.id) ? h('i', { class: 'tn-bk-dot' }) : null);
      tooltip(b, x.label + (x.key ? '（' + x.key + '）' : ''));
      b.addEventListener('click', () => { if (x === p && live(p)[0].panel === panel.name) return; sfx('tab'); open(x.id); });
      return b;
    })));
    const subs = live(p); if (subs.length < 2) return;
    const t = tabs({ items: subs.map((s) => ({ id: s.panel, label: s.label, icon: s.icon })), value: panel.name, onChange: (id) => openByName(id) });
    subs.forEach((s, i) => { if (s.panel !== panel.name && wants(s)) t.children[i].appendChild(h('i', { class: 'tn-bk-dot' })); });
    t.classList.add('tn-bk-subs'); panel.head.classList.add('tn-bk-head'); panel.head.prepend(t);
  });

  /** 菜单那张用：现在能去的每一张，带图标、名字、有没有事等他 */
  const cells = () => pages.filter((p) => open_(p).length).map((p) => ({ id: p.id, cells: open_(p).map((s) => { const need = wants(s); return { panel: s.panel, label: s.label || p.label, icon: s.icon || p.icon, key: p.subs.length === 1 ? p.key : null, need, go: need && s.go ? s.go : null }; }) }));

  return { cells, sub, open, toggle, need, pageOf: (panel) => { const p = pageOf(panel); return p ? p.id : null; }, pages: () => pages.map((p) => ({ id: p.id, label: p.label, panels: live(p).map((s) => s.panel) })), setAlone(v) { alone = !!v; } };
}
