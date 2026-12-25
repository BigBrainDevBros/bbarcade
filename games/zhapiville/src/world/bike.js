/* 自行车：每人一辆。平时停在自家灶台左边，走到旁边按 E（或者点它）骑上，再按 E 下车，车就停在脚边。
   - 自己的车在哪儿看存档（rules/bike.js 的 bikeView）；正骑着是这里记的。上下车的那一下先按这里的画，等存档跟上；
   - 骑着的人（自己、别人）由 rider() 画，代替平常那个站着的人；轮子、脚踏跟着走过的路转，不跟时间转，所以快慢都对得上；
   - 别人的车跟着位置里的 b 走（写法见 data/bike.js）：看得见他骑、他停在哪儿、他按铃。没听说他骑走了的，就停在他家灶台边。别人的车只能看；
   - 停着的车不挡路：谁都能从它身上走过去，不会把人卡在墙角。
   坐标：停着的车记的是那个地方自己的；车印子、上车那一下记的是活动坐标，换了原点由 shift 平移。
   出了错只关掉这里，人照样走路。 */
import { Z, zOf } from '../engine/gfx.js';
import { hashStr } from '../rules/rng.js';
import { BIKE, BIKE_COLORS, parked, tagOf } from '../data/bike.js';
import { createRiders } from './bike-art.js';
import { homeKey, plotOf } from './homekey.js';

const HOME = { x: 112, y: 73 };          /* 停在家的时候：离这块地左上角多少像素（灶台在它右边，房子在它左后面） */
const TURN = 13;                         /* 走几像素换一拍脚踏（一圈八拍） */
const LIFT = 7;                          /* 骑着的人比站着高多少：头顶的名字、表情跟着往上让 */
const HOP = 0.17;                        /* 迈上车要几秒 */
const NEAR = 260;                        /* 离自己的车这么近算“还在它旁边” */
const DIRV = { left: [-1, 0], right: [1, 0], up: [0, -1], down: [0, 1] }, SIDE = { left: 'side', right: 'side', up: 'up', down: 'down' }, BACK = { left: 'right', right: 'left', up: 'down', down: 'up' };
const FLIP = { flipX: true };

