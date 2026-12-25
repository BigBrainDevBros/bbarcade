#!/usr/bin/env node
/* 《扎啤小镇》每个镇长得不一样（world/looks.js）。
   用法：node tests/zhapiville-eve-looks.mjs <放了《扎啤小镇》的网站文件夹> [node_modules]
   查的事：变装只碰空地——房子、地、采集点、工地、广场、门口逐格和底图一样；从每家门口哪儿都走得到；
   十种样子真的不一样、同一个镇谁看都一样；水能钓的就是走不进去的；图集齐、有雪、不大；图没到也画得出。
   不开网页，纯算。 */
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const G = path.join(path.resolve(process.argv[2] || ''), 'zhapiville'), read = (p) => fs.readFileSync(path.join(G, p), 'utf8'), url = (p) => pathToFileURL(path.join(G, p)).href;
let pass = 0, fail = 0;
const ok = (c, what, why = '') => { if (c) { pass++; console.log('  ✓ ' + what); } else { fail++; console.log('  ✗ ' + what + (why ? '：' + why : '')); } };

/* 真的规矩（ground.js 的碰撞和寻路格、party.js 的星星、maps.js 的底图），只把画图的部分换成空的 */
const stub = 'const THREE = { Group: class { add() {} } }, TILE = 16, Z = {}, zOf = () => 0; class Layer { begin() {} add() {} end() {} } const QuadBatch = Layer;';
const load = (p) => import('data:text/javascript;base64,' + Buffer.from(read(p).replace(/import \{[^}]*\} from '\.\.\/engine\/gfx\.js[^']*';/, stub).replace(/from '(\.\.?\/[^']+)'/g, (_, q) => `from '${pathToFileURL(path.join(G, path.dirname(p), q.replace(/\?.*/, ''))).href}'`)).toString('base64'));
const maps = await import(url('src/world/maps.js')), { Ground } = await import(url('src/world/ground.js')), L = await import(url('src/world/looks.js')), { LOOKS, lookNo } = await import(url('src/data/looks.js')), atlas = await import(url('src/world/atlas.js')), { starSpots } = await load('src/world/party.js');
const { T } = maps, W = 68, H = 54, N = 24;
const frames = {}; for (const f of fs.readdirSync(path.join(G, 'assets')).filter((n) => n.endsWith('.json'))) Object.assign(frames, JSON.parse(read('assets/' + f)).frames || {});
const art = { has: (n) => n in frames, frame: (n) => frames[n], anim: () => null };
const copy = (v, memo = new Map()) => { if (!v || typeof v !== 'object' || ArrayBuffer.isView(v)) return v; let o = memo.get(v); if (o) return o; o = Array.isArray(v) ? [] : {}; memo.set(v, o); for (const k in v) o[k] = copy(v[k], memo); return o; };
const ground = (m) => { const g = new Ground(art, m); g.buildCollision(); return g; };
const base = maps.buildTown(), bg = ground(base), before = JSON.stringify([[...base.terrain], [...base.walkOver], base.props]);
const town = (n) => L.dress(copy(base), atlas.place('town:T' + n), N), all = []; for (let n = 1; n <= N; n++) { const m = town(n); all.push({ n, m, g: ground(m) }); }
const each = (f) => { const bad = []; for (const t of all) { const e = f(t); if (e) bad.push(`T${t.n} ${e}`); } return bad; }, list = (b) => b.slice(0, 4).join('；');
const say = (what, f) => { const b = each(f); ok(!b.length, what, list(b)); };

/* ---------- 不能动的格子：这里自己另写一遍，不用 looks.js 里那份 ---------- */
const hold = new Uint8Array(W * H), box = (x, y, w, h) => { for (let j = Math.max(0, y); j < Math.min(H, y + h); j++) for (let i = Math.max(0, x); i < Math.min(W, x + w); i++) hold[j * W + i] = 1; };
for (const p of base.plots) box(p.ox, p.oy, 10, 13);                                                            /* 十户：房子、灶台、信箱、篱笆、地、牌子、窝 */
const SITES = [[33, 21, 5, 5], [26, 24, 4, 3], [54, 38, 7, 6], [8, 17, 5, 3], [42, 17, 5, 3], [47, 17, 5, 3], [54, 30, 2, 6], [17, 35, 9, 2], [62, 18, 5, 6]];   /* 九个工地 */
for (const s of SITES) box(...s);
box(18, 19, 20, 13); box(55, 15, 13, 2); box(53, 41, 3, 1); box(67, 14, 1, 4);                                     /* 广场、桥、码头、去野外的口 */
for (const s of base.spots) box(Math.floor((s.x - 8) / 16), Math.floor((s.y - 8) / 16), 2, 2);
const HELD = [...hold.keys()].filter((i) => hold[i]), xy = (i) => (i % W) + ',' + ((i / W) | 0);
const roads = [...base.terrain.keys()].filter((i) => (base.terrain[i] === T.dirt || base.terrain[i] === T.paving) && !hold[i]);

