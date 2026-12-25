/* 画面附近有哪些地方、哪些镇，我自己的家离得近不近（pets.js、letters.js、party.js 共用）。
   一张大地图以后，画的时候不能只看“我在哪张图里”：站在路上、野外里，也看得见隔壁镇的窝、信箱和钟。
   地方（region）自己的坐标 + region.dx / dy = 活动坐标。dx、dy 每次都现读，别存下来。
   ctx 里没有 towns() 的（一次只有一张图的老写法、测试）：就当附近只有现在这一个。 */
import { plotOf } from './homekey.js';

export function createNear(ctx) {
  const { game, cur, view, plot } = ctx;
  const none = [], one = [], only = { region: null, town: '', mine: false, bySlot: null };
  const homeAt = { region: null, plot: null };
  /** 附近有人家的图：镇中心、每条街各一个 [{ region, town, mine, bySlot }]；同一个镇的 town、bySlot 是同一份 */
  function towns() {
    const c = cur(); if (!c || c.map.indoor) return none;
    if (ctx.towns) return ctx.towns() || none;
    if (c.map.id !== 'town') return none;
    only.region = c; only.town = (view && view.town) || ''; only.mine = ctx.atHomeTown ? ctx.atHomeTown() : true; only.bySlot = ctx.bySlot ? ctx.bySlot() : null;
    one[0] = only; return one;
  }
  /** 我家那块地在附近的话：{ region, plot }（plot 里是镇自己的坐标）；不在附近是 null。每次给的是同一个盒子，别存 */
  function home(list = towns()) {
    const s = game.state; if (!s) return null;
    for (const t of list) {
      if (!t.mine || !t.region) continue;
      const p = ctx.towns ? plotOf(t.region.map, s.slot) : plot();
      if (!p) continue;                    /* 我家在这个镇的另一张图上 */
      homeAt.region = t.region; homeAt.plot = p; return homeAt;
    }
    return null;
  }
  return { towns, home };
}
export const dxOf = (region) => region.dx || 0;
export const dyOf = (region) => region.dy || 0;
