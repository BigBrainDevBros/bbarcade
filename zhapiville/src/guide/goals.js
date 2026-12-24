/* 扎啤小镇 · 指路：现在最值得做的是什么、去哪儿、到了用什么。
   纯函数：只看存档（state）、规则和 env，不碰 DOM、不碰网络、不读系统时间，node 里就能测。
   全部从存档里算出来：老玩家做过的事不会再叫他做一遍，不往存档里加任何字段。

   goals(state, now, env) → [Goal]，越靠前越该先做。永远至少有一件。
     Goal = { id, tier, icon, title, parts, step }
       tier   0 破壳 / 体验日 / 礼物  1 选手艺  2 小动物、地里的活、卖东西  3 今天的小事、往前走的大目标  4 每天都有的事
       parts  画成一排小图标：[{ icon, have, need }] 或 { icon, n } 或 { icon, on }（on：做过了）；cur 标出现在这一样
     Step = { scene, …去处, tool, row, panel, icon }
       去处之一：spot（+ own：自己家那个）/ cells [[x,y]] / nodes [种类] / mobs [种类] / water / points [[x,y]] 世界像素；
       都没有 = 不用走路，点开 panel 就行
       tool   到了要拿在手里的（没有 = 拿什么都行）；row 打开面板以后要点的那一行（data-key）
       icon   画在指路牌里的图：要去拿 / 去做的那样东西
   env = { scene, xmas, project, help: [[x,y]], gone: Set(节点 id), offers: { 物品: { price } | null } }，都可以没有。
   env.today = 今天的小事里的一件（rules.todayView 的 id）：只算去哪儿做这一件；env.lesson = 课的名字（+ hits）：新手教程正在带的那一课。这两种都只回这一件（最多一个目标，做不了就是空的）。
   体力用光了也照样能干（经验减半），所以指路从来不看体力。

   pick(list, prev, ctx) 从里面挑一件：没做完就不换，免得走到一半目标变了。 */
import {
  ITEMS, CROPS, NODES, NODES2, NODES3, RECIPES, TAGS, CRAFTS, CRAFT_KINDS, MASTERY, TRIAL, WILD_LEVELS,
  MOB_KINDS, MOBS, WEAPONS, SHOES, PROJECTS, FURNITURE, PLOT, HELP, HOME_START, CONTESTS,
} from '../data/content.js';
import * as rules from '../rules/index.js';

const own = (o, k) => Object.prototype.hasOwnProperty.call(o || {}, k);
const SCENE_OF = { 1: 'wild', 2: 'wild2', 3: 'wild3' };
const LEVELS = [NODES, NODES2, NODES3];
const it = (id) => 'item:' + id;
const nameOf = (id) => (ITEMS[id] ? ITEMS[id].name : id);
/* 哪样东西从哪种节点来、在第几级野外 */
const NODE_FROM = {};
LEVELS.forEach((defs, i) => { for (const [kind, d] of Object.entries(defs)) (NODE_FROM[d.item] = NODE_FROM[d.item] || []).push({ level: i + 1, kind, need: d.need || null }); });
const MOB_FROM = {};
for (const [lv, set] of Object.entries(MOBS)) for (const kind of Object.keys(set)) { const id = MOB_KINDS[kind].drop.id; (MOB_FROM[id] = MOB_FROM[id] || []).push({ level: +lv, kind }); }
const kindOf = (id) => id.split(':')[1];
const NODE_IDS = { 1: rules.allNodes(1), 2: rules.allNodes(2), 3: rules.allNodes(3) };
const MOB_IDS = { 1: rules.allMobs(1), 2: rules.allMobs(2), 3: rules.allMobs(3) };
const SELL_FROM = 100, FIRST_SALE = 40; // 身上的收成值这么多，就提醒去卖（从没卖过东西的早一点提）

