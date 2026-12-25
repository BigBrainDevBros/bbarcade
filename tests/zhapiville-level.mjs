#!/usr/bin/env node
/* 《扎啤小镇》等级和职业升级的测试。前半只测规则和存档；后半把真的镇子在 jsdom 里开起来，看经验条、横幅、金光和升级按钮（zhapiville-level-town.mjs）。
   用法：node tests/zhapiville-level.mjs <游戏文件夹或者拼好的网站文件夹> [装了 jsdom 和 @napi-rs/canvas 的 node_modules]
   不给第二个参数就只测前半。 */
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL, fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
if (!process.argv[2]) { console.error('用法：node tests/zhapiville-level.mjs <游戏文件夹> [node_modules]'); process.exit(2); }
let GAME = path.resolve(process.argv[2]);
if (!fs.existsSync(path.join(GAME, 'src', 'rules', 'index.js')) && fs.existsSync(path.join(GAME, 'zhapiville', 'src', 'rules', 'index.js'))) GAME = path.join(GAME, 'zhapiville');
const mod = (p) => import(pathToFileURL(path.join(GAME, 'src', p)).href);
const R = await mod('rules/index.js'), net = await mod('net/index.js');
const C = R.CONTENT, U = C.CRAFT_UP, KINDS = Object.keys(C.CRAFT_KINDS);

let pass = 0, fail = 0;
const ok = (cond, what) => { if (cond) { pass++; console.log('  ✓ ' + what); } else { fail++; console.log('  ✗ ' + what); } };
const section = (t) => console.log(t);
const NOW = Date.UTC(2026, 11, 22, 2, 0, 0), MIN = 60000;
const xpAt = (lv) => C.LEVELS[lv - 1];
const mk = (patch = {}, name = '甲') => { const s = R.newState({ uid: 'u_t', name, town: 'T1', slot: 0, now: NOW }); const { inv, ...top } = patch; Object.assign(s, { trial: null }, top); Object.assign(s.inv, inv || {}); return s; };
const code = (r) => (r.ok ? 'ok' : r.error.code);
const ev = (r, t) => (r.events || []).find((e) => e.type === t);
const act = (s, a, now = NOW) => R.apply(s, a, now);
const inv = (s, id) => s.inv[id] || 0;
/** 换着随机种子做很多次，数一数 */
const many = (n, make, a, count) => { let sum = 0; for (let i = 0; i < n; i++) { const s = make(); s.rng = { s: (Math.imul(i, 0x9e3779b1) + 12345) >>> 0, n: 0 }; const r = act(s, a); if (!r.ok) throw new Error(code(r) + ' ' + JSON.stringify(a)); sum += count(r); } return sum / n; };
const near = (v, want, tol) => Math.abs(v - want) <= tol;

section('经验和等级');
{
  const L = C.LEVELS, gap = L.slice(1).map((x, i) => x - L[i]);
  ok(L.length === 100 && L[99] === 1469600, `最高 100 级，累计经验 ${L[99]}`);
  ok(gap.every((g, i) => g > 0 && (!i || g >= gap[i - 1])) && gap[gap.length - 1] > gap[0] * 50, `${L.length} 级，每一级要的经验越来越多（${gap[0]} → ${gap[gap.length - 1]}）`);
  ok([0, 20, 60, 130, 240, 400, 620, 900, 1250, 1700, 2250, 2900, 3700, 4600, 5600, 6800, 8200, 9800, 11600, 13600, 16000].every((x, i) => L[i] === x), '原来那 21 级的数没动：老玩家不会掉级');
  let i = R.levelInfo(239); ok(i.level === 4 && i.from === 130 && i.to === 240 && near(i.k, 109 / 110, 1e-9), '差一点升级：条快满了');
  i = R.levelInfo(240); ok(i.level === 5 && i.k === 0, '刚升级：条从头来');
  i = R.levelInfo(9e9); ok(i.level === L.length && i.to === null && i.k === 1, '最高级：条是满的');
  ok([undefined, null, NaN, -5, 'x'].every((x) => { const v = R.levelInfo(x); return v.level === 1 && v.k === 0; }), '经验坏了当 0，不报错');
}

