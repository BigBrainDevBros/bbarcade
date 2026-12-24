#!/usr/bin/env node
/* 《扎啤小镇》按住鼠标左键连着种、连着浇（world/hold.js、engine/input.js）。
   用法：node tests/zhapiville-hold.mjs <游戏文件夹或者拼好的网站文件夹> <装了 jsdom 和 @napi-rs/canvas 的 node_modules>
   真的游戏开在 jsdom 里，拿假鼠标按、按住、松开。查的事：够得着的一格格都种上（浇上），花的和一下一下点一模一样；
   种子用完、力气用光、换工具、开面板、打字、窗口外松手、切走，都停得干净；平常点一下和以前一样；不收菜、不锄地、不帮邻居浇、不走开。 */
import path from 'node:path';
import fs from 'node:fs';
import { pathToFileURL } from 'node:url';
import openPage from './zhapiville-page.mjs';

if (!process.argv[3]) { console.error('用法：node tests/zhapiville-hold.mjs <游戏文件夹> <node_modules>'); process.exit(2); }
let GAME = path.resolve(process.argv[2]); if (!fs.existsSync(path.join(GAME, 'src')) && fs.existsSync(path.join(GAME, 'zhapiville', 'src'))) GAME = path.join(GAME, 'zhapiville');
const src = (p) => import(pathToFileURL(path.join(GAME, 'src', p)).href), log = console.log;
let pass = 0, fail = 0; const ok = (c, what) => { if (c) { pass++; log('  ✓ ' + what); } else { fail++; log('  ✗ ' + what); } }, section = (t) => log(t);
const rules = await src('rules/index.js'), NOW = Date.UTC(2026, 11, 24, 3);
const SEED = 'seed_turnip', OTHER = 'seed_potato', SUMMER = 'seed_' + Object.keys(rules.CONTENT.CROPS).find((k) => !rules.CONTENT.CROPS[k].seasons.includes(rules.season(NOW)));

const save = rules.newState({ uid: 'me', name: '种地的', town: 'T1', slot: 2, now: NOW - 9 * 864e5 }); Object.assign(save, { xp: 900, crafts: ['farm'], trial: null, coins: 500, story: { read: ['arrive'] } });
const nb = { uid: 'nb', name: '阿禾', slot: 3, town: 'T1', look: {}, score: 10, plot: { cells: {} } }; for (let y = 0; y < 6; y++) for (let x = 0; x < 8; x++) nb.plot.cells[x + ',' + y] = { tilled: true, wetUntil: 0, crop: null };
let helped = 0;
const page = await openPage({ GAME, modules: path.resolve(process.argv[3]), save, now: NOW, wire(game) {
  const b = game.backend, own = b.town.members; b.town.members = async (t) => (t && t !== 'T1' ? [] : [...(await own.call(b.town)), nb]);
  b.help.water = async () => { helped++; return { ok: true }; };
} });
const { game, w, go, key, up, doc, win, problems, mem } = page, me = w.player, cv = doc.getElementById('game');
const plot = w.outdoor.mapOf('town:T1').plots, mine = plot[2], toasts = []; new win.MutationObserver((l) => { for (const m of l) for (const n of m.addedNodes) if (n.classList && n.classList.contains('tn-toast')) toasts.push(n.textContent); }).observe(doc.body, { childList: true, subtree: true });
/* 鼠标：坐标直接当世界坐标用，指哪儿就是哪儿 */
w.gfx.toWorld = (x, y) => ({ x, y });
const at = (x, y, p = mine) => ({ x: (p.farm.x + x) * 16 + 8, y: (p.farm.y + y) * 16 + 8 });
const ptr = (n, q, o = {}, el = cv) => { const e = new win.Event(n, { bubbles: true }); Object.assign(e, { clientX: q.x, clientY: q.y, pointerId: 1, pointerType: 'mouse', button: 0, buttons: n === 'pointerup' ? 0 : 1, ...o }); el.dispatchEvent(e); };
const press = (q, o) => { ptr('pointermove', q, { buttons: 0, ...o }); ptr('pointerdown', q, o); }, release = (q, o, el) => ptr('pointerup', q, o, el);
const acts = []; { const act = game.act; game.act = async (a) => { const r = await act.call(game, a); acts.push({ ...a, ok: r.ok }); return r; }; }
const S = () => game.state, cells = () => S().plot.cells, crops = () => Object.values(cells()).filter((c) => c.crop).length;
/** 摆好一块地重新来：f(x, y) → 这一格什么样（null = 没锄） */
async function lay(f, { inv = {}, stamina = 100, tool = 'hand', stand = [3, 2] } = {}) {
  release({ x: 0, y: 0 }); up(); await go(700); const s = S(); s.plot.cells = {};
  for (let y = 0; y < 6; y++) for (let x = 0; x < 8; x++) { const c = f(x, y); if (c) s.plot.cells[x + ',' + y] = c; }
  for (const k of Object.keys(s.inv)) if (k.startsWith('seed_')) delete s.inv[k]; Object.assign(s.inv, inv); s.stamina = stamina; s.staminaDay = rules.dayIndex(game.now());
  game.emit('state', s); game.setTool(tool); const p = at(...stand); me.x = p.x; me.y = p.y + 3; me.lock = 0; await go(100); acts.length = 0; toasts.length = 0;
}
const bare = () => ({ tilled: true, wetUntil: 0, crop: null }), young = (wet) => ({ tilled: true, wetUntil: wet ? game.now() + 36e5 : 0, crop: { id: 'turnip', plantedAt: game.now(), at: game.now(), grown: 0, harvests: 0 } });
const ripe = () => ({ tilled: true, wetUntil: 0, crop: { id: 'turnip', plantedAt: game.now() - 9e8, at: game.now() - 9e8, grown: 9e8, harvests: 0 } });
const near = (x, y) => Math.hypot(at(x, y).x - me.x, at(x, y).y - (me.y - 3)) <= 30, reach = () => { let n = 0; for (let y = 0; y < 6; y++) for (let x = 0; x < 8; x++) if (near(x, y)) n++; return n; };
const snap = () => { const s = S(); return { xp: s.xp, bit: s.xpBit || 0, st: rules.staminaNow(s, game.now()), coins: s.coins, today: JSON.stringify(s.today && { got: s.today.got, done: s.today.done }), stats: JSON.stringify(s.stats) }; };

