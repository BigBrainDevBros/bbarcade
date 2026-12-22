/* 确定性随机数：状态里存 { s: 种子, n: 计数器 }，第 n 个随机数 = hash(s, n)。
   不用 Math.random()，这样服务器拿同一个状态重放同一个动作，掷出来的点数一模一样，
   客户端的预演也和服务器的结果对得上。 */

// 32 位整数混合（splitmix32 风格），对相邻的 n 也能打得很散
function mix(a) {
  a = (a + 0x9e3779b9) | 0;
  a = Math.imul(a ^ (a >>> 16), 0x85ebca6b);
  a = Math.imul(a ^ (a >>> 13), 0xc2b2ae35);
  a ^= a >>> 16;
  return a >>> 0;
}

/** 字符串 → 32 位无符号整数（FNV-1a），用来从 uid 造种子 */
export function hashStr(str) {
  let h = 0x811c9dc5;
  str = String(str);
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}

/** 第 n 个 [0,1) 随机数（纯函数） */
export function randAt(seed, n) {
  return mix(mix(seed >>> 0) ^ Math.imul(n + 1, 0x27d4eb2d)) / 4294967296;
}

/** 从（已经克隆过的、可以改的）状态里取下一个随机数，计数器 +1 */
export function next(st) {
  if (!st.rng || typeof st.rng.s !== 'number') st.rng = { s: hashStr(st.uid || 'x'), n: 0 };
  const r = randAt(st.rng.s, st.rng.n);
  st.rng.n += 1;
  return r;
}

/** [lo, hi] 里的整数 */
export function nextInt(st, lo, hi) {
  return lo + Math.floor(next(st) * (hi - lo + 1));
}

/** 按权重挑一个：items = [{ w, ... }]，返回其中一个 */
export function pick(st, items) {
  let sum = 0;
  for (const it of items) sum += Math.max(0, it.w);
  let r = next(st) * sum;
  for (const it of items) {
    r -= Math.max(0, it.w);
    if (r < 0) return it;
  }
  return items[items.length - 1];
}

/** 16 位十六进制的小令牌（钓鱼用），也走确定性随机 */
export function token(st) {
  const a = Math.floor(next(st) * 4294967296).toString(16).padStart(8, '0');
  const b = Math.floor(next(st) * 4294967296).toString(16).padStart(8, '0');
  return a + b;
}
