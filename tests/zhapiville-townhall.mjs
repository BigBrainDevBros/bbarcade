#!/usr/bin/env node
/* 《扎啤小镇》小镇管理：镇规划谁能看谁能改、自己家的栅栏院门、面板。
   前半是收发（几个假玩家，假数据库在 tests/fake-cz-db.js），中间是院子存取和老存档，后半是界面（要 jsdom）。
   真的数据库函数（supabase/zhapiville-townplan.sql）另外在 Postgres 16 里测过：权限、名单、屏蔽词、版本号、同时改、有人住不能换排法、街数和网页算的一样、撤销。

   用法：node tests/zhapiville-townhall.mjs <游戏文件夹或者拼好的网站文件夹> [装了 jsdom 的 node_modules] */
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { pathToFileURL, fileURLToPath } from 'node:url';

if (!process.argv[2]) { console.error('用法：node tests/zhapiville-townhall.mjs <网站> [node_modules]'); process.exit(2); }
let GAME = path.resolve(process.argv[2]);
if (!fs.existsSync(path.join(GAME, 'src', 'net', 'townplan.js'))) GAME = path.join(GAME, 'zhapiville');
const mod = (p) => import(pathToFileURL(path.join(GAME, 'src', p)).href), SELF = path.dirname(fileURLToPath(import.meta.url));
const FakeCz = createRequire(import.meta.url)('./fake-cz-db.js');
const { liveTownPlan, soloTownPlan, createTownPlan, mergePlan, trimPatch, townInfo, wirePlan } = await mod('net/townplan.js'), { liveMayor, createMayor } = await mod('net/mayor.js');
const rules = await mod('rules/index.js'), { cleanPlot } = await mod('net/town-live.js'), { FENCES } = await mod('data/yards.js'), { DECOR, SPOTS, cleanPlan, defaultPlan, decorAt } = await mod('data/townplan.js'), { streetName, homeLabel, streetsFor } = await mod('data/homes.js'), { LOOKS } = await mod('data/looks.js');
let pass = 0, fail = 0;
const ok = (c, what) => { if (c) { pass++; console.log('  ✓ ' + what); } else { fail++; console.log('  ✗ ' + what); } };
const section = (t) => console.log(t), same = (a, b) => JSON.stringify(a) === JSON.stringify(b), copy = (v) => JSON.parse(JSON.stringify(v));
const lost = []; process.on('unhandledRejection', (e) => lost.push(e));
const S = FakeCz.createState({ users: {}, now: () => Date.now(), defer: (fn) => setImmediate(fn) });
const rest = (ms = 20) => new Promise((r) => setTimeout(r, ms));

/* ------------------------------------------------------------------ 玩家 */
let n = 0;
function person(name, o = {}) {
  const uid = 'c0ffee55-0000-4000-8000-' + String(++n).padStart(12, '0'); S.users[uid] = true;
  FakeCz.plant(S, 'cz_players', { uid, name, look: { hair: 1, hairStyle: 1 }, town: o.town || 'T1', slot: n - 1 });
  const db = FakeCz.client(S, () => uid), q = async (p) => { const r = await p; if (r.error) throw r.error; return r.data; }, clean = { cleanName: (x) => String(x || '邻居').slice(0, 16), cleanLook: (l) => l || {} };
  const m = createMayor({ P: { uid, mayor: liveMayor(q, db, clean) } }), t = createTownPlan({ P: { uid, townplan: liveTownPlan(q, db, clean) }, mayor: m, getState: () => ({ town: o.town || 'T1', name }) });
  m.enter(); t.enter(); return { uid, name, m, t };
}
const row = (p) => S.tables.cz_players.find((x) => x.uid === p.uid);