section('做什么都有经验');
{
  const gain = (r) => { const e = ev(r, 'xp'); return r.ok && e ? r.state.xp : 0; };
  const base = () => mk({ xp: 0, crafts: ['farm', 'cook'], coins: 5000, inv: { seed_turnip: 5, potato: 9, wood: 60, stone: 60, fiber: 60, fish: 3, kit2: 1, kit3: 1, sword_gold: 1 } });
  let r = act(base(), { type: 'till', x: 1, y: 1 }); ok(r.ok && !ev(r, 'xp'), '锄地不给（免得来回锄地刷）');
  r = act(r.state, { type: 'plant', x: 1, y: 1, seed: 'seed_turnip' }); ok(gain(r) === C.SMALL_XP.plant, '种下 +' + C.SMALL_XP.plant);
  let s = r.state; r = act(s, { type: 'water', x: 1, y: 1 }); ok(r.ok && r.state.xp === s.xp + C.SMALL_XP.water, '浇水 +' + C.SMALL_XP.water);
  r = act(r.state, { type: 'water', x: 1, y: 1 }); ok(code(r) === 'already_wet', '湿的地不能再浇，刷不了');
  s = act(s, { type: 'water', x: 1, y: 1 }).state; r = act(s, { type: 'harvest', x: 1, y: 1 }, NOW + 10 * MIN); ok(r.ok && r.state.xp === s.xp + C.CROPS.turnip.xp, '收萝卜 +' + C.CROPS.turnip.xp);
  r = act(base(), { type: 'cook', recipe: 'roast_potato', n: 1 }); ok(gain(r) > 0, '做饭 +' + gain(r));
  r = act({ ...base(), crafts: ['wood', 'cook'] }, { type: 'craft', recipe: 'shoe_wood', n: 1 }); ok(gain(r) > 0, '锻造 +' + gain(r));
  const tailor = Object.keys(C.CRAFTS).find((k) => C.CRAFTS[k].by === 'tailor' && C.CRAFTS[k].out.id !== k ? true : C.CRAFTS[k].by === 'tailor');
  s = { ...base(), crafts: ['tailor'] }; s.inv = { ...s.inv }; for (const q of C.CRAFTS[tailor].in) s.inv[q.id] = 20; r = act(s, { type: 'craft', recipe: tailor, n: 1 }); ok(gain(r) > 0, '裁缝做衣服 +' + gain(r));
  r = act(base(), { type: 'gather', node: 'w1:tree:0' }); ok(gain(r) > 0, '砍树 +' + gain(r));
  r = act(base(), { type: 'gather', node: 'w1:rock:0' }); ok(gain(r) > 0, '捡石头 +' + gain(r));
  const spot = Object.keys(C.SPOTS)[0]; let fish = 0;
  for (let i = 0; i < 30 && !fish; i++) { s = base(); s.rng = { s: i * 7919 + 1, n: 0 }; r = act(s, { type: 'fish_start', spot }); const f = r.state.fishing; r = act(r.state, { type: 'fish_finish', token: f.token, quality: 1 }, f.biteAt + 4000); if (ev(r, 'fish') && ev(r, 'fish').base !== 'boot') fish = gain(r); }
  ok(fish > 0, '钓到鱼 +' + fish);
  const zero = [];
  for (const lv of [1, 2, 3]) for (const kind of Object.keys(C.MOBS[lv])) { r = act({ ...base(), crafts: ['hunt'] }, { type: 'hunt', mob: `m${lv}:${kind}:0` }); if (!(gain(r) > 0 && gain(r) === C.MOB_KINDS[kind].xp)) zero.push(kind + ':' + code(r)); }
  ok(zero.length === 0, `每一种怪打倒都加经验（${Object.entries(C.MOB_KINDS).map(([, m]) => m.name + ' +' + m.xp).join('，')}）` + (zero.length ? '：' + zero : ''));
  s = base(); s.hunt = { day: R.dayIndex(NOW), n: C.HUNT.daily, at: 0, credit: C.HUNT.burstMs }; r = act(s, { type: 'hunt', mob: 'm1:slime:0' }); ok(r.ok && ev(r, 'hunt').full && gain(r) > 0, '今天的怪物材料拿够了，打怪照样加经验');
  r = act(mk({ xp: xpAt(5) - 1, inv: { seed_turnip: 1 }, plot: { cells: { '1,1': { tilled: true, wetUntil: 0, crop: null } } } }), { type: 'plant', x: 1, y: 1, seed: 'seed_turnip' });
  ok(ev(r, 'levelup') && ev(r, 'levelup').level === 5 && R.upPoints(r.state).left === 1, '种下一颗刚好升到 5 级：报升级，得一次职业升级');
}

