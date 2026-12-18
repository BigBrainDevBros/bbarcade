/* 《长明》的画：皮影偶、剪纸团花、图标。全部用代码生成 SVG，不引用任何外部图片。 */
(function (root) {
  const CM = (root.CM = root.CM || {});
  const A = (CM.art = {});

  const COL = {
    cinnabar: ['#b8301f', '#7c1b10'], malachite: ['#1f7360', '#0f4438'], indigo: ['#2c3f86', '#18224f'],
    ochre: ['#cf8f1f', '#8a5510'], ink: ['#33211a', '#150b07'], violet: ['#70407e', '#40204a'], bone: ['#d8c49a', '#9c8556'],
  };
  A.COL = COL;
  const LINE = '#1a0d07', CUT = '#fff1cc';
  const PATS = ['scale', 'coin', 'dia', 'wave', 'dot'];

  /* 公用图案与滤镜，整页只放一份 */
  A.defs = () => `
<pattern id="pp-scale" width="16" height="12" patternUnits="userSpaceOnUse"><path d="M0 12a8 8 0 0 1 16 0M-8 6a8 8 0 0 1 16 0M8 6a8 8 0 0 1 16 0" fill="none" stroke="${CUT}" stroke-width="1.6" stroke-opacity=".85"/></pattern>
<pattern id="pp-coin" width="18" height="18" patternUnits="userSpaceOnUse"><circle cx="9" cy="9" r="5.6" fill="none" stroke="${CUT}" stroke-width="1.6" stroke-opacity=".85"/><rect x="7.2" y="7.2" width="3.6" height="3.6" fill="${CUT}" fill-opacity=".85"/></pattern>
<pattern id="pp-dia" width="14" height="14" patternUnits="userSpaceOnUse"><path d="M7 1.5 12.5 7 7 12.5 1.5 7Z" fill="none" stroke="${CUT}" stroke-width="1.5" stroke-opacity=".85"/><circle cx="7" cy="7" r="1.3" fill="${CUT}" fill-opacity=".85"/></pattern>
<pattern id="pp-wave" width="20" height="10" patternUnits="userSpaceOnUse"><path d="M0 5q5-6 10 0t10 0" fill="none" stroke="${CUT}" stroke-width="1.6" stroke-opacity=".85"/></pattern>
<pattern id="pp-dot" width="10" height="10" patternUnits="userSpaceOnUse"><circle cx="5" cy="5" r="1.8" fill="${CUT}" fill-opacity=".85"/></pattern>
<filter id="pp-rough" x="-5%" y="-5%" width="110%" height="110%"><feTurbulence type="fractalNoise" baseFrequency=".035" numOctaves="2" seed="7" result="n"/><feDisplacementMap in="SourceGraphic" in2="n" scale="2.2"/></filter>
<filter id="ink-bleed" x="-10%" y="-10%" width="120%" height="120%"><feTurbulence type="fractalNoise" baseFrequency=".9" numOctaves="2" seed="3" result="n"/><feDisplacementMap in="SourceGraphic" in2="n" scale="1.6"/></filter>`;

  const hashN = s => { let h = 2166136261; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return h >>> 0; };
  const rnd = seed => { let a = seed >>> 0; return () => { a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; };
  const f = n => Math.round(n * 10) / 10;
  /* ================= 水墨：人物与怪 =================
     画法：绢本上的写意人物。衣袍是一片有浓淡的墨，脸和手留白，只用细线勾五官；
     每个角色身上只染一种矿物色。身子侧向对手，脸转过来对着看戏的人（亮相）。 */
  Object.assign(COL, { cinnabar: ['#b23a2a', '#862a20'], malachite: ['#3b7c68', '#285848'], indigo: ['#3a5686', '#27395e'], ochre: ['#a9662b', '#7c4a22'], violet: ['#72527f', '#4e365a'], bone: ['#cdbb94', '#948058'], ink: ['#2b2420', '#17120e'] });
  const INK = '#17120e', INK2 = 'rgba(23,18,14,.5)', INK3 = 'rgba(23,18,14,.3)', WASH = 'rgba(23,18,14,.66)', PALE = 'rgba(23,18,14,.36)', FADE = 'url(#pp-fade)', GLOW = '#f3e9cf', HOT = '#cf5226', PAPER = '#f5edd8', SKIN = '#f1e6cd', SKIN2 = '#e2d2b1';
  const _defs0 = A.defs;
  A.defs = () => _defs0() + `
<filter id="pp-ink" x="-14%" y="-12%" width="128%" height="124%" color-interpolation-filters="sRGB">
<feTurbulence type="fractalNoise" baseFrequency=".05" numOctaves="3" seed="11" result="nE"/>
<feDisplacementMap in="SourceGraphic" in2="nE" scale="4.2" xChannelSelector="R" yChannelSelector="G" result="S"/>
<feColorMatrix in="S" type="matrix" values="1 0 0 0 0 0 1 0 0 0 0 0 1 0 0 .52 1 .2 0 -.5" result="Lm"/>
<feComposite in="S" in2="Lm" operator="in" result="P"/>
<feComposite in="S" in2="P" operator="arithmetic" k1="0" k2="1" k3="-1" k4="0" result="D"/>
<feTurbulence type="fractalNoise" baseFrequency=".014 .02" numOctaves="2" seed="5" result="nT"/>
<feColorMatrix in="nT" type="matrix" values="0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 1.7 0 0 0 .04" result="mT"/>
<feComposite in="D" in2="mT" operator="in" result="Dw"/>
<feComponentTransfer in="S" result="Sa"><feFuncA type="linear" slope="5"/></feComponentTransfer>
<feMorphology in="Sa" operator="erode" radius="1.7" result="er"/>
<feComposite in="D" in2="er" operator="out" result="ring0"/>
<feGaussianBlur in="ring0" stdDeviation=".5" result="ring"/>
<feGaussianBlur in="D" stdDeviation="5.5" result="hb"/>
<feColorMatrix in="hb" type="matrix" values="1 0 0 0 0 0 1 0 0 0 0 0 1 0 0 0 0 0 .2 0" result="halo"/>
<feMerge><feMergeNode in="halo"/><feMergeNode in="Dw"/><feMergeNode in="ring"/><feMergeNode in="P"/></feMerge>
</filter>
<linearGradient id="pp-fade" gradientUnits="userSpaceOnUse" x1="0" y1="190" x2="0" y2="306"><stop offset="0" stop-color="#17120e" stop-opacity=".74"/><stop offset=".55" stop-color="#17120e" stop-opacity=".52"/><stop offset="1" stop-color="#17120e" stop-opacity=".26"/></linearGradient>`;
  const rad = d => d * Math.PI / 180;
  /* 0 度朝下，正数朝身子面对的方向（左） */
  const mv = (p, a, l) => [f(p[0] - Math.sin(rad(a)) * l), f(p[1] + Math.cos(rad(a)) * l)];
  const P = (d, fill = INK, extra = '') => `<path d="${d}" fill="${fill}" ${extra}/>`;
  const Ln = (d, col = GLOW, w = 1.5, extra = '') => `<path d="${d}" fill="none" stroke="${col}" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round" ${extra}/>`;
  const Ci = (x, y, r, fill = INK, extra = '') => `<circle cx="${f(x)}" cy="${f(y)}" r="${f(r)}" fill="${fill}" ${extra}/>`;
  const G = (t, s, cls) => `<g${cls ? ` class="${cls}"` : ''} transform="${t}">${s}</g>`;
  const pt = p => `${f(p[0])} ${f(p[1])}`;
  /* 留白的形：浅色填，墨线勾边 */
  const PL = (d, fill = PAPER, w = 1.1) => `<path d="${d}" fill="${fill}" stroke="${INK}" stroke-width="${w}" stroke-linejoin="round"/>`;
  /* 两头粗细不同的一笔 */
  const taper = (a, b, ra, rb, fill = INK) => {
    const dx = b[0] - a[0], dy = b[1] - a[1], L = Math.hypot(dx, dy) || 1, nx = -dy / L, ny = dx / L;
    ra = f(ra); rb = f(rb);
    return `<path d="M${f(a[0] + nx * ra)} ${f(a[1] + ny * ra)}L${f(b[0] + nx * rb)} ${f(b[1] + ny * rb)}A${rb} ${rb} 0 0 0 ${f(b[0] - nx * rb)} ${f(b[1] - ny * rb)}L${f(a[0] - nx * ra)} ${f(a[1] - ny * ra)}A${ra} ${ra} 0 0 0 ${f(a[0] + nx * ra)} ${f(a[1] + ny * ra)}Z" fill="${fill}"/>`;
  };
  /* 一团淡淡的晕（灯光、火气） */
  const glowDot = (x, y, r, col = '#f6e7b8', op = .5) => Ci(x, y, r * .8, HOT, `opacity="${f(op * .16)}"`);
  /* 火苗：尖朝上 */
  const flame = (x, y, k, core = 1) => `<g transform="translate(${f(x)} ${f(y)}) scale(${f(k)})"><path d="M0 -34C13 -16 17 -2 11 9C7 17 -7 17 -11 9C-17 -3 -7 -12 0 -34Z" fill="${HOT}"/>${core ? `<path d="M0 -14C6 -5 8 2 5 8C3 12 -3 12 -5 8C-8 2 -4 -4 0 -14Z" fill="#fbf1d4"/>` : ''}</g>`;
  const rodTo = () => '';
  /* 断掉的线头 */
  const thread = (p, len = 26, sway = 6) => Ln(`M${pt(p)}q${-sway} ${len * .5} ${sway * .4} ${len}`, INK, 1.2, 'opacity=".8"') + Ln(`M${f(p[0] + sway * .4)} ${f(p[1] + len)}l-3 5m3 -5l2 6`, INK, 1, 'opacity=".8"');

  /* ---- 头 ---- 以头的中心为原点，头高约 40。t 是脸转的方向：负数转向左（对手那边），0 是正脸 */
  const HAIR = hx => `M-13.6 -2C-16 -15 -9 -23.6 0 -23.6C9 -23.6 16 -15 13.6 -2C12.4 -8 9.6 -11.8 ${f(hx + 4.4)} -12.6C${f(hx + 1.8)} -13 ${f(hx + .4)} -11.4 ${f(hx)} -10.4C${f(hx - .4)} -11.4 ${f(hx - 1.8)} -13 ${f(hx - 4.4)} -12.6C-9.6 -11.8 -12.4 -8 -13.6 -2Z`;
  const DOME = (h = 30, w = 15) => `M${-w} -6C${-w - 2.4} ${f(-h + 7)} ${f(-w * .6)} ${-h} 0 ${-h}C${f(w * .6)} ${-h} ${w + 2.4} ${f(-h + 7)} ${w} -6C${f(w * .6)} -10.8 ${f(-w * .6)} -10.8 ${-w} -6Z`;
  const BAND = (w = 15.4) => `M${-w} -5.6C${f(-w * .6)} -10.6 ${f(w * .6)} -10.6 ${w} -5.6L${f(w - .6)} -1.6C${f(w * .56)} -6.8 ${f(-w * .56)} -6.8 ${f(-w + .6)} -1.6Z`;
  function headgear(kind, A1, A2, hx) {
    const feather = (d) => Ln(d, INK, 4.6) + Ln(d, A1, 2.2, 'stroke-dasharray="9 5"');
    switch (kind) {
      /* 发髻，扎一根带子，带子尾巴飘在脑后 */
      case 'knot': return { back: P('M5 -24C19 -31 27 -20 42 -26C35 -16 25 -14 16 -18C23 -12 31 -9 40 -9C29 -2 16 -8 6 -21Z', A1),
        front: P(HAIR(hx)) + Ci(1.5, -27.6, 6.8) + Ln('M-4.6 -22.6Q1.5 -20 7.6 -22.6', A1, 3.2) };
      /* 软帽，帽尖坠一颗绒球 */
      case 'cap': return { front: P(DOME(30, 14.8)) + P(BAND(15.2), A1) + Ln('M8 -27.4C19 -31.4 25.6 -23 23.4 -13', INK, 2.2) + Ci(23.4, -10.4, 3.9, A1) };
      /* 盔：盔顶一颗缨，两边垂护颈 */
      case 'helm': return { back: P('M-15 -8C-20 3 -20 16 -16 25L-9.6 20C-12.6 12 -13 2 -12.6 -6ZM15 -8C20 3 20 16 16 25L9.6 20C12.6 12 13 2 12.6 -6Z'),
        front: P(DOME(32.4, 15.8)) + P(BAND(16.2), A1) + Ln('M-9 -21C-3 -26 5 -26 10 -21', GLOW, 1.1, 'opacity=".75"') + Ln('M0 -31V-42', INK, 3) + Ci(0, -45.6, 5.4, A1) + P(`M${f(hx - 3.2)} -9.8L${f(hx)} -4.6L${f(hx + 3.2)} -9.8L${f(hx)} -14Z`, A2) };
      /* 翎子：盔上两根长长的雉尾，一左一右 */
      case 'plume': return { back: feather('M-5 -30C-12 -76 -46 -104 -86 -92') + feather('M5 -30C20 -80 60 -100 100 -74') + P('M-15 -8C-20 3 -20 16 -16 24L-9.6 19C-12.6 12 -13 2 -12.6 -6ZM15 -8C20 3 20 16 16 24L9.6 19C12.6 12 13 2 12.6 -6Z'),
        front: P(DOME(31.6, 15.8)) + P(BAND(16.2), A1) + Ci(-9.4, -27, 5, A1) + Ci(0, -32.4, 6.2, A1) + Ci(9.4, -27, 5, A1) + Ci(-9.4, -27, 1.7, GLOW) + Ci(0, -32.4, 2.1, GLOW) + Ci(9.4, -27, 1.7, GLOW) };
      /* 冕：一块平板，两头垂珠 */
      case 'crown': return { front: P(DOME(24.6, 14.4)) + P('M-9 -22L-8 -31.4H8L9 -22Z') + P('M-26 -36.4L26 -36.4L23.6 -31L-23.6 -31Z', A1) + Ln('M-21.6 -31v15M-16 -31v12M21.6 -31v15M16 -31v12', INK, 1.1) +
        [[-21.6, -14.6], [-16, -17.6], [21.6, -14.6], [16, -17.6]].map(q => Ci(q[0], q[1], 2.1, A1)).join('') + Ln('M-18 -17.6H18', INK, 1.7) + Ln('M-6.6 -26.6H6.6', GLOW, 1, 'opacity=".75"') };
      /* 一对角，一长一短 */
      case 'horns': return { back: P('M-9 -16C-21 -22 -27 -38 -18 -54C-15 -40 -8 -31 -2 -23Z') + P('M9 -16C17 -20 22 -28 21 -38C15 -32 8 -28 2 -23Z'),
        front: P('M-13.8 -1C-17 -13 -11 -22 -5 -21.4L-7 -25L-1.6 -22.6L1 -26.4L3.4 -22.4L8.6 -24.6L7.4 -20.6C13.6 -19.4 16 -11 13.8 -1C12 -8 8 -12.4 0 -11.6C-8 -12.4 -12 -8 -13.8 -1Z') };
      /* 兜帽：脸缩在帽影里 */
      case 'hood': return { back: P('M0 -29.6C-18 -29.6 -24 -13 -22 3C-21 15 -18 25 -16 32L16 32C18 25 21 15 22 3C24 -13 18 -29.6 0 -29.6Z') + P('M9 -27C19 -37 31 -34 35 -25C28 -27 23 -23 20 -16Z'),
        front: P('M-14.6 -1C-16 -16.6 -8 -23 0 -23C8 -23 16 -16.6 14.6 -1C11.4 -10.6 5.4 -13.6 0 -13.6C-5.4 -13.6 -11.4 -10.6 -14.6 -1Z') + P('M-14.6 -1C-12.6 -9 -6 -13.6 0 -13.6C6 -13.6 12.6 -9 14.6 -1C10 -7.6 5 -9.6 0 -9.6C-5 -9.6 -10 -7.6 -14.6 -1Z', INK2) + Ln('M-17.6 -10C-14.6 -21 -7 -26 2 -26', GLOW, .9, 'opacity=".45"') };
      /* 高帽 */
      case 'tall': return { front: P('M-13 -7.6L-10.4 -61L10.4 -61L13 -7.6C7.4 -12 -7.4 -12 -13 -7.6Z') + P(BAND(13.6), A1) + Ln('M-6.6 -51H6.6M-7.2 -41H7.2', GLOW, 1.1, 'opacity=".7"') };
      /* 斗笠：帽檐压着眉 */
      case 'bamboo': return { front: P('M-38 -4.6C-20 -13.6 -7 -29 0 -34.6C7 -29 20 -13.6 38 -4.6C20 -10.6 -20 -10.6 -38 -4.6Z') + Ln('M-24 -10.4C-8 -14.6 8 -14.6 24 -10.4M-12 -20.6C-4 -23.6 4 -23.6 12 -20.6', GLOW, 1, 'opacity=".55"') + Ci(0, -35.6, 2.6, A1) + Ln('M-12.4 -6C-11.6 6 -6.4 15.6 0 19.6M12.4 -6C11.6 6 6.4 15.6 0 19.6', INK, .8, 'opacity=".45"') };
      /* 乌纱：两边伸出帽翅 */
      case 'wing': return { back: P('M-13 -19L-24 -20C-30 -26.6 -48 -26.6 -50 -17.6C-48 -8.6 -30 -8.6 -24 -14.4L-13 -14.4ZM13 -19L24 -20C30 -26.6 48 -26.6 50 -17.6C48 -8.6 30 -8.6 24 -14.4L13 -14.4Z') + Ln('M-44 -17.6C-42 -22.6 -32 -22.6 -28 -18.6M44 -17.6C42 -22.6 32 -22.6 28 -18.6', GLOW, .9, 'opacity=".5"'),
        front: P('M-14.6 -6C-16.6 -18.6 -11 -24.6 -5 -25.4L-4.4 -36H10L11 -25C15.6 -22 16.6 -14 14.6 -6C9 -10.8 -9 -10.8 -14.6 -6Z') + P(BAND(15), A1) + Ln('M-3 -25.6C2 -27.6 7 -27.4 10.6 -25.4', GLOW, .9, 'opacity=".5"') };
      /* 旦角的头面：高髻、鬓花、步摇 */
      case 'bloom': return { back: P('M-13.6 -8C-19.6 6 -18.6 22 -22 35C-15.6 33 -11.6 26 -10.6 18L-11.6 -4ZM13.6 -8C19.6 6 18.6 22 22 35C15.6 33 11.6 26 10.6 18L11.6 -4Z'),
        front: P(HAIR(hx)) + Ci(-9.4, -25, 6.6) + Ci(9.4, -25, 6.6) + Ci(0, -29.6, 7.8) + Ci(-13.4, -11.6, 4.3, A1) + Ci(-13.4, -11.6, 1.5, GLOW) + Ci(13.4, -11.6, 4.3, A1) + Ci(13.4, -11.6, 1.5, GLOW) +
          Ln('M-14 -7v10M14 -7v10', A1, 1.4) + Ci(-14, 4.4, 1.9, A1) + Ci(14, 4.4, 1.9, A1) + Ci(hx, -14.4, 1.7, A1) + Ln('M11.6 -32C19.6 -41 27 -39 29 -32', INK, 1.5) + Ci(29, -29.4, 2.5, A1) };
    }
    return { front: P(HAIR(hx)) };
  }
  function head(o, c, A1, A2) {
    const k = (o.head || 1) * 1.14 * c.s, t = o.turn == null ? -.3 : o.turn, at = Math.abs(t), sg = t < 0 ? -1 : 1, cx = t * 6.4, chx = cx * .7;
    const hg = headgear(o.hat, A1, A2, cx * .55), ink = o.eye || INK;
    const FACE = `M-12.6 -8C-13.2 2 ${f(-12 + (sg < 0 ? at * 1.6 : 0))} 9 ${f(-8.4 + chx * .6)} 14.4C${f(-5.4 + chx)} 18.2 ${f(-2.6 + chx)} 20 ${f(chx)} 20C${f(2.6 + chx)} 20 ${f(5.4 + chx)} 18.2 ${f(8.4 + chx * .6)} 14.4C${f(12 - (sg > 0 ? at * 1.6 : 0))} 9 13.2 2 12.6 -8C12.6 -17 7 -21 0 -21C-7 -21 -12.6 -17 -12.6 -8Z`;
    let s = hg.back || '';
    /* 脖子，再露一线白衬领 */
    s += PL('M-5.2 13L-6.4 29H6.4L5.2 13Z', SKIN2, 1);
    /* 近侧的耳朵 */
    if (o.face !== 'blank' && o.hat !== 'hood' && o.hat !== 'helm' && o.hat !== 'plume') s += PL(`M${f(-sg * 12.2)} -4C${f(-sg * 16)} -5 ${f(-sg * 16)} 4 ${f(-sg * 12)} 4.6Z`, SKIN2, 1);
    s += PL(FACE, o.face === 'blank' || o.face === 'paint' ? PAPER : SKIN, 1.15);
    const ex = d => cx + d * (d * sg > 0 ? 5.5 * (1 - at * .28) : 5.9), ew = d => (d * sg > 0 ? 1 - at * .3 : 1);
    if (o.face === 'blank') s += Ln(`M${f(cx + 5)} -12C${f(cx + 8.6)} -4 ${f(cx + 8.6)} 6 ${f(cx + 4)} 14`, INK, .8, 'opacity=".3"');
    else if (o.face === 'paint') {
      /* 花脸：两团黑眼窝，额上一笔红，鼻梁一道 */
      s += [-1, 1].map(d => { const x = ex(d), w = ew(d); return P(`M${f(x - d * 4.6 * w)} -1.6C${f(x - d * 2 * w)} -7.6 ${f(x + d * 4 * w)} -9.6 ${f(x + d * 6.6 * w)} -11.6C${f(x + d * 6.4 * w)} -5 ${f(x + d * 3.6 * w)} 1 ${f(x - d * 1.6 * w)} 1.8Z`) + Ln(`M${f(x - d * 2.2 * w)} -2.4L${f(x + d * 2.6 * w)} -4.4`, GLOW, 1.2); }).join('') +
        P(`M${f(cx)} -8.6C${f(cx - 3.6)} -13.6 ${f(cx - 2.6)} -18 ${f(cx)} -19.6C${f(cx + 2.6)} -18 ${f(cx + 3.6)} -13.6 ${f(cx)} -8.6Z`, A1) + Ln(`M${f(cx)} -6V5`, A1, 2.2) +
        P(`M${f(cx - 7.6)} 6.6C${f(cx - 4)} 4.6 ${f(cx - 1.6)} 6 ${f(cx - 1.4)} 8.4C${f(cx - 4)} 8.6 ${f(cx - 6)} 10 ${f(cx - 8.6)} 12.6ZM${f(cx + 7.6)} 6.6C${f(cx + 4)} 4.6 ${f(cx + 1.6)} 6 ${f(cx + 1.4)} 8.4C${f(cx + 4)} 8.6 ${f(cx + 6)} 10 ${f(cx + 8.6)} 12.6Z`, A1);
    } else if (o.face === 'skull') {
      /* 拼错的脸：中间一道缝线，一只眼是洞，一只眼打了叉 */
      s += Ln(`M${f(cx + .6)} -20L${f(cx - .8)} -6L${f(cx + 1.2)} 6L${f(cx)} 19`, INK, .9, 'opacity=".7"') + Ln(`M${f(cx - 2.4)} -14h4.6M${f(cx - 3)} -2h4.6M${f(cx - 1.6)} 11h4.6`, INK, .9, 'opacity=".7"') +
        Ci(ex(-1), -2, 3.3 * ew(-1), INK) + Ci(ex(-1) + .6, -2.4, 1, GLOW) + Ln(`M${f(ex(1) - 2.4)} -4.4l4.8 4.8m0 -4.8l-4.8 4.8`, INK, 1.4) + Ln(`M${f(cx - 5)} 12.6h10M${f(cx - 3)} 11v3.2M${f(cx)} 11v3.2M${f(cx + 3)} 11v3.2`, INK, 1);
    } else {
      const br = o.brow == null ? 1 : o.brow;
      s += [-1, 1].map(d => { const x = ex(d), w = ew(d);
        return Ln(`M${f(x - d * 2.9 * w)} ${f(-6.2 + br * .9)}L${f(x + d * 3.4 * w)} ${f(-6.6 - br * 1.2)}`, INK, 1.7) +
          Ln(`M${f(x - 2.5 * w)} -1.6Q${f(x)} ${f(-3.4)} ${f(x + 2.5 * w)} -1.6`, INK, 1.25) + Ci(x + sg * .3, -1.2, 1.25 * (.75 + w * .25), ink); }).join('');
      s += Ln(`M${f(cx + sg * .4)} 1.6L${f(cx + sg * (1.2 + at * 2.4))} 6.6L${f(cx + sg * at * .6 - .9 * (at < .1 ? 1 : 0))} 7.4`, INK, .85, 'opacity=".7"');
      if (!o.beard) s += Ln(`M${f(cx + sg * .4 - 2.5)} 12.4Q${f(cx + sg * .4)} ${f(13.2 - (o.grim ? 1.6 : 0))} ${f(cx + sg * .4 + 2.5)} 12.2`, o.lip || INK, o.lip ? 1.7 : 1.05);
    }
    /* 髯口：挂在嘴上的一把长须 */
    if (o.beard) { const L = 24 + o.beard * 20, x = cx * .8;
      s += P(`M${f(x - 9.4)} 8.6C${f(x - 13)} 20 ${f(x - 10.6)} ${f(L - 6)} ${f(x - 4)} ${f(L + 4)}C${f(x - 2.4)} ${f(L - 4)} ${f(x - 1)} ${f(L - 2)} ${f(x)} ${f(L + 7)}C${f(x + 1)} ${f(L - 2)} ${f(x + 2.4)} ${f(L - 4)} ${f(x + 4)} ${f(L + 4)}C${f(x + 10.6)} ${f(L - 6)} ${f(x + 13)} 20 ${f(x + 9.4)} 8.6C${f(x + 5)} 11.6 ${f(x - 5)} 11.6 ${f(x - 9.4)} 8.6Z`) +
        Ln(`M${f(x - 5)} 15C${f(x - 6.6)} ${f(L * .6)} ${f(x - 5.6)} ${f(L - 8)} ${f(x - 4)} ${f(L - 2)}M${f(x + 3)} 15C${f(x + 4)} ${f(L * .6)} ${f(x + 3.6)} ${f(L - 8)} ${f(x + 3)} ${f(L - 3)}`, GLOW, .8, 'opacity=".4"'); }
    s += G(`translate(${f(cx * .18)} 0)`, hg.front);
    return G(`translate(${pt(c.C)}) rotate(${f(-(o.nod || 0) * .7 - (o.lean || 0) * .4)}) scale(${f(k)})`, s, 'pp-head');
  }

  /* ---- 人形：先摆骨架，再穿衣 ----
     lf/lb 前后腿 [大腿角, 小腿角]，af/ab 前后臂 [上臂角, 前臂角]，lean 身子前倾。 */
  function man(o) {
    const s = o.s || 1, ac = COL[o.col] || COL.cinnabar, A1 = ac[0], A2 = ac[1];
    const B = { slim: [14, 5.6, 4.6, 9.5], mid: [18.5, 7, 5.4, 12], heavy: [26, 9.6, 7.4, 17] }[o.build || 'mid'];
    const bw = B[0] * s, lw = B[1] * s, aw = B[2] * s, ww = B[3] * s;
    const TH = 50 * s, SH = 52 * s, TO = (o.torso || 62) * s, UA = (o.ua || 37) * s, FA = (o.fa || 35) * s, gy = 306;
    const lf = o.lf || [16, -2], lb = o.lb || [-14, -20], af = o.af || [20, 60], ab = o.ab || [-16, 6], lean = o.lean || 0;
    const kf0 = mv([0, 0], lf[0], TH), ff0 = mv(kf0, lf[1], SH), kb0 = mv([0, 0], lb[0], TH), fb0 = mv(kb0, lb[1], SH);
    const H = [o.x || 124, f(gy - 5 * s - Math.max(ff0[1], fb0[1]) - (o.lift || 0))];
    const Kf = [H[0] - 3 * s + kf0[0], H[1] + kf0[1]], Ff = [H[0] - 3 * s + ff0[0], H[1] + ff0[1]], Kb = [H[0] + 4 * s + kb0[0], H[1] + kb0[1]], Fb = [H[0] + 4 * s + fb0[0], H[1] + fb0[1]];
    const up = [-Math.sin(rad(lean)), -Math.cos(rad(lean))], rt = [Math.cos(rad(lean)), -Math.sin(rad(lean))];
    const at = (p, u, r) => [f(p[0] + up[0] * u + rt[0] * r), f(p[1] + up[1] * u + rt[1] * r)];
    const N = at(H, TO, 0), Sf = at(N, -7 * s, -bw * .78), Sb = at(N, -7 * s, bw * .95);
    const Ef = mv(Sf, af[0], UA), Hf = mv(Ef, af[1], FA), Eb = mv(Sb, ab[0], UA), Hb = mv(Eb, ab[1], FA);
    const hk = (o.head || 1) * 1.14 * s, C = at(N, 25 * hk, -1 * s);
    const c = { s, A1, A2, H, N, Sf, Sb, Ef, Hf, Eb, Hb, Kf, Ff, Kb, Fb, C, at, gy, bw, ww, lw, aw };
    const boot = (F, col) => P(`M${f(F[0] + 5 * s)} ${f(F[1] - 6 * s)}L${f(F[0] + 6 * s)} ${f(F[1] + 5 * s)}L${f(F[0] - 15 * s)} ${f(F[1] + 5 * s)}C${f(F[0] - 15 * s)} ${f(F[1] + 1 * s)} ${f(F[0] - 9 * s)} ${f(F[1] - 2 * s)} ${f(F[0] - 5 * s)} ${f(F[1] - 6 * s)}Z`, col);
    const hemY = o.robe && o.robe < 1 ? H[1] + (gy - H[1]) * o.robe - 5 * s : 0;
    const leg = (K, F, hipx, col) => { const a = [hipx, H[1]]; let g;
      if (!hemY) g = taper(a, K, lw * 1.1, lw * .84) + taper(K, F, lw * .84, lw * .56);
      else if (hemY < K[1]) { const q = (hemY - a[1]) / (K[1] - a[1]); g = taper([a[0] + (K[0] - a[0]) * q, hemY], K, lw * (1.1 - .26 * q), lw * .84) + taper(K, F, lw * .84, lw * .56); }
      else { const q = Math.min(.9, (hemY - K[1]) / (F[1] - K[1])); g = taper([K[0] + (F[0] - K[0]) * q, hemY], F, lw * (.84 - .28 * q), lw * .56); }
      return `<g opacity="${OP[col] || 1}">${g}</g>` + boot(F, INK); };
    const OP = { [WASH]: .66, [PALE]: .36 };
    const sl = o.sleeve == null ? (o.build === 'heavy' ? .95 : 1.45) : o.sleeve;
    const arm = (Sh, E, Ha, col, sk) => { const W = [Ha[0] + (E[0] - Ha[0]) * .16, Ha[1] + (E[1] - Ha[1]) * .16]; return `<g opacity="${OP[col] || 1}">` + taper(Sh, E, aw * 1.04, aw * .96) + taper(E, W, aw * .96, aw * sl) + (sl > 1.2 ? P(`M${pt(E)}L${pt(W)}L${f(W[0] + (E[0] - W[0]) * .12)} ${f(W[1] + aw * sl * 2.6)}Q${f((E[0] + W[0]) / 2)} ${f(Math.max(E[1], W[1]) + aw * sl * 1.2)} ${pt(E)}Z`) : '') + '</g>' + Ci(Ha[0], Ha[1], aw * .8, sk, `stroke="${INK}" stroke-width="1"`); };
    let out = '';
    if (o.rods) out += rodTo(Hf, -6) + rodTo(at(H, 20 * s, 6 * s), 10) + rodTo(Hb, 8);
    if (o.back) out += o.back(c);
    /* 后臂、后腿稍浅一点，像离幕布远一层 */
    if (!o.noArmB) out += `<g class="pp-armb">` + (o.itemB ? o.itemB(c) : '') + arm(Sb, Eb, Hb, PALE, SKIN2) + `</g>`;
    out += leg(Kb, Fb, H[0] + 4 * s, PALE);
    if (!o.robe || o.robe < 1) out += leg(Kf, Ff, H[0] - 3 * s, WASH); else out += boot(Ff, INK);
    /* 身子 */
    const Wf = [H[0] - ww, H[1] - 6 * s], Wb = [H[0] + ww, H[1] - 6 * s];
    const So = at(Sf, 2 * s, -aw * .7), Sbo = at(Sb, 2 * s, aw * .7);
    out += P(`M${pt(So)}Q${pt(at(N, 3 * s, 0))} ${pt(Sbo)}C${f(Sbo[0] + 2 * s)} ${f((Sbo[1] + Wb[1]) / 2)} ${f(Wb[0] + 3 * s)} ${f(Wb[1] - 14 * s)} ${pt(Wb)}L${f(Wb[0])} ${f(H[1] + 8 * s)}L${f(Wf[0])} ${f(H[1] + 8 * s)}L${pt(Wf)}C${f(Wf[0] - 3 * s)} ${f(Wf[1] - 14 * s)} ${f(So[0] - 3 * s)} ${f((So[1] + Wf[1]) / 2)} ${pt(So)}Z`, WASH);
    /* 下摆：robe 1 拖到脚面，小于 1 是短衣 */
    if (o.robe) {
      const len = o.robe, fl = (o.flare || 1) * s, flow = (o.flow || 0) * s;
      const y1 = len >= 1 ? gy - 3 * s : H[1] + (gy - H[1]) * len;
      const xl = Math.min(Ff[0], Fb[0], H[0] - ww) - (len >= 1 ? 14 : 8) * fl, xr = Math.max(Ff[0], Fb[0], H[0] + ww) + (len >= 1 ? 12 : 8) * fl + flow;
      const xm = (xl + xr) / 2, sag = 5 * s;
      const d = `M${pt(Wf)}C${f(Wf[0] - 4 * s)} ${f((Wf[1] + y1) / 2)} ${f(xl + 4 * s)} ${f(y1 - 30 * s)} ${f(xl)} ${f(y1)}Q${f((xl + xm) / 2)} ${f(y1 + sag)} ${f(xm)} ${f(y1 - 1 * s)}Q${f((xm + xr) / 2)} ${f(y1 + sag)} ${f(xr)} ${f(y1 - 4 * s - flow * .2)}C${f(xr - 6 * s - flow * .5)} ${f(y1 - 34 * s)} ${f(Wb[0] + 6 * s)} ${f((Wb[1] + y1) / 2)} ${pt(Wb)}Z`;
      out += P(d, FADE);
      if (o.panel) { /* 前襟一条带颜色的幅子 */
        const px = H[0] - ww * .2, pw = ww * .9, py = y1 - 6 * s;
        out += P(`M${f(px - pw)} ${f(H[1])}L${f(px - pw * 1.5)} ${f(py)}Q${f(px)} ${f(py + 4 * s)} ${f(px + pw * 1.5)} ${f(py)}L${f(px + pw)} ${f(H[1])}Z`, A2) +
          P(`M${f(px - pw)} ${f(H[1])}L${f(px - pw * 1.5)} ${f(py)}Q${f(px)} ${f(py + 4 * s)} ${f(px + pw * 1.5)} ${f(py)}L${f(px + pw)} ${f(H[1])}Z`, `url(#pp-${o.panel})`, 'opacity=".55"');
      }
      out += Ln(`M${f(xl + 3 * s)} ${f(y1 - 7 * s)}Q${f((xl + xm) / 2)} ${f(y1 - 2 * s)} ${f(xm)} ${f(y1 - 8 * s)}Q${f((xm + xr) / 2)} ${f(y1 - 2 * s)} ${f(xr - 4 * s)} ${f(y1 - 11 * s - flow * .2)}`, GLOW, 1.2, 'opacity=".6"') +
        Ln(`M${f(H[0] - ww * .5)} ${f(H[1] + 10 * s)}Q${f(H[0] - ww * .9)} ${f((H[1] + y1) / 2)} ${f(xl + (xm - xl) * .45)} ${f(y1 - 12 * s)}M${f(H[0] + ww * .3)} ${f(H[1] + 10 * s)}Q${f(H[0] + ww * .5)} ${f((H[1] + y1) / 2)} ${f(xm + (xr - xm) * .35)} ${f(y1 - 13 * s)}`, GLOW, .9, 'opacity=".32"');
      c.hem = [xl, xr, y1];
    }
    /* 甲：腿前两片甲裙 */
    if (o.tasset) {
      const t = (x, w, l, col) => P(`M${f(x - w)} ${f(H[1] - 2 * s)}L${f(x - w * 1.25)} ${f(H[1] + l - 8 * s)}Q${f(x)} ${f(H[1] + l + 6 * s)} ${f(x + w * 1.25)} ${f(H[1] + l - 8 * s)}L${f(x + w)} ${f(H[1] - 2 * s)}Z`, col);
      const l = 46 * s * o.tasset;
      out += t(H[0] + ww * .7, ww * .8, l, A2) + t(H[0] + ww * .7, ww * .8, l, 'url(#pp-scale)').replace('/>', ' opacity=".5"/>') + t(H[0] - ww * .7, ww * .9, l + 4 * s, A1) + t(H[0] - ww * .7, ww * .9, l + 4 * s, 'url(#pp-scale)').replace('/>', ' opacity=".6"/>');
    }
    /* 腰带、领口 */
    out += P(`M${f(Wf[0] - 2 * s)} ${f(Wf[1] - 3 * s)}L${f(Wb[0] + 2 * s)} ${f(Wb[1] - 3 * s)}L${f(Wb[0] + 2 * s)} ${f(Wb[1] + 5 * s)}L${f(Wf[0] - 2 * s)} ${f(Wf[1] + 5 * s)}Z`, o.belt === 0 ? INK : A1) + (o.belt === 0 ? '' : Ci(H[0] - ww * .2, H[1] - 5 * s, 3 * s, GLOW));
    out += PL(`M${pt(at(N, 2 * s, -6.4 * s))}L${pt(at(N, -17 * s, .6 * s))}L${pt(at(N, 2 * s, 7.4 * s))}Z`, PAPER, 1) + Ln(`M${pt(at(N, 3 * s, -7.6 * s))}L${pt(at(N, -19.6 * s, .8 * s))}L${pt(at(N, 3 * s, 8.6 * s))}`, o.collar === 0 ? INK : A1, 2.6);
    if (o.sash) out += P(`M${f(Wb[0])} ${f(Wb[1] - 2 * s)}C${f(Wb[0] + 22 * s)} ${f(Wb[1] + 2 * s)} ${f(Wb[0] + 30 * s)} ${f(Wb[1] + 26 * s)} ${f(Wb[0] + 50 * s)} ${f(Wb[1] + 30 * s)}C${f(Wb[0] + 38 * s)} ${f(Wb[1] + 40 * s)} ${f(Wb[0] + 22 * s)} ${f(Wb[1] + 34 * s)} ${f(Wb[0] + 14 * s)} ${f(Wb[1] + 20 * s)}C${f(Wb[0] + 16 * s)} ${f(Wb[1] + 40 * s)} ${f(Wb[0] + 24 * s)} ${f(Wb[1] + 54 * s)} ${f(Wb[0] + 36 * s)} ${f(Wb[1] + 62 * s)}C${f(Wb[0] + 18 * s)} ${f(Wb[1] + 62 * s)} ${f(Wb[0] + 4 * s)} ${f(Wb[1] + 40 * s)} ${f(Wb[0] - 2 * s)} ${f(Wb[1] + 6 * s)}Z`, A1);
    if (o.pauldron) {
      const pd = (S, k, col) => G(`translate(${pt(S)}) rotate(${-lean - 8}) scale(${f(s * k)})`, P('M-13 3C-14 -7 -5 -12 5 -10C12 -9 17 -3 16 4L18 11C10 5 -4 3 -13 3Z', col) + Ln('M-9 -2C-3 -6 6 -5 12 0', GLOW, 1.1, 'opacity=".7"') + Ln('M-12 4C-3 2 9 5 17 10', A1, 2.4));
      out += pd(Sb, 1, INK2) + pd(Sf, 1.1, INK);
    }
    if (o.mid) out += o.mid(c);
    out += head(o, c, A1, A2);
    out += `<g class="pp-arm">` + (o.item ? o.item(c) : '') + arm(Sf, Ef, Hf, WASH, SKIN) + (o.cuff ? Ln(`M${pt(mv(Hf, af[1] + 180 - 90, aw))}L${pt(mv(Hf, af[1] + 180 + 90, aw))}`, A1, 3) : '') + `</g>`;
    if (o.front) out += o.front(c);
    return out;
  }

  /* ---- 兵器：柄穿过手，ang 是柄朝上那头往前倒的角度 ---- */
  const shaft = (h, ang, upL, dnL, w = 3.2) => { const t = mv(h, 180 - ang, upL), b = mv(h, -ang, dnL); return [t, b, `<path d="M${pt(b)}L${pt(t)}" stroke="${INK}" stroke-width="${w}" stroke-linecap="round"/>`]; };
  const tip = (t, ang, s, inner) => G(`translate(${pt(t)}) rotate(${-ang}) scale(${f(s)})`, inner);
  const BLADE = {
    glaive: A1 => PL('M-3 6L-3 -6C-20 -20 -24 -54 -4 -80C-4 -54 6 -36 13 -24C11 -12 6 -2 3 6Z') + Ln('M-9 -26C-12 -42 -9 -56 -5 -66', INK, .9, 'opacity=".55"') + P('M-7 4h14v6h-14Z', A1) + P('M4 10C10 18 8 30 2 38C0 28 -2 20 -3 10Z', A1),
    spear: A1 => PL('M0 -44L7 -16L3 -8V6H-3V-8L-7 -16Z') + Ln('M0 -36V-14', INK, .9, 'opacity=".55"') + P('M-4 6C-12 14 -10 28 -4 36C-2 28 2 28 4 36C10 26 10 14 4 6Z', A1),
    sabre: A1 => PL('M-3.4 0C-8 -30 -5 -64 9 -90C7 -60 6 -30 4.6 0Z') + Ln('M-1 -10C-3 -34 -1 -58 5 -76', INK, .9, 'opacity=".5"') + P('M-9 -2h18v5h-18Z', A1) + P('M-2.6 3h5.2v17h-5.2Z') + Ci(0, 22, 3.6, A1),
    sword: A1 => PL('M0 -92L4.4 -78L3.6 0H-3.6L-4.4 -78Z') + Ln('M0 -80V-8', INK, .8, 'opacity=".5"') + P('M-10 -2C-4 2 4 2 10 -2L10 3H-10Z', A1) + P('M-2.4 3h4.8v15h-4.8Z') + Ln('M0 20C-4 30 2 36 -2 46', A1, 2.2),
    club: A1 => P('M-4 6L-5 -8C-14 -16 -16 -46 -8 -62C-4 -70 4 -70 8 -62C16 -46 14 -16 5 -8L4 6Z') + [[-9, -24], [8, -30], [-8, -44], [7, -50], [0, -62], [0, -16]].map(q => Ci(q[0], q[1], 2.4, GLOW, 'opacity=".8"')).join(''),
  };

  const FIG = {};
  const pole = (c, hand, ang, upL, dnL, kind, k = 1, w) => { const [t, , ln] = shaft(hand, ang, upL * c.s, dnL * c.s, w); return ln + (kind ? tip(t, ang, c.s * k, BLADE[kind](c.A1)) : ''); };

  /* ---- 主角：离杆人。剪断了自己的线，腕上还拖着线头 ---- */
  FIG.hero = () => man({
    turn: -0.25, col: 'cinnabar', build: 'mid', lean: 2, lf: [8, 1], lb: [-7, -3], af: [9, 20], ab: [-12, -2], hat: 'knot', nod: -2, robe: .5, flare: 1.1, sash: 1, cuff: 1,
    back: c => P(`M${pt(c.at(c.N, -4, 4))}C${f(c.N[0] + 34)} ${f(c.N[1] - 12)} ${f(c.N[0] + 52)} ${f(c.N[1] + 14)} ${f(c.N[0] + 84)} ${f(c.N[1] - 2)}C${f(c.N[0] + 70)} ${f(c.N[1] + 20)} ${f(c.N[0] + 50)} ${f(c.N[1] + 26)} ${f(c.N[0] + 34)} ${f(c.N[1] + 16)}C${f(c.N[0] + 46)} ${f(c.N[1] + 34)} ${f(c.N[0] + 60)} ${f(c.N[1] + 40)} ${f(c.N[0] + 74)} ${f(c.N[1] + 38)}C${f(c.N[0] + 52)} ${f(c.N[1] + 54)} ${f(c.N[0] + 24)} ${f(c.N[1] + 40)} ${pt(c.at(c.N, -16, 6))}Z`, c.A1) +
      thread(c.Hb, 30, -8) + thread(c.at(c.N, -6, 12), 44, -10),
    item: c => tip(c.Hf, 160, .94, BLADE.sabre(c.A1)) + thread(c.Ef, 26, 6),
    mid: c => Ln(`M${f(c.hem[0] + 12)} ${f(c.hem[2] - 22)}L${f(c.H[0] - 2)} ${f(c.H[1] + 4)}`, GLOW, 1, 'opacity=".45"'),
  });

  /* ================= 第一折 后台 ================= */
  /* 断臂偶：少了一条胳膊，头歪着，线还挂在身上 */
  FIG.broken = () => man({
    turn: 0.35, col: 'indigo', build: 'slim', rods: 1, lean: 6, nod: 16, lf: [7, 0], lb: [-6, -3], af: [10, 16], noArmB: 1, hat: 'knot', robe: .62, flare: .8, belt: 0,
    back: c => { const q = [c.Sb[0] + 22, c.Sb[1] + 44]; return P(`M${pt(c.at(c.Sb, 4, -2))}l14 10l-4 8l8 6l-10 6l-12 -12Z`, INK2) + Ln(`M${f(c.Sb[0] + 9)} ${f(c.Sb[1] + 16)}Q${f(c.Sb[0] + 20)} ${f(c.Sb[1] + 26)} ${pt(q)}`, INK, 1.2, 'opacity=".75"') + taper(q, [q[0] + 6, q[1] + 30], 4.4, 3.4, INK2) + taper([q[0] + 6, q[1] + 30], [q[0] - 2, q[1] + 58], 3.4, 2.6, INK2) + Ci(q[0] - 2, q[1] + 60, 3.8, INK2); },
    item: c => pole(c, c.Hf, -12, 12, 50, 0, 1, 3.4) + tip(mv(c.Hf, 12, 50 * c.s), 168, c.s * .86, BLADE.club(c.A1)),
    mid: c => Ln(`M${pt(c.at(c.N, -24, -4))}l5 10l-7 8l6 10`, GLOW, 1.2, 'opacity=".75"') + P(`M${f(c.H[0] - 6)} ${f(c.H[1] - 30)}l9 3l-3 9l-8 -3Z`, c.A1),
  });
  /* 纸人：扎出来陪葬的，白纸身子，两腮点红 */
  FIG.paper = () => man({
    turn: 0, col: 'cinnabar', build: 'slim', s: .98, rods: 1, lean: 0, lf: [3, 0], lb: [-3, 0], af: [34, 96], ab: [-22, -4], hat: 'tall', robe: 1, flare: .55, belt: 1, face: 'blank',
    item: c => G(`translate(${pt(c.Hf)}) rotate(-24)`, P('M0 2L-34 -24A44 44 0 0 1 16 -40Z', PAPER) + Ln('M0 2L-34 -24A44 44 0 0 1 16 -40Z', INK, 1.6) + Ln('M0 2L-22 -33M0 2L-8 -39M0 2L5 -41', INK, 1) + Ln('M-27 -20A34 34 0 0 1 12 -32', c.A1, 2.2)),
    front: c => P(`M${pt(c.Wn = [c.H[0] - c.ww + 3, c.H[1] + 10])}L${f(c.hem[0] + 9)} ${f(c.hem[2] - 8)}L${f(c.hem[1] - 9)} ${f(c.hem[2] - 10)}L${f(c.H[0] + c.ww - 3)} ${f(c.H[1] + 10)}Z`, PAPER, 'opacity=".92"') +
      Ln(`M${f(c.H[0])} ${f(c.H[1] + 16)}V${f(c.hem[2] - 14)}`, INK, 1, 'stroke-dasharray="2 6"') + Ci(c.C[0] - 7.4, c.C[1] + 6, 3.4, c.A1) + Ci(c.C[0] + 7.4, c.C[1] + 6, 3.4, c.A1),
  });
  /* 守箱人：背着整口戏箱的大个子 */
  FIG.keeper = () => man({
    turn: -0.4, col: 'malachite', build: 'heavy', s: 1.02, rods: 1, lean: 7, nod: -4, head: .9, lf: [11, 1], lb: [-10, -3], af: [12, 34], ab: [-8, 22], hat: 'helm', robe: .5, flare: 1.2, tasset: .9, beard: .5,
    back: c => G(`translate(${f(c.N[0] + 34)} ${f(c.N[1] + 6)}) rotate(-20)`, P('M-30 -44H34V40H-30Z') + P('M-30 -44H34V-32H-30Z', c.A2) + Ln('M-24 -26H28M-24 28H28M-24 -26V28M28 -26V28', GLOW, 1.2, 'opacity=".6"') +
      P('M-6 -8h12v14h-12Z', c.A1) + Ci(0, -1, 2.6, GLOW) + Ln('M-30 -20C-46 -18 -52 -4 -50 10M-30 20C-44 22 -52 12 -50 2', INK, 4)),
    item: c => pole(c, c.Hf, -8, 16, 34, 0, 1, 4.2) + tip(mv(c.Hf, 8, 34 * c.s), 172, c.s * 1.1, BLADE.club(c.A1)),
  });
  /* 失败品：拼错了的偶。一条胳膊太长，多出一只手，角一长一短 */
  FIG.botch = () => man({
    turn: 0.2, col: 'violet', build: 'mid', s: 1.02, rods: 1, lean: 7, nod: 16, lf: [11, 2], lb: [-9, -4], af: [14, 22], fa: 62, ab: [-18, -8], hat: 'horns', face: 'skull', robe: .56, flare: 1.1, belt: 0,
    back: c => taper(c.at(c.N, -22, 10), [c.N[0] + 36, c.N[1] + 34], 5, 4, INK2) + taper([c.N[0] + 36, c.N[1] + 34], [c.N[0] + 46, c.N[1] + 72], 4, 3, INK2) +
      [-30, 0, 30].map(a => taper([c.N[0] + 46, c.N[1] + 72], mv([c.N[0] + 46, c.N[1] + 72], -a - 8, 16), 2.2, .8, INK2)).join(''),
    item: c => [-34, -8, 18, 44].map(a => taper(c.Hf, mv(c.Hf, a + 30, 26 * c.s), 3, .7)).join(''),
    mid: c => Ln(`M${pt(c.at(c.N, -10, -9))}L${pt(c.at(c.N, -46, 8))}`, GLOW, 1.2, 'stroke-dasharray="1 4.6" opacity=".9"') + Ln(`M${pt(c.at(c.N, -30, -10))}l10 2M${pt(c.at(c.N, -40, -9))}l10 3`, GLOW, 1, 'opacity=".6"') +
      P(`M${f(c.H[0] - 9)} ${f(c.H[1] + 12)}l14 2l-2 15l-13 -3Z`, c.A1) + P(`M${f(c.H[0] + 4)} ${f(c.H[1] + 34)}l10 -2l3 12l-11 3Z`, c.A2),
  });
  /* 旧班主的影子：拉得老长，没有脚，下半截化在地上 */
  FIG.master = () => man({
    turn: 0, col: 'ochre', build: 'mid', s: 1.12, lean: 4, nod: 4, torso: 74, lf: [4, 0], lb: [-4, 0], af: [34, 92], fa: 44, ua: 44, ab: [-20, 10], hat: 'wing', robe: 1, flare: 1.5, flow: 46, beard: 1.4, eye: HOT, belt: 1, panel: 'coin',
    back: c => P(`M${f(c.H[0] - 60)} 310C${f(c.H[0] - 20)} 296 ${f(c.H[0] + 40)} 300 ${f(c.H[0] + 120)} 304C${f(c.H[0] + 80)} 312 ${f(c.H[0] + 20)} 316 ${f(c.H[0] - 60)} 310Z`, INK, 'opacity=".55"'),
    item: c => Ln(`M${pt(c.Hf)}C${f(c.Hf[0] - 10)} ${f(c.Hf[1] - 70)} ${f(c.Hf[0] - 70)} ${f(c.Hf[1] - 80)} ${f(c.Hf[0] - 64)} ${f(c.Hf[1] - 20)}C${f(c.Hf[0] - 60)} ${f(c.Hf[1] + 30)} ${f(c.Hf[0] - 20)} ${f(c.Hf[1] + 60)} ${f(c.Hf[0] - 44)} ${f(c.Hf[1] + 104)}C${f(c.Hf[0] - 56)} ${f(c.Hf[1] + 124)} ${f(c.Hf[0] - 78)} ${f(c.Hf[1] + 122)} ${f(c.Hf[0] - 80)} ${f(c.Hf[1] + 106)}`, INK, 3) +
      Ln(`M${f(c.Hf[0] - 80)} ${f(c.Hf[1] + 106)}l-2 -10m2 10l-9 -3`, INK, 1.6) + taper(mv(c.Hf, 30, 10), mv(c.Hf, 210, 14), 3, 3.4),
    front: c => [0, 1, 2, 3].map(i => taper(c.Hb, mv(c.Hb, -30 + i * 22, 20), 2.2, .6, INK2)).join(''),
  });

  /* ---- 披风、靠旗 ---- */
  const cape = (c, len = 1, flow = 40, col = INK2) => {
    const y = c.H[1] + (c.gy - c.H[1]) * len - 4, x0 = c.Sb[0], y0 = c.Sb[1] - 6, xr = c.H[0] + c.ww + flow * c.s;
    return P(`M${f(c.Sf[0])} ${f(c.Sf[1] - 6)}L${f(x0 + 6)} ${f(y0)}C${f(x0 + 30)} ${f(y0 + 40)} ${f(xr - 10)} ${f(y - 70)} ${f(xr)} ${f(y)}Q${f(xr - 16)} ${f(y + 8)} ${f(xr - 30)} ${f(y - 2)}Q${f(xr - 44)} ${f(y + 8)} ${f(c.H[0] + c.ww)} ${f(y - 6)}L${f(c.H[0] - c.ww)} ${f(c.H[1])}Z`, col) +
      Ln(`M${f(x0 + 8)} ${f(y0 + 6)}C${f(x0 + 30)} ${f(y0 + 44)} ${f(xr - 14)} ${f(y - 70)} ${f(xr - 4)} ${f(y - 6)}`, c.A1, 2, 'opacity=".9"');
  };
  const flags = (c, k = 1, angs = [16, -8, -32, -56]) => {
    const B = c.at(c.N, -2, 5 * c.s);
    return angs.map((a, i) => G(`translate(${pt(B)}) rotate(${-a}) scale(${f(c.s * k)})`, Ln('M0 0V-78', INK, 2.4) + P('M0 -78L30 -62C24 -56 26 -50 31 -44L0 -34Z', i % 2 ? c.A2 : c.A1) + Ln('M3 -70L22 -60M3 -42L21 -48', GLOW, 1, 'opacity=".75"') + Ci(0, -80, 2.6, GLOW))).join('');
  };
  /* 吊在线上的小偶 */
  const mini = (x, y, k, rot = 0) => G(`translate(${f(x)} ${f(y)}) rotate(${rot}) scale(${k})`, Ci(0, 0, 7) + P('M-6 8H6L9 34H-9Z') + taper([-6, 11], [-15, 30], 2.6, 1.6) + taper([6, 11], [13, 32], 2.6, 1.6) + taper([-4, 34], [-7, 56], 3, 1.8) + taper([4, 34], [8, 55], 3, 1.8) + Ln('M-5 14h10', GLOW, 1, 'opacity=".7"'));

  /* 水袖：从手上甩出去的一条白绸 */
  const sleeve = (h, d, A1, op) => G(`translate(${pt(h)})`, P(`M0 0C${d * 30} -28 ${d * 58} 2 ${d * 44} 46C${d * 34} 78 ${d * 52} 112 ${d * 76} 104C${d * 54} 136 ${d * 14} 106 ${d * 27} 48C${d * 35} 14 ${d * 20} 0 ${d * 2} 13Z`, PAPER, `opacity="${op}"`) +
    Ln(`M${d * 6} 2C${d * 30} -14 ${d * 48} 8 ${d * 36} 46C${d * 26} 80 ${d * 40} 106 ${d * 62} 108`, A1, 1.5, 'opacity=".8"'));

  /* ================= 第二折 台口 ================= */
  /* 龙套：扛旗的小卒 */
  FIG.extra = () => man({
    turn: -0.45, col: 'malachite', build: 'mid', s: .96, rods: 1, lean: 2, lf: [8, 1], lb: [-7, -3], af: [14, 92], ab: [-12, -2], hat: 'cap', robe: .5, flare: 1, tasset: 0,
    item: c => pole(c, c.Hf, -3, 118, 104, 'spear', .9) + G(`translate(${pt(mv(c.Hf, 180 + 3, 106 * c.s))}) rotate(3) scale(.9)`, P('M0 0C16 -6 30 6 48 -2L46 30C30 36 16 24 0 30Z', c.A1) + Ln('M6 6C18 2 30 12 42 6M6 22C18 18 30 28 42 22', GLOW, 1, 'opacity=".75"')),
    mid: c => P(`M${f(c.H[0] - 8)} ${f(c.H[1] - 44)}h16v22h-16Z`, c.A2) + Ln(`M${f(c.H[0] - 4)} ${f(c.H[1] - 38)}h8M${f(c.H[0] - 4)} ${f(c.H[1] - 30)}h8`, GLOW, 1.2, 'opacity=".8"'),
  });
  /* 花脸：勾了脸的大将，髯口垂到胸口，大刀拄地 */
  FIG.general = () => man({
    turn: -0.12, col: 'cinnabar', build: 'heavy', s: 1.02, rods: 1, lean: 3, nod: -3, lf: [12, 1], lb: [-11, -3], af: [28, 96], ab: [-40, 38], hat: 'helm', face: 'paint', beard: 1.2, robe: .72, flare: 1.15, pauldron: 1, tasset: 1, panel: 'scale',
    back: c => cape(c, .92, 46),
    item: c => pole(c, c.Hf, 3, 108, 122, 'glaive', 1.05, 4),
  });
  /* 水袖伶：身子拧成一道弯，两条水袖甩开 */
  FIG.dancer = () => man({
    turn: 0.3, col: 'violet', build: 'slim', s: 1.02, rods: 1, lean: 0, nod: 8, lf: [6, 1], lb: [-5, -2], af: [18, 30], ab: [-18, -28], hat: 'bloom', robe: 1, flare: .9, flow: 26, panel: 'wave', sash: 1,
    itemB: c => sleeve(c.Hb, 1, c.A1, .9),
    item: c => sleeve(c.Hf, -1, c.A1, .96),
  });
  /* 鼓师：跪在大鼓后面，两根鼓槌举过头 */
  FIG.drummer = () => man({
    turn: -0.2, col: 'ochre', build: 'mid', s: 1, lean: 4, lf: [8, 1], lb: [-7, -3], af: [34, 80], ab: [24, 70], hat: 'cap', robe: .5, flare: 1.3, lift: 0,
    itemB: c => taper(c.Hb, mv(c.Hb, 44, 40), 2, 2.6, INK2) + Ci(mv(c.Hb, 44, 42)[0], mv(c.Hb, 44, 42)[1], 5, INK2),
    item: c => taper(c.Hf, mv(c.Hf, 34, 44), 2, 2.6) + Ci(mv(c.Hf, 34, 46)[0], mv(c.Hf, 34, 46)[1], 5.4),
    front: c => { const x = c.H[0] - 74, y = 246; return Ln(`M${x - 30} 304L${x - 12} ${y + 20}M${x + 30} 304L${x + 12} ${y + 20}M${x - 22} 290H${x + 22}`, INK, 5) +
      `<ellipse cx="${x}" cy="${y}" rx="40" ry="44" fill="${INK}"/><ellipse cx="${x - 6}" cy="${y}" rx="30" ry="40" fill="${c.A1}"/><ellipse cx="${x - 9}" cy="${y}" rx="22" ry="33" fill="${PAPER}" opacity=".92"/>` +
      Ln(`M${x - 9} ${y - 20}c8 8 8 32 0 40M${x - 16} ${y - 12}c5 6 5 18 0 24`, c.A2, 1.4, 'opacity=".6"') + [-36, -18, 0, 18, 36].map(d => Ci(x + 26, y + d, 2.6, GLOW, 'opacity=".8"')).join(''); },
  });
  /* 刀马旦：背插靠旗，一个弓步把剑递出去 */
  FIG.blade = () => man({
    turn: -0.35, col: 'cinnabar', build: 'slim', s: 1, rods: 1, lean: 2, nod: -4, lf: [7, 1], lb: [-7, -3], af: [8, 14], ab: [-26, 36], hat: 'plume', robe: .46, flare: 1.2, tasset: .7, sash: 1,
    back: c => flags(c, .78),
    item: c => tip(c.Hf, -5, 1, BLADE.sword(c.A1)),
  });
  /* 双枪将：一手一杆枪，站得像座门 */
  FIG.twinspear = () => man({
    turn: 0, col: 'indigo', build: 'heavy', s: 1.04, rods: 1, lean: 2, nod: -2, lf: [12, 1], lb: [-11, -3], af: [30, 100], ab: [-30, -100], hat: 'plume', beard: .6, robe: .6, flare: 1.2, pauldron: 1, tasset: 1.05,
    back: c => flags(c, .9),
    itemB: c => pole(c, c.Hb, -5, 100, 124, 'spear', 1, 3.6),
    item: c => pole(c, c.Hf, 5, 104, 124, 'spear', 1.05, 3.6),
  });
  /* 牵丝师：十指垂线，线上吊着别人 */
  FIG.puppeteer = () => man({
    turn: -0.4, col: 'ochre', build: 'slim', s: 1.12, lean: 5, nod: 8, torso: 70, lf: [4, 0], lb: [-4, 0], af: [92, 112], ua: 42, fa: 42, ab: [52, 96], hat: 'hood', robe: 1, flare: .8, flow: 30, panel: 'dia', eye: HOT,
    itemB: c => G(`translate(${pt(c.Hb)}) rotate(14)`, Ln('M-22 0H22M0 -12V12', INK2, 4)),
    item: c => { const h = c.Hf, q = c.Hb, p1 = [c.H[0] - 96, c.H[1] + 6], p2 = [c.H[0] - 58, c.H[1] + 44];
      return G(`translate(${pt(h)}) rotate(-12)`, Ln('M-26 0H26M0 -14V14', INK, 4.4)) +
        Ln(`M${f(h[0] - 24)} ${f(h[1] + 5)}L${f(p1[0] - 12)} ${f(p1[1] + 26)}M${f(h[0] - 6)} ${f(h[1] + 2)}L${pt(p1)}M${f(h[0] + 22)} ${f(h[1] - 5)}L${f(p1[0] + 12)} ${f(p1[1] + 28)}`, INK, 1, 'opacity=".8"') + mini(p1[0], p1[1] + 4, 1.05, 10) +
        Ln(`M${f(q[0] - 18)} ${f(q[1] + 4)}L${f(p2[0] - 8)} ${f(p2[1] + 22)}M${f(q[0])} ${f(q[1])}L${pt(p2)}M${f(q[0] + 18)} ${f(q[1] - 4)}L${f(p2[0] + 10)} ${f(p2[1] + 24)}`, INK, 1, 'opacity=".8"') + mini(p2[0], p2[1] + 4, .92, -12); },
  });
  /* 无面大将：盔下只有一张白板 */
  FIG.faceless = () => man({
    turn: 0, col: 'cinnabar', build: 'heavy', s: 1.1, lean: 3, nod: -2, lf: [13, 1], lb: [-12, -3], af: [30, 100], ab: [-34, 32], hat: 'plume', face: 'blank', robe: .78, flare: 1.2, pauldron: 1, tasset: 1.1, panel: 'scale',
    back: c => cape(c, .98, 64) + flags(c, 1.02),
    item: c => pole(c, c.Hf, 5, 88, 128, 'glaive', 1.22, 4.6),
  });

  /* ================= 第三折 灯下 ================= */
  const lantern = (x, y, k, A1, A2) => G(`translate(${f(x)} ${f(y)}) scale(${f(k)})`, glowDot(0, 16, 40, '#fff1c0', .5) + Ln('M0 -6V2', INK, 2) + P('M-9 2H9L13 10L10 32H-10L-13 10Z', A1) + P('M-5 8H5L7 13L5 27H-5L-7 13Z', '#fff6d6') + Ln('M-9 2H9M-10 32H10', INK, 2.4) + Ln('M0 34v10M-4 34l-2 8M4 34l2 8', A2, 1.4));
  const chain = d => Ln(d, INK, 4.4, 'stroke-dasharray=".5 6.4"');
  /* 守灯奴：戴着镣，肩上横一根挑灯的杠子 */
  FIG.thrall = () => man({
    turn: -0.45, col: 'ochre', build: 'heavy', s: 1.04, lean: 9, nod: 6, head: .92, lf: [12, 1], lb: [-11, -3], af: [12, 26], fa: 40, ab: [-8, 20], hat: 'horns', robe: .46, flare: 1.2, belt: 1, eye: HOT,
    back: c => { const a = c.at(c.N, 2, -58), b = c.at(c.N, 2, 62); return Ln(`M${pt(a)}L${pt(b)}`, INK2, 5) + lantern(b[0] - 2, b[1] + 6, .9, c.A1, c.A2) + lantern(a[0] + 2, a[1] + 6, 1, c.A1, c.A2); },
    item: c => tip(c.Hf, 158, c.s * 1.3, BLADE.club(c.A1)),
    front: c => chain(`M${pt(c.Hf)}C${f(c.Hf[0] + 10)} ${f(c.Hf[1] + 50)} ${f(c.Ff[0] + 20)} ${f(c.Ff[1] - 40)} ${f(c.Ff[0] + 4)} ${f(c.Ff[1] - 8)}`) + chain(`M${f(c.Ff[0] + 6)} ${f(c.Ff[1] - 4)}Q${f((c.Ff[0] + c.Fb[0]) / 2)} ${f(c.gy + 2)} ${f(c.Fb[0])} ${f(c.Fb[1] - 6)}`) +
      Ci(c.Hf[0], c.Hf[1] - 6, 6.4, 'none', `stroke="${c.A1}" stroke-width="3"`),
  });
  /* 剪灯人：专剪灯花的，一把剪子比人还长 */
  FIG.trimmer = () => man({
    turn: 0.25, col: 'bone', build: 'slim', s: 1.12, lean: 4, nod: 4, torso: 70, lf: [8, 0], lb: [-7, -3], af: [30, 94], ab: [16, 84], ua: 40, fa: 40, hat: 'hood', robe: 1, flare: .9, flow: 22, eye: HOT, belt: 1,
    item: c => { const p = mv(c.Hf, 170, 22); return G(`translate(${pt(p)}) rotate(-8) scale(1.08)`, G('rotate(8)', P('M-4 4L-10 -128L6 -8Z') + Ln('M-6 -8L-9 -112', GLOW, 1.2, 'opacity=".85"') + Ln('M0 6L8 40', INK, 4) + Ci(11, 50, 10, 'none', `stroke="${INK}" stroke-width="4"`)) +
      G('rotate(-8)', P('M4 4L10 -128L-6 -8Z') + Ln('M6 -8L9 -112', GLOW, 1.2, 'opacity=".85"') + Ln('M0 6L-8 40', INK, 4) + Ci(-11, 50, 10, 'none', `stroke="${INK}" stroke-width="4"`)) + Ci(0, 0, 4, c.A1)); },
    mid: c => lantern(c.H[0] + c.ww + 4, c.H[1] + 4, .62, c.A1, c.A2),
  });
  /* 掌灯人：守着最后一盏灯 */
  FIG.lampkeeper = () => man({
    turn: 0, col: 'ochre', build: 'mid', s: 1.12, lean: 4, nod: 2, torso: 70, lf: [6, 0], lb: [-6, 0], af: [40, 110], ab: [-30, -2], hat: 'crown', beard: 1.7, robe: 1, flare: 1.3, flow: 40, panel: 'coin', eye: HOT,
    back: c => Ci(c.C[0], c.C[1] - 4, 50, 'none', `stroke="${HOT}" stroke-width="2.4" opacity=".7"`) + Ci(c.C[0], c.C[1] - 4, 58, 'none', `stroke="${HOT}" stroke-width="1.2" stroke-dasharray="2 7" opacity=".8"`) + glowDot(c.C[0], c.C[1] - 4, 50, '#fff1c0', .5) + cape(c, 1, 56),
    item: c => { const [t, , ln] = shaft(c.Hf, 4, 104 * c.s, 112 * c.s, 4); return ln + Ln(`M${pt(t)}C${f(t[0] - 4)} ${f(t[1] - 26)} ${f(t[0] - 36)} ${f(t[1] - 26)} ${f(t[0] - 36)} ${f(t[1] + 2)}`, INK, 4) + lantern(t[0] - 36, t[1] + 6, 1.5, c.A1, c.A2) +
      [[-70, 20, 20], [-8, -20, -30], [-64, 78, -10]].map(m => G(`translate(${f(t[0] + m[0])} ${f(t[1] + m[1])}) rotate(${m[2]})`, P('M0 0C-8 -10 -16 -8 -14 0C-16 6 -6 6 0 2C6 6 16 6 14 0C16 -8 8 -10 0 0Z'))).join(''); },
  });

  /* ================= 不是偶的东西 ================= */
  const mothWing = (sx, A1, burnt) => G(`translate(120 176) scale(${sx} 1)`,
    P(burnt ? 'M4 -8C20 -52 66 -86 108 -72L98 -58L110 -50L96 -40L102 -28L84 -22C74 -10 62 -2 50 0C34 4 16 4 4 0Z' : 'M4 -8C20 -52 70 -86 110 -72C114 -42 92 -12 50 0C34 4 16 4 4 0Z') +
    P(burnt ? 'M6 2C40 2 74 16 80 40L70 46L74 60L58 56C50 74 34 70 28 52C16 40 8 22 6 2Z' : 'M6 2C40 2 74 16 80 44C82 60 70 70 58 60C50 76 34 70 28 52C16 40 8 22 6 2Z', INK2) +
    Ln('M8 -6C40 -30 76 -58 104 -68M8 -4C44 -20 78 -30 100 -42M8 -2C40 -8 66 -8 84 -16M10 6C34 12 56 26 70 46', GLOW, .9, 'opacity=".4"') +
    (burnt ? Ci(72, -44, 12, HOT) + Ci(72, -44, 6, '#fff6d6') + Ci(50, 34, 7, HOT) + Ci(40, -20, 3.4, HOT) + Ci(88, -58, 3, HOT) + Ln('M106 -70L98 -58L110 -50L96 -40L102 -28L84 -22', HOT, 2) + Ln('M80 40L70 46L74 60L58 56', HOT, 1.8)
      : Ci(72, -44, 13, A1) + Ci(72, -44, 7.4) + Ci(72, -44, 3, GLOW) + Ci(50, 34, 8, A1) + Ci(50, 34, 3.2, GLOW) + Ln('M108 -66C104 -42 88 -18 54 -4', A1, 2, 'stroke-dasharray="1.5 6"')), 'pp-wing');
  const mothBody = () => P('M120 148C131 156 133 202 120 232C107 202 109 156 120 148Z') + Ln('M113 170h14M112 182h16M113 194h14M115 206h10', GLOW, 1.2, 'opacity=".55"') + Ci(120, 144, 9.4) + Ci(115.6, 142, 2.2, GLOW) + Ci(124.4, 142, 2.2, GLOW) +
    Ln('M116 136C110 116 98 108 86 110M124 136C130 116 142 108 154 110', INK, 2) + Ln('M112 126l-8 -2M108 119l-8 0M103 113l-6 3M128 126l8 -2M132 119l8 0M137 113l6 3', INK, 1.3);
  /* 灯蛾 */
  FIG.moth = () => mothWing(1, COL.ochre[0]) + mothWing(-1, COL.ochre[0]) + mothBody();
  /* 飞烬：烧着了还在飞 */
  FIG.ember = () => glowDot(120, 172, 92, '#ffd98a', .42) + mothWing(1, HOT, 1) + mothWing(-1, HOT, 1) + mothBody() + P('M120 160C126 172 126 196 120 214C114 196 114 172 120 160Z', HOT) +
    [[96, 246, 3], [138, 258, 2.4], [112, 274, 2], [150, 236, 1.8], [84, 268, 1.6], [128, 292, 1.5]].map(q => Ci(q[0], q[1], q[2], HOT)).join('');
  /* 偷油鼠：背上捆着偷来的油壶 */
  FIG.rat = () => Ln('M200 270C238 264 240 222 214 212C196 206 186 222 198 230', INK, 5.4) + Ln('M198 230C204 234 208 230 206 226', INK, 2.4) +
    taper([112, 284], [102, 302], 6.4, 3.6, INK2) + P('M106 300h-18c0 -5 8 -7 14 -6Z', INK2) + Ci(104, 220, 11.5, INK2) +
    P('M70 262C76 232 112 212 150 216C188 220 208 244 206 272C204 294 186 302 160 302L96 302C80 300 68 284 70 262Z', WASH) +
    Ci(176, 278, 25, WASH) + P('M150 304C152 296 164 294 176 296L190 300C194 302 194 306 190 306H152Z') + taper([98, 286], [86, 302], 6.6, 3.8) + P('M94 304h-24c0 -6 10 -9 18 -7Z') +
    P('M98 236C86 224 62 232 38 262C32 270 36 277 48 277C66 281 92 275 102 258Z') + Ci(90, 228, 13.4) + Ci(90, 228, 6.4, COL.cinnabar[1]) +
    P('M58 250Q66 244 74 250Q66 255 58 250Z', GLOW) + Ci(38, 266, 3.4, COL.cinnabar[0]) + Ln('M48 268L24 262M48 271L22 274M50 274L28 286', INK, 1) +
    Ln('M112 222C132 214 156 216 176 226M104 244C110 240 116 240 122 242M150 232C160 232 170 236 178 242', GLOW, 1, 'opacity=".4"') +
    Ln('M128 218C134 250 160 250 170 220', INK2, 3.4) + P('M130 216C124 196 136 180 150 178C164 180 176 196 170 216C158 222 142 222 130 216Z', COL.ochre[0]) + P('M130 216C124 196 136 180 150 178C164 180 176 196 170 216C158 222 142 222 130 216Z', 'url(#pp-coin)', 'opacity=".5"') +
    P('M143 178h14l-2 -10h-10Z', COL.ochre[1]) + Ln('M139 168h22', INK, 3) + P('M168 196C176 198 178 208 174 214C170 208 168 204 168 196Z', '#fff1c0', 'opacity=".85"');
  /* 线团：缠住了半张偶脸，几只偶手从线里伸出来 */
  FIG.tangle = () => {
    const [A1, A2] = COL.cinnabar, r = rnd(hashN('tangle2')), cx = 120, cy = 222;
    const hand = (x, y, a, k = 1) => G(`translate(${x} ${y}) rotate(${a}) scale(${k})`, taper([0, 0], [0, -34], 5, 3.6) + [-28, -9, 9, 28].map(d => taper([0, -34], mv([0, -34], 180 - d, 15), 2, .7)).join('') + taper([0, -34], mv([0, -34], 110, 10), 2, .8));
    let s = Ln(`M${cx - 40} ${cy + 46}C${cx - 70} ${cy + 60} ${cx - 86} ${cy + 76} ${cx - 64} 304M${cx + 44} ${cy + 44}C${cx + 80} ${cy + 56} ${cx + 92} ${cy + 80} ${cx + 70} 302C${cx + 60} 310 ${cx + 48} 304 ${cx + 52} 296`, A2, 2.2) +
      hand(cx - 46, cy - 40, -34, 1.1) + hand(cx + 52, cy - 30, 48, 1) + hand(cx - 58, cy + 22, -108, .9) + hand(cx + 30, cy - 54, 12, .8);
    s += Ci(cx, cy, 62);
    for (let i = 0; i < 13; i++) { const ry = 12 + r() * 46, rot = Math.floor(r() * 180); s += `<ellipse cx="${cx}" cy="${cy}" rx="59" ry="${f(ry)}" transform="rotate(${rot} ${cx} ${cy})" fill="none" stroke="${i % 4 === 3 ? GLOW : i % 2 ? A1 : A2}" stroke-width="${i % 4 === 3 ? 1 : 2.2}" opacity="${i % 4 === 3 ? .45 : .95}"/>`; }
    /* 半张偶脸 */
    s += G(`translate(${cx - 14} ${cy - 6}) rotate(-16)`, `<ellipse rx="21" ry="28" fill="${PAPER}"/>` + P('M-15 -8Q-8 -15 -1 -8Q-8 -3 -15 -8Z') + P('M4 -8Q11 -15 17 -8Q11 -3 4 -8Z') + Ln('M1 -26L-2 -4L4 10L0 27', INK, 1, 'opacity=".55"'));
    s += Ln(`M${cx - 44} ${cy - 30}C${cx - 20} ${cy - 10} ${cx + 4} ${cy + 6} ${cx + 30} ${cy + 40}M${cx - 50} ${cy + 4}C${cx - 24} ${cy - 2} ${cx + 6} ${cy - 16} ${cx + 28} ${cy - 44}M${cx - 36} ${cy + 26}C${cx - 16} ${cy + 14} ${cx + 2} ${cy + 16} ${cx + 22} ${cy + 22}`, A1, 2.4);
    s += Ln(`M${cx + 20} ${cy - 76}L${cx + 58} ${cy + 20}`, INK, 2.4) + Ln(`M${cx + 20} ${cy - 76}L${cx + 26} ${cy - 60}`, GLOW, 1.2) + Ln(`M${cx + 20} ${cy - 76}C${cx + 40} ${cy - 96} ${cx + 66} ${cy - 84} ${cx + 60} ${cy - 62}`, A1, 1.6);
    return s;
  };
  /* 烛泪：一堆化了又凝住的蜡，顶着三朵火 */
  FIG.wax = () => glowDot(112, 104, 56, '#fff1c0', .5) +
    P('M96 122C96 114 128 114 128 122L130 150C146 152 160 160 160 172L164 150C164 144 184 144 184 150L186 196C200 214 204 250 198 276C214 284 220 298 206 303C192 308 178 300 164 304C150 309 134 301 118 304C102 308 86 301 70 304C54 308 30 306 30 295C30 286 38 282 46 280C40 250 46 214 60 196L62 170C62 164 80 164 80 170L82 158C86 154 92 152 96 150Z', WASH) + P('M52 280C80 270 170 270 196 280C212 286 218 298 206 303C192 308 178 300 164 304C150 309 134 301 118 304C102 308 86 301 70 304C54 308 30 306 30 295C30 288 40 283 52 280Z', WASH) +
    P('M56 204C40 214 28 232 30 252C32 262 42 262 44 252C44 262 54 264 56 254C58 236 62 222 70 214Z') + P('M38 258C36 270 40 276 42 268Z') + P('M50 262C49 272 53 276 54 268Z') +
    Ln('M104 126v30c0 8 8 8 8 0v-22M120 128v46c0 8 8 8 8 0v-14M70 174v26c0 7 7 7 7 0M172 154v40c0 7 7 7 7 0v-16M92 214v38c0 8 8 8 8 0M140 206v52c0 8 8 8 8 0v-20M178 236v30', GLOW, 1.5, 'opacity=".55"') +
    P('M92 180Q100 172 108 180Q100 187 92 180Z', HOT) + P('M118 180Q126 172 134 180Q126 187 118 180Z', HOT) +
    flame(112, 112, .95) + Ln('M112 114v8', INK, 2) + flame(71, 160, .5) + flame(174, 142, .56) +
    Ln('M56 296C84 290 150 290 186 296', GLOW, 1, 'opacity=".35"');
  /* 灯花妖：灯芯上结出来的一朵火 */
  FIG.wick = () => {
    const [A1, A2] = COL.cinnabar, petal = (a, k, col) => G(`translate(122 168) rotate(${a}) scale(${k})`, P('M0 0C-17 -20 -15 -54 0 -80C15 -54 17 -20 0 0Z', col) + Ln('M0 -8V-62', GLOW, 1, 'opacity=".5"'));
    return glowDot(122, 132, 86, '#ffe3a0', .42) +
      P('M84 300C88 290 104 286 120 286C136 286 152 290 156 300L150 306H90Z') + Ln('M120 288C108 262 132 236 118 206C114 196 118 184 122 172', INK, 6) +
      P('M116 250C92 250 70 236 62 212C84 214 106 226 118 244Z', INK2) + P('M62 212l-10 -8l4 12Z', INK2) + P('M124 232C144 226 164 208 166 186C148 192 130 206 122 226Z', INK2) + P('M166 186l8 -10l2 13Z', INK2) +
      Ln('M70 216C88 222 104 232 114 244M160 192C146 200 134 212 126 226', GLOW, .9, 'opacity=".45"') +
      petal(-78, .86, A2) + petal(78, .86, A2) + petal(-50, 1, A1) + petal(50, 1, A1) + petal(-24, 1.12, A2) + petal(24, 1.12, A2) + petal(0, 1.2, A1) +
      flame(122, 150, 1.5) + P('M122 122C126 134 126 146 122 156C118 146 118 134 122 122Z', '#1d0f09') +
      [[78, 92, 2.4], [168, 80, 2], [150, 54, 1.6], [96, 62, 1.5], [186, 120, 1.6]].map(q => Ci(q[0], q[1], q[2], HOT)).join('');
  };
  /* 黑烟：从地上一缕拧上来，越往上越大 */
  FIG.smoke = () => {
    const cs = [[122, 284, 14], [112, 258, 20], [126, 230, 26], [108, 198, 32], [124, 164, 36], [102, 130, 30], [128, 112, 24]];
    return P('M116 306C120 300 126 296 124 288L112 290C114 296 112 302 108 306Z') + cs.map(q => Ci(q[0], q[1], q[2], WASH)).join('') + cs.slice(2, 6).map(q => Ci(q[0] + 4, q[1] + 3, q[2] * .62, PALE)).join('') +
      Ci(148, 98, 19, WASH) + Ci(168, 82, 14, WASH) + Ci(184, 66, 10, PALE) + Ci(194, 52, 6.6, PALE) + Ci(198, 41, 4, PALE) + Ci(198, 32, 2.4, PALE) +
      taper([92, 176], [58, 200], 11, 8) + taper([58, 200], [34, 186], 8, 5) + [-150, -112, -80].map(a => taper([34, 186], mv([34, 186], a + 200, 20), 3, .8)).join('') +
      taper([150, 168], [186, 190], 11, 8, INK2) + taper([186, 190], [208, 172], 8, 5, INK2) + [150, 112, 80].map(a => taper([208, 172], mv([208, 172], a + 160, 18), 3, .8, INK2)).join('') +
      Ln('M108 258a10 10 0 1 1 10 10M126 230a13 13 0 1 0 -13 13M108 198a16 16 0 1 1 16 16a8 8 0 1 1 -8 -8M124 164a18 18 0 1 0 -18 18M148 98a9 9 0 1 1 -9 9M168 82a6 6 0 1 1 -6 6', GLOW, 1.2, 'opacity=".3"') +
      P('M84 126Q94 116 106 128Q94 134 84 126Z', HOT) + P('M114 124Q126 114 136 122Q126 132 114 124Z', HOT);
  };
  /* 油尽：一盏快见底的大灯，撑着两条油淌成的胳膊 */
  FIG.dreg = () => {
    const [A1, A2] = COL.malachite;
    return glowDot(46, 122, 34, '#fff1c0', .5) +
      P('M150 196C196 204 214 244 208 286C220 290 224 304 214 306H178C174 296 180 290 186 286C190 254 176 226 152 214Z', INK2) +
      P('M106 210C110 236 110 258 98 284L142 284C130 258 130 236 134 210Z') + P('M68 306C72 290 96 282 120 282C144 282 168 290 172 306Z') + Ln('M84 300C104 294 136 294 156 300', GLOW, 1, 'opacity=".45"') +
      P('M34 152C38 198 84 216 120 216C156 216 202 198 206 152C150 166 90 166 34 152Z') + P('M40 170C60 184 92 190 120 190C148 190 180 184 200 170C196 186 186 198 172 204C140 212 100 212 68 204C54 198 44 186 40 170Z', A2) +
      P('M40 170C60 184 92 190 120 190C148 190 180 184 200 170C196 186 186 198 172 204C140 212 100 212 68 204C54 198 44 186 40 170Z', 'url(#pp-coin)', 'opacity=".6"') +
      `<ellipse cx="120" cy="152" rx="86" ry="14" fill="${INK}"/><ellipse cx="120" cy="153" rx="70" ry="8" fill="${INK2}"/><ellipse cx="132" cy="155" rx="34" ry="3.6" fill="${COL.ochre[0]}" opacity=".8"/>` +
      P('M40 150C28 146 22 138 28 130C38 132 46 140 50 150Z') + Ln('M36 140L44 126', INK, 3) + flame(46, 128, .56) +
      P('M76 174Q88 166 98 176Q88 182 76 174Z', HOT) + P('M124 176Q136 166 148 174Q136 182 124 176Z', HOT) +
      P('M60 186C30 200 18 244 26 286C14 290 10 304 20 306H58C62 296 54 290 48 286C44 250 56 220 78 204Z') + Ln('M40 222C36 244 36 264 40 282M30 296h22', GLOW, 1.1, 'opacity=".45"') +
      P('M196 176C200 190 198 198 194 204C190 196 192 186 196 176Z') + P('M170 206C172 220 168 230 166 236C162 226 164 216 170 206Z');
  };

  /* 画一个偶。a.id 是谁；flip=true 时脸朝右（主角）。 */
  const BIGVB = '-10 -30 250 362', LOWVB = '0 40 240 292';
  A.FIG = FIG;
  /* 脚下一笔枯墨，旁边溅几点 */
  const ground = id => { const r = rnd(hashN('gd' + id)), x0 = 44 + r() * 14, x1 = 196 + r() * 16, y = 308;
    return P(`M${f(x0)} ${y + 1}C${f(x0 + 40)} ${f(y - 2.6)} ${f(x1 - 50)} ${f(y - 1.6)} ${f(x1)} ${f(y + .6)}C${f(x1 - 40)} ${f(y + 4.4)} ${f(x0 + 50)} ${f(y + 5)} ${f(x0)} ${y + 1}Z`, INK2) +
      Ln(`M${f(x0 + 24)} ${f(y + 7)}H${f(x1 - 60)}`, INK, 1, 'opacity=".3" stroke-dasharray="14 9 3 12"') + [0, 1, 2, 3].map(() => Ci(x0 - 12 + r() * (x1 - x0 + 24), y + 3 + r() * 9, .7 + r() * 1.3, INK2)).join(''); };
  A.puppet = (a, o = {}) => {
    const id = a && FIG[a.id] ? a.id : 'hero';
    const vb = a && a.k && a.k !== 'human' ? LOWVB : BIGVB;
    return `<svg class="puppet" viewBox="${vb}" xmlns="http://www.w3.org/2000/svg" aria-hidden="true"><g ${o.flip ? 'transform="translate(230 0) scale(-1 1)"' : ''}><g class="pp-body" filter="url(#pp-ink)">${a && a.k === 'moth' ? '' : ground(id)}${FIG[id]()}</g></g></svg>`;
  };
  A.HERO = { k: 'human', id: 'hero' };
  A.hero = () => A.puppet(A.HERO, { flip: true });

  /* ---- 剪纸团花：每张牌按自己的名字长出一朵不同的花 ---- */
  A.rosette = (key, color, o = {}) => {
    const r = rnd(hashN('rose' + key));
    const n = [6, 8, 8, 10, 12][Math.floor(r() * 5)];
    const rings = 3;
    let s = '';
    const petal = (kind, r0, r1, w) => {
      const m = (r0 + r1) / 2;
      if (kind === 0) return `<path d="M0 ${-r0}C${f(w)} ${-f(m)} ${f(w)} ${-f(m)} 0 ${-r1}C${-f(w)} ${-f(m)} ${-f(w)} ${-f(m)} 0 ${-r0}Z"/>`;
      if (kind === 1) return `<path d="M0 ${-r0}L${f(w * 0.7)} ${-f(m)}L0 ${-r1}L${-f(w * 0.7)} ${-f(m)}Z"/>`;
      if (kind === 2) return `<circle cx="0" cy="${-f(m)}" r="${f(Math.min(w * 0.6, (r1 - r0) / 2))}"/>`;
      return `<path d="M${-f(w * 0.8)} ${-f(r0)}Q0 ${-f(r1 + (r1 - r0) * 0.5)} ${f(w * 0.8)} ${-f(r0)}Q0 ${-f(m)} ${-f(w * 0.8)} ${-f(r0)}Z"/>`;
    };
    let r0 = 10;
    for (let i = 0; i < rings; i++) {
      const len = 12 + r() * 12, r1 = r0 + len, k = Math.floor(r() * 4), w = (Math.PI * (r0 + r1)) / n * (0.34 + r() * 0.2);
      const p = petal(k, r0, r1, w), off = i % 2 ? 180 / n : 0;
      for (let j = 0; j < n; j++) s += `<g transform="rotate(${f(j * 360 / n + off)})">${p}</g>`;
      r0 = r1 + 2.5;
    }
    s += `<circle r="6.5"/>`;
    const R = r0 + 1;
    return `<svg class="rosette" viewBox="${-R} ${-R} ${R * 2} ${R * 2}" xmlns="http://www.w3.org/2000/svg" aria-hidden="true"><g fill="${color}">${s}</g><circle r="${f(R - 1)}" fill="none" stroke="${color}" stroke-width="1.4" stroke-dasharray="1.5 4"/></svg>`;
  };

  /* ---- 幕布：一张图当整个戏台的底 ---- */
  A.screenTexture = () => {
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="400" height="400"><filter id="f" x="0" y="0" width="100%" height="100%"><feTurbulence type="fractalNoise" baseFrequency=".012 .6" numOctaves="3" seed="11"/><feColorMatrix values="0 0 0 0 .35  0 0 0 0 .2  0 0 0 0 .05  0 0 0 .22 0"/></filter><filter id="g" x="0" y="0" width="100%" height="100%"><feTurbulence type="fractalNoise" baseFrequency=".7 .015" numOctaves="2" seed="4"/><feColorMatrix values="0 0 0 0 .35  0 0 0 0 .2  0 0 0 0 .05  0 0 0 .16 0"/></filter><rect width="400" height="400" filter="url(#f)"/><rect width="400" height="400" filter="url(#g)"/></svg>`;
    return 'url("data:image/svg+xml,' + encodeURIComponent(svg) + '")';
  };
  A.grain = () => {
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="220" height="220"><filter id="f" x="0" y="0" width="100%" height="100%"><feTurbulence type="fractalNoise" baseFrequency=".9" numOctaves="2" seed="2"/><feColorMatrix values="0 0 0 0 1  0 0 0 0 .9  0 0 0 0 .7  0 0 0 .09 0"/></filter><rect width="220" height="220" filter="url(#f)"/></svg>`;
    return 'url("data:image/svg+xml,' + encodeURIComponent(svg) + '")';
  };

  /* ---- 小图标 ---- */
  A.icon = {
    flame: `<svg viewBox="0 0 24 30" aria-hidden="true"><path d="M12 1C20 10 21 19 12 28C3 19 4 10 12 1Z" fill="currentColor"/><path d="M12 12C16 17 16 22 12 25C8 22 8 17 12 12Z" fill="#fff6d8"/></svg>`,
    shield: `<svg viewBox="0 0 24 26" aria-hidden="true"><path d="M12 1L22 5V13C22 19 17 23 12 25C7 23 2 19 2 13V5Z" fill="currentColor"/></svg>`,
    heart: `<svg viewBox="0 0 24 22" aria-hidden="true"><path d="M12 21C4 15 1 11 1 7A5.5 5.5 0 0 1 12 5A5.5 5.5 0 0 1 23 7C23 11 20 15 12 21Z" fill="currentColor"/></svg>`,
    coin: `<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="10.5" fill="currentColor"/><rect x="8.5" y="8.5" width="7" height="7" fill="#1a0d07"/></svg>`,
  };
})(typeof window !== 'undefined' ? window : globalThis);
