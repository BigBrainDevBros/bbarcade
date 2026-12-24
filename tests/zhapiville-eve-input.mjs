#!/usr/bin/env node
/* 《扎啤小镇》平安夜那批里归“输入”这一路的三件事：左键就是砍（world/chop.js）、只能敲自己镇的钟（net/fun.js、world/party.js）、围栏角（world/maps.js）。
   用法：node tests/zhapiville-eve-input.mjs <游戏文件夹或者拼好的网站文件夹> <装了 jsdom 和 @napi-rs/canvas 的 node_modules>
   真的游戏开在 jsdom 里，拿假鼠标按、按住、松开；钟那一半是几个 createFun 接在内存里的一根线上。 */
import path from 'node:path';
import fs from 'node:fs';
import { pathToFileURL } from 'node:url';
import openPage from './zhapiville-page.mjs';

if (!process.argv[3]) { console.error('用法：node tests/zhapiville-eve-input.mjs <游戏文件夹> <node_modules>'); process.exit(2); }
let GAME = path.resolve(process.argv[2]); if (!fs.existsSync(path.join(GAME, 'src')) && fs.existsSync(path.join(GAME, 'zhapiville', 'src'))) GAME = path.join(GAME, 'zhapiville');
const src = (p) => import(pathToFileURL(path.join(GAME, 'src', p)).href), json = (n) => JSON.parse(fs.readFileSync(path.join(GAME, 'assets', n + '.json'), 'utf8'));
let pass = 0, fail = 0; const ok = (c, what) => { if (c) { pass++; console.log('  ✓ ' + what); } else { fail++; console.log('  ✗ ' + what); } }, section = (t) => console.log(t);
const rules = await src('rules/index.js'), { createFun } = await src('net/fun.js'), NOW = Date.UTC(2026, 11, 24, 3);

section('图');
{ const f = json('tools'), names = []; for (const k of ['axe', 'axeb', 'pick']) for (let i = 0; i < 16; i++) names.push('held_' + k + '_' + i);
  ok(names.every((n) => f.frames[n]) && ['chip_wood', 'chip_stone', 'chip_leaf', 'chip_snow'].every((n) => f.anims[n] && f.anims[n].frames.every((x) => f.frames[x])), '斧头、镐 16 个角度，木屑、石屑、落叶、落雪都在');
  ok(Object.values(f.frames).every((q) => q.x >= 0 && q.y >= 0 && q.x + q.w <= f.size[0] && q.y + q.h <= f.size[1]), '每一帧都在图里'); }

/* ============================== 左键 ============================== */
const save = rules.newState({ uid: 'me', name: '砍树的', town: 'T1', slot: 2, now: NOW - 9 * 864e5 }); Object.assign(save, { xp: 900, crafts: ['mine', 'hunt'], trial: null, coins: 500, story: { read: ['arrive'] } });
const page = await openPage({ GAME, modules: path.resolve(process.argv[3]), save, now: NOW, wire(game) { const b = game.backend; b.town.list = async () => [{ id: 'T1', n: 3 }, { id: 'T2', n: 2 }]; } });
const { game, w, go, key, up, doc, win, problems } = page, me = w.player, cv = doc.getElementById('game'), S = () => game.state;
const toasts = []; new win.MutationObserver((l) => { for (const m of l) for (const n of m.addedNodes) if (n.classList && n.classList.contains('tn-toast')) toasts.push(n.textContent); }).observe(doc.body, { childList: true, subtree: true });
w.gfx.toWorld = (x, y) => ({ x, y });                         /* 鼠标坐标直接当世界坐标 */
const ptr = (n, q, o = {}) => { const e = new win.Event(n, { bubbles: true }); Object.assign(e, { clientX: q.x, clientY: q.y, pointerId: 1, pointerType: 'mouse', button: 0, buttons: n === 'pointerup' ? 0 : 1, ...o }); cv.dispatchEvent(e); };
const move = (q) => ptr('pointermove', q, { buttons: 0 }), press = (q, o) => { move(q); ptr('pointerdown', q, o); }, release = (q, o) => ptr('pointerup', q, o);
const click = async (q, o) => { press(q, o); await go(60); release(q, o); };
const acts = []; { const act = game.act; game.act = async (a) => { const r = await act.call(game, a); acts.push({ ...a, ok: r.ok, ev: r.events }); return r; }; }
const heard = []; { const play = game.sfx.play; game.sfx.play = (n) => { heard.push(n); return play.call(game.sfx, n); }; }
w.goto('wild'); await go(800);
const R = () => w.outdoor.cur, used = new Set();
/** 找一棵没用过的、左边站得下人、附近没怪的，站过去 */
async function stand(kind, { side = -20, dir, room = 0 } = {}) {
  release({ x: 0, y: 0 }); up(); game.setTool('hand'); await go(900);
  const r = R(), free = (n) => { for (let d = 0; d <= room; d += 6) if (r.blocked(n.x + side - d - 6, n.y - 5, n.x + side - d + 6, n.y + 1)) return false; return true; };
  const find = () => r.map.nodes.find((n) => n.kind === kind && n.ready !== false && !used.has(n.id) && free(n) && r.map.mobs.every((m) => Math.hypot(m.x - n.x, m.y - n.y) > 100) && r.map.nodes.every((o) => o === n || Math.hypot(o.x - n.x, o.y - n.y) > 26));
  let n = find(); if (!n) { used.clear(); S().nodes = {}; await go(2600); n = find(); }        /* 用完了：让它们都长回来 */
  if (!n) throw new Error('没有能站的 ' + kind); used.add(n.id);
  me.x = n.x + side - room; me.y = n.y; me.dir = dir || (side < 0 ? 'right' : 'left'); me.lock = 0; S().stamina = 100; S().staminaDay = rules.dayIndex(game.now()); move({ x: -500, y: -500 }); await go(100); acts.length = heard.length = toasts.length = 0; return n;
}
const mid = (n) => ({ x: n.x, y: n.y - 8 }), gathers = () => acts.filter((a) => a.type === 'gather'), wood = () => S().inv.wood || 0;

