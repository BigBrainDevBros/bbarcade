/* 《长明》界面：开场、地图、各种节点、浮层。战斗在 combat.js。 */
(function (root) {
  const CM = root.CM, A = CM.art, C = CM.CARDS, R = CM.RELICS, N = CM.net, store = CM.store;
  const UI = (CM.ui = {});
  const G = (CM.G = { run: null, map: null, combat: null, busy: false, spd: 1, touch: false, tick: Date.now(),
    settings: Object.assign({ sfx: true, fast: false, calm: false }, store.get('settings') || {}) });

  const $ = (s, el) => (el || document).querySelector(s);
  const $$ = (s, el) => Array.from((el || document).querySelectorAll(s));
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
  const wait = ms => new Promise(r => setTimeout(r, ms * G.spd));
  Object.assign(UI, { $, $$, esc, wait });

  /* ---------- 声音：锣鼓家伙在 sound.js 里现算（不带任何音频文件），这里只管敲 ---------- */
  let ac = null, bus = null;
  const sndCache = {}, sndLast = {}, sndAt = {};
  function audioBus() {
    if (bus) return bus;
    const out = ac.createDynamicsCompressor ? ac.createDynamicsCompressor() : ac.createGain();
    if (out.threshold) { out.threshold.value = -10; out.knee.value = 8; out.ratio.value = 4; out.attack.value = 0.004; out.release.value = 0.2; }
    const master = ac.createGain(); master.gain.value = 0.85; out.connect(master); master.connect(ac.destination);
    let rev = null;
    try {   // 戏台的回响：左右耳各一份，声音才有地方落
      const sr = ac.sampleRate, l = CM.snd.room(sr, 5), r = CM.snd.room(sr, 11), ir = ac.createBuffer(2, l.length, sr);
      ir.getChannelData(0).set(l); ir.getChannelData(1).set(r);
      rev = ac.createConvolver(); rev.buffer = ir;
      const rg = ac.createGain(); rg.gain.value = 0.9; rev.connect(rg); rg.connect(out);
    } catch (e) { rev = null; }
    return (bus = { out, rev });
  }
  function sndBuf(name, v) {
    const key = name + '#' + v; if (sndCache[key]) return sndCache[key];
    const d = CM.snd.render(name, v, ac.sampleRate), b = ac.createBuffer(1, d.length, ac.sampleRate);
    b.getChannelData(0).set(d);
    return (sndCache[key] = b);
  }
  function sfx(name) {
    if (!G.settings.sfx || !ac || ac.state !== 'running') return;
    try {
      const def = CM.snd.defs[name]; if (!def) return;
      const now = ac.currentTime; if (sndAt[name] != null && now - sndAt[name] < (def.gap || 0.03)) return; sndAt[name] = now;
      /* 每次换一个版本，音高和轻重再稍微偏一点：真人敲的家伙没有两下是一样的 */
      let v = Math.floor(Math.random() * def.n); if (def.n > 1 && v === sndLast[name]) v = (v + 1) % def.n; sndLast[name] = v;
      const B = audioBus(), src = ac.createBufferSource(), g = ac.createGain();
      src.buffer = sndBuf(name, v); src.playbackRate.value = 1 + (Math.random() * 2 - 1) * def.jit;
      g.gain.value = def.vol * (0.88 + Math.random() * 0.24);
      src.connect(g);
      let tail = g;
      if (ac.createStereoPanner) { const p = ac.createStereoPanner(); p.pan.value = (Math.random() * 2 - 1) * 0.18; g.connect(p); tail = p; }
      tail.connect(B.out);
      if (B.rev) { const w = ac.createGain(); w.gain.value = def.wet; tail.connect(w); w.connect(B.rev); }
      src.start();
    } catch (e) { /* 没声音不碍事 */ }
  }
  /* 趁空闲把各种声音先算好，用到的时候不卡 */
  function warmAudio() {
    if (warmAudio.on || !ac || !CM.snd) return; warmAudio.on = 1;
    const jobs = []; CM.snd.names.forEach(n => { for (let v = 0; v < CM.snd.defs[n].n; v++) jobs.push([n, v]); });
    jobs.sort((a, b) => a[1] - b[1]);
    const idle = root.requestIdleCallback ? f => root.requestIdleCallback(f, { timeout: 600 }) : f => setTimeout(f, 60);
    const step = () => { const j = jobs.shift(); if (!j || !ac) return; try { sndBuf(j[0], j[1]); } catch (e) { return; } idle(step); };
    idle(step);
  }
  function wakeAudio() {
    if (!G.settings.sfx) return;
    try { const AC = root.AudioContext || root.webkitAudioContext; if (!AC) return; if (!ac) ac = new AC(); if (ac.state === 'suspended') ac.resume(); warmAudio(); } catch (e) { ac = null; }
  }
  UI.sfx = sfx;

  /* ---------- 文字 ---------- */
  const KW_HI = ['牵丝', '破绽', '乏力', '怯场', '气势', '身段', '眩晕', '倒刺', '格挡', '打乱', '牌库', '灼', '焚', '虚', '火'];
  const kwRe = new RegExp('(' + KW_HI.join('|') + ')', 'g');
  const rich = s => esc(s).replace(/(\d+)/g, '<b>$1</b>').replace(kwRe, '<span class="kw" data-tip="kw|$1">$1</span>');
  const kwOf = s => Object.keys(CM.KEYWORDS).filter(k => k !== '火' && s.indexOf(k) >= 0);
  UI.rich = rich;

  const ST = {
    thread: ['丝', '牵丝', CM.KEYWORDS['牵丝']], burn: ['灼', '灼', CM.KEYWORDS['灼']], expose: ['破', '破绽', CM.KEYWORDS['破绽']],
    weary: ['乏', '乏力', CM.KEYWORDS['乏力']], fright: ['怯', '怯场', CM.KEYWORDS['怯场']], might: ['势', '气势', CM.KEYWORDS['气势']],
    poise: ['段', '身段', CM.KEYWORDS['身段']], stun: ['晕', '眩晕', CM.KEYWORDS['眩晕']], thorns: ['刺', '倒刺', CM.KEYWORDS['倒刺']],
    mightTemp: ['势', '一时之勇', '只在这个回合：招式每次命中的伤害 +1（每层）。', 'might'],
    drain: ['暗', '灯暗', '下个回合少这么多点火。', 'weary'], nextEnergy: ['添', '添油', '下个回合多这么多点火。', 'pow'],
    anchor: ['压', '压台', '每回合结束时，获得这么多点格挡。', 'pow'], rhythm: ['经', '锣鼓经', '每回合打出第 3 张牌时，抽牌并得火。', 'pow'],
    snuff: ['花', '灯花', '每回合开始时，所有敌人获得这么多层灼。', 'pow'], cinder: ['烬', '余烬', '每当有牌被焚去，对随机敌人造成这么多点伤害。', 'pow'],
    everlamp: ['明', '长明', '每回合开始时多这么多点火。', 'pow'], double: ['影', '影分身', '每回合打出的第一张招式会再打出一次。', 'pow'],
    muddle: ['浑', '浑水', '每当牌库被打乱，获得这么多点格挡，抽 1 张牌。', 'pow'],
    wildfire: ['原', '燎原', '敌人身上的灼不再逐回合减少。', 'pow'], weaver: ['千', '千丝', '每当你给予牵丝，额外多给这么多层。', 'pow'],
  };
  UI.ST = ST;
  const KW_ST = {}; Object.keys(ST).forEach(k => { if (CM.KEYWORDS[ST[k][1]] && !KW_ST[ST[k][1]]) KW_ST[ST[k][1]] = k; });
  // 状态、行头这些小牌子上画什么：有画用画，没画才退回那个字
  const ICN = CM.ICN || { relic: {}, st: {}, intent: {}, scene: {}, misc: {} };
  const stGlyph = k => ICN.st[k] || (ST[k] ? ST[k][0] : '');
  const KW_IC = { '格挡': 'shield', '焚': 'burnt', '虚': 'ghost', '火': 'flame', '牌库': 'deck', '打乱': 'shuffle', '箱底': 'chest' };
  const kwSeal = k => KW_ST[k] ? `<span class="st ${KW_ST[k]}">${stGlyph(KW_ST[k])}</span>` : `<span class="st plain">${ICN.misc[KW_IC[k]] || (k === '格挡' ? '挡' : k.charAt(0))}</span>`;
  Object.assign(UI, { ICN, stGlyph });
  // 台上某个状态此刻到底意味着什么：把层数代进去说
  const stNow = (k, n) => {
    switch (k) {
      case 'burn': return `回合一开始先掉 ${n} 点血，格挡挡不住；掉完${n > 1 ? '剩 ' + (n - 1) + ' 层' : '就没了'}。`;
      case 'thread': return `你的招式每打中它一下，多打 ${n} 点。连打的牌每一下都算。`;
      case 'expose': return `挨招式时多受一半伤害。还剩 ${n} 回合。`;
      case 'weary': return `打出的招式伤害少四分之一。还剩 ${n} 回合。`;
      case 'fright': return `从牌上得到的格挡少四分之一。还剩 ${n} 回合。`;
      case 'might': return `招式每打中一下，多打 ${n} 点。`;
      case 'mightTemp': return `只在这个回合：招式每打中一下，多打 ${n} 点。`;
      case 'poise': return `每张牌给的格挡多 ${n} 点。`;
      case 'stun': return '下一次行动直接跳过。';
      case 'thorns': return `谁用招式打中它，谁自己掉 ${n} 点血。`;
    }
    return ST[k][2].replace(/这么多/g, ' ' + n + ' ');
  };
  const NODE = { fight: ['斗', '小战', '打一场寻常的架。'], elite: ['煞', '硬茬', '更难对付，赢了能得一件行头。'], rest: ['茶', '歇脚', '喝茶回血，或者磨一张牌。'], shop: ['市', '货郎', '买牌、买行头，或者花钱拿掉一张牌。'], event: ['缘', '奇遇', '不知道会碰上什么。'], chest: ['匣', '戏箱', '白捡一件行头。'], boss: ['魁', '压轴', '这一折的首领。'] };

  /* ---------- 小图标：按钮和地图上的记号都用画的，不写单个字 ---------- */
  const ic = (body, o) => `<svg class="ic" viewBox="0 0 24 24" aria-hidden="true" fill="currentColor"${o || ''}>${body}</svg>`;
  const SWORD = '<path d="M6.2 16.4 17.6 4.3 20.4 3.6 19.7 6.4 7.6 17.8Z"/><path d="M3.9 14.2 9.8 20.1" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round"/><path d="M6.4 17.6 3.6 20.4" fill="none" stroke="currentColor" stroke-width="2.7" stroke-linecap="round"/>';
  const IC = {
    gear: ic('<path fill-rule="evenodd" d="M12 5.6a6.4 6.4 0 1 0 0 12.8a6.4 6.4 0 0 0 0-12.8Zm0 3.7a2.7 2.7 0 1 1 0 5.4a2.7 2.7 0 0 1 0-5.4Z"/>' + [0, 45, 90, 135, 180, 225, 270, 315].map(a => `<rect x="10.3" y="1.6" width="3.4" height="5" rx="1" transform="rotate(${a} 12 12)"/>`).join('')),
    deck: ic('<rect x="3.6" y="5.2" width="10.6" height="15" rx="1.7" transform="rotate(-11 9 12.7)" fill="none" stroke="currentColor" stroke-width="1.7"/><rect x="9.2" y="3.6" width="10.8" height="15.6" rx="1.8" transform="rotate(9 14.6 11.4)"/>'),
    fight: ic(SWORD + `<g transform="matrix(-1 0 0 1 24 0)">${SWORD}</g>`),
    elite: ic('<path d="M6.3 9.6C3.4 8.2 2.2 5 3 1.8C4.6 4.6 6.8 6.4 9.6 7.4ZM17.7 9.6C20.6 8.2 21.8 5 21 1.8C19.4 4.6 17.2 6.4 14.4 7.4Z"/><path fill-rule="evenodd" d="M12 22.4C7.4 20.6 5 16.6 5 11.2C7 9.4 9.4 8.6 12 8.6C14.6 8.6 17 9.4 19 11.2C19 16.6 16.6 20.6 12 22.4ZM7.2 12.4 10.9 14 10.4 15.5C8.6 15.5 7.5 14.4 7.2 12.4ZM16.8 12.4 13.1 14 13.6 15.5C15.4 15.5 16.5 14.4 16.8 12.4ZM9.3 18.1H14.7L13.4 19.4H10.6Z"/>'),
    rest: ic('<path d="M3.8 10.6H18.2C18.2 15.6 15.6 18.6 11 18.6C6.4 18.6 3.8 15.6 3.8 10.6Z"/><path d="M17.8 12.1C21.4 11.8 21.6 16.4 16.9 16.5M5.4 21.2H16.6" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"/><path d="M8.2 8.2C7 6.6 9.2 5.4 8.2 3.6M12.6 8.2C11.4 6.6 13.6 5.4 12.6 3.6" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round"/>'),
    shop: ic('<path d="M8.3 7.4 6.6 3.2 9.9 4.9 12 2.8 14.1 4.9 17.4 3.2 15.7 7.4Z"/><path fill-rule="evenodd" d="M8 8.6H16C20.2 11.6 21.2 15.4 19.6 19.2C18 21.9 6 21.9 4.4 19.2C2.8 15.4 3.8 11.6 8 8.6ZM9.9 12.8V17H14.1V12.8Z"/>'),
    event: ic('<path d="M8 8.6C8 5.6 9.9 4 12.2 4C14.8 4 16.6 5.6 16.6 7.9C16.6 11 12.5 11.2 12.3 15" fill="none" stroke="currentColor" stroke-width="2.7" stroke-linecap="round"/><circle cx="12.3" cy="19.6" r="1.8"/>'),
    chest: ic('<path d="M3.6 10.8C3.6 7.4 5.6 5.4 8.4 5.4H15.6C18.4 5.4 20.4 7.4 20.4 10.8Z"/><path fill-rule="evenodd" d="M3.6 12.4H20.4V20H3.6ZM10.4 12.4V15.2A1.6 1.6 0 0 0 13.6 15.2V12.4Z"/>'),
    boss: ic('<path d="M3.8 17.2 2.4 6.6 7.9 11 12 3.4 16.1 11 21.6 6.6 20.2 17.2Z"/><rect x="3.8" y="18.8" width="16.4" height="2.6" rx=".8"/>'),
    play: ic('<path d="M7.2 4.2 19.4 12 7.2 19.8Z" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round"/>'),
    curtain: ic('<rect x="2.6" y="2.6" width="18.8" height="2.6" rx=".8"/><path d="M3.4 6.4H10.8C10.6 11.4 8.2 14.6 5 16.4L3.4 21.4ZM20.6 6.4H13.2C13.4 11.4 15.8 14.6 19 16.4L20.6 21.4Z"/>'),
    sun: ic('<circle cx="12" cy="12" r="4.4"/>' + [0, 45, 90, 135, 180, 225, 270, 315].map(a => `<path d="M12 1.8V5" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" transform="rotate(${a} 12 12)"/>`).join('')),
    cup: ic('<path d="M7 3.6H17V9C17 12.6 15 14.8 12 14.8C9 14.8 7 12.6 7 9Z"/><path d="M7 5.4H4.2C4.2 8.6 5.4 10.4 7.6 10.8M17 5.4H19.8C19.8 8.6 18.6 10.4 16.4 10.8" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/><path d="M11 14.4H13V17.6H16.4V20.6H7.6V17.6H11Z"/>'),
    book: ic('<path d="M11.2 6.6C8.6 5 5.8 4.6 2.8 5.4V18.8C5.8 18 8.6 18.4 11.2 20ZM12.8 6.6C15.4 5 18.2 4.6 21.2 5.4V18.8C18.2 18 15.4 18.4 12.8 20Z"/>'),
  };
  UI.IC = IC;

  /* ---------- 牌与行头的样子 ---------- */
  const roseCache = {};
  const TCOL = { atk: '#b8301f', skl: '#1f7360', pow: '#2c3f86', cur: '#4a2f52', sta: '#4a2f52' };
  function cardHTML(k, o) {
    o = o || {};
    const d = C[k.id], cost = CM.cardCost(k);
    const rar = CM.RAR_NAME[d.rar];
    return `<div class="card t-${d.type} r-${d.rar}${k.up ? ' up' : ''}${o.cls ? ' ' + o.cls : ''}" ${o.attr || ''} data-kw="card|${k.id}|${k.up ? 1 : 0}">` +
      `<div class="c-cost${cost === -2 ? ' x0' : ''}">${cost === -1 ? 'X' : cost}</div><div class="c-name">${CM.cardName(k)}</div>` +
      `<div class="c-art">${A.cardArt(k.id)}<span class="c-seal">${d.glyph}</span></div>` +
      `<div class="c-type">${CM.TYPE_NAME[d.type]}${rar ? ' · ' + rar : ''}</div><div class="c-desc">${rich(CM.cardDesc(k))}</div></div>`;
  }
  /* 打仗时手里的牌：数字跟着状态走，变高的标绿，变低的标红 */
  UI.liveDesc = (c, k) => {
    const lv = c.liveVals(k), v = lv.v;
    Object.keys(lv.diff).forEach(key => (v[key] = '\u27e6' + (lv.diff[key] > 0 ? '+' : '-') + v[key] + '\u27e7'));
    return rich(C[k.id].d(v)).replace(/\u27e6([+-])<b>(\d+)<\/b>\u27e7/g, (m, sg, n) => `<b class="nv ${sg === '+' ? 'up' : 'down'}">${n}</b>`);
  };
  const relicHTML =(id, cls) => `<span class="relic ${R[id].rar}${cls ? ' ' + cls : ''}" data-tip="relic|${id}" role="img" aria-label="${R[id].name}">${ICN.relic[id] || R[id].glyph}</span>`;
  Object.assign(UI, { cardHTML, relicHTML });

  /* ---------- 提示框 ---------- */
  function tipHTML(spec) {
    const p = spec.split('|');
    if (p[0] === 'card') {
      const kws = kwOf(CM.cardDesc({ id: p[1], up: +p[2] }));
      if (!kws.length) return '';
      return kws.map(k => `<div class="tk">${kwSeal(k)}<p><b>${k}</b>${esc(CM.KEYWORDS[k])}</p></div>`).join('');
    }
    if (p[0] === 'kw') return CM.KEYWORDS[p[1]] ? `<div class="tk">${kwSeal(p[1])}<p><b>${p[1]}</b>${esc(CM.KEYWORDS[p[1]])}</p></div>` : '';
    if (p[0] === 'relic') return `<h6>${R[p[1]].name}</h6><p>${rich(R[p[1]].d)}</p>`;
    if (p[0] === 'st') { const s = ST[p[1]]; return s ? `<div class="tk"><span class="st ${s[3] || p[1]}">${stGlyph(p[1])}<b>${p[2]}</b></span><p><b>${s[1]}</b>${esc(stNow(p[1], +p[2]))}</p></div>` : ''; }
    if (p[0] === 'node') { const n = NODE[p[1]]; return `<h6>${n[1]}</h6><p>${n[2]}</p>`; }
    if (p[0] === 'txt') return `<h6>${esc(p[1])}</h6>${p[2] ? `<p>${esc(p[2])}</p>` : ''}`;
    if (p[0] === 'intent' && G.combat) { const e = G.combat.enemies.find(x => x.uid === +p[1]); return e ? UI.intentTip(e) : ''; }
    return '';
  }
  let tipFor = null, tipTimer = 0;
  UI.tipIs = el => tipFor === el;
  UI.tipIn = box => !!(tipFor && box && box.contains(tipFor));
  UI.tipCard = () => (tipFor && tipFor.closest ? tipFor.closest('.card') : null);
  function showTip(el, spec) {
    const tip = $('#tip'), app = $('#app'); if (!tip) return;
    const html = tipHTML(spec || el.dataset.tip || '');
    if (!html) { hideTip(); return; }
    tipFor = el; tip.innerHTML = html; tip.hidden = false;
    const ar = app.getBoundingClientRect(), tw = tip.offsetWidth, th = tip.offsetHeight;
    let x, y;
    const hand = el.classList.contains('card') ? el.closest('#hand') : null;
    if (hand) {
      const hr = hand.getBoundingClientRect(), w = el.offsetWidth, h = el.offsetHeight;
      const cx = hr.left + (parseFloat(el.style.getPropertyValue('--x')) || 0) + w / 2;
      // 摆在放大的牌旁边：挑不压住两边人物的那一侧，尽量压低，不去盖台上的血条
      const top = hr.bottom - h * 1.42 - w * 0.32, aw = ar.right - ar.left, z0 = ar.left + aw * 0.22, z1 = ar.left + aw * 0.68;
      const cand = [cx - w * 0.71 - 8 - tw, cx + w * 0.71 + 8].filter(v => v >= ar.left + 6 && v + tw <= ar.right - 6);
      if (cand.length) {
        const out = v => Math.max(0, z0 - v) + Math.max(0, v + tw - z1);
        x = cand.sort((a, b) => out(a) - out(b))[0]; y = Math.max(top, hr.bottom - h + w * 0.15 - th);
      } else { x = ar.left + aw / 2 - tw / 2; y = ar.top + (parseFloat(root.getComputedStyle(app).fontSize) || 16) * 4.4; }
    } else {
      /* 说明框不许盖住的地方：顶栏、面板的标题、这个人物自己的血条。几个方位里挑一个不碰它们的 */
      const r = el.getBoundingClientRect(), keep = [], rectOf = q => (q && q !== el && !q.contains(el) ? q.getBoundingClientRect() : null);
      const unit = el.closest('.unit'), sh = el.closest('.sheet');
      [rectOf($('.bar')), sh && rectOf($('header', sh)), unit && rectOf($('.hpbar', unit)), unit && rectOf($('.u-name', unit))].forEach(k => k && k.width && keep.push(k));
      const mx = r.left + r.width / 2 - tw / 2, my = r.top + r.height / 2 - th / 2;
      const spots = { up: [mx, r.top - th - 8], down: [mx, r.bottom + 8], right: [r.right + 8, my], left: [r.left - tw - 8, my] };
      const order = unit && el.closest('.u-st') ? ['down', 'right', 'left', 'up'] : ['up', 'down', 'right', 'left'];
      const cost = ([px, py]) => {
        const cx = Math.max(ar.left + 6, Math.min(px, ar.right - tw - 6)), cy = Math.max(ar.top + 6, Math.min(py, ar.bottom - th - 6));
        let c = Math.abs(cx - px) + Math.abs(cy - py) > 1 && cx < r.right && cx + tw > r.left && cy < r.bottom && cy + th > r.top ? 1e6 : 0;   // 挪回屏幕里以后反倒盖住了自己指的东西
        keep.forEach(k => { const ox = Math.min(cx + tw, k.right) - Math.max(cx, k.left), oy = Math.min(cy + th, k.bottom) - Math.max(cy, k.top); if (ox > 0 && oy > 0) c += ox * oy; });
        return c;
      };
      let best = order[0], bc = Infinity;
      order.forEach(k => { const c = cost(spots[k]); if (c < bc - 0.5) { bc = c; best = k; } });
      x = spots[best][0]; y = spots[best][1];
    }
    x = Math.max(ar.left + 6, Math.min(x, ar.right - tw - 6)); y = Math.max(ar.top + 6, Math.min(y, ar.bottom - th - 6));
    tip.style.left = x - ar.left + 'px'; tip.style.top = y - ar.top + 'px';
  }
  function hideTip() { const tip = $('#tip'); if (tip) tip.hidden = true; tipFor = null; clearTimeout(tipTimer); }
  UI.hideTip = hideTip; UI.showTip = showTip;

  function toast(text) {
    const box = $('#toasts'); if (!box) return;
    const el = document.createElement('div'); el.className = 'toast'; el.textContent = text; box.appendChild(el);
    while (box.children.length > 3) box.removeChild(box.firstChild);
    setTimeout(() => el.remove(), 2700);
  }
  UI.toast = toast;

  /* ---------- 浮层 ---------- */
  function openOv(html, o) {
    o = o || {};
    const el = document.createElement('div');
    el.className = 'ov' + (o.clear ? ' clear' : '');
    el.innerHTML = html;
    el._close = o.onClose || null; el._lock = !!o.lock;
    $('#overlays').appendChild(el);
    hideTip();
    return el;
  }
  function closeOv(el, silent) { if (!el || !el.parentNode) return; el.remove(); hideTip(); if (!silent && el._close) el._close(); }
  function closeAll() { $$('#overlays .ov').forEach(el => el.remove()); hideTip(); }
  function topOv() { const l = $$('#overlays .ov'); return l[l.length - 1] || null; }
  function sheet(o) {
    return `<div class="sheet panel ${o.cls || 'mid'}">${o.x ? '<button class="x" data-act="close" aria-label="关闭">✕</button>' : ''}` +
      `<header>${o.brush ? `<h2 class="h-brush">${o.title}</h2>` : `<h2 class="h-title">${o.title}</h2>`}${o.sub ? `<p class="sub">${o.sub}</p>` : ''}${o.head || ''}</header>` +
      (o.noRule ? '' : '<div class="rule"></div>') + `<div class="scroll">${o.body || ''}</div>${o.foot ? `<footer>${o.foot}</footer>` : ''}</div>`;
  }
  Object.assign(UI, { openOv, closeOv, closeAll, sheet });

  /* 让玩家从一堆牌里挑一张。返回挑中的那张（原对象），不挑则为 null。 */
  function pickCard(o) {
    return new Promise(res => {
      let sel = null;
      const body = () => `<div class="cards-grid pick">${o.cards.map((k, i) => cardHTML(k, { attr: `data-act="pc" data-i="${i}"`, cls: o.ok && !o.ok(k) ? 'off' : '' })).join('')}</div>`;
      const foot = () => (o.skip ? `<button class="btn ghost" data-act="pc-skip">${o.skip}</button>` : '') + `<button class="btn" data-act="pc-ok" disabled>${o.confirm || '就这张'}</button>`;
      const el = openOv(sheet({ cls: 'wide' + (o.swap ? ' swap' : ''), title: o.title, sub: o.sub, head: o.head, body: body() + (o.swap ? '' : '<div class="detail" id="pc-detail"></div>'), foot: foot() }), { lock: true });
      el._acts = {
        pc(b) {
          const k = o.cards[+b.dataset.i]; if (o.ok && !o.ok(k)) return;
          sel = k; $$('.card', el).forEach(c => c.classList.toggle('sel', c === b)); $('[data-act="pc-ok"]', el).disabled = false;
          if (o.swap) { const s = $('#pc-out', el); if (s) { s.innerHTML = cardHTML(k); s.classList.add('full'); } sfx('click'); return; }
          const det = $('#pc-detail', el);
          if (o.upgrade) det.innerHTML = `<div class="updiff">${cardHTML(k)}<span class="arrow">→</span>${cardHTML({ id: k.id, up: 1 })}</div>`;
          else det.innerHTML = `<h4>${CM.cardName(k)}</h4><p>${rich(CM.cardDesc(k))}</p>`;
          det.scrollIntoView && det.scrollIntoView({ block: 'nearest' });
          sfx('click');
        },
        'pc-ok'() { if (!sel) return; closeOv(el, true); res(sel); },
        'pc-skip'() { closeOv(el, true); res(null); },
      };
    });
  }
  UI.pickCard = pickCard;
  /* 新牌到手：先进箱底，再问换下哪一张。牌组永远 30 张。咒牌不问愿不愿意，必须挤掉一张。 */
  async function placeCard(k, forced) {
    const run = G.run; if (!run || run.spare.indexOf(k) < 0) return;
    const name = CM.cardName(k);
    const out = await pickCard({
      title: forced ? `「${name}」缠进了牌组` : `「${name}」换下哪一张`,
      sub: forced ? '它得占一个位置。挑一张让给它，被挤掉的牌收进箱底' : '牌组只放 30 张。换下来的牌收进箱底，不打仗的时候随时能换回来',
      head: `<div class="swaphead"><figure>${cardHTML(k)}<figcaption>上台</figcaption></figure><span class="arrow">⇄</span><figure><div class="slot" id="pc-out"><span>在下面点一张<br>上台的牌</span></div><figcaption>进箱底</figcaption></figure></div>`,
      cards: sortCards(run.deck), ok: x => !CM.isCurse(x), skip: forced ? '' : '先收进箱底', confirm: forced ? '挤掉它' : '换下它', swap: true });
    if (out && CM.swapCards(run, k, out)) { sfx('card'); toast(`「${name}」上台，「${CM.cardName(out)}」进箱底`); }
    else if (forced) CM.forceIn(run, k);
    else toast(`「${name}」收进了箱底`);
    save(false); UI.refreshBar();
  }
  async function gainCard(id, up, forced) { const k = CM.addCard(G.run, id, up || 0); await placeCard(k, forced); return k; }
  /* 解咒：拿掉牌组里的一张咒牌，空位从箱底挑一张补上。 */
  async function uncurse(canSkip) {
    const run = G.run, curses = run.deck.filter(CM.isCurse); if (!curses.length) return false;
    const k = curses.length === 1 && !canSkip ? curses[0] : await pickCard({ title: '解哪一张', sub: '解掉之后，这一局它就不在了', cards: curses, skip: canSkip ? '不解了' : '', confirm: '解掉它' });
    if (!k) return false;
    const pool = sortCards(run.spare.filter(x => !CM.isCurse(x)));
    const fill = pool.length > 1 ? await pickCard({ title: '谁来补这个位置', sub: '从箱底挑一张上台', cards: pool, confirm: '就它' }) : pool[0] || null;
    CM.dropCard(run, k, fill);
    toast(`「${CM.cardName(k)}」解掉了${fill ? '，「' + CM.cardName(fill) + '」补上台' : ''}`);
    save(false); UI.refreshBar();
    return true;
  }
  Object.assign(UI, { placeCard, gainCard, uncurse });
  function confirmBox(title, text, yes, no) {
    return new Promise(res => {
      const el = openOv(sheet({ cls: 'narrow', title, body: `<p style="text-align:center;line-height:1.9">${text}</p>`, foot: `<button class="btn ghost" data-act="no">${no || '算了'}</button><button class="btn" data-act="yes">${yes || '好'}</button>` }), { lock: true });
      el._acts = { yes() { closeOv(el, true); res(true); }, no() { closeOv(el, true); res(false); } };
    });
  }
  UI.confirmBox = confirmBox;

  /* ---------- 存档 ---------- */
  function save(cloud) {
    const run = G.run; if (!run) return;
    const now = Date.now(); run.ms += Math.min(now - G.tick, 120000); G.tick = now;
    run.savedAt = now;
    store.set('run', run);
    if (cloud) N.saveRun(run);
    if (N.race && run.mode === 'race') N.raceState(run);
  }
  function clearSave() { store.del('run'); N.saveRun(null); N.cloudRun = null; }
  function savedRun() {
    const l = store.get('run'), c = N.cloudRun && N.cloudRun.run;
    const ok = r => r && (r.v === 1 || r.v === 2) && Array.isArray(r.deck) && !r.over && r.mode !== 'race';
    const a = ok(l) ? l : null, b = ok(c) ? c : null;
    if (a && b) return (b.savedAt || 0) > (a.savedAt || 0) ? b : a;
    return a || b;
  }
  UI.save = save;

  /* ---------- 顶栏 ---------- */
  function setLamp() { const r = G.run, app = $('#app'); if (!app) return; app.style.setProperty('--lamp', r ? (0.42 + 0.58 * Math.max(0, r.hp) / r.maxHp).toFixed(3) : '1'); }
  function barHTML() {
    const r = G.run, act = CM.ACTS[r.act];
    const hp = G.combat ? G.combat.player.hp : r.hp;
    const mode = r.mode === 'daily' ? '每日一折 · ' : r.mode === 'race' ? '对台戏 · ' : '';
    return `<div class="bar"><span class="stat hp" data-tip="txt|生命|归零就散戏。灯也跟着暗。">${A.icon.heart}<b id="bar-hp">${hp}</b>/${r.maxHp}</span>` +
      `<span class="stat gold" data-tip="txt|铜钱|在货郎那儿花。">${A.icon.coin}<b id="bar-gold">${r.gold}</b></span>` +
      `<span class="where">${mode}${act.sub} · ${act.name}${r.path.length ? ' · 第 ' + r.path.length + ' 步' : ''}</span>` +
      `<span class="relics">${r.relics.map(id => relicHTML(id)).join('')}</span>` +
      `<button class="ibtn" data-act="deck" aria-label="牌组" data-tip="txt|牌组|看上台的牌和箱底的牌。">${IC.deck}<small>${r.deck.length}${(r.spare || []).length ? '＋' + r.spare.length : ''}</small></button><button class="ibtn" data-act="settings" aria-label="设置" data-tip="txt|设置|声音、节奏，还有存档和戏谱。">${IC.gear}</button></div>`;
  }
  UI.barHTML = barHTML; UI.setLamp = setLamp;
  UI.refreshBar = () => { const b = $('.bar'); if (b && G.run) b.outerHTML = barHTML(); setLamp(); };

  /* ---------- 开场 ---------- */
  function chipHTML() {
    const s = N.status, nm = esc(N.displayName());
    const t = s === 'cloud' ? ['ok', `${nm} · 云端存档已连上`] : s === 'readonly' ? ['warn', `${nm} · 只存在这台设备`] : s === 'wait' ? ['wait', '正在认人…'] : ['warn', `${nm} · 只存在这台设备`];
    return `<button class="chip ${t[0]}" data-act="profile"><i></i><span class="seal" style="font-size:.9em">${N.profile.sigil}</span>${t[1]}</button>`;
  }
  function showTitle() {
    G.run = null; G.combat = null; closeAll(); setLamp(); UI.raceHud();
    const has = !!savedRun();
    const pl = (act, text, sub, cls, dis, icon) => `<button class="plaque${cls ? ' ' + cls : ''}" data-act="${act}"${dis ? ' disabled' : ''}>${IC[icon] || ''}<span>${text}</span>${sub ? `<small>${sub}</small>` : ''}</button>`;
    $('#view').innerHTML = `<section class="title">
      <div class="t-stage">
        <div class="t-lamp">${A.icon.flame}</div>
        <div class="t-shade l">${A.puppet(CM.ENEMIES.faceless.art, { flip: true })}</div>
        <div class="t-shade">${A.puppet(CM.ENEMIES.lampkeeper.art)}</div>
        <div class="t-verse">灯在，影在。<br>灯灭，戏散。<br><em>你是离了杆的偶，</em><br><em>要上灯阁添一把油。</em></div>
        <div class="t-hero">${A.hero()}</div>
        <div class="t-name"><h1>长明</h1><div><div class="t-sub">皮影爬塔牌戏</div><span class="seal">离杆人</span></div></div>
      </div>
      <nav class="t-menu">
        ${has ? pl('continue', '续戏', '', 'main', 0, 'play') : ''}${pl('new', '开戏', '', has ? '' : 'main', 0, 'curtain')}${pl('race', '对台戏', '联机', '', 0, 'fight')}${pl('daily', '每日一折', '', '', 0, 'sun')}${pl('board', '英雄榜', '', '', 0, 'cup')}${pl('book', '戏谱', '玩法', '', 0, 'book')}
      </nav>
      <div class="t-foot"><span id="chipbox">${chipHTML()}</span><span class="claude-row"><button class="ibtn" data-act="settings" aria-label="设置">${IC.gear}</button><claude-people></claude-people><claude-share></claude-share></span></div>
    </section>`;
  }
  UI.showTitle = showTitle;

  /* ---------- 一局的骨架 ---------- */
  function startRun(o) {
    closeAll();
    if (N.race && o.mode !== 'race') N.raceLeave();
    G.run = CM.newRun(o); G.tick = Date.now(); G.combat = null;
    sfx('gong');
    showMap(true);
  }
  function resumeRun(run) {
    closeAll();
    if (N.race) N.raceLeave();
    G.run = CM.fixRun(run); G.tick = Date.now(); G.combat = null;
    if (run.phase === 'map' || !run.node) return showMap(false);
    renderMap(); runNode();
  }
  function showMap(intro) {
    const run = G.run;
    run.phase = 'map'; run.node = null; G.combat = null;
    save(true);
    renderMap();
    if (intro) {
      const act = CM.ACTS[run.act];
      const el = openOv(`<div class="sheet panel narrow" style="text-align:center"><p class="sub" style="letter-spacing:.5em;padding-left:.5em">${act.sub}</p><h2 class="h-brush" style="font-size:5em">${act.name}</h2><div class="rule"></div><p style="line-height:2;font-size:1.1em">${act.blurb}</p><footer style="display:flex;justify-content:center;padding-top:1.2em"><button class="btn" data-act="close">上台</button></footer></div>`);
      el._acts = {};
    }
  }
  const jit = (seed, r, c, k) => ((CM.hash(seed + '|j|' + r + '|' + c + '|' + k) % 1000) / 1000 - 0.5);
  function nodePos(run, n) {
    if (n.type === 'boss') return [50, 9.2];
    return [(n.c + 0.5) / CM.MAP.COLS * 100 + jit(run.seed + run.act, n.r, n.c, 'x') * 9, 94.5 - n.r * 10.46 + jit(run.seed + run.act, n.r, n.c, 'y') * 2.4];
  }
  function renderMap() {
    const run = G.run, map = (G.map = CM.genMap(run.seed, run.act)), act = CM.ACTS[run.act];
    const open = run.phase === 'map' ? CM.reachable(run, map) : [];
    const isOpen = n => open.indexOf(n) >= 0;
    const walked = {}; run.path.forEach(k => (walked[k] = 1));
    let lines = '', nodes = '';
    const all = []; map.rows.forEach(row => row.forEach(n => n && all.push(n)));
    all.forEach(n => {
      const [x, y] = nodePos(run, n);
      const tos = n.r === CM.MAP.ROWS - 1 ? [map.boss] : n.next.map(c => map.rows[n.r + 1][c]);
      tos.forEach(t => {
        const [x2, y2] = nodePos(run, t);
        const w = walked[n.r + '-' + n.c] && walked[t.r + '-' + t.c];
        const o = run.pos && run.pos.r === n.r && run.pos.c === n.c && isOpen(t);
        lines += `<path class="ln${w ? ' walked' : ''}${o ? ' open' : ''}" d="M${x.toFixed(1)} ${y.toFixed(1)}L${x2.toFixed(1)} ${y2.toFixed(1)}"/>`;
      });
    });
    all.concat([map.boss]).forEach(n => {
      const [x, y] = nodePos(run, n), k = n.r + '-' + n.c;
      const here = run.pos && run.pos.r === n.r && run.pos.c === n.c;
      const cls = `node ${n.type}${walked[k] ? ' done' : ''}${here ? ' here' : ''}${isOpen(n) ? ' open' : ''}`;
      nodes += `<button class="${cls}" style="left:${x.toFixed(1)}%;top:${y.toFixed(1)}%" data-act="node" data-r="${n.r}" data-c="${n.c}" data-tip="node|${n.type}"${isOpen(n) ? '' : ' disabled'} aria-label="${NODE[n.type][1]}">${IC[n.type]}</button>`;
    });
    $('#view').innerHTML = `<section class="mapscreen">${barHTML()}
      <div class="body"><aside class="act-card"><h2>${act.name}</h2><div class="a-sub">${act.sub}</div><p class="a-blurb">${act.blurb}</p></aside>
      <div class="mapwrap" id="mapwrap"><div class="map"><svg class="lines" viewBox="0 0 100 100" preserveAspectRatio="none">${lines}</svg>${nodes}</div></div></div>
      <div class="legend">${Object.keys(NODE).map(k => `<span><b>${IC[k]}</b>${NODE[k][1]}</span>`).join('')}</div></section>`;
    setLamp(); UI.raceHud();
    const first = $('.node.open') || $('.node.here');
    /* 只滚地图自己这一块；scrollIntoView 会连外层一起推，把顶栏和图例压到地图上 */
    const wrap = $('#mapwrap'); if (first && wrap) wrap.scrollTop = Math.max(0, first.offsetTop - wrap.clientHeight / 2);
  }
  function enterNode(r, c) {
    const run = G.run, map = G.map; if (!run || run.phase !== 'map') return;
    const n = r === CM.MAP.ROWS ? map.boss : map.rows[r][c];
    if (!n || CM.reachable(run, map).indexOf(n) < 0) return;
    CM.enterNode(run, n);
    save(false);
    sfx(n.type === 'boss' || n.type === 'elite' ? 'gong' : 'drum');
    runNode();
  }
  function runNode() {
    const run = G.run, t = run.node.type;
    if (t === 'fight' || t === 'elite' || t === 'boss') return run.node.won ? showReward() : UI.startCombat();
    if (run.node.done) return run.node.pend && run.node.pend.length ? showEventRest() : leaveNode();
    if (t === 'chest') return showChest();
    if (t === 'rest') return showRest();
    if (t === 'shop') return showShop();
    return showEvent();
  }
  function leaveNode() { closeAll(); showMap(false); }
  Object.assign(UI, { startRun, resumeRun, showMap, renderMap, runNode, leaveNode });

  /* ---------- 战后 ---------- */
  function showReward() {
    const run = G.run, st = run.node.rw || (run.node.rw = { got: 0, card: 0, brel: 0 });
    /* 奖励只算一次，记在这一步上：刷新再续戏看到的还是同一份，不会像又发了一遍 */
    const rw = st.r || (st.r = CM.rewardFor(run));
    if (!st.got) { st.got = 1; run.gold += rw.gold; if (rw.relic) CM.gainRelic(run, rw.relic); sfx('coin'); }
    save(true);
    if ($('.combat')) renderMap();
    const boss = run.node.type === 'boss', last = boss && run.act >= run.len - 1;
    if (last) return afterReward();
    const draw = () => {
      let body = `<ul class="lines"><li>${A.icon.coin}<span>铜钱 <b class="num">+${rw.gold}</b></span></li>` +
        (rw.relic ? `<li>${relicHTML(rw.relic)}<span>行头「${R[rw.relic].name}」</span><small>${R[rw.relic].d}</small></li>` : '') + '</ul>';
      if (rw.bossRelics && rw.bossRelics.length && !st.brel) {
        body += `<p class="sub" style="text-align:center;margin:.8em 0 .2em">首领留下三件压箱底的行头，带走一件</p><div class="shoprow">${rw.bossRelics.map(id => `<div class="relicitem" data-act="brel" data-id="${id}">${relicHTML(id, 'big')}<h5>${R[id].name}</h5><p>${R[id].d}</p></div>`).join('')}</div>`;
      } else if (rw.cards.length && !st.card) {
        body += `<p class="sub" style="text-align:center;margin:.8em 0 .6em">学一招。牌组只放 30 张，学了就挑一张旧的换下去</p><div class="cards-row pick">${rw.cards.map((k, i) => cardHTML(k, { attr: `data-act="rcard" data-i="${i}"` })).join('')}</div>`;
      }
      const pending = (rw.bossRelics && rw.bossRelics.length && !st.brel) ? 'brel' : (rw.cards.length && !st.card ? 'card' : '');
      const foot = pending === 'card' ? `<button class="btn ghost" data-act="rskip">这三张都不要</button>` : pending === 'brel' ? '' : `<button class="btn" data-act="rnext">${boss ? '上楼' : '继续赶路'}</button>`;
      return sheet({ cls: 'mid', title: boss ? '压轴已破' : run.node.type === 'elite' ? '硬茬倒了' : '得胜', brush: true, body, foot });
    };
    const el = openOv(draw(), { lock: true });
    const redraw = () => { el.innerHTML = draw(); save(false); UI.refreshBar(); };
    el._acts = {
      brel(b) { CM.gainRelic(run, b.dataset.id); st.brel = 1; sfx('buff'); redraw(); },
      async rcard(b) { if (st.card) return; const k = rw.cards[+b.dataset.i]; st.card = 1; sfx('card'); await gainCard(k.id, k.up); redraw(); },
      rskip() { st.card = 1; redraw(); },
      rnext() { closeOv(el, true); afterReward(); },
    };
    UI.refreshBar();
  }
  function afterReward() {
    const run = G.run;
    if (run.node.type === 'boss') {
      if (CM.afterBoss(run)) { sfx('gong'); return showMap(true); }
      return finishRun();
    }
    leaveNode();
  }
  UI.showReward = showReward;

  function showChest() {
    const run = G.run, rw = CM.rewardFor(run);
    run.gold += rw.gold; if (rw.relic) CM.gainRelic(run, rw.relic);
    run.node.done = 1; save(false); sfx('coin'); UI.refreshBar();
    const el = openOv(sheet({ cls: 'narrow', title: '戏箱', brush: true, sub: '箱盖没锁。里面的东西归你了。',
      body: `<ul class="lines"><li>${A.icon.coin}<span>铜钱 <b class="num">+${rw.gold}</b></span></li>${rw.relic ? `<li>${relicHTML(rw.relic)}<span>行头「${R[rw.relic].name}」</span><small>${R[rw.relic].d}</small></li>` : ''}</ul>`,
      foot: `<button class="btn" data-act="go">合上箱盖</button>` }), { lock: true });
    el._acts = { go() { leaveNode(); } };
  }

  function showRest() {
    const run = G.run, heal = CM.restHeal(run), noHeal = CM.has(run, 'mask'), canHone = run.deck.some(CM.canUpgrade);
    /* 戴着无常面具、牌又都磨过了：两样都做不了，得给一条出路，不然这一局就卡在这儿 */
    const el = openOv(sheet({ cls: 'mid', title: '歇脚', brush: true, body: `<div class="scene"><div class="glyphbox"><span>${ICN.scene.rest || '茶'}</span></div><div class="text"><p class="story">幕后有一张条凳，一壶温着的茶。锣鼓声隔着几层布，听起来很远。</p><div class="opts">
      <button class="opt" data-act="tea"${noHeal ? ' disabled' : ''}><b>喝茶</b><span>${noHeal ? '戴着无常面具，喝不下去' : run.hp >= run.maxHp ? '你没受伤，喝一口只是歇歇' : `回复 ${Math.min(heal, run.maxHp - run.hp)} 点生命`}</span></button>
      <button class="opt" data-act="hone"${canHone ? '' : ' disabled'}><b>磨戏</b><span>${canHone ? '挑一张牌升级' : '牌都磨过了，没有能再磨的'}</span></button>${noHeal && !canHone ? `
      <button class="opt" data-act="leave"><b>坐一会儿就走</b><span>什么也不做，接着赶路</span></button>` : ''}</div></div></div>` }), { lock: true });
    el._acts = {
      leave() { run.node.done = 1; leaveNode(); },
      tea() { CM.heal(run, heal); run.node.done = 1; sfx('heal'); toast('缓过来了'); leaveNode(); },
      async hone() {
        const k = await pickCard({ title: '磨哪一出', sub: '升级后的牌名后面多一个＋', cards: run.deck, ok: CM.canUpgrade, upgrade: true, skip: '再想想', confirm: '磨它' });
        if (!k) return;
        k.up = 1; run.node.done = 1; sfx('buff'); toast('「' + CM.cardName(k) + '」磨好了'); leaveNode();
      },
    };
  }

  function showShop() {
    const run = G.run, sh = run.node.shop || (run.node.shop = CM.shopFor(run)), sold = run.node.sold || (run.node.sold = []);
    const pr = p => CM.price(run, p);
    const priceTag = p => `<span class="price${run.gold < p ? ' no' : ''}">${A.icon.coin}${p}</span>`;
    const draw = () => sheet({ cls: 'wide shop', title: '货郎', brush: true, x: false, sub: `影子里伸出一副担子。“随便看，都是好东西。”　你有 <b style="color:var(--gold)">${run.gold}</b> 铜钱`,
      body: `<div class="shopgrid"><div class="shoprow pick">${sh.cards.map((k, i) => `<div class="priced${sold.indexOf('c' + i) >= 0 ? ' sold' : ''}">${cardHTML(k, { attr: `data-act="buyc" data-i="${i}"`, cls: run.gold < pr(k.price) ? 'off' : '' })}${priceTag(pr(k.price))}</div>`).join('')}</div>
        <div class="shoprow">${sh.relics.map((x, i) => `<div class="priced${sold.indexOf('r' + i) >= 0 ? ' sold' : ''}"><div class="relicitem" data-act="buyr" data-i="${i}">${relicHTML(x.id, 'big')}<h5>${R[x.id].name}</h5><p>${R[x.id].d}</p></div>${priceTag(pr(x.price))}</div>`).join('')}
        <div class="priced${sold.indexOf('x') >= 0 ? ' sold' : ''}"><div class="relicitem${run.deck.some(CM.isCurse) ? '' : ' off'}" data-act="buyx"><span class="relic s big">${ICN.misc.uncurse || '解'}</span><h5>解咒</h5><p>拿掉牌组里的一张咒牌，空位从箱底补一张。</p></div>${priceTag(pr(run.removeCost))}</div></div></div>`,
      foot: `<button class="btn" data-act="go">走了</button>` });
    const el = openOv(draw(), { lock: true });
    const redraw = () => { el.innerHTML = draw(); save(false); UI.refreshBar(); };
    const pay = p => { if (run.gold < p) { toast('铜钱不够'); return false; } run.gold -= p; sfx('coin'); return true; };
    el._acts = {
      async buyc(b) { const i = +b.dataset.i, k = sh.cards[i]; if (sold.indexOf('c' + i) >= 0 || !pay(pr(k.price))) return; sold.push('c' + i); const nk = CM.addCard(run, k.id, k.up); redraw(); await placeCard(nk); redraw(); },
      buyr(b) { const i = +b.dataset.i, x = sh.relics[i]; if (sold.indexOf('r' + i) >= 0 || !pay(pr(x.price))) return; CM.gainRelic(run, x.id); sold.push('r' + i); toast('买下「' + R[x.id].name + '」'); redraw(); },
      async buyx() {
        if (sold.indexOf('x') >= 0) return;
        if (!run.deck.some(CM.isCurse)) return toast('牌组里没有咒牌');
        const p = pr(run.removeCost); if (run.gold < p) return toast('铜钱不够');
        if (!(await uncurse(true))) return;
        run.gold -= p; run.removeCost += 25; sold.push('x'); sfx('coin'); redraw();
      },
      go() { run.node.done = 1; leaveNode(); },
    };
  }

  function showEvent() {
    const run = G.run, ev = CM.eventFor(run);
    const el = openOv(sheet({ cls: 'mid', title: ev.name, brush: true, body: `<div class="scene"><div class="glyphbox"><span>${ICN.scene[ev.id] || ev.glyph}</span></div><div class="text"><p class="story">${ev.text}</p><div class="opts" id="ev-opts">${ev.opts.map((o, i) => `<button class="opt" data-act="evo" data-i="${i}"${o.need && !o.need(run) ? ' disabled' : ''}><b>${o.t}</b><span>${o.d}</span></button>`).join('')}</div></div></div>` }), { lock: true });
    el._acts = {
      async evo(b) {
        const o = ev.opts[+b.dataset.i]; if (o.need && !o.need(run)) return;
        if (run.evSeen.indexOf(ev.id) < 0) run.evSeen.push(ev.id);
        run.node.done = 1;
        const res = CM.runOps(run, o.ops, CM.rngFor(run, 'evr|' + run.act + '|' + run.node.r + '|' + run.node.c));
        /* 还要玩家挑牌才算完的事先记进存档：挑到一半页面没了，续戏时接着挑，不会白丢 */
        run.node.evn = ev.name;
        run.node.pend = res.pending.filter(p => p.k !== 'gain').map(p => p.k === 'rare' ? { k: p.k, cards: p.cards } : { k: p.k });
        save(false); sfx('click'); UI.refreshBar();
        await settle(res.pending, res.log);
        evDone(el, res.log);
      },
      go() { leaveNode(); },
    };
  }
  async function settle(list, log) {
    const run = G.run, nd = run.node;
    for (const p of list) {
      if (p.k === 'remove') { if (await uncurse(false)) log.push('解掉了一张咒牌'); }
      if (p.k === 'gain') await placeCard(p.card, p.forced);
      if (p.k === 'upgrade') { if (run.deck.some(CM.canUpgrade)) { const k = await pickCard({ title: '磨哪一出', cards: run.deck, ok: CM.canUpgrade, upgrade: true, confirm: '磨它' }); if (k) { k.up = 1; log.push('「' + CM.cardName(k) + '」磨好了'); } } }
      if (p.k === 'rare') { const k = await pickCard({ title: '学哪一手绝活', cards: p.cards, confirm: '学这个' }); if (k) { const nk = CM.addCard(run, k.id, k.up); if (nd.pend) nd.pend.shift(); save(false); await placeCard(nk); log.push('学会了「' + CM.cardName(k) + '」'); continue; } }
      if (p.k !== 'gain' && nd.pend) { nd.pend.shift(); save(false); }
    }
    delete nd.pend;
    save(false); UI.refreshBar();
  }
  function evDone(el, log) {
    const box = $('#ev-opts', el); if (!box) return;
    box.innerHTML = `<ul class="lines">${(log.length ? log : ['什么也没发生。']).map(t => `<li><span>${esc(t)}</span></li>`).join('')}</ul><div style="display:flex;justify-content:flex-end;margin-top:.6em"><button class="btn" data-act="go">继续赶路</button></div>`;
  }
  /* 续戏时，奇遇里还没挑完的牌接着挑 */
  async function showEventRest() {
    const run = G.run, log = [];
    const el = openOv(sheet({ cls: 'mid', title: run.node.evn || '奇遇', brush: true, body: `<div class="scene"><div class="text"><p class="story">上回这桩事办到一半，接着把它了结。</p><div class="opts" id="ev-opts"></div></div></div>` }), { lock: true });
    el._acts = { go() { leaveNode(); } };
    await settle(run.node.pend.slice(), log);
    evDone(el, log.length ? log : ['这桩事了结了。']);
  }

  /* ---------- 散戏 ---------- */
  function finishRun() {
    const run = G.run, won = run.over === 'won';
    save(false);
    const rec = N.recordRun(run);
    if (N.race && run.mode === 'race') N.raceState(run);
    store.del('run'); if (run.mode !== 'race') { N.saveRun(null); N.cloudRun = null; }
    G.combat = null; closeAll(); renderMap();
    sfx(won ? 'win' : 'lose');
    const app = $('#app'); app.style.setProperty('--lamp', won ? '1' : '.25');
    const t = Math.round(run.ms / 1000), tm = Math.floor(t / 60) + ' 分 ' + (t % 60) + ' 秒';
    const act = CM.ACTS[Math.min(run.act, CM.ACTS.length - 1)];
    const el = openOv(`<div class="sheet panel mid finale ${won ? 'won' : 'dead'}"><p class="sub" style="letter-spacing:.4em">${won ? (run.len === 1 ? '这一折演完了' : '灯阁') : `${act.sub} · ${act.name}`}</p>
      <div class="big">${won ? (run.len === 1 ? '满堂彩' : '长明不灭') : '戏散了'}</div>
      <p style="line-height:1.9;margin-top:.4em">${won ? (run.len === 1 ? '台下有人叫了一声好。灯还亮着。' : '你把自己的影子添进了灯里。幕又亮了起来，比从前更亮。') : '你的边缘一点点淡下去，最后只剩幕上一块发白的印子。'}</p>
      <div class="statgrid"><div><b>${run.floor}</b><span>走了几步</span></div><div><b>${run.stats.kills}</b><span>放倒几个</span></div><div><b>${run.deck.length + (run.spare || []).length}</b><span>拿到的牌</span></div><div><b style="font-size:1.2em;line-height:1.45">${tm}</b><span>用时</span></div></div>
      <p class="score">得分<b>${rec.score}</b>${rec.better ? '<span class="seal" style="font-size:.7em">新纪录</span>' : ''}</p>
      <div id="race-result"></div>
      <footer style="display:flex;justify-content:center;gap:1em;flex-wrap:wrap;padding-top:1.2em"><button class="btn ghost" data-act="home">回戏台口</button>${run.mode === 'race' ? (N.race ? '<button class="btn" data-act="troupe">回戏班</button>' : '') : '<button class="btn" data-act="again">再来一场</button>'}</footer></div>`, { lock: true });
    el._acts = { home() { showTitle(); }, troupe() { showTitle(); showRace(); }, again() { run.mode === 'daily' ? startRun({ seed: 'D' + N.today(), mode: 'daily', len: 1 }) : startRun({ seed: CM.randomSeed(), mode: 'solo', len: 3 }); } };
    UI.raceHud(); UI.raceResult();
  }
  UI.finishRun = finishRun;

  /* ---------- 牌组、戏谱、设置 ---------- */
  const sortCards = list => list.slice().sort((a, b) => { const o = { atk: 0, skl: 1, pow: 2, sta: 3, cur: 4 }; return o[C[a.id].type] - o[C[b.id].type] || CM.cardCost(a) - CM.cardCost(b) || a.id.localeCompare(b.id) || b.up - a.up; });
  function showCards(title, list, sub) {
    const el = openOv(sheet({ cls: 'wide', title, sub: sub || `共 ${list.length} 张`, x: true, body: list.length ? `<div class="cards-grid">${sortCards(list).map(k => cardHTML(k)).join('')}</div>` : '<p class="sub" style="text-align:center;padding:2em">空的。</p>' }));
    el._acts = {};
  }
  UI.showCards = showCards;
  UI.sortCards = sortCards;
  /* 牌组页：左边是上台的 30 张，右边是箱底。点一张上台的、再点一张箱底的，两张对调。打仗的时候只能看。 */
  function showDeck() {
    const run = G.run; if (!run) return;
    const lock = !!G.combat;
    let sel = null;
    const cell = (k, from, i) => cardHTML(k, { attr: `data-act="dk" data-from="${from}" data-i="${i}"`, cls: (sel && sel.k === k ? 'sel' : '') + (lock || (from === 'deck' && CM.isCurse(k)) ? ' fixed' : '') });
    const grid = (list, from) => `<div class="cards-grid pick">${sortCards(list).map(k => cell(k, from, list.indexOf(k))).join('')}</div>`;
    const hint = () => lock ? '正在打，这一场打完才能换牌' : !run.spare.length ? '箱底还没有牌。以后点一张上台的、再点一张箱底的，两张就对调'
      : sel ? (sel.from === 'deck' ? '再点一张箱底的牌，和它对调' : '再点一张上台的牌，和它对调') : '点一张上台的牌，再点一张箱底的牌，两张对调';
    const html = () => sheet({ cls: 'wide deckman' + (sel ? ' aim-' + (sel.from === 'deck' ? 'spare' : 'deck') : ''), title: '牌组', sub: `你拿到过的牌一共 ${run.deck.length + run.spare.length} 张`, x: true,
      body: `<section class="dk"><h4 class="dk-h"><b>上台</b><span>${run.deck.length} 张 · 打仗时摞成牌库</span></h4>${grid(run.deck, 'deck')}</section>` +
        `<section class="dk spare"><h4 class="dk-h"><b>箱底</b><span>${run.spare.length} 张 · 拿到了但没上台</span></h4>${run.spare.length ? grid(run.spare, 'spare') : '<p class="dk-empty">还是空的。<br>学来的、买来的牌，没上台的都收在这儿。</p>'}</section>`,
      foot: `<p class="dk-hint">${hint()}</p>` });
    const el = openOv(html());
    const redraw = () => { const ys = $$('.dk', el).map(d => d.scrollTop); el.innerHTML = html(); $$('.dk', el).forEach((d, i) => { d.scrollTop = ys[i] || 0; }); };
    el._acts = {
      dk(b) {
        if (lock) return;
        const from = b.dataset.from, k = (from === 'deck' ? run.deck : run.spare)[+b.dataset.i]; if (!k) return;
        if (from === 'deck' && CM.isCurse(k)) return toast('咒牌换不下去，得找货郎解');
        if (sel && sel.k === k) sel = null;
        else if (sel && sel.from !== from) {
          const up = from === 'spare' ? k : sel.k, down = from === 'deck' ? k : sel.k;
          if (CM.swapCards(run, up, down)) { sfx('card'); toast(`「${CM.cardName(up)}」上台，「${CM.cardName(down)}」进箱底`); save(false); UI.refreshBar(); }
          sel = null;
        } else { sel = { k, from }; sfx('click'); }
        redraw();
      },
    };
  }
  UI.showDeck = showDeck;

  function showBook(tab) {
    tab = tab || 'how';
    const tabs = [['how', '玩法'], ['kw', '词条'], ['cards', '戏牌'], ['relics', '行头'], ['foes', '群偶']];
    const body = () => {
      if (tab === 'how') return `<div class="howto">${[
        ['curtain', '这出戏', '大幕后头只有一盏长明灯。灯亮着，幕上的影子就活着。灯油快干了，你是一只挣断了杆子的偶，要爬上灯阁去添油。'],
        ['boss', '怎么走', '一局三折。每一折是一张岔路图，从下往上挑一条路，打倒压轴的首领才能上楼。生命不会自己回满。'],
        ['fight', '怎么打', '每回合 3 点火，抽 5 张牌。打牌花火，打完就结束回合。对手头顶的牌子写着它下一步要干什么。'],
        ['event', '牵丝', '这出戏的窍门。往对手身上系线，线越多，你每一下打得越疼。连打几下的牌和它最配。'],
        ['deck', '牌库', '上台的牌永远是 30 张。打出去的和没打的，都按先后塞回最底下。有的牌和对手会把顺序打乱。'],
        ['chest', '攒家当', '打赢了学新牌，硬茬和戏箱给行头。新牌到手，换下一张旧的，或者先收进箱底。歇脚时可以磨牌。'],
        ['play', '怎么点', '电脑：点牌打出，要选对手的再点对手。数字键出牌，E 结束回合。手机：先点一下看清，再点一下打出。'],
        ['cup', '对台戏和每日一折', '对台戏是和朋友拿同一张戏单比谁走得远。每日一折每天一张戏单，只演第一折，成绩上榜。'],
      ].map(x => `<section><i>${IC[x[0]]}</i><div><h4>${x[1]}</h4><p>${x[2]}</p></div></section>`).join('')}</div>`;
      if (tab === 'kw') return `<div class="kwlist">${Object.keys(CM.KEYWORDS).map(k => `<div>${kwSeal(k)}<b>${k}</b>${esc(CM.KEYWORDS[k])}</div>`).join('')}</div>`;
      if (tab === 'cards') return `<div class="cards-grid">${sortCards(Object.keys(C).filter(id => C[id].rar !== 'x').map(id => ({ id, up: 0 }))).map(k => cardHTML(k)).join('')}</div>`;
      if (tab === 'relics') return `<div class="shoprow">${Object.keys(R).map(id => `<div class="relicitem" style="cursor:default">${relicHTML(id, 'big')}<h5>${R[id].name}</h5><p>${R[id].d}</p></div>`).join('')}</div>`;
      return `<div class="bestiary">${Object.keys(CM.ENEMIES).map(k => { const e = CM.ENEMIES[k]; return `<div class="beast"><div class="fig">${A.puppet(e.art)}</div><h5>${e.name}</h5><small>${e.boss ? '首领' : e.elite ? '硬茬' : '　'}</small></div>`; }).join('')}</div>`;
    };
    const html = () => sheet({ cls: 'wide', title: '戏谱', brush: true, x: true, noRule: true, head: `<div class="tabs">${tabs.map(t => `<button data-act="tab" data-t="${t[0]}" class="${t[0] === tab ? 'on' : ''}">${t[1]}</button>`).join('')}</div>`, body: body() });
    const el = openOv(html());
    el._acts = { tab(b) { tab = b.dataset.t; el.innerHTML = html(); sfx('click'); } };
  }

  function applySettings() {
    const app = $('#app'); if (!app) return;
    G.spd = G.settings.fast ? 0.5 : 1;
    app.style.setProperty('--spd', G.spd);
    app.classList.toggle('calm', !!G.settings.calm);
  }
  UI.applySettings = applySettings;
  function showSettings() {
    const s = G.settings, inRun = !!G.run && !G.run.over;
    const row = (k, t, d) => `<div class="toggle"><span>${t}<small>${d}</small></span><button class="switch${s[k] ? ' on' : ''}" data-act="tg" data-k="${k}" role="switch" aria-checked="${!!s[k]}" aria-label="${t}"></button></div>`;
    const html = () => sheet({ cls: 'narrow', title: '设置', x: true, body: row('sfx', '锣鼓点', '出牌、挨打时的声音') + row('fast', '快节奏', '动画加快一倍') + row('calm', '稳一点', '关掉灯的晃动和偶的摇摆'),
      foot: inRun ? `<button class="btn ghost small" data-act="book">戏谱</button><button class="btn ghost small" data-act="home">存档并回戏台口</button><button class="btn ghost small" data-act="quit">弃演这一局</button>` : '' });
    const el = openOv(html());
    el._acts = {
      tg(b) { s[b.dataset.k] = !s[b.dataset.k]; store.set('settings', s); applySettings(); if (s.sfx) wakeAudio(); el.innerHTML = html(); sfx('click'); },
      book() { showBook(); },
      home() { if (G.busy) return toast('等这一下打完'); save(true); showTitle(); },
      async quit() { if (G.busy) return toast('等这一下打完'); if (!(await confirmBox('弃演', '这一局就到这儿，算作散戏。确定吗？', '弃演', '接着演'))) return; G.run.over = 'dead'; finishRun(); },
    };
  }

  /* ---------- 戏牌（账号） ---------- */
  function accountNote() {
    const s = N.status;
    if (s === 'cloud') return `<div class="note"><b>云端存档已连上。</b>你的戏牌、进行中的那一局和榜上的成绩，都记在你现在登录的这个 Claude 账号下，换一台设备用同一个账号打开这一页就能接着演。这里没有另设用户名和密码。</div>`;
    if (s === 'wait') return `<div class="note">正在确认你是谁，稍等一下。这期间照常能玩，进度先记在这台设备上。</div>`;
    if (s === 'readonly') return `<div class="note warn"><b>认得出你，但这一页没给你写云端的权限。</b>所以戏牌和进度只存在这台设备的浏览器里，成绩也上不了榜。请这一页的主人在分享里把你设成可以编辑的人，就能存到云端。</div>`;
    return `<div class="note warn"><b>现在只能存在这台设备上。</b>没有连上账号（可能是没登录，或者是从公开链接进来的）。照常能玩，但换设备不会跟着走，成绩也上不了榜。</div>`;
  }
  function showProfile() {
    const p = N.profile;
    const html = () => sheet({ cls: 'narrow', title: '戏牌', brush: true, x: true, body: `
      <div class="field"><label for="pf-name">艺名</label><input id="pf-name" maxlength="12" value="${esc(p.name)}" placeholder="无名氏" autocomplete="off"></div>
      <div class="field"><label>印记</label><div class="sigils">${N.SIGILS.map(g => `<button data-act="sig" data-g="${g}" class="${g === p.sigil ? 'on' : ''}">${g}</button>`).join('')}</div></div>
      <div class="statgrid" style="grid-template-columns:repeat(3,1fr)"><div><b>${p.runs}</b><span>演过几局</span></div><div><b>${p.wins}</b><span>演到底</span></div><div><b>${p.best}</b><span>最高得分</span></div></div>
      ${accountNote()}`, foot: `<button class="btn" data-act="pf-save">记下</button>` });
    const el = openOv(html());
    el._acts = {
      sig(b) { p.sigil = b.dataset.g; const v = $('#pf-name', el).value; el.innerHTML = html(); $('#pf-name', el).value = v; },
      'pf-save'() { p.name = N.cleanName($('#pf-name', el).value); N.saveProfile(); closeOv(el); toast('戏牌记下了'); },
    };
  }

  /* ---------- 榜 ---------- */
  async function showBoard() {
    let tab = 'all', rows = null, state = 'load';
    const html = () => {
      let body;
      if (state === 'load') body = '<p class="sub" style="text-align:center;padding:2.5em">正在翻榜…</p>';
      else if (!rows) body = `<div class="note warn">现在读不到榜。${N.db ? '可能是网络慢，过一会儿再来看。' : '榜存在云端，要登录了 Claude 账号、并且这一页的主人把你加进来才看得到。'}</div>`;
      else {
        const day = N.today();
        const list = (tab === 'all' ? rows.filter(r => r.best > 0).sort((a, b) => b.best - a.best) : rows.filter(r => r.daily && r.daily.day === day).sort((a, b) => b.daily.score - a.daily.score)).slice(0, 50);
        body = list.length ? `<table class="board"><thead><tr><th>名次</th><th>艺名</th><th>得分</th><th>走到</th><th>${tab === 'all' ? '演到底' : ''}</th></tr></thead><tbody>${list.map((r, i) => { const d = tab === 'all' ? { score: r.best, floor: r.bestFloor, won: r.bestWon } : r.daily; return `<tr class="${r.id === N.uid ? 'me' : ''}"><td class="n">${i + 1}</td><td><span class="seal" style="font-size:.85em;margin-right:.5em">${r.sigil}</span>${esc(r.name)}</td><td>${d.score}</td><td>第 ${d.floor} 步${d.won ? ' · 通' : ''}</td><td>${tab === 'all' ? r.wins + ' 次' : ''}</td></tr>`; }).join('')}</tbody></table>` : `<p class="sub" style="text-align:center;padding:2.5em">${tab === 'all' ? '榜上还没有人。演完一局就能上榜。' : '今天还没有人演完每日一折。'}</p>`;
        if (!N.canCloud()) body += `<div class="note warn">你现在的成绩只存在这台设备上，不会出现在榜里。详情见戏牌。</div>`;
      }
      return sheet({ cls: 'mid', title: '英雄榜', brush: true, x: true, noRule: true, head: `<div class="tabs"><button data-act="tab" data-t="all" class="${tab === 'all' ? 'on' : ''}">总榜</button><button data-act="tab" data-t="day" class="${tab === 'day' ? 'on' : ''}">今日一折</button></div>`, body });
    };
    const el = openOv(html());
    el._acts = { tab(b) { tab = b.dataset.t; el.innerHTML = html(); } };
    rows = await N.fetchBoard(); state = 'done';
    if (el.parentNode) el.innerHTML = html();
  }

  /* ---------- 对台戏 ---------- */
  let lobby = null;
  function raceBody() {
    const race = N.race;
    if (!N.room) {
      return `<div class="note warn"><b>这里连不上联机。</b>${N.status === 'wait' ? '还在连接，等几秒再打开看看。' : '对台戏要靠这一页的实时通道，只对登录了 Claude 账号、并且被这一页的主人邀请进来的人开放。从公开链接进来、或者没登录，就连不上。'}单机、每日一折都不受影响。</div>`;
    }
    if (!race) {
      return `<p style="line-height:1.9;margin-bottom:.8em">和朋友拿<b>同一张戏单</b>各演各的：地图、对手、奖励全都一样，看谁走得远。途中可以冲对方喝三声倒彩，给人家牌库里塞废牌。</p>
        <div class="field"><label for="rc-code">戏班暗号</label><input id="rc-code" maxlength="8" placeholder="朋友给你的暗号" autocomplete="off" autocapitalize="off"><button class="btn small" data-act="rc-join">进班</button></div>
        <div class="rule"></div><div style="text-align:center"><button class="btn gold" data-act="rc-new">我来搭台</button><p class="sub" style="margin-top:.6em">搭好台会得到一个暗号，发给朋友。</p></div>
        <div class="note">对方也要能打开这一页并且登录 Claude：请先用分享把朋友邀请进来。<span class="claude-row" style="display:inline-flex;margin-left:.6em;vertical-align:middle"><claude-share></claude-share></span></div>`;
    }
    if (race.err) return `<div class="note warn">和戏班的连接断了。关掉这个窗口重新进一次。</div>`;
    const cfg = race.cfgSeen || race.cfg;
    return `<p class="sub" style="text-align:center;letter-spacing:.3em">戏班暗号</p><div class="roomcode">${esc(race.code.toUpperCase())}</div>
      <ul class="peers">${race.peers.map(p => `<li class="${p.isMe ? 'me' : ''}"><span class="seal">${p.sigil}</span><span>${esc(p.name)}${p.isMe ? '（你）' : ''}</span><small>${p.peer === race.hostPeer ? '班主' : '已到'}</small></li>`).join('') || '<li><span>正在进班…</span></li>'}</ul>
      ${race.amHost || (race.host && !race.hostPeer) ? `<div class="tabs" style="margin:.4em 0 1em"><button data-act="rc-len" data-n="1" class="${cfg && cfg.len === 1 ? 'on' : ''}">折子戏（一折，约十分钟）</button><button data-act="rc-len" data-n="3" class="${cfg && cfg.len === 3 ? 'on' : ''}">全本（三折）</button></div>
        <div style="text-align:center"><button class="btn gold" data-act="rc-start">开锣</button><p class="sub" style="margin-top:.6em">${race.peers.length < 2 ? '还没有别人进来。也可以先自己开锣，后到的人用同一张戏单追。' : '人齐了就开锣。'}</p></div>`
      : `<p class="sub" style="text-align:center;padding:.6em">${race.hostPeer ? `等班主开锣。这一场是${cfg && cfg.len === 3 ? '全本（三折）' : '折子戏（一折）'}。` : '这个暗号下还没有班主。让搭台的人先进来，或者换个暗号。'}</p>`}`;
  }
  function showRace() {
    const html = () => sheet({ cls: 'narrow', title: '对台戏', brush: true, x: true, body: raceBody(), foot: N.race ? `<button class="btn ghost small" data-act="rc-leave">退班</button>` : '' });
    const el = (lobby = openOv(html(), { onClose() { lobby = null; if (N.race && !(G.run && G.run.mode === 'race')) N.raceLeave(); } }));
    el._redraw = () => { const inp = $('#rc-code', el), v = inp ? inp.value : null, f = inp && document.activeElement === inp; el.innerHTML = html(); const i2 = $('#rc-code', el); if (i2 && v != null) { i2.value = v; if (f) i2.focus(); } };
    const join = async (code, host) => {
      try { await N.raceJoin(code, host); } catch (e) { toast(e.message === 'badcode' ? '暗号至少三位，只用字母和数字' : '进不去，这里连不上联机'); }
      if (el.parentNode) el._redraw();
    };
    el._acts = {
      'rc-new'() { join(N.raceCode(), true); },
      'rc-join'() { join($('#rc-code', el).value, false); },
      'rc-len'(b) { N.raceSetLen(+b.dataset.n); },
      'rc-start'() { N.raceStart(); },
      'rc-leave'() { N.raceLeave(); el._redraw(); },
    };
  }
  UI.raceHud = () => {
    const app = $('#app'); if (!app) return;
    let hud = $('#racehud');
    const run = G.run, race = N.race;
    if (!race || !run || run.mode !== 'race') { if (hud) hud.remove(); return; }
    if (!hud) { hud = document.createElement('div'); hud.id = 'racehud'; hud.className = 'racehud'; app.appendChild(hud); }
    const rows = race.peers.filter(p => p.isMe || (p.st && p.st.id === race.startedId)).sort((a, b) => (b.st ? b.st.score : 0) - (a.st ? a.st.score : 0));
    hud.innerHTML = rows.map(p => { const st = p.st || { floor: run.floor, hp: run.hp, state: 'play' }; return `<div class="rv${p.isMe ? ' me' : ''}${st.state === 'dead' ? ' out' : ''}"><span class="seal" style="font-size:.85em">${p.sigil}</span><span>${esc(p.name)}</span><b>${st.state === 'won' ? '演完' : st.state === 'dead' ? '散戏' : '第 ' + st.floor + ' 步'}</b>${st.state === 'play' ? `<span>♥${st.hp}</span>` : ''}</div>`; }).join('') +
      (rows.length > 1 && !run.over ? `<div class="rv"><button data-act="boo"${race.boo >= 3 ? ' disabled' : ''}>喝倒彩（还剩 ${3 - race.boo} 声）</button></div>` : '');
  };
  UI.raceResult = () => {
    const box = $('#race-result'), race = N.race, run = G.run; if (!box || !race || !run || run.mode !== 'race') return;
    const rank = { won: 2, play: 1, dead: 0 };
    const rows = race.peers.filter(p => p.st && p.st.id === race.startedId).sort((a, b) => (b.st.state === 'won') - (a.st.state === 'won') || b.st.score - a.st.score || rank[b.st.state] - rank[a.st.state]);
    box.innerHTML = `<div class="rule"></div><table class="board"><tbody>${rows.map((p, i) => `<tr class="${p.isMe ? 'me' : ''}"><td class="n">${i + 1}</td><td><span class="seal" style="font-size:.85em;margin-right:.5em">${p.sigil}</span>${esc(p.name)}</td><td>${p.st.score} 分</td><td>${p.st.state === 'won' ? '演完了' : p.st.state === 'dead' ? '散戏于第 ' + p.st.floor + ' 步' : '还在演，第 ' + p.st.floor + ' 步'}</td></tr>`).join('')}</tbody></table>`;
  };
  N.on((type, data) => {
    if (type === 'net') { const b = $('#chipbox'); if (b) b.innerHTML = chipHTML(); if (lobby) lobby._redraw(); }
    if (type === 'race') { if (lobby) lobby._redraw(); UI.raceHud(); UI.raceResult(); }
    if (type === 'race-start') {
      if (G.busy) return;
      if (G.run && !G.run.over && G.run.mode !== 'race') save(true);
      lobby = null;
      startRun({ seed: data.seed, mode: 'race', len: data.len });
      toast('开锣了。同一张戏单，看谁走得远');
    }
  });

  /* ---------- 事件总线 ---------- */
  const ACT = {
    close(b) { const ov = b.closest('.ov'); if (ov) closeOv(ov); },
    async new() { if (savedRun() && !(await confirmBox('开一局新的', '手上还有一局没演完。开新的会把它盖掉。', '开新的', '留着'))) return; clearSave(); startRun({ seed: CM.randomSeed(), mode: 'solo', len: 3 }); },
    continue() { const r = savedRun(); if (r) resumeRun(r); else showTitle(); },
    async daily() {
      const day = N.today(), d = N.profile.daily;
      if (savedRun() && !(await confirmBox('每日一折', '手上还有一局没演完。开每日一折会把它盖掉。', '开', '留着'))) return;
      if (d && d.day === day && !(await confirmBox('每日一折', `今天你已经演过了，最好成绩 ${d.score} 分。同一张戏单可以再演，榜上只记最高的一次。`, '再演一次', '算了'))) return;
      clearSave(); startRun({ seed: 'D' + day, mode: 'daily', len: 1 });
    },
    race() { showRace(); }, board() { showBoard(); }, book() { showBook(); }, profile() { showProfile(); }, settings() { showSettings(); },
    deck() { if (G.run) showDeck(); },
    node(b) { enterNode(+b.dataset.r, +b.dataset.c); },
    boo() { if (N.raceBoo()) { toast('你冲对面喝了一声倒彩'); sfx('debuff'); } },
  };
  UI.ACT = ACT;
  function onClick(ev) {
    wakeAudio();
    const b = ev.target.closest('[data-act]');
    const ov = ev.target.closest('.ov');
    if (!b) {
      if (ov && ev.target === ov && !ov._lock) closeOv(ov);
      if (UI.combatBlank) UI.combatBlank(ev);
      return;
    }
    if (b.disabled || b.classList.contains('off')) return;
    const name = b.dataset.act;
    const host = b.closest('.ov');
    if (host && host._acts && host._acts[name]) return host._acts[name](b, ev);
    if (ACT[name]) return ACT[name](b, ev);
  }
  UI.mount = () => {
    const app = $('#app');
    app.insertAdjacentHTML('afterbegin', `<svg class="defs" aria-hidden="true"><defs>${A.defs()}</defs></svg>`);
    $('.cloth .weave').style.backgroundImage = A.screenTexture();
    applySettings();
    app.addEventListener('click', onClick);
    app.addEventListener('pointerdown', ev => { G.touch = ev.pointerType === 'touch' || ev.pointerType === 'pen'; }, true);
    app.addEventListener('mouseover', ev => { if (G.touch) return; let t = ev.target.closest('[data-tip]'); if (t && t.closest('#hand')) { const cd = t.closest('.card'); if (!cd || !(cd.classList.contains('hov') || cd.classList.contains('sel'))) t = null; } if (t) { if (t !== tipFor) showTip(t); } else if (tipFor) hideTip(); });
    app.addEventListener('mouseleave', hideTip);
    /* 点了以后画面常常整块重画：说明框指的东西要是已经不在了，就把框收掉，别留在原地 */
    const dropStale = () => setTimeout(() => { if (tipFor && !tipFor.isConnected) hideTip(); }, 0);
    app.addEventListener('click', dropStale); document.addEventListener('keyup', dropStale);
    app.addEventListener('click', ev => { if (!G.touch) return; const t = ev.target.closest('[data-tip]'); if (t && !t.closest('#hand')) { showTip(t); clearTimeout(tipTimer); tipTimer = setTimeout(hideTip, 4200); } else hideTip(); }, true);
    document.addEventListener('keydown', ev => {
      if (ev.target && /^(INPUT|TEXTAREA)$/.test(ev.target.tagName)) { if (ev.key === 'Enter') { const ov = ev.target.closest('.ov'); const b = ov && $('.field .btn, footer .btn:last-child', ov); if (b) b.click(); } return; }
      const ov = topOv();
      if (ev.key === 'Escape') { if (ov && !ov._lock) return closeOv(ov); if (UI.combatKey) UI.combatKey(ev); return; }
      if (ov) return;
      if (UI.combatKey) UI.combatKey(ev);
    });
    root.addEventListener('resize', () => { hideTip(); if (UI.layoutHand) UI.layoutHand(); });
  };
})(typeof window !== 'undefined' ? window : globalThis);
