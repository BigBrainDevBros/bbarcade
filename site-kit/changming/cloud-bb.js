/* 《长明》在 bbarcade 上用的“云”：把 Supabase 包成和 Claude 页面服务同一个小接口，
   这样 net.js 里账号、存档、榜、对台戏的逻辑几乎不用改。
   要先加载 vendor/supabase.js、bb-config.js、bb-auth.js。

   BB.cloud.use('user') → { id(), can() }，没登录时是 null
   BB.cloud.use('db')   → doc(path).get() / .set(data)，collection('board').limit(n).get()
   BB.cloud.use('room') → join(name) → { presence(obj), peers(), onPeers(cb, errcb), leave() }

   数据放在 Supabase 的两张表里（见 supabase/schema.sql）：
     cm_saves  每个账号一行：戏牌 profile、进行中的一局 run。只有本人读得到、写得了。
     cm_board  英雄榜：每个账号一行。谁都能读，只有本人能写自己那一行。
   存档不盲写：每次写都带着“我上次看到的是哪一版”（updated_at）。别的设备抢先写过，就先把那边的取回来：
     戏牌   各自多出来的局数、胜场都算上，最高分取高的（BB.cloud.merge）
     没演完的一局   交给 net-bb.js 的 BB.cloud.onRun 定：写上去，还是停下来让玩家挑一局
   上次和云端一致时是什么样，记在 cm.base 里（{ uid, stamp, profile, runAt, run }），断网、关页以后还认得出哪些是这台新添的。
   对台戏只用实时通道的“在场状态”，不存任何东西；要登录才能进房，没登录的人在房里也不显示。 */
