/* 铜板来路的总账：用真的规则（rules/）一个动作一个动作地演，算一个认真玩的人一天最多能拿多少铜板。
   跑法：node tools/zv-coins.mjs            （现在的规则）
         OLD=1 node tools/zv-coins.mjs      （收购站不降价时：拿来比前后）
   假设：体力不挡任何事；棉花四季能种；手快——收一格 0.4 秒、种 / 浇一格 0.18 秒、采一处连走路 2.2 秒、
   打一只怪连走路 4 秒、钓一竿 = 甩竿 1.5 秒 + 等咬钩 + 小游戏 4 秒（打得不错，quality 0.8）。 */
import * as R from '../games/zhapiville/src/rules/index.js';
import { CONTENT as C } from '../games/zhapiville/src/data/content.js';
import { stationSum } from '../games/zhapiville/src/data/shop.js';
const OLD = !!process.env.OLD;
C.CROPS.cotton.seasons = ['spring', 'summer', 'autumn', 'winter'];
const H = 3600e3;
/* 每一季的第二天早上 4:00（一季 7 天） */
const day0 = (s) => { let t = Date.UTC(2027, 0, 1, 20); while (R.season(t) !== s || R.season(t - 86400e3) !== s) t += 86400e3; return t; };
const ALL = Object.keys(C.CRAFT_KINDS);
function hero(now, crafts, stars) {
  let s = R.newState({ uid: 'u' + stars, name: '算账', now: now - 5 * 86400e3 });
  s.trial = null; s.xp = 60000; s.crafts = crafts.slice(0, 2); s.learned = crafts.slice(2); for (const k of crafts) if (stars) s.craftUp[k] = stars;
  s.coins = 1e6; s.inv = { kit2: 1, kit3: 1, rod2: 1, hoe2: 1, can2: 1, sword_gold: 1 };
  for (let y = 0; y < 6; y++) for (let x = 0; x < 8; x++) s.plot.cells[x + ',' + y] = { tilled: true, wetUntil: 0, crop: null };
  return s;
}
const GEAR = new Set(['kit2', 'kit3', 'rod2', 'hoe2', 'can2', 'sword_gold']);
class Day {
  constructor(season, { crafts = ALL, stars = 1 } = {}) { this.t = this.t0 = day0(season); this.s = hero(this.t, crafts, stars); this.start = this.s.coins; this.season = season; this.log = {}; }
  do(a, sec = 0) { this.t += sec * 1000; this.s.stamina = 100; this.s.staminaDay = R.dayIndex(this.t); const r = R.apply(this.s, a, this.t); if (r.ok) this.s = r.state; return r; }
  get coins() { return this.s.coins - this.start; }
  spent(name, fn) { const c = this.s.coins; fn(); this.log[name] = (this.log[name] || 0) + this.s.coins - c; }
  sell(name, only) {
    this.spent(name, () => { for (const [id, n] of Object.entries(this.s.inv)) {
      if (GEAR.has(id) || !C.ITEMS[id].sell || C.ITEMS[id].cat === 'seed' || (only && !only(id))) continue;
      if (OLD) { this.s.coins += C.ITEMS[id].sell * n; delete this.s.inv[id]; } else this.do({ type: 'station_sell', item: id, n }, 0.5);
    } });
  }
  /* 一整块地：能收的收、空的种上、浇水。crops 是各格种什么（轮着来） */
  farm(crops) {
    const now0 = this.t; let any = false;
    this.spent('种子', () => { for (let i = 0; i < 48; i++) {
      const x = i % 8, y = (i / 8) | 0; let v = R.cellView(this.s, x, y, this.t);
      if (v.crop && v.crop.ripe) { this.do({ type: 'harvest', x, y }, 0.4); v = R.cellView(this.s, x, y, this.t); any = true; }
      if (!v.crop) { const id = 'seed_' + crops[i % crops.length]; if (!(this.s.inv[id] > 0)) { const r = this.do({ type: 'shop_buy', item: id, n: 10 }, 0.1); if (!r.ok) throw new Error(id + JSON.stringify(r.error)); } this.do({ type: 'plant', x, y, seed: id }, 0.18); any = true; }
      v = R.cellView(this.s, x, y, this.t); if (!v.wet) { this.do({ type: 'water', x, y }, 0.18); }
    } });
    return any && this.t > now0;
  }
  fish(until, spot) {
    let n = 0;
    while (this.t < until) {
      this.do({ type: 'fish_start', spot: spot || (n & 1 ? 'pond' : 'river') }, 1.5); const f = this.s.fishing; if (!f) throw new Error('没甩出去');
      this.t = f.biteAt + 4000; this.do({ type: 'fish_finish', token: f.token, quality: 0.8 }); n++;
    }
    return n;
  }
  gather(lv) { let n = 0; for (const id of R.allNodes(lv)) if (R.nodeView(this.s, id, this.t).ready && this.do({ type: 'gather', node: id }, 2.2).ok) n++; return n; }
  hunt() { let n = 0; for (const lv of [1, 2, 3]) for (const id of R.allMobs(lv)) if (R.huntQuota(this.s, this.t).used < C.HUNT.daily && this.do({ type: 'hunt', mob: id }, 4).ok) n++; return n; }
  /* 做菜、打家具：原料够就做，只做“原料单卖更亏”的 */
  make() {
    const worth = (id, n) => (OLD ? C.ITEMS[id].sell * n : stationSum(id, 0, n));
    for (let pass = 0; pass < 2; pass++) for (const [kind, table, act] of [['cook', C.RECIPES, 'cook'], ['craft', C.CRAFTS, 'craft']]) for (const id of Object.keys(table)) {
      const out = kind === 'cook' ? id : table[id].out.id; if (GEAR.has(out) || !(C.ITEMS[out].sell > 0)) continue;
      for (let k = 0; k < 400; k++) {
        const r = this.do({ type: act, recipe: id, n: 1 }); if (!r.ok) break;
        if (worth(out, (this.s.inv[out] || 0)) - worth(out, (this.s.inv[out] || 1) - 1) < table[id].in.reduce((a, q) => a + (q.id ? (OLD ? C.ITEMS[q.id].sell : stationSum(q.id, this.s.inv[q.id] || 0, 1)) * q.n : 20), 0)) break;
      }
    }
  }
}
const fmt = (n) => Math.round(n).toLocaleString('en-US');

