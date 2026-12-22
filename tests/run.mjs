#!/usr/bin/env node
/* 用假后台把拼好的网站跑一遍：游客、注册、登录、退出、换账号、存档、榜、对台戏、首页的账号按钮。
   用法：node tests/run.mjs <拼好的网站文件夹> <jsdom 所在的 node_modules>
   这里不连真的 Supabase（测试环境连不上），只检查页面这边的逻辑；真后台的权限另外在数据库里测过。 */
import fs from 'node:fs';
import path from 'node:path';
import http from 'node:http';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const SITE = path.resolve(process.argv[2]);
const require = createRequire(path.resolve(process.argv[3] || 'node_modules', 'x.js'));
const { JSDOM, VirtualConsole } = require('jsdom');
const HERE = path.dirname(fileURLToPath(import.meta.url));
/* 假 supabase 库：前面接上假数据库（《小城》“城里只有真人”那些 cz_ 表，见 fake-cz-db.js） */
const FAKE = Buffer.concat(['fake-cz-db.js', 'fake-supabase.js'].map((f) => Buffer.concat([fs.readFileSync(path.join(HERE, f)), Buffer.from('\n')])));

/* ---- 本机小服务器：把网站原样发出去，只把 supabase 库换成假的，去掉外链字体 ---- */
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8' };
const server = http.createServer((req, res) => {
  let p = decodeURIComponent(new URL(req.url, 'http://x').pathname);
  if (p.endsWith('/')) p += 'index.html';
  if (p === '/bb/vendor/supabase.js') { res.writeHead(200, { 'content-type': TYPES['.js'] }); return res.end(FAKE); }
  const f = path.join(SITE, p);
  if (!f.startsWith(SITE) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { res.writeHead(404); return res.end('no'); }
  let body = fs.readFileSync(f);
  if (f.endsWith('.html')) body = Buffer.from(body.toString('utf8').replace(/<link[^>]+fonts\.g[^>]+>\n?/g, ''));
  res.writeHead(200, { 'content-type': TYPES[path.extname(f)] || 'application/octet-stream' });
  res.end(body);
});
await new Promise(r => server.listen(0, '127.0.0.1', r));
const BASE = 'http://127.0.0.1:' + server.address().port;

/* ---- 假后台 ---- */
let idn = 0;
const backend = { users: {}, tables: { cm_saves: {}, cm_board: {} }, rooms: {}, calls: [], badDomains: [], offline: false,
  newId: () => '00000000-0000-4000-8000-' + String(++idn).padStart(12, '0') };
const addUser = (email, pass, username) => { const u = { id: backend.newId(), email, pass, meta: { username } }; backend.users[email] = u; return u; };

const sleep = ms => new Promise(r => setTimeout(r, ms));
const until = async (fn, what, ms = 4000) => { const t = Date.now(); while (Date.now() - t < ms) { if (fn()) return; await sleep(10); } throw new Error('等不到：' + what); };
const pageErrors = [];
async function open(url, storage) {
  const vc = new VirtualConsole();
  vc.on('jsdomError', e => { if (!/Could not parse CSS|Not implemented/.test(String(e.message))) pageErrors.push(url + ' ' + e.message); });
  vc.on('error', (...a) => pageErrors.push(url + ' console.error ' + a.map(String).join(' ')));
  const dom = await JSDOM.fromURL(BASE + url, { runScripts: 'dangerously', resources: 'usable', pretendToBeVisual: true, virtualConsole: vc,
    beforeParse(w) {
      w.__backend = backend;
      if (storage) for (const [k, v] of Object.entries(storage)) w.localStorage.setItem(k, v);
      w.matchMedia = w.matchMedia || (() => ({ matches: false, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {} }));
      w.HTMLElement.prototype.scrollIntoView = w.HTMLElement.prototype.scrollIntoView || function () {};
    } });
  const w = dom.window;
  await new Promise(r => { if (w.document.readyState === 'complete') r(); else w.addEventListener('load', r); });
  return w;
}
const dump = w => { const o = {}; for (let i = 0; i < w.localStorage.length; i++) { const k = w.localStorage.key(i); o[k] = w.localStorage.getItem(k); } return o; };
const game = async storage => { const w = await open('/changming/', storage); await until(() => w.CM && w.CM.net && w.CM.net.settled, '游戏脚本加载'); await w.CM.net.settled(); await until(() => w.CM.net.status !== 'wait', '认人结束'); return w; };
const click = (w, sel, root) => { const el = (root || w.document).querySelector(sel); if (!el) throw new Error('页面上找不到 ' + sel); el.dispatchEvent(new w.MouseEvent('click', { bubbles: true, cancelable: true })); return el; };
const chip = w => w.document.querySelector('#chipbox').textContent;

let pass = 0; const fails = [];
const ok = (cond, name) => { if (cond) pass++; else fails.push(name); console.log((cond ? '  ✓ ' : '  ✗ ') + name); };
const eq = (a, b, name) => ok(JSON.stringify(a) === JSON.stringify(b), name + (JSON.stringify(a) === JSON.stringify(b) ? '' : `（得到 ${JSON.stringify(a)}，应为 ${JSON.stringify(b)}）`));

try {
  /* 1 用户名换成内部地址：和 FaceOff 的规则对照 */
  console.log('用户名规则');
  {
    const w = await game();
    const L = w.BB.auth._local, E = w.BB.auth.nameError;
    eq(L('Luffy'), 'p-luffy', '英文名转小写');
    eq(L(' 路飞 '), 'p-_8def_98de', '汉字按编码写，去掉两头空格');
    eq(L('A_b9'), 'p-a_005fb9', '下划线也按编码写');
    ok(E('a') && E('x'.repeat(17)) && E('a b') && E('名'.repeat(13)) && !E('路飞_01') && !E('名'.repeat(12)), '长度和字符的限制');
    const src = process.argv[4] && fs.existsSync(process.argv[4]) ? fs.readFileSync(process.argv[4], 'utf8') : '';
    const m = /function local\(n\) \{[\s\S]*?\n  \}/.exec(src);
    if (m) {
      const theirs = new Function('cleanName', m[0] + '; return local;')(n => String(n == null ? '' : n).trim());
      const names = ['Luffy', '路飞', 'A_b9', 'ZORO_99', '娜美Nami', '  x1  ', '一二三四五六七八九十十一', 'aB_cD', '鿿一'];
      ok(names.every(n => theirs(n) === L(n)), '和 FaceOff 源码里的 local() 逐个对照一致（' + names.length + ' 个名字）');
    } else console.log('  （没给 FaceOff 的 account.js，跳过源码对照）');
    w.close();
  }

  /* 2 游客 → 注册 → 进度并进账号 */
  console.log('游客、注册、云端存档');
  backend.badDomains = ['bigbraindevbros.github.io']; /* 模拟服务器不收第一个域名：应该自动换第二个 */
  let w = await game();
  let N = w.CM.net, A = w.BB.auth;
  eq([A.status, N.status, N.backend], ['out', 'local', 'bb'], '没登录：游客，只存本机');
  ok(/游客/.test(chip(w)), '开场小牌写着游客');
  ok(!w.document.querySelector('claude-share') && !!w.document.querySelector('.t-foot a[href="../"]'), '开场没有 Claude 的分享按钮，有回首页的链接');
  N.profile.best = 120; N.profile.bestFloor = 7; N.profile.runs = 2; N.profile.name = '小偶'; N.saveProfile();
  ok(Object.keys(backend.tables.cm_saves).length === 0, '游客的进度没有往云端写');
  click(w, '[data-act="profile"]');
  const card = w.document.querySelector('#overlays .ov');
  ok(/还没登录/.test(card.textContent), '戏牌里有“还没登录”和登录按钮');
  click(w, '[data-act="pf-in"]');
  let sheet = [...w.document.querySelectorAll('#overlays .ov')].pop();
  click(w, '[data-act="lg-tab"][data-t="up"]', sheet);
  sheet.querySelector('#lg-name').value = '路飞'; sheet.querySelector('#lg-pass').value = 'secret1'; sheet.querySelector('#lg-again').value = 'secret2';
  click(w, '[data-act="lg-go"]', sheet);
  await sleep(30);
  ok(/不一样/.test(sheet.querySelector('#lg-err').textContent) && Object.keys(backend.users).length === 0, '两次密码不一样：不提交，给出提示');
  sheet.querySelector('#lg-again').value = 'secret1';
  click(w, '[data-act="lg-go"]', sheet);
  await until(() => A.status === 'in' && N.status === 'cloud', '注册后连上云端');
  await sleep(60);
  const u1 = backend.users['p-_8def_98de@users.noreply.github.com'];
  ok(!!u1 && u1.meta.username === '路飞', '第一个域名被拒后自动用第二个，用户名写进了账号资料');
  ok(!w.document.querySelector('#overlays .ov'), '登录成功后登录框和戏牌都关了');
  ok(/云端存档已连上/.test(chip(w)) && /小偶/.test(chip(w)), '开场小牌变成“云端存档已连上”');
  eq(backend.tables.cm_saves[u1.id] && backend.tables.cm_saves[u1.id].profile.best, 120, '游客时的戏牌并进了账号，存到云端');
  eq(backend.tables.cm_board[u1.id] && [backend.tables.cm_board[u1.id].best, backend.tables.cm_board[u1.id].name], [120, '小偶'], '成绩上了英雄榜');
  N.saveRun({ seed: 'ABCD', floor: 3, savedAt: Date.now() });
  await until(() => backend.tables.cm_saves[u1.id].run, '进行中的一局存到云端');
  ok(JSON.parse(backend.tables.cm_saves[u1.id].run).floor === 3, '进行中的一局存到了云端');
  w.CM.store.set('run', { seed: 'ABCD', floor: 5, savedAt: Date.now() + 5 });

  /* 3 退出 */
  console.log('退出、换账号');
  click(w, '[data-act="profile"]');
  click(w, '[data-act="pf-out"]');
  await sleep(20);
  click(w, '[data-act="yes"]');
  await until(() => A.status === 'out' && N.status === 'local', '退出');
  await sleep(30);
  eq(JSON.parse(backend.tables.cm_saves[u1.id].run).floor, 5, '退出前把更新的那一局交给了云端');
  eq([w.CM.store.get('profile'), w.CM.store.get('run'), w.CM.store.get('owner'), N.profile.best], [null, null, null, 0], '退出后这台设备上不留上一个人的进度');
  ok(/游客/.test(chip(w)), '小牌回到游客');

  /* 4 另一个老账号（FaceOff 那边注册的，第一个域名）登录 */
  backend.badDomains = [];
  const zoro = addUser('p-zoro@bigbraindevbros.github.io', 'swords3', 'Zoro');
  backend.tables.cm_saves[zoro.id] = { user_id: zoro.id, profile: { name: '', sigil: '刀', runs: 9, wins: 1, best: 300, bestFloor: 12, bestWon: 0, daily: null, at: 5 }, run: null, run_at: 0 };
  let r = await N.signIn('zoro', 'wrong-pass');
  eq([r.ok, r.error], [false, '用户名或密码不对'], '密码不对：提示“用户名或密码不对”');
  r = await N.signIn('ZORO', 'swords3');
  ok(r.ok && A.name === 'Zoro' && N.status === 'cloud', '老账号登录成功，用户名不分大小写');
  eq([N.profile.best, N.profile.sigil, N.displayName()], [300, '刀', 'Zoro'], '拿到的是自己的云端戏牌；没填艺名时用用户名');
  const board = await N.fetchBoard();
  eq(board.map(b => b.best).sort((x, y) => x - y), [120, 300], '英雄榜读得到别人的成绩，自己的成绩也补上了榜');
  let denied = false; try { await N.db.doc('board/' + u1.id).set({ name: 'x', best: 99999 }); } catch (e) { denied = true; }
  ok(denied && backend.tables.cm_board[u1.id].best === 120, '改不了别人的榜');
  denied = false; try { await N.db.doc('data/users/' + u1.id + '/profile').get(); } catch (e) { denied = true; }
  ok(denied, '读不了别人的存档');

  /* 5 断网 */
  console.log('连不上的时候');
  backend.offline = true;
  r = await N.signOut();
  eq([r.ok, r.unsynced, A.status], [false, true, 'in'], '云端连不上时退出：先不退，交给界面问一句');
  backend.offline = false;
  const keep = dump(w); w.close();
  backend.offline = true;
  w = await game(keep); N = w.CM.net; A = w.BB.auth;
  eq([A.status, N.status], ['in', 'local'], '登录着但云端连不上：照常能玩，只存本机');
  ok(/云端暂时连不上/.test(chip(w)), '小牌写着云端暂时连不上');
  r = await w.BB.auth.signIn('nobody', 'whatever');
  ok(!r.ok && /连不上账号服务器/.test(r.error), '断网时登录：提示连不上，不说密码错');
  backend.offline = false;
  await N.init(); await N.settled();
  eq(N.status, 'cloud', '网络回来后重新连上云端');
  w.close();

  /* 6 首页 */
  console.log('首页');
  let h = await open('/', keep);
  await until(() => h.BB && h.BB.auth && h.BB.auth.status === 'in', '首页认出登录状态');
  let btn = h.document.querySelector('#bb-acct-btn');
  ok(btn.classList.contains('in') && btn.textContent.trim() === 'Z' && /Zoro/.test(btn.getAttribute('aria-label')), '首页右上角是亮着的币，写着用户名第一个字');
  /* 首页自己认域名：在 bbarcade.fun 下「开始」按钮指向旁边的 changming/，在当前页面打开。测试跑在本机地址上，所以对着文件查。 */
  ok(h.document.querySelector('.machine[data-id="changming"] a.cab-start'), '《长明》的机器上有开始按钮');
  const hubSrc = fs.readFileSync(path.join(SITE, 'hub.js'), 'utf8'), hubHtml = fs.readFileSync(path.join(SITE, 'index.html'), 'utf8');
  ok(/bbarcade\\\.fun/.test(hubSrc) && /path: 'changming\/'/.test(hubSrc) && /if \(onSite\) \{ location\.href = url; return; \}/.test(hubSrc), '在 bbarcade.fun 下《长明》的入口是 /changming/，在当前窗口打开');
  ok(/class="plain-go" href="changming\/"/.test(hubHtml) && !/claude\.ai\/artifact/.test(hubHtml), '没开脚本时的入口也是 /changming/');
  click(h, '#bb-acct-btn');
  ok(!h.document.querySelector('#bb-acct-panel').hidden && /Zoro/.test(h.document.querySelector('#bb-acct-panel').textContent), '点开面板看到用户名和退出');
  click(h, '[data-bb="out"]');
  await until(() => h.BB.auth.status === 'out', '首页退出');
  ok(!btn.classList.contains('in') && h.document.querySelector('#bb-acct-panel').hidden, '退出后币暗下来，面板收起');
  click(h, '#bb-acct-btn');
  const panel = h.document.querySelector('#bb-acct-panel');
  panel.querySelector('#bb-name').value = 'zoro'; panel.querySelector('#bb-pass').value = 'nope';
  panel.querySelector('#bb-form').dispatchEvent(new h.Event('submit', { bubbles: true, cancelable: true }));
  await until(() => panel.querySelector('#bb-err') && !panel.querySelector('#bb-err').hidden, '首页登录失败提示');
  eq(panel.querySelector('#bb-err').textContent, '用户名或密码不对', '首页密码不对有提示');
  const afterOut = dump(h);
  /* 在首页退出后进游戏：上一个人的进度不露出来，先收着 */
  w = await game(afterOut); N = w.CM.net;
  eq([N.profile.best, w.CM.store.get('owner'), !!w.CM.store.get('stash')], [0, null, true], '在首页退出后进游戏：是干净的游客，上一个账号的进度收起来了');
  r = await N.signIn('Zoro', 'swords3');
  eq([r.ok, N.profile.best, w.CM.store.get('stash')], [true, 300, null], '同一个账号再登录：进度回来了');
  const keep2 = dump(w); w.close();
  panel.querySelector('#bb-pass').value = 'swords3';
  panel.querySelector('#bb-form').dispatchEvent(new h.Event('submit', { bubbles: true, cancelable: true }));
  await until(() => h.BB.auth.status === 'in', '首页登录');
  ok(btn.classList.contains('in') && panel.hidden, '首页登录成功：币亮起来，面板收起');
  h.close();
  h = await open('/faceoff/');
  ok(/bigbraindevbros\.github\.io\/FaceOff\//.test(h.document.querySelector('meta[http-equiv="refresh"]').content), '/faceoff/ 转到 FaceOff 现在的地址');
  h.close();

  /* 7 对台戏：一个登录的、一个游客 */
  console.log('对台戏');
  const a = await game(keep2), b = await game();
  await until(() => a.CM.net.room && b.CM.net.room, '房间服务');
  const code = a.CM.net.raceCode();
  await a.CM.net.raceJoin(code, true);
  await b.CM.net.raceJoin(code, false);
  await until(() => a.CM.net.race.peers.length === 2 && b.CM.net.race.peers.length === 2, '两边互相看得到');
  ok(a.CM.net.race.amHost && !b.CM.net.race.amHost, '搭台的是班主');
  eq(b.CM.net.race.peers.filter(p => !p.isMe).map(p => p.name), ['Zoro'], '游客看得到对方的名字');
  let started = null; b.CM.net.on((t, d) => { if (t === 'race-start') started = d; });
  a.CM.net.raceStart();
  await until(() => started, '开演通知');
  ok(started.seed === a.CM.net.race.cfg.seed, '游客收到同一张戏单');
  await b.CM.net.raceLeave();
  await until(() => a.CM.net.race.peers.length === 1, '对方离开');
  ok(true, '对方离开后名单更新');
  a.close(); b.close();

  eq(pageErrors, [], '页面脚本没有报错');
} catch (e) {
  fails.push('测试中断：' + (e && e.stack || e));
  console.log('  ✗ 测试中断：' + (e && e.stack || e));
}
server.close();
console.log(`\n通过 ${pass} 项，失败 ${fails.length} 项`);
if (pageErrors.length) console.log(pageErrors.join('\n'));
process.exit(fails.length ? 1 : 0);