(function (root) {
  'use strict';
  var BB = (root.BB = root.BB || {});
  var A = BB.auth;
  if (!A || !A.client) return; /* 没有后台：不提供 BB.cloud，游戏照常只存本机 */
  var sb = A.client;

  function must(r) { if (r && r.error) { var e = new Error(r.error.message || 'db'); e.code = r.error.code; throw e; } return r ? r.data : null; }
  function uidNow() { return A.user ? A.user.id : null; }
  function own(uid) { if (!uid || uid !== uidNow()) { var e = new Error('not signed in as this user'); e.code = 'auth'; throw e; } }
  var int = function (x, lo, hi) { x = Math.round(Number(x)); return isFinite(x) ? Math.max(lo, Math.min(hi, x)) : lo; };

  /* ---------- 存档：带着版本写 ---------- */
  var FIELDS = 'profile,run,run_at,updated_at';
  var seen = null, foreign = false; /* foreign：云端那一局是别的设备的，还没定下来跟谁 */
  function newer(a, b) { if (!a || !b) return a || b || null; return String(a.day) + ('000000' + a.score).slice(-6) >= String(b.day) + ('000000' + b.score).slice(-6) ? a : b; }
  /* 三方合并：base 上次一致时的，mine 这台的，theirs 云端的 */
  function merge(base, mine, theirs) {
    if (!theirs || !Object.keys(theirs).length) return Object.assign({}, mine);
    if (!mine) return Object.assign({}, theirs);
    if (theirs.undo && theirs.undo !== (base || {}).undo && theirs.undo !== mine.undo) return Object.assign({}, theirs); /* 合并账号退回过（supabase/bb-merge.sql）：云端这份说了算，别拿本机合并后的往上加 */
    var b = base || {}, m = Object.assign({}, theirs, mine), later = (Number(mine.at) || 0) >= (Number(theirs.at) || 0);
    var add = function (k, was) { var x = int(mine[k], 0, 1e6), y = int(theirs[k], 0, 1e6); return base ? Math.max(x, y + Math.max(0, x - int(was[k], 0, 1e6))) : Math.max(x, y); };
    m.runs = add('runs', b); m.wins = add('wins', b);
    var top = int(theirs.best, 0, 99999) > int(mine.best, 0, 99999) ? theirs : mine;
    m.best = top.best; m.bestFloor = top.bestFloor; m.bestWon = top.bestWon;
    ['asc', 'bestAsc'].forEach(function (k) { if (mine[k] != null || theirs[k] != null) m[k] = Math.max(mine[k] == null ? -1 : mine[k], theirs[k] == null ? -1 : theirs[k]); });
    m.daily = newer(mine.daily, theirs.daily);
    [['name', ''], ['sigil', '影']].forEach(function (d) { var k = d[0], x = mine[k] || d[1], y = theirs[k] || d[1]; m[k] = base ? (x !== (b[k] || d[1]) ? x : y) : later && mine[k] ? x : theirs[k] ? y : x; });
    m.at = Math.max(Number(mine.at) || 0, Number(theirs.at) || 0);
    return m;
  }
  /* 一局的指纹：不算时间，只看演到了哪儿 */
  function mark(json) {
    var r; try { r = JSON.parse(json); } catch (e) { return null; } if (!r || typeof r !== 'object') return null;
    var id = [r.v, r.mode, r.seed].join('|'); r = Object.assign({}, r); delete r.savedAt; delete r.ms;
    var s = JSON.stringify(r), h = 2166136261; for (var i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
    return { id: id, sig: s.length + '.' + (h >>> 0) };
  }
  function note(uid, row) {
    seen = { uid: uid, stamp: row ? row.updated_at : null, profile: row && row.profile && Object.keys(row.profile).length ? row.profile : {}, runAt: row ? Number(row.run_at) || 0 : 0, run: row && row.run ? mark(row.run) : null };
    remember();
  }
  function remember() { var s = root.CM && root.CM.store; if (s) s.set('base', seen); }
  /* 两局还没定下来跟谁：基准留在岔开之前，关了页面再来也还会问 */
  function hold(was, row) { if (!seen) return; if (row) foreign = { run: row.run || '', at: Number(row.run_at) || 0, was: was || { run: null } }; seen.runAt = was ? was.runAt : -1; seen.run = was ? was.run : null; remember(); }
  function fetchRow(uid) { return sb.from('cm_saves').select(FIELDS).eq('user_id', uid).maybeSingle().then(must); }
  /* 一次一笔，排着队写 */
  var line = Promise.resolve();
  function write(uid, patch) { var p = line.then(function () { own(uid); return push(uid, patch, 0); }); line = p.catch(function () {}); return p; }
  function push(uid, patch, tries) {
    if (tries > 5) return Promise.reject(new Error('busy'));
    if (!seen || seen.uid !== uid) return fetchRow(uid).then(function (row) { note(uid, row); return push(uid, patch, tries + 1); });
    if (foreign && 'run' in patch) return settle(uid, patch, tries, { run: foreign.run, run_at: foreign.at });
    var full = Object.assign({ user_id: uid }, patch), was = seen;
    /* 先记下要发什么：发出去却没等到回信（断网、关页面），下次认得出云端那份就是自己写的 */
    was.sent = (was.sent || []).concat({ profile: patch.profile || null, runAt: 'run' in patch ? patch.run_at : -1 }).slice(-4); remember();
    var q = was.stamp == null ? sb.from('cm_saves').insert(full).select('updated_at') : sb.from('cm_saves').update(patch).eq('user_id', uid).eq('updated_at', was.stamp).select('updated_at');
    return Promise.resolve(q).then(function (r) {
      if (r && r.error && r.error.code !== '23505') must(r);
      if (r && !r.error && r.data && r.data.length) {
        note(uid, { updated_at: r.data[0].updated_at, profile: 'profile' in patch ? patch.profile : was.profile, run_at: 'run' in patch ? patch.run_at : was.runAt });
        seen.run = 'run' in patch ? (patch.run ? mark(patch.run) : null) : was.run;
        remember(); return;
      }
      /* 没写进去：别的设备抢先写过（或者上一次其实写进去了，只是回信丢了） */
      return fetchRow(uid).then(function (row) {
        var next = Object.assign({}, patch), base = was.profile;
        if (row && 'profile' in patch) {
          if (landed(was, row)) base = row.profile;
          next.profile = merge(base, patch.profile, row.profile);
        }
        var moved = row && Number(row.run_at) !== was.runAt && !landed(was, row, true);
        note(uid, row); if (moved) hold(was);
        if (next.profile && BB.cloud.onProfile && !same(next.profile, patch.profile)) BB.cloud.onProfile(patch.profile, next.profile);
        if (moved && 'run' in patch) return settle(uid, next, tries, row, was);
        if (moved) foreign = { run: row.run || '', at: Number(row.run_at) || 0, was: foreign ? foreign.was : was };
        return push(uid, next, tries + 1);
      });
    });
  }
  /* 云端这份是不是我自己发出去、没等到回信的那一笔 */
  function landed(was, row, run) { return !!was && (was.sent || []).some(function (s) { return run ? s.runAt === Number(row.run_at) && s.runAt > 0 : same(s.profile, row.profile); }); }
  function same(a, b) { if (!a || !b) return false; return Object.keys(Object.assign({}, a, b)).every(function (k) { return JSON.stringify(a[k] && k === 'daily' ? [a[k].day, a[k].score] : a[k]) === JSON.stringify(b[k] && k === 'daily' ? [b[k].day, b[k].score] : b[k]); }); }
  function settle(uid, patch, tries, row, was) {
    var how = BB.cloud.onRun ? BB.cloud.onRun(patch.run, row.run || '', (was || foreign.was).run) : 'write';
    if (how === 'write') { foreign = false; return push(uid, patch, tries + 1); }
    foreign = { run: row.run || '', at: Number(row.run_at) || 0, was: was || foreign.was };
    var rest = Object.assign({}, patch); delete rest.run; delete rest.run_at;
    return Object.keys(rest).length ? push(uid, rest, tries + 1) : undefined;
  }

  /* 戏牌和进行中的一局在同一行里：两次读取合成一次请求 */
  var rowReq = null, rowNow = null;
  function saveRow(uid) {
    if (rowReq && rowReq.uid === uid && Date.now() - rowReq.t < 1500) return rowReq.p;
    var p = line.then(function () { return fetchRow(uid); }).then(function (row) { note(uid, row); foreign = false; rowNow = row; return row; });
    rowReq = { uid: uid, t: Date.now(), p: p };
    p.catch(function () { if (rowReq && rowReq.p === p) rowReq = null; });
    return p;
  }
  function snap(exists, data) { return { exists: exists, data: function () { return data; }, metadata: { fromCache: false } }; }

  function boardRow(uid, d) {
    d = d || {};
    var dd = d.daily && /^\d{8}$/.test(String(d.daily.day)) ? d.daily : null;
    return {
      user_id: uid,
      name: String(d.name == null ? '' : d.name).slice(0, 24),
      sigil: String(d.sigil == null ? '影' : d.sigil).slice(0, 2),
      best: int(d.best, 0, 99999), best_floor: int(d.bestFloor, 0, 99), best_won: !!d.bestWon,
      wins: int(d.wins, 0, 1e6), runs: int(d.runs, 0, 1e6),
      daily_day: dd ? String(dd.day) : null,
      daily_score: dd ? int(dd.score, 0, 99999) : 0, daily_floor: dd ? int(dd.floor, 0, 99) : 0, daily_won: !!(dd && dd.won),
    };
  }
  function boardDoc(r) {
    return { id: r.user_id, data: function () {
      return { name: r.name, sigil: r.sigil, best: r.best, bestFloor: r.best_floor, bestWon: r.best_won ? 1 : 0, wins: r.wins, runs: r.runs,
        daily: r.daily_day ? { day: r.daily_day, score: r.daily_score, floor: r.daily_floor, won: r.daily_won ? 1 : 0 } : null };
    } };
  }
  function today() { var d = new Date(); return '' + d.getFullYear() + String(d.getMonth() + 1).padStart(2, '0') + String(d.getDate()).padStart(2, '0'); }

  var db = {
    doc: function (path) {
      var m = /^data\/users\/([^/]+)\/(profile|run)$/.exec(path), b = /^board\/([^/]+)$/.exec(path);
      if (m) {
        var uid = m[1], what = m[2];
        return {
          get: function () {
            return Promise.resolve().then(function () { own(uid); return saveRow(uid); }).then(function (row) {
              if (what === 'profile') { var has = !!(row && row.profile && Object.keys(row.profile).length); return snap(has, has ? row.profile : undefined); }
              var hasRun = !!(row && typeof row.run === 'string');
              return snap(hasRun, hasRun ? { json: row.run, at: Number(row.run_at) || 0 } : undefined);
            });
          },
          set: function (d) {
            return Promise.resolve().then(function () {
              own(uid); rowReq = null;
              var row = what === 'profile' ? { user_id: uid, profile: d || {} } : { user_id: uid, run: d && typeof d.json === 'string' ? d.json : '', run_at: int(d && d.at, 0, 9e15) };
              delete row.user_id; return write(uid, row);
            });
          },
        };
      }
      if (b) {
        return {
          get: function () { return sb.from('cm_board').select('*').eq('user_id', b[1]).maybeSingle().then(must).then(function (r) { return snap(!!r, r ? boardDoc(r).data() : undefined); }); },
          set: function (d) { return Promise.resolve().then(function () { own(b[1]); return sb.from('cm_board').upsert(boardRow(b[1], d), { onConflict: 'user_id' }).then(must); }); },
        };
      }
      var bad = function () { return Promise.reject(new Error('unknown path: ' + path)); };
      return { get: bad, set: bad };
    },
    collection: function (name) {
      var n = 200;
      var q = {
        limit: function (k) { n = int(k, 1, 400); return q; },
        get: function () {
          if (name !== 'board') return Promise.reject(new Error('unknown collection: ' + name));
          var half = Math.max(1, Math.floor(n / 2));
          /* 总榜前一半名额 + 今天的每日一折前一半名额，合起来去重 */
          return Promise.all([
            sb.from('cm_board').select('*').gt('best', 0).order('best', { ascending: false }).limit(half).then(must),
            sb.from('cm_board').select('*').eq('daily_day', today()).order('daily_score', { ascending: false }).limit(half).then(must),
          ]).then(function (rs) {
            var seen = {}, docs = [];
            rs.forEach(function (list) { (list || []).forEach(function (r) { if (!seen[r.user_id]) { seen[r.user_id] = 1; docs.push(boardDoc(r)); } }); });
            return { docs: docs };
          });
        },
      };
      return q;
    },
  };

  /* ---------- 对台戏的房间：Supabase 实时通道的在场状态 ---------- */
  var tabId = 't' + Date.now().toString(36) + Math.random().toString(36).slice(2, 10);
  var room = {
    join: function (name) {
      name = String(name).toLowerCase().replace(/[^a-z0-9-]/g, '').slice(0, 24);
      if (!uidNow()) { var e = new Error('not signed in'); e.code = 'auth'; return Promise.reject(e); }
      return new Promise(function (resolve, reject) {
        var ch = sb.channel('cm-' + name, { config: { presence: { key: tabId } } });
        var cbs = [], joined = false, gone = false, downTimer = null, last = null;
        function list() {
          var st = ch.presenceState ? ch.presenceState() : {}, me = uidNow(), out = [];
          Object.keys(st).forEach(function (key) {
            var metas = st[key] || [], m = metas[metas.length - 1]; if (!m || !m.u) return; /* 没登录的旧页面不算数 */
            out.push({ peer: key, sameTab: key === tabId, isMe: key === tabId || (!!me && m.u === me), kind: 'human', presence: m.p || {} });
          });
          return out;
        }
        function sync() { cbs.slice().forEach(function (c) { try { c.ok({ peers: list() }); } catch (e) { if (root.console) root.console.error(e); } }); }
        function down(code) { cbs.slice().forEach(function (c) { if (c.err) { try { c.err({ code: code }); } catch (e) { /* 不管 */ } } }); }
        var r = {
          presence: function (obj) { last = obj; if (gone) return Promise.reject(new Error('left')); return Promise.resolve(ch.track({ u: uidNow(), p: obj })).then(function (res) { if (res && res !== 'ok') throw new Error(String(res)); }); },
          peers: list,
          onPeers: function (ok, err) { var c = { ok: ok, err: err }; cbs.push(c); return function () { var i = cbs.indexOf(c); if (i >= 0) cbs.splice(i, 1); }; },
          leave: function () { gone = true; if (downTimer) clearTimeout(downTimer); cbs.length = 0; return Promise.resolve(sb.removeChannel(ch)).then(function () {}); },
        };
        ch.on('presence', { event: 'sync' }, sync);
        ch.subscribe(function (status) {
          if (gone) return;
          if (status === 'SUBSCRIBED') {
            if (downTimer) { clearTimeout(downTimer); downTimer = null; }
            if (!joined) { joined = true; resolve(r); }
            else if (last) r.presence(last).catch(function () {}); /* 断线重连后把自己的状态补报一次 */
            return;
          }
          if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT' || status === 'CLOSED') {
            if (!joined) { gone = true; try { sb.removeChannel(ch); } catch (e) { /* 不管 */ } reject(new Error(status)); return; }
            /* 已经在房里：库会自己重连，20 秒还连不回来才算断 */
            if (!downTimer) downTimer = setTimeout(function () { downTimer = null; if (!gone) down('disconnected'); }, 20000);
          }
        });
      });
    },
  };

  var user = { id: function () { return Promise.resolve(uidNow()); }, can: function () { return Promise.resolve(!!uidNow()); } };

  BB.cloud = {
    kind: 'bb', landed: landed, merge: merge, mark: mark,
    onProfile: null, onRun: null, /* net-bb.js 接 */
    row: function () { return rowNow; }, hold: hold,
    mine: function () { foreign = false; }, /* 玩家定了：用这台的，下一笔照写 */
    use: function (name) {
      return A.ready.then(function () {
        if (name === 'user') return uidNow() ? user : null;
        if (name === 'db') return db;
        if (name === 'room') return uidNow() ? room : null;
        return null;
      });
    },
  };
})(typeof window !== 'undefined' ? window : globalThis);
