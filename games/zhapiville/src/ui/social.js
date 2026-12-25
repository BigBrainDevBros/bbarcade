/* 好友和留言本。
   - 'friends'（翻页签上叫「邻居」）：一人一行，头像、名字、住哪、在不在线，右边直接去串门；好友在上，同镇的人在下，点加号就成好友。
     城里别的人都是真人玩家：没人的时候名单就是空的，话照实说。
     每一行名字后面能再挂一小块：ui.people.extra((人) => 元素 | null)，人 = { uid, name, look, town, online, slot?, friend }。
   - 'guestbook'（参数 { uid }）：这家主人是谁、留言列表；别人家能写一句（40 字，一天一条），自己家只能看。 */
import { h, openPanel, uiIcon, itemIcon, button, iconButton, divider, tooltip, sfx, currentPanel, loadingState, errorState, emptyState, avatar, agoText, errText } from './core.js';
import { cssV2 } from './info.js';
import { aloneBox, canInvite } from './invite.js';
import { folkMarks, visit } from './folk.js';

export default function register(ui, game) {
  cssV2();
  registerFriends(ui, game);
  registerGuestbook(ui, game);
}

/** 输入框 + 字数：给好友、留言本、留言板用 */
export function textField({ max, placeholder, value = '', onInput, onEnter, key }) {
  const input = h('input', { class: 'tn-b-input tn-v-input', type: 'text', maxlength: max, placeholder, value, 'aria-label': placeholder, dataset: { key } });
  const cnt = h('span', { class: 'tn-v-count tn-num' });
  const sync = () => { const n = [...input.value].length; cnt.textContent = n + '/' + max; cnt.classList.toggle('tn-bad', n >= max); };
  input.addEventListener('input', () => { sync(); if (onInput) onInput(input.value); });
  input.addEventListener('keydown', (e) => { e.stopPropagation(); if (e.key === 'Enter' && onEnter) { e.preventDefault(); onEnter(); } if (e.key === 'Escape') input.blur(); });
  sync();
  const el = h('span', { class: 'tn-v-field' }, input, cnt);
  el.input = input;
  return el;
}

