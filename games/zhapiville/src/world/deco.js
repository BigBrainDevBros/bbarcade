/* 牌子和节日装饰（浏览器这一半）：
   - 把 deco-art.js 画出来的像素放进一张运行时图集，和别的图集一样给场景用；
   - 牌子上的中文字画不进像素画布（画布分辨率就是美术像素），所以字用一层 DOM（#signs）跟着镜头摆；
   - 圣诞（town-config.js 里 window.TOWN_XMAS）：地上薄雪、屋顶积雪、屋檐彩灯一闪一闪、飘雪（#snow）、晚上树和灯的暖光（#glow）。
   对外：createDeco(gfx, art, { xmas }) → { decorate(map), setHomes(scene, bySlot, mySlot, atHome), tick(dt, cur), draw(cur, player, hour) } */
import { THREE } from '../engine/gfx.js';
import { buildDecoAtlas, decorateMap, homeSign, snowTerrain, snowCaps, twinkle } from './deco-art.js';

const FONT = '"PingFang SC", "Hiragino Sans GB", "Microsoft YaHei", "Noto Sans CJK SC", system-ui, sans-serif';
const MIN_FONT = 12;   /* 有的浏览器（尤其中文环境）有最小字号，字比这个小时先按 12 排版再缩小 */

function toCanvas(image) {
  const c = document.createElement('canvas'); c.width = image.width; c.height = image.height;
  c.getContext('2d').drawImage(image, 0, 0);
  return c;
}
/* 和 gfx.js 里 texFrom 一样的设置：最近邻、不要 mipmap、不翻转 */
function canvasTexture(c) {
  const t = new THREE.Texture(c);
  t.magFilter = THREE.NearestFilter; t.minFilter = THREE.NearestFilter;
  t.generateMipmaps = false; t.flipY = false; t.colorSpace = THREE.SRGBColorSpace;
  t.premultiplyAlpha = false; t.needsUpdate = true;
  return t;
}
/* 把一张已加载的图集换成处理过的像素（积雪） */
function reprocess(atlas, fn) {
  if (!atlas || atlas.missing || !atlas.image) return;
  const c = toCanvas(atlas.image), g = c.getContext('2d');
  const data = g.getImageData(0, 0, c.width, c.height);
  fn(data);
  g.putImageData(data, 0, 0);
  atlas.texture.image = c; atlas.texture.needsUpdate = true;
}
/* 晚上有多“黑”：0 白天 … 1 深夜（和 index.js 的天色表对得上） */
function nightOf(h) {
  if (h >= 19.6 || h < 4.5) return 1;
  if (h >= 18.2) return (h - 18.2) / 1.4;
  if (h < 6) return 1 - (h - 4.5) / 1.5;
  return 0;
}