section('按住左键砍树');
{ const n = await stand('tree'), q = mid(n), before = wood(), x0 = me.x, st0 = rules.staminaNow(S(), game.now()), xp0 = S().xp; let hid = false;
  move(q); await go(100); const h = w.hint(); ok(h && h.can && h.mouse && h.text === '砍柴', '提示条说砍柴，是左键的');
  const E = doc.querySelector('.tn-hint .tn-key'), M = doc.querySelector('.tn-hint .tn-hint-m'); await go(200); ok(E.style.display === 'none' && M.style.display !== 'none' && !!M.querySelector('.tn-ico'), '提示条画的是小鼠标，不是 E');
  press(q); await go(30); ok(me.anim === 'use', '按下去立刻就抡，不等松手'); await go(300, 16, () => { if (n.prop.hidden) hid = true; });
  ok(!gathers().length && heard.includes('chop') && hid, '第一下：有声音、树抖着，还没倒');
  await go(1500); ok(gathers().length === 1 && gathers()[0].ok && gathers()[0].node === n.id && wood() > before, '一直按着：砍完了，只算采了一次（木头 +' + (wood() - before) + '）');
  ok(heard.filter((x) => x === 'chop').length === 2 && heard.filter((x) => x === 'fell').length === 1, '一共三下，最后一下是倒的声音'); ok(!n.prop.hidden && n.ready === false, '树变成树桩，摆回场景里了');
  const def = rules.CONTENT.NODES.tree; ok(st0 - rules.staminaNow(S(), game.now()) <= def.stamina && S().xp - xp0 <= 5, '花的和从前按一下一样'); const k = heard.length;
  await go(1500); ok(gathers().length === 1 && heard.length === k && me.x === x0, '砍完还按着：停住，不走开也不乱挥'); release(q); await go(400); ok(me.x === x0 && gathers().length === 1, '松手也不再算点一下'); }

section('一下一下点');
{ const n = await stand('tree'), q = mid(n);
  await click(q); await go(700); ok(!gathers().length && heard.filter((x) => x === 'chop').length === 1, '点一下砍一下'); await click(q); await go(700); ok(!gathers().length, '两下还没倒'); await click(q); await go(700); ok(gathers().length === 1 && gathers()[0].ok, '第三下砍倒'); }
{ const n = await stand('tree'), q = mid(n); press(q); release(q); await go(700); ok(heard.filter((x) => x === 'chop').length === 1 && !gathers().length, '按下松开挤在同一帧里也算一下'); for (let i = 0; i < 2; i++) { press(q); release(q); await go(700); } ok(gathers().length === 1, '三下照样砍倒'); }
{ const n = await stand('tree'), side = { x: me.x + 4, y: me.y - 30 }; await click(side); await go(600); ok(heard.includes('chop'), '面对着树、鼠标没点着它：也是砍它'); }
{ const n = await stand('tree'), q = mid(n); await click(q); await go(500); key('KeyA'); await go(500); up(); ok(me.x < n.x - 24 && !gathers().length, '砍一半走得开'); me.x = n.x - 20; me.y = n.y; await go(100); press(q); await go(1200); release(q); ok(heard.filter((x) => x === 'chop').length === 2 && gathers().length === 1, '回来接着砍，砍过的算数'); }

