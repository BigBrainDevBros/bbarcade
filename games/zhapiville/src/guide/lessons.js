/* 扎啤小镇 · 一步一步教：开场四步、挑一个玩、哪一课算学会了、眼下该做的那一个动作。
   纯函数：不碰 DOM、不碰网络、不读系统时间，node 里就能测。画面在 ui/lessons.js；去哪儿、要什么料由 goals.js 算（env.lesson）。

   开场（CORE）只有四步，一分半钟：地里熟着的萝卜摘了 → 拿去卖掉 → 摸摸窝里的蛋 → 种一颗、浇点水。怎么走路在第一步里顺带教。
   往后不排队：摆三张大画「挑一个玩」（PLAY 里挑），挑了哪张就带去哪儿，只教那一件；想再学随时能从「怎么玩」里打开。
   学没学会看存档：做过的事不再教。从「怎么玩」里点进来重学（book.all）的，才从头再做一遍，看这一回做了什么（hits）。

   book = { all, one, skip: [跳过的课], hits: { 动作: 次数 }, tail }，不进游戏存档（跟着账号走的是 town.lessons.v1 那一格）。
     one = 正在教「挑一个玩」里挑的那一件；tail = 平时：到了时候才补两课，挑两门手艺、第一次给手艺加星。 */
import { goals } from './goals.js';
import * as rules from '../rules/index.js';
import { hashStr, randAt } from '../rules/rng.js';

export const CORE = [
  { id: 'harvest', icon: 'item:turnip',       name: '摘萝卜' },
  { id: 'sell',    icon: 'ui:coin',           name: '卖东西' },
  { id: 'egg',     icon: 'pix:egg',           name: '摸摸蛋' },
  { id: 'farm',    icon: 'item:seed_turnip',  name: '种萝卜' },
];
/* 挑一个玩：pic 是大画的名字（ui/scenes.js）。前面的先摆出来，学会了的排到后面 */
export const PLAY = [
  { id: 'fish',    icon: 'item:rod',          name: '钓鱼',       pic: 'fish' },
  { id: 'bell',    icon: 'pix:bell',          name: '敲钟一起玩', pic: 'bell' },
  { id: 'gift',    icon: 'ui:gift',           name: '拆礼物',     pic: 'gift',  once: true },
  { id: 'cook',    icon: 'item:roast_potato', name: '做饭',       pic: 'cook' },
  { id: 'sword',   icon: 'item:sword_wood',   name: '打木剑',     pic: 'smith', once: true },
  { id: 'look',    icon: 'ui:shirt',         name: '换个样子',   pic: 'look',  free: true },
  { id: 'copper',  icon: 'item:ore_copper',   name: '挖矿',       pic: 'mine' },
  { id: 'slime',   icon: 'item:gel',          name: '打小怪',     pic: 'hunt' },
  { id: 'thread',  icon: 'item:thread',       name: '搓线',       pic: 'spin' },
];
export const COURSE = [...CORE, ...PLAY];
/* 挑手艺不催：体验日里七门都会，挑了体验日就结束，所以等小事和工具包都做完、或者体验日过了再教 */
export const TAIL = [{ id: 'crafts', icon: 'ui:star', name: '选手艺', once: true }, { id: 'star', icon: 'ui:star', name: '加星', once: true }];
export const lessonOf = (id) => COURSE.find((l) => l.id === id) || TAIL.find((l) => l.id === id) || null;

export const TILL_MAX = 3;     // 种萝卜那一课：锄了这么多格还没种，就替他把种子拿到手上（不然会按着 E 一路锄下去）
export const WALK_PX = 40;     // 走出去这么远就算会走了：按键的提示收掉

