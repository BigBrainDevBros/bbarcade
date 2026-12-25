/* 村庄成长的界面（除了工程面板 project.js）：
   - 左上角日子那一行：今天有活动就多一个小图标，点开是一张画、一句话（面板 fest；流星夜在这儿许愿，有观星台的看得到七天的）；
   - 集市棚换东西（面板 swap）：三张卡，左边给出去，右边拿回来；
   - 修好一项：顶上一条横幅，房子 + 新的等级牌（烟花在 world/village.js 放）；
   - 地名牌、留言板上的等级牌：ui.villageBadge(town)、ui.villageRow()。
   另外给别的文件用：building(key, how, w, h) 一座工程的小图，挑一个放得下的整数倍。 */
import { h, uiRoot, openPanel, uiIcon, itemIcon, propIcon, vilIcon, frameSize, button, tooltip, useCss, loadSheets, sfx, num, itemName, currentPanel, emptyState, isOpen, px } from './core.js';
import { UPGRADE, EVENTS } from '../data/village.js';

const OLD = { clock_tower: 'clock_tower', fountain: 'fountain_0', boat: 'boat' };
const MOVES = { fountain2: '_f0', boat2: '_f0', clock2: '_f0' };
/** 一座工程的画。how：'done' 整座 | 0..1 修到几成（搭着架子的样子） | 'shadow' 剪影；w、h 最多占多大（CSS 像素） */
export function building(key, how, w, hh) {
  const old = OLD[key];
  const frame = old ? (key === 'clock_tower' && typeof how === 'number' ? (how < 0.5 ? 'clock_tower_site' : old) : old) : 'v_' + key + (typeof how === 'number' ? (how >= 0.5 ? '_1' : '_0') : MOVES[key] || '');
  const f = frameSize(old ? 'props' : 'village', frame) || { w: 60, h: 60 }, s = Math.max(1, Math.min(px() + 1, Math.floor(Math.min(w / f.w, hh / f.h))));
  const el = old ? propIcon(frame, s) : vilIcon(frame, s);
  if (how === 'shadow') el.classList.add('tn-g-shadow');
  return el;
}
/** 修好的工程里，被翻修顶掉的不再单独画 */
export const standing = (done) => done.filter((k) => !Object.entries(UPGRADE).some(([n, o]) => o === k && done.includes(n)));

