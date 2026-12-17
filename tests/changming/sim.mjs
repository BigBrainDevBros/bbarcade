#!/usr/bin/env node
/* 让机器人连演很多局，统计每一折的通关率、各场战斗掉的血、拿牌的情况。
   用法：node tests/changming/sim.mjs [局数，默认 2000] [--json 输出文件] [--game 另一份长明文件夹]
   出错（抛异常、牌组不是 30 张、卡死）的局会单独列出来，并以非 0 退出。 */
import fs from 'node:fs';
import { loadCM } from './load.mjs';
import { playRun } from './bot.mjs';

const argv = process.argv.slice(2);
const N = +(argv.find(a => /^\d+$/.test(a)) || 2000);
const opt = k => { const i = argv.indexOf('--' + k); return i >= 0 ? argv[i + 1] : null; };
const CM = loadCM(opt('game') || undefined);

const runs = [], errors = [];
for (let i = 0; i < N; i++) {
  const seed = 'SIM' + i;
  try { runs.push(playRun(CM, seed)); } catch (e) { errors.push({ seed, err: String(e && e.stack || e).split('\n').slice(0, 3).join(' | ') }); }
}

const pct = (a, b) => (b ? (100 * a / b).toFixed(1) + '%' : '-');
const avg = l => (l.length ? l.reduce((a, b) => a + b, 0) / l.length : 0);
const reach = [0, 0, 0, 0];  // 走进第 i 折的局数；[3] 是通关
for (const r of runs) { const a = r.run.over === 'won' ? 3 : r.run.act; for (let i = 0; i <= a; i++) reach[i]++; }
console.log(`局数 ${runs.length}（出错 ${errors.length}）`);
for (let a = 0; a < 3; a++) console.log(`第${'一二三'[a]}折：进来 ${reach[a]}，打过首领 ${reach[a + 1]}，这一折的通过率 ${pct(reach[a + 1], reach[a])}`);
console.log(`整局通关率 ${pct(reach[3], runs.length)}`);

/* 按敌人组合统计：胜率、平均回合、平均掉血 */
const by = {};
for (const r of runs) for (const f of r.fights) {
  const k = f.act + ' ' + f.type + ' ' + f.enemies; const o = by[k] || (by[k] = { n: 0, win: 0, turns: [], loss: [], stalled: 0 });
  o.n++; if (f.win) o.win++; o.turns.push(f.turns); o.loss.push(f.hpLoss); if (f.stalled) o.stalled++;
}
console.log('\n折 类型 敌人 | 场数 胜率 平均回合 平均掉血');
for (const k of Object.keys(by).sort()) { const o = by[k]; console.log(`${k} | ${o.n} ${pct(o.win, o.n)} ${avg(o.turns).toFixed(1)} ${avg(o.loss).toFixed(1)}${o.stalled ? ' 卡住' + o.stalled : ''}`); }

/* 死在哪 */
const death = {};
for (const r of runs) if (r.run.over === 'dead') { const f = r.fights[r.fights.length - 1]; const k = f.act + ' ' + f.type + ' ' + f.enemies; death[k] = (death[k] || 0) + 1; }
console.log('\n死因（最后一场）');
Object.entries(death).sort((a, b) => b[1] - a[1]).slice(0, 15).forEach(([k, v]) => console.log(`  ${k}: ${v}（${pct(v, runs.length - reach[3])}）`));

/* 进首领战时的血量 */
for (let a = 0; a < 3; a++) {
  const l = runs.flatMap(r => r.fights.filter(f => f.act === a && f.type === 'boss'));
  console.log(`第${'一二三'[a]}折首领：${l.length} 场，胜率 ${pct(l.filter(f => f.win).length, l.length)}，平均 ${avg(l.map(f => f.turns)).toFixed(1)} 回合，平均掉血 ${avg(l.map(f => f.hpLoss)).toFixed(1)}`);
}

if (errors.length) { console.log('\n出错的局：'); errors.slice(0, 20).forEach(e => console.log('  ' + e.seed + ' ' + e.err)); }
const out = opt('json');
if (out) fs.writeFileSync(out, JSON.stringify({ n: runs.length, errors, reach, by, death }, null, 1));
process.exit(errors.length ? 1 : 0);
