#!/usr/bin/env node
/* 《扎啤小镇》一步一步教（src/guide/lessons.js）的测试。
   教什么只看存档和“这一回做了什么”，所以在 node 里就能让一个“只听教学的新玩家”照着做：每一个动作都交给真的规则，规则不答应就算没过。
   用法：node tests/zhapiville-lessons.mjs <游戏文件夹或者拼好的网站文件夹> [--log] */
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

let GAME = path.resolve(process.argv[2] || '');
if (!fs.existsSync(path.join(GAME, 'src/guide/lessons.js'))) GAME = path.join(GAME, 'zhapiville');
if (!fs.existsSync(path.join(GAME, 'src/guide/lessons.js'))) { console.error('用法：node tests/zhapiville-lessons.mjs <游戏文件夹>（里面要有 src/guide/lessons.js）'); process.exit(2); }
const mod = (p) => import(pathToFileURL(path.join(GAME, 'src', p)).href), read = (p) => fs.readFileSync(path.join(GAME, 'src', p), 'utf8');
const L = await mod('guide/lessons.js'), R = await mod('rules/index.js'), { goals } = await mod('guide/goals.js');
const C = R.CONTENT, LOG = process.argv.includes('--log');
let pass = 0, fail = 0;
const ok = (c, what) => { if (c) { pass++; console.log('  ✓ ' + what); } else { fail++; console.log('  ✗ ' + what); } };
const T0 = Date.parse('2026-12-22T14:00:00+08:00'), MIN = 60e3, DAY = 864e5;
/* 新来的人还没拿到钥匙，蛋先放在院门口（真进镇时 net/local.js 就是这么开头的）；拿到钥匙以后窝在屋里 */
const fresh = (now = T0) => { const s = R.newState({ uid: 'u_test', name: '小禾', now }); return R.newLodge ? { ...s, lodge: { ...R.newLodge(), at: now } } : s; };
const newBook = (all = false) => ({ all, skip: [], hits: {}, tail: false });
const WALK = ['W', 'A', 'S', 'D'].join();
const LV = { wild: 1, wild2: 2, wild3: 3 }, pics = new Set();

