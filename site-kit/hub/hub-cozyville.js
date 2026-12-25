/* 首页游戏厅里《扎啤小镇》的那台机器。加载顺序：hubart.js → 这个文件 → hub.js。
   hub.js 的机器名单里多一句“BB.moreGames 里的也摆上”（见 tools/add-cozyville.mjs），这里把《扎啤小镇》放进去：
   - 机柜：草绿色柜身，奶油色描边，木头台面，柜身上是像素小花和一排木栅栏
   - 屏幕：用游戏自己的像素图拼的一角（自家门口和一小块地），戴草帽的小人从左走到右
   - 介绍：一行字，三样东西（芜菁、鲤鱼、南瓜派），三件事（种地、钓鱼、做饭） */
(function (root) {
  const BB = (root.BB = root.BB || {});
  const ART = 'bb/cz/';

  /* 像素小画：cells 是一行行的字符，每个字符一格 */
  const px = (x, y, s, rows, pal) => {
    let out = '';
    rows.forEach((row, r) => [...row].forEach((ch, c) => { if (pal[ch]) out += `<rect x="${x + c * s}" y="${y + r * s}" width="${s}" height="${s}" fill="${pal[ch]}"/>`; }));
    return out;
  };
  const FLOWER = ['.p.', 'pyp', '.p.', '.g.', 'gg.', '.g.'];
  const SPROUT = ['g.g', 'ggg', '.g.', '.g.'];
  const fence = (x0, x1) => {
    let out = `<rect x="${x0}" y="572" width="${x1 - x0}" height="6" fill="#B07A4F"/><rect x="${x0}" y="588" width="${x1 - x0}" height="6" fill="#B07A4F"/>`;
    for (let x = x0 + 4; x + 10 <= x1; x += 18) out += `<path d="M${x} 600V566L${x + 5} 560L${x + 10} 566V600Z" fill="#FFE2A8" stroke="#2B2228" stroke-width="2" stroke-linejoin="miter"/>`;
    return out;
  };
  BB.cabThemes = Object.assign(BB.cabThemes || {}, {
    cozyville: {
      body: ['#63b45f', '#3e8948', '#1e4a2b'], edge: '#FFE2A8', trim: '#14231a', panel: ['#8a5a36', '#5c3a22'], lip: ['#b07a4f', '#6e4628'], bezel: '#2B2228', kick: '#1c3a26', glow: '#ffe2a8',
      deco: () =>
        `<g shape-rendering="crispEdges">` +
        px(46, 478, 7, FLOWER, { p: '#FFF4DF', y: '#F0A04B', g: '#1e4a2b' }) + px(88, 500, 6, FLOWER, { p: '#F7B4C2', y: '#FFE2A8', g: '#1e4a2b' }) +
        px(293, 478, 7, FLOWER, { p: '#FFE2A8', y: '#D9483B', g: '#1e4a2b' }) + px(254, 500, 6, FLOWER, { p: '#FFF4DF', y: '#F0A04B', g: '#1e4a2b' }) +
        px(70, 536, 5, SPROUT, { g: '#a9e08a' }) + px(275, 536, 5, SPROUT, { g: '#a9e08a' }) +
        fence(28, 128) + fence(232, 332) + `</g>`,
    },
  });

  const mini = body => `<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false" fill="currentColor">${body}</svg>`;
  BB.modeIcon = Object.assign(BB.modeIcon || {}, {
    farm: mini('<path d="M11.9 13.2C11.6 8.2 8 5 2.6 5C2.8 10.4 6.4 13.4 11.9 13.2Z"/><path d="M12.6 10.4C12.6 6 15.8 3 21.4 3C21.4 8 18 10.8 12.6 10.4Z"/><path d="M12 10.5V21M5 21H19" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/>'),
    fishing: mini('<path fill-rule="evenodd" d="M2 12C5 7.4 10.6 6.2 15.4 9L21.6 5.2V18.8L15.4 15C10.6 17.8 5 16.6 2 12ZM7.4 9.9A1.3 1.3 0 1 0 7.41 9.9Z"/>'),
    cook: mini('<path d="M4.5 10.5H19.5V15.2C19.5 18.4 17 20.6 13.8 20.6H10.2C7 20.6 4.5 18.4 4.5 15.2Z"/><path d="M3 8.2H21M10.3 5.2H13.7M2.4 12.6H4.5M19.5 12.6H21.6" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/>'),
    explore: mini('<path d="M12 2L4.5 20.5L12 17L19.5 20.5L12 2Z" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/>'),
  });

  const item = (file) => `<img class="cz-item" src="${ART}item-${file}.png" alt="" width="16" height="16" loading="lazy" decoding="async">`;
  BB.moreGames = (BB.moreGames || []).concat([{
    id: 'cozyville', name: '扎啤小镇', brush: false, theme: 'cozyville',
    path: 'zhapiville/', href: 'https://bbarcade.fun/zhapiville/',
    picture: () => `<div class="cz-scene"></div><div class="cz-walk"></div>`,
    sub: '真人邻里像素小镇 · 种地、探险、共建村庄',
    arts: [['', 'cz', item('turnip')], ['', 'cz', item('carp')], ['', 'cz', item('pumpkin_pie')]],
    modes: [['farm', '种地'], ['fishing', '钓鱼'], ['explore', '邻里探险']],
  }]);
})(typeof window !== 'undefined' ? window : globalThis);
