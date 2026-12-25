/* 村长的界面，就一个面板（mayor），不套第二层：
   - 上面一张画：公告板贴着村长写的话，村长披着绶带站在台上，下面是他的名字；
   - 平时下面是这一周七天：村长挑的小活动在哪天、哪两天投票；
   - 周末投票的时候，下面换成一只票箱和一排人，点谁就投给谁，再点别人就是改投；
   - 我自己是村长：点公告板就能写，点一天就能挑小活动。
   从哪儿进：留言板最上面那一行（ui.mayorRow），投票那两天左上角多一只小票箱，投过就没了。
   换了村长、贴了新公告，顶上落一条横幅，每个人每件事只看一次。
   镇上没有村长、库里还没装的时候，这些全都不出现。规矩在 net/mayor.js 和库里，这里只管画。 */
import { h, uiRoot, openPanel, button, iconButton, tooltip, useCss, sfx, toast, vilIcon, errText, currentPanel, isOpen, num, px, timeLeft } from './core.js';
import { sheet2d } from './sheet2d.js';
import { EVENTS } from '../data/village.js';
import { dayIndex, dayStart } from '../rules/time.js';
import { barText } from '../net/mayor.js';

const DAY = '一二三四五六日', KEY = 'zv.mayor';
const calm = () => !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

