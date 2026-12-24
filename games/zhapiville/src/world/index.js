/* 世界：把地图画出来，让人能在里面走、种地、采东西、串门、逛广场、布置自己的家。
   对外（见 ARCHITECTURE.md 和 V2_SPEC.md）：
     game.world.scene / .player / .toScreen(tx, ty) / .hint() / .charSprite() / .charAnims()
     game.world.travel({ to: 'plaza' | 'town' | 'home' | 'back', town?, uid? })
     game.world.view   现在看的是哪座城、谁的家
     game.world.peers  现在和我站在同一个地方的别的真人玩家（presence 给的）
     game.world.refresh()  界面做了会改变场景的事（租摊位、捐工程…）以后叫一声
   城里不放假人：画出来的人只有自己和 presence 里的真人玩家。没人在线，城就是空的；没人住的房子、没人租的摊位就空着。 */
import { createGfx, loadAtlas, createArt, Layer, TILE, Z, zOf } from '../engine/gfx.js';
import { createInput } from '../engine/input.js';
import { buildTown, buildWild, buildWild2, buildWild3, buildPlaza, buildHome, NODE_EMPTY, PLOT_W, PLOT_H, HOME_W, HOME_H, HOME_ORIGIN } from './maps.js';
import { Scene } from './scene.js';
import { createDeco } from './deco.js';
import { createCharFactory, Actor } from './chars.js';
import { createCombat } from './combat.js';
import { createHeld, tierNo, tierOf, SWING_SHOW } from './held.js';
import { createXmasWorld } from './xmas.js';
import { createPets } from './pets.js';
import { createLetters } from './letters.js';
import { createParty } from './party.js';
import { createMusic } from '../engine/music.js';
import { createGuide } from './guide.js';
import { createLevelUp } from './levelup.js';

const REACH = 30;                       /* 离目标多近才够得着 */
const DIRV = { left: [-1, 0], right: [1, 0], up: [0, -1], down: [0, 1] };
const HALF = 4, FEET = 4;               /* 脚下碰撞盒：宽 8、高 4 */
const BUILDERS = { town: buildTown, wild: buildWild, wild2: buildWild2, wild3: buildWild3, plaza: buildPlaza, home: buildHome };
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
const sleep = (ms) => new Promise((ok) => setTimeout(ok, ms));

