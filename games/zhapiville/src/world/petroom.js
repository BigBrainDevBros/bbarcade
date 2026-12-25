/* 家里的小动物：没带出门的都住在屋里，各走各的——溜达两步、坐一会儿、挑个舒服的地方打盹（炉子跟前、地毯、坐垫、床上）。
   喂了饭，一屋子都跑去饭盆边上吃。谁也不挡路；家具一挪，压着的自己让开。
   这里只管它们去哪儿、在干什么；长什么样、怎么画在 pets.js。
   一只就是 pets.js 的 follower，多记几样：plan 在干什么、wait 还待多久、seat 离地多高（趴在床上）、hop 正蹦上蹦下。 */
import { TILE } from '../engine/gfx.js';
import { HOME_W, HOME_H, HOME_ORIGIN as O } from './maps.js';

const WALK = 26, RUN = 74, MOVERS = 3;             /* 走多快、跑去吃饭多快；最多几只同时在走，不然满屋子乱窜 */
const APART = 17;                                   /* 两只之间至少隔这么远，不叠在一块儿 */
/* 能趴上去的：离左上角那格的中间偏多少、离地多高 */
const SEAT = { f_cushion: [[0, 4]], f_bed: [[4, 8], [16, 8]] };
const rnd = (a, b) => a + Math.random() * (b - a), any = (l) => l[(Math.random() * l.length) | 0];

