/* 敲钟玩一局（世界这一半）：广场上的钟、从天上掉下来的星星、进镇的大史莱姆、赢了以后头上的皇冠。
   谁敲的、谁捡了哪颗、它还有多少血，都由 net/fun.js 说了算（全镇一个样）；这里只管演出来、把我做的事报上去。
   星星落在哪儿、大史莱姆往哪儿跳：拿那一局的种子现算，各人的浏览器算出来一样（地图自己就是固定的，不看后来盖的东西）。
     抢星星        走过去就捡到，先到先得；蓝的大星值三颗
     大史莱姆进镇   靠近了按 E 或者点它，空手也能打；地上亮红圈的时候躲开，砸到只会被弹开，不掉血
   在别的场景（家里、野外、广场）只收到横幅，按“去”自己走回来（go）。
   一张大地图：一局只在一个镇里（频道是哪个镇的，f.town）。那个镇在画面附近就画（站在镇外的路上也看得见），人在那个镇里才能捡、能打。
   走出那个镇不马上断：过几秒没回来才换频道，正玩着的多等一会儿（在边界上来回走不会一断一连）；真走了，玩到哪儿算到哪儿，别人照玩。
   星星、史莱姆的位置记的是活动坐标：照那个镇现在在哪儿（region.dx / dy）算，原点换了由 shift 平移。
   出错就只关掉这一块：钟还在，别的照常玩。 */
import { TILE, Z, zOf } from '../engine/gfx.js';
import { T as G } from './maps.js';
import { PARTY, townName } from '../data/content.js';
import { STAR, BOSS, slimePlan, starPlan } from '../rules/party.js';
import { createFun } from '../net/fun.js';
import { createLit, nightOf } from './lit.js';
import { createNear, dxOf, dyOf } from './near.js';

/* ---------------- 位置：只看地图，不看图集，也不看运行时加的东西 ---------------- */
/* 高的东西背后别落星星（会被挡住）：[多宽, 往上多高]。没写的按小东西算 */
const TALL = { station: [70, 60], seed_shop: [58, 58], market_board: [56, 44], well: [60, 44], bell: [46, 52], tree_oak_a: [34, 42], tree_oak_b: [34, 42], tree_pine: [26, 40], tram_stop: [26, 40], lamp: [14, 34], fence_v: [10, 22], fence_h: [22, 16], fence_h_l: [22, 16], fence_h_r: [22, 16] };   /* 栅栏头尾和中间量得一样：星星落哪儿不能变，新旧网页要对得上 */
const LATER = [['clock', 36, 72, 'clock_tower'], ['tree', 42, 66, 20.25, 27.6]];      /* 以后会盖的钟楼、圣诞树 */
const centre = (map) => { const s = (map.spots || []).find((p) => p.kind === 'bell'); return s ? { x: s.x, y: s.y } : { x: (map.w * TILE) / 2, y: (map.h * TILE) / 2 }; };
export function starSpots(map) {
  const c = centre(map), boxes = [];
  for (const p of map.props) { if (p.deco || p.flat || p.fx || p.look) continue;   /* 每个镇自己立的东西（looks.js）不算：没刷新的老页面不知道有它，两边的星星得落在同样的地方 */
    const b = TALL[p.frame] || [30, 26]; boxes.push([p.x - b[0] / 2 - 4, p.y - b[1], p.x + b[0] / 2 + 4, p.y + 7]); }
  for (const [, w, h, a, b] of LATER) { const s = typeof a === 'string' ? (map.projectSites || {})[a] : { x: a * TILE, y: b * TILE }; if (s) boxes.push([s.x - w / 2 - 4, s.y - h, s.x + w / 2 + 4, s.y + 7]); }
  const farm = (x, y) => map.plots.some((p) => x > (p.farm.x - 1) * TILE && x < (p.farm.x + 9) * TILE && y > (p.farm.y - 1) * TILE && y < (p.farm.y + 7) * TILE);
  const out = [];
  for (let y = c.y - 158; y <= c.y + 86; y += 12) for (let x = c.x - 190; x <= c.x + 190; x += 12) {
    const t = map.at(Math.floor(x / TILE), Math.floor((y - 3) / TILE));
    if (t < G.dirt || farm(x, y) || boxes.some((b) => x > b[0] && x < b[2] && y > b[1] && y < b[3])) continue;
    out.push({ x: Math.round(x), y: Math.round(y) });
  }
  return out;
}
/** 每颗星落在哪儿：和刚落下的几颗离开一点，别扎堆 */
export function starPlaces(spots, plan) {
  const out = [];
  for (const s of plan) {
    let k = Math.floor(s.r * spots.length);
    for (let n = 0; n < 40 && out.slice(-6).some((o) => Math.hypot(o.x - spots[k].x, o.y - spots[k].y) < 58); n++) k = (k + 37) % spots.length;
    out.push(spots[k]);
  }
  return out;
}
/* 大史莱姆落脚的空地（格子）：都量过，不压着房子、井和钟 */
const PADS = [[28, 33], [23.5, 33.2], [33, 33.2], [24.5, 25], [31.6, 25], [33, 29.6], [23, 29.6], [28, 23.9]];
export function bossPlaces(map, plan) {
  let at = 0; const out = [];
  for (const h of plan) {
    if (out.length) { const near = PADS.map((p, i) => i).filter((i) => i !== at && Math.hypot(PADS[i][0] - PADS[at][0], PADS[i][1] - PADS[at][1]) < 9.6); at = near[Math.floor(h.r * near.length)]; }
    out.push({ x: Math.round(PADS[at][0] * TILE), y: Math.round(PADS[at][1] * TILE) });
  }
  return out;
}

