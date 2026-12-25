/* 自行车的数（规则、联机、世界、地图、测试都从这里拿）。每个人都有一辆，不用买，也没有人卖。 */
export const BIKE = {
  ride: 2.25,            // 骑着是走路的几倍：比最好的金翅靴按着 Shift（2 倍）还快一点
  ramp: 0.35,            // 蹬起来几秒到全速
  awayMs: 10 * 60000,    // 停在外头，离开它这么久，它自己回家
};
export const BIKE_COLORS = 6;                     // assets/bike.png 里有几种颜色：按账号定，谁看都一样

// 车能停的地方，和每个地方有多大（格）。世界那边的大小在 world/atlas.js 的 SIZE、roadLen，规则不去引用画面的东西，所以这里自己记一份（测试会对一遍）
export const BIKE_LAND = { plaza: [50, 38], town: [68, 54], street: [68, 54], wild: [60, 46], wild2: [56, 42], wild3: [48, 40], road: [68, 30] };
const NEAR_ROAD = 16;                             // 头两段路（广场到头两个镇）只有这么长

/** 'town:T1' 这样的地方里有没有 (x, y) 这个点（像素，整数）。地方不认识、坐标出了边都不算 */
export function bikeSpot(at, x, y) {
  if (typeof at !== 'string' || !Number.isInteger(x) || !Number.isInteger(y)) return false;
  const m = /^(?:(plaza)|(town|wild|wild2|wild3):T([1-9]\d{0,3})|(street):T1-[1-9]\d?|(road):([1-9]\d{0,3}))$/.exec(at); if (!m) return false;
  const [w, h] = BIKE_LAND[m[1] || m[2] || m[4] || m[5]], tall = m[5] && Number(m[6]) <= 2 ? NEAR_ROAD : h;
  return x >= 0 && y >= 0 && x <= w * 16 && y <= tall * 16;
}

/* 跟着位置一起报给别人的那一小截：
     ''                  车在自己家
     'r3'                正骑着；后面那个数每按一次铃换一个，别人看它变了就知道响了一声
     'road:1,650,200,1'  停在哪儿：地方、x、y、车头朝左（1）还是朝右（0）
   老页面不认识这一栏，会自己丢掉。 */
/** 别人发来的先洗一遍，不像样的当车在家 */
export function bikeTag(v) { return typeof v === 'string' && v.length <= 32 && (/^r\d$/.test(v) || parked(v)) ? v : ''; }
/** 'road:1,650,200,1' → { at, x, y, f }；不是停着的是 null */
export function parked(v) {
  const m = /^([a-z0-9]{4,6}(?::T?\d{1,4}(?:-\d{1,2})?)?),(\d{1,4}),(\d{1,4}),([01])$/.exec(String(v || '')); if (!m) return null;
  const x = Number(m[2]), y = Number(m[3]); return bikeSpot(m[1], x, y) ? { at: m[1], x, y, f: Number(m[4]) } : null;
}
export const tagOf = (b) => (b ? b.at + ',' + b.x + ',' + b.y + ',' + (b.f ? 1 : 0) : '');
