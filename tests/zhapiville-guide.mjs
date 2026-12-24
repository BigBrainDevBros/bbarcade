#!/usr/bin/env node
/* 《扎啤小镇》指路（src/guide/goals.js）的测试。
   指路只看存档，所以在 node 里就能让一个“只听指路的玩家”按着它一步一步做：每一步都交给真的规则，规则不答应就算没过。
   用法：node tests/zhapiville-guide.mjs <游戏文件夹或者拼好的网站文件夹> [--log] */
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

if (!process.argv[2]) { console.error('用法：node tests/zhapiville-guide.mjs <游戏文件夹>'); process.exit(2); }
let GAME = path.resolve(process.argv[2]);
if (!fs.existsSync(path.join(GAME, 'src', 'guide', 'goals.js')) && fs.existsSync(path.join(GAME, 'zhapiville', 'src', 'guide', 'goals.js'))) GAME = path.join(GAME, 'zhapiville');
if (!fs.existsSync(path.join(GAME, 'src', 'guide', 'goals.js'))) { console.error('这个文件夹里没有 src/guide/goals.js'); process.exit(2); }
const mod = (p) => import(pathToFileURL(path.join(GAME, 'src', p)).href);
const { goals, pick, skipOne, reached } = await mod('guide/goals.js');
const R = await mod('rules/index.js');
const maps = await mod('world/maps.js');
const C = R.CONTENT;
const LOG = process.argv.includes('--log');

let pass = 0, fail = 0;
const ok = (cond, what) => { if (cond) { pass++; console.log('  ✓ ' + what); } else { fail++; console.log('  ✗ ' + what); } };
const section = (t) => console.log(t);
const T0 = Date.parse('2026-12-22T14:00:00+08:00'), MIN = 60e3, HOUR = 3600e3;
const fresh = (now = T0) => R.newState({ uid: 'u_test', name: '小禾', now });
const ids = (l) => l.map((g) => g.id);
const LV = { wild: 1, wild2: 2, wild3: 3 };

