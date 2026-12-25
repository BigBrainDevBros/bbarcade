#!/usr/bin/env node
/* 《扎啤小镇》云存档的测试：不连真的 Supabase，用一张放在内存里的假表，规矩照 supabase/cozyville.sql 写
   （只有本人能读写自己那一行；写的时候带着“接着哪一版”）。真表的权限另外在数据库里测过。
   用法：node tests/cozyville.mjs <放了《扎啤小镇》的网站文件夹>
   查的事：新号存得上去；换一页读得回来；两台设备先后玩，旧的那页不会把新进度盖掉；
   断网时进度留在这台设备上，连上以后补交；换账号不串档；真的游戏规则跑在这套存储上也对。 */
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { pathToFileURL } from 'node:url';

const SITE = path.resolve(process.argv[2] || '');
const SRC = fs.readFileSync(path.join(SITE, 'zhapiville', 'cloud-save.js'), 'utf8');
const sleep = ms => new Promise(r => setTimeout(r, ms));
let pass = 0, fail = 0;
const ok = (cond, what) => { if (cond) { pass++; console.log('  ✓ ' + what); } else { fail++; console.log('  ✗ ' + what); } };

/* ---- 假后台：一张表，一个“断网”开关 ---- */
const backend = { rows: {}, offline: false, writes: 0 };
function client(getUid) {
  return {
    auth: { getSession: async () => ({ data: { session: getUid() ? { access_token: 't-' + getUid() } : null } }) },
    from() {
      const f = {}; let op = 'select', body = null;
      const q = {
        select() { return q; }, eq(c, v) { f[c] = v; return q; }, maybeSingle() { return q; },
        insert(b) { op = 'insert'; body = b; return q; }, update(b) { op = 'update'; body = b; return q; },
        then(res, rej) {
          return sleep(2).then(() => {
            if (backend.offline) throw new TypeError('fetch failed');
            const me = getUid();
            if (!me) return { data: op === 'select' ? null : [], error: op === 'select' ? null : { code: '42501' } };
            if (op === 'select') { const r = backend.rows[f.user_id]; return { data: r && f.user_id === me ? JSON.parse(JSON.stringify(r)) : null, error: null }; }
            if (op === 'insert') {
              if (body.user_id !== me) return { data: null, error: { code: '42501' } };
              if (backend.rows[me]) return { data: null, error: { code: '23505' } };
              backend.rows[me] = JSON.parse(JSON.stringify(body)); backend.writes++; return { data: [{ saved_at: body.saved_at }], error: null };
            }
            const r = backend.rows[f.user_id];
            if (!r || f.user_id !== me || (f.saved_at !== undefined && r.saved_at !== f.saved_at)) return { data: [], error: null };
            Object.assign(r, JSON.parse(JSON.stringify(body))); backend.writes++; return { data: [{ saved_at: r.saved_at }], error: null };
          }).then(res, rej);
        },
      };
      return q;
    },
  };
}
/* ---- 一台设备（一份 localStorage）上开一页 ---- */
function device() { const m = new Map(); return { getItem: k => (m.has(k) ? m.get(k) : null), setItem: (k, v) => { m.set(k, String(v)); }, removeItem: k => { m.delete(k); }, _m: m }; }
function page(dev, uid, name) {
  const auth = { status: uid ? 'in' : 'out', user: uid ? { id: uid } : null, name: name || '', ready: Promise.resolve(), on: () => () => {} };
  auth.client = client(() => (auth.user ? auth.user.id : null));
  const root = { BB: { auth, BACKEND: { url: 'https://x.invalid', key: 'k' } }, localStorage: dev, setTimeout, clearTimeout, console: { warn() {}, error() {} }, Promise, JSON, Date, Math, Object, Number, String };
  root.window = root;
  vm.runInNewContext(SRC, root);
  return { CZ: root.CZ, auth, root };
}
const A1 = 'aaaaaaaa-0000-4000-8000-000000000001', A2 = 'aaaaaaaa-0000-4000-8000-000000000002';

console.log('新号：存得上去，换一页读得回来');
const pc = device();
let p1 = page(pc, A1, '阿明');
let r = await p1.CZ.open();
ok(r.ok && r.isNew && p1.CZ.state === 'ready', '新号打开：没有存档，可以开始');
ok(p1.CZ.storage.getItem('town.save.v1') === null, '读不到别的东西');
p1.CZ.storage.setItem('__town_probe__', '1'); p1.CZ.storage.removeItem('__town_probe__');
ok(!p1.CZ.dirty, '游戏探路用的临时键不算改动');
p1.CZ.storage.setItem('town.save.v1', '{"coins":5}');
ok(p1.CZ.dirty && !backend.rows[A1], '改了以后先攒着');
ok(await p1.CZ.flush(), '现在就存：存上了');
ok(backend.rows[A1] && backend.rows[A1].save['town.save.v1'] === '{"coins":5}' && backend.rows[A1].saved_at > 0, '云端那一行是对的');
let p2 = page(pc, A1); r = await p2.CZ.open();
ok(r.ok && !r.isNew && p2.CZ.storage.getItem('town.save.v1') === '{"coins":5}', '同一台设备再开一页：读回来了');
const phone = device(); let p3 = page(phone, A1); r = await p3.CZ.open();
ok(r.ok && p3.CZ.storage.getItem('town.save.v1') === '{"coins":5}', '换一台设备：也读回来了');

