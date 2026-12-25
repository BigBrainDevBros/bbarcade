/* 种地：锄、种、浇、收、铲，以及世界画地块要用的 cellView。

   生长不靠定时器：作物记着“到 at 这一刻已经长了 grown 毫秒”，读的时候按湿 / 干两种速度补算到 now。
   浇水、种下这些会改变速度的时刻先“结算”一次（把 grown 推到 now，at = now），
   所以 [at, now] 这段里 wetUntil 一定是同一个值，积分只有“先湿后干”一种形状，好算也好重放。 */
import { CROPS, ITEMS, PLOT, WATER, MASTERY, CRAFT_UP, SMALL_XP, GEAR } from '../data/content.js';
import { inSeason, headStart } from './village.js';
import { next } from './rng.js';
import { deny, needCell, give, take, count, addXp, addXpDaily, xpDayMut, stat, has, masters, craftStars, hasGear, perkSum, bumpContest } from './core.js';

/** 把作物的生长推到 now 时会是多少毫秒（不改东西） */
export function grownAt(cell, now) {
  const c = cell.crop;
  let g = c.grown || 0;
  const at = c.at || 0;
  if (now > at) {
    const wetEnd = Math.min(now, Math.max(at, cell.wetUntil || 0));
    g += (wetEnd - at) + (now - wetEnd) * WATER.dryRate;
  }
  return g;
}

/** 还要多久熟：先用掉剩下的湿时间，再按干的速度算 */
function msLeftOf(cell, now, need) {
  if (need <= 0) return 0;
  const wet = Math.max(0, (cell.wetUntil || 0) - now);
  if (need <= wet) return Math.ceil(need);
  return Math.ceil(wet + (need - wet) / WATER.dryRate);
}

function settle(cell, now) {
  if (!cell.crop) return;
  cell.crop.grown = Math.min(CROPS[cell.crop.id].growMs, grownAt(cell, now));
  cell.crop.at = now;
}

export function cropInfo(cell, now) {
  const c = cell && cell.crop;
  if (!c || !has(CROPS, c.id)) return null;
  const def = CROPS[c.id];
  const g = Math.min(def.growMs, grownAt(cell, now));
  const progress = def.growMs > 0 ? g / def.growMs : 1;
  const ripe = progress >= 1;
  let stage = 0;
  if (ripe) stage = 4;
  else for (let i = 0; i < def.stages.length; i++) if (progress >= def.stages[i]) stage = i;
  return { id: c.id, stage, ripe, progress, msLeft: ripe ? 0 : msLeftOf(cell, now, def.growMs - g), harvests: c.harvests || 0 };
}

/** 世界 / 界面用：{ tilled, wet, crop: null | { id, stage 0..4, ripe, progress 0..1, msLeft } }
 *  只读 state.plot，所以邻居地块的公开快照 { plot } 也能直接丢进来画。 */
export function cellView(state, x, y, now) {
  const cells = state && state.plot && state.plot.cells;
  const cell = cells && has(cells, x + ',' + y) ? cells[x + ',' + y] : null;
  if (!cell) return { tilled: false, wet: false, crop: null };
  return { tilled: !!cell.tilled, wet: (cell.wetUntil || 0) > now, crop: cropInfo(cell, now) };
}

/** 这一季能不能种这个种子（传了 st，镇上有温室的冬天也能种夏天的） */
export function plantable(seedId, now, st) {
  if (typeof seedId !== 'string' || !seedId.startsWith('seed_')) return false;
  const id = seedId.slice(5);
  return has(CROPS, id) && inSeason(CROPS[id], now, st);
}

function cellOf(st, a) {
  const key = needCell(a.x, a.y);
  st.plot = st.plot || { cells: {} };
  st.plot.cells = st.plot.cells || {};
  return { key, cell: has(st.plot.cells, key) ? st.plot.cells[key] : null };
}

/** 这一下锄头会锄到哪几格：平常就对着的那格；有好锄头是一排三格（v = 竖着的一排），出了自己的地、锄过了的跳过。界面画框也用它 */
export function tillCells(st, x, y, v) {
  const r = hasGear(st, 'hoe2') ? GEAR.hoe2.row : 0, cells = (st && st.plot && st.plot.cells) || {}, out = [];
  for (let i = -r; i <= r; i++) {
    const cx = v ? x : x + i, cy = v ? y + i : y, key = cx + ',' + cy;
    if (cx < 0 || cy < 0 || cx >= PLOT.w || cy >= PLOT.h || (has(cells, key) && cells[key] && cells[key].tilled)) continue;
    out.push({ x: cx, y: cy });
  }
  return out;
}

/** till { x, y, v? }：v = 人横着站，那一排就竖着锄（只有好锄头用得上） */
export function till(st, a, now, ev) {
  const { cell } = cellOf(st, a);
  if (cell && cell.tilled) deny('already_tilled');
  for (const c of tillCells(st, a.x, a.y, a.v === true)) {
    st.plot.cells[c.x + ',' + c.y] = { tilled: true, wetUntil: 0, crop: null };
    ev.push({ type: 'till', x: c.x, y: c.y });
  }
}

