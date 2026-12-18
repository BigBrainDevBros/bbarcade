#!/usr/bin/env node
/* 乱打：随机牌组、随机行头、三折里所有敌人组合，每一步随机挑一个合法动作，打很多场。
   每一步都查：没抛异常、数都是有限整数、手牌不超过 10 张、火不为负；
   每场打完，用 combat.js 存档的那种记录从头重放一遍，结果必须一模一样（续戏就靠这个）。
   用法：node tests/changming/fuzz.mjs [场数，默认 20000] [--game 长明文件夹] */
import { loadCM } from './load.mjs';

const argv = process.argv.slice(2);
const N = +(argv.find(a => /^\d+$/.test(a)) || 20000);
const opt = k => { const i = argv.indexOf('--' + k); return i >= 0 ? argv[i + 1] : null; };
const CM = loadCM(opt('game') || undefined);

/* 和 combat.js 里的 replay 一样的走法 */
function replay(c, log) {
  for (const a of log) {
    if (c.over) break;
    if (a === 'e') { c.endTurn(); for (const e of c.enemies.slice()) { if (c.over) break; if (e.dead) continue; c.enemyStep(e); } if (!c.over) c.startTurn(); }
    else if (!c.play(a[0], a[1] < 0 ? null : c.enemies[a[1]])) throw new Error('重放时这一步打不出去：' + JSON.stringify(a));
    c.fx.length = 0;
  }
}
const sig = c => JSON.stringify([c.over, c.turn, c.energy, c.player.hp, c.player.block, c.player.st, c.hand.map(k => k.id + k.up), c.drawPile.map(k => k.id), c.exh.length, c.enemies.map(e => [e.key, e.hp, e.block, e.st, e.dead, e.move])]);
function sane(c, where) {
  const units = [c.player].concat(c.enemies);
  for (const u of units) {
    for (const k of ['hp', 'block']) if (!Number.isInteger(u[k]) || u[k] < 0) throw new Error(`${where}：${u.name || '你'} 的 ${k} = ${u[k]}`);
    for (const [k, v] of Object.entries(u.st)) if (!Number.isFinite(v) || v < 0) throw new Error(`${where}：${u.name || '你'} 的状态 ${k} = ${v}`);
    if (u.hp > u.maxHp) throw new Error(`${where}：${u.name || '你'} 生命 ${u.hp} 超过上限 ${u.maxHp}`);
  }
  if (!Number.isInteger(c.energy) || c.energy < 0) throw new Error(where + '：火 = ' + c.energy);
  if (c.hand.length > 10) throw new Error(where + '：手牌 ' + c.hand.length + ' 张');
}

const cards = Object.keys(CM.CARDS).filter(id => CM.CARDS[id].rar !== 'x');
const relics = Object.keys(CM.RELICS);
const encs = [];
CM.ACTS.forEach((A, act) => ['easy', 'norm', 'elite'].forEach(k => A[k].forEach(e => encs.push([act, e]))) || encs.push([act, A.boss]));
let fails = 0; const seen = new Set();
for (let i = 0; i < N; i++) {
  const rng = new CM.Rng(CM.hash('fuzz' + i));
  const run = CM.newRun({ seed: 'FZ' + i });
  const [act, keys] = encs[i % encs.length];
  run.act = act;
  run.deck = Array.from({ length: 30 }, () => ({ id: rng.pick(cards), up: rng.int(2) }));
  run.relics = ['wick'].concat(rng.shuffle(relics.slice()).slice(0, rng.int(8)));
  run.maxHp = run.hp = 60 + rng.int(80);
  run.node = { type: CM.ENEMIES[keys[0]].boss ? 'boss' : CM.ENEMIES[keys[0]].elite ? 'elite' : 'fight', r: 3, c: 1 };
  const seed = 'cmb|' + i;
  const c = CM.newCombat(run, keys, new CM.Rng(CM.hash(seed)));
  const log = [];
  try {
    c.start(); c.fx.length = 0; sane(c, '开场');
    let steps = 0;
    while (!c.over && steps++ < 400) {
      const al = c.alive();
      const moves = [];
      c.hand.forEach((k, j) => { const d = CM.CARDS[k.id]; if (d.t) al.forEach(e => { if (c.canPlay(k, e)) moves.push([j, c.enemies.indexOf(e)]); }); else if (c.canPlay(k, null)) moves.push([j, -1]); });
      const m = !moves.length || rng.next() < 0.18 ? 'e' : rng.pick(moves);
      if (m === 'e') { c.endTurn(); for (const e of c.enemies.slice()) { if (c.over) break; if (e.dead) continue; c.enemyStep(e); sane(c, '敌人 ' + e.key + ' 行动后'); } if (!c.over) c.startTurn(); }
      else { const k = c.hand[m[0]]; if (!c.play(m[0], m[1] < 0 ? null : c.enemies[m[1]])) throw new Error('canPlay 说能打，play 却没打出去：' + k.id); m.card = k.id; }
      log.push(m); c.fx.length = 0; sane(c, '第 ' + c.turn + ' 回合' + (m === 'e' ? '结束回合后' : '打出「' + CM.CARDS[m.card].name + '」后'));
    }
    const c2 = CM.newCombat(run, keys, new CM.Rng(CM.hash(seed))); c2.start(); c2.fx.length = 0;
    replay(c2, log);
    if (sig(c) !== sig(c2)) throw new Error('重放的结果和原来不一样');
  } catch (e) {
    const key = String(e.message).replace(/\d+/g, '#');
    fails++;
    if (!seen.has(key)) { seen.add(key); console.log(`✗ 第 ${i} 场（第${'一二三'[act]}折 ${keys.join('+')}，行头 ${run.relics.join(' ')}）：${e.message}\n   ${String(e.stack).split('\n')[1]}`); }
  }
}
console.log(`${N} 场，出问题 ${fails} 场（${seen.size} 种）`);
process.exit(fails ? 1 : 0);
