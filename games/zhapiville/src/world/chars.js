/* 人物：主角和别的真人玩家都用同一张底图 chars.png，按每个人的外观（肤色、发色、发型、上衣、裤子）
   在画布上现拼一张自己的贴图：先画身体，再把发型盖到头上，最后把底图里的“标记色”换成这个人的颜色。
   同一种外观只拼一次。

   chars.json（art/hero/build.py 生成）：
     frames   每种发型 × 每顶帽子一整套帧，名字是 h<发型>t<帽子>/<动作>_<方向>_<序号>，方向只有 down / up / side（朝左 = side 左右翻转）
     anims    idle_* walk_* use_* hold_*（帧名不带发型前缀）
     styles   发型个数
     swap     { skin: [底图里的几个色号], hair: [...], shirt: [...], pants: [...] }
     palettes { skin: [[每个色号换成什么] × 可选数], hair: [...], shirt: [...], pants: [...] } */
import { THREE } from '../engine/gfx.js';

/* 脚上的鞋：底图里两只脚只用这两个颜色（别处没有），穿了跑鞋就按档换掉 [亮, 暗]。0 = 平常的棕鞋 */
const SHOE_FROM = ['#7E5131', '#4A3020'];
const SHOE_TO = [null, ['#FFD9A0', '#C48E3C'], ['#FFB877', '#C46F2A'], ['#DCE6F0', '#8D97A8'], ['#FFF4C2', '#F0B431']];

const hex = (s) => { const n = parseInt(s.slice(1), 16); return [(n >> 16) & 255, (n >> 8) & 255, n & 255]; };
const clampIdx = (v, n) => { v = v | 0; return n > 0 ? ((v % n) + n) % n : 0; };

/* extra：另外画的帽子（圣诞帽），一顶一张图，json 里的 hat 写着是几号；颜色和底图用同一套标记色 */
export function createCharFactory(atlas, extra = []) {
  const cache = new Map();
  const meta = atlas && !atlas.missing ? atlas : null;
  const raw = meta && meta.image ? meta.raw || {} : {};
  const own = new Map(extra.filter((a) => a && !a.missing && a.image && Number.isInteger((a.raw || {}).hat)).map((a) => [a.raw.hat, a]));
  const hatOf = (look) => { const h = look && look.hat; return Number.isInteger(h) && h >= 0 && (h < (raw.hats || 0) || own.has(h)) ? h : -1; };
  function lookKey(look) { look = look || {}; return [look.skin | 0, look.hair | 0, look.hairStyle | 0, look.shirt | 0, look.pants | 0, hatOf(look), look.shoe | 0].join('.'); }

  /* 这个人的标记色各换成什么（24 位整数 → [r, g, b]）。骑车的那套图也用它（world/bike-art.js） */
  function swapOf(look) {
    const map = new Map(); if (!raw.swap || !raw.palettes) return map;
    for (const part of ['skin', 'hair', 'shirt', 'pants']) {
      const from = raw.swap[part], sets = raw.palettes[part]; if (!from || !sets || !sets.length) continue;
      const to = sets[clampIdx(look && look[part], sets.length)];
      from.forEach((c, i) => { const a = hex(c), b = hex(to[i] || c); map.set((a[0] << 16) | (a[1] << 8) | a[2], b); });
    }
    const shoe = SHOE_TO[look && look.shoe | 0];
    if (shoe) SHOE_FROM.forEach((c, i) => { const a = hex(c); map.set((a[0] << 16) | (a[1] << 8) | a[2], hex(shoe[i])); });
    return map;
  }

  function build(look) {
    const key = lookKey(look);
    if (cache.has(key)) return cache.get(key);
    if (!meta) { cache.set(key, null); return null; }
    const src = own.get(hatOf(look)) || meta, W = src.image.width, H = src.image.height;
    const cv = document.createElement('canvas'); cv.width = W; cv.height = H;
    const g = cv.getContext('2d', { willReadFrequently: true });
    g.imageSmoothingEnabled = false;
    g.drawImage(src.image, 0, 0);
    /* 换色 */
    if (raw.swap && raw.palettes) {
      const map = swapOf(look);
      const im = g.getImageData(0, 0, W, H), d = im.data;
      for (let i = 0; i < d.length; i += 4) { if (d[i + 3] < 128) continue; const b = map.get((d[i] << 16) | (d[i + 1] << 8) | d[i + 2]); if (b) { d[i] = b[0]; d[i + 1] = b[1]; d[i + 2] = b[2]; } }
      g.putImageData(im, 0, 0);
    }
    const t = new THREE.CanvasTexture(cv);
    t.magFilter = THREE.NearestFilter; t.minFilter = THREE.NearestFilter; t.generateMipmaps = false; t.flipY = false; t.colorSpace = THREE.SRGBColorSpace; t.needsUpdate = true;
    /* 底图里每种发型 × 每顶帽子一整套帧，帧名 h<发型>t<帽子>/<动作>_<方向>_<序号>（帽子 n = 不戴）；这里只留这个人的那一套，去掉前缀 */
    const hk = hatOf(look);
    const prefix = 'h' + clampIdx(look && look.hairStyle, raw.styles || 1) + 't' + (hk < 0 ? 'n' : hk) + '/';
    const mine = { name: 'chars#' + key, texture: t, image: cv, frames: {}, anims: meta.anims };
    for (const name in src.frames) if (name.startsWith(prefix)) mine.frames[name.slice(prefix.length)] = Object.assign({}, src.frames[name], { atlas: mine, key: name.slice(prefix.length) });
    cache.set(key, mine);
    return mine;
  }
  return { build, lookKey, swapOf, ready: !!meta, canvasFor(look) { const a = build(look); return a ? a.image : null; }, meta };
}

