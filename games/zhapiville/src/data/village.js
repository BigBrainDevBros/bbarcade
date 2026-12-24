/* 村庄成长的数：第四项以后的工程、它们的好处、几档史莱姆、小活动。只有数，规则在 rules/village.js。
   村庄等级 = 1 + 这个镇修好的工程数，直接从捐献的账上数出来，不另外存：老镇捐过的、修好的全都算。
   （content.js 会读这里，所以这里不能反过来读 content.js。） */
const MIN = 60 * 1000, HOUR = 60 * MIN;

/* 接在钟楼、喷泉、渔船后面，还是一项一项按顺序修。key 会进库里的账，定了就不能改名；一样东西一共要多少不能超过 100000（库里的规矩）。
   铜板逐项变大，是全镇一起花钱的大头；材料挑前面用得少的。site：盖在哪块工地上（大喷泉、大钟楼、大帆船是在老地方翻修）。 */
export const MORE_PROJECTS = [
  { key: 'bakery',      name: '面包房', site: 'bakery',      need: { wood: 300, stone: 200, wheat: 80, coins: 10000 },          perk: '每人每天领一个热面包' },
  { key: 'market',      name: '集市棚', site: 'market',      need: { wood: 400, hardwood: 30, fiber: 200, dye: 10, coins: 14000 }, perk: '每天三样东西可以换' },
  { key: 'greenhouse',  name: '温室',   site: 'greenhouse',  need: { wood: 300, stone: 300, ore_copper: 40, coins: 18000 },     perk: '冬天也能种夏天的菜' },
  { key: 'lighthouse',  name: '灯塔',   site: 'lighthouse',  need: { stone: 600, ore_iron: 40, coins: 22000 },                  perk: '夜里亮，夜钓好鱼更多' },
  { key: 'garden',      name: '花园',   site: 'garden',      need: { wood: 300, flower: 120, dye: 30, coins: 26000 },           perk: '摸蛋多热一点' },
  { key: 'fountain2',   name: '大喷泉', site: 'fountain',    need: { stone: 800, amber: 30, ore_copper: 80, coins: 30000 },     perk: '浇一次水再多湿 1 小时' },
  { key: 'clock2',      name: '大钟楼', site: 'clock_tower', need: { stone: 700, hardwood: 80, ore_iron: 60, coins: 36000 },    perk: '野外多一颗心，整点报时' },
  { key: 'boat2',       name: '大帆船', site: 'boat',        need: { hardwood: 150, fiber: 400, silk: 60, coins: 42000 },       perk: '稀有的鱼多三成' },
  { key: 'observatory', name: '观星台', site: 'observatory', need: { stone: 900, goldwood: 12, ore_gold: 30, coins: 50000 },    perk: '看得到七天的活动，流星夜多许一个愿' },
];
/* 好处的数。名字是新的，老的那几处加总（perkSum / perkMul）认不到就当没有 */
export const MORE_PERKS = {
  bakery: { bread: 1 }, market: { swap: 3 }, greenhouse: { green: 1 }, lighthouse: { nightFish: 1.4 }, garden: { pat: 1 },
  fountain2: { wetMs: HOUR }, clock2: { hp: 2 }, boat2: { rareFish: 1.3 }, observatory: { wish: 1 },
};
/* 翻修的那几项顶掉谁的画 */
export const UPGRADE = { fountain2: 'fountain', clock2: 'clock_tower', boat2: 'boat' };

/* 工地占的格子（镇内坐标，左上角 + 宽高），别的东西别往这上面放。改了要同时改 maps.js 里的落脚点 */
export const SITES = [
  { key: 'clock_tower', x: 33, y: 21, w: 5, h: 5 }, { key: 'fountain', x: 26, y: 24, w: 4, h: 3 }, { key: 'boat', x: 54, y: 38, w: 7, h: 6 },
  { key: 'bakery', x: 8, y: 17, w: 5, h: 3 }, { key: 'market', x: 42, y: 17, w: 5, h: 3 }, { key: 'greenhouse', x: 47, y: 17, w: 5, h: 3 },
  { key: 'lighthouse', x: 54, y: 30, w: 2, h: 6 }, { key: 'garden', x: 17, y: 35, w: 9, h: 2 }, { key: 'observatory', x: 62, y: 18, w: 5, h: 6 },
];
/* 新工地上房子的落脚点（格子，锚点在脚底中间） */
export const SITE_AT = { bakery: [10.5, 19.7], market: [44.4, 19.7], greenhouse: [49.8, 19.7], garden: [21.5, 36.9], lighthouse: [54.9, 35.4], observatory: [64.3, 23] };

