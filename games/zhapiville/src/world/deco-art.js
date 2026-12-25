/* 牌子和圣诞装饰的像素：全是在内存里一点一点画出来的，不碰 DOM、不碰 Three.js。
   浏览器里由 deco.js 调用（画到画布上当一张图集），node 里也能直接跑（做预览图用），两边画出来一模一样。
   图像都用 { width, height, data } 这种形状（和 ImageData 一样），颜色写成 '#RRGGBB'。

   对外：
     buildDecoAtlas({ props, xmas, measure })  画出整张图集：门牌、店招、圣诞树、彩灯、花环…
     decorateMap(map, deco)                    往一张地图的物件里加牌子和装饰，返回牌子上要写的字
     homeSign(deco, text, mine)                门牌换字时挑一块合适宽度的板子
     snowTerrain(img, frames) / snowCaps(img, frames, names)   给地面撒薄雪、给屋顶树梢盖一层雪
     twinkle(img, deco, step)                  彩灯和星星闪一下（改图集里那几个像素） */

/* ---------------- 调色板（和现有美术一致） ---------------- */
const C = {
  ol: '#2B2228',                     /* 描边 */
  cream0: '#FFF4DF', cream: '#FFE2A8', cream2: '#E5B565', creamS: '#F1DDB9',
  woodL: '#D29A68', wood: '#B07A4F', woodD: '#7E5131', woodDD: '#4A3020',
  leafL: '#7CC576', leaf: '#5BA85A', leafD: '#3E8948', leafDD: '#2F6B3C',
  red: '#D9483B', redD: '#A8352E', redL: '#F27C6E',
  gold: '#F0C04B', goldL: '#FFF1A8', goldD: '#C98A2B', orange: '#F0A04B',
  blue: '#5B9BD5', blueL: '#A8D4FF', blueD: '#2E5A8A',
  purple: '#8A6FB0', purpleL: '#C2A8E6',
  snow: '#F7FBFF', snowS: '#D9E6F2', snowSS: '#B9CCDE',
};
export const SIGN_INK = '#4A3020';    /* 牌子上的字 */
export const SIGN_INK_MUTED = '#9A7A5C';

/* ---------------- 小工具 ---------------- */
const rgbCache = new Map();
function rgb(hex) {
  let v = rgbCache.get(hex);
  if (!v) { v = [parseInt(hex.slice(1, 3), 16), parseInt(hex.slice(3, 5), 16), parseInt(hex.slice(5, 7), 16)]; rgbCache.set(hex, v); }
  return v;
}
export function newImg(w, h) {
  if (typeof ImageData !== 'undefined') return new ImageData(w, h);
  return { width: w, height: h, data: new Uint8ClampedArray(w * h * 4) };
}
function put(img, x, y, hex, a = 255) {
  if (x < 0 || y < 0 || x >= img.width || y >= img.height) return;
  const c = rgb(hex), i = (y * img.width + x) * 4, d = img.data;
  d[i] = c[0]; d[i + 1] = c[1]; d[i + 2] = c[2]; d[i + 3] = a;
}
function alphaAt(img, x, y) { return x < 0 || y < 0 || x >= img.width || y >= img.height ? 0 : img.data[(y * img.width + x) * 4 + 3]; }
function hexAt(img, x, y) { const d = img.data, i = (y * img.width + x) * 4; return '#' + [d[i], d[i + 1], d[i + 2]].map((v) => v.toString(16).padStart(2, '0')).join('').toUpperCase(); }
function rect(img, x, y, w, h, hex) { for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) put(img, x + i, y + j, hex); }
/* 一个格子一个字母的小图案：'.' 是透明，其余查 pal */
function pattern(img, x0, y0, rows, pal) {
  rows.forEach((row, y) => { for (let x = 0; x < row.length; x++) { const k = row[x]; if (k !== '.' && k !== ' ' && pal[k]) put(img, x0 + x, y0 + y, pal[k]); } });
}
/* 给不透明的形状描一圈 1 像素的边（只看上下左右，角上不描，边缘才圆润） */
function outline(img, hex = C.ol) {
  const w = img.width, h = img.height, out = [];
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    if (alphaAt(img, x, y) === 255) continue;
    if (alphaAt(img, x - 1, y) === 255 || alphaAt(img, x + 1, y) === 255 || alphaAt(img, x, y - 1) === 255 || alphaAt(img, x, y + 1) === 255) out.push(x, y);
  }
  for (let i = 0; i < out.length; i += 2) put(img, out[i], out[i + 1], hex);
}
const hash2 = (x, y) => { let h = (x * 374761393 + y * 668265263) | 0; h = (h ^ (h >>> 13)) * 1274126177; return (h ^ (h >>> 16)) >>> 0; };
/* 从别的图集里抠一块小图标：bg 里的颜色当透明（抠掉原来牌子的底色） */
function grabIcon(src, frame, rx, ry, rw, rh, bg) {
  const skip = new Set(bg.map((s) => s.toUpperCase()));
  let x0 = 1e9, y0 = 1e9, x1 = -1, y1 = -1;
  const keep = (x, y) => alphaAt(src, frame.x + x, frame.y + y) === 255 && !skip.has(hexAt(src, frame.x + x, frame.y + y));
  for (let y = ry; y < ry + rh; y++) for (let x = rx; x < rx + rw; x++) if (keep(x, y)) { x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y); }
  if (x1 < 0) return null;
  const im = newImg(x1 - x0 + 1, y1 - y0 + 1);
  for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) if (keep(x, y)) put(im, x - x0, y - y0, hexAt(src, frame.x + x, frame.y + y));
  return im;
}
function blit(dst, src, dx, dy) {
  for (let y = 0; y < src.height; y++) for (let x = 0; x < src.width; x++) {
    const i = (y * src.width + x) * 4, a = src.data[i + 3]; if (!a) continue;
    const tx = dx + x, ty = dy + y; if (tx < 0 || ty < 0 || tx >= dst.width || ty >= dst.height) continue;
    const j = (ty * dst.width + tx) * 4; dst.data[j] = src.data[i]; dst.data[j + 1] = src.data[i + 1]; dst.data[j + 2] = src.data[i + 2]; dst.data[j + 3] = a;
  }
}

