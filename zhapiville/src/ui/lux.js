/* 无人小店（面板 lux）：左边一座丝绒小台子，挑中的那样东西放在聚光灯底下；右边一格一格的货架。
   什么都卖，贵得要命，所以按「买」不会直接扣钱：先把钱袋子前后的数摆出来，再按一次勾才算数。
   价钱、卖什么都在规则里（data/shop.js），这里只管摆。一页只画 20 格，东西再多也不卡。 */
import { h, openPanel, itemIcon, uiIcon, button, stepper, coins, num, tooltip, useCss, itemName, errText, sfx, frameURL, emptyState } from './core.js';
import { sheet2d, rays, reduceMotion } from './sheet2d.js';
import { lockText } from './info.js';

const PAGE = 20, W = 112, H = 84, TOP = 64;       // 一页几格；台子那张图多大、台面在第几行
/* 标签：图标是里头的一样东西。材料并进「野外」那一格，只有两样，不值得单开 */
const TABS = [
  { id: 'all', icon: null, label: '全部' },
  { id: 'seed', icon: 'seed_pumpkin', label: '种子', cats: ['seed'] },
  { id: 'crop', icon: 'corn', label: '作物', cats: ['crop'] },
  { id: 'fish', icon: 'goldfish', label: '鱼', cats: ['fish'] },
  { id: 'food', icon: 'pumpkin_pie', label: '菜', cats: ['food'] },
  { id: 'wild', icon: 'wood', label: '木头、石头、布', cats: ['forage', 'material'] },
  { id: 'gear', icon: 'sword_gold', label: '工具、剑、鞋', cats: ['gear'] },
  { id: 'cloth', icon: 'hat_straw', label: '衣服、帽子', cats: ['cloth'] },
  { id: 'furniture', icon: 'f_lamp', label: '家具', cats: ['furniture'] },
];