section('E、手指、走过去');
{ const n = await stand('tree'); key('KeyE'); await go(60); up(); await go(1500); ok(gathers().length === 1 && gathers()[0].node === n.id, '按一下 E：自己砍完'); }
{ const n = await stand('tree'), q = mid(n), t = { pointerType: 'touch' }; ptr('pointerdown', q, t); await go(60); release(q, t); await go(1500); ok(gathers().length === 1 && gathers()[0].node === n.id, '手指点一下：和从前一样一次采到'); }
{ const n = await stand('tree', { room: 48 }), q = mid(n), x0 = me.x; await click(q); await go(3500); ok(me.x > x0 + 10 && gathers().length === 1, '点远处的树：走过去，到了砍完'); }
{ const n = await stand('tree', { room: 48 }), q = mid(n); press(q); await go(3500); release(q); ok(gathers().length === 1, '按住远处的树：也是走过去砍完'); }

section('石头和矿');
for (const [kind, need] of [['rock', 2], ['copper', 3], ['iron', 3]]) { const n = await stand(kind), q = { x: n.x, y: n.y - 5 }; press(q); await go(2000); release(q); ok(gathers().length === 1 && gathers()[0].ok && heard.filter((x) => x === 'mine').length === need, kind + '：按住敲 ' + need + ' 下，只采一次'); }
{ const n = await stand('grass'), q = { x: n.x, y: n.y - 5 }; await click(q); await go(500); ok(gathers().length === 1 && !heard.includes('chop'), '草一下就割到'); }
{ const n = await stand('iron'), q = { x: n.x, y: n.y - 5 }, c = S().crafts; S().crafts = []; press(q); await go(900); release(q); ok(gathers().length === 1 && !gathers()[0].ok && !heard.includes('mine'), '挖不动的矿：第一下就说为什么，不白敲三下'); S().crafts = c; }

section('挥剑');
const swings = () => heard.filter((x) => x === 'swing').length;
{ await stand('tree'); const r = R(); /* 找一块空地 */ let spot = null; for (let y = 6; y < r.map.h - 6 && !spot; y++) for (let x = 6; x < r.map.w - 6 && !spot; x++) { const X = x * 16 + 8, Y = y * 16 + 8; if (!r.blocked(X - 40, Y - 40, X + 64, Y + 40) && r.map.nodes.every((n) => Math.hypot(n.x - X, n.y - Y) > 58) && r.map.mobs.every((m) => Math.hypot(m.x - X, m.y - Y) > 125)) spot = { x: X, y: Y }; }
  ok(!!spot, '找到一块空地'); me.x = spot.x; me.y = spot.y; me.dir = 'down'; await go(200); heard.length = 0; const at = (dx, dy) => ({ x: me.x + dx, y: me.y - 9 + dy });
  for (const [d, dx, dy] of [['left', -30, 4], ['right', 30, -4], ['up', 3, -34], ['down', 2, 34]]) { const k = swings(); await click(at(dx, dy)); ok(me.dir === d && swings() === k + 1, '点' + { left: '左', right: '右', up: '上', down: '下' }[d] + '边近处：朝那边挥一下'); await go(500); }
  ok(me.x === spot.x && me.y === spot.y, '挥剑不走开'); const k = swings(), q = at(-30, 0); press(q); await go(1600); ok(swings() >= k + 4, '按住：一下接一下挥'); ptr('pointermove', at(30, 0)); await go(700); ok(me.dir === 'right', '按着的时候跟着鼠标转'); release(at(30, 0)); await go(300); const j = swings(); await go(800); ok(swings() === j, '松手就停');
  const x0 = me.x, far = at(56, 9); await click(far); await go(900); ok(me.x > x0 + 20 && swings() === j, '点远一点的空地：照旧走过去，不挥'); }

