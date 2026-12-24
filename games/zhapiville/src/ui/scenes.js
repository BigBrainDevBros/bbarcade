/* 小画：用游戏自己的图（地面、房子、树、作物、怪、人）拼出来的像素场景，会动。“怎么玩”用它代替整段的字。
   - 画里的主角就是玩家自己现在的样子（game.world.charSprite），旁边的邻居是另外几种样子，只是画，不是镇上真有这个人。
   - 一张小画 64×44 个像素点，外面一圈墨色描边；一天的那条长画 284×66。大小用 CSS 按 --u 的整数倍放大，像素不糊。
   - createScenes(game) 给一个小剧场：.canvas(id, k) 要一张画（k：一个像素点占几个 --u），.stop() 全停。
     画布从页面上拿掉以后自己停；系统设了“减少动态效果”就停在一帧好看的地方，不动。
   图没加载出来时只留一块纸色的底，不影响旁边的字。 */
import { h } from './core.js';
import { paintPix } from './pix.js';
import { paintRing } from './full.js';
import { ASSET_V } from '../engine/gfx.js';

const FILES = { terrain: 'terrain', props: 'props', crops: 'crops', combat: 'combat', fx: 'fx', items: 'items', icons: 'ui_icons', shoes: 'shoes', bike: 'bike' };
const BASE = new URL('../../assets/', import.meta.url);
export const SCENE_W = 64, SCENE_H = 44, DAY_W = 284, DAY_H = 66;
const INK = '#2B2228', CREAM = '#FFF4DF', PAPER = '#F1DDB9', SHADE = '#E8D7B0', ORANGE = '#F0A04B', GOLD = '#F0C04B', WOOD = '#B07A4F', WOOD_L = '#D29A68', WOOD_D = '#7E5131', GREEN = '#7CC576';

// ---------------------------------------------------------------- 图：第一次要用的时候才拿，拿一次
let sheetsP = null;
function loadAll() {
  if (sheetsP) return sheetsP;
  sheetsP = Promise.all(Object.entries(FILES).map(async ([key, file]) => {
    try {
      const j = await fetch(new URL(file + '.json', BASE)).then((r) => r.json());
      const src = new URL(j.image || file + '.png', BASE);
      if (!src.search) src.search = '?v=' + ASSET_V;
      const img = await new Promise((ok, no) => { const i = new Image(); i.onload = () => ok(i); i.onerror = no; i.src = src.href; });
      return [key, { img, f: j.frames || {} }];
    } catch (e) { return [key, null]; }
  })).then((l) => Object.fromEntries(l));
  return sheetsP;
}

// ---------------------------------------------------------------- 画笔：坐标都是画里的像素点
class Brush {
  constructor(g, sheets, game, W, H) { this.g = g; this.s = sheets; this.game = game; this.W = W; this.H = H; }
  put(sheet, name, x, y, o) {
    const s = this.s[sheet], f = s && s.f[name];
    if (!f) return;
    const g = this.g; x = Math.round(x); y = Math.round(y);
    if (!o) { g.drawImage(s.img, f.x, f.y, f.w, f.h, x, y, f.w, f.h); return; }
    const sx = o.sx || 0, sy = o.sy || 0, w = o.w || f.w - sx, hh = o.h || f.h - sy;
    g.save();
    if (o.a !== undefined) g.globalAlpha = o.a;
    if (o.rot || o.flip) { // 转 90° 的倍数 / 左右翻：绕自己的中心，像素还是整的
      g.translate(x + w / 2, y + hh / 2); if (o.flip) g.scale(-1, 1); if (o.rot) g.rotate(o.rot * Math.PI / 2);
      g.drawImage(s.img, f.x + sx, f.y + sy, w, hh, -w / 2, -hh / 2, w, hh);
    } else g.drawImage(s.img, f.x + sx, f.y + sy, w, hh, x, y, w, hh);
    g.restore();
  }
  /** 场景里的东西：给底边中点 */
  prop(name, cx, foot, o) { const f = this.s.props && this.s.props.f[name]; if (f) this.put('props', name, cx - f.w / 2, foot - f.h, o); }
  item(id, x, y, o) { this.put(id.startsWith('shoe_') ? 'shoes' : 'items', 'item_' + id, x, y, o); }
  icon(id, x, y, o) { this.put('icons', 'icon_' + id, x, y, o); }
  pix(name, x, y) { paintPix(this.g, name, Math.round(x), Math.round(y)); }
  crop(id, stage, x, y) { this.put('crops', 'crop_' + id + '_' + stage, x, y - 16); }
  fx(name, x, y, o) { this.put('fx', name, x, y, o); }
  rect(x, y, w, hh, c) { this.g.fillStyle = c; this.g.fillRect(x, y, w, hh); }
  /** 铺地：names 里的几种地砖换着来，位置固定（不闪） */
  floor(names, x0 = 0, y0 = 0, x1 = this.W, y1 = this.H) {
    for (let y = y0, j = 0; y < y1; y += 16, j++) for (let x = x0, i = 0; x < x1; x += 16, i++) this.put('terrain', names[(i * 7 + j * 5 + (i * j) % 3) % names.length], x, y, { w: Math.min(16, x1 - x), h: Math.min(16, y1 - y) });
  }
  grass(y0 = 0, y1 = this.H, x0 = 0, x1 = this.W) { this.floor(['grass_15_a', 'grass_15_b', 'grass_15_a', 'grass_15_c', 'grass_15_a', 'grass_15_d'], x0, y0, x1, y1); }
  /** 一个人：脚底中点；dir 'down' | 'up' | 'right' | 'left' */
  who(look, act, dir, n, cx, foot) {
    const w = this.game.world, kind = dir === 'left' || dir === 'right' ? 'side' : dir;
    const max = act === 'walk' || (act === 'idle' && kind === 'down') ? 4 : act === 'use' ? 3 : 2;
    const sp = w && w.charSprite ? w.charSprite(look, act + '_' + kind + '_' + (Math.floor(n) % max)) : null;
    if (!sp) return;
    const g = this.g; cx = Math.round(cx); foot = Math.round(foot);
    this.shadow(cx, foot);
    g.save();
    if (dir === 'left') { g.translate(cx * 2, 0); g.scale(-1, 1); }
    g.drawImage(sp.canvas, sp.x, sp.y, sp.w, sp.h, cx - 12, foot - sp.h + 2, sp.w, sp.h);
    g.restore();
  }
  /** 骑着车的人：轮子着地的那一点；n 第几拍脚踏 */
  ride(look, dir, n, cx, foot) {
    const w = this.game.world, side = dir === 'left' || dir === 'right', sp = w && w.bike ? w.bike.sprite(look, side ? 'side_' + (Math.floor(n) % 8) : dir + '_' + (Math.floor(n / 2) % 4)) : null; if (!sp) return;
    const g = this.g; cx = Math.round(cx); foot = Math.round(foot); this.shadow(cx, foot, side ? 28 : 12);
    g.save(); if (dir === 'left') { g.translate(cx * 2, 0); g.scale(-1, 1); } g.drawImage(sp.canvas, sp.x, sp.y, sp.w, sp.h, cx - sp.ax, foot - sp.ay, sp.w, sp.h); g.restore();
  }
  shadow(cx, foot, w = 14) { const g = this.g; g.fillStyle = 'rgba(43,34,40,.28)'; g.fillRect(cx - w / 2 + 1, foot - 1, w - 2, 1); g.fillRect(cx - w / 2, foot, w, 1); g.fillRect(cx - w / 2 + 1, foot + 1, w - 2, 1); }
  /** 头顶的小气泡，里面一样东西；x,y 是气泡尖 */
  bubble(cx, tip, draw, w = 20, hh = 19, col = CREAM) {
    const x = Math.round(cx - w / 2), y = Math.round(tip - hh - 3);
    this.rect(x + 1, y, w - 2, hh, INK); this.rect(x, y + 1, w, hh - 2, INK);
    this.rect(x + 1, y + 1, w - 2, hh - 2, col); this.rect(x + 1, y + hh - 2, w - 2, 1, SHADE);
    const m = Math.round(cx);
    this.rect(m - 3, y + hh - 1, 6, 1, INK); this.rect(m - 2, y + hh - 1, 4, 1, col); this.rect(m - 2, y + hh, 4, 1, INK); this.rect(m - 1, y + hh, 2, 1, col); this.rect(m - 1, y + hh + 1, 2, 1, INK);
    draw(x + Math.floor((w - 16) / 2), y + Math.floor((hh - 16) / 2));
  }
  /** 进度条 */
  bar(x, y, w, f, col) { this.rect(x + 1, y, w - 2, 6, INK); this.rect(x, y + 1, w, 4, INK); this.rect(x + 1, y + 1, w - 2, 4, '#6B5560'); const n = Math.round((w - 2) * f); this.rect(x + 1, y + 1, n, 4, col); this.rect(x + 1, y + 1, n, 1, '#FFF1A8'); }
}