/* ---------------- 牌子 ---------------- */
/* 店招：和种子铺原来那块一个样子（圆角、上面一道亮边、下面一道暗边） */
function plaqueCream(w, h) {
  const im = newImg(w, h);
  for (let y = 0; y < h; y++) {
    const e = Math.min(y, h - 1 - y), inset = e === 0 ? 2 : e === 1 ? 1 : 0;
    for (let x = inset; x < w - inset; x++) {
      const edge = x === inset || x === w - 1 - inset || e === 0;
      put(im, x, y, edge ? C.ol : y === 1 ? C.cream0 : y === h - 2 ? C.cream2 : C.cream);
    }
  }
  return im;
}
/* 牌坊上的匾：描边里面一圈深金色的框，和牌坊原来的匾一样 */
function plaqueGate(w, h) {
  const im = newImg(w, h);
  for (let y = 0; y < h; y++) {
    const e = Math.min(y, h - 1 - y), inset = e === 0 ? 2 : e === 1 ? 1 : 0;
    for (let x = inset; x < w - inset; x++) {
      const edge = x === inset || x === w - 1 - inset || e === 0;
      const frame = !edge && (e === 1 || x === inset + 1 || x === w - 2 - inset);
      put(im, x, y, edge ? C.ol : frame ? C.cream2 : y === 2 ? C.cream0 : C.cream);
    }
  }
  return im;
}
/* 门牌：木框、奶油色的板面，下面两根小木桩插在地上 */
function homeBoard(w, heart) {
  const bh = 12, post = 4, im = newImg(w, bh + post + 1);
  for (let y = 0; y < bh; y++) for (let x = 0; x < w; x++) {
    const corner = (y === 0 || y === bh - 1) && (x === 0 || x === w - 1); if (corner) continue;
    const edge = y === 0 || y === bh - 1 || x === 0 || x === w - 1;
    let c;
    if (edge) c = C.ol;
    else if (y === 1) c = C.woodL;
    else if (y === bh - 2) c = C.woodD;
    else if (x === 1) c = C.wood;
    else if (x === w - 2) c = C.woodD;
    else c = y === 2 ? C.cream0 : y === bh - 3 ? C.creamS : C.cream;
    put(im, x, y, c);
  }
  /* 板子两头钉子 */
  put(im, 2, 2, C.woodD); put(im, w - 3, 2, C.woodD);
  /* 两根木桩 + 地上一点影子 */
  for (const px of [Math.round(w * 0.25) - 1, Math.round(w * 0.75) - 1]) {
    for (let y = bh; y < bh + post; y++) { put(im, px - 1, y, C.ol); put(im, px, y, C.wood); put(im, px + 1, y, C.woodD); put(im, px + 2, y, C.ol); }
    for (let x = px - 2; x <= px + 3; x++) put(im, x, bh + post, C.ol, 89);
  }
  if (heart) pattern(im, 3, 4, ['.r.r.', 'rRrrr', 'rrrrr', '.rrr.', '..r..'], { r: C.red, R: C.redL });
  return im;
}
/* 有两根柱子撑着的横牌（木工台、裁缝台、电车站）：柱子往下伸 postLen */
function headerBoard(w, h, postLen, postXs) {
  const im = newImg(w, h + postLen);
  for (const px of postXs) for (let y = h - 1; y < h + postLen; y++) { put(im, px - 1, y, C.ol); put(im, px, y, C.wood); put(im, px + 1, y, C.woodD); put(im, px + 2, y, C.ol); }
  blit(im, plaqueCream(w, h), 0, 0);
  return im;
}

/* 各处牌子：贴在哪个物件上、写什么、多大的字。
   cx / top 是相对那个物件图的坐标（牌子中线、牌子上沿）；behind 表示牌子画在物件后面（柱子被物件挡住一截）。 */
const SIGNS = {
  seed_shop:    { text: '种子铺', size: 7, cx: 24, top: 9, h: 13, minW: 24, icon: ['seed_shop', 20, 12, 7, 7, ['#FFE2A8']] },
  station:      { text: '收购站', size: 7, cx: 34.5, top: 0, h: 13, minW: 31, icon: ['station', 22, 2, 9, 9, ['#F1DDB9', '#FFF4DF']] },
  market_hall:  { text: '交易行', size: 8, cx: 49.5, top: 1, h: 20, minW: 41, icon: ['market_hall', 44, 3, 18, 10, ['#FFE2A8']] },
  market_board: { text: '交易行', size: 6, cx: 24, top: -5, h: 12, minW: 22 },
  notice_board: { text: '留言板', size: 6, cx: 12, top: -5, h: 12, minW: 22 },
  project_sign: { text: '小镇工程', size: 6, cx: 12, top: -6, h: 12, minW: 22 },
  workbench:    { text: '锻造台', size: 6, cx: 16, top: -10, h: 12, header: true },
  loom:         { text: '裁缝台', size: 6, cx: 16, top: -9, h: 12, header: true },
  tram_stop:    { text: '电车站', size: 6, cx: 26, top: 1, h: 12, header: true, behind: true },
};
/* 牌坊上的字：哪张图里的哪座牌坊（一道门只有往里走的那一侧立牌坊，回来那一侧是指路牌，见 maps.js 的 openWild） */
const GATE_TEXT = { 'town:gate_wild': '去野外', 'wild:gate_wild2': '去深林', 'wild2:gate_wild3': '去雪山' };
const HOME_SIZE = 6, HOME_MIN = 20, HOME_MAX = 50;

/* ---------------- 大路上的东西：指路牌、路障、道口、木桥 ---------------- */
/* 指路牌：一根木桩钉一两块板子，箭头画在板子上，字另写。左右方向的板子一头削尖。
   返回 { im, ax, ay, boards:[{ tx, ty, w }] }；tx、ty 是字的中心 */
