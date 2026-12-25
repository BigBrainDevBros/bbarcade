/* 蛋和小动物都住在自己家里：
   - 屋里的宠物角有个窝，窝里的蛋越热越亮，快破壳时自己晃；今天还没摸过，上头漂着一颗爱心；
   - 没带出门的在屋里走来走去、打盹（petroom.js），走近了能摸，饭盆里一天能喂一回；
   - 早上有一只在窝边等着，头顶的气泡里是叼回来的东西，收下了才跟着走。
     人在外头的时候，自己家门上挂个小气泡：有东西等着收、蛋要破壳、今天还没摸，不用进屋就知道；
   - 带出门的那只跟在身后：踩着人走过的路，停下来就蹦一下、坐下，久了打瞌睡。从来不挡路；
   - 别的真人玩家带的（位置里的 pet: 'cat:1'）也一样跟着。
   去别人家串门看不到他家的小动物、蛋和礼物：那是人家自己的事。
   还没拿到钥匙的新玩家（ctx.guest）进不了屋，他那颗蛋先放在院门口的窝里，跟从前一样。
   坐标：跟着人走的（自己的、别人的）记的是活动坐标，换了原点由 shift 平移，跨过边界照样一步一步跟着；
   屋里的、窝边的（蛋、在家的、叼着东西等着的）记的是屋子（镇）自己的坐标，画的时候再加上 dx、dy。
   规则在 rules/pet.js，收藏册和破壳的画面在 ui/pet.js。这里出了错只关掉这里，不影响别的。 */
import { Z, zOf } from '../engine/gfx.js';
import { createNear, dxOf, dyOf } from './near.js';
import { createPetRoom } from './petroom.js';

const STEP = 5, CRUMBS = 24;             /* 隔几像素记一个脚印；记多少个 */
const BEHIND = 18;                       /* 跟在后面多远 */
const LOST = 150;                        /* 差这么远（换了地方、瞬间挪了一段）：直接出现在身边 */
const SIT_AT = 2.4, NAP_AT = 16;         /* 停下几秒坐下、几秒打瞌睡 */
const HOP = { rabbit: 5, slime: 5, duck: 1.5, cat: 1.5, dog: 2, fox: 1.5, deer: 2.5, dragon: 2 };   /* 走起来一颠一颠有多高 */
const YARD = [[27, 17], [45, 19], [9, 22], [62, 17]];                    /* 院门口的窝：没带出门的待在窝的哪边。都在窝前头，窝右边那一溜留给爱心 */
const FLIP = { flipX: true };
const NAMES = ['d0', 'd1', 'd2', 'u0', 'u1', 'u2', 's0', 's1', 's2', 'sit', 'nap', 'joy'];

