/* 指路的光带：从脚下一直连到目的地的一条亮带，带子上的亮光往前流。
   两半：
   - makeRoute：把寻路给的格子点变成一条顺滑的线（能走直线就走直线，拐弯磨圆，每 1 像素一个点）。纯计算，不碰画面
   - createTrail：把线一个像素一个像素地画在地面上（人、树、房子都会盖住它），像素是方的，不模糊
   带子的花样从目的地那头量起，人往前走的时候花样不会跟着人跳。换了一条线（路又往前接了一段）时，
   route.ph 记着花样要挪多少，接在一起看不出来。从一个地方走进隔壁、坐标整个平移的时候，叫一声 shift。 */
import { THREE, TILE, Z } from '../engine/gfx.js';
import { T } from './maps.js';

const HALF = 5, FEET = 5;      // 量直线走不走得过去时，人脚占的地方
const ROUND = 44;              // 拐弯最多磨多圆（磨过头会撞到东西的，就小一点）

/* 走这一格多费劲：大路（土路、石板）中间最顺，路边差一点（线就不蹭着草边走），草地上要绕挺远才划算 */
function costOf(scene) {
  const m = scene.map, seen = new Map(), at = scene.terrainAt ? (x, y) => scene.terrainAt(x, y) : (x, y) => m.terrain[y * m.w + x];   /* 有 terrainAt 的，越过边就看隔壁地方的地 */
  const road = (x, y) => { const k = (y + 4096) * 16384 + x + 4096; let v = seen.get(k); if (v === undefined) { const t = at(x, y); v = t === T.dirt || t === T.paving; seen.set(k, v); } return v; };
  return (x, y) => (!road(x, y) ? 1.8 : road(x - 1, y) && road(x + 1, y) && road(x, y - 1) && road(x, y + 1) ? 1 : 1.12);
}

/** scene：我在的地方（要 findPath、blocked、map）；from、to：世界像素，可以在隔壁地方里（负数、超出边都行）。
    via：路上要经过的几道门，一段一段找，远路也不用一口气铺开一大片。
    返回 { x, y, n }（每 1 像素一个点），走不过去是 null */
