/* 城里“别的人”从哪儿来 —— 没联网的那一种：一个别人也没有。
   小城里不放假人：没有真人的时候，城就是空的，交易行里只有自己挂的单，留言板上只有自己写的话。
   联网的那一种见 town-live.js，两边的接口一样（local.js / local-v2.js 只认这一套）：

     kind                         'solo' | 'live'
     hello(state)                 → { town, slot, invited[] } | null   进城时认领自己的门牌
     publish(state, now, force)   把自己的公开资料（名字、外观、地、家、比赛分）交出去
     members(town)                → [{ uid, name, slot, look, online, plot, week, score, lastWeek, lastScore }]（不含自己）
     capacity(town)               → 这个镇能住几户；会往外长街的那一个是 Infinity
     onMoved(fn)                  库里我的门牌被挪了就叫 fn（没联网时没有）
     towns(week)                  → [{ id, pop, score }]
     find(name) / people(uids)    → 按名字 / 按 uid 找人：{ uid, name, look, town, online }
     home(uid)                    → { uid, name, look, items } | null
     signs(uid) / sign(...)       留言本
     helpsFor(uid)                → 别人帮这家浇了、主人还没收到的 [{ x, y, by, at }]
     helpWater(...) / takeHelps() 帮浇水；主人收下别人帮的
     listings() / list / buy / cancel / takeSales   交易行
     （list、buy、cancel、give、rent 都是 (参数, 操作号)，返回真正做成的结果；openOps / ackOps 见 ops.js，没联网时没有）
     stalls(now) / rent(...)      广场摊位
     tickets(day) / ticket(...)   去别的镇野外的门票；tickets 返回 null = 库里还没有这张表
     gifts(town) / give(...)      小城工程的捐献
     wildTaken(...) / wildTake(...)   二三级野外：今天被采走的节点
     notes(town) / postNote / removeNote   留言板
     invited()                    → 我请来的人
     xmas                         { claim(now), got() }  圣诞礼物，见 xmas.js
     post                         { list, put, sent, mark, textOk }  信箱里的字条，见 post.js；没联网时没有，信箱就是“还没开张”
     presence                     { join, move, watch, update, leave, onPeers }：站在哪儿、画面边上还听哪几个地方，见 town-live.js
     fun(town, 收, 通没通)          敲钟玩一局的广播频道，见 fun.js；没联网时没有，那一局就自己玩
     skew()                       服务器的钟比本机快多少毫秒
   读的方法失败时抛错（调用方当成“没连上”）；写的方法返回 { ok } 或 { ok:false, code }。 */

import { soloXmas } from './xmas.js';
import { CENTER_HOMES } from '../data/homes.js';
import { soloTownPlan } from './townplan.js';

export const MARKET_KEY = 'town.market.v1';

export function createSolo({ store }) {
  /* 自己挂的单还是记在本机（没有别人会来买，随时可以撤回来） */
  const load = () => { const b = store.get(MARKET_KEY); return b && typeof b === 'object' && Array.isArray(b.mine) ? b : { mine: [], seq: 0 }; };
  let book = load();
  const save = () => store.set(MARKET_KEY, { mine: book.mine, seq: book.seq || 0 });
  let me = { uid: '', name: '' };

  return {
    kind: 'solo',
    async hello(state) { me = { uid: state.uid, name: state.name }; return null; },
    publish(state) { if (state) me = { uid: state.uid, name: state.name }; },
    async members() { return []; },
    async capacity() { return CENTER_HOMES; },
    async towns() { return []; },
    async find() { return null; },
    async people() { return []; },
    async home() { return null; },
    async signs() { return []; },
    async sign() { return { ok: false, code: 'no_home' }; },
    async helpsFor() { return []; },
    async helpWater() { return { ok: false, code: 'no_home' }; },
    async takeHelps() { return []; },
    async listings() { return book.mine.map((l) => ({ id: l.id, item: l.item, qty: l.qty, price: l.price, seller: me.uid, sellerName: me.name, at: l.at })); },
    async list({ item, qty, price, at }) {
      book.seq = (book.seq || 0) + 1;
      const id = 'me:' + book.seq;
      book.mine.push({ id, item, qty, price, at });
      save();
      return { ok: true, id };
    },
    async buy() { return { ok: false, code: 'no_listing' }; },
    async cancel({ id }) {
      const l = book.mine.find((x) => x.id === id);
      if (!l) return { ok: false, code: 'no_listing' };
      book.mine = book.mine.filter((x) => x !== l);
      save();
      return { ok: true, item: l.item, qty: l.qty };
    },
    async takeSales() { return []; },
    async stalls() { return []; },
    async rent() { return { ok: true }; },
    async tickets() { return null; },         // 没联网时没有别的镇，这两个只是占个位
    async ticket({ town, day }) { return { ok: true, town, day }; },
    async gifts() { return null; },           // null = 没有公共账本，工程只记自己捐的
    async give() { return { ok: true }; },
    async wildTaken() { return []; },
    async wildTake() { return true; },
    async notes() { return null; },           // null = 没有公共留言板，只有自己写的
    async postNote() { return { ok: true }; },
    async removeNote() { return { ok: true }; },
    xmas: soloXmas(store),
    townplan: soloTownPlan(store),
    async invited() { return []; },
    inviteLink() { return ''; },
    presence: {
      join() {}, move() {}, watch() {}, update() {}, leave() {},
      onPeers(fn) { try { fn(new Map()); } catch (e) { /* 不管 */ } return () => {}; },
    },
    reset() { book = { mine: [], seq: 0 }; store.del(MARKET_KEY); },
    /** 账本被外面改过（旧存档搬家）：重新读一遍 */
    reload() { book = load(); },
    destroy() {},
  };
}