section('自己挑一门升级');
{
  const at = (lv, more = {}) => mk({ xp: xpAt(lv), crafts: ['farm', 'cook'], ...more });
  ok(R.upPoints(at(4)).left === 0 && R.upPoints(at(4)).nextAt === 5 && R.upPoints(at(5)).left === 1 && R.upPoints(at(9)).left === 1 && R.upPoints(at(10)).left === 2, `每 ${U.every} 级一次`);
  ok(R.upPoints(at(C.LEVELS.length)).earned === 20 && R.upPoints(at(C.LEVELS.length)).nextAt === null, '满级一共二十次');
  ok(code(act(at(4), { type: 'craft_up', craft: 'farm' })) === 'no_points', '4 级：还没有机会');
  ok([undefined, 3, '', '__proto__', 'constructor', 'nope'].every((k) => code(act(at(5), { type: 'craft_up', craft: k })) === 'bad_crafts'), '乱传的手艺名都挡掉');
  let r = act(at(5), { type: 'craft_up', craft: 'cook' }); ok(r.ok && r.state.craftUp.cook === 1 && ev(r, 'craft_up').level === 2 && !ev(r, 'craft_up').learn && R.craftLevel(r.state, 'cook') === 2 && R.upPoints(r.state).left === 0 && R.canUpgrade(r.state).length === 0, '5 级升做饭：1 级到 2 级，机会用掉了');
  ok(code(act(r.state, { type: 'craft_up', craft: 'farm' })) === 'no_points', '用完了不能再升');
  let s = at(20); for (let i = 0; i < 3; i++) s = act(s, { type: 'craft_up', craft: 'farm' }).state; ok(s.craftUp.farm === 3 && code(act(s, { type: 'craft_up', craft: 'farm' })) === 'craft_max' && R.craftLevel(s, 'farm') === 4 && R.canUpgrade(s).join() === 'cook,' + KINDS.filter((k) => !['farm', 'cook'].includes(k)).join(), '一门最多三颗星，剩下的机会给另一门');
  /* 换手艺 */
  s.coins = 9999; s.craftsDay = null; r = act(s, { type: 'set_crafts', crafts: ['fish', 'cook'] }); ok(r.ok && R.craftStars(r.state, 'farm') === 0 && R.keptStars(r.state, 'farm') === 3 && R.upPoints(r.state).left === 1, '换掉种地：星先收着，不起作用，也不退机会');
  r = act(r.state, { type: 'set_crafts', crafts: ['farm', 'cook'] }, NOW + 86400000); ok(r.ok && R.craftStars(r.state, 'farm') === 3, '换回来：三颗星还在');
  const t = R.newState({ uid: 'n', name: '新来的', town: 'T1', slot: 0, now: NOW }); t.xp = xpAt(5); ok(KINDS.every((k) => R.craftStars(t, k) === 0) && code(act(t, { type: 'craft_up', craft: 'farm' })) === 'pick_first', '体验日还没选手艺：不能升，机会留着');
}

