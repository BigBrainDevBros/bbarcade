#!/usr/bin/env node
/* 《扎啤小镇》这一晚的八样改动放在一起以后，彼此不碍事。各样自己的测试在别的 zhapiville-eve-*.mjs 里。
   用法：node tests/zhapiville-eve-all.mjs <放了《扎啤小镇》的网站文件夹> [node_modules] [上一版的 games/zhapiville]
   查的事：二十四个镇里，售票亭、九个工地、自家停车的地方都没被新样子压着，都走得到；
   四份老存档在新版里把每样新东西都用一遍，一样没少；这样的存档，退回上一版（cfccd86）也打得开、接着玩得下去。 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { isDeepStrictEqual as same } from 'node:util';
import { execFileSync } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';

const SELF = path.dirname(fileURLToPath(import.meta.url)), G = path.join(path.resolve(process.argv[2] || ''), 'zhapiville'), OLD_REV = 'cfccd86';
const read = (p) => fs.readFileSync(path.join(G, p), 'utf8'), url = (p) => pathToFileURL(path.join(G, p)).href, copy = (v) => JSON.parse(JSON.stringify(v));
let pass = 0, fail = 0;
const ok = (c, what, why = '') => { if (c) { pass++; console.log('  ✓ ' + what); } else { fail++; console.log('  ✗ ' + what + (why ? '：' + why : '')); } };

console.log('二十四个镇');
{
  const stub = 'const THREE = { Group: class { add() {} } }, TILE = 16, Z = {}, zOf = () => 0; class Layer { begin() {} add() {} end() {} } const QuadBatch = Layer;';
  const load = (p) => import('data:text/javascript;base64,' + Buffer.from(read(p).replace(/import \{[^}]*\} from '\.\.\/engine\/gfx\.js[^']*';/, stub).replace(/from '(\.\.?\/[^']+)'/g, (_, q) => `from '${pathToFileURL(path.join(G, path.dirname(p), q.replace(/\?.*/, ''))).href}'`)).toString('base64'));
  const maps = await import(url('src/world/maps.js')), L = await import(url('src/world/looks.js')), atlas = await import(url('src/world/atlas.js')), { Ground } = await import(url('src/world/ground.js')).catch(() => load('src/world/ground.js'));
  const V = await import(url('src/data/village.js')), W = 68, H = 54, N = 24;
  const deep = (v, memo = new Map()) => { if (!v || typeof v !== 'object' || ArrayBuffer.isView(v)) return v; let o = memo.get(v); if (o) return o; o = Array.isArray(v) ? [] : {}; memo.set(v, o); for (const k in v) o[k] = deep(v[k], memo); return o; };
  const base = maps.buildTown();
  /* 一样东西占的长方形（像素） */
  const rects = [['售票亭', 65.4 * 16, 12.5 * 16, 67.4 * 16, 14.6 * 16]].concat(V.SITES.map((s) => ['工地 ' + s.key, s.x * 16, s.y * 16, (s.x + s.w) * 16, (s.y + s.h) * 16]));
  const bad = [], cut = [];
  for (let n = 1; n <= N; n++) {
    const m = L.dress(deep(base), atlas.place('town:T' + n), N), g = new Ground({ has: () => false, frame: () => null, anim: () => null }, m); g.buildCollision();
    for (const p of m.props) if (p.look && p.foot) for (const [name, x0, y0, x1, y1] of rects) if (p.x + p.foot[0] / 2 > x0 && p.x - p.foot[0] / 2 < x1 && p.y > y0 && p.y - p.foot[1] < y1) bad.push(`T${n} ${p.frame} 压着${name}`);
    const seen = new Uint8Array(W * H), q = [[Math.floor(m.plots[0].gate.x / 16), Math.floor(m.plots[0].gate.y / 16)]]; seen[q[0][1] * W + q[0][0]] = 1;
    while (q.length) { const [a, b] = q.pop(); for (const [i, j] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const c = a + i, d = b + j, k = d * W + c; if (c < 0 || d < 0 || c >= W || d >= H || seen[k] || g.nav[k]) continue; seen[k] = 1; q.push([c, d]); } }
    const near = (x, y) => { x = Math.floor(x); y = Math.floor(y); for (let j = y - 1; j <= y + 1; j++) for (let i = x - 1; i <= x + 1; i++) if (seen[j * W + i]) return true; return false; };
    const go = [['售票亭', 66.4, 14.8]].concat(Object.entries(V.SITE_AT).map(([k, [x, y]]) => [k, x, y])).concat(m.plots.map((p) => [p.slot + 1 + ' 号停车的地方', p.ox + 1.5, p.oy + 5.5]));
    for (const [name, x, y] of go) if (!near(x, y)) cut.push(`T${n} ${name}`);
  }
  ok(!bad.length, '新样子没有一样压着售票亭、工地', bad.slice(0, 5).join('；')); ok(!cut.length, '售票亭、工地、停车的地方都走得到', cut.slice(0, 5).join('；'));
}

