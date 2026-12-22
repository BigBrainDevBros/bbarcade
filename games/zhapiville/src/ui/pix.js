/* 就地画的像素小图标，一格一格写在这里。界面里到处都能用：uiIcon('pix:dice')、openPanel({ icon: 'pix:letter' })。 */
// ---------------------------------------------------------------------------
// 就地画的像素小图标：图集里没有的几个。16×16，1 格深色描边，颜色用界面那套暖色。
// 画成一张小 SVG（同色横着连着的格子并成一条），大小跟 .tn-ico 一个规矩：16 × --s。
// ---------------------------------------------------------------------------
const SVG_NS = 'http://www.w3.org/2000/svg';
const INK = { '#': '#2B2228', w: '#FFF4DF', s: '#E8D7B0', o: '#F0A04B', k: '#D29A68', b: '#57A0D3', r: '#D9483B', h: '#F58A6E', d: '#A8703F', c: '#BFE6FF', g: '#5FAE57', G: '#3E8948' };
const ART = {
  // 一个小人 + 一个加号：请一个人来
  invite: [
    '................',
    '................',
    '..........####..',
    '...##.....#oo#..',
    '..#kk#..###oo###',
    '.#kkkk#.#oooooo#',
    '.#kkkk#.#oooooo#',
    '..#kk#..###oo###',
    '..####....#oo#..',
    '.#bbbb#...####..',
    '#bbbbbb#........',
    '#bbbbbb#........',
    '.######.........',
    '................',
    '................',
    '................',
  ],
  // 纸飞机：把链接发出去
  plane: [
    '................',
    '................',
    '............###.',
    '..........##ww#.',
    '........##wwww#.',
    '......##wwwwsw#.',
    '....##wwwwwsww#.',
    '..##wwwwwwsww#..',
    '.#sssssswswww#..',
    '..######wswww#..',
    '.......#sswww#..',
    '.......#s#sww#..',
    '.......##.#sw#..',
    '...........###..',
    '................',
    '................',
  ],
  // 两节链环：链接
  link: [
    '................',
    '................',
    '.........#####..',
    '........#ooooo#.',
    '.......#oo###oo#',
    '......#oo#..#oo#',
    '...####o#..#oo#.',
    '..#ooo#...#oo#..',
    '.#oo#...#ooo#...',
    '#oo#..#o####....',
    '#oo#..#oo#......',
    '#oo###oo#.......',
    '.#ooooo#........',
    '..#####.........',
    '................',
    '................',
  ],
  // 骰子：随机
  dice: [
    '................',
    '......####......',
    '....##wwww##....',
    '..##wwwrrwww##..',
    '.#wwwwwrrwwwww#.',
    '.##wwwwwwwwww##.',
    '.#s##wwwwww##o#.',
    '.#sss##ww##ooo#.',
    '.#s#sss##oo#oo#.',
    '.#sssss#oooooo#.',
    '.#sssss#ooo#oo#.',
    '.#sss#s#oooooo#.',
    '..##sss#o#oo##..',
    '....##s#oo##....',
    '......####......',
    '................',
  ],
  // 信封：镇长的信
  letter: [
    '................',
    '................',
    '................',
    '.##############.',
    '.#wwwwwwwwwwww#.',
    '.##wwwwwwwwww##.',
    '.#s##wwwwww##s#.',
    '.#wss##ww##ssw#.',
    '.#wwwss##sswww#.',
    '.#wwwwrrrrwwww#.',
    '.#wwwwrhhrwwww#.',
    '.#wwwwwrrwwwww#.',
    '.#ssssssssssss#.',
    '.##############.',
    '................',
    '................',
  ],
  // 捐：一只木箱，东西正往里放
  donate: [
    '................',
    '.......##.......',
    '......#oo#......',
    '......#oo#......',
    '....###oo###....',
    '.....#oooo#.....',
    '......#oo#......',
    '.######..######.',
    '.#kkk#....#kkk#.',
    '.#kkkkkkkkkkkk#.',
    '.##############.',
    '.#kkkkkkkkkkkk#.',
    '.#kkkddddddkkk#.',
    '.#kkkkkkkkkkkk#.',
    '.##############.',
    '................',
  ],
  // 三个点：更多
  more: [
    '................',
    '................',
    '................',
    '................',
    '................',
    '.####.####.####.',
    '.#oo#.#oo#.#oo#.',
    '.#oo#.#oo#.#oo#.',
    '.#oo#.#oo#.#oo#.',
    '.####.####.####.',
    '................',
    '................',
    '................',
    '................',
    '................',
    '................',
  ],
  // 留言板：木牌上钉着几张纸
  board: [
    '................',
    '.....######.....',
    '..###oooooo###..',
    '##oooooooooooo##',
    '#oooooooooooooo#',
    '.##############.',
    '.#kwwwwkkkkkkk#.',
    '.#kwsswkwwrwwk#.',
    '.#kwwwwkwssswk#.',
    '.#kwsswkwwwwwk#.',
    '.#kwwwwkwsswwk#.',
    '.#kkkkkkwwwwwk#.',
    '.##############.',
    '..#d#......#d#..',
    '..#d#......#d#..',
    '..###......###..',
  ],
  // 留言本：摊开的本子和一支笔
  book: [
    '................',
    '............##..',
    '...........#rr#.',
    '..........#oor#.',
    '.####....#oo##..',
    '#wwww####oo#w##.',
    '#wsssww#oo#www#.',
    '#wwwwww#w#wwsw#.',
    '#wsssww##wwssw#.',
    '#wwwwww#wwwwww#.',
    '#wsssww#wsssww#.',
    '#wwwwww#wwwwww#.',
    '.####ww#ww#####.',
    '.#bbb####bbbb#..',
    '.############...',
    '................',
  ],
  // 配方：一张纸，上面两样加起来，下面出来一样
  recipe: [
    '................',
    '.#############..',
    '.#wwwwwwwwwww#..',
    '.#wooowwwgggw#..',
    '.#wooowrwgggw#..',
    '.#wooowwwgggw#..',
    '.#wwwwwwwwwww#..',
    '.#wwwwwdwwwww#..',
    '.#wwwdddddwww#..',
    '.#wwwwdddwwww#..',
    '.#wwwwwdwwwww#..',
    '.#wwwwbbbwwww#..',
    '.#wwwwbbbwwww#..',
    '.#ssssbbbssss#..',
    '.#############..',
    '................',
  ],
  // 音符：音乐
  tune: [
    '................',
    '......########..',
    '.....#bbbbbbb#..',
    '.....#bbbbbbb#..',
    '.....#b#####b#..',
    '.....#b#...#b#..',
    '.....#b#...#b#..',
    '.....#b#...#b#..',
    '.....#b#...#b#..',
    '..####b#.###b#..',
    '.#bbbbb##bbbb#..',
    '.#bbbbb##bbbb#..',
    '.#bbbb#.#bbb#...',
    '..####...###....',
    '................',
    '................',
  ],
  // 小喇叭：音效
  horn: [
    '................',
    '................',
    '.......##.......',
    '......#o#...#...',
    '.....#oo#.#..#..',
    '.#####oo#..#.#..',
    '.#kkkooo#..#.##.',
    '.#kkkooo#..#.##.',
    '.#kkkooo#..#.##.',
    '.#####oo#..#.#..',
    '.....#oo#.#..#..',
    '......#o#...#...',
    '.......##.......',
    '................',
    '................',
    '................',
  ],
  // 地球：全球频道
  globe: [
    '................',
    '.....######.....',
    '...##ccbggb##...',
    '..#ccbggggggb#..',
    '..#cbbgggGgbb#..',
    '.#cbbbgggGbbbb#.',
    '.#cbbbbgGbbggb#.',
    '.#bbbbbbbbgggg#.',
    '.#bbggbbbbgggG#.',
    '.#bggggbbbbgGb#.',
    '.#bgggGGbbbbbb#.',
    '..#bggGbbbbbb#..',
    '..#bbgGbbbgbb#..',
    '...##bbbbbb##...',
    '.....######.....',
    '................',
  ],
  // 挨着的两间房子：村庄频道
  village: [
    '................',
    '................',
    '....##....##....',
    '...#rr#..#oo#...',
    '..#rhrr##ohoo#..',
    '.#rhrrrr#ooooo#.',
    '#rhrrrrrr#ooooo#',
    '#rrrrrrrr#ooooo#',
    '.#wwwwww######..',
    '.#wbbwdd#wwww#..',
    '.#wbbwdd#wbbw#..',
    '.#wwwwdd#wbbw#..',
    '.#sssskd#ssss#..',
    '.#############..',
    '................',
    '................',
  ],
  // 打了叉的气泡：不看这个人说话
  hush: [
    '................',
    '...##########...',
    '..#wwwwwwwwww#..',
    '.#wwwrwwwwrwww#.',
    '.#wwwrrwwrrwww#.',
    '.#wwwwrrrrwwww#.',
    '.#wwwwwrrwwwww#.',
    '.#wwwwrrrrwwww#.',
    '.#wwwrrwwrrwww#.',
    '.#wwwrwwwwrwww#.',
    '..#ssssssssss#..',
    '...###ss#####...',
    '.....#s#........',
    '.....##.........',
    '................',
    '................',
  ],
};
/** pix('invite') → 一张像素小图（<svg class="tn-ico tn-pix">）。不认识的名字画一块空的 */
export function pix(name, cls) {
  const rows = ART[name] || [];
  const H = rows.length || 16, W = rows[0] ? rows[0].length : 16;
  const svg = document.createElementNS(SVG_NS, 'svg');
  svg.setAttribute('viewBox', '0 0 ' + W + ' ' + H);
  svg.setAttribute('class', 'tn-ico tn-pix' + (cls ? ' ' + cls : ''));
  svg.setAttribute('shape-rendering', 'crispEdges');
  svg.setAttribute('aria-hidden', 'true');
  svg.setAttribute('focusable', 'false');
  svg.setAttribute('style', '--fw:' + W + ';--fh:' + H);
  rows.forEach((row, y) => {
    for (let x = 0; x < W;) {
      const ch = row[x];
      let n = 1;
      while (x + n < W && row[x + n] === ch) n++;
      if (INK[ch]) {
        const r = document.createElementNS(SVG_NS, 'rect');
        r.setAttribute('x', x); r.setAttribute('y', y); r.setAttribute('width', n); r.setAttribute('height', 1); r.setAttribute('fill', INK[ch]);
        svg.appendChild(r);
      }
      x += n;
    }
  });
  return svg;
}