section('没学过的手艺：0 级到 1 级');
{
  const at = (lv, more = {}) => mk({ xp: xpAt(lv), crafts: ['farm', 'cook'], coins: 777, ...more });
  ok(code(act(at(4), { type: 'craft_up', craft: 'fish' })) === 'no_points' && R.craftLevel(at(4), 'fish') === 0 && R.craftLevel(at(4), 'farm') === 1, '没有机会就学不了；没学过是 0 级，选的两门是 1 级');
  let r = act(at(5), { type: 'craft_up', craft: 'fish' }), s = r.state;
  ok(r.ok && ev(r, 'craft_up').learn && ev(r, 'craft_up').level === 1 && R.craftLevel(s, 'fish') === 1 && R.masters(s, 'fish', NOW) && s.coins === 777, '5 级学钓鱼：0 级到 1 级，不收铜板');
  ok(s.crafts.join() === 'farm,cook' && R.ownCrafts(s).join() === 'farm,cook,fish' && R.upPoints(s).left === 0 && R.canUpgrade(s).length === 0, '加在原来两门之外，算用掉一次机会');
  ok(code(act(s, { type: 'craft_up', craft: 'mine' })) === 'no_points', '用完了不能再学');
  s.xp = xpAt(10); r = act(s, { type: 'craft_up', craft: 'fish' }); ok(r.ok && R.craftLevel(r.state, 'fish') === 2 && R.craftStars(r.state, 'fish') === 1 && !ev(r, 'craft_up').learn, '学来的接着升：1 级到 2 级，好处照给');
  /* 七门都真的打开了 */
  const door = { farm: (x) => R.canPlant(x, 'corn') !== false, wood: (x) => !R.canCraft(x, 'shoe_wood').locked, tailor: (x) => !R.canCraft(x, Object.keys(C.CRAFTS).find((k) => C.CRAFTS[k].by === 'tailor')).locked, cook: (x) => R.canMakeRecipe(x, 'pumpkin_pie') };
  ok(KINDS.every((k) => { const p = KINDS.filter((x) => x !== k).slice(0, 2), a = at(5, { crafts: p }), b = act(a, { type: 'craft_up', craft: k }).state; return !R.masters(a, k, NOW) && R.masters(b, k, NOW) && (!door[k] || door[k](b)); }), '七门哪一门都能这样学，学了就算会');
  /* 免费的还没选：不让花机会 */
  ok([[], ['farm']].every((c) => R.canUpgrade(at(5, { crafts: c })).length === 0 && code(act(at(5, { crafts: c }), { type: 'craft_up', craft: 'fish' })) === 'pick_first'), '免费的两门还没选满：先去白拿，不花机会');
  /* 换手艺 */
  s = act(at(5), { type: 'craft_up', craft: 'fish' }).state; s.coins = 9999;
  ok(code(act(s, { type: 'set_crafts', crafts: ['farm', 'fish'] })) === 'bad_crafts', '学会的不能再占那两个位子，不白花 500');
  r = act(s, { type: 'set_crafts', crafts: ['mine', 'cook'] }); ok(r.ok && R.ownCrafts(r.state).join() === 'mine,cook,fish' && r.state.coins === 9499, '换掉一门：学会的不受影响');
  /* 换掉的手艺用机会学回来，以前升的还在 */
  s = at(15, { crafts: ['farm', 'cook'], craftUp: { mine: 2 } }); ok(R.craftLevel(s, 'mine') === 0 && R.craftNext(s, 'mine') === 3, '换掉过的手艺：现在 0 级，学回来是 3 级');
  r = act(s, { type: 'craft_up', craft: 'mine' }); ok(R.craftLevel(r.state, 'mine') === 3 && ev(r, 'craft_up').level === 3 && R.upPoints(r.state).left === 0, '学回来：以前升的两次接着算');
  s = at(30); let n = 0; for (const k of KINDS) if (R.craftLevel(s, k) === 0) { r = act(s, { type: 'craft_up', craft: k }); if (r.ok) { s = r.state; n++; } } ok(n === 5 && R.ownCrafts(s).length === 7 && R.upPoints(s).left === 1, '30 级的六次机会：能把七门都学会，还剩一次');
}

