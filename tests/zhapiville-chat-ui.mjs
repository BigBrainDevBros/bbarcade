/* 聊天框的界面和按键（tests/zhapiville-chat.mjs 的后半，由它叫起来）。
   在 jsdom 里装上真的 ui/core.js（快捷键）、engine/input.js（走路的键）和 ui/chat.js，后台是同一套假数据库。
   只管行为，不管长相：字体、边框、真键盘和真输入法的手感这里看不出来。 */
import path from 'node:path';
import { createRequire } from 'node:module';
import { pathToFileURL } from 'node:url';

export default async function ui({ GAME, modules, FakeCz, S, clock, run, ok, section }) {
  const { JSDOM } = createRequire(path.join(path.resolve(modules), 'x.js'))('jsdom');
  const win = new JSDOM('<!doctype html><body><canvas id="game"></canvas><div id="ui"></div></body>', { url: 'https://bbarcade.invalid/zhapiville/' }).window;
  const doc = win.document, $ = (q) => doc.querySelector(q), $$ = (q) => Array.from(doc.querySelectorAll(q));
  Object.defineProperty(doc, 'hidden', { value: false, configurable: true });
  win.HTMLCanvasElement.prototype.getContext = () => ({ drawImage() {}, fillRect() {}, clearRect() {} });
  let coarse = false;
  win.matchMedia = (q) => ({ matches: coarse && /coarse/.test(q), media: q, addEventListener() {}, removeEventListener() {} });
  for (const k of ['document', 'localStorage', 'matchMedia', 'Node', 'HTMLElement', 'getComputedStyle']) Object.defineProperty(globalThis, k, { value: win[k], configurable: true, writable: true });
  Object.defineProperty(globalThis, 'window', { value: win, configurable: true, writable: true });
  globalThis.addEventListener = win.addEventListener.bind(win);

  const mod = (p) => import(pathToFileURL(path.join(GAME, 'src', p)).href);
  const core = await mod('ui/core.js'), { liveChat, createChat } = await mod('net/chat.js'), { createInput } = await mod('engine/input.js'), { default: register, clockText } = await mod('ui/chat.js');

  /* 我和两个邻居：我和阿满同一镇，远山在别的镇 */
  S.chat = null;   // 前半测试里说过的话不带进来
  const people = [['小麦', 'T1'], ['阿满', 'T1'], ['远山', 'T2']].map(([name, town], i) => {
    const uid = 'c0ffee11-0000-4000-8000-00000000000' + i; S.users[uid] = true;
    FakeCz.plant(S, 'cz_players', { uid, name, look: {}, town, slot: i });
    const db = FakeCz.client(S, () => uid), q = async (p) => { const r = await p; if (r.error) throw r.error; return r.data; };
    const P = { uid, chat: liveChat(q, db, { cleanName: (n) => String(n), cleanLook: (l) => l || {} }) };
    const chat = createChat({ P, getState: () => ({ name, look: {}, town }), ls: null });
    chat.enter(); if (i) chat.begin();
    return { uid, chat };
  });
  const [me, man, yuan] = people;
  const input = createInput($('#game'));
  const spot = { x: 900, y: 300 };
  const game = { backend: { chat: me.chat }, content: { townName: (t) => ({ T1: '柳溪', T2: '松坡' })[t] || t }, now: () => clock.now, sfx: { play() {} }, world: { input, player: { x: 0, y: 0 }, gfx: { toScreen: () => spot }, charSprite: () => null } };
  core.setGame(game); core.installKeys();
  const uiObj = {}; register(uiObj, game); await run(3000);

  const KEY = { Enter: 'Enter', Escape: 'Escape', Tab: 'Tab', Digit1: '1' };
  const at = () => doc.activeElement || doc.body;
  const downKey = (code, more = {}) => { const e = new win.KeyboardEvent('keydown', { code, key: KEY[code] || code.slice(3).toLowerCase(), bubbles: true, cancelable: true, ...more }); if (more.keyCode) Object.defineProperty(e, 'keyCode', { value: more.keyCode }); at().dispatchEvent(e); return e; };
  const upKey = (code) => at().dispatchEvent(new win.KeyboardEvent('keyup', { code, bubbles: true }));
  /** 像真键盘那样敲一下：没被拦下、又停在输入框里，才写进去 */
  const tap = async (code, more) => { const e = downKey(code, more); const el = at(); if (!e.defaultPrevented && el.tagName === 'INPUT' && !KEY[code] || (!e.defaultPrevented && code === 'Digit1' && el.tagName === 'INPUT')) { el.value += e.key; el.dispatchEvent(new win.Event('input', { bubbles: true })); } await run(20); upKey(code); return e; };
  const box = () => $('.tn-ch-box'), inp = () => $('.tn-ch-in'), typing = () => at() === inp();
  const write = (t) => { inp().value = t; inp().dispatchEvent(new win.Event('input', { bubbles: true })); };
  const lines = () => $$('.tn-ch-row p').map((p) => p.textContent).join('|');
  const click = (el) => el.dispatchEvent(new win.MouseEvent('click', { bubbles: true, cancelable: true }));
  const tab = () => ($('.tn-ch-tabs .tn-tab.on') || {}).textContent || '';

  section('按键：Y 打开，打字的时候别的键都是字');
  ok(!!$('.tn-ch-btn') && box().hidden, '平时只有左下角一个小按钮');
  await tap('KeyY');
  ok(!box().hidden && typing() && inp().value === '' && /全球/.test(tab()), '按 Y：打开全球，光标在框里，没多打出一个 y');
  downKey('KeyY', { repeat: true }); ok(inp().value === '', '按着 Y 不放也不会打出一串 y');
  for (const c of 'wasdebmy') await tap('Key' + c.toUpperCase()); await tap('Digit1');
  ok(inp().value === 'wasdebmy1' && !input.held('KeyW') && !input.held('KeyM') && !core.isOpen(), '打 w a s d e b m y 1：都是字，人不走，背包不开');
  downKey('Enter', { isComposing: true }); await run(50); downKey('Enter', { keyCode: 229 }); await run(50);
  ok(lines() === '' && inp().value === 'wasdebmy1', '输入法选字用的回车：不发');
  downKey('Escape', { isComposing: true }); ok(!box().hidden, '输入法用的 Esc：不收');
  await tap('Enter'); await run(100);
  ok(lines() === 'wasdebmy1' && inp().value === '' && typing(), '回车：发出去，框清空，接着能写');
  await run(2000); write('   '); await tap('Enter'); ok(lines() === 'wasdebmy1' && !typing() && !box().hidden, '没写字按回车：不发，光标离开（可以走路），框还开着');
  await tap('KeyY'); ok(typing(), '再按 Y 接着写'); await tap('Escape'); ok(box().hidden && !$('.tn-ch-btn').hidden && !typing(), 'Esc：收起来');
  downKey('KeyW'); await tap('KeyY'); ok(input.axis().y === 0, '按着 W 打开聊天：不会一直往上走'); upKey('KeyW'); await tap('Escape');
  const release = core.hold(); await tap('KeyY'); ok(box().hidden, '开着面板、正在钓鱼：Y 不管用'); release();
  ok(!downKey('KeyY', { ctrlKey: true }).defaultPrevented && box().hidden, 'Ctrl+Y 不算');

  section('两个频道、没看的数字、弹出来的那一条');
  await man.chat.send('town', '柳树下见'); await run(1500);
  ok(!$('.tn-ch-peek').hidden && /阿满/.test($('.tn-ch-peek').textContent) && $('.tn-ch-dot').textContent === '1' && !$('.tn-ch-dot').hidden, '收着时有人说话：弹一条，按钮上冒 1');
  click($('.tn-ch-peek')); ok(/村庄/.test(tab()) && lines() === '柳树下见' && $('.tn-ch-dot').hidden, '点那一条：打开的就是它在的村庄，数字清掉');
  await yuan.chat.send('all', '外镇的问好'); await run(1500);
  const td = $$('.tn-ch-tdot').filter((x) => !x.hidden); ok(td.length === 1 && td[0].textContent === '1' && !lines().includes('外镇'), '看着村庄时全球有人说话：全球那一页冒 1，不混进来');
  write('写到一半'); await tap('Tab'); ok(/全球/.test(tab()) && lines().endsWith('外镇的问好') && inp().value === '' && typing(), 'Tab：换到全球');
  ok(/松坡/.test($$('.tn-ch-who').pop().textContent), '全球里名字旁边写着是哪一镇的');
  await tap('Tab'); ok(/村庄/.test(tab()) && inp().value === '写到一半' && !$('.tn-ch-who span'), '换回来：写到一半的还在；村庄里不写镇名'); write('');
  await tap('Escape'); await yuan.chat.send('all', '看得到吗'); await run(1500); ok(!$('.tn-ch-peek').hidden, '又弹一条'); await run(6000); ok($('.tn-ch-peek').hidden && $('.tn-ch-dot').textContent === '1', '几秒后自己走，数字留着');
  await tap('KeyY'); ok(/全球/.test(tab()), '哪边有没看的，Y 就先开哪边');

  section('别人写的字、发不出去、不看某个人');
  await yuan.chat.send('all', '<img src=x onerror=alert(1)><b>粗</b>'); await run(2000);
  ok(lines().endsWith('<img src=x onerror=alert(1)><b>粗</b>') && !$('.tn-ch-list img') && !$('.tn-ch-list p b') && !$('.tn-ch-list a'), '尖括号就是尖括号，不会变成图片和按钮；没有能点的链接');
  write('这句有 badword'); await tap('Enter'); await run(100); ok(inp().value === '这句有 badword' && !$('.tn-ch-note').hidden && !/badword/.test($('.tn-ch-note').textContent) && !lines().includes('badword'), '屏蔽词：字还在框里，说换个说法');
  await tap('KeyA'); ok($('.tn-ch-note').hidden, '一改字，那句提示就走');
  S.offline = true; write('断网说的'); await tap('Enter'); await run(100); ok(inp().value === '断网说的' && /没连上/.test($('.tn-ch-note').textContent), '断网：字还在，说没连上'); S.offline = false;
  await tap('Enter'); await run(100); ok(lines().endsWith('断网说的') && inp().value === '', '连上再按一次就好');
  write('字'.repeat(3) + '一二三四五六七八九十'.repeat(6)); ok(!$('.tn-ch-left').hidden && $('.tn-ch-left').textContent === '-3' && $('.tn-ch-left').classList.contains('over'), '快写满了才冒剩几个字，超了变红'); write('');
  await run(3000); for (let i = 0; i < 8; i++) { write('连着说' + i); await tap('Enter'); await run(1600); }
  ok($('.tn-ch-go').disabled && Number($('.tn-ch-go b').textContent) > 0 && inp().value !== '', '说得太快：发送钮变成倒数，字留着'); await run(21000); ok(!$('.tn-ch-go').disabled, '倒数完又能发'); write('');
  const n0 = $$('.tn-ch-row').length, theirs = $$('.tn-ch-row').filter((r) => r.querySelector('.tn-ch-hush')); click(theirs[0].querySelector('.tn-ch-hush')); await run(50);
  ok($$('.tn-ch-row').length === n0 - theirs.length && !$('.tn-ch-head .tn-ch-mini').hidden, '不看远山：远山的话都收起来');
  click($('.tn-ch-head .tn-ch-mini')); await run(20); ok(/远山/.test($('.tn-ch-hrow').textContent), '名单里找得到'); click($('.tn-ch-back')); await run(20); ok($$('.tn-ch-row').length === n0 && $('.tn-ch-head .tn-ch-mini').hidden, '点一下又看得到');

  section('不挡人、没准备好、手机');
  box().getBoundingClientRect = () => ({ left: 12, right: 336, top: 450, bottom: 792 });
  spot.x = 200; spot.y = 600; await run(200); ok(box().classList.contains('thin'), '小人走到框底下：框变淡'); spot.x = 700; await run(200); ok(!box().classList.contains('thin'), '走开又变回来');
  at().dispatchEvent(new win.Event('x')); $('#game').dispatchEvent(new win.MouseEvent('pointerdown', { bubbles: true })); ok(!typing() && !box().hidden, '点一下外面：光标离开，框还开着');
  ok(clockText(clock.now - 86400000, clock.now).startsWith('昨天 '), '昨天说的写着昨天');
  me.chat.stop(); man.chat.stop(); yuan.chat.stop();
  Object.defineProperty(me.chat, 'status', { value: 'off' });   // 前面那个框已经拆了，别让它还接着 Y
  $('.tn-ch').remove(); S.noChat = true;
  const late = createChat({ P: { uid: me.uid, chat: liveChat(async (p) => { const r = await p; if (r.error) throw r.error; return r.data; }, FakeCz.client(S, () => me.uid), { cleanName: String, cleanLook: (l) => l }) }, getState: () => ({}), ls: null });
  late.enter(); register({}, { ...game, backend: { chat: late } }); ok($('.tn-ch').hidden, '还没问到库里有没有聊天：先不出来');
  await run(500); await tap('KeyY'); await run(20); ok($('.tn-ch').hidden && $('.tn-ch-box').hidden, '库里还没有聊天：按钮和框都不出来，按 Y 也没反应');
  S.noChat = false; await run(130000); ok(!$('.tn-ch').hidden && !$('.tn-ch-btn').hidden, '库里装好了：不用刷新，按钮自己出来'); await tap('KeyY'); await run(20); ok(!$('.tn-ch-box').hidden, '这时按 Y 就打开');
  late.stop(); $('.tn-ch').remove();
  coarse = true; register({}, game); ok(!$('.tn-ch'), '手机上先不放'); coarse = false;
  register({}, { ...game, backend: { chat: { on: false } } }); ok(!$('.tn-ch'), '没登录的试玩：没有聊天框');
  await run(1000);
}
