#!/usr/bin/env node
/* 《扎啤小镇》大镇的地图：中心镇 + 往西的街，三种排法都查一遍。
   用法：node tests/zhapiville-bigtown-map.mjs [放了 zhapiville 的文件夹，默认 games]
   查的事：每家的院门、家门都走得到；院子只有院门一个口；关上的院门拦外人、不拦主人、不关住里头的人；
   新摆的墙、花箱、树没压着谁家的地、工地和路；要按的地方都到得了跟前；星星落得下。不开网页，纯算。 */
import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..'), G = path.join(path.resolve(process.argv[2] || path.join(ROOT, 'games')), 'zhapiville'), url = (p) => pathToFileURL(path.join(G, p)).href;
let pass = 0, fail = 0; const ok = (c, what, why = '') => { if (c) { pass++; console.log('  ✓ ' + what); } else { fail++; console.log('  ✗ ' + what + (why ? '：' + why : '')); } };
const { Region, buildMap } = await import(url('src/world/outdoor.js')), atlas = await import(url('src/world/atlas.js')), homes = await import(url('src/data/homes.js')), { cleanPlan, SPOTS, DECOR } = await import(url('src/data/townplan.js')), { applyYard } = await import(url('src/world/yard.js')), { T } = await import(url('src/world/maps.js')), { SITES } = await import(url('src/world/looks.js')), { starSpots } = await import(url('src/world/party.js'));
const frames = {}; for (const d of ['assets', 'assets/looks']) for (const f of fs.readdirSync(path.join(G, d)).filter((n) => n.endsWith('.json'))) Object.assign(frames, JSON.parse(fs.readFileSync(path.join(G, d, f), 'utf8')).frames || {});
const art = { has: (n) => n in frames, frame: (n) => frames[n], anim: () => null }, TILE = 16, TOWNS = 2;

function world(plan, streets) {
  atlas.setPlan(cleanPlan(plan)); atlas.setStreets(streets);
  const w = { art, gfx: { scene: { add() {} } }, count: TOWNS, loaded: new Map(), toll: false, gear: () => true, who: null, me: (r) => (w.who ? { x: w.who.x - r.p.x * TILE, y: w.who.y - r.p.y * TILE } : null), at(x, y) { for (const r of w.loaded.values()) if (r.own(x - r.p.x, y - r.p.y)) return r; return null; }, terrainAt: () => 0 };
  for (const key of ['town:T1', ...Array.from({ length: streets }, (_, i) => 'street:T1-' + (i + 1)), 'plaza', 'road:1']) { w.loaded.set(key, new Region(w, key, buildMap(key, TOWNS))); }
  w.cur = w.loaded.get('town:T1'); return w;
}
/* 从大地图的一格往外灌水：跨地方走门，走不走得了听游戏自己的 walkable / passable */
function flood(w, x, y, wall = null) {
  const seen = new Set(), q = [[x, y]], k = (a, b) => a + ',' + b; seen.add(k(x, y));
  while (q.length) { const [a, b] = q.pop(), r = w.at(a, b); for (const [i, j] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const c = a + i, d = b + j; if (seen.has(k(c, d)) || (wall && wall.has(k(c, d))) || !w.at(c, d) || !r.walkable(c - r.p.x, d - r.p.y) || !r.passable(a - r.p.x, b - r.p.y, c - r.p.x, d - r.p.y)) continue; seen.add(k(c, d)); q.push([c, d]); } }
  return { has: (a, b) => seen.has(k(a, b)), near: (a, b, r = 1) => { for (let j = -r; j <= r; j++) for (let i = -r; i <= r; i++) if (seen.has(k(a + i, b + j))) return true; return false; }, size: seen.size };
}
const PUBLIC = Object.fromEntries(SPOTS.map((s, i) => [s.id, DECOR[i % DECOR.length].id]));
const CASES = [['混排', { streets: { 1: { layout: 'mix' }, 2: { layout: 'mix' }, 3: { layout: 'mix' } }, public: PUBLIC }, 3], ['独门独院', { streets: { 1: { layout: 'one' }, 2: { layout: 'one' } } }, 2], ['两户连排', { streets: { 1: { layout: 'duo' }, 2: { layout: 'duo' } } }, 2], ['一条街都没有', {}, 0]];

