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
    /* 人物升级：低音托底、一串往上跑的音、最后一个和弦带点闪 */
    lvup() {
      [523, 659, 784, 1047].forEach((f, i) => { tone('triangle', f, f, 0.12, 0.22, i * 0.075); tone('square', f * 2, f * 2, 0.05, 0.035, i * 0.075); });
      tone('triangle', 131, 262, 0.3, 0.26); [1047, 1319, 1568].forEach((f) => tone('triangle', f, f, 0.55, 0.13, 0.32));
      [2093, 2637, 3136, 4186].forEach((f, i) => tone('sine', f, f, 0.1, 0.06, 0.4 + i * 0.07)); noise(6200, 1.2, 0.5, 0.05, 0.32);
    },
    levelup() { [523, 659, 784, 1047, 1319].forEach((f, i) => tone('triangle', f, f, 0.14, 0.2, i * 0.07)); },
    door() { tone('triangle', 220, 160, 0.09, 0.2); noise(500, 1, 0.06, 0.15, 0.05); },
    /* 打怪 */
    swing() { noise(1400, 0.8, 0.09, 0.16); noise(2600, 1.1, 0.06, 0.08, 0.02); },
    hit() { noise(420, 1.2, 0.07, 0.4, 0, 'lowpass'); tone('square', 260, 120, 0.07, 0.12); },
    squish() { tone('sine', 300, 140, 0.09, 0.22); noise(800, 2, 0.06, 0.12); },
    pop() { tone('triangle', 520, 1040, 0.08, 0.2); noise(2000, 0.8, 0.12, 0.12, 0.03); tone('triangle', 1320, 1320, 0.08, 0.12, 0.09); },
    hurt() { tone('square', 330, 150, 0.16, 0.14); noise(600, 1, 0.1, 0.18); },
    faint() { [392, 330, 262, 196].forEach((f, i) => tone('triangle', f, f * 0.97, 0.18, 0.18, i * 0.12)); },
    /* 量鱼、拆圣诞礼物 */
    tick() { tone('square', 1240, 1240, 0.018, 0.05); },
    star() { tone('triangle', 1319, 1319, 0.07, 0.2); tone('triangle', 1760, 1760, 0.16, 0.2, 0.06); },
    crown() { [784, 988, 1175, 1568].forEach((f, i) => tone('triangle', f, f, 0.1, 0.22, i * 0.05)); noise(5200, 1.4, 0.3, 0.08, 0.05); },
    giant() { [[523, 0], [523, 0.12], [523, 0.24], [698, 0.36], [659, 0.56], [698, 0.68], [880, 0.8]].forEach(([f, d], i) => { const l = i === 6 ? 0.5 : i === 3 ? 0.18 : 0.1; tone('square', f, f, l, 0.09, d); tone('triangle', f / 2, f / 2, l, 0.2, d); }); [1760, 2093, 2637].forEach((f, i) => tone('sine', f, f, 0.3, 0.07, 0.85 + i * 0.08)); },
    rattle() { for (let i = 0; i < 3; i++) { noise(1500 + i * 200, 1.5, 0.05, 0.22, i * 0.09); tone('triangle', 240 + i * 30, 180, 0.05, 0.12, i * 0.09); } },
    unwrap() { noise(3000, 0.6, 0.22, 0.2); noise(1200, 0.8, 0.12, 0.25, 0.02, 'lowpass'); tone('triangle', 392, 784, 0.16, 0.2, 0.02); },
    bells() { [1319, 1319, 1319, 1319, 1319, 1319, 1319, 1568, 1047, 1175, 1319].forEach((f, i) => { const d = [0, 0.13, 0.26, 0.52, 0.65, 0.78, 1.04, 1.17, 1.3, 1.5, 1.56][i]; tone('sine', f, f, 0.22, 0.14, d); tone('sine', f * 2.01, f * 2.01, 0.12, 0.05, d); }); },
    /* 敲钟玩一局：钟（一声响、一串泛音慢慢散）、倒数的轻钟、开局、捡星星、打大史莱姆、它砸下来、把人弹开、打倒、名次 */
    bell() { for (const d of [0, 0.62]) { [[330, 0.24, 1.9], [660, 0.13, 1.5], [792, 0.1, 1.2], [990, 0.07, 0.9], [1386, 0.05, 0.6], [2110, 0.03, 0.35]].forEach(([f, v, l]) => tone('sine', f, f * 0.998, l, v * (d ? 0.7 : 1), d)); noise(3000, 1.4, 0.05, 0.16, d); } },
    toll() { [[660, 0.15, 0.6], [1320, 0.05, 0.4], [1980, 0.025, 0.25]].forEach(([f, v, l]) => tone('sine', f, f, l, v)); noise(3400, 1.4, 0.03, 0.08); },
    partygo() { [784, 988, 1319].forEach((f, i) => { tone('triangle', f, f, i === 2 ? 0.3 : 0.08, 0.2, i * 0.08); tone('square', f, f, i === 2 ? 0.18 : 0.05, 0.03, i * 0.08); }); },
    starget() { tone('triangle', 1568, 1568, 0.06, 0.18); tone('triangle', 2093, 2093, 0.14, 0.18, 0.05); tone('sine', 4186, 4186, 0.08, 0.04, 0.08); },
    bigstar() { [1047, 1319, 1568, 2093, 2637].forEach((f, i) => tone('triangle', f, f, i === 4 ? 0.3 : 0.07, 0.18, i * 0.05)); noise(6400, 1.2, 0.35, 0.05, 0.18); },
    slimehit() { tone('sine', 230 + Math.random() * 60, 90, 0.12, 0.3); noise(620, 1.8, 0.08, 0.2, 0, 'lowpass'); tone('sine', 420, 700, 0.06, 0.08, 0.05); },
    slam() { tone('sine', 120, 38, 0.3, 0.45); noise(240, 0.8, 0.22, 0.45, 0, 'lowpass'); noise(1400, 0.7, 0.18, 0.08, 0.04); },
    bump() { tone('sine', 260, 620, 0.16, 0.22); tone('triangle', 520, 1100, 0.12, 0.08, 0.04); },
    bossdown() { tone('sine', 180, 520, 0.4, 0.25); [0.42, 0.5, 0.6].forEach((d, i) => { noise(700 - i * 150, 1, 0.16, 0.4, d, 'lowpass'); tone('sine', 420 - i * 80, 120, 0.14, 0.22, d); }); [1319, 1760, 1319, 1760, 2093].forEach((f, i) => tone('square', f, f, 0.06, 0.05, 0.62 + i * 0.07)); },
    partywin() { [[659, 0], [784, 0.1], [1047, 0.2], [784, 0.34], [1047, 0.44], [1319, 0.54]].forEach(([f, d], i) => { const l = i === 5 ? 0.6 : 0.11; tone('triangle', f, f, l, 0.2, d); tone('square', f, f, l * 0.7, 0.035, d); tone('triangle', f / 2, f / 2, l, 0.12, d); }); [2093, 2637, 3136].forEach((f, i) => tone('sine', f, f, 0.2, 0.05, 0.62 + i * 0.07)); },
    partyend() { [[784, 0], [659, 0.12], [784, 0.24], [1047, 0.36]].forEach(([f, d], i) => tone('triangle', f, f, i === 3 ? 0.3 : 0.1, 0.17, d)); },
    /* 开头剧情：风雪、电车哐当哐当、刹车、到站的铃、踩雪、展开信纸、铅笔沙沙、远处一声闷闷的钟、挂木牌、钉钉子、天亮 */
    wind() { for (let i = 0; i < 6; i++) noise(420 + i * 60, 0.7, 0.4, 0.05 - i * 0.004, i * 0.34); },
    tram() { for (const d of [0, 0.11, 0.62, 0.73, 1.24, 1.35]) { tone('triangle', 92, 58, 0.09, 0.2, d); noise(180, 1.1, 0.08, 0.16, d, 'lowpass'); } noise(140, 0.8, 0.4, 0.09, 0, 'lowpass'); noise(150, 0.8, 0.4, 0.08, 0.5, 'lowpass'); noise(140, 0.8, 0.4, 0.07, 1, 'lowpass'); },
    brake() { tone('sine', 1480, 1180, 0.5, 0.025); tone('sine', 1510, 1190, 0.5, 0.02); noise(2600, 1.6, 0.38, 0.06); noise(900, 0.6, 0.3, 0.12, 0.5, 'lowpass'); },
    ding() { for (const d of [0, 0.24]) { tone('sine', 1760, 1756, 0.5, 0.11, d); tone('sine', 3520, 3515, 0.25, 0.03, d); } },
    steps() { for (const d of [0, 0.24]) { noise(1500, 0.7, 0.07, 0.12, d); noise(700, 0.8, 0.09, 0.14, d + 0.03, 'lowpass'); } },
    paper() { noise(3600, 0.7, 0.13, 0.13); noise(2400, 0.8, 0.1, 0.1, 0.1); noise(4200, 0.7, 0.16, 0.08, 0.17); },
    pencil() { noise(4600, 2, 0.05, 0.05); noise(4200, 2, 0.06, 0.04, 0.08); noise(4800, 2, 0.05, 0.04, 0.17); },
    /* 自行车铃：两下叮铃，每下是小锤连敲三次 */
    bikebell() { for (const d of [0, 0.17]) for (const k of [0, 0.032, 0.064]) { tone('sine', 2349, 2345, k > 0.05 ? 0.34 : 0.05, 0.1, d + k); tone('sine', 3520, 3512, k > 0.05 ? 0.2 : 0.04, 0.045, d + k); } },
    farbell() { [[165, 0.17, 2], [330, 0.07, 1.5], [396, 0.045, 1.1]].forEach(([f, v, l]) => tone('sine', f, f * 0.995, l, v)); noise(260, 0.8, 0.12, 0.1, 0, 'lowpass'); },
    plank() { tone('triangle', 190, 120, 0.09, 0.26); noise(420, 1, 0.07, 0.22, 0, 'lowpass'); tone('triangle', 230, 150, 0.06, 0.13, 0.17); tone('triangle', 230, 150, 0.05, 0.07, 0.3); },
    nail() { for (const d of [0, 0.2, 0.4]) { tone('square', 1500, 1100, 0.03, 0.06, d); tone('triangle', 260, 150, 0.07, 0.24, d); noise(2600, 2, 0.03, 0.12, d); } },
    dawn() { [392, 523, 659, 784].forEach((f, i) => tone('triangle', f, f, 0.5, 0.1, i * 0.16)); [2093, 2349, 2093, 2637].forEach((f, i) => tone('sine', f, f * 1.08, 0.07, 0.05, 0.7 + i * 0.13)); },
    /* 砍树：斧头咬进木头的闷响加一点脆；最后一下更沉，跟着树叶哗啦 */
    chop() { tone('triangle', 210 + Math.random() * 30, 95, 0.08, 0.3); noise(520, 1.1, 0.06, 0.38, 0, 'lowpass'); noise(1900 + Math.random() * 400, 1.8, 0.035, 0.16); },
    fell() { tone('triangle', 190, 70, 0.14, 0.34); noise(420, 1, 0.1, 0.45, 0, 'lowpass'); noise(2100, 1.6, 0.04, 0.18); noise(3200, 0.6, 0.26, 0.09, 0.05); noise(300, 0.9, 0.12, 0.3, 0.2, 'lowpass'); },
    mine() { tone('square', 1180, 900, 0.05, 0.1); noise(3200, 2, 0.05, 0.18); tone('triangle', 240, 160, 0.08, 0.2); },
  };
  return {
    play(name) { if (!ctx || !VOL.fx || ctx.state !== 'running') return; const fn = bank[name]; if (fn) { try { fn(); } catch (e) { /* 声音出错不影响玩 */ } } },
    get muted() { return silent(); },
    set muted(v) { for (const k of ['music', 'fx']) { if (v) { if (VOL[k]) back[k] = VOL[k]; VOL[k] = 0; } else VOL[k] = VOL[k] || back[k]; } applyVol(); },
    /** 玩家已经点过、按过了（登录页上点过也算）：现在就能出声。按键被开头剧情拦下来的时候靠它启动 */
    wake() { try { if (ctx || (navigator.userActivation && navigator.userActivation.hasBeenActive)) boot(); } catch (e) { /* 没声音也能玩 */ } },
    /** 音量：volume('music') 读，volume('fx', 3) 改（0 到 5） */
    volume(k, v) { if (v !== undefined) { VOL[k] = Math.max(0, Math.min(5, v | 0)); if (VOL[k]) back[k] = VOL[k]; applyVol(); } return VOL[k]; },
    names: Object.keys(bank),
    /* 给背景音乐用：声音启动以后才有（第一次点击或按键之前是 null）。音乐接在自己那条线上，大小单独调 */
    audio() { return ctx && master ? { ctx, master: musicBus } : null; },
  };
}
