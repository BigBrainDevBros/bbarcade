/* 小城 · 后端入口。
   createBackend({ mode }) → backend，接口见 ARCHITECTURE.md「后端接口」。
   - local：游客模式，规则在浏览器里跑，存 localStorage（不可用时退回内存）。
   - remote：联网模式，服务器（Edge Function）说了算，浏览器只预演。
   - auto（默认）：BB.auth 已登录而且 window.TOWN_SERVER 配好了 → remote，否则 local。

   额外的选项（游戏里不用传，测试用）：
     storage, clock, tickMs      → local
     fetch, auth, server, ...    → remote（见 remote.js） */
import { createLocal } from './local.js';

const root = typeof window !== 'undefined' ? window : globalThis;

function bbAuth(opts) {
  if (opts.auth !== undefined) return opts.auth;
  return root.BB && root.BB.auth ? root.BB.auth : null;
}

export async function createBackend(opts = {}) {
  const mode = opts.mode || 'auto';
  const auth = bbAuth(opts);
  const server = opts.server !== undefined ? opts.server : root.TOWN_SERVER;

  if (mode === 'local') return createLocal({ ...opts, auth });

  if (mode === 'auto') {
    if (!server) return createLocal({ ...opts, auth });
    // 等账号恢复完登录状态再决定（最多等 4 秒，账号服务卡住也不耽误游客进游戏）
    if (auth && auth.ready) await Promise.race([auth.ready, new Promise(r => setTimeout(r, 4000))]);
    if (!auth || auth.status !== 'in') return createLocal({ ...opts, auth });
  }

  const { createRemote } = await import('./remote.js');
  try {
    return await createRemote({ ...opts, auth, server });
  } catch (e) {
    // auto 模式下服务器连不上：先让玩家用游客模式玩，别卡在加载页
    if (mode === 'auto') {
      const b = createLocal({ ...opts, auth });
      b.fallbackReason = String(e && e.message || e);
      return b;
    }
    throw e;
  }
}

export { createLocal };
