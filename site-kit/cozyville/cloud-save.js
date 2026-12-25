/* 《小城》在 bbarcade 上的云存档。要先加载 ../bb/ 里的 vendor/supabase.js、bb-config.js、bb-auth.js。

   游戏本来把进度写进浏览器的 localStorage（town.save.v1 等几项）。这里给它一个“假的 localStorage”（CZ.storage）：
   读写都在内存里，改动过几秒攒成一份，存进 Supabase 的 cz_saves 表里这个账号自己的那一行。
   一行一个账号，只有本人读得到、改得了（表上开了行级权限）。

   几条规矩：
   - 没登录就没有存档：CZ.open() 要等 BB.auth 登录好，再把云端那一份取回来，游戏才开始。
     取不回来（断网）就不开始，免得拿一份空白进度把云端的盖掉。
   - 每次往云端写，都带上“我是在哪一版上接着玩的”（saved_at）。别的设备在这之后写过，这次就写不进去：
     这一页停下来，提示玩家进度在别处更新了，刷新以后接着最新的玩。旧页面不会把新进度盖掉。
   - 这台设备上留一份备份（cz.cache.<账号>）：关页面时没来得及交上去的那几秒，下次同一个账号登录时补交。
   - 刚关掉的那一页，最后几秒可能比这一页打开得还晚才送到：备份里记着是哪一页写的，认得出是自己人就接着存，不误报“别处更新了”。
   - 两边都有新进度（这台断网玩了几步，别的设备又接着玩了）：哪一份都不扔。这台的那份收进 cz.fork.<账号>，
     CZ.fork = { here, there } 告诉界面两份各是什么样，玩家挑一份接着玩（CZ.keep），没挑的那份留在这台设备上当备份。
     挑的是这台旧一点的那份时，记下它是从哪一刻岔开的（写进 town.ops.v1 的 since）：游戏据此把岔开以后别处挂的单、
     捐的东西照样算一遍，东西不会凭空多出来（见游戏的 net/ops.js）。库里的账只留两天，岔开超过两天的就只能以云端为准（CZ.lost）。
   - 关页面时顺手告诉大家“我走了”（cz_players 的 scene 清空），别人不用等一分多钟才看见你离开。
   - 镇长的信看过没有、手艺提醒看过没有，游戏是直接写 localStorage 的，这里也顺手带上云端，换设备不会再弹一次。 */
