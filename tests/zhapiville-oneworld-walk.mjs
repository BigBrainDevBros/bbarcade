#!/usr/bin/env node
/* 《扎啤小镇》一张大地图：真的走一遍（world/index.js、world/outdoor.js）。
   用法：node tests/zhapiville-oneworld-walk.mjs <游戏文件夹或者拼好的网站文件夹> <装了 jsdom 和 @napi-rs/canvas 的 node_modules>
   把真的游戏开在 jsdom 里，从自己家走到别的镇、野外、深林、雪山、广场、别人镇的野外，再回来。
   查的事：走过边界不黑屏、一个像素不跳；报给别人的位置和频道对；只搭身边那几块；隔着边界看得见人；要装备的门没装备过不去；
   在别人镇上能做什么、不能做什么；进屋出屋、被打晕、坐电车落在哪儿。后台是假的，画面不画（好不好看要开真浏览器）。 */
import path from 'node:path';
import fs from 'node:fs';
import { pathToFileURL } from 'node:url';
import openPage from './zhapiville-page.mjs';

if (!process.argv[3]) { console.error('用法：node tests/zhapiville-oneworld-walk.mjs <游戏文件夹> <node_modules>'); process.exit(2); }
let GAME = path.resolve(process.argv[2]); if (!fs.existsSync(path.join(GAME, 'src')) && fs.existsSync(path.join(GAME, 'zhapiville', 'src'))) GAME = path.join(GAME, 'zhapiville');
const src = (p) => import(pathToFileURL(path.join(GAME, 'src', p)).href), log = console.log;
let pass = 0, fail = 0; const ok = (c, what) => { if (c) { pass++; log('  ✓ ' + what); } else { fail++; log('  ✗ ' + what); } }, section = (t) => log(t);
const rules = await src('rules/index.js'), atlas = await src('world/atlas.js'), NOW = Date.UTC(2026, 11, 24, 3), C = rules.CONTENT;

