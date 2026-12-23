/* 新手：先捏人，再收到镇长的信。
   - 新号第一次进来先自动打开捏人面板（ui.open('look', { first: true })），关上以后自动打开一次镇长的信。
   - 镇长的信（面板 'letter'，也可以 ui.letter() / game.ui.letter()）：体验日里每门手艺一件小事，做完一件亮下一件；
     全做完或者体验日过完，请玩家选两门手艺（打开选专精）。体验日过完、老号没有体验日时，信里讲精通是干什么的。
   - 左上角状态卡下面一张小卡：体验日里写现在这一件，点开就是信；体验日以后缩成一个小信封，随时能再打开。
     指路（way.js）开着的时候它一直是小信封，现在做哪一件由指路的小卡说；玩家把指路收起来才换回这张卡。
   - 自家门口的信箱（world 里按 E）也打开这封信。
   步骤、礼包都在 content.js 的 TRIAL 里（规则也用同一份）：加一门手艺只要在那儿加一条。
   做没做到看规则发的事件（trial_step / trial_all / trial_end），状态存在存档里，换设备也一样。
   本地只记一件事：localStorage['town.letter.v1'] = { seen } 自动打开过没有。 */
import { h, uiRoot, itemIcon, uiIcon, sfx, onPanelChange, isOpen, openPanel, button, currentPanel, timeLeft, itemName, tooltip } from './core.js';
import { cssV2, craftInfo, trialOn } from './info.js';

const KEY = 'town.letter.v1';
const OLD_KEY = 'town.guide.v1';   // 以前的步骤条：没有它也没有体验日的号，按老办法认新号
const ZH = '零一二三四五六七八九十';
const zh = (n) => (n >= 0 && n <= 10 ? ZH[n] : String(n));
const coarse = () => typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches;
function readSave() { try { const v = JSON.parse(localStorage.getItem(KEY)); return v && typeof v === 'object' ? v : {}; } catch (e) { return {}; } }
function writeSave(v) { try { localStorage.setItem(KEY, JSON.stringify(v)); } catch (e) { /* 隐私模式：这一局记得就行 */ } }
function hadOldGuide() { try { return !!localStorage.getItem(OLD_KEY); } catch (e) { return true; } }

// 像素信封 16×12：纸色信封、墨色描边、红火漆。用 canvas 画，按 --u 整数倍放大
const ENV = [
  '################',
  '#cccccccccccccc#',
  '##cccccccccccc##',
  '#c##cccccccc##c#',
  '#ccc##cccc##ccc#',
  '#ccccc#rr#ccccc#',
  '#cccc#rRrr#cccc#',
  '#ccc#crrrrc#ccc#',
  '#cc#cccrrccc#cc#',
  '#c#cccccccccc#c#',
  '#dddddddddddddd#',
  '################',
];
const ENV_COL = { '#': '#2B2228', c: '#FFF4DF', d: '#E8D7B0', r: '#D9483B', R: '#F58A6E' };
function envelope(cls) {
  const cv = h('canvas', { class: ['tn-v-env', cls], width: 16, height: 12, 'aria-hidden': 'true' });
  const g = cv.getContext && cv.getContext('2d');
  if (g) ENV.forEach((row, y) => [...row].forEach((ch, x) => { if (ENV_COL[ch]) { g.fillStyle = ENV_COL[ch]; g.fillRect(x, y, 1, 1); } }));
  return cv;
}

