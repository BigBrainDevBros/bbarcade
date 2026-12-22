#!/usr/bin/env node
/* 画 Big Brain Arcade 的网站图标：一根摇杆，球头是一颗粉色的大脑，底座是首页那颗大红按钮的样子。

   用法（要一个装有 @resvg/resvg-js 的 node_modules）：
     node tools/icon.mjs <node_modules 文件夹>

   写到 site-kit/icon/：
     favicon.ico            标签页、收藏夹：16、32、48 三张。16 是一格一格点出来的，32 和 48 是简化过的画，都不是大图缩的
     apple-touch-icon.png   苹果主屏幕（180，四边铺满，圆角由系统切）
     icon-192.png           安卓、浏览器里的大图标
     icon-512.png           清单文件用的大图
     icon-maskable-512.png  清单文件用，给会把图标切成圆形的手机：画收在中间，四边留出来
     site.webmanifest       清单文件（display 是 browser：加到主屏幕以后还是普通网页，只是有名字和图标）
   改了图要重新跑一遍，再把这几个文件放到网站上（tools/build.mjs 会放）。 */
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';

/* ---------- 16 像素：一个字母一格 ---------- */
const PX = { K: '#43123f', P: '#ff8fe0', L: '#ffd0f3', D: '#a02c92', M: '#e868c6', W: '#ffffff', S: '#aeb2d8', B: '#4a0f12', R: '#ff5d3b', r: '#c22d10', Y: '#ffc04a' };
const G16 = [
  '...KKKK..KKKK...',
  '..KPPPPKKPPPPK..',
  '.KPLPPDDPPPDPPK.',
  'KPLPDDPDPPPPDPPK',
  'KPPPPPPDPPPPPPPK',
  'KPDDPPPDPPPPDDPK',
  'KMPPDPPDPPDPPPMK',
  '.KMPPPPDPPPPPMK.',
  '..KKKKKKKKKKKK..',
  '......KWSK......',
  '......KWSK......',
  '......KWSK......',
  '...BBBKWSKBBB...',
  '..BRRRRRRRRRRB..',
  '..BrYrrYYrrYrB..',
  '...BBBBBBBBBB...',
];
export function tiny() {
  let b = '';
  G16.forEach((row, y) => [...row].forEach((c, x) => { if (c !== '.') b += `<rect x="${x}" y="${y}" width="1" height="1" fill="${PX[c]}"/>`; }));
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 16 16" shape-rendering="crispEdges">${b}</svg>`;
}

