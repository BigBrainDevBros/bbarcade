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
  var svg = function (d) { return '<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">' + d + '</svg>'; };
  var COINS = svg('<circle cx="8.6" cy="12" r="5.6"/><path d="M13.2 7.2a5.6 5.6 0 1 1 0 9.6"/>'), BACK = svg('<path d="M14.5 5.5L8 12l6.5 6.5"/>'), INTO = svg('<path d="M19.5 12h-14M11 6l-6 6 6 6"/>');
  /* 三个游戏各一个小图：小房子、灯笼、准星 */
  var GAME = { cz: svg('<path d="M3.6 11.4L12 4.2l8.4 7.2"/><path d="M6 9.8v9.4h12V9.8"/><path d="M10 19.2v-5h4v5"/>'), cm: svg('<path d="M9 5.2h6M9 18.6h6M12 3v2.2M12 18.6V21"/><ellipse cx="12" cy="11.9" rx="6.8" ry="6.7"/><path d="M12 5.2c-2.6 3.6-2.6 9.8 0 13.4M12 5.2c2.6 3.6 2.6 9.8 0 13.4"/>'), fo: svg('<circle cx="12" cy="12" r="6.6"/><path d="M12 2.8v5M12 16.2v5M2.8 12h5M16.2 12h5"/>') };
  var GNAME = { cz: '扎啤小镇', cm: '长明', fo: 'FaceOff' };
  var num = function (n) { n = Math.round(Number(n) || 0); return n >= 1e8 ? (n / 1e8).toFixed(1).replace(/\.0$/, '') + ' 亿' : n >= 1e5 ? Math.floor(n / 1e4) + ' 万' : String(n).replace(/\B(?=(\d{3})+$)/g, ','); };
  var day = function (t) { var d = new Date(t); return isNaN(d) ? '' : (d.getMonth() + 1) + ' 月 ' + d.getDate() + ' 日'; };
  var coin = function (name, cls) { return '<span class="bb-token in ' + (cls || '') + '" aria-hidden="true"><span class="bb-face">' + esc(first(name)) + '</span></span>'; };
  var first = function (name) { var a = Array.from(String(name || '')); return a.length ? a[0].toUpperCase() : ''; };

  var box = doc.createElement('div');
  box.className = 'bb-acct'; box.id = 'bb-acct';
  box.innerHTML = '<button type="button" class="bb-token wait" id="bb-acct-btn" aria-haspopup="dialog" aria-expanded="false" aria-controls="bb-acct-panel"><span class="bb-face"></span></button>' +
    '<div class="bb-panel" id="bb-acct-panel" role="dialog" aria-label="账号" hidden></div>';
  var top = doc.querySelector('header.top');
  if (top && top.parentNode) top.parentNode.insertBefore(box, top); else doc.body.insertBefore(box, doc.body.firstChild);
  var btn = box.querySelector('.bb-token'), panel = box.querySelector('.bb-panel');
  var tab = 'in', busy = false, open = false, naming = false;
  var M = null; /* 合并账号走到哪一步：{ step: 'form' | 'look' | 'done' | 'back', list, look, house, run, back, name } */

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
    panel.classList.toggle('wide', !!(s === 'in' && M && (M.step === 'look' || M.step === 'done')));
    if (s === 'in' && M) return paintMerge();
    if (s === 'in') {
      panel.innerHTML = '<div class="bb-who"><span class="bb-token in" aria-hidden="true"><span class="bb-face">' + esc(first(A.name)) + '</span></span><div><b>' + esc(A.name) + '</b><small>Big Brain Arcade 账号</small></div>' +
        (naming ? '' : '<button type="button" class="bb-pen" data-bb="name" aria-label="改用户名" title="改用户名">' + PEN + '</button>') + '</div>' +
        (naming ? '<form id="bb-rename" novalidate>' + field('bb-new', '新的用户名', 'text', 'username', '最多 24 个字') +
          '<p class="bb-err" id="bb-err" role="alert" hidden></p><button type="submit" class="btn go small">改好了</button></form>' +
          '<p class="bb-hint">以后用新名字登录，密码和存档都不变</p>' : '') +
        '<div class="bb-two">' + '<button type="button" class="btn quiet small" data-bb="merge">' + COINS + '合并账号</button><button type="button" class="btn quiet small" data-bb="out">退出</button></div>';
      return;
    }
    if (s === 'wait') { panel.innerHTML = '<p class="bb-hint" style="margin-top:0">正在确认登录状态…</p>'; return; }
    var up = tab === 'up';
    var name = keep && panel.querySelector('#bb-name') ? panel.querySelector('#bb-name').value : '';
    panel.innerHTML = '<div class="bb-tabs" role="tablist"><button type="button" role="tab" data-bb="tab" data-t="in" aria-selected="' + (!up) + '">登录</button><button type="button" role="tab" data-bb="tab" data-t="up" aria-selected="' + up + '">注册</button></div>' +
      '<form id="bb-form" novalidate>' +
      field('bb-name', '用户名', 'text', 'username', up ? '最多 24 个字' : '') +
      field('bb-pass', '密码', 'password', up ? 'new-password' : 'current-password', up ? '至少 6 位' : '') +
      (up ? field('bb-again', '再输一次', 'password', 'new-password', '') : '') +
      '<p class="bb-err" id="bb-err" role="alert" hidden></p>' +
      '<button type="submit" class="btn go small">' + (up ? '注册' : '登录') + '</button></form>' +
      '<p class="bb-hint">' + (up ? '没有找回密码，请记牢' : '和 FaceOff 是同一个账号') + '</p>';
    if (name) panel.querySelector('#bb-name').value = name;
  }
  /* ---- 合并账号：输另一个号的密码 → 看两边各有什么 → 合到一起；30 天内能退回 ---- */
  function lines(c) {
    var out = '', row = function (g, parts) { out += '<li><span class="bb-g" title="' + GNAME[g] + '">' + GAME[g] + '</span><span class="bb-sr">' + GNAME[g] + '：</span><span>' + parts.map(function (p) { return '<span class="bb-n"><i>' + p[0] + '</i>' + num(p[1]) + '</span>'; }).join('') + '</span></li>'; };
    if (c.cz) row('cz', [['经验', c.cz.xp], ['铜板', c.cz.coins]].concat(c.cz.pets ? [['小动物', c.cz.pets]] : []));
    if (c.cm) row('cm', [['最高分', c.cm.best], ['局数', c.cm.runs]]);
    if (c.fo) row('fo', [['局数', c.fo.matches], ['弹壳', c.fo.shells]].concat(c.fo.rp ? [['段位分', c.fo.rp]] : []));
    return out ? '<ul>' + out + '</ul>' : '<p class="bb-none">还没玩过</p>';
  }
  function pick(kind, side, label, g) { return '<button type="button" class="bb-pick" role="radio" data-bb="pick" data-k="' + kind + '" data-v="' + side + '" aria-checked="' + (M[kind] === side) + '">' + GAME[g] + label + '</button>'; }
  function card(side) {
    var c = M.look[side], o = M.look, both = function (f) { return f(o.mine) && f(o.theirs); };
    return '<section class="bb-card ' + side + '" aria-label="' + (side === 'mine' ? '留下的号' : '并进来的号') + '"><header>' + coin(c.name, side === 'mine' ? '' : 'dull') + '<b>' + esc(c.name) + '</b><small>' + day(c.since) + '注册</small></header>' + lines(c) +
      (both(function (x) { return x.cz && x.cz.town; }) ? pick('house', side, '住这座房子', 'cz') : '') + (both(function (x) { return x.cm && x.cm.run; }) ? pick('run', side, '接着演这一局', 'cm') : '') + '</section>';
  }
  function top2(title) { return '<div class="bb-bar"><button type="button" class="bb-pen" data-bb="mback" aria-label="回去" title="回去">' + BACK + '</button><h2>' + title + '</h2></div>'; }
  var ERR = '<p class="bb-err" id="bb-err" role="alert" hidden></p>';
  function paintMerge() {
    if (M.step === 'form') {
      panel.innerHTML = top2('合并账号') + '<div class="bb-join" aria-hidden="true">' + coin(A.name) + '<span class="bb-into">' + INTO + '</span><span class="bb-token bb-empty"><span class="bb-face">' + PERSON + '</span></span></div>' +
        '<form id="bb-merge" novalidate>' + field('bb-other', '另一个号的用户名', 'text', 'off', '') + field('bb-opass', '它的密码', 'password', 'off', '') + ERR + '<button type="submit" class="btn go small">看看里面有什么</button></form>' +
        '<p class="bb-hint">留下的是「' + esc(A.name) + '」。想留另一个，就先换它登录</p>' +
        (M.list.length ? '<ul class="bb-past">' + M.list.map(function (m) { return '<li>' + coin(m.name, 'dull') + '<span><b>' + esc(m.name) + '</b><small>' + day(m.at) + '并进来的</small></span><button type="button" class="btn quiet small" data-bb="undo" data-id="' + Number(m.id) + '">退回</button></li>'; }).join('') + '</ul>' : '');
    } else if (M.step === 'look') {
      panel.innerHTML = top2('合到一起') + '<div class="bb-cards">' + card('mine') + '<span class="bb-into" aria-hidden="true">' + INTO + '</span>' + card('theirs') + '</div>' +
        '<p class="bb-hint">数目相加，记录取高，另一座房子的家具进背包。30 天内能退回</p><p class="bb-hint">以后只用「' + esc(A.name) + '」登录</p>' +
        '<p class="bb-hint warn">两个号的游戏先都关掉。别的设备上没存好的进度，先在那边打开一次</p>' + ERR + '<button type="button" class="btn go small" data-bb="mgo">合到一起</button>';
    } else if (M.step === 'done') {
      panel.innerHTML = '<div class="bb-join done" aria-hidden="true">' + coin(A.name) + coin(M.gone, 'dull') + '</div><h2 class="bb-ok">' + (M.undone ? '退回好了' : '合好了') + '</h2>' +
        '<div class="bb-cards' + (M.undone ? '' : ' one') + '">' + '<section class="bb-card mine"><header>' + coin(M.mine.name) + '<b>' + esc(M.mine.name) + '</b></header>' + lines(M.mine) + '</section>' +
        (M.undone ? '<span class="bb-into" aria-hidden="true"></span><section class="bb-card theirs"><header>' + coin(M.theirs.name, 'dull') + '<b>' + esc(M.theirs.name) + '</b></header>' + lines(M.theirs) + '</section>' : '') + '</div>' +
        '<button type="button" class="btn go small" data-bb="mend">好</button>';
    } else {
      panel.innerHTML = top2('退回') + '<div class="bb-join apart" aria-hidden="true">' + coin(A.name) + coin(M.back.name, 'dull') + '</div>' +
        '<p class="bb-hint big">「' + esc(A.name) + '」和「' + esc(M.back.name) + '」都回到 ' + day(M.back.at) + '合并那一刻</p><p class="bb-hint warn">那以后玩出来的会没有</p>' + ERR + '<button type="button" class="btn go small" data-bb="mundo">退回</button>';
    }
  }
  function openMerge() {
    M = { step: 'form', list: [] }; paintPanel(false); panel.querySelector('#bb-other').focus();
    var me = M;
    A.mergeList().then(function (l) { if (M !== me || M.step !== 'form' || !l.length || busy) { me.list = l; return; } M.list = l; var u = panel.querySelector('#bb-other').value, w = panel.querySelector('#bb-opass').value, on = doc.activeElement && doc.activeElement.id; paintPanel(false); panel.querySelector('#bb-other').value = u; panel.querySelector('#bb-opass').value = w; if (on && panel.querySelector('#' + on)) panel.querySelector('#' + on).focus(); });
  }
  /* 按钮转着圈等一件事做完；出错就把话写在面板里 */
  function wait(go, p, then) {
    var label = go.textContent, me = M; busy = true; go.disabled = true; go.textContent = '稍等…'; say('');
    p.then(function (r) { return r; }, function () { return { ok: false, error: '出了点问题，再试一次。' }; }).then(function (r) {
      busy = false; if (M !== me) return;
      if (r.ok) return then(r);
      if (go.isConnected) { go.disabled = false; go.textContent = label; }
      if (r.code === 'used' && M.step === 'look') { M = { step: 'form', list: M.list }; paintPanel(false); }
      say(r.error);
    });
  }
  function lookUp() {
    var n = panel.querySelector('#bb-other').value, w = panel.querySelector('#bb-opass').value; if (!n.trim() || !w) return say('请填用户名和密码');
    wait(panel.querySelector('button[type="submit"]'), A.mergeLook(n, w), function (r) {
      M.look = r; M.step = 'look'; M.house = r.theirs.cz && (!r.mine.cz || r.theirs.cz.xp > r.mine.cz.xp) ? 'theirs' : 'mine'; M.run = r.theirs.cm && r.theirs.cm.run && !(r.mine.cm && r.mine.cm.run) ? 'theirs' : 'mine';
      paintPanel(false); if (r.busy && r.busy.length) say('有一边还开着游戏。都关掉，等一分钟再点');
      panel.querySelector('[data-bb="mgo"]').focus();
    });
  }

  function say(t) { var e = panel.querySelector('#bb-err'); if (!e) return; e.textContent = t || ''; e.hidden = !t; }
  function setOpen(on, focus) {
    open = !!on; naming = false; M = null; panel.hidden = !open; btn.setAttribute('aria-expanded', open ? 'true' : 'false');
    if (open) { paintPanel(false); if (focus) { var i = panel.querySelector('input, button'); if (i) { try { i.focus(); } catch (e) { /* 不要紧 */ } } } }
  }

  btn.addEventListener('click', function () { setOpen(!open, true); });
  doc.addEventListener('keydown', function (e) { if (e.key === 'Escape' && open) { setOpen(false); btn.focus(); } });
  doc.addEventListener('pointerdown', function (e) { if (open && !busy && !box.contains(e.target)) setOpen(false); });
  panel.addEventListener('click', function (e) {
    var b = e.target.closest ? e.target.closest('[data-bb]') : null; if (!b || busy) return;
    var act = b.getAttribute('data-bb');
    if (act === 'tab') { if (b.getAttribute('data-t') !== tab) { tab = b.getAttribute('data-t'); paintPanel(true); var i = panel.querySelector('#bb-name'); if (i) i.focus(); } }
    else if (act === 'name') { naming = true; M = null; paintPanel(false); var n = panel.querySelector('#bb-new'); n.value = A.name; n.focus(); n.select(); }
    else if (act === 'merge') openMerge();
    else if (act === 'mback') { if (M.step === 'form') { M = null; paintPanel(false); } else openMerge(); }
    else if (act === 'pick') { M[b.getAttribute('data-k')] = b.getAttribute('data-v'); var k = b.getAttribute('data-k'); panel.querySelectorAll('[data-k="' + k + '"]').forEach(function (x) { x.setAttribute('aria-checked', String(x.getAttribute('data-v') === M[k])); }); }
    else if (act === 'mgo') wait(b, A.merge(M.look.ticket, { house: M.house, run: M.run }), function (r) { M.step = 'done'; M.mine = r.mine; M.gone = r.gone; paintPanel(false); panel.querySelector('[data-bb="mend"]').focus(); });
    else if (act === 'undo') { M.back = M.list.filter(function (m) { return String(m.id) === b.getAttribute('data-id'); })[0]; M.step = 'back'; paintPanel(false); }
    else if (act === 'mundo') wait(b, A.mergeBack(M.back.id, true), function (r) { M.step = 'done'; M.undone = true; M.mine = r.mine; M.theirs = r.theirs; M.gone = r.name; paintPanel(false); panel.querySelector('[data-bb="mend"]').focus(); });
    else if (act === 'mend') { M = null; paintPanel(false); }
    else if (act === 'out') { busy = true; b.disabled = true; A.signOut().then(function () { busy = false; setOpen(false); btn.focus(); }); }
  });
  panel.addEventListener('submit', function (e) {
    e.preventDefault(); if (busy) return;
    if (naming) return rename();
    if (M) return lookUp();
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
