/* 背景音乐：全部用 WebAudio 现场合成，没有音频文件，也没有借用任何现成的曲子。
   三套曲子：白天（八音盒旋律 + 软钢琴分解和弦）、夜里（八音盒圆舞曲 + 雪橇铃）、野外（软钢琴，小调，更稀）。
   旋律是按和弦进行“写”出来的：每套曲子有固定的种子，所以每次进游戏听到的是同一首，
   循环时第二、三遍会换几个音，不会听腻。
   音乐接在音效的总音量上：点了静音，音乐一起静；音量比音效低，不抢音效。
   用法：const music = createMusic(sfx, { xmas }); 之后隔一会儿调 music.update({ scene, hour })。 */

const MAJOR = [0, 2, 4, 5, 7, 9, 11];
const MINOR = [0, 2, 3, 5, 7, 8, 10];

/* 三首曲子的“谱面设定”。prog 是 16 小节的和弦（用音阶级数，0 = 主和弦）；
   mel 是旋律音域（相对主音的音阶级数），A 段第二遍沿用前三小节。 */
const TUNES = {
  day: {
    root: 65, scale: MAJOR, bpm: 74, beats: 4, seed: 7121,
    prog: [0, 5, 3, 4, 0, 5, 3, 0, 3, 4, 2, 5, 1, 4, 0, 0],
    mel: [7, 14], lead: 'box', comp: 'arp', bells: 0.25,
  },
  night: {
    root: 62, scale: MAJOR, bpm: 78, beats: 3, seed: 2512,
    prog: [0, 3, 0, 4, 0, 3, 4, 0, 5, 3, 0, 4, 3, 4, 0, 0],
    mel: [7, 14], lead: 'box', comp: 'waltz', bells: 1,
  },
  wild: {
    root: 57, scale: MINOR, bpm: 64, beats: 4, seed: 9043,
    prog: [0, 5, 2, 6, 0, 5, 2, 0, 3, 0, 5, 6, 5, 6, 0, 0],
    mel: [7, 13], lead: 'piano', comp: 'open', bells: 0.12,
  },
};

const RHYTHM = {
  4: [[[0, 1.5], [1.5, 0.5], [2, 2]], [[0, 1], [1, 1], [2, 1], [3, 1]], [[0, 2], [2, 1], [3, 1]],
      [[0, 1], [1, 0.5], [1.5, 0.5], [2, 2]], [[0, 3], [3, 1]], [[0, 1], [1, 1], [2, 2]]],
  3: [[[0, 2], [2, 1]], [[0, 1], [1, 1], [2, 1]], [[0, 1.5], [1.5, 0.5], [2, 1]], [[0, 1], [1, 2]]],
};
/* 野外的旋律更疏，长音多 */
const SPARSE = [[[0, 2], [2, 2]], [[0, 3], [3, 1]], [[0, 1.5], [1.5, 0.5], [2, 2]], [[0, 4]]];

