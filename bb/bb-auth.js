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
     BB.auth.signOut() → Promise
     BB.auth.nameError(name) → 用户名不合规时返回原因，合规返回 '' */
(function (root) {
  'use strict';
  var BB = (root.BB = root.BB || {});
  var cfg = BB.BACKEND || null;
  var lib = root.supabase;
  var subs = [];
  var readyDone = null;
  var A = (BB.auth = { status: 'wait', client: null, user: null, name: '' });
  A.ready = new Promise(function (res) { readyDone = res; });
  A.on = function (fn) { subs.push(fn); return function () { var i = subs.indexOf(fn); if (i >= 0) subs.splice(i, 1); }; };
  function emit() { subs.slice().forEach(function (fn) { try { fn(); } catch (e) { if (root.console) root.console.error(e); } }); }

  /* ---- 用户名：2 到 16 个字符，字母、数字、下划线、汉字；不分大小写。和 FaceOff 相同 ---- */
  function cleanName(n) { return String(n == null ? '' : n).trim(); }
  function local(n) {
    var s = cleanName(n).toLowerCase(), out = 'p-';
    for (var i = 0; i < s.length; i++) {
      var c = s.charAt(i);
      out += /[a-z0-9]/.test(c) ? c : '_' + ('0000' + s.charCodeAt(i).toString(16)).slice(-4);
    }
    return out;
  }
  function emailFor(n, k) { return local(n) + '@' + cfg.domains[k || 0]; }
  function nameError(n) {
    n = cleanName(n);
    if (n.length < 2) return '用户名至少 2 个字符';
    if (n.length > 16) return '用户名最多 16 个字符';
    if (!/^[A-Za-z0-9_一-鿿]+$/.test(n)) return '用户名只能用字母、数字、下划线和汉字';
    if (local(n).length > 62) return '用户名太长（汉字最多 12 个）';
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
    if (c === 'invalid_credentials' || /invalid login/i.test(raw)) return '用户名或密码不对';
    if (c === 'weak_password') return '密码太短，至少 6 位';
    if ((e && e.status === 429) || /rate limit/i.test(c + raw)) return '操作太频繁，过一会儿再试';
    if (c === 'signup_disabled') return '服务器暂时关闭了注册';
    if (c === 'user_banned') return '这个账号被停用了';
    if (isNet(e)) return '连不上账号服务器。可以先不登录照常玩，稍后再试。';
    return '服务器返回了错误：' + (raw || c || (e && e.status) || '未知');
  }

  if (!cfg || !cfg.url || !cfg.key || !lib || typeof lib.createClient !== 'function') {
    A.status = 'off';
    A.nameAllowed = function () { return Promise.resolve(null); };
    A.signIn = A.signUp = function () { return Promise.resolve(fail('账号服务没有加载出来，刷新页面再试。', 'off')); };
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
    var before = (A.user ? A.user.id : '') + '|' + A.status;
    A.user = u ? { id: String(u.id) } : null;
    A.name = u ? cleanName((u.user_metadata || {}).username) || '玩家' : '';
    A.status = u ? 'in' : 'out';
    readyDone();
    if (before !== (A.user ? A.user.id : '') + '|' + A.status) emit();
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

  /* 只退出这台设备上的 bbarcade；不动这个账号在别处（比如 FaceOff）的登录 */
  A.signOut = function () {
    return sb.auth.signOut({ scope: 'local' }).then(function () { apply(null); }, function () { apply(null); });
  };
})(typeof window !== 'undefined' ? window : globalThis);
