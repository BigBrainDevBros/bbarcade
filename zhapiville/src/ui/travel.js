/* 电车站和摊位。
   - 'tram'：一张线路图。全服广场、自己的城、别的城，一站一行；你在哪一站就画一节小电车。上车前先关面板再调 game.world.travel。
   - 'stall'（参数 { slot }）：空摊位 → 租；自己的 → 还剩多久、我的挂单；别人的 → 这个人的货，直接能买。 */
import { h, openPanel, itemIcon, uiIcon, propIcon, frameURL, button, stepper, badge, divider, itemName, tooltip, coins, num, sfx, currentPanel, avatar, timeLeft, loadingState, errorState, emptyState, errText } from './core.js';
import { cssV2 } from './info.js';

export default function register(ui, game) {
  cssV2();
  registerTram(ui, game);
  registerStall(ui, game);
}

// ===================================================================== 电车站
function registerTram(ui, game) {
  const st = { status: 'idle', towns: [] };
  let going = false;

  ui.registerPanel('tram', () => {
    going = false;
    const p = openPanel({ name: 'tram', title: '电车站', icon: 'tram', width: 250, live: true, cls: 'tn-v-tram', render });
    load();
    return p;
  });
  async function load() {
    if (st.status !== 'ok') st.status = 'loading';
    rerender();
    try { st.towns = (await game.backend.town.list()) || []; st.status = 'ok'; }
    catch (e) { st.status = 'err'; }
    rerender();
  }
  function rerender() { const p = currentPanel(); if (p && p.name === 'tram') p.rerender(); }

  function render(body) {
    const C = game.content, s = game.state, w = game.world || {};
    const fare = (C.ECON && C.ECON.tramFare) || 2;
    const view = w.view || { town: s.town, visiting: false };
    const here = w.scene === 'plaza' ? 'plaza' : w.scene === 'road' ? '' : (view.town || s.town);   /* 在镇外的大路上：哪一站都不是 */
    const tn = (id) => (C.townName ? C.townName(id) : id);

    // 顶上：一节电车停在站台上 + 车票价
    body.appendChild(h('div', { class: 'tn-v-tramhero' },
      h('div', { class: 'tn-v-tramart' }, propIcon('tram'), rail()),
      h('div', { class: 'tn-v-ticket' }, uiIcon('tram'), h('span', null, '车票'), coins(fare), h('span', { class: 'tn-muted tn-small' }, '去哪儿都一样')),
    ));

    // 线路图
    const stops = [
      { id: 'plaza', name: '全服广场', sub: '摊位和交易行大厅，各镇玩家碰头的地方', icon: 'stall', go: { to: 'plaza' } },
      { id: s.town, name: tn(s.town), sub: '我住的镇', icon: 'home', go: { to: 'back' }, mine: true },
    ];
    if (st.status === 'ok') for (const t of st.towns) if (t.id !== s.town) stops.push({ id: t.id, name: t.name || tn(t.id), sub: '住着 ' + (t.pop || 0) + ' 位玩家 · 能串门、帮浇水', icon: 'friends', go: { to: 'town', town: t.id } });

    const line = h('div', { class: 'tn-v-line' });
    for (const stop of stops) {
      const atHere = stop.id === here;
      let act;
      if (atHere) act = h('span', { class: 'tn-v-here' }, uiIcon('user'), '你在这儿');
      else {
        const poor = s.coins < fare;
        act = button({ label: '', small: true, disabled: poor || going, onClick: () => ride(stop) });
        act.textContent = '';
        if (poor) act.append(h('span', { class: 'tn-btn-t' }, '还差 ' + (fare - s.coins)));
        else act.append(h('span', { class: 'tn-btn-t' }, '上车'));
      }
      line.appendChild(h('div', { class: ['tn-v-stop', atHere && 'here', stop.mine && 'mine'], dataset: { key: 'stop:' + stop.id } },
        h('span', { class: 'tn-v-dot', 'aria-hidden': 'true' }, atHere ? uiIcon('tram') : h('i')),
        h('div', { class: 'tn-card tn-v-stopcard' },
          h('span', { class: 'tn-inset tn-v-stopico' }, uiIcon(stop.icon)),
          h('div', { class: 'tn-col' }, h('div', { class: 'tn-row' }, h('span', { class: 'tn-name' }, stop.name), stop.mine ? badge('我家') : null), h('span', { class: 'tn-muted tn-small' }, stop.sub)),
          act)));
    }
    if (st.status === 'loading' || st.status === 'idle') line.appendChild(h('div', { class: 'tn-v-stop more' }, h('span', { class: 'tn-v-dot' }, h('i')), loadingState('正在查别的镇…')));
    else if (st.status === 'err') line.appendChild(h('div', { class: 'tn-v-stop more' }, h('span', { class: 'tn-v-dot' }, h('i')), errorState('没查到别的镇', () => load())));
    // 别的城只有住了玩家才会出现在线路上：一座都没有时照实说一句
    else if (!st.towns.some((t) => t.id !== s.town)) line.appendChild(h('div', { class: 'tn-v-stop more' }, h('span', { class: 'tn-v-dot' }, h('i')), h('p', { class: 'tn-hint-line tn-v-nostop' }, uiIcon('friends'), '别的镇还没有玩家住下，线路上先只有这两站。')));
    body.appendChild(line);
  }

  // 铁轨：terrain.png 里的 tram_track 一格，抠出来横向平铺
  function rail() {
    const el = h('i', { class: 'tn-v-rail', 'aria-hidden': 'true' });
    frameURL('terrain', 'tram_track').then((u) => { if (u) { el.style.backgroundImage = 'url("' + u + '")'; el.classList.add('on'); } });
    return el;
  }

  async function ride(stop) {
    if (going) return;
    going = true;
    ui.close();
    try { await game.world.travel(stop.go); } catch (e) { console.warn('[ui] 坐车出错', e); }
    going = false;
  }
}