// ===================================================================== 好友
function registerFriends(ui, game) {
  const st = { status: 'idle', list: [], people: [], name: '', err: '', busy: false };
  const F = () => game.backend.friends;

  ui.registerPanel('friends', () => {
    st.err = '';
    const p = openPanel({ name: 'friends', title: '邻居', icon: 'friends', width: 250, cls: 'tn-v-friends', render });
    load();
    return p;
  });
  function rerender() { const p = currentPanel(); if (p && p.name === 'friends') { const a = document.activeElement; const typing = a && a.dataset && a.dataset.key === 'fname'; p.rerender(); if (typing) { const i = p.body.querySelector('[data-key="fname"]'); if (i) { i.focus(); i.setSelectionRange(i.value.length, i.value.length); } } } }
  async function load() {
    if (st.status !== 'ok') { st.status = 'loading'; rerender(); }
    try {
      const [list, people] = await Promise.all([F().list(), game.backend.town.members().catch(() => [])]);
      st.list = list || []; st.people = people || []; st.status = 'ok';
    } catch (e) { st.status = 'err'; }
    rerender();
  }

  function render(body) {
    const C = game.content, max = (C.SOCIAL && C.SOCIAL.friendsMax) || 30;
    // ---------------- 加好友
    const field = textField({ max: 24, placeholder: '输入名字加好友', value: st.name, key: 'fname', onInput: (v) => { st.name = v; if (st.err) { st.err = ''; errEl.textContent = ''; } }, onEnter: () => add(st.name) });
    const addB = button({ label: st.busy ? '正在加…' : '加好友', icon: 'plus', disabled: st.busy, onClick: () => add(st.name) });
    const errEl = h('p', { class: 'tn-b-ferr tn-bad tn-small', role: 'alert' }, st.err);
    body.appendChild(h('div', { class: 'tn-v-addrow' }, h('span', { class: 'tn-v-fieldwrap' }, uiIcon('search'), field), addB));
    body.appendChild(errEl);
    if (st.status === 'loading' || st.status === 'idle') { body.appendChild(loadingState('正在翻通讯录…')); return; }
    if (st.status === 'err') { body.appendChild(errorState('没拿到好友名单，等会儿再试', () => load())); return; }

    // 同镇的人（不算自己）：都是真人玩家，可能一个都没有
    const me = game.state.uid, mine = new Set(st.list.map((f) => f.uid));
    const around = st.people.filter((m) => m && m.uid !== me && !m.me), near = around.filter((m) => !mine.has(m.uid));
    const slot = new Map(around.map((m) => [m.uid, m]));
    if (st.list.length) section(body, 'friends', '好友', st.list, max, (f) => ({ ...(slot.get(f.uid) || {}), ...f, friend: true }));
    if (near.length) section(body, 'home', '同镇的人', near, 0, (m) => ({ ...m, town: game.state.town, friend: false }));
    if (!st.list.length && !near.length) body.appendChild(aloneBox(game));
  }
  function section(body, icon, title, rows, max, as) {
    const on = rows.filter((f) => f.online).length;
    body.appendChild(h('div', { class: 'tn-shop-sub' }, uiIcon(icon), title, h('span', { class: 'tn-num' }, rows.length + (max ? ' / ' + max : '') + (on ? ' · ' + on + ' 在线' : '')), divider()));
    body.appendChild(h('div', { class: 'tn-v-flist' }, rows.map(as).sort((a, b) => (b.online ? 1 : 0) - (a.online ? 1 : 0)).map(row)));
  }

  const extras = [];
  ui.people = { extra(fn) { extras.push(fn); } };
  ui.people.extra((m) => folkMarks(game, m));          /* 谁帮谁浇过几格；没来往过就什么也不画 */
  function row(m) {
    const C = game.content, same = m.town === game.state.town, n = m.plot && m.plot.cells ? Object.values(m.plot.cells).filter((c) => c && c.crop) : [];
    const more = extras.map((f) => { try { return f(m); } catch (e) { return null; } }).filter(Boolean);
    return h('div', { class: ['tn-card', 'tn-b-person', 'tn-v-friend', !m.online && 'away'], dataset: { key: (m.friend ? 'f:' : 'm:') + m.uid } },
      h('div', { class: 'tn-inset tn-b-avabox' }, avatar(m.look, { class: 'tn-b-ava' })),
      h('div', { class: 'tn-col' },
        h('span', { class: 'tn-row' }, h('span', { class: 'tn-name' }, m.name), more),
        h('span', { class: 'tn-muted tn-small tn-row' }, uiIcon(same ? 'home' : 'tram'), same ? (m.slot >= 0 ? (game.world && game.world.homeLabel ? game.world.homeLabel(m.slot, m.town || game.state.town) : (m.slot + 1) + ' 号') : '同镇') : C.townName ? C.townName(m.town) : m.town,
          n.length ? h('span', { class: 'tn-b-crops' }, itemIcon(mainCrop(n)), n.length + ' 格') : null)),
      h('span', { class: ['tn-b-on', m.online && 'yes'] }, h('i'), m.online ? '在线' : '不在'),
      iconButton({ icon: 'home', title: '去 ' + m.name + ' 家串门', class: 'tn-v-visit', onClick: () => visit(game, m) }),
      m.friend ? iconButton({ icon: 'close', title: '不再关注', class: 'tn-v-del', onClick: () => remove(m) })
        : iconButton({ icon: 'plus', title: '加 ' + m.name + ' 为好友', class: 'tn-v-visit tn-v-addp', onClick: () => add(m.name) }));
  }
  /** 地里种得最多的那样（显示一个小图标） */
  function mainCrop(cells) {
    const n = {}; for (const c of cells) n[c.crop.id] = (n[c.crop.id] || 0) + 1;
    return Object.keys(n).sort((a, b) => n[b] - n[a])[0];
  }

  async function add(name) {
    name = String(name || '').trim();
    if (st.busy) return;
    if (!name) { st.err = '先输个名字'; sfx('bad'); rerender(); return; }
    st.busy = true; st.err = ''; rerender();
    let r;
    try { r = await F().add(name); } catch (e) { r = { ok: false, error: { msg: '没连上，等会儿再试' } }; }
    st.busy = false;
    if (r && r.ok) { sfx('coin'); ui.toast('加上了：' + name, 'good'); st.name = ''; await load(); }
    else {
      // 没有叫这个名字的玩家：多半是朋友还没来小城，顺手指一下邀请
      const none = r && r.error && r.error.code === 'no_user';
      st.err = none ? '没找到叫这个名字的玩家。' + (canInvite(game) ? '朋友还没来的话，上面有邀请。' : '') : errText(r, '没加上');
      sfx('bad'); rerender();
    }
  }
  async function remove(f) {
    let r;
    try { r = await F().remove(f.uid); } catch (e) { r = { ok: false, error: { msg: '没连上，等会儿再试' } }; }
    if (r && r.ok) { ui.toast('不再关注' + f.name + '了', 'info'); st.list = st.list.filter((x) => x.uid !== f.uid); rerender(); }
    else ui.toast(errText(r, '没删掉'), 'bad');
  }
}