{ const r = R(), m = r.map.mobs.find((m) => m.kind === 'slime' && !r.blocked(m.x - 26, m.y - 6, m.x - 14, m.y + 1)); me.x = m.x - 20; me.y = m.y; me.dir = 'right'; me.lock = 0; move({ x: m.x, y: m.y - 5 }); await go(100); acts.length = heard.length = 0;
  let saw = null; press({ x: m.x, y: m.y - 5 }); await go(6000, 16, () => { const t = w.target; if (t && t.type === 'mob') { saw = saw || w.hint(); ptr('pointermove', { x: t.wx, y: t.wy }); } return acts.some((a) => a.type === 'hunt'); }); release({ x: me.x, y: me.y });
  ok(acts.some((a) => a.type === 'hunt' && a.ok) && heard.includes('pop'), '按住左键对着史莱姆：一直挥到打倒'); ok(!saw || saw.mouse, '怪的提示也是左键'); await go(600); }
{ const near = (q) => Math.hypot(q.x - me.x, q.y - me.y), clear = (q) => [30, 45, 60, 75].every((d) => !R().blocked(q.x - d - 6, q.y - 6, q.x - d + 6, q.y + 1));      /* 够不着的怪：按住了走过去，走到了接着挥，不能只挥一下就站着挨打。怪会自己乱走，找现在站的地方 */
  const slime = () => w.combat.list().find((q) => q.kind === 'slime' && clear(q)); let m = slime(); for (let i = 0; i < 20 && !m; i++) { await go(400); m = slime(); }
  ok(!!m, '远处还有一只史莱姆'); if (m) { me.x = m.x - 66; me.y = m.y; me.dir = 'right'; me.lock = 0; await go(32); acts.length = 0; const k = swings(), at = () => ({ x: m.x, y: m.y - 5 });
    press(at()); await go(9000, 16, () => { ptr('pointermove', at()); return acts.some((a) => a.type === 'hunt'); }); release({ x: me.x, y: me.y });
    ok(acts.some((a) => a.type === 'hunt' && a.ok) && swings() > k + 2, '按住远处的史莱姆：走过去，一直挥到打倒（离它 ' + Math.round(near(m)) + '）'); await go(600); } }

section('不打架');
{ const n = await stand('tree'), q = mid(n); game.ui.open('help'); await go(300); press(q); await go(900); release(q); ok(!gathers().length && !heard.includes('chop'), '开着面板：点不穿'); game.ui.close(); await go(500); ok(!gathers().length, '关了面板也不补一下'); }
{ const n = await stand('tree'), q = mid(n); press(q, { button: 2 }); await go(600); release(q, { button: 2 }); ok(!heard.includes('chop'), '右键不砍'); }
{ await stand('tree'); w.goto('town:T1'); await go(800); const p = w.outdoor.mapOf('town:T1').plots[2], q = { x: p.farm.x * 16 + 40, y: p.farm.y * 16 + 40 }; S().plot.cells = {}; for (let y = 0; y < 6; y++) for (let x = 0; x < 8; x++) S().plot.cells[x + ',' + y] = { tilled: true, wetUntil: 0, crop: null }; S().inv.seed_turnip = 20; game.setTool('seed_turnip'); me.x = q.x; me.y = q.y + 3; await go(300); acts.length = 0; heard.length = 0;
  press(q); await go(2500); release(q); ok(acts.filter((a) => a.type === 'plant' && a.ok).length > 6 && !swings(), '镇里按住左键：照旧连着种'); const k = acts.length; game.setTool('hand'); me.lock = 0; await click({ x: me.x + 24, y: me.y + 80 }); await go(700); ok(!swings() && acts.length === k, '镇里点地上：走过去，不挥剑'); }

