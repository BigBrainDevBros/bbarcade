#!/usr/bin/env node
/* 把 bbarcade 首页和《长明》两个页面的文件，加上 site-kit 里的账号和云端文件，拼成可以直接上传的网站。

   用法：
     node tools/build.mjs --hub <首页文件夹> --changming <长明文件夹> --out <输出文件夹> [--faceoff <FaceOff 文件夹>]

   网站的样子：
     /                首页（bbarcade）
     /bb/             首页和所有游戏共用的账号文件
     /favicon.ico、/apple-touch-icon.png、/site.webmanifest、/icon/   网站图标
     /changming/      《长明》
     /faceoff/        不带 --faceoff：一页转到 FaceOff 现在的地址；带了：FaceOff 的文件原样放进来

   对两个页面的改动都写在下面的 PATCHES 里，每一处都按原文找，找不到或找到不止一处就停下来报错，
   不会悄悄改错地方；页面里已经有这处改动时会跳过。页面的原文件不动，只改输出文件夹里的那一份。 */
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const KIT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', 'site-kit');
const args = {};
for (let i = 2; i < process.argv.length; i += 2) args[process.argv[i].replace(/^--/, '')] = process.argv[i + 1];
for (const k of ['hub', 'changming', 'out']) if (!args[k]) { console.error('缺少 --' + k + '。用法见文件开头。'); process.exit(2); }
const OUT = path.resolve(args.out);

const copyDir = (from, to, skip) => {
  fs.mkdirSync(to, { recursive: true });
  for (const e of fs.readdirSync(from, { withFileTypes: true })) {
    if (skip && skip(e.name)) continue;
    const a = path.join(from, e.name), b = path.join(to, e.name);
    if (e.isSymbolicLink()) continue;
    if (e.isDirectory()) copyDir(a, b, skip); else if (e.isFile()) fs.copyFileSync(a, b);
  }
};
const copy = (from, to) => { fs.mkdirSync(path.dirname(to), { recursive: true }); fs.copyFileSync(from, to); };

/* 一处改动：find 是原文（字符串或正则），to 是换成什么，done 是“已经改过”的标记 */
function patch(file, list) {
  let s = fs.readFileSync(file, 'utf8');
  const log = [];
  for (const p of list) {
    if (p.done && s.includes(p.done)) { log.push('  已有，跳过：' + p.name); continue; }
    let hits;
    if (typeof p.find === 'string') hits = s.split(p.find).length - 1;
    else hits = (s.match(new RegExp(p.find.source, p.find.flags.includes('g') ? p.find.flags : p.find.flags + 'g')) || []).length;
    if (hits !== 1) throw new Error(`${path.relative(OUT, file)}：「${p.name}」要找的原文出现了 ${hits} 次（应该正好 1 次）。页面改过了，请对照 tools/build.mjs 里的 PATCHES 更新这一处。`);
    s = s.replace(p.find, typeof p.to === 'function' ? p.to : () => p.to);
    log.push('  改好：' + p.name);
  }
  fs.writeFileSync(file, s);
  return log;
}

