#!/usr/bin/env node
/* 《扎啤小镇》背景音乐的测试：什么地方什么时候放哪首、在边上来回走会不会来回换、走回来接着放、
   静音和切走会不会停、取不到文件会不会拖累游戏、曲子文件齐不齐。用假的播放机和假的钟，不出声；好不好听要人听。
   用法：node tests/zhapiville-music.mjs <游戏文件夹或者拼好的网站文件夹> */
import fs from 'node:fs'; import path from 'node:path'; import { pathToFileURL } from 'node:url';
if (!process.argv[2]) { console.error('用法：node tests/zhapiville-music.mjs <游戏文件夹>'); process.exit(2); }
let GAME = path.resolve(process.argv[2]), SITE = null;
if (fs.existsSync(path.join(GAME, 'zhapiville/src/rules/index.js'))) { SITE = GAME; GAME = path.join(GAME, 'zhapiville'); }
let pass = 0, fail = 0; const ok = (c, t) => { if (c) { pass++; console.log('  ✓ ' + t); } else { fail++; console.log('  ✗ ' + t); } }, section = (t) => console.log(t);

/* 假钟：setInterval / setTimeout 都归它管 */
let now = 1e6, seq = 0; const jobs = new Map();
globalThis.setTimeout = (f, ms = 0) => { jobs.set(++seq, { f, at: now + ms }); return seq; }; globalThis.setInterval = (f, ms) => { jobs.set(++seq, { f, at: now + ms, every: ms }); return seq; };
globalThis.clearTimeout = globalThis.clearInterval = (i) => jobs.delete(i);
const run = async (ms) => { const end = now + ms; for (;;) { let k = null; for (const [i, j] of jobs) if (j.at <= end && (!k || j.at < k[1].at)) k = [i, j]; if (!k) break; now = Math.max(now, k[1].at); if (k[1].every) k[1].at += k[1].every; else jobs.delete(k[0]); k[1].f(); await Promise.resolve(); await Promise.resolve(); } now = end; };
/* 假播放机 */
const LEN = 120; let blocked = false, broken = false; const all = [];
class FakeAudio {
  constructor() { this.h = {}; this.paused = true; this.src = ''; this.t0 = 0; this.pos = 0; all.push(this); }
  get name() { const m = /music\/(\w+)\.mp3/.exec(this.src); return m ? m[1] : null; }
  get currentTime() { return this.pos + (this.paused ? 0 : (now - this.t0) / 1000); }
  get ended() { return this.currentTime >= LEN; }
  addEventListener(k, f) { (this.h[k] = this.h[k] || []).push(f); }
  fire(k) { (this.h[k] || []).forEach((f) => f()); }
  load() { this.pos = 0; this.paused = true; clearTimeout(this.end); if (broken) setTimeout(() => this.fire('error'), 50); }
  play() { if (blocked) return Promise.reject(Object.assign(new Error('x'), { name: 'NotAllowedError' })); if (this.paused) { this.paused = false; this.t0 = now; if (this.name) this.end = setTimeout(() => { this.pos = LEN; this.paused = true; this.fire('ended'); }, (LEN - this.pos) * 1000); } return Promise.resolve(); }
  pause() { if (!this.paused) { this.pos = this.currentTime; this.paused = true; clearTimeout(this.end); } }
}
class Param { constructor() { this.v = 1; this.r = null; } get value() { const r = this.r; if (!r) return this.v; const k = Math.min(1, Math.max(0, (now - r.a) / (r.b - r.a || 1))); return r.from + (r.to - r.from) * k; } set value(x) { this.v = x; this.r = null; } cancelScheduledValues() { this.v = this.value; this.r = null; } setValueAtTime(v, t) { this.v = v; this.at = t * 1000; } linearRampToValueAtTime(to, t) { this.r = { from: this.v, to, a: Math.max(now, this.at || now), b: t * 1000 }; } }
const mk = () => ({ get currentTime() { return now / 1000; }, state: 'running', createMediaElementSource: () => ({ connect() {} }), createGain: () => ({ gain: new Param(), connect() {} }) });
const sfxOf = () => { const s = { ctx: mk(), muted: false, vol: 4, audio: () => ({ ctx: s.ctx, master: {} }), volume: () => s.vol }; return s; };