const ARROW = {
  u: ['...a...', '..aaa..', '.aaaaa.', 'aaaaaaa', '..aaa..', '..aaa..', '..aaa..'],
  d: ['..aaa..', '..aaa..', '..aaa..', 'aaaaaaa', '.aaaaa.', '..aaa..', '...a...'],
  l: ['...a...', '..aa...', '.aaaaaa', 'aaaaaaa', '.aaaaaa', '..aa...', '...a...'],
};
function wayPost(way, bw) {
  const bh = 12, ups = way === 'ud' ? ['u', 'd'] : [way], W = bw + 4, H = 5 + ups.length * (bh + 1) + 9;
  const im = newImg(W, H), cx = W >> 1, boards = [];
  /* 木桩：左亮右暗，顶上一个小圆头，脚下一点影子和两撮草 */
  for (let y = 1; y < H - 1; y++) { put(im, cx - 3, y, C.ol); put(im, cx - 2, y, C.woodL); put(im, cx - 1, y, C.wood); put(im, cx, y, C.wood); put(im, cx + 1, y, C.woodD); put(im, cx + 2, y, C.ol); }
  for (let x = cx - 2; x <= cx + 1; x++) { put(im, x, 0, C.ol); put(im, x, H - 2, C.woodDD); }
  for (let x = cx - 5; x <= cx + 5; x++) if (!alphaAt(im, x, H - 1)) put(im, x, H - 1, C.ol, 89);
  for (const [x, y, c] of [[cx - 5, 2, C.leaf], [cx - 4, 3, C.leafL], [cx - 4, 2, C.leafD], [cx + 3, 3, C.leaf], [cx + 4, 2, C.leafD], [cx + 5, 3, C.leafL]]) put(im, x, H - y, c);
  ups.forEach((k, i) => {
    const y0 = 3 + i * (bh + 1), x0 = ups.length > 1 ? (i ? 3 : 1) : 2, tip = k === 'l' ? 4 : 0;
    for (let y = 0; y < bh; y++) {
      /* 左边削尖的那一头：离中线越远缩得越多 */
      const cut = tip ? Math.max(0, Math.round(Math.abs(y - (bh - 1) / 2) - 1)) : y === 0 || y === bh - 1 ? 1 : 0, x1 = bw - (y === 0 || y === bh - 1 ? 1 : 0);
      for (let x = cut; x < x1; x++) {
        const edge = y === 0 || y === bh - 1 || x === cut || x === x1 - 1 || (tip && x === cut + 1 && Math.abs(y - (bh - 1) / 2) > 2 && cut > 0 && x < 3);
        put(im, x0 + x, y0 + y, edge ? C.ol : y === 1 ? C.cream0 : y === bh - 2 ? C.cream2 : y === bh - 3 ? C.creamS : C.cream);
      }
    }
    /* 木纹和两颗钉子 */
    for (const [x, y] of [[bw - 9, 8], [bw - 8, 8], [bw - 5, 3], [bw - 4, 3]]) put(im, x0 + x, y0 + y, C.creamS);
    put(im, x0 + bw - 3, y0 + 2, C.goldD); put(im, x0 + bw - 3, y0 + bh - 4, C.goldD);
    const col = k === 'u' ? C.blueD : k === 'd' ? C.redD : C.leafD;
    pattern(im, x0 + 3, y0 + 3, ARROW[k].slice(0, 7), { a: col });
    boards.push({ tx: x0 + 11 + (bw - 14) / 2, ty: y0 + bh / 2, w: bw });
  });
  return { im, ax: cx, ay: H - 1, boards };
}
/* 路障：两根红白相间的横杠架在木腿上，正中一块牌子，两头各一盏小黄灯 */
function barricade() {
  const W = 66, H = 34, im = newImg(W, H);
  const leg = (x) => { for (let y = 8; y < H - 1; y++) { put(im, x, y, C.ol); put(im, x + 1, y, C.woodL); put(im, x + 2, y, C.wood); put(im, x + 3, y, C.woodD); put(im, x + 4, y, C.ol); } for (let k = 0; k < 5; k++) { put(im, x + k, H - 2, C.ol); put(im, x + k - 1, H - 1, C.ol, 89); put(im, x + k + 1, H - 1, C.ol, 89); } };
  leg(6); leg(W - 11);
  const bar = (y0) => { for (let y = 0; y < 7; y++) for (let x = 1; x < W - 1; x++) { const edge = y === 0 || y === 6 || x === 1 || x === W - 2; if (edge && (y === 0 || y === 6) && (x === 1 || x === W - 2)) continue; const red = ((x + y) >> 3) % 2 === 0; put(im, x, y0 + y, edge ? C.ol : red ? (y === 1 ? C.redL : y === 5 ? C.redD : C.red) : y === 1 ? '#FFFFFF' : y === 5 ? C.creamS : C.cream0); } };
  bar(13); bar(22);
  for (const x of [6, W - 11]) { rect(im, x, 6, 5, 6, C.ol); rect(im, x + 1, 7, 3, 4, C.gold); put(im, x + 1, 7, C.goldL); put(im, x + 2, 7, C.goldL); put(im, x + 1, 8, C.goldL); put(im, x + 3, 10, C.goldD); put(im, x + 2, 5, C.ol); rect(im, x, 12, 5, 1, C.ol); }
  const bw = 46, bx = (W - bw) / 2; blit(im, plaqueCream(bw, 14), bx, 0);
  for (const x of [bx + 5, bx + bw - 7]) rect(im, x, 13, 2, 1, C.woodD);
  return { im, ax: W / 2, ay: H - 2, foot: [62, 6], boards: [{ tx: W / 2, ty: 7, w: bw }] };
}
/* 土堆：左边受光，上面插着一把铲子，边上滚着两块石头 */
function dirtPile() {
  const W = 30, H = 26, im = newImg(W, H), cx = 14, base = H - 3, top = [];
  for (let x = 2; x < W - 2; x++) { const u = (x - cx) / 13; top[x] = base - Math.round(11 * Math.pow(Math.max(0, 1 - u * u), 0.75) - (x > 16 && x < 21 ? 1 : 0)); }
  for (let x = 2; x < W - 2; x++) for (let y = top[x]; y <= base; y++) {
    const d = y - top[x], shade = x - cx + d * 0.5, n = hash2(x * 3, y * 5) % 13;
    put(im, x, y, d === 0 || (d === 1 && x < cx) ? '#EBD3A6' : shade > 6 ? (n < 2 ? '#8A6440' : '#A67C50') : shade > 1 ? (n < 2 ? '#A67C50' : '#BF9566') : n < 2 ? '#C39A69' : '#D8B480');
  }
  /* 铲子：斜插着，木柄加横把手 */
  for (let k = 0; k < 12; k++) { const x = 17 + (k >> 2), y = 13 - k; put(im, x, y, C.woodL); put(im, x + 1, y, C.woodD); }
  rect(im, 17, 1, 7, 2, C.wood); rect(im, 17, 1, 7, 1, C.woodL);
  outline(im);
  for (const x of [5, 21]) { rect(im, x, base - 2, 5, 4, C.ol); rect(im, x + 1, base - 1, 3, 2, '#B9B3AA'); put(im, x + 1, base - 1, '#E9E4DC'); put(im, x + 3, base, '#8B8680'); put(im, x, base - 2, x < cx ? '#D8B480' : '#A67C50'); put(im, x + 4, base - 2, x < cx ? '#D8B480' : '#A67C50'); }
  for (let x = 2; x < W - 1; x++) if (!alphaAt(im, x, H - 1)) put(im, x, H - 1, C.ol, 89);
  return { im, ax: cx, ay: H - 2, foot: [22, 6] };
}
/* 道口牌：叉形的白板、红边，杆上一对小红灯 */
function railSign() {
  const W = 21, H = 36, im = newImg(W, H), cx = 10;
  for (let y = 10; y < H - 1; y++) { put(im, cx - 2, y, C.ol); put(im, cx - 1, y, '#8D94A6'); put(im, cx, y, '#6B7186'); put(im, cx + 1, y, '#4C5166'); put(im, cx + 2, y, C.ol); }
  rect(im, cx - 4, H - 4, 9, 3, C.ol); rect(im, cx - 3, H - 4, 7, 2, '#6B7186'); rect(im, cx - 3, H - 4, 3, 1, '#8D94A6');
  for (let x = cx - 5; x <= cx + 5; x++) put(im, x, H - 1, C.ol, 89);
  const cross = newImg(W, 17), arm = (s) => { for (let k = -7; k <= 7; k++) for (let w = -1; w <= 1; w++) { const x = cx + k + (s > 0 ? w : -w), y = 8 + Math.round(k * s * 0.72) + 0; put(cross, cx + k, y + w, Math.abs(k) > 5 ? C.red : w < 0 ? '#FFFFFF' : w === 0 ? C.cream0 : C.snowS); void x; } };
  arm(1); arm(-1); outline(cross); blit(im, cross, 0, 0);
  for (const x of [cx - 7, cx + 3]) { rect(im, x, 18, 5, 5, C.ol); put(im, x, 18, C.ol, 0); put(im, x + 4, 18, C.ol, 0); put(im, x, 22, C.ol, 0); put(im, x + 4, 22, C.ol, 0); rect(im, x + 1, 19, 3, 3, C.red); put(im, x + 1, 19, C.redL); put(im, x + 3, 21, C.redD); }
  return { im, ax: cx, ay: H - 2, foot: [4, 3] };
}
/* 道口：铁轨中间和两边铺的木板，正好盖住三格轨道、露出两条钢轨。轨道瓦片里钢轨在第 5~6、11~12 行（从 0 数）（见 terrain 的 tram_track） */
function crossing() {
  const W = 46, H = 19, im = newImg(W, H);
  const plank = (y0, h, off) => { for (let y = 0; y < h; y++) for (let x = 0; x < W; x++) { const j = (x + off) % 12, edge = x === 0 || x === W - 1; put(im, x, y0 + y, edge ? C.ol : j === 0 ? C.woodDD : y === 0 ? C.woodL : y === h - 1 ? C.woodD : hash2(x >> 2, y0 + y) % 7 === 0 ? '#A0704A' : C.wood); } };
  plank(0, 5, 0); plank(7, 4, 6); plank(13, 5, 2);
  for (const y of [5, 11]) for (let x = 0; x < W; x++) { put(im, x, y, '#E6E9F0'); put(im, x, y + 1, '#6B7186'); }
  for (let x = 1; x < W - 1; x++) put(im, x, H - 1, C.ol, 120);
  return { im, ax: W / 2, ay: H };
}
/* 小溪上的木桥（人南北走）：横板，两边扶手，四根桥头柱。宽两格加扶手，长四格 */
function footBridge() {
  const W = 42, H = 68, im = newImg(W, H);
  for (let y = 2; y < H - 4; y++) for (let x = 4; x < W - 4; x++) { const k = (y - 2) % 6, i = Math.floor((y - 2) / 6); put(im, x, y, k === 5 ? C.woodD : k === 0 ? '#DDAA78' : hash2((x >> 3) + i * 3, i) % 6 === 0 ? '#C68E5E' : C.woodL); }
  for (let y = 2; y < H - 4; y += 6) { put(im, 8, y + 2, C.woodD); put(im, W - 9, y + 2, C.woodD); }
  /* 两头搭在岸上的台阶板 */
  for (const y of [0, H - 5]) for (let x = 5; x < W - 5; x++) { put(im, x, y, C.ol); put(im, x, y + 1, y ? C.wood : '#DDAA78'); if (y) { put(im, x, y + 2, C.woodD); put(im, x, y + 3, C.ol); } }
  for (const x0 of [0, W - 5]) for (let y = 3; y < H - 3; y++) { put(im, x0, y, C.ol); put(im, x0 + 1, y, C.woodL); put(im, x0 + 2, y, C.wood); put(im, x0 + 3, y, C.woodD); put(im, x0 + 4, y, C.ol); }
  /* 扶手在桥板上投一道影子 */
  for (let y = 5; y < H - 6; y++) put(im, 5, y, C.wood);
  for (const x0 of [0, W - 6]) for (const y0 of [0, 21, 42, H - 10]) { rect(im, x0, y0, 6, 9, C.ol); rect(im, x0 + 1, y0 + 1, 4, 3, '#E3B383'); put(im, x0 + 1, y0 + 1, C.cream); rect(im, x0 + 1, y0 + 4, 4, 4, C.wood); rect(im, x0 + 4, y0 + 4, 1, 4, C.woodD); }
  return { im, ax: W / 2, ay: H - 1 };
}

