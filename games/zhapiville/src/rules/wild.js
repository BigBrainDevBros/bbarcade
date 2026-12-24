/* 野外：采集节点、钓鱼。

   钓鱼分两步，防的是“脚本直接要鱼”：
   - fish_start 扣体力，用确定性随机定好咬钩时刻 biteAt 和一个令牌 token，都写进 state.fishing；
   - fish_finish 必须带上同一个 token，而且 now 要过了 biteAt（服务器时间说了算），
     太早收竿鱼就跑了；咬钩后 windowMs 内不收也跑了。鱼是在收竿这一刻才掷出来的。
   - quality（小游戏打得多好）是客户端报的，没法完全验证；只做了一条：咬钩后 minGameMs 内交上来的分数按比例打折。 */
import { NODES, NODES2, NODES3, WILD_LEVELS, FISH, RARITY, FISHING, STAMINA, SPOTS, MASTERY, CRAFT_UP, GEAR, FISH_SIZE } from '../data/content.js';
import { season, dayIndex, msToNextDay } from './time.js';
import { next, nextInt, pick, token } from './rng.js';
import { deny, give, spend, addXp, stat, has, masters, craftStars, extraMut, hasGear, perkMul, bumpContest } from './core.js';
import { gatherPlus, fishPlus } from './village.js';
import { craftSkill } from '../data/content.js';
import { rollSize, fishGrade } from './fishsize.js';

const NODE_RE = /^w([123]):([a-z]+):(\d{1,3})$/;
const TABLES = { 1: NODES, 2: NODES2, 3: NODES3 };

/** 'w1:tree:7' / 'w2:amber:3' → { level, kind, n, def }，不合法返回 null */
export function parseNode(id) {
  if (typeof id !== 'string') return null;
  const m = NODE_RE.exec(id);
  if (!m) return null;
  const level = Number(m[1]), table = TABLES[level];
  if (!has(table, m[2])) return null;
  const n = Number(m[3]);
  // 不接受 '07' 这种写法，免得同一个节点有两个 id、冷却被绕开
  if (String(n) !== m[3] || n >= table[m[2]].count) return null;
  return { level, kind: m[2], n, def: table[m[2]] };
}

/** { ready, msLeft }；一级野外按冷却算，二三级野外采过就等明天 04:00（全城谁先采走由后端管）。
 *  节点 id 不对时 ready=false、msLeft=Infinity */
export function nodeView(state, nodeId, now) {
  const p = parseNode(nodeId);
  if (!p) return { ready: false, msLeft: Infinity };
  const last = state && state.nodes && has(state.nodes, nodeId) ? state.nodes[nodeId] : 0;
  if (p.level > 1) {
    if (last && dayIndex(last) === dayIndex(now)) return { ready: false, msLeft: msToNextDay(now) };
    return { ready: true, msLeft: 0 };
  }
  const left = last ? last + p.def.cdMs - now : 0;
  return left > 0 ? { ready: false, msLeft: left } : { ready: true, msLeft: 0 };
}
/** 二三级野外今天还能采几个：{ used, max } */
export function wildQuota(state, level, now) {
  const cfg = WILD_LEVELS[level];
  if (!cfg) return { used: 0, max: 0 };
  const w = state && state.wild && state.wild.day === dayIndex(now) ? state.wild : null;
  return { used: w ? w['n' + level] || 0 : 0, max: cfg.daily };
}

export function gather(st, a, now, ev) {
  const p = parseNode(a.node);
  if (!p) deny('bad_node');
  if (p.level > 1) {
    const cfg = WILD_LEVELS[p.level];
    if (!hasGear(st, cfg.kit)) deny('need_kit', p.level === 3 ? '要有高级工具包才能来这里' : '要有野外工具包才能来这里');
    const q = wildQuota(st, p.level, now);
    if (q.used >= q.max) deny('wild_full', '今天在' + cfg.name + '采够 ' + q.max + ' 个了，明天再来');
  }
  // 采矿：铁矿、金矿要精通采矿才挖得动（体验日里人人都行）
  if (p.def.need && !masters(st, p.def.need)) deny('need_craft', '要精通' + craftSkill(p.def.need) + '才挖得动' + p.def.name);
  const view = nodeView(st, a.node, now);
  if (!view.ready) deny('node_cooldown', p.level > 1 ? '今天采过了，明天再来' : undefined);
  spend(st, p.def.stamina, now, ev);
  if (p.level > 1) {
    const d = dayIndex(now);
    if (!st.wild || st.wild.day !== d) st.wild = { day: d, n2: 0, n3: 0 };
    st.wild['n' + p.level] = (st.wild['n' + p.level] || 0) + 1;
  }
  // 精通采矿：矿和石头每次最多多出一块（同样只掷一次随机数，重放一致）
  const bonus = (p.def.craft === 'mine' || p.kind === 'rock') && masters(st, 'mine') ? MASTERY.mineBonus || 0 : 0;
  let n = nextInt(st, p.def.min, p.def.max + bonus);
  // 采矿升过级：再有机会多一块
  if (p.def.craft === 'mine' || p.kind === 'rock') n += extraMut(st, 1, craftStars(st, 'mine') * CRAFT_UP.mine, p.def.item);
  n += gatherPlus(st, p, now);   // 萤火虫夜、矿光日
  give(st, p.def.item, n, ev);
  st.nodes = st.nodes || {};
  st.nodes[a.node] = now;
  // 冷却早就过了的旧记录顺手清掉，存档不会越滚越大
  for (const k of Object.keys(st.nodes)) {
    if (k === a.node) continue;
    const q = parseNode(k);
    if (!q) { delete st.nodes[k]; continue; }
    if (q.level > 1 ? dayIndex(st.nodes[k]) !== dayIndex(now) : now - st.nodes[k] >= q.def.cdMs) delete st.nodes[k];
  }
  stat(st, 'gathered', n);
  if (p.def.item === 'flower' || p.def.item === 'dye') bumpContest(st, 'flower', n, now);
  addXp(st, p.def.xp, ev);
  ev.push(p.def.craft ? { type: 'gather', node: a.node, id: p.def.item, n, craft: p.def.craft } : { type: 'gather', node: a.node, id: p.def.item, n });
}

