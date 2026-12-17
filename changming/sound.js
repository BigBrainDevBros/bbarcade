/* 《长明》的锣鼓点：不带任何音频文件，全部在本机现算。
   做法是照着戏班里的家伙一件一件“造”出来：堂鼓、板鼓、檀板、梆子、大锣、小锣、铙钹、碰铃、月琴，
   每件乐器按它真实的发声方式算（鼓皮和铜面的各个泛音各自衰减，琴弦是一根来回振动的弦），
   再把它们按锣鼓经排成每一种音效。每种音效有几个略有不同的版本，轮着用，所以不会每次一模一样。 */
(function (root) {
  const CM = root.CM || (root.CM = {});
  const TAU = Math.PI * 2;
  const rng = seed => { let a = seed >>> 0; return () => { a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; };
  const buf = (sr, dur) => new Float32Array(Math.ceil(sr * dur));
  const mix = (dst, src, at, sr, gain) => { const o = Math.round(at * sr), g = gain == null ? 1 : gain; for (let i = 0, n = Math.min(src.length, dst.length - o); i < n; i++) dst[o + i] += src[i] * g; return dst; };
  const peak = b => { let m = 0; for (let i = 0; i < b.length; i++) { const v = Math.abs(b[i]); if (v > m) m = v; } return m; };
  /* 收尾：去掉直流、把音量定到目标峰值、最后几毫秒淡出，免得“啪”一声 */
  function finish(b, sr, level) {
    let dc = 0; for (let i = 0; i < b.length; i++) dc += b[i]; dc /= b.length || 1;
    for (let i = 0; i < b.length; i++) b[i] -= dc;
    const p = peak(b) || 1, g = level / p, fo = Math.min(b.length, Math.round(sr * 0.012)), fi = Math.min(b.length, Math.round(sr * 0.0006));
    for (let i = 0; i < b.length; i++) b[i] *= g;
    for (let i = 0; i < fi; i++) b[i] *= i / fi;
    for (let i = 0; i < fo; i++) { const w = i / fo; b[b.length - 1 - i] *= w * w; }
    return b;
  }
  /* 可以边走边变的滤波器。mode: 0 低通 1 带通 2 高通；fc 可以是数，也可以是随时间变的函数 */
  function svf(b, sr, mode, fc, q) {
    let ic1 = 0, ic2 = 0; const k = 1 / (q || 0.707), fn = typeof fc === 'function';
    let g = Math.tan(Math.PI * Math.min(fn ? 1000 : fc, sr * 0.45) / sr), a1 = 1 / (1 + g * (g + k)), a2 = g * a1, a3 = g * a2;
    for (let i = 0; i < b.length; i++) {
      if (fn && (i & 15) === 0) { g = Math.tan(Math.PI * Math.min(fc(i / sr), sr * 0.45) / sr); a1 = 1 / (1 + g * (g + k)); a2 = g * a1; a3 = g * a2; }
      const v3 = b[i] - ic2, v1 = a1 * ic1 + a2 * v3, v2 = ic2 + a2 * ic1 + a3 * v3;
      ic1 = 2 * v1 - ic1; ic2 = 2 * v2 - ic2;
      b[i] = mode === 0 ? v2 : mode === 1 ? v1 : b[i] - k * v1 - v2;
    }
    return b;
  }
  /* 一阵有形状的气声：attack 起、tau 落 */
  function hiss(sr, dur, R, attack, tau) {
    const b = buf(sr, dur);
    for (let i = 0; i < b.length; i++) { const t = i / sr; b[i] = (R() * 2 - 1) * (attack ? Math.min(1, t / attack) : 1) * Math.exp(-t / tau); }
    return b;
  }
  /* 敲出来的东西：一组泛音，各有各的音高、响度、余音长短。
     parts: { f 频率, a 响度, t 余音（秒）, rise 敲下去以后才慢慢亮起来的时间, g 这一路泛音滑多少 }
     glide: { tau } 敲下去以后音高滑动的快慢（大锣往下掉，小锣往上挑） */
  function modal(sr, dur, parts, glide) {
    const b = buf(sr, dur), n = b.length;
    let e = null;
    if (glide) { e = new Float32Array(n); for (let i = 0; i < n; i++) e[i] = Math.exp(-i / sr / glide.tau); }
    for (const p of parts) {
      if (p.f > sr * 0.46) continue;
      const w = TAU * p.f / sr, dk = Math.exp(-1 / (sr * p.t)), stop = Math.min(n, Math.ceil(sr * p.t * 7.5));
      let ph = p.ph || 0, amp = p.a;
      const rk = p.rise ? Math.exp(-1 / (sr * p.rise)) : 0; let rz = p.rise ? 1 : 0;
      for (let i = 0; i < stop; i++) {
        b[i] += Math.sin(ph) * amp * (1 - rz);
        ph += e && p.g ? w * (1 + p.g * e[i]) : w;
        amp *= dk; rz *= rk;
      }
    }
    return b;
  }
  /* 拨弦：一根弦来回振动，每走一圈损耗一点、暗一点。f 音高，o: { t 余音, bright 拨得多亮, soft 弦多闷, pos 拨在弦的哪儿, bend(t) 推拉弦 } */
  function pluck(sr, f, dur, R, o) {
    o = o || {};
    const n = Math.ceil(sr * dur), out = new Float32Array(n), N0 = sr / f, s = o.soft == null ? 0.32 : o.soft;
    const L = Math.ceil(N0 * 2.2) + 8, d = new Float32Array(L), ex = Math.max(8, Math.round(N0));
    const x = new Float32Array(ex); let lp = 0, m = 0; const br = o.bright == null ? 0.55 : o.bright;
    for (let i = 0; i < ex; i++) { lp += br * ((R() * 2 - 1) - lp); x[i] = lp; }
    const pk = Math.max(1, Math.round(ex * (o.pos == null ? 0.18 : o.pos)));
    for (let i = ex - 1; i >= pk; i--) x[i] -= x[i - pk];
    for (let i = 0; i < ex; i++) m += x[i]; m /= ex;
    for (let i = 0; i < ex; i++) x[i] = (x[i] - m) * Math.sin(Math.PI * i / ex) ** 0.35;
    const rho = Math.pow(10, -3 / (f * (o.t || 0.8)));
    let w = 0, prev = 0;
    for (let i = 0; i < n; i++) {
      const N = N0 / (o.bend ? o.bend(i / sr) : 1) - s;
      let rp = w - N; while (rp < 0) rp += L;
      const i0 = Math.floor(rp), fr = rp - i0, rd = d[i0 % L] * (1 - fr) + d[(i0 + 1) % L] * fr;
      const y = (i < ex ? x[i] : 0) + rho * ((1 - s) * rd + s * prev);
      prev = rd; d[w] = y; w = (w + 1) % L; out[i] = y;
    }
    return out;
  }

  /* ================= 戏班里的家伙 ================= */
  const MEMBRANE = [1, 1.59, 2.14, 2.3, 2.65, 2.92, 3.16, 3.5];
  /* 堂鼓：厚实的一声“咚”。v 力度 0..1 */
  function tanggu(sr, R, o) {
    o = o || {};
    const f0 = (o.f || 132) * (1 + (R() - 0.5) * 0.03), v = o.v == null ? 1 : o.v, tau = (o.t || 0.24) * (0.9 + R() * 0.2);
    const parts = MEMBRANE.map((r, k) => ({ f: f0 * r * (1 + (R() - 0.5) * 0.02), a: [1, 0.8, 0.62, 0.5, 0.4, 0.32, 0.25, 0.2][k] * (k ? 0.45 + v * 0.7 : 1), t: tau / Math.pow(r, 1.0), g: 0.16 * v + 0.05, ph: R() * 0.6 }));
    const b = modal(sr, o.dur || 0.9, parts, { tau: 0.028 });
    mix(b, svf(hiss(sr, 0.06, R, 0.0005, 0.009), sr, 1, 1500 + 1500 * v, 0.6), 0, sr, 1.5 * v + 0.3);   // 鼓槌落在皮上的那一下
    mix(b, svf(hiss(sr, 0.12, R, 0.001, 0.028), sr, 1, f0 * 3.4, 0.9), 0, sr, 0.8 * v + 0.2);            // 鼓皮本身的沙声
    for (let i = 0; i < b.length; i++) b[i] = Math.tanh(b[i] * 1.15);
    return b;
  }
  /* 板鼓：又脆又干的“大” */
  function bangu(sr, R, o) {
    o = o || {};
    const f0 = (o.f || 640) * (1 + (R() - 0.5) * 0.04);
    const parts = MEMBRANE.slice(0, 6).map((r, k) => ({ f: f0 * r * (1 + (R() - 0.5) * 0.02), a: [1, 0.7, 0.45, 0.4, 0.25, 0.2][k], t: 0.03 / Math.pow(r, 0.7), g: 0.06, ph: R() }));
    const b = modal(sr, 0.16, parts, { tau: 0.01 });
    mix(b, svf(hiss(sr, 0.03, R, 0.0003, 0.004), sr, 1, 3400, 0.9), 0, sr, 1.1);
    return b;
  }
  /* 木头家伙：檀板“嗒”、梆子“梆”、木鱼“笃” */
  function wood(sr, R, o) {
    const f0 = o.f * (1 + (R() - 0.5) * 0.03), t = o.t;
    const parts = [[1, 1, 1], [2.42, 0.5, 0.6], [3.93, 0.3, 0.42], [5.6, 0.14, 0.3]].map(p => ({ f: f0 * p[0] * (1 + (R() - 0.5) * 0.015), a: p[1], t: t * p[2], ph: R() * 0.5 }));
    const b = modal(sr, Math.max(0.08, t * 8), parts);
    mix(b, svf(hiss(sr, 0.02, R, 0.0002, o.click || 0.0022), sr, 1, f0 * 2.3, 1.1), 0, sr, o.cl == null ? 0.8 : o.cl);
    return b;
  }
  const GONG = [1, 1.52, 2.0, 2.53, 3.01, 3.62, 4.17, 4.9, 5.6, 6.4, 7.3, 8.5, 9.8, 11.3, 13.1];
  /* 锣：o.f 落定以后的音高；o.g 敲下去时偏多少（正数从高往下掉=大锣，负数从低往上挑=小锣）；o.t 余音；o.v 力度 */
  function luo(sr, R, o) {
    const v = o.v == null ? 1 : o.v, parts = [];
    GONG.forEach((r, k) => {
      const f = o.f * r * (k ? 1 + (R() - 0.5) * 0.03 : 1), a = (k ? 0.75 : 1) / Math.pow(r, 0.85) * (k > 3 ? 0.45 + 0.75 * v : 1), t = o.t / Math.pow(r, 0.72) * (0.85 + R() * 0.3);
      const g = o.g / (1 + 0.22 * k), rise = k > 3 ? 0.02 + R() * 0.05 : k > 0 ? 0.004 : 0;
      parts.push({ f, a, t, g, rise, ph: R() * TAU });
      parts.push({ f: f + 0.5 + R() * 1.6, a: a * 0.55, t: t * 0.9, g, rise, ph: R() * TAU });   // 铜面两半不完全一样，余音才会一漾一漾
    });
    const b = modal(sr, o.dur || o.t * 4.2, parts, { tau: o.gt || 0.2 });
    /* 敲下去那一下“仓”的亮色 */
    mix(b, svf(hiss(sr, 0.6, R, 0.004, 0.07 + 0.08 * v), sr, 1, t => o.f * (7 + 5 * Math.exp(-t / 0.08)), 0.7), 0, sr, 0.22 * v * (o.splash == null ? 1 : o.splash));
    mix(b, svf(hiss(sr, 0.03, R, 0.0003, 0.005), sr, 0, 900, 0.7), 0, sr, 0.5);
    return b;
  }
  const daluo = (sr, R, o) => luo(sr, R, Object.assign({ f: 318, g: 0.2, gt: 0.24, t: 0.95 }, o));      // 大锣：音往下掉
  const xiaoluo = (sr, R, o) => luo(sr, R, Object.assign({ f: 742, g: -0.15, gt: 0.085, t: 0.34, splash: 0.6 }, o)); // 小锣：音往上挑
  /* 铙钹：一大片挤在一起的泛音。o.t 余音（很短就是闷住的“扑”） */
  function bo(sr, R, o) {
    o = o || {};
    const t0 = o.t || 0.3, parts = [], lo = o.lo || 420, hi = o.hi || 10500, K = o.n || 42;
    for (let k = 0; k < K; k++) {
      const f = lo * Math.pow(hi / lo, (k + R()) / K);
      parts.push({ f, a: Math.pow(lo / f, 0.28) * (0.5 + R()), t: t0 * Math.pow(900 / f, 0.42) * (0.7 + R() * 0.6), rise: f > 2500 ? 0.003 + R() * 0.012 : 0, ph: R() * TAU });
    }
    const b = modal(sr, o.dur || Math.max(0.12, t0 * 4), parts);
    mix(b, svf(hiss(sr, Math.max(0.1, t0 * 2.2), R, 0.001, t0 * 0.45), sr, 2, 4200, 0.7), 0, sr, 3.2);
    return b;
  }
  /* 碰铃：一对小铜铃，音高差一点点，余音清亮地颤 */
  function ling(sr, R, o) {
    o = o || {};
    const f0 = o.f || 2090, t = o.t || 0.9, parts = [];
    [[1, 1, 1], [2.71, 0.34, 0.5], [5.15, 0.16, 0.28], [8.3, 0.07, 0.16]].forEach(p => {
      parts.push({ f: f0 * p[0], a: p[1], t: t * p[2], ph: R() * TAU });
      parts.push({ f: f0 * p[0] * 1.0042 + R() * 2, a: p[1] * 0.8, t: t * p[2] * 0.92, ph: R() * TAU });
    });
    const b = modal(sr, o.dur || t * 3.6, parts);
    mix(b, svf(hiss(sr, 0.01, R, 0.0002, 0.0015), sr, 2, 5000, 0.7), 0, sr, 0.5);
    return b;
  }
  /* 铜钱：小而薄的铜片，叮的一下就没了 */
  function qian(sr, R, f0) {
    const parts = [[1, 1, 0.055], [1.61, 0.7, 0.045], [2.47, 0.5, 0.034], [3.38, 0.3, 0.026], [4.6, 0.18, 0.02]].map(p => ({ f: f0 * p[0] * (1 + (R() - 0.5) * 0.02), a: p[1] * (0.7 + R() * 0.6), t: p[2] * (0.8 + R() * 0.5), ph: R() * TAU }));
    const b = modal(sr, 0.4, parts);
    mix(b, svf(hiss(sr, 0.008, R, 0.0002, 0.001), sr, 2, 6000, 0.7), 0, sr, 0.4);
    return b;
  }
  /* 月琴：圆木头琴身上的一根丝弦 */
  function yueqin(sr, R, f, dur, o) {
    o = o || {};
    const s = pluck(sr, f, dur, R, { t: o.t || 0.75, bright: o.bright || 0.6, soft: o.soft || 0.3, pos: 0.16 + R() * 0.06, bend: o.bend });
    const body = svf(Float32Array.from(s), sr, 1, 410, 2.2), body2 = svf(Float32Array.from(s), sr, 1, 980, 3);
    for (let i = 0; i < s.length; i++) s[i] = s[i] * 0.7 + body[i] * 0.55 + body2[i] * 0.25;
    mix(s, wood(sr, R, { f: 1500, t: 0.004, cl: 0.5 }), 0, sr, 0.05);   // 拨片碰弦的那一下
    return s;
  }
  /* 五声音阶（宫调，D 宫）：D E F# A B */
  const D = oct => 293.66 * Math.pow(2, oct), NOTE = { d: 1, e: 1.1225, fs: 1.2599, a: 1.4983, b: 1.6818 };
  const hz = (n, oct) => D(oct || 0) * NOTE[n];

  /* ================= 十五种音效 ================= */
  const DEF = {
    /* 点一下：木鱼轻轻“笃” */
    click: { n: 4, vol: 0.3, wet: 0.05, jit: 0.03, make: (sr, R) => finish(wood(sr, R, { f: 700 + R() * 50, t: 0.016, cl: 0.25 }), sr, 0.8) },
    /* 出牌、换牌：纸牌从手里抽出去，带一点落在案上的轻响 */
    card: { n: 5, vol: 0.26, wet: 0.08, jit: 0.05, make: (sr, R) => {
      const b = buf(sr, 0.2), a = 1500 + R() * 500, z = 4200 + R() * 1400, d = 0.055 + R() * 0.02;
      mix(b, svf(hiss(sr, 0.14, R, 0.012, d * 0.55), sr, 1, t => a + (z - a) * Math.min(1, t / d), 1.1), 0, sr, 1);
      mix(b, svf(hiss(sr, 0.03, R, 0.001, 0.006), sr, 0, 420, 0.8), d + 0.012, sr, 0.9);
      mix(b, wood(sr, R, { f: 520, t: 0.007, cl: 0.3 }), d + 0.012, sr, 0.16);
      return finish(b, sr, 0.8);
    } },
    /* 挨打、打中：一记堂鼓，上面压一下檀板 */
    hit: { n: 5, vol: 0.9, wet: 0.16, jit: 0.05, gap: 0.045, make: (sr, R) => {
      const b = buf(sr, 0.55), v = 0.7 + R() * 0.3;
      mix(b, svf(hiss(sr, 0.05, R, 0.016, 0.008), sr, 1, 2600, 0.8), 0, sr, 0.22);             // 兵器带起的一点风
      mix(b, tanggu(sr, R, { f: 118 + R() * 12, t: 0.085, v, dur: 0.5 }), 0.016, sr, 0.8);
      mix(b, tanggu(sr, R, { f: 236 + R() * 30, t: 0.05, v, dur: 0.3 }), 0.016, sr, 0.75);   // 上面叠一面小鼓，小喇叭上也听得见
      mix(b, wood(sr, R, { f: 1180 + R() * 120, t: 0.012 }), 0.016, sr, 0.8 * v);
      return finish(b, sr, 0.9);
    } },
    /* 格挡：梆子一响，带一声闷住的小钹 */
    block: { n: 4, vol: 0.72, wet: 0.14, jit: 0.04, make: (sr, R) => {
      const b = buf(sr, 0.4);
      mix(b, wood(sr, R, { f: 930 + R() * 60, t: 0.024 }), 0, sr, 1);
      mix(b, bo(sr, R, { t: 0.035, lo: 900, hi: 9000, n: 26, dur: 0.3 }), 0.002, sr, 0.05);
      return finish(b, sr, 0.85);
    } },
    /* 灼：灯芯上蹿起的一小股火，带几声噼啪 */
    burn: { n: 4, vol: 0.34, wet: 0.1, jit: 0.06, make: (sr, R) => {
      const dur = 0.46, b = buf(sr, dur), fl = hiss(sr, dur, R, 0.05, 0.13);
      let m = 0; for (let i = 0; i < fl.length; i++) { m += 0.0009 * ((R() * 2 - 1) - m); fl[i] *= 0.55 + Math.min(1, Math.abs(m) * 60); }   // 火苗忽大忽小
      mix(b, svf(svf(fl, sr, 1, t => 340 + 900 * Math.exp(-t / 0.08), 0.8), sr, 0, 2200, 0.7), 0, sr, 1);
      const pops = 4 + Math.floor(R() * 4);
      for (let k = 0; k < pops; k++) mix(b, svf(hiss(sr, 0.006, R, 0.0002, 0.0007 + R() * 0.001), sr, 1, 1800 + R() * 3000, 1.5), 0.02 + R() * 0.3, sr, 0.25 + R() * 0.45);
      return finish(b, sr, 0.8);
    } },
    /* 得了好处（气势、身段、行头）：月琴往上拨两声，碰铃点一下 */
    buff: { n: 3, vol: 0.55, wet: 0.2, jit: 0.012, make: (sr, R, v) => {
      const b = buf(sr, 1.3), seq = [['a', 0, 'd', 1], ['fs', 0, 'a', 0], ['b', 0, 'd', 1]][v % 3], g = 0.075 + R() * 0.02;
      mix(b, yueqin(sr, R, hz(seq[0], seq[1]), 0.8), 0, sr, 0.8);
      mix(b, yueqin(sr, R, hz(seq[2], seq[3]), 1.1, { t: 0.9 }), g, sr, 1);
      mix(b, ling(sr, R, { f: hz(seq[2], seq[3] + 2), t: 0.45, dur: 1.1 }), g + 0.004, sr, 0.1);
      return finish(b, sr, 0.85);
    } },
    /* 吃了亏（破绽、乏力、怯场）：月琴一声，弦往下松 */
    debuff: { n: 3, vol: 0.55, wet: 0.2, jit: 0.012, make: (sr, R, v) => {
      const b = buf(sr, 1.0), n = [['e', -1], ['d', -1], ['fs', -1]][v % 3], drop = 0.1 + R() * 0.03;
      mix(b, yueqin(sr, R, hz(n[0], n[1]), 0.95, { t: 0.6, soft: 0.38, bright: 0.45, bend: t => 1 - drop * (1 - Math.exp(-Math.max(0, t - 0.05) / 0.14)) }), 0, sr, 1);
      mix(b, tanggu(sr, R, { f: 100, t: 0.06, v: 0.25, dur: 0.3 }), 0, sr, 0.12);
      return finish(b, sr, 0.85);
    } },
    /* 回血：碰铃一声清响，月琴由低到高轻轻扫上去 */
    heal: { n: 3, vol: 0.42, wet: 0.26, jit: 0.01, make: (sr, R, v) => {
      const b = buf(sr, 2.0), up = [[['d', 0], ['a', 0], ['d', 1], ['fs', 1]], [['a', -1], ['e', 0], ['a', 0], ['d', 1]], [['d', 0], ['fs', 0], ['a', 0], ['d', 1]]][v % 3];
      let t = 0; up.forEach((n, i) => { mix(b, yueqin(sr, R, hz(n[0], n[1]), 1.2, { t: 1.0, bright: 0.5 }), t, sr, 0.55 + i * 0.12); t += 0.085 + R() * 0.025; });
      mix(b, ling(sr, R, { f: hz(up[3][0], up[3][1] + 2), t: 0.8, dur: 1.7 }), t - 0.06, sr, 0.16);
      return finish(b, sr, 0.85);
    } },
    /* 铜钱：两三枚铜钱落进手里 */
    coin: { n: 4, vol: 0.4, wet: 0.12, jit: 0.03, make: (sr, R) => {
      const b = buf(sr, 0.62), k = 2 + Math.floor(R() * 2); let t = 0;
      for (let i = 0; i < k; i++) { mix(b, qian(sr, R, 2700 + R() * 1500), t, sr, i ? 0.5 + R() * 0.4 : 1); t += 0.05 + R() * 0.05; }
      return finish(b, sr, 0.8);
    } },
    /* 开锣、撞见硬角色、换折：一声大锣，下面垫着堂鼓 */
    gong: { n: 3, vol: 0.86, wet: 0.3, jit: 0.008, make: (sr, R) => {
      const b = buf(sr, 3.4);
      mix(b, tanggu(sr, R, { f: 104, t: 0.3, v: 0.9 }), 0, sr, 0.4);
      mix(b, daluo(sr, R, { v: 1, dur: 3.3 }), 0.004, sr, 1);
      mix(b, bo(sr, R, { t: 0.22, dur: 1.0 }), 0.004, sr, 0.05);
      return finish(b, sr, 0.9);
    } },
    /* 上路：堂鼓“咚”，檀板跟一下“嗒” */
    drum: { n: 4, vol: 0.85, wet: 0.2, jit: 0.02, make: (sr, R) => {
      const b = buf(sr, 1.0);
      mix(b, tanggu(sr, R, { f: 146, v: 0.9 }), 0, sr, 1);
      mix(b, tanggu(sr, R, { f: 292, t: 0.07, v: 0.7, dur: 0.4 }), 0, sr, 0.45);   // 鼓边上那一层，小喇叭也带得出来
      mix(b, wood(sr, R, { f: 1240, t: 0.013 }), 0.13 + R() * 0.02, sr, 0.8);
      return finish(b, sr, 0.9);
    } },
    /* 对手倒下：铙钹“才”一声收住，底下一记闷鼓 */
    die: { n: 3, vol: 0.66, wet: 0.24, jit: 0.02, make: (sr, R) => {
      const b = buf(sr, 1.2);
      mix(b, bo(sr, R, { t: 0.13, dur: 0.9 }), 0, sr, 0.16);
      mix(b, tanggu(sr, R, { f: 104, t: 0.2, v: 0.8 }), 0.002, sr, 0.9);
      mix(b, xiaoluo(sr, R, { v: 0.5, t: 0.2 }), 0.15 + R() * 0.02, sr, 0.3);
      return finish(b, sr, 0.9);
    } },
    /* 轮到你：板鼓“大”，小锣轻轻“台” */
    turn: { n: 4, vol: 0.3, wet: 0.2, jit: 0.012, make: (sr, R) => {
      const b = buf(sr, 1.3);
      mix(b, bangu(sr, R), 0, sr, 0.5);
      mix(b, xiaoluo(sr, R, { v: 0.55, dur: 1.2 }), 0.1 + R() * 0.015, sr, 1);
      return finish(b, sr, 0.85);
    } },
    /* 得胜：板鼓领两下，“仓 才 仓”，最后一锣放开响，碰铃收尾 */
    win: { n: 2, vol: 0.9, wet: 0.3, jit: 0.005, make: (sr, R) => {
      const b = buf(sr, 4.3), h = () => (R() - 0.5) * 0.012;
      mix(b, bangu(sr, R), 0, sr, 0.42); mix(b, bangu(sr, R), 0.105 + h(), sr, 0.5);
      const cang = (t, v, long) => { mix(b, daluo(sr, R, { v, t: long ? 1.05 : 0.5, dur: long ? 3.3 : 1.4 }), t, sr, 0.95 * v); mix(b, bo(sr, R, { t: long ? 0.3 : 0.16, dur: 1 }), t + 0.003, sr, 0.07 * v); mix(b, tanggu(sr, R, { f: 112, t: 0.2, v }), t, sr, 0.35 * v); };
      const t1 = 0.25 + h(), t2 = t1 + 0.3 + h(), t3 = t2 + 0.3 + h();
      cang(t1, 0.8, false);
      mix(b, bo(sr, R, { t: 0.1, dur: 0.6 }), t2, sr, 0.035); mix(b, xiaoluo(sr, R, { v: 0.6, t: 0.22 }), t2, sr, 0.4);
      cang(t3, 1, true);
      mix(b, ling(sr, R, { f: hz('d', 3), t: 1.0, dur: 2.4 }), t3 + 0.22, sr, 0.09);
      mix(b, ling(sr, R, { f: hz('a', 3), t: 0.9, dur: 2.2 }), t3 + 0.4, sr, 0.07);
      return finish(b, sr, 0.92);
    } },
    /* 散戏：两记慢鼓，一声压着打的大锣往下沉，月琴落一个低音 */
    lose: { n: 2, vol: 0.8, wet: 0.34, jit: 0.005, make: (sr, R) => {
      const b = buf(sr, 4.4);
      mix(b, tanggu(sr, R, { f: 96, t: 0.3, v: 0.6 }), 0, sr, 0.7);
      mix(b, tanggu(sr, R, { f: 92, t: 0.32, v: 0.45 }), 0.52 + (R() - 0.5) * 0.02, sr, 0.55);
      mix(b, daluo(sr, R, { f: 236, g: 0.26, gt: 0.5, v: 0.45, t: 1.25, dur: 3.3, splash: 0.4 }), 1.06, sr, 1.5);
      mix(b, yueqin(sr, R, hz('d', -1), 2.2, { t: 1.6, soft: 0.4, bright: 0.4, bend: t => 1 - 0.06 * (1 - Math.exp(-Math.max(0, t - 0.25) / 0.5)) }), 1.08, sr, 0.5);
      return finish(b, sr, 0.9);
    } },
  };

  /* 戏台的回响：一间木头搭的小戏园子，一秒出头就散尽 */
  function room(sr, seed) {
    const R = rng(seed), n = Math.ceil(sr * 1.25), b = new Float32Array(n);
    let lp = 0;
    for (let i = 0; i < n; i++) { const t = i / sr, c = 0.1 + 0.6 * Math.exp(-t / 0.22); lp += c * ((R() * 2 - 1) - lp); b[i] = lp * Math.exp(-t / 0.26) * Math.min(1, t / 0.012); }
    [[0.0113, 0.5], [0.0171, -0.42], [0.0237, 0.36], [0.0312, -0.28], [0.0424, 0.22]].forEach(p => { const k = Math.round((p[0] + R() * 0.003) * sr); if (k < n) b[k] += p[1]; });
    const fo = Math.round(sr * 0.08); for (let i = 0; i < fo; i++) b[n - 1 - i] *= i / fo;
    return b;
  }

  CM.snd = {
    defs: DEF, names: Object.keys(DEF), room,
    /* 算出某个音效的第 v 个版本，返回一段声音数据 */
    render(name, v, sr) { const d = DEF[name]; v = (v || 0) % d.n; return d.make(sr, rng(1013 * (this.names.indexOf(name) + 1) + 7919 * v + 17), v); },
  };
})(typeof window !== 'undefined' ? window : globalThis);
