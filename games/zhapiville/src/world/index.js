/* 世界：把地图画出来，让人能在里面走、种地、采东西、串门、逛广场、布置自己的家。
   对外（见 ARCHITECTURE.md 和 V2_SPEC.md）：
     game.world.scene / .player / .toScreen(tx, ty) / .hint() / .charSprite() / .charAnims()
     game.world.travel({ to: 'plaza' | 'town' | 'home' | 'back', town?, uid? })
     game.world.place  我站在哪个地方：'town:T1'、'wild:T1'、'road:1'、'plaza'、'home:<谁>'；scene 只说是哪一种
     game.world.view   现在看的是哪座城、谁的家
     game.world.peers  现在和我站在同一个地方的别的真人玩家（presence 给的）
     game.world.refresh()  界面做了会改变场景的事（租摊位、捐工程…）以后叫一声
   外头是连着的一张大地图（怎么摆看 atlas.js，怎么一片一片搭看 outdoor.js）：走过边界不黑屏，坐标换到新的那个地方（crossOver）。
   坐电车、进屋、被打晕才切画面（enter）。屋里单独一间（scene.js）。
   城里不放假人：画出来的人只有自己和 presence 里的真人玩家。没人在线，城就是空的；没人住的房子、没人租的摊位就空着。 */
import { createGfx, loadAtlas, createArt, Layer, TILE, Z, zOf } from '../engine/gfx.js';
import { createInput } from '../engine/input.js';
import { buildHome, NODE_EMPTY, PLOT_W, PLOT_H } from './maps.js';
import { createHomeView } from './homeview.js';
import * as atlas from './atlas.js';
import { Scene } from './scene.js';
import { createOutdoor } from './outdoor.js';
import { createLooksArt } from './looks-art.js';
import { createAir } from './air.js';
import { createDeco } from './deco.js';
import { createCharFactory, Actor } from './chars.js';
import { createCombat } from './combat.js';
import { createHold } from './hold.js';
import { createChop } from './chop.js';
import { createHeld, tierNo, tierOf, SWING_SHOW } from './held.js';
import { createXmasWorld } from './xmas.js';
import { createPets } from './pets.js';
import { createLetters } from './letters.js';
import { createDeed } from './deed.js';
import { createMayorArt } from './mayor.js';
import { createParty } from './party.js';
import { createMusic } from '../engine/music.js';
import { season } from '../rules/time.js';
import { createGuide } from './guide.js';
import { createLevelUp } from './levelup.js';
import { createToll, winterArt } from './toll.js';
import { createVillage } from './village.js';
import { createBike } from './bike.js';
import { BIKE } from '../data/bike.js';
import { homeKey, plotOf, isHomes, sceneOf } from './homekey.js';
import { applyYard } from './yard.js';
import { paceAt, easePace } from './pace.js';
import { streetOf, streetsFor, capacity, homeLabel, isHome, streetLookOf } from '../data/homes.js';
import { cleanPlan } from '../data/townplan.js';

const REACH = 30;                       /* 离目标多近才够得着 */
const DIRV = { left: [-1, 0], right: [1, 0], up: [0, -1], down: [0, 1] };
const HALF = 4, FEET = 4;               /* 脚下碰撞盒：宽 8、高 4 */
const KINDS = ['town', 'wild', 'wild2', 'wild3', 'plaza', 'road', 'home'];
const OVER = 6;                         /* 走过边界几个像素才算进了隔壁（在边上来回晃不会换来换去） */
const WILD_LEVEL = { wild: 1, wild2: 2, wild3: 3 };
const NODE_VERB = { copper: '挖铜矿', iron: '挖铁矿', gold: '挖金矿', tree: '砍柴', rock: '捡石头', bush: '摘野莓', mushroom: '采蘑菇', herb: '挖野菜', flower: '摘花', grass: '割草', hardwood: '砍硬木', amber: '敲琥珀', truffle: '挖松露', honey: '取蜂蜜', silk: '摘蚕茧', dye: '摘染料花', lingzhi: '采灵芝', goldwood: '砍金丝木', lotus: '摘雪莲', pearl: '取珍珠' };
const WAVE_EMOTE = 'emote_heart';        /* 打招呼时头顶冒的小图标 */
const WAVE_GAP = 1.8;                   /* 两次打招呼至少隔几秒（免得连点刷屏） */
const EMOTE_RE = /^emote_[a-z]{1,12}$/; /* 别人发来的表情名只认这个样子的 */
const EMOTE_FRESH_MS = 4000;            /* 别人的表情：多久以内的才算“刚刚” */
const PEER_SNAP = 420;                  /* 别人的位置一下差这么远：直接放过去，不用跑过去 */
const STEP = 0.245;                     /* 走路几秒迈一步 */
const PEER_LABEL_FAR = 120;             /* 别的玩家离多近就标名字 */
const STALL_LABEL_FAR = 130;            /* 摊位离多近就标摊主的名字 */
const DIRS = ['up', 'down', 'left', 'right'];
const NAME_OF = (key) => { const p = atlas.place(key); return p ? p.kind : 'home'; };
const sleep = (ms) => new Promise((ok) => setTimeout(ok, ms));

