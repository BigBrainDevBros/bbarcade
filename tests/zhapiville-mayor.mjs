#!/usr/bin/env node
/* 《扎啤小镇》村长和投票。
   前半是收发（几个假玩家，假数据库在 tests/fake-cz-db.js），中间是绶带、金章、旗子，后半是界面（要 jsdom）。
   真的数据库函数（supabase/zhapiville-mayor.sql）另外在 Postgres 16 里测过：一号一票、改投、投自己、新号、等级、票数不够、平票、代班、冒名贴公告。

   用法：node tests/zhapiville-mayor.mjs <游戏文件夹或者拼好的网站文件夹> [装了 jsdom 的 node_modules] */
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { pathToFileURL } from 'node:url';

if (!process.argv[2]) { console.error('用法：node tests/zhapiville-mayor.mjs <网站> [node_modules]'); process.exit(2); }
let GAME = path.resolve(process.argv[2]);
if (!fs.existsSync(path.join(GAME, 'src', 'net', 'mayor.js'))) GAME = path.join(GAME, 'zhapiville');
const mod = (p) => import(pathToFileURL(path.join(GAME, 'src', p)).href);
const FakeCz = createRequire(import.meta.url)('./fake-cz-db.js');
const { liveMayor, createMayor, MAYOR_NOTE_MAX } = await mod('net/mayor.js'), rules = await mod('rules/index.js'), { EVENTS } = await mod('data/village.js'), { dayIndex, dayStart } = await mod('rules/time.js');
let pass = 0, fail = 0;
const ok = (c, what) => { if (c) { pass++; console.log('  ✓ ' + what); } else { fail++; console.log('  ✗ ' + what); } };
const section = (t) => console.log(t);
const lost = []; process.on('unhandledRejection', (e) => lost.push(e));

/* ------------------------------------------------------------------ 假的钟：和 tests/zhapiville-chat.mjs 一个写法 */
const Real = { setTimeout, clearTimeout, setInterval, clearInterval, setImmediate, Date };
const DAY = 86400000, clock = { now: Date.UTC(2026, 11, 25, 6, 0, 0), seq: 0, timers: new Map() };       // 星期五，台北下午两点
const add = (fn, ms, args, every) => { const t = { id: ++clock.seq, at: clock.now + Math.max(0, Number(ms) || 0), fn, args, every, unref() { return t; }, ref() { return t; }, hasRef: () => false }; clock.timers.set(t.id, t); return t; };
const Fake = { setTimeout: (fn, ms, ...a) => add(fn, ms, a, 0), setInterval: (fn, ms, ...a) => add(fn, ms, a, Math.max(1, Number(ms) || 0)), clearTimeout: (t) => { if (t && t.id) clock.timers.delete(t.id); },
  Date: class extends Real.Date { constructor(...a) { if (a.length) super(...a); else super(clock.now); } static now() { return clock.now; } } };
Fake.clearInterval = Fake.clearTimeout;
const useClock = (set) => { for (const k of ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'Date']) globalThis[k] = set[k]; };
useClock(Fake);
const S = FakeCz.createState({ users: {}, now: () => Date.now(), defer: (fn) => Real.setImmediate(fn) });
async function drain() { for (let quiet = 0, i = 0; quiet < 3 && i < 20000; i++) { await new Promise((r) => Real.setImmediate(r)); quiet = S.inflight === 0 ? quiet + 1 : 0; } }
async function run(ms = 0) {
  const end = clock.now + ms; await drain();
  for (;;) {
    let next = null; for (const t of clock.timers.values()) if (t.at <= end && (!next || t.at < next.at || (t.at === next.at && t.id < next.id))) next = t;
    if (!next) break;
    clock.now = Math.max(clock.now, next.at); if (next.every) next.at = clock.now + next.every; else clock.timers.delete(next.id);
    next.fn(...next.args); await drain();
  }
  clock.now = end; await drain();
}
const jump = async (day, hour = 10) => { await run(Math.max(0, dayStart(clock.now) + (day - dayIndex(clock.now)) * DAY + hour * 3600000 - clock.now)); };
const FRI = dayIndex(clock.now), SAT = FRI + 1, MON = FRI - 4;