// ---------------------------------------------------------------- 小算式
const seq = (t, len) => ((t % len) + len) % len;              // 一段循环走到第几秒
const at = (t, a, b) => t >= a && t < b;
const lerp = (a, b, f) => a + (b - a) * Math.max(0, Math.min(1, f));
const hop = (f, k) => -Math.sin(Math.max(0, Math.min(1, f)) * Math.PI) * k;
const beat = (t, fps) => Math.floor(t * fps);

// 邻居们的样子（随便挑的几身；主角用玩家自己的）
const PALS = [
  { skin: 1, hair: 3, hairStyle: 1, shirt: 1, pants: 2, hat: -1 },
  { skin: 0, hair: 5, hairStyle: 2, shirt: 4, pants: 3, hat: 0 },
  { skin: 2, hair: 0, hairStyle: 3, shirt: 2, pants: 1, hat: -1 },
];

// ---------------------------------------------------------------- 每张画：still 是不动的时候停在第几秒
const SCENES = {
  // 咬一口烤鱼，小碗亮起来；收菜的时候星星一颗接一颗
  full: { still: 3.4, draw(d, t, me) {
    d.grass(); d.prop('fence_h', 8, 14); d.prop('deco_flower_a', 58, 42);
    const c = seq(t, 5.6), ate = c >= 1.1;
    for (let i = 0; i < 2; i++) { d.put('terrain', 'soil_wet', 26 + i * 16, 27); }
    if (!ate) { d.crop('turnip', 4, 26, 26); d.crop('turnip', 4, 42, 26); d.who(me, 'idle', 'down', t * 2, 14, 40); if (c < 0.9) d.item('grilled_fish', lerp(30, 7, c / 0.8), lerp(4, 22, c / 0.8)); return; }
    const w = c - 1.7, work = w >= 0;
    if (w < 0.5) d.crop('turnip', 4, 26, 26); if (w < 1.7) d.crop('turnip', 4, 42, 26);
    d.who(me, work && w < 2.4 ? 'use' : 'idle', work && w < 2.4 ? 'right' : 'down', work ? w * 4 : t * 2, 14, 40);
    if (!work) d.fx('emote_heart', 6, 2 - (beat(t, 2) % 2));
    for (const [s0, x] of [[0.5, 28], [0.85, 34], [1.7, 40], [2.05, 46]]) { const p = (w - s0) / 1.1; if (p >= 0 && p < 1) d.pix('xp', x, lerp(27, 13, p)); }
    paintRing(d.g, 43, 1 + Math.round(hop((c - 1.1) / 0.3, 2)), 1 - Math.max(0, w) / 6);
  } },
  // 灶台上咕嘟咕嘟，菜跳出来
  cook: { still: 2.6, draw(d, t, me) {
    d.grass(); d.floor(['paving_15_a', 'paving_15_c', 'paving_15_b'], 0, 28);
    d.prop('house_a', 14, 26); d.prop('barrel', 60, 26);
    const c = seq(t, 4), done = c > 2;
    d.prop('stove', 46, 40);
    d.who(me, done ? 'idle' : 'use', 'right', done ? t * 2 : t * 4, 22, 41);
    for (let i = 0; i < 3; i++) { const p = seq(t * 0.8 + i / 3, 1); d.rect(42 + i * 3 + Math.round(Math.sin(p * 6)), 17 - p * 9, 2, 2, 'rgba(255,255,255,' + (0.8 - p * 0.7).toFixed(2) + ')'); }
    if (done) { const k = (c - 2) / 0.35; d.bubble(46, 21 + hop(k, 3), (x, y) => d.item(['grilled_fish', 'roast_potato', 'berry_jam'][Math.floor(t / 4) % 3], x, y), 20, 18); }
    else { const p = c / 2; d.item(['crucian', 'potato', 'berry'][Math.floor(t / 4) % 3], lerp(24, 38, p * 1.4), 12 + hop(p * 1.4, 7), p > 0.72 ? { a: 0 } : null); }
  } },
  // 摊位前面：你给我萝卜，我给你铜板
  trade: { still: 1.1, draw(d, t, me) {
    d.floor(['paving_15_a', 'paving_15_b', 'paving_15_c', 'paving_15_a']);
    d.prop('stall_a', 32, 28); d.prop('lamp', 3, 26); d.prop('crate', 58, 22);
    d.who(me, 'hold', 'right', t * 2, 12, 42); d.who(PALS[0], 'hold', 'left', t * 2 + 1, 52, 42);
    const c = seq(t, 3), p = c / 1.4;
    if (c < 1.6) { d.item('turnip', lerp(16, 34, p), 22 + hop(p, 8)); d.item('coin', lerp(34, 16, p), 27 - hop(p, 4)); }
    else { d.fx('emote_heart', 46, 1); d.item('coin', 16, 27); d.item('turnip', 34, 24); }
  } },
  // 一年四块地，各长各的
  season: { still: 0, draw(d, t) {
    const cols = [['grass_15_c', 'tree_oak_a', 'turnip', 'spring', '#CDEBFF'], ['grass_15_a', 'tree_oak_b', 'tomato', 'summer', '#A8DCFF'], ['sand_15_a', 'tree_gold', 'pumpkin', 'autumn', '#FFE2B0'], ['snow_15_a', 'tree_snow', 'cabbage', 'winter', '#DCE8F6']];
    const g = d.g, now = beat(t, 0.8) % 4;
    cols.forEach(([gr, tree, crop, ic, sky], i) => {
      const x = i * 16;
      g.save(); g.beginPath(); g.rect(x, 0, 16, 44); g.clip();
      d.rect(x, 0, 16, 20, sky);
      d.put('terrain', gr, x, 16); d.put('terrain', gr, x, 32);
      d.prop(tree, x + 8, 28);
      if (i === 0) for (const [a, b] of [[2, 4], [8, 2], [12, 7], [5, 10], [10, 12]]) { d.rect(x + a, b, 2, 2, '#F6A8C0'); d.rect(x + a, b, 1, 1, CREAM); }
      if (i === 3) for (let k = 0; k < 4; k++) d.rect(x + (k * 5 + 2) % 16, Math.floor(seq(t * 7 + k * 11, 30)), 1, 1, '#FFFFFF');
      if (i === 2) for (let k = 0; k < 2; k++) d.rect(x + 4 + k * 7 + Math.round(Math.sin(t * 2 + k)), Math.floor(seq(t * 6 + k * 13, 28)), 2, 1, ORANGE);
      d.put('terrain', 'soil_wet', x, 28);
      d.crop(crop, 4, x, 26 - (now === i ? 1 : 0));
      g.restore();
      if (i) d.rect(x, 0, 1, 44, INK);
    });
    const i = now; d.rect(i * 16 + 1, 42, 15, 2, ORANGE);
  } },
  // 甩竿、漂沉、收竿
  fish: { still: 2.75, draw(d, t, me) {
    for (let y = 0; y < 48; y += 16) for (let x = 16; x < 64; x += 16) d.put('terrain', 'water_' + ((beat(t, 3) + x / 16) % 4), x, y);
    d.floor(['grass_15_a', 'grass_15_b'], 0, 0, 16);
    for (let y = 0; y < 48; y += 16) d.put('terrain', 'sand_15_a', 14, y, { w: 6 });
    for (let y = 0; y < 44; y += 1) { const e = 20 + ((y >> 2) % 3 === 0 ? 1 : 0); d.rect(e, y, 1, 1, '#FFFFFF'); }
    d.prop('reeds', 57, 16); d.prop('lilypad', 36, 9);
    const c = seq(t, 4.6), bite = at(c, 2.4, 3), up = c >= 3;
    d.who(me, up && c < 3.3 ? 'use' : 'hold', 'right', t * 2, 13, 41);
    d.item('rod', 18, up ? 10 : 14);
    const bx = 48, by = 29 + (bite ? 2 : beat(t, 2) % 2);
    const g = d.g; g.fillStyle = CREAM;
    const x0 = 33, y0 = up ? 14 : 18;
    if (c > 0.3 && !up) { for (let k = 0; k <= 14; k++) { const p = k / 14; g.fillRect(Math.round(lerp(x0, bx + 3, p)), Math.round(lerp(y0, by, p) + Math.sin(p * Math.PI) * 4), 1, 1); } d.fx(bite ? 'bobber_bite' : 'bobber_' + (beat(t, 2) % 2), bx - 1, by - 2); }
    if (bite) { d.fx('emote_exclaim', 7, -1); d.fx('splash_1', bx - 5, by - 9); }
    if (up) { const p = (c - 3) / 0.7; if (p < 1) { d.item('crucian', lerp(bx - 6, 24, p), lerp(24, 6, p) + hop(p, 6)); if (p < 0.4) d.fx('splash_2', bx - 5, 20); } else { d.item('crucian', 24, 4); d.fx('sparkle_' + (beat(t, 6) % 3), 32, 2); } }
  } },
  // 七枚徽章，亮两枚
  craft: { still: 0.7, draw(d, t, me) {
    d.grass(); d.floor(['dirt_15_a', 'dirt_15_b', 'dirt_15_d'], 0, 30);
    d.prop('workbench', 12, 34); d.prop('loom', 53, 35);
    const K = ['craft_farm', 'craft_fish', 'craft_cook', 'craft_smith', 'craft_tailor', 'craft_mine', 'craft_hunt'];
    const n = Math.floor(t / 1.6) % K.length, a = K[n], b = K[(n + 3) % K.length], p = seq(t, 1.6);
    d.who(me, 'use', 'down', 0, 32, 42);
    const y = 3 + hop(p / 0.4, 4);
    d.icon(a, 3, y); d.icon(b, 45, y);
    if (p < 0.5) { d.fx('sparkle_' + (beat(p, 6) % 3), 3, y); d.fx('sparkle_' + (beat(p, 6) % 3), 45, y); }
  } },
  // 挥一剑，史莱姆噗的一声
  hunt: { still: 1.02, draw(d, t, me) {
    d.floor(['forest_15_a', 'forest_15_b', 'forest_15_a', 'forest_15_c']);
    d.prop('tree_pine', 58, 27); d.prop('tree_pine', 3, 22); d.prop('mushroom_big', 40, 18);
    const c = seq(t, 3.4);
    d.who(me, at(c, 0.8, 1.15) ? 'use' : c < 0.8 ? 'hold' : 'idle', 'right', at(c, 0.8, 1.15) ? (c - 0.8) * 8 : t * 2, 18, 41);
    const mx = c < 0.8 ? lerp(58, 42, c / 0.8) : c < 1.2 ? lerp(42, 48, (c - 0.8) / 0.3) : 48;
    if (c < 0.8) d.put('combat', 'slime_hop_' + (beat(t, 8) % 4), mx - 10, 19);
    else if (c < 1.3) { d.put('combat', c < 0.95 ? 'slime_flash' : 'slime_hit', mx - 10, 19); d.put('combat', 'hit_' + Math.min(2, beat(c - 0.8, 7)), mx - 9, 22); }
    else if (c < 1.8) d.put('combat', 'poof_' + Math.min(3, beat(c - 1.3, 8)), mx - 10, 20);
    else { d.item('gel', mx - 8, 27 + hop((c - 1.8) / 0.4, 8)); if (c < 2.5) d.fx('sparkle_' + (beat(c, 6) % 3), mx - 4, 24); }
    if (at(c, 0.8, 1.2)) d.put('combat', 'slash_copper_right_' + Math.min(2, beat(c - 0.8, 8)), 16, 8);
    else d.item('sword_copper', 24, 20, null);
    for (let i = 0; i < 3; i++) d.icon('heart', 1 + i * 11, -1);
  } },
  // 叮、叮，矿石蹦出来
  mine: { still: 0.4, draw(d, t, me) {
    d.floor(['dirt_15_a', 'dirt_15_b', 'dirt_15_c', 'dirt_15_d']);
    d.prop('rock_big', 14, 16); d.prop('rock_big', 40, 14); d.prop('rock_b', 60, 17); d.prop('tree_pine', 60, 14);
    const c = seq(t, 3), hitT = seq(t, 0.6), broke = c >= 1.8;
    d.put('combat', broke ? 'ore_empty' : 'ore_copper', 34 + (!broke && hitT > 0.3 && hitT < 0.4 ? 1 : 0), 28);
    d.put('combat', 'ore_gold', 49, 20); d.put('combat', 'ore_iron', 51, 31);
    d.who(me, 'use', 'right', broke ? 2 : hitT < 0.3 ? 0 : 1, 18, 41);
    if (!broke) { if (hitT < 0.3) pick(d, 24, 10, 0); else { pick(d, 26, 21, 1); d.put('combat', 'hit_' + Math.min(2, beat(hitT - 0.3, 9)), 33, 24); } }
    else { const p = (c - 1.8) / 0.5; d.item('ore_copper', 35, 22 + hop(p, 12)); if (p > 1) d.fx('sparkle_' + (beat(t, 6) % 3), 39, 18); }
  } },
  // 木头、矿石、小凝胶 → 剑、跑鞋
  smith: { still: 2.6, draw(d, t, me) {
    d.grass(); d.floor(['dirt_15_a', 'dirt_15_b', 'dirt_15_d'], 0, 28);
    d.prop('house_d', 56, 25); d.prop('crate', 9, 22); d.prop('crate', 12, 25);
    d.prop('workbench', 42, 41);
    const c = seq(t, 4), n = Math.floor(t / 4) % 4, made = c >= 2;
    d.who(me, 'use', 'right', made ? 2 : beat(t, 4) % 2, 17, 41);
    if (!made) {
      const ing = [['wood', 'wood'], ['ore_copper', 'fiber'], ['ore_iron', 'spore'], ['ore_gold', 'fluff']][n];
      ing.forEach((id, i) => { const p = (c - i * 0.5) / 0.9; if (p > 0 && p < 1) d.item(id, lerp(14, 36, p), 6 + i * 3 + hop(p, 6)); });
      if (beat(t, 4) % 2) d.put('combat', 'hit_1', 34, 10);
    } else { d.bubble(42, 21 + hop((c - 2) / 0.35, 3), (x, y) => d.item(['sword_wood', 'shoe_copper', 'sword_iron', 'shoe_gold'][n], x, y), 20, 18); d.fx('sparkle_' + (beat(t, 5) % 3), 50, 3); }
  } },
  // 屋里：手里的椅子落到地板上
  furnish: { still: 2, draw(d, t, me) {
    for (let x = 0; x < 64; x += 16) d.put('terrain', x === 32 ? 'wall_in_window' : 'wall_in', x, 0);
    d.floor(['floor_wood', 'floor_wood_b'], 0, 16);
    d.prop('f_painting', 24, 14); d.prop('f_shelf', 8, 24); d.prop('f_lamp', 57, 26);
    d.put('props', 'f_rug', 16, 18, null);
    const c = seq(t, 3.6), put = c >= 1.4;
    d.who(me, put ? 'idle' : 'hold', 'right', t * 2, 20, 41);
    if (!put) { d.fx('cursor_tile_' + (beat(t, 2) % 2), 37, 27); d.item('f_chair', 24, 6 - (beat(t, 2) % 2)); }
    else { d.prop('f_chair', 45, 42 + hop((c - 1.4) / 0.3, 5)); if (c < 2) { d.fx('dust_' + Math.min(2, beat(c - 1.4, 6)), 32, 35); d.fx('dust_' + Math.min(2, beat(c - 1.4, 6)), 50, 35); } if (c > 2) d.fx('emote_heart', 13, -1); }
  } },
  // 邻居的地干了，帮着浇
  water: { still: 1.5, draw(d, t, me) {
    d.grass(); d.prop('house_b', 48, 27); d.prop('fence_h', 6, 14); d.prop('fence_h', 20, 14);
    const c = seq(t, 4), wet = Math.floor(c / 0.9);
    for (let i = 0; i < 2; i++) { const x = 30 + i * 16; d.put('terrain', wet > i ? 'soil_wet' : 'soil_dry', x, 27); d.crop('corn', 3, x, 25); }
    d.who(me, c < 1.9 ? 'use' : 'idle', 'right', c < 1.9 ? 1 : t * 2, 13, 42);
    if (c < 1.9) { const x = 20 + (c > 0.9 ? 14 : 0); d.item('can', x, 13 + beat(t, 4) % 2, { rot: 0, flip: false }); for (let k = 0; k < 3; k++) d.fx('drop_' + ((beat(t, 8) + k) % 3), x + 12 + k * 3, 24 + ((beat(t, 8) + k * 2) % 4)); }
    else { d.item('can', 19, 24); d.fx('emote_heart', 40, 0 - (beat(t, 2) % 2)); }
  } },
  // 门口信箱上冒出一封信
  letter: { still: 1.5, draw(d, t, me) {
    d.grass(); d.floor(['paving_15_a', 'paving_15_b'], 0, 32);
    d.prop('house_c', 16, 30); d.prop('bush', 58, 24); d.prop('deco_flower_a', 30, 30); d.prop('deco_flower_b', 60, 34);
    d.prop('mailbox', 40, 40);
    d.who(me, 'idle', seq(t, 6) < 3 ? 'right' : 'down', t * 2, 20, 42);
    const c = seq(t, 2.4), y = 5 + hop(seq(c, 0.6) / 0.6, c < 1.2 ? 3 : 0);
    envelope(d, 33, y);
    if (c > 1.2) d.fx('emote_exclaim', 50, 3);
  } },
  // 电车进站，叮叮
  tram: { still: 2.4, draw(d, t, me) {
    d.grass(0, 16); d.floor(['paving_15_a', 'paving_15_b', 'paving_15_c'], 0, 30);
    for (let x = 0; x < 64; x += 16) d.put('terrain', 'tram_track', x, 14);
    d.prop('tree_oak_a', 6, 10); d.prop('bush', 30, 12); d.prop('tree_oak_b', 56, 10);
    const c = seq(t, 5), x = c < 1.6 ? lerp(74, 2, Math.sqrt(Math.max(0, c / 1.6))) : c < 3.6 ? 2 : lerp(2, -80, Math.pow((c - 3.6) / 1.4, 2));
    d.put('props', 'tram', x, -4 + (c < 1.6 || c > 3.6 ? beat(t, 8) % 2 : 0));
    d.prop('tram_stop', 53, 44);
    if (c < 3.6) d.who(me, 'idle', 'up', t * 2, 20, 43);
    if (at(c, 2, 3.4)) { d.item('coin', 24, 20 + hop((c - 2) / 0.8, 8), c > 2.8 ? { a: 0 } : null); d.item('coin', 28, 22 + hop((c - 2.2) / 0.8, 8), c > 3 ? { a: 0 } : null); }
  } },
  // 朋友背着包搬来
  invite: { still: 2.4, draw(d, t, me) {
    d.grass(); d.floor(['dirt_15_a', 'dirt_15_b', 'dirt_15_d'], 0, 32);
    d.prop('house_a', 12, 30); d.prop('house_e', 52, 30);
    const c = seq(t, 4.4), x = lerp(74, 40, c / 1.8);
    d.who(me, c > 1.8 ? 'use' : 'idle', c > 1.8 ? 'down' : 'right', c > 1.8 ? 0 : t * 2, 22, 42);
    d.who(PALS[1], c < 1.8 ? 'walk' : 'use', c < 1.8 ? 'left' : 'down', c < 1.8 ? t * 8 : 0, x, 42);
    if (c < 1.8) d.item('kit2', x + 3, 25); else { d.item('kit2', 47, 29); d.fx('emote_heart', 25, -1 - (beat(t, 2) % 2)); }
  } },
  // 大家搬木头搬石头，钟楼盖起来
  project: { still: 1.6, draw(d, t, me) {
    d.rect(0, 0, 64, 16, '#A8DCFF'); d.rect(6, 5, 9, 2, '#FFFFFF'); d.rect(8, 3, 5, 2, '#FFFFFF'); d.rect(50, 8, 8, 2, '#FFFFFF');
    d.grass(14); d.floor(['paving_15_a', 'paving_15_b'], 0, 30);
    const c = seq(t, 5), done = c >= 3;
    if (!done) d.prop('clock_tower_site', 32, 34); else d.put('props', 'clock_tower', 8, 0 + lerp(20, 0, (c - 3) / 0.5), { h: 40 });
    d.who(me, done ? 'use' : 'hold', done ? 'down' : 'right', done ? 0 : t * 2, 10, 42); d.who(PALS[2], done ? 'use' : 'hold', done ? 'down' : 'left', done ? 0 : t * 2 + 1, 54, 42);
    if (!done) { const p = seq(c, 1.5) / 1.1; if (p < 1) { d.item('wood', lerp(12, 24, p), 20 + hop(p, 12)); d.item('stone', lerp(38, 26, p), 20 + hop(p, 12)); } }
    else for (let i = 0; i < 6; i++) d.rect(4 + i * 11, seq(t * 12 + i * 7, 26), 2, 2, ['#D9483B', GOLD, GREEN, '#57A0D3'][i % 4]);
  } },
  /* ---- 下面这些是一步一步教（ui/lessons.js）用的：一张画只演一个动作 ---- */
  // 上下左右走一圈
  walk: { still: 0.5, draw(d, t, me) {
    d.grass(); d.floor(['dirt_15_a', 'dirt_15_b', 'dirt_15_d'], 0, 26); d.grass(42);
    d.prop('tree_oak_a', 5, 25); d.prop('deco_flower_a', 34, 21); d.prop('bush', 56, 24); d.prop('deco_flower_b', 60, 43);
    const c = seq(t, 4.8), leg = Math.floor(c / 1.2), p = (c % 1.2) / 1.2;
    const [x, y, dir] = [[lerp(14, 46, p), 42, 'right'], [46, lerp(42, 33, p), 'up'], [lerp(46, 14, p), 33, 'left'], [14, lerp(33, 42, p), 'down']][leg];
    for (let i = 1; i < 4; i++) if (p * 32 > i * 6 && (leg === 0 || leg === 2)) d.rect(x - (leg ? -1 : 1) * i * 6, y, 2, 1, WOOD_D);
    d.who(me, 'walk', dir, t * 8, x, y);
  } },
  // 顺着地上的光带走
  follow: { still: 1.2, draw(d, t, me) {
    d.grass(); d.prop('tree_oak_b', 4, 22); d.prop('deco_flower_c', 26, 14); d.prop('bush', 60, 43); d.prop('deco_grass_a', 30, 43);
    const path = (f) => { const x = lerp(-4, 52, f); return [x, 37 - 14 * (0.5 - 0.5 * Math.cos(Math.max(0, Math.min(1, (f - 0.25) / 0.6)) * Math.PI))]; };
    band(d, path, t);
    d.fx('cursor_tile_' + (beat(t, 2) % 2), 44, 15);
    const f = seq(t, 3.2) / 3.2, [x, y] = path(Math.min(0.9, f * 1.05));
    d.who(me, f < 0.86 ? 'walk' : 'idle', 'right', t * 8, x, y + 2);
  } },
  // 光带通到镇门外头
  leave: { still: 1.4, draw(d, t, me) {
    d.grass(0, 48, 0, 40); d.floor(['forest_15_a', 'forest_15_b', 'forest_15_c'], 40, 0); d.floor(['dirt_15_a', 'dirt_15_b'], 0, 28, 64, 42);
    d.prop('tree_pine', 60, 26); d.prop('bush', 6, 24); d.prop('fence_h', 14, 26);
    const path = (f) => [lerp(-4, 68, f), 38]; band(d, path, t);
    const f = seq(t, 3.4) / 3.4, x = lerp(2, 62, f);
    d.prop('gate_wild', 38, 33);
    d.who(me, 'walk', 'right', t * 8, x, 42);
  } },
  // 锄头落下去，草皮翻成土
  hoe: { still: 0.75, draw(d, t, me) {
    d.grass(); d.prop('fence_h', 8, 14); d.prop('fence_h', 24, 14); d.prop('deco_flower_a', 58, 16);
    const c = seq(t, 2.8), hit = seq(t, 0.7) > 0.35, n = Math.floor(c / 0.7), soil = c >= 1.05;
    d.put('terrain', 'soil_dry', 16, 27, { a: 0.9 }); if (soil) d.put('terrain', 'soil_dry', 32, 27);
    if (n < 3) { d.who(me, 'use', 'right', hit ? 1 : 0, 20, 40); d.item('hoe', hit ? 28 : 24, hit ? 24 : 9, hit ? { rot: 1 } : null); if (hit) { d.fx('dust_' + (beat(t, 8) % 3), 34, 30); d.fx('dust_' + ((beat(t, 8) + 1) % 3), 42, 33); } }
    else { d.who(me, 'idle', 'right', t * 2, 20, 40); d.item('hoe', 24, 18); d.fx('sparkle_' + (beat(t, 6) % 3), 32, 24); }
  } },
  // 撒一把种子，冒出小苗
  sow: { still: 1.9, draw(d, t, me) {
    d.grass(); d.prop('fence_h', 8, 14); d.prop('fence_h', 24, 14); d.prop('deco_flower_b', 58, 16);
    d.put('terrain', 'soil_dry', 16, 27); d.put('terrain', 'soil_dry', 32, 27); d.put('terrain', 'soil_dry', 48, 27);
    const c = seq(t, 2.8), up = c > 1.5;
    d.who(me, c < 1.4 ? 'use' : 'idle', 'right', c < 1.4 ? beat(t, 4) % 2 : t * 2, 20, 40);
    if (!up) { d.item('seed_turnip', 24, 14 - (beat(t, 4) % 2)); for (let k = 0; k < 5; k++) { const p = seq(c * 1.4 + k * 0.2, 1); d.rect(lerp(33, 41 + (k % 3) * 2, p), lerp(22, 35, p) + hop(p, 4), 2, 1, k % 2 ? WOOD_D : CREAM); } }
    else { d.crop('turnip', 1, 32, 26 + Math.round(lerp(3, 0, (c - 1.5) / 0.25))); d.fx('sparkle_' + (beat(t, 6) % 3), 33, 18); }
  } },
  // 水浇下去，干土变深
  pour: { still: 0.9, draw(d, t, me) {
    d.grass(); d.prop('fence_h', 8, 14); d.prop('fence_h', 24, 14); d.prop('deco_flower_a', 58, 16);
    const c = seq(t, 2.8), wet = c > 1.1, grown = c > 1.9;
    d.put('terrain', 'soil_dry', 16, 27); d.put('terrain', wet ? 'soil_wet' : 'soil_dry', 32, 27); d.put('terrain', 'soil_dry', 48, 27);
    d.crop('turnip', grown ? 2 : 1, 32, 26);
    d.who(me, c < 1.9 ? 'use' : 'idle', 'right', c < 1.9 ? 1 : t * 2, 20, 40);
    if (c < 1.9) { d.item('can', 24, 12 + beat(t, 4) % 2); for (let k = 0; k < 4; k++) d.fx('drop_' + ((beat(t, 8) + k) % 3), 33 + k * 4, 24 + ((beat(t, 8) + k * 2) % 6)); }
    else { d.item('can', 24, 20); d.fx('sparkle_' + (beat(t, 6) % 3), 34, 15); }
  } },
  // 熟萝卜拔出来，举过头顶
  reap: { still: 1.6, draw(d, t, me) {
    d.grass(); d.prop('fence_h', 8, 14); d.prop('fence_h', 24, 14); d.prop('deco_flower_b', 58, 16);
    const c = seq(t, 2.8), got = c > 1;
    for (let i = 0; i < 3; i++) d.put('terrain', 'soil_wet', 16 + i * 16, 27);
    if (!got) d.crop('turnip', 4, 32 + (c > 0.6 ? beat(t, 12) % 2 : 0), 26); d.crop('turnip', 4, 48, 26);
    d.who(me, 'use', got ? 'down' : 'right', got ? 0 : c > 0.6 ? 1 : 0, 20, 40);
    if (got) { const p = (c - 1) / 0.4; d.item('turnip', lerp(32, 12, p), lerp(22, 0, p) + hop(p, 6)); if (p > 1) d.fx('sparkle_' + (beat(t, 6) % 3), 22, -2); }
  } },
  // 一样东西递进收购站，铜板跳出来
  sell: { still: 2.1, draw(d, t, me) {
    d.floor(['paving_15_a', 'paving_15_b', 'paving_15_c', 'paving_15_a']);
    d.put('props', 'station', 12, -18); d.prop('crate', 60, 42);
    const c = seq(t, 3.2), p = c / 0.9;
    d.who(me, c < 1 ? 'hold' : 'use', c < 1 ? 'up' : 'down', c < 1 ? t * 2 : 0, 22, 43);
    if (p < 1) d.item('turnip', lerp(16, 36, p), lerp(16, 12, p) + hop(p, 8));
    else for (let i = 0; i < 4; i++) { const q = (c - 1 - i * 0.18) / 0.6; if (q > 0) d.item('coin', q < 1 ? lerp(36, 6 + i * 9, q) : 6 + i * 9, (q < 1 ? lerp(12, 2, q) + hop(q, 8) : 2) - (q > 1 && beat(t + i * 0.2, 3) % 2 ? 1 : 0)); }
  } },
  // 圣诞树下的盒子打开
  gift: { still: 1.5, draw(d, t, me) {
    d.floor(['snow_15_a', 'snow_15_b', 'snow_15_a']); d.prop('tree_snow', 6, 28); d.prop('tree_pine', 60, 26);
    const c = seq(t, 3), open = c > 1.1;
    d.who(me, open ? 'use' : 'idle', open ? 'down' : 'right', open ? 0 : t * 2, 18, 42);
    present(d, 35 + (!open && c > 0.6 ? beat(t, 12) % 2 : 0), 24, open ? (c - 1.1) / 0.35 : 0);
    if (open) { d.fx('sparkle_' + (beat(t, 6) % 3), 28, 8); d.fx('sparkle_' + ((beat(t, 6) + 1) % 3), 50, 12); d.fx('emote_heart', 12, -1); }
    for (let k = 0; k < 7; k++) d.rect((k * 11 + Math.round(Math.sin(t + k) * 2) + 64) % 64, seq(t * 9 + k * 13, 44), k % 3 ? 1 : 2, k % 3 ? 1 : 2, '#FFFFFF');
  } },
  // 草茎搓成线
  spin: { still: 2.4, draw(d, t, me) {
    d.grass(); d.floor(['dirt_15_a', 'dirt_15_b', 'dirt_15_d'], 0, 28); d.prop('house_e', 8, 25); d.prop('crate', 60, 25);
    d.prop('loom', 44, 42);
    const c = seq(t, 3.6), made = c >= 1.9;
    d.who(me, 'use', 'right', made ? 2 : beat(t, 4) % 2, 16, 41);
    if (!made) for (let i = 0; i < 3; i++) { const p = (c - i * 0.45) / 0.8; if (p > 0 && p < 1) d.item('fiber', lerp(14, 38, p), 8 + i * 2 + hop(p, 7)); }
    else { d.bubble(44, 18 + hop((c - 1.9) / 0.35, 3), (x, y) => d.item('thread', x, y), 20, 18); d.fx('sparkle_' + (beat(t, 5) % 3), 52, 1); }
  } },
  // 砍树
  chop: { still: 0.4, draw(d, t, me) {
    d.floor(['forest_15_a', 'forest_15_b', 'forest_15_a', 'forest_15_c']); d.prop('tree_pine', 4, 24); d.prop('mushroom_big', 60, 40);
    const c = seq(t, 3), hit = seq(t, 0.6) > 0.3, done = c >= 1.8;
    d.prop('tree_oak_a', 46 + (!done && hit && seq(t, 0.6) < 0.4 ? 1 : 0), 40);
    d.who(me, 'use', 'right', done ? 2 : hit ? 1 : 0, 18, 41);
    if (!done) { d.item('axe', hit ? 25 : 22, hit ? 23 : 8, hit ? { rot: 1 } : null); if (hit) d.put('combat', 'hit_' + Math.min(2, beat(seq(t, 0.6) - 0.3, 9)), 32, 24); }
    else { const p = (c - 1.8) / 0.5; d.item('wood', 28, 22 + hop(p, 12)); d.item('wood', 38, 26 + hop(p - 0.2, 10)); if (p > 1) d.fx('sparkle_' + (beat(t, 6) % 3), 30, 14); }
  } },
  // 走到熟了的地里：小人走过去，萝卜在等着
  stroll: { still: 1.5, draw(d, t, me) {
    d.grass(); d.floor(['dirt_15_a', 'dirt_15_b', 'dirt_15_d'], 0, 28, 26); d.prop('fence_h', 8, 14); d.prop('fence_h', 24, 14); d.prop('deco_flower_a', 58, 14);
    for (let i = 0; i < 2; i++) { d.put('terrain', 'soil_wet', 28 + i * 16, 27); d.crop('turnip', 4, 28 + i * 16, 26 - (beat(t, 3) % 4 === i ? 1 : 0)); }
    const c = seq(t, 2.6), x = lerp(-4, 18, c / 1.5);
    d.who(me, c < 1.5 ? 'walk' : 'idle', 'right', c < 1.5 ? t * 8 : t * 2, x, 40);
    if (c > 1.6) { d.fx('sparkle_' + (beat(t, 6) % 3), 30, 14); d.fx('sparkle_' + ((beat(t, 6) + 1) % 3), 46, 16); }
  } },
  // 门口窝里的蛋：摸一摸，冒小心心
  pat: { still: 1.6, draw(d, t, me) {
    d.grass(); d.floor(['dirt_15_a', 'dirt_15_b', 'dirt_15_d'], 0, 32); d.prop('house_b', 14, 26); d.prop('fence_h', 44, 20); d.prop('fence_h', 58, 20); d.prop('deco_flower_b', 60, 43);
    const c = seq(t, 3), rub = at(c, 0.7, 2.1), wob = rub ? (beat(t, 6) % 2 ? 1 : -1) : 0;
    d.shadow(43, 40, 16);
    d.pix('egg', 35 + wob, 19 + (c > 2.1 && c < 2.3 ? -2 : 0)); d.pix('nest', 35, 25);
    d.who(me, rub ? 'use' : 'idle', 'right', rub ? 1 : t * 2, 22, 41);
    if (c > 1) { const p = (c - 1) / 1.4; d.fx('emote_heart', 36, lerp(8, -1, p)); if (c > 1.5) d.icon('heart', 48, lerp(16, 5, (c - 1.5) / 1.2)); }
  } },
  // 敲一下，镇上的人都跑过来
  bell: { still: 2.3, draw(d, t, me) {
    d.floor(['paving_15_a', 'paving_15_b', 'paving_15_c', 'paving_15_a']); d.prop('flag_line', 48, 12);
    const c = seq(t, 3.8), ring = c > 0.5, sw = ring && c < 3 ? [0, 1, 2, 1, 0, -1, -2, -1][beat(c, 12) % 8] : 0;
    // 架子：两根柱子一根梁，钟挂在中间，底下露着，人站在右边拉
    d.shadow(15, 39, 30);
    for (const x of [1, 25]) { d.rect(x, 5, 5, 35, INK); d.rect(x + 1, 6, 3, 33, WOOD); d.rect(x + 1, 6, 1, 33, WOOD_L); }
    d.rect(-2, 2, 35, 6, INK); d.rect(-1, 3, 33, 4, WOOD); d.rect(-1, 3, 33, 1, WOOD_L);
    d.pix('bell', 7 + sw, 9);
    if (ring && c < 3) for (let i = 0; i < 2; i++) { const q = seq(c * 1.6 + i / 2, 1), r = Math.round(9 + q * 8), k = 'rgba(255,241,168,' + (1 - q * 0.8).toFixed(2) + ')'; for (let y = -3; y < 4; y++) { const e = Math.abs(y) > 1 ? 1 : 0; d.rect(15 - r + e, 17 + y, 1, 1, k); d.rect(15 + r - e, 17 + y, 1, 1, k); } }
    const f = (c - 0.9) / 1.1;
    if (f > 0) { d.who(PALS[1], f < 1 ? 'walk' : 'use', f < 1 ? 'left' : 'down', f < 1 ? t * 8 : 0, lerp(78, 44, f), 30); d.who(PALS[0], f < 1 ? 'walk' : 'use', f < 1 ? 'left' : 'down', f < 1 ? t * 8 + 2 : 0, lerp(84, 55, (c - 1.1) / 1.2), 42); }
    d.who(me, c < 0.9 ? 'use' : 'idle', c < 0.9 ? 'left' : 'down', c < 0.9 ? (c > 0.4 ? 1 : 0) : t * 2, 33, 42);
  } },
  // 从家门口骑出去，一路按铃
  bike: { still: 1.5, draw(d, t, me) {
    d.grass(0, 32); d.floor(['dirt_15_a', 'dirt_15_b', 'dirt_15_d'], 0, 28);
    const go = seq(t * 26, 144), side = (x, f) => d.prop(f, x, 27);
    for (let i = 0; i < 2; i++) { const o = i * 144 - go; side(18 + o, 'house_c'); side(48 + o, 'fence_h'); side(64 + o, 'fence_h'); side(86 + o, 'lamp'); side(108 + o, 'deco_flower_a'); side(126 + o, 'fence_h'); }
    d.ride(me, 'right', t * 7, 30, 41);
    for (let i = 0; i < 2; i++) { const p = seq(t * 2 + i / 2, 1); d.rect(15 - p * 9, 40 - p * 3, 2, 2, 'rgba(255,244,223,' + (0.8 - p * 0.8).toFixed(2) + ')'); }
    const c = seq(t, 2.4); if (c > 1.2 && c < 1.9) for (let i = 0; i < 3; i++) { const r = 3 + i * 3 + beat(c, 10) % 2, a = 'rgba(255,241,168,' + (1 - i * 0.28).toFixed(2) + ')'; for (let y = -2 - i; y <= 2 + i; y++) d.rect(46 + r - Math.round(y * y / (4 + i * 3)), 17 + y, 1, 1, a); }
  } },
  // 镜子前面换一身：衣服、头发一下一个样
  look: { still: 0.4, draw(d, t, me) {
    for (let x = 0; x < 64; x += 16) d.put('terrain', x === 48 ? 'wall_in_window' : 'wall_in', x, 0);
    d.floor(['floor_wood', 'floor_wood_b'], 0, 16); d.put('props', 'f_rug', 16, 24, null); d.prop('f_wardrobe', 10, 30); d.prop('f_plant', 58, 29);
    const n = beat(t, 0.8), p = seq(t, 1.25), set = [me, { ...me, hair: (me.hair + 3) % 8, shirt: 1 }, { ...me, hairStyle: (me.hairStyle + 1) % 4, shirt: 2, pants: 1 }, { ...me, hair: (me.hair + 5) % 8, hairStyle: (me.hairStyle + 2) % 4, shirt: 0, pants: 2 }];
    d.who(set[n % 4], p < 0.3 ? 'use' : 'idle', 'down', p < 0.3 ? 0 : t * 2, 32, 41 + (p < 0.12 ? -1 : 0));
    if (p < 0.55) { d.fx('sparkle_' + (beat(p, 6) % 3), 15, 12); d.fx('sparkle_' + ((beat(p, 6) + 1) % 3), 35, 18); }
  } },
  // 领奖台
  contest: { still: 0.6, draw(d, t, me) {
    d.rect(0, 0, 64, 20, '#A8DCFF'); d.grass(18);
    d.prop('flag_line', 16, 15); d.prop('flag_line', 60, 15);
    const box = (x, y, w, c, n) => { d.rect(x, y, w, 44 - y, INK); d.rect(x + 1, y + 1, w - 2, 43 - y, c); d.rect(x + 1, y + 1, w - 2, 2, CREAM); digit(d, n, x + Math.floor(w / 2) - 1, y + 5); };
    box(1, 38, 20, '#C9D3DE', 2); box(43, 40, 20, WOOD_L, 3);
    d.who(PALS[1], 'idle', 'down', t * 2 + 1, 11, 39); d.who(PALS[0], 'idle', 'down', t * 2, 53, 41);
    box(21, 34, 22, GOLD, 1);
    d.who(me, 'use', 'down', 0, 32, 35 + (beat(t, 3) % 2 ? -1 : 0));
    d.icon('trophy', 41, 2 + (beat(t, 3) % 2 ? -1 : 0));
    for (let i = 0; i < 8; i++) d.rect((i * 9 + 3) % 64, seq(t * 14 + i * 9, 40), 2, 2, ['#D9483B', GOLD, GREEN, '#57A0D3', '#8A6FB0'][i % 5]);
  } },
};