section('按住种');
await lay(bare, { inv: { [SEED]: 40, [OTHER]: 9 }, tool: SEED });
{ const n = reach(), x0 = me.x, y0 = me.y, q = at(3, 2); press(q); await go(200); ok(!acts.length, '刚按下去还没到时候：一格都没动'); await go(6000);
  ok(n >= 9 && crops() === n && acts.length === n && acts.every((a) => a.ok && a.type === 'plant' && a.seed === SEED), '够得着的 ' + n + ' 格都种上了，一格一次，够不着的一格没动');
  ok(S().inv[SEED] === 40 - n && S().inv[OTHER] === 9, '种子正好少 ' + n + ' 包，别的种子没动'); ok(me.x === x0 && me.y === y0, '站着没走开'); ok(!toasts.length, '种完了安安静静的，不刷提示');
  release(q); await go(600); ok(acts.length === n && me.x === x0 && me.y === y0, '松手不再算点一下'); }

section('和一下一下点花的一样');
{ const run = async (tool, f, hold) => {
    await lay(f, { inv: { [SEED]: 40 }, tool }); S().today = null; S().xp = 900; S().xpBit = 0; S().stats = {}; const list = []; for (let y = 0; y < 6; y++) for (let x = 0; x < 8; x++) if (near(x, y)) list.push(at(x, y));
    if (hold) { press(at(3, 2)); await go(6000); release(at(3, 2)); } else for (const q of list) { press(q); await go(60); release(q); await go(500); }
    await go(600); return { ...snap(), n: acts.filter((a) => a.ok).length, seeds: S().inv[SEED] }; };
  const a = await run(SEED, bare, false), b = await run(SEED, bare, true); ok(JSON.stringify(a) === JSON.stringify(b) && a.n > 8, '种：种子、力气、经验、今天的小事、统计都一样（' + a.n + ' 格，经验 ' + (b.xp - 900) + '）');
  const c = await run('can', () => young(false), false), d = await run('can', () => young(false), true); ok(JSON.stringify(c) === JSON.stringify(d) && c.n > 8, '浇：都一样（' + c.n + ' 格，力气少 ' + (100 - d.st) + '，经验 ' + (d.xp - 900) + '）'); }

