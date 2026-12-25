/* 画面底层：Three.js 正交相机画 2D 像素。
   - 世界坐标的单位是“美术像素”，x 向右，y 向下（和地图的行列一致），一格 = 16。
   - 画布的内部分辨率就是美术像素数，再由浏览器整数倍放大（image-rendering: pixelated），所以每个像素都是锐利的方块。
   - 前后遮挡不靠排序，靠深度缓冲：物件的 z = 它脚底的 y × 0.001，越靠下（越靠近镜头）z 越大。
     像素画的透明度只有 0 和 1，用 alphaTest 裁掉透明像素就行。半透明的东西（影子）单独一层、不写深度。 */
/* 图形库就放在自己站里（vendor/），不用等外面的网站；万一没取到再去外面拿 */
const THREE = await import('../../vendor/three.module.min.js').catch(() => import('https://cdn.jsdelivr.net/npm/three@0.187.0/build/three.module.js')).catch(() => import('https://unpkg.com/three@0.187.0/build/three.module.js'));
export { THREE };

export const TILE = 16;
/* 竖着大约看到几格（默认更宽阔的视野，支持 近景 / 标准 / 宽阔 三档切换） */
export const VIEW_TILES = 19.5;
export const ZOOM_PRESETS = { cozy: 15.5, standard: 19.5, wide: 26 };
export const ZOOM_ORDER = ['cozy', 'standard', 'wide'];
const ZOOM_KEY = 'town.cam.zoom.v1';
/* 图片的版本号：换了图就改一下，浏览器缓存的老图不会和新的 json 对不上 */
export const ASSET_V = 'xc5';
export const Z = { water: -50, sand: -40, dirt: -30, grass: -20, forest: -17, snow: -14, paving: -10, decal: -5, ground: -2, shadow: -1, fx: 5, top: 9 };
export const zOf = (footY) => footY * 0.001;

export function createGfx(canvas) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, alpha: false, powerPreference: 'low-power', preserveDrawingBuffer: false });
  renderer.setPixelRatio(1);
  renderer.setClearColor(0x8CCBEE, 1);
  renderer.sortObjects = true;
  const scene = new THREE.Scene();
  const camera = new THREE.OrthographicCamera(0, 1, 0, 1, 0.1, 2000);
  camera.position.set(0, 0, 1000);

  let preset = 'standard';
  try {
    const saved = localStorage.getItem(ZOOM_KEY);
    if (saved && ZOOM_PRESETS[saved]) preset = saved;
  } catch (e) { /* 隐私模式 */ }
  const view = { w: 320, h: 180, zoom: 4, css: 4, x: 0, y: 0, preset };
  const subs = [];

  function resize() {
    const vw = Math.max(1, window.innerWidth), vh = Math.max(1, window.innerHeight);
    const dpr = Math.min(3, window.devicePixelRatio || 1);
    const targetTiles = ZOOM_PRESETS[preset] || VIEW_TILES;
    const minHoriz = preset === 'wide' ? 16 : 12;
    let zoom = Math.min(Math.round((vh * dpr) / (TILE * targetTiles)), Math.floor((vw * dpr) / (TILE * minHoriz)));
    zoom = Math.max(1, zoom);
    const forced = Number(new URLSearchParams(location.search).get('zoom')); if (forced >= 1) zoom = Math.round(forced); /* 调试用：?zoom=1 看全图 */
    view.zoom = zoom;
    view.preset = preset;
    view.css = zoom / dpr; /* 一个美术像素等于多少 CSS 像素 */
    view.w = Math.ceil((vw * dpr) / zoom);
    view.h = Math.ceil((vh * dpr) / zoom);
    renderer.setSize(view.w, view.h, false);
    canvas.style.width = view.w * view.css + 'px';
    canvas.style.height = view.h * view.css + 'px';
    applyCamera();
    subs.forEach((fn) => fn(view));
  }
  function setZoomPreset(next) {
    if (!ZOOM_PRESETS[next] || next === preset) return preset;
    preset = next;
    try { localStorage.setItem(ZOOM_KEY, preset); } catch (e) {}
    resize();
    return preset;
  }
  function cycleZoom(dir = 1) {
    const i = ZOOM_ORDER.indexOf(preset);
    const next = ZOOM_ORDER[((i < 0 ? 1 : i) + dir + ZOOM_ORDER.length) % ZOOM_ORDER.length];
    return setZoomPreset(next);
  }
  function applyCamera() {
    /* top < bottom：y 轴向下 */
    camera.left = view.x; camera.right = view.x + view.w;
    camera.top = view.y; camera.bottom = view.y + view.h;
    camera.updateProjectionMatrix();
  }
  /* 镜头左上角对到整数像素，画面才不会抖 */
  function lookAt(cx, cy, bounds) {
    let x = Math.round(cx - view.w / 2), y = Math.round(cy - view.h / 2);
    if (bounds) {
      if (bounds.w <= view.w) x = Math.round((bounds.w - view.w) / 2); else x = Math.max(0, Math.min(bounds.w - view.w, x));
      if (bounds.h <= view.h) y = Math.round((bounds.h - view.h) / 2); else y = Math.max(0, Math.min(bounds.h - view.h, y));
    }
    view.x = x; view.y = y;
    applyCamera();
  }
  window.addEventListener('resize', resize);
  resize();
  return {
    THREE, renderer, scene, camera, view, resize, lookAt,
    setZoomPreset, cycleZoom, getZoomPreset: () => preset,
    onResize(fn) { subs.push(fn); },
    setClear(hex) { renderer.setClearColor(hex, 1); },
    render() { renderer.render(scene, camera); },
    /* 世界像素 → 屏幕上的 CSS 像素 */
    toScreen(wx, wy) { return { x: (wx - view.x) * view.css, y: (wy - view.y) * view.css }; },
    toWorld(sx, sy) { return { x: sx / view.css + view.x, y: sy / view.css + view.y }; },
  };
}

