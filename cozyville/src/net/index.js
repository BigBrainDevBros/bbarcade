/* 小城 · 后端入口。
   createBackend({ mode }) → backend，接口见 ARCHITECTURE.md「后端接口」。
   - local：游客模式，规则在浏览器里跑，存 localStorage（不可用时退回内存）。
   - remote：联网模式，服务器（Edge Function）说了算，浏览器只预演。
   - auto（默认）：BB.auth 已登录而且 window.TOWN_SERVER 配好了 → remote，否则 local。

   城里别的人：传了 live（{ client, uid, invite }，登录好的 Supabase 客户端）就是别的真人玩家；没传就只有自己。

   额外的选项（游戏里不用传，测试用）：
     storage, clock, tickMs      → local
     fetch, auth, server, ...    → remote（见 remote.js） */
import { createLocal } from './local.js';

const root = typeof window !== 'undefined' ? window : globalThis;

function bbAuth(opts) {
  if (opts.auth !== undefined) return opts.auth;
  return root.BB && root.BB.auth ? root.BB.auth : null;
}

/* 联网时先等“认领门牌”（哪座城、第几户）回来再建世界，最多等 8 秒；网不好就先按存档里的进城 */
async function joined(b) {
  if (b.ready) {
    let t = null;
    await Promise.race([b.ready, new Promise((r) => { t = setTimeout(r, b.people === 'live' ? 8000 : 0); })]);
    clearTimeout(t);   // 门牌认下来了就不用再等：别让这个定时器白白挂着（Node 里会拖住进程）
  }
  if (b.started) b.started();
  return b;
}

export async function createBackend(opts = {}) {
  const mode = opts.mode || 'auto';
  const auth = bbAuth(opts);
  const server = opts.server !== undefined ? opts.server : root.TOWN_SERVER;

  if (mode === 'local') return joined(createLocal({ ...opts, auth }));

  if (mode === 'auto') {
    if (!server) return joined(createLocal({ ...opts, auth }));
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