/* ============================================================ 只听指路的玩家 */
function player(st, now, o = {}) {
  const p = { st, now, scene: 'town', xmas: !!o.xmas, offers: o.offers || {}, crafts: o.crafts || ['farm', 'cook'], cur: null, skip: {}, moved: false, bad: [], done: [], n: 0, slow: 0, calls: 0, worst: 0 };
  const act = (a) => { const r = R.apply(p.st, a, p.now); if (!r.ok) return r.error.code + '（' + JSON.stringify(a) + '）'; p.st = r.state; return ''; };
  const env = () => ({ scene: p.scene, xmas: p.xmas, offers: p.offers, project: o.project });
  p.list = () => { const t = performance.now(), l = goals(p.st, p.now, env()); const d = performance.now() - t; p.slow += d; p.calls++; p.worst = Math.max(p.worst, d); return l; };
  const bag = (id) => p.st.inv[id] || 0;
  /** 按这一步做一下。返回 '' = 规则答应了 */
  function step(g) {
    const s = g.step, row = s.row || '', key = row.split(':').slice(1).join(':');
    if (g.id === 'star') return act({ type: 'craft_up', craft: key || R.canUpgrade(p.st)[0] });
    if (s.panel === 'crafts') return act({ type: 'set_crafts', crafts: p.crafts });
    if (s.panel === 'bag') return act({ type: 'eat', item: s.params.item });
    if (s.scene !== p.scene) {                              // 走过去：一道门十来秒；去得了才算数
      if (LV[s.scene] > 1 && !R.hasGear(p.st, C.WILD_LEVELS[LV[s.scene]].kit)) return '去不了 ' + s.scene;
      p.scene = s.scene; p.moved = true; p.now += 12e3; return '';
    }
    p.now += 4e3;                                           // 在同一张图里走几步
    if (s.cells) {
      const [x, y] = s.cells[0], t = s.tool;
      return act(t === 'hoe' ? { type: 'till', x, y } : t === 'can' ? { type: 'water', x, y } : t ? { type: 'plant', x, y, seed: t } : { type: 'harvest', x, y });
    }
    if (s.nodes) { const n = R.allNodes(LV[p.scene]).find((id) => s.nodes.includes(id.split(':')[1]) && R.nodeView(p.st, id, p.now).ready); return n ? act({ type: 'gather', node: n }) : '没有长好的 ' + s.nodes; }
    if (s.mobs) { p.now += 6e3; const m = R.allMobs(LV[p.scene]).find((id) => s.mobs.includes(id.split(':')[1]) && R.mobView(p.st, id, p.now).ready); return m ? act({ type: 'hunt', mob: m }) : '没有怪 ' + s.mobs; }
    if (s.water) {
      const e = act({ type: 'fish_start', spot: 'river' }); if (e) return e;
      p.now = p.st.fishing.biteAt + 2500; return act({ type: 'fish_finish', token: p.st.fishing.token, quality: 0.7 });
    }
    if (s.spot === 'xmas_tree') { p.xmas = false; p.st = { ...p.st, inv: { ...p.st.inv, f_train: 1 } }; return ''; }
    if (s.spot === 'nest') { const v = R.petView(p.st, p.now); return act({ type: v.egg && v.egg.ready ? 'egg_hatch' : v.gift ? 'pet_gift' : 'egg_pat' }); }
    if (s.spot === 'bell') { p.now += C.PARTY.leadMs + C.PARTY.games.star.ms + C.PARTY.gapMs; return act({ type: 'party_end', game: 'star', score: 8, players: 1, place: 1 }); }   // 敲了钟，玩完一局
    if (s.spot === 'station') return act({ type: 'station_sell', item: key, n: bag(key) });
    if (s.spot === 'seedshop') { const it = 'seed_' + key, n = Math.min(8, Math.floor(p.st.coins / C.ITEMS[it].buy)); return act({ type: 'shop_buy', item: it, n }); }
    if (s.spot === 'stove') return act({ type: 'cook', recipe: key, n: 1 });
    if (s.spot === 'workbench' || s.spot === 'loom') return act({ type: 'craft', recipe: key, n: 1 });
    if (s.spot === 'market') {
      const of = p.offers[key]; if (!of || p.st.coins < of.price) return '买不起 ' + key;
      p.st = { ...p.st, coins: p.st.coins - of.price, inv: { ...p.st.inv, [key]: bag(key) + 1 } }; return '';
    }
    if (s.spot === 'project') { const k = g.parts.find((q) => q.cur).icon.slice(5); p.st = { ...p.st, inv: { ...p.st.inv, [k]: 0 } }; return ''; }
    if (s.spot === 'door' && g.id === 'home') { p.scene = 'home'; p.moved = true; return ''; }
    if (s.scene === 'home' && s.tool) {
      for (let y = 0; y < C.HOME.h; y++) for (let x = 0; x < C.HOME.w; x++) if (!R.placeError(p.st.home.items, s.tool, x, y)) return act({ type: 'home_place', id: s.tool, x, y });
      return '';                                            // 屋子摆满了
    }
    return '不认识的一步 ' + JSON.stringify(s);
  }
  /** 玩 ms 这么久（游戏里的钟），或者做满 max 步 */
  p.play = (ms, max = 1500) => {
    const end = p.now + ms; let i = 0;
    for (; i < max && p.now < end; i++) {
      const l = p.list(), day = R.dayIndex(p.now), g = pick(l, p.cur, { scene: p.scene, moved: p.moved, skip: p.skip, day });
      p.moved = false; p.n++;
      if (!g) { p.bad.push('没有目标'); break; }
      if (p.cur && p.cur !== g.id && !l.some((x) => x.id === p.cur) && reached(p.cur, p.st, p.now, env())) p.done.push(p.cur);
      if (LOG && p.cur !== g.id) console.log('    ' + new Date(p.now + 8 * HOUR).toISOString().slice(5, 16) + ' ' + g.id + ' ' + g.title + ' 体力 ' + R.staminaNow(p.st, p.now) + ' 钱 ' + p.st.coins);
      p.cur = g.id;
      const err = step(g);
      if (err) { p.bad.push(g.id + '：' + err); if (p.bad.length > 5) break; p.now += MIN; }
    }
    return p;
  };
  p.nextDay = () => { p.now += R.time.msToNextDay(p.now) + 5 * HOUR; p.scene = 'town'; p.moved = true; p.cur = null; return p; };
  return p;
}

