/* 专精和工作台。
   - 'crafts' 选专精：七门手艺七张徽章卡，选两门。第一次免费；以后每换掉一门 500 铜板，一天一次（动作 set_crafts）。
   - 'craft' 工作台（参数 { by: 'wood' | 'tailor' }）：和灶台一套样子。没精通这门时整页锁着，告诉玩家去选专精或者去交易行买。
   - 体验日里：选专精顶上说“今天都开着，现在选就提前结束体验日”；工作台顶上一行“体验日”。
   每张手艺卡画两排东西：精通后做得出什么、没精通也做得出什么；鼠标停上去有一句话（文字在 info.js 的 CRAFT_INFO）。 */
import { h, openPanel, itemIcon, uiIcon, propIcon, button, stepper, badge, divider, itemName, tooltip, coins, num, sfx, currentPanel, avatar } from './core.js';
import { upgradeStrip } from './level.js';
import { cssV2, KINDS, craftInfo, BENCH, itemUse, runText, trialOn, trialLine } from './info.js';

export default function register(ui, game) {
  cssV2();
  registerCrafts(ui, game);
  registerBench(ui, game);
}

// ===================================================================== 选专精
function registerCrafts(ui, game) {
  let draft = [];
  let busy = false;

  ui.registerPanel('crafts', () => {
    draft = (game.state.crafts || []).slice();
    return openPanel({ name: 'crafts', title: (game.state.crafts || []).length >= 2 ? '我的手艺' : '选两门手艺', icon: 'star', width: 300, live: true, cls: 'tn-v-crafts', render });
  });

  function render(body) {
    const C = game.content, s = game.state, R = game.rules;
    const old = s.crafts || [];
    const max = (C.MASTERY && C.MASTERY.max) || 2;
    const fee = (C.MASTERY && C.MASTERY.changeFee) || 500;
    const today = R.time.dayIndex(game.now());

    const trial = trialOn(game);
    if (trial) body.appendChild(trialLine(game, '今天每门都算你精通。选好两门，体验日就提前结束。'));
    else body.appendChild(h('p', { class: 'tn-hint-line' }, uiIcon('star'),
      old.length < max ? '每人精通两门。精通了能做那一行的好东西，没精通的也能做点简单的。' : '你精通 ' + old.map((k) => C.CRAFT_KINDS[k].name).join('、') + '。想换的话，每换一门 ' + num(fee) + ' 铜板。'));

    // 职业升级：选好了手艺才有得升；体验日里先不提
    if (!trial && (old.length || R.upPoints(s).left)) body.appendChild(upgradeStrip(ui, game, rerender));

    const grid = h('div', { class: 'tn-v-cgrid' });
    for (const k of KINDS) grid.appendChild(card(k, old));
    // 第六格：规矩说明，顺便把两列排满
    grid.appendChild(h('div', { class: 'tn-card tn-v-crule' },
      h('div', { class: 'tn-v-crule-row' }, uiIcon('gift'), h('span', null, '第一次选', h('b', { class: 'tn-good' }, '免费'))),
      trial ? h('div', { class: 'tn-v-crule-row' }, uiIcon('star'), h('span', null, '体验日在 ', h('b', { class: 'tn-num' }, '04:00'), ' 结束')) : null,
      h('div', { class: 'tn-v-crule-row' }, uiIcon('coin'), h('span', null, '以后换一门 ', h('b', { class: 'tn-num' }, num(fee)), ' 铜板')),
      h('div', { class: 'tn-v-crule-row' }, uiIcon('clock'), h('span', null, '一天只能换一次')),
      h('div', { class: 'tn-v-crule-row' }, uiIcon('sprout'), h('span', null, '种下去的照样能收')),
    ));
    body.appendChild(grid);

    // ---------------- 底部：选好的两门 + 确定
    const removed = old.filter((k) => !draft.includes(k));
    const cost = removed.length * fee;
    const same = draft.length === old.length && draft.every((k) => old.includes(k));
    const changedToday = removed.length > 0 && s.craftsDay === today;
    const picks = h('div', { class: 'tn-v-picks' });
    for (let i = 0; i < max; i++) {
      const k = draft[i];
      const sl = h('span', { class: ['tn-slot', 'tn-v-pick', k && 'on'] }, k ? uiIcon(craftInfo(k).icon) : h('b', { class: 'tn-v-q' }, '?'));
      if (k) tooltip(sl, C.CRAFT_KINDS[k].name);
      picks.appendChild(sl);
      if (i < max - 1) picks.appendChild(h('b', { class: 'tn-v-plus' }, '+'));
    }
    let label, dis = false;
    if (busy) { label = '正在拜师…'; dis = true; }
    else if (draft.length < max) { label = '还要再选 ' + (max - draft.length) + ' 门'; dis = true; }
    else if (same) { label = '现在就是这两门'; dis = true; }
    else if (changedToday) { label = '今天换过了，明天再来'; dis = true; }
    else if (cost > s.coins) { label = '还差 ' + num(cost - s.coins) + ' 铜板'; dis = true; }
    const go = button({ label: '', sound: 'buy', disabled: dis, onClick: confirm });
    go.textContent = '';
    if (dis) go.append(h('span', { class: 'tn-btn-t' }, label));
    else if (cost) go.append(h('span', { class: 'tn-btn-t' }, '就换这两门 ·'), coins(cost));
    else go.append(uiIcon('check'), h('span', { class: 'tn-btn-t' }, '就这两门 · 免费'));
    body.appendChild(h('div', { class: 'tn-v-foot' }, h('span', { class: 'tn-muted tn-small tn-v-footl' }, '选好了'), picks, h('span', { class: 'tn-gap' }), go));

    async function confirm() {
      if (busy) return;
      busy = true; rerender();
      const r = await game.act({ type: 'set_crafts', crafts: draft.slice() });
      busy = false;
      if (r.ok) {
        sfx('coin');
        ui.toast('精通了' + draft.map((k) => C.CRAFT_KINDS[k].name).join('和') + '！' + (trial ? '体验日结束，好好干' : ''), 'good');
        ui.close();
      } else rerender();
    }
  }

  function card(k, old) {
    const C = game.content, info = craftInfo(k);
    const on = draft.includes(k), had = old.includes(k);
    const el = h('button', { type: 'button', class: ['tn-card', 'tn-v-ccard', on && 'on'], 'aria-pressed': on ? 'true' : 'false', dataset: { key: 'craft:' + k } },
      h('div', { class: 'tn-v-chead' },
        h('span', { class: 'tn-inset tn-v-cbadge' }, uiIcon(info.icon)),
        h('div', { class: 'tn-row' }, h('span', { class: 'tn-name' }, C.CRAFT_KINDS[k].name), h('span', { class: 'tn-gap' }), had ? badge('已精通') : null)),
      // 精通了做得出什么 / 没精通也做得出什么：各一排图，一句话在提示里
      goods('yes', '精通', info.show, info.yes),
      goods('no', '平时', info.basic || [], info.no),
      h('span', { class: 'tn-v-ctick', 'aria-hidden': 'true' }, uiIcon(on ? 'check' : 'plus')),
    );
    el.addEventListener('click', () => {
      sfx('click');
      if (on) draft = draft.filter((x) => x !== k);
      else { draft.push(k); if (draft.length > 2) draft.shift(); }
      rerender();
    });
    return el;
  }
  function goods(cls, word, ids, tip) {
    const row = h('div', { class: ['tn-v-cgoods', cls] }, h('b', { class: 'tn-v-ctag' }, word),
      ids.length ? ids.map((id) => h('span', { class: 'tn-v-cshowi' }, itemIcon(id))) : [h('span', { class: 'tn-v-cshowi' }, uiIcon('market')), h('span', { class: 'tn-small' }, '找人买')]);
    tooltip(row, (cls === 'yes' ? '精通后：' : '没精通：') + tip);
    return row;
  }
  function rerender() { const p = currentPanel(); if (p && p.name === 'crafts') p.rerender(); }
}