export default function register(ui, game) {
  useCss('tn-mayor-css', new URL('./panels-mayor.css', import.meta.url).href);
  const M = () => (game.backend && game.backend.mayor) || null;
  const V = () => { const m = M(); return (m && m.view()) || null; };
  const live = () => { const v = V(); return !!(v && (v.who || v.voting)); };
  const read = () => { try { return JSON.parse(localStorage.getItem(KEY)) || {}; } catch (e) { return {}; } };
  const save = (o) => { try { localStorage.setItem(KEY, JSON.stringify({ ...read(), ...o })); } catch (e) { /* 记不住就算了 */ } };
  const title = (v) => (v && v.acting ? '代理村长' : '村长');

  // ================================================================ 图
  function pic(frame, cls, scale) {
    const cv = h('canvas', { width: 1, height: 1, class: ['tn-my-pic', cls], 'aria-hidden': 'true' });
    if (scale) cv.style.setProperty('--k', scale);
    sheet2d('mayor').then((S) => { const r = S.frames[frame]; if (!S.ok || !r) return; cv.width = r.w; cv.height = r.h; cv.style.setProperty('--w', r.w); cv.style.setProperty('--h', r.h); S.draw(cv.getContext('2d'), frame, 0, 0); });
    return cv;
  }
  /** 一个人的全身小像，sash 是披上绶带。站着会轻轻动 */
  const PW = 32, PH = 48;
  function person(look, { sash = false, frame = 'idle_down_0' } = {}) {
    const cv = h('canvas', { width: PW, height: PH, class: 'tn-my-pic', 'aria-hidden': 'true' }); cv.style.setProperty('--w', PW); cv.style.setProperty('--h', PH);
    const g = cv.getContext('2d'); g.imageSmoothingEnabled = false;
    let S = null;
    cv.paint = (f = frame) => {
      let sp = null; try { sp = game.world && game.world.charSprite ? game.world.charSprite(look || {}, f) : null; } catch (e) { sp = null; }
      g.clearRect(0, 0, PW, PH); if (!sp) return;
      const x = (PW - sp.w) >> 1; g.drawImage(sp.canvas, sp.x, sp.y, sp.w, sp.h, x, PH - sp.h, sp.w, sp.h);
      const n = 'my_s' + ((look && look.hairStyle) | 0) + '/' + f, r = S && S.frames[n]; if (r) S.draw(g, n, x + ((sp.w - r.w) >> 1), PH - r.h);
    };
    cv.paint();
    if (sash) sheet2d('mayor').then((s) => { if (s.ok) { S = s; cv.paint(); } });
    return cv;
  }

  // ================================================================ 面板
  let draft = '';                                                     // 写到一半关了面板，下次接着写
  ui.registerPanel('mayor', () => {
    const v0 = V(); if (!live()) { toast('镇上还没有村长', 'info'); return; }
    if (v0.voting) save({ box: v0.day - (v0.day % 7) });              // 票箱看过了：不能投的人就别再跳给他看
    let gone = false, ballot = null, order = null, barred = '', voting = null, pick = null, editing = false, tear = false, text = '', sig = '', beat = null, frame = 0;
    const people = [];
    const stop = M().onChange(() => { if (gone) return; const s = JSON.stringify(V()); if (s !== sig && !editing) panel.rerender(); });
    const panel = openPanel({ name: 'mayor', title: title(v0), width: 244, coins: false, cls: 'tn-my-panel', render, onClose: () => { gone = true; stop(); clearInterval(beat); clearInterval(idle); look(); } });
    const ico = panel && panel.el && panel.el.querySelector('.tn-ptitle'); if (ico) ico.before(pic('ic_medal'));
    const idle = setInterval(() => { if (calm()) return; frame = (frame + 1) % 4; for (const p of people) if (p.isConnected) p.paint('idle_down_' + frame); }, 500);
    if (v0.voting) { load(); beat = setInterval(load, 8000); }
    return panel;

    async function load() {
      if (voting) return;
      const r = await M().ballot(); if (gone) return;
      if (!r.ok) { if (!ballot) { ballot = { rows: [], err: errText(r) }; panel.rerender(); } return; }
      if (!order) order = new Map(r.rows.map((x, i) => [x.uid, i]));     // 开着的时候别让人换位置，免得点错
      const at = (x) => (order.has(x.uid) ? order.get(x.uid) : 1e6);
      r.rows.sort((a, b) => at(a) - at(b)); barred = r.bar || '';
      const s = JSON.stringify(r); if (ballot && ballot.s === s) return;
      ballot = { ...r, s }; if (!editing) panel.rerender();
    }

    function render(body) {
      const v = V(); people.length = 0; sig = JSON.stringify(v);
      if (!v) { body.append(h('p', { class: 'tn-empty' }, '镇上还没有村长')); return; }
      body.append(scene(v));
      if (v.voting) body.append(vote(v)); else { const w = week(v); if (w) body.append(w); }
    }

    // ------------------------------------------------------------ 上面那张画
    function scene(v) {
      const el = h('div', { class: 'tn-my-scene' }, pic('stage', 'stage'), pic('board', 'board'));
      if (v.who) { const p = person(v.who.look, { sash: true }); p.classList.add('who'); people.push(p); el.append(p); }
      el.append(pic('podium', 'podium'), pic('ribbon', 'ribbon'));
      const nm = h('b', { class: 'tn-my-name' }, v.who ? v.who.name : '等你们来选'); el.append(nm);
      if (v.who) tooltip(nm, v.acting ? v.of ? '替' + v.of.name + '管几天' : '代班' : v.how === 'vote' ? num(v.votes) + ' 票当选' : '第一任村长');
      el.append(note(v));
      return el;
    }
    function note(v) {
      if (editing) return pen();
      const mine = v.mine, box = h(mine && !v.noted ? 'button' : 'div', { class: ['tn-my-note', !v.note && 'none', mine && !v.noted && 'can'], dataset: { key: 'note' } });
      if (mine && !v.noted) { box.type = 'button'; box.addEventListener('click', () => { editing = true; text = draft || (v.note ? v.note.text : ''); sfx('paper'); panel.rerender(); }); }
      box.append(h('span', null, v.note ? v.note.text : mine && !v.noted ? '写一句给全镇看' : mine ? '明天再贴一张' : '还没有公告'));
      if (!mine || !v.note) return box;
      const off = iconButton({ icon: tear ? 'check' : 'close', title: tear ? '真的撕掉' : '撕下来', class: 'tn-my-tear', onClick: async () => {
        if (!tear) { tear = true; panel.rerender(); return; }
        tear = false; const r = await M().note(null); if (gone) return; if (r.ok) sfx('paper'); else toast(errText(r), 'bad'); panel.rerender();
      } });
      return h('div', { class: 'tn-my-wrap' }, box, off);
    }
    /* 在板子上直接写 */
    function pen() {
      const m = M(), max = m.max, len = (s) => Array.from(s).length;
      const input = h('textarea', { class: 'tn-my-in', rows: 4, maxlength: max * 2, placeholder: '写一句给全镇看', 'aria-label': '公告', spellcheck: 'false', dataset: { key: 'note' } });
      const say = h('span', { class: 'tn-my-say tn-num', role: 'status' });
      let busy = false, bad = false, askT = 0, askN = 0, composing = false;
      const go = button({ label: '贴上', small: true, onClick: () => send() }), no = button({ label: '算了', small: true, kind: 'plain', onClick: () => { draft = ''; leave(); } });
      input.value = text;
      const leave = () => { clearTimeout(askT); askN++; editing = false; panel.rerender(); };
      const sync = (msg) => { const n = len(input.value.trim()); say.textContent = msg || n + '/' + max; say.classList.toggle('bad', !!msg); go.disabled = busy || bad || !n; };
      const typed = () => {
        if (len(input.value) > max) input.value = Array.from(input.value).slice(0, max).join('');
        text = draft = input.value; bad = false; sync();
        clearTimeout(askT); const n = ++askN, t = text;
        if (t.trim()) askT = setTimeout(() => m.check(t).then((ok) => { if (gone || n !== askN || ok !== false) return; bad = true; sync('换个说法'); }), 650);
      };
      input.addEventListener('compositionstart', () => { composing = true; });
      input.addEventListener('compositionend', () => { composing = false; typed(); });
      input.addEventListener('input', () => { if (!composing) typed(); });
      input.addEventListener('keydown', (e) => { e.stopPropagation(); if (e.isComposing || e.keyCode === 229) return; if (e.key === 'Enter') { e.preventDefault(); send(); } if (e.key === 'Escape') leave(); });
      input.addEventListener('keyup', (e) => e.stopPropagation());
      sync(); setTimeout(() => { if (!gone && input.isConnected) { input.focus({ preventScroll: true }); input.setSelectionRange(input.value.length, input.value.length); } }, 60);
      async function send() {
        if (busy || go.disabled) return;
        busy = true; clearTimeout(askT); askN++; input.readOnly = true; sync();
        const r = await m.note(input.value); busy = false;
        if (gone) { if (!r.ok) toast(errText(r), 'bad'); return; }
        if (r.ok) { draft = ''; sfx('plank'); editing = false; tear = false; const n = V().note; if (n) save({ note: n.day + ':' + n.at }); panel.rerender(); return; }
        input.readOnly = false; sfx('bad'); bad = !!r.error && r.error.code === 'bad_words'; sync(errText(r));
        if (r.error && /^(not_mayor|today)$/.test(r.error.code)) leave();
      }
      return h('div', { class: 'tn-my-wrap' }, input, h('div', { class: 'tn-my-foot' }, say, no, go));
    }

    // ------------------------------------------------------------ 投票
    function vote(v) {
      const now = game.now(), left = dayStart(now) + (7 - (dayIndex(now) % 7)) * 86400000 - now;
      const box = pic('box', 'box'), el = h('div', { class: 'tn-my-vote' });
      const side = h('div', { class: 'tn-my-side' }, box, h('span', { class: 'tn-muted' }, '还剩 ' + timeLeft(left)));
      const list = h('div', { class: 'tn-my-list' });
      if (!ballot) list.append(h('p', { class: 'tn-my-tip' }, '正在开箱…'));
      else if (ballot.err) list.append(h('p', { class: 'tn-my-tip' }, ballot.err));
      else if (!ballot.rows.length) list.append(h('p', { class: 'tn-my-tip' }, '还没有人能选'));
      else for (const c of ballot.rows) {
        const on = ballot.mine === c.uid, me = c.uid === String(M().me || '');
        const b = h('button', { type: 'button', class: ['tn-card tn-my-c', on && 'on', me && 'me'], disabled: !!barred || me || !!voting, dataset: { key: 'c:' + c.uid }, 'aria-pressed': on ? 'true' : 'false', 'aria-label': '投给' + c.name + '，现在 ' + c.n + ' 票' },
          h('span', { class: 'tn-my-face' }, person(c.look)), h('b', null, c.name), h('span', { class: 'tn-my-n tn-num' }, pic('tally', '', 'calc(var(--px) - 1)'), num(c.n)));
        if (on) b.append(pic('seal', 'seal'));
        b.addEventListener('click', () => cast(c, b, box, el)); list.append(b);
      }
      el.append(side, h('div', { class: 'tn-my-right' }, barred ? h('p', { class: 'tn-my-tip bar' }, barText(barred)) : null, list));
      return el;
    }
    async function cast(c, b, box, el) {
      if (voting || barred || ballot.mine === c.uid) return;
      voting = c.uid; sfx('paper');
      const ask = M().vote(c.uid);
      if (!calm()) {                                     // 一张票从那个人身上飞进箱子
        const slip = pic('slip', 'fly'), a = b.getBoundingClientRect(), t = box.getBoundingClientRect(), o = el.getBoundingClientRect(), u = px();
        const w = 20 * u, hh = 15 * u, x0 = a.left + a.width / 2 - w / 2 - o.left, y0 = a.top + a.height / 2 - hh / 2 - o.top, x1 = t.left + t.width / 2 - w / 2 - o.left, y1 = t.top - hh * 0.4 - o.top;
        el.append(slip); slip.style.left = '0'; slip.style.top = '0';
        const an = slip.animate([{ transform: `translate(${x0}px,${y0}px)` }, { transform: `translate(${(x0 + x1) / 2}px,${Math.min(y0, y1) - 8 * u}px)`, offset: 0.5 }, { transform: `translate(${x1}px,${y1}px)`, offset: 0.85 }, { transform: `translate(${x1}px,${y1 + hh * 0.6}px)`, opacity: 0 }], { duration: 520, easing: 'steps(12)' });
        await Promise.race([an.finished.catch(() => 0), wait(700)]); slip.remove();
      }
      const r = await ask; voting = null; if (gone) { if (!r.ok) toast(errText(r), 'bad'); return; }
      if (!r.ok) { sfx('bad'); toast(errText(r), 'bad'); load(); panel.rerender(); return; }
      for (const x of ballot.rows) { if (x.uid === ballot.mine) x.n = Math.max(0, x.n - 1); if (x.uid === c.uid) x.n++; }
      ballot.mine = c.uid; ballot.s = ''; sfx('ding'); pick = null; panel.rerender();
    }

    // ------------------------------------------------------------ 这一周
    function week(v) {
      const level = levelOf(), kinds = Object.keys(EVENTS).filter((k) => EVENTS[k].from <= level);       // 村子还小，一种都开不了的时候就不让挑
      const mon = v.day - (v.day % 7), votes = v.voteFrom !== null && mon / 7 >= v.voteFrom, fest = v.fest && v.fest.day >= mon && v.fest.day < mon + 7 ? v.fest : null, can = kinds.length > 0 && v.mine && !v.fest && v.day < mon + 6;
      if (!votes && !fest && !can) return null;
      const row = h('div', { class: 'tn-my-week' });
      for (let i = 0; i < 7; i++) {
        const d = mon + i, ev = fest && fest.day === d ? fest.kind : null, open = can && d > v.day;
        const cell = h(open ? 'button' : 'div', { class: ['tn-card tn-my-day', d === v.day && 'now', d < v.day && 'past', open && 'can', pick === d && 'on'], dataset: { key: 'd:' + i } }, h('small', null, '周' + DAY[i]));
        if (ev) { cell.append(vilIcon('v_ic_' + ev)); tooltip(cell, EVENTS[ev].name + '：' + EVENTS[ev].say); }
        else if (votes && i > 4) { cell.append(pic('ic_vote')); tooltip(cell, '投票选下一任村长'); }
        else cell.append(h('i'));
        if (open) { cell.type = 'button'; cell.setAttribute('aria-label', '周' + DAY[i] + '办小活动'); cell.addEventListener('click', () => { pick = pick === d ? null : d; sfx('tab'); panel.rerender(); }); }
        row.append(cell);
      }
      const el = h('div', { class: 'tn-my-w' }, row);
      if (can) {
        if (pick === null) el.append(h('p', { class: 'tn-my-tip' }, '挑一天，给全镇办个小活动'));
        else el.append(h('div', { class: 'tn-my-kinds' }, kinds.map((k) => {
          const b = h('button', { type: 'button', class: 'tn-card tn-my-kind', dataset: { key: 'k:' + k } }, vilIcon('v_ic_' + k), h('b', null, EVENTS[k].name));
          tooltip(b, EVENTS[k].say); b.addEventListener('click', async () => {
            if (b.disabled) return; for (const x of b.parentNode.children) x.disabled = true;
            const r = await M().fest(pick, k); if (gone) return;
            if (r.ok) { pick = null; sfx('ding'); toast(EVENTS[k].name + '定好了', 'good'); } else { sfx('bad'); toast(errText(r), 'bad'); }
            panel.rerender();
          }); return b;
        })));
      }
      return el;
    }
  });
  const levelOf = () => { try { return game.rules.villageView(game.state, game.now()).level; } catch (e) { return 0; } };

  /* 翻页签和菜单里的那一格：有村长（或者正在投票）才画，没投票就亮红点 */
  if (ui.book) ui.book.sub('town', { panel: 'mayor', label: '村长', icon: 'pix:horn', order: 20, show: live, need: () => { const v = V(); return !!(v && v.voting && !v.voted); } });

  // ================================================================ 留言板最上面那一行
  ui.mayorRow = () => {
    const v = V(); if (!live()) return h('span', { hidden: true });
    const row = h('button', { type: 'button', class: ['tn-card tn-my-row', v.voting && !v.voted && 'on'], 'aria-label': title(v), onclick: () => { sfx('click'); ui.open('mayor'); } }, pic(v.voting ? 'ic_vote' : 'ic_medal'));
    row.append(h('b', null, v.voting ? '选村长' : title(v) + ' · ' + v.who.name), h('span', { class: 'tn-gap' }));
    if (!v.voting && v.note) row.append(h('span', { class: 'tn-my-rowt' }, v.note.text)); else if (v.voting && v.voted) row.append(h('span', { class: 'tn-muted' }, '投过了'));
    return row;
  };

  // ================================================================ 投票那两天左上角的小票箱
  const badge = h('button', { type: 'button', class: 'tn-w-mini tn-m-badge tn-my-badge', 'aria-label': '选村长', hidden: true }, pic('ic_vote', '', 'calc(var(--px) - 1)'));
  badge.addEventListener('click', (e) => { if (e.detail) badge.blur(); ui.open('mayor'); }); tooltip(badge, '选村长');
  function look() {
    const row = document.querySelector('.tn-v-leftrow'); if (row && badge.parentNode !== row) row.appendChild(badge);
    const v = V(); badge.hidden = !(v && v.voting && !v.voted && read().box !== v.day - (v.day % 7));
    news();
  }

  // ================================================================ 换了村长、贴了公告：顶上落一条横幅
  let showing = false;
  const busy = () => isOpen() || !!(ui.story && ui.story.playing && ui.story.playing()) || !!document.querySelector('#ui.tn-fresh, .tn-g-ban');
  const strip = () => { const e = document.querySelector('.tn-y-back'); return !!e && !e.hidden; };      // 「你不在的时候」那条也在顶上，让它先
  const next = () => {
    const v = V(), seen = read(); if (!v || !v.who) return null;
    const head = v.who.uid + ':' + (v.acting ? 'a' : '');
    if (seen.head !== head) return { save: { head }, el: () => [h('b', null, v.mine ? '你当上' + title(v) + '了' : v.who.name + ' 当上' + title(v) + '了')] };
    const n = v.note, k = n && n.day + ':' + n.at;
    if (n && seen.note !== k) return { save: { note: k }, skip: v.mine, el: () => [h('span', { class: 'who' }, title(v) + ' ' + v.who.name), h('b', null, n.text)] };
    return null;
  };
  async function news() {
    if (showing || !next()) return;
    showing = true;
    try {
      for (let i = 0; i < 8; i++) {
        for (let k = 0; busy() || (strip() && k < 45); k++) { await wait(700); if (!V()) return; }
        const n = next(); if (!n) return;
        save(n.save); if (n.skip) continue;
        const v = V(), ban = h('div', { class: 'tn-g-ban tn-my-ban', role: 'status' }, h('div', { class: 'tn-g-banpic' }, person(v.who.look, { sash: true })), h('div', { class: 'tn-card tn-g-bant' }, n.el()));
        uiRoot().appendChild(ban); sfx('ding');
        await wait(6000); ban.classList.add('out'); await wait(350); ban.remove(); await wait(400);
      }
    } finally { showing = false; }
  }

  let bound = null;
  const bind = () => { const m = M(); if (m && m !== bound) { bound = m; m.onChange(look); } look(); };
  bind(); game.on('events', () => { if (M() !== bound) bind(); });
}