export function goals(st, now, env = {}) {
  if (!st) return [];
  const count = (id) => (st.inv && st.inv[id]) || 0;
  const M = (k) => rules.masters(st, k, now);
  const trial = rules.trialOn(st, now);
  const crafts = Array.isArray(st.crafts) ? st.crafts : [];
  const mine = rules.ownCrafts(st);                        /* 会的手艺：免费选的两门，加上花升级机会学会的 */
  const inTown = !env.scene || env.scene === 'town';
  const stats = st.stats || {}, weapon = rules.weaponOf(st);
  const out = [];
  const add = (tier, id, icon, title, parts, step) => { if (step) out.push({ tier, id, icon, title, parts: (parts || []).slice(0, 5), step }); };

  // ---------------------------------------------------------------- 地里
  const field = { ripe: [], dry: [], empty: [], bare: [], raw: [], growing: 0, crops: {} };   /* bare：锄过、空着、还干着的 */
  for (let y = 0; y < PLOT.h; y++) for (let x = 0; x < PLOT.w; x++) {
    const v = rules.cellView(st, x, y, now);
    if (!v.tilled) { field.raw.push([x, y]); continue; }
    if (!v.crop) { field.empty.push([x, y]); if (!v.wet) field.bare.push([x, y]); continue; }
    field.crops[v.crop.id] = (field.crops[v.crop.id] || 0) + 1;
    if (v.crop.ripe) field.ripe.push([x, y, v.crop.id]);
    else { field.growing++; if (!v.wet) field.dry.push([x, y, v.crop.id]); }
  }
  const cellsAt = (cells, tool, icon) => ({ scene: 'town', cells: cells.map((c) => [c[0], c[1]]), tool, icon });
  const canGrow = (crop) => own(CROPS, crop) && rules.canPlant(st, crop) && rules.plantable('seed_' + crop, now) !== false && inSeason(crop, now);
  const seeds = Object.keys(CROPS).filter((c) => count('seed_' + c) > 0 && canGrow(c));
  /** 种一格 crop（不给就随便种一样）：有种子就种、没锄就先锄、没种子就去买 */
  function sowStep(crop) {
    const c = crop || bestSeed();
    if (!c || !canGrow(c)) return null;
    if (count('seed_' + c) > 0) {
      if (field.empty.length) return cellsAt(field.empty, 'seed_' + c, it('seed_' + c));
      return field.raw.length ? cellsAt(field.raw, 'hoe', it('hoe')) : null;
    }
    if (!field.empty.length && !field.raw.length) return null;
    return (st.coins || 0) >= CROPS[c].seed ? { scene: 'town', spot: 'seedshop', row: 'seed:' + c, icon: it('seed_' + c) } : null;
  }
  function bestSeed() {
    const by = (list) => list.slice().sort((a, b) => CROPS[b].value * CROPS[b].yield - CROPS[a].value * CROPS[a].yield)[0];
    if (seeds.length) return by(seeds);
    const buy = Object.keys(CROPS).filter((c) => canGrow(c) && (st.coins || 0) >= CROPS[c].seed * 4);
    return by(buy.length ? buy : Object.keys(CROPS).filter((c) => canGrow(c) && (st.coins || 0) >= CROPS[c].seed)) || null;
  }

  // ---------------------------------------------------------------- 缺的东西去哪儿拿
  const open = (level) => level === 1 || rules.hasGear(st, WILD_LEVELS[level].kit);
  const quotaLeft = (level) => { if (level === 1) return Infinity; const q = rules.wildQuota(st, level, now); return q.max - q.used; };
  const nodeReady = (level, kind) => NODE_IDS[level].some((id) => kindOf(id) === kind && rules.nodeView(st, id, now).ready && !(env.gone && env.gone.has(id)));
  const mobReady = (level, kind) => MOB_IDS[level].some((id) => kindOf(id) === kind && rules.mobView(st, id, now).ready);
  function fromNodes(id) {
    for (const f of NODE_FROM[id] || []) {
      if (!open(f.level) || quotaLeft(f.level) <= 0 || (f.need && !M(f.need)) || !nodeReady(f.level, f.kind)) continue;
      return { scene: SCENE_OF[f.level], nodes: [f.kind], icon: it(id) };
    }
    return null;
  }
  function fromMobs(id) {
    const q = rules.huntQuota(st, now);
    if (q.used >= q.max) return null;
    const list = (MOB_FROM[id] || []).filter((f) => open(f.level) && mobReady(f.level, f.kind));
    if (!list.length) return null;
    const lv = list[0].level;
    return { scene: SCENE_OF[lv], mobs: list.filter((f) => f.level === lv).map((f) => f.kind), icon: it(weapon || id) };
  }
  const fishStep = () => ({ scene: 'town', water: true, tool: 'rod', icon: 'item:rod' });
  const nest = (icon) => ({ scene: 'town', spot: 'nest', own: true, icon });
  const bellStep = () => ({ scene: 'town', spot: 'bell', icon: 'pix:bell' });
  /** id（或标签 fish）去哪儿弄一个。弄不到就 null（没解锁、季节不对、还在长） */
  function source(id, depth = 0) {
    if (depth > 3) return null;
    if (own(TAGS, id)) {
      if (id === 'fish') return fishStep();
      for (const x of TAGS[id].ids) { const s = source(x, depth + 1); if (s) return s; }
      return null;
    }
    const s = fromNodes(id) || fromMobs(id);
    if (s) return s;
    if (own(CROPS, id)) {
      const ripe = field.ripe.filter((c) => c[2] === id);
      if (ripe.length) return cellsAt(ripe, null, it(id));
      if (field.crops[id]) { const dry = field.dry.filter((c) => c[2] === id); return dry.length ? cellsAt(dry, 'can', it('can')) : null; }
      return sowStep(id);
    }
    if (own(CRAFTS, id) && M(CRAFTS[id].by)) { const m = makeStep(CRAFTS[id], 1, depth + 1); return m && m.step; }
    if (own(RECIPES, id) && rules.canMakeRecipe(st, id)) { const m = makeStep(RECIPES[id], 1, depth + 1); return m && m.step; }
    if (id === 'crucian' || (ITEMS[id] && ITEMS[id].cat === 'fish')) return fishStep();
    return null;
  }
  const have = (q) => (q.tag ? TAGS[q.tag].ids.reduce((s, x) => s + count(x), 0) : count(q.id));
  /** 按配方做一样东西：{ parts, step }；料齐了就去台子，缺料就去拿第一样拿得到的（眼前这个场景里有的先拿） */
  function makeStep(r, n = 1, depth = 0) {
    const isDish = own(RECIPES, r.id || '') || !own(CRAFTS, r.id || '');
    const key = r.id || Object.keys(RECIPES).find((k) => RECIPES[k] === r);
    /* 锻造升过级，用的料会少一点：照真的要多少来算 */
    const ins = r.in.map((q) => { const need = (isDish ? q.n : rules.needOf(st, r, q)) * n; return { q, id: q.tag || q.id, need, have: Math.min(have(q), need) }; });
    const miss = ins.filter((p) => p.have < p.need);
    let step = null, curId = null;
    if (!miss.length) {
      step = isDish
        ? { scene: 'town', spot: 'stove', own: true, row: 'cook:' + key, icon: it(key) }
        : { scene: 'town', spot: r.by === 'tailor' ? 'loom' : 'workbench', row: 'craft:' + key, icon: it(key) };
    } else {
      const steps = miss.map((p) => ({ p, s: source(p.id, depth) }));
      if (steps.some((x) => !x.s)) return null;             // 有一样弄不到：现在做不成，别叫他白跑
      const here = steps.find((x) => x.s.scene === env.scene) || steps[0];
      step = here.s; curId = here.p.id;
    }
    return { step, parts: ins.map((p) => ({ icon: own(TAGS, p.id) ? 'item:crucian' : it(p.id), have: p.have, need: p.need, cur: p.id === curId })) };
  }
  const make = (id) => makeStep(own(CRAFTS, id) ? { ...CRAFTS[id], id } : { ...RECIPES[id], id });
  /** 自己做得来就做，做不来就去交易行买（知道没人在卖就不叫他去） */
  function getItem(tier, gid, id, title) {
    const by = own(CRAFTS, id) ? CRAFTS[id].by : null;
    if (by && M(by)) { const m = make(id); if (m) add(tier, gid, it(id), title, m.parts, m.step); return; }
    const offer = env.offers ? env.offers[id] : undefined;
    if (!offer) return;                                    // 没人卖，或者还没问到
    const coins = st.coins || 0;
    const parts = [{ icon: 'ui:coin', have: Math.min(coins, offer.price), need: offer.price }];
    if (coins >= offer.price) add(tier, gid, it(id), title, parts, { scene: 'town', spot: 'market', row: 'kind:' + id, icon: 'ui:market' });
    else { const e = earn(); if (e) add(tier, gid, it(id), title, parts, e); }
  }

  // ---------------------------------------------------------------- 赚铜板
  const goods = Object.keys(st.inv || {}).filter((id) => count(id) > 0 && ITEMS[id] && (ITEMS[id].cat === 'crop' || ITEMS[id].cat === 'fish') && ITEMS[id].sell > 0)
    .sort((a, b) => ITEMS[b].sell * count(b) - ITEMS[a].sell * count(a));
  const goodsWorth = goods.reduce((s, id) => s + ITEMS[id].sell * count(id), 0);
  const sellStep = () => (goods.length ? { scene: 'town', spot: 'station', row: 'sell:' + goods[0], icon: 'ui:coin' } : null);
  function earn() {
    if (goodsWorth >= SELL_FROM) return sellStep();
    if (field.ripe.length) return cellsAt(field.ripe, null, it(field.ripe[0][2]));
    return fishStep() || sellStep();
  }

  const pet = rules.petView(st, now), todo = rules.todayView(st, now);
  if (env.lesson) return lesson(env.lesson, env.hits || {});

  if (env.today) { const x = todo.find((y) => y.id === env.today), step = x && todayStep(x.id); return step ? [{ tier: 3, id: 'y:' + x.id, icon: x.id === 'party' ? 'pix:bell' : x.icon, title: x.name, parts: x.need > 1 && x.id !== 'sell' ? [{ icon: x.icon, have: x.have, need: x.need }] : [], step }] : []; }

  // ================================================================ 0 蛋热够了：没有比破壳更要紧的；叼回来的东西也别放着
  if (pet.egg && pet.egg.ready) add(0, 'hatch', 'pix:egg', '蛋要破壳了', [], nest('pix:egg'));
  if (pet.gift && inTown) add(1, 'petgift', 'ui:gift', '它叼回来的', [{ icon: it(pet.gift.id), n: pet.gift.n }], nest('ui:gift'));

  // ================================================================ 0 体验日：七件小事
  const xmas = (tier = 0) => add(tier, 'xmas', 'ui:gift', '拆圣诞礼物', [], env.xmas ? { scene: 'town', spot: 'xmas_tree', icon: 'ui:gift' } : null);
  const t = st.trial;
  if (trial && t) {
    const left = TRIAL.steps.filter((s) => !(t.done || []).includes(s.id));
    const got = (id, i) => (t.got || []).includes(id + ':' + i);
    const list = [];
    for (const s of left) {
      let parts = [], step = null;
      if (s.id === 'farm') {
        const planted = got('farm', 0) || field.growing + field.ripe.length > 0;
        parts = [{ icon: it('hoe'), on: planted || field.empty.length > 0 }, { icon: it('seed_turnip'), on: planted }, { icon: it('can'), on: got('farm', 1) }];
        if (!planted) step = sowStep(seeds.includes('turnip') ? 'turnip' : null);
        else if (field.dry.length) step = cellsAt(field.dry, 'can', it('can'));
        else step = got('farm', 0) ? null : sowStep();
        if (!step && !got('farm', 1)) step = sowStep();
      } else if (s.id === 'fish') { step = fishStep(); }
      else if (s.id === 'cook') {
        const dish = ['roast_potato', 'grilled_fish', 'berry_jam'].map((id) => ({ id, m: make(id) })).filter((x) => x.m);
        const best = dish.find((x) => x.m.step.spot === 'stove') || dish.find((x) => x.m.step.scene === env.scene) || dish[0];
        if (best) { parts = best.m.parts; step = best.m.step; }
      } else if (s.id === 'wood' || s.id === 'tailor') {
        const m = make(s.id === 'wood' ? 'sword_wood' : 'thread');
        if (m) { parts = m.parts; step = m.step; }
      } else if (s.id === 'mine') step = fromNodes('ore_copper');
      else if (s.id === 'hunt') { parts = [{ icon: it(weapon || 'sword_wood'), on: !!weapon }]; step = !mobReady(1, 'slime') ? null : { scene: 'wild', mobs: ['slime'], icon: it(weapon || 'gel') }; }
      if (step) list.push([s, parts, step]);
    }
    /* 人在野外：先提野外能做的；在镇上：按镇长信里的顺序。礼物排在种完萝卜以后 */
    const away = !inTown, here = away ? list.filter((x) => x[2].scene === env.scene) : [];
    const sorted = here.concat(list.filter((x) => !here.includes(x)));
    const at = here.length ? sorted.length : (t.done || []).includes('farm') ? 0 : 1;
    sorted.forEach(([s, parts, step], i) => { if (i === at) xmas(); add(0, 't:' + s.id, it(s.icon), shortTitle(s.title), parts, step); });
    if (at >= sorted.length) xmas();
    /* 小事都做完了：体验日里谁都会锻造，趁今天把工具包打出来（选完手艺体验日就结束了） */
    if (!left.length) {
      if (!open(2)) { const m = make('kit2'); if (m) add(0, 'kit2', it('kit2'), nameOf('kit2'), m.parts, m.step); }
      add(1, 'crafts', 'ui:star', '选两门手艺', [], { panel: 'crafts', icon: 'ui:star' });
    }
  } else {
    const up = rules.canUpgrade(st);                       /* 每五级能给一门手艺加一颗星：攒着不用太可惜 */
    if (up.length) add(1, 'star', 'ui:star', '给手艺加颗星', [{ icon: 'ui:star', n: rules.upPoints(st).left }], { panel: 'crafts', row: up.length === 1 ? 'up:' + up[0] : undefined, icon: 'ui:star' });
    xmas(inTown || env.scene === 'home' ? 0 : 5);          /* 人在外面玩着就不催他回来拆 */
    if (crafts.length < MASTERY.max) add(1, 'crafts', 'ui:star', '选两门手艺', [], { panel: 'crafts', icon: 'ui:star' });
  }

  // ================================================================ 2 摸摸蛋、地里的活、卖东西（人在镇上才提）
  if (pet.canPat && inTown) add(trial ? 1 : 2, 'pat', 'pix:egg', '摸摸蛋', [], nest('pix:egg'));
  if (!trial || !t || (t.done || []).includes('farm')) {
    const T = inTown ? 2 : 4;
    if (field.ripe.length) add(T, 'harvest', it(field.ripe[0][2]), '收庄稼', tally(field.ripe), cellsAt(field.ripe, null, it(field.ripe[0][2])));
    if (field.dry.length) add(T, 'water', it('can'), '浇水', tally(field.dry), cellsAt(field.dry, 'can', it('can')));
    if (goods.length && goodsWorth >= (stats.sold > 0 ? SELL_FROM : FIRST_SALE)) add(T, 'sell', 'ui:coin', '卖东西', goods.slice(0, 3).map((id) => ({ icon: it(id), n: count(id) })), sellStep());
    const busy = field.growing + field.ripe.length, want = mine.includes('farm') ? 16 : 6;
    if (busy < want) { const c = bestSeed(); if (c) add(T, 'sow', it('seed_' + c), '播种', [{ icon: it('seed_' + c), have: busy, need: want }], sowStep(c)); }
  }

  // ================================================================ 3 今天的小事：做完一件，蛋就热一点
  const small = { hunt: 't:hunt', fish: 't:fish', cook: 't:cook' };       /* 体验日里同一件事不说两遍 */
  for (const x of todo) {
    if (x.done || out.some((g) => g.id === small[x.id])) continue;
    const step = todayStep(x.id);
    if (step) add(trial ? 1 : 3, 'y:' + x.id, x.id === 'party' ? 'pix:bell' : x.id === 'craft' ? 'ui:craft_wood' : x.icon, x.name, x.need > 1 && x.id !== 'sell' ? [{ icon: x.icon, have: x.have, need: x.need }] : [], step);
  }

  // ================================================================ 3 往前走
  const tier = weapon ? WEAPONS[weapon].tier : 0;
  if (!trial) {
    const bySword = Object.keys(WEAPONS).sort((a, b) => WEAPONS[a].tier - WEAPONS[b].tier);
    const nextSword = bySword.find((id) => WEAPONS[id].tier === tier + 1);
    if (!tier && !count('sword_wood')) getItem(3, 'sword_wood', 'sword_wood', nameOf('sword_wood'));
    /* 跑鞋：一档一档来，和能去的野外配着走（木屐谁都该有，铜扣靴二级，铁掌靴三级，金翅靴最后） */
    const worn = rules.shoesOf(st), shoeTier = worn ? SHOES[worn].tier : 0;
    const nextShoe = Object.keys(SHOES).find((id) => SHOES[id].tier === shoeTier + 1);
    const shoes = (at) => { if (shoeTier === at && nextShoe) getItem(3, nextShoe, nextShoe, nameOf(nextShoe)); };
    shoes(0);
    if (tier === 1 && mine.includes('hunt') && nextSword) getItem(3, nextSword, nextSword, nameOf(nextSword));
    if (!open(2)) getItem(3, 'kit2', 'kit2', nameOf('kit2'));
    if (open(2)) shoes(1);
    if (tier === 2 && mine.includes('hunt') && nextSword) getItem(3, nextSword, nextSword, nameOf(nextSword));
    /* 好工具：锻造师自己打，配自己的手艺 */
    if (M('wood')) for (const [id, k] of [['can2', 'farm'], ['hoe2', 'farm'], ['rod2', 'fish']]) if (mine.includes(k) && !rules.hasGear(st, id)) getItem(3, id, id, nameOf(id));
    if (open(2) && !open(3)) getItem(3, 'kit3', 'kit3', nameOf('kit3'));
    if (open(3)) shoes(2);
    if (tier === 3 && mine.includes('hunt') && nextSword) getItem(3, nextSword, nextSword, nameOf(nextSword));
    if (open(3)) shoes(3);
    for (const lv of [3, 2]) {
      const q = rules.wildQuota(st, lv, now);
      if (!open(lv) || q.used >= q.max) continue;
      const kinds = Object.entries(LEVELS[lv - 1]).filter(([k, d]) => (!d.need || M(d.need)) && nodeReady(lv, k)).map(([k]) => k);
      if (kinds.length) add(3, 'wild' + lv, it(WILD_LEVELS[lv].kit), WILD_LEVELS[lv].name, [{ icon: it(LEVELS[lv - 1][kinds[0]].item), have: q.used, need: q.max }], { scene: SCENE_OF[lv], nodes: kinds, icon: it(LEVELS[lv - 1][kinds[0]].item) });
    }
    /* 小屋：手里有家具就去摆；一件都没有，自己会做就做一件 */
    const bag = Object.keys(FURNITURE).filter((id) => count(id) > 0);
    const placed = (st.home && Array.isArray(st.home.items) ? st.home.items.length : 0) - HOME_START.length;
    if (bag.length) add(3, 'home', it(bag[0]), '布置小屋', bag.slice(0, 3).map((id) => ({ icon: it(id), n: count(id) })), env.scene === 'home' ? { scene: 'home', tool: bag[0], icon: it(bag[0]) } : { scene: 'town', spot: 'door', own: true, icon: 'ui:home' });
    else if (placed <= 0) for (const id of ['f_chair', 'f_cushion']) if (M(CRAFTS[id].by)) { getItem(3, 'f_first', id, nameOf(id)); break; }
    /* 全镇一起盖的：身上有它要的料就捐一点 */
    const p = env.project, def = p && p.key && PROJECTS.find((x) => x.key === p.key);
    if (def) {
      const wants = Object.keys(def.need).filter((k) => ((p.have || {})[k] || 0) < def.need[k]);
      const can = wants.filter((k) => k !== 'coins' && count(k) >= 10);
      if (can.length) add(3, 'project', 'ui:project', '盖' + def.name, wants.map((k) => ({ icon: k === 'coins' ? 'ui:coin' : it(k), have: Math.min(def.need[k], (p.have || {})[k] || 0), need: def.need[k], cur: k === can[0] })), { scene: 'town', spot: 'project', row: 'need:' + can[0], icon: it(can[0]) });
    }
  }

  // ================================================================ 4 每天都有的事
  if (!trial) {
    const c = rules.contestView(st, now), theme = c && c.theme;
    let step = null;
    if (theme === 'flower') step = source('flower') || source('dye');
    else if (theme === 'fish') step = fishStep();
    else if (theme === 'harvest') step = field.ripe.length ? cellsAt(field.ripe, null, it(field.ripe[0][2])) : field.dry.length ? cellsAt(field.dry, 'can', it('can')) : sowStep();
    else if (theme === 'cook') { const d = dishNow(); step = d && d.step; }
    if (c && step) add(4, 'contest', 'ui:trophy', c.name, [{ icon: { flower: 'item:flower', fish: 'item:crucian', harvest: 'ui:craft_farm', cook: 'ui:cook' }[theme] || 'ui:trophy', n: c.score }], step);
    if (rules.partyView(st, now).left > 0 && todo.every((x) => x.id !== 'party' || x.done)) add(4, 'bell', 'pix:bell', '敲钟一起玩', [], bellStep());
    const helped = st.helps && st.helps.day === rules.dayIndex(now) ? st.helps.n || 0 : 0;
    if (env.help && env.help.length && helped < HELP.daily) add(4, 'help', 'ui:help_water', '帮邻居浇水', [{ icon: it('can'), have: helped, need: HELP.daily }], { scene: 'town', points: env.help, tool: 'can', icon: it('can') });
    for (const k of mine) {
      if (k === 'cook') { const d = dishNow(); if (d) add(4, 'd:cook', it(d.id), '做' + nameOf(d.id), d.parts, d.step); }
      else if (k === 'mine') { const s = fromNodes('ore_iron') || fromNodes('ore_copper') || fromNodes('stone'); if (s) add(4, 'd:mine', s.icon, '挖矿', [], s); }
      else if (k === 'hunt') { const q = rules.huntQuota(st, now), s = fromMobs('fluff') || fromMobs('gel') || fromMobs('spore'); if (s) add(4, 'd:hunt', s.icon, '打小怪', [{ icon: 'ui:craft_hunt', have: q.used, need: q.max }], s); }
      else if (k === 'tailor') { for (const id of ['hat_flower', 'hat_straw', 'f_cushion', 'shirt_3', 'thread']) { if (count(id) || (st.wardrobe && st.wardrobe.includes && st.wardrobe.includes(id))) continue; const m = make(id); if (m) { add(4, 'd:tailor', it(id), '做' + nameOf(id), m.parts, m.step); break; } } }
      else if (k === 'wood') { for (const id of ['sword_copper', 'f_shelf', 'f_table', 'f_chair']) { if (count(id)) continue; const m = make(id); if (m) { add(4, 'd:wood', it(id), '做' + nameOf(id), m.parts, m.step); break; } } }
    }
  }
  if (!out.some((g) => g.id === 't:fish')) add(5, 'fish', 'item:rod', '钓鱼', goods.filter((id) => ITEMS[id].cat === 'fish').slice(0, 3).map((id) => ({ icon: it(id), n: count(id) })), fishStep());
  return dedupe(out).sort((a, b) => a.tier - b.tier);

  /** 今天的小事里的一件：眼下最近的一步去哪儿。今天真的做不了（季节过了、料弄不到）就 null */
  function todayStep(id) {
    switch (id) {
      case 'fish': return fishStep();
      case 'party': return bellStep();
      case 'harvest': return field.ripe.length ? cellsAt(field.ripe, null, it(field.ripe[0][2])) : field.dry.length ? cellsAt(field.dry, 'can', it('can')) : sowStep();
      case 'water': { const c = field.dry.length ? field.dry : field.bare; return c.length ? cellsAt(c, 'can', it('can')) : field.raw.length ? cellsAt(field.raw, 'hoe', it('hoe')) : null; }
      case 'cook': { const d = dishNow(); return d && d.step; }
      case 'gather': return fromNodes('wood') || fromNodes('fiber') || fromNodes('stone') || fromNodes('berry') || fromNodes('flower');
      case 'hunt': return fromMobs('gel') || fromMobs('spore') || fromMobs('fluff');
      case 'sell': return sellStep() || earn();
      case 'craft': { for (const k of ['sword_wood', 'thread', 'shoe_wood', 'f_chair', 'f_cushion', 'cloth', 'sword_copper', 'f_shelf']) { if (!own(CRAFTS, k) || (own(WEAPONS, k) && count(k))) continue; if (!M(CRAFTS[k].by)) continue; const m = make(k); if (m) return m.step; } return null; }
      default: return null;
    }
  }
  /** 新手教程（lessons.js）点名要的那一件：只算这一件，返回 [目标]；现在做不了就是 []。hits = 这一课里已经做过的动作 */
  function lesson(id, hits) {
    const one = (icon, title, parts, step) => (step ? [{ tier: 0, id: 'l:' + id, icon, title, parts: (parts || []).slice(0, 5), step }] : []);
    const byRecipe = (rid) => { const m = make(rid); return m ? one(it(rid), nameOf(rid), m.parts, m.step) : []; };
    if (id === 'farm') {
      /* 挑一格还干着的种，浇水才有得教：刚摘完的那几格是湿的，先锄一格新的 */
      const seed = seeds.includes('turnip') ? 'turnip' : bestSeed(), own1 = seed && count('seed_' + seed) > 0;
      const step = hits.plant ? (field.dry.length ? cellsAt(field.dry, 'can', it('can')) : null)
        : own1 && canGrow(seed) && field.bare.length ? cellsAt(field.bare, 'seed_' + seed, it('seed_' + seed))
        : own1 && canGrow(seed) && field.raw.length ? cellsAt(field.raw, 'hoe', it('hoe')) : sowStep(seed);
      return one(it('seed_turnip'), '种萝卜', [{ icon: it('hoe'), on: !!(hits.till || hits.plant) }, { icon: it('seed_turnip'), on: !!hits.plant }, { icon: it('can'), on: !!hits.water }], step);
    }
    if (id === 'fish') return one('item:rod', '钓鱼', [], fishStep());
    if (id === 'sell') {
      /* 刚钓上来的鱼先卖；土豆留着，下一课要烤 */
      const fish = goods.filter((x) => ITEMS[x].cat === 'fish'), pick1 = fish[0] || goods.find((x) => x !== 'potato');
      return one('ui:coin', '卖掉换铜板', pick1 ? [{ icon: it(pick1), n: count(pick1) }] : [], pick1 ? { scene: 'town', spot: 'station', row: 'sell:' + pick1, icon: 'ui:coin' } : fishStep());
    }
    if (id === 'egg') return pet.canPat || (pet.egg && pet.egg.ready) ? one('pix:egg', pet.egg.ready ? '蛋要破壳了' : '摸摸蛋', [], nest('pix:egg')) : [];
    if (id === 'bell') return one('pix:bell', '敲钟一起玩', [], bellStep());
    if (id === 'look') return one('ui:shirt', '换个样子', [], { panel: 'look', icon: 'ui:shirt' });
    if (id === 'gift') return one('ui:gift', '拆圣诞礼物', [], env.xmas ? { scene: 'town', spot: 'xmas_tree', icon: 'ui:gift' } : null);
    if (id === 'cook') {
      const dish = ['roast_potato', 'grilled_fish', 'berry_jam'].map((d) => ({ d, m: make(d) })).filter((x) => x.m);
      const best = dish.find((x) => x.m.step.spot === 'stove') || dish.find((x) => x.m.step.scene === env.scene) || dish[0];
      return best ? one(it(best.d), nameOf(best.d), best.m.parts, best.m.step) : [];
    }
    if (id === 'sword') return M('wood') ? byRecipe('sword_wood') : [];
    if (id === 'thread') return M('tailor') ? byRecipe('thread') : [];
    if (id === 'copper') return one(it('ore_copper'), '挖铜矿', [], fromNodes('ore_copper'));
    if (id === 'slime') return one(it(weapon || 'gel'), '打史莱姆', [], !mobReady(1, 'slime') ? null : { scene: 'wild', mobs: ['slime'], icon: it(weapon || 'gel') });
    if (id === 'harvest') return field.ripe.length ? one(it(field.ripe[0][2]), '收' + nameOf(field.ripe[0][2]), tally(field.ripe), cellsAt(field.ripe, null, it(field.ripe[0][2]))) : [];
    if (id === 'crafts') return crafts.length < MASTERY.max ? one('ui:star', '选两门手艺', [], { panel: 'crafts', icon: 'ui:star' }) : [];
    if (id === 'star') { const up = rules.canUpgrade(st); return up.length ? one('ui:star', '给手艺加颗星', [], { panel: 'crafts', row: 'up:' + up[0], icon: 'ui:star' }) : []; }
    return [];
  }
  /** 现在做得成的菜里挑一道：料齐的先，再挑值钱的 */
  function dishNow() {
    const list = Object.keys(RECIPES).filter((id) => rules.canMakeRecipe(st, id)).map((id) => ({ id, m: make(id) })).filter((x) => x.m)
      .sort((a, b) => (b.m.step.spot === 'stove') - (a.m.step.spot === 'stove') || RECIPES[b.id].value - RECIPES[a.id].value);
    return list.length ? { id: list[0].id, ...list[0].m } : null;
  }
}

