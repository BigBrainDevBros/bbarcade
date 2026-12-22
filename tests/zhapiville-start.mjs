#!/usr/bin/env node
/* 《扎啤小镇》每次打开都从自己家地门口开始（world/index.js、cloud-save.js）。
   用法：node tests/zhapiville-start.mjs <放了《扎啤小镇》的网站文件夹>
   查的事：每一户的地门口都站得下、走得开，也不在出口上；游戏不再记也不再读上次的位置；以前留下的位置打开时清掉，存档不受影响。 */
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { pathToFileURL } from 'node:url';

const G = path.join(path.resolve(process.argv[2] || ''), 'zhapiville'), read = (p) => fs.readFileSync(path.join(G, p), 'utf8'), maps = pathToFileURL(path.join(G, 'src/world/maps.js')).href;
let pass = 0, fail = 0;
const ok = (c, what) => { if (c) { pass++; console.log('  ✓ ' + what); } else { fail++; console.log('  ✗ ' + what); } };

/* 真的 Scene，只把画图的部分换成空的：碰撞和游戏里是同一份 */
const stub = 'const THREE = { Group: class { add() {} } }, TILE = 16, Z = {}, zOf = () => 0; class Layer { begin() {} add() {} end() {} } const QuadBatch = Layer;';
const src = read('src/world/scene.js').replace(/import \{[^}]*\} from '\.\.\/engine\/gfx\.js[^']*';/, stub).replace(/from '\.\/maps\.js[^']*'/, `from '${maps}'`);
const { Scene } = await import('data:text/javascript;base64,' + Buffer.from(src).toString('base64'));
Scene.prototype.buildTerrain = Scene.prototype.buildProps = () => {};
const frames = {}; for (const f of fs.readdirSync(path.join(G, 'assets')).filter((n) => n.endsWith('.json'))) Object.assign(frames, JSON.parse(read('assets/' + f)).frames);
const town = new Scene({ scene: { add() {} } }, { has: (n) => n in frames, frame: (n) => frames[n], anim: () => null }, (await import(maps)).buildTown());
const free = (x, y) => !town.blocked(x - 4, y - 4, x + 4, y), plots = town.map.plots;
const bad = plots.filter((p) => { const x = p.gate.x, y = p.gate.y + 12; return !free(x, y) || !(free(x, y + 6) || (free(x - 6, y) && free(x + 6, y))) || town.map.exits.some((e) => x >= e.x0 && x <= e.x1 && y >= e.y0 && y <= e.y1); });
ok(town.rects.length > 100 && plots.length > 1 && !bad.length, `${plots.length} 户的地门口都站得下、走得开，不在出口上`);
ok(fs.readdirSync(path.join(G, 'src'), { recursive: true }).filter((f) => f.endsWith('.js')).every((f) => !read('src/' + f).includes('town.pos')), '游戏里没有记位置、读位置的地方了');

const save = { 'town.save.v1': '{"coins":7,"inv":{"wood":3}}' }, dev = new Map([['town.pos.v1', '{"uid":"a","scene":"wild","x":300,"y":300}'], ['cz.owner', 'a']]);
const ls = { getItem: (k) => (dev.has(k) ? dev.get(k) : null), setItem: (k, v) => { dev.set(k, String(v)); }, removeItem: (k) => { dev.delete(k); } };
const q = { select: () => q, eq: () => q, maybeSingle: () => q, then: (a, b) => Promise.resolve({ data: { save, saved_at: 5, device: 'x' }, error: null }).then(a, b) };
const root = { BB: { auth: { status: 'in', user: { id: 'a' }, client: { from: () => q, auth: { getSession: async () => ({ data: {} }) } } }, BACKEND: {} }, localStorage: ls, setTimeout, clearTimeout };
root.window = root; vm.runInNewContext(read('cloud-save.js'), root);
const r = await root.CZ.open();
ok(r.ok && !dev.has('town.pos.v1') && !dev.has('cz.owner'), '以前留下的位置，打开时清掉');
ok(root.CZ.storage.getItem('town.save.v1') === save['town.save.v1'] && !root.CZ.dirty, '存档照旧，一样没动');

console.log(`\n${pass} 项通过，${fail} 项没过`); process.exit(fail ? 1 : 0);