// ===================================================================== 摊位
function registerStall(ui, game) {
  const st = { slot: 0, status: 'idle', row: null, goods: [], mine: [], qty: new Map(), busy: false, gen: 0 };
  const M = () => game.backend.market;

  ui.registerPanel('stall', (params = {}) => {
    st.slot = Number.isInteger(params.slot) ? params.slot : 0;
    st.status = 'loading'; st.row = null; st.goods = []; st.mine = []; st.qty.clear();
    const p = openPanel({ name: 'stall', title: (st.slot + 1) + ' 号摊位', icon: 'stall', width: 260, cls: 'tn-v-stall', render });
    load();
    return p;
  });
  function rerender() { const p = currentPanel(); if (p && p.name === 'stall') p.rerender(); }

  async function load() {
    const my = ++st.gen;
    try {
      const rows = (await game.backend.stalls.list()) || [];
      if (my !== st.gen) return;
      st.all = rows;
      st.row = rows.find((r) => r.slot === st.slot) || { slot: st.slot, uid: null };
      if (st.row.uid && st.row.mine) st.mine = (await M().mine()) || [];
      else if (st.row.uid) st.goods = ((await M().search({ seller: st.row.uid })) || {}).rows || [];
      if (my !== st.gen) return;
      st.status = 'ok';
    } catch (e) { if (my === st.gen) st.status = 'err'; }
    rerender();
  }

  function render(body, panel) {
    if (st.status === 'loading') { body.appendChild(loadingState('去看看摊位…')); return; }
    if (st.status === 'err') { body.appendChild(errorState('没看清这个摊位，等会儿再试', () => { st.status = 'loading'; rerender(); load(); })); return; }
    const r = st.row;
    if (!r.uid) return renderEmpty(body);
    if (r.mine) { panel.setTitle('我的摊位'); return renderMine(body); }
    panel.setTitle(r.name + '的摊位');
    return renderOther(body);
  }

  function hero(frame, extra) {
    return h('div', { class: 'tn-inset tn-v-stallart' }, propIcon(frame), h('b', { class: 'tn-v-slotno tn-num' }, String(st.slot + 1)), extra || null);
  }
  const frameOf = () => 'stall_' + 'abc'[st.slot % 3];

  function renderEmpty(body) {
    const C = game.content, s = game.state, now = game.now();
    const rent = (C.ECON && C.ECON.stallRent) || 150;
    const until = game.rules.time.dayStart(now) + 86400000;
    const other = (st.all || []).find((x) => x.mine);
    const lines = [
      ['fee', h('span', null, '租着摊位，交易行卖东西', h('b', { class: 'tn-good' }, '不收手续费'), '（平常收 5%）')],
      ['market', h('span', null, '你在交易行挂的货，就摆在这个摊位上')],
      ['clock', h('span', null, '租到明早 4 点（还有 ' + timeLeft(until - now) + '）')],
    ];
    const go = button({ label: '', sound: 'coin', onClick: rentIt });
    go.textContent = '';
    if (other) go.setDisabled(true, '你已经租着 ' + (other.slot + 1) + ' 号了');
    else if (s.coins < rent) go.setDisabled(true, '还差 ' + num(rent - s.coins) + ' 铜板');
    else if (st.busy) go.setDisabled(true, '正在租…');
    else go.append(h('span', { class: 'tn-btn-t' }, '租下来 ·'), coins(rent));
    body.appendChild(h('div', { class: 'tn-v-stallhead' }, hero('stall_empty'),
      h('div', { class: 'tn-col tn-v-stallinfo' }, h('b', { class: 'tn-v-big' }, '空着，可以租'), h('span', { class: 'tn-muted tn-small' }, '一天 ' + num(rent) + ' 铜板，一人一个'))));
    body.appendChild(h('div', { class: 'tn-v-perks' }, lines.map(([ic, t]) => h('div', { class: 'tn-v-perk' }, uiIcon(ic), t))));
    body.appendChild(h('div', { class: 'tn-v-cta' }, go));
  }

  async function rentIt() {
    if (st.busy) return;
    st.busy = true; rerender();
    let r;
    try { r = await game.backend.stalls.rent(st.slot); } catch (e) { r = { ok: false, error: { msg: '没连上，等会儿再试' } }; }
    st.busy = false;
    if (r && r.ok) {
      sfx('coin'); ui.toast('租下来了！今天在交易行卖东西不收手续费', 'good');
      try { game.world.refresh(); } catch (e) { /* 世界没准备好 */ }
      st.status = 'loading'; rerender(); load();
    } else { ui.toast(errText(r, '没租成'), 'bad'); rerender(); }
  }

  function renderMine(body) {
    const now = game.now(), r = st.row;
    body.appendChild(h('div', { class: 'tn-v-stallhead' }, hero(frameOf()),
      h('div', { class: 'tn-col tn-v-stallinfo' },
        h('b', { class: 'tn-v-big' }, '我的摊位'),
        h('span', { class: 'tn-small tn-row tn-v-left' }, uiIcon('clock'), '还剩 ' + timeLeft((r.until || 0) - now)),
        h('span', { class: 'tn-small tn-row tn-good' }, uiIcon('fee'), '今天卖东西不收手续费'))));
    body.appendChild(h('div', { class: 'tn-shop-sub' }, '摆着的货', st.mine.length ? h('span', { class: 'tn-num' }, st.mine.length + ' 样') : null, divider()));
    if (!st.mine.length) body.appendChild(emptyState('摊位上还空着。去交易行挂几样东西，就摆在这儿了。', 'stall'));
    else {
      const grid = h('div', { class: 'tn-v-goods' });
      for (const x of st.mine) {
        const g = h('div', { class: 'tn-slot tn-v-good' }, itemIcon(x.item), h('span', { class: 'tn-n tn-num' }, String(x.qty)));
        tooltip(g, itemName(x.item) + ' · 一个 ' + num(x.price));
        grid.appendChild(g);
      }
      body.appendChild(grid);
    }
    body.appendChild(h('div', { class: 'tn-v-cta tn-row' },
      button({ label: '去挂货', icon: 'coin', onClick: () => ui.open('market', { tab: 'sell' }) }),
      button({ label: '管理挂单', icon: 'market', kind: 'plain', onClick: () => ui.open('market', { tab: 'mine' }) })));
  }

  function renderOther(body) {
    const r = st.row, now = game.now();
    body.appendChild(h('div', { class: 'tn-v-stallhead' }, hero(frameOf(), h('span', { class: 'tn-v-owner' }, avatar(r.look))),
      h('div', { class: 'tn-col tn-v-stallinfo' },
        h('b', { class: 'tn-v-big' }, r.name),
        h('span', { class: 'tn-muted tn-small' }, st.goods.length ? '摊上摆着 ' + st.goods.length + ' 样货' : '今天还没摆货'),
        r.until ? h('span', { class: 'tn-muted tn-small tn-row' }, uiIcon('clock'), '摆到明早 4 点') : null)));
    if (!st.goods.length) { body.appendChild(emptyState(r.name + '还没往摊上摆东西，过会儿再来看看', 'stall')); return; }
    const list = h('div', { class: 'tn-b-list tn-v-buylist' });
    for (const x of st.goods) list.appendChild(buyRow(x));
    body.appendChild(list);
    body.appendChild(h('div', { class: 'tn-b-center' }, button({ label: '在交易行里看', kind: 'plain', small: true, icon: 'market', onClick: () => ui.open('market', { tab: 'buy', seller: r.uid, sellerName: r.name }) })));
  }

  function buyRow(x) {
    const s = game.state;
    const afford = Math.floor(s.coins / x.price);
    const max = Math.max(1, Math.min(x.qty, afford, 99));
    const n = Math.min(st.qty.get(x.id) || 1, max);
    const btn = button({ label: '', sound: 'buy' });
    const step = stepper({ min: 1, max, value: n, onChange: (v) => { st.qty.set(x.id, v); label(v); } });
    function label(v) {
      btn.textContent = '';
      if (afford < 1) { btn.disabled = true; btn.append(h('span', { class: 'tn-btn-t' }, '还差 ' + num(x.price - s.coins))); return; }
      btn.disabled = st.busy;
      btn.append(h('span', { class: 'tn-btn-t' }, '买 ·'), coins(x.price * v));
    }
    label(n);
    if (afford < 1) step.classList.add('tn-b-hide');
    btn.addEventListener('click', async () => {
      if (btn.disabled || st.busy) return;
      const k = step.value;
      st.busy = true; btn.disabled = true;
      let res;
      try { res = await M().buy(x.id, k); } catch (e) { res = { ok: false, error: { msg: '没连上，等会儿再试' } }; }
      st.busy = false;
      if (res && res.ok) {
        sfx('buy'); ui.toast('买到了 ' + itemName(x.item) + ' ×' + k, 'good');
        x.qty -= k; st.qty.delete(x.id);
        if (x.qty <= 0) st.goods = st.goods.filter((g) => g !== x);
        try { game.world.refresh(); } catch (e) { /* 不管 */ }
      } else ui.toast(errText(res, '没买成'), 'bad');
      rerender();
    });
    return h('div', { class: 'tn-card tn-b-row', dataset: { key: 'sg:' + x.id } },
      h('div', { class: 'tn-inset' }, itemIcon(x.item), h('span', { class: 'tn-b-qty tn-num' }, '×' + x.qty)),
      h('div', { class: 'tn-col' }, h('span', { class: 'tn-name' }, itemName(x.item)), h('span', { class: 'tn-muted tn-small tn-row' }, '一个', coins(x.price))),
      h('div', { class: 'tn-b-act' }, step, btn),
    );
  }
}