say(`不能动的 ${HELD.length} 格，${N} 个镇的地面都没变（石桥的土路铺成石板不算）`, ({ m }) => { const b = HELD.find((i) => m.terrain[i] !== base.terrain[i] && !(base.terrain[i] === T.dirt && m.terrain[i] === T.paving)); return b === undefined ? '' : xy(b); });
say('这些格子能不能走，和原来一格不差', ({ g }) => { const b = HELD.find((i) => g.nav[i] !== bg.nav[i]); return b === undefined ? '' : xy(b); });
say('这些格子里一个像素也没多出挡路的东西', ({ m }) => { const own = m.props.filter((p) => p.look && p.foot); const b = own.find((p) => { for (let y = Math.floor((p.y - p.foot[1]) / 16); y <= Math.floor((p.y - 0.01) / 16); y++) for (let x = Math.floor((p.x - p.foot[0] / 2) / 16); x <= Math.floor((p.x + p.foot[0] / 2 - 0.01) / 16); x++) if (hold[y * W + x]) return true; return false; }); return b ? b.frame + ' ' + b.x + ',' + b.y : ''; });
const useful = (m) => JSON.stringify(m.props.filter((p) => !p.look && (p.kind || p.fence || p.fx || !/^(tree_|bush$|rock_|reeds$|deco_)/.test(p.frame))));
say('房子、灶台、信箱、牌子、窝、钟、车站、灯、长椅、篱笆一样不少，位置不变', ({ m }) => (useful(m) === useful(base) ? '' : '不一样'));
const rest = (m) => JSON.stringify([m.plots, m.spots, m.exits, m.projectSites, m.spawn, m.nodes || 0]);
say('地、能按的地方、出口、工地的位置不变', ({ m }) => (rest(m) === rest(base) ? '' : '不一样'));
say('路还都能走（水从底下过的地方有桥）', ({ g }) => { const b = roads.find((i) => !bg.nav[i] && g.nav[i]); return b === undefined ? '' : xy(b); });
say('敲钟落星星的地方，和没刷新的老页面算的一样', ({ m }) => (JSON.stringify(starSpots(m)) === JSON.stringify(starSpots(base)) ? '' : '不一样'));
ok(starSpots(base).length > 60, '星星有 ' + starSpots(base).length + ' 个地方可落');

/* ---------- 走得到 ---------- */
const flood = (g, x, y) => { const seen = new Uint8Array(W * H), q = [[x, y]]; seen[y * W + x] = 1; while (q.length) { const [a, b] = q.pop(); for (const [i, j] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const c = a + i, d = b + j; if (c < 0 || d < 0 || c >= W || d >= H || seen[d * W + c] || !g.walkable(c, d) || !g.passable(a, b, c, d)) continue; seen[d * W + c] = 1; q.push([c, d]); } } return seen; };
const cellOf = (p) => [Math.floor(p.x / 16), Math.floor(p.y / 16)], from = cellOf(base.plots[0].gate), wasReach = flood(bg, ...from);
const targets = [];
for (const p of base.plots) targets.push([p.slot + 1 + ' 号门口', ...cellOf(p.gate)], [p.slot + 1 + ' 号家门', p.ox + 5, p.oy + 4]);
for (const s of base.spots) { const [x, y] = cellOf(s); targets.push([s.kind, x, y]); }
targets.push(['去野外的口', 67, 15], ['北边大路', 40, 0], ['南边大路', 40, 53], ['牌坊', 64, 16], ['码头', 55, 41]);
const near = (seen, x, y, r = 1) => { for (let j = y - r; j <= y + r; j++) for (let i = x - r; i <= x + r; i++) if (seen[j * W + i]) return true; return false; };
ok(targets.every(([, x, y]) => near(wasReach, x, y)), `底图上 ${targets.length} 个要去的地方都走得到`);
for (const t of all) t.seen = flood(t.g, ...from);
say('变装以后，家门、大路、野外口、车站、钟、公告牌、码头一样都走得到', ({ seen }) => { const b = targets.find(([, x, y]) => !near(seen, x, y)); return b ? b[0] : ''; });
const siteCells = SITES.map(([x, y, w, h]) => { const l = []; for (let j = y - 1; j <= y + h; j++) for (let i = x - 1; i <= x + w; i++) l.push(j * W + i); return l; });
say('九个工地都走得到跟前', ({ seen }) => { const b = siteCells.findIndex((l) => l.some((i) => wasReach[i]) && !l.some((i) => seen[i])); return b < 0 ? '' : '第 ' + (b + 1) + ' 个'; });
say('原来走得到的不能动的格子和路，现在都还走得到', ({ seen }) => { const b = HELD.concat(roads).find((i) => wasReach[i] && !seen[i]); return b === undefined ? '' : xy(b); });
/* 12-25 每家院子围了一整圈：两家中间、塘边那条窄草地从前能从人家后院钻进去，现在进不去了，所以比从前多放一点 */
say('水、树、院子围起来走不到的零碎空地，一个镇不超过 60 格', ({ g, seen }) => { let n = 0, at = 0; for (let i = 0; i < W * H; i++) if (!g.nav[i] && !seen[i] && wasReach[i]) { n++; at = i; } return n > 60 ? n + ' 格，比如 ' + xy(at) : ''; });