/** 规则发来一件事 → 这一回做过什么（返回新的 hits；跟课没关系就原样还回去） */
export function hear(hits, e) {
  let k = null;
  switch (e && e.type) {
    case 'till': case 'plant': case 'water': case 'crop': case 'sell': case 'cook': case 'crafts': k = e.type; break;
    case 'xmas_gift': k = 'gift'; break;
    case 'egg_pat': case 'hatch': k = 'egg'; break;
    case 'party': k = 'bell'; break;
    case 'craft_up': k = 'star'; break;
    case 'fish': k = e.id === 'boot' ? null : 'fish'; break;      /* 钓上来一只旧靴子不算 */
    case 'craft': k = e.out === 'sword_wood' ? 'sword' : e.out === 'thread' ? 'thread' : null; break;
    case 'gather': k = e.id === 'ore_copper' ? 'copper' : null; break;
    case 'hunt': k = e.kind === 'slime' && !e.full ? 'slime' : null; break;
    default: break;
  }
  return k ? { ...hits, [k]: (hits[k] || 0) + 1 } : hits;
}
/** 这一回亲手做完了吗 */
export function heard(id, hits) {
  const h = hits || {};
  if (id === 'farm') return !!(h.plant && h.water);
  if (id === 'harvest') return !!h.crop;
  return !!h[id];
}
/** 看存档：这件事以前就会了吗 */
export function known(id, st, now, env = {}) {
  const s = (st && st.stats) || {}, t = st && st.trial, did = (x) => !!(t && (t.done || []).includes(x));
  switch (id) {
    case 'harvest': return s.harvested > 0;
    case 'sell': return s.sold > 0;
    case 'egg': { const p = rules.petView(st, now); return p.i > 0 || p.own.length > 0 || !!p.egg && p.egg.warm > 0; }
    case 'farm': return s.harvested > 10 || did('farm');    /* 开头五格是现成的（一格最多收两个），收过它们不算会种 */
    case 'cook': return s.cooked > 0 || did('cook');
    case 'fish': return s.fished > 0 || did('fish');
    case 'bell': return s.parties > 0;
    case 'look': return false;
    case 'gift': return !env.xmas;
    case 'sword': return !!rules.weaponOf(st) || did('wood');
    case 'thread': return !t || did('tailor');
    case 'copper': return !t || did('mine');
    case 'slime': return !t || did('hunt');
    case 'crafts': return (st.crafts || []).length >= rules.CONTENT.MASTERY.max;
    case 'star': return rules.upPoints(st).used > 0;
    default: return true;
  }
}
/** 最要紧的四件事（收菜、钓鱼、卖东西、做饭）里还有几件没做过：用来看这个号是不是还没上手 */
export function missing(st) {
  const s = (st && st.stats) || {};
  return ['harvested', 'fished', 'sold', 'cooked'].filter((k) => !(s[k] > 0)).length;
}
/** 一点都没玩过的号：一进门就直接教，界面也一样一样地出来 */
export function brandNew(st) { return !!st && !(st.xp > 0) && missing(st) >= 4 && !(st.crafts || []).length; }
const ripeLeft = (st, now) => Object.keys((st.plot && st.plot.cells) || {}).some((k) => { const [x, y] = k.split(',').map(Number), v = rules.cellView(st, x, y, now); return !!(v.crop && v.crop.ripe); });
export function finished(l, book, st, now, env) {
  if ((book.skip || []).includes(l.id)) return true;
  if (heard(l.id, book.hits)) return !(l.id === 'harvest' && ripeLeft(st, now));      /* 熟着的都摘完再走 */
  if (l.id === 'farm' && (book.hits || {}).plant && !goalFor('farm', book, st, now, env)) return true;   /* 种在湿地里了：不用浇，这就算会 */
  /* 重学的时候：只能做一次的（礼物、第一把剑、选手艺）做过就不再教 */
  if (book.all && !l.once) return false;
  return known(l.id, st, now, env) && !(l.id === 'harvest' && !book.one && ripeLeft(st, now) && !(st.stats && st.stats.sold > 0));
}
export const goalFor = (id, book, st, now, env = {}) => goals(st, now, { ...env, lesson: id, hits: book.hits || {} })[0] || null;

