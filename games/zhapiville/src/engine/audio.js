/* 声音：全部用 WebAudio 现合成的小音效，没有音频文件。
   浏览器要等玩家第一次点击或按键以后才让出声，所以这里第一次输入时才真正启动。
   用法：sfx.play('harvest')；sfx.muted = true/false（会记住）。 */
export function createSfx() {
  let ctx = null, master = null, fxBus = null, musicBus = null, noiseBuf = null;
  // 音乐、音效各 0 到 5 格，4 格是平常的大小；存在 town.vol。以前只有一个静音开关（town.mute），静着的照样静着
  const VOL = { music: 4, fx: 4 };
  try {
    const v = JSON.parse(localStorage.getItem('town.vol') || 'null');
    if (v) for (const k of ['music', 'fx']) if (Number.isInteger(v[k])) VOL[k] = Math.max(0, Math.min(5, v[k]));
    if (localStorage.getItem('town.mute') === '1') VOL.music = VOL.fx = 0;
  } catch (e) { /* 隐私模式 */ }
  const back = { music: VOL.music || 4, fx: VOL.fx || 4 };
  const silent = () => !VOL.music && !VOL.fx;
  function applyVol() {
    if (fxBus) fxBus.gain.value = VOL.fx / 4;
    if (musicBus) musicBus.gain.value = VOL.music / 4;
    try { localStorage.setItem('town.vol', JSON.stringify(VOL)); localStorage.setItem('town.mute', silent() ? '1' : '0'); } catch (e) { /* 忽略 */ }
  }
  function boot() {
    if (ctx) { if (ctx.state === 'suspended') ctx.resume(); return; }
    const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return;
    try {
      ctx = new AC(); master = ctx.createGain(); master.gain.value = 0.5; master.connect(ctx.destination);
      fxBus = ctx.createGain(); fxBus.connect(master); musicBus = ctx.createGain(); musicBus.connect(master); applyVol();
      noiseBuf = ctx.createBuffer(1, ctx.sampleRate * 0.4, ctx.sampleRate);
      const d = noiseBuf.getChannelData(0); let s = 1234567;
      for (let i = 0; i < d.length; i++) { s = (s * 1664525 + 1013904223) >>> 0; d[i] = (s / 2147483648 - 1) * (1 - i / d.length); }
    } catch (e) { ctx = null; }
  }
  window.addEventListener('pointerdown', boot, { passive: true });
  window.addEventListener('keydown', boot);

  /* 一个音：type 波形，f0→f1 频率滑动，dur 秒，vol 音量，delay 延后多久 */
  function tone(type, f0, f1, dur, vol, delay = 0) {
    const t = ctx.currentTime + delay, o = ctx.createOscillator(), g = ctx.createGain();
    o.type = type; o.frequency.setValueAtTime(f0, t); if (f1 !== f0) o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur);
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + 0.008); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g); g.connect(fxBus); o.start(t); o.stop(t + dur + 0.02);
  }
  function noise(freq, q, dur, vol, delay = 0, type = 'bandpass') {
    const t = ctx.currentTime + delay, src = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain();
    src.buffer = noiseBuf; f.type = type; f.frequency.value = freq; f.Q.value = q;
    g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    src.connect(f); f.connect(g); g.connect(fxBus); src.start(t); src.stop(t + dur + 0.02);
  }
  const bank = {
    step() { noise(900 + Math.random() * 300, 1.2, 0.05, 0.05); },
    till() { noise(260, 0.9, 0.12, 0.35, 0, 'lowpass'); tone('triangle', 150, 70, 0.1, 0.25); },
    plant() { tone('sine', 420, 640, 0.07, 0.22); },
    water() { noise(2400, 0.7, 0.22, 0.18); noise(1500, 0.8, 0.18, 0.12, 0.06); },
    harvest() { tone('triangle', 660, 660, 0.07, 0.22); tone('triangle', 990, 990, 0.12, 0.22, 0.07); },
    gather() { noise(700, 1, 0.07, 0.25); tone('triangle', 520, 780, 0.09, 0.18, 0.03); },
    coin() { tone('square', 1320, 1320, 0.05, 0.1); tone('square', 1760, 1760, 0.12, 0.1, 0.05); },
    buy() { tone('square', 880, 880, 0.05, 0.09); tone('square', 660, 660, 0.09, 0.09, 0.05); },
    eat() { noise(1200, 2, 0.05, 0.2); noise(1000, 2, 0.05, 0.2, 0.1); tone('sine', 500, 700, 0.1, 0.12, 0.18); },
    cook() { noise(3800, 0.6, 0.35, 0.1); tone('triangle', 784, 784, 0.08, 0.16, 0.25); tone('triangle', 1047, 1047, 0.14, 0.16, 0.33); },
    cast() { noise(1800, 0.5, 0.16, 0.12); },
    splash() { noise(900, 0.6, 0.25, 0.3, 0, 'lowpass'); noise(2600, 0.9, 0.12, 0.12, 0.03); },
    bite() { tone('square', 1568, 1568, 0.05, 0.14); tone('square', 1568, 1568, 0.05, 0.14, 0.09); },
    catch() { tone('triangle', 523, 523, 0.08, 0.2); tone('triangle', 659, 659, 0.08, 0.2, 0.08); tone('triangle', 784, 784, 0.08, 0.2, 0.16); tone('triangle', 1047, 1047, 0.2, 0.22, 0.24); },
    miss() { tone('triangle', 330, 200, 0.22, 0.2); },
    open() { tone('sine', 520, 780, 0.06, 0.12); },
    close() { tone('sine', 700, 480, 0.06, 0.1); },
    click() { tone('square', 990, 990, 0.025, 0.06); },
    tab() { tone('square', 740, 740, 0.025, 0.06); },
    bad() { tone('square', 196, 150, 0.14, 0.12); },
    levelup() { [523, 659, 784, 1047, 1319].forEach((f, i) => tone('triangle', f, f, 0.14, 0.2, i * 0.07)); },
    door() { tone('triangle', 220, 160, 0.09, 0.2); noise(500, 1, 0.06, 0.15, 0.05); },
    /* 打怪 */
    swing() { noise(1400, 0.8, 0.09, 0.16); noise(2600, 1.1, 0.06, 0.08, 0.02); },
    hit() { noise(420, 1.2, 0.07, 0.4, 0, 'lowpass'); tone('square', 260, 120, 0.07, 0.12); },
    squish() { tone('sine', 300, 140, 0.09, 0.22); noise(800, 2, 0.06, 0.12); },
    pop() { tone('triangle', 520, 1040, 0.08, 0.2); noise(2000, 0.8, 0.12, 0.12, 0.03); tone('triangle', 1320, 1320, 0.08, 0.12, 0.09); },
    hurt() { tone('square', 330, 150, 0.16, 0.14); noise(600, 1, 0.1, 0.18); },
    faint() { [392, 330, 262, 196].forEach((f, i) => tone('triangle', f, f * 0.97, 0.18, 0.18, i * 0.12)); },
    mine() { tone('square', 1180, 900, 0.05, 0.1); noise(3200, 2, 0.05, 0.18); tone('triangle', 240, 160, 0.08, 0.2); },
  };
  return {
    play(name) { if (!ctx || !VOL.fx || ctx.state !== 'running') return; const fn = bank[name]; if (fn) { try { fn(); } catch (e) { /* 声音出错不影响玩 */ } } },
    get muted() { return silent(); },
    set muted(v) { for (const k of ['music', 'fx']) { if (v) { if (VOL[k]) back[k] = VOL[k]; VOL[k] = 0; } else VOL[k] = VOL[k] || back[k]; } applyVol(); },
    /** 音量：volume('music') 读，volume('fx', 3) 改（0 到 5） */
    volume(k, v) { if (v !== undefined) { VOL[k] = Math.max(0, Math.min(5, v | 0)); if (VOL[k]) back[k] = VOL[k]; applyVol(); } return VOL[k]; },
    names: Object.keys(bank),
    /* 给背景音乐用：声音启动以后才有（第一次点击或按键之前是 null）。音乐接在自己那条线上，大小单独调 */
    audio() { return ctx && master ? { ctx, master: musicBus } : null; },
  };
}
