/* 游客模式里的“城里人”：9 个假邻居、他们地块的快照、他们在交易行挂的单。
   全部由（邻居编号, 第几天, 时间）算出来，不存档：同一时刻谁来看都一样，刷新页面也不会跳。 */
import { CROPS, ITEMS, FISH, FORAGE, RECIPES, WATER, PLOT, NODES2, NODES3, ECON, CONTESTS, HOME, FURNITURE, townName } from '../data/content.js';
import { dayIndex, dayStart, season, ORIGIN, DAY_MS } from '../rules/time.js';
import { randAt, hashStr } from '../rules/rng.js';

export const NEIGHBORS = [
  { uid: 'npc_1', name: '小芳',   slot: 1, look: { skin: 0, hair: 3, hairStyle: 2, shirt: 1, pants: 2 }, style: 'tidy' },
  { uid: 'npc_2', name: '老王',   slot: 2, look: { skin: 2, hair: 6, hairStyle: 0, shirt: 4, pants: 1 }, style: 'big' },
  { uid: 'npc_3', name: '阿杰',   slot: 3, look: { skin: 1, hair: 0, hairStyle: 1, shirt: 2, pants: 0 }, style: 'mixed' },
  { uid: 'npc_4', name: '豆豆',   slot: 4, look: { skin: 0, hair: 2, hairStyle: 3, shirt: 6, pants: 3 }, style: 'small' },
  { uid: 'npc_5', name: '林奶奶', slot: 5, look: { skin: 1, hair: 7, hairStyle: 2, shirt: 5, pants: 4 }, style: 'tidy' },
  { uid: 'npc_6', name: '大熊',   slot: 6, look: { skin: 3, hair: 1, hairStyle: 0, shirt: 0, pants: 5 }, style: 'big' },
  { uid: 'npc_7', name: '米粒',   slot: 7, look: { skin: 0, hair: 4, hairStyle: 3, shirt: 7, pants: 2 }, style: 'small' },
  { uid: 'npc_8', name: '阿秋',   slot: 8, look: { skin: 2, hair: 5, hairStyle: 1, shirt: 3, pants: 1 }, style: 'mixed' },
  { uid: 'npc_9', name: '石头哥', slot: 9, look: { skin: 3, hair: 0, hairStyle: 0, shirt: 2, pants: 0 }, style: 'big' },
];

const r = (...keys) => randAt(hashStr(keys.join('|')), 0);

/** 这一季能种的作物 */
function seasonCrops(now) {
  const s = season(now);
  return Object.keys(CROPS).filter(id => CROPS[id].seasons.includes(s));
}

/**
 * 某个邻居此刻的地块快照：形状和 state.plot 一样，世界可以直接用 rules.cellView({ plot }, x, y, now) 画。
 * 每块田按“种下→长熟→过一会收掉→再种”循环，相位由邻居和格子定，所以一直在变但不会乱跳。
 */
export function neighborPlot(nb, now, helped) {
  const crops = seasonCrops(now);
  const day = dayIndex(now);
  const cells = {};
  // 每个邻居有自己的田块形状：tidy 整齐一大片、big 几乎种满、small 一小块、mixed 东一块西一块
  const shape = {
    tidy: (x, y) => x >= 1 && x <= 6 && y >= 1 && y <= 3,
    big: (x, y) => y <= 4,
    small: (x, y) => x >= 2 && x <= 4 && y >= 2 && y <= 3,
    mixed: (x, y) => (x + y) % 3 !== 0 && y >= 1,
  }[nb.style] || (() => false);
  for (let y = 0; y < PLOT.h; y++) {
    for (let x = 0; x < PLOT.w; x++) {
      if (!shape(x, y)) continue;
      const key = x + ',' + y;
      // 一行种同一种，看起来像人种的
      const id = crops[Math.floor(r(nb.uid, day, 'row', y) * crops.length)];
      const def = CROPS[id];
      const cycle = def.growMs * 1.4; // 熟了以后留 40% 的时间给“还没来得及收”
      const phase = Math.floor(r(nb.uid, key) * cycle);
      const k = Math.floor((now - phase) / cycle);
      const at = k * cycle + phase;
      // 空着的格子（偶尔）：只锄了地
      if (r(nb.uid, key, day, 'empty') < 0.08) { cells[key] = { tilled: true, wetUntil: helped && helped[key] ? helped[key] + WATER.wetMs : 0, crop: null }; continue; }
      // 大多数时候邻居很勤快，整个生长期都是湿的；有些格子（按天定）他们忘了浇，等着你去帮
      const lazy = r(nb.uid, key, day, 'dry') < 0.25;
      const h = helped && helped[key];
      cells[key] = {
        tilled: true,
        wetUntil: h ? Math.max(h + WATER.wetMs, lazy ? 0 : at + WATER.wetMs * 4) : lazy ? 0 : at + WATER.wetMs * 4,
        crop: { id, plantedAt: at, at, grown: 0, harvests: 0 },
      };
    }
  }
  return { cells };
}

