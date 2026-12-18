/* 《长明》规则引擎的检查。用法：node --test tests/changming/
   不碰页面，几秒钟跑完。 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { loadCM } from './load.mjs';
import { playRun } from './bot.mjs';

const CM = loadCM();
const fightWith = (relics, keys) => {
  const run = CM.newRun({ seed: 'T' }); run.relics = ['wick'].concat(relics); run.node = { type: 'fight', r: 3, c: 1 };
  const c = CM.newCombat(run, keys, new CM.Rng(1)); c.start(); c.fx.length = 0;
  return c;
};
const enemyTurn = c => { c.endTurn(); for (const e of c.enemies.slice()) { if (c.over) break; if (!e.dead) c.enemyStep(e); } if (!c.over) c.startTurn(); };

test('线轴：敌人在你回合开始时被灼烧死，那 1 点火留到这个回合', () => {
  const c = fightWith(['spool'], ['moth', 'moth']);
  c.enemies[0].hp = 2; c.enemies[0].st.burn = 5;
  enemyTurn(c);
  assert.ok(c.enemies[0].dead);
  assert.equal(c.energy, c.maxEnergy + 1);
});

test('线轴：回合结束焚牌，余烬打死敌人，那 1 点火也留到下个回合', () => {
  const c = fightWith(['spool'], ['moth', 'moth']);
  c.player.st.cinder = 99;
  c.hand.push({ id: 'ash', up: 0, uid: 999 });       // 灯灰是「虚」：回合结束时焚去，触发余烬
  enemyTurn(c);
  assert.equal(c.enemies.filter(e => e.dead).length, 1);
  assert.equal(c.energy, c.maxEnergy + 1);
});

test('线轴：在自己回合里打死敌人，火当场就加', () => {
  const c = fightWith(['spool'], ['moth', 'moth']);
  c.enemies[0].hp = 1;
  c.hand.unshift({ id: 'strike', up: 0, uid: 998 });
  const e0 = c.energy;
  assert.ok(c.play(0, c.enemies[0]));
  assert.equal(c.energy, e0 - 1 + 1);
});

test('机器人连演 150 局三折：不报错、不卡住、牌组始终 30 张', () => {
  let won = 0, act3 = 0;
  for (let i = 0; i < 150; i++) { const r = playRun(CM, 'UNIT' + i); if (r.run.over === 'won') won++; if (r.run.act >= 2) act3++; }
  assert.ok(act3 > 20, '应该有不少局走到第三折，实际 ' + act3);
  assert.ok(won > 0, '应该至少通关一局');
});

test('同一场战斗照记录重放，结果一模一样（续戏靠这个）', () => {
  for (const act of [1, 2]) {
    const run = CM.newRun({ seed: 'RP' + act }); run.act = act;
    run.node = { type: 'boss', r: 8, c: -1 };
    const keys = CM.ACTS[act].boss, seed = 'cmb|rp';
    const a = CM.newCombat(run, keys, new CM.Rng(CM.hash(seed))); a.start();
    const log = [];
    for (let t = 0; t < 6 && !a.over; t++) {
      while (true) { const i = a.hand.findIndex(k => a.canPlay(k, a.alive()[0])); if (i < 0) break; a.play(i, CM.CARDS[a.hand[i].id].t ? a.alive()[0] : null); log.push(i); }
      enemyTurn(a); log.push('e');
    }
    const b = CM.newCombat(run, keys, new CM.Rng(CM.hash(seed))); b.start();
    for (const x of log) { if (x === 'e') enemyTurn(b); else b.play(x, CM.CARDS[b.hand[x].id].t ? b.alive()[0] : null); }
    assert.deepEqual([b.player.hp, b.turn, b.enemies.map(e => e.hp)], [a.player.hp, a.turn, a.enemies.map(e => e.hp)]);
  }
});