function rng(seed) {
  let a = seed >>> 0;
  return () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
const pick = (r, arr) => arr[Math.floor(r() * arr.length)];
const mtof = (m) => 440 * Math.pow(2, (m - 69) / 12);
function degMidi(tune, d) { const o = Math.floor(d / 7), i = ((d % 7) + 7) % 7; return tune.root + 12 * o + tune.scale[i]; }

/* 一小节旋律：强拍落在和弦音上，弱拍按级进走；lastBar 时停在和弦根音上拉长 */
function melodyBar(tune, r, chord, prev, lastBar, sparse) {
  const [lo, hi] = tune.mel, out = [];
  const tones = [];
  for (let d = lo - 2; d <= hi + 2; d++) { const k = ((d - chord) % 7 + 7) % 7; if ((k === 0 || k === 2 || k === 4) && d >= lo && d <= hi) tones.push(d); }
  if (lastBar) {
    const roots = tones.filter((t) => ((t - chord) % 7 + 7) % 7 === 0);
    const best = (roots.length ? roots : tones).slice().sort((x, y) => Math.abs(x - prev) - Math.abs(y - prev))[0];
    out.push([0, tune.beats, best]); return { notes: out, last: best };
  }
  const pattern = sparse ? pick(r, SPARSE) : pick(r, RHYTHM[tune.beats]);
  let p = prev;
  for (const [b, len] of pattern) {
    const strong = b === 0 || (tune.beats === 4 && b === 2);
    let n;
    if (strong) {
      const near = tones.filter((t) => Math.abs(t - p) <= 4); const pool = near.length ? near : tones;
      n = pool.slice().sort((x, y) => Math.abs(x - p) - Math.abs(y - p))[Math.min(pool.length - 1, Math.floor(r() * r() * pool.length))];
    } else {
      const step = r() < 0.7 ? 1 : 2; n = p + (r() < 0.5 ? -step : step);
      if (n < lo) n = p + step; if (n > hi) n = p - step;
    }
    out.push([b, len, n]); p = n;
  }
  return { notes: out, last: p };
}

/* 把一首曲子“写”成一串事件：[拍, 乐器, midi, 力度, 拍长]。variation 换种子，让后面几遍有点不同 */
export function compose(name, variation = 0) {
  const tune = TUNES[name]; const B = tune.beats, ev = [];
  const r = rng(tune.seed), r2 = rng(tune.seed + 1 + variation * 977); /* 第二、三遍只换 B 段（第 9 到 12 小节） */
  const sparse = name === 'wild';
  const bars = [];
  let prev = Math.round((tune.mel[0] + tune.mel[1]) / 2);
  for (let i = 0; i < 16; i++) {
    const phraseEnd = i % 4 === 3 && (i === 7 || i === 15);
    if (i >= 4 && i <= 6) { bars.push(bars[i - 4]); prev = bars[i - 4].last; continue; } /* A 段第二遍：前三小节一样 */
    let m = melodyBar(tune, r, tune.prog[i], prev, phraseEnd, sparse);
    if (variation && i >= 8 && i < 12) m = melodyBar(tune, r2, tune.prog[i], prev, phraseEnd, sparse);
    bars.push(m); prev = m.last;
  }
  bars.forEach((m, i) => {
    const t0 = i * B, chord = tune.prog[i];
    for (const [b, len, d] of m.notes) ev.push([t0 + b, tune.lead, degMidi(tune, d), b === 0 ? 1 : 0.8, len]);
    const tri = [chord, chord + 2, chord + 4].map((d) => degMidi(tune, d) - 12);
    const bass = degMidi(tune, chord) - 24;
    if (tune.comp === 'arp') {
      ev.push([t0, 'bass', bass, 1, B]);
      const order = [0, 1, 2, 1]; /* 一拍一个音的慢分解和弦 */
      for (let k = 0; k < 4; k++) ev.push([t0 + k, 'piano', tri[order[k]] + (order[k] === 0 && k ? 12 : 0), k ? 0.5 : 0.65, 1.2]);
    } else if (tune.comp === 'waltz') {
      ev.push([t0, 'bass', bass, 1, 3]);
      ev.push([t0 + 1, 'piano', tri[1], 0.5, 1]); ev.push([t0 + 1, 'piano', tri[2], 0.45, 1]);
      ev.push([t0 + 2, 'piano', tri[1], 0.4, 1]); ev.push([t0 + 2, 'piano', tri[2], 0.35, 1]);
    } else {
      ev.push([t0, 'bass', bass, 1, B]); ev.push([t0, 'piano', bass + 19, 0.5, 2]);
      ev.push([t0 + 2, 'piano', tri[0], 0.45, 2]);
      if (i % 2 === 1) ev.push([t0 + 3, 'box', degMidi(tune, chord + 11), 0.4, 1]); /* 远处一点亮晶晶的高音 */
    }
    /* 雪橇铃：夜里每两小节摇一下，白天、野外只在 B 段偶尔摇 */
    const shake = tune.bells >= 1 ? i % 2 === 1 : (i >= 8 && i < 12 && i % 2 === 1 && r() < tune.bells * 3);
    if (shake) { ev.push([t0, 'bells', 0, 1, 1]); if (tune.bells >= 1 && i % 4 === 3) ev.push([t0 + B - 1, 'bells', 0, 0.6, 1]); }
  });
  ev.sort((a, b) => a[0] - b[0]);
  return { events: ev, beats: 16 * B + B * 2 /* 每遍之后空两小节，喘口气 */, spb: 60 / tune.bpm };
}

export function createMusic(sfx, opts = {}) {
  const NOOP = { update() {}, get variant() { return null; } };
  try { return make(sfx, opts); } catch (e) { console.warn('[music] 背景音乐没开：' + (e && e.message)); return NOOP; }
}

function make(sfx, opts) {
  const xmas = !!opts.xmas;
  let A = null, bus = null, noise = null, broken = false;
  let cur = null;          /* { name, gain, song, i, t0, loop } */
  let want = null, volK = 1, timer = 0;

  function setup() {
    const a = sfx.audio && sfx.audio(); if (!a) return false;
    if (A) return true;
    A = a; const ctx = A.ctx;
    bus = ctx.createGain(); bus.gain.value = 0.4; /* 比音效低一截 */
    const soft = ctx.createBiquadFilter(); soft.type = 'lowpass'; soft.frequency.value = 5200; soft.Q.value = 0.3;
    /* 小房间混响：自己生成一段衰减的噪声当冲激响应 */
    const verb = ctx.createConvolver(), wet = ctx.createGain(); wet.gain.value = 0.28;
    const len = Math.floor(ctx.sampleRate * 2.2), ir = ctx.createBuffer(2, len, ctx.sampleRate);
    for (let c = 0; c < 2; c++) { const d = ir.getChannelData(c); let s = 99 + c * 7; for (let i = 0; i < len; i++) { s = (s * 1664525 + 1013904223) >>> 0; d[i] = (s / 2147483648 - 1) * Math.pow(1 - i / len, 3); } }
    verb.buffer = ir;
    bus.connect(soft); soft.connect(A.master); soft.connect(verb); verb.connect(wet); wet.connect(A.master);
    noise = ctx.createBuffer(1, Math.floor(ctx.sampleRate * 0.3), ctx.sampleRate);
    const nd = noise.getChannelData(0); let s = 4242; for (let i = 0; i < nd.length; i++) { s = (s * 1664525 + 1013904223) >>> 0; nd[i] = s / 2147483648 - 1; }
    return true;
  }

  /* ---- 乐器 ---- */
  function env(g, t, peak, dec, att = 0.006) { g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(peak, t + att); g.gain.exponentialRampToValueAtTime(0.0001, t + dec); }
  function osc(type, f, t, end, dest, peak, dec, att, detune = 0) {
    const ctx = A.ctx, o = ctx.createOscillator(), g = ctx.createGain();
    o.type = type; o.frequency.value = f; o.detune.value = detune; env(g, t, peak, dec, att);
    o.connect(g); g.connect(dest); o.start(t); o.stop(end);
  }
  const INST = {
    /* 八音盒：干净的基音 + 很快消失的高泛音，像金属簧片 */
    box(out, t, m, v) {
      const f = mtof(m), pk = 0.14 * v;
      osc('sine', f, t, t + 2.0, out, pk, 1.9, 0.003);
      osc('sine', f * 2, t, t + 0.7, out, pk * 0.28, 0.6, 0.002);
      osc('sine', f * 3.01, t, t + 0.3, out, pk * 0.12, 0.25, 0.002);
      osc('triangle', f * 4.2, t, t + 0.08, out, pk * 0.05, 0.06, 0.001);
    },
    /* 软钢琴：两个略微走音的三角波过低通，按下去先亮一点再变暗 */
    piano(out, t, m, v, dur) {
      const ctx = A.ctx, f = mtof(m), lp = ctx.createBiquadFilter(), pk = 0.075 * v;
      const dec = Math.min(3, dur + 0.9);
      lp.type = 'lowpass'; lp.Q.value = 0.5;
      lp.frequency.setValueAtTime(Math.min(5000, 900 + f * 2.2), t); lp.frequency.exponentialRampToValueAtTime(Math.max(300, f * 1.2), t + dec);
      lp.connect(out);
      osc('triangle', f, t, t + dec + 0.05, lp, pk, dec, 0.012, -4);
      osc('triangle', f, t, t + dec + 0.05, lp, pk * 0.8, dec, 0.012, 5);
      osc('sine', f * 2, t, t + 0.5, lp, pk * 0.25, 0.45, 0.008);
    },
    bass(out, t, m, v, dur) {
      const f = mtof(m), dec = Math.min(3.2, dur + 0.4);
      osc('sine', f, t, t + dec + 0.05, out, 0.11 * v, dec, 0.03);
      osc('triangle', f * 2, t, t + 0.6, out, 0.02 * v, 0.55, 0.02);
    },
    /* 雪橇铃：一串很短的高频噪声，叮铃铃 */
    bells(out, t, m, v) {
      const ctx = A.ctx, n = 5;
      for (let k = 0; k < n; k++) {
        const tk = t + k * 0.045 + (k % 2) * 0.012, src = ctx.createBufferSource(), bp = ctx.createBiquadFilter(), g = ctx.createGain();
        src.buffer = noise; bp.type = 'bandpass'; bp.frequency.value = 6800 + (k % 3) * 900; bp.Q.value = 3.5;
        const pk = 0.07 * v * (1 - k * 0.13);
        env(g, tk, pk, 0.11, 0.002);
        src.connect(bp); bp.connect(g); g.connect(out); src.start(tk, (k * 0.05) % 0.2); src.stop(tk + 0.13);
      }
      osc('sine', 2794, t + 0.01, t + 0.35, out, 0.012 * v, 0.3, 0.002);
      osc('sine', 3729, t + 0.06, t + 0.3, out, 0.008 * v, 0.25, 0.002);
    },
  };

  /* ---- 调度：每 0.12 秒往后排 0.6 秒内要响的音 ---- */
  function start(name) {
    const ctx = A.ctx, g = ctx.createGain(), now = ctx.currentTime;
    g.gain.setValueAtTime(0.0001, now); g.gain.exponentialRampToValueAtTime(volK, now + 3);
    g.connect(bus);
    if (cur) stop(cur, 2.5);
    cur = { name, gain: g, loop: 0, song: compose(name, 0), i: 0, t0: now + 0.4 };
  }
  function stop(c, fade) {
    const now = A.ctx.currentTime;
    try { c.gain.gain.cancelScheduledValues(now); c.gain.gain.setValueAtTime(Math.max(0.0001, c.gain.gain.value), now); c.gain.gain.exponentialRampToValueAtTime(0.0001, now + fade); } catch (e) { /* 已经停了 */ }
    const g = c.gain; setTimeout(() => { try { g.disconnect(); } catch (e) { /* 忽略 */ } }, (fade + 4) * 1000);
  }
  function pump() {
    if (broken || !cur) return;
    const ctx = A.ctx, now = ctx.currentTime, ahead = now + 0.6;
    if (sfx.muted || (sfx.volume && !sfx.volume('music')) || (typeof document !== 'undefined' && document.hidden) || ctx.state !== 'running') { cur.t0 = now + 0.5; cur.i = 0; return; } /* 静音、切走时不排音；回来从头开始 */
    const { song } = cur;
    for (let guard = 0; guard < 200; guard++) {
      if (cur.i >= song.events.length) {
        cur.t0 += song.beats * song.spb; cur.i = 0; cur.loop++;
        cur.song = compose(cur.name, cur.loop % 3); continue;
      }
      const e = cur.song.events[cur.i], t = cur.t0 + e[0] * cur.song.spb;
      if (t > ahead) break;
      cur.i++;
      if (t < now - 0.05) continue;
      if (e[1] === 'bells' && !xmas) continue;
      INST[e[1]](cur.gain, t, e[2], e[3], e[4] * cur.song.spb);
    }
  }
  const safePump = () => { try { pump(); } catch (e) { broken = true; console.warn('[music] 背景音乐停了：' + (e && e.message)); try { if (cur) stop(cur, 0.5); } catch (e2) { /* 忽略 */ } } };

  function pickVariant(scene, hour) {
    const night = hour >= 19.6 || hour < 5.5;
    /* 广场和镇外的大路（road）跟镇上一个调子，走过去不断；进了野外才换 */
    if (scene && /^wild/.test(scene)) return { name: 'wild', vol: night ? 0.8 : 1 };
    return { name: night ? 'night' : 'day', vol: scene === 'home' ? 0.7 : 1 };
  }

  return {
    /* 场景或时间变了就换曲子（淡出旧的、淡入新的）。声音还没启动时什么都不做 */
    update({ scene, hour }) {
      if (broken) return;
      try {
        if (!setup()) return;
        const v = pickVariant(scene, hour); want = v.name;
        if (!timer) timer = setInterval(safePump, 120);
        if (!cur || cur.name !== want) { volK = v.vol; start(want); }
        else if (Math.abs(volK - v.vol) > 0.01) { volK = v.vol; const now = A.ctx.currentTime; cur.gain.gain.cancelScheduledValues(now); cur.gain.gain.setValueAtTime(Math.max(0.0001, cur.gain.gain.value), now); cur.gain.gain.linearRampToValueAtTime(volK, now + 2); }
      } catch (e) { broken = true; console.warn('[music] 背景音乐没开：' + (e && e.message)); }
    },
    get variant() { return cur ? cur.name : null; },
  };
}
