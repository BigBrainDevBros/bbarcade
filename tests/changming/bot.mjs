/* 《长明》的机器人：只用规则引擎，把一整局（地图、战斗、奖励、歇脚、货郎、奇遇）从头演到尾。
   出牌和挑牌都是简单的看一步规则，水平大概是「认真但不算账」的新手，拿来抓崩溃、卡死和比较数值。
   流程照着 ui.js / combat.js 的顺序调用引擎：战斗种子、结束回合后敌人逐个行动、奖励只算一次。 */

/* 挑牌时的偏好分（越高越想要）。没列出的按稀有度给分。 */
const WANT = {
  finale: 9, everlamp: 9, double: 8, ovation: 8, thousand: 7, bell: 7, weaver: 6, wildfire: 6, puppet: 5, glow: 4,
  heft: 6, reel: 7, firetree: 7, armor: 6, anchor: 6, stride: 7, edge: 5, rhythm: 5, snuff: 5, cinder: 3, flip: 5, aside: 6,
  canter: 6, burnscript: 3, swallow: 4, kindle: 5, twine: 6, bottom: 5, muddle: 3,
  breach: 6, chain: 5, sweep: 5, wheel: 5, singe: 5, shuttle: 6, borrow: 3, exploit: 4, cloud: 5, pose: 4, bind: 5,
  oil: 4, dodge: 5, dim: 5, stir: 4, rummage: 3, luantan: 5,
};
const BASE = { strike: 1, guard: 1.2, lead: 2 };

