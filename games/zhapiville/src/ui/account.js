/* 账号：游客 → 说明 + 用户名 / 密码 + 登录 / 注册；已登录 → 名字（能改） + 退出登录。底下一个回游戏厅的链接。
   game.backend.account：{ status: 'guest'|'in', name, signIn, signUp, signOut, canRename, rename }。
   没有 BB.auth（单独打开游戏文件夹）时登录不了，只写一句“在 bbarcade.fun 上才能登录”。
   游客在本地模式下登录成功：配了 window.TOWN_SERVER 就 reload，按新身份重新进城；没配就提示联网存档还没开通。 */
import { h, openPanel, uiIcon, button, sfx, currentPanel } from './core.js';

function useCss() {
  if (document.getElementById('tn-b-css')) return;
  document.head.appendChild(h('link', { id: 'tn-b-css', rel: 'stylesheet', href: new URL('./panels-b.css', import.meta.url).href }));
}
const errText = (r, fb) => (r && r.error ? (typeof r.error === 'string' ? r.error : r.error.msg) : '') || fb;

export default function register(ui, game) {
  useCss();
  const st = { user: '', err: '', busy: '', done: false, naming: false, neu: '' };

  ui.registerPanel('account', () => {
    st.err = ''; st.busy = ''; st.naming = false;
    return openPanel({ name: 'account', title: '账号', icon: 'user', width: 220, coins: false, cls: 'tn-b-account', render });
  });
  function rerender() { const p = currentPanel(); if (p && p.name === 'account') p.rerender(); }

  // 自己的小脑袋（和留言板名单一样，从人物图里裁上半截）；没图就用账号图标
  function avatar() {
    const sp = game.world && game.world.charSprite ? game.world.charSprite(game.state.look, 'idle_down_0') : null;
    if (!sp) return uiIcon('user');
    const cv = h('canvas', { class: 'tn-b-ava', width: 20, height: 18, style: { width: 'calc(20 * var(--u))', height: 'calc(18 * var(--u))' }, 'aria-hidden': 'true' });
    const g = cv.getContext('2d'); g.imageSmoothingEnabled = false;
    g.drawImage(sp.canvas, sp.x + 2, sp.y + (sp.h > 32 ? sp.h - 34 : 1), 20, 18, 0, 0, 20, 18);
    return cv;
  }

  function canLogin() {
    const auth = typeof window !== 'undefined' && window.BB && window.BB.auth;
    return !!(auth && auth.status !== 'off' && typeof auth.signIn === 'function');
  }

  function render(body) {
    const acc = game.backend.account || { status: 'guest' };
    const B = game.backend;
    if (acc.status === 'in') {
      body.appendChild(h('div', { class: 'tn-card tn-b-who' },
        h('div', { class: 'tn-inset tn-b-uico' }, avatar()),
        h('div', { class: 'tn-col' }, h('span', { class: 'tn-muted tn-small' }, '已登录'), h('span', { class: 'tn-name' }, acc.name || game.state.name)),
        acc.canRename && !st.naming ? h('button', { type: 'button', class: 'tn-b-pen', 'aria-label': '改用户名', title: '改用户名', onClick: () => { st.naming = true; st.neu = acc.name; st.err = ''; sfx('pencil'); rerender(); const i = document.querySelector('.tn-b-account [data-key="neu"]'); if (i) { i.focus(); i.select(); } } }) : null,
      ));
      if (st.naming) { body.appendChild(rename(acc)); return; }
      if (B.mode === 'remote') body.appendChild(h('p', { class: 'tn-hint-line' }, uiIcon('check'), '进度存在服务器上，换台设备登录也在。'));
      else body.appendChild(h('p', { class: 'tn-hint-line' }, uiIcon('lock'), st.done || !window.TOWN_SERVER ? '登录好了。联网存档还没开通，现在的进度还是存在这台设备上。' : '进度现在还存在这台设备上。'));
      const out = button({ label: st.busy === 'out' ? '正在退出…' : '退出登录', kind: 'plain', disabled: !!st.busy, onClick: async () => {
        st.busy = 'out'; rerender();
        try { await acc.signOut(); } catch (e) { /* 不管 */ }
        st.busy = ''; st.done = false;
        ui.toast('退出了', 'info');
        // 联网模式退出：后端会发 'mode'，game.js 自己刷新；本地模式就地重画
        rerender();
      } });
      body.appendChild(h('div', { class: 'tn-b-center' }, out));
    } else {
      body.appendChild(h('div', { class: 'tn-card tn-b-who' },
        h('div', { class: 'tn-inset tn-b-uico' }, avatar()),
        h('div', { class: 'tn-col' }, h('span', { class: 'tn-name' }, '现在是游客'), h('span', { class: 'tn-muted tn-small' }, B.persistent === false ? '隐私模式：关掉页面进度就没了' : '进度只存在这台设备上')),
      ));
      if (!canLogin()) {
        body.appendChild(h('p', { class: 'tn-b-nologin tn-muted' }, uiIcon('lock'), '在 bbarcade.fun 上才能登录'));
      } else body.appendChild(form());
    }
    body.appendChild(h('a', { class: 'tn-b-home', href: '../' }, uiIcon('home'), h('span', null, '回游戏厅')));
  }

  function rename(acc) {
    const neu = h('input', { class: 'tn-b-input', type: 'text', autocomplete: 'username', placeholder: '新的用户名', 'aria-label': '新的用户名', value: st.neu, maxlength: 24, dataset: { key: 'neu' } });
    const errEl = h('p', { class: 'tn-b-ferr tn-bad tn-small', role: 'alert' }, st.err);
    neu.addEventListener('input', () => { st.neu = neu.value; if (st.err) { st.err = ''; errEl.textContent = ''; } });
    neu.addEventListener('keydown', (e) => { e.stopPropagation(); if (e.key === 'Enter') { e.preventDefault(); go(); } if (e.key === 'Escape') back(); });
    const back = () => { st.naming = false; st.err = ''; rerender(); };
    async function go() {
      if (st.busy) return;
      const name = neu.value.trim();
      if (!name) { errEl.textContent = st.err = '先写上新名字'; neu.focus(); sfx('bad'); return; }
      if (name === acc.name) return back();
      st.busy = 'name'; st.err = ''; rerender();
      let r;
      try { r = await acc.rename(name); } catch (e) { r = { ok: false, error: '没连上，等会儿再试' }; }
      st.busy = '';
      if (r && r.ok) { st.naming = false; sfx('coin'); ui.toast('改好了，以后用“' + r.name + '”登录', 'good'); }
      else { st.err = errText(r, '没改成'); sfx('bad'); }
      rerender();
    }
    return h('form', { class: 'tn-b-form2', onSubmit: (e) => { e.preventDefault(); go(); } },
      h('label', { class: 'tn-b-field2' }, uiIcon('user'), neu),
      errEl,
      h('div', { class: 'tn-b-btns' }, button({ label: '不改了', kind: 'plain', disabled: !!st.busy, onClick: back }), button({ label: st.busy ? '正在改…' : '就叫这个', disabled: !!st.busy, onClick: go })),
      h('p', { class: 'tn-muted tn-small tn-b-fnote' }, '以后用新名字登录，密码和进度都不变。'),
    );
  }

  function form() {
    const user = h('input', { class: 'tn-b-input', type: 'text', autocomplete: 'username', placeholder: '用户名', 'aria-label': '用户名', value: st.user, maxlength: 24, dataset: { key: 'user' } });
    const pass = h('input', { class: 'tn-b-input', type: 'password', autocomplete: 'current-password', placeholder: '密码', 'aria-label': '密码', maxlength: 64, dataset: { key: 'pass' } });
    user.addEventListener('input', () => { st.user = user.value; if (st.err) { st.err = ''; errEl.textContent = ''; } });
    pass.addEventListener('input', () => { if (st.err) { st.err = ''; errEl.textContent = ''; } });
    for (const el of [user, pass]) el.addEventListener('keydown', (e) => { e.stopPropagation(); if (e.key === 'Enter') { if (el === user) pass.focus(); else go('in'); } if (e.key === 'Escape') el.blur(); });
    const errEl = h('p', { class: 'tn-b-ferr tn-bad tn-small', role: 'alert' }, st.err);
    const inB = button({ label: st.busy === 'in' ? '正在登录…' : '登录', disabled: !!st.busy, onClick: () => go('in') });
    const upB = button({ label: st.busy === 'up' ? '正在注册…' : '注册', kind: 'plain', disabled: !!st.busy, onClick: () => go('up') });

    async function go(kind) {
      if (st.busy) return;
      const name = user.value.trim(), pw = pass.value;
      if (!name) { st.err = '先填用户名'; errEl.textContent = st.err; user.focus(); sfx('bad'); return; }
      if (!pw) { st.err = '密码还没填'; errEl.textContent = st.err; pass.focus(); sfx('bad'); return; }
      st.busy = kind; st.err = ''; rerender();
      const acc = game.backend.account;
      let r;
      try { r = await (kind === 'in' ? acc.signIn(name, pw) : acc.signUp(name, pw)); } catch (e) { r = { ok: false, error: '没连上，等会儿再试' }; }
      st.busy = '';
      if (r && r.ok) {
        sfx('coin');
        st.user = '';
        if (game.backend.mode === 'local' && window.TOWN_SERVER) {
          ui.toast(kind === 'in' ? '登录好了，正在按新身份进镇…' : '注册好了，正在进镇…', 'good');
          setTimeout(() => location.reload(), 700);
        } else {
          st.done = true;
          ui.toast(kind === 'in' ? '登录好了' : '注册好了，已经登录', 'good');
        }
      } else st.err = errText(r, kind === 'in' ? '没登录上' : '没注册成');
      rerender();
    }

    return h('form', { class: 'tn-b-form2', onSubmit: (e) => { e.preventDefault(); go('in'); } },
      h('label', { class: 'tn-b-field2' }, uiIcon('user'), user),
      h('label', { class: 'tn-b-field2' }, uiIcon('lock'), pass),
      errEl,
      h('div', { class: 'tn-b-btns' }, upB, inB),
      h('p', { class: 'tn-muted tn-small tn-b-fnote' }, '用 bbarcade 的账号就行。登录以后名字就是账号名。'),
    );
  }
}
