/* 界面入口：initUI(game) → ui（接口见 ARCHITECTURE.md「界面接口」）。
   A 的东西（HUD、背包、种子铺、收购站）直接装；B 的模块按 parts.js 的清单异步装上，
   装好之前 ui.open('market') 之类会打开一个“还在装修”的小面板，不会崩。
   城里别的人都是真人玩家（没登录的单机试玩里只有自己）；ui.open('invite') 是邀请朋友的面板。 */
import * as core from './core.js';
import { PARTS } from './parts.js';
import { initHud } from './hud.js';
import registerBag from './bag.js';
import registerShop from './shop.js';

export function initUI(game) {
  core.setGame(game);
  core.uiRoot();
  core.loadSheets();
  core.installKeys();

  const ui = {
    open(name, params) { return core.openByName(name, params); },
    close() { core.closePanel(); },
    isOpen() { return core.isOpen(); },
    toast(text, kind) { core.toast(text, kind); },
    floatText(text, x, y, kind) { core.floatText(text, x, y, kind); },
    fishing: (spot) => simpleFishing(game, spot),
    registerPanel: core.registerPanel,
    hasPanel: core.hasPanel,
    core,
  };

  // 世界每帧读 isOpen()；这里再顺手维护 game.paused，免得有人只看 paused
  core.onPanelChange(() => { game.paused = core.isOpen(); });

  registerBag(ui, game);
  registerShop(ui, game);
  ui.hud = initHud(ui, game);
  // ARCHITECTURE 里列着的别名
  // 'neighbors'：同城的人（都是真人玩家）。就是留言板的“同城的人”那一页
  core.registerPanel('neighbors', (p) => (core.hasPanel('notice') ? core.openByName('notice', { tab: 'people', ...(p || {}) })
    : core.openPanel({ name: 'neighbors', title: '同镇的人', icon: 'friends', width: 220, render(b) { b.appendChild(core.emptyState('还在装修，过几天再来', 'lock')); } })));

  // B 的模块：清单里有的才加载；某一个坏了不影响别的
  ui.ready = Promise.all(PARTS.map(async (name) => {
    try {
      const m = await import('./' + name + '.js');
      if (m && typeof m.default === 'function') m.default(ui, game);
    } catch (e) { console.warn('[ui] ' + name + ' 没装上：' + (e && e.message)); }
  }));
  return ui;
}

/* 钓鱼的简易版：B 写好 fishing.js 后会替换 ui.fishing。
   照 UI_SPEC 的流程走通：甩竿 → 等咬钩 → 收竿 → 按 act() 的返回值说结果。期间挡住世界输入。 */
async function simpleFishing(game, spot) {
  const release = core.hold();
  try {
    const r = await game.act({ type: 'fish_start', spot });
    if (!r.ok) return;
    core.sfx('cast');
    const f = game.state.fishing;
    if (!f) return;
    core.toast('等鱼咬钩…', 'info');
    await new Promise((ok) => setTimeout(ok, Math.max(0, f.biteAt - game.now()) + 300));
    core.sfx('bite');
    // 简易版没有小游戏：等够规则要的时间再收，给个中等分数
    const wait = (game.content.FISHING && game.content.FISHING.minGameMs) || 0;
    await new Promise((ok) => setTimeout(ok, wait));
    const res = await game.act({ type: 'fish_finish', token: f.token, quality: 0.7 });
    if (!res.ok) return;
    const fish = (res.events || []).find((e) => e.type === 'fish');
    if (fish) { core.sfx('catch'); core.toast('钓到 ' + core.itemName(fish.id) + ' · ' + fish.size + ' 厘米', 'good'); }
    else { core.sfx('miss'); core.toast('鱼跑了', 'info'); }
  } finally { release(); }
}