section('七门手艺升了都有用');
{
  const S = (k, n, more = {}) => mk({ xp: xpAt(30), crafts: [k], craftUp: n ? { [k]: n } : {}, coins: 9999, ...more });
  const cell = { cells: { '1,1': { tilled: true, wetUntil: 0, crop: { id: 'turnip', plantedAt: 1, at: 1, grown: 0, harvests: 0 } } } };
  const N = 3000, three = (f) => [0, 1, 3].map(f);
  let v = three((n) => many(N, () => S('farm', n, { plot: JSON.parse(JSON.stringify(cell)) }), { type: 'harvest', x: 1, y: 1 }, (r) => ev(r, 'crop').n));
  ok(near(v[1] - v[0], U.farm, 0.04) && near(v[2] - v[0], U.farm * 3, 0.04), '种地：平均每棵收 ' + v.map((x) => x.toFixed(2)).join(' → '));
  const spot = Object.keys(C.SPOTS)[0];
  v = three((n) => many(N, () => S('fish', n), { type: 'fish_start', spot }, (r) => r.state.fishing.biteAt - NOW)); ok(near(v[2] / v[0], 1 - U.fishBite * 3, 0.03), '钓鱼：等咬钩 ' + v.map((x) => (x / 1000).toFixed(1) + ' 秒').join(' → '));
  v = three((n) => { const t = R.fishTable(spot, NOW, 0.7, S('fish', n)); const all = t.reduce((a, f) => a + f.w, 0); return t.filter((f) => !['common', 'junk'].includes(C.FISH[f.id].rarity)).reduce((a, f) => a + f.w, 0) / all; }); ok(v[1] > v[0] && v[2] > v[1], '钓鱼：少见以上的鱼占 ' + v.map((x) => Math.round(x * 100) + '%').join(' → '));
  v = three((n) => many(N, () => S('cook', n, { inv: { potato: 10 } }), { type: 'cook', recipe: 'roast_potato', n: 1 }, (r) => inv(r.state, 'roast_potato'))); ok(near(v[1] - v[0], U.cook, 0.03) && near(v[2] - v[0], U.cook * 3, 0.04), '做饭：做一份得到 ' + v.map((x) => x.toFixed(2)).join(' → '));
  const rec = C.CRAFTS.sword_iron || Object.values(C.CRAFTS).find((x) => x.by === 'wood');
  const need = [0, 1, 2, 3].map((n) => rec.in.map((q) => R.needOf(S('wood', n), rec, q))); ok(need[3].reduce((a, b) => a + b) < need[0].reduce((a, b) => a + b) && need.flat().every((x) => Number.isInteger(x) && x >= 1), '锻造：铁剑的材料 ' + need.map((x) => x.join('+')).join(' → '));
  let s = S('wood', 3); rec.in.forEach((q) => { s.inv[q.id] = R.needOf(s, rec, q); }); let r = act(s, { type: 'craft', recipe: 'sword_iron', n: 1 }); ok(r.ok && rec.in.every((q) => inv(r.state, q.id) === 0), '锻造：只带打过折的材料也做得成，正好用完');
  s = S('wood', 0); rec.in.forEach((q) => { s.inv[q.id] = q.n - (q.n > 1 ? 1 : 0); }); ok(code(act(s, { type: 'craft', recipe: 'sword_iron', n: 1 })) === 'missing_ingredients', '锻造：没升级的人少一个都不行');
  const tk = Object.keys(C.CRAFTS).find((k) => C.CRAFTS[k].by === 'tailor'), tr = C.CRAFTS[tk], mats = Object.fromEntries(tr.in.map((q) => [q.id, q.n]));
  ok(tr.in.every((q) => R.needOf(S('wood', 3), tr, q) === q.n), '锻造的折扣不会漏到裁缝那边');
  v = three((n) => many(N, () => S('tailor', n, { inv: { ...mats } }), { type: 'craft', recipe: tk, n: 1 }, (r2) => ev(r2, 'craft').n / tr.out.n)); ok(near(v[2] - v[0], U.tailor * 3, 0.04), '裁缝：做一件得到 ' + v.map((x) => x.toFixed(2)).join(' → '));
  v = three((n) => many(N, () => S('mine', n), { type: 'gather', node: 'w1:rock:0' }, (r2) => ev(r2, 'gather').n)); ok(near(v[1] - v[0], U.mine, 0.06) && near(v[2] - v[0], U.mine * 3, 0.06), '采矿：平均一次 ' + v.map((x) => x.toFixed(2)).join(' → '));
  v = three((n) => R.hitDamage(S('hunt', n, { inv: { sword_iron: 1 } }), NOW)); ok(v[1] === v[0] + 1 && v[2] === v[0] + 3, '打怪：铁剑一下 ' + v.join(' → ') + ' 点');
  v = three((n) => many(N, () => S('hunt', n, { inv: { sword_iron: 1 } }), { type: 'hunt', mob: 'm1:slime:0' }, (r2) => ev(r2, 'hunt').n)); ok(near(v[2] - v[0], U.huntDrop * 3, 0.06), '打怪：平均掉 ' + v.map((x) => x.toFixed(2)).join(' → '));
  /* 背包快满 */
  s = S('cook', 3, { inv: { potato: 10, roast_potato: C.LIMITS.stack - 1 } }); let full = true; for (let i = 0; i < 50; i++) { s.rng = { s: i * 104729, n: 0 }; r = act(s, { type: 'cook', recipe: 'roast_potato', n: 1 }); full = full && r.ok && inv(r.state, 'roast_potato') === C.LIMITS.stack; } ok(full, '背包只剩一格：多出来的不给，不会做不成');
  /* 没升级的人，随机数和以前一样 */
  s = S('cook', 0, { inv: { potato: 10 } }); r = act(s, { type: 'cook', recipe: 'roast_potato', n: 3 }); ok(JSON.stringify(r.state.rng) === JSON.stringify(s.rng), '没升过级的人不多掷随机数');
}

