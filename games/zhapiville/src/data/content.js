/* 小城 · 全部数值。id 一律以 CONTENT.md 为准；这里只定数。
   纯数据模块：不依赖任何东西，浏览器、Node、Deno 都能直接 import。

   定价的思路（模拟结果见 NOTES.md，脚本是 tests/sim/economy.mjs）：
   - 每样东西有一个“合理市场价” value，交易行的价格围着它转；
   - 收购站保底收购价 sell = value 的一半（四舍五入），所以挂交易行总是更赚，但要等人买；
   - 种子只在种子铺买，价格 buy。
   - 作物按“一天上线三次、每次十几分钟”的玩法看，每格每天的净收益大致在一个量级里：
     快的萝卜要一直守着，单次赚得少；慢的南瓜一天只能收一两次，但一次赚得多、省体力。 */

import { MORE_PROJECTS, MORE_PERKS } from './village.js';

const MIN = 60 * 1000;
const HOUR = 60 * MIN;

// ---------------------------------------------------------------------------
// 体力
// ---------------------------------------------------------------------------
/* 体力用光了什么都还能干，只是经验减半（见 core.js 的 spend / addXp）。它是“今天前一段长得快”，不是“今天只能玩到这儿”。 */
export const STAMINA = {
  max: 100,          // 每天 04:00 回满
  tiredXp: 0.5,      // 没体力时经验打几折
  till: 2,           // 锄地
  water: 1,          // 浇水
  plant: 0,          // 播种不耗体力，免得新手第一下就卡住
  harvest: 0,        // 收获不耗体力（收东西要爽）
  clear: 1,          // 铲掉
  fish: 2,           // 每甩一竿
  cook: 0,           // 做饭不耗体力（耗的是原料）
  eatCapPerDay: 120, // 每天靠吃东西最多补这么多，挡住“采野莓做果酱→吃→再采”无限刷
};

// ---------------------------------------------------------------------------
// 地块和浇水
// ---------------------------------------------------------------------------
export const PLOT = { w: 8, h: 6 };
export const WATER = {
  wetMs: 4 * HOUR,   // 浇一次湿 4 小时
  dryRate: 0.5,      // 干的地也会长，只是慢一半：忘了浇水不至于白种
};

// ---------------------------------------------------------------------------
// 作物：seasons 哪几季能种；growMs 浇着水从种下到成熟的时间；
// stages 阶段 0..3 开始的进度点（0..1），进度到 1 就是阶段 4 成熟；
// yield 一次收几个；bonus 多收一个的概率；regrow 收完回到的进度（番茄回到阶段 3 开头）。
// 收获物的物品 id = 作物 id，种子 = seed_<作物>。
// ---------------------------------------------------------------------------
export const CROPS = {
  turnip:  { name: '萝卜', seasons: ['spring', 'summer', 'autumn', 'winter'], growMs: 6 * MIN,   stages: [0, 0.2, 0.45, 0.7], yield: 1, bonus: 0.10, seed: 6,   value: 22,  xp: 1 },
  potato:  { name: '土豆', seasons: ['spring', 'winter'],                     growMs: 30 * MIN,  stages: [0, 0.2, 0.45, 0.7], yield: 2, bonus: 0.15, seed: 15,  value: 28,  xp: 2 },
  wheat:   { name: '小麦', seasons: ['spring', 'summer', 'autumn', 'winter'], growMs: 60 * MIN,  stages: [0, 0.2, 0.45, 0.7], yield: 2, bonus: 0.15, seed: 15,  value: 32,  xp: 2 },
  cabbage: { name: '白菜', seasons: ['spring', 'winter'],                     growMs: 2 * HOUR,  stages: [0, 0.2, 0.45, 0.7], yield: 1, bonus: 0.10, seed: 30,  value: 112, xp: 4 },
  tomato:  { name: '番茄', seasons: ['summer'],                               growMs: 2 * HOUR,  stages: [0, 0.2, 0.45, 0.7], yield: 2, bonus: 0.20, seed: 50,  value: 30,  xp: 2, regrow: 0.7 },
  cotton:  { name: '棉花', seasons: ['summer', 'autumn'],                     growMs: 3 * HOUR,  stages: [0, 0.2, 0.45, 0.7], yield: 3, bonus: 0.10, seed: 45,  value: 54,  xp: 5 },
  corn:    { name: '玉米', seasons: ['summer', 'autumn'],                     growMs: 5 * HOUR,  stages: [0, 0.2, 0.45, 0.7], yield: 2, bonus: 0.10, seed: 60,  value: 108, xp: 6 },
  pumpkin: { name: '南瓜', seasons: ['autumn'],                               growMs: 12 * HOUR, stages: [0, 0.2, 0.45, 0.7], yield: 1, bonus: 0.10, seed: 120, value: 410, xp: 12 },
};

// ---------------------------------------------------------------------------
// 鱼：spots 在哪钓；seasons 哪几季有；w 基础权重（越大越常见）；size 厘米范围。
// 打得越好（quality 越高）稀有鱼权重越高、破靴子越少、鱼越大。
// ---------------------------------------------------------------------------
export const FISH = {
  crucian:  { name: '鲫鱼', rarity: 'common',   spots: ['river', 'pond'], seasons: ['spring', 'summer', 'autumn', 'winter'], w: 40, value: 40,  size: [8, 22],  xp: 2 },
  carp:     { name: '鲤鱼', rarity: 'common',   spots: ['pond'],          seasons: ['spring', 'summer', 'autumn'],           w: 35, value: 50,  size: [20, 60], xp: 2 },
  shrimp:   { name: '河虾', rarity: 'common',   spots: ['river'],         seasons: ['spring', 'summer', 'autumn'],           w: 35, value: 44,  size: [3, 9],   xp: 2 },
  catfish:  { name: '鲶鱼', rarity: 'uncommon', spots: ['river', 'pond'], seasons: ['summer', 'autumn', 'winter'],           w: 12, value: 120, size: [30, 90], xp: 5 },
  trout:    { name: '鳟鱼', rarity: 'uncommon', spots: ['river'],         seasons: ['spring', 'autumn', 'winter'],           w: 12, value: 130, size: [25, 60], xp: 5 },
  eel:      { name: '鳗鱼', rarity: 'rare',     spots: ['river'],         seasons: ['summer', 'autumn'],                     w: 4,  value: 300, size: [40, 100], xp: 12 },
  goldfish: { name: '金鱼', rarity: 'legend',   spots: ['pond'],          seasons: ['spring', 'summer', 'autumn', 'winter'], w: 1,  value: 800, size: [5, 15],  xp: 25 },
  boot:     { name: '破靴子', rarity: 'junk',   spots: ['river', 'pond'], seasons: ['spring', 'summer', 'autumn', 'winter'], w: 10, value: 2,   size: [25, 30], xp: 0 },
};
// ---------------------------------------------------------------------------
// 鱼的长度有用：同一种鱼分三档，档次只看长度。
//   普通      就是原来那条鱼，id 不变（老存档、交易行里挂着的鱼照原价用）
//   大（_l）  长到这种鱼尺寸范围的八成以上；值 1.5 倍；比赛算 2 分
//   巨型（_xl）比平常最长的还长一截，很少见；值 4 倍；比赛算 5 分；能挂在家里墙上（见 FURNITURE）
// 各档是各自的物品，背包里分开叠。打得越好，越容易长、越容易碰上巨型。
// ---------------------------------------------------------------------------
export const FISH_SIZE = {
  bigAt: 0.8,                       // 长度过了范围的八成算大
  skill: 0.4, luck: 0.6,            // 长度 = 四成看打得好不好 + 六成看运气
  giantP: 0.025,                    // 打满分时钓到巨型的机会（× quality 的平方）
  giantLen: [1.15, 1.5],            // 巨型是平常最长的几倍
  grades: [
    { key: '',    name: '',     mul: 1,   score: 1, xp: 1 },
    { key: '_l',  name: '大',   mul: 1.5, score: 2, xp: 1.5 },
    { key: '_xl', name: '巨型', mul: 4,   score: 5, xp: 3 },
  ],
};
// 稀有度对 quality 的反应：权重 × (base + k × quality)
export const RARITY = {
  common:   { name: '常见',   base: 1.0, k: 0 },
  uncommon: { name: '少见',   base: 0.6, k: 0.8 },
  rare:     { name: '稀有',   base: 0.3, k: 1.4 },
  legend:   { name: '很稀有', base: 0.2, k: 1.6 },
  junk:     { name: '垃圾',   base: 1.5, k: -1.2 },
};

