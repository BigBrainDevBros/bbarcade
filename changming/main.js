/* 《长明》开锣 */
(function (root) {
  const CM = root.CM, UI = CM.ui, N = CM.net, G = CM.G;
  function start() {
    const app = document.getElementById('app');
    UI.mount(); UI.bindHand(app);
    UI.showTitle();
    /* 账号在后台慢慢认；认到了云端存档，标题上的「续戏」才会出现 */
    N.init().then(() => { if (!G.run && !document.querySelector('#overlays .ov')) UI.showTitle(); }, () => {});
    document.addEventListener('visibilitychange', () => { if (document.hidden && G.run && !G.run.over && !G.busy) UI.save(G.run.phase === 'map'); else G.tick = Date.now(); });
  }
  const hot = root.claude && root.claude.hot;
  if (hot && typeof hot.ready === 'function') hot.ready(start); else if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start); else start();
})(window);