section('存档');
{
  const old = mk({ xp: xpAt(12), crafts: ['farm', 'hunt'], coins: 321, inv: { sword_iron: 1 } }); delete old.craftUp;
  const n = R.normalize(JSON.parse(JSON.stringify(old))); ok(n && JSON.stringify(n.craftUp) === '{}' && n.xp === old.xp && n.coins === 321 && R.upPoints(n).left === 2, '老存档没有这一栏：照常读，12 级补两次机会');
  const bad = (u, xp = xpAt(10)) => { const s = mk({ xp, crafts: ['farm'], craftUp: u }); return JSON.stringify(R.normalize(s).craftUp); };
  ok(bad({ farm: 99 }) === '{"farm":2}' && bad({ farm: 3 }, 0) === '{}', '写成很多颗：只留等级给得起的');
  ok([null, [], 'x', 5, { nope: 2 }, { farm: 'a' }, { farm: 1.5 }, { farm: -2 }].every((u) => bad(u) === '{}'), '写坏了：当没升过，不报错');
  ok(bad({ farm: 1, hunt: 1 }) === '{"farm":1,"hunt":1}', '好的原样留着');
  /* 花机会学会的手艺 */
  const L = (more, lv = 10) => R.normalize(mk({ xp: xpAt(lv), crafts: ['farm', 'cook'], ...more }));
  ok(JSON.stringify(n.learned) === '[]' && n.crafts.join() === 'farm,hunt', '老存档没有“学会的”那一栏：当没有');
  ok(L({ learned: ['fish', 'mine'] }).learned.join() === 'fish,mine' && L({ learned: ['fish', 'fish', 'nope', 3, null] }).learned.join() === 'fish' && [null, 'x', 5, {}].every((x) => L({ learned: x }).learned.length === 0), '好的原样留着，坏的丢掉');
  ok(L({ learned: ['fish', 'mine', 'wood'] }).learned.length === 2, '不会比等级给得起的多');
  { const x = L({ crafts: ['farm', 'fish'], learned: ['fish'], craftUp: { fish: 1 } }), y = act(x, { type: 'set_crafts', crafts: ['farm', 'cook'] });
    ok(x.crafts.join() === 'farm' && R.craftLevel(x, 'fish') === 2 && y.ok && y.state.coins === x.coins && R.ownCrafts(y.state).length === 3, '旧页面里又花铜板选了学会的那门：学会的还在，空出来的位子再免费挑一门'); }
  { const x = L({ learned: ['fish'], craftUp: { farm: 2 } }); ok(x.learned.length === 1 && x.craftUp.farm === 2 && R.upPoints(x).left === 0 && code(act(x, { type: 'craft_up', craft: 'farm' })) === 'no_points', '旧页面里多花了机会：学会的和升过的都不收回，等级追上来以前不再给'); }
  const m = new Map([['town.save.v1', JSON.stringify(old)]]), storage = { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => { m.set(k, String(v)); }, removeItem: (k) => { m.delete(k); } };
  let b = await net.createBackend({ mode: 'local', storage, auth: null, tickMs: 0 });
  const r = await b.act({ type: 'craft_up', craft: 'hunt' }); b.destroy(); await new Promise((f) => setTimeout(f, 50));
  b = await net.createBackend({ mode: 'local', storage, auth: null, tickMs: 0 }); ok(r.ok && b.state.craftUp.hunt === 1 && R.upPoints(b.state).left === 1, '老存档进来升一颗，关掉再开，星还在'); b.destroy();
  ok(JSON.stringify(R.normalize(R.newState({ uid: 'n', name: '新', town: 'T1', slot: 0, now: NOW })).craftUp) === '{}', '新存档从零开始');
}
if (process.argv[3]) await import(pathToFileURL(path.join(HERE, 'zhapiville-level-town.mjs')).href).then((m) => m.default({ GAME, ok, section, mk, C, R, NOW, modules: path.resolve(process.argv[3]) }));
else console.log('（没给 node_modules，后半“在镇里看”没测）');
console.log(`\n${pass} 项通过，${fail} 项没过`);
process.exit(fail ? 1 : 0);
