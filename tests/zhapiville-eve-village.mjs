#!/usr/bin/env node
/* 《扎啤小镇》村庄成长的测试：工程十二项、村庄等级、几档史莱姆、小活动、面包房 / 集市棚 / 许愿、工地的位置、几个人和旧网页一起捐。
   用法：node tests/zhapiville-eve-village.mjs <游戏文件夹或者拼好的网站> [node_modules，用不到]
   后台是 tests/fake-cz-db.js，不连线上。 */
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { pathToFileURL, fileURLToPath } from 'node:url';

if (!process.argv[2]) { console.error('用法：node tests/zhapiville-eve-village.mjs <游戏文件夹>'); process.exit(2); }
let G = path.resolve(process.argv[2]); if (!fs.existsSync(path.join(G, 'src/rules/index.js'))) G = path.join(G, 'zhapiville');
const mod = (p) => import(pathToFileURL(path.join(G, 'src', p)).href);
const R = { ...(await mod('rules/village.js')), ...(await mod('rules/index.js')) }, net = await mod('net/index.js'), D = await mod('data/village.js'), C = R.CONTENT, P = C.PROJECTS;
const FakeCz = createRequire(import.meta.url)(path.join(path.dirname(fileURLToPath(import.meta.url)), 'fake-cz-db.js'));
let pass = 0, fail = 0;
const ok = (c, what) => { if (c) pass++; else fail++; console.log((c ? '  ✓ ' : '  ✗ ') + what); };
const section = (t) => console.log(t);

const HOUR = 3600000, DAY = 24 * HOUR, NOW = Date.UTC(2026, 11, 24, 2);           // 北京时间上午十点
const KEYS = P.map((p) => p.key), upto = (lv) => KEYS.slice(0, lv - 1);
const mk = (lv = 1, patch = {}) => { const s = R.newState({ uid: 'u', name: '甲', town: 'T1', slot: 0, now: NOW }); const { inv, ...top } = patch; Object.assign(s, { trial: null, perks: upto(lv), crafts: ['hunt', 'fish'] }, top); Object.assign(s.inv, inv || {}); return s; };
const act = (s, a, now = NOW) => R.apply(s, a, now), code = (r) => (r.ok ? 'ok' : r.error.code), n = (s, id) => s.inv[id] || 0;
/** 从 NOW 往后找这个镇哪天是某个活动，返回那天 h 点 */
const findDay = (kind, h, lv, town = 'T1') => { for (let d = 0; d < 400; d++) { const day = R.dayIndex(NOW + d * DAY); if (R.eventOf(town, day, lv) === kind) return NOW + d * DAY + (h - 10) * HOUR; } return null; };

section('工程');
{
  ok(P.length === 12 && KEYS.slice(0, 3).join() === 'clock_tower,fountain,boat' && P[0].need.wood === 200 && P[0].need.stone === 150 && P[0].need.coins === 5000 && new Set(KEYS).size === 12, '十二项，前三项的名字和价钱没动');
  ok(P.every((p) => /^[a-z0-9_]{1,30}$/.test(p.key) && Object.entries(p.need).every(([k, v]) => /^[a-z0-9_]{1,40}$/.test(k) && Number.isInteger(v) && v > 0 && v <= 100000 && (k === 'coins' || C.ITEMS[k]))), '名字、数量都在数据库收得下的范围里，要的东西都真的有');
  ok(P.slice(3).every((p, i) => p.need.coins > P[i + 2].need.coins), '第四项往后，要的铜板一项比一项多：' + P.map((p) => p.need.coins).join(' '));
  ok(P.slice(3).every((p) => p.perk && p.name && !/铜板/.test(p.perk)), '每一项都有好处，没有一项是给铜板');
}

section('村庄等级');
{
  ok(R.levelFor(0) === 1 && R.levelFor(3) === 4 && R.levelFor(12) === 13 && R.levelFor(99) === R.VILLAGE_MAX && R.villageLevel({}) === 1 && R.villageLevel(mk(6)) === 6, '几级 = 1 + 修好的项数');
}

