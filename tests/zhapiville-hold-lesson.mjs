#!/usr/bin/env node
/* 《扎啤小镇》新手教学「种萝卜」那一课，用按住左键来做：教学不乱、照样学会。
   用法：node tests/zhapiville-hold-lesson.mjs <游戏文件夹或者拼好的网站文件夹> <装了 jsdom 和 @napi-rs/canvas 的 node_modules> */
import path from 'node:path';
import fs from 'node:fs';
import { pathToFileURL } from 'node:url';
import openPage from './zhapiville-page.mjs';

if (!process.argv[3]) { console.error('用法：node tests/zhapiville-hold-lesson.mjs <游戏文件夹> <node_modules>'); process.exit(2); }
let GAME = path.resolve(process.argv[2]); if (!fs.existsSync(path.join(GAME, 'src')) && fs.existsSync(path.join(GAME, 'zhapiville', 'src'))) GAME = path.join(GAME, 'zhapiville');
let pass = 0, fail = 0; const ok = (c, what) => { if (c) { pass++; console.log('  ✓ ' + what); } else { fail++; console.log('  ✗ ' + what); } };
const rules = await import(pathToFileURL(path.join(GAME, 'src', 'rules/index.js')).href), NOW = Date.UTC(2026, 11, 24, 3), KEY = 'town.lessons.v1';
const save = rules.newState({ uid: 'me', name: '新来的', town: 'T1', slot: 2, now: NOW }); save.story = { read: ['arrive'] };
const page = await openPage({ GAME, modules: path.resolve(process.argv[3]), save, now: NOW, wire() { localStorage.setItem(KEY, JSON.stringify({ on: true, asked: true, walked: true, fresh: true, skip: ['harvest', 'sell', 'egg'], hits: {}, list: ['farm'], v: 2 })); } });
const { game, w, go, doc, win, problems } = page, me = w.player, plot = w.outdoor.mapOf('town:T1').plots[2], book = () => JSON.parse(localStorage.getItem(KEY)) || {};
w.gfx.toWorld = (x, y) => ({ x, y }); const at = (x, y) => ({ x: (plot.farm.x + x) * 16 + 8, y: (plot.farm.y + y) * 16 + 8 });
const ptr = (n, q) => { const e = new win.Event(n, { bubbles: true }); Object.assign(e, { clientX: q.x, clientY: q.y, pointerId: 1, pointerType: 'mouse', button: 0, buttons: n === 'pointerup' ? 0 : 1 }); doc.getElementById('game').dispatchEvent(e); };
const press = async (q, ms) => { ptr('pointermove', q); ptr('pointerdown', q); await go(ms); ptr('pointerup', q); await go(600); }, planted = () => Object.values(game.state.plot.cells).filter((c) => c.crop).length;
/* 找一块没锄过的地方，锄三格 */
const free = []; for (let y = 1; y < 5; y++) for (let x = 1; x < 6; x++) if (free.length < 3 && [0, 1, 2].every((d) => !game.state.plot.cells[(x + d) + ',' + y])) { free.push([x, y], [x + 1, y], [x + 2, y]); }
const [mx, my] = free[1]; me.x = at(mx, my).x; me.y = at(mx, my).y + 3; await go(1200);
ok(book().on === true && book().at === 'farm', '正在上「种萝卜」这一课'); const seeds = game.state.inv.seed_turnip || 0, had = planted();
game.setTool('hoe'); for (const [x, y] of free) await press(at(x, y), 60); ok((book().hits.till || 0) === 3, '一下一下锄了三格'); await go(1500);
game.setTool('seed_turnip'); await go(300); await press(at(mx, my), 3000);
const n = planted() - had; ok(n >= 3 && (book().hits.plant || 0) === n && game.state.inv.seed_turnip === seeds - n, '按住种了 ' + n + ' 颗，教学记的数和种子都对'); await go(1200);
ok(book().at === 'farm' || !book().at, '种完接着教浇水'); game.setTool('can'); await go(300); await press(at(mx, my), 3000);
ok((book().hits.water || 0) >= 3, '按住浇了 ' + (book().hits.water || 0) + ' 格'); await go(6000);
ok(book().at !== 'farm' || !book().on, '这一课学会了，教学往下走'); ok(!problems.length, '一路没有报错' + (problems.length ? '：' + problems.slice(0, 2).join(' | ') : ''));
console.log('\n' + pass + ' 条通过' + (fail ? '，' + fail + ' 条没过' : '')); process.exit(fail ? 1 : 0);
