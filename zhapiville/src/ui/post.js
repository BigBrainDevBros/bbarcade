/* 信箱里的字条（走到别人家门口写一句塞进去；自家信箱里一封封拆）。
   - 面板 'postbox'（ui.post.write(人, 镇)）：一张小信纸，左边写字，右边是贴好的邮票（自己的头像）和一只大信箱。
     塞进去：盖邮戳 → 折好装进信封 → 滑进信箱 → 小旗升起来。今天塞过了的话，打开就是那条，盖着邮戳。
   - 面板 'note'（{ id }）：拆开的一条。邮票上是写信人的头像，废纸篓点两下扔掉，左右翻别的。
   - 自家信箱那块木格子（story.js 画的）上面一格的右边，放邻居的信封：ui.post.shelf()。
     镇长和旧住户的是牛皮纸背面加火漆，邻居的是彩色正面贴头像邮票，一眼分得开。
   收发、一天一条、屏蔽词都在 net/post.js 和数据库里，这里只画。 */
import { h, openPanel, currentPanel, uiIcon, button, tooltip, sfx, toast, avatar, useCss, errText } from './core.js';
import { sheet2d, reduceMotion } from './sheet2d.js';

const TINTS = ['a', 'b', 'c', 'd'];
const tintOf = (uid) => { let n = 0; for (const c of String(uid)) n = (n * 31 + c.charCodeAt(0)) >>> 0; return TINTS[n % 4]; };
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const len = (s) => Array.from(s).length;
const ROOM = 4;                                         // 信箱里一排放得下几封；多了要给翻页的箭头让位置，一页放三封