/* ---------------- 圣诞的东西 ---------------- */
const BULB = [
  { on: C.red, hi: C.redL, off: '#8A2E27' },
  { on: C.gold, hi: C.goldL, off: '#9C6E26' },
  { on: C.leaf, hi: '#9BE08F', off: C.leafDD },
  { on: C.blue, hi: C.blueL, off: C.blueD },
];
/* 屋檐下的彩灯：一根往下垂的电线，下面挂一串小灯泡。hooks 是挂钩的 x，y0 是电线最高处 */
function stringLights(w, hooks, sag) {
  const im = newImg(w, sag + 4), bulbs = [];
  const wireY = (x) => {
    for (let k = 0; k < hooks.length - 1; k++) { const a = hooks[k], b = hooks[k + 1]; if (x >= a && x <= b) return Math.round(sag * Math.sin(Math.PI * (x - a) / (b - a))); }
    return 0;
  };
  for (let x = hooks[0]; x <= hooks[hooks.length - 1]; x++) put(im, x, wireY(x), C.ol);
  let n = 0;
  for (let k = 0; k < hooks.length - 1; k++) {
    const a = hooks[k], b = hooks[k + 1], cnt = Math.max(1, Math.round((b - a) / 4) - 1);
    for (let i = 1; i <= cnt; i++) {
      const x = Math.round(a + ((b - a) * i) / (cnt + 1)) - 1, y = Math.max(wireY(x), wireY(x + 1)) + 1;
      const kind = n % 4; n++;
      bulbs.push({ x, y, kind, seed: n * 7 + 3 });
      paintBulb(im, x, y, kind, true);
    }
  }
  return { im, bulbs };
}
function paintBulb(img, x, y, kind, on) {
  const b = BULB[kind];
  put(img, x, y, on ? b.hi : b.off); put(img, x + 1, y, on ? b.on : b.off);
  put(img, x, y + 1, on ? b.on : b.off); put(img, x + 1, y + 1, on ? b.on : b.off);
}
/* 门上的花环 */
function wreath() {
  const im = newImg(9, 10);
  pattern(im, 0, 0, [
    '..ooooo..',
    '.oLgLgGo.',
    'oLgooogGo',
    'ogo...oGo',
    'oro...oro',
    'ogGo.oGGo',
    '.ogRrRGo.',
    '..oRRRo..',
    '.oRoRoRo.',
    '..o.o.o..',
  ], { o: C.ol, L: C.leafL, g: C.leaf, G: C.leafD, r: C.red, R: C.red });
  put(im, 4, 7, C.redL);
  return im;
}
/* 路灯杆上的红蝴蝶结 */
function lampBow() {
  const im = newImg(9, 6);
  pattern(im, 0, 0, [
    '.oo...oo.',
    'oRro.orRo',
    'orrrorrro',
    '.oo.r.oo.',
    '...oro...',
    '...o.o...',
  ], { o: C.ol, r: C.red, R: C.redL });
  return im;
}
/* 星星：两张（亮的时候多几道光） */
function starPattern() {
  return ['....o....', '...oYo...', '...oyo...', 'ooooyoooo', 'oYyyyyyDo', '.oyyyyDo.', '..oyyDo..', '.oyDooDo.', '.oDo..oo.', '.oo......'];
}
/* 一棵圣诞树。big = 镇中心那棵（带礼物），否则是广场大厅门口的小一号。
   画法：几层“裙摆”从下往上叠，每层两边往外撇、底边有一个个下垂的枝尖；左边受光、右边背光，
   上一层在下一层上投一道影子；层底的枝尖上落着雪，金色彩带一层一层兜着，挂彩球和会闪的小灯。 */