export function plant(st, a, now, ev) {
  const { cell } = cellOf(st, a);
  const seed = a.seed;
  if (typeof seed !== 'string' || !has(ITEMS, seed)) deny('bad_item');
  if (ITEMS[seed].cat !== 'seed') deny('not_seed');
  if (!cell || !cell.tilled) deny('not_tilled');
  if (cell.crop) deny('occupied');
  if (!plantable(seed, now, st)) deny('not_in_season');
  if (!canPlant(st, ITEMS[seed].crop)) deny('need_craft', '要精通种地才能种这个');
  if (count(st, seed) < 1) deny('not_enough', '没有这种种子了');
  take(st, seed, 1, ev);
  cell.crop = { id: ITEMS[seed].crop, plantedAt: now, at: now, grown: headStart(st, CROPS[ITEMS[seed].crop].growMs, now), harvests: 0 };
  addXpDaily(st, 'plant', SMALL_XP.plant, now, ev);
  ev.push({ type: 'plant', x: a.x, y: a.y, id: cell.crop.id });
}

/** 没精通种地时只能种这几样（已经种下的照样长、照样能收） */
export function canPlant(st, cropId) {
  return MASTERY.freeCrops.includes(cropId) || masters(st, 'farm');
}

/** 浇一次湿多久：基础 + 大水壶 + 喷泉 */
export function wetMsFor(st) {
  return WATER.wetMs + (hasGear(st, 'can2') ? GEAR.can2.wetMs : 0) + perkSum(st, 'wetMs');
}

/**
 * 帮浇水入账（被帮的人上线时由后端调）：helps = [{ x, y, by, at }]。
 * 每一格按“帮的那一刻”浇水：先结算到那一刻再变湿；那时已经湿着、或者格子不对就跳过。不会失败。
 */
export function applyHelpsMut(st, helps, now, ev) {
  const got = new Map();
  for (const h of Array.isArray(helps) ? helps : []) {
    if (!h || !Number.isInteger(h.x) || !Number.isInteger(h.y)) continue;
    const key = h.x + ',' + h.y;
    const cell = st.plot && st.plot.cells && has(st.plot.cells, key) ? st.plot.cells[key] : null;
    if (!cell || !cell.tilled) continue;
    let t = Number.isFinite(h.at) ? Math.min(now, h.at) : now;
    if (cell.crop && cell.crop.at > t) t = Math.min(now, cell.crop.at); // 那之后主人自己动过这格：从那时算起
    if ((cell.wetUntil || 0) > t) continue;
    settle(cell, t);
    cell.wetUntil = t + WATER.wetMs;
    const by = String(h.by || '邻居').slice(0, 24);
    got.set(by, (got.get(by) || 0) + 1);
  }
  for (const [by, n] of got) ev.push({ type: 'helped', by, n });
}

export function water(st, a, now, ev) {
  const { cell } = cellOf(st, a);
  if (!cell || !cell.tilled) deny('not_tilled');
  if ((cell.wetUntil || 0) > now) deny('already_wet');
  settle(cell, now); // 先按“干”的速度结算到现在，再变湿
  cell.wetUntil = now + wetMsFor(st);
  addXpDaily(st, 'water', SMALL_XP.water, now, ev);
  ev.push({ type: 'water', x: a.x, y: a.y });
}

export function harvest(st, a, now, ev) {
  const { key, cell } = cellOf(st, a);
  if (!cell || !cell.crop) deny('no_crop');
  const info = cropInfo(cell, now);
  if (!info) deny('no_crop');
  if (!info.ripe) deny('not_ripe');
  const def = CROPS[cell.crop.id];
  const n = def.yield + (next(st) < def.bonus + (masters(st, 'farm') ? MASTERY.farmBonus : 0) + craftStars(st, 'farm') * CRAFT_UP.farm ? 1 : 0);
  give(st, cell.crop.id, n, ev);
  ev.push({ type: 'crop', x: a.x, y: a.y, id: cell.crop.id, n });
  stat(st, 'harvested', n);
  bumpContest(st, 'harvest', n, now);
  addXp(st, def.xp, ev);
  const t = xpDayMut(st, now); if (t.plant > 0) t.plant--;     // 好好种到收的不算在“来回种”里头
  if (def.regrow && inSeason(def, now, st)) {
    // 番茄：回到阶段 3 开头再长一茬，水分保留
    cell.crop.grown = Math.floor(def.growMs * def.regrow);
    cell.crop.at = now;
    cell.crop.harvests = (cell.crop.harvests || 0) + 1;
  } else {
    // 过了季的番茄收完这一茬就没了（不然夏天种下能一直收到来年）
    // 收完地还是锄过的、水分也留着（补种马上能接着长，萝卜不用每茬都浇）
    st.plot.cells[key] = { tilled: true, wetUntil: cell.wetUntil || 0, crop: null };
  }
}

export function clear(st, a, now, ev) {
  const { key, cell } = cellOf(st, a);
  if (!cell || (!cell.crop && !cell.tilled)) deny('nothing_here');
  if (cell.crop) {
    // 铲掉作物，地还是锄过的
    st.plot.cells[key] = { tilled: true, wetUntil: cell.wetUntil || 0, crop: null };
  } else {
    delete st.plot.cells[key];
  }
  ev.push({ type: 'clear', x: a.x, y: a.y });
}