export default function register(ui, game) {
  useCss('tn-village-css', new URL('./panels-village.css', import.meta.url).href);
  const R = game.rules, C = game.content;
  const view = () => { try { return game.state ? R.villageView(game.state, game.now()) : null; } catch (e) { return null; } };
  const plate = (lv, s) => vilIcon('v_lv_' + lv, s);

  // ------------------------------------------------------------ 等级牌
  ui.villageBadge = (town) => {
    let lv = 1; try { lv = town && town !== game.state.town ? game.world.village.level(town) : R.villageLevel(game.state); } catch (e) { lv = 1; }
    const el = h('span', { class: 'tn-g-plate', role: 'img', 'aria-label': '村庄 ' + lv + ' 级' }, plate(lv, 1)); return el;
  };
  ui.villageRow = () => {
    const v = view(); if (!v) return h('span');
    const e = v.event, row = h('div', { class: 'tn-card tn-g-row' }, h('button', { type: 'button', class: 'tn-g-rowb', 'aria-label': '村庄 ' + v.level + ' 级，看小镇工程', onclick: () => { sfx('click'); ui.open('project'); } }, plate(v.level, px() - 1), h('b', null, '村庄 ' + v.level + ' 级')));
    row.append(h('span', { class: 'tn-gap' }));
    if (e) row.append(h('button', { type: 'button', class: ['tn-g-rowb', 'ev', e.on && 'on'], 'aria-label': '今天：' + e.name, onclick: () => { sfx('click'); ui.open('fest'); } }, vilIcon('v_ic_' + e.kind, px() - 1), h('b', null, '今天 · ' + e.name)));
    return row;
  };

  // ------------------------------------------------------------ 左上角的小图标
  const evB = h('button', { type: 'button', class: 'tn-v-themeb tn-g-evb', 'aria-label': '今天的活动' }); evB.hidden = true;
  evB.addEventListener('click', () => { sfx('click'); if (currentPanel() && currentPanel().name === 'fest') ui.close(); else ui.open('fest'); });
  tooltip(evB, () => { const v = view(); return v && v.event ? '今天 · ' + v.event.name + (v.event.on ? '（正在进行）' : '') : ''; });
  let evSig = '';
  function drawEv() {
    if (!evB.parentNode) { const at = uiRoot().querySelector('.tn-st-date'); if (!at) return; at.insertBefore(evB, at.querySelector('.tn-v-themeb')); }
    const v = view(), e = v && v.event, sig = e ? e.kind + e.on + (v.wish > 0) : ''; if (sig === evSig) return; evSig = sig;
    evB.hidden = !e; evB.textContent = ''; if (!e) return;
    evB.append(vilIcon('v_ic_' + e.kind)); evB.classList.toggle('on', e.on); evB.classList.toggle('wish', v.wish > 0);
  }
  drawEv(); setInterval(drawEv, 1000); game.on('state', drawEv);

  // ------------------------------------------------------------ 活动：一张画、一句话
  const DAY = '一二三四五六日';
  ui.registerPanel('fest', () => openPanel({ name: 'fest', title: '小镇活动', icon: 'pix:horn', width: 216, coins: false, live: true, cls: 'tn-g-fest', render(body) {
    const v = view(); if (!v) return;
    const e = v.event;
    if (e) {
      const D = C.ITEMS, pic = h('div', { class: ['tn-g-scene', e.on && 'on'] }, vilIcon('v_ev_' + e.kind, px()));
      body.append(pic, h('div', { class: 'tn-g-cap' }, vilIcon('v_ic_' + e.kind), h('b', { class: 'tn-g-title' }, e.name), e.on ? h('span', { class: 'tn-badge' }, '现在') : null), h('p', { class: 'tn-g-say' }, e.say));
      if (e.kind === 'meteor' && e.on) body.append(button({ label: v.wish > 0 ? '许个愿' : '今晚许过了', icon: 'star', disabled: !(v.wish > 0), class: 'tn-g-wish', onClick: async () => {
        const r = await game.act({ type: 'wish' }); const got = r && r.ok && r.events.find((x) => x.type === 'wish'); if (got) { sfx('crown'); ui.toast('流星掉下来：' + ((D[got.id] || {}).name || got.id) + ' ×' + got.n, 'good'); } } }));
    } else {
      // 没活动的日子也有张画：下一场是什么、哪天来
      const n = (v.week || []).findIndex((k, i) => i && k), k = n > 0 ? v.week[n] : null;
      body.append(k ? h('div', { class: 'tn-g-scene soon' }, vilIcon('v_ev_' + k, px())) : emptyState('今天镇上安安静静的', 'pix:horn'));
      if (k) body.append(h('div', { class: 'tn-g-cap' }, vilIcon('v_ic_' + k), h('b', { class: 'tn-g-title' }, EVENTS[k].name), h('span', { class: 'tn-badge' }, n === 1 ? '明天' : n + ' 天后')), h('p', { class: 'tn-g-say' }, '今天镇上安安静静的'));
    }
    // 还没有观星台：哪天来不知道，来的会是哪几样先摆在这
    if (!e && !v.week) body.append(h('div', { class: 'tn-g-may' }, Object.keys(EVENTS).map((k) => h('div', { class: 'tn-inset tn-g-day' }, vilIcon('v_ic_' + k), h('small', null, EVENTS[k].name)))));
    if (v.week) {
      const T = R.time || R, d0 = T.seasonDay(game.now());
      body.append(h('div', { class: 'tn-g-week' }, v.week.map((k, i) => { const c = h('div', { class: ['tn-inset', 'tn-g-day', !i && 'now'] }, h('small', null, '周' + DAY[(d0 + i) % 7]), k ? vilIcon('v_ic_' + k) : h('i')); if (k) tooltip(c, EVENTS[k].name); return c; })));
    }
  } }));

  // ------------------------------------------------------------ 集市棚
  let busy = false;
  ui.registerPanel('swap', () => openPanel({ name: 'swap', title: '集市棚', icon: 'market', width: 164, coins: false, live: true, cls: 'tn-g-swap', render(body) {
    const v = view(), l = v && v.swaps; if (!l) return;
    const side = ([id, n], short) => { const el = h('div', { class: ['tn-inset', 'tn-g-ware', short && 'short'] }, itemIcon(id), h('b', { class: 'tn-num' }, String(n))); tooltip(el, itemName(id) + ' ×' + n); return el; };
    for (const o of l) {
      const have = (game.state.inv || {})[o.give[0]] || 0;
      body.append(h('div', { class: ['tn-card', 'tn-g-deal', o.done && 'done'] },
        h('div', { class: 'tn-g-wares' }, side(o.give, !o.done && !o.can), h('span', { class: 'tn-g-arrow' }, uiIcon('arrow_r')), side(o.get)),
        o.done ? h('span', { class: 'tn-g-ok' }, uiIcon('check')) : h('div', { class: 'tn-g-act' }, button({ label: '换', small: true, disabled: !o.can || busy, onClick: async () => { busy = true; const r = await game.act({ type: 'swap', i: o.i }); busy = false; if (r && r.ok) { sfx('coin'); ui.toast('换到 ' + itemName(o.get[0]) + ' ×' + o.get[1], 'good'); } const p = currentPanel(); if (p && p.name === 'swap') p.rerender(); } }), h('small', { class: ['tn-num', o.can ? '' : 'tn-bad'] }, '有 ' + num(have)))));
    }
    body.append(h('p', { class: 'tn-hint-line tn-g-foot' }, uiIcon('clock'), '每样一天换一次，凌晨 4 点换新的'));
  } }));

  // ------------------------------------------------------------ 修好一项：横幅
  let ban = null, banT = 0;
  function cheer(e) {
    const def = C.PROJECTS.find((p) => p.key === e.key) || {}, lv = e.level || R.villageLevel(game.state);
    if (ban) ban.remove(); clearTimeout(banT);
    ban = h('div', { class: 'tn-g-ban', role: 'status' }, h('div', { class: 'tn-g-banpic' }, building(e.key, 'done', 220, 150), h('span', { class: 'tn-g-banlv' }, plate(lv, px() + 1))),
      h('div', { class: 'tn-card tn-g-bant' }, h('b', null, (e.name || '工程') + '修好了 · 村庄 ' + lv + ' 级'), h('span', null, '全镇：' + (def.perk || ''))));
    uiRoot().appendChild(ban); banT = setTimeout(() => { ban.classList.add('out'); banT = setTimeout(() => { if (ban) ban.remove(); ban = null; }, 300); }, 6500);
  }
  /* 离线时一口气修好了几项：只说最后那一项。开着面板先等一等，免得压在上面 */
  game.on('events', (l) => { const d = (Array.isArray(l) ? l : []).filter((e) => e && e.type === 'project_done'); if (!d.length) return; const e = d[d.length - 1]; let n = 0; const go = () => { if (isOpen() && currentPanel() && currentPanel().name !== 'project' && n++ < 60) return void setTimeout(go, 500); loadSheets().then(() => cheer(e)); }; go(); });
}
