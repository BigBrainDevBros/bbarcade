/* 指路（画在世界里的那一半）：脚下一串流动的小光点往目的地走，目的地上头一个小牌子；
   目的地不在画面里，牌子就停在路快走出画面的地方，带一个箭头。
   该去哪儿由 src/guide/goals.js 算，界面（src/ui/way.js）挑一件，用 world.guide.set(step) 交过来；
   跨场景的（野外、家、广场）自己找下一个出口。到了跟前，牌子换成「拿哪样工具、按哪个键」。
   出错只关掉它自己，不影响走路。 */
import { THREE, loadAtlas, TILE, Z } from '../engine/gfx.js';

const NEAR = 40;             // 离目的地这么近：牌子换成按键
const GAP = 9;               // 光点隔多远一颗
const TRAIL = 122;           // 最多往前画这么长
const CHAIN = ['town', 'wild', 'wild2', 'wild3'];
const INK = '#2B2228', GOLD = '#E5B565', ORANGE = '#C46F2A', CREAM = '#FFF4DF', BUTTER = '#FFE2A8', WHITE = '#FFFFFF';
/* 3×5 的小字：键帽上用 */
const GLYPH = { 1: '010110010010111', 2: '110001010100111', 3: '110001010001110', 4: '101101111001001', 5: '111100110001110', 6: '011100111101111', 7: '111001010010010', 8: '111101111101111', 9: '111101111001110', E: '111100110100111' };

