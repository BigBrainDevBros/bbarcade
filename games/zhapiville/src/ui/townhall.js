/* 小镇管理（面板名 townhall）：一张大图、四个页签、一张卡片，就一层。
   - 大图（townmap.js 画）：中心镇、街、下一条街的蓝图；拖着走，点什么，下面的卡片就说什么；
   - 房子：谁住哪儿；点到自己家，卡片上换栅栏、开关院门，马上就换，不花钱。别人家谁也动不了，村长也不行；
   - 住宅区：街名、风景、排法；公共空间：公共地上摆什么；扩建：住了几户、下一条街什么样。
   这三页谁都看得见，只有村长动得了。村长改的先只在这张图上变（draft），按「定下来」才全镇一起换。
   从哪儿进：小镇那一页的标签、菜单里那一格，或者走到镇公所按动作键（ui.open('townhall')）。存取在 net/townplan.js。 */
import { h, openPanel, button, tooltip, useCss, sfx, toast, avatar, agoText, errText, currentPanel, uiIcon, px, uiRoot } from './core.js';
import { sheet2d } from './sheet2d.js';
import { textField } from './social.js';
import { visit } from './folk.js';
import { drawTown, hits, widthOf, blockX, skinOf, BW, BH } from './townmap.js';
import { mergePlan, trimPatch, townInfo, livedIn, STREET_NAME_MAX } from '../net/townplan.js';
import { FENCES, cleanYard } from '../data/yards.js';
import { DECOR, SPOTS, defaultPlan, decorAt } from '../data/townplan.js';
import { LOOKS } from '../data/looks.js';
import { KINDS } from '../data/districts.js';
import { LAYOUTS, STREET_MAX, DEFAULT_LAYOUT, streetOf, streetName, streetLook, streetLookOf, layoutOf, homeLabel, homesIn } from '../data/homes.js';
import { lodging } from '../rules/deed.js';

const TABS = [['home', '房子', 'ic_house'], ['area', '住宅区', 'ic_street'], ['public', '公共空间', 'ic_park'], ['grow', '扩建', 'ic_build']];
const LIT = { home: null, area: 'home', public: 'public', grow: null };
const nameOf = (l, id) => (l.find((x) => x.id === id) || l[0]).name;
const calm = () => !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);

