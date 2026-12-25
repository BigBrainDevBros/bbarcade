#!/usr/bin/env node
/* 改用户名：账号文件、首页面板、《长明》戏牌、扎啤小镇的账号面板和进镇时跟着换名字。
   用法：node tests/rename.mjs <拼好的网站文件夹> <jsdom 所在的 node_modules>
   后台是假的（tests/fake-supabase.js）。数据库那边的规矩另有 tests/bb-rename.sql，在本地 Postgres 上跑。 */
import fs from 'node:fs';
import path from 'node:path';
import http from 'node:http';
import { createRequire } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';

const SITE = path.resolve(process.argv[2]), HERE = path.dirname(fileURLToPath(import.meta.url));
const { JSDOM, VirtualConsole } = createRequire(path.resolve(process.argv[3] || 'node_modules', 'x.js'))('jsdom');
const FAKE = ['fake-cz-db.js', 'fake-supabase.js'].map((f) => fs.readFileSync(path.join(HERE, f), 'utf8')).join('\n');
let pass = 0, fail = 0;
const ok = (c, what) => { if (c) { pass++; console.log('  ✓ ' + what); } else { fail++; console.log('  ✗ ' + what); } };
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8' };
const server = http.createServer((req, res) => {
  let p = decodeURIComponent(new URL(req.url, 'http://x').pathname); if (p.endsWith('/')) p += 'index.html';
  if (p === '/bb/vendor/supabase.js') { res.writeHead(200, { 'content-type': TYPES['.js'] }); return res.end(FAKE); }
  const f = path.join(SITE, p); if (!f.startsWith(SITE) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { res.writeHead(404); return res.end('no'); }
  let b = fs.readFileSync(f); if (f.endsWith('.html')) b = b.toString('utf8').replace(/<link[^>]+fonts\.g[^>]+>\n?/g, '');
  res.writeHead(200, { 'content-type': TYPES[path.extname(f)] || 'application/octet-stream' }); res.end(b);
});
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const BASE = 'http://127.0.0.1:' + server.address().port, sleep = (ms) => new Promise((r) => setTimeout(r, ms)), errors = [];
const until = async (fn, what, ms = 5000) => { const t = Date.now(); while (Date.now() - t < ms) { if (fn()) return true; await sleep(10); } console.log('    等不到：' + what); return false; };
let idn = 0;
const B = { users: {}, tables: { cm_saves: {}, cm_board: {}, cz_saves: {} }, rooms: {}, calls: [], badDomains: [], offline: false, newId: () => '00000000-0000-4000-8000-' + String(++idn).padStart(12, '0') };
async function open(url, store) {
  const vc = new VirtualConsole(); vc.on('jsdomError', (e) => { if (!/Not implemented|Could not parse CSS/.test(String(e.message))) errors.push(url + ' ' + e.message); });
  const w = (await JSDOM.fromURL(BASE + url, { runScripts: 'dangerously', resources: 'usable', pretendToBeVisual: true, virtualConsole: vc, beforeParse(w) {
    w.__backend = B; w.CM = { reload() {} }; w.matchMedia = () => ({ matches: false, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {} }); w.HTMLElement.prototype.scrollIntoView = () => {};
    w.fetch = () => new Promise(() => {}); for (const [k, v] of Object.entries(store || {})) w.localStorage.setItem(k, v);
  } })).window;
  await new Promise((r) => { if (w.document.readyState === 'complete') r(); else w.addEventListener('load', r); });
  await until(() => w.BB && w.BB.auth && w.BB.auth.status !== 'wait', '登录状态'); return w;
}
const sess = (w) => ({ 'bb.auth': w.localStorage.getItem('bb.auth') });
const click = (w, el) => el.dispatchEvent(new w.MouseEvent('click', { bubbles: true, cancelable: true }));
const submit = (w, f) => f.dispatchEvent(new w.Event('submit', { bubbles: true, cancelable: true }));

console.log('账号文件');
let w = await open('/'), A = w.BB.auth;
ok((await A.rename('谁啊')).code === 'auth', '没登录：改不了');
await A.signUp('Luffy', 'secret-123'); await A.signOut(); await A.signUp('阿满', 'secret-123'); await A.signOut(); await A.signIn('Luffy', 'secret-123');
const uid = A.user.id; let told = 0; A.on(() => told++);
ok(/先写/.test((await A.rename('  ')).error) && /最多 24/.test((await A.rename('x'.repeat(25))).error) && !B.renames, '写法不对的在本地就拦住');
ok(['鱼', 'x', 'Big Brain Pro', 'Mr. Luffy'.replace('. ', '.'), '阿·满', 'a-b_c', ' 前后 空格 '].every((n) => !A.nameError(n)) && ['a--b', '-a', 'a.', '😀', 'a/b', '<b>', '.', '·'].every((n) => A.nameError(n)), '一个字、中间隔一下的都行；乱写的不行');
ok(A._local('Big  Brain Pro') === A._local(' big brain pro ') && A._local('Big Brain Pro') !== A._local('BigBrainPro'), '多打的空格不影响登录');
ok(/已经有人用了/.test((await A.rename('阿满')).error) && A.name === 'Luffy', '有人用的名字：说清楚，名字不变');
ok(/太像别人/.test((await A.rename('阿 满')).error), '只和别人差个空格：不行');
ok(/不能用/.test((await A.rename('BADWORD')).error), '屏蔽词：不能用');
B.offline = true; ok(/还没改/.test((await A.rename('路飞')).error) && A.name === 'Luffy', '断网：说还没改'); B.offline = false;
B.noRename = true; ok(/没开通/.test((await A.rename('路飞')).error), '数据库那边还没装：说还没开通'); B.noRename = false;
let r = await A.rename('  草帽小子路飞Monkey_D_Luffy ');
ok(r.ok && A.name === '草帽小子路飞Monkey_D_Luffy' && A.was === 'Luffy' && A.user.id === uid && told > 0, '改成了长名字：编号没变，页面收到通知');
await A.signOut();
ok(!(await A.signIn('Luffy', 'secret-123')).ok && (await A.signIn('草帽小子路飞Monkey_D_Luffy', 'secret-123')).ok && A.user.id === uid, '旧名字登不上了，新名字登得上，还是同一个账号');
const other = await open('/'); ok(!(await other.BB.auth.signIn('阿满', 'secret-123')).error && /已经有人用了/.test((await other.BB.auth.rename('luffy')).error), '旧名字替他留着，别人改不成它'); other.close();

console.log('首页面板');
const D = w.document, P = D.querySelector('.bb-panel');
if (P.hidden) click(w, D.querySelector('#bb-acct-btn'));
click(w, P.querySelector('[data-bb="name"]'));
const box = () => P.querySelector('#bb-new');
ok(box() && box().value === A.name && !P.querySelector('[data-bb="name"]'), '点铅笔出来一个框，填着现在的名字');
box().value = '阿满'; submit(w, P.querySelector('#bb-rename')); await until(() => /有人用/.test(P.textContent), '报错');
ok(/有人用/.test(P.querySelector('#bb-err').textContent) && box().value === '阿满', '有人用：框还在，写着原因');
box().value = '路飞'; submit(w, P.querySelector('#bb-rename')); await until(() => !box(), '改完');
ok(P.querySelector('.bb-who b').textContent === '路飞' && D.querySelector('#bb-acct-btn .bb-face').textContent === '路' && !P.hidden, '改好：面板和右上角的币都换成新名字');
let store = sess(w); w.close();

console.log('《长明》戏牌');
w = await open('/changming/', store); A = w.BB.auth;
ok(await until(() => w.document.querySelector('#view .t-menu'), '开场'), '用新名字的登录直接进');
click(w, w.document.querySelector('[data-act="profile"]'));
const act = (a) => click(w, w.document.querySelector(`#overlays [data-act="${a}"]`)), ov = () => w.document.querySelector('#overlays .ov');
w.document.querySelector('#pf-name').value = ''; act('pf-name-edit');
w.document.querySelector('#pf-user').value = 'BADWORD'; act('pf-rename'); await until(() => /不能用/.test(ov().textContent), '报错');
ok(/不能用/.test(ov().textContent) && w.document.querySelector('#pf-user').value === 'BADWORD', '不能用：说原因，字还在框里');
w.document.querySelector('#pf-user').value = '船长路飞'; act('pf-rename'); await until(() => !w.document.querySelector('#pf-user'), '改完');
ok(A.name === '船长路飞' && /船长路飞/.test(ov().textContent) && w.CM.net.displayName() === '船长路飞', '改好：戏牌和没填艺名时的称呼都是新名字');
r = await A.rename('第四次'); ok(/最多改 3 次，1 月 20 日以后/.test(r.error), '改太勤：说哪天能再改');
store = sess(w); w.close();

console.log('扎啤小镇');
w = await open('/zhapiville/', store);
const boot = async (name) => { const game = { state: { name, xp: 9 }, acts: [], async act(a) { this.acts.push(a); this.state.name = a.name; return { ok: true }; } }; await w.CZ.afterBoot(game, false); return game.state.name; };
ok(await boot('路飞') === '船长路飞', '在别处改了用户名：镇上还叫旧用户名的，进镇时跟着换');
ok(await boot('镇上的老王') === '镇上的老王', '自己另起过名字的不动'); w.close();
{
  const G = path.join(SITE, 'zhapiville'), win = new JSDOM('<!doctype html><head></head><body><div id="ui"></div></body>', { url: 'https://bbarcade.invalid/zhapiville/' }).window;
  win.matchMedia = () => ({ matches: false, addEventListener() {}, removeEventListener() {} });
  for (const k of ['document', 'localStorage', 'matchMedia', 'Node', 'HTMLElement', 'getComputedStyle', 'CSS']) Object.defineProperty(globalThis, k, { value: win[k] || { escape: (s) => String(s) }, configurable: true, writable: true });
  Object.defineProperty(globalThis, 'window', { value: win, configurable: true, writable: true }); globalThis.fetch = () => new Promise(() => {});
  const mod = (p) => import(pathToFileURL(path.join(G, 'src', p)).href), core = await mod('ui/core.js'), { default: register } = await mod('ui/account.js'), { createLocal } = await mod('net/local.js');
  const calls = [], auth = { status: 'in', name: '路飞', user: { id: 'u' }, on: () => () => {}, async rename(n) { calls.push(n); if (n === '阿满') return { ok: false, error: '这个用户名已经有人用了' }; this.name = n; return { ok: true, name: n }; } };
  let backend = null; try { backend = createLocal({ auth, storage: win.localStorage, tickMs: 0 }); if (backend.then) backend = await backend; } catch (e) { errors.push('local.js ' + e.message); }
  const toasts = [], game = { backend, get state() { return backend.state; }, content: (await mod('rules/index.js')).CONTENT, sfx: { play() {} }, on: () => () => {} };
  core.setGame(game); register({ registerPanel: core.registerPanel, open: core.openByName, close: core.closePanel, toast: (t) => toasts.push(t), core }, game);
  core.openByName('account'); const $ = (q) => win.document.querySelector(q), press = (t) => [...win.document.querySelectorAll('.tn-b-account .tn-btn')].find((b) => b.textContent === t).click();
  $('.tn-b-pen').click(); ok($('[data-key="neu"]').value === '路飞', '账号面板：点铅笔出来一个框');
  const put = (v) => { $('[data-key="neu"]').value = v; $('[data-key="neu"]').dispatchEvent(new win.Event('input')); };
  put('阿满'); press('就叫这个'); await until(() => /有人用/.test($('.tn-b-account').textContent), '报错'); ok(/有人用/.test($('.tn-b-ferr').textContent) && $('[data-key="neu"]').value === '阿满', '有人用：写着原因，字还在');
  put('船长路飞Monkey_D_Luffy_00001'); press('就叫这个'); await until(() => !$('[data-key="neu"]'), '改完');
  ok($('.tn-b-who .tn-name').textContent === '船长路飞Monkey_D_Luffy_00001' && backend.state.name === '船长路飞Monkey_D_Luffy_00001' && /用“船长路飞/.test(toasts[0]), '改好：用户名和镇上的名字一起换，说清以后用新名字登录');
  $('.tn-b-pen').click(); press('不改了'); ok(!$('[data-key="neu"]') && calls.length === 2, '不改了：退回来，什么也没发');
}
ok(!errors.length, '过程中没有报错' + (errors.length ? '：' + errors.slice(0, 3).join(' | ') : ''));
console.log(`\n${pass} 项通过，${fail} 项没过`); server.close(); process.exit(fail ? 1 : 0);