function paint() {
  const W = 128, H = 104, c = document.createElement('canvas'); c.width = W; c.height = H;
  const g = c.getContext('2d'); if (!g) return null;
  const frames = {};
  const px = (x, y, w, h, col) => { g.fillStyle = col; g.fillRect(x, y, w, h); };
  const frame = (name, x, y, w, h, ax, ay) => { frames[name] = { x, y, w, h, ax, ay, name }; };
  /* 牌子 22×22：墨线、金边、奶油纸，左上角亮、底下一道暗；tail = 底下带小尖 */
  const plate = (ox, oy) => {
    px(ox + 2, oy, 18, 22, INK); px(ox, oy + 2, 22, 18, INK); px(ox + 1, oy + 1, 20, 20, INK);
    px(ox + 2, oy + 1, 18, 20, GOLD); px(ox + 1, oy + 2, 20, 18, GOLD);
    px(ox + 2, oy + 1, 18, 1, BUTTER); px(ox + 1, oy + 2, 1, 16, BUTTER);
    px(ox + 2, oy + 20, 18, 1, ORANGE); px(ox + 20, oy + 4, 1, 16, ORANGE);
    px(ox + 3, oy + 2, 16, 18, CREAM); px(ox + 2, oy + 3, 18, 16, CREAM);
    px(ox + 3, oy + 18, 16, 2, '#F3DDB2');
  };
  plate(0, 0);
  /* 小尖：7 宽 5 高，接在牌子底下 */
  px(7, 21, 8, 1, GOLD); px(7, 21, 1, 1, INK); px(14, 21, 1, 1, INK);
  px(7, 22, 8, 1, INK); px(8, 22, 6, 1, GOLD); px(13, 22, 1, 1, ORANGE);
  px(8, 23, 6, 1, INK); px(9, 23, 4, 1, GOLD); px(12, 23, 1, 1, ORANGE);
  px(9, 24, 4, 1, INK); px(10, 24, 2, 1, ORANGE);
  px(10, 25, 2, 1, INK);
  frame('g_pin', 0, 0, 22, 26, 11, 25);
  plate(24, 0); frame('g_plate', 24, 0, 22, 22, 11, 11);
  /* 箭头 9×9：往右、往右下，其余转出来 */
  const R = ['..##.....', '..#o#....', '..#oo#...', '..#ooo#..', '..#oooo#.', '..#ddd#..', '..#dd#...', '..#d#....', '..##.....'];
  const D = ['.........', '......##.', '.....#o#.', '....#oo#.', '...#ooo#.', '..#oood#.', '.#ooodd#.', '.#######.', '.........'];
  const COL = { '#': INK, o: GOLD, d: ORANGE };
  const turn = (m) => m[0].split('').map((_, x) => m.map((r) => r[x]).reverse().join(''));   /* 顺时针转 90° */
  let a = R, b = D;
  for (let k = 0; k < 8; k += 2) {
    [[a, k], [b, k + 1]].forEach(([m, i]) => { const ox = i * 10, oy = 28; m.forEach((row, y) => [...row].forEach((ch, x) => { if (COL[ch]) px(ox + x, oy + y, 1, 1, COL[ch]); })); frame('g_arr' + i, ox, oy, 9, 9, 4, 4); });
    a = turn(a); b = turn(b);
  }
  /* 键帽 11×12：没按下 / 按下 */
  Object.keys(GLYPH).forEach((ch, i) => {
    for (const down of [0, 1]) {
      const ox = i * 12, oy = 40 + down * 13;
      px(ox + 1, oy + down, 9, 12 - down, INK); px(ox, oy + 1 + down, 11, 10 - down, INK);
      px(ox + 1, oy + 1 + down, 9, 10 - down, '#C9A77A'); px(ox + 1, oy + 1 + down, 9, 8, WHITE); px(ox + 1, oy + 8 + down, 9, 1, '#EFE3CB');
      for (let k = 0; k < 15; k++) if (GLYPH[ch][k] === '1') px(ox + 4 + (k % 3), oy + 2 + down + ((k / 3) | 0), 1, 1, INK);
      frame('g_key' + ch + (down ? '_d' : ''), ox, oy, 11, 12, 5, 6);
    }
  });
  /* 四个角：框住要动手的那一格 */
  for (const [x, y, dx, dy] of [[1, 82, 1, 1], [20, 82, -1, 1], [1, 101, 1, -1], [20, 101, -1, -1]]) {
    const q = (i, j, n, m, col) => px(dx > 0 ? x + i : x - i - n + 1, dy > 0 ? y + j : y - j - m + 1, n, m, col);
    q(0, 0, 6, 3, INK); q(0, 0, 3, 6, INK); q(1, 1, 4, 1, BUTTER); q(1, 1, 1, 4, BUTTER);
  }
  frame('g_cell', 1, 82, 20, 20, 10, 10);
  /* 光点：大、中、小 */
  px(0, 68, 5, 4, INK); px(1, 67, 3, 6, INK); px(1, 68, 3, 4, GOLD); px(1, 68, 3, 1, WHITE); px(0, 69, 5, 1, INK); px(1, 69, 3, 1, BUTTER); px(1, 71, 3, 1, ORANGE); frame('g_dot0', 0, 67, 5, 6, 2, 3);
  px(8, 68, 4, 4, INK); px(9, 68, 2, 4, INK); px(9, 69, 2, 2, GOLD); px(9, 69, 2, 1, BUTTER); g.clearRect(8, 68, 1, 1); g.clearRect(11, 68, 1, 1); g.clearRect(8, 71, 1, 1); g.clearRect(11, 71, 1, 1); frame('g_dot1', 8, 68, 4, 4, 2, 2);
  const t = new THREE.Texture(c); t.magFilter = THREE.NearestFilter; t.minFilter = THREE.NearestFilter; t.generateMipmaps = false; t.flipY = false; t.colorSpace = THREE.SRGBColorSpace; t.premultiplyAlpha = false; t.needsUpdate = true;
  const atlas = { name: 'guide', texture: t, image: c, size: [W, H], frames, anims: {} };
  for (const k in frames) frames[k].atlas = atlas;
  return atlas;
}

