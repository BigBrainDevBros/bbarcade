/* 世界：把地图画出来，让人能在里面走、种地、采东西、串门、逛广场、布置自己的家。
   对外（见 ARCHITECTURE.md 和 V2_SPEC.md）：
     game.world.scene / .player / .toScreen(tx, ty) / .hint() / .charSprite() / .charAnims()
     game.world.travel({ to: 'plaza' | 'town' | 'home' | 'back', town?, uid? })
     game.world.view   现在看的是哪座城、谁的家
     game.world.refresh()  界面做了会改变场景的事（租摊位、捐工程…）以后叫一声 */
import { createGfx, loadAtlas, createArt, Layer, TILE, Z, zOf } from '../engine/gfx.js';
import { createInput } from '../engine/input.js';
import { buildTown, buildWild, buildWild2, buildWild3, buildPlaza, buildHome, NODE_EMPTY, PLOT_W, PLOT_H, HOME_W, HOME_H, HOME_ORIGIN } from './maps.js';
import { Scene } from './scene.js';
import { createDeco } from './deco.js';
import { createCharFactory, Actor } from './chars.js';
import { createCombat } from './combat.js';
import { createMusic } from '../engine/music.js';

const SPEED = 74;                       /* 主角每秒走多少像素（约 4.6 格） */
const NPC_SPEED = 36;
const REACH = 30;                       /* 离目标多近才够得着 */
const DIRV = { left: [-1, 0], right: [1, 0], up: [0, -1], down: [0, 1] };
const HALF = 4, FEET = 4;               /* 脚下碰撞盒：宽 8、高 4 */
const BUILDERS = { town: buildTown, wild: buildWild, wild2: buildWild2, wild3: buildWild3, plaza: buildPlaza, home: buildHome };
const WILD_LEVEL = { wild: 1, wild2: 2, wild3: 3 };
const NODE_VERB = { copper: '挖铜矿', iron: '挖铁矿', gold: '挖金矿', tree: '砍柴', rock: '捡石头', bush: '摘野莓', mushroom: '采蘑菇', herb: '挖野菜', flower: '摘花', grass: '割草', hardwood: '砍硬木', amber: '敲琥珀', truffle: '挖松露', honey: '取蜂蜜', silk: '摘蚕茧', dye: '摘染料花', lingzhi: '采灵芝', goldwood: '砍金丝木', lotus: '摘雪莲', pearl: '取珍珠' };
const sleep = (ms) => new Promise((ok) => setTimeout(ok, ms));

