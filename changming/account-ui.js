/* 《长明》在 bbarcade 上的账号界面：戏牌里的登录 / 注册 / 退出。加载顺序：… ui.js → account-ui.js → combat.js → main.js
   只用游戏自己的浮层、字段和按钮样式，不另带样式表。
   ui.js 里留了五个小口子（UI.chipHTML / UI.accountNote / UI.showProfile / UI.raceNote / UI.footExtra），这里把它们接上；
   不在 bbarcade 上（CM.net.backend 不是 'bb'）时什么也不做，游戏照旧用 Claude 页面的账号。 */
(function (root) {
  'use strict';
  const CM = root.CM, UI = CM && CM.ui, N = CM && CM.net, G = CM && CM.G;
  if (!UI || !N || N.backend !== 'bb' || !N.account) return;
  const A = N.account;
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
  const $ = (q, el) => (el || root.document).querySelector(q);
  const refreshTitle = () => { if (G && !G.run && !$('#overlays .ov')) UI.showTitle(); };

  /* ---------- 开场左下角的那块小牌 ---------- */
  UI.chipHTML = () => {
    const a = A.status, s = N.status, nm = esc(N.displayName());
    const t = a === 'wait' || (a === 'in' && s === 'wait') ? ['wait', '正在认人…']
      : a === 'in' && s === 'cloud' ? ['ok', `${nm} · 云端存档已连上`]
      : a === 'in' ? ['warn', `${nm} · 云端暂时连不上`]
      : ['warn', `${nm} · 游客，点这里登录`];
    return `<button class="chip ${t[0]}" data-act="profile"><i></i><span class="seal" style="font-size:.9em">${esc(N.profile.sigil)}</span>${t[1]}</button>`;
  };

  UI.accountNote = () => {
    const a = A.status, s = N.status;
    if (a === 'wait' || (a === 'in' && s === 'wait')) return `<div class="note">正在确认你是谁，稍等一下。这期间照常能玩，进度先记在这台设备上。</div>`;
    if (a === 'in' && s === 'cloud') return `<div class="note"><b>云端存档已连上。</b>戏牌、进行中的那一局和榜上的成绩，都记在这个账号下。换一台设备，用同一个用户名和密码登录就能接着演。</div>`;
    if (a === 'in') return `<div class="note warn"><b>登录着，但云端暂时连不上。</b>进度先记在这台设备上，网络好了会自己再连；连上以后新的进度才会存到云端。</div>`;
    if (a === 'off') return `<div class="note warn"><b>账号服务没有加载出来。</b>照常能玩，进度只存在这台设备上。刷新页面可以再试一次。</div>`;
    return `<div class="note warn"><b>现在是游客。</b>进度只存在这台设备的浏览器里，成绩也上不了榜。登录以后，现有的进度会并进你的账号。</div>`;
  };

  /* ---------- 戏牌 ---------- */
  let card = null;
  UI.showProfile = () => {
    const p = N.profile;
    const acct = () => A.status === 'in'
      ? `<div class="field"><label>账号</label><b style="flex:1;font-family:var(--f-title);font-weight:400;font-size:1.1em;letter-spacing:.1em;color:#ffe6ad">${esc(A.name)}</b><button class="btn ghost small" data-act="pf-out">退出</button></div>`
      : A.status === 'out'
        ? `<div class="field"><label>账号</label><span class="sub" style="flex:1">还没登录</span><button class="btn gold small" data-act="pf-in">登录 / 注册</button></div>`
        : '';
    const html = () => UI.sheet({ cls: 'narrow', title: '戏牌', brush: true, x: true, body: `
      ${acct()}
      <div class="field"><label for="pf-name">艺名</label><input id="pf-name" maxlength="12" value="${esc(p.name)}" placeholder="${esc(N.cleanName(A.name) || '无名氏')}" autocomplete="off"></div>
      <div class="field"><label>印记</label><div class="sigils">${N.SIGILS.map(g => `<button data-act="sig" data-g="${g}" class="${g === p.sigil ? 'on' : ''}">${g}</button>`).join('')}</div></div>
      <div class="statgrid" style="grid-template-columns:repeat(3,1fr)"><div><b>${p.runs}</b><span>演过几局</span></div><div><b>${p.wins}</b><span>演到底</span></div><div><b>${p.best}</b><span>最高得分</span></div></div>
      ${UI.accountNote()}`, foot: `<button class="btn" data-act="pf-save">记下</button>` });
    const el = UI.openOv(html(), { onClose() { if (card === el) card = null; } });
    card = el;
    const redraw = () => { const i = $('#pf-name', el), v = i ? i.value : null; el.innerHTML = html(); if (v != null) $('#pf-name', el).value = v; };
    el._redraw = redraw;
    el._acts = {
      sig(b) { N.profile.sigil = b.dataset.g; redraw(); },
      'pf-save'() { N.profile.name = N.cleanName($('#pf-name', el).value); N.saveProfile(); UI.closeOv(el); UI.toast('戏牌记下了'); },
      'pf-in'() { showLogin('in'); },
      async 'pf-out'(b) {
        if (!(await UI.confirmBox('退出账号', '退出后，这台设备上不再留着你的戏牌和进度。它们都在云端，下次登录就回来。', '退出', '留着'))) return;
        b.disabled = true;
        let r = await N.signOut();
        if (r && r.unsynced) {
          if (!(await UI.confirmBox('云端现在连不上', '最新的进度没能存上去。现在退出，这台设备上还没存上去的那部分就没了。', '照样退出', '先不退'))) { b.disabled = false; return; }
          r = await N.signOut(true);
        }
        UI.closeOv(el); UI.toast('已退出账号'); refreshTitle();
      },
    };
    return el;
  };
  /* 登录状态或云端状态变了，开着的戏牌跟着重画 */
  N.on(type => { if (type === 'net' && card && card.parentNode && card._redraw) card._redraw(); });

  /* ---------- 登录 / 注册 ---------- */
  function showLogin(mode) {
    let tab = mode === 'up' ? 'up' : 'in', busy = false;
    const html = () => UI.sheet({ cls: 'narrow', title: tab === 'in' ? '登录' : '注册', brush: true, x: true, noRule: true,
      head: `<div class="tabs"><button type="button" data-act="lg-tab" data-t="in" class="${tab === 'in' ? 'on' : ''}">登录</button><button type="button" data-act="lg-tab" data-t="up" class="${tab === 'up' ? 'on' : ''}">注册</button></div>`,
      body: `<form id="lg-form" novalidate>
        <div class="field"><label for="lg-name">用户名</label><input id="lg-name" name="username" maxlength="16" autocomplete="username" autocapitalize="off" spellcheck="false"${tab === 'up' ? ' placeholder="2 到 16 个字"' : ''}></div>
        <div class="field"><label for="lg-pass">密码</label><input id="lg-pass" name="password" type="password" maxlength="72" autocomplete="${tab === 'in' ? 'current-password' : 'new-password'}"${tab === 'up' ? ' placeholder="至少 6 位"' : ''}></div>
        ${tab === 'up' ? `<div class="field"><label for="lg-again">再输一次</label><input id="lg-again" name="password2" type="password" maxlength="72" autocomplete="new-password"></div>` : ''}
        <div class="note warn" id="lg-err" role="alert" hidden></div>
        <div style="text-align:center;margin-top:1.1em"><button class="btn gold" type="submit" data-act="lg-go">${tab === 'in' ? '登录' : '注册并登录'}</button></div>
      </form>
      <div class="note">${tab === 'in'
        ? 'Big Brain Arcade 的账号和 FaceOff 是同一个：在 FaceOff 注册过的，直接用那边的用户名和密码。'
        : '注册好的账号在 Big Brain Arcade 的所有游戏和 FaceOff 里通用。<b>没有找回密码</b>，请记牢。'}</div>` });
    const el = UI.openOv(html(), { lock: true });
    el.addEventListener('submit', ev => ev.preventDefault());
    const say = t => { const e = $('#lg-err', el); if (!e) return; e.textContent = t || ''; e.hidden = !t; };
    const focus = () => { const i = $('#lg-name', el); if (i) { try { i.focus(); } catch (e) { /* 不要紧 */ } } };
    el._acts = {
      'lg-tab'(b) { if (busy || b.dataset.t === tab) return; const v = $('#lg-name', el).value; tab = b.dataset.t; el.innerHTML = html(); $('#lg-name', el).value = v; focus(); },
      async 'lg-go'(b) {
        if (busy) return;
        const name = $('#lg-name', el).value, pass = $('#lg-pass', el).value;
        if (tab === 'up') {
          const bad = A.nameError(name); if (bad) return say(bad);
          if (pass.length < 6) return say('密码太短，至少 6 位');
          if (pass !== $('#lg-again', el).value) return say('两次输入的密码不一样');
        } else if (!name.trim() || !pass) return say('请填用户名和密码');
        busy = true; b.disabled = true; say(''); const label = b.textContent; b.textContent = '稍等…';
        let r;
        try { r = await (tab === 'in' ? N.signIn(name, pass) : N.signUp(name, pass)); } catch (e) { r = { ok: false, error: '出了点问题，再试一次。' }; }
        busy = false;
        if (!r.ok) { if (b.isConnected) { b.disabled = false; b.textContent = label; } return say(r.error); }
        UI.closeOv(el, true);
        if (card && card.parentNode) UI.closeOv(card);
        UI.toast(N.status === 'cloud' ? '登录好了，云端存档已连上' : '登录好了');
        refreshTitle();
      },
    };
    focus();
    return el;
  }
  UI.showLogin = showLogin;

  /* ---------- 开场右下角：回首页 ---------- */
  UI.footExtra = () => `<a class="ibtn" href="../" style="text-decoration:none" aria-label="回 Big Brain Arcade 游戏厅" title="Big Brain Arcade"><svg class="ic" viewBox="0 0 24 24" aria-hidden="true" fill="currentColor"><path fill-rule="evenodd" d="M7.2 2.4h9.6a1 1 0 0 1 1 1v8.4l1.7 2.3a1 1 0 0 1 .2.6v6a1 1 0 0 1-1 1H5.3a1 1 0 0 1-1-1v-6a1 1 0 0 1 .2-.6l1.7-2.3V3.4a1 1 0 0 1 1-1Zm1.3 3.1v5.2h7V5.5h-7Zm2 10.6v2.7h3v-2.7h-3Z"/><circle cx="8.3" cy="13.4" r=".9"/><circle cx="15.7" cy="13.4" r=".9"/></svg></a>`;

  /* ---------- 对台戏大厅里的那句提示 ---------- */
  UI.raceNote = () => `<div class="note">把暗号发给朋友，对方打开这一页、填同一个暗号就能进班。不登录也能对台。</div>`;
})(typeof window !== 'undefined' ? window : globalThis);
