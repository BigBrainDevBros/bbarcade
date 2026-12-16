/* 《长明》战斗界面：把引擎吐出来的 fx 一条条演出来。 */
(function (root) {
  const CM = root.CM, A = CM.art, C = CM.CARDS, N = CM.net, UI = CM.ui, G = CM.G;
  const { $, $$, esc, wait, sfx, toast, ST } = UI;

  let c = null, sel = null, shown = new Map();

  const IT = { atk: ['攻', '', '', 'atk'], atkdebuff: ['攻', '', '', 'atk'], atkdef: ['攻', '', '', 'atk'], def: ['守', 'def', '防守', 'def'], buff: ['势', 'buff', '壮胆', 'buff'], debuff: ['咒', 'debuff', '使坏', 'debuff'], summon: ['唤', 'summon', '叫人', 'summon'], charge: ['蓄', 'charge', '蓄力', 'charge'], stun: ['晕', 'stun', '眩晕', 'stun'] };
  const ICN = UI.ICN;
  const IT_TIP = { atk: '', atkdebuff: '还会顺手给你添点麻烦。', atkdef: '同时给自己加格挡。', def: '它要防守，这回合不打你。', buff: '它要给自己或同伙加强。', debuff: '它要给你添麻烦，不直接打你。', summon: '它要叫帮手上台。', charge: '它在憋一个大的，下一手会很疼。', stun: '它晕着，这回合什么也做不了。' };
  const BAD = { thread: 1, burn: 1, expose: 1, weary: 1, fright: 1, stun: 1, drain: 1 };

  const unitEl = u => $(u.isPlayer ? '#u-p' : '#u-' + u.uid);
  const snap = u => ({ hp: u.hp, block: u.block, st: Object.assign({}, u.st) });

  function intentHTML(e) {
    if (e.dead || !c || c.over) return '';
    const it = c.intent(e), g = IT[it.it] || IT.buff;
    let txt = g[2] || '';
    if (it.dmg != null) txt = `<b>${it.dmg}</b>${it.hits > 1 ? '×' + it.hits : ''}${it.it === 'atkdebuff' ? ` <small>${ICN.misc.eye || '咒'}</small>` : it.it === 'atkdef' ? ` <small>${ICN.misc.shield || '守'}</small>` : ''}`;
    return `<span class="intent ${g[1]}" data-tip="intent|${e.uid}"><em>${ICN.intent[g[3]] || g[0]}</em>${txt}</span>`;
  }
  UI.intentTip = e => {
    const it = c.intent(e);
    let d = IT_TIP[it.it] || '';
    if (it.dmg != null) d = `打算打你 ${it.dmg} 点${it.hits > 1 ? '，连打 ' + it.hits + ' 下，一共 ' + it.dmg * it.hits + ' 点' : ''}。` + d;
    if (it.mix) d += '还会把你的牌库打乱。';
    return `<h6>${esc(it.name)}</h6><p>${d}</p>`;
  };
  /* 牌库：上面是还没翻到的（先后不知道），下面是塞回去的（先后是明的，标上号）。 */
  function showPile() {
    const top = c.drawPile.slice().reverse();
    const unk = top.filter(k => !k.known), kn = top.filter(k => k.known);
    const firstKn = top.findIndex(k => k.known), mixed = firstKn >= 0 && top.some((k, i) => !k.known && i > firstKn);
    const head = (t, s) => `<h4 class="dk-h"><b>${t}</b><span>${s}</span></h4>`;
    const body = (unk.length ? head('还没翻到', `${unk.length} 张 · ${mixed ? '位置不知道，有的混在下面那些牌中间' : '先抽这些，先后不知道'}`) + `<div class="cards-grid">${UI.sortCards(unk).map(k => UI.cardHTML(k)).join('')}</div>` : '') +
      (kn.length ? head('塞回去的', `${kn.length} 张 · ${unk.length && !mixed ? '上面的抽完才轮到，' : ''}按号码的先后回到手里`) + `<div class="cards-grid">${kn.map((k, i) => `<div class="seq"><i>${i + 1}</i>${UI.cardHTML(k)}</div>`).join('')}</div>` : '') +
      (top.length ? '' : '<p class="dk-empty">牌库空了。</p>');
    const el = UI.openOv(UI.sheet({ cls: 'wide pileview', title: '牌库', sub: `共 ${top.length} 张 · 每回合从最上面抽，用过的牌塞回最底下`, x: true, body }));
    el._acts = {};
  }
  function stHTML(st) {
    return Object.keys(st).filter(k => st[k] > 0 && ST[k]).map(k => { const s = ST[k]; return `<span class="st ${s[3] || k}" data-k="${k}" data-tip="st|${k}|${st[k]}">${UI.stGlyph(k)}<b>${st[k]}</b></span>`; }).join('');
  }
  function plateHTML(name, s, maxHp) {
    return `<div class="u-plate"><div class="u-name">${esc(name)}</div><div class="hpbar${s.block > 0 ? ' blk' : ''}"><i style="width:${Math.max(0, s.hp / maxHp * 100)}%"></i><span>${s.hp}/${maxHp}</span></div>` +
      `<div class="u-blk"${s.block > 0 ? '' : ' hidden'}>${A.icon.shield}<b>${s.block}</b></div><div class="u-st">${stHTML(s.st)}</div></div>`;
  }
  function foeHTML(e) {
    const a = e.def.art, size = e.def.boss ? 'boss' : e.def.elite ? 'elite' : a.k === 'moth' ? 'small' : a.k !== 'human' ? 'mid' : '';
    return `<div class="unit foe ${size}" id="u-${e.uid}" data-act="target" data-uid="${e.uid}"><div class="u-intent">${intentHTML(e)}</div><div class="fig">${A.puppet(a)}</div>${plateHTML(e.name, shown.get(e), e.maxHp)}</div>`;
  }
  function paintUnit(u) {
    const el = unitEl(u), s = shown.get(u); if (!el || !s) return;
    const bar = $('.hpbar', el);
    bar.classList.toggle('blk', s.block > 0);
    $('i', bar).style.width = Math.max(0, s.hp / u.maxHp * 100) + '%';
    $('span', bar).textContent = Math.max(0, s.hp) + '/' + u.maxHp;
    const blk = $('.u-blk', el); blk.hidden = !(s.block > 0); $('b', blk).textContent = s.block;
    if (u.isPlayer) {
      const b = $('#bar-hp'); if (b) b.textContent = Math.max(0, s.hp);
      $('#app').style.setProperty('--lamp', (0.42 + 0.58 * Math.max(0, s.hp) / u.maxHp).toFixed(3));
    }
  }
  function paintSt(u, popKey) {
    const el = unitEl(u), s = shown.get(u); if (!el || !s) return;
    $('.u-st', el).innerHTML = stHTML(s.st);
    if (popKey) { const p = $(`.st[data-k="${popKey}"]`, el); if (p) p.classList.add('pop'); }
  }
  function syncUnits() {
    if (!c) return;
    [c.player].concat(c.enemies).forEach(u => {
      shown.set(u, snap(u));
      const el = unitEl(u); if (!el) return;
      paintUnit(u); paintSt(u);
      if (!u.isPlayer) { $('.u-intent', el).innerHTML = intentHTML(u); if (u.dead) el.classList.add('dead'); }
    });
  }
  function syncDesk() {
    if (!c) return;
    const en = $('#energy'); if (!en) return;
    en.innerHTML = `<b>${c.energy}</b><small>/${c.maxEnergy}</small>`; en.classList.toggle('empty', c.energy <= 0);
    $('#n-draw').textContent = c.drawPile.length; $('#n-exh').textContent = c.exh.length;
    $('#p-exh').hidden = !c.exh.length;
    const can = c.phase === 'player' && !c.over;
    const any = can && c.hand.some(k => c.canPlay(k, null));
    const et = $('#endturn'); et.disabled = !can || G.busy; et.classList.toggle('hint', can && !G.busy && !any);
  }
  function syncHand() {
    const hand = $('#hand'); if (!hand || !c) return;
    const have = {}; $$('.card', hand).forEach(el => (have[el.dataset.uid] = el));
    c.hand.forEach(k => {
      let el = have[k.uid];
      if (el) delete have[k.uid];
      else { hand.insertAdjacentHTML('beforeend', UI.cardHTML(k, { attr: `data-act="hand" data-uid="${k.uid}"`, cls: 'enter' })); el = hand.lastElementChild; setTimeout(() => el.classList.remove('enter'), 420 * G.spd); }
      el.classList.toggle('no', !c.canPlay(k, null));
      el.classList.toggle('sel', sel === k.uid);
      const ld = UI.liveDesc(c, k), box = el._ld !== ld && $('.c-desc', el); if (box) { el._ld = ld; box.innerHTML = ld; }
    });
    Object.keys(have).forEach(id => have[id].remove());
    if (sel != null && !c.hand.some(k => k.uid === sel)) sel = null;
    layoutHand();
  }
  /* 手牌：按几何位置判断指着哪张牌，不看鼠标底下是哪个元素，所以牌怎么动都不会抖。
     有一张牌放大时，整手牌重新排：放大的牌占住自己整块地方，别的牌各让出一条边。 */
  var lay = null, pt = null, tipKey = '';
  const BIG = 1.42, PAD = (BIG - 1) / 2;
  function layoutHand() {
    const hand = $('#hand'); if (!hand || !c) return;
    const by = {}; $$('.card', hand).forEach(el => (by[el.dataset.uid] = el));
    const els = c.hand.map(k => by[k.uid]).filter(Boolean), n = els.length; if (!n) { lay = null; hoverAt(); return; }
    const W = hand.clientWidth || 900, cw = els[0].offsetWidth || 150;
    const step = n > 1 ? Math.min(cw * 0.9, (W - cw) / (n - 1)) : 0, x0 = (W - (cw + step * (n - 1))) / 2;
    els.forEach((el, i) => {
      const t = n > 1 ? i / (n - 1) - 0.5 : 0;
      el.style.setProperty('--y', (t * t * cw * 0.38).toFixed(1) + 'px');
      el.style.setProperty('--r', (t * Math.min(20, n * 3)).toFixed(2) + 'deg');
      el.style.setProperty('--z', i + 1);
    });
    lay = { els, n, cw, ch: els[0].offsetHeight || cw * 1.4, step, x0, f: -2, xs: [] };
    hoverAt();
  }
  UI.layoutHand = layoutHand;
  // 第 f 张放大时每张牌的左边位置；f = -1 是谁也没放大
  function slots(f) {
    const n = lay.n, cw = lay.cw, step = lay.step, x0 = lay.x0, xs = [];
    if (f < 0) { for (let i = 0; i < n; i++) xs.push(x0 + step * i); return xs; }
    const L = x0 - cw * PAD;
    if (f === n - 1) { for (let i = 0; i < n; i++) xs.push(i < f ? L + step * i : x0 + step * i); return xs; }
    if (n === 2) return [x0, x0 + step + cw * PAD];
    const s = Math.max(cw * 0.12, ((n - 1) * step - cw) / (n - 2));
    for (let i = 0; i < n; i++) xs.push(i < f ? L + s * i : i === f ? L + s * f + cw * PAD : L + s * f + cw * BIG + s * (i - f - 1));
    return xs;
  }
  // 横坐标 lx 落在哪张牌露出来的那一条上
  function slotAt(xs, f, lx) {
    const n = lay.n, cw = lay.cw, m = cw * 0.08;
    for (let i = 0; i < n; i++) {
      let lo = i === f ? xs[i] - cw * PAD : f >= 0 && i === f + 1 ? xs[f] + cw * (1 + PAD) : xs[i];
      let hi = i === f ? xs[i] + cw * (1 + PAD) : i === n - 1 ? xs[i] + cw : i + 1 === f ? xs[f] - cw * PAD : xs[i + 1];
      if (i === 0) lo -= m; if (i === n - 1) hi += m;
      if (lx >= lo && lx < hi) return i;
    }
    return -1;
  }
  function place(f) {
    if (lay.f === f) return false;
    const xs = slots(f); lay.f = f; lay.xs = xs;
    lay.els.forEach((el, i) => el.style.setProperty('--x', xs[i].toFixed(1) + 'px'));
    return true;
  }
  function hoverAt() {
    const hand = $('#hand'); if (!hand) return;
    if (!lay || !c || !lay.els[0] || !lay.els[0].isConnected) { if (UI.tipIn(hand) || tipKey) UI.hideTip(); tipKey = ''; return; }
    const n = lay.n, cw = lay.cw, ch = lay.ch, cs = cw / 10;
    const cur = $('.card.hov', hand), curI = cur ? lay.els.indexOf(cur) : -1;
    const selI = sel != null ? lay.els.findIndex(el => +el.dataset.uid === sel) : -1;
    let pick = -1;
    if (pt && pt.ok && !G.touch) {
      const r = hand.getBoundingClientRect(), lx = pt.x - r.left, ly = pt.y - r.bottom;
      const band = ly >= -ch && ly <= cs * 1.3;
      if (curI >= 0) {
        const xs = slots(curI);
        // 鼠标还在放大的这张牌上（连同它脚下那一截），就一直是它
        if (lx >= xs[curI] - cw * PAD && lx <= xs[curI] + cw * (1 + PAD) && ly >= -(ch * BIG + cs * 3.2) && ly <= cs * 1.3) pick = curI;
        else if (band) pick = slotAt(xs, curI, lx);
      } else if (band) pick = slotAt(slots(selI), selI, lx);
    }
    const pel = pick >= 0 ? lay.els[pick] : null;
    $$('.card.hov', hand).forEach(el => { if (el !== pel) el.classList.remove('hov'); });
    if (pel && pel !== cur) pel.classList.add('hov');
    const f = pick >= 0 ? pick : selI;
    place(f);
    // 词的解释只在鼠标停在那个词上时出现（界面那边管）。这里只收尾：牌放下了，它的解释跟着收起
    const tc = UI.tipCard();
    if (tc && hand.contains(tc) && !tc.classList.contains('hov') && !tc.classList.contains('sel')) UI.hideTip();
    // 触屏没有鼠标：点一下选中这张牌时，把牌上的词一起解释
    const tel = G.touch && selI >= 0 ? lay.els[selI] : null, key = tel ? tel.dataset.uid + '|' + selI + '|' + lay.n : '';
    if (key !== tipKey || (tel && !UI.tipIs(tel))) {
      const had = tipKey; tipKey = key;
      if (tel && tel.dataset.kw) UI.showTip(tel, tel.dataset.kw); else if (had && UI.tipCard() && hand.contains(UI.tipCard())) UI.hideTip();
    }
  }
  UI.hoverAt = (x, y) => { pt = x == null ? null : { x, y, ok: true }; hoverAt(); };
  UI.syncCombat = () => { if (c) syncAll(); };
  function syncAll() { syncUnits(); syncHand(); syncDesk(); paintTargets(); }

  function hint(text) { const h = $('#hint'); if (h) h.textContent = text || ''; }
  function paintTargets() {
    const k = sel != null && c ? c.hand.find(x => x.uid === sel) : null, need = !!(k && C[k.id].t);
    $$('.unit.foe').forEach(el => el.classList.toggle('target', need && !el.classList.contains('dead')));
    $$('#hand .card').forEach(el => el.classList.toggle('sel', sel != null && +el.dataset.uid === sel));
    hint(k ? (need ? '点一个对手，打出「' + CM.cardName(k) + '」' : '再点一下，打出「' + CM.cardName(k) + '」') : '');
    hoverAt();
  }
  function desel() { sel = null; paintTargets(); }

  /* ---------- 小动画 ---------- */
  function float(u, text, cls) {
    const el = unitEl(u), fig = el && $('.fig', el); if (!fig) return;
    const f = document.createElement('span'); f.className = 'float' + (cls ? ' ' + cls : ''); f.textContent = text;
    f.style.setProperty('--dx', (Math.random() * 3.2 - 1.6).toFixed(1) + 'em');
    if (cls === 'txt') f.style.top = (16 + Math.random() * 18).toFixed(0) + '%';
    fig.appendChild(f); setTimeout(() => f.remove(), 950 * G.spd);
  }
  function flash(u, cls, ms) { const el = unitEl(u); if (!el) return; el.classList.remove(cls); void el.offsetWidth; el.classList.add(cls); setTimeout(() => el.classList.remove(cls), (ms || 380) * G.spd); }
  function banner(text, cls) {
    const st = $('#stage'); if (!st) return;
    $$('.banner', st).forEach(b => b.remove());
    const b = document.createElement('div'); b.className = 'banner' + (cls ? ' ' + cls : ''); b.textContent = text; st.appendChild(b); setTimeout(() => b.remove(), 1000 * G.spd);
  }
  function flyCard(k, target) {
    const el = $(`#hand .card[data-uid="${k.uid}"]`), host = $('.combat'); if (!el || !host) return;
    const hr = host.getBoundingClientRect(), r = el.getBoundingClientRect(), fs = root.getComputedStyle(el).fontSize;
    const tu = target ? unitEl(target) : C[k.id].type === 'atk' ? $('#foes') : $('#u-p');
    const tr = tu ? (target || tu.id === 'foes' ? tu : $('.fig', tu)).getBoundingClientRect() : hr;
    const w = el.offsetWidth, h = el.offsetHeight, cx = r.left + r.width / 2, cy = r.top + r.height / 2;
    el.remove(); el.className = el.className.replace(/\b(hov|sel|no|enter)\b/g, '') + ' fly'; el.removeAttribute('data-act'); el.removeAttribute('data-tip');
    el.style.cssText = `font-size:${fs};left:${(cx - w / 2 - hr.left).toFixed(0)}px;top:${(cy - h / 2 - hr.top).toFixed(0)}px;transform:scale(1.15)`;
    host.appendChild(el);
    const dx = tr.left + tr.width / 2 - cx, dy = tr.top + tr.height / 2 - cy;
    requestAnimationFrame(() => requestAnimationFrame(() => { el.style.transform = `translate(${dx.toFixed(0)}px,${dy.toFixed(0)}px) scale(.3) rotate(${dx > 0 ? 14 : -14}deg)`; el.style.opacity = '0'; }));
    setTimeout(() => el.remove(), 400 * G.spd);
  }

  /* 把引擎攒下的 fx 依次演完。「倒下」要排在打倒它的那一下之后。 */
  function ordered(list) {
    const out = list.slice();
    for (let i = 0; i < out.length; i++) {
      if (out[i].t !== 'die' || out[i]._m) continue;
      let j = -1;
      for (let q = i + 1; q < out.length && q < i + 4; q++) if (out[q].t === 'dmg' && out[q].who === out[i].who) { j = q; break; }
      if (j > 0) { const d = out.splice(i, 1)[0]; d._m = 1; out.splice(j, 0, d); i--; }
    }
    return out;
  }
  async function playFx() {
    const me = c;
    const list = ordered(c.fx); c.fx.length = 0;
    for (const f of list) {
      if (G.combat !== me || !$('.combat')) return;
      const s = f.who ? shown.get(f.who) : null;
      switch (f.t) {
        case 'play': {
          const d = C[f.card.id];
          flyCard(f.card, f.target); sfx('card'); syncHand(); syncDesk();
          flash(c.player, d.type === 'atk' ? 'lunge-r' : 'cast');
          await wait(d.type === 'atk' ? 170 : 130); break;
        }
        case 'turn': banner(f.n === 1 ? '开锣' : '你的回合'); sfx('turn'); syncHand(); syncDesk(); { const p = shown.get(c.player); if (f.n > 1) { p.block = 0; paintUnit(c.player); } } await wait(420); break;
        case 'dmg':
          if (!s) break;
          s.hp -= f.n; s.block = Math.max(0, s.block - f.blocked); paintUnit(f.who);
          if (f.n > 0) { float(f.who, f.n, ''); flash(f.who, 'hurt', 320); sfx('hit'); } else if (f.blocked > 0) { float(f.who, '挡', 'zero'); sfx('block'); } else float(f.who, '0', 'zero');
          await wait(170); break;
        case 'burn': if (!s) break; s.hp -= f.n; if (s.st.burn > 0 && !(c.player.st.wildfire && !f.who.isPlayer)) s.st.burn--; paintUnit(f.who); paintSt(f.who, 'burn'); float(f.who, f.n, 'burn'); sfx('burn'); await wait(230); break;
        case 'block': if (!s) break; s.block += f.n; paintUnit(f.who); float(f.who, '+' + f.n, 'blk'); sfx('block'); flash(f.who, 'cast'); await wait(120); break;
        case 'st': {
          if (!s || !ST[f.key]) break;
          s.st[f.key] = (s.st[f.key] || 0) + f.n; paintSt(f.who, f.key);
          if (f.n > 0) float(f.who, ST[f.key][1] + ' ' + f.n, 'txt');
          sfx(BAD[f.key] ? 'debuff' : 'buff'); await wait(110); break;
        }
        case 'heal': if (!s || !f.n) break; s.hp += f.n; paintUnit(f.who); float(f.who, '+' + f.n, 'heal'); sfx('heal'); await wait(150); break;
        case 'energy': { syncDesk(); const en = $('#energy'); if (en) { en.classList.remove('pop'); void en.offsetWidth; en.classList.add('pop'); } await wait(60); break; }
        case 'shuffle': { float(c.player, '牌库被打乱', 'txt'); sfx('card'); syncDesk(); const pb = $('#p-draw'); if (pb) { pb.classList.remove('mixed'); void pb.offsetWidth; pb.classList.add('mixed'); } await wait(150); break; }
        case 'exh': sfx('burn'); break;
        case 'add': if (f.pile !== 'hand') float(c.player, (f.pile === 'draw' ? '牌库里混进了「' : '牌库底下多了「') + CM.cardName(f.card) + '」', 'txt'); await wait(70); break;
        case 'note': float(f.who || c.player, f.text, 'txt'); await wait(170); break;
        case 'move': {
          const el = unitEl(f.who); if (!el) break;
          $('.u-intent', el).innerHTML = '';
          const tag = document.createElement('span'); tag.className = 'movetag'; tag.textContent = f.name; $('.fig', el).appendChild(tag); setTimeout(() => tag.remove(), 850 * G.spd);
          const atk = f.it.indexOf('atk') === 0;
          flash(f.who, atk ? 'lunge-l' : 'cast'); sfx(atk ? 'drum' : f.it === 'def' ? 'block' : 'debuff');
          await wait(atk ? 300 : 380); break;
        }
        case 'die': { const el = unitEl(f.who); if (el) { el.classList.add('dead'); el.classList.remove('target'); $('.u-intent', el).innerHTML = ''; const dead = el; setTimeout(() => { if (dead.parentNode && c === me && me.alive().length) dead.classList.add('gone'); }, 700 * G.spd); } sfx('die'); await wait(240); break; }
        case 'summon': { shown.set(f.who, { hp: f.who.maxHp, block: 0, st: {} }); const box = $('#foes'); if (box) { box.insertAdjacentHTML('afterbegin', foeHTML(f.who)); flash(f.who, 'cast'); } sfx('debuff'); await wait(280); break; }
      }
    }
  }

  /* ---------- 开打 ---------- */
  UI.startCombat = async function () {
    const run = G.run, type = run.node.type;
    UI.closeAll();
    c = G.combat = CM.newCombat(run, CM.encounterFor(run), CM.rngFor(run, 'cmb|' + run.act + '|' + run.node.r + '|' + run.node.c));
    if (run.mode === 'race' && N.race) {
      const owe = Math.min(2, N.raceBoos() - (run.boosTaken || 0));
      for (let i = 0; i < owe; i++) c.addCard('boo', 'draw');
      if (owe > 0) { run.boosTaken = (run.boosTaken || 0) + owe; setTimeout(() => toast('对面冲你喝了倒彩，牌库里混进了 ' + owe + ' 张废牌'), 600); }
    }
    /* 这一场的每一步都记在存档里：中途刷新再续戏，照着记录走回原地，不能重打 */
    const nd = run.node, keep = run.mode !== 'race';
    let back = 0;
    if (keep) { if (nd.st0) run.stats = Object.assign({}, nd.st0); else nd.st0 = Object.assign({}, run.stats); }
    c.start();
    if (keep) { if (nd.log && nd.log.length) back = replay(c, nd.log); else nd.log = []; }
    sel = null; shown = new Map();
    [c.player].concat(c.enemies).forEach(u => shown.set(u, snap(u)));
    $('#view').innerHTML = `<section class="combat ${type}">${UI.barHTML()}
      <div class="stage" id="stage">
        <div class="side-hero"><div class="unit hero" id="u-p"><div class="u-intent"></div><div class="fig">${A.hero()}</div>${plateHTML('离杆人', shown.get(c.player), c.player.maxHp)}</div></div>
        <div class="side-foes" id="foes">${c.enemies.map(foeHTML).join('')}</div>
      </div>
      <div class="deskbar">
        <div class="desk-l"><div class="energy" id="energy" data-tip="txt|火|出牌要花的点数，每回合回满。"></div><button class="pile" id="p-draw" data-act="pile" data-p="draw" aria-label="牌库" data-tip="txt|牌库|点开看牌库里还有哪些牌、按什么顺序抽。">${ICN.misc.deck || '牌库 '}<b id="n-draw">0</b></button></div>
        <div class="hand" id="hand"><div class="hintline" id="hint"></div></div>
        <div class="desk-r"><button class="btn endturn" id="endturn" data-act="endturn">结束回合</button><button class="pile" id="p-exh" data-act="pile" data-p="exh" aria-label="焚去的牌" data-tip="txt|焚去的牌|这场戏里已经焚掉、不再回牌库的牌。" hidden>${ICN.misc.burnt || '焚 '}<b id="n-exh">0</b></button></div>
      </div></section>`;
    c.enemies.forEach(e => { if (e.dead) { const el = unitEl(e); if (el) el.classList.add('dead', 'gone'); } });
    if (back) setTimeout(() => toast('接着上次的地方往下演'), 500);
    UI.raceHud();
    G.busy = true; syncDesk();
    const boss = type === 'boss', lead = c.enemies[0];
    if (boss || type === 'elite') { banner(lead.name, 'foe'); await wait(900); }
    await playFx();
    G.busy = false;
    if (G.combat !== c) return;
    syncAll(); checkOver();
  };

  /* 照着记录把一场戏重走一遍。记录里：[第几张手牌, 打第几个对手或 -1] 是出牌，'e' 是结束回合 */
  function replay(cb, log) {
    let n = 0;
    for (; n < log.length && !cb.over; n++) {
      const a = log[n];
      if (a === 'e') {
        if (cb.phase !== 'player') break;
        cb.endTurn();
        for (const e of cb.enemies.slice()) { if (cb.over) break; if (e.dead) continue; cb.enemyStep(e); }
        if (!cb.over) cb.startTurn();
      } else if (!Array.isArray(a) || !cb.play(a[0], a[1] < 0 ? null : cb.enemies[a[1]])) break;
    }
    log.length = n; cb.fx.length = 0;
    return n;
  }
  function note(a) {
    const run = G.run, nd = run && run.node;
    if (!nd || !nd.log || run.mode === 'race') return;
    nd.log.push(a); UI.save(false);
  }
  CM.replayCombat = replay;

  async function checkOver() {
    if (!c || !c.over || c._done) return;
    c._done = 1; G.busy = true;
    const run = G.run, won = c.over === 'win', me = c;
    hint(''); $$('.unit.foe').forEach(el => el.classList.remove('target'));
    if (won) { banner('得胜'); sfx('win'); } else { const el = $('#u-p'); if (el) el.classList.add('dead'); sfx('lose'); }
    await wait(won ? 850 : 1100);
    G.busy = false;
    if (G.combat !== me) return;
    CM.finishCombat(run, c);
    delete run.node.log; delete run.node.st0;
    c = G.combat = null;
    if (won) { run.node.won = 1; UI.save(false); UI.showReward(); } else UI.finishRun();
  }

  async function doPlay(k, target) {
    if (G.busy || !c || c.over) return;
    const i = c.hand.indexOf(k); if (i < 0) return;
    const me = c;
    G.busy = true; sel = null; UI.hideTip(); hint('');
    $$('.unit.foe').forEach(el => el.classList.remove('target'));
    const ti = target ? c.enemies.indexOf(target) : -1;
    const ok = c.play(i, target);
    if (ok) { note([i, ti]); await playFx(); }
    G.busy = false;
    if (G.combat !== me) return;
    syncAll(); checkOver();
  }
  function why(k) {
    const d = C[k.id], cost = CM.cardCost(k);
    if (c.phase !== 'player') return '还没轮到你';
    if (cost === -2) return '这张牌打不出去';
    if (cost > c.energy) return '火不够';
    return '现在打不出这张牌';
  }
  function clickCard(uid) {
    if (!c || G.busy || c.over) return;
    const k = c.hand.find(x => x.uid === uid); if (!k) return;
    const d = C[k.id];
    if (!c.canPlay(k, null)) { sel = null; paintTargets(); toast(why(k)); const el = $(`#hand .card[data-uid="${uid}"]`); if (el) { el.classList.remove('shake'); void el.offsetWidth; el.classList.add('shake'); } return; }
    const foes = c.alive();
    if (G.touch && sel !== uid) { sel = uid; paintTargets(); sfx('click'); return; }
    if (d.t) {
      if (foes.length === 1) return doPlay(k, foes[0]);
      if (sel === uid && !G.touch) return desel();
      sel = uid; paintTargets(); sfx('click'); return;
    }
    doPlay(k, null);
  }
  async function endTurn() {
    if (G.busy || !c || c.over || c.phase !== 'player') return;
    const me = c;
    G.busy = true; sel = null; paintTargets(); UI.hideTip(); syncDesk();
    c.endTurn(); note('e'); await playFx();
    if (G.combat !== me) { G.busy = false; return; }
    syncUnits(); syncHand(); syncDesk();
    if (!c.over) {
      banner('对手的回合', 'foe'); await wait(560);
      for (const e of c.enemies.slice()) {
        if (G.combat !== me) { G.busy = false; return; }
        if (c.over) break; if (e.dead) continue;
        { const s0 = shown.get(e); if (s0 && s0.block) { s0.block = 0; paintUnit(e); } }
        c.enemyStep(e); await playFx();
        if (G.combat !== me) { G.busy = false; return; }
        syncUnits(); await wait(140);
      }
    }
    if (!c.over) { c.startTurn(); await playFx(); }
    G.busy = false;
    if (G.combat !== me) return;
    syncAll(); checkOver();
  }

  Object.assign(UI.ACT, {
    hand(b) { const h = !G.touch && $('#hand .card.hov'); clickCard(+(h || b).dataset.uid); },
    target(b) {
      if (!c || G.busy || sel == null) return;
      const k = c.hand.find(x => x.uid === sel), e = c.enemies.find(x => x.uid === +b.dataset.uid);
      if (!k || !e || e.dead) return;
      if (!C[k.id].t) return;
      if (!c.canPlay(k, e)) return toast('这张牌现在不能对它用');
      doPlay(k, e);
    },
    endturn() { endTurn(); },
    pile(b) {
      if (!c) return;
      const p = b.dataset.p;
      if (p === 'draw') showPile();
      else UI.showCards('焚去的牌', c.exh, `共 ${c.exh.length} 张 · 这场战斗里不会再回来`);
    },
  });
  UI.combatBlank = ev => { if (c && sel != null && !ev.target.closest('.card, .unit, .ov')) desel(); };
  UI.combatKey = ev => {
    if (!c || !$('.combat')) return;
    if (ev.key === 'Escape') return desel();
    if (ev.metaKey || ev.ctrlKey || ev.altKey) return;
    if (ev.key === 'e' || ev.key === 'E') return endTurn();
    if (/^[0-9]$/.test(ev.key)) {
      const i = ev.key === '0' ? 9 : +ev.key - 1, k = c.hand[i]; if (!k) return;
      const was = G.touch; G.touch = false; clickCard(k.uid); G.touch = was;
    }
  };
  /* 鼠标悬停抬牌（触屏不用） */
  UI.bindHand = app => {
    app.addEventListener('mousemove', ev => {
      if (G.touch) { pt = null; return hoverAt(); }
      const t = ev.target;
      pt = { x: ev.clientX, y: ev.clientY, ok: !(t && t.closest && t.closest('#overlays')) };
      hoverAt();
    });
    app.addEventListener('mouseleave', () => { pt = null; hoverAt(); });
  };
})(typeof window !== 'undefined' ? window : globalThis);