const ENV = ['################', '#cccccccccccccc#', '##cccccccccccc##', '#c##cccccccc##c#', '#ccc##cccc##ccc#', '#ccccc#rr#ccccc#', '#cccc#rRrr#cccc#', '#ccc#crrrrc#ccc#', '#cc#cccrrccc#cc#', '#c#cccccccccc#c#', '#dddddddddddddd#', '################'];
const ENV_COL = { '#': INK, c: CREAM, d: SHADE, r: '#D9483B', R: '#F58A6E' };
function envelope(d, x, y) { x = Math.round(x); y = Math.round(y); ENV.forEach((row, j) => { for (let i = 0; i < row.length; i++) d.rect(x + i, y + j, 1, 1, ENV_COL[row[i]]); }); }
/* 地上的光带：path(0..1) → [x, y]，一段段亮光往前流（颜色跟 world/trail.js 一样） */
function band(d, path, t) {
  const at2 = []; for (let i = 0; i <= 90; i++) { const [x, y] = path(i / 90); at2.push([Math.round(x), Math.round(y)]); }
  for (const [x, y] of at2) d.rect(x - 1, y - 3, 3, 7, 'rgba(240,165,60,.10)');
  for (const [x, y] of at2) d.rect(x, y - 2, 1, 5, '#E58B2E');
  at2.forEach(([x, y], i) => { const w = seq(i / 90 * 3 - t * 1.4, 1); d.rect(x, y - 1, 1, 3, w > 0.72 ? '#FFF6DC' : w > 0.45 ? '#FFD977' : '#FFC247'); });
}
/* 礼物盒 18×16，盖子能掀开：k = 0 盖着，1 掀开了 */
function present(d, x, y, k) {
  const up = Math.round(lerp(0, 9, k)), side = Math.round(lerp(0, 5, k));
  d.rect(x - 1, y + 17, 20, 1, 'rgba(43,34,40,.28)');
  d.rect(x, y + 5, 18, 12, INK); d.rect(x + 1, y + 5, 16, 11, '#D9483B'); d.rect(x + 1, y + 14, 16, 2, '#A83429'); d.rect(x + 7, y + 5, 4, 11, GOLD); d.rect(x + 10, y + 5, 1, 11, ORANGE);
  if (k > 0) { d.rect(x + 2, y + 5, 14, 2, '#6B2A30'); for (let i = 0; i < 5; i++) d.rect(x + 3 + i * 3, y + 3 - ((i * 3) % 5) - Math.round(k * 2), 1, 3, i % 2 ? GOLD : '#FFF1A8'); }
  const lx = x - 1 + side, ly = y - up;
  d.rect(lx, ly + 1, 20, 6, INK); d.rect(lx + 1, ly + 2, 18, 4, '#E8604F'); d.rect(lx + 1, ly + 5, 18, 1, '#C23C30'); d.rect(lx + 8, ly + 2, 4, 4, GOLD);
  d.rect(lx + 4, ly - 2, 5, 4, INK); d.rect(lx + 11, ly - 2, 5, 4, INK); d.rect(lx + 5, ly - 1, 3, 2, GOLD); d.rect(lx + 12, ly - 1, 3, 2, GOLD); d.rect(lx + 9, ly - 1, 2, 3, ORANGE);
}
// 镐子（图集里没有，就地画）：r=0 举着，r=1 砸下去
const PICK = ['..#####...', '.#gGGgg##.', '#gg##hgGg#', '###..#hhg#', '....#k#gg#', '...#kh##g#', '..#kh#.#g#', '.#kh#...##', '#kh#......', '##........'];
const PICK_COL = { '#': INK, g: '#8C97A8', G: '#C9D3DE', h: WOOD_D, k: WOOD_L };
function pick(d, x, y, r) { const n = PICK.length; PICK.forEach((row, j) => { for (let i = 0; i < row.length; i++) { const c = PICK_COL[row[i]]; if (!c) continue; if (r) d.rect(x + n - 1 - j, y + i, 1, 1, c); else d.rect(x + i, y + j, 1, 1, c); } }); }
const DIG = { 1: ['.#', '##', '.#', '.#', '.#'], 2: ['###', '..#', '###', '#..', '###'], 3: ['###', '..#', '###', '..#', '###'] };
function digit(d, n, x, y) { DIG[n].forEach((row, j) => { for (let i = 0; i < row.length; i++) if (row[i] === '#') d.rect(x + i, y + j, 1, 1, INK); }); }

