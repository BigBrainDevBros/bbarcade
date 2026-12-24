#!/usr/bin/env node
/* 《扎啤小镇》铜板、无人小店、别的镇野外的门票。
   用法：node tests/zhapiville-eve-shop.mjs <放了 zhapiville 的网站文件夹> [node_modules（用不到）]
   1. 无人小店：把每样东西、每张做法、每粒种子、每个收购价都走一遍，证明买来转手、买原料做成品都亏
   2. 收购站越卖越便宜、敲钟封顶：正常玩一天的人感觉不到，一直刷的人刷不动
   3. 门票：规则、联网（假数据库照 supabase/zhapiville-eve-shop.sql 的规矩）、库里还没跑脚本的时候
   4. 世界：店和亭子摆进去以后，原来的地图、门、采集点一个没动 */
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
if (!process.argv[2]) { console.error('用法：node tests/zhapiville-eve-shop.mjs <网站文件夹>'); process.exit(2); }
const G = path.join(path.resolve(process.argv[2]), 'zhapiville'), mod = (p) => import(pathToFileURL(path.join(G, 'src', p)).href);
const R = await mod('rules/index.js'), C = R.CONTENT, D = await mod('data/shop.js');
let pass = 0, fail = 0;
const ok = (c, what, more) => { if (c) { pass++; console.log('  ✓ ' + what); } else { fail++; console.log('  ✗ ' + what + (more === undefined ? '' : '  → ' + JSON.stringify(more).slice(0, 400))); } };
const DAY = 86400000, NOW = Date.UTC(2026, 11, 24, 2, 0, 0);          // 北京时间上午十点，冬天
const code = (r) => (r && r.ok ? 'ok' : (r && r.error && r.error.code) || '?');
const J = JSON.stringify;
function save(o = {}) { const { inv, ...top } = o, s = R.newState({ uid: 'u_t', name: '测试', town: 'T1', slot: 0, now: NOW - 5 * DAY }); Object.assign(s, top); s.inv = { ...inv }; return s; }
const MASTER = { crafts: ['cook', 'wood'], learned: ['tailor', 'farm', 'fish', 'mine', 'hunt'], craftUp: Object.fromEntries(Object.keys(C.CRAFT_KINDS).map((k) => [k, C.CRAFT_UP.max])), xp: 1e7 };

/* ================================================================== 1 */
console.log('无人小店：卖什么');
const IDS = Object.keys(C.ITEMS), sold = IDS.filter((id) => R.luxSells(id)), sell = (id) => C.ITEMS[id].sell || 0;
ok(sold.length > 100 && [...Object.keys(C.CROPS), ...Object.keys(C.CROPS).map((c) => 'seed_' + c), ...Object.keys(C.RECIPES)].every((id) => sold.includes(id)), '种子、作物、菜，一样不缺（一共 ' + sold.length + ' 样）');
ok(Object.values(C.CRAFTS).every((r) => sold.includes(r.out.id)), '做得出来的东西（剑、鞋、工具、衣服帽子、家具、布线）都有');
{ const no = IDS.filter((id) => !sold.includes(id)); console.log('    不卖：' + no.join(' '));
  ok(IDS.filter((id) => C.ITEMS[id].xmas || C.ITEMS[id].bound || /santa|snowglobe|f_train|trophy|letter|gift/.test(id)).every((id) => !R.luxSells(id)), '节日的、奖杯、绑定的一样不卖');
  ok(IDS.filter((id) => !(sell(id) > 0)).every((id) => !R.luxSells(id)), '收购站不收的（任务、故事里的）也不卖'); }
ok(['', 'nope', '__proto__', 'constructor', 'toString', null, 7, {}].every((x) => !R.luxSells(x) && R.luxPrice(x) === 0), '乱写的名字不卖、也没有价');

