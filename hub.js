/* Big Brain Arcade 首页：一间游戏厅。墙上是霓虹灯，地上站着一排游戏机，每台机器是一个游戏。
   鼠标放到机器上（触屏点屏幕），这台游戏的介绍显示在它自己的屏幕里。
   按下机器上的红按钮，领路的小人从左边跑到这台机器前，跳进屏幕，然后进游戏。 */
(function () {
  const A = window.CM.art, BB = window.BB;
  const $ = id => document.getElementById(id);
  const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const mq = q => (window.matchMedia ? window.matchMedia(q) : { matches: false });
  const still = mq('(prefers-reduced-motion: reduce)'), touch = mq('(hover: none)');

  /* 这一页放在自己的域名下时，游戏就在旁边的文件夹里，直接在这一页打开；
     还放在 claude.ai 上时，游戏是另一个页面，只能开新标签页。 */
  const onSite = /(^|\.)bbarcade\.fun$/i.test(location.hostname) || /\.github\.io$/i.test(location.hostname);

  /* ---------- 厅里的机器。以后添新游戏，在这里加一项就行。 ---------- */
  const tex = A.screenTexture();
  /* 《长明》平时的画面：灯影戏台上的离杆人和掌灯人 */
  const stage = () =>
    `<div class="lamp"></div><div class="valance"></div>` +
    `<div class="pup hero">${A.hero()}</div><div class="pup boss">${A.puppet(BB.ACTS[2].art)}</div><div class="boards"></div>`;
  const GAMES = [
    {
      id: 'changming', name: '长明', brush: true, theme: 'changming',
      path: 'changming/', href: 'https://claude.ai/artifact/2mn8oRPcQD84DbjfTGD24e',
      picture: stage,
      sub: '皮影戏台上的爬塔卡牌',
      arts: [['singe', 'atk'], ['cloud', 'skl'], ['everlamp', 'pow']],
      modes: [['solo', '单机'], ['versus', '对台戏'], ['daily', '每日一折']],
    },
  ].concat(BB.moreGames || []);
  const EMPTY_BAYS = Math.max(0, 2 - (BB.moreGames || []).length); // 没通电的空机位，留给以后的游戏
  const urlOf = g => (onSite ? g.path : g.href);

  /* 屏幕里的介绍：一行字，三幅牌上的小画，三种玩法的图标 */
  const intro = g =>
    `<div class="s-card" id="d-${esc(g.id)}">` +
    `<p class="s-sub">${esc(g.sub)}</p>` +
    `<div class="s-arts" aria-hidden="true">${g.arts.map(a => `<span class="s-art t-${a[1]}">${a[2] || (A.cardArt ? A.cardArt(a[0]) : '')}</span>`).join('')}</div>` +
    `<ul class="s-modes">${g.modes.map(m => `<li>${BB.modeIcon[m[0]]}<span>${esc(m[1])}</span></li>`).join('')}</ul></div>`;

  const machine = (g, i) =>
    `<li class="machine lit th-${esc(g.theme)}" data-id="${esc(g.id)}">` +
    `<article class="cab" aria-labelledby="t-${esc(g.id)}">${BB.cabinet(g.theme, { n: i + 1 })}` +
      `<div class="cab-marquee"><h3 class="m-title${g.brush ? ' brush' : ''}" id="t-${esc(g.id)}">${esc(g.name)}</h3></div>` +
      `<div class="cab-screen"><div class="screen" aria-hidden="true">${g.picture()}</div>${intro(g)}<span class="s-hint" aria-hidden="true">i</span></div>` +
      `<a class="cab-start" href="${esc(urlOf(g))}"${onSite ? '' : ' target="_blank" rel="noopener"'} aria-label="开始玩《${esc(g.name)}》" aria-describedby="d-${esc(g.id)}">${BB.startBtn()}</a>` +
    `</article></li>`;
  const emptyBay = (x, i) => `<li class="machine empty" aria-hidden="true"><div class="cab">${BB.cabinet('off', { n: GAMES.length + i + 1 })}</div></li>`;

  $('defs').innerHTML = A.defs();
  $('floor').innerHTML = GAMES.map(machine).join('') + Array.from({ length: EMPTY_BAYS }, emptyBay).join('');
  document.querySelectorAll('.machine.lit .screen').forEach(el => el.style.setProperty('--tex', tex));

  /* 墙上的霓虹灯、地板、领路的小人 */
  const SIGNS = [['stick', 'c1'], ['cards', 'c3'], ['star', 'c2'], ['bolt', 'c2'], ['dice', 'c3'], ['heart', 'c4'], ['coin', 'c2']];
  $('wall').innerHTML = SIGNS.map(s => `<span class="sign ${s[1]}">${BB.neon[s[0]]}</span>`).join('');
  $('mark-brain').innerHTML = BB.neon.brain;
  $('walk').innerHTML = BB.floor() + `<div class="buddy" id="buddy">${BB.mascot()}</div>`;

  /* ---------- 介绍什么时候出现 ----------
     有鼠标：放到机器上就出现，移开就没了（样式里管）；键盘走到红按钮上也会出现。
     触屏：点屏幕出现，再点一次收起。机器的大小和位置始终不变。 */
  document.querySelectorAll('.machine[data-id]').forEach(m => {
    const setOpen = on => m.classList.toggle('open', on);
    m.querySelector('.cab-screen').addEventListener('click', () => { if (touch.matches) setOpen(!m.classList.contains('open')); });
    m.addEventListener('keydown', e => { if (e.key === 'Escape') setOpen(false); });
  });

  /* ---------- 按下红按钮：小人从左到右跑到机器前，跳进屏幕，然后进游戏 ---------- */
  const hall = $('hall'), buddy = $('buddy'), warp = $('warp'), wTitle = $('warp-title'), wGo = $('warp-go');
  const wait = ms => new Promise(r => setTimeout(r, ms));
  const play = (el, frames, opt) => new Promise(done => {
    if (!el.animate) { const last = frames[frames.length - 1]; Object.keys(last).forEach(k => { if (k !== 'offset') el.style[k] = last[k]; }); return setTimeout(done, opt.duration); }
    const a = el.animate(frames, Object.assign({ fill: 'forwards' }, opt)); a.onfinish = a.oncancel = () => done();
  });
  let busy = false, turn = 0; // turn：每按一次或每收拾一次就加一，进场走到一半被收拾了就不再往下走
  function reset() {
    busy = false; turn++;
    hall.classList.remove('entering'); warp.classList.remove('on', 'blocked'); warp.hidden = true;
    document.querySelectorAll('.machine.picked').forEach(m => m.classList.remove('picked'));
    buddy.classList.remove('run');
    if (buddy.getAnimations) buddy.getAnimations().forEach(a => a.cancel());
    buddy.style.transform = ''; buddy.style.opacity = '';
  }
  function leave(g) {
    const url = urlOf(g);
    if (onSite) { location.href = url; return; }
    let w = null;
    try { w = window.open(url, '_blank'); if (w) w.opener = null; } catch (e) { w = null; }
    /* 新标签页打开了，这一页就收拾好等人回来；被浏览器拦了，就把入口摆在面前让人自己点 */
    if (w) setTimeout(reset, 700); else { wGo.href = url; warp.classList.add('blocked'); wGo.focus(); }
  }
  async function enter(m, g) {
    if (busy) return; busy = true;
    const mine = ++turn, gone = () => mine !== turn;
    m.classList.remove('open'); m.classList.add('picked'); hall.classList.add('entering');
    const screen = m.querySelector('.cab-screen');
    await wait(140); if (gone()) return;
    if (m.scrollIntoView) { try { m.scrollIntoView({ block: 'nearest', inline: 'center' }); } catch (e) { /* 老浏览器 */ } }
    const br = buddy.getBoundingClientRect(), sr = screen.getBoundingClientRect();
    const dx = sr.left + sr.width / 2 - (br.left + br.width / 2), dy = br.top + br.height / 2 - (sr.top + sr.height / 2);
    /* 跑：路越远跑得越久，但总在零点七秒到一秒七之间 */
    buddy.classList.add('run');
    await play(buddy, [{ transform: 'translate(0,0)' }, { transform: `translate(${dx}px,0)` }], { duration: Math.max(700, Math.min(1700, Math.abs(dx) * 2.6)), easing: 'cubic-bezier(.35,.05,.5,1)' });
    if (gone()) return;
    buddy.classList.remove('run');
    /* 跳：往上一蹿，越来越小，钻进屏幕 */
    await play(buddy, [
      { transform: `translate(${dx}px,0) scale(1)`, opacity: 1 },
      { transform: `translate(${dx}px,${-dy * 1.12}px) scale(.6)`, opacity: 1, offset: 0.6 },
      { transform: `translate(${dx}px,${-dy}px) scale(.12)`, opacity: 0 },
    ], { duration: 470, easing: 'cubic-bezier(.3,0,.45,1)' });
    if (gone()) return;
    /* 屏幕里的光漫出来，盖住整间厅 */
    warp.className = 'warp w-' + g.theme; wTitle.textContent = g.name; wTitle.classList.toggle('brush', !!g.brush);
    warp.style.setProperty('--wx', (sr.left + sr.width / 2) + 'px'); warp.style.setProperty('--wy', (sr.top + sr.height / 2) + 'px');
    warp.hidden = false; void warp.offsetWidth; warp.classList.add('on');
    await wait(760); if (gone()) return;
    leave(g);
  }
  document.querySelectorAll('.machine[data-id]').forEach(m => {
    const g = GAMES.filter(x => x.id === m.dataset.id)[0], a = m.querySelector('.cab-start');
    a.addEventListener('click', e => {
      /* 要开新窗口、要少动画的，都照普通链接走 */
      if (still.matches || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button > 0) return;
      e.preventDefault(); enter(m, g);
    });
  });
  wGo.addEventListener('click', () => setTimeout(reset, 400));
  warp.addEventListener('click', e => { if (e.target === warp && warp.classList.contains('blocked')) reset(); });
  document.addEventListener('keydown', e => { if (e.key === 'Escape' && warp.classList.contains('blocked')) reset(); });
  /* 从游戏按「返回」回到这一页：厅里要是还停在进场的样子，收拾干净 */
  window.addEventListener('pageshow', reset);
})();