/* ---------- 32 和 48 像素：沟回少一点、粗一点，主要的边压在整格上，透明底 ---------- */
export function small() {
  const o = 'M16 3C13.5 .6 9.5 .6 7.8 3C4.8 2.8 3 5 3.3 7.2C.8 8.6 .6 12 2.6 13.5C2.6 16.5 5.5 18.3 8 17.5C10 19.4 14 19.4 16 17.8C18 19.4 22 19.4 24 17.5C26.5 18.3 29.4 16.5 29.4 13.5C31.4 12 31.2 8.6 28.7 7.2C29 5 27.2 2.8 24.2 3C22.5 .6 18.5 .6 16 3Z';
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32">
<path d="M6 31C4.8 31 4 30.2 4 29V27.5C4 25.5 5.5 24 7.5 24H24.5C26.5 24 28 25.5 28 27.5V29C28 30.2 27.2 31 26 31Z" fill="#c22d10" stroke="#4a0f12" stroke-width="2" stroke-linejoin="round"/>
<path d="M5 27.5C5 26 6 25 7.5 25H24.5C26 25 27 26 27 27.5V28H5Z" fill="#ff5d3b"/><path d="M7 26H11.5" stroke="#ffb08e" stroke-linecap="round"/>
<path d="M7 28.5h2V30h-2zM12 28.5h2V30h-2zM18 28.5h2V30h-2zM23 28.5h2V30h-2z" fill="#ffc04a"/>
<path d="M13 16H19V25.5H13Z" fill="#fff" stroke="#43123f" stroke-width="2" stroke-linejoin="round"/><path d="M16 17H18V24.5H16Z" fill="#aeb2d8"/><path d="M14 18H18V20H14Z" fill="#8a7fb0"/>
<path d="${o}" fill="#ff8fe0"/>
<path d="M3 13.5C3.5 16 5.8 17 8 16.2C10 18 14 18 16 16.6C18 18 22 18 24 16.2C26.2 17 28.5 16 29 13.5C29 16.5 26.5 18.3 24 17.5C22 19.4 18 19.4 16 17.8C14 19.4 10 19.4 8 17.5C5.5 18.3 3 16.5 3 13.5Z" fill="#d152b0"/>
<path d="M17 3V18" stroke="#ffd0f3" stroke-width="2"/><path d="M15 3V18" stroke="#a02c92" stroke-width="2"/>
<path d="M9 3.5C9.5 5 12 5 12 7.5C12 9 10.5 9 10 8.5M3.5 9C5.5 8 8 9 8 11.5M12 12C9.8 12 10 15 12 15M4.5 14C6 14.5 7.5 14.2 8.5 16M23 3.5C22.5 5.5 20 5 20 7.5C20 9 21.5 9.2 22.5 8.5M28.5 9C26.5 8 24 9 24.5 11M19.5 12.5C22 11.5 22.5 14 21 15.5M27.5 14C26 14.2 25 14.5 24.5 16" fill="none" stroke="#a02c92" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"/>
<path d="M5.5 6.5C5.5 5.6 6.2 5 7 4.9" fill="none" stroke="#fff" stroke-width="1.5" stroke-linecap="round"/>
<path d="${o}" fill="none" stroke="#43123f" stroke-width="2" stroke-linejoin="round"/></svg>`;
}

/* ---------- 大图：夜里的游戏厅，方格地板，摇杆立在中间 ---------- */
const INK = '#0b0714';
const LOBE = [[0, -108], [-62, -120, 38], [-118, -80, 40], [-150, -12, 42], [-138, 60, 42], [-84, 104, 40], [-22, 112, 38], [0, 102, 30]];
const FOLDS = 'M0-112C-5-60 5-30 0 4C-5 40 4 66 0 112' +
  'M-62-124C-62-94-54-82-38-78C-20-73-18-52-32-44M-122-84C-104-68-90-66-78-78M-154-12C-128-14-112-32-90-28C-64-24-58-2-76 12M-30 0C-46 4-54 18-46 32C-38 46-20 44-16 34M-142 62C-120 58-106 46-108 28M-84 108C-92 80-80 64-60 66M-28 116C-34 100-28 86-20 80' +
  'M62-124C60-98 46-88 32-92M122-84C100-82 84-70 84-52C84-34 64-30 54-40M154-12C132-10 122 4 104 2M22-48C22-26 38-14 54-14C74-12 76 10 62 20M142 62C118 62 104 46 88 46C70 46 62 58 68 72M28 116C24 92 32 74 40 62';
function brain() {
  let d = `M${LOBE[0][0]} ${LOBE[0][1]}`;
  for (let i = 1; i < LOBE.length; i++) d += `A${LOBE[i][2]} ${LOBE[i][2]} 0 0 0 ${LOBE[i][0]} ${LOBE[i][1]}`;
  for (let i = LOBE.length - 2; i >= 0; i--) d += `A${LOBE[i + 1][2]} ${LOBE[i + 1][2]} 0 0 0 ${-LOBE[i][0]} ${LOBE[i][1]}`;
  d += 'Z';
  const fold = 'fill="none" stroke-linecap="round" stroke-linejoin="round"';
  return `<clipPath id="in"><path d="${d}"/></clipPath><path d="${d}" fill="#a02c92"/>
<g clip-path="url(#in)"><path d="${d}" transform="translate(-7 -15)" fill="url(#br)"/>
<path d="${FOLDS}" transform="translate(3 6)" ${fold} stroke="#ffe3f8" stroke-opacity=".7" stroke-width="8"/><path d="${FOLDS}" ${fold} stroke="#8d2380" stroke-width="10.5"/></g>
<g fill="#fff"><ellipse cx="-104" cy="-48" rx="19" ry="9.5" transform="rotate(-42 -104 -48)" opacity=".9"/><circle cx="-127" cy="-30" r="4.5" opacity=".8"/><ellipse cx="-38" cy="-101" rx="17" ry="7" transform="rotate(-8 -38 -101)" opacity=".75"/></g>
<path d="${d}" fill="none" stroke="${INK}" stroke-width="11.5" stroke-linejoin="round"/>`;
}
function joystick() {
  const y = 394, rx = 138, ry = 40, h = 46;
  const bulbs = [-104, -64, -22, 22, 64, 104].map(x => { const cy = (y + h / 2 + 6 + Math.sqrt(1 - (x / rx) ** 2) * ry).toFixed(1); return `<circle cx="${256 + x}" cy="${cy}" r="9" fill="#ffc04a"/><circle cx="${256 + x}" cy="${cy}" r="4.4" fill="#fff6d0"/>`; }).join('');
  return `<ellipse cx="256" cy="470" rx="180" ry="26" fill="#000" opacity=".5"/>
<path d="M118 ${y}V${y + h}A${rx} ${ry} 0 0 0 394 ${y + h}V${y}Z" fill="url(#rs)" stroke="${INK}" stroke-width="12" stroke-linejoin="round"/>${bulbs}
<ellipse cx="256" cy="${y}" rx="${rx}" ry="${ry}" fill="url(#rd)" stroke="${INK}" stroke-width="12"/><path d="M152 384C172 370 200 366 216 365" fill="none" stroke="#fff" stroke-opacity=".55" stroke-width="8" stroke-linecap="round"/>
<ellipse cx="256" cy="393" rx="54" ry="16" fill="#1a0b10"/>
<path d="M233 250V393A23 8 0 0 0 279 393V250Z" fill="url(#sh)"/><path d="M233 270H279V313Q256 325 233 313Z" fill="#3a1c58" opacity=".55"/><path d="M233 250V393A23 8 0 0 0 279 393V250Z" fill="none" stroke="${INK}" stroke-width="10.5" stroke-linejoin="round"/>
<g transform="translate(256 172) scale(1.05)">${brain()}</g>`;
}
/* rx：四角的圆角；k：摇杆连同地板缩到多大（以正中为准） */
export function big({ rx = 0, k = 1 } = {}) {
  const fy = 256 + (404 - 256) * k;
  let g = '';
  for (let i = -9; i <= 9; i++) g += `M${256 + i * 34} ${fy}L${256 + i * 92} 512`;
  for (const t of [.12, .34, .66]) g += `M0 ${(fy + (512 - fy) * t).toFixed(1)}H512`;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512"><defs>
<radialGradient id="nt" cx=".5" cy=".36" r=".85"><stop offset="0" stop-color="#3a2468"/><stop offset=".45" stop-color="#1c1a42"/><stop offset="1" stop-color="#0b0c1a"/></radialGradient>
<radialGradient id="gl" cx=".5" cy=".5" r=".5"><stop offset="0" stop-color="#ff8fe0" stop-opacity=".6"/><stop offset=".55" stop-color="#ff6fd0" stop-opacity=".2"/><stop offset="1" stop-color="#ff6fd0" stop-opacity="0"/></radialGradient>
<linearGradient id="fl" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stop-color="#262a66"/><stop offset="1" stop-color="#0f1026"/></linearGradient>
<radialGradient id="br" cx=".36" cy=".22" r=".95"><stop offset="0" stop-color="#ffd9f5"/><stop offset=".34" stop-color="#ff9fe5"/><stop offset=".72" stop-color="#f06ccb"/><stop offset="1" stop-color="#a83299"/></radialGradient>
<linearGradient id="sh" x1="0" x2="1" y1="0" y2="0"><stop offset="0" stop-color="#8b8fb8"/><stop offset=".3" stop-color="#fff"/><stop offset=".55" stop-color="#c9cbe6"/><stop offset="1" stop-color="#6b6f9c"/></linearGradient>
<radialGradient id="rd" cx=".36" cy=".24" r=".9"><stop offset="0" stop-color="#ffb08e"/><stop offset=".45" stop-color="#ff5d3b"/><stop offset="1" stop-color="#c22d10"/></radialGradient>
<linearGradient id="rs" x1="0" x2="1" y1="0" y2="0"><stop offset="0" stop-color="#7a1a08"/><stop offset=".28" stop-color="#d23a1a"/><stop offset=".6" stop-color="#a82710"/><stop offset="1" stop-color="#5f1105"/></linearGradient>
<clipPath id="card"><rect width="512" height="512" rx="${rx}"/></clipPath></defs>
<rect width="512" height="512" rx="${rx}" fill="url(#nt)"/>
<g clip-path="url(#card)"><rect y="${fy}" width="512" height="${512 - fy}" fill="url(#fl)"/><path d="${g}" stroke="#7d83e0" stroke-opacity=".42" stroke-width="3" fill="none"/><rect y="${fy - 2}" width="512" height="5" fill="#ff5d3b"/><rect y="${fy + 3}" width="512" height="16" fill="#ff5d3b" fill-opacity=".18"/></g>
<g transform="translate(256 256) scale(${k}) translate(-256 -256)"><ellipse cx="256" cy="186" rx="250" ry="210" fill="url(#gl)"/>${joystick()}</g></svg>`;
}

