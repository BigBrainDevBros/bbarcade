/* 灶台：每个配方一张卡（成品图标、名字、补多少体力、原料够不够、做几份）。
   做得了的排前面；做不了的灰着排后面，缺的原料标红。
   没精通做饭时，高级菜（规则 canCook().locked）上锁排在最后，写“要精通做饭”，带一个去选专精的按钮。 */
import { h, openPanel, itemIcon, uiIcon, button, stepper, badge, itemName, tooltip, divider } from './core.js';
import { cssV2, trialLine } from './info.js';

function useCss() {
  if (document.getElementById('tn-b-css')) return;
  document.head.appendChild(h('link', { id: 'tn-b-css', rel: 'stylesheet', href: new URL('./panels-b.css', import.meta.url).href }));
}

export default function register(ui, game) {
  useCss(); cssV2();
  const qty = new Map();
  let busy = false;

  ui.registerPanel('cook', () => {
    qty.clear();
    return openPanel({ name: 'cook', title: '灶台', icon: 'cook', width: 250, live: true, cls: 'tn-b-cook', render });
  });

  // 某样原料背包里有几个（“任意一条鱼”把所有鱼加起来）
  function have(req) {
    const inv = game.state.inv || {}, C = game.content;
    if (req.tag) return ((C.TAGS[req.tag] || {}).ids || []).reduce((s, id) => s + (inv[id] || 0), 0);
    return inv[req.id] || 0;
  }
  function canMake(id) {
    const r = game.content.RECIPES[id];
    return Math.min(99, ...r.in.map((req) => Math.floor(have(req) / req.n)));
  }

  function render(body) {
    const C = game.content, s = game.state, now = game.now();
    const all = Object.keys(C.RECIPES);
    const isLocked = (id) => !!game.rules.canCook(s, id).locked;
    const locked = all.filter(isLocked);
    const ids = all.filter((id) => !isLocked(id));
    const ok = ids.filter((id) => canMake(id) > 0);
    const no = ids.filter((id) => canMake(id) <= 0);
    // 做不了的里面，差得少的排前面
    const short = (id) => game.rules.canCook(s, id).missing.reduce((a, m) => a + m.n, 0);
    no.sort((a, b) => short(a) - short(b));

    const T = game.rules.time || {};
    const day = T.dayIndex ? T.dayIndex(now) : -1;
    const fed = s.fed && s.fed.day === day ? s.fed.n : 0;
    const left = Math.max(0, ((C.STAMINA && C.STAMINA.eatCapPerDay) || 120) - fed);
    const tl = trialLine(game, '今天所有菜都会做，挑一道试试。');
    if (tl) body.appendChild(tl);
    body.appendChild(h('p', { class: 'tn-hint-line' }, uiIcon('stamina'),
      left > 0 ? '做好的菜放进背包，吃了补体力。今天还能靠吃补 ' + left + ' 点。' : '今天吃得够饱了，做好的菜明天再吃。'));

    if (ok.length) {
      const grid = h('div', { class: 'tn-grid2' });
      for (const id of ok) grid.appendChild(card(id, true));
      body.appendChild(grid);
    } else {
      body.appendChild(h('div', { class: 'tn-b-nocook' }, uiIcon('cook'), h('span', null, '现在手上的材料还凑不齐一道菜。看看下面缺什么？')));
    }
    if (no.length) {
      body.appendChild(h('div', { class: 'tn-shop-sub' }, '还缺材料', divider()));
      const grid = h('div', { class: 'tn-grid2' });
      for (const id of no) grid.appendChild(card(id, false));
      body.appendChild(grid);
    }
    if (locked.length) {
      body.appendChild(h('div', { class: 'tn-shop-sub' }, uiIcon('lock'), '要精通做饭', divider()));
      body.appendChild(h('div', { class: 'tn-v-lockline' }, uiIcon('craft_cook'), h('span', null, '这几道要精通做饭才会。'),
        h('span', { class: 'tn-gap' }), button({ label: '去选专精', small: true, kind: 'plain', onClick: () => ui.open('crafts') })));
      const grid = h('div', { class: 'tn-grid2' });
      for (const id of locked) grid.appendChild(card(id, false, true));
      body.appendChild(grid);
    }
  }

  function card(id, can, locked) {
    const C = game.content, r = C.RECIPES[id];
    const max = Math.max(1, canMake(id));
    const n = Math.min(qty.get(id) || 1, max);
    const btn = button({ label: '', sound: 'cook' });
    const st = can ? stepper({ min: 1, max, value: n, onChange: (v) => { qty.set(id, v); label(v); } }) : null;
    function label(v) {
      btn.textContent = '';
      if (!can) { btn.disabled = true; btn.append(h('span', { class: 'tn-btn-t' }, '材料不够')); return; }
      btn.disabled = busy;
      btn.append(uiIcon('cook'), h('span', { class: 'tn-btn-t' }, v > 1 ? '做 ' + v + ' 份' : '做一份'));
    }
    label(n);
    btn.addEventListener('click', async () => {
      if (btn.disabled || busy) return;
      const k = st ? st.value : 1;
      busy = true; btn.disabled = true;
      const res = await game.act({ type: 'cook', recipe: id, n: k });
      busy = false;
      if (res.ok) { qty.set(id, 1); ui.toast('做好了：' + r.name + (k > 1 ? ' ×' + k : '') + '，在背包里', 'good'); }
      const p = ui.core.currentPanel(); if (p && p.name === 'cook') p.rerender();
    });

    // 原料：图标 + 名字 + 有几个/要几个；够了打勾，不够标红
    const ins = h('div', { class: 'tn-b-ins' });
    const lack = [];
    for (const req of r.in) {
      const got = have(req);
      const enough = got >= req.n;
      const name = req.tag ? (req.tag === 'fish' ? '鱼' : ((C.TAGS[req.tag] || {}).name || '任意')) : itemName(req.id);
      if (!enough) lack.push((req.n - got) + ' 个' + name);
      const ico = req.tag ? uiIcon(req.tag === 'fish' ? 'fish' : 'help') : itemIcon(req.id);
      const chip = h('span', { class: ['tn-b-in', enough ? 'ok' : 'no'] }, ico, h('span', { class: 'tn-b-inn' }, name),
        h('b', { class: 'tn-num' }, Math.min(got, 999) + '/' + req.n), enough ? uiIcon('check') : null);
      tooltip(chip, (req.tag ? (C.TAGS[req.tag] || {}).name || '任意' : itemName(req.id)) + ' · 要 ' + req.n + ' 个，有 ' + got + ' 个');
      ins.appendChild(chip);
    }
    if (!can) { btn.textContent = ''; btn.append(h('span', { class: 'tn-btn-t' }, lack.length === 1 ? '还缺 ' + lack[0] : '材料不够')); }
    if (locked) { btn.textContent = ''; btn.append(uiIcon('lock'), h('span', { class: 'tn-btn-t' }, '要精通做饭')); }

    return h('div', { class: ['tn-card', 'tn-shopcard', 'tn-b-recipe', !can && 'off', locked && 'tn-v-locked-card'], dataset: { key: 'cook:' + id } },
      h('div', { class: 'tn-inset' }, itemIcon(id), locked ? h('span', { class: 'tn-v-cardlock' }, uiIcon('lock')) : null),
      h('div', { class: 'tn-info' },
        h('div', { class: 'tn-row' }, h('span', { class: 'tn-name' }, r.name), h('span', { class: 'tn-gap' }), badge('+' + r.stamina + ' 体力')),
        ins,
      ),
      h('div', { class: 'tn-buy' }, st, btn),
    );
  }
}
