/* 启动顺序：后端和存档 → 图 → 世界 → 界面 → 开始转。任何一步出错都把原因写在载入页上，不留白屏。 */
import { createGame } from './game.js';
import { createWorld } from './world/index.js';

const bootEl = document.getElementById('boot');
const bar = bootEl.querySelector('.boot-bar i');
const step = (p, text) => { bar.style.transform = 'scaleX(' + p + ')'; if (text) document.getElementById('boot-t').textContent = text; };
const q = new URLSearchParams(location.search);

async function boot() {
  step(0.15, '正在进镇');
  /* bbarcade：必须登录才能玩。登录好、这个账号的存档取回来以后才往下走 */
  if (!window.CZ || !window.CZ.gate) throw new Error('账号服务没加载出来');
  await window.CZ.gate();
  step(0.15, '正在进镇');
  const game = await createGame({ mode: 'local', storage: window.CZ.storage, live: window.CZ.live, commit: () => window.CZ.flush() });
  window.__town = game;
  await window.CZ.afterBoot(game);
  step(0.4, '正在搬东西');
  /* ?scene= 只给本机调试用：上线后不认，不然能跳过野外的门槛 */
  const dev = /^(localhost|127\.0\.0\.1|)$/.test(location.hostname || '');
  game.world = await createWorld(game, { canvas: document.getElementById('game'), scene: (dev && q.get('scene')) || 'town' });
  step(0.8, '快到了');
  let initUI = null;
  try { ({ initUI } = await import('./ui/index.js')); } catch (e) { console.warn('[ui] 界面还没装上：' + e.message); }
  game.ui = initUI ? initUI(game) : fallbackUI(game);
  step(1);
  game.world.start();
  game.emit('ready');
  /* 开头剧情在界面的模块里：等它们装好再揭开载入页，免得先闪一下镇子（最多等 3 秒） */
  await Promise.race([Promise.resolve(game.ui && game.ui.ready).catch(() => {}), new Promise((ok) => setTimeout(ok, 3000))]);
  bootEl.classList.add('gone');
  setTimeout(() => bootEl.remove(), 400);
}

/* 界面没装上时的最小替身：只有提示条和数字键换工具，够联调用 */
function fallbackUI(game) {
  const root = document.getElementById('ui');
  const box = document.createElement('div');
  box.style.cssText = 'position:absolute;left:12px;top:12px;padding:8px 12px;background:#FFF4DF;box-shadow:0 0 0 3px #2B2228;font:700 13px/1.6 system-ui;white-space:pre';
  root.appendChild(box);
  const tools = ['hand', 'hoe', 'can', 'rod', 'seed_turnip'];
  const draw = () => { const s = game.state; if (!s) return; box.textContent = '体力 ' + game.rules.staminaNow(s, game.now()) + '   铜板 ' + s.coins + '\n手里：' + game.tool + '（数字键 1-5 换）\n' + Object.entries(s.inv || {}).map(([k, v]) => k + '×' + v).join('  '); };
  game.on('state', draw); game.on('tool', draw); draw();
  window.addEventListener('keydown', (e) => { const i = '12345'.indexOf(e.key); if (i >= 0) game.setTool(tools[i]); });
  const toastBox = document.createElement('div');
  toastBox.style.cssText = 'position:absolute;left:50%;bottom:48px;transform:translateX(-50%);display:grid;gap:6px;justify-items:center';
  root.appendChild(toastBox);
  return {
    open(name) { this.toast('（界面还没装：' + name + '）'); }, close() {}, isOpen() { return false; },
    toast(text) { const d = document.createElement('div'); d.textContent = text; d.style.cssText = 'padding:6px 12px;background:#FFF4DF;box-shadow:0 0 0 3px #2B2228;font:700 13px system-ui'; toastBox.appendChild(d); setTimeout(() => d.remove(), 1800); },
    async fishing(spot) { const r = await game.act({ type: 'fish_start', spot }); if (!r.ok) return; const f = game.state.fishing; await new Promise((ok) => setTimeout(ok, Math.max(0, f.biteAt - game.now()) + 300)); await game.act({ type: 'fish_finish', token: f.token, quality: 0.7 }); },
    floatText(text, tx, ty) { const p = game.world.toScreen(tx, ty); const d = document.createElement('div'); d.textContent = text; d.style.cssText = 'position:absolute;left:' + p.x + 'px;top:' + p.y + 'px;transform:translate(-50%,-100%);font:800 13px system-ui;color:#FFF4DF;text-shadow:0 2px 0 #2B2228,2px 0 0 #2B2228,-2px 0 0 #2B2228,0 -2px 0 #2B2228;transition:transform 900ms ease-out,opacity 900ms'; root.appendChild(d); requestAnimationFrame(() => { d.style.transform = 'translate(-50%,-260%)'; d.style.opacity = '0'; }); setTimeout(() => d.remove(), 950); },
  };
}

boot().catch((e) => {
  console.error(e);
  const t = document.getElementById('boot-t');
  if (t) { t.className = 'boot-err'; t.textContent = '没能进镇：' + (e && e.message ? e.message : e) + '。刷新一下再试。'; }
});