/* ============================================================ 地方都在，走得到 */
section('地方');
{
  const town = maps.buildTown(), kinds = new Set(town.spots.map((s) => s.kind));
  ok(['station', 'market', 'seedshop', 'stove', 'workbench', 'loom', 'door', 'tram', 'project'].every((k) => kinds.has(k)), '指路会说到的台子，镇上都有');
  const lv = { 1: maps.buildWild(), 2: maps.buildWild2(), 3: maps.buildWild3() };
  const seen = (l) => new Set(R.allNodes(l).map((id) => id.split(':')[1])), all = (o) => Object.keys(o);
  ok(all(C.NODES).every((k) => seen(1).has(k)) && all(C.NODES2).every((k) => seen(2).has(k)) && all(C.NODES3).every((k) => seen(3).has(k)), '每种能采的东西，对应的野外里都长着');
  const onMap = (l) => { const m = new Set(lv[l].nodes.map((n) => n.id)); return R.allNodes(l).every((id) => m.has(id)); };
  ok([1, 2, 3].every(onMap), '规则认的每个采集点，地图上都有这一个');
  const to = (m) => m.exits.map((e) => e.to);
  ok(to(town).includes('wild') && to(lv[1]).includes('town') && to(lv[1]).includes('wild2') && to(lv[2]).includes('wild3') && to(lv[3]).includes('wild2'), '镇 ⇄ 野外 ⇄ 二级 ⇄ 三级，门连得上');
}

/* ============================================================ 新号第一天 */
section('新号');
{
  const p = player(fresh(), T0, { xmas: true }), first = p.list()[0];
  ok(first.id === 't:farm' && first.step.tool === 'hoe', '一进来第一件事是种地，手上该拿锄头');
  ok(ids(p.list()).includes('pat'), '新号的单子里有一件：摸摸窝里的蛋');
  ok(p.list().every((g) => g.title.length <= 8), '每件事的名字不超过八个字');
  p.crafts = ['farm', 'cook'];
  const t0 = p.now; p.play(3 * HOUR);
  ok(!p.bad.length, '只听指路玩三个小时，没有一步是规则不答应的' + (p.bad.length ? '：' + p.bad.join('；') : ''));
  ok((p.st.crafts || []).length === 2 && !R.trialOn(p.st, p.now), '七件小事都做完了，手艺也选了');
  ok(!p.xmas && p.st.inv.f_train !== undefined || (p.st.home.items || []).some((i) => i.id === 'f_train'), '圣诞礼物顺路拆了');
  ok(R.weaponOf(p.st) === 'sword_wood', '木剑有了');
  ok(R.hasGear(p.st, 'kit2'), '趁体验日把野外工具包打出来了');
  const wild = goals(fresh(), T0, { scene: 'wild', xmas: true })[0];
  ok(wild.step.scene === 'wild', '人先跑到野外去了：先说野外能做的，不把他叫回镇里');
  p.t0 = t0;
}

/* ============================================================ 老玩家 */
section('老玩家');
{
  const old = (f) => { const st = fresh(T0 - 20 * 24 * HOUR); delete st.trial; st.crafts = ['farm', 'cook']; st.coins = 640; st.staminaDay = R.dayIndex(T0); st.inv = { potato: 12, turnip: 9, wood: 14, sword_copper: 1, seed_potato: 4 }; st.stats = { ...st.stats, harvested: 80, sold: 900 }; f && f(st); return st; };
  const l = goals(old(), T0, { scene: 'town' });
  ok(!ids(l).some((x) => /^t:/.test(x)), '有存档的人看不到任何新手小事');
  ok(!ids(l).includes('sword_wood') && !ids(goals(old((s) => { s.crafts = ['wood', 'hunt']; }), T0, { scene: 'town' })).includes('sword_wood'), '手里有铜剑，不会叫他去打木剑');
  ok(!ids(l).includes('crafts') && ids(goals(old((s) => { s.crafts = ['farm']; }), T0, {})).includes('crafts'), '手艺选满两门就不再提；只选了一门的会提');
  const bare = { v: 1, uid: 'x', name: '老号', coins: 5, stamina: 80, staminaDay: R.dayIndex(T0), inv: {}, plot: { cells: {} } };
  let threw = ''; try { const g = goals(bare, T0, {}); ok(g.length > 0 && g.every((x) => x.step), '很老的存档（没有手艺、小屋、统计这些字段）也给得出下一步'); } catch (e) { threw = e.message; }
  ok(!threw, '很老的存档不会让它出错' + (threw ? '：' + threw : ''));
  const k3 = goals(old((s) => { s.crafts = ['mine', 'wood']; s.inv = { kit2: 1, kit3: 1, sword_gold: 1, shoe_gold: 1, hoe2: 1 }; }), T0, { scene: 'town' });
  ok(!ids(k3).some((x) => /^kit|^sword|^shoe/.test(x)) && ids(k3).includes('wild3'), '什么都有的人：不再提工具包、剑和鞋，说的是三级野外');
  const x = goals(old(), T0, { scene: 'wild', xmas: true });
  ok(x[0].id !== 'xmas' && goals(old(), T0, { scene: 'town', xmas: true })[0].id === 'xmas', '礼物在镇上才先说，人在野外不催他回来');
  /* 体力见底只是经验减半，什么都照样能做：指路说的跟有力气的时候一个样 */
  const tired = ids(goals(old((s) => { s.stamina = 0; }), T0, { scene: 'town' })), full = ids(goals(old(), T0, { scene: 'town' }));
  ok(tired.join() === full.join() && !tired.includes('eat') && !tired.includes('rest'), '力气用完了：指的路一样不少，不叫他吃，也不叫他歇');
  ok(goals(old((s) => { s.stamina = 0; }), T0, { scene: 'town' }).some((g) => g.step.nodes || g.step.mobs || g.step.water), '力气用完了：照样叫他去采、去打、去钓');
}

