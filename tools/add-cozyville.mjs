#!/usr/bin/env node
/* 把《扎啤小镇》（Zhapiville，2026-12-22 由《小城》Cozyville 改名）放进拼好的网站里：游戏放到 /zhapiville/，首页游戏厅里多一台它的机器。
   旧地址 /cozyville/ 换成一页转过去的（连同网址后面的邀请参数）；文件夹里原有的其他文件不删，改名前打开的页面还在用。

   用法：
     node tools/add-cozyville.mjs --game <游戏文件夹> --site <网站文件夹> [--no-hub]

   <网站文件夹> 是 tools/build.mjs 拼出来的那个文件夹，或者 gh-pages 分支的一份检出（里面已经有首页和 /bb/）。
   可以重复跑：/zhapiville/ 每次整个换成新的；首页的改动已经在的会跳过。--no-hub：只放游戏，先不在首页摆机器。

   对游戏的改动（都按原文找，找不到或不止一处就停下来报错；游戏的原文件不动，只改网站里那一份）：
   - 必须登录才能玩：启动前先等登录页（site-kit/cozyville/gate.js），登录好、存档取回来才进城
   - 进度跟着 bbarcade 账号走：游戏的存储换成云存档（cloud-save.js，存在 Supabase 的 cz_saves 表里）
   - 账号面板里的说明和“退出登录”跟着改
   - 城里只有真人：登录页把账号的连接交给游戏（CZ.live），别的玩家、交易行、摊位、留言板都走 Supabase 的 cz_ 表
     （supabase/cozyville-town.sql）；邀请链接 ?from=名字&u=账号 由登录页接住；页面头里加上发链接时的预览
      - 版本号：按装好的文件内容算一个（内容没变就不变），写进 version.json 和页面头里，页面据此提醒“更新了”；
     自己的脚本、样式都带上 ?v=版本号，模块之间的引用用一张 import map 带上，刷新一次就全是新的，不会新旧混着跑
首页的改动：加载 bb/hub-cozyville.js 和 .css，机器名单里摆上《扎啤小镇》，空机位少一个。页面最底下加一行作者署名（bb/bb-credit.css）。 */
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';

const KIT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', 'site-kit');
const args = {};
for (let i = 2; i < process.argv.length; i++) { const k = process.argv[i].replace(/^--/, ''); if (k === 'no-hub') args.noHub = true; else args[k] = process.argv[++i]; }
for (const k of ['game', 'site']) if (!args[k]) { console.error('缺少 --' + k + '。用法见文件开头。'); process.exit(2); }
const SITE = path.resolve(args.site), GAME = path.resolve(args.game), OUT = path.join(SITE, 'zhapiville'), OLD = path.join(SITE, 'cozyville');
if (!fs.existsSync(path.join(GAME, 'index.html')) || !fs.existsSync(path.join(GAME, 'src', 'main.js'))) { console.error('--game 的文件夹不像《扎啤小镇》（要有 index.html 和 src/main.js）：' + GAME); process.exit(2); }
if (!fs.existsSync(path.join(SITE, 'bb', 'bb-auth.js'))) { console.error('--site 的文件夹里没有 bb/bb-auth.js：先用 tools/build.mjs 拼出网站，或者检出 gh-pages。'); process.exit(2); }

const copyDir = (from, to) => {
  fs.mkdirSync(to, { recursive: true });
  for (const e of fs.readdirSync(from, { withFileTypes: true })) {
    const a = path.join(from, e.name), b = path.join(to, e.name);
    if (e.isSymbolicLink() || e.name === '.git') continue;
    if (e.isDirectory()) copyDir(a, b); else if (e.isFile()) fs.copyFileSync(a, b);
  }
};
const copy = (from, to) => { fs.mkdirSync(path.dirname(to), { recursive: true }); fs.copyFileSync(from, to); };
function patch(file, list) {
  let s = fs.readFileSync(file, 'utf8');
  for (const p of list) {
    if (p.done && s.includes(p.done)) { console.log('  已有，跳过：' + p.name); continue; }
    const hits = s.split(p.find).length - 1;
    if (p.optional && hits === 0) continue; /* 只有旧网站里才有的东西 */
    if (hits !== 1) throw new Error(`${path.relative(SITE, file)}：「${p.name}」要找的原文出现了 ${hits} 次（应该正好 1 次）。页面改过了，请对照 tools/add-cozyville.mjs 里的改动表更新这一处。`);
    s = s.replace(p.find, () => p.to);
    console.log('  改好：' + p.name);
  }
  fs.writeFileSync(file, s);
}

