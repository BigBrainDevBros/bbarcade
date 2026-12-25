/* 村庄成长在世界里的样子：
   - 第四项往后的房子：轮到了就搭架子（不到一半、过了一半两个样子），修好了换成整座；大喷泉、大钟楼、大帆船在老地方翻修，顶掉原来那座。
     别的镇的也照那个镇的账画。地方在 maps.js 的 projectSites，房子怎么摆进去走的还是 index.js 的 fill。
   - 公告牌上、镇口牌坊上挂着村庄等级的牌子。
   - 夜里：灯塔转着光，镇上的灯跟着亮；新房子的窗子都有光。
   - 小活动那天看得见的东西：流星、萤火虫、跳出水的鱼、闪光的矿、地里的亮点（史莱姆雨和金史莱姆在 combat.js 里）。
   - 修好一项那一刻：满屏烟花。横幅在 ui/village.js。
   会发光的都画在天色层上面的一张小画布上（和 lit.js 一样的道理：天色盖着整张画布，画在里头再亮也是暗的）。出错只关掉自己。 */
import { TILE, zOf } from '../engine/gfx.js';
import { nightOf } from './lit.js';
import { isHomes } from './homekey.js';
import { UPGRADE, MORE_PROJECTS } from '../data/village.js';

const WARM = '#FFE08A', GREEN = '#D8F28A';
const SITE = Object.fromEntries(MORE_PROJECTS.map((p) => [p.key, p.site]));
const FLIP = { fountain2: 4, boat2: 2 };               /* 会动的两座：一秒换几张 */
/* 夜里哪儿亮：[离脚底左右、往上多少, 多大] */
const LAMPS = { bakery: [[-14, 14, 15], [12, 14, 15]], market: [[-24, 24, 13], [24, 24, 13]], greenhouse: [[0, 18, 30]], observatory: [[0, 20, 16]], clock2: [[0, 66, 18], [0, 14, 18]], garden: [[0, 14, 22]], fountain2: [[0, 18, 26]], boat2: [[-26, 22, 12], [28, 22, 12]] };
const ENTER = { bakery: { name: '面包房', r: 17 }, market: { name: '集市棚', r: 24 }, observatory: { name: '观星台', r: 20 } };   /* 走到跟前能用的 */
const FISH = ['item_crucian', 'item_carp', 'item_trout', 'item_goldfish'];
const NONE = [];
/* 翻修的两座比原来大，稍微挪一点：帆船离码头远些；钟楼往右半格，不挡种子铺的招牌 */
const OFF = { boat2: [TILE, 5], clock2: [8, 0] }, HERE = [0, 0];
const h2 = (a, b) => { let n = Math.imul(a | 0, 374761393) + Math.imul(b | 0, 668265263); n = Math.imul(n ^ (n >>> 13), 1274126177); return ((n ^ (n >>> 16)) >>> 0) / 4294967296; };

