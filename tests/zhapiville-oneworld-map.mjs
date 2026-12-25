#!/usr/bin/env node
/* 《扎啤小镇》大地图的接缝：老地图有没有被动过、门口走不走得通、哪儿都走得到、林子稳不稳快不快。
   用法：node tests/zhapiville-oneworld-map.mjs [放了 zhapiville 的文件夹，默认 games]
   老地图拿 git 里的 7b065f7 比（没有 git 就跳过那几条）。 */
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..'), G = path.join(path.resolve(process.argv[2] || path.join(ROOT, 'games')), 'zhapiville');
const read = (p) => fs.readFileSync(path.join(G, p), 'utf8'), url = (p) => pathToFileURL(path.join(G, p)).href;
let pass = 0, fail = 0;
const ok = (c, what) => { if (c) { pass++; console.log('  ✓ ' + what); } else { fail++; console.log('  ✗ ' + what); } };
const solid = (g) => { g.buildCollision(); return g; };
const data = (src) => import('data:text/javascript;base64,' + Buffer.from(src).toString('base64'));

/* 走路的规矩和游戏里是同一份（ground.js） */
const cut = /import \{[^}]*\} from '\.\.\/engine\/gfx\.js[^']*';/;
const maps = await import(url('src/world/maps.js')), atlas = await import(url('src/world/atlas.js')), { createOutskirts } = await import(url('src/world/outskirts.js'));
const { Ground } = await import(url('src/world/ground.js'));
const frames = {}; for (const f of fs.readdirSync(path.join(G, 'assets')).filter((n) => n.endsWith('.json'))) Object.assign(frames, JSON.parse(read('assets/' + f)).frames);
const art = { has: (n) => n in frames, frame: (n) => frames[n], anim: () => null }, make = (map) => solid(new Ground(art, map));
const { T } = maps, KIND = { town: 'buildTown', wild: 'buildWild', wild2: 'buildWild2', wild3: 'buildWild3', plaza: 'buildPlaza', home: 'buildHome' };

/* 第四项往后的工地（data/village.js 的 SITES）是后来加的：老的三个不许动，新工地上原来的树和花可以清掉 */
const { SITES = [] } = await import(url('src/data/village.js')).catch(() => ({}));
const onSite = (kind, x, y) => kind === 'town' && SITES.some((s) => x > s.x - 1.2 && x < s.x + s.w + 1.2 && y > s.y && y < s.y + s.h + 3);

