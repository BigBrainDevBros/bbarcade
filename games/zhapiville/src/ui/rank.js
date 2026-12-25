/* 节日比赛：每季一场。上面是本季主题（怎么得分、离结束多久、我的分数、奖品），
   下面两页：本城排名（小头像）/ 各城排名；上一季拿了名次的话最上面一张领奖卡。
   数据走 game.backend.rank.season() / claim()。 */
import { h, openPanel, itemIcon, uiIcon, anyIcon, button, tabs, badge, num, sfx, currentPanel, loadingState, errorState, emptyState, avatar, timeLeft, coins, errText, SEASON_ZH } from './core.js';
import { cssV2, THEME_ICON } from './info.js';

export default function register(ui, game) {
  cssV2();
  const st = { status: 'idle', d: null, tab: 'town', busy: false };

  ui.registerPanel('rank', () => {
    const p = openPanel({ name: 'rank', title: '节日比赛', icon: 'trophy', width: 260, cls: 'tn-v-rankp', render });
    load();
    return p;
  });
  function rerender() { const p = currentPanel(); if (p && p.name === 'rank') p.rerender(); }
  async function load() {
    if (st.status !== 'ok') { st.status = 'loading'; rerender(); }
    try { st.d = await game.backend.rank.season(); st.status = st.d ? 'ok' : 'err'; }
    catch (e) { st.status = 'err'; }
    rerender();
  }

  function render(body) {
    if (st.status === 'loading' || st.status === 'idle') { body.appendChild(loadingState('正在算分…')); return; }
    if (st.status === 'err') { body.appendChild(errorState('没拿到比分，等会儿再试', () => load())); return; }
    const d = st.d, C = game.content, now = game.now();
    const season = game.rules.time.season(now);
    const prizes = (C.PRIZES && C.PRIZES.coins) || [1000, 500, 200];
    const me = (d.town || []).find((x) => x.me);
    const myRank = me && me.score > 0 ? d.town.indexOf(me) + 1 : null; // 一分没有就不算名次

    // ---------------- 上一季：能领奖就放最上面
    const last = d.last;
    if (last && last.coins > 0 && !last.claimed) {
      const go = button({ label: '', sound: 'coin', disabled: st.busy, onClick: claim });
      go.textContent = '';
      // append(null) 会写出“null”两个字，没有的先筛掉
      go.append(...[uiIcon('gift'), h('span', { class: 'tn-btn-t' }, st.busy ? '正在领…' : '领奖'), st.busy ? null : coins(last.coins), last.trophy && !st.busy ? itemIcon('f_trophy') : null].filter(Boolean));
      body.appendChild(h('div', { class: 'tn-card tn-v-claim' },
        h('span', { class: 'tn-inset tn-v-claimico' }, last.trophy ? itemIcon('f_trophy') : uiIcon('trophy'), h('b', { class: 'tn-v-rank r' + last.rank }, String(last.rank))),
        h('div', { class: 'tn-col' }, h('b', { class: 'tn-v-big' }, '上一季你拿了第 ' + last.rank + ' 名！'), h('span', { class: 'tn-muted tn-small' }, '得了 ' + num(last.score) + ' 分')),
        go));
    }

    // ---------------- 本季主题
    body.appendChild(h('div', { class: 'tn-card tn-v-theme' },
      h('span', { class: 'tn-inset tn-v-themeico' }, anyIcon(THEME_ICON[d.theme] || 'ui:trophy')),
      h('div', { class: 'tn-col tn-v-themecol' },
        h('span', { class: 'tn-muted tn-small tn-row' }, uiIcon(season), SEASON_ZH[season] + '季比赛'),
        h('b', { class: 'tn-v-big' }, d.name),
        h('span', { class: 'tn-small' }, '比的是：', h('b', null, d.what), '，一次算 1 分'),
        h('span', { class: 'tn-muted tn-small tn-row' }, uiIcon('clock'), '还有 ' + timeLeft(d.endsAt - now) + ' 结束')),
      h('div', { class: 'tn-v-myscore' }, h('span', { class: 'tn-muted tn-small' }, '我的分'), h('b', { class: 'tn-num' }, num(me ? me.score : 0)), h('span', { class: 'tn-small tn-v-myrank' }, myRank ? '镇上第 ' + myRank : '还没上榜'))));

    // 奖品：前三名
    body.appendChild(h('div', { class: 'tn-v-prizes' }, prizes.map((c, i) => h('div', { class: 'tn-v-prize' },
      h('b', { class: 'tn-v-rank r' + (i + 1) }, String(i + 1)), coins(c), i === 0 ? h('span', { class: 'tn-v-plus tn-row' }, '+', itemIcon('f_trophy')) : null))));

    // ---------------- 排名
    const t = tabs({ items: [{ id: 'town', label: '本镇', icon: 'home' }, { id: 'towns', label: '各镇', icon: 'friends' }], value: st.tab, onChange: (id) => { st.tab = id; rerender(); } });
    const box = h('div', { class: 'tn-b-tabbox tn-v-rankbox' });
    body.append(h('div', { class: 'tn-v-tabs' }, t), box);
    if (st.tab === 'town') {
      const list = d.town || [];
      if (!list.length) box.appendChild(emptyState('镇上还没人参加', 'trophy'));
      list.forEach((x, i) => box.appendChild(h('div', { class: ['tn-v-rrow', x.me && 'me', i < 3 && x.score > 0 && 'top'] },
        rankNo(i, x.score),
        h('span', { class: 'tn-inset tn-v-rava' }, avatar(x.me ? game.state.look : x.look)),
        h('span', { class: 'tn-v-rname' }, h('span', { class: 'tn-v-rn' }, x.me ? game.state.name : x.name), x.me ? badge('我') : null),
        h('span', { class: 'tn-gap' }),
        i === 0 && x.score > 0 ? itemIcon('f_trophy') : null,
        h('b', { class: 'tn-num tn-v-rscore' }, num(x.score)))));
    } else {
      const list = d.towns || [];
      if (!list.length) box.appendChild(emptyState('还没有别的镇', 'friends'));
      list.forEach((x, i) => box.appendChild(h('div', { class: ['tn-v-rrow', x.mine && 'me'] },
        rankNo(i, x.score),
        h('span', { class: 'tn-inset tn-v-rava' }, uiIcon(x.mine ? 'home' : 'friends')),
        h('span', { class: 'tn-v-rname' }, x.name || game.content.townName(x.id), x.mine ? badge('我的镇') : null),
        h('span', { class: 'tn-gap' }),
        h('b', { class: 'tn-num tn-v-rscore' }, num(x.score)))));
    }

    if (last && !(last.coins > 0 && !last.claimed)) {
      body.appendChild(h('p', { class: 'tn-hint-line tn-v-lastline' }, uiIcon('trophy'),
        last.claimed ? '上一季第 ' + last.rank + ' 名，奖已经领过了。' : last.score > 0 ? '上一季第 ' + last.rank + ' 名，差一点进前三。' : '上一季没参加。这一季加油！'));
    }
  }

  // 名次方块：0 分的不给金银铜，也不排号
  function rankNo(i, score) { return h('b', { class: ['tn-v-rank', score > 0 ? 'r' + (i + 1) : 'none'] }, score > 0 ? String(i + 1) : '–'); }

  async function claim() {
    if (st.busy) return;
    st.busy = true; rerender();
    let r;
    try { r = await game.backend.rank.claim(); } catch (e) { r = { ok: false, error: { msg: '没连上，等会儿再试' } }; }
    st.busy = false;
    if (r && r.ok) { sfx('coin'); ui.toast('领到了！' + (st.d.last && st.d.last.trophy ? '奖杯在背包里，回家摆上' : '铜板进口袋了'), 'good'); await load(); }
    else { ui.toast(errText(r, '没领到'), 'bad'); rerender(); }
  }
}