/** 只听教学的玩家：条上说什么就做什么。返回上过的课、每一句话、规则不答应的事 */
function pupil(st, now, o = {}) {
  const p = { st, now, book: { ...newBook(o.all), ...o.book }, scene: o.scene || 'town', tool: 'hand', xmas: o.xmas !== false, at: null, order: [], said: [], bad: [], walked: !!o.walked };
  const env = () => ({ scene: p.scene, xmas: p.xmas });
  const slots = () => ['hand', 'hoe', 'can', 'rod', ...Object.keys(p.st.inv).filter((k) => k.startsWith('seed_') && p.st.inv[k] > 0)];
  const act = (a) => { const r = R.apply(p.st, a, p.now); if (!r.ok) { p.bad.push(p.at + '：' + r.error.code + ' ' + JSON.stringify(a)); return; } p.st = r.state; for (const e of r.events || []) p.book.hits = L.hear(p.book.hits, e); };
  const bag = (id) => p.st.inv[id] || 0;
  function hand(s) {                                         // 按 E，或者在面板里点那个按钮
    const key = (s.row || '').split(':').slice(1).join(':'); p.now += 2e3;
    if (s.cells) { const [x, y] = s.cells[0], t = s.tool; return act(t === 'hoe' ? { type: 'till', x, y } : t === 'can' ? { type: 'water', x, y } : t ? { type: 'plant', x, y, seed: t } : { type: 'harvest', x, y }); }
    if (s.nodes) return act({ type: 'gather', node: R.allNodes(LV[p.scene]).find((id) => s.nodes.includes(id.split(':')[1]) && R.nodeView(p.st, id, p.now).ready) });
    if (s.mobs) return act({ type: 'hunt', mob: R.allMobs(LV[p.scene]).find((id) => s.mobs.includes(id.split(':')[1]) && R.mobView(p.st, id, p.now).ready) });
    if (s.water) { act({ type: 'fish_start', spot: 'river' }); p.now = p.st.fishing.biteAt + 2500; return act({ type: 'fish_finish', token: p.st.fishing.token, quality: 0.7 }); }
    if (s.spot === 'xmas_tree') { p.xmas = false; p.book.hits = L.hear(p.book.hits, { type: 'xmas_gift', id: 'hat_santa' }); return null; }
    if (s.spot === 'nest') return act({ type: R.petView(p.st, p.now).egg.ready ? 'egg_hatch' : 'egg_pat' });
    if (s.spot === 'bell') { p.now += C.PARTY.leadMs + C.PARTY.games.star.ms; return act({ type: 'party_end', game: 'star', score: 6, players: 1, place: 1 }); }
    if (s.spot === 'station') return act({ type: 'station_sell', item: key, n: bag(key) });
    if (s.spot === 'seedshop') return act({ type: 'shop_buy', item: 'seed_' + key, n: 1 });
    if (s.spot === 'stove') return act({ type: 'cook', recipe: key, n: 1 });
    if (s.spot === 'workbench' || s.spot === 'loom') return act({ type: 'craft', recipe: key, n: 1 });
    p.bad.push('不认识的一步 ' + JSON.stringify(s)); return null;
  }
  p.run = (max = 400) => {
    p.list = L.plan(p.book, p.st, p.now, env());
    for (let i = 0; i < max; i++) {
      const l = L.lesson(p.book, p.st, p.now, env(), p.at);
      if (!l) break;
      if (l.id !== p.at) { p.at = l.id; p.order.push(l.id); }
      const s = l.goal && l.goal.step; let info = { arrived: false, facing: false }, key = '';
      for (let k = 0; k < 8; k++) {                          // 一个动作一个动作来：走过去 → 走近 → 拿工具 → 按 E
        const m = L.moment({ id: l.id, goal: l.goal, scene: p.scene, info, tool: p.tool, slot: (t) => slots().indexOf(t) + 1, place: '', hits: p.book.hits, walked: p.walked });
        if (!m || !m.text) { p.bad.push(l.id + '：没话说'); return p; }
        if (m.key === key) { p.bad.push(l.id + '：照做了还是同一句「' + m.text + '」'); return p; }
        key = m.key; pics.add(m.pic); p.said.push(l.id + '｜' + m.text + (m.keys.length ? '｜' + m.keys.join('') : '')); if (LOG) console.log('    ' + p.said[p.said.length - 1]);
        if (m.key === 'walk') { if (m.keys.join() !== WALK) p.bad.push('走路没画键帽'); p.walked = true; info = { arrived: true, facing: false }; p.now += 3e3; continue; }
        if (m.open) { p.opened = m.open; if (m.open === 'look') { p.book.hits = { ...p.book.hits, look: 1 }; } break; }
        if (m.key.startsWith('go:')) { p.scene = s.scene; p.now += 12e3; break; }
        if (m.key === 'go') { info = { arrived: true, facing: false }; p.now += 5e3; continue; }
        if (m.key === 'near') { info = { arrived: true, facing: true }; continue; }
        if (m.key.startsWith('take:')) { if (!m.at || slots()[+m.keys[0] - 1] !== s.tool) p.bad.push('指错了格子 ' + JSON.stringify(m)); p.tool = s.tool; continue; }
        if (m.keys[0] !== (s.mobs || s.nodes ? 'mouse' : 'E')) p.bad.push('该按 E（野外是左键）：' + JSON.stringify(m));
        hand(s); p.tool = L.handSeed({ id: l.id, goal: l.goal }, p.book.hits, p.tool) || p.tool; break;
      }
      if (p.bad.length) break;
      if (o.each) o.each(p);
    }
    p.learned = p.list.filter((id) => L.finished(L.lessonOf(id), p.book, p.st, p.now, env()));
    p.left = L.lesson(p.book, p.st, p.now, env(), null);
    return p;
  };
  return p;
}

const learn = (st, now, id, o = {}) => pupil(st, now, { ...o, walked: true, book: { ...newBook(true), one: id } }).run();

