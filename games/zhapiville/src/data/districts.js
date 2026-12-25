/* 全镇分三种区：住宅、商业、公共。哪儿是哪种区都写在这里，地图的铺装和边界、大地图上的颜色、小镇管理里的图都照它来。
   rects 是 [x0, y0, x1, y1]（格，含头含尾，各自地图里的坐标）；没写到的地方是绿化带和路。 */
export const KINDS = {
  home:   { name: '住宅区', color: '#8FBF5A', ink: '#3F6A35' },
  shop:   { name: '商业区', color: '#F0B24A', ink: '#8A4B1E' },
  public: { name: '公共区', color: '#6FBFC4', ink: '#2B5F73' },
};
const HOMES_TOWN = [[2, 1, 52, 14], [2, 19, 14, 32], [41, 19, 53, 32], [2, 36, 52, 49]];
export const DISTRICTS = {
  town: [
    { id: 'square', kind: 'shop', name: '集市', rects: [[16, 18, 39, 32]] },
    ...HOMES_TOWN.map((r, i) => ({ id: 'home' + i, kind: 'home', name: '住宅区', rects: [r] })),
    { id: 'river', kind: 'public', name: '河滨', rects: [[54, 1, 66, 52]] },
  ],
  plaza: [{ id: 'market', kind: 'shop', name: '广场', rects: [[1, 1, 48, 36]] }],
  mix: [
    { id: 'north', kind: 'home', name: '住宅区', rects: [[3, 1, 64, 14]] },
    { id: 'west', kind: 'home', name: '住宅区', rects: [[3, 19, 15, 32]] },
    { id: 'east', kind: 'home', name: '住宅区', rects: [[52, 19, 64, 32]] },
    { id: 'park', kind: 'public', name: '公园', rects: [[17, 18, 50, 32]] },
    { id: 'south', kind: 'home', name: '住宅区', rects: [[3, 36, 64, 49]] },
  ],
  one: [{ id: 'north', kind: 'home', name: '住宅区', rects: [[1, 1, 66, 14]] }, { id: 'mid', kind: 'home', name: '住宅区', rects: [[1, 18, 66, 32]] }, { id: 'south', kind: 'home', name: '住宅区', rects: [[1, 36, 66, 49]] }],
};
DISTRICTS.duo = DISTRICTS.one;
/** 一张图里这一格是什么区：{ id, kind, name } 或 null。kind 是 'town' | 'plaza'，街用它的排法名 */
export function districtAt(map, x, y) { for (const d of DISTRICTS[map] || []) for (const [a, b, c, e] of d.rects) if (x >= a && x < c + 1 && y >= b && y < e + 1) return d; return null; }
