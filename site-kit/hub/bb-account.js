/* bbarcade 首页右上角的账号按钮和登录面板。加载顺序：vendor/supabase.js → bb-config.js → bb-auth.js → bb-account.js
   在这里登录一次，进每个游戏都认得（同一个域名下共用登录状态）。
   页面上平时只多一枚币，不多一个字；字都在点开的面板里。
   账号服务没加载出来（BB.auth.status === 'off'）时什么也不显示，首页照旧。 */
(function (root) {
  'use strict';
  var doc = root.document, BB = root.BB, A = BB && BB.auth;
  if (!doc || !A || A.status === 'off') return;
  var esc = function (s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); };
  var PERSON = '<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="8.2" r="3.7"/><path d="M4.8 20.2c.9-3.9 3.7-5.9 7.2-5.9s6.3 2 7.2 5.9"/></svg>';
  var PEN = '<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4.5 19.5l1-4.2L16.2 4.6a2 2 0 0 1 2.9 0l.3.3a2 2 0 0 1 0 2.9L8.7 18.5z"/><path d="M14.2 6.6l3.2 3.2"/></svg>';
  var first = function (name) { var a = Array.from(String(name || '')); return a.length ? a[0].toUpperCase() : ''; };

  var box = doc.createElement('div');
  box.className = 'bb-acct'; box.id = 'bb-acct';
  box.innerHTML = '<button type="button" class="bb-token wait" id="bb-acct-btn" aria-haspopup="dialog" aria-expanded="false" aria-controls="bb-acct-panel"><span class="bb-face"></span></button>' +
    '<div class="bb-panel" id="bb-acct-panel" role="dialog" aria-label="账号" hidden></div>';
  var top = doc.querySelector('header.top');
  if (top && top.parentNode) top.parentNode.insertBefore(box, top); else doc.body.insertBefore(box, doc.body.firstChild);
  var btn = box.querySelector('.bb-token'), panel = box.querySelector('.bb-panel');
  var tab = 'in', busy = false, open = false, naming = false;

  function paintToken() {
    var s = A.status;
    btn.className = 'bb-token' + (s === 'in' ? ' in' : s === 'wait' ? ' wait' : '');
    btn.querySelector('.bb-face').innerHTML = s === 'in' ? esc(first(A.name)) : PERSON;
    btn.setAttribute('aria-label', s === 'in' ? '账号：' + A.name : s === 'wait' ? '账号：正在确认' : '账号：登录或注册');
  }
  function field(id, label, type, auto, hint) {
    return '<label class="bb-field" for="' + id + '"><span>' + label + '</span><input id="' + id + '" type="' + type + '" maxlength="' + (type === 'password' ? 72 : 24) + '" autocomplete="' + auto + '"' +
      (type === 'text' ? ' autocapitalize="off" spellcheck="false"' : '') + (hint ? ' placeholder="' + hint + '"' : '') + '></label>';
  }
  function paintPanel(keep) {
    var s = A.status;
    if (s === 'in') {
      panel.innerHTML = '<div class="bb-who"><span class="bb-token in" aria-hidden="true"><span class="bb-face">' + esc(first(A.name)) + '</span></span><div><b>' + esc(A.name) + '</b><small>Big Brain Arcade 账号</small></div>' +
        (naming ? '' : '<button type="button" class="bb-pen" data-bb="name" aria-label="改用户名" title="改用户名">' + PEN + '</button>') + '</div>' +
        (naming ? '<form id="bb-rename" novalidate>' + field('bb-new', '新的用户名', 'text', 'username', '2 到 24 个字') +
          '<p class="bb-err" id="bb-err" role="alert" hidden></p><button type="submit" class="btn go small">改好了</button></form>' +
          '<p class="bb-hint">以后用新名字登录，密码和存档都不变</p>' : '') +
        '<button type="button" class="btn quiet small" data-bb="out">退出</button>';
      return;
    }
    if (s === 'wait') { panel.innerHTML = '<p class="bb-hint" style="margin-top:0">正在确认登录状态…</p>'; return; }
    var up = tab === 'up';
    var name = keep && panel.querySelector('#bb-name') ? panel.querySelector('#bb-name').value : '';
    panel.innerHTML = '<div class="bb-tabs" role="tablist"><button type="button" role="tab" data-bb="tab" data-t="in" aria-selected="' + (!up) + '">登录</button><button type="button" role="tab" data-bb="tab" data-t="up" aria-selected="' + up + '">注册</button></div>' +
      '<form id="bb-form" novalidate>' +
      field('bb-name', '用户名', 'text', 'username', up ? '2 到 24 个字' : '') +
      field('bb-pass', '密码', 'password', up ? 'new-password' : 'current-password', up ? '至少 6 位' : '') +
      (up ? field('bb-again', '再输一次', 'password', 'new-password', '') : '') +
      '<p class="bb-err" id="bb-err" role="alert" hidden></p>' +
      '<button type="submit" class="btn go small">' + (up ? '注册' : '登录') + '</button></form>' +
      '<p class="bb-hint">' + (up ? '没有找回密码，请记牢' : '和 FaceOff 是同一个账号') + '</p>';
    if (name) panel.querySelector('#bb-name').value = name;
  }
  function say(t) { var e = panel.querySelector('#bb-err'); if (!e) return; e.textContent = t || ''; e.hidden = !t; }
  function setOpen(on, focus) {
    open = !!on; naming = false; panel.hidden = !open; btn.setAttribute('aria-expanded', open ? 'true' : 'false');
    if (open) { paintPanel(false); if (focus) { var i = panel.querySelector('input, button'); if (i) { try { i.focus(); } catch (e) { /* 不要紧 */ } } } }
  }

  btn.addEventListener('click', function () { setOpen(!open, true); });
  doc.addEventListener('keydown', function (e) { if (e.key === 'Escape' && open) { setOpen(false); btn.focus(); } });
  doc.addEventListener('pointerdown', function (e) { if (open && !busy && !box.contains(e.target)) setOpen(false); });
  panel.addEventListener('click', function (e) {
    var b = e.target.closest ? e.target.closest('[data-bb]') : null; if (!b || busy) return;
    var act = b.getAttribute('data-bb');
    if (act === 'tab') { if (b.getAttribute('data-t') !== tab) { tab = b.getAttribute('data-t'); paintPanel(true); var i = panel.querySelector('#bb-name'); if (i) i.focus(); } }
    else if (act === 'name') { naming = true; paintPanel(false); var n = panel.querySelector('#bb-new'); n.value = A.name; n.focus(); n.select(); }
    else if (act === 'out') { busy = true; b.disabled = true; A.signOut().then(function () { busy = false; setOpen(false); btn.focus(); }); }
  });
  panel.addEventListener('submit', function (e) {
    e.preventDefault(); if (busy) return;
    if (naming) return rename();
    var name = panel.querySelector('#bb-name').value, pass = panel.querySelector('#bb-pass').value, up = tab === 'up';
    if (up) {
      var bad = A.nameError(name); if (bad) return say(bad);
      if (pass.length < 6) return say('密码太短，至少 6 位');
      if (pass !== panel.querySelector('#bb-again').value) return say('两次输入的密码不一样');
    } else if (!name.trim() || !pass) return say('请填用户名和密码');
    var go = panel.querySelector('button[type="submit"]'), label = go.textContent;
    busy = true; go.disabled = true; go.textContent = '稍等…'; say('');
    (up ? A.signUp(name, pass) : A.signIn(name, pass)).then(function (r) { return r; }, function () { return { ok: false, error: '出了点问题，再试一次。' }; }).then(function (r) {
      busy = false;
      if (r.ok) { setOpen(false); btn.focus(); return; }
      if (go.isConnected) { go.disabled = false; go.textContent = label; }
      say(r.error);
    });
  });

  function rename() {
    var name = panel.querySelector('#bb-new').value.trim(), bad = A.nameError(name); if (bad) return say(bad);
    if (name === A.name) { naming = false; return paintPanel(false); }
    var go = panel.querySelector('button[type="submit"]');
    busy = true; go.disabled = true; go.textContent = '稍等…'; say('');
    A.rename(name).then(function (r) { return r; }, function () { return { ok: false, error: '出了点问题，再试一次。' }; }).then(function (r) {
      busy = false;
      if (r.ok) { naming = false; paintToken(); paintPanel(false); return; }
      if (go.isConnected) { go.disabled = false; go.textContent = '改好了'; }
      say(r.error);
    });
  }

  A.on(function () { paintToken(); if (open && !busy) paintPanel(false); });
  A.ready.then(function () { paintToken(); if (open) paintPanel(false); });
  paintToken();
})(typeof window !== 'undefined' ? window : globalThis);
