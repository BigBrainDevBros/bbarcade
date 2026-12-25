/* 指路（画在世界里的那一半）：脚下一条往前流的光带（trail.js）通到目的地，目的地上头一个小牌子；
   目的地不在画面里，牌子就停在路快走出画面的地方，带一个箭头。
   该去哪儿由 src/guide/goals.js 算，界面（src/ui/way.js）挑一件，用 world.guide.set(step) 交过来；
   到了跟前，牌子换成「拿哪样工具、按哪个键」。
   去的地方不在眼前这一块：外头是连着的一张大地图，光带直接铺过去——画面附近已经搭好的地方铺到目的地，
   还没搭好的先铺到通往那边的门口，走近了再往前接（接的时候看不出来）。隔着好几个镇太远了，就指最近的电车站。
   该去的总是我自己的镇、我自己镇的野外，不管人这会儿站在路上、广场上还是别人镇上。
   从一个地方走进隔壁，坐标会整个平移：index.js 叫一声 shift(dx, dy)，记着的东西都跟着挪。
   出错只关掉它自己，不影响走路。 */
import { THREE, loadAtlas, TILE, Z } from '../engine/gfx.js';
import { makeRoute, createTrail } from './trail.js';
import { paintPix } from '../ui/pix.js';
import { homeKey, isHomes, plotOf, sceneOf } from './homekey.js';

const NEAR = 40;             // 离目的地这么近：牌子换成按键
const OFF = 26;              // 离线这么远算走岔了，重新找路
const CHAIN = ['town', 'wild', 'wild2', 'wild3'];
/* 走过去还是坐电车（格）：这么远以内走着去；再远就看电车站近不近。TRAM：电车站在镇里、广场里的哪儿 */
const FAR = 120, RIDE = 45, STICK = 18, TRAM = { town: [33.5, 31.4], plaza: [28.6, 34.3] };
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
  /* 小鼠标 11×12，左键亮着 / 按下去：野外砍树、挖矿、打怪是按左键，不是 E */
  const MOUSE = ['...#####...', '.##oo#ww##.', '.#ooo#www#.', '#oooo#wwww#', '#oooo#wwww#', '###########', '#wwwwwwwww#', '#wwwwwwwww#', '#wwwwwwwww#', '.#wwwwwws#.', '.##wwwss##.', '...#####...'];
  for (const down of [0, 1]) {
    const ink = { '#': INK, o: down ? ORANGE : GOLD, w: WHITE, s: '#EFE3CB' };
    MOUSE.forEach((row, y) => [...row].forEach((ch, x) => { if (ink[ch]) px(down * 12 + x, 67 + y, 1, 1, ink[ch]); }));
    frame('g_keyM' + (down ? '_d' : ''), down * 12, 67, 11, 12, 5, 6);
  }
  /* 四个角：框住要动手的那一格 */
  for (const [x, y, dx, dy] of [[1, 82, 1, 1], [20, 82, -1, 1], [1, 101, 1, -1], [20, 101, -1, -1]]) {
    const q = (i, j, n, m, col) => px(dx > 0 ? x + i : x - i - n + 1, dy > 0 ? y + j : y - j - m + 1, n, m, col);
    q(0, 0, 6, 3, INK); q(0, 0, 3, 6, INK); q(1, 1, 4, 1, BUTTER); q(1, 1, 1, 4, BUTTER);
  }
  frame('g_cell', 1, 82, 20, 20, 10, 10);
  /* 图集里没有的几个小图（窝、蛋、钟、留言本、脚印），牌子上也要用 */
  ['egg', 'nest', 'bell', 'book', 'paw'].forEach((n, i) => { paintPix(g, n, 24 + i * 17, 86); frame('pix:' + n, 24 + i * 17, 86, 16, 16, 8, 8); });
  const t = new THREE.Texture(c); t.magFilter = THREE.NearestFilter; t.minFilter = THREE.NearestFilter; t.generateMipmaps = false; t.flipY = false; t.colorSpace = THREE.SRGBColorSpace; t.premultiplyAlpha = false; t.needsUpdate = true;
  const atlas = { name: 'guide', texture: t, image: c, size: [W, H], frames, anims: {} };
  for (const k in frames) frames[k].atlas = atlas;
  return atlas;
}

