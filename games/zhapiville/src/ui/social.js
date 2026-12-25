/* 好友和留言本。
   - 'friends'：好友名单（头像、名字、哪座城、在不在线、删），按名字加；一条“邀请朋友”的入口；下面一排同城的人，点头像就能加。
     城里别的人都是真人玩家：没人的时候名单就是空的，话照实说。
   - 'guestbook'（参数 { uid }）：这家主人是谁、留言列表；别人家能写一句（40 字，一天一条），自己家只能看。 */
import { h, openPanel, uiIcon, button, iconButton, divider, tooltip, sfx, currentPanel, loadingState, errorState, emptyState, avatar, agoText, errText } from './core.js';
import { cssV2 } from './info.js';
import { inviteIcon, inviteButton, livePeople, canInvite } from './invite.js';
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
    const p = openPanel({ name: 'friends', title: '好友', icon: 'friends', width: 250, cls: 'tn-v-friends', render });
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
    const field = textField({ max: 12, placeholder: '输入名字加好友', value: st.name, key: 'fname', onInput: (v) => { st.name = v; if (st.err) { st.err = ''; errEl.textContent = ''; } }, onEnter: () => add(st.name) });
    const addB = button({ label: st.busy ? '正在加…' : '加好友', icon: 'plus', disabled: st.busy, onClick: () => add(st.name) });
    const errEl = h('p', { class: 'tn-b-ferr tn-bad tn-small', role: 'alert' }, st.err);
    body.appendChild(h('div', { class: 'tn-v-addrow' }, h('span', { class: 'tn-v-fieldwrap' }, uiIcon('search'), field), addB));
    body.appendChild(errEl);
    // ---------------- 朋友还没来小城：发邀请链接（登录了才有）
    const invB = inviteButton(game, { small: true, label: '发邀请链接' });
    if (invB) body.appendChild(h('div', { class: 'tn-card tn-v-invbar' }, inviteIcon(), h('span', { class: 'tn-v-invbart' }, '朋友还没来扎啤小镇？'), invB));

    if (st.status === 'loading' || st.status === 'idle') { body.appendChild(loadingState('正在翻通讯录…')); return; }
    if (st.status === 'err') { body.appendChild(errorState('没拿到好友名单，等会儿再试', () => load())); return; }

    // ---------------- 名单
    const on = st.list.filter((f) => f.online).length;
    body.appendChild(h('div', { class: 'tn-shop-sub' }, uiIcon('friends'), '我的好友', h('span', { class: 'tn-num' }, st.list.length + ' / ' + max + (st.list.length ? ' · ' + on + ' 在线' : '')), divider()));
    // 同城的人（不算自己）：都是真人玩家，可能一个都没有
    const me = game.state.uid;
    const others = st.people.filter((m) => m && m.uid !== me && !m.me);
    if (!st.list.length) {
      body.appendChild(emptyState(!livePeople(game) ? '现在是单机试玩，镇上只有你。在 bbarcade.fun 登录，才遇得到别的玩家。'
        : others.length ? '还没有好友。输朋友在镇上的名字，或者点下面同镇玩家的头像加一个。'
          : '还没有好友。输朋友在镇上的名字就能加；朋友还没来，就发个邀请链接。', 'friends'));
    } else {
      const rows = st.list.slice().sort((a, b) => (b.online ? 1 : 0) - (a.online ? 1 : 0));
      const grid = h('div', { class: 'tn-v-flist' });
      for (const f of rows) grid.appendChild(friendRow(f));
      body.appendChild(grid);
    }

    // ---------------- 同城的人：点头像就加
    const ids = new Set(st.list.map((f) => f.uid));
    const cand = others.filter((m) => !ids.has(m.uid));
    if (cand.length) {
      const here = others.filter((m) => m.online).length;
      body.appendChild(h('div', { class: 'tn-shop-sub' }, uiIcon('home'), '同镇的人', h('span', { class: 'tn-num' }, others.length + ' 位' + (here ? ' · ' + here + ' 在线' : '')), divider()));
      const strip = h('div', { class: 'tn-v-cands' });
      for (const m of cand) {
        const b = h('button', { type: 'button', class: 'tn-v-cand', dataset: { key: 'cand:' + m.uid }, 'aria-label': '加' + m.name + '为好友' },
          h('span', { class: 'tn-slot tn-v-candava' }, avatar(m.look), h('span', { class: 'tn-v-candplus' }, uiIcon('plus'))), h('span', { class: 'tn-v-candname' }, m.name));
        tooltip(b, '加' + m.name + '为好友');
        b.addEventListener('click', () => add(m.name));
        strip.appendChild(b);
      }
      body.appendChild(strip);
    }
  }

  function friendRow(f) {
    const C = game.content;
    const del = iconButton({ icon: 'close', title: '不再关注', class: 'tn-v-del', onClick: () => remove(f) });
    return h('div', { class: ['tn-card', 'tn-b-person', 'tn-v-friend', !f.online && 'away'], dataset: { key: 'f:' + f.uid } },
      h('div', { class: 'tn-inset tn-b-avabox' }, avatar(f.look, { class: 'tn-b-ava' })),
      h('div', { class: 'tn-col' },
        h('span', { class: 'tn-name' }, f.name),
        h('span', { class: 'tn-muted tn-small tn-row' }, uiIcon(f.town === game.state.town ? 'home' : 'tram'), (C.townName ? C.townName(f.town) : f.town) + (f.town === game.state.town ? ' · 同镇' : '')), folkMarks(game, f)),
      h('span', { class: ['tn-b-on', f.online && 'yes'] }, h('i'), f.online ? '在线' : '不在'),
      iconButton({ icon: 'home', title: '去这家串门', class: 'tn-v-visit', onClick: () => visit(game, f) }),
      del);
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
      st.err = none ? '没找到叫这个名字的玩家。' + (canInvite(game) ? '朋友还没来的话，发个邀请链接。' : '') : errText(r, '没加上');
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
