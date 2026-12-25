/* 左下角的聊天框。按 Y 打开，两个频道：全球（所有人）和村庄（自己这一镇）。
   - 不是面板：开着的时候镇子照样在动，点一下外面就能接着走路，话还看得见。
   - 收起来是一个小按钮，有没看的话会冒数字；有人说话时旁边弹一小条，几秒就走。
   - 打字的时候按什么都是写字，不会走路、不会换工具；中文输入法选字用的回车不会发出去。
   - 话、频道、屏蔽词、能不能发都归 game.backend.chat（net/chat.js）管，这里只管画和按键。
   别人写的字一律当不可信的：只当文字节点放进页面，网址不能点。 */
import { h, uiRoot, uiIcon, iconButton, avatar, tooltip, toast, sfx, bindKey, isOpen, onPanelChange, useCss, errText } from './core.js';

const ROOMS = ['all', 'town'];
const ICON = { all: 'pix:globe', town: 'pix:village' }, NAME = { all: '全球', town: '村庄' };
const JOIN_MS = 3 * 60000;      // 同一个人三分钟内接着说：不再画一遍头像和名字
const GAP_MS = 10 * 60000;      // 隔了十分钟以上：中间写个几点几分
const PEEK_MS = 5200;           // 收着时弹出来那一条留多久
const INKS = ['#2F6C9E', '#2F7A3B', '#7A4A9C', '#A8432F', '#1F7F7A', '#8A5A12', '#A33C6C', '#4B5BA8'];   // 名字的颜色：一个人一直是一个颜色，扫一眼就分得开

const bj = (ms) => new Date(ms + 8 * 3600e3);                  // 镇上的钟是北京时间（和左上角一样）
const two = (n) => String(n).padStart(2, '0');
export function clockText(at, now) {
  const a = bj(at), b = bj(now), d = Math.floor((b.getTime()) / 864e5) - Math.floor(a.getTime() / 864e5);
  return (d === 1 ? '昨天 ' : d > 1 ? d + ' 天前 ' : '') + two(a.getUTCHours()) + ':' + two(a.getUTCMinutes());
}
export function inkOf(uid) { let n = 7; for (const c of String(uid)) n = (n * 31 + c.charCodeAt(0)) >>> 0; return INKS[n % INKS.length]; }
const countText = (n) => (n > 9 ? '9+' : String(n));

