/* 钓鱼小游戏：ui.fishing(spot) → Promise<void>。画面下方一个小浮层（别挡住画面中间的主角）。
   流程：
   1. fish_start；失败（上一竿还没完等）就结束（game.act 自己会 toast）。
   2. 等咬钩：浮层里的小鱼漂一浮一沉，到 state.fishing.biteAt。这期间收竿 = 太早，照样调 fish_finish，规则判跑了。
   3. 咬钩：鱼漂一沉、大感叹号、bite 音效，出现时机条：游标来回跑，按 E / 空格 / 点一下，离绿区中心越近 quality 越高。
      规则里咬钩后 minGameMs 内交上来的分数会打折，所以按下以后“收线”一小会儿，凑够时间再交。
      一直不按：到规则允许的最后时刻（windowMs）自动交 → 太晚，鱼跑了。
   4. fish_finish，结果只看 act() 的返回值（不看 'events' 流）：钓到了（放到尺子上量长度，见 fishcard.js）/ 跑了。点一下或过一会儿关。
   期间 hold() 挡住世界输入（ui.isOpen() 为真）。 */
import { h, uiRoot, itemIcon, uiIcon, itemName, hold, bindKey, sfx, px } from './core.js';
import { showCatch, loadCatchArt } from './fishcard.js';

function useCss() {
  if (document.getElementById('tn-b-css')) return;
  document.head.appendChild(h('link', { id: 'tn-b-css', rel: 'stylesheet', href: new URL('./panels-b.css?v=bd34a578ca6a', import.meta.url).href }));
}

// fx 图集（鱼漂、水花、感叹号）：运行时读 JSON，读不到就用纯色小方块顶着
const FX = { img: null, frames: null, p: null };
function loadFx() {
  if (FX.p) return FX.p;
  const base = new URL('../../assets/', import.meta.url);
  FX.p = fetch(new URL('fx.json', base)).then((r) => r.json()).then((j) => new Promise((ok) => {
    const img = new Image();
    img.onload = () => { FX.img = img; FX.frames = j.frames || {}; ok(); };
    img.onerror = () => ok();
    img.src = new URL(j.image || 'fx.png', base).href;
  })).catch(() => {});
  return FX.p;
}
/** 把 fx 的一帧画到画布上（整数倍放大）；缺图时画个问号色块 */
function drawFx(g, name, dx, dy, s, flip) {
  const f = FX.frames && FX.frames[name];
  if (!f || !FX.img) { g.fillStyle = '#F1DDB9'; g.fillRect(dx, dy, 8 * s, 8 * s); return; }
  g.save();
  if (flip) { g.translate(dx + f.w * s, dy); g.scale(-1, 1); dx = 0; dy = 0; }
  g.drawImage(FX.img, f.x, f.y, f.w, f.h, dx, dy, f.w * s, f.h * s);
  g.restore();
}

const WHY = {
  early: ['收早了', '鱼还没咬钩呢，下次等鱼漂沉下去再收。'],
  late: ['太慢啦', '鱼把饵吃完就溜了。'],
  lost: ['鱼跑了', '它挣脱了。手再稳一点？'],
};
const JUDGE = [[0.92, '完美！'], [0.7, '漂亮'], [0.4, '还行'], [0, '偏了']];

