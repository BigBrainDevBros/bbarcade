/* 常驻界面：左上角状态卡（+ 手艺入口、邀请朋友的小按钮）、右上角图标按钮、底部快捷栏、提示条、触屏交互按钮。
   完整版：右上角多了比赛、好友；手机上放不下就把声音 / 账号 / 帮助收进“更多”。
   邀请朋友的小按钮放在状态卡下面、手艺入口旁边：手机上右上角那一排已经满了，这里正好空着一格。
   快捷栏跟着场景变：自己家里列背包里的家具；广场、别人城里、别人家里只留四件工具。 */
import { h, uiRoot, uiIcon, itemIcon, anyIcon, iconButton, tooltip, itemName, num, sfx, bindKey, isOpen, onPanelChange, currentPanel, SEASON_ZH, openByName, closePanel, toast } from './core.js';
import { cssV2, craftInfo, THEME_ICON, trialOn, runText } from './info.js';
import { inviteIcon, canInvite } from './invite.js';
import { createLevelRow, initLevelBanner } from './level.js';

const TOOLS = ['hand', 'hoe', 'can', 'rod'];
const TOOL_NAME = { hand: '空手 · 收菜、开门', hoe: '锄头 · 锄地', can: '水壶 · 浇水', rod: '鱼竿 · 钓鱼' };
const NAG_KEY = 'town.crafts.nag.v1';
const DASH_KEY = 'town.dash.hint.v1';