section('按住浇');
await lay((x, y) => (y === 1 ? bare() : x === 3 && y === 2 ? ripe() : x === 2 ? young(true) : young(false)), { tool: 'can' });
{ const q = at(4, 2); press(q); await go(6000); release(q); const first = acts.slice(0, 3).every((a) => a.y !== 1);
  ok(acts.every((a) => a.ok && a.type === 'water') && !acts.some((a) => a.x === 2 && a.y !== 1), '只浇干的，湿着的不再浇'); ok(cells()['3,2'].crop && !acts.some((a) => a.x === 3 && a.y === 2), '熟了的不碰：按住不会顺手收菜'); ok(first && acts.some((a) => a.y === 1), '先浇种着东西的，再浇空着的'); }

section('自己会停');
await lay(bare, { inv: { [SEED]: 3 }, tool: SEED });
{ const q = at(3, 2); press(q); await go(4000); ok(crops() === 3 && !(S().inv[SEED] > 0) && game.tool === 'hand' && acts.length === 3, '种子用完就停，手里空了，没有去拿别的种子'); game.setTool('can'); await go(1500); ok(acts.length === 3, '还按着的时候换成水壶：不会接着浇，要再按一次'); release(q); }
await lay(bare, { inv: { [SEED]: 1, [OTHER]: 5 }, tool: SEED }); { const q = at(3, 2); press(q); await go(3000); release(q); ok(S().inv[OTHER] === 5 && crops() === 1, '还有别的种子也不拿来顶'); }
await lay(bare, { inv: { [SUMMER]: 6 }, tool: SUMMER }); { const q = at(3, 2); press(q); await go(4000); release(q); ok(acts.length === 1 && !acts[0].ok && S().inv[SUMMER] === 6 && toasts.length === 1, '这个季节种不了的种子：说一次「' + toasts[0] + '」就停，不会一直刷'); }
await lay(() => young(false), { tool: 'can', stamina: 4 });
{ const q = at(3, 2); press(q); await go(4000); ok(acts.length === 4 && rules.staminaNow(S(), game.now()) === 0 && toasts.filter((t) => /力气用完/.test(t)).length === 1, '力气用光就停，游戏说一声「力气用完了」'); release(q); await go(300); toasts.length = 0; press(q); await go(900); release(q); ok(acts.length > 4 && rules.staminaNow(S(), game.now()) === 0, '再按一次还能接着浇（和点一下的规矩一样），力气不会变成负的'); }
await lay(bare, { inv: { [SEED]: 40 }, tool: SEED });
{ const q = at(3, 2), mid = async (what, stop, undo) => { S().plot.cells = {}; for (let y = 0; y < 6; y++) for (let x = 0; x < 8; x++) S().plot.cells[x + ',' + y] = bare(); S().inv[SEED] = 40; game.emit('state', S()); game.setTool(SEED); await go(300); acts.length = 0; press(q); await go(800); const n = acts.length; await stop(); await go(60); const m = acts.length; await go(1500); if (undo) await undo(); await go(1200); ok(n > 0 && m - n <= 1 && acts.length === m, what); release(q); await go(400); };
  await mid('松手就停', () => release(q));
  await mid('在画面外头松手也停', () => release({ x: -50, y: -50 }, {}, win));
  await mid('松手没收到，鼠标回来时没按着：停', () => ptr('pointermove', q, { buttons: 0 }));
  await mid('换工具就停，换回来也不接着', () => game.setTool('hoe'), () => game.setTool(SEED));
  await mid('开面板就停，关上也不接着', () => game.ui.open('bag'), () => game.ui.close());
  await mid('切走窗口就停', () => win.dispatchEvent(new win.Event('blur')));
  await mid('打字就停', () => { const i = doc.createElement('input'); i.id = 'tmp'; doc.body.appendChild(i); i.focus(); }, () => { const i = doc.getElementById('tmp'); i.blur(); i.remove(); });
  await mid('系统打断（pointercancel）就停', () => ptr('pointercancel', q)); }

