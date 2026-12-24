#!/usr/bin/env node
/* 《扎啤小镇》平安夜那次改的规则：体力整个没了、吃东西的新用处、帮浇水不限次数、棉花四季能种、电车 20 块、日子写成“冬 4/7”。
   用法：node tests/zhapiville-eve-rules.mjs <游戏文件夹或者拼好的网站文件夹> <装了 jsdom 和 @napi-rs/canvas 的 node_modules>
   前半截只跑规则（纯函数），后半截把真的游戏开在 jsdom 里看界面。 */
import path from 'node:path';
import fs from 'node:fs';
import { pathToFileURL } from 'node:url';
import openPage from './zhapiville-page.mjs';

if (!process.argv[3]) { console.error('用法：node tests/zhapiville-eve-rules.mjs <网站> <node_modules>'); process.exit(2); }
let GAME = path.resolve(process.argv[2]); if (!fs.existsSync(path.join(GAME, 'src')) && fs.existsSync(path.join(GAME, 'zhapiville', 'src'))) GAME = path.join(GAME, 'zhapiville');
const src = (p) => import(pathToFileURL(path.join(GAME, 'src', p)).href), log = console.log;
let pass = 0, fail = 0; const ok = (c, what) => { if (c) { pass++; log('  ✓ ' + what); } else { fail++; log('  ✗ ' + what); } }, section = (t) => log(t);

const R = await src('rules/index.js'), C = R.CONTENT, MIN = 60e3, HOUR = 60 * MIN, DAY = 24 * HOUR;
const NOW = Date.UTC(2026, 11, 24, 3);       // 冬 4/7，换日以后七个钟头
const fresh = (f) => { const s = R.newState({ uid: 'me', name: '阿明', town: 'T1', slot: 2, now: NOW - 9 * DAY }); Object.assign(s, { crafts: ['farm', 'cook'], trial: null, coins: 500 }); if (f) f(s); return s; };
const act = (s, a, now = NOW) => R.apply(s, a, now);
const must = (s, a, now = NOW) => { const r = R.apply(s, a, now); if (!r.ok) throw new Error(a.type + ' ' + r.error.code); return r; };
const near = (a, b) => Math.abs(a - b) < 1e-6;
const total = (s) => s.xp + (s.xpBit || 0);

section('体力没了');
{
  const files = []; (function walk(d) { for (const f of fs.readdirSync(d, { withFileTypes: true })) { const p = path.join(d, f.name); if (f.isDirectory()) walk(p); else if (/\.(js|css|html)$/.test(f.name)) files.push(p); } })(path.join(GAME, 'src'));
  const left = []; for (const f of files) fs.readFileSync(f, 'utf8').split('\n').forEach((l, i) => { if (/体力|精力|stamina/i.test(l)) left.push(path.basename(f) + ':' + (i + 1)); });
  ok(left.length === 3 && left.filter((x) => x.startsWith('today.js')).length === 2 && left.filter((x) => x.startsWith('index.js')).length === 1, '代码里只剩认老存档的三行：' + left.join('、'));
  const s = R.newState({ uid: 'n', now: NOW }); ok(!('stamina' in s) && !('staminaDay' in s) && !('fed' in s), '新号不再写体力那几个字段');
  const old = fresh((x) => { x.stamina = 0; x.staminaDay = R.dayIndex(NOW); x.fed = { day: R.dayIndex(NOW), n: 120 }; });
  const n = R.normalize(old); ok(n.stamina === 0 && n.staminaDay === old.staminaDay && n.fed.n === 120 && n.v === 1, '老存档里的体力字段原样留着');
  let st = n, bad = 0; for (let i = 0; i < 40; i++) { const r = act(st, { type: 'till', x: i % 8, y: Math.floor(i / 8) }); if (r.ok) { st = r.state; if (r.events.some((e) => e.type === 'stamina' || e.type === 'tired')) bad++; } else bad++; }
  ok(!bad && st.stamina === 0, '体力是 0 的老号连锄 40 格：没人拦、不说累、字段没动');
  const a = must(st, { type: 'water', x: 0, y: 0 }); ok(a.state.xp === st.xp + 1, '经验也是满的');
}

section('升级：野外多一颗心');
{
  const hp = (lv) => R.maxHp({ xp: C.LEVELS[lv - 1] }), ups = []; for (let lv = 2; lv <= C.LEVELS.length; lv++) if (hp(lv) > hp(lv - 1)) ups.push(lv);
  ok(hp(1) === 10 && hp(C.LEVELS.length) === 22 && ups.join() === '3,8,13,18,23,28', '5 颗起，' + ups.join('、') + ' 级各多一颗，最多 11 颗');
  ok(!ups.some((l) => l % C.CRAFT_UP.every === 0), '和升手艺的级错开，隔几级就有一样好处');
}