/** 邻居现在在不在线（按半小时换一次，大约一半在） */
export function neighborOnline(nb, now) {
  return r(nb.uid, Math.floor(now / (30 * 60 * 1000))) < 0.5;
}

// ---------------------------------------------------------------------------
// 交易行假挂单：每个邻居每天挂 3..5 单，价格在合理价的 0.85..1.35 倍之间浮动
// ---------------------------------------------------------------------------
function sellables(now) {
  const s = season(now);
  const out = [];
  for (const id of Object.keys(CROPS)) if (CROPS[id].seasons.includes(s)) out.push(id);
  for (const id of Object.keys(FISH)) if (id !== 'boot' && FISH[id].seasons.includes(s)) out.push(id);
  out.push(...Object.keys(FORAGE));
  out.push(...Object.keys(RECIPES));
  return out;
}

export function npcListings(now) {
  const day = dayIndex(now);
  const pool = sellables(now);
  const rows = [];
  for (const nb of NEIGHBORS.concat(NEIGHBORS2)) {
    const n = (nb.town === 'T2' ? 1 : 3) + Math.floor(r(nb.uid, day, 'n') * 3);
    for (let i = 0; i < n; i++) {
      const item = pool[Math.floor(r(nb.uid, day, i, 'item') * pool.length)];
      const value = ITEMS[item].value;
      const price = Math.max(1, Math.round(value * (0.85 + 0.5 * r(nb.uid, day, i, 'p'))));
      const cheap = value < 60;
      const qty = 1 + Math.floor(r(nb.uid, day, i, 'q') * (cheap ? 20 : 5));
      rows.push({ id: 'npc:' + day + ':' + nb.uid + ':' + i, item, qty, price, sellerName: nb.name, sellerUid: nb.uid, at: dayStart(now) + i * 1000 });
    }
  }
  return rows;
}

/**
 * 玩家自己的挂单被“邻居”买走多少：把 [from, to) 切成 5 分钟一段，每段按价格高低掷一次。
 * 价格 ≤ 合理价时大约每 20 分钟卖出一份；到 1.6 倍就没人买了。
 * 返回 [{ at, n, buyer }]，seed 用挂单 id，确定性的（测试好写，刷新也不会多卖）。
 */
export function simulateBuyers(listing, from, to) {
  const STEP = 5 * 60 * 1000;
  const value = ITEMS[listing.item] ? ITEMS[listing.item].value : 1;
  const ratio = listing.price / Math.max(1, value);
  const p = ratio >= 1.6 ? 0 : Math.min(0.5, 0.25 * Math.min(2, (1.6 - ratio) / 0.6));
  const out = [];
  let left = listing.qty;
  const first = Math.floor(from / STEP) + 1;
  const last = Math.floor(to / STEP);
  // 离线太久也只补算 2 天，免得循环太长
  for (let k = Math.max(first, last - 576); k <= last && left > 0; k++) {
    if (randAt(hashStr(listing.id), k) >= p) continue;
    const n = Math.min(left, 1 + Math.floor(randAt(hashStr(listing.id + 'n'), k) * Math.max(1, Math.ceil(listing.qty / 5))));
    const buyer = NEIGHBORS[Math.floor(randAt(hashStr(listing.id + 'b'), k) * NEIGHBORS.length)].name;
    out.push({ at: k * STEP, n, buyer });
    left -= n;
  }
  return out;
}


