/* 《扎啤小镇》（Zhapiville，原名《小城》Cozyville）在 bbarcade 上的进城口。文件、样式和表名里的 cozyville / cz 是旧名，不改，玩家看不到。
   要先加载 ../bb/ 的账号文件和 cloud-save.js。
   必须登录才能玩：游戏启动前先等 CZ.gate()，它只在“登录好了，而且这个账号的存档取回来了”之后兑现。
   - 已经登录（在首页或别的游戏里登过）：不出现登录页，直接取存档进城。
   - 没登录：盖一整屏登录页（用户名 + 密码，登录 / 注册），没有“先逛逛”的口子。
   - 进城以后退出登录、或者在别的页面退出了：先把进度交上去，再回到登录页。
   - 进度在别的设备上更新了：停下这一页，让玩家刷新接着最新的玩；两边都有新进度的，摆出两份让他挑一份。
   - 游戏出了新版本：开着的页面顶上弹一张小卡，刷新前先把进度存好。版本号由 tools/add-cozyville.mjs 按文件内容算出来，
     写在 version.json 和页面头里（<meta name="cz-version">），两边不一样就是有新的。没有这个 meta 的页面（自己电脑上开的）不查。
   - 新来的先给自己起个名字：登录名可能是真名，不该自动让全镇都看见。
   - 名字里有种族歧视或者黄的词（数据库说了算，见 A.nameAllowed）：注册不了；已经叫这种名字的，换一个才能进镇，进度都在。
   - 朋友发来的邀请链接（?from=名字&u=账号编号）：先记在这台设备上（7 天内有效）、把地址栏收拾干净，登录页上说一句是谁请的；
     登录好以后连同登录好的账号一起交给游戏（CZ.live），游戏据此把新来的人安排进朋友那座城。
   城里别的人都是真人玩家：CZ.live = { client, uid, invite, base, onInviteUsed }，游戏用它连上同一座城的人。 */