section('规划本身');
{
  const a = mergePlan(defaultPlan(), { open: 1, streets: { 1: { name: '桃源', look: 3 } }, public: { sq_nw: 'statue' } });
  ok(a.open === 1 && streetName(a, 1) === '桃源' && decorAt(a, 'sq_nw') === 'statue' && decorAt(a, 'sq_ne') === 'flowers', '一份改动盖上去，没提到的照旧');
  ok(same(mergePlan(a, { open: 0, streets: { 1: { name: null, look: null } }, public: { sq_nw: null } }), defaultPlan()), '写 null 就回到本来的样子');
  ok(trimPatch(a, { open: 1, streets: { 1: { name: '桃源' } }, public: { sq_nw: 'statue' } }) === null && same(trimPatch(a, { open: 1, streets: { 1: { look: 4, name: '桃源' } } }), { streets: { 1: { look: 4 } } }), '改来改去又改回来的不送');
  ok(same(cleanPlan({ open: 'x', streets: { 99: { look: 1 }, 1: { look: 77, layout: 'zz' } }, public: { sq_nw: 'tank', nope: 'statue' } }), defaultPlan()), '网上来的怪东西丢掉');
}

section('库里还没有镇规划');
S.noPlan = true; const A = person('阿满'), B = person('老槐'), C = person('半夏'), all = [A, B, C]; S.mayor = { head: A.uid, how: 'named', voteFrom: null, notes: [] };
const pull = async () => { for (const p of all) { await p.m.pull(); await p.t.pull(); } }; await rest(); await pull();
ok(all.every((p) => p.t.status === 'off' && same(p.t.plan(), defaultPlan()) && p.t.last() === null), '大家都用本来的规划');
let r = await A.t.save({ streets: { 1: { look: 4 } } }); ok(!r.ok && /还没开放/.test(r.error.message || r.error.text || JSON.stringify(r)), '村长想定：说还没开放');

section('开了以后');
S.noPlan = false; await pull();
ok(all.every((p) => p.t.status === 'ok') && A.t.canEdit() && !B.t.canEdit(), '自己就好了；村长能改，别人只能看');
r = await B.t.save({ streets: { 1: { look: 4 } } }); ok(!r.ok && r.error.code === 'not_mayor' && !S.plan?.T1?.rev, '别人硬送：库里不收');
let heard = 0; const off = B.t.on(() => heard++); r = await A.t.save({ streets: { 1: { look: 4, name: ' 小竹街 ' } }, public: { sq_nw: 'fountain' } });
ok(r.ok && streetName(A.t.plan(), 1) === '小竹街' && A.t.last().name === '阿满', '村长定下来，自己马上看到'); await pull();
ok(heard === 1 && same(B.t.plan(), A.t.plan()) && B.t.last().name === '阿满' && B.t.last().patch.public.sq_nw === 'fountain', '别人也看到，还知道是谁改的'); off();
{ const got = []; wirePlan({ backend: { townplan: B.t }, world: { setPlan: (p) => got.push(p) } }); ok(got.length === 1 && streetName(got[0], 1) === '小竹街', '世界一搭好就拿到规划'); wirePlan({ backend: { townplan: B.t }, world: {} }); wirePlan({ backend: {} }); ok(true, '世界还不认识规划时不出错'); }
S.mayor.head = B.uid; await B.m.pull(); r = await B.t.save({ public: { park_n: 'swing' } }); ok(r.ok && B.t.last().name === '老槐', '换了村长，新的能改');
r = await A.t.save({ public: { park_n: 'chess' } }); await rest(); ok(!r.ok && !A.t.canEdit() && decorAt(S.plan.T1.plan, 'park_n') === 'swing', '卸任的改不了，页面自己也知道了'); S.mayor.head = A.uid; await pull();
S.plan.T1.rev++; r = await A.t.save({ public: { park_n: 'chess' } }); ok(!r.ok && r.error.code === 'stale' && A.t.status === 'ok', '有人抢先改过：先看新的'); r = await A.t.save({ public: { park_n: 'chess' } }); ok(r.ok, '看过再定就行');
r = await A.t.save({ streets: { 1: { name: '一二三四五六七八九' } } }); ok(!r.ok && r.error.code === 'bad_name', '街名最多 8 个字'); r = await A.t.save({ streets: { 1: { name: 'badword' } } }); ok(!r.ok && r.error.code === 'bad_words', '骂人的街名不收');
r = await A.t.save({ open: 1 }); ok(r.ok && streetsFor([0, 1, 2], A.t.plan()) === 1, '提前开一条街'); r = await A.t.save({ open: 2 }); ok(!r.ok && r.error.code === 'bad_open', '空着一条就不能再开');
ok((await A.t.save({ streets: { 1: { layout: 'duo' } } })).ok, '没人住的街能换排法'); row(C).slot = 12; r = await A.t.save({ streets: { 1: { layout: 'one' } } }); ok(!r.ok && r.error.code === 'lived', '有人住了就不能换'); ok((await A.t.save({ streets: { 1: { look: 7 } } })).ok, '风景还能换'); row(C).slot = 2;
{ const box = {}, t = createTownPlan({ P: { uid: 'me', townplan: soloTownPlan({ get: (k) => box[k], set: (k, v) => { box[k] = copy(v); } }) }, getState: () => ({ town: 'T1', name: '我' }) }); t.enter(); await t.pull(); r = await t.save({ public: { sq_nw: 'statue' } }); ok(t.canEdit() && r.ok && decorAt(t.plan(), 'sq_nw') === 'statue' && Object.keys(box).length === 1, '本机试玩：自己的镇随便改，存得住'); t.stop(); }
{ const t = townInfo({ state: { town: 'T1' }, backend: { townplan: A.t }, world: {} }, [{ uid: 'a', slot: 0 }, { uid: 'b', slot: 10 }]); ok(t.streets === 1 && t.used === 2 && t.free === t.capacity - 2, '世界没说镇什么样时，照名单自己算'); }