export const SPOTS = {
  river: { name: '小河' },
  pond:  { name: '池塘' },
};

export const FISHING = {
  biteMin: 3000,       // 甩竿后最快多久咬钩
  biteMax: 10000,       // 最慢
  windowMs: 30000,     // 咬钩后这么久内收竿都算数（包括小游戏和网络延迟），过了就跑了
  minGameMs: 3000,     // 小游戏最少要这么久：咬钩后 3 秒内交上来的 quality 按比例打折（防脚本秒收满分）
  catchBase: 0.4,      // 收竿时上钩的概率 = catchBase + catchK × quality
  catchK: 0.6,
};

// ---------------------------------------------------------------------------
// 野外节点（一级野外 w1）。count 节点数量和 CONTENT.md 一致；
// item 出什么、min..max 出几个、cdMs 采完多久再长、stamina 采一次耗多少。
// ---------------------------------------------------------------------------
export const NODES = {
  tree:     { name: '树',     count: 24, item: 'wood',     min: 2, max: 3, cdMs: 2 * HOUR,  stamina: 3, tool: 'axe',    xp: 1 },
  rock:     { name: '石头',   count: 16, item: 'stone',    min: 1, max: 3, cdMs: 3 * HOUR,  stamina: 3, tool: 'axe',    xp: 1 },
  bush:     { name: '莓果丛', count: 14, item: 'berry',    min: 2, max: 3, cdMs: 90 * MIN,  stamina: 2, tool: 'basket', xp: 1 },
  mushroom: { name: '蘑菇',   count: 8,  item: 'mushroom', min: 1, max: 2, cdMs: 4 * HOUR,  stamina: 1, tool: 'basket', xp: 2 },
  herb:     { name: '野菜',   count: 10, item: 'herb',     min: 1, max: 2, cdMs: 2 * HOUR,  stamina: 1, tool: 'basket', xp: 1 },
  flower:   { name: '野花',   count: 8,  item: 'flower',   min: 1, max: 2, cdMs: 3 * HOUR,  stamina: 1, tool: 'basket', xp: 1 },
  grass:    { name: '草丛',   count: 12, item: 'fiber',    min: 2, max: 4, cdMs: 45 * MIN,  stamina: 1, tool: 'hand',   xp: 1 },
  // 采矿：craft 'mine' 的节点，精通采矿每次多挖一块（MASTERY.mineBonus）；need 表示要精通采矿才挖得动（体验日里人人都行）
  copper:   { name: '铜矿',   count: 8,  item: 'ore_copper', min: 1, max: 2, cdMs: 3 * HOUR, stamina: 4, tool: 'pick', xp: 2, craft: 'mine' },
  iron:     { name: '铁矿',   count: 5,  item: 'ore_iron',   min: 1, max: 2, cdMs: 4 * HOUR, stamina: 5, tool: 'pick', xp: 3, craft: 'mine', need: 'mine' },
};
export const FORAGE = {
  wood:     { name: '木头', value: 16 },
  stone:    { name: '石头', value: 16 },
  berry:    { name: '野莓', value: 18 },
  mushroom: { name: '蘑菇', value: 40 },
  herb:     { name: '野菜', value: 24 },
  flower:   { name: '野花', value: 24 },
  fiber:    { name: '草茎', value: 8 },
};

// ---------------------------------------------------------------------------
// 配方：in 原料（{ id, n }，或者 { tag: 'fish', n } 表示任意一条鱼）；
// stamina 吃了补多少；value 合理市场价（大约原料价 × 1.3，做饭要有赚头但不离谱）。
// ---------------------------------------------------------------------------
export const RECIPES = {
  roast_potato:    { name: '烤土豆',   in: [{ id: 'potato', n: 1 }],                                       stamina: 15, value: 36 },
  salad:           { name: '野菜沙拉', in: [{ id: 'herb', n: 2 }, { id: 'tomato', n: 1 }],                 stamina: 25, value: 100 },
  grilled_fish:    { name: '烤鱼',     in: [{ tag: 'fish', n: 1 }],                                        stamina: 20, value: 52 },
  fish_soup:       { name: '鱼汤',     in: [{ tag: 'fish', n: 1 }, { id: 'cabbage', n: 1 }],               stamina: 45, value: 205 },
  bread:           { name: '面包',     in: [{ id: 'wheat', n: 2 }],                                        stamina: 20, value: 84 },
  corn_soup:       { name: '玉米浓汤', in: [{ id: 'corn', n: 1 }],                                         stamina: 35, value: 145 },
  pumpkin_pie:     { name: '南瓜派',   in: [{ id: 'pumpkin', n: 1 }, { id: 'wheat', n: 1 }],               stamina: 60, value: 580 },
  berry_jam:       { name: '莓果酱',   in: [{ id: 'berry', n: 4 }],                                        stamina: 15, value: 94 },
  mushroom_stew:   { name: '蘑菇炖菜', in: [{ id: 'mushroom', n: 2 }, { id: 'potato', n: 1 }],             stamina: 40, value: 140 },
  tomato_noodles:  { name: '番茄面',   in: [{ id: 'tomato', n: 2 }, { id: 'wheat', n: 1 }],                stamina: 35, value: 120 },
  shrimp_dumpling: { name: '虾饺',     in: [{ tag: 'shrimp', n: 2 }, { id: 'wheat', n: 1 }, { id: 'cabbage', n: 1 }], stamina: 50, value: 305 },
  // 完整版：用二三级野外东西做的三道菜（都要精通做饭）
  honey_bread:     { name: '蜂蜜面包', in: [{ id: 'bread', n: 1 }, { id: 'honey', n: 1 }],                  stamina: 40, value: 230 },
  truffle_stew:    { name: '松露炖菜', in: [{ id: 'truffle', n: 1 }, { id: 'mushroom', n: 1 }, { id: 'potato', n: 1 }], stamina: 55, value: 285 },
  lingzhi_soup:    { name: '灵芝汤',   in: [{ id: 'lingzhi', n: 1 }, { tag: 'fish', n: 1 }],                stamina: 90, value: 570 },
};

// 原料标签：配方里 { tag } 能用哪些物品，扣的时候先扣便宜的
export const TAGS = {
  // （大鱼也能下锅，巨型的不行：别一不小心把它炖了）
  fish: { name: '任意一条鱼', ids: ['crucian', 'carp', 'shrimp', 'catfish', 'trout', 'eel', 'goldfish'].flatMap((id) => [id, id + '_l']) },
  shrimp: { name: '河虾', ids: ['shrimp', 'shrimp_l'] },
};

