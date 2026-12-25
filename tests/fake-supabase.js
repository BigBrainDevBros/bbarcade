/* 测试用的假 supabase 库：接口和真库里我们用到的那一小部分一样，数据放在测试进程里的 window.__backend。
   只给 tests/run.mjs 用，不进网站。权限规则照 supabase/schema.sql 里的写：
   cm_saves 只有本人能读写；cm_board 谁都能读，只有本人能写自己那一行；cz_saves（《小城》，见 supabase/cozyville.sql）只有本人能读写。
   《小城》“城里只有真人”那些表（cz_players、cz_listings……）、cz_buy / cz_towns 两个函数、'cz:' 开头的频道（在场 + 位置广播）
   交给 tests/fake-cz-db.js（规矩照 supabase/cozyville-town.sql，和 tests/cozyville-town.mjs 用的是同一套）：
   测试把那个文件接在这个文件前面一起发给页面；数据在 window.__backend.cz，断网开关还是 __backend.offline。 */
(function (root) {
  'use strict';
  var B = root.__backend;
  var later = function (v, ms) { return new Promise(function (res) { setTimeout(function () { res(v); }, ms || 1); }); };
  function stamp() { B.stampN = (B.stampN || 0) + 1; return '2026-12-25T00:00:00.' + ('00000' + B.stampN).slice(-6) + '+00:00'; } /* cm_touch() 盖的时间 */
  function net() { if (B.offline) { var e = new TypeError('fetch failed'); e.name = 'AuthRetryableFetchError'; e.status = 0; throw e; } }
  function createClient(url, key, opts) {
    var skey = (opts && opts.auth && opts.auth.storageKey) || 'sb';
    var session = null, cbs = [];
    var mem = !!(opts && opts.auth && opts.auth.persistSession === false); /* 只活在内存里的登录（合并账号用） */
    if (!mem) try { session = JSON.parse(root.localStorage.getItem(skey) || 'null'); } catch (e) { session = null; }
    if (session && !B.users[session.user.email]) session = null;
    function setSession(s, ev) { session = s; if (!mem) try { if (s) root.localStorage.setItem(skey, JSON.stringify(s)); else root.localStorage.removeItem(skey); } catch (e) { /* */ } cbs.forEach(function (cb) { cb(ev, s); }); }
    function sess(u) { return { access_token: 't-' + u.id, user: { id: u.id, email: u.email, user_metadata: u.meta } }; }
    var auth = {
      onAuthStateChange: function (cb) { cbs.push(cb); setTimeout(function () { cb('INITIAL_SESSION', session); }, 2); return { data: { subscription: { unsubscribe: function () {} } } }; },
      getSession: function () { return later({ data: { session: session }, error: null }); },
      signUp: function (o) {
        return later().then(function () {
          net(); B.calls.push(['signUp', o.email]);
          var dom = o.email.split('@')[1];
          if (B.badDomains.indexOf(dom) >= 0) return { data: {}, error: { code: 'email_address_invalid', message: 'Email address is invalid', status: 400 } };
          if (B.users[o.email]) return { data: {}, error: { code: 'user_already_exists', message: 'User already registered', status: 422 } };
          if (String(o.password).length < 6) return { data: {}, error: { code: 'weak_password', message: 'weak', status: 422 } };
          var u = { id: B.newId(), email: o.email, pass: o.password, meta: (o.options && o.options.data) || {} };
          B.users[o.email] = u;
          var s = sess(u); setSession(s, 'SIGNED_IN');
          return { data: { user: s.user, session: s }, error: null };
        });
      },
      signInWithPassword: function (o) {
        return later().then(function () {
          net(); B.calls.push(['signIn', o.email]);
          var u = B.users[o.email];
          if (!u || u.pass !== o.password) return { data: {}, error: { code: 'invalid_credentials', message: 'Invalid login credentials', status: 400 } };
          if (u.banned) return { data: {}, error: { code: 'user_banned', message: 'User is banned', status: 400 } };
          var s = sess(u); setSession(s, 'SIGNED_IN');
          return { data: { user: s.user, session: s }, error: null };
        });
      },
      refreshSession: function () {
        return later().then(function () { net(); var u = session && Object.keys(B.users).map(function (k) { return B.users[k]; }).filter(function (x) { return x.id === session.user.id; })[0];
          if (!u) return { data: { session: null }, error: { message: 'no session' } };
          var s = sess(u); setSession(s, 'TOKEN_REFRESHED'); return { data: { user: s.user, session: s }, error: null }; });
      },
      signOut: function () { return later().then(function () { setSession(null, 'SIGNED_OUT'); return { error: null }; }); },
    };
    function uid() { return session ? session.user.id : null; }
    var cz = null;
    if (root.FakeCz) {
      B.cz = B.cz || root.FakeCz.createState();
      cz = root.FakeCz.client(B.cz, uid, {
        offline: function () { return !!B.offline; },
        users: function () { var m = {}; Object.keys(B.users).forEach(function (k) { m[B.users[k].id] = true; }); return m; },
      });
    }
    function isCz(table) { return !!cz && /^cz_/.test(table) && table !== 'cz_saves'; }
    function from(table) {
      if (isCz(table)) return cz.from(table);
      var t = B.tables[table], f = [], ord = null, lim = null, single = false, up = null, ins = null, upd = null;
      var q = {
        select: function () { return q; },
        eq: function (c, v) { f.push(function (r) { return r[c] === v; }); return q; },
        gt: function (c, v) { f.push(function (r) { return r[c] > v; }); return q; },
        order: function (c, o) { ord = [c, o && o.ascending === false ? -1 : 1]; return q; },
        limit: function (n) { lim = n; return q; },
        maybeSingle: function () { single = true; return q; },
        upsert: function (row) { up = row; return q; },
        insert: function (row) { ins = row; return q; },
        update: function (row) { upd = row; return q; },
        then: function (ok, bad) {
          return later().then(function () {
            net(); B.calls.push([up ? 'upsert' : 'select', table]);
            if (!t) return { data: null, error: { code: '42P01', message: 'no table' } };
            if (table === 'cm_saves') Object.keys(t).forEach(function (k) { if (!t[k].updated_at) t[k].updated_at = stamp(); }); /* 测试直接塞进来的行 */
            if (up) {
              if (!uid() || up.user_id !== uid()) return { data: null, error: { code: '42501', message: 'new row violates row-level security policy' } };
              if (table === 'cm_board' && (up.best < 0 || up.best > 99999)) return { data: null, error: { code: '23514', message: 'check' } };
              t[up.user_id] = Object.assign({}, t[up.user_id] || {}, up, { updated_at: stamp() });
              return { data: null, error: null };
            }
            /* cz_saves（《小城》）：只有本人能读、能插入、能改自己那一行；不能删 */
            if (ins) {
              if (!uid() || ins.user_id !== uid()) return { data: null, error: { code: '42501', message: 'new row violates row-level security policy' } };
              if (t[ins.user_id]) return { data: null, error: { code: '23505', message: 'duplicate key' } };
              t[ins.user_id] = JSON.parse(JSON.stringify(ins)); if (table === 'cm_saves') t[ins.user_id] = Object.assign({ profile: {}, run: null, run_at: 0 }, t[ins.user_id], { updated_at: stamp() });
              if (B.loseReply) { B.loseReply = false; return { data: null, error: { message: 'TypeError: fetch failed' } }; }
              return { data: [JSON.parse(JSON.stringify(t[ins.user_id]))], error: null };
            }
            if (upd) {
              var hit = Object.keys(t).map(function (k) { return t[k]; }).filter(function (r) { return r.user_id === uid(); });
              f.forEach(function (fn) { hit = hit.filter(fn); });
              hit.forEach(function (r) { Object.assign(r, JSON.parse(JSON.stringify(upd))); if (table === 'cm_saves') r.updated_at = stamp(); });
              if (B.loseReply && hit.length) { B.loseReply = false; return { data: null, error: { message: 'TypeError: fetch failed' } }; }
              return { data: JSON.parse(JSON.stringify(hit)), error: null };
            }
            if (table === 'cz_saves') { var own = t[uid()]; return { data: single ? (own ? JSON.parse(JSON.stringify(own)) : null) : (own ? [JSON.parse(JSON.stringify(own))] : []), error: null }; }
            if (table === 'cm_saves' && !uid()) return { data: null, error: { code: '42501', message: 'permission denied for table cm_saves' } };
            var rows = Object.keys(t).map(function (k) { return t[k]; });
            if (table === 'cm_saves') rows = rows.filter(function (r) { return r.user_id === uid(); });
            f.forEach(function (fn) { rows = rows.filter(fn); });
            if (ord) rows.sort(function (a, b) { return (a[ord[0]] - b[ord[0]]) * ord[1]; });
            if (lim != null) rows = rows.slice(0, lim);
            return { data: single ? (rows[0] ? JSON.parse(JSON.stringify(rows[0])) : null) : JSON.parse(JSON.stringify(rows)), error: null };
          }).then(ok, bad);
        },
      };
      return q;
    }
    /* 改用户名：规矩照 supabase/bb-rename.sql（那一份在真的 Postgres 上另外测过，见 tests/bb-rename.sql） */
    function rename(name) {
      return later().then(function () {
        try { net(); } catch (e) { return { data: null, error: { message: e.message }, status: 0 }; }
        var all = Object.keys(B.users).map(function (k) { return B.users[k]; }), me = all.filter(function (x) { return x.id === uid(); })[0], log = (B.renames = B.renames || []);
        var no = function (code, next) { return { data: { ok: false, code: code, next: next }, error: null, status: 200 }; }, key = function (s) { return String(s).toLowerCase().replace(/[\s.·-]+/g, ''); }, low = key(name);
        if (!me) return no('auth');
        if (low === 'dev' || /badword/.test(low.replace(/[^a-z]/g, ''))) return no('name');
        if (log.filter(function (r) { return r.uid === me.id; }).length >= 3) return no('often', '2027-01-20T00:00:00Z');
        if (all.some(function (x) { return x !== me && key(x.meta.username) === low; }) || log.some(function (r) { return r.uid !== me.id && key(r.old) === low; })) return no('taken');
        var old = me.meta.username; delete B.users[me.email];
        me.email = root.BB.auth._local(name) + '@' + me.email.split('@')[1]; me.meta = Object.assign({}, me.meta, { username: name, was: old }); B.users[me.email] = me;
        log.push({ uid: me.id, old: old, name: name });
        return { data: { ok: true, name: name, old: old }, error: null, status: 200 };
      });
    }
    /* 合并账号：只有流程（谁能开条子、条子用一次、正玩着先不并、退回），两边各有什么由测试写在 B.cards[账号编号]。
       真的怎么并在 supabase/bb-merge.sql，在真的 Postgres 上另外测过，见 tests/bb-merge.sql */
    function merging(name, args) {
      return later().then(function () {
        try { net(); } catch (e) { return { data: null, error: { message: e.message }, status: 0 }; }
        B.calls.push([name, uid(), JSON.parse(JSON.stringify(args || {}))]);
        var T = (B.tickets = B.tickets || {}), L = (B.merges = B.merges || []), me = uid(), out = function (d) { return { data: JSON.parse(JSON.stringify(d)), error: null, status: 200 }; }, no = function (c, busy) { return out({ ok: false, code: c, busy: busy }); };
        var user = function (id) { return Object.keys(B.users).map(function (k) { return B.users[k]; }).filter(function (x) { return x.id === id; })[0]; };
        var cardOf = function (id) { return Object.assign({ name: user(id).meta.username, since: '2026-12-01T00:00:00Z', fo: null, cm: null, cz: null }, (B.cards || {})[id]); };
        if (!me) return no('auth');
        if (name === 'bb_merge_offer') { var t = 'tk' + (++B.tn || (B.tn = 1)); T[t] = me; return out({ ok: true, ticket: t }); }
        if (name === 'bb_merge_list') return out(L.filter(function (m) { return m.keep === me && !m.undone; }).map(function (m) { return { id: m.id, name: m.name, at: m.at }; }));
        if (name === 'bb_merge_back') {
          var m = L.filter(function (x) { return x.id === args.p_id && x.keep === me && !x.undone; })[0]; if (!m) return no('none'); if (B.playing) return no('busy', ['zhapiville']);
          m.undone = true; user(m.gone).banned = false; B.cards = Object.assign({}, B.cards, m.before); return out({ ok: true, name: m.name, mine: cardOf(me), theirs: cardOf(m.gone) });
        }
        var them = T[args.p_ticket]; if (!them) return no('used'); if (them === me) return no('self');
        if (name === 'bb_merge_look') return out({ ok: true, mine: cardOf(me), theirs: cardOf(them), busy: B.playing ? ['zhapiville'] : [] });
        if (B.playing) return no('busy', ['zhapiville']);
        delete T[args.p_ticket]; var bf = {}, sum = {}, x = cardOf(me), y = cardOf(them); bf[me] = x; bf[them] = y;
        ['fo', 'cm', 'cz'].forEach(function (g) { sum[g] = x[g] && y[g] ? Object.keys(x[g]).reduce(function (o, k) { o[k] = typeof x[g][k] === 'number' ? (k === 'best' || k === 'rp' ? Math.max(x[g][k], y[g][k]) : x[g][k] + y[g][k]) : x[g][k]; return o; }, {}) : x[g] || y[g]; });
        L.push({ id: L.length + 1, keep: me, gone: them, name: y.name, at: '2026-12-25T00:00:00Z', before: bf, choices: args.p_choices }); user(them).banned = true;
        B.cards = Object.assign({}, B.cards); B.cards[me] = sum; return out({ ok: true, id: L.length, mine: cardOf(me), gone: y.name });
      });
    }
    function rpc(name, args) { if (/^bb_merge/.test(name) && !B.noMerge) return merging(name, args); if (name === 'bb_rename' && !B.noRename) return rename(args.p_name); return cz ? cz.rpc(name, args) : later({ data: null, error: { code: 'PGRST202', message: 'no function' }, status: 404 }); }
    function channel(name, o) {
      if (cz && /^cz:/.test(name)) return cz.channel(name, o);
      var key = (o && o.config && o.config.presence && o.config.presence.key) || 'k' + Math.random();
      var room = (B.rooms[name] = B.rooms[name] || { state: {}, chans: [] });
      var ch = { _sync: null, _name: name, _key: key,
        on: function (type, f, cb) { if (type === 'presence' && f.event === 'sync') ch._sync = cb; return ch; },
        subscribe: function (cb) { setTimeout(function () { if (B.offline) return cb('CHANNEL_ERROR'); room.chans.push(ch); cb('SUBSCRIBED'); }, 2); return ch; },
        track: function (obj) { return later().then(function () { room.state[key] = [Object.assign({ presence_ref: 'r' }, JSON.parse(JSON.stringify(obj)))]; room.chans.forEach(function (c) { if (c._sync) c._sync(); }); return 'ok'; }); },
        presenceState: function () { return JSON.parse(JSON.stringify(room.state)); },
      };
      return ch;
    }
    function removeChannel(ch) { if (cz && ch && ch._cz) return cz.removeChannel(ch); var room = B.rooms[ch._name]; if (room) { delete room.state[ch._key]; room.chans = room.chans.filter(function (c) { return c !== ch; }); room.chans.forEach(function (c) { if (c._sync) c._sync(); }); } return later('ok'); }
    return { auth: auth, from: from, rpc: rpc, channel: channel, removeChannel: removeChannel };
  }
  root.supabase = { createClient: createClient };
})(window);
