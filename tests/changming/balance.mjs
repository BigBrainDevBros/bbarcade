#!/usr/bin/env node
/* 数值实验：起始牌组里拿掉一张「一刀」，换成要测的牌（不升级），各跑 N 局，看整局通关率和每一折的通过率比原来多多少。
   用法：node tests/changming/balance.mjs [每张牌的局数，默认 600] [--game 长明文件夹] [--cards id,id]
   机器人水平有限，看的是牌和牌之间的相对差距，不是绝对强度。 */
import { loadCM } from './load.mjs';
import { playRun } from './bot.mjs';

const argv = process.argv.slice(2);
const N = +(argv.find(a => /^\d+$/.test(a)) || 600);
const opt = k => { const i = argv.indexOf('--' + k); return i >= 0 ? argv[i + 1] : null; };
const CM = loadCM(opt('game') || undefined);
const START = CM.START_DECK.slice();

function trial(id) {
  CM.START_DECK.length = 0; START.forEach(x => CM.START_DECK.push(x));
  if (id) CM.START_DECK[CM.START_DECK.indexOf('strike')] = id;
  const reach = [0, 0, 0, 0];
  for (let i = 0; i < N; i++) {
    const r = playRun(CM, 'BAL' + i);
    const a = r.run.over === 'won' ? 3 : r.run.act; for (let j = 0; j <= a; j++) reach[j]++;
  }
  return { win: reach[3] / N, a1: reach[1] / reach[0], a2: reach[2] / reach[1], a3: reach[3] / reach[2] };
}
const base = trial(null);
const f = x => (100 * x).toFixed(1);
console.log(`基线（原起始牌组）：通关 ${f(base.win)}%，三折通过率 ${f(base.a1)} / ${f(base.a2)} / ${f(base.a3)}`);
const ids = opt('cards') ? opt('cards').split(',') : Object.keys(CM.CARDS).filter(id => /[cur]/.test(CM.CARDS[id].rar) && CM.CARDS[id].rar !== 'x' || CM.CARDS[id].rar === 'r');
const rows = [...new Set(ids)].map(id => ({ id, ...trial(id) }));
rows.sort((a, b) => b.win - a.win);
console.log('\n牌 稀有度 | 通关率 (比基线) | 第一 / 二 / 三折通过率');
for (const r of rows) console.log(`${CM.CARDS[r.id].name}(${r.id}) ${CM.RAR_NAME[CM.CARDS[r.id].rar]} | ${f(r.win)}% (${r.win >= base.win ? '+' : ''}${f(r.win - base.win)}) | ${f(r.a1)} / ${f(r.a2)} / ${f(r.a3)}`);
