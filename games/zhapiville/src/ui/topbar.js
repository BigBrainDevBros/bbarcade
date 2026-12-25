/* 右上角三个按钮：背包（B）、邻居、菜单（Esc）。加起来和底下的小地图一样宽。
   菜单把每一样摆成一格（menu.js），再点一下就到；开着面板时旁边还有一排翻页签（book.js）。
   邻居那个按钮：镇上只有自己时亮一个红点，点进去有邀请。 */
import { h, iconButton, uiRoot, tooltip, sfx, bindKey, isOpen, currentPanel, onPanelChange, toast } from './core.js';
import { canInvite } from './invite.js';

const MOVED_KEY = 'town.hud.moved.v1';

export function createTopbar(ui, game) {
  const cap = (t) => h('b', { class: 'tn-v-cap', 'aria-hidden': 'true' }, t);      /* 按哪个键：和快捷栏格子上的数字一个样子 */
  const btn = (page, icon, title, cls) => { const b = iconButton({ icon, title, class: cls, onClick: () => { b.classList.remove('nag'); ui.book.toggle(page); } }); return b; };
  const bagB = btn('bag', 'bag', '背包（B）', 'f-bag'), nearB = btn('near', 'friends', '邻居'), moreB = btn('set', 'pix:menu', '菜单（Esc）', 'tn-v-moreb f-keep');
  /* f-keep / f-bag：刚来的号先只看得见菜单，背包第二个出来（panels-lessons.css 的 tn-fresh） */
  bagB.appendChild(cap('B'));
  const dot = h('i', { class: 'tn-bk-dot', hidden: true }); nearB.appendChild(dot);
  tooltip(nearB, () => (dot.hidden ? '邻居' : '镇上还没别人，邀请朋友来做邻居'));
  const at = { bag: bagB, near: nearB, set: moreB };
  onPanelChange((name) => { const p = name && ui.book.pageOf(name); for (const k in at) at[k].classList.toggle('on', k === p); });

  // B：背包开关（Tab 留给键盘用户在按钮之间走）。Esc：先关开着的（面板在 core.js 里关，聊天框自己关），什么都没开着就是菜单
  bindKey('KeyB', () => { if (isOpen() && ui.book.pageOf(currentPanel().name) !== 'bag') return false; ui.book.toggle('bag'); return true; });
  bindKey('Escape', (e) => {
    if (e.repeat || isOpen() || document.documentElement.classList.contains('tn-story-on') || uiRoot().classList.contains('tn-z-play') || (ui.chat && ui.chat.isOpen())) return false;
    ui.book.open('set'); return true;
  });

  // 镇上来没来人：两分钟看一眼就够
  let askedAt = 0;
  async function lookAround(force) {
    if (!canInvite(game)) { ui.book.setAlone(false); dot.hidden = true; return; }
    const t = Date.now(); if (!force && t - askedAt < 5000) return; askedAt = t;
    try { const m = (await game.backend.town.members()) || []; const alone = !m.some((x) => x && !x.me && x.uid !== game.state.uid); ui.book.setAlone(alone); dot.hidden = !alone; }
    catch (e) { /* 没问到：样子先不变 */ }
  }
  setInterval(lookAround, 120000);

  /** 老号头一回见到新排法：说一声东西搬去哪儿了，只说一次；菜单按钮晃到点开为止 */
  function movedOnce() {
    let seen = true;
    try { seen = !!localStorage.getItem(MOVED_KEY); localStorage.setItem(MOVED_KEY, '1'); } catch (e) { /* 隐私模式：不说了 */ }
    if (seen || !game.state || !(game.state.xp > 0)) return;
    moreB.classList.add('nag');
    setTimeout(() => toast('按钮收拾过了，全都在右上角的菜单里', 'info', 6000), 2600);
  }
  return { el: h('div', { class: 'tn-topright' }, bagB, nearB, moreB), lookAround, movedOnce };
}
