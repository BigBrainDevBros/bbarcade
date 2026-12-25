/* 世界里和圣诞礼物有关的画：
   - 圣诞树：能走过去拆礼物；还没拆时树上头漂着一个小盒子，树在画面外就在屏幕边上指路；
   - 圣诞帽：戴着的人走到哪儿雪花飘到哪儿（自己和别的真人玩家都一样）；
   - 家里的雪花水晶球（整间屋子下雪）和玩具小火车（绕着圈跑）。
   附近每个地方的树都画（站在镇外也看得见）；屏幕边上的箭头只指我现在这个镇的那棵。飘着的雪花记的是活动坐标，换了原点由 shift 平移。
   领礼物本身在 net/xmas.js，拆的画面在 ui/xmas.js。这里出了错只关掉这里，不影响别的。 */
import { TILE, Z, zOf } from '../engine/gfx.js';
import { HOME_W, HOME_H, HOME_ORIGIN } from './maps.js';
import { dxOf, dyOf } from './near.js';

const BOX = ['mini_r', 'mini_g', 'mini_b'];
const FLAKES = 110;                      /* 屋里同时飘着几片雪 */
const CARS = 3;                          /* 车头 + 两节车厢 */

export function createXmasWorld({ game, art, gfx, effects }) {
  const ok = !(art.byName.xmas || { missing: true }).missing;   /* 图没加载出来：礼物照样能拆，只是不画这些 */
  const meta = ok ? (art.byName.xmas.raw || {}).train || null : null;
  const HAT = ((game.content.CLOTHES || {}).hat_santa || {}).idx;
  const flakes = [];                     /* 帽子上飘下来的：{ x, y, vx, vy, t, life, k, ph } */
  const room = Array.from({ length: FLAKES }, () => ({ x: Math.random(), y: Math.random(), v: 9 + Math.random() * 13, k: Math.random() < 0.5 ? 0 : Math.random() < 0.7 ? 1 : 2, ph: Math.random() * 6 }));
  const next = new WeakMap();            /* 每个人下一片雪花什么时候掉 */
  let open = false, askAt = -1, told = false, puffAt = 0, time = 0;

  /** 这个账号还有没有礼物等着拆（一秒问一次就够） */
  function claimable() {
    if (time < askAt) return open;
    askAt = time + 1;
    let v = null; try { v = game.backend.xmas && game.backend.xmas.view(); } catch (e) { v = null; }
    open = !!(v && v.phase === 'open' && !v.mine);
    return open;
  }
  /* 每张地图里的树：树在搭地图时就摆好了，找一次记着 */
  const trees = new WeakMap(), none = [];
  function treesOf(scene) {
    const map = scene && scene.map; if (!map || !map.spots) return none;
    let l = trees.get(map); if (!l) trees.set(map, (l = map.spots.filter((s) => s.kind === 'xmas_tree'))); return l;
  }

  /** 点在树身上也算点到树（树很高，只认脚底那一小块不好点） */
  function treeAt(scene, wx, wy) {
    for (const s of treesOf(scene)) if (Math.abs(wx - s.x) < (s.y - wy) * -0.34 + s.tall * 0.42 && wy <= s.y && wy > s.y - s.tall) return s;
    return null;
  }
  const hint = () => (claimable() ? '拆圣诞礼物' : '圣诞树');

  /* 走着的时候一路掉雪花，站着不动偶尔掉一片 */
  function trail(a, dt) {
    if (!a || !a.look || a.look.hat !== HAT) return;
    const at = next.get(a) || 0;
    if (!ok || time < at) return;
    next.set(a, time + (a.moving ? 0.045 + Math.random() * 0.05 : 0.5 + Math.random() * 0.6));
    if (flakes.length > 240) return;
    flakes.push({ x: a.x + (Math.random() - 0.5) * 18, y: a.y - 24 - Math.random() * 10, vx: (Math.random() - 0.5) * 8, vy: 11 + Math.random() * 9, t: 0, life: 1.2 + Math.random() * 0.9, k: Math.random() < 0.2 ? 0 : Math.random() < 0.6 ? 1 : 2, ph: Math.random() * 6, foot: a.y + 2 + Math.random() * 3 });
  }

  /** 每帧：people = 画面里的人（Actor），scene = 现在的场景，furn = 家里摆着的 [{ item, x, y }] */
  function tick(dt, scene, people, furn) {
    time += dt;
    for (const a of people) trail(a, dt);
    for (let i = flakes.length - 1; i >= 0; i--) {
      const f = flakes[i]; f.t += dt; f.y += f.vy * dt; f.x += (f.vx + Math.sin(f.t * 3 + f.ph) * 7) * dt;
      if (f.t > f.life || f.y > f.foot) flakes.splice(i, 1);
    }
    if (scene.map.id === 'home') {
      if (furn.some((f) => f.item.id === 'f_snowglobe')) for (const r of room) { r.y += (r.v * dt) / ((HOME_H + 1.6) * TILE); if (r.y > 1) { r.y = 0; r.x = Math.random(); } }
      if (meta && time > puffAt) { puffAt = time + 0.42; for (const f of furn) if (f.item.id === 'f_train') { const c = carAt(f, 0); effects.push({ anim: 'xpuff', x: Math.round(c.x), y: Math.round(c.y - 9), t: 0 }); } }
    }
    /* 刚进镇、还没拆：说一声就行 */
    if (!told && time > 2.5 && scene.map.id === 'town' && !game.paused && claimable()) { told = true; game.ui.toast('圣诞树下有你的一份礼物！', 'good'); }
  }
  const leave = () => { flakes.length = 0; };
  /** 活动坐标的原点换了：身后飘着的雪花一起平移 */
  function shift(dx, dy) { for (const f of flakes) { f.x += dx; f.y += dy; f.foot += dy; } }

  /* 第 i 节车现在在哪儿、朝哪边：绕椭圆顺时针开，车与车隔着差不多一样长的一段路 */
  function carAt(f, i) {
    const { cx, cy, rx, ry, ax, ay } = meta; let a = time * 1.15 + (f.i || 0) * 1.7;
    for (let k = 0; k < i; k++) a -= 12.5 / Math.hypot(rx * Math.sin(a), ry * Math.cos(a));
    const h = Math.atan2(ry * Math.cos(a), -rx * Math.sin(a));
    return { x: f.px - ax + cx + rx * Math.cos(a), y: f.py - ay + cy + ry * Math.sin(a), d: ((Math.round(h / (Math.PI / 4)) % 8) + 8) % 8, v: cy + ry * Math.sin(a) };
  }

  /** 画（在 dyn.begin 和 dyn.end 之间叫）。scene = 我现在这个地方；regions = 附近的地方（不给就只有这一个） */
  const alone = [null];
  function draw(dyn, scene, furn, regions) {
    if (!ok) return;
    const v = gfx.view, z = Z.fx - 0.2;
    for (const f of flakes) dyn.add(art.frame('xflake_' + f.k), f.x, f.y, z);
    if (scene.map.id === 'home') {
      for (const f of furn) {
        const base = zOf(f.py);
        if (f.item.id === 'f_snowglobe') { const k = Math.floor(time * 6 + f.i) % 4; dyn.add(art.frame(k ? 'f_snowglobe_' + k : 'f_snowglobe'), f.px, f.py, base + 0.0002); }
        if (f.item.id === 'f_train' && meta) {
          const at = (y) => base + 0.0002 + y * 0.00001;
          dyn.add(art.frame('f_train_mid'), f.px - meta.ax + meta.mid[0], f.py - meta.ay + meta.mid[1], at(meta.midFoot));
          for (let i = 0; i < CARS; i++) { const c = carAt(f, i); dyn.add(art.frame('train_' + i + '_' + c.d), c.x, c.y, at(c.v)); }
        }
      }
      if (furn.some((f) => f.item.id === 'f_snowglobe')) {
        const x0 = HOME_ORIGIN.x * TILE, w = HOME_W * TILE, y0 = 6, h = (HOME_ORIGIN.y + HOME_H) * TILE - y0 - 2;
        for (const r of room) dyn.add(art.frame('xflake_' + r.k), Math.max(x0, Math.min(x0 + w - 3, x0 + r.x * w + Math.sin(time * 0.9 + r.ph) * 5)), y0 + r.y * h, z);
      }
      return;
    }
    if (!claimable()) return;
    let seen = false; if (!regions) { alone[0] = scene; regions = alone; }
    for (const r of regions) for (const s of treesOf(r)) {
      const sx = s.x + dxOf(r), sy = s.y + dyOf(r), bob = Math.round(Math.sin(time * 3 + s.x) * 2), y = sy - s.tall - 13 + bob;
      dyn.add(art.frame(BOX[Math.floor(time * 0.8) % 3]), sx, y, Z.fx);
      dyn.add(art.frame('xptr_2'), sx, y + 9, Z.fx);
      const k = Math.floor(time * 3), a = art.anim('xspark');
      if (a) dyn.add(art.frame(a.frames[Math.floor(time * a.fps) % a.frames.length]), sx - 14 + ((k * 11) % 29), sy - 4 - ((k * 23) % Math.max(20, s.tall - 6)), z);
      if (sx > v.x + 6 && sx < v.x + v.w - 6 && y > v.y + 8 && sy - s.tall * 0.5 < v.y + v.h) seen = true;
    }
    const s = treesOf(scene)[0];
    if (!s || seen || scene.map.id !== 'town' || game.paused || (game.world && game.world.guide && game.world.guide.busy())) return;
    /* 树不在画面里：在屏幕边上指一下（正在指路时让开，免得两个箭头打架） */
    const cx = v.x + v.w / 2, cy = v.y + v.h / 2, dx = s.x + dxOf(scene) - cx, dy = s.y + dyOf(scene) - s.tall * 0.5 - cy;
    const mx = v.w / 2 - 20, top = v.h / 2 - 34, bot = v.h / 2 - 48, my = dy < 0 ? top : bot;
    const k = Math.min(mx / Math.max(1, Math.abs(dx)), my / Math.max(1, Math.abs(dy)), 1), d = ((Math.round(Math.atan2(dy, dx) / (Math.PI / 4)) % 8) + 8) % 8;
    const push = Math.round(Math.abs(Math.sin(time * 4)) * 2), ang = d * (Math.PI / 4), px = cx + dx * k, py = cy + dy * k;
    dyn.add(art.frame(BOX[Math.floor(time * 0.8) % 3]), px, py + 7, Z.fx);
    dyn.add(art.frame('xptr_' + d), Math.round(px + Math.cos(ang) * (13 + push)), Math.round(py + Math.sin(ang) * (13 + push)), Z.fx);
  }

  const wrap = (fn, d) => { let broken = false; return (...a) => { if (broken) return d; try { return fn(...a); } catch (e) { broken = true; console.warn('[xmas] 出错，先关掉：' + (e && e.message)); return d; } }; };
  return { hint: wrap(hint, '圣诞树'), claimable: wrap(claimable, false), treeAt: wrap(treeAt, null), tick: wrap(tick), draw: wrap(draw), leave, shift: wrap(shift) };
}