console.log('开场四步');
const a = pupil(fresh(), T0).run();
ok(!a.bad.length, '每一句照做，规则都答应 ' + a.bad.slice(0, 3));
ok(a.order.join() === 'harvest,sell,egg,farm' && a.list.join() === a.order.join(), '一步接一步：' + a.order.map((id) => L.lessonOf(id).name).join(' → '));
ok(a.learned.length === 4 && !a.left, '四步都学完，没有剩下的');
ok(a.now - T0 < 90e3, '照着做不到一分半（' + Math.round((a.now - T0) / 1e3) + ' 秒）');
ok(a.said[0] === 'harvest｜萝卜熟了，去摘｜WASD' && a.said.filter((x) => x.includes('WASD')).length === 1, '走路在第一步里顺带教，只说一回');
ok(a.st.stats.harvested >= 5 && Object.values(a.st.plot.cells).filter((c) => c.crop).length === 1, '地里现成的五格萝卜都摘了，又自己种下一颗');
ok(a.st.coins > fresh().coins && R.petView(a.st, a.now).egg.warm > 0, '赚到了铜板，蛋也热了一点');
const farm = a.said.filter((x) => x.startsWith('farm')), step = (t) => farm.findIndex((x) => x.includes(t));
ok(step('锄一格地') >= 0 && step('种下去') > step('锄一格地') && step('浇点水') > step('种下去'), '锄一格、种一颗、浇点水，按顺序说：' + farm.map((x) => x.split('｜')[1]).join(' → '));
ok(a.said.filter((x) => /拿起(锄头|种子|水壶)/.test(x)).every((x) => /｜\d$/.test(x)) && a.said.some((x) => x.includes('拿起种子')), '换工具都说了按几');
ok(a.said.every((x) => x.split('｜')[1].length <= 14), '每一句都不超过 14 个字');
{ /* 他自己把种子种进了刚摘完的湿地里：不用浇，也不许没完没了 */
  let cur = fresh(); for (const [x, y] of C.STARTER.ripe.cells) cur = R.apply(cur, { type: 'harvest', x, y }, T0).state;
  const [x, y] = C.STARTER.ripe.cells[0], q = R.apply(cur, { type: 'plant', x, y, seed: 'seed_turnip' }, T0 + 1e3);
  ok(q.ok && L.finished(L.lessonOf('farm'), { ...newBook(), hits: { plant: 1 } }, q.state, T0 + 2e3, { scene: 'town' }), '种进湿地里也算会了，不会叫他一直种下去');
}
{ /* 地全荒着：从锄地开始；只顾着锄，锄了三格种子就递到手上 */
  const st = fresh(); st.plot = { cells: {} }; const q = pupil(st, T0).run(), f = q.said.filter((x) => x.startsWith('farm')).map((x) => x.split('｜')[1]);
  ok(!q.bad.length && !q.order.includes('harvest') && f.indexOf('锄一格地') >= 0 && f.indexOf('种下去') > f.indexOf('锄一格地'), '地里是空的：从锄地教起 ' + q.bad.slice(0, 2));
  const l = { id: 'farm', goal: L.goalFor('farm', { hits: {} }, fresh(), T0, { scene: 'town' }) }, seed = { ...l, goal: { ...l.goal, step: { ...l.goal.step, tool: 'seed_turnip' } } };
  ok(L.TILL_MAX === 3 && !L.handSeed(seed, { till: 2 }, 'hoe') && L.handSeed(seed, { till: 3 }, 'hoe') === 'seed_turnip' && !L.handSeed(seed, { till: 5, plant: 1 }, 'hoe') && !L.handSeed({ ...seed, id: 'sell' }, { till: 5 }, 'hoe'), '锄了三格还没种：把种子递到手上，只在这一课里');
}

console.log('一进门');
ok(L.brandNew(fresh()) && !L.brandNew({ ...fresh(), xp: 3 }) && !L.brandNew({ ...fresh(), stats: { ...fresh().stats, harvested: 2 } }), '只有一点都没玩过的号才直接开始带');
{ const k = (h, skip = []) => L.parts({ hits: h, skip }).sort().join();
  ok(k({}) === '' && k({ crop: 1 }) === 'bag,level' && k({ crop: 1, sell: 1 }) === 'bag,coins,level' && k({ crop: 1, sell: 1, egg: 1 }) === 'bag,coins,hotbar,level,today', '界面一样一样地出来');
  ok(k({}, ['harvest', 'sell', 'egg', 'farm']) === 'bag,coins,hotbar,level,today', '一路跳过：该有的也都出来'); }
{ const looks = Array.from({ length: 40 }, (_, i) => L.freshLook(R.newState({ uid: 'u_' + i, name: '小禾', now: T0 }))), st = fresh();
  ok(JSON.stringify(L.freshLook(st)) === JSON.stringify(L.freshLook(fresh(T0 + DAY))) && new Set(looks.map((l) => JSON.stringify(l))).size > 30, '每个号自己一个样子，同一个号怎么算都一样');
  ok(looks.every((l) => { const q = R.apply(st, { type: 'set_look', look: l }, T0); return q.ok && !L.plainLook(q.state.look) || L.plainLook(l); }) && L.plainLook(st.look), '配出来的样子规则都认'); }

