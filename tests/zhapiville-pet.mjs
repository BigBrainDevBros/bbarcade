#!/usr/bin/env node
/* 《扎啤小镇》家里的蛋和小动物的测试：前半是规则（摸蛋、暖度、破壳、买蛋、早上的礼物、旧存档），后半把真的镇子在 jsdom 里开起来，进屋走到窝边按 E。
   “假的浏览器”那一段和 tests/zhapiville-shoes-town.mjs 是同一套写法（那边改了，这边照着改）。
   后半不真的画画面，好不好看要开真浏览器看。

   用法：node tests/zhapiville-pet.mjs <游戏文件夹或者拼好的网站文件夹> [装了 jsdom 和 @napi-rs/canvas 的 node_modules]
   不给第二个参数就只测前半。 */
import fs from 'node:fs';
import path from 'node:path';
import { createRequire, registerHooks } from 'node:module';
import { pathToFileURL, fileURLToPath } from 'node:url';

if (!process.argv[2]) { console.error('用法：node tests/zhapiville-pet.mjs <游戏文件夹> [node_modules]'); process.exit(2); }
let GAME = path.resolve(process.argv[2]);
if (!fs.existsSync(path.join(GAME, 'src', 'rules', 'index.js')) && fs.existsSync(path.join(GAME, 'zhapiville', 'src', 'rules', 'index.js'))) GAME = path.join(GAME, 'zhapiville');
if (!fs.existsSync(path.join(GAME, 'src', 'rules', 'pet.js'))) { console.error('这个文件夹里没有 src/rules/pet.js（要有小动物那一版的《扎啤小镇》）：' + GAME); process.exit(2); }
const mod = (p) => import(pathToFileURL(path.join(GAME, 'src', p)).href);
const rules = await mod('rules/index.js');
const petRules = await mod('rules/pet.js');
const C = rules.CONTENT, { PETS, EGGS, PET } = C;

let pass = 0, fail = 0;
const ok = (cond, what) => { if (cond) { pass++; console.log('  ✓ ' + what); } else { fail++; console.log('  ✗ ' + what); } };
const section = (t) => console.log(t);
const unhandled = [];
process.on('unhandledRejection', (e) => { unhandled.push(e); });

const DAY = 86400000, NOW = Date.UTC(2026, 11, 22, 2, 0, 0);        // 北京时间上午十点
const dayOf = (now) => rules.dayIndex(now);
const fresh = (patch = {}, uid = 'u_pet') => { const s = rules.newState({ uid, name: '养蛋的', town: 'T1', slot: 0, now: NOW }); Object.assign(s, patch); return s; };
/** 走真的规则入口。回 { ok, state, events, code } */
const act = (st, a, now = NOW) => { const r = rules.apply(st, a, now); return { ok: !!r.ok, state: r.state || st, events: r.events || [], code: r.ok ? 'ok' : (r.error && r.error.code) || '?' }; };
const withPet = (p, more) => fresh({ pet: { ...petRules.newPet(), ...p }, ...more });
const view = (st, now = NOW) => rules.petView(st, now);

/* ================================================================== 规则 */
section('今天的三件事，半路不换');
{
  /* 第二天才选手艺的人：早上看到的三件，选完手艺还是那三件 */
  let moved = 0, craftSeen = 0, tried = 0;
  for (let k = 0; k < 60; k++) {
    const now = NOW + DAY * (1 + (k % 5)), uid = 'u_day' + k, ids = (st) => rules.todayView(st, now).map((x) => x.id).join();
    const s0 = fresh({ coins: 200 }, uid), was = ids(s0);
    let r = act(s0, { type: 'set_crafts', crafts: ['wood', 'tailor'] }, now); if (r.ok) { tried++; if (ids(r.state) !== was) moved++; }      /* 今天头一回动手就是选手艺 */
    const s1 = act(s0, { type: 'egg_pat' }, now); r = act(s1.state, { type: 'set_crafts', crafts: ['wood', 'farm'] }, now); if (r.ok) { tried++; if (ids(r.state) !== was) moved++; }     /* 先摸了蛋再选 */
    if (r.ok && rules.todayView(r.state, now + DAY).some((x) => x.id === 'craft')) craftSeen++;
  }
  ok(tried === 120 && moved === 0, '选了手艺，今天这三件一件没换（换了的：' + moved + ' / ' + tried + '）'); ok(craftSeen > 5, '第二天起才会轮到「做一件手工」');
}

