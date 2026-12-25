/* 上一个住户的故事：开头剧情什么时候放、信箱、后面几封信。
   - 开头（opening.js 演）：新号第一次进来自动放一次；放完或跳过都记 story_read { id:'arrive' }，localStorage 'town.story.v1' 记看过了。
     老号绝不自动放。帮助里可以再看一遍：ui.story.replay()。
   - 信箱（面板 'mail'，ui.mail()）：一个旧木格子。上面一格是老镇长的白信封（红火漆），下面五格是上一个住户的牛皮纸信封（蓝火漆、一颗星）；
     还没到的画成虚线的影子，旁边一个小图提示要去干嘛。有新信的时候按 E、点左上角跳着的小信封，直接就是那一封。
   - 一封信（面板 'story'）：信纸铺开，一句一句出来，看完最后一句，信里夹的东西掉出来。
   条件和礼物在规则里（rules/story.js、content.js 的 STORY），这里只画。 */
import { h, openPanel, currentPanel, uiIcon, tooltip, sfx, useCss, toast } from './core.js';
import { sheet2d, reduceMotion } from './sheet2d.js';
import { letterSheet } from './letter.js';
import { playOpening } from './opening.js';

const KEY = 'town.story.v1', NEW = '新来的';
const HINTS = { hatched: ['egg'], stars: ['bell'], slime: ['slime', 'bell'], awake: ['paw', 'bell'] };       /* 要去干嘛：画出来，不写数字 */
const read = () => { try { return JSON.parse(localStorage.getItem(KEY) || 'null') || {}; } catch (e) { return {}; } };
const write = (v) => { try { localStorage.setItem(KEY, JSON.stringify(v)); } catch (e) { /* 隐私模式 */ } };