const inSeason = (crop, now) => CROPS[crop].seasons.includes(rules.season(now));
/** 体验日的标题到第一个逗号为止：「种一颗萝卜，浇浇水」→「种一颗萝卜」 */
const shortTitle = (s) => String(s).split('，')[0];
function tally(cells) {
  const by = {}; for (const c of cells) by[c[2]] = (by[c[2]] || 0) + 1;
  return Object.entries(by).sort((a, b) => b[1] - a[1]).slice(0, 3).map(([id, n]) => ({ icon: it(id), n }));
}
function dedupe(list) { const seen = new Set(); return list.filter((g) => !seen.has(g.id) && seen.add(g.id)); }

/** 挑一件。ctx = { scene, moved（刚换了场景）, skip: { 目标: 跳过的那天 }, day }
    手上这件没做完就还是它；只有更要紧的（破壳、体验日、礼物、选手艺）才插队；
    换了场景重新看一遍，除非手上这件的下一步就在新场景里。 */
export function pick(list, prev, ctx = {}) {
  const skip = ctx.skip || {};
  let left = list.filter((g) => skip[g.id] !== ctx.day);
  if (!left.length) left = list;
  if (!left.length) return null;
  const best = left[0], cur = prev && left.find((g) => g.id === prev);
  if (!cur || cur === best) return best;
  if (best.tier < cur.tier && best.tier <= 1) return best;
  if (ctx.moved && cur.step.scene !== ctx.scene) return best;
  return cur;
}
/** 点「换一件」以后轮到谁：跳过现在这件；全跳过了就从头来 */
export function skipOne(list, id, skip, day) {
  const next = {}; for (const k of Object.keys(skip || {})) if (skip[k] === day) next[k] = day;
  next[id] = day;
  return list.some((g) => next[g.id] !== day) ? next : {};
}
/** 这件事真的做成了吗（目标从单子上消失也可能只是东西弄不到了，那不算） */
export function reached(id, st, now, env = {}) {
  const has = (k) => rules.hasGear(st, k) || ((st.home && st.home.items) || []).some((i) => i.id === k);
  if (id.startsWith('t:')) return !!(st.trial && (st.trial.done || []).includes(id.slice(2)));
  if (id.startsWith('y:')) return rules.todayView(st, now).some((x) => x.id === id.slice(2) && x.done);
  if (id === 'hatch') { const e = rules.petView(st, now).egg; return !e || !e.ready; }
  if (id === 'pat') return !rules.petView(st, now).canPat;
  if (id === 'petgift') return !rules.petView(st, now).gift;
  if (id === 'crafts') return (st.crafts || []).length >= MASTERY.max;
  if (id === 'star') return !rules.canUpgrade(st).length;
  if (id === 'xmas') return !env.xmas;
  if (id === 'f_first') return ['f_chair', 'f_cushion'].some(has);
  if (ITEMS[id]) return has(id);
  if (['harvest', 'water', 'sow', 'sell'].includes(id)) return true;
  return false;
}
export { CRAFT_KINDS, CONTESTS };