section('吃东西');
{
  const s = fresh((x) => { x.inv = { bread: 9, pumpkin_pie: 9, lingzhi_soup: 3 }; });
  let r = must(s, { type: 'eat', item: 'bread' }), e = r.events.find((x) => x.type === 'eat');
  ok(e.hearts === 1 && r.state.full.until === NOW + 20 * MIN && r.state.inv.bread === 8, '面包：回 1 颗心，饱 20 分钟');
  ok(R.foodOf('pumpkin_pie').hearts === 3 && R.foodOf('lingzhi_soup').hearts === 5 && R.foodOf('roast_potato').hearts === 1 && R.foodOf('turnip').hearts === 0, '越好的菜回得越多（南瓜派 3，灵芝汤 5）');
  ok(near(R.xpRate(r.state, NOW), 1.2) && near(R.xpRate(r.state, NOW + 20 * MIN), 1), '饱着经验 ×1.2，时间一到就没了');
  r = must(r.state, { type: 'eat', item: 'pumpkin_pie' }, NOW + 10 * MIN); ok(r.state.full.until === NOW + 80 * MIN && near(R.xpRate(r.state, NOW + 11 * MIN), 1.2), '没消完又吃：接着往后延，不叠加');
  for (let i = 0; i < 5; i++) r = must(r.state, { type: 'eat', item: 'pumpkin_pie' }, NOW + 10 * MIN); ok(r.state.full.until === NOW + 130 * MIN, '最多攒两小时，饱到顶也能吃');
  const v = R.fullView(r.state, NOW + 70 * MIN); ok(v.left === HOUR && near(v.k, 0.5), '圈：过一半就剩一半');
  /* 零头不丢：饱着浇 10 格 = 12 经验 */
  let w = { ...r.state, xp: 1000 }; for (let i = 0; i < 10; i++) { w = must(w, { type: 'till', x: i % 8, y: Math.floor(i / 8) }).state; w = must(w, { type: 'water', x: i % 8, y: Math.floor(i / 8) }).state; }
  ok(near(total(w), 1012), '饱着浇 10 格：经验 12（零头攒着）');
  const f = must({ ...r.state, inv: { bread: 2, turnip: 3 } }, { type: 'faint' }); ok(!f.state.full && f.state.inv.bread === 2 && f.state.inv.turnip === 3 && f.state.coins === r.state.coins && f.state.stats.fainted === 1, '被打晕：“吃饱了”没了，东西和铜板一样不丢');
  for (const bad of [{ until: 'x' }, 5, { until: NOW + 99 * DAY }, { until: NaN }]) { const n = R.normalize({ ...fresh(), full: bad }), q = R.fullView(n, NOW); if (q && q.left > C.FOOD.maxMs) ok(false, '写坏的 full 没兜住'); }
  ok(R.fullView(fresh(), NOW) === null && R.fullView(null, NOW) === null, '老存档没有这个字段：就是没吃');
  ok(act(s, { type: 'eat', item: 'turnip' }).error.code === 'bad_item' || act({ ...s, inv: { turnip: 1 } }, { type: 'eat', item: 'turnip' }).error.code === 'not_food', '不是菜的不能吃');
}

section('好锄头、钟楼');
{
  const plain = must(fresh((s) => { s.plot = { cells: {} }; }), { type: 'till', x: 3, y: 2, v: true }); ok(Object.keys(plain.state.plot.cells).join() === '3,2', '平常的锄头：一下一格');
  const good = (cells = {}) => fresh((s) => { s.plot = { cells }; s.inv.hoe2 = 1; });
  const keys = (s, a) => Object.keys(must(s, { type: 'till', ...a }).state.plot.cells).sort().join(' ');
  ok(keys(good(), { x: 3, y: 2 }) === '2,2 3,2 4,2' && keys(good(), { x: 3, y: 2, v: true }) === '3,1 3,2 3,3', '好锄头：一下一排三格，横竖看人朝哪边');
  ok(keys(good(), { x: 0, y: 0 }) === '0,0 1,0' && keys(good(), { x: 7, y: 5, v: true }) === '7,4 7,5', '到了地边上：只锄自己地里的');
  const crop = { tilled: true, wetUntil: NOW + HOUR, crop: { id: 'turnip', plantedAt: NOW, at: NOW, grown: 0, harvests: 0 } }, r = must(good({ '2,2': crop }), { type: 'till', x: 3, y: 2 });
  ok(JSON.stringify(r.state.plot.cells['2,2']) === JSON.stringify(crop) && r.events.filter((e) => e.type === 'till').length === 2, '旁边种着菜的不碰');
  ok(act(good({ '3,2': crop }), { type: 'till', x: 3, y: 2 }).error.code === 'already_tilled', '对着的那格锄过了：照样说锄过了');
  ok(near(R.xpRate({ perks: ['clock_tower'] }, NOW), 1.1) && near(R.xpRate({ perks: ['clock_tower'], full: { from: NOW, until: NOW + HOUR } }, NOW), 1.3), '钟楼：经验 +10%；吃饱了再加两成');
  const p = C.PROJECTS.find((x) => x.key === 'clock_tower'); ok(p.need.wood === 200 && p.need.stone === 150 && p.need.coins === 5000 && /经验/.test(p.perk), '工程的 key 和价钱没动');
}