/* ---------- 水：看得见就钓得到、走不进去 ---------- */
say('每一格水要么架了桥能走，要么走不进去、能钓', ({ m, g }) => { for (let i = 0; i < W * H; i++) if (m.terrain[i] === T.water) { const x = i % W, y = (i / W) | 0; if (m.walkOver[i] ? g.isWater(x, y) : g.nav[i] !== 1 || !g.isWater(x, y)) return xy(i); } return ''; });
say('挨着没有水画的那条边（西边第一格外头）也不会露出一片钓不了的水', ({ n, m }) => { for (let y = 0; y < H; y++) if (L.westWater(n, 1, y, () => 1) && m.at(0, y) !== T.water) return '第 ' + y + ' 行'; return ''; });
say('钓鱼点还在水里', ({ m }) => { const b = m.props.find((p) => /^(fishing_spot|lilypad)$/.test(p.frame) && m.at(Math.floor(p.x / 16), Math.floor((p.y - 4) / 16)) !== T.water); return b ? b.frame : ''; });

/* ---------- 不一样 ---------- */
ok(LOOKS.length === 10 && new Set(LOOKS.map((l) => l.ground.grass)).size === 10, '十种样子，草地十种颜色');
const diff = (a, b) => { let n = 0; for (let i = 0; i < W * H; i++) if (a.terrain[i] !== b.terrain[i]) n++; const s = (m) => new Set(m.props.filter((p) => p.look).map((p) => p.frame.split('~')[0] + '@' + ((p.x / 16) | 0) + ',' + ((p.y / 16) | 0))), A = s(a), B = s(b); let c = 0; for (const k of A) if (!B.has(k)) c++; for (const k of B) if (!A.has(k)) c++; return n + c; };
let least = 1e9, who = ''; for (let i = 0; i < 10; i++) for (let j = 0; j < i; j++) { const d = diff(all[i].m, all[j].m); if (d < least) { least = d; who = `T${j + 1} 和 T${i + 1}`; } }
ok(least > 90, `任挑两个镇，结构至少差 ${least} 处（最像的是 ${who}）`);
const marks = all.slice(0, 10).map(({ m }) => new Set(m.props.filter((p) => p.look).map((p) => p.frame.split('~')[0])));
ok(marks.every((s, i) => [...s].some((f) => marks.every((q, j) => i === j || !q.has(f)))), '每个镇都有一样别的镇没有的东西', marks.map((s, i) => [...s].some((f) => marks.every((q, j) => i === j || !q.has(f))) ? '' : 'T' + (i + 1)).filter(Boolean).join(' '));
ok([1, 3, 6, 9].every((n) => { let c = 0; const m = all[n - 1].m; for (let i = 0; i < W * H; i++) if (m.terrain[i] === T.water && base.terrain[i] !== T.water) c++; return c > 60; }), '柳溪、石桥、白鹭、云水多出大片的水');
ok(all.slice(0, 10).every(({ n, m }) => { const again = town(n); return JSON.stringify([[...again.terrain], again.props]) === JSON.stringify([[...m.terrain], m.props]); }), '同一个镇算几遍都一样（谁来看都是同一个镇）');
ok(lookNo(11) === lookNo(1) && lookNo(20) === lookNo(10) && [1, 2, 5, 7].every((n) => diff(all[n - 1].m, all[n + 9].m) > 8), '第 11 个镇起样子轮回来，摆法另来一套');
ok(before === JSON.stringify([[...base.terrain], [...base.walkOver], base.props]), '底图没被改脏');
{ const w = maps.buildWild(), c = copy(w); L.dress(c, atlas.place('wild:T4'), N); const bare = (m) => { const { tag, ...o } = m; return JSON.stringify(o); }; ok(c.tag === '~' + lookNo(4) && bare(c) === bare(w), '野外只换皮：采集点的编号、位置一个不动'); }

