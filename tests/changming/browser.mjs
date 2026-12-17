#!/usr/bin/env node
/* 用无头浏览器把《长明》真的演一遍：开戏 → 三折 → 散戏。鼠标真点，不直接改游戏状态。
   一路上检查：页面报错、卡住不动、画面上出现 undefined / NaN、存档刷新后对不上。
   第二、三折里在战斗中途、领奖、奇遇、货郎、歇脚这些地方各刷新一次页面，再点「续戏」，比对刷新前后的状态。

   用法：node tests/changming/browser.mjs [--game 长明文件夹] [--seeds A,B,C] [--shots 截图文件夹] [--slow]
   页面只在本机跑：不连 Supabase、不连 claude.ai（没有 window.claude，游戏走「只存在这台设备」）、外链字体全部拦掉。
   为了跑得快，开局后把动画节奏 G.spd 调到 0.03；加 --slow 用正常节奏。 */
import fs from 'node:fs';
import path from 'node:path';
import http from 'node:http';
import { createRequire } from 'node:module';
import { GAME } from './load.mjs';
/* playwright 用机器上装好的那份（require 会看 NODE_PATH，import 不看） */
const { chromium } = createRequire(import.meta.url)('playwright');

const argv = process.argv.slice(2);
const opt = k => { const i = argv.indexOf('--' + k); return i >= 0 ? argv[i + 1] : null; };
const DIR = path.resolve(opt('game') || GAME);
const SEEDS = (opt('seeds') || 'E2E1,E2E2,E2E3,E2E4,E2E5,E2E6').split(',');
const SHOTS = opt('shots');
const SLOW = argv.includes('--slow');
if (SHOTS) fs.mkdirSync(SHOTS, { recursive: true });

