/* bbarcade 首页：只有灯牌和一排机器。平时每台只露出招牌、屏幕和按钮，
   鼠标放到机器上（触屏点屏幕或「介绍」），这台游戏的介绍显示在它自己的屏幕里。 */
(function () {
  const A = window.CM.art, BB = window.BB;
  const $ = id => document.getElementById(id);
  const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

  /* ---------- 屏幕：平时的画面，加上写在屏幕里的介绍 ---------- */
  const intro = g =>
    `<div class="s-card" id="d-${esc(g.id)}">` +
    `<p class="s-sub">${esc(g.sub)}</p><p class="s-pitch">${esc(g.pitch)}</p>` +
    `<dl class="s-tally">${g.tally.map(t => `<div><dt>${esc(t[1])}</dt><dd>${esc(t[0])}</dd></div>`).join('')}</dl>` +
    `<p class="s-modes">${g.modes.map(esc).join(' · ')}</p></div>`;
  const tex = A.screenTexture();
  /* 《长明》的画面：灯影戏台上的离杆人和掌灯人 */
  const stage = () =>
    `<div class="lamp" aria-hidden="true"></div><div class="valance" aria-hidden="true"></div>` +
    `<div class="pup hero" aria-hidden="true">${A.hero()}</div><div class="pup boss" aria-hidden="true">${A.puppet(BB.ACTS[2].art)}</div><div class="boards" aria-hidden="true"></div>`;

  /* ---------- 厅里的机器。以后添新游戏，在这里加一项就行。 ---------- */
  const GAMES = [
    {
      id: 'changming', no: '01', name: '长明', brush: true,
      href: 'changming/',
      picture: stage,
      sub: '皮影戏台上的爬塔卡牌',
      pitch: '你是一只挣断了杆子的皮影偶，带上一副戏牌，从后台一路打上灯阁。',
      tally: [[BB.COUNTS.cards, '戏牌'], [BB.COUNTS.relics, '行头'], [BB.COUNTS.enemies, '敌人'], [BB.COUNTS.acts, '折戏']],
      modes: ['单机', '对台戏', '每日一折'],
    },
  ];
  const EMPTY_BAYS = 2; // 空机位，留给以后的游戏

  const play = g => `<a class="btn go small" href="${esc(g.href)}" aria-describedby="d-${esc(g.id)}">开始游戏<span class="vh">：${esc(g.name)}</span><svg viewBox="0 0 20 20" aria-hidden="true"><path d="M5 3.5 16 10 5 16.5Z" fill="currentColor"/></svg></a>`;

  const machine = g =>
    `<li class="machine" data-id="${esc(g.id)}">` +
    `<article class="cabinet" aria-labelledby="t-${esc(g.id)}">` +
      `<div class="marquee"><span class="m-no">${esc(g.no)}</span><h3 class="m-title${g.brush ? ' brush' : ''}" id="t-${esc(g.id)}">${esc(g.name)}</h3></div>` +
      `<div class="cab mini"><div class="screen lit">${g.picture()}${intro(g)}</div></div>` +
      `<div class="plate"><div class="m-actions">${play(g)}<button type="button" class="btn quiet small more" aria-expanded="false" aria-controls="d-${esc(g.id)}">介绍</button></div></div>` +
    `</article></li>`;

  /* 空机位：没开灯的机器，不写字 */
  const emptyBay = () =>
    `<li class="machine empty" aria-hidden="true"><div class="cabinet">` +
    `<div class="marquee"></div>` +
    `<div class="cab mini off"><div class="screen"></div></div>` +
    `<div class="plate"></div></div></li>`;

  $('defs').innerHTML = A.defs();
  $('floor').innerHTML = GAMES.map(machine).join('') + Array.from({ length: EMPTY_BAYS }, emptyBay).join('');
  document.querySelectorAll('.screen.lit').forEach(el => el.style.setProperty('--tex', tex));

  /* ---------- 介绍什么时候出现 ----------
     有鼠标：放到机器上就出现，移开就没了（样式里管）；键盘走到这台机器上也会出现。
     触屏：点屏幕或「介绍」出现，再点一次收起。机器的大小和位置始终不变。 */
  const touch = window.matchMedia ? window.matchMedia('(hover: none)') : { matches: false };
  document.querySelectorAll('.machine[data-id]').forEach(m => {
    const more = m.querySelector('.more');
    const setOpen = on => { m.classList.toggle('open', on); more.setAttribute('aria-expanded', on ? 'true' : 'false'); };
    more.addEventListener('click', () => setOpen(!m.classList.contains('open')));
    m.querySelector('.cab.mini').addEventListener('click', () => { if (touch.matches) setOpen(!m.classList.contains('open')); });
    m.addEventListener('keydown', e => { if (e.key === 'Escape' && m.classList.contains('open')) setOpen(false); });
  });
})();