section('史莱姆分档');
{
  const def = (lv, i) => R.mobTier('slime', i, lv);
  ok([1, 2, 3].every((lv) => [0, 1, 2, 3, 4, 5, 6, 7].every((i) => def(lv, i) === 0)), '一到三级：和从前一样');
  ok([4, 7, 10, 12].map((lv) => def(lv, 0)).join() === '1,2,3,4' && [4, 7, 10, 12].every((lv) => def(lv, 3) === 0 && def(lv, 7) === 0) && R.mobTier('shroom', 0, 13) === 0, '四、七、十、十二级各高一档；每四个里总有一个最软的；蘑菇怪不分档');
  const hit = (s, a, now) => act(s, { type: 'hunt', mob: 'm1:slime:0', ...a }, now);
  const rich = { inv: { sword_gold: 1 } }, paid = (lv) => mk(lv, { ...rich, pass: { day: R.dayIndex(NOW), towns: { T2: { nodes: {}, mobs: {} } } } });   // 去别的镇要有今天的票
  ok(hit(mk(1, rich)).ok && code(hit(mk(1, rich), { tier: 1 })) === 'bad_mob' && code(hit(mk(4, rich), { tier: 2 })) === 'bad_mob' && code(hit(mk(13, rich), { tier: 5 })) === 'bad_mob' && code(hit(mk(13, rich), { tier: -1 })) === 'bad_mob' && code(hit(mk(13, rich), { tier: 'x' })) === 'bad_mob', '报高了、乱报的档：不认');
  ok(hit(mk(13, rich), { tier: 4 }).ok && hit(mk(13, rich)).ok, '报得对就认；不报档的（旧网页）照旧打得到');
  ok(code(hit(paid(13), { tier: 4, town: 'T2', lv: 1 })) === 'bad_mob' && hit(paid(1), { tier: 4, town: 'T2', lv: 12 }).ok && code(hit(mk(1, rich), { town: 'T2', lv: 12 })) === 'no_ticket', '在别的镇的野外：看的是那个镇几级');
  let same = true, coins = [0, 0], more = 0;
  for (let i = 0; i < 1500; i++) {
    const a = mk(1, rich), b = mk(12, rich); a.rng = { s: Math.imul(i + 1, 0x9e3779b1) >>> 0, n: 0 }; b.rng = { ...a.rng };
    const x = hit(a), y = hit(b, { tier: 4 }); if (!x.ok || !y.ok) { same = false; break; }
    coins[0] += x.state.coins - a.coins; coins[1] += y.state.coins - b.coins; if (x.state.coins - a.coins !== y.state.coins - b.coins) same = false;
    more += Object.entries(y.state.inv).reduce((t, [k, v]) => t + v, 0) - Object.entries(x.state.inv).reduce((t, [k, v]) => t + v, 0);
  }
  ok(same && coins[0] === coins[1] && more > 0, `打 1500 只：铜板一枚不多（${coins}），料多了 ${more} 件`);
  const s0 = mk(12), s4 = R.tierDef('slime', 4, C.MOB_KINDS.slime);
  ok(s4.hp > C.MOB_KINDS.slime.hp * 2 && s4.atk > C.MOB_KINDS.slime.atk && s4.name !== C.MOB_KINDS.slime.name && C.MOB_KINDS.slime.hp === 4 && s0, '高档的血厚、打人疼、名字不同；原来的数没被改到');
}

section('小活动');
{
  const week = (lv, w, t = 'T1') => [0, 1, 2, 3, 4, 5, 6].map((d) => R.eventOf(t, w * 7 + d, lv));
  let dup = 0, grew = true, kept = true, okFrom = true;
  for (let t = 1; t <= 30; t++) for (let w = 2900; w < 2905; w++) for (let lv = 1; lv <= 13; lv++) {
    const a = week(lv, w, 'T' + t), on = a.filter(Boolean); if (new Set(on).size !== on.length) dup++;
    if (on.length !== D.EVENT_DAYS[lv]) grew = false; if (on.some((k) => D.EVENTS[k].from > lv)) okFrom = false;
    if (lv > 1) { const b = week(lv - 1, w, 'T' + t); if (b.some((k, i) => k && !a[i])) kept = false; }
  }
  ok(!dup && grew && okFrom && kept, '一周里不重样；等级越高天数越多、种类越多，升级只会多不会少：' + D.EVENT_DAYS.slice(1).join(' '));
  ok(week(1, 2900).every((k) => !k) && week(9, 2900).join() === week(9, 2900).join() && [1, 2, 3, 4, 5, 6].some((t) => week(9, 2900, 'T' + t).join() !== week(9, 2900, 'T9').join()), '一级没有活动；谁算都一样；每个镇不一样');
  const t = findDay('rain', 19, 13), noon = t - 7 * HOUR, blade = { inv: { sword_gold: 1 } };
  ok(R.eventMobs('T1', t, 13).length === 12 && !R.eventMobs('T1', noon, 13).length, '史莱姆雨：傍晚才下，十二只小的');
  let r = act(mk(13, blade), { type: 'hunt', mob: 'm1:mini:3' }, t);
  ok(r.ok && r.state.coins === mk(13).coins && n(r.state, 'gel') > 0 && code(act(mk(13, blade), { type: 'hunt', mob: 'm1:mini:3' }, noon)) === 'bad_mob' && code(act(mk(13, blade), { type: 'hunt', mob: 'm1:mini:12' }, t)) === 'bad_mob' && code(act(mk(1, blade), { type: 'hunt', mob: 'm1:mini:3' }, t)) === 'bad_mob', '小史莱姆：掉料不掉钱；没下雨、编号不对、镇还没到级的打不到');
  ok(code(act(r.state, { type: 'hunt', mob: 'm1:mini:3' }, t + 1000)) !== 'ok', '同一只小的不能连着打');
  const g = findDay('gold', 15, 13); r = act(mk(13, blade), { type: 'hunt', mob: 'm1:gold:0' }, g);
  ok(r.ok && r.state.coins === mk(13).coins && n(r.state, 'ore_gold') === 1, '金史莱姆：给一块金矿石，不给铜板');
  const f = findDay('firefly', 21, 13), h = mk(13), a0 = act(h, { type: 'gather', node: 'w1:mushroom:0' }, f), a1 = act(h, { type: 'gather', node: 'w1:mushroom:0' }, f - 9 * HOUR);
  ok(a0.ok && a1.ok && n(a0.state, 'mushroom') === n(a1.state, 'mushroom') + 1, '萤火虫夜：多采一个');
  const m = findDay('meteor', 22, 9);
  const w1 = act(mk(9), { type: 'wish' }, m), w2 = act(w1.state, { type: 'wish' }, m), full = act(act(mk(13), { type: 'wish' }, findDay('meteor', 22, 13)).state, { type: 'wish' }, findDay('meteor', 22, 13));
  ok(w1.ok && w1.state.coins === mk(9).coins && code(w2) === 'no_gift' && full.ok && code(act(mk(9), { type: 'wish' }, m - 10 * HOUR)) === 'no_meteor', '流星夜：一晚许一个愿，有观星台许两个；没流星许不了');
}

