/* 小城的时间。规则里所有时间都是传进来的毫秒时间戳 now（服务器时间），这里从不读系统时钟，
   这样服务器重放同一个动作得到同一个结果。

   约定（CONTENT.md）：时区固定 UTC+8；一天从 04:00 开始；现实一周 = 一季，周一 04:00 换季。
   起点选 2024-01-01（周一）04:00 UTC+8 = 2023-12-31T20:00Z，第 0 天就是春季第 0 天。 */

export const DAY_MS = 24 * 60 * 60 * 1000;
export const ORIGIN = Date.UTC(2023, 11, 31, 20, 0, 0); // 2024-01-01 04:00 UTC+8，周一
export const SEASONS = ['spring', 'summer', 'autumn', 'winter'];

// 负数也要取对：服务器时间不会早于 2024 年，但测试里可能会传奇怪的值，别让季节变成 undefined
const mod = (a, b) => ((a % b) + b) % b;

/** 从起点算的第几天（04:00 换日） */
export function dayIndex(now) {
  return Math.floor((now - ORIGIN) / DAY_MS);
}

/** 'spring' | 'summer' | 'autumn' | 'winter' */
export function season(now) {
  return SEASONS[mod(Math.floor(dayIndex(now) / 7), 4)];
}

/** 这一季的第几天，0..6 */
export function seasonDay(now) {
  return mod(dayIndex(now), 7);
}

/** 第几年（从 0 开始），给界面显示“第 2 年 夏 第 3 天” */
export function year(now) {
  return Math.floor(dayIndex(now) / 28);
}

/** 这一天 04:00 的时间戳 */
export function dayStart(now) {
  return ORIGIN + dayIndex(now) * DAY_MS;
}

/** 离下一次 04:00 还有多少毫秒（> 0） */
export function msToNextDay(now) {
  return dayStart(now) + DAY_MS - now;
}

/** 离下一次换季还有多少毫秒 */
export function msToNextSeason(now) {
  return msToNextDay(now) + (6 - seasonDay(now)) * DAY_MS;
}