export function initHud(ui, game) {
  cssV2();
  const root = uiRoot();
  const hud = h('div', { class: 'tn-hud' });
  root.appendChild(hud);
  const R = game.rules;
  const T = R.time || {};
  const coarse = typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches;
  if (coarse) hud.classList.add('tn-coarse');

  // ------------------------------------------------------------ 左上角
  const fill = h('i');
  const bar = h('span', { class: 'tn-bar', role: 'meter', 'aria-label': '体力：还有的时候经验是满的，用完了慢一半' }, fill);
  const stN = h('b', { class: 'tn-st-n tn-num' });
  const coinN = h('b', { class: 'tn-st-coins tn-num' });
  const seasonIco = h('span');
  const dayT = h('b', { class: 'tn-st-day' });
  const timeT = h('b', { class: 'tn-st-time tn-num' });
  // 本季比赛的小图标：点一下看排名
  const themeB = h('button', { type: 'button', class: 'tn-v-themeb', 'aria-label': '节日比赛' });
  themeB.addEventListener('click', () => { sfx('click'); toggle('rank'); });
  tooltip(themeB, () => { const c = contest(); return c ? '这一季的比赛：' + c.name + ' · 点开看排名' : '节日比赛'; });
  // 心：只在野外露出来（被怪碰到会掉，掉光了晕倒）
  const hearts = h('div', { class: 'tn-row tn-v-hearts', role: 'meter', 'aria-label': '心' });
  hearts.style.display = 'none';
  // 等级徽章 + 经验条：点开是手艺面板（升级手艺在那儿）
  const level = createLevelRow(game, () => toggle('crafts'));
  initLevelBanner(game);
  const status = h('div', { class: 'tn-status' },
    level.el,
    h('div', { class: 'tn-row tn-st-stam' }, uiIcon('stamina'), bar, stN),
    h('div', { class: 'tn-row tn-st-coin' }, uiIcon('coin'), coinN, timeT),
    h('div', { class: 'tn-row tn-st-date' }, seasonIco, dayT, h('span', { class: 'tn-gap' }), themeB),
    hearts,
  );
  let lastHearts = '', lastHp = null;
  function drawHearts(v) {
    const show = !!(v && v.wild && v.max > 0);
    const key = show ? v.hp + '/' + v.max : '';
    if (key === lastHearts) return;
    lastHearts = key;
    hearts.style.display = show ? '' : 'none';
    if (!show) { lastHp = null; return; }
    hearts.textContent = '';
    for (let i = 0; i < Math.ceil(v.max / 2); i++) hearts.appendChild(uiIcon(v.hp >= i * 2 + 2 ? 'heart' : v.hp === i * 2 + 1 ? 'heart_half' : 'heart_empty'));
    hearts.setAttribute('aria-valuenow', v.hp); hearts.setAttribute('aria-valuemax', v.max);
    if (lastHp !== null && v.hp < lastHp) { hearts.classList.remove('hit'); void hearts.offsetWidth; hearts.classList.add('hit'); }
    hearts.classList.toggle('low', v.hp <= 2);
    lastHp = v.hp;
  }
  game.on('hp', drawHearts);
  // 手艺入口：没选够两门时是一张醒目的小卡，选好了是一枚小徽章（点开都是选专精）
  const craftsB = h('button', { type: 'button', class: 'tn-v-craftsb' });
  craftsB.addEventListener('click', () => { sfx('click'); craftsB.classList.remove('nag'); toggle('crafts'); });
  tooltip(craftsB, () => { const c = R.ownCrafts(game.state); if (ups()) return '可以升级一门手艺，没学过的也能学'; return ((game.state && game.state.crafts) || []).length >= 2 ? c.map((k) => game.content.CRAFT_KINDS[k].name + ' ' + R.craftLevel(game.state, k) + ' 级').join('，') : '每人能精通两门手艺，点这里选'; });
  // 邀请朋友：只有图标。登录了、拿得到邀请链接才露出来；城里只有自己时换成醒目的黄油色
  const inviteB = h('button', { type: 'button', class: 'tn-v-inviteb', 'aria-label': '邀请朋友' }, inviteIcon());
  inviteB.addEventListener('click', () => { sfx('click'); toggle('invite'); });
  tooltip(inviteB, () => (inviteB.classList.contains('need') ? '镇上还没别人，邀请朋友来做邻居' : '邀请朋友'));
  inviteB.hidden = true;
  hud.appendChild(h('div', { class: 'tn-leftcol' }, status, h('div', { class: 'tn-todo' }), h('div', { class: 'tn-v-leftrow' }, craftsB, inviteB)));
  // 跑鞋：脚上这双 + 一枚 Shift 键帽，跑起来就亮（没鞋时画两个小箭头）。触屏没有 Shift，不放
  const dashB = h('button', { type: 'button', class: 'tn-v-dashb' });
  dashB.addEventListener('click', () => { sfx('click'); const c = currentPanel(); if (c && c.name === 'help') closePanel(); else ui.open('help', { page: 'smith' }); });
  let wearing;
  const shoeName = () => { const id = R.shoesOf && R.shoesOf(game.state); return id || null; };
  tooltip(dashB, () => { const id = shoeName(); return id ? itemName(id) + ' · 按住 Shift 跑，' + runText(game.content.SHOES[id].run) : '按住 Shift 小跑。去锻造台做双跑鞋，跑得更快'; });
  function drawShoes() {
    const id = shoeName();
    if (id === wearing) return;
    const fresh = wearing !== undefined && id;
    wearing = id;
    dashB.textContent = '';
    dashB.append(id ? itemIcon(id) : uiIcon('pix:dash'), h('kbd', { class: 'tn-b-kc wide', 'aria-hidden': 'true' }, 'Shift'));
    dashB.setAttribute('aria-label', id ? '脚上穿着' + itemName(id) + '，按住 Shift 跑' : '按住 Shift 小跑');
    if (fresh) { dashB.classList.remove('fresh'); void dashB.offsetWidth; dashB.classList.add('fresh'); }
  }
  if (!coarse) {
    inviteB.parentNode.appendChild(dashB);
    game.on('dash', (d) => {
      dashB.classList.toggle('on', !!d.on);
      if (!d.on || d.shoe) return;
      // 第一次没穿鞋就按 Shift：说一声鞋从哪儿来，只说一次
      let seen = true;
      try { seen = !!localStorage.getItem(DASH_KEY); localStorage.setItem(DASH_KEY, '1'); } catch (e) { /* 隐私模式：不说了 */ }
      if (!seen) toast('没有跑鞋只能小跑。去锻造台做一双，按住 Shift 就跑得快了', 'info');
    });
  }
  let aloneAt = 0;
  async function drawInvite() {
    const can = canInvite(game);
    inviteB.hidden = !can;
    if (!can) return;
    const t = Date.now();
    if (t - aloneAt < 5000) return;
    aloneAt = t;
    try { const m = (await game.backend.town.members()) || []; inviteB.classList.toggle('need', m.filter((x) => x && !x.me && x.uid !== game.state.uid).length === 0); }
    catch (e) { /* 没问到：样子先不变 */ }
  }
  let lastDay = null, lastSeason = null, lastSt = '', lastCoins = null, lastTheme = '', lastCrafts = null;

  function contest() { try { return R.contestView ? R.contestView(game.state, game.now()) : null; } catch (e) { return null; } }

  function drawStatus() {
    const s = game.state;
    if (!s) return;
    level.draw();
    const now = game.now();
    const cur = R.staminaNow(s, now), max = R.staminaMax(s);
    const key = cur + '/' + max;
    if (key !== lastSt) {
      lastSt = key;
      stN.textContent = cur + '/' + max;
      const f = max > 0 ? cur / max : 0;
      fill.style.width = 'calc(' + f.toFixed(4) + ' * (100% + 4 * var(--u)))';
      bar.classList.toggle('low', f > 0 && f <= 0.25);
      bar.classList.toggle('empty', cur <= 0);
      bar.setAttribute('aria-valuenow', cur); bar.setAttribute('aria-valuemax', max);
    }
    if (s.coins !== lastCoins) { lastCoins = s.coins; coinN.textContent = num(s.coins); }
    const day = T.dayIndex ? T.dayIndex(now) : 0;
    const season = T.season ? T.season(now) : 'spring';
    if (season !== lastSeason) { seasonIco.textContent = ''; seasonIco.appendChild(uiIcon(season)); }
    dayT.textContent = (SEASON_ZH[season] || '') + ' · 第 ' + ((T.seasonDay ? T.seasonDay(now) : 0) + 1) + ' 天';
    const d = new Date(now + 8 * 3600e3);
    timeT.textContent = String(d.getUTCHours()).padStart(2, '0') + ':' + String(d.getUTCMinutes()).padStart(2, '0');
    const c = contest();
    const tk = c ? c.theme : '';
    if (tk !== lastTheme) { lastTheme = tk; themeB.textContent = ''; themeB.style.display = c ? '' : 'none'; if (c) themeB.appendChild(anyIcon(THEME_ICON[c.theme] || 'ui:trophy')); }
    // 换日 / 换季：闪一下
    if (lastDay !== null && day !== lastDay) {
      status.classList.remove('flash'); void status.offsetWidth; status.classList.add('flash');
      ui.toast(season !== lastSeason ? '换季了：' + SEASON_ZH[season] + '天到了，新的比赛开始了' : '新的一天，今天又有三件小事', 'good');
    }
    lastDay = day; lastSeason = season;
    drawCrafts();
    drawShoes();
  }

  /** 有几次职业升级能用（体验日里先不提） */
  function ups() { return !trialOn(game) && R.canUpgrade(game.state).length ? R.upPoints(game.state).left : 0; }
  function drawCrafts() {
    const picks = (game.state && game.state.crafts) || [], c = R.ownCrafts(game.state);
    const trial = trialOn(game);
    const up = ups();
    const k = c.join(',') + (trial ? '|trial' : '') + '|' + up + '|' + c.map((x) => R.craftLevel(game.state, x)).join('');
    if (k === lastCrafts) return;
    lastCrafts = k;
    craftsB.textContent = '';
    const need = picks.length < 2 && !trial;
    craftsB.style.display = trial ? 'none' : ''; // 体验日里七门手艺画在下面那张信卡上，不摆两张
    craftsB.classList.toggle('need', need);
    craftsB.classList.toggle('up', !!up);
    craftsB.setAttribute('aria-label', up ? '可以升级一门手艺' : need ? '选两门手艺' : '我的手艺');
    if (need) {
      craftsB.append(h('span', { class: 'tn-v-cfan' }, ['farm', 'cook', 'wood'].map((x) => uiIcon(craftInfo(x).icon))),
        h('span', { class: 'tn-v-ctext' }, picks.length ? '再选一门手艺' : '选两门手艺'), h('b', { class: 'tn-v-bang' }, '!'));
    } else craftsB.append(...c.map((x) => h('span', { class: 'tn-lv-cic' }, uiIcon(craftInfo(x).icon), h('b', { class: 'tn-num', 'aria-hidden': 'true' }, R.craftLevel(game.state, x)))));
    if (up) craftsB.append(h('span', { class: 'tn-lv-hop', 'aria-hidden': 'true' }, uiIcon('pix:up'), up > 1 ? h('b', { class: 'tn-num' }, up) : null));
  }
  // 老号第一次见到完整版：提醒一次（不弹面板，免得挡路）
  function nagOnce() {
    const s = game.state;
    if (!s || (s.crafts || []).length >= 2 || s.trial) return; // 新号有镇长的信，不用这条
    let seen = false;
    try { seen = !!localStorage.getItem(NAG_KEY); localStorage.setItem(NAG_KEY, '1'); } catch (e) { /* 隐私模式 */ }
    if (seen) return;
    const old = (s.xp || 0) > 0 || Object.keys((s.plot && s.plot.cells) || {}).length > 0;
    craftsB.classList.add('nag');
    if (old) setTimeout(() => toast('扎啤小镇更新了：可以免费挑两门手艺，点左上角选一选', 'good'), 1200);
  }

  // ------------------------------------------------------------ 右上角
  // 声音：点开一张小卡，音符是音乐、小喇叭是音效，各五格，点哪格就多大声；点左边的图标开关这一样
  const soundB = iconButton({ icon: game.sfx && game.sfx.muted ? 'sound_off' : 'sound_on', title: '声音', onClick: () => setVol(!volOpen) });
  const volPop = h('div', { class: 'tn-v-volpop', role: 'group', 'aria-label': '声音' });
  const volW = h('span', { class: 'tn-v-volw' }, soundB, volPop);
  let volOpen = false;
  const lastVol = { music: 4, fx: 4 };
  function setVol(v) { volOpen = v && !!(game.sfx && game.sfx.volume); volPop.classList.toggle('on', volOpen); soundB.classList.toggle('on', volOpen); if (volOpen) drawVol(); }
  function drawVol() {
    volPop.textContent = '';
    for (const [k, ico, name] of [['music', 'pix:tune', '音乐'], ['fx', 'pix:horn', '音效']]) {
      const v = game.sfx.volume(k);
      const put = (n) => { if (n > 0) lastVol[k] = n; game.sfx.volume(k, n); drawVol(); if (k === 'fx' && n) sfx('coin'); };
      volPop.appendChild(h('div', { class: ['tn-v-volrow', !v && 'off'] },
        h('button', { type: 'button', class: 'tn-v-volico', 'aria-label': name + (v ? '：关掉' : '：打开'), onClick: () => put(v ? 0 : lastVol[k]) }, uiIcon(ico)),
        h('span', { class: 'tn-v-volbars' }, [1, 2, 3, 4, 5].map((n) => h('button', { type: 'button', class: ['tn-v-volbar', n <= v && 'on'], 'aria-label': name + ' ' + n + '/5', style: { '--n': n }, onClick: () => put(n) }, h('i'))))));
    }
    soundB.textContent = ''; soundB.appendChild(uiIcon(game.sfx.muted ? 'sound_off' : 'sound_on'));
  }
  window.addEventListener('pointerdown', (e) => { if (volOpen && !volW.contains(e.target)) setVol(false); }, true);
  const moreB = iconButton({ icon: 'pix:more', title: '更多', class: 'tn-v-moreb', onClick: () => setMore(!moreOpen) });
  const topBtns = [
    ['bag', iconButton({ icon: 'bag', title: '背包（B）', onClick: () => toggle('bag') }), true],
    ['notice', iconButton({ icon: 'pix:board', title: '留言板 · 同镇的人', onClick: () => toggle('notice') }), true],
    ['friends', iconButton({ icon: 'friends', title: '好友', onClick: () => toggle('friends') }), true],
    ['rank', iconButton({ icon: 'trophy', title: '节日比赛', onClick: () => toggle('rank') }), true],
    ['sound', volW, false],
    ['account', iconButton({ icon: 'user', title: '账号', onClick: () => toggle('account') }), false],
    ['help', iconButton({ icon: 'help', title: '怎么玩', onClick: () => toggle('help') }), false],
  ];
  /* 刚来的号先只看得见声音和「怎么玩」，背包第二个出来（panels-lessons.css 的 tn-fresh） */
  for (const [k, b] of topBtns) if (k === 'sound' || k === 'help') b.classList.add('f-keep'); else if (k === 'bag') b.classList.add('f-bag');
  const topRow = h('div', { class: 'tn-topright' });
  const morePop = h('div', { class: 'tn-v-morepop', role: 'menu' });
  hud.appendChild(topRow);
  let moreOpen = false;
  function setMore(v) { moreOpen = v; morePop.classList.toggle('on', v); moreB.classList.toggle('on', v); }
  // 窄屏：主按钮 + “更多”；宽屏：一字排开
  const narrow = typeof matchMedia === 'function' ? matchMedia('(max-width: 719px)') : null;
  function layoutTop() {
    const small = !!(narrow && narrow.matches);
    topRow.textContent = ''; morePop.textContent = '';
    for (const [, b, main] of topBtns) (small && !main ? morePop : topRow).appendChild(b);
    if (small) { topRow.appendChild(moreB); topRow.appendChild(morePop); }
    setMore(false);
  }
  layoutTop();
  if (narrow) { if (narrow.addEventListener) narrow.addEventListener('change', layoutTop); else if (narrow.addListener) narrow.addListener(layoutTop); }
  window.addEventListener('pointerdown', (e) => { if (moreOpen && !topRow.contains(e.target)) setMore(false); }, true);
  function toggle(name) { setMore(false); const c = currentPanel(); if (c && c.name === name) closePanel(); else openByName(name); }
  onPanelChange((name) => { for (const [k, b] of topBtns) b.classList.toggle('on', k === name); craftsB.classList.toggle('on', name === 'crafts'); inviteB.classList.toggle('on', name === 'invite'); });

  // ------------------------------------------------------------ 快捷栏 + 提示条
  const hintKey = h('span', { class: 'tn-key' }, 'E');
  const hintMouse = h('span', { class: 'tn-hint-m', style: { display: 'none' } }, uiIcon('pix:mouse'));     /* 野外砍树、采矿、打怪：按左键 */
  const hintT = h('span');
  const hintHold = h('span', { class: 'tn-hint-hold', style: { display: 'none' } }, uiIcon('pix:mouse'), '按住');     /* 身边不止一格能种（浇）：按住左键连着来 */
  const hint = h('div', { class: 'tn-hint off', 'aria-live': 'polite' }, hintKey, hintMouse, hintT, hintHold);
  const hotbar = h('div', { class: 'tn-hotbar', role: 'toolbar', 'aria-label': '快捷栏' });
  hud.appendChild(h('div', { class: 'tn-dock' }, hint, hotbar));
  let slots = [];        // 当前快捷栏里的 id，按顺序
  let sig = '';

  /** 现在在哪：'farm'（自己城 / 野外 / 镇外的大路，列种子）、'home'（自己家，列家具）、'away'（广场、别人城、别人家，只有工具；坐车去的、走着去的都一样） */
  function mode() {
    const w = game.world;
    if (!w) return 'farm';
    const sc = w.scene, v = w.view || {};
    if (sc === 'home') return v.home && v.home.mine ? 'home' : 'away';
    if (sc === 'plaza' || v.visiting) return 'away';
    return 'farm';
  }
  /* 能摆在家里的：家具，和能挂墙上的巨型鱼 */
  const isFurn = (id) => !!(game.content.FURNITURE || {})[id];
  function hotbarIds() {
    const s = game.state;
    const ids = TOOLS.slice();
    if (!s) return ids;
    const m = mode();
    if (m === 'home') {
      const order = Object.keys(game.content.FURNITURE || {});
      const furn = Object.keys(s.inv || {}).filter((id) => s.inv[id] > 0 && isFurn(id));
      furn.sort((a, b) => order.indexOf(a) - order.indexOf(b));
      return ids.concat(furn).slice(0, 9);
    }
    if (m === 'away') return ids;
    const now = game.now();
    const seeds = Object.keys(s.inv || {}).filter((id) => id.startsWith('seed_') && s.inv[id] > 0 && R.plantable(id, now));
    // 按种子铺的顺序（CROPS 的顺序）排，位置稳定
    const order = Object.keys(game.content.CROPS || {});
    seeds.sort((a, b) => order.indexOf(a.slice(5)) - order.indexOf(b.slice(5)));
    return ids.concat(seeds).slice(0, 9);
  }
  function tipFor(id) {
    if (id.startsWith('seed_')) {
      const crop = id.slice(5);
      const ok = !R.canPlant || R.canPlant(game.state, crop);
      return itemName(id) + (ok ? ' · 拿着去空地播种' : ' · 要精通种地才能种');
    }
    if (isFurn(id)) return itemName(id) + (game.content.FURNITURE[id].wall ? ' · 对着后墙按 E 挂' : ' · 对着地板按 E 摆');
    if (id === 'can' && mode() === 'away') return '水壶 · 帮别的玩家浇水';
    return TOOL_NAME[id] || itemName(id);
  }
  function drawHotbar() {
    const s = game.state;
    const ids = hotbarIds();
    // 离开自己家时手里还拿着家具 / 在别处拿着种子：换回空手
    if (!ids.includes(game.tool) && (isFurn(game.tool) || (game.tool.startsWith('seed_') && mode() !== 'farm'))) { game.setTool('hand'); return; }
    const newSig = mode() + '|' + ids.map((id) => id + ':' + (s && s.inv ? s.inv[id] || 0 : 0)).join(',') + '|' + game.tool + '|' + (s ? R.ownCrafts(s) : []).join() + (trialOn(game) ? '|trial' : '');
    if (newSig === sig) return;
    sig = newSig;
    slots = ids;
    hotbar.textContent = '';
    ids.forEach((id, i) => {
      if (i === TOOLS.length && ids.length > TOOLS.length) hotbar.appendChild(h('span', { class: 'tn-sep', 'aria-hidden': 'true' }));
      const counted = id.startsWith('seed_') || isFurn(id);
      const n = counted && s ? s.inv[id] || 0 : null;
      const locked = id.startsWith('seed_') && R.canPlant && !R.canPlant(s, id.slice(5));
      const b = h('button', { type: 'button', class: ['tn-slot', game.tool === id && 'on', locked && 'tn-v-lockslot'], 'aria-pressed': game.tool === id ? 'true' : 'false', 'aria-label': itemName(id) },
        itemIcon(id), h('span', { class: 'tn-k' }, String(i + 1)), n !== null ? h('span', { class: 'tn-n tn-num' }, String(n)) : null, locked ? h('span', { class: 'tn-v-slotlock' }, uiIcon('lock')) : null);
      b.addEventListener('click', () => pick(id));
      tooltip(b, tipFor(id));
      hotbar.appendChild(b);
    });
    hotbar.classList.toggle('tn-v-homebar', mode() === 'home');
  }
  function pick(id) {
    if (game.tool === id) return;
    sfx('click');
    game.setTool(id);
  }
  // 数字键 1..9；面板开着时不换（面板里可能有自己的数字输入）
  for (let i = 1; i <= 9; i++) {
    bindKey('Digit' + i, () => { if (isOpen()) return false; const id = slots[i - 1]; if (id) pick(id); return !!id; });
    bindKey('Numpad' + i, () => { if (isOpen()) return false; const id = slots[i - 1]; if (id) pick(id); return !!id; });
  }
  // 滚轮：在画布上滚动换工具（面板里的滚动不管）
  let wheelAt = 0;
  window.addEventListener('wheel', (e) => {
    if (isOpen() || !(e.target && e.target.id === 'game')) return;
    const t = performance.now();
    if (t - wheelAt < 120) return;
    wheelAt = t;
    const i = slots.indexOf(game.tool), d = e.deltaY > 0 ? 1 : -1;
    const next = slots[((i < 0 ? 0 : i + d) + slots.length) % slots.length];
    if (next) pick(next);
  }, { passive: true });
  // B：背包开关（Tab 留给键盘用户在按钮之间走）
  const bagKey = () => { const c = currentPanel(); if (c && c.name === 'bag') { closePanel(); return true; } if (isOpen()) return false; openByName('bag'); return true; };
  bindKey('KeyB', bagKey);

  // 提示条：世界说现在对着什么
  let lastHint = '';
  function drawHint() {
    let hh = null;
    try { hh = !isOpen() && game.world && game.world.hint ? game.world.hint() : null; } catch (e) { hh = null; }
    const key = hh ? (hh.can ? '1' : '0') + (hh.hold ? '2' : '') + (hh.mouse ? '3' : '') + hh.text : '';
    if (key === lastHint) return;
    lastHint = key;
    hint.classList.toggle('off', !hh);
    hint.classList.toggle('no', !!hh && !hh.can);
    hintKey.style.display = hh && hh.can && !hh.mouse ? '' : 'none';
    hintMouse.style.display = hh && hh.can && hh.mouse ? '' : 'none';
    hintT.textContent = hh ? hh.text : '';
    hintHold.style.display = hh && hh.hold ? '' : 'none';
    drawTouch(hh);
  }

  // ------------------------------------------------------------ 触屏交互按钮
  const touchIco = h('span');
  const touch = h('button', { type: 'button', class: 'tn-btn tn-touch', 'aria-label': '交互' }, touchIco, h('span', { class: 'tn-key tn-touch-k' }, 'E'));
  hud.appendChild(touch);
  touch.addEventListener('click', () => {
    if (isOpen()) return;
    try { if (game.world && game.world.input && game.world.input.fake) game.world.input.fake('KeyE'); } catch (e) { /* 世界没准备好 */ }
  });
  let touchKey = '';
  function drawTouch(hh) {
    const icon = touchIconFor(hh);
    const k = icon + (hh && hh.can ? '1' : '0');
    if (k === touchKey) return;
    touchKey = k;
    touchIco.textContent = '';
    touchIco.appendChild(icon.startsWith('ui:') ? uiIcon(icon.slice(3)) : itemIcon(icon));
    touch.disabled = !(hh && hh.can);
  }
  function touchIconFor(hh) {
    if (!hh) return game.tool;
    const t = hh.text;
    if (/^收 /.test(t)) { const id = Object.keys(game.content.CROPS || {}).find((c) => t.includes((game.content.CROPS[c] || {}).name)); return id || 'basket'; }
    if (/^帮.*浇水/.test(t)) return 'ui:help_water';
    if (/锄地/.test(t)) return 'hoe';
    if (/浇水/.test(t)) return 'can';
    if (/^种 /.test(t)) return game.tool;
    if (/^[摆挂]在这儿/.test(t)) return isFurn(game.tool) ? game.tool : 'hand';
    if (/圣诞/.test(t)) return 'ui:gift';
    if (/^收起/.test(t)) return 'hand';
    if (/换衣服/.test(t)) return 'ui:shirt';
    if (/钓鱼/.test(t)) return 'rod';
    if (/^打/.test(t)) { let w = null; try { w = R.weaponOf ? R.weaponOf(game.state) : null; } catch (e) { w = null; } return w || 'ui:craft_hunt'; }
    if (/挖.矿/.test(t)) return 'ui:craft_mine';
    if (/砍柴|捡石头/.test(t)) return 'axe';
    if (/摘|采|挖|割/.test(t)) return 'basket';
    if (/电车/.test(t)) return 'ui:tram';
    if (/摊位/.test(t)) return 'ui:stall';
    if (/工程/.test(t)) return 'ui:project';
    if (/锻造|木工/.test(t)) return 'ui:craft_smith';
    if (/裁缝/.test(t)) return 'ui:craft_tailor';
    if (/留言本/.test(t)) return 'ui:note';
    if (/交易行/.test(t)) return 'ui:market';
    if (/收购站|种子铺/.test(t)) return 'ui:coin';
    if (/灶|做饭/.test(t)) return 'ui:cook';
    if (/打招呼/.test(t)) return 'ui:chat';
    if (/留言/.test(t)) return 'ui:note';
    if (/回家|家看看/.test(t)) return 'ui:door';
    if (/家|门/.test(t)) return 'ui:home';
    return 'hand';
  }

  // ------------------------------------------------------------ 事件提示
  game.on('events', (evs) => {
    for (const e of evs || []) {
      if (e.type === 'helped' && e.n) toast((e.by || '有人') + '帮你浇了 ' + e.n + ' 格地', 'good');
      else if (e.type === 'tired') toast('力气用完了，接着玩没事，经验慢一半', 'info');
      else if (e.type === 'help_given') toast('帮了一把！今天还能帮 ' + e.left + ' 次', 'good');
      else if (e.type === 'project_done') toast((e.name || '工程') + '盖好了！全镇都有好处', 'good');
      // 邀请：我请的人搬进来了 / 我是被人请来的（两边都已经自动加好友）。名字是别的玩家起的，只当文字用
      else if (e.type === 'invite_joined') {
        const where = townOf(e.town);
        sfx('coin');
        toast(who(e.name) + ' 接受了你的邀请，' + (e.town && e.town === game.state.town ? '搬进了' + where + '，成了你的邻居' : where ? '搬进了' + where : '搬来扎啤小镇了'), 'good', 5200);
        aloneAt = 0; drawInvite();
      } else if (e.type === 'invite_welcome') {
        toast('你和 ' + who(e.name) + ' 成了好友，' + (e.sameTown ? '你们住在同一个镇上' : '对方住在别的镇，坐电车或者沿大路走过去都能串门'), 'good', 5200);
      }
    }
  });
  function who(name) { const n = String(name || '').trim(); return n || '朋友'; }
  function townOf(id) { try { return id && game.content.townName ? game.content.townName(id) : ''; } catch (e) { return ''; } }

  // ------------------------------------------------------------ 刷新
  game.on('state', () => { drawStatus(); drawHotbar(); });
  game.on('tool', drawHotbar);
  game.on('scene', () => { sig = ''; drawHotbar(); });
  game.on('ready', () => { drawStatus(); drawHotbar(); nagOnce(); drawInvite(); });
  drawStatus(); drawHotbar(); drawHint(); drawInvite();
  setInterval(drawInvite, 120000); // 城里来没来人：两分钟看一眼就够
  setInterval(drawHint, 150);
  setInterval(() => { drawStatus(); drawHotbar(); }, 1000); // 体力换日、钟、季节换了种子要变
  if (game.world) setTimeout(nagOnce, 0);

  // 收获、卖钱之类的飘字由世界调 ui.floatText；这里只在钱变多的时候让铜板跳一下
  let prevCoins = game.state ? game.state.coins : 0;
  game.on('state', (s) => { if (s && s.coins > prevCoins) sfx('coin'); prevCoins = s ? s.coins : prevCoins; });

  return { el: hud, redraw() { sig = ''; lastSt = ''; lastCrafts = null; drawStatus(); drawHotbar(); }, slots: () => slots.slice() };
}