section('房子的好处');
{
  let r = act(mk(5), { type: 'bread' });
  ok(r.ok && n(r.state, 'bread') === 1 && code(act(r.state, { type: 'bread' }, NOW + HOUR)) === 'no_gift' && act(r.state, { type: 'bread' }, NOW + DAY).ok && code(act(mk(4), { type: 'bread' })) === 'no_build', '面包房：一天一个，明天又有；没盖好领不了');
  const o = R.swapsOf('T1', R.dayIndex(NOW), 3), s = mk(6, { inv: Object.fromEntries(o.map((x) => [x.give[0], 500])) });
  r = act(s, { type: 'swap', i: 1 });
  ok(r.ok && n(r.state, o[1].give[0]) === n(s, o[1].give[0]) - o[1].give[1] && n(r.state, o[1].get[0]) === n(s, o[1].get[0]) + o[1].get[1] && r.state.coins === s.coins && code(act(r.state, { type: 'swap', i: 1 })) === 'no_gift' && code(act(s, { type: 'swap', i: 3 })) !== 'ok' && code(act(mk(6), { type: 'swap', i: 0 })) !== 'ok' && code(act(mk(5, { inv: s.inv }), { type: 'swap', i: 0 })) !== 'ok', '集市棚：每样一天换一次，东西不够、没这一样的换不了');
  const price = (id) => C.ITEMS[id].fair || C.ITEMS[id].sell || 0;
  ok(D.SWAPS.every(([a, b]) => C.ITEMS[a[0]] && C.ITEMS[b[0]] && (C.ITEMS[b[0]].sell || 0) * b[1] <= (price(a[0]) * a[1]) * 1.001), '换来的东西卖给收购站，不会比拿出去的值钱');
  const winter = [0, 7, 14, 21].map((d) => NOW + d * DAY).find((t) => R.season(t) === 'winter'), sum = Object.keys(C.CROPS).find((c) => C.CROPS[c].seasons.includes('summer') && !C.CROPS[c].seasons.includes('winter'));
  ok(winter && !R.plantable('seed_' + sum, winter, mk(6)) && R.plantable('seed_' + sum, winter, mk(7)) && !R.plantable('seed_' + sum, winter), '温室：冬天也能种夏天的菜（' + sum + '）');
  ok(R.heartsOf(mk(1), 10) === 10 && R.heartsOf(mk(11), 10) === 12, '大钟楼：野外多一颗心');
}

section('老存档');
{
  const s = mk(4); delete s.village; ok(R.villageView(s, NOW).level === 4 && act(s, { type: 'hunt', mob: 'm1:slime:3' }).ok, '没有新字段的存档照常');
  const bad = mk(5, { village: { bread: 'x', wish: 3, swap: { day: 1, got: 'no' } } }); ok(act(bad, { type: 'bread' }).ok, '新字段坏了当没有');
}