/* ---- 假后台：四个镇，2 号镇有两户人；在场只记账 ---- */
const save = rules.newState({ uid: 'me', name: '走路的', town: 'T1', slot: 2, now: NOW - 9 * 864e5 }); Object.assign(save, { xp: 900, crafts: ['wood'], trial: null, coins: 5000, story: { read: ['arrive'] } }); Object.assign(save.inv, { wood: 40, sword_iron: 1, shoe_gold: 1 });
const sent = [], rooms = []; let watching = [], peersIn = () => {}, stood = null;
const nb = (town, slot, name) => ({ uid: town + slot, name, slot, town, look: {}, score: 10, plot: rules.newState({ uid: town + slot, name, town, slot, now: NOW - 864e5 }).plot });
const PEOPLE = { T1: [nb('T1', 0, '阿禾')], T2: [nb('T2', 1, '木木'), nb('T2', 4, '小满')] };
const page = await openPage({ GAME, modules: path.resolve(process.argv[3]), save, now: NOW, wire(game) {
  const b = game.backend, P = b.presence, own = b.town.members;
  b.town.list = async () => [7777, 1, 2, 4].map((n) => ({ id: 'T' + n, pop: 3 }));
  b.town.members = async (t) => (t && t !== 'T1' ? PEOPLE[t] || [] : [...(await own.call(b.town)), ...PEOPLE.T1]);
  b.home.get = async (uid) => ({ uid, name: uid, items: [] });
  Object.assign(P, { onPeers: (fn) => { peersIn = fn; return () => {}; }, update: (x) => { stood = x; sent.push({ room: rooms.at(-1), ...x }); }, join: (k) => { rooms.push(k); watching = []; }, move: (k) => { rooms.push(k); }, leave: () => {}, watch: (l) => { watching = l.slice(); } });
} });
const { game, w, go, key, up, doc, problems } = page, me = w.player, KIT = (id, n) => { game.state.inv[id] = n; game.emit('state', game.state); };
const abs = (x = me.x, y = me.y, k = w.place) => { const p = atlas.place(k); return [p.x * 16 + x, p.y * 16 + y]; };
const fade = doc.getElementById('fade'), toasts = []; { const t = game.ui.toast.bind(game.ui); game.ui.toast = (m, ...a) => { toasts.push(m); return t(m, ...a); }; }
let blacks = 0; const seen = { jump: 0, cam: 0, regions: 0, places: [], load: 0 };
/** 走到 key 这个地方的 (x, y)，隔着好几个地方就一个口子一个口子地走 */
async function walk(k, x, y) {
  const way = atlas.route(w.place, k, w.outdoor.count) || [w.place];
  for (let i = 1; i < way.length; i++) { const d = atlas.doors(w.place, w.outdoor.count).find((q) => q.to === way[i]), b = atlas.doorPoint(way[i], atlas.doors(way[i], w.outdoor.count).find((q) => q.to === w.place), 24); void d; if (!(await leg(way[i], b.x, b.y))) return false; }
  return leg(k, x, y);
}
/** 每一帧都量着，人和镜头跳没跳、开着几块 */
async function leg(k, x, y, ms = 60000) {
  const o = () => atlas.offset(k, w.place); let last = null, cam = null, tries = 0;
  const aim = () => { const d = o(); w.walkTo(x + d.x, y + d.y); }; aim(); key('ShiftLeft');
  await go(ms, 16, () => {
    if (game.ui.isOpen()) game.ui.close();
    const a = abs(), v = w.gfx.view, c = abs(v.x + v.w / 2, v.y + v.h / 2), d = o();
    if (last) { seen.jump = Math.max(seen.jump, Math.hypot(a[0] - last[0], a[1] - last[1])); seen.cam = Math.max(seen.cam, Math.hypot(c[0] - cam[0], c[1] - cam[1])); }
    last = a; cam = c; if (fade.classList.contains('on')) blacks++;
    seen.regions = Math.max(seen.regions, w.outdoor.loaded.size); if (seen.places.at(-1) !== w.place) seen.places.push(w.place);
    if (Math.hypot(me.x - x - d.x, me.y - y - d.y) < 12) return true;
    if (!me.moving && ++tries % 30 === 0) aim();   /* 一次找不了那么远的路：接着走 */
    return tries > 400;
  }); up(); await go(80); const d = o(); return Math.hypot(me.x - x - d.x, me.y - y - d.y) < 14;
}
const tap = () => { const c = [...doc.querySelectorAll('canvas')].at(0); for (const n of ['pointerdown', 'pointerup']) { const e = new page.win.Event(n, { bubbles: true }); Object.assign(e, { clientX: 50, clientY: 50, pointerId: 1, pointerType: 'mouse', button: 0 }); (w.gfx.canvas || c).dispatchEvent(e); } };
/** 假装拿鼠标点那一棵：走过去、采。答 { at 动手的时候在哪个地方, far 离多远, a 那个动作, res 结果 } */
async function tapNode(node, o) {
  let did = null; const act = game.act; game.act = async (a) => { const r = a.type === 'gather' && !did ? (did = { at: w.place, far: Math.round(Math.hypot(me.x - node.x, me.y - node.y)), a }) : null, res = await act.call(game, a); if (r) r.res = { ok: res.ok }; return res; };
  const real = w.gfx.toWorld; w.gfx.toWorld = () => ({ x: node.x + o.x, y: node.y + o.y - 6 }); tap(); await go(40); w.gfx.toWorld = real;
  await go(20000, 16, () => did && did.res); game.act = act; await go(600); return did;
}
/* 坐车、进门要黑一下屏：钟得往前走，不能干等 */
const ride = async (o) => { const p = w.travel(o); await go(2200); return p; };
const gate = (t, slot) => w.outdoor.mapOf('town:' + t).plots[slot].gate;

section('一打开');
{ const g = gate('T1', 2); ok(w.place === 'town:T1' && w.scene === 'town' && Math.hypot(me.x - g.x, me.y - g.y - 12) < 1, '站在自己家地门口'); ok(rooms.at(-1) === 'town:T1' && w.outdoor.count === 4, '进的是自己镇的频道，知道路修到四号镇：中间空一个号没关系，名单里混进来的 T7777 不算'); }

