/* 敲钟玩一局（界面这一半）。玩法、画钟、画星星在 world/party.js；谁拿了几颗在 net/fun.js。这里只管屏幕上的四样东西：
   - 挑一个：在钟旁边按 E，两张大图点一张就敲（面板 party）
   - 有人敲钟：顶上正中一张小卡，图 + 是谁 + 倒数圈 + 「去」。人已经在广场上、或者点过「去」，就收成一小条
   - 正在玩：顶上正中一条，时间一点点变短，前三名的头像和星星；大史莱姆那一局上面一条是它的血
   - 结束：领奖台。自己会走，点一下就关，从来不挡着走路
   都不是面板（除了挑一个），不占键盘。 */
import { h, uiRoot, uiIcon, avatar, useCss, openPanel, tooltip, sfx } from './core.js';
import { sheet2d, rays, reduceMotion } from './sheet2d.js';

const RESULT_MS = 8000, NEAR = 15;      // 领奖台停多久；离钟多少格以内算「已经在广场上」
const INK = '#2B2228', GOLD = '#F6C244', GOLD2 = '#C98A2B', DIM = '#C9AE82', RED = '#E2574C';

export default function register(ui, game) {
  useCss('tn-party-css', new URL('./panels-party.css', import.meta.url).href);
  const C = game.content, P = C.PARTY;
  const still = reduceMotion();
  let S = null; sheet2d('party').then((s) => { S = s; sig = ''; });

  const world = () => (game.world && game.world.party) || null;
  const fun = () => { try { return world() ? world().fun : null; } catch (e) { return null; } };
  const nameOf = (uid) => { if (uid === (game.state || {}).uid) return '我'; const f = fun(), w = f && f.who(uid); return (w && w.name) || '邻居'; };
  const lookOf = (uid) => { if (uid === (game.state || {}).uid) return game.state.look; const f = fun(), w = f && f.who(uid); return (w && w.look) || null; };
  const picOf = (g) => (g === 'slime' ? 'scene_slime' : 'scene_star');
  const icoOf = (g) => (g === 'slime' ? 'item_party_slime' : 'item_party_star');

  /* 画图集里的一帧，放大 --s 倍；图晚到了自己补上 */
  function pic(f, w, h_, cls) {
    const cv = h('canvas', { class: ['tn-z-pic', cls], width: w, height: h_, style: { '--w': w, '--h': h_ }, 'aria-hidden': 'true' });
    sheet2d('party').then((s) => { const g = cv.getContext('2d'); g.imageSmoothingEnabled = false; s.draw(g, f, 0, 0); });
    return cv;
  }
  const ico = (f, cls) => pic(f, 16, 16, cls);

  // ================================================================ 挑一个
  function pips() {
    const v = game.rules.partyView(game.state, game.now()), el = h('span', { class: 'tn-z-pips' });
    for (let i = 0; i < P.paid; i++) el.appendChild(h('i', { class: i < v.left ? 'on' : '' }, uiIcon('coin')));
    tooltip(el, v.left ? '今天还有 ' + v.left + ' 局能领满奖' : '今天的满奖领完了，还能接着玩');
    return el;
  }
  function openPick() {
    return openPanel({ name: 'party', title: '敲钟', width: 236, coins: false, cls: 'tn-z-panel', render(body, panel) {
      const f = fun(), wait = f ? f.waitMs() : 1;
      const v = game.rules.partyView(game.state, game.now());
      panel.head.querySelectorAll('.tn-z-pips').forEach((x) => x.remove());
      panel.head.insertBefore(pips(), panel.head.querySelector('.tn-pclose'));
      const row = h('div', { class: 'tn-z-two' });
      for (const g of Object.keys(P.games)) {
        const best = v.best && v.best[g];
        const b = h('button', { type: 'button', class: 'tn-btn tn-z-game', 'data-key': g, disabled: wait > 0, 'aria-label': P.games[g].name },
          h('span', { class: 'tn-z-frame' }, pic(picOf(g), 92, 54, 'tn-z-big')),
          h('span', { class: 'tn-z-gn' }, ico(icoOf(g)), h('b', null, P.games[g].name), best ? h('span', { class: 'tn-z-best' }, uiIcon('trophy'), h('span', { class: 'tn-num' }, String(best))) : null));
        b.addEventListener('click', () => { if (b.disabled) return; sfx('click'); const w = world(); if (w) w.ring(g); panel.close(); });
        row.appendChild(b);
      }
      body.appendChild(row);
    } });
  }
  ui.registerPanel('party', openPick);

  // ================================================================ 顶上正中
  const top = h('div', { class: 'tn-z-top', hidden: true });
  uiRoot().appendChild(top);
  let mode = '', gone = '', sig = '', card = null, ring = null, ringN = null, barI = null, hpI = null, hpT = null, faces = null, folkSig = '', lastSec = -1, who = null;

  /* 倒数圈：外圈一格一格变短，中间是秒数 */
  function drawRing(k, hot) {
    if (!ring) return;
    const g = ring.getContext('2d'), n = 26, c = (n - 1) / 2; g.clearRect(0, 0, n, n);
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
      const dx = x - c, dy = y - c, r = Math.hypot(dx, dy); if (r > 12.6) continue;
      if (r > 11.6 || (r < 8.2 && r >= 7.2)) g.fillStyle = INK;
      else if (r < 7.2) g.fillStyle = '#FFF4DF';
      else { const a = ((Math.atan2(dx, -dy) / (Math.PI * 2)) + 1) % 1; g.fillStyle = a <= k ? (hot ? (r > 10.6 ? '#F08A78' : RED) : r > 10.6 ? '#FFE28A' : r < 9.2 ? GOLD2 : GOLD) : DIM; }
      g.fillRect(x, y, 1, 1);
    }
  }
  function nearBell() {
    const w = game.world, m = w && w.scene === 'town' && w.player; if (!m) return false;
    const b = world() && world().bellAt ? world().bellAt() : null; if (!b) return false;
    return Math.hypot(m.x - b.x, m.y - b.y) < NEAR * 16;
  }
  const away = () => { try { const w = game.world; return !!w && (w.scene !== 'town' || String(w.place || '').startsWith('street:')); }     /* 钟在镇中心：在街上也得走过去 */
     catch (e) { return false; } };

  function build(v, m) {
    top.textContent = ''; ring = ringN = barI = hpI = hpT = faces = who = null; folkSig = ''; lastSec = -1;
    if (m === 'call' || m === 'wait') {
      ring = h('canvas', { width: 26, height: 26, class: 'tn-z-ringc' }); ringN = h('b', { class: 'tn-num' });
      const clock = h('span', { class: 'tn-z-ring' }, ring, ringN);
      if (m === 'wait') card = h('div', { class: 'tn-z-wait tn-z-tip' }, ico(icoOf(v.game)), h('b', null, P.games[v.game].name), clock);
      else {
        const go = h('button', { type: 'button', class: 'tn-btn tn-z-go' }, h('span', null, '去'), uiIcon('arrow_r'));
        go.addEventListener('click', () => { sfx('click'); gone = v.id; const w = world(); if (w) w.go(); paint(true); });
        const shut = h('button', { type: 'button', class: 'tn-z-x', 'aria-label': '先不去' }, uiIcon('close'));
        shut.addEventListener('click', () => { sfx('close'); gone = v.id; paint(true); });
        const by = h('span', { class: 'tn-z-by' });
        who = () => { by.textContent = ''; by.append(avatar(lookOf(v.by), { scale: 2 }), h('span', { class: 'tn-z-nm' }, nameOf(v.by)), ico('item_bell')); }; who();
        card = h('div', { class: 'tn-card tn-z-call', role: 'status' },
          h('span', { class: 'tn-z-frame' }, pic(picOf(v.game), 92, 54)),
          h('div', { class: 'tn-z-mid' }, h('b', { class: 'tn-z-t' }, P.games[v.game].name),
            by, h('div', { class: 'tn-z-act' }, go)),
          clock, shut);
      }
    } else {
      barI = h('i'); faces = h('div', { class: 'tn-z-faces' });
      const slime = v.game === 'slime';
      if (slime) { hpI = h('i'); hpT = h('u'); }
      card = h('div', { class: ['tn-z-run tn-z-tip', slime && 'slime'] },
        h('div', { class: 'tn-z-line' }, ico(icoOf(v.game), 'tn-z-ic'), slime ? h('span', { class: 'tn-z-hp' }, hpT, hpI) : h('span', { class: 'tn-z-bar' }, barI), away() ? goSmall(v) : null),
        slime ? h('span', { class: 'tn-z-bar thin' }, barI) : null, faces);
    }
    top.appendChild(card); top.hidden = false; top.dataset.m = m;
  }
  function goSmall() {
    const b = h('button', { type: 'button', class: 'tn-btn tn-btn-sm tn-z-gos' }, '去');
    b.addEventListener('click', () => { sfx('click'); const w = world(); if (w) w.go(); });
    return b;
  }
  function folk(f, v) {
    const uid = (game.state || {}).uid, all = f.people().filter((p) => p.n > 0 || p.me), show = all.slice(0, 3), here = !!(world() && world().playing && world().playing());
    const mine = all.find((p) => p.me) || (here ? { uid, me: true, n: 0 } : null);      /* 还没得分的时候也有我：一眼找得到自己 */
    if (mine && !show.includes(mine)) { if (show.length > 3) show.pop(); show.push(mine); }
    const s = show.map((p) => p.uid + ':' + p.n + ':' + nameOf(p.uid) + ':' + !!lookOf(p.uid)).join('|');
    if (s === folkSig) return; const old = folkSig; folkSig = s;
    const had = new Map([...faces.children].map((x) => [x.dataset.u, +x.dataset.n]));
    faces.textContent = '';
    show.forEach((p) => {
      const el = h('span', { class: ['tn-z-face', p.me && 'me', p === all[0] && p.n > 0 && 'first', old && had.has(p.uid) && had.get(p.uid) !== p.n && 'up'], 'data-u': p.uid, 'data-n': p.n },
        h('span', { class: 'tn-z-av' }, avatar(lookOf(p.uid), { scale: 2 })), p === all[0] && p.n > 0 ? pic('crown_0', 21, 12, 'tn-z-crown') : null, ico(v.game === 'slime' ? 'item_party_slime' : 'item_party_star', 'tn-z-one'), h('b', { class: 'tn-num' }, String(p.n)));
      tooltip(el, nameOf(p.uid)); faces.appendChild(el);
    });
  }

  function paint(force) {
    const f = fun(), v = f ? f.view() : { phase: 'none' };
    let m = '';
    if (v.phase === 'lead') m = v.by === (game.state || {}).uid || gone === v.id || nearBell() ? 'wait' : 'call';
    else if (v.phase === 'run') m = 'run';
    if (m === 'call' && mode === 'wait' && sig.startsWith(v.id)) m = 'wait';          /* 收起来以后就别再弹开 */
    uiRoot().classList.toggle('tn-z-play', !!(world() && world().playing && world().playing()));      /* 我在玩：左边那一摞、教学条先滑出去 */
    const s = m ? v.id + m + (m === 'run' ? away() : '') : '';
    if (s !== sig || force) { sig = s; mode = m; if (m) build(v, m); else { top.hidden = true; top.textContent = ''; card = null; } }
    if (!m) return;
    if (ring) {
      const left = Math.max(0, -v.t), sec = Math.ceil(left / 1000);
      drawRing(left / P.leadMs, sec <= 3);
      if (sec !== lastSec) { lastSec = sec; ringN.textContent = String(sec); ring.parentNode.classList.toggle('hot', sec <= 3); if (sec <= 3) { ring.parentNode.classList.remove('beat'); void ring.offsetWidth; ring.parentNode.classList.add('beat'); } }
      return;
    }
    const k = Math.max(0, 1 - v.t / v.ms); barI.style.width = (k * 100).toFixed(1) + '%'; card.classList.toggle('low', v.ms - v.t < 10000);
    if (hpI) { const b = f.boss(); if (b) { const hp = Math.max(0, b.hp / b.max) * 100; hpI.style.width = hp.toFixed(1) + '%'; hpT.style.width = hp.toFixed(1) + '%'; } }
    folk(f, v);
  }

  // ================================================================ 领奖台
  const W = 158, H = 84, PX = 16;      // 领奖台那张图多大；台子左边留多少
  const box = h('div', { class: 'tn-z-res', hidden: true }); uiRoot().appendChild(box);
  let res = null, raf = 0;
  function closeRes() { if (!res) return; const r = res; res = null; if (raf) cancelAnimationFrame(raf); raf = 0; clearTimeout(r.timer); box.classList.add('out'); setTimeout(() => { if (!res) { box.hidden = true; box.textContent = ''; box.classList.remove('out'); } }, 160); }
  /* 横幅：中间一条红布，两头各垫一截剪了口的飘带 */
  function ribbon(grey) {
    const w = 124, hh = 26, cv = h('canvas', { width: w, height: hh, 'aria-hidden': 'true' }), g = cv.getContext('2d');
    const c = grey ? ['#A9B0B8', '#7C8791', '#5F6A75', '#47505B'] : ['#F59A86', '#DE5546', '#B83C3C', '#8E2F35'];
    const put = (col, x, y, a, b) => { g.fillStyle = col; g.fillRect(x, y, a, b); };
    for (const side of [0, 1]) {
      const X = (x, a) => (side ? w - x - a : x);
      for (let y = 0; y < 17; y++) { const cut = 7 - Math.abs(y - 8) + 0, x0 = Math.max(0, cut); put(INK, X(x0, 22 - x0), 8 + y, 22 - x0, 1); if (y > 0 && y < 16) put(y < 3 ? c[1] : c[2], X(x0 + 1, 21 - x0), 8 + y, 21 - x0, 1); }
      for (let k = 0; k < 6; k++) put(k === 5 ? INK : c[3], X(15 + k, 6 - k), 19 + k, 6 - k, 1);        /* 折过去的那一小块阴影 */
    }
    put(INK, 14, 1, w - 28, 19); put(INK, 15, 0, w - 30, 21);
    put(c[1], 15, 1, w - 30, 19); put(c[0], 16, 1, w - 32, 2); put(c[2], 15, 16, w - 30, 4); put(c[3], 15, 19, w - 30, 1);
    for (let x = 19; x < w - 19; x += 4) put(c[0], x, 4, 2, 1);
    return cv;
  }
  function openRes(r) {
    if (!r || !r.rows) return; if (res) closeRes();
    const rows = r.rows.slice(0, 3), mine = r.rows.find((x) => x.me) || null; if (!mine) return;     /* 没玩的人不弹 */
    const cv = h('canvas', { width: W, height: H, class: 'tn-z-pod', 'aria-hidden': 'true' });
    const names = h('div', { class: 'tn-z-names' });
    const order = [rows[1], rows[0], rows[2]];
    order.forEach((p, i) => names.appendChild(h('span', { class: ['tn-z-nmc', p && p.me && 'me', 'p' + i] }, p ? h('span', { class: 'tn-z-nm' }, nameOf(p.uid)) : null, p ? h('span', { class: 'tn-z-sc' }, ico(icoOf(r.game)), h('b', { class: 'tn-num' }, String(p.n))) : null)));
    const pay = h('div', { class: 'tn-z-pay' });
    const title = r.game === 'slime' ? (r.won ? '打跑了' : '它溜走了') : P.games[r.game].name;
    const own = mine.place > 3 ? h('span', { class: 'tn-z-own' }, avatar(lookOf(mine.uid), { scale: 2 }), h('b', { class: 'tn-num' }, '第 ' + mine.place), ico(icoOf(r.game)), h('b', { class: 'tn-num' }, String(mine.n))) : null;
    box.textContent = ''; box.classList.remove('out');
    box.appendChild(h('div', { class: 'tn-z-rib' }, ribbon(r.game === 'slime' && !r.won), h('b', null, title)));
    box.appendChild(h('button', { type: 'button', class: 'tn-card tn-z-rc', 'aria-label': '关上' }, h('span', { class: 'tn-z-stage' }, cv, names), h('span', { class: 'tn-z-foot' }, own, pay)));
    box.lastChild.addEventListener('click', () => { sfx('close'); closeRes(); });
    box.hidden = false;
    res = { r, rows, cv, pay, t0: performance.now(), timer: setTimeout(closeRes, RESULT_MS) };
    const g = cv.getContext('2d'); g.imageSmoothingEnabled = false;
    const loop = () => { if (!res || res.cv !== cv) return; stage(g, res, (performance.now() - res.t0) / 1000); if (!still) raf = requestAnimationFrame(loop); };
    loop(); if (still) setTimeout(() => { if (res && res.cv === cv) stage(g, res, 3); }, 300);
  }
  /* 三个人从第三名到第一名一个个跳上台，最后皇冠落在第一名头上，彩纸和星星往下撒 */
  function stage(g, o, t) {
    g.clearRect(0, 0, W, H);
    const lost = o.r.game === 'slime' && !o.r.won;
    g.fillStyle = lost ? '#CFC3A4' : '#F9D98F'; g.fillRect(0, 0, W, H);
    rays(g, W, H, W / 2, 36, 12, still ? 0 : t * 0.12, 120, lost ? ['#D8CDB0', '#D3C7A9'] : ['#FFF1C4', '#FDE7AE', '#FBDF9E']);
    g.fillStyle = lost ? '#B9AB88' : '#E8B765'; g.fillRect(0, H - 5, W, 5); g.fillStyle = lost ? '#A79974' : '#C98A2B'; g.fillRect(0, H - 5, W, 1);
    if (!S || !S.ok) return;
    if (lost) {      /* 没打倒：不摆台子，大家站在地上，看它从头顶上蹦过去 */
      const hop = still ? 0 : Math.abs(Math.sin(t * 3)), f = hop > 0.5 ? 'boss_air' : 'boss_idle_' + (Math.floor(t * 5) % 4), q = S.frames[f];
      if (q) S.draw(g, f, W - 6 - q.w + (still ? 0 : Math.sin(t * 1.5) * 3), 50 - q.h - hop * 7);
    } else S.draw(g, 'podium', PX, H - 5 - 36);
    const base = H - 5 - 36, at = lost ? [[PX + 63, H - 4], [PX + 22, H - 4], [PX + 103, H - 4]] : [[PX + 63, base + 3], [PX + 22, base + 14], [PX + 103, base + 18]], when = [0.75, 0.4, 0.1];
    const only = o.rows.length;
    for (const i of [2, 1, 0]) {
      const p = o.rows[i]; if (!p) continue;
      const w0 = still ? 0 : when[i] - (3 - only) * 0.1, k = Math.min(1, Math.max(0, (t - w0) / 0.32)); if (k <= 0) continue;
      const [x, y] = at[i], jump = i === 0 && t > 1.5 && !still && !lost ? Math.max(0, Math.sin(t * 6.5)) * 4 : 0, yy = y + (1 - k) * 30 - Math.sin(k * Math.PI) * 14 - jump;
      let sp = null; try { sp = game.world.charSprite(lookOf(p.uid) || {}, 'idle_down_0'); } catch (e) { sp = null; }
      if (sp) g.drawImage(sp.canvas, sp.x, sp.y, sp.w, sp.h, Math.round(x - sp.w / 2), Math.round(yy - sp.h + 2), sp.w, sp.h);
      if (i === 0 && p.n > 0 && !lost) {
        const c = still ? 1 : Math.min(1, Math.max(0, (t - 1.15) / 0.3)), f = 'crown_' + (Math.floor(t * 6) % 4), q = S.frames[f];
        if (c > 0 && q) S.draw(g, f, x - q.w / 2, yy - (sp ? sp.h : 32) + 2 - q.h + (sp && sp.h > 32 ? 0 : 5) - (1 - c * c) * 34);
      }
    }
    if (!lost && !still && t > 1.2) for (let n = 0; n < 14; n++) {
      const u = (t * (0.22 + (n % 4) * 0.05) + n * 0.37) % 1, x = (n * 41 + Math.sin(t * 2 + n) * 5) % W, f = n % 3 ? 'mini_' + (Math.floor(t * 8 + n) % 3) : 'star_' + (Math.floor(t * 9 + n) % 5);
      if (u < 0.8) S.draw(g, f, x - 7, u * H - 12, { a: 0.9 });
    }
  }
  function paid(e) {
    if (!res) return; res.pay.textContent = '';
    if (!e.ok) return;
    const n = h('b', { class: 'tn-num' }, '+0');
    if (e.coins > 0) { res.pay.append(h('span', { class: 'tn-z-coin' }, uiIcon('coin'), n)); const t0 = performance.now(), up = () => { const k = Math.min(1, (performance.now() - t0) / 700); n.textContent = '+' + Math.round(e.coins * k); if (k < 1) setTimeout(up, 40); }; up(); }
    if (e.best) res.pay.append(h('span', { class: 'tn-z-rec' }, uiIcon('trophy'), h('b', null, '新纪录')));
    res.pay.append(pips());
  }

  // ================================================================ 接线
  game.on('party', (e) => {
    if (!e) return;
    if (e.type === 'end') { if (!(e.result && e.result.stale)) setTimeout(() => { paint(); openRes(e.result || (fun() && fun().result())); }, e.result && e.result.game === 'slime' && e.result.won ? 1500 : 500); }
    else if (e.type === 'paid') { const go = (n) => { if (res) paid(e); else if (n) setTimeout(() => go(n - 1), 200); }; go(12); }
    else if (e.type === 'ring' || e.type === 'swap') { closeRes(); paint(); }
    else if (e.type === 'off') { closeRes(); sig = ''; top.hidden = true; uiRoot().classList.remove('tn-z-play'); }
    else if (e.type === 'names') { folkSig = ''; if (who) who(); }
  });
  let hooked = null;
  setInterval(() => {
    const w = world(); if (w && w !== hooked && w.onPick) { hooked = w; w.onPick(() => ui.open('party')); }
    try { paint(); } catch (e) { top.hidden = true; }
  }, 100);
}
