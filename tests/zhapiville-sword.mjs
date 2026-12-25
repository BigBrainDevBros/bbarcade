#!/usr/bin/env node
/* 《扎啤小镇》野外拿在手上的剑（world/held.js、combat.js、报给别的玩家的那两个数）。
   用法：node tests/zhapiville-sword.mjs <放了《扎啤小镇》的网站文件夹> <装了 @napi-rs/canvas 的 node_modules>
   查的事：每一档、每个方向、每个动作、每种发型和帽子都有剑，剑柄正好在手上；朝左是朝右翻过来；
   城里、钓鱼、晕倒时不拿；挥一下有三步，走起来就收势；报给别人的数洗得干净。 */
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { pathToFileURL } from 'node:url';

const G = path.join(path.resolve(process.argv[2] || ''), 'zhapiville');
const nc = createRequire(path.join(path.resolve(process.argv[3] || ''), 'x.js'))('@napi-rs/canvas');
let pass = 0, fail = 0;
const ok = (c, what) => { if (c) { pass++; console.log('  ✓ ' + what); } else { fail++; console.log('  ✗ ' + what); } };
const json = (n) => JSON.parse(fs.readFileSync(path.join(G, 'assets', n + '.json'), 'utf8'));
const pixels = async (n) => { const im = await nc.loadImage(fs.readFileSync(path.join(G, 'assets', n + '.png'))); const c = nc.createCanvas(im.width, im.height), g = c.getContext('2d'); g.drawImage(im, 0, 0); const d = g.getImageData(0, 0, im.width, im.height); return (x, y) => { const i = (y * im.width + x) * 4; return d.data[i + 3] < 128 ? null : '#' + [0, 1, 2].map((k) => d.data[i + k].toString(16).padStart(2, '0')).join('').toUpperCase(); }; };

/* held.js 只用到 zOf：换成不带画图库的那一句再载入 */
const src = fs.readFileSync(path.join(G, 'src/world/held.js'), 'utf8').replace(/import \{ zOf \} from [^\n]+/, 'const zOf = (y) => y * 0.001;');
const H = await import('data:text/javascript;base64,' + Buffer.from(src).toString('base64'));
const TIERS = ['stick', 'wood', 'copper', 'iron', 'gold'], DIRS = ['down', 'up', 'right', 'left'];
const chars = json('chars'), xm = json('chars_xmas'), held = json('held'), combat = json('combat');
const frames = Object.assign({}, held.frames, combat.frames);
const art = { has: (n) => n in frames, frame: (n) => ({ ...frames[n], n }) };
const h = H.createHeld(art);

console.log('图');
ok(TIERS.every((t) => Array.from({ length: 16 }, (_, a) => 'held_' + t + '_' + a).every((n) => held.frames[n])), '五档各 16 个角度，一张不缺');
const hp = await pixels('held');
ok(Object.values(held.frames).every((f) => f.x >= 0 && f.y >= 0 && f.x + f.w <= held.size[0] && f.y + f.h <= held.size[1] && hp(f.x + f.ax, f.y + f.ay)), '每张都在图里面，锚点落在握把上');
const { WEAPONS } = await import(pathToFileURL(path.join(G, 'src/data/content.js')).href);
ok(Object.keys(WEAPONS).every((id) => H.tierNo(id.replace('sword_', '')) > 0), '规则里的每把剑都有拿在手上的样子');

console.log('手');
const sheetOf = (json, prefix) => { const s = { anims: chars.anims, frames: {} }; for (const [n, f] of Object.entries(json.frames)) if (n.startsWith(prefix)) s.frames[n.slice(prefix.length)] = { ...f, atlas: json, key: n.slice(prefix.length) }; return s; };
const sheets = []; for (const [j, px] of [[chars, await pixels('chars')], [xm, await pixels('chars_xmas')]]) for (const p of new Set(Object.keys(j.frames).map((n) => n.split('/')[0] + '/'))) sheets.push({ p, px, s: sheetOf(j, p) });
const actor = (sheet, dir, key, more) => ({ x: 100, y: 200, dir, anim: key.split('_')[0], moving: false, sheet, frame() { return sheet.frames[key]; }, ...more });
const skin = new Set(chars.swap.skin.map((c) => c.toUpperCase()));
let miss = [], offHand = [], n = 0;
for (const { p, px, s } of sheets) for (const key of Object.keys(s.frames)) {
  if (key.startsWith('hold')) continue;
  const side = key.split('_')[1];
  for (const dir of side === 'side' ? ['right', 'left'] : [side]) {
    const q = h.pose(actor(s, dir, key), 'iron', null); n++;
    if (!q) { miss.push(p + key); continue; }
    const f = q.frame; let hit = 0;
    for (const dx of [0, 1]) for (const dy of [0, 1]) if (skin.has(px(f.x + f.ax + q.hand[0] + dx, f.y + f.ay + q.hand[1] + dy))) hit++;
    if (hit < 2) offHand.push(p + key + ':' + hit);
  }
}
ok(sheets.length === 24, '六种帽子（不戴、四顶、圣诞帽）× 四种发型都看了：' + sheets.length);
ok(!miss.length, '每个动作的每一帧手上都有剑（' + n + ' 帧）' + miss.slice(0, 5));
ok(!offHand.length, '剑柄都落在手的那几个像素上 ' + offHand.slice(0, 5));