export function createVillage(ctx) {
  const { game, art, gfx, effects, player } = ctx, R = game.rules;
  const ok = art.has('v_bakery'), mine = (town) => !town || town === (game.state && game.state.town);
  let time = 0, askT = 0, fxT = 0, broken = false, hourWas = null;
  const known = new Map(), spotOf = new WeakMap(), fish = [], shots = [];

  /* ---------------- 几级、修到哪儿 ---------------- */
  async function fetch(town) { const v = await ctx.ask(() => game.backend.town.village(town), null); if (v) known.set(town, v); return v || known.get(town) || null; }
  function level(town) { if (mine(town)) return R.villageLevel(game.state); const v = known.get(town); return v ? v.level : 1; }
  const event = (town) => R.eventNow(town || (game.state && game.state.town) || 'T1', game.now(), level(town));

  /* ---------------- 房子 ---------------- */
  /** 这个镇上该有的新房子：[{ frame, x, y, … }]，交给 setExtra */
  function extras(sites, p) {
    const out = []; if (!ok || !p) return out;
    const done = p.done || [], put = (key, frame) => { const at = sites[SITE[key]]; if (at) out.push({ frame, x: at.x + (OFF[key] || HERE)[0], y: at.y + (OFF[key] || HERE)[1], kind: key === 'fountain2' ? 'well' : 'village', vil: key, nofoot: key === 'boat2' }); };
    for (const { key } of MORE_PROJECTS) {
      if (done.includes(key)) put(key, FLIP[key] || key === 'clock2' ? 'v_' + key + '_f0' : 'v_' + key);
      else if (p.key === key) put(key, 'v_' + key + (p.pct >= 0.5 ? '_1' : '_0'));
    }
    return out;
  }
  /** 被翻修顶掉的老房子 */
  function redo(p) { const s = new Set(); if (ok && p) for (const k in UPGRADE) if ((p.done || []).includes(k) || p.key === k) s.add(UPGRADE[k]); return s; }
  const projectOf = (r) => { const b = ctx.burg(r.town); return b && b.project; };

  /* ---------------- 走到跟前 ---------------- */
  function spots(r) {
    if (r.kind !== 'town' || !ok) return NONE;
    const p = projectOf(r); if (!p) return NONE;
    let c = spotOf.get(r); const sig = (p.done || []).join();
    if (!c || c.sig !== sig) { c = { sig, list: [] }; spotOf.set(r, c); for (const k in ENTER) if ((p.done || []).includes(k)) { const s = r.map.projectSites[k]; c.list.push({ kind: 'village', key: k, x: s.x, y: s.y + 4, r: ENTER[k].r }); } }
    return c.list;
  }
  const view = () => { try { return R.villageView(game.state, game.now()); } catch (e) { return null; } };
  function hint(sp, home) {
    const n = ENTER[sp.key].name, v = home ? view() : null;
    if (!v) return { text: '别的镇的' + n, can: false };
    if (sp.key === 'bakery') return v.bread && v.bread.ready ? { text: '领热面包', can: true } : { text: n + ' · 今天领过了', can: false };
    return { text: sp.key === 'market' ? '换东西' : '看星星', can: true };
  }
  async function use(sp, home) {
    if (!home) return game.ui.toast('回自己镇上才能用', 'info');
    if (sp.key === 'market') return game.ui.open('swap');
    if (sp.key === 'observatory') return game.ui.open('fest');
    const r = await game.act({ type: 'bread' });
    if (r && r.ok) { game.sfx.play('gather'); player.play('use', 300); player.say('emote_heart', 1.2); }
  }

  /* ---------------- 发光的那一层 ---------------- */
  let cv = null, g = null, used = false; const pools = new Map();
  function open() {
    if (!cv) {
      const at = document.getElementById('labels'); if (!at || !at.parentNode) return null;
      cv = document.createElement('canvas'); cv.id = 'vglow'; cv.setAttribute('aria-hidden', 'true');
      cv.style.cssText = 'position:fixed;left:0;top:0;pointer-events:none;image-rendering:pixelated'; at.parentNode.insertBefore(cv, at);
    }
    const v = gfx.view;
    if (!g || cv.width !== v.w || cv.height !== v.h || cv.style.width !== v.w * v.css + 'px') { cv.width = v.w; cv.height = v.h; cv.style.width = v.w * v.css + 'px'; cv.style.height = v.h * v.css + 'px'; g = cv.getContext('2d'); if (g) g.imageSmoothingEnabled = false; }
    used = true; return g;
  }
  /* 小的光一圈一圈叠四层，边是硬的（和路灯一样）；大的一圈圈太扎眼，用网点从中间散开 */
  const BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5];
  function pool(r, c) {
    const k = r + c; let p = pools.get(k); if (p) return p;
    p = document.createElement('canvas'); p.width = r * 2; p.height = r * 2; const q = p.getContext('2d'); q.fillStyle = c;
    if (r > 50) for (let y = 0; y < r * 2; y++) for (let x = 0; x < r * 2; x++) { const f = 1 - Math.hypot(x + .5 - r, y + .5 - r) / r; if (f <= 0) continue; const n = Math.floor(f * 6 + (BAYER[(y & 3) * 4 + (x & 3)] + .5) / 16); if (n) { q.globalAlpha = n * 0.085; q.fillRect(x, y, 1, 1); } }
    else for (const [f, a] of [[1, .13], [.76, .15], [.52, .19], [.3, .24]]) { const e = Math.round(r * f); q.globalAlpha = a; for (let y = -e; y < e; y++) { const w = Math.round(Math.sqrt(Math.max(0, e * e - (y + .5) * (y + .5)))); if (w) q.fillRect(r - w, r + y, w * 2, 1); } }
    pools.set(k, p); return p;
  }
  function glow(x, y, r, a, c = WARM, flat = 1) {
    const v = gfx.view, X = Math.round(x) - v.x, Y = Math.round(y) - v.y; if (X < -r || Y < -r || X > v.w + r || Y > v.h + r || !open()) return;
    const h = Math.round(r * flat); g.globalAlpha = a; g.drawImage(pool(r, c), X - r, Y - h, r * 2, h * 2); g.globalAlpha = 1;
  }
  function sprite(name, X, Y, a = 1) { const f = art.has(name) && art.frame(name); if (!f || !f.atlas || !f.atlas.image || !open()) return; g.globalAlpha = a; g.drawImage(f.atlas.image, f.x, f.y, f.w, f.h, Math.round(X - f.ax), Math.round(Y - f.ay), f.w, f.h); g.globalAlpha = 1; }
  /* 灯塔的光柱：绕着圈转，转到侧面最长，朝着人的时候最短 */
  function beam(x, y, k) {
    const v = gfx.view; if (x < v.x - 200 || x > v.x + v.w + 200 || y < v.y - 160 || y > v.y + v.h + 160 || !open()) return;
    const th = time * 0.6, cx = Math.cos(th), far = Math.abs(cx), sy = Math.sin(th) * 0.22; if (far < 0.06) return; g.fillStyle = WARM;
    /* 一列一列画，每列只画一次，叠不出条纹；亮度分六档 */
    for (const s of [1, -1]) { const d = cx > 0 ? s : -s; for (let n = 5; n < 172 * far; n++) { const i = n / far, a = Math.ceil(6 * (1 - i / 172)) / 6; g.globalAlpha = k * 0.3 * a * (0.25 + 0.75 * far); const w = Math.round((3 + i * 0.17) / 2) * 2; g.fillRect(Math.round(x) + s * n - v.x, Math.round(y + d * sy * i) - w / 2 - v.y, 1, w); } }
    g.globalAlpha = 1;
  }

  /* ---------------- 每帧 ---------------- */
  const outside = () => { const c = ctx.cur(); return !!c && !c.map.indoor; };
  function tick(dt) {
    time += dt;
    /* 附近还不知道几级的镇，问一声（一次一个） */
    askT += dt; if (askT > 1) { askT = 0; for (const r of ctx.regions()) if (r.town && !mine(r.town)) { const v = known.get(r.town); if (!v || time - (v.asked || 0) > 60) { if (v) v.asked = time; else known.set(r.town, { level: 1, done: [], key: null, pct: 0, asked: time }); fetch(r.town).then((q) => { if (q) q.asked = time; }); break; } } }
    for (let i = fish.length - 1; i >= 0; i--) { const f = fish[i]; f.t += dt; if (f.t > 0.75) { effects.push({ anim: 'splash', x: f.x + f.d * 15, y: f.y, t: 0 }); fish.splice(i, 1); } }
    for (let i = shots.length - 1; i >= 0; i--) { const s = shots[i], was = s.t; s.t += dt; if (was < 0 && s.t >= 0 && s.loud) game.sfx.play('pop'); if (s.t > 1) shots.splice(i, 1); }
    /* 大钟楼整点报时：在自己镇上听得见，离得近是钟声，远是闷闷的一下 */
    const h = Math.floor((game.now() / 3600000 + 8) % 24), c = ctx.cur();
    if (hourWas !== null && h !== hourWas && c && isHomes(c.kind) && ((projectOf(c) || {}).done || []).includes('clock2')) {
      const r = ctx.regions().find((q) => q.key === 'town:' + c.town), s = r && r.map.projectSites.clock_tower;       /* 街上离钟远，听见的是闷闷的那一下；镇中心没拼进来也一样 */
      game.sfx.play(s && Math.hypot(player.x - r.dx - s.x, player.y - r.dy - s.y) < 260 ? 'bell' : 'farbell');
    }
    hourWas = h;
    fxT += dt; if (fxT > 0.28) { fxT = 0; if (outside()) festive(); }
  }
  const inView = (x, y, m = 0) => { const v = gfx.view; return x > v.x - m && y > v.y - m && x < v.x + v.w + m && y < v.y + v.h + m; };
  const shine = (x, y) => { if (inView(x, y) && effects.length < 90 && art.anim('sparkle')) effects.push({ anim: 'sparkle', x: Math.round(x), y: Math.round(y), t: 0 }); };
  function festive() {
    const c = ctx.cur(), e = event(c.town); if (!e) return;
    if (e === 'ore') { for (const r of ctx.regions()) if (r.kind === 'wild') { const l = r.map.nodes.filter((n) => (n.kind === 'rock' || n.kind === 'copper' || n.kind === 'iron') && n.ready !== false && inView(n.x + r.dx, n.y + r.dy)); if (l.length) { const n = l[(Math.random() * l.length) | 0]; shine(n.x + r.dx + (Math.random() * 12 - 6), n.y + r.dy - 6 - Math.random() * 8); } } }
    else if (e === 'harvest') { for (const r of ctx.regions()) if (isHomes(r.kind)) for (const p of r.map.plots) if (Math.random() < 0.2) shine(r.dx + (p.farm.x + Math.random() * 8) * TILE, r.dy + (p.farm.y + Math.random() * 6) * TILE); }
    else if (e === 'tide' && fish.length < 5) {
      const v = gfx.view; for (let i = 0; i < 6; i++) { const x = v.x + Math.random() * v.w, y = v.y + Math.random() * v.h, d = Math.random() < 0.5 ? -1 : 1, w = (a) => c.isWater(Math.floor((x + a) / TILE), Math.floor(y / TILE)); if (w(0) && w(d * 15)) { fish.push({ x, y, d, t: 0, f: FISH[(Math.random() * FISH.length) | 0] }); effects.push({ anim: 'splash', x: Math.round(x), y: Math.round(y), t: 0 }); break; } }
    }
  }

  function draw(dyn) {
    if (used) { used = false; g.clearRect(0, 0, cv.width, cv.height); }
    if (!outside()) return;
    const night = nightOf(((game.now() / 3600000 + 8) % 24 + 24) % 24), v = gfx.view, here = ctx.cur();
    for (const r of ctx.regions()) {
      if (r.kind !== 'town') continue;
      const p = projectOf(r), done = (p && p.done) || NONE, sites = r.map.projectSites, lv = p || mine(r.town) ? level(r.town) : 0;
      if (ok && lv) plates(dyn, r, lv);
      for (const { key, site } of ok ? MORE_PROJECTS : NONE) {
        if (!done.includes(key)) continue;
        const x = sites[site].x + r.dx + (OFF[key] || HERE)[0], y = sites[site].y + r.dy + (OFF[key] || HERE)[1]; if (!inView(x, y, 190)) continue;
        if (FLIP[key] ? Math.floor(time * FLIP[key]) % 2 : key === 'clock2' && night > 0.3) dyn.add(art.frame('v_' + key + '_f1'), x, y, zOf(y) + 0.0002);
        if (night <= 0.02) continue;
        for (const [ax, up, rad] of LAMPS[key] || NONE) glow(x + ax, y - up, rad, night * 0.75);
        if (key === 'lighthouse') { beam(x, y - 84, night); glow(x, y - 84, 20 + (Math.floor(time * 3) % 2), night); glow(x, y, 88, night * 0.6, WARM, 0.55); }
      }
      if (night > 0.02 && done.includes('lighthouse')) for (const q of lampsOf(r)) glow(q.x + r.dx, q.y + r.dy - 26, 26, night * 0.75);
    }
    for (const f of fish) { const k = f.t / 0.75; if (art.has(f.f)) dyn.add(art.frame(f.f), Math.round(f.x + f.d * 15 * k), Math.round(f.y - Math.sin(k * Math.PI) * 18), zOf(f.y) + 0.001, { flipX: f.d < 0 }); }
    const e = event(here.town);
    if (e === 'meteor') for (let i = 0; i < 3; i++) {
      const T = 2.6 + i * 1.1, n = Math.floor(time / T + i * 0.37), k = (time / T + i * 0.37 - n) * T / 0.8; if (k > 1) continue;
      sprite('v_star', v.w * (0.25 + h2(n, i) * 0.85) - k * 130, v.h * h2(n, i + 9) * 0.4 + k * 72, k > 0.75 ? 0.5 : 1);
    }
    if (e === 'firefly') {
      const S = 58; for (let cy = Math.floor(v.y / S); cy * S < v.y + v.h; cy++) for (let cx = Math.floor(v.x / S); cx * S < v.x + v.w; cx++) {
        const a = h2(cx, cy); if (a > 0.7) continue; const on = Math.sin(time * (1.1 + a) + a * 40); if (on < -0.35) continue;
        const x = (cx + 0.5) * S + Math.sin(time * 0.5 + a * 20) * 18, y = (cy + 0.5) * S + Math.cos(time * 0.37 + a * 33) * 13;
        glow(x, y, 8, 0.4 + 0.4 * Math.max(0, on), GREEN); sprite('v_fly_' + (on > 0.3 ? 1 : 0), x - v.x, y - v.y);
      }
    }
    for (const s of shots) {
      if (s.t < -0.4) continue;
      const x = s.x * v.w, y = s.y * v.h;
      if (s.t < 0) { if (open()) { g.fillStyle = '#FFF4DF'; const u = y + -s.t / 0.4 * 70; g.fillRect(Math.round(x), Math.round(u), 1, 5); g.globalAlpha = 0.5; g.fillRect(Math.round(x), Math.round(u) + 5, 1, 6); g.globalAlpha = 1; } }
      else { const k = Math.floor(s.t / 0.13); if (k < 5) sprite('v_fw_' + s.c + '_' + k, x, y); }
    }
  }
  /* 等级牌：公告牌上头一块，每个镇口的牌坊上一块 */
  const plateAt = new WeakMap(), lamps = new WeakMap();
  function plates(dyn, r, lv) {
    let l = plateAt.get(r.map);
    if (!l) { l = []; for (const p of r.map.props) { if (p.kind !== 'notice' && p.kind !== 'gate_wild') continue; const f = art.frame(p.frame); l.push({ x: p.x, y: p.y, up: p.kind === 'notice' ? f.ay + 2 : f.ay - 8 }); } plateAt.set(r.map, l); }
    for (const q of l) if (inView(q.x + r.dx, q.y + r.dy - q.up, 30)) dyn.add(art.frame('v_lv_' + lv), q.x + r.dx, q.y + r.dy - q.up, zOf(q.y + r.dy) + 0.0003);
  }
  function lampsOf(r) { let l = lamps.get(r.map); if (!l) { l = r.map.props.filter((p) => p.frame === 'lamp'); lamps.set(r.map, l); } return l; }

  /* ---------------- 修好了一项：放烟花 ---------------- */
  function cheer() {
    if (!ok) return; game.sfx.play('partywin');
    for (let i = 0; i < 18; i++) shots.push({ x: 0.1 + Math.random() * 0.8, y: 0.1 + Math.random() * 0.42, c: 'rybg'[i % 4], t: -0.5 - i * 0.27 - Math.random() * 0.12, loud: i % 2 === 0 });
  }
  game.on('events', (l) => { if (Array.isArray(l) && l.some((e) => e && e.type === 'project_done')) cheer(); });

  const safe = (fn, dflt) => (...a) => { if (broken) return dflt; try { return fn(...a); } catch (e) { broken = true; if (cv) cv.hidden = true; console.warn('[village] 出错，先收起来：' + (e && e.message)); return dflt; } };
  /** 换了活动坐标的原点：正跳着的鱼跟着挪 */
  const shift = (dx, dy) => { for (const f of fish) { f.x += dx; f.y += dy; } };
  return { shift, fetch, level, event, extras, redo, spots: (r) => (broken ? NONE : spots(r)), hint, use, tick: safe(tick), draw: safe(draw), cheer, view };
}