console.log('老存档把新东西都用一遍');
const R = await import(url('src/rules/index.js')), SAVES = JSON.parse(fs.readFileSync(path.join(SELF, 'zhapiville-oldsaves.json'), 'utf8'));
let O = null;
try {
  let dir = process.argv[4];
  if (!dir) { dir = fs.mkdtempSync(path.join(os.tmpdir(), 'zv-old-')); execFileSync('tar', ['-x', '-C', dir, '--strip-components=2'], { input: execFileSync('git', ['archive', OLD_REV, 'games/zhapiville/src/rules', 'games/zhapiville/src/data'], { cwd: path.dirname(SELF), maxBuffer: 1 << 26 }) }); fs.writeFileSync(path.join(dir, 'package.json'), '{"type":"module"}'); }
  O = await import(pathToFileURL(path.join(dir, 'src/rules/index.js')).href);
} catch (e) { console.log('  （取不到上一版的规则，“退回去”那一段这回没测：' + String(e && e.message).slice(0, 120) + '）'); }
const lost = (a, b, at = '') => (a === null || typeof a !== 'object' ? (Object.is(a, b) ? [] : [at + '：' + JSON.stringify(a) + ' → ' + JSON.stringify(b)]) : !b || typeof b !== 'object' ? [at + ' 没了'] : Object.keys(a).flatMap((k) => lost(a[k], b[k], at + '/' + k)));
for (const [id, { st, now, note }] of Object.entries(SAVES)) {
  const s0 = R.normalize(copy(st)); let s = s0, at = now + 20 * 3600e3;
  ok(!R.lodging(s0) && !s0.lodge, note + '：早就有房子，不用再做教学');
  ok(!lost(st, s0).length, '打开来一样没少', lost(st, s0).slice(0, 4).join('；'));
  s = { ...s, coins: s.coins + 200000, inv: { ...s.inv, wood: (s.inv.wood || 0) + 50, grilled_fish: (s.inv.grilled_fish || 0) + 2 } }; const rich = copy(s);
  const act = (a) => { at += 1500; const r = a.type === 'ticket' ? R.buyTicket(s, a.town, at) : R.apply(s, a, at); if (r.ok) s = r.state; return r; }, other = s.town === 'T2' ? 'T3' : 'T2';
  const did = [['骑车停在路上', { type: 'bike_park', at: 'road:1', x: 100, y: 100, f: 1 }], ['小店买木头', { type: 'lux_buy', item: 'wood', n: 1, price: R.luxPrice('wood') }], ['买门票', { type: 'ticket', town: other }], ['吃一顿', { type: 'eat', item: 'grilled_fish' }], ['卖给收购站', { type: 'station_sell', item: 'wood', n: 12 }]].map(([n, a]) => [n, act(a)]).filter(([, r]) => !r.ok).map(([n, r]) => n + ' ' + r.error.code);
  ok(!did.length, '骑车、小店、门票、吃饱、收购站都用得上', did.join('；'));
  ok(R.ticketOn(s, other, at) && R.bikeView(s, at) && s.full && s.full.until > at, '票、车、吃饱了都记下了');
  const keep = (a) => ({ home: a.home, wardrobe: a.wardrobe, best: a.best, shoes: R.shoesOf(a), bag: Object.keys(a.inv).filter((k) => !['wood', 'grilled_fish'].includes(k)).map((k) => [k, a.inv[k]]), plot: a.plot, crafts: a.crafts, town: a.town, slot: a.slot, look: a.look });
  ok(same(copy(keep(rich)), copy(keep(s))), '别的东西、地、手艺、门牌一样没动'); ok(same(copy(R.normalize(copy(s))), copy(s)), '存回去再读一遍，一个字不差');
  if (O) {
    const o = O.normalize(copy(s)); ok(!!o && o.coins === s.coins && same(copy(o.inv), copy(s.inv)) && same(copy(o.plot), copy(s.plot)) && O.levelOf(o.xp) === R.levelOf(s.xp), '退回上一版：打得开，铜板、背包、地、等级都对');
    const r = O.apply(o, { type: 'station_sell', item: 'wood', n: 1 }, at + 5000); ok(r.ok, '退回上一版：接着玩得下去', r.ok ? '' : r.error.code + ' ' + r.error.detail);
    const back = R.normalize(copy(r.ok ? r.state : o)); ok(same([back.bike, back.pass, back.full], [s.bike, s.pass, s.full]), '再换回新版：车、票、吃饱了还在');
  }
}
console.log(`${pass} 项通过，${fail} 项没过`); process.exit(fail ? 1 : 0);