export function playRun(CM, seed, opt = {}) {
  const C = CM.CARDS;
  const len = opt.len || 3;
  const run = CM.newRun({ seed, mode: 'solo', len });
  const log = { seed, acts: [], fights: [], events: [], errors: [], picks: {} };
  const wantOf = k => (WANT[k.id] ?? BASE[k.id] ?? ({ c: 4, u: 5, r: 7 }[C[k.id].rar] || 0)) + (k.up ? 1 : 0) - (CM.isCurse(k) ? 50 : 0);
  /* 新牌：比牌组里最差的那张好就换上去 */
  const take = k => {
    CM.addCard(run, k.id, k.up);
    const nk = run.spare[run.spare.length - 1];
    if (CM.isCurse(nk)) { CM.forceIn(run, nk); return; }
    const worst = run.deck.filter(x => !CM.isCurse(x)).sort((a, b) => wantOf(a) - wantOf(b))[0];
    if (worst && wantOf(worst) < wantOf(nk)) CM.swapCards(run, nk, worst);
  };
  const upgradeBest = () => {
    const c = run.deck.filter(CM.canUpgrade).sort((a, b) => wantOf(b) - wantOf(a));
    if (c.length) { c[0].up = 1; return true; } return false;
  };

  let guard = 0;
  while (!run.over && guard++ < 200) {
    const map = CM.genMap(run.seed, run.act);
    const open = CM.reachable(run, map);
    if (!open.length) throw new Error('地图上没有能走的节点：' + JSON.stringify(run.pos));
    /* 选路：血少找歇脚，血多找硬茬，其余随种子挑 */
    const rng = CM.rngFor(run, 'bot|' + run.act + '|' + run.floor);
    const hpPct = run.hp / run.maxHp;
    const score = n => ({ rest: hpPct < 0.5 ? 9 : 2, elite: hpPct > 0.75 ? 6 : hpPct > 0.55 ? 3 : -5, shop: run.gold >= 150 ? 5 : 1, event: 3, chest: 4, fight: 3, boss: 0 }[n.type] || 0) + rng.next();
    const n = open.slice().sort((a, b) => score(b) - score(a))[0];
    CM.enterNode(run, n);
    const t = run.node.type;
    if (t === 'fight' || t === 'elite' || t === 'boss') {
      const res = fight(CM, run, opt);
      log.fights.push(res);
      CM.finishCombat(run, res.c);
      delete res.c;
      if (run.over) break;
      const rw = CM.rewardFor(run);
      run.gold += rw.gold; if (rw.relic) CM.gainRelic(run, rw.relic);
      if (rw.bossRelics && rw.bossRelics.length) CM.gainRelic(run, rw.bossRelics[0]);
      const best = rw.cards.slice().sort((a, b) => wantOf(b) - wantOf(a))[0];
      if (best && wantOf(best) > 2) { take(best); log.picks[best.id] = (log.picks[best.id] || 0) + 1; }
      if (t === 'boss') {
        log.acts.push({ act: run.act, hp: run.hp, maxHp: run.maxHp, deck: run.deck.map(k => k.id + (k.up ? '+' : '')) });
        if (!CM.afterBoss(run)) break;
        continue;
      }
    } else if (t === 'chest') {
      const rw = CM.rewardFor(run); run.gold += rw.gold; if (rw.relic) CM.gainRelic(run, rw.relic);
    } else if (t === 'rest') {
      if ((run.hp < run.maxHp * 0.7 && !CM.has(run, 'mask')) || !upgradeBest()) CM.heal(run, CM.has(run, 'mask') ? 0 : CM.restHeal(run));
    } else if (t === 'shop') {
      const sh = CM.shopFor(run);
      for (const k of sh.cards.slice().sort((a, b) => wantOf(b) - wantOf(a))) {
        const p = CM.price(run, k.price); if (run.gold >= p && wantOf(k) >= 5) { run.gold -= p; take(k); }
      }
      for (const x of sh.relics) { const p = CM.price(run, x.price); if (run.gold >= p) { run.gold -= p; CM.gainRelic(run, x.id); } }
      if (run.deck.some(CM.isCurse) && run.gold >= CM.price(run, run.removeCost)) {
        run.gold -= CM.price(run, run.removeCost); run.removeCost += 25;
        CM.dropCard(run, run.deck.find(CM.isCurse), run.spare.find(k => !CM.isCurse(k)) || null);
      }
    } else {
      const ev = CM.eventFor(run);
      const ok = ev.opts.filter(o => !o.need || o.need(run));
      /* 奇遇：血多冒险拿好处，血少挑回血或离开 */
      const val = o => o.ops.reduce((s, [k, a]) => s + ({ heal: Math.min(a, run.maxHp - run.hp) / 4, hp: a * (hpPct > 0.6 ? 0.4 : 1.2), maxhp: a / 2, gold: a / 30, relic: 6, card: a === 'tangle' ? -4 : 3, upRandom: 2 * a, upgrade: 3, remove: 4, rare: 6, gamble: 1 }[k] || 0), 0);
      const o = ok.slice().sort((a, b) => val(b) - val(a))[0];
      if (run.evSeen.indexOf(ev.id) < 0) run.evSeen.push(ev.id);
      log.events.push(ev.id + ':' + ev.opts.indexOf(o));
      const res = CM.runOps(run, o.ops, CM.rngFor(run, 'evr|' + run.act + '|' + run.node.r + '|' + run.node.c));
      for (const p of res.pending) {
        if (p.k === 'gain') { const k = p.card; run.spare.splice(run.spare.indexOf(k), 1); take(k); }
        if (p.k === 'upgrade') upgradeBest();
        if (p.k === 'remove') { const cur = run.deck.find(CM.isCurse); if (cur) CM.dropCard(run, cur, run.spare.find(k => !CM.isCurse(k)) || null); }
        if (p.k === 'rare') take(p.cards.slice().sort((a, b) => wantOf(b) - wantOf(a))[0]);
      }
    }
    check(CM, run);
    run.phase = 'map'; run.node = null;
  }
  if (!run.over) throw new Error('一局走了 200 步还没结束');
  log.run = run;
  return log;
}

/* 整局的约束：牌组正好 30 张、数都是有限的整数、生命不越界 */
export function check(CM, run) {
  if (run.deck.length !== CM.DECK_SIZE) throw new Error('牌组不是 30 张：' + run.deck.length);
  for (const k of ['hp', 'maxHp', 'gold']) if (!Number.isInteger(run[k]) || run[k] < 0) throw new Error(k + ' 不对：' + run[k]);
  if (run.hp > run.maxHp) throw new Error('生命超过上限');
  if (run.spare.some(CM.isCurse)) throw new Error('箱底里有咒牌');
}

