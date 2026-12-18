/* 《长明》规则引擎：随机数、地图、战斗、奖励。不碰 DOM，可在 node 里跑。 */
(function (root) {
  const CM = (root.CM = root.CM || {});
  const { CARDS, RELICS, ENEMIES, ACTS, EVENTS } = CM;

  /* ---------- 随机数（可由种子复现） ---------- */
  function hash(s) { let h = 2166136261; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return h >>> 0; }
  class Rng {
    constructor(seed) { this.s = seed >>> 0; }
    next() { let a = (this.s = (this.s + 0x6d2b79f5) | 0); let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }
    int(n) { return Math.floor(this.next() * n); }
    range(a, b) { return a + this.int(b - a + 1); }
    pick(a) { return a[this.int(a.length)]; }
    shuffle(a) { for (let i = a.length - 1; i > 0; i--) { const j = this.int(i + 1); [a[i], a[j]] = [a[j], a[i]]; } return a; }
  }
  CM.Rng = Rng; CM.hash = hash;
  CM.rngFor = (run, tag) => new Rng(hash(run.seed + '|' + tag));
  CM.randomSeed = () => { const a = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; let s = ''; for (let i = 0; i < 6; i++) s += a[Math.floor(Math.random() * a.length)]; return s; };

  /* ---------- 一局 ---------- */
  CM.newRun = ({ seed, mode = 'solo', len = 3 }) => ({
    v: 2, seed, mode, len, hp: 75, maxHp: 75, gold: 60,
    deck: CM.START_DECK.map(id => ({ id, up: 0 })), spare: [], relics: ['wick'],
    act: 0, pos: null, path: [], floor: 0, phase: 'map', node: null,
    stats: { kills: 0, elites: 0, bosses: 0, turns: 0, fights: 0 },
    removeCost: 75, evSeen: [], over: null, boosTaken: 0, ms: 0,
  });
  CM.has = (run, id) => run.relics.indexOf(id) >= 0;
  CM.score = run => run.floor * 10 + run.stats.elites * 40 + run.stats.bosses * 120 + Math.floor(run.gold / 5) + (run.over === 'won' ? 300 + run.hp * 2 : 0);

  /* ---------- 地图 ---------- */
  const ROWS = 8, COLS = 4;
  CM.MAP = { ROWS, COLS };
  CM.genMap = (seed, act) => {
    const rng = new Rng(hash(seed + '|map|' + act));
    const g = []; for (let r = 0; r < ROWS; r++) g.push(new Array(COLS).fill(null));
    const node = (r, c) => g[r][c] || (g[r][c] = { r, c, type: 'fight', next: [] });
    let first = -1;
    for (let p = 0; p < 5; p++) {
      let c = rng.int(COLS);
      if (p === 1) while (c === first) c = rng.int(COLS);
      if (p === 0) first = c;
      for (let r = 0; r < ROWS; r++) {
        const n = node(r, c);
        if (r === ROWS - 1) break;
        let opts = [c - 1, c, c + 1].filter(x => x >= 0 && x < COLS);
        opts = opts.filter(x => {
          if (x === c + 1 && g[r][c + 1] && g[r][c + 1].next.indexOf(c) >= 0) return false;
          if (x === c - 1 && g[r][c - 1] && g[r][c - 1].next.indexOf(c) >= 0) return false;
          return true;
        });
        const nc = opts.length ? rng.pick(opts) : c;
        if (n.next.indexOf(nc) < 0) n.next.push(nc);
        c = nc;
      }
    }
    const all = [];
    for (let r = 0; r < ROWS; r++) for (let c = 0; c < COLS; c++) {
      const n = g[r][c]; if (!n) continue; n.next.sort(); all.push(n);
      if (r === 0) n.type = 'fight';
      else if (r === ROWS - 1) n.type = 'rest';
      else if (r === 4) n.type = 'chest';
      else {
        const w = [['fight', 48], ['event', 24]];
        if (r >= 2) w.push(['elite', 11]);
        if (r >= 2 && r <= 5) w.push(['rest', 8]);
        if (r >= 1) w.push(['shop', 9]);
        let tot = 0; w.forEach(x => (tot += x[1])); let x = rng.next() * tot;
        for (const [t, k] of w) { if ((x -= k) < 0) { n.type = t; break; } }
      }
    }
    const ensure = type => {
      if (all.some(n => n.type === type)) return;
      const cand = all.filter(n => n.type === 'fight' && n.r >= 2 && n.r <= 6 && n.r !== 4);
      if (cand.length) rng.pick(cand).type = type;
    };
    ensure('shop'); ensure('elite');
    return { rows: g, boss: { r: ROWS, c: -1, type: 'boss', next: [] } };
  };
  /* 现在能走到哪些节点 */
  CM.reachable = (run, map) => {
    if (!run.pos) return map.rows[0].filter(Boolean);
    if (run.pos.r === ROWS) return [];
    if (run.pos.r === ROWS - 1) return [map.boss];
    const cur = map.rows[run.pos.r][run.pos.c];
    return cur.next.map(c => map.rows[run.pos.r + 1][c]);
  };
  CM.enterNode = (run, n) => {
    run.pos = { r: n.r, c: n.c }; run.path.push(n.r + '-' + n.c); run.floor++;
    run.phase = 'node'; run.node = { type: n.type, r: n.r, c: n.c };
  };
  const tag = (run, what) => what + '|' + run.act + '|' + run.node.r + '|' + run.node.c;

  CM.encounterFor = run => {
    const A = ACTS[run.act], rng = CM.rngFor(run, tag(run, 'enc')), t = run.node.type;
    if (t === 'boss') return A.boss.slice();
    if (t === 'elite') return rng.pick(A.elite).slice();
    return rng.pick(run.node.r < 2 ? A.easy : A.norm).slice();
  };

  /* ---------- 牌、行头的增减 ---------- */
  /* 牌组永远是 30 张上台的牌；新得到的牌先进箱底（run.spare），要上台就得换下一张。 */
  CM.DECK_SIZE = 30;
  CM.isCurse = k => CARDS[k.id].type === 'cur';
  CM.addCard = (run, id, up = 0) => { const k = { id, up }; run.spare.push(k); return k; };
  /* 箱底的 a 上台，牌组里的 b 下去。咒牌换不下去。 */
  CM.swapCards = (run, a, b) => {
    const i = run.spare.indexOf(a), j = run.deck.indexOf(b);
    if (i < 0 || j < 0 || CM.isCurse(b)) return false;
    run.spare[i] = b; run.deck[j] = a; return true;
  };
  /* 咒牌不进箱底，直接缠进牌组：挤掉 out（没指定就挤掉第一张最普通的牌）。 */
  CM.weakest = run => {
    const rank = k => (CM.isCurse(k) ? 99 : 0) + ({ s: 0, c: 2, u: 4, r: 6 }[CARDS[k.id].rar] || 0) + (k.up ? 1 : 0);
    return run.deck.slice().sort((a, b) => rank(a) - rank(b))[0];
  };
  CM.forceIn = (run, k, out) => {
    const i = run.spare.indexOf(k); if (i < 0) return false;
    if (!out || run.deck.indexOf(out) < 0 || CM.isCurse(out)) out = CM.weakest(run);
    run.spare[i] = out; run.deck[run.deck.indexOf(out)] = k; return true;
  };
  /* 解咒：拿掉牌组里的 k，空位用箱底的 fill 补；箱底没有能补的就补一张一刀。 */
  CM.dropCard = (run, k, fill) => {
    const j = run.deck.indexOf(k); if (j < 0) return false;
    const i = fill ? run.spare.indexOf(fill) : -1;
    if (i >= 0) { run.deck[j] = fill; run.spare.splice(i, 1); } else run.deck[j] = { id: 'strike', up: 0 };
    return true;
  };
  /* 旧存档或中途断掉的局：把牌组补齐、裁齐到 30 张，箱底里不留咒牌。 */
  CM.fixRun = run => {
    if (!run.spare) run.spare = [];
    while (run.deck.length > CM.DECK_SIZE) { let i = run.deck.length - 1; while (i > 0 && CM.isCurse(run.deck[i])) i--; run.spare.push(run.deck.splice(i, 1)[0]); }
    while (run.deck.length < CM.DECK_SIZE) {
      const i = run.spare.findIndex(k => !CM.isCurse(k));
      if (i >= 0) run.deck.push(run.spare.splice(i, 1)[0]); else run.deck.push({ id: run.deck.length % 2 ? 'guard' : 'strike', up: 0 });
    }
    run.spare.filter(CM.isCurse).forEach(k => CM.forceIn(run, k));
    return run;
  };
  CM.gainRelic = (run, id) => {
    if (CM.has(run, id)) return;
    run.relics.push(id);
    if (id === 'ginseng') { run.maxHp += 10; run.hp += 10; }
    if (id === 'patched') { run.maxHp += 12; run.hp += 12; }
  };
  CM.heal = (run, n) => { const b = run.hp; run.hp = Math.min(run.maxHp, run.hp + n); return run.hp - b; };
  CM.relicPool = (run, rar) => Object.keys(RELICS).filter(id => RELICS[id].rar === rar && !CM.has(run, id));
  CM.randomRelic = (run, rng) => { const p = CM.relicPool(run, 'c'); return p.length ? rng.pick(p) : null; };
  CM.restHeal = run => Math.ceil(run.maxHp * 0.3) + (CM.has(run, 'teapot') ? 15 : 0);

  const poolBy = rar => Object.keys(CARDS).filter(id => CARDS[id].rar === rar);
  const POOL = { c: poolBy('c'), u: poolBy('u'), r: poolBy('r') };
  CM.POOL = POOL;
  function rollCards(run, rng, n, odds) {
    const out = [];
    let guard = 0;
    while (out.length < n && guard++ < 200) {
      const x = rng.next(); const rar = x < odds[0] ? 'c' : x < odds[0] + odds[1] ? 'u' : 'r';
      const id = rng.pick(POOL[rar]);
      if (out.some(k => k.id === id)) continue;
      const up = CARDS[id].u && rng.next() < [0, 0.15, 0.3][run.act] ? 1 : 0;
      out.push({ id, up });
    }
    return out;
  }
  CM.rewardFor = run => {
    const rng = CM.rngFor(run, tag(run, 'rew')), t = run.node.type;
    const rw = { gold: 0, cards: [], relic: null, bossRelics: null };
    if (t === 'chest') { rw.gold = rng.range(25, 40); rw.relic = CM.randomRelic(run, rng); return rw; }
    rw.gold = t === 'boss' ? rng.range(90, 100) : t === 'elite' ? rng.range(30, 40) : rng.range(12, 20);
    if (CM.has(run, 'coins')) rw.gold = Math.round(rw.gold * 1.3);
    rw.cards = rollCards(run, rng, 3, t === 'boss' ? [0, 0, 1] : t === 'elite' ? [0.45, 0.4, 0.15] : [0.6, 0.33, 0.07]);
    if (t === 'elite') rw.relic = CM.randomRelic(run, rng);
    if (t === 'boss' && run.act < run.len - 1) rw.bossRelics = rng.shuffle(CM.relicPool(run, 'b')).slice(0, 3);
    return rw;
  };
  CM.shopFor = run => {
    const rng = CM.rngFor(run, tag(run, 'shop'));
    const cards = rollCards(run, rng, 5, [0.5, 0.37, 0.13]).map(k => {
      const r = CARDS[k.id].rar; const base = r === 'c' ? rng.range(45, 55) : r === 'u' ? rng.range(70, 85) : rng.range(130, 150);
      return { id: k.id, up: k.up, price: base + (k.up ? 20 : 0) };
    });
    const pool = rng.shuffle(CM.relicPool(run, 'c')).slice(0, 2);
    return { cards, relics: pool.map(id => ({ id, price: rng.range(140, 170) })) };
  };
  CM.price = (run, p) => (CM.has(run, 'ledger') ? Math.round(p * 0.8) : p);
  CM.eventFor = run => {
    const rng = CM.rngFor(run, tag(run, 'ev'));
    let pool = EVENTS.filter(e => run.evSeen.indexOf(e.id) < 0);
    if (!pool.length) pool = EVENTS;
    return rng.pick(pool);
  };
  /* 执行奇遇的结果。能立刻结算的直接改 run，需要玩家挑牌的放进 pending 交给界面。 */
  CM.runOps = (run, ops, rng) => {
    const log = [], pending = [];
    const go = list => list.forEach(([k, a]) => {
      if (k === 'heal') log.push('回复 ' + CM.heal(run, a) + ' 点生命');
      else if (k === 'hp') { run.hp = Math.max(1, run.hp + a); log.push('失去 ' + -a + ' 点生命'); }
      else if (k === 'maxhp') { run.maxHp = Math.max(1, run.maxHp + a); if (a > 0) run.hp += a; run.hp = Math.min(run.hp, run.maxHp); log.push('最大生命 ' + (a > 0 ? '+' : '') + a); }
      else if (k === 'gold') { run.gold = Math.max(0, run.gold + a); log.push((a > 0 ? '得到 ' : '花掉 ') + Math.abs(a) + ' 铜钱'); }
      else if (k === 'relic') { const id = CM.randomRelic(run, rng); if (id) { CM.gainRelic(run, id); log.push('得到行头「' + RELICS[id].name + '」'); } else { run.gold += 50; log.push('得到 50 铜钱'); } }
      else if (k === 'card') { const nk = CM.addCard(run, a), cur = CM.isCurse(nk); pending.push({ k: 'gain', card: nk, forced: cur }); log.push(cur ? '「' + CARDS[a].name + '」缠进了牌组' : '得到「' + CARDS[a].name + '」'); }
      else if (k === 'upRandom') { for (let i = 0; i < a; i++) { const c = run.deck.filter(CM.canUpgrade); if (!c.length) break; const k2 = rng.pick(c); k2.up = 1; log.push('「' + CARDS[k2.id].name + '」升级了'); } }
      else if (k === 'gamble') { if (rng.next() < a.p) go(a.win); else go(a.lose); }
      else if (k === 'remove' || k === 'upgrade') pending.push({ k });
      else if (k === 'rare') pending.push({ k, cards: rng.shuffle(POOL.r.slice()).slice(0, 3).map(id => ({ id, up: 0 })) });
    });
    go(ops);
    return { log, pending };
  };

  /* ---------- 战斗 ---------- */
  class Combat {
    constructor(run, keys, rng) {
      this.run = run; this.rng = rng; this.turn = 0; this.over = null; this.fx = []; this.uid = 1;
      this.player = { isPlayer: true, hp: run.hp, maxHp: run.maxHp, block: 0, st: {} };
      this.enemies = []; keys.forEach(k => this.spawn(k));
      this.drawPile = rng.shuffle(run.deck.map(k => ({ id: k.id, up: k.up, uid: this.uid++ })));
      this.hand = []; this.exh = [];
      this.maxEnergy = 3 + (CM.has(run, 'lampstand') ? 1 : 0) + (CM.has(run, 'mask') ? 1 : 0);
      this.energy = 0; this.cardsThisTurn = 0; this.attacksThisTurn = 0; this.atkCount = 0;
      this.firstHpLoss = true; this.zeroPlayed = false; this.doubleUsed = false; this.phase = 'player';
    }
    has(id) { return CM.has(this.run, id); }
    alive() { return this.enemies.filter(e => !e.dead); }
    spawn(key) {
      const def = ENEMIES[key];
      const hp = this.rng.range(def.hp[0], def.hp[1]);
      const e = { uid: this.uid++, key, def, name: def.name, hp, maxHp: hp, block: 0, st: {}, turn: 0, off: def.boss || def.elite ? 0 : this.rng.int(6), dead: false };
      if (def.init) def.init(e);
      e.move = def.ai(e, this);
      this.enemies.push(e);
      return e;
    }
    summon(key) { const e = this.spawn(key); this.fx.push({ t: 'summon', who: e }); }
    start() {
      const p = this.player;
      if (this.has('mirror')) p.block += 10;
      if (this.has('tassel')) p.st.might = (p.st.might || 0) + 1;
      if (this.has('cape')) p.st.poise = (p.st.poise || 0) + 1;
      if (this.has('knife')) this.applyAll('thread', 2);
      if (this.has('flint')) this.applyAll('burn', 3);
      if (this.has('lampstand')) { this.addCard('ash', 'draw'); this.addCard('ash', 'draw'); }
      this.fx.length = 0;
      this.startTurn();
    }
    startTurn() {
      if (this.over) return;
      const p = this.player, s = p.st;
      /* 灼：等对手这一回合全演完才烧。先烧敌人身上的，下面再烧你身上的 */
      if (this.turn > 0) for (const e of this.enemies.slice()) {
        if (e.dead || !(e.st.burn > 0)) continue;
        const n = e.st.burn; if (!s.wildfire) e.st.burn--;
        this.fx.push({ t: 'burn', who: e, n }); this.loseHp(e, n);
        if (this.over) return;
      }
      this.turn++; this.run.stats.turns++; this.phase = 'player'; this.ending = false;
      if (this.turn > 1) p.block = 0;
      this.energy = Math.max(0, this.maxEnergy + (this.turn === 1 && this.has('oilpot') ? 1 : 0) + (s.everlamp || 0) + (s.nextEnergy || 0) - (s.drain || 0));
      if (s.drain) this.fx.push({ t: 'note', text: '灯暗了，少 ' + s.drain + ' 点火' });
      s.nextEnergy = 0; s.drain = 0;
      this.cardsThisTurn = 0; this.attacksThisTurn = 0; this.doubleUsed = false; this.zeroPlayed = false;
      this.fx.push({ t: 'turn', n: this.turn });
      if (s.burn > 0) { const n = s.burn; s.burn--; this.fx.push({ t: 'burn', who: p, n }); this.loseHp(p, n); if (this.over) return; }
      if (s.snuff) this.applyAll('burn', s.snuff);
      const wake = this.turn === 3 && this.has('gavel');
      if (wake) { this.fx.push({ t: 'note', text: '醒木' }); this.shuffleDeck(); }
      this.drawCards(5 + (this.turn === 1 && this.has('gong') ? 2 : 0) + (this.has('patched') ? 1 : 0) + (wake ? 2 : 0));
    }
    /* —— 玩家动作 —— */
    canPlay(k, t) {
      if (this.over || this.phase !== 'player') return false;
      const def = CARDS[k.id], cost = CM.cardCost(k), v = CM.cardVals(k);
      if (cost === -2) return false;
      if (cost > this.energy) return false;
      if (def.canAny && !def.canAny(this, v)) return false;
      if (t && def.can && !def.can(this, t, v)) return false;
      return true;
    }
    play(i, t) {
      const k = this.hand[i]; if (!k) return false;
      const def = CARDS[k.id];
      if (def.t && (!t || t.dead)) return false;
      if (!this.canPlay(k, def.t ? t : null)) return false;
      const cost = CM.cardCost(k), v = CM.cardVals(k);
      let x = 0; if (cost === -1) { x = this.energy; this.energy = 0; } else this.energy -= cost;
      this.hand.splice(i, 1);
      this.fx.push({ t: 'play', card: k, target: t || null });
      const firstAtk = def.type === 'atk' && this.attacksThisTurn === 0;
      def.fx(this, t, v, k, x);
      if (def.type === 'atk') {
        this.attacksThisTurn++; this.atkCount++;
        if (this.has('clapper') && this.atkCount % 3 === 0) this.block(4, { raw: 1 });
        if (firstAtk && this.player.st.double && !this.doubleUsed && !this.over) {
          this.doubleUsed = true;
          let t2 = t;
          if (def.t && (!t2 || t2.dead)) t2 = this.alive().length ? this.rng.pick(this.alive()) : null;
          if (!def.t || t2) { this.fx.push({ t: 'note', text: '影分身' }); def.fx(this, t2, v, k, x); }
        }
      }
      this.cardsThisTurn++;
      if (cost === 0 && this.has('whistle') && !this.zeroPlayed) { this.zeroPlayed = true; this.drawCards(1); }
      if (this.player.st.rhythm && this.cardsThisTurn === 3) { this.drawCards(this.player.st.rhythm); this.gainEnergy(this.player.st.rhythm); }
      if (def.type === 'pow') { /* 功：留在场上，不回牌库 */ }
      else if (def.exh) this.exhaust(k);
      else this.toBottom(k);
      return true;
    }
    endTurn() {
      if (this.over || this.phase !== 'player') return;
      const p = this.player, s = p.st;
      this.ending = true;
      if (s.anchor) this.block(s.anchor, { raw: 1 });
      if (this.has('sleeve') && p.block === 0) this.block(5, { raw: 1 });
      const hand = this.hand; this.hand = [];
      for (const k of hand) {
        if (k.id === 'boo') { this.fx.push({ t: 'note', text: '倒彩' }); this.loseHp(p, 2); this.fx.push({ t: 'dmg', who: p, n: 2, blocked: 0 }); }
        if (CARDS[k.id].eth) this.exhaust(k); else this.toBottom(k);
        if (this.over) return;
      }
      s.mightTemp = 0;
      ['expose', 'weary', 'fright'].forEach(key => { if (s[key] > 0) s[key]--; });
      this.phase = 'enemy';
    }
    /* —— 敌人回合：界面一个一个调用，好插动画 —— */
    enemyStep(e) {
      if (e.dead || this.over) return;
      e.block = 0;
      if (e.st.stun > 0) { e.st.stun = 0; this.fx.push({ t: 'note', who: e, text: '眩晕' }); }
      else { const m = e.def.moves[e.move]; this.fx.push({ t: 'move', who: e, name: m.name, it: m.it }); m.fn(this, e); }
      if (this.over) return;
      ['expose', 'weary'].forEach(key => { if (e.st[key] > 0) e.st[key]--; });
      e.turn++; e.move = e.def.ai(e, this);
    }
    intent(e) {
      if (e.st.stun > 0) return { it: 'stun', name: '眩晕' };
      const m = e.def.moves[e.move];
      const o = { it: m.it, name: m.name, mix: m.mix || 0 };
      if (m.d) { o.dmg = this.calcAtk(e, this.player, m.d, {}); o.hits = m.h || 1; }
      return o;
    }
    /* 牌面上该写的数：把你身上的气势、乏力、身段、怯场算进去；台上只剩一个对手时，连它身上的牵丝、破绽也算。
       只改显示，不动结算。diff 记每个数比原来高了还是低了 */
    liveVals(k, tgt) {
      const d = CM.CARDS[k.id], v = Object.assign({}, CM.cardVals(k)), s = this.player.st, out = { v, diff: {} };
      const al = this.alive(), t = tgt || (al.length === 1 ? al[0] : null);
      const put = (key, n) => { if (n !== v[key]) { out.diff[key] = n > v[key] ? 1 : -1; v[key] = n; } };
      if (d.type === 'atk' && typeof v.d === 'number') {
        const tt = { st: t ? Object.assign({}, t.st) : {} };
        if (k.id === 'reel') tt.st.thread = 0;
        const scaled = s.weary > 0 || tt.st.expose > 0;   // 这两张牌的加成是后算的，有乘除时牌面只写得出大概，干脆不改
        if (!((k.id === 'reel' || k.id === 'canter') && scaled)) put('d', this.calcAtk(this.player, tt, v.d, k.id === 'heft' ? { mightMul: 3 } : {}));
      }
      const blk = key => { if (typeof v[key] !== 'number') return; let n = v[key] + (s.poise || 0); if (s.fright > 0) n = Math.floor(n * 0.75); put(key, Math.max(0, n)); };
      if (k.id !== 'swallow' && k.id !== 'muddle') blk('b');
      if (k.id === 'dodge') blk('x');
      return out;
    }
    /* —— 伤害与状态 —— */
    calcAtk(src, tgt, base, opt) {
      const mul = (opt && opt.mightMul) || 1;
      let d = base + ((src.st.might || 0) + (src.st.mightTemp || 0)) * mul;
      if (src.isPlayer) { if (this.has('redmask') && src.hp <= src.maxHp / 2) d += 3; d += tgt.st.thread || 0; }
      if (src.st.weary > 0) d = Math.floor(d * 0.75);
      if (tgt.st.expose > 0) d = Math.floor(d * 1.5);
      return Math.max(0, d);
    }
    hit(t, base, hits = 1, opt) {
      for (let i = 0; i < hits; i++) {
        if (!t || t.dead || this.over) break;
        this.dealDamage(t, this.calcAtk(this.player, t, base, opt), { atk: 1, src: this.player });
      }
    }
    hitAll(base, hits = 1) { this.alive().forEach(e => this.hit(e, base, hits)); }
    dealDamage(tgt, n, opt = {}) {
      const blocked = Math.min(tgt.block, n); tgt.block -= blocked;
      let loss = n - blocked;
      if (loss > 0) loss = this.loseHp(tgt, loss);
      this.fx.push({ t: 'dmg', who: tgt, n: loss, blocked });
      if (opt.atk && tgt.st.thorns > 0 && opt.src && !opt.src.dead && !this.over) this.dealDamage(opt.src, tgt.st.thorns, {});
    }
    loseHp(tgt, n) {
      if (tgt.isPlayer) { if (this.firstHpLoss && this.has('whitemask') && n > 1) { n = 1; this.fx.push({ t: 'note', text: '白脸谱' }); } this.firstHpLoss = false; }
      tgt.hp -= n;
      if (tgt.hp <= 0) { tgt.hp = 0; this.die(tgt); }
      return n;
    }
    die(e) {
      if (e.isPlayer) { this.over = 'lose'; return; }
      if (e.dead) return;
      e.dead = true; e.block = 0; this.run.stats.kills++;
      this.fx.push({ t: 'die', who: e });
      if (e.def.boss) this.enemies.forEach(x => { if (!x.dead) { x.dead = true; x.hp = 0; this.fx.push({ t: 'die', who: x }); } });
      if (!this.alive().length) { this.over = 'win'; return; }
      if (e.def.deathBurn) this.pApply('burn', e.def.deathBurn);
      /* 线轴：在你的回合外倒下的（回合开始被灼烧死、回合结束焚牌时被余烬打死），火留到你下个回合，免得回合开始重算火时被盖掉 */
      if (this.has('spool')) { this.drawCards(1); if (this.phase === 'player' && !this.ending) this.gainEnergy(1); else this.pApply('nextEnergy', 1); }
    }
    block(n, opt = {}) {
      const s = this.player.st;
      if (!opt.raw) { n += s.poise || 0; if (s.fright > 0) n = Math.floor(n * 0.75); }
      n = Math.max(0, n); this.player.block += n;
      if (n > 0) this.fx.push({ t: 'block', who: this.player, n });
    }
    apply(t, key, n) {
      if (!t || t.dead || n <= 0) return;
      if (key === 'thread') { if (this.player.st.weaver) n += this.player.st.weaver; if (this.has('goldthread')) n *= 2; }
      if (key === 'expose' && this.has('needle')) n += 1;
      t.st[key] = (t.st[key] || 0) + n;
      this.fx.push({ t: 'st', who: t, key, n });
    }
    applyAll(key, n) { this.alive().forEach(e => this.apply(e, key, n)); }
    self(key, n) { const s = this.player.st; s[key] = (s[key] || 0) + n; this.fx.push({ t: 'st', who: this.player, key, n }); }
    pApply(key, n) { const s = this.player.st; s[key] = (s[key] || 0) + n; this.fx.push({ t: 'st', who: this.player, key, n }); }
    heal(n) { const p = this.player; const b = p.hp; p.hp = Math.min(p.maxHp, p.hp + n); this.fx.push({ t: 'heal', who: p, n: p.hp - b }); }
    gainEnergy(n) { this.energy += n; this.fx.push({ t: 'energy', n }); }
    drawCards(n) {
      for (let i = 0; i < n; i++) {
        if (this.hand.length >= 10) break;
        if (!this.drawPile.length) break;
        this.hand.push(this.drawPile.pop());
      }
    }
    draw(n) { this.drawCards(n); }
    /* 牌库只有一摞：drawPile 的末尾是最上面，开头是最底下。用过的牌按顺序塞回最底下，位置是明的（known）。 */
    toBottom(k) { k.known = 1; this.drawPile.unshift(k); }
    /* 把最底下那张拿回手里（刚塞回去的那张）。 */
    drawBottom() { if (this.drawPile.length && this.hand.length < 10) { const k = this.drawPile.shift(); k.known = 0; this.hand.push(k); return k; } return null; }
    /* 打乱牌库：记住的顺序全部作废。 */
    shuffleDeck() {
      this.rng.shuffle(this.drawPile); this.drawPile.forEach(k => { k.known = 0; });
      this.fx.push({ t: 'shuffle' });
      if (this.over) return;
      const s = this.player.st;
      if (s.muddle) { this.block(s.muddle, { raw: 1 }); this.drawCards(1); }
      if (this.has('lots')) this.drawCards(1);
    }
    exhaust(k) {
      this.exh.push(k); this.fx.push({ t: 'exh', card: k });
      const n = this.player.st.cinder;
      if (n && this.alive().length && !this.over) this.dealDamage(this.rng.pick(this.alive()), n, {});
    }
    exhaustFromHand(fn) {
      const keep = [], out = [];
      this.hand.forEach(k => (fn(k) ? out : keep).push(k));
      this.hand = keep; out.forEach(k => this.exhaust(k));
      return out.length;
    }
    addCard(id, pile) {
      const k = { id, up: 0, uid: this.uid++ };
      if (pile === 'draw') this.drawPile.splice(this.rng.int(this.drawPile.length + 1), 0, k);
      else if (pile === 'hand' && this.hand.length < 10) this.hand.push(k);
      else { pile = 'bottom'; this.toBottom(k); }
      this.fx.push({ t: 'add', card: k, pile });
    }
    note(text) { this.fx.push({ t: 'note', text }); }
    /* —— 敌人用 —— */
    eAttack(e, d, h = 1) { for (let i = 0; i < h; i++) { if (this.over || e.dead) break; this.dealDamage(this.player, this.calcAtk(e, this.player, d, {}), { atk: 1, src: e }); } }
    eBlock(e, n) { e.block += n; this.fx.push({ t: 'block', who: e, n }); }
    eBlockAll(n) { this.alive().forEach(e => this.eBlock(e, n)); }
    eBuff(e, key, n) { e.st[key] = (e.st[key] || 0) + n; this.fx.push({ t: 'st', who: e, key, n }); }
    eHeal(e, n) { const b = e.hp; e.hp = Math.min(e.maxHp, e.hp + n); this.fx.push({ t: 'heal', who: e, n: e.hp - b }); }
  }
  CM.Combat = Combat;
  CM.newCombat = (run, keys, rng) => new Combat(run, keys, rng);
  CM.finishCombat = (run, c) => {
    run.hp = Math.max(0, c.player.hp); run.stats.fights++;
    if (c.over === 'win') {
      if (CM.has(run, 'wick')) CM.heal(run, 5);
      if (run.node.type === 'elite') run.stats.elites++;
      if (run.node.type === 'boss') run.stats.bosses++;
    } else run.over = 'dead';
  };
  /* 首领之后：进下一折，或者通关 */
  CM.afterBoss = run => {
    if (run.act >= run.len - 1) { run.over = 'won'; return false; }
    run.act++; run.pos = null; run.path = []; CM.heal(run, Math.ceil(run.maxHp * 0.4));
    return true;
  };
})(typeof window !== 'undefined' ? window : globalThis);
