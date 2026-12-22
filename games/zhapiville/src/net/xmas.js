/* 圣诞礼物怎么领到手。

   数据库（cz_xmas_claim）说了算：一个账号一年一份，第一次问的时候抽，以后再问还是那一样。
   拿到以后先放进背包、存上云，再告诉数据库“收到了”（cz_xmas_got）。所以：
   - 回话丢了、刚点完就刷新、换台设备：再点一次，还是那一样，照样到手，不会多一份；
   - 已经收到过、又重新开始玩的：不再给第二份，只告诉他领过哪样。
   没联网（本机试玩）时，抽签记在本机。 */
import * as rules from '../rules/index.js';
import { XMAS } from '../data/content.js';
import { err } from './util.js';

const KEY = 'town.xmas.v1';
const MSG = {
  over: '今年的圣诞礼物已经收起来了',
  soon: '圣诞礼物还没到，再等几天',
  claimed: '这个账号今年已经领过礼物了',
  offline: '没连上，礼物还在树下，再点一次',
  not_ready: '礼物还在路上，过一会儿再来',
};

/** 联网：q 跑一个查询（出错就抛），db 是登录好的客户端 */
export function liveXmas(q, db) {
  return {
    claim: () => q(db.rpc('cz_xmas_claim', {})),
    got: () => q(db.rpc('cz_xmas_got', {})),
  };
}
/** 本机：没有别人，自己记着 */
export function soloXmas(store, rnd = Math.random) {
  const row = () => { const r = store.get(KEY); return r && r.year === XMAS.year && XMAS.gifts.includes(r.gift) ? r : null; };
  return {
    async claim(now) {
      let r = row();
      if (!r) {
        const p = rules.xmasPhase(now);
        if (p !== 'open') return { ok: false, code: p };
        r = { year: XMAS.year, gift: XMAS.gifts[Math.min(XMAS.gifts.length - 1, Math.floor(rnd() * XMAS.gifts.length))], got: false };
        store.set(KEY, r);
      }
      return { ok: true, gift: r.gift, got: r.got };
    },
    async got() { const r = row(); if (r) store.set(KEY, { ...r, got: true }); return true; },
  };
}

export function createXmas({ P, clock, getState, setState, flush }) {
  const src = P.xmas;
  // 存上云了没有：网站上是 CZ.flush（存完才兑现 true）；没有云存档时本机写完就算
  const saved = flush || (() => { const C = globalThis.CZ; return C && typeof C.flush === 'function' && C.uid ? C.flush() : true; });

  let acking = null;
  /** 东西在背包里、也存上了 → 告诉数据库收到了。没成就算了，下次再说（说几遍都一样） */
  function ack() {
    const x = rules.xmasOf(getState());
    if (!src || !x || x.ok || acking) return acking || Promise.resolve();
    acking = (async () => {
      if (!(await saved())) return;
      await src.got();
      const r = rules.xmasMark(getState(), x.id);
      if (r.ok) setState(r.state, []);
    })().then(() => { acking = null; }, () => { acking = null; });
    return acking;
  }

  let claiming = null;
  async function claim1() {
    const have = rules.xmasOf(getState());
    if (have) return { ...err('claimed', MSG.claimed), id: have.id };
    if (!src) return err('not_ready', MSG.not_ready);
    let r;
    try { r = await src.claim(clock()); } catch (e) {
      const code = /^(PGRST202|42883|404)$/.test(String(e && e.code)) ? 'not_ready' : 'offline';
      return err(code, MSG[code]);
    }
    if (!r || !r.ok) { const code = r && MSG[r.code] ? r.code : 'offline'; return err(code, MSG[code]); }
    if (!XMAS.gifts.includes(r.gift)) return err('offline', MSG.offline);
    if (r.got) {
      // 这个账号收到过了，只是这份进度里没记（重新开始玩的）
      const m = rules.xmasMark(getState(), r.gift);
      if (m.ok) setState(m.state, []);
      return { ...err('claimed', MSG.claimed), id: r.gift };
    }
    const g = rules.xmasGive(getState(), r.gift);
    if (!g.ok) return g;
    setState(g.state, g.events);
    ack();
    return { ok: true, id: r.gift };
  }

  return {
    /** { phase, until, mine: 礼物 id | null } */
    view() { const now = clock(), m = rules.xmasOf(getState()); return { phase: rules.xmasPhase(now), until: XMAS.until, mine: m ? m.id : null }; },
    claim() { if (!claiming) claiming = claim1().then((r) => { claiming = null; return r; }, (e) => { claiming = null; throw e; }); return claiming; },
    ack,
  };
}