/* ---------- 图集 ---------- */
function texFrom(image) {
  const t = new THREE.Texture(image);
  t.magFilter = THREE.NearestFilter; t.minFilter = THREE.NearestFilter;
  t.generateMipmaps = false; t.flipY = false; t.colorSpace = THREE.SRGBColorSpace;
  t.premultiplyAlpha = false; t.needsUpdate = true;
  return t;
}
function loadImage(url) {
  return new Promise((ok, bad) => { const im = new Image(); im.onload = () => ok(im); im.onerror = () => bad(new Error('图片加载失败：' + url)); im.src = url; });
}
/* 没有图的时候用的占位块：品红格子，一眼能看出缺图 */
let phAtlas = null;
function placeholder() {
  if (phAtlas) return phAtlas;
  const c = document.createElement('canvas'); c.width = 16; c.height = 16;
  const g = c.getContext('2d');
  g.fillStyle = '#E5677D'; g.fillRect(0, 0, 16, 16); g.fillStyle = '#2B2228'; g.fillRect(0, 0, 8, 8); g.fillRect(8, 8, 8, 8);
  phAtlas = { name: '__ph', texture: texFrom(c), size: [16, 16], frames: { ph: { x: 0, y: 0, w: 16, h: 16, ax: 8, ay: 15 } }, anims: {}, image: c };
  phAtlas.frames.ph.atlas = phAtlas;
  return phAtlas;
}
export async function loadAtlas(base, name) {
  try {
    const [meta, image] = await Promise.all([
      fetch(base + name + '.json', { cache: 'no-cache' }).then((r) => { if (!r.ok) throw new Error(name + '.json ' + r.status); return r.json(); }),
      loadImage(base + name + '.png?v=' + ASSET_V),
    ]);
    const atlas = { name, raw: meta, texture: texFrom(image), image, size: meta.size || [image.width, image.height], frames: meta.frames || {}, anims: meta.anims || {} };
    for (const k in atlas.frames) {
      const f = atlas.frames[k];
      if (f.ax == null) f.ax = f.w >> 1;
      if (f.ay == null) f.ay = f.h - 1;
      f.atlas = atlas; f.name = k;
    }
    return atlas;
  } catch (e) {
    console.warn('[atlas] ' + name + ' 没加载出来，先用占位块：' + e.message);
    return { name, missing: true, texture: placeholder().texture, image: null, size: [16, 16], frames: {}, anims: {} };
  }
}
/* 一组图集，按帧名取；找不到就给占位块（只在第一次时提醒） */
export function createArt(atlases) {
  const warned = new Set();
  const byName = {};
  for (const a of atlases) byName[a.name] = a;
  function frame(name) {
    for (const a of atlases) { const f = a.frames[name]; if (f) return f; }
    if (!warned.has(name)) { warned.add(name); if (warned.size < 40) console.warn('[art] 缺图：' + name); }
    return placeholder().frames.ph;
  }
  function has(name) { for (const a of atlases) if (a.frames[name]) return true; return false; }
  function anim(name) { for (const a of atlases) if (a.anims[name]) return a.anims[name]; return null; }
  return { atlases, byName, frame, has, anim, missing: warned };
}