/** 现在上哪一课：{ id, goal }。at = 正在上的那一课（没做完就不换）。现在做不了的先放着，往后找；一课都没有 = null。 */
export function lesson(book, st, now, env = {}, at = null) {
  const ready = (l) => { if (!l || finished(l, book, st, now, env)) return null; const goal = goalFor(l.id, book, st, now, env); return goal ? { id: l.id, goal } : null; };
  if (book.one) return ready(lessonOf(book.one));
  if (book.tail) {
    if ((env.scene && env.scene !== 'town') || env.visiting) return null;      /* 人在野外、大路上、广场、别人镇上玩着就不叫他回来 */
    for (const l of TAIL) {
      if (known(l.id, st, now, env) || (l.id === 'crafts' && !timeToChoose(st, now))) continue;
      const r = ready(l); if (r) return r;
    }
    return null;
  }
  const stay = at && ready(CORE.find((l) => l.id === at));
  if (stay) return stay;
  for (const l of CORE) { const r = ready(l); if (r) return r; }
  return null;
}
/** 「挑一个玩」摆哪几张：现在做得了的，没做过的在前面，做过的打个勾排后面。返回 [{ …课, ok }] */
export function choices(st, now, env = {}) {
  const can = PLAY.filter((l) => !(l.once && known(l.id, st, now, env)) && goalFor(l.id, { hits: {} }, st, now, env)).map((l) => ({ ...l, ok: known(l.id, st, now, env) }));
  return can.filter((l) => !l.ok).concat(can.filter((l) => l.ok));
}
/** 种萝卜那一课里光顾着锄地了：该把哪包种子递到他手上（不用递 = null） */
export function handSeed(l, hits, tool) {
  const s = l && l.id === 'farm' && l.goal && l.goal.step, h = hits || {};
  return s && tool === 'hoe' && !h.plant && (h.till || 0) >= TILL_MAX && (s.tool || '').startsWith('seed_') ? s.tool : null;
}
/** 界面一样一样出来：开场走到哪儿了，该露出哪几块。返回 ['level', 'bag', …] */
export function parts(book) {
  const h = book.hits || {}, over = (id) => (book.skip || []).includes(id), out = [];
  if (h.crop || over('harvest')) out.push('level', 'bag');
  if (h.sell || over('sell')) out.push('coins');
  if (h.egg || over('egg')) out.push('today', 'hotbar');
  return out;
}
/** 体验日过完了，或者该趁今天做的都做完了：可以挑两门手艺了 */
export function timeToChoose(st, now) {
  if (!rules.trialOn(st, now)) return true;
  const t = st.trial || {}; return rules.CONTENT.TRIAL.steps.every((s) => (t.done || []).includes(s.id)) && rules.hasGear(st, 'kit2');
}
/** 开课的时候排一张课表：这个号已经会的、做不了的不排（教学条上那一排小格就是它） */
export function plan(book, st, now, env) {
  return CORE.filter((l) => !finished(l, book, st, now, env) && (l.id !== 'harvest' || ripeLeft(st, now)) && (l.id !== 'egg' || goalFor('egg', book, st, now, env))).map((l) => l.id);
}

// ===================================================================== 眼下这一个动作
const TOOL_SAY = { hoe: '拿起锄头', can: '拿起水壶', rod: '拿起鱼竿' };
const CELL_DO = { hoe: ['hoe', '锄一格地'], can: ['pour', '浇点水'] };
const SPOT_DO = { station: ['sell', '打开收购站'], seedshop: ['sell', '打开种子铺'], stove: ['cook', '打开灶台'], workbench: ['smith', '打开锻造台'], loom: ['spin', '打开裁缝台'], xmas_tree: ['gift', '拆礼物'], nest: ['pat', '摸摸它'], bell: ['bell', '敲一下'] };
const NODE_DO = { copper: ['mine', '挖这块铜矿'], rock: ['mine', '敲石头'], tree: ['chop', '砍这棵树'], grass: ['reap', '割一把草'], bush: ['reap', '摘莓果'] };
const TURN = { up: 'W', left: 'A', down: 'S', right: 'D' };
const WILD_NAME = { wild: '野外', wild2: '深林', wild3: '雪山' };

/** 在世界里（没开面板、没在钓鱼）该说哪一句。
    c = { id, goal, scene, info: world.guide.info(), tool, slot: (工具) → 第几格（1 起，0 = 没有）, place, hits, walked: 会走了没有 }
    返回 { key, pic, keys, text, say, at }：pic 小画的名字；keys 键帽；at = { slot } 指着快捷栏哪一格 / { hud } 指着左上角 */
