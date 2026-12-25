/* 别的镇的野外门口：售票亭、拦路杆（世界这一半）。规则在 rules/ticket.js，票据在库里（supabase/zhapiville-eve-shop.sql），面板是 ui/toll.js。
   - 别的镇：牌坊后头立一座小亭子，路上横一根红白杆子。今天买了票，杆子竖起来，走进去就是那个镇的一、二、三级野外。
   - 自己镇：什么都不摆，永远随便进。住在哪条街都一样，看的是镇，不是街。
   - 大家搬进一个镇以后，原来第二镇没人住了，它的野外还在、还是“别的镇”：照样要票（index.js 的 grow 留着那片地）。
   - 库里还没建票据表、或者还没问到：和以前一模一样（门开着、二三级采不了），亭子拉着卷帘，点一下说还没开放。
   - 只拦进去的人，出来不拦：在里头待过了换日，也走得出来，只是采不了、打不了。
   坐标都在门口那条路边上，不碰镇上的房子、地；是地图生成完以后才摆的。 */
import { TILE } from '../engine/gfx.js';

export const WILD = { wild: 1, wild2: 2, wild3: 3 };
export const TOLL_AT = { booth: [66.4, 13.9], spot: [66.4, 14.3], bar: [68.25, 18.2], up: [68.25, 14.35] };   // 格
const RECHECK = 60000;                                /* 没开放、没连上：隔这么久再问一次 */

/** 冬天：名字带 _w 的那张（有雪的）顶替原来那张。只动自己这张图集 */
export function winterArt(atlas, on) {
  if (on && atlas && atlas.frames) for (const k of Object.keys(atlas.frames)) if (k.endsWith('_w')) atlas.frames[k.slice(0, -2)] = atlas.frames[k];
  return atlas;
}

export function createToll({ game, art, near, changed }) {
  const R = game.rules, F = () => (game.backend && game.backend.fares) || null;
  const own = (town) => !town || town === ((game.state && game.state.town) || 'T1');
  const open = () => { const f = F(); return !!(f && f.open === true && R.ticketOn); };
  /* 今天能在这个镇的野外干活吗（自己镇永远能） */
  const on = (town) => own(town) || (open() && R.ticketOn(game.state, town, game.now()));
  let askAt = -1e9, sig = '', t = 1;
  async function ask() { const f = F(); if (!f || !f.check) return; askAt = performance.now(); try { await f.check(); } catch (e) { /* 下次再问 */ } }
  const px = (p) => ({ x: p[0] * TILE, y: p[1] * TILE });
  return {
    open, on, own,
    /** 门上的“要票”：need 是 'pass:T2'。不是问票的返回 undefined，让别人答 */
    gate(need) { return need.startsWith('pass:') ? !open() || on(need.slice(5)) : undefined; },
    /** 在这个地方采、打的动作要多带什么 */
    where(region) { return region && WILD[region.kind] && !own(region.town) && open() ? { town: region.town } : {}; },
    /** 看这个地方的点、怪在不在，用哪份记录 */
    view(region) { return region && WILD[region.kind] && !own(region.town) && open() ? R.abroad(game.state, region.town, game.now()) : game.state; },
    /** 采不了的原因；采得了是 ''。没开放的时候照以前：一级随便采，二三级不行 */
    why(region) {
      if (!region || !WILD[region.kind] || on(region.town)) return '';
      return open() ? '要今天的门票，去野外门口买' : WILD[region.kind] > 1 ? '这是别的镇的，回自己镇那边采' : '';
    },
    /** 一个镇刚搭好：门口添一个能点的地方 */
    dress(r) {
      if (r.kind !== 'town' || own(r.town) || !art.has('toll_booth') || r.map.spots.some((s) => s.kind === 'toll')) return;
      r.map.spots.push({ kind: 'toll', town: r.town, ...px(TOLL_AT.spot), r: 17 });
    },
    /** 这个镇门口现在该摆什么 */
    extras(r) {
      if (r.kind !== 'town' || own(r.town) || !art.has('toll_booth')) return [];
      const live = open(), l = [{ frame: live ? 'toll_booth' : 'toll_booth_off', ...px(TOLL_AT.booth), foot: [22, 8] }];
      if (live && !on(r.town)) l.push({ frame: 'toll_shut', ...px(TOLL_AT.bar), nofoot: true });
      else l.push({ frame: 'toll_open', ...px(TOLL_AT.up), nofoot: true }, { frame: 'toll_post', ...px(TOLL_AT.bar), nofoot: true });
      return l;
    },
    hint: (spot) => ({ text: !open() ? '还没开放' : on(spot.town) ? '票买好了，进去吧' : '买门票', can: true }),
    /** 每帧叫一次：看得到别的镇才去问；开没开、有没有票变了就重摆一遍 */
    tick(dt) {
      t += dt; if (t < 0.5) return; t = 0;
      const l = near().filter((r) => r.town && !own(r.town) && (r.kind === 'town' || WILD[r.kind])); if (!l.length) return;
      if (!open() && performance.now() - askAt > RECHECK) ask();
      const s = l.map((r) => r.key + (open() ? on(r.town) ? 1 : 2 : 0)).join(); if (s !== sig) { const first = !sig; sig = s; if (!first || open()) changed(l); }
    },
  };
}
