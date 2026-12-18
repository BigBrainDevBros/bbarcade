/* 《长明》数据：牌、行头、敌人、奇遇。纯数据与效果函数，不碰 DOM。 */
(function (root) {
  const CM = (root.CM = root.CM || {});

  /* ---------- 关键词 ---------- */
  CM.KEYWORDS = {
    '牵丝': '系在敌人身上的线。你的招式对其每次命中，每层 +1 伤害。',
    '灼': '对手的回合结束后，受到等同层数的伤害（无视格挡），然后层数 -1。你和敌人身上的灼都在这时候烧。',
    '破绽': '受到的招式伤害 +50%。每回合结束 -1。',
    '乏力': '造成的招式伤害 -25%。每回合结束 -1。',
    '怯场': '从牌获得的格挡 -25%。每回合结束 -1。',
    '气势': '招式每次命中的伤害 +1（每层）。',
    '身段': '从牌获得的格挡 +1（每层）。',
    '格挡': '抵消即将受到的伤害。回合开始时清零。',
    '焚': '打出后本场战斗不再回到牌库。',
    '眩晕': '跳过下一次行动。',
    '倒刺': '被招式命中时，对攻击者造成等量伤害。',
    '虚': '回合结束时若还在手里，自行焚去。',
    '火': '打牌要用的灯火。每回合回满。',
    '牌库': '你上台的 30 张牌摞成一摞。每回合从最上面抽；用过的牌按先后顺序塞回最底下。',
    '打乱': '把牌库重新洗一遍，之前排好的先后顺序作废。',
    '箱底': '你拿到过、但没上台的牌。不打仗的时候可以在「牌组」里和上台的牌对调。',
  };

  /* ---------- 牌 ----------
     type: atk 招 / skl 技 / pow 功 / cur 咒 / sta 杂
     rar : s 起始 / c 寻常 / u 精巧 / r 绝活 / x 特殊
     t   : 需要指定敌人
     v/u : 数值与升级后覆盖；d(v) 描述；fx(c,t,v) 效果 */
  const C = {};
  const card = (id, o) => { o.id = id; C[id] = o; };

  // 起始
  card('strike', { name: '一刀', glyph: '刀', type: 'atk', rar: 's', cost: 1, t: 1, v: { d: 6 }, u: { d: 9 },
    d: v => `造成 ${v.d} 点伤害。`, fx: (c, t, v) => c.hit(t, v.d) });
  card('guard', { name: '架子', glyph: '架', type: 'skl', rar: 's', cost: 1, v: { b: 5 }, u: { b: 8 },
    d: v => `获得 ${v.b} 点格挡。`, fx: (c, t, v) => c.block(v.b) });
  card('lead', { name: '引线', glyph: '引', type: 'atk', rar: 's', cost: 1, t: 1, v: { d: 4, n: 2 }, u: { d: 5, n: 3 },
    d: v => `造成 ${v.d} 点伤害。给予 ${v.n} 层牵丝。`, fx: (c, t, v) => { c.hit(t, v.d); c.apply(t, 'thread', v.n); } });

  // 寻常 · 招
  card('chain', { name: '连环', glyph: '连', type: 'atk', rar: 'c', cost: 1, t: 1, v: { d: 4, h: 2 }, u: { h: 3 },
    d: v => `造成 ${v.d} 点伤害 ${v.h} 次。`, fx: (c, t, v) => c.hit(t, v.d, v.h) });
  card('sweep', { name: '横扫', glyph: '扫', type: 'atk', rar: 'c', cost: 1, v: { d: 7 }, u: { d: 10 },
    d: v => `对所有敌人造成 ${v.d} 点伤害。`, fx: (c, t, v) => c.hitAll(v.d) });
  card('wheel', { name: '回马枪', glyph: '回', type: 'atk', rar: 'c', cost: 1, t: 1, v: { d: 8 }, u: { d: 11 },
    d: v => `造成 ${v.d} 点伤害。抽 1 张牌。`, fx: (c, t, v) => { c.hit(t, v.d); c.draw(1); } });
  card('breach', { name: '破门', glyph: '破', type: 'atk', rar: 'c', cost: 2, t: 1, v: { d: 14, n: 2 }, u: { d: 18, n: 3 },
    d: v => `造成 ${v.d} 点伤害。给予 ${v.n} 层破绽。`, fx: (c, t, v) => { c.hit(t, v.d); c.apply(t, 'expose', v.n); } });
  card('singe', { name: '燎', glyph: '燎', type: 'atk', rar: 'c', cost: 1, t: 1, v: { d: 5, n: 4 }, u: { d: 7, n: 6 },
    d: v => `造成 ${v.d} 点伤害。给予 ${v.n} 层灼。`, fx: (c, t, v) => { c.hit(t, v.d); c.apply(t, 'burn', v.n); } });
  card('shuttle', { name: '飞梭', glyph: '梭', type: 'atk', rar: 'c', cost: 0, t: 1, v: { d: 4, n: 1 }, u: { d: 6, n: 2 },
    d: v => `造成 ${v.d} 点伤害。给予 ${v.n} 层牵丝。`, fx: (c, t, v) => { c.hit(t, v.d); c.apply(t, 'thread', v.n); } });
  card('borrow', { name: '借势', glyph: '借', type: 'atk', rar: 'c', cost: 1, t: 1, v: { b: 4 }, u: { b: 8 },
    d: v => `获得 ${v.b} 点格挡。然后造成等同于你当前格挡的伤害。`, fx: (c, t, v) => { c.block(v.b); c.hit(t, c.player.block); } });
  card('exploit', { name: '乘虚', glyph: '乘', type: 'atk', rar: 'c', cost: 1, t: 1, v: { d: 8 }, u: { d: 11 },
    d: v => `造成 ${v.d} 点伤害。若目标有破绽，抽 2 张牌。`,
    fx: (c, t, v) => { const ex = t.st.expose > 0; c.hit(t, v.d); if (ex) c.draw(2); } });

  // 寻常 · 技
  card('cloud', { name: '云手', glyph: '云', type: 'skl', rar: 'c', cost: 1, v: { b: 8 }, u: { b: 11 },
    d: v => `获得 ${v.b} 点格挡。抽 1 张牌。`, fx: (c, t, v) => { c.block(v.b); c.draw(1); } });
  card('pose', { name: '亮相', glyph: '亮', type: 'skl', rar: 'c', cost: 0, v: { n: 3 }, u: { n: 5 },
    d: v => `本回合获得 ${v.n} 层气势。`, fx: (c, t, v) => c.self('mightTemp', v.n) });
  card('bind', { name: '缠丝', glyph: '缠', type: 'skl', rar: 'c', cost: 1, t: 1, v: { n: 4, w: 1 }, u: { n: 6, w: 2 },
    d: v => `给予 ${v.n} 层牵丝和 ${v.w} 层乏力。`, fx: (c, t, v) => { c.apply(t, 'thread', v.n); c.apply(t, 'weary', v.w); } });
  card('oil', { name: '添油', glyph: '油', type: 'skl', rar: 'c', cost: 0, exh: 1, v: { n: 2 }, u: { n: 3 },
    d: v => `获得 ${v.n} 点火。焚。`, fx: (c, t, v) => c.gainEnergy(v.n) });
  card('dodge', { name: '闪转', glyph: '闪', type: 'skl', rar: 'c', cost: 1, v: { b: 7, x: 4 }, u: { b: 9, x: 6 },
    d: v => `获得 ${v.b} 点格挡。若本回合打出过招式，再获得 ${v.x} 点。`,
    fx: (c, t, v) => { c.block(v.b); if (c.attacksThisTurn > 0) c.block(v.x); } });
  card('dim', { name: '掩灯', glyph: '掩', type: 'skl', rar: 'c', cost: 1, v: { w: 1, b: 6 }, u: { w: 2, b: 9 },
    d: v => `所有敌人获得 ${v.w} 层乏力。获得 ${v.b} 点格挡。`, fx: (c, t, v) => { c.applyAll('weary', v.w); c.block(v.b); } });
  card('stir', { name: '拨灯', glyph: '拨', type: 'skl', rar: 'c', cost: 1, v: { n: 4 }, u: { n: 6 },
    d: v => `所有敌人获得 ${v.n} 层灼。`, fx: (c, t, v) => c.applyAll('burn', v.n) });

  // 精巧
  card('heft', { name: '千钧', glyph: '钧', type: 'atk', rar: 'u', cost: 2, t: 1, v: { d: 16 }, u: { d: 22 },
    d: v => `造成 ${v.d} 点伤害。气势对这张牌的加成为 3 倍。`, fx: (c, t, v) => c.hit(t, v.d, 1, { mightMul: 3 }) });
  card('reel', { name: '收线', glyph: '收', type: 'atk', rar: 'u', cost: 1, t: 1, v: { d: 6, m: 4 }, u: { d: 8, m: 5 },
    d: v => `造成 ${v.d} 点伤害，目标每有 1 层牵丝再 +${v.m}。然后收走全部牵丝。`,
    fx: (c, t, v) => { const n = t.st.thread || 0; t.st.thread = 0; c.hit(t, v.d + n * v.m); } });
  card('firetree', { name: '火树', glyph: '树', type: 'atk', rar: 'u', cost: 2, v: { d: 9, n: 4 }, u: { d: 12, n: 6 },
    d: v => `对所有敌人造成 ${v.d} 点伤害，并给予 ${v.n} 层灼。`, fx: (c, t, v) => { c.hitAll(v.d); c.applyAll('burn', v.n); } });
  card('kindle', { name: '引燃', glyph: '燃', type: 'skl', rar: 'u', cost: 1, t: 1, v: { n: 3 }, u: { n: 5 },
    d: v => `给予 ${v.n} 层灼。然后使目标的灼翻倍。`, fx: (c, t, v) => { c.apply(t, 'burn', v.n); if (t.st.burn > 0) c.apply(t, 'burn', t.st.burn); } });
  card('twine', { name: '绕指', glyph: '绕', type: 'skl', rar: 'u', cost: 1, v: { n: 3 }, u: { n: 5 },
    d: v => `所有敌人获得 ${v.n} 层牵丝。抽 1 张牌。`, fx: (c, t, v) => { c.applyAll('thread', v.n); c.draw(1); } });
  card('armor', { name: '硬靠', glyph: '靠', type: 'skl', rar: 'u', cost: 2, v: { b: 17 }, u: { b: 23 },
    d: v => `获得 ${v.b} 点格挡。`, fx: (c, t, v) => c.block(v.b) });
  card('anchor', { name: '压台', glyph: '压', type: 'pow', rar: 'u', cost: 1, v: { n: 4 }, u: { n: 6 },
    d: v => `每回合结束时，获得 ${v.n} 点格挡。`, fx: (c, t, v) => c.self('anchor', v.n) });
  card('stride', { name: '起霸', glyph: '霸', type: 'pow', rar: 'u', cost: 1, v: { n: 3 }, u: { n: 4 },
    d: v => `获得 ${v.n} 层气势。`, fx: (c, t, v) => c.self('might', v.n) });
  card('edge', { name: '走边', glyph: '边', type: 'pow', rar: 'u', cost: 1, v: { n: 3 }, u: { n: 4 },
    d: v => `获得 ${v.n} 层身段。`, fx: (c, t, v) => c.self('poise', v.n) });
  card('rhythm', { name: '锣鼓经', glyph: '经', type: 'pow', rar: 'u', cost: 1, v: {}, u: { cost: 0 },
    d: () => `每回合你打出第 3 张牌时，抽 1 张牌并获得 1 点火。`, fx: c => c.self('rhythm', 1) });
  card('snuff', { name: '灯花', glyph: '花', type: 'pow', rar: 'u', cost: 1, v: { n: 2 }, u: { n: 3 },
    d: v => `每回合开始时，所有敌人获得 ${v.n} 层灼。`, fx: (c, t, v) => c.self('snuff', v.n) });
  card('cinder', { name: '余烬', glyph: '烬', type: 'pow', rar: 'u', cost: 1, v: { n: 8 }, u: { n: 12 },
    d: v => `每当有牌被焚去，对随机敌人造成 ${v.n} 点伤害。`, fx: (c, t, v) => c.self('cinder', v.n) });
  card('flip', { name: '翻身', glyph: '翻', type: 'skl', rar: 'u', cost: 1, v: { n: 3 }, u: { n: 4 },
    d: v => `抽 ${v.n} 张牌。`, fx: (c, t, v) => c.draw(v.n) });
  card('aside', { name: '背躬', glyph: '躬', type: 'skl', rar: 'u', cost: 1, v: { b: 10 }, u: { b: 13 },
    d: v => `获得 ${v.b} 点格挡。下回合多 1 点火。`, fx: (c, t, v) => { c.block(v.b); c.self('nextEnergy', 1); } });
  card('canter', { name: '趟马', glyph: '趟', type: 'atk', rar: 'u', cost: 1, t: 1, v: { d: 7, x: 3 }, u: { d: 9, x: 4 },
    d: v => `造成 ${v.d} 点伤害。本回合每打出过 1 张牌，伤害 +${v.x}。`, fx: (c, t, v) => c.hit(t, v.d + v.x * c.cardsThisTurn) });
  card('burnscript', { name: '焚稿', glyph: '焚', type: 'skl', rar: 'u', cost: 1, v: { b: 6 }, u: { b: 8 },
    d: v => `焚去手里所有不是招式的牌，每张获得 ${v.b} 点格挡。`,
    fx: (c, t, v) => { const n = c.exhaustFromHand(k => CM.CARDS[k.id].type !== 'atk'); for (let i = 0; i < n; i++) c.block(v.b); } });
  card('swallow', { name: '吞火', glyph: '吞', type: 'skl', rar: 'u', cost: 1, v: { b: 5 }, u: { b: 9 },
    d: v => `获得 ${v.b} 点格挡，再加上所有敌人灼层数的总和。`,
    fx: (c, t, v) => { let n = v.b; c.alive().forEach(e => (n += e.st.burn || 0)); c.block(n, { raw: 1 }); } });

  // 绝活
  card('puppet', { name: '操偶', glyph: '偶', type: 'skl', rar: 'r', cost: 1, t: 1, exh: 1, v: { n: 3 }, u: { n: 2 },
    d: v => `目标须有至少 ${v.n} 层牵丝。收走 ${v.n} 层，使其眩晕。焚。`,
    can: (c, t, v) => !t || (t.st.thread || 0) >= v.n, canAny: (c, v) => c.alive().some(e => (e.st.thread || 0) >= v.n),
    fx: (c, t, v) => { t.st.thread -= v.n; c.apply(t, 'stun', 1); } });
  card('ovation', { name: '满堂彩', glyph: '彩', type: 'atk', rar: 'r', cost: 3, v: { d: 28 }, u: { d: 38 },
    d: v => `对所有敌人造成 ${v.d} 点伤害。每击倒 1 个敌人，获得 3 层气势。`,
    fx: (c, t, v) => { const before = c.alive().length; c.hitAll(v.d); const k = before - c.alive().length; if (k > 0) c.self('might', 3 * k); } });
  card('thousand', { name: '千手', glyph: '千', type: 'atk', rar: 'r', cost: -1, t: 1, v: { d: 9 }, u: { d: 12 },
    d: v => `花光所有火。每点火造成 ${v.d} 点伤害 1 次。`, fx: (c, t, v, k, x) => { if (x > 0) c.hit(t, v.d, x); } });
  card('everlamp', { name: '长明', glyph: '明', type: 'pow', rar: 'r', cost: 2, v: {}, u: { cost: 1 },
    d: () => `每回合开始时多 1 点火。`, fx: c => c.self('everlamp', 1) });
  card('double', { name: '影分身', glyph: '影', type: 'pow', rar: 'r', cost: 1, v: {}, u: { cost: 0 },
    d: () => `每回合你打出的第一张招式会再打出一次。`, fx: c => c.self('double', 1) });
  card('finale', { name: '压轴', glyph: '轴', type: 'atk', rar: 'r', cost: 2, t: 1, exh: 1, v: { d: 42 }, u: { d: 58 },
    d: v => `造成 ${v.d} 点伤害。焚。`, fx: (c, t, v) => c.hit(t, v.d) });
  card('bell', { name: '金钟', glyph: '钟', type: 'skl', rar: 'r', cost: 1, v: { b: 6 }, u: { b: 10 },
    d: v => `获得 ${v.b} 点格挡。然后使你的格挡翻倍。`, fx: (c, t, v) => { c.block(v.b); c.block(c.player.block, { raw: 1 }); } });
  card('wildfire', { name: '燎原', glyph: '原', type: 'pow', rar: 'r', cost: 1, v: { n: 4 }, u: { n: 7 },
    d: v => `所有敌人获得 ${v.n} 层灼。敌人身上的灼不再逐回合减少。`, fx: (c, t, v) => { c.applyAll('burn', v.n); c.self('wildfire', 1); } });
  card('weaver', { name: '千丝', glyph: '丝', type: 'pow', rar: 'r', cost: 1, v: { n: 2 }, u: { n: 3 },
    d: v => `每当你给予牵丝，额外多给 ${v.n} 层。`, fx: (c, t, v) => c.self('weaver', v.n) });
  card('glow', { name: '回光', glyph: '光', type: 'skl', rar: 'r', cost: 1, exh: 1, v: { n: 10 }, u: { n: 14 },
    d: v => `回复 ${v.n} 点生命。焚。`, fx: (c, t, v) => c.heal(v.n) });

  // 牌库
  card('rummage', { name: '翻箱', glyph: '箱', type: 'skl', rar: 'c', cost: 0, v: { n: 2 }, u: { n: 3 },
    d: v => `打乱牌库。抽 ${v.n} 张牌。`, fx: (c, t, v) => { c.shuffleDeck(); c.draw(v.n); } });
  card('luantan', { name: '乱弹', glyph: '弹', type: 'atk', rar: 'c', cost: 1, t: 1, v: { d: 10 }, u: { d: 14 },
    d: v => `造成 ${v.d} 点伤害。打乱牌库。`, fx: (c, t, v) => { c.hit(t, v.d); c.shuffleDeck(); } });
  card('bottom', { name: '压箱底', glyph: '底', type: 'skl', rar: 'u', cost: 1, v: { b: 9 }, u: { b: 12 },
    d: v => `获得 ${v.b} 点格挡。把牌库最底下的那张牌拿回手里。`, fx: (c, t, v) => { c.block(v.b); c.drawBottom(); } });
  card('muddle', { name: '浑水', glyph: '浑', type: 'pow', rar: 'u', cost: 1, v: { b: 5 }, u: { b: 8 },
    d: v => `每当牌库被打乱，获得 ${v.b} 点格挡，抽 1 张牌。`, fx: (c, t, v) => c.self('muddle', v.b) });

  // 咒与杂
  card('tangle', { name: '线头', glyph: '乱', type: 'cur', rar: 'x', cost: -2, v: {}, d: () => `打不出去。` });
  card('boo', { name: '倒彩', glyph: '嘘', type: 'cur', rar: 'x', cost: -2, v: {},
    d: () => `打不出去。回合结束时若在手里，失去 2 点生命。` });
  card('ash', { name: '灯灰', glyph: '灰', type: 'sta', rar: 'x', cost: -2, eth: 1, v: {}, d: () => `打不出去。虚。` });

  CM.CARDS = C;
  CM.cardVals = k => { const d = C[k.id]; return k.up && d.u ? Object.assign({}, d.v, d.u) : d.v; };
  CM.cardCost = k => { const d = C[k.id]; return k.up && d.u && d.u.cost !== undefined ? d.u.cost : d.cost; };
  CM.cardName = k => C[k.id].name + (k.up ? '＋' : '');
  CM.cardDesc = k => C[k.id].d(CM.cardVals(k));
  CM.canUpgrade = k => !k.up && !!C[k.id].u;
  CM.TYPE_NAME = { atk: '招', skl: '技', pow: '功', cur: '咒', sta: '杂' };
  CM.RAR_NAME = { s: '起始', c: '寻常', u: '精巧', r: '绝活', x: '' };
  /* 开局就是 30 张：二十二张基本功，八张寻常招。 */
  CM.START_DECK = ['strike', 'strike', 'strike', 'strike', 'strike', 'strike', 'strike', 'strike', 'strike', 'strike',
    'guard', 'guard', 'guard', 'guard', 'guard', 'guard', 'guard', 'guard', 'guard', 'guard', 'lead', 'lead',
    'chain', 'sweep', 'wheel', 'singe', 'cloud', 'dodge', 'stir', 'rummage'];

  /* ---------- 行头（遗物） ---------- */
  CM.RELICS = {
    wick: { name: '半截灯芯', glyph: '芯', rar: 's', d: '每场战斗结束后回复 5 点生命。' },
    gong: { name: '铜锣', glyph: '锣', rar: 'c', d: '战斗开始时多抽 2 张牌。' },
    mirror: { name: '护心镜', glyph: '镜', rar: 'c', d: '战斗开始时获得 10 点格挡。' },
    knife: { name: '牛皮刻刀', glyph: '刻', rar: 'c', d: '战斗开始时，所有敌人获得 2 层牵丝。' },
    oilpot: { name: '灯油壶', glyph: '壶', rar: 'c', d: '每场战斗的第一回合多 1 点火。' },
    tassel: { name: '红缨', glyph: '缨', rar: 'c', d: '战斗开始时获得 1 层气势。' },
    cape: { name: '云肩', glyph: '肩', rar: 'c', d: '战斗开始时获得 1 层身段。' },
    clapper: { name: '响板', glyph: '板', rar: 'c', d: '每打出 3 张招式，获得 4 点格挡。' },
    coins: { name: '铜钱串', glyph: '串', rar: 'c', d: '战斗后得到的铜钱多三成。' },
    ginseng: { name: '老参', glyph: '参', rar: 'c', d: '最大生命 +10。' },
    flint: { name: '火镰', glyph: '镰', rar: 'c', d: '战斗开始时，所有敌人获得 3 层灼。' },
    ledger: { name: '班主的账本', glyph: '账', rar: 'c', d: '铺子里的价钱便宜两成。' },
    teapot: { name: '大茶壶', glyph: '茶', rar: 'c', d: '歇脚回血时多回复 15 点生命。' },
    sleeve: { name: '水袖', glyph: '袖', rar: 'c', d: '回合结束时若没有格挡，获得 5 点格挡。' },
    whitemask: { name: '白脸谱', glyph: '白', rar: 'c', d: '每场战斗第一次要失去生命时，只失去 1 点。' },
    redmask: { name: '红脸谱', glyph: '红', rar: 'c', d: '生命不超过一半时，招式伤害 +3。' },
    whistle: { name: '竹哨', glyph: '哨', rar: 'c', d: '每回合打出的第一张 0 费牌，抽 1 张牌。' },
    spool: { name: '线轴', glyph: '轴', rar: 'c', d: '每当敌人倒下，抽 1 张牌并获得 1 点火。' },
    needle: { name: '缝衣针', glyph: '针', rar: 'c', d: '你给予的破绽多持续 1 回合。' },
    gavel: { name: '醒木', glyph: '醒', rar: 'c', d: '每场战斗第 3 回合开始时，打乱牌库，并多抽 2 张牌。' },
    lots: { name: '签筒', glyph: '签', rar: 'c', d: '每当牌库被打乱，抽 1 张牌。' },
    lampstand: { name: '灯台', glyph: '台', rar: 'b', d: '每回合多 1 点火。每场战斗开始时牌库里混入 2 张灯灰。' },
    mask: { name: '无常面具', glyph: '面', rar: 'b', d: '每回合多 1 点火。歇脚时不能再回血。' },
    patched: { name: '百衲衣', glyph: '衲', rar: 'b', d: '每回合多抽 1 张牌。最大生命 +12。' },
    goldthread: { name: '金线', glyph: '金', rar: 'b', d: '你给予的牵丝翻倍。' },
  };

  /* ---------- 敌人 ----------
     moves: { key: { name, it: 意图类型, d: 伤害, h: 次数, fn(c,e) } }
     ai(e,c): 返回下一招的 key。意图类型：atk/def/buff/debuff/atkdebuff/atkdef/summon/charge */
  const E = {};
  const cyc = (list, key = 'seq') => (e) => { const i = (e.turn + (e.off || 0)) % list.length; return list[i]; };

  // 第一折 · 后台
  E.moth = { name: '灯蛾', hp: [14, 18], art: { k: 'moth', id: 'moth' },
    moves: { flutter: { name: '扑火', it: 'atk', d: 5, fn: (c, e) => c.eAttack(e, 5) },
      dust: { name: '鳞粉', it: 'atkdebuff', d: 3, fn: (c, e) => { c.eAttack(e, 3); c.pApply('weary', 1); } } },
    ai: cyc(['flutter', 'dust', 'flutter']) };
  E.rat = { name: '偷油鼠', hp: [23, 29], art: { k: 'beast', id: 'rat' },
    moves: { bite: { name: '啃咬', it: 'atk', d: 6, fn: (c, e) => c.eAttack(e, 6) },
      steal: { name: '偷油', it: 'atkdebuff', d: 3, fn: (c, e) => { c.eAttack(e, 3); c.pApply('drain', 1); } } },
    ai: cyc(['bite', 'steal', 'bite']) };
  E.broken = { name: '断臂偶', hp: [34, 40], art: { k: 'human', id: 'broken' },
    moves: { flail: { name: '乱打', it: 'atk', d: 3, h: 3, fn: (c, e) => c.eAttack(e, 3, 3) },
      windup: { name: '上弦', it: 'buff', fn: (c, e) => { c.eBlock(e, 6); c.eBuff(e, 'might', 2); } },
      slam: { name: '重砸', it: 'atk', d: 11, fn: (c, e) => c.eAttack(e, 11) } },
    ai: cyc(['flail', 'windup', 'slam']) };
  E.tangle = { name: '线团', hp: [28, 32], art: { k: 'beast', id: 'tangle' },
    moves: { lash: { name: '抽打', it: 'atk', d: 8, fn: (c, e) => c.eAttack(e, 8) },
      snare: { name: '缠绕', it: 'atkdebuff', d: 4, fn: (c, e) => { c.eAttack(e, 4); c.addCard('tangle', 'bottom'); } } },
    ai: cyc(['lash', 'snare', 'lash']) };
  E.paper = { name: '纸人', hp: [20, 24], art: { k: 'human', id: 'paper' },
    moves: { cut: { name: '纸刃', it: 'atk', d: 7, fn: (c, e) => c.eAttack(e, 7) },
      scatter: { name: '撒纸钱', it: 'def', mix: 1, fn: (c, e) => { c.eBlockAll(5); c.shuffleDeck(); } } },
    ai: cyc(['cut', 'scatter']) };
  E.keeper = { name: '守箱人', elite: 1, hp: [78, 85], art: { k: 'human', id: 'keeper' },
    moves: { smash: { name: '砸箱', it: 'atk', d: 14, fn: (c, e) => c.eAttack(e, 14) },
      twice: { name: '连砸', it: 'atk', d: 6, h: 2, fn: (c, e) => c.eAttack(e, 6, 2) },
      lock: { name: '上锁', it: 'buff', fn: (c, e) => { c.eBlock(e, 12); c.eBuff(e, 'might', 2); } } },
    ai: cyc(['smash', 'twice', 'lock']) };
  E.botch = { name: '失败品', elite: 1, hp: [67, 74], init: e => { e.st.thorns = 2; }, art: { k: 'human', id: 'botch' },
    moves: { jab: { name: '戳刺', it: 'atk', d: 9, fn: (c, e) => c.eAttack(e, 9) },
      grind: { name: '碾磨', it: 'atk', d: 4, h: 3, fn: (c, e) => c.eAttack(e, 4, 3) },
      wail: { name: '哀鸣', it: 'debuff', fn: (c, e) => { c.pApply('fright', 2); c.pApply('weary', 1); } } },
    ai: cyc(['jab', 'wail', 'grind']) };
  E.master = { name: '旧班主的影子', boss: 1, hp: [113, 113], art: { k: 'human', id: 'master' },
    moves: { rollcall: { name: '点名', it: 'summon', fn: (c, e) => { let n = 0; while (c.alive().length < 3 && n < 2) { c.summon('moth'); n++; } if (!n) c.eBuff(e, 'might', 2); } },
      whip: { name: '鞭', it: 'atk', d: 12, fn: (c, e) => c.eAttack(e, 12) },
      lecture: { name: '训话', it: 'debuff', fn: (c, e) => { c.pApply('fright', 2); c.pApply('weary', 1); c.eBlock(e, 8); } },
      flurry: { name: '连鞭', it: 'atk', d: 4, h: 3, fn: (c, e) => c.eAttack(e, 4, 3) } },
    ai: cyc(['rollcall', 'whip', 'lecture', 'flurry', 'whip']) };

  // 第二折 · 台口
  E.extra = { name: '龙套', hp: [45, 54], art: { k: 'human', id: 'extra' },
    moves: { stab: { name: '齐攻', it: 'atk', d: 7, fn: (c, e) => c.eAttack(e, 7) },
      cheer: { name: '助威', it: 'buff', fn: (c, e) => c.alive().forEach(x => c.eBuff(x, 'might', 1)) } },
    ai: cyc(['stab', 'stab', 'cheer']) };
  E.general = { name: '花脸', hp: [87, 96], art: { k: 'human', id: 'general' },
    moves: { chop: { name: '劈', it: 'atk', d: 13, fn: (c, e) => c.eAttack(e, 13) },
      roar: { name: '哇呀呀', it: 'debuff', fn: (c, e) => { c.pApply('expose', 2); c.eBlock(e, 8); } },
      cleave: { name: '双劈', it: 'atk', d: 8, h: 2, fn: (c, e) => c.eAttack(e, 8, 2) } },
    ai: cyc(['chop', 'roar', 'cleave']) };
  E.dancer = { name: '水袖伶', hp: [63, 72], art: { k: 'human', id: 'dancer' },
    moves: { wrap: { name: '缠袖', it: 'atkdebuff', d: 6, mix: 1, fn: (c, e) => { c.eAttack(e, 6); c.pApply('weary', 2); c.shuffleDeck(); } },
      whirl: { name: '甩袖', it: 'atk', d: 5, h: 2, fn: (c, e) => c.eAttack(e, 5, 2) },
      veil: { name: '掩面', it: 'def', fn: (c, e) => c.eBlock(e, 12) } },
    ai: cyc(['whirl', 'wrap', 'veil']) };
  E.drummer = { name: '鼓师', hp: [57, 66], art: { k: 'human', id: 'drummer' },
    moves: { drum: { name: '擂鼓', it: 'buff', fn: (c, e) => c.alive().forEach(x => c.eBuff(x, 'might', 2)) },
      stick: { name: '鼓槌', it: 'atk', d: 8, fn: (c, e) => c.eAttack(e, 8) } },
    ai: cyc(['drum', 'stick', 'stick']) };
  E.blade = { name: '刀马旦', hp: [72, 81], art: { k: 'human', id: 'blade' },
    moves: { dance: { name: '刀花', it: 'atk', d: 4, h: 3, fn: (c, e) => c.eAttack(e, 4, 3) },
      spin: { name: '旋身', it: 'def', fn: (c, e) => { c.eBlock(e, 9); c.eBuff(e, 'thorns', 1); } } },
    ai: cyc(['dance', 'dance', 'spin']) };
  E.twinspear = { name: '双枪将', elite: 1, hp: [158, 172], art: { k: 'human', id: 'twinspear' },
    moves: { twin: { name: '双枪', it: 'atk', d: 8, h: 2, fn: (c, e) => c.eAttack(e, 8, 2) },
      pierce: { name: '穿心', it: 'atkdebuff', d: 12, fn: (c, e) => { c.eAttack(e, 12); c.pApply('expose', 2); } },
      rally: { name: '整军', it: 'buff', fn: (c, e) => { c.eBuff(e, 'might', 3); c.eBlock(e, 10); } } },
    ai: cyc(['twin', 'pierce', 'rally']) };
  E.puppeteer = { name: '牵丝师', elite: 1, hp: [138, 150], art: { k: 'human', id: 'puppeteer' },
    moves: { tie: { name: '系线', it: 'atkdebuff', d: 6, fn: (c, e) => { c.eAttack(e, 6); c.addCard('tangle', 'draw'); c.addCard('tangle', 'draw'); } },
      pull: { name: '猛拽', it: 'atk', d: 16, fn: (c, e) => c.eAttack(e, 16) },
      cocoon: { name: '结茧', it: 'debuff', fn: (c, e) => { c.eBlock(e, 14); c.pApply('fright', 2); } } },
    ai: cyc(['tie', 'pull', 'cocoon']) };
  E.faceless = { name: '无面大将', boss: 1, hp: [315, 315], art: { k: 'human', id: 'faceless' },
    moves: { red1: { name: '红面·连斩', it: 'atk', d: 9, h: 2, fn: (c, e) => c.eAttack(e, 9, 2) },
      red2: { name: '红面·断', it: 'atk', d: 20, fn: (c, e) => c.eAttack(e, 20) },
      white1: { name: '白面·威压', it: 'debuff', fn: (c, e) => { c.eBlock(e, 18); c.pApply('weary', 2); c.pApply('expose', 2); } },
      white2: { name: '白面·冷刃', it: 'atkdef', d: 12, fn: (c, e) => { c.eAttack(e, 12); c.eBlock(e, 10); } },
      black1: { name: '黑面·怒', it: 'buff', fn: (c, e) => c.eBuff(e, 'might', 3) },
      black2: { name: '黑面·乱斩', it: 'atk', d: 6, h: 3, fn: (c, e) => c.eAttack(e, 6, 3) } },
    ai: cyc(['red1', 'red2', 'white1', 'white2', 'black1', 'black2']) };

  // 第三折 · 灯阁
  E.wax = { name: '烛泪', hp: [91, 102], art: { k: 'beast', id: 'wax' },
    moves: { drip: { name: '滴蜡', it: 'atkdebuff', d: 8, fn: (c, e) => { c.eAttack(e, 8); c.pApply('burn', 3); } },
      harden: { name: '凝固', it: 'def', fn: (c, e) => c.eBlock(e, 14) } },
    ai: cyc(['drip', 'drip', 'harden']) };
  E.ember = { name: '飞烬', hp: [46, 52], deathBurn: 3, art: { k: 'moth', id: 'ember' },
    moves: { dart: { name: '扑面', it: 'atk', d: 9, fn: (c, e) => c.eAttack(e, 9) },
      flare: { name: '爆燃', it: 'atkdebuff', d: 5, fn: (c, e) => { c.eAttack(e, 5); c.pApply('burn', 2); } } },
    ai: cyc(['dart', 'flare']) };
  E.thrall = { name: '守灯奴', hp: [133, 147], art: { k: 'human', id: 'thrall' },
    moves: { heavy: { name: '重锤', it: 'atk', d: 17, fn: (c, e) => c.eAttack(e, 17) },
      pair: { name: '双锤', it: 'atk', d: 9, h: 2, fn: (c, e) => c.eAttack(e, 9, 2) },
      stoke: { name: '添柴', it: 'buff', fn: (c, e) => { c.eBuff(e, 'might', 2); c.eBlock(e, 8); } } },
    ai: cyc(['heavy', 'stoke', 'pair']) };
  E.wick = { name: '灯花妖', hp: [108, 119], art: { k: 'beast', id: 'wick' },
    moves: { shed: { name: '落灰', it: 'atkdebuff', d: 7, fn: (c, e) => { c.eAttack(e, 7); c.addCard('ash', 'draw'); c.addCard('ash', 'draw'); } },
      bloom: { name: '爆灯花', it: 'atk', d: 14, fn: (c, e) => c.eAttack(e, 14) } },
    ai: cyc(['shed', 'bloom', 'bloom']) };
  E.smoke = { name: '黑烟', hp: [98, 108], art: { k: 'beast', id: 'smoke' },
    moves: { choke: { name: '呛', it: 'debuff', mix: 1, fn: (c, e) => { c.pApply('fright', 2); c.pApply('weary', 2); c.shuffleDeck(); } },
      billow: { name: '翻涌', it: 'atk', d: 12, fn: (c, e) => c.eAttack(e, 12) },
      thicken: { name: '弥漫', it: 'def', fn: (c, e) => c.eBlockAll(10) } },
    ai: cyc(['billow', 'choke', 'billow', 'thicken']) };
  E.trimmer = { name: '剪灯人', elite: 1, hp: [254, 271], art: { k: 'human', id: 'trimmer' },
    moves: { snip: { name: '一剪', it: 'atk', d: 24, fn: (c, e) => c.eAttack(e, 24) },
      trim: { name: '修剪', it: 'atkdebuff', d: 10, fn: (c, e) => { c.eAttack(e, 10); c.player.st.might = Math.max(0, (c.player.st.might || 0) - 2); c.player.st.poise = Math.max(0, (c.player.st.poise || 0) - 1); c.note('你的气势与身段被剪去'); } },
      snips: { name: '乱剪', it: 'atk', d: 9, h: 3, fn: (c, e) => c.eAttack(e, 9, 3) } },
    ai: cyc(['snips', 'trim', 'snip']) };
  E.dreg = { name: '油尽', elite: 1, hp: [236, 245], art: { k: 'beast', id: 'dreg' },
    moves: { seep: { name: '渗油', it: 'atkdebuff', d: 6, fn: (c, e) => { c.eAttack(e, 6); c.pApply('burn', 5); } },
      flare: { name: '回光返照', it: 'atk', d: 18, fn: (c, e) => c.eAttack(e, 18) },
      absorb: { name: '吸油', it: 'buff', fn: (c, e) => { c.eHeal(e, 15); c.eBuff(e, 'might', 2); } } },
    ai: cyc(['seep', 'flare', 'absorb']) };
  E.lampkeeper = { name: '掌灯人', boss: 1, hp: [525, 525], art: { k: 'human', id: 'lampkeeper' },
    moves: { flame: { name: '双焰', it: 'atk', d: 11, h: 2, fn: (c, e) => c.eAttack(e, 11, 2) },
      dimlamp: { name: '熄灯', it: 'debuff', mix: 1, fn: (c, e) => { c.pApply('drain', 1); c.eBlock(e, 15); c.shuffleDeck(); } },
      scorch: { name: '焚幕', it: 'debuff', fn: (c, e) => { c.pApply('burn', 5); c.addCard('ash', 'draw'); c.addCard('ash', 'draw'); } },
      charge: { name: '蓄光', it: 'charge', fn: (c, e) => { c.eBuff(e, 'might', 2); c.eBlock(e, 10); } },
      blaze: { name: '大明', it: 'atk', d: 30, fn: (c, e) => c.eAttack(e, 30) } },
    ai: cyc(['flame', 'dimlamp', 'scorch', 'charge', 'blaze']) };
  CM.ENEMIES = E;

  CM.ACTS = [
    { name: '后台', sub: '第一折', blurb: '戏箱堆到梁上。没人收的偶，自己学会了动。',
      easy: [['moth', 'moth'], ['rat'], ['paper', 'moth'], ['tangle']],
      norm: [['broken'], ['rat', 'moth'], ['moth', 'moth', 'moth'], ['tangle', 'paper'], ['broken', 'moth'], ['rat', 'rat'], ['paper', 'paper', 'rat']],
      elite: [['keeper'], ['botch']], boss: ['master'] },
    { name: '台口', sub: '第二折', blurb: '锣鼓还在响。台上的角儿早忘了自己在演谁。',
      easy: [['extra', 'extra'], ['dancer'], ['drummer', 'extra']],
      norm: [['general'], ['extra', 'extra', 'extra'], ['dancer', 'extra'], ['drummer', 'blade'], ['blade', 'extra'], ['general', 'extra'], ['dancer', 'drummer']],
      elite: [['twinspear'], ['puppeteer']], boss: ['faceless'] },
    { name: '灯阁', sub: '第三折', blurb: '越往上越亮，也越烫。长明灯就在头顶。',
      easy: [['wax'], ['ember', 'ember'], ['smoke']],
      norm: [['thrall'], ['ember', 'ember', 'ember'], ['wax', 'ember'], ['wick', 'smoke'], ['thrall', 'ember'], ['wick', 'wax'], ['smoke', 'thrall']],
      elite: [['trimmer'], ['dreg']], boss: ['lampkeeper'] },
  ];

  /* ---------- 奇遇 ----------
     ops: ['heal',n] ['hp',-n] ['maxhp',n] ['gold',n] ['relic'] ['card',id] ['upRandom',n]
          ['remove'] ['upgrade'] ['rare']（三选一绝活） ['gamble',{p,win:[ops],lose:[ops]}] */
  CM.EVENTS = [
    { id: 'leak', name: '漏油的灯', glyph: '漏',
      text: '梁上挂着一盏小灯，油从裂缝里一滴一滴往下落，在地板上积成亮亮的一小洼。',
      opts: [{ t: '喝一口', d: '回复 20 点生命', ops: [['heal', 20]] },
        { t: '抹在刀上', d: '随机升级 1 张牌', ops: [['upRandom', 1]] },
        { t: '接满一壶', d: '最大生命 +5', ops: [['maxhp', 5]] }] },
    { id: 'masks', name: '卖脸谱的老人', glyph: '谱',
      text: '角落里坐着一个影子，面前摆着一排脸谱。他不抬头：“挑一张吧，戴上就摘不下来了。”',
      opts: [{ t: '买一张', d: '花 60 铜钱，得 1 件行头', need: r => r.gold >= 60, ops: [['gold', -60], ['relic']] },
        { t: '抢了就跑', d: '失去 8 点生命，得 1 件行头，牌组里缠进 1 张线头', ops: [['hp', -8], ['relic'], ['card', 'tangle']] },
        { t: '摇摇头', d: '离开', ops: [] }] },
    { id: 'trunk', name: '空戏箱', glyph: '箱',
      text: '一只没上锁的戏箱。里面黑得看不见底，伸手进去，不知道会摸到什么。',
      opts: [{ t: '伸手去摸', d: '一半机会得 80 铜钱，一半机会被夹住，失去 10 点生命', ops: [['gamble', { p: 0.5, win: [['gold', 80]], lose: [['hp', -10]] }]] },
        { t: '盖上箱盖', d: '离开', ops: [] }] },
    { id: 'other', name: '另一个离杆人', glyph: '逢',
      text: '楼梯拐角坐着一个和你一样没有杆子的偶。它的边缘已经磨薄了，透得过光。“我上不去了。”它说。',
      opts: [{ t: '请它教一招', d: '三张绝活里选 1 张，最大生命 -6', ops: [['maxhp', -6], ['rare']] },
        { t: '把线头留给它', d: '拿掉牌组里的 1 张咒牌', need: r => r.deck.some(CM.isCurse), ops: [['remove']] },
        { t: '收下它的盘缠', d: '得 40 铜钱', ops: [['gold', 40]] }] },
    { id: 'curtain', name: '褪色的幕', glyph: '褪',
      text: '这一段幕布褪得发白，上面的影子淡得快要看不见。你的边缘也开始发虚。',
      opts: [{ t: '剪下自己的一角', d: '最大生命 -4，选 1 张牌升级', ops: [['maxhp', -4], ['upgrade']] },
        { t: '用血补上颜色', d: '失去 7 点生命，随机升级 2 张牌', ops: [['hp', -7], ['upRandom', 2]] }] },
    { id: 'crowd', name: '看客', glyph: '客',
      text: '幕的另一边忽然有了动静，像是很多人屏着气。有个声音说：“来一段。”',
      opts: [{ t: '拼命演一段', d: '失去 10 点生命，得 1 件行头', ops: [['hp', -10], ['relic']] },
        { t: '讨个赏钱', d: '得 45 铜钱', ops: [['gold', 45]] },
        { t: '细细磨一出', d: '选 1 张牌升级', ops: [['upgrade']] }] },
    { id: 'tea', name: '茶摊', glyph: '摊',
      text: '后台居然支着一个茶摊，壶嘴冒着热气，没有人看摊，只有一只收钱的碗。',
      opts: [{ t: '喝碗粗茶', d: '花 15 铜钱，回复 18 点生命', need: r => r.gold >= 15, ops: [['gold', -15], ['heal', 18]] },
        { t: '喝碗参茶', d: '花 45 铜钱，最大生命 +8', need: r => r.gold >= 45, ops: [['gold', -45], ['maxhp', 8]] },
        { t: '闻一闻就走', d: '离开', ops: [] }] },
    { id: 'thread', name: '垂下来的线', glyph: '垂',
      text: '头顶垂下一根线，线头正好停在你肩膀上方。系上去，就又有人替你做主了。',
      opts: [{ t: '一把扯断', d: '得 1 张收线', ops: [['card', 'reel']] },
        { t: '系上试试', d: '回满生命，牌组里缠进 1 张线头', ops: [['heal', 999], ['card', 'tangle']] },
        { t: '绕开它', d: '离开', ops: [] }] },
  ];
})(typeof window !== 'undefined' ? window : globalThis);