/* 一场战斗。返回 { c, win, turns, hpLoss, enemies, actions }。actions 是和 combat.js 存档一样格式的记录。 */
export function fight(CM, run, opt = {}) {
  const C = CM.CARDS;
  const keys = CM.encounterFor(run);
  const c = CM.newCombat(run, keys, CM.rngFor(run, 'cmb|' + run.act + '|' + run.node.r + '|' + run.node.c));
  c.start();
  const actions = [], hp0 = run.hp;
  const incoming = () => c.alive().reduce((s, e) => { const it = c.intent(e); return s + (it.dmg != null ? it.dmg * (it.hits || 1) : 0); }, 0) + (c.player.st.burn || 0);
  const dmgOf = (k, e) => { const v = c.liveVals(k, e).v; const d = C[k.id]; let n = typeof v.d === 'number' ? v.d * (v.h || 1) : 0; if (k.id === 'thousand') n = c.calcAtk(c.player, e, v.d, {}) * c.energy; if (k.id === 'reel') n = c.calcAtk(c.player, { st: {} }, v.d + (e.st.thread || 0) * v.m, {}); if (d.t === undefined && n) n *= c.alive().length; return n; };
  const blkOf = k => { const v = c.liveVals(k).v; return typeof v.b === 'number' ? v.b + (k.id === 'bell' ? v.b + c.player.block : 0) + (k.id === 'dodge' && c.attacksThisTurn ? v.x : 0) : 0; };
  let safety = 0;
  while (!c.over && c.turn < 80) {
    /* 玩家回合 */
    let plays = 0;
    while (!c.over && plays++ < 40) {
      const need = Math.max(0, incoming() - c.player.block);
      const alive = c.alive();
      const target = alive.slice().sort((a, b) => a.hp + a.block - (b.hp + b.block))[0];
      let best = null, bestS = 0;
      c.hand.forEach((k, i) => {
        const d = C[k.id];
        const t = d.t ? (d.can ? alive.find(e => d.can(c, e, CM.cardVals(k))) : target) : null;
        if (d.t && !t) return;
        if (!c.canPlay(k, t)) return;
        const cost = Math.max(0, CM.cardCost(k));
        let s = 0;
        if (d.type === 'pow') s = c.turn <= 3 ? 30 : 8;
        else if (d.type === 'atk') { const n = t ? dmgOf(k, t) : alive.reduce((a, e) => a + dmgOf(k, e), 0); s = n / Math.max(1, cost) + (t && n >= t.hp + t.block ? 20 : 0); }
        else { const b = blkOf(k); s = (need > 0 ? Math.min(b, need) * 1.3 : b * 0.2) / Math.max(1, cost); if (k.id === 'oil' || k.id === 'flip' || k.id === 'pose' || k.id === 'rummage') s = 6; if (k.id === 'puppet') s = 15; if (k.id === 'glow') s = c.player.hp < c.player.maxHp * 0.6 ? 12 : 0; if (/bind|twine|kindle|stir|dim/.test(k.id)) s = Math.max(s, 5); }
        /* 千手花光所有火：留到最后用剩下的火打；收线等目标身上有线再收 */
        if (k.id === 'thousand') s = t && dmgOf(k, t) >= t.hp + t.block ? 40 : c.hand.length === 1 || c.hand.every(x => x === k || !c.canPlay(x, null) && !C[x.id].t) ? 3 : 0.5;
        if (k.id === 'reel' && t && (t.st.thread || 0) < 2 && dmgOf(k, t) < t.hp + t.block) s = Math.min(s, 1);
        if (cost === 0 && k.id !== 'thousand') s += 2;
        if (s > bestS) { bestS = s; best = { i, t }; }
      });
      if (!best) break;
      const ti = best.t ? c.enemies.indexOf(best.t) : -1;
      if (!c.play(best.i, best.t)) throw new Error('canPlay 说能打，play 却没打出去：' + c.hand[best.i].id);
      actions.push([best.i, ti]);
      c.fx.length = 0;
    }
    if (c.over) break;
    c.endTurn(); actions.push('e');
    for (const e of c.enemies.slice()) { if (c.over) break; if (e.dead) continue; c.enemyStep(e); }
    if (!c.over) c.startTurn();
    c.fx.length = 0;
    if (++safety > 200) break;
  }
  if (!c.over) { c.over = 'lose'; c.player.hp = 0; }
  return { c, act: run.act, type: run.node.type, enemies: keys.join('+'), win: c.over === 'win', turns: c.turn, hpLoss: hp0 - Math.max(0, c.player.hp), actions, stalled: c.turn >= 80 };
}