export function makeRoute(scene, from, to, via = []) {
  const W = scene.map.w, cost = costOf(scene), pts = [{ x: from.x, y: from.y }];
  /* findPath 问某一格费不费劲：从前给一个格子序号，现在给 (tx, ty)，两种都认 */
  const ask = function (x, y) { return arguments.length > 1 ? cost(x, y) : cost(x % W, (x / W) | 0); };
  for (const q of [...via, to]) {
    const a = pts[pts.length - 1], leg = scene.findPath(a.x, a.y, q.x, q.y, 4000, ask);
    if (!leg || !leg.length) return null;
    pts.push(...leg);
  }
  /* 脚下这一小块挡不挡路。同一格会问上几百遍：整格都空着的记下来，不用每次去翻物件；格里有东西的才细看 */
  const open = new Map(), clear = (cx, cy) => { const k = (cy + 4096) * 16384 + cx + 4096; let v = open.get(k); if (v === undefined) { v = !scene.blocked(cx * TILE, cy * TILE, cx * TILE + TILE - 0.01, cy * TILE + TILE - 0.01); open.set(k, v); } return v; };
  const hit = (x, y) => {
    const x0 = Math.floor((x - HALF) / TILE), x1 = Math.floor((x + HALF) / TILE), y0 = Math.floor((y - FEET) / TILE), y1 = Math.floor(y / TILE);
    if (clear(x0, y0) && (x1 === x0 || clear(x1, y0)) && (y1 === y0 || (clear(x0, y1) && (x1 === x0 || clear(x1, y1))))) return false;
    return scene.blocked(x - HALF, y - FEET, x + HALF, y);
  };
  /* 一段直线：走不走得过去、一共多费劲 */
  const line = (a, b) => {
    const d = Math.hypot(b.x - a.x, b.y - a.y), n = Math.max(1, Math.ceil(d / 2)); let sum = 0;
    for (let i = 0; i <= n; i++) {
      const x = a.x + (b.x - a.x) * i / n, y = a.y + (b.y - a.y) * i / n;
      if (i && i < n && hit(x, y)) return Infinity;
      if (i) sum += cost(Math.floor(x / TILE), Math.floor((y - 3) / TILE)) * d / n;
    }
    return sum;
  };
  const step = pts.slice(1).map((p, i) => { const c = line(pts[i], p); return c === Infinity ? Math.hypot(p.x - pts[i].x, p.y - pts[i].y) * 1.6 : c; });
  const keep = [pts[0]];
  for (let i = 0; i < pts.length - 1;) {
    let j = i + 1, sum = step[i], best = j;
    for (let k = i + 2; k < pts.length && k < i + 40; k++) { sum += step[k - 1]; if (line(pts[i], pts[k]) <= sum * 1.01 + 0.5) best = k; }
    j = best; keep.push(pts[j]); i = j;
  }
  /* 拐弯磨圆 */
  const out = [keep[0]];
  for (let i = 1; i < keep.length - 1; i++) {
    const a = keep[i - 1], b = keep[i], c = keep[i + 1], u = Math.hypot(a.x - b.x, a.y - b.y) || 1, v = Math.hypot(c.x - b.x, c.y - b.y) || 1, most = Math.min(ROUND, u / 2, v / 2);
    for (let r = most; ; r *= 0.6) {
      const p = { x: b.x + (a.x - b.x) / u * r, y: b.y + (a.y - b.y) / u * r }, q = { x: b.x + (c.x - b.x) / v * r, y: b.y + (c.y - b.y) / v * r }, arc = [];
      for (let k = 0; k <= 10; k++) { const t = k / 10, s = 1 - t; arc.push({ x: s * s * p.x + 2 * s * t * b.x + t * t * q.x, y: s * s * p.y + 2 * s * t * b.y + t * t * q.y }); }
      if (r > 5 && arc.some((o) => hit(o.x, o.y))) continue;
      out.push(...arc); break;
    }
  }
  out.push(keep[keep.length - 1]);
  return even(out);
}
/** 折线 → 每 1 像素一个点 */
export function even(pts) {
  let total = 0; for (let i = 1; i < pts.length; i++) total += Math.hypot(pts[i].x - pts[i - 1].x, pts[i].y - pts[i - 1].y);
  const n = Math.max(1, Math.round(total)) + 1, x = new Float32Array(n), y = new Float32Array(n);
  let i = 1, done = 0, seg = pts.length > 1 ? Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y) : 0;
  for (let k = 0; k < n; k++) {
    const d = Math.min(total, k * total / Math.max(1, n - 1));
    while (i < pts.length - 1 && done + seg < d) { done += seg; i++; seg = Math.hypot(pts[i].x - pts[i - 1].x, pts[i].y - pts[i - 1].y); }
    const t = seg ? Math.min(1, (d - done) / seg) : 0, a = pts[i - 1], b = pts[i] || a;
    x[k] = a.x + (b.x - a.x) * t; y[k] = a.y + (b.y - a.y) * t;
  }
  return { x, y, n };
}

const hex = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
/* 带子从中间往外四圈：平常 → 亮光的尾巴 → 亮光的头。每个是 [颜色, 不透明度]；最外圈只是一层淡淡的光晕 */
const RINGS = [
  { r: 1.05, tone: [['#FFE08A', 0.95], ['#FFF1C4', 1], ['#FFFFFF', 1]] },
  { r: 2.15, tone: [['#FFC247', 0.92], ['#FFD977', 0.95], ['#FFF6DC', 1]] },
  { r: 3.2, tone: [['#D9782A', 0.6], ['#E58B2E', 0.68], ['#F0A53C', 0.8]] },
  { r: 4.7, tone: [['#F0A53C', 0.14], ['#F0A53C', 0.22], ['#FFC247', 0.36]] },
].map((q) => ({ r: q.r, tone: q.tone.map(([c, o]) => [...hex(c), o]) }));
const PULSE = 38, SPEED = 44;  // 亮光隔多远一道、一秒流多远
const HEAD = 9, TAIL = 4;      // 离脚、离目的地留这么一小截
const M = 20;                  // 比画面多画一圈：两次重画之间镜头走一点也够
const R = 5;

