/* 背景音乐：assets/music/ 里的十四首原创曲子（怎么写的、乐器录音从哪来，见 assets/music/README.md）。
   曲子从头到尾放一遍、自己收尾，安静一小会儿，再换这个地方的下一首，所以没有硬接的循环口。
   · 走到别的地方：站稳几秒才换，前一首淡出、下一首再进来；在两边来回走不会来回换，很快走回去的话接着刚才那里放
   · 边下边放：要放哪首才去取哪首，不耽误进游戏；取不到就先安静，过一会儿换一首试
   · 接在“音乐”那一路音量上：静音、音乐调到 0、切到别的标签页都会暂停，回来接着放
   用法：const music = createMusic(sfx, { xmas }); 之后隔一会儿调 music.update({ scene, hour, season, story })。 */

const V = '1'; /* 换了曲子的录音就加一，浏览器才会重新取 */
const BASE = new URL('../../assets/music/', import.meta.url);
const LEVEL = 0.32; /* 整体大小：比老音乐响 4 dB 左右；锄地、收菜、挨打这些音效的响头跟它差不多或更响，听得见。曲子之间的响度已经配平过 */
const HUSH = 'data:audio/wav;base64,UklGRjQAAABXQVZFZm10IBAAAAABAAEAQB8AAIA+AAACABAAZGF0YRAAAAAAAAAAAAAAAAAAAAAAAAAA'; /* 几个空采样，用来“碰一下” */

const SEASON = { spring: 'spring', summer: 'summer', autumn: 'autumn', winter: 'winter' };

/* 现在算在哪儿。镇上和镇外的大路是一个地方 */
export function placeOf(scene, story) {
  if (story) return 'story';
  if (scene === 'plaza' || scene === 'home' || scene === 'wild' || scene === 'wild2' || scene === 'wild3') return scene;
  return 'town';
}
export function partOf(hour) { return hour >= 19.6 || hour < 5.5 ? 'night' : hour >= 17 ? 'dusk' : 'day'; }

/* 这个地方、这个时候轮着放哪几首，排在前面的先放 */
export function playlist({ place, hour, season, xmas }) {
  const part = partOf(hour), s = SEASON[season] || 'spring';
  if (place === 'story') return ['night'];
  if (place === 'home') return part === 'night' ? ['home', 'night2'] : ['home', s];
  if (place === 'wild') return part === 'night' ? ['wild', 'night2'] : ['wild', s];
  if (place === 'wild2') return ['deep', 'night2'];
  if (place === 'wild3') return ['snow', 'winter'];
  if (part === 'night') return ['night', 'night2', 'dusk'];
  if (part === 'dusk') return xmas ? ['dusk', 'xmas', 'town'] : ['dusk', 'town'];
  if (place === 'plaza') return xmas ? ['plaza', 'xmas', s] : ['plaza', s];
  return xmas ? ['town', 'xmas', s] : ['town', s];
}

const HOLD = 4000;        /* 换地方要站稳这么久（毫秒）；进屋出屋、看开场故事不用等 */
const KEEP = 180000;      /* 离开这么久以内走回来，接着刚才那里放 */
const OUT = 2.2, IN = 1.6, WAIT = 1.3; /* 淡出、淡入、中间隔开（秒） */
const cut = (p) => p === 'home' || p === 'story';