/* ============================================================ 窝、今天的小事、钟 */
section('窝、今天的小事、敲钟');
{
  const day = R.dayIndex(T0), old = (f) => { const st = fresh(T0 - 5 * 24 * HOUR); delete st.trial; st.crafts = ['farm', 'cook']; st.staminaDay = day; st.coins = 300; f && f(st); return st; };
  const pet = (o) => old((s) => { s.pet = { ...R.newState({ uid: 'x', name: 'x', now: T0 }).pet, ...o }; });
  const at = (st, sc = 'town') => goals(st, T0, { scene: sc });
  ok(ids(at(pet({}))).includes('pat') && at(pet({})).find((g) => g.id === 'pat').step.spot === 'nest', '今天还没摸蛋：叫他去门口摸一摸');
  ok(!ids(at(pet({ patDay: day }))).includes('pat'), '今天摸过了：不再提');
  ok(at(pet({ egg: { kind: 'plain', warm: 5, need: 5 } }))[0].id === 'hatch' && !ids(at(pet({ egg: { kind: 'plain', warm: 5, need: 5 } }))).includes('pat'), '蛋热够了：第一件就是看它破壳');
  const kind = Object.keys(C.PETS)[0], own = pet({ own: [{ id: kind, c: 0, day: day - 2 }], out: 0, patDay: day });
  ok(ids(at(own)).includes('petgift') && !ids(at(pet({ own: [{ id: kind, c: 0, day: day - 2 }], out: 0, patDay: day, giftDay: day }))).includes('petgift'), '小动物叼了东西回来：提一句；拿过就不提');
  const st = old(), todo = R.todayView(st, T0), list = ids(at(st));
  ok(todo.length === 3 && todo.filter((x) => list.includes('y:' + x.id)).length >= 2, '今天的小事排进单子里：' + todo.map((x) => x.id));
  const pool = Object.keys(C.TODAY.pool), none = [], ways = [];
  for (let d = 0; d < 28; d++) { const now = T0 + d * 24 * HOUR, s = old((x) => { x.staminaDay = R.dayIndex(now); x.crafts = ['farm', 'wood']; }); for (const x of R.todayView(s, now)) { ways.push(x.id); const g = goals(s, now, { scene: 'town', today: x.id }); if (g.length !== 1 || g[0].id !== 'y:' + x.id || !g[0].step) none.push(d + ':' + x.id); } }
  ok(pool.every((id) => ways.includes(id)) && !none.length, '四个星期里每一件小事，点了都带得到地方 ' + none.slice(0, 5));
  const c = old((s) => { s.today = { day, ids: ['craft', 'fish', 'sell'], got: {}, done: [] }; });     // 种地加做饭：打不了东西，这一件带不了路（界面会说一声），别的照样
  ok(!goals(c, T0, { scene: 'town', today: 'craft' }).length && !ids(at(c)).includes('y:craft') && ids(at(c)).includes('y:fish'), '手艺做不了的那件：不带他白跑');
  const done = old((s) => { s.today = { day, ids: ['party', 'fish', 'sell'], got: {}, done: ['party', 'fish', 'sell'] }; });
  ok(!ids(at(done)).some((x) => x.startsWith('y:')) && ids(at(done)).includes('bell'), '三件都做完了：不再提，平时也能去敲钟');
  ok(reached('y:fish', done, T0) && !reached('y:fish', st, T0) && reached('pat', pet({ patDay: day, egg: { kind: 'plain', warm: 1, need: 5 } }), T0) && !reached('pat', pet({}), T0), '真的做完了才算到');
}