const GAME_PATCHES = {
  'index.html': [
    { name: '加载账号、云存档和登录页', done: 'cloud-save.js',
      find: '<script src="town-config.js"></script>\n',
      to: '<script src="town-config.js"></script>\n<script src="../bb/vendor/supabase.js"></script>\n<script src="../bb/bb-config.js"></script>\n<script src="../bb/bb-auth.js"></script>\n<script src="cloud-save.js"></script>\n<script src="gate.js"></script>\n' },
    { name: '登录页的样式', done: 'gate.css', find: '<link rel="stylesheet" href="src/ui/ui.css">\n', to: '<link rel="stylesheet" href="src/ui/ui.css">\n<link rel="stylesheet" href="gate.css">\n' },
    { name: '发链接给朋友时的预览（标题、一句话、图）', done: 'property="og:title"',
      find: '<link rel="stylesheet" href="style.css">\n',
      to: '<meta name="description" content="像素小镇，住的都是真人玩家。种地、钓鱼、串门、帮浇水，把朋友请来做邻居。">\n<meta property="og:type" content="website">\n<meta property="og:site_name" content="Big Brain Arcade">\n<meta property="og:title" content="扎啤小镇：来和我做邻居">\n<meta property="og:description" content="像素小镇，住的都是真人玩家。种地、钓鱼、串门、帮浇水。">\n<meta property="og:url" content="https://bbarcade.fun/zhapiville/">\n<meta property="og:image" content="https://bbarcade.fun/bb/cz/share.png">\n<meta name="twitter:card" content="summary_large_image">\n<link rel="stylesheet" href="style.css">\n' },
    { name: '登录页开着的时候不算“加载太慢”', done: '!window.__czGate', find: 'if (t && !window.__town) {', to: 'if (t && !window.__town && !window.__czGate) {' },
  ],
  'src/main.js': [
    { name: '先登录、取回存档，再进城；存储换成云存档', done: 'window.CZ.gate()',
      find: "  const game = await createGame({ mode: q.get('mode') || 'auto' });\n  window.__town = game;\n",
      to: "  /* bbarcade：必须登录才能玩。登录好、这个账号的存档取回来以后才往下走 */\n  if (!window.CZ || !window.CZ.gate) throw new Error('账号服务没加载出来');\n  await window.CZ.gate();\n  step(0.15, '正在进镇');\n" +
          "  const game = await createGame({ mode: 'local', storage: window.CZ.storage, live: window.CZ.live });\n  window.__town = game;\n  await window.CZ.afterBoot(game);\n" },
  ],
  'src/game.js': [
    { name: '把存储交给后端', done: 'storage: opts.storage',
      find: "createBackend(dbg ? { mode: 'local', clock: () => Date.now() + (window.__townSkip || 0) } : { mode: opts.mode || 'auto' });",
      to: "createBackend(dbg ? { mode: 'local', storage: opts.storage, live: opts.live, clock: () => Date.now() + (window.__townSkip || 0) } : { mode: opts.mode || 'auto', storage: opts.storage, live: opts.live });" },
  ],
  'src/ui/account.js': [
    { name: '账号面板：进度跟着账号走', done: "'进度跟着账号走，",
      find: "else body.appendChild(h('p', { class: 'tn-hint-line' }, uiIcon('lock'), st.done || !window.TOWN_SERVER ? '登录好了。联网存档还没开通，现在的进度还是存在这台设备上。' : '进度现在还存在这台设备上。'));",
      to: "else if (window.CZ) body.appendChild(h('p', { class: 'tn-hint-line' }, uiIcon('check'), '进度跟着账号走，换台设备登录也在。'));\n      else body.appendChild(h('p', { class: 'tn-hint-line' }, uiIcon('lock'), st.done || !window.TOWN_SERVER ? '登录好了。联网存档还没开通，现在的进度还是存在这台设备上。' : '进度现在还存在这台设备上。'));" },
    { name: '账号面板底下的作者署名', done: "class: 'cz-by'",
      find: "    body.appendChild(h('a', { class: 'tn-b-home', href: '../' }, uiIcon('home'), h('span', null, '回游戏厅')));\n",
      to: "    body.appendChild(h('a', { class: 'tn-b-home', href: '../' }, uiIcon('home'), h('span', null, '回游戏厅')));\n    body.appendChild(h('p', { class: 'cz-by' }, '作者 Luffy · 与 Claude 协作'));\n" },
    { name: '退出登录：先把进度交上去，再回登录页', done: 'window.CZ.leave()',
      find: "try { await acc.signOut(); } catch (e) { /* 不管 */ }",
      to: "try { if (window.CZ && window.CZ.leave) { await window.CZ.leave(); return; } await acc.signOut(); } catch (e) { /* 不管 */ }" },
  ],
};
const HUB_PATCHES = {
  'hubart.js': [
    { name: '机柜认得别的文件带来的样子', done: 'BB.cabThemes || {}', find: 'const T = THEMES[theme] || THEMES.off,', to: 'const T = THEMES[theme] || (BB.cabThemes || {})[theme] || THEMES.off,' },
    { name: '柜身上的画可以自己带', done: "typeof T.deco === 'function'", find: "const deco = T.deco === 'lantern'\n", to: "const deco = typeof T.deco === 'function' ? T.deco(T) : T.deco === 'lantern'\n" },
  ],
  'hub.js': [
    { name: '机器名单里摆上别的文件带来的游戏，空机位相应减少', done: 'BB.moreGames',
      find: "    },\n  ];\n  const EMPTY_BAYS = 2;",
      to: "    },\n  ].concat(BB.moreGames || []);\n  const EMPTY_BAYS = Math.max(0, 2 - (BB.moreGames || []).length);" },
    { name: '介绍里的小画可以自己带', done: 'a[2] ||', find: "${A.cardArt ? A.cardArt(a[0]) : ''}", to: "${a[2] || (A.cardArt ? A.cardArt(a[0]) : '')}" },
  ],
  'index.html': [
    { name: '没开脚本时的旧入口换成新名字、新地址', optional: true, done: 'href="zhapiville/"', find: '<a class="plain-go" href="cozyville/">小城</a>', to: '<a class="plain-go" href="zhapiville/">扎啤小镇</a>' },
    { name: '加载《扎啤小镇》那台机器', done: 'bb/hub-cozyville.js', find: '<script src="hub.js"></script>\n', to: '<script src="bb/hub-cozyville.js"></script>\n<script src="hub.js"></script>\n' },
    { name: '《扎啤小镇》那台机器的样式', done: 'bb/hub-cozyville.css', find: '<link rel="stylesheet" href="bb/bb-account.css">\n', to: '<link rel="stylesheet" href="bb/bb-account.css">\n<link rel="stylesheet" href="bb/hub-cozyville.css">\n' },
    { name: '页面最底下的作者署名', done: 'class="bb-credit"', find: '</main>\n', to: '</main>\n\n<footer class="bb-credit">作者 <b>Luffy</b> · 与 Claude 协作</footer>\n' },
    { name: '作者署名的样式', done: 'bb/bb-credit.css', find: '<link rel="stylesheet" href="bb/bb-account.css">\n', to: '<link rel="stylesheet" href="bb/bb-account.css">\n<link rel="stylesheet" href="bb/bb-credit.css">\n' },
    { name: '没开脚本时也有《扎啤小镇》的入口', done: 'href="zhapiville/"', find: '<li class="machine plain"><a class="plain-go" href="changming/">长明</a></li>\n', to: '<li class="machine plain"><a class="plain-go" href="changming/">长明</a></li>\n        <li class="machine plain"><a class="plain-go" href="zhapiville/">扎啤小镇</a></li>\n' },
  ],
};