console.log('价钱：没有一条路赚得回来');
const price = (id) => R.luxPrice(id);
{ const bad = sold.filter((id) => !(Number.isSafeInteger(price(id)) && price(id) >= 20 * sell(id) && price(id) >= 10 * (C.ITEMS[id].buy || 0)));
  ok(!bad.length, '每样都比收购价贵 20 倍以上，种子比种子铺贵 10 倍以上', bad); }
{ /* 买一样料回来，配上别的料做成东西再卖，最多能多赚出多少：直接卖，或者做成品的卖价减去别的料本来就能卖的钱。
     手艺全满星、料最省、多出来的那几件按机会算进去；成品还能接着做下一样，一路做到底 */
  const up = C.CRAFT_UP, dishes = Object.entries(C.RECIPES).map(([id, r]) => ({ out: id, n: 1 + up.max * up.cook, in: r.in.map((q) => ({ ids: q.id ? [q.id] : C.TAGS[q.tag].ids, n: q.n })) }));
  const made = Object.values(C.CRAFTS).map((r) => ({ out: r.out.id, n: r.out.n * (1 + (r.by === 'tailor' ? up.max * up.tailor : 0)), in: r.in.map((q) => ({ ids: [q.id], n: R.needOf(MASTER, r, q) })) }));
  const worth = (id, deep = 0) => { let w = sell(id); if (deep < 6) for (const m of [...dishes, ...made]) for (const q of m.in) if (q.ids.includes(id)) w = Math.max(w, (m.n * worth(m.out, deep + 1) - m.in.filter((o) => o !== q).reduce((a, o) => a + o.n * Math.min(...o.ids.map(sell)), 0)) / q.n); return w; };
  const rows = sold.map((id) => ({ id, back: worth(id) / price(id) })).sort((a, b) => b.back - a.back);
  console.log('    最接近回本的五样：' + rows.slice(0, 5).map((x) => x.id + ' ' + Math.round(x.back * 100) + '%').join('，'));
  ok(rows.every((x) => x.back < 0.5), '只买缺的那一样料、手艺满级、做成最赚的东西卖掉：最多也拿不回一半', rows.filter((x) => x.back >= 0.5)); }
{ const lose = [];                                                      // 全套料都在这家店买
  const cost = (r) => r.in.reduce((a, q) => a + (r.by ? R.needOf(MASTER, r, q) : q.n) * (q.id ? price(q.id) : Math.min(...C.TAGS[q.tag].ids.map(price))), 0);
  const all = [...Object.entries(C.RECIPES).map(([id, r]) => [id, r, 1]), ...Object.values(C.CRAFTS).map((r) => [r.out.id, r, r.out.n])];
  for (const [id, r, n] of all) lose.push([id, (2 * n * sell(id)) / cost(r)]);
  lose.sort((a, b) => b[1] - a[1]); console.log('    料全在店里买，最不亏的是 ' + lose[0][0] + '：卖回 ' + Math.round(lose[0][1] * 100) + '%');
  ok(all.length > 40 && lose.every((x) => x[1] < 0.25), '料全在店里买、做出来卖：' + all.length + ' 张做法，最多拿回四分之一', lose.slice(0, 5)); }
{ const l = Object.entries(C.CROPS).map(([c, x]) => [c, ((x.yield + 1) * sell(c)) / price('seed_' + c)]);
  ok(l.every((x) => x[1] < 1), '店里的种子种下去、次次多收一个、全卖掉，也不够种子钱', l); }
{ const l = Object.keys(C.CROPS).filter((c) => R.plantable('seed_' + c, NOW) && R.canPlant(save(MASTER), c)), s = save({ ...MASTER, coins: 9999 });
  ok(l.length && l.every((c) => 9999 - R.apply(s, { type: 'shop_buy', item: 'seed_' + c, n: 1 }, NOW).state.coins === C.ITEMS['seed_' + c].buy), '种子铺还是原来的种子价'); }
ok(sold.every((id) => price(id) >= 100), '最便宜的一样也要 ' + Math.min(...sold.map(price)) + '，最贵的 ' + Math.max(...sold.map(price)));

