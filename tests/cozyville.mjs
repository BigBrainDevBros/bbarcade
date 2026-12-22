#!/usr/bin/env node
/* 《小城》云存档的测试：不连真的 Supabase，用一张放在内存里的假表，规矩照 supabase/cozyville.sql 写
   （只有本人能读写自己那一行；写的时候带着“接着哪一版”）。真表的权限另外在数据库里测过。
   用法：node tests/cozyville.mjs <放了《小城》的网站文件夹>
   查的事：新号存得上去；换一页读得回来；两台设备先后玩，旧的那页不会把新进度盖掉；
   断网时进度留在这台设备上，连上以后补交；换账号不串档；真的游戏规则跑在这套存储上也对。 */
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { pathToFileURL } from 'node:url';

const SITE = path.resolve(process.argv[2] || '');
const SRC = fs.readFileSync(path.join(SITE, 'cozyville', 'cloud-save.js'), 'utf8');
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
let p4 = page(pc, A1); r = await p4.CZ.open();
ok(r.ok && p4.CZ.storage.getItem('town.save.v1') === '{"coins":50}', '电脑刷新以后接着最新的玩');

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
let p7 = page(pc, A1); r = await p7.CZ.open();
ok(r.ok && p7.CZ.storage.getItem('town.save.v1') === '{"coins":99}' && !p7.CZ.dirty, '断网时别处玩过：以云端的新进度为准');
backend.offline = true; let p8 = page(device(), A1); r = await p8.CZ.open(); backend.offline = false;
ok(!r.ok && p8.CZ.state !== 'ready', '取不回存档就不开始（不会拿空白进度盖掉云端）');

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
const net = await import(pathToFileURL(path.join(SITE, 'cozyville', 'src', 'net', 'index.js')).href);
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
      beforeParse(w) { w.__backend = fake; if (store) for (const [k, v] of Object.entries(store)) w.localStorage.setItem(k, v); w.fetch = (u) => Promise.resolve({ json: () => Promise.resolve(JSON.parse(fs.readFileSync(path.join(SITE, 'cozyville', String(u)), 'utf8'))) }); } });
    await new Promise(r => { if (dom.window.document.readyState === 'complete') r(); else dom.window.addEventListener('load', r); });
    return dom.window;
  };
  console.log('登录页（假浏览器；游戏本身的画面要真浏览器才跑得起来，这里只看进城口）');
  let w = await open('/cozyville/');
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
  user.value = '小城测试'; pw.value = 'abc'; up.click(); await sleep(60);
  ok(/6 位/.test(form.querySelector('.cz-err').textContent) && !entered, '密码太短注册不了，话说得明白');
  pw.value = 'secret-123'; up.click();
  ok(await until(() => entered, '注册后进城'), '注册成功：存档打开，放行');
  ok(w.CZ.state === 'ready' && w.CZ.uid === w.BB.auth.user.id && w.CZ.isNew, '是个新号，存档状态就绪');
  await sleep(320); ok(w.document.querySelector('.cz-gate').hidden, '登录页收起来了');
  const session = w.localStorage.getItem('bb.auth');
  w.close();
  w = await open('/cozyville/', { 'bb.auth': session });
  entered = false; w.CZ.gate().then(() => { entered = true; });
  ok(await until(() => entered, '已登录直接进城') && !w.document.querySelector('.cz-gate form'), '已经登录过：不出现登录页，直接进城');
  w.close();
  w = await open('/cozyville/');
  entered = false; w.CZ.gate().then(() => { entered = true; });
  await until(() => w.document.querySelector('.cz-gate form.cz-card'), '登录页出现');
  { const f = w.document.querySelector('.cz-gate form.cz-card'); const [u2, p2] = f.querySelectorAll('input'); u2.value = '小城测试'; p2.value = 'wrong-pass'; f.querySelectorAll('button')[1].click();
    await until(() => f.querySelector('.cz-err').textContent, '报错'); ok(/不对/.test(f.querySelector('.cz-err').textContent) && !entered, '密码不对：进不去');
    p2.value = 'secret-123'; f.querySelectorAll('button')[1].click(); ok(await until(() => entered, '登录后进城'), '密码对了：进城'); }
  w.close();
  console.log('首页的游戏机');
  w = await open('/');
  await until(() => w.document.querySelector('.machine.th-cozyville'), '小城的机器');
  const m = w.document.querySelector('.machine.th-cozyville');
  ok(!!m && m.querySelector('.cab-start').getAttribute('href') === 'https://bbarcade.fun/cozyville/' || (m && m.querySelector('.cab-start').getAttribute('href') === 'cozyville/'), '首页多了一台《小城》的机器，按钮通向 /cozyville/');
  ok(/作者\s*Luffy\s*·\s*与 Claude 协作/.test((w.document.querySelector('footer.bb-credit') || {}).textContent || ''), '首页最底下有作者署名');
  ok(w.document.querySelectorAll('.machine.lit').length === 2 && w.document.querySelectorAll('.machine.empty').length === 1, '两台亮着的机器，一个空机位');
  ok(m.querySelector('.cz-scene') && m.querySelectorAll('.s-art img.cz-item').length === 3 && m.querySelectorAll('.s-modes svg').length === 3, '屏幕里有画，介绍里三样东西、三件事');
  ok(m.querySelector('.cab-art').innerHTML.includes('#3e8948'), '机柜是它自己的草绿色');
  w.close(); server.close();
  ok(errors.length === 0, '页面脚本没有报错' + (errors.length ? '：' + errors.join(' | ') : ''));
}

console.log(`\n${pass} 项通过，${fail} 项没过`);
process.exit(fail ? 1 : 0);
