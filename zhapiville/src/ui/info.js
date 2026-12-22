/* 完整版界面共用的小资料：七门手艺怎么介绍、新物品有什么用、比赛主题用什么图标。
   不是面板模块（不登记进 parts.js），谁要用谁 import。样式表 panels-v2.css 也从这里挂上。 */
import { h, useCss, uiIcon } from './core.js';
import { CRAFT_KINDS, craftSkill, WEAPONS, SHOES, HUNT } from '../data/content.js';

/** 第二批面板的样式（类名一律 .tn-v-*）；B 的 panels-b.css 也顺手挂上，好复用卡片里的原料小条 */
export function cssV2() {
  useCss('tn-b-css', new URL('./panels-b.css?v=bdbbe99280a6', import.meta.url).href);
  useCss('tn-v-css', new URL('./panels-v2.css?v=bdbbe99280a6', import.meta.url).href);
}

/** 手艺的顺序就是内容表 CRAFT_KINDS 的顺序（以后加手艺，这里自动多一张卡） */
export const KINDS = Object.keys(CRAFT_KINDS);

/** 每门手艺：徽章图标、四个代表物品、精通了能干什么（yes）、没精通还能干什么（no）、锁上时怎么说（verb：“要精通种地才能种”）。
 *  line / free 是老名字，和 yes / no 同一句，留着给别处用 */
export const CRAFT_INFO = {
  farm:   { icon: 'craft_farm',   verb: '种', show: ['cabbage', 'tomato', 'corn', 'pumpkin'], basic: ['turnip', 'potato', 'wheat'],
    yes: '所有作物都能种，收成更容易多一个', no: '只能种萝卜、土豆、小麦' },
  fish:   { icon: 'craft_fish',   verb: '钓', show: ['catfish', 'trout', 'eel', 'goldfish'], basic: ['crucian', 'carp', 'shrimp'],
    yes: '钓得到鲶鱼、鳟鱼、鳗鱼、金鱼，好鱼更常上钩', no: '只能钓到常见的鱼' },
  cook:   { icon: 'craft_cook',   verb: '做', show: ['fish_soup', 'pumpkin_pie', 'honey_bread', 'lingzhi_soup'], basic: ['roast_potato', 'grilled_fish', 'berry_jam'],
    yes: '所有菜都会做，好菜补的体力多', no: '只会烤土豆、烤鱼、莓果酱' },
  // 手艺 id 还是 'wood'（老存档里选过木工的照样算），名字改成锻造师
  wood:   { icon: 'craft_smith',  verb: '做', show: ['sword_iron', 'shoe_gold', 'kit2', 'f_table'], basic: [],
    yes: '能打剑、做跑鞋，还有野外工具包、好工具、家具', no: '锻造台用不了，剑、跑鞋和工具可以找人买' },
  tailor: { icon: 'craft_tailor', verb: '做', show: ['shirt_4', 'pants_3', 'hat_straw', 'f_rug'], basic: [],
    yes: '能做布和线、新衣服、帽子、地毯窗帘', no: '裁缝台用不了，要的东西可以找人买' },
  mine:   { icon: 'craft_mine',   verb: '挖', show: ['ore_iron', 'ore_gold'], basic: ['ore_copper', 'stone'],
    yes: '挖得动铁矿和金矿，每块矿、每块石头更容易多出一个', no: '只挖得动铜矿和石头' },
  hunt:   { icon: 'craft_hunt',   verb: '打', show: ['sword_gold', 'gel', 'spore', 'ore_copper'], basic: ['sword_wood', 'gel'],
    yes: '剑的力气全使出来，怪掉得更多，还会掉矿石', no: '拿什么剑一刀都只打 2 点，掉得少' },
};
for (const k of Object.keys(CRAFT_INFO)) { CRAFT_INFO[k].line = CRAFT_INFO[k].yes; CRAFT_INFO[k].free = '没精通' + CRAFT_INFO[k].no; }
/** 内容表里有、这里还没写的手艺（以后加的）：先给一份能用的，不至于崩 */
export function craftInfo(k) {
  return CRAFT_INFO[k] || { icon: 'star', verb: '做', show: [], yes: '能做这一行的好东西', no: '只能做简单的', line: '能做这一行的好东西', free: '没精通只能做简单的' };
}

/**
 * 这样东西“自己种 / 钓 / 做”要精通哪门手艺：返回手艺 id，不用（或体验日里）返回 null。
 * 种子：种不了；作物：自己种不了；菜：不会做；木工裁缝的东西：做不了；鱼：没精通钓鱼钓不到少见以上的。
 */
