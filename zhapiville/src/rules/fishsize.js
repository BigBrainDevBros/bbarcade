/* 鱼的长度：量多长、算哪一档。档次只看长度，界面上的尺子和规则用的是同一把。 */
import { FISH, FISH_SIZE, FISH_KIND } from '../data/content.js';
import { has } from './core.js';

const r1 = (v) => Math.round(v * 10) / 10;

/** 物品 id → { base, grade }；不是鱼返回 null */
export function fishKind(id) { return typeof id === 'string' && has(FISH_KIND, id) ? FISH_KIND[id] : null; }

/** 这种鱼的几条线（厘米）：{ min, max, big 从这儿起算大, giant 从这儿起算巨型, top 最长能到 } */
export function fishMarks(base) {
  const [min, max] = FISH[base].size;
  return { min, max, big: r1(min + (max - min) * FISH_SIZE.bigAt), giant: r1(max * FISH_SIZE.giantLen[0]), top: r1(max * FISH_SIZE.giantLen[1]) };
}

/** 这么长算第几档：0 普通 / 1 大 / 2 巨型 */
export function fishGrade(base, size) {
  const m = fishMarks(base);
  return size >= m.giant ? 2 : size >= m.big ? 1 : 0;
}

/** 掷一条鱼的长度。q 0..1 打得多好；rGiant、rLen 两个 0..1 的随机数 */
export function rollSize(base, q, rGiant, rLen) {
  const m = fishMarks(base), S = FISH_SIZE;
  if (rGiant < S.giantP * q * q) return r1(m.giant + (m.top - m.giant) * rLen);
  return r1(m.min + (m.max - m.min) * Math.min(1, S.skill * q + S.luck * rLen));
}
