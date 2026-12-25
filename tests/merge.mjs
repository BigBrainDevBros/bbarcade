#!/usr/bin/env node
/* 合并账号：首页面板从头走到尾，加上三个游戏的存档见到“退回过”的记号怎么办。
   用法：node tests/merge.mjs <拼好的网站文件夹> <jsdom 所在的 node_modules> [FaceOff 的 src/meta 文件夹]
   后台是假的（tests/fake-supabase.js）。进度怎么并、怎么退在 tests/bb-merge.sql，在本地 Postgres 上跑。 */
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
console.log('首页面板');
const w = await open('/'), A = w.BB.auth, P = w.document.querySelector('#bb-acct-panel'), $ = (s) => P.querySelector(s), act = (a) => click(w, $('[data-bb="' + a + '"]'));
ok((await A.mergeLook('小号', 'secret-123')).code === 'auth', '没登录：不能合并');
await A.signUp('小号', 'secret-123'); const small = A.user.id; await A.signOut();
await A.signUp('草帽小子', 'secret-456'); const me = A.user.id;
B.cards = { [me]: { cz: { xp: 200, coins: 1000, pets: 1, town: 'T1', slot: 0 }, cm: { best: 700, runs: 4, run: true }, fo: { matches: 10, shells: 100, rp: 0 } }, [small]: { cz: { xp: 123456789, coins: 234, pets: 2, town: 'T1', slot: 4 }, cm: { best: 900, runs: 2, run: true } } };
click(w, w.document.querySelector('#bb-acct-btn')); ok($('[data-bb="merge"]') && $('[data-bb="out"]'), '登录以后：面板上有合并账号');
const fill = (n, p) => { $('#bb-other').value = n; $('#bb-opass').value = p; submit(w, $('#bb-merge')); }, err = () => { const e = $('#bb-err'); return e && !e.hidden ? e.textContent : ''; };
act('merge'); ok($('#bb-merge') && /留下的是「草帽小子」/.test(P.textContent) && !$('.bb-past'), '先说清楚留下的是哪个号');
fill('', ''); ok(/请填/.test(err()), '没填：说一声');
fill('小号', 'wrong-pass'); await until(err, '报错'); ok(/不对/.test(err()) && A.user.id === me, '密码不对：不行，自己还登录着');
fill('草帽小子', 'secret-456'); await until(() => /现在登录/.test(err()), '报错'); ok(/换另一个/.test(err()), '填了自己：说这就是现在的号');
B.noMerge = true; fill('小号', 'secret-123'); await until(() => /还没开通/.test(err()), '报错'); ok(/还没开通/.test(err()), '数据库那边还没装：说还没开通'); B.noMerge = false;
B.playing = true; fill('小号', 'secret-123'); await until(() => $('.bb-cards'), '两张卡');
ok(P.querySelectorAll('.bb-card').length === 2 && /草帽小子/.test($('.bb-card.mine').textContent) && /小号/.test($('.bb-card.theirs').textContent) && P.classList.contains('wide'), '两张卡并排');
ok(/经验200/.test($('.bb-card.mine').textContent) && /经验1.2 亿/.test($('.bb-card.theirs').textContent) && /铜板1,000/.test($('.bb-card.mine').textContent) && !/弹壳/.test($('.bb-card.theirs').textContent), '各有多少写在卡上，没玩过的不写');
ok(A.user.id === me && A.name === '草帽小子' && !w.localStorage.getItem('bb.merge') && JSON.parse(w.localStorage.getItem('bb.auth')).user.id === me, '另一个号的登录不留在这台设备上');
ok(!(B.merges || []).length && /还开着游戏/.test(err()), '看的时候什么都没并；有一边还开着游戏，先说');
const on = (k) => [...P.querySelectorAll('[data-k="' + k + '"]')].filter((x) => x.getAttribute('aria-checked') === 'true').map((x) => x.getAttribute('data-v')).join();
ok(on('house') === 'theirs' && on('run') === 'mine', '房子先替他挑经验高的那座');
act('mgo'); await until(() => /等一分钟/.test(err()) && !$('[data-bb="mgo"]').disabled, '报错'); ok(!B.merges.length, '还开着：不并，按钮还能再点'); B.playing = false;
click(w, $('.bb-card.mine [data-k="house"]')); click(w, $('.bb-card.theirs [data-k="run"]')); ok(on('house') === 'mine' && on('run') === 'theirs', '房子和没演完的一局都能换着挑');
act('mgo'); await until(() => $('.bb-ok'), '合好');
ok(B.merges[0].keep === me && B.merges[0].gone === small && B.merges[0].choices.house === 'mine' && B.merges[0].choices.run === 'theirs', '照玩家挑的合'); ok(/合好了/.test(P.textContent) && /铜板1,234/.test(P.textContent), '合完给他看加起来有多少');
act('mend'); ok($('.bb-who') && !P.classList.contains('wide'), '回到平常的面板');
const o = await open('/'); let r = await o.BB.auth.signIn('小号', 'secret-123'); ok(!r.ok && /并进别的账号/.test(r.error), '并掉的号登录：说它并走了'); o.close();
act('merge'); await until(() => $('.bb-past'), '并过的'); ok(/小号/.test($('.bb-past').textContent), '并过的号列在下面');
act('undo'); ok(/都回到/.test(P.textContent) && /会没有/.test(P.textContent) && !B.merges[0].undone, '退回之前说清楚会怎样'); act('mback'); ok($('#bb-merge') && !B.merges[0].undone, '不退也行');
await until(() => $('.bb-past'), '并过的'); act('undo'); act('mundo'); await until(() => $('.bb-ok'), '退回'); ok(B.merges[0].undone && /退回好了/.test(P.textContent) && P.querySelectorAll('.bb-card').length === 2, '退回：两个号又分开了'); act('mend');
r = await A.mergeLook('小号', 'secret-123'); ok(r.ok, '分开以后小号又能登录'); B.offline = true; ok((await A.merge(r.ticket, {})).code === 'net', '断网：说没连上'); B.offline = false;
ok((await A.merge('乱写', {})).code === 'used', '过期的条子不认');
w.close();