console.log('两台设备先后玩：旧的那页不会把新进度盖掉');
p3.CZ.storage.setItem('town.save.v1', '{"coins":50}'); ok(await p3.CZ.flush(), '手机上接着玩，存上了');
p2.CZ.storage.setItem('town.save.v1', '{"coins":6}');
ok(!(await p2.CZ.flush()) && p2.CZ.state === 'taken', '电脑上那页（旧的）存不进去，停下来');
ok(backend.rows[A1].save['town.save.v1'] === '{"coins":50}', '云端还是手机上的新进度');
p2.CZ.storage.setItem('town.save.v1', '{"coins":7}'); await sleep(30);
ok(backend.rows[A1].save['town.save.v1'] === '{"coins":50}' && !p2.CZ.dirty, '停下以后再改也不会往上写');
ok(p2.CZ.fork && p2.CZ.fork.here.coins === 6 && p2.CZ.fork.there.coins === 50, '停下来的那页：摆出两份进度');
let p4 = page(pc, A1); r = await p4.CZ.open();
ok(r.ok && p4.CZ.storage.getItem('town.save.v1') === '{"coins":50}' && p4.CZ.fork && p4.CZ.fork.here.coins === 6, '没挑就刷新：先用最新的，再问一次');
p4.CZ.keep('there');

console.log('挑这台的那份：写回云端，别的设备跟着停下来挑');
{
  const A4 = 'aaaaaaaa-0000-4000-8000-000000000004', at = (n) => JSON.stringify({ name: '阿明', coins: n, xp: n, inv: { wood: n } }), S1 = 'town.save.v1';
  const m = device(), w = device(), a = page(m, A4); await a.CZ.open(); a.CZ.storage.setItem(S1, at(10)); await a.CZ.flush(); const from = a.CZ.base;
  const b = page(w, A4); await b.CZ.open(); b.CZ.storage.setItem(S1, at(30)); await b.CZ.flush();
  a.CZ.storage.setItem(S1, at(25)); ok(!(await a.CZ.flush()) && a.CZ.state === 'taken' && a.CZ.fork.here.xp === 25, '旧的那页停下来');
  a.CZ.keep('here'); const a2 = page(m, A4); await a2.CZ.open();   /* 界面在挑好以后刷新 */
  ok(!a2.CZ.fork && a2.CZ.storage.getItem(S1) === at(25) && a2.CZ.dirty, '挑这台的：刷新以后就是这份，不再问');
  ok(JSON.parse(a2.CZ.storage.getItem('town.ops.v1')).since === from + 300000, '记下是从哪一刻岔开的');
  ok(await a2.CZ.flush() && backend.rows[A4].save[S1] === at(25), '云端换成这份');
  ok(JSON.parse(m.getItem('cz.fork.' + A4)).save[S1] === at(30), '没挑的那份在这台设备上留着备份');
  b.CZ.storage.setItem(S1, at(31)); ok(!(await b.CZ.flush()) && b.CZ.state === 'taken' && b.CZ.fork.here.xp === 31 && b.CZ.fork.there.xp === 25, '另一台还开着的：也停下来挑，不会悄悄盖回去');
  /* 只差走路、看信这种小事：不拿来问 */
  b.CZ.keep('there'); const c = page(w, A4); await c.CZ.open(); const e = page(m, A4); await e.CZ.open();
  c.CZ.storage.setItem('town.settings.v1', '1'); await c.CZ.flush(); e.CZ.storage.setItem('town.settings.v1', '2'); await e.CZ.flush();
  ok(e.CZ.state === 'taken' && !e.CZ.fork, '钱、经验、背包都没变：不摆两份，直接接着最新的');
  /* 岔开超过两天：库里的账已经清掉了，只能以云端为准 */
  const f = page(m, A4); await f.CZ.open(); backend.offline = true; f.CZ.storage.setItem(S1, at(70)); await f.CZ.flush(); backend.offline = false;
  const k = 'cz.cache.' + A4, old = JSON.parse(m.getItem(k)); old.base -= 3 * 86400000; m.setItem(k, JSON.stringify(old));
  const g = page(w, A4); await g.CZ.open(); g.CZ.storage.setItem(S1, at(40)); await g.CZ.flush();
  const h = page(m, A4); await h.CZ.open(); ok(!h.CZ.fork && h.CZ.lost && h.CZ.storage.getItem(S1) === at(40), '岔开超过两天：接着云端的，并且说一声');
}

