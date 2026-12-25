#!/usr/bin/env node
/* 把大地图的一块画成 PNG，看接缝好不好看（不开浏览器）。地形的拼法、物件的前后和 world/scene.js 一模一样，图用真的图集。
   用法：node tools/zv-worldshot.mjs <输出.png> <x0> <y0> <x1> <y1> [towns=2] [scale=1] [snow] [grid] [walk]
     坐标是大地图的格（见 world/atlas.js），也可以把四个数换成一个地方的名字加一圈边：road:1+4
     snow 圣诞那样盖雪；grid 画出每个地方的边；walk 把走不了的格子涂红。
   画布库：环境变量 NM 指到装着 @napi-rs/canvas 的 node_modules，不给就用 /home/claude/nm/node_modules。 */
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url)), G = path.join(HERE, '..', 'games', 'zhapiville'), W = path.join(G, 'src', 'world');
const { createCanvas, loadImage, GlobalFonts } = createRequire(path.join(process.env.NM || '/home/claude/nm/node_modules', 'x.js'))('@napi-rs/canvas');
const at = (f) => import(pathToFileURL(path.join(W, f)).href);
const maps = await at('maps.js'), atlas = await at('atlas.js'), art = await at('deco-art.js'), { createOutskirts } = await at('outskirts.js'), looks = await at('looks.js'), homes = await at('../data/homes.js'), { buildMap } = await at('outdoor.js');
const { T, TERRAIN_NAMES } = maps;

const args = process.argv.slice(2), out = args.shift(), flags = new Set(), nums = []; let box = null, towns = 2, scale = 1, streets = 0;
for (const a of args) { const m = /^(towns|scale|streets)=(\d+)$/.exec(a), p = /^([a-z0-9]+(?::T?\d+(?:-\d+)?)?)(?:\+(\d+))?$/i.exec(a); if (m) { if (m[1] === 'streets') atlas.setStreets(streets = +m[2]); else if (m[1] === 'towns') towns = +m[2]; else scale = +m[2]; } else if (/^-?\d+$/.test(a)) nums.push(+a); else if (['snow', 'grid', 'walk'].includes(a)) flags.add(a); else if (p && atlas.place(p[1])) { const q = atlas.place(p[1]), k = +(p[2] || 0); box = [q.x - k, q.y - k, q.x + q.w + k, q.y + q.h + k]; } }
{ const { cleanPlan } = await at('../data/townplan.js'), v = process.env.ZV_PLAN || ''; if (v) atlas.setPlan(cleanPlan(v[0] === '{' ? JSON.parse(v) : { streets: Object.fromEntries([...Array(20)].map((_, i) => [i + 1, { layout: v }])) })); }
if (nums.length >= 4) box = nums.slice(0, 4);
if (!out || !box) { console.error('用法见文件开头'); process.exit(2); }
const [X0, Y0, X1, Y1] = box, snow = flags.has('snow');

/* ---------- 图集：像素 + 帧 ---------- */
const font = GlobalFonts.families.map((f) => f.family).find((f) => /PingFang|Noto Sans (CJK )?SC|WenQuanYi/i.test(f)) || 'sans-serif';
const mc = createCanvas(8, 8).getContext('2d'), measure = (t, s) => { mc.font = `800 ${s * 10}px "${font}"`; return mc.measureText(t).width / 10; };
const frames = {}, sheets = {};
async function sheet(name) { const im = await loadImage(path.join(G, 'assets', name + '.png')), c = createCanvas(im.width, im.height), g = c.getContext('2d'); g.drawImage(im, 0, 0); return (sheets[name] = { c, g, data: g.getImageData(0, 0, c.width, c.height), frames: JSON.parse(fs.readFileSync(path.join(G, 'assets', name + '.json'), 'utf8')).frames }); }
for (const n of ['props', 'terrain', 'combat', 'party']) await sheet(n);
{ const s = await sheet('district'); if (snow) { art.snowCaps(s.data, s.frames, (n) => s.frames[n].cap, (n) => s.frames[n].cap); s.g.putImageData(s.data, 0, 0); } }
/* 每个镇自己的画（assets/looks）：画面里碰得到的那几个镇的才读 */
for (const p of atlas.regionsIn(X0 - 40, Y0 - 40, X1 + 40, Y1 + 40, towns)) { const k = p.kind === 'street' ? 'looks/' + homes.streetLookOf(atlas.townPlan(), p.s) : p.n ? 'looks/' + looks.lookOf('T' + p.n) : ''; if (k && !sheets[k]) { const s = await sheet(k); if (snow) { art.snowCaps(s.data, s.frames, (n) => s.frames[n].cap, (n) => s.frames[n].cap); s.g.putImageData(s.data, 0, 0); } } }
const deco = art.buildDecoAtlas({ props: { img: sheets.props.data, frames: sheets.props.frames }, xmas: snow, measure });
if (snow) { art.snowCaps(sheets.props.data, sheets.props.frames); art.snowTerrain(sheets.terrain.data, sheets.terrain.frames); art.snowCaps(deco.img, deco.frames); for (const n of ['props', 'terrain']) sheets[n].g.putImageData(sheets[n].data, 0, 0); }
{ const c = createCanvas(deco.img.width, deco.img.height), g = c.getContext('2d'), d = g.createImageData(c.width, c.height); d.data.set(deco.img.data); g.putImageData(d, 0, 0); sheets.deco = { c, frames: deco.frames }; }
for (const s of Object.values(sheets)) for (const [k, f] of Object.entries(s.frames)) if (!frames[k]) frames[k] = Object.assign({}, f, { c: s.c, ax: f.ax == null ? f.w >> 1 : f.ax, ay: f.ay == null ? f.h - 1 : f.ay });