const SWING = 3.4;                        /* 敲一下晃多久（秒） */
const PICK = 14, PICK_BIG = 19;           /* 走到多近就算捡到 */
const HIT_FAR = 30;                       /* 离它的身子多近够得着 */
const BODY = { rx: 31, ry: 11 };          /* 脚下那一圈：站不进它肚子里 */
const SLAM = { rx: 52, ry: 30 };          /* 砸下来弹开多大一圈（和地上的红圈差不多） */
const CROWN_MS = 12000;
const STAY = 2.5, STAY_PLAY = 9;          /* 进了另一个镇几秒才换频道；正玩着一局的时候 */
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

export function createParty(ctx) {
  const { game, art } = ctx, near = createNear(ctx);
  const off = { enter() {}, shift() {}, tick() {}, draw() {}, ahead: () => null, at: () => null, hint: () => null, use() {}, bellHint: () => null, ring() {}, go() {}, playing: () => false, lean: () => null, fun: null };
  let P; try { P = make(ctx, near); } catch (e) { console.warn('[party] 没开起来：' + (e && e.message)); return { ...off, draw: (dyn) => drawBells(art, near, dyn, null, 0) }; }
  let broken = false;
  const safe = (fn, dflt) => (...a) => {
    if (broken) return dflt;
    try { return fn(...a); } catch (e) { broken = true; console.warn('[party] 出错，先关掉敲钟玩一局：' + (e && e.message)); game.emit('party', { type: 'off' }); return dflt; }
  };
  return {
    enter: safe(P.enter), shift: safe(P.shift), tick: safe(P.tick), ahead: safe(P.ahead, null), at: safe(P.at, null), hint: safe(P.hint, null), use: safe(P.use), ring: safe(P.ring, false), bellHint: safe(P.bellHint, null), go: safe(P.go),
    /* 钟单独画：这一块坏了，钟也还挂在架子上 */
    draw(dyn, soft) { try { drawBells(art, near, dyn, broken ? null : P.site(), broken ? 0 : P.swing()); } catch (e) { /* 没有图 */ } if (!broken) safe(P.draw)(dyn, soft); },
    get fun() { return broken ? null : P.fun(); },
    /** 界面（ui/party.js）装好了：敲钟时让它打开挑玩法的小窗 */
    onPick(fn) { P.picker = fn; },
    boss: safe(P.bossNow, null),
    /** 我正在玩这一局吗（界面、指路、镜头看这个让开） */
    playing: safe(P.playing, false),
    /** 镜头往哪边让一点：{ x, y } 美术像素 */
    lean: safe(P.lean, null),
    /** 钟在哪儿（美术像素）；不在镇上时是 null */
    bellAt: safe(P.bellPos, null),
  };
}

/* 附近每个镇都有一口钟；只有正在玩（刚敲）的那个镇的在晃：site = 那个镇的地方，a = 晃到多歪 */
const bellOf = new WeakMap();
function drawBells(art, near, dyn, site, a) {
  if (!art.has('bell_b0')) return;
  for (const t of near.towns()) {
    const map = t.region.map; let p = bellOf.get(map);
    if (p === undefined) { p = map.props.find((q) => q.frame === 'bell') || null; bellOf.set(map, p); }
    if (!p) continue;
    const s = t.region === site ? a : 0, k = Math.abs(s) < 0.12 ? 0 : (Math.abs(s) < 0.55 ? 1 : 2) + (s < 0 ? 2 : 0), x = p.x + dxOf(t.region), y = p.y + dyOf(t.region), z = zOf(y) + 0.0004;
    dyn.add(art.frame('bell_b' + k), x, y - 30, z);
    if (typeof window !== 'undefined' && window.TOWN_XMAS && art.has('bell_snow')) dyn.add(art.frame('bell_snow'), x, y, z + 0.0002);
  }
}