export const TOOLS = {
  hand:   { name: '手' },
  hoe:    { name: '锄头' },
  can:    { name: '水壶' },
  rod:    { name: '鱼竿' },
  axe:    { name: '斧头' },
  basket: { name: '篮子' },
};

// ---------------------------------------------------------------------------
// 新手礼包：一包萝卜种子（萝卜四季都能种，所以哪一季进来都能马上种）+ 一点铜板
// ---------------------------------------------------------------------------
export const STARTER = {
  coins: 100,
  inv: { seed_turnip: 10 },
  ripe: { crop: 'turnip', cells: [[2, 5], [3, 5], [4, 5], [5, 5], [6, 5]] },   // 一进来地里就有熟的，走两步就能收
};

// 等级：累计经验到这么多就升到下一级（下标 = 当前等级 - 1）；每升一级体力上限 +2，最多 +40
export const LEVELS = [0, 20, 60, 130, 240, 400, 620, 900, 1250, 1700, 2250, 2900, 3700, 4600, 5600, 6800, 8200, 9800, 11600, 13600, 16000,
  18800, 22000, 25600, 29600, 34000, 38800, 44000, 49600, 55600];
export const STAMINA_PER_LEVEL = 2;

export const LIMITS = {
  stack: 9999,         // 一种东西最多攒这么多
  perAction: 99,       // 一次买 / 卖 / 做饭最多这么多
  coins: 99999999,
  name: 12,            // 名字最多 12 个字
};

export const LOOK = { skin: 4, hair: 8, hairStyle: 4, shirt: 8, pants: 6, hat: 5 }; // 每项可选个数（0..n-1）；hat 另外可以是 -1（不戴）

export const SEASON_NAMES = { spring: '春', summer: '夏', autumn: '秋', winter: '冬' };


// ===========================================================================
// 完整版（V2_SPEC.md）
// ===========================================================================

// ---------------------------------------------------------------------------
// 1. 专精：每人精通两门。没精通时只能做“人人都行”的那一档。
// ---------------------------------------------------------------------------
export const CRAFT_KINDS = {
  farm:   { name: '种地' },
  fish:   { name: '钓鱼' },
  cook:   { name: '做饭' },
  // 原来的“木工”：内部 id 还是 'wood'（老存档、交易行都不用动），显示成锻造师；skill 是“要精通锻造”这种句子里用的词
  wood:   { name: '锻造师', skill: '锻造' },
  tailor: { name: '裁缝' },
  mine:   { name: '采矿' },
  hunt:   { name: '打怪' },
};
/** “要精通 X”里的 X：一般就是手艺名，锻造师说成“锻造” */
export function craftSkill(kind) { const k = CRAFT_KINDS[kind]; return k ? k.skill || k.name : String(kind); }
export const MASTERY = {
  max: 2,
  changeFee: 500,               // 以后改专精：每换掉一门收这么多，一天最多改一次
  freeCrops: ['turnip', 'potato', 'wheat'],
  freeRecipes: ['roast_potato', 'grilled_fish', 'berry_jam'],
  freeFish: ['common', 'junk'], // 没精通钓鱼时只钓得到这两档
  farmBonus: 0.15,              // 精通种地：多收一个的概率再加这么多
  fishRare: 1.5,                // 精通钓鱼：少见 / 稀有 / 很稀有的权重再乘这么多
  mineBonus: 1,                 // 精通采矿：挖矿、捡石头每次最多多出一块
};

/** 职业升级：每升 every 级得一次，自己挑一门精通的手艺加一颗星，一门最多 max 颗。
 *  下面每门手艺的数都是“每颗星”加多少。换掉的手艺星还记着，换回来接着用。 */
export const CRAFT_UP = {
  every: 5,        // 几级一次（要改成别的级数只动这里）
  max: 3,
  farm: 0.15,      // 多收一个的概率
  fishBite: 0.12,  // 咬钩等的时间少这么多
  fishRare: 0.35,  // 少见以上的鱼的权重倍数再加这么多
  cook: 0.1,       // 每一份有这么大的机会多出一份
  wood: 0.1,       // 锻造每样材料少用这么多（至少还要 1 个）
  tailor: 0.1,     // 每一件有这么大的机会多出一件
  mine: 0.25,      // 多挖一块的概率
  huntDmg: 1,      // 每下多打几点
  huntDrop: 0.2,   // 多掉一个的概率
};
/** 种一格、浇一格、帮别人浇一格的经验（收成、做饭这些的经验在各自的表里） */
export const SMALL_XP = { plant: 1, water: 1, help: 1 };

// ---------------------------------------------------------------------------
// 1b. 体验日：新号的第一天，CRAFT_KINDS 里每门手艺都算精通；镇长来信，每门手艺做一件小事。
//     体验日过完（04:00 换日）或者玩家提前选了手艺（set_crafts）就结束，以后照专精的规矩来。
//     已经种下的东西照样长、照样能收；只有“新做”的事才看专精。
//     以后加手艺（采矿、打怪……）：CRAFT_KINDS 加一门 + 这里 steps 加一条，不用改代码。
//     step：id 步骤名（一般就是手艺名）；craft 哪门手艺；icon 物品图标；
//       need 要发生过的事件（每一条都要碰到过一次，先后不论；事件的字段都对得上才算，not 里的字段对上了不算）；
//       title 信里那一行；pc / touch 电脑和手机上怎么做（一句话）。
// ---------------------------------------------------------------------------
export const TRIAL = {
  lateMs: 6 * HOUR,                          // 建号时离 04:00 换日不到这么久：体验日顺延到第二天，别只体验几分钟
  kit: { wood: 6, fiber: 3, potato: 1 },     // 信里附的小礼包：够打一把木剑（或做一把椅子）、搓一团线、烤一个土豆
  steps: [
    { id: 'farm', craft: 'farm', icon: 'turnip', need: [{ type: 'plant' }, { type: 'water' }],
      title: '种一颗萝卜，浇浇水',
      pc: '按 2 拿锄头锄一格地，换萝卜种子种下，再按 3 拿水壶浇一下',
      touch: '底下选锄头点一格地，换萝卜种子种下，再选水壶浇一下' },
    { id: 'fish', craft: 'fish', icon: 'crucian', need: [{ type: 'fish', not: { id: 'boot' } }],
      title: '钓一条鱼',
      pc: '按 4 拿鱼竿，去镇东的小河或池塘边按 E，鱼漂沉下去再收',
      touch: '选鱼竿，走到镇东的小河或池塘边点水面，鱼漂沉下去再点' },
    { id: 'cook', craft: 'cook', icon: 'grilled_fish', need: [{ type: 'cook' }],
      title: '做一道菜',
      pc: '去家门口的灶台按 E，烤条鱼或者烤个土豆',
      touch: '点家门口的灶台，烤条鱼或者烤个土豆' },
    { id: 'wood', craft: 'wood', icon: 'sword_wood', need: [{ type: 'craft', by: 'wood' }],
      title: '打一把木剑',
      pc: '去镇中间的锻造台按 E，用信里附的木头打',
      touch: '点镇中间的锻造台，用信里附的木头打' },
    { id: 'tailor', craft: 'tailor', icon: 'thread', need: [{ type: 'craft', by: 'tailor' }],
      title: '搓一团线',
      pc: '去锻造台旁边的裁缝台按 E，用附的草茎搓',
      touch: '点锻造台旁边的裁缝台，用附的草茎搓' },
    { id: 'mine', craft: 'mine', icon: 'ore_copper', need: [{ type: 'gather', id: 'ore_copper' }],
      title: '挖一块铜矿',
      pc: '出镇东的牌坊去野外，找带橙色矿纹的石头按 E',
      touch: '出镇东的牌坊去野外，点带橙色矿纹的石头' },
    { id: 'hunt', craft: 'hunt', icon: 'gel', need: [{ type: 'hunt', kind: 'slime' }],
      title: '打倒一只史莱姆',
      pc: '在野外对着史莱姆按 E 挥剑，被它碰到会掉心',
      touch: '在野外点史莱姆，走近了就挥剑，被它碰到会掉心' },
  ],
};

