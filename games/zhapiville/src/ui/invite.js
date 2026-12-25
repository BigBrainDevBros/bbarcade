/* 邀请朋友。小城里住的都是真人玩家，城里冷清的时候就靠这个把朋友请来。
   - 'invite' 面板：三步小画（发链接 → 朋友登录 → 搬来做邻居）、我的邀请链接（复制 / 系统分享）、从我的链接搬来的朋友。
     game.backend.invite：{ on, link() → 链接或 '', list() → [{ uid, name, look, town, online }] }
     没登录（单机试玩）时没有链接：只说一句“登录以后才有”，不摆按不动的按钮。
   - 给别的面板和 HUD 用的小件：inviteIcon、canInvite、inviteButton、aloneBox。
   别的玩家的名字、链接里的字都当不可信的：只当文字节点放进页面。 */
import { h, px, openPanel, openByName, uiIcon, button, iconButton, divider, sfx, currentPanel, loadingState, avatar, toast } from './core.js';
import { cssV2 } from './info.js';
import { pix } from './pix.js';
export { pix };


export function inviteIcon(cls) { return pix('invite', cls); }

// ---------------------------------------------------------------------------
// 别的面板用的小件
// ---------------------------------------------------------------------------
function inviteApi(game) { return (game && game.backend && game.backend.invite) || null; }
/** 我的邀请链接；没登录 / 拿不到就是 '' */
export function inviteLink(game) {
  try { const i = inviteApi(game); return i && i.on ? String(i.link() || '') : ''; } catch (e) { return ''; }
}
/** 现在发得出邀请吗（登录了、链接拿得到） */
export function canInvite(game) { return !!inviteLink(game); }
/** 城里别的人是不是真人玩家（登录联网了）；不是就是单机试玩，城里只有自己 */
export function livePeople(game) { return !!(game && game.backend && game.backend.people === 'live'); }

/** “邀请朋友”按钮：点了打开邀请面板。发不出邀请时返回 null（不摆按不动的按钮） */
export function inviteButton(game, o = {}) {
  if (!canInvite(game)) return null;
  const b = button({ label: o.label || '邀请朋友', kind: o.kind, small: o.small, class: ['tn-v-invgo', o.class].filter(Boolean).join(' '), onClick: () => openByName('invite') });
  b.prepend(inviteIcon());
  return b;
}

/** 城里 / 名单里只有自己时的那一块：一句实话 + 邀请按钮（单机试玩时换成“登录以后才遇得到别的玩家”） */
export function aloneBox(game, text) {
  const live = livePeople(game);
  return h('div', { class: 'tn-empty tn-v-alone' },
    uiIcon('home', Math.max(2, px())),
    h('p', null, text || (live ? '镇上还没别人，你是第一个。' : '现在是单机试玩，镇上只有你。')),
    live ? inviteButton(game) : h('p', { class: 'tn-small' }, '在 bbarcade.fun 登录，就能和别的玩家住在一个镇上。'));
}

/** 把一段字放进剪贴板：先用新接口，不行就用一块看不见的文本框 + execCommand。成了返回 true */
export async function copyText(text) {
  try {
    if (typeof navigator !== 'undefined' && navigator.clipboard && navigator.clipboard.writeText) { await navigator.clipboard.writeText(text); return true; }
  } catch (e) { /* 没权限 / 不是安全页面：走老办法 */ }
  let ta = null;
  const back = typeof document !== 'undefined' ? document.activeElement : null; // 复制完把焦点还回去（键盘用户不丢位置）
  try {
    ta = h('textarea', { class: 'tn-v-invta', readonly: true, tabindex: '-1', 'aria-hidden': 'true' });
    ta.value = text;
    document.body.appendChild(ta);
    ta.focus({ preventScroll: true });
    ta.select();
    try { ta.setSelectionRange(0, text.length); } catch (e) { /* 不管 */ }
    return !!document.execCommand('copy');
  } catch (e) { return false; } finally {
    if (ta) ta.remove();
    try { if (back && back.focus && back.isConnected) back.focus({ preventScroll: true }); } catch (e) { /* 不管 */ }
  }
}