/* ---------- 颜色 ---------- */
const mid = (n) => { const p = atlas.place('town:T' + n); return [p.x + 28, p.y + 20]; };
ok([1, 2, 5, 10].every((n) => { const f = L.flavour(...mid(n), N); return f[0] === n && f[1] === 1; }) && L.flavour(30, 19, N)[1] === 0, '镇里是自己的颜色，广场还是原来的颜色');
{ let jump = 0; const p = atlas.place('town:T4'); for (let y = p.y - 30; y < p.y + 84; y++) { const a = L.flavour(40, y, N), b = L.flavour(40, y + 1, N); if (a[0] === b[0] || !a[1] || !b[1]) jump = Math.max(jump, Math.abs(a[1] - b[1])); else jump = Math.max(jump, a[1] + b[1]); } ok(jump < 0.2, '两个镇之间颜色慢慢过渡，没有一刀切（最大一步 ' + jump.toFixed(2) + '）'); }
{ const o = [0, 0, 0]; L.toneInto(o, 0, [2, 1], T.snow); ok(o.every((v) => v === 1), '雪地的颜色不动'); }

/* ---------- 图 ---------- */
let size = 0, miss = [], caps = 0, bad = [];
for (let k = 0; k < 10; k++) {
  const j = JSON.parse(read(`assets/looks/${k}.json`)), png = fs.readFileSync(path.join(G, `assets/looks/${k}.png`)), w = png.readUInt32BE(16), h = png.readUInt32BE(20); size += png.length + Buffer.byteLength(JSON.stringify(j));
  for (const [n, f] of Object.entries(j.frames)) { if (!n.endsWith('~' + k)) bad.push(n); if (f.x < 0 || f.y < 0 || f.x + f.w > w || f.y + f.h > h) bad.push(n + ' 出界'); if (f.cap) caps++; }
  const has = (f) => f in j.frames || f in frames || (j.anims && f in j.anims) || f.replace('~', '_0~') in j.frames;
  for (const { n, m } of all) if (lookNo(n) === k) for (const p of m.props) if (p.look && !has(p.frame) && !(p.alt && 0)) miss.push(`T${n} ${p.frame}`);
  for (const f of ['tree_oak_a', 'tree_oak_b', 'tree_pine', 'lamp']) if (!(f + '~' + k in j.frames)) miss.push(f + '~' + k);
}
ok(!miss.length, '地图上用到的图都画了', [...new Set(miss)].slice(0, 6).join(' '));
ok(!bad.length, '图集里每一格都在图里头、名字带着自己镇的号', bad.slice(0, 5).join(' '));
ok(caps > 60, `冬天要盖雪的图标了 ${caps} 张`);
ok(size < 400 * 1024, `十套图一共 ${Math.round(size / 1024)} KB（一次只取附近镇的）`);
say('图没取到也画得出：每样新东西都有老图顶着', ({ m }) => { const b = m.props.find((p) => p.look && !p.fx && !(p.frame in frames) && !(p.alt && (p.alt in frames || p.alt === 'deco_pebble'))); return b ? b.frame : ''; });

/* ---------- 快慢 ---------- */
{ const t0 = performance.now(); for (let n = 1; n <= 40; n++) town(n); const t = (performance.now() - t0) / 40; ok(t < 60, `打扮一个镇平均 ${t.toFixed(1)} 毫秒`); }

console.log(`\n${pass} 项通过，${fail} 项没过`); process.exit(fail ? 1 : 0);