/* 版本号：见文件开头 */
function stamp() {
  const files = []; (function walk(d, rel) { for (const e of fs.readdirSync(d, { withFileTypes: true }).sort((a, b) => (a.name < b.name ? -1 : 1))) { const r = rel ? rel + '/' + e.name : e.name; if (e.isDirectory()) walk(path.join(d, e.name), r); else files.push(r); } })(OUT, '');
  const h = crypto.createHash('sha256');
  for (const f of files) h.update(f + '\0').update(fs.readFileSync(path.join(OUT, f))).update('\0');
  const v = h.digest('hex').slice(0, 12), q = '?v=' + v;
  /* 模块自己挂的样式表：new URL('./panels-b.css', import.meta.url) */
  for (const f of files) if (/^src\/.*\.js$/.test(f)) { const p = path.join(OUT, f), s = fs.readFileSync(p, 'utf8'), t = s.replace(/new URL\('(\.\/[\w./-]+\.css)', import\.meta\.url\)/g, (_, u) => `new URL('${u}${q}', import.meta.url)`); if (t !== s) fs.writeFileSync(p, t); }
  const map = JSON.stringify({ imports: Object.fromEntries(files.filter((f) => /^(src|vendor)\/.*\.js$/.test(f)).map((f) => ['./' + f, './' + f + q])) });
  const html = path.join(OUT, 'index.html'); let s = fs.readFileSync(html, 'utf8');
  const own = (u) => !/^(https?:|\/|\.\.|data:|#)/.test(u);
  s = s.replace(/(<script[^>]* src=")([^"]+)(")/g, (m, a, u, b) => (own(u) ? a + u + q + b : m)).replace(/(<link rel="stylesheet" href=")([^"]+)(")/g, (m, a, u, b) => (own(u) ? a + u + q + b : m));
  const at = '<meta charset="utf-8">\n';
  if (s.split(at).length !== 2) throw new Error('zhapiville/index.html：找不到 <meta charset="utf-8">，版本号没处放。');
  s = s.replace(at, () => at + `<meta name="cz-version" content="${v}">\n<script type="importmap">${map}</script>\n`);
  fs.writeFileSync(html, s);
  fs.writeFileSync(path.join(OUT, 'version.json'), JSON.stringify({ v, assets: files.filter((f) => /^assets\//.test(f)) }) + '\n');
  console.log('  版本号：' + v);
}

fs.rmSync(OUT, { recursive: true, force: true });
copyDir(GAME, OUT);
for (const f of ['cloud-save.js', 'gate.js', 'gate.css']) copy(path.join(KIT, 'cozyville', f), path.join(OUT, f));
copy(path.join(KIT, 'cozyville', 'moved.html'), path.join(OLD, 'index.html'));
copyDir(path.join(KIT, 'cozyville', 'art'), path.join(SITE, 'bb', 'cz'));
for (const [rel, list] of Object.entries(GAME_PATCHES)) { console.log('zhapiville/' + rel); patch(path.join(OUT, rel), list); }
stamp();
if (args.noHub) console.log('首页：没动（--no-hub）');
else {
  for (const f of ['hub-cozyville.js', 'hub-cozyville.css', 'bb-credit.css']) copy(path.join(KIT, 'hub', f), path.join(SITE, 'bb', f));
  for (const [rel, list] of Object.entries(HUB_PATCHES)) { console.log(rel); patch(path.join(SITE, rel), list); }
}
let n = 0, bytes = 0;
(function walk(d) { for (const e of fs.readdirSync(d, { withFileTypes: true })) { const p = path.join(d, e.name); if (e.isDirectory()) walk(p); else { n++; bytes += fs.statSync(p).size; } } })(OUT);
console.log(`好了：/zhapiville/ ${n} 个文件，${(bytes / 1024).toFixed(0)} KB → ${OUT}`);