section('平常点一下和以前一样');
await lay(bare, { inv: { [SEED]: 40 }, tool: SEED });
{ let q = at(3, 1); press(q); await go(90); release(q); await go(900); ok(acts.length === 1 && acts[0].x === 3 && acts[0].y === 1, '点一下只种点的那一格');
  acts.length = 0; q = at(7, 5); const x0 = me.x; press(q); await go(90); release(q); await go(4000); ok(acts.length === 1 && acts[0].x === 7 && acts[0].y === 5 && me.x > x0, '点够不着的格子：走过去种那一格'); }
await lay(() => null, { inv: { [SEED]: 40 }, tool: SEED });
{ const x0 = me.x; press(at(6, 2)); await go(900); ok(!acts.length && me.x === x0 && !toasts.length, '没锄过的地：按住什么都不做，也不走开'); release(at(6, 2)); await go(600); ok(!acts.length && !toasts.length, '也不刷提示'); }
await lay(bare, { tool: 'hoe', inv: { [SEED]: 5 } }); { S().plot.cells = {}; game.emit('state', S()); press(at(3, 2)); await go(2500); release(at(3, 2)); await go(300); ok(!acts.length, '拿着锄头按住：和以前一样，不会连着锄'); }
await lay(ripe, { tool: SEED, inv: { [SEED]: 5 } }); { press(at(3, 2)); await go(2500); release(at(3, 2)); await go(300); ok(!acts.length, '一地熟的：按住不会连着收'); press(at(3, 2)); await go(80); release(at(3, 2)); await go(500); ok(acts.length === 1 && acts[0].type === 'harvest', '点一下照样收'); }
await lay(bare, { inv: { [SEED]: 40 }, tool: SEED }); { press(at(3, 2), { button: 2, buttons: 2 }); await go(2000); release(at(3, 2), { button: 2 }); ok(!acts.length, '右键按住不算'); press(at(3, 2), { pointerType: 'touch' }); await go(2000); release(at(3, 2), { pointerType: 'touch' }); ok(!acts.length, '手指按住不算'); }

section('边走边按住');
await lay(bare, { inv: { [SEED]: 48 }, tool: SEED, stand: [0, 2] });
{ const q = at(0, 2), x0 = me.x; press(q); key('KeyD'); await go(3200, 16); key('KeyD', false); await go(1500); release(q); const row = [0, 1, 2, 3, 4, 5, 6].filter((x) => cells()[x + ',2'].crop).length;
  ok(me.x - x0 > 100, '按住的时候照样走得动'); ok(row >= 6 && acts.every((a) => a.ok), '走到哪儿种到哪儿：中间这一行种了 ' + row + ' 格，没有一次白做'); }

section('邻居的地');
{ await lay(() => null, { tool: 'can' }); const p = plot[3], q = at(3, 2, p); me.x = q.x; me.y = q.y + 3; await go(300); helped = 0; press(q); await go(2500); release(q); await go(300); ok(helped === 0 && !acts.length, '按住不会帮邻居浇，一天十次不会悄悄用掉'); press(q); await go(80); release(q); await go(600); ok(helped === 1, '点一下照样帮一格'); }

section('提示和存档');
await lay(bare, { inv: { [SEED]: 40 }, tool: SEED });
{ ptr('pointermove', at(3, 2), { buttons: 0 }); await go(500); const el = doc.querySelector('.tn-hint-hold'); ok(w.hint() && w.hint().hold && el && el.style.display !== 'none' && el.querySelector('svg'), '身边不止一格能种：提示条上有只左键亮着的鼠标'); game.setTool('hoe'); await go(400); ok(el.style.display === 'none', '换成锄头就没有'); game.setTool(SEED); await go(200);
  press(at(3, 2)); await go(6000); release(at(3, 2)); await go(6000); const kept = JSON.parse(mem.get('town.save.v1')); ok(JSON.stringify(kept.plot.cells) === JSON.stringify(S().plot.cells) && kept.inv[SEED] === S().inv[SEED], '存下来的和眼前的一样'); }
ok(!problems.length, '一路没有报错' + (problems.length ? '：' + problems.slice(0, 3).join(' | ') : ''));
log('\n' + (fail ? '✗ ' : '') + pass + ' 条通过' + (fail ? '，' + fail + ' 条没过' : ''));
process.exit(fail ? 1 : 0);