/** w = { cur(), scenes, player, view, plot(), help(), gone(), project(), target(), hint(), mobs(), fishing(), base } */
export function createGuide({ gfx, art, game, w, base }) {
  const own = paint();
  let icons = null;
  loadAtlas(base, 'ui_icons').then((a) => { if (!a.missing) icons = a; });
  let step = null, T = null, sig = '', path = null, pathAt = 0, seekAt = 0, time = 0, avoid = [], keyOf = () => 0, shown = 0;

  /* ---------------- 去哪儿 ---------------- */
  const spotTop = (scene, s) => {
    if (s.tall) return s.y - s.tall;
    let top = s.y - 26;
    for (const p of scene.map.props) if (Math.abs(p.x - s.x) < 14 && Math.abs(p.y - s.y) < 14 && art.has(p.frame)) { const f = art.frame(p.frame); top = Math.min(top, p.y - f.ay); }
    return top;
  };
  function exitTo(scene, to) {
    const ex = (scene.map.exits || []).find((e) => e.to === to); if (!ex) return null;
    const p = w.player, m = 10, in1 = (v, a, b) => (b - a > m * 2 ? Math.max(a + m, Math.min(b - m, v)) : (a + b) / 2);
    const side = ex.x1 - ex.x0 < ex.y1 - ex.y0;
    const x = side ? (ex.x0 < 40 ? ex.x1 - 2 : ex.x0 + 2) : in1(p.x, ex.x0, ex.x1), y = side ? in1(p.y, ex.y0, ex.y1) : (ex.y0 < 40 ? ex.y1 - 2 : ex.y0 + 4);
    return { id: 'exit:' + to, kind: 'exit', x, y, top: y - 14, gate: true };
  }
  const spotOf = (scene, kind, slot) => scene.map.spots.find((s) => s.kind === kind && (slot === undefined || s.slot === slot));
  const atSpot = (scene, s) => (s ? { id: 'spot:' + s.kind + ':' + (s.slot === undefined ? '' : s.slot), kind: 'spot', spot: s, x: s.x, y: s.y + 2, top: spotTop(scene, s) } : null);
  /** 目的地在别的场景：先去哪个出口 */
  function hop(scene, id, to) {
    if (id === 'home') return exitTo(scene, 'town') || null;
    if (id === 'plaza' || (id === 'town' && w.view.visiting)) return atSpot(scene, spotOf(scene, 'tram'));
    if (to === 'plaza') return id === 'town' ? atSpot(scene, spotOf(scene, 'tram')) : exitTo(scene, CHAIN[CHAIN.indexOf(id) - 1]);
    if (to === 'home') return id === 'town' ? atSpot(scene, spotOf(scene, 'door', game.state && game.state.slot)) : exitTo(scene, CHAIN[CHAIN.indexOf(id) - 1]);
    const a = CHAIN.indexOf(id), b = CHAIN.indexOf(to); if (a < 0 || b < 0) return null;
    return exitTo(scene, CHAIN[a + Math.sign(b - a)]);
  }
  /* 挑最近的，已经挑好的不轻易换（别人一走动就换来换去会晕） */
  function nearest(list, prefix) {
    const p = w.player; let best = null, bd = 1e9;
    for (const c of list) { let d = Math.hypot(c.x - p.x, c.y - p.y); if (T && T.id === prefix + c.id) d = d * 0.6 - 12; if (d < bd) { bd = d; best = c; } }
    return best ? { ...best, id: prefix + best.id } : null;
  }
  /** 地里的一格：正对着的那格合适就用它；人站到它旁边去（站在格子上反而够不着） */
  function cellAt(kind, scene, list) {
    const now = w.target(), on = now && now.type === kind ? list.find((c) => Math.abs(c.x - now.wx) < 2 && Math.abs(c.y - now.wy) < 2) : null;
    const t = on ? { ...on, id: kind + ':' + on.id } : nearest(list, kind + ':'); if (!t) return null;
    const p = w.player, by = [[0, 13], [-13, 2], [13, 2], [0, -11]].map(([x, y]) => ({ x: t.x + x, y: t.y + y })).filter((q) => scene.walkable(Math.floor(q.x / TILE), Math.floor(q.y / TILE)));
    const side = by.sort((q, r) => Math.hypot(q.x - p.x, q.y - p.y) - Math.hypot(r.x - p.x, r.y - p.y))[0] || t;
    return { id: t.id, kind, x: side.x, y: side.y, wx: t.x, wy: t.y, px: t.x, py: t.y, top: t.y - 10 };
  }
  const shores = new Map();   /* 场景 → 能站着钓鱼的岸边 */
  function shoreOf(scene) {
    let l = shores.get(scene.map.id); if (l) return l; l = [];
    const { map } = scene;
    for (let y = 1; y < map.h - 1; y++) for (let x = 1; x < map.w - 1; x++) {
      if (!scene.walkable(x, y)) continue;
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) if (scene.isWater(x + dx, y + dy) && scene.isWater(x + dx * 2, y + dy * 2)) { l.push({ id: x + ',' + y, x: x * TILE + 8 + dx * 4, y: y * TILE + 11 + dy * 3, wx: (x + dx) * TILE + 8, wy: (y + dy) * TILE + 8 }); break; }
    }
    /* 有的水边要绕很远才到得了：只留走得到的（从出生点能走到） */
    shores.set(map.id, l); return l;
  }
  function locate(s) {
    const scene = w.cur(), id = scene.map.id;
    const away = id === 'town' && w.view.visiting && (s.own || s.cells || s.points || s.scene !== 'town');
    if (s.scene && (s.scene !== id || away)) return hop(scene, id, s.scene);
    if (s.exit) return exitTo(scene, s.exit);
    if (s.spot) return atSpot(scene, s.own ? spotOf(scene, s.spot, game.state && game.state.slot) : spotOf(scene, s.spot));
    if (s.cells) {
      const plot = w.plot(); if (!plot) return null;
      const f = plot.farm; return cellAt('cell', scene, s.cells.map(([x, y]) => ({ id: x + ',' + y, x: (f.x + x) * TILE + 8, y: (f.y + y) * TILE + 8 })));
    }
    if (s.points) return cellAt('helpcell', scene, s.points.map(([x, y]) => ({ id: x + ',' + y, x, y })));
    if (s.nodes) {
      const t = nearest(scene.map.nodes.filter((n) => s.nodes.includes(n.kind) && n.ready !== false && !n.gone), 'node:');
      return t && { id: t.id, kind: 'node', x: t.x, y: t.y + 6, top: t.y - (t.prop && art.has(t.prop.frame) ? art.frame(t.prop.frame).ay : 16) };
    }
    if (s.mobs) {
      const t = nearest(w.mobs().filter((m) => s.mobs.includes(m.kind)), 'mob:');
      return t && { id: t.id, kind: 'mob', x: t.x, y: t.y, top: t.y - 20, live: t };
    }
    if (s.water) { const t = nearest(shoreOf(scene), 'shore:'); return t && { id: t.id, kind: 'water', x: t.x, y: t.y, top: t.wy - 10, px: t.wx, wx: t.wx, wy: t.wy }; }
    return null;
  }

  function findPath() {
    pathAt = time; path = null;
    if (!T) return;
    const p = w.player, d = Math.hypot(T.x - p.x, T.y - p.y);
    if (d < 14) return;
    path = w.cur().findPath(p.x, p.y, T.x, T.y);
    /* 走不过去的岸边、被围住的点：换下一个近的 */
    if (!path && step && step.water) { const l = shoreOf(w.cur()), i = l.findIndex((s) => 'shore:' + s.id === T.id); if (i >= 0 && l.length > 1) { l.splice(i, 1); T = null; seekAt = 0; } }
  }

  function tick(dt) {
    time += dt;
    if (!step || !own) { T = null; return; }
    if (time >= seekAt) {
      seekAt = time + 0.25;
      const before = T && T.id; T = locate(step);
      if ((T && T.id) !== before) { path = null; pathAt = -9; shown = time; }
    }
    if (T && T.live) { T.x = T.live.x; T.y = T.live.y; T.top = T.y - 20; }
    if (T && !game.paused && time - pathAt > (path ? 0.45 : 0.9)) findPath();
  }

  /* ---------------- 到了没有、该拿什么 ---------------- */
  const dist = () => (T ? Math.hypot((T.wx || T.x) - w.player.x, (T.wy || T.y) - w.player.y) : 1e9);
  const near = () => !!T && !T.gate && dist() < (T.kind === 'water' ? NEAR + 8 : NEAR);
  /** 目的地就是眼下要做事的地方（不是路过的出口） */
  const arrived = () => !!(near() && step && (!step.scene || step.scene === w.cur().map.id));
  function facing() { const t = w.target(); if (!t || !T) return false; return T.kind === t.type && (T.kind === 'spot' ? t.spot === T.spot : T.kind === 'node' ? !t.node || 'node:' + t.node.id === T.id : T.py !== undefined ? Math.abs(t.wx - T.wx) < 2 && Math.abs(t.wy - T.wy) < 2 : true); }

  /* ---------------- 画 ---------------- */
  function iconFrame(name) {
    const s = String(name || '');
    if (s.startsWith('ui:')) return icons && icons.frames['icon_' + s.slice(3)];
    const f = s.startsWith('item:') ? 'item_' + s.slice(5) : s;
    return art.has(f) ? art.frame(f) : null;
  }
  const put = (dyn, name, x, y, z) => dyn.add(own.frames[name], Math.round(x), Math.round(y), z);
  function putIcon(dyn, name, cx, cy, z) { const f = iconFrame(name); if (f) dyn.add(f, Math.round(cx - f.w / 2), Math.round(cy - f.h / 2), z, { noAnchor: true }); return !!f; }

  function draw(dyn, soft) {
    if (!own || !step || !T || game.paused || w.fishing()) return;
    const v = gfx.view, p = w.player, z = Z.fx + 0.4;
    const pop = Math.min(1, (time - shown) / 0.25), rise = Math.round((1 - pop) * 5);
    /* ---- 脚下的光点 ---- */
    const line = [{ x: p.x, y: p.y - 1 }].concat(path && path.length ? path : []);
    if (path && path.length && !near()) {
      let len = 0; const seg = [];
      for (let i = 1; i < line.length && len < TRAIL + 20; i++) { const d = Math.hypot(line[i].x - line[i - 1].x, line[i].y - line[i - 1].y); seg.push([line[i - 1], line[i], len, d]); len += d; }
      const end = Math.min(TRAIL, len - 8);
      for (let d = 14 + ((time * 16) % GAP); d < end; d += GAP) {
        const s = seg.find((q) => d <= q[2] + q[3]) || seg[seg.length - 1], k = s[3] ? (d - s[2]) / s[3] : 0;
        const fade = Math.min(1, (d - 12) / 14, (end - d) / 40 + 0.12) * pop;
        if (fade > 0.05) soft.add(own.frames[fade > 0.6 ? 'g_dot0' : 'g_dot1'], Math.round(s[0].x + (s[1].x - s[0].x) * k), Math.round(s[0].y + (s[1].y - s[0].y) * k), Z.shadow + 0.2, { alpha: Math.min(0.95, fade) });
      }
    }
    /* ---- 牌子 ---- */
    const l = v.x, t = v.y, r = v.x + v.w, b = v.y + v.h;
    const hidden = (x, y) => avoid.some((q) => x > l + q[0] / v.css - 11 && x < l + q[2] / v.css + 11 && y > t + q[1] / v.css - 6 && y < t + q[3] / v.css + 16);
    const seen = (x, y) => x > l + 14 && x < r - 14 && y > t + 14 && y < b - 6;
    const bob = Math.round(Math.sin(time * 4) * 1.5), hx = T.px || T.x;
    const topY = Math.max(T.top, t + 30);                                   /* 高的东西（树、房子）顶出了画面：牌子往下挪一点 */
    if (seen(hx, T.y) && !hidden(hx, topY - 14)) {
      if (T.kind === 'spot' && T.spot.kind === 'xmas_tree' && step.spot === 'xmas_tree') return;   /* 圣诞树头顶本来就有一个晃着的礼物盒 */
      const y = topY - 3 + bob - rise, cy = y - 14;
      const at = arrived(), tool = at && step.tool && game.tool !== step.tool ? step.tool : null;
      if (T.py !== undefined && near() && Math.floor(time * 2.4) % 2) soft.add(own.frames.g_cell, T.px, T.py, Z.shadow + 0.3);
      /* 怪到了跟前：牌子会挡住自己的脸，只留一枚 E */
      if (near() && String(T.id).startsWith('mob:')) { const h = w.hint(); if (h && h.can) put(dyn, 'g_keyE' + (Math.floor(time * 2.4) % 2 ? '_d' : ''), hx - 6, y + 1, z + 0.02); return; }
      put(dyn, 'g_pin', hx, y, z);
      if (tool) {
        putIcon(dyn, 'item:' + tool, hx, cy, z + 0.01);
        const k = keyOf(tool); if (k) put(dyn, 'g_key' + k + (Math.floor(time * 2.4) % 2 ? '_d' : ''), hx + 10, cy + 8, z + 0.02);
      } else {
        putIcon(dyn, step.icon, hx, cy, z + 0.01);
        const h = at && facing() ? w.hint() : null;
        if (h && h.can) put(dyn, 'g_keyE' + (Math.floor(time * 2.4) % 2 ? '_d' : ''), hx + 10, cy + 8, z + 0.02);
      }
      return;
    }
    /* 不在画面里：沿着路走，停在快出画面的地方 */
    const box = { x0: l + 30, x1: r - 30, y0: t + 42, y1: b - 54 };
    const cx = p.x, cy = p.y - 12, inside = (x, y) => x >= box.x0 && x <= box.x1 && y >= box.y0 && y <= box.y1 && !hidden(x, y);
    let ex = null, ey = null, ax = T.x - cx, ay = T.y - cy;
    if (path && path.length > 1) {
      for (let i = 1; i < line.length && ex === null; i++) {
        const A = line[i - 1], B = line[i];
        if (inside(B.x, B.y)) continue;
        for (let k = 0; k <= 8; k++) { const x = A.x + (B.x - A.x) * k / 8, y = A.y + (B.y - A.y) * k / 8; if (!inside(x, y)) break; ex = x; ey = y; }
        if (ex === null) { ex = A.x; ey = A.y; }
        const F = line[Math.min(line.length - 1, i + 2)]; ax = F.x - ex; ay = F.y - ey;
      }
    }
    if (ex === null || Math.hypot(ex - cx, ey - cy) < 34) {
      const m = Math.hypot(ax, ay) || 1; let k = 40;
      while (k < 600 && inside(cx + ax / m * (k + 4), cy + ay / m * (k + 4))) k += 4;
      ex = cx + ax / m * k; ey = cy + ay / m * k;
    }
    const ang = Math.atan2(ay, ax), d = ((Math.round(ang / (Math.PI / 4)) % 8) + 8) % 8, q = d * Math.PI / 4, push = Math.round(Math.abs(Math.sin(time * 4)) * 2);
    ex = Math.max(box.x0, Math.min(box.x1, ex)); ey = Math.max(box.y0, Math.min(box.y1, ey));
    put(dyn, 'g_plate', ex, ey - rise, z);
    putIcon(dyn, step.icon, ex, ey - rise, z + 0.01);
    put(dyn, 'g_arr' + d, ex + Math.cos(q) * (15 + push), ey - rise + Math.sin(q) * (15 + push), z + 0.02);
  }

  let broken = false;
  const safe = (fn, dflt) => (...a) => { if (broken) return dflt; try { return fn(...a); } catch (e) { broken = true; step = null; T = null; console.warn('[guide] 出错，先关掉指路：' + (e && e.message)); return dflt; } };
  return {
    /** 换一个要去的地方（goals.js 的 step；null = 不指了） */
    set(s) { const k = s ? JSON.stringify([s.scene, s.spot, s.own, s.nodes, s.mobs, s.water, s.tool, s.exit, s.cells && 'c', s.points && 'p']) : ''; step = s && (s.scene || s.exit) ? s : null; if (k !== sig) { sig = k; T = null; path = null; seekAt = 0; } else if (step) seekAt = Math.min(seekAt, time); },
    /** 正在指着什么（圣诞树的边上箭头看见这个就让开） */
    busy: () => !broken && !!step && !!T,
    /** 给界面看的：走到没有、还差多远、目的地是什么 */
    info: safe(() => ({ on: !!T, id: T && T.id, near: near(), arrived: arrived(), dist: Math.round(dist()), facing: facing(), x: T && T.x, y: T && T.y }), { on: false }),
    path: () => path,
    /** 哪些地方被界面挡着（CSS 像素的 [左, 上, 右, 下]），牌子别画到底下 */
    avoid(list) { avoid = list || []; },
    keys(fn) { keyOf = fn; },
    env: safe(() => ({ scene: w.cur().map.id, gone: w.gone(), help: w.help(), project: w.project(), visiting: w.view.visiting }), {}),
    tick: safe(tick), draw: safe(draw),
  };
}