console.log('挑一个玩');
const env0 = { scene: 'town', xmas: true }, all = L.choices(a.st, a.now, env0), top = all.slice(0, 3).map((l) => l.id);
ok(top.join() === 'fish,bell,gift', '头三张：' + all.slice(0, 3).map((l) => l.name).join('、'));
ok(L.choices(a.st, a.now, { scene: 'town' }).slice(0, 3).map((l) => l.id).join() === 'fish,bell,cook', '没有圣诞礼物的时候换成做饭');
ok(all.length === L.PLAY.length && L.PLAY.every((l) => all.some((x) => x.id === l.id)), '九样都翻得到：' + all.map((l) => l.name).join('、'));
{ const badOne = [];
  for (const l of all) { const q = learn(a.st, a.now, l.id); if (q.bad.length || q.order.join() !== l.id || (l.id === 'look' ? q.opened !== 'look' : !q.learned.includes(l.id) && !L.heard(l.id, q.book.hits)) || q.left) badOne.push(l.id + ':' + (q.bad[0] || q.order.join() + ' ' + (q.left && q.left.id))); }
  ok(!badOne.length, '挑哪张就只教那一件，从头教到会 ' + badOne.slice(0, 3)); }
ok(['fish', 'cook', 'sell', 'gift', 'sword', 'thread', 'copper', 'slime', 'farm', 'harvest', 'crafts', 'star'].every((id) => L.lessonOf(id)), '以前的课一课都没丢（走路并进了第一步）');
{ const did = { ...a.st, stats: { ...a.st.stats, fished: 3 } }, l = L.choices(did, a.now, env0); ok(l[0].id === 'bell' && l.findIndex((x) => x.id === 'fish') >= l.filter((x) => !x.ok).length && l.find((x) => x.id === 'fish').ok, '会了的打个勾，排到后面'); }

console.log('平时');
const tail = { ...a.book, tail: true }, ripe = a.now + 8 * MIN;
ok(!L.lesson(tail, a.st, a.now, { scene: 'town' }) && !L.lesson(tail, a.st, ripe, { scene: 'wild' }), '开场学完：不再一课一课地催');

console.log('选手艺和加星');
const next = a.now + DAY, h = a, picked = { ...h.st, crafts: ['cook', 'wood'] };
ok(!L.timeToChoose(h.st, ripe) && L.timeToChoose(h.st, next), '体验日里不催着挑手艺，第二天再教');
ok((L.lesson({ ...tail, hits: h.book.hits }, h.st, next, { scene: 'town' }) || {}).id === 'crafts', '体验日过了：教挑两门手艺');
ok(!L.lesson({ ...tail, hits: h.book.hits }, picked, next, { scene: 'town' }), '挑好了、还没到五级：不说话');
const five = { ...picked, xp: C.LEVELS[4] }, star = L.lesson({ ...tail, hits: h.book.hits }, five, next, { scene: 'town' });
ok(R.upPoints(five).left > 0 && star && star.id === 'star', '到了能升级手艺的时候：教加第一颗星');
const up = R.apply(five, { type: 'craft_up', craft: 'cook' }, next);
ok(up.ok && !L.lesson({ ...tail, hits: h.book.hits }, up.state, next, { scene: 'town' }), '加过一颗就不再教');

console.log('老玩家');
const vet = { ...fresh(T0 - 9 * DAY), xp: 900, crafts: ['farm', 'wood'], trial: null }; vet.stats = { ...vet.stats, harvested: 40, fished: 12, sold: 30, cooked: 9 }; vet.inv = { ...vet.inv, sword_copper: 1 };
const patted = { ...vet, pet: { ...vet.pet, egg: { ...vet.pet.egg, warm: 1 }, patDay: R.dayIndex(T0) } };
ok(L.missing(vet) === 0 && !L.plan(newBook(), patted, T0, { xmas: false }).length && L.plan(newBook(), vet, T0, {}).join() === 'egg', '都会的人课表是空的；没摸过蛋的老号，自己点进来只教摸蛋');
ok(L.missing(fresh()) === 4, '新号四件事都没做过');
ok(!L.brandNew(vet) && !L.parts(newBook()).length, '玩过的号：不从头带，界面也不藏');
const re = pupil(vet, T0, { all: true, xmas: false, walked: true }).run();
ok(!re.bad.length && ['sell', 'egg', 'farm'].every((id) => re.learned.includes(id)) && !re.left, '自己点“一步一步教我”可以从头再来：' + re.list.join(' ') + ' ' + re.bad.slice(0, 2));
ok(L.choices(vet, T0, { scene: 'town' }).every((l) => l.id !== 'gift' && l.id !== 'sword') && L.choices(vet, T0, { scene: 'town' }).length >= 6, '只能做一次的，做过就不摆出来');