export async function createWorld(game, { canvas, scene: startScene = 'town' }) {
  const gfx = createGfx(canvas);
  const input = createInput(canvas);
  const base = new URL('../../assets/', import.meta.url).href;
  const [terrain, props, crops, items, fx, chars, combatArt] = await Promise.all(['terrain', 'props', 'crops', 'items', 'fx', 'chars', 'combat'].map((n) => loadAtlas(base, n)));
  /* combat：矿、怪、剑光（打怪用）。没加载出来时是空的，矿用石头顶着、野外不放怪 */
  const art = createArt([terrain, props, crops, items, fx, combatArt]);
  /* 牌子和节日装饰：运行时画的图集要在搭场景之前准备好 */
  const deco = createDeco(gfx, art, { xmas: !!window.TOWN_XMAS });
  /* 背景音乐（town-config.js 里 TOWN_MUSIC = false 可以只关音乐；静音按钮会把音乐和音效一起关） */
  const musicOn = window.TOWN_MUSIC !== false;
  const music = createMusic(game.sfx, { xmas: !!window.TOWN_XMAS });
  let musicT = 0;
  const factory = createCharFactory(chars);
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
  const player = new Actor(factory, me.look, me.name);
  let path = null, pending = null;      /* 点地面走路的路点；走到以后要做的事 */
  let target = null;                    /* 现在对着的东西 */
  /* 现在看的是哪座城（自己的还是串门）、谁的家 */
  const view = { town: me.town || 'T1', visiting: false, home: null };
  let members = [], bySlot = new Map();
  const npcs = [];                      /* 城里不在线的邻居（游客模式下就是全部邻居） */
  const crowd = [];                     /* 广场上的人：摊主和闲逛的 */
  const peers = new Map();              /* 在线的别的玩家（presence） */
  const effects = [];                   /* 一次性的小特效 */
  const taken = { 2: new Set(), 3: new Set() };   /* 今天已经被采走的二、三级节点 */
  let stalls = [], project = null, furn = [];
  /* 打怪：怪、挥剑、心。出错只关掉它自己 */
  const combat = createCombat({ game, art, player, effects, scene: () => cur, move: (dx, dy) => tryMove(dx, dy), faint: faintBack });
  let lastUsed = null, saveT = 0, fishAt = null, ripe = [], ripeT = 0, stepT = 0, tintT = 0, time = 0, running = false, farmDirty = true, farmTick = 0, nodeSig = '', presenceT = 0, membersT = 0, pollT = 0, switching = false, refreshT = null;

  const myUid = () => game.state && game.state.uid;
  const inv = (id) => (game.state && game.state.inv && game.state.inv[id]) || 0;
  const itemName = (id) => { const it = (game.content.ITEMS || {})[id]; return (it && it.name) || id; };
  const atHomeTown = () => !view.visiting;

  const world = {
    gfx, art, input, scenes, player, npcs, peers, crowd, view, sceneOf,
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
    if (t.type === 'npc') return { text: '和' + t.npc.actor.name + '打招呼', can: true };
    if (t.type === 'mob') return combat.hint(t.mob);
    if (t.type === 'water') return { text: '钓鱼', can: game.tool === 'rod' };
    if (t.type === 'floor') return { text: '摆在这儿', can: true };
    if (t.type === 'furn') {
      const mine = view.home && view.home.mine;
      if (t.item.id === 'f_wardrobe') return mine ? { text: '换衣服', can: true } : { text: '衣柜', can: false };
      if (t.item.id === 'f_bed') return { text: '床', can: false };
      return mine ? { text: '收起' + itemName(t.item.id), can: true } : { text: itemName(t.item.id), can: false };
    }
    if (t.type === 'spot') {
      const k = t.spot.kind, mine = atHomeTown() && t.spot.slot === s.slot, owner = bySlot.get(t.spot.slot);
      const plain = { station: '收购站', seedshop: '种子铺', market: '交易行', notice: '留言板', tram: '电车站', well: '水井', workbench: '锻造台', loom: '裁缝台', project: '小城工程', guestbook: '留言本' }[k];
      if (plain) return { text: plain, can: true };
      if (k === 'stall') { const st = stalls.find((x) => x.slot === t.spot.slot); return st && st.uid ? { text: (st.mine ? '我' : st.name) + '的摊位', can: true } : { text: '空摊位 · 可以租', can: true }; }
      if (k === 'stove') return mine ? { text: '做饭', can: true } : { text: (owner ? owner.name : '别人') + '家的灶台', can: false };
      if (k === 'door') return mine ? { text: '回家', can: true } : owner ? { text: '去' + owner.name + '家看看', can: true } : { text: '空房子', can: false };
      if (k === 'sign') return { text: mine ? '我的地' : owner ? owner.name + '的地' : '空地', can: false };
      if (k === 'mailbox') return mine ? { text: '看看信箱', can: true } : { text: (owner ? owner.name + '家' : '空房子') + '的信箱', can: false };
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
    combat.enter(cur.map);
    try { const b = B(); b.presence.leave(); b.presence.join(presenceKey(name), { name: player.name, look: player.look }); } catch (e) { /* 游客模式没有 */ }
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

  /* ---------------- 同城的人 ---------------- */
  async function refreshMembers() {
    const b = B();
    members = await ask(() => (view.visiting ? b.town.members(view.town) : b.town.members()), []);
    bySlot = new Map(); for (const m of members) bySlot.set(m.slot, m);
    deco.setHomes(scenes.town, bySlot, game.state && game.state.slot, atHomeTown());
    /* 不在线的邻居由这里演（在线的走 presence）。按 uid 对齐，别每次重建让人瞬移。 */
    const want = members.filter((m) => m.uid !== myUid());
    for (let i = npcs.length - 1; i >= 0; i--) if (!want.find((m) => m.uid === npcs[i].uid)) npcs.splice(i, 1);
    for (const m of want) {
      let n = npcs.find((k) => k.uid === m.uid);
      if (!n) { n = makeNpc(m); npcs.push(n); }
      else if (factory.lookKey(m.look) !== factory.lookKey(n.actor.look)) n.actor.setLook(m.look);
      n.member = m; n.actor.name = m.name;
    }
    farmDirty = true;
  }
  function seeded(str) { let s = [...String(str)].reduce((a, c) => (a * 31 + c.charCodeAt(0)) >>> 0, 7); return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; }; }
  function makeNpc(m) {
    const town = scenes.town, plot = town.map.plots[m.slot] || town.map.plots[0];
    const a = new Actor(factory, m.look, m.name), rnd = seeded(m.uid);
    /* 一开始都在自己地里 */
    a.x = (plot.farm.x + 1 + rnd() * (PLOT_W - 2)) * TILE; a.y = (plot.farm.y + 1 + rnd() * (PLOT_H - 2)) * TILE; a.dir = ['down', 'left', 'right', 'up'][(rnd() * 4) | 0];
    return { uid: m.uid, member: m, actor: a, plot, rnd, wait: rnd() * 5, path: null, work: 0, scene: town };
  }
  function npcThink(n) {
    const sc = n.scene, r = n.rnd();
    let goal;
    if (sc === scenes.town) {
      const plot = n.plot;
      if (r < 0.42) { goal = { x: (plot.farm.x + n.rnd() * PLOT_W) * TILE, y: (plot.farm.y + 0.6 + n.rnd() * (PLOT_H - 0.6)) * TILE }; n.work = 2 + n.rnd() * 4; }
      else if (r < 0.7) { const spots = sc.map.spots.filter((s) => ['station', 'seedshop', 'market', 'notice', 'well', 'workbench', 'loom'].includes(s.kind)); const s = spots[(n.rnd() * spots.length) | 0]; goal = { x: s.x + (n.rnd() - 0.5) * 30, y: s.y + 10 + n.rnd() * 14 }; n.work = 0; }
      else if (r < 0.88) { goal = { x: (18 + n.rnd() * 20) * TILE, y: (24 + n.rnd() * 7) * TILE }; n.work = 0; }
      else { const other = sc.map.plots[(n.rnd() * sc.map.plots.length) | 0]; goal = { x: other.gate.x + (n.rnd() - 0.5) * 20, y: other.gate.y + 14 }; n.work = 0; }
    } else {
      /* 广场上闲逛的人：在摊位、大厅、雕像之间转 */
      const spots = sc.map.spots; const s = spots[(n.rnd() * spots.length) | 0];
      goal = r < 0.75 ? { x: s.x + (n.rnd() - 0.5) * 34, y: s.y + 12 + n.rnd() * 16 } : { x: (10 + n.rnd() * 30) * TILE, y: (14 + n.rnd() * 16) * TILE };
      n.work = 0;
    }
    n.path = sc.findPath(n.actor.x, n.actor.y, goal.x, goal.y, 2500);
    if (!n.path) n.wait = 1 + n.rnd() * 2;
  }
  function npcUpdate(n, dt) {
    const a = n.actor;
    if (n.fixed) { a.moving = false; a.update(dt); return; }
    if (n.path && n.path.length) {
      const p = n.path[0], dx = p.x - a.x, dy = p.y - a.y, d = Math.hypot(dx, dy), step = NPC_SPEED * dt;
      if (d <= step) { a.x = p.x; a.y = p.y; n.path.shift(); }
      else { a.x += (dx / d) * step; a.y += (dy / d) * step; a.dir = Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? 'right' : 'left') : dy > 0 ? 'down' : 'up'; }
      a.moving = true;
      if (!n.path.length) { n.path = null; n.wait = (n.work || 0) + 1.5 + n.rnd() * 5; if (n.work) { a.dir = 'down'; } else if (n.rnd() < 0.25) a.say(['emote_note', 'emote_heart', 'emote_zzz'][(n.rnd() * 3) | 0], 2); }
    } else {
      a.moving = false; n.wait -= dt;
      if (n.work > 0) { n.work -= dt; if (a.lock <= 0 && n.rnd() < dt * 0.9) a.play('use', 360); }
      if (n.wait <= 0) npcThink(n);
    }
    a.update(dt);
  }
  const actorsHere = () => (cur === scenes.town ? npcs : cur === scenes.plaza ? crowd : []);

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
      cur.setExtra(extra);
    } else if (id === 'plaza') {
      stalls = await ask(() => B().stalls.list(), []);
      if (cur !== here) return;
      const extra = [];
      for (const st of cur.map.stalls) {
        const s = stalls.find((x) => x.slot === st.slot && x.uid);
        extra.push({ frame: s ? 'stall_' + 'abc'[st.slot % 3] : 'stall_empty', x: st.x, y: st.y, foot: [30, 10] });
      }
      cur.setExtra(extra);
      buildCrowd();
    } else if (id === 'home') {
      buildFurniture();
    } else if (WILD_LEVEL[id] > 1) {
      const lv = WILD_LEVEL[id];
      const list = await ask(() => B().wild.taken(lv), []);
      taken[lv] = new Set(list);
      syncNodes(true);
    }
  }
  /* 广场上的人：每个有主的摊位后面站着摊主，再加几个闲逛的 */
  async function buildCrowd() {
    const plaza = scenes.plaza; crowd.length = 0;
    for (const st of plaza.map.stalls) {
      const s = stalls.find((x) => x.slot === st.slot && x.uid); if (!s || s.uid === myUid()) continue;
      const a = new Actor(factory, s.look, s.name); a.x = st.x + 24; a.y = st.y + 3; a.dir = 'down'; /* 摊主站在摊位右手边招呼客人 */
      crowd.push({ uid: 'stall:' + s.uid, actor: a, fixed: true, rnd: seeded(s.uid), scene: plaza, stall: st.slot });
    }
    const towns = await ask(() => B().town.list(), []);
    const other = towns.find((t) => !t.mine);
    const walkers = other ? await ask(() => B().town.members(other.id), []) : [];
    for (const m of walkers.slice(0, 7)) {
      if (m.uid === myUid() || crowd.find((c) => c.uid === 'stall:' + m.uid)) continue;
      const a = new Actor(factory, m.look, m.name), rnd = seeded(m.uid + 'p');
      a.x = (12 + rnd() * 26) * TILE; a.y = (15 + rnd() * 14) * TILE;
      crowd.push({ uid: 'walk:' + m.uid, actor: a, rnd, wait: rnd() * 4, path: null, work: 0, scene: plaza });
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
      const p = { frame: it.id, x, y, flat: !!m.flat, nofoot: !!m.wall || !!m.flat, foot: [w * TILE - 4, Math.min(10, h * TILE - 4)] };
      extra.push(p);
      furn.push({ i, item: it, meta: m, x, y: m.wall ? y + 10 : y - (m.flat ? h * TILE / 2 : 4) });
    });
    home.setExtra(extra);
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
    if (cur !== scenes.home || !view.home || !view.home.mine || !game.tool.startsWith('f_')) return null;
    const x = Math.floor(wx / TILE) - HOME_ORIGIN.x, y = Math.floor(wy / TILE) - HOME_ORIGIN.y, m = furnMeta(game.tool);
    if (m.wall) { if (x < 0 || x >= HOME_W || y > 0) return null; return { type: 'floor', x, y: 0, wx: (HOME_ORIGIN.x + x) * TILE + 8, wy: TILE + 8 }; }
    if (x < 0 || y < 0 || x >= HOME_W || y >= HOME_H) return null;
    return { type: 'floor', x, y, wx: (HOME_ORIGIN.x + x) * TILE + 8, wy: (HOME_ORIGIN.y + y) * TILE + 8 };
  }
  function thingAt(wx, wy, slack) {
    let best = null, bd = 1e9;
    for (const sp of cur.map.spots) { const d = Math.hypot(sp.x - wx, sp.y - wy); if (d < sp.r + slack && d < bd) { bd = d; best = { type: 'spot', spot: sp, wx: sp.x, wy: sp.y }; } }
    for (const n of cur.map.nodes) { const d = Math.hypot(n.x - wx, n.y - 6 - wy); if (d < 13 + slack && d < bd) { bd = d; best = { type: 'node', node: n, wx: n.x, wy: n.y - 2 }; } }
    /* 邻居、广场上的人：能打招呼 */
    for (const n of actorsHere()) { if (n.fixed) continue; const d = Math.hypot(n.actor.x - wx, n.actor.y - 10 - wy); if (d < 11 + slack && d < bd) { bd = d; best = { type: 'npc', npc: n, wx: n.actor.x, wy: n.actor.y - 6 }; } }
    if (cur === scenes.home) for (const f of furn) { const d = Math.hypot(f.x - wx, f.y - wy); if (d < 12 + slack + (f.meta.w > 1 ? 6 : 0) && d < bd) { bd = d; best = { type: 'furn', i: f.i, item: f.item, wx: f.x, wy: f.y }; } }
    return best;
  }
  function waterAt(wx, wy) {
    const tx = Math.floor(wx / TILE), ty = Math.floor(wy / TILE);
    if (cur.map.indoor || !cur.isWater(tx, ty)) return null;
    return { type: 'water', spot: cur.map.fishZone ? cur.map.fishZone(ty) : 'river', wx: tx * TILE + 8, wy: ty * TILE + 8 };
  }
  /* 怪当目标：位置跟着怪走 */
  const mobTarget = (m) => (m ? { type: 'mob', mob: m, get wx() { return m.x; }, get wy() { return m.y - 5; } } : null);
  /* 键盘：看面前那一格 / 面前的东西（野外面前有怪就先对着怪） */
  function probeTarget() {
    const mob = mobTarget(combat.mobAhead()); if (mob) return mob;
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
    return cellAt(wx, wy) || floorAt(wx, wy) || thingAt(wx, wy, 6) || thingAt(wx, wy + 14, 4) || (game.tool === 'rod' ? waterAt(wx, wy) : null);
  }
  const inReach = (t) => Math.hypot(t.wx - player.x, t.wy - (player.y - 3)) <= (t.type === 'water' ? REACH + 16 : t.type === 'floor' ? REACH + 8 : t.type === 'mob' ? REACH - 4 : REACH);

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
      else if (tool === 'hoe') { if (!v.tilled) action = { type: 'till', x: t.x, y: t.y }; else if (!v.crop) return ui.toast('这格已经锄过了，可以播种', 'info'); else return; }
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
    if (t.type === 'npc') return greet(t.npc);
    if (t.type === 'mob') return combat.attack(t.mob);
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
      if (k === 'workbench') return ui.open('craft', { by: 'wood' });
      if (k === 'loom') return ui.open('craft', { by: 'tailor' });
      if (k === 'stall') return ui.open('stall', { slot: t.spot.slot });
      if (k === 'guestbook') return ui.open('guestbook', { uid: (view.home && view.home.uid) || myUid() });
      if (k === 'well') return ui.toast(project && (project.done || []).includes('fountain') ? '喷泉哗哗地响' : '井水清清的', 'info');
      if (k === 'stove') return mine ? ui.open('cook') : ui.toast((owner ? owner.name : '别人') + '家的灶台', 'info');
      if (k === 'door') { if (mine) return travel({ to: 'home' }); if (owner) return travel({ to: 'home', uid: owner.uid }); return ui.toast('这间还空着，等新邻居', 'info'); }
      if (k === 'sign') return ui.toast(mine ? '这是你的地' : owner ? owner.name + '的地' : '这块地还空着', 'info');
      if (k === 'mailbox') return mine ? (ui.letter ? ui.letter() : ui.open('letter')) : ui.toast(owner ? '这是' + owner.name + '家的信箱' : '这个信箱还空着', 'info');
    }
  }
  /* 和邻居打招呼：对方停下来转向你，说一句应景的话 */
  const HELLO = {
    any: ['今天天气真好。', '吃了吗？', '你家的地打理得不错嘛。', '交易行里有便宜货，去看看。', '收购站的价钱太低了，我都挂交易行。', '坐电车去广场逛逛吧，摊位上东西多。', '野外的蘑菇今天长出来了吗？', '钓鱼要等鱼漂沉下去再收竿，别急。', '饿了就吃点东西，能补体力。', '二级野外的东西每天就那么多，得赶早。', '没有的东西别硬撑，找会做的人买。'],
    spring: ['春天种土豆正好。', '白菜冬春都能种，我种了一片。'], summer: ['夏天的番茄收了还会再长，划算。', '玉米长得慢，但是值钱。'],
    autumn: ['秋天该种南瓜了，就是要等半天。', '棉花留着，裁缝收。'], winter: ['冬天能种的不多，萝卜顶着吧。', '天冷了，多喝点鱼汤。'],
    night: ['这么晚还不睡？', '晚上钓鱼安静。'], morning: ['早啊！', '一早起来先浇水。'],
    plaza: ['这儿比城里热闹多了。', '租个摊位卖东西不收手续费。', '我是坐电车从别的城过来的。', '大厅里什么都查得到。'],
  };
  function greet(n) {
    const a = n.actor, dx = player.x - a.x, dy = player.y - a.y;
    a.dir = Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? 'right' : 'left') : dy > 0 ? 'down' : 'up';
    n.path = null; n.wait = 3.5; n.work = 0; a.moving = false;
    const h = hourNow(); let pool = cur === scenes.plaza ? HELLO.plaza.concat(HELLO.any.slice(0, 4)) : HELLO.any.concat(HELLO[rules.time ? rules.time.season(game.now()) : 'spring'] || []);
    if (h >= 21 || h < 5) pool = pool.concat(HELLO.night); else if (h < 9) pool = pool.concat(HELLO.morning);
    n.said = ((n.said == null ? Math.floor(Math.random() * pool.length) : n.said + 1 + Math.floor(Math.random() * 3))) % pool.length;
    a.say(['emote_note', 'emote_heart', 'emote_exclaim'][n.said % 3], 2.2); player.say('emote_note', 1.4);
    game.sfx.play('open');
    game.ui.toast(a.name + '：' + pool[n.said], 'info');
  }
  function spark(kind, wx, wy) {
    const name = kind === 'water' ? 'drop' : kind === 'till' || kind === 'plant' ? 'dust' : 'sparkle';
    if (art.anim(name)) effects.push({ anim: name, x: wx, y: wy, t: 0 });
  }
  /* 收到东西时在头顶飘字 */
  game.on('events', (list) => {
    if (!game.ui || !game.ui.floatText || !Array.isArray(list)) return;
    let k = 0;
    const SOUND = { till: 'till', plant: 'plant', water: 'water', gather: 'gather', levelup: 'levelup', eat: 'eat', cook: 'cook', craft: 'cook', buy: 'buy', sell: 'coin', market_sold: 'coin' };
    let played = false;
    for (const e of list) {
      if (!played && SOUND[e.type]) { game.sfx.play(SOUND[e.type]); played = true; }
      if (!played && e.type === 'crop') { game.sfx.play('harvest'); played = true; }
      let text = null, kind = 'good';
      if (e.type === 'item' && e.n > 0) text = '+' + e.n + ' ' + itemName(e.id);
      else if (e.type === 'coins' && e.n) { text = (e.n > 0 ? '+' : '') + e.n + ' 铜板'; kind = e.n > 0 ? 'good' : 'info'; }
      else if (e.type === 'levelup') text = '升级了！';
      else if (e.type === 'helped') text = (e.by || '邻居') + '帮你浇了水';
      if (!text) continue;
      const delay = 140 * k++;
      setTimeout(() => game.ui.floatText(text, player.x / TILE, (player.y - 30) / TILE, kind), delay);
    }
    farmDirty = true;
    if (cur === scenes.home) buildFurniture();
  });
  game.on('state', (s) => { farmDirty = true; if (s && factory.lookKey(s.look) !== factory.lookKey(player.look)) player.setLook(s.look); if (s) player.name = s.name; });

  /* ---------------- 走路 ---------------- */
  function setPath(wx, wy, then) {
    const p = cur.findPath(player.x, player.y, wx, wy);
    path = p && p.length ? p : null; pending = path ? then : null;
    return !!path;
  }
  function tryMove(dx, dy) {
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
    if (cur.map.id === 'town' && view.visiting && WILD_LEVEL[ex.to]) return pushBack('别人城的野外不让进');
    return switchScene(ex.to, ex.spawn, ex.dir);
  }
  function updatePlayer(dt) {
    const frozen = game.paused || switching || player.lock > 0 || player.anim === 'hold';
    let ax = 0, ay = 0;
    if (!frozen) {
      const a = input.axis(); ax = a.x; ay = a.y;
      if (ax || ay) { path = null; pending = null; }
      else if (path && path.length) {
        const p = path[0], dx = p.x - player.x, dy = p.y - player.y, d = Math.hypot(dx, dy);
        if (pending && inReach(pending) && path.length <= 2) { path = null; }
        else if (d < 1.5) { path.shift(); }
        else { ax = dx / d; ay = dy / d; }
        if (path && !path.length) path = null;
        if (!path && pending) { const t = pending; pending = null; if (inReach(t)) use(t); }
      }
    }
    if (ax || ay) {
      const len = Math.hypot(ax, ay), step = SPEED * dt;
      const moved = tryMove((ax / len) * step, (ay / len) * step);
      player.dir = Math.abs(ax) > Math.abs(ay) + 0.01 ? (ax > 0 ? 'right' : 'left') : Math.abs(ay) > 0.01 ? (ay > 0 ? 'down' : 'up') : player.dir;
      player.moving = moved;
      if (moved) { stepT += dt; if (stepT > 0.27) { stepT = 0; game.sfx.play('step'); } }
      if (!moved && path) { path = null; pending = null; }
    } else player.moving = false;
    player.update(dt);

    if (frozen) {
      /* 挥剑那一下动不了，这时候再按就记下来，收刀马上接下一刀 */
      if (combat.active() && player.lock > 0 && (input.pressed('KeyE') || input.pressed('Space') || input.pressed('Enter'))) combat.queue();
      return;
    }
    for (const ex of cur.map.exits) if (player.x >= ex.x0 && player.x <= ex.x1 && player.y >= ex.y0 && player.y <= ex.y1) { takeExit(ex); return; }
    /* 目标：鼠标悬着的优先，其次是面前的 */
    target = null;
    const ptr = input.pointer;
    if (ptr.inside && !ptr.touch) { const w = gfx.toWorld(ptr.x, ptr.y); const t = pointTarget(w.x, w.y); if (t && inReach(t)) target = t; }
    if (!target) { const t = probeTarget(); if (t) target = t; }
    const cellKey = (t) => (t.type === 'cell' || t.type === 'helpcell' ? t.type + t.x + ',' + t.y : null);
    if (input.pressed('KeyE') || input.pressed('Space') || input.pressed('Enter')) {
      /* 野外：对着怪、或者面前什么都没有，就挥一下（谁都能拿木棍挥） */
      if (combat.active() && (!target || target.type === 'mob')) combat.swing();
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
  function camera() { const k = combat.shake(); gfx.lookAt(player.x + k.x, player.y - 12 + k.y, { w: cur.pxW, h: cur.pxH }); }
  function drawActor(a) {
    const f = a.frame();
    const sh = art.has('shadow') ? art.frame('shadow') : null;
    if (sh) soft.add(sh, a.x, a.y, Z.shadow, { alpha: 1 });
    if (f) dyn.add(f, a.x, a.y, zOf(a.y), { flipX: a.dir === 'left' });
    else dyn.add(art.frame('ph'), a.x, a.y, zOf(a.y));
    if (a.emote && art.has(a.emote)) dyn.add(art.frame(a.emote), a.x, a.y - 30 + Math.round(Math.sin(time * 6) * 1), Z.fx);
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
    for (const n of actorsHere()) drawActor(n.actor);
    for (const p of peers.values()) if (p.actor) drawActor(p.actor);
    if (!combat.hidePlayer()) drawActor(player);   /* 挨打以后闪一秒 */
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
      dyn.add(art.frame(a.frames[k]), e.x, e.y, Z.fx);
    }
    dyn.end(); soft.end();
    gfx.render();
    drawLabels();
    deco.draw(cur, player, hourNow());
  }

  /* 头顶的名字：只给离得近的人标，免得满屏都是字 */
  const labelBox = document.getElementById('labels'), labelEls = new Map();
  function drawLabels() {
    if (!labelBox) return;
    const seen = new Set();
    const put = (key, a, far) => {
      if (!a.name) return;
      if (Math.hypot(a.x - player.x, a.y - player.y) > (far || 78)) return;
      let el = labelEls.get(key);
      if (!el) { el = document.createElement('div'); el.className = 'nm'; labelBox.appendChild(el); labelEls.set(key, el); }
      if (el.textContent !== a.name) el.textContent = a.name;
      const p = gfx.toScreen(a.x, a.y - 31);
      el.style.transform = 'translate(' + Math.round(p.x) + 'px,' + Math.round(p.y) + 'px) translate(-50%,-100%)';
      seen.add(key);
    };
    if (!game.paused) {
      for (const n of actorsHere()) put(n.uid, n.actor, n.fixed ? 110 : 78);
      for (const [uid, p] of peers) if (p.actor) put(uid, p.actor);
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
    for (const n of actorsHere()) npcUpdate(n, dt);
    for (const p of peers.values()) peerUpdate(p, dt);
    for (const e of effects) e.t += dt;
    /* 自己地里熟了的，隔一会儿闪一下，提醒该收了 */
    ripeT += dt; if (ripeT > 0.7) { ripeT = 0; if (ripe.length && cur === scenes.town && art.anim('sparkle')) { const r = ripe[(Math.random() * ripe.length) | 0]; effects.push({ anim: 'sparkle', x: r[0] + ((Math.random() * 7) | 0) - 3, y: r[1] + ((Math.random() * 6) | 0), t: 0 }); } }
    farmTick += dt; if (farmTick > 2) { farmTick = 0; farmDirty = true; syncNodes(false); }
    if (farmDirty && cur === scenes.town) buildFarm();
    membersT += dt; if (membersT > 45) { membersT = 0; if (cur === scenes.town) refreshMembers(); }
    /* 摊位、工程进度、被采走的节点：隔一阵问一次 */
    pollT += dt; if (pollT > 25) { pollT = 0; if (!game.paused && cur.map.id !== 'home') refreshScene(); }
    tintT += dt; if (tintT > 20) { tintT = 0; applyTint(); }
    musicT += dt; if (musicT > 1.5 && musicOn) { musicT = 0; music.update({ scene: cur && cur.map.id, hour: hourNow() }); }
    saveT += dt; if (saveT > 3) { saveT = 0; savePos(); }
    presenceT += dt; if (presenceT > 0.13) { presenceT = 0; try { B().presence.update({ x: Math.round(player.x), y: Math.round(player.y), dir: player.dir, anim: player.anim }); } catch (e) { /* 没有就算了 */ } }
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
    game.ui.toast('你被打晕了，醒来已经在城门口' + (lost ? '，体力少了 ' + lost + ' 点' : '') + '。东西一样没丢', 'info');
  }
  /* 在线的别的玩家：位置是隔一会儿才来一次的，这里平滑一下 */
  function peerUpdate(p, dt) {
    const a = p.actor; if (!a) return;
    const dx = p.tx - a.x, dy = p.ty - a.y, d = Math.hypot(dx, dy);
    if (d > 120) { a.x = p.tx; a.y = p.ty; } else if (d > 0.5) { const s = Math.min(d, SPEED * 1.15 * dt); a.x += (dx / d) * s; a.y += (dy / d) * s; }
    a.moving = d > 1; a.update(dt);
  }
  function wirePresence() {
    try {
      B().presence.onPeers((map) => {
        for (const [uid, v] of map) {
          if (uid === myUid()) continue;
          let p = peers.get(uid);
          if (!p) { p = { actor: new Actor(factory, v.look, v.name), tx: v.x, ty: v.y }; p.actor.x = v.x; p.actor.y = v.y; peers.set(uid, p); }
          p.tx = v.x; p.ty = v.y; p.actor.dir = v.dir || 'down'; p.actor.name = v.name || '';
          if (v.anim === 'use' && p.actor.anim !== 'use') p.actor.play('use', 300);
          /* 在线的人不再由假邻居演 */
          const i = npcs.findIndex((n) => n.uid === uid); if (i >= 0) npcs.splice(i, 1);
        }
        for (const uid of [...peers.keys()]) if (!map.has(uid)) peers.delete(uid);
      });
    } catch (e) { /* 游客模式没有 presence */ }
  }

  function start() {
    if (running) return; running = true; last = performance.now();
    requestAnimationFrame(frame);
  }

  /* 记住上次站在哪（只是方便，丢了也没关系）。只记自己城里和野外的位置；在广场、别人城、屋里时记电车站 / 家门口。 */
  const POS_KEY = 'town.pos.v1';
  function savePos() {
    let scene = cur.map.id, x = Math.round(player.x), y = Math.round(player.y);
    if (scene === 'plaza' || view.visiting) { const t = scenes.town.map.spots.find((s) => s.kind === 'tram'); scene = 'town'; x = t.x - 18; y = t.y + 6; }
    else if (scene === 'home') { const p = scenes.town.map.plots[(view.home && view.home.slot) || 0]; scene = 'town'; x = p.door.x; y = p.door.y + 6; }
    try { localStorage.setItem(POS_KEY, JSON.stringify({ uid: myUid(), scene, x, y, dir: player.dir })); } catch (e) { /* 存不了就算了 */ }
  }
  let saved = null; try { saved = JSON.parse(localStorage.getItem(POS_KEY) || 'null'); } catch (e) { saved = null; }
  const explicit = new URLSearchParams(location.search).has('scene');
  if (!explicit && saved && saved.uid === myUid() && (WILD_LEVEL[saved.scene] !== undefined || saved.scene === 'town') && Number.isFinite(saved.x) && Number.isFinite(saved.y) && !sceneOf(saved.scene).blocked(saved.x - HALF, saved.y - FEET, saved.x + HALF, saved.y)) {
    enter(saved.scene, { x: saved.x, y: saved.y }, saved.dir in DIRV ? saved.dir : 'down');
  } else {
    const first = BUILDERS[startScene] && startScene !== 'home' ? startScene : 'town';
    enter(first);
    /* 第一次进城：站在自己家地门口 */
    const plot = myPlot();
    if (plot && cur === scenes.town) { player.x = plot.gate.x; player.y = plot.gate.y + 12; player.dir = 'down'; }
  }
  window.addEventListener('pagehide', savePos);
  wirePresence();
  await refreshMembers();
  buildFarm(); camera(); applyTint(); draw();
  return world;
}