// ---------------------------------------------------------------------------
// 3. 二级、三级野外：节点每天 04:00 刷新，全城共用，先到先得；每人每天有上限
// ---------------------------------------------------------------------------
export const WILD_LEVELS = {
  2: { kit: 'kit2', daily: 8, name: '深林' },
  3: { kit: 'kit3', daily: 2, name: '雪山' },
};
export const NODES2 = {
  hardwood: { name: '硬木树',   count: 10, item: 'hardwood', min: 1, max: 2, stamina: 3, xp: 3 },
  amber:    { name: '琥珀石',   count: 6,  item: 'amber',    min: 1, max: 1, stamina: 3, xp: 3 },
  truffle:  { name: '松露土堆', count: 6,  item: 'truffle',  min: 1, max: 2, stamina: 3, xp: 3 },
  honey:    { name: '野蜂窝',   count: 4,  item: 'honey',    min: 1, max: 2, stamina: 3, xp: 3 },
  silk:     { name: '桑树丛',   count: 8,  item: 'silk',     min: 1, max: 2, stamina: 3, xp: 3 },
  dye:      { name: '染料花',   count: 6,  item: 'dye',      min: 1, max: 2, stamina: 3, xp: 3 },
  gold:     { name: '金矿',     count: 4,  item: 'ore_gold', min: 1, max: 1, stamina: 5, xp: 5, craft: 'mine', need: 'mine' },
};
export const NODES3 = {
  lingzhi:  { name: '灵芝倒木', count: 4, item: 'lingzhi',  min: 1, max: 1, stamina: 5, xp: 8 },
  goldwood: { name: '金丝木',   count: 3, item: 'goldwood', min: 1, max: 1, stamina: 5, xp: 8 },
  lotus:    { name: '雪莲',     count: 3, item: 'lotus',    min: 1, max: 1, stamina: 5, xp: 8 },
  pearl:    { name: '大蚌',     count: 2, item: 'pearl',    min: 1, max: 1, stamina: 5, xp: 8 },
};
export const FORAGE2 = {
  hardwood: { name: '硬木',   value: 60 },
  amber:    { name: '琥珀',   value: 120 },
  truffle:  { name: '松露',   value: 150 },
  honey:    { name: '野蜂蜜', value: 90 },
  silk:     { name: '蚕丝',   value: 80 },
  dye:      { name: '染料花', value: 70 },
  lingzhi:  { name: '灵芝',   value: 400 },
  goldwood: { name: '金丝木', value: 350 },
  lotus:    { name: '雪莲',   value: 450 },
  pearl:    { name: '珍珠',   value: 600 },
};

// ---------------------------------------------------------------------------
// 2. 木工、裁缝：配方。合理价由原料价 × 1.3 自动算（见下面 ITEMS 那段）。
//    gear 工具：kit2/kit3 进野外，hoe2/can2/rod2 有效果；放背包里就生效，不消耗。
//    衣服 wear 以后解锁外观；家具摆在家里。
// ---------------------------------------------------------------------------
export const GEAR = {
  kit2: { name: '野外工具包' },
  kit3: { name: '高级工具包' },
  hoe2: { name: '好锄头' },
  can2: { name: '大水壶', wetMs: 2 * HOUR },
  rod2: { name: '好鱼竿', bite: 0.75, quality: 0.1 },
};
export const CLOTHES = {
  shirt_3: { name: '绿上衣',   slot: 'shirt', idx: 3 },
  shirt_4: { name: '蓝上衣',   slot: 'shirt', idx: 4 },
  shirt_5: { name: '紫上衣',   slot: 'shirt', idx: 5 },
  shirt_6: { name: '奶油上衣', slot: 'shirt', idx: 6 },
  shirt_7: { name: '石墨上衣', slot: 'shirt', idx: 7 },
  pants_3: { name: '草绿裤子', slot: 'pants', idx: 3 },
  pants_4: { name: '石墨裤子', slot: 'pants', idx: 4 },
  pants_5: { name: '沙色裤子', slot: 'pants', idx: 5 },
  hat_straw:  { name: '草帽',   slot: 'hat', idx: 0 },
  hat_cap:    { name: '鸭舌帽', slot: 'hat', idx: 1 },
  hat_flower: { name: '花环',   slot: 'hat', idx: 2 },
  hat_scarf:  { name: '头巾',   slot: 'hat', idx: 3 },
  hat_santa:  { name: '圣诞帽', slot: 'hat', idx: 4 },   // 圣诞礼物，见 XMAS
};
export const WARDROBE_FREE = { shirt: [0, 1, 2], pants: [0, 1, 2], hat: [] };

// 家具：w×h 占几格；wall 挂墙（只能放最上一排）；flat 贴地（可以和别的叠）；fixed 收不回背包
export const HOME = { w: 9, h: 6, door: { x: 4, y: 5 } };
export const FURNITURE = {
  f_bed:      { name: '床',     w: 2, h: 1, fixed: true },
  f_wardrobe: { name: '衣柜',   w: 1, h: 1, fixed: true },
  f_table:    { name: '桌子',   w: 2, h: 1 },
  f_chair:    { name: '椅子',   w: 1, h: 1 },
  f_shelf:    { name: '架子',   w: 1, h: 1 },
  f_lamp:     { name: '落地灯', w: 1, h: 1 },
  f_plant:    { name: '盆栽',   w: 1, h: 1 },
  f_clock:    { name: '座钟',   w: 1, h: 1 },
  f_painting: { name: '挂画',   w: 1, h: 1, wall: true },
  f_rug:      { name: '地毯',   w: 2, h: 2, flat: true },
  f_cushion:  { name: '坐垫',   w: 1, h: 1 },
  f_curtain:  { name: '窗帘',   w: 1, h: 1, wall: true },
  f_trophy:   { name: '奖杯',   w: 1, h: 1, value: 1000 },
  f_snowglobe: { name: '雪花水晶球', w: 1, h: 1 },   // 圣诞礼物：摆着它，整间屋子都飘雪
  f_train:     { name: '玩具小火车', w: 3, h: 2 },   // 圣诞礼物：自己绕着圈跑
};
export const HOME_START = [{ id: 'f_bed', x: 0, y: 1 }, { id: 'f_wardrobe', x: 8, y: 1 }];