export async function createWorld(game, { canvas, scene: startScene = 'town' }) {
  const gfx = createGfx(canvas);
  const input = createInput(canvas);
  const base = new URL('../../assets/', import.meta.url).href;
  const [terrain, props, crops, items, fx, chars, combatArt, xmasArt, charsXmas, heldArt, shoeArt, petArt, partyArt, storyArt] = await Promise.all(['terrain', 'props', 'crops', 'items', 'fx', 'chars', 'combat', 'xmas', 'chars_xmas', 'held', 'shoes', 'pets', 'party', 'story'].map((n) => loadAtlas(base, n)));
  /* combat：矿、怪、剑光（打怪用）。没加载出来时是空的，矿用石头顶着、野外不放怪 */
  const art = createArt([terrain, props, crops, items, fx, combatArt, xmasArt, heldArt, shoeArt, petArt, partyArt, storyArt]);
  /* 牌子和节日装饰：运行时画的图集要在搭场景之前准备好 */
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

  /* 场景用到才搭（小城和一级野外一开始就搭好） */
  const scenes = {};
  const sceneOf = (name) => { if (!scenes[name] && BUILDERS[name]) scenes[name] = new Scene(gfx, art, deco.decorate(BUILDERS[name]())); return scenes[name]; };
  sceneOf('town'); sceneOf('wild');
  let cur = null;                       /* 当前场景 */
  const farmLayer = new Layer(scenes.town.group, 600, 'cut');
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
  let shoe = shoeTier(me), dash = false;  /* 穿的是第几档；这会儿是不是按着 Shift 在跑 */
  let path = null, pending = null;      /* 点地面走路的路点；走到以后要做的事 */
  let target = null;                    /* 现在对着的东西 */
  /* 现在看的是哪座城（自己的还是串门）、谁的家 */
  const view = { town: me.town || 'T1', visiting: false, home: null };
  let members = [], bySlot = new Map(), membersTown = null;   /* 这座城的住户（真人；只有自己时就只有自己） */
  const peers = new Map();              /* 和我在同一个地方的别的真人玩家（presence）：uid → { actor, tx, ty, emoteAt, lookT } */
  const effects = [];                   /* 一次性的小特效 */
  const taken = { 2: new Set(), 3: new Set() };   /* 今天已经被采走的二、三级节点 */
  let stalls = [], project = null, furn = [];
  const xm = createXmasWorld({ game, art, gfx, effects });   /* 圣诞树、圣诞帽、水晶球、小火车 */
  /* 打怪：怪、挥剑、心。出错只关掉它自己 */
  const combat = createCombat({ game, art, player, effects, scene: () => cur, move: (dx, dy) => tryMove(dx, dy), faint: faintBack });
  const held = createHeld(art);         /* 野外拿在手上的剑：自己的、别的玩家的 */
  const myUid = () => game.state && game.state.uid;
  const atHomeTown = () => !view.visiting;
  /* pets.js 和 party.js 用的：都是现取现用的函数，别存下来 */
  const ctx = { game, art, gfx, effects, player, peers, view, cur: () => cur, time: () => time, myUid, atHomeTown, plot: myPlot, bySlot: () => bySlot, blocked: (x0, y0, x1, y1) => cur.blocked(x0, y0, x1, y1), say: (e, s) => player.say(e, s) };
  const pets = createPets(ctx);         /* 门口的蛋、跟在身后的小动物（自己的、别的玩家的） */
  const letters = createLetters(ctx);   /* 有信没看：自家信箱竖小红旗 */
  const party = createParty(ctx);       /* 敲钟以后全镇一起玩的那一局 */
  let lastUsed = null, fishAt = null, ripe = [], ripeT = 0, tintT = 0, time = 0, running = false, farmDirty = true, farmTick = 0, nodeSig = '', presenceT = 0, membersT = 0, pollT = 0, switching = false, refreshT = null, waveT = -99, emoteN = 0, emoteAt = 0;

  const inv = (id) => (game.state && game.state.inv && game.state.inv[id]) || 0;
  const itemName = (id) => { const it = (game.content.ITEMS || {})[id]; return (it && it.name) || id; };
  /* 能不能请朋友来住（联网了才有邀请链接，界面也得装好了） */
  const canInvite = () => { try { const inv = B().invite; return !!(inv && inv.on && game.ui && game.ui.open); } catch (e) { return false; } };
  const peerName = (p) => (p && p.actor && p.actor.name) || '邻居';

  const world = {
    pets, party,
    gfx, art, input, scenes, player, peers, view, sceneOf,
    get scene() { return cur ? cur.map.id : null; },
    get target() { return target; },
    toScreen(tx, ty) { return gfx.toScreen(tx * TILE, ty * TILE); },
    start, goto: switchScene, refreshMembers, travel, refresh: refreshSoon,
    /* 给测试和界面用：让主角走到某个世界像素 */
    walkTo(x, y, then) { setPath(x, y, then || null); },
    get members() { return members; },
    get stalls() { return stalls; },
    get project() { return project; },
    /* 给界面用：现在对着的东西能干什么。{ text, can }，can = 按交互键会不会真的做事；没对着东西时是 null */
    hint,
    /* 给界面用（换装、邻居列表的小头像）：某个外观的某一帧在哪张画布的哪一块。没有图时返回 null */
    charSprite(look, frameName = 'idle_down_0') { const a = factory.build(look); const f = a && a.frames[frameName]; return f ? { canvas: a.image, x: f.x, y: f.y, w: f.w, h: f.h } : null; },
    charAnims() { return chars.anims || {}; },
    hats() { return (chars.raw && chars.raw.hatNames) || []; },
  };
  /* 指路：脚下的光带和目的地上头的小牌子（去哪儿由界面交过来） */
  const guide = world.guide = createGuide({ gfx, art, game, base, w: { offering: () => pets.offering(),
    cur: () => cur, player, view, plot: myPlot, target: () => target, hint, fishing: () => !!fishAt, project: () => project, mobs: combat.list,
    gone: () => new Set([...taken[2], ...taken[3]]),
    help() {   /* 同镇邻居家锄过又干着的地（世界像素） */
      const out = []; if (cur !== scenes.town || view.visiting) return out;
      for (const m of members) { const p = m.uid !== myUid() && m.plot && cur.map.plots[m.slot]; if (!p) continue;
        for (let y = 0; y < PLOT_H; y++) for (let x = 0; x < PLOT_W; x++) { let v = null; try { v = rules.cellView({ plot: m.plot }, x, y, game.now()); } catch (e) { v = null; } if (v && v.crop && !v.wet && !v.crop.ripe) out.push([(p.farm.x + x) * TILE + 8, (p.farm.y + y) * TILE + 8]); } }
      return out;
    },
  } });

  /* ---------------- 提示：对着的东西能干什么 ---------------- */
  function hint() {
    const t = target, s = game.state; if (!t || !s) return null;
    if (t.type === 'cell') {
      let v; try { v = rules.cellView(s, t.x, t.y, game.now()); } catch (e) { return null; }
      const tool = game.tool;
      if (v.crop && v.crop.ripe) return { text: '收 ' + itemName(v.crop.id), can: true };
      if (tool === 'hoe' && !v.tilled) return { text: '锄地', can: true };
      if (tool === 'can' && v.tilled && !v.wet) return { text: '浇水', can: true };
      if (tool.startsWith('seed_') && v.tilled && !v.crop) return { text: '种 ' + itemName(tool.slice(5)), can: true };
      if (v.crop) { const m = Math.max(1, Math.ceil(v.crop.msLeft / 60000)); return { text: itemName(v.crop.id) + ' · 还要 ' + (m >= 60 ? Math.floor(m / 60) + ' 小时 ' + (m % 60 ? (m % 60) + ' 分' : '') : m + ' 分钟') + (v.wet ? '' : ' · 该浇水了'), can: false }; }
      if (!v.tilled) return { text: '空地 · 拿锄头来锄', can: false };
      return { text: '锄好了 · 拿种子来种', can: false };
    }
    if (t.type === 'helpcell') return { text: '帮' + t.name + '浇水', can: true };
    if (t.type === 'node') {
      if (t.node.gone) return { text: '今天被人采走了', can: false };
      return t.node.ready === false ? { text: '还没长出来', can: false } : { text: NODE_VERB[t.node.kind] || '采集', can: true };
    }
    if (t.type === 'peer') return { text: '向 ' + peerName(t.peer) + ' 打招呼', can: true };
    if (t.type === 'mob') return combat.hint(t.mob);
    if (t.type === 'party') return party.hint(t);
    if (t.type === 'water') return { text: '钓鱼', can: game.tool === 'rod' };
    if (t.type === 'floor') return { text: furnMeta(game.tool).wall ? '挂在这儿' : '摆在这儿', can: true };
    if (t.type === 'furn') {
      const mine = view.home && view.home.mine;
      if (t.item.id === 'f_wardrobe') return mine ? { text: '换衣服', can: true } : { text: '衣柜', can: false };
      if (t.item.id === 'f_bed') return { text: '床', can: false };
      return mine ? { text: '收起' + itemName(t.item.id), can: true } : { text: itemName(t.item.id), can: false };
    }
    if (t.type === 'spot') {
      const k = t.spot.kind, mine = atHomeTown() && t.spot.slot === s.slot, owner = bySlot.get(t.spot.slot);
      const plain = { station: '收购站', seedshop: '种子铺', market: '交易行', notice: '留言板', tram: '电车站', well: '水井', workbench: '锻造台', loom: '裁缝台', project: '小镇工程', guestbook: '留言本' }[k];
      if (plain) return { text: plain, can: true };
      if (k === 'xmas_tree') return { text: xm.hint(), can: true };
      if (k === 'nest') return pets.hint(t.spot, mine, owner);
      if (k === 'bell') return party.bellHint();
      if (k === 'stall') { const st = stalls.find((x) => x.slot === t.spot.slot); return st && st.uid ? { text: (st.mine ? '我' : st.name) + '的摊位', can: true } : { text: '空摊位 · 可以租', can: true }; }
      /* 没人住的房子、地、信箱：在自己城里而且能发邀请时，点一下就是“请朋友来住” */
      const invitable = !mine && !owner && atHomeTown() && canInvite(), more = invitable ? ' · 请朋友来安家' : '';
      if (k === 'stove') return mine ? { text: '做饭', can: true } : { text: owner ? owner.name + '家的灶台' : '空房子的灶台', can: false };
      if (k === 'door') return mine ? { text: '回家', can: true } : owner ? { text: '去' + owner.name + '家看看', can: true } : { text: '空房子' + more, can: invitable };
      if (k === 'sign') return mine ? { text: '我的地', can: false } : owner ? { text: owner.name + '的地', can: false } : { text: '空地' + more, can: invitable };
      if (k === 'mailbox') return mine ? { text: letters.unread() ? '拆信' : '看看信箱', can: true } : owner ? { text: owner.name + '家的信箱', can: false } : { text: '空房子的信箱' + more, can: invitable };
    }
    return null;
  }

  /* ---------------- 场景切换 ---------------- */
  function presenceKey(name) {
    if (name === 'plaza') return 'plaza';
    if (name === 'home') return 'home:' + ((view.home && view.home.uid) || myUid());
    return name + ':' + view.town;
  }
  function enter(name, spawn, dir) {
    if (cur) cur.setActive(false);
    cur = sceneOf(name); cur.setActive(true);
    const s = spawn || cur.map.spawn;
    player.x = s.x; player.y = s.y; if (dir) player.dir = dir;
    path = null; pending = null; target = null; nodeSig = ''; peers.clear();
    combat.enter(cur.map); xm.leave(); pets.enter(cur); party.enter(cur);
    /* 先把“我站在哪儿”报成新地方的位置，再进这个地方的频道（不然别人第一眼看到的是我在上一个地方的坐标） */
    try { const b = B(), at = myPos(); b.presence.leave(); b.presence.update(at); b.presence.join(presenceKey(name), { name: player.name, look: player.look, x: at.x, y: at.y, dir: at.dir }); } catch (e) { /* 没有 presence 就算了 */ }
    game.emit('scene', name);
    refreshScene();
  }
  async function switchScene(name, spawn, dir) {
    if (switching || !BUILDERS[name]) return false; switching = true;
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
  async function travel(o) {
    o = o || {};
    if (switching) return false;
    const s = game.state, town = scenes.town.map;
    const tram = town.spots.find((x) => x.kind === 'tram');
    const stop = { x: tram.x - 18, y: tram.y + 6 };
    if (o.to === 'home') {
      const uid = o.uid || myUid(), mine = uid === myUid();
      /* 朋友住在别的城：先坐车过去，再进门（好友面板的“去串门”用） */
      if (!mine && o.town && (o.town !== view.town || cur.map.id === 'plaza')) {
        const moved = await travel({ to: o.town === s.town ? 'back' : 'town', town: o.town });
        if (!moved) return false;
      }
      let h;
      if (mine) h = { uid, mine: true, name: s.name, slot: s.slot, items: null };
      else { const got = await ask(() => B().home.get(uid), null); if (!got) { game.ui.toast('进不去，主人不在', 'info'); return false; } const m = members.find((x) => x.uid === uid); h = { uid, mine: false, name: got.name, slot: m ? m.slot : 0, items: got.items || [] }; }
      view.home = h; game.sfx.play('door');
      return switchScene('home', null, 'up');
    }
    if (o.to === 'plaza' || o.to === 'town' || o.to === 'back') {
      const dest = o.to === 'back' ? s.town : o.to === 'town' ? o.town || s.town : null;
      if (o.to !== 'plaza' && cur.map.id === 'town' && dest === view.town) return false;
      /* 车票：规则里的 tram 动作扣钱，钱不够就上不了车 */
      const fare = await game.act({ type: 'tram' }); if (!fare.ok) return false;
      game.sfx.play('door');
      view.home = null;
      if (o.to === 'plaza') return switchScene('plaza', null, 'up');
      view.town = dest; view.visiting = dest !== s.town;
      await refreshMembers();
      return switchScene('town', stop, 'down');
    }
    return false;
  }

  /* ---------------- 同城的人 ----------------
     members = 这座城的住户，全是真人（自己城里含自己；只有自己时就只有自己一个）。
     没人住的门牌不在名单里：bySlot.get(slot) 拿不到，就是空房子。
     这里只管门牌和地里的庄稼；人只有在线、而且和我在同一个地方时才画出来（见 wirePresence）。 */
  async function refreshMembers() {
    const b = B(), town = view.town, visiting = view.visiting;
    const got = await ask(() => (visiting ? b.town.members(town) : b.town.members()), null);
    if (view.town !== town || view.visiting !== visiting) return;   /* 等的时候换了城：这份名单不是现在这座城的 */
    if (Array.isArray(got)) { members = got.filter((m) => m && m.uid != null && Number.isInteger(m.slot)); membersTown = town; }
    /* 没问到（断网）：还是这座城就先用着上一份，别让邻居的房子忽然变成空房子 */
    else if (membersTown !== town) { members = []; membersTown = town; }
    bySlot = new Map(); for (const m of members) bySlot.set(m.slot, m);
    deco.setHomes(scenes.town, bySlot, game.state && game.state.slot, atHomeTown());
    farmDirty = true;
  }

  /* ---------------- 场景里会变的东西：工程建筑、摊位、家具、被采走的节点 ---------------- */
  function refreshSoon() { clearTimeout(refreshT); refreshT = setTimeout(refreshScene, 250); }
  async function refreshScene() {
    const here = cur, id = cur.map.id;
    if (id === 'town') {
      project = atHomeTown() ? await ask(() => B().town.project(), null) : null;
      if (cur !== here) return;
      const done = new Set((project && project.done) || []), sites = cur.map.projectSites, extra = [];
      if (done.has('clock_tower')) extra.push({ frame: 'clock_tower', x: sites.clock_tower.x, y: sites.clock_tower.y });
      else if (project && project.key === 'clock_tower' && art.has('clock_tower_site')) extra.push({ frame: 'clock_tower_site', x: sites.clock_tower.x, y: sites.clock_tower.y });
      if (done.has('fountain')) extra.push({ frame: art.has('fountain_0') ? 'fountain_0' : 'fountain', anim: 'fountain', x: sites.fountain.x, y: sites.fountain.y, kind: 'well' });
      if (done.has('boat')) extra.push({ frame: 'boat', x: sites.boat.x, y: sites.boat.y, flat: true });
      cur.setHidden((p) => p.kind === 'well' && done.has('fountain'));
      cur.setExtra(extra); unstick();
    } else if (id === 'plaza') {
      const rows = await ask(() => B().stalls.list(), []);
      if (cur !== here) return;
      stalls = Array.isArray(rows) ? rows.filter(Boolean) : [];
      const extra = [];
      for (const st of cur.map.stalls) {
        const s = stalls.find((x) => x.slot === st.slot && x.uid);
        extra.push({ frame: s ? 'stall_' + 'abc'[st.slot % 3] : 'stall_empty', x: st.x, y: st.y, foot: [30, 10] });
      }
      cur.setExtra(extra); unstick();   /* 摊主的名字写在摊位上头的小牌子上（见 drawLabels），摊位后面不站人 */
    } else if (id === 'home') {
      buildFurniture();
    } else if (WILD_LEVEL[id] > 1) {
      const lv = WILD_LEVEL[id];
      const list = await ask(() => B().wild.taken(lv), []);
      taken[lv] = new Set(list);
      syncNodes(true);
    }
  }
  /* 家具：自己家读自己的状态，别人家读拿到的快照 */
  function homeItems() { if (!view.home) return []; const s = game.state; return (view.home.mine ? s && s.home && s.home.items : view.home.items) || []; }
  function furnMeta(id) { const F = game.content.FURNITURE || {}; return F[id] || { w: 1, h: 1 }; }
  function buildFurniture() {
    const home = scenes.home; if (!home) return;
    furn = []; const extra = [];
    homeItems().forEach((it, i) => {
      const m = furnMeta(it.id), w = m.w || 1, h = m.h || 1;
      const x = (HOME_ORIGIN.x + it.x + w / 2) * TILE;
      const y = m.wall ? 2 * TILE - 1 : (HOME_ORIGIN.y + it.y + h) * TILE - (m.flat ? 0 : 2);
      const p = { frame: m.fish ? 'f_giant_' + m.fish : it.id, x, y, flat: !!m.flat, nofoot: !!m.wall || !!m.flat, foot: [w * TILE - 4, Math.min(10, h * TILE - 4)] };
      /* 大鱼木牌正好挂在窗上：先把那格窗糊成墙，免得牌子底下露出半截窗框 */
      if (m.fish) for (let wx = it.x; wx < it.x + w; wx++) if (wx === 2 || wx === 6) extra.push({ frame: 'wall_in', x: (HOME_ORIGIN.x + wx + 0.5) * TILE, y: 2 * TILE - 1, flat: true, nofoot: true, foot: [0, 0] });
      extra.push(p);
      furn.push({ i, item: it, meta: m, px: x, py: y, x, y: m.wall ? y + 10 : y - (m.flat ? h * TILE / 2 : 4) });
    });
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
      if (cur.map.exits.some((e) => x >= e.x0 && x <= e.x1 && y >= e.y0 && y <= e.y1)) continue;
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
  function myPlot() { const s = game.state; return s && atHomeTown() ? scenes.town.map.plots[s.slot] || null : null; }
  function buildFarm() {
    farmDirty = false;
    const now = game.now(), s = game.state, town = scenes.town;
    farmLayer.begin(); ripe = [];
    for (const plot of town.map.plots) {
      const mine = s && atHomeTown() && plot.slot === s.slot;
      const m = bySlot.get(plot.slot);
      const src = mine ? s : m && m.plot ? { plot: m.plot } : null;
      if (!src) continue;
      for (let y = 0; y < PLOT_H; y++) for (let x = 0; x < PLOT_W; x++) {
        let v; try { v = rules.cellView(src, x, y, now); } catch (e) { v = null; }
        if (!v || !v.tilled) continue;
        const wx = (plot.farm.x + x) * TILE, wy = (plot.farm.y + y) * TILE;
        farmLayer.add(art.frame(v.wet ? 'soil_wet' : 'soil_dry'), wx, wy, Z.decal + 0.5, { noAnchor: true });
        if (v.crop) { farmLayer.add(art.frame('crop_' + v.crop.id + '_' + v.crop.stage), wx + 8, wy + 14, zOf(wy + 14)); if (mine && v.crop.ripe) ripe.push([wx + 8, wy + 2]); }
      }
    }
    farmLayer.end();
  }
  /* 野外的节点：采过的（或者今天被别人采走的）换成空的那一帧 */
  function syncNodes(force) {
    const lv = WILD_LEVEL[cur.map.id]; if (!lv) return;
    const s = game.state, now = game.now(); let sig = '';
    for (const n of cur.map.nodes) {
      let ready = true; try { ready = rules.nodeView(s, n.id, now).ready; } catch (e) { /* 规则不认识这个节点 */ }
      n.gone = lv > 1 && taken[lv].has(n.id); n.ready = ready && !n.gone; sig += n.ready ? '1' : '0';
    }
    if (sig === nodeSig && !force) return; nodeSig = sig;
    const ready = new Map(cur.map.nodes.map((n) => [n.id, n.ready]));
    cur.buildProps((p) => (p.node && !ready.get(p.node) ? NODE_EMPTY[p.kind] : null));
  }

  /* ---------------- 找目标 ---------------- */
  function cellAt(wx, wy) {
    if (cur !== scenes.town) return null;
    const tx = Math.floor(wx / TILE), ty = Math.floor(wy / TILE);
    const plot = myPlot();
    if (plot) { const x = tx - plot.farm.x, y = ty - plot.farm.y; if (x >= 0 && y >= 0 && x < PLOT_W && y < PLOT_H) return { type: 'cell', x, y, wx: tx * TILE + 8, wy: ty * TILE + 8 }; }
    /* 拿着水壶站在别人地里：干着的、锄过的格子可以帮忙浇 */
    if (game.tool === 'can') for (const p of cur.map.plots) {
      const x = tx - p.farm.x, y = ty - p.farm.y; if (x < 0 || y < 0 || x >= PLOT_W || y >= PLOT_H) continue;
      const m = bySlot.get(p.slot); if (!m || m.uid === myUid() || !m.plot) return null;
      let v; try { v = rules.cellView({ plot: m.plot }, x, y, game.now()); } catch (e) { return null; }
      return v && v.tilled && !v.wet ? { type: 'helpcell', uid: m.uid, name: m.name, x, y, wx: tx * TILE + 8, wy: ty * TILE + 8 } : null;
    }
    return null;
  }
  function floorAt(wx, wy) {
    if (cur !== scenes.home || !view.home || !view.home.mine || !(game.content.FURNITURE || {})[game.tool]) return null;
    const x = Math.floor(wx / TILE) - HOME_ORIGIN.x, y = Math.floor(wy / TILE) - HOME_ORIGIN.y, m = furnMeta(game.tool);
    if (m.wall) { if (x < 0 || x >= HOME_W || y > 0) return null; return { type: 'floor', x, y: 0, wx: (HOME_ORIGIN.x + x) * TILE + 8, wy: TILE + 8 }; }
    if (x < 0 || y < 0 || x >= HOME_W || y >= HOME_H) return null;
    return { type: 'floor', x, y, wx: (HOME_ORIGIN.x + x) * TILE + 8, wy: (HOME_ORIGIN.y + y) * TILE + 8 };
  }
  function thingAt(wx, wy, slack) {
    let best = null, bd = 1e9;
    for (const sp of cur.map.spots) { const d = Math.hypot(sp.x - wx, sp.y - wy); if (d < sp.r + slack && d < bd) { bd = d; best = { type: 'spot', spot: sp, wx: sp.x, wy: sp.y }; } }
    for (const n of cur.map.nodes) { const d = Math.hypot(n.x - wx, n.y - 6 - wy); if (d < 13 + slack && d < bd) { bd = d; best = { type: 'node', node: n, wx: n.x, wy: n.y - 2 }; } }
    /* 别的真人玩家：能打招呼 */
    for (const [uid, p] of peers) { const a = p.actor; if (!a) continue; const d = Math.hypot(a.x - wx, a.y - 10 - wy); if (d < 11 + slack && d < bd) { bd = d; best = peerTarget(uid, p); } }
    if (cur === scenes.home) for (const f of furn) { const d = Math.hypot(f.x - wx, f.y - wy); if (d < 12 + slack + (f.meta.w > 1 ? 6 : 0) && d < bd) { bd = d; best = { type: 'furn', i: f.i, item: f.item, wx: f.x, wy: f.y }; } }
    return best;
  }
  function waterAt(wx, wy) {
    const tx = Math.floor(wx / TILE), ty = Math.floor(wy / TILE);
    if (cur.map.indoor || !cur.isWater(tx, ty)) return null;
    return { type: 'water', spot: cur.map.fishZone ? cur.map.fishZone(ty) : 'river', wx: tx * TILE + 8, wy: ty * TILE + 8 };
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
    const near = cellAt(fx, fy) || floorAt(fx, fy) || thingAt(fx, fy, 4) || thingAt(cx, cy, -2);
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
    const tree = xm.treeAt(cur, wx, wy);
    return cellAt(wx, wy) || floorAt(wx, wy) || thingAt(wx, wy, 6) || thingAt(wx, wy + 14, 4) || (tree ? { type: 'spot', spot: tree, wx: tree.x, wy: tree.y } : null) || (game.tool === 'rod' ? waterAt(wx, wy) : null);
  }
  const inReach = (t) => Math.hypot(t.wx - player.x, t.wy - (player.y - 3)) <= (t.type === 'water' ? REACH + 16 : t.type === 'floor' ? REACH + 8 : t.type === 'mob' ? REACH - 4 : t.type === 'party' ? t.reach || REACH : REACH);

  /* ---------------- 做事 ---------------- */
  function face(t) { const dx = t.wx - player.x, dy = t.wy - (player.y - 3); player.dir = Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? 'right' : 'left') : dy > 0 ? 'down' : 'up'; }
  async function use(t) {
    if (!t || player.lock > 0 || game.paused) return;
    face(t);
    const ui = game.ui, s = game.state;
    if (t.type === 'cell') {
      let v; try { v = rules.cellView(s, t.x, t.y, game.now()); } catch (e) { v = { tilled: false, crop: null }; }
      const tool = game.tool; let action = null;
      if (v.crop && v.crop.ripe) action = { type: 'harvest', x: t.x, y: t.y };            /* 熟了的，拿着什么都先收 */
      else if (tool === 'hoe') { if (!v.tilled) action = { type: 'till', x: t.x, y: t.y }; else return ui.toast(v.crop ? '这格种着' + itemName(v.crop.id) + '，还没熟' : '这格已经锄过了，可以播种', 'info'); }
      else if (tool === 'can') { if (v.tilled && !v.wet) action = { type: 'water', x: t.x, y: t.y }; else if (v.tilled) return ui.toast('还湿着呢', 'info'); else return ui.toast('先用锄头锄一下', 'info'); }
      else if (tool.startsWith('seed_')) { if (!v.tilled) return ui.toast('先用锄头锄一下', 'info'); if (v.crop) return ui.toast('这格已经种了东西', 'info'); action = { type: 'plant', x: t.x, y: t.y, seed: tool }; }
      else { if (!v.tilled) return ui.toast('拿上锄头才能锄地', 'info'); if (!v.crop) return ui.toast('拿上种子才能播种', 'info'); return ui.toast('还没熟', 'info'); }
      player.play('use', 300);
      const res = await game.act(action);
      if (res.ok) { farmDirty = true; spark(action.type, t.wx, t.wy); }
      return;
    }
    if (t.type === 'helpcell') {
      player.play('use', 300);
      const res = await ask(() => B().help.water(t.uid, t.x, t.y), { ok: false, error: { msg: '现在帮不了' } });
      if (res.ok) { spark('water', t.wx, t.wy); game.sfx.play('water'); player.say('emote_heart', 1.2); await refreshMembers(); }
      else if (res.error) ui.toast(res.error.msg, 'bad');
      return;
    }
    if (t.type === 'peer') return wave(t);
    if (t.type === 'mob') return combat.attack(t.mob);
    if (t.type === 'party') return party.use(t);
    if (t.type === 'node') {
      if (t.node.gone) return ui.toast('今天被人抢先采走了，明天再来', 'info');
      player.play('use', 340);
      const res = await game.act({ type: 'gather', node: t.node.id });
      if (res.ok) { if (t.node.prop && t.node.prop.ore) { game.sfx.play('mine'); if (art.anim('hit')) effects.push({ anim: 'hit', x: t.node.x, y: t.node.y - 7, t: 0 }); } spark('harvest', t.node.x, t.node.y - 8); syncNodes(true); }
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
      const res = await game.act({ type: 'home_place', id: game.tool, x: t.x, y: t.y });
      if (res.ok) { game.sfx.play('plant'); buildFurniture(); }
      return;
    }
    if (t.type === 'furn') {
      const mine = view.home && view.home.mine;
      if (t.item.id === 'f_wardrobe') return mine ? ui.open('look') : ui.toast(view.home.name + '的衣柜，不能乱翻', 'info');
      if (t.item.id === 'f_bed') return ui.toast(mine ? '床铺得整整齐齐' : view.home.name + '的床', 'info');
      if (!mine) return ui.toast(itemName(t.item.id), 'info');
      const res = await game.act({ type: 'home_take', i: t.i });
      if (res.ok) { game.sfx.play('gather'); buildFurniture(); }
      return;
    }
    if (t.type === 'spot') {
      const k = t.spot.kind, mine = atHomeTown() && s && t.spot.slot === s.slot, owner = bySlot.get(t.spot.slot);
      if (k === 'station' || k === 'seedshop' || k === 'market' || k === 'notice' || k === 'tram' || k === 'project') return ui.open(k);
      if (k === 'xmas_tree') return ui.open('xmas');
      if (k === 'nest') return pets.use(t.spot, mine, owner);
      if (k === 'bell') return party.ring();
      if (k === 'workbench') return ui.open('craft', { by: 'wood' });
      if (k === 'loom') return ui.open('craft', { by: 'tailor' });
      if (k === 'stall') return ui.open('stall', { slot: t.spot.slot });
      if (k === 'guestbook') return ui.open('guestbook', { uid: (view.home && view.home.uid) || myUid() });
      if (k === 'well') return ui.toast(project && (project.done || []).includes('fountain') ? '喷泉哗哗地响' : '井水清清的', 'info');
      /* 没人住的：在自己城里而且能发邀请，就打开“请朋友来住”；不然只说一句还空着 */
      const vacant = (msg) => (atHomeTown() && canInvite() ? ui.open('invite') : ui.toast(msg, 'info'));
      if (k === 'stove') return mine ? ui.open('cook') : ui.toast(owner ? owner.name + '家的灶台' : '空房子的灶台，还没人用', 'info');
      if (k === 'door') { if (mine) return travel({ to: 'home' }); if (owner) return travel({ to: 'home', uid: owner.uid }); return vacant('这间还空着，等新邻居'); }
      if (k === 'sign') return mine ? ui.toast('这是你的地', 'info') : owner ? ui.toast(owner.name + '的地', 'info') : vacant('这块地还空着');
      if (k === 'mailbox') return mine ? (ui.mail ? ui.mail() : ui.letter ? ui.letter() : ui.open('letter')) : owner ? ui.toast('这是' + owner.name + '家的信箱', 'info') : vacant('这个信箱还空着');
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
    if (cur === scenes.home) buildFurniture();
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
    return !!path;
  }
  const exitAt = (x, y) => cur.map.exits.find((e) => x >= e.x0 && x <= e.x1 && y >= e.y0 && y <= e.y1) || null;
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
  /* 走到出口上了 */
  function takeExit(ex) {
    const s = game.state;
    if (cur.map.id === 'home') {
      /* 出门：回到这间房子在城里的门口 */
      const plot = scenes.town.map.plots[(view.home && view.home.slot) || 0];
      view.home = null; game.sfx.play('door');
      return switchScene('town', { x: plot.door.x, y: plot.door.y + 6 }, 'down');
    }
    const pushBack = (msg) => { game.ui.toast(msg, 'info'); const b = ex.back || { x: player.x - DIRV[ex.dir][0] * 20, y: player.y - DIRV[ex.dir][1] * 20 }; player.x = b.x; player.y = b.y; path = null; pending = null; };
    if (ex.need && inv(ex.need) < 1) return pushBack('要有' + itemName(ex.need) + '才进得去，找锻造师做一个');
    if (cur.map.id === 'town' && view.visiting && WILD_LEVEL[ex.to]) return pushBack('别人镇的野外不让进');
    return switchScene(ex.to, ex.spawn, ex.dir);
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
  function updatePlayer(dt) {
    const frozen = game.paused || switching || player.lock > 0 || player.anim === 'hold';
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
      const len = Math.hypot(ax, ay), fast = input.shift(), times = fast ? RUN[shoe] : 1, step = Math.min(most, MOVE.walk * times * dt);
      const moved = tryMove((ax / len) * step, (ay / len) * step);
      player.dir = Math.abs(ax) > Math.abs(ay) + 0.01 ? (ax > 0 ? 'right' : 'left') : Math.abs(ay) > 0.01 ? (ay > 0 ? 'down' : 'up') : player.dir;
      player.moving = moved;
      setDash(moved && fast); player.rate = rateOf(times);
      if (moved && stride(player, dt)) { game.sfx.play('step'); if (fast) kick(player, shoe); }
      if (!moved && path) { path = null; pending = null; }
    } else { player.moving = false; setDash(false); }
    player.update(dt);

    if (frozen) {
      /* 挥剑那一下动不了，这时候再按就记下来，收刀马上接下一刀 */
      if (combat.active() && player.lock > 0 && (input.pressed('KeyE') || input.pressed('Space') || input.pressed('Enter'))) combat.queue();
      return;
    }
    const ex = exitAt(player.x, player.y); if (ex) { takeExit(ex); return; }
    /* 目标：鼠标悬着的优先，其次是面前的 */
    target = null;
    const ptr = input.pointer;
    if (ptr.inside && !ptr.touch) { const w = gfx.toWorld(ptr.x, ptr.y); const t = pointTarget(w.x, w.y); if (t && inReach(t)) target = t; }
    if (!target) { const t = probeTarget(); if (t) target = t; }
    const cellKey = (t) => (t.type === 'cell' || t.type === 'helpcell' ? t.type + t.x + ',' + t.y : null);
    if (input.pressed('KeyE') || input.pressed('Space') || input.pressed('Enter')) {
      /* 野外：对着怪、面前什么都没有、或者面前的东西还没长出来，就挥一下（谁都能拿木棍挥） */
      if (combat.active() && (!target || target.type === 'mob' || (target.type === 'node' && target.node.ready === false))) combat.swing();
      else if (target) { use(target); lastUsed = cellKey(target); }
    }
    /* 按住交互键对着怪：一刀接一刀 */
    else if ((input.held('KeyE') || input.held('Space')) && target && target.type === 'mob') combat.swing();
    /* 按住交互键一路走过去：换到新的一格、而且那格有活可干，就自动干（一排锄地、浇水不用连按） */
    else if ((input.held('KeyE') || input.held('Space')) && target && cellKey(target) && player.lock <= 0) {
      const key = cellKey(target);
      if (key !== lastUsed) { const hh = hint(); if (hh && hh.can) { use(target); lastUsed = key; } }
    }
    for (const tap of input.takeTaps()) {
      const w = gfx.toWorld(tap.x, tap.y), t = pointTarget(w.x, w.y);
      if (t && inReach(t)) { path = null; pending = null; use(t); }
      else if (t) { if (!setPath(t.wx, t.wy + (t.type === 'spot' ? 10 : 6), t)) game.ui.toast('走不过去', 'info'); }
      else setPath(w.x, w.y + 2, null);
    }
  }

  /* ---------------- 画 ---------------- */
  function camera() { const k = combat.shake(), l = party.lean() || { y: 0 }; gfx.lookAt(player.x + k.x, player.y - 12 + k.y + l.y, { w: cur.pxW, h: cur.pxH }); }
  /* 戴着特别高的帽子：头顶的表情、名字往上让 */
  const tall = (f) => (f ? Math.max(0, f.h - 32) : 0);
  function drawActor(a, tier, swing) {
    const h = held.pose(a, tier, swing), f = h ? h.frame : a.frame();
    const sh = art.has('shadow') ? art.frame('shadow') : null;
    if (sh) soft.add(sh, a.x, a.y, Z.shadow, { alpha: 1 });
    if (f) dyn.add(f, a.x, a.y, zOf(a.y), { flipX: a.dir === 'left' });
    else dyn.add(art.frame('ph'), a.x, a.y, zOf(a.y));
    if (h) held.draw(dyn, a, h);
    if (a.emote && art.has(a.emote)) dyn.add(art.frame(a.emote), a.x, a.y - 30 - tall(f) + Math.round(Math.sin(time * 6) * 1), Z.fx);
  }
  function draw() {
    cur.animateWater(time);
    dyn.begin(); soft.begin();
    /* 水面上会动的小东西，和会动的建筑（喷泉） */
    for (const p of cur.animProps) {
      const a = art.anim(p.frame); let f;
      if (a) f = art.frame(a.frames[Math.floor(time * (a.fps || 3) + p.x * 0.07) % a.frames.length]); else f = art.frame(p.frame);
      dyn.add(f, p.x, p.y, Z.ground);
    }
    /* 画出来的人只有两种：别的真人玩家，和自己 */
    for (const p of peers.values()) if (p.actor) drawActor(p.actor, WILD_LEVEL[cur.map.id] ? p.tier : null, p.swing);
    if (!combat.hidePlayer()) drawActor(player, combat.weapon(), combat.swinging());   /* 挨打以后闪一秒 */
    xm.draw(dyn, cur, furn);
    pets.draw(dyn, soft); party.draw(dyn, soft); letters.draw(dyn);
    guide.draw(dyn, soft);
    lvup.draw(dyn, soft, player);
    mobLayer.begin(); combat.draw(dyn, mobLayer); mobLayer.end();
    /* 光标：对着的那一格 / 那个东西 */
    if (target && !game.paused && (art.has('cursor_tile_0') || art.has('cursor_tile'))) {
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
    deco.draw(cur, player, hourNow());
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
      for (const [uid, p] of peers) if (p.actor) put('p:' + uid, p.actor.name, p.actor.x, p.actor.y - 31 - tall(p.actor.frame()), PEER_LABEL_FAR, 'nm');
      /* 广场：有人租了的摊位，把摊主的名字标在棚子上头（自己的写“我的摊位”） */
      if (cur === scenes.plaza) for (const st of cur.map.stalls) {
        const s = stalls.find((x) => x.slot === st.slot && x.uid); if (!s) continue;
        put('stall:' + st.slot, s.mine ? '我的摊位' : short(s.name || '邻居', 6) + '的摊位', st.x, st.y - 35, STALL_LABEL_FAR, s.mine ? 'nm stall me' : 'nm stall');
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
    if (!hitStop) updatePlayer(dt);
    combat.update(dt, game.paused || switching);
    for (const p of peers.values()) peerUpdate(p, dt);
    xm.tick(dt, cur, [player, ...[...peers.values()].map((p) => p.actor)], furn);
    pets.tick(dt); party.tick(dt, game.paused || switching);
    guide.hush(party.playing());         /* 敲钟玩一局的时候：地上的光带、牌子先收着 */
    guide.tick(dt);
    lvup.tick(dt, game.paused || switching);
    for (const e of effects) e.t += dt;
    /* 自己地里熟了的，隔一会儿闪一下，提醒该收了 */
    ripeT += dt; if (ripeT > 0.7) { ripeT = 0; if (ripe.length && cur === scenes.town && art.anim('sparkle')) { const r = ripe[(Math.random() * ripe.length) | 0]; effects.push({ anim: 'sparkle', x: r[0] + ((Math.random() * 7) | 0) - 3, y: r[1] + ((Math.random() * 6) | 0), t: 0 }); } }
    farmTick += dt; if (farmTick > 2) { farmTick = 0; farmDirty = true; syncNodes(false); }
    if (farmDirty && cur === scenes.town) buildFarm();
    membersT += dt; if (membersT > 45) { membersT = 0; if (cur === scenes.town) refreshMembers(); }
    /* 摊位、工程进度、被采走的节点：隔一阵问一次 */
    pollT += dt; if (pollT > 25) { pollT = 0; if (!game.paused && cur.map.id !== 'home') refreshScene(); }
    tintT += dt; if (tintT > 20) { tintT = 0; applyTint(); }
    musicT += dt; if (musicT > 1.5 && musicOn) { musicT = 0; music.update({ scene: cur && cur.map.id, hour: game.ui && game.ui.story && game.ui.story.playing() ? 23 : hourNow() }); }
    presenceT += dt; if (presenceT > 0.13) { presenceT = 0; try { B().presence.update(myPos()); } catch (e) { /* 没有就算了 */ } }
    camera(); deco.tick(dt, cur); draw();
    if (!hitStop) input.endFrame();
    requestAnimationFrame(frame);
  }
  /* 在野外被打晕：体力掉一半（规则里算），醒来在城门口 */
  async function faintBack() {
    const before = game.state ? rules.staminaNow(game.state, game.now()) : 0;
    const res = await game.act({ type: 'faint', quiet: true });
    const lost = res && res.ok ? Math.max(0, before - rules.staminaNow(game.state, game.now())) : 0;
    const gate = (scenes.wild.map.exits.find((e) => e.to === 'town') || {}).spawn;
    view.home = null;
    if (view.visiting) { view.town = game.state ? game.state.town : view.town; view.visiting = false; await refreshMembers(); }
    await switchScene('town', gate, 'down');
    game.ui.toast('你被打晕了，醒来已经在镇门口' + (lost ? '，体力少了 ' + lost + ' 点' : '') + '。东西一样没丢', 'info');
  }
  /* 报给别人的：我站在哪儿、朝哪边、在干什么、头顶冒着什么表情（emoteAt = 这个表情是什么时候冒出来的）、手上拿着哪一档剑（w）、挥到第几下了（s） */
  function myPos() {
    if (player.emoteN !== emoteN) { emoteN = player.emoteN; emoteAt = game.now(); }
    const emote = player.emote && EMOTE_RE.test(player.emote) ? player.emote : '';
    return { x: Math.round(player.x), y: Math.round(player.y), dir: player.dir, anim: player.anim, emote, emoteAt, w: tierNo(combat.weapon()), s: combat.swings() % 1000, shoe, run: dash ? 1 : 0, pet: pets.tag() };
  }
  /* 别的真人玩家：位置是隔一会儿才来一次的，这里平滑一下 */
  function peerUpdate(p, dt) {
    const a = p.actor; if (!a) return;
    const dx = p.tx - a.x, dy = p.ty - a.y, d = Math.hypot(dx, dy);
    if (d > PEER_SNAP) { a.x = p.tx; a.y = p.ty; } else if (d > 0.5) { const s = Math.min(d, p.v * dt); a.x += (dx / d) * s; a.y += (dy / d) * s; }
    /* 走到了、下一次位置还没来：腿先别停，免得一顿一顿的 */
    p.still = d > 1 ? 0 : p.still + dt;
    a.moving = p.still < 0.16;
    if (a.moving && p.run && stride(a, dt) && Math.abs(a.x - player.x) < 320 && Math.abs(a.y - player.y) < 220) kick(a, p.shoe);
    a.update(dt);
    if (p.swing && (p.swing.t += dt) > SWING_SHOW) p.swing = null;
  }
  /* presence 给的是“现在和我在同一个地方的真人”。别人发来的东西一律不信：坐标收进地图里，方向、表情只认认识的，名字只当文字用。 */
  function wirePresence() {
    const clamp = (v, hi, d) => (Number.isFinite(v) ? Math.max(0, Math.min(hi, v)) : d);
    try {
      B().presence.onPeers((map) => {
        if (!map || typeof map.entries !== 'function') return;
        const now = game.now(), W = cur ? cur.pxW : 1e4, H = cur ? cur.pxH : 1e4;
        for (const [uid, v] of map) {
          if (!v || uid === myUid()) continue;
          let p = peers.get(uid);
          const x = clamp(v.x, W, p ? p.tx : 0), y = clamp(v.y, H, p ? p.ty : 0);
          const name = typeof v.name === 'string' ? [...v.name].slice(0, 16).join('') : '';
          const emote = typeof v.emote === 'string' && EMOTE_RE.test(v.emote) && art.has(v.emote) ? v.emote : '';
          const at = Number.isFinite(v.emoteAt) && v.emoteAt > 0 ? v.emoteAt : 0;
          const fresh = at > 0 && Math.abs(now - at) < EMOTE_FRESH_MS;
          const tier = Number.isInteger(v.shoe) && v.shoe > 0 && v.shoe < RUN.length ? v.shoe : 0, run = v.run === 1, look = { ...v.look, shoe: tier };
          if (!p) {
            p = { actor: new Actor(factory, look, name), tx: x, ty: y, emoteAt: 0, lookT: time, v: MOVE.walk, gap: 0.25, seen: time, still: 1, run, shoe: tier };
            p.actor.x = x; p.actor.y = y; peers.set(uid, p);
          } else if (time - p.lookT > 5 && factory.lookKey(look) !== factory.lookKey(p.actor.look)) { p.actor.setLook(look); p.lookT = time; }   /* 换了衣服、换了鞋（隔几秒才认一次） */
          /* 追过去多快：打算“这段路正好在下一次来的时候走完”。多久来一次，记最近比较慢的那次（网一阵快一阵慢时，宁可晚一点点也别走走停停）；
             两次之间没挪多远，是他刚才站着，不是网慢，不算。至少有他平时七成五的速度，最多 340 */
          if (x !== p.tx || y !== p.ty) {
            const his = MOVE.walk * (run ? RUN[tier] : 1), gap = Math.min(2.5, time - p.seen); p.seen = time;
            if (Math.hypot(x - p.tx, y - p.ty) > his * gap * 0.6) p.gap = Math.max(0.2, gap, p.gap + (gap - p.gap) * 0.07);
            p.v = Math.min(340, Math.max(his * 0.75, Math.hypot(x - p.actor.x, y - p.actor.y) / p.gap));
          }
          p.pet = typeof v.pet === 'string' ? v.pet : '';
          p.run = run; p.shoe = tier; p.actor.rate = rateOf(run ? RUN[tier] : 1);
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
        for (const uid of [...peers.keys()]) if (!map.has(uid)) peers.delete(uid);
      });
    } catch (e) { /* 这个后端没有 presence */ }
  }

  function start() {
    if (running) return; running = true; last = performance.now();
    requestAnimationFrame(frame);
  }

  /* 每次打开都从自己家地门口开始（不记上次站在哪儿）。startScene 不是 'town' 只有本机调试时才会有 */
  enter(BUILDERS[startScene] && startScene !== 'home' ? startScene : 'town');
  const plot = myPlot();
  if (plot && cur === scenes.town) { player.x = plot.gate.x; player.y = plot.gate.y + 12; player.dir = 'down'; }
  wirePresence();
  await refreshMembers();
  buildFarm(); camera(); applyTint(); draw();
  return world;
}
