/* 《长明》的牌画：每张戏牌一幅灯影小画。全部用代码画成 SVG，不引用任何外部图片。 */
(function (root) {
  const CM = (root.CM = root.CM || {});
  const A = (CM.art = CM.art || {});

  const INK = '#1a0d07', CUT = '#fff1cc', BONE = '#ead9b0';
  const CIN = '#b8301f', CIN2 = '#7c1b10', MAL = '#1f7360', MAL2 = '#0f4438', IND = '#2c3f86', IND2 = '#18224f';
  const OCH = '#cf8f1f', OCH2 = '#8a5510', GOLD = '#f2c65e', VIO = '#70407e', HIDE = '#4a3327', HIDE2 = '#2a1810';
  const W = 170, H = 112;

  const f = n => Math.round(n * 10) / 10;
  const S = (w = 2) => `stroke="${INK}" stroke-width="${w}" stroke-linejoin="round" stroke-linecap="round"`;
  const P = (d, fill, w = 2, x = '') => `<path d="${d}" fill="${fill}" ${S(w)} ${x}/>`;
  const L = (d, col = INK, w = 2, x = '') => `<path d="${d}" fill="none" stroke="${col}" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round" ${x}/>`;
  const C = (x, y, r, fill, w = 1.6, x2 = '') => `<circle cx="${f(x)}" cy="${f(y)}" r="${r}" fill="${fill}" ${w ? S(w) : ''} ${x2}/>`;
  const G = (t, body, x = '') => `<g transform="${t}" ${x}>${body}</g>`;
  const pt = (p, len, a) => [p[0] + len * Math.sin(a * Math.PI / 180), p[1] + len * Math.cos(a * Math.PI / 180)];
  const pol = (cx, cy, r, a) => [f(cx + r * Math.cos(a * Math.PI / 180)), f(cy + r * Math.sin(a * Math.PI / 180))];
  const limb = (a, b, w, fill) => `<path d="M${f(a[0])} ${f(a[1])}L${f(b[0])} ${f(b[1])}" stroke="${INK}" stroke-width="${w + 2.6}" stroke-linecap="round"/><path d="M${f(a[0])} ${f(a[1])}L${f(b[0])} ${f(b[1])}" stroke="${fill}" stroke-width="${w}" stroke-linecap="round"/>`;

  /* ---------- 小件 ---------- */
  const glow = (x, y, r, col = '#fff8dc', o = .5) => [1, .68, .4].map(k => `<circle cx="${x}" cy="${y}" r="${f(r * k)}" fill="${col}" opacity="${f(o * .55)}"/>`).join('');
  const floor = (y = 100) => `<path d="M0 ${y}H${W}V${H}H0Z" fill="#2a130a" opacity=".92"/><path d="M0 ${y}H${W}" stroke="${CUT}" stroke-width="1" opacity=".35"/>`;
  const flame = (x, y, s = 1, rot = 0, o = {}) => G(`translate(${f(x)} ${f(y)}) rotate(${rot}) scale(${s})`,
    `<path d="M0 0C-11 -1 -13 -14 -5 -23C-4 -16 0 -17 -1 -32C8 -23 13 -12 9 -5C8 -1 4 0 0 0Z" fill="${o.out || '#d9481a'}" ${S(1.5 / s)}/>` +
    `<path d="M0 -1C-6 -2 -7 -10 -3 -15C-2 -11 1 -11 0 -21C5 -15 8 -8 5 -4C4 -2 2 -1 0 -1Z" fill="${o.mid || '#f6a52a'}"/>` +
    `<path d="M0 -2C-3 -3 -3 -7 -1 -10C0 -8 1 -8 1 -12C3 -9 4 -5 2 -3C2 -2 1 -2 0 -2Z" fill="${o.core || '#fff6d2'}"/>`);
  const spark = (x, y, r, col = CUT, x2 = '') => `<path d="M${x} ${f(y - r)}Q${x} ${y} ${f(x + r)} ${y}Q${x} ${y} ${x} ${f(y + r)}Q${x} ${y} ${f(x - r)} ${y}Q${x} ${y} ${x} ${f(y - r)}Z" fill="${col}" stroke="${INK}" stroke-width=".7" ${x2}/>`;
  const dots = (arr, col = CUT, o = .9) => arr.map(d => `<circle cx="${d[0]}" cy="${d[1]}" r="${d[2] || 1.4}" fill="${col}" opacity="${o}"/>`).join('');
  /* 月牙形的刀光：两段弧围成 */
  const lune = (x1, y1, x2, y2, r, R, fill = CUT, o = .9, sw = 1) => `<path d="M${x1} ${y1}A${r} ${r} 0 0 ${sw} ${x2} ${y2}A${R} ${R} 0 0 ${sw ? 0 : 1} ${x1} ${y1}Z" fill="${fill}" opacity="${o}" stroke="${INK}" stroke-width="1" stroke-linejoin="round"/>`;
  const rays = (cx, cy, n, r1, r2, col = CUT, o = .5, a0 = 0, span = 360, wdeg = 5) => {
    let s = '';
    for (let i = 0; i < n; i++) {
      const a = a0 + (span / (span === 360 ? n : n - 1)) * i, p1 = pol(cx, cy, r1, a), p2 = pol(cx, cy, r2, a - wdeg / 2), p3 = pol(cx, cy, r2, a + wdeg / 2);
      s += `<path d="M${p1[0]} ${p1[1]}L${p2[0]} ${p2[1]}L${p3[0]} ${p3[1]}Z" fill="${col}" opacity="${o}"/>`;
    }
    return s;
  };
  const dao = (x, y, ang, len = 34, fill = CUT) => G(`translate(${f(x)} ${f(y)}) rotate(${ang})`,
    `<path d="M-9 0l-6 3M-9 0l-7 -1" stroke="${CIN}" stroke-width="1.6" stroke-linecap="round" fill="none"/><path d="M-8 0H1" stroke="${INK}" stroke-width="3.6" stroke-linecap="round"/>` +
    `<path d="M1.5 -4.6V4.6" stroke="${INK}" stroke-width="2.8" stroke-linecap="round"/><path d="M1.5 -3.4V3.4" stroke="${OCH}" stroke-width="1.2" stroke-linecap="round"/>` +
    `<path d="M3 -2.4L${len - 10} -6Q${len + 2} -4.6 ${len + 3} 3.2L3 2.6Z" fill="${fill}" ${S(1.4)}/><path d="M7 .4L${len - 6} -.6" stroke="${INK}" stroke-width=".8" opacity=".45"/>`);
  const spear = (x, y, ang, len = 74, grip = .35) => {
    const a = f(len * grip), b = f(len * (1 - grip));
    return G(`translate(${f(x)} ${f(y)}) rotate(${ang})`,
      `<path d="M${-a} 0H${b}" stroke="${INK}" stroke-width="3.2" stroke-linecap="round"/><path d="M${-a} 0H${b}" stroke="${OCH}" stroke-width="1.2" stroke-linecap="round"/>` +
      `<path d="M${b - 1} 0c-2 5 -7 7 -11 5M${b - 1} 0c-1 6 -5 10 -9 10M${b - 1} 0c-3 -4 -7 -5 -10 -3" stroke="${CIN}" stroke-width="1.8" stroke-linecap="round" fill="none"/>` +
      `<path d="M${b - 2} 0L${b + 5} -3.8L${b + 17} 0L${b + 5} 3.8Z" fill="${CUT}" ${S(1.4)}/>`);
  };
  const cloud = (x, y, s = 1, fill = CUT, o = 1) => G(`translate(${x} ${y}) scale(${s})`,
    `<path d="M-22 7C-31 7 -31 -6 -20 -6C-21 -17 -4 -19 0 -10C6 -19 23 -15 20 -4C31 -4 31 8 21 8Z" fill="${fill}" ${S(1.5 / Math.abs(s))}/>` +
    `<path d="M-15 1c1 -7 11 -7 11 0c0 5 -7 5 -7 0M5 -1c1 -7 13 -7 13 1c0 5 -8 5 -8 0" fill="none" stroke="${INK}" stroke-width="${f(1.1 / Math.abs(s))}" stroke-linecap="round" opacity=".7"/>`, `opacity="${o}"`);
  /* 油灯：底座中心在 (x,y) */
  const lamp = (x, y, s = 1, lit = 1, fs = 1) => G(`translate(${x} ${y}) scale(${s})`,
    (lit ? glow(0, -40, 26 * fs, '#fff8dc', .55) : '') +
    P('M-14 0H14L9 -6H-9Z', OCH, 1.6) + P('M-3.2 -6H3.2L2.2 -21H-2.2Z', OCH, 1.6) + C(0, -13, 4, OCH, 1.6) +
    P('M-19 -29Q-17 -20 0 -20Q17 -20 19 -29Z', OCH, 1.6) + `<path d="M-19 -29H19" stroke="${INK}" stroke-width="2.4" stroke-linecap="round"/>` +
    `<path d="M-11 -25q11 4 22 0M-8 -3H8" fill="none" stroke="${CUT}" stroke-width="1" stroke-linecap="round" opacity=".85"/>` +
    `<path d="M0 -29V-33" stroke="${INK}" stroke-width="1.6" stroke-linecap="round"/>` + (lit ? flame(0, -31, .78 * fs) : ''));
  /* 手：手腕在 (x,y)，指尖朝上 */
  const hand = (x, y, s = 1, rot = 0, o = {}) => {
    const fg = o.fingers || [[-5.6, -15, -8, -28], [-1.9, -16, -2.6, -32.5], [2, -16, 2.8, -31.5], [5.7, -15, 8, -26.5]];
    const th = o.thumb || [-7, -7, -15.5, -15];
    const all = fg.concat([th]), sk = o.skin || CUT, col = o.col || CIN;
    return G(`translate(${f(x)} ${f(y)}) rotate(${rot}) scale(${o.flip ? -s : s} ${s})`,
      all.map(q => `<path d="M${q[0]} ${q[1]}L${q[2]} ${q[3]}" stroke="${INK}" stroke-width="6" stroke-linecap="round"/>`).join('') +
      `<path d="M-7 0L-8.2 -12Q-8.2 -16.5 -4 -16.5H5Q8.4 -16.5 8.2 -12L7 0Z" fill="${sk}" ${S(1.5)}/>` +
      all.map(q => `<path d="M${q[0]} ${q[1]}L${q[2]} ${q[3]}" stroke="${sk}" stroke-width="3.4" stroke-linecap="round"/>`).join('') +
      `<path d="M-4.5 -5q4.5 -3.5 9 -.5M-3 -9.5q3 -2 6.5 -.5" fill="none" stroke="${INK}" stroke-width=".8" stroke-linecap="round" opacity=".45"/>` +
      (o.nocuff ? '' : P('M-8.6 -1H8.6L11 11H-11Z', col, 1.5) + `<path d="M-8.4 2.5H8.4" stroke="${CUT}" stroke-width="1" opacity=".85"/>`));
  };

  /* ---------- 小人：水墨画法，身子朝右，脸转向看的人。角度 0=垂下，90=向前，180=向上 ---------- */
  function fig(o) {
    const s = o.s || 1, sil = o.sil, acc = o.col || CIN, col = sil || 'rgba(23,18,14,.76)', deep = sil || 'rgba(23,18,14,.42)', skin = sil || '#f1e6cd', ink = sil || '#17120e', lean = o.lean || 0;
    const lm2 = (a, b, c, w, fill) => `<path d="M${f(a[0])} ${f(a[1])}L${f(b[0])} ${f(b[1])}L${f(c[0])} ${f(c[1])}" fill="none" stroke="${fill}" stroke-width="${w + (sil ? 2.6 : 2)}" stroke-linecap="round" stroke-linejoin="round"/>`;
    const hip = [0, 0], sh = pt(hip, 21, 180 - lean), neck = pt(hip, 25, 180 - lean), head = pt(neck, 7.5, 180 - lean * .8 - (o.nod || 0));
    const af = o.af || [20, 40], ab = o.ab || [-20, 0], lf = o.lf || [12, 0], lb = o.lb || [-12, 0];
    const eF = pt(sh, 12, af[0]), hF = pt(eF, 12, af[1]), eB = pt(sh, 12, ab[0]), hB = pt(eB, 12, ab[1]);
    const kF = pt(hip, 15, lf[0]), fF = pt(kF, 15, lf[1]), kB = pt(hip, 15, lb[0]), fB = pt(kB, 15, lb[1]);
    const low = Math.max(fF[1], fB[1], 0) + 3.4;
    const y = o.g !== undefined ? o.g - low * s : o.y;
    const u = [Math.sin(lean * Math.PI / 180), -Math.cos(lean * Math.PI / 180)], n = [-u[1], u[0]];
    const at = (p, a, b) => `${f(p[0] + u[0] * a + n[0] * b)} ${f(p[1] + u[1] * a + n[1] * b)}`;
    const foot = (p, d) => `<path d="M${f(p[0])} ${f(p[1])}l${5 * d} 1.2" stroke="${ink}" stroke-width="6" stroke-linecap="round"/>`;
    const sw = sil ? `stroke="${ink}" stroke-width="1.7" stroke-linejoin="round" stroke-linecap="round"` : `stroke="${ink}" stroke-width="1" stroke-opacity=".7" stroke-linejoin="round" stroke-linecap="round"`;
    let b = '';
    if (o.bw) b += o.bw(hB, eB, { sh, head, hip });
    b += lm2(sh, eB, hB, 4.2, deep) + `<circle cx="${f(hB[0])}" cy="${f(hB[1])}" r="2.5" fill="${skin}" stroke="${ink}" stroke-width="1.2"/>`;
    b += lm2(hip, kB, fB, 5, deep) + foot(fB, 1);
    b += lm2(hip, kF, fF, 5.2, col) + foot(fF, 1);
    // 袍摆
    const hemF = [kF[0] * .82 + 4, kF[1] * .82 + 2], hemB = [kB[0] * .82 - 4, kB[1] * .82 + 2];
    b += `<path d="M${at(hip, 3, -6.4)}L${f(hemB[0])} ${f(hemB[1])}Q${f((hemF[0] + hemB[0]) / 2)} ${f(Math.max(hemF[1], hemB[1]) + 4)} ${f(hemF[0])} ${f(hemF[1])}L${at(hip, 3, 6.4)}Z" fill="${deep}" ${sw}/>`;
    if (!sil) b += `<path d="M${f(hemB[0] + 1.5)} ${f(hemB[1] - 2.5)}Q${f((hemF[0] + hemB[0]) / 2)} ${f(Math.max(hemF[1], hemB[1]) + .5)} ${f(hemF[0] - 1.5)} ${f(hemF[1] - 2.5)}" fill="none" stroke="${CUT}" stroke-width="1" opacity=".85"/>`;
    // 身
    b += `<path d="M${at(hip, -1, -5.8)}L${at(sh, 0, -7.6)}Q${at(neck, 1.5, 0)} ${at(sh, 0, 7.6)}L${at(hip, -1, 5.8)}Z" fill="${col}" ${sw}/>`;
    if (!sil) b += `<path d="M${at(hip, 5, -5.9)}L${at(hip, 5, 5.9)}" stroke="${acc}" stroke-width="3.4"/><path d="M${at(hip, 4, -5)}Q${at(hip, -3, -12)} ${at(hip, -13, -9)}" fill="none" stroke="${acc}" stroke-width="2.8" stroke-linecap="round"/>` +
      `<circle cx="${at(hip, 5, 2.6).split(' ')[0]}" cy="${at(hip, 5, 2.6).split(' ')[1]}" r="1.3" fill="${GOLD}"/>` +
      `<path d="M${at(sh, 1, 1)}L${at(sh, -7, 4.4)}L${at(sh, 1, 7)}" fill="none" stroke="#f5edd8" stroke-width="1.1" stroke-linejoin="round" opacity=".9"/>`;
    // 头
    let hd = `<circle cx="0" cy="0" r="7" fill="${skin}" stroke="${ink}" stroke-width="1.3"/>`;
    if (!sil) hd += `<path d="M-7.3 .4A7.3 7.3 0 0 1 7.3 .4Q4.6 -3.6 1.2 -3.4L.8 -2.4L.4 -3.4Q-4 -3.8 -7.3 .4Z" fill="${ink}"/><circle cx="-1.6" cy="1.2" r=".95" fill="${ink}"/><circle cx="3.4" cy="1.2" r=".95" fill="${ink}"/><path d="M-3.2 -1L-.4 -.5M5 -1L2.4 -.5" stroke="${ink}" stroke-width=".8" stroke-linecap="round"/><path d="M0 4.3h2.4" stroke="${ink}" stroke-width=".7" stroke-linecap="round" opacity=".8"/>`;
    else hd += `<path d="M-7.3 1.6A7.3 7.3 0 0 1 3.8 -6.2Q.5 -2.6 -3.4 -1.6Q-5 1 -7.3 1.6Z" fill="${ink}"/>`;
    const hat = o.hat || 'bun';
    if (hat === 'bun') hd += (sil ? '' : `<path d="M-5.6 -4C-12 -6 -15 -11 -21 -10M-6 -3C-12 -1 -15 -3 -19 1" fill="none" stroke="${acc}" stroke-width="2.3" stroke-linecap="round"/>`) + `<circle cx="-.6" cy="-8.4" r="3.5" fill="${ink}"/>` + (sil ? '' : `<path d="M-3.4 -5.8Q-.6 -4.6 2.2 -5.8" fill="none" stroke="${acc}" stroke-width="1.9" stroke-linecap="round"/>`);
    if (hat === 'plume') hd += `<path d="M-1 -7C-2 -26 -22 -34 -34 -24" fill="none" stroke="${ink}" stroke-width="3.2" stroke-linecap="round"/><path d="M-1 -7C-2 -26 -22 -34 -34 -24" fill="none" stroke="${acc}" stroke-width="1.5" stroke-linecap="round" stroke-dasharray="3 2.4"/>` +
      `<path d="M1 -7C8 -26 26 -36 38 -28" fill="none" stroke="${ink}" stroke-width="3.2" stroke-linecap="round"/><path d="M1 -7C8 -26 26 -36 38 -28" fill="none" stroke="${acc}" stroke-width="1.5" stroke-linecap="round" stroke-dasharray="3 2.4"/>` +
      `<path d="M-7.8 -.2Q0 -14 7.8 -.2L6.4 .4Q0 -4.6 -6.4 .4Z" fill="${ink}"/><circle cx="0" cy="-8.6" r="2.2" fill="${CIN}" stroke="${ink}" stroke-width=".8"/>`;
    if (hat === 'cap') hd += `<path d="M-7.8 -.2Q0 -14 7.8 -.2L6.4 .4Q0 -4.6 -6.4 .4Z" fill="${sil ? deep : acc}" stroke="${ink}" stroke-width="1" stroke-linejoin="round"/>`;
    b += G(`translate(${f(head[0])} ${f(head[1])}) rotate(${f(lean * .45 + (o.nod || 0))})`, hd);
    if (o.fw) b += o.fw(hF, eF, { sh, head, hip });
    b += lm2(sh, eF, hF, 4.4, col) + `<circle cx="${f(hF[0])}" cy="${f(hF[1])}" r="2.6" fill="${skin}" stroke="${ink}" stroke-width="1.2"/>`;
    if (o.top) b += o.top(hF, eF, { sh, head, hip, hB });
    return G(`translate(${f(o.x)} ${f(y)})${o.rot ? ` rotate(${o.rot})` : ''} scale(${o.flip ? -s : s} ${s})`, b, o.op ? `opacity="${o.op}"` : '');
  }

  /* ---------- 四十八幅 ---------- */
  const R = {};

  R.strike = () => floor() + lune(92, 10, 156, 86, 58, 96, CUT, .92) + lune(104, 22, 152, 80, 46, 78, CIN, .5) +
    fig({ x: 56, g: 100, s: 1.22, lean: 24, lf: [50, 0], lb: [-44, -30], af: [80, 104], ab: [-60, -120], fw: h => dao(h[0], h[1], -34, 38) }) +
    dots([[142, 30, 1.6], [150, 48, 1.2], [128, 14, 1.2]]);

  R.guard = () => floor() + `<path d="M35 100A50 50 0 0 1 135 100" fill="${MAL}" opacity=".22"/>` + L('M35 100A50 50 0 0 1 135 100', MAL, 3.2) + L('M45 100A40 40 0 0 1 125 100', MAL, 1.4, 'stroke-dasharray="2 5"') +
    cloud(26, 40, .6, CUT, .9) + cloud(146, 32, -.55, CUT, .9) +
    fig({ x: 85, g: 100, s: 1.24, lean: 0, lf: [42, -8], lb: [-42, 8], af: [108, 178], ab: [-104, -176] });

  R.lead = () => {
    const th = 'M127 22C150 4 164 34 138 46C104 60 60 30 34 52C12 70 30 98 56 88C74 80 66 62 52 66';
    return glow(52, 72, 26, '#fff8dc', .4) + L(th, INK, 3.4) + L(th, CIN, 1.8) +
      G('translate(40 96) rotate(-40.5)', `<path d="M0 0L104 -3.4Q116 0 104 3.4Z" fill="${CUT}" ${S(1.5)}/><ellipse cx="103" cy="0" rx="5" ry="1.6" fill="${INK}"/><path d="M10 0H84" stroke="${INK}" stroke-width=".8" opacity=".4"/>`) +
      C(52, 66, 4.2, CUT, 1.6) + C(52, 66, 1.4, INK, 0) + spark(22, 24, 6) + spark(150, 84, 5) + dots([[34, 34, 1.4], [142, 70, 1.3], [96, 94, 1.3]]);
  };

  R.chain = () => {
    const ring = (x, y, r) => `<circle cx="${x}" cy="${y}" r="${r}" fill="none" stroke="${INK}" stroke-width="8"/><circle cx="${x}" cy="${y}" r="${r}" fill="none" stroke="${GOLD}" stroke-width="4.6"/><circle cx="${x}" cy="${y}" r="${r}" fill="none" stroke="${CUT}" stroke-width="1" opacity=".7" stroke-dasharray="3 5"/>`;
    return dao(30, 96, -38, 78) + G('translate(170 0) scale(-1 1)', dao(30, 96, -38, 78)) +
      ring(52, 58, 19) + ring(118, 58, 19) + ring(85, 58, 19) +
      `<path d="M66.6 46A19 19 0 0 1 71 58" fill="none" stroke="${INK}" stroke-width="8"/><path d="M66.6 46A19 19 0 0 1 71 58" fill="none" stroke="${GOLD}" stroke-width="4.6"/>` +
      `<path d="M104 70A19 19 0 0 1 99.4 58" fill="none" stroke="${INK}" stroke-width="8"/><path d="M104 70A19 19 0 0 1 99.4 58" fill="none" stroke="${GOLD}" stroke-width="4.6"/>` +
      spark(85, 16, 6) + dots([[20, 30, 1.3], [150, 30, 1.3]]);
  };

  R.sweep = () => floor() + lune(6, 70, 164, 70, 150, 330, CUT, .92, 0) + L('M30 60H8M162 58H140', CUT, 2, 'opacity=".7"') +
    fig({ x: 78, g: 100, s: 1.12, lean: 30, lf: [62, -4], lb: [-58, -34], af: [70, 96], ab: [-20, 60], fw: h => spear(h[0], h[1], 14, 84, .4) }) +
    dots([[18, 92, 1.8], [30, 96, 1.2], [150, 94, 1.6], [138, 97, 1.1]], BONE);

  R.wheel = () => floor() + L('M34 36H6M26 52H2M36 68H10', CUT, 2, 'opacity=".75"') + glow(150, 44, 22, '#fff8dc', .5) +
    fig({ x: 62, g: 100, s: 1.2, flip: 1, lean: 14, lf: [46, -6], lb: [-36, -24], af: [40, 110], ab: [-96, -92], bw: h => spear(h[0], h[1], 184, 58, .3) }) + spark(152, 43, 9) + dots([[136, 26, 1.4], [160, 64, 1.3], [128, 60, 1.2]]);

  R.breach = () => {
    const leaf = P('M0 0H34V78H0Z', CIN2, 1.8) + `<path d="M4 4H30V74H4Z" fill="none" stroke="${GOLD}" stroke-width="1" opacity=".8"/>` +
      [12, 28, 44, 60].map(y => [10, 24].map(x => `<circle cx="${x}" cy="${y}" r="2.4" fill="${GOLD}" stroke="${INK}" stroke-width=".9"/>`).join('')).join('');
    return floor(102) + glow(85, 58, 44, '#fff8dc', .7) + rays(85, 58, 14, 14, 62, CUT, .55, 6) +
      G('translate(40 22) rotate(-9 0 78)', leaf + `<path d="M34 30L26 36L32 44L24 50L34 56" fill="${CUT}" stroke="${INK}" stroke-width="1.2"/>`) +
      G('translate(130 22) rotate(9 0 78) scale(-1 1)', leaf + `<path d="M34 24L27 32L33 40L25 48L34 58" fill="${CUT}" stroke="${INK}" stroke-width="1.2"/>`) +
      P('M34 16H136L132 24H38Z', INK, 1) +
      P('M80 40L88 46L84 52Z', CIN2, 1.1) + P('M96 70L104 66L101 76Z', CIN2, 1.1) + P('M72 78L66 70L76 72Z', CIN2, 1.1) + spark(85, 58, 11);
  };

  R.singe = () => glow(96, 44, 36, '#fff8dc', .5) + dao(22, 100, -34, 112) +
    flame(62, 72, 1.05, -24) + flame(84, 58, 1.25, -18) + flame(108, 42, 1.1, -30) + flame(128, 28, .8, -40) +
    spark(142, 12, 5) + dots([[150, 30, 1.6], [136, 54, 1.3], [112, 14, 1.4], [60, 30, 1.2]], GOLD);

  R.shuttle = () => {
    const th = 'M92 54C70 62 60 40 44 52C28 64 20 44 4 56';
    return L('M30 22H64M14 82H52M44 96H70', CUT, 2, 'opacity=".7"') + L(th, INK, 3.4) + L(th, CIN, 1.8) +
      G('translate(118 46) rotate(-22)', `<path d="M-40 0Q-14 -17 14 -12Q34 -8 44 0Q34 8 14 12Q-14 17 -40 0Z" fill="${OCH}" ${S(1.8)}/><path d="M-22 0Q-6 -8 14 -6Q24 -4 28 0Q24 4 14 6Q-6 8 -22 0Z" fill="${INK}"/>` +
        `<path d="M-16 0Q-2 -5.4 14 -4Q21 -2.6 24 0Q21 2.6 14 4Q-2 5.4 -16 0Z" fill="${CIN}"/><path d="M-10 -3V3M-4 -4V4M2 -4.4V4.4M8 -4.4V4.4M14 -4V4M19 -2.6V2.6" stroke="${CUT}" stroke-width=".9" opacity=".8"/>` +
        `<path d="M-34 -1.5Q-18 -11 0 -11" fill="none" stroke="${CUT}" stroke-width="1" opacity=".8"/>`) +
      spark(154, 14, 5.5) + dots([[146, 78, 1.5], [100, 90, 1.2], [80, 16, 1.2]]);
  };

  R.borrow = () => {
    const arrow = 'M150 18C120 18 96 30 84 50';
    return glow(62, 60, 40, '#fff8dc', .4) + L(arrow, INK, 4, 'stroke-dasharray="7 5"') + L(arrow, BONE, 2, 'stroke-dasharray="7 5"') +
      `<path d="M96 62C120 56 136 68 142 84L152 78L150 104L126 96L136 90C130 80 118 72 100 76Z" fill="${CIN}" ${S(1.8)}/>` +
      C(56, 62, 34, MAL, 2.2) + C(56, 62, 26, 'none', 0, `stroke="${CUT}" stroke-width="1.2" stroke-dasharray="2 4"`) + C(56, 62, 15, GOLD, 1.8) + C(56, 62, 6, MAL2, 1.4) +
      `<path d="M38 40A30 30 0 0 1 60 32" fill="none" stroke="${CUT}" stroke-width="2.4" stroke-linecap="round" opacity=".8"/>` + spark(92, 54, 8) + dots([[108, 40, 1.4], [78, 30, 1.2]]);
  };

  R.exploit = () => {
    const mask = `<path d="M0 -40C26 -40 40 -22 38 2C36 26 18 42 0 44C-18 42 -36 26 -38 2C-40 -22 -26 -40 0 -40Z" fill="${HIDE}" ${S(2)}/>` +
      `<path d="M-26 -8Q-16 -18 -6 -8Q-16 -4 -26 -8ZM26 -8Q16 -18 6 -8Q16 -4 26 -8Z" fill="${CUT}" stroke="${INK}" stroke-width="1.2"/><path d="M-12 22Q0 30 12 22" fill="none" stroke="${CUT}" stroke-width="1.6" stroke-linecap="round"/>` +
      `<path d="M-30 -24Q-16 -32 -4 -22M30 -24Q16 -32 4 -22" fill="none" stroke="${CIN}" stroke-width="2.4" stroke-linecap="round"/>`;
    return glow(100, 50, 40, '#fff8dc', .45) + G('translate(100 54) rotate(8)', mask + `<path d="M4 -41L-6 -18L6 -6L-8 14L4 28L-2 45L8 44L12 28L0 14L14 -6L2 -18L12 -40Z" fill="#fff8dc" stroke="${INK}" stroke-width="1.3" stroke-linejoin="round"/>`) +
      dao(14, 104, -31, 96) + spark(101, 50, 9) + dots([[136, 14, 1.4], [150, 90, 1.3], [58, 20, 1.2]]);
  };

  R.cloud = () => `<circle cx="85" cy="56" r="42" fill="${CUT}" opacity=".3"/>` + L('M48 76A42 42 0 0 1 70 17', MAL, 2.4, 'stroke-dasharray="1 6"') + L('M122 36A42 42 0 0 1 100 95', MAL, 2.4, 'stroke-dasharray="1 6"') +
    cloud(110, 28, .8) + cloud(60, 84, -.8) + cloud(85, 56, .5, GOLD) +
    hand(38, 62, 1.25, -28, { col: MAL }) + hand(132, 50, 1.25, 152, { col: MAL });

  R.pose = () => floor() + glow(85, 50, 50, '#fff8dc', .6) + rays(85, 54, 16, 22, 96, CUT, .5, 0, 360, 6) +
    fig({ x: 84, g: 100, s: 1.1, lean: -4, lf: [84, 4], lb: [0, 0], af: [146, 214], ab: [-64, 26], nod: -8 }) + spark(30, 26, 6) + spark(142, 30, 5);

  R.bind = () => {
    const wrap = [34, 46, 58, 70].map((y, i) => `<path d="M${68 - i % 2 * 2} ${y}Q85 ${y + 9} ${102 + i % 2 * 2} ${y - 3}" fill="none" stroke="${INK}" stroke-width="3.6" stroke-linecap="round"/><path d="M${68 - i % 2 * 2} ${y}Q85 ${y + 9} ${102 + i % 2 * 2} ${y - 3}" fill="none" stroke="${CIN}" stroke-width="1.9" stroke-linecap="round"/>`).join('');
    const pull = d => L(d, INK, 3) + L(d, CIN, 1.5);
    return floor() + glow(85, 54, 40, '#fff8dc', .4) + pull('M68 34L8 4') + pull('M102 43L164 10') + pull('M104 67L166 78') + pull('M66 58L4 72') +
      fig({ x: 85, g: 100, s: 1.3, lean: 0, col: HIDE, deep: HIDE2, skin: BONE, lf: [6, 0], lb: [-6, 0], af: [10, 0], ab: [-10, 0], hat: 'cap' }) + wrap +
      C(8, 4, 3, CUT, 1.3) + C(164, 10, 3, CUT, 1.3) + C(166, 78, 3, CUT, 1.3) + C(4, 72, 3, CUT, 1.3);
  };

  R.oil = () => {
    const pour = 'M70 44C92 48 104 56 106 66';
    return floor(102) + lamp(108, 102, 1.05, 1, 1.25) +
      L(pour, INK, 5) + L(pour, GOLD, 2.8) +
      G('translate(44 36) rotate(24)', P('M-18 -10Q-22 14 0 16Q22 14 18 -10Z', MAL, 1.8) + P('M-13 -10H13L10 -17H-10Z', MAL2, 1.6) + P('M17 -4L34 -12L32 -6L18 4Z', MAL, 1.6) +
        `<path d="M-18 -6C-32 -8 -32 12 -17 8" fill="none" stroke="${INK}" stroke-width="4.4" stroke-linecap="round"/><path d="M-18 -6C-32 -8 -32 12 -17 8" fill="none" stroke="${MAL}" stroke-width="2" stroke-linecap="round"/>` +
        `<path d="M-14 0Q0 6 14 0M-12 7Q0 12 12 7" fill="none" stroke="${CUT}" stroke-width="1" opacity=".85"/>` + C(0, -19, 3, GOLD, 1.3)) +
      dots([[104, 74, 1.8], [110, 70, 1.3]], GOLD) + spark(146, 26, 5.5) + spark(20, 84, 4.5);
  };

  R.dodge = () => floor() + lune(26, 16, 60, 96, 70, 120, CUT, .85, 0) +
    fig({ x: 58, g: 100, s: 1.2, lean: 8, lf: [20, 0], lb: [-20, 0], af: [40, 80], ab: [-30, 0], sil: MAL2, op: .22 }) +
    fig({ x: 84, g: 100, s: 1.2, lean: -4, lf: [24, -6], lb: [-26, 0], af: [70, 120], ab: [-40, -20], sil: MAL2, op: .42 }) +
    fig({ x: 116, g: 100, s: 1.2, lean: -26, lf: [40, -20], lb: [-38, 10], af: [110, 170], ab: [-80, -150], col: MAL, deep: MAL2 }) +
    L('M36 40H58M30 56H50M40 72H62', CUT, 1.8, 'opacity=".7"');

  R.dim = () => `<path d="M0 0H${W}V${H}H0ZM85 20A42 42 0 1 0 85 104A42 42 0 1 0 85 20Z" fill="${INK}" fill-rule="evenodd" opacity=".5"/>` +
    lamp(80, 104, 1.15, 1, .62) + hand(128, 30, 1.55, -118, { col: MAL, fingers: [[-5.6, -15, -12, -26], [-1.9, -16, -7, -31], [2, -16, -1, -31.5], [5.7, -15, 5, -27.5]], thumb: [-7, -6, -15, -9] }) +
    L('M58 40q-6 -8 0 -16M46 52q-8 -8 -4 -20', CUT, 1.4, 'opacity=".55"');

  R.stir = () => floor(102) + lamp(66, 102, 1.15, 1, 1.3) +
    G('translate(72 62) rotate(-36)', `<path d="M0 0H92" stroke="${INK}" stroke-width="4" stroke-linecap="round"/><path d="M0 0H92" stroke="${MAL}" stroke-width="1.8" stroke-linecap="round"/><circle cx="92" cy="0" r="3.6" fill="${GOLD}" ${S(1.3)}/>`) +
    spark(94, 30, 7, GOLD) + spark(40, 22, 5.5, GOLD) + spark(112, 62, 4.5, GOLD) + spark(26, 54, 4, GOLD) +
    dots([[84, 14, 1.8], [54, 10, 1.4], [104, 44, 1.4], [30, 36, 1.5], [120, 84, 1.2]], '#ffe08a');

  R.heft = () => {
    const melon = C(0, 0, 25, GOLD, 2.2) + `<path d="M0 -25C-12 -12 -12 12 0 25M0 -25C12 -12 12 12 0 25M-16 -19C-26 -8 -26 8 -16 19M16 -19C26 -8 26 8 16 19" fill="none" stroke="${INK}" stroke-width="1.4"/>` + C(0, -25, 3.4, CIN, 1.3) +
      `<path d="M-10 -14A18 18 0 0 1 2 -20" fill="none" stroke="${CUT}" stroke-width="2.2" stroke-linecap="round" opacity=".8"/>`;
    return floor() + L('M96 100L104 92L110 100L120 90L128 100M60 100L54 94', CUT, 1.6, 'opacity=".8"') + L('M150 30V54M160 40V60M24 30V50', CUT, 2, 'opacity=".6"') +
      fig({ x: 58, g: 100, s: 1, lean: 12, lf: [36, -4], lb: [-36, -6], af: [150, 150], ab: [136, 156], bw: h => `<path d="M${f(h[0] - 6)} ${f(h[1] + 8)}L48 -42" stroke="${INK}" stroke-width="4.2" stroke-linecap="round"/><path d="M${f(h[0] - 6)} ${f(h[1] + 8)}L48 -42" stroke="${OCH2}" stroke-width="1.8" stroke-linecap="round"/>` + G('translate(56 -42) scale(.92)', melon) });
  };

  R.reel = () => {
    const pull = d => L(d, INK, 2.8) + L(d, CIN, 1.5);
    return glow(60, 70, 34, '#fff8dc', .4) + pull('M70 62L166 6') + pull('M74 70L168 44') + pull('M74 78L166 86') + pull('M66 56L112 2') +
      C(166, 6, 3, CUT, 1.3) + C(168, 44, 3, CUT, 1.3) + C(166, 86, 3, CUT, 1.3) + C(112, 2, 3, CUT, 1.3) +
      G('translate(50 68) rotate(-16)', `<ellipse cx="0" cy="-26" rx="30" ry="8" fill="${OCH}" ${S(1.8)}/><path d="M-19 -24V24Q0 32 19 24V-24Q0 -17 -19 -24Z" fill="${CIN}" ${S(1.8)}/>` +
        [-14, -6, 2, 10, 18].map(y => `<path d="M-19 ${y}Q0 ${y + 8} 19 ${y}" fill="none" stroke="${CUT}" stroke-width="1" opacity=".8"/>`).join('') +
        `<path d="M-30 26Q-30 18 -19 20V26Q0 34 19 26V20Q30 18 30 26Q30 36 0 36Q-30 36 -30 26Z" fill="${OCH}" ${S(1.8)}/><ellipse cx="0" cy="-26" rx="8" ry="2.4" fill="${INK}"/>`) +
      L('M124 24l8 -2M130 50l8 1M128 78l8 3', CUT, 1.6, 'opacity=".75"');
  };

  R.firetree = () => floor(102) + glow(85, 44, 50, '#fff8dc', .5) +
    L('M85 102C84 84 88 74 84 60M84 60C74 52 60 54 50 42M84 60C96 52 108 56 122 42M85 76C74 72 66 76 56 70M86 74C98 70 108 74 118 68M84 60C82 46 88 40 85 32', INK, 4.6) +
    L('M85 100C84 84 88 74 84 62', OCH2, 1.6) +
    flame(50, 44, .95, -14) + flame(122, 44, .95, 14) + flame(85, 36, 1.05) + flame(56, 72, .7, -30) + flame(118, 70, .7, 30) + flame(68, 40, .7, -8) + flame(104, 40, .7, 8) +
    dots([[30, 30, 1.6], [140, 26, 1.6], [20, 60, 1.3], [150, 58, 1.3], [38, 88, 1.4], [134, 90, 1.4], [70, 10, 1.3], [104, 8, 1.3], [26, 84, 1.1], [148, 80, 1.1]], '#ffe08a') + spark(24, 14, 4.5, GOLD) + spark(150, 12, 4.5, GOLD);

  R.kindle = () => {
    const fuse = 'M48 84C64 96 74 70 90 84C100 92 106 90 112 88';
    return glow(118, 54, 44, '#fff8dc', .55) + L(fuse, INK, 3.4) + L(fuse, BONE, 1.6, 'stroke-dasharray="3 3"') +
      flame(42, 86, .95) + flame(118, 96, 2.5, 0, { out: '#b8301f' }) + flame(118, 94, 1.5, 0) +
      spark(78, 78, 5, GOLD) + spark(150, 26, 5.5, GOLD) + dots([[84, 60, 1.4], [70, 66, 1.2], [152, 62, 1.5], [90, 22, 1.4], [26, 46, 1.2]], '#ffe08a');
  };

  R.twine = () => {
    const th = 'M0 70C20 62 40 60 60 62C72 62 78 48 68 44C58 40 54 52 66 52C78 52 86 36 78 32C70 28 66 40 76 42C90 44 96 30 90 26C82 22 78 36 88 38C100 40 104 44 98 50C92 56 102 62 112 58C132 50 150 62 170 54';
    return glow(85, 52, 44, '#fff8dc', .4) + hand(84, 100, 2.3, 4, { col: MAL }) + L(th, INK, 3.4) + L(th, CIN, 1.8) +
      C(8, 67, 3, CUT, 1.3) + C(162, 56, 3, CUT, 1.3) + spark(30, 24, 5.5) + spark(146, 22, 4.5);
  };

  R.armor = () => {
    const flag = (a, col) => G(`translate(85 60) rotate(${a})`, `<path d="M0 0V-58" stroke="${INK}" stroke-width="3" stroke-linecap="round"/><path d="M1 -56L24 -46L1 -30Z" fill="${col}" ${S(1.6)}/><path d="M4 -49L15 -45L4 -38Z" fill="none" stroke="${CUT}" stroke-width="1"/><circle cx="0" cy="-59" r="2.6" fill="${GOLD}" ${S(1.1)}/>`);
    return glow(85, 60, 46, '#fff8dc', .4) + flag(-58, CIN) + flag(-28, MAL) + G('translate(170 0) scale(-1 1)', flag(-58, CIN) + flag(-28, MAL)) +
      P('M46 56Q54 46 68 48L72 62L52 72Z', MAL2, 1.8) + P('M124 56Q116 46 102 48L98 62L118 72Z', MAL2, 1.8) +
      P('M64 46Q85 38 106 46L110 82Q102 104 85 110Q68 104 60 82Z', MAL, 2.2) +
      [58, 68, 78, 88].map((y, r) => [-2, -1, 0, 1, 2].map(i => { const x = 85 + i * 9 + (r % 2 ? 4.5 : 0); return (Math.abs(x - 85) < 24 - r * 3) ? `<path d="M${f(x - 4.5)} ${y}a4.5 4.5 0 0 0 9 0" fill="none" stroke="${CUT}" stroke-width="1" opacity=".8"/>` : ''; }).join('')).join('') +
      C(85, 66, 9.5, GOLD, 1.8) + C(85, 66, 4, CUT, 1.1) + P('M70 44Q85 52 100 44L96 38Q85 44 74 38Z', GOLD, 1.6);
  };

  R.anchor = () => {
    const swag = `<path d="M0 0H64C56 22 34 30 22 20C14 30 6 34 0 34Z" fill="${CIN2}" ${S(1.6)}/><path d="M8 0C10 14 18 20 22 20M40 0C40 12 30 20 22 20" fill="none" stroke="${GOLD}" stroke-width="1" opacity=".8"/>`;
    return swag + G('translate(170 0) scale(-1 1)', swag) + P('M10 92H160L170 112H0Z', HIDE2, 1.6) + L('M30 92L22 112M60 92L56 112M110 92L114 112M140 92L148 112', CUT, .9, 'opacity=".4"') +
      glow(85, 62, 40, '#fff8dc', .4) + L('M40 88l-10 -4M38 78l-12 0M130 88l10 -4M132 78l12 0', CUT, 1.8, 'opacity=".75"') +
      `<path d="M85 22a8 8 0 1 0 .1 0Z" fill="none" stroke="${INK}" stroke-width="5.6"/><path d="M85 22a8 8 0 1 0 .1 0Z" fill="none" stroke="${GOLD}" stroke-width="2.6"/>` +
      P('M70 38H100L116 92H54Z', IND, 2.2) + P('M66 38H104V46H66Z', GOLD, 1.8) + `<path d="M62 78H108M66 64H104" stroke="${CUT}" stroke-width="1" opacity=".8"/>` +
      C(85, 62, 9, 'none', 0, `stroke="${CUT}" stroke-width="1.4"`) + P('M81.4 58.4H88.6V65.6H81.4Z', CUT, 0, 'opacity=".9"');
  };

  R.stride = () => floor() + L('M30 84L50 64L70 84M100 84L120 64L140 84', GOLD, 3, 'opacity=".5"') + L('M24 58L50 32L76 58M94 58L120 32L146 58', GOLD, 2.4, 'opacity=".4"') + L('M36 30L50 16L64 30M106 30L120 16L134 30', GOLD, 1.8, 'opacity=".3"') +
    glow(85, 50, 38, '#fff8dc', .4) +
    fig({ x: 84, g: 100, s: 1.04, lean: -8, col: IND, deep: IND2, hat: 'plume', lf: [96, 92], lb: [2, 0], af: [118, 172], ab: [-112, -64] });

  R.edge = () => `<path d="M132 12A19 19 0 1 0 152 40A15 15 0 0 1 132 12Z" fill="${CUT}" ${S(1.4)}/>` + glow(140, 28, 26, '#fff8dc', .3) +
    spark(30, 20, 4.5) + spark(84, 12, 3.4) + dots([[56, 30, 1.2], [110, 34, 1.1], [18, 50, 1.1], [160, 64, 1.2]]) +
    P('M0 88Q85 76 170 88V112H0Z', IND2, 1.8) + [8, 28, 48, 68, 88, 108, 128, 148].map((x, i) => `<path d="M${x} ${f(87 - 5.5 * Math.sin((x + 7) / 170 * Math.PI))}a7 5 0 0 1 14 0" fill="${IND}" stroke="${INK}" stroke-width="1.3"/>`).join('') +
    fig({ x: 74, g: 81, s: 1.1, lean: 30, col: IND, deep: IND2, lf: [58, -34], lb: [-10, -66], af: [50, 118], ab: [-70, -20] });

  R.rhythm = () => {
    const arcs = (x, y, d) => [10, 17, 24].map((r, i) => `<path d="M${x + d * r * .7} ${y - r * .7}A${r} ${r} 0 0 ${d > 0 ? 1 : 0} ${x + d * r * .7} ${y + r * .7}" fill="none" stroke="${CUT}" stroke-width="1.8" stroke-linecap="round" opacity="${.85 - i * .22}"/>`).join('');
    return floor(102) +
      L('M26 102L38 70M70 102L58 70M36 88H60', INK, 3.4) + P('M22 50Q48 40 74 50L70 74Q48 82 26 74Z', CIN, 2) + `<ellipse cx="48" cy="50" rx="26" ry="7" fill="${CUT}" ${S(1.8)}/>` +
      [30, 39, 48, 57, 66].map(x => C(x, 62 + Math.abs(x - 48) * -.12, 1.5, GOLD, .8)).join('') + L('M40 46L22 22M56 46L72 20', INK, 3.6) + L('M40 46L22 22M56 46L72 20', OCH, 1.6) + C(22, 22, 3, CIN, 1.2) + C(72, 20, 3, CIN, 1.2) +
      L('M100 102V22H150V102', INK, 3.6) + L('M112 22V34M138 22V34', CIN, 1.8) + C(125, 54, 23, GOLD, 2.2) + C(125, 54, 15, 'none', 0, `stroke="${INK}" stroke-width="1.2"`) + C(125, 54, 6, OCH, 1.3) +
      `<path d="M112 42A18 18 0 0 1 124 36" fill="none" stroke="${CUT}" stroke-width="2.2" stroke-linecap="round" opacity=".85"/>` + arcs(152, 54, 1) + arcs(86, 30, -1);
  };

  R.snuff = () => {
    const petal = a => G(`translate(85 34) rotate(${a})`, `<path d="M0 -4C-8 -10 -8 -22 0 -25C8 -22 8 -10 0 -4Z" fill="${GOLD}" ${S(1.4)}/><path d="M0 -8V-19" stroke="${CIN}" stroke-width="1.1" stroke-linecap="round"/>`);
    return floor(104) + glow(85, 36, 44, '#fff8dc', .6) + lamp(85, 104, 1.05, 0) + L('M85 72C82 62 88 54 85 44', INK, 3) + L('M85 72C82 62 88 54 85 44', CIN, 1.3) +
      [0, 72, 144, 216, 288].map(petal).join('') + C(85, 34, 5.4, CIN, 1.4) + dots([[85, 34, 1.6]], CUT) +
      spark(40, 26, 6, GOLD) + spark(132, 22, 5, GOLD) + spark(124, 62, 4, GOLD) + spark(44, 64, 4, GOLD) + dots([[60, 12, 1.5], [112, 8, 1.4], [28, 46, 1.3], [146, 44, 1.4], [64, 52, 1.1]], '#ffe08a');
  };

  R.cinder = () => {
    const lump = (x, y, s, r) => G(`translate(${x} ${y}) rotate(${r}) scale(${s})`, `<path d="M-16 6L-12 -8L2 -12L15 -5L17 7L4 11Z" fill="${HIDE2}" ${S(1.4)}/><path d="M-9 -3L-1 2L7 -4M-1 2L2 8" fill="none" stroke="#ff9a2e" stroke-width="1.7" stroke-linecap="round"/><path d="M-9 -3L-1 2L7 -4" fill="none" stroke="#fff3c0" stroke-width=".7" stroke-linecap="round"/>`);
    return glow(85, 86, 46, '#ffd9a0', .45) + P('M20 112Q50 84 85 88Q124 84 150 112Z', '#3a2a22', 1.6) +
      lump(56, 92, 1.1, -8) + lump(112, 94, 1.15, 12) + lump(84, 82, 1.35, 2) + lump(34, 104, .8, 20) + lump(140, 104, .8, -14) +
      G('translate(108 36) rotate(18)', P('M-11 -15H9L12 6L4 15L-6 11L-12 2Z', '#5a4636', 1.3) + `<path d="M-6 -8H5M-6 -2H6" stroke="${CUT}" stroke-width=".9" opacity=".5"/><path d="M12 6L4 15L-6 11" fill="none" stroke="#ff9a2e" stroke-width="1.6" stroke-linecap="round"/>`) +
      L('M70 64C64 54 74 46 68 34M94 60C100 52 92 46 96 38', CUT, 1.4, 'opacity=".45"') +
      dots([[60, 60, 1.8], [78, 44, 1.5], [50, 40, 1.3], [128, 62, 1.6], [136, 40, 1.2], [90, 22, 1.4], [44, 72, 1.2], [118, 14, 1.2]], '#ffb347') + spark(64, 22, 4.5, GOLD) + spark(140, 22, 3.6, GOLD);
  };

  R.flip = () => floor() + L('M36 70A50 44 0 0 1 132 50', CUT, 2.6, 'stroke-dasharray="1 6"') + L('M134 62A50 44 0 0 1 40 82', CUT, 2.6, 'stroke-dasharray="1 6"') +
    fig({ x: 86, y: 52, s: 1.2, lean: 40, rot: 200, col: MAL, deep: MAL2, lf: [112, 10], lb: [92, -10], af: [80, 60], ab: [60, 40] }) +
    dots([[30, 30, 1.4], [150, 24, 1.3], [22, 80, 1.2]]);

  R.aside = () => floor() + glow(116, 50, 32, '#fff8dc', .4) +
    fig({ x: 78, g: 100, s: 1.1, lean: 6, col: MAL, deep: MAL2, lf: [14, 0], lb: [-14, 0], af: [112, 196], ab: [-50, -110],
      top: (h, e) => `<path d="M${f(e[0] + 2)} ${f(e[1] + 2)}L${f(h[0] + 3)} ${f(h[1] - 3)}C${f(h[0] + 16)} ${f(h[1] + 6)} ${f(h[0] + 8)} ${f(h[1] + 24)} ${f(h[0] + 18)} ${f(h[1] + 44)}C${f(h[0] + 2)} ${f(h[1] + 40)} ${f(e[0] + 14)} ${f(e[1] + 34)} ${f(e[0] + 2)} ${f(e[1] + 2)}Z" fill="${CUT}" ${S(1.5)}/><path d="M${f(h[0] + 4)} ${f(h[1] + 6)}C${f(h[0] + 6)} ${f(h[1] + 16)} ${f(h[0] + 2)} ${f(h[1] + 24)} ${f(h[0] + 6)} ${f(h[1] + 32)}" fill="none" stroke="${INK}" stroke-width=".8" opacity=".5"/>`,
      bw: h => flame(h[0] - 1, h[1] - 2, .5) + glow(h[0] - 1, h[1] - 8, 9, '#fff8dc', .5) }) +
    L('M122 34q8 -6 16 0M126 46q10 -6 20 0M122 58q8 -6 16 0', CUT, 1.8, 'opacity=".8"');

  R.canter = () => floor() + L('M8 40H40M2 58H30M10 76H36', CUT, 2, 'opacity=".7"') + cloud(30, 96, .5, BONE, .9) + cloud(52, 100, -.34, BONE, .8) +
    fig({ x: 92, g: 99, s: 1.04, lean: 18, lf: [72, 14], lb: [-34, -78], af: [128, 150], ab: [-30, 70],
      fw: h => `<path d="M${f(h[0] - 3)} ${f(h[1] + 6)}L${f(h[0] + 14)} ${f(h[1] - 28)}" stroke="${INK}" stroke-width="3.2" stroke-linecap="round"/><path d="M${f(h[0] - 3)} ${f(h[1] + 6)}L${f(h[0] + 14)} ${f(h[1] - 28)}" stroke="${GOLD}" stroke-width="1.3" stroke-linecap="round"/>` +
        [0, 1, 2, 3].map(i => { const x = h[0] + 2 + i * 3.6, y = h[1] - 4 - i * 7.4; return `<path d="M${f(x)} ${f(y)}c5 2 9 6 10 12" fill="none" stroke="${INK}" stroke-width="3.6" stroke-linecap="round"/><path d="M${f(x)} ${f(y)}c5 2 9 6 10 12" fill="none" stroke="${i % 2 ? GOLD : CIN}" stroke-width="2" stroke-linecap="round"/>`; }).join('') }) +
    dots([[66, 96, 1.5], [18, 88, 1.3]], BONE);

  R.burnscript = () => floor(104) + glow(104, 50, 44, '#fff8dc', .5) +
    G('translate(74 62) rotate(-10)', P('M-44 -26H30Q38 -10 30 4Q22 18 30 30H-44Q-52 16 -44 2Q-36 -12 -44 -26Z', CUT, 1.8) +
      [-30, -18, -6, 6, 18].map(x => `<path d="M${x} -18V${x > 0 ? 8 : 22}" stroke="${INK}" stroke-width="1.6" stroke-dasharray="5 2.4 3 2.4" opacity=".75"/>`).join('') +
      `<path d="M30 -26Q38 -10 30 4Q22 18 30 30L18 30Q24 16 16 6Q26 -4 20 -14Q26 -20 22 -26Z" fill="${HIDE2}" ${S(1.2)}/>` + C(-34, 20, 5, CIN, 1.2)) +
    flame(98, 84, 1.3, 6) + flame(112, 60, 1.6, 12) + flame(120, 34, 1.15, 20) + flame(86, 96, .8, -6) +
    P('M140 24L148 20L146 30Z', HIDE2, 1) + P('M150 48L158 50L152 56Z', HIDE2, 1) + P('M132 10L138 6L138 14Z', HIDE2, 1) + dots([[146, 36, 1.4], [156, 16, 1.2], [128, 22, 1.2], [160, 66, 1.2]], '#ffb347');

  R.swallow = () => {
    const stream = 'M150 18C134 10 112 20 108 38C104 54 96 58 86 66';
    return glow(110, 40, 40, '#fff8dc', .55) +
      P('M22 112L24 84C8 62 16 22 50 16C70 12 86 24 88 40L98 54L90 57L92 62L82 64L74 68L86 74L84 82L80 92C74 100 64 102 54 100L52 112Z', BONE, 2) +
      P('M24 84C8 62 16 22 50 16C70 12 84 22 88 38C74 28 58 30 50 42C46 52 38 54 36 66C34 76 28 80 24 84Z', INK, 1) + C(22, 26, 10, INK, 0) + L('M10 16L40 34', GOLD, 2.2) +
      L('M66 44Q73 40 80 44', INK, 2) + L('M62 36Q72 30 82 36', INK, 1.6) + C(64, 62, 5, CIN, 0, 'opacity=".45"') + P('M74 68L84 66.4L86 74Z', CIN2, 1) +
      L(stream, INK, 13) + L(stream, '#d9481a', 10) + L(stream, '#f6a52a', 5.6) + L(stream, '#fff6d2', 2) +
      flame(152, 22, 1.2, 66) + L('M158 26L168 60', INK, 4) + L('M158 26L168 60', OCH, 1.8) +
      spark(124, 66, 5, GOLD) + dots([[134, 44, 1.5], [116, 84, 1.3], [142, 86, 1.2], [100, 18, 1.3]], '#ffe08a');
  };

  R.puppet = () => {
    const str = d => L(d, INK, 1.5, 'opacity=".85"');
    return floor() + glow(85, 62, 38, '#fff8dc', .4) +
      G('translate(85 16) rotate(-6)', P('M-44 -4H44V4H-44Z', OCH, 1.6) + P('M-6 -14H6V16H-6Z', OCH2, 1.6) + C(-40, 0, 1.6, INK, 0) + C(40, 0, 1.6, INK, 0)) +
      hand(85, -4, .8, 180, { col: CIN }) +
      str('M46 21L60 60') + str('M68 19L80 40') + str('M100 17L106 58') + str('M124 13L112 82') + str('M84 20L70 84') +
      fig({ x: 86, y: 74, s: 1, lean: 10, rot: -6, col: HIDE, deep: HIDE2, skin: BONE, hat: 'cap', lf: [30, -24], lb: [-18, 34], af: [150, 30], ab: [-150, 10], nod: 24 }) +
      spark(28, 70, 5) + spark(144, 50, 4.5);
  };

  R.ovation = () => {
    const swag = `<path d="M0 0H70C60 22 36 28 24 18C14 28 6 30 0 30Z" fill="${CIN2}" ${S(1.6)}/><path d="M24 18C20 14 12 6 10 0M24 18C30 14 42 8 44 0" fill="none" stroke="${GOLD}" stroke-width="1" opacity=".8"/>`;
    const burst = (x, y, r, col) => { let s = ''; for (let i = 0; i < 10; i++) { const a = i * 36 + 12, p1 = pol(x, y, r * .35, a), p2 = pol(x, y, r, a), p3 = pol(x, y, r * 1.22, a); s += `<path d="M${p1[0]} ${p1[1]}L${p2[0]} ${p2[1]}" stroke="${INK}" stroke-width="3" stroke-linecap="round"/><path d="M${p1[0]} ${p1[1]}L${p2[0]} ${p2[1]}" stroke="${col}" stroke-width="1.6" stroke-linecap="round"/><circle cx="${p3[0]}" cy="${p3[1]}" r="1.5" fill="${col}"/>`; } return s + spark(x, y, r * .3, CUT); };
    const crowd = [10, 34, 60, 85, 110, 136, 160].map((x, i) => { const y = 104 - (i % 2) * 5; return `<circle cx="${x}" cy="${y}" r="8" fill="${INK}"/><path d="M${x - 11} 112Q${x} ${y + 4} ${x + 11} 112Z" fill="${INK}"/><path d="M${x - 8} ${y + 6}L${x - 10} ${y - 13 - (i % 3) * 2}M${x + 8} ${y + 6}L${x + 10} ${y - 15 + (i % 2) * 3}" stroke="${INK}" stroke-width="3.4" stroke-linecap="round"/>`; }).join('');
    return glow(85, 52, 50, '#fff8dc', .5) + burst(52, 46, 22, CIN) + burst(118, 40, 26, GOLD) + burst(86, 70, 13, MAL) + swag + G('translate(170 0) scale(-1 1)', swag) +
      dots([[30, 66, 1.6], [146, 70, 1.6], [70, 24, 1.3], [98, 16, 1.3], [154, 44, 1.2], [20, 44, 1.2]], '#ffe08a') + crowd;
  };

  R.thousand = () => {
    let arms = '';
    for (let i = 0; i < 11; i++) {
      const a = -180 + i * 18, e = pol(85, 52, 22, a), h = pol(85, 52, 42 + (i % 2) * 5, a + (i < 5.5 ? -8 : 8));
      arms += limb([85, 52], e, 4, i % 2 ? CIN2 : CIN) + limb(e, h, 3.6, i % 2 ? CIN2 : CIN) + C(h[0], h[1], 3, CUT, 1.2);
    }
    return floor() + glow(85, 50, 52, '#fff8dc', .55) + C(85, 50, 50, 'none', 0, `stroke="${GOLD}" stroke-width="1.6" stroke-dasharray="2 5" opacity=".9"`) + arms +
      fig({ x: 85, g: 100, s: 1.3, lean: 0, lf: [34, -10], lb: [-34, 10], af: [60, 150], ab: [-60, -150] });
  };

  R.everlamp = () => {
    const moth = (x, y, r, s) => G(`translate(${x} ${y}) rotate(${r}) scale(${s})`, `<path d="M0 0C-10 -12 -20 -8 -18 2C-16 8 -6 6 0 0C10 -12 20 -8 18 2C16 8 6 6 0 0Z" fill="${BONE}" ${S(1.3)}/><path d="M0 -4V7" stroke="${INK}" stroke-width="2.4" stroke-linecap="round"/><circle cx="-11" cy="-1" r="1.6" fill="${CIN}"/><circle cx="11" cy="-1" r="1.6" fill="${CIN}"/>`);
    return glow(85, 44, 56, '#fff8dc', .75) + rays(85, 44, 20, 26, 100, CUT, .42, 0, 360, 5) +
      C(85, 44, 36, 'none', 0, `stroke="${GOLD}" stroke-width="1.8" opacity=".95"`) + C(85, 44, 43, 'none', 0, `stroke="${GOLD}" stroke-width="1" stroke-dasharray="1.5 5" opacity=".9"`) +
      [-2, -1, 0, 1, 2].map(i => `<path d="M${85 + i * 15} 110C${85 + i * 15 - 10} 100 ${85 + i * 15 - 8} 92 ${85 + i * 17} 88C${85 + i * 15 + 8} 92 ${85 + i * 15 + 10} 100 ${85 + i * 15} 110Z" fill="${i % 2 ? CIN : CIN2}" ${S(1.4)}/>`).join('') +
      lamp(85, 98, 1.2, 1, 1.55) + moth(28, 30, -24, .75) + moth(144, 26, 20, .65);
  };

  R.double = () => floor() + glow(60, 56, 36, '#fff8dc', .45) +
    fig({ x: 112, g: 100, s: 1.72, lean: 16, lf: [44, -4], lb: [-40, -22], af: [100, 150], ab: [-70, -130], sil: IND2, op: .58, fw: h => `<path d="M${f(h[0])} ${f(h[1])}l12 -30" stroke="${IND2}" stroke-width="5" stroke-linecap="round"/>` }) +
    fig({ x: 56, g: 100, s: 1.14, lean: 16, col: IND, deep: IND2, lf: [44, -4], lb: [-40, -22], af: [100, 150], ab: [-70, -130], fw: h => dao(h[0], h[1], -68, 32) }) +
    spark(150, 22, 5) + dots([[22, 26, 1.4], [158, 60, 1.2]]);

  R.finale = () => {
    const drape = `<path d="M0 0H74C62 30 60 70 68 112H0Z" fill="${CIN}" ${S(2)}/><path d="M20 0C16 40 18 80 22 112M44 0C38 40 40 80 46 112" fill="none" stroke="${CIN2}" stroke-width="2.4"/><path d="M70 10C62 40 60 74 66 104" fill="none" stroke="${GOLD}" stroke-width="1.8" stroke-dasharray="3 3"/>`;
    return glow(85, 50, 46, '#fff8dc', .8) + rays(85, 0, 5, 10, 116, CUT, .5, 78, 24, 4) +
      G('translate(85 6) rotate(90)', `<path d="M-8 0H1" stroke="${INK}" stroke-width="5" stroke-linecap="round"/><path d="M2 -7V7" stroke="${INK}" stroke-width="3.6" stroke-linecap="round"/><path d="M2 -5.4V5.4" stroke="${GOLD}" stroke-width="1.6" stroke-linecap="round"/><path d="M4 -4.6H78L92 0L78 4.6H4Z" fill="${CUT}" ${S(1.6)}/><path d="M8 0H84" stroke="${INK}" stroke-width=".9" opacity=".45"/>`) +
      drape + G('translate(170 0) scale(-1 1)', drape) + P('M0 0H170V9H0Z', INK, 0) +
      [12, 36, 60, 110, 134, 158].map(x => `<path d="M${x} 9v9" stroke="${GOLD}" stroke-width="2.2" stroke-linecap="round"/><circle cx="${x}" cy="20" r="2.2" fill="${GOLD}" stroke="${INK}" stroke-width=".8"/>`).join('') + spark(85, 104, 6.5, GOLD);
  };

  R.bell = () => {
    const arcs = d => [0, 1, 2].map(i => `<path d="M${85 + d * (52 + i * 9)} ${34 + i * 2}Q${85 + d * (62 + i * 9)} 62 ${85 + d * (52 + i * 9)} ${90 - i * 2}" fill="none" stroke="${GOLD}" stroke-width="2" stroke-linecap="round" opacity="${.9 - i * .25}"/>`).join('');
    return floor(102) + glow(85, 56, 50, '#fff8dc', .5) + arcs(1) + arcs(-1) +
      `<path d="M85 6a6 6 0 1 0 .1 0Z" fill="none" stroke="${INK}" stroke-width="5"/><path d="M85 6a6 6 0 1 0 .1 0Z" fill="none" stroke="${GOLD}" stroke-width="2.2"/>` +
      P('M85 16C108 16 116 34 118 62C119 80 124 92 132 100H38C46 92 51 80 52 62C54 34 62 16 85 16Z', GOLD, 2.4) +
      `<path d="M57 40Q85 48 113 40M53 68Q85 78 117 68M46 92Q85 100 124 92" fill="none" stroke="${INK}" stroke-width="1.4" opacity=".8"/>` +
      [64, 78, 92, 106].map(x => C(x, 30 + Math.abs(x - 85) * .1, 2.2, OCH2, .9)).join('') + `<path d="M66 28A26 26 0 0 1 80 20" fill="none" stroke="${CUT}" stroke-width="2.4" stroke-linecap="round" opacity=".85"/>` +
      fig({ x: 85, g: 98, s: .82, lean: 0, lf: [40, -8], lb: [-40, 8], af: [108, 178], ab: [-104, -176], sil: OCH2, op: .7 });
  };

  R.wildfire = () => {
    let grass = '', fl = '';
    for (let i = 0; i < 24; i++) { const x = 3 + i * 7.2, h = 10 + (i * 7 % 5) * 2.4, b = (i % 3 - 1) * 4; grass += `<path d="M${f(x)} 112Q${f(x + b)} ${f(112 - h * .6)} ${f(x + b * 1.6)} ${f(108 - h)}" fill="none" stroke="${INK}" stroke-width="2.2" stroke-linecap="round"/>`; }
    [[14, .7], [34, .95], [56, 1.25], [80, 1.5], [106, 1.8], [134, 2.1], [160, 1.7]].forEach((q, i) => { fl += flame(q[0], 102, q[1], (i % 2 ? 6 : -6)); });
    return `<path d="M0 78Q40 58 84 72Q130 54 170 70V112H0Z" fill="${HIDE}" opacity=".5"/>` + glow(118, 70, 50, '#fff8dc', .5) +
      L('M40 50C34 40 46 34 40 22M92 30C86 20 98 14 92 4M140 24C136 16 144 12 140 4', CUT, 1.6, 'opacity=".5"') + fl + grass +
      dots([[60, 46, 1.5], [112, 30, 1.6], [150, 20, 1.3], [128, 12, 1.2], [26, 60, 1.2], [78, 28, 1.3]], '#ffb347') + spark(22, 20, 4.5, GOLD);
  };

  R.weaver = () => {
    let web = '', ring = '';
    for (let i = 0; i < 12; i++) { const p = pol(85, 56, 110, i * 30 + 8); web += `<path d="M85 56L${p[0]} ${p[1]}" stroke="${INK}" stroke-width="2.6"/><path d="M85 56L${p[0]} ${p[1]}" stroke="${CIN}" stroke-width="1.3"/>`; }
    [18, 32, 46, 62].forEach((r, k) => { let d = ''; for (let i = 0; i <= 12; i++) { const p = pol(85, 56, r, i * 30 + 8), m = pol(85, 56, r * .86, i * 30 - 7); d += (i ? `Q${m[0]} ${m[1]} ${p[0]} ${p[1]}` : `M${p[0]} ${p[1]}`); } ring += `<path d="${d}" fill="none" stroke="${k % 2 ? GOLD : CUT}" stroke-width="1.3" opacity=".95"/>`; });
    return glow(85, 56, 46, '#fff8dc', .5) + web + ring + C(85, 56, 8, CIN, 1.8) + C(85, 56, 3, GOLD, 1) +
      [[117, 37], [47, 44], [100, 96], [136, 78], [60, 20]].map(p => C(p[0], p[1], 2.4, CUT, 1)).join('');
  };

  R.glow = () => {
    const heart = 'M85 86C60 68 52 52 60 42C67 33 80 36 85 46C90 36 103 33 110 42C118 52 110 68 85 86Z';
    return glow(85, 54, 56, '#fff8dc', .7) + rays(85, 56, 18, 34, 100, CUT, .4, 10, 360, 5) +
      L('M38 78A52 52 0 0 1 60 12', GOLD, 3) + P('M54 6L68 10L58 20Z', GOLD, 1.3) + L('M132 34A52 52 0 0 1 110 100', GOLD, 3) + P('M116 106L102 102L112 92Z', GOLD, 1.3) +
      P(heart, CIN, 2.2) + `<path d="M66 46C62 50 62 56 66 62" fill="none" stroke="${CUT}" stroke-width="2" stroke-linecap="round" opacity=".8"/>` + flame(85, 74, 1.05) +
      spark(30, 30, 5, GOLD) + spark(142, 82, 5, GOLD) + dots([[136, 20, 1.4], [30, 92, 1.3]], '#ffe08a');
  };

  R.tangle = () => {
    let d = '', a = 7;
    const rnd = () => { a = (a * 9301 + 49297) % 233280; return a / 233280; };
    for (let i = 0; i < 9; i++) { const rx = 16 + rnd() * 20, ry = 10 + rnd() * 18, r = Math.round(rnd() * 180); d += `<ellipse cx="${f(85 + rnd() * 12 - 6)}" cy="${f(58 + rnd() * 10 - 5)}" rx="${f(rx)}" ry="${f(ry)}" transform="rotate(${r} 85 58)" fill="none" stroke="${i % 3 ? INK : VIO}" stroke-width="${i % 3 ? 1.8 : 2.4}"/>`; }
    return glow(85, 58, 40, '#f4ead6', .4) + `<ellipse cx="85" cy="60" rx="34" ry="26" fill="${VIO}" opacity=".25"/>` + d +
      L('M54 70C30 78 36 96 14 100', INK, 2.2) + L('M116 48C140 40 132 22 156 14', INK, 2.2) + L('M96 82C104 96 120 92 126 106', VIO, 2.2) + C(14, 100, 2.6, CUT, 1.2) + C(156, 14, 2.6, CUT, 1.2);
  };

  R.boo = () => {
    const head = (x, y, s, fl) => G(`translate(${x} ${y}) scale(${fl ? -s : s} ${s})`, `<path d="M-16 30Q-14 12 0 10Q14 12 16 30Z" fill="${INK}"/><circle cx="0" cy="0" r="11" fill="${INK}"/><path d="M4 2L11 0L11 7L5 7Z" fill="${CUT}"/><path d="M12 -4L22 -8M13 3L24 3M12 10L22 14" stroke="${CUT}" stroke-width="1.6" stroke-linecap="round" opacity=".8"/>`);
    return `<path d="M0 0H${W}V${H}H0Z" fill="${VIO}" opacity=".16"/>` +
      L('M30 66C50 30 90 18 122 30', INK, 1.4, 'stroke-dasharray="2 5"') + L('M146 70C130 44 104 40 84 50', INK, 1.4, 'stroke-dasharray="2 5"') +
      G('translate(126 30) rotate(24)', P('M-14 -5Q0 -12 14 -5L12 4Q0 8 -12 4Z', BONE, 1.6) + L('M-9 -2Q0 -6 9 -2', INK, 1) + L('M-4 -8L-10 -16M4 -8L10 -16', INK, 2)) +
      G('translate(80 52) rotate(-18)', C(0, 0, 9, MAL, 1.6) + P('M-2 -8Q0 -16 6 -15Q4 -10 2 -8Z', MAL2, 1.2) + L('M-5 -2Q0 3 5 -2', CUT, 1, 'opacity=".7"')) +
      head(26, 84, 1.05) + head(140, 86, 1.1, 1) + head(84, 92, .9) + spark(104, 16, 4, CUT);
  };

  R.ash = () => floor(102) + G('translate(64 100) rotate(-62)', lamp(0, 0, 1.1, 0)) +
    P('M84 102Q100 82 116 90Q130 80 146 102Z', '#6b5d55', 1.6) + L('M96 96Q104 90 112 95M118 94Q128 90 136 97', CUT, 1, 'opacity=".4"') +
    L('M110 78C100 64 122 54 110 40C102 30 116 22 110 10', INK, 2.2, 'opacity=".5"') + L('M124 72C118 62 130 56 124 46', INK, 1.6, 'opacity=".35"') +
    dots([[92, 70, 1.6], [134, 60, 1.4], [100, 44, 1.2], [140, 30, 1.3], [84, 30, 1.1], [150, 84, 1.2]], '#8b7d74', .9);

  /* ---------- 牌库的四张 ---------- */
  const cardlet = (x, y, r, s = 1, col = CUT, mark = CIN) => G(`translate(${x} ${y}) rotate(${r}) scale(${s})`,
    P('M-8 -11H8V11H-8Z', col, 1.5) + `<path d="M-4.6 -7H4.6V1H-4.6Z" fill="${mark}" opacity=".88"/><path d="M-4.6 4.6H4.6M-4.6 7.6H1.6" stroke="${INK}" stroke-width="1" stroke-linecap="round" opacity=".55"/>`);

  R.rummage = () => floor(101) + glow(85, 60, 46, '#fff8dc', .6) + rays(85, 70, 9, 14, 70, CUT, .16, 200, 140, 7) +
    P('M44 68L51 36Q85 26 119 36L126 68Z', HIDE, 2) + L('M57 62L61 42Q85 35 109 42L113 62', OCH, 1.4, 'opacity=".85"') + C(85, 50, 3.2, GOLD, 1.2) +
    `<path d="M44 68H126L121 76H49Z" fill="#fff3c0" ${S(1.6)}/>` +
    cardlet(84, 50, 6, .82, BONE, MAL) + cardlet(30, 42, -30, 1.02) + cardlet(60, 17, -12, .96, BONE, IND) + cardlet(108, 15, 16, 1, CUT, MAL) + cardlet(142, 40, 34, .98, BONE) +
    L('M54 64C44 58 38 54 35 52M116 64C128 58 135 53 138 51M76 62C72 48 68 38 64 30M96 62C100 46 103 36 106 28', CUT, 1.3, 'stroke-dasharray="1 5" opacity=".85"') +
    P('M41 70H129V101H41Z', HIDE, 2.2) + P('M41 70H129V78H41Z', HIDE2, 1.6) + L('M57 78V101M113 78V101', OCH, 2.2) + L('M41 90H129', INK, 1, 'opacity=".35"') +
    C(85, 85, 5.2, GOLD, 1.5) + P('M82.4 85H87.6V93H82.4Z', OCH, 1.2) + dots([[85, 85, 1.3]], INK, .8) +
    dots([[18, 20, 1.4], [152, 14, 1.3], [44, 10, 1.2], [126, 54, 1.2], [12, 64, 1.2], [160, 66, 1.3], [84, 8, 1.3]]) + spark(17, 84, 4.2, GOLD) + spark(153, 88, 3.6, GOLD);

  R.luantan = () => {
    const str = d => L(d, INK, 2.4) + L(d, CUT, 1);
    const stud = [0, 60, 120, 180, 240, 300].map(a => { const p = pol(0, 6, 17, a); return C(p[0], p[1], 1.7, CIN, .7); }).join('');
    return glow(76, 70, 48, '#fff8dc', .45) + lune(98, 100, 160, 52, 52, 78, CUT, .5, 0) +
      G('translate(72 72) rotate(-34) scale(.82)',
        P('M-5 -22H5L4 -74H-4Z', HIDE, 1.9) + L('M0 -24V-72', OCH, .9, 'opacity=".7"') + P('M-7 -74H7L5 -88Q0 -95 -5 -88Z', CIN, 1.7) +
        L('M-7 -81H-15M7 -85H15M-7 -71H-14M7 -75H14', INK, 3.4) + L('M-7 -81H-15M7 -85H15M-7 -71H-14M7 -75H14', OCH, 1.3) +
        C(0, 6, 30, OCH, 2.3) + C(0, 6, 24, 'none', 0, `stroke="${INK}" stroke-width="1.1" opacity=".5"`) + C(0, 6, 9.5, HIDE2, 1.5) + C(0, 6, 4, CIN, .9) + stud +
        P('M-10 25H10V30H-10Z', HIDE2, 1.4) + L('M-3 27V-74M-6 27V-30', INK, 1.1)) +
      str('M84 60C96 44 110 58 120 42C128 30 142 38 150 22') + str('M90 70C106 64 114 80 130 70C142 62 150 74 162 66') +
      spark(151, 20, 7, GOLD) + spark(163, 66, 5, GOLD) + spark(122, 40, 3.4, CUT) +
      L('M20 30q9 5 9 15M12 44q9 4 10 14', CUT, 2, 'opacity=".8"') + L('M112 92q10 -2 16 6M128 88q10 -3 18 6', CUT, 1.8, 'opacity=".7"') +
      dots([[140, 50, 1.5], [104, 28, 1.3], [156, 44, 1.2], [132, 96, 1.3], [16, 70, 1.2], [36, 14, 1.3], [110, 12, 1.1]]);
  };

  R.bottom = () => {
    const slab = (y, fill, dx = 0, x = '') => G(`translate(${dx} 0)`,
      P(`M40 ${y}L82 ${y + 10}V${y + 15}L40 ${y + 5}Z`, OCH2, 1.4) + P(`M82 ${y + 10}L130 ${y - 4}V${y + 1}L82 ${y + 15}Z`, OCH, 1.4) + P(`M40 ${y}L88 ${y - 14}L130 ${y - 4}L82 ${y + 10}Z`, fill, 1.5), x);
    let pile = '';
    for (let i = 0; i < 6; i++) pile += slab(72 - i * 8, i % 2 ? CUT : BONE);
    return floor(102) + glow(118, 84, 34, '#fff3b0', .7) + rays(118, 86, 7, 12, 50, GOLD, .22, -40, 110, 7) +
      slab(82, GOLD, 30) + `<path d="M118 82L136 77" stroke="${CIN}" stroke-width="2.4" stroke-linecap="round"/><path d="M110 74L146 84" stroke="${INK}" stroke-width="1" opacity=".35"/>` +
      pile + P('M72 20L88 15.4L102 18.8L86 23.6Z', CIN, 1.3) + L('M60 23L72 26.2M100 14.6L112 17.6', INK, 1, 'opacity=".45"') +
      L('M152 70C164 54 158 32 138 24', INK, 4.4) + L('M152 70C164 54 158 32 138 24', GOLD, 2) + P('M132 22L145 19L141 31Z', GOLD, 1.5) +
      L('M22 50V92M30 60V96', CUT, 1.5, 'stroke-dasharray="1 6" opacity=".7"') +
      spark(150, 96, 4.6, GOLD) + spark(24, 30, 4, CUT) + dots([[14, 74, 1.3], [156, 18, 1.3], [36, 16, 1.2], [164, 86, 1.2], [124, 50, 1.2]]);
  };

  R.muddle = () => {
    const fish = G('translate(92 44) rotate(-26)',
      P('M-24 0L-42 -11L-37 0L-42 11Z', CIN2, 1.6) + P('M-4 -11L5 -22L11 -9Z', CIN2, 1.4) + P('M-2 10L4 18L9 9Z', CIN2, 1.3) +
      P('M-27 0C-14 -15 11 -15 24 -2C11 13 -14 13 -27 0Z', CIN, 1.9) + C(14, -3.4, 2.6, CUT, 1) + dots([[14.6, -3.4, 1]], INK, 1) +
      L('M-14 -7q5 7 0 14M-5 -9q5 9 0 18M4 -9q5 8 0 15', CUT, 1.1, 'opacity=".75"') + L('M22 -1q-4 2 -6 1', INK, 1));
    return glow(88, 52, 44, '#e6ecff', .4) +
      `<ellipse cx="85" cy="88" rx="74" ry="19" fill="${IND2}" ${S(2)}/><ellipse cx="85" cy="86" rx="62" ry="13" fill="${IND}" opacity=".85"/>` +
      L('M34 86C48 78 62 94 80 86M96 84C110 76 124 92 140 84', CUT, 1.8, 'opacity=".8"') + L('M50 96C64 90 76 100 92 95C106 90 116 98 126 95', CUT, 1.2, 'opacity=".5"') +
      `<ellipse cx="88" cy="84" rx="20" ry="5.5" fill="none" stroke="${CUT}" stroke-width="1.6" opacity=".85"/><ellipse cx="88" cy="84" rx="31" ry="8.5" fill="none" stroke="${CUT}" stroke-width="1" opacity=".45" stroke-dasharray="14 8"/>` +
      cardlet(34, 78, -24, .86, BONE, IND) + cardlet(140, 76, 22, .86, CUT, MAL) + cardlet(118, 96, 68, .7, BONE) +
      `<path d="M10 84Q22 80 34 88Q28 94 14 92Z" fill="${IND2}" opacity=".9"/><path d="M128 84Q142 80 156 88Q148 94 134 92Z" fill="${IND2}" opacity=".9"/>` +
      fish + L('M68 76C62 66 60 60 62 52M108 74C116 66 120 60 120 54', CUT, 1.6, 'opacity=".8"') +
      dots([[58, 46, 2], [124, 48, 1.8], [72, 62, 1.5], [112, 64, 1.5], [50, 60, 1.3], [134, 34, 1.3], [44, 30, 1.2], [84, 14, 1.3], [150, 56, 1.2]], '#dfe8ff') + spark(40, 18, 4.6, GOLD) + spark(142, 16, 4, GOLD);
  };

  const cache = {};
  A.cardArt = id => cache[id] || (cache[id] = `<svg class="cart" viewBox="0 0 ${W} ${H}" preserveAspectRatio="xMidYMid slice" aria-hidden="true">${(R[id] || R.ash)()}</svg>`);
  A.cardArtIds = () => Object.keys(R);
})(typeof window !== 'undefined' ? window : globalThis);
