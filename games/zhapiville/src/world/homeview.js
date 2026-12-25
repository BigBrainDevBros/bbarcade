/* 屋里会变的那些：窗外的天色和雪、照进来的光、炉火；和摆家具时的样子。
   - 拿着家具（或者正挪着一件）对着地板：先看得见它摆下去的样子，占哪几格、能不能放，一眼就清楚；
   - 床、衣柜收不回背包，可以整件挪：对着按 R，走到新地方按 E 放下，再按 R 就不挪了。
   屋子本身是一整张画（maps.js 的 house_room），宠物在 pets.js / petroom.js。画没加载出来就只是不画这些。 */
import { TILE, Z, zOf } from '../engine/gfx.js';
import { HOME_W, HOME_H, HOME_ORIGIN as O, HEARTH } from './maps.js';
import { HOME, FURNITURE } from '../data/content.js';

const WALL_Y = O.y * TILE - 15;                         /* 挂墙的东西，底边在哪儿（护墙板上头一点） */

export function createHomeView({ game, art, player, inside, mine, items, hour, snow }) {
  const ok = !(art.byName.house || { missing: true }).missing, a1 = { alpha: 1 }, NOANCHOR = { noAnchor: true, alpha: 1 };
  let moving = -1, tool = null;

  /* ---------------- 摆在哪儿 ---------------- */
  const meta = (id) => FURNITURE[id] || { w: 1, h: 1 };
  /** 手里正要摆的：{ id, i }，i = 正在挪的那件是第几件（从背包拿的是 -1）；没有是 null */
  function carry() {
    if (!inside() || !mine()) { moving = -1; return null; }
    if (moving >= 0 && (tool !== game.tool || !items()[moving])) moving = -1;      /* 换了手里的东西：不挪了 */
    if (moving >= 0) return { id: items()[moving].id, i: moving };
    return FURNITURE[game.tool] ? { id: game.tool, i: -1 } : null;
  }
  const errAt = (c, x, y) => game.rules.placeError(items(), c.id, x, y, c.i);
  /** (wx, wy) 指着的这格，摆下去左上角是哪格。dir：键盘走过去摆的，大件往面前那边伸，别压着自己；鼠标点的，点哪儿哪儿是中间 */
  function spotAt(wx, wy, dir) {
    const c = carry(); if (!c) return null;
    const m = meta(c.id), w = m.w || 1, h = m.h || 1, tx = Math.floor(wx / TILE) - O.x, ty = Math.floor(wy / TILE) - O.y;
    if (tx < 0 || tx >= HOME_W || ty >= HOME_H) return null;
    const fit = (v, size, max) => Math.max(0, Math.min(max - size, v));
    let x = fit(tx - (dir === 'left' ? w - 1 : dir === 'right' ? 0 : (w - 1) >> 1), w, HOME_W), y = 0;
    if (m.wall) { if (ty > 0) return null; return { x, y: 0, id: c.id, i: c.i, bad: errAt(c, x, 0), wx: (O.x + tx) * TILE + 8, wy: O.y * TILE - 8 }; }
    if (ty < 0) return null;
    y = fit(ty - (dir === 'up' ? h - 1 : dir ? 0 : (h - 1) >> 1), h, HOME_H);
    return { x, y, id: c.id, i: c.i, bad: errAt(c, x, y), wx: (O.x + tx) * TILE + 8, wy: (O.y + ty) * TILE + 8 };
  }
  /** 一件家具画在哪儿（世界像素，脚底中间） */
  function footOf(it) {
    const m = meta(it.id), w = m.w || 1, h = m.h || 1; const x = (O.x + it.x + w / 2) * TILE;
    return { m, w, h, x, y: m.wall ? WALL_Y : (O.y + it.y + h) * TILE - (m.flat ? 0 : 2), frame: m.fish ? 'f_giant_' + m.fish : it.id };
  }
  /** 屋里摆着的：给场景的物件 extra，和能对着的 list */
  function build() {
    const list = [], extra = []; carry();
    items().forEach((it, i) => {
      if (i === moving) return;                         /* 正挪着：拿在手上，原地就不画了 */
      const f = footOf(it), { m, w, h, x, y } = f;
      /* 大鱼木牌正好挂在窗上：先把那扇窗糊成墙，免得牌子底下露出半截窗框 */
      if (m.fish && ok) for (const wx of HOME.win) if (wx >= it.x && wx < it.x + w) extra.push({ frame: 'wallfix_' + wx, x: (O.x + wx) * TILE + 8, y: 11, flat: true, nofoot: true, foot: [0, 0] });
      extra.push({ frame: f.frame, x, y, flat: !!m.flat, nofoot: !!m.wall || !!m.flat, foot: [w * TILE - 4, Math.min(10, h * TILE - 4)] });
      list.push({ i, item: it, meta: m, px: x, py: y, x, y: m.wall ? y - 2 : y - (m.flat ? h * TILE / 2 : 4) });
    });
    return { list, extra };
  }
  /** 开始挪第 i 件 / 不挪了 */
  function lift(i) { moving = i; tool = game.tool; }
  const drop = () => { const was = moving >= 0; moving = -1; return was; };

  /* ---------------- 画 ---------------- */
  const sky = () => { const h = hour(); return h >= 6.5 && h < 16.8 ? 'day' : (h >= 5 && h < 6.5) || (h >= 16.8 && h < 19) ? 'dusk' : 'night'; };
  function draw(dyn, soft, time, target) {
    if (!ok || !inside()) return;
    const s = sky(), cold = snow ? '_s' : '', fl = art.anim('win_flake'), fire = art.anim('hearth_fire');
    for (const wx of HOME.win) {
      const x = (O.x + wx) * TILE + 8;
      dyn.add(art.frame('win_' + s + cold), x, 14, Z.decal + 0.2);
      if (snow && fl) dyn.add(art.frame(fl.frames[Math.floor(time * fl.fps + wx * 1.7) % fl.frames.length]), x, 14, Z.decal + 0.3);
      if (s === 'day' && wx !== HOME.win[3]) { NOANCHOR.alpha = 0.8; soft.add(art.frame('beam'), (O.x + wx) * TILE, 50, Z.ground + 0.45, NOANCHOR); }
    }
    if (fire) dyn.add(art.frame(fire.frames[Math.floor(time * fire.fps) % fire.frames.length]), HEARTH.x, HEARTH.y, Z.decal + 0.2);
    a1.alpha = (s === 'night' ? 1 : s === 'dusk' ? 0.85 : 0.6) * (0.9 + 0.1 * Math.sin(time * 7) * Math.sin(time * 2.3)); soft.add(art.frame('warm'), HEARTH.x, 62, Z.ground + 0.46, a1);
    if (target && target.type === 'floor') ghost(soft, time, target);
  }
  function ghost(soft, time, t) {
    const f = footOf(t), y0 = f.m.wall ? WALL_Y - 16 : (O.y + t.y) * TILE, cell = art.frame(t.bad ? 'fp_no' : 'fp_ok');
    NOANCHOR.alpha = 0.9;
    for (let y = 0; y < f.h; y++) for (let x = 0; x < f.w; x++) soft.add(cell, (O.x + t.x + x) * TILE, y0 + y * TILE, f.m.wall ? zOf(WALL_Y) + 0.0001 : Z.ground + 0.52, NOANCHOR);
    a1.alpha = t.bad ? 0.35 : 0.68 + 0.12 * Math.sin(time * 5); soft.add(art.frame(f.frame), f.x, f.y, f.m.flat ? Z.ground + 0.53 : zOf(f.y) + 0.0002, a1);
  }
  return { carry, spotAt, build, lift, drop, draw, ready: ok };
}