export function createTrail(gfx, parent) {
  let mesh = null, tex = null, W = 0, H = 0, data = null, dist = null, at = null, touched = [], painted = -1; const wave = [0, 0];
  function ensure() {
    const w = gfx.view.w + M * 2, h = gfx.view.h + M * 2;
    if (mesh && w === W && h === H) return;
    if (mesh) { parent.remove(mesh); mesh.geometry.dispose(); mesh.material.dispose(); tex.dispose(); }
    W = w; H = h; data = new Uint8Array(W * H * 4); dist = new Float32Array(W * H).fill(99); at = new Int32Array(W * H); touched = [];
    tex = new THREE.DataTexture(data, W, H, THREE.RGBAFormat); tex.colorSpace = THREE.SRGBColorSpace; tex.magFilter = tex.minFilter = THREE.NearestFilter; tex.generateMipmaps = false; tex.flipY = false;
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array([0, 0, 0, W, 0, 0, 0, H, 0, W, H, 0]), 3));
    g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array([0, 0, 1, 0, 0, 1, 1, 1]), 2)); g.setIndex([0, 1, 2, 2, 1, 3]);
    mesh = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false, side: THREE.DoubleSide }));
    mesh.frustumCulled = false; mesh.visible = false; parent.add(mesh); painted = -1;
  }
  /* 线上的一个点：周围几个像素离线多远、归哪一段 */
  function stamp(x, y, i, grow) {
    if (x < R + 1 || y < R + 1 || x >= W - R - 1 || y >= H - R - 1) return;
    const cx = Math.floor(x), cy = Math.floor(y);
    for (let v = cy - R; v <= cy + R; v++) for (let u = cx - R; u <= cx + R; u++) {
      const d = Math.hypot(u + 0.5 - x, v + 0.5 - y) + grow; if (d > 4.7) continue;
      const q = v * W + u; if (dist[q] === 99) touched.push(q);
      if (d < dist[q]) { dist[q] = d; at[q] = i; }
    }
  }
  return {
    hide() { if (mesh) { mesh.visible = false; painted = -1; } },
    /** 坐标整个平移了：已经画好的这一张跟着挪，不用重画 */
    shift(dx, dy) { if (mesh) { mesh.position.x += dx; mesh.position.y += dy; } },
    /** route：makeRoute 的线；i0：人走到第几个点了；p：人；ring：目的地要不要画个站位的圈；alpha：整条淡入 */
    draw(route, i0, p, time, alpha, ring) {
      ensure(); mesh.visible = true;
      const beat = Math.floor(time * 20); if (beat === painted) return; painted = beat;
      const ox = gfx.view.x - M, oy = gfx.view.y - M; mesh.position.set(ox, oy, Z.shadow + 0.2);
      for (const k of touched) { dist[k] = 99; data[k * 4 + 3] = 0; } touched.length = 0;
      const left = route.n - 1 - i0, ph0 = route.ph || 0, L = Math.min(34, left), dx = p.x - route.x[i0], dy = p.y - route.y[i0], end = left - (ring ? TAIL : 5);
      for (let i = HEAD; i <= end; i++) {
        /* 人不正好踩在线上：靠近脚的这一截弯过来接住脚 */
        const k = i < L ? 1 - i / L : 0, e = k * k * (3 - 2 * k);
        stamp(route.x[i0 + i] + dx * e - ox, route.y[i0 + i] + dy * e - oy, i, 0);
      }
      if (ring) {   /* 站到这儿：亮光流到头，像水波一样一圈圈荡开、变淡 */
        const cx = route.x[route.n - 1] - ox, cy = route.y[route.n - 1] - oy;
        for (const k of [0, 0.5]) {
          const t = (time * 0.75 + k) % 1, a = 4 + t * 11; wave[k ? 1 : 0] = t < 0.15 ? t / 0.15 : (1 - t) / 0.85;
          for (let j = 0; j < 64; j++) stamp(cx + Math.cos(j * Math.PI / 32) * a, cy + Math.sin(j * Math.PI / 32) * a * 0.6, k ? -2 : -1, 1.3);
        }
      }
      for (const q of touched) {
        const d = dist[q], i = at[q], c = RINGS.find((r) => d <= r.r) || RINGS[3]; let tone = 0, fade = 1;
        if (i >= 0) {
          const ph = ((((i - left + ph0 + d * 1.1 - time * SPEED) % PULSE) + PULSE) % PULSE) / PULSE;   /* 亮光的头是尖的，尾巴长 */
          tone = ph > 0.84 ? 2 : ph > 0.5 ? 1 : 0; fade = Math.min(1, (i - HEAD + 2) / 12);
        } else { tone = 1; fade = wave[-1 - i]; }
        const o = q * 4, k = c.tone[tone]; data[o] = k[0]; data[o + 1] = k[1]; data[o + 2] = k[2]; data[o + 3] = Math.round(255 * k[3] * fade * alpha);
      }
      tex.needsUpdate = true;
    },
  };
}