export function lockOf(game, id) {
  const C = game.content, R = game.rules, s = game.state, it = C.ITEMS[id];
  if (!it || !s) return null;
  const now = game.now();
  const m = (k) => R.masters(s, k, now);
  if (it.cat === 'seed') return C.MASTERY.freeCrops.includes(it.crop) || m('farm') ? null : 'farm';
  if (C.CROPS[id]) return C.MASTERY.freeCrops.includes(id) || m('farm') ? null : 'farm';
  if (C.RECIPES[id]) return C.MASTERY.freeRecipes.includes(id) || m('cook') ? null : 'cook';
  if (C.CRAFTS[id]) return m(C.CRAFTS[id].by) ? null : C.CRAFTS[id].by;
  const kind = C.FISH_KIND[id];   // 大的、巨型的和普通的是同一种鱼
  if (kind && it.cat === 'fish') return C.MASTERY.freeFish.includes(C.FISH[kind.base].rarity) || m('fish') ? null : 'fish';
  // 铁矿、金矿：没精通采矿挖不动（铜矿谁都能挖；打怪也会掉，所以只在“自己挖”上锁）
  for (const tb of [C.NODES, C.NODES2]) for (const d of Object.values(tb || {})) if (d.item === id && d.need) return m(d.need) ? null : d.need;
  return null;
}
/** 锁的说法：short “要精通种地”；long 按东西说“要精通种地才能种” / “自己钓要精通钓鱼” */
export function lockText(game, id, long) {
  const k = lockOf(game, id);
  if (!k) return '';
  const C = game.content, it = C.ITEMS[id] || {}, name = C.CRAFT_KINDS[k] ? craftSkill(k) : k;
  if (!long) return '要精通' + name;
  if (it.cat === 'seed') return '要精通' + name + '才能种';
  return '自己' + craftInfo(k).verb + '要精通' + name;
}
/** 小锁标签：锁 + “要精通种地”。不用锁时返回 null */
export function lockTag(game, id, long) {
  const t = lockText(game, id, long);
  return t ? h('span', { class: 'tn-v-locktag' }, uiIcon('lock'), h('span', null, t)) : null;
}

/** 体验日开着没有（界面用，带上现在的时间，换日那一刻就算结束） */
export function trialOn(game) {
  const R = game.rules, s = game.state;
  return !!(s && R.trialOn && R.trialOn(s, game.now()));
}
/** 面板顶上的一行：体验日里今天什么都开着（灶台、种子铺、工作台、选手艺用） */
export function trialLine(game, text) {
  if (!trialOn(game)) return null;
  return h('p', { class: 'tn-v-trialline' }, h('span', { class: 'tn-v-trialdot', 'aria-hidden': 'true' }, uiIcon('star')),
    h('span', null, h('b', null, '体验日'), text || '今天所有手艺都开着，随便试。'));
}

/** 工作台：哪门手艺、叫什么、场景里那张图 */
export const BENCH = {
  wood:   { title: '锻造台', prop: 'workbench' },
  tailor: { title: '裁缝台', prop: 'loom' },
};

/** 跑多快：1.3 → “比走路快 30%”（1.75 → 75%，2 → “比走路快一倍”） */
export const runText = (k) => (k >= 2 ? '比走路快一倍' : '比走路快 ' + Math.round((k - 1) * 100) + '%');
/** 新物品一句话用处（背包、工作台都用） */
export function itemUse(id, C) {
  const it = C.ITEMS[id];
  if (!it) return '';
  const fixed = {
    kit2: '背包里有它就能进二级野外，不会用掉。',
    kit3: '背包里有它就能进三级野外，不会用掉。',
    hoe2: '背包里有它，锄地不费体力。',
    can2: '背包里有它，浇一次水多湿 2 小时。',
    rod2: '背包里有它，咬钩更快，钓得更好。',
    cloth: '做衣服、帽子、地毯的材料。',
    thread: '做衣服、帽子的材料。',
    f_trophy: '节日比赛拿了第一的奖杯，摆在家里。',
    hat_santa: '戴上它，走到哪儿雪花飘到哪儿。戴过就归你，不能再卖；没戴过的能拿去交易行。',
    f_snowglobe: '摆在家里，整间屋子都下雪。也能拿去交易行，和别人换铜板。',
    f_train: '摆在家里，小火车一圈圈地跑。也能拿去交易行，和别人换铜板。',
    ore_copper: '锻造剑和跑鞋的料。野外带橙色矿纹的石头里挖，打史莱姆有时也掉。',
    ore_iron: '锻造好剑好跑鞋的料。精通采矿才挖得动，打蘑菇怪、紫史莱姆有时也掉。',
    ore_gold: '锻造金剑、金翅靴的料。二级野外的金矿，精通采矿才挖得动。',
    gel: '史莱姆身上掉的，锻造铜剑、铜扣靴要用，也能卖。',
    spore: '蘑菇怪身上掉的，锻造铁剑、铁掌靴要用，也能卖。',
    fluff: '三级野外雪绒球身上掉的，锻造金剑、金翅靴要用。',
  };
  if (fixed[id]) return fixed[id];
  if (WEAPONS[id]) return '放在背包里就行，出了镇门会自动把最好的一把拿在手上，按 E 挥。一刀 ' + WEAPONS[id].dmg + ' 点' + (WEAPONS[id].dmg > HUNT.unskilled ? '（没精通打怪只算 ' + HUNT.unskilled + ' 点）' : '') + '。';
  if (SHOES[id]) return '背包里有就穿着，自动穿最好的一双。按住 Shift 跑，' + runText(SHOES[id].run) + '。';
  if (it.cat === 'cloth') return it.slot === 'hat' ? '“穿上”以后解锁这顶帽子，在衣柜里随时换。' : '“穿上”以后解锁这个颜色，在衣柜里随时换。';
  if (it.cat === 'furniture') return '回家以后在快捷栏里选它，对着地板按 E 摆。';
  if (it.cat === 'forage' && it.rare) return (it.rare === 3 ? '三级' : '二级') + '野外才有的好东西，做高级工具、衣服、新菜要用。';
  return '';
}

/** 比赛主题 → 图标（'item:<id>' 或 'ui:<名>'） */
export const THEME_ICON = { flower: 'item:flower', fish: 'ui:fish', harvest: 'item:wheat', cook: 'ui:cook' };

/** 工程 → 场景里那张图（盖好的样子） */
export const PROJECT_PROP = { clock_tower: 'clock_tower', fountain: 'fountain_0', boat: 'boat' };