/* ---------- 各个地方 ---------- */
const NAMES = process.env.ZV_NAMES ? JSON.parse(fs.readFileSync(process.env.ZV_NAMES, 'utf8')) : {};   /* { 第几户: 名字 }：T1 的门牌上写谁 */
const built = new Map();
function region(p) { let r = built.get(p.key); if (!r) { const map = buildMap(p.key, towns); const d = art.decorateMap(map, deco); for (const o of d.homes) { const s = art.homeSign(deco, NAMES[o.slot], false), q = o.prop; if (p.town !== 'T1') continue; q.frame = s.frame; q.x = o.houseX + (q.side === 'r' ? -s.dx : s.dx); d.texts.push({ text: s.text, size: s.size, x: q.x - Math.floor(s.w / 2) + s.tx, y: q.y - 16 + s.ty, w: s.w, h: 12 }); } built.set(p.key, (r = { p, map, texts: d.texts })); } return r; }
const regionTerrain = (x, y) => { const p = atlas.regionAt(x, y, towns); return p ? region(p).map.at(x - p.x, y - p.y) : -1; };
const woods = createOutskirts({ towns: () => towns, regionTerrain });
const memo = new Map(), terrain = (x, y) => { const k = x + ',' + y; let v = memo.get(k); if (v === undefined) { v = regionTerrain(x, y); if (v < 0) v = woods.terrainAt(x, y); memo.set(k, v); } return v; };