export const CRAFTS = {
  // ---- 木工
  kit2:       { by: 'wood', in: [{ id: 'wood', n: 20 }, { id: 'stone', n: 10 }, { id: 'fiber', n: 10 }], out: { id: 'kit2', n: 1 } },
  kit3:       { by: 'wood', in: [{ id: 'hardwood', n: 8 }, { id: 'amber', n: 2 }, { id: 'stone', n: 20 }, { id: 'fiber', n: 10 }], out: { id: 'kit3', n: 1 } },
  hoe2:       { by: 'wood', in: [{ id: 'hardwood', n: 4 }, { id: 'stone', n: 10 }, { id: 'amber', n: 1 }], out: { id: 'hoe2', n: 1 } },
  can2:       { by: 'wood', in: [{ id: 'wood', n: 15 }, { id: 'stone', n: 10 }, { id: 'amber', n: 1 }], out: { id: 'can2', n: 1 } },
  rod2:       { by: 'wood', in: [{ id: 'hardwood', n: 3 }, { id: 'silk', n: 2 }, { id: 'fiber', n: 10 }], out: { id: 'rod2', n: 1 } },
  f_table:    { by: 'wood', in: [{ id: 'wood', n: 12 }], out: { id: 'f_table', n: 1 } },
  f_chair:    { by: 'wood', in: [{ id: 'wood', n: 6 }], out: { id: 'f_chair', n: 1 } },
  f_shelf:    { by: 'wood', in: [{ id: 'wood', n: 10 }, { id: 'stone', n: 2 }], out: { id: 'f_shelf', n: 1 } },
  f_lamp:     { by: 'wood', in: [{ id: 'wood', n: 4 }, { id: 'amber', n: 1 }, { id: 'stone', n: 2 }], out: { id: 'f_lamp', n: 1 } },
  f_plant:    { by: 'wood', in: [{ id: 'stone', n: 4 }, { id: 'flower', n: 2 }, { id: 'herb', n: 2 }], out: { id: 'f_plant', n: 1 } },
  f_clock:    { by: 'wood', in: [{ id: 'hardwood', n: 3 }, { id: 'amber', n: 1 }, { id: 'stone', n: 3 }], out: { id: 'f_clock', n: 1 } },
  f_painting: { by: 'wood', in: [{ id: 'wood', n: 3 }, { id: 'dye', n: 2 }, { id: 'flower', n: 2 }], out: { id: 'f_painting', n: 1 } },
  // ---- 锻造：剑。一档比一档要的料深：木头 → 铜矿 + 史莱姆凝胶 → 铁矿 + 蘑菇孢子 → 金矿 + 雪绒（三级野外）
  sword_wood:   { by: 'wood', in: [{ id: 'wood', n: 6 }], out: { id: 'sword_wood', n: 1 } },
  sword_copper: { by: 'wood', in: [{ id: 'ore_copper', n: 6 }, { id: 'wood', n: 4 }, { id: 'gel', n: 2 }], out: { id: 'sword_copper', n: 1 } },
  sword_iron:   { by: 'wood', in: [{ id: 'ore_iron', n: 8 }, { id: 'ore_copper', n: 2 }, { id: 'wood', n: 4 }, { id: 'spore', n: 3 }], out: { id: 'sword_iron', n: 1 } },
  sword_gold:   { by: 'wood', in: [{ id: 'ore_gold', n: 4 }, { id: 'ore_iron', n: 4 }, { id: 'hardwood', n: 2 }, { id: 'fluff', n: 2 }], out: { id: 'sword_gold', n: 1 } },
  // ---- 锻造：跑鞋。和剑一样一档比一档要的料深，多一份软的（草茎、孢子、蚕丝、雪绒）垫脚
  shoe_wood:    { by: 'wood', in: [{ id: 'wood', n: 6 }, { id: 'fiber', n: 4 }], out: { id: 'shoe_wood', n: 1 } },
  shoe_copper:  { by: 'wood', in: [{ id: 'ore_copper', n: 5 }, { id: 'fiber', n: 8 }, { id: 'gel', n: 2 }], out: { id: 'shoe_copper', n: 1 } },
  shoe_iron:    { by: 'wood', in: [{ id: 'ore_iron', n: 6 }, { id: 'ore_copper', n: 2 }, { id: 'fiber', n: 12 }, { id: 'spore', n: 3 }], out: { id: 'shoe_iron', n: 1 } },
  shoe_gold:    { by: 'wood', in: [{ id: 'ore_gold', n: 3 }, { id: 'ore_iron', n: 3 }, { id: 'silk', n: 2 }, { id: 'fluff', n: 3 }], out: { id: 'shoe_gold', n: 1 } },
  // ---- 裁缝
  cloth:      { by: 'tailor', in: [{ id: 'cotton', n: 2 }], out: { id: 'cloth', n: 1 } },
  thread:     { by: 'tailor', in: [{ id: 'fiber', n: 3 }], out: { id: 'thread', n: 1 } },
  shirt_3:    { by: 'tailor', in: [{ id: 'cloth', n: 2 }, { id: 'thread', n: 2 }, { id: 'herb', n: 2 }], out: { id: 'shirt_3', n: 1 } },
  shirt_4:    { by: 'tailor', in: [{ id: 'cloth', n: 2 }, { id: 'thread', n: 2 }, { id: 'dye', n: 1 }], out: { id: 'shirt_4', n: 1 } },
  shirt_5:    { by: 'tailor', in: [{ id: 'cloth', n: 2 }, { id: 'thread', n: 2 }, { id: 'dye', n: 2 }], out: { id: 'shirt_5', n: 1 } },
  shirt_6:    { by: 'tailor', in: [{ id: 'cloth', n: 2 }, { id: 'thread', n: 2 }, { id: 'silk', n: 1 }], out: { id: 'shirt_6', n: 1 } },
  shirt_7:    { by: 'tailor', in: [{ id: 'cloth', n: 2 }, { id: 'thread', n: 2 }, { id: 'stone', n: 2 }], out: { id: 'shirt_7', n: 1 } },
  pants_3:    { by: 'tailor', in: [{ id: 'cloth', n: 2 }, { id: 'thread', n: 1 }, { id: 'herb', n: 2 }], out: { id: 'pants_3', n: 1 } },
  pants_4:    { by: 'tailor', in: [{ id: 'cloth', n: 2 }, { id: 'thread', n: 1 }, { id: 'stone', n: 2 }], out: { id: 'pants_4', n: 1 } },
  pants_5:    { by: 'tailor', in: [{ id: 'cloth', n: 2 }, { id: 'thread', n: 1 }, { id: 'berry', n: 3 }], out: { id: 'pants_5', n: 1 } },
  hat_straw:  { by: 'tailor', in: [{ id: 'wheat', n: 6 }, { id: 'thread', n: 2 }], out: { id: 'hat_straw', n: 1 } },
  hat_cap:    { by: 'tailor', in: [{ id: 'cloth', n: 1 }, { id: 'thread', n: 2 }, { id: 'dye', n: 1 }], out: { id: 'hat_cap', n: 1 } },
  hat_flower: { by: 'tailor', in: [{ id: 'flower', n: 6 }, { id: 'thread', n: 1 }], out: { id: 'hat_flower', n: 1 } },
  hat_scarf:  { by: 'tailor', in: [{ id: 'cloth', n: 1 }, { id: 'silk', n: 1 }, { id: 'dye', n: 1 }], out: { id: 'hat_scarf', n: 1 } },
  f_rug:      { by: 'tailor', in: [{ id: 'cloth', n: 2 }, { id: 'thread', n: 4 }, { id: 'dye', n: 1 }], out: { id: 'f_rug', n: 1 } },
  f_cushion:  { by: 'tailor', in: [{ id: 'cloth', n: 1 }, { id: 'fiber', n: 4 }], out: { id: 'f_cushion', n: 1 } },
  f_curtain:  { by: 'tailor', in: [{ id: 'cloth', n: 2 }, { id: 'thread', n: 2 }], out: { id: 'f_curtain', n: 1 } },
};
// ---------------------------------------------------------------------------
// 2c. 圣诞礼物：镇中间那棵圣诞树下，每个账号领一份，三样里随机一样（机会一样大）。
//     只有这里有：做不出来，也没有哪家店卖；收购站不收，交易行随便买卖。
//     领到哪样、领没领过，由数据库说了算（supabase/zhapiville-xmas.sql）。截止时间和圣诞装扮（TOWN_XMAS）没关系。
// ---------------------------------------------------------------------------
export const XMAS = {
  year: 2026,
  from: Date.UTC(2026, 10, 30, 16),       // 北京时间 12 月 1 日 00:00
  until: Date.UTC(2026, 11, 31, 16),      // 北京时间 12 月 31 日 24:00
  gifts: ['hat_santa', 'f_snowglobe', 'f_train'],
  value: 2000,                            // 交易行里的参考价
};