/* ------------------------------------------------------------------ 玩家 */
let n = 0;
function person(name, o = {}) {
  const uid = 'c0ffee55-0000-4000-8000-' + String(++n).padStart(12, '0'); S.users[uid] = true;
  FakeCz.plant(S, 'cz_players', { uid, name, look: { hair: 1, hairStyle: 1 }, town: o.town || 'T1', slot: (n - 1) % 10 });
  S.tables.cz_players.find((p) => p.uid === uid).created_at = new Date(clock.now - (o.days == null ? 9 : o.days) * DAY).toISOString();
  const db = FakeCz.client(S, () => uid), q = async (p) => { const r = await p; if (r.error) throw r.error; return r.data; };
  const m = createMayor({ P: { uid, mayor: liveMayor(q, db, { cleanName: (x) => String(x || '邻居').slice(0, 16), cleanLook: (l) => l || {} }) }, clock: () => clock.now });
  if (!o.away) m.enter(); return { uid, name, m };
}

section('这一周是对的');
ok(FRI % 7 === 4 && SAT % 7 === 5 && MON % 7 === 0, '今天算出来是星期五');

section('还没开张：库里没跑那份 SQL');
{
  S.noMayor = true; const a = person('早来的'); await run(2000);
  const b = await a.m.ballot(), v = await a.m.vote('c0ffee55-0000-4000-8000-000000000099');
  ok(a.m.status === 'off' && a.m.view() === null && !a.m.is(a.uid), '没有村长，也不报错');
  ok(!b.ok && b.error.code === 'not_ready' && !v.ok && v.error.msg === '镇上还没有村长', '硬去投：镇上还没有村长');
  S.noMayor = false; await run(200000); ok(a.m.status === 'ok' && a.m.view().who === null, '之后库里装好了：几分钟里自己就认出来，不用刷新'); a.m.stop();
  const solo = createMayor(); solo.enter(); ok(solo.status === 'off' && !(await solo.note('嗨')).ok, '本机试玩没有后台：一直是关着的'); solo.stop();
}
section('第一任村长');
const A = person('阿满'), B = person('同名的人'), C = person('小麦', { town: 'T2' }), D = person('刚来的', { days: 1 }), E = person('阿禾'); S.mayor = { head: A.uid, how: 'named', voteFrom: null }; for (const p of [A, B, C, D, E]) p.m.pull(); await run(3000);
{
  const v = C.m.view();
  ok(v.who.uid === A.uid && v.who.name === '阿满' && v.how === 'named' && !v.acting && !v.voting && v.voteFrom === null, '别的镇的人也看得到村长是谁');
  ok(A.m.view().mine && A.m.is(A.uid) && !B.m.view().mine && !B.m.is(B.uid) && B.m.is(A.uid), '认账号：只有他自己那边写着“是你”');
  S.tables.cz_players.find((p) => p.uid === B.uid).name = '阿满'; await B.m.pull(); ok(!B.m.view().mine && B.m.view().who.uid === A.uid, '别人改成一样的名字：不会变成村长');
  ok((await B.m.vote(A.uid)).error.code === 'closed', '还没开放投票：投不进去');
}
section('贴公告');
{
  ok((await B.m.note('我来贴一张')).error.code === 'not_mayor' && !(S.mayor.notes || []).length, '不是村长：贴不上');
  const code = async (t) => { const r = await A.m.note(t); return r.ok ? 'ok' : r.error.code; };
  ok(await code('   ') === 'empty' && await code('一二三四五六七八九十'.repeat(4) + '一') === 'too_long' && await code('badword') === 'bad_words', '空的、超过 ' + MAYOR_NOTE_MAX + ' 个字、骂人的：都贴不上');
  ok(await code('  今晚八点\n广场集合 ') === 'ok' && A.m.view().note.text === '今晚八点 广场集合' && A.m.view().noted, '贴上了，空格和换行收拾干净');
  await run(110000); ok(C.m.view().note.text === '今晚八点 广场集合', '两分钟里全镇都看得到');
  ok(await code('再来一条') === 'today', '一天一条');
  ok((await A.m.note(null)).ok && A.m.view().note === null, '贴错了可以撕下来'); await run(110000); ok(C.m.view().note === null, '撕了以后别人那边也没了');
  ok(await code('撕了再贴') === 'today', '撕掉再贴：算今天贴过了，刷不了屏');
}
section('挑一天办小活动');
{
  const lv = 5, town = 'T1', free = Object.keys(EVENTS).filter((k) => EVENTS[k].from <= lv), was = rules.eventOf(town, SAT, lv), kind = free.find((k) => k !== was), other = [0, 1, 2, 3, 4, 6].map((d) => rules.eventOf(town, MON + d, lv)).join();
  ok((await B.m.fest(SAT, kind)).error.code === 'not_mayor' && rules.eventOf(town, SAT, lv) === was, '不是村长：挑不了');
  ok((await A.m.fest(FRI, kind)).error.code === 'bad_day' && (await A.m.fest(MON + 7, kind)).error.code === 'bad_day', '只能挑明天到这周日');
  ok((await A.m.fest(SAT, kind)).ok && rules.eventOf(town, SAT, lv) === kind && rules.eventOf('T2', SAT, lv) === kind, '挑好：那天全镇都是这个活动');
  ok([0, 1, 2, 3, 4, 6].map((d) => rules.eventOf(town, MON + d, lv)).join() === other, '别的日子照旧');
  const hi = Object.keys(EVENTS).find((k) => EVENTS[k].from > 1); if (hi) { rules.setFest({ day: SAT, kind: hi }); ok(rules.eventOf(town, SAT, EVENTS[hi].from - 1) !== hi, '村子等级不够的活动开不出来'); await A.m.pull(); rules.setFest({ day: SAT, kind }); }
  ok((await A.m.fest(SAT + 1, kind)).error.code === 'picked', '一周一次，挑了不能改');
  await run(110000); ok(C.m.view().fest.kind === kind && C.m.view().fest.day === SAT, '别人那边也知道'); rules.setFest({ day: SAT, kind: 'nope' }); ok(rules.eventOf(town, SAT, lv) === was, '不认识的活动不理它');
}
section('周末投票');
{
  S.mayor.voteFrom = Math.floor(SAT / 7); await run(110000); ok(!A.m.view().voting && (await B.m.vote(C.uid)).error.code === 'closed', '星期五还投不了');
  let told = 0; const off = C.m.onChange(() => told++); await jump(SAT, 0.02); await run(30000); ok(C.m.view().voting && told > 0, '星期六凌晨四点一过：半分钟里自己开门'); off();
  const l = await B.m.ballot(); ok(l.ok && l.open && l.mine === null && l.bar === null && l.rows[0].uid === A.uid && !l.rows.some((r) => r.uid === D.uid), '名单里有现任村长，没有刚来的人');
  ok((await B.m.vote(B.uid)).error.code === 'self' && (await B.m.vote(D.uid)).error.code === 'no_pick', '不能投自己，不能投新来的');
  ok((await B.m.vote(C.uid)).ok && B.m.view().voted && (await A.m.vote(C.uid)).ok, '投一票');
  ok((await B.m.vote(E.uid)).ok, '改投另一个人'); const r = await A.m.ballot(), of = (u) => r.rows.find((x) => x.uid === u).n;
  ok(of(C.uid) === 1 && of(E.uid) === 1 && r.mine === C.uid && Object.keys(S.mayor.votes).length === 2, '改投不多算：一个号永远一票');
  ok(!JSON.stringify(r).includes('"voter') && r.rows.every((x) => Object.keys(x).sort().join() === 'look,n,name,town,uid'), '名单只有票数，看不出谁投了谁');
  const [x, y] = await Promise.all([B.m.vote(C.uid), B.m.vote(E.uid)]); ok(x.ok !== y.ok && Object.keys(S.mayor.votes).length === 2, '连点两下：只算一次');
  ok((await D.m.ballot()).bar === 'new' && (await B.m.ballot()).bar === null, '前天来的还不能投，住满三天的能投'); const F = person('小号', { days: 0 }); await run(1000); const fb = await F.m.ballot(); ok(fb.bar === 'new' && (await F.m.vote(A.uid)).error.msg === '住满三天才能投票', '刚注册的小号投不了'); F.m.stop();
  const G = person('一级的'); S.mayor.low = { [G.uid]: true }; await run(1000); ok((await G.m.vote(A.uid)).error.msg === '升到 3 级才能投票', '不到 3 级投不了'); G.m.stop();
  await jump(SAT + 2, 0.02); await run(30000); ok(!B.m.view().voting && (await B.m.vote(C.uid)).error.code === 'closed', '星期一凌晨四点关门');
}
section('代班、断线');
{
  S.mayor = { head: A.uid, how: 'vote', votes0: 4, acting: B.uid, voteFrom: null }; await B.m.pull(); await A.m.pull();
  ok(B.m.view().acting && B.m.view().mine && B.m.view().of.uid === A.uid && !A.m.view().mine && B.m.is(B.uid) && !B.m.is(A.uid), '村长几天没来：代班的人披绶带，也能贴公告');
  const G = person('断线的', { away: true }); const P = { uid: G.uid, mayor: { cleanName: String, cleanLook: (l) => l, view: async () => { throw new Error('net'); }, vote: async () => { throw new Error('net'); }, ballot: async () => { throw new Error('net'); } } }, m = createMayor({ P, clock: () => clock.now }); m.enter(); await run(60000);
  ok(m.status === 'err' && m.view() === null && (await m.vote(A.uid)).error.code === 'offline' && !(await m.ballot()).ok, '没连上：说没连上，不会当成投过了'); m.stop();
  const bad = createMayor({ P: { uid: G.uid, mayor: { cleanName: String, cleanLook: (l) => l, view: async () => ({ ok: true, day: FRI, mayor: { uid: '<x>' }, note: { text: 7 }, fest: { day: 'x', kind: 'constructor' }, votes: -3 }) } }, clock: () => clock.now }); bad.enter(); await run(1000);
  ok(bad.status === 'ok' && bad.view().who === null && bad.view().fest === null && bad.view().votes === 0, '库里来的怪数据：不认，不炸'); bad.stop();
}