section('来回刷：前面给满，往后只剩一点点，不说话');
{
  /* 浇 → 铲 → 锄 → 浇……一格地刷一天 */
  let s = fresh((x) => { x.plot = { cells: {} }; x.xp = 1000; }), talk = 0; const c0 = s.coins;
  s = must(s, { type: 'till', x: 0, y: 0 }).state;
  for (let i = 0; i < 400; i++) { for (const type of ['water', 'clear', 'till']) { const r = must(s, { type, x: 0, y: 0 }, NOW + i); s = r.state; if (r.events.some((e) => !['water', 'clear', 'till', 'xp', 'today', 'coins', 'levelup', 'egg_warm'].includes(e.type))) talk++; } }
  const today = s.today ? s.today.done.length * C.TODAY.xp : 0;
  ok(near(total(s), 1000 + 300 + 100 * 0.2 + today) && !talk, '浇了铲、铲了锄再浇 400 回：经验 300 + 20，没有多出来的提示'); ok(s.coins - c0 === (s.today ? s.today.done.length : 0) * C.TODAY.coins, '铜板一个没多');
  const r = must(s, { type: 'water', x: 0, y: 0 }, NOW + DAY); ok(r.state.xpDay.water === 1, '第二天从头数');
  /* 种 → 铲 */
  let p = fresh((x) => { x.plot = { cells: { '0,0': { tilled: true, wetUntil: 0, crop: null } } }; x.inv.seed_turnip = 999; x.xp = 1000; x.today = null; });
  for (let i = 0; i < 350; i++) { p = must(p, { type: 'plant', x: 0, y: 0, seed: 'seed_turnip' }, NOW + i).state; p = must(p, { type: 'clear', x: 0, y: 0 }, NOW + i).state; }
  ok(near(total(p), 1000 + 300 + 50 * 0.2 + (p.today ? p.today.done.length * C.TODAY.xp : 0)), '种了铲、铲了种 350 回：300 次以后只剩两成');
  /* 好好种地的碰不到 */
  let g = fresh((x) => { x.plot = { cells: { '0,0': { tilled: true, wetUntil: 0, crop: null } } }; x.inv.seed_turnip = 999; }), t = NOW - 6 * HOUR;
  for (let i = 0; i < 40; i++) { g = must(g, { type: 'plant', x: 0, y: 0, seed: 'seed_turnip' }, t).state; t += 13 * MIN; g = must(g, { type: 'harvest', x: 0, y: 0 }, t).state; }
  ok((g.xpDay.plant || 0) === 0, '种下去、等它熟、收上来：不算在来回种里头');
  /* 钓鱼 */
  let f = fresh((x) => { x.xpDay = { day: R.dayIndex(NOW), fish: 200 }; }), got = 0, sum = 0; const base = total(f);
  for (let i = 0; got < 20 && i < 200; i++) { const at = NOW + i * 30e3, a = must(f, { type: 'fish_start', spot: 'pond' }, at), b = must(a.state, { type: 'fish_finish', token: a.state.fishing.token, quality: 1 }, a.state.fishing.biteAt + 2500); f = b.state; const e = b.events.find((q) => q.type === 'fish'); if (e) { got++; sum += Math.round(C.FISH[e.base].xp * C.FISH_SIZE.grades[e.grade].xp); } }
  ok(got === 20 && near(total(f), base + sum * 0.2 + (f.today ? f.today.done.length * C.TODAY.xp : 0)), '一天钓过 200 条以后：鱼照拿，经验剩两成');
}