/* ---- 本机服务器 ---- */
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8' };
const server = http.createServer((req, res) => {
  let p = decodeURIComponent(new URL(req.url, 'http://x').pathname);
  if (p === '/') p = '/index.html';
  const f = path.join(DIR, p);
  if (!f.startsWith(DIR) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { res.writeHead(404); return res.end('no'); }
  res.writeHead(200, { 'content-type': TYPES[path.extname(f)] || 'application/octet-stream' });
  res.end(fs.readFileSync(f));
});
await new Promise(r => server.listen(0, '127.0.0.1', r));
const BASE = 'http://127.0.0.1:' + server.address().port + '/';

const problems = [];
const bad = (seed, what) => { problems.push(seed + '：' + what); console.log('  ✗ ' + what); };
const sleep = ms => new Promise(r => setTimeout(r, ms));

const browser = await chromium.launch();

/* 页面里用的小工具：读状态、替机器人拿主意。全部只读，动作都由外面的鼠标点击完成。 */
const BRAIN = () => {
  const CM = window.CM, G = CM.G, C = CM.CARDS;
  const $ = s => document.querySelector(s), $$ = s => Array.from(document.querySelectorAll(s));
  const W = { finale: 9, everlamp: 9, double: 8, ovation: 8, thousand: 7, bell: 7, reel: 7, firetree: 7, stride: 7, heft: 6, armor: 6, anchor: 6, aside: 6, canter: 6, twine: 6, shuttle: 6, breach: 6, weaver: 6, wildfire: 6 };
  const want = k => (W[k.id] ?? { strike: 1, guard: 1.2, lead: 2 }[k.id] ?? ({ c: 4, u: 5, r: 7 }[C[k.id].rar] || 0)) + (k.up ? 1 : 0) - (CM.isCurse(k) ? 50 : 0);
  window.__bot = {
    state() {
      const r = G.run, c = G.combat;
      return r && JSON.parse(JSON.stringify({ act: r.act, floor: r.floor, hp: r.hp, maxHp: r.maxHp, gold: r.gold, relics: r.relics, deck: r.deck.map(k => k.id + k.up).sort(), spare: r.spare.map(k => k.id + k.up).sort(), node: r.node && { type: r.node.type, r: r.node.r, c: r.node.c, log: (r.node.log || []).length }, phase: r.phase, over: r.over, stats: r.stats,
        combat: c ? { turn: c.turn, php: c.player.hp, pblock: c.player.block, energy: c.energy, hand: c.hand.map(k => k.id), foes: c.enemies.map(e => [e.key, e.hp, e.block, e.dead]) } : null }));
    },
    /* 现在该干什么：返回一个要点的 CSS 选择器（或几个依次点） */
    next() {
      const ov = $$('#overlays .ov').pop();
      if (ov) {
        const q = s => ov.querySelector(s);
        if (q('.finale')) return { done: true, won: !!q('.finale.won') };
        // 换牌 / 挑牌
        if (q('[data-act="pc-ok"]')) {
          const cards = Array.from(ov.querySelectorAll('[data-act="pc"]')).filter(b => !b.classList.contains('off'));
          if (q('.swap') || ov.querySelector('.sheet.swap')) {
            const nk = G.run.spare[G.run.spare.length - 1];
            // 换下最差的一张；新牌不比它好就先收进箱底
            const deck = cards.map(b => ({ b, k: CM.ui.sortCards(G.run.deck)[+b.dataset.i] }));
            const worst = deck.filter(x => x.k && !CM.isCurse(x.k)).sort((a, b) => want(a.k) - want(b.k))[0];
            if (q('[data-act="pc-skip"]') && (!worst || !nk || want(worst.k) >= want(nk))) return { click: ['[data-act="pc-skip"]'], why: 'skip-swap' };
            if (!worst) return { click: ['[data-act="pc-skip"]'] };
            return { click: [`[data-act="pc"][data-i="${worst.b.dataset.i}"]`, '[data-act="pc-ok"]'], why: 'swap' };
          }
          if (!cards.length) return q('[data-act="pc-skip"]') ? { click: ['[data-act="pc-skip"]'] } : { stuck: '挑牌框里一张能挑的都没有，又没有跳过' };
          return { click: [`[data-act="pc"][data-i="${cards[0].dataset.i}"]`, '[data-act="pc-ok"]'], why: 'pick' };
        }
        if (q('[data-act="yes"]')) return { click: ['[data-act="yes"]'] };
        if (q('[data-act="brel"]')) return { click: ['[data-act="brel"]'] };
        if (q('[data-act="rcard"]')) {
          const r = G.run, st = r.node.rw, l = st.r.cards.map((k, i) => [want(k), i]).sort((a, b) => b[0] - a[0]);
          return l[0][0] > 2 ? { click: [`[data-act="rcard"][data-i="${l[0][1]}"]`] } : { click: ['[data-act="rskip"]'] };
        }
        if (q('[data-act="rnext"]')) return { click: ['[data-act="rnext"]'] };
        if (q('[data-act="tea"]')) {
          const r = G.run, tea = q('[data-act="tea"]'), hone = q('[data-act="hone"]');
          if (!tea.disabled && (r.hp < r.maxHp * 0.75 || hone.disabled)) return { click: ['[data-act="tea"]'] };
          if (!hone.disabled) return { click: ['[data-act="hone"]'] };
          return { stuck: '歇脚：喝茶和磨戏都点不了，也没有别的出路' };
        }
        if (q('[data-act="buyc"]')) {
          const r = G.run, sh = r.node.shop, sold = r.node.sold;
          const i = sh.cards.findIndex((k, i) => sold.indexOf('c' + i) < 0 && want(k) >= 6 && r.gold >= CM.price(r, k.price));
          if (i >= 0) return { click: [`[data-act="buyc"][data-i="${i}"]`] };
          const j = sh.relics.findIndex((x, i) => sold.indexOf('r' + i) < 0 && r.gold >= CM.price(r, x.price));
          if (j >= 0) return { click: [`[data-act="buyr"][data-i="${j}"]`] };
          return { click: ['[data-act="go"]'] };
        }
        if (q('[data-act="evo"]')) {
          const opts = Array.from(ov.querySelectorAll('[data-act="evo"]')).filter(b => !b.disabled);
          if (!opts.length) return { stuck: '奇遇：一个选项都点不了' };
          const hp = G.run.hp / G.run.maxHp;
          const pick = hp < 0.5 ? opts.find(b => /回复|回满/.test(b.textContent)) || opts[opts.length - 1] : opts[0];
          return { click: [`[data-act="evo"][data-i="${pick.dataset.i}"]`] };
        }
        if (q('[data-act="go"]')) return { click: ['[data-act="go"]'] };
        if (q('[data-act="close"]')) return { click: ['[data-act="close"]'] };
        return { stuck: '有一层浮层，但上面没有能点的按钮：' + ov.textContent.slice(0, 80) };
      }
      if ($('.title')) return { click: [$('[data-act="continue"]') ? '[data-act="continue"]' : '[data-act="new"]'] };
      if ($('.combat')) {
        const c = G.combat; if (!c || G.busy || c.over) return { wait: 1 };
        const alive = c.alive();
        const inc = alive.reduce((s, e) => { const it = c.intent(e); return s + (it.dmg != null ? it.dmg * (it.hits || 1) : 0); }, 0) + (c.player.st.burn || 0);
        const need = Math.max(0, inc - c.player.block);
        const tgt = alive.slice().sort((a, b) => a.hp + a.block - (b.hp + b.block))[0];
        let best = null, bs = 0;
        c.hand.forEach(k => {
          const d = C[k.id], v = CM.cardVals(k);
          const t = d.t ? (d.can ? alive.find(e => d.can(c, e, v)) : tgt) : null;
          if (d.t && !t) return; if (!c.canPlay(k, t)) return;
          const cost = Math.max(0, CM.cardCost(k)), lv = c.liveVals(k, t || undefined).v;
          let s = 0;
          if (d.type === 'pow') s = c.turn <= 3 ? 30 : 8;
          else if (d.type === 'atk') { let n = typeof lv.d === 'number' ? lv.d * (lv.h || 1) : 0; if (k.id === 'thousand') n = lv.d * c.energy; if (!d.t) n *= alive.length; s = n / Math.max(1, cost) + (t && n >= t.hp + t.block ? 20 : 0); }
          else { const b = typeof lv.b === 'number' ? lv.b : 0; s = (need > 0 ? Math.min(b, need) * 1.3 : b * 0.2) / Math.max(1, cost); if (/oil|flip|pose|rummage/.test(k.id)) s = 6; if (k.id === 'puppet') s = 15; if (/bind|twine|kindle|stir|dim/.test(k.id)) s = Math.max(s, 5); }
          if (cost === 0) s += 2;
          if (s > bs) { bs = s; best = { k, t }; }
        });
        if (!best) return { click: ['#endturn'], why: 'end' };
        const sel = `#hand .card[data-uid="${best.k.uid}"]`;
        if (C[best.k.id].t && alive.length > 1) return { click: [sel, '#u-' + best.t.uid], why: 'play ' + best.k.id };
        return { click: [sel], why: 'play ' + best.k.id };
      }
      if ($('.mapscreen')) {
        const r = G.run, open = $$('.node.open');
        if (!open.length) return { stuck: '地图上没有能走的节点' };
        const hp = r.hp / r.maxHp;
        const sc = b => { const t = b.className.split(' ')[1]; return ({ rest: hp < 0.55 ? 9 : 2, elite: hp > 0.8 ? 5 : -4, shop: r.gold > 140 ? 6 : 1, event: 3, chest: 4, fight: 3, boss: 0 }[t] || 0) + (+b.dataset.c) * 0.01; };
        const b = open.sort((x, y) => sc(y) - sc(x))[0];
        return { click: [`.node.open[data-r="${b.dataset.r}"][data-c="${b.dataset.c}"]`], kind: b.className.split(' ')[1] };
      }
      return { wait: 1 };
    },
    /* 画面上不该出现的字 */
    junk() {
      const t = document.querySelector('#app').innerText;
      const m = t.match(/undefined|NaN|\[object |null(?![a-z])|Infinity/);
      if (m) return m[0] + ' … ' + t.slice(Math.max(0, m.index - 40), m.index + 40).replace(/\s+/g, ' ');
      // 生命条、数字是否越界
      const bars = $$('.hpbar span').map(s => s.textContent).filter(s => !/^\d+\/\d+$/.test(s));
      if (bars.length) return '生命条上的字不对：' + bars.join(',');
      return '';
    },
  };
};

async function newPage(storage) {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  await ctx.route(/^(?!http:\/\/127\.0\.0\.1)/, r => r.abort());   // 只许访问本机：不碰 Supabase、不加载外链字体
  const page = await ctx.newPage();
  page.errs = [];
  page.on('pageerror', e => page.errs.push('页面报错：' + e.message));
  page.on('console', m => { if (m.type() === 'error' && !/ERR_FAILED|net::/.test(m.text())) page.errs.push('console.error：' + m.text()); });
  if (storage) await ctx.addInitScript(s => { if (!sessionStorage.getItem('__seeded')) { for (const [k, v] of Object.entries(s)) localStorage.setItem(k, v); sessionStorage.setItem('__seeded', 1); } }, storage);
  await page.goto(BASE);
  await boot(page);
  return page;
}
async function boot(page) {
  await page.waitForFunction(() => window.CM && CM.G && document.querySelector('.title'));
  await page.evaluate(BRAIN);
  if (!SLOW) await page.evaluate(() => { CM.G.spd = 0.03; });
}
async function reload(page) {
  await page.reload();
  await boot(page);
}
const ls = page => page.evaluate(() => Object.fromEntries(Object.keys(localStorage).map(k => [k, localStorage.getItem(k)])));

/* 演一局：一步一步按 __bot.next() 点下去，直到散戏。onStep 可以在某些时刻插进来刷新页面。 */
async function play(page, seed, o = {}) {
  let last = '', same = 0, steps = 0, actSeen = -1;
  const t0 = Date.now();
  while (steps++ < 6000) {
    const nx = await page.evaluate(() => window.__bot.next());
    if (page.errs.length) { page.errs.splice(0).forEach(e => bad(seed, e)); }
    if (nx.done) return nx;
    if (nx.stuck) { bad(seed, '卡住：' + nx.stuck); await shot(page, seed + '-stuck'); return { stuck: true }; }
    const st = await page.evaluate(() => window.__bot.state());
    if (st && st.act !== actSeen) { actSeen = st.act; console.log(`  第${'一二三'[st.act]}折开始：生命 ${st.hp}/${st.maxHp}，铜钱 ${st.gold}，行头 ${st.relics.join(' ')}`); await shot(page, `${seed}-act${st.act + 1}-map`); }
    const junk = await page.evaluate(() => window.__bot.junk());
    if (junk) { bad(seed, '画面上有不该出现的字：' + junk); await shot(page, seed + '-junk'); }
    if (o.onStep && (await o.onStep(st, nx))) continue;
    if (nx.wait) {
      const key = JSON.stringify(st && st.combat);
      if (key === last) { if (++same > 400) { bad(seed, '画面 10 秒不动：' + key); await shot(page, seed + '-frozen'); return { stuck: true }; } } else { same = 0; last = key; }
      await sleep(25); continue;
    }
    same = 0;
    for (const sel of nx.click) {
      try { await page.click(sel, { timeout: 3000 }); }
      catch (e) {
        // 真点点不到（被挡住、看不见）：先记下，再用脚本点，免得一个显示问题挡住后面所有检查
        const vis = await page.evaluate(s => { const el = document.querySelector(s); if (!el) return 'missing'; const r = el.getBoundingClientRect(); const top = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2); return `${Math.round(r.left)},${Math.round(r.top)} ${Math.round(r.width)}x${Math.round(r.height)} 上面盖着 ${top ? top.className || top.tagName : '无'}`; }, sel);
        if (vis === 'missing') break;
        if (!/^#hand|^#u-/.test(sel)) bad(seed, `鼠标点不到 ${sel}（${vis}）`);
        await page.evaluate(s => { const el = document.querySelector(s); el && el.dispatchEvent(new MouseEvent('click', { bubbles: true })); }, sel);
      }
      await sleep(20);
    }
  }
  bad(seed, '6000 步还没演完'); return { stuck: true };
}
async function shot(page, name) { if (SHOTS) await page.screenshot({ path: path.join(SHOTS, name + '.png') }).catch(() => {}); }

/* 刷新前后比状态：刷新再续戏，应该回到一模一样的地方 */
async function reloadCheck(page, seed, label) {
  await page.waitForFunction(() => !CM.G.busy, null, { timeout: 5000 }).catch(() => {});
  const before = await page.evaluate(() => window.__bot.state());
  const shopBefore = await page.evaluate(() => CM.G.run && CM.G.run.node && CM.G.run.node.shop ? JSON.stringify(CM.G.run.node.shop) : '');
  await reload(page);
  const hasCont = await page.$('[data-act="continue"]');
  if (!hasCont) { bad(seed, `${label}：刷新后标题上没有「续戏」`); return; }
  await page.click('[data-act="continue"]');
  await page.waitForFunction(() => CM.G.run && !CM.G.busy && (document.querySelector('.combat') ? CM.G.combat : true), null, { timeout: 8000 }).catch(() => {});
  await sleep(120);
  const after = await page.evaluate(() => window.__bot.state());
  const shopAfter = await page.evaluate(() => CM.G.run && CM.G.run.node && CM.G.run.node.shop ? JSON.stringify(CM.G.run.node.shop) : '');
  const strip = s => s && Object.assign({}, s, { phase: undefined });
  const a = JSON.stringify(strip(before)), b = JSON.stringify(strip(after));
  if (a !== b) bad(seed, `${label}：刷新后状态变了\n      前 ${a}\n      后 ${b}`);
  else if (shopBefore !== shopAfter) bad(seed, `${label}：刷新后货郎的货变了`);
  else console.log(`  ✓ ${label}：刷新后接着演，状态一致`);
}

/* ---------- 1. 从头演到尾，第二、三折里各处刷新 ---------- */
let wins = 0;
for (const seed of SEEDS) {
  console.log(`\n【${seed}】从开戏演到散戏`);
  const page = await newPage({ 'cm.settings': JSON.stringify({ sfx: false, fast: true, calm: true }) });
  // 固定种子：开戏前把随机种子钉住
  await page.evaluate(s => { CM.randomSeed = () => s; }, seed);
  const done = {};
  const res = await play(page, seed, {
    async onStep(st, nx) {
      if (!st || st.act < 1) return false;
      const key = st.act + ':';
      // 战斗打到第 2 回合中间
      if (st.combat && st.combat.turn >= 2 && st.node.log > 2 && !done[key + 'combat' + st.node.type]) { done[key + 'combat' + st.node.type] = 1; await reloadCheck(page, seed, `第${'一二三'[st.act]}折 ${st.node.type} 战斗中途`); await page.evaluate(() => { CM.G.spd = 0.03; }); return true; }
      const ov = await page.evaluate(() => { const o = Array.from(document.querySelectorAll('#overlays .ov')).pop(); return o ? (o.querySelector('[data-act="rcard"],[data-act="brel"]') ? 'reward' : o.querySelector('[data-act="buyc"]') ? 'shop' : o.querySelector('[data-act="evo"]') ? 'event' : o.querySelector('[data-act="tea"]') ? 'rest' : '') : ''; });
      if (ov && !done[key + ov]) { done[key + ov] = 1; await reloadCheck(page, seed, `第${'一二三'[st.act]}折 ${ov === 'reward' ? '领奖' : ov === 'shop' ? '货郎' : ov === 'event' ? '奇遇' : '歇脚'}`); await page.evaluate(() => { CM.G.spd = 0.03; }); return true; }
      if (st.combat && st.node.type === 'boss' && !done[key + 'bossshot']) { done[key + 'bossshot'] = 1; await shot(page, `${seed}-act${st.act + 1}-boss`); }
      return false;
    },
  });
  const st = await page.evaluate(() => ({ score: document.querySelector('.finale .score b')?.textContent, run: CM.G.run && { act: CM.G.run.act, floor: CM.G.run.floor, over: CM.G.run.over } }));
  console.log(`  结果：${res.won ? '通关' : res.stuck ? '卡住' : '散戏'}，第${'一二三'[st.run?.act ?? 0]}折，第 ${st.run?.floor} 步，得分 ${st.score}`);
  if (res.won) wins++;
  await sleep(1200);   // 散戏面板有淡入，等它显出来再截图
  await shot(page, seed + '-end');
  // 散戏以后：存档应该清掉，标题上不该再有续戏
  if (!res.stuck) {
    const store = await ls(page);
    if (store['cm.run']) bad(seed, '散戏以后本机存档没清掉');
    await page.click('[data-act="home"]').catch(() => {});
    await reload(page);
    if (await page.$('[data-act="continue"]')) bad(seed, '散戏以后刷新，标题上还有「续戏」');
  }
  await page.context().close();
}

/* ---------- 2. 直接从存档进第二、三折的首领战（机器人打不到的时候也能测到） ---------- */
for (const act of [1, 2]) {
  const seed = 'BOSS' + act;
  console.log(`\n【${seed}】存档直接进第${'一二三'[act]}折首领战`);
  const page = await newPage({ 'cm.settings': JSON.stringify({ sfx: false, fast: true, calm: true }) });
  await page.evaluate(([s, act]) => {
    const r = CM.newRun({ seed: s, mode: 'solo', len: 3 });
    r.act = act; r.maxHp = 140; r.hp = 140; r.gold = 300; r.relics = ['wick', 'lampstand', 'goldthread', 'tassel'];
    const good = ['finale', 'finale', 'reel', 'reel', 'reel', 'heft', 'firetree', 'armor', 'armor', 'bell', 'stride', 'everlamp', 'double', 'chain', 'chain', 'shuttle', 'shuttle', 'twine', 'aside', 'cloud', 'cloud', 'dodge', 'dodge', 'breach', 'wheel', 'wheel', 'flip', 'anchor', 'oil', 'bind'];
    r.deck = good.map(id => ({ id, up: 1 }));
    r.spare = [{ id: 'strike', up: 0 }];
    r.pos = { r: CM.MAP.ROWS - 1, c: 0 }; r.floor = 9 + act * 9; r.path = ['7-0'];
    r.savedAt = Date.now();
    localStorage.setItem('cm.run', JSON.stringify(r));
  }, [seed, act]);
  await reload(page);
  await page.click('[data-act="continue"]');
  await page.waitForSelector('.mapscreen');
  await page.click(`.node.open.boss`);
  let turns = 0;
  const res = await play(page, seed, { async onStep(st) {
    if (st && st.combat && st.combat.turn === 3 && !turns) { turns = 1; await shot(page, seed + '-fight'); await reloadCheck(page, seed, `第${'一二三'[act]}折首领战第 3 回合`); await page.evaluate(() => { CM.G.spd = 0.03; }); return true; }
    return false;
  } }).catch(e => ({ err: e }));
  const st = await page.evaluate(() => window.__bot.state());
  console.log(`  结果：${res.won ? '通关' : res.stuck ? '卡住' : '演到 ' + JSON.stringify(st && { act: st.act, over: st.over })}`);
  await page.context().close();
}

/* ---------- 3. 定点检查 ---------- */
{
  const seed = 'REST';
  console.log('\n【REST】戴着无常面具、牌都磨过了，走进歇脚，要有出路');
  const page = await newPage({ 'cm.settings': JSON.stringify({ sfx: false }) });
  await page.evaluate(() => {
    const r = CM.newRun({ seed: 'REST', mode: 'solo', len: 3 });
    r.act = 1; r.relics.push('mask'); r.deck.forEach(k => { if (CM.CARDS[k.id].u) k.up = 1; });
    r.pos = { r: 6, c: 0 }; r.path = ['6-0']; r.floor = 16; r.phase = 'node'; r.node = { type: 'rest', r: 7, c: 0 }; r.savedAt = Date.now();
    CM.G.run = null; localStorage.setItem('cm.run', JSON.stringify(r));
  });
  await reload(page);
  await page.click('[data-act="continue"]');
  const btns = await page.evaluate(() => Array.from(document.querySelectorAll('#overlays .opt')).map(b => b.dataset.act + (b.disabled ? '(灰)' : '')).join(' '));
  if (!/leave(?!\()/.test(btns)) bad(seed, '歇脚：喝茶、磨戏都做不了时没有出路（按钮：' + btns + '）');
  else {
    await page.click('[data-act="leave"]');
    const back = await page.waitForSelector('.mapscreen', { timeout: 3000 }).then(() => page.evaluate(() => CM.G.run.phase === 'map' && !document.querySelector('#overlays .ov') && JSON.parse(localStorage.getItem('cm.run')).phase === 'map'), () => false);
    if (back) console.log('  ✓ 点「坐一会儿就走」回到地图，存档也记成走完了'); else bad(seed, '歇脚：点了离开没回到地图');
  }
  // 平常的歇脚不该多出这个按钮
  await page.evaluate(() => { const r = CM.newRun({ seed: 'REST2', mode: 'solo', len: 3 }); r.act = 1; r.hp = 30; r.pos = { r: 6, c: 0 }; r.path = ['6-0']; r.phase = 'node'; r.node = { type: 'rest', r: 7, c: 0 }; r.savedAt = Date.now(); CM.G.run = null; localStorage.setItem('cm.run', JSON.stringify(r)); });
  await reload(page); await page.click('[data-act="continue"]');
  if (await page.$('[data-act="leave"]')) bad(seed, '平常的歇脚也出现了「坐一会儿就走」');
  else console.log('  ✓ 平常的歇脚只有喝茶和磨戏');
  if (page.errs.length) page.errs.splice(0).forEach(e => bad(seed, e));
  await page.context().close();
}
{
  const seed = 'DAILY';
  console.log('\n【DAILY】每日一折：只演第一折，打完首领就散戏');
  const page = await newPage({ 'cm.settings': JSON.stringify({ sfx: false }) });
  await page.click('[data-act="daily"]');
  let ok = false;
  for (let tries = 0; tries < 3 && !ok; tries++) {
    const res = await play(page, seed);
    const info = await page.evaluate(() => ({ big: document.querySelector('.finale .big')?.textContent, act: CM.G.run && CM.G.run.act, mode: CM.G.run && CM.G.run.mode, over: CM.G.run && CM.G.run.over }));
    if (info.mode !== 'daily') { bad(seed, '每日一折演成了 ' + info.mode); break; }
    if (info.act !== 0) { bad(seed, '每日一折演到了第' + (info.act + 1) + '折'); break; }
    if (res.won) { ok = info.big === '满堂彩'; console.log(ok ? '  ✓ 打完第一折首领就是「满堂彩」' : ''); if (!ok) bad(seed, '每日一折打完的结语不对：' + info.big); }
    else if (res.stuck) break;
    else { console.log('  这次散戏在第一折，再演一次'); await page.click('[data-act="again"]'); }
  }
  if (page.errs.length) page.errs.splice(0).forEach(e => bad(seed, e));
  await page.context().close();
}

await browser.close(); server.close();
console.log(`\n${SEEDS.length} 局里通关 ${wins} 局。发现的问题 ${problems.length} 个。`);
problems.forEach(p => console.log(' - ' + p.split('\n')[0]));
process.exit(problems.length ? 1 : 0);