export default function register(ui, game) {
  cssV2();
  const C = game.content, R = game.rules;
  const TRIAL = C.TRIAL || { steps: [], kit: {} };
  const save = readSave();
  const s0 = game.state || {};
  const cells = Object.values((s0.plot && s0.plot.cells) || {});
  const fresh = !(s0.xp > 0) && cells.length === 0;
  const trialFresh = !!(s0.trial && !s0.trial.over && !(s0.trial.done || []).length);
  const isNew = !save.seen && fresh && (trialFresh || !hadOldGuide());
  try { localStorage.setItem(OLD_KEY, JSON.stringify({ v: 2, finished: true })); } catch (e) { /* 不管 */ }

  const stepText = (st) => (coarse() ? st.touch : st.pc);
  const trialOf = () => (game.state && game.state.trial) || null;
  const doneIds = () => ((trialOf() || {}).done || []);
  const curIndex = () => TRIAL.steps.findIndex((st) => !doneIds().includes(st.id));
  const crafts = () => (game.state && game.state.crafts) || [];
  const own = () => game.rules.ownCrafts(game.state);
  const max = (C.MASTERY && C.MASTERY.max) || 2;

  // ================================================================ 信
  ui.registerPanel('letter', () => openPanel({ name: 'letter', title: '镇长的信', icon: 'pix:letter', width: 270, live: true, coins: false, cls: 'tn-v-letter', render }));
  ui.letter = () => ui.open('letter');

  function render(body) {
    const s = game.state, t = trialOf();
    const on = trialOn(game);
    const ruled = h('div', { class: 'tn-v-ruled' });
    const p = (...c) => ruled.appendChild(h('p', { class: 'tn-v-lp' }, ...c));
    p(h('b', null, '亲爱的 ' + (s.name || '新邻居') + '：'));

    if (on) {
      const left = curIndex();
      p('欢迎搬来扎啤小镇！今天是你的', h('b', { class: 'tn-v-hl' }, '体验日'), '，每门手艺都算你精通。');
      p(left < 0 ? zh(TRIAL.steps.length) + '件小事都做完了，真能干！挑两门最喜欢的手艺精通下来吧。' : '每样做一件小事试试手，做完再挑两门最喜欢的。');
      ruled.appendChild(stepList());
      const kit = Object.entries(TRIAL.kit || {});
      if (kit.length) ruled.appendChild(h('div', { class: 'tn-v-kit' }, uiIcon('gift'), h('span', null, '信里附了：'),
        kit.map(([id, n]) => h('span', { class: 'tn-v-kiti' }, itemIcon(id), h('b', { class: 'tn-num' }, '×' + n), h('span', { class: 'tn-v-kitn' }, itemName(id))))));
      p(h('span', { class: 'tn-v-lmuted' }, '镇外的野外到处有小怪，被碰到会掉心；心掉光了会晕倒，醒来在镇门口，东西一样不丢。想买卖东西，也可以去交易行看看。'));
    } else if (crafts().length < max) {
      if (t) p('体验日过完啦，每门手艺你都摸过了。');
      else p('欢迎来扎啤小镇！先免费挑两门手艺，升级了还能学更多。');
      p('精通了能做那一行的好东西，没精通的也能做点简单的。第一次选', h('b', { class: 'tn-v-hl' }, '免费'), '。');
      ruled.appendChild(craftRows());
    } else {
      p('你精通了', h('b', { class: 'tn-v-hl' }, own().map((k) => C.CRAFT_KINDS[k].name).join('、')), '，往后就靠这几门手艺过日子啦。');
      ruled.appendChild(craftRows(own()));
      p(h('span', { class: 'tn-v-lmuted' }, '缺什么可以去交易行看看，那儿的货都是别的玩家挂的。'));
    }
    ruled.appendChild(h('div', { class: 'tn-v-sign' }, h('span', null, '扎啤小镇镇长'), h('span', { class: 'tn-v-stamp', 'aria-hidden': 'true' }, '镇')));
    body.appendChild(h('div', { class: 'tn-inset tn-v-paper' }, envelope('tn-v-paperenv'), ruled));

    // ---- 底下：下一步做什么
    const foot = h('div', { class: 'tn-v-lfoot' });
    if (on) {
      const ends = timeLeft(Math.max(0, R.time.ORIGIN + (t.day + 1) * R.time.DAY_MS - game.now()));
      foot.appendChild(h('span', { class: 'tn-v-lclock tn-muted tn-small' }, uiIcon('clock'), '体验日还有 ' + ends));
      foot.appendChild(h('span', { class: 'tn-gap' }));
      foot.appendChild(curIndex() < 0
        ? button({ label: '选两门手艺', icon: 'star', onClick: () => ui.open('crafts') })
        : button({ label: '想好了，现在选', kind: 'plain', small: true, onClick: () => ui.open('crafts') }));
    } else if (crafts().length < max) {
      foot.appendChild(h('span', { class: 'tn-gap' }));
      foot.appendChild(button({ label: '选两门手艺', icon: 'star', onClick: () => ui.open('crafts') }));
    } else {
      foot.appendChild(h('span', { class: 'tn-gap' }));
      foot.appendChild(button({ label: '收好了', kind: 'plain', onClick: () => ui.close() }));
    }
    body.appendChild(foot);
  }

  // 体验日的几件事：做完的打勾，现在这件亮着并写怎么做，后面的先暗着
  function stepList() {
    const done = doneIds(), cur = curIndex();
    const list = h('ol', { class: 'tn-v-steps' });
    TRIAL.steps.forEach((st, i) => {
      const ok = done.includes(st.id), now = i === cur;
      const k = C.CRAFT_KINDS[st.craft];
      list.appendChild(h('li', { class: ['tn-v-step', ok && 'ok', now && 'cur', !ok && !now && 'later'] },
        h('span', { class: 'tn-v-stepbox', 'aria-hidden': 'true' }, ok ? uiIcon('check') : h('b', { class: 'tn-num' }, String(i + 1))),
        h('span', { class: 'tn-v-stepico' }, itemIcon(st.icon)),
        h('span', { class: 'tn-col tn-v-stepcol' },
          h('span', { class: 'tn-v-steptitle' }, st.title, k ? h('span', { class: 'tn-v-stepcraft' }, k.name) : null),
          now ? h('span', { class: 'tn-v-stephow' }, stepText(st)) : null),
      ));
    });
    return list;
  }

  // 手艺一行一门：精通了干什么、没精通还能干什么（only：只列这几门）
  function craftRows(only) {
    const ks = only && only.length ? only : Object.keys(C.CRAFT_KINDS);
    return h('div', { class: 'tn-v-lcrafts' }, ks.map((k) => {
      const info = craftInfo(k);
      return h('div', { class: 'tn-v-lcraft' }, uiIcon(info.icon),
        h('span', null, h('b', null, C.CRAFT_KINDS[k].name), '：', info.yes));
    }));
  }

  // ================================================================ 左上角的小卡
  const env = envelope();
  const tag = h('span', { class: 'tn-v-tctag tn-num' });
  const text = h('span', { class: 'tn-v-tctext' });
  const pips = h('span', { class: 'tn-v-tcpips', 'aria-hidden': 'true' });
  const card = h('button', { type: 'button', class: 'tn-v-trialcard', 'aria-label': '镇长的信' },
    h('span', { class: 'tn-v-tcenv' }, env), h('span', { class: 'tn-col tn-v-tccol' }, h('span', { class: 'tn-v-tctop' }, tag), text, pips));
  card.addEventListener('click', () => { sfx('click'); card.classList.remove('new'); const c = currentPanel(); if (c && c.name === 'letter') ui.close(); else ui.open('letter'); });
  tooltip(card, () => (card.classList.contains('mini') ? '镇长的信' : ''));
  let hold = 0, holdT = 0; // 刚做完一步：先停在打勾的样子一下

  const wayOn = () => !!(ui.way && ui.way.on());
  function mount() {
    /* 指路的小卡（way.js）开着：现在做哪一件由它说，这儿只留一个小信封，排在徽章那一行 */
    const col = document.querySelector(wayOn() ? '.tn-v-leftrow' : '.tn-leftcol');
    if (col && card.parentNode !== col) col.appendChild(card);
    else if (!col && !card.parentNode) uiRoot().appendChild(card);
  }
  function paint() {
    mount();
    if (Date.now() < hold) return;
    const on = trialOn(game) && !wayOn();
    card.classList.toggle('mini', !on);
    card.classList.remove('ok');
    tag.textContent = ''; text.textContent = ''; pips.textContent = '';
    if (!on) { card.classList.remove('all'); card.setAttribute('aria-label', '镇长的信'); return; }
    const i = curIndex(), done = doneIds();
    if (i < 0) {
      card.classList.add('all');
      tag.textContent = '体验日 · 都做完了';
      text.textContent = '挑两门最喜欢的手艺';
    } else {
      card.classList.remove('all');
      tag.textContent = '体验日';
      text.textContent = TRIAL.steps[i].title;
    }
    // 七门手艺的小徽章：做完一件亮一枚
    TRIAL.steps.forEach((st, k) => pips.appendChild(h('i', { class: [done.includes(st.id) && 'on', k === i && 'cur'] }, uiIcon(craftInfo(st.craft).icon))));
    card.setAttribute('aria-label', '体验日：' + tag.textContent + '，' + text.textContent + '。点开看镇长的信');
  }
  function celebrate(id) {
    const st = TRIAL.steps.find((x) => x.id === id);
    if (!st) return;
    if (wayOn()) { sfx('coin'); return; }   /* 打勾由指路的小卡来 */
    mount();
    card.classList.remove('mini', 'all'); card.classList.add('ok');
    tag.textContent = '做到了';
    text.textContent = st.title;
    card.classList.remove('pop'); void card.offsetWidth; card.classList.add('pop');
    sfx('coin');
    hold = Date.now() + 1300;
    clearTimeout(holdT);
    holdT = setTimeout(() => { hold = 0; paint(); }, 1350);
  }

  // ================================================================ 自动打开
  let openWhenFree = false;
  /* 还一点没玩过的号：先问要不要一步一步带（lessons.js），信留在信箱里；正在教的时候信也不抢着弹 */
  const teaching = () => !!(ui.lessons && ui.lessons.on());
  const first = () => { if (teaching()) return; ui.open(ui.lessons && ui.lessons.fresh() ? 'lessons' : 'letter'); };
  function openSoon() {
    if (!isOpen()) { first(); openWhenFree = false; } else openWhenFree = true;
  }
  onPanelChange((name) => {
    if (name || !openWhenFree) return;
    // 钓鱼结果、提示还在：等一下再开
    setTimeout(() => { if (openWhenFree && !isOpen()) { openWhenFree = false; first(); } }, 500);
  });
  function markSeen() { if (!save.seen) { save.seen = true; writeSave(save); } }

  Promise.resolve(ui.ready).then(() => {
    paint();
    if (isNew && ui.hasPanel('look') && !isOpen()) {
      // 新号：先捏人，关上以后来信
      ui.open('look', { first: true });
      if (trialOn(game)) { openWhenFree = true; markSeen(); }
    } else if (!save.seen && trialOn(game)) {
      // 体验日里第一次在这台设备上进来（比如换了浏览器）：来信一次
      markSeen();
      setTimeout(openSoon, 600);
    }
  });
  if (save.seen === undefined && !trialOn(game) && !isNew) markSeen(); // 老号：以后也不自动弹

  // ================================================================ 听规则的事件
  game.on('events', (evs) => {
    for (const e of evs || []) {
      if (/^trial_/.test(e.type) && teaching()) continue;   /* 这时候由教学条打勾、说下一步 */
      if (e.type === 'trial_step') {
        celebrate(e.id);
        const st = TRIAL.steps.find((x) => x.id === e.id);
        if (st && e.done < e.of) ui.toast('体验日 ' + e.done + '/' + e.of + '：' + st.title + '，做到了', 'good');
      } else if (e.type === 'trial_all') {
        ui.toast(zh(TRIAL.steps.length) + '件小事都做完了！挑两门最喜欢的手艺吧', 'good');
        openSoon();
      } else if (e.type === 'trial_end' && e.why === 'day') {
        ui.toast('体验日过完啦，挑两门最喜欢的手艺吧', 'info');
        if (crafts().length < max) openSoon();
      }
    }
    paint();
  });
  game.on('state', () => paint());
  game.on('way', () => { hold = 0; paint(); });

  // 换日：体验日到点了，发一个 trial_end 让状态落地（规则里下一个动作也会结束它，这里是为了界面马上变）
  let endTried = -1;
  setInterval(() => {
    const s = game.state, t = s && s.trial;
    paint();
    if (!t || t.over) return;
    const d = R.time.dayIndex(game.now());
    if (d > t.day && endTried !== t.day) {
      endTried = t.day;
      game.act({ type: 'trial_end', quiet: true });
    }
  }, 4000);
  window.addEventListener('resize', () => paint());
}