section('绶带、金章、旗子');
{
  const { createMayorArt } = await mod('world/mayor.js'), J = JSON.parse(fs.readFileSync(path.join(GAME, 'assets', 'mayor.json'), 'utf8')), has = (k) => !!J.frames[k];
  const look = JSON.parse(fs.readFileSync(path.join(GAME, 'assets', 'mayor.json'), 'utf8')); const styles = new Set(Object.keys(look.frames).map((k) => /^my_s(\d+)\//.exec(k)).filter(Boolean).map((m) => +m[1]));
  ok(rules.CONTENT && styles.size >= 4 && [...styles].every((s) => has('my_s' + s + '/idle_down_0')), styles.size + ' 种发型都有绶带');
  const plots = [0, 1, 2].map((slot) => ({ slot, door: { x: 100 * slot, y: 50 } })), region = { dx: 1000, dy: 0, map: { id: 'town', plots } }; let v = null;
  const oldImg = globalThis.Image, oldFetch = globalThis.fetch; globalThis.fetch = async (u) => ({ ok: true, json: async () => J }); globalThis.Image = class { set src(x) { this.width = J.w || 1024; this.height = J.h || 1024; queueMicrotask(() => this.onload && this.onload()); } decode() { return Promise.resolve(); } };
  const W = createMayorArt({ game: { state: { slot: 0 }, backend: { mayor: { view: () => v } } }, art: { atlases: [], byName: {}, has, anim: () => null, frame: (k) => k }, gfx: { view: { css: 3 } }, time: () => 0, myUid: () => 'me', cur: () => region, towns: () => [{ region, town: 'T1', mine: true, bySlot: new Map([[0, { uid: 'me', slot: 0 }], [2, { uid: 'u2', slot: 2 }]]) }] });
  const draw = (f) => { const l = []; f({ add: (k, x, y, z, o) => l.push({ k, x, y, o }) }); return l; }, a = { x: 10, y: 20, look: { hairStyle: 1 } }, wear = (uid, more = {}, f = { key: 'walk_down_0' }, dir = 'down') => draw((d) => W.wear(d, uid, { ...a, ...more }, f, dir, 0, 0, uid !== 'me'));
  ok(draw((d) => W.draw(d)).length === 0 && wear('me').length === 0, '没有村长：什么也不画，图也不去取');
  v = { who: { uid: 'u2' } }; draw((d) => W.draw(d)); await run(50); const fl = draw((d) => W.draw(d));
  if (!fl.length) console.log('    （这台机器上没有真的图片解码，下面用不了）');
  ok(fl.length === 1 && /^my_flag/.test(fl[0].k) && fl[0].x > 1200 && fl[0].x < 1240, '旗子插在村长那一户门口');
  const w = wear('u2'); ok(w.length === 2 && w[0].k === 'my_s1/walk_down_0' && /^my_medal/.test(w[1].k), '村长身上有绶带，头顶有金章'); ok(wear('u3').length === 0 && wear('me').length === 0, '别人和我自己都没有');
  ok(wear('u2', {}, { key: 'walk_side_0' }, 'left')[0].o.flipX === true, '朝左走：绶带跟着翻'); ok(wear('u2', {}, null).length === 1, '骑着车：只有金章'); ok(wear('u2', { emote: 'e' }).length === 1, '冒表情的时候金章让一让');
  v = { who: { uid: 'me' } }; ok(draw((d) => W.draw(d))[0].x < 1040 && wear('me').length === 2 && wear('u2').length === 0, '换成我：旗子、绶带都跟着换');
  globalThis.Image = oldImg; globalThis.fetch = oldFetch;
}

/* ================================================================== 界面 */
if (process.argv[3]) {
  const { JSDOM } = createRequire(path.join(path.resolve(process.argv[3]), 'x.js'))('jsdom');
  const win = new JSDOM('<!doctype html><body><div class="tn-v-leftrow"></div><div id="ui"></div></body>', { url: 'https://bbarcade.invalid/zhapiville/' }).window, doc = win.document, $ = (q) => doc.querySelector(q), $$ = (q) => [...doc.querySelectorAll(q)];
  win.HTMLCanvasElement.prototype.getContext = () => ({ drawImage() {}, fillRect() {}, clearRect() {} }); win.matchMedia = (q) => ({ matches: /reduced-motion/.test(q), media: q, addEventListener() {}, removeEventListener() {} });
  for (const k of ['document', 'localStorage', 'matchMedia', 'Node', 'HTMLElement', 'getComputedStyle']) Object.defineProperty(globalThis, k, { value: win[k], configurable: true, writable: true });
  Object.defineProperty(globalThis, 'window', { value: win, configurable: true, writable: true }); globalThis.addEventListener = win.addEventListener.bind(win); if (!globalThis.CSS) globalThis.CSS = { escape: (s) => String(s).replace(/["\\]/g, '\\$&') };
  globalThis.fetch = async () => ({ ok: false, status: 404 }); const warn = console.warn; console.warn = () => {};
  const core = await mod('ui/core.js'), reg = (await mod('ui/mayor.js')).default, evs = {};
  const st = rules.newState({ uid: E.uid, name: '阿禾', town: 'T1', slot: 0, now: clock.now });
  const game = { state: st, rules, content: rules.CONTENT, now: () => clock.now, backend: { mayor: E.m, now: () => clock.now }, on: (k, f) => { (evs[k] = evs[k] || []).push(f); return () => {}; }, emit() {}, sfx: { play() {} }, world: { scene: 'home', charSprite: () => null } };
  const as = async (p) => { game.backend.mayor = p.m; await p.m.pull(); for (const f of evs.events || []) f(); }, click = (e) => e.dispatchEvent(new win.MouseEvent('click', { bubbles: true, cancelable: true })), shut = () => core.closePanel();
  S.mayor = {}; await E.m.pull(); core.setGame(game); const ui = { open: core.openByName, close: core.closePanel, registerPanel: core.registerPanel }; reg(ui, game); await run(100);
  const today = () => dayIndex(clock.now), key = () => $('.tn-my-note, .tn-my-in');

  section('界面：没有村长');
  ok(ui.mayorRow().hidden && $('.tn-my-badge').hidden && !$('.tn-my-ban'), '留言板没有那一行，左上角没有票箱'); ui.open('mayor'); ok(!core.currentPanel(), '硬开：只弹一句话，不开空面板');
  section('界面：别人当村长');
  S.mayor = { head: A.uid, how: 'named', voteFrom: null, notes: [{ day: today(), uid: A.uid, text: '周六一起钓鱼', at: clock.now }] }; await E.m.pull(); await run(1000);
  ok(/阿满 当上村长了/.test($('.tn-my-ban').textContent), '顶上落一条：谁当上村长了'); await run(8000); ok(/周六一起钓鱼/.test($('.tn-my-ban').textContent), '接着一条：他贴的公告'); await run(9000); ok(!$('.tn-my-ban'), '看完就收走');
  await E.m.pull(); for (const f of evs.events || []) f(); await run(3000); ok(!$('.tn-my-ban'), '同一件事不再说第二遍');
  const row = ui.mayorRow(); ok(row.textContent === '村长 · 阿满周六一起钓鱼', '留言板最上面一行：村长是谁、贴了什么'); click(row); await run(50);
  ok($('.tn-my-name').textContent === '阿满' && key().textContent === '周六一起钓鱼' && key().tagName === 'DIV' && !$('.tn-my-tear') && !$('.tn-my-day.can'), '点开：名字、公告都在，别人动不了'); shut();
  section('界面：我是村长');
  S.mayor = { head: E.uid, how: 'named', voteFrom: null, notes: [] }; await E.m.pull(); await run(1000); ok(/你当上村长了/.test($('.tn-my-ban').textContent), '顶上写着：你当上村长了'); await run(9000);
  ui.open('mayor'); await run(50); ok(key().tagName === 'BUTTON' && /写一句给全镇看/.test(key().textContent), '板子空着：点一下就能写'); click(key()); await run(100);
  const type = (t) => { const i = $('.tn-my-in'); i.value = t; i.dispatchEvent(new win.Event('input', { bubbles: true })); }, press = (k, more = {}) => $('.tn-my-in').dispatchEvent(new win.KeyboardEvent('keydown', { key: k, bubbles: true, cancelable: true, ...more })), go = () => $$('.tn-my-foot button')[1];
  ok(go().disabled, '没写字按不了'); type('字'.repeat(60)); ok(Array.from($('.tn-my-in').value).length === 40 && $('.tn-my-say').textContent === '40/40', '最多 40 个字');
  type('badword'); await run(1000); ok($('.tn-my-say').textContent === '换个说法' && go().disabled, '骂人的话：停一下就提醒，按不了');
  type('写到一半'); shut(); ui.open('mayor'); await run(50); click(key()); await run(100); ok($('.tn-my-in').value === '写到一半', '写到一半关掉：再来还在');
  let out = 0; doc.addEventListener('keydown', () => out++); press('w'); ok(out === 0, '打字不会让人走路'); press('Enter', { isComposing: true }); await run(50); ok(!S.mayor.notes.length, '拼音选字的回车不算');
  press('Enter'); await run(200); ok(S.mayor.notes.length === 1 && key().tagName === 'DIV' && key().textContent === '写到一半', '回车贴上；今天不能再写');
  click($('.tn-my-tear')); ok(!S.mayor.notes[0].down, '撕：点一下先问'); click($('.tn-my-tear')); await run(100); ok(S.mayor.notes[0].down && /明天再贴/.test(key().textContent), '再点一下才撕');
  ok(!$('.tn-my-day.can'), '村子才一级、一种活动都开不了：不让挑'); st.perks = Object.keys(rules.CONTENT.PERKS || { a: 1, b: 1, c: 1 }).slice(0, 3); while (st.perks.length < 3) st.perks.push('x' + st.perks.length); shut(); ui.open('mayor'); await run(50);
  const can = $$('.tn-my-day.can'); ok(can.length === 6 - (today() % 7) && !$('.tn-my-kind'), '这周剩下的每一天都能挑'); click(can[0]); await run(50); const ks = $$('.tn-my-kind'); ok(ks.length > 0, '点一天：出来 ' + ks.length + ' 种小活动'); click(ks[0]); await run(100);
  ok(S.mayor.fest.day === today() + 1 && !$('.tn-my-day.can') && !$('.tn-my-kind'), '再点一种就定了，这周不能再改'); shut();
  section('界面：投票');
  await jump(today() + 5 - (today() % 7)); S.mayor = { head: A.uid, how: 'named', voteFrom: Math.floor(today() / 7), votes: { [C.uid]: A.uid } }; await E.m.pull(); await run(20000);
  ok(!$('.tn-my-badge').hidden && /选村长/.test(ui.mayorRow().textContent), '左上角跳出票箱，留言板那行换成“选村长”'); click($('.tn-my-badge')); await run(200);
  const cards = () => $$('.tn-my-c'), at = (p) => cards().find((c) => c.dataset.key === 'c:' + p.uid); ok(cards().length >= 4 && at(A).querySelector('.tn-my-n').textContent === '1' && at(E).disabled && !at(C).disabled, '一排人，各有几票；自己那张点不了');
  ok(!$('.tn-my-side').textContent.includes('NaN') && /还剩 \d/.test($('.tn-my-side').textContent), '写着还剩多久'); click(at(C)); await run(300); ok(S.mayor.votes[E.uid] === C.uid && at(C).classList.contains('on') && at(C).querySelector('.tn-my-n').textContent === '1', '点谁投给谁，盖上章');
  click(at(A)); await run(300); ok(S.mayor.votes[E.uid] === A.uid && at(A).querySelector('.tn-my-n').textContent === '2' && at(C).querySelector('.tn-my-n').textContent === '0', '再点别人就是改投，票数跟着变');
  S.mayor.votes[B.uid] = C.uid; await run(9000); ok(at(C).querySelector('.tn-my-n').textContent === '1', '开着的时候别人投的也会变'); shut(); await run(50); ok($('.tn-my-badge').hidden, '投过了：票箱收起来');
  const H = person('今天来的', { days: 0 }); await run(500); st.uid = H.uid; await as(H); win.localStorage.clear(); ui.open('mayor'); await run(300); ok(/住满三天才能投票/.test($('.tn-my-right').textContent) && cards().every((c) => c.disabled), '还不能投的人：看得到票数，写着为什么');
  shut(); await run(50); ok($('.tn-my-badge').hidden, '看过一次，这周票箱不再跳给他'); H.m.stop();
  S.mayor.voteFrom = null; await as(E); ui.open('mayor'); await run(100); ok(!cards().length && !$('.tn-my-vote') && ![...$$('.tn-my-day')].some((d) => /投票/.test(d.getAttribute('data-tip') || '')), '不开投票：周末也没有票箱'); shut(); console.warn = warn;
} else console.log('（没给 node_modules：界面那一半没测）');
for (const p of [A, B, C, D, E]) p.m.stop();
ok(!lost.length, '全程没有漏掉的错' + (lost[0] ? '：' + (lost[0].stack || lost[0]) : ''));
useClock(Real);
console.log('\n' + pass + ' 项通过，' + fail + ' 项没过');
process.exit(fail ? 1 : 0);
