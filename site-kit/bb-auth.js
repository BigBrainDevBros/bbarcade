/* bbarcade 账号：用户名 + 密码。首页和每个游戏共用这一个文件，登录一次，全站都认得。
   要先加载 vendor/supabase.js 和 bb-config.js。

   账号就是 FaceOff 的账号（同一个 Supabase 项目）：
   - 玩家只看得到用户名。用户名按 FaceOff 的规则换成一个内部地址（见 local / emailFor），
     这套规则必须和 FaceOff 的 src/meta/account.js 一字不差，否则两边的账号就对不上。
   - 密码只交给 Supabase Auth，走 HTTPS；这里不存密码，也没有找回密码（FaceOff 也没有）。
   - 新注册的账号，FaceOff 那边会由数据库自动建好资料行，所以在这里注册的号也能直接登录 FaceOff。

   用法：
     BB.auth.status   'off' 没配后台或库没加载 / 'wait' 正在恢复登录 / 'out' 没登录 / 'in' 已登录
     BB.auth.user     { id } 或 null；BB.auth.name 用户名
     BB.auth.ready    恢复完登录状态后兑现的 Promise
     BB.auth.on(fn)   登录状态变了就调用 fn()，返回取消函数
     BB.auth.signIn(name, pass) / signUp(name, pass) → Promise<{ ok, error }>，error 是可以直接给玩家看的话
     BB.auth.rename(name) → Promise<{ ok, name, error }>：改用户名（supabase/bb-rename.sql）。账号编号和密码不变，存档都在；三个游戏一起换
     BB.auth.was      上一次改名之前的用户名，没改过是 ''
     合并账号（supabase/bb-merge.sql；现在登录的这个号留下，另一个并进来）：
       BB.auth.mergeLook(name, pass) → { ok, ticket, mine, theirs, busy }：用另一个号的密码登录一下，看两边各有什么，什么都不改
       BB.auth.merge(ticket, { house, run }) → { ok, id, mine, gone }；busy 时 code === 'busy'
       BB.auth.mergeList() → [{ id, name, at, until }]；BB.auth.mergeBack(id, 真的退吗) → { ok, name }
     BB.auth.signOut() → Promise
     BB.auth.nameError(name) → 用户名不合规时返回原因，合规返回 '' */
