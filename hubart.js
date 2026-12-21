/* bbarcade 游戏厅里的画：游戏机、墙上的霓虹灯、地板、跑进机器里的小人。全是现画的矢量图，不带图片文件。 */
(function (root) {
  const BB = (root.BB = root.BB || {});
  const f = n => (Math.round(n * 10) / 10).toString();

  /* ---------- 游戏机 ----------
     画布 360 × 660。屏幕的洞在 (46,136) 宽 268 高 214，招牌灯箱在 (40,18) 宽 280 高 66，
     开始按钮放在台面正中 (180,399)。这几处的位置在样式表里按同样的比例叠网页元素。 */
  const THEMES = {
    /* 《长明》：朱漆柜身，描金云纹，两盏小灯笼 */
    changming: { body: ['#a3281a', '#7c1b10', '#3d0c06'], edge: '#e2b04e', trim: '#1a0b05', panel: ['#3a140a', '#1d0904'], lip: ['#8f2414', '#4a0f08'], bezel: '#170905', kick: '#1d0904', deco: 'lantern', glow: '#ffb24a' },
    /* 没开的机位：靛青色的旧机器，没通电 */
    off: { body: ['#23264a', '#1a1c38', '#0f1022'], edge: '#3a3e73', trim: '#05050d', panel: ['#1b1d3a', '#101226'], lip: ['#23264a', '#14162c'], bezel: '#0b0c18', kick: '#0c0d1b', deco: 'plain', glow: null },
  };
  const cloud = (x, y, s, flip) => `<path transform="translate(${x} ${y}) scale(${flip ? -s : s} ${s})" d="M0 0C3-9 16-10 19-2C26-6 34 0 30 7C36 9 35 17 28 17H-6C-13 17-14 8-7 7C-9 2-4-2 0 0Z"/>`;
  const scroll = (x, y, s, flip) => `<path transform="translate(${x} ${y}) scale(${flip ? -s : s} ${s})" d="M0 0C10-14 34-10 32 6C30 18 12 18 12 8C12 2 20 0 22 6M32 6C44-4 62 0 64 12" fill="none" stroke-width="${f(2.2 / s)}" stroke-linecap="round"/>`;
  const lantern = (x, y, s) => `<g transform="translate(${x} ${y}) scale(${s})"><path d="M0-34V-22" stroke="#e2b04e" stroke-width="2" fill="none"/><rect x="-9" y="-23" width="18" height="5" rx="1.5" fill="#e2b04e"/><path d="M-9-18C-22-12-22 14-9 20H9C22 14 22-12 9-18Z" fill="#ffd27a"/><path d="M-9-18C-22-12-22 14-9 20H9C22 14 22-12 9-18Z" fill="url(#bb-lan)"/><path d="M0-18V20M-9-18C-14-8-14 10-9 20M9-18C14-8 14 10 9 20" stroke="#8a2a12" stroke-width="1.2" fill="none" opacity=".7"/><rect x="-9" y="20" width="18" height="5" rx="1.5" fill="#e2b04e"/><path d="M-4 25V38M0 25V42M4 25V38" stroke="#e2b04e" stroke-width="1.6" stroke-linecap="round" fill="none"/></g>`;

  BB.cabinet = (theme, o) => {
    const T = THEMES[theme] || (BB.cabThemes || {})[theme] || THEMES.off, lit = !!T.glow, id = 'c' + (o && o.n != null ? o.n : 0), u = k => `bb-${id}-${k}`;
    let bulbs = '';
    for (let x = 52; x <= 308; x += 16) bulbs += `<circle cx="${x}" cy="126" r="3.3"/><circle cx="${x}" cy="358" r="3.3"/>`;
    let slots = '';
    for (let x = 122; x <= 234; x += 8) slots += `<rect x="${x}" y="98" width="4" height="9" rx="2"/>`;
    const deco = typeof T.deco === 'function' ? T.deco(T) : T.deco === 'lantern'
      ? `<g fill="${T.edge}" opacity=".9">${cloud(56, 470, 1)}${cloud(304, 470, 1, 1)}${cloud(92, 566, .7)}${cloud(268, 566, .7, 1)}</g>` +
        `<g stroke="${T.edge}" opacity=".8">${scroll(34, 598, .62)}${scroll(326, 598, .62, 1)}</g>` + lantern(78, 530, .92) + lantern(282, 530, .92) +
        `<g fill="${T.edge}" opacity=".85">${cloud(56, 40, .5)}${cloud(304, 40, .5, 1)}</g>`
      : `<path d="M44 470H112M44 484H96M316 470H248M316 484H264" stroke="${T.edge}" stroke-width="3" stroke-linecap="round" opacity=".55" fill="none"/>`;
    return `<svg class="cab-art" viewBox="0 0 360 660" xmlns="http://www.w3.org/2000/svg" aria-hidden="true" focusable="false">
<defs>
<linearGradient id="${u('b')}" x1="0" x2="1" y1="0" y2="0"><stop offset="0" stop-color="${T.body[2]}"/><stop offset=".1" stop-color="${T.body[1]}"/><stop offset=".3" stop-color="${T.body[0]}"/><stop offset=".72" stop-color="${T.body[1]}"/><stop offset="1" stop-color="${T.body[2]}"/></linearGradient>
<linearGradient id="${u('p')}" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stop-color="${T.panel[1]}"/><stop offset="1" stop-color="${T.panel[0]}"/></linearGradient>
<linearGradient id="${u('l')}" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stop-color="${T.lip[0]}"/><stop offset="1" stop-color="${T.lip[1]}"/></linearGradient>
<radialGradient id="${u('m')}" cx=".5" cy=".5" r=".75"><stop offset="0" stop-color="#ffe6a6"/><stop offset=".45" stop-color="#f0a13c"/><stop offset="1" stop-color="#7c2a0c"/></radialGradient>
<linearGradient id="${u('s')}" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stop-color="#000" stop-opacity=".0"/><stop offset="1" stop-color="#000" stop-opacity=".42"/></linearGradient>
${T.deco === 'lantern' ? `<radialGradient id="bb-lan" cx=".5" cy=".45" r=".6"><stop offset="0" stop-color="#fff3c8" stop-opacity=".95"/><stop offset=".6" stop-color="#f08a3a" stop-opacity=".85"/><stop offset="1" stop-color="#b8301f"/></radialGradient>` : ''}
<radialGradient id="${u('k')}" cx=".4" cy=".3" r=".8"><stop offset="0" stop-color="#ff9c84"/><stop offset=".5" stop-color="#e2361c"/><stop offset="1" stop-color="#7a1206"/></radialGradient>
</defs>
<ellipse cx="180" cy="646" rx="176" ry="11" fill="#000" opacity=".55"/>
<rect x="38" y="626" width="46" height="16" rx="3" fill="#07070f"/><rect x="276" y="626" width="46" height="16" rx="3" fill="#07070f"/>
<path d="M30 24Q30 8 46 8H314Q330 8 330 24V96L338 110V372L352 390V442L338 456V630H22V456L8 442V390L22 372V110L30 96Z" fill="url(#${u('b')})" stroke="${T.trim}" stroke-width="4" stroke-linejoin="round"/>
<path d="M30 24Q30 8 46 8H314Q330 8 330 24V96L338 110V372L352 390V442L338 456V630H22V456L8 442V390L22 372V110L30 96Z" fill="url(#${u('s')})"/>
<path d="M34 26Q34 12 48 12H312Q326 12 326 26V95L334 109V370M26 370V109L34 95M26 460V626M334 460V626" fill="none" stroke="${T.edge}" stroke-width="2" stroke-linejoin="round" opacity=".7"/>
${deco}
<rect x="40" y="18" width="280" height="66" rx="9" fill="${lit ? `url(#${u('m')})` : '#12142a'}" stroke="#07070f" stroke-width="4"/>
<rect x="45" y="23" width="270" height="56" rx="6" fill="none" stroke="${lit ? '#ffe2a0' : '#2c2f52'}" stroke-width="1.6" opacity="${lit ? '.8' : '1'}"/>
<g fill="#05050d" opacity=".75">${slots}</g>
<rect x="32" y="114" width="296" height="254" rx="13" fill="${T.bezel}" stroke="#05050d" stroke-width="3"/>
<rect x="36" y="118" width="288" height="246" rx="10" fill="none" stroke="${lit ? T.edge : '#2c2f52'}" stroke-width="1.5" opacity=".6"/>
<g class="cab-bulbs" fill="${lit ? '#ffc04a' : '#2a2c4c'}">${bulbs}</g>
${lit ? `<g class="cab-bulbs" fill="#fff6d0">${bulbs.replace(/r="3.3"/g, 'r="1.5"')}</g>` : ''}
<rect x="44" y="134" width="272" height="218" rx="6" fill="#05050d"/>
<rect x="46" y="136" width="268" height="214" rx="5" fill="${lit ? '#2a1408' : '#0a0b17'}"/>
${lit ? '' : '<path d="M46 300L150 136H196L46 372ZM214 136H238L96 350H74Z" fill="#fff" opacity=".035"/>'}
<path d="M24 374H336L352 392V422H8V392Z" fill="url(#${u('p')})" stroke="${T.trim}" stroke-width="3" stroke-linejoin="round"/>
<path d="M30 379H330" stroke="${T.edge}" stroke-width="1.5" opacity=".55"/>
<path d="M8 422H352V442L338 456H22L8 442Z" fill="url(#${u('l')})" stroke="${T.trim}" stroke-width="3" stroke-linejoin="round"/>
<path d="M14 428H346" stroke="#fff" stroke-width="1.5" opacity=".14"/>
<ellipse cx="84" cy="403" rx="21" ry="8" fill="#05050d"/><ellipse cx="84" cy="401" rx="15" ry="5.5" fill="#2c2f52"/>
<path d="M84 400L79 366" stroke="#c9cbe6" stroke-width="6" stroke-linecap="round"/><path d="M82.6 396L78.4 368" stroke="#fff" stroke-width="1.6" stroke-linecap="round" opacity=".7"/>
<circle cx="78.4" cy="359" r="13" fill="url(#${u('k')})" stroke="#3d0903" stroke-width="2"/><ellipse cx="74.4" cy="354" rx="4.6" ry="3" fill="#fff" opacity=".55"/>
<ellipse cx="268" cy="402" rx="14" ry="7.5" fill="#05050d"/><ellipse cx="268" cy="398" rx="12" ry="6.2" fill="${lit ? '#ffc04a' : '#3a3e73'}"/><ellipse cx="266" cy="396" rx="6" ry="2.4" fill="#fff" opacity=".4"/>
<ellipse cx="304" cy="409" rx="14" ry="7.5" fill="#05050d"/><ellipse cx="304" cy="405" rx="12" ry="6.2" fill="${lit ? '#45cdb8' : '#3a3e73'}"/><ellipse cx="302" cy="403" rx="6" ry="2.4" fill="#fff" opacity=".4"/>
<ellipse cx="180" cy="405" rx="37" ry="14" fill="#05050d"/>
<rect x="134" y="476" width="92" height="112" rx="7" fill="#101226" stroke="#05050d" stroke-width="3"/>
<rect x="139" y="481" width="82" height="102" rx="5" fill="none" stroke="#3a3e73" stroke-width="1.5"/>
<rect x="150" y="494" width="24" height="36" rx="4" fill="${lit ? '#ff5d3b' : '#23264a'}"/><rect x="186" y="494" width="24" height="36" rx="4" fill="${lit ? '#ff5d3b' : '#23264a'}"/>
${lit ? '<rect class="cab-slot" x="150" y="494" width="24" height="36" rx="4" fill="#ffd0a0" opacity=".45"/><rect class="cab-slot" x="186" y="494" width="24" height="36" rx="4" fill="#ffd0a0" opacity=".45"/>' : ''}
<path d="M162 502V522M198 502V522" stroke="#05050d" stroke-width="3" stroke-linecap="round"/>
<rect x="156" y="546" width="48" height="26" rx="4" fill="#05050d"/><rect x="160" y="550" width="40" height="9" rx="2" fill="#2c2f52"/>
<rect x="22" y="604" width="316" height="26" fill="${T.kick}"/><path d="M22 604H338" stroke="${T.edge}" stroke-width="1.5" opacity=".5"/>
<path d="M30 24Q30 8 46 8H314Q330 8 330 24V96L338 110V372L352 390V442L338 456V630H22V456L8 442V390L22 372V110L30 96Z" fill="none" stroke="${T.trim}" stroke-width="4" stroke-linejoin="round"/>
</svg>`;
  };

  /* ---------- 墙上的霓虹灯：只用线条，颜色跟着 currentColor ---------- */
  const neon = (name, body) => `<svg class="neon n-${name}" viewBox="0 0 64 64" xmlns="http://www.w3.org/2000/svg" aria-hidden="true" focusable="false" fill="none" stroke="currentColor" stroke-width="3.2" stroke-linecap="round" stroke-linejoin="round">${body}</svg>`;
  BB.neon = {
    brain: neon('brain', '<path d="M32 13C26 6 13 9 13 20C6 23 6 34 12 37C10 46 18 53 26 50C28 54 32 53 32 51"/><path d="M32 13C38 6 51 9 51 20C58 23 58 34 52 37C54 46 46 53 38 50C36 54 32 53 32 51"/><path d="M32 13V51"/><path d="M22 23C25.5 23 27 25.5 27 29M17 37C21 36 24 38.5 24 42M42 23C38.5 23 37 25.5 37 29M47 37C43 36 40 38.5 40 42"/>'),
    stick: neon('stick', '<circle cx="30" cy="14" r="8"/><path d="M30 22V40M10 54C10 44 18 40 30 40H38C48 40 54 44 54 54ZM42 47H46"/>'),
    star: neon('star', '<path d="M32 6L39.6 23.4L58 25.2L44 37.6L48.2 56L32 46.4L15.8 56L20 37.6L6 25.2L24.4 23.4Z"/>'),
    cards: neon('cards', '<rect x="9" y="16" width="24" height="36" rx="4" transform="rotate(-14 21 34)"/><rect x="29" y="12" width="24" height="36" rx="4" transform="rotate(10 41 30)"/><path d="M41 23L46 30L41 37L36 30Z" transform="rotate(10 41 30)"/>'),
    bolt: neon('bolt', '<path d="M37 5L14 35H30L25 59L50 27H33Z"/>'),
    heart: neon('heart', '<path d="M32 55C14 42 7 33 7 22.5C7 14 13.5 8.5 20.5 8.5C25.5 8.5 29.6 11.2 32 15.6C34.4 11.2 38.5 8.5 43.5 8.5C50.5 8.5 57 14 57 22.5C57 33 50 42 32 55Z"/>'),
    coin: neon('coin', '<circle cx="32" cy="32" r="24"/><path d="M25 20V44M25 32C25 27 28 25 32 25C37 25 40 28.6 40 34.5C40 40.4 37 44 32 44C28 44 25 42 25 37"/>'),
    dice: neon('dice', '<rect x="10" y="10" width="44" height="44" rx="9"/><path d="M22 22h.1M42 22h.1M32 32h.1M22 42h.1M42 42h.1" stroke-width="6"/>'),
    arrow: neon('arrow', '<path d="M32 6V46M14 30L32 50L50 30M12 58H52"/>'),
  };

  /* ---------- 地板：往里收的方格地砖，横着拉伸也不会走样 ---------- */
  BB.floor = () => {
    let g = '';
    for (let i = -14; i <= 26; i++) g += `M${600 + (i * 100 - 600) * 0.42} 0L${i * 100} 120`;
    [9, 24, 46, 78, 118].forEach(y => (g += `M0 ${y}H1200`));
    return `<svg class="floor-art" viewBox="0 0 1200 120" preserveAspectRatio="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true" focusable="false">
<defs><linearGradient id="bb-fl" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stop-color="#1b1d45"/><stop offset="1" stop-color="#0b0c1a"/></linearGradient>
<linearGradient id="bb-fd" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stop-color="#7d83e0" stop-opacity=".1"/><stop offset=".5" stop-color="#7d83e0" stop-opacity=".42"/><stop offset="1" stop-color="#7d83e0" stop-opacity=".12"/></linearGradient></defs>
<rect width="1200" height="120" fill="url(#bb-fl)"/><path d="${g}" stroke="url(#bb-fd)" stroke-width="1.6" fill="none" vector-effect="non-scaling-stroke"/>
<rect width="1200" height="3" fill="#ff5d3b" opacity=".75"/><rect y="3" width="1200" height="10" fill="#ff5d3b" opacity=".12"/></svg>`;
  };

  /* ---------- 小人：戴红帽子的币仔，圆圆的金币脑袋。站着会点头，跑起来两条腿前后摆 ---------- */
  BB.mascot = () => `<svg class="buddy-art" viewBox="0 0 80 112" xmlns="http://www.w3.org/2000/svg" aria-hidden="true" focusable="false">
<defs><radialGradient id="bb-coin" cx=".38" cy=".32" r=".8"><stop offset="0" stop-color="#fff2b8"/><stop offset=".55" stop-color="#ffc04a"/><stop offset="1" stop-color="#c97a12"/></radialGradient></defs>
<ellipse class="bd-shadow" cx="40" cy="107" rx="20" ry="4" fill="#000" opacity=".45"/>
<g class="bd-leg bd-leg-b"><path d="M35 78V95" stroke="#23264a" stroke-width="8" stroke-linecap="round"/><path d="M30 96H42Q46 96 46 100V102H30Z" fill="#efeefb" stroke="#07070f" stroke-width="2" stroke-linejoin="round"/></g>
<g class="bd-arm bd-arm-b"><path d="M29 62L21 74" stroke="#c2361e" stroke-width="7" stroke-linecap="round"/><circle cx="20" cy="76" r="4.6" fill="#ffc04a" stroke="#07070f" stroke-width="1.6"/></g>
<g class="bd-leg bd-leg-f"><path d="M45 78V95" stroke="#2c2f52" stroke-width="8" stroke-linecap="round"/><path d="M40 96H52Q56 96 56 100V102H40Z" fill="#fff" stroke="#07070f" stroke-width="2" stroke-linejoin="round"/><path d="M44 99H50" stroke="#45cdb8" stroke-width="2" stroke-linecap="round"/></g>
<g class="bd-body"><path d="M27 58Q27 52 34 52H46Q53 52 53 58V78Q53 82 48 82H32Q27 82 27 78Z" fill="#ff5d3b" stroke="#07070f" stroke-width="2.4" stroke-linejoin="round"/><path d="M33 66H47V74Q47 76 45 76H35Q33 76 33 74Z" fill="#c2361e"/><path d="M40 52V58" stroke="#07070f" stroke-width="1.6"/></g>
<g class="bd-head"><circle cx="40" cy="30" r="24" fill="url(#bb-coin)" stroke="#07070f" stroke-width="2.6"/><circle cx="40" cy="30" r="19.5" fill="none" stroke="#b86a0c" stroke-width="1.4" opacity=".6"/>
<path d="M17 24C18 10 30 3 42 4C54 5 62 13 63 23C52 18 30 18 17 24Z" fill="#ff5d3b" stroke="#07070f" stroke-width="2.4" stroke-linejoin="round"/><path d="M58 21C66 20 73 23 76 28C69 29 62 28 57 26Z" fill="#c2361e" stroke="#07070f" stroke-width="2.4" stroke-linejoin="round"/><circle cx="40" cy="5" r="3" fill="#ffc04a" stroke="#07070f" stroke-width="1.6"/>
<g class="bd-eyes" fill="#07070f"><ellipse cx="43" cy="32" rx="2.6" ry="3.6"/><ellipse cx="55" cy="32" rx="2.6" ry="3.6"/></g><circle cx="44" cy="30.6" r="1" fill="#fff"/><circle cx="56" cy="30.6" r="1" fill="#fff"/>
<path d="M45 40Q50 45 55 40" fill="none" stroke="#07070f" stroke-width="2" stroke-linecap="round"/><ellipse cx="37" cy="39" rx="3.4" ry="2.2" fill="#ff5d3b" opacity=".5"/></g>
<g class="bd-arm bd-arm-f"><path d="M50 62L59 73" stroke="#ff5d3b" stroke-width="7" stroke-linecap="round"/><path d="M50 62L59 73" stroke="#07070f" stroke-width="9.4" stroke-linecap="round" opacity="0"/><circle cx="60" cy="75" r="4.6" fill="#ffc04a" stroke="#07070f" stroke-width="1.6"/></g>
</svg>`;

  /* ---------- 开始按钮：街机上的大红按钮，按下去帽子会沉 ---------- */
  BB.startBtn = () => `<svg class="sb-art" viewBox="0 0 84 60" xmlns="http://www.w3.org/2000/svg" aria-hidden="true" focusable="false">
<defs><radialGradient id="bb-sb" cx=".4" cy=".3" r=".85"><stop offset="0" stop-color="#ffb08e"/><stop offset=".45" stop-color="#ff5d3b"/><stop offset="1" stop-color="#b5260c"/></radialGradient></defs>
<ellipse cx="42" cy="42" rx="40" ry="15" fill="#07070f"/><ellipse cx="42" cy="40.5" rx="37" ry="13" fill="#3a3d66"/><ellipse cx="42" cy="40" rx="33" ry="11" fill="#0c0d1c"/>
<g class="sb-cap"><path d="M10 26V37C10 44 24 49.5 42 49.5C60 49.5 74 44 74 37V26Z" fill="#96230a" stroke="#07070f" stroke-width="2.4" stroke-linejoin="round"/>
<ellipse cx="42" cy="26" rx="32" ry="12.5" fill="url(#bb-sb)" stroke="#07070f" stroke-width="2.4"/><ellipse cx="33" cy="20.5" rx="15" ry="4" fill="#fff" opacity=".35"/>
<path d="M36 19.5L52 26L36 32.5Z" fill="#fff6e0" stroke="#7a1a05" stroke-width="1.4" stroke-linejoin="round"/></g></svg>`;

  /* ---------- 介绍里的小图标：一个人玩、两个人对打、每天一局 ---------- */
  const mini = body => `<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false" fill="currentColor">${body}</svg>`;
  BB.modeIcon = {
    solo: mini('<circle cx="12" cy="7.4" r="4.2"/><path d="M4 21C4 15.6 7.4 13 12 13C16.6 13 20 15.6 20 21Z"/>'),
    versus: mini('<path d="M6.2 16.4 17.6 4.3 20.4 3.6 19.7 6.4 7.6 17.8Z"/><path d="M17.8 16.4 6.4 4.3 3.6 3.6 4.3 6.4 16.4 17.8Z"/><path d="M3.9 14.2 9.8 20.1M20.1 14.2 14.2 20.1" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round"/>'),
    daily: mini('<circle cx="12" cy="12" r="4.4"/><path d="M12 1.8V5M12 19V22.2M1.8 12H5M19 12H22.2M4.8 4.8 7 7M17 17 19.2 19.2M19.2 4.8 17 7M7 17 4.8 19.2" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round"/>'),
  };
})(typeof window !== 'undefined' ? window : globalThis);
