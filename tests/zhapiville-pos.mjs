#!/usr/bin/env node
/* 《扎啤小镇》关掉再开，人站回原处（world/spot.js、cloud-save.js）。
   用法：node tests/zhapiville-pos.mjs <放了《扎啤小镇》的网站文件夹>
   查的事：四张地图上贴着每样东西的四边站住，存下再读都回到同一点；以前取过整、卡进树里的旧位置挪回旁边；
   别的账号的、读不懂的、地图外面的从家门口开始；退出再登录同一个账号位置还在，换账号才清掉。 */
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { pathToFileURL } from 'node:url';

const G = path.join(path.resolve(process.argv[2] || ''), 'zhapiville'), read = (p) => fs.readFileSync(path.join(G, p), 'utf8'), url = (p) => pathToFileURL(path.join(G, p)).href;
let pass = 0, fail = 0;
const ok = (c, what) => { if (c) { pass++; console.log('  ✓ ' + what); } else { fail++; console.log('  ✗ ' + what); } };
const { readSpot, nearestSpot, fits } = await import(url('src/world/spot.js'));
const maps = await import(url('src/world/maps.js'));

/* 真的 Scene，只把画图的部分换成空的：碰撞和游戏里是同一份 */
const stub = 'const THREE = { Group: class { add() {} } }, TILE = 16, Z = {}, zOf = () => 0; class Layer { begin() {} add() {} end() {} } const QuadBatch = Layer;';
let src = read('src/world/scene.js').replace(/import \{[^}]*\} from '\.\.\/engine\/gfx\.js[^']*';/, stub).replace(/from '\.\/maps\.js[^']*'/, `from '${url('src/world/maps.js')}'`);
const { Scene } = await import('data:text/javascript;base64,' + Buffer.from(src).toString('base64'));
Scene.prototype.buildTerrain = Scene.prototype.buildProps = () => {};
const frames = {}; for (const f of fs.readdirSync(path.join(G, 'assets')).filter((n) => n.endsWith('.json'))) { let j = null; try { j = JSON.parse(read('assets/' + f)); } catch (e) { continue; } if (j && j.frames) Object.assign(frames, j.frames); }
const art = { has: (n) => n in frames, frame: (n) => frames[n], anim: () => null };
const S = {}; for (const [id, b] of [['town', maps.buildTown], ['wild', maps.buildWild], ['wild2', maps.buildWild2], ['wild3', maps.buildWild3]]) S[id] = new Scene({ scene: { add() {} } }, art, b());
const known = (id) => id in S, back = (o, uid = 'u1') => readSpot(typeof o === 'string' ? o : JSON.stringify(o), uid, known, (id) => S[id]);

console.log('站回原处');
let stops = 0, moved = 0, home = 0, stuck = 0, far = 0;
for (const [id, s] of Object.entries(S)) for (let gy = 8; gy < s.pxH; gy += 13.7) for (let gx = 8; gx < s.pxW; gx += 13.7) {
  if (!fits(s, gx, gy)) continue;
  for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
    let x = gx, y = gy, k = 0; const st = 0.9 + ((gx * 31 + gy * 17) % 7) / 10;
    while (k < 14 && fits(s, x + dx * st, y + dy * st)) { x += dx * st; y += dy * st; k++; }
    stops++;
    const a = back({ uid: 'u1', scene: id, x, y, dir: 'left' }); if (!a || a.x !== x || a.y !== y || a.scene !== id || a.dir !== 'left') moved++;
    const rx = Math.round(x), ry = Math.round(y); if (fits(s, rx, ry)) continue;
    stuck++; const o = back({ uid: 'u1', scene: id, x: rx, y: ry }); if (!o) home++; else if (Math.hypot(o.x - rx, o.y - ry) > 12 || !fits(s, o.x, o.y)) far++;
  }
}
ok(S.town.rects.length > 100 && stops > 5000 && moved === 0, `四张地图上停 ${stops} 次，再打开都在原来那一点`);
ok(stuck > 50 && !home && !far, `以前取过整、算站进东西里的 ${stuck} 个旧位置：都挪到旁边一步之内，不回家`);
ok(back({ uid: 'u2', scene: 'town', x: 173, y: 317 }) === null, '别的账号留下的位置不用');
ok(['', null, '坏的', '{}', '5', '{"uid":"u1","scene":"plaza","x":1,"y":1}', '{"uid":"u1","scene":"town","x":null,"y":3}'].every((t) => back(t) === null) && back({ uid: 'u1', scene: 'town', x: 9e5, y: 9e5 }) === null, '读不懂的、地图外面的：从家门口开始');
ok(nearestSpot(S.town, 173, 317, () => false) !== null && back({ uid: 'u1', scene: 'town', x: 173, y: 317, dir: '?' }).dir === 'down', '本来就站得下的不动；朝向不认得就朝下');

console.log('退出、登录、换账号');
const dev = new Map(), ls = { getItem: (k) => (dev.has(k) ? dev.get(k) : null), setItem: (k, v) => { dev.set(k, String(v)); }, removeItem: (k) => { dev.delete(k); } };
async function page(uid) {
  const q = { select: () => q, eq: () => q, insert: () => q, update: () => q, maybeSingle: () => q, then: (a, b) => Promise.resolve({ data: null, error: null }).then(a, b) };
  const auth = { status: 'in', user: { id: uid }, client: { from: () => q, auth: { getSession: async () => ({ data: {} }) } } }, root = { BB: { auth, BACKEND: {} }, localStorage: ls, setTimeout, clearTimeout };
  root.window = root; vm.runInNewContext(read('cloud-save.js'), root); await root.CZ.open(); return root.CZ;
}
const spot = JSON.stringify({ uid: 'a', scene: 'wild', x: 300.4, y: 300.6, dir: 'up' });
let cz = await page('a'); ls.setItem('town.pos.v1', spot); await cz.flush(); cz.close();
cz = await page('a'); ok(ls.getItem('town.pos.v1') === spot, '退出后用同一个账号登录：位置还在'); cz.close();
cz = await page('b'); ok(ls.getItem('town.pos.v1') === null, '这台设备上换了账号：上一个人的位置清掉'); cz.close();

console.log(`\n${pass} 项通过，${fail} 项没过`); process.exit(fail ? 1 : 0);