/* ============================== 钟 ============================== */
section('别的镇的钟');
{ w.goto('town:T2'); await go(1500); const b = R().map.spots.find((s) => s.kind === 'bell'); me.x = b.x; me.y = b.y + 14; me.dir = 'up'; move({ x: b.x, y: b.y - 4 }); await go(400); const h = w.hint();
  ok(R().town === 'T2' && h && h.can === false && !h.mouse && /回自己镇敲$/.test(h.text) && !/小城|城/.test(h.text), '提示只说一句，不亮 E：' + (h && h.text));
  const said = []; const off = game.on && game.on('ring', () => said.push(1)); toasts.length = 0; key('KeyE'); await go(300); up(); await click({ x: b.x, y: b.y - 4 }); await go(500); const r1 = w.party.ring('star'), r2 = w.party.ring('slime'); await go(400);
  ok(r1 === false && r2 === false && !said.length && !w.party.playing(), '按 E、点它、直接叫：都敲不响'); ok(toasts.length > 0 && toasts.every((t) => /回自己镇敲/.test(t)), '说一声：' + toasts[0]); if (typeof off === 'function') off();
  w.goto('town:T1'); await go(1500); const c = R().map.spots.find((s) => s.kind === 'bell'); me.x = c.x; me.y = c.y + 14; me.dir = 'up'; move({ x: c.x, y: c.y - 4 }); await go(400); const g = w.hint(); ok(g && g.can && g.text === '敲钟玩一局', '自己镇的钟照样能敲'); { const r = w.party.ring('star'), v = w.party.fun.view(); ok(r === true && v.phase === 'lead', '敲响了'); }; }
{ let now = NOW; const line = new Set(), sent = [], U = (n) => '00000000-0000-4000-8000-00000000000' + n, home = { [U(1)]: 'T1', [U(2)]: 'T1', [U(3)]: 'T2' }, wait = async (ms) => { for (let e = now + ms; now < e;) { now += 50; for (const p of all) p.tick(); await page.flush(1); } }, all = [];
  const man = (n, town = home[U(n)]) => { const uid = U(n), f = createFun({ clock: () => now, getState: () => ({ uid, name: 'p' + n, town }), P: { skew: () => 0, people: async (ids) => ids.map((u) => ({ uid: u, name: 'x', town: home[u] })), fun: (t, on, live) => { const o = { t, on }; line.add(o); live(true); return { send: (m) => { sent.push({ t, ...m }); for (const x of [...line]) if (x !== o && x.t === t) x.on(JSON.parse(JSON.stringify(m))); }, close: async () => { line.delete(o); } }; } } }); all.push(f); f.join('T1'); return f; };
  const a = man(1), b = man(2), v = man(3); await wait(500); ok(v.ring('star') === false, '来串门的 ring()：不响'); await wait(1000); ok(!sent.some((m) => m.k === 'ring') && a.view().phase === 'none', '一张敲钟的纸条都没发出去');
  const old = man(3, 'T1'); await wait(300); ok(old.ring('star') === true, '（没刷新的老网页：自己那边还以为敲响了）'); await wait(1500); ok(sent.some((m) => m.k === 'ring' && m.by === U(3)) && a.view().phase === 'none' && b.view().phase === 'none', '收到别的镇的人敲的：查出来不住这儿，不理'); old.stop();
  ok(a.ring('slime') === true, '住这儿的敲'); await wait(800); ok(b.view().phase === 'lead' && b.view().id === a.view().id && v.view().id === a.view().id, '同镇的、来串门的都一起玩'); const k = sent.filter((m) => m.k === 'ring' && m.u === U(3)).length; await wait(6000); ok(sent.filter((m) => m.k === 'ring' && m.u === U(3)).length === k, '来串门的不替人把敲钟再说一遍'); for (const p of all) p.stop(); }

/* ============================== 围栏 ============================== */
section('围栏角');
{ const maps = await src('world/maps.js'), props = json('props').frames, make = maps.buildTown ? () => maps.buildTown() : () => w.outdoor.mapOf('town:T1'), m = make();
  const full = props.fence_h, L = props.fence_h_l, r = props.fence_h_r; ok(L && r && L.w < full.w && r.w < full.w && L.h === full.h && r.h === full.h, '头尾用短一截的栏杆');
  /* 每一排横栏：最左、最右那两块画出来不超过角柱 */
  const rows = new Map(); for (const p of m.props) if (/^fence_h/.test(p.frame)) { const k = Math.round(p.y); if (!rows.has(k)) rows.set(k, []); rows.get(k).push(p); }
  let runs = 0, bad = 0; for (const l of rows.values()) { l.sort((a, b) => a.x - b.x); let i = 0; while (i < l.length) { let j = i; while (j + 1 < l.length && l[j + 1].x - l[j].x <= 17) j++; runs++; if (l[i].frame !== 'fence_h_l' || l[j].frame !== 'fence_h_r') bad++; for (let q = i + 1; q < j; q++) if (l[q].frame !== 'fence_h') bad++; i = j + 1; } }
  ok(runs > 10 && !bad, '镇里 ' + runs + ' 排横栏，每排都是收头、收尾、中间完整');
  const T1 = w.outdoor.load ? w.outdoor.load('town:T1') : R(), p = m.plots[0], ends = m.props.filter((q) => q.frame === 'fence_h_l'), q = ends[0], left = q.x - L.ax; ok(T1.blocked(q.x - 1 + (T1.dx || 0), q.y - 3 + (T1.dy || 0), q.x + 1 + (T1.dx || 0), q.y - 1 + (T1.dy || 0)) && !T1.blocked(left - 7 + (T1.dx || 0), q.y - 3 + (T1.dy || 0), left - 3 + (T1.dx || 0), q.y - 1 + (T1.dy || 0)), '看得见的地方挡人，柱子外面不挡'); void p; }

ok(!problems.length, '页面没报错' + (problems.length ? '：' + problems.slice(0, 2).join(' | ') : ''));
console.log(pass + ' 项通过，' + fail + ' 项没过'); process.exit(fail ? 1 : 0);