/* ---------- 画 ---------- */
const cv = createCanvas((X1 - X0) * 16, (Y1 - Y0) * 16), g = cv.getContext('2d');
const put = (name, x, y, corner) => { const f = frames[name]; if (!f) { if (!put.miss) put.miss = new Set(); put.miss.add(name); return; } g.drawImage(f.c, f.x, f.y, f.w, f.h, Math.round(corner ? x : x - f.ax) - X0 * 16, Math.round(corner ? y : y - f.ay) - Y0 * 16, f.w, f.h); };
const hash2 = (x, y) => { let h = (x * 374761393 + y * 668265263) | 0; h = (h ^ (h >>> 13)) * 1274126177; return (h ^ (h >>> 16)) >>> 0; };
/* 地皮的颜色：和游戏里一样乘在没盖雪的像素上（engine/gfx.js 的 ground 材质）。这里逐格乘，游戏里是四个角渐变 */
const L = (v) => (v <= 10.3 ? v / 255 / 12.92 : ((v / 255 + 0.055) / 1.055) ** 2.4), S8 = (v) => 255 * (v <= 0.0031308 ? 12.92 * v : 1.055 * Math.min(1, v) ** (1 / 2.4) - 0.055), dyed = new Map(), tn = [1, 1, 1];
function ground(name, x, y, t) {
  const q = looks.flavour(x / 16 + 0.5, y / 16 + 0.5, towns); if (!(q[1] > 0) && !q[2]) return put(name, x, y, true);
  const w = Math.round(q[1] * 24) / 24, k = name + '|' + (q[2] || 0) + '|' + q[0] % 10 + '|' + w + '|' + t; let c = dyed.get(k);
  if (!c) { const f = frames[name]; c = createCanvas(f.w, f.h); const h = c.getContext('2d'); h.drawImage(f.c, f.x, f.y, f.w, f.h, 0, 0, f.w, f.h); const im = h.getImageData(0, 0, f.w, f.h), d = im.data; looks.toneInto(tn, 0, [q[0], w, q[2]], t); for (let i = 0; i < d.length; i += 4) { const a = [L(d[i]), L(d[i + 1]), L(d[i + 2])]; if (Math.min(...a) < 0.66) for (let j = 0; j < 3; j++) d[i + j] = S8(a[j] * tn[j]); } h.putImageData(im, 0, 0); dyed.set(k, c); }
  g.drawImage(c, Math.round(x) - X0 * 16, Math.round(y) - Y0 * 16);
}
for (let y = Y0; y < Y1; y++) for (let x = X0; x < X1; x++) if (terrain(x, y) <= 1 || [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [-1, -1], [1, -1], [-1, 1]].some(([a, b]) => terrain(x + a, y + b) <= 1)) ground('water_0', x * 16, y * 16, T.water);
for (const t of [T.sand, T.dirt, T.grass, T.forest, T.snow, T.paving]) for (let j = Y0; j <= Y1; j++) for (let i = X0; i <= X1; i++) {
  const on = (x, y) => { const c = terrain(x, y); return t >= T.forest ? c === t : c >= t; };
  const m = (on(i - 1, j - 1) ? 1 : 0) | (on(i, j - 1) ? 2 : 0) | (on(i - 1, j) ? 4 : 0) | (on(i, j) ? 8 : 0); if (!m) continue;
  const v = hash2(i, j) % 16; ground(TERRAIN_NAMES[t] + '_' + m + (m === 15 ? '_' + (v < 9 ? 'a' : v < 12 ? 'b' : v < 14 ? 'c' : 'd') : ''), i * 16 - 8, j * 16 - 8, t);
}
const all = [], texts = [], regs = atlas.regionsIn(X0 - 6, Y0 - 6, X1 + 6, Y1 + 8, towns).map(region);
for (const d of woods.decals(X0, Y0, X1, Y1)) put(d.frame, d.tx * 16, d.ty * 16, true);
for (const { p, map, texts: tx } of regs) {
  for (const d of map.decals) put(frames[d.frame] ? d.frame : d.frame.replace('dock_h_', 'dock_'), (p.x + d.tx) * 16, (p.y + d.ty) * 16, true);
  for (const q of map.props) all.push(Object.assign({ tag: map.tag }, q, { x: q.x + p.x * 16, y: q.y + p.y * 16 }));
  for (const t of tx) texts.push(Object.assign({}, t, { x: t.x + p.x * 16, y: t.y + p.y * 16 }));
}
all.push(...woods.props(X0 - 4, Y0 - 4, X1 + 4, Y1 + 6));
const key = (p) => (p.deco || p.flat || (p.fx && !p.up) ? -1e6 : 0) + p.y + (p.over || 0);
const skin = (p) => [p.gate ? 'ygate' + (p.shut ? '_shut' : '') + '@' + (p.style || 'wood') : p.style ? p.frame + '@' + p.style : '', p.frame + (p.tag || ''), p.frame, p.frame.replace('~', '_0~'), p.alt].find((n) => n && frames[n]) || p.frame;
for (const p of all.sort((a, b) => key(a) - key(b))) put(skin(p), p.x, p.y);
if (flags.has('walk')) { g.fillStyle = 'rgba(220,30,30,0.35)'; for (const { p, map } of regs) { const s = solid(map); for (let y = 0; y < map.h; y++) for (let x = 0; x < map.w; x++) if (s(x, y)) g.fillRect((p.x + x - X0) * 16, (p.y + y - Y0) * 16, 16, 16); } }
if (flags.has('grid')) { g.strokeStyle = '#f0f'; for (const { p } of regs) g.strokeRect((p.x - X0) * 16 + 0.5, (p.y - Y0) * 16 + 0.5, p.w * 16, p.h * 16); }
/* 走不走得了：和 scene.js 的 nav 一个算法 */
function solid(map) {
  const FO = { fence_v: [4, 16], fence_h: [16, 4], plot_sign: [6, 3], mailbox: [6, 4] }, rects = [];
  for (const p of map.props) { if ((p.fx && !p.foot) || p.deco || p.flat || p.hidden || p.nofoot) continue; if (p.kind === 'gate_wild') { rects.push([p.x - 22, p.y - 5, p.x - 14, p.y], [p.x + 14, p.y - 5, p.x + 22, p.y]); continue; } const f = p.foot || FO[p.frame] || (frames[p.frame] || {}).foot; if (f) rects.push([p.x - f[0] / 2, p.y - f[1], p.x + f[0] / 2, p.y]); }
  for (const b of map.blockRows || []) rects.push([b.x0 == null ? 0 : b.x0, b.y0, b.x1 == null ? map.w * 16 : b.x1, b.y1]);
  return (x, y) => (map.at(x, y) === T.water && !map.walkOver[y * map.w + x]) || rects.some((r) => Math.min(r[2], x * 16 + 13) > Math.max(r[0], x * 16 + 3) && Math.min(r[3], y * 16 + 14) > Math.max(r[1], y * 16 + 4));
}
/* 放大以后再写牌子上的字（游戏里字也是另一层，不受像素限制） */
const fin = createCanvas(cv.width * scale, cv.height * scale), fg = fin.getContext('2d'); fg.imageSmoothingEnabled = false; fg.drawImage(cv, 0, 0, fin.width, fin.height);
fg.textAlign = 'center'; fg.textBaseline = 'middle'; fg.fillStyle = art.SIGN_INK;
for (const t of texts) { fg.font = `800 ${t.size * scale}px "${font}"`; fg.fillText(t.text, (t.x - X0 * 16) * scale, (t.y - Y0 * 16) * scale); }
fs.writeFileSync(out, await fin.encode('png'));
console.log(out, fin.width + 'x' + fin.height, put.miss ? '缺图：' + [...put.miss].join(' ') : '');