section('从自己镇走到 2 号镇（穿过大路和广场）');
{
  const g = gate('T2', 1), r = await walk('town:T2', g.x, g.y + 14); ok(r && w.place === 'town:T2', '走到了：' + seen.places.join(' → '));
  ok(blacks === 0, '一次黑屏都没有'); const top = C.MOVE.walk * C.SHOES.shoe_gold.run * 0.016;
  ok(seen.jump <= top * 1.6 && seen.cam <= top * 1.6 + 1, `过边界一个像素没跳：一帧最多走 ${seen.jump.toFixed(1)}，镜头最多挪 ${seen.cam.toFixed(1)}（跑得最快一帧 ${top.toFixed(1)}）`);
  ok(seen.regions <= 9, `一路上最多同时开着 ${seen.regions} 个地方（整张图有 ${1 + 4 * 4 + 6} 个）`);
  ok(rooms.join() === ['town:T1', 'road:1', 'plaza', 'road:2', 'town:T2'].join(), '频道一个一个换过去：' + rooms.join(' → '));
  const bad = sent.filter((s) => { if (!s.room) return false; const p = atlas.place(s.room); return s.x < -7 || s.y < -7 || s.x > p.w * 16 + 7 || s.y > p.h * 16 + 7; }); ok(sent.length > 30 && !bad.length, `报出去的 ${sent.length} 次位置都在那个地方里头${bad.length ? JSON.stringify(bad[0]) : ''}`);
  ok(w.view.town === 'T2' && w.view.visiting && w.members.map((m) => m.name).join() === '木木,小满', '认得这是 2 号镇、里头住着谁');
  me.x = g.x; me.y = g.y; await go(200); const plot = w.outdoor.mapOf('town:T2').plots[1], c = w.scenes.town; ok(c === w.outdoor.cur && c.town === 'T2', '脚下就是 2 号镇的地图');
  KIT('hoe', 1); game.tool = 'hand'; me.x = plot.farm.x * 16 + 24; me.y = plot.farm.y * 16 + 40; await go(200); ok(!w.target || w.target.type !== 'cell', '别人的地不是我的地');
}
section('进别人家、出来');
{
  const plot = w.outdoor.mapOf('town:T2').plots[1]; await ride({ to: 'home', uid: 'T21' });
  ok(w.scene === 'home' && w.place === 'home:T21' && rooms.at(-1) === 'home:T21', '进屋是单独一间'); ok(watching.length === 0, '屋里不听外头');
  const ex = w.scenes.home.map.exits[0]; w.walkTo((ex.x0 + ex.x1) / 2, ex.y0 + 4); await go(6000, 16, () => w.scene !== 'home'); await go(500);
  ok(w.place === 'town:T2' && Math.hypot(me.x - plot.door.x, me.y - plot.door.y - 6) < 8, '出来还在 2 号镇那家的门口');
}
section('别人镇的野外');
{
  const m = w.outdoor.mapOf('wild:T2'); ok(await walk('wild:T2', m.spawn.x, m.spawn.y) && blacks === 0, '走着就进去了，不拦');
  const node = m.nodes.filter((n) => rules.nodeView(game.state, n.id, game.now()).ready).sort((a, b) => Math.hypot(a.x - me.x, a.y - me.y) - Math.hypot(b.x - me.x, b.y - me.y))[0], r = await tapNode(node, { x: 0, y: 0 });
  ok(r && r.res.ok && !rules.nodeView(game.state, node.id, game.now()).ready, '普通野外的东西能采：' + JSON.stringify(r && [r.a.node, r.res.ok]));
  KIT('kit2', 1); const m2 = w.outdoor.mapOf('wild2:T2'), n2 = m2.nodes[0]; ok(await walk('wild2:T2', n2.x, n2.y + 10), '有砍刀背包：深林也走得进去'); me.x = n2.x; me.y = n2.y + 10; me.dir = 'up'; await go(300);
  const h2 = w.hint(); ok(h2 && !h2.can && /别的镇/.test(h2.text), '深林里的东西只给看：' + (h2 && h2.text)); const was = JSON.stringify(game.state.inv); key('KeyE'); await go(200); up(); await go(600); ok(JSON.stringify(game.state.inv) === was, '按了也不会少东西、多东西');
}
section('要装备的门');
{
  const from = 'wild2:T2', d = atlas.doors(from, 4).find((x) => x.to === 'wild3:T2'), q = atlas.doorPoint(from, d); ok(!(game.state.inv.kit3 > 0) && w.place === from, '没有雪山装备'); toasts.length = 0;
  const o = atlas.offset('wild3:T2', from); w.walkTo(o.x + 24 * 16, o.y + 30 * 16); key('ShiftLeft'); await go(12000, 16, () => toasts.length > 0); up(); await go(1500);
  ok(w.place === from && Math.hypot(me.x - q.x, me.y - q.y) < 40, '点雪山里头：走到牌坊底下就停'); ok(toasts.filter((t) => /才进得去/.test(t)).length === 1, '说一声要什么，只说一遍：' + toasts.join('|'));
  key({ n: 'KeyW', s: 'KeyS', e: 'KeyD', w: 'KeyA' }[d.side]); await go(1500); up(); ok(w.place === from, '顶着门走也过不去');
  KIT('kit3', 1); const m3 = w.outdoor.mapOf('wild3:T2'); ok(await walk('wild3:T2', m3.spawn.x, m3.spawn.y - 20), '有了装备：走上雪山'); KIT('kit3', 0); KIT('kit2', 0);
  const back = w.outdoor.mapOf('wild:T2').spawn; ok(await walk('wild:T2', back.x, back.y), '装备没了也出得来，不会关在里头');
}
section('被打晕');
{
  /* 站在怪窝里不走，直到被打晕 */
  const want = w.outdoor.mapOf('wild:T2').exits.find((e) => e.to === 'town').spawn, nests = w.outdoor.mapOf('wild:T2').mobs; let out = false;
  for (const nest of nests.slice(0, 6)) { if (out) break; let t = 0; await go(30000, 33, () => { if (w.place === 'town:T2') return out = true; if (w.place === 'wild:T2' && ++t % 8 === 0) { me.x = nest.x + 4; me.y = nest.y + 4; } return false; }); } await go(900);
  ok(out && Math.hypot(me.x - want.x, me.y - want.y) < 30, '在 2 号镇的野外被打晕：醒在 2 号镇门口');
}
section('隔着边界看得见人');
{
  const E = (atlas.place('town:T1').w * 16) - 20, y = 16.7 * 16; await ride({ to: 'back' }); ok(w.place === 'town:T1' && !w.view.visiting, '坐电车回自己镇');
  await walk('town:T1', E, y); await go(1200); ok(watching.includes('wild:T1') && watching.length <= 4 && !watching.includes('town:T1'), '站在镇东头：也听着野外 ' + watching.join());
  const p = (uid, at, x, yy) => [uid, { name: uid, look: {}, x, y: yy, dir: 'down', at }], feed = () => peersIn(new Map([p('a', 'wild:T1', 60, 268), p('b', 'town:T1', 900, 268), p('c', 'town:T4', 100, 100)])); feed(); await go(200);
  const at = (u) => { const q = w.peers.get(u); return q && abs(q.actor.x, q.actor.y).map(Math.round).join(); }, a0 = at('a'), b0 = at('b');
  ok(a0 === abs(60, 268, 'wild:T1').join() && b0 === abs(900, 268, 'town:T1').join() && !w.peers.has('c'), '野外的人、镇里的人都画在各自的位置；远处那个镇的不画');
  await walk('wild:T1', 40, y); ok(w.place === 'wild:T1' && at('a') === a0 && at('b') === b0, '走过边界：两个人在屏幕上一动没动'); feed(); await go(300); ok(at('a') === a0 && at('b') === b0, '再收到一次位置：还在原地'); peersIn(new Map()); await go(50); ok(w.peers.size === 0, '人走了就没了');
}
section('点了隔壁的东西，走过去再做');
{
  const g = await walk('town:T1', 1000, 268), o = atlas.offset('wild:T1', 'town:T1'), node = w.outdoor.mapOf('wild:T1').nodes.filter((n) => rules.nodeView(game.state, n.id, game.now()).ready && n.x < 420).sort((a, b) => a.x - b.x)[0];
  const did = await tapNode(node, o);
  ok(g && did && did.at === 'wild:T1' && did.far < 40, '从镇里点野外的东西：走过边界、到了跟前才动手 ' + JSON.stringify([g, did]));
}
section('电车还是快路');
{
  await ride({ to: 'plaza' }); ok(w.place === 'plaza' && !w.view.visiting, '到广场'); await ride({ to: 'town', town: 'T3' }); const t = w.outdoor.mapOf('town:T3').spots.find((s) => s.kind === 'tram'); ok(w.place === 'town:T3' && Math.hypot(me.x - t.x, me.y - t.y) < 40, '到 3 号镇的电车站');
  await ride({ to: 'home' }); ok(w.place === 'home:' + game.state.uid, '回家'); const ex = w.scenes.home.map.exits[0]; w.walkTo((ex.x0 + ex.x1) / 2, ex.y0 + 4); await go(6000, 16, () => w.scene !== 'home'); await go(600); const pl = w.outdoor.mapOf('town:T1').plots[game.state.slot]; ok(w.place === 'town:T1' && Math.hypot(me.x - pl.door.x, me.y - pl.door.y - 6) < 8, '出门就在自己镇的自家门口');
}
section('走到路的尽头');
{ await ride({ to: 'town', town: 'T4' }); const n = blacks; await walk('town:T4', gate('T4', 0).x, gate('T4', 0).y + 14); key('KeyS'); key('ShiftLeft'); await go(20000, 33); up(); const p = atlas.place(w.place); ok(['town:T4', 'road:6'].includes(w.place) && me.y <= p.h * 16 + 7 && blacks === n, '最后一个镇再往外：路没修通，停在 ' + w.place); }
ok(!problems.length, '控制台没有报错' + (problems.length ? '：' + problems.slice(0, 4).join(' | ') : ''));
section('点着走：随便挑两处，照人脚的大小真走一遍，不卡在信箱、篱笆上');
{
  const r = w.outdoor.loaded.get('town:T1'); let seed = 7, n = 0, stuck = 0, lost = 0; const rnd = () => (seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648;
  const spot = () => { for (;;) { const x = 4 + rnd() * (r.pxW - 8), y = 4 + rnd() * (r.pxH - 4); if (!r.blockedIn(x - 4, y - 4, x + 4, y)) return [x, y]; } };
  const free = (x, y) => !r.blocked(x - 4, y - 4, x + 4, y);
  const follow = (x, y, way) => way.every((p) => { for (let i = 0; i < 400; i++) { const dx = p.x - x, dy = p.y - y, d = Math.hypot(dx, dy); if (d < 1.5) return true; const s = Math.min(d, 1.2), nx = x + dx / d * s, ny = y + dy / d * s; let m = false; if (dx && free(nx, y)) { x = nx; m = true; } if (dy && free(x, ny)) { y = ny; m = true; } if (!m) return false; } return false; });
  for (; n < 300; n++) { const a = spot(), b = spot(), way = r.findPath(...a, ...b); if (!way) lost++; else if (!follow(...a, way)) stuck++; }
  ok(stuck <= 2, '镇里走 ' + n + ' 趟，卡住 ' + stuck + ' 趟（从前要卡四十多趟）'); log('    找不到路的 ' + lost + ' 趟');
}
log(`\n${pass} 项通过，${fail} 项没过`); process.exit(fail ? 1 : 0);
