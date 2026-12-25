/* 《长明》在 bbarcade 上的进门处：必须登录才能玩。加载顺序：… account-ui.js → gate.js → combat.js → main.js
   main.js 开锣前先等 CM.gate()，它只在“登录好了，而且这个账号的云端存档取回来了”之后兑现；在那之前游戏的按钮、键盘一样都没接上。
   - 已经登录（在首页或别的游戏里登过）：不出现登录页，取到存档直接开场。
   - 没登录：整屏登录页，没有“先玩玩看”的口子。这台设备上有以前没登录时留下的进度，会写明“一起带进账号”。
   - 云端存档取不到：停在这里，可以再试，网络回来也会自己再试。不先放进去，是怕新开的一局盖掉云端那局没演完的。
   - 没登录时留下的一局和账号里的一局都没演完：让玩家选一局，选之前两局都留着。
   - 开演以后退出登录（在这里、在首页、在别的标签页都算）：把这一局收好，回到登录页。
   画面用游戏自己的幕布、灯和水墨人物，登录框是从台口垂下来的一轴宣纸。样式在 gate.css。 */
(function (root) {
  'use strict';
  const CM = (root.CM = root.CM || {}), doc = root.document;
  const UI = CM.ui, N = CM.net, G = CM.G, A = (root.BB && root.BB.auth) || null, art = CM.art || {};
  const KEY = 'bb.auth';
  const wait = ms => new Promise(r => setTimeout(r, ms));
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
  const hasToken = () => { try { return !!root.localStorage.getItem(KEY); } catch (e) { return false; } };
  CM.reload = CM.reload || (() => root.location.reload());

  /* ---------- 小图标：毛笔画的，跟人物一个手法 ---------- */
  const ic = (d, vb) => `<svg viewBox="${vb || '0 0 32 32'}" aria-hidden="true" focusable="false">${d}</svg>`;
  const IC = {
    /* 戏台上的偶：发髻、脸、肩 */
    who: ic('<path d="M15.6 2.4C18 2 19.6 3.6 19.2 5.6C18.9 7 17.8 7.7 16.4 7.7C14.8 7.7 13.6 6.8 13.5 5.3C13.4 3.8 14.3 2.6 15.6 2.4Z"/><path d="M10.2 11.6C10.6 8.6 13 7.4 16.3 7.5C19.8 7.6 22 9.2 22.1 12.4C22.2 16.6 19.6 20.3 16 20.2C12.4 20.1 9.7 15.8 10.2 11.6ZM12 12.6C12 15.6 13.8 18.4 16.1 18.4C18.5 18.4 20.3 15.6 20.3 12.7C18 12.6 15 12 13.4 10.6C13 11.4 12.6 12.2 12 12.6Z" fill-rule="evenodd"/><path d="M4.4 29.6C5 24.6 8.4 22 12.6 21.2C13.8 23 15 23.9 16.2 23.8C17.4 23.8 18.6 22.8 19.6 21.2C24 22 27.2 24.8 27.6 29.2C24 30.2 20.4 30 16.4 30.2C12 30.4 8 30.2 4.4 29.6Z"/>'),
    /* 老式横锁 */
    lock: ic('<path d="M9.2 14.6C8.4 8 10.6 3.4 16 3.2C21.6 3 23.8 7.6 23 14.4L20.4 14.5C20.9 9.2 19.6 5.8 16 5.9C12.5 6 11.2 9.4 11.8 14.6Z"/><path d="M4.6 14.8C12 13.8 20 13.8 27.6 14.6C28.4 19 28.2 23.8 27.4 28C20 29.2 12 29.2 4.8 28.2C3.8 23.8 3.8 19 4.6 14.8ZM16.1 18.2C14.6 18.2 13.6 19.2 13.7 20.5C13.7 21.4 14.2 22 14.9 22.4L14.4 25.6H17.9L17.3 22.4C18.1 22 18.5 21.3 18.5 20.5C18.5 19.2 17.5 18.2 16.1 18.2Z" fill-rule="evenodd"/>'),
    tick: ic('<path d="M4.6 17.4C6.6 17.6 9.4 20.6 11.6 24.4C15 16.4 20.6 9.6 28 5.2C22.4 11.4 16.8 19 13 28.2C11.8 28.8 10.8 28.6 10.2 27.6C8.4 23.8 6.6 20.6 4.6 17.4Z"/>'),
    /* 街机摇杆：回游戏厅 */
    home: ic('<path d="M16 2.6C19.2 2.5 21.6 4.8 21.6 7.9C21.6 10.5 19.9 12.5 17.6 13.1L18 20.6H25.4C27.6 20.6 28.8 22 28.8 24.2V28.6C20.4 29.4 11.6 29.4 3.2 28.6V24.2C3.2 22 4.4 20.6 6.6 20.6H14L14.4 13.1C12.1 12.5 10.4 10.5 10.4 7.9C10.4 4.8 12.8 2.7 16 2.6ZM22.6 23.2C21.4 23.2 20.6 24 20.6 25.1C20.6 26.2 21.4 27 22.6 27C23.8 27 24.6 26.2 24.6 25.1C24.6 24 23.8 23.2 22.6 23.2Z" fill-rule="evenodd"/>'),
  };
  const flame = (art.icon && art.icon.flame) || '';
  const heart = (art.icon && art.icon.heart) || '';
  const stroke = '<svg class="g-stroke" viewBox="0 0 100 10" preserveAspectRatio="none" aria-hidden="true"><path d="M1 5.6C18 2.4 46 1.4 99 3.4C80 4.6 66 5.6 52 8.2C34 9.6 14 9 1 5.6Z"/></svg>';

  /* ---------- 台子和挂轴 ---------- */
  let gate = null, paper = null;
  function stage() {
    if (gate) return;
    const app = doc.getElementById('app');
    gate = doc.createElement('section');
    gate.className = 'gate'; gate.setAttribute('aria-label', '登录《长明》');
    const has = art.hero && art.puppet && CM.ENEMIES;
    gate.innerHTML = `${art.defs ? `<svg class="defs" aria-hidden="true"><defs>${art.defs()}</defs></svg>` : ''}
      <div class="g-set" aria-hidden="true">
        <div class="g-lamp">${flame}</div>
        ${has ? `<div class="g-shade">${art.puppet(CM.ENEMIES.lampkeeper.art)}</div><div class="g-hero">${art.hero()}</div>` : ''}
      </div>
      <header class="g-name"><h1>长明</h1><span class="seal" aria-hidden="true">离杆人</span></header>
      <div class="g-hang">
        <svg class="g-cord" viewBox="0 0 200 60" preserveAspectRatio="none" aria-hidden="true"><path d="M24 60L100 2L176 60" fill="none"/></svg>
        <div class="g-rod top" aria-hidden="true"></div>
        <div class="g-roll"><div class="g-silk"><div class="g-paper" id="g-paper"></div></div></div>
        <div class="g-rod" aria-hidden="true"></div>
      </div>
      <a class="ibtn g-home" href="../" aria-label="回 Big Brain Arcade 游戏厅" title="Big Brain Arcade">${IC.home}</a>`;
    app.appendChild(gate);
    paper = gate.querySelector('#g-paper');
    const weave = doc.querySelector('.cloth .weave');
    if (weave && art.screenTexture) weave.style.backgroundImage = art.screenTexture();
    app.classList.add('gated');
  }
  function show(cls, html) { stage(); paper.className = 'g-paper ' + cls; paper.innerHTML = html; }
  const $ = q => paper.querySelector(q);
  function lift() { /* 收轴，露出戏台 */
    doc.getElementById('app').classList.remove('gated');
    if (!gate) return;
    const g = gate; gate = paper = null;
    const d = g.querySelector('svg.defs'); if (d) d.remove(); /* 游戏自己会放一份，编号不能重 */
    g.classList.add('out'); g.setAttribute('aria-hidden', 'true'); g.inert = true;
    setTimeout(() => g.remove(), 520);
  }

  /* ---------- 等一等 ---------- */
  const showWait = text => show('is-wait', `<div class="g-flame">${flame}</div><p class="g-say" role="status">${text}</p>`);
  /* 过一会儿还没好才出声，免得已经登录的人每次都看到一闪 */
  function soon(text, p) { let done = false; p.then(() => { done = true; }, () => { done = true; }); return Promise.race([p, wait(500)]).then(() => { if (!done) showWait(text); return p; }); }

  /* ---------- 一句话加按钮 ---------- */
  function showStop(title, text, yes, no) {
    return new Promise(res => {
      show('is-stop', `<h2 class="g-h">${title}</h2><p class="g-text">${text}</p><button type="button" class="g-go" data-g="yes"><span>${yes}</span></button>${no ? `<button type="button" class="g-alt" data-g="no">${no}</button>` : ''}`);
      const off = [];
      const end = v => { off.forEach(f => f()); res(v); };
      $('[data-g="yes"]').addEventListener('click', () => end('yes'));
      if (no) $('[data-g="no"]').addEventListener('click', () => end('no'));
      const again = () => end('yes'); /* 网络回来、或者过了 20 秒，自己再试一次 */
      root.addEventListener('online', again); off.push(() => root.removeEventListener('online', again));
      const t = setInterval(() => { if (!doc.hidden) again(); }, 20000); off.push(() => clearInterval(t));
      if (A) off.push(A.on(() => { if (A.status !== 'in') end('yes'); }));
    });
  }

  /* ---------- 登录 / 注册 ---------- */
  const seat = run => { const act = CM.ACTS && CM.ACTS[run.act]; return (act ? act.name : '戏台') + ' · 第 ' + ((run.path || []).length || 1) + ' 步'; };
  function carried() {
    const g = N && N.guestProgress ? N.guestProgress() : null; if (!g) return '';
    const bits = []; if (g.run) bits.push('没演完的一局'); if (g.best) bits.push('最高 ' + g.best + ' 分');
    return `<div class="g-carry"><i>${flame}</i><p><b>这台设备上的进度<wbr>一起带进账号</b>${bits.length ? `<small>${bits.join('，')}</small>` : ''}</p></div>`;
  }
  const say = r => /先不登录/.test(r.error || '') ? '连不上账号服务器，看看网络再试' : r.error || '出了点问题，再试一次';
  function showSign() {
    return new Promise(res => {
      let tab = N.guestProgress && N.guestProgress() ? 'up' : 'in', busy = false;
      const keep = { name: '', pass: '' };
      const off = A.on(() => { if (A.status === 'in' && !busy) end(); }); /* 在别的标签页登录了 */
      const end = () => { off(); res(); };
      const draw = () => {
        const up = tab === 'up';
        show('is-sign', `
          <div class="g-tabs" role="tablist">
            <button type="button" role="tab" data-t="in" aria-selected="${!up}">登录${stroke}</button>
            <button type="button" role="tab" data-t="up" aria-selected="${up}">注册${stroke}</button>
          </div>
          <form id="g-form" novalidate>
            <label class="g-field">${IC.who}<input id="g-name" name="username" type="text" maxlength="24" autocomplete="username" autocapitalize="off" spellcheck="false" aria-label="用户名" placeholder="${up ? '起个用户名' : '用户名'}"></label>
            <label class="g-field">${IC.lock}<input id="g-pass" name="password" type="password" maxlength="72" autocomplete="${up ? 'new-password' : 'current-password'}" aria-label="密码" placeholder="${up ? '密码，至少 6 位' : '密码'}"></label>
            ${up ? `<label class="g-field">${IC.tick}<input id="g-again" name="password2" type="password" maxlength="72" autocomplete="new-password" aria-label="再输一次密码" placeholder="再输一次密码"></label>` : ''}
            <p class="g-err" id="g-err" role="alert"></p>
            <button type="submit" class="g-go" id="g-go"><span>${up ? '注册' : '登录'}</span></button>
          </form>
          ${carried()}
          <p class="g-foot">${up ? '密码找不回来，请记牢。' : '在 FaceOff 注册过的，直接登录。'}</p>`);
        const name = $('#g-name'), pass = $('#g-pass'), again = $('#g-again'), err = $('#g-err'), go = $('#g-go');
        name.value = keep.name; pass.value = keep.pass;
        const fail = (t, el) => { err.textContent = t; if (el) { try { el.focus(); } catch (e) { /* 不要紧 */ } } };
        [name, pass, again].forEach(i => i && i.addEventListener('input', () => { err.textContent = ''; keep.name = name.value; keep.pass = pass.value; }));
        paper.querySelectorAll('[data-t]').forEach(b => b.addEventListener('click', () => { if (busy || b.dataset.t === tab) return; keep.name = name.value; keep.pass = pass.value; tab = b.dataset.t; draw(); }));
        $('#g-form').addEventListener('submit', async ev => {
          ev.preventDefault(); if (busy) return;
          const n = name.value.trim(), p = pass.value;
          if (!n) return fail('先填用户名', name);
          if (up) { const bad = A.nameError(n); if (bad) return fail(bad, name); }
          if (!p) return fail('密码还没填', pass);
          if (up && p.length < 6) return fail('密码至少 6 位', pass);
          if (up && p !== again.value) return fail('两次输入的密码不一样', again);
          busy = true; go.disabled = true; go.classList.add('busy'); err.textContent = '';
          let r; try { r = await (up ? A.signUp(n, p) : A.signIn(n, p)); } catch (e) { r = { ok: false }; }
          busy = false;
          if (r.ok || A.status === 'in') return end();
          go.disabled = false; go.classList.remove('busy'); fail(say(r), r.code === 'invalid_credentials' ? pass : null);
        });
        if (!root.matchMedia || !root.matchMedia('(pointer: coarse)').matches) { try { name.focus({ preventScroll: true }); } catch (e) { /* 不要紧 */ } }
      };
      draw();
    });
  }

  /* ---------- 两局都没演完：选一局 ---------- */
  const when = t => { if (!t) return ''; const d = new Date(t); return `${d.getMonth() + 1} 月 ${d.getDate()} 日 ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`; };
  function showChoice(c) {
    return new Promise(res => {
      let pick = null;
      const slip = (k, label, r) => `<button type="button" class="g-slip" role="radio" aria-checked="false" data-k="${k}"><small>${label}</small><b>${esc(seat(r))}</b><span class="g-nums"><i class="hp">${heart}</i>${+r.hp || 0}<em>${(r.deck || []).length} 张牌</em></span><small>${when(r.savedAt)}</small></button>`;
      show('is-pick', `<h2 class="g-h">两局都没演完</h2><p class="g-text">只能接着演一局，另一局就此收场。</p>
        <div class="g-slips" role="radiogroup" aria-label="接着演哪一局">${slip('guest', '这台设备上的', c.guest)}${slip('account', '账号里的', c.account)}</div>
        <button type="button" class="g-go" disabled><span>接着演</span></button>`);
      const go = $('.g-go'), all = [...paper.querySelectorAll('.g-slip')];
      all.forEach(b => b.addEventListener('click', () => { pick = b.dataset.k; all.forEach(x => x.setAttribute('aria-checked', String(x === b))); go.disabled = false; }));
      const off = A.on(() => { if (A.status !== 'in') { off(); res(null); } });
      go.addEventListener('click', () => { if (!pick) return; off(); res(pick); });
    });
  }

  /* ---------- 开演以后盯着登录状态 ---------- */
  function watch(uid) {
    const had = hasToken();
    let gone = false;
    /* 别的设备也演过：停下来挑一局。这台没往下演过的、那一局在别处已经收场的，不用问，直接接上最新的 */
    N.onFork = async c => {
      if (gone || N.race) return;
      UI.closeAll();
      const k = c.ended || c.idle ? 'account' : await showChoice(c);
      if (gone || !k) return;
      N.pickRun(c, k === 'guest' ? 'here' : 'there');
      if (k === 'guest') return lift();
      gone = true; showWait('正在取你的存档'); CM.store.set = () => {}; CM.reload();
    };
    const bye = async () => {
      if (gone) return; gone = true;
      /* 在别处退出的：这一局先存在这台设备上，net-bb.js 会替这个账号收起来，下次登录放回去 */
      if (!N.leaving) { try { if (G.run && !G.run.over && !G.busy) UI.save(false); } catch (e) { /* 存过的那份还在 */ } }
      if (N.race) { try { N.raceLeave(); } catch (e) { /* 已经断了 */ } }
      UI.closeAll(); showWait('回到登录页');
      await Promise.race([N.settled(), wait(1500)]);
      CM.store.set = () => {}; /* 页面关掉前的最后一次自动存档不能再写，不然会变成“没有主人的进度” */
      CM.reload();
    };
    A.on(() => { if (!A.user || A.user.id !== uid) bye(); });
    const look = () => { if (had && !hasToken()) bye(); };
    root.addEventListener('storage', ev => { if (ev.key === KEY || ev.key === null) look(); });
    root.addEventListener('pageshow', look); /* 按“后退”回到这一页 */
    doc.addEventListener('visibilitychange', () => { if (!doc.hidden) look(); });
  }

  /* ---------- 进门 ---------- */
  let opened = null;
  CM.gate = () => opened || (opened = (async () => {
    /* 账号文件没加载出来，或者游戏没接上账号：不放行，只能重来 */
    if (!A || !N || A.status === 'off' || N.backend !== 'bb') { for (;;) { await showStop('账号没连上', '登录要用的东西没加载出来。看看网络，再试一次。', '再试一次'); CM.reload(); await wait(3000); } }
    for (;;) {
      if (A.status === 'wait') await soon('正在认人', A.ready);
      if (!N.begun) N.init(); /* 账号认得太快，net-bb.js 还没来得及听到 */
      if (A.status !== 'in') await soon('正在认人', Promise.race([N.settled(), wait(3000)])); /* 先把上一个账号留下的进度收好，登录页才知道有哪些要带进去 */
      if (A.status !== 'in') { await showSign(); showWait('正在取你的存档'); }
      const uid = A.user && A.user.id;
      await soon('正在取你的存档', N.settled());
      if (A.status !== 'in' || A.user.id !== uid) continue;
      if (N.status !== 'cloud') { /* 刚才没取到，或者还没取过 */
        await soon('正在取你的存档', N.init());
        if (A.status !== 'in' || A.user.id !== uid) continue;
      }
      if (N.status !== 'cloud') {
        const v = await showStop('存档没取到', '账号没问题，只是现在连不上云端。网络好了会自己再试。', '再试一次', '换个账号');
        if (v === 'no') await A.signOut();
        if (A.status === 'in') showWait('正在取你的存档');
        continue;
      }
      if (N.runChoice) {
        const k = await showChoice(N.runChoice);
        if (!k || A.status !== 'in' || A.user.id !== uid) continue;
        N.chooseRun(k);
      }
      watch(uid); lift();
      return;
    }
  })());
})(typeof window !== 'undefined' ? window : globalThis);