function make(ctx, near) {
  const { game, art, gfx, effects, player, peers, view, cur, myUid, blocked } = ctx;
  if (!art.has('star_0') || !art.has('boss_idle_0')) throw new Error('没有 party 图集');
  let own = null, bound = null, unbind = null;          /* 后端没有 fun（老后端、测试）：自己带一个，一个人玩 */
  const fun = () => { const f = game.backend && game.backend.fun; if (f) return f; return own || (own = createFun({ P: {}, getState: () => game.state, clock: () => game.now() })); };
  let time = 0, ringAt = -99, tollAt = -99, tollK = 0, spots = null, mid = null, key = '', places = null, plan = null, hops = null;
  let flies = [], bits = [], waves = [], nums = [], crowns = [], hitT = -9, flashT = -9, holding = false, hitN = 0, landed = -1, push = null, paying = false, payAt = 0, going = 0, was = null, away = 1e9, ox = 0, oy = 0, sceneT = 0, counted = 9, gone = null, burstDone = '', lastV = { phase: 'none', t: 0 }, wentTo = '';
  const self = {}, lit = createLit(gfx);
  const hour = () => { const h = game.world && game.world.hour ? game.world.hour() : 12; return Number.isFinite(h) ? h : 12; };
  /* 这一局在哪个镇：那个镇的地方（在画面附近才有）。inTown = 我就站在那个镇里 */
  let ground = null;
  const here = () => !!ground;
  const inTown = () => !!ground && cur() === ground;
  /** 每帧、每次传送以后找一下；它挪了位置（传送过来、漏了一次 shift）就把记着的都挪过去 */
  function findGround() {
    const t = (bound && bound.town) || (view && view.town); ground = null;
    for (const n of near.towns()) if (n.town === t && n.region.map.id === 'town') { ground = n.region; break; }     /* 钟和场子在镇中心，街上没有 */
    if (!ground) return;
    if (!spots) { spots = starSpots(ground.map); mid = centre(ground.map); }       /* 每个镇的地都一样，算一次就够 */
    const dx = dxOf(ground) - ox, dy = dyOf(ground) - oy; if (dx || dy) slide(dx, dy);
  }
  /** 活动坐标的原点换了：落着的、飞着的、史莱姆要跳的那几处一起平移 */
  function slide(dx, dy) {
    ox += dx; oy += dy;
    if (places) for (const p of places) { p.x += dx; p.y += dy; }
    for (const l of [flies, bits, waves, nums]) for (const o of l) { o.x += dx; o.y += dy; }
  }
  const actorOf = (uid) => (uid === myUid() ? player : (peers.get(uid) || {}).actor || null);
  const sfx = (n) => { try { game.sfx.play(n); } catch (e) { /* 不管 */ } };
  const bellAt = { x: 0, y: 0 }, bell = () => { bellAt.x = mid.x + ox; bellAt.y = mid.y + oy; return bellAt; };

  /* ---------------- 听消息 ---------------- */
  function bind() {
    const f = fun(); if (f === bound) return f;
    if (unbind) unbind(); bound = f; unbind = f.on(heard); return f;
  }
  function heard(e) {
    if (e.type === 'ring' || e.type === 'swap') { ringAt = time; counted = 9; crowns = []; sfx('bell'); if (e.by === myUid()) player.say('emote_note', 1.4); }
    else if (e.type === 'take') { const p = places && places[e.i]; if (p && here() && plan) flies.push({ i: e.i, x: p.x, y: p.y - 9, uid: e.uid, big: plan[e.i].big, t: 0, me: e.me }); }
    else if (e.type === 'lost') { if (inTown()) player.say('emote_exclaim', 0.9); }
    else if (e.type === 'hit') { const b = bossNow(); if (b && here()) { hitT = time; if (!e.me) { const a = actorOf(e.uid); splat(b, a ? a.x : b.x + (((hitN * 29) % 40) - 20), a ? a.y : b.y, false); } hitN++; } }
    else if (e.type === 'dead') { sfx('bossdown'); }
    else if (e.type === 'end') { if (e.result.stale) { game.emit('party', e); return; } crowned(e.result); if (e.result.me) sfx(e.result.me.place === 1 && e.result.won ? 'partywin' : 'partyend'); }
    game.emit('party', e);
  }
  function crowned(r) {
    if (!r || !r.won) return;
    for (const x of r.rows) if (x.place === 1 && crowns.length < 3) crowns.push({ uid: x.uid, until: time + CROWN_MS / 1000 });
  }

  /* ---------------- 换场景 ---------------- */
  function enter() {
    flies = []; bits = []; waves = []; nums = []; push = null; sceneT = time; look.y = 0; away = 1e9;      /* 坐车过来的：不用等，马上换到这个镇的频道 */
    was = cur(); findGround();
    if (going > time) step(); else going = 0;
  }

  /* ---------------- 在哪个镇的频道里 ---------------- */
  const wantTown = () => String(view.town || (game.state && game.state.town) || '');
  /** 走着换了镇：先不急着换频道，站稳了再换。路上、广场上算自己的镇（view.town），所以往外走两步又回来，什么也没断 */
  function settle(f, dt) {
    const want = wantTown(); if (!f.town) { f.join(want); away = 0; return; }
    if (f.town === want) { away = 0; return; }
    away += dt;
    const v = f.view(), on = v.phase === 'lead' || v.phase === 'run' || v.phase === 'settle', busy = on && (v.by === myUid() || wentTo === v.id || f.people().some((p) => p.me));
    if (away > (busy ? STAY_PLAY : STAY)) moveTo(f, want);
  }
  function moveTo(f, want) {
    away = 0; if (f.town === want) return;
    f.join(want); lastV = f.view(); holding = false; push = null; flies = []; bits = []; waves = []; nums = [];
    findGround();
  }
  /** 站在这个镇的钟跟前了：不等了，现在就换过来 */
  function bindHere() { const f = bind(); if (f.town !== wantTown()) moveTo(f, wantTown()); return f; }

  /* ---------------- 每帧 ---------------- */
  function tick(dt, paused) {
    time += dt;
    const f = bind(); settle(f, dt); f.tick(); findGround();
    if (cur() !== was) { was = cur(); sceneT = time; if (going > time) { going = time + 25; step(); } }       /* 走着跨进了下一个地方：接着往钟那儿走 */
    const v = (lastV = f.view());
    if (holding) { const i = game.world && game.world.input; if (!i || !(i.held('KeyE') || i.held('Space'))) holding = false; else if (!paused && time - hitT > BOSS.hitMs / 1000 && !(ahead() || { miss: 1 }).miss) use(); }     /* 按住 E 就一直打 */
    if (v.id && v.id !== key && spots) { key = v.id; landed = -1; gone = null; plan = v.game === 'star' ? starPlan(v.seed) : null; hops = v.game === 'slime' ? slimePlan(v.seed) : null; places = (plan ? starPlaces(spots, plan) : bossPlaces(null, hops)).map((p) => ({ x: p.x + ox, y: p.y + oy })); }
    if (v.phase === 'none') key = v.id ? key : '';
    /* 倒数最后三下，钟轻轻地响 */
    if (v.phase === 'lead') { const s = Math.ceil(-v.t / 1000); if (s <= 3 && s < counted) { counted = s; tollAt = time; tollK = 0.6; sfx('toll'); } }
    if (v.phase === 'run' && counted < 9 && counted > 0) { counted = 0; tollAt = time; tollK = 1; sfx('partygo'); if (here() && v.game === 'star') burst(bell().x, bell().y - 26, 16); }
    pay(f, v);
    if (going) walkOn();
    leanTo(dt);
    for (const l of [flies, waves, nums]) for (let i = l.length - 1; i >= 0; i--) if ((l[i].t += dt) > l[i].life) l.splice(i, 1);
    for (const x of flies) if (!x.life) x.life = 0.34;
    for (let i = bits.length - 1; i >= 0; i--) { const b = bits[i]; b.t += dt; if (b.t > b.life) { bits.splice(i, 1); continue; } b.x += b.vx * dt; b.h += b.vh * dt; b.vh -= 420 * dt; if (b.h < 0) { b.h = 0; b.vh = -b.vh * 0.38; b.vx *= 0.5; if (b.vh < 24) b.vh = 0; } }
    for (const x of flies) if (x.t >= 0.3 && !x.done) { x.done = true; const a = actorOf(x.uid); if (a) effects.push({ anim: x.big ? 'party_bpop' : 'party_pop', x: a.x, y: a.y - 22, t: 0 }); if (x.me) { sfx(x.big ? 'bigstar' : 'starget'); nums.push({ n: x.big ? STAR.big : 1, x: a.x, y: a.y - 32, t: 0, life: 0.7, star: true }); } }
    if (!here()) return;
    if (v.phase === 'run' && v.game === 'star' && !paused && inTown()) pickUp(f, v);
    if (hops) boss(v, dt, paused || !inTown());
    if (push) { push.t -= dt; const m = push.v * dt * Math.max(0, push.t / push.d); shove(push.x * m, push.y * m); if (push.t <= 0) push = null; }
  }
  /** 只在脚下走得过去的时候挪：弹开也不会弹进墙里 */
  function shove(dx, dy) {
    const n = Math.max(1, Math.ceil(Math.max(Math.abs(dx), Math.abs(dy)) / 2.5));
    for (let i = 0; i < n; i++) {
      const x = player.x + dx / n, y = player.y + dy / n;
      if (!blocked(x - 4, player.y - 4, x + 4, player.y)) player.x = x;
      if (!blocked(player.x - 4, y - 4, player.x + 4, y)) player.y = y;
    }
  }

  /* ---------------- 抢星星 ---------------- */
  function pickUp(f, v) {
    let best = -1, bd = 1e9;
    for (let i = 0; i < plan.length; i++) {
      const s = plan[i]; if (v.t < s.at || v.t > s.end || f.star(i)) continue;
      const d = Math.hypot(places[i].x - player.x, (places[i].y - player.y) * 1.15);
      if (d < (s.big ? PICK_BIG : PICK) && d < bd) { bd = d; best = i; }
    }
    if (best >= 0) f.claim(best);
  }
  function burst(x, y, n, anim) { for (let k = 0; k < n; k++) { const a = (k / n) * Math.PI * 2 + (k % 3) * 0.2, s = 40 + ((k * 37) % 60); bits.push({ k: anim || 'mini', x, y: y + Math.sin(a) * 8 + 20, h: 20, vx: Math.cos(a) * s, vh: 70 + ((k * 53) % 90), t: 0, life: 0.7 + ((k * 31) % 10) / 20 }); } }

  /* ---------------- 大史莱姆 ---------------- */
  /** 这一刻它在哪儿、什么样子 → { x, y 脚下, h 离地多高, f 帧, up 在天上, warn 红圈多亮, to 要砸哪儿 } | null */
  function bossNow() {
    const v = lastV; if (!hops || !places || v.game !== 'slime' || !v.id || v.id !== key) return null;
    if (v.phase === 'none' || v.phase === 'after') return null;
    const fb = fun().boss(); let t = v.t;
    const dead = fb && fb.deadAt != null ? t - fb.deadAt : -1;
    if (dead >= 0) t = fb.deadAt;
    let i = 0; while (i + 1 < hops.length && t >= hops[i + 1].warn) i++;
    const hop = hops[i], here = places[i], from = i ? places[i - 1] : here;
    if (t < hops[0].warn) return null;
    let o;
    if (t < hop.jump) {
      if (!i) o = { x: here.x, y: here.y, h: 300, f: 'boss_fall', up: true, warn: 1, to: here };
      else { const k = t - hop.warn; o = { x: from.x, y: from.y, h: 0, f: k < 140 ? 'boss_squash_0' : 'boss_squash_' + (1 + (Math.floor(k / 90) % 2)), warn: 1, to: here }; }
    } else if (t < hop.land) {
      const k = (t - hop.jump) / (hop.land - hop.jump);
      o = i ? { x: from.x + (here.x - from.x) * k, y: from.y + (here.y - from.y) * k, h: Math.sin(k * Math.PI) * 78, f: k < 0.22 ? 'boss_jump' : k < 0.6 ? 'boss_air' : 'boss_fall' } : { x: here.x, y: here.y, h: 300 * (1 - k * k), f: 'boss_fall' };
      Object.assign(o, { up: true, warn: 1, to: here });
    } else {
      const k = t - hop.land, low = fb && fb.hp < fb.max * 0.35;
      o = { x: here.x, y: here.y, h: 0, f: k < 110 ? 'boss_land_0' : k < 220 ? 'boss_land_1' : k < 330 ? 'boss_land_2' : low ? 'boss_low_' + (Math.floor(k / 150) % 4) : Math.floor(k / 200) % 11 === 8 ? 'boss_blink' : 'boss_idle_' + (Math.floor(k / 200) % 4) };
    }
    o.i = i; o.landed = t >= hop.land;
    if (dead >= 0) { o.dead = dead; o.up = false; o.warn = 0; o.h *= Math.max(0, 1 - dead / 300); o.f = dead < 420 ? 'boss_swell' : null; }
    else if (v.t >= v.ms) { const k = v.t - v.ms; o.up = true; o.warn = 0; o.h = (k * k) / 1700; o.f = k < 160 ? 'boss_squash_1' : 'boss_jump'; if (o.h > 420) return null; }      /* 时间到了没打倒：自己蹦走 */
    else if (!o.up && time - hitT < 0.16) o.f = time - flashT < 0.05 ? 'boss_flash' : 'boss_hit';
    return o;
  }
  function boss(v, dt, paused) {
    const b = bossNow(); if (!b) return;
    if (b.dead >= 420 && burstDone !== key) {        /* 啪：绿浆四溅，铜板撒一地 */
      burstDone = key; effects.push({ anim: 'party_burst', x: b.x, y: b.y - 2, t: 0 }); burst(b.x, b.y - 6, 22, 'coin');
      for (let k = 0; k < 9; k++) bits.push({ k: 'mini', x: b.x, y: b.y + ((k * 5) % 14) - 6, h: 30, vx: Math.cos(k * 0.7) * 90, vh: 120, t: 0, life: 0.8 });
      sfx('coin'); return;
    }
    if (b.dead >= 0 || v.phase !== 'run') return;
    if (b.landed && b.i > landed) {
      const first = landed < b.i - 1 && b.i > 0 && v.t - hops[b.i].land > 700; landed = b.i;      /* 晚来的别补演以前那几下 */
      if (!first && v.t - hops[b.i].land < 700) { waves.push({ x: b.x, y: b.y - 2, t: 0, life: 0.36 }); sfx('slam'); const d = ell(b.x, b.y, SLAM); if (d < 1 && !paused) bump(b); }
    }
    if (b.up || paused || push) return;
    /* 别站进它肚子里：轻轻挤出来 */
    const d = ell(b.x, b.y, BODY);
    if (d < 1) { const dx = player.x - b.x || 0.5, dy = player.y - b.y || 0.5, l = Math.hypot(dx, dy * 2) || 1; shove((dx / l) * 90 * dt, ((dy * 2) / l) * 60 * dt + (dy > 0 ? 20 : -20) * dt); }
  }
  const ell = (x, y, e) => Math.hypot((player.x - x) / e.rx, (player.y - y) / e.ry);
  function bump(b) {
    let dx = player.x - b.x, dy = (player.y - b.y) * 1.6; const l = Math.hypot(dx, dy);
    if (l < 2) { dx = 0; dy = 1; } else { dx /= l; dy /= l; }
    push = { x: dx, y: dy, v: 330, t: 0.42, d: 0.42 };
    player.play('use', 420); player.say('emote_exclaim', 0.9); sfx('bump');
  }
  function splat(b, px, py, me) {
    const dx = px - b.x, dy = py - b.y, l = Math.hypot(dx / 30, dy / 13) || 1, x = Math.round(b.x + dx / Math.max(1, l)), y = Math.round(b.y - 14 + clamp(dy / Math.max(1, l), -10, 8));
    effects.push({ anim: 'party_goo', x, y, t: 0 });
    if (art.anim('hit')) effects.push({ anim: 'hit', x, y, t: 0 });
    if (me) nums.push({ n: 1, x: x + ((hitN * 7) % 9) - 4, y: b.y - 44, t: 0, life: 0.6 });
  }
  /* 镜头让一让：打史莱姆的时候往上抬，它（和它要砸的地方）别躲在顶上那条血后面，自己也别掉到快捷栏底下；抢星星抬一点点 */
  const TOP = 50, FOOT = 46, look = { x: 0, y: 0 };
  function leanTo(dt) {
    let y = 0; const v = lastV, h = gfx.view.h;
    if (h > 200 && playing()) {
      if (v.game === 'star') y = v.phase === 'lead' ? 0 : -14;
      else {
        const b = bossNow(), at = b ? (b.to && b.warn ? [b, b.to] : [b]) : v.phase === 'lead' && places && v.t > -5000 ? [places[0]] : [];
        for (const p of at) y = Math.min(y, p.y - 48 - TOP - (player.y - 12 - h / 2));
        y = Math.max(y, Math.min(0, FOOT + 12 - h / 2));
      }
    }
    const k = 1 - Math.exp(-dt * 3.2); look.y += (y - look.y) * k; if (Math.abs(look.y - y) < 0.3) look.y = y;
  }
  /** 我正在玩这一局：在钟这一片，而且是自己敲的、点过“去”、已经得过分，或者只是人在这儿（正一步一步学着的时候不算）。界面和指路看这个让开 */
  const AREA = { x: 214, up: 184, down: 116 };
  function playing() {
    const v = lastV; if (!inTown() || (v.phase !== 'lead' && v.phase !== 'run' && v.phase !== 'settle')) return false;
    const b = bell(), dx = Math.abs(player.x - b.x), dy = player.y - b.y; if (dx > AREA.x || dy < -AREA.up || dy > AREA.down) return false;
    if (v.by === myUid() || wentTo === v.id || fun().people().some((p) => p.me)) return true;
    const l = game.ui && game.ui.lessons; return !(l && l.on && l.on());
  }
  const target = (b) => ({ type: 'party', reach: 58, get wx() { const n = bossNow() || b; return clamp(player.x, n.x - 26, n.x + 26); }, get wy() { const n = bossNow() || b; return clamp(player.y - 6, n.y - 24, n.y); } });
  const hittable = () => { if (!inTown() || lastV.phase !== 'run') return null; const b = bossNow(); return b && !b.up && b.dead === undefined ? b : null; };
  /* 离它身子边上多远（美术像素） */
  const far = (b) => Math.hypot(Math.max(0, Math.abs(player.x - b.x) - BODY.rx), Math.max(0, player.y < b.y ? b.y - player.y - 26 : player.y - b.y - 6));
  function ahead() {
    if (!inTown()) return null;
    const b = hittable(); if (b && far(b) < HIT_FAR) return target(b);
    /* 正追着它打呢（刚打中过）：够不着的时候 E 也算挥空，免得连按 E 把旁边的电车站、留言板按开了 */
    if (time - hitT < 1.2 || (time - hitT < 10 && lastV.phase === 'run')) return { type: 'party', miss: true, reach: 99, wx: player.x, wy: player.y - 3 };
    return null;
  }
  function at(wx, wy) { const b = hittable(); return b && Math.abs(wx - b.x) < 38 && wy > b.y - 46 && wy < b.y + 8 ? target(b) : null; }
  function use() {
    const b = hittable(); if (!b || far(b) > 46) { if (lastV.phase === 'run' && player.lock <= 0) player.play('use', 150); return; }
    if (!fun().hit()) return;
    hitT = time; if (time - flashT > 0.7) flashT = time; holding = true; player.play('use', 150); splat(b, player.x, player.y, true); sfx('slimehit');
  }

  /* ---------------- 领奖：每局只领一次；规则嫌太快（上一局刚领完）就等到能领再领 ---------------- */
  async function pay(f, v) {
    if (paying || time < payAt || !f.pending || v.phase === 'run' || v.phase === 'settle') return;
    const p = f.prize(); if (!p) return;
    const last = game.state && game.state.party, wait = last && last.at ? last.at + PARTY.games[p.game].ms * 0.8 - game.now() : 0;
    if (wait > 0 && wait < 120000) { f.unprize(p); payAt = time + Math.min(5, wait / 1000 + 0.1); return; }
    paying = true;
    let r = null; try { r = await game.act({ type: 'party_end', id: p.id, game: p.game, score: p.score, players: p.players, place: p.place, quiet: true }); } catch (e) { r = null; }
    paying = false;
    const code = r && r.error && r.error.code;
    if (!r || (!r.ok && code === 'party_soon')) { f.unprize(p); payAt = time + 6; return; }
    f.paid(p.id); if (code === 'party_done') return;
    const e = r.ok && (r.events || []).find((x) => x.type === 'party');
    game.emit('party', { type: 'paid', ok: !!r.ok, prize: p, coins: e ? e.coins : 0, best: !!(e && e.best), full: !!(e && e.full) });
  }

  /* ---------------- 敲钟 ---------------- */
  /** 这口钟是别的镇的：那个镇叫什么；是自己镇的就是 '' */
  const foreign = () => { const mine = String((game.state && game.state.town) || ''), t = wantTown(); return mine && t && t !== mine ? townName(t) : ''; };
  const notMine = (n) => '这是' + n + '的钟，回自己镇敲';
  function ring(which) {
    const n = foreign(); if (n) { game.ui.toast(notMine(n), 'info'); return false; }
    const f = bindHere(), w = f.waitMs(), v = f.view();
    if (w > 0) { if (v.phase === 'after') game.ui.toast('歇一下，' + Math.ceil(w / 1000) + ' 秒以后再敲', 'info'); else game.ui.toast('这一局还没完', 'info'); return false; }
    if (!which) { if (self.picker) return self.picker(); which = (game.state && game.state.party && game.state.party.n % 2) ? 'slime' : 'star'; }
    if (!f.ring(which)) return false;
    game.emit('ring');
    player.play('use', 260); return true;
  }
  function bellHint() { const f = bindHere(), v = f.view(), n = foreign(); if (n) return { text: notMine(n), can: false }; if (v.phase === 'after') return { text: '钟 · 歇一下', can: false }; return v.phase === 'none' ? { text: '敲钟玩一局', can: true } : { text: PARTY.games[v.game].name, can: false }; }

  /* ---------------- “去”：走回广场。在家、野外就一道门一道门地走出来，在大广场就坐电车 ---------------- */
  function go() {
    wentTo = lastV.id || ''; findGround();
    if (inTown() && Math.hypot(player.x - bell().x, player.y - bell().y) < 60) return;
    going = time + 25; step();
  }
  function step() {
    const w = game.world, c = cur(); if (!w || !c) return;
    /* 走过去的点到时候再算：中间可能又换了原点 */
    const walk = (at, wait) => setTimeout(() => { try { const p = cur() === c && at(); if (p) w.walkTo(p.x, p.y); } catch (e) { /* 走不过去就算了 */ } }, wait);
    if (inTown()) { going = 0; walk(() => { const b = bell(); return { x: b.x + ((time * 7) % 36) - 18, y: b.y + 26 }; }, sceneT === time ? 60 : 0); return; }
    if (c.map.id === 'plaza') { going = time + 6; w.travel({ to: 'back' }); return; }
    /* 外面连成一片：看看下一个地方从哪道门出去，走到门外头一步。隔着两三个地方以上的坐电车 */
    const key = c.map.key, A = ctx.atlas;
    if (A && key && !c.map.indoor && A.place(key)) {
      const n = ctx.townCount ? ctx.townCount() : 1, r = A.route(key, 'town:' + ((bound && bound.town) || wantTown()), n);
      if (!r || r.length > 4) { going = time + 6; w.travel({ to: 'back' }); return; }
      const d = A.doors(key, n).find((x) => x.to === r[1]); if (!d) { going = 0; return; }
      walk(() => A.doorPoint(key, d, -14), 60); return;
    }
    const ex = ['town', 'wild', 'wild2'].map((to) => c.map.exits.find((e) => e.to === to)).find(Boolean) || c.map.exits[0];
    if (!ex) { going = 0; return; }
    walk(() => ({ x: (ex.x0 + ex.x1) / 2, y: (ex.y0 + ex.y1) / 2 }), 60);
  }
  function walkOn() { const i = game.world && game.world.input; if (time > going) { going = 0; return; } if (i && i.axis) { const a = i.axis(); if (a.x || a.y) going = 0; } }

  /* ---------------- 画 ---------------- */
  const seq = (name, t, loop) => { const a = art.anim(name); if (!a) return null; const k = Math.floor(t * a.fps); return art.frame(a.frames[loop === false ? Math.min(k, a.frames.length - 1) : k % a.frames.length]); };
  /** 会发光的：画布上画一遍，晚上在天色层上面再画一遍 */
  function shine(dyn, f, x, y, z, glow, beat) { if (!f) return; dyn.add(f, x, y, z); lit.add(f, x, y, glow, beat); }
  /* 自己头顶一枚小箭头：人多了、被大史莱姆挡住了，也一眼找得到自己。摆在名字那一层，最上面 */
  let you = null, youAt = '';
  function mark(on) {
    if (!on) { if (you && !you.hidden) you.hidden = true; return; }
    if (!you) {
      const box = typeof document !== 'undefined' && document.getElementById('labels'); if (!box) return;
      you = document.createElement('canvas'); you.width = 11; you.height = 9; you.className = 'you'; const g = you.getContext('2d'); if (!g) return;
      const at = ['###########', '#lllllllll#', '#yyyyyyyyy#', '.#yyyyyyy#.', '..#yyyyy#..', '...#ooo#...', '....#o#....', '.....#.....'], C = { '#': '#2B2228', l: '#FFF0A8', y: '#F6C244', o: '#F0A04B' };
      at.forEach((r, y) => [...r].forEach((c, x) => { if (C[c]) { g.fillStyle = C[c]; g.fillRect(x, y, 1, 1); } }));
      box.appendChild(you);
    }
    you.hidden = false;
    const f = player.frame && player.frame(), k = gfx.view.css, top = 34 + (f ? Math.max(0, f.h - 32) : 0) + (crowns.some((c) => c.uid === myUid()) ? 12 : 0), p = gfx.toScreen(Math.round(player.x) - 5, Math.round(player.y) - top - 9 + (Math.floor(time * 3) % 2)), s = p.x + ',' + p.y + ',' + k;
    if (s === youAt) return; youAt = s;
    you.style.cssText = 'position:absolute;left:0;top:0;image-rendering:pixelated;width:' + 11 * k + 'px;height:' + 9 * k + 'px;transform:translate(' + Math.round(p.x) + 'px,' + Math.round(p.y) + 'px)';
  }
  function draw(dyn, soft) {
    const v = lastV;
    mark(!game.paused && v.phase === 'run' && playing());
    lit.begin(here() && v.phase !== 'none' ? nightOf(hour()) : 0);
    if (here()) {
      if (v.phase === 'lead') gather(dyn, soft, v);
      if (plan && v.id === key && (v.phase === 'run' || v.phase === 'lead')) starsNow(dyn, soft, v);
      if (hops && v.id === key) slime(dyn, soft);
      for (const w of waves) soft.add(art.frame('soft_wave_' + Math.min(3, Math.floor((w.t / w.life) * 4))), w.x, w.y, Z.shadow + 0.2);
      for (const f of flies) {
        const p = Math.min(1, f.t / 0.3), a = actorOf(f.uid), tx = a ? a.x : f.x, ty = a ? a.y - 22 : f.y - 26, e = p * p;
        if (!f.done && (a || p < 0.6)) shine(dyn, art.frame(f.big ? 'big_0' : 'star_' + (1 + (Math.floor(f.t * 24) % 4))), f.x + (tx - f.x) * e, f.y + (ty - f.y) * e - Math.sin(p * Math.PI) * 14, Z.fx + 1, f.big ? 2 : 1, true);
      }
      for (const b of bits) {
        if (b.life - b.t < 0.35 && Math.floor(b.t * 20) % 2) continue;
        const f = b.k === 'coin' ? art.frame('pcoin_' + (b.h > 0 ? Math.floor((b.t * 12 + b.x) % 4) : 0)) : art.frame('mini_' + Math.min(2, Math.floor((b.t / b.life) * 3)));
        dyn.add(f, b.x, b.y - b.h, b.k === 'coin' ? zOf(b.y) + 0.001 : Z.fx);
      }
      for (const n of nums) {
        const up = 1 - Math.pow(1 - n.t / n.life, 3), s = String(n.n), y = n.y - up * 12;
        if (n.t / n.life > 0.75 && Math.floor(n.t * 30) % 2) continue;
        if (n.star) { for (let k = 0; k < n.n; k++) shine(dyn, art.frame('mini_0'), n.x + (k - (n.n - 1) / 2) * 8, y, Z.top, 0, false); continue; }
        if (art.has('dmg_' + s[0])) for (let k = 0; k < s.length; k++) dyn.add(art.frame('dmg_' + s[k]), n.x + k * 4 - s.length * 2 + 2, y, Z.top);
      }
    }
    for (const c of crowns) {
      if (time > c.until || (c.until - time < 1 && Math.floor(time * 10) % 2)) continue;
      const a = actorOf(c.uid); if (!a) continue;
      const f = a.frame && a.frame(), tall = f ? Math.max(0, f.h - 32) : 0;
      dyn.add(seq('party_crown', time), a.x, a.y - (a === player ? 31 : 41) - tall + Math.round(Math.sin(time * 4)), Z.fx + 0.5);
      if (Math.floor(time * 2.2) % 3 === 0) dyn.add(art.frame('mini_' + (Math.floor(time * 9) % 3)), a.x + ((Math.floor(time * 2.2) * 7) % 22) - 11, a.y - (a === player ? 40 : 50) - tall, Z.fx + 0.6);
    }
  }
  /* 倒数：光从钟楼底下升起来，小星星一圈圈往里聚；大史莱姆那一局是地上的影子越来越大 */
  function gather(dyn, soft, v) {
    const left = -v.t, k = clamp(1 - left / PARTY.leadMs, 0, 1), b = bell();
    if (v.game === 'slime') {
      const at = places && places[0]; if (!at) return;
      const j = Math.min(4, Math.floor(k * 5)); soft.add(art.frame('soft_bsh_' + j), at.x, at.y, Z.shadow, { alpha: 0.45 + 0.5 * k });
      if (left > 1700) for (let n = 0; n < 3; n++) { const u = (time * 0.9 + n / 3) % 1; dyn.add(art.frame(u > 0.86 ? 'goo_1' : 'goo_3'), at.x + (((Math.floor(time * 0.9 + n / 3) * 31 + n * 17) % 40) - 20) * k, at.y - Math.round((1 - u * u) * 130), Z.fx); }
      if (left < 5000 && left > 1700) soft.add(art.frame('soft_tele_' + (Math.floor(time * 5) % 2)), at.x, at.y, Z.shadow + 0.1, { alpha: 0.55 });
      return;
    }
    const pulse = 0.75 + 0.25 * Math.sin(time * 5), grow = clamp((time - ringAt) / 0.5, 0, 1), tall = Math.round((90 + 110 * k) * grow);
    soft.add(art.frame('soft_halo_' + (Math.floor(time * 4) % 3)), b.x, b.y, Z.shadow, { alpha: 0.35 + 0.5 * k });
    if (tall > 2) for (let s = 0; s < 4; s++) { const h = Math.ceil(tall / 4); soft.add(art.frame('soft_beam'), b.x, b.y - h * (s + 1) + 2, zOf(b.y) - 0.012, { h, alpha: (0.95 - s * 0.2) * pulse * (0.55 + 0.45 * k) }); }
    for (let n = 0; n < 18; n++) {
      const u = (time * (0.32 + 0.4 * k) + n * 0.618) % 1, a = n * 2.4 + u * 3.4, r = (1 - u) * (120 - 20 * k);
      dyn.add(art.frame('mini_' + (u > 0.75 ? 2 : u > 0.35 ? 1 : 0)), b.x + Math.cos(a) * r, b.y - 24 + Math.sin(a) * r * 0.55 - u * 14, Z.fx);
    }
    for (let n = 0; n < 7; n++) {      /* 七颗大一点的，隔开了绕着转进来，越往后转得越快 */
      const u = (time * (0.2 + 0.16 * k) + n / 7) % 1, a = (n * 5 * Math.PI * 2) / 7 + time * (0.7 + k), r = (1 - u * u) * 108 + 8; if (u > 0.94) continue;
      const sf = seq('party_star', time * 0.8 + n * 0.21), sx = b.x + Math.cos(a) * r, sy = b.y - 26 + Math.sin(a) * r * 0.55 - u * 10;
      if (Math.sin(a) > 0) shine(dyn, sf, sx, sy, Z.fx, 1, n % 2 > 0); else dyn.add(sf, sx, sy, zOf(b.y) - 0.02);
    }
  }
  function starsNow(dyn, soft, v) {
    const f = fun();
    for (let i = 0; i < plan.length; i++) {
      const s = plan[i], p = places[i]; if (v.t < s.at - STAR.fallMs || v.t > s.end) continue;
      if (f.star(i)) continue;
      if (v.t < s.at) {
        const k = 1 - (s.at - v.t) / STAR.fallMs, e = k * k, x = p.x + (1 - e) * 46, y = p.y - 9 - (1 - e) * 210;
        soft.add(art.frame((s.big ? 'soft_bmark_' : 'soft_mark_') + Math.min(2, Math.floor((1 - k) * 3))), p.x, p.y - 1, Z.shadow, { alpha: 0.5 + 0.5 * k });
        for (let n = 1; n <= 5; n++) { const q = Math.max(0, k - n * 0.045), eq = q * q; soft.add(art.frame(s.big ? 'soft_btrail' : 'soft_trail'), p.x + (1 - eq) * 46, p.y - 9 - (1 - eq) * 210 + 4, Z.fx - 0.1, { alpha: 0.42 - n * 0.07 }); }
        shine(dyn, art.frame(s.big ? 'big_0' : 'star_' + (((Math.floor(v.t / 45 + i) % 5) + 5) % 5)), x, y, Z.fx, s.big ? 2 : 1, true);
      } else {
        const age = v.t - s.at, left = s.end - v.t; if (left < 2200 && Math.floor(left / 130) % 2) continue;       /* 快没了：一闪一闪 */
        if (age < 260) dyn.add(art.frame('dust_' + Math.min(2, Math.floor(age / 90))), p.x, p.y, zOf(p.y) + 0.001);
        const hop = age < 480 ? Math.abs(Math.sin((age / 480) * Math.PI)) * 9 : Math.sin(age / 260 + i) * 1.6 + 1.6;
        soft.add(art.frame(s.big ? 'soft_sh_b' : 'soft_sh_s'), p.x, p.y - 1, Z.shadow, { alpha: 0.9 });
        shine(dyn, s.big || (age / 1000 + i * 0.37) % 1.7 < 0.66 ? seq(s.big ? 'party_big' : 'party_star', s.big ? age / 1000 : (age / 1000 + i * 0.37) % 1.7) : art.frame('star_0'), p.x, p.y - (s.big ? 14 : 9) - hop, zOf(p.y), s.big ? 2 : 1, Math.floor(age / 420 + i) % 2 === 0);
        if (Math.floor(age / 280 + i * 2) % 4 === 0) dyn.add(art.frame('mini_' + (Math.floor(age / 90) % 3)), p.x + ((i * 13 + Math.floor(age / 1120) * 7) % 18) - 9, p.y - 18 - (s.big ? 10 : 0), Z.fx - 0.2);
      }
    }
  }
  function slime(dyn, soft) {
    const b = bossNow(); if (!b) return;
    if (b.warn && b.to) soft.add(art.frame('soft_tele_' + (Math.floor(time * 9) % 2)), b.to.x, b.to.y, Z.shadow + 0.1, { alpha: 0.95 });
    if (!b.f) return;
    const f = art.frame(b.f), j = b.h > 200 ? 0 : b.h > 110 ? 1 : b.h > 50 ? 2 : b.h > 10 ? 3 : 4, shake = b.dead >= 0 ? (Math.floor(b.dead / 40) % 2 ? 2 : -2) : 0;
    soft.add(art.frame('soft_bsh_' + j), b.x, b.y - 1, Z.shadow + 0.05);
    dyn.add(f, b.x + shake, b.y - b.h, b.h > 10 ? Z.fx - 0.5 : zOf(b.y));
  }
  Object.assign(self, {
    enter, tick, draw, ahead, at, use, ring, bellHint, go, bossNow, playing, shift: slide, site: () => ground, lean: () => look, bellPos: () => (inTown() ? bell() : null), picker: null, fun: bind,
    hint: (t) => (t && t.miss ? null : { text: '打', can: true }),
    swing() { const a = time - ringAt, b = time - tollAt; let k = 0; if (a < SWING) k = Math.sin(a * 7.4) * (1 - a / SWING) * 1.25; if (b < 0.9) k += Math.sin(b * 7.4) * (1 - b / 0.9) * tollK; return k; },
  });
  return self;
}