/* 集市棚：每天从这里挑三样，每样每人一天换一次。两边按合理价几乎一样多，换来的从不比拿出去的贵，所以倒来倒去赚不到铜板 */
export const SWAPS = [
  [['wood', 12], ['hardwood', 3]], [['stone', 9], ['ore_iron', 2]], [['berry', 10], ['honey', 2]], [['fiber', 20], ['silk', 2]],
  [['mushroom', 4], ['dye', 2]], [['herb', 5], ['amber', 1]], [['gel', 5], ['ore_copper', 3]], [['spore', 4], ['ore_iron', 2]],
  [['wheat', 5], ['dye', 2]], [['flower', 7], ['silk', 2]], [['ore_copper', 4], ['ore_iron', 2]],
];

/* 史莱姆（和雪绒球）的五档：0 档就是原来的样子，一个数都不变。from = 村庄到几级才有。
   hp 按倍数、atk 和经验按加数；掉的铜板一个不多，多出来的都是料。蘑菇怪不分档，留给新来的人。 */
export const TIERS = [
  null,
  { from: 4,  crown: '铜冠', hp: 1.5,  atk: 0, xp: 1 },
  { from: 7,  crown: '银冠', hp: 2,    atk: 0, xp: 2 },
  { from: 10, crown: '金冠', hp: 2.6,  atk: 1, xp: 3 },
  { from: 12, crown: '宝冠', hp: 3.25, atk: 1, xp: 4 },
];
/* 每一档多一次掉料的机会：[东西, 几个, 多大机会] */
export const TIER_DROPS = {
  slime:  [null, ['fiber', 2, 1],         ['ore_copper', 1, 0.3], ['amber', 1, 0.12], ['amber', 1, 0.2]],
  slimep: [null, ['ore_copper', 1, 0.3],  ['ore_iron', 1, 0.25],  ['silk', 1, 0.3],   ['ore_gold', 1, 0.15]],
  puff:   [null, ['ore_iron', 1, 0.25],   ['dye', 1, 0.3],        ['honey', 1, 0.3],  ['ore_gold', 1, 0.2]],
};

/* 活动里才有的怪：不进平时的名单，只在那一阵认。一人一只只算一回（cdMs 不到一天，第二天又能打） */
export const EVENT_MOBS = {
  mini: { ev: 'rain', count: 12, def: { name: '小史莱姆', hp: 2,  atk: 1, speed: 40, cdMs: 20 * HOUR, stamina: 0, xp: 1, drop: [['gel', 1]] } },
  gold: { ev: 'gold', count: 1,  def: { name: '金史莱姆', hp: 30, atk: 2, speed: 50, cdMs: 20 * HOUR, stamina: 0, xp: 12, drop: [['gel', 3], ['ore_gold', 1]] } },
};

/* 小活动：哪天有、是哪一种，按“镇 + 日期”算，谁算都一样，不用服务器。from 几级才轮得到；h 几点到几点（UTC+8，跨零点写 27 = 次日 3 点；没写 = 一整天） */
export const EVENTS = {
  rain:    { name: '史莱姆雨', from: 2,  h: [17, 22], say: '傍晚五点到十点，镇外落下一批小史莱姆' },
  harvest: { name: '丰收日',   from: 2,  say: '今天种下的菜，一种下就长好了两成' },
  tide:    { name: '渔汛',     from: 3,  say: '今天少见的鱼、稀有的鱼都多' },
  firefly: { name: '萤火虫夜', from: 4,  h: [19, 28], say: '晚上七点起，野莓、蘑菇、草药、花都多采一个' },
  ore:     { name: '矿光日',   from: 5,  say: '今天石头、铜矿、铁矿都多敲一块' },
  meteor:  { name: '流星夜',   from: 7,  h: [19, 28], say: '晚上七点起，对着流星许个愿' },
  gold:    { name: '金史莱姆', from: 10, h: [12, 24], say: '中午起，镇外来了一只金史莱姆' },
};
/* 村庄几级，一周里有几天有活动（下标 = 等级） */
export const EVENT_DAYS = [0, 0, 2, 2, 3, 3, 4, 4, 5, 5, 6, 6, 6, 7];
export const EVENT_NUM = { harvest: 0.2, tide: 1.6, wishXp: 10, fishCap: 2 };
/* 许愿掉下来的东西：[东西, 几个] */
export const WISHES = [['amber', 1], ['silk', 2], ['dye', 3], ['honey', 2], ['ore_gold', 1], ['hardwood', 3]];
export const NIGHT = [19, 5];   /* 灯塔管的“夜里”：19 点到次日 5 点 */