(function (root) {
  'use strict';
  var BB = root.BB || {}, A = BB.auth || null, cfg = BB.BACKEND || {};
  var TABLE = 'cz_saves';
  var SIDE = ['town.letter.v1', 'town.guide.v1', 'town.crafts.nag.v1', 'town.lessons.v1', 'town.today.v1', 'town.story.v1']; /* 游戏直接写在 localStorage 里、也该跟着账号走的几项 */
  var OLD = ['town.pos.v1', 'cz.owner'];                                /* 以前记“上次站在哪儿”用的，现在每次都从家门口开始：顺手清掉 */
  var MAX_BYTES = 700000, FORK_MS = 47 * 3600000, SAVE = 'town.save.v1', OPS = 'town.ops.v1';

  var ls = null;
  try { ls = root.localStorage; var pk = '__cz_probe__'; ls.setItem(pk, '1'); ls.removeItem(pk); } catch (e) { ls = null; }
  var lsGet = function (k) { try { return ls ? ls.getItem(k) : null; } catch (e) { return null; } };
  var lsSet = function (k, v) { try { if (ls) ls.setItem(k, v); } catch (e) { /* 存满了：云端还有 */ } };
  var lsDel = function (k) { try { if (ls) ls.removeItem(k); } catch (e) { /* 不管 */ } };

  var device = lsGet('cz.device');
  if (!device) { device = 'd' + Date.now().toString(36) + Math.random().toString(36).slice(2, 10); lsSet('cz.device', device); }
  var page = device + '.' + Math.random().toString(36).slice(2, 8); /* 同一台设备开两页也分得清 */

  var subs = [];
  var CZ = (root.CZ = {
    state: 'idle',   /* idle 还没开 / loading 正在取 / ready 可以玩 / saving 正在存 / offline 存不上去，会再试 / taken 别处接着玩了 / closed 退出了 */
    uid: null, base: 0, dirty: false, lastSavedAt: 0, error: '', fork: null, lost: false,
    on: function (fn) { subs.push(fn); return function () { var i = subs.indexOf(fn); if (i >= 0) subs.splice(i, 1); }; },
  });
  function set(state, error) { CZ.state = state; CZ.error = error || ''; subs.slice().forEach(function (fn) { try { fn(CZ); } catch (e) { if (root.console) root.console.error(e); } }); }

  var mem = {};          /* 键 → 字符串，就是游戏以为的 localStorage */
  var seq = 0;           /* 每改一次加一：存的时候改动又来了，就知道还没存完 */
  var prev = null;       /* 这台设备上刚关掉的那一页：{ page, until }，它在 until 以前写的都算自己人 */
  var timer = null, firstDirtyAt = 0, busy = null, retryMs = 0, token = '';
  var cacheKey = function () { return 'cz.cache.' + CZ.uid; };
  function writeCache() { if (CZ.uid) lsSet(cacheKey(), JSON.stringify({ base: CZ.base, dirty: CZ.dirty, page: page, at: Date.now(), was: was, save: snapshot() })); }
  function readCache() { try { return JSON.parse(lsGet(cacheKey()) || 'null'); } catch (e) { return null; } }
  function dropCache() { var c = readCache(); if (!c || !c.page || c.page === page) lsDel(cacheKey()); } /* 同一台设备另一页写的备份不动 */
  /* ---------- 两份进度 ---------- */
  var was = '';          /* 上一次和云端一致时，名字、钱、经验、背包是什么样：岔开的那份要是跟它一样，就没什么可挑的 */
  var forkKey = function () { return 'cz.fork.' + CZ.uid; };
  function parse(save, k) { try { return JSON.parse(save[k]) || {}; } catch (e) { return {}; } }
  function gist(save) { var s = parse(save, SAVE); return JSON.stringify([s.name, s.coins, s.xp, s.inv]); }
  function brief(save, at) { var s = parse(save, SAVE); return { name: typeof s.name === 'string' ? s.name : '', coins: Math.max(0, Math.floor(Number(s.coins) || 0)), xp: Math.max(0, Math.floor(Number(s.xp) || 0)), at: at }; }
  function readFork() { try { var f = JSON.parse(lsGet(forkKey()) || 'null'); return f && f.save && typeof f.save === 'object' ? f : null; } catch (e) { return null; } }
  /* 把这台的那份收起来；值得问一句的话返回两份的样子 */
  function fork(save, from, at, before, row) {
    lsSet(forkKey(), JSON.stringify({ save: save, base: from, at: at, ask: true }));
    return offer(before, row);
  }
  function offer(before, row) {
    var f = readFork(), cloud = row && row.save && typeof row.save === 'object' ? row.save : {};
    if (!f || !f.ask) return null;
    if (Date.now() - f.base > FORK_MS || gist(f.save) === before || gist(f.save) === gist(cloud)) { settle(f); return null; }
    var dev = String(row.device || '').split('.')[0] === device;
    return { here: brief(f.save, f.at), there: brief(cloud, Number(row.saved_at) || 0), tab: dev };
  }
  function settle(f) { f.ask = false; delete f.pick; lsSet(forkKey(), JSON.stringify(f)); }
  /* 挑好了：'here' 接着这台的那份，'there' 接着云端的。已经停下来的页面（taken）只记下来，刷新以后照办 */
  CZ.keep = function (which) {
    var f = readFork(); CZ.fork = null;
    if (!f) return;
    if (which !== 'here') { settle(f); return; }
    if (CZ.state === 'taken') { f.pick = 'here'; lsSet(forkKey(), JSON.stringify(f)); return; }
    var other = snapshot(), at = CZ.base;
    takeSave(f.save);
    var ops = parse(mem, OPS); var cut = f.base + (Array.isArray(ops.past) ? 0 : 300000); /* 老存档没记最近销过的账，不往前多看 */ ops.since = ops.since ? Math.min(ops.since, cut) : cut; mem[OPS] = JSON.stringify(ops);
    lsSet(forkKey(), JSON.stringify({ save: other, base: at, at: at, ask: false }));
    CZ.lost = false; was = ''; touch(); schedule(0);
  };
  function ours(row, at) { return row.device === page || !!(prev && row.device === prev.page && at <= prev.until); }
  function snapshot() {
    var out = {}, k;
    for (k in mem) if (Object.prototype.hasOwnProperty.call(mem, k)) out[k] = mem[k];
    SIDE.forEach(function (key) { var v = lsGet(key); if (v != null) out[key] = v; });
    return out;
  }
  function takeSave(save) {
    mem = {};
    Object.keys(save || {}).forEach(function (k) { if (typeof save[k] === 'string' && k.indexOf('town.') === 0) mem[k] = save[k]; });
    /* 直接写 localStorage 的那几项：先清掉上一个人留下的，再放回这个账号自己的 */
    SIDE.forEach(function (k) { if (mem[k] != null) { lsSet(k, mem[k]); delete mem[k]; } else lsDel(k); });
  }

  /* ---------- 游戏用的存储 ---------- */
  CZ.storage = {
    getItem: function (k) { return Object.prototype.hasOwnProperty.call(mem, k) ? mem[k] : null; },
    setItem: function (k, v) {
      v = String(v);
      if (k.indexOf('town.') !== 0) return;        /* 游戏探路用的临时键，不存 */
      if (mem[k] === v) return;
      mem[k] = v; touch();
    },
    removeItem: function (k) { if (Object.prototype.hasOwnProperty.call(mem, k)) { delete mem[k]; touch(); } },
  };
  function touch() {
    if (CZ.state === 'taken' || CZ.state === 'closed' || !CZ.uid) return;
    seq++; CZ.dirty = true; writeCache();
    if (!firstDirtyAt) firstDirtyAt = Date.now();
    schedule(Date.now() - firstDirtyAt > 12000 ? 0 : 2500);
  }
  function schedule(ms) { if (timer) clearTimeout(timer); timer = setTimeout(function () { timer = null; push(); }, ms); }

  /* ---------- 取 ---------- */
  var db = function () { return A.client.from(TABLE); };
  function rememberToken() {
    try { return A.client.auth.getSession().then(function (r) { token = (r && r.data && r.data.session && r.data.session.access_token) || token; }, function () {}); } catch (e) { return Promise.resolve(); }
  }
  function fetchRow() {
    return db().select('save,saved_at,device').eq('user_id', CZ.uid).maybeSingle().then(function (r) {
      if (r.error) throw r.error;
      return r.data || null;
    });
  }
  /* 登录好以后调用。兑现 { ok:true } 就可以开始游戏；{ ok:false, error } 是给玩家看的话。 */
  CZ.open = function () {
    if (!A || A.status !== 'in' || !A.user) return Promise.resolve({ ok: false, error: '还没登录' });
    var uid = A.user.id;
    CZ.uid = uid; set('loading');
    return Promise.all([fetchRow(), rememberToken()]).then(function (res) {
      var row = res[0];
      if (!A.user || A.user.id !== uid) return { ok: false, error: '账号换了，再试一次' };
      OLD.forEach(lsDel);
      var base = row ? Number(row.saved_at) || 0 : 0, save = row && row.save && typeof row.save === 'object' ? row.save : {};
      var cache = readCache();
      CZ.base = base; CZ.dirty = false; CZ.lost = false; CZ.fork = null; was = row ? gist(save) : '';
      prev = cache && typeof cache.page === 'string' && cache.page !== page ? { page: cache.page, until: Date.now() } : null;
      if (cache && cache.dirty && cache.save && typeof cache.save === 'object') {
        /* 上次关页面时没交上去的进度，云端又没人动过（或者最后写的就是那一页自己）：接着这一份，并马上补交 */
        if (Number(cache.base) === base || (row && prev && base > Number(cache.base) && ours(row, base))) { save = cache.save; CZ.dirty = true; was = typeof cache.was === 'string' ? cache.was : ''; }
        else if (row) { CZ.lost = Date.now() - Number(cache.base) > FORK_MS && gist(cache.save) !== cache.was; CZ.fork = fork(cache.save, Number(cache.base) || 0, Number(cache.at) || Date.now(), cache.was, row); }
      } else if (row) CZ.fork = offer('', row);   /* 上次停下来的时候还没挑，或者挑好了等着照办 */
      takeSave(save);
      CZ.isNew = !row && !CZ.dirty;
      writeCache();
      set('ready');
      if (CZ.dirty) { seq++; schedule(800); }
      if (CZ.fork && readFork().pick === 'here') CZ.keep('here');
      return { ok: true, isNew: CZ.isNew };
    }, function (e) {
      set('idle', '存档没取回来');
      if (root.console) root.console.warn('[cz] 取存档失败', e);
      return { ok: false, error: '存档没取回来，看看网络再试一次' };
    });
  };

  /* ---------- 存 ---------- */
  var taker = null;      /* 把这一页顶掉的那一份 */
  function conflict() {
    /* 没写进去：要么是关页面时那一下其实已经送到了，要么是别处写过了 */
    return fetchRow().then(function (row) {
      if (!row) { CZ.base = 0; return 'retry'; }
      var at = Number(row.saved_at) || 0;
      if (ours(row, at)) { CZ.base = at; return 'retry'; } /* 自己写的（关页面那一下、刷新前那一页的最后一下，或者超时了其实写进去了） */
      taker = row; return 'taken';
    });
  }
  function push() {
    if (busy) return busy;
    if (!CZ.dirty || !CZ.uid || !A || A.status !== 'in' || CZ.state === 'taken' || CZ.state === 'closed' || CZ.state === 'idle' || CZ.state === 'loading') return Promise.resolve(false);
    var mySeq = seq, stamp = Math.max(Date.now(), CZ.base + 1), save = snapshot();
    if (JSON.stringify(save).length > MAX_BYTES) { set('offline', '存档太大了'); return Promise.resolve(false); }
    var body = { save: save, saved_at: stamp, device: page };
    set('saving');
    var q = CZ.base === 0
      ? db().insert(Object.assign({ user_id: CZ.uid }, body)).select('saved_at')
      : db().update(body).eq('user_id', CZ.uid).eq('saved_at', CZ.base).select('saved_at');
    busy = Promise.resolve(q).then(function (r) {
      if (r.error && String(r.error.code) !== '23505') throw r.error;
      if (r.error || !r.data || !r.data.length) return conflict();
      CZ.base = stamp; was = gist(save); return 'ok';
    }).then(function (how) {
      busy = null;
      if (how === 'taken') { CZ.fork = fork(snapshot(), CZ.base, Date.now(), was, taker); CZ.dirty = false; dropCache(); set('taken'); return false; }
      if (how === 'ok') {
        retryMs = 0; CZ.lastSavedAt = Date.now();
        if (mySeq === seq) { CZ.dirty = false; firstDirtyAt = 0; } else firstDirtyAt = Date.now();
        writeCache(); set('ready');
        if (CZ.dirty) schedule(2500);
        rememberToken();
        return true;
      }
      writeCache(); schedule(300); return false; /* retry */
    }, function (e) {
      busy = null;
      retryMs = Math.min(60000, retryMs ? retryMs * 2 : 4000);
      set('offline', '还没存上去，会再试');
      if (root.console) root.console.warn('[cz] 存档失败', e);
      schedule(retryMs);
      return false;
    });
    return busy;
  }
  /* 现在就存一次，存完才兑现（退出登录前用） */
  CZ.flush = function () {
    if (timer) { clearTimeout(timer); timer = null; }
    var p = busy ? busy.then(function () { return push(); }) : push();
    return Promise.resolve(p).then(function (ok) {
      /* 撞上了自己人写的那一份（state 还停在 saving）：对过号了，马上再交一次，不等 */
      if (ok || !CZ.dirty || CZ.state !== 'saving' || busy) return ok;
      if (timer) { clearTimeout(timer); timer = null; }
      return push();
    }).then(function (ok) { return CZ.state !== 'taken' && (ok || !CZ.dirty); });
  };
  /* 关页面、切到后台：用 keepalive 的请求把最后几秒送出去，页面关了也会发完 */
  function beacon() {
    if (!CZ.dirty || busy || !CZ.uid || !token || !cfg.url || CZ.state === 'taken' || CZ.state === 'closed' || typeof root.fetch !== 'function') return;
    var stamp = Math.max(Date.now(), CZ.base + 1), text;
    try { text = JSON.stringify({ save: snapshot(), saved_at: stamp, device: page }); } catch (e) { return; }
    if (text.length > 60000) { push(); return; } /* keepalive 的请求有大小上限，太大就照常存 */
    var url = cfg.url + '/rest/v1/' + TABLE, init = { method: 'PATCH', keepalive: true, headers: { apikey: cfg.key, Authorization: 'Bearer ' + token, 'Content-Type': 'application/json', Prefer: 'return=minimal' }, body: text };
    if (CZ.base === 0) { init.method = 'POST'; init.body = JSON.stringify(Object.assign({ user_id: CZ.uid }, JSON.parse(text))); }
    else url += '?user_id=eq.' + encodeURIComponent(CZ.uid) + '&saved_at=eq.' + CZ.base;
    try { root.fetch(url, init).then(function () {}, function () {}); } catch (e) { /* 不管：这台设备上还有备份 */ }
    /* 送没送到不知道，所以 base 和 dirty 都不动：回到这一页时 push 会对一遍（见 conflict） */
  }
  /* 真的要关页面了：告诉同镇的人我走了。这一页已经被别处接管的话不说，人还在别处玩着 */
  function leaveTown() {
    if (!CZ.uid || !token || !cfg.url || CZ.state === 'taken' || CZ.state === 'closed' || CZ.state === 'loading' || CZ.state === 'idle' || typeof root.fetch !== 'function') return;
    try {
      root.fetch(cfg.url + '/rest/v1/cz_players?uid=eq.' + encodeURIComponent(CZ.uid), { method: 'PATCH', keepalive: true, headers: { apikey: cfg.key, Authorization: 'Bearer ' + token, 'Content-Type': 'application/json', Prefer: 'return=minimal' }, body: '{"scene":""}' }).then(function () {}, function () {});
    } catch (e) { /* 不管：过一分多钟也会算不在线 */ }
  }
  /* 回到这一页：别处是不是接着玩过了？ */
  var lastCheck = 0;
  function check() {
    if (!CZ.uid || busy || CZ.state === 'taken' || CZ.state === 'closed' || CZ.state === 'loading' || CZ.state === 'idle') return;
    if (Date.now() - lastCheck < 5000) return; lastCheck = Date.now();
    if (CZ.dirty) { schedule(0); return; }       /* 有没交的：交一次，交不进去自然知道 */
    fetchRow().then(function (row) {
      if (!row || busy) return;
      var at = Number(row.saved_at) || 0;
      if (at === CZ.base) return;
      if (ours(row, at)) { CZ.base = at; writeCache(); return; }
      if (at > CZ.base) { dropCache(); set('taken'); }
    }, function () {});
  }
  CZ.close = function () { if (timer) { clearTimeout(timer); timer = null; } set('closed'); };

  if (root.addEventListener) {
    root.addEventListener('pagehide', function () { beacon(); leaveTown(); });
    root.addEventListener('online', function () { if (CZ.dirty) schedule(0); });
  }
  if (root.document && root.document.addEventListener) root.document.addEventListener('visibilitychange', function () { if (root.document.hidden) beacon(); else check(); });
  CZ._debug = { push: push, beacon: beacon, leaveTown: leaveTown, check: check, page: page, snapshot: snapshot };
})(typeof window !== 'undefined' ? window : globalThis);