console.log('断网：进度留在这台设备上，连上以后补交');
backend.offline = true;
p4.CZ.storage.setItem('town.save.v1', '{"coins":60}');
ok(!(await p4.CZ.flush()) && p4.CZ.state === 'offline' && p4.CZ.dirty, '断网时存不上去，记着还没存');
backend.offline = false;
let p5 = page(pc, A1); r = await p5.CZ.open();
ok(r.ok && p5.CZ.storage.getItem('town.save.v1') === '{"coins":60}' && p5.CZ.dirty, '关掉再开：没交上去的那一份还在');
ok(await p5.CZ.flush() && backend.rows[A1].save['town.save.v1'] === '{"coins":60}', '连上以后补交成功');
/* 断网期间别处又玩过：这台设备上没交的那一份作废，以云端为准 */
backend.offline = true; p5.CZ.storage.setItem('town.save.v1', '{"coins":61}'); await p5.CZ.flush(); backend.offline = false;
let p6 = page(phone, A1); await p6.CZ.open(); p6.CZ.storage.setItem('town.save.v1', '{"coins":99}'); await p6.CZ.flush();
let p7 = page(pc, A1); r = await p7.CZ.open(); if (p7.CZ.fork) p7.CZ.keep('there');
ok(r.ok && p7.CZ.storage.getItem('town.save.v1') === '{"coins":99}' && !p7.CZ.dirty, '断网时别处玩过：以云端的新进度为准');
backend.offline = true; let p8 = page(device(), A1); r = await p8.CZ.open(); backend.offline = false;
ok(!r.ok && p8.CZ.state !== 'ready', '取不回存档就不开始（不会拿空白进度盖掉云端）');

console.log('刷新得快、关页面那一下来得晚：不误报，也不丢');
{
  const A3 = 'aaaaaaaa-0000-4000-8000-000000000003';
  const sent = []; const withFetch = (q) => { q.root.fetch = (u, o) => { sent.push({ u, o }); return Promise.resolve({ ok: true, json: async () => [] }); }; return q; };
  const d = device(), a = withFetch(page(d, A3)); await a.CZ.open();
  a.CZ.storage.setItem('town.save.v1', '{"coins":1}'); await a.CZ.flush();
  a.CZ.storage.setItem('town.save.v1', '{"coins":2}'); a.CZ._debug.beacon();
  const late = JSON.parse(sent.find((x) => /cz_saves/.test(x.u)).o.body);
  const b = page(d, A3); await b.CZ.open(); /* 新页面先打开，上一页的最后一下还在路上 */
  ok(b.CZ.storage.getItem('town.save.v1') === '{"coins":2}' && b.CZ.dirty, '刷新后马上就是关页面前的样子');
  Object.assign(backend.rows[A3], late); /* 现在才到 */
  b.CZ.storage.setItem('town.save.v1', '{"coins":3}');
  ok(await b.CZ.flush() && b.CZ.state !== 'taken' && backend.rows[A3].save['town.save.v1'] === '{"coins":3}', '上一页的最后一下晚到：认得是自己人，接着存');
  b.CZ.storage.setItem('town.save.v1', '{"coins":4}');
  Object.assign(backend.rows[A3], { saved_at: Date.now() + 5, device: b.CZ._debug.page.split('.')[0] + '.other' });
  ok(!(await b.CZ.flush()) && b.CZ.state === 'taken', '同一台设备上另外开着的一页接着玩了：照样停下来');
  /* 断网玩了几步，手机上又接着玩：以手机为准，说一声 */
  const c = page(d, A3); await c.CZ.open(); backend.offline = true; c.CZ.storage.setItem('town.save.v1', '{"coins":9}'); await c.CZ.flush(); backend.offline = false;
  const ph = page(device(), A3); await ph.CZ.open(); ph.CZ.storage.setItem('town.save.v1', '{"coins":20}'); await ph.CZ.flush();
  const e = page(d, A3); await e.CZ.open();
  ok(e.CZ.storage.getItem('town.save.v1') === '{"coins":20}' && !e.CZ.lost && e.CZ.fork && e.CZ.fork.here.coins === 9 && e.CZ.fork.there.coins === 20 && !e.CZ.fork.tab, '断网时玩了几步、别的设备又接着玩了：两份都在，等玩家挑');
  e.CZ.keep('there'); ok(!e.CZ.dirty && e.CZ.storage.getItem('town.save.v1') === '{"coins":20}' && !e.CZ.fork, '挑别处那份：接着云端的');
  const e2 = page(d, A3); await e2.CZ.open(); ok(!e2.CZ.fork, '挑过了就不再问');
  const g = page(device(), A3); await g.CZ.open(); ok(!g.CZ.lost, '没丢东西的时候不说');
  sent.length = 0; withFetch(g); g.CZ._debug.leaveTown();
  ok(sent.length === 1 && /cz_players\?uid=eq\./.test(sent[0].u) && sent[0].o.method === 'PATCH' && sent[0].o.keepalive && sent[0].o.body === '{"scene":""}', '关页面时告诉同镇的人“我走了”');
  sent.length = 0; withFetch(b); b.CZ._debug.leaveTown(); ok(sent.length === 0, '已经被别处接管的那一页关掉时不说');
}