export const MATERIALS = { cloth: { name: '布' }, thread: { name: '线' } };

// ---------------------------------------------------------------------------
// 2b. 采矿和打怪。矿石、怪掉的东西都算“采集”（cat forage），交易行、收购站、背包照常认。
//     value 合理价：铜矿比石头值钱一点；铁矿要精通采矿才挖得到，贵一些；金矿在二级野外，最稀。
//     怪掉的料主要是打剑用的，单卖不值几个钱（打一天怪的收入比种一天地少，图的是剑和好玩）。
// ---------------------------------------------------------------------------
export const ORES = {
  ore_copper: { name: '铜矿石', value: 40 },
  ore_iron:   { name: '铁矿石', value: 70 },
  ore_gold:   { name: '金矿石', value: 220 },
};
export const LOOT = {
  gel:   { name: '史莱姆凝胶', value: 24 },
  spore: { name: '蘑菇孢子',   value: 36 },
  fluff: { name: '雪绒',       value: 90 },
};
/* 剑：背包里有就生效，自动用最好的那把（tier 越大越好）。dmg = 精通打怪时一下打掉几点血。 */
export const WEAPONS = {
  sword_wood:   { name: '木剑', tier: 1, dmg: 2 },
  sword_copper: { name: '铜剑', tier: 2, dmg: 3 },
  sword_iron:   { name: '铁剑', tier: 3, dmg: 5 },
  sword_gold:   { name: '金剑', tier: 4, dmg: 7 },
};
/* 走路和跑。walk 平时走多快（像素 / 秒，一格 16）；按住 Shift 跑：没鞋只能小跑（× jog），有鞋按鞋算。跑不费体力。 */
export const MOVE = { walk: 90, jog: 1.15 };
/* 跑鞋：背包里有就穿着，自动穿最好的那双（tier 越大越好）。run = 按住 Shift 时是走路的几倍。 */
export const SHOES = {
  shoe_wood:   { name: '木屐',   tier: 1, run: 1.3 },
  shoe_copper: { name: '铜扣靴', tier: 2, run: 1.5 },
  shoe_iron:   { name: '铁掌靴', tier: 3, run: 1.75 },
  shoe_gold:   { name: '金翅靴', tier: 4, run: 2 },
};
/* 打怪。规则只认“打倒了哪只怪”（hunt 动作），一刀一刀的打斗在浏览器里演；
   规则这边管：这只怪刷新了没有（每人自己的冷却，跟一级野外的节点一样）、体力、每天的次数、打得是不是快得离谱。 */
export const HUNT = {
  stick: 1,           // 没有剑：随手捡根木棍打，一下 1 点
  unskilled: 2,       // 没精通打怪：拿着剑也只打 2 点（剑要精通了才好使）
  daily: 40,          // 每天最多从怪身上拿 40 次东西（打怪本身不限，打够了就不掉东西了）
  swingMs: 300,       // 挥一刀最快多久：打倒一只怪至少要 ceil(血 / 伤害) 刀
  burstMs: 2400,      // 限速的“存量”：一刀扫倒两只、连着打几只都认，只挡住脚本秒杀一片
  faintLoss: 0.5,     // 在野外被打晕：体力掉一半，什么东西都不掉
  // 下面几项只有浏览器用（血量不进存档：回城就满，晕倒的代价算在体力上）
  hp: 10,             // 5 颗心，一点 = 半颗
  regenMs: 5000,      // 一阵没挨打以后，每隔这么久回半颗心
  invulnMs: 1000,     // 挨一下以后这么久不再挨打
};
/* 怪的种类：hp 血；atk 碰一下掉几点（半颗心 = 1）；speed 追人多快（像素 / 秒，人走路见 MOVE.walk，怪都比人走得慢）；
   cdMs 打倒以后多久刷新；stamina 打倒一只耗的体力；drop 必掉的料 [少, 多]（精通了 pro）；coins 掉的铜板；
   rare 精通打怪才有的稀有掉落（概率 p）。 */
export const MOB_KINDS = {
  slime:  { name: '史莱姆',   hp: 4,  atk: 1, speed: 36, cdMs: 4 * MIN,  stamina: 2, xp: 1, drop: { id: 'gel', n: [1, 1], pro: [1, 2] },   coins: [2, 4], coinsPro: [4, 8], rare: { id: 'ore_copper', p: 0.15 } },
  shroom: { name: '蘑菇怪',   hp: 7,  atk: 1, speed: 32, cdMs: 6 * MIN,  stamina: 2, xp: 2, drop: { id: 'spore', n: [1, 1], pro: [1, 2] }, coins: [3, 5], coinsPro: [6, 11], rare: { id: 'ore_iron', p: 0.12 } },
  slimep: { name: '紫史莱姆', hp: 12, atk: 2, speed: 44, cdMs: 8 * MIN,  stamina: 3, xp: 3, drop: { id: 'gel', n: [2, 2], pro: [2, 3] },   coins: [5, 9], coinsPro: [10, 18], rare: { id: 'ore_iron', p: 0.2 } },
  puff:   { name: '雪绒球',   hp: 16, atk: 2, speed: 48, cdMs: 10 * MIN, stamina: 4, xp: 4, drop: { id: 'fluff', n: [1, 1], pro: [1, 2] }, coins: [8, 14], coinsPro: [16, 28], rare: { id: 'ore_gold', p: 0.12 } },
};
/* 每一级野外放几只什么怪（怪的 id：'m<级>:<种类>:<序号>'，比如 'm1:slime:3'）。小城、广场、家里没有怪。 */
export const MOBS = {
  1: { slime: 8, shroom: 5 },
  2: { shroom: 5, slimep: 6 },
  3: { puff: 6 },
};