section('工地的位置');
{
  const M = await mod('world/maps.js'), t = M.buildTown(), T = 16;
  const hits = (s, x0, y0, x1, y1) => x1 > s.x * T && x0 < (s.x + s.w) * T && y1 > s.y * T && y0 < (s.y + s.h) * T;
  const fresh = D.SITES.filter((s) => D.SITE_AT[s.key]);
  ok(P.every((p) => t.projectSites[p.site || p.key]), '每一项在镇上都有地方');
  const bad = [];
  for (const s of fresh) {
    for (const p of t.plots) for (const [k, b] of Object.entries(p)) if (b && typeof b === 'object' && Number.isFinite(b.x) && Number.isFinite(b.y)) { const big = b.x < 90 && b.y < 90 && k === 'farm', x = big ? b.x * T : b.x, y = big ? b.y * T : b.y; if (hits(s, x, y, x + (big ? 8 * T : 1), y + (big ? 6 * T : 1))) bad.push(s.key + '/地' + p.slot + k); }
    for (const p of t.props) if (!p.deco && !p.flat && !p.fx && !p.border && hits(s, p.x - 5, p.y - 8, p.x + 5, p.y - 2)) bad.push(s.key + '/' + p.frame);
    for (const q of t.nodes) if (hits(s, q.x - 6, q.y - 6, q.x + 6, q.y)) bad.push(s.key + '/点' + q.id);
    for (const o of D.SITES) if (o !== s && hits(s, o.x * T, o.y * T, (o.x + o.w) * T, (o.y + o.h) * T)) bad.push(s.key + '/' + o.key);
    if (s.key !== 'lighthouse') for (let y = s.y; y < s.y + s.h; y++) for (let x = s.x; x < s.x + s.w; x++) if (![M.T.grass, M.T.forest].includes(t.at(x, y))) bad.push(s.key + '/地面' + x + ',' + y);
  }
  ok(!bad.length, '新工地不压房子、地、路、采集点，互相也不压 ' + bad.slice(0, 6));
}

section('大家一起捐：老账算数，旧网页也认');
{
  const S = FakeCz.createState({ users: {} }), store = () => { const m = new Map(); return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k) }; };
  const join = async (i, inv) => { const uid = 'c0ffee00-0000-4000-8000-' + String(i).padStart(12, '0'); S.users[uid] = true; const st = store(); const sv = R.newState({ uid, name: '人' + i, town: 'T1', slot: 0, now: Date.now() }); sv.coins = 200000; Object.assign(sv.inv, inv); st.setItem('town.save.v1', JSON.stringify(sv)); const b = await net.createBackend({ mode: 'local', storage: st, auth: null, tickMs: 0, live: { client: FakeCz.client(S, () => uid), uid, invite: null, base: 'https://x.invalid/', onInviteUsed() {} } }); const ev = []; b.on('events', (l) => ev.push(...l)); return { b, uid, ev }; };
  const A = await join(1, { wood: 900, stone: 900, wheat: 200 }), t = A.b.state.town;
  const plant = (town, key, need, who = A.uid) => { for (const [item, v] of Object.entries(need)) FakeCz.plant(S, 'cz_gifts', { town, key, item, uid: who, name: '老', n: v }); };
  for (const p of P.slice(0, 3)) plant(t, p.key, p.need);
  let v = await A.b.town.project();
  ok(v.key === 'bakery' && v.level === 4 && v.done.join() === 'clock_tower,fountain,boat' && v.pct === 0 && v.next.key === 'market' && A.b.state.perks.length === 3, '老镇早就修好的三项都算数：直接四级，接着修面包房');
  ok((await A.b.town.donate('wood', 300)).ok && (await A.b.town.donate('stone', 200)).ok && (await A.b.town.donate('wheat', 80)).ok, '第四项捐得进去');
  A.ev.length = 0; const last = await A.b.town.donate('coins', 10000); v = await A.b.town.project();
  const done = A.ev.filter((e) => e.type === 'project_done');
  ok(last.ok && v.level === 5 && v.key === 'market' && done.length === 1 && done[0].key === 'bakery' && done[0].level === 5, '捐满了：升到五级，庆祝一次');
  plant('T7', 'clock_tower', P[0].need); const o = await A.b.town.village('T7');
  ok(o.level === 2 && o.key === 'fountain' && (await A.b.town.village('T8')).level === 1, '看得到别的镇几级');
  /* 旧网页只认识前三项：它把修好的写成三项，账本一行都不会动；新网页回来又补齐 */
  const old = R.setPerks(A.b.state, ['clock_tower', 'fountain', 'boat']); const rows = JSON.stringify(S.tables.cz_gifts);
  ok(old.ok && old.state.perks.length === 3 && (await A.b.town.project()).level === 5 && JSON.stringify(S.tables.cz_gifts) === rows, '旧网页把好处写短了也不要紧：等级从账本重新算，捐的一件不少');
  A.ev.length = 0; await A.b.town.project(); ok(!A.ev.some((e) => e.type === 'project_done'), '不会重复庆祝');
  A.b.destroy();
}
console.log(`${pass} 项通过，${fail} 项没过`);
process.exit(fail ? 1 : 0);