console.log('老地图一格不挪');
let old = null;
try { old = await data(execFileSync('git', ['-C', ROOT, 'show', '7b065f7:games/zhapiville/src/world/maps.js'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).replace(cut, 'const TILE = 16;')); } catch (e) { console.log('  - 没有 git 里的老地图，跳过'); }
if (old) for (const [kind, fn] of Object.entries(KIND)) {
  if (kind === 'home') continue;      /* 屋里 12-25 整个做大了，老家具还在不在原处由 zhapiville-homes.mjs 看着 */
  const a = old[fn](), b = maps[fn](), J = JSON.stringify, D = atlas.exists(atlas.keyOf(kind, 'T1'), 5) ? atlas.doors(atlas.keyOf(kind, 'T1'), 5) : [];
  /* 广场后来添的无人小店（Luffy 12-24 要的）不算：摆在哪儿由 zhapiville-eve-shop.mjs 看着 */
  b.props = b.props.filter((p) => !/^lux_/.test(p.frame)); b.spots = b.spots.filter((p) => p.kind !== 'lux');
  /* 12-25 每家院子围了一整圈（fenceYard）：栅栏本身由 zhapiville-bigtown-map.mjs 看着，这里不比；院子外头照旧一格不许多挡 */
  if (kind === 'town') { a.props = a.props.filter((p) => !p.fence); b.props = b.props.filter((p) => !p.fence); }
  const same = ['id', 'w', 'h', 'plots', 'spots', 'exits', 'mobs', 'stalls', 'spawn', 'tramAt', 'decals', 'indoor'].filter((k) => J(a[k]) !== J(b[k])).concat(Object.keys(a.projectSites || {}).filter((k) => J(a.projectSites[k]) !== J((b.projectSites || {})[k])));
  const nodes = J(a.nodes) === J(b.nodes) && Buffer.compare(Buffer.from(a.walkOver), Buffer.from(b.walkOver)) === 0;
  const fz = !a.fishZone || [...Array(a.h).keys()].every((y) => a.fishZone(y) === b.fishZone(y));
  /* 离哪个口子几格（口子往里伸 15 格的那条路也算口子） */
  const near = (x, y) => Math.min(99, ...D.map((d) => { const h = d.side === 'w' || d.side === 'e', along = h ? y : x, deep = d.side === 'w' ? x : d.side === 'e' ? a.w - x : d.side === 'n' ? y : a.h - y; return deep > 16 ? 99 : Math.max(d.lo - along, along - d.hi, 0); }));
  /* 物件：老的次序不变，只少了口子上的树、点缀和重复的牌坊；新的都加在最后 */
  /* 栏杆一排头尾的那一格收在柱子上（fence_h_l / fence_h_r），位置没动，只是短了一截：当同一样东西比；有没有多挡住人，下面 shut 照样查 */
  const key = (p) => { const rail = /^fence_h(_[lr])?$/.test(p.frame); return J([rail ? 'fence_h' : p.frame, p.x, p.y, p.kind, p.node, p.slot, p.fence, rail ? null : p.foot]); }, now = b.props.map(key), gone = []; let i = 0;
  for (const p of a.props) if (now[i] === key(p)) i++; else gone.push(p);
  const badGone = gone.filter((p) => p.node || p.slot != null || p.fence || !/^(tree_|bush$|rock_|deco_|fern$|log_|mushroom_big$|ruin_|gate_wild)/.test(p.frame) || (near(p.x / 16, p.y / 16) > 3.2 && !onSite(kind, p.x / 16, p.y / 16) && !(kind === 'plaza' && p.y > 35 * 16)));
  let ter = 0; for (let y = 0; y < a.h; y++) for (let x = 0; x < a.w; x++) { const u = a.at(x, y), v = b.at(x, y); if (u !== v && !((v === T.dirt || v === T.paving) && near(x + 0.5, y + 0.5) < 1) && !(v === T.forest && (u === T.grass || u === T.snow))) ter++; }
  /* 最边上那一圈补了灌木，不算；里头一格都不许多挡 */
  const sa = make(a), sb = make(b); let shut = 0; for (let y = 1; y < a.h - 1; y++) for (let x = 1; x < a.w - 1; x++) if (sa.walkable(x, y) && !sb.walkable(x, y) && near(x, y) > 6) shut++;
  ok(!same.length && nodes && fz, `${kind}：节点 ${a.nodes.length}、地 ${a.plots.length}、出生点、怪、出口都和从前一样 ${same}`);
  ok(!badGone.length && !ter && !shut, `${kind}：只动了口子边上（拿掉 ${gone.length} 样，新添 ${b.props.length - i} 样）` + (badGone.length || ter || shut ? ` 多拿了 ${badGone.slice(0, 4).map(key)}，地面多改 ${ter}，多挡 ${shut}` : ''));
}

console.log('门口和路');
const cache = new Map();
function world(towns) {
  const R = new Map(), get = (key) => { if (!R.has(key)) { const p = atlas.place(key), id = p.kind === 'road' ? `road:${p.n}:${p.n > towns}` : p.kind; if (!cache.has(id)) cache.set(id, make(p.kind === 'road' ? maps.buildRoad(p.n, towns) : maps[KIND[p.kind]]())); R.set(key, { p, s: cache.get(id) }); } return R.get(key); };
  const keys = ['plaza']; for (let i = 0; i < keys.length; i++) for (const d of atlas.doors(keys[i], towns)) if (!keys.includes(d.to)) keys.push(d.to);
  return { keys, get };
}
const edge = (p, d, k) => (d.side === 'n' ? [k, 0, k, -1] : d.side === 's' ? [k, p.h - 1, k, p.h] : d.side === 'w' ? [0, k, -1, k] : [p.w - 1, k, p.w, k]);
for (const towns of [1, 2, 5]) {
  const { keys, get } = world(towns), bad = [], leak = [];
  for (const key of keys) {
    const { p, s } = get(key), doors = atlas.doors(key, towns);
    for (const d of doors) for (let k = d.lo; k < d.hi; k++) {
      const [x, y, nx, ny] = edge(p, d, k), q = get(d.to), o = atlas.offset(key, d.to), X = nx + o.x / 16, Y = ny + o.y / 16;
      /* 人的脚是 8×4 像素的框 */
      if (!s.walkable(x, y) || !q.s.walkable(X, Y) || s.blocked(x * 16 + 4, y * 16 + 6, x * 16 + 12, y * 16 + 10)) bad.push(`${key}→${d.to} 第 ${k} 格`);
    }
    /* 两边都站得住、却不是门：看着能过、其实过不去 */
    for (const side of 'nswe') for (let k = 0; k < (side === 'n' || side === 's' ? p.w : p.h); k++) {
      const [x, y, nx, ny] = edge(p, { side }, k); if (!s.walkable(x, y) || doors.some((d) => d.side === side && k >= d.lo && k < d.hi)) continue;
      const q = atlas.regionAt(p.x + nx, p.y + ny, towns); if (q && get(q.key).s.walkable(p.x + nx - q.x, p.y + ny - q.y)) leak.push(`${key} ${side}${k}`);
    }
  }
  ok(!bad.length, `${towns} 个镇：${keys.length} 个地方，每道门两边每一格都走得过 ` + bad.slice(0, 6));
  ok(!leak.length, `${towns} 个镇：除了门，没有别的地方看着能过去 ` + (leak.length ? leak.length + '：' + leak.slice(0, 20) : ''));
  /* 从 1 号镇的出生点一格一格走出去，看能走到哪儿；没有一步走出地方以外 */
  const seen = new Set(), q = []; const at = (key, x, y) => key + '|' + x + '|' + y, start = get('town:T1').s.map.spawn; let out = 0;
  const push = (key, x, y) => { const k = at(key, x, y); if (!seen.has(k)) { seen.add(k); q.push([key, x, y]); } }; push('town:T1', Math.floor(start.x / 16), Math.floor(start.y / 16));
  while (q.length) {
    const [key, x, y] = q.pop(), { p, s } = get(key);
    for (const [dx, dy, side] of [[1, 0, 'e'], [-1, 0, 'w'], [0, 1, 's'], [0, -1, 'n']]) {
      const X = x + dx, Y = y + dy; if (X >= 0 && Y >= 0 && X < p.w && Y < p.h) { if (s.walkable(X, Y)) push(key, X, Y); continue; }
      const k = dx ? y : x, d = atlas.doors(key, towns).find((e) => e.side === side && k >= e.lo && k < e.hi); if (!d) continue;
      const o = atlas.offset(key, d.to), nx = X + o.x / 16, ny = Y + o.y / 16; if (atlas.regionAt(p.x + X, p.y + Y, towns)?.key !== d.to) out++; else if (get(d.to).s.walkable(nx, ny)) push(d.to, nx, ny);
    }
  }
  const lost = []; for (const key of keys) { const { s } = get(key), m = s.map; for (const g of [m.spawn, ...m.exits, ...m.spots, ...m.nodes]) { const gx = (g.x ?? (g.x0 + g.x1) / 2) / 16, gy = (g.y ?? (g.y0 + g.y1) / 2) / 16; let hit = false; for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) if (seen.has(at(key, Math.floor(gx) + dx, Math.floor(gy) + dy))) hit = true; if (!hit) lost.push(key + ' ' + (g.kind || g.id || '')); } }
  ok(!lost.length && !out, `${towns} 个镇：从 1 号镇走得到每个地方、每个能用的东西，走不到外头去 ` + lost.slice(0, 5));
}