/* 一天：一条长画，五块地从左到右正好是五步；主角从头走到尾，走到哪块就做哪件事。 */
export const DAY_STOPS = [30, 86, 142, 198, 254]; // 五步的中点（画里的横坐标），下面的小字对着它
const DAY_TOOLS = ['hoe', 'seed_turnip', 'can', 'turnip', 'coin'];
const DAY = { still: 8.2, draw(d, t, me) {
  d.grass();
  for (let x = 0; x < DAY_W; x += 16) d.put('terrain', x % 48 === 0 ? 'dirt_15_b' : 'dirt_15_a', x, 32, { h: 12 });
  for (let x = 0; x < DAY_W; x += 1) { d.rect(x, 31 + ((x * 7) % 11 < 5 ? 1 : 0), 1, 1, '#5BA85A'); d.rect(x, 44 - ((x * 5) % 13 < 6 ? 1 : 0), 1, 1, '#A8784A'); }
  const back = [['tree_oak_a', 6], ['house_a', 48], ['bush', 80], ['tree_oak_b', 104], ['well', 132], ['bush_berry', 156], ['house_b', 188], ['tree_oak_a', 222]];
  for (const [n, x] of back) d.prop(n, x, 31);
  for (const [n, x, y] of [['deco_flower_a', 12, 62], ['deco_flower_b', 60, 58], ['deco_grass_a', 116, 63], ['deco_flower_c', 172, 60], ['deco_grass_b', 226, 62], ['fence_h', 28, 30]]) if (n !== 'fence_h') d.prop(n, x, y);
  d.put('props', 'station', DAY_W - 60, -14, { h: 48 });
  // 走到第几步：每步 2.4 秒，前 0.9 秒走路
  const c = seq(t, 13), step = Math.min(5, Math.floor(c / 2.4)), p = c - step * 2.4;
  const from = step === 0 ? -14 : DAY_STOPS[step - 1], goal = step < 5 ? DAY_STOPS[step] : DAY_W + 16;
  const walking = p < 0.9 || step === 5, x = lerp(from, goal, p / 0.9), did = (i) => step > i || (step === i && p > 1.6);
  // 五块地：没锄 → 锄好；撒种；干土变湿；熟萝卜；一筐
  DAY_STOPS.forEach((cx, i) => {
    if (i === 4) return;
    for (let k = -1; k < 1; k++) {
      const x0 = cx + k * 16;
      if (i === 0 && !did(0)) { d.prop('deco_grass_a', x0 + 8, 58); continue; }
      d.put('terrain', i === 2 ? (did(2) ? 'soil_wet' : 'soil_dry') : i === 3 ? 'soil_wet' : 'soil_dry', x0, 47);
      if (i === 1 && did(1)) d.crop('turnip', 0, x0, 46);
      if (i === 2) d.crop('turnip', did(2) ? 3 : 2, x0, 46);
      if (i === 3 && !(did(3))) d.crop('turnip', 4, x0, 46);
    }
  });
  d.prop('crate', 270, 62); if (did(4)) { d.item('turnip', 262, 36); d.item('turnip', 268, 40); }
  const act = step < 5 && !walking;
  d.who(me, walking ? 'walk' : 'use', walking ? 'right' : 'down', walking ? t * 8 : beat(p, 5) % 2 ? 1 : 0, x, 45);
  if (act) {
    if (step === 0) { d.item('hoe', x + 6, beat(p, 5) % 2 ? 34 : 22, beat(p, 5) % 2 ? { rot: 1 } : null); if (p > 1.4) d.fx('dust_' + (beat(p, 6) % 3), x - 6, 44); }
    if (step === 1) for (let k = 0; k < 4; k++) d.rect(x - 10 + k * 6, 40 + (beat(p, 8) * 2 + k * 3) % 10, 1, 2, WOOD_D);
    if (step === 2) { d.item('can', x + 6, 26, { flip: false }); for (let k = 0; k < 4; k++) d.fx('drop_' + ((beat(p, 8) + k) % 3), x - 12 + k * 7, 42 + (beat(p, 8) + k * 2) % 5); }
    if (step === 3 && p > 1.6) d.item('turnip', x - 8, lerp(38, 0, (p - 1.6) / 0.4));
    if (step === 4) { const q = (p - 0.9) / 0.8; d.item('coin', x - 8, lerp(24, -1, q)); }
  }
  // 每一步头上一个气泡：现在做的这一步是黄油色
  DAY_STOPS.forEach((cx, i) => { if (step === i && !walking && i >= 3 && p > 1.5) return; d.bubble(cx + (i === 4 ? -14 : 14), 22, (bx, by) => d.item(DAY_TOOLS[i], bx, by), 20, 18, step === i ? '#FFE9BF' : CREAM); });
} };