export default function register(ui, game) {
  useCss('tn-css-story', new URL('./panels-story.css', import.meta.url).href);
  const view = () => (game.state ? game.rules.storyView(game.state) : { list: [], unread: null });
  let show = null;

  // ================================================================ 开头
  const inTown = () => !!game.world && game.world.scene === 'town';
  const fresh = (s) => !!s && s.name === NEW && !(s.xp > 0) && !view().list.some((c) => c.id === 'arrive' && c.read);
  const round = () => { try { const f = game.world.party.fun, v = f && f.view(); return !!v && v.phase !== 'none' && v.phase !== 'after'; } catch (e) { return false; } };
  function play(mode) {
    if (show) return show;
    let api = null;
    try {
      api = playOpening(game, { mode, onName: () => write({ v: 1, seen: 1 }), onEnd: () => {
        show = null;
        if (mode !== 'replay') { write({ v: 1, seen: 1 }); try { Promise.resolve(game.act({ type: 'story_read', id: 'arrive', quiet: true })).catch(() => {}); } catch (e) { /* 下次进来再记 */ } }
        for (const fn of ended.splice(0)) try { fn(); } catch (e) { console.warn(e); }
        game.emit('story_end', mode);
      } });
    } catch (e) { console.warn('[ui] 开头没放成：' + (e && e.message)); document.documentElement.classList.remove('tn-story-on'); }
    show = api; return api;
  }
  const ended = [];
  ui.story = {
    /** 正在放开头 */
    playing: () => !!show,
    /** 放完再叫（没在放就马上叫） */
    after(fn) { if (show) ended.push(fn); else fn(); },
    /** 再看一遍开头：不问名字，不改存档。在野外、屋里、打怪、敲钟玩一局的时候不放，返回 false */
    replay() {
      if (show || !inTown() || round() || document.querySelector('.tn-b-fishing')) { toast('回到镇上，手头没事的时候再看', 'info'); return false; }
      if (currentPanel()) ui.close();
      if (!play('replay')) return false;
      /* 有人敲钟开局了：马上收，别让他错过 */
      const w = setInterval(() => { if (!show) clearInterval(w); else if (round()) show.end(); }, 500);
      return true;
    },
    show: () => show,
    end() { if (show) show.end(); },
  };
  if (fresh(game.state) && inTown()) play(read().seen ? 'name' : 'first');

  // ================================================================ 图：一帧画成一张小画布
  function pic(frame, cls, o = {}) {
    const cv = h('canvas', { width: 1, height: 1, class: ['tn-m-pic', cls], 'aria-hidden': 'true' });
    sheet2d(o.sheet || 'story').then((S) => { const r = S.frames[frame]; if (!S.ok || !r) return; cv.width = r.w; cv.height = r.h; cv.style.setProperty('--w', r.w); cv.style.setProperty('--h', r.h); const g = cv.getContext('2d'); g.imageSmoothingEnabled = false; S.draw(g, frame, 0, 0); });
    return cv;
  }

  // ================================================================ 信箱
  const at = (x, y, w, hh) => ({ left: 'calc(' + x + ' * var(--u))', top: 'calc(' + y + ' * var(--u))', width: 'calc(' + w + ' * var(--u))', height: 'calc(' + hh + ' * var(--u))' });
  function rack(body) {
    const v = view(), list = v.list;
    const mayor = h('button', { type: 'button', class: 'tn-m-env mayor', style: at(20, 16, 58, 48), dataset: { key: 'mayor' }, 'aria-label': '老镇长的信' }, pic('env_mayor'));
    mayor.addEventListener('click', () => ui.open('letter')); tooltip(mayor, '老镇长的信');
    const cells = list.map((c, i) => {
      const x = 10 + i * 58, isNew = c.id === v.unread, st = at(x, 82, 52, 60);
      if (!c.open) {
        const el = h('div', { class: 'tn-m-env ghost', style: st, tabindex: '0', role: 'img', 'aria-label': '还没到的信' }, pic('env_ghost'), h('span', { class: 'tn-m-hint' }, (HINTS[c.id] || []).map((k) => pic('hint_' + k))));
        return el;
      }
      const b = h('button', { type: 'button', class: ['tn-m-env', c.read || c.id === 'arrive' ? 'read' : 'new', isNew && 'jump'], style: st, dataset: { key: 'mail:' + c.id }, 'aria-label': c.read || c.id === 'arrive' ? '看过的信，再看一遍' : '新到的信' }, pic(c.read || c.id === 'arrive' ? 'env_open' : 'env_star'));
      b.addEventListener('click', () => ui.open('story', { id: c.id })); tooltip(b, c.read || c.id === 'arrive' ? '再看一遍' : '拆开'); return b;
    });
    body.appendChild(h('div', { class: 'tn-m-rack' }, pic('rack', 'tn-m-bg'),
      h('span', { class: 'tn-m-tag', style: { left: 'calc(84 * var(--u))', top: 'calc(35 * var(--u))' } }, '老镇长'),
      (ui.post && ui.post.shelf()) || [   /* 邻居塞的字条；一张也没有就摆着这几样 */
      h('span', { class: 'tn-m-still', style: at(140, 41, 50, 24) }, pic('books')), h('span', { class: 'tn-m-still', style: at(204, 25, 20, 40) }, pic('candle')), h('span', { class: 'tn-m-still', style: at(238, 19, 44, 46) }, pic('quill'))],
      mayor, cells, h('span', { class: 'tn-m-tag two' }, '上一个住这儿的人')));
  }
  ui.registerPanel('mail', () => openPanel({ name: 'mail', title: '信箱', icon: 'pix:letter', width: 322, live: true, coins: false, cls: 'tn-m-panel', render: rack }));
  /** 信箱：有没看过的信就直接拆开那一封，再是邻居塞的字条，都看过了就看格子 */
  ui.mailNew = () => { try { return !!(view().unread || (ui.post && ui.post.unread())); } catch (e) { return false; } };
  ui.mail = () => { const u = view().unread; return u ? ui.open('story', { id: u }) : ui.post && ui.post.unread() ? ui.post.open() : ui.open('mail'); };

  // ================================================================ 一封信
  function letter(p = {}) {
    const v = view(), can = v.list.filter((c) => c.open), id = can.some((c) => c.id === p.id) ? p.id : (v.unread || 'arrive'), i = can.findIndex((c) => c.id === id), old = can[i] ? can[i].read || id === 'arrive' : true;
    let L = null, timer = 0, gone = false, taken = false;
    const gift = h('div', { class: 'tn-m-gift', hidden: true, role: 'status' });
    function finish() {
      if (taken || old) return; taken = true;
      Promise.resolve(game.act({ type: 'story_read', id, quiet: true })).then((r) => {
        if (gone || !r || !r.ok) return;
        const ev = r.events || [], c = ev.find((e) => e.type === 'coins'), e = ev.find((x) => x.type === 'egg_gain');
        if (!c && !e) return;
        gift.textContent = '';
        if (c) gift.append(h('span', { class: 'tn-m-drop' }, uiIcon('coin'), uiIcon('coin'), uiIcon('coin')), h('b', { class: 'tn-num' }, '+' + (can[i].gift && can[i].gift.coins || c.n || '')));
        if (e) gift.append(h('span', { class: 'tn-m-drop egg' }, pic('egg_' + e.kind + '_0', '', { sheet: 'pets' })), h('b', null, e.queued ? '蛋，在窝边排着' : '蛋，放进窝里了'));
        gift.hidden = false; sfx(c ? 'coin' : 'unwrap'); if (!c) return; setTimeout(() => sfx('coin'), 130);
      }).catch(() => {});
    }
    function beat() { if (gone) return; if (!L.next()) { finish(); return; } sfx(L.shown > 1 ? 'pencil' : 'paper'); timer = setTimeout(beat, L.done ? 900 : 1500); }
    const all = () => { if (L.done) { finish(); return; } clearTimeout(timer); L.all(); timer = setTimeout(finish, 500); };
    const nav = (d) => { const to = can[i + d], b = h('button', { type: 'button', class: ['tn-m-nav', d < 0 ? 'l' : 'r'], hidden: !to, 'aria-label': d < 0 ? '上一封' : '下一封' }, uiIcon(d < 0 ? 'arrow_l' : 'arrow_r')); if (to) b.addEventListener('click', () => { sfx('paper'); ui.open('story', { id: to.id }); }); return b; };
    const panel = openPanel({ name: 'story', title: '一封旧信', width: 304, coins: false, cls: 'tn-m-letter', onClose: () => { gone = true; clearTimeout(timer); if (L) { const d = L.done; L.stop(); if (d) finish(); } }, render(body) {
      L = letterSheet(game, id); const box = h('div', { class: 'tn-m-sheet' }, L.el, gift, nav(-1), nav(1)); box.addEventListener('click', (e) => { if (!e.target.closest('button')) all(); }); body.appendChild(box);
      const back = h('button', { type: 'button', class: 'tn-m-back', 'aria-label': '回到信箱' }, pic('env_s')); tooltip(back, '信箱'); back.addEventListener('click', () => ui.open('mail')); box.appendChild(back);
    } });
    if (old || reduceMotion()) { L.all(); if (!old) timer = setTimeout(finish, 600); } else timer = setTimeout(beat, 350);
    return panel;
  }
  ui.registerPanel('story', letter);

  // ================================================================ 左上那一排里会跳的小信封
  const badge = h('button', { type: 'button', class: 'tn-w-mini tn-m-badge', 'aria-label': '信箱里有新的信', hidden: true }, pic('env_s'));
  badge.addEventListener('click', (e) => { if (e.detail) badge.blur(); ui.mail(); }); tooltip(badge, '有一封信');
  let told = null, first = true;
  function look() {
    const row = document.querySelector('.tn-v-leftrow'); if (row && badge.parentNode !== row) row.appendChild(badge);
    if (!game.state) return; const u = view().unread; badge.hidden = !u;
    if (u && u !== told && !first) ui.story.after(() => { if (view().unread !== u) return; sfx('paper'); toast('信箱里来了一封信', 'good'); });
    told = u; first = false;
  }
  game.on('state', look); Promise.resolve(ui.ready).then(look); look();
}