section('自己家的栅栏和院门');
const now = Date.now(), st = rules.newState({ uid: 'me', name: '阿禾', town: 'T1', slot: 0, now }), act = (s, a) => rules.apply(s, a, now + 1000);
ok(same(st.plot.yard, { fence: 'wood', shut: false }), '本来是木栅栏，门开着');
r = act(st, { type: 'yard', fence: 'stone' }); ok(r.ok && same(r.state.plot.yard, { fence: 'stone', shut: false }) && r.state.coins === st.coins && r.events.some((e) => e.type === 'yard' && e.fence === 'stone'), '换栅栏，不花铜板');
const s2 = act(r.state, { type: 'yard', shut: true }).state; ok(same(s2.plot.yard, { fence: 'stone', shut: true }), '关院门，栅栏不变'); ok(!act(st, { type: 'yard', fence: 'gold' }).ok && !act(st, { type: 'yard', shut: 'yes' }).ok, '没有的栅栏不收');
ok(FENCES.every((f) => act(st, { type: 'yard', fence: f.id }).ok), '六种都能换'); ok(same(rules.normalize(copy(s2)).plot.yard, s2.plot.yard), '存了再读，还是那样');
{ const w = cleanPlot(copy(s2.plot)); ok(same(w.yard, { fence: 'stone', shut: true }) && w.cells && JSON.stringify(w).length < 20000, '送到自己那一行里，邻居读得到'); ok(same(cleanPlot({ cells: {} }).yard, { fence: 'wood', shut: false }) && same(cleanPlot({ cells: {}, yard: { fence: '<b>', shut: 1 } }).yard, { fence: 'wood', shut: false }), '老网页存的没有院子：当木栅栏；乱写的也当木栅栏'); }
for (const [id, o] of Object.entries(JSON.parse(fs.readFileSync(path.join(SELF, 'zhapiville-oldsaves.json'), 'utf8')))) {
  const s = rules.normalize(copy(o.st)), t = act(s, { type: 'yard', fence: 'bamboo' }), back = t.ok ? copy(t.state) : s; delete back.plot.yard; delete s.plot.yard;
  ok(t.ok && same(back.plot, s.plot) && same(back.home, s.home) && same(back.bag, s.bag) && back.coins === s.coins, '老存档「' + id + '」换栅栏：地、家具、背包、铜板一样没动');
}