/* ============================================================ 换一件、做成了 */
section('换一件');
{
  const l = goals(fresh(), T0, { scene: 'town', xmas: true }), day = R.dayIndex(T0);
  let skip = {}, cur = pick(l, null, { day }).id; const seen = [cur];
  for (let i = 0; i < l.length + 1; i++) { skip = skipOne(l, cur, skip, day); cur = pick(l, null, { skip, day }).id; seen.push(cur); }
  ok(new Set(seen).size >= l.length - 1, '一直点“换一件”，每一件都轮得到，点完一圈从头来');
  ok(pick(l, null, { skip: { [l[0].id]: day - 1 }, day }).id === l[0].id, '昨天跳过的，今天又会说');
  ok(pick(l, l[2].id, { day }).id === l[2].id, '做到一半，同样要紧的事不插队');
  const st = fresh(); ok(!reached('t:farm', st, T0) && !reached('kit2', st, T0) && reached('sword_wood', { ...st, inv: { sword_wood: 1 } }, T0), '真的做成了才打勾');
}

/* ============================================================ 往后玩：每一对手艺都不会卡住 */
section('往后玩');
{
  const KINDS = Object.keys(C.CRAFT_KINDS), pairs = [];
  KINDS.forEach((a, i) => KINDS.slice(i + 1).forEach((b) => pairs.push([a, b])));
  const price = (id) => ({ price: Math.max(20, Math.round((C.ITEMS[id].value || 20) * 1.2)) });
  const offers = {}; for (const id of ['kit2', 'kit3', 'sword_wood', 'sword_copper', 'sword_iron', 'sword_gold', 'shoe_wood', 'shoe_copper', 'shoe_iron', 'shoe_gold']) offers[id] = price(id);
  const bad = [], noKit2 = [], noKit3 = [], same = [], shoes = [], sword = []; let ms = 0, calls = 0, worst = 0;
  for (const market of [true, false]) for (const c of pairs) {
    const p = player(fresh(), T0, { xmas: true, crafts: c, offers: market ? offers : {} }), name = c.join('+') + (market ? '' : '（没人卖东西）');
    const days = [];
    for (let d = 0; d < 7; d++) { const n0 = p.done.length; p.play(50 * MIN); days.push(new Set(p.done.slice(n0)).size); p.nextDay(); }
    if (p.bad.length) bad.push(name + ' ' + p.bad[0]);
    if (market || c.includes('wood')) { if (!R.hasGear(p.st, 'kit2')) noKit2.push(name); if (!R.hasGear(p.st, 'kit3')) noKit3.push(name); if (!R.shoesOf(p.st)) shoes.push(name); }
    if (R.weaponOf(p.st) === 'stick' || !R.weaponOf(p.st)) sword.push(name);
    if (days.some((n) => n < 1)) same.push(name + ' ' + days.join('/'));
    ms += p.slow; calls += p.calls; worst = Math.max(worst, p.worst);
    if (LOG) console.log('  · ' + name + ' 七天：' + [...new Set(p.done)].join(' ') + ' | 剑 ' + R.weaponOf(p.st) + ' 鞋 ' + R.shoesOf(p.st) + ' 钱 ' + p.st.coins);
  }
  ok(!bad.length, pairs.length + ' 对手艺，有人卖东西和没人卖东西各玩七天，指的每一步规则都答应' + (bad.length ? '：' + bad.slice(0, 4).join('；') : ''));
  ok(!same.length, '每一天都有新的事做成' + (same.length ? '：' + same.slice(0, 4).join('；') : ''));
  ok(!sword.length, '七天里人人都有剑' + (sword.length ? '：' + sword.slice(0, 5).join('；') : ''));
  ok(!noKit2.length, '七天里都进得去二级野外' + (noKit2.length ? '：' + noKit2.slice(0, 5).join('；') : ''));
  ok(!noKit3.length, '七天里都进得去三级野外' + (noKit3.length ? '：' + noKit3.slice(0, 5).join('；') : ''));
  ok(!shoes.length, '七天里都有跑鞋' + (shoes.length ? '：' + shoes.slice(0, 5).join('；') : ''));
  ok(ms / calls < 6, '想一次平均不到 6 毫秒（' + (ms / calls).toFixed(2) + '，最慢 ' + worst.toFixed(0) + '）');
}
console.log(`\n${pass} 项通过，${fail} 项没过`);
process.exitCode = fail ? 1 : 0;
