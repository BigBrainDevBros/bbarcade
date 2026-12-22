/* 小城工程：全城一起捐东西盖公共建筑，一个一个来。
   上面一张大卡（要盖的楼的样子 + 盖好有什么好处 + 总进度），中间每样东西一行（进度条、我有多少、加减、捐），
   下面贡献榜和已经盖好的。数据走 game.backend.town.project() / donate(item, n)，捐完 game.world.refresh()。 */
import { h, openPanel, itemIcon, uiIcon, propIcon, button, stepper, badge, divider, itemName, num, sfx, currentPanel, loadingState, errorState, errText } from './core.js';
import { cssV2, PROJECT_PROP } from './info.js';

export default function register(ui, game) {
  cssV2();
  const st = { status: 'idle', p: null, qty: new Map(), busy: false };

  ui.registerPanel('project', () => {
    st.qty.clear();
    const p = openPanel({ name: 'project', title: '小镇工程', icon: 'project', width: 280, cls: 'tn-v-project', render });
    load();
    return p;
  });
  function rerender() { const p = currentPanel(); if (p && p.name === 'project') p.rerender(); }
  async function load() {
    if (st.status !== 'ok') { st.status = 'loading'; rerender(); }
    try { st.p = await game.backend.town.project(); st.status = st.p ? 'ok' : 'err'; }
    catch (e) { st.status = 'err'; }
    rerender();
  }
  // 状态变了（背包里的东西少了）：按钮上限要跟着变；工程数据不用重新拉
  game.on('state', () => { const p = currentPanel(); if (p && p.name === 'project' && !st.busy) rerender(); });

  const PERK_ICON = { clock_tower: 'stamina', fountain: 'item:can', boat: 'fish' };
  const ico = (s) => (s.startsWith('item:') ? itemIcon(s.slice(5)) : uiIcon(s));
  const nameOf = (k) => (k === 'coins' ? '铜板' : itemName(k));
  const iconOf = (k) => (k === 'coins' ? uiIcon('coin') : itemIcon(k));
  const DEFS = () => game.content.PROJECTS || [];

  function render(body) {
    if (st.status === 'loading' || st.status === 'idle') { body.appendChild(loadingState('正在翻工程图纸…')); return; }
    if (st.status === 'err') { body.appendChild(errorState('没看到工程进度，等会儿再试', () => load())); return; }
    const p = st.p, s = game.state;
    const done = p.done || [];

    // ---------------- 全部盖完
    if (!p.key) {
      body.appendChild(h('div', { class: 'tn-card tn-v-phero all' },
        h('div', { class: 'tn-v-pstage' }, DEFS().map((d) => propIcon(PROJECT_PROP[d.key]))),
        h('div', { class: 'tn-col' }, h('b', { class: 'tn-v-big' }, '工程都盖完了！'), h('span', { class: 'tn-muted' }, '谢谢大家，镇子越来越好了。'))));
      body.appendChild(doneList(done));
      return;
    }

    // ---------------- 大卡：在盖什么
    const keys = Object.keys(p.need || {});
    const totalNeed = keys.reduce((a, k) => a + p.need[k] / weight(k), 0);
    const totalHave = keys.reduce((a, k) => a + Math.min(p.need[k], p.have[k] || 0) / weight(k), 0);
    const pct = totalNeed ? Math.floor(totalHave / totalNeed * 100) : 0;
    const def = DEFS().find((d) => d.key === p.key) || {};
    body.appendChild(h('div', { class: 'tn-card tn-v-phero' },
      h('div', { class: 'tn-inset tn-v-pstage k-' + p.key }, h('span', { class: 'tn-v-ghost', style: { '--p': pct / 100 } }, propIcon(PROJECT_PROP[p.key] || 'project_sign'), propIcon(PROJECT_PROP[p.key] || 'project_sign')), h('b', { class: 'tn-v-pct tn-num' }, pct + '%')),
      h('div', { class: 'tn-col tn-v-pinfo' },
        h('span', { class: 'tn-muted tn-small' }, '正在盖'),
        h('b', { class: 'tn-v-big' }, p.name),
        h('div', { class: 'tn-v-perkline' }, ico(PERK_ICON[p.key] || 'star'), h('span', null, '盖好以后全镇：', h('b', null, p.perk || def.perk || ''))),
        bar(pct / 100, 'big'),
        h('span', { class: 'tn-muted tn-small' }, '同镇的玩家一起捐，够了就自动开工。多捐的不收。'))));

    // ---------------- 每样东西
    body.appendChild(h('div', { class: 'tn-shop-sub' }, '还要这些', divider()));
    const rows = h('div', { class: 'tn-v-needs' });
    for (const k of keys) rows.appendChild(needRow(k, p, s));
    body.appendChild(rows);

    // ---------------- 贡献榜
    const top = p.top || [];
    body.appendChild(h('div', { class: 'tn-shop-sub' }, uiIcon('star'), '谁捐得多', divider()));
    if (!top.length) body.appendChild(h('p', { class: 'tn-hint-line' }, uiIcon('pix:donate'), '还没人捐。你来当第一个？'));
    else {
      const list = h('div', { class: 'tn-v-top' });
      top.forEach((t, i) => list.appendChild(h('div', { class: ['tn-v-toprow', t.me && 'me'] },
        h('b', { class: ['tn-v-rank', 'r' + (i + 1)] }, String(i + 1)), h('span', { class: 'tn-v-topname' }, t.name, t.me ? badge('我') : null), h('span', { class: 'tn-gap' }), h('b', { class: 'tn-num' }, num(t.n)), h('span', { class: 'tn-muted tn-small' }, '件'))));
      body.appendChild(list);
    }
    if (done.length) body.appendChild(doneList(done));
  }
  // 铜板按“件”算太多了：1000 铜板约等于一件，免得总进度被铜板带着跑
  function weight(k) { return k === 'coins' ? 25 : 1; }

  function needRow(k, p, s) {
    const need = p.need[k], have = Math.min(need, p.have[k] || 0), left = need - have;
    const mine = k === 'coins' ? s.coins : (s.inv[k] || 0);
    const full = left <= 0;
    const max = Math.max(0, Math.min(mine, left, k === 'coins' ? 99999 : 9999));
    const cur = Math.min(st.qty.get(k) || Math.min(max, k === 'coins' ? 100 : 10), max);
    let step = null, btn;
    if (full) btn = h('span', { class: 'tn-v-enough tn-good' }, uiIcon('check'), '够了');
    else if (!mine) btn = h('span', { class: 'tn-muted tn-small tn-v-none' }, k === 'coins' ? '没铜板了' : '背包里没有');
    else {
      step = stepper({ min: 1, max, value: Math.max(1, cur), all: true, step: k === 'coins' ? 50 : 1, onChange: (v) => { st.qty.set(k, v); } });
      btn = button({ label: '捐', icon: 'pix:donate', small: true, sound: 'coin', disabled: st.busy, onClick: () => donate(k, step.value) });
    }
    return h('div', { class: ['tn-card', 'tn-v-need', full && 'full'], dataset: { key: 'need:' + k } },
      h('span', { class: 'tn-inset tn-v-needico' }, iconOf(k)),
      h('div', { class: 'tn-col tn-v-needmid' },
        h('div', { class: 'tn-row' }, h('span', { class: 'tn-name' }, nameOf(k)), h('span', { class: 'tn-gap' }), h('b', { class: 'tn-num tn-v-frac' }, num(have) + ' / ' + num(need))),
        bar(have / need),
        h('span', { class: 'tn-muted tn-small' }, full ? '这样东西已经够了' : '还差 ' + num(left) + ' · 我有 ' + num(mine))),
      h('div', { class: 'tn-v-needact' }, step, btn));
  }

  function bar(f, cls) {
    return h('span', { class: ['tn-v-bar', cls] }, h('i', { style: { width: 'calc(' + Math.max(0, Math.min(1, f)).toFixed(4) + ' * (100% + 4 * var(--u)))' } }));
  }

  function doneList(done) {
    const wrap = h('div', { class: 'tn-v-done' });
    for (const k of done) {
      const d = DEFS().find((x) => x.key === k);
      if (!d) continue;
      wrap.appendChild(h('div', { class: 'tn-card tn-v-donecard' }, h('span', { class: 'tn-v-donepic k-' + k }, propIcon(PROJECT_PROP[k])),
        h('div', { class: 'tn-col' }, h('div', { class: 'tn-row' }, h('b', null, d.name), uiIcon('check')), h('span', { class: 'tn-muted tn-small' }, d.perk))));
    }
    return h('div', null, h('div', { class: 'tn-shop-sub' }, '已经盖好的', divider()), wrap);
  }

  async function donate(k, n) {
    if (st.busy || !(n > 0)) return;
    st.busy = true; rerender();
    let r;
    try { r = await game.backend.town.donate(k, n); } catch (e) { r = { ok: false, error: { msg: '没连上，等会儿再试' } }; }
    st.busy = false;
    if (r && r.ok) {
      sfx('coin');
      ui.toast('捐了 ' + num(n) + ' ' + (k === 'coins' ? '铜板' : '个' + itemName(k)) + '，谢谢你！', 'good');
      st.qty.delete(k);
      try { game.world.refresh(); } catch (e) { /* 不管 */ }
      await load();
    } else { ui.toast(errText(r, '没捐成'), 'bad'); rerender(); }
  }
}