console.log('退回过的记号：别的设备别拿合并后的进度往上加');
{
  const src = fs.readFileSync(path.join(SITE, 'changming', 'cloud-bb.js'), 'utf8'), cut = (n) => src.slice(src.indexOf('  function ' + n + '('), src.indexOf('\n  }', src.indexOf('  function ' + n + '(')) + 4);
  const body = src.match(/ {2}(?:function|var) int\b[^\n]*/)[0] + '\n' + cut('newer') + '\n' + cut('merge') + '\nreturn merge;', merge = new Function(body)();
  const joined = { runs: 6, wins: 1, best: 900, at: 5 }, own = { runs: 4, wins: 1, best: 700, undo: 9 };
  ok(merge(joined, { ...joined, runs: 7 }, own).best === 700 && merge(joined, joined, own).runs === 4, '《长明》：以云端退回来的那份为准');
  ok(merge(own, { ...own, runs: 5 }, { ...own, runs: 6 }).runs === 7 && merge(own, { ...own, runs: 5 }, own).undo === 9, '《长明》：记号认过一次，以后照常合');
}
const FO = process.argv[4];
if (FO) {
  new Function(fs.readFileSync(path.join(FO, 'cloudsave.js'), 'utf8'))(); const C = Object.values(globalThis._foM).find((x) => x && x.merge && x.zombie);
  const joined = { career: { matches: 13 }, knife: 'k1' }, own = { career: { matches: 10 }, knife: 'k1', undo: 9 };
  ok(C.merge(joined, { career: { matches: 14 }, knife: 'k1' }, own, {}).career.matches === 10, 'FaceOff：以云端退回来的那份为准');
  const again = C.merge(own, { career: { matches: 11 }, knife: 'k1' }, { ...own, career: { matches: 12 } }, {}); ok(again.career.matches === 13 && again.undo === 9, 'FaceOff：记号认过一次，以后照常合');
}
ok(!errors.length, '页面没有报错' + (errors.length ? '：' + errors.slice(0, 3).join(' | ') : ''));
server.close(); console.log('\n' + pass + ' 条通过，' + fail + ' 条没过'); process.exit(fail ? 1 : 0);