// ===================================================================== 工作台
function registerBench(ui, game) {
  const qty = new Map();
  let busy = false;
  let by = 'wood';

  ui.registerPanel('craft', (params = {}) => {
    by = params.by === 'tailor' ? 'tailor' : 'wood';
    qty.clear();
    return openPanel({ name: 'craft', title: BENCH[by].title, icon: craftInfo(by).icon, width: 280, live: true, cls: 'tn-v-bench tn-b-cook', render });
  });

  // 这一门的配方按用处分组：工具 / 材料 / 衣服 / 帽子 / 家具
  function groups() {
    const C = game.content;
    const ids = Object.keys(C.CRAFTS).filter((id) => C.CRAFTS[id].by === by);
    const of = (id) => { const it = C.ITEMS[C.CRAFTS[id].out.id] || {}; return it.weapon ? 'weapon' : it.shoe ? 'shoe' : it.cat === 'gear' ? 'gear' : it.cat === 'material' ? 'material' : it.cat === 'furniture' ? 'furniture' : it.slot === 'hat' ? 'hat' : 'cloth'; };
    const order = [['weapon', '剑'], ['shoe', '跑鞋'], ['material', '先做材料'], ['gear', '工具'], ['cloth', '衣服'], ['hat', '帽子'], ['furniture', '家具']];
    return order.map(([g, label]) => [label, ids.filter((id) => of(id) === g)]).filter(([, l]) => l.length);
  }

  function render(body) {
    const C = game.content, s = game.state, R = game.rules;
    const kname = C.craftSkill ? C.craftSkill(by) : C.CRAFT_KINDS[by].name;
    if (!R.masters(s, by, game.now())) return renderLocked(body, kname);

    const tl = trialLine(game, '今天不用精通' + kname + '也能做，做一件试试。');
    if (tl) body.appendChild(tl);
    body.appendChild(h('p', { class: 'tn-hint-line' }, uiIcon(craftInfo(by).icon),
      by === 'wood' ? '木剑、木屐只要木头草茎；再往上要野外挖的矿和怪身上掉的料。工具家具也在这里做，做好的都能挂交易行卖。'
        : '先把棉花纺成布、草茎搓成线，再做衣服。做好的东西也能挂交易行卖。'));
    for (const [label, ids] of groups()) {
      body.appendChild(h('div', { class: 'tn-shop-sub' }, label, NOTE[label] ? h('span', { class: 'tn-v-subnote' }, NOTE[label]) : null, divider()));
      const grid = h('div', { class: 'tn-grid2' });
      for (const id of ids) grid.appendChild(card(id));
      body.appendChild(grid);
    }
  }

  // 一类东西共用的那句话，只在小标题上说一次
  const NOTE = { 剑: '背包里有就自动用最好的', 跑鞋: '背包里有就穿着，按住 Shift 跑', 衣服: '穿上就解锁，衣柜里随时换', 帽子: '穿上就解锁，衣柜里随时换', 家具: '回家摆上' };

  // 没精通：整页锁着
  function renderLocked(body, kname) {
    const C = game.content;
    body.appendChild(h('div', { class: 'tn-card tn-v-locked' },
      h('div', { class: 'tn-inset tn-v-lockart' }, propIcon(BENCH[by].prop), h('span', { class: 'tn-v-lockbadge' }, uiIcon('lock'))),
      h('div', { class: 'tn-col tn-v-lockcol' },
        h('b', { class: 'tn-v-locktitle' }, '要精通' + kname + '才能做'),
        h('span', { class: 'tn-muted' }, '或者去交易行找' + C.CRAFT_KINDS[by].name.replace(/师$/, '') + '师傅买现成的。'),
        h('div', { class: 'tn-row tn-v-lockbtns' },
          button({ label: '去选专精', icon: craftInfo(by).icon, onClick: () => ui.open('crafts') }),
          button({ label: '去交易行', icon: 'market', kind: 'plain', onClick: () => ui.open('market', { tab: 'buy', cat: by === 'wood' ? 'gear' : 'cloth' }) }))),
    ));
    body.appendChild(h('div', { class: 'tn-shop-sub' }, C.CRAFT_KINDS[by].name.replace(/师$/, '') + '师傅能做这些', divider()));
    const grid = h('div', { class: 'tn-v-preview' });
    for (const [, ids] of groups()) for (const id of ids) {
      const out = C.CRAFTS[id].out.id;
      const sl = h('span', { class: 'tn-slot tn-v-pv' }, itemIcon(out));
      tooltip(sl, itemName(out) + ' · 要精通' + kname);
      grid.appendChild(sl);
    }
    body.appendChild(grid);
  }

  function card(id) {
    const C = game.content, R = game.rules, s = game.state, r = C.CRAFTS[id], out = r.out.id;
    const can1 = R.canCraft(s, id, 1).ok;
    let max = 0;
    if (can1) { max = 1; while (max < 99 && R.canCraft(s, id, max + 1).ok) max++; }
    const n = Math.min(qty.get(id) || 1, Math.max(1, max));
    const btn = button({ label: '', sound: 'cook' });
    const st = can1 ? stepper({ min: 1, max, value: n, onChange: (v) => { qty.set(id, v); label(v); } }) : null;
    const ins = h('div', { class: 'tn-b-ins' });
    for (const q of r.in) {
      const got = s.inv[q.id] || 0, need = R.needOf(s, r, q), enough = got >= need;
      const chip = h('span', { class: ['tn-b-in', enough ? 'ok' : 'no'] }, itemIcon(q.id), h('span', { class: 'tn-b-inn' }, itemName(q.id)),
        h('b', { class: 'tn-num' }, Math.min(got, 999) + '/' + need), need < q.n ? h('span', { class: 'tn-lv-save' }, uiIcon('pix:star1')) : null, enough ? uiIcon('check') : null);
      tooltip(chip, itemName(q.id) + ' · 要 ' + need + ' 个，有 ' + got + ' 个' + (need < q.n ? '（锻造升过级，原来要 ' + q.n + ' 个）' : ''));
      ins.appendChild(chip);
    }
    const unit = C.SHOES && C.SHOES[out] ? '双' : '个';
    function label(v) {
      btn.textContent = '';
      btn.disabled = busy;
      btn.append(uiIcon(craftInfo(by).icon), h('span', { class: 'tn-btn-t' }, v > 1 ? '做 ' + v + ' ' + unit : '做一' + unit));
    }
    label(n);
    btn.addEventListener('click', async () => {
      if (btn.disabled || busy) return;
      const k = st ? st.value : 1;
      busy = true; btn.disabled = true;
      const res = await game.act({ type: 'craft', recipe: id, n: k });
      busy = false;
      if (res.ok) {
        qty.set(id, 1);
        const it = C.ITEMS[out] || {};
        ui.toast('做好了：' + itemName(out) + (k > 1 ? ' ×' + k : '') + (it.cat === 'cloth' ? '，去背包里穿上' : it.cat === 'furniture' ? '，回家摆上' : it.weapon ? '，带着去野外打怪' : it.shoe ? '，按住 Shift 跑起来' : '，在背包里'), 'good');
      }
      const p = currentPanel(); if (p && p.name === 'craft') p.rerender();
    });
    const have = s.inv[out] || 0;
    return h('div', { class: ['tn-card', 'tn-shopcard', 'tn-b-recipe', 'tn-v-rcp', !can1 && 'off'], dataset: { key: 'craft:' + id } },
      h('div', { class: ['tn-inset', worn(out) && 'tn-v-worn'] }, worn(out) || itemIcon(out)),
      h('div', { class: 'tn-info' },
        h('div', { class: 'tn-row' }, h('span', { class: 'tn-name' }, itemName(out)), h('span', { class: 'tn-gap' }), have ? badge('有 ' + have) : null),
        shortUse(out),
        ins,
      ),
      can1 ? h('div', { class: 'tn-buy' }, st, btn) : null, // 材料不够：红色的数字已经说了缺什么，不再摆一个按不动的大按钮
    );
  }

  // 衣服帽子：直接画我穿上它的样子
  function worn(out) {
    const it = game.content.ITEMS[out] || {};
    return it.cat === 'cloth' ? avatar({ ...game.state.look, [it.slot]: it.idx }, { h: 24 }) : null;
  }
  // 名字底下那一行：剑画一排力气格子，鞋画一排速度格子，工具和材料说一句用处，衣服帽子家具不用说
  function shortUse(out) {
    const C = game.content, w = C.WEAPONS && C.WEAPONS[out], it = C.ITEMS[out] || {};
    if (w) {
      const top = Math.max(...Object.values(C.WEAPONS).map((x) => x.dmg));
      const el = h('span', { class: 'tn-v-power', role: 'img', 'aria-label': '一刀 ' + w.dmg + ' 点' }, uiIcon('craft_hunt'), Array.from({ length: top }, (_, i) => h('i', { class: i < w.dmg && 'on' })), h('b', { class: 'tn-num' }, String(w.dmg)));
      tooltip(el, '一刀 ' + w.dmg + ' 点' + (C.HUNT && w.dmg > C.HUNT.unskilled ? '（没精通打怪只算 ' + C.HUNT.unskilled + ' 点）' : ''));
      return el;
    }
    const sh = C.SHOES && C.SHOES[out];
    if (sh) {
      const el = h('span', { class: 'tn-v-power tn-v-speed', role: 'img', 'aria-label': '按住 Shift，' + runText(sh.run) }, uiIcon('pix:dash'), Object.values(C.SHOES).map((x) => h('i', { class: x.tier <= sh.tier && 'on' })), h('b', { class: 'tn-num' }, '+' + Math.round((sh.run - 1) * 100) + '%'));
      tooltip(el, '按住 Shift 跑，' + runText(sh.run));
      return el;
    }
    if (it.cat === 'cloth' || it.cat === 'furniture') return null;
    return h('span', { class: 'tn-v-use tn-muted tn-small' }, itemUse(out, C).replace(/，不会用掉。$/, '').replace(/。$/, ''));
  }
}