(function (root) {
  'use strict';
  var doc = root.document, BB = root.BB || {}, A = BB.auth || null, CZ = (root.CZ = root.CZ || {});
  var el = function (tag, cls, text) { var e = doc.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
  var wait = function (ms) { return new Promise(function (r) { setTimeout(r, ms); }); };

  /* ---- 邀请链接 ----
     链接里的东西谁都能改，一律当不可信的：u 必须是一个账号编号的样子；from 只留 24 个字、去掉看不见的控制字符，
     而且只当文字放进页面（textContent），不当 HTML。这里不碰密码，也不往别处发任何东西。 */
  var INV_KEY = 'cz.invite', INV_MS = 7 * 86400000;
  var UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
  var memInvite = null; /* 这台设备存不了东西（隐私模式）时，至少这一页记得 */
  function cleanFrom(v) {
    var t = String(v == null ? '' : v).replace(/[\u0000-\u001F\u007F-\u009F\u200B-\u200F\u2028-\u202E\u2060-\u206F\uFEFF]/g, '').trim();
    return Array.from(t).slice(0, 24).join('').trim();
  }
  function dropInvite() { memInvite = null; try { root.localStorage.removeItem(INV_KEY); } catch (e) { /* 不管 */ } }
  /* 地址栏里带着邀请：合格就记下来，并把这两个参数从地址栏拿掉（别的参数留着） */
  function takeUrlInvite() {
    try {
      var loc = root.location, q = new root.URLSearchParams(loc.search);
      var u = String(q.get('u') || '').trim();
      if (!UUID.test(u)) return;
      var inv = { u: u.toLowerCase(), from: cleanFrom(q.get('from')), at: Date.now() };
      memInvite = inv;
      try { root.localStorage.setItem(INV_KEY, JSON.stringify(inv)); } catch (e) { /* 存不了就只记在这一页 */ }
      q.delete('u'); q.delete('from');
      var rest = q.toString();
      root.history.replaceState(root.history.state, '', loc.pathname + (rest ? '?' + rest : '') + loc.hash);
    } catch (e) { /* 老浏览器：没有邀请照样能登录 */ }
  }
  /* 还作数的邀请：{ u, from }；没有、坏了、过了 7 天都是 null */
  function pendingInvite() {
    var v = null;
    try { v = JSON.parse(root.localStorage.getItem(INV_KEY)); } catch (e) { v = null; }
    if (!v || typeof v !== 'object') v = memInvite;
    if (!v || typeof v !== 'object' || typeof v.u !== 'string' || !UUID.test(v.u)) return null;
    var age = Date.now() - Number(v.at);
    if (!(age < INV_MS)) { dropInvite(); return null; }
    return { u: v.u.toLowerCase(), from: cleanFrom(v.from) };
  }
  takeUrlInvite();

  /* 邀请信：16×12 的像素信封，红心火漆。就地画成一张小 SVG（同色横着连着的格子并成一条） */
  var ENV = ['################', '#wwwwwwwwwwwwww#', '##wwwwwwwwwwww##', '#w##wwwwwwww##w#', '#www#rrwwrr#www#', '#wwwwrhrrrrwwww#', '#wwwwrrrrrrwwww#', '#www#wrrrrw#www#', '#ww#wwwrrwww#ww#', '#w#wwwwwwwwww#w#', '#ssssssssssssss#', '################'];
  var ENV_COL = { '#': '#2B2228', w: '#FFF4DF', s: '#E8D7B0', r: '#D9483B', h: '#F58A6E' };
  /* 一张像素画：每行一串字，一个字一格颜色；同色横着连着的格子并成一条 */
  function pixels(rows, cols, cls) {
    var NS = 'http://www.w3.org/2000/svg', svg = doc.createElementNS(NS, 'svg');
    svg.setAttribute('viewBox', '0 0 ' + rows[0].length + ' ' + rows.length); svg.setAttribute('class', cls); svg.setAttribute('shape-rendering', 'crispEdges'); svg.setAttribute('aria-hidden', 'true'); svg.setAttribute('focusable', 'false');
    rows.forEach(function (row, y) {
      for (var x = 0; x < row.length;) {
        var ch = row[x], n = 1;
        while (x + n < row.length && row[x + n] === ch) n++;
        if (cols[ch]) { var r = doc.createElementNS(NS, 'rect'); r.setAttribute('x', x); r.setAttribute('y', y); r.setAttribute('width', n); r.setAttribute('height', 1); r.setAttribute('fill', cols[ch]); svg.appendChild(r); }
        x += n;
      }
    });
    return svg;
  }
  function envelope() { return pixels(ENV, ENV_COL, 'cz-env'); }
  /* 名字能不能用 → true / false / null（没问到）。浏览器里还留着上一版账号文件时没有这个函数，也当没问到 */
  function allowed(name) { return A && A.nameAllowed ? A.nameAllowed(name) : Promise.resolve(null); }
  /* 登录页上的那一条：“某某 邀请你来扎啤小镇做邻居”。名字是链接里带来的，只用 textContent */
  function inviteBanner(inv) {
    var b = el('div', 'cz-invite'); b.setAttribute('role', 'note');
    var art = el('span', 'cz-invite-art'); art.appendChild(envelope()); b.appendChild(art);
    var col = el('div', 'cz-invite-col'), t = el('p', 'cz-invite-t');
    var tail = el('span', '', '邀请你来'), town = el('span', '', '扎啤小镇'); town.style.whiteSpace = 'nowrap'; tail.appendChild(town); tail.appendChild(document.createTextNode('做邻居'));   // 换行时别把“扎啤小镇”拆开
    t.appendChild(document.createTextNode('朋友')); t.appendChild(tail);
    /* 链接谁都能改：数据库说这个名字没问题才写上，不然就是“朋友” */
    if (inv.from) allowed(inv.from).then(function (v) { if (v !== true) return; t.replaceChild(el('b', 'cz-invite-n', inv.from), t.firstChild); t.insertBefore(document.createTextNode(' '), tail); });
    col.appendChild(t);
    col.appendChild(el('p', 'cz-invite-s', '第一次来？填好后点注册'));
    b.appendChild(col);
    return b;
  }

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

  var gate = null, outT = null;
  function mount(card) {
    if (outT) { clearTimeout(outT); outT = null; }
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
  function unmount() { if (!gate) return; var g = gate; g.classList.add('out'); outT = setTimeout(function () { outT = null; g.hidden = true; }, 260); }
  /* 标志是一整张画（房子 + 扎啤小镇 + ZHAPIVILLE 木牌，见 tools/zhapiville-logo.py）；标题的字留给读屏，矮屏幕放不下画时才显示出来 */
  function head(card) { card.classList.add('has-logo'); card.appendChild(el('div', 'cz-logo')); card.appendChild(el('h1', 'cz-title', '扎啤小镇')); }
  function home() { var a = el('a', 'cz-home'); a.href = '../'; a.appendChild(icon('home')); a.appendChild(el('span', '', '回游戏厅')); return a; }

  /* 登录页。登录或注册成功才兑现。 */
  function signInCard() {
    return new Promise(function (done) {
      var card = el('form', 'cz-card'); card.setAttribute('novalidate', ''); card.setAttribute('aria-label', '登录扎啤小镇');
      head(card);
      var inv = pendingInvite();
      if (inv) card.appendChild(inviteBanner(inv));
      var user = el('input', 'cz-input'); user.type = 'text'; user.name = 'username'; user.autocomplete = 'username'; user.placeholder = '用户名'; user.maxLength = 24; user.setAttribute('aria-label', '用户名');
      user.autocapitalize = 'off'; user.spellcheck = false;
      var pass = el('input', 'cz-input'); pass.type = 'password'; pass.name = 'password'; pass.autocomplete = 'current-password'; pass.placeholder = '密码'; pass.maxLength = 64; pass.setAttribute('aria-label', '密码');
      var f1 = el('label', 'cz-field'); f1.appendChild(icon('user')); f1.appendChild(user);
      var f2 = el('label', 'cz-field'); f2.appendChild(icon('lock')); f2.appendChild(pass);
      var err = el('p', 'cz-err'); err.setAttribute('role', 'alert');
      /* 被请来的多半是新人：亮着的、回车按到的是“注册”；平常是“登录” */
      var fresh = !!inv;
      var up = el('button', fresh ? 'cz-btn' : 'cz-btn plain'); up.type = fresh ? 'submit' : 'button'; up.appendChild(el('span', '', '注册'));
      var inn = el('button', fresh ? 'cz-btn plain' : 'cz-btn'); inn.type = fresh ? 'button' : 'submit'; inn.appendChild(icon('door')); var innT = el('span', '', '登录'); inn.appendChild(innT);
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
      card.addEventListener('submit', function (e) { e.preventDefault(); go(fresh ? 'up' : 'in'); });
      (fresh ? inn : up).addEventListener('click', function () { go(fresh ? 'in' : 'up'); });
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
  /* 两边都有新进度：两张小牌子，挑一张接着玩。cloud-save.js 的 CZ.fork = { here, there, tab }。选好兑现 'here' / 'there' */
  var LV = [0, 20, 60, 130, 240, 400, 620, 900, 1250, 1700, 2250, 2900, 3700, 4600, 5600, 6800, 8200, 9800, 11600, 13600, 16000, 18800, 22000, 25600, 29600, 34000, 38800, 44000, 49600, 55600]; /* 和游戏的 LEVELS 一样（tests/cozyville.mjs 对过） */
  var PC = ['..##############..', '..#wwwwwwwwwwww#..', '..#wccccccccccw#..', '..#wcycccccgccw#..', '..#wccccccgggcw#..', '..#wcccccgggggw#..', '..#wggggggggggw#..', '..#wwwwwwwwwwww#..', '..##############..', '.#ssssssssssssss#.', '#ssssssswwssssssss', '.################.'];
  var PHONE = ['.....########.....', '.....#wwwwww#.....', '.....#cccccc#.....', '.....#cycccc#.....', '.....#ccccgc#.....', '.....#cccggg#.....', '.....#ccgggg#.....', '.....#gggggg#.....', '.....#gggggg#.....', '.....#wwwwww#.....', '.....#wwsswc#.....', '.....########.....'];
  var DEV_COL = { '#': '#2B2228', w: '#FFF4DF', s: '#E8D7B0', c: '#8FD0E8', y: '#F0A04B', g: '#6FA84F' };
  function levelOf(xp) { var lv = 1; while (lv < LV.length && xp >= LV[lv]) lv++; return lv; }
  function when(t) {
    var d = new Date(t), n = new Date(), hm = ('0' + d.getHours()).slice(-2) + ':' + ('0' + d.getMinutes()).slice(-2), days = Math.round((new Date(n).setHours(0, 0, 0, 0) - new Date(d).setHours(0, 0, 0, 0)) / 86400000);
    return Date.now() - t < 120000 ? '刚才' : (days <= 0 ? '今天 ' : days === 1 ? '昨天 ' : (d.getMonth() + 1) + '月' + d.getDate() + '日 ') + hm;
  }
  function forkCard(f) {
    var card = el('div', 'cz-card cz-fork'); card.setAttribute('role', 'group'); card.setAttribute('aria-label', '接着哪一份进度');
    var p = new Promise(function (done) {
      card.appendChild(el('p', 'cz-note', f.tab ? '两个页面都玩过，接着哪一份？' : '两台设备都玩过，接着哪一份？'));
      var row = el('div', 'cz-pair');
      [['here', f.tab ? '这个页面' : '这台设备', PC], ['there', f.tab ? '另一个页面' : '别的设备', f.tab ? PC : PHONE]].forEach(function (it) {
        var s = f[it[0]], b = el('button', 'cz-pick'); b.type = 'button'; b.dataset.pick = it[0];
        b.appendChild(pixels(it[2], DEV_COL, 'cz-dev'));
        b.appendChild(el('b', 'cz-pick-n', it[1]));
        [['star', levelOf(s.xp) + ' 级'], ['coin', String(s.coins)], ['clock', when(s.at)]].forEach(function (l) { var i = el('span', 'cz-pick-l'); i.appendChild(icon(l[0])); i.appendChild(el('span', '', l[1])); b.appendChild(i); });
        b.addEventListener('click', function () { row.querySelectorAll('button').forEach(function (x) { x.disabled = true; }); done(it[0]); });
        row.appendChild(b);
      });
      card.appendChild(row);
      card.appendChild(el('p', 'cz-sub', '只能接着一份，另一份不再用'));
    });
    return { card: card, picked: p };
  }

  function waitCard(text) { var card = el('div', 'cz-card'); head(card); var p = el('p', 'cz-note cz-dots', text); card.appendChild(p); mount(card); }

  /* 起名字。first：垫在框里的（登录名，改不改随他，空着就用它）；没有就得自己填。
     bad：原来的名字不能用，换好了才放进镇。名字行不行由游戏去问（set_name），不行就留在这张卡片上再起一个 */
  function nameCard(game, first, bad) {
    return new Promise(function (done) {
      var card = el('form', 'cz-card'); card.setAttribute('novalidate', ''); card.setAttribute('aria-label', bad ? '换个名字' : '起个名字');
      head(card);
      card.appendChild(el('p', 'cz-note', bad ? '原来的名字不能用，换一个再进镇' : '镇上的人怎么叫你？'));
      var i = el('input', 'cz-input'); i.type = 'text'; i.name = 'nickname'; i.autocomplete = 'off'; i.maxLength = 24; i.value = first; i.placeholder = bad ? '新名字' : '名字'; i.spellcheck = false; i.setAttribute('aria-label', bad ? '新名字' : '名字');
      var f = el('label', 'cz-field'); f.appendChild(icon('user')); f.appendChild(i); card.appendChild(f);
      var err = el('p', 'cz-err'); err.setAttribute('role', 'alert'); card.appendChild(err);
      var sub = el('p', 'cz-sub', bad ? '钱、地和东西都还在' : '大家都看得到，以后在衣柜里能改'); card.appendChild(sub);
      function tell(msg) { err.textContent = msg; err.hidden = !msg; sub.hidden = !!msg; }   // 说明和报错占同一行，换着出现
      tell('');
      var b = el('button', 'cz-btn'); b.type = 'submit'; b.appendChild(icon('door')); var bT = el('span', '', '进镇'); b.appendChild(bT);
      var row = el('div', 'cz-btns one'); row.appendChild(b); card.appendChild(row);
      if (bad) card.appendChild(home());
      i.addEventListener('keydown', function (e) { e.stopPropagation(); });
      i.addEventListener('input', function () { tell(''); });
      function again(msg) { b.disabled = false; bT.classList.remove('cz-dots'); tell(msg); try { i.focus(); i.select(); } catch (e) { /* 不管 */ } }
      card.addEventListener('submit', function (e) {
        e.preventDefault();
        if (b.disabled) return;
        var v = cleanFrom(i.value) || first;
        if (!v) { again('先起个名字'); return; }
        b.disabled = true; bT.classList.add('cz-dots'); tell('');
        Promise.resolve().then(function () { return game.act({ type: 'set_name', name: v, quiet: true }); }).then(function (r) {
          if (r && r.ok === false) again((r.error && r.error.msg) || '这个名字不能用，换一个吧'); else done();
        }, function () { if (bad) again('没换成，再试一次'); else done(); });
      });
      mount(card);
      try { if (!root.matchMedia || !root.matchMedia('(pointer: coarse)').matches) { i.focus(); i.select(); } } catch (e) { /* 不管 */ }
    });
  }

  /* ---- 有新版本 ---- */
  var META = doc.querySelector('meta[name="cz-version"]'), VER = META ? META.getAttribute('content') || '' : '';
  var verAt = 0, verSnooze = 0, verNew = null, verCard = null;
  /* 去问一次现在是哪一版 → 有新的就兑现那份 version.json，没有、没问到都是 null */
  function askVersion() {
    if (!VER || typeof root.fetch !== 'function') return Promise.resolve(null);
    verAt = Date.now();
    return Promise.resolve().then(function () { return root.fetch('version.json', { cache: 'no-store' }); }).then(function (r) { return r.ok === false ? null : r.json(); })
      .then(function (j) { return j && typeof j.v === 'string' && j.v && j.v !== VER ? j : null; }).then(function (j) { return j; }, function () { return null; });
  }
  function checkVersion() {
    if (!started || leaving) return;
    askVersion().then(function (j) { if (j) { verNew = j; showVersion(); } });
  }
  /* 布告牌：木牌子上钉一张纸，纸上一颗星 */
  var BOARD = ['################', '#bbbbbbbbbbbbbb#', '#bwwwwwwwwwwwwb#', '#bwwwwwyywwwwwb#', '#bwwwwyyyywwwwb#', '#bwyyyyyyyyyywb#', '#bwwyyyyyyyywwb#', '#bwwwyyyyyywwwb#', '#bwwwyywwyywwwb#', '#bssssssssssssb#', '################', '..#d#......#d#..', '..#d#......#d#..', '..###......###..'];
  var BOARD_COL = { '#': '#2B2228', b: '#C46F2A', w: '#FFF4DF', s: '#E8D7B0', y: '#F0A04B', d: '#8A4B22' };
  function showVersion() {
    if (Date.now() < verSnooze || CZ.state === 'taken' || CZ.state === 'closed') return;
    if (!verCard) {
      var c = verCard = el('div', 'cz-ver'); c.setAttribute('role', 'status');
      var art = el('span', 'cz-ver-art'); art.appendChild(pixels(BOARD, BOARD_COL, 'cz-board')); c.appendChild(art);
      var col = el('div', 'cz-ver-col'); col.appendChild(el('p', 'cz-ver-t', '扎啤小镇更新了')); col.appendChild(el('p', 'cz-ver-s', '刷新就能玩新的，进度会先存好')); c.appendChild(col);
      var no = el('button', 'cz-btn plain cz-mini'); no.type = 'button'; no.appendChild(el('span', '', '等会儿'));
      var go = el('button', 'cz-btn cz-mini'); go.type = 'button'; var goT = el('span', '', '刷新'); go.appendChild(goT);
      var row = el('div', 'cz-ver-btns'); row.appendChild(no); row.appendChild(go); c.appendChild(row);
      no.addEventListener('click', function () { verSnooze = Date.now() + 600000; c.hidden = true; no.blur(); });
      go.addEventListener('click', function () { if (go.disabled) return; go.disabled = no.disabled = true; goT.textContent = '正在存'; goT.classList.add('cz-dots'); reloadNew(); });
      /* 点在卡片上不要变成“走到那里去” */
      ['pointerdown', 'pointerup', 'mousedown', 'mouseup', 'click', 'touchstart', 'keydown', 'keyup'].forEach(function (t) { c.addEventListener(t, function (e) { e.stopPropagation(); }); });
      doc.body.appendChild(c);
    }
    verCard.hidden = false;
  }
  /* 先存进度，再把图重新取一遍（图没有带版本号，浏览器可能还留着旧的），然后刷新 */
  function reloadNew() {
    var files = verNew && Array.isArray(verNew.assets) ? verNew.assets : [];
    var pics = Promise.all(files.map(function (f) { try { return root.fetch(String(f), { cache: 'reload' }).then(function () {}, function () {}); } catch (e) { return null; } }));
    return Promise.race([Promise.all([CZ.flush ? CZ.flush() : null, pics]), wait(6000)]).then(function () {}, function () {}).then(function () { root.location.reload(); });
  }
  CZ._version = { check: checkVersion, current: VER };
  if (VER && root.addEventListener) {
    var again = function () { if (!doc.hidden && Date.now() - verAt > 60000) checkVersion(); };
    root.addEventListener('focus', again); doc.addEventListener('visibilitychange', again);
    setInterval(function () { if (!doc.hidden) { if (verNew) showVersion(); else checkVersion(); } }, 600000);
  }

  var started = false, leaving = false;
  CZ.gate = function () {
    root.__czGate = true;
    /* 刚打开就是旧的（浏览器留着上一版的页面）：还没让人填东西之前，自己刷新一次；同一版只试一次 */
    askVersion().then(function (j) {
      if (!j) return;
      verNew = j;
      var tried = ''; try { tried = root.sessionStorage.getItem('cz.reloaded') || ''; } catch (e) { return; }
      if (started || tried === j.v || (gate && !gate.hidden && gate.querySelector('form'))) { if (started) showVersion(); return; }
      try { root.sessionStorage.setItem('cz.reloaded', j.v); } catch (e) { return; }
      root.location.reload();
    });
    if (!A || A.status === 'off' || !CZ.open) return noteCard('账号服务没加载出来。', '再试一次').then(function () { root.location.reload(); return new Promise(function () {}); });
    var shown = false;
    function loop() {
      return Promise.resolve(A.ready).then(function () {
        if (A.status !== 'in') { shown = true; return signInCard(); }
      }).then(function () {
        if (shown) waitCard('正在取存档');
        return CZ.open();
      }).then(function (r) {
        if (r && r.ok) {
          if (!CZ.fork) return;
          var c = forkCard(CZ.fork); mount(c.card); try { c.card.querySelector('button').focus(); } catch (e) { /* 不管 */ }
          return c.picked.then(function (which) { CZ.keep(which); });
        }
        shown = true;
        if (A.status !== 'in') return loop();
        return noteCard((r && r.error) || '存档没取回来，看看网络再试一次', '再试一次').then(loop);
      });
    }
    return loop().then(function () {
      /* 城里别的人都是真人玩家：把登录好的账号交给游戏。带着邀请来的，一起交过去（自己点自己的链接不算） */
      var uid = A.user && A.user.id ? String(A.user.id) : '';
      var inv = pendingInvite();
      if (inv && uid && inv.u === uid.toLowerCase()) { dropInvite(); inv = null; }
      CZ.live = uid && A.client ? {
        client: A.client, uid: uid, invite: inv, base: root.location.origin + root.location.pathname,
        lodge: true,   /* 新号先借住，做完新手教学才占门牌 */
        onInviteUsed: function () { memInvite = null; try { root.localStorage.removeItem('cz.invite'); } catch (e) { /* 不管 */ } }
      } : null;
      askSaved();
      started = true; root.__czGate = false; unmount();
      if (verNew) showVersion();
      if (CZ.lost) say('断网时在这台设备上玩的几步没存上，现在接着最新的进度', 9000);
      /* 模块没加载出来时别让人干等（页面原来那个 12 秒的提醒，登录页开着的时候不算数，这里补上） */
      setTimeout(function () { var t = doc.getElementById('boot-t'); if (t && !root.__town) { t.className = 'boot-err'; t.textContent = '加载得太慢了，可能是网络不通。刷新一下再试。'; } }, 15000);
      A.on(function () {
        if (leaving) return;
        if (A.status !== 'in' || !A.user || A.user.id !== CZ.uid) { leaving = true; CZ.close(); root.location.reload(); }
      });
    });
  };

  /* 存档里的名字趁游戏在加载的时候先问好，进镇不用多等 */
  var asked = null;
  function askSaved() { try { var n = JSON.parse(CZ.storage.getItem('town.save.v1')).name; if (typeof n === 'string' && n) asked = { name: n, p: allowed(n) }; } catch (e) { asked = null; } }

  /* 游戏建好、界面还没建时调用：新号的名字用登录名，不能用才请人起一个（进镇以后在衣柜里还能改）；名字不能用的，换好了才往下走。
     没问到（断网、库里还没装词表）就照常进：别人看到的名字由数据库把关 */
  CZ.afterBoot = function (game) {
    try {
      var s = game && game.state, login = A && A.name ? Array.from(String(A.name)).slice(0, 24).join('') : '';
      if (!s) return Promise.resolve();
      var fresh = !!login && s.name === '新来的' && !(s.xp > 0);
      /* 在首页或别的游戏里改过用户名：镇上还叫着旧用户名的，跟着换（自己另起过名字的不动） */
      if (!fresh && login && A.was && s.name === A.was && login !== s.name) return Promise.resolve(game.act({ type: 'set_name', name: login, quiet: true })).then(function () {}, function () {});
      return (fresh ? allowed(login) : asked && asked.name === s.name ? asked.p : allowed(s.name)).then(function (v) {
        /* 新号：不在这儿拦着问，名字在开头剧情里写在门牌上（ui/story.js），登录名先替他填好；写好之前别人看到的是“新来的” */
        if (fresh) { root.TOWN_LOGIN = v === false ? '' : login; return; }
        if (v === false) return nameCard(game, '', true).then(unmount);
      }).then(function () {}, function () {});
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

  /* 上头一小条，过一会儿自己收起来 */
  function say(text, ms) { var c = el('div', 'cz-chip'); c.setAttribute('role', 'status'); c.appendChild(el('span', '', text)); doc.body.appendChild(c); setTimeout(function () { c.remove(); }, ms); }

  /* 存档状态变了：别处接着玩了 → 整屏停下；存不上去 → 角上一小条 */
  var chip = null, over = null, offT = null;
  if (CZ.on) CZ.on(function () {
    if (!started) return;
    if (CZ.state === 'taken' && !over) {
      if (verCard) verCard.hidden = true;
      over = el('div', 'cz-over'); var card, b;
      if (CZ.fork) { var c = forkCard(CZ.fork); card = c.card; b = card.querySelector('button'); c.picked.then(function (which) { CZ.keep(which); root.location.reload(); }); }
      else {
        card = el('div', 'cz-card');
        card.appendChild(el('p', 'cz-note', '进度在别的设备上更新了。'));
        b = el('button', 'cz-btn'); b.type = 'button'; b.appendChild(el('span', '', '接着最新的玩'));
        var row = el('div', 'cz-btns one'); row.appendChild(b); card.appendChild(row);
        b.addEventListener('click', function () { root.location.reload(); });
      }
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
