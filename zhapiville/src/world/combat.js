/* 打怪（浏览器这一半）：野外的怪怎么转悠、怎么跳过来、怎么挨打，主角怎么挥剑、掉心、被打晕。
   规则只认“打倒了哪只怪”（rules 里的 hunt 动作，给掉落、记冷却都在那边算），一刀一刀的打斗全在这里演：
   - 怪：每只有固定的家（地图 map.mobs），在家附近转；主角走近了就追，追远了回家。史莱姆和雪绒球一跳一跳地走，蘑菇怪迈小碎步。
   - 挥剑：E / 空格 / 点怪。在野外剑一直拿在手上（画法在 held.js）。朝着面前挥一道弧，弧里的怪都挨一下。拿的是背包里最好的那把剑，没有剑就是木棍。
   - 手感：打中时停顿几帧（顿帧）、怪闪白、往后弹、飘伤害数字、镜头轻轻一抖；被碰到时主角也往后弹，闪一秒（这一秒不会再掉心）。
   - 心：5 颗（10 点，级数高了多几颗），过一会儿不挨打就慢慢回；回到城里立刻回满。掉光了就晕过去，醒来在镇门口，“吃饱了”没了，东西一样不掉。吃东西马上回几颗。
   - 一张大地图：画面附近的每个野外各有一群怪（pack），走近了就放出来、走远了收掉。人还在镇里就看得见它们在转，走进走出它们都在原地。
     怪只在自己那个野外里走，出不来；人不在它们那个野外，它们不追、人也打不着。坐标都是“活动坐标”，换了原点由 shift 整个平移。
   出错就整个关掉（和 deco.js 的 safe() 一样）：怪不见了、剑挥不出来，但别的照常玩。 */
import { Z, zOf } from '../engine/gfx.js';
import { SWING_SHOW } from './held.js';

const DIRV = { left: [-1, 0], right: [1, 0], up: [0, -1], down: [0, 1] };
const WILD_LEVEL = { wild: 1, wild2: 2, wild3: 3 };
const AGGRO = { 1: 58, 2: 68, 3: 76 };      /* 离多近怪会追过来（像素） */
const LEASH = 120;                          /* 离家这么远就不追了，回家 */
const WANDER = 38;                          /* 平时在家附近多大一圈里转 */
const REACH = 25;                           /* 剑能够着多远（从胸口算到怪的中心，再加怪的半径） */
const MOB_R = 7;                            /* 怪的半径 */
const TOUCH = 10;                           /* 怪和主角离这么近算碰到 */
const HOPPY = { slime: 1, slimep: 1, puff: 1, mini: 1, gold: 1 };
const NOOP = { list: () => [], enter() {}, sync() {}, cross() {}, shift() {}, update() {}, queue() {}, draw() {}, frozen: () => false, active: () => false, mobAhead: () => null, mobAt: () => null, swing: () => false, attack: () => false, canSwing: () => false, weapon: () => null, swinging: () => null, swings: () => 0, hint: () => null, hp: () => null, shake: () => ({ x: 0, y: 0 }), hidePlayer: () => false, healFull() {} };

export function createCombat(ctx) {
  try { return makeCombat(ctx); } catch (e) { console.warn('[combat] 打怪没开：' + (e && e.message)); return NOOP; }
}

