/* 小镇工程 = 村庄成长。修好一项，村庄升一级。一眼看懂的四样东西，图多字少：
   上面一幅画：左上等级牌和捐得最多的三个人，中间正在修的那座（搭着架子，越捐越像样），右边下一项的剪影，底下一条总进度和这一项的好处；
   一条街：已经修好的房子站成一排，悬着看它给全镇什么；
   材料：一样一张小卡，图、条、捐；最下面是其他捐过的人。
   数据走 game.backend.town.project() / donate(item, n)，捐完 game.world.refresh()。 */
import { h, openPanel, itemIcon, uiIcon, vilIcon, anyIcon, button, stepper, itemName, num, sfx, currentPanel, loadingState, errorState, errText, tooltip, useCss, loadSheets, px } from './core.js';
import { cssV2 } from './info.js';
import { building, standing } from './village.js';

const PERK_ICON = { clock_tower: 'ui:star', fountain: 'item:can', boat: 'ui:fish', bakery: 'item:bread', market: 'ui:market', greenhouse: 'item:tomato', lighthouse: 'ui:fish', garden: 'ui:pix:egg', fountain2: 'item:can', clock2: 'ui:heart', boat2: 'item:goldfish', observatory: 'ui:star' };

export default function register(ui, game) {
  cssV2(); useCss('tn-village-css', new URL('./panels-village.css?v=bd34a578ca6a', import.meta.url).href);
  const st = { status: 'idle', p: null, qty: new Map(), busy: false };
  const DEFS = () => game.content.PROJECTS || [];
  const nameOf = (k) => (k === 'coins' ? '铜板' : itemName(k));
  const iconOf = (k) => (k === 'coins' ? uiIcon('coin') : itemIcon(k));

  ui.registerPanel('project', () => {
    st.qty.clear();
    const p = openPanel({ name: 'project', title: '村庄成长', icon: 'project', width: 288, cls: 'tn-v-project', render });
    load();
    return p;
  });
  function rerender() { const p = currentPanel(); if (p && p.name === 'project') p.rerender(); }
  async function load() {
    if (st.status !== 'ok') { st.status = 'loading'; rerender(); }
    try { await loadSheets(); st.p = await game.backend.town.project(); st.status = st.p ? 'ok' : 'err'; }
    catch (e) { st.status = 'err'; }
    rerender();
  }
  // 状态变了（背包里的东西少了）：按钮上限要跟着变；工程数据不用重新拉
  game.on('state', () => { const p = currentPanel(); if (p && p.name === 'project' && !st.busy) rerender(); });

  function render(body) {
    if (st.status === 'loading' || st.status === 'idle') { body.appendChild(loadingState('正在翻工程图纸…')); return; }
    if (st.status === 'err') { body.appendChild(errorState('没看到工程进度，等会儿再试', () => load())); return; }
    const p = st.p, s = game.state, done = p.done || [], u = px();
    const level = p.level || 1 + done.length, keys = Object.keys(p.need || {}), pct = p.pct || 0, def = DEFS().find((d) => d.key === p.key) || {};

    // ---------------- 已经修好的一条街：全修完了就站到上面那幅画里去
    const street = done.length ? h('div', { class: 'tn-g-street' }, standing(done).map((k) => { const d = DEFS().find((x) => x.key === k) || {}, b = h('span', { class: 'tn-g-house k-' + k, tabindex: '0', role: 'img', 'aria-label': d.name + '：' + d.perk }, building(k, 'done', 1, 1)); tooltip(b, d.name + ' · ' + d.perk); return b; })) : null;
    if (!p.key) {
      body.append(h('div', { class: 'tn-g-stage all' }, h('span', { class: 'tn-g-allt' }, vilIcon('v_lv_' + level, u + 1), h('b', { class: 'tn-g-title' }, '全都修好了！')), street)); return;
    }

    // ---------------- 上面那幅画：等级、谁捐得多、正在修的、下一项
    const top = p.top || [], who = (t, i) => h('span', { class: ['tn-g-who', t.me && 'me'] }, h('b', { class: ['tn-v-rank', 'r' + (i + 1)] }, String(i + 1)), h('span', { class: 'tn-g-nm' }, t.name), h('b', { class: 'tn-num' }, num(t.n)));
    const scene = h('div', { class: 'tn-g-stage' }, h('span', { class: 'tn-g-lv', role: 'img', 'aria-label': '村庄 ' + level + ' 级' }, vilIcon('v_lv_' + level, u)),
      top.length ? h('div', { class: 'tn-g-sky', 'aria-label': '谁捐得多' }, top.slice(0, 3).map(who)) : null,
      h('span', { class: 'tn-g-now' }, building(p.key, pct, 88 * u, 48 * u)));
    if (p.next) { const n = h('span', { class: 'tn-g-next' }, building(p.next.key, 'shadow', 46 * u, 34 * u), h('b', null, '下一项')); tooltip(n, p.next.name + '：' + p.next.perk); scene.append(n); }
    body.append(scene, h('div', { class: 'tn-g-head' },
      h('b', { class: 'tn-g-title' }, p.name), h('span', { class: 'tn-g-perk' }, anyIcon(PERK_ICON[p.key] || 'ui:star'), p.perk || def.perk || ''), bar(pct, 'big'), h('b', { class: 'tn-num tn-g-pct' }, Math.floor(pct * 100) + '%')));
    if (street) body.append(street);

    // ---------------- 每样东西
    const rows = h('div', { class: 'tn-g-needs' }); for (const k of keys) rows.append(needRow(k, p, s)); body.append(rows);
    // 前三名在画里，后面的人在最底下
    if (!top.length) body.append(h('p', { class: 'tn-hint-line' }, uiIcon('pix:donate'), '还没人捐，来当第一个'));
    else if (top.length > 3) body.append(h('div', { class: 'tn-g-top' }, top.slice(3).map((t, i) => who(t, i + 3))));
  }

  function needRow(k, p, s) {
    const need = p.need[k], have = Math.min(need, p.have[k] || 0), left = need - have;
    const mine = k === 'coins' ? s.coins : (s.inv[k] || 0), full = left <= 0;
    const max = Math.max(0, Math.min(mine, left, k === 'coins' ? 99999 : 9999));
    const cur = Math.min(st.qty.get(k) || Math.min(max, k === 'coins' ? 100 : 10), max);
    let step = null, btn = null;
    if (full) btn = h('span', { class: 'tn-g-ok' }, uiIcon('check'));
    else if (mine) {
      step = stepper({ min: 1, max, value: Math.max(1, cur), all: true, step: k === 'coins' ? 50 : 1, onChange: (v) => { st.qty.set(k, v); } });
      btn = button({ label: '捐', icon: 'pix:donate', small: true, sound: 'coin', disabled: st.busy, onClick: () => donate(k, step.value) });
    }
    const ico = h('span', { class: 'tn-inset tn-v-needico' }, iconOf(k)); tooltip(ico, nameOf(k));
    return h('div', { class: ['tn-card', 'tn-g-need', full && 'full'], dataset: { key: 'need:' + k } }, ico,
      h('div', { class: 'tn-col tn-v-needmid' },
        h('div', { class: 'tn-row' }, h('span', { class: 'tn-g-nm' }, nameOf(k)), h('span', { class: 'tn-gap' }), h('b', { class: 'tn-num' }, num(have) + ' / ' + num(need))),
        bar(have / need)),
      full ? btn : h('div', { class: 'tn-g-give' }, h('span', { class: ['tn-g-mine', !mine && 'none'] }, uiIcon('bag'), h('b', { class: 'tn-num' }, num(mine))), h('span', { class: 'tn-gap' }), step, btn));
  }
  function bar(f, cls) {
    return h('span', { class: ['tn-v-bar', cls] }, h('i', { style: { width: 'calc(' + Math.max(0, Math.min(1, f)).toFixed(4) + ' * (100% + 4 * var(--u)))' } }));
  }

  async function donate(k, n) {
    if (st.busy || !(n > 0)) return;
    st.busy = true; rerender();
    let r;
    try { r = await game.backend.town.donate(k, n); } catch (e) { r = { ok: false, error: { msg: '没连上，等会儿再试' } }; }
    st.busy = false;
    if (r && r.ok) {
      sfx('coin');
      const was = st.p && st.p.key;
      st.qty.delete(k);
      try { game.world.refresh(); } catch (e) { /* 不管 */ }
      await load();
      /* 这一下正好修好了：有横幅和烟花，就不再弹小条挡着 */
      if (st.p && st.p.key === was) ui.toast('捐了 ' + num(n) + ' ' + (k === 'coins' ? '铜板' : '个' + itemName(k)) + '，谢谢你！', 'good');
    } else { ui.toast(errText(r, '没捐成'), 'bad'); rerender(); }
  }
}