section('第一颗蛋');
{
  let st = fresh(), v = view(st);
  ok(v.egg && v.egg.kind === 'plain' && v.egg.warm === 0 && v.egg.need === PET.firstNeed && !v.egg.ready && v.own.length === 0 && v.canPat && !v.gift, '新玩家：窝里有一颗普通的蛋，还没有小动物，也没有礼物');
  let r = act(st, { type: 'egg_pat' }); st = r.state; v = view(st);
  ok(r.ok && v.egg.warm === PET.pat && !v.canPat && r.events.some((e) => e.type === 'egg_pat') && r.events.some((e) => e.type === 'egg_warm' && e.n === PET.pat), '摸一下，热一点');
  r = act(st, { type: 'egg_pat' }); ok(!r.ok && r.code === 'patted' && view(st).egg.warm === PET.pat, '同一天再摸：不行，暖度不变');
  r = act(st, { type: 'egg_pat' }, NOW + 15 * 3600000); ok(!r.ok, '过了半夜十二点还不算第二天（四点才换日）');
  r = act(st, { type: 'egg_pat' }, NOW + DAY); ok(r.ok && view(r.state, NOW + DAY).egg.warm === PET.pat * 2, '第二天又能摸了');
  r = act(st, { type: 'egg_hatch' }); ok(!r.ok && r.code === 'not_warm', '没热够：破不了壳');
  const most = PET.pat + PET.task * 3;
  ok(most < PET.firstNeed && most * 2 >= PET.firstNeed, `第一天最多热 ${most}，要 ${PET.firstNeed}：当天破不了，第二天回来就能`);
  st = fresh(); const ev = []; petRules.eggPat(st, {}, NOW, ev); for (let i = 0; i < 3; i++) petRules.warmMut(st, PET.task, NOW, ev);
  ok(!view(st).egg.ready && act(st, { type: 'egg_hatch' }).code === 'not_warm', '第一天全做完了，蛋还差一点');
  petRules.eggPat(st, {}, NOW + DAY, ev); ok(view(st, NOW + DAY).egg.ready && act(st, { type: 'egg_hatch' }, NOW + DAY).ok, '第二天摸一下就破壳');
  ok(view(st, NOW + 30 * DAY).egg.warm === view(st, NOW + DAY).egg.warm, '一个月没来：暖度一点不少');
}
section('暖度到顶、窝空着');
{
  let st = withPet({ egg: { kind: 'plain', warm: 7, need: 8 } }); petRules.warmMut(st, 5, NOW, []);
  ok(st.pet.egg.warm === 8 && st.pet.bank === 4, '热过头：停在顶上，多的先攒着');
  ok(!view(st).canPat, '热够了就不用再摸');
  let r = act(st, { type: 'egg_hatch' }); st = r.state;
  ok(r.ok && st.pet.egg === null && view(st).egg === null, '破壳那天窝空着');
  ok(act(st, { type: 'egg_pat' }).code === 'no_egg' && act(st, { type: 'egg_hatch' }).code === 'no_egg', '窝空着：没得摸，也没得孵');
  petRules.warmMut(st, 3, NOW, []); ok(st.pet.bank === 7, '窝空着做的小事：热度攒着');
  const v = view(st, NOW + DAY); ok(v.egg && v.egg.kind === 'plain' && v.egg.warm === 7 && v.egg.need === EGGS.plain.need, '第二天又有一颗蛋，攒的热度都给它');
  ok(st.pet.egg === null, '看一眼不改存档');
  petRules.warmMut(st, 500, NOW, []); ok(st.pet.bank === 99, '攒再多也有个头');
}
section('破壳：没有过的先出');
{
  let st = fresh(), now = NOW, dup = 0; const seen = new Set(), n = Object.values(PETS).reduce((a, p) => a + p.c, 0);
  for (let i = 0; i < n; i++) {
    now += DAY; st = rules.normalize(st); st.pet.egg = { kind: 'plain', warm: 8, need: 8 };
    const r = act(st, { type: 'egg_hatch' }, now), e = r.events.find((x) => x.type === 'hatch'); st = r.state;
    if (!e || !e.isNew || seen.has(e.id + e.c)) dup++; if (e) { seen.add(e.id + e.c); if (e.shiny !== (e.c === PETS[e.id].c - 1)) dup++; }
    if (st.pet.out !== st.pet.own.length - 1) dup++;
  }
  ok(n === 24 && seen.size === 24 && dup === 0, '普通的蛋一颗颗孵：24 只一只不重复，刚孵的自己跟出门');
  st.pet.egg = { kind: 'plain', warm: 8, need: 8 }; const had = st.coins, r = act(st, { type: 'egg_hatch' }, now + DAY), e = r.events.find((x) => x.type === 'hatch');
  ok(r.ok && !e.isNew && r.state.pet.own.length === 24 && r.state.coins === had + PET.again, `都有了：换成 ${PET.again} 铜板`);
  for (const k of Object.keys(EGGS)) {
    let bad = 0, shiny = 0; const N = 1500;
    for (let i = 0; i < N; i++) { const s = withPet({ egg: { kind: k, warm: 1, need: 1 } }); s.rng = { s: (i * 2654435761) >>> 0, n: 0 }; const h = act(s, { type: 'egg_hatch' }).events.find((x) => x.type === 'hatch'); if (!h || !(EGGS[k].w[h.id] > 0)) bad++; else if (h.shiny) shiny++; }
    ok(bad === 0 && Math.abs(shiny / N - EGGS[k].shiny) < 0.04, `${EGGS[k].name}：只出该出的，闪亮的约 ${(shiny / N * 100).toFixed(0)}%（写的是 ${EGGS[k].shiny * 100}%）`);
  }
}
section('买蛋、排队');
{
  let st = fresh({ coins: 20000 }), r;
  ok(act(st, { type: 'egg_buy', kind: 'plain' }).code === 'bad_egg' && act(st, { type: 'egg_buy', kind: '__proto__' }).code === 'bad_egg' && act(st, { type: 'egg_buy' }).code === 'bad_egg', '普通的蛋不卖，乱写的也不行');
  r = act(fresh({ coins: EGGS.star.coins - 1 }), { type: 'egg_buy', kind: 'star' }); ok(!r.ok && r.state.pet.next.length === 0, '差一个铜板：买不了（' + r.code + '）');
  for (let i = 0; i < PET.queue; i++) { r = act(st, { type: 'egg_buy', kind: i ? 'gold' : 'star' }); st = r.state; }
  ok(r.ok && st.pet.next.join() === 'star,gold,gold' && st.coins === 20000 - EGGS.star.coins - EGGS.gold.coins * 2 && st.pet.egg.kind === 'plain', '窝里有蛋：买的排着队，钱扣得对');
  r = act(st, { type: 'egg_buy', kind: 'star' }); ok(r.code === 'eggs_full' && r.state.coins === st.coins, '排满了：买不了，也不扣钱');
  st.pet.egg.warm = st.pet.egg.need; r = act(st, { type: 'egg_hatch' }); ok(r.state.pet.egg.kind === 'star' && r.state.pet.egg.need === EGGS.star.need && r.state.pet.next.length === 2, '破壳了：排第一的马上进窝');
  r = act(withPet({ egg: null, hatchDay: dayOf(NOW), bank: 2 }, { coins: 5000 }), { type: 'egg_buy', kind: 'gold' }); ok(r.ok && r.state.pet.egg.kind === 'gold' && r.state.pet.egg.warm === 2 && !r.state.pet.next.length, '窝空着：直接放进去，攒的热度给它');
}
section('带谁出门、早上的礼物');
{
  const d = dayOf(NOW), own = [{ id: 'cat', c: 0, day: d - 1 }, { id: 'dog', c: 2, day: d - 1 }];
  let st = withPet({ own, out: 0 }), r = act(st, { type: 'pet_out', i: 1 }); ok(r.ok && view(r.state).out.id === 'dog', '换一只带出门');
  r = act(st, { type: 'pet_out', i: -1 }); ok(r.ok && view(r.state).out === null, '都留在家');
  ok([2, -2, 0.5, '0', null, undefined].every((i) => act(st, { type: 'pet_out', i }).code === 'bad_pet'), '没有的那只：不行');
  const g = view(st).gift; ok(g && g.pet.id === 'cat' && PETS.cat.fetch.some(([id, n]) => id === g.id && n === g.n), '早上小猫叼回来一样东西');
  const was = st.inv[g.id] || 0; r = act(st, { type: 'pet_gift' }); ok(r.ok && r.state.inv[g.id] === was + g.n && view(r.state).gift === null, '收下，进了背包');
  ok(act(r.state, { type: 'pet_gift' }).code === 'no_gift' && !!view(r.state, NOW + DAY).gift, '一天一次，明早还有');
  const s2 = withPet({ own, out: 1 }), g2 = view(s2).gift; ok(PETS.dog.fetch.some(([id, n]) => id === g2.id && n * 2 === g2.n), '闪亮的那只叼双份');
  ok(!view(withPet({ own: [{ id: 'cat', c: 0, day: d }], out: 0 })).gift, '今天刚孵出来的，明早才去叼');
  ok(Object.values(PETS).every((p) => p.fetch.every(([id]) => C.ITEMS[id])), '叼回来的都是真有的东西');
}
section('怎么算都一样');
{
  const go = () => { let s = fresh({ coins: 9000 }, 'u_same'), out = []; for (const [a, t] of [[{ type: 'egg_pat' }, 0], [{ type: 'egg_buy', kind: 'gold' }, 0], [{ type: 'egg_pat' }, 1], [{ type: 'egg_pat' }, 2], [{ type: 'egg_pat' }, 3], [{ type: 'egg_pat' }, 4], [{ type: 'egg_hatch' }, 4], [{ type: 'pet_gift' }, 5]]) { const r = act(s, a, NOW + t * DAY); s = r.state; out.push(r.code, r.events); } return JSON.stringify([s, out]); };
  const a = go(), b = go(); ok(a === b && a.includes('"hatch"') && a.includes('"pet_gift"'), '同样的几步走两遍，存档和事件一字不差');
  const code = fs.readFileSync(path.join(GAME, 'src', 'rules', 'pet.js'), 'utf8'); ok(!/Date\.now|Math\.random|new Date/.test(code), '规则里不看钟、不掷骰子');
  const s = fresh(), j = JSON.stringify(s); act(s, { type: 'egg_pat' }); ok(JSON.stringify(s) === j, '传进来的存档不动');
}
section('旧存档、写坏的存档');
{
  const old = fresh({ coins: 77 }); delete old.pet; const n = rules.normalize(old);
  ok(n && n.coins === 77 && n.pet.egg.need === PET.firstNeed && act(n, { type: 'egg_pat' }).ok, '没有 pet 一栏的旧存档：窝里给第一颗蛋');
  const bads = [null, 5, 'x', [], {}, { egg: 'x' }, { egg: { kind: 'constructor', warm: 1 } }, { egg: { kind: 'gold', warm: -4, need: 1e9 } }, { egg: { kind: 'star', warm: 99, need: 10 } }, { own: 'cat' }, { own: [null, 3, { id: 'toString', c: 0 }, { id: 'cat', c: 9 }, { id: 'cat', c: 1.5 }, { id: 'cat', c: 1, day: 'x' }, { id: 'cat', c: 1 }], out: 7 }, { next: ['gold', 'x', 7, 'star', 'gold', 'gold', 'gold'] }, { patDay: 'x', giftDay: -9, bank: 1e9 }];
  let bad = null;
  for (const p of bads) try {
    const s = rules.normalize({ ...fresh(), pet: JSON.parse(JSON.stringify(p)) }), q = s.pet, v = view(s);
    if (q.egg && !(EGGS[q.egg.kind] && q.egg.warm >= 0 && q.egg.warm <= q.egg.need)) throw new Error('蛋不对'); if (q.next.length > PET.queue + 4 || q.own.some((o) => !PETS[o.id] || !(o.c < PETS[o.id].c)) || q.out >= q.own.length || q.bank > 99) throw new Error('没洗干净');
    if (!v || JSON.stringify(petRules.goodPet(q)) !== JSON.stringify(q)) throw new Error('洗两遍不一样');
    act(s, { type: 'egg_pat' });
  } catch (e) { bad = JSON.stringify(p) + '：' + e.message; break; }
  ok(!bad, bads.length + ' 种写坏的都洗得干净' + (bad ? '：' + bad : ''));
  /* 买蛋最多排 PET.queue 颗；送的蛋不受这个管，存档里多留 4 颗的地方，再多就是写坏的 */
  const line = petRules.goodPet({ next: Array(40).fill('gold') }).next, gifts = fresh(); for (let i = 0; i < PET.queue + 1; i++) petRules.gainEggMut(gifts, 'star', NOW, []);
  ok(line.length === PET.queue + 4 && rules.normalize(gifts).pet.next.length === PET.queue + 1, '排队的蛋：最多认 ' + (PET.queue + 4) + ' 颗；送来的超过买蛋的上限也一颗不丢');
  ok(petRules.goodPet(bads[10]).own.length === 1 && petRules.goodPet(bads[10]).out === 0, '写坏的一串里，好的那只还在');
}