/** w = { cur(), player, view, plot(), help(), gone(), project(), target(), hint(), mobs(), fishing(), offering() }
    一张大地图还要：regions()（搭好的地方）、atlas（world/atlas.js 整个）、townCount()。没有这几样就照从前那样，一张图一张图地指出口。
    坐标：target()、mobs() 是活动坐标；help() 是我自己镇里头的坐标。 */
export function createGuide({ gfx, art, game, w, base }) {
  const own = paint();
  let quiet = false;
  let icons = null;
  loadAtlas(base, 'ui_icons').then((a) => { if (!a.missing) icons = a; });
  const trail = createTrail(gfx, gfx.scene);
  let step = null, T = null, sig = '', path = null, here = 0, pathAt = 0, seekAt = 0, time = 0, avoid = [], keyOf = () => 0, shown = 0;
  let ox = 0, oy = 0;                                  /* 正在找的那个地方的左上角，在活动坐标里是哪儿 */
  let curKey = '', moved = false, riding = false, fails = 0;
  const placeKey = (scene) => scene.map.key || scene.map.id;
  const me = () => ({ x: w.player.x - ox, y: w.player.y - oy });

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
    const p = me(); let best = null, bd = 1e9;
    for (const c of list) { let d = Math.hypot(c.x - p.x, c.y - p.y); if (T && T.id === prefix + c.id) d = d * 0.6 - 12; if (d < bd) { bd = d; best = c; } }
    return best ? { ...best, id: prefix + best.id } : null;
  }
  /** 地里的一格：正对着的那格合适就用它；人站到它旁边去（站在格子上反而够不着） */
  function cellAt(kind, scene, list) {
    const now = w.target(), on = now && now.type === kind ? list.find((c) => Math.abs(c.x + ox - now.wx) < 2 && Math.abs(c.y + oy - now.wy) < 2) : null;
    const t = on ? { ...on, id: kind + ':' + on.id } : nearest(list, kind + ':'); if (!t) return null;
    const p = me(), by = [[0, 13], [-13, 2], [13, 2], [0, -11]].map(([x, y]) => ({ x: t.x + x, y: t.y + y })).filter((q) => scene.walkable(Math.floor(q.x / TILE), Math.floor(q.y / TILE)));
    const side = by.sort((q, r) => Math.hypot(q.x - p.x, q.y - p.y) - Math.hypot(r.x - p.x, r.y - p.y))[0] || t;
    return { id: t.id, kind, x: side.x, y: side.y, wx: t.x, wy: t.y, px: t.x, py: t.y, top: t.y - 10 };
  }
  const shores = new Map();   /* 哪个地方（T1 和 T2 的河不是一条）→ 能站着钓鱼的岸边，那个地方自己的坐标 */
  function shoreOf(scene) {
    const key = placeKey(scene); let l = shores.get(key); if (l) return l; l = [];
    const { map } = scene;
    for (let y = 1; y < map.h - 1; y++) for (let x = 1; x < map.w - 1; x++) {
      if (!scene.walkable(x, y)) continue;
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) if (scene.isWater(x + dx, y + dy) && scene.isWater(x + dx * 2, y + dy * 2)) { l.push({ id: x + ',' + y, x: x * TILE + 8 + dx * 4, y: y * TILE + 11 + dy * 3, wx: (x + dx) * TILE + 8, wy: (y + dy) * TILE + 8 }); break; }
    }
    /* 有的水边要绕很远才到得了：只留走得到的（从出生点能走到） */
    shores.set(key, l); return l;
  }
  /** 目的地的坐标（站的地方、对着的格、牌子的高低）一起挪 */
  function push(t, dx, dy) { for (const k of ['x', 'wx', 'px']) if (t[k] !== undefined) t[k] += dx; for (const k of ['y', 'wy', 'py', 'top']) if (t[k] !== undefined) t[k] += dy; }
  /** 就在这个地方里头找（scene 可以是隔壁的地方，off = 它的左上角在活动坐标里的哪儿） */
  function locateIn(scene, s, off) {
    ox = off ? off.x : 0; oy = off ? off.y : 0;
    const t = seek(scene, s);
    if (t && !t.live) push(t, ox, oy);
    ox = oy = 0; return t;
  }
  function seek(scene, s) {
    if (s.spot) return atSpot(scene, s.own ? spotOf(scene, s.spot, game.state && game.state.slot) : spotOf(scene, s.spot, s.slot));
    if (s.cells) {
      const plot = scene.map.key ? plotOf(scene.map, game.state && game.state.slot) : w.plot(); if (!plot) return null;
      const f = plot.farm; return cellAt('cell', scene, s.cells.map(([x, y]) => ({ id: x + ',' + y, x: (f.x + x) * TILE + 8, y: (f.y + y) * TILE + 8 })));
    }
    if (s.points) return cellAt('helpcell', scene, s.points.filter((q) => !q[2] || !scene.map.key || q[2] === scene.map.key).map(([x, y]) => ({ id: x + ',' + y, x, y })));
    if (s.nodes) {
      const t = nearest(scene.map.nodes.filter((n) => s.nodes.includes(n.kind) && n.ready !== false && !n.gone), 'node:');
      return t && { id: t.id, kind: 'node', x: t.x, y: t.y + 6, top: t.y - (t.prop && art.has(t.prop.frame) ? art.frame(t.prop.frame).ay : 16) };
    }
    if (s.mobs) {
      if (ox || oy) return null;                          /* 小怪只有走进去了才有：人还在门外就先指门口 */
      const t = nearest(w.mobs().filter((m) => s.mobs.includes(m.kind)), 'mob:');
      return t && { id: t.id, kind: 'mob', x: t.x, y: t.y, top: t.y - 20, live: t };
    }
    if (s.water) { const t = nearest(shoreOf(scene), 'shore:'); return t && { id: t.id, kind: 'water', x: t.x, y: t.y, top: t.wy - 10, px: t.wx, wx: t.wx, wy: t.wy }; }
    return null;
  }
  function locate(s) {
    const scene = w.cur(), id = scene.map.id;
    if (id !== 'home' && w.atlas && w.regions && scene.map.key) return locateFar(scene, s);
    const away = id === 'town' && w.view.visiting && (s.own || s.slot !== undefined || s.spot === 'bell' || s.cells || s.points || s.scene !== 'town');
    if (id === 'home' && s.scene === 'home' && w.view.home && !w.view.home.mine) return hop(scene, id, 'town');      /* 要去的是自己家，这会儿在别人家串门：先出门 */
    if (s.scene && (s.scene !== id || away)) return hop(scene, id, s.scene);
    if (s.exit) return exitTo(scene, s.exit);
    return locateIn(scene, s, null);
  }

  /* ---------------- 一张大地图上怎么去 ---------------- */
  const towns = () => (w.townCount ? w.townCount() : 1);
  const myTown = () => (game.state && game.state.town) || w.view.town || 'T1';
  const loaded = (key) => w.regions().find((r) => placeKey(r) === key) || null;
  const locked = (door) => !!door.need && !!(game.rules && game.rules.hasGear) && !game.rules.hasGear(game.state, door.need);
  const doorOf = (a, b) => w.atlas.doors(a, towns()).find((d) => d.to === b);
  /** 一道门在活动坐标里的哪儿（back：往这一边退几像素） */
  function doorAt(from, a, b, back) { const d = doorOf(a, b), q = d && w.atlas.doorPoint(a, d, back), o = w.atlas.offset(a, from); return q && o ? { x: q.x + o.x, y: q.y + o.y, door: d } : null; }
  /** 顺着门走过去大概多少格；to = 那个地方里的哪一点（格） */
  function farTo(from, route, to) {
    const p = w.player, last = route[route.length - 1], o = w.atlas.offset(last, from); let x = p.x, y = p.y, sum = 0;
    const leg = (q) => { const a = Math.abs(q.x - x), b = Math.abs(q.y - y); sum += Math.max(a, b) + 0.414 * Math.min(a, b); x = q.x; y = q.y; };
    for (let i = 0; i < route.length - 1; i++) { const q = doorAt(from, route[i], route[i + 1], 0); if (q) leg(q); }
    leg({ x: to[0] * TILE + o.x, y: to[1] * TILE + o.y }); return sum / TILE;
  }
  /** 太远了：返回最近的电车站在哪个地方；走着去就好 = null。选定了不轻易换，走两步又变主意会晕 */
  function rideFrom(from, route, dest) {
    if (!route.some((k) => k.startsWith('road:'))) return null;                 /* 不出镇的事都走着去 */
    const E = game.content && game.content.ECON; if (E && ((game.state && game.state.coins) || 0) < E.tramFare) return null;
    const { atlas } = w, P = atlas.place(dest), foot = farTo(from, route, P.kind === 'plaza' ? TRAM.plaza : [P.w / 2, P.h / 2]);
    if (foot <= FAR + (riding ? -STICK : STICK)) return null;
    const end = P.kind === 'plaza' ? 'plaza' : atlas.keyOf('town', P.town); let best = null, bd = 1e9;
    for (const k of new Set([...route, ...atlas.doors(from, towns()).map((d) => d.to)])) {
      const q = atlas.place(k); if (!TRAM[q.kind] || k === end) continue;
      const r = atlas.route(from, k, towns()), d = r ? farTo(from, r, TRAM[q.kind]) : 1e9; if (d < bd) { bd = d; best = k; }
    }
    return best && bd + RIDE < foot ? best : null;
  }
  /** 在哪一块：一个镇有好几张图，家在哪条街就去哪条街；收购站、公告板这些只有镇中心有 */
  function destOf(scene, from, kind, s, town) {
    const { atlas } = w, slot = game.state && game.state.slot;
    if (kind === 'home' || (kind === 'town' && (s.own || s.cells))) return homeKey(town, slot);
    if (kind === 'town' && s.slot !== undefined) return homeKey(town, s.slot);
    if (s.points) {                                                    /* 要帮忙的菜可能在好几条街上：先帮眼前这条，再去门最少的那条 */
      const keys = [...new Set(s.points.map((q) => q[2]).filter(Boolean))]; if (keys.includes(from)) return from;
      const far = (k) => { const r = atlas.route(from, k, towns()); return r ? r.length : 99; };
      if (keys.length) return keys.sort((a, b) => far(a) - far(b))[0];
      return homeKey(town, slot);
    }
    if (s.water && scene.map.id === 'street' && kind === 'town' && atlas.place(from).town === town && shoreOf(scene).length) return from;     /* 这条街自己有水 */
    return atlas.keyOf(kind, town);
  }
  function locateFar(scene, s) {
    const from = placeKey(scene), { atlas } = w;
    /* 串门的时候，收购站、水边这些谁都能用的，就用眼前这个镇的；钟只能敲自己镇的 */
    const here = isHomes(scene.map.id) && w.view.visiting && s.scene === 'town' && !s.own && s.slot === undefined && s.spot !== 'bell' && !s.cells && !s.points;
    const kind = s.exit || s.scene, dest = destOf(scene, from, kind, s, here ? atlas.place(from).town : myTown());
    const all = atlas.route(from, dest, towns()); if (!all) return null;
    const stop = rideFrom(from, all, dest); riding = !!stop;
    const route = stop ? atlas.route(from, stop, towns()) : all, last = route.length - 1;
    const sub = stop ? { spot: 'tram' } : kind === 'home' ? { spot: 'door', own: true } : s;
    const door = (i) => doorOf(route[i], route[i + 1]);
    let i = 0; while (i < last && loaded(route[i + 1]) && !locked(door(i))) i++;
    /* 刚才已经铺到更前头的门口了：人往回退两步、那边收掉了，也不缩回来 */
    if (T && T.gate && T.to) { const k = route.indexOf(T.at); if (k > i && route[k + 1] === T.to && !route.slice(i, k).some((_, n) => locked(door(i + n)))) i = k; }
    if (i === last && !s.exit) {
      const t = locateIn(loaded(route[last]) || scene, sub, last ? atlas.offset(route[last], from) : null);
      if (t) return { ...t, at: route[last], final: !stop && kind !== 'home', tram: !!stop };
    }
    if (!last) return null;
    if (i === last) i--;
    /* 过得去的门：一直铺到门那边两步远，跟着光走自然就走进去了；锁着的、那边还没搭好的，停在门这边 */
    const q = doorAt(from, route[i], route[i + 1], !locked(door(i)) && loaded(route[i + 1]) ? -28 : 14); if (!q) return null;
    return { id: 'exit:' + route[i] + '>' + route[i + 1], kind: 'exit', x: q.x, y: q.y, top: q.y - 14, gate: true, at: route[i], to: route[i + 1] };
  }
  /** 从我这儿到目的地要穿过的几道门 */
  function doorsTo() {
    const from = placeKey(w.cur()), route = T.at && T.at !== from ? w.atlas.route(from, T.at, towns()) : null; if (!route) return [];
    return route.slice(1).map((k, i) => doorAt(from, route[i], k, 0)).filter(Boolean);
  }

  function findPath() {
    const old = path; pathAt = time; path = null;
    if (!T) return;
    const p = w.player, d = Math.hypot(T.x - p.x, T.y - p.y);
    if (d < 14) return;
    /* 新线接着旧线的花样往下流：脚下这一点在两条线上是同一个相位 */
    const ph = old ? (old.ph || 0) + here - (old.n - 1) : null;
    path = makeRoute(w.cur(), p, T, doorsTo()); here = 0; fails = path ? 0 : fails + 1;
    if (path && ph !== null) path.ph = (ph + path.n - 1) % 38;
    /* 走不过去的岸边、被围住的点：换下一个近的 */
    if (!path && step && step.water) { const l = shoreOf((T.at && loaded(T.at)) || w.cur()), i = l.findIndex((s) => 'shore:' + s.id === T.id); if (i >= 0 && l.length > 1) { l.splice(i, 1); T = null; seekAt = 0; } }
  }

  /** 人走到线上的哪儿了；返回离线有多远 */
  function follow() {
    const p = w.player; let best = here, bd = 1e9;
    for (let i = Math.max(0, here - 24), e = Math.min(path.n - 1, here + 72); i <= e; i++) { const d = Math.hypot(path.x[i] - p.x, path.y[i] - p.y); if (d < bd) { bd = d; best = i; } }
    here = best; return bd;
  }

  function tick(dt) {
    time += dt;
    const k = placeKey(w.cur());
    if (k !== curKey) { if (!moved) { T = null; path = null; seekAt = 0; } curKey = k; }   /* 没说平移就换了地方 = 坐车、进屋、被打晕：旧的都不算了 */
    moved = false;
    if (!step || !own) { T = null; return; }
    if (time >= seekAt) {
      seekAt = time + 0.25;
      const was = T; T = locate(step);
      if ((T && T.id) !== (was && was.id)) {
        /* 同一趟路往前接了一段：旧的留到新的算出来，不从头亮起 */
        if (was && T && was.at && T.at && (was.gate || T.gate)) pathAt = -9; else { path = null; pathAt = -9; shown = time; }
        fails = 0;
      }
    }
    if (T && T.live) { T.x = T.live.x; T.y = T.live.y; T.top = T.y - 20; }
    if (!T || game.paused) return;
    /* 照着走就一直用这条线，花样不会重来；走岔了、怪跑开了才重新找路 */
    const lost = path ? pathAt < 0 || follow() > OFF || Math.hypot(path.x[path.n - 1] - T.x, path.y[path.n - 1] - T.y) > (T.live ? 14 : 40) : true;
    if (lost && time - pathAt > (path ? 0.3 : 0.9 * Math.min(5, Math.max(1, fails)))) findPath();
  }

  /* ---------------- 到了没有、该拿什么 ---------------- */
  const dist = () => (T ? Math.hypot((T.wx || T.x) - w.player.x, (T.wy || T.y) - w.player.y) : 1e9);
  const near = () => !!T && !T.gate && dist() < (T.kind === 'water' ? NEAR + 8 : NEAR);
  /** 目的地就是眼下要做事的地方（不是路过的出口） */
  const arrived = () => !!(near() && step && (T.final !== undefined ? T.final : !step.scene || step.scene === sceneOf(w.cur().map.id)));
  function facing() { const t = w.target(); if (!t || !T) return false; return T.kind === t.type && (T.kind === 'spot' ? t.spot === T.spot : T.kind === 'node' ? !t.node || 'node:' + t.node.id === T.id : T.py !== undefined ? Math.abs(t.wx - T.wx) < 2 && Math.abs(t.wy - T.wy) < 2 : true); }

  /** 站在那格旁边、只是脸没朝着它：按哪边就对上了（'up' | 'down' | 'left' | 'right'；转个身也对不上 = null，得先挪一步）。
      13 和 world/index.js 的 probeTarget 是同一个数：脸前面 13 像素那一点落在哪格，对着的就是哪格 */
  const FACE = [['up', 0, -13], ['down', 0, 13], ['left', -13, 0], ['right', 13, 0]];
  function turn() {
    if (!T || T.kind !== 'cell' || !arrived() || facing()) return null;
    const dx = T.wx - w.player.x, dy = T.wy - (w.player.y - 3), f = FACE.find(([, x, y]) => Math.abs(dx - x) < 7 && Math.abs(dy - y) < 7);
    return f ? f[0] : null;
  }

  /* ---------------- 画 ---------------- */
  function iconFrame(name) {
    const s = String(name || '');
    if (s.startsWith('pix:')) return own && own.frames[s];
    if (s.startsWith('ui:')) return icons && icons.frames['icon_' + s.slice(3)];
    const f = s.startsWith('item:') ? 'item_' + s.slice(5) : s;
    return art.has(f) ? art.frame(f) : null;
  }
  const put = (dyn, name, x, y, z) => dyn.add(own.frames[name], Math.round(x), Math.round(y), z);
  function putIcon(dyn, name, cx, cy, z) { const f = iconFrame(name); if (f) dyn.add(f, Math.round(cx - f.w / 2), Math.round(cy - f.h / 2), z, { noAnchor: true }); return !!f; }

  function draw(dyn, soft) {
    if (!own || !step || !T || quiet || game.paused || w.fishing()) { trail.hide(); return; }
    const v = gfx.view, p = w.player, z = Z.fx + 0.4;
    const pop = Math.min(1, (time - shown) / 0.25), rise = Math.round((1 - pop) * 5);
    /* ---- 脚下的光带 ---- */
    const ring = T.py === undefined && !T.live && !T.gate;
    if (path && path.n - here > (ring ? 14 : 20)) trail.draw(path, here, p, time, pop, ring); else trail.hide();
    /* ---- 牌子 ---- */
    const l = v.x, t = v.y, r = v.x + v.w, b = v.y + v.h;
    const hidden = (x, y) => avoid.some((q) => x > l + q[0] / v.css - 11 && x < l + q[2] / v.css + 11 && y > t + q[1] / v.css - 6 && y < t + q[3] / v.css + 16);
    const seen = (x, y) => x > l + 14 && x < r - 14 && y > t + 14 && y < b - 6;
    const bob = Math.round(Math.sin(time * 4) * 1.5), hx = T.px || T.x;
    const topY = Math.max(T.top, t + 30);                                   /* 高的东西（树、房子）顶出了画面：牌子往下挪一点 */
    if (seen(hx, T.y) && !hidden(hx, topY - 14)) {
      if (T.kind === 'spot' && T.spot.kind === 'xmas_tree' && step.spot === 'xmas_tree') return;   /* 圣诞树头顶本来就有一个晃着的礼物盒 */
      const nest = T.kind === 'spot' && T.spot.kind === 'nest';
      if (nest && !(near() && facing()) && w.offering && w.offering()) return;                      /* 窝边叼着东西的小动物头顶已经有一个泡泡，不再叠一块牌子 */
      const y = topY - 3 + bob - rise, cy = y - 14;
      const at = arrived(), tool = at && step.tool && game.tool !== step.tool ? step.tool : null;
      if (T.py !== undefined && near() && Math.floor(time * 2.4) % 2) soft.add(own.frames.g_cell, T.px, T.py, Z.shadow + 0.3);
      /* 怪到了跟前、走到窝边：牌子会挡住自己的脸、地里最下面那行菜，只留一枚 E */
      if (near() && (String(T.id).startsWith('mob:') || (nest && facing()))) { const h = w.hint(); if (h && h.can) put(dyn, (h.mouse ? 'g_keyM' : 'g_keyE') + (Math.floor(time * 2.4) % 2 ? '_d' : ''), hx - 6, y + 1, z + 0.02); return; }
      put(dyn, 'g_pin', hx, y, z);
      if (tool) {
        putIcon(dyn, 'item:' + tool, hx, cy, z + 0.01);
        const k = keyOf(tool); if (k) put(dyn, 'g_key' + k + (Math.floor(time * 2.4) % 2 ? '_d' : ''), hx + 10, cy + 8, z + 0.02);
      } else {
        putIcon(dyn, step.icon, hx, cy, z + 0.01);
        const h = (at || T.tram) && facing() ? w.hint() : null;
        if (h && h.can) put(dyn, (h.mouse ? 'g_keyM' : 'g_keyE') + (Math.floor(time * 2.4) % 2 ? '_d' : ''), hx + 10, cy + 8, z + 0.02);
      }
      return;
    }
    /* 不在画面里：沿着路走，停在快出画面的地方 */
    const box = { x0: l + 30, x1: r - 30, y0: t + 42, y1: b - 64 };                /* 底下让出快捷栏和它上头那句提示 */
    const cx = p.x, cy = p.y - 12, inside = (x, y) => x >= box.x0 && x <= box.x1 && y >= box.y0 && y <= box.y1 && !hidden(x, y);
    let ex = null, ey = null, ax = T.x - cx, ay = T.y - cy;
    if (path) {
      for (let i = here; i < path.n; i++) {
        if (inside(path.x[i], path.y[i])) continue;
        const a = Math.max(here, i - 1), f = Math.min(path.n - 1, i + 30); ex = path.x[a]; ey = path.y[a]; ax = path.x[f] - ex; ay = path.y[f] - ey; break;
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
  const safe = (fn, dflt) => (...a) => { if (broken) return dflt; try { return fn(...a); } catch (e) { broken = true; step = null; T = null; trail.hide(); console.warn('[guide] 出错，先关掉指路：' + (e && e.message)); return dflt; } };
  return {
    /** 换一个要去的地方（goals.js 的 step；null = 不指了） */
    set(s) { const k = s ? JSON.stringify([s.scene, s.spot, s.own, s.slot, s.nodes, s.mobs, s.water, s.tool, s.exit, s.cells && 'c', s.points && 'p']) : ''; step = s && (s.scene || s.exit) ? s : null; if (k !== sig) { sig = k; T = null; path = null; seekAt = 0; riding = false; } else if (step) seekAt = Math.min(seekAt, time); },
    /** 从一个地方走进隔壁：活动坐标整个平移，记着的都跟着挪；不重新找路、不重新亮起 */
    shift: safe((dx, dy) => {
      moved = true;
      if (path) for (let i = 0; i < path.n; i++) { path.x[i] += dx; path.y[i] += dy; }
      if (T) push(T, dx, dy);
      trail.shift(dx, dy);
    }),
    /** 光带上往前这么多像素的那一点（替他走过去的时候一截一截跟着光走）；快到了就是目的地 */
    ahead: safe((d) => (!T ? null : path && here + d < path.n - 1 ? { x: path.x[here + d], y: path.y[here + d] } : { x: T.x, y: T.y }), null),
    /** 先别画（敲钟玩一局的时候）：要去哪儿照样记着，玩完接着指 */
    hush(on) { quiet = !!on; },
    /** 正在指着什么（圣诞树的边上箭头看见这个就让开） */
    busy: () => !broken && (quiet || (!!step && !!T)),
    /** 给界面看的：走到没有、还差多远、目的地是什么 */
    info: safe(() => ({ on: !!T, id: T && T.id, near: near(), arrived: arrived(), dist: Math.round(dist()), facing: facing(), turn: turn(), gate: !!(T && T.gate), tram: !!(T && T.tram), x: T && T.x, y: T && T.y }), { on: false }),
    path: () => path,
    /** 哪些地方被界面挡着（CSS 像素的 [左, 上, 右, 下]），牌子别画到底下 */
    avoid(list) { avoid = list || []; },
    keys(fn) { keyOf = fn; },
    env: safe(() => ({ scene: sceneOf(w.cur().map.id), place: placeKey(w.cur()), gone: w.gone(), help: w.help(), project: w.project(), visiting: w.view.visiting }), {}),
    tick: safe(tick), draw: safe(draw),
  };
}
