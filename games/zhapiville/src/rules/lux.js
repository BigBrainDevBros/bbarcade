/* 无人小店：买一样东西。只是把东西放进背包 —— 不算“做过”、不算“钓过”，手艺、纪录、每天的小事一样都不沾。
   价钱怎么来的见 data/shop.js。 */
import { luxSells, luxPrice } from '../data/shop.js';
import { deny, needItem, needQty, give, coinsMut } from './core.js';

/** lux_buy { item, n, price }：price 是界面上写的一个多少，和规则算的对不上就不卖（网页没刷新、价钱改过了） */
export function luxBuy(st, a, now, ev) {
  const id = needItem(a.item), n = needQty(a.n === undefined ? 1 : a.n);
  if (!luxSells(id)) deny('not_sold_here');
  const price = luxPrice(id), coins = price * n;
  if (a.price !== undefined && a.price !== price) deny('bad_price', '价钱变了，再看一眼');
  if ((st.coins || 0) < coins) deny('no_coins');
  give(st, id, n, ev);
  coinsMut(st, -coins, ev);
  ev.push({ type: 'lux', id, n, coins });
}