// ---------------------------------------------------------------- 小剧场：一只钟带着所有画走
export function createScenes(game) {
  const live = new Set();
  let timer = 0, sheets = null, t0 = 0, stopped = false;
  const calm = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
  const me = () => (game.state && game.state.look) || {};

  function paint(c, t) {
    const { cv, def, W, H } = c, g = cv.getContext && cv.getContext('2d');
    if (!g) return;
    g.setTransform(1, 0, 0, 1, 0, 0); g.imageSmoothingEnabled = false;
    g.clearRect(0, 0, W + 2, H + 2);
    g.fillStyle = PAPER; g.fillRect(1, 1, W, H);
    if (sheets) {
      g.save(); g.beginPath(); g.rect(1, 1, W, H); g.clip(); g.translate(1, 1);
      try { def.draw(new Brush(g, sheets, game, W, H), t, me()); } catch (e) { /* 少一张图就少画一样，不影响玩 */ }
      g.restore();
    }
    // 一圈墨线，四个角各少一个点
    g.fillStyle = INK; g.fillRect(1, 0, W, 1); g.fillRect(1, H + 1, W, 1); g.fillRect(0, 1, 1, H); g.fillRect(W + 1, 1, 1, H);
    for (const [x, y] of [[1, 1], [W, 1], [1, H], [W, H]]) g.fillRect(x, y, 1, 1);
  }
  function tick() {
    const t = (performance.now() - t0) / 1000;
    for (const c of live) { if (!c.cv.isConnected) { if (c.seen) live.delete(c); continue; } c.seen = true; paint(c, calm ? c.def.still : t + c.shift); }
    if (!live.size && timer) { clearInterval(timer); timer = 0; }
  }
  function run() { if (stopped || timer) return; t0 = t0 || performance.now(); timer = setInterval(tick, calm ? 1000 : 110); }

  return {
    /** 要一张画。id：'day' 或上面 SCENES 的名字；k：一个像素点占几个 --u */
    canvas(id, k = 1, cls) {
      const def = id === 'day' ? DAY : SCENES[id];
      const W = id === 'day' ? DAY_W : SCENE_W, H = id === 'day' ? DAY_H : SCENE_H;
      const cv = h('canvas', { class: ['tn-v-pic', cls], width: W + 2, height: H + 2, 'aria-hidden': 'true', style: { width: 'calc(' + (W + 2) * k + ' * var(--u))', height: 'calc(' + (H + 2) * k + ' * var(--u))' } });
      if (!def) return cv;
      const c = { cv, def, W, H, seen: false, shift: def.still }; // 从好看的那一帧开始动
      live.add(c); paint(c, def.still);
      loadAll().then((s) => { sheets = s; paint(c, def.still); run(); });
      return cv;
    },
    /** 图集里的一帧，单独一张不动的小图（鱼漂、矿石这些别的图标里没有的） */
    sprite(sheet, name, k = 2) {
      const cv = h('canvas', { class: 'tn-v-pspr', width: 16, height: 16, 'aria-hidden': 'true' });
      loadAll().then((s) => {
        const sh = s[sheet], f = sh && sh.f[name];
        if (!f || !cv.getContext) return;
        cv.width = f.w; cv.height = f.h; const g = cv.getContext('2d'); if (!g) return;
        cv.style.width = 'calc(' + f.w * k + ' * var(--u))'; cv.style.height = 'calc(' + f.h * k + ' * var(--u))';
        g.imageSmoothingEnabled = false; g.drawImage(sh.img, f.x, f.y, f.w, f.h, 0, 0, f.w, f.h);
      });
      return cv;
    },
    stop() { stopped = true; live.clear(); if (timer) { clearInterval(timer); timer = 0; } },
  };
}