/* 外面包一层：图集读不出像素（跨域、显卡出错）时整个装饰关掉，别把游戏带崩 */
export function createDeco(gfx, art, opts) {
  try { return makeDeco(gfx, art, opts || {}); }
  catch (e) { console.warn('[deco] 装饰没开：' + (e && e.message)); return { decorate: (m) => m, setHomes() {}, tick() {}, draw() {} }; }
}
/* 屋里也有一块木牌（留言本）。屋外的盖了雪，屋里的先留一份没下雪的（maps.js 的 homeMap 用 sign_indoor） */
function keepIndoorSign(art, pc, f) {
  if (!f) return;
  const c = document.createElement('canvas'); c.width = f.w; c.height = f.h;
  c.getContext('2d').drawImage(pc, f.x, f.y, f.w, f.h, 0, 0, f.w, f.h);
  const atlas = { name: 'indoor', texture: canvasTexture(c), image: c, size: [f.w, f.h], frames: {}, anims: {} };
  atlas.frames.sign_indoor = Object.assign({}, f, { x: 0, y: 0, atlas, name: 'sign_indoor' });
  art.atlases.push(atlas); art.byName.indoor = atlas;
}
function makeDeco(gfx, art, { xmas = false } = {}) {
  const props = art.byName.props;
  const noop = { decorate: (m) => m, setHomes() {}, tick() {}, draw() {} };
  if (!props || props.missing || !props.image) return noop;

  /* 字有多宽：用和 DOM 一样的字体量（量的时候放大十倍，免得小字号取整） */
  const mctx = document.createElement('canvas').getContext('2d');
  const measure = (text, size) => { mctx.font = '800 ' + size * 10 + 'px ' + FONT; return mctx.measureText(text).width / 10; };

  /* ---------- 图集 ---------- */
  const pc = toCanvas(props.image), pg = pc.getContext('2d');
  const pdata = pg.getImageData(0, 0, pc.width, pc.height);
  let d;
  try { d = buildDecoAtlas({ props: { img: pdata, frames: props.frames }, xmas, measure }); }
  catch (e) { console.warn('[deco] 牌子没画出来：' + e.message); return noop; }
  if (xmas) {
    keepIndoorSign(art, pc, props.frames.plot_sign);
    snowCaps(pdata, props.frames); pg.putImageData(pdata, 0, 0);
    props.texture.image = pc; props.texture.needsUpdate = true;
    reprocess(art.byName.terrain, (img) => snowTerrain(img, art.byName.terrain.frames));
    /* 矿石顶上、蘑菇怪的帽子上也落一层雪（史莱姆戴的圣诞帽是画好的，在 combat 图集里） */
    const cb = art.byName.combat;
    if (cb && !cb.missing) { try { reprocess(cb, (img) => snowCaps(img, cb.frames, (n) => /^(ore_(copper|iron|gold)$|shroom_(idle|walk)_)/.test(n))); } catch (e) { console.warn('[deco] 矿上的雪没盖上：' + e.message); } }
    snowCaps(d.img, d.frames);
  }
  const dc = document.createElement('canvas'); dc.width = d.img.width; dc.height = d.img.height;
  const dg = dc.getContext('2d'); dg.putImageData(d.img, 0, 0);
  const atlas = { name: 'deco', texture: canvasTexture(dc), image: dc, size: [dc.width, dc.height], frames: d.frames, anims: {} };
  for (const k in atlas.frames) { atlas.frames[k].atlas = atlas; atlas.frames[k].name = k; }
  art.atlases.push(atlas); art.byName.deco = atlas;

  /* ---------- DOM 层 ---------- */
  const signBox = document.getElementById('signs');
  const snowCv = xmas ? document.getElementById('snow') : null;
  const glowBox = xmas ? document.getElementById('glow') : null;
  if (snowCv) snowCv.hidden = false;
  if (glowBox) glowBox.hidden = false;

  const perMap = {};          /* map.id → { texts, homes, glows } */
  function decorate(map) {
    if (!map) return map;
    if (map.indoor) { if (art.byName.indoor) for (const p of map.props) if (p.kind === 'guestbook') p.frame = 'sign_indoor'; return map; }
    try { perMap[map.id] = decorateMap(map, d); } catch (e) { console.warn('[deco] ' + map.id + ' 没摆上牌子：' + e.message); }
    return map;
  }

  /* 门牌：按这座城的住户换字、换板子宽度 */
  function setHomes(scene, bySlot, mySlot, atHome) {
    const pm = scene && perMap[scene.map.id]; if (!pm) return;
    let changed = false;
    for (const h of pm.homes) {
      const m = bySlot.get(h.slot), mine = !!atHome && h.slot === mySlot;
      const s = homeSign(d, m && m.name, mine);
      if (h.prop.frame !== s.frame || h.prop.x !== h.houseX + s.dx) { h.prop.frame = s.frame; h.prop.x = h.houseX + s.dx; changed = true; }
      const f = d.frames[s.frame];
      h.text = { text: s.text, size: s.size, muted: s.muted, x: Math.round(h.prop.x - f.ax) + s.tx, y: Math.round(h.prop.y - f.ay) + s.ty, w: s.w, h: 12, footY: h.prop.y };
    }
    if (changed) scene.buildProps(scene.frameOf);
    shownId = null;   /* 下一帧把字重新铺一遍 */
  }

  /* ---------- 牌子上的字 ---------- */
  let shownId = null, items = [], lastCss = 0;
  function rebuild(cur) {
    if (signBox) signBox.textContent = '';
    items = [];
    const pm = perMap[cur.map.id]; shownId = cur.map.id;
    if (!pm || !signBox) return;
    const list = pm.texts.concat(pm.homes.map((h) => h.text).filter(Boolean));
    for (const t of list) {
      const el = document.createElement('div');
      el.className = 'sg' + (t.muted ? ' muted' : '');
      el.textContent = t.text;
      signBox.appendChild(el);
      items.push({ t, el, tf: '', op: '', vis: true });
    }
    lastCss = 0;
  }
  function draw(cur, player, hour) {
    if (!cur) return;
    if (cur.map.indoor) { if (shownId !== '__in') { if (signBox) signBox.textContent = ''; items = []; shownId = '__in'; } }
    else if (shownId !== cur.map.id) rebuild(cur);
    const v = gfx.view, css = v.css;
    if (css !== lastCss) {
      lastCss = css;
      for (const it of items) {
        const fs = it.t.size * css;
        it.k = fs < MIN_FONT ? fs / MIN_FONT : 1;
        it.el.style.fontSize = (fs < MIN_FONT ? MIN_FONT : Math.round(fs * 10) / 10) + 'px';
        it.tf = '';
      }
    }
    const W = window.innerWidth, H = window.innerHeight;
    for (const it of items) {
      const t = it.t, p = gfx.toScreen(t.x, t.y);
      const vis = p.x > -120 && p.y > -60 && p.x < W + 120 && p.y < H + 60;
      if (vis !== it.vis) { it.vis = vis; it.el.style.display = vis ? '' : 'none'; }
      if (!vis) continue;
      const tf = 'translate(' + Math.round(p.x) + 'px,' + Math.round(p.y) + 'px) scale(' + it.k + ') translate(-50%,-50%)';
      if (tf !== it.tf) { it.tf = tf; it.el.style.transform = tf; }
      /* 人站在牌子前面、身子挡住了板子：字淡下去，不然字会浮在人身上 */
      const hw = (t.w || 24) / 2, hh = (t.h || 12) / 2;
      const over = player && player.y > t.footY && player.x + 7 > t.x - hw && player.x - 7 < t.x + hw && player.y > t.y - hh && player.y - 30 < t.y + hh;
      const op = over ? '0.2' : '';
      if (op !== it.op) { it.op = op; it.el.style.opacity = op; }
    }
    if (xmas) drawGlow(cur, hour);
  }

  /* ---------- 晚上的暖光 ---------- */
  let glowId = null, glowEls = [], glowOn = -1;
  function drawGlow(cur, hour) {
    if (!glowBox) return;
    const n = cur.map.indoor ? 0 : nightOf(hour == null ? 12 : hour);
    const on = n > 0.01 ? 1 : 0;
    if (on !== glowOn) { glowOn = on; glowBox.style.display = on ? '' : 'none'; }
    if (!on) return;
    if (glowId !== cur.map.id) {
      glowId = cur.map.id; glowBox.textContent = ''; glowEls = [];
      for (const g of (perMap[cur.map.id] || { glows: [] }).glows) { const el = document.createElement('i'); glowBox.appendChild(el); glowEls.push({ g, el, key: '' }); }
    }
    glowBox.style.opacity = n.toFixed(2);
    const css = gfx.view.css, W = window.innerWidth, H = window.innerHeight;
    for (const it of glowEls) {
      const g = it.g, p = gfx.toScreen(g.x, g.y), r = g.r * css;
      const vis = p.x > -r && p.y > -r && p.x < W + r && p.y < H + r;
      const key = vis ? Math.round(p.x - r) + ',' + Math.round(p.y - r) + ',' + Math.round(r) : 'x';
      if (key === it.key) continue;
      it.key = key;
      if (!vis) { it.el.style.display = 'none'; continue; }
      it.el.style.display = '';
      it.el.style.width = it.el.style.height = Math.round(r * 2) + 'px';
      it.el.style.opacity = String(g.k);
      it.el.style.transform = 'translate(' + Math.round(p.x - r) + 'px,' + Math.round(p.y - r) + 'px)';
    }
  }

  /* ---------- 彩灯一闪一闪 + 飘雪 ---------- */
  const reduce = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
  let blinkT = 0, step = 0;
  const flakes = [];
  let sctx = null, lastVX = null, lastVY = null, snowShown = null;
  function sizeSnow() {
    if (!snowCv) return;
    const v = gfx.view;
    snowCv.width = v.w * v.zoom; snowCv.height = v.h * v.zoom;
    snowCv.style.width = v.w * v.css + 'px'; snowCv.style.height = v.h * v.css + 'px';
    sctx = snowCv.getContext('2d');
    /* 稀稀拉拉的：大约每 900 个美术像素一片 */
    const want = Math.round((v.w * v.h) / (reduce ? 1800 : 900));
    while (flakes.length < want) flakes.push(newFlake(true));
    flakes.length = want;
  }
  function newFlake(anywhere) {
    const v = gfx.view, r = Math.random();
    /* 三种远近：远的小、慢、淡；近的大、快 */
    const depth = r < 0.45 ? 0 : r < 0.85 ? 1 : 2;
    return {
      x: Math.random() * v.w, y: anywhere ? Math.random() * v.h : -2 - Math.random() * 10, depth,
      vy: [7, 11, 17][depth] * (0.8 + Math.random() * 0.4) * (reduce ? 0.5 : 1),
      sway: Math.random() * Math.PI * 2, swayV: 0.6 + Math.random() * 0.8, par: [0.35, 0.65, 1][depth],
    };
  }
  if (snowCv) { sizeSnow(); gfx.onResize(sizeSnow); }
  const FLAKE = [['rgba(255,255,255,0.55)', 1], ['rgba(255,255,255,0.85)', 1], ['rgba(255,255,255,0.95)', 2]];

  function tick(dt, cur) {
    if (!xmas || !cur) return;
    if (typeof document !== 'undefined' && document.hidden) return;
    const outdoors = !cur.map.indoor;
    /* 彩灯 */
    blinkT += dt;
    if (outdoors && blinkT > 0.5) {
      blinkT = 0; step++;
      twinkle(d.img, d, step); dg.putImageData(d.img, 0, 0); atlas.texture.needsUpdate = true;
    }
    /* 飘雪 */
    if (!snowCv || !sctx) return;
    if (snowShown !== outdoors) { snowShown = outdoors; snowCv.style.display = outdoors ? '' : 'none'; lastVX = null; }
    if (!outdoors) return;
    const v = gfx.view, z = v.zoom;
    const mx = lastVX == null ? 0 : v.x - lastVX, my = lastVY == null ? 0 : v.y - lastVY;
    lastVX = v.x; lastVY = v.y;
    const jump = Math.abs(mx) > v.w / 2 || Math.abs(my) > v.h / 2;   /* 换场景、传送：不跟着甩 */
    for (const f of flakes) {
      f.sway += f.swayV * dt; f.y += f.vy * dt; f.x += Math.sin(f.sway) * 6 * dt + 2 * dt;
      /* 镜头走的时候，近的雪片跟着地面挪得多、远的挪得少，看着有纵深 */
      if (!jump) { f.x -= mx * f.par; f.y -= my * f.par; }
      if (f.y > v.h + 4) Object.assign(f, newFlake(false));
      if (f.x < -4) f.x += v.w + 8; else if (f.x > v.w + 4) f.x -= v.w + 8;
      if (f.y < -14) f.y += v.h + 14;
    }
    sctx.clearRect(0, 0, snowCv.width, snowCv.height);
    for (let k = 0; k < 3; k++) {
      sctx.fillStyle = FLAKE[k][0]; const s = FLAKE[k][1] * z;
      for (const f of flakes) if (f.depth === k) sctx.fillRect(Math.round(f.x) * z, Math.round(f.y) * z, s, s);
    }
  }

  /* 每帧跑的两件事出错时只关掉装饰，不让主循环停下 */
  let broken = false;
  const safe = (fn) => (...a) => { if (broken) return; try { return fn(...a); } catch (e) { broken = true; console.warn('[deco] 出错，先关掉：' + (e && e.message)); if (signBox) signBox.textContent = ''; if (snowCv) snowCv.style.display = 'none'; if (glowBox) glowBox.style.display = 'none'; } };
  return { decorate, setHomes: safe(setHomes), tick: safe(tick), draw: safe(draw), atlas };
}