(function (root) {
  'use strict';
  var BB = (root.BB = root.BB || {});
  var cfg = BB.BACKEND || null;
  var lib = root.supabase;
  var subs = [];
  var readyDone = null;
  var A = (BB.auth = { status: 'wait', client: null, user: null, name: '', was: '' });
  A.ready = new Promise(function (res) { readyDone = res; });
  A.on = function (fn) { subs.push(fn); return function () { var i = subs.indexOf(fn); if (i >= 0) subs.splice(i, 1); }; };
  function emit() { subs.slice().forEach(function (fn) { try { fn(); } catch (e) { if (root.console) root.console.error(e); } }); }

  /* ---- 用户名：1 到 24 个字，字母、数字、下划线、汉字；中间可以隔一个空格、点、间隔号或短横。
     不分大小写。和 FaceOff、数据库的 bb_name_good 相同 ---- */
  function cleanName(n) { return String(n == null ? '' : n).trim().replace(/\s+/g, ' '); }
  /* 长名字（老写法超过 62 个字符，比如 13 个以上的汉字）换成 'q-' 加指纹（SHA-256 前 40 位十六进制）。
     老写法放得下的一律照老写法，所以以前注册的名字地址一个都不变 */
  function digest(s) {
    var K = [], H = [], n = 2, i, j, t, frac = function (x) { return ((x - Math.floor(x)) * 4294967296) | 0; };
    for (; K.length < 64; n++) { for (j = 2; j * j <= n && n % j; j++); if (j * j > n) { if (H.length < 8) H.push(frac(Math.pow(n, 1 / 2))); K.push(frac(Math.pow(n, 1 / 3))); } }
    var b = unescape(encodeURIComponent(s)), len = b.length, w = [];
    for (i = 0; i < len; i++) w[i >> 2] |= b.charCodeAt(i) << (24 - i % 4 * 8);
    w[len >> 2] |= 128 << (24 - len % 4 * 8);
    var end = ((len + 8) >> 6) * 16 + 15; w[end] = len * 8;
    var rot = function (x, k) { return (x >>> k) | (x << (32 - k)); };
    for (i = 0; i <= end; i += 16) {
      var W = [], h = H.slice();
      for (j = 0; j < 64; j++) {
        if (j < 16) W[j] = w[i + j] | 0;
        else { var x = W[j - 15], y = W[j - 2]; W[j] = (W[j - 16] + (rot(x, 7) ^ rot(x, 18) ^ (x >>> 3)) + W[j - 7] + (rot(y, 17) ^ rot(y, 19) ^ (y >>> 10))) | 0; }
        t = (h[7] + (rot(h[4], 6) ^ rot(h[4], 11) ^ rot(h[4], 25)) + ((h[4] & h[5]) ^ (~h[4] & h[6])) + K[j] + W[j]) | 0;
        h = [(t + (rot(h[0], 2) ^ rot(h[0], 13) ^ rot(h[0], 22)) + ((h[0] & h[1]) ^ (h[0] & h[2]) ^ (h[1] & h[2]))) | 0, h[0], h[1], h[2], (h[3] + t) | 0, h[4], h[5], h[6]];
      }
      for (j = 0; j < 8; j++) H[j] = (H[j] + h[j]) | 0;
    }
    return H.map(function (v) { return ('0000000' + (v >>> 0).toString(16)).slice(-8); }).join('');
  }
  function local(n) {
    var s = cleanName(n).toLowerCase(), out = 'p-';
    for (var i = 0; i < s.length; i++) {
      var c = s.charAt(i);
      out += /[a-z0-9]/.test(c) ? c : '_' + ('0000' + s.charCodeAt(i).toString(16)).slice(-4);
    }
    return out.length > 62 ? 'q-' + digest(s).slice(0, 40) : out;
  }
  function emailFor(n, k) { return local(n) + '@' + cfg.domains[k || 0]; }
  function nameError(n) {
    n = cleanName(n);
    if (!n) return '先写个用户名';
    if (n.length > 24) return '用户名最多 24 个字';
    if (!/^[A-Za-z0-9_一-鿿](?:[ .·-]?[A-Za-z0-9_一-鿿])*$/.test(n)) return '用户名用汉字、字母、数字、下划线，中间可以隔一个空格、点或短横';
    return '';
  }
  A.nameError = nameError;
  A._local = local; /* 给测试用 */

  function fail(error, code) { return { ok: false, error: error, code: code || '' }; }
  function codeOf(e) { return String((e && (e.code || e.error_code)) || ''); }
  function isNet(e) { return !!e && (e.name === 'AuthRetryableFetchError' || e.status === 0 || /fetch|network|abort/i.test(String(e.message || ''))); }
  function message(e) {
    var c = codeOf(e), raw = String((e && e.message) || '');
    if (c === 'user_already_exists' || /already registered/i.test(raw)) return '这个用户名已经被注册了';
    if (/database error saving/i.test(raw)) return '这个用户名有人用过，或者太像别人的，换一个吧';
    if (c === 'invalid_credentials' || /invalid login/i.test(raw)) return '用户名或密码不对';
    if (c === 'weak_password') return '密码太短，至少 6 位';
    if ((e && e.status === 429) || /rate limit/i.test(c + raw)) return '操作太频繁，过一会儿再试';
    if (c === 'signup_disabled') return '服务器暂时关闭了注册';
    if (c === 'user_banned') return '这个账号停用了，或者已经并进别的账号里';
    if (isNet(e)) return '连不上账号服务器。可以先不登录照常玩，稍后再试。';
    return '服务器返回了错误：' + (raw || c || (e && e.status) || '未知');
  }

  if (!cfg || !cfg.url || !cfg.key || !lib || typeof lib.createClient !== 'function') {
    A.status = 'off';
    A.nameAllowed = function () { return Promise.resolve(null); };
    A.signIn = A.signUp = function () { return Promise.resolve(fail('账号服务没有加载出来，刷新页面再试。', 'off')); };
    A.rename = function () { return Promise.resolve(fail('账号服务没有加载出来，刷新页面再试。', 'off')); };
    A.mergeLook = A.merge = A.mergeBack = A.rename; A.mergeList = function () { return Promise.resolve([]); };
    A.signOut = function () { return Promise.resolve(); };
    readyDone();
    return;
  }

  /* 请求最多等 15 秒，免得网络不通时一直转圈 */
  function fetchT(input, init) {
    var ctl = typeof AbortController !== 'undefined' ? new AbortController() : null;
    var t = ctl ? setTimeout(function () { ctl.abort(); }, 15000) : null;
    var o = Object.assign({}, init || {});
    if (ctl && !o.signal) o.signal = ctl.signal;
    return root.fetch(input, o).then(function (r) { if (t) clearTimeout(t); return r; }, function (e) { if (t) clearTimeout(t); throw e; });
  }

  var sb = lib.createClient(cfg.url, cfg.key, {
    auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: false, storageKey: 'bb.auth' },
    global: { fetch: fetchT },
  });
  A.client = sb;

  function apply(session) {
    var u = session && session.user ? session.user : null;
    var key = function () { return (A.user ? A.user.id : '') + '|' + A.status + '|' + A.name; }, before = key();
    A.user = u ? { id: String(u.id) } : null;
    A.name = u ? cleanName((u.user_metadata || {}).username) || '玩家' : '';
    A.was = u ? cleanName((u.user_metadata || {}).was) : '';
    A.status = u ? 'in' : 'out';
    readyDone();
    if (before !== key()) emit();
  }
  /* 回调里不直接调用 supabase 的方法（官方提醒会卡死），只记下状态 */
  sb.auth.onAuthStateChange(function (event, session) { setTimeout(function () { apply(session); }, 0); });
  /* 保险：万一上面的首次通知没来，3 秒后自己问一次 */
  setTimeout(function () { if (A.status === 'wait') sb.auth.getSession().then(function (r) { if (A.status === 'wait') apply(r && r.data ? r.data.session : null); }, function () { if (A.status === 'wait') apply(null); }); }, 3000);

  /* 名字里有没有种族歧视或者黄的词：词表在数据库里（supabase/zhapiville-names.sql），这里只问行不行，不登录也能问。
     → true 能用 / false 不能用 / null 没问到（断网、库里还没有这个函数），没问到就不拦 */
  A.nameAllowed = function (name) {
    return new Promise(function (res) {
      var t = setTimeout(function () { res(null); }, 4000);
      var end = function (v) { clearTimeout(t); res(v); };
      try { sb.rpc('cz_name_ok', { p_name: cleanName(name) }).then(function (r) { end(r && !r.error && typeof r.data === 'boolean' ? r.data : null); }, function () { end(null); }); } catch (e) { end(null); }
    });
  };

  A.signUp = function (name, pass, k) {
    name = cleanName(name);
    if (k === undefined && !nameError(name) && String(pass == null ? '' : pass).length >= 6) {
      return A.nameAllowed(name).then(function (v) { return v === false ? fail('这个名字不能用，换一个吧', 'name') : A.signUp(name, pass, 0); });
    }
    k = k || 0;
    var bad = nameError(name); if (bad) return Promise.resolve(fail(bad, 'name'));
    if (String(pass == null ? '' : pass).length < 6) return Promise.resolve(fail('密码太短，至少 6 位', 'weak_password'));
    return sb.auth.signUp({ email: emailFor(name, k), password: String(pass), options: { data: { username: name } } }).then(function (r) {
      if (r.error) {
        if (codeOf(r.error) === 'email_address_invalid' && k + 1 < cfg.domains.length) return A.signUp(name, pass, k + 1);
        return fail(message(r.error), codeOf(r.error));
      }
      if (!r.data || !r.data.session) return fail('账号建好了，但服务器没有让它直接登录。请告诉站长检查一下邮箱确认的设置。', 'no_session');
      apply(r.data.session);
      return { ok: true };
    }, function (e) { return fail(message(e), codeOf(e)); });
  };

  A.signIn = function (name, pass, k) {
    name = cleanName(name); k = k || 0;
    if (nameError(name) || !pass) return Promise.resolve(fail('用户名或密码不对', 'invalid_credentials'));
    return sb.auth.signInWithPassword({ email: emailFor(name, k), password: String(pass) }).then(function (r) {
      if (r.error) {
        if (codeOf(r.error) === 'invalid_credentials' && k + 1 < cfg.domains.length) return A.signIn(name, pass, k + 1);
        return fail(message(r.error), codeOf(r.error));
      }
      apply(r.data ? r.data.session : null);
      return { ok: true };
    }, function (e) { return fail(message(e), codeOf(e)); });
  };

  /* 改用户名。数据库那边一次换好登录地址和资料行；这边再换一张新的登录凭证，名字就到处都是新的了 */
  var WHY = { auth: '登录过期了，重新登录一次再改', bad: '用户名最多 24 个字，用汉字、字母、数字、下划线，中间可以隔一个空格、点或短横', name: '这个名字不能用，换一个吧', taken: '这个用户名已经有人用了，或者太像别人的' };
  A.rename = function (name) {
    name = cleanName(name);
    var bad = nameError(name); if (bad) return Promise.resolve(fail(bad, 'bad'));
    if (!A.user) return Promise.resolve(fail(WHY.auth, 'auth'));
    var uid = A.user.id;
    return Promise.resolve(sb.rpc('bb_rename', { p_name: name })).then(function (r) {
      if (r.error) return fail(isNet(r.error) || r.status === 0 ? '没连上，名字还没改，等会儿再试' : r.status === 404 || codeOf(r.error) === 'PGRST202' ? '改名还没开通，过一阵再来' : message(r.error), codeOf(r.error));
      var d = r.data || {};
      if (!d.ok) return fail(d.code === 'often' ? '30 天里最多改 3 次，' + day(d.next) + '以后再来' : WHY[d.code] || '没改成，再试一次', d.code);
      var show = function (s) {
        if (s && s.user && String(s.user.id) === uid) apply(s);
        if (A.user && A.user.id === uid && A.name !== d.name) { A.was = d.old; A.name = d.name; emit(); }
        return { ok: true, name: d.name, old: d.old };
      };
      return sb.auth.refreshSession().then(function (x) { return show(x && x.data ? x.data.session : null); }, function () { return show(null); });
    }, function () { return fail('没连上，名字还没改，等会儿再试', 'net'); });
  };
  function day(t) { var d = new Date(t); return isNaN(d) ? '过几天' : (d.getMonth() + 1) + ' 月 ' + d.getDate() + ' 日'; }

  /* ---- 合并账号 ----
     另一个号用一个只活在内存里的连接登录：不碰这台设备现在的登录，拿到一次性的条子就退掉 */
  var MWHY = { auth: '登录过期了，重新登录一次再来', fresh: '再输一次那个号的密码', used: '等得太久了，重新来一次', self: '这就是现在登录的号，换另一个', dev: '开发者的号不能合并', banned: '停用的号不能合并', merged: '这个号已经并过了',
    often: '30 天里最多合并 3 次，过些天再来', busy: '有一边还开着游戏。都关掉，等一分钟再点', broken: '有一份存档读不出来，没敢动。请告诉站长', late: '过了 30 天，退不回了', none: '没有这一次合并', order: '先退后来并的那一个' };
  function call(c, fn, args) {
    return Promise.resolve(c.rpc(fn, args || {})).then(function (r) {
      if (r.error) return fail(isNet(r.error) || r.status === 0 ? '没连上，等会儿再试' : r.status === 404 || codeOf(r.error) === 'PGRST202' ? '合并还没开通，过一阵再来' : message(r.error), isNet(r.error) || r.status === 0 ? 'net' : codeOf(r.error));
      var d = r.data || {};
      return Array.isArray(d) || d.ok ? d : Object.assign(fail(MWHY[d.code] || '没成，再试一次', d.code), { busy: d.busy });
    }, function () { return fail('没连上，等会儿再试', 'net'); });
  }
  A.mergeLook = function (name, pass) {
    name = cleanName(name);
    if (!A.user) return Promise.resolve(fail(MWHY.auth, 'auth'));
    if (nameError(name) || !pass) return Promise.resolve(fail('用户名或密码不对', 'invalid_credentials'));
    var c = lib.createClient(cfg.url, cfg.key, { auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false, storageKey: 'bb.merge' }, global: { fetch: fetchT } });
    var into = function (k) {
      return c.auth.signInWithPassword({ email: emailFor(name, k), password: String(pass) }).then(function (r) {
        if (!r.error) return String(r.data.user.id) === A.user.id ? fail(MWHY.self, 'self') : { ok: true };
        return codeOf(r.error) === 'invalid_credentials' && k + 1 < cfg.domains.length ? into(k + 1) : fail(message(r.error), codeOf(r.error));
      }, function (e) { return fail(message(e), codeOf(e)); });
    };
    return into(0).then(function (r) { return r.ok ? call(c, 'bb_merge_offer') : r; }).then(function (r) {
      var bye = c.auth.signOut({ scope: 'local' }).then(function () {}, function () {});
      if (!r.ok) return bye.then(function () { return r; });
      return bye.then(function () { return call(sb, 'bb_merge_look', { p_ticket: r.ticket }); }).then(function (x) { return x.ok ? Object.assign({ ticket: r.ticket }, x) : x; });
    });
  };
  A.merge = function (ticket, choices) { return call(sb, 'bb_merge', { p_ticket: ticket, p_choices: choices || {} }); };
  A.mergeList = function () { return call(sb, 'bb_merge_list').then(function (d) { return Array.isArray(d) ? d : []; }); };
  A.mergeBack = function (id, sure) { return call(sb, 'bb_merge_back', { p_id: id, p_do: !!sure }); };

  /* 只退出这台设备上的 bbarcade；不动这个账号在别处（比如 FaceOff）的登录 */
  A.signOut = function () {
    return sb.auth.signOut({ scope: 'local' }).then(function () { apply(null); }, function () { apply(null); });
  };
})(typeof window !== 'undefined' ? window : globalThis);