{
  const c = { id: 'harvest', goal: { step: { scene: 'town', cells: [[0, 0]] } }, scene: 'town', slot: () => 0, place: '', hits: {}, walked: true };
  const say = (info) => L.moment({ ...c, info: { arrived: true, facing: false, ...info } });
  ok(['up:W', 'left:A', 'down:S', 'right:D'].every((x) => { const [t, k] = x.split(':'), m = say({ turn: t }); return m.keys.join() === k && /转过去/.test(m.text); }) && say({ turn: null }).key === 'near', '已经站在菜旁边：说按哪个键转过去，不再叫他走到旁边');
}

console.log('各种时候');
const bad = [];
for (let d = 0; d < 28; d += 7) for (const xmas of [true, false]) { const q = pupil(fresh(T0 + d * DAY), T0 + d * DAY, { xmas }).run(); for (const l of L.choices(q.st, q.now, { scene: 'town', xmas })) { const k = learn(q.st, q.now, l.id, { xmas }); if (k.bad.length) bad.push(d + l.id + ':' + k.bad[0]); } if (q.bad.length || q.learned.length < 4) bad.push(d + ':' + q.bad[0] + q.learned.length); }
ok(!bad.length, '四个季节、有没有圣诞礼物，开场和每一张画都学得完 ' + bad);
const tired = pupil({ ...fresh(), stamina: 0 }, T0).run();
ok(!tired.bad.length && tired.learned.length === 4, '以前的存档里体力是 0，照样从头学到尾');
const poor = { ...fresh(), coins: 0, inv: {} }, pq = pupil(poor, T0).run();
ok(!pq.bad.length, '东西全丢光了也不卡住：' + pq.order.join(' ') + ' ' + pq.bad.slice(0, 2));
ok(L.lesson({ ...newBook(), skip: ['harvest', 'sell'] }, fresh(), T0, { scene: 'town' }).id === 'egg', '跳过的课不再出现');
ok(L.hear({}, { type: 'fish', id: 'boot' }).fish === undefined && L.hear({}, { type: 'fish', id: 'carp' }).fish === 1 && L.hear({}, { type: 'hunt', kind: 'cap' }).slime === undefined, '钓上旧靴子、打了别的怪：不算学会');
const same = { a: 1 }; ok(L.hear(same, { type: 'levelup' }) === same, '跟课没关系的事：原样还回去');
ok(!goals(fresh(), T0, { scene: 'town' }).some((g) => g.lesson), '平时的指路不受影响');

console.log('画面');
const scenes = read('ui/scenes.js'), missing = [...pics, ...L.PLAY.map((l) => l.pic), 'craft', 'sell', 'follow', 'contest'].filter((id) => !new RegExp('^\\s*' + id + '(:|\\()', 'm').test(scenes));
ok(pics.size > 8 && !missing.length, '每一句都有自己的小画：' + [...pics].join(' ') + (missing.length ? ' 缺 ' + missing : ''));
ok(L.COURSE.concat(L.TAIL).every((l) => { const [i, w] = L.payoff(l.id, {}); return i && w && w.length <= 18; }), '每一课学会以后都说一句有什么用');
const parts = read('ui/parts.js'); ok(parts.indexOf("'way'") > 0 && parts.indexOf("'lessons'") > parts.indexOf("'way'"), '界面里装上了，排在指路后面');
const cs = path.join(GAME, 'cloud-save.js'); if (fs.existsSync(cs)) ok(fs.readFileSync(cs, 'utf8').includes("'town.lessons.v1'"), '学到哪儿了跟着账号走');

console.log(`\n${pass} 项通过，${fail} 项没过`); process.exit(fail ? 1 : 0);