export function fishStart(st, a, now, ev) {
  if (typeof a.spot !== 'string' || !has(SPOTS, a.spot)) deny('bad_spot');
  const f = st.fishing;
  // 上一竿还在“有效期”里就不让重新甩；过期了（比如掉线）就当没这回事
  if (f && now <= f.biteAt + FISHING.windowMs) deny('fishing_busy');
  spend(st, STAMINA.fish, now, ev);
  // 好鱼竿、渔船、钓鱼升级：咬钩更快（最短不少于 1 秒）
  const k = (hasGear(st, 'rod2') ? GEAR.rod2.bite : 1) * perkMul(st, 'bite') * (1 - craftStars(st, 'fish') * CRAFT_UP.fishBite);
  const biteAt = now + Math.max(1000, Math.round(nextInt(st, FISHING.biteMin, FISHING.biteMax) * k));
  st.fishing = { token: token(st), spot: a.spot, startedAt: now, biteAt };
  if (ev.tired) st.fishing.tired = true;      // 甩竿的时候没体力了：钓上来经验减半
  ev.push({ type: 'fish_start', spot: a.spot, biteAt });
}

/** 这个钓点这一季、按 quality 调过的权重表（界面也可以拿来显示“这里能钓到什么”）。
 *  state 给了就按专精过滤：没精通钓鱼只有常见的和破靴子；精通了稀有的权重更高。 */
export function fishTable(spot, now, quality = 0.5, state) {
  const s = season(now);
  const out = [];
  const pro = state === undefined ? null : masters(state, 'fish');
  for (const [id, f] of Object.entries(FISH)) {
    if (!f.spots.includes(spot) || !f.seasons.includes(s)) continue;
    if (pro === false && !MASTERY.freeFish.includes(f.rarity)) continue;
    const r = RARITY[f.rarity];
    const boost = pro && f.rarity !== 'common' && f.rarity !== 'junk' ? MASTERY.fishRare + craftStars(state, 'fish') * CRAFT_UP.fishRare : 1;
    out.push({ id, w: f.w * boost * fishPlus(state, f.rarity, now) * Math.max(0.05, r.base + r.k * quality) });
  }
  return out;
}

export function fishFinish(st, a, now, ev) {
  const f = st.fishing;
  if (!f) deny('not_fishing');
  if (typeof a.token !== 'string' || a.token !== f.token) deny('bad_token');
  const q = a.quality;
  if (f.tired) ev.tired = true;
  if (typeof q !== 'number' || !Number.isFinite(q) || q < 0 || q > 1) deny('bad_quality');
  st.fishing = null;
  if (now < f.biteAt) {
    ev.push({ type: 'fish_escaped', why: 'early' });
    return;
  }
  if (now > f.biteAt + FISHING.windowMs) {
    ev.push({ type: 'fish_escaped', why: 'late' });
    return;
  }
  // 小游戏要时间：咬钩后不到 minGameMs 就交上来的“高分”打折（挡住咬钩瞬间直接交满分的脚本）。
  // 正常玩家咬钩后要先反应、再打几秒小游戏，碰不到这条。
  // 好鱼竿：quality 额外 +0.1（打折之后再加，脚本秒收照样吃亏）
  const qe = Math.min(1, Math.min(q, Math.max(0, now - f.biteAt) / FISHING.minGameMs) + (hasGear(st, 'rod2') ? GEAR.rod2.quality : 0));
  if (next(st) >= FISHING.catchBase + FISHING.catchK * qe) {
    ev.push({ type: 'fish_escaped', why: 'lost' });
    return;
  }
  const got = pick(st, fishTable(f.spot, now, qe, st));
  const def = FISH[got.id];
  // 多长、算哪一档（普通 / 大 / 巨型）：见 fishsize.js。id 是进背包的那样东西，base 是哪种鱼
  const real = got.id !== 'boot';
  const size = rollSize(got.id, real ? qe : 0, next(st), next(st));
  const grade = real ? fishGrade(got.id, size) : 0;
  const g = FISH_SIZE.grades[grade], id = got.id + g.key;
  const old = (st.best && st.best[got.id]) || 0;
  give(st, id, 1, ev);
  stat(st, 'fished', 1);
  if (grade === 2) stat(st, 'giants', 1);
  if (real) bumpContest(st, 'fish', g.score, now);
  st.best = st.best || {};
  if (real && size > old) st.best[got.id] = size;
  addXp(st, Math.round(def.xp * g.xp), ev);
  ev.push({ type: 'fish', id, base: got.id, grade, size, old, spot: f.spot });
}

export function fishCancel(st, a, now, ev) {
  if (!st.fishing) deny('not_fishing');
  st.fishing = null;
  ev.push({ type: 'fish_cancel' });
}
