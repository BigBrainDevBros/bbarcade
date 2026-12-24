/* 左键就是动手：在野外按一下左键砍一下，按住就一直砍到砍完；石头、矿、挥剑也一样。
   ---- 左键按下去算什么（按下的那一刻就定，不等松手）----
   - 指着树、石头、矿、草、花，够得着：动手。够不着的不管，还是老规矩：走过去，到了接着动手（按住不放也走过去）。
   - 指着怪，够得着：转过去挥剑。够不着的：老规矩，走过去再挥。
   - 什么也没指着、离自己很近：面前正对着一棵没砍完的树，就砍它；不然朝鼠标那边挥一下剑。远一点的空地照旧是走过去。
     多近算近：平时 44 像素（不到三格）。身边有怪的时候 90，而且先打怪、不砍树，免得打着打着自己走开了。
   - 按住了走到怪跟前、或者按住砍完了一棵而怪就在身边：接着挥，挥到松手。
   - 别的（人、门、水、地里的格子、大史莱姆）一概不碰。按住左键种地浇水是 hold.js 的事，那儿只管镇里自己的地，这儿只管野外，碰不到一起；
     这儿接下来的一按会标上 over，hold.js 就不看了；标上 used，松手也就不再当成“点一下”。
   ---- 要砍几下 ----
   只是演出来的：前几下在这儿数，最后一下才照旧发一次 gather。给多少、多久再长、存档，跟从前按一下一模一样。
   E、空格、手指点：按一下就自己一下一下砍完，和从前一样只用按一次；走开就停，砍过几下记着，回来接着砍。
   出错就关掉自己，退回从前的一下采完。 */
import { zOf } from '../engine/gfx.js';

/* 每样东西 [要几下, 拿什么, 溅什么]。没写的（草、花、莓果…）一下就采到，空着手 */
const WORK = {
  tree: [3, 'axe', 'wood'], hardwood: [4, 'axe', 'wood'], goldwood: [5, 'axe', 'wood'],
  rock: [2, 'pick', 'stone'], copper: [3, 'pick', 'stone'], iron: [3, 'pick', 'stone'], gold: [4, 'pick', 'stone'], amber: [3, 'pick', 'stone'],
};
const GAP = 0.36;             /* 一下接一下隔多久（秒） */
const LOCK = 330;             /* 抡这一下站着不动多久（毫秒）：比 GAP 短一点点，想走随时走得开 */
const LAND = 0.1;             /* 抡起来到砍上去 */
const FORGET = 20;            /* 砍了一半放着，过多久当没砍过 */
const NEAR = 44, FIGHT = 90;  /* 点空地：多近算挥剑（平时、身边有怪） */
const FACED = 30, AHEAD = 64; /* 对着树点空地：身边这么近都算砍它；朝着它那边的再远点也算 */
const SHAKE = 0.42;           /* 树抖多久 */
const DIRV = { left: [-1, 0], right: [1, 0], up: [0, -1], down: [0, 1] };

export const hitsOf = (kind) => (WORK[kind] || [1])[0];

export function createChop(ctx) {
  let core = null, dead = false;
  try { core = makeChop(ctx); } catch (e) { dead = true; console.warn('[chop] 没开：' + (e && e.message)); }
  const safe = (name, dflt) => (...a) => { if (dead) return typeof dflt === 'function' ? dflt(...a) : dflt; try { return core[name](...a); } catch (e) { dead = true; try { core.stop(); } catch (x) { /* 已经坏了 */ } console.warn('[chop] 出错，先关掉：' + (e && e.message)); return typeof dflt === 'function' ? dflt(...a) : dflt; } };
  return { tick: safe('tick'), click: safe('click', false), work: safe('work', (t) => ctx.reap(t)), draw: safe('draw'), shift: safe('shift'), tool: safe('tool', null), swinging: safe('swinging', null), stop: safe('stop'),
    get on() { return !dead && core.on; }, get swings() { return core ? core.swings : 0; }, debug: () => core && core.debug() };
}