export default function register(ui, game) {
  useCss('tn-lux-css', new URL('./panels-lux.css?v=bd34a578ca6a', import.meta.url).href);
  const C = game.content, R = game.rules, still = reduceMotion();
  let goods = null, tab = 'all', q = '', page = 0, pick = null, n = 1;
  const rank = (id) => TABS.findIndex((t) => t.cats && t.cats.includes(C.ITEMS[id].cat));
  const all = () => goods || (goods = Object.keys(C.ITEMS).filter((id) => R.luxSells(id)).sort((a, b) => rank(a) - rank(b)));   // 一类挨着一类，类里头照原来的先后

  function list() {
    const k = q.trim(); if (k) return all().filter((id) => itemName(id).includes(k));   // 找东西的时候不管在哪个标签，全店一起找
    const t = TABS.find((x) => x.id === tab);
    return t && t.cats ? all().filter((id) => t.cats.includes(C.ITEMS[id].cat)) : all();
  }

  ui.registerPanel('lux', () => {
    let asking = false, buying = false, raf = 0, S = null, parts = null;
    if (!pick || !R.luxSells(pick)) pick = all().find((id) => R.luxTier(id) === 2) || all()[0];
    n = 1;
    const panel = openPanel({ name: 'lux', title: '无人小店', icon: 'lux:crown', width: 372, cls: 'tn-lx-panel', render, onClose: () => { cancelAnimationFrame(raf); raf = 0; } });
    panel.unsub.push(game.on('state', () => { if (parts && !buying) drawBuy(); }));
    return panel;

    function render(body) {
      cancelAnimationFrame(raf); raf = 0;
      const back = h('canvas', { class: 'tn-lx-cv', width: W, height: H, 'aria-hidden': 'true' }), front = h('canvas', { class: 'tn-lx-cv', width: W, height: H, 'aria-hidden': 'true' });
      const thing = h('span', { class: 'tn-lx-thing' }), stage = h('div', { class: 'tn-lx-stage' }, back, thing, front);
      const nameEl = h('b', { class: 'tn-lx-name' }), note = h('span', { class: 'tn-lx-note' }), foot = h('div', { class: 'tn-lx-buy' });
      const tabEl = h('div', { class: 'tn-lx-tabs', role: 'tablist' }), grid = h('div', { class: 'tn-lx-grid' }), pager = h('div', { class: 'tn-lx-pager' });
      const find = h('input', { class: 'tn-b-input tn-lx-find', type: 'text', maxlength: 8, placeholder: '找东西', value: q, 'aria-label': '找东西', dataset: { key: 'lux-find' } });
      find.addEventListener('input', () => { q = find.value; page = 0; drawShelf(); });
      find.addEventListener('keydown', (e) => { if (e.key === 'Escape' && q) { e.preventDefault(); q = find.value = ''; page = 0; drawShelf(); } e.stopPropagation(); });
      for (const t of TABS) {
        const b = h('button', { type: 'button', class: 'tn-lx-tab', role: 'tab', 'aria-label': t.label, dataset: { tab: t.id } }, t.icon ? itemIcon(t.icon) : uiIcon('lux:crown'));
        tooltip(b, t.label);
        b.addEventListener('click', () => { sfx('tab'); tab = t.id; q = find.value = ''; page = 0; drawShelf(); });
        tabEl.appendChild(b);
      }
      body.appendChild(h('div', { class: 'tn-lx' },
        h('div', { class: 'tn-lx-left' }, h('div', { class: 'tn-lx-frame' }, stage), h('div', { class: 'tn-lx-title' }, nameEl, note), foot),
        h('div', { class: 'tn-lx-right' }, h('div', { class: 'tn-lx-bar' }, tabEl, h('label', { class: 'tn-lx-search' }, uiIcon('search'), find)), grid, pager)));
      grid.addEventListener('wheel', (e) => { if (Math.abs(e.deltaY) < 4) return; e.preventDefault(); turn(e.deltaY > 0 ? 1 : -1); }, { passive: false });
      frameURL('lux', 'lux_frame').then((u) => { if (u) body.style.setProperty('--lxf', 'url("' + u + '")'); });
      parts = { back, front, thing, stage, nameEl, note, foot, tabEl, grid, pager };
      sheet2d('lux').then((s) => { S = s; drawStage(); });
      drawShelf(); drawPick();
    }

    // ------------------------------------------------------------ 货架
    let turned = 0;
    function turn(d) {
      const pages = Math.max(1, Math.ceil(list().length / PAGE)), to = Math.max(0, Math.min(pages - 1, page + d));
      if (to === page || performance.now() - turned < 160) return;       // 滚轮一拨会来一串
      turned = performance.now(); page = to; sfx('tab'); drawShelf();
    }
    function drawShelf() {
      const { grid, pager, tabEl } = parts, l = list(), pages = Math.max(1, Math.ceil(l.length / PAGE)), have = game.state.coins || 0;
      page = Math.max(0, Math.min(pages - 1, page));
      for (const b of tabEl.children) { const on = !q.trim() && b.dataset.tab === tab; b.classList.toggle('on', on); b.setAttribute('aria-selected', on ? 'true' : 'false'); }
      grid.textContent = ''; pager.textContent = '';
      if (!l.length) grid.appendChild(h('div', { class: 'tn-lx-none' }, emptyState('没有这样东西', 'search')));
      for (const id of l.slice(page * PAGE, page * PAGE + PAGE)) {
        const p = R.luxPrice(id), b = h('button', { type: 'button', class: ['tn-lx-cell', 't' + R.luxTier(id), id === pick && 'on', p > have && 'far'], 'aria-label': itemName(id) + '，' + num(p) + ' 铜板', dataset: { item: id } }, itemIcon(id), h('span', { class: 'tn-lx-p tn-num' }, num(p)));
        tooltip(b, itemName(id));
        b.addEventListener('click', () => { if (buying) return; sfx('click'); if (pick !== id) { pick = id; n = 1; } asking = false; for (const x of grid.children) x.classList.toggle('on', x === b); drawPick(); });
        grid.appendChild(b);
      }
      if (pages > 1) {
        const go = (d, icon, label) => { const b = h('button', { type: 'button', class: 'tn-lx-turn', 'aria-label': label, disabled: page + d < 0 || page + d >= pages }, uiIcon(icon)); b.addEventListener('click', () => { turned = 0; turn(d); }); return b; };
        const dots = h('span', { class: 'tn-lx-dots' }); for (let i = 0; i < pages; i++) { const b = h('button', { type: 'button', class: i === page ? 'on' : '', 'aria-label': '第 ' + (i + 1) + ' 页' }); b.addEventListener('click', () => { if (i !== page) { page = i; sfx('tab'); drawShelf(); } }); dots.appendChild(b); }
        pager.append(go(-1, 'arrow_l', '上一页'), dots, go(1, 'arrow_r', '下一页'));
      }
    }

    // ------------------------------------------------------------ 台子
    function drawPick() {
      const { thing, nameEl, note } = parts, it = C.ITEMS[pick], now = game.now();
      thing.textContent = ''; thing.appendChild(itemIcon(pick)); thing.className = 'tn-lx-thing in t' + R.luxTier(pick);
      nameEl.textContent = itemName(pick);
      note.textContent = '';
      /* 花大钱之前该知道的：这粒种子自己现在种不种得了 */
      const lock = it.cat === 'seed' ? lockText(game, pick, true) : '';
      if (lock) note.append(uiIcon('lock'), lock);
      else if (it.cat === 'seed' && !R.plantable(pick, now, game.state)) note.append(uiIcon(R.time.season(now)), '这一季种不了');
      drawStage(); drawBuy();
    }
    function drawStage(k) {                                    // k：买到以后那圈光转到哪儿了（0–1），平时没有
      if (!S || !S.ok || !parts) return;
      const g = parts.back.getContext('2d'); g.clearRect(0, 0, W, H); S.draw(g, 'lux_stage', 0, 0);
      const tier = R.luxTier(pick);
      if (k !== undefined) { g.save(); g.globalAlpha = Math.min(1, (1 - k) * 2.5); rays(g, W, TOP - 1, 56, 40, tier === 2 ? 14 : 10, k * 2, 30 + k * 40, tier === 2 ? ['#FFF3C4', '#F6C244', '#F6C24499', '#F6C24433'] : ['#FFF3C4', '#FFE2A8AA', '#FFE2A833']); g.restore(); }
    }
    function drawBuy() {
      const { foot } = parts, s = game.state, have = s.coins || 0, price = R.luxPrice(pick), max = Math.max(1, Math.min(99, Math.floor(have / price)));
      n = Math.max(1, Math.min(n, max)); const sum = price * n, short = sum - have, own = (s.inv && s.inv[pick]) || 0;
      if (short > 0) asking = false;
      foot.textContent = '';
      if (asking) {                                             // 第二步：钱袋子从多少变成多少，看清楚了再按勾
        foot.append(
          h('div', { class: 'tn-lx-sure' }, h('span', { class: 'tn-lx-x' }, itemIcon(pick), h('b', { class: 'tn-num' }, '×' + n)), h('div', { class: 'tn-lx-from' }, coins(have), h('span', { class: 'tn-lx-minus tn-num' }, '−' + num(sum)), h('i', { class: 'tn-lx-rule' }), coins(have - sum))),
          h('div', { class: 'tn-lx-two' }, button({ icon: 'close', title: '不买了', tip: false, kind: 'plain', onClick: () => { asking = false; drawBuy(); } }), button({ icon: 'check', label: '就买它', class: 'tn-lx-yes', sound: 'tick', onClick: buy })));
        const y = foot.querySelector('.tn-lx-yes'); if (y) y.focus({ preventScroll: true });
        return;
      }
      const total = h('span', { class: ['tn-lx-sum', short > 0 && 'no'] }, coins(sum));
      const st = stepper({ min: 1, max, value: n, onChange: (v) => { n = v; const t = R.luxPrice(pick) * n; total.textContent = ''; total.appendChild(coins(t)); } });
      const b = button({ label: '买', icon: 'lux:crown', class: 'tn-lx-go', disabled: short > 0, onClick: () => { asking = true; drawBuy(); } });
      foot.append(total,
        h('div', { class: 'tn-lx-line' }, st, h('span', { class: 'tn-gap' }), own ? tooltip(h('span', { class: 'tn-lx-own' }, uiIcon('bag'), h('b', { class: 'tn-num' }, num(own))), '背包里有几个') : null),
        short > 0 ? h('div', { class: 'tn-lx-short' }, '还差', coins(short)) : b);
    }

    // ------------------------------------------------------------ 买
    async function buy() {
      if (buying) return; buying = true;
      const id = pick, k = n, r = await game.act({ type: 'lux_buy', item: id, n: k, price: R.luxPrice(id) });
      asking = false;
      if (!parts || !parts.stage.isConnected) { buying = false; return; }
      if (!r || !r.ok) { buying = false; sfx('bad'); ui.toast(errText(r, '没买成，再试一次'), 'bad'); drawShelf(); drawPick(); return; }
      parts.foot.textContent = ''; parts.foot.appendChild(h('div', { class: 'tn-lx-got' }, uiIcon('bag'), h('b', { class: 'tn-num' }, '+' + k)));
      await show(id); buying = false;
      if (parts && parts.stage.isConnected) { drawShelf(); drawPick(); }
    }
    /* 投币：铜板一枚枚掉进台子里 → 灯一亮、东西往上一蹦、光转一圈，金星子落下来 */
    function show(id) {
      const { front, thing } = parts, g = front.getContext('2d'), rare = R.luxTier(id), COINS = still ? 0 : 5 + rare * 3, DROP = 70, FALL = 340, T1 = still ? 0 : COINS * DROP + FALL, T2 = still ? 500 : 1100;
      sfx('coin');
      return Promise.all([sheet2d('ui_icons'), sheet2d('lux')]).then(([I]) => new Promise((done) => {
        const t0 = performance.now(), bits = []; let last = t0, landed = 0, open = false;
        const drop = Array.from({ length: COINS }, (_, i) => ({ at: i * DROP, x: 56 + ((i * 37) % 23) - 11 }));
        const step = (now) => {
          raf = 0; if (!front.isConnected) return done();
          const t = now - t0, dt = Math.min(0.05, (now - last) / 1000); last = now; g.clearRect(0, 0, W, H);
          let down = 0;
          for (const c of drop) { const k = (t - c.at) / FALL; if (k < 0) continue; if (k >= 1) { down++; continue; } I.draw(g, 'icon_coin', c.x - 8, -16 + (TOP + 4) * k * k, { flip: ((k * 8) | 0) % 2 === 1 }); }
          if (down > landed) { landed = down; sfx('tick'); for (let i = 0; i < 4; i++) bits.push(bit(56 + (i - 1.5) * 8, TOP + 2, (i - 1.5) * 22, -40)); }
          if (t >= T1 && !open) { open = true; thing.className = 'tn-lx-thing win t' + rare; sfx(rare === 2 ? 'crown' : 'star'); if (!still) for (let i = 0; i < 18 + rare * 10; i++) { const a = (i / (18 + rare * 10)) * Math.PI * 2; bits.push(bit(56, 40, Math.cos(a) * (50 + (i % 4) * 14), Math.sin(a) * 46 - 26)); } }
          if (open && !still) drawStage(Math.min(1, (t - T1) / T2));
          for (let i = bits.length - 1; i >= 0; i--) {
            const b = bits[i]; b.t += dt; if (b.t > b.life) { bits.splice(i, 1); continue; }
            b.vy += 90 * dt; b.x += b.vx * dt; b.y += b.vy * dt; const x = Math.round(b.x), y = Math.round(b.y), big = b.t < b.life * 0.5;
            g.fillStyle = big ? '#FFF3C4' : '#F6C244'; g.fillRect(x, y, 1, 1); if (big) { g.fillStyle = '#F6C244'; g.fillRect(x - 1, y, 1, 1); g.fillRect(x + 1, y, 1, 1); g.fillRect(x, y - 1, 1, 1); g.fillRect(x, y + 1, 1, 1); }
          }
          if (t < T1 + T2) raf = requestAnimationFrame(step); else { g.clearRect(0, 0, W, H); drawStage(); done(); }
        };
        raf = requestAnimationFrame(step);
      }));
    }
    function bit(x, y, vx, vy) { return { x, y, vx, vy, t: 0, life: 0.45 + Math.random() * 0.5 }; }
  });
}