const M = await import(pathToFileURL(path.join(GAME, 'src/engine/music.js')).href); const { placeOf, playlist, partOf, createMusic } = M;
const DAY = { hour: 12, season: 'summer', story: false };
const start = async (sit = {}, opt = {}) => { all.length = 0; jobs.clear(); const sfx = sfxOf(), m = createMusic(sfx, { makeAudio: () => new FakeAudio(), random: () => 0.5, clock: () => now, ...opt }); const at = { scene: 'town', ...DAY, ...sit }; const go = async (o, ms) => { Object.assign(at, o); for (let t = 0; t < ms; t += 500) { m.update({ ...at }); await run(500); } }; await go({}, 3000); const loud = () => (m._decks() || []).filter((d) => !d.el.paused && d.el.name && d.gain.gain.value > 0.01).map((d) => d.el.name); return { m, sfx, go, loud }; };

section('放哪几首');
ok(['town', 'road', 'town:T2'].every((s) => placeOf(s) === 'town') && ['plaza', 'home', 'wild', 'wild2', 'wild3'].every((s) => placeOf(s) === s) && placeOf('town', true) === 'story', '镇上和大路算一个地方，广场、家里、野外、深林、雪山各算各的，开头故事单独算');
ok(partOf(12) === 'day' && partOf(18) === 'dusk' && partOf(23) === 'night' && partOf(2) === 'night' && partOf(6) === 'day', '白天、傍晚、晚上分得对');
const NAMES = new Set(); let empty = 0; for (const place of ['town', 'plaza', 'home', 'wild', 'wild2', 'wild3', 'story']) for (let hour = 0; hour < 24; hour += 0.5) for (const season of ['spring', 'summer', 'autumn', 'winter', undefined]) for (const xmas of [true, false]) { const L = playlist({ place, hour, season, xmas }); if (!L.length || new Set(L).size !== L.length) empty++; L.forEach((n) => NAMES.add(n)); }
ok(!empty && NAMES.size === 14, '每个地方每个钟点都有曲子，没有重复，十四首都放得到：' + NAMES.size);
const files = fs.readdirSync(path.join(GAME, 'assets/music')).filter((f) => f.endsWith('.mp3')).map((f) => f.slice(0, -4));
ok([...NAMES].every((n) => files.includes(n)) && files.length === NAMES.size, '每首都有文件，也没有多余的文件'); ok(files.every((f) => { const s = fs.statSync(path.join(GAME, 'assets/music', f + '.mp3')).size; return s > 5e5 && s < 3e6; }), '每首不到 3 MB');
ok(fs.existsSync(path.join(GAME, 'assets/music/README.md')), '写了乐器录音从哪来');