console.log('画');
const S = sheets[0].s;
const paint = (a, t, sw) => { const q = h.pose(a, t, sw), out = []; if (q) h.draw({ add: (f, x, y, z, o) => out.push({ n: f.n, f, x, y, z, flip: !!(o && o.flipX) }) }, a, q); return out; };
/* 一帧画出来占的格子（和 gfx.js 的 add 一样算） */
const box = (o) => { const x0 = Math.round(o.x - (o.flip ? o.f.w - o.f.ax : o.f.ax)); return [x0, x0 + o.f.w]; };
const R = paint(actor(S, 'right', 'idle_side_0'), 'gold'), L = paint(actor(S, 'left', 'idle_side_0'), 'gold');
ok(R.length === 2 && L.length === 2 && R.every((o, i) => { const a = box(o), b = box(L[i]); return a[0] + b[1] === 200 && a[1] + b[0] === 200 && !o.flip && L[i].flip; }), '朝左正好是朝右左右翻过来（剑和手都是）');
ok(R[0].z > 0.2 && R[1].z > R[0].z, '侧面：剑在身子前面，手盖在剑柄上');
ok(paint(actor(S, 'up', 'idle_up_0'), 'gold').every((o) => o.z < 0.2), '背对着：剑在身子后面');
let bad = [];
for (const t of TIERS) for (const d of DIRS) {
  const names = [0.01, 0.08, 0.15, 0.25].map((time) => paint(actor(S, d, d === 'down' ? 'use_down_0' : d === 'up' ? 'use_up_0' : 'use_side_0', { anim: 'use' }), t, { t: time, dir: d, tier: t }).map((o) => o.n).filter(Boolean));
  const sw = names.map((l) => l.find((x) => x.startsWith('held_'))), arc = names.map((l) => l.find((x) => x.startsWith('slash_')));
  if (sw.some((x) => !x || !x.startsWith('held_' + t)) || new Set(sw).size < 3 || arc.slice(0, 3).some((x) => !x) || arc[3]) bad.push(t + d);
}
ok(!bad.length, '五档 × 四个方向：挥一下剑换三个角度，弧光跟着，最后收势 ' + bad);
const walking = actor(S, 'down', 'walk_down_1', { moving: true });
ok(h.pose(walking, 'iron', { t: 0.25, dir: 'down', tier: 'iron' }).frame.key === 'walk_down_1', '收势时走起来了：照常走路，不滑步');
ok(!h.pose(actor(S, 'down', 'idle_down_0'), null) && !h.pose(actor(S, 'down', 'hold_down_0'), 'iron') && !h.pose({ ...actor(S, 'down', 'idle_down_0'), sheet: null }, 'iron'), '没拿、在钓鱼、人物图没加载出来：不画');
ok(!H.createHeld({ has: () => false, frame: () => null }).pose(actor(S, 'down', 'idle_down_0'), 'iron'), '剑的图没加载出来：人照常画，只是没有剑');

console.log('报给别的玩家');
ok(TIERS.every((t) => H.tierOf(H.tierNo(t)) === t) && H.tierNo(null) === 0, '号码来回换得对');
ok([0, 8, -1, 1.5, '3', null, undefined, NaN, {}].every((v) => H.tierOf(v) === null), '乱七八糟的号码当没拿');
const net = fs.readFileSync(path.join(G, 'src/net/town-live.js'), 'utf8');
const lines = net.split('\n'), clean = new Function('const petTag = () => "", bikeTag = petTag;' + lines.find((l) => /const small =/.test(l)) + 'const num = (v) => (Number.isFinite(v) ? v : 0);' + lines.find((l) => /const cleanPos =/.test(l)) + 'return cleanPos;')();
ok(clean({ x: 1, y: 2, w: 4, s: 17 }).w === 4 && clean({ w: 4, s: 17 }).s === 17, '拿着哪一档、挥到第几下：带得过去');
ok([99, -1, 2.5, '4', null, { a: 1 }, Infinity].every((v) => { const c = clean({ w: v, s: v === 99 ? 1000 : v }); return c.w === 0 && c.s === 0; }) && clean({}).w === 0, '别人乱发的：当 0；老页面不发这两个：也是 0');

console.log('\n过 ' + pass + ' 项，没过 ' + fail + ' 项'); process.exit(fail ? 1 : 0);