// ---------------------------------------------------------------------------
// 面板
// ---------------------------------------------------------------------------
const STEPS = [
  { art: () => pix('plane'), text: '发出链接' },
  { art: () => uiIcon('door'), text: '朋友登录' },
  { art: () => uiIcon('home'), text: '搬来做邻居' },
];

export default function register(ui, game) {
  cssV2();
  const st = { status: 'idle', rows: [], others: null, room: 10, copied: false };
  let copiedT = 0, gen = 0;
  const townName = (id) => { const C = game.content; try { return C && C.townName ? C.townName(id) : String(id || ''); } catch (e) { return String(id || ''); } };
  const canShare = () => typeof navigator !== 'undefined' && typeof navigator.share === 'function';

  ui.registerPanel('invite', () => {
    st.copied = false; clearTimeout(copiedT);
    const p = openPanel({ name: 'invite', title: '邀请朋友', icon: 'friends', width: 200, coins: false, cls: 'tn-v-invite', render });
    // 标题旁的小图标换成“请一个人来”那张
    const ico = p.head.querySelector('.tn-picon');
    if (ico) { ico.textContent = ''; ico.appendChild(inviteIcon()); }
    load();
    return p;
  });
  function rerender() { const p = currentPanel(); if (p && p.name === 'invite') p.rerender(); }

  async function load() {
    const my = ++gen;
    if (!canInvite(game)) { st.status = 'off'; rerender(); return; }
    if (st.status !== 'ok') { st.status = 'loading'; rerender(); }
    let rows = [], others = null;
    try { rows = (await inviteApi(game).list()) || []; } catch (e) { rows = []; }
    try { const m = (await game.backend.town.members()) || []; others = m.filter((x) => x && !x.me && x.uid !== game.state.uid).length; } catch (e) { others = null; }
    try { st.room = await game.backend.town.capacity(); } catch (e) { /* 没问到就还按上一次的说 */ }        /* 会长街的镇是 Infinity：永远住得下 */
    if (my !== gen) return;
    st.rows = rows.filter((x) => x && x.uid); st.others = others; st.status = 'ok';
    rerender();
  }

  function render(body) {
    const link = inviteLink(game);
    // ---------------- 没登录：一句话
    if (!link) {
      body.appendChild(h('div', { class: 'tn-empty tn-v-invoff' }, inviteIcon(), h('p', null, '在 bbarcade.fun 登录以后，才有自己的邀请链接。')));
      return;
    }

    // ---------------- 三步小画
    const steps = h('div', { class: 'tn-card tn-v-invsteps', role: 'list', 'aria-label': '怎么请朋友来' });
    STEPS.forEach((s, i) => {
      if (i) steps.appendChild(h('i', { class: 'tn-v-invgo2', 'aria-hidden': 'true' }, h('i', { class: 'tn-dots' }, h('i'), h('i'), h('i'))));
      steps.appendChild(h('div', { class: 'tn-v-invstep', role: 'listitem' },
        h('span', { class: 'tn-inset tn-v-invtile' }, s.art(), h('b', { class: 'tn-v-invno tn-num', 'aria-hidden': 'true' }, String(i + 1))),
        h('span', { class: 'tn-v-invcap' }, s.text)));
    });
    body.appendChild(steps);

    // ---------------- 链接 + 复制 / 分享
    const input = h('input', { class: 'tn-b-input tn-v-invurl', type: 'text', readonly: true, value: link, 'aria-label': '我的邀请链接', spellcheck: 'false', dataset: { key: 'invurl' } });
    const pick = () => { try { input.select(); input.setSelectionRange(0, input.value.length); } catch (e) { /* 不管 */ } };
    input.addEventListener('focus', pick);
    input.addEventListener('click', pick);
    input.addEventListener('keydown', (e) => { e.stopPropagation(); if (e.key === 'Escape') input.blur(); });
    body.appendChild(h('div', { class: 'tn-v-invlink' }, h('span', { class: 'tn-v-fieldwrap' }, pix('link'), input)));

    const copyB = button({ label: st.copied ? '已复制' : '复制邀请链接', icon: st.copied ? 'check' : null, class: 'tn-v-invcopy' + (st.copied ? ' done' : ''), onClick: () => copy(link, input) });
    if (!st.copied) copyB.prepend(pix('link'));
    copyB.dataset.key = 'invcopy';
    let shareB = null;
    if (canShare()) {
      shareB = button({ label: '分享', kind: 'plain', class: 'tn-v-invshare', onClick: () => share(link, input) });
      shareB.prepend(pix('plane'));
      shareB.dataset.key = 'invshare';
    }
    body.appendChild(h('div', { class: 'tn-v-cta tn-v-invcta' }, copyB, shareB));
    const full = st.others !== null && st.others + 1 >= st.room;
    body.appendChild(h('p', { class: 'tn-hint-line tn-v-invhint' }, uiIcon('home'),
      full ? townName(game.state.town) + '住满了，新朋友会住到别的镇，你们照样是好友，坐电车、走着去都能串门。'
        : '新朋友从这条链接登录，就搬进' + townName(game.state.town) + '，和你成为好友。'));

    // ---------------- 请来的朋友
    const on = st.rows.filter((f) => f.online).length;
    body.appendChild(h('div', { class: 'tn-shop-sub' }, uiIcon('friends'), '请来的朋友',
      st.status === 'ok' && st.rows.length ? h('span', { class: 'tn-num' }, st.rows.length + ' 位' + (on ? ' · ' + on + ' 在线' : '')) : null, divider()));
    if (st.status !== 'ok') { body.appendChild(loadingState('正在看谁来了…')); return; }
    if (!st.rows.length) { body.appendChild(h('p', { class: 'tn-v-invnone' }, pix('plane'), h('span', null, '朋友从链接搬来以后，会出现在这里。'))); return; }
    const list = h('div', { class: 'tn-v-flist' });
    for (const f of st.rows.slice().sort((a, b) => (b.online ? 1 : 0) - (a.online ? 1 : 0))) list.appendChild(row(f));
    body.appendChild(list);
  }

  function row(f) {
    const same = f.town === game.state.town;
    return h('div', { class: ['tn-card', 'tn-b-person', 'tn-v-friend', 'tn-v-invrow', !f.online && 'away'], dataset: { key: 'inv:' + f.uid } },
      h('div', { class: 'tn-inset tn-b-avabox' }, avatar(f.look, { class: 'tn-b-ava' })),
      h('div', { class: 'tn-col' },
        h('span', { class: 'tn-name' }, String(f.name || '朋友')),
        h('span', { class: 'tn-muted tn-small tn-row' }, uiIcon(same ? 'home' : 'tram'), townName(f.town) + (same ? ' · 同镇' : ''))),
      h('span', { class: ['tn-b-on', f.online && 'yes'] }, h('i'), f.online ? '在线' : '不在'),
      iconButton({ icon: 'home', title: '去这家串门', class: 'tn-v-visit', onClick: () => { const w = game.world; if (!w || !w.travel) return; ui.close(); w.travel({ to: 'home', uid: f.uid, town: f.town }); } }));
  }

  function flashCopied() {
    st.copied = true; rerender();
    clearTimeout(copiedT);
    copiedT = setTimeout(() => { st.copied = false; rerender(); }, 2400);
  }
  async function copy(link, input) {
    const ok = await copyText(link);
    if (ok) { sfx('coin'); toast('邀请链接复制好了，发给朋友吧', 'good'); flashCopied(); return; }
    // 两种办法都不行（很老的浏览器 / 被拦了）：把链接选中，让玩家自己复制
    toast('没复制上。长按上面的链接，自己复制一下', 'bad');
    try { input.focus(); input.select(); } catch (e) { /* 不管 */ }
  }
  async function share(link, input) {
    try { await navigator.share({ title: '扎啤小镇', text: '来扎啤小镇和我做邻居', url: link }); }
    catch (e) {
      if (e && e.name === 'AbortError') return; // 玩家自己关掉了分享
      copy(link, input);                         // 系统分享用不了：退回复制
    }
  }
}