/* ================================================================== 图 */
section('图');
{
  const J = JSON.parse(fs.readFileSync(path.join(GAME, 'assets', 'pets.json'), 'utf8')), F = J.frames, miss = [];
  for (const id of Object.keys(PETS)) for (let c = 0; c < PETS[id].c; c++) { for (const f of ['d0', 'd1', 'd2', 'u0', 'u1', 'u2', 's0', 's1', 's2', 'sit', 'nap', 'joy']) if (!F[`pet_${id}_${c}_${f}`]) miss.push(id + c + f); for (const f of ['d0', 'joy', 'sit']) if (!F[`big_${id}_${c}_${f}`]) miss.push('big' + id + c + f); if (!F[`item_pet_${id}_${c}`]) miss.push('item' + id + c); }
  for (const k of Object.keys(EGGS)) for (const f of [`egg_${k}_0`, `egg_${k}_l`, `egg_${k}_r`, `egg_${k}_c1`, `egg_${k}_c2`, `item_egg_${k}`, `show_${k}_c3`, `show_${k}_top`, `show_${k}_bot`]) if (!F[f]) miss.push(f);
  ok(!miss.length && F.nest && F.nest_front, '每只小动物、每种蛋的图都在' + (miss.length ? '：缺 ' + miss.slice(0, 6) : ''));
}