function makeCombat({ game, art, player, scene, move, effects, faint, away, levelOf = () => 1 }) {
  /* 别的镇的野外：怪在不在看那边的记录，打倒了也记在那边（world/toll.js） */
  const stateAt = (region) => (away ? away.view(region) : game.state), extra = (region) => (away ? away.where(region) : {});
  /* 这处野外按哪个镇的等级来：要票的别的镇看那个镇的；票还没开放时打怪都记在自己头上，就照自己镇的 */
  const seat = (region) => extra(region).town || game.state.town;
  const C = game.content, R = game.rules;
  const HUNT = C.HUNT || { hp: 10, swingMs: 300, regenMs: 5000, invulnMs: 1000 };
  const KINDS = C.MOB_KINDS || {};
  /* 图没加载出来（combat 图集缺了）：不放怪，剑也不挥，野外照常采东西 */
  if (!art.has('slime_idle_0') || !art.has('slash_stick_right_1')) { console.warn('[combat] 怪的图没加载出来，先不放怪'); return NOOP; }
  const xmas = !!(typeof window !== 'undefined' && window.TOWN_XMAS) && art.has('slimex_idle_0');

  const packs = new Map();                    /* 地方的 key → { key, region, level, ox, oy, mobs }；ox、oy：这群怪的坐标是照那个地方在哪儿算的 */
  let mine = null, level = 0, time = 0;       /* 我现在所在的野外的那一群；不在野外是 null、0 */
  let hp = HUNT.hp, maxHp = HUNT.hp, invuln = 0, hurtAt = -99, regen = 0, down = false;
  let swingT = -1, swingDir = 'down', swingTier = 'stick', swingHit = false, swingCd = 0, buffered = -9, swings = 0;
  let stop = 0, shakeT = 0, shakeA = 0;
  let pushX = 0, pushY = 0;
  const nums = [], poofs = [];
  let lastHp = '', fullSaid = false, broken = false;

  const now = () => game.now();
  const name = (kind) => (KINDS[kind] && KINDS[kind].name) || '怪';
  function emitHp() {
    const k = hp + '/' + maxHp + '/' + (level ? 1 : 0);
    if (k === lastHp) return; lastHp = k;
    game.emit('hp', { hp, max: maxHp, wild: !!level });
  }

  /* 有几颗心跟着级数走；多出来的那颗一来就是满的 */
  function growHp() {     /* 级数给的，加上大钟楼盖好的那一颗 */
    let m = maxHp; try { m = R.maxHp(game.state) || maxHp; if (R.heartsOf) m = R.heartsOf(game.state, m); } catch (e) { return; }
    if (m === maxHp) return;
    if (!down) hp = Math.max(1, hp + m - maxHp);
    maxHp = m; emitHp();
  }
  /* 在野外吃东西：回几颗心（菜越好回得越多），满血也能吃 */
  function ate(hearts) {
    if (!level || down || !(hearts > 0) || hp >= maxHp) return;
    hp = Math.min(maxHp, hp + hearts * 2); player.say('emote_heart', 1.4); emitHp();
  }
  game.on('state', () => { if (!broken) growHp(); });
  game.on('events', (l) => { if (!broken) for (const e of l || []) if (e.type === 'eat') ate(e.hearts); });

  /* ---------------- 换地方 ---------------- */
  const keyOf = (region) => region.map.key || region.map.id;
  /* 传进来的一般是地方（Region / Scene）；只给一张地图也行 */
  const regionOf = (r) => { if (!r || r.map) return r; const sc = scene(); return sc && sc.map === r ? sc : { map: r }; };
  /** 传送（电车、进出屋、被打晕、刚开始）：从前的全部清掉，只留落脚的这一处的怪；别处的等 sync 来放 */
  function enter(at) {
    const region = regionOf(at);
    growHp();
    packs.clear(); mine = null;
    nums.length = 0; poofs.length = 0; swingT = -1; pushX = pushY = 0; stop = 0;
    level = (region && WILD_LEVEL[region.map.id]) || 0;
    if (!level) { hp = maxHp; down = false; invuln = 0; emitHp(); return; }
    mine = packOf(region);
    emitHp();
  }
  /* 村庄等级变了（或者刚查到别的镇几级）：没在挨打的怪换成该有的那一档；活动里才有的怪到点放出来、过点收走 */
  function grow(p) {
    const town = seat(p.region), lv = levelOf(town), t = now();
    if (!R.mobTier || !art.has('mini_idle_0')) return;
    if (lv !== p.lv) {
      p.lv = lv;
      for (const m of p.mobs) {
        if (m.event) continue;
        if (m.state === 'idle' && m.hp < m.def.hp) { p.lv = -1; continue; }     /* 正打着的这只，打完再换 */
        m.def = R.tierDef(m.kind, R.mobTier(m.kind, Number(m.id.split(':')[2]), lv), KINDS[m.kind]); m.hp = m.def.hp;
      }
    }
    const want = p.level === 1 ? R.eventMobs(town, t, lv) : [];
    if (!want.length && !p.fest) return;
    const ids = new Set(want.map((w) => w.id)), homes = p.mobs.filter((m) => !m.event);
    p.mobs = p.mobs.filter((m) => { if (!m.event || ids.has(m.id)) return true; if (m.state === 'idle') poofs.push({ x: m.x, y: m.y - 6, t: 0 }); return false; });
    want.forEach((w, i) => {
      if (p.mobs.some((m) => m.id === w.id) || !R.mobView(stateAt(p.region), w.id, t).ready) return;
      /* 落在平时那些怪的旁边：绕着它的家找一块站得住的地方 */
      const q = homes[(i * 5 + 2) % homes.length]; if (!q) return;
      let x = q.hx, y = q.hy; for (let k = 0; k < 8; k++) { const a = i * 2.4 + k * 0.9, nx = q.hx + Math.cos(a) * 26, ny = q.hy + Math.sin(a) * 18; if (!wall(p, nx, ny)) { x = nx; y = ny; break; } }
      p.mobs.push({ ...fresh(w.id, w.kind, R.parseMob(w.id).def, x, y), event: true, fall: w.kind === 'mini' ? 0.5 + (i % 6) * 0.22 : 0 });
    });
    p.fest = want.length > 0;
  }
  /** 走着跨进了另一个地方（不黑屏）：怪都不动，只是“我在哪儿”变了。出了野外，心回满、剑收起来、追着的都回头 */
  function cross(at) {
    const region = regionOf(at);
    level = (region && WILD_LEVEL[region.map.id]) || 0;
    mine = level ? packOf(region) : null;
    if (!level) { swingT = -1; pushX = pushY = 0; stop = 0; buffered = -9; if (!down) { hp = maxHp; invuln = 0; } }   /* 正晕着：等醒来那一下再回满 */
    emitHp();
  }
  /** 附近有哪些地方（每 0.3 秒、每次传送以后叫一次）：新来的野外放一群怪，走远了的收掉 */
  function sync(regions) {
    for (const p of packs.values()) p.seen = false;
    for (const region of regions || []) {
      if (!region || !WILD_LEVEL[region.map.id]) continue;
      const p = packOf(region); p.seen = true;
      /* 地方挪了位置、却没人告诉过我（漏了一次 shift）：跟过去 */
      const dx = (region.dx || 0) - p.ox, dy = (region.dy || 0) - p.oy;
      if (dx || dy) slide(p, dx, dy);
      grow(p);
    }
    for (const p of packs.values()) if (!p.seen && p !== mine) packs.delete(p.key);
  }
  /** 活动坐标的原点换了：怪、数字、烟都跟着平移 */
  function shift(dx, dy) {
    for (const p of packs.values()) slide(p, dx, dy);
    for (const n of nums) { n.x += dx; n.y += dy; }
    for (const p of poofs) { p.x += dx; p.y += dy; }
  }
  function slide(p, dx, dy) {
    p.ox += dx; p.oy += dy;
    for (const m of p.mobs) { m.x += dx; m.y += dy; m.hx += dx; m.hy += dy; m.gx += dx; m.gy += dy; }
  }
  function packOf(region) {
    const key = keyOf(region); let p = packs.get(key);
    if (p) { p.region = region; return p; }
    p = { key, region, level: WILD_LEVEL[region.map.id], ox: region.dx || 0, oy: region.dy || 0, mobs: hatch(region.map, region.dx || 0, region.dy || 0, stateAt(region)), seen: true };
    packs.set(key, p); grow(p); return p;
  }
  function hatch(map, ox, oy, s) {
    const mobs = [], t = now();
    for (const sp of map.mobs || []) {
      const def = KINDS[sp.kind]; if (!def) continue;
      let ready = true, left = 0;
      try { const v = R.mobView(s, sp.id, t); ready = v.ready; left = v.msLeft; } catch (e) { /* 规则不认识就当在 */ }
      mobs.push({ ...fresh(sp.id, sp.kind, def, sp.x + ox, sp.y + oy), state: ready ? 'idle' : 'gone', backAt: ready ? 0 : t + left });
    }
    return mobs;
  }
  const fresh = (id, kind, def, x, y) => ({ id, kind, def, hx: x, hy: y, x, y, hp: def.hp, state: 'idle', backAt: 0,
    gait: Math.random(), think: Math.random() * 2, gx: x, gy: y, kx: 0, ky: 0, stun: 0, flash: 0, cool: 0, flip: Math.random() < 0.5, mode: 'idle', ph: Math.random() * 10, st: 0 });

  /* ---------------- 每帧 ---------------- */
  function update(dt, paused) {
    time += dt;
    if (shakeT > 0) shakeT = Math.max(0, shakeT - dt);
    for (let i = nums.length - 1; i >= 0; i--) { nums[i].t += dt; if (nums[i].t > 0.6) nums.splice(i, 1); }
    for (let i = poofs.length - 1; i >= 0; i--) { poofs[i].t += dt; if (poofs[i].t > 0.34) poofs.splice(i, 1); }
    if (!level && !packs.size) return;
    if (stop > 0) { stop -= dt; return; }           /* 顿帧：怪和主角都停一下，特效照走 */
    if (paused) return;
    if (level) fight(dt);
    const t = now();
    for (const p of packs.values()) for (const m of p.mobs) think(m, dt, t, p);
    if (level) emitHp();
  }
  /* 我这一边：挥剑、被撞开、回心（只在野外） */
  function fight(dt) {
    if (swingT >= 0) { swingT += dt; if (!swingHit && swingT >= 0.05) { swingHit = true; resolveSwing(); } if (swingT > SWING_SHOW) swingT = -1; }
    if (swingCd > 0) swingCd -= dt;
    if (buffered >= 0 && time - buffered < 0.25 && swingCd <= 0 && player.lock <= 0) swing();
    if (invuln > 0) invuln -= dt;
    /* 主角被撞开 */
    if (Math.abs(pushX) + Math.abs(pushY) > 2) { move(pushX * dt, pushY * dt); const k = Math.exp(-12 * dt); pushX *= k; pushY *= k; } else pushX = pushY = 0;
    /* 回心：好一阵没挨打，每隔 regenMs 回一点 */
    if (!down && hp < maxHp && time - hurtAt > 4) { regen += dt; if (regen >= HUNT.regenMs / 1000) { regen = 0; hp++; emitHp(); } } else regen = 0;
  }

  function think(m, dt, t, pack) {
    if (m.state === 'gone') {
      /* 刷新：时间到了、规则也说在了，而且主角不在跟前（免得脸上冒出一只） */
      if (t < m.backAt || (m.st -= dt) > 0) return;
      m.st = 1;
      let ready = true; try { ready = R.mobView(stateAt(pack.region), m.id, t).ready; } catch (e) { ready = true; }
      if (!ready || Math.hypot(player.x - m.hx, player.y - m.hy) < 56) return;
      Object.assign(m, { state: 'idle', hp: m.def.hp, x: m.hx, y: m.hy, kx: 0, ky: 0, stun: 0, flash: 0, cool: 0.8, mode: 'idle', think: 1 });
      poofs.push({ x: m.x, y: m.y - 6, t: 0.12 });
      return;
    }
    if (m.state === 'dying') { m.st += dt; if (m.st > 0.2) { m.state = 'gone'; m.st = 0; } return; }
    if (m.fall > 0) { m.fall -= dt; if (m.fall <= 0 && art.anim('dust')) effects.push({ anim: 'dust', x: Math.round(m.x), y: Math.round(m.y), t: 0 }); return; }   /* 史莱姆雨：正从天上掉下来 */
    if (m.flash > 0) m.flash -= dt;
    if (m.cool > 0) m.cool -= dt;
    /* 被打飞 */
    if (Math.abs(m.kx) + Math.abs(m.ky) > 1) { walk(pack, m, m.kx * dt, m.ky * dt); const k = Math.exp(-9 * dt); m.kx *= k; m.ky *= k; } else m.kx = m.ky = 0;
    if (m.stun > 0) { m.stun -= dt; return; }
    if (m.rest > 0) { m.rest -= dt; m.moving = false; return; }   /* 撞了人以后愣一下，不贴着人一直撞 */
    const dpx = player.x - m.x, dpy = (player.y - 2) - m.y, dp = Math.hypot(dpx, dpy);
    const dh = Math.hypot(m.x - m.hx, m.y - m.hy);
    let gx = m.gx, gy = m.gy, speed = m.def.speed || 30;
    const here = pack === mine;                /* 人不在它们这个野外：不追、不碰 */
    if (here && !down && hp > 0 && dp < AGGRO[pack.level] && dh < LEASH && m.mode !== 'home') { m.mode = 'chase'; gx = player.x; gy = player.y - 2; }
    else {
      if (m.mode === 'chase' || dh > LEASH) m.mode = 'home';
      if (m.mode === 'home') { gx = m.hx; gy = m.hy; speed *= 0.8; if (dh < 6) { m.mode = 'idle'; m.think = 1 + Math.random() * 2; } }
      else {
        m.think -= dt; speed *= 0.45;
        if (m.think <= 0) {
          m.think = 1.6 + Math.random() * 2.6;
          if (Math.random() < 0.6) { const a = Math.random() * Math.PI * 2, r = Math.random() * WANDER; m.gx = m.hx + Math.cos(a) * r; m.gy = m.hy + Math.sin(a) * r * 0.7; m.mode = 'wander'; }
          else m.mode = 'idle';
        }
        gx = m.gx; gy = m.gy;
        if (m.mode === 'idle') gx = m.x, gy = m.y;
      }
    }
    const dx = gx - m.x, dy = gy - m.y, d = Math.hypot(dx, dy);
    m.moving = d > 3;
    if (m.moving) {
      const ux = dx / d, uy = dy / d;
      if (Math.abs(ux) > 0.15) m.flip = ux < 0;
      let v = speed;
      if (HOPPY[m.kind]) {
        /* 一跳一跳：只有在空中那一段往前挪，速度给足一点，平均下来和表上的差不多 */
        m.gait += dt / (m.mode === 'chase' ? 0.62 : 0.8);
        const p = m.gait % 1; v = p > 0.2 && p < 0.72 ? speed * 1.9 : 0;
      } else m.gait += dt * 1.6;
      const step = Math.min(d, v * dt);
      if (step > 0) walk(pack, m, ux * step, uy * step);
    } else if (HOPPY[m.kind]) { const p = m.gait % 1; if (p > 0.05 && p < 0.95) m.gait += dt / 0.62; }   /* 落地再停 */
    /* 碰到主角 */
    if (here && !down && hp > 0 && invuln <= 0 && m.cool <= 0 && Math.hypot(player.x - m.x, (player.y - 6) - (m.y - 4)) < TOUCH) hurt(m);
  }
  /* 只看它自己那个野外：到了边上就是墙，追不到镇里去 */
  function wall(p, x, y) {
    const r = p.region; x -= p.ox; y -= p.oy;
    if (r.blockedIn) return r.blockedIn(x - 3, y - 3, x + 3, y);
    const sc = r.blocked ? r : scene(); return !sc || sc.blocked(x - 3, y - 3, x + 3, y);
  }
  function walk(p, m, dx, dy) {
    if (dx && !wall(p, m.x + dx, m.y)) m.x += dx;
    if (dy && !wall(p, m.x, m.y + dy)) m.y += dy;
  }

  /* ---------------- 挨打 ---------------- */
  function hurt(m) {
    const atk = m.def.atk || 1;
    hp = Math.max(0, hp - atk); hurtAt = time; invuln = (HUNT.invulnMs || 1000) / 1000; regen = 0;
    const dx = player.x - m.x, dy = (player.y - 6) - (m.y - 4), d = Math.hypot(dx, dy) || 1;
    pushX = (dx / d) * 170; pushY = (dy / d) * 170;
    m.kx = -(dx / d) * 90; m.ky = -(dy / d) * 90; m.cool = 1.1; m.stun = 0.25; m.rest = 0.6;
    stop = 0.05; shake(2.5, 0.18);
    game.sfx.play('hurt');
    emitHp();
    if (hp <= 0) knockedOut();
  }
  function knockedOut() {
    if (down) return;
    down = true; swingT = -1;
    player.play('use', 900); player.say('emote_zzz', 1.6);
    game.sfx.play('faint');
    setTimeout(async () => {
      try { await faint(); } catch (e) { console.warn('[combat] 晕倒以后没回城：' + (e && e.message)); }
      hp = maxHp; down = false; invuln = 0; pushX = pushY = 0; emitHp();
    }, 900);
  }

  /* ---------------- 挥剑 ---------------- */
  function tierNow() {
    let w = null; try { w = R.weaponOf(game.state); } catch (e) { w = null; }
    return w ? w.replace('sword_', '') : 'stick';
  }
  function canSwing() { return !!level && !down && !game.paused && swingCd <= 0 && player.anim !== 'hold'; }
  /* 手快：上一刀还没收回来就又按了，记下来，一能挥就挥（0.25 秒内有效） */
  function swing() {
    if (!canSwing()) { if (level && !down) buffered = time; return false; }
    buffered = -9;
    swingT = 0; swingHit = false; swings++; swingDir = player.dir; swingTier = tierNow();
    if (!art.has('slash_' + swingTier + '_right_1')) swingTier = 'stick';
    swingCd = (HUNT.swingMs || 300) / 1000;
    player.play('use', 160);
    game.sfx.play('swing');
    return true;
  }
  function facing(m, tight) {
    const v = DIRV[player.dir], cx = player.x, cy = player.y - 9;
    const dx = m.x - cx, dy = (m.y - 5) - cy, d = Math.hypot(dx, dy);
    if (d > REACH + MOB_R) return -1;
    if (d < 9) return d;
    return (dx * v[0] + dy * v[1]) / d >= (tight ? 0.45 : 0.2) ? d : -1;
  }
  function resolveSwing() {
    let dmg = 1; try { dmg = Math.max(1, R.hitDamage(game.state, now())); } catch (e) { dmg = 1; }
    let any = false, killed = false;
    if (!mine) return;
    for (const m of mine.mobs) {
      if (m.state !== 'idle' || facing(m) < 0) continue;
      any = true;
      m.hp -= dmg; m.flash = 0.07; m.stun = 0.3; m.mode = 'chase';
      const dx = m.x - player.x, dy = (m.y - 5) - (player.y - 9), d = Math.hypot(dx, dy) || 1;
      const kb = m.kind === 'puff' ? 120 : 165;
      m.kx = (dx / d) * kb; m.ky = (dy / d) * kb;
      nums.push({ n: dmg, x: m.x, y: m.y - 14, t: 0, gold: dmg >= 4 });
      if (art.anim('hit')) effects.push({ anim: 'hit', x: Math.round(player.x + (dx / d) * Math.min(d, 18)), y: Math.round(player.y - 9 + (dy / d) * Math.min(d, 18)), t: 0 });
      if (m.hp <= 0) { kill(m); killed = true; }
    }
    if (any) {
      stop = killed ? 0.09 : 0.055; shake(killed ? 2.5 : 1.5, killed ? 0.16 : 0.1);
      game.sfx.play(killed ? 'pop' : 'squish');
      /* 打中了：主角自己也往回顿一下，有“砍实了”的感觉 */
      const v = DIRV[player.dir]; pushX -= v[0] * 40; pushY -= v[1] * 40;
    }
  }
  function kill(m) {
    m.state = 'dying'; m.st = 0; m.stun = 0;
    m.backAt = now() + (m.def.cdMs || 240000);
    poofs.push({ x: m.x, y: m.y - 6, t: 0 });
    report({ type: 'hunt', mob: m.id, quiet: true, ...(m.def.tier ? { tier: m.def.tier } : null), ...extra(mine && mine.region) }, 0);
  }
  async function report(a, tries) {
    const res = await game.act(a);
    if (res && res.ok) {
      const e = (res.events || []).find((x) => x.type === 'hunt');
      if (e && e.full && !fullSaid) { fullSaid = true; game.ui.toast('今天从怪身上拿够了，再打也不掉东西了，明天再来', 'info'); }
      return;
    }
    const code = res && res.error && res.error.code;
    if (code === 'too_fast_hunt' && tries < 3) { setTimeout(() => report(a, tries + 1), 1500); return; }
    if (code === 'mob_gone' || code === 'too_fast_hunt') return;
    if (res && res.error && res.error.msg) game.ui.toast(res.error.msg, 'bad');
  }
  function shake(a, t) { if (a >= shakeA || shakeT <= 0) { shakeA = a; shakeT = t; } }

  /* ---------------- 找怪 ---------------- */
  function mobAhead() {
    if (!mine || down) return null;
    let best = null, bd = 1e9;
    for (const m of mine.mobs) { if (m.state !== 'idle') continue; const d = facing(m, true); if (d >= 0 && d < bd) { bd = d; best = m; } }
    return best;
  }
  function mobAt(wx, wy, slack) {
    if (!mine || down) return null;
    let best = null, bd = 1e9;
    for (const m of mine.mobs) { if (m.state !== 'idle') continue; const d = Math.hypot(m.x - wx, m.y - 5 - wy); if (d < 9 + (slack || 0) && d < bd) { bd = d; best = m; } }
    return best;
  }
  /* 点了一只怪、走到跟前了：转过去挥一下 */
  function attack(m) {
    if (m) { const dx = m.x - player.x, dy = (m.y - 5) - (player.y - 9); player.dir = Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? 'right' : 'left') : dy > 0 ? 'down' : 'up'; }
    return swing();
  }
  function hint(m) {
    if (!m) return null;
    const w = tierNow();
    return { text: '打' + (m.def.name || name(m.kind)) + (w === 'stick' ? ' · 木棍' : ''), can: true, mouse: true };
  }

  /* ---------------- 画 ---------------- */
  function mobFrame(m) {
    const pre = m.def.tier && art.has('t' + m.def.tier + '_' + m.kind + '_idle_0') ? 't' + m.def.tier + '_' + m.kind : xmas && (m.kind === 'slime' || m.kind === 'slimep') ? m.kind + 'x' : m.kind;
    if (m.stun > 0 && m.state === 'idle') return pre + (m.flash > 0 ? '_flash' : '_hit');
    if (m.moving || (HOPPY[m.kind] && m.gait % 1 > 0.05 && m.gait % 1 < 0.95 && m.mode !== 'idle')) {
      if (HOPPY[m.kind]) { const p = m.gait % 1; return pre + (p < 0.2 ? '_hop_0' : p < 0.45 ? '_hop_1' : p < 0.72 ? '_hop_2' : p < 0.86 ? '_hop_3' : '_idle_0'); }
      return pre + '_walk_' + (Math.floor(m.gait * 4) % 4);
    }
    const a = art.anim(pre + '_idle');
    return a ? a.frames[Math.floor((time + m.ph) * (a.fps || 2)) % a.frames.length] : pre + '_idle_0';
  }
  const line = [], byY = (a, b) => a.y - b.y;
  function draw(dyn, blend) {
    /* 怪：自带半透明影子，放在 blend 层里，从后往前加。附近几个野外的一起排 */
    line.length = 0;
    for (const p of packs.values()) for (const m of p.mobs) if (m.state === 'idle') line.push(m);
    line.sort(byY);
    for (const m of line) {
      const f = mobFrame(m);
      if (!art.has(f)) continue;
      blend.add(art.frame(f), Math.round(m.x), Math.round(m.y - (m.fall > 0 ? m.fall * m.fall * 90 + m.fall * 160 : 0)), zOf(m.y), { flipX: m.flip });
    }
    /* 剑和弧光跟着人一起画（world/held.js） */
    for (const p of poofs) {
      const k = Math.min(3, Math.floor(p.t / 0.085));
      const f = 'poof_' + k; if (art.has(f)) dyn.add(art.frame(f), Math.round(p.x), Math.round(p.y), Z.fx);
    }
    /* 伤害数字：往上飘，最后一下闪着消失 */
    for (const n of nums) {
      if (n.t > 0.45 && Math.floor(n.t * 30) % 2) continue;
      const s = String(n.n), rise = 1 - Math.pow(1 - Math.min(1, n.t / 0.5), 3);
      const x0 = Math.round(n.x - (s.length * 4) / 2 + 2), y0 = Math.round(n.y - rise * 12);
      for (let i = 0; i < s.length; i++) { const f = (n.gold ? 'dmgg_' : 'dmg_') + s[i]; if (art.has(f)) dyn.add(art.frame(f), x0 + i * 4, y0, Z.top); }
    }
  }

  /* 手上拿着什么：一出城门就拿着最好的那把剑（没剑是木棍），回城、晕倒时收起来 */
  function weapon() { return level && !down ? tierNow() : null; }
  /* 正在挥的这一下（给画剑的用）；n = 挥到第几下了，报给别的玩家 */
  function swinging() { return level && swingT >= 0 ? { t: swingT, dir: swingDir, tier: swingTier } : null; }

  /* ---------------- 出错就关掉 ---------------- */
  const safe = (fn, dflt) => (...a) => {
    if (broken) return dflt;
    try { return fn(...a); } catch (e) { broken = true; packs.clear(); mine = null; level = 0; console.warn('[combat] 出错，先关掉打怪：' + (e && e.message)); game.emit('hp', { hp: maxHp, max: maxHp, wild: false }); return dflt; }
  };
  return {
    enter: safe(enter), sync: safe(sync), cross: safe(cross), shift: safe(shift), update: safe(update), draw: safe(draw),
    frozen: () => !broken && stop > 0 && !!level,
    /* 我这个野外里还站着的怪（指路用） */
    list: () => (broken || !mine ? [] : mine.mobs.filter((m) => m.state !== 'dying' && m.state !== 'gone')),
    active: () => !broken && !!level,
    mobAhead: safe(mobAhead, null), mobAt: safe(mobAt, null),
    swing: safe(swing, false), queue: () => { if (!broken && level && !down) buffered = time; }, attack: safe(attack, false), canSwing: safe(canSwing, false), weapon: safe(weapon, null), swinging: safe(swinging, null), swings: () => swings, hint: safe(hint, null),
    hp: () => (broken ? null : { hp, max: maxHp, wild: !!level }),
    shake: () => (shakeT > 0 && !broken ? { x: Math.round((Math.random() * 2 - 1) * shakeA), y: Math.round((Math.random() * 2 - 1) * shakeA) } : { x: 0, y: 0 }),
    hidePlayer: () => !broken && invuln > 0 && !down && Math.floor(invuln * 16) % 2 === 1,
    healFull() { hp = maxHp; down = false; emitHp(); },
    /** 测试用 */
    debug: () => ({ packs, mine, level, hp, broken, nums, poofs }),
  };
}
