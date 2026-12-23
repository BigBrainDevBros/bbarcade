/* 扎啤小镇 · 一步一步教：课表、哪一课算学会了、下一课是哪一课、眼下该做的那一个动作。
   纯函数：不碰 DOM、不碰网络、不读系统时间，node 里就能测。画面在 ui/lessons.js；去哪儿、要什么料由 goals.js 算（env.lesson）。

   一课只教一件事，做完才到下一课；一课里又拆成一个一个动作（走过去 → 拿工具 → 按 E → 点哪个按钮），一次只说一个。
   学没学会看存档：做过的事不再教。从「怎么玩」里点进来重学（book.all）的，才从头再做一遍，看这一回做了什么（hits）。

   book = { all, skip: [跳过的课], hits: { 动作: 次数 }, tail }，只记在这台设备上，不进存档。
     tail = 主课已经上完了，后面到了时候再补三课：萝卜熟了收第一茬、挑两门手艺、第一次给手艺加星。 */
import { goals } from './goals.js';
import * as rules from '../rules/index.js';

/* 顺序照着路走：种地和灶台都在自己家，河在东边，收购站、圣诞树、锻造台、裁缝台在镇中间，再往东出镇门，最后回家收菜 */
export const COURSE = [
  { id: 'walk',    icon: 'item:shoe_wood',    name: '走路',     free: true },
  { id: 'farm',    icon: 'item:seed_turnip',  name: '种萝卜' },
  { id: 'cook',    icon: 'item:roast_potato', name: '做饭' },
  { id: 'fish',    icon: 'item:rod',          name: '钓鱼' },
  { id: 'sell',    icon: 'ui:coin',           name: '卖东西' },
  { id: 'gift',    icon: 'ui:gift',           name: '拆礼物',   once: true },
  { id: 'sword',   icon: 'item:sword_wood',   name: '打木剑',   once: true },
  { id: 'thread',  icon: 'item:thread',       name: '搓线' },
  { id: 'copper',  icon: 'item:ore_copper',   name: '挖矿' },
  { id: 'slime',   icon: 'item:gel',          name: '打小怪' },
  { id: 'harvest', icon: 'item:turnip',       name: '收菜',     late: true },
];
/* 主课上完以后，到了时候再补的。挑手艺不催：体验日里七门都会，挑了体验日就结束，所以等小事和工具包都做完、或者体验日过了再教 */
export const TAIL = [COURSE[COURSE.length - 1], { id: 'crafts', icon: 'ui:star', name: '选手艺', once: true }, { id: 'star', icon: 'ui:star', name: '加星', once: true }];
export const lessonOf = (id) => COURSE.find((l) => l.id === id) || TAIL.find((l) => l.id === id) || null;

export const WALK_PX = 72;     // 走出去这么远就算会走了

/** 规则发来一件事 → 这一回做过什么（返回新的 hits；跟课没关系就原样还回去） */
export function hear(hits, e) {
  let k = null;
  switch (e && e.type) {
    case 'till': case 'plant': case 'water': case 'crop': case 'sell': case 'cook': case 'crafts': k = e.type; break;
    case 'xmas_gift': k = 'gift'; break;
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
    case 'walk': return (st.xp || 0) > 0;
    case 'farm': return s.harvested > 0 || did('farm');
    case 'cook': return s.cooked > 0 || did('cook');
    case 'fish': return s.fished > 0 || did('fish');
    case 'sell': return s.sold > 0;
    case 'gift': return !env.xmas;
    case 'sword': return !!rules.weaponOf(st) || did('wood');
    case 'thread': return !t || did('tailor');
    case 'copper': return !t || did('mine');
    case 'slime': return !t || did('hunt');
    case 'harvest': return s.harvested > 0;
    case 'crafts': return (st.crafts || []).length >= rules.CONTENT.MASTERY.max;
    case 'star': return Object.keys(rules.CONTENT.CRAFT_KINDS).some((k) => rules.keptStars(st, k) > 0);
    default: return true;
  }
}
/** 最要紧的四件事（收菜、钓鱼、卖东西、做饭）里还有几件没做过：用来看这个号是不是还没上手 */
export function missing(st) {
  const s = (st && st.stats) || {};
  return ['harvested', 'fished', 'sold', 'cooked'].filter((k) => !(s[k] > 0)).length;
}
export function finished(l, book, st, now, env) {
  if ((book.skip || []).includes(l.id) || heard(l.id, book.hits)) return true;
  /* 重学的时候：只能做一次的（礼物、第一把剑、选手艺）做过就不再教 */
  return !book.all || l.once ? known(l.id, st, now, env) : false;
}
export const goalFor = (id, book, st, now, env = {}) => goals(st, now, { ...env, lesson: id, hits: book.hits || {} })[0] || null;