/* ================================================================== 在镇里 */
async function town(modules) {
  const req = createRequire(path.join(modules, 'x.js')), { JSDOM, VirtualConsole } = req('jsdom');
  let nc; try { nc = req('@napi-rs/canvas'); } catch (e) { console.log('（没有 @napi-rs/canvas，后半“在镇里”没测）'); return; }
  const clock = { now: NOW }, problems = [], later = setImmediate, flush = async (n = 6) => { for (let i = 0; i < n; i++) await new Promise((r) => later(r)); };
  /* 显卡那一层：不画，只留样子 */
  globalThis.__NoGL = class { constructor() { this.info = {}; } setPixelRatio() {} setClearColor() {} setSize() {} render() {} };
  const gfxUrl = pathToFileURL(path.join(GAME, 'src', 'engine', 'gfx.js')).href;
  registerHooks({ load(url, ctx, next) { if (url !== gfxUrl) return next(url, ctx); return { format: 'module', shortCircuit: true, source: fs.readFileSync(fileURLToPath(url), 'utf8').replace('new THREE.WebGLRenderer(', 'new globalThis.__NoGL(') }; } });

  /* ---- 假的浏览器 ---- */
  let T = clock.now, tid = 1; const t0 = T, timers = new Map(), rafs = new Map();
  const vc = new VirtualConsole(); vc.on('jsdomError', (e) => { if (!/Not implemented|stylesheet/i.test(e.message)) problems.push(e.message); });
  const win = new JSDOM(fs.readFileSync(path.join(GAME, 'index.html'), 'utf8').replace(/<script[\s\S]*?<\/script>/g, ''), { url: 'https://bbarcade.invalid/zhapiville/', virtualConsole: vc }).window, doc = win.document;
  Object.defineProperty(doc, 'hidden', { value: false, configurable: true });
  Object.defineProperty(win, 'innerWidth', { value: 1280 }); Object.defineProperty(win, 'innerHeight', { value: 800 }); win.devicePixelRatio = 1;
  for (let p = win; p; p = Object.getPrototypeOf(p)) if (Object.getOwnPropertyDescriptor(p, 'ontouchstart')) try { delete p.ontouchstart; } catch (e) { /* 留着也行 */ }
  const flat = new WeakMap(), of = (el) => { let n = flat.get(el); if (!n || n.width !== el.width || n.height !== el.height) { n = nc.createCanvas(Math.max(1, el.width), Math.max(1, el.height)); flat.set(el, n); } return n; };
  const cp = win.HTMLCanvasElement.prototype;
  cp.getContext = function (kind) { if (kind !== '2d') return null; const g = of(this).getContext('2d'); if (!g.__w) { g.__w = 1; const d = g.drawImage.bind(g), p = g.putImageData.bind(g); g.drawImage = (im, ...a) => d(im instanceof win.HTMLCanvasElement ? of(im) : im.__n || im, ...a); g.putImageData = (im, ...a) => p(im instanceof nc.ImageData ? im : new nc.ImageData(new Uint8ClampedArray(im.data), im.width, im.height), ...a); } return g; };
  cp.toDataURL = () => 'data:image/png;base64,AA=='; cp.toBlob = (cb) => cb(null);
  const fileOf = (u) => (u.startsWith('file:') ? fileURLToPath(u.split('?')[0]) : path.join(GAME, new URL(u, win.location.href).pathname.replace(/^\/zhapiville\//, '')));
  class Img { set src(u) { this._s = u; nc.loadImage(fs.readFileSync(fileOf(u))).then((n) => { this.__n = n; this.width = this.naturalWidth = n.width; this.height = this.naturalHeight = n.height; this.complete = true; if (this.onload) this.onload(); }, (e) => { problems.push('图 ' + u); if (this.onerror) this.onerror(e); }); } get src() { return this._s; } decode() { return Promise.resolve(); } }
  class FDate extends Date { constructor(...a) { if (a.length) super(...a); else super(T); } static now() { return T; } }
  const every = (fn, ms, a, loop) => { const id = tid++; ms = Math.max(loop ? 1 : 0, +ms || 0); timers.set(id, { id, at: T + ms, every: loop ? ms : 0, fn, a }); return id; };
  const give = {
    window: win, document: doc, location: win.location, history: win.history, navigator: win.navigator, localStorage: win.localStorage, self: win, Image: Img, ImageData: nc.ImageData, Date: FDate, performance: { now: () => T - t0 },
    setTimeout: (fn, ms, ...a) => every(fn, ms, a), setInterval: (fn, ms, ...a) => every(fn, ms, a, true), clearTimeout: (id) => timers.delete(id), clearInterval: (id) => timers.delete(id),
    requestAnimationFrame: (fn) => { const id = tid++; rafs.set(id, fn); return id; }, cancelAnimationFrame: (id) => rafs.delete(id), matchMedia: (q) => ({ matches: /reduced-motion/.test(q) && globalThis.__still === true, media: q, addEventListener() {}, removeEventListener() {} }),
    getComputedStyle: win.getComputedStyle.bind(win), addEventListener: win.addEventListener.bind(win), removeEventListener: win.removeEventListener.bind(win), CSS: { escape: (s) => String(s) },
    fetch: async (u) => { const f = fileOf(String(u)); return fs.existsSync(f) ? { ok: true, status: 200, json: async () => JSON.parse(fs.readFileSync(f, 'utf8')), text: async () => fs.readFileSync(f, 'utf8') } : { ok: false, status: 404, json: async () => null }; },
  };
  for (const k of ['Node', 'HTMLElement', 'Element', 'Event', 'KeyboardEvent', 'MouseEvent', 'CustomEvent', 'DOMRect']) give[k] = win[k];
  for (const [k, v] of Object.entries(give)) { Object.defineProperty(globalThis, k, { value: v, configurable: true, writable: true }); if (!['window', 'document', 'location', 'history', 'navigator', 'localStorage', 'self'].includes(k)) try { win[k] = v; } catch (e) { /* 只读的就算了 */ } }
  globalThis.innerWidth = 1280; globalThis.innerHeight = 800;
  console.error = (...a) => problems.push(a.map((x) => (x && x.stack) || String(x)).join(' ').slice(0, 400));
  new Function('window', fs.readFileSync(path.join(GAME, 'town-config.js'), 'utf8'))(win);
  /** 推着走 ms 毫秒，一帧 dt 毫秒；each 每一帧之后叫一次，回 true 就停 */
  async function go(ms, dt = 16, each) {
    for (const end = T + ms; T < end;) {
      T = Math.min(end, T + dt);
      for (const t of [...timers.values()].filter((x) => x.at <= T).sort((a, b) => a.at - b.at || a.id - b.id)) { if (!timers.has(t.id)) continue; if (t.every) t.at = T + t.every; else timers.delete(t.id); try { t.fn(...t.a); } catch (e) { problems.push(e.stack); } }
      const fs2 = [...rafs.values()]; rafs.clear(); for (const f of fs2) try { f(T - t0); } catch (e) { problems.push(e.stack); }
      await new Promise((r) => later(r));
      if (each && each()) break;
    }
    await flush(2);
  }
  const NAMES = { ShiftLeft: 'Shift', ShiftRight: 'Shift' }; let shifted = false;
  function key(code, down = true, at = doc.body) { if (NAMES[code]) shifted = down; at.dispatchEvent(new win.KeyboardEvent(down ? 'keydown' : 'keyup', { code, key: NAMES[code] || code.replace(/^Key|^Digit/, '').toLowerCase(), shiftKey: shifted, bubbles: true, cancelable: true })); }
  const up = () => { for (const k of ['KeyW', 'KeyA', 'KeyS', 'KeyD', 'ShiftLeft', 'ShiftRight', 'KeyE']) key(k, false); };

  const device = (init) => { const m = new Map(Object.entries(init)); return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => { m.set(k, String(v)); }, removeItem: (k) => { m.delete(k); } }; };
  /* ---- 进镇 ---- */
  section('在屋里：窝、破壳、跟着走');
  const d0 = dayOf(NOW), save = withPet({ egg: { kind: 'star', warm: 8, need: 10 } }, { coins: 5000, trial: null });
  const { createGame } = await mod('game.js'), { createWorld } = await mod('world/index.js'), { initUI } = await mod('ui/index.js');
  const game = await createGame({ mode: 'local', storage: device({ 'town.save.v1': JSON.stringify(save) }) });
  let peersIn = null; const P = game.backend.presence; P.onPeers = (fn) => { peersIn = fn; return () => {}; };
  let w = null; createWorld(game, { canvas: doc.getElementById('game'), scene: 'town' }).then((x) => { w = x; }, (e) => { problems.push(e.stack); w = false; });
  for (let i = 0; i < 400 && w === null; i++) { await flush(); await go(16); }
  if (!w) { ok(false, '镇子开不起来：' + problems.join(' | ')); return; }
  game.world = w; game.ui = initUI(game); w.start(); game.emit('ready'); const boot = doc.getElementById('boot'); if (boot) boot.remove();
  await go(1500); if (game.ui.isOpen()) game.ui.close(); await go(400);
  const me = w.player, nest = () => w.scenes.home.map.nest,      /* 蛋和小动物都住在自己屋里 */
     dbg = () => w.pets.debug();
  const stand = async (dx, dy, dir) => { me.x = nest().x + dx; me.y = nest().y + dy; me.dir = dir; await go(300); };
  const E = async () => { key('KeyE'); await go(60); key('KeyE', false); await go(400); };
  const setPet = async (p) => { const s = game.state; s.pet = { ...petRules.newPet(), ...p }; game.emit('state', s); await go(1200); };
  const show = () => doc.querySelector('.tn-pt-show');

  w.travel({ to: 'home' }); await go(1500); await stand(-14, 6, 'right');
  ok(w.scene === 'home' && w.hint && w.hint().text === '摸摸蛋', '进了自己家，站在窝边：摸摸蛋'); await E();
  ok(game.state.pet.egg.warm === 9 && game.state.pet.patDay === d0, '按 E：蛋热了一点');
  ok(w.hint().text === '看看小动物', '摸过了：看看小动物'); await E(); ok(game.ui.isOpen() && doc.querySelectorAll('.tn-pt-cell').length === 24, '再按 E：打开收藏册，24 格'); game.ui.close(); await go(400);
  await setPet({ egg: { kind: 'star', warm: 10, need: 10 } }); ok(w.hint().text === '蛋要破壳了', '热够了：蛋要破壳了');
  await E(); ok(!!show() && game.state.pet.own.length === 1, '破壳的画面出来了');
  const x0 = me.x; key('KeyD'); await go(300); key('KeyD', false); ok(me.x === x0, '放画面的时候人不动');
  await go(4000); ok(show() && show().classList.contains('named'), '最后写着它的名字'); key('Space'); key('Space', false); await go(600); ok(!show(), '按任意键就收掉');
  key('KeyA'); await go(700); key('KeyA', false); await go(1500); const tag = w.pets.tag(), pet = dbg().me, own = game.state.pet.own[0];
  const gap = () => Math.hypot(dbg().me.x - me.x, dbg().me.y - me.y); ok(tag === own.id + ':' + own.c && pet && gap() < 30, '刚孵出来的跟在身后');
  me.x = nest().x + 30; me.y = nest().y + 200; await go(400); ok(gap() < 30, '一下子挪开很远：它也跟过来了');
  const onNest = () => { const p = dbg().me, n = nest(); return Math.abs(p.x - n.x) < 13 && p.y > n.y - 8 && p.y < n.y + 11; };
  let over = 0; for (const [dx, dy, dir] of [[-14, 6, 'right'], [0, 16, 'up'], [16, 6, 'left']]) { await stand(dx, dy, dir); await go(2500); if (onNest()) over++; } ok(over === 0, '人站在窝边，它不踩在窝上挡着蛋');
  let trod = 0, seenAt = 0; for (const [k, sx] of [['KeyD', -46], ['KeyA', 46], ['KeyD', -46]]) { await stand(sx, 3, k === 'KeyD' ? 'right' : 'left'); await go(600); key(k); for (let i = 0; i < 34; i++) { await go(50); seenAt++; if (onNest()) trod++; } key(k, false); await go(300); }
  ok(seenAt > 90 && trod === 0, '人从窝上走过去，它贴着边绕，不从蛋上踩（踩着的有 ' + trod + ' 拍）');
  game.act({ type: 'pet_out', i: -1 }); await go(1500); ok(!dbg().me && w.pets.tag() === '' && dbg().yard.length === 1, '留在家：在窝边待着');

  section('在屋里：早上的礼物、别人带的');
  await setPet({ egg: { kind: 'gold', warm: 3, need: 12 }, own: [{ id: 'fox', c: 2, day: d0 - 1 }], out: 0 }); await stand(-14, 6, 'right');
  ok(dbg().waiter && w.pets.tag() === '' && w.hint().text === '收下它叼来的东西', '叼着东西在窝边等'); await E(); await go(800);
  ok(game.state.pet.giftDay === d0 && !dbg().waiter && w.pets.tag() === 'fox:2', '收下了，跟着走');
  const base = { name: '阿满', look: { skin: 0 }, dir: 'right', anim: 'idle', emote: '', emoteAt: 0, shoe: 0, run: 0, x: Math.round(me.x + 40), y: Math.round(me.y + 30) }, uid = 'c0ffee22-0000-4000-8000-000000000001';
  const seen = []; for (const t of ['cat:1', 'cat:9', 'toString:0', '<b>', 'cat:1:2', 7, null, 'dragon:2']) { if (peersIn) peersIn(new Map([[uid, { ...base, pet: t }]])); await go(300); const o = dbg().others.get(uid); seen.push(o && o.pet ? o.pet.set.id + o.pet.set.c : '-'); }
  ok(seen.join() === 'cat1,-,-,-,-,-,-,dragon2', '别人带的看得见，乱报的当没有（' + seen.join() + '）');
  if (peersIn) peersIn(new Map()); await go(300); ok(dbg().others.size === 0, '他走了，小动物也走了');
  for (const s of ['wild', 'home', 'town']) { w.goto(s); await go(900); if (!dbg().me || gap() > 40) seen.push(s); } ok(seen.length === 8, '去野外、进屋、回镇里，都跟着');

  section('在镇里：种子铺卖蛋');
  await setPet({ own: [] }); const c0 = game.state.coins; game.ui.open('seedshop'); await go(500);
  const cards = [...doc.querySelectorAll('.tn-pt-eggcard')]; ok(cards.length === Object.values(EGGS).filter((e) => e.coins).length, '两种蛋摆着');
  const b = cards[0] && [...cards[0].querySelectorAll('button')].pop(); if (b) b.click(); await go(600);
  ok(game.state.pet.next.join() === 'star' && game.state.coins === c0 - EGGS.star.coins, '点一下就买到，排着队'); game.ui.close(); await go(300);

  section('在屋里：减少动画');
  w.travel({ to: 'home' }); await go(1500); globalThis.__still = true; await setPet({ egg: { kind: 'plain', warm: 8, need: 8 } }); await stand(-14, 6, 'right'); await E(); await go(300);
  ok(show() && show().classList.contains('named'), '开了“减少动画”：直接到最后一幕'); await go(12000); ok(!show(), '不按键，过一会儿自己收掉');
  ok(!dbg().broken, '小动物这一块没出过错');
  ok(problems.length === 0, '控制台没有报错' + (problems.length ? '：' + problems.slice(0, 4).join(' | ') : ''));
}
if (process.argv[3]) await town(path.resolve(process.argv[3])); else console.log('（没给 node_modules，后半“在镇里”没测）');
ok(unhandled.length === 0, '没有没人接的出错' + (unhandled.length ? '：' + unhandled.map((e) => (e && e.stack) || e).join(' | ') : ''));
console.log(`\n${pass} 项通过，${fail} 项没过`);
process.exit(fail ? 1 : 0);