section('帮邻居浇水');
{
  let s = fresh((x) => { x.xp = 1000; }), bad = 0; const c0 = s.coins, inv = JSON.stringify(s.inv);
  for (let i = 0; i < 80; i++) { const r = R.helpCost(s, NOW + i); if (!r.ok || r.events.some((e) => 'left' in e)) bad++; else s = r.state; }
  ok(!bad && s.helps.n === 80, '一天帮 80 次也行，不再数还剩几次'); ok(s.coins === c0 && JSON.stringify(s.inv) === inv, '不给铜板、不给东西'); ok(near(total(s), 1000 + 50 + 30 * 0.2), '经验：前 50 次给满，往后两成');
}

section('棉花、电车、日子');
{
  ok(C.CROPS.cotton.seasons.length === 4 && [0, 7, 14, 21].every((d) => R.plantable('seed_cotton', NOW + d * DAY)), '棉花四季都能种'); ok(!R.plantable('seed_pumpkin', NOW) && !R.plantable('seed_tomato', NOW), '别的菜还是各有各的季节');
  const r = must(fresh(), { type: 'tram' }); ok(C.ECON.tramFare === 20 && r.state.coins === 480, '坐一次电车 20 个铜板'); const no = act(fresh((s) => { s.coins = 19; }), { type: 'tram' }); ok(!no.ok && no.error.code === 'no_coins' && /20/.test(no.error.msg) && /走/.test(no.error.msg), '钱不够：「' + no.error.msg + '」');
  ok(R.playedDay(fresh((s) => { s.staminaDay = 5; s.createdAt = undefined; })) === 5 && R.playedDay({}) === null, '上次玩是哪天：老存档照旧认得');
}

section('界面');
{
  const save = fresh((s) => { s.xp = 700; s.coins = 7; s.story = { read: ['arrive'] }; s.stamina = 3; s.staminaDay = R.dayIndex(NOW); s.inv = { bread: 3, seed_turnip: 5 }; });
  const page = await openPage({ GAME, modules: path.resolve(process.argv[3]), save, now: NOW, wire() {} }), { game, w, go, doc, problems } = page;
  const $ = (q) => doc.querySelector(q), text = (q) => (($(q) || {}).textContent || ''); await go(1500);
  ok(text('.tn-st-date').includes('冬 4/7') && !/第.*天/.test(text('.tn-status')), '左上角写「冬 4/7」'); ok(!$('.tn-st-stam') && !$('.tn-bar'), '没有体力条了'); ok($('.tn-f-ring') && $('.tn-f-ring').hidden, '没吃东西：小碗不露面');
  game.ui.open('bag'); await go(300); const cell = [...doc.querySelectorAll('.tn-panel .tn-slot')].find((x) => (x.dataset.key || '').includes('bread')); cell.click(); await go(300);
  const eat = [...doc.querySelectorAll('.tn-panel button')].find((b) => b.textContent.trim() === '吃'); ok(eat && !eat.disabled && /饱 20 分钟/.test(text('.tn-bag-desc')), '背包里写着「' + text('.tn-bag-desc') + '」'); eat.click(); await go(1500);
  ok(game.state.full && game.state.inv.bread === 2 && !$('.tn-f-ring').hidden, '吃了：小碗亮出来'); game.ui.close();
  game.ui.open('tram'); await go(600); ok(/20/.test(text('.tn-v-ticket')) && /走过去/.test(text('.tn-v-ticket')) && /还差 13/.test(text('.tn-v-line')), '电车站：票价 20，钱不够说可以走过去'); game.ui.close();
  game.ui.open('notice'); await go(600); ok(text('.tn-b-big') === '冬 4/7', '留言板也写「冬 4/7」'); game.ui.close();
  let words = ''; for (const p of ['full', 'cook', 'hunt', 'water', 'tram']) { game.ui.open('help', { page: p }); await go(200); words += text('.tn-v-help'); game.ui.close(); }
  ok(!/体力|力气|10 次/.test(words) && /吃饱了/.test(words) && /帮多少次都行/.test(words) && /车票 20 铜板/.test(words), '怎么玩：几页的字都跟着改了');
  /* 野外：升级多的心、吃了回心 */
  const gate = w.outdoor.mapOf('wild:T1').exits.find((e) => e.to === 'town').spawn; let hp = null; game.on('hp', (v) => { hp = v; });
  w.goto('wild:T1', gate, 'right'); await go(1500); ok(hp && hp.wild && hp.max === 12 && hp.hp === 12, '7 级到了野外：6 颗心');
  ok(!problems.length, '从头到尾没有报错' + (problems.length ? '：' + problems.slice(0, 3).join(' | ') : ''));
}

log(pass + ' 项通过，' + fail + ' 项没过'); process.exit(fail ? 1 : 0);