console.log('买东西');
{ const s0 = save({ coins: 100000, crafts: ['farm', 'fish'] }), before = J(s0), r = R.apply(s0, { type: 'lux_buy', item: 'sword_iron', n: 2, price: price('sword_iron') }, NOW), s = r.state;
  ok(r.ok && s.inv.sword_iron === 2 && s.coins === 100000 - 2 * price('sword_iron') && J(s0) === before, '买两把铁剑：东西到手、钱扣对、旧状态没被改');
  ok(!r.events.some((e) => ['craft', 'cook', 'fish', 'harvest', 'xp', 'levelup', 'today'].includes(e.type)) && J(s.stats) === J(s0.stats) && s.xp === s0.xp && J(s.crafts) === J(s0.crafts) && !(s.today && s.today.done.length) && J(s.contest) === J(s0.contest), '不涨经验、不算做过、不算比赛、不算今天的小事');
  ok(code(R.apply({ ...s, inv: { ore_iron: 99, hardwood: 99, spore: 99, gel: 99, wood: 99 } }, { type: 'craft', recipe: 'sword_iron', n: 1 }, NOW)) === 'need_craft', '买得到剑，还是不会打剑');
  const gold = R.apply(s0, { type: 'lux_buy', item: 'goldfish', n: 1 }, NOW).state; ok(J(gold.fishdex) === J(s0.fishdex) && J(gold.records) === J(s0.records), '买来的金鱼不进图鉴、不算纪录');
  ok(code(R.apply(save({ coins: 100 }), { type: 'lux_buy', item: 'turnip', n: 1 }, NOW)) === 'no_coins', '钱不够买不了');
  ok(code(R.apply(s0, { type: 'lux_buy', item: 'turnip', n: 1, price: 1 }, NOW)) === 'bad_price', '价钱和界面上写的对不上就不卖');
  ok(['f_trophy', 'f_snowglobe', 'hat_santa', 'nope', '__proto__'].every((id) => code(R.apply(save({ coins: 1e6 }), { type: 'lux_buy', item: id, n: 1 }, NOW)) !== 'ok'), '不卖的买不到');
  ok([0, -1, 1.5, NaN, '2', 1e9].every((n) => code(R.apply(save({ coins: 1e6 }), { type: 'lux_buy', item: 'turnip', n }, NOW)) !== 'ok'), '个数乱写买不到'); }

/* ================================================================== 2 */
console.log('收购站：同一样越卖越便宜，第二天恢复');
{ const S = D.STATION, all = IDS.filter((id) => sell(id) > 0);
  ok(all.every((id) => R.stationQuote(save(), id, 1, NOW).unit === sell(id)), '每天头一个都是原价');
  const batch = { turnip: D.stationBatch('turnip'), carp: D.stationBatch('carp'), goldfish: D.stationBatch('goldfish'), wood: D.stationBatch('wood') };
  console.log('    按原价收：' + J(batch));
  ok(Object.keys(C.CROPS).every((c) => D.stationBatch(c) >= C.PLOT.w * C.PLOT.h * C.CROPS[c].yield), '整块地收一茬，每种作物都按原价');
  ok(all.every((id) => { let a = 0; for (let k = 0; k < 40; k++) a += D.stationUnit(id, k * D.stationSlot(id).w); return a === D.stationSum(id, 0, 40); }), '一次卖一堆和一个一个卖，钱一样多');
  let s = save({ inv: { carp: 500 }, coins: 0 }); s = R.apply(s, { type: 'station_sell', item: 'carp', n: 400 }, NOW).state;
  const low = R.stationQuote(s, 'carp', 1, NOW).unit; ok(low <= Math.max(1, Math.round(sell('carp') * 0.05)), '卖了四百条以后只剩 ' + low + ' 一条');
  ok(R.stationQuote(s, 'shrimp', 1, NOW).unit === sell('shrimp'), '换一样东西卖还是原价');
  ok(R.stationQuote(s, 'carp_xl', 1, NOW).unit < sell('carp_xl') * 0.1, '大鱼和普通的算同一种，不能拆开来多卖');
  ok(R.stationQuote(s, 'carp', 1, NOW + DAY).unit === sell('carp'), '第二天恢复原价');
  s = save({ inv: { turnip: 10 } }); delete s.station; ok(R.apply(s, { type: 'station_sell', item: 'turnip', n: 10 }, NOW).state.coins === s.coins + 10 * sell('turnip'), '老存档没有这一栏也照卖');
  for (const bad of [null, 7, { day: 'x' }, { day: R.dayIndex(NOW), n: null }, { day: R.dayIndex(NOW), n: { turnip: -5 } }, { day: R.dayIndex(NOW), n: { turnip: 'a' } }]) if (code(R.apply({ ...s, station: bad }, { type: 'station_sell', item: 'turnip', n: 1 }, NOW)) !== 'ok') ok(false, '坏掉的 station 栏', bad);
  ok(S.steps[0] === 1 && S.steps.every((x, i, l) => !i || x < l[i - 1]), '一档比一档低'); }
{ let s = save({ coins: 0 }), t = NOW, paid = []; const g = Object.keys(C.PARTY.games)[0];
  for (let i = 0; i < 20; i++) { t += C.PARTY.games[g].ms + 2000; const c = s.coins, r = R.apply(s, { type: 'party_end', game: g, score: 1, players: 1, place: 1 }, t); if (!r.ok) { ok(false, '敲钟', r.error); break; } s = r.state; paid.push(s.coins - c); }
  ok(paid.slice(0, C.PARTY.paid).every((x) => x > C.PARTY.coins.more) && paid.slice(C.PARTY.paid, C.PARTY.paid + D.PARTY_MORE).every((x) => x === C.PARTY.coins.more) && paid.slice(C.PARTY.paid + D.PARTY_MORE).every((x) => x === 0), '敲钟：三局足奖、再 ' + D.PARTY_MORE + ' 局给 ' + C.PARTY.coins.more + ' 个，往后没有铜板（还能玩）', paid); }