export function createMusic(sfx, { xmas = false, makeAudio = null, random = Math.random, clock = () => Date.now() } = {}) {
  const hasDoc = typeof document !== 'undefined';
  const make = makeAudio || (() => new Audio());
  let A = null, decks = null, timer = 0, off = false;
  let sit = null;                 /* 最近一次 update 说的情况 */
  let place = null, cand = null, candAt = 0;
  let cur = null;                 /* 正在放的那台：{ el, gain, name, place, on } */
  let next = null;                /* { name, at }：安静到什么时候、接着放哪首 */
  let quiet = false, fails = 0, played = [];
  const seen = {};                /* 每个地方（白天、傍晚、晚上分开记）放到第几首了 */

  const ramp = (d, to, sec, delay = 0) => {
    const t = A.ctx.currentTime + delay, g = d.gain.gain;
    try { const v = g.value; g.cancelScheduledValues(0); g.setValueAtTime(v, A.ctx.currentTime); g.setValueAtTime(v, t); g.linearRampToValueAtTime(to, t + sec); } catch (e) { g.value = to; }
  };
  const vol = () => LEVEL * (place === 'home' ? 0.75 : 1);

  /* 三台播放机：一台在放，两台留着刚离开的地方或者先把下一首取着。
     浏览器只让“玩家点过”的播放机出声，所以在第一次点击、按键的时候一起造好、各碰一下 */
  function setup() {
    if (decks || off) return !!decks;
    A = sfx.audio && sfx.audio(); if (!A || !A.ctx || !A.ctx.createMediaElementSource) return false;
    try {
      decks = [0, 1, 2].map(() => {
        const el = make(); el.preload = 'auto'; el.loop = false;
        const src = A.ctx.createMediaElementSource(el), gain = A.ctx.createGain(); gain.gain.value = 0; src.connect(gain); gain.connect(A.master);
        const d = { el, gain, name: null, place: null, on: false, left: 0 };
        el.addEventListener('ended', () => { if (cur === d) { d.on = false; d.name = null; fails = 0; rest(6000 + random() * 8000); } });
        el.addEventListener('error', () => { if (d.name) lost(d); });
        el.src = HUSH; const p = el.play(); if (p && p.catch) p.catch(() => {});
        return d;
      });
    } catch (e) { off = true; decks = null; console.warn('[music] 背景音乐没开：' + (e && e.message)); return false; }
    timer = setInterval(tick, 400); return true;
  }
  function lost(d) {              /* 这首取不到 */
    const was = cur === d; d.name = null; d.on = false; d.ready = false;
    if (was || (next && next.deck === d)) { fails++; if (was) cur = null; rest(Math.min(60000, 4000 * 2 ** fails)); }
  }
  function free() {               /* 找一台闲着的；都占着就用离开最久的 */
    const c = decks.filter((d) => d !== cur && !(next && next.deck === d));
    return c.find((d) => !d.name) || c.sort((a, b) => a.left - b.left)[0];
  }
  function load(d, name) {
    d.gain.gain.cancelScheduledValues(0); d.gain.gain.value = 0;
    d.el.pause(); d.name = name; d.on = false; d.el.src = new URL(name + '.mp3?v=' + V, BASE).href; d.el.load();
  }
  function go(d, sec, delay = 0) { /* 出声；浏览器不让（还没点过）就等下一次点击 */
    d.on = true; const p = d.el.play();
    if (p && p.catch) p.catch((e) => { if (e && e.name === 'NotAllowedError') d.on = false; });
    d.gain.gain.cancelScheduledValues(0); d.gain.gain.value = 0; ramp(d, vol(), sec, delay);
  }
  function choose() {             /* 轮着来，刚放过的那首往后排 */
    const L = playlist({ ...sit, place, xmas }), key = place + ':' + L[0], n = seen[key] || 0;
    for (let i = 0; i < L.length; i++) { const k = (n + i) % L.length; if (L.length === 1 || L[k] !== played[0]) { seen[key] = k + 1; return L[k]; } }
    return L[0];
  }
  function rest(ms) { if (cur && !cur.on) cur = null; next = { at: clock() + ms, name: null, deck: null }; }
  function begin(delay = 0) {
    let d = next && next.deck; const L = playlist({ ...sit, place, xmas });
    if (!d || !d.name || !L.includes(d.name)) { if (d) d.name = null; next = null; d = free(); load(d, choose()); }
    next = null; cur = d; d.place = place; played = [d.name, ...played].slice(0, 3); go(d, 0.6, delay);
  }
  function leave(sec) {           /* 现在这首淡出，先留着 */
    const d = cur; cur = null; if (!d) return;
    d.left = clock(); ramp(d, 0, sec); d.on = false;
    setTimeout(() => { if (cur !== d && !d.on) d.el.pause(); }, sec * 1000 + 80);
  }
  function moveTo(p) {
    const fast = cut(p) || cut(place), first = place === null; place = p;
    const L = playlist({ ...sit, place, xmas });
    if (cur && cur.on && L.includes(cur.name)) { cur.place = p; ramp(cur, vol(), 1.5); return; }   /* 这首这边也放，不断 */
    const had = !!cur; leave(fast ? 0.9 : OUT);
    if (next && next.deck) { next.deck.name = null; } next = null;
    const back = decks.find((d) => d.name && d.place === p && !d.on && d.left && clock() - d.left < KEEP && L.includes(d.name) && d.el.currentTime > 0 && !d.el.ended);
    const delay = had ? (fast ? 0.5 : WAIT) : 0;
    if (back) { cur = back; const d = back; d.on = true; setTimeout(() => { if (cur === d && !quiet) go(d, IN); }, delay * 1000); return; }
    if (first) begin(); else if (had) { next = { at: clock() + delay * 1000, name: null, deck: null }; prep(); } else begin();
  }
  function prep() { if (next && !next.deck) { const d = free(); load(d, choose()); d.place = place; next.deck = d; } }  /* 安静的时候把下一首先取着 */
  const hush = () => sfx.muted || (sfx.volume && !sfx.volume('music')) || (hasDoc && document.hidden) || (A.ctx.state && A.ctx.state !== 'running');

  function tick() {
    if (off || !decks || !sit) return;
    try {
      const q = !!hush();
      if (q !== quiet) {
        quiet = q; const d = cur;
        if (d && d.on) { if (q) { ramp(d, 0, 0.25); setTimeout(() => { if (quiet) d.el.pause(); }, 300); } else go(d, 0.8); }
        if (!q && next) next.at = Math.max(next.at, clock() + 300);
      }
      if (q) return;
      if (place === null) { moveTo(placeOf(sit.scene, sit.story)); return; }
      const p = placeOf(sit.scene, sit.story);
      if (p === place) cand = null;
      else if (cand !== p) { cand = p; candAt = clock(); }
      if (cand && (cut(cand) || cut(place) || clock() - candAt >= HOLD)) { cand = null; moveTo(p); return; }
      if (next) { if (clock() >= next.at) begin(); else if (!next.deck && next.at - clock() < 5000) prep(); }
      else if (!cur) rest(0);
    } catch (e) { off = true; clearInterval(timer); console.warn('[music] 背景音乐停了：' + (e && e.message)); try { decks.forEach((d) => d.el.pause()); } catch (e2) { /* 忽略 */ } }
  }
  /* 每次点击、按键：第一次用来造播放机；之前被浏览器拦下的，这时候再放 */
  function gesture() { if (off) return; if (!setup()) return; if (sit) tick(); if (cur && !cur.on && !quiet && cur.name) go(cur, 0.6); }
  if (typeof window !== 'undefined' && window.addEventListener) { window.addEventListener('pointerdown', gesture, { passive: true }); window.addEventListener('keydown', gesture); }

  return {
    /* 场景、钟点、季节变了告诉它一声就行。声音还没启动时什么都不做 */
    update(s) { if (off) return; sit = s; if (setup() && place === null) tick(); },
    get variant() { return cur ? cur.name : null; },
    get place() { return place; },
    _decks: () => decks,
  };
}