const SIDE = { left: 'side', right: 'side', up: 'up', down: 'down' };

/* 一个会动的人。x、y 是脚底的世界像素。 */
export class Actor {
  constructor(factory, look, name) {
    this.factory = factory; this.setLook(look);
    this.name = name || ''; this.x = 0; this.y = 0; this.dir = 'down';
    this.anim = 'idle'; this.t = Math.random() * 10; this.lock = 0; this.emote = null; this.emoteT = 0; this.emoteN = 0; this.moving = false;
    this.rate = 1; this.stepT = 0; this.stepN = 0;      /* 腿迈多快（跑起来大于 1）；离下一步还有多久、迈了几步（脚后跟的尘土用） */
  }
  setLook(look) { this.look = look || {}; this.sheet = this.factory.build(this.look); }
  /* 播一次动作（锄地、浇水、采东西），期间不能走 */
  play(anim, ms = 320) { this.anim = anim; this.t = 0; this.lock = ms / 1000; }
  /* 头顶冒一个小图标。emoteN 每冒一次加一（世界靠它知道“又冒了一次”，好报给别的玩家） */
  say(emote, sec = 1.6) { this.emote = emote; this.emoteT = sec; this.emoteN++; }
  update(dt) {
    this.t += this.moving && this.lock <= 0 && this.anim !== 'hold' ? dt * this.rate : dt;
    if (this.lock > 0) { this.lock -= dt; if (this.lock <= 0 && this.anim !== 'hold') this.anim = 'idle'; }
    else if (this.anim !== 'hold') this.anim = this.moving ? 'walk' : 'idle';
    if (this.emoteT > 0) { this.emoteT -= dt; if (this.emoteT <= 0) this.emote = null; }
  }
  frame() {
    if (!this.sheet) return null;
    const a = this.sheet.anims[this.anim + '_' + SIDE[this.dir]] || this.sheet.anims['idle_' + SIDE[this.dir]];
    if (!a) return null;
    const loop = this.anim === 'walk' || this.anim === 'idle' || this.anim === 'hold';
    let i = Math.floor(this.t * (a.fps || 6));
    i = loop ? i % a.frames.length : Math.min(i, a.frames.length - 1);
    return this.sheet.frames[a.frames[i]] || null;
  }
}