/* ================================================================== 3 */
console.log('门票：规则');
const FARE = R.FARE, KIT = { kit2: 1, kit3: 1 };
{ const s0 = save({ coins: 10000, inv: { ...KIT } });
  ok(R.ticketOn(s0, 'T1', NOW) && !R.ticketOn(s0, 'T2', NOW), '自己镇永远不要票，别的镇要');
  ok(code(R.apply(s0, { type: 'gather', node: 'w2:hardwood:0', town: 'T2' }, NOW)) === 'no_ticket' && code(R.apply(s0, { type: 'hunt', mob: 'm1:slime:0', town: 'T2' }, NOW)) === 'no_ticket', '没票：采不了、打不了');
  const r = R.buyTicket(s0, 'T2', NOW), s1 = r.state;
  ok(r.ok && s1.coins === 10000 - FARE && R.ticketOn(s1, 'T2', NOW) && !R.ticketOn(s1, 'T3', NOW), '买一张扣 ' + FARE + '，只管那一个镇');
  ok(R.buyTicket(s1, 'T2', NOW).state.coins === s1.coins, '同一天再买不多收');
  ok(code(R.buyTicket(s0, 'T1', NOW)) !== 'ok' && code(R.buyTicket(s0, 'x', NOW)) !== 'ok' && code(R.buyTicket(s0, '__proto__', NOW)) !== 'ok', '自己镇、乱写的镇不卖');
  ok(code(R.buyTicket(save({ coins: FARE - 1 }), 'T2', NOW)) === 'no_coins', '钱不够买不了');
  const g = R.apply(s1, { type: 'gather', node: 'w2:hardwood:0', town: 'T2' }, NOW);
  ok(g.ok && g.state.inv.hardwood >= 1 && R.nodeView(g.state, 'w2:hardwood:0', NOW).ready && !R.nodeView(R.abroad(g.state, 'T2', NOW), 'w2:hardwood:0', NOW).ready, '在那边采了一棵：那边没了，自己镇的那棵还在');
  ok(code(R.apply(g.state, { type: 'gather', node: 'w2:hardwood:0', town: 'T2' }, NOW + 1000)) !== 'ok', '同一棵不能再采');
  ok(R.apply(g.state, { type: 'gather', node: 'w2:hardwood:0' }, NOW + 1000).ok, '自己镇的照采');
  ok(R.wildQuota(g.state, 2, NOW).used === R.wildQuota(s1, 2, NOW).used + 1, '每人每天采几处：两边算在一起');
  ok(code(R.apply({ ...s1, inv: {} }, { type: 'gather', node: 'w2:hardwood:0', town: 'T2' }, NOW)) === 'need_kit' && code(R.apply({ ...s1, inv: { kit2: 1 } }, { type: 'gather', node: 'w3:pearl:0', town: 'T2' }, NOW)) !== 'ok', '工具包该有还得有');
  const mid = (await mod('world/maps.js')).buildWild().mobs[0].id, h = R.apply(s1, { type: 'hunt', mob: mid, town: 'T2' }, NOW);
  ok(h.ok && R.huntQuota(h.state, NOW).used === R.huntQuota(s1, NOW).used + 1 && R.mobView(h.state, mid, NOW).ready && !R.mobView(R.abroad(h.state, 'T2', NOW), mid, NOW).ready, '在那边打一只：每天的次数算一次，自己镇那只还在', h.error);
  const full = { ...h.state, hunt: { ...h.state.hunt, n: C.HUNT.daily } }, h2 = R.apply(full, { type: 'hunt', mob: (await mod('world/maps.js')).buildWild().mobs[1].id, town: 'T2' }, NOW + 60000);
  ok(h2.ok && h2.state.coins === full.coins && h2.events.some((e) => e.type === 'hunt' && e.full), '今天在哪个镇打满了，去别的镇也不再掉东西', h2.error);
  let t = NOW; while (R.dayIndex(t) === R.dayIndex(NOW)) t += 600000;
  ok(!R.ticketOn(g.state, 'T2', t) && code(R.apply(g.state, { type: 'gather', node: 'w2:hardwood:1', town: 'T2' }, t)) === 'no_ticket' && new Date(t).getUTCHours() === 20, '过了凌晨四点票就作废', new Date(t).toISOString());
  for (const p of [undefined, null, 7, [], { day: R.dayIndex(NOW) }, { day: R.dayIndex(NOW), towns: [] }, { day: R.dayIndex(NOW), towns: { T2: null } }]) { const s = { ...save({ coins: 9000, inv: { ...KIT } }), pass: p }; try { R.ticketOn(s, 'T2', NOW); R.abroad(s, 'T2', NOW); const a = R.apply(s, { type: 'gather', node: 'w2:hardwood:1' }, NOW), b = R.buyTicket(s, 'T3', NOW); if (!a.ok || !b.ok) ok(false, '坏掉的 pass 栏', p); } catch (e) { ok(false, '坏掉的 pass 栏抛错', [p, String(e)]); } }
  const plain = R.apply(s0, { type: 'gather', node: 'w1:wood:0' }, NOW); ok(plain.state === undefined || !('pass' in plain.state), '没买过票的存档不多出东西'); }

