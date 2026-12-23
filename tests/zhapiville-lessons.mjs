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
const fresh = (now = T0) => R.newState({ uid: 'u_test', name: '小禾', now });
const newBook = (all = false) => ({ all, skip: [], hits: {}, tail: false });
const LV = { wild: 1, wild2: 2, wild3: 3 }, pics = new Set();

/** 只听教学的玩家：条上说什么就做什么。返回上过的课、每一句话、规则不答应的事 */
function pupil(st, now, o = {}) {
  const p = { st, now, book: { ...newBook(o.all), ...o.book }, scene: o.scene || 'town', tool: 'hand', xmas: o.xmas !== false, at: null, order: [], said: [], bad: [], idle: 0 };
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
        const m = L.moment({ id: l.id, goal: l.goal, scene: p.scene, info, tool: p.tool, slot: (t) => slots().indexOf(t) + 1, place: '', hits: p.book.hits });
        if (!m || !m.text) { p.bad.push(l.id + '：没话说'); return p; }
        if (m.key === key) { p.bad.push(l.id + '：照做了还是同一句「' + m.text + '」'); return p; }
        key = m.key; pics.add(m.pic); p.said.push(l.id + '｜' + m.text + (m.keys.length ? '｜' + m.keys.join('') : '')); if (LOG) console.log('    ' + p.said[p.said.length - 1]);
        if (m.key === 'walk') { p.book.hits = { ...p.book.hits, walk: 1 }; break; }
        if (m.key.startsWith('go:')) { p.scene = s.scene; p.now += 12e3; break; }
        if (m.key === 'go') { info = { arrived: true, facing: false }; p.now += 5e3; continue; }
        if (m.key === 'near') { info = { arrived: true, facing: true }; continue; }
        if (m.key.startsWith('take:')) { if (!m.at || slots()[+m.keys[0] - 1] !== s.tool) p.bad.push('指错了格子 ' + JSON.stringify(m)); p.tool = s.tool; continue; }
        if (m.keys[0] !== 'E') p.bad.push('该按 E：' + JSON.stringify(m));
        hand(s); break;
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

console.log('新玩家从头学到尾');
const a = pupil(fresh(), T0).run();
ok(!a.bad.length, '每一句照做，规则都答应 ' + a.bad.slice(0, 3));
ok(a.order.join() === 'walk,farm,cook,fish,sell,gift,sword,thread,copper,slime', '一课接一课：' + a.order.map((id) => L.lessonOf(id).name).join(' → '));
ok(a.list.length === 11 && a.learned.length === 10 && !a.learned.includes('harvest') && !a.left, '主课十课学完，只剩等萝卜熟了收菜');
ok(a.now - T0 < 6 * MIN, '照着做不到六分钟（' + Math.round((a.now - T0) / 1e3) + ' 秒）');
const farm = a.said.filter((x) => x.startsWith('farm'));
ok(['锄一格地', '种下去', '浇点水'].every((t, i, l) => farm.findIndex((x) => x.includes(t)) > (i ? farm.findIndex((x) => x.includes(l[i - 1])) : -1)), '种萝卜拆成锄地、播种、浇水，按顺序说');
ok(a.said.filter((x) => /拿起(锄头|种子|水壶|鱼竿)｜\d/.test(x)).length === 4, '换工具都说了按几');
ok(a.said.every((x) => x.split('｜')[1].length <= 14), '每一句都不超过 14 个字');

console.log('萝卜熟了');
const tail = { ...a.book, tail: true }, ripe = a.now + 8 * MIN;
ok(!L.lesson(tail, a.st, a.now, { scene: 'town' }), '还没熟：不说话');
ok((L.lesson(tail, a.st, ripe, { scene: 'town' }) || {}).id === 'harvest', '熟了：叫他回来收第一茬');
ok(!L.lesson(tail, a.st, ripe, { scene: 'wild' }), '人在野外：不催他回来');
const h = pupil(a.st, ripe, { book: tail, xmas: false }).run();
ok(!h.bad.length && h.order.join() === 'harvest' && h.st.stats.harvested === 1, '照着做就收到了，收完不再教 ' + h.bad.slice(0, 2));
const slow = pupil(fresh(), T0, { each: (p) => { p.now += 90e3; } }).run();
ok(!slow.bad.length && slow.order.includes('harvest') && slow.learned.length === 11, '学得慢的：半路上萝卜熟了就先去收，十一课都学完');

console.log('选手艺和加星');
const next = a.now + DAY, picked = { ...h.st, crafts: ['cook', 'wood'] };
ok(!L.timeToChoose(h.st, ripe) && L.timeToChoose(h.st, next), '体验日里不催着挑手艺，第二天再教');
ok((L.lesson({ ...tail, hits: h.book.hits }, h.st, next, { scene: 'town' }) || {}).id === 'crafts', '体验日过了：教挑两门手艺');
ok(!L.lesson({ ...tail, hits: h.book.hits }, picked, next, { scene: 'town' }), '挑好了、还没到五级：不说话');
const five = { ...picked, xp: C.LEVELS[4] }, star = L.lesson({ ...tail, hits: h.book.hits }, five, next, { scene: 'town' });
ok(R.upPoints(five).left > 0 && star && star.id === 'star', '到了能升级手艺的时候：教加第一颗星');
const up = R.apply(five, { type: 'craft_up', craft: 'cook' }, next);
ok(up.ok && !L.lesson({ ...tail, hits: h.book.hits }, up.state, next, { scene: 'town' }), '加过一颗就不再教');

console.log('老玩家');
const vet = { ...fresh(T0 - 9 * DAY), xp: 900, crafts: ['farm', 'wood'], trial: null }; vet.stats = { ...vet.stats, harvested: 40, fished: 12, sold: 30, cooked: 9 }; vet.inv = { ...vet.inv, sword_copper: 1 };
ok(L.missing(vet) === 0 && !L.plan(newBook(), vet, T0, { xmas: false }).length, '都会的人课表是空的，一条都不弹');
ok(L.missing(fresh()) === 4, '新号四件事都没做过');
const re = pupil(vet, T0, { all: true, xmas: false }).run();
ok(!re.bad.length && re.list.length >= 7 && !re.list.includes('sword') && !re.list.includes('gift'), '自己点“一步一步教我”可以从头再来，只能做一次的不重做：' + re.list.join(' ') + ' ' + re.bad.slice(0, 2));
ok(['walk', 'farm', 'fish', 'sell', 'copper', 'slime'].every((id) => re.learned.includes(id)), '重来的时候也一课一课学得完');

console.log('各种时候');
const bad = [];
for (let d = 0; d < 28; d += 7) for (const xmas of [true, false]) { const q = pupil(fresh(T0 + d * DAY), T0 + d * DAY, { xmas }).run(); if (q.bad.length || q.learned.length < q.list.length - 1) bad.push(d + ':' + q.bad[0] + q.learned.length); }
ok(!bad.length, '四个季节、有没有圣诞礼物，都能从头学到尾 ' + bad);
const tired = { ...fresh(), stamina: 0 }, t = L.lesson(newBook(), tired, T0, { scene: 'town' });
ok(t && t.id === 'walk' && L.lesson({ ...newBook(), hits: { walk: 1 } }, tired, T0, { scene: 'town' }) !== undefined, '没体力也不出错');
const poor = { ...fresh(), coins: 0, inv: {} }, pq = pupil(poor, T0).run();
ok(!pq.bad.length, '东西全丢光了也不卡住：' + pq.order.join(' ') + ' ' + pq.bad.slice(0, 2));
ok(L.lesson({ ...newBook(), hits: { walk: 1 }, skip: ['farm', 'cook'] }, fresh(), T0, { scene: 'town' }).id === 'fish', '跳过的课不再出现');
ok(L.hear({}, { type: 'fish', id: 'boot' }).fish === undefined && L.hear({}, { type: 'fish', id: 'carp' }).fish === 1 && L.hear({}, { type: 'hunt', kind: 'cap' }).slime === undefined, '钓上旧靴子、打了别的怪：不算学会');
const same = { a: 1 }; ok(L.hear(same, { type: 'levelup' }) === same, '跟课没关系的事：原样还回去');
ok(!goals(fresh(), T0, { scene: 'town' }).some((g) => g.lesson), '平时的指路不受影响');

console.log('画面');
const scenes = read('ui/scenes.js'), missing = [...pics, 'craft', 'sell'].filter((id) => !new RegExp('^\\s*' + id + '(:|\\()', 'm').test(scenes));
ok(pics.size > 8 && !missing.length, '每一句都有自己的小画：' + [...pics].join(' ') + (missing.length ? ' 缺 ' + missing : ''));
ok(L.COURSE.concat(L.TAIL).every((l) => { const [i, w] = L.payoff(l.id, {}); return i && w && w.length <= 18; }), '每一课学会以后都说一句有什么用');
const parts = read('ui/parts.js'); ok(parts.indexOf("'way'") > 0 && parts.indexOf("'lessons'") > parts.indexOf("'way'"), '界面里装上了，排在指路后面');
const cs = path.join(GAME, 'cloud-save.js'); if (fs.existsSync(cs)) ok(fs.readFileSync(cs, 'utf8').includes("'town.lessons.v1'"), '学到哪儿了跟着账号走');

console.log(`\n${pass} 项通过，${fail} 项没过`); process.exit(fail ? 1 : 0);
