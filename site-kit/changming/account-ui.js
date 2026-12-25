/* 《长明》在 bbarcade 上的账号界面：开场的小牌、戏牌里的账号和退出。登录和注册在进门的那一屏，见 gate.js。
   加载顺序：… ui.js → account-ui.js → gate.js → combat.js → main.js
   只用游戏自己的浮层、字段和按钮样式，不另带样式表。
   ui.js 里留了五个小口子（UI.chipHTML / UI.accountNote / UI.showProfile / UI.raceNote / UI.footExtra），这里把它们接上；
   不在 bbarcade 上（CM.net.backend 不是 'bb'）时什么也不做，游戏照旧用 Claude 页面的账号。 */
(function (root) {
  'use strict';
  const CM = root.CM, UI = CM && CM.ui, N = CM && CM.net;
  if (!UI || !N || N.backend !== 'bb' || !N.account) return;
  const A = N.account;
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
  const $ = (q, el) => (el || root.document).querySelector(q);

  /* ---------- 开场左下角的那块小牌 ---------- */
  UI.chipHTML = () => {
    const a = A.status, s = N.status, nm = esc(N.displayName());
    const t = a !== 'in' || s === 'wait' ? ['wait', '正在认人…']
      : s === 'cloud' ? ['ok', `${nm} · 云端存档已连上`]
      : ['warn', `${nm} · 云端暂时连不上`];
    return `<button class="chip ${t[0]}" data-act="profile"><i></i><span class="seal" style="font-size:.9em">${esc(N.profile.sigil)}</span>${t[1]}</button>`;
  };

  UI.accountNote = () => {
    const a = A.status, s = N.status;
    if (a !== 'in' || s === 'wait') return `<div class="note">正在连云端，稍等一下。</div>`;
    if (s === 'cloud') return `<div class="note"><b>云端存档已连上。</b>戏牌、进行中的那一局和榜上的成绩，都记在这个账号下。换一台设备，用同一个用户名和密码登录就能接着演。</div>`;
    return `<div class="note warn"><b>云端暂时连不上。</b>进度先记在这台设备上，网络好了会自己再连，连上就补存到云端。</div>`;
  };

  /* ---------- 戏牌 ---------- */
  let card = null, naming = null; /* naming：正在改用户名时框里的字和提示 { v, err, busy } */
  UI.showProfile = () => {
    const p = N.profile;
    naming = null;
    const acct = () => naming ? `<div class="field"><label for="pf-user">用户名</label><input id="pf-user" maxlength="24" value="${esc(naming.v)}" autocomplete="username" autocapitalize="off" spellcheck="false"><button class="btn small" data-act="pf-rename"${naming.busy ? ' disabled' : ''}>${naming.busy ? '稍等…' : '改'}</button></div>
      <div class="note${naming.err ? ' warn' : ''}" role="alert">${esc(naming.err || '以后用新名字登录，密码和戏牌都不变。')}</div>` : `<div class="field"><label>账号</label><b style="flex:1;font-family:var(--f-title);font-weight:400;font-size:1.1em;letter-spacing:.1em;color:#ffe6ad">${esc(A.name)}</b>${A.rename ? '<button class="btn ghost small" data-act="pf-name-edit">改名</button>' : ''}<button class="btn ghost small" data-act="pf-out">退出</button></div>`;
    const html = () => UI.sheet({ cls: 'narrow', title: '戏牌', brush: true, x: true, body: `
      ${acct()}
      <div class="field"><label for="pf-name">艺名</label><input id="pf-name" maxlength="24" value="${esc(p.name)}" placeholder="${esc(N.cleanName(A.name) || '无名氏')}" autocomplete="off"></div>
      <div class="field"><label>印记</label><div class="sigils">${N.SIGILS.map(g => `<button data-act="sig" data-g="${g}" class="${g === p.sigil ? 'on' : ''}">${g}</button>`).join('')}</div></div>
      <div class="statgrid" style="grid-template-columns:repeat(3,1fr)"><div><b>${p.runs}</b><span>演过几局</span></div><div><b>${p.wins}</b><span>演到底</span></div><div><b>${p.best}</b><span>最高得分</span></div></div>
      ${UI.accountNote()}`, foot: `<button class="btn" data-act="pf-save">记下</button>` });
    const el = UI.openOv(html(), { onClose() { if (card === el) card = null; } });
    card = el;
    const redraw = () => { const i = $('#pf-name', el), v = i ? i.value : null, u = $('#pf-user', el); if (u && naming) naming.v = u.value; el.innerHTML = html(); if (v != null) $('#pf-name', el).value = v; };
    el._redraw = redraw;
    el._acts = {
      sig(b) { N.profile.sigil = b.dataset.g; redraw(); },
      'pf-save'() { N.profile.name = N.cleanName($('#pf-name', el).value); N.saveProfile(); UI.closeOv(el); UI.toast('戏牌记下了'); },
      'pf-name-edit'() { naming = { v: A.name, err: '', busy: false }; redraw(); const i = $('#pf-user', el); if (i) { i.focus(); i.select(); } },
      async 'pf-rename'() {
        const i = $('#pf-user', el), v = i.value.trim(); if (naming.busy) return;
        if (v === A.name) { naming = null; redraw(); return; }
        const me = naming; me.busy = true; me.err = ''; redraw();
        const r = await A.rename(v);
        if (naming !== me) return;
        me.busy = false;
        if (r.ok) { naming = null; N.saveProfile(); UI.toast('改好了，以后用新名字登录'); } else me.err = r.error; /* 存一次戏牌：没填艺名的，榜上的名字跟着换 */
        if (card === el) redraw();
      },
      async 'pf-out'(b) {
        if (!(await UI.confirmBox('退出账号', '退出后，这台设备上不再留着你的戏牌和进度。它们都在云端，下次登录就回来。', '退出', '留着'))) return;
        b.disabled = true;
        let r = await N.signOut();
        if (r && r.unsynced) {
          if (!(await UI.confirmBox('云端现在连不上', '最新的进度没能存上去。现在退出，这台设备上还没存上去的那部分就没了。', '照样退出', '先不退'))) { b.disabled = false; return; }
          r = await N.signOut(true);
        }
        UI.closeOv(el); /* 退出以后，gate.js 会带回登录页 */
      },
    };
    return el;
  };
  /* 登录状态或云端状态变了，开着的戏牌跟着重画 */
  N.on(type => { if (type === 'net' && card && card.parentNode && card._redraw) card._redraw(); });

  /* ---------- 开场右下角：回首页 ---------- */
  UI.footExtra = () => `<a class="ibtn" href="../" style="text-decoration:none" aria-label="回 Big Brain Arcade 游戏厅" title="Big Brain Arcade"><svg class="ic" viewBox="0 0 24 24" aria-hidden="true" fill="currentColor"><path fill-rule="evenodd" d="M7.2 2.4h9.6a1 1 0 0 1 1 1v8.4l1.7 2.3a1 1 0 0 1 .2.6v6a1 1 0 0 1-1 1H5.3a1 1 0 0 1-1-1v-6a1 1 0 0 1 .2-.6l1.7-2.3V3.4a1 1 0 0 1 1-1Zm1.3 3.1v5.2h7V5.5h-7Zm2 10.6v2.7h3v-2.7h-3Z"/><circle cx="8.3" cy="13.4" r=".9"/><circle cx="15.7" cy="13.4" r=".9"/></svg></a>`;

  /* ---------- 对台戏大厅里的那句提示 ---------- */
  UI.raceNote = () => `<div class="note">把暗号发给朋友，对方打开这一页、登录以后填同一个暗号就能进班。</div>`;
})(typeof window !== 'undefined' ? window : globalThis);
