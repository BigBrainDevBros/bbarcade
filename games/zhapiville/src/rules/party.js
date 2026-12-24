/* 敲钟玩一局的奖：玩法在浏览器里（world/party.js），这里只管一局完了给多少、一天给足几次。
   st.party = { day, n 今天玩了几局, at 上一局什么时候结的, best: { 玩法: 最高分 } } */
import { PARTY } from '../data/content.js';
import { deny, has, addXp, coinsMut, stat } from './core.js';
import { dayIndex } from './time.js';

export function goodParty(p) {
  const out = { day: -1, n: 0, at: 0, best: {} };
  if (!p || typeof p !== 'object' || Array.isArray(p)) return out;
  if (Number.isInteger(p.day)) out.day = p.day;
  if (Number.isSafeInteger(p.n) && p.n > 0) out.n = p.n;
  if (Number.isFinite(p.at)) out.at = p.at;
  for (const k of Object.keys(PARTY.games)) { const b = p.best && p.best[k]; if (Number.isSafeInteger(b) && b > 0) out.best[k] = b; }
  return out;
}
/** 只读：{ n 今天玩了几局, left 还有几局给足奖, best } */
export function partyView(st, now) {
  const p = goodParty(st && st.party), n = p.day === dayIndex(now) ? p.n : 0;
  return { n, left: Math.max(0, PARTY.paid - n), best: p.best };
}
/** party_end { game, score, players, place }：一局完了领奖。score = 自己的得分，players = 一起玩的人数（含自己），place = 第几名 */
export function partyEnd(st, a, now, ev) {
  const g = typeof a.game === 'string' && has(PARTY.games, a.game) ? PARTY.games[a.game] : null;
  if (!g || !Number.isSafeInteger(a.score) || a.score < 0 || a.score > 999) deny('bad_party');
  const players = Number.isInteger(a.players) && a.players >= 1 && a.players <= 50 ? a.players : 1;
  const place = Number.isInteger(a.place) && a.place >= 1 && a.place <= players ? a.place : 1;
  const p = goodParty(st.party), day = dayIndex(now);
  if (now - p.at < g.ms * 0.8 && now >= p.at) deny('party_soon');
  const n = p.day === day ? p.n : 0, full = n < PARTY.paid, best = a.score > (p.best[a.game] || 0);
  const coins = a.score > 0 ? (full ? Math.min(PARTY.coins.max, PARTY.coins.base + a.score * PARTY.coins.each) : PARTY.coins.more) : 0;
  st.party = { day, n: n + 1, at: now, best: best ? { ...p.best, [a.game]: a.score } : p.best };
  stat(st, 'parties', 1);
  if (players > 1 && place === 1) stat(st, 'partyWins', 1);
  if (coins) coinsMut(st, coins, ev);
  addXp(st, full ? PARTY.xp.paid : PARTY.xp.more, ev);
  ev.push({ type: 'party', game: a.game, score: a.score, players, place, coins, best, full });
}