// ---------------------------------------------------------------------------
// 4–10. 广场、电车、帮浇水、工程、比赛、好友、留言
// ---------------------------------------------------------------------------
export const ECON = {
  marketFee: 0.05,     // 交易行成交时卖家付 5%（至少 1）；租着摊位免
  stallRent: 150,      // 摊位一天的租金，到第二天 04:00
  stallCount: 12,
  tramFare: 2,
};
export const HELP = { stamina: 1, daily: 10 };
export const PROJECTS = [
  { key: 'clock_tower', name: '钟楼', need: { wood: 200, stone: 150, coins: 5000 }, perk: '体力上限 +10' },
  { key: 'fountain',    name: '喷泉', need: { stone: 300, amber: 10, coins: 8000 }, perk: '浇一次水多湿 1 小时' },
  { key: 'boat',        name: '渔船', need: { hardwood: 40, wood: 150, fiber: 100, coins: 6000 }, perk: '咬钩快两成' },
  ...MORE_PROJECTS,   // 第四项往后（村庄升级）：data/village.js
];
export const PERKS = {
  clock_tower: { stamina: 10 },
  fountain: { wetMs: HOUR },
  boat: { bite: 0.8 },
  ...MORE_PERKS,
};
// 每季一场比赛：score = 这一季做某件事的次数
export const CONTESTS = {
  spring: { theme: 'flower',  name: '花会',     what: '采野花和染料花', items: ['flower', 'dye'] },
  summer: { theme: 'fish',    name: '钓鱼大赛', what: '钓到的鱼' },
  autumn: { theme: 'harvest', name: '丰收节',   what: '收的作物' },
  winter: { theme: 'cook',    name: '厨王赛',   what: '做的菜' },
};
export const PRIZES = { coins: [1000, 500, 200], trophy: 'f_trophy' };
export const SOCIAL = { friendsMax: 30, noteLen: 60, noteGapMs: 60 * 1000, notesShown: 30, signLen: 40 };
export const TOWN_NAMES = ['柳溪', '枫林', '石桥', '杏花', '青岚', '白鹭', '竹山', '桃源', '云水', '松风'];
/** 城的中文名：T1 → 柳溪，T11 → 柳溪 11 */
export function townName(id) {
  const n = Number(String(id).replace(/^T/, '')) || 1;
  const base = TOWN_NAMES[(n - 1) % TOWN_NAMES.length];
  return n > TOWN_NAMES.length ? base + ' ' + n : base;
}

// ---------------------------------------------------------------------------
// 蛋和小动物：自家门口有个窝。每天摸一下蛋、做完当天的小事，蛋就热一点，热够了就破壳（规则见 rules/pet.js）。
//   哪天没来也不会少，只是不涨。孵出来的可以带着走，别人也看得见；它每天早上会叼一样东西回来。
// ---------------------------------------------------------------------------
export const PETS = {
  //          name 名字；c 几种毛色（最后一种是闪亮的，少见）；fetch 早上可能叼回来的 [物品, 几个]
  cat:    { name: '小猫',     c: 3, fetch: [['crucian', 3], ['shrimp', 3], ['fiber', 5]] },
  dog:    { name: '小狗',     c: 3, fetch: [['wood', 6], ['stone', 5], ['ore_copper', 2]] },
  duck:   { name: '小鸭',     c: 3, fetch: [['carp', 2], ['shrimp', 3], ['herb', 3]] },
  rabbit: { name: '小兔',     c: 3, fetch: [['herb', 4], ['mushroom', 3], ['berry', 6]] },
  slime:  { name: '小史莱姆',   c: 3, fetch: [['gel', 4], ['berry', 6], ['ore_copper', 2]] },
  fox:    { name: '小狐狸',   c: 3, fetch: [['berry', 8], ['mushroom', 4], ['flower', 5]] },
  deer:   { name: '小鹿',     c: 3, fetch: [['flower', 6], ['hardwood', 2], ['herb', 5]] },
  dragon: { name: '小龙',     c: 3, fetch: [['ore_copper', 4], ['ore_iron', 2], ['amber', 1]] },
};
export const EGGS = {
  // need 要多热才破壳；coins 种子铺卖多少（null = 不卖，窝里自己会有）；w 各种小动物的权重；shiny 闪亮毛色的概率
  plain: { name: '蛋',     need: 8,  coins: null, shiny: 0.06, w: { cat: 10, dog: 10, duck: 10, rabbit: 10, slime: 8, fox: 4, deer: 2, dragon: 1 } },
  star:  { name: '星纹蛋', need: 10, coins: 600,  shiny: 0.15, w: { slime: 4, rabbit: 4, fox: 10, deer: 6, dragon: 3 } },
  gold:  { name: '金蛋',   need: 12, coins: 3000, shiny: 0.4,  w: { fox: 6, deer: 10, dragon: 9 } },
};
export const PET = {
  firstNeed: 5,        // 第一颗蛋：一天最多热 4 下，所以最早第二天破壳（明天回来就有得看）
  pat: 1,              // 每天摸一下热这么多
  task: 1,             // 做完当天一件小事热这么多
  queue: 3,            // 买了还没轮到的蛋最多攒几颗
  again: 300,          // 同一只又孵出来一次：换成铜板
};

// 今天的小事：每天三件，按账号和日期定（同一天怎么刷新都一样）。on 是规则事件，by 是按哪个数累计（没写 = 一次算一个）
export const TODAY = {
  count: 3, coins: 20, xp: 10,
  first: ['fish', 'party', 'cook'],     // 第一天固定这三件
  pool: {
    harvest: { icon: 'item:turnip',     name: '收菜',     n: 6,   on: { type: 'crop' } },
    water:   { icon: 'item:can',        name: '浇水',     n: 8,   on: { type: 'water' } },
    fish:    { icon: 'item:rod',        name: '钓鱼',     n: 3,   on: { type: 'fish' } },
    cook:    { icon: 'item:roast_potato', name: '做饭',   n: 1,   on: { type: 'cook' } },
    gather:  { icon: 'item:wood',       name: '出门采东西', n: 6, on: { type: 'gather' } },
    hunt:    { icon: 'item:gel',        name: '打小怪',   n: 4,   on: { type: 'hunt' } },
    sell:    { icon: 'ui:coin',         name: '卖东西',   n: 120, on: { type: 'sell' }, by: 'coins' },
    craft:   { icon: 'prop:workbench',  name: '打造东西', n: 1,   on: { type: 'craft' } },
    party:   { icon: 'ui:gift',         name: '敲钟玩一局', n: 1, on: { type: 'party' } },
  },
};

// 敲钟：镇中间有口钟，谁都能敲，敲了全镇一起玩一小局（谁在哪儿由 net/town-live.js 广播；画面在 world/party.js）
export const PARTY = {
  leadMs: 15000,       // 敲完多久开始（让大家跑过来）
  gapMs: 20000,        // 上一局完了多久才能再敲
  paid: 3,             // 一天前几局给足奖，再往后只给一点
  games: {
    star:  { name: '抢星星',     ms: 60000 },
    slime: { name: '大史莱姆进镇', ms: 75000 },
  },
  coins: { base: 15, each: 2, max: 60, more: 5 },   // 给足：base + 得分 × each，封顶 max；拿满以后每局 more
  xp: { paid: 8, more: 2 },
};

/* 上一个住这儿的人留下的信（need = 做过几次才会出现，看 st.stats；text 一行一句；gift = 第一次看完给什么） */
export const STORY = [
  { id: 'arrive', need: {}, text: ['你来了就好。', '萝卜熟了，记得摘。', '窝里那颗蛋怕冷，每天摸摸它。', '广场的钟很久没响了，帮我敲敲看。'] },
  { id: 'hatched', need: { hatched: 1 }, text: ['它真的出来了？', '我走的那年，它还是一颗凉凉的蛋。', '带它去广场走走，它听得见钟声。'], gift: { coins: 60 } },
  { id: 'stars', need: { parties: 3 }, text: ['你看见了吧，钟一响，星星就往下掉。', '以前每天晚上都这样，全镇的人一起捡。'], gift: { coins: 100 } },
  { id: 'slime', need: { parties: 8 }, text: ['大史莱姆不是坏东西。', '它偷吃了太多星星，肚子胀。', '帮它拍一拍，吐出来就好了。'], gift: { egg: 'star' } },
  { id: 'awake', need: { parties: 15, hatched: 3 }, text: ['钟里睡着一颗最大的星星。', '镇上的人走光了，它才睡着的。', '现在有你们，它该醒了。', '这间房子不用还我，门牌上早就是你的名字。'], gift: { egg: 'gold' } },
];

