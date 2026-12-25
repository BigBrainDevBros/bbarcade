/* 做完新手教学才分到房子（为什么：rules/deed.js 开头）。这里管新人看得见的：
   - 顶上正中一把小钥匙：开场四步，做完一步就有一段变成金的，一眼看得出还差几步。点它就接着学。
   - 四步都齐了：自动去领门牌（backend.lodge.claim）；连不上就过几秒再试，进度不会丢。
   - 领到了：放一段拿到钥匙（keyscene.js），放完人就站在自己家门口。
   - 还没领到之前，要跟别人打交道的面板先不开，只说一句短话。
   早就有房子的人（老玩家）backend.lodge.view() 一直是 null，这些全都不出现。 */
import { homeKey, plotOf } from '../world/homekey.js';
import { exists } from '../world/atlas.js';
import { h, uiRoot, uiIcon, anyIcon, useCss, toast, sfx, tooltip, currentPanel, setDoorman } from './core.js';
import { sheet2d } from './sheet2d.js';
import { playKeys } from './keyscene.js';
import { CORE } from '../guide/lessons.js';

/* 这几样在库里都要有自己那一行才行（摆摊、交易、捐献、留言、好友、请人、串门） */
const SHUT = new Set(['market', 'stall', 'project', 'notice', 'neighbors', 'friends', 'guestbook', 'invite', 'tram', 'rank']);
const LATER = '先领到房子再来';
const AGAIN_MS = 5000, REST_MS = 900;

export default function register(ui, game) {
  const L = game.backend && game.backend.lodge;
  const view = () => { try { return L ? L.view() : null; } catch (e) { return null; } };
  let show = null, asking = false, failed = 0, nextAt = 0, readyAt = 0, sig = '';

  setDoorman((name) => { if (!SHUT.has(name) || !view()) return false; toast(LATER, 'info'); return true; });

  // ================================================================ 顶上那把钥匙
  useCss('tn-css-keys', new URL('./panels-keys.css', import.meta.url).href);
  const cv = h('canvas', { class: 'tn-k-key', width: 54, height: 22, 'aria-hidden': 'true' }), text = h('b', { class: 'tn-k-text' });
  const pips = h('span', { class: 'tn-k-pips', 'aria-hidden': 'true' }, CORE.map((l) => h('i', { dataset: { id: l.id } }, anyIcon(l.icon), uiIcon('check'))));
  const card = h('button', { type: 'button', class: 'tn-k-card', hidden: true }, cv, h('span', { class: 'tn-k-body' }, text, pips));
  card.addEventListener('click', (e) => { if (e.detail) card.blur(); const v = view(); if (!v || v.ready || !ui.lessons) return; const n = ui.lessons.now(); if (n.on && !n.one) { if (n.fold) ui.lessons.key(); } else ui.lessons.begin(false); });
  tooltip(card, '做完四步，拿到自己家的钥匙');
  uiRoot().appendChild(card);
  /** 钥匙分四段（圆环、杆子、两段齿），做完几步就有几段是金的 */
  function paint(n) {
    sheet2d('keys').then((S) => {
      const on = S.frames.key_on; if (!S.ok || !on) return;
      if (cv.width !== on.w) { cv.width = on.w; cv.height = on.h; }
      const g = cv.getContext('2d'); g.clearRect(0, 0, cv.width, cv.height); S.draw(g, 'key_off', 0, 0);
      const w = on.cut[Math.min(n, 4)]; if (w) { g.clearRect(0, 0, w, on.h); g.drawImage(S.img, on.x, on.y, w, on.h, 0, 0, w, on.h); }
    });
  }
  function draw() {
    const v = view(), k = v ? JSON.stringify([v.steps, failed > 1]) : '';
    if (k === sig) return;
    const was = sig; sig = k; card.hidden = !v;
    uiRoot().classList.toggle('tn-guest', !!v);
    if (!v) return;
    const done = v.steps.length - v.left;
    text.textContent = v.ready ? (failed > 1 ? '网断了，连上就给你钥匙' : '钥匙来了') : '再做 ' + v.left + ' 步，拿到钥匙';
    card.setAttribute('aria-label', text.textContent);
    v.steps.forEach((s) => { const i = pips.querySelector('[data-id="' + s.id + '"]'); if (i) i.classList.toggle('ok', s.ok); });
    card.classList.toggle('ready', v.ready);
    paint(done);
    if (was) { card.classList.remove('pop'); void card.offsetWidth; card.classList.add('pop'); }
  }

  // ================================================================ 四步齐了：去领
  const story = () => !!(ui.story && ui.story.playing());
  function tick() {
    draw();
    const v = view(); if (!v || !v.ready) { readyAt = 0; return; }
    const t = Date.now();
    /* 最后一步的“学会了”先让他看完，手头开着的东西也先别打断 */
    if (story() || currentPanel() || document.querySelector('.tn-b-fishing, .tn-l-paid:not([hidden])')) { readyAt = 0; return; }
    if (!readyAt) readyAt = t;
    if (asking || t < nextAt || t - readyAt < REST_MS) return;
    asking = true;
    L.claim().then((r) => { if (r && r.ok) failed = 0; else { failed++; nextAt = Date.now() + AGAIN_MS; } }, () => { failed++; nextAt = Date.now() + AGAIN_MS; }).then(() => { asking = false; draw(); });
  }
  function got(e) {
    draw(); failed = 0;
    if (show) return;
    if (ui.isOpen()) ui.close();
    try { show = playKeys(game, { town: e.town, slot: e.slot, onEnd: () => { show = null; game.emit('keys_end'); } }); } catch (x) { console.warn('[ui] 拿到钥匙没放成：' + (x && x.message)); show = null; sfx('crown'); toast('拿到钥匙了，这间是你的家！', 'good'); }
    /* 画面盖着的时候把人挪到自己家门口：分到的不一定是借住的那一间（被人先领走了，或者邀请你的人那个镇空出了一户） */
    home(e).catch((x) => console.warn('[ui] ' + (x && x.message)));
  }
  async function home(e) {
    const w = game.world; if (!w) return;
    await w.refreshMembers();
    const key = homeKey(e.town, e.slot), p = exists(key, w.outdoor.count) && plotOf(w.outdoor.mapOf(key), e.slot);     /* 名单先看过一遍，新长出来的街已经修好了 */
    if (p) await w.goto(key, { x: p.gate.x, y: p.gate.y + 12 }, 'up');
    await w.refreshMembers();
  }
  game.on('events', (list) => { const e = (list || []).find((x) => x && x.type === 'deed'); if (e) got(e); });
  game.on('state', draw);
  if (game.backend && game.backend.on) game.backend.on('lodge', (m) => {
    draw(); if (game.world) game.world.refreshMembers();
    if (m && m.moved) toast('这间刚有人住进来，给你换了旁边一间', 'info');
  });

  ui.keys = {
    /** 还没领到房子，步子也没做完 */
    need: () => { const v = view(); return !!v && !v.ready; },
    /** 正在领、正在放：别的面板先等一等（连不上的时候不拦着玩） */
    busy: () => { const v = view(); return !!show || !!v && v.ready && failed < 2; },
    playing: () => !!show,
    /** 再放一遍（测试用） */
    replay: () => got({ town: game.state.town, slot: game.state.slot }),
  };
  draw();
  Promise.resolve(ui.ready).then(() => setInterval(tick, 200));
}