const GAME_URL = /https:\/\/claude\.ai\/artifact\/2mn8oRPcQD84DbjfTGD24e/;
const PATCHES = {
  /* ---------- 《长明》 ---------- */
  'changming/net.js': [
    { name: '有 bbarcade 的云就用它，没有才用 Claude 页面的服务', done: 'root.BB.cloud', find: 'const cl = root.claude;', to: 'const cl = (root.BB && root.BB.cloud) || root.claude;' },
    { name: '艺名最长 24 个字（和用户名一样）', done: '.trim().slice(0, 24);', find: ".trim().slice(0, 12);", to: '.trim().slice(0, 24);' },
  ],
  'changming/ui.js': [
    { name: '戏牌里的艺名最长 24 个字', done: 'id="pf-name" maxlength="24"', find: 'id="pf-name" maxlength="12"', to: 'id="pf-name" maxlength="24"' },
    { name: '开场的账号小牌可以换', done: 'if (UI.chipHTML) return UI.chipHTML();', find: 'function chipHTML() {\n', to: 'function chipHTML() {\n    if (UI.chipHTML) return UI.chipHTML();\n' },
    { name: '戏牌里的账号说明可以换', done: 'if (UI.accountNote) return UI.accountNote();', find: 'function accountNote() {\n', to: 'function accountNote() {\n    if (UI.accountNote) return UI.accountNote();\n' },
    { name: '戏牌可以换成带登录的', done: 'if (UI.showProfile) return UI.showProfile();', find: 'function showProfile() {\n', to: 'function showProfile() {\n    if (UI.showProfile) return UI.showProfile();\n' },
    { name: '开场右下角：Claude 的分享按钮换成回首页', done: 'UI.footExtra ?', find: '<claude-people></claude-people><claude-share></claude-share></span></div>\n    </section>`;', to: "${UI.footExtra ? UI.footExtra() : '<claude-people></claude-people><claude-share></claude-share>'}</span></div>\n    </section>`;" },
    { name: '对台戏大厅里“要登录 Claude”的提示可以换', done: 'UI.raceNote ?', find: /<div class="note">对方也要能打开这一页并且登录 Claude：[^`\n]*?<claude-share><\/claude-share><\/span><\/div>/, to: m => '${UI.raceNote ? UI.raceNote() : `' + m + '`}' },
  ],
  'changming/index.html': [
    { name: '网站图标', done: 'rel="icon"', find: '<meta name="viewport" content="width=device-width, initial-scale=1">\n', to: '<meta name="viewport" content="width=device-width, initial-scale=1">\n<link rel="icon" href="../favicon.ico" sizes="16x16 32x32 48x48">\n<link rel="icon" href="../icon/icon-192.png" sizes="192x192" type="image/png">\n<link rel="apple-touch-icon" href="../apple-touch-icon.png">\n' },
    { name: '加载账号和云端文件', done: 'cloud-bb.js', find: '<script src="net.js"></script>\n', to: '<script src="../bb/vendor/supabase.js"></script>\n<script src="../bb/bb-config.js"></script>\n<script src="../bb/bb-auth.js"></script>\n<script src="cloud-bb.js"></script>\n<script src="net.js"></script>\n<script src="net-bb.js"></script>\n' },
    { name: '加载登录界面', done: 'account-ui.js', find: '<script src="ui.js"></script>\n', to: '<script src="ui.js"></script>\n<script src="account-ui.js"></script>\n' },
    { name: '加载进门的登录页', done: 'gate.js', find: /<script src="account-ui\.js[^"]*"><\/script>\n/, to: m => m + '<script src="gate.js"></script>\n' },
    { name: '登录页的样式', done: 'gate.css', find: '<link rel="stylesheet" href="style.css">\n', to: '<link rel="stylesheet" href="style.css">\n<link rel="stylesheet" href="gate.css">\n' },
  ],
  /* 必须登录才能玩：开锣之前先等 CM.gate()。登录页没加载出来时不开锣，不会漏成“不登录也能玩” */
  'changming/main.js': [
    { name: '没登录不开锣', done: 'CM.gate', find: "  function start() {\n    const app = document.getElementById('app');\n", to: "  async function start() {\n    const app = document.getElementById('app');\n    if (!CM.gate) { document.getElementById('view').innerHTML = '<p style=\"margin:auto;font-size:1.3em;color:#3e1f0d\">登录页没加载出来，刷新一下再试。</p>'; return; }\n    await CM.gate();\n" },
    { name: '认人和取存档在登录页里做完了，这里不再做一遍', done: '登录页里已经取好', find: /    \/\* 账号在后台慢慢认；[^\n]*\n    N\.init\(\)\.then\([^\n]*\n/, to: "    /* 账号和云端存档，登录页里已经取好 */\n" },
  ],
  /* ---------- 首页 ---------- */
  /* hub.js 不用改：12-16 起首页自己认域名，放在 bbarcade.fun（或 github.io）下时，
     「开始」按钮直接在当前页面打开旁边的 changming/；只有没开脚本时的那个链接要改（下面 index.html 第一条）。 */
  'index.html': [
    { name: '网站图标', done: 'rel="icon"', find: '<meta name="viewport" content="width=device-width, initial-scale=1">\n', to: '<meta name="viewport" content="width=device-width, initial-scale=1">\n<link rel="icon" href="favicon.ico" sizes="16x16 32x32 48x48">\n<link rel="icon" href="icon/icon-192.png" sizes="192x192" type="image/png">\n<link rel="apple-touch-icon" href="apple-touch-icon.png">\n<link rel="manifest" href="site.webmanifest">\n' },
    { name: '没开脚本时的入口也改成 /changming/', done: 'href="changming/"', find: new RegExp('href="' + GAME_URL.source + '" target="_blank" rel="noopener"'), to: 'href="changming/"' },
    { name: '加载账号按钮的样式', done: 'bb/bb-account.css', find: '<link rel="stylesheet" href="style.css">\n', to: '<link rel="stylesheet" href="style.css">\n<link rel="stylesheet" href="bb/bb-account.css">\n' },
    { name: '加载账号按钮', done: 'bb/bb-account.js', find: '<script src="hub.js"></script>\n', to: '<script src="hub.js"></script>\n<script src="bb/vendor/supabase.js"></script>\n<script src="bb/bb-config.js"></script>\n<script src="bb/bb-auth.js"></script>\n<script src="bb/bb-account.js"></script>\n' },
  ],
};

if (fs.existsSync(OUT) && fs.readdirSync(OUT).length) { console.error('输出文件夹不是空的：' + OUT + '。换一个新的文件夹。'); process.exit(2); }
copyDir(path.resolve(args.hub), OUT);
copyDir(path.resolve(args.changming), path.join(OUT, 'changming'));
copy(path.join(KIT, 'vendor', 'supabase.js'), path.join(OUT, 'bb', 'vendor', 'supabase.js'));
for (const f of ['bb-config.js', 'bb-auth.js']) copy(path.join(KIT, f), path.join(OUT, 'bb', f));
for (const f of ['bb-account.js', 'bb-account.css']) copy(path.join(KIT, 'hub', f), path.join(OUT, 'bb', f));
for (const f of ['cloud-bb.js', 'net-bb.js', 'account-ui.js', 'gate.js', 'gate.css']) copy(path.join(KIT, 'changming', f), path.join(OUT, 'changming', f));
copy(path.join(KIT, '404.html'), path.join(OUT, '404.html'));
/* 网站图标：标签页、苹果主屏幕和清单文件放在根目录，大图放 icon/（用 tools/icon.mjs 画的） */
for (const f of ['favicon.ico', 'apple-touch-icon.png', 'site.webmanifest']) copy(path.join(KIT, 'icon', f), path.join(OUT, f));
for (const f of ['icon-192.png', 'icon-512.png', 'icon-maskable-512.png']) copy(path.join(KIT, 'icon', f), path.join(OUT, 'icon', f));
if (args.faceoff) {
  const src = path.resolve(args.faceoff);
  if (!fs.existsSync(path.join(src, 'index.html'))) { console.error('--faceoff 的文件夹里没有 index.html：' + src); process.exit(2); }
  copyDir(src, path.join(OUT, 'faceoff'), n => n === '.git' || n === '.github' || n === 'node_modules');
  console.log('faceoff/：放进了 FaceOff 的文件（原样，没有改动）');
} else {
  copy(path.join(KIT, 'faceoff', 'index.html'), path.join(OUT, 'faceoff', 'index.html'));
  console.log('faceoff/：一页转到 FaceOff 现在的地址');
}
for (const [rel, list] of Object.entries(PATCHES)) {
  console.log(rel);
  for (const line of patch(path.join(OUT, rel), list)) console.log(line);
}
/* 《长明》里和登录有关的文件带上版本号（按内容算）：浏览器里还留着旧文件的人，也会一起换成新的，不会新旧混用 */
{
  const page = path.join(OUT, 'changming', 'index.html');
  let h = fs.readFileSync(page, 'utf8');
  for (const f of ['net.js', 'ui.js', 'cloud-bb.js', 'net-bb.js', 'account-ui.js', 'gate.js', 'gate.css', 'main.js']) {
    const v = crypto.createHash('sha256').update(fs.readFileSync(path.join(OUT, 'changming', f))).digest('hex').slice(0, 8);
    h = h.replace(new RegExp('((?:src|href)=")' + f.replace('.', '\\.') + '(?:\\?v=[0-9a-f]+)?"'), (_, x) => x + f + '?v=' + v + '"');
  }
  fs.writeFileSync(page, h);
}
let n = 0, bytes = 0;
(function walk(d) { for (const e of fs.readdirSync(d, { withFileTypes: true })) { const p = path.join(d, e.name); if (e.isDirectory()) walk(p); else { n++; bytes += fs.statSync(p).size; } } })(OUT);
console.log(`好了：${n} 个文件，${(bytes / 1024).toFixed(0)} KB → ${OUT}`);