section('接着放、换着放');
{ const { m, go, loud } = await start(); ok(m.variant === 'town' && loud().join() === 'town', '白天进镇先放主题曲'); await go({}, (LEN - 1) * 1000); ok(!loud().length, '放完一遍就停'); await go({}, 7000); ok(!loud().length, '安静一小会儿'); await go({}, 9000); ok(loud().join() === 'summer', '再放夏天那首：' + loud()); }
section('走来走去');
{ const { m, go, loud } = await start(); const el = m._decks().find((d) => d.name === 'town').el; for (let i = 0; i < 20; i++) await go({ scene: i % 2 ? 'town' : 'plaza' }, 2000); ok(m.variant === 'town' && loud().join() === 'town' && !el.paused, '在广场边上来回走二十趟，音乐一直是镇上那首'); const pos = el.currentTime;
  await go({ scene: 'plaza' }, 5500); let two = 0, max = 0; for (let i = 0; i < 12; i++) { await go({}, 500); max = Math.max(max, loud().length); } ok(m.variant === 'plaza' && loud().join() === 'plaza', '站住几秒才换成广场的'); ok(max <= 2, '换的时候最多两首交接');
  await go({ scene: 'town' }, 12000); const d = m._decks().find((x) => x.name === 'town'); ok(loud().join() === 'town' && d.el === el && el.currentTime > pos && el.currentTime < pos + 25, '走回镇上，接着刚才的地方放'); }
{ const { m, go, loud } = await start({ scene: 'wild' }); await go({ scene: 'wild2' }, 9000); ok(loud().join() === 'deep', '进深林换成深林的'); await go({ scene: 'wild3' }, 9000); ok(loud().join() === 'snow', '上雪山换成雪山的'); await go({ scene: 'town' }, 9000); await go({ scene: 'plaza' }, 9000); ok(loud().length === 1, '连着走好几个地方，始终只有一首在响：' + loud()); ok(all.length === 3, '一共只有三台播放机'); }
{ const { go, loud } = await start(); await go({ scene: 'home' }, 2500); ok(loud().join() === 'home', '进屋马上换，不用等'); await go({ scene: 'town' }, 2500); ok(loud().join() === 'town', '出屋马上换回来'); }
{ const { m, go, loud } = await start(); await go({ hour: 23 }, 5000); ok(loud().join() === 'town', '天黑了也先把这首放完'); await go({ hour: 23 }, 135000); ok(loud().join() === 'night', '下一首才是晚上的：' + loud()); }
{ const { go, loud } = await start({ story: true }); ok(loud().join() === 'night', '看开场故事放安静的那首'); await go({ story: false }, 2500); ok(loud().join() === 'town', '故事看完换成镇上的'); }
section('静音、切走、出错');
{ const { m, sfx, go, loud } = await start(); sfx.muted = true; await go({}, 1500); const d = m._decks().find((x) => x.name === 'town'), pos = d.el.currentTime; ok(d.el.paused, '静音就暂停，不白放'); await go({}, 20000); sfx.muted = false; await go({}, 2000); ok(loud().join() === 'town' && d.el.currentTime < pos + 3, '取消静音从刚才那里接着放'); sfx.vol = 0; await go({}, 1500); ok(d.el.paused, '音乐音量调到 0 也暂停'); sfx.vol = 2; await go({}, 1500); ok(!d.el.paused, '调回来接着放'); }
{ globalThis.document = { hidden: false }; const { m, go, loud } = await start(); document.hidden = true; await go({}, 1500); ok(!loud().length, '切到别的标签页就停'); document.hidden = false; await go({}, 1500); ok(loud().join() === 'town', '切回来接着放'); delete globalThis.document; }
{ broken = true; const { m, go } = await start(); const n0 = seq; await go({}, 60000); let loads = 0; const L = FakeAudio.prototype.load; FakeAudio.prototype.load = function () { loads++; L.call(this); }; await go({}, 120000); FakeAudio.prototype.load = L; ok(loads <= 8, '曲子取不到不会一直猛试：两分钟里试了 ' + loads + ' 次'); broken = false; await go({}, 70000); ok(m.variant, '能取到以后自己恢复：' + m.variant); }
{ const H = {}; globalThis.window = { addEventListener: (k, f) => { H[k] = f; } }; blocked = true; const { m, go, loud } = await start(); ok(!loud().length, '浏览器不让响就先不响'); blocked = false; H.keydown(); await go({}, 1500); ok(loud().join() === 'town', '按一下键就响了'); delete globalThis.window; }
{ const m = createMusic({ audio: () => null, muted: false, volume: () => 4 }, {}); m.update({ scene: 'town', ...DAY }); ok(m.variant === null, '声音没开的时候什么也不做'); }
if (SITE) { section('更新的时候'); const v = JSON.parse(fs.readFileSync(path.join(GAME, 'version.json'), 'utf8')); ok(!JSON.stringify(v).includes('assets/music/'), '游戏更新时不会把十四首一次全取下来'); }
console.log(`\n${pass} 项通过，${fail} 项没过`); process.exit(fail ? 1 : 0);