console.log('门票：联网');
{ const FakeCz = createRequire(import.meta.url)('./fake-cz-db.js'), net = await mod('net/index.js');
  const S = FakeCz.createState({ users: {}, now: () => Date.now(), defer: (fn) => setImmediate(fn) }), T = S.tables, rest = [];
  const store = (init) => { const m = new Map(Object.entries(init)); return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k) }; };
  let n = 0;
  async function enter(name, town, slot, o = {}) {
    const uid = o.uid || 'c0ffee00-0000-4000-8000-' + String(++n).padStart(12, '0'); S.users[uid] = true;
    const st = R.newState({ uid, name, town, slot, now: Date.now() - DAY }); Object.assign(st, { coins: 20000 }, o.top); Object.assign(st.inv, KIT, o.inv);
    const storage = o.storage || store({ 'town.save.v1': J(st) });
    const b = await net.createBackend({ mode: 'local', storage, auth: null, tickMs: 0, live: { client: FakeCz.client(S, () => uid), uid, invite: null, base: 'https://x.invalid/', onInviteUsed() {} } });
    const p = { b, uid, storage, get st() { return b.state; } }; rest.push(p); return p;
  }
  const A = await enter('阿明', 'T1', 0), B = await enter('阿北', 'T2', 0);
  if (B.st.town !== 'T2') { const row = T.cz_players.find((r) => r.uid === B.uid); row.town = 'T2'; row.slot = 0; }   // 假库按空位分镇：硬把他放到二镇去
  const B2 = B.st.town === 'T2' ? B : (B.b.destroy(), await enter('阿北', 'T2', 0, { uid: B.uid }));
  ok(A.st.town === 'T1' && B2.st.town === 'T2', '两个人，一个在一镇、一个在二镇', [A.st.town, B2.st.town]);
  const day = R.dayIndex(Date.now()), F = A.b.fares, wild = (town) => T.cz_wild.filter((r) => r.town === town).map((r) => r.node);
  ok(F.open === null && (await F.check()) === true && F.has('T1') && !F.has('T2'), '问一声：开着，还没有二镇的票');
  const c0 = A.st.coins; let r = await F.buy('T2');
  ok(r.ok && F.has('T2') && A.st.coins === c0 - FARE && T.cz_tickets.length === 1 && T.cz_tickets[0].uid === A.uid && T.cz_tickets[0].town === 'T2' && T.cz_tickets[0].day === day, '买票：库里记一张，铜板扣一次', r);
  r = await F.buy('T2'); ok(r.ok && A.st.coins === c0 - FARE && T.cz_tickets.length === 1, '再按一次不多收');
  r = await B2.b.act({ type: 'gather', node: 'w2:hardwood:0' }); ok(r.ok && wild('T2').join() === 'w2:hardwood:0', '本镇的人先砍了一棵');
  r = await A.b.act({ type: 'gather', node: 'w2:hardwood:0', town: 'T2' }); ok(code(r) === 'taken' && !A.st.inv.hardwood, '外镇来的抢不到同一棵', r);
  r = await A.b.act({ type: 'gather', node: 'w2:hardwood:1', town: 'T2' }); ok(r.ok && A.st.inv.hardwood >= 1 && wild('T2').includes('w2:hardwood:1') && !wild('T1').length, '另一棵砍到了，占的是二镇的');
  r = await B2.b.act({ type: 'gather', node: 'w2:hardwood:1' }); ok(code(r) === 'taken', '本镇的人反过来也抢不到这棵了');
  ok((await A.b.wild.taken(2, 'T2')).sort().join() === 'w2:hardwood:0,w2:hardwood:1' && (await A.b.wild.taken(2)).length === 0, '看得到两边各被采走了哪些');
  r = await A.b.act({ type: 'gather', node: 'w2:hardwood:1' }); ok(r.ok && wild('T1').join() === 'w2:hardwood:1', '回自己镇，同一个编号照采');
  /* 存档里自己写一张票：库里没有就占不了 */
  { const C1 = await enter('小改', 'T1', 1, { top: { pass: { day, towns: { T2: { nodes: {}, mobs: {} } } } } }), k = T.cz_wild.length; r = await C1.b.act({ type: 'gather', node: 'w2:hardwood:2', town: 'T2' }); ok(code(r) === 'no_ticket' && T.cz_wild.length === k && !C1.st.inv.hardwood, '在存档里给自己写票：库里不认，采不到', r); }
  /* 回信丢了 */
  { const E = await enter('掉线', 'T1', 2), e0 = E.st.coins; let once = true; S.onCall = (i) => { if (once && (i.fn === 'cz_ticket' || i.table === 'cz_ticket' || i.name === 'cz_ticket')) { once = false; return 'lost'; } };
    r = await E.b.fares.buy('T2'); const lost = !once; S.onCall = null; for (let i = 0; i < 3 && !E.b.fares.has('T2'); i++) { r = await E.b.fares.buy('T2'); if (!r.ok) await new Promise((q) => setTimeout(q, 50)); }
    ok(lost && E.b.fares.has('T2') && E.st.coins === e0 - FARE && T.cz_tickets.filter((x) => x.uid === E.uid).length === 1, '回信丢了：再来一次，票有了，钱只扣一次', { lost, r, d: e0 - E.st.coins }); }
  { const P = await enter('没钱', 'T1', 3, { top: { coins: 10 } }), k = T.cz_tickets.length; r = await P.b.fares.buy('T2'); ok(code(r) === 'no_coins' && T.cz_tickets.length === k, '钱不够：连库都不碰'); }
  /* 库里还没跑那份脚本 */
  { S.noTickets = true; const O = await enter('没开', 'T1', 4), o0 = O.st.coins;
    ok((await O.b.fares.check()) === false && code(r = await O.b.fares.buy('T2')) === 'not_open' && r.error.msg === '还没开放' && O.st.coins === o0, '脚本没跑：说一句“还没开放”，不扣钱', r);
    ok((await O.b.act({ type: 'gather', node: 'w2:hardwood:5' })).ok && (await O.b.act({ type: 'station_sell', item: 'hardwood', n: 1 })).ok, '脚本没跑：自己镇的野外、别的都照旧'); S.noTickets = false; }
  { S.offline = true; const k = await A.b.fares.buy('T3'); S.offline = false; ok(!k.ok && k.error && k.error.msg, '断网：买不成，说人话', k); }
  { const solo = await net.createBackend({ mode: 'local', storage: store({ 'town.save.v1': J(save({ coins: 9999 })) }), auth: null, tickMs: 0 }); const q = await solo.fares.buy('T2'); ok(!q.ok && solo.state.coins === 9999, '没联网的：不卖票，不出错'); solo.destroy(); }
  for (const p of rest) try { p.b.destroy(); } catch (e) { /* 已经关了 */ } }