// ---------------------------------------------------------------------------
// 物品总表：由上面几张表拼出来，id → { name, cat, value, sell, buy, stamina }
//   cat: 'crop' | 'seed' | 'fish' | 'forage' | 'food' | 'tool' | 'junk'
//   sell: 收购站收购价（= value 一半）；buy: 种子铺卖价（只有种子有）；stamina: 食物补多少
// ---------------------------------------------------------------------------
const half = v => Math.max(1, Math.round(v / 2));
const ITEMS = {};
for (const [id, c] of Object.entries(CROPS)) {
  ITEMS[id] = { name: c.name, cat: 'crop', value: c.value, sell: half(c.value), buy: null };
  // 种子的“市场价”就是种子铺价；收购站按 1/4 收（不鼓励倒卖种子）
  ITEMS['seed_' + id] = { name: c.name + '种子', cat: 'seed', value: c.seed, sell: Math.max(1, Math.floor(c.seed / 4)), buy: c.seed, crop: id };
}
for (const [id, f] of Object.entries(FISH)) {
  ITEMS[id] = { name: f.name, cat: id === 'boot' ? 'junk' : 'fish', value: f.value, sell: half(f.value), buy: null };
}
for (const [id, f] of Object.entries(FORAGE)) ITEMS[id] = { name: f.name, cat: 'forage', value: f.value, sell: half(f.value), buy: null };
for (const [id, r] of Object.entries(RECIPES)) ITEMS[id] = { name: r.name, cat: 'food', value: r.value, sell: half(r.value), buy: null, stamina: r.stamina };
for (const [id, t] of Object.entries(TOOLS)) ITEMS[id] = { name: t.name, cat: 'tool', value: 0, sell: 0, buy: null };
// 完整版的物品。cat：gear 好工具 / material 布线 / cloth 衣服 / furniture 家具；二三级野外的东西归 forage（rare 标出几级）
for (const [id, f] of Object.entries(FORAGE2)) ITEMS[id] = { name: f.name, cat: 'forage', value: f.value, sell: half(f.value), buy: null, rare: NODES3[id] ? 3 : 2 };
for (const [id, r] of Object.entries(RECIPES)) if (!ITEMS[id]) ITEMS[id] = { name: r.name, cat: 'food', value: r.value, sell: half(r.value), buy: null, stamina: r.stamina };
for (const [id, g] of Object.entries(GEAR)) ITEMS[id] = { name: g.name, cat: 'gear', value: 0, sell: 0, buy: null };
for (const [id, m] of Object.entries(MATERIALS)) ITEMS[id] = { name: m.name, cat: 'material', value: 0, sell: 0, buy: null };
// 矿石、怪掉的料：算采集；src 标出是挖的还是打的（背包里写来历用）
for (const [id, o] of Object.entries(ORES)) ITEMS[id] = { name: o.name, cat: 'forage', value: o.value, sell: half(o.value), buy: null, src: 'mine' };
for (const [id, o] of Object.entries(LOOT)) ITEMS[id] = { name: o.name, cat: 'forage', value: o.value, sell: half(o.value), buy: null, src: 'hunt' };
// 剑：算工具（gear），合理价由下面的配方算
for (const [id, w] of Object.entries(WEAPONS)) ITEMS[id] = { name: w.name, cat: 'gear', value: 0, sell: 0, buy: null, weapon: w.tier };
// 跑鞋：也算工具，合理价由配方算
for (const [id, w] of Object.entries(SHOES)) ITEMS[id] = { name: w.name, cat: 'gear', value: 0, sell: 0, buy: null, shoe: w.tier };
for (const [id, c] of Object.entries(CLOTHES)) ITEMS[id] = { name: c.name, cat: 'cloth', value: 0, sell: 0, buy: null, slot: c.slot, idx: c.idx };
for (const [id, f] of Object.entries(FURNITURE)) ITEMS[id] = { name: f.name, cat: 'furniture', value: f.value || 0, sell: f.value ? half(f.value) : 0, buy: null };
// 做出来的东西：合理价 = 原料合理价 × 1.3（按依赖顺序算：布、线先算，衣服后算）
for (let pass = 0; pass < 4; pass++) {
  for (const [id, c] of Object.entries(CRAFTS)) {
    const cost = c.in.reduce((t, q) => t + (ITEMS[q.id] ? ITEMS[q.id].value : 0) * q.n, 0);
    const v = Math.round(cost * 1.3 / c.out.n);
    ITEMS[c.out.id].value = v;
    ITEMS[c.out.id].sell = half(v);
  }
}
// 圣诞礼物：有参考价，收购站不收（免得一键卖掉）
for (const id of XMAS.gifts) { ITEMS[id].value = XMAS.value; ITEMS[id].sell = 0; ITEMS[id].xmas = XMAS.year; }
// 大鱼、巨型鱼：FISH_KIND[物品 id] = { base 哪种鱼, grade 第几档 }；巨型的同时是一件挂墙的家具
export const FISH_KIND = {};
for (const [id, f] of Object.entries(FISH)) {
  if (id === 'boot') continue;
  FISH_SIZE.grades.forEach((g, grade) => {
    FISH_KIND[id + g.key] = { base: id, grade };
    if (!grade) return;
    const value = Math.round(f.value * g.mul);
    ITEMS[id + g.key] = { name: g.name + f.name, cat: 'fish', value, sell: half(value), buy: null };
    if (grade === 2) FURNITURE[id + g.key] = { name: g.name + f.name, w: 2, h: 1, wall: true, fish: id };
  });
}
// 床和衣柜是新家自带的，不值钱也不能卖
ITEMS.f_bed.value = 0; ITEMS.f_bed.sell = 0; ITEMS.f_wardrobe.value = 0; ITEMS.f_wardrobe.sell = 0;
for (const [id, c] of Object.entries(CRAFTS)) { c.name = ITEMS[c.out.id].name; c.id = id; }
for (const id of Object.keys(RECIPES)) RECIPES[id].by = 'cook';
export { ITEMS };

export const CONTENT = {
  version: 1,
  STAMINA, PLOT, WATER, CROPS, FISH, RARITY, SPOTS, FISHING, NODES, FORAGE, RECIPES, TAGS, TOOLS,
  STARTER, LEVELS, STAMINA_PER_LEVEL, LIMITS, LOOK, SEASON_NAMES, ITEMS,
  CRAFT_KINDS, MASTERY, CRAFT_UP, SMALL_XP, TRIAL, WILD_LEVELS, NODES2, NODES3, FORAGE2, GEAR, CLOTHES, WARDROBE_FREE, HOME, FURNITURE, HOME_START,
  CRAFTS, MATERIALS, ECON, HELP, PROJECTS, PERKS, CONTESTS, PRIZES, SOCIAL, TOWN_NAMES, townName,
  ORES, LOOT, WEAPONS, MOVE, SHOES, HUNT, MOB_KINDS, MOBS, craftSkill,
  FISH_SIZE, FISH_KIND, XMAS, PETS, EGGS, PET, TODAY, PARTY, STORY,
  // 小写别名，给界面写起来顺手
  items: ITEMS, crops: CROPS, fish: FISH, nodes: NODES, recipes: RECIPES, spots: SPOTS, crafts: CRAFTS, furniture: FURNITURE,
};
export default CONTENT;
