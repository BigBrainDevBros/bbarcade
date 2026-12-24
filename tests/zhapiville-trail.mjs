#!/usr/bin/env node
/* 《扎啤小镇》地上那条指路的光带（world/trail.js 的 makeRoute）。
   用法：node tests/zhapiville-trail.mjs <放了《扎啤小镇》的网站文件夹>
   查的事：五张图里随便挑起点和去处，线都接得上、不断开、不穿墙不下水、拐弯是圆的；能走大路就走大路；算得够快。 */
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const G = path.join(path.resolve(process.argv[2] || ''), 'zhapiville'), read = (p) => fs.readFileSync(path.join(G, p), 'utf8'), url = (p) => pathToFileURL(path.join(G, p)).href;
let pass = 0, fail = 0;
const ok = (c, what) => { if (c) { pass++; console.log('  ✓ ' + what); } else { fail++; console.log('  ✗ ' + what); } };

/* 真的 Scene、真的 makeRoute，只把画图的部分换成空的 */
const stub = 'const THREE = { Group: class { add() {} } }, TILE = 16, Z = {}, zOf = () => 0; class Layer { begin() {} add() {} end() {} } const QuadBatch = Layer;';
const load = (p) => import('data:text/javascript;base64,' + Buffer.from(read(p).replace(/import \{[^}]*\} from '\.\.\/engine\/gfx\.js[^']*';/, stub).replace(/from '\.\/maps\.js[^']*'/, `from '${url('src/world/maps.js')}'`)).toString('base64'));
const { Scene } = await load('src/world/scene.js'), { makeRoute } = await load('src/world/trail.js'), maps = await import(url('src/world/maps.js'));
Scene.prototype.buildTerrain = Scene.prototype.buildProps = () => {};
const frames = {}; for (const f of fs.readdirSync(path.join(G, 'assets')).filter((n) => n.endsWith('.json'))) Object.assign(frames, JSON.parse(read('assets/' + f)).frames);
const art = { has: (n) => n in frames, frame: (n) => frames[n], anim: () => null };
const make = (map) => new Scene({ scene: { add() {} } }, art, map);
const names = { 镇上: 'buildTown', 野外: 'buildWild', 二级野外: 'buildWild2', 三级野外: 'buildWild3', 广场: 'buildPlaza' };

let seed = 7; const rnd = () => ((seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff);
let sum = 0, calls = 0, worst = 0;
for (const [name, fn] of Object.entries(names)) {
  if (!maps[fn]) { ok(false, name + '：找不到 ' + fn); continue; }
  const s = make(maps[fn]()), free = (x, y) => !s.blocked(x - 4, y - 4, x + 4, y), pts = [];
  while (pts.length < 60) { const x = Math.floor(rnd() * s.map.w), y = Math.floor(rnd() * s.map.h); if (s.walkable(x, y) && free(x * 16 + 8, y * 16 + 11)) pts.push({ x: x * 16 + 8, y: y * 16 + 11 }); }
  for (const q of s.map.spots || []) pts.push({ x: q.x, y: q.y + 2 });
  let n = 0, hit = 0, gap = 0, sharp = 0, miss = 0, off = 0;
  for (let i = 0; i < 140; i++) {
    const a = pts[Math.floor(rnd() * 60)], b = pts[Math.floor(rnd() * pts.length)]; if (Math.hypot(a.x - b.x, a.y - b.y) < 30) continue;
    const t = performance.now(), r = makeRoute(s, a, b), d = performance.now() - t; sum += d; calls++; worst = Math.max(worst, d);
    if (!r) { if (s.findPath(a.x, a.y, b.x, b.y)) miss++; continue; } n++;
    if (Math.hypot(r.x[0] - a.x, r.y[0] - a.y) > 1.5) off++;
    for (let k = 1; k < r.n; k++) if (Math.hypot(r.x[k] - r.x[k - 1], r.y[k] - r.y[k - 1]) > 1.6) gap++;
    /* 寻路按格子算，细柱子旁边本来就会蹭几个像素（人贴着滑过去）；连着蹭一格以上才算穿墙 */
    let run = 0, long = 0; for (let k = 12; k < r.n - 12; k++) { run = free(r.x[k], r.y[k]) ? 0 : run + 1; long = Math.max(long, run); } if (long > 14) hit++;
    for (let k = 20; k < r.n - 20; k += 4) { const u = Math.atan2(r.y[k] - r.y[k - 6], r.x[k] - r.x[k - 6]), v = Math.atan2(r.y[k + 6] - r.y[k], r.x[k + 6] - r.x[k]); let w = Math.abs(u - v); if (w > Math.PI) w = 2 * Math.PI - w; if (w > 1.9) sharp++; }
  }
  ok(n > 60 && !miss && !off && !gap, `${name}：${n} 条线都从脚下连到底，中间不断开` + (miss || off || gap ? `（找不到 ${miss} 起点歪 ${off} 断开 ${gap}）` : ''));
  ok(!hit && !sharp, `${name}：线不穿墙、不下水，拐弯是圆的（碰到东西的 ${hit} 条，急拐 ${sharp} 处）`);
}
{ /* 从家门口去收购站：大部分走在路上 */
  const s = make(maps.buildTown()), g = s.map.plots[0].gate, t = s.map.spots.find((q) => q.kind === 'station'), r = makeRoute(s, { x: g.x, y: g.y + 12 }, { x: t.x, y: t.y + 2 });
  let road = 0; for (let k = 0; k < r.n; k++) { const v = s.map.terrain[Math.floor((r.y[k] - 3) / 16) * s.map.w + Math.floor(r.x[k] / 16)]; if (v === maps.T.dirt || v === maps.T.paving) road++; }
  ok(road / r.n > 0.6, `从第一户家门口去收购站：${Math.round(road / r.n * 100)}% 走在路上`);
}
{ /* 开场那几步要走的路，每一户都接得上：门口 → 收购站 → 自己的窝；去河边、去敲钟也是 */
  const s = make(maps.buildTown()), at = (k, slot) => s.map.spots.find((q) => q.kind === k && (slot === undefined || q.slot === slot)), bad = [];
  s.map.plots.forEach((p, i) => { const g = { x: p.gate.x, y: p.gate.y + 12 }, n = at('nest', i), st = at('station'), bell = at('bell');
    for (const [name, a, b] of [['去收购站', g, st], ['回窝', st, n], ['去敲钟', g, bell]]) if (!b || !makeRoute(s, { x: a.x, y: a.y + (a === g ? 0 : 2) }, { x: b.x, y: b.y + 2 })) bad.push(i + name); });
  ok(!bad.length, `${s.map.plots.length} 户：去收购站、回自己的窝、去敲钟，光带都铺得过去 ` + bad.slice(0, 4));
}
ok(sum / calls < 12, `算一条线平均 ${(sum / calls).toFixed(1)} 毫秒，最慢 ${worst.toFixed(0)} 毫秒`);
console.log(`\n${pass} 项通过，${fail} 项没过`); process.exit(fail ? 1 : 0);
