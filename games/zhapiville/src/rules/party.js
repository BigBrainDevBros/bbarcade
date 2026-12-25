/* 敲钟玩一局的奖：玩法在浏览器里（world/party.js），这里只管一局完了给多少、一天给足几次。
   st.party = { day, n 今天玩了几局, at 上一局什么时候结的, best: { 玩法: 最高分 } } */
import { PARTY } from '../data/content.js';
import { PARTY_MORE } from '../data/shop.js';
import { deny, has, addXp, coinsMut, stat } from './core.js';
import { dayIndex } from './time.js';
import { randAt } from './rng.js';

export function goodParty(p) {
  const out = { day: -1, n: 0, at: 0, best: {} };
  if (p && typeof p.id === 'string' && /^[a-z0-9]{8,16}$/.test(p.id)) out.id = p.id;                 /* 上一局是哪一局：同一局不领两次 */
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
  const id = typeof a.id === 'string' && /^[a-z0-9]{8,16}$/.test(a.id) ? a.id : '';
  const g = typeof a.game === 'string' && has(PARTY.games, a.game) ? PARTY.games[a.game] : null;
  if (!g || !Number.isSafeInteger(a.score) || a.score < 0 || a.score > 999) deny('bad_party');
  const players = Number.isInteger(a.players) && a.players >= 1 && a.players <= 50 ? a.players : 1;
  const place = Number.isInteger(a.place) && a.place >= 1 && a.place <= players ? a.place : 1;
  const p = goodParty(st.party), day = dayIndex(now);
  if (id && p.id === id) deny('party_done');
  if (now - p.at < g.ms * 0.8 && now >= p.at) deny('party_soon');
  const n = p.day === day ? p.n : 0, full = n < PARTY.paid, best = a.score > (p.best[a.game] || 0);
  const coins = a.score > 0 ? (full ? Math.min(PARTY.coins.max, PARTY.coins.base + a.score * PARTY.coins.each) : n < PARTY.paid + PARTY_MORE ? PARTY.coins.more : 0) : 0;
  st.party = { day, n: n + 1, at: now, best: best ? { ...p.best, [a.game]: a.score } : p.best, ...(id ? { id } : {}) };
  stat(st, 'parties', 1);
  if (players > 1 && place === 1) stat(st, 'partyWins', 1);
  if (coins) coinsMut(st, coins, ev);
  addXp(st, full ? PARTY.xp.paid : PARTY.xp.more, ev);
  ev.push({ type: 'party', game: a.game, score: a.score, players, place, coins, best, full });
}

/* ---------- 一局怎么排（各人的浏览器拿同一个种子，算出来一模一样，不用谁来当裁判） ----------
   时间都是从开局那一刻数的毫秒。落在哪儿只给一个 0..1 的数，换成地图上的位置是 world/party.js 的事。 */
export const STAR = { n: 60, everyMs: 930, fallMs: 1100, lifeMs: 9000, big: 3, gapMs: 120 };
/** 抢星星：60 颗，每 12 颗里有一颗大的（值 3 颗）。→ [{ at 落地, end 到这时没人捡就没了, big, r }] */
export function starPlan(seed) {
  const out = [];
  for (let i = 0; i < STAR.n; i++) {
    const at = Math.round(500 + i * STAR.everyMs + randAt(seed, i * 3) * 700);
    const lucky = 4 + Math.floor(randAt(seed, 9000 + Math.floor(i / 12)) * 8);
    out.push({ at, end: Math.min(PARTY.games.star.ms, at + STAR.lifeMs), big: i % 12 === lucky, r: randAt(seed, i * 3 + 1) });
  }
  return out;
}
/** 大史莱姆：多厚的血看有几个人动手（开局 20 秒以内打过第一下的才算），一个人也打得完 */
export const BOSS = { hp: 36, more: 28, joinMs: 20000, hitMs: 300, idleMs: 2700, warnMs: 800, airMs: 900 };
export const bossMax = (hitters) => BOSS.hp + BOSS.more * Math.max(0, Math.min(30, hitters) - 1);
/** 它什么时候跳：→ [{ warn 缩下去（地上亮红圈）, jump 离地, land 砸下来, r, r2 }]，第 0 下是开局从天上掉下来 */
export function slimePlan(seed) {
  const out = [{ warn: -BOSS.warnMs - BOSS.airMs, jump: -BOSS.airMs, land: 0, r: 0, r2: 0 }];
  for (let i = 1, t = 0; ; i++) {
    const warn = Math.round(t + BOSS.idleMs + randAt(seed, i * 3) * 700), jump = warn + BOSS.warnMs, land = jump + BOSS.airMs;
    if (land > PARTY.games.slime.ms - 500) return out;
    out.push({ warn, jump, land, r: randAt(seed, i * 3 + 1), r2: randAt(seed, i * 3 + 2) });
    t = land;
  }
}
/** 领奖报的分：星星就是自己的颗数，打史莱姆按打中的下数折算，打倒了大家都多 3 分，最多 30。星星一局最多就那么些颗，不封顶（铜板另有上限） */
export function partyScore(game, n, won) {
  n = Number.isFinite(n) && n > 0 ? Math.floor(n) : 0;
  if (!n) return 0;
  return game === 'slime' ? Math.min(30, Math.ceil(n * 0.55) + (won ? 3 : 0)) : Math.min(STAR.n + Math.ceil(STAR.n / 12) * (STAR.big - 1), n);
}