/* ================================================================== 界面 */
if (process.argv[3]) {
  const { JSDOM } = createRequire(path.join(path.resolve(process.argv[3]), 'x.js'))('jsdom');
  const win = new JSDOM('<!doctype html><body><div id="ui"></div></body>', { url: 'https://bbarcade.invalid/zhapiville/' }).window, doc = win.document, $ = (q) => doc.querySelector(q), $$ = (q) => [...doc.querySelectorAll(q)];
  win.HTMLCanvasElement.prototype.getContext = () => new Proxy({}, { get: (t, k) => t[k] || (() => {}), set: (t, k, v) => { t[k] = v; return true; } }); win.matchMedia = (q) => ({ matches: /reduced-motion/.test(q), media: q, addEventListener() {}, removeEventListener() {} }); win.HTMLElement.prototype.scrollTo = () => {};
  for (const k of ['document', 'localStorage', 'matchMedia', 'Node', 'HTMLElement', 'getComputedStyle', 'requestAnimationFrame']) Object.defineProperty(globalThis, k, { value: k === 'requestAnimationFrame' ? (f) => setTimeout(f, 0) : win[k], configurable: true, writable: true });
  Object.defineProperty(globalThis, 'window', { value: win, configurable: true, writable: true }); globalThis.addEventListener = win.addEventListener.bind(win); if (!globalThis.CSS) globalThis.CSS = { escape: (s) => String(s).replace(/["\\]/g, '\\$&') };
  globalThis.fetch = async () => ({ ok: false, status: 404 }); const warn = console.warn; console.warn = () => {};
  const core = await mod('ui/core.js'), reg = (await mod('ui/townhall.js')).default;
  let me = rules.newState({ uid: B.uid, name: '老槐', town: 'T1', slot: 0, now }), stateFns = [];
  const crowd = [{ uid: A.uid, name: '阿满', slot: 1, look: {}, plot: cleanPlot({ yard: { fence: 'iron' } }), online: true }, { uid: C.uid, name: '半夏', slot: 12, look: {}, plot: cleanPlot({}) }, { uid: 'x', name: '冬瓜', slot: 3, look: {} }];
  const game = { get state() { return me; }, rules, content: rules.CONTENT, now: () => Date.now(), on: () => () => {}, emit() {}, sfx: { play() {} }, world: { scene: 'home', townState: () => ({ town: 'T1', members: crowd }) },
    backend: { mayor: B.m, townplan: B.t, town: { members: async () => crowd }, now: () => Date.now(), on: (k, f) => { if (k === 'state') stateFns.push(f); return () => { stateFns = stateFns.filter((x) => x !== f); }; }, async act(a) { const r = rules.apply(me, a, Date.now()); if (r.ok) { me = r.state; for (const f of stateFns) f(); } return r; } } };
  core.setGame(game); const ui = { open: core.openByName, close: core.closePanel, registerPanel: core.registerPanel }; reg(ui, game);
  const key = (k) => $('[data-key="' + k + '"]'), click = async (k) => { const e = typeof k === 'string' ? key(k) : k; if (!e) throw new Error('没有 ' + k); e.dispatchEvent(new win.MouseEvent('click', { bubbles: true, cancelable: true })); await rest(); };
  const as = async (p) => { core.closePanel(); game.backend.mayor = p.m; game.backend.townplan = p.t; me = { ...me, uid: p.uid, name: p.name }; crowd[0] = p === A ? { ...crowd[0], uid: B.uid, name: '老槐' } : { ...crowd[0], uid: A.uid, name: '阿满' }; ui.open('townhall', { tab: 'home' }); await rest(40); }, text = () => $('.tn-th-card').textContent;
  S.plan = {}; row(C).slot = 12; await pull();

  section('面板：不是村长');
  await as(B); ok($$('.tn-th-tabs .tn-tab').length === 4 && $$('.tn-th-hit').length >= 22, '一张图、四个页签，' + $$('.tn-th-hit').length + ' 户都能点');
  ok(key('m:h1').getAttribute('aria-label') === homeLabel(1, B.t.plan()) + ' · 阿满' && /空着/.test(key('m:h5').getAttribute('aria-label')), '点得到谁住哪儿、哪户空着');
  ok($$('[data-key^="f:"]').length === 6 && key('gate') && /老槐/.test(text()), '先看到自己家：六种栅栏、一扇门'); await click('f:hedge'); ok(me.plot.yard.fence === 'hedge' && key('f:hedge').classList.contains('on') && !key('save'), '点一下就换，不用“定下来”'); await click('gate'); ok(me.plot.yard.shut && /开院门/.test(key('gate').textContent), '关上院门');
  await click('m:h1'); ok(/阿满/.test(text()) && !$('[data-key^="f:"]') && !key('gate'), '别人家：看得到是谁，动不了'); await click('m:h5'); ok(/空着/.test(text()), '空的那户写着空着');
  await click('tab:area'); await click('m:s1'); ok(text().includes(LOOKS[1].name) && !key('name') && !$('[data-key^="look:"]') && !$('[data-key^="lay:"]') && /1\/12/.test(text()), '住宅区：看得到名字、几户，改不了');
  await click('tab:public'); ok($$('[data-key^="spot:"]').length === SPOTS.length && !$('[data-key^="deco:"]'), '公共空间：看得到，改不了'); await click('tab:grow'); ok(/4\/22/.test(text()) && !key('open') && !key('plan'), '扩建：几户住了几户，没有按钮');

  section('面板：我是村长');
  await as(A); await click('m:h1'); ok(!$('[data-key^="f:"]') && !key('gate'), '村长也动不了别人家');
  await click('tab:area'); await click('m:s1'); ok(key('name') && $$('[data-key^="look:"]').length === 9 && $$('[data-key^="lay:"]').length === 3, '能改名、九种风景、三种排法'); ok(key('lay:one').disabled && key('lay:duo').disabled && !key('lay:mix').disabled, '有人住：排法锁着');
  await click('look:5'); ok(key('save') && !S.plan.T1 && key('look:5').classList.contains('on'), '点了先只在图上变，没有送出去'); await click('look:1'); ok(!key('save'), '点回原来的，就没有要定的了'); await click('look:5');
  await click('m:s2'); ok(!key('lay:duo').disabled, '下一条街没人住，排法能换'); await click('lay:duo');
  await click('tab:public'); ok($$('[data-key^="deco:"]').length === DECOR.length, '公共空间：十二样摆件'); await click('m:psq_ne'); await click('deco:fountain'); core.closePanel(); ui.open('townhall'); await rest(40); ok(key('save') && key('deco:fountain').classList.contains('on'), '改到一半关掉，再来还在');
  await click('save'); await rest(40); ok(S.plan.T1.rev === 1 && same(S.plan.T1.plan.streets, { 1: { look: 5 }, 2: { layout: 'duo' } }) && S.plan.T1.plan.public.sq_ne === 'fountain' && !key('save'), '定下来：一次送出去'); ok(/阿满/.test($('.tn-th-log').textContent) && /等 3 处/.test($('.tn-th-log').textContent), '写着上一次谁改了什么');
  await click('deco:statue'); await click('undo'); ok(!key('save') && key('deco:fountain').classList.contains('on') && S.plan.T1.rev === 1, '算了：回到定下来的样子');
  await click('tab:grow'); ok(key('open') && !key('open').disabled, '第 1 条有人住了：能提前开下一条'); await click('open'); await click('save'); await rest(40); ok(S.plan.T1.plan.open === 2 && /收回/.test(key('open').textContent), '开了；还空着就能收回');
  await as(B); await B.t.pull(); await rest(40); await click('tab:area'); await click('m:s1'); ok(text().includes(LOOKS[5].name), '别人那儿也换了');

  section('面板：库里还没有'); S.noPlan = true; await pull(); await as(A); await click('tab:area'); await click('m:s1'); await click('look:6'); await click('save'); await rest(40); ok(/还没开放/.test(doc.body.textContent) && key('look:6'), '照样看得了；按“定下来”说还没开放，改的还留着'); await click('undo'); core.closePanel(); console.warn = warn;
} else console.log('（没给 node_modules：界面那一半没测）');
for (const p of all) { p.m.stop(); p.t.stop(); }
ok(!lost.length, '全程没有漏掉的错' + (lost[0] ? '：' + (lost[0].stack || lost[0]) : ''));
console.log('\n' + pass + ' 项通过，' + fail + ' 项没过');
process.exit(fail ? 1 : 0);