// ===================================================================== 留言本
function registerGuestbook(ui, game) {
  const st = { uid: null, status: 'idle', home: null, list: [], text: '', busy: false };
  const HB = () => game.backend.home;

  ui.registerPanel('guestbook', (params = {}) => {
    const uid = params.uid || game.state.uid;
    if (uid !== st.uid) st.text = '';
    st.uid = uid; st.status = 'loading';
    const p = openPanel({ name: 'guestbook', title: '留言本', icon: 'pix:book', width: 240, cls: 'tn-v-gbook', render });
    load();
    return p;
  });
  function rerender() { const p = currentPanel(); if (p && p.name === 'guestbook') p.rerender(); }
  async function load() {
    try {
      const [home, list] = await Promise.all([HB().get(st.uid), HB().guestbook(st.uid)]);
      st.home = home; st.list = list || []; st.status = home ? 'ok' : 'gone';
    } catch (e) { st.status = 'err'; }
    rerender();
  }

  function render(body) {
    if (st.status === 'loading') { body.appendChild(loadingState('翻开留言本…')); return; }
    if (st.status === 'err') { body.appendChild(errorState('没翻开留言本，等会儿再试', () => { st.status = 'loading'; rerender(); load(); })); return; }
    if (st.status === 'gone') { body.appendChild(emptyState('找不到这户人家', 'home')); return; }
    const hm = st.home, mine = hm.mine || hm.uid === game.state.uid;
    const max = (game.content.SOCIAL && game.content.SOCIAL.signLen) || 40;
    const now = game.now();
    const day = game.rules.time.dayIndex(now);

    body.appendChild(h('div', { class: 'tn-card tn-b-who tn-v-host' },
      h('div', { class: 'tn-inset tn-b-uico' }, avatar(mine ? game.state.look : hm.look)),
      h('div', { class: 'tn-col' }, h('span', { class: 'tn-muted tn-small' }, mine ? '我家的留言本' : '主人'), h('span', { class: 'tn-name' }, mine ? game.state.name : hm.name)),
      h('span', { class: 'tn-gap' }),
      h('span', { class: 'tn-v-bookico' }, uiIcon('pix:book'), h('b', { class: 'tn-num' }, String(st.list.length)))));

    if (mine) body.appendChild(h('p', { class: 'tn-hint-line' }, uiIcon('home'), '别的玩家来串门时，可以在这里写一句。'));
    else {
      const signed = st.list.some((x) => x.mine && game.rules.time.dayIndex(x.at) === day);
      if (signed) body.appendChild(h('p', { class: 'tn-hint-line' }, uiIcon('check'), '今天已经写过了，明天再来。'));
      else {
        const field = textField({ max, placeholder: '给' + hm.name + '留一句话', value: st.text, key: 'sign', onInput: (v) => { st.text = v; }, onEnter: () => sign() });
        body.appendChild(h('div', { class: 'tn-v-addrow' }, field, button({ label: st.busy ? '正在写…' : '写上', icon: 'note', disabled: st.busy, onClick: sign })));
        body.appendChild(h('p', { class: 'tn-muted tn-small tn-v-under' }, '一天只能写一条，写了就擦不掉。'));
      }
    }

    if (!st.list.length) { body.appendChild(emptyState(mine ? '还没人来留言。朋友来串门时，可以写下第一句。' : '还没人留言，你来写第一句吧', 'pix:book')); return; }
    const list = h('div', { class: 'tn-v-notes' });
    for (const x of st.list) {
      /* 我家的留言本：谁写的，点一下就去 TA 家坐坐，也给 TA 留一句 */
      const back = mine && !x.mine && x.uid && x.look ? iconButton({ icon: 'home', title: '去' + x.name + '家回访', class: 'tn-v-visit', onClick: () => visit(game, x) }) : null;
      const note = h('div', { class: ['tn-v-note', x.mine && 'mine'] },
        h('div', { class: 'tn-v-notehead' }, h('b', null, x.mine ? '我' : x.name), h('span', { class: 'tn-gap' }), h('span', { class: 'tn-muted tn-small' }, agoText(x.at, now)), back),
        h('p', { class: 'tn-v-notetext' }, x.text));
      // 后端给了 look（或者是我自己写的）就在左边画个小头像，和留言板一个样子
      const look = x.mine ? game.state.look : x.look;
      list.appendChild(look ? h('div', { class: 'tn-v-post' }, h('span', { class: 'tn-inset tn-b-avabox' }, avatar(look)), note) : note);
    }
    body.appendChild(list);
  }

  async function sign() {
    const text = String(st.text || '').trim();
    if (st.busy) return;
    if (!text) { ui.toast('写点什么吧', 'bad'); return; }
    st.busy = true; rerender();
    let r;
    try { r = await HB().sign(st.uid, text); } catch (e) { r = { ok: false, error: { msg: '没连上，等会儿再试' } }; }
    st.busy = false;
    if (r && r.ok) { sfx('coin'); ui.toast('写上了', 'good'); st.text = ''; await load(); }
    else { ui.toast(errText(r, '没写上'), 'bad'); rerender(); }
  }
}