// ===========================================================================
// 完整版：另一座城、野外被抢、摊位、工程、比赛、留言、家
// ===========================================================================
export const NEIGHBORS2 = [
  { uid: 'npc_t2_1', name: '小满', slot: 0, look: { skin: 1, hair: 2, hairStyle: 1, shirt: 3, pants: 1, hat: 0 }, style: 'tidy' },
  { uid: 'npc_t2_2', name: '阿木', slot: 1, look: { skin: 2, hair: 0, hairStyle: 0, shirt: 7, pants: 4, hat: 1 }, style: 'big' },
  { uid: 'npc_t2_3', name: '桃子', slot: 2, look: { skin: 0, hair: 4, hairStyle: 3, shirt: 5, pants: 2, hat: 2 }, style: 'small' },
  { uid: 'npc_t2_4', name: '老周', slot: 3, look: { skin: 3, hair: 6, hairStyle: 0, shirt: 1, pants: 0, hat: -1 }, style: 'mixed' },
  { uid: 'npc_t2_5', name: '星星', slot: 4, look: { skin: 1, hair: 5, hairStyle: 2, shirt: 4, pants: 3, hat: 3 }, style: 'tidy' },
  { uid: 'npc_t2_6', name: '二丫', slot: 5, look: { skin: 0, hair: 3, hairStyle: 3, shirt: 6, pants: 5, hat: -1 }, style: 'small' },
  { uid: 'npc_t2_7', name: '大鹏', slot: 6, look: { skin: 2, hair: 1, hairStyle: 0, shirt: 0, pants: 1, hat: 1 }, style: 'big' },
  { uid: 'npc_t2_8', name: '阿青', slot: 7, look: { skin: 1, hair: 7, hairStyle: 1, shirt: 2, pants: 2, hat: -1 }, style: 'mixed' },
  { uid: 'npc_t2_9', name: '胖虎', slot: 8, look: { skin: 3, hair: 0, hairStyle: 0, shirt: 3, pants: 0, hat: 0 }, style: 'big' },
].map((n) => ({ ...n, town: 'T2' }));
for (const n of NEIGHBORS) { n.town = 'T1'; if (n.look.hat === undefined) n.look.hat = -1; }
export const ALL_NPCS = NEIGHBORS.concat(NEIGHBORS2);
export const npcById = (uid) => ALL_NPCS.find((n) => n.uid === uid) || null;
export const FAKE_TOWNS = [{ id: 'T1', name: townName('T1') }, { id: 'T2', name: townName('T2') }];

// ---- 二三级野外：假邻居陆续采走。上午少、晚上多：到 20 点二级大约剩三成，三级只剩一两个
export function wildTaken(level, now, town = 'T1') {
  const table = level === 3 ? NODES3 : NODES2;
  const d = dayIndex(now), start = dayStart(now);
  const p = level === 3 ? 0.92 : 0.85;
  const out = [];
  for (const [kind, def] of Object.entries(table)) {
    for (let n = 0; n < def.count; n++) {
      const id = 'w' + level + ':' + kind + ':' + n;
      if (r(town, id, d, 'take') >= p) continue;
      const u = r(town, id, d, 'when');
      const at = start + 2 * 3600e3 + 16 * 3600e3 * Math.pow(u, level === 3 ? 0.6 : 0.8);
      if (at <= now) out.push(id);
    }
  }
  return out;
}

// ---- 摊位：每天 5、6 个假邻居（两座城的人都有）占着
export function npcStalls(now) {
  const d = dayIndex(now);
  const n = 5 + Math.floor(r('stalls', d) * 2);
  const slots = [...Array(ECON.stallCount).keys()].sort((a, b) => r('slot', d, a) - r('slot', d, b)).slice(0, n);
  const people = ALL_NPCS.slice().sort((a, b) => r('who', d, a.uid) - r('who', d, b.uid)).slice(0, n);
  const until = dayStart(now) + DAY_MS;
  return slots.map((slot, i) => ({ slot, uid: people[i].uid, name: people[i].name, look: people[i].look, until }));
}

// ---- 比赛：每个假邻居这一季最后会有的分数，按一周的进度慢慢涨
const WEEK_MS = 7 * DAY_MS;
export function npcScore(nb, week, now) {
  const final = Math.floor(10 + r(nb.uid, week, 'score') * 110);
  const t = Math.max(0, Math.min(1, (now - (ORIGIN + week * WEEK_MS)) / WEEK_MS));
  return Math.floor(final * t);
}

