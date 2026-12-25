/* 《长明》开锣 */
(function (root) {
  const CM = root.CM, UI = CM.ui, N = CM.net, G = CM.G;
  async function start() {
    const app = document.getElementById('app');
    if (!CM.gate) { document.getElementById('view').innerHTML = '<p style="margin:auto;font-size:1.3em;color:#3e1f0d">登录页没加载出来，刷新一下再试。</p>'; return; }
    await CM.gate();
    UI.mount(); UI.bindHand(app);
    UI.showTitle();
    /* 账号和云端存档，登录页里已经取好 */
    document.addEventListener('visibilitychange', () => { if (document.hidden && G.run && !G.run.over && !G.busy) UI.save(G.run.phase === 'map'); else G.tick = Date.now(); });
  }
  const hot = root.claude && root.claude.hot;
  if (hot && typeof hot.ready === 'function') hot.ready(start); else if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start); else start();
})(window);