export default function register(ui, game) {
  useCss();
  loadFx();
  let running = null;
  ui.fishing = (spot) => {
    if (running) return running;
    running = play(spot).finally(() => { running = null; });
    return running;
  };

  async function play(spot) {
    const release = hold();
    const F = game.content.FISHING || { biteMin: 3000, biteMax: 10000, windowMs: 30000, minGameMs: 3000 };
    let layer = null, raf = 0, offKeys = [], finishT = 0, shown = null;
    try {
      const start = await game.act({ type: 'fish_start', spot });
      if (!start || !start.ok) return;
      const f = game.state && game.state.fishing;
      if (!f) return;
      sfx('cast');
      loadCatchArt();
      await loadFx();

      // ---------------- 浮层
      const s = Math.max(2, px()) + 1;   // 水面画大一号，鱼漂看得清
      const WW = 36, WH = 18;
      const cv = h('canvas', { class: 'tn-b-fcv', width: WW * s, height: WH * s, 'aria-hidden': 'true' });
      const g = cv.getContext('2d'); g.imageSmoothingEnabled = false;
      const title = h('b', { class: 'tn-b-ftitle' }, '等鱼咬钩…');
      const sub = h('span', { class: 'tn-muted tn-small tn-b-fsub' }, '别急，等鱼漂沉下去');
      // 没精通钓鱼：说清楚只钓得到常见的鱼；体验日里说今天好鱼也能上钩
      const pro = game.rules.masters(game.state, 'fish', game.now());
      const trial = pro && game.rules.trialOn && game.rules.trialOn(game.state, game.now());
      const lockLine = !pro ? h('span', { class: 'tn-v-locktag tn-b-flock' }, uiIcon('lock'), h('span', null, '没精通钓鱼：只能钓到常见的鱼'))
        : trial ? h('span', { class: 'tn-v-locktag tn-v-trialtag tn-b-flock' }, uiIcon('star'), h('span', null, '体验日：好鱼今天也会上钩')) : null;
      const touch = typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches;
      const keyHint = touch ? h('span', { class: 'tn-b-fkeys tn-small tn-muted' }, uiIcon('hand'), '点一下屏幕收竿')
        : h('span', { class: 'tn-b-fkeys tn-small tn-muted' }, h('span', { class: 'tn-key' }, 'E'), h('span', { class: 'tn-key tn-b-space' }, '空格'), '或点一下 收竿');
      // 时机条：外框用 bar.png，中间绿色一段，游标是一根带箭头的小棍
      const zone = h('i', { class: 'tn-b-zone' });
      const cursor = h('i', { class: 'tn-b-cursor' }, uiIcon('arrow_d'));
      const track = h('div', { class: 'tn-b-track' }, zone, cursor);
      const meter = h('div', { class: 'tn-b-meter' }, track);
      const patience = h('i');
      const pbar = h('div', { class: 'tn-b-patience' }, patience);
      const stage = h('div', { class: 'tn-b-fstage' }, title, sub, lockLine);
      const quitB = h('button', { type: 'button', class: 'tn-btn tn-ibtn tn-b-fquit', 'aria-label': '收线不钓了（Esc）', title: '收线不钓了（Esc）' }, uiIcon('close'));
      const card = h('div', { class: 'tn-card tn-b-fcard', role: 'dialog', 'aria-label': '钓鱼' }, h('div', { class: 'tn-inset tn-b-fwater' }, cv), stage, quitB);
      layer = h('div', { class: 'tn-b-fishing', 'data-phase': 'wait' }, card);
      uiRoot().appendChild(layer);
      uiRoot().classList.add('tn-b-fishing-on');
      card.appendChild(keyHint);

      // 按游戏时钟（服务器时间）等到某一刻：轮询，不怕时钟被校正
      const timers = new Set();
      const until = (t, v) => new Promise((ok) => {
        const tick = () => { const d = t - game.now(); if (d <= 0) ok(v); else { const id = setTimeout(() => { timers.delete(id); tick(); }, Math.min(120, d)); timers.add(id); } };
        tick();
      });
      offKeys.push(() => { for (const id of timers) clearTimeout(id); timers.clear(); });

      // ---------------- 状态机
      let phase = 'wait';       // wait → bite → reel → done
      let pos = 0, dir = 1, hitQ = 0, last = performance.now();
      const SPEED = 1 / 0.95;   // 每秒走过整条的几分之一（来回一趟约 1.9 秒）
      const ZONE = 0.16;        // 绿区宽度（占整条）
      let resolveTap;
      const tapped = new Promise((ok) => { resolveTap = ok; });
      const tap = (why) => { if (phase === 'wait' || phase === 'bite') resolveTap(why || 'tap'); };
      const quit = () => resolveTap('quit');

      // 键盘：E / 空格 / 回车 收竿；Esc 收线不钓
      for (const code of ['KeyE', 'Space', 'Enter']) offKeys.push(bindKey(code, (e) => { if (e.repeat) return true; tap('key'); return true; }));
      const onEsc = (e) => { if (e.code === 'Escape') { e.preventDefault(); e.stopPropagation(); quit(); } };
      window.addEventListener('keydown', onEsc, true);
      offKeys.push(() => window.removeEventListener('keydown', onEsc, true));
      layer.addEventListener('pointerdown', (e) => { if (e.target.closest('.tn-b-fquit')) return; e.preventDefault(); tap('tap'); });
      quitB.addEventListener('click', (e) => { e.stopPropagation(); sfx('close'); quit(); });

      // 画水面和鱼漂
      const t0 = performance.now();
      function paint(now) {
        const t = (now - t0) / 1000;
        g.clearRect(0, 0, cv.width, cv.height);
        // 水波：三条一像素的浅色横线，左右慢慢挪
        g.fillStyle = '#8CCBEE';
        for (let i = 0; i < 3; i++) {
          const y = (4 + i * 5) * s, off = Math.round(((t * (i % 2 ? 3 : -2)) % 12 + 12) % 12);
          for (let x = -12 + off; x < WW; x += 12) g.fillRect((x + i * 4) * s, y, 5 * s, s);
        }
        const cx = 14, bit = phase !== 'wait';
        const bob = bit ? (Math.floor(t * 12) % 2) : (Math.floor(t * 2) % 2);
        if (bit && phase !== 'done') drawFx(g, 'splash_' + (Math.floor(t * 8) % 4), (cx - 4) * s, 1 * s, s);
        drawFx(g, bit ? 'bobber_bite' : 'bobber_' + bob, cx * s, (bit ? 7 + bob : 6 + bob) * s, s);
        if (bit && phase === 'bite') drawFx(g, 'emote_exclaim', (cx + 8) * s, 0, s);
      }
      function frame(now) {
        const dt = Math.min(0.05, (now - last) / 1000); last = now;
        if (phase === 'bite') {
          pos += dir * SPEED * dt;
          if (pos >= 1) { pos = 2 - pos; dir = -1; }
          if (pos <= 0) { pos = -pos; dir = 1; }
          // 游标按 --u 整格跳，像素味
          const u = px(), W = track.clientWidth - cursor.offsetWidth;
          cursor.style.transform = 'translateX(' + Math.round(pos * W / u) * u + 'px)';
          const left = Math.max(0, f.biteAt + F.windowMs - game.now());
          patience.style.width = Math.max(0, Math.min(100, left / F.windowMs * 100)).toFixed(1) + '%';
        }
        paint(now);
        raf = requestAnimationFrame(frame);
      }
      raf = requestAnimationFrame(frame);

      // 1) 等咬钩（或者玩家先按了 = 太早）
      const first = await Promise.race([tapped, until(f.biteAt + 60, 'bite')]);
      let quality = 0, outcome = null;
      if (first === 'quit') {
        await game.act({ type: 'fish_cancel', quiet: true });
        outcome = { quit: true };
      } else if (first !== 'bite') {
        phase = 'reel';
        // 太早：照样交给规则，规则会判“跑了”
      } else {
        // 2) 咬钩了：时机条
        phase = 'bite';
        layer.dataset.phase = 'bite';
        sfx('bite');
        title.textContent = '咬钩了！';
        sub.textContent = '';
        stage.appendChild(meter);
        stage.appendChild(pbar);
        zone.style.setProperty('--z', ZONE);
        pos = Math.random() < 0.5 ? 0.02 : 0.98; dir = pos < 0.5 ? 1 : -1;
        // 一直不按：等过了规则的收竿窗口再交，规则会判“太晚”
        const second = await Promise.race([tapped, until(f.biteAt + F.windowMs + 300, 'late')]);
        if (second === 'quit') {
          await game.act({ type: 'fish_cancel', quiet: true });
          outcome = { quit: true };
        } else if (second !== 'late') {
          const d = Math.abs(pos - 0.5);
          quality = d <= ZONE / 2 ? 1 : Math.max(0, 1 - (d - ZONE / 2) / (0.5 - ZONE / 2));
          quality = Math.round(quality * 100) / 100;
          hitQ = quality;
          phase = 'reel';
          layer.dataset.phase = 'reel';
          const judge = JUDGE.find(([q]) => quality >= q)[1];
          title.textContent = judge;
          title.classList.toggle('tn-good', quality >= 0.7);
          sub.textContent = '收线中…';
          meter.classList.add('hit', quality >= 0.7 ? 'good' : 'meh');
          pbar.remove();
          sfx(quality >= 0.7 ? 'catch' : 'click');
          // 规则：咬钩后 minGameMs 内交的分数会打折。凑够时间再交（多留一点余量给时钟误差）
          await Promise.race([until(f.biteAt + F.minGameMs + 250), new Promise((ok) => setTimeout(ok, F.minGameMs + 500))]);
        } else {
          phase = 'reel';
        }
      }

      // 3) 交给规则，按返回值说结果
      let res = null;
      const bestBefore = (game.state.best || {});
      const oldBest = { ...bestBefore };
      if (!outcome) {
        res = await game.act({ type: 'fish_finish', token: f.token, quality });
        if (!res || !res.ok) outcome = { error: true };
      }
      phase = 'done';
      layer.dataset.phase = 'done';
      cancelAnimationFrame(raf); raf = 0;
      if (outcome && outcome.quit) return;
      if (outcome && outcome.error) return;
      const evs = res.events || [];
      const got = evs.find((e) => e.type === 'fish');
      const esc = evs.find((e) => e.type === 'fish_escaped');
      card.textContent = '';
      card.classList.add('tn-b-fresult');
      const base = got && (got.base || got.id);
      if (got && base !== 'boot' && (game.content.FISH || {})[base]) {
        shown = showCatch(card, game, got, oldBest[base]);
        if (hitQ >= 0.92) card.appendChild(h('span', { class: 'tn-b-fstar', 'aria-hidden': 'true' }, uiIcon('check')));
      } else if (got) {
        sfx('catch');
        card.append(
          h('div', { class: 'tn-inset tn-b-fbig' }, itemIcon(got.id)),
          h('div', { class: 'tn-b-fstage' }, h('b', { class: 'tn-b-ftitle' }, '钓到一只' + itemName(got.id) + '…'), h('span', { class: 'tn-muted tn-b-fsub' }, '谁扔河里的？')),
        );
      } else {
        sfx('miss');
        const [t, d] = WHY[(esc && esc.why) || 'lost'] || WHY.lost;
        card.append(
          h('div', { class: 'tn-inset tn-b-fbig tn-b-fmiss' }, uiIcon('fish')),
          h('div', { class: 'tn-b-fstage' }, h('b', { class: 'tn-b-ftitle' }, t), h('span', { class: 'tn-muted tn-b-fsub' }, d)),
        );
      }
      // 4) 点一下或过一会儿关（量大鱼的时候：先点一下是跳到量完）
      await new Promise((ok) => {
        const next = () => { if (shown) shown.skip(); else ok(); };
        if (shown) shown.done.then(ok); else finishT = setTimeout(ok, 1500);
        for (const code of ['KeyE', 'Space', 'Enter']) offKeys.push(bindKey(code, (e) => { if (!e.repeat) next(); return true; }));
        const esc = (e) => { if (e.code === 'Escape') { e.preventDefault(); e.stopPropagation(); ok(); } };
        window.addEventListener('keydown', esc, true); offKeys.push(() => window.removeEventListener('keydown', esc, true));
        layer.addEventListener('pointerdown', next);
      });
    } finally {
      if (raf) cancelAnimationFrame(raf);
      clearTimeout(finishT);
      if (shown) shown.stop();
      for (const off of offKeys) { try { off(); } catch (e) { /* 不管 */ } }
      if (layer) { layer.classList.add('out'); const l = layer; setTimeout(() => { l.remove(); if (!document.querySelector('.tn-b-fishing:not(.out)')) uiRoot().classList.remove('tn-b-fishing-on'); }, 120); }
      release();
    }
  }
}