console.log('换账号不串档');
let q1 = page(pc, A2, '小红'); r = await q1.CZ.open();
ok(r.ok && r.isNew && q1.CZ.storage.getItem('town.save.v1') === null, '同一台设备换个账号：是新号，看不到上一个人的进度');
pc.setItem('town.letter.v1', '{"seen":true}'); q1.CZ.storage.setItem('town.save.v1', '{"coins":1}'); await q1.CZ.flush();
ok(backend.rows[A2].save['town.letter.v1'] === '{"seen":true}', '“镇长的信看过了”跟着账号存上去');
let q2 = page(pc, A1); await q2.CZ.open();
ok(pc.getItem('town.letter.v1') === null && q2.CZ.storage.getItem('town.save.v1') === '{"coins":99}', '换回第一个账号：各是各的');
let q3 = page(device(), null); r = await q3.CZ.open();
ok(!r.ok, '没登录打不开存档');

console.log('真的游戏规则跑在这套存储上');
const net = await import(pathToFileURL(path.join(SITE, 'zhapiville', 'src', 'net', 'index.js')).href);
const A3 = 'aaaaaaaa-0000-4000-8000-000000000003';
let g1 = page(device(), A3, '阿土'); await g1.CZ.open();
let b1 = await net.createBackend({ mode: 'local', storage: g1.CZ.storage, auth: g1.auth, tickMs: 0 });
ok(b1.mode === 'local' && b1.persistent && b1.state && b1.state.name === '新来的', '游戏用云存档开了一个新号');
let res = await b1.act({ type: 'set_name', name: '阿土', quiet: true });
ok(res && res.ok && b1.state.name === '阿土', '改名成功');
await sleep(5); ok(await g1.CZ.flush(), '进度存上了');
const saved = JSON.parse(backend.rows[A3].save['town.save.v1']);
ok(saved.name === '阿土' && saved.uid === b1.state.uid, '云端的存档就是游戏里的状态');
b1.destroy();
let g2 = page(device(), A3, '阿土'); await g2.CZ.open();
let b2 = await net.createBackend({ mode: 'local', storage: g2.CZ.storage, auth: g2.auth, tickMs: 0 });
ok(b2.state.name === '阿土' && b2.state.uid === b1.state.uid && b2.state.coins === b1.state.coins, '换一台设备进城：同一个人，同样的家当');
b2.destroy();