export function moment(c) {
  const g = c.goal, s = g && g.step, i = c.info || {};
  if (!s) return null;
  if (s.panel) return c.id === 'star'
    ? { key: 'star', pic: 'craft', keys: [], text: '能加一颗星了，点左上角', at: { hud: true } }
    : c.id === 'look' ? { key: 'open', pic: 'look', keys: [], text: '换个样子', open: s.panel }
    : { key: 'open', pic: 'craft', keys: [], text: '挑两门最喜欢的手艺', open: s.panel };
  if (s.scene && s.scene !== c.scene) {
    const out = s.scene !== 'town', home = c.scene === 'home';
    if (s.scene === 'home') return { key: 'go:home', pic: 'follow', keys: [], text: i.tram ? (i.near ? '坐电车回镇里' : '跟着光走，去电车站') : '跟着光走，回自己家' };
    return { key: 'go:' + s.scene, pic: out ? 'leave' : 'follow', keys: [], text: home ? '跟着光走，先出屋' : i.tram ? (i.near ? '坐电车回镇里' : '跟着光走，去电车站') : out ? '跟着光走，去' + (WILD_NAME[s.scene] || '野外') : '跟着光走，回镇里' };
  }
  /* 头一回：怎么走路就在这一步里教，按键收了就是会了 */
  if (!(i.arrived && i.facing) && !c.walked) return { key: 'walk', pic: c.id === 'harvest' ? 'stroll' : 'walk', keys: ['W', 'A', 'S', 'D'], text: c.id === 'harvest' ? '萝卜熟了，去摘' : '跟着光走' + (c.place ? '，去' + c.place : '') };
  if (!i.arrived) return { key: 'go', pic: 'follow', keys: [], text: '跟着光走' + (c.place ? '，去' + c.place : '') };
  if (s.tool && c.tool !== s.tool) {
    const n = c.slot ? c.slot(s.tool) : 0, seed = s.tool.startsWith('seed_');
    return { key: 'take:' + s.tool, pic: seed ? 'sow' : s.tool === 'rod' ? 'fish' : (CELL_DO[s.tool] || ['hoe'])[0], keys: n ? [String(n)] : [], text: TOOL_SAY[s.tool] || (seed ? '拿起种子' : '拿在手里'), at: n ? { slot: s.tool } : null };
  }
  const what = s.cells ? (s.tool ? (s.tool.startsWith('seed_') ? ['sow', '种下去'] : CELL_DO[s.tool] || ['hoe', '动手']) : ['reap', (c.hits || {}).crop ? '接着摘' : '摘下来'])
    : s.water ? ['fish', '对着水甩竿'] : s.mobs ? ['hunt', '对着小怪挥剑'] : s.nodes ? NODE_DO[s.nodes[0]] || ['reap', '采下来'] : SPOT_DO[s.spot] || ['walk', '按一下'];
  if (!i.facing && s.cells && TURN[i.turn]) return { key: 'turn:' + i.turn, pic: what[0], keys: [TURN[i.turn]], text: '转过去，对着它' };
  if (!i.facing) return { key: 'near', pic: what[0], keys: [], text: s.mobs ? '走到小怪跟前' : s.water ? '走到水边，脸朝着水' : s.cells ? '走到框住的那格旁边' : '再走近一点' };
  return { key: 'do:' + (s.tool || s.spot || (s.mobs ? 'mob' : s.nodes ? 'node' : 'cell')), pic: what[0], keys: [s.mobs || s.nodes ? 'mouse' : 'E'], text: what[1], act: true };
}

/** 学会了：图标 + 一句「有什么用」。c = { coins（刚赚的）, item（刚拿到的）, name: (id) → 名字 } */
export function payoff(id, c = {}) {
  const n = (x) => (c.name ? c.name(x) : x);
  switch (id) {
    case 'farm': return ['item:turnip', '6 分钟就熟，到时候来收'];
    case 'cook': return ['pix:full', '按 B 打开背包就能吃，吃饱了经验多'];
    case 'fish': return [c.item ? 'item:' + c.item : 'item:crucian', '钓到了' + (c.item ? n(c.item) : '') + '，能卖钱'];
    case 'sell': return ['ui:coin', c.coins ? '赚了 ' + c.coins + ' 铜板' : '赚到铜板了'];
    case 'egg': return ['pix:egg', '热一点了，热够了就破壳'];
    case 'bell': return ['pix:bell', '谁敲都行，全镇一起玩'];
    case 'look': return ['ui:shirt', '好看，衣柜里随时能换'];
    case 'gift': return ['ui:gift', '送你的，已经在背包里'];
    case 'sword': return ['item:sword_wood', '到了野外自动拿在手里'];
    case 'thread': return ['item:thread', '做衣服、做家具都用得上'];
    case 'copper': return ['item:ore_copper', '攒着，能打铜剑'];
    case 'slime': return ['item:gel', '打小怪掉材料，也掉铜板'];
    case 'harvest': return ['item:turnip', '都摘下来了，拿去卖'];
    case 'crafts': return ['ui:star', '这两门的好东西你都会做了'];
    case 'star': return ['ui:star', '每升五级还能再加一颗'];
    default: return ['ui:check', '学会了'];
  }
}

/** 新来的长什么样：按账号随手配一身（同一个号怎么算都一样），以后在衣柜里随便改。只用一开始就有的衣服 */
export function freshLook(st) {
  const L = rules.CONTENT.LOOK, w = rules.wardrobeOf(st), s = hashStr('look:' + (st && st.uid)), roll = (i, n) => Math.floor(randAt(s, i) * n), one = (i, list) => list[roll(i, list.length)];
  return { skin: roll(0, L.skin), hair: roll(1, L.hair), hairStyle: roll(2, L.hairStyle), shirt: one(3, w.shirt), pants: one(4, w.pants), hat: -1 };
}
/** 还是刚建号时那身默认的样子（没自己挑过） */
export const plainLook = (l) => !l || (['skin', 'hair', 'hairStyle', 'shirt', 'pants'].every((k) => !l[k]) && !(l.hat >= 0));