function xmasTree(big) {
  const W = big ? 48 : 34, H = big ? 68 : 48;
  const im = newImg(W, H), cx = Math.floor(W / 2);
  const tiers = big
    ? [{ t: 10, b: 22, hw0: 1, hw1: 10 }, { t: 17, b: 33, hw0: 5, hw1: 15 }, { t: 27, b: 45, hw0: 8, hw1: 19 }, { t: 38, b: 57, hw0: 11, hw1: 23 }]
    : [{ t: 8, b: 18, hw0: 1, hw1: 8 }, { t: 14, b: 27, hw0: 4, hw1: 12 }, { t: 22, b: 37, hw0: 7, hw1: 16 }];
  const last = tiers[tiers.length - 1];
  /* 每层某一行的半宽：上窄下宽，越往下撇得越开 */
  const halfW = (tr, y) => { const f = Math.max(0, Math.min(1, (y - tr.t) / (tr.b - tr.t))); return Math.round(tr.hw0 + (tr.hw1 - tr.hw0) * Math.pow(f, 1.35)); };
  /* 底边的枝尖：每 4~5 像素往下垂一格 */
  const tip = (tr, x) => { const p = (x - (cx - tr.hw1) + 2) % 5; return p === 0 || p === 1; };
  /* 树干 */
  for (let y = last.b - 2; y < last.b + 5; y++) for (let x = cx - 3; x < cx + 3; x++) put(im, x, y, x < cx - 1 ? C.wood : x < cx + 1 ? C.woodD : C.woodDD);
  const lights = [];
  for (let k = tiers.length - 1; k >= 0; k--) {
    const tr = tiers[k], { t, b } = tr;
    for (let y = t; y <= b + 1; y++) {
      const hw = y > b ? tr.hw1 : halfW(tr, y);
      for (let x = cx - hw; x <= cx + hw - 1; x++) {
        if (y === b + 1 && !tip(tr, x)) continue;                 /* 垂下来的枝尖 */
        const left = x < cx, edgeL = x === cx - hw, rel = (x - cx + 0.5) / Math.max(1, hw);
        let c = left ? C.leaf : C.leafD;
        if (rel > 0.55 && !left) c = C.leafDD;                       /* 最右边一条更暗 */
        if (y >= b) c = left ? C.leafD : C.leafDD;                    /* 底边和枝尖 */
        else if (edgeL || (y <= t + 1 && left)) c = C.leafL;          /* 左沿和层顶受光 */
        else if (y <= t + 1) c = C.leaf;
        else {
          /* 针叶的一点纹理：亮面撒几点深的，暗面撒几点亮的 */
          const hs = hash2(x * 5 + k, y * 3 + 11) % 100;
          if (left && hs < 6) c = C.leafD; else if (left && hs < 10) c = C.leafL; else if (!left && hs < 5) c = C.leaf;
        }
        put(im, x, y, c);
      }
    }
    /* 下一层被这一层盖住的那两行压暗：上一层投下来的影子 */
    if (k < tiers.length - 1) {
      const nb = tiers[k + 1];
      for (let y = b + 1; y <= b + 2; y++) { const hw = halfW(nb, y); for (let x = cx - hw + 1; x <= cx + hw - 2; x++) if (alphaAt(im, x, y) && hexAt(im, x, y) !== C.leafD && !(y === b + 1 && tip(tr, x))) put(im, x, y, x < cx ? C.leafD : C.leafDD); }
    }
    /* 枝尖上的雪：落在底边上面一行，左边白、右边淡蓝，一段一段的 */
    for (let x = cx - tr.hw1; x <= cx + tr.hw1 - 1; x++) {
      const hs = hash2(x * 3 + k, b * 7 + (big ? 1 : 2)) % 10;
      if (hs < 7) put(im, x, b - 1, x < cx ? C.snow : C.snowS);
      if (hs < 3 && Math.abs(x - cx) < tr.hw1 - 2) put(im, x, b - 2, x < cx ? C.snow : C.snowS);
    }
    /* 彩带：从左沿兜到右沿，中间往下垂 */
    const gyA = t + Math.round((b - t) * 0.42), gyB = gyA + 2, sag = 2 + (k > 0 ? 1 : 0);
    for (let x = cx - tr.hw1; x <= cx + tr.hw1; x++) {
      const u = (x - (cx - tr.hw1)) / (2 * tr.hw1);
      const y = Math.round(gyA + (gyB - gyA) * u + sag * Math.sin(Math.PI * u));
      if (y >= b - 1) continue;
      const hw = halfW(tr, y);
      if (x < cx - hw + 1 || x > cx + hw - 2) continue;
      put(im, x, y, (x & 1) ? C.gold : C.goldL);
    }
    /* 彩球（2x2，左上一点高光），错开挂在彩带上下；红的最多，金、蓝、紫点缀 */
    const balls = big ? [-0.78, -0.42, -0.08, 0.26, 0.6] : [-0.66, -0.15, 0.36];
    const BALL = [[C.red, C.redL, C.redD], [C.gold, C.goldL, C.goldD], [C.red, C.redL, C.redD], [C.blue, C.blueL, C.blueD], [C.red, C.redL, C.redD], [C.purple, C.purpleL, '#5E4A80']];
    balls.forEach((p, i) => {
      const y = (i + k) % 2 ? b - 4 : t + Math.round((b - t) * 0.62) - 3, hw = halfW(tr, y), x = cx + Math.round(p * hw) - 1;
      if (x < cx - hw + 1 || x + 1 > cx + hw - 2 || y < t + 2) return;
      const col = BALL[(i * 2 + k) % BALL.length];
      put(im, x, y, col[1]); put(im, x + 1, y, col[0]); put(im, x, y + 1, col[0]); put(im, x + 1, y + 1, col[2]);
    });
    /* 会闪的小灯（单个像素） */
    const lx = big ? [-0.55, -0.05, 0.42] : [-0.45, 0.35];
    lx.forEach((p, i) => {
      const y = t + 3 + ((i * 5 + k * 3) % Math.max(2, b - t - 6)), hw = halfW(tr, y), x = cx + Math.round(p * hw);
      if (x < cx - hw + 1 || x > cx + hw - 2 || alphaAt(im, x, y) !== 255 || hexAt(im, x, y) === C.gold || hexAt(im, x, y) === C.goldL) return;
      lights.push({ x, y, seed: k * 11 + i * 5 });
      put(im, x, y, '#FFF6C8');
    });
  }
  outline(im);
  /* 星星（描边以后再画，星星自带描边） */
  const sx = cx - 5, sy = 0;
  pattern(im, sx, sy, [
    '.....o.....',
    '....oYo....',
    '....oYo....',
    'oooooyooooo',
    'oYYyyyyyyDo',
    '.ooyyyyyDo.',
    '..oyyyyDo..',
    '..oyDooDo..',
    '.oyDo.oDDo.',
    '.ooo...ooo.',
  ], { o: C.ol, y: C.gold, Y: C.goldL, D: C.goldD });
  /* 礼物（只有大树有）：红盒金带、蓝盒白带、绿盒红带 */
  if (big) {
    const gifts = [
      { x: cx - 19, w: 11, h: 8, c: C.red, cd: C.redD, r: C.gold },
      { x: cx + 7, w: 10, h: 9, c: C.blue, cd: C.blueD, r: C.cream0 },
      { x: cx - 8, w: 9, h: 6, c: C.leaf, cd: C.leafD, r: C.red },
    ];
    const base = H - 3;
    for (const g of gifts) {
      const box = newImg(g.w + 2, g.h + 2);
      for (let y = 1; y <= g.h; y++) for (let x = 1; x <= g.w; x++) {
        let c = x > g.w * 0.62 ? g.cd : g.c;
        if (y === 1 && x <= g.w * 0.62) c = g.r === C.gold ? C.redL : g.r === C.red ? C.leafL : C.blueL; /* 盒盖上沿亮一点 */
        if (x === Math.ceil(g.w / 2) || y === 3) c = g.r;
        put(box, x, y, c);
      }
      outline(box);
      const bx = Math.ceil(g.w / 2);
      put(box, bx - 1, 0, g.r); put(box, bx + 1, 0, g.r); put(box, bx, 1, g.r);
      put(box, bx - 2, 0, C.ol); put(box, bx + 2, 0, C.ol);
      blit(im, box, g.x, base - g.h);
    }
    for (let x = cx - 21; x <= cx + 20; x++) if (!alphaAt(im, x, H - 2)) put(im, x, H - 2, C.ol, 89);
    for (let x = cx - 17; x <= cx + 16; x++) if (!alphaAt(im, x, H - 1)) put(im, x, H - 1, C.ol, 89);
  } else {
    for (let x = cx - 10; x <= cx + 9; x++) if (!alphaAt(im, x, last.b + 5)) put(im, x, last.b + 5, C.ol, 89);
  }
  return { im, lights, star: { x: sx, y: sy }, foot: big ? [18, 7] : [10, 5], ax: cx, ay: big ? H - 3 : last.b + 4 };
}