function makeChop({ game, art, input, player, effects, combat, wild, moving, foreign, inReach, pointTarget, probeTarget, toWorld, face, go, halt, reap }) {
  let press = null, mode = '';          /* 正按着的这一下，和它在干什么：'chop' 砍 / 'swing' 挥剑 / ''（不归这儿管） */
  let job = null;                       /* 正在砍的 { t, id, auto 自己砍完, want 还欠几下 } */
  let swing = null, cd = 0, swings = 0, time = 0;
  const cuts = new Map();               /* 砍到第几下了：地方 + 节点 → { n, at } */
  const shaking = new Map();            /* 正在抖的：节点 → { p, r, t, side, soft } */

  const keyOf = (t) => ((t.region && t.region.key) || '') + '|' + t.node.id;
  const ripe = (t) => t && t.type === 'node' && t.node.ready !== false && !t.node.gone && !foreign(t);
  const busyFight = () => combat.list().some((m) => Math.hypot(m.x - player.x, m.y - player.y) < NEAR);

  /** 按在 (w.x, w.y) 上、指着 t：'chop' / 'swing' / 'go'（够不着，按住了就走过去）/ ''；第二个是对着的东西 */
  function judge(w, t) {
    if (!wild()) return ['', null];
    if (t && t.type === 'node') {
      if (t.node.gone || foreign(t)) return ['', t];                       /* 采不了的：照旧点一下说一句为什么 */
      if (!inReach(t)) return ['go', t];
      return ripe(t) ? ['chop', t] : combat.active() ? ['swing', null] : ['', t];
    }
    if (t && t.type === 'mob') return inReach(t) ? ['swing', t] : ['go', t];
    if (t) return ['', t];
    const dx = w.x - player.x, dy = w.y - (player.y - 9), d = Math.hypot(dx, dy), v = DIRV[player.dir], f = probeTarget();
    if (combat.active() && busyFight() && d <= FIGHT) return ['swing', null];      /* 怪都贴上来了：先打怪，别去砍旁边的树 */
    if (ripe(f) && inReach(f) && (d <= FACED || (d <= AHEAD && (dx * v[0] + dy * v[1]) / d > 0.7))) return ['chop', f];
    return combat.active() && d <= NEAR ? ['swing', null] : ['', null];
  }

  /** 每一帧叫一次，在 hold.js 前面。can = 现在能不能动手（没开面板、没在换地方、没在钓鱼） */
  function tick(dt, can) {
    time += dt; if (cd > 0) cd -= dt;
    if (swing && (swing.t += dt) > GAP + 0.06) swing = null;
    for (const [k, s] of shaking) if ((s.t += dt) > SHAKE) still(k);
    const h = input.hold();
    if (h !== press) {
      press = h; mode = '';
      if (h && can && !h.over) {
        const w = toWorld(h.x, h.y), [what, t] = judge(w, pointTarget(w.x, w.y));
        if (what === 'chop') { if (hitsOf(t.node.kind) > 1 || player.lock <= 0) { mode = what; claim(h); begin(t, false); } }     /* 上一把草还没割完就点了下一把：留给 takeTaps 排队，别丢了 */
        else if (what === 'swing') { mode = what; claim(h); slash(w, t); }
        else if (what === 'go') { mode = what; h.go = t; }
      }
    }
    if (swing && !job && combat.swinging()) swing = null;                   /* 砍完马上去打怪：换回剑 */
    if (!can) { drop(); if (press) mode = ''; return; }
    if (moving() && !(job && job.hit)) drop();                                                   /* 自己走开了：不砍了（砍过的几下记着） */
    if (mode === 'go' && press && press.long) { claim(press); mode = ''; go(press.go); }     /* 按住远处的树、怪：走过去 */
    if (!mode && !job && press && (press.used || press.long) && !moving() && combat.active() && busyFight()) { mode = 'swing'; claim(press); }     /* 走到怪跟前了、树砍完了、怪自己凑过来了，还按着：接着挥 */
    if (mode === 'swing' && player.lock <= 0 && combat.canSwing()) { const p = input.pointer; slash(toWorld(p.x, p.y), null); }
    if (job && job.hit && swing && swing.t >= LAND) land();
    if (job && !job.hit && cd <= 0 && player.lock <= 0) {
      if (!ripe(job.t) || !inReach(job.t)) drop();
      else if (job.auto || job.want > 0 || mode === 'chop') strike();
      else job = null;
    }
  }
  function claim(h) { h.used = h.over = true; halt(); }

  /** 太快了、画面又卡，按下和松开挤在同一帧里：世界只看得见“点了一下”，从这儿补上 */
  function click(w, t) {
    const [what, q] = judge(w, t);
    if (what === 'chop') { halt(); begin(q, false); return true; }
    if (what === 'swing') { halt(); slash(w, q); return true; }
    return false;
  }
  /** E、手指点、走到了跟前：一下一下自己砍完 */
  function work(t) { begin(t, true); }

  function begin(t, auto) {
    const id = keyOf(t), same = job && job.id === id;
    if (job && job.hit && !same) land();
    if (same) { job.auto = job.auto || auto; if (!auto) job.want = Math.min(1, job.want + 1); return; }
    /* 一下就好的、还没长出来的、这会儿采不了的（没力气、手艺不够、背包满）：照旧直接去采，该说什么规则来说 */
    if (hitsOf(t.node.kind) < 2 || t.node.ready === false || !allowed(t)) { job = null; if (player.lock <= 0) reap(t); if (press && mode === 'chop') mode = ''; return; }
    job = { t, id, auto, want: 1, hit: false };
  }
  const allowed = (t) => { try { return game.rules.apply(game.state, { type: 'gather', node: t.node.id }, game.now()).ok; } catch (e) { return false; } };
  function drop() { job = null; if (mode === 'chop') mode = ''; }

  /* 抡起来 */
  function strike() {
    const t = job.t, tool = WORK[t.node.kind][1];
    face(t); player.play('use', LOCK); game.sfx.play('swing');
    swing = { t: 0, dir: player.dir, tier: tool }; swings++; cd = GAP; job.hit = true; if (job.want > 0) job.want--;
  }
  /* 砍上去：木屑、声音、树抖一下；够数了就真的采下来 */
  function land() {
    const { t, id } = job, [need, , chip] = WORK[t.node.kind]; job.hit = false;
    const c = cuts.get(id), n = (c && time - c.at < FORGET ? c.n : 0) + 1, last = n >= need, wood = chip === 'wood';
    if (cuts.size > 40) cuts.clear();
    const x = Math.round(t.wx - (t.wx - player.x) * 0.3), y = Math.round(t.wy + (wood ? -5 : -4));
    spray('chip_' + chip, x, y, player.dir === 'up' ? zOf(player.y) - 0.0005 : undefined);        /* 树在上面：碎屑从人背后飞出来，别糊在后脑勺上 */
    if (wood && t.node.prop) spray(window.TOWN_XMAS ? 'chip_snow' : 'chip_leaf', Math.round(t.wx), Math.round(t.wy) - 28);
    if (!wood && art.anim('hit')) effects.push({ anim: 'hit', x, y: y - 1, t: 0 });
    game.sfx.play(wood ? (last ? 'fell' : 'chop') : 'mine');
    if (last) {
      cuts.delete(id); still(id); job = null;
      if (mode === 'chop') mode = '';                                      /* 砍完就停：还按着也不接着砍旁边那棵 */
      reap(t, true);
    } else { cuts.set(id, { n, at: time }); shake(t, id, wood); }
  }
  function spray(anim, x, y, z) { if (art.anim(anim)) effects.push({ anim, x, y, t: 0, z }); }

  /* 挥剑：朝着鼠标那边（指着怪就朝着怪） */
  function slash(w, t) {
    if (t) { combat.attack(t.mob); return; }
    const dx = w.x - player.x, dy = w.y - (player.y - 9);
    if (player.lock <= 0 && Math.hypot(dx, dy) > 4) player.dir = Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? 'right' : 'left') : dy > 0 ? 'down' : 'up';
    combat.swing();
  }

  /* ---------------- 树抖一下 ---------------- */
  /* 场景里的树是一整批摆好的，挪一棵就得全部重摆：抖的时候把它从那批里拿出来，自己每帧画，停了再放回去（一共重摆两次） */
  function shake(t, id, soft) {
    const s = shaking.get(id), side = t.wx >= player.x ? 1 : -1;
    if (s) { s.t = 0; s.side = side; return; }
    const p = t.node.prop, r = t.region; if (!p || !r || !r.touchProps || p.hidden) return;
    p.hidden = true; r.touchProps(); shaking.set(id, { p, r, t: 0, side, soft });
  }
  function still(id) { const s = shaking.get(id); if (!s) return; shaking.delete(id); s.p.hidden = false; s.r.touchProps(); }
  function draw(blend) {
    for (const s of shaking.values()) {
      const f = s.r.frameFor(s.p), x = s.p.x + s.r.dx, y = s.p.y + s.r.dy, z = zOf(y), o = s.p.tint ? { tint: s.p.tint } : undefined;
      const k = Math.sin(s.t * 34) * Math.exp(-s.t * 8) * s.side;
      if (!s.soft) { blend.add(f, x + Math.round(k * 2), y, z, o); continue; }
      /* 树根不动，越往上晃得越多：横着切成几段，一段比一段多挪一点 */
      const N = 5, rows = Math.ceil(f.h / N);
      for (let i = 0; i < N; i++) { const y0 = i * rows, h = Math.min(rows, f.h - y0); if (h > 0) blend.add({ atlas: f.atlas, x: f.x, y: f.y + y0, w: f.w, h, ax: f.ax, ay: f.ay - y0 }, x + Math.round(k * 4.4 * (1 - i / (N - 1))), y, z, o); }
    }
  }

  return {
    tick, click, work, draw,
    /** 手上现在拿着的家伙（砍着的时候把剑换下来）；swinging 给 held.js 画，别人那边靠 swings 知道又抡了一下 */
    tool: () => (job || swing ? (job ? WORK[job.t.node.kind][1] : swing.tier) : null),
    swinging: () => (swing ? { t: swing.t * 0.72, dir: swing.dir, tier: swing.tier } : null),
    get swings() { return swings; },
    get on() { return !!job; },
    /** 换地方：手上的活放下，抖着的放回去 */
    stop() { job = null; swing = null; mode = ''; for (const k of [...shaking.keys()]) still(k); },
    shift() {},                    /* 坐标都是现算的（地方自己的坐标 + 那个地方在哪儿），换原点不用管 */
    debug: () => ({ job, mode, cuts, shaking, swing }),
  };
}