/* 一样一样单独算：别的都不干，只干这一件 */
function solo(season, hours) {
  const out = {};
  const run = (name, fn, o) => { const d = new Day(season, o); fn(d, d.t0 + hours * H); d.sell('卖'); out[name] = d.coins; };
  run('钓鱼', (d, end) => { d.fish(end); });
  run('萝卜连着种', (d, end) => { while (d.t < end) { d.farm(['turnip']); d.t += 20000; } });
  const best = season === 'autumn' ? ['pumpkin', 'corn', 'cotton'] : season === 'summer' ? ['corn', 'cotton', 'tomato'] : ['cabbage', 'cotton', 'potato'];
  for (const c of best) run('一直种' + C.CROPS[c].name, (d, end) => { while (d.t < end) { d.farm([c]); d.t += 60000; } });
  run('一级野外反复采', (d, end) => { while (d.t < end) { d.gather(1); d.t += 60000; } });
  run('打怪', (d, end) => { while (d.t < end && d.hunt()) d.t += 60000; });
  run('二、三级野外', (d) => { d.gather(2); d.gather(3); });
  return out;
}
/* 会过日子的一天：地里不断、采一圈、打满怪、剩下的时间全钓鱼，能做成菜 / 东西再卖的都做 */
function full(season, sessions, o) {
  const d = new Day(season, o), crops = { spring: ['cabbage', 'cotton', 'wheat'], summer: ['corn', 'cotton', 'wheat'], autumn: ['pumpkin', 'corn', 'cotton'], winter: ['cabbage', 'cotton', 'wheat'] }[season];
  let casts = 0;
  for (const [at, h] of sessions) {
    d.t = Math.max(d.t, d.t0 + at * H); const end = d.t + h * H; let lap = 0;
    while (d.t < end) {
      d.farm(crops);
      if (d.t < end && lap++ % 4 === 0) { d.gather(1); d.gather(2); d.gather(3); }
      if (d.t < end) d.hunt();
      casts += d.fish(Math.min(end, d.t + 20 * 60e3));
    }
  }
  if (!o || !o.noMake) d.make();
  const cat = (...c) => (id) => c.includes(C.ITEMS[id].cat);
  d.sell('卖鱼', cat('fish', 'junk')); d.sell('卖作物', cat('crop')); d.sell('卖采来、打来的', cat('forage')); d.sell('卖菜', cat('food')); d.sell('卖手工', cat('gear', 'cloth', 'furniture', 'material'));
  d.casts = casts; return d;
}
const lots = { '认真玩 4 小时（早中晚夜各一次）': [[4, 1], [8, 1], [14, 1], [18, 1]], '从早到晚 14 小时': [[4, 14]] };
console.log(OLD ? '== 收购站不降价（以前） ==' : '== 收购站越卖越便宜（现在） ==');
for (const h of [1, 4, 14]) { console.log('\n单做一件事 ' + h + ' 小时，净赚'); for (const s of ['winter', 'autumn']) console.log('  ' + s, Object.entries(solo(s, h)).map(([k, v]) => k + ' ' + fmt(v)).join(' · ')); }
/* 平常人：一天三次、每次二十来分钟，两门手艺没升星 */
const normal = new Day('winter', { crafts: ['farm', 'fish'], stars: 0 }); let nc = 0;
for (const at of [4, 12, 17]) { normal.t = normal.t0 + at * H; normal.farm(['cabbage', 'wheat', 'potato']); normal.gather(1); nc += normal.fish(normal.t + 6 * 60e3); } normal.sell('卖');
console.log('\n平常玩一小时多一点（冬，三次，钓了 ' + nc + ' 竿）：净赚 ' + fmt(normal.coins));
for (const [name, ses] of Object.entries(lots)) for (const s of ['spring', 'summer', 'autumn', 'winter']) { const d = full(s, ses, { stars: 1 }); console.log('\n' + name + ' · ' + s + '：净赚 ' + fmt(d.coins) + '（钓了 ' + d.casts + ' 竿）\n   ', Object.entries(d.log).map(([k, v]) => k + ' ' + fmt(v)).join(' · ')); }
/* 一般人只有两门手艺：同样的 4 小时，七门全会的人和他差多少 */
for (const two of [['farm', 'fish'], ['cook', 'wood']]) { const d = full('winter', lots['认真玩 4 小时（早中晚夜各一次）'], { crafts: two, stars: 1 }); console.log('\n只会 ' + two.join('、') + ' 的人认真玩 4 小时 · winter：净赚 ' + fmt(d.coins)); }