// ---- 工程：假邻居每天捐大约需要量的 18%（六天左右能盖好一个，你捐了会更快）
export const NPC_DONATE_PER_DAY = 0.18;
export const NPC_DONORS = NEIGHBORS.slice(0, 6);

// ---- 留言板：每天两三条假留言
const NOTE_LINES = ['今天的萝卜长得真好', '谁有多的木头？想换点石头', '河边钓到一条大鲤鱼！', '交易行的南瓜有点贵啊', '晚上一起去野外吗',
  '钟楼快盖好了，大家加油', '新做了一顶草帽', '有人要野莓吗，摘多了', '今天好累，早点睡了', '喷泉那边好凉快', '求一件蓝上衣', '谁家的番茄红了'];
export function npcNotes(now, town = 'T1') {
  const d = dayIndex(now);
  const people = town === 'T2' ? NEIGHBORS2 : NEIGHBORS;
  const out = [];
  for (const dd of [d - 1, d]) {
    const n = 2 + Math.floor(r(town, 'notes', dd) * 2);
    for (let i = 0; i < n; i++) {
      const nb = people[Math.floor(r(town, 'nw', dd, i) * people.length)];
      const at = Math.floor(dayStart(ORIGIN + dd * DAY_MS + 1) + (3 + 16 * r(town, 'nt', dd, i)) * 3600e3);
      if (at > now) continue;
      out.push({ id: 'npc:' + dd + ':' + i, uid: nb.uid, name: nb.name, look: nb.look, text: NOTE_LINES[Math.floor(r(town, 'nl', dd, i) * NOTE_LINES.length)], at, mine: false });
    }
  }
  return out;
}

// ---- 家：假邻居家里摆的家具，和他们给你留言本写的话
export function npcHome(nb) {
  const pool = ['f_table', 'f_chair', 'f_shelf', 'f_lamp', 'f_plant', 'f_clock', 'f_painting', 'f_rug', 'f_cushion', 'f_curtain'];
  const items = [{ id: 'f_bed', x: 0, y: 1 }, { id: 'f_wardrobe', x: 8, y: 1 }];
  const tries = [[3, 2], [5, 2], [2, 4], [6, 4], [3, 0], [6, 0], [7, 3], [1, 3]];
  for (let i = 0; i < tries.length; i++) {
    if (r(nb.uid, 'f', i) < 0.35) continue;
    const id = pool[Math.floor(r(nb.uid, 'fi', i) * pool.length)];
    const f = FURNITURE[id];
    const [x, y] = tries[i];
    if (f.wall && y !== 0) continue;
    if (!f.wall && y === 0) continue;
    if (x + f.w > HOME.w || y + f.h > HOME.h) continue;
    if (items.some((o) => { const g = FURNITURE[o.id]; const k1 = f.flat ? 1 : f.wall ? 2 : 3, k2 = g.flat ? 1 : g.wall ? 2 : 3; return k1 === k2 && x < o.x + g.w && o.x < x + f.w && y < o.y + g.h && o.y < y + f.h; })) continue;
    if (!f.wall && HOME.door.x >= x && HOME.door.x < x + f.w && HOME.door.y >= y && HOME.door.y < y + f.h) continue;
    items.push({ id, x, y });
  }
  return items;
}
const SIGN_LINES = ['来串门啦', '你家布置得真好看', '路过，借个凳子坐坐', '下次一起钓鱼', '谢谢上次帮我浇水', '你的萝卜好大', '好温馨的小屋'];
/** 假邻居给 uid 家留言本写的话（每个邻居隔几天来一次） */
export function npcSigns(uid, now) {
  const d = dayIndex(now);
  const out = [];
  for (let dd = d - 6; dd <= d; dd++) {
    for (const nb of NEIGHBORS) {
      if (nb.uid === uid || r(uid, nb.uid, dd, 'sign') >= 0.06) continue;
      const at = Math.floor(dayStart(ORIGIN + dd * DAY_MS + 1) + (4 + 14 * r(uid, nb.uid, dd, 'st')) * 3600e3);
      if (at > now) continue;
      out.push({ name: nb.name, text: SIGN_LINES[Math.floor(r(uid, nb.uid, dd, 'sl') * SIGN_LINES.length)], at });
    }
  }
  return out;
}

/** 这一季的比赛主题（给假数据用） */
export function contestOf(now) { return CONTESTS[season(now)]; }
