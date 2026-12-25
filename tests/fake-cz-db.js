/* 测试用的假数据库：《小城》“城里只有真人”那一面（cz_ 开头的表、cz_buy / cz_towns、带操作号的 cz_list2 … cz_ack、Realtime 频道）。
   规矩照 supabase/cozyville-town.sql 和 cozyville-ops.sql 一条条写：列、默认值、类型、检查、唯一、外键、哪些列能写（grant）、
   触发器（seen_at、at 由数据库盖）、行级策略（只能写自己的、只能写自己那座城的、天数窗口、半分钟一张、最多十单……）。
   出错的样子也照真的来：23505 带约束名、42501、23514、23503、23502、22P02、PGRST116……

   数据是一个普通对象（createState() 给的），可以被好几个“登录好的客户端”共用（client(state, getUid)），
   所以 Node 里的测试（tests/cozyville-town.mjs）和假浏览器里的假 supabase（tests/fake-supabase.js）用的是同一套。
   只在测试里用，不进网站。

   能调的开关（都放在 state 上）：
     offline    true：每个请求都回“fetch failed”那样的错；'throw'：直接抛；'hang'：永远不回
     realtime   'ok' | 'never'（订阅永远没有回音）| 'error'（订阅回 CHANNEL_ERROR）
     skew       数据库的钟比本机快多少毫秒
     onCall     (info) => 'offline' | 'throw' | 'hang' | 'lost'（写进去了但回信丢了）| undefined：只让某一次请求出事
     defer      (fn) => 什么时候回信（默认 setTimeout 1 毫秒）
     strict     true：Realtime 学真的 supabase-js 和服务器那些别扭的地方（默认没有，老测试照旧）：
                同一个客户端同一个名字的频道没退干净就再要，拿到的还是旧的那条，再 subscribe 也没有回音；
                退频道要等一个来回才算数，然后回 CLOSED；一条频道 track + untrack 只给 5 次、每 6 秒补 1 次，多了就把频道关掉（kicks 记一笔）
     lag        毫秒：presence 的变化晚这么久才传到别人那儿（服务器不同机器之间要攒 1.5 秒），广播不晚
     meter      给一个空对象就开始数：msgs 按收费的算法一共多少条（广播 = 1 + 收到的人数；presence 按 1 + 通知到的人数估），
                bcast / pres 分开数，joins 进频道几次，sec { 第几秒 → 条数 }，psec 只数 presence 的
     maxSlot    门牌放到多大（默认 9 = 库里还没跑 zhapiville-bigtown.sql，也没有 cz_max_slot 这个函数；跑了就是 409）
     calls      每个请求记一笔：{ kind, table, op, uid, cols }
     inflight   还没回信的请求数（测试用它等“都回来了”） */