export default function register(ui, game) {
  useCss('tn-townhall-css', new URL('./panels-townhall.css', import.meta.url).href);
  const TP = () => (game.backend && game.backend.townplan) || null;
  const real = () => (TP() ? TP().plan() : defaultPlan());
  let draft = null, tab = 'home', sel = { home: null, area: 1, public: SPOTS[0].id }, people = null, scroll = null;       // 改到一半关了面板，下次接着改

  /** hall 图集里的一张；k = 一个美术像素放成几个屏幕像素（默认跟着 --px） */
  function pic(frame, cls, k) {
    const cv = h('canvas', { width: 1, height: 1, class: ['tn-th-pic', cls], 'aria-hidden': 'true' }); if (k) cv.style.setProperty('--k', k);
    sheet2d('hall').then((S) => { const r = S.frames[frame]; if (!S.ok || !r) return; cv.width = r.w; cv.height = r.h; cv.style.setProperty('--w', r.w); cv.style.setProperty('--h', r.h); S.draw(cv.getContext('2d'), frame, 0, 0); });
    return cv;
  }
  const can = () => !!(TP() && TP().canEdit());
  const cur = () => mergePlan(real(), can() ? draft : null);
  const edit = (patch) => {
    const d = draft || {}, st = { ...d.streets };
    for (const [s, v] of Object.entries(patch.streets || {})) st[s] = { ...st[s], ...v };
    draft = trimPatch(real(), { ...d, ...patch, streets: st, public: { ...d.public, ...patch.public } });
  };

  // ================================================================ 一行字：谁上一次改了什么
  function what(q, plan) {
    const out = [], st = (s) => (plan.streets[s] && plan.streets[s].name) || '第 ' + s + ' 条街'; for (const [s, v] of Object.entries(q.streets || {})) { if (v.look !== undefined) out.push(st(s) + '换成' + LOOKS[streetLookOf(plan, +s)].name); if (v.layout !== undefined) out.push(st(s) + '改成' + LAYOUTS[layoutOf(plan, +s)].name); if (v.name !== undefined) out.push('第 ' + s + ' 条街叫' + streetName(plan, +s)); }
    for (const id of Object.keys(q.public || {})) { const p = SPOTS.find((x) => x.id === id); if (p) out.push(p.name + '摆上' + nameOf(DECOR, decorAt(plan, id))); }
    if (q.open !== undefined) out.push(q.open > 0 ? '新街提前开了' : '新街先不开');
    return out.length > 1 ? out[0] + ' 等 ' + out.length + ' 处' : out[0] || '';
  }

  ui.registerPanel('townhall', (params) => {
    if (params && params.tab && TABS.some((t) => t[0] === params.tab)) tab = params.tab;
    let gone = false, saving = false, typing = null, S = null, sig = '', cv = null, view = null, yard0 = JSON.stringify(cleanYard(game.state.plot && game.state.plot.yard));
    const mine = () => (lodging(game.state) ? null : game.state.slot);
    if (sel.home === null) sel.home = mine() === null ? 0 : mine();
    const state = () => JSON.stringify([real(), TP() && TP().status, TP() && TP().last(), can()]);
    const offs = [TP() && TP().on(() => sync()), game.backend.mayor && game.backend.mayor.onChange(() => sync()), game.backend.on && game.backend.on('state', () => yardSync())];
    const panel = openPanel({ name: 'townhall', title: '小镇管理', icon: 'pix:hall', width: 306, coins: false, cls: 'tn-th-panel', render, onClose: () => { gone = true; clearInterval(beat); for (const f of offs) if (typeof f === 'function') f(); } });
    sheet2d('hall').then((s) => { S = s; paint(); });
    const beat = setInterval(load, 20000); load(); if (TP()) TP().pull();
    return panel;

    function sync() { if (gone) return; const s = state(); if (s === sig) return; if (draft) draft = trimPatch(real(), draft); if (!typing) panel.rerender(); }
    function yardSync() { const y = JSON.stringify(cleanYard(game.state.plot && game.state.plot.yard)); if (y !== yard0 && !gone) { yard0 = y; if (!typing) panel.rerender(); } }
    async function load() {
      let l = null; try { l = await game.backend.town.members(); } catch (e) { l = null; } if (gone || !l) return;
      const was = JSON.stringify(brief(folk())); people = l; if (was !== JSON.stringify(brief(folk())) && !typing) panel.rerender();
    }
    function brief(l) { return l.map((m) => [m.uid, m.name, m.slot, !!m.online, m.plot && m.plot.yard]); }
    /** 镇上的人：名单（有样子、有院子）+ 世界那边知道的 */
    function folk() {
      const by = new Map(), w = game.world && game.world.townState ? game.world.townState() : null, slot = mine();
      for (const m of [...((w && w.members) || (game.world && game.world.members) || []), ...(people || [])]) if (m && m.uid !== game.state.uid && Number.isInteger(m.slot)) by.set(m.uid, { ...by.get(m.uid), ...m });
      if (slot !== null) by.set(game.state.uid, { uid: game.state.uid, name: game.state.name, look: game.state.look, slot, online: true, plot: game.state.plot, me: true });
      return [...by.values()];
    }
    function info() { return townInfo(game, folk(), cur()); }

    // ============================================================ 画
    function paint() {
      if (!S || !S.ok || !cv) return; const T = info(), homes = new Map(T.members.map((m) => [m.slot, { yard: m.plot && m.plot.yard ? cleanYard(m.plot.yard) : null }]));
      drawTown(cv, S, { streets: T.streets, plan: T.plan, homes, me: mine(), lit: LIT[tab], signs: tab === 'home' || tab === 'grow', spot: sel.public });
    }
    function render(body) {
      sig = state(); typing = null; const T = info();
      if (sel.area > Math.min(STREET_MAX, T.streets + 1)) sel.area = Math.min(1, T.streets);
      body.append(map(T), bar(T), h('div', { class: 'tn-card tn-th-card', dataset: { tab } }, { home, area, public: spot, grow }[tab](T)));
      paint();
    }
    /** 选中的那几样在图上的 id */
    function picked(o) { return tab === 'home' ? o.slot === sel.home : tab === 'area' ? o.s === sel.area : tab === 'public' ? o.spot === sel.public : true; }

    // ------------------------------------------------------------ 大图
    function map(T) {
      const u = px(), W = widthOf(T.streets); cv = h('canvas', { class: 'tn-th-map', width: W, height: BH, 'aria-hidden': 'true' }); cv.style.width = W * u + 'px';
      const strip = h('div', { class: 'tn-th-strip', style: { width: W * u + 'px' } }, cv), by = new Map(T.members.map((m) => [m.slot, m]));
      for (let s = 0; s <= Math.min(STREET_MAX, T.streets + 1); s++) { const t = h('span', { class: ['tn-th-name', s > T.streets && 'next'] }, streetName(T.plan, s)); t.style.left = 'calc(' + (blockX(T.streets, s) + BW / 2) + ' * var(--u))'; strip.append(t); }
      for (const o of hits(tab, T)) {
        const who = o.slot === undefined ? null : by.get(o.slot), on = picked(o);
        const label = o.slot !== undefined ? homeLabel(o.slot, T.plan) + (who ? ' · ' + who.name : ' · 空着') : o.spot ? SPOTS.find((x) => x.id === o.spot).name + ' · ' + nameOf(DECOR, decorAt(T.plan, o.spot)) : streetName(T.plan, o.s) + (o.s > T.streets ? ' · 还没修' : '');
        const b = h('button', { type: 'button', class: ['tn-th-hit', tab, on && 'on'], 'aria-label': label, 'aria-pressed': on ? 'true' : 'false', dataset: { key: 'm:' + o.id } });
        for (const [k, v] of [['left', o.x], ['top', o.y], ['width', o.w], ['height', o.h]]) b.style[k] = 'calc(' + v + ' * var(--u))';
        if (tab === 'home' || tab === 'public') tooltip(b, label);
        b.addEventListener('click', (e) => { if (dragged) { e.preventDefault(); return; } sfx('click'); if (tab === 'home') sel.home = o.slot; else if (tab === 'area') sel.area = o.s; else if (tab === 'public') sel.public = o.spot; panel.rerender(); });
        strip.append(b);
      }
      view = h('div', { class: 'tn-th-view' }, strip);
      const max = () => W * u - view.clientWidth, go = (x) => { view.scrollLeft = Math.max(0, Math.min(max(), Math.round(x))); };
      const arrow = (dir) => { const b = h('button', { type: 'button', class: ['tn-th-arrow', dir < 0 ? 'l' : 'r'], 'aria-label': dir < 0 ? '往西看' : '往东看' }, uiIcon(dir < 0 ? 'arrow_l' : 'arrow_r')); b.addEventListener('click', () => { sfx('tab'); view.scrollTo({ left: Math.max(0, Math.min(max(), view.scrollLeft + dir * BW * u)), behavior: calm() ? 'auto' : 'smooth' }); }); return b; };
      const L = arrow(-1), R = arrow(1), edges = () => { L.hidden = view.scrollLeft < 2; R.hidden = view.scrollLeft > max() - 2; scroll = view.scrollLeft; };
      view.addEventListener('scroll', edges, { passive: true });
      view.addEventListener('wheel', (e) => { if (max() < 2) return; e.preventDefault(); go(view.scrollLeft + (Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.deltaY)); }, { passive: false });
      let from = null, dragged = false;                                   // 按住拖着看；拖过了，松手那一下就不算点
      view.addEventListener('pointerdown', (e) => { dragged = false; if (e.button || e.pointerType === 'touch') return; from = { x: e.clientX, s: view.scrollLeft }; });
      const move = (e) => { if (!from) return; if (gone || !(e.buttons & 1)) { from = null; return; } const d = e.clientX - from.x; if (Math.abs(d) > 4) dragged = true; if (dragged) go(from.s - d); };
      view.addEventListener('pointermove', move); view.addEventListener('pointerleave', () => { from = null; }); view.addEventListener('pointerup', () => { from = null; });
      const legend = h('div', { class: 'tn-th-legend' }, Object.entries(KINDS).map(([k, v]) => h('span', { class: [LIT[tab] && LIT[tab] !== k && 'dim'] }, h('i', { style: { background: v.color, 'border-color': v.ink } }), v.name.slice(0, 2))));
      const seat = scroll; requestAnimationFrame(() => {
        if (gone || !view.isConnected) return; const s = tab === 'home' ? streetOf(sel.home) : tab === 'area' ? sel.area : tab === 'grow' ? T.streets + 1 : null, x = s === null ? null : blockX(T.streets, Math.min(s, STREET_MAX)) * u, w = view.clientWidth;
        if (seat !== null) go(seat); if (x !== null && (x < view.scrollLeft - 14 * u || x + BW * u > view.scrollLeft + w + 14 * u)) go(x + BW * u / 2 - w / 2); edges();
      });
      return h('div', { class: 'tn-th-frame' }, view, L, R, legend);
    }

    // ------------------------------------------------------------ 页签；右边是「定下来」或者上一次谁改了什么
    function bar(T) {
      const row = h('div', { class: 'tn-tabs tn-th-tabs', role: 'tablist' }, TABS.map(([id, label, ic]) => {
        const b = h('button', { type: 'button', role: 'tab', class: ['tn-tab', id === tab && 'on'], 'aria-selected': id === tab ? 'true' : 'false', dataset: { key: 'tab:' + id } }, pic(ic, '', 'calc(var(--px) - 1)'), h('span', null, label));
        b.addEventListener('click', () => { if (id === tab) return; sfx('tab'); tab = id; panel.rerender(); }); return b;
      }));
      const side = h('div', { class: 'tn-th-side' });
      if (draft && can()) {
        const no = button({ label: '算了', small: true, kind: 'plain', onClick: () => { draft = null; panel.rerender(); } }), ok = button({ label: '定下来', small: true, class: 'tn-th-ok', onClick: () => save(ok) });
        ok.prepend(pic('ic_stamp', '', 'calc(var(--px) - 1)')); ok.dataset.key = 'save'; no.dataset.key = 'undo'; ok.disabled = saving; side.append(no, ok);
      } else {
        const l = TP() && TP().last(), t = l && what(l.patch, real());
        if (t) { const e = h('span', { class: 'tn-th-log' }, h('b', null, l.name), ' ' + t + ' · ' + agoText(l.at, game.now())); tooltip(e, l.name + ' ' + t); side.append(e); }
      }
      return h('div', { class: 'tn-th-bar' }, row, side);
    }
    async function save(ok) {
      if (saving || !draft) return; saving = true; if (ok) ok.disabled = true;
      const r = await TP().save(draft); saving = false;
      if (r.ok) { draft = null; sfx('plank'); if (!gone) { panel.rerender(); stamp(); } return; }
      sfx('bad'); toast(errText(r), 'bad'); if (gone) return; if (draft) draft = trimPatch(real(), draft); panel.rerender();
    }
    /** 啪地盖一个红印 */
    function stamp() { const f = panel.body.querySelector('.tn-th-frame'); if (!f) return; const s = pic('seal', 'seal', 'calc(var(--px) + 1)'); f.append(s); setTimeout(() => s.remove(), 1500); }

    // ------------------------------------------------------------ 房子
    /** 这一户的样子：真的那座房子（assets/looks 里那张皮）、门前一整排栅栏。自己换栅栏，这儿跟着变 */
    function scene(k, sk, y, free) {
      const VW = 84, VH = 60, c = h('canvas', { width: VW, height: VH, class: 'tn-th-scene', 'aria-hidden': 'true' }), g = c.getContext('2d'), G = LOOKS[k].ground; g.imageSmoothingEnabled = false;
      g.fillStyle = '#BFE4F2'; g.fillRect(0, 0, VW, 14); g.fillStyle = '#DDF2F0'; g.fillRect(0, 14, VW, 8); g.fillStyle = G.forest; for (let x = 0; x < VW; x++) g.fillRect(x, 19 - Math.round(2 * Math.sin(x * .45) + 1.6 * Math.sin(x * .17 + k)), 1, 12);
      g.fillStyle = G.grass; g.fillRect(0, 24, VW, VH - 24); g.fillStyle = 'rgba(43,34,40,.10)'; for (let i = 0; i < 46; i++) g.fillRect((i * 37) % VW, 26 + (i * 23) % 34, 2, 1); g.fillStyle = 'rgba(255,255,255,.22)'; for (let i = 0; i < 40; i++) g.fillRect((i * 53 + 7) % VW, 25 + (i * 29) % 35, 1, 1);
      g.fillStyle = G.dirt; g.fillRect(36, 48, 12, 12);
      Promise.all([sheet2d('looks/' + k), sheet2d('hall')]).then(([L, H]) => {
        for (const [f, x, by] of [['tree_oak_a~' + k, -8, 42], ['tree_pine~' + k, 62, 42]]) { const r = L.frames[f]; if (r) L.draw(g, f, x, by - r.h); }
        g.fillStyle = 'rgba(43,34,40,.22)'; g.fillRect(21, 50, 43, 2); L.draw(g, 'house_' + sk.skin + (sk.side ? '_' + sk.side : '') + '~' + k, 18, -4); H.draw(g, 'front_' + y.fence + '_' + (y.shut ? 'shut' : 'open'), 0, 43); if (free) H.draw(g, 'pin_free', 66, 34);
      });
      return c;
    }
    function home(T) {
      const slot = sel.home, s = streetOf(slot), lay = s < 1 ? 'mix' : layoutOf(T.plan, s), k = s < 1 ? 0 : streetLookOf(T.plan, s), who = T.members.find((m) => m.slot === slot), me = who && who.me, y = cleanYard(me ? game.state.plot && game.state.plot.yard : who && who.plot && who.plot.yard);
      const id = h('div', { class: 'tn-th-who' }, h('span', { class: 'tn-th-face' }, who ? avatar(who.look) : null, h('b', { class: 'big' }, who ? who.name : '空着')), h('small', null, homeLabel(slot, T.plan), who && who.online && !me ? h('i', { class: 'tn-th-on' }) : null));
      if (me) { const g = button({ label: y.shut ? '开院门' : '关院门', title: y.shut ? '现在别人进不来' : '现在谁都能进', small: true, onClick: () => setYard({ shut: !y.shut }) }); g.dataset.key = 'gate'; id.append(g); }
      else if (who) id.append(button({ label: '去看看', small: true, onClick: () => visit(game, who) }));
      return h('div', { class: ['tn-th-row home', me && 'me'] }, scene(k, skinOf(slot, s, lay), y, !who), id, me ? h('div', { class: 'tn-th-fences' }, FENCES.map((f) => pick('f:' + f.id, f.name, y.fence === f.id, pic('yard_' + f.id + '_' + (y.shut ? 'shut' : 'open'), '', 'calc(var(--px) - 1)'), () => setYard({ fence: f.id })))) : along(T, s));
    }
    /** 这条街上都有谁：一排脸，点谁看谁家 */
    function along(T, s) {
      const l = T.members.filter((m) => streetOf(m.slot) === s).sort((a, b) => a.slot - b.slot); if (l.length < 2) return null;
      return h('div', { class: 'tn-th-faces' }, l.map((m) => pick('w:' + m.slot, m.name, m.slot === sel.home, avatar(m.look), () => { sel.home = m.slot; panel.rerender(); })));
    }
    /* 自己家：六种栅栏、一扇门。点了就换，外面院子也跟着换 */
    async function setYard(o) { const r = await game.backend.act({ type: 'yard', ...o }); if (r.ok) sfx(o.shut === undefined ? 'plank' : 'click'); else { sfx('bad'); toast(errText(r), 'bad'); } }
    /** 一张能点的小图；不能点的时候只是一张图 */
    function pick(key, label, on, img, fn, off) {
      const b = h('button', { type: 'button', class: ['tn-th-opt', on && 'on'], 'aria-label': label, 'aria-pressed': on ? 'true' : 'false', disabled: !!off, dataset: { key } }, img);
      tooltip(b, label); b.addEventListener('click', () => { if (on || b.disabled) return; sfx('click'); fn(); }); return b;
    }

    // ------------------------------------------------------------ 住宅区
    function pips(T, s, cls) { const taken = new Set(T.members.map((m) => m.slot)), first = s < 1 ? 0 : 10 + 20 * (s - 1), n = homesIn(T.plan, s); return h('div', { class: ['tn-th-pips', cls] }, Array.from({ length: n }, (_, i) => pic('pip_' + (first + i === mine() ? 'me' : taken.has(first + i) ? 'full' : 'free')))); }
    function count(T, s) { const n = T.members.filter((m) => streetOf(m.slot) === s).length; return h('span', { class: 'tn-num tn-th-n' }, n + '/' + homesIn(T.plan, s)); }
    function area(T) {
      const s = sel.area, k = s < 1 ? 0 : streetLookOf(T.plan, s), lay = layoutOf(T.plan, s), lived = livedIn(T.members, s), ed = can() && s > 0;
      const nm = h('div', { class: 'tn-th-street' }, ed ? nameField(T, s) : h('b', { class: 'big' }, streetName(T.plan, s)), h('div', { class: 'tn-th-cnt' }, pic('pip_full'), count(T, s)), pips(T, s));
      if (!ed) return h('div', { class: 'tn-th-row area look' }, pic('look_' + k, '', 'calc(var(--px) * 2)'), nm, s > 0 ? h('div', { class: 'tn-th-see' }, pic('lay_' + lay, '', 'calc(var(--px) + 1)'), h('small', null, LAYOUTS[lay].name)) : null);
      const looks = h('div', { class: 'tn-th-looks' }, LOOKS.slice(1).map((l, i) => pick('look:' + (i + 1), l.name, k === i + 1, pic('look_' + (i + 1)), () => { edit({ streets: { [s]: { look: i + 1 === streetLook(s) ? null : i + 1 } } }); panel.rerender(); })));
      const lays = h('div', { class: ['tn-th-lays', lived && 'lock'] }, Object.entries(LAYOUTS).map(([id, l]) => pick('lay:' + id, l.name + ' · ' + l.homes + ' 户' + (lived && lay !== id ? '（有人住了，不能换）' : ''), lay === id, pic('lay_' + id, '', 'calc(var(--px) - 1)'), () => { edit({ streets: { [s]: { layout: id === DEFAULT_LAYOUT ? null : id } } }); panel.rerender(); }, lived && lay !== id)));
      return h('div', { class: 'tn-th-row area' }, nm, looks, lays);
    }
    function nameField(T, s) {
      const was = streetName(T.plan, s), d = draft && draft.streets && draft.streets[s];
      const f = textField({ max: STREET_NAME_MAX, placeholder: streetName({ ...T.plan, streets: { ...T.plan.streets, [s]: { ...T.plan.streets[s], name: '' } } }, s), value: d && d.name !== undefined ? d.name || '' : (T.plan.streets[s] || {}).name || was, key: 'name', onInput: (v) => { typing = v; }, onEnter: () => f.input.blur() });
      f.input.addEventListener('blur', () => { if (typing === null || gone) return; const v = [...typing.trim()].slice(0, STREET_NAME_MAX).join(''); typing = null; edit({ streets: { [s]: { name: v && v !== f.input.placeholder ? v : null } } }); setTimeout(() => { if (!gone && currentPanel() === panel) panel.rerender(); }, 0); });
      f.classList.add('tn-th-input'); return f;
    }

    // ------------------------------------------------------------ 公共空间
    function spot(T) {
      const p = SPOTS.find((x) => x.id === sel.public), d = decorAt(T.plan, p.id), ed = can();
      const big = h('div', { class: 'tn-inset tn-th-pick' }, pic('deco_' + d, '', 'calc(var(--px) * 2)')), nm = h('div', { class: 'tn-th-who' }, h('b', { class: 'big' }, nameOf(DECOR, d)), h('small', null, p.name));
      if (!ed) return h('div', { class: 'tn-th-row spot look' }, big, nm, h('div', { class: 'tn-th-decos four' }, SPOTS.map((x) => pick('spot:' + x.id, x.name + ' · ' + nameOf(DECOR, decorAt(T.plan, x.id)), x.id === p.id, pic('deco_' + decorAt(T.plan, x.id)), () => { sel.public = x.id; panel.rerender(); }))));
      const l = h('div', { class: 'tn-th-decos' }, DECOR.map((e) => pick('deco:' + e.id, e.name, d === e.id, pic('deco_' + e.id), () => { edit({ public: { [p.id]: e.id === p.def ? null : e.id } }); panel.rerender(); })));
      return h('div', { class: 'tn-th-row spot' }, big, nm, l);
    }

    // ------------------------------------------------------------ 扩建
    function grow(T) {
      const n = T.streets + 1, full = T.capacity <= 70, box = h('div', { class: 'tn-th-full' }, h('div', { class: 'tn-th-cnt' }, pic('pip_full'), h('span', { class: 'tn-num tn-th-n huge' }, T.used + '/' + T.capacity)));
      if (full) { const g = h('div', { class: 'tn-th-pips wide' }); for (let s = 0; s <= T.streets; s++) g.append(...pips(T, s).childNodes); box.append(g); } else box.append(h('div', { class: 'tn-inset tn-th-bar2' }, h('i', { style: { width: Math.round(T.used / T.capacity * 100) + '%' } })));
      if (n > STREET_MAX) return h('div', { class: 'tn-th-row grow' }, box, h('p', { class: 'tn-th-tip' }, '街都修满了'));
      const lay = layoutOf(T.plan, n), wait = T.free - 1, auto = townInfo(game, folk(), { ...T.plan, open: 0 }).streets, early = T.streets > auto, empty = T.streets > 0 && !livedIn(T.members, T.streets), out = [box];
      const nm = h('div', { class: 'tn-th-who' }, h('b', { class: 'big' }, streetName(T.plan, n)), h('small', null, h('i', { class: 'tn-th-pip' }, pic('pip_next')), '再住进 ' + wait + ' 户就开'));
      out.push(pic('look_' + streetLookOf(T.plan, n), '', 'calc(var(--px) + 1)'), pic('lay_' + lay, '', 'calc(var(--px) + 1)'), nm);
      if (can()) {                                                       // 空街最多留一条：已经有一条空着，就只能收回提前开的那条
        const b = early && empty ? button({ label: '收回' + streetName(T.plan, T.streets), small: true, kind: 'plain', onClick: () => { edit({ open: 0 }); panel.rerender(); } }) : button({ label: '提前开', small: true, disabled: empty, title: empty ? streetName(T.plan, T.streets) + '还空着' : null, onClick: () => { edit({ open: n }); panel.rerender(); } });
        b.dataset.key = 'open'; const p = button({ label: '改样子', small: true, kind: 'plain', onClick: () => { tab = 'area'; sel.area = n; panel.rerender(); } }); p.dataset.key = 'plan'; nm.append(h('div', { class: 'tn-th-acts' }, b, p));
      }
      return h('div', { class: 'tn-th-row grow' }, out);
    }
  });

  if (ui.book) ui.book.sub('town', { panel: 'townhall', label: '小镇管理', icon: 'pix:hall', order: 15 });
}
