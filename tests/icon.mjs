#!/usr/bin/env node
/* 检查网站图标：每一页写的图标都能找到，图的大小和写的一样。不用装任何东西。
   用法：node tests/icon.mjs <拼好的网站文件夹> */
import fs from 'node:fs';
import path from 'node:path';

const SITE = path.resolve(process.argv[2] || '.');
let bad = 0;
const ok = (yes, what) => { console.log((yes ? '  对  ' : '  错  ') + what); if (!yes) bad++; };
const pngSize = b => b.length > 24 && b.toString('latin1', 1, 4) === 'PNG' ? `${b.readUInt32BE(16)}x${b.readUInt32BE(20)}` : '不是 PNG';
/* ico 里每一张：目录写的大小要和里面那张 PNG 的真实大小一样 */
const icoSizes = b => Array.from({ length: b.readUInt16LE(4) }, (_, i) => {
  const o = 6 + 16 * i, at = b.readUInt32LE(o + 12), real = pngSize(b.subarray(at, at + b.readUInt32LE(o + 8)));
  return real === `${b[o]}x${b[o + 1]}` ? real : `目录写 ${b[o]}，实际 ${real}`;
}).join(' ');
const sizeOf = f => { const b = fs.readFileSync(f); return f.endsWith('.ico') ? icoSizes(b) : pngSize(b); };
const locate = (page, href) => path.join(SITE, new URL(href, 'http://x/' + page).pathname);

for (const page of ['index.html', '404.html', 'changming/index.html', 'faceoff/index.html']) {
  console.log(page);
  const html = fs.readFileSync(path.join(SITE, page), 'utf8');
  const links = [...html.matchAll(/<link rel="(icon|apple-touch-icon|manifest)" href="([^"]+)"(?: sizes="([^"]+)")?/g)];
  ok(links.filter(l => l[1] === 'icon').length === 2 && links.filter(l => l[1] === 'apple-touch-icon').length === 1, '图标的三行都在，没有重复');
  ok(links.filter(l => l[1] === 'manifest').length === (page === 'index.html' ? 1 : 0), page === 'index.html' ? '首页有清单文件' : '这一页不放清单文件（它会把人带回首页）');
  for (const [, rel, href, sizes] of links) {
    const f = locate(page, href);
    if (!fs.existsSync(f)) { ok(false, `${rel} ${href} 找不到`); continue; }
    if (rel === 'manifest') continue;
    const want = sizes || '180x180';
    ok(sizeOf(f) === want, `${href} 是 ${sizeOf(f)}`);
  }
}
console.log('site.webmanifest');
const m = JSON.parse(fs.readFileSync(path.join(SITE, 'site.webmanifest'), 'utf8'));
ok(m.name === 'Big Brain Arcade' && m.start_url === '/', '名字和打开的地址');
for (const i of m.icons) { const f = locate('', i.src); ok(fs.existsSync(f) && sizeOf(f) === i.sizes, `${i.src} 是 ${i.sizes}`); }
console.log(bad ? `有 ${bad} 处不对` : '都对');
process.exit(bad ? 1 : 0);