export function createBike(ctx) {
  const { game, art, effects, player, peers, cur, factory, party, soon } = ctx;
  const atlas = art.byName.bike || { missing: true }, riders = createRiders(atlas, factory), ok = riders.ok;
  const colors = (atlas.raw && atlas.raw.colors) || [], xmas = !!window.TOWN_XMAS;
  const colorOf = (uid) => hashStr('bike:' + uid) % BIKE_COLORS;
  let time = 0, riding = false, hop = null, pace = 0, ringN = 0, ringT = -9, sinceT = -99, bareT = -999, rode = 0;
  let local = null, chain = Promise.resolve(), waiting = 0;       /* local：刚停下、存档还没跟上时车在哪儿 { at, x, y, f }（at 是 '' = 停回家了） */
  let slide = null;                      /* 车从脚下挪到停的地方那一小段 */
  let was = null, close = false;         /* 上一帧车停在外头哪儿；人还在不在它旁边 */
  const last = new Map();                /* 别人的车：uid → { tag, t }，人走远了还记着，满十分钟当它回家了 */
  const tracks = [];                     /* 雪地里的车印子（活动坐标） */

  /* ---------------- 车停在哪儿 ---------------- */
  const outdoors = () => { const c = cur(); return !!c && !c.map.indoor; };
  const act = (a) => { waiting++; chain = chain.then(() => game.act({ ...a, quiet: true })).catch(() => {}).then(() => { if (--waiting === 0) local = null; }); };
  /** 自己的车停在外头哪儿；在家、正骑着都是 null */
  const away = () => (riding ? null : local ? (local.at ? local : null) : game.rules.bikeView(game.state, game.now()));
  const homeOf = (plot) => ({ x: plot.ox * 16 + HOME.x, y: plot.oy * 16 + HOME.y });
  const homeAt = () => homeKey((game.state && game.state.town) || 'T1', game.state && game.state.slot);
  /** 自己的车，换成活动坐标 { x, y, f, home }；那个地方没搭出来（离得远）、正骑着都是 null */
  function mine() {
    if (!ok || riding || !outdoors() || !game.state) return null;
    const b = away(), r = ctx.region(b ? b.at : homeAt()); if (!r) return null;
    if (b) return { x: b.x + r.dx, y: b.y + r.dy, f: b.f, home: false };
    const p = plotOf(r.map, game.state.slot); if (!p) return null;
    const h = homeOf(p); return { x: h.x + r.dx, y: h.y + r.dy, f: 0, home: true };
  }
  /** 下车的时候停哪儿：脚边；在自家院子里、离车位不远，就停回车位；在别人家地里，推到人家门口外头，别压着菜 */
  function choose() {
    const c = cur(), px = Math.round(player.x), py = Math.round(player.y), yard = (p) => px >= p.ox * 16 && px <= p.ox * 16 + 160 && py >= p.oy * 16 + 56 && py <= p.oy * 16 + 190;
    const f = player.dir === 'left' ? 1 : player.dir === 'right' ? 0 : player.ride && player.ride.face === 'left' ? 1 : 0;
    const inside = (x, y) => ({ at: c.key, x: Math.max(0, Math.min(c.pxW, x)), y: Math.max(0, Math.min(c.pxH, y)), f });
    for (const p of c.map.plots || []) {
      const own = c.key === homeAt() && p.slot === game.state.slot, h = homeOf(p);
      if (own && (yard(p) || Math.hypot(px - h.x, py - h.y) < 44)) return { at: '' };
      if (yard(p)) return inside(p.ox * 16 + 142, p.oy * 16 + 204);
    }
    const free = (x, y) => !ctx.blocked(x - 9, y - 4, x + 9, y);
    const side = DIRV[player.dir][0] ? [[0, -5], [0, 7]] : [[17, 0], [-17, 0], [0, -6]];
    for (const [dx, dy] of side) if (free(px + dx, py + dy)) return inside(px + dx, py + dy);
    return inside(px, py);
  }

  /* ---------------- 上车、下车、按铃 ---------------- */
  function mount() {
    const b = mine(); if (!b || riding) return;
    if (party.playing()) return game.ui.toast('玩完这一局再骑', 'info');
    const c = cur(), stand = !c.blocked(b.x - 4, b.y - 4, b.x + 4, b.y);         /* 车贴着墙、人站不过去的：车过来 */
    if (away()) act({ type: 'bike_ride' });
    local = null; slide = null; riding = true; pace = rode = 0; sinceT = time;
    hop = { t: 0, x0: player.x, y0: player.y, x1: stand ? b.x : player.x, y1: stand ? b.y : player.y, bx: b.x, by: b.y, f: b.f };
    player.dir = b.f ? 'left' : 'right'; game.sfx.play('step'); soon();
  }
  function off() {
    if (!riding) return;
    if (hop) { player.x = hop.x1; player.y = hop.y1; hop = null; }
    const p = choose(); riding = false; player.ride = null; bareT = time; soon();
    local = p; if (p.at) act({ type: 'bike_park', at: p.at, x: p.x, y: p.y, f: p.f }); else if (!waiting) { if (game.state && game.state.bike) act({ type: 'bike_ride' }); else local = null; }
    was = p.at ? p : null; close = true;
    const m = mine(); if (m) { const d = Math.hypot(m.x - player.x, m.y - player.y); slide = d > 3 && d < 260 ? { x: player.x - m.x, y: player.y - m.y, t: 0, T: Math.max(0.12, d / 260) } : null; }
    game.sfx.play('step');
  }
  function ring() {
    if (!riding || time - ringT < 0.32) return;
    ringT = time; ringN = (ringN + 1) % 10; if (player.ride) player.ride.ding = 0;
    game.sfx.play('bikebell'); soon();
  }

  /* ---------------- 骑着的人 ---------------- */
  const newRide = (a, color) => ({ color, look: null, set: null, dir: a.dir, turn: 0, face: a.dir === 'left' ? 'left' : 'right', x: a.x, y: a.y, d: Math.random() * TURN * 8, still: 9, t: 0, puff: 0, mark: 0, ding: 9 });
  function roll(a, dt) {
    const r = a.ride, d = Math.hypot(a.x - r.x, a.y - r.y), v = DIRV[a.dir];
    r.t += dt; r.ding += dt;
    if (d > 0.05 && d < 60) { r.d += d; r.puff += d; r.mark += d; r.still = 0; } else r.still += dt;
    /* 掉头：中间先转过侧面（正面），不是一下子翻过来 */
    if (a.dir !== r.dir) {
      if (r.turn > 0) { if ((r.turn -= dt) <= 0) r.dir = a.dir; }
      else if (BACK[r.dir] === a.dir) { r.dir = DIRV[r.dir][0] ? 'down' : r.face; r.turn = 0.07; } else r.dir = a.dir;
    } else r.turn = 0;
    if (DIRV[a.dir][0]) r.face = a.dir;
    r.x = a.x; r.y = a.y;
    const seen = Math.abs(a.x - player.x) < 340 && Math.abs(a.y - player.y) < 240; if (!seen) { r.puff = r.mark = 0; return; }
    /* 后轮扬起的一点土（雪沫） */
    const wx = a.x - v[0] * 12, wy = a.y - (v[1] > 0 ? 6 : 0);
    if (r.puff > 26) { r.puff = 0; const n = snowy() ? 'run_snow' : 'run_dust'; if (effects.length < 120 && art.anim(n)) effects.push({ anim: n, x: Math.round(wx), y: Math.round(wy), t: 0, z: zOf(a.y) - 0.0003 }); }
    if (r.mark > 5) { if (snowy()) { const w = v[0] ? 4 : 1, h = v[0] ? 1 : 4;      /* 一截一截的，像胎纹 */ if (tracks.length > 150) tracks.shift(); tracks.push({ x: Math.round(wx - (v[0] > 0 ? w : 0)), y: Math.round(wy) - (v[1] > 0 ? h : 1), w, h, t: 0 }); } r.mark = 0; }
  }
  const snowy = () => { const c = cur(); return xmas || (!!c && c.kind === 'wild3'); };
  const NOTE = { flipX: false };
  /** 画一个骑着车的人（代替平常那个）。没在骑、图没有，就返回 false，照平常画 */
  function rider(dyn, soft, a) {
    if (a === player && hop) {                                   /* 正往车上迈：车停着，人跳过去 */
      const k = hop.t / HOP, f = a.frame(); bikeAt(dyn, soft, hop.bx + (hop.x1 === hop.bx ? 0 : (hop.x1 - hop.bx) * k), hop.by + (hop.y1 === hop.by ? 0 : (hop.y1 - hop.by) * k), hop.f, colorOf(ctx.myUid()), false);
      if (f) dyn.add(f, a.x, a.y - Math.round(Math.sin(k * Math.PI * 0.6) * 8), zOf(a.y) + 0.001, a.dir === 'left' ? FLIP : undefined);
      return true;
    }
    const r = a.ride; if (!r) return false;
    if (r.look !== a.look) { r.look = a.look; r.set = riders.of(a.look, r.color); }
    if (!r.set) return false;
    const side = SIDE[r.dir], n = Math.floor(r.d / TURN) % 8, f = r.set.frames[side + '_' + (r.still > 0.1 ? 's' + (Math.floor(r.t * 1.6) % 2) : side === 'side' ? n : n >> 1)];
    NOTE.flipX = r.dir === 'left';
    soft.add(art.frame(side === 'side' ? 'bike_shadow' : 'shadow'), a.x, a.y, Z.shadow, SOFT);
    dyn.add(f, a.x, a.y, zOf(a.y), NOTE);
    const up = a.frame(), tall = up ? Math.max(0, up.h - 32) : 0;
    if (a.emote && art.has(a.emote)) dyn.add(art.frame(a.emote), a.x, a.y - 30 - LIFT - tall + Math.round(Math.sin(time * 6)), Z.fx);
    if (r.ding < 0.33) { const v = DIRV[r.dir]; dyn.add(art.frame('ding_' + Math.min(2, Math.floor(r.ding * 9))), a.x + (v[0] ? v[0] * 9 : 11), a.y - (v[0] ? 25 : 19), zOf(a.y) + 0.0004); }
    return true;
  }

  /* ---------------- 停着的车 ---------------- */
  const SOFT = { alpha: 1 };
  function bikeAt(dyn, soft, x, y, f, color, snow) {
    const n = 'bike_' + colors[color] + '_' + (snow ? 1 : 0); if (!art.has(n)) return;
    soft.add(art.frame('bike_shadow'), x, y, Z.shadow, SOFT);
    dyn.add(art.frame(n), x, y, zOf(y), f ? FLIP : undefined);
  }
  const TRACK = { noAnchor: true, alpha: 1, w: 1, h: 1, tint: null }, DEEP = [0.5, 0.58, 0.74], THIN = [0.17, 0.13, 0.2];      /* 雪山上是厚雪，压出来发蓝；镇上只有薄薄一层，淡淡一道 */
  function draw(dyn, soft) {
    if (!ok || !outdoors()) return;
    const deep = cur().kind === 'wild3'; TRACK.tint = deep ? DEEP : THIN;
    for (const t of tracks) { TRACK.w = t.w; TRACK.h = t.h; TRACK.alpha = (deep ? 0.5 : 0.2) * Math.min(1, (5 - t.t) / 3); soft.add(art.frame('bike_dot'), t.x, t.y, Z.shadow - 0.1, TRACK); }
    const me = ctx.myUid(), m = mine(), cold = snowy();
    if (m) { const k = slide ? 1 - slide.t / slide.T : 0; bikeAt(dyn, soft, Math.round(m.x + (slide ? slide.x * k : 0)), Math.round(m.y + (slide ? slide.y * k : 0)), m.f, colorOf(me), cold && time - bareT > 40); }
    const v = ctx.gfx.view, show = (x, y, f, uid) => { if (x > v.x - 24 && x < v.x + v.w + 24 && y > v.y - 8 && y < v.y + v.h + 30) bikeAt(dyn, soft, x, y, f, colorOf(uid), cold); };
    /* 别人停在外头的 */
    for (const [uid, o] of last) { const p = o.tag && uid !== me ? parked(o.tag) : null, r = p && ctx.region(p.at); if (r) show(p.x + r.dx, p.y + r.dy, p.f, uid); }
    /* 停在自家灶台边的：没听说他骑走了 */
    for (const t of ctx.towns()) if (t.region) for (const p of t.region.map.plots) {
      const w = t.bySlot.get(p.slot), o = w && last.get(w.uid); if (!w || w.uid === me || (o && o.tag)) continue;
      const h = homeOf(p); show(h.x + t.region.dx, h.y + t.region.dy, 0, w.uid);
    }
  }

  /* ---------------- 每帧 ---------------- */
  function tick(dt) {
    if (!ok) return;
    time += dt;
    if (riding && (party.playing() || !outdoors())) off();          /* 敲钟玩一局的时候不骑车 */
    if (hop) { hop.t += dt; const k = Math.min(1, hop.t / HOP); player.x = hop.x0 + (hop.x1 - hop.x0) * k; player.y = hop.y0 + (hop.y1 - hop.y0) * k; if (k >= 1) { hop = null; sinceT = time; } }
    if (slide && (slide.t += dt) >= slide.T) slide = null;
    if (riding && !hop) { if (!player.ride) player.ride = newRide(player, colorOf(ctx.myUid())); const d0 = player.ride.d; roll(player, dt); rode += player.ride.d - d0; if (player.ride.still > 0.12) pace = 0; }
    for (const [uid, p] of peers) {
      const tag = p.b || '', o = last.get(uid), a = p.actor; last.set(uid, { tag, t: time }); if (!a) continue;
      if (tag[0] !== 'r') { a.ride = null; continue; }
      if (!a.ride) a.ride = newRide(a, colorOf(uid));
      roll(a, dt);
      if (o && o.tag[0] === 'r' && o.tag !== tag) { a.ride.ding = 0; if (Math.abs(a.x - player.x) < 280 && Math.abs(a.y - player.y) < 190) game.sfx.play('bikebell'); }
    }
    for (const [uid, o] of last) if (time - o.t > BIKE.awayMs / 1000) last.delete(uid);
    for (let i = tracks.length - 1; i >= 0; i--) if ((tracks[i].t += dt) > 5) tracks.splice(i, 1);
    watch();
  }
  /** 看着自己停在外头的车：人走开的那一刻记下时间（十分钟从那时算起）；一直在旁边就隔几分钟记一次，免得守着它它却走了 */
  function watch() {
    if (riding) { was = null; return; }
    const b = away(), r = b && outdoors() ? ctx.region(b.at) : null;
    if (!b) { if (was && close) { const q = ctx.region(was.at); if (q) puff(was.x + q.dx, was.y + q.dy); } was = null; return; }
    const near = !!r && Math.hypot(b.x + r.dx - player.x, b.y + r.dy - player.y) < NEAR, age = b.t ? game.now() - b.t : 0, left = close && !near && !!was;
    if (!waiting && ((left && age > 4000) || (near && age > BIKE.awayMs * 0.4))) act({ type: 'bike_park', at: b.at, x: b.x, y: b.y, f: b.f });
    was = b; close = near;
  }
  function puff(x, y) { if (art.anim('dust')) for (const dx of [-9, 0, 9]) effects.push({ anim: 'dust', x: x + dx, y, t: 0 }); }

  /* ---------------- 给 world/index.js 用的 ---------------- */
  /** 这个点离自己的车近不近：{ d, t }；不近是 null */
  function near(wx, wy, slack) {
    const b = mine(); if (!b) return null;
    const d = Math.hypot((b.x - wx) * 0.75, b.y - 8 - wy); return d < 13 + slack ? { d, t: { type: 'bike', wx: b.x, wy: b.y - 7 } } : null;
  }
  /** 提示条：对着车写“骑车”；骑着的时候，对着能进的门、能开的铺子照常写，别的只在刚上车和停下来时写“下车”。不归这里管的返回 undefined */
  function hint(t) {
    if (hop) return null;
    if (t && t.type === 'bike') return { text: '骑车', can: true };
    if (!riding || through(t)) return undefined;
    return time - sinceT < 5 ? { text: '下车 · R 按铃', can: true } : player.ride && player.ride.still > 0.4 ? { text: '下车', can: true } : null;
  }
  /** 骑着的时候按 E，这样的东西是下了车接着就去办（人、门、铺子）；地里的活、树、矿、怪只下车，免得误锄一下。
      刚骑上还没走开的也只下车：自家的车就在灶台边，不然骑上再按一次就成了做饭 */
  const through = (t) => !!t && rode > 24 && (t.type === 'peer' || t.type === 'spot');
  function shift(dx, dy) {
    for (const t of tracks) { t.x += dx; t.y += dy; }
    if (hop) { hop.x0 += dx; hop.y0 += dy; hop.x1 += dx; hop.y1 += dy; hop.bx += dx; hop.by += dy; }
    for (const a of [player, ...[...peers.values()].map((p) => p.actor)]) if (a && a.ride) { a.ride.x += dx; a.ride.y += dy; }
  }

  let broken = false;
  const safe = (fn, d) => (...a) => { if (broken || !ok) return d; try { return fn(...a); } catch (e) { broken = true; riding = false; hop = null; player.ride = null; console.warn('[bike] 出错，先关掉：' + (e && e.message)); return d; } };
  return {
    on: () => riding, busy: () => !!hop, lift: (a) => (a.ride ? LIFT : 0), through,
    /** 这一帧跑几倍速：蹬起来有个加速 */
    pace: (dt) => { pace = Math.min(1, pace + dt / BIKE.ramp); return 1.1 + (BIKE.ride - 1.1) * (1 - (1 - pace) * (1 - pace)); },
    mount: safe(mount), off: safe(off), ring: safe(ring), tick: safe(tick), draw: safe(draw), rider: safe(rider, false), near: safe(near, null), hint: safe(hint), shift: safe(shift),
    /** 传送到了别处：地上的印子不要了 */
    enter: safe(() => { tracks.length = 0; slide = null; close = false; }),
    /** 报给别人的那一小截 */
    tag: safe(() => (riding ? 'r' + ringN : tagOf(away())), ''),
    /** 地图上标的：{ at, x, y, home }（那个地方自己的坐标）；正骑着是 null */
    where: safe(() => { if (riding || !game.state) return null; const b = away(); return b ? { at: b.at, x: b.x, y: b.y, home: false } : { at: homeAt(), x: 0, y: 0, home: true }; }, null),
    /** 自己这辆停着的样子（图集里的名字） */
    frame: safe(() => 'bike_' + colors[colorOf(ctx.myUid())] + '_0', ''),
    /** 给“怎么玩”的小画用：这身打扮骑着自己的车的某一帧。{ canvas, x, y, w, h, ax, ay } */
    sprite: safe((look, name) => { const s = riders.of(look, colorOf(ctx.myUid())), f = s && s.frames[name]; return f ? { canvas: s.image, x: f.x, y: f.y, w: f.w, h: f.h, ax: f.ax, ay: f.ay } : null; }, null),
    debug: () => ({ last, tracks, mine: mine(), hop, broken, ok }),
  };
}