/* ================================================================== 4 */
console.log('世界：摆进去的东西');
{ const maps = await mod('world/maps.js').catch(() => null), atlas = await mod('world/atlas.js');
  const j = JSON.parse(fs.readFileSync(path.join(G, 'assets', 'lux.json'), 'utf8')), px = (x) => x * 16;
  ok(['lux_shop', 'lux_carpet', 'lux_rope', 'toll_booth', 'toll_booth_off', 'toll_shut', 'toll_open', 'toll_post'].every((k) => j.frames[k] && j.frames[k + '_w']), '每样都有平时和有雪的两张');
  const m = maps.buildPlaza(2), shop = m.props.find((p) => p.frame === 'lux_shop'), spot = m.spots.filter((s) => s.kind === 'lux');
  ok(shop && spot.length === 1 && m.props.filter((p) => /^lux_/.test(p.frame)).length === 4, '广场上一家店、一块地毯、两道绳子、一个能按的地方');
  const near = [...m.stalls.map((s) => [s.x, s.y]), ...m.spots.filter((s) => s.kind !== 'lux').map((s) => [s.x, s.y]), ...m.props.filter((p) => !p.deco && !p.flat && !/^lux_/.test(p.frame)).map((p) => [p.x, p.y])];
  ok(near.every(([x, y]) => Math.abs(x - shop.x) > 36 || Math.abs(y - shop.y) > 24), '没压着摊位、交易行、灯和树');
  const walk = (x, y) => m.at(x, y); ok([[13, 12], [11, 11], [15, 11]].every(([x, y]) => walk(x, y) === walk(20, 20) || walk(x, y) === walk(18, 12)), '店门前是广场的石板地');
  const town = maps.buildTown(), wild = atlas.doors(atlas.keyOf('town', 'T2'), 3).find((d) => d.to === 'wild:T2');
  ok(wild && wild.side === 'e' && wild.lo <= 15 && wild.hi >= 15, '镇东门还在原来的地方，亭子和杆子就在它前头', wild);
  const booth = [px(66.4), px(13.9)]; ok([...town.plots.map((p) => [p.gate.x, p.gate.y]), ...town.spots.map((s) => [s.x, s.y])].every(([x, y]) => Math.hypot(x - booth[0], y - booth[1]) > 24), '亭子没压着谁家的门、谁家的地'); }

console.log('\n' + pass + ' 项通过，' + fail + ' 项没过');
process.exitCode = fail ? 1 : 0;
setTimeout(() => process.exit(process.exitCode), 500).unref();