export async function createWorld(game, { canvas, scene: startScene = 'town' }) {
  const gfx = createGfx(canvas);
  const input = createInput(canvas);
  const base = new URL('../../assets/', import.meta.url).href;
  /* 每个镇自己那套画：自己镇的和别的图一起取，别的镇走近了再取（looks-art.js） */
  const looks = createLooksArt({ base, snow: !!window.TOWN_XMAS }), mineArt = looks.need(atlas.townNo((game.state && game.state.town) || 'T1') || 1);
  const [terrain, props, crops, items, fx, chars, combatArt, xmasArt, charsXmas, heldArt, shoeArt, petArt, partyArt, storyArt, ...moreArt] = await Promise.all(['terrain', 'props', 'crops', 'items', 'fx', 'chars', 'combat', 'xmas', 'chars_xmas', 'held', 'shoes', 'pets', 'party', 'story', 'tools', 'post', 'village', 'bike', 'house'].map((n) => loadAtlas(base, n)));
  /* combat：矿、怪、剑光（打怪用）。没加载出来时是空的，矿用石头顶着、野外不放怪 */
  const art = createArt([terrain, props, crops, items, fx, combatArt, xmasArt, heldArt, shoeArt, petArt, partyArt, storyArt, ...moreArt]);
  await Promise.all([mineArt, looks.sheet('district')]); looks.join(art); const air = createAir({ art, gfx });
  /* 牌子和节日装饰：运行时画的图集要在搭场景之前准备好 */
  /* 无人小店、野外售票亭：冬天换成有雪的那张 */
  art.atlases.push(winterArt(await loadAtlas(base, 'lux'), !!window.TOWN_XMAS));
  const deco = createDeco(gfx, art, { xmas: !!window.TOWN_XMAS });
  /* 背景音乐（town-config.js 里 TOWN_MUSIC = false 可以只关音乐；静音按钮会把音乐和音效一起关） */
  const musicOn = window.TOWN_MUSIC !== false;
  const music = createMusic(game.sfx, { xmas: !!window.TOWN_XMAS });
  let musicT = 0;
  const factory = createCharFactory(chars, [charsXmas]);
  const rules = game.rules;
  const B = () => game.backend;
  /* 后端的新方法可能还没有（老版本、出错）：统一包一层，拿不到就给默认值 */
  const ask = async (fn, fallback) => { try { const r = await fn(); return r == null ? fallback : r; } catch (e) { return fallback; } };

  const burgs = new Map();              /* 镇 → 住户和工程（见 burg） */
  /* 屋里那一间，用到才搭；外头一张大地图，走到哪儿搭到哪儿 */
  let house = null; const homeScene = () => house || (house = new Scene(gfx, art, deco.decorate(roomMap())));
  /* 屋里的摆设画没加载出来：那几样就不立了，别立一块缺图 */
  const roomMap = () => { const m = buildHome(); m.props = m.props.filter((p) => p.kind === 'guestbook' || art.has(p.frame)); return m; };
  const myTown = () => (game.state && game.state.town) || 'T1';
  const myHome = () => homeKey(myTown(), game.state && game.state.slot);   /* 我家那块地在哪张图上 */
  const out = createOutdoor({ gfx, art, deco, towns: atlas.townNo((game.state && game.state.town) || 'T1') || 1, gear: (id) => { const pass = toll.gate(id); return pass === undefined ? inv(id) > 0 : pass; }, toll: true, me: (r) => (cur && cur !== house && cur.p ? { x: player.x + (cur.p.x - r.p.x) * TILE, y: player.y + (cur.p.y - r.p.y) * TILE } : null), onLoad: dress, onDrop: undress, keep: (key) => key === 'town:' + myTown() || key === myHome() });
  /* 自己家可能在街上：先把街修到自家门口，人才有地方站（别的街等名单来了再长，见 grow） */
  if (myTown() === 'T1' && Number.isInteger((game.state || {}).slot)) out.layOut({ streets: streetsFor([game.state.slot], atlas.townPlan()) });
  /* 去别的镇的野外要门票：亭子、杆子、在那边采和打算谁的 */
  const toll = createToll({ game, art, near: () => (cur && cur !== house ? out.near() : []), changed: (l) => { for (const r of l) { fill(r); syncNodes(r, true); } } });
  looks.on(() => { out.stale = true; });
  let cur = null;                       /* 我站着的地方：外头的一个地方，或者屋里 */
  const at = (kind) => out.load(atlas.keyOf(kind, view.town));
  /* 一样一个地方，按种类拿（拿的是我现在这个镇的）：给测试和老写法用 */
  const scenes = { get town() { return at('town'); }, get wild() { return at('wild'); }, get wild2() { return at('wild2'); }, get wild3() { return at('wild3'); }, get plaza() { return out.load('plaza'); }, get road() { return cur && cur.kind === 'road' ? cur : out.load('road:1'); }, get home() { return homeScene(); } };
  const dyn = new Layer(gfx.scene, 500, 'cut');       /* 每帧重画：人、特效、光标 */
  const soft = new Layer(gfx.scene, 200, 'soft');     /* 半透明：影子 */
  const mobLayer = new Layer(gfx.scene, 64, 'blend', 1); /* 野外的怪（自带半透明影子）：排在场景物件后面画，影子才叠得对 */

  const me = game.state || {};
  /* 跑鞋：背包里最好的那双，画在脚上。tier 0 = 没有 */
  const { MOVE, SHOES } = game.content;
  const RUN = [MOVE.jog]; for (const w of Object.values(SHOES)) RUN[w.tier] = w.run;
  const shoeTier = (s) => { const id = s && rules.shoesOf(s); return id ? SHOES[id].tier : 0; };
  const lookOf = (s) => ({ ...(s && s.look), shoe: shoeTier(s) });
  const player = new Actor(factory, lookOf(me), me.name);
  let pace = 1;                         /* 镇越大走得越快（pace.js）；进出镇的时候慢慢变过去 */
  let shoe = shoeTier(me), dash = false;  /* 穿的是第几档；这会儿是不是按着 Shift 在跑 */
  let path = null, pending = null;      /* 点地面走路的路点；走到以后要做的事 */
  let target = null;                    /* 现在对着的东西 */
  /* 现在看的是哪座城（自己的还是串门）、谁的家 */
  const view = { town: me.town || 'T1', visiting: false, home: null };
  /* 每个镇一份：住户（真人；只有自己时就只有自己）、门牌、工程。走远了地图拆掉，名单还留着 */
  function burg(town) {
    let b = burgs.get(town);
    if (!b) burgs.set(town, (b = { town, members: [], bySlot: new Map(), got: 0, project: null, parts: new Map(), get mine() { return town === myTown(); } }));
    return b;
  }
  /* 一个镇有好几张图（中心一张、每条街一张）：住户、工程全镇一份，地图和庄稼一张图一份。
     part 借着 burg 的东西用（原型就是 burg），写只写自己的 region、farm */
  function part(r) {
    const b = burg(r.town); let p = b.parts.get(r.key);
    if (!p) b.parts.set(r.key, (p = Object.assign(Object.create(b), { key: r.key, region: null, farm: null })));
    return p;
  }
  const here = () => burg(view.town), burgOf = (region) => (region && region.town ? burg(region.town) : here());
  let nearTowns = [];                   /* 画面附近有人家的图：镇中心、街，一张图一个（ctx.towns()） */
  const peers = new Map();              /* 和我在同一个地方的别的真人玩家（presence）：uid → { actor, tx, ty, emoteAt, lookT } */
  const effects = [];                   /* 一次性的小特效 */
  const taken = { 2: new Set(), 3: new Set() };   /* 今天已经被采走的二、三级节点 */
  let stalls = [], furn = [];
  const xm = createXmasWorld({ game, art, gfx, effects });   /* 圣诞树、圣诞帽、水晶球、小火车 */
  /* 打怪：怪、挥剑、心。出错只关掉它自己 */
  const combat = createCombat({ game, art, player, effects, scene: () => cur, away: toll, move: (dx, dy) => tryMove(dx, dy), faint: faintBack, levelOf: (town) => village.level(town) });
  const held = createHeld(art);         /* 野外拿在手上的剑：自己的、别的玩家的 */
  const myUid = () => game.state && game.state.uid;
  const atHomeTown = () => !view.visiting;
  /* pets.js 和 party.js 用的：都是现取现用的函数，别存下来 */
  const ctx = { game, art, gfx, effects, player, peers, view, cur: () => cur, time: () => time, myUid, atHomeTown, plot: myPlot, bySlot: () => here().bySlot, atlas, towns: () => nearTowns, regions: around, region: (key) => out.get(key), townCount: () => out.count, blocked: (x0, y0, x1, y1) => cur.blocked(x0, y0, x1, y1), say: (e, s) => player.say(e, s) };
  const homeMine = () => !!(cur && cur === house && view.home && view.home.mine);
  ctx.pinned = () => { const g = world.guide && world.guide.info(); return !!(g && g.on && String(g.id).startsWith('spot:door')); };   /* 指路的牌子正插在门口 */
  ctx.homeMine = homeMine; ctx.guest = () => guest(); ctx.furn = () => furn;
  const rooms = createHomeView({ game, art, player, inside: () => !!cur && cur === house, mine: homeMine, items: () => homeItems(), hour: () => hourNow(), snow: !!window.TOWN_XMAS });   /* 窗外的天、炉火、摆家具的样子 */
  const pets = createPets(ctx);         /* 家里的蛋和小动物、跟在身后的小动物（自己的、别的玩家的） */
  const deed = createDeed(ctx);         /* 还没拿到钥匙：自己那间的门上挂一把锁 */
  const mayor = createMayorArt(ctx);    /* 村长的绶带、头顶的金章、家门口的旗 */
  const letters = createLetters(ctx);   /* 有信没看：自家信箱竖小红旗 */
  const party = createParty(ctx);       /* 敲钟以后全镇一起玩的那一局 */
  const village = createVillage({ ...ctx, burg, ask });   /* 村庄成长：第四项往后的房子、等级牌、小活动、修好那一刻的烟花 */
  const bike = createBike({ ...ctx, factory, party, soon: () => { presenceT = 1; } });   /* 自行车：自己的、别人的 */
  let lastUsed = null, fishAt = null, ripe = [], ripeT = 0, tintT = 0, syncT = 0, watchT = 0, countT = 0, gateAt = null, time = 0, running = false, farmDirty = true, farmTick = 0, presenceT = 0, membersT = 0, pollT = 0, switching = false, refreshT = null, waveT = -99, emoteN = 0, emoteAt = 0;

  const inv = (id) => (game.state && game.state.inv && game.state.inv[id]) || 0;
  const itemName = (id) => { const it = (game.content.ITEMS || {})[id]; return (it && it.name) || id; };
  /* 能不能请朋友来住（联网了才有邀请链接，界面也得装好了） */
  const canInvite = () => { try { const inv = B().invite; return !!(inv && inv.on && game.ui && game.ui.open); } catch (e) { return false; } };
  const guest = () => !!(rules.lodging && rules.lodging(game.state));   /* 新手教学还没做完，房子还锁着（rules/deed.js） */
  const peerName = (p) => (p && p.actor && p.actor.name) || '邻居';

  const world = {
    pets, party, village, combat, bike,
    gfx, art, input, scenes, player, peers, view, outdoor: out, looks,
    get scene() { return cur ? sceneOf(cur.map.id) : null; },
    get place() { return cur ? placeKey() : null; },
    get target() { return target; },
    toScreen(tx, ty) { return gfx.toScreen(tx * TILE, ty * TILE); },
    start, goto: switchScene, refreshMembers, travel, refresh: refreshSoon,
    /* 给测试和界面用：让主角走到某个世界像素 */
    walkTo(x, y, then) { setPath(x, y, then || null); },
    get members() { return here().members; },
    /* 镇规划（net/townplan.js 取来、听来的）：街名、样子、排法、公共地。一样的就什么也不动 */
    setPlan(p) { return grow(cleanPlan(p)); },
    /** 小镇管理要看的：这一个镇有几条街、谁住哪一户、还空几户。名单是上次问到的那份，自己总在里头 */
    townState() {
      const plan = atlas.townPlan(), streets = atlas.streetCount(), b = burg('T1'), s = game.state, cap = capacity(streets, plan);
      const members = b.members.map((m) => ({ uid: m.uid, name: m.name, slot: m.slot, look: m.look, online: !!m.online }));
      return { town: 'T1', streets, plan, members, capacity: cap, free: Math.max(0, cap - [...b.bySlot.keys()].filter((k) => isHome(plan, k)).length), me: s && b.mine ? s.uid : null };
    },
    /** 门牌怎么写：'枫林街 3 号'。别的镇没有街，只写几号 */
    homeLabel: (slot, town = myTown()) => (town === 'T1' ? homeLabel(slot, atlas.townPlan()) : (slot + 1) + ' 号'),
    /** 这一户的房子是哪个颜色（0..4，house_a … house_e）：开头剧情、拿钥匙那两幕要和外头那间一样 */
    houseLook(slot, town = myTown()) { const p = homeMap(town, slot), h = p && p.props.find((q) => q.kind === 'house' && q.slot === slot), k = h ? 'abcde'.indexOf(h.frame.slice(6, 7)) : -1; return k < 0 ? (slot || 0) % 5 : k; },
    get stalls() { return stalls; },
    get project() { return burg(myTown()).project; },
    /* 给界面用：现在对着的东西能干什么。{ text, can }，can = 按交互键会不会真的做事；没对着东西时是 null */
    hint,
    /* 给界面用（换装、邻居列表的小头像）：某个外观的某一帧在哪张画布的哪一块。没有图时返回 null */
    charSprite(look, frameName = 'idle_down_0') { const a = factory.build(look); const f = a && a.frames[frameName]; return f ? { canvas: a.image, x: f.x, y: f.y, w: f.w, h: f.h } : null; },
    charAnims() { return chars.anims || {}; },
    hats() { return (chars.raw && chars.raw.hatNames) || []; },
  };
  /* 指路：脚下的光带和目的地上头的小牌子（去哪儿由界面交过来） */
  const guide = world.guide = createGuide({ gfx, art, game, base, w: { offering: () => pets.offering(),
    cur: () => cur, player, view, plot: myPlot, target: () => target, hint, fishing: () => !!fishAt, project: () => burg(myTown()).project, mobs: combat.list, regions: around, atlas, townCount: () => out.count,
    gone: () => new Set([...taken[2], ...taken[3]]),
    help() {   /* 同镇邻居家锄过又干着的地：[x, y, 哪张图]，x、y 是那张图自己的像素 */
      const list = []; if (view.visiting) return list;
      for (const t of nearTowns) if (t.mine && t.region) for (const p of t.region.map.plots) { const m = t.bySlot.get(p.slot); if (!m || m.uid === myUid() || !m.plot) continue;
        for (let y = 0; y < PLOT_H; y++) for (let x = 0; x < PLOT_W; x++) { let v = null; try { v = rules.cellView({ plot: m.plot }, x, y, game.now()); } catch (e) { v = null; } if (v && v.crop && !v.wet && !v.crop.ripe && !(m.helped || []).includes(x + ',' + y)) list.push([(p.farm.x + x) * TILE + 8, (p.farm.y + y) * TILE + 8, t.key]); } }
      return list;
    },
  } });

  /* ---------------- 提示：对着的东西能干什么 ---------------- */
  function hint() {
    const bh = bike.hint(target); if (bh !== undefined) return bh;
    const t = target, s = game.state; if (!t || !s) return null;
    if (t.type === 'cell') {
      let v; try { v = rules.cellView(s, t.x, t.y, game.now()); } catch (e) { return null; }
      const tool = game.tool;
      if (v.crop && v.crop.ripe) return { text: '收 ' + itemName(v.crop.id), can: true };
      if (tool === 'hoe' && !v.tilled) return { text: '锄地', can: true };
      if (tool === 'can' && v.tilled && !v.wet) return { text: '浇水', can: true, hold: hold.count() > 1 };
      if (tool.startsWith('seed_') && v.tilled && !v.crop) return { text: '种 ' + itemName(tool.slice(5)), can: true, hold: hold.count() > 1 };
      if (v.crop) { const m = Math.max(1, Math.ceil(v.crop.msLeft / 60000)); return { text: itemName(v.crop.id) + ' · 还要 ' + (m >= 60 ? Math.floor(m / 60) + ' 小时 ' + (m % 60 ? (m % 60) + ' 分' : '') : m + ' 分钟') + (v.wet ? '' : ' · 该浇水了'), can: false }; }
      if (!v.tilled) return { text: '空地 · 拿锄头来锄', can: false };
      return { text: '锄好了 · 拿种子来种', can: false };
    }
    if (t.type === 'helpcell') return t.done ? { text: '这格你帮过了，等' + t.name + '回来', can: false } : { text: '帮' + t.name + '浇水', can: true };
    if (t.type === 'node') {
      if (foreign(t)) return { text: foreign(t), can: false };
      if (t.node.gone) return { text: '今天被人采走了', can: false };
      return t.node.ready === false ? { text: '还没长出来', can: false } : { text: NODE_VERB[t.node.kind] || '采集', can: true, mouse: true };
    }
    if (t.type === 'peer') return { text: '向 ' + peerName(t.peer) + ' 打招呼', can: true };
    if (t.type === 'mob') return combat.hint(t.mob);
    if (t.type === 'party') return party.hint(t);
    if (t.type === 'water') return { text: '钓鱼', can: game.tool === 'rod' };
    if (t.type === 'floor') return t.bad ? { text: t.bad === 'pet_corner' ? '这儿留给小动物' : '这里放不下', can: false } : { text: (furnMeta(t.id).wall ? '挂在这儿' : '摆在这儿') + (t.i >= 0 ? ' · 按 R 放回去' : ''), can: true };
    if (t.type === 'pet') return pets.petHint(t.pet);
    if (t.type === 'furn') {
      const mine = view.home && view.home.mine;
      if (t.item.id === 'f_wardrobe') return mine ? { text: '换衣服 · 按 R 挪地方', can: true } : { text: '衣柜', can: false };
      if (t.item.id === 'f_bed') return mine ? { text: '给床挪个地方', can: true } : { text: '床', can: false };
      return mine ? { text: '收起' + itemName(t.item.id), can: true } : { text: itemName(t.item.id), can: false };
    }
    if (t.type === 'spot') {
      const k = t.spot.kind, home = ours(t), mine = home && t.spot.slot === s.slot, owner = burgOf(t.region).bySlot.get(t.spot.slot);
      const plain = { station: '收购站', seedshop: '种子铺', market: '交易行', notice: '留言板', tram: '电车站', well: '水井', workbench: '锻造台', loom: '裁缝台', project: '小镇工程', guestbook: '留言本', lux: '无人小店', hall: '镇公所' }[k];
      if (plain) return { text: plain, can: true };
      if (k === 'toll') return toll.hint(t.spot);
      if (k === 'xmas_tree') return { text: xm.hint(), can: true };
      if (k === 'nest') return pets.hint(t.spot, mine || homeMine(), owner);
      if (k === 'bowl') return pets.bowlHint();
      if (k === 'bell') return party.bellHint();
      if (k === 'village') return village.hint(t.spot, home);
      if (k === 'stall') { const st = stalls.find((x) => x.slot === t.spot.slot); return st && st.uid ? { text: (st.mine ? '我' : st.name) + '的摊位', can: true } : { text: '空摊位 · 可以租', can: true }; }
      /* 没人住的房子、地、信箱：在自己城里而且能发邀请时，点一下就是“请朋友来住” */
      const invitable = !mine && !owner && home && canInvite(), more = invitable ? ' · 请朋友来安家' : '';
      if (k === 'stove') return mine ? { text: '做饭', can: true } : { text: owner ? owner.name + '家的灶台' : '空房子的灶台', can: false };
      if (k === 'door' && guest()) return { text: mine ? '门锁着 · 还没拿到钥匙' : owner ? owner.name + '的家' : '空房子', can: false };
      if (k === 'door') return mine ? { text: '回家', can: true } : owner ? { text: '去' + owner.name + '家看看', can: true } : { text: '空房子' + more, can: invitable };
      if (k === 'sign' && !mine && owner && gateShut(owner)) return { text: owner.name + '家关着院门' + (game.ui && game.ui.post ? ' · 塞封信' : ''), can: !!(game.ui && game.ui.post) };
      if (k === 'sign') return mine ? { text: '我的地', can: false } : owner ? { text: owner.name + '的地', can: false } : { text: '空地' + more, can: invitable };
      if (k === 'mailbox') return mine ? { text: letters.unread() || letters.notes() ? '拆信' : '看看信箱', can: true } : owner ? { text: game.ui && game.ui.post ? game.ui.post.hint(owner) : owner.name + '家的信箱', can: !!(game.ui && game.ui.post) } : { text: '空房子的信箱' + more, can: invitable };
    }
    return null;
  }

  /* ---------------- 场景切换 ---------------- */
  /* 画面附近的地方：外头是搭好了的那几个，屋里只有这一间 */
  const indoors = [null];
  function around() { if (cur && cur === house) { indoors[0] = house; return indoors; } return out.near(); }
  /* 我在哪儿，也就是进哪个频道 */
  function placeKey() { return cur === house ? 'home:' + ((view.home && view.home.uid) || myUid()) : cur.key; }
  /* 站在哪个镇的地方，看的就是哪个镇；在广场上、路上，算自己的镇 */
  function lookTown() { if (cur === house) return; view.home = null; view.town = cur.town || myTown(); view.visiting = view.town !== myTown(); }
  function sight() { const l = []; if (cur !== house) for (const r of out.near()) if (isHomes(r.kind)) l.push(part(r)); nearTowns = l; }
  /* 'town' 这样只说种类的，指我现在这个镇的 */
  const keyFor = (name) => (atlas.place(name) ? name : name === 'road' ? 'road:' + (atlas.townNo(view.town) || 1) : atlas.keyOf(name, view.town));
  function say(way) {
    /* 先把“我站在哪儿”报成新地方的位置，再进这个地方的频道（不然别人第一眼看到的是我在上一个地方的坐标）。走过去的用 move：不断线 */
    try {
      const p = B().presence, pos = myPos(), info = { name: player.name, look: player.look, x: pos.x, y: pos.y, dir: pos.dir };
      if (way === 'walk' && p.move) { p.update(pos); p.move(placeKey(), info); } else { p.leave(); p.update(pos); p.join(placeKey(), info); }
      watchT = 9;
    } catch (e) { /* 没有 presence 就算了 */ }
  }
  /* 传送：电车、进出屋、被打晕、刚打开 */
  function enter(name, spawn, dir) {
    if (name === 'home') { const h = homeScene(); out.setActive(false); h.setActive(true); cur = h; hideOld(h); }
    else {
      const key = keyFor(name), q = atlas.place(key), n = q.n; if (q.s > atlas.streetCount()) out.layOut({ streets: q.s }); if (n > out.count && atlas.place(key).kind !== 'road') out.setTowns(n);
      if (house) house.setActive(false); out.setActive(true); out.go(key); cur = out.cur;
    }
    lookTown();
    const s = spawn || cur.map.spawn;
    player.x = s.x; player.y = s.y; if (dir) player.dir = dir;
    path = null; pending = null; target = null; peers.clear(); gateAt = null;
    chop.stop(); combat.enter(cur); xm.leave(); pets.enter(cur); party.enter(cur); bike.enter();
    pace = wantPace();
    camera(); if (cur !== house) out.update(gfx.view); sight(); combat.sync(around());
    say('jump');
    game.emit('scene', sceneOf(cur.map.id));
    refreshScene();
  }
  /* 走过边界：画面不动，活动坐标换成新地方的。凡是记着坐标的都一起挪 */
  function crossOver() {
    if (cur === house) return;
    if (player.x >= -OVER && player.y >= -OVER && player.x <= cur.pxW + OVER && player.y <= cur.pxH + OVER) return;
    const r = out.at(Math.floor(player.x / TILE) + cur.p.x, Math.floor(player.y / TILE) + cur.p.y); if (!r || r === cur) return;
    const { x, y } = out.go(r.key); cur = r; lookTown();
    player.x += x; player.y += y;
    if (path) for (const q of path) { q.x += x; q.y += y; }
    if (fishAt) { fishAt.x += x; fishAt.y += y; }
    for (const p of peers.values()) { p.tx += x; p.ty += y; if (p.actor) { p.actor.x += x; p.actor.y += y; } }
    for (const e of effects) { e.x += x; e.y += y; if (e.z !== undefined && e.z < Z.fx - 1) e.z += y * 0.001; }
    for (const m of [combat, pets, letters, party, xm, deco, lvup, held, guide, village, bike]) if (m.shift) m.shift(x, y);
    combat.cross(cur); camera(); out.update(gfx.view); sight(); combat.sync(around());
    say('walk');
    game.emit('scene', sceneOf(cur.map.id));
    refreshScene();
  }
  async function switchScene(name, spawn, dir) {
    if (switching || !(atlas.place(name) || KINDS.includes(name))) return false; switching = true;
    bike.off();                          /* 坐电车、进屋、被打晕：车留在原地 */
    const fade = document.getElementById('fade');
    if (fade) fade.classList.add('on');
    await sleep(200);
    enter(name, spawn, dir);
    camera(); draw();
    await sleep(60);
    if (fade) fade.classList.remove('on');
    switching = false;
    return true;
  }
  /* 坐电车 / 进屋 / 回来。界面调这个。 */
  const gateShut = (m) => !!(m && m.plot && m.plot.yard && m.plot.yard.shut);
  async function travel(o) {
    o = o || {};
    if (switching) return false;
    const s = game.state;
    if (o.to === 'home') {
      const uid = o.uid || myUid(), mine = uid === myUid();
      /* 朋友住在别的城：先坐车过去，再进门（好友面板的“去串门”用） */
      if (!mine && o.town && (o.town !== view.town || cur.map.id === 'plaza' || cur.map.id === 'road')) {
        const moved = await travel({ to: o.town === s.town ? 'back' : 'town', town: o.town });
        if (!moved) return false;
      }
      let h;
      if (!mine && gateShut(here().members.find((x) => x.uid === uid)) && !inYard(uid)) { game.ui.toast('他家关着院门，写封信吧', 'info'); return false; }
      if (mine) h = { uid, mine: true, name: s.name, slot: s.slot, items: null };
      else { const got = await ask(() => B().home.get(uid), null); if (!got) { game.ui.toast('进不去，主人不在', 'info'); return false; } const m = here().members.find((x) => x.uid === uid); h = { uid, mine: false, name: got.name, slot: m ? m.slot : 0, items: got.items || [] }; }
      if (mine) { view.town = myTown(); view.visiting = false; }
      view.home = h; game.sfx.play('door');
      return switchScene('home', null, 'up');
    }
    if (o.to === 'plaza' || o.to === 'town' || o.to === 'back') {
      const dest = o.to === 'back' ? s.town : o.to === 'town' ? o.town || s.town : null;
      if (o.to !== 'plaza' && isHomes(cur.map.id) && dest === view.town) return false;
      /* 车票：规则里的 tram 动作扣钱，钱不够就上不了车 */
      const fare = await game.act({ type: 'tram' }); if (!fare.ok) return false;
      game.sfx.play('door');
      if (o.to === 'plaza') return switchScene('plaza', null, 'up');
      await refreshTown(dest);
      const tram = out.mapOf('town:' + dest).spots.find((x) => x.kind === 'tram');
      return switchScene('town:' + dest, { x: tram.x - 18, y: tram.y + 6 }, 'down');
    }
    return false;
  }

  /* ---------------- 同城的人 ----------------
     members = 这座城的住户，全是真人（自己城里含自己；只有自己时就只有自己一个）。
     没人住的门牌不在名单里：bySlot.get(slot) 拿不到，就是空房子。
     这里只管门牌和地里的庄稼；人只有在线、而且和我在同一个地方时才画出来（见 wirePresence）。 */
  function refreshMembers() { return refreshTown(view.town); }
  async function refreshTown(town) {
    const t = burg(town), api = B(); t.got = performance.now();
    const got = await ask(() => (t.mine ? api.town.members() : api.town.members(town)), null);
    /* 没问到（断网）：先用着上一份，别让邻居的房子忽然变成空房子 */
    if (Array.isArray(got)) { t.members = got.filter((m) => m && m.uid != null && Number.isInteger(m.slot)); t.bySlot = new Map(t.members.map((m) => [m.slot, m])); }
    if (town === 'T1') grow();           /* 新来的住进了还没修的街：街当场长出来，不用刷新 */
    for (const p of t.parts.values()) if (p.region) { setHomes(p); hideOld(p.region); }      /* 刚领到钥匙：门口那个窝也跟着搬进屋 */
    farmDirty = true;
  }
  function setHomes(p) { deco.setHomes(p.region, p.bySlot, game.state && game.state.slot, p.mine && !guest()); setYards(p); }
  /* 每家院子：主人挑的栅栏、院门开着还是关着（yard.js）。自己家的听自己的存档，别人家的听名单 */
  function setYards(p) {
    const s = game.state; let ch = false;
    for (const q of p.region.map.plots) { const me = p.mine && s && s.slot === q.slot, m = p.bySlot.get(q.slot), y = me ? s.plot && s.plot.yard : m && m.plot && m.plot.yard; if (applyYard(p.region, q.slot, y, me)) ch = true; }
    if (ch && p.region === cur) unstick();
  }
  /* 我是不是已经在这户的院子里（院门关上之前就进来的，照样能敲门） */
  function inYard(uid) { if (!cur || cur === house || !cur.within) return false; const b = burg(cur.town || myTown()), m = b.members.find((x) => x.uid === uid), q = m && cur.map.plots.find((p) => p.slot === m.slot); return !!q && player.x > q.ox * TILE && player.x < (q.ox + 10) * TILE && player.y > q.oy * TILE && player.y - FEET < (q.oy + 11.75) * TILE; }
  /* 街修到哪儿：看 T1 的名单和镇规划，谁算都是同一个数（data/homes.js 的 streetsFor），不用商量。
     有人搬走、街该缩回去的时候：我自己家的街、我正站着的街不收，等人走开了下次再说 */
  function grow(plan = atlas.townPlan()) {
    const s = game.state, slots = burg('T1').members.map((m) => m.slot); if (s && myTown() === 'T1' && Number.isInteger(s.slot)) slots.push(s.slot);
    const n = Math.max(streetsFor(slots, plan), (cur && cur.p && cur.p.s) || 0, view.home && view.town === 'T1' ? streetOf(view.home.slot || 0) : 0);
    /* 镇长出街了 = 大家都住进这一个镇了。原来的第二镇没人住也不拆：那片地留着当郊外，野外照旧买票进（toll.js） */
    const towns = slots.some((k) => streetOf(k) > 0) ? Math.max(2, out.count) : out.count;
    if (!out.layOut({ streets: n, plan, towns })) return false;
    /* 有的图重搭过：对着的东西是旧图上的，重新找；新栅栏、新树压着人就挪开 */
    target = null; if (cur && cur !== house) unstick(); farmDirty = true; return true;
  }
  /* 一共有几个镇：路修到哪儿看这个 */
  async function countTowns() {
    const l = await ask(() => B().town.list(), []); let n = Math.max(out.count, 1);
    /* 镇是一个接一个开的。名单里冒出个离得老远的号（库里真有过 T7777），那是写错的：路不能为它修出去几千里。中间空几个（人搬走了）没关系 */
    if (Array.isArray(l)) for (const k of l.map((t) => atlas.townNo(t && (t.id || t.town))).sort((a, b) => a - b)) if (k <= n + 4) n = Math.max(n, k);
    n = Math.max(n, atlas.townNo(myTown()));
    if (out.setTowns(n) && cur && cur !== house) unstick();
  }
  /* 一个地方刚搭好：该有的都给它摆上 */
  function dress(r) {
    if (r.kind === 'town' || r.kind === 'wild') looks.need(r.p.n);
    if (r.kind === 'street') looks.need(streetLookOf(atlas.townPlan(), r.p.s) + 1);   /* 街的样子是 LOOKS 的下标，need 要的是第几个镇 */
    if (isHomes(r.kind)) {
      const t = part(r), b = burg(r.town); t.region = r;
      if (!t.farm) t.farm = new Layer(r.group, 600, 'cut');
      setHomes(t); farmDirty = true;
      if (!b.got || performance.now() - b.got > 40000) refreshTown(r.town);
    }
    toll.dress(r); r.nodeSig = ''; syncNodes(r, true); hideOld(r); fill(r);
  }
  /* 地图自带、现在不该露面的：盖了喷泉的水井；院门口的窝（蛋和小动物都住进屋里了）。
     只有还没拿到钥匙的新玩家，进不了屋，自己那颗蛋先放在门口的窝里 */
  function petSpot(r, sp) { return r === house ? homeMine() : guest() && r.town === myTown() && !!game.state && sp.slot === game.state.slot; }
  function hideOld(r) { r.setHidden((p) => (p.kind === 'well' && !!r.done && r.done.has('fountain')) || (p.kind === 'nest' && !petSpot(r, p))); }
  /* 整件挪：床、衣柜收不回背包，也能换地方。再按一次就不挪了 */
  function shiftFurn(t) { rooms.lift(t.i); game.sfx.play('gather'); buildFurniture(); }
  function undress(r) { if (!isHomes(r.kind)) return; const t = part(r); if (t.farm) t.farm.dispose(); t.farm = null; t.region = null; }
  const ours = (t) => !(t.region && t.region.town) || t.region.town === myTown();
  /* 别的镇的野外要今天的门票（toll.js）：采不了就是一句为什么 */
  const foreign = (t) => toll.why(t.region);

  /* ---------------- 场景里会变的东西：工程建筑、摊位、家具、被采走的节点 ---------------- */
  function refreshSoon() { clearTimeout(refreshT); refreshT = setTimeout(refreshScene, 250); }
  async function refreshScene() { if (cur === house) return buildFurniture(); await Promise.all(out.near().map(fill)); }
  /* 换掉一个地方运行时的物件；和现在的一样就不动（重摆一次要重算挡路的） */
  function setExtra(r, list) { const sig = JSON.stringify(list); if (r.extraSig === sig) return; r.extraSig = sig; r.setExtra(list); if (r === cur) unstick(); }
  async function fill(r) {
    const live = () => out.get(r.key) === r;
    if (r.kind === 'town') {
      const t = burg(r.town), project = await (t.mine ? ask(() => B().town.project(), null) : village.fetch(r.town));
      if (!live()) return; t.project = project;
      const done = new Set((project && project.done) || []), sites = r.map.projectSites, extra = village.extras(sites, project), redo = village.redo(project);   /* redo：正在翻修、翻修好了的，原来那座不画 */
      if (redo.has('clock_tower')) { /* 大钟楼 */ } else if (done.has('clock_tower')) extra.push({ frame: 'clock_tower', x: sites.clock_tower.x, y: sites.clock_tower.y });
      else if (project && project.key === 'clock_tower' && art.has('clock_tower_site')) extra.push({ frame: 'clock_tower_site', x: sites.clock_tower.x, y: sites.clock_tower.y });
      if (done.has('fountain') && !redo.has('fountain')) extra.push({ frame: art.has('fountain_0') ? 'fountain_0' : 'fountain', anim: 'fountain', x: sites.fountain.x, y: sites.fountain.y, kind: 'well' });
      if (done.has('boat') && !redo.has('boat')) extra.push({ frame: 'boat', x: sites.boat.x, y: sites.boat.y, flat: true });
      r.done = done; hideOld(r);
      setExtra(r, extra.concat(toll.extras(r)));
    } else if (r.kind === 'plaza') {
      const rows = await ask(() => B().stalls.list(), []);
      if (!live()) return;
      stalls = Array.isArray(rows) ? rows.filter(Boolean) : [];
      setExtra(r, r.map.stalls.map((st) => ({ frame: stalls.some((x) => x.slot === st.slot && x.uid) ? 'stall_' + 'abc'[st.slot % 3] : 'stall_empty', x: st.x, y: st.y, foot: [30, 10] })));
      /* 摊主的名字写在摊位上头的小牌子上（见 drawLabels），摊位后面不站人 */
    } else if (WILD_LEVEL[r.kind] > 1 && toll.on(r.town)) {
      const lv = WILD_LEVEL[r.kind], list = await ask(() => B().wild.taken(lv, r.town), []);
      r.taken = new Set(list); if (r.town === myTown()) taken[lv] = r.taken;
      if (live()) syncNodes(r, true);
    }
  }
  /* 家具：自己家读自己的状态，别人家读拿到的快照 */
  function homeItems() { if (!view.home) return []; const s = game.state; return (view.home.mine ? s && s.home && s.home.items : view.home.items) || []; }
  function furnMeta(id) { const F = game.content.FURNITURE || {}; return F[id] || { w: 1, h: 1 }; }
  function buildFurniture() {
    const home = house; if (!home) return;
    const { list, extra } = rooms.build(); furn = list;
    home.setExtra(extra);
    if (cur === home) unstick();
  }

  /* 新摆的家具、新盖的工程、新租的摊位可能正好压在人脚下：把人挪到最近的空地方，免得卡死在里面 */
  function unstick() {
    const free = (x, y) => !cur.blocked(x - HALF, y - FEET, x + HALF, y);
    if (free(player.x, player.y)) return;
    for (let r = 2; r <= 96; r += 2) for (let k = 0; k < 24; k++) {
      const a = (k / 24) * Math.PI * 2, x = player.x + Math.cos(a) * r, y = player.y + Math.sin(a) * r;
      if (!free(x, y)) continue;
      /* 别挪到出口上（一挪就换了场景） */
      if (cur === house && cur.map.exits.some((e) => x >= e.x0 && x <= e.x1 && y >= e.y0 && y <= e.y1)) continue;
      /* 也别挪进家具围死的角落：那里得走得到别处 */
      if (!roomy(x, y)) continue;
      player.x = x; player.y = y; path = null; pending = null; return;
    }
    /* 屋里到处都围死了：站回门口 */
    if (cur.map.indoor && cur.map.spawn) { player.x = cur.map.spawn.x; player.y = cur.map.spawn.y; path = null; pending = null; }
  }
  /* 从这儿出发能走到出口（屋里）或者走出去一段路（外面） */
  function roomy(x, y) {
    if (!cur.map.indoor) return true;
    const e = cur.map.exits[0]; if (!e) return true;
    const S = 4, key = (i, j) => i + ',' + j, seen = new Set([key(0, 0)]), q = [[0, 0]];
    while (q.length) {
      const [i, j] = q.pop(), px = x + i * S, py = y + j * S;
      if (px >= e.x0 && px <= e.x1 && py >= e.y0 - S && py <= e.y1) return true;
      for (const [di, dj] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const k = key(i + di, j + dj); if (seen.has(k)) continue; seen.add(k);
        const nx = x + (i + di) * S, ny = y + (j + dj) * S;
        if (!cur.blocked(nx - HALF, ny - FEET, nx + HALF, ny)) q.push([i + di, j + dj]);
      }
    }
    return false;
  }

  /* ---------------- 地块和作物 ---------------- */
  function myPlot() { const s = game.state; return s && atHomeTown() && atlas.exists(myHome(), out.count) ? plotOf(out.load(myHome()).map, s.slot) : null; }
  /* 一户人家在的那张图（数据，不一定搭出来了）；街还没修是 null */
  function homeMap(town, slot) { const k = homeKey(town, slot); return atlas.exists(k, out.count) ? out.mapOf(k) : null; }
  function buildFarm() {
    farmDirty = false; ripe = [];
    for (const t of nearTowns) if (t.region && t.farm) sow(t);
  }
  function sow(t) {
    const now = game.now(), s = game.state, farm = t.farm; farm.begin();
    for (const plot of t.region.map.plots) {
      const mine = s && t.mine && plot.slot === s.slot;
      const m = t.bySlot.get(plot.slot);
      const src = mine ? s : m && m.plot ? { plot: m.plot } : null;
      if (!src) continue;
      for (let y = 0; y < PLOT_H; y++) for (let x = 0; x < PLOT_W; x++) {
        let v; try { v = rules.cellView(src, x, y, now); } catch (e) { v = null; }
        if (!v || !v.tilled) continue;
        const wx = (plot.farm.x + x) * TILE, wy = (plot.farm.y + y) * TILE;
        farm.add(art.frame(v.wet ? 'soil_wet' : 'soil_dry'), wx, wy, Z.decal + 0.5, { noAnchor: true });
        if (v.crop) { farm.add(art.frame('crop_' + v.crop.id + '_' + v.crop.stage), wx + 8, wy + 14, zOf(wy + 14)); if (mine && v.crop.ripe) ripe.push([wx + 8, wy + 2]); }
      }
    }
    farm.end();
  }
  /* 野外的节点：采过的（或者今天被别人采走的）换成空的那一帧 */
  function syncNodes(r, force) {
    const lv = WILD_LEVEL[r.kind]; if (!lv) return;
    const s = toll.view(r), now = game.now(), mine = toll.on(r.town); let sig = '';
    for (const n of r.map.nodes) {
      let ready = true; if (lv === 1 || mine) try { ready = rules.nodeView(s, n.id, now).ready; } catch (e) { /* 规则不认识这个节点 */ }
      n.gone = lv > 1 && mine && !!r.taken && r.taken.has(n.id); n.ready = ready && !n.gone; sig += n.ready ? '1' : '0';
    }
    if (sig === r.nodeSig) return; r.nodeSig = sig;
    const ready = new Map(r.map.nodes.map((n) => [n.id, n.ready]));
    r.buildProps((p) => (p.node && !ready.get(p.node) ? NODE_EMPTY[p.kind] : null));
  }

  /* ---------------- 找目标 ---------------- */
  /* 东西记的是自己那个地方的坐标，算的时候才加上那个地方在哪儿：走着走着跨了边界，点好的目标也不会跑掉 */
  const mark = (t, region, x, y) => Object.defineProperties(t, { region: { value: region }, wx: { get: () => region.dx + x }, wy: { get: () => region.dy + y } });
  function cellAt(wx, wy) {
    if (cur === house) return null;
    const r = out.at(Math.floor(wx / TILE) + cur.p.x, Math.floor(wy / TILE) + cur.p.y); if (!r || !isHomes(r.kind)) return null;
    const tx = Math.floor((wx - r.dx) / TILE), ty = Math.floor((wy - r.dy) / TILE), b = burg(r.town), s = game.state;
    for (const p of r.map.plots) {
      const x = tx - p.farm.x, y = ty - p.farm.y; if (x < 0 || y < 0 || x >= PLOT_W || y >= PLOT_H) continue;
      if (b.mine && s && p.slot === s.slot) return mark({ type: 'cell', x, y }, r, tx * TILE + 8, ty * TILE + 8);
      /* 拿着水壶站在同镇邻居地里：干着的、锄过的格子可以帮忙浇 */
      if (game.tool !== 'can') return null;
      const m = b.bySlot.get(p.slot); if (!m || m.uid === myUid() || !m.plot) return null;
      let v; try { v = rules.cellView({ plot: m.plot }, x, y, game.now()); } catch (e) { return null; }
      return v && v.tilled && !v.wet ? mark({ type: 'helpcell', uid: m.uid, name: m.name, x, y, town: r.town, done: (m.helped || []).includes(x + ',' + y) }, r, tx * TILE + 8, ty * TILE + 8) : null;
    }
    return null;
  }
  /* 拿着家具对着的地板（墙）。放不下的时候让给那儿的东西：手里拿着一件，也还能去收另一件 */
  function floorAt(wx, wy, dir, badToo) {
    if (cur !== house) return null;
    const q = rooms.spotAt(wx, wy, dir); return q && (!q.bad || badToo || q.i >= 0) ? { type: 'floor', ...q } : null;
  }
  function thingAt(wx, wy, slack) {
    let best = null, bd = 1e9;
    for (const r of around()) {
      const x = wx - r.dx, y = wy - r.dy; if (x < -40 || y < -40 || x > r.pxW + 40 || y > r.pxH + 40) continue;
      for (const list of [r.map.spots, village.spots(r)]) for (const sp of list) { if ((sp.kind === 'nest' || sp.kind === 'bowl') && !petSpot(r, sp)) continue; const d = Math.hypot(sp.x - x, sp.y - y); if (d < sp.r + slack && d < bd) { bd = d; best = mark({ type: 'spot', spot: sp }, r, sp.x, sp.y); } }
      for (const n of r.map.nodes) { const d = Math.hypot(n.x - x, n.y - 6 - y); if (d < 13 + slack && d < bd) { bd = d; best = mark({ type: 'node', node: n }, r, n.x, n.y - 2); } }
    }
    /* 别的真人玩家：能打招呼 */
    for (const [uid, p] of peers) { const a = p.actor; if (!a) continue; const d = Math.hypot(a.x - wx, a.y - 10 - wy); if (d < 11 + slack && d < bd) { bd = d; best = peerTarget(uid, p); } }
    const bk = bike.near(wx, wy, slack); if (bk && bk.d < bd) { bd = bk.d; best = bk.t; }
    if (cur === house) for (const f of furn) { const d = Math.hypot(f.x - wx, f.y - wy); if (d < 12 + slack + (f.meta.w > 1 ? 6 : 0) && d < bd) { bd = d; best = { type: 'furn', i: f.i, item: f.item, wx: f.x, wy: f.y }; } }
    if (cur === house) { const q = pets.at(wx, wy, slack); if (q && q.d < bd) { bd = q.d; best = q.t; } }
    return best;
  }
  function waterAt(wx, wy) {
    const tx = Math.floor(wx / TILE), ty = Math.floor(wy / TILE);
    if (cur.map.indoor || !cur.isWater(tx, ty)) return null;
    const r = out.at(tx + cur.p.x, ty + cur.p.y) || cur;
    return mark({ type: 'water', spot: r.map.fishZone ? r.map.fishZone(ty - r.dy / TILE) : 'river' }, r, tx * TILE + 8 - r.dx, ty * TILE + 8 - r.dy);
  }
  /* 别的玩家当目标：人会走动，位置跟着人走 */
  const peerTarget = (uid, p) => ({ type: 'peer', uid, peer: p, get wx() { return p.actor.x; }, get wy() { return p.actor.y - 6; } });
  /* 怪当目标：位置跟着怪走 */
  const mobTarget = (m) => (m ? { type: 'mob', mob: m, get wx() { return m.x; }, get wy() { return m.y - 5; } } : null);
  /* 键盘：看面前那一格 / 面前的东西（野外面前有怪就先对着怪） */
  function probeTarget() {
    const mob = mobTarget(combat.mobAhead()); if (mob) return mob;
    const fun = party.ahead(); if (fun) return fun;
    const v = DIRV[player.dir], cx = player.x, cy = player.y - 3;
    const fx = cx + v[0] * 13, fy = cy + v[1] * 13;
    const near = cellAt(fx, fy) || floorAt(fx, fy, player.dir) || thingAt(fx, fy, 4) || thingAt(cx, cy, -2) || floorAt(fx, fy, player.dir, true);
    if (near || game.tool !== 'rod') return near;
    /* 拿着鱼竿：面前两格以内有水就算对着水 */
    for (const d of [10, 18, 26, 34]) { const w = waterAt(cx + v[0] * d, cy + v[1] * d); if (w) return w; }
    return null;
  }
  /* 鼠标 / 手指：点的是什么 */
  function pointTarget(wx, wy) {
    /* 怪会动、个子小：手指点的范围放宽一点（屏幕上大约 14 个 CSS 像素） */
    const mob = mobTarget(combat.mobAt(wx, wy, Math.max(5, 14 / gfx.view.css))); if (mob) return mob;
    const fun = party.at(wx, wy); if (fun) return fun;
    let tree = null; if (cur !== house) for (const r of out.near()) { const q = xm.treeAt(r, wx - r.dx, wy - r.dy); if (q) { tree = mark({ type: 'spot', spot: q }, r, q.x, q.y); break; } }
    return cellAt(wx, wy) || floorAt(wx, wy) || thingAt(wx, wy, 6) || thingAt(wx, wy + 14, 4) || floorAt(wx, wy, '', true) || tree || (game.tool === 'rod' ? waterAt(wx, wy) : null);
  }
  const inReach = (t) => Math.hypot(t.wx - player.x, t.wy - (player.y - 3)) <= (t.type === 'water' ? REACH + 16 : t.type === 'floor' ? REACH + 8 : t.type === 'mob' ? REACH - 4 : t.type === 'party' ? t.reach || REACH : REACH);

  /* ---------------- 做事 ---------------- */
  function dirTo(t) { const dx = t.wx - player.x, dy = t.wy - (player.y - 3); return Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? 'right' : 'left') : dy > 0 ? 'down' : 'up'; }
  function face(t) { player.dir = dirTo(t); }
  /* 好锄头一下锄一排：横着站，那一排就竖着 */
  const upright = (t) => !!DIRV[dirTo(t)][0];
  async function use(t) {
    if (!t || (player.lock > 0 && !t.done) || game.paused) return;
    if (t.type === 'bike') return bike.mount();
    if (bike.on() && t.type !== 'peer') bike.off();      /* 骑着车干不了活：先下来，接着就干（打招呼不用下车） */
    face(t);
    const ui = game.ui, s = game.state;
    if (t.type === 'cell') {
      let v; try { v = rules.cellView(s, t.x, t.y, game.now()); } catch (e) { v = { tilled: false, crop: null }; }
      const tool = game.tool; let action = null;
      if (v.crop && v.crop.ripe) action = { type: 'harvest', x: t.x, y: t.y };            /* 熟了的，拿着什么都先收 */
      else if (tool === 'hoe') { if (!v.tilled) action = { type: 'till', x: t.x, y: t.y, v: upright(t) }; else return ui.toast(v.crop ? '这格种着' + itemName(v.crop.id) + '，还没熟' : '这格已经锄过了，可以播种', 'info'); }
      else if (tool === 'can') { if (v.tilled && !v.wet) action = { type: 'water', x: t.x, y: t.y }; else if (v.tilled) return ui.toast('还湿着呢', 'info'); else return ui.toast('先用锄头锄一下', 'info'); }
      else if (tool.startsWith('seed_')) { if (!v.tilled) return ui.toast('先用锄头锄一下', 'info'); if (v.crop) return ui.toast('这格已经种了东西', 'info'); action = { type: 'plant', x: t.x, y: t.y, seed: tool }; }
      else { if (!v.tilled) return ui.toast('拿上锄头才能锄地', 'info'); if (!v.crop) return ui.toast('拿上种子才能播种', 'info'); return ui.toast('还没熟', 'info'); }
      player.play('use', 300);
      const res = await game.act(action);
      if (res.ok) { farmDirty = true; if (action.type !== 'till') spark(action.type, t.wx, t.wy); else for (const e of res.events || []) if (e.type === 'till') spark('till', t.wx + (e.x - t.x) * TILE, t.wy + (e.y - t.y) * TILE); }
      return;
    }
    if (t.type === 'helpcell') {
      if (t.done) return ui.toast('这格你帮过了，等' + t.name + '回来', 'info');
      player.play('use', 300);
      const res = await ask(() => B().help.water(t.uid, t.x, t.y), { ok: false, error: { msg: '现在帮不了' } });
      if (res.ok) { spark('water', t.wx, t.wy); game.sfx.play('water'); player.say('emote_heart', 1.2); await refreshTown(t.town); }
      else if (res.error) ui.toast(res.error.msg, 'bad');
      return;
    }
    if (t.type === 'peer') return wave(t);
    if (t.type === 'mob') return combat.attack(t.mob);
    if (t.type === 'party') return party.use(t);
    if (t.type === 'node') {
      if (foreign(t)) return ui.toast(foreign(t), 'info');
      if (t.node.gone) return ui.toast('今天被人抢先采走了，明天再来', 'info');
      return chop.work(t);
    }
    if (t.type === 'reap') {               /* 砍够了（chop.js 叫的）：真的采下来。done = 动作、声音那边已经演过了 */
      const done = t.done; t = t.of; if (!done) player.play('use', 340);
      const res = await game.act({ type: 'gather', node: t.node.id, ...toll.where(t.region) });
      if (res.ok) { if (!done && t.node.prop && t.node.prop.ore) { game.sfx.play('mine'); if (art.anim('hit')) effects.push({ anim: 'hit', x: t.wx, y: t.wy - 5, t: 0 }); } spark('harvest', t.wx, t.wy - 6); for (const r of out.near()) syncNodes(r, true); }
      else if (res.error && res.error.code === 'taken') refreshScene();
      return;
    }
    if (t.type === 'water') {
      if (game.tool !== 'rod') return ui.toast('拿上鱼竿才能钓鱼', 'info');
      /* 鱼漂落在面前两格远的水里（那里不是水就落在对着的那格） */
      const v = DIRV[player.dir]; let bx = t.wx + v[0] * 14, by = t.wy + v[1] * 14;
      if (!cur.isWater(Math.floor(bx / TILE), Math.floor(by / TILE))) { bx = t.wx; by = t.wy; }
      fishAt = { x: bx, y: by + 3 }; player.anim = 'hold'; player.t = 0;
      try { await ui.fishing(t.spot); } finally { player.anim = 'idle'; fishAt = null; }
      return;
    }
    if (t.type === 'floor') {
      player.play('use', 260);
      const res = await game.act(t.i >= 0 ? { type: 'home_move', i: t.i, x: t.x, y: t.y } : { type: 'home_place', id: t.id, x: t.x, y: t.y });
      if (res.ok) { if (t.i >= 0) rooms.drop(); game.sfx.play('plant'); buildFurniture(); }
      return;
    }
    if (t.type === 'pet') return pets.pat(t.pet);
    if (t.type === 'furn') {
      const mine = view.home && view.home.mine;
      if (t.item.id === 'f_wardrobe') return mine ? ui.open('look') : ui.toast(view.home.name + '的衣柜，不能乱翻', 'info');
      if (t.item.id === 'f_bed') return mine ? shiftFurn(t) : ui.toast(view.home.name + '的床', 'info');
      if (!mine) return ui.toast(itemName(t.item.id), 'info');
      const res = await game.act({ type: 'home_take', i: t.i });
      if (res.ok) { game.sfx.play('gather'); game.setTool(t.item.id); buildFurniture(); }      /* 收起来就拿在手上：接着点哪儿，就摆到哪儿 */
      return;
    }
    if (t.type === 'spot') {
      const k = t.spot.kind, home = ours(t), mine = home && s && t.spot.slot === s.slot, b = burgOf(t.region), owner = b.bySlot.get(t.spot.slot), project = b.project;
      if (k === 'station' || k === 'seedshop' || k === 'market' || k === 'notice' || k === 'tram' || k === 'project' || k === 'lux') return ui.open(k);
      if (k === 'hall') return ui.open('townhall');
      if (k === 'toll') return ui.open('toll', { town: t.spot.town });
      if (k === 'xmas_tree') return ui.open('xmas');
      if (k === 'nest') return pets.use(t.spot, mine || homeMine(), owner);
      if (k === 'bowl') return pets.feed();
      if (k === 'bell') return party.ring();
      if (k === 'village') return village.use(t.spot, home);
      if (k === 'workbench') return ui.open('craft', { by: 'wood' });
      if (k === 'loom') return ui.open('craft', { by: 'tailor' });
      if (k === 'stall') return ui.open('stall', { slot: t.spot.slot });
      if (k === 'guestbook') return ui.open('guestbook', { uid: (view.home && view.home.uid) || myUid() });
      if (k === 'well') return ui.toast(project && (project.done || []).includes('fountain') ? '喷泉哗哗地响' : '井水清清的', 'info');
      /* 没人住的：在自己城里而且能发邀请，就打开“请朋友来住”；不然只说一句还空着 */
      const vacant = (msg) => (home && canInvite() ? ui.open('invite') : ui.toast(msg, 'info'));
      if (k === 'stove') return mine ? ui.open('cook') : ui.toast(owner ? owner.name + '家的灶台' : '空房子的灶台，还没人用', 'info');
      if (k === 'door' && guest()) return ui.toast(mine ? '门锁着，先把四步做完' : '先领到房子再来', 'info');
      if (k === 'door') { if (mine) return travel({ to: 'home' }); if (owner) return travel({ to: 'home', uid: owner.uid }); return vacant('这间还空着，等新邻居'); }
      if (k === 'sign' && !mine && owner && gateShut(owner) && ui.post) return ui.post.write(owner, b.town);      /* 门关着进不去，信箱在里头：从门缝里塞 */
      if (k === 'sign') return mine ? ui.toast('这是你的地', 'info') : owner ? ui.toast(owner.name + '的地', 'info') : vacant('这块地还空着');
      if (k === 'mailbox') return mine ? (ui.mail ? ui.mail() : ui.letter ? ui.letter() : ui.open('letter')) : owner ? (ui.post ? ui.post.write(owner, b.town) : ui.toast('这是' + owner.name + '家的信箱', 'info')) : vacant('这个信箱还空着');
    }
  }
  /* 向别的玩家打招呼：自己头顶冒个小图标；表情跟着位置一起报出去，对方那边也看得见 */
  function wave(t) {
    const p = peers.get(t.uid);
    if (!p || p !== t.peer) return game.ui.toast('人已经走开了', 'info');
    if (time - waveT < WAVE_GAP) return;
    waveT = time;
    player.say(WAVE_EMOTE, 1.6);
    presenceT = 1;                       /* 下一帧就报，别让对方等 */
    game.sfx.play('open');
    game.ui.toast('你向 ' + peerName(p) + ' 打了招呼', 'info');
  }
  function spark(kind, wx, wy) {
    const name = kind === 'water' ? 'drop' : kind === 'till' || kind === 'plant' ? 'dust' : 'sparkle';
    if (art.anim(name)) effects.push({ anim: name, x: wx, y: wy, t: 0 });
  }
  const lvup = createLevelUp({ game });
  /* 收到东西时在头顶飘字 */
  game.on('events', (list) => {
    if (!game.ui || !game.ui.floatText || !Array.isArray(list)) return;
    let k = 0;
    const SOUND = { till: 'till', plant: 'plant', water: 'water', gather: 'gather', craft_up: 'crown', eat: 'eat', cook: 'cook', craft: 'cook', buy: 'buy', sell: 'coin', market_sold: 'coin' };
    let played = false, xp = 0;
    if (list.some((e) => e.type === 'levelup')) { game.sfx.play('lvup'); played = true; }   /* 升级的声音最要紧，别被别的盖掉 */
    const secret = list.some((e) => e.type === 'xmas_gift');   /* 拆礼物：开出什么留给拆的画面说，别提前飘出来 */
    for (const e of list) {
      if (!played && SOUND[e.type]) { game.sfx.play(SOUND[e.type]); played = true; }
      if (!played && e.type === 'crop') { game.sfx.play('harvest'); played = true; }
      let text = null, kind = 'good';
      if (e.type === 'item' && e.n > 0 && !secret) text = '+' + e.n + ' ' + itemName(e.id);
      else if (e.type === 'coins' && e.n) { text = (e.n > 0 ? '+' : '') + e.n + ' 铜板'; kind = e.n > 0 ? 'good' : 'info'; }
      else if (e.type === 'xp' && e.n > 0) xp += e.n;
      else if (e.type === 'helped') text = (e.by || '邻居') + '帮你浇了水';
      if (!text) continue;
      const delay = 140 * k++;
      setTimeout(() => game.ui.floatText(text, player.x / TILE, (player.y - 30) / TILE, kind), delay);
    }
    /* 经验合成一条，最后飘：一颗小星 + 数字（升级那一下有大金星，不再飘） */
    if (xp && !list.some((e) => e.type === 'levelup')) setTimeout(() => game.ui.floatText('+' + xp, player.x / TILE, (player.y - 30) / TILE, 'xp'), 140 * k);
    farmDirty = true;
    if (cur === house) buildFurniture();
    if (list.some((e) => e.type === 'yard')) for (const p of burg(myTown()).parts.values()) if (p.region) setYards(p);      /* 换了栅栏、关了院门：当场就变 */
  });
  game.on('state', (s) => {
    farmDirty = true; if (!s) return;
    const look = lookOf(s); shoe = look.shoe;
    if (factory.lookKey(look) !== factory.lookKey(player.look)) player.setLook(look);
    player.name = s.name;
  });

  /* ---------------- 走路 ---------------- */
  function setPath(wx, wy, then) {
    const p = cur.findPath(player.x, player.y, wx, wy);
    path = p && p.length ? p : null; pending = path ? then : null;
    /* 点的是装备不够、还进不去的地方：先走到牌坊底下，到了那儿会说要什么 */
    if (!path && cur !== house) for (const d of cur.doors) if (d.need && !out.gear(d.need) && (d.side === 'e' ? wx > cur.pxW : d.side === 'n' ? wy < 0 : d.side === 's' ? wy > cur.pxH : wx < 0)) {
      const q = atlas.doorPoint(cur.key, d, 10), l = cur.findPath(player.x, player.y, q.x, q.y); if (l && l.length) { path = l; pending = null; break; }
    }
    return !!path;
  }
  /* 出口只有屋里有；外头的边界走着就过去了 */
  const exitAt = (x, y) => (cur !== house ? null : cur.map.exits.find((e) => x >= e.x0 && x <= e.x1 && y >= e.y0 && y <= e.y1) || null);
  /* 跑得快、画面又卡的时候一帧能迈出去好几个像素：拆成小步试，不会穿过细栏杆，也不会离墙老远就停住、把门口一步跨过去 */
  function tryMove(dx, dy) {
    const n = Math.max(1, Math.ceil(Math.max(Math.abs(dx), Math.abs(dy)) / 2.5));
    let moved = false;
    for (let i = 0; i < n; i++) {
      if (!nudge(dx / n, dy / n)) break;
      moved = true;
      if (n > 1 && exitAt(player.x, player.y)) break;
    }
    return moved;
  }
  function nudge(dx, dy) {
    /* 横竖分开试，贴着墙也能滑着走 */
    let moved = false;
    if (dx) { const nx = player.x + dx; if (!cur.blocked(nx - HALF, player.y - FEET, nx + HALF, player.y)) { player.x = nx; moved = true; } }
    if (dy) { const ny = player.y + dy; if (!cur.blocked(player.x - HALF, ny - FEET, player.x + HALF, ny)) { player.y = ny; moved = true; } }
    return moved;
  }
  /* 出门：回到这间房子在镇上的门口 */
  function leaveHouse() {
    const slot = (view.home && view.home.slot) || 0, plot = plotOf(homeMap(view.town, slot), slot);
    game.sfx.play('door');
    return plot ? switchScene(homeKey(view.town, slot), { x: plot.door.x, y: plot.door.y + 6 }, 'down') : switchScene('town:' + view.town, null, 'down');
  }
  /* 站到了还进不去的牌坊底下：说一声要什么（走开了再回来才说第二遍） */
  function gateCheck() {
    if (cur === house) return; let at = null;
    for (const d of cur.doors) if (d.need && !out.gear(d.need)) { const q = atlas.doorPoint(cur.key, d), far = d.side === 'e' || d.side === 'w' ? Math.abs(player.x - q.x) : Math.abs(player.y - q.y), off = d.side === 'e' || d.side === 'w' ? Math.abs(player.y - q.y) : Math.abs(player.x - q.x); if (off < (d.hi - d.lo) * 8 + 8 && far < (gateAt === d.to ? 44 : 14)) at = d; }
    if (at && gateAt !== at.to) game.ui.toast(at.need.startsWith('pass:') ? '去别的镇的野外要门票，在旁边的亭子买' : '要有' + itemName(at.need) + '才进得去，找锻造师做一个', 'info');
    gateAt = at ? at.to : null;
  }
  /* ---- 跑 ---- */
  /* 腿不用迈得和速度一样快（两倍速就成了小马达），跟着快一点就行 */
  const rateOf = (times) => 1 + (times - 1) * 0.65;
  /* 该落下一步了没有 */
  function stride(a, dt) { a.stepT += dt * a.rate; if (a.stepT < STEP) return false; a.stepT = 0; a.stepN++; return true; }
  function setDash(on) { if (on === dash) return; dash = on; game.emit('dash', { on, shoe }); }
  /* 脚后跟扬起来的：雪地里是雪沫，别处是尘土；鞋越好花样越多：铜火星、铁火星、金光，金翅靴隔几步掉一根小羽毛 */
  const KICK = [null, null, 'run_copper', 'run_iron', 'run_gold'];
  function kick(a, tier) {
    if (effects.length > 120) return;
    const v = DIRV[a.dir], n = a.stepN, side = (n & 1 ? 1 : -1) * 2, x = Math.round(a.x - v[0] * 6 + (v[0] ? 0 : side)), y = Math.round(a.y - v[1] * 3 + (v[0] ? side / 2 : 0));
    const put = (anim, px, py) => { if (art.anim(anim)) effects.push({ anim, x: px, y: py, t: 0, z: zOf(a.y) - 0.0003 }); };
    if (!cur.map.indoor && (tier || n & 1)) put(window.TOWN_XMAS ? 'run_snow' : 'run_dust', x, y);
    if (KICK[tier] && (tier === 4 || n % 2 === 0)) put(KICK[tier], x - v[0] * 3 + (v[0] ? 0 : -side), y - (tier === 4 ? 1 + (n * 5) % 7 : 0));
    if (tier === 4 && n % 5 === 0) put('run_feather', x - v[0] * 4, y - 9);
  }
  /* 按住左键连着种、连着浇 */
  const hold = createHold({ game, input, player, rules, cellAt, inReach, pointTarget, toWorld: (x, y) => gfx.toWorld(x, y), face, done: (kind, t) => { farmDirty = true; spark(kind, t.wx, t.wy); } });
  /* 左键：野外砍树、敲石头、挥剑 */
  const chop = createChop({ game, art, input, player, effects, combat, foreign, inReach, pointTarget, probeTarget, face, wild: () => cur !== house && !!WILD_LEVEL[cur.kind], moving: () => !!path || !!(input.axis().x || input.axis().y),
    toWorld: (x, y) => gfx.toWorld(x, y), go: goUse, halt: () => { path = null; pending = null; }, reap: (t, done) => use({ type: 'reap', of: t, done, wx: t.wx, wy: t.wy }) });
  function goUse(t) { if (!setPath(t.wx, t.wy + (t.type === 'spot' ? 10 : 6), t)) game.ui.toast('走不过去', 'info'); }
  const wantPace = () => (cur === house ? 1 : paceAt(cur.p, atlas.streetCount()));
  function updatePlayer(dt) {
    pace = easePace(pace, wantPace(), dt);
    chop.tick(dt, !game.paused && !switching && !bike.on() && player.anim !== 'hold');
    hold.tick(dt, !game.paused && !switching && !bike.on() && player.anim !== 'hold' && !combat.swinging(), !!path || !!(input.axis().x || input.axis().y));
    const frozen = game.paused || switching || bike.busy() || player.lock > 0 || player.anim === 'hold';
    let ax = 0, ay = 0, most = Infinity;                /* most：点着走的时候，这一帧最多走到路点为止 */
    if (!frozen) {
      const a = input.axis(); ax = a.x; ay = a.y;
      if (ax || ay) { path = null; pending = null; }
      else if (path && path.length) {
        while (path && !(ax || ay)) {
          const p = path[0], dx = p.x - player.x, dy = p.y - player.y, d = Math.hypot(dx, dy);
          if (pending && inReach(pending) && path.length <= 2) path = null;
          else if (d < 1.5) { path.shift(); if (!path.length) path = null; }
          else { ax = dx / d; ay = dy / d; most = d; }
        }
        if (!path && pending) { const t = pending; pending = null; if (inReach(t)) use(t); }
      }
    }
    if (ax || ay) {
      const len = Math.hypot(ax, ay), rides = bike.on(), fast = !rides && input.shift(), times = (rides ? bike.pace(dt) : fast ? RUN[shoe] : 1) * pace, step = Math.min(most, MOVE.walk * times * dt);
      const moved = tryMove((ax / len) * step, (ay / len) * step);
      player.dir = Math.abs(ax) > Math.abs(ay) + 0.01 ? (ax > 0 ? 'right' : 'left') : Math.abs(ay) > 0.01 ? (ay > 0 ? 'down' : 'up') : player.dir;
      player.moving = moved;
      setDash(moved && fast); player.rate = rateOf(times);
      if (moved && !rides && stride(player, dt)) { game.sfx.play('step'); if (fast) kick(player, shoe); }
      if (!moved && path) { path = null; pending = null; }
    } else { player.moving = false; setDash(false); }
    player.update(dt);

    if (frozen) {
      /* 挥剑那一下动不了，这时候再按就记下来，收刀马上接下一刀 */
      if (combat.active() && !chop.on && player.lock > 0 && (input.pressed('KeyE') || input.pressed('Space') || input.pressed('Enter'))) combat.queue();
      return;
    }
    if (exitAt(player.x, player.y)) { leaveHouse(); return; }
    gateCheck();
    /* 目标：鼠标悬着的优先，其次是面前的 */
    target = null;
    const ptr = input.pointer;
    if (ptr.inside && !ptr.touch) { const w = gfx.toWorld(ptr.x, ptr.y); const t = pointTarget(w.x, w.y); if (t && inReach(t)) target = t; }
    if (!target) { const t = probeTarget(); if (t) target = t; }
    const cellKey = (t) => (t.type === 'cell' || t.type === 'helpcell' ? t.type + t.x + ',' + t.y : null);
    if (input.pressed('KeyE') || input.pressed('Space') || input.pressed('Enter')) {
      if (bike.on() && !(bike.through(target) && (hint() || {}).can)) { bike.off(); lastUsed = target && cellKey(target); }   /* 骑着：下车 */
      /* 野外：对着怪、面前什么都没有、或者面前的东西还没长出来，就挥一下（谁都能拿木棍挥） */
      else if (combat.active() && !bike.on() && (!target || target.type === 'mob' || (target.type === 'node' && target.node.ready === false))) combat.swing();
      else if (target) { use(target); lastUsed = cellKey(target); }
    }
    else if (bike.on()) { if (input.pressed('KeyR')) bike.ring(); }
    else if (homeMine() && input.pressed('KeyR')) { if (rooms.drop()) { game.sfx.play('plant'); buildFurniture(); } else if (target && target.type === 'furn') shiftFurn(target); }
    /* 按住交互键对着怪：一刀接一刀 */
    else if ((input.held('KeyE') || input.held('Space')) && target && target.type === 'mob') combat.swing();
    /* 按住交互键一路走过去：换到新的一格、而且那格有活可干，就自动干（一排锄地、浇水不用连按） */
    else if ((input.held('KeyE') || input.held('Space')) && target && cellKey(target) && player.lock <= 0) {
      const key = cellKey(target);
      if (key !== lastUsed) { const hh = hint(); if (hh && hh.can) { use(target); lastUsed = key; } }
    }
    for (const tap of input.takeTaps()) {
      const w = gfx.toWorld(tap.x, tap.y), t = pointTarget(w.x, w.y);
      if (!tap.touch && !bike.on() && chop.click(w, t)) continue;   /* 骑着车点树：走下面，先下车再砍 */
      if (t && inReach(t)) { path = null; pending = null; use(t); }
      else if (t) goUse(t);
      else setPath(w.x, w.y + 2, null);
    }
  }

  /* ---------------- 画 ---------------- */
  function camera() { const k = combat.shake(), l = party.lean() || { y: 0 }; gfx.lookAt(player.x + k.x, player.y - 12 + k.y + l.y, cur === house ? { w: cur.pxW, h: cur.pxH } : undefined); }
  /* 戴着特别高的帽子：头顶的表情、名字往上让 */
  const tall = (f) => (f ? Math.max(0, f.h - 32) : 0);
  function drawActor(a, tier, swing, uid) {
    const named = uid !== myUid();
    if (bike.rider(dyn, soft, a)) { mayor.wear(dyn, uid, a, null, a.dir, bike.lift(a), tall(a.frame()), named); return; }
    const h = held.pose(a, tier, swing), f = h ? h.frame : a.frame();
    const sh = art.has('shadow') ? art.frame('shadow') : null;
    if (sh) soft.add(sh, a.x, a.y, Z.shadow, { alpha: 1 });
    if (f) dyn.add(f, a.x, a.y, zOf(a.y), { flipX: a.dir === 'left' });
    else dyn.add(art.frame('ph'), a.x, a.y, zOf(a.y));
    if (h) held.draw(dyn, a, h);
    mayor.wear(dyn, uid, a, f, a.dir, 0, tall(f), named);
    if (a.emote && art.has(a.emote)) dyn.add(art.frame(a.emote), a.x, a.y - 30 - tall(f) + Math.round(Math.sin(time * 6) * 1), Z.fx);
  }
  function draw() {
    if (cur !== house) out.animateWater(time);
    dyn.begin(); soft.begin();
    /* 水面上会动的小东西，和会动的建筑（喷泉） */
    const v = gfx.view;
    for (const r of around()) for (const p of r.animProps) {
      const x = p.x + r.dx, y = p.y + r.dy; if (x < v.x - 40 || x > v.x + v.w + 40 || y < v.y - 20 || y > v.y + v.h + (p.up ? 110 : 60)) continue;
      const a = art.anim(p.frame); let f;
      if (a) f = art.frame(a.frames[Math.floor(time * (a.fps || 3) + p.x * 0.07) % a.frames.length]); else if (p.look && !art.has(p.frame)) continue; else f = art.frame(p.frame);   /* look：这个镇的画还没取到，先不画 */
      dyn.add(f, x, y, p.up ? zOf(y + (p.over || 0)) : Z.ground);   /* up：立着的（瀑布、风车的帆），和人分前后 */
    }
    /* 画出来的人只有两种：别的真人玩家，和自己 */
    for (const [uid, p] of peers) if (p.actor) drawActor(p.actor, WILD_LEVEL[NAME_OF(p.at)] ? p.tier : null, p.swing, uid);
    if (!combat.hidePlayer()) drawActor(player, chop.tool() || combat.weapon(), chop.swinging() || combat.swinging(), myUid());   /* 挨打以后闪一秒 */
    xm.draw(dyn, cur, furn, around());
    rooms.draw(dyn, soft, time, game.paused ? null : target); pets.draw(dyn, soft); party.draw(dyn, soft); letters.draw(dyn); deed.draw(dyn); mayor.draw(dyn); bike.draw(dyn, soft);
    guide.draw(dyn, soft); air.draw(soft);
    lvup.draw(dyn, soft, player); village.draw(dyn);
    mobLayer.begin(); chop.draw(mobLayer); combat.draw(dyn, mobLayer); mobLayer.end();
    /* 光标：对着的那一格 / 那个东西 */
    /* 按住左键的时候：够得着、等着种（浇）的那几格都框出来，淡一点 */
    if (hold.spots.length && !game.paused && art.has('cursor_tile_0')) for (const t of hold.spots) soft.add(art.frame('cursor_tile_0'), t.wx - 8, t.wy - 8, Z.ground + 0.55, { noAnchor: true, alpha: 0.6 * hold.glow });
    /* 好锄头：这一下会带上的另外两格也淡淡地框出来 */
    if (target && target.type === 'cell' && game.tool === 'hoe' && !game.paused && art.has('cursor_tile_0')) for (const c of rules.tillCells(game.state, target.x, target.y, upright(target))) if (c.x !== target.x || c.y !== target.y) soft.add(art.frame('cursor_tile_0'), target.wx + (c.x - target.x) * TILE - 8, target.wy + (c.y - target.y) * TILE - 8, Z.ground + 0.55, { noAnchor: true, alpha: 0.6 });
    if (target && !game.paused && !(target.type === 'floor' && rooms.ready) && (art.has('cursor_tile_0') || art.has('cursor_tile'))) {
      const a = art.anim('cursor_tile'); const f = a ? art.frame(a.frames[Math.floor(time * (a.fps || 3)) % a.frames.length]) : art.frame('cursor_tile');
      const grid = target.type === 'cell' || target.type === 'helpcell' || target.type === 'water' || target.type === 'floor';
      dyn.add(f, target.wx - 8, (grid ? target.wy : target.wy - 4) - 8, grid && target.type !== 'water' ? Z.ground + 0.6 : Z.fx - 1, { noAnchor: true });
    }
    /* 鱼漂：等的时候一浮一沉，咬钩了就往下一沉 */
    if (fishAt && game.state && game.state.fishing) {
      const bit = game.now() >= game.state.fishing.biteAt, a = art.anim('bobber');
      const f = bit && art.has('bobber_bite') ? art.frame('bobber_bite') : a ? art.frame(a.frames[Math.floor(time * (a.fps || 2)) % a.frames.length]) : null;
      if (f) dyn.add(f, fishAt.x, fishAt.y + (bit ? Math.round(Math.sin(time * 30)) : 0), Z.ground + 0.8);
    }
    for (let i = effects.length - 1; i >= 0; i--) {
      const e = effects[i], a = art.anim(e.anim); const k = a ? Math.floor(e.t * (a.fps || 10)) : 99;
      if (!a || k >= a.frames.length) { effects.splice(i, 1); continue; }
      dyn.add(art.frame(a.frames[k]), e.x, e.y, e.z === undefined ? Z.fx : e.z);
    }
    dyn.end(); soft.end();
    gfx.render();
    drawLabels();
    deco.draw(around(), player, hourNow());
  }

  /* 小名牌：别的玩家头顶的名字、有主的摊位上头摊主的名字。只标离得近的，免得满屏都是字。
     名字是别人起的：只当文字放进去（textContent），不当网页内容。 */
  const labelBox = document.getElementById('labels'), labelEls = new Map();
  const short = (name, n) => { const all = [...String(name || '')]; return all.length > n ? all.slice(0, n).join('') + '…' : all.join(''); };
  function drawLabels() {
    if (!labelBox) return;
    const seen = new Set();
    const put = (key, text, wx, wy, far, cls) => {
      if (!text) return;
      if (Math.hypot(wx - player.x, wy - player.y) > far) return;
      let el = labelEls.get(key);
      if (!el) { el = document.createElement('div'); labelBox.appendChild(el); labelEls.set(key, el); }
      if (el.className !== cls) el.className = cls;
      if (el.textContent !== text) el.textContent = text;
      const p = gfx.toScreen(wx, wy);
      el.style.transform = 'translate(' + Math.round(p.x) + 'px,' + Math.round(p.y) + 'px) translate(-50%,-100%)';
      seen.add(key);
    };
    if (!game.paused && cur) {
      for (const [uid, p] of peers) if (p.actor) put('p:' + uid, p.actor.name, p.actor.x, p.actor.y - 31 - tall(p.actor.frame()) - bike.lift(p.actor), PEER_LABEL_FAR, 'nm');
      /* 广场：有人租了的摊位，把摊主的名字标在棚子上头（自己的写“我的摊位”） */
      const plaza = cur !== house && out.get('plaza');
      if (plaza) for (const st of plaza.map.stalls) {
        const s = stalls.find((x) => x.slot === st.slot && x.uid); if (!s) continue;
        put('stall:' + st.slot, s.mine ? '我的摊位' : short(s.name || '邻居', 6) + '的摊位', st.x + plaza.dx, st.y - 35 + plaza.dy, STALL_LABEL_FAR, s.mine ? 'nm stall me' : 'nm stall');
      }
    }
    for (const [k, el] of labelEls) if (!seen.has(k)) { el.remove(); labelEls.delete(k); }
  }
  /* 天色：按游戏时间（UTC+8）换一层叠在画面上的颜色。屋里不变色。 */
  const tintEl = document.getElementById('tint');
  function hourNow() { return ((game.now() / 3600000 + 8) % 24 + 24) % 24; }
  function applyTint() {
    if (!tintEl) return;
    if (cur && cur.map.indoor) { tintEl.style.backgroundColor = 'rgb(255,255,255)'; return; }
    const h = hourNow();
    const stops = [[0, '#B3BAE6'], [4.5, '#B3BAE6'], [6, '#FFDCC4'], [7.5, '#FFFFFF'], [16.5, '#FFFFFF'], [18.2, '#FFD9B4'], [19.6, '#CFC2E6'], [21, '#B3BAE6'], [24, '#B3BAE6']];
    let i = 0; while (i < stops.length - 2 && h >= stops[i + 1][0]) i++;
    const [h0, c0] = stops[i], [h1, c1] = stops[i + 1], k = Math.max(0, Math.min(1, (h - h0) / (h1 - h0)));
    const mix = (a, b) => Math.round(parseInt(a, 16) + (parseInt(b, 16) - parseInt(a, 16)) * k);
    tintEl.style.backgroundColor = 'rgb(' + mix(c0.slice(1, 3), c1.slice(1, 3)) + ',' + mix(c0.slice(3, 5), c1.slice(3, 5)) + ',' + mix(c0.slice(5, 7), c1.slice(5, 7)) + ')';
  }
  world.hour = hourNow;
  game.on('scene', () => applyTint());

  /* ---------------- 主循环 ---------------- */
  let last = 0;
  function frame(ts) {
    if (!running) return;
    const dt = Math.max(0, Math.min(0.05, (ts - last) / 1000 || 0.016)); last = ts; time += dt; /* 第一帧的时间戳可能比 start() 那一刻还早，别让时间倒着走 */
    game.paused = !!(game.ui && game.ui.isOpen && game.ui.isOpen());
    const hitStop = combat.frozen();     /* 打中的一瞬间停几帧（这几帧按的键留到下一帧再算） */
    if (!hitStop) { updatePlayer(dt); if (!switching) crossOver(); }
    combat.update(dt, game.paused || switching);
    for (const p of peers.values()) peerUpdate(p, dt);
    xm.tick(dt, cur, [player, ...[...peers.values()].map((p) => p.actor)], furn);
    pets.tick(dt); party.tick(dt, game.paused || switching); bike.tick(dt);
    guide.hush(party.playing());         /* 敲钟玩一局的时候：地上的光带、牌子先收着 */
    guide.tick(dt);
    lvup.tick(dt, game.paused || switching); toll.tick(dt); village.tick(dt);
    for (const e of effects) e.t += dt;
    /* 自己地里熟了的，隔一会儿闪一下，提醒该收了 */
    ripeT += dt; if (ripeT > 0.7) { ripeT = 0; const home = nearTowns.find((t) => t.region && t.key === myHome()); if (ripe.length && home && art.anim('sparkle')) { const r = ripe[(Math.random() * ripe.length) | 0]; effects.push({ anim: 'sparkle', x: r[0] + home.region.dx + ((Math.random() * 7) | 0) - 3, y: r[1] + home.region.dy + ((Math.random() * 6) | 0), t: 0 }); } }
    farmTick += dt; if (farmTick > 2) { farmTick = 0; farmDirty = true; if (cur !== house) for (const r of out.near()) syncNodes(r, false); }
    if (farmDirty && nearTowns.length) buildFarm();
    /* 门牌和邻居的地：附近的镇，45 秒问一次（一次问一个） */
    membersT += dt; if (membersT > 1) { membersT = 0; const t = nearTowns.find((x) => performance.now() - x.got > 45000); if (t) refreshTown(t.town); }
    /* 摊位、工程进度、被采走的节点：隔一阵问一次 */
    pollT += dt; if (pollT > 25) { pollT = 0; if (!game.paused && cur !== house) refreshScene(); }
    countT += dt; if (countT > 180) { countT = 0; countTowns(); }
    syncT += dt; if (syncT > 0.3) { syncT = 0; combat.sync(around()); }
    /* 除了脚下这个地方，画面里看得到的隔壁也听着：隔着边界互相看得见 */
    watchT += dt; if (watchT > 1) { watchT = 0; try { const p = B().presence; if (p.watch) p.watch(cur === house ? [] : listen()); } catch (e) { /* 没有就算了 */ } }
    tintT += dt; if (tintT > 20) { tintT = 0; applyTint(); }
    musicT += dt; if (musicT > 1.5 && musicOn) { musicT = 0; music.update({ scene: cur && sceneOf(cur.map.id), hour: hourNow(), season: season(game.now()), story: !!(game.ui && game.ui.story && game.ui.story.playing()) }); }
    presenceT += dt; if (presenceT > 0.13) { presenceT = 0; try { B().presence.update(myPos()); } catch (e) { /* 没有就算了 */ } }
    camera(); if (cur !== house) out.update(gfx.view); sight(); deco.tick(dt, cur); air.tick(dt, cur === house ? null : cur, out.count, season(game.now()) !== 'winter', hourNow() >= 19 || hourNow() < 4.5 ? 1 : 0); draw();
    if (!hitStop) input.endFrame();
    requestAnimationFrame(frame);
  }
  /* 画面（多放五格）碰着的隔壁，近的在前 */
  function listen() {
    const v = gfx.view, M = 80, l = [];
    for (const r of out.near()) { if (r === cur) continue; const x0 = r.dx, y0 = r.dy, x1 = x0 + r.pxW, y1 = y0 + r.pxH; if (x0 < v.x + v.w + M && x1 > v.x - M && y0 < v.y + v.h + M && y1 > v.y - M) l.push([r.key, Math.hypot(Math.max(x0 - player.x, 0, player.x - x1), Math.max(y0 - player.y, 0, player.y - y1))]); }
    return l.sort((a, b) => a[1] - b[1]).slice(0, 4).map((x) => x[0]);
  }
  /* 在野外被打晕：醒来在镇门口，“吃饱了”没了（规则里算） */
  async function faintBack() {
    await game.act({ type: 'faint', quiet: true });
    /* 醒在这片野外自己的镇门口 */
    const gate = (out.mapOf('wild:' + view.town).exits.find((e) => e.to === 'town') || {}).spawn;
    await switchScene('town:' + view.town, gate, 'down');
    game.ui.toast('你被打晕了，醒来已经在镇门口。东西一样没丢', 'info');
  }
  /* 报给别人的：我站在哪儿、朝哪边、在干什么、头顶冒着什么表情（emoteAt = 这个表情是什么时候冒出来的）、手上拿着哪一档剑（w）、挥到第几下了（s） */
  function myPos() {
    if (player.emoteN !== emoteN) { emoteN = player.emoteN; emoteAt = game.now(); }
    const emote = player.emote && EMOTE_RE.test(player.emote) ? player.emote : '';
    return { x: Math.round(player.x), y: Math.round(player.y), dir: player.dir, anim: player.anim, emote, emoteAt, w: tierNo(chop.tool() || combat.weapon()), s: (combat.swings() + chop.swings) % 1000, shoe, run: dash || bike.on() ? 1 : 0, pet: pets.tag(), b: bike.tag() };
  }
  /* 别的真人玩家：位置是隔一会儿才来一次的，这里平滑一下 */
  function peerUpdate(p, dt) {
    const a = p.actor; if (!a) return;
    const dx = p.tx - a.x, dy = p.ty - a.y, d = Math.hypot(dx, dy);
    if (d > PEER_SNAP) { a.x = p.tx; a.y = p.ty; } else if (d > 0.5) { const s = Math.min(d, p.v * dt); a.x += (dx / d) * s; a.y += (dy / d) * s; }
    /* 走到了、下一次位置还没来：腿先别停，免得一顿一顿的 */
    p.still = d > 1 ? 0 : p.still + dt;
    a.moving = p.still < 0.16;
    if (a.moving && p.run && !a.ride && stride(a, dt) && Math.abs(a.x - player.x) < 320 && Math.abs(a.y - player.y) < 220) kick(a, p.shoe);
    a.update(dt);
    if (p.swing && (p.swing.t += dt) > SWING_SHOW) p.swing = null;
  }
  /* presence 给的是“现在和我在同一个地方的真人”。别人发来的东西一律不信：坐标收进地图里，方向、表情只认认识的，名字只当文字用。 */
  function wirePresence() {
    const clamp = (v, hi, d) => (Number.isFinite(v) ? Math.max(0, Math.min(hi, v)) : d);
    try {
      B().presence.onPeers((map) => {
        if (!map || typeof map.entries !== 'function') return;
        const now = game.now(), mine = cur ? placeKey() : '', gone = new Set(peers.keys());
        for (const [uid, v] of map) {
          if (!v || uid === myUid()) continue;
          /* 他在哪个地方（老后端不说，就当和我一样）。坐标是那个地方自己的，先收进那个地方里，再换到我这边来；那儿还没搭出来就先不画 */
          const spot = typeof v.at === 'string' && v.at ? v.at : mine, r = cur === house ? (spot === mine ? cur : null) : out.get(spot); if (!r) continue;
          gone.delete(uid);
          let p = peers.get(uid);
          const x = clamp(v.x, r.pxW, p ? p.tx - r.dx : 0) + r.dx, y = clamp(v.y, r.pxH, p ? p.ty - r.dy : 0) + r.dy;
          const name = typeof v.name === 'string' ? [...v.name].slice(0, 24).join('') : '';
          const emote = typeof v.emote === 'string' && EMOTE_RE.test(v.emote) && art.has(v.emote) ? v.emote : '';
          const at = Number.isFinite(v.emoteAt) && v.emoteAt > 0 ? v.emoteAt : 0;
          const fresh = at > 0 && Math.abs(now - at) < EMOTE_FRESH_MS;
          const tier = Number.isInteger(v.shoe) && v.shoe > 0 && v.shoe < RUN.length ? v.shoe : 0, run = v.run === 1, look = { ...v.look, shoe: tier }, fleet = cur === house ? 1 : paceAt(r.p, atlas.streetCount());   /* fleet：他脚下那个地方几倍速（大镇里走得快） */
          if (!p) {
            p = { actor: new Actor(factory, look, name), tx: x, ty: y, emoteAt: 0, lookT: time, v: MOVE.walk, gap: 0.25, seen: time, still: 1, run, shoe: tier };
            p.b = ''; p.actor.x = x; p.actor.y = y; peers.set(uid, p);
          } else if (time - p.lookT > 5 && factory.lookKey(look) !== factory.lookKey(p.actor.look)) { p.actor.setLook(look); p.lookT = time; }   /* 换了衣服、换了鞋（隔几秒才认一次） */
          /* 追过去多快：打算“这段路正好在下一次来的时候走完”。多久来一次，记最近比较慢的那次（网一阵快一阵慢时，宁可晚一点点也别走走停停）；
             两次之间没挪多远，是他刚才站着，不是网慢，不算。至少有他平时七成五的速度，最多 480（大镇里骑车 324，留一点追的余地） */
          if (x !== p.tx || y !== p.ty) {
            const his = MOVE.walk * fleet * (p.b[0] === 'r' ? BIKE.ride : run ? RUN[tier] : 1), gap = Math.min(2.5, time - p.seen); p.seen = time;
            if (Math.hypot(x - p.tx, y - p.ty) > his * gap * 0.6) p.gap = Math.max(0.2, gap, p.gap + (gap - p.gap) * 0.07);
            p.v = Math.min(480, Math.max(his * 0.75, Math.hypot(x - p.actor.x, y - p.actor.y) / p.gap));
          }
          p.at = spot; p.pet = typeof v.pet === 'string' ? v.pet : ''; p.b = typeof v.b === 'string' ? v.b : '';
          p.run = run; p.shoe = tier; p.actor.rate = rateOf((run ? RUN[tier] : 1) * fleet);
          p.tx = x; p.ty = y; p.actor.dir = DIRS.includes(v.dir) ? v.dir : 'down'; p.actor.name = name;
          /* 手上的剑；挥的次数变了 = 刚挥了一下（刚进来看到的第一个数不算） */
          p.tier = tierOf(v.w);
          const sn = Number.isInteger(v.s) ? v.s : 0;
          if (p.tier && p.sn !== undefined && sn !== p.sn && sn) { p.swing = { t: 0, dir: p.actor.dir, tier: p.tier }; p.actor.play('use', 160); }
          p.sn = sn;
          if (v.anim === 'use' && !p.swing && p.actor.anim !== 'use') p.actor.play('use', 300);
          /* 对方头顶刚冒出一个新表情（打招呼、帮浇水…）：这边也冒一下。
             “刚刚”按两边的钟算（4 秒以内）；两台设备的钟对不上时，只要比上一次见到的新也算。旧的不重播。 */
          if (at && at !== p.emoteAt) {
            if (emote && (fresh || (p.emoteAt > 0 && at > p.emoteAt))) p.actor.say(emote, 1.6);
            p.emoteAt = at;
          }
        }
        for (const uid of gone) peers.delete(uid);
      });
    } catch (e) { /* 这个后端没有 presence */ }
  }

  function start() {
    if (running) return; running = true; last = performance.now();
    requestAnimationFrame(frame);
  }

  /* 每次打开都从自己家地门口开始（不记上次站在哪儿）。startScene 不是 'town' 只有本机调试时才会有 */
  await Promise.all([countTowns(), refreshTown(myTown())]);   /* 名单先到手：街修几条、哪家住人，一进来就是对的，不会当着人的面再搭一遍 */
  const plot = myPlot(), first = startScene !== 'home' && startScene !== 'road' && KINDS.includes(startScene) ? startScene : 'town';
  enter(plot && first === 'town' ? myHome() : first, plot && first === 'town' ? { x: plot.gate.x, y: plot.gate.y + 12 } : null, 'down');
  wirePresence();
  if (myTown() !== 'T1') refreshTown('T1');   /* 住在别的镇的人也得知道 T1 修了几条街：地图上要画，走过去要有路 */
  buildFarm(); camera(); applyTint(); draw();
  return world;
}