(function (root, factory) {
  var api = factory();
  if (typeof module === 'object' && module && module.exports) module.exports = api;
  else root.FakeCz = api;
})(typeof window !== 'undefined' ? window : this, function () {
  'use strict';

  const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
  const TOWN = /^T[1-9][0-9]{0,3}$/;
  const DAY0 = 1704052800000;                       // 2024-01-01 04:00 UTC+8
  const clone = (v) => (v === undefined ? undefined : JSON.parse(JSON.stringify(v)));
  const has = (o, k) => Object.prototype.hasOwnProperty.call(o, k);
  const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
  const len = (s) => Array.from(String(s)).length;  // char_length
  const iso = (ms) => new Date(ms).toISOString().replace('Z', '+00:00');
  /* jsonb::text 的样子（键按长短再按字节排，冒号逗号后面带空格），octet_length 按 UTF-8 算 */
  function pgText(v) {
    if (v === null) return 'null';
    if (Array.isArray(v)) return '[' + v.map(pgText).join(', ') + ']';
    if (typeof v === 'object') return '{' + Object.keys(v).sort((a, b) => a.length - b.length || (a < b ? -1 : a > b ? 1 : 0)).map((k) => JSON.stringify(k) + ': ' + pgText(v[k])).join(', ') + '}';
    return JSON.stringify(v);
  }
  function bytes(v) { let n = 0; for (const ch of pgText(v)) { const c = ch.codePointAt(0); n += c < 0x80 ? 1 : c < 0x800 ? 2 : c < 0x10000 ? 3 : 4; } return n; }
  const between = (v, lo, hi) => v >= lo && v <= hi;

  function pg(code, message, details) { const e = new Error(message); e.pg = { code, message, details: details || null, hint: null }; return e; }
  const denied = (t) => pg('42501', 'permission denied for table ' + t);
  const rls = (t) => pg('42501', 'new row violates row-level security policy for table "' + t + '"');

  /* ------------------------------------------------------------------ 表（照 cozyville-town.sql） */
  const LOOK_OK = (r) => isObj(r.look) && bytes(r.look) <= 300;
  /* 名字以玩家档案为准（cz_real_name 触发器） */
  const realName = (uidCol, nameCol) => (r, c) => { const p = c.rows('cz_players').find((x) => x.uid === r[uidCol]); if (p) r[nameCol] = p.name; };
  /* 名字屏蔽词（zhapiville-names.sql）：真的词表不放在这里，用 badword 当替身。S.noNames：库里还没跑那份脚本 */
  const nameOk = (t) => !/badword/i.test(String(t || '').replace(/[\s._-]/g, ''));
  const nameCheck = (r, old, c) => {
    if (c.noNames || (old && old.name === r.name)) return;
    if (!nameOk(r.name)) { r.name = '新邻居'; r.must_rename = true; } else if (r.name !== '新邻居') r.must_rename = false;
  };
  /* 留言、告示的屏蔽词（zhapiville-words2.sql）：同一个替身。挡下来只报 bad_words */
  const textCheck = (r, c) => { if (!c.noNames && !nameOk(r.text)) throw pg('P0001', 'bad_words'); };
  /* 做完新手教学才占门牌（zhapiville-eve-tutor.sql）。S.keySaves：uid → 云存档（{ 'town.save.v1': '…' }）；没给 = 库里还没跑那份脚本 */
  const keyOk = (save) => {
    const raw = save && save['town.save.v1']; if (raw == null) return false;
    try {
      const st = JSON.parse(raw); if (!isObj(st)) return true;
      const l = st.lodge, s = st.stats || {}, pet = st.pet || {}, n = (v) => Number(v) || 0;
      if (!isObj(l)) return n(st.xp) > 0 || (st.crafts || []).length > 0 || Object.values(s).some((v) => v > 0);
      const did = l.did || [];
      return n(s.harvested) > 0 && n(s.sold) > 0 && (n(pet.egg && pet.egg.warm) > 0 || (pet.patDay == null ? -1 : pet.patDay) >= 0 || (pet.own || []).length > 0)
        && ((did.includes('plant') && did.includes('water')) || ((st.trial || {}).done || []).includes('farm') || n(s.harvested) > 10);
    } catch (e) { return true; }
  };
  const keyCheck = (r, c) => { if (c.keySaves && !keyOk(c.keySaves(r.uid))) throw pg('P0001', 'no_key'); };
  const SCHEMA = {
    cz_players: {
      cols: { uid: 'uuid', name: 'text', look: 'jsonb', town: 'text', slot: 'int2', plot: 'jsonb', home: 'jsonb', week: 'int4', score: 'int4', last_week: 'int4', last_score: 'int4', invited_by: 'uuid', scene: 'text', x: 'int4', y: 'int4', dir: 'text', seen_at: 'tstz', created_at: 'tstz', must_rename: 'bool' },
      nullable: ['invited_by'],
      defaults: (now) => ({ name: '新来的', look: {}, plot: { cells: {} }, home: [], week: 0, score: 0, last_week: 0, last_score: 0, invited_by: null, scene: '', x: 0, y: 0, dir: 'down', seen_at: iso(now), created_at: iso(now), must_rename: false }),
      uniques: [['cz_players_pkey', ['uid']], ['cz_players_spot', ['town', 'slot']]],
      checks: [
        ['cz_players_name_len', (r) => between(len(r.name), 1, 24)],
        ['cz_players_look', LOOK_OK],
        ['cz_players_town', (r) => TOWN.test(r.town)],
        ['cz_players_slot', (r, S) => between(r.slot, 0, S.maxSlot || 9)],
        ['cz_players_plot', (r) => isObj(r.plot) && bytes(r.plot) <= 20000],
        ['cz_players_home', (r) => Array.isArray(r.home) && bytes(r.home) <= 8000],
        ['cz_players_scores', (r) => between(r.week, 0, 1e7) && between(r.last_week, 0, 1e7) && between(r.score, 0, 1e9) && between(r.last_score, 0, 1e9)],
        ['cz_players_inviter', (r) => r.invited_by === null || r.invited_by !== r.uid],
        ['cz_players_where', (r) => len(r.scene) <= 60 && len(r.dir) <= 8 && between(r.x, -100000, 100000) && between(r.y, -100000, 100000)],
      ],
      fks: [['uid', 'auth.users']],
      grants: { select: true, insert: ['uid', 'name', 'look', 'town', 'slot', 'plot', 'home', 'week', 'score', 'last_week', 'last_score', 'invited_by', 'scene', 'x', 'y', 'dir'], update: ['name', 'look', 'town', 'slot', 'plot', 'home', 'week', 'score', 'last_week', 'last_score', 'scene', 'x', 'y', 'dir'] },
      before: { insert: (r, c) => { r.seen_at = iso(c.now); nameCheck(r, null, c); keyCheck(r, c); }, update: (r, c, old) => { r.seen_at = iso(c.now); nameCheck(r, old, c); } },
      policy: { select: () => true, insert: (r, c) => r.uid === c.me, updUsing: (r, c) => r.uid === c.me, updCheck: (r, c) => r.uid === c.me },
    },
    cz_helps: {
      cols: { id: 'int8', to_uid: 'uuid', from_uid: 'uuid', by_name: 'text', x: 'int2', y: 'int2', at: 'int8' }, identity: 'id',
      defaults: () => ({ by_name: '邻居', at: 0 }),
      uniques: [['cz_helps_pkey', ['id']], ['cz_helps_once', ['to_uid', 'from_uid', 'x', 'y']]],
      checks: [['cz_helps_cell', (r) => between(r.x, 0, 7) && between(r.y, 0, 5)], ['cz_helps_name', (r) => between(len(r.by_name), 1, 24)]],
      fks: [['to_uid', 'cz_players'], ['from_uid', 'cz_players']],
      grants: { select: true, delete: true, insert: ['to_uid', 'from_uid', 'by_name', 'x', 'y'] },
      before: { insert: (r, c) => { r.at = c.now; realName('from_uid', 'by_name')(r, c); } },
      policy: { select: () => true, insert: (r, c) => r.from_uid === c.me && r.to_uid !== r.from_uid, del: (r, c) => r.to_uid === c.me },
    },
    cz_signs: {
      cols: { id: 'int8', to_uid: 'uuid', from_uid: 'uuid', name: 'text', text: 'text', at: 'int8', day: 'int4' }, identity: 'id',
      defaults: () => ({ at: 0 }),
      uniques: [['cz_signs_pkey', ['id']], ['cz_signs_once', ['to_uid', 'from_uid', 'day']]],
      checks: [['cz_signs_len', (r) => between(len(r.name), 1, 24) && between(len(r.text), 1, 40)]],
      fks: [['to_uid', 'cz_players'], ['from_uid', 'cz_players']],
      grants: { select: true, delete: true, insert: ['to_uid', 'from_uid', 'name', 'text', 'day'] },
      before: { insert: (r, c) => { r.at = c.now; realName('from_uid', 'name')(r, c); textCheck(r, c); } },
      policy: { select: () => true, insert: (r, c) => r.from_uid === c.me && r.to_uid !== r.from_uid && between(r.day, c.day - 1, c.day + 1), del: (r, c) => r.to_uid === c.me || r.from_uid === c.me },
    },
    cz_notes: {
      cols: { id: 'int8', uid: 'uuid', town: 'text', name: 'text', look: 'jsonb', text: 'text', at: 'int8' }, identity: 'id',
      defaults: () => ({ look: {}, at: 0 }),
      uniques: [['cz_notes_pkey', ['id']]],
      checks: [['cz_notes_len', (r) => between(len(r.name), 1, 24) && between(len(r.text), 1, 60)], ['cz_notes_look', LOOK_OK], ['cz_notes_town', (r) => TOWN.test(r.town)]],
      fks: [['uid', 'cz_players']],
      grants: { select: true, delete: true, insert: ['uid', 'town', 'name', 'look', 'text'] },
      before: { insert: (r, c) => { r.at = c.now; realName('uid', 'name')(r, c); textCheck(r, c); } },
      policy: { select: () => true, insert: (r, c) => r.uid === c.me && r.town === c.myTown() && !c.rows('cz_notes').some((n) => n.uid === c.me && n.at > c.now - 30000), del: (r, c) => r.uid === c.me },
    },
    cz_listings: {
      cols: { id: 'int8', seller: 'uuid', seller_name: 'text', item: 'text', qty: 'int4', price: 'int4', at: 'int8' }, identity: 'id',
      defaults: () => ({ at: 0 }),
      uniques: [['cz_listings_pkey', ['id']]],
      checks: [['cz_listings_item', (r) => /^[a-z0-9_]{1,40}$/.test(r.item)], ['cz_listings_qty', (r) => between(r.qty, 1, 9999)], ['cz_listings_price', (r) => between(r.price, 1, 999999)], ['cz_listings_name', (r) => between(len(r.seller_name), 1, 24)]],
      fks: [['seller', 'cz_players']],
      grants: { select: true, delete: true, insert: ['seller', 'seller_name', 'item', 'qty', 'price'] },
      before: { insert: (r, c) => { r.at = c.now; realName('seller', 'seller_name')(r, c); } },
      policy: { select: () => true, insert: (r, c) => r.seller === c.me && c.rows('cz_listings').filter((l) => l.seller === c.me).length < 10, del: (r, c) => r.seller === c.me },
    },
    cz_sales: {
      cols: { id: 'int8', seller: 'uuid', item: 'text', n: 'int4', gross: 'int8', buyer_name: 'text', at: 'int8' }, identity: 'id',
      defaults: () => ({ buyer_name: '邻居', at: 0 }),
      uniques: [['cz_sales_pkey', ['id']]], checks: [], fks: [['seller', 'auth.users']],
      grants: { select: true, delete: true },
      policy: { select: (r, c) => r.seller === c.me, del: (r, c) => r.seller === c.me },
    },
    cz_stalls: {
      cols: { slot: 'int2', uid: 'uuid', name: 'text', look: 'jsonb', until: 'int8' },
      defaults: () => ({ look: {} }),
      uniques: [['cz_stalls_pkey', ['slot']], ['cz_stalls_uid_key', ['uid']]],
      checks: [['cz_stalls_slot', (r) => between(r.slot, 0, 11)], ['cz_stalls_name', (r) => between(len(r.name), 1, 24)], ['cz_stalls_look', LOOK_OK]],
      fks: [['uid', 'cz_players']],
      grants: { select: true, insert: true, delete: true },
      before: { insert: realName('uid', 'name') },
      policy: { select: () => true, insert: (r, c) => r.uid === c.me && r.until > c.now && r.until <= c.now + 172800000, del: (r, c) => r.uid === c.me || r.until < c.now },
    },
    cz_gifts: {
      cols: { town: 'text', key: 'text', item: 'text', uid: 'uuid', name: 'text', n: 'int4' },
      defaults: () => ({}),
      uniques: [['cz_gifts_pkey', ['town', 'key', 'item', 'uid']]],
      checks: [['cz_gifts_town', (r) => TOWN.test(r.town)], ['cz_gifts_key', (r) => /^[a-z0-9_]{1,30}$/.test(r.key) && /^[a-z0-9_]{1,40}$/.test(r.item)], ['cz_gifts_name', (r) => between(len(r.name), 1, 24)], ['cz_gifts_n', (r) => between(r.n, 0, 100000)]],
      fks: [['uid', 'cz_players']],
      grants: { select: true, insert: true, update: true },
      before: { insert: realName('uid', 'name'), update: realName('uid', 'name') },
      policy: { select: () => true, insert: (r, c) => r.uid === c.me && r.town === c.myTown(), updUsing: (r, c) => r.uid === c.me, updCheck: (r, c) => r.uid === c.me && r.town === c.myTown() },
    },
    cz_ops: {
      cols: { uid: 'uuid', op: 'uuid', kind: 'text', res: 'jsonb', at: 'tstz', acked: 'bool' },
      defaults: (now) => ({ at: iso(now), acked: false }),
      uniques: [['cz_ops_pkey', ['uid', 'op']]], checks: [], fks: [['uid', 'auth.users']],
      grants: { select: true },
      policy: { select: (r, c) => r.uid === c.me },
    },
    cz_wild: {
      cols: { town: 'text', day: 'int4', node: 'text', uid: 'uuid' },
      defaults: () => ({}),
      uniques: [['cz_wild_pkey', ['town', 'day', 'node']]],
      checks: [['cz_wild_town', (r) => TOWN.test(r.town)], ['cz_wild_node', (r) => between(len(r.node), 1, 40)]],
      fks: [['uid', 'cz_players']],
      grants: { select: true, insert: true, delete: true },
      policy: { select: () => true, insert: (r, c) => r.uid === c.me && ((r.town === c.myTown() && between(r.day, c.day - 1, c.day + 1)) || (r.day === c.day && c.rows('cz_tickets').some((t) => t.uid === c.me && t.town === r.town && t.day === r.day))), del: (r, c) => r.uid === c.me },
    },
    // 门票（zhapiville-eve-shop.sql）。S.noTickets：库里还没跑那份脚本
    cz_tickets: {
      cols: { uid: 'uuid', town: 'text', day: 'int4', at: 'tstz' },
      defaults: (now) => ({ at: iso(now) }),
      uniques: [['cz_tickets_pkey', ['uid', 'town', 'day']]],
      checks: [['cz_tickets_town', (r) => TOWN.test(r.town)]], fks: [['uid', 'cz_players']],
      grants: { select: true },
      policy: { select: (r, c) => r.uid === c.me },
    },
  };
  const INT = { int2: ['smallint', 32767], int4: ['integer', 2147483647], int8: ['bigint', Number.MAX_SAFE_INTEGER] };

  function cast(type, v) {
    if (v === null || v === undefined) return null;
    if (type === 'uuid') { if (typeof v !== 'string' || !UUID.test(v)) throw pg('22P02', 'invalid input syntax for type uuid: "' + v + '"'); return v.toLowerCase(); }
    if (type === 'bool') { if (typeof v !== 'boolean' && v !== 'true' && v !== 'false') throw pg('22P02', 'invalid input syntax for type boolean: "' + v + '"'); return v === true || v === 'true'; }
    if (type === 'text') return typeof v === 'string' ? v : typeof v === 'object' ? JSON.stringify(v) : String(v);
    if (type === 'jsonb') return clone(v);
    if (type === 'tstz') { const t = Date.parse(v); if (!Number.isFinite(t)) throw pg('22007', 'invalid input syntax for type timestamp with time zone: "' + v + '"'); return iso(t); }
    const n = typeof v === 'number' ? v : typeof v === 'string' && /^\s*-?\d+\s*$/.test(v) ? Number(v) : NaN;
    if (!Number.isInteger(n)) throw pg('22P02', 'invalid input syntax for type ' + INT[type][0] + ': "' + v + '"');
    if (Math.abs(n) > INT[type][1]) throw pg('22003', INT[type][0] + ' out of range');
    return n;
  }
  const cmp = (type, a, b) => { if (type === 'tstz') { a = Date.parse(a); b = Date.parse(b); } return a < b ? -1 : a > b ? 1 : 0; };

  /* ------------------------------------------------------------------ 数据 */
  function createState(opts) {
    const S = { tables: {}, seq: {}, rooms: {}, users: null, offline: false, realtime: 'ok', skew: 0, now: null, onCall: null, defer: null, calls: [], inflight: 0, refs: 0 };
    for (const t of Object.keys(SCHEMA)) { S.tables[t] = []; S.seq[t] = 0; }
    return Object.assign(S, opts || {});
  }
  const nowOf = (S) => Math.floor((typeof S.now === 'function' ? S.now() : Date.now()) + (S.skew || 0));
  /** 不经过任何规矩，直接往表里塞一行（摆场景、塞脏数据用）。缺的列补默认值 */
  function plant(S, table, row) {
    const def = SCHEMA[table], now = nowOf(S);
    const r = Object.assign({}, def.defaults(now), clone(row));
    if (def.identity && r[def.identity] === undefined) r[def.identity] = ++S.seq[table];
    for (const c of Object.keys(def.cols)) if (r[c] === undefined) r[c] = null;
    S.tables[table].push(r);
    return r;
  }

  /* ------------------------------------------------------------------ 一个登录好的客户端 */
  function client(S, getUid, copts) {
    copts = copts || {};
    const meNow = () => { const u = typeof getUid === 'function' ? getUid() : getUid; return u ? String(u).toLowerCase() : null; };
    const defer = (fn) => { const d = copts.defer || S.defer; if (d) d(fn); else setTimeout(fn, 1); };
    const offMode = () => { const o = typeof copts.offline === 'function' ? copts.offline() : S.offline; return o === true ? 'offline' : o || null; };
    const netError = () => ({ data: null, error: { message: 'TypeError: fetch failed', details: 'TypeError: fetch failed', hint: '', code: '' }, count: null, status: 0, statusText: '' });

    /** 发一个请求：记一笔 → 过一会儿回信（或者按开关出事） */
    function call(info, exec) {
      info.uid = meNow();
      S.calls.push(info);
      const mode = (typeof S.onCall === 'function' && S.onCall(info)) || offMode();
      return new Promise((resolve, reject) => {
        S.inflight++;
        defer(() => {
          S.inflight--;
          if (mode === 'hang') return;
          if (mode === 'throw') return reject(new TypeError('fetch failed'));
          if (mode === 'offline') return resolve(netError());
          let res;
          try { res = exec(info.uid); } catch (e) { if (e && e.pg) res = { data: null, error: e.pg, count: null, status: e.pg.code === '42501' ? 403 : e.pg.code === '23505' ? 409 : 400, statusText: '' }; else return reject(e); }
          if (mode === 'lost') return resolve(netError());
          resolve(res);
        });
      });
    }
    function ctxOf(me) {
      const now = nowOf(S);
      return { me, now, noNames: !!S.noNames, keySaves: S.keySaves || null, day: Math.floor((now - DAY0) / 86400000), rows: (t) => S.tables[t], myTown: () => { const p = S.tables.cz_players.find((r) => r.uid === me); return p ? p.town : null; } };
    }
    const tableOf = (name) => { if (name === 'cz_tickets' && S.noTickets) throw pg('PGRST205', "Could not find the table 'public.cz_tickets' in the schema cache"); if (!has(SCHEMA, name)) throw pg('42P01', 'relation "public.' + name + '" does not exist'); return SCHEMA[name]; };
    const colOf = (def, table, c) => { if (!has(def.cols, c)) throw pg('42703', 'column ' + table + '.' + c + ' does not exist'); return def.cols[c]; };
    function pick(def, table, sel) {
      const cols = !sel || sel.trim() === '*' ? Object.keys(def.cols) : sel.split(',').map((s) => s.trim()).filter(Boolean);
      for (const c of cols) colOf(def, table, c);
      return (r) => { const o = {}; for (const c of cols) o[c] = clone(r[c]); return o; };
    }
    function grant(def, table, what, keys) {
      const g = def.grants[what];
      if (!g) throw denied(table);
      if (g !== true && keys) for (const k of keys) if (!g.includes(k)) throw denied(table);
    }
    /** 请求里带来的一行：只认表里有的列，类型不对就报错 */
    function bodyRow(def, table, body) {
      const b = clone(body);       // 和真的一样先过一遍 JSON：undefined 的键没了，NaN 变成 null
      if (!isObj(b)) throw pg('PGRST102', 'Empty or invalid json');
      const out = {};
      for (const k of Object.keys(b)) {
        if (!has(def.cols, k)) throw pg('PGRST204', "Could not find the '" + k + "' column of '" + table + "' in the schema cache");
        out[k] = cast(def.cols[k], b[k]);
      }
      return out;
    }
    function constraints(def, table, r, rows, self) {
      for (const c of Object.keys(def.cols)) if (r[c] === null && !(def.nullable || []).includes(c)) throw pg('23502', 'null value in column "' + c + '" of relation "' + table + '" violates not-null constraint');
      for (const [name, fn] of def.checks) if (!fn(r, S)) throw pg('23514', 'new row for relation "' + table + '" violates check constraint "' + name + '"');
      for (const [name, cols] of def.uniques) {
        if (rows.some((o) => o !== self && cols.every((c) => o[c] === r[c]))) throw pg('23505', 'duplicate key value violates unique constraint "' + name + '"', 'Key (' + cols.join(', ') + ')=(' + cols.map((c) => r[c]).join(', ') + ') already exists.');
      }
      for (const [col, ref] of def.fks || []) {
        if (r[col] === null) continue;
        if (ref === 'auth.users') { const us = typeof copts.users === 'function' ? copts.users() : S.users; if (us && !has(us, r[col])) throw pg('23503', 'insert or update on table "' + table + '" violates foreign key constraint "' + table + '_' + col + '_fkey"', 'Key (' + col + ')=(' + r[col] + ') is not present in table "users".'); continue; }
        if (!S.tables[ref].some((p) => p.uid === r[col])) throw pg('23503', 'insert or update on table "' + table + '" violates foreign key constraint "' + table + '_' + col + '_fkey"', 'Key (' + col + ')=(' + r[col] + ') is not present in table "' + ref + '".');
      }
    }
    function matcher(def, table, filters) {
      const fs = filters.map(([op, col, val]) => {
        const type = colOf(def, table, col);
        if (op === 'in') { const list = (Array.isArray(val) ? val : []).map((v) => cast(type, v)); return (r) => r[col] !== null && list.some((v) => cmp(type, r[col], v) === 0); }
        if (op === 'is') return (r) => (val === null ? r[col] === null : r[col] === val);
        const v = cast(type, val);
        return (r) => { if (r[col] === null || v === null) return false; const c = cmp(type, r[col], v); return op === 'eq' ? c === 0 : op === 'neq' ? c !== 0 : op === 'gt' ? c > 0 : op === 'gte' ? c >= 0 : op === 'lt' ? c < 0 : c <= 0; };
      });
      return (r) => fs.every((f) => f(r));
    }

    function exec(q, me) {
      const table = q.table, def = tableOf(table), rows = S.tables[table], c = ctxOf(me);
      if (!me) throw denied(table);                       // 没登录（anon）：什么都碰不了
      const P = def.policy;
      const out = (list) => {
        const p = pick(def, table, q.sel);
        let data = list.map(p);
        if (q.single) {
          if (data.length > 1 || (q.single === 'one' && data.length !== 1)) throw pg('PGRST116', 'JSON object requested, multiple (or no) rows returned', 'The result contains ' + data.length + ' rows');
          data = data[0] || null;
        }
        return { data, error: null, count: null, status: 200, statusText: 'OK' };
      };
      const done = (list, status) => (q.returning ? out(list.filter((r) => P.select(r, c))) : { data: null, error: null, count: null, status: status || 204, statusText: '' });

      if (q.op === 'select') {
        grant(def, table, 'select');
        let list = rows.filter((r) => P.select(r, c)).filter(matcher(def, table, q.filters));
        for (const [col, asc] of q.order.slice().reverse()) { const type = colOf(def, table, col); list = list.slice().sort((a, b) => cmp(type, a[col], b[col]) * (asc ? 1 : -1)); }
        if (q.lim !== null) list = list.slice(0, q.lim);
        return out(list);
      }
      if (q.returning) grant(def, table, 'select');

      if (q.op === 'insert' || q.op === 'upsert') {
        const bodies = (Array.isArray(q.body) ? q.body : [q.body]).map((b) => bodyRow(def, table, b));
        const keys = [...new Set(bodies.flatMap((b) => Object.keys(b)))];
        grant(def, table, 'insert', keys);
        if (q.op === 'upsert') grant(def, table, 'update', keys);
        if (def.identity && keys.includes(def.identity)) throw pg('428C9', 'cannot insert a non-DEFAULT value into column "' + def.identity + '"');
        let conflict = null;
        if (q.op === 'upsert') {
          const want = String(q.conflict || def.uniques[0][1].join(',')).split(',').map((s) => s.trim()).sort().join(',');
          conflict = def.uniques.find(([, cols]) => cols.slice().sort().join(',') === want);
          if (!conflict) throw pg('42P10', 'there is no unique or exclusion constraint matching the ON CONFLICT specification');
        }
        const work = rows.slice(), made = [];             // 先在副本上做，全成了才落地
        for (const b of bodies) {
          const r = Object.assign({}, def.defaults(c.now), b);
          for (const col of Object.keys(def.cols)) if (r[col] === undefined) r[col] = null;
          if (def.identity) r[def.identity] = ++S.seq[table];                 // 序号用掉就用掉了，失败也不退
          if (def.before && def.before.insert) def.before.insert(r, c);
          if (!P.insert || !P.insert(r, c)) throw rls(table);                  // 行级策略在检查约束、唯一之前
          const old = conflict ? work.find((o) => conflict[1].every((k) => o[k] === r[k])) : null;
          if (old) {
            if (!P.updUsing || !P.updUsing(old, c)) throw rls(table);
            const n = Object.assign({}, old, b);
            if (def.before && def.before.update) def.before.update(n, c, old);
            if (!P.updCheck(n, c)) throw rls(table);
            constraints(def, table, n, work, old);
            work[work.indexOf(old)] = n; made.push(n);
          } else {
            constraints(def, table, r, work, null);
            work.push(r); made.push(r);
          }
        }
        S.tables[table] = work;
        return done(made, 201);
      }
      if (!q.filters.length) throw pg('21000', q.op.toUpperCase() + ' requires a WHERE clause');
      if (q.op === 'update') {
        const b = bodyRow(def, table, q.body);
        grant(def, table, 'update', Object.keys(b));
        const hit = rows.filter((r) => P.select(r, c) && P.updUsing && P.updUsing(r, c)).filter(matcher(def, table, q.filters));
        const work = rows.slice(), made = [];
        for (const old of hit) {
          const n = Object.assign({}, old, clone(b));
          if (def.before && def.before.update) def.before.update(n, c, old);
          if (!P.updCheck(n, c)) throw rls(table);
          constraints(def, table, n, work, old);
          work[work.indexOf(old)] = n; made.push(n);
        }
        S.tables[table] = work;
        return done(made);
      }
      if (q.op === 'delete') {
        grant(def, table, 'delete');
        const hit = rows.filter((r) => P.select(r, c) && P.del && P.del(r, c)).filter(matcher(def, table, q.filters));
        S.tables[table] = rows.filter((r) => !hit.includes(r));
        return done(hit);
      }
      throw new Error('假数据库不认识这个操作：' + q.op);
    }

    function from(table) {
      const q = { table, op: 'select', filters: [], sel: '*', returning: false, order: [], lim: null, single: null, body: null, conflict: null };
      const f = (op) => (col, val) => { q.filters.push([op, col, val]); return b; };
      const b = {
        select(cols) { if (q.op !== 'select') q.returning = true; q.sel = cols || '*'; return b; },
        insert(body) { q.op = 'insert'; q.body = body; return b; },
        upsert(body, o) { q.op = 'upsert'; q.body = body; q.conflict = o && o.onConflict; return b; },
        update(body) { q.op = 'update'; q.body = body; return b; },
        delete() { q.op = 'delete'; return b; },
        eq: f('eq'), neq: f('neq'), gt: f('gt'), gte: f('gte'), lt: f('lt'), lte: f('lte'), in: f('in'), is: f('is'),
        order(col, o) { q.order.push([col, !(o && o.ascending === false)]); return b; },
        limit(n) { q.lim = n; return b; },
        maybeSingle() { q.single = 'maybe'; return b; },
        single() { q.single = 'one'; return b; },
        then(ok, bad) {
          const body0 = Array.isArray(q.body) ? q.body[0] : q.body;
          return call({ kind: 'from', table, op: q.op, cols: body0 && typeof body0 === 'object' ? Object.keys(body0).filter((k) => body0[k] !== undefined) : [], filters: q.filters.map((x) => x[0] + ':' + x[1]) }, (me) => exec(q, me)).then(ok, bad);
        },
      };
      return b;
    }

    /* ---- 两个函数 ---- */
    function rpc(name, args) {
      args = clone(args || {});
      return call({ kind: 'rpc', table: name, op: 'rpc', cols: Object.keys(args) }, (me) => {
        const fnDenied = () => pg('42501', 'permission denied for function ' + name);
        const ok = (data) => ({ data, error: null, count: null, status: 200, statusText: 'OK' });
        const need = (sig) => { if (Object.keys(args).slice().sort().join() !== sig.slice().sort().join()) throw pg('PGRST202', 'Could not find the function public.' + name + '(' + Object.keys(args).join(', ') + ') in the schema cache'); if (!me) throw fnDenied(); };
        const c = ctxOf(me), mine = () => S.tables.cz_players.find((p) => p.uid === me);
        const no = (code) => ({ ok: false, code });
        const buy = (id, qty) => {
          if (id === null || qty === null || qty < 1 || qty > 9999) return no('bad_qty');
          const buyer = mine();
          if (!buyer) return no('no_auth');
          const l = S.tables.cz_listings.find((r) => r.id === id);
          if (!l) return no('no_listing');
          if (l.seller === me) return no('own_listing');
          if (l.qty < qty) return no('sold_out');
          if (l.qty === qty) S.tables.cz_listings = S.tables.cz_listings.filter((r) => r !== l); else l.qty -= qty;
          S.tables.cz_sales.push({ id: ++S.seq.cz_sales, seller: l.seller, item: l.item, n: qty, gross: l.price * qty, buyer_name: buyer.name, at: nowOf(S) });
          return { ok: true, item: l.item, price: l.price, qty };
        };
        /* security definer 的插入：不看行级策略，触发器和检查照走 */
        const put = (table, row) => {
          const def = SCHEMA[table], r = Object.assign({}, def.defaults(c.now), row);
          if (def.identity) r[def.identity] = ++S.seq[table];
          if (def.before && def.before.insert) def.before.insert(r, c);
          constraints(def, table, r, S.tables[table], null);
          S.tables[table] = S.tables[table].concat([r]);
          return r;
        };
        /* 同一个 op 只做一遍：做过就把上次的结果还回去；没做成的不记账 */
        const once = (kind, fn) => {
          const op = cast('uuid', args.p_op);
          if (!op) return ok(no('no_auth'));
          const old = S.tables.cz_ops.find((r) => r.uid === me && r.op === op);
          if (old) return ok(clone(old.res));
          const res = fn();
          if (res.ok) put('cz_ops', { uid: me, op, kind, res: clone(res) });
          return ok(clone(res));
        };
        if (name === 'cz_buy') { need(['p_id', 'p_qty']); return ok(buy(cast('int8', args.p_id), cast('int4', args.p_qty))); }
        if (name === 'cz_buy2') { need(['p_op', 'p_id', 'p_qty']); return once('buy', () => buy(cast('int8', args.p_id), cast('int4', args.p_qty))); }
        if (name === 'cz_list2') {
          need(['p_op', 'p_item', 'p_qty', 'p_price']);
          return once('list', () => {
            const item = cast('text', args.p_item), qty = cast('int4', args.p_qty), price = cast('int4', args.p_price), p = mine();
            if (item === null || !/^[a-z0-9_]{1,40}$/.test(item) || qty === null || !between(qty, 1, 9999) || price === null || !between(price, 1, 999999)) return no('bad_qty');
            if (!p) return no('no_auth');
            if (S.tables.cz_listings.filter((l) => l.seller === me).length >= 10) return no('too_many_listings');
            const r = put('cz_listings', { seller: me, seller_name: p.name, item, qty, price });
            return { ok: true, id: r.id, item, qty, price };
          });
        }
        if (name === 'cz_cancel2') {
          need(['p_op', 'p_id']);
          return once('cancel', () => {
            const id = cast('int8', args.p_id), l = S.tables.cz_listings.find((r) => r.id === id && r.seller === me);
            if (!l) return no('no_listing');
            S.tables.cz_listings = S.tables.cz_listings.filter((r) => r !== l);
            return { ok: true, item: l.item, qty: l.qty };
          });
        }
        if (name === 'cz_give2') {
          need(['p_op', 'p_key', 'p_item', 'p_add', 'p_need']);
          return once('give', () => {
            const p = mine(), add = cast('int4', args.p_add), want = cast('int4', args.p_need), key = cast('text', args.p_key), item = cast('text', args.p_item);
            if (!p) return no('no_auth');
            if (add === null || add < 1 || want === null || want < 1 || want > 100000) return no('bad_qty');
            const same = (r) => r.town === p.town && r.key === key && r.item === item;
            const n = Math.min(add, Math.max(0, want - S.tables.cz_gifts.filter(same).reduce((a, r) => a + r.n, 0)));
            if (!n) return no('enough');
            const old = S.tables.cz_gifts.find((r) => same(r) && r.uid === me);
            if (old) { old.n += n; old.name = p.name; } else put('cz_gifts', { town: p.town, key, item, uid: me, name: p.name, n });
            return { ok: true, key, item, n };
          });
        }
        if (name === 'cz_rent2') {
          need(['p_op', 'p_slot', 'p_look', 'p_until']);
          return once('rent', () => {
            const p = mine(), slot = cast('int4', args.p_slot), until = cast('int8', args.p_until);
            if (!p) return no('no_auth');
            if (until === null || until <= c.now || until > c.now + 172800000) return no('bad_slot');
            S.tables.cz_stalls = S.tables.cz_stalls.filter((r) => r.until >= c.now);
            if (S.tables.cz_stalls.some((r) => r.uid === me)) return no('has_stall');
            if (S.tables.cz_stalls.some((r) => r.slot === slot)) return no('stall_taken');
            put('cz_stalls', { slot, uid: me, name: p.name, look: args.p_look === null ? {} : args.p_look, until });
            return { ok: true, slot, until };
          });
        }
        if (name === 'cz_ticket' && !S.noTickets) {
          need(['p_op', 'p_town']);
          return once('ticket', () => {
            const p = mine(), town = args.p_town;
            if (!p) return no('no_auth');
            if (!TOWN.test(town || '') || town === p.town || !(S.tables.cz_players.some((r) => r.town === town) || (town === 'T2' && S.maxSlot > 9 && S.tables.cz_players.some((r) => r.town === 'T1' && r.slot > 9)))) return no('bad_ticket');     /* 大镇有了街，T2 空着也卖票（zhapiville-bigtown.sql） */
            const have = S.tables.cz_tickets.some((r) => r.uid === me && r.town === town && r.day === c.day);
            if (!have) put('cz_tickets', { uid: me, town, day: c.day });
            return Object.assign({ ok: true, town, day: c.day }, have ? { have: true } : {});
          });
        }
        if (name === 'cz_ack') {
          need(['p_ops']);
          const ops = (args.p_ops || []).map((x) => cast('uuid', x));
          S.tables.cz_ops = S.tables.cz_ops.map((r) => (r.uid === me && ops.includes(r.op) ? Object.assign({}, r, { acked: true }) : r)).filter((r) => !(r.uid === me && r.acked && Date.parse(r.at) < c.now - 172800000));
          return { data: null, error: null, count: null, status: 204, statusText: '' };
        }
        if (name === 'cz_towns') {
          if (!has(args, 'p_week') || Object.keys(args).length !== 1) throw pg('PGRST202', 'Could not find the function public.cz_towns(' + Object.keys(args).join(', ') + ') in the schema cache');
          if (!me) throw fnDenied();
          const week = cast('int4', args.p_week), by = new Map();
          for (const p of S.tables.cz_players) { const t = by.get(p.town) || { town: p.town, pop: 0, score: 0 }; t.pop += 1; if (week !== null && p.week === week) t.score += p.score; by.set(p.town, t); }
          return ok([...by.values()]);
        }
        // 圣诞礼物（zhapiville-xmas.sql）：每个账号一份，第一次问的时候抽
        if (name === 'cz_xmas_claim' || name === 'cz_xmas_got') {
          if (!me) throw fnDenied();
          const box = S.xmas || (S.xmas = {}), row = box[me];
          if (name === 'cz_xmas_got') { if (row) row.got = true; return ok(!!row); }
          if (row) return ok({ ok: true, gift: row.gift, got: row.got });
          const t = nowOf(S);
          if (t < Date.UTC(2026, 10, 30, 16)) return ok({ ok: false, code: 'soon' });
          if (t >= Date.UTC(2026, 11, 31, 16)) return ok({ ok: false, code: 'over' });
          box[me] = { gift: ['hat_santa', 'f_snowglobe', 'f_train'][Math.floor((S.random ? S.random() : Math.random()) * 3)], got: false };
          return ok({ ok: true, gift: box[me].gift, got: false });
        }
        // 聊天（zhapiville-chat.sql）。S.noChat：库里还没跑那份脚本；S.mustRename：{ uid: true } 名字不合规、还没换的人；屏蔽词用 badword 当替身
        if ((name === 'cz_chat_send' || name === 'cz_chat_list') && !S.noChat) return ok(chat(name, args, me, fnDenied));
        // 信箱里的字条（zhapiville-eve-mail.sql）。S.noPost：库里还没跑那份脚本
        if (/^cz_post_(put|list|sent|mark)$/.test(name) && !S.noPost) return ok(post(name, args, me, fnDenied));
        if (/^cz_mayor_(view|ballot|vote|note|fest)$/.test(name) && !S.noMayor) return ok(mayor(name.slice(9), args, me, fnDenied));
        // 镇规划（zhapiville-townplan.sql）。S.noPlan：库里还没跑那份脚本
        if (/^cz_town_(view|set)$/.test(name) && !S.noPlan) return ok(townPlan(name.slice(8), args, me, fnDenied));
        // 名字屏蔽词（zhapiville-names.sql）：cz_name_ok 没登录也能问（注册页），cz_text_ok 要登录
        if (name === 'cz_max_slot' && (S.maxSlot || S.saysWide)) return ok(S.saysWide || S.maxSlot);
        if ((name === 'cz_name_ok' || name === 'cz_text_ok') && !S.noNames) {
          if (name === 'cz_text_ok') need(['p_text']); else if (!has(args, 'p_name')) throw pg('PGRST202', 'Could not find the function public.cz_name_ok in the schema cache');
          return ok(nameOk(name === 'cz_name_ok' ? args.p_name : args.p_text));
        }
        throw pg('PGRST202', 'Could not find the function public.' + name + ' in the schema cache');
      });
    }

    function chat(name, a, me, fnDenied) {
      if (!me) throw fnDenied();
      const no = (code, more) => Object.assign({ ok: false, code }, more);
      const box = S.chat || (S.chat = { seq: 0, rows: [] }), t = nowOf(S), P = S.tables.cz_players, who = P.find((p) => p.uid === me);
      if (!who) return no('no_player');
      if (name === 'cz_chat_list') {
        const pick = (room, as) => box.rows.filter((r) => r.room === room && r.id > (a.p_after || 0) && r.at > t - 86400000).slice(-50).map((r) => { const p = P.find((x) => x.uid === r.uid); return p && { id: r.id, room: as, uid: r.uid, name: p.name, look: clone(p.look), town: p.town, text: r.text, at: r.at }; });
        return { ok: true, town: who.town, rows: pick('all', 'all').concat(pick(who.town, 'town')).filter(Boolean).sort((x, y) => x.id - y.id) };
      }
      if (who.must_rename || (S.mustRename || {})[me]) return no('rename');
      const room = a.p_room === 'all' ? 'all' : a.p_room === 'town' ? who.town : null;
      if (!room) return no('room');
      const text = String(a.p_text || '').slice(0, 400).replace(/[\u200b-\u200f\u202a-\u202e\u2060-\u206f\ufeff\u00ad\u0300-\u036f]/g, '').replace(/[\u0000-\u001f\u007f-\u00a0\u3000]/g, ' ').replace(/(https?:\/\/|www\.)\S+/gi, '…').replace(/ {2,}/g, ' ').trim();
      if (!text) return no('empty');
      if (len(text) > 60) return no('too_long');
      if (/badword/i.test(text)) return no('bad_words');
      const mine = box.rows.filter((r) => r.uid === me), last = mine[mine.length - 1], sixth = mine[mine.length - 6];
      if (last && t - last.at < 1500) return no('too_fast', { wait: 1500 - (t - last.at) });
      if (sixth && t - sixth.at < 20000) return no('too_fast', { wait: 20000 - (t - sixth.at) });
      if (mine.some((r) => r.room === room && r.text === text && r.at > t - 30000)) return no('same');
      const row = { id: ++box.seq, uid: me, room, text, at: t };
      box.rows.push(row);
      box.rows = box.rows.filter((r) => r.at >= t - 86400000);
      const here = box.rows.filter((r) => r.room === room);
      if (here.length > 200) { const cut = here[here.length - 201].id; box.rows = box.rows.filter((r) => r.room !== room || r.id > cut); }
      return { ok: true, id: row.id, room: a.p_room, text, at: t };
    }

    function post(name, a, me, fnDenied) {
      if (!me) throw fnDenied();
      const no = (code, more) => Object.assign({ ok: false, code }, more);
      const box = S.post || (S.post = { seq: 0, rows: [] }), t = nowOf(S), day = Math.floor((t - DAY0) / 86400000), P = S.tables.cz_players, who = P.find((p) => p.uid === me);
      if (name === 'cz_post_sent') { const l = box.rows.find((r) => r.to_uid === a.p_to && r.from_uid === me && r.day === day); return { ok: true, note: l ? { text: l.text, at: l.at } : null }; }
      if (name === 'cz_post_mark') {
        const ids = a.p_ids || [], hit = box.rows.filter((r) => r.to_uid === me && ids.includes(r.id));
        if (ids.length > 100) return no('too_many');
        for (const r of hit) { r.seen = true; r.tossed = r.tossed || !!a.p_toss; }
        return { ok: true, n: hit.length };
      }
      if (!who) return no('no_player');
      if (name === 'cz_post_list') {
        const rows = box.rows.filter((r) => r.to_uid === me && !r.tossed).sort((x, y) => x.seen - y.seen || y.id - x.id).slice(0, 50).sort((x, y) => y.id - x.id)
          .map((r) => { const p = P.find((x) => x.uid === r.from_uid); return p && { id: r.id, uid: p.uid, name: p.name, look: clone(p.look), town: p.town, text: r.text, at: r.at, seen: r.seen }; }).filter(Boolean);
        return { ok: true, day, rows, sent: box.rows.filter((r) => r.from_uid === me && r.day === day).map((r) => r.to_uid) };
      }
      if (who.must_rename || (S.mustRename || {})[me]) return no('rename');
      if (a.p_to === me) return no('self');
      if (!P.some((p) => p.uid === a.p_to)) return no('no_home');
      const text = String(a.p_text || '').slice(0, 400).replace(/[\u200b-\u200f\u202a-\u202e\u2060-\u206f\ufeff\u00ad\u0300-\u036f]/g, '').replace(/[\u0000-\u001f\u007f-\u00a0\u3000]/g, ' ').replace(/(https?:\/\/|www\.)\S+/gi, '…').replace(/ {2,}/g, ' ').trim();
      if (!text) return no('empty');
      if (len(text) > 60) return no('too_long');
      if (/badword/i.test(text)) return no('bad_words');
      const old = box.rows.find((r) => r.to_uid === a.p_to && r.from_uid === me && r.day === day);
      if (old) return no('today', { text: old.text, at: old.at });
      if (box.rows.filter((r) => r.to_uid === a.p_to && !r.seen && !r.tossed).length >= 50) return no('full');
      const row = { id: ++box.seq, to_uid: a.p_to, from_uid: me, text, day, at: t, seen: false, tossed: false };
      box.rows.push(row);
      return { ok: true, id: row.id, text, at: t };
    }

    /* 村长（zhapiville-mayor.sql）。S.mayor = { head: uid, votes0: 几票当选, how, acting: 代班的 uid, voteFrom: 第几周起投票 | null,
       votes: { 投票的人: 选谁 }（这一周的）, notes: [], fest, low: { uid: true }（不到 3 级） }；没给 = 还没定过村长。
       一周结算、票数够不够、代班怎么算在真的 SQL 里另外测（supabase/zhapiville-mayor.sql 开头写着怎么跑）；S.noMayor：库里还没有 */
    function mayor(op, a, me, fnDenied) {
      if (!me) throw fnDenied();
      const no = (code) => ({ ok: false, code }), m = S.mayor || (S.mayor = {}), t = nowOf(S), day = Math.floor((t - DAY0) / 86400000), week = Math.floor(day / 7), P = S.tables.cz_players;
      m.votes = m.votes || {}; m.notes = m.notes || []; m.low = m.low || {};
      const of = (u) => { const p = P.find((x) => x.uid === u); return p ? { uid: p.uid, name: p.name, look: clone(p.look), town: p.town } : null; };
      const bar = (u) => { const p = P.find((x) => x.uid === u); return !p ? 'no_player' : p.must_rename ? 'rename' : Date.parse(p.created_at) > t - 3 * 86400000 ? 'new' : m.low[u] ? 'level' : null; };
      const open = m.voteFrom != null && week >= m.voteFrom && day % 7 >= 5, act = m.acting || m.head || null, tally = (u) => Object.values(m.votes).filter((x) => x === u).length;
      if (op === 'view') {
        const n = m.notes.filter((x) => x.day > day - 3 && x.day <= day && !x.down).pop();
        return { ok: true, day, mayor: of(m.head), acting: act !== (m.head || null) ? of(act) : null, how: m.how || 'named', votes: m.votes0 || 0, note: n ? { day: n.day, uid: n.uid, text: n.text, at: n.at } : null,
          noted: m.notes.some((x) => x.day === day), fest: m.fest && Math.floor(m.fest.day / 7) === week ? clone(m.fest) : null, vote_from: m.voteFrom == null ? null : m.voteFrom, voting: open, voted: !!m.votes[me] };
      }
      if (op === 'ballot') {
        if (!open) return { ok: true, open: false, vote_from: m.voteFrom == null ? null : m.voteFrom };
        const rows = P.filter((p) => tally(p.uid) || p.uid === m.head || !bar(p.uid)).map((p) => ({ ...of(p.uid), n: tally(p.uid) })).sort((x, y) => y.n - x.n || (y.uid === m.head) - (x.uid === m.head));
        return { ok: true, open: true, vote_from: m.voteFrom, rows, mine: m.votes[me] || null, bar: bar(me) };
      }
      if (op === 'vote') {
        if (!open) return no('closed');
        if (bar(me)) return no(bar(me));
        if (a.p_pick === me) return no('self');
        if (!of(a.p_pick) || (a.p_pick !== m.head && bar(a.p_pick))) return no('no_pick');
        m.votes[me] = a.p_pick; return { ok: true, pick: a.p_pick };
      }
      if (act !== me) return no('not_mayor');
      if (op === 'note') {
        if (a.p_text === null) { for (const n of m.notes) if (n.uid === me) n.down = true; return { ok: true, note: null }; }
        const text = String(a.p_text || '').trim();
        if (!text) return no('empty');
        if (len(text) > 40) return no('too_long');
        if (/badword/i.test(text)) return no('bad_words');
        if (m.notes.some((x) => x.day === day)) return no('today');
        const n = { day, uid: me, text, at: t }; m.notes.push(n); return { ok: true, note: clone(n) };
      }
      if (!(a.p_day > day && a.p_day <= week * 7 + 6)) return no('bad_day');
      if (m.fest && Math.floor(m.fest.day / 7) === week) return no('picked');
      m.fest = { day: a.p_day, kind: a.p_kind }; return { ok: true, fest: clone(m.fest) };
    }

    function townPlan(op, a, me, fnDenied) {
      if (!me) throw fnDenied();
      const no = (code) => ({ ok: false, code }), box = S.plan || (S.plan = {}), P = S.tables.cz_players, town = a.p_town, r = box[town] || { plan: {}, rev: 0, last: null };
      const out = (x) => { const l = x.last && { ...x.last, name: (P.find((p) => p.uid === x.last.uid) || x.last).name }; if (l) delete l.uid; return { ok: true, plan: clone(x.plan), rev: x.rev, last: l ? clone(l) : null }; };
      if (op === 'view') return out(r);
      const who = P.find((p) => p.uid === me), m = S.mayor || {};
      if (S.noMayor) return no('not_ready');
      if (!who || (m.acting || m.head) !== me || who.town !== town) return no('not_mayor');
      if (who.must_rename) return no('rename');
      if (a.p_rev !== r.rev) return no('stale');
      const p = clone(r.plan), q = a.p_patch || {}, used = P.filter((x) => x.town === town).map((x) => x.slot), HOMES = { mix: 12, one: 15, duo: 18 }, str = (n) => (n < 10 ? 0 : 1 + Math.floor((n - 10) / 20));
      p.streets = p.streets || {}; p.public = p.public || {};
      const far = Math.max(0, ...used.map(str)), homes = (s) => (s ? HOMES[(p.streets[s] || {}).layout || 'mix'] : 10); let cur = Math.max(far, p.open | 0);
      for (; cur < 20; cur++) { let free = 0; for (let s = 0; s <= cur; s++) for (let i = 0; i < homes(s); i++) if (!used.includes(s ? 10 + 20 * (s - 1) + i : i)) free++; if (free >= 2) break; }
      for (const k of Object.keys(q)) if (!['open', 'streets', 'public'].includes(k)) return no('bad');
      if (has(q, 'open')) { if (!(Number.isInteger(q.open) && q.open >= 0 && q.open <= 20)) return no('bad'); if (q.open > cur + 1 || (q.open > cur && far < cur)) return no('bad_open'); p.open = q.open; }
      for (const [s, v] of Object.entries(q.streets || {})) {
        if (!/^([1-9]|1[0-9]|20)$/.test(s)) return no('bad'); if (+s > cur + 1) return no('bad_street');
        const o = { ...p.streets[s] };
        for (const [k, x] of Object.entries(v)) {
          if (k === 'layout' && (x || 'mix') !== (o.layout || 'mix') && used.some((n) => str(n) === +s)) return no('lived');
          if (k === 'name' && x && (len(x) > 8 || !x.trim())) return no('bad_name');
          if (k === 'name' && x && /badword/i.test(x)) return no('bad_words');
          if (k === 'look' && x !== null && !(Number.isInteger(x) && x >= 1 && x <= 9)) return no('bad');
          if (k === 'layout' && x !== null && !HOMES[x]) return no('bad');
          if (!['name', 'look', 'layout'].includes(k)) return no('bad');
          if (x === null || x === '') delete o[k]; else o[k] = x;
        }
        if (Object.keys(o).length) p.streets[s] = o; else delete p.streets[s];
      }
      for (const [k, x] of Object.entries(q.public || {})) if (x === null) delete p.public[k]; else p.public[k] = x;
      box[town] = { plan: p, rev: r.rev + 1, last: { uid: me, name: who.name, patch: clone(q), at: nowOf(S) } };
      return out(box[town]);
    }

    /* ---- Realtime：每个名字一个房间。presence 报谁在，broadcast 互相发消息（不发给自己） ---- */
    const later = (fn) => new Promise((resolve) => { S.inflight++; defer(() => { S.inflight--; let v; try { v = fn(); } catch (e) { v = 'error'; } resolve(v); }); });
    const fire = (ch, type, event, msg) => { for (const h of ch._on.slice()) if (h.type === type && (h.event === event || h.event === '*')) { try { h.cb(msg); } catch (e) { /* 别的页面的回调坏了不管 */ } } };
    const syncRoom = (room) => {
      meter('pres', 1 + room.subs.length);
      if (!S.lag) { for (const s of room.subs.slice()) fire(s, 'presence', 'sync', undefined); return; }
      const snap = clone(room.presence), subs = room.subs.slice();
      setTimeout(() => { for (const s of subs) if (s._joined) { s._snap = snap; fire(s, 'presence', 'sync', undefined); } }, S.lag);
    };
    function meter(kind, n) {
      const m = S.meter; if (!m) return;
      const t = Math.floor(nowOf(S) / 1000), k = kind === 'pres' ? 'psec' : null;
      m.msgs = (m.msgs || 0) + n; m[kind] = (m[kind] || 0) + n;
      m.sec = m.sec || {}; m.sec[t] = (m.sec[t] || 0) + n;
      if (k) { m[k] = m[k] || {}; m[k][t] = (m[k][t] || 0) + n; }
    }
    const opened = new Map();       // strict：这个客户端现在开着的频道（名字 → 频道）
    /** strict：这条频道报在场的次数用完了没有；用完了服务器把它关掉 */
    function overdrawn(ch) {
      if (!S.strict) return false;
      const now = nowOf(S), t = Math.max(ch._full || 0, now);
      if (t - now <= 4 * 6000) { ch._full = t + 6000; return false; }
      S.kicks = (S.kicks || 0) + 1; leave(ch, true); opened.delete(ch._name); if (ch._cb) ch._cb('CLOSED');
      return true;
    }
    function channel(name, o) {
      if (S.strict && opened.has(name)) return opened.get(name);
      const cfg = (o && o.config) || {};
      const key = (cfg.presence && cfg.presence.key) || 'anon-' + (++S.refs);
      const self = !!(cfg.broadcast && cfg.broadcast.self);
      const room = S.rooms[name] || (S.rooms[name] = { subs: [], presence: {} });
      const ch = {
        _cz: true, _name: name, _key: key, _ref: 'ref-' + (++S.refs), _on: [], _joined: false, _closed: false, _cb: null,
        on(type, filter, cb) { ch._on.push({ type, event: filter && filter.event, cb }); return ch; },
        subscribe(cb) {
          if (S.strict && ch._asked) return ch;
          ch._asked = true;
          ch._cb = cb || null;
          S.calls.push({ kind: 'channel', table: name, op: 'subscribe', uid: meNow(), cols: [] });
          const off = offMode(), mode = S.realtime || 'ok';
          later(() => {
            if (ch._closed || ch._joined) return;
            if (off) { if (off !== 'hang' && cb) cb('CHANNEL_ERROR', new Error('fetch failed')); return; }
            if (mode === 'never') return;
            if (mode === 'error') { if (cb) cb('CHANNEL_ERROR'); return; }
            ch._joined = true; room.subs.push(ch);
            if (S.meter) { S.meter.joins = (S.meter.joins || 0) + 1; meter('pres', 1); }
            if (cb) cb('SUBSCRIBED');
            fire(ch, 'presence', 'sync', undefined);            // 一进来先收到“现在都有谁”
          });
          return ch;
        },
        track(meta) {
          const m = clone(meta);
          return later(() => {
            if (!ch._joined) return 'timed out';
            if (overdrawn(ch)) return 'timed out';
            const list = (room.presence[key] || []).filter((x) => x.presence_ref !== ch._ref);
            list.push(Object.assign({}, m, { presence_ref: ch._ref }));
            room.presence[key] = list;
            syncRoom(room);
            return 'ok';
          });
        },
        untrack() { return later(() => { if (S.strict && (!ch._joined || overdrawn(ch))) return 'timed out'; leave(ch, false); return 'ok'; }); },
        presenceState() { return ch._joined ? clone(ch._snap || room.presence) : {}; },
        send(msg) {
          const m = clone(msg);
          S.calls.push({ kind: 'channel', table: name, op: 'send', uid: meNow(), cols: [m && m.event] });
          return later(() => {
            if (!ch._joined || !m || m.type !== 'broadcast') return 'error';
            meter('bcast', 1 + room.subs.length - (self ? 0 : 1));
            for (const s of room.subs.slice()) if (s !== ch || self) fire(s, 'broadcast', m.event, { type: 'broadcast', event: m.event, payload: clone(m.payload) });
            return 'ok';
          });
        },
        unsubscribe() { return removeChannel(ch); },
      };
      if (S.strict) opened.set(name, ch);
      return ch;
    }
    function leave(ch, close) {
      const room = S.rooms[ch._name];
      if (!room) return;
      if (close) { ch._closed = true; ch._joined = false; room.subs = room.subs.filter((s) => s !== ch); }
      const was = (room.presence[ch._key] || []).length, list = (room.presence[ch._key] || []).filter((x) => x.presence_ref !== ch._ref);
      if (list.length) room.presence[ch._key] = list; else delete room.presence[ch._key];
      if (S.strict && was === list.length) return;                // 本来就没报过在场：别人那边什么也没变
      syncRoom(room);
    }
    function removeChannel(ch) {
      if (S.strict && ch && ch._cz) return later(() => { if (ch._closed) return 'ok'; leave(ch, true); if (opened.get(ch._name) === ch) opened.delete(ch._name); if (ch._cb) ch._cb('CLOSED'); return 'ok'; });
      if (ch && ch._cz) leave(ch, true);
      return later(() => 'ok');
    }

    return { from, rpc, channel, removeChannel };
  }

  /** Realtime 断线：在线的频道都收到 CHANNEL_ERROR，在场的人清空（真的库之后会自己重连，这里不重连） */
  function dropRealtime(S) {
    for (const name of Object.keys(S.rooms)) {
      const room = S.rooms[name], subs = room.subs.slice();
      room.subs = []; room.presence = {};
      for (const ch of subs) { ch._joined = false; if (ch._cb) { try { ch._cb('CHANNEL_ERROR'); } catch (e) { /* 不管 */ } } }
    }
  }

  return { createState, client, plant, dropRealtime, SCHEMA, UUID };
});