console.log('路');
for (const [n, towns] of [[1, 1], [2, 1], [2, 2], [3, 1], [3, 5], [4, 5], [5, 5], [6, 5], [7, 5]]) {
  const m = maps.buildRoad(n, towns), s = make(m), again = JSON.stringify(maps.buildRoad(n, towns).props) === JSON.stringify(m.props), end = n & 1 ? 0 : m.h - 1, bad = [];
  if (m.w !== 68 || m.h !== atlas.roadLen(n) || m.id !== 'road' || m.exits.length || m.nodes.length || !m.spawn) bad.push('样子不对');
  if (!s.walkable(Math.floor(m.spawn.x / 16), Math.floor(m.spawn.y / 16))) bad.push('落脚点站不住');
  if (n > towns) { for (let x = 24; x < 52; x++) if (s.walkable(x, end) && s.findPath(m.spawn.x, m.spawn.y, x * 16 + 8, end * 16 + 11)) { bad.push('没修通的那头走得出去'); break; } if (!m.props.some((p) => p.kind === 'barricade')) bad.push('没拦路障'); }
  else if (m.at(40, end) !== T.dirt || m.at(41, end) !== T.dirt) bad.push('路没接到边上');
  if (![0, m.h - 1].every((y) => { const t = y ? m.at(40, y) === T.dirt : m.at(41, y) === T.dirt; return n > towns && y === end ? true : t; })) bad.push('路面没对齐');
  /* 有地方能钓鱼：码头尽头挨着水 */
  if (!m.decals.some((d) => d.frame === 'dock_h_end' && s.walkable(d.tx, d.ty) && s.isWater(d.tx + 1, d.ty) && s.findPath(m.spawn.x, m.spawn.y, d.tx * 16 + 8, d.ty * 16 + 11))) bad.push('走不到码头');
  if (m.props.some((p) => (p.label || []).some((t) => /城/.test(t)))) bad.push('写了“城”');
  ok(again && !bad.length, `road:${n}（${towns} 个镇）：${n > towns ? '拦着' : '通着'}，${m.props.length} 样东西 ` + bad);
}
ok(new Set([3, 4, 5, 6].map((n) => JSON.stringify([...maps.buildRoad(n, 9).terrain]))).size === 4, '每段路长得不一样');