/* ---- 有 jsdom 的话，再把登录页和首页那台机器在假浏览器里过一遍（第二个参数：jsdom 所在的 node_modules） ---- */
if (process.argv[3]) {
  const http = await import('node:http');
  const { createRequire } = await import('node:module');
  const { fileURLToPath } = await import('node:url');
  const require = createRequire(path.resolve(process.argv[3], 'x.js'));
  const { JSDOM, VirtualConsole } = require('jsdom');
  /* 假 supabase 库：前面接上假数据库（“城里只有真人”那些 cz_ 表，见 fake-cz-db.js） */
  const FAKE = Buffer.concat(['fake-cz-db.js', 'fake-supabase.js'].map((f) => Buffer.concat([fs.readFileSync(path.join(path.dirname(fileURLToPath(import.meta.url)), f)), Buffer.from('\n')])));
  const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json' };
  const server = http.createServer((req, res) => {
    let p = decodeURIComponent(new URL(req.url, 'http://x').pathname);
    if (p.endsWith('/')) p += 'index.html';
    if (p === '/bb/vendor/supabase.js') { res.writeHead(200, { 'content-type': TYPES['.js'] }); return res.end(FAKE); }
    const f = path.join(SITE, p);
    if (!f.startsWith(SITE) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { res.writeHead(404); return res.end('no'); }
    let body = fs.readFileSync(f);
    if (f.endsWith('.html')) body = Buffer.from(body.toString('utf8').replace(/<link[^>]+fonts\.g[^>]+>\n?/g, ''));
    res.writeHead(200, { 'content-type': TYPES[path.extname(f)] || 'application/octet-stream' }); res.end(body);
  });
  await new Promise(r => server.listen(0, '127.0.0.1', r));
  const BASE = 'http://127.0.0.1:' + server.address().port;
  let idn = 0;
  const fake = { users: {}, tables: { cm_saves: {}, cm_board: {}, cz_saves: {} }, rooms: {}, calls: [], badDomains: [], offline: false, newId: () => '00000000-0000-4000-8000-' + String(++idn).padStart(12, '0') };
  const until = async (fn, what, ms = 4000) => { const t = Date.now(); while (Date.now() - t < ms) { if (fn()) return true; await sleep(10); } console.log('    等不到：' + what); return false; };
  const errors = [];
  const open = async (url, store) => {
    const vc = new VirtualConsole(); vc.on('jsdomError', e => { if (!/Not implemented|Could not parse CSS/.test(String(e.message))) errors.push(String(e.message)); });
    const dom = await JSDOM.fromURL(BASE + url, { runScripts: 'dangerously', resources: 'usable', pretendToBeVisual: true, virtualConsole: vc,
      beforeParse(w) { w.__backend = fake; if (store) for (const [k, v] of Object.entries(store)) w.localStorage.setItem(k, v); w.fetch = (u) => Promise.resolve({ json: () => Promise.resolve(JSON.parse(fs.readFileSync(path.join(SITE, 'zhapiville', String(u)), 'utf8'))) }); } });
    await new Promise(r => { if (dom.window.document.readyState === 'complete') r(); else dom.window.addEventListener('load', r); });
    return dom.window;
  };
  console.log('登录页（假浏览器；游戏本身的画面要真浏览器才跑得起来，这里只看进城口）');
  let w = await open('/zhapiville/');
  ok(w.CZ && typeof w.CZ.gate === 'function' && w.BB.auth && w.BB.auth.client, '账号、云存档、登录页都加载了');
  let entered = false; w.CZ.gate().then(() => { entered = true; });
  await until(() => w.document.querySelector('.cz-gate form.cz-card'), '登录页出现');
  const form = w.document.querySelector('.cz-gate form.cz-card');
  ok(!!form && !entered, '没登录：出现登录页，游戏不开始');
  ok(!w.document.querySelector('.cz-gate a[href]:not(.cz-home)') && w.document.querySelectorAll('.cz-gate button').length === 2, '登录页上只有注册、登录和回游戏厅，没有“先逛逛”');
  ok((w.document.querySelector('.cz-gate .cz-credit') || {}).textContent === '作者 Luffy · 与 Claude 协作', '登录页底下有作者署名');
  const [user, pw] = form.querySelectorAll('input'); const [up, inn] = form.querySelectorAll('button');
  inn.click(); await sleep(20);
  ok(/用户名/.test(form.querySelector('.cz-err').textContent) && !entered, '什么都不填点登录：提示先填用户名');
  user.value = '小镇测试'; pw.value = 'abc'; up.click(); await sleep(60);
  ok(/6 位/.test(form.querySelector('.cz-err').textContent) && !entered, '密码太短注册不了，话说得明白');
  pw.value = 'secret-123'; up.click();
  ok(await until(() => entered, '注册后进城'), '注册成功：存档打开，放行');
  ok(w.CZ.state === 'ready' && w.CZ.uid === w.BB.auth.user.id && w.CZ.isNew, '是个新号，存档状态就绪');
  await sleep(320); ok(w.document.querySelector('.cz-gate').hidden, '登录页收起来了');
  const session = w.localStorage.getItem('bb.auth');
  w.close();
  w = await open('/zhapiville/', { 'bb.auth': session });
  entered = false; w.CZ.gate().then(() => { entered = true; });
  ok(await until(() => entered, '已登录直接进城') && !w.document.querySelector('.cz-gate form'), '已经登录过：不出现登录页，直接进城');
  w.close();
  w = await open('/zhapiville/');
  entered = false; w.CZ.gate().then(() => { entered = true; });
  await until(() => w.document.querySelector('.cz-gate form.cz-card'), '登录页出现');
  { const f = w.document.querySelector('.cz-gate form.cz-card'); const [u2, p2] = f.querySelectorAll('input'); u2.value = '小镇测试'; p2.value = 'wrong-pass'; f.querySelectorAll('button')[1].click();
    await until(() => f.querySelector('.cz-err').textContent, '报错'); ok(/不对/.test(f.querySelector('.cz-err').textContent) && !entered, '密码不对：进不去');
    p2.value = 'secret-123'; f.querySelectorAll('button')[1].click(); ok(await until(() => entered, '登录后进城'), '密码对了：进城'); }
  w.close();
  console.log('两台设备都玩过：进城前挑一份');
  {
    const lv = fs.readFileSync(path.join(SITE, 'zhapiville', 'src', 'data', 'content.js'), 'utf8').match(/LEVELS\s*=\s*\[([\d,\s]+)\]/), mine = fs.readFileSync(path.join(SITE, 'zhapiville', 'gate.js'), 'utf8').match(/var LV = \[([\d,\s]+)\]/), nums = (m) => m[1].split(',').map(Number).join();
    ok(lv && mine && nums(lv) === nums(mine), '牌子上的等级和游戏里的算法一样');
    const S1 = 'town.save.v1', sv = (n) => JSON.stringify({ name: '小镇测试', coins: n, xp: n, inv: { wood: n } });
    const play = async (choose) => {
      const uid = JSON.parse(session).user.id, row = fake.tables.cz_saves[uid] = { user_id: uid }; row.save = { [S1]: sv(300) }; row.saved_at = Date.now() - 60000; row.device = 'other.1';
      const s = await open('/zhapiville/', { 'bb.auth': session, ['cz.cache.' + uid]: JSON.stringify({ base: row.saved_at - 600000, dirty: true, page: 'old', at: Date.now() - 700000, was: '[]', save: { [S1]: sv(130) } }) });
      let go = false; s.CZ.gate().then(() => { go = true; });
      ok(await until(() => s.document.querySelectorAll('.cz-fork .cz-pick').length === 2, '两块牌子') && !go, '两块牌子摆出来，没挑之前游戏不开始');
      const t = [...s.document.querySelectorAll('.cz-pick')].map((b) => b.textContent.replace(/\s+/g, ''));
      ok(/这台设备/.test(t[0]) && /4级/.test(t[0].replace(/\s/g, '')) && /130/.test(t[0]) && /别的设备/.test(t[1]) && /300/.test(t[1]), '牌子上写着哪台设备、几级、多少钱');
      s.document.querySelector(`.cz-pick[data-pick="${choose}"]`).click();
      ok(await until(() => go, '进城') && s.CZ.storage.getItem(S1) === sv(choose === 'here' ? 130 : 300), '挑' + (choose === 'here' ? '这台' : '别处') + '的：就接着那一份');
      if (choose === 'here') ok(await until(() => fake.tables.cz_saves[uid].save[S1] === sv(130), '写回云端'), '挑这台的：云端也换成这一份');
      s.close();
    };
    await play('there'); await play('here');
  }
  console.log('新来的起名字、有新版本');
  {
    const verFile = path.join(SITE, 'zhapiville', 'version.json'), verNow = JSON.parse(fs.readFileSync(verFile, 'utf8'));
    const acts = []; const game = { state: { name: '新来的', xp: 0 }, act: async (m) => { acts.push(m); return { ok: true }; } };
    w = await open('/zhapiville/');
    entered = false; w.CZ.gate().then(() => { entered = true; });
    await until(() => w.document.querySelector('.cz-gate form.cz-card'), '登录页出现');
    const f = w.document.querySelector('.cz-gate form.cz-card'); const [u3, p3b] = f.querySelectorAll('input'); u3.value = '真名真姓'; p3b.value = 'secret-123'; f.querySelectorAll('button')[0].click();
    await until(() => entered, '注册后进城');
    let named = false; w.CZ.afterBoot(game, false).then(() => { named = true; });
    /* 名字在开头剧情里写在门牌上（游戏里的 ui/story.js，测试在 zhapiville-story.mjs）：登录页只把登录名递过去垫着，不弹卡片，也不自己改名 */
    ok(await until(() => named, '往下走') && !w.document.querySelector('.cz-gate input[name="nickname"]'), '新来的：登录页不拦着问名字，留给开头剧情问');
    ok(w.TOWN_LOGIN === '真名真姓' && acts.length === 0 && game.state.name === '新来的', '登录名只垫在门牌上：没有自动把它亮出去');
    ok(!w.document.querySelector('.cz-ver') && w.CZ._version.current === verNow.v, '是最新的一版：不弹更新');
    const back = w.fetch; w.fetch = (u) => (String(u) === 'version.json' ? Promise.resolve({ ok: true, json: async () => ({ v: 'newer', assets: [] }) }) : back(u));
    w.CZ._version.check();
    ok(await until(() => w.document.querySelector('.cz-ver') && !w.document.querySelector('.cz-ver').hidden, '更新的小卡'), '网站换了新版本：弹出“扎啤小镇更新了”');
    let hits = 0; w.addEventListener('pointerdown', () => { hits++; }); w.document.querySelector('.cz-ver').dispatchEvent(new w.Event('pointerdown', { bubbles: true })); ok(hits === 0, '点在小卡上不会让人物走过去');
    const [no3, go3] = w.document.querySelectorAll('.cz-ver button'); no3.click(); w.CZ._version.check(); await sleep(30); ok(w.document.querySelector('.cz-ver').hidden, '点“等会儿”：先收起来，不缠着人');
    w.CZ.storage.setItem('town.save.v1', '{"coins":77}'); go3.click();
    ok(await until(() => !w.CZ.dirty, '先存好') && Object.values(fake.tables.cz_saves).some((x) => x.save['town.save.v1'] === '{"coins":77}'), '点“刷新”：先把进度存好');
    w.close();
    const html = fs.readFileSync(path.join(SITE, 'zhapiville', 'index.html'), 'utf8'), map = JSON.parse(html.match(/<script type="importmap">(.+?)<\/script>/)[1]).imports;
    ok(html.includes(`<meta name="cz-version" content="${verNow.v}">`) && Object.entries(map).every(([k, v]) => v === k + '?v=' + verNow.v && fs.existsSync(path.join(SITE, 'zhapiville', k))) && Object.keys(map).includes('./src/game.js') && html.indexOf('importmap') < html.indexOf('type="module"'), '页面、模块和 version.json 是同一个版本号');
    ok(verNow.assets.length > 10 && verNow.assets.every((x) => fs.existsSync(path.join(SITE, 'zhapiville', x))), '更新时要重取的图都在');
  }
  console.log('首页的游戏机');
  w = await open('/');
  await until(() => w.document.querySelector('.machine.th-cozyville'), '扎啤小镇的机器');
  const m = w.document.querySelector('.machine.th-cozyville');
  ok(!!m && m.querySelector('.cab-start').getAttribute('href') === 'https://bbarcade.fun/zhapiville/' || (m && m.querySelector('.cab-start').getAttribute('href') === 'zhapiville/'), '首页有一台《扎啤小镇》的机器，按钮通向 /zhapiville/');
  ok(/作者\s*Luffy\s*·\s*与 Claude 协作/.test((w.document.querySelector('footer.bb-credit') || {}).textContent || ''), '首页最底下有作者署名');
  ok(w.document.querySelectorAll('.machine.lit').length === 2 && w.document.querySelectorAll('.machine.empty').length === 1, '两台亮着的机器，一个空机位');
  ok(m.querySelector('.cz-scene') && m.querySelectorAll('.s-art img.cz-item').length === 3 && m.querySelectorAll('.s-modes svg').length === 3, '屏幕里有画，介绍里三样东西、三件事');
  ok(m.querySelector('.cab-art').innerHTML.includes('#3e8948'), '机柜是它自己的草绿色');
  w.close(); server.close();
  ok(errors.length === 0, '页面脚本没有报错' + (errors.length ? '：' + errors.join(' | ') : ''));
}

/* ---------- 改名：玩家看得到的地方都是新名字，旧地址把人带过来 ---------- */
console.log('改名和新地址');
{
  /* 去掉注释再找，剩下的就是玩家会看到的字 */
  const bare = (f, t) => (/\.html$/.test(f) ? t.replace(/<!--[\s\S]*?-->/g, '') : t).replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|\s)\/\/ .*$/gm, '$1');
  const files = []; (function walk(d) { for (const e of fs.readdirSync(d, { withFileTypes: true })) { const p = path.join(d, e.name); if (e.isDirectory()) walk(p); else if (/\.(js|html)$/.test(e.name)) files.push(p); } })(path.join(SITE, 'zhapiville'));
  files.push(path.join(SITE, 'index.html'), path.join(SITE, 'bb', 'hub-cozyville.js'), path.join(SITE, 'cozyville', 'index.html'));
  const left = files.filter(f => /小城|COZYVILLE|Cozyville|bbarcade\.fun\/cozyville/.test(bare(f, fs.readFileSync(f, 'utf8')))).map(f => path.relative(SITE, f));
  ok(left.length === 0, '玩家看得到的地方没有旧名字了' + (left.length ? '：' + left.join('、') : ''));
  const page = fs.readFileSync(path.join(SITE, 'zhapiville', 'index.html'), 'utf8');
  ok(/<title>扎啤小镇/.test(page) && /og:title" content="扎啤小镇/.test(page), '网页标题和分享预览是新名字');
  const pics = [...page.matchAll(/https:\/\/bbarcade\.fun\/([^"]+\.png)/g)].map(m => m[1]);
  ok(pics.length > 0 && pics.every(p => fs.existsSync(path.join(SITE, p))), '分享预览的图在');
  for (const css of ['zhapiville/gate.css', 'bb/hub-cozyville.css']) {
    const miss = [...fs.readFileSync(path.join(SITE, css), 'utf8').matchAll(/url\(([^)]+)\)/g)].map(m => path.join(SITE, path.dirname(css), m[1])).filter(f => !fs.existsSync(f));
    ok(miss.length === 0, css + ' 里用到的图都在' + (miss.length ? '：缺 ' + miss.join('、') : ''));
  }
  const old = fs.readFileSync(path.join(SITE, 'cozyville', 'index.html'), 'utf8');
  const js = old.match(/<script>([\s\S]*?)<\/script>/)[1];
  const go = (search, hash) => { let to = ''; new Function('location', js)({ search, hash, replace(u) { to = String(u); } }); return new URL(to, 'https://bbarcade.fun/cozyville/').href; };
  const q = '?from=' + encodeURIComponent('阿明') + '&u=11111111-2222-4333-8444-555555555555';
  ok(go(q, '') === 'https://bbarcade.fun/zhapiville/' + q, '旧的邀请链接转过去，谁请的一个字不丢');
  ok(go('', '') === 'https://bbarcade.fun/zhapiville/' && go('?a=1', '#b') === 'https://bbarcade.fun/zhapiville/?a=1#b', '旧地址转到新地址');
  const cs = fs.readFileSync(path.join(SITE, 'zhapiville', 'cloud-save.js'), 'utf8'), lj = fs.readFileSync(path.join(SITE, 'zhapiville', 'src', 'net', 'local.js'), 'utf8');
  ok(/'cz_saves'/.test(cs) && /town\.save\.v1/.test(cs + lj), '存档的表名和键名没有跟着改：老进度找得到');
}

console.log('玩法');
{
  const src = path.join(SITE, 'zhapiville', 'src'), imp = (f) => import('file://' + path.join(src, f));
  /* 画图用的 three 是从网址引进来的，这里不画图，给个空的顶着 */
  const { register } = await import('node:module');
  register('data:text/javascript,' + encodeURIComponent(`export async function resolve(s, c, n) { return s.startsWith('https:') ? { url: 'data:text/javascript,export default 0', shortCircuit: true } : n(s, c); }`));
  const R = await imp('rules/index.js'), M = await imp('world/maps.js'), C = R.CONTENT, D = 86400000;
  const seasonOf = (now) => R.season(now); let t = Date.UTC(2026, 11, 22, 4); while (seasonOf(t) !== 'summer') t += D;
  const plot = (st, id, now) => { st.plot = { cells: { '1,1': { tilled: true, wetUntil: 0, crop: { id, plantedAt: now, at: now, grown: C.CROPS[id].growMs, harvests: 0 } } } }; st.stamina = undefined; return st; };
  const fresh = (now) => R.newState({ uid: 'u', name: '阿土', town: 't', slot: 0, now });
  let r = R.apply(plot(fresh(t), 'tomato', t), { type: 'harvest', x: 1, y: 1 }, t);
  ok(r.ok && r.state.plot.cells['1,1'].crop && r.state.plot.cells['1,1'].crop.id === 'tomato', '夏天的番茄收完接着长');
  let w = t; while (C.CROPS.tomato.seasons.includes(seasonOf(w))) w += D;
  r = R.apply(plot(fresh(w), 'tomato', w), { type: 'harvest', x: 1, y: 1 }, w);
  ok(r.ok && !r.state.plot.cells['1,1'].crop && r.state.inv.tomato >= 1, '过了季的番茄收完这一茬就没了，果子照拿');
  /* 种一格净赚多少：最好的不该是最差的几十倍 */
  const net = Object.entries(C.CROPS).filter(([, c]) => !c.regrow).map(([id, c]) => [id, c.value * 0.5 * (c.yield + c.bonus) - (c.seed || c.seedCost || c.seedPrice || 0)]);
  ok(net.every(([, v]) => v > 0), '每种菜种了都不亏（' + net.map(([id, v]) => id + ' ' + v.toFixed(0)).join('、') + '）');
  /* 一进野外就看得见自己：落脚的地方离门牌至少两格 */
  const maps = { town: M.buildTown(), wild: M.buildWild(), wild2: M.buildWild2(), wild3: M.buildWild3() }, T = 16;
  const bad = []; for (const [from, m] of Object.entries(maps)) for (const e of m.exits) { const to = maps[e.to]; if (!to || !e.spawn) continue;
    for (const p of to.props) if (/^gate_wild/.test(p.frame) && Math.abs(p.x - e.spawn.x) < 1.6 * T && p.y > e.spawn.y && p.y - e.spawn.y < 2.6 * T) bad.push(from + '→' + e.to);
    for (const x of to.exits) if (e.spawn.x >= x.x0 && e.spawn.x <= x.x1 && e.spawn.y >= x.y0 && e.spawn.y <= x.y1) bad.push(from + '→' + e.to + ' 落在出口上'); }
  ok(bad.length === 0, '走到哪张图都不会落在牌坊后面' + (bad.length ? '：' + bad.join('、') : ''));
  const cfg = fs.readFileSync(path.join(SITE, 'zhapiville', 'town-config.js'), 'utf8');
  const xmas = (iso) => { const w0 = {}, now = Date.parse(iso); new Function('window', 'Date', cfg)(w0, class extends Date { constructor(v) { super(v); } static now() { return now; } }); return w0.TOWN_XMAS; };
  ok(xmas('2026-12-22T12:00:00+08:00') && xmas('2027-01-06T23:00:00+08:00') && !xmas('2027-01-07T00:30:00+08:00') && !xmas('2026-11-30T23:00:00+08:00') && xmas('2026-12-01T00:10:00+08:00'), '圣诞装饰 12 月 1 日摆上、1 月 6 日过完自己收');
}

console.log(`\n${pass} 项通过，${fail} 项没过`);
process.exit(fail ? 1 : 0);