/** 现在上哪一课：{ id, goal }，walk 没有 goal。at = 正在上的那一课（没做完就不换）。
    现在做不了的（没体力、料弄不到）先放着，往后找；一课都没有 = null。 */
export function lesson(book, st, now, env = {}, at = null) {
  const ready = (l) => { if (finished(l, book, st, now, env)) return null; if (l.free) return { id: l.id, goal: null }; const goal = goalFor(l.id, book, st, now, env); return goal ? { id: l.id, goal } : null; };
  if (book.tail) {
    if (env.scene && env.scene !== 'town') return null;      /* 人在外面玩着就不叫他回来 */
    for (const l of TAIL) {
      if (known(l.id, st, now, env) || (l.id === 'crafts' && !timeToChoose(st, now))) continue;
      const r = ready(l); if (r) return r;
    }
    return null;
  }
  const cur = at && COURSE.find((l) => l.id === at), stay = cur && ready(cur);
  if (stay) return stay;
  /* 萝卜熟了又正好在镇上：先去收，这是第一回看见种地有什么用（走路总是第一课） */
  const list = COURSE.slice(), inTown = !env.scene || env.scene === 'town' || env.scene === 'home';
  if (inTown && !ready(COURSE[0])) { const i = list.findIndex((l) => l.late), l = list[i], r = ready(l); if (r) return r; }
  for (const l of list) { const r = ready(l); if (r) return r; }
  return null;
}
/** 体验日过完了，或者该趁今天做的都做完了：可以挑两门手艺了 */
export function timeToChoose(st, now) {
  if (!rules.trialOn(st, now)) return true;
  const t = st.trial || {}; return rules.CONTENT.TRIAL.steps.every((s) => (t.done || []).includes(s.id)) && rules.hasGear(st, 'kit2');
}
/** 开课的时候排一张课表：这个号已经会的、做不了的不排（课表底下那一排小图标就是它） */
export function plan(book, st, now, env) {
  return COURSE.filter((l) => !finished(l, book, st, now, env) && (l.id !== 'thread' || rules.masters(st, 'tailor', now)) && (l.id !== 'sword' || rules.masters(st, 'wood', now))).map((l) => l.id);
}

// ===================================================================== 眼下这一个动作
const TOOL_SAY = { hoe: '拿起锄头', can: '拿起水壶', rod: '拿起鱼竿' };
const CELL_DO = { hoe: ['hoe', '锄一格地'], can: ['pour', '浇点水'] };
const SPOT_DO = { station: ['sell', '打开收购站'], seedshop: ['sell', '打开种子铺'], stove: ['cook', '打开灶台'], workbench: ['smith', '打开锻造台'], loom: ['spin', '打开裁缝台'], xmas_tree: ['gift', '拆礼物'] };
const NODE_DO = { copper: ['mine', '挖这块铜矿'], rock: ['mine', '敲石头'], tree: ['chop', '砍这棵树'], grass: ['reap', '割一把草'], bush: ['reap', '摘莓果'] };
const WILD_NAME = { wild: '野外', wild2: '二级野外', wild3: '三级野外' };

/** 在世界里（没开面板、没在钓鱼）该说哪一句。
    c = { id, goal, scene, info: world.guide.info(), tool, slot: (工具) → 第几格（1 起，0 = 没有）, place, hits }
    返回 { key, pic, keys, text, say, at }：pic 小画的名字；keys 键帽；at = { slot } 指着快捷栏哪一格 / { hud } 指着左上角 */