console.log('林子');
{
  const towns = 2, { get } = world(towns), rt = (x, y) => { const p = atlas.regionAt(x, y, towns); return p ? get(p.key).s.map.at(x - p.x, y - p.y) : -1; }, make1 = () => createOutskirts({ towns: () => towns, regionTerrain: rt });
  const w = make1(), v = make1(), box = [-24, -110, 210, 110], S = (l) => l.map((p) => JSON.stringify(p)).sort().join('\n');
  const whole = w.props(...box), parts = [], dec = [];
  for (let y = 96; y > -120; y -= 13) for (let x = 200; x > -40; x -= 17) { const r = [Math.max(box[0], x), Math.max(box[1], y), Math.min(box[2], x + 17), Math.min(box[3], y + 13)]; if (r[0] < r[2] && r[1] < r[3]) { parts.push(...v.props(...r)); dec.push(...v.decals(...r)); } }
  const covered = whole.filter((p) => { const x = Math.floor(p.x / 16), y = Math.floor(p.y / 16); return y >= -120 && y < 109 && x >= -21 && x < 210; }), pc = parts.filter((p) => { const x = Math.floor(p.x / 16), y = Math.floor(p.y / 16); return y < 109 && x >= -21; });
  ok(S(covered) === S(pc) && dec.length > 0, `换个次序、换个大小来要，结果一样（${covered.length} 样）`);
  const inR = whole.filter((p) => atlas.regionAt(Math.floor(p.x / 16), Math.floor(p.y / 16), towns)), wet = whole.filter((p) => w.terrainAt(Math.floor(p.x / 16), Math.floor(p.y / 16)) === T.water);
  ok(!inR.length && !wet.length, '不长到地方里头，也不长在水里');
  /* 树冠（往上三格）不遮门口 */
  const cover = []; for (const key of world(towns).keys) { const p = atlas.place(key); for (const d of atlas.doors(key, towns)) for (let k = d.lo; k < d.hi; k++) { const [x, y] = edge(p, d, k), X = (p.x + x) * 16 + 8, Y = (p.y + y) * 16 + 8; for (const q of whole) if (/^tree_/.test(q.frame) && Math.abs(q.x - X) < 20 && q.y > Y && q.y - 48 < Y) cover.push(key + d.side); } }
  ok(!cover.length, '外头的树不遮门口 ' + [...new Set(cover)]);
  const house = whole.filter((q) => /^tree_/.test(q.frame) && ['town:T1', 'town:T2', 'plaza'].some((k) => { const p = atlas.place(k), x = q.x / 16 - p.x, y = q.y / 16 - p.y - p.h; return x > 0 && x < p.w && y >= 0 && y < 1; }));
  ok(!house.length, '南边紧挨着镇和广场的一格里不长高树');
  /* 河一路连着：中间每一行都有水，上下两行的水挨着 */
  const waterAt = (y) => { const l = []; for (let x = 48; x < 74; x++) { const t = rt(x, y); if ((t < 0 ? w.terrainAt(x, y) : t) === T.water) l.push(x); } return l; }; let broken = 0, prev = null;
  for (let y = -108; y < 108; y++) { const l = waterAt(y); if (l.length < 3 || (prev && l.filter((x) => prev.includes(x)).length < 3)) broken++; prev = l; }
  ok(!broken, '大河从北到南不断开 ' + (broken || ''));
  /* 走着走着要一块新的：地形 + 物件 + 贴花 */
  const u = make1(); u.props(-200, -200, -100, -100); let n = 0; const t0 = performance.now();
  for (let by = -8; by < 8; by++) for (let bx = -3; bx < 13; bx++) { const X = bx * 16, Y = by * 16; for (let y = Y; y < Y + 16; y++) for (let x = X; x < X + 16; x++) u.terrainAt(x, y); u.props(X, Y, X + 16, Y + 16); u.decals(X, Y, X + 16, Y + 16); n++; }
  const ms = (performance.now() - t0) / n; ok(ms < 1.4, `一块 16×16 平均 ${ms.toFixed(2)} 毫秒`);
}
console.log(`\n${pass} 项通过，${fail} 项没过`); process.exit(fail ? 1 : 0);