/* ---------------- 拼图集 ---------------- */
/* measure(text, size) → 这串字在 size 号字下有多宽（美术像素）。浏览器里用画布量，node 里估一个 */
export function estimateWidth(text, size) {
  let w = 0; for (const ch of text) w += /[\u0000-\u00ff]/.test(ch) ? (/[A-Z0-9]/.test(ch) ? 0.66 : /[il.,'!|]/.test(ch) ? 0.3 : 0.58) : 1;
  return w * size;
}

/**
 * 画出整张图集。props = { img, frames }（物件图集的像素和帧），xmas = 要不要圣诞装饰。
 * 返回 { img, frames, bulbs, treeLights, stars, signs, homeSizes }；帧的 ax/ay 已经按“画在物件同一个点”算好。
 */
export function buildDecoAtlas({ props, xmas, measure = estimateWidth }) {
  const sprites = [];   /* { name, im, ax, ay, foot, bulbs?, lights?, star? } */
  const pf = props.frames;
  const add = (s) => { sprites.push(s); return s; };
  const signs = {};

  /* 1) 店招、横牌 */
  for (const [frame, s] of Object.entries(SIGNS)) {
    const f = pf[frame]; if (!f) continue;
    const icon = s.icon && pf[s.icon[0]] ? grabIcon(props.img, pf[s.icon[0]], s.icon[1], s.icon[2], s.icon[3], s.icon[4], s.icon[5]) : null;
    const tw = Math.ceil(measure(s.text, s.size));
    const iw = icon ? icon.width + 3 : 0;
    const w = Math.max(s.minW || 0, tw + iw + 8 + (tw + iw) % 2);
    const left = Math.round(s.cx - w / 2);
    let im, textX, textY = s.h / 2;
    if (s.header) {
      /* 柱子往下伸到物件上沿（画在物件后面的就一直伸到底，反正会被挡住） */
      const postXs = [Math.round(w * 0.22), w - 1 - Math.round(w * 0.22) - 1];
      let postLen = 4;
      if (s.behind) postLen = f.h - s.top - s.h;
      else {
        /* 往下找到物件的第一个不透明像素为止 */
        postLen = 0;
        for (const px of postXs) for (let k = 0; k < 2; k++) {
          const fx = left + px + k; let y = s.top + s.h;
          while (y < f.h && !(fx >= 0 && fx < f.w && y >= 0 && alphaAt(props.img, f.x + fx, f.y + y) === 255)) y++;
          postLen = Math.max(postLen, y - (s.top + s.h) + 1);
        }
      }
      im = headerBoard(w, s.h, postLen, postXs);
    } else im = plaqueCream(w, s.h);
    if (icon) {
      const ix = 4 + Math.max(0, Math.floor((w - 8 - tw - iw) / 2)); blit(im, icon, ix, Math.round((s.h - icon.height) / 2));
      textX = ix + iw + tw / 2;
    } else textX = w / 2;
    const name = 'sign_' + frame;
    const off = s.behind ? -1 : 1;
    add({ name, im, ax: f.ax - left, ay: f.ay - s.top + off });
    signs[frame] = { frame: name, off, text: s.text, size: s.size, tx: left + textX, ty: s.top + textY, w, h: s.h, left, top: s.top };
  }
  /* 2) 牌坊上的匾：盖住原来的匾，整块换成写字的 */
  for (const g of ['gate_wild', 'gate_wild2', 'gate_wild3']) {
    const f = pf[g]; if (!f) continue;
    const w = 25, h = 14, left = 12, top = 8;
    add({ name: 'sign_' + g, im: plaqueGate(w, h), ax: f.ax - left, ay: f.ay - top + 1 });
    signs[g] = { frame: 'sign_' + g, off: 1, size: 6, tx: left + w / 2, ty: top + h / 2, w, h, left, top };
  }
  /* 3) 门牌：各种宽度先画好，换名字时挑一块 */
  const homeSizes = [];
  for (let w = HOME_MIN; w <= HOME_MAX; w++) {
    homeSizes.push(w);
    add({ name: 'home_sign_' + w, im: homeBoard(w, false), ax: Math.floor(w / 2), ay: 16 });
    add({ name: 'home_sign_h_' + w, im: homeBoard(w, true), ax: Math.floor(w / 2), ay: 16 });
  }

  /* 4) 大路上的东西：指路牌（短板写两三个字，长板写“柳溪 11”这样的）、路障、土堆、道口、木桥 */
  const labels = {};
  const road = (name, o) => { add({ name, im: o.im, ax: o.ax, ay: o.ay, foot: o.foot }); if (o.boards) labels[name] = { frame: name, size: 6, boards: o.boards }; };
  for (const w of ['ud', 'u', 'd', 'l']) { road('way_' + w + '_s', wayPost(w, 30)); road('way_' + w + '_l', wayPost(w, 42)); }
  road('barricade', barricade()); road('dirt_pile', dirtPile()); road('rail_sign', railSign()); road('crossing', crossing()); road('footbridge', footBridge());

  /* 5) 圣诞 */
  if (xmas) {
    const over = (name, base, im, left, top, extra) => { const f = pf[base]; if (f) add(Object.assign({ name, im, ax: f.ax - left, ay: f.ay - top + 1 }, extra || {})); };
    const house = stringLights(44, [2, 12, 23, 33, 43], 2);
    for (const h of ['house_a', 'house_b', 'house_c', 'house_d', 'house_e']) over('lights_' + h, h, house.im, 2, 26, { bulbs: house.bulbs });
    const shop = stringLights(44, [2, 12, 23, 33, 43], 2);
    over('lights_seed_shop', 'seed_shop', shop.im, 2, 26, { bulbs: shop.bulbs });
    const st = stringLights(60, [1, 15, 30, 44, 59], 2);
    over('lights_station', 'station', st.im, 3, 26, { bulbs: st.bulbs });
    const hall = stringLights(92, [1, 16, 31, 46, 61, 76, 91], 2);
    over('lights_market_hall', 'market_hall', hall.im, 3, 31, { bulbs: hall.bulbs });
    const wr = wreath();
    for (const h of ['house_a', 'house_b', 'house_c', 'house_d', 'house_e']) over('wreath_' + h, h, wr, 19, 32);
    over('wreath_seed_shop', 'seed_shop', wr, 28, 35);
    over('wreath_hall_l', 'market_hall', wr, 39, 42);
    over('wreath_hall_r', 'market_hall', wr, 50, 42);
    over('bow_lamp', 'lamp', lampBow(), 2, 13);
    const big = xmasTree(true), small = xmasTree(false);
    add({ name: 'xmas_tree', im: big.im, ax: big.ax, ay: big.ay, foot: big.foot, lights: big.lights, star: big.star });
    add({ name: 'xmas_tree_s', im: small.im, ax: small.ax, ay: small.ay, foot: small.foot, lights: small.lights, star: small.star });
  }

  /* 装箱：一行一行往右排，高的先排 */
  const W = 512, order = sprites.slice().sort((a, b) => b.im.height - a.im.height);
  let x = 0, y = 0, rowH = 0;
  for (const s of order) {
    if (x + s.im.width > W) { x = 0; y += rowH + 1; rowH = 0; }
    s.x = x; s.y = y; x += s.im.width + 1; rowH = Math.max(rowH, s.im.height);
  }
  let H = 32; while (H < y + rowH) H *= 2;
  const img = newImg(W, H), frames = {}, bulbs = [], treeLights = [], stars = [];
  for (const s of sprites) {
    blit(img, s.im, s.x, s.y);
    frames[s.name] = { x: s.x, y: s.y, w: s.im.width, h: s.im.height, ax: s.ax, ay: s.ay };
    if (s.foot) frames[s.name].foot = s.foot;
    if (s.bulbs) for (const b of s.bulbs) bulbs.push({ x: s.x + b.x, y: s.y + b.y, kind: b.kind, seed: b.seed });
    if (s.lights) for (const l of s.lights) treeLights.push({ x: s.x + l.x, y: s.y + l.y, seed: l.seed });
    if (s.star) stars.push({ x: s.x + s.star.x, y: s.y + s.star.y });
  }
  return { img, frames, bulbs, treeLights, stars, signs, labels, homeSizes, xmas: !!xmas, measure, propFrames: pf };
}

/* 彩灯一闪一闪：step 每 0.5 秒加一。改了图集里的像素，调用的人负责让贴图重新上传 */
export function twinkle(img, deco, step) {
  for (const b of deco.bulbs) paintBulb(img, b.x, b.y, b.kind, hash2(b.seed, step) % 4 !== 0);
  for (const l of deco.treeLights) put(img, l.x, l.y, hash2(l.seed + 99, step) % 3 ? '#FFF6C8' : C.goldD);
  for (const s of deco.stars) {
    /* 星星中间那一竖亮一下暗一下 */
    const hi = step % 2 === 0;
    put(img, s.x + 5, s.y + 1, hi ? '#FFFFFF' : C.goldL); put(img, s.x + 5, s.y + 2, hi ? C.goldL : C.gold);
    put(img, s.x + 1, s.y + 4, hi ? '#FFFFFF' : C.goldL); put(img, s.x + 2, s.y + 4, hi ? C.goldL : C.gold);
  }
}

/* ---------------- 往地图里摆 ---------------- */
/* 圣诞树放哪儿（世界像素，脚底）：小城广场西半边、水井左边那块空地；广场图里放在大厅门口两边 */
export const TREE_SPOTS = { town: [{ frame: 'xmas_tree', tx: 46.5, ty: 32.0 }], plaza: [{ frame: 'xmas_tree_s', tx: 20.6, ty: 13.4 }, { frame: 'xmas_tree_s', tx: 29.4, ty: 13.4 }] };

/**
 * 往 map.props 里加牌子和（圣诞时的）装饰。返回 { texts, homes, glows }：
 *   texts：固定写好的字 { text, size, x, y, w, h, footY }（x、y 是字的中心，世界像素）
 *   homes：每块地的门牌 { slot, prop, x, y }，字由 deco.js 按住户填
 *   glows：晚上发暖光的地方 { x, y, r, k }
 */
export function decorateMap(map, deco) {
  const add = [], texts = [], homes = [], glows = [];
  const R = Math.round;
  /* 物件左上角落在哪个整像素：和 QuadBatch.add 的取整一致 */
  const origin = (p, f) => ({ x: R(p.x - f.ax), y: R(p.y - f.ay) });
  for (const p of map.props) {
    /* 指路牌、路障：板子已经是物件本身，这里只写字 */
    const way = p.label && deco.labels[p.frame];
    if (way) { const f = deco.frames[p.frame], o = origin(p, f); way.boards.forEach((b, i) => { if (p.label[i]) texts.push({ text: p.label[i], size: way.size, x: o.x + b.tx, y: o.y + b.ty, w: b.w, h: 12, footY: p.y }); }); continue; }
    const f = deco.propFrames[p.frame]; if (!f || p.fx) continue;
    const sign = deco.signs[p.frame];
    const gateText = GATE_TEXT[map.id + ':' + p.frame];
    if (sign && (!/^gate_wild/.test(p.frame) || gateText)) {
      const o = origin(p, f);
      add.push({ frame: sign.frame, x: p.x, y: p.y + sign.off, nofoot: true, decoOf: p.frame });
      texts.push({ text: gateText || sign.text, size: sign.size, x: o.x + sign.tx, y: o.y + sign.ty, w: sign.w, h: sign.h, footY: p.y + sign.off });
    }
    if (/^house_/.test(p.frame)) {
      /* 门牌：门左边、邮箱右边，脚底比房子前沿靠前半格 */
      const hp = { frame: 'home_sign_30', x: p.x - 30, y: p.y + 8, nofoot: true, homeSign: true, slot: p.slot };
      add.push(hp); homes.push({ slot: p.slot, prop: hp, houseX: p.x, y: p.y + 8 });
    }
    /* 全年黄昏与夜晚的暖光（街灯、屋窗、灶台、交易厅） */
    if (p.frame === 'market_hall') glows.push({ x: p.x, y: p.y - 38, r: 70, k: 0.55 });
    else if (p.frame === 'lamp') glows.push({ x: p.x, y: p.y - 30, r: 34, k: 0.8 });
    else if (p.frame === 'stove') glows.push({ x: p.x, y: p.y - 12, r: 24, k: 0.5 });
    else if (/^house_|seed_shop|station/.test(p.frame)) glows.push({ x: p.x, y: p.y - 26, r: 40, k: 0.45 });
    if (deco.xmas) {
      for (const k of ['lights_', 'wreath_']) if (deco.frames[k + p.frame]) add.push({ frame: k + p.frame, x: p.x, y: p.y + 1, nofoot: true });
      if (p.frame === 'market_hall') add.push({ frame: 'wreath_hall_l', x: p.x, y: p.y + 1, nofoot: true }, { frame: 'wreath_hall_r', x: p.x, y: p.y + 1, nofoot: true });
      if (p.frame === 'lamp') add.push({ frame: 'bow_lamp', x: p.x, y: p.y + 1, nofoot: true });
    }
  }
  if (deco.xmas) for (const t of TREE_SPOTS[map.id] || []) {
    const x = t.tx * 16, y = t.ty * 16, f = deco.frames[t.frame];
    add.push({ frame: t.frame, x, y, kind: 'xmas_tree', foot: f.foot });
    map.spots.push({ kind: 'xmas_tree', x, y: y - 2, r: 26, tall: f.ay });   /* 走近了能拆礼物（world/xmas.js） */
    glows.push({ x, y: y - f.ay * 0.45, r: f.ay * 1.1, k: 1 });
  }
  map.props.push(...add);
  return { texts, homes, glows };
}

/* 门牌：按字的宽度挑一块板子；名字太长就截短加省略号 */
export function homeSign(deco, name, mine) {
  const m = (s) => deco.measure(s, HOME_SIZE);
  let text;
  if (mine) text = '我的家';
  else if (!name) text = '空房子';
  else {
    const all = [...name];
    let n = all;
    if (m(name) > HOME_SIZE * 4.1) { n = all.slice(0, -1); while (n.length > 1 && m(n.join('')) > HOME_SIZE * 3.1) n = n.slice(0, -1); }
    text = (n.length < all.length ? n.join('') + '…' : n.join('')) + '的家';
  }
  const heart = mine ? 8 : 0;
  const w = Math.max(HOME_MIN, Math.min(HOME_MAX, Math.ceil(m(text)) + 9 + heart));
  /* 板子中线相对房子中线：一般在左边 30 像素；太宽的就让右沿贴着门左边，免得压到邮箱 */
  const dx = w <= 42 ? -30 : -8 - Math.ceil(w / 2);
  return { text, frame: (mine ? 'home_sign_h_' : 'home_sign_') + w, w, size: HOME_SIZE, muted: !mine && !name, dx, tx: heart ? (w + heart - 2) / 2 : w / 2, ty: 6 };
}

/* ---------------- 下雪 ---------------- */
/* 地上一层薄雪：草地、林地、土路撒点雪粒，石板只撒一点点；耕过的地、水、沙滩、屋里的地板不撒 */
export function snowTerrain(img, frames) {
  /* 一小撮一小撮的，不是满地的白点：每个像素按位置抽签，中签的地方放一小团雪（单点、横两点、十字），下沿带一点阴影。
     离瓦片边 1 像素以内不放，免得拼接处一刀切。 */
  const rate = { grass: 9, forest: 8, dirt: 5, paving: 3 };       /* 千分之几的像素当雪团中心 */
  const SHAPES = [
    [[0, 0, 'w']],
    [[0, 0, 'w'], [1, 0, 'l'], [0, 1, 's']],
    [[0, 0, 'w'], [-1, 0, 'l'], [1, 0, 'w'], [0, 1, 's'], [1, 1, 's']],
    [[0, -1, 'l'], [-1, 0, 'l'], [0, 0, 'w'], [1, 0, 'w'], [0, 1, 's'], [1, 1, 's'], [2, 0, 'l']],
  ];
  const col = { w: C.snow, l: '#E6EEF5', s: C.snowS };
  for (const [name, f] of Object.entries(frames)) {
    const kind = name.split('_')[0]; const r = rate[kind]; if (!r) continue;
    for (let y = 1; y < f.h - 2; y++) for (let x = 1; x < f.w - 2; x++) {
      const ax = f.x + x, ay = f.y + y; if (alphaAt(img, ax, ay) !== 255) continue;
      const h = hash2(ax * 7 + 1, ay * 13 + 5) % 1000;
      if (h >= r) continue;
      const shape = SHAPES[kind === 'paving' ? 0 : hash2(ax, ay) % SHAPES.length];
      for (const [dx, dy, k] of shape) {
        const tx = x + dx, ty = y + dy;
        if (tx < 1 || ty < 1 || tx > f.w - 2 || ty > f.h - 2 || alphaAt(img, f.x + tx, f.y + ty) !== 255) continue;
        put(img, f.x + tx, f.y + ty, col[k]);
      }
    }
  }
}
/* 屋顶、树梢、栏杆顶上盖一层雪：每一列从上往下找到第一个不透明像素，跳过 1~2 像素的描边，往下涂 1~2 格白、1 格淡蓝 */
export const SNOW_CAP = /^(house_|seed_shop|station|market_hall|market_board|notice_board|tram_stop$|gate_wild|well|stove|mailbox|stall_|clock_tower|fountain|project_sign|plaza_statue|tree_oak|tree_pine|tree_hard$|tree_gold$|bush|rock_a|rock_b|rock_big|lamp|bench|fence_|plot_sign|crate|barrel|workbench|loom|beehive|log_moss|log_lingzhi|ruin_pillar|tram$|scarecrow|sign_|home_sign|way_|barricade|dirt_pile|rail_sign)/;
export function snowCaps(img, frames, test = (n) => SNOW_CAP.test(n), thick = (n) => (/^(house_|seed_shop|station|market_hall|clock_tower|gate_wild|tree_|stall_)/.test(n) ? 2 : 1)) {
  const done = new Set();
  for (const [name, f] of Object.entries(frames)) {
    if (!test(name)) continue;
    const key = f.x + ',' + f.y + ',' + f.w + ',' + f.h; if (done.has(key)) continue; done.add(key);
    const t = thick(name);
    for (let x = 0; x < f.w; x++) {
      const ax = f.x + x;
      let y = 0; while (y < f.h && alphaAt(img, ax, f.y + y) !== 255) y++;
      if (y >= f.h) continue;
      /* 跳过描边（最多 2 像素） */
      let k = 0; while (k < 2 && y + k < f.h && isDark(img, ax, f.y + y + k)) k++;
      if (k === 0 || k === 2 && y + 2 < f.h && isDark(img, ax, f.y + y + 2)) continue;
      let yy = y + k;
      const n = t + (t > 1 && hash2(ax, f.y) % 5 === 0 ? 1 : 0) - (t > 1 && hash2(ax + 3, f.y) % 6 === 0 ? 1 : 0);
      for (let i = 0; i < n + 1 && yy < f.h; i++, yy++) {
        if (alphaAt(img, ax, f.y + yy) !== 255 || isDark(img, ax, f.y + yy)) break;
        put(img, ax, f.y + yy, i < n ? C.snow : C.snowS);
      }
    }
  }
}
function isDark(img, x, y) {
  const d = img.data, i = (y * img.width + x) * 4; if (d[i + 3] !== 255) return false;
  return d[i] + d[i + 1] + d[i + 2] < 190;
}