export function moment(c) {
  if (c.id === 'walk') return { key: 'walk', pic: 'walk', keys: ['W', 'A', 'S', 'D'], text: '走两步试试', say: '点地面也会走过去' };
  const g = c.goal, s = g && g.step, i = c.info || {};
  if (!s) return null;
  if (s.panel) return c.id === 'star'
    ? { key: 'star', pic: 'craft', keys: [], text: '能加一颗星了，点左上角', at: { hud: true } }
    : { key: 'open', pic: 'craft', keys: [], text: '挑两门最喜欢的手艺', open: s.panel };
  if (s.scene && s.scene !== c.scene) {
    const out = s.scene !== 'town', home = c.scene === 'home';
    return { key: 'go:' + s.scene, pic: out ? 'leave' : 'follow', keys: [], text: home ? '跟着光走，先出屋' : out ? '跟着光走，出镇门去' + (WILD_NAME[s.scene] || '野外') : '跟着光走，回镇里' };
  }
  if (!i.arrived) return { key: 'go', pic: 'follow', keys: [], text: '跟着光走' + (c.place ? '，去' + c.place : '') };
  if (s.tool && c.tool !== s.tool) {
    const n = c.slot ? c.slot(s.tool) : 0, seed = s.tool.startsWith('seed_');
    return { key: 'take:' + s.tool, pic: seed ? 'sow' : s.tool === 'rod' ? 'fish' : (CELL_DO[s.tool] || ['hoe'])[0], keys: n ? [String(n)] : [], text: TOOL_SAY[s.tool] || (seed ? '拿起种子' : '拿在手里'), at: n ? { slot: s.tool } : null };
  }
  const what = s.cells ? (s.tool ? (s.tool.startsWith('seed_') ? ['sow', '种下去'] : CELL_DO[s.tool] || ['hoe', '动手']) : ['reap', '把它收下来'])
    : s.water ? ['fish', '对着水甩竿'] : s.mobs ? ['hunt', '对着小怪挥剑'] : s.nodes ? NODE_DO[s.nodes[0]] || ['reap', '采下来'] : SPOT_DO[s.spot] || ['walk', '按一下'];
  if (!i.facing) return { key: 'near', pic: what[0], keys: [], text: s.mobs ? '走到小怪跟前' : s.water ? '走到水边，脸朝着水' : s.cells ? '走到框住的那格旁边' : '再走近一点' };
  return { key: 'do:' + (s.tool || s.spot || (s.mobs ? 'mob' : s.nodes ? 'node' : 'cell')), pic: what[0], keys: ['E'], text: what[1], act: true };
}

/** 学会了：图标 + 一句「有什么用」。c = { coins（刚赚的）, item（刚拿到的）, name: (id) → 名字 } */
export function payoff(id, c = {}) {
  const n = (x) => (c.name ? c.name(x) : x);
  switch (id) {
    case 'walk': return ['item:shoe_wood', '就这样走'];
    case 'farm': return ['item:turnip', '6 分钟就熟，到时候来收'];
    case 'cook': return ['ui:stamina', '干活会累，按 B 打开背包就能吃'];
    case 'fish': return [c.item ? 'item:' + c.item : 'item:crucian', '钓到了' + (c.item ? n(c.item) : '') + '，能卖钱'];
    case 'sell': return ['ui:coin', c.coins ? '赚了 ' + c.coins + ' 铜板' : '赚到铜板了'];
    case 'gift': return ['ui:gift', '送你的，已经在背包里'];
    case 'sword': return ['item:sword_wood', '出了镇门自动拿在手里'];
    case 'thread': return ['item:thread', '做衣服、做家具都用得上'];
    case 'copper': return ['item:ore_copper', '攒着，能打铜剑'];
    case 'slime': return ['item:gel', '打小怪掉材料，也掉铜板'];
    case 'harvest': return ['item:turnip', '种一颗、收一颗，拿去卖钱'];
    case 'crafts': return ['ui:star', '这两门的好东西你都会做了'];
    case 'star': return ['ui:star', '每升五级还能再加一颗'];
    default: return ['ui:check', '学会了'];
  }
}