export function createPetRoom({ scene, furn, bowl }) {
  let list = [], checkT = 0;
  const open = (x, y) => !scene().blocked(x - 4, y - 4, x + 4, y);
  const goal = (f) => f.goal || f;
  const roomy = (x, y, me) => list.every((o) => o === me || Math.hypot(goal(o).x - x, (goal(o).y - y) * 1.3) >= APART);

  /* ---------------- 挑地方 ---------------- */
  /** 舒服的地方：炉子跟前、宠物角的圆毯子、地毯、坐垫、床 */
  function cosy() {
    const out = [[222, 78], [240, 74], [258, 78], [230, 92], [250, 92], [246, 186], [286, 186], [240, 170]].map(([x, y]) => ({ x, y }));
    for (const f of furn()) {
      const { id, x, y } = f.item;
      if (id === 'f_rug') out.push({ x: (O.x + x + 0.6) * TILE, y: (O.y + y + 1.2) * TILE }, { x: (O.x + x + 1.4) * TILE, y: (O.y + y + 1.7) * TILE });
      for (const [dx, up] of SEAT[id] || []) out.push({ x: (O.x + x) * TILE + 8 + dx, y: (O.y + y + 1) * TILE - 1.5, up, on: id + x + ',' + y });
    }
    return out;
  }
  function pick(f, nice) {
    for (let k = 0; k < 14; k++) {
      const q = nice && k < 9 ? any(cosy()) : { x: rnd(O.x + 0.5, O.x + HOME_W - 0.5) * TILE, y: rnd(O.y + 1.2, O.y + HOME_H - 0.1) * TILE };
      if (!roomy(q.x, q.y, f)) continue;
      if (q.up ? beside(q) : open(q.x, q.y)) return q;
    }
    return null;
  }
  /** 趴上去之前先站在哪儿：前头、两边 */
  function beside(q) { for (const [dx, dy] of [[0, 13], [-20, 2], [20, 2], [0, -14]]) if (open(q.x + dx, q.y + dy)) return { x: q.x + dx, y: q.y + dy }; return null; }

  /* ---------------- 一举一动 ---------------- */
  function stay(f, wait, still = 0) { f.plan = 'stay'; f.wait = wait; f.still = still; f.moving = false; f.path = null; f.goal = null; f.dir = 'down'; }
  /** 蹦到 (x, y)，落在 up 那么高 */
  function leap(f, x, y, up, then) { f.plan = 'leap'; f.moving = false; f.still = 0; f.hop = { x0: f.x, y0: f.y, u0: f.seat || 0, x, y, up, t: 0, then }; if (Math.abs(x - f.x) > 2) f.dir = x > f.x ? 'right' : 'left'; }
  function go(f, q, speed, done) {
    const sc = scene(), to = q.up ? beside(q) : q; if (!to) return stay(f, rnd(3, 8));
    if (f.seat) { const g = floorNear(f); if (g) { f.goal = q; return leap(f, g.x, g.y, 0, () => go(f, q, speed, done)); } }
    const path = sc.findPath(f.x, f.y, to.x, to.y); if (!path) return stay(f, rnd(3, 8));
    f.plan = 'walk'; f.path = path; f.pi = 0; f.speed = speed; f.goal = q; f.done = done; f.still = 0; f.joy = 0;
  }
  /** 从坐垫、床上下来，或者被家具压住了：最近的一块空地 */
  function floorNear(f) {
    for (let r = 10; r < 130; r += 9) for (let k = 0; k < 12; k++) { const a = Math.PI / 2 + (k % 2 ? 1 : -1) * Math.ceil(k / 2) * Math.PI / 6, x = f.x + Math.cos(a) * r, y = f.y + Math.sin(a) * r; if (open(x, y)) return { x, y }; }
    return null;
  }
  function arrive(f) {
    const q = f.goal, done = f.done; f.done = null;
    if (done) return done(f);
    if (q && q.up) return leap(f, q.x, q.y, q.up, () => { stay(f, rnd(26, 55), 10); f.on = q.on; f.goal = q; });
    if (q && Math.random() < 0.5) return stay(f, rnd(20, 45), 9);        /* 躺下打盹 */
    stay(f, rnd(5, 16)); if (Math.random() < 0.3) f.hopT = 0.34;
  }
  function step(f, dt, player, movers) {
    f.t += dt; if (f.hopT > 0) f.hopT -= dt; if (f.joy > 0) f.joy -= dt;
    if (f.plan === 'leap') {
      const h = f.hop; h.t = Math.min(1, h.t + dt / 0.34); f.x = h.x0 + (h.x - h.x0) * h.t; f.y = h.y0 + (h.y - h.y0) * h.t;
      f.seat = h.u0 + (h.up - h.u0) * h.t + Math.sin(h.t * Math.PI) * 7;
      if (h.t >= 1) { f.seat = h.up; f.on = ''; h.then(); }
      return;
    }
    if (f.plan === 'walk') {
      const p = f.path[f.pi], dx = p.x - f.x, dy = p.y - f.y, d = Math.hypot(dx, dy), st = f.speed * dt;
      f.moving = true; f.still = 0;
      if (Math.abs(dx) > Math.abs(dy) * 0.8) { if (Math.abs(dx) > 0.5) f.dir = dx > 0 ? 'right' : 'left'; } else f.dir = dy > 0 ? 'down' : 'up';
      if (d <= st) { f.x = p.x; f.y = p.y; if (++f.pi >= f.path.length) { f.moving = false; arrive(f); } } else { f.x += dx / d * st; f.y += dy / d * st; }
      return;
    }
    if (f.plan === 'eat') { f.wait -= dt; f.still = 0; if (f.wait <= 0) { f.joy = 1.1; stay(f, rnd(4, 14)); f.dir = 'down'; } return; }
    /* 待着：主人走近了站起来看着你，高兴地蹦一下；睡着的不吵它 */
    const close = Math.hypot(player.x - f.x, player.y - f.y) < 26;
    if (close && player.moving && !f.seat && f.still < 14) { if (f.still > 2.4 && f.hopT <= 0) f.hopT = 0.34; f.still = Math.min(f.still, 0.5); f.wait = Math.max(f.wait, 1.6); }
    f.still += dt; f.wait -= dt;
    if (f.wait <= 0) {
      if (movers >= MOVERS) { f.wait = rnd(1, 4); return; }
      const q = pick(f, Math.random() < 0.6); if (q) go(f, q, WALK); else f.wait = rnd(3, 8);
    }
  }

  return {
    get list() { return list; },
    /** 屋里该有哪几只：[{ key, set }]；make(set, x, y) 造一只新的。已经在的不动它 */
    sync(want, make, from) {
      const was = new Map(list.map((f) => [f.key, f])); list = [];
      const fresh = [];
      for (const w of want) { const f = was.get(w.key); if (f) list.push(f); else fresh.push(w); }
      for (const w of fresh) {
        const f = make(w.set, 0, 0); f.key = w.key; f.seat = 0; f.on = '';
        const q = (from && from.key === w.key && from) || pick(f, true) || { x: O.x * TILE + 30, y: (O.y + 3) * TILE };
        f.x = q.x; f.y = q.y; stay(f, rnd(3, 26), rnd(0, 26));
        if (q.up) { f.seat = q.up; f.on = q.on; f.goal = q; }
        list.push(f);
      }
    },
    tick(dt, player) {
      let movers = 0; for (const f of list) if (f.plan === 'walk') movers++;
      for (const f of list) { const was = f.plan; step(f, dt, player, movers); if (was !== 'walk' && f.plan === 'walk') movers++; }
      /* 家具动过了：趴着的那张床没了，或者站的地方被压住了 */
      if ((checkT -= dt) > 0) return; checkT = 0.5;
      const seats = cosy();
      for (const f of list) {
        if (f.plan === 'leap') continue;
        const lost = f.seat ? !seats.some((q) => q.on === f.on) : !open(f.x, f.y) && f.plan !== 'walk'; if (!lost) continue;
        const g = floorNear(f); if (g) leap(f, g.x, g.y, 0, () => stay(f, rnd(2, 6)));
      }
    },
    /** 开饭：都跑去饭盆边上围一圈 */
    feed() {
      const b = bowl(); let k = 0;
      const ring = [[-15, 2], [16, 3], [-9, -10], [-21, -8], [-26, 5], [24, -4], [-34, -4], [-18, 5], [8, 5], [-40, 4]].filter(([x, y]) => open(b.x + x, b.y + y));
      for (const f of list) {
        const [dx, dy] = ring[k++ % Math.max(1, ring.length)] || [-15, 2], q = { x: b.x + dx, y: b.y + dy };
        const eat = () => { stay(f, 0); f.plan = 'eat'; f.wait = rnd(3.6, 5.2); f.goal = q; f.dir = dx < 0 ? 'right' : 'left'; };
        if (f.plan === 'leap') { const h = f.hop; h.then = () => { f.seat = h.up; go(f, q, RUN, eat); }; } else go(f, q, RUN, eat);
      }
    },
    /** 被摸了：停下来，高兴一会儿 */
    pat(f) { if (f.plan === 'walk') stay(f, rnd(3, 6)); f.wait = Math.max(f.wait || 0, 3); f.still = 0; f.joy = 1.3; },
    clear() { list = []; },
  };
}