export default function register(ui, game) {
  const chat = game.backend && game.backend.chat;
  const coarse = typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches;
  if (!chat || !chat.on || coarse) return;      // 本机试玩没有别人；手机上先不放
  useCss('tn-ch-css', new URL('./panels-chat.css?v=bd34a578ca6a', import.meta.url).href);
  const townName = (id) => { try { return game.content.townName(id); } catch (e) { return ''; } };

  let open = false, room = 'all', flying = null, failed = null, listing = false, later = null, coolT = null, peekT = null, tickAt = 0, thinT = null;
  const draft = { all: '', town: '' };

  /* ================================================================ 收着：小按钮 + 弹一条 */
  const dot = h('b', { class: 'tn-badge tn-ch-dot tn-num', hidden: true });
  const btn = h('button', { type: 'button', class: 'tn-btn tn-ch-btn', 'aria-label': '聊天（Y）' }, uiIcon('chat'), h('b', { class: 'tn-ch-y', 'aria-hidden': 'true' }, 'Y'), dot);
  btn.addEventListener('click', () => show(true));
  tooltip(btn, '聊天（Y）');
  const peek = h('button', { type: 'button', class: 'tn-ch-peek', tabindex: '-1', hidden: true });
  peek.addEventListener('click', () => { const r = peek._room; show(true, r); });

  /* ================================================================ 打开 */
  const tabs = {};
  const tabRow = h('div', { class: 'tn-ch-tabs', role: 'tablist' }, ROOMS.map((r) => {
    const n = h('b', { class: 'tn-badge tn-ch-tdot tn-num', hidden: true });
    const b = h('button', { type: 'button', class: 'tn-tab', role: 'tab' }, uiIcon(ICON[r]), h('span', null, NAME[r]), n);
    b.addEventListener('click', () => { if (room !== r || listing) { sfx('tab'); pick(r); } input.focus(); });
    tabs[r] = { b, n };
    return b;
  }));
  const hushN = h('b', { class: 'tn-badge tn-badge-grey tn-ch-dot tn-num' });
  const hushB = iconButton({ icon: 'pix:hush', title: '不看的人', class: 'tn-ch-mini', onClick: () => { listing = !listing; stuck = true; draw(); input.focus(); } });
  hushB.appendChild(hushN);
  const closeB = iconButton({ icon: 'close', title: '收起来（Esc）', class: 'tn-ch-mini', sound: 'close', onClick: () => show(false) });
  const list = h('div', { class: 'tn-ch-list', role: 'log', 'aria-live': 'off', tabindex: '-1' });
  const downN = h('span', { class: 'tn-num' });
  const down = h('button', { type: 'button', class: 'tn-btn tn-ch-down', 'aria-label': '看最新的', hidden: true }, uiIcon('arrow_d'), downN);
  down.addEventListener('click', () => { sfx('click'); bottom(); });
  const note = h('div', { class: 'tn-ch-note', role: 'status', hidden: true });
  const input = h('input', { type: 'text', class: 'tn-b-input tn-ch-in', maxlength: '200', autocomplete: 'off', autocorrect: 'off', autocapitalize: 'off', spellcheck: 'false', enterkeyhint: 'send', 'aria-label': '说点什么' });
  const left = h('b', { class: 'tn-ch-left tn-num', hidden: true });
  const plane = uiIcon('pix:plane'), waitN = h('b', { class: 'tn-num', hidden: true });
  const go = h('button', { type: 'button', class: 'tn-btn tn-ibtn tn-ch-go', 'aria-label': '发出去（回车）' }, plane, waitN);
  go.addEventListener('click', () => { say(); input.focus(); });
  const box = h('section', { class: 'tn-ch-box', 'aria-label': '聊天', hidden: true },
    h('div', { class: 'tn-ch-head' }, tabRow, h('span', { class: 'tn-gap' }), hushB, closeB),
    h('div', { class: 'tn-inset tn-ch-body' },
      h('div', { class: 'tn-ch-view' }, list, down),
      note,
      h('div', { class: 'tn-ch-foot' }, h('span', { class: 'tn-ch-inw' }, input, left), go)));
  const root = h('div', { class: 'tn-ch' }, btn, peek, box);
  uiRoot().appendChild(root);

  /* ---------- 开和关 ---------- */
  function show(v, to) {
    if (v === open) { if (v) input.focus(); return; }
    if (v && game.backend && game.backend.lodge && game.backend.lodge.view()) { toast('先领到房子再来', 'info'); return; }   // 新手教学做完才有门牌
    open = v;
    box.hidden = !v; btn.hidden = v; hidePeek();
    if (v) {
      if (ROOMS.includes(to)) room = to;
      else if (!chat.unread(room)) { const other = ROOMS.find((r) => chat.unread(r)); if (other) room = other; }   // 哪边有没看的就先开哪边
      try { game.world.input.reset(); } catch (e) { /* 世界还没好 */ }   // 按着 W 开聊天：别一直往上走
      sfx('open');
      pick(room);
      input.focus({ preventScroll: true });
      thin(); thinT = setInterval(thin, 120);
    } else {
      draft[room] = input.value; listing = false;
      if (later) { clearTimeout(later); later = null; }
      clearInterval(thinT); thinT = null;
      chat.watch(null);
      input.blur();
      if (box.contains(document.activeElement)) document.activeElement.blur();
      draw();
    }
  }
  function pick(r) {
    if (r !== room) { draft[room] = input.value; if (later) { clearTimeout(later); later = null; } }
    room = r; listing = false;
    input.value = draft[r] || '';
    say.note('');
    chat.watch(r);
    list.textContent = ''; drawn = []; stuck = true;
    draw(); bottom();
  }

  /* ---------- 画 ---------- */
  let drawn = [], stuck = true, below = 0;       // drawn：[{ id, sig, el }]；stuck：正贴着最底下
  const atEnd = () => list.scrollHeight - list.scrollTop - list.clientHeight < 24;
  function bottom() { list.scrollTop = list.scrollHeight; stuck = true; below = 0; down.hidden = true; }
  list.addEventListener('scroll', () => { stuck = atEnd(); if (stuck) { below = 0; down.hidden = true; } });

  function line(r, joined, sep) {
    const el = h('div', { class: ['tn-ch-row', joined && 'join', r.me && 'me'] },
      sep ? h('div', { class: 'tn-ch-time tn-num' }, h('span', null, sep)) : null,
      joined ? null : avatar(r.look, { w: 16, h: 16, class: 'tn-ch-ava' }),
      joined ? null : h('div', { class: 'tn-ch-who' }, h('b', { style: { color: r.me ? null : inkOf(r.uid) } }, r.name), room === 'all' ? h('span', null, townName(r.town)) : null),
      h('p', null, r.text));
    if (!r.me) {
      const m = h('button', { type: 'button', class: 'tn-ch-hush', 'aria-label': '不看 ' + r.name + ' 说话' }, uiIcon('pix:hush'));
      m.addEventListener('click', () => { sfx('click'); chat.mute(r.uid, r.name); toast('不再看 ' + r.name + ' 说话了'); input.focus(); });
      tooltip(m, '不看 TA 说话');
      el.appendChild(m);
    }
    return el;
  }
  function drawRows() {
    const rows = chat.rows(room), now = game.now ? game.now() : Date.now(), next = [];
    let prev = null;
    for (const r of rows) {
      const sep = !prev ? (now - r.at > GAP_MS ? clockText(r.at, now) : '') : r.at - prev.at > GAP_MS ? clockText(r.at, now) : '';
      const joined = !sep && !!prev && prev.uid === r.uid && r.at - prev.at < JOIN_MS;
      next.push({ id: r.id, r, joined, sep, sig: [r.name, r.town, r.text, joined, sep, JSON.stringify(r.look)].join('|') });
      prev = r;
    }
    const old = new Map(drawn.map((d) => [d.id, d]));
    const had = drawn.length ? drawn[drawn.length - 1].id : 0;
    const keep = new Set(next.map((n) => n.id));
    for (const d of drawn) if (!keep.has(d.id)) d.el.remove();
    let at = null, fresh = 0;
    for (const n of next) {
      const o = old.get(n.id);
      if (o && o.sig === n.sig) n.el = o.el; else { n.el = line(n.r, n.joined, n.sep); if (o) o.el.remove(); else if (had && n.id > had) { n.el.classList.add('new'); if (!n.r.me) fresh++; } }
      const want = at ? at.nextSibling : list.firstChild;
      if (want !== n.el) list.insertBefore(n.el, want);
      at = n.el;
    }
    while (at ? at.nextSibling : list.firstChild) (at ? at.nextSibling : list.firstChild).remove();   // 后面剩下的：删掉的话、“正在发”的那条、空的时候那张图
    drawn = next;
    if (flying && flying.room === room) list.appendChild(h('div', { class: 'tn-ch-row me fly' }, h('p', null, flying.text)));
    if (failed && failed.room === room) {
      const b = h('button', { type: 'button', class: 'tn-ch-row me lost', title: '没发出去，点一下放回去' }, uiIcon('close'), h('p', null, failed.text));
      b.addEventListener('click', () => { input.value = failed.text; failed = null; draw(); input.focus(); });
      list.appendChild(b);
    }
    return fresh;
  }
  function blank() {
    const st = chat.status;
    if (st === 'ok') return h('div', { class: 'tn-ch-blank' }, uiIcon(ICON[room], 4), h('p', null, room === 'all' ? '还没有人说话' : (townName(chat.town) || '镇上') + '还没有人说话'));
    if (st === 'err') return h('div', { class: 'tn-ch-blank' }, uiIcon('chat', 4), h('p', null, '没连上，正在再试'));
    return h('div', { class: 'tn-ch-blank' }, h('i', { class: 'tn-dots' }, h('i'), h('i'), h('i')));
  }
  function drawHushed() {
    list.textContent = ''; drawn = [];
    for (const m of chat.muted()) {
      const b = h('button', { type: 'button', class: 'tn-btn tn-btn-plain tn-ch-back', 'aria-label': '重新看 ' + m.name + ' 说话' }, uiIcon('chat'));
      b.addEventListener('click', () => { sfx('click'); chat.unmute(m.uid); if (!chat.muted().length) listing = false; draw(); });
      tooltip(b, '重新看 TA 说话');
      list.appendChild(h('div', { class: 'tn-ch-hrow' }, uiIcon('pix:hush'), h('b', { style: { color: inkOf(m.uid) } }, m.name), b));
    }
  }
  /* 库里还没装上聊天时整个不出来（每两分钟自己再看一眼，装上了就冒出来）：别摆一个打了字也发不出去的框 */
  const ready = () => chat.status !== 'off' && chat.status !== 'loading';
  function draw() {
    root.hidden = !ready();
    if (root.hidden && open) { show(false); return; }
    const all = chat.unread();
    dot.hidden = !all; dot.textContent = countText(all);
    btn.classList.toggle('has', !!all);
    if (!open) return;
    for (const r of ROOMS) {
      const n = r === room ? 0 : chat.unread(r);
      tabs[r].n.hidden = !n; tabs[r].n.textContent = countText(n);
      tabs[r].b.classList.toggle('on', r === room);
      tabs[r].b.setAttribute('aria-selected', r === room ? 'true' : 'false');
    }
    const hushed = chat.muted().length;
    hushB.hidden = !hushed; hushN.textContent = countText(hushed); hushB.classList.toggle('on', listing);
    hold();
    if (listing) { say.note(''); drawHushed(); down.hidden = true; return; }
    const was = stuck, fresh = drawRows();
    if (!list.childNodes.length) list.appendChild(blank());
    if (was) bottom(); else if (fresh) { below += fresh; down.hidden = false; downN.textContent = countText(below); }
    count();
  }

  function hold() { input.placeholder = document.activeElement !== input ? '按 Y 说话' : room === 'all' ? '跟大家说…' : '跟' + (townName(chat.town) || '镇上') + '的人说…'; }
  input.addEventListener('focus', hold); input.addEventListener('blur', hold);

  /* ---------- 弹一条 ---------- */
  function hidePeek() { if (peekT) clearTimeout(peekT); peekT = null; peek.hidden = true; }
  function pop(r, where) {
    peek.textContent = '';
    peek._room = where;
    peek.append(avatar(r.look, { w: 16, h: 16, class: 'tn-ch-ava' }), h('b', { style: { color: inkOf(r.uid) } }, r.name), h('span', null, r.text), uiIcon(ICON[where]));
    peek.hidden = true; void peek.offsetWidth; peek.hidden = false;   // 换一条：从头弹一次
    if (peekT) clearTimeout(peekT);
    peekT = setTimeout(hidePeek, PEEK_MS);
  }
  chat.onChange((fresh) => {
    if (fresh.length) {
      const last = fresh[fresh.length - 1], where = last.room;
      if (!open && !isOpen()) pop(last, where);
      const t = Date.now();
      if (!isOpen() && t - tickAt > 2500 && !(typeof document !== 'undefined' && document.hidden)) { tickAt = t; sfx('tick'); }
    }
    draw();
  });

  /* ---------- 说 ---------- */
  function count() {
    const n = Array.from(input.value.trim()).length, rest = chat.max - n;
    left.hidden = rest > 10;
    left.textContent = String(rest);
    left.classList.toggle('over', rest < 0);
    root.classList.toggle('typed', n > 0);
  }
  function cool() {
    if (coolT) clearTimeout(coolT); coolT = null;
    const ms = chat.waitMs();
    go.disabled = ms > 0;
    const s = ms > 2000 ? Math.ceil(ms / 1000) : 0;
    waitN.hidden = !s; waitN.textContent = String(s); plane.style.display = s ? 'none' : '';
    if (ms > 0) coolT = setTimeout(cool, s ? Math.min(ms, 250) : ms + 5); else if (note.dataset.code === 'too_fast') say.note('');
  }
  async function say() {
    const text = input.value;
    if (!text.trim() || flying) return;
    const ms = chat.waitMs();
    if (ms > 0) {
      // 刚说完一句又按回车：差一点点就等一下自动发；真说太快了就停着看倒数
      if (ms <= 1600 && !later) { const r = room; later = setTimeout(() => { later = null; if (open && room === r && input.value === text) say(); }, ms + 10); }
      return;
    }
    const where = room;
    flying = { room: where, text: text.trim() };
    failed = null;
    input.value = ''; draft[where] = ''; say.note('');
    stuck = true; draw();
    const r = await chat.send(where, text);
    flying = null;
    if (r && r.ok) sfx('click');
    else {
      if (room === where && open && !input.value) { input.value = text; } else if (!draft[where] && (room !== where || !open)) draft[where] = text; else failed = { room: where, text: text.trim() };
      sfx('bad');
      say.note(errText(r, '没连上，再按一次回车'), r && r.error && r.error.code);
    }
    cool(); draw();
  }
  say.note = (t, code) => { note.textContent = t || ''; note.hidden = !t; note.dataset.code = code || ''; };

  /* ---------- 按键 ---------- */
  let swallow = false;   // 打开的那一下 Y 还按着没松：别让它连着打出 yyyy
  input.addEventListener('keydown', (e) => {
    e.stopPropagation();
    if (swallow) { if (e.repeat && e.code === 'KeyY') { e.preventDefault(); return; } swallow = false; }
    if (e.isComposing || e.keyCode === 229) return;       // 输入法正在选字：回车、Esc 都是它的
    if (e.key === 'Enter') { e.preventDefault(); if (e.repeat) return; if (input.value.trim()) say(); else { input.value = ''; input.blur(); } }   // 空着按回车：回去走路，框还开着
    else if (e.key === 'Escape') { e.preventDefault(); sfx('close'); show(false); }
    else if (e.key === 'Tab') { e.preventDefault(); sfx('tab'); pick(room === 'all' ? 'town' : 'all'); }                     // Tab：换频道
  });
  input.addEventListener('keyup', (e) => { if (e.code === 'KeyY') swallow = false; });
  input.addEventListener('input', () => { if (later) { clearTimeout(later); later = null; } if (note.dataset.code !== 'too_fast') say.note(''); count(); });
  bindKey('KeyY', (e) => {
    if (isOpen() || !ready()) return false;               // 开着背包、正在钓鱼：不抢；聊天还没开：当没按
    if (e.repeat) return true;
    swallow = true;
    show(true);
    return true;
  });
  bindKey('Escape', () => { if (!open || isOpen()) return false; sfx('close'); show(false); return true; });
  // 点框外面：回去走路，框还开着
  window.addEventListener('pointerdown', (e) => { if (open && !box.contains(e.target) && document.activeElement === input) input.blur(); }, true);
  onPanelChange(() => { if (isOpen()) { hidePeek(); if (document.activeElement === input) input.blur(); } });

  /* ---------- 别挡着人：小人走到框底下，框就变淡 ---------- */
  function thin() {
    let on = false;
    try {
      const w = game.world, p = w.gfx.toScreen(w.player.x, w.player.y), b = box.getBoundingClientRect(), m = 18;
      on = p.x > b.left - m && p.x < b.right + m && p.y > b.top && p.y - 96 < b.bottom;   // p 是脚底，人大约 96 像素高
    } catch (e) { /* 世界还没好 */ }
    box.classList.toggle('thin', on);
  }

  draw();
  chat.begin();
  ui.chat = { ready, open: (r) => show(true, r), close: () => show(false), isOpen: () => open };
}
