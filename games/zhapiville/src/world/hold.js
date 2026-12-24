/* 按住鼠标左键：手里是种子就把够得着的空地一格一格种上，手里是水壶就把够得着的干地一格一格浇上。松手就停。
   每一格都走平常点一下那条路（game.act 的 plant / water）：花多少、涨多少、存档，一样不多一样不少；上一格算完了才动下一格。
   只管自己的地：不锄、不收，邻居的地也不碰（帮浇水一天就十次，留给一下一下地点）。
   站着按住不会走开；用键盘边走边按住，走到哪儿种到哪儿。换工具、开面板、换地方、切走窗口、种子用完、力气刚用光，都停下来，要接着干就再按一次。 */
const EVERY = 0.17;           /* 隔多久动一格（秒） */
const R = 2;                  /* 够得着的格子都在身边两格以内 */

export function createHold({ game, input, player, rules, cellAt, inReach, pointTarget, toWorld, face, done }) {
  let press = null, armed = false, tool = '', busy = false, own = false, wait = 0, last = null, spots = [], glow = 0;

  /** 这件工具能连着干什么：'plant' / 'water' / null */
  const job = (t = game.tool) => (t === 'can' ? 'water' : typeof t === 'string' && t.startsWith('seed_') ? 'plant' : null);
  /** 这一格现在能不能干。浇水：1 = 种着东西的（先浇），2 = 锄好还空着的 */
  function rank(t, what) {
    let v; try { v = rules.cellView(game.state, t.x, t.y, game.now()); } catch (e) { return 0; }
    if (!v || !v.tilled || (v.crop && v.crop.ripe)) return 0;
    return what === 'plant' ? (v.crop ? 0 : 1) : v.wet ? 0 : v.crop ? 1 : 2;
  }
  /** 身边够得着、有活可干的格子 */
  function list() {
    const what = job(), out = []; if (!what || !game.state) return out;
    for (let j = -R; j <= R; j++) for (let i = -R; i <= R; i++) {
      const t = cellAt(player.x + i * 16, player.y - 3 + j * 16);
      if (!t || t.type !== 'cell' || !inReach(t)) continue;
      const k = rank(t, what); if (k) { t.rank = k; out.push(t); }
    }
    return out;
  }
  /** 下一格：鼠标正指着的先来，不然接着上一格往旁边走，一片一片地铺开 */
  function pick(all) {
    const p = input.pointer, w = p.inside ? toWorld(p.x, p.y) : null, on = w && all.find((t) => Math.abs(t.wx - w.x) <= 8 && Math.abs(t.wy - w.y) <= 8);
    if (on) return on;
    const from = last || (w ? { wx: w.x, wy: w.y } : { wx: player.x, wy: player.y - 3 });
    const cost = (t) => t.rank * 1e4 + Math.hypot(t.wx - from.wx, (t.wy - from.wy) * 1.02);   /* 一样近的先横着走 */
    return all.reduce((a, b) => (cost(b) < cost(a) ? b : a));
  }
  const typing = () => /^(INPUT|TEXTAREA)$/.test((document.activeElement || {}).tagName || '');
  function end() { if (press) press.over = true; armed = false; spots = []; last = null; }

  /** 每一帧叫一次。go = 现在能不能动手；moving = 正走着（走着的时候不停步，边走边干） */
  function tick(dt, go, moving) {
    if (wait > 0) wait -= dt;
    if (player.lock <= 0) own = false;
    if (glow > 0) glow = Math.max(0, glow - dt * 5);
    const h = input.hold();
    if (h !== press) { armed = false; spots = []; last = null; press = h; if (h) { tool = game.tool; h.from = aim(h); } }
    if (!h || h.over) return;
    if (!go || game.tool !== tool || !job(tool) || h.from === 'thing') return end();
    if (!h.long) return;
    if (typing()) return end();                  /* 按着的时候打开了聊天框 */
    armed = true; glow = Math.min(1, glow + dt * 10);
    spots = list();
    if (busy || wait > 0 || (player.lock > 0 && !own) || !spots.length) return;
    act(pick(spots), h, moving);
  }
  /* 按在什么上头：按着门、钟、人、怪、邻居的地，那是想点它，不算 */
  function aim(h) { const w = toWorld(h.x, h.y), t = pointTarget(w.x, w.y); return t && t.type !== 'cell' ? 'thing' : 'land'; }
  async function act(t, h, moving) {
    const what = job(tool), before = rules.staminaNow(game.state, game.now());
    busy = true; wait = EVERY; h.used = true; last = t;
    if (!moving) { const again = player.anim === 'use' && player.t < 0.28 ? player.t : 0; face(t);          /* 一格接一格：动作接着做，不从头抖一下 */
      player.play('use', EVERY * 1000 + 50); player.t = again; own = true; }
    let res; try { res = await game.act(what === 'water' ? { type: 'water', x: t.x, y: t.y } : { type: 'plant', x: t.x, y: t.y, seed: tool }); } catch (e) { res = { ok: false }; }
    busy = false;
    if (res && res.ok) done(what, t);
    /* 做不成（换季了、手艺不够…）只说一次就停；力气是这一下用光的，也停一停，让人自己决定要不要接着干 */
    if (!res || !res.ok || (before > 0 && what === 'water' && rules.staminaNow(game.state, game.now()) <= 0)) h.over = true;
  }

  return {
    tick, end,
    get on() { return armed && !!press && !press.over; },
    /** 画框用：等着干的那几格，和框有多亮（刚按住的时候慢慢亮起来） */
    get spots() { return armed ? spots : []; },
    get glow() { return glow; },
    /** 身边有几格能连着干（提示条用） */
    count: () => list().length,
  };
}
