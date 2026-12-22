/* 《小城》在 bbarcade 上的进城口。要先加载 ../bb/ 的账号文件和 cloud-save.js。
   必须登录才能玩：游戏启动前先等 CZ.gate()，它只在“登录好了，而且这个账号的存档取回来了”之后兑现。
   - 已经登录（在首页或别的游戏里登过）：不出现登录页，直接取存档进城。
   - 没登录：盖一整屏登录页（用户名 + 密码，登录 / 注册），没有“先逛逛”的口子。
   - 进城以后退出登录、或者在别的页面退出了：先把进度交上去，再回到登录页。
   - 进度在别的设备上更新了：停下这一页，让玩家刷新接着最新的玩。 */
(function (root) {
  'use strict';
  var doc = root.document, BB = root.BB || {}, A = BB.auth || null, CZ = (root.CZ = root.CZ || {});
  var el = function (tag, cls, text) { var e = doc.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
  var wait = function (ms) { return new Promise(function (r) { setTimeout(r, ms); }); };

  /* 图标用游戏自己的那张图，位置按 assets/ui_icons.json 找，游戏重排了图也不会错位 */
  var iconMap = null, iconWait = [];
  function paint(i) {
    var f = iconMap && iconMap.frames && iconMap.frames['icon_' + i.dataset.i];
    if (!f) return;
    i.style.setProperty('--fx', f.x); i.style.setProperty('--fy', f.y);
    if (iconMap.size) { i.style.setProperty('--sw', iconMap.size[0]); i.style.setProperty('--sh', iconMap.size[1]); }
    i.classList.add('on');
  }
  function icon(name) { var i = el('i', 'cz-ico'); i.dataset.i = name; i.setAttribute('aria-hidden', 'true'); if (iconMap) paint(i); else iconWait.push(i); return i; }
  try { root.fetch('assets/ui_icons.json').then(function (r) { return r.json(); }).then(function (j) { iconMap = j; iconWait.forEach(paint); iconWait = []; }, function () {}); } catch (e) { /* 没图标也能登录 */ }

  var gate = null;
  function mount(card) {
    if (!gate) {
      gate = el('div', 'cz-gate');
      gate.appendChild(el('div', 'cz-bg'));
      gate.appendChild(el('div', 'cz-walker'));
      gate.appendChild(el('p', 'cz-credit', '作者 Luffy · 与 Claude 协作'));
      doc.body.appendChild(gate);
    }
    gate.hidden = false; gate.classList.remove('out');
    var old = gate.querySelector('.cz-card'); if (old) old.remove();
    gate.appendChild(card);
  }
  function unmount() { if (!gate) return; var g = gate; g.classList.add('out'); setTimeout(function () { g.hidden = true; }, 260); }
  function head(card) { card.appendChild(el('div', 'cz-logo')); card.appendChild(el('h1', 'cz-title', '小城')); card.appendChild(el('p', 'cz-sub', 'COZYVILLE')); }
  function home() { var a = el('a', 'cz-home'); a.href = '../'; a.appendChild(icon('home')); a.appendChild(el('span', '', '回游戏厅')); return a; }

  /* 登录页。登录或注册成功才兑现。 */
  function signInCard() {
    return new Promise(function (done) {
      var card = el('form', 'cz-card'); card.setAttribute('novalidate', ''); card.setAttribute('aria-label', '登录小城');
      head(card);
      var user = el('input', 'cz-input'); user.type = 'text'; user.name = 'username'; user.autocomplete = 'username'; user.placeholder = '用户名'; user.maxLength = 16; user.setAttribute('aria-label', '用户名');
      user.autocapitalize = 'off'; user.spellcheck = false;
      var pass = el('input', 'cz-input'); pass.type = 'password'; pass.name = 'password'; pass.autocomplete = 'current-password'; pass.placeholder = '密码'; pass.maxLength = 64; pass.setAttribute('aria-label', '密码');
      var f1 = el('label', 'cz-field'); f1.appendChild(icon('user')); f1.appendChild(user);
      var f2 = el('label', 'cz-field'); f2.appendChild(icon('lock')); f2.appendChild(pass);
      var err = el('p', 'cz-err'); err.setAttribute('role', 'alert');
      var up = el('button', 'cz-btn plain'); up.type = 'button'; up.appendChild(el('span', '', '注册'));
      var inn = el('button', 'cz-btn'); inn.type = 'submit'; inn.appendChild(icon('door')); var innT = el('span', '', '登录'); inn.appendChild(innT);
      var btns = el('div', 'cz-btns'); btns.appendChild(up); btns.appendChild(inn);
      card.appendChild(f1); card.appendChild(f2); card.appendChild(err); card.appendChild(btns); card.appendChild(home());
      var busy = false;
      var clear = function () { err.textContent = ''; };
      user.addEventListener('input', clear); pass.addEventListener('input', clear);
      function go(kind) {
        if (busy) return;
        var name = user.value.trim(), pw = pass.value;
        if (!name) { err.textContent = '先填用户名'; user.focus(); return; }
        if (!pw) { err.textContent = '密码还没填'; pass.focus(); return; }
        if (kind === 'up') { var bad = A.nameError ? A.nameError(name) : ''; if (bad) { err.textContent = bad; user.focus(); return; } }
        busy = true; up.disabled = inn.disabled = true; err.textContent = '';
        var label = kind === 'in' ? innT : up.firstChild, was = label.textContent; label.textContent = kind === 'in' ? '正在登录' : '正在注册'; label.classList.add('cz-dots');
        Promise.resolve(kind === 'in' ? A.signIn(name, pw) : A.signUp(name, pw)).then(function (r) { return r; }, function () { return { ok: false, error: '没连上，等会儿再试' }; }).then(function (r) {
          busy = false; up.disabled = inn.disabled = false; label.textContent = was; label.classList.remove('cz-dots');
          if (r && r.ok) { pass.value = ''; done(); return; }
          /* 账号文件里“可以先不登录照常玩”那句在这里不成立，换一句 */
          var msg = (r && r.error) || (kind === 'in' ? '没登录上' : '没注册成');
          if (/可以先不登录/.test(msg)) msg = '连不上账号服务器，看看网络再试';
          err.textContent = msg;
        });
      }
      card.addEventListener('submit', function (e) { e.preventDefault(); go('in'); });
      up.addEventListener('click', function () { go('up'); });
      [user, pass].forEach(function (i) { i.addEventListener('keydown', function (e) { e.stopPropagation(); }); });
      mount(card);
      try { if (!root.matchMedia || !root.matchMedia('(pointer: coarse)').matches) user.focus(); } catch (e) { /* 不管 */ }
      /* 在别的页面登录了（比如另一个标签页的首页）：这里也跟着进城 */
      var off = A.on(function () { if (A.status === 'in' && !busy) { off(); done(); } });
      var done0 = done; done = function () { off(); done0(); };
    });
  }
  /* 一句话 + 一个按钮的卡片（取存档失败、账号服务没加载出来）。按了按钮才兑现。 */
  function noteCard(text, btn) {
    return new Promise(function (done) {
      var card = el('div', 'cz-card'); head(card);
      card.appendChild(el('p', 'cz-note', text));
      var b = el('button', 'cz-btn'); b.type = 'button'; b.appendChild(el('span', '', btn));
      var row = el('div', 'cz-btns one'); row.appendChild(b); card.appendChild(row); card.appendChild(home());
      b.addEventListener('click', function () { done(); });
      mount(card); try { b.focus(); } catch (e) { /* 不管 */ }
    });
  }
  function waitCard(text) { var card = el('div', 'cz-card'); head(card); var p = el('p', 'cz-note cz-dots', text); card.appendChild(p); mount(card); }

  var started = false, leaving = false;
  CZ.gate = function () {
    root.__czGate = true;
    if (!A || A.status === 'off' || !CZ.open) return noteCard('账号服务没加载出来。', '再试一次').then(function () { root.location.reload(); return new Promise(function () {}); });
    var shown = false;
    function loop() {
      return Promise.resolve(A.ready).then(function () {
        if (A.status !== 'in') { shown = true; return signInCard(); }
      }).then(function () {
        if (shown) waitCard('正在取存档');
        return CZ.open();
      }).then(function (r) {
        if (r && r.ok) return;
        shown = true;
        if (A.status !== 'in') return loop();
        return noteCard((r && r.error) || '存档没取回来，看看网络再试一次', '再试一次').then(loop);
      });
    }
    return loop().then(function () {
      started = true; root.__czGate = false; unmount();
      /* 模块没加载出来时别让人干等（页面原来那个 12 秒的提醒，登录页开着的时候不算数，这里补上） */
      setTimeout(function () { var t = doc.getElementById('boot-t'); if (t && !root.__town) { t.className = 'boot-err'; t.textContent = '加载得太慢了，可能是网络不通。刷新一下再试。'; } }, 15000);
      A.on(function () {
        if (leaving) return;
        if (A.status !== 'in' || !A.user || A.user.id !== CZ.uid) { leaving = true; CZ.close(); root.location.reload(); }
      });
    });
  };

  /* 游戏建好、界面还没建时调用：新号的名字先用账号名（进城以后在衣柜里还能改） */
  CZ.afterBoot = function (game) {
    try {
      var s = game && game.state, name = A && A.name ? Array.from(String(A.name)).slice(0, 12).join('') : '';
      if (s && name && s.name === '新来的' && !(s.xp > 0)) return Promise.resolve(game.act({ type: 'set_name', name: name, quiet: true })).then(function () {}, function () {});
    } catch (e) { /* 名字改不了不耽误玩 */ }
    return Promise.resolve();
  };

  /* 退出登录：先把进度交上去（最多等 6 秒），再退出，回到登录页 */
  CZ.leave = function () {
    if (leaving) return Promise.resolve();
    leaving = true;
    return Promise.race([CZ.flush ? CZ.flush() : Promise.resolve(), wait(6000)]).then(function () {}, function () {}).then(function () {
      CZ.close();
      return A && A.signOut ? A.signOut() : null;
    }).then(function () {}, function () {}).then(function () { root.location.reload(); });
  };

  /* 存档状态变了：别处接着玩了 → 整屏停下；存不上去 → 角上一小条 */
  var chip = null, over = null, offT = null;
  if (CZ.on) CZ.on(function () {
    if (!started) return;
    if (CZ.state === 'taken' && !over) {
      over = el('div', 'cz-over'); var card = el('div', 'cz-card');
      card.appendChild(el('p', 'cz-note', '进度在别的设备上更新了。'));
      var b = el('button', 'cz-btn'); b.type = 'button'; b.appendChild(el('span', '', '接着最新的玩'));
      var row = el('div', 'cz-btns one'); row.appendChild(b); card.appendChild(row);
      b.addEventListener('click', function () { root.location.reload(); });
      over.appendChild(card); doc.body.appendChild(over); try { b.focus(); } catch (e) { /* 不管 */ }
      ['keydown', 'keyup', 'pointerdown', 'mousedown', 'touchstart', 'wheel'].forEach(function (t) { over.addEventListener(t, function (e) { e.stopPropagation(); }); });
    }
    if (CZ.state === 'offline') {
      if (!offT) offT = setTimeout(function () {
        if (CZ.state !== 'offline') return;
        if (!chip) { chip = el('div', 'cz-chip'); chip.setAttribute('role', 'status'); chip.appendChild(el('span', '', '还没存上去，连上网会自动再存')); doc.body.appendChild(chip); }
        chip.hidden = false;
      }, 8000);
    } else if (CZ.state === 'ready') { if (offT) { clearTimeout(offT); offT = null; } if (chip) chip.hidden = true; }
  });
})(typeof window !== 'undefined' ? window : globalThis);
