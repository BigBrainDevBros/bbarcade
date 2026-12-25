/* 留言板：小镇公告（今天是哪一季第几天、离换季还有几天、这一季能种什么）+ 两页：
   - 留言：最近 30 条（小头像、名字、多久以前、一句话；自己的能删），上面能贴一条（60 字，一分钟一条）。game.backend.notes.*
   - 同城的人：住在这座城的玩家（都是真人；小头像、名字、住几号地、在不在线）。game.backend.town.members() → [我, …别的玩家]
     城里只有自己时照实说，并给一个“邀请朋友”的按钮。
   都是异步的：加载中 / 出错都有样子。 */
import { h, openPanel, itemIcon, uiIcon, badge, button, iconButton, tabs, tooltip, loadingState, errorState, emptyState, SEASON_ZH, dayText, currentPanel, avatar, agoText, errText, sfx } from './core.js';
import { cssV2 } from './info.js';
import { textField } from './social.js';
import { aloneBox } from './invite.js';
import { folkMarks, visit } from './folk.js';

const NEXT = { spring: 'summer', summer: 'autumn', autumn: 'winter', winter: 'spring' };

export default function register(ui, game) {
  cssV2();
  const st = { status: 'idle', rows: [], err: '' };
  const nt = { status: 'idle', rows: [], text: '', busy: false };
  let tab = 'notes';

  ui.registerPanel('notice', (params = {}) => {
    if (params.tab) tab = params.tab;
    const p = openPanel({ name: 'notice', title: '留言板', icon: 'pix:board', width: 260, cls: 'tn-b-notice', render });
    load(); loadNotes();
    return p;
  });

  async function load() {
    if (st.status !== 'ok') st.status = 'loading';
    rerender();
    try { st.rows = (await game.backend.town.members()) || []; st.status = 'ok'; }
    catch (e) { st.status = 'err'; st.err = (e && e.message) || ''; }
    rerender();
  }
  async function loadNotes() {
    if (nt.status !== 'ok') { nt.status = 'loading'; rerender(); }
    try { nt.rows = (await game.backend.notes.list()) || []; nt.status = 'ok'; }
    catch (e) { nt.status = 'err'; }
    rerender();
  }
  // 重画时别打断正在打的字：记下焦点，画完放回去
  function rerender() {
    const p = currentPanel();
    if (!p || p.name !== 'notice') return;
    const a = document.activeElement, typing = a && a.dataset && a.dataset.key === 'note';
    const pos = typing ? a.selectionStart : 0;
    p.rerender();
    if (typing) { const i = p.body.querySelector('[data-key="note"]'); if (i) { i.focus(); try { i.setSelectionRange(pos, pos); } catch (e) { /* 不管 */ } } }
  }

  function render(body) {
    const C = game.content, R = game.rules, T = R.time || R, now = game.now();
    const season = T.season(now);
    const msLeft = T.msToNextSeason ? T.msToNextSeason(now) : 0;
    const daysLeft = Math.max(0, Math.ceil(msLeft / 86400000));
    const crops = Object.keys(C.CROPS).filter((id) => C.CROPS[id].seasons.includes(season));
    const next = NEXT[season];
    const nextNew = Object.keys(C.CROPS).filter((id) => C.CROPS[id].seasons.includes(next) && !C.CROPS[id].seasons.includes(season));

    if (ui.villageRow) body.appendChild(ui.villageRow());   // 村庄几级、今天有什么活动
    // ---------------- 公告
    const seeds = h('div', { class: 'tn-b-seeds' });
    for (const id of crops) {
      const s = h('span', { class: 'tn-slot tn-b-seed' }, itemIcon(id));
      tooltip(s, C.CROPS[id].name);
      seeds.appendChild(s);
    }
    const left = daysLeft <= 1 ? (msLeft <= 4 * 3600000 ? '凌晨 4 点就换季了' : '明天凌晨 4 点换季') : '还有 ' + daysLeft + ' 天换季';
    body.appendChild(h('div', { class: 'tn-card tn-b-board' },
      h('div', { class: 'tn-inset tn-b-season s-' + season }, uiIcon(season)),
      h('div', { class: 'tn-col tn-b-boardinfo' },
        h('div', { class: 'tn-row' }, h('b', { class: 'tn-b-big' }, dayText(T, now)), h('span', { class: 'tn-gap' }), badge(left)),
        h('span', { class: 'tn-muted tn-small' }, '这一季能种：'),
        seeds,
        nextNew.length ? h('span', { class: 'tn-muted tn-small tn-b-next' }, '下一季是' + SEASON_ZH[next] + '天，' + nextNew.map((id) => C.CROPS[id].name).join('、') + '就能种了') : null,
      ),
    ));
    body.appendChild(h('p', { class: 'tn-hint-line tn-b-rule' }, uiIcon('clock'), '每天凌晨 4 点换新的小事 · 一周换一季'));

    // ---------------- 两页
    const online = st.status === 'ok' ? st.rows.filter((m) => m.online).length : null;
    const t = tabs({
      items: [{ id: 'notes', label: '留言', icon: 'note' }, { id: 'people', label: '同镇的人', icon: 'friends' }],
      value: tab, onChange: (id) => { tab = id; rerender(); },
    });
    if (st.status === 'ok') t.lastElementChild.appendChild(h('span', { class: 'tn-b-tabn tn-num' }, online + '/' + st.rows.length));
    const box = h('div', { class: 'tn-b-tabbox tn-v-noticebox' });
    body.append(h('div', { class: 'tn-v-tabs' }, t), box);
    if (tab === 'notes') renderNotes(box, now); else renderPeople(box);
  }

  // ---------------- 留言
  function renderNotes(box, now) {
    const max = (game.content.SOCIAL && game.content.SOCIAL.noteLen) || 60;
    const field = textField({ max, placeholder: '写点什么，镇上的人都看得到', value: nt.text, key: 'note', onInput: (v) => { nt.text = v; }, onEnter: () => post() });
    box.appendChild(h('div', { class: 'tn-v-addrow tn-v-compose' }, field, button({ label: nt.busy ? '正在贴…' : '贴上', icon: 'note', disabled: nt.busy, onClick: post })));
    box.appendChild(h('p', { class: 'tn-muted tn-small tn-v-under' }, '一分钟能贴一条，自己的可以撕掉。'));
    if (nt.status === 'loading' || nt.status === 'idle') { box.appendChild(loadingState('正在看板子上贴了什么…')); return; }
    if (nt.status === 'err') { box.appendChild(errorState('没看清留言，等会儿再试', () => loadNotes())); return; }
    if (!nt.rows.length) { box.appendChild(emptyState('板子上还空着，贴第一条吧', 'pix:board')); return; }
    const list = h('div', { class: 'tn-v-notes' });
    for (const n of nt.rows) {
      const del = n.mine ? iconButton({ icon: 'close', title: '撕掉', class: 'tn-v-del', onClick: () => remove(n) }) : null;
      list.appendChild(h('div', { class: 'tn-v-post', dataset: { key: 'n:' + n.id } },
        h('span', { class: 'tn-inset tn-b-avabox' }, avatar(n.mine ? game.state.look : n.look)),
        h('div', { class: ['tn-v-note', n.mine && 'mine'] },
          h('div', { class: 'tn-v-notehead' }, h('b', null, n.mine ? '我' : n.name), h('span', { class: 'tn-muted tn-small' }, agoText(n.at, now)), h('span', { class: 'tn-gap' }), del),
          h('p', { class: 'tn-v-notetext' }, n.text))));
    }
    box.appendChild(list);
  }
  async function post() {
    const text = String(nt.text || '').trim();
    if (nt.busy) return;
    if (!text) { ui.toast('写点什么吧', 'bad'); return; }
    nt.busy = true; rerender();
    let r;
    try { r = await game.backend.notes.post(text); } catch (e) { r = { ok: false, error: { msg: '没连上，等会儿再试' } }; }
    nt.busy = false;
    if (r && r.ok) { sfx('coin'); ui.toast('贴上去了', 'good'); nt.text = ''; await loadNotes(); }
    else { ui.toast(errText(r, '没贴上'), 'bad'); rerender(); }
  }
  async function remove(n) {
    let r;
    try { r = await game.backend.notes.remove(n.id); } catch (e) { r = { ok: false, error: { msg: '没连上，等会儿再试' } }; }
    if (r && r.ok) { ui.toast('撕掉了', 'info'); nt.rows = nt.rows.filter((x) => x !== n); rerender(); }
    else ui.toast(errText(r, '没撕掉'), 'bad');
  }

  // ---------------- 同城的人
  function renderPeople(box) {
    if (st.status === 'loading' || st.status === 'idle') { box.appendChild(loadingState('正在挨家敲门…')); return; }
    if (st.status === 'err') { box.appendChild(errorState('没问到同镇的人，等会儿再试', () => load())); return; }
    const me = game.state.uid;
    const rows = st.rows.slice().sort((a, b) => (b.uid === me) - (a.uid === me) || (b.online ? 1 : 0) - (a.online ? 1 : 0) || a.slot - b.slot);
    if (rows.length) {
      const grid = h('div', { class: 'tn-b-people' });
      for (const m of rows) grid.appendChild(person(m, m.uid === me || m.me));
      box.appendChild(grid);
    }
    // 城里只有自己（别的人都是真人玩家，没人就是没人）：照实说，给个邀请按钮
    if (!rows.some((m) => m.uid !== me && !m.me)) box.appendChild(aloneBox(game));
  }

  function person(m, isMe) {
    const look = isMe ? game.state.look : m.look;
    const name = isMe ? game.state.name : m.name;
    const crops = m.plot && m.plot.cells ? Object.values(m.plot.cells).filter((c) => c && c.crop).length : 0;
    const go = isMe ? null : iconButton({ icon: 'home', title: '去' + name + '家串门', class: 'tn-v-visit', onClick: () => visit(game, m) });
    return h('div', { class: ['tn-card', 'tn-b-person', go && 'tn-f-go', !m.online && !isMe && 'away'] },
      h('div', { class: 'tn-inset tn-b-avabox' }, avatar(look, { class: 'tn-b-ava' })),
      h('div', { class: 'tn-col' },
        h('div', { class: 'tn-row' }, h('span', { class: 'tn-name' }, name), isMe ? badge('我') : null),
        h('span', { class: 'tn-muted tn-small tn-row' }, (m.slot + 1) + ' 号地', crops ? h('span', { class: 'tn-b-crops' }, itemIcon(mainCrop(m)), crops + ' 格') : null),
        isMe ? null : folkMarks(game, m),
      ),
      h('span', { class: ['tn-b-on', (m.online || isMe) && 'yes'], title: m.online || isMe ? '在线' : '不在' }, h('i'), m.online || isMe ? '在线' : '不在'),
      go,
    );
  }
  // 地里种得最多的那样（显示一个小图标）
  function mainCrop(m) {
    const n = {};
    for (const c of Object.values(m.plot.cells)) if (c && c.crop) n[c.crop.id] = (n[c.crop.id] || 0) + 1;
    return Object.keys(n).sort((a, b) => n[b] - n[a])[0];
  }
}