/* ---------- 一批方块（共用一张贴图、一次绘制） ---------- */
const matCache = new Map();
function material(texture, kind) {
  const key = texture.uuid + '|' + kind;
  let m = matCache.get(key);
  if (!m) {
    if (kind === 'soft') m = new THREE.MeshBasicMaterial({ map: texture, transparent: true, depthWrite: false, depthTest: true, side: THREE.DoubleSide, vertexColors: true });
    /* blend：物件自带的半透明影子要留着。放在透明队列里画（在人和地面之后），照样写深度；调用的人要保证按从后到前的顺序加进来 */
    else if (kind === 'blend') m = new THREE.MeshBasicMaterial({ map: texture, alphaTest: 0.02, transparent: true, depthWrite: true, depthTest: true, side: THREE.DoubleSide, vertexColors: true });
    else m = new THREE.MeshBasicMaterial({ map: texture, alphaTest: 0.5, transparent: false, depthWrite: true, depthTest: true, side: THREE.DoubleSide, vertexColors: true });
    /* ground：地皮。每个镇的草、水颜色不一样，是乘上去的（world/looks.js 的 tone）；快白了的像素（雪点、浪花）不乘，雪在哪个镇都是白的 */
    if (kind === 'ground') m.onBeforeCompile = (s) => { s.fragmentShader = s.fragmentShader.replace('#include <color_fragment>', 'if (min(diffuseColor.r, min(diffuseColor.g, diffuseColor.b)) < 0.66) diffuseColor.rgb *= vColor.rgb;'); };
    matCache.set(key, m);
  }
  return m;
}
export class QuadBatch {
  /* kind: 'cut'（默认，硬边，写深度）| 'ground'（同 cut，颜色的乘法照顾雪）| 'soft'（半透明，不写深度）| 'blend'（硬边 + 自带半透明影子，写深度） */
  constructor(texture, capacity, kind = 'cut') {
    this.cap = capacity; this.n = 0; this.kind = kind;
    this.pos = new Float32Array(capacity * 12);
    this.uv = new Float32Array(capacity * 8);
    this.col = new Float32Array(capacity * (kind === 'soft' ? 16 : 12));
    const idx = new (capacity * 4 > 65535 ? Uint32Array : Uint16Array)(capacity * 6);
    for (let i = 0; i < capacity; i++) { const v = i * 4, o = i * 6; idx[o] = v; idx[o + 1] = v + 1; idx[o + 2] = v + 2; idx[o + 3] = v + 2; idx[o + 4] = v + 1; idx[o + 5] = v + 3; }
    const g = (this.geo = new THREE.BufferGeometry());
    g.setAttribute('position', new THREE.BufferAttribute(this.pos, 3));
    g.setAttribute('uv', new THREE.BufferAttribute(this.uv, 2));
    g.setAttribute('color', new THREE.BufferAttribute(this.col, kind === 'soft' ? 4 : 3));
    g.setIndex(new THREE.BufferAttribute(idx, 1));
    g.setDrawRange(0, 0);
    this.mesh = new THREE.Mesh(g, material(texture, kind));
    this.mesh.frustumCulled = false;
    this.tw = texture.image.width; this.th = texture.image.height;
  }
  begin() { this.n = 0; return this; }
  /* 把一帧画在 (x, y)：x、y 是这一帧锚点落在世界里的位置。o: { flipX, tint:[r,g,b], alpha, w, h, noAnchor } */
  add(f, x, y, z, o) {
    if (this.n >= this.cap) return -1;
    const i = this.n++;
    const flip = o && o.flipX;
    const w = (o && o.w) || f.w, h = (o && o.h) || f.h;
    const x0 = Math.round(o && o.noAnchor ? x : x - (flip ? f.w - f.ax : f.ax)), y0 = Math.round(o && o.noAnchor ? y : y - f.ay);
    const x1 = x0 + w, y1 = y0 + h;
    const p = this.pos, a = i * 12;
    p[a] = x0; p[a + 1] = y0; p[a + 2] = z; p[a + 3] = x1; p[a + 4] = y0; p[a + 5] = z; p[a + 6] = x0; p[a + 7] = y1; p[a + 8] = z; p[a + 9] = x1; p[a + 10] = y1; p[a + 11] = z;
    let u0 = f.x / this.tw, u1 = (f.x + f.w) / this.tw; const v0 = f.y / this.th, v1 = (f.y + f.h) / this.th;
    if (flip) { const t = u0; u0 = u1; u1 = t; }
    const u = this.uv, b = i * 8;
    u[b] = u0; u[b + 1] = v0; u[b + 2] = u1; u[b + 3] = v0; u[b + 4] = u0; u[b + 5] = v1; u[b + 6] = u1; u[b + 7] = v1;
    const t = (o && o.tint) || WHITE, c = this.col;
    if (this.kind === 'soft') { const al = o && o.alpha != null ? o.alpha : 1; for (let k = 0; k < 4; k++) { const d = i * 16 + k * 4; c[d] = t[0]; c[d + 1] = t[1]; c[d + 2] = t[2]; c[d + 3] = al; } }
    else for (let k = 0; k < 4; k++) { const d = i * 12 + k * 3; c[d] = t[0]; c[d + 1] = t[1]; c[d + 2] = t[2]; }
    return i;
  }
  /* 第 i 个方块四个角各乘什么颜色：c 是一串数，四个角（左上、右上、左下、右下）各从 a、b、d、e 处取三个 */
  setTint(i, c, a, b, d, e) { const o = this.col, k = i * 12; for (let j = 0; j < 3; j++) { o[k + j] = c[a + j]; o[k + 3 + j] = c[b + j]; o[k + 6 + j] = c[d + j]; o[k + 9 + j] = c[e + j]; } }
  /* 只换第 i 个方块的贴图坐标（水面动画用） */
  setFrame(i, f) {
    const u0 = f.x / this.tw, u1 = (f.x + f.w) / this.tw, v0 = f.y / this.th, v1 = (f.y + f.h) / this.th;
    const u = this.uv, b = i * 8;
    u[b] = u0; u[b + 1] = v0; u[b + 2] = u1; u[b + 3] = v0; u[b + 4] = u0; u[b + 5] = v1; u[b + 6] = u1; u[b + 7] = v1;
  }
  end() {
    const g = this.geo;
    g.attributes.position.needsUpdate = true; g.attributes.uv.needsUpdate = true; g.attributes.color.needsUpdate = true;
    g.setDrawRange(0, this.n * 6);
    return this;
  }
  touchUV() { this.geo.attributes.uv.needsUpdate = true; }
  dispose() { this.geo.dispose(); if (this.mesh.parent) this.mesh.parent.remove(this.mesh); }
}
const WHITE = [1, 1, 1];

/* 按图集分组的一堆批次：add 的时候按帧所在的图集自动归到对应的批次里 */
export class Layer {
  constructor(scene, capacityPer = 512, kind = 'cut', renderOrder = 0) {
    this.scene = scene; this.cap = capacityPer; this.kind = kind; this.batches = new Map(); this.renderOrder = renderOrder;
  }
  begin() { for (const b of this.batches.values()) b.begin(); return this; }
  add(f, x, y, z, o) {
    let b = this.batches.get(f.atlas.name);
    if (!b) { b = new QuadBatch(f.atlas.texture, this.cap, this.kind); b.mesh.renderOrder = this.renderOrder; this.batches.set(f.atlas.name, b); this.scene.add(b.mesh); b.begin(); }
    return b.add(f, x, y, z, o);
  }
  end() { for (const b of this.batches.values()) b.end(); return this; }
  dispose() { for (const b of this.batches.values()) b.dispose(); this.batches.clear(); }
}