export function createPets(ctx) {
  const { game, art, effects, player, peers, cur, say } = ctx, around = createNear(ctx);
  const ok = !(art.byName.pets || { missing: true }).missing;
  const PETS = game.content.PETS || {}, own = Object.prototype.hasOwnProperty;
  const soft1 = { alpha: 1 }, soft2 = { alpha: 1 };           /* 每帧改里头的数，不用每帧新造 */
  let time = 0, view = null, viewAt = -1, viewOf = null;
  let me = null, meKey = '', yard = [], yardKey = '', pips = -9, pipN = 0, joyT = -9, busy = false, glintAt = 0;
  const others = new Map();                                    /* uid → { key, pet } */
  let slidX = 0, slidY = 0;                                    /* 活动坐标的原点一共挪了多少：过一会儿才冒出来的爱心照这个补 */

  /* ---------------- 附近的窝 ---------------- */
  let seenT = -1, seenIn = null, near = [], home = null, door = null;
  const inBox = { region: null, plot: null };
  /* near：附近的镇；home：窝在哪儿 { region, plot }（在自己屋里 = 这间屋子），这会儿看不见是 null；door：人在外头、自己家就在附近 */
  const indoors = () => !!home && home === inBox;
  function lookRound() {
    const c = cur(); if (seenT === time && seenIn === c) return;
    seenT = time; seenIn = c; near = around.towns(); home = door = null;
    if (ctx.homeMine && ctx.homeMine()) { inBox.region = c; inBox.plot = c.map; home = inBox; return; }
    const at = around.home(near); if (!ctx.guest || ctx.guest()) home = at; else door = at;
  }
  const homeX = () => home.plot.nest.x + dxOf(home.region), homeY = () => home.plot.nest.y + dyOf(home.region);

  /* ---------------- 图 ---------------- */
  const sets = new Map();
  /** 'cat:1' → 这只的一整套帧；不认识的（乱写的）是 null */
  function setOf(key) {
    if (sets.has(key)) return sets.get(key);
    const m = /^([a-z]{1,12}):(\d)$/.exec(key), id = m && m[1], c = m ? +m[2] : -1;
    let s = null;
    if (ok && m && own.call(PETS, id) && c < PETS[id].c && art.has('pet_' + id + '_' + c + '_d0')) { s = { id, c, shiny: c === PETS[id].c - 1, hop: HOP[id] || 1.5 }; for (const n of NAMES) s[n] = art.frame('pet_' + id + '_' + c + '_' + n); }
    if (sets.size > 200) sets.clear();
    sets.set(key, s);
    return s;
  }
  /** 蛋和小动物现在怎么样（规则算的）：状态变了马上重算，不然一秒算一次（换日） */
  function look() {
    const s = game.state;
    if (s === viewOf && time < viewAt) return view;
    viewOf = s; viewAt = time + 1;
    view = s ? game.rules.petView(s, game.now()) : null;
    return view;
  }

  /* ---------------- 一只会跟着人走的小动物 ---------------- */
  function follower(set, x, y) {
    return { set, x, y, dir: 'down', t: Math.random() * 9, still: 0, moving: false, hopT: 0, joy: 0, trail: new Float32Array(CRUMBS * 2), n: 0, head: 0, lx: x, ly: y, side: 1, arrived: true, aside: false, ax: 0, ay: 0 };
  }
  /** 压着窝了：小动物不往窝上站，不然把蛋挡住了 */
  function onNest(x, y) {
    if (!home) return false;
    const dx = Math.abs(x - homeX()), dy = y - homeY(); return dx < 15 && dy > -10 && dy < 13;
  }
  /** 路过窝：贴着边绕过去，不从蛋上踩 */
  function skirt(f, want) {
    if (!home) return;
    const nx = homeX(), ny = homeY(), dx = (f.x - nx) / 17, dy = (f.y - ny - 1.5) / 13, d = Math.hypot(dx, dy); if (d >= 1) return;
    if (d < 0.08) { f.x = nx + (want < 0 ? -17 : 17); return; }
    f.x = nx + (dx / d) * 17; f.y = ny + 1.5 + (dy / d) * 13;
  }
  const free = (x, y) => { const s = cur(); return !s.blocked(x - 3, y - 3, x + 3, y) && !onNest(x, y); };
  const AROUND = [[15, 1], [-15, 1], [0, 15], [0, -13]];
  /** 出现在人身边：两边哪边空就站哪边 */
  function beside(f, a) {
    for (const [dx, dy] of AROUND) if (free(a.x + dx, a.y + dy)) { f.x = a.x + dx; f.y = a.y + dy; f.side = dx > 0 ? 1 : -1; break; }
    f.n = 0; f.lx = a.x; f.ly = a.y; f.still = 0; f.moving = false; f.arrived = true;
  }
  function crumb(f, x, y) { f.head = (f.head + 1) % CRUMBS; f.trail[f.head * 2] = x; f.trail[f.head * 2 + 1] = y; if (f.n < CRUMBS) f.n++; }
  function follow(f, a, dt) {
    f.t += dt; if (f.hopT > 0) f.hopT -= dt; if (f.joy > 0) f.joy -= dt;
    const gap = Math.hypot(a.x - f.x, a.y - f.y);
    if (!(gap < LOST)) { f.x = a.x; f.y = a.y; beside(f, a); return; }
    const walked = Math.hypot(a.x - f.lx, a.y - f.ly), behind = a.ride ? 27 : BEHIND;      /* 骑着车：跟在后轮后头，别钻到轮子底下 */
    if (walked >= STEP) { crumb(f, f.lx, f.ly); f.lx = a.x; f.ly = a.y; }
    /* 往哪儿走：人走过的脚印里，离人 BEHIND 那么远的那一个 */
    let tx = f.x, ty = f.y, go = false;
    if (gap > behind + 3) {
      const back = Math.min(f.n - 1, Math.round(behind / STEP) - 1);
      if (back >= 0) { const k = ((f.head - back + CRUMBS) % CRUMBS) * 2; tx = f.trail[k]; ty = f.trail[k + 1]; } else { tx = a.x; ty = a.y; }
      go = true;
    } else if (!a.moving && f.aside) { tx = f.ax; ty = f.ay; go = true; }
    else if (!a.moving && f.still > 0.25 && (gap < 11 || onNest(f.x, f.y))) {      /* 停下来挤在一块儿了、踩在窝上了：让到旁边 */
      for (const p of AROUND) { const x = a.x + p[0] * f.side, y = a.y + p[1]; if (!free(x, y)) continue; f.aside = true; f.ax = tx = x; f.ay = ty = y; go = true; break; }
    }
    if (a.moving) f.aside = false;
    const dx = tx - f.x, dy = ty - f.y, d = Math.hypot(dx, dy);
    if (go && d > 1.2) {
      const v = Math.min(360, Math.max(46, (gap - behind) * 7 + 40)), st = Math.min(d, v * dt);
      f.x += (dx / d) * st; f.y += (dy / d) * st; skirt(f, dx);
      if (Math.abs(dx) > Math.abs(dy) * 0.8) f.dir = dx > 0 ? 'right' : 'left'; else f.dir = dy > 0 ? 'down' : 'up';
      f.moving = true; f.still = 0; f.arrived = false;
    } else {
      f.moving = false; f.aside = false;
      if (!f.arrived && !a.moving) { f.arrived = true; f.hopT = 0.34; f.dir = Math.abs(a.x - f.x) > 6 ? (a.x > f.x ? 'right' : 'left') : 'down'; }   /* 到了：蹦一下，看着你 */
      f.still += dt; if (f.still > 1.1) f.dir = 'down';
    }
  }
  function frameOf(f) {
    const s = f.set;
    if (f.joy > 0) return s.joy;
    if (f.plan === 'eat') return Math.floor(f.t * 5) % 3 ? s.s0 : s.s1;                  /* 埋头吃 */
    if (f.moving) { const k = Math.floor(f.t * 9) % 4, i = k === 0 ? 1 : k === 2 ? 2 : 0; return f.dir === 'down' ? s['d' + i] : f.dir === 'up' ? s['u' + i] : i === 1 ? s.s1 : i === 2 ? s.s2 : s.s0; }
    if (f.still > NAP_AT) return s.nap;
    if (f.still > SIT_AT) return f.t % 3.7 < 0.14 ? s.nap : s.sit;                       /* 坐着，隔一会儿眨一下眼 */
    if (s.id === 'slime' && f.hopT <= 0) return Math.floor(f.t * 2.4) % 2 ? s.d0 : s.d1;    /* 史莱姆站着也一缩一缩的 */
    return f.dir === 'down' ? s.d0 : f.dir === 'up' ? s.u0 : s.s0;
  }
  const liftOf = (f) => (f.joy > 0 ? Math.abs(Math.sin(f.t * 9)) * 4 : f.hopT > 0 ? Math.sin((f.hopT / 0.34) * Math.PI) * 6 : f.moving ? Math.abs(Math.sin(f.t * 9 * Math.PI / 2)) * f.set.hop : 0);
  /** ox、oy：在家的那几只记的是镇自己的坐标，画的时候加上 */
  function drawPet(dyn, soft, f, ox = 0, oy = 0) {
    const X = f.x + ox, Y = f.y + oy;
    const seat = Math.round(f.seat || 0), up = Math.round(liftOf(f)) + seat - (f.plan === 'eat' && Math.floor(f.t * 5) % 3 === 1 ? 1 : 0), fr = frameOf(f);
    soft1.alpha = 0.9; if (!seat && art.has('shadow')) soft.add(art.frame('shadow'), X, Y, Z.shadow, soft1);
    dyn.add(fr, X, Y - up, zOf(Y) - 0.0002, f.dir === 'left' && f.still <= SIT_AT && f.joy <= 0 ? FLIP : undefined);
    if (!f.moving && f.still > NAP_AT + 1 && f.joy <= 0 && art.has('emote_zzz') && f.t % 4 < 2.2) dyn.add(art.frame('emote_zzz'), X + 7, Y - seat - 16 - Math.floor((f.t % 4) * 2), Z.fx);
  }

  /* ---------------- 每帧 ---------------- */
  /** 早上叼着东西在窝边等：那时候不跟着人走。人走到别的镇去了它也还在家等着（不然一跨边界就凭空冒出来、又没了） */
  const waiting = () => { const v = look(); return !!(v && v.gift); };
  function tick(dt) {
    if (!ok) return;
    time += dt; if (time > 1e6) time = 0;
    const v = look(), s = cur(); if (!v || !s) return;
    lookRound();
    /* 自己带着的 */
    const out = v.out && !(waiting() && v.gift.pet.id === v.out.id && v.gift.pet.c === v.out.c) ? v.out.id + ':' + v.out.c : '';
    if (out !== meKey) {
      const was = me; meKey = out; me = null;
      const set = out ? setOf(out) : null;
      if (set) { me = follower(set, player.x, player.y); if (was === null && giftFrom && home) { me.x = homeX() + waitX(); me.y = homeY() + 1; me.lx = player.x; me.ly = player.y; me.joy = 0.9; crumb(me, player.x, player.y); } else beside(me, player); }
      giftFrom = false;
    }
    if (me) {
      follow(me, player, dt);
      if (me.set.shiny && time > glintAt) { glintAt = time + 0.7 + Math.random() * 0.9; twinkle(me); }
    }
    if (giftFrom && !v.gift) giftFrom = false;
    /* 别人带着的 */
    if (peers.size || others.size) {
      for (const [uid, p] of peers) {
        if (!p.actor) continue;
        const key = p.pet || ''; let o = others.get(uid);
        if (!o || o.key !== key || o.actor !== p.actor) { const set = key ? setOf(key) : null; o = { key, actor: p.actor, pet: set ? follower(set, p.actor.x, p.actor.y) : null }; if (o.pet) beside(o.pet, p.actor); others.set(uid, o); }
        if (!o.pet) continue;
        follow(o.pet, p.actor, dt);
        if (o.pet.set.shiny && Math.random() < dt * 0.7) twinkle(o.pet);
      }
      for (const uid of others.keys()) if (!peers.has(uid)) others.delete(uid);
    }
    /* 在家的 */
    if (home) {
      const at = home.plot, inn = indoors();
      let key = inn ? 'in|' : ''; for (const o of v.own) key += o.id + o.c; key += '|' + v.i + (v.gift ? 'g' : '');
      if (key !== yardKey) {
        yardKey = key; yard = [];
        const want = [];
        for (const o of v.own.slice().reverse()) {
          if ((v.out && o.id === v.out.id && o.c === v.out.c) || (v.gift && o.id === v.gift.pet.id && o.c === v.gift.pet.c)) continue;
          const set = setOf(o.id + ':' + o.c); if (set) want.push({ key: o.id + ':' + o.c, set });
        }
        if (inn) room.sync(want, follower, waiter && { key: waiter.key, x: waiter.x, y: waiter.y });
        else for (const { set } of want.slice(0, YARD.length)) { const [dx, dy] = YARD[yard.length], f = follower(set, at.nest.x + dx, at.nest.y + dy); f.still = 3 + yard.length * 5; yard.push(f); }
        if (v.gift) { const k = v.gift.pet.id + ':' + v.gift.pet.c, set = setOf(k); waiter = set ? follower(set, at.nest.x + waitX(), at.nest.y + 1) : null; if (waiter) waiter.key = k; } else waiter = null;
      }
      const px = player.x - dxOf(home.region), py = player.y - dyOf(home.region);
      if (inn) room.tick(dt, player); else for (const f of yard) idle(f, dt, px, py);
      if (waiter) { waiter.t += dt; waiter.still = 1; waiter.dir = 'down'; if (waiter.joy > 0) waiter.joy -= dt; if (waiter.hopT > 0) waiter.hopT -= dt; else if (Math.random() < dt * 0.8) waiter.hopT = 0.34; }
    } else if (yardKey) { yardKey = ''; yard = []; waiter = null; room.clear(); }
    /* 快破壳了：窝边冒金光 */
    if (home && v.egg && v.egg.ready && Math.random() < dt * 2.4) effects.push({ anim: 'pet_glint', x: Math.round(homeX() - 9 + Math.random() * 18), y: Math.round(homeY() - 4 - Math.random() * 16), t: 0 });
  }
  let waiter = null, giftFrom = false;
  const room = createPetRoom({ scene: cur, furn: () => (ctx.furn ? ctx.furn() : []), bowl: () => cur().map.bowl });
  const waitX = () => (indoors() ? -19 : 16);                  /* 叼着东西的等在窝的哪边：屋里右边是狗窝 */
  function twinkle(f) { if (effects.length < 120) effects.push({ anim: 'pet_glint', x: Math.round(f.x - 7 + Math.random() * 14), y: Math.round(f.y - 2 - Math.random() * 13), t: 0 }); }
  /** 在家的：大多坐着打瞌睡，主人走近了就站起来高兴 */
  function idle(f, dt, px, py) {
    f.t += dt; if (f.hopT > 0) f.hopT -= dt;
    const close = Math.hypot(px - f.x, py - f.y) < 34;
    if (close) { if (f.still > 0.8) f.hopT = 0.34; f.still = 0; f.dir = 'down'; } else f.still += dt;
  }

  /* ---------------- 画 ---------------- */
  function draw(dyn, soft) {
    if (!ok) return;
    const v = look(), s = cur(); if (!v || !s) return;
    lookRound();
    if (me) drawPet(dyn, soft, me);
    for (const o of others.values()) if (o.pet) drawPet(dyn, soft, o.pet);
    if (door) sign(dyn, v);
    if (s.map.bowl && art.has('bowl_0')) dyn.add(art.frame(indoors() && v.fed ? 'bowl_1' : 'bowl_0'), s.map.bowl.x, s.map.bowl.y, zOf(s.map.bowl.y));
    if (!home) return;
    const ox = dxOf(home.region), oy = dyOf(home.region);
    for (const f of indoors() ? room.list : yard) drawPet(dyn, soft, f, ox, oy);
    const nx = homeX(), ny = homeY(), z = zOf(ny);
    if (waiter) {
      drawPet(dyn, soft, waiter, ox, oy);
      if (v.gift) { const bx = nx + waitX(), by = ny - 19 + Math.round(Math.sin(time * 3)); dyn.add(art.frame('pet_bubble'), bx, by, Z.fx); dyn.add(art.frame('item_' + v.gift.id), bx - 8, by - 24, Z.fx + 0.01, NOANCHOR); }
    }
    const e = v.egg; if (!e) return;
    const k = e.warm / e.need, stage = e.ready ? 2 : k > 0.55 ? 1 : 0;
    /* 暖光：一呼一吸，越热越亮 */
    if (e.warm > 0) {
      const br = 0.5 + 0.5 * Math.sin(time * (e.ready ? 5 : 1.8));
      soft1.alpha = (0.35 + 0.65 * k) * (0.75 + 0.25 * br); soft.add(art.frame('glow_' + stage), nx, ny - 2, Z.shadow + 0.1, soft1);
      soft2.alpha = (0.1 + 0.3 * k) * (0.5 + 0.5 * br); soft.add(art.frame('glow_' + (stage ? 1 : 0)), nx, ny - 10, z + 0.0006, soft2);
    }
    /* 晃：越热晃得越勤；能破壳了就一直晃，壳上也有了缝 */
    const T = e.ready ? 1.5 : k > 0.55 ? 3.4 : 6.5, u = time % T, wig = u < (e.ready ? 0.8 : 0.45) || time - joyT < 0.7;
    const side = Math.floor(time * 11) % 4, n = wig ? (side === 0 ? 'l' : side === 2 ? 'r' : e.ready ? 'c2' : '0') : e.ready ? 'c1' : '0';
    dyn.add(art.frame('egg_' + e.kind + '_' + n), nx, ny - 2, z + 0.0002);
    dyn.add(art.frame('nest_front'), nx, ny, z + 0.0004);
    /* 走近了、刚变热：上头排一排爱心，亮了几颗就是几分热 */
    const near = Math.hypot(player.x - nx, player.y - ny) < 30 || time - pips < 3;
    if (near && !waiter) {
      const per = e.need > 6 ? Math.ceil(e.need / 2) : e.need, lines = Math.ceil(e.need / per), flash = time - pips < 1 && Math.floor(time * 8) % 2 === 0;
      const px = indoors() ? -15 - per * 8 : me && Math.abs(me.x - nx - 16) < 12 && Math.abs(me.y - ny) < 12 ? 26 : 15;      /* 屋里窝右边是狗窝，排在左边；院门口的，自己的小动物正蹲在窝右边就再让开一点，别盖住它的脸 */
      for (let i = 0; i < e.need; i++) {
        const row = Math.floor(i / per), on = i < e.warm && !(flash && i >= e.warm - pipN);
        const x = nx + px + (i % per) * 8, y = ny - 1 - (lines - row) * 7 + (e.ready ? Math.round(Math.sin(time * 6 + i * 0.8)) : 0);       /* 排在窝旁边，别压到地里最下面那行菜 */
        dyn.add(art.frame(on ? 'warm_on' : 'warm_off'), x, y, Z.fx + i * 0.0001, NOANCHOR);
      }
    } else if (v.canPat && !waiter) dyn.add(art.frame('warm_on'), nx, ny - 21 + Math.round(Math.sin(time * 3) * 2), Z.fx);
  }
  const NOANCHOR = { noAnchor: true };

  /** 自己家门上的小气泡：叼回来的东西 / 要破壳的蛋 / 还没摸过的爱心。走到门跟前、或者指路的牌子正好也在那儿，就不画了 */
  function sign(dyn, v) {
    const what = v.egg && v.egg.ready ? 'egg_' + v.egg.kind + '_' + (Math.floor(time * 6) % 8 < 2 ? 'l' : 'c1') : v.gift ? 'item_' + v.gift.id : v.canPat ? 'warm_on' : '';
    if (!what || !art.has('door_sign') || !art.has(what) || (ctx.pinned && ctx.pinned())) return;
    const x = door.plot.door.x + dxOf(door.region), y = door.plot.door.y + dyOf(door.region); const top = ctx.gfx.view.y + 34; if (Math.hypot(player.x - x, player.y - y) < 22 || y < top - 130) return;
    const by = Math.max(y - 23, top) +      /* 站在院门口，门在画面上头一点点：气泡停在画面边上，照样看得见 */
      Math.round(Math.sin(time * 3)), f = art.frame(what);
    dyn.add(art.frame('door_sign'), x, by, Z.fx); dyn.add(f, Math.round(x - f.w / 2), Math.round(by - 14 - f.h / 2), Z.fx + 0.01, NOANCHOR);
  }

  /* ---------------- 对着小动物、饭盆 ---------------- */
  /** (wx, wy) 指着的是屋里的哪一只：{ d, t: 目标 }。跟在身后的那只只认鼠标，不然老挡着按 E */
  function at(wx, wy, slack) {
    if (!ok || !home || !indoors()) return null;
    let best = null, bd = 9 + slack; const see = (f) => { const d = Math.hypot(f.x - wx, f.y - (f.seat || 0) - 6 - wy); if (d < bd) { bd = d; best = f; } };
    for (const f of room.list) see(f); if (waiter) see(waiter); if (me && slack >= 6) see(me);
    return best && { d: bd, t: { type: 'pet', pet: best, get wx() { return best.x; }, get wy() { return best.y - 6; } } };
  }
  const nameOf = (f) => (PETS[f.set.id] || {}).name || '小动物';
  const petHint = (f) => (f === waiter ? hint(null, true) : { text: '摸摸' + nameOf(f), can: true });
  function pat(f) {
    if (f === waiter) return use(null, true);
    player.play('use', 300); game.sfx.play('pop'); hearts(f.x, f.y - (f.seat || 0) - 12, 3);
    if (f === me) { me.joy = 1.3; me.still = 0; } else room.pat(f);
  }
  /** 饭盆：一天喂一回，喂的是包里最不值钱的那样吃的 */
  function bowlHint() {
    const v = look(); if (!v) return null;
    if (!v.own.length) return { text: '还没有小动物', can: false };
    if (v.fed) return { text: '它们吃饱了', can: false };
    const id = game.rules.petFood(game.state); return id ? { text: '喂小动物 · ' + game.content.ITEMS[id].name, can: true } : { text: '包里没有能喂的', can: false };
  }
  async function feed() {
    const h = bowlHint(); if (!h || busy) return; if (!h.can) return game.ui.toast(h.text, 'info');
    busy = true;
    try { const r = await game.act({ type: 'pet_feed' }); if (r && r.ok) { player.play('use', 300); game.sfx.play('plant'); } } finally { busy = false; }
  }

  /* ---------------- 对着窝 ---------------- */
  function hint(spot, mine, owner) {
    if (!mine) return { text: owner ? owner.name + '家的窝' : '空空的窝', can: false };
    const v = look(); if (!v) return null;
    if (v.egg && v.egg.ready) return { text: '蛋要破壳了', can: true };
    if (v.gift) return { text: '收下它叼来的东西', can: true };
    if (v.canPat) return { text: '摸摸蛋', can: true };
    return { text: '看看小动物', can: true };
  }
  async function use(spot, mine, owner) {
    if (!mine) return game.ui.toast(owner ? owner.name + '家的窝' : '空空的窝', 'info');
    const v = look(); if (!v || busy) return;
    busy = true;
    try {
      if (v.egg && v.egg.ready) await game.act({ type: 'egg_hatch' });                 /* 破壳的画面听到 hatch 事件自己会放（ui/pet.js） */
      else if (v.gift) { giftFrom = true; const r = await game.act({ type: 'pet_gift' }); if (r && r.ok) game.sfx.play('gather'); else giftFrom = false; }
      else if (v.canPat) { player.play('use', 300); await game.act({ type: 'egg_pat' }); }
      else game.ui.open('pet');
    } finally { busy = false; }
  }
  function hearts(x, y, n) {
    const sx = slidX, sy = slidY;                              /* 一颗一颗冒，中间原点可能换了 */
    for (let i = 0; i < n; i++) setTimeout(() => { if (effects.length < 120) effects.push({ anim: 'pet_heart', x: Math.round(x + slidX - sx - 8 + ((i * 7) % 17)), y: Math.round(y + slidY - sy - (i % 3) * 3), t: 0 }); }, i * 110);
  }
  game.on('events', guard((list) => {
    if (!ok || !Array.isArray(list)) return;
    viewAt = -1;
    seenT = -1; if (cur()) lookRound();
    for (const e of list) {
      if (e.type === 'egg_warm') { pips = time; pipN = e.n; if (home) hearts(homeX(), homeY() - 12, 2); }
      else if (e.type === 'egg_pat') { joyT = time; game.sfx.play('pop'); if (home) hearts(homeX(), homeY() - 14, 4); say('emote_heart', 1.4); }
      else if (e.type === 'pet_gift') { if (home) hearts(homeX() + waitX(), homeY() - 14, 3); }
      else if (e.type === 'pet_feed' && indoors()) { room.feed(); if (me) { me.joy = 1.3; me.still = 0; } const b = cur().map.bowl; hearts(b.x, b.y - 10, 4); }
    }
  }));

  /** 活动坐标的原点换了（走着跨过了边界）：跟在身后的、它们踩过的脚印一起平移。谁也不用重新出现 */
  function shift(dx, dy) {
    slidX += dx; slidY += dy;
    if (me) slide(me, dx, dy);
    for (const o of others.values()) if (o.pet) slide(o.pet, dx, dy);
  }
  function slide(f, dx, dy) {
    f.x += dx; f.y += dy; f.ax += dx; f.ay += dy; f.lx += dx; f.ly += dy;
    for (let i = 0; i < CRUMBS; i++) { f.trail[i * 2] += dx; f.trail[i * 2 + 1] += dy; }
  }
  /** 传送到了别处：身边的那只跟过来，别人的重新来 */
  function enter() { seenT = -1; others.clear(); yardKey = ''; yard = []; waiter = null; room.clear(); if (me) { me.x = player.x; me.y = player.y; beside(me, player); } }
  /** 报给别人看的：'cat:1'。还在窝边等着的时候不算带着 */
  const tag = () => meKey;

  /* 出错：说一声，从此只当没有这一块 */
  let broken = false;
  function guard(fn, d) { return (...a) => { if (broken) return d; try { return fn(...a); } catch (e) { broken = true; console.warn('[pets] 出错，先关掉：' + (e && e.message)); return d; } }; }
  return {
    enter: guard(enter), shift: guard(shift), tick: guard(tick), draw: guard(draw), tag: guard(tag, ''), hint: guard(hint, null),
    at: guard(at, null), petHint: guard(petHint, null), pat: guard(pat), bowlHint: guard(bowlHint, null), feed: () => (broken ? undefined : feed()),
    use: (...a) => (broken ? undefined : use(...a).catch((e) => { broken = true; console.warn('[pets] 出错，先关掉：' + (e && e.message)); })),
    /** 自己窝边正有一只头顶着泡泡等着（路牌就不用再往上叠一块了） */
    offering: guard(() => { const v = waiter && look(); return !!(v && v.gift); }, false),
    /** 测试用 */
    debug: () => ({ me, others, yard: indoors() ? room.list : yard, waiter, door: !!door, view: look(), broken }),
  };
}