export default function register(ui, game) {
  useCss('tn-css-post', new URL('./panels-post.css?v=bd34a578ca6a', import.meta.url).href);
  const P = () => (game.backend && game.backend.post) || null;
  const drafts = new Map();                              // 写了一半关掉的，这次开着页面的时候都还在
  let page = 0;

  // ================================================================ 图
  const box = (x, y) => ({ left: 'calc(' + x + ' * var(--u))', top: 'calc(' + y + ' * var(--u))' });
  function size(cv, w, hh) { cv.width = w; cv.height = hh; cv.style.setProperty('--w', w); cv.style.setProperty('--h', hh); const g = cv.getContext('2d'); if (g) g.imageSmoothingEnabled = false; return g; }
  /** 图集里的一帧；el.show(帧) 换一帧 */
  function pic(frame, cls, style) {
    const cv = h('canvas', { width: 1, height: 1, class: ['tn-m-pic', cls], style: style || {}, 'aria-hidden': 'true' });
    cv.show = (f) => sheet2d('post').then((S) => { const r = S.frames[f]; if (!S.ok || !r) return; const g = size(cv, r.w, r.h); if (g) S.draw(g, f, 0, 0); });
    cv.show(frame); return cv;
  }
  /** 邮票：big 是信纸上那张，不然是信封上那张小的 */
  function stamp(look, uid, big, style) {
    const t = tintOf(uid);
    return h('span', { class: ['tn-n-stamp', big ? 'big' : 'mini'], style: style || {} }, pic((big ? 'stamp_' : 'pmini_') + t), big ? avatar(look, { w: 20, h: 21 }) : h('span', { class: 'tn-n-face' }, avatar(look, { w: 14, h: 19 })));
  }
  /** 邮戳：中间是哪月哪日 */
  function mark(at, style) {
    const cv = h('canvas', { width: 1, height: 1, class: 'tn-m-pic tn-n-mark', style: style || {}, role: 'img', 'aria-label': dayText(at) }), d = new Date(at), lines = [String(d.getMonth() + 1), String(d.getDate())];
    sheet2d('post').then((S) => {
      const r = S.frames.mark; if (!S.ok || !r) return; const g = size(cv, r.w, r.h); if (!g) return; S.draw(g, 'mark', 0, 0);
      const str = lines.join('p'); let x = 16 - Math.floor((str.length * 4 - 1) / 2);
      for (const c of str) { S.draw(g, 'd' + c, x, 13); x += 4; }
    });
    return cv;
  }
  const dayText = (at) => { const d = new Date(at); return (d.getMonth() + 1) + ' 月 ' + d.getDate() + ' 日'; };
  const winter = () => { try { return game.rules.time.season(game.backend.now ? game.backend.now() : Date.now()) === 'winter'; } catch (e) { return false; } };
  /** 右下角那只大信箱：旗子一格一格升，门开开关关 */
  function bigBox(x, y) {
    const body = pic('box'), snow = winter() ? pic('box_snow', 'tn-n-snow') : null, flag = pic('bflag_0', 'tn-n-flag');
    const el = h('span', { class: 'tn-n-box', style: box(x, y) }, body, snow, flag);
    let t = 0;
    el.door = (open) => body.show(open ? 'box_open' : 'box');
    el.up = async (slow) => { clearInterval(t); if (slow) for (const i of [0, 1, 2, 3]) { flag.show('bflag_' + i); await wait(80); } else flag.show('bflag_3'); if (reduceMotion()) return; let k = 0; t = setInterval(() => { if (!el.isConnected) { clearInterval(t); return; } flag.show('bflag_' + [4, 3, 5, 3][k++ % 4]); }, 230); };
    return el;
  }

  // ================================================================ 写一条
  function write(owner, town) {
    const p = P();
    if (!p || !p.on) { toast('信箱还没开张', 'info'); return; }
    if (p.status !== 'off') { ui.open('postbox', { owner, town }); return; }
    // 上次看还没开张：先去问一声，真开了再打开
    p.view(owner.uid).then((r) => { if (r.ok) { if (!currentPanel()) ui.open('postbox', { owner, town }); } else toast(errText(r), 'info'); });
  }
  function postbox({ owner, town } = {}) {
    const p = P(), uid = owner && owner.uid;
    if (!p || !uid) { toast('信箱还没开张', 'info'); return null; }
    let gone = false, busy = false, askN = 0, askT = 0;
    const me = () => game.state || {};
    const sheet = h('div', { class: 'tn-n-sheet' }), paper = h('div', { class: 'tn-n-paper' }), mail = bigBox(168, 56);
    const foot = h('div', { class: 'tn-n-foot' });
    const head = h('p', { class: 'tn-n-to' }, h('span', null, '给'), avatar(owner.look, { w: 20, h: 18 }), h('b', null, owner.name || '邻居'));
    const st = stamp(me().look, me().uid, true, box(203, 12));
    const panel = openPanel({ name: 'postbox', title: '给' + (owner.name || '邻居') + '塞张字条', coins: false, cls: 'tn-n-panel', onClose: () => { gone = true; clearTimeout(askT); }, render(body) { body.appendChild(sheet); } });
    sheet.append(paper, mail);
    paper.append(pic('card', 'tn-n-bg'), head);

    function done(note, how) {                           // 塞过了：字在纸上，盖着邮戳
      for (const x of paper.querySelectorAll('.tn-n-in, .tn-n-text, .tn-n-foot, .tn-n-mark, .tn-n-wait, .tn-n-blank')) x.remove();
      foot.textContent = '';
      foot.append(h('span', { class: 'tn-n-said' }, uiIcon('check'), how === 'sent' ? '塞进去了' : '今天塞过了'), h('span', { class: 'tn-n-next' }, '明天能再塞一条'));
      paper.append(h('p', { class: 'tn-n-text' }, note.text), st, mark(note.at, { ...box(170, 13) }), foot);
      if (how !== 'sent') mail.up(false);
    }
    function draft() {
      const input = h('textarea', { class: 'tn-n-in', rows: 5, maxlength: 120, placeholder: '写一句…', 'aria-label': '写给' + (owner.name || '邻居') + '的话', spellcheck: 'false', dataset: { key: 'note' } });
      const count = h('span', { class: 'tn-n-count tn-num' }), say = h('span', { class: 'tn-n-bad', role: 'status' });
      const go = button({ label: '塞进去', icon: 'pix:letter', class: 'tn-n-go', onClick: () => send() });
      input.value = drafts.get(uid) || '';
      const bad = (msg, shake) => { say.textContent = msg || ''; count.hidden = !!msg; if (msg && shake) { paper.classList.remove('shake'); void paper.offsetWidth; paper.classList.add('shake'); sfx('bad'); } };
      let dirty = false;
      function sync() {
        const n = len(input.value.trim());
        count.textContent = n + '/' + p.max; count.classList.toggle('full', n >= p.max);
        go.disabled = busy || dirty || !n;
      }
      function typed() {
        if (len(input.value) > p.max) input.value = Array.from(input.value).slice(0, p.max).join('');
        drafts.set(uid, input.value); dirty = false; bad(''); sync();
        // 停下来一会儿就去问问这句行不行，不用等按了才知道
        clearTimeout(askT); const n = ++askN, t = input.value;
        if (t.trim()) askT = setTimeout(() => p.check(t).then((ok) => { if (gone || n !== askN || ok !== false) return; dirty = true; bad('这句塞不进去，换个说法'); sync(); }), 650);
      }
      let composing = false;                             // 拼音还没选字的时候别截、别问
      input.addEventListener('compositionstart', () => { composing = true; });
      input.addEventListener('compositionend', () => { composing = false; typed(); });
      input.addEventListener('input', () => { if (!composing) typed(); });
      input.addEventListener('keydown', (e) => { e.stopPropagation(); if (e.isComposing || e.keyCode === 229) return; if (e.key === 'Enter') { e.preventDefault(); send(); } if (e.key === 'Escape') { input.blur(); panel.el.focus({ preventScroll: true }); } });
      input.addEventListener('keyup', (e) => e.stopPropagation());
      foot.textContent = ''; foot.append(count, say, go);
      paper.append(input, pic('blank', 'tn-n-blank', box(204, 13)), st, foot);
      sync(); if (dirty) typed();
      setTimeout(() => { if (!gone) { input.focus({ preventScroll: true }); input.setSelectionRange(input.value.length, input.value.length); } }, 60);

      async function send() {
        if (busy || go.disabled) return;
        busy = true; clearTimeout(askT); askN++; sync(); input.readOnly = true; paper.classList.add('busy');
        const r = await p.put(uid, town, input.value);
        busy = false; paper.classList.remove('busy');
        if (r.ok) { drafts.delete(uid); if (!gone) await stuff(r.note); else toast('塞进去了', 'good'); return; }
        if (gone) { toast(errText(r), 'bad'); return; }
        if (r.note) { sfx('bad'); toast('今天塞过了', 'info'); done(r.note); return; }        // 在别处塞过
        input.readOnly = false; if (r.error && r.error.code === 'bad_words') dirty = true;
        bad(errText(r), true); sync();
      }
      /** 盖戳、装信封、塞进信箱、升旗 */
      async function stuff(note) {
        input.classList.add('done');
        const m = mark(note.at, box(170, 13)); m.classList.add('thunk'); paper.append(m); sfx('plank');
        if (reduceMotion()) { done(note, 'sent'); mail.up(false); return; }
        await wait(520); if (gone) return;
        sheet.classList.add('fly'); mail.door(true); sfx('paper');                                // 信纸收走，只剩信箱
        const e = pic('fold_0', 'tn-n-fold', box(76, 42)); sheet.append(e);
        await wait(260); if (gone) return; e.show('fold_1'); await wait(300); if (gone) return; e.show('fold_2'); sfx('click');
        await wait(260); if (gone) return; e.classList.add('go'); sfx('swing');
        await wait(300); if (gone) return; e.show('env_w'); e.classList.add('in');
        await wait(260); if (gone) return; e.remove(); mail.door(false); sfx('door'); mail.classList.add('thud');
        await wait(200); if (gone) return; await mail.up(true); sfx('ding');
        await wait(420); if (gone) return;
        done(note, 'sent'); sheet.classList.remove('fly'); sheet.classList.add('back');
      }
    }
    const loading = h('p', { class: 'tn-n-wait' }, '…');
    paper.append(loading);
    p.view(uid).then((r) => {
      if (gone) return; loading.remove();
      if (r.ok) { if (r.note) done(r.note); else draft(); return; }
      if (r.error && r.error.code === 'not_ready') { panel.close(); toast(errText(r), 'info'); return; }
      draft();                                           // 没连上：照样能先写着，塞的时候再说
    });
    return panel;
  }
  ui.registerPanel('postbox', postbox);

  // ================================================================ 拆开一条
  function note({ id } = {}) {
    const p = P(), all = p ? p.rows() : [], i = Math.max(0, all.findIndex((r) => r.id === id)), r = all[i];
    if (!r) return ui.open('mail');
    const news = !r.seen, t = tintOf(r.uid);
    let sure = 0, gone = false;
    page = Math.floor(i / per(all));
    const nav = (d) => { const to = all[i + d], b = h('button', { type: 'button', class: ['tn-m-nav', d < 0 ? 'l' : 'r', to && !to.seen && 'new'], hidden: !to, 'aria-label': d < 0 ? '上一封' : '下一封' }, uiIcon(d < 0 ? 'arrow_l' : 'arrow_r')); if (to) b.addEventListener('click', () => ui.open('note', { id: to.id })); return b; };
    const panel = openPanel({ name: 'note', title: r.name + '塞的字条', coins: false, cls: 'tn-n-panel tn-n-read', onClose: () => { gone = true; clearTimeout(sure); }, render(body) {
      const paper = h('div', { class: ['tn-n-paper', news && !reduceMotion() && 'pop'] });
      const can = pic('bin'), bin = h('button', { type: 'button', class: 'tn-n-bin', 'aria-label': '扔掉' }, can);
      tooltip(bin, () => (sure ? '再点一下就扔了' : '扔掉'));
      bin.addEventListener('mouseenter', () => can.show('bin_open')); bin.addEventListener('mouseleave', () => { if (!sure) can.show('bin'); });
      bin.addEventListener('click', async () => {
        if (gone || paper.classList.contains('toss')) return;
        if (!sure) { sfx('click'); bin.classList.add('sure'); can.show('bin_open'); sure = setTimeout(() => { sure = 0; bin.classList.remove('sure'); can.show('bin'); }, 4000); return; }
        clearTimeout(sure); sfx('unwrap'); paper.classList.add('toss');
        const next = all[i + 1] || all[i - 1];
        if (!reduceMotion()) { sheet.append(pic('ball', 'tn-n-ball')); await wait(560); }
        p.toss(r.id); if (gone) return;
        if (next) ui.open('note', { id: next.id }); else ui.open('mail');
      });
      const back = h('button', { type: 'button', class: 'tn-m-back', 'aria-label': '回到信箱' }, pic('env_w')); tooltip(back, '信箱'); back.addEventListener('click', () => ui.open('mail'));
      paper.append(pic('card', 'tn-n-bg'), h('p', { class: 'tn-n-to' }, h('b', null, r.name)), h('p', { class: 'tn-n-text' }, r.text), pic('open_' + t, 'tn-n-env', box(178, 82)), stamp(r.look, r.uid, true, box(203, 12)), mark(r.at, box(170, 13)));
      const sheet = h('div', { class: 'tn-n-sheet' }, paper, bin, nav(-1), nav(1), back);
      body.appendChild(sheet);
    } });
    if (news) { sfx('paper'); p.read(r.id); }
    return panel;
  }
  ui.registerPanel('note', note);

  // ================================================================ 自家信箱里邻居那一格
  function per(all) { return all.length > ROOM ? ROOM - 1 : ROOM; }
  function shelf() {
    const p = P(), all = p ? p.rows() : [];
    if (!all.length) return null;
    const PER = per(all), pages = Math.ceil(all.length / PER); page = Math.min(page, pages - 1);
    const el = h('div', { class: 'tn-n-shelf' }, h('span', { class: 'tn-n-post' }));
    const turn = (d) => { const b = h('button', { type: 'button', class: 'tn-n-turn', disabled: page + d < 0 || page + d >= pages, 'aria-label': d < 0 ? '前几封' : '后几封' }, uiIcon(d < 0 ? 'arrow_l' : 'arrow_r')); b.addEventListener('click', () => { page += d; sfx('tab'); refresh(); }); return b; };
    const row = h('div', { class: 'tn-n-row' }, all.slice(page * PER, page * PER + PER).map((r) => {
      const t = tintOf(r.uid), b = h('button', { type: 'button', class: ['tn-n-one', r.seen ? 'read' : 'new'], dataset: { key: 'note:' + r.id }, 'aria-label': r.name + (r.seen ? '塞的，看过了' : '塞的，还没拆') },
        h('span', { class: 'tn-n-name' }, r.name), h('span', { class: 'tn-n-e' }, pic((r.seen ? 'open_' : 'env_') + t), stamp(r.look, r.uid, false)));
      b.addEventListener('click', () => ui.open('note', { id: r.id })); tooltip(b, r.name + ' · ' + dayText(r.at)); return b;
    }));
    if (pages > 1) el.append(turn(-1), row, turn(1)); else el.append(row);
    return el;
  }
  const refresh = () => { const c = currentPanel(); if (c && c.name === 'mail') c.rerender(); };

  // ================================================================ 左上角跳着的小信封，新来的说一声
  const num = h('b', { class: 'tn-n-num tn-num' });
  const badge = h('button', { type: 'button', class: 'tn-w-mini tn-m-badge tn-n-badge', 'aria-label': '邻居塞的字条', hidden: true }, pic('env_w'), num);
  badge.addEventListener('click', (e) => { if (e.detail) badge.blur(); open(); }); tooltip(badge, '邻居塞的字条');
  /** 拆最早来的那封没看过的 */
  function open() { const l = P() ? P().rows().filter((r) => !r.seen) : []; return l.length ? ui.open('note', { id: l[l.length - 1].id }) : ui.open('mail'); }
  function look(fresh) {
    const row = document.querySelector('.tn-v-leftrow'); if (row && badge.parentNode !== row) row.appendChild(badge);
    const p = P(), n = p ? p.unread() : 0;
    badge.hidden = !n; num.textContent = n > 1 ? n : '';
    if (fresh && fresh.length) { sfx('ding'); toast(fresh.length > 1 ? '信箱里多了 ' + fresh.length + ' 张字条' : fresh[0].name + '往你家信箱塞了张字条', 'good'); }
    refresh();
  }

  ui.post = {
    write, shelf, open,
    unread: () => (P() ? P().unread() : 0),
    /** 走到别人家信箱跟前，脚下那行小字 */
    hint: (owner) => { const p = P(); return p && p.on && p.status !== 'off' ? (p.sentTo(owner.uid) ? owner.name + '家的信箱 · 今天塞过了' : '给' + owner.name + '塞张字条') : owner.name + '家的信箱'; },
  };
  if (P() && P().onChange) P().onChange(look);
  Promise.resolve(ui.ready).then(() => look()); look();
}
