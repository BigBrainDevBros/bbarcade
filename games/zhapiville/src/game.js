/* game 总线：把规则、后端、世界、界面串起来。三边都只认这个对象（见 ARCHITECTURE.md）。 */
import * as rules from './rules/index.js';
import { createBackend } from './net/index.js';
import { createSfx } from './engine/audio.js';

export async function createGame(opts = {}) {
  const subs = new Map();
  const game = {
    rules, content: rules.CONTENT, backend: null, ui: null, world: null,
    tool: 'hand', paused: false, sfx: createSfx(),
    get state() { return game.backend ? game.backend.state : null; },
    now() { return game.backend ? game.backend.now() : Date.now(); },
    on(evt, fn) { if (!subs.has(evt)) subs.set(evt, new Set()); subs.get(evt).add(fn); return () => subs.get(evt).delete(fn); },
    emit(evt, a, b) { const s = subs.get(evt); if (s) for (const fn of [...s]) { try { fn(a, b); } catch (e) { console.error('[game.' + evt + ']', e); } } },
    setTool(id) { if (id === game.tool) return; game.tool = id; game.emit('tool', id); },
    /* 做一个动作。失败时自动弹一句提示（界面还没好时只打日志） */
    async act(action) {
      let res;
      try { res = await game.backend.act(action); }
      catch (e) { console.error('[act]', action, e); res = { ok: false, error: { code: 'crash', msg: '出了点问题，再试一次' } }; }
      if (res && !res.ok && res.error && !action.quiet) { if (game.ui && game.ui.toast) game.ui.toast(res.error.msg, 'bad'); else console.warn('[act] ' + res.error.msg); }
      return res || { ok: false };
    },
  };
  /* 调试用：在自己电脑上（localhost）开、网址带 ?debug 时，可以用 window.__townSkip（毫秒）把时钟往后拨，测作物成熟、换日。
     线上不认这个参数：不然谁都能把自己的庄稼一下拨熟 */
  const dbg = typeof location !== 'undefined' && /^(localhost|127\.0\.0\.1|)$/.test(location.hostname || '') && new URLSearchParams(location.search).has('debug');
  const wire = { storage: opts.storage, live: opts.live, commit: opts.commit };   // 存在哪、连哪个账号、怎样算“存档存好了”
  game.backend = await createBackend(dbg ? { mode: 'local', ...wire, clock: () => Date.now() + (window.__townSkip || 0) } : { mode: opts.mode || 'auto', ...wire });
  game.backend.on('state', (s) => game.emit('state', s));
  /* 界面装好以前出来的消息（刚进城就到的货款、“谁请你来的”）先攒着，等界面好了再说，不然没人听见 */
  let early = [];
  game.backend.on('events', (ev) => { if (early) { early.push(...(ev || [])); if (early.length > 60) early = early.slice(-60); } else game.emit('events', ev); });
  game.on('ready', () => { const list = early; early = null; if (list && list.length) setTimeout(() => game.emit('events', list), 900); });
  game.backend.on('error', (e) => game.emit('error', e));
  /* 后端说“身份变了”（登录、退出、在别处被登出）：最稳的做法是整页重来，按新的身份重新进城 */
  game.backend.on('mode', (m) => { game.emit('mode', m); setTimeout(() => { try { location.reload(); } catch (e) { /* 忽略 */ } }, 600); });
  /* 手里拿的种子用完了就换回空手 */
  game.on('state', (s) => { if (s && game.tool.startsWith('seed_') && !(s.inv && s.inv[game.tool] > 0)) game.setTool('hand'); });
  return game;
}