/* ico：文件头 + 每张图一条目录 + 每张图（PNG） */
function ico(list) {
  const head = Buffer.alloc(6 + 16 * list.length); head.writeUInt16LE(1, 2); head.writeUInt16LE(list.length, 4);
  let at = head.length;
  list.forEach(([size, png], i) => { const o = 6 + 16 * i; head[o] = size; head[o + 1] = size; head.writeUInt16LE(1, o + 4); head.writeUInt16LE(32, o + 6); head.writeUInt32LE(png.length, o + 8); head.writeUInt32LE(at, o + 12); at += png.length; });
  return Buffer.concat([head, ...list.map(x => x[1])]);
}

if (process.argv[1] && import.meta.url === pathToFileURL(fs.realpathSync(process.argv[1])).href) {
  if (!process.argv[2]) { console.error('用法：node tools/icon.mjs <装有 @resvg/resvg-js 的 node_modules 文件夹>'); process.exit(2); }
  const { Resvg } = createRequire(path.resolve(process.argv[2]) + '/')('@resvg/resvg-js');
  const OUT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', 'site-kit', 'icon');
  const png = (svg, w) => new Resvg(svg, { fitTo: { mode: 'width', value: w } }).render().asPng();
  fs.mkdirSync(OUT, { recursive: true });
  const put = (name, data) => { fs.writeFileSync(path.join(OUT, name), data); console.log(name, (data.length / 1024).toFixed(1) + ' KB'); };
  put('favicon.ico', ico([[16, png(tiny(), 16)], [32, png(small(), 32)], [48, png(small(), 48)]]));
  put('apple-touch-icon.png', png(big({ k: .9 }), 180));
  put('icon-192.png', png(big({ rx: 112, k: .94 }), 192));
  put('icon-512.png', png(big({ rx: 112, k: .94 }), 512));
  put('icon-maskable-512.png', png(big({ k: .74 }), 512));
  put('site.webmanifest', Buffer.from(JSON.stringify({
    name: 'Big Brain Arcade', short_name: 'Big Brain', lang: 'zh-Hans', start_url: '/', scope: '/', display: 'browser', background_color: '#0b0c1a',
    icons: [
      { src: '/icon/icon-192.png', sizes: '192x192', type: 'image/png' },
      { src: '/icon/icon-512.png', sizes: '512x512', type: 'image/png' },
      { src: '/icon/icon-maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
    ],
  }, null, 2) + '\n'));
}
