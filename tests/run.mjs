#!/usr/bin/env node
/* 用假后台把拼好的网站跑一遍：《长明》的登录页（没登录进不去）、注册、登录、退出、换账号、以前没登录时的进度并进账号、
   断网、存档、榜、对台戏、首页的账号按钮。
   用法：node tests/run.mjs <拼好的网站文件夹> <jsdom 所在的 node_modules>
   这里不连真的 Supabase（测试环境连不上），只检查页面这边的逻辑；真后台的权限另外在数据库里测过。 */
import crypto from 'node:crypto';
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
async function open(url, storage, setup) {
  const vc = new VirtualConsole();
  vc.on('jsdomError', e => { if (!/Could not parse CSS|Not implemented/.test(String(e.message))) pageErrors.push(url + ' ' + e.message); });
  vc.on('error', (...a) => pageErrors.push(url + ' console.error ' + a.map(String).join(' ')));
  const dom = await JSDOM.fromURL(BASE + url, { runScripts: 'dangerously', resources: 'usable', pretendToBeVisual: true, virtualConsole: vc,
    beforeParse(w) {
      w.__backend = backend;
      w.CM = { reload() { w.__reloads = (w.__reloads || 0) + 1; } }; /* jsdom 不会真的刷新，记个数 */
      if (setup) setup(w);
      if (storage) for (const [k, v] of Object.entries(storage)) w.localStorage.setItem(k, v);
      w.matchMedia = w.matchMedia || (() => ({ matches: false, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {} }));
      w.HTMLElement.prototype.scrollIntoView = w.HTMLElement.prototype.scrollIntoView || function () {};
    } });
  const w = dom.window;
  await new Promise(r => { if (w.document.readyState === 'complete') r(); else w.addEventListener('load', r); });
  return w;
}
const dump = w => { const o = {}; for (let i = 0; i < w.localStorage.length; i++) { const k = w.localStorage.key(i); o[k] = w.localStorage.getItem(k); } return o; };
const gate = w => { const g = w.document.querySelector('.gate:not(.out)'); return g ? (g.querySelector('#g-paper').className.match(/is-(\w+)/) || [])[1] : ''; };
const inGame = w => !gate(w) && !!w.document.querySelector('#view .t-menu');
/* 打开《长明》，等到登录页稳定下来，或者已经开场 */
const game = async (storage, setup) => { const w = await open('/changming/', storage, setup); await until(() => ['sign', 'stop', 'pick'].includes(gate(w)) || inGame(w), '登录页或开场'); return w; };
const sign = (w, tab, name, pw, again) => {
  const d = w.document, t = d.querySelector(`.gate [data-t="${tab}"]`); if (t.getAttribute('aria-selected') !== 'true') t.click();
  d.querySelector('#g-name').value = name; d.querySelector('#g-pass').value = pw; if (tab === 'up') d.querySelector('#g-again').value = again === undefined ? pw : again;
  d.querySelector('#g-form').dispatchEvent(new w.Event('submit', { bubbles: true, cancelable: true }));
};
const err = w => w.document.querySelector('#g-err').textContent;
/* 登录页背后有没有能点能按的东西 */
const sealed = w => { const d = w.document, before = d.body.innerHTML.length;
  d.dispatchEvent(new w.KeyboardEvent('keydown', { key: 'Enter', bubbles: true })); d.dispatchEvent(new w.KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
  return !d.querySelector('#view').children.length && !d.querySelector('#overlays').children.length && !d.querySelector('[data-act]') && !w.CM.G.run && (!w.CM.net.room || w.BB.auth.status === 'in') && !!gate(w) && d.body.innerHTML.length === before; };
const mkRun = (w, seed, steps, at) => { const r = w.CM.newRun({ seed, mode: 'solo', len: 3 }); r.floor = steps; for (let i = 0; i < steps; i++) r.path.push(i + '-0'); r.savedAt = at; return r; };
const J = JSON.stringify, clone = x => JSON.parse(J(x));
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
    ok(E('') && E('x'.repeat(25)) && E('名'.repeat(25)) && E('a  b') === '' && E('a--b') && !E('鱼') && !E('a b') && !E('路飞_01') && !E('x'.repeat(24)) && !E('名'.repeat(24)) && !E('_'.repeat(24)), '长度和字符的限制');
    /* 老账号的地址一个都不能变；放不下的长名字换成一串指纹 */
    eq(L('名'.repeat(12)), 'p-' + '_540d'.repeat(12), '以前最长的十二个汉字：地址和以前一模一样');
    eq(L('名'.repeat(13)), 'q-' + crypto.createHash('sha256').update('名'.repeat(13)).digest('hex').slice(0, 40), '更长的汉字名：用指纹做地址');
    eq(L(' ' + '路'.repeat(20) + 'ABC '), L('路'.repeat(20) + 'abc'), '长名字也不分大小写、去两头空格');
    ok(L('名'.repeat(24)).length === 42 && L('名'.repeat(23) + '飞') !== L('名'.repeat(24)), '二十四个汉字放得进邮箱地址，差一个字就是另一个号');
    const src = process.argv[4] && fs.existsSync(process.argv[4]) ? fs.readFileSync(process.argv[4], 'utf8') : '';
    const m = /function local\(n\) \{[\s\S]*?\n  \}/.exec(src), dg = /function digest\(\w+\) \{[\s\S]*?\n  \}/.exec(src);
    if (m) {
      const theirs = new Function('cleanName', (dg ? dg[0] : '') + m[0] + '; return local;')(n => String(n == null ? '' : n).trim());
      const names = ['Luffy', '路飞', 'A_b9', 'ZORO_99', '娜美Nami', '  x1  ', '一二三四五六七八九十十一', 'aB_cD', '鿿一'].concat(dg ? ['名'.repeat(13), '名'.repeat(24), 'Aa_路'.repeat(6)] : []);
      ok(names.every(n => theirs(n) === L(n)), '和 FaceOff 源码里的 local() 逐个对照一致（' + names.length + ' 个名字）');
    } else console.log('  （没给 FaceOff 的 account.js，跳过源码对照）');
    w.close();
  }

  /* 2 没登录：只有登录页 */
  console.log('没登录');
  backend.badDomains = ['bigbraindevbros.github.io']; /* 模拟服务器不收第一个域名：应该自动换第二个 */
  let w = await game();
  let N = w.CM.net, A = w.BB.auth;
  eq([A.status, N.backend, gate(w)], ['out', 'bb', 'sign'], '没登录：整屏登录页');
  ok(sealed(w), '登录页背后没有开场、没有按钮，按键也没反应');
  ok(!/游客|先玩|跳过|不登录/.test(w.document.querySelector('.gate').textContent), '登录页上没有不登录就玩的口子');
  ok(!w.document.querySelector('.g-carry') && w.document.querySelector('[data-t="in"]').getAttribute('aria-selected') === 'true', '没有旧进度：不提进度，先给登录');
  ok(!!w.document.querySelector('.gate a[href="../"]'), '登录页上能回游戏厅');
  let bad = ''; try { await N.raceJoin('abcd', true); } catch (e) { bad = e.message; }
  eq(bad, 'noroom', '没登录：对台戏进不了班');
  eq(await w.BB.cloud.use('room'), null, '没登录：云端不给房间');
  sign(w, 'in', '', ''); eq(err(w), '先填用户名', '没填用户名有提示');
  sign(w, 'in', '路飞', ''); eq(err(w), '密码还没填', '没填密码有提示');
  sign(w, 'up', '路'.repeat(25), 'secret1'); eq(err(w), '用户名最多 24 个字', '注册：用户名太长有提示');
  sign(w, 'up', '路飞', '123'); eq(err(w), '密码至少 6 位', '注册：密码太短有提示');
  sign(w, 'up', '路飞', 'secret1', 'secret2'); eq(err(w), '两次输入的密码不一样', '注册：两次密码不一样有提示');
  eq([Object.keys(backend.users).length, gate(w)], [0, 'sign'], '填错的时候什么也没提交，还在登录页');
  sign(w, 'in', '路飞', 'secret1'); await until(() => err(w), '登录失败提示');
  eq([err(w), sealed(w)], ['用户名或密码不对', true], '没注册过的名字登录：提示不对，进不去');
  w.close();

  /* 3 以前没登录时玩出来的进度 → 注册 → 并进账号 */
  console.log('注册，旧进度并进账号');
  const tmp = await game(); const guestRun = clone(mkRun(tmp, 'GUESTRUN', 4, 1000)); tmp.close();
  const old = { 'cm.profile': J({ name: '小偶', sigil: '灯', runs: 2, wins: 1, best: 120, bestFloor: 7, bestWon: 0, daily: null, at: 900 }), 'cm.run': J(guestRun) };
  w = await game(old); N = w.CM.net; A = w.BB.auth;
  ok(/一起带进账号/.test(w.document.querySelector('.g-carry').textContent) && /没演完的一局/.test(w.document.querySelector('.g-carry').textContent) && /120/.test(w.document.querySelector('.g-carry').textContent), '登录页写明这台设备上的进度会一起带进账号');
  ok(sealed(w), '有旧进度也一样要先登录');
  eq(w.document.querySelector('[data-t="up"]').getAttribute('aria-selected'), 'true', '有旧进度：先给注册');
  eq(Object.keys(backend.tables.cm_saves).length, 0, '登录之前没有往云端写');
  sign(w, 'up', '路飞', 'secret1');
  await until(() => inGame(w), '注册后开场');
  const u1 = backend.users['p-_8def_98de@users.noreply.github.com'];
  ok(!!u1 && u1.meta.username === '路飞', '第一个域名被拒后自动用第二个，用户名写进了账号资料');
  ok(/云端存档已连上/.test(chip(w)) && /小偶/.test(chip(w)), '开场小牌写着“云端存档已连上”');
  ok(!!w.document.querySelector('[data-act="continue"]'), '开场有「续戏」：没演完的那局跟过来了');
  await until(() => backend.tables.cm_saves[u1.id] && backend.tables.cm_saves[u1.id].run, '那一局存到云端');
  eq([backend.tables.cm_saves[u1.id].profile.best, backend.tables.cm_saves[u1.id].profile.runs, JSON.parse(backend.tables.cm_saves[u1.id].run).seed], [120, 2, 'GUESTRUN'], '戏牌和没演完的那局都存到了账号里');
  eq(backend.tables.cm_board[u1.id] && [backend.tables.cm_board[u1.id].best, backend.tables.cm_board[u1.id].name], [120, '小偶'], '成绩上了英雄榜');
  eq([w.CM.store.get('guest'), w.CM.store.get('owner')], [null, u1.id], '云端收下以后，这台设备上不再另留一份');
  click(w, '[data-act="continue"]');
  ok(w.CM.G.run && w.CM.G.run.seed === 'GUESTRUN' && w.CM.G.run.path.length === 4, '点「续戏」接着演的就是那一局');
  await sleep(600); ok(!w.document.querySelector('.gate'), '登录页收走了');
  const signedIn = dump(w);
  w.close();

  /* 4 已经登录：直接进 */
  console.log('已经登录、退出');
  const seen = []; let sawSign = false;
  w = await game(signedIn, x => { const t = setInterval(() => { try { const g = gate(x); if (g) seen.push(g); if (g === 'sign') sawSign = true; } catch (e) { clearInterval(t); } }, 2); });
  ok(inGame(w) && !sawSign, '已经登录：不出现登录页，直接开场');
  N = w.CM.net; A = w.BB.auth;
  click(w, '[data-act="profile"]');
  ok(/路飞/.test(w.document.querySelector('#overlays .ov').textContent) && !w.document.querySelector('[data-act="pf-in"]'), '戏牌里是自己的账号和退出');
  w.CM.store.set('run', Object.assign(clone(guestRun), { floor: 5, savedAt: Date.now() + 5 }));
  click(w, '[data-act="pf-out"]'); await sleep(20); click(w, '[data-act="yes"]');
  await until(() => w.__reloads, '退出后刷新');
  eq([A.status, !!gate(w), JSON.parse(backend.tables.cm_saves[u1.id].run).floor], ['out', true, 5], '退出：先把最新的一局交给云端，再盖上登录页');
  let left = dump(w); w.close();
  eq(['cm.profile', 'cm.run', 'cm.owner', 'cm.guest', 'bb.auth'].filter(k => left[k]), [], '退出后这台设备上不留这个人的进度');
  w = await game(left);
  ok(gate(w) === 'sign' && sealed(w) && !w.document.querySelector('.g-carry'), '退出后再打开：回到登录页');

  /* 5 另一个老账号（FaceOff 那边注册的，第一个域名）登录 */
  backend.badDomains = [];
  const zoro = addUser('p-zoro@bigbraindevbros.github.io', 'swords3', 'Zoro');
  const zoroRun = clone(mkRun(w, 'ZORORUN', 9, 500));
  backend.tables.cm_saves[zoro.id] = { user_id: zoro.id, profile: { name: '', sigil: '刀', runs: 9, wins: 1, best: 300, bestFloor: 12, bestWon: 0, daily: null, at: 5 }, run: null, run_at: 0 };
  N = w.CM.net; A = w.BB.auth;
  sign(w, 'in', 'zoro', 'wrong-pass'); await until(() => err(w), '密码不对的提示');
  eq([err(w), gate(w), sealed(w)], ['用户名或密码不对', 'sign', true], '密码不对：有提示，进不去');
  sign(w, 'in', 'ZORO', 'swords3'); await until(() => inGame(w), '登录后开场');
  eq([A.name, N.status, N.profile.best, N.profile.sigil, N.displayName()], ['Zoro', 'cloud', 300, '刀', 'Zoro'], '老账号登录成功，不分大小写，拿到自己的云端戏牌');
  const board = await N.fetchBoard();
  eq(board.map(b => b.best), [120], '英雄榜读得到别人的成绩');
  let denied = false; try { await N.db.doc('board/' + u1.id).set({ name: 'x', best: 99999 }); } catch (e) { denied = true; }
  ok(denied && backend.tables.cm_board[u1.id].best === 120, '改不了别人的榜');
  denied = false; try { await N.db.doc('data/users/' + u1.id + '/profile').get(); } catch (e) { denied = true; }
  ok(denied, '读不了别人的存档');

  /* 6 演到一半，在别的页面退出了 */
  console.log('在别处退出');
  click(w, '[data-act="new"]'); await until(() => w.CM.G.run, '开了一局');
  const seedZ = w.CM.G.run.seed; w.CM.G.run.gold = 77;
  await w.BB.auth.client.auth.signOut();
  await until(() => gate(w), '盖上登录页');
  ok(!w.document.querySelector('#overlays .ov'), '开着的浮层都收了');
  await until(() => w.__reloads, '刷新');
  w.CM.store.set('run', { x: 1 }); /* 页面关掉前的最后一次自动存档 */
  left = dump(w); w.close();
  ok(!left['cm.run'] && !left['cm.owner'] && JSON.parse(left['cm.stashes'])[zoro.id].run.gold === 77, '演到一半的那局替这个账号收了起来，没有变成没主人的进度');
  w = await game(left);
  ok(sealed(w) && !w.document.querySelector('.g-carry'), '回到登录页，不露出上一个人的进度');
  sign(w, 'in', '路飞', 'secret1'); await until(() => inGame(w), '换一个人登录');
  eq([w.CM.net.profile.best, w.CM.store.get('run') && w.CM.store.get('run').seed === seedZ], [120, null], '换一个账号登录：拿到的是自己的，不带上一个人的');
  /* 这个标签页没收到通知，只是登录信息被清掉了（按后退回来时会这样） */
  w.localStorage.removeItem('bb.auth'); w.dispatchEvent(new w.StorageEvent('storage', { key: 'bb.auth', newValue: null }));
  await until(() => w.__reloads, '登录信息没了也回登录页'); ok(!!gate(w), '登录信息被清掉：盖上登录页');
  left = dump(w); w.close();
  w = await game(left); sign(w, 'in', 'Zoro', 'swords3'); await until(() => inGame(w), '第一个人回来');
  eq([w.CM.store.get('run').seed, w.CM.store.get('run').gold, w.CM.net.profile.best], [seedZ, 77, 300], '第一个账号再登录：演到一半的那局原样回来');
  w.close();

  /* 7 两边都有进度 */
  console.log('两边都有进度');
  backend.tables.cm_saves[zoro.id].run = J(zoroRun); backend.tables.cm_saves[zoro.id].run_at = 500;
  backend.tables.cm_saves[zoro.id].profile = { name: '三刀', sigil: '刀', runs: 9, wins: 1, best: 300, bestFloor: 12, bestWon: 0, daily: { day: '20261220', score: 50, floor: 3, won: 0 }, at: 5 };
  const before = clone(backend.tables.cm_saves[zoro.id]);
  const old2 = { 'cm.profile': J({ name: '小偶', sigil: '灯', runs: 2, wins: 1, best: 120, bestFloor: 7, bestWon: 0, daily: { day: '20261224', score: 80, floor: 4, won: 0 }, at: 900 }), 'cm.run': J(guestRun) };
  w = await game(old2); sign(w, 'in', 'zoro', 'swords3'); await until(() => gate(w) === 'pick', '选一局');
  const slips = [...w.document.querySelectorAll('.g-slip')];
  ok(slips.length === 2 && /第 4 步/.test(slips[0].textContent) && /第 9 步/.test(slips[1].textContent) && w.document.querySelector('.g-go').disabled, '两局都没演完：摆出来让玩家选，没选不能往下');
  const p2 = backend.tables.cm_saves[zoro.id].profile;
  eq([p2.name, p2.sigil, p2.runs, p2.wins, p2.best, p2.daily.score], ['三刀', '刀', 11, 2, 300, 80], '戏牌加到一起：局数和胜场相加，最高分取高的，艺名印记以账号的为先');
  eq([backend.tables.cm_saves[zoro.id].run === before.run, w.CM.store.get('guest').run.seed], [true, 'GUESTRUN'], '还没选的时候，两局都原样留着');
  const mid = dump(w); w.close();
  w = await game(mid); eq([gate(w), w.CM.net.profile.runs], ['pick', 11], '没选就关了页面：下次再问，局数不会重复加');
  w.document.querySelector('.g-slip[data-k="account"]').click(); w.document.querySelector('.g-go').click(); await until(() => inGame(w), '选账号里的');
  click(w, '[data-act="continue"]'); eq([w.CM.G.run.seed, w.CM.store.get('guest')], ['ZORORUN', null], '选账号里的：接着演那一局');
  w.close();
  backend.tables.cm_saves[zoro.id] = clone(before);
  w = await game(mid); w.document.querySelector('.g-slip[data-k="guest"]').click(); w.document.querySelector('.g-go').click(); await until(() => inGame(w), '选这台设备上的');
  click(w, '[data-act="continue"]'); eq(w.CM.G.run.seed, 'GUESTRUN', '选这台设备上的：接着演那一局');
  await until(() => JSON.parse(backend.tables.cm_saves[zoro.id].run).seed === 'GUESTRUN', '云端也换成选中的'); ok(true, '云端也换成了选中的那局');
  const keep = dump(w); w.close();

  /* 7b 两台设备轮着玩、同时玩 */
  console.log('两台设备换着玩');
  {
    const cat = addUser('p-cat@bigbraindevbros.github.io', 'meowmeow', 'Cat'), row = () => backend.tables.cm_saves[cat.id], prof = () => row().profile;
    const into = async (st) => { const x = await game(st); if (gate(x) === 'sign') sign(x, 'in', 'cat', 'meowmeow'); await until(() => inGame(x) || gate(x) === 'pick', '进门'); await sleep(30); return x; };
    const win = (x, n = 1) => { for (let i = 0; i < n; i++) x.CM.net.profile.runs++; x.CM.net.saveProfile(); };
    const put = (x, r) => { x.CM.G.run = r; x.CM.ui.save(true); };
    let a = await into(), b = await into();
    win(a, 2); await until(() => row() && prof().runs === 2, '甲存上'); win(b, 3); await until(() => prof().runs === 5, '乙存上');
    eq([prof().runs, b.CM.net.profile.runs], [5, 5], '两台都开着，各演完几局：局数加到一起，不会互相盖掉');
    a.CM.net.profile.best = 700; a.CM.net.saveProfile(); await sleep(60); b.CM.net.profile.name = '猫老板'; b.CM.net.saveProfile(); await sleep(60);
    eq([prof().best, prof().name, prof().runs], [700, '猫老板', 5], '一台破了纪录，一台改了艺名：两样都在');
    backend.loseReply = true; win(a); await until(() => a.CM.net.status === 'readonly', '回信丢了'); await a.CM.net.init(); await sleep(60);
    eq(prof().runs, 6, '写成了但回信丢了：补存时不会多算一局');
    /* 断网各玩各的 */
    let sa = dump(a), sb = dump(b); a.close(); b.close(); a = await into(sa); b = await into(sb); await sleep(40);
    backend.offline = true; win(a, 4); await until(() => a.CM.net.status === 'readonly', '甲断网'); sa = dump(a); a.close(); backend.offline = false;
    win(b, 2); await until(() => prof().runs === 8, '乙存上'); a = await into(sa); await until(() => prof().runs === 12, '补上');
    eq([prof().runs, a.CM.net.profile.runs], [12, 12], '断网时演完的几局，连上以后补进账号，关过页面也不丢');
    /* 没演完的一局：换设备接着演 */
    const r1 = clone(mkRun(a, 'CATRUN', 3, 10)); put(a, clone(r1)); await until(() => row().run && JSON.parse(row().run).seed === 'CATRUN', '那局存上');
    const b0 = dump(b); b.close(); b = await into(b0); click(b, '[data-act="continue"]'); eq([b.CM.G.run.seed, b.CM.G.run.floor], ['CATRUN', 3], '换一台设备：接着演同一局');
    const more = clone(r1); more.floor = 6; more.path = ['0-0', '1-0', '2-0', '3-0', '4-0', '5-0']; put(b, more); await until(() => JSON.parse(row().run).floor === 6, '往前演了');
    a.CM.ui.save(true); await until(() => a.__reloads, '甲那页跟上');
    eq([JSON.parse(row().run).floor, JSON.parse(a.localStorage.getItem('cm.run')).floor], [6, 6], '旧的那页还开着：不会盖回去，自己接上最新的');
    sa = dump(a); a.close(); a = await into(sa); ok(inGame(a), '再进来直接是最新的，不用选');
    /* 两台各开了一局 */
    more.floor = 7; more.path.push('6-0'); put(b, clone(more)); await until(() => JSON.parse(row().run).floor === 7, '乙又往前演');
    put(a, clone(mkRun(a, 'AAAA', 4, 20))); await until(() => a.document.querySelector('.g-slip'), '停下来挑').catch(() => {});
    ok(gate(a) === 'pick' && JSON.parse(row().run).seed === 'CATRUN' && !a.__reloads, '换了一局来演，云端那局却是别的设备的：停下来让玩家挑，云端先不动');
    a.document.querySelector('.g-slip[data-k="guest"]').click(); a.document.querySelector('.g-go').click(); await until(() => JSON.parse(row().run).seed === 'AAAA', '挑这台的');
    ok(!gate(a) && JSON.parse(a.localStorage.getItem('cm.run.other')).seed === 'CATRUN', '挑这台的：接着演，云端跟着换；另一局留了备份');
    backend.offline = true; b.CM.G.run = clone(mkRun(b, 'BBBB', 2, 30)); b.CM.ui.save(true); await sleep(60); backend.offline = false; sb = dump(b); b.close();
    b = await into(sb); ok(gate(b) === 'pick', '断网时另开了一局，再进门时先挑');
    sb = dump(b); b.close(); b = await into(sb); ok(gate(b) === 'pick' && JSON.parse(row().run).seed === 'AAAA', '没挑就关了：下次再问，两局都还在');
    b.document.querySelector('.g-slip[data-k="account"]').click(); b.document.querySelector('.g-go').click(); await until(() => inGame(b), '挑账号里的'); click(b, '[data-act="continue"]');
    eq(b.CM.G.run.seed, 'AAAA', '挑账号里的：接着那一局');
    /* 一台演完了，另一台还留着旧的 */
    a.CM.net.saveRun(null); a.CM.store.del('run'); await until(() => !row().run, '演完了'); sb = dump(b); b.close(); b = await into(sb);
    ok(inGame(b) && !b.document.querySelector('[data-act="continue"]'), '那一局在别处演完了：这台不会再接着演一遍');
    a.close(); b.close();
  }

  /* 8 断网 */
  console.log('连不上的时候');
  backend.offline = true;
  w = await game(); sign(w, 'in', 'zoro', 'swords3'); await until(() => err(w), '断网提示');
  eq([err(w), sealed(w)], ['连不上账号服务器，看看网络再试', true], '断网时登录：说连不上，不说密码错，也不说可以先不登录');
  w.close();
  const keepG = Object.assign({}, keep, { 'cm.guest': J({ profile: { name: '', sigil: '影', runs: 3, wins: 0, best: 999, bestFloor: 1, bestWon: 0, daily: null, at: 1 }, run: null }) });
  w = await game(keepG);
  eq([w.BB.auth.status, gate(w), sealed(w)], ['in', 'stop', true], '登录着但云端取不到：停在「再试一次」，不放进去');
  ok(!!JSON.parse(dump(w)['cm.guest']).profile, '还没并进去的进度留着');
  const cloudRun = backend.tables.cm_saves[zoro.id].run;
  w.document.querySelector('[data-g="yes"]').click(); await sleep(40); await until(() => gate(w) === 'stop', '还是连不上'); ok(true, '再试一次还是连不上：还停在这里');
  backend.offline = false;
  w.dispatchEvent(new w.Event('online')); await until(() => inGame(w), '网络回来');
  eq([w.CM.net.status, w.CM.net.profile.best, backend.tables.cm_saves[zoro.id].profile.best, backend.tables.cm_saves[zoro.id].run === cloudRun], ['cloud', 999, 999, true], '网络回来：自己进去了，进度并上了，云端那局没被动过');
  N = w.CM.net;
  /* 进门以后断网：照常演，连上再补 */
  backend.offline = true;
  N.profile.best = 1234; N.saveProfile(); await until(() => N.status === 'readonly', '写不上去');
  ok(!gate(w) && /云端暂时连不上/.test(chip(w)), '演到一半断网：不赶出去，小牌写着云端暂时连不上');
  let r = await N.signOut(); eq([r.ok, r.unsynced, w.BB.auth.status], [false, true, 'in'], '云端连不上时退出：先不退，交给界面问一句');
  backend.offline = false; await N.init(); await until(() => backend.tables.cm_saves[zoro.id].profile.best === 1234, '补存');
  eq(N.status, 'cloud', '网络回来后把断网时的成绩补存到云端');
  const keepZ = dump(w); w.close();
  /* 账号文件没加载出来 */
  w = await open('/changming/', keep, x => { Object.defineProperty(x, 'supabase', { get() { return undefined; }, set() {} }); });
  await until(() => gate(w) === 'stop', '账号没连上'); ok(sealed(w), '账号文件没加载出来：不放进去');
  w.close();

  /* 登录页自己没加载出来 */
  w = await open('/changming/', keep, x => { Object.defineProperty(x.CM, 'gate', { get() { return undefined; }, set() {} }); });
  await until(() => /登录页没加载出来/.test(w.document.body.textContent), '登录页没加载出来'); ok(!w.document.querySelector('#view .t-menu') && !w.CM.G.run, '登录页文件没加载出来：不开场');
  w.close();

  /* 9 首页 */
  console.log('首页');
  let h = await open('/', keepZ);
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
  /* 在首页退出后进游戏：要重新登录，上一个人的进度不露出来，先收着 */
  w = await game(afterOut); N = w.CM.net;
  eq([gate(w), N.profile.best, w.CM.store.get('owner'), Object.keys(w.CM.store.get('stashes')).length], ['sign', 0, null, 1], '在首页退出后进游戏：是登录页，上一个账号的进度收起来了');
  sign(w, 'in', 'Zoro', 'swords3'); await until(() => inGame(w), '再登录');
  eq([N.profile.best, w.CM.store.get('stashes')], [1234, null], '同一个账号再登录：进度回来了');
  const keep2 = dump(w); w.close();
  panel.querySelector('#bb-pass').value = 'swords3';
  panel.querySelector('#bb-form').dispatchEvent(new h.Event('submit', { bubbles: true, cancelable: true }));
  await until(() => h.BB.auth.status === 'in', '首页登录');
  ok(btn.classList.contains('in') && panel.hidden, '首页登录成功：币亮起来，面板收起');
  h.close();
  h = await open('/faceoff/');
  ok(/bigbraindevbros\.github\.io\/FaceOff\//.test(h.document.querySelector('meta[http-equiv="refresh"]').content), '/faceoff/ 转到 FaceOff 现在的地址');
  h.close();

  /* 10 对台戏：两个登录的 */
  console.log('对台戏');
  const a = await game(keep2), b = await game(signedIn);
  await until(() => a.CM.net.room && b.CM.net.room, '房间服务');
  const code = a.CM.net.raceCode();
  await a.CM.net.raceJoin(code, true);
  await b.CM.net.raceJoin(code, false);
  await until(() => a.CM.net.race.peers.length === 2 && b.CM.net.race.peers.length === 2, '两边互相看得到');
  ok(a.CM.net.race.amHost && !b.CM.net.race.amHost, '搭台的是班主');
  eq(b.CM.net.race.peers.filter(p => !p.isMe).map(p => p.name), ['三刀'], '看得到对方的名字');
  let started = null; b.CM.net.on((t, d) => { if (t === 'race-start') started = d; });
  a.CM.net.raceStart();
  await until(() => started, '开演通知');
  ok(started.seed === a.CM.net.race.cfg.seed, '对方收到同一张戏单');
  /* 没登录的旧页面直接连进频道：不算数 */
  backend.rooms['cm-r-' + code].state.ghost = [{ u: null, p: { n: '没登录的', g: '影', j: 1 } }]; backend.rooms['cm-r-' + code].chans.forEach(c => c._sync && c._sync());
  eq(a.CM.net.race.peers.map(p => p.name).includes('没登录的'), false, '没登录的人在班里不显示');
  delete backend.rooms['cm-r-' + code].state.ghost;
  await sleep(80); /* 开演时各自报到的那一下先走完 */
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