for (const [name, plan, streets] of CASES) {
  console.log(name + '，' + streets + ' 条街');
  const w = world(plan, streets), rs = [...w.loaded.values()].filter((r) => r.map.plots.length), P = rs.flatMap((r) => r.map.plots.map((p) => ({ r, p, X: r.p.x + p.ox, Y: r.p.y + p.oy })));
  const want = Array.from({ length: streets + 1 }, (_, s) => homes.slotsOf(atlas.townPlan(), s)).flat();
  ok(JSON.stringify(P.map((q) => q.p.slot).sort((a, b) => a - b)) === JSON.stringify(want), `门牌一个不缺、一个不重：${want.length} 户`);
  const t1 = rs[0], sx = t1.p.x + Math.floor(t1.map.spawn.x / 16), sy = t1.p.y + Math.floor((t1.map.spawn.y - 3) / 16), all = flood(w, sx, sy);
  const cell = (r, s) => [r.p.x + Math.floor(s.x / 16), r.p.y + Math.floor((s.y - 1) / 16)], names = (l) => l.slice(0, 5).map((q) => q.p.slot).join();
  let bad = P.filter(({ r, p }) => !all.near(...cell(r, p.gate)) || !all.near(...cell(r, p.door), 0)); ok(!bad.length, '从镇口走得到每家的院门和家门', names(bad));
  bad = P.filter(({ p, X, Y }) => { for (let j = 0; j < p.farm.h; j++) for (let i = 0; i < p.farm.w; i++) if (!all.has(X + 1 + i, Y + 5 + j)) return true; return false; }); ok(!bad.length, '每家的地一格一格都踩得到', names(bad));
  const gates = new Set(P.flatMap(({ X, Y }) => [`${X + 4},${Y + 11}`, `${X + 5},${Y + 11}`])), outer = flood(w, sx, sy, gates); bad = P.filter(({ X, Y }) => outer.has(X + 4, Y + 7)); ok(!bad.length, '院子只有院门一个口：堵上门就进不去', names(bad));
  const spots = rs.flatMap((r) => r.map.spots.map((s) => ({ r, s }))), lost = spots.filter(({ r, s }) => !all.near(...cell(r, s), Math.ceil(s.r / 16))); ok(!lost.length, `${spots.length} 处能按的地方都到得了跟前`, lost.map((q) => q.s.kind + (q.s.slot ?? '')).slice(0, 5).join());
  if (streets && name === '混排') { const h = spots.filter((q) => q.s.kind === 'hall'); ok(h.length === 1 && h[0].r.key === rs[1].key && all.has(...cell(h[0].r, { x: h[0].s.x, y: h[0].s.y + 10 })), '镇公所就一座，在第一条街的公园里，门口站得住人'); }

  /* 新摆的东西（precinct.js）压没压着别的 */
  const mine = /^(wall_|prail_|planter_|pillar|tub|crates|banner_|bed_f|tree_r|arch_|deco_(fountain|statue|arbor|picnic|swing|lantern|windmill|chess|birdbath|topiary|flowers))/, hit = [];
  for (const r of rs) for (const p of r.map.props) if (mine.test(p.frame) && p.foot) {
    const x0 = (p.x + (p.foot[2] || 0) - p.foot[0] / 2) / 16, x1 = x0 + p.foot[0] / 16, y1 = p.y / 16, y0 = y1 - p.foot[1] / 16, on = (a, b, c, d) => x1 > a && x0 < c && y1 > b && y0 < d;
    if (r.map.plots.some((q) => on(q.ox, q.oy + 1.6, q.ox + 10, q.oy + 13))) hit.push(p.frame + '压着地');
    if (r.key === 'town:T1' && SITES.some(([a, b, c, d]) => on(a, b, a + c, b + d))) hit.push(`${p.frame}@${x0.toFixed(1)},${y1.toFixed(1)}压着工地`);
    if (r.map.at(Math.floor((x0 + x1) / 2), Math.floor(y1 - 0.01)) === T.water) hit.push(p.frame + '泡在水里'); if (r.map.at(Math.floor((x0 + x1) / 2), Math.floor(y1 - 0.01)) === T.dirt) hit.push(`${p.frame}@${x0.toFixed(1)},${y1.toFixed(1)}挡在路上`);
  }
  ok(!hit.length, '矮墙、花箱、树、牌坊没压着谁家的地、工地、水和路', hit.slice(0, 6).join('；'));

  /* 关院门 */
  const gate = ({ r, p }, shut, me) => applyYard(r, p.slot, { fence: 'stone', shut }, me), pick = [P[0], P[P.length - 1], P[P.length >> 1]]; for (const q of pick) gate(q, true, false);
  w.who = { x: sx * 16 + 8, y: sy * 16 + 11 }; const shut = flood(w, sx, sy); ok(pick.every(({ X, Y }) => !shut.has(X + 4, Y + 7)) && P.filter((q) => !pick.includes(q)).every(({ r, p }) => shut.near(...cell(r, p.door), 0)), '关了院门的三家进不去，别家照旧');
  ok(pick.every(({ X, Y }) => flood(w, X + 4, Y + 7).near(sx, sy)), '人在院子里、门关上了：照样走得出来');
  const step = ({ X, Y }, y0, dir) => { const x = (X + 5) * 16; let y = (Y + y0) * 16, r = w.at(X, Y); for (let i = 0; i < 80; i++) { w.who = { x, y }; const ny = y + dir, ly = ny - r.p.y * 16, lx = x - r.p.x * 16; if (r.blocked(lx - 4, ly - 4, lx + 4, ly)) break; y = ny; } return y / 16 - Y; };
  ok(pick.every((q) => step(q, 12.6, -1) > 11.7) && pick.every((q) => step(q, 9, 1) > 12.5), '一步一步走也一样：从外头顶着门走不动，从里头走得出来', pick.map((q) => step(q, 12.6, -1).toFixed(2) + '/' + step(q, 9, 1).toFixed(2)).join());
  for (const q of pick) gate(q, true, true); w.who = { x: sx * 16, y: sy * 16 }; ok(pick.every(({ r, p }) => flood(w, sx, sy).near(...cell(r, p.door), 0)) && pick.every((q) => step(q, 12.6, -1) < 9), '自己家的门关着，自己照样进');
  for (const q of pick) gate(q, false, false); ok(pick.every(({ r, p }) => flood(w, sx, sy).near(...cell(r, p.door), 0)), '再打开，谁都进得来');

  /* 看着像不像样 */
  const trees = rs.map((r) => r.map.props.filter((p) => /^tree_(oak|pine)/.test(p.frame) && !p.kind && (p.x < 53 * 16 || r !== t1)).length); ok(trees.every((n) => n <= 45), '不再是成片的树：每块剩 ' + trees.join('、') + ' 棵（从前边上就有一百多棵）');
  const miss = new Set(rs.flatMap((r) => r.map.props.filter((p) => mine.test(p.frame) && !frames[p.frame]).map((p) => p.frame))); ok(!miss.size, '用到的画图集里都有', [...miss].join());
  const st = starSpots(t1.map); ok(st.length > 60 && st.every((s) => !t1.hits(s.x - 1, s.y - 2, s.x + 1, s.y)), '敲钟落星星还有 ' + st.length + ' 个地方，没落在花箱上');
}
/* 住满 */
{ const plan = cleanPlan({}), full = homes.capacity(20, plan); ok(full === 10 + 20 * 12, '修满二十条街住得下 ' + full + ' 户'); }
console.log(`\n${pass} 项通过，${fail} 项没过`); process.exit(fail ? 1 : 0);
