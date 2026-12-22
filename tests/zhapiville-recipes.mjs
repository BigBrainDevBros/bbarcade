#!/usr/bin/env node
/* 《扎啤小镇》背包里的配方（ui/recipes.js、ui/bag.js）。
   用法：node tests/zhapiville-recipes.mjs <放了《扎啤小镇》的网站文件夹> <装了 jsdom 的 node_modules>
   查的事：内容表里每一条灶台、锻造、裁缝配方，在成品和每样原料那儿都看得到，一条不多一条不少；
   每一样道具都点得开（没有配方的说没有）；够不够、能不能做和规则说的一样；一路点下去退得回来；
   内容表里新加一条配方，不改界面就自己出现。只管行为，不管长相。 */
import path from 'node:path';
import { createRequire } from 'node:module';
import { pathToFileURL } from 'node:url';

const G = path.join(path.resolve(process.argv[2] || ''), 'zhapiville');
const { JSDOM } = createRequire(path.join(path.resolve(process.argv[3] || ''), 'x.js'))('jsdom');
let pass = 0, fail = 0;
const ok = (c, what) => { if (c) { pass++; console.log('  ✓ ' + what); } else { fail++; console.log('  ✗ ' + what); } };
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);

const win = new JSDOM('<!doctype html><head></head><body><div id="ui"></div></body>', { url: 'https://bbarcade.invalid/zhapiville/' }).window;
const doc = win.document, $ = (q) => doc.querySelector(q), $$ = (q) => [...doc.querySelectorAll(q)];
win.matchMedia = () => ({ matches: false, addEventListener() {}, removeEventListener() {} });
for (const k of ['document', 'localStorage', 'matchMedia', 'Node', 'HTMLElement', 'getComputedStyle', 'CSS']) Object.defineProperty(globalThis, k, { value: win[k] || (k === 'CSS' ? { escape: (s) => String(s).replace(/["\\]/g, '\\$&') } : undefined), configurable: true, writable: true });
Object.defineProperty(globalThis, 'window', { value: win, configurable: true, writable: true });
globalThis.fetch = () => new Promise(() => {});   // 图不用真的载，格子照样排
const errors = []; const ce = console.error; console.error = (...a) => { errors.push(a.map(String).join(' ')); };

const mod = (p) => import(pathToFileURL(path.join(G, 'src', p)).href);
const core = await mod('ui/core.js'), R = await mod('rules/index.js'), { recipeIndex, hasRecipes } = await mod('ui/recipes.js'), { default: register } = await mod('ui/bag.js');
const REAL = R.CONTENT, now = Date.UTC(2026, 11, 22, 7);

/* 一局：背包里有 inv，精通 crafts；content 可以换成加了东西的 */
let onState = [], toldState;
function play(inv, crafts = [], content = REAL) {
  const game = { content, rules: R, now: () => now, tool: 'hand', setTool() {}, sfx: { play() {} }, act: async () => ({ ok: true }), on: (e, f) => { onState.push(f); return () => { onState = onState.filter((x) => x !== f); }; },
    state: { inv, crafts, coins: 10, stats: {}, best: {}, look: {}, stamina: 50, staminaDay: 0, xp: 0 } };
  toldState = () => onState.slice().forEach((f) => f());
  core.setGame(game);
  register({ registerPanel: core.registerPanel, open: core.openByName, close: core.closePanel, toast() {}, core }, game);
  return game;
}
const click = (el) => el.dispatchEvent(new win.MouseEvent('click', { bubbles: true, cancelable: true }));
const key = (k) => $('[data-key="' + k + '"]');
const bag = (id) => core.openByName('bag', { item: id });
const look = (id) => { bag(id); click(key('bag:recipe')); };
const title = () => $('.tn-ptitle').textContent, cardName = () => $('.tn-bag-side .tn-name').textContent;
const heads = () => $$('.tn-r-sec h3').map((e) => e.textContent);
const rows = () => $$('.tn-r-row').map((e) => e.dataset.recipe);
const cells = (el) => [...el.querySelectorAll('.tn-slot')].map((b) => [b.dataset.at, (b.querySelector('.tn-n') || {}).textContent || '']);
const all = (n) => Object.fromEntries(Object.keys(REAL.ITEMS).map((id) => [id, n]));

console.log('查得全');
{
  const ix = recipeIndex(REAL), C = REAL;
  const want = [...Object.entries(C.RECIPES).map(([id, r]) => ['cook:' + id, 'cook', id, r.in]), ...Object.entries(C.CRAFTS).map(([id, r]) => ['craft:' + id, r.by, r.out.id, r.in])];
  const seeds = Object.values(C.ITEMS).filter((it) => it.cat === 'seed').length;
  ok(ix.all.length === want.length + seeds, '灶台 ' + Object.keys(C.RECIPES).length + ' 条、工作台 ' + Object.keys(C.CRAFTS).length + ' 条、种子 ' + seeds + ' 种，都在，没有多的');
  const lost = [];
  for (const [k, by, out, ins] of want) {
    if (!(ix.made[out] || []).some((r) => r.key === k && r.by === by)) lost.push(k + ' 成品');
    for (const q of ins) for (const id of q.tag ? C.TAGS[q.tag].ids : [q.id]) if (!(ix.uses[id] || []).some((r) => r.key === k)) lost.push(k + ' ' + id);
  }
  ok(!lost.length, '每条在成品那儿、在每样原料那儿都看得到（“任意一条鱼”每种鱼都算）' + lost.slice(0, 5));
  const extra = [];
  for (const [id, l] of Object.entries(ix.uses)) for (const r of l) if (!r.in.some((q) => q.id === id || (q.tag && C.TAGS[q.tag].ids.includes(id)))) extra.push(id + ' ' + r.key);
  ok(!extra.length, '没用到的配方不会挂在它名下 ' + extra.slice(0, 5));
}

console.log('每一样道具');
{
  play(all(3), ['wood', 'cook']);
  const none = [], bad = []; let opened = 0, steps = 0;
  const ix = recipeIndex(REAL);
  for (const id of Object.keys(REAL.ITEMS)) {
    bag(id);
    const b = key('bag:recipe');
    if (!b) { bad.push(id + ' 没有按钮'); continue; }
    if (b.disabled) { none.push(id); if (b.textContent !== '没有配方' || hasRecipes(REAL, id)) bad.push(id + ' 不该是灰的'); continue; }
    click(b); opened++;
    const made = (ix.made[id] || []).length, uses = (ix.uses[id] || []).filter((r) => !r.grow).map((r) => r.key);
    if (title() !== '配方' || cardName() !== core.itemName(id)) bad.push(id + ' 翻错页');
    if (heads().filter((t) => /^怎么/.test(t)).length !== made) bad.push(id + ' 怎么做');
    if (!same(rows().sort(), uses.slice().sort())) bad.push(id + ' 能做成');
    if (/undefined|NaN|null|\[object/.test(doc.body.textContent)) bad.push(id + ' 有怪字');
    // 这一页的每个图标都点一遍：翻过去、退回来
    for (const k of [...new Set($$('.tn-r-sec .tn-slot').map((x) => x.dataset.key))]) {
      const el = key(k), to = el.dataset.at; if (to === id) continue;
      click(el); steps++;
      const wantName = to.startsWith('tag:') ? REAL.TAGS[to.slice(4)].name : core.itemName(to);
      if (cardName() !== wantName) bad.push(id + ' → ' + to);
      click($('.tn-r-back'));
      if (cardName() !== core.itemName(id)) bad.push(to + ' ← ' + id);
    }
  }
  ok(!bad.length, opened + ' 样点得开，页里 ' + steps + ' 个图标都翻得过去、退得回来 ' + bad.slice(0, 6));
  ok(none.length > 0 && none.every((id) => !recipeIndex(REAL).made[id] && !recipeIndex(REAL).uses[id]), '没有配方的 ' + none.length + ' 样，按钮写着“没有配方”：' + none.map(core.itemName).join('、'));
}

console.log('够不够');
{
  play({ ore_copper: 7, wood: 3, gel: 2 }, ['wood']);
  look('ore_copper');
  const r = $('[data-recipe="craft:sword_copper"]');
  ok(same(cells(r), [['sword_copper', ''], ['ore_copper', '7/6'], ['wood', '3/4'], ['gel', '2/2']]), '铜剑一条：先成品，再每样原料的 有/要');
  ok(same([...r.querySelectorAll('.tn-r-ins .tn-slot')].map((b) => b.classList.contains('ok')), [true, false, true]) && !r.classList.contains('ready'), '够的绿、不够的红，差一样就不打勾');
  click(r.querySelector('.tn-slot'));
  ok(cardName() === '铜剑' && /× 0/.test($('.tn-bag-side').textContent) && !/吃|穿上|拿在手里$/.test($('.tn-bag-side .tn-btn').textContent), '没有的东西也翻得到：写着有 0 个，没有吃、穿这类按钮');

  // 随便给些东西，打不打勾要和规则说的一样
  let seed = 7; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const wrong = []; let ticks = 0, seen = 0;
  for (let i = 0; i < 40; i++) {
    const inv = {}; for (const id of Object.keys(REAL.ITEMS)) if (rnd() < .7) inv[id] = 1 + Math.floor(rnd() * 12);
    const crafts = ['farm', 'cook', 'wood', 'tailor', 'mine'].filter(() => rnd() < .4).slice(0, 2);
    inv.wood = 9; const game = play(inv, crafts);
    for (const id of ['wood', 'fiber', 'cloth', 'wheat', 'carp', 'shrimp', 'dye', 'ore_iron'].filter((x) => inv[x])) {
      look(id);
      for (const el of $$('.tn-r-row')) {
        const [kind, rid] = el.dataset.recipe.split(':'), say = kind === 'cook' ? R.canCook(game.state, rid) : R.canCraft(game.state, rid);
        seen++; if (say.ok) ticks++;
        if (el.classList.contains('ready') !== say.ok || !!el.querySelector('.tn-v-slotlock') !== !!say.locked) wrong.push(rid);
      }
    }
  }
  ok(!wrong.length && ticks > 20, '打勾和上锁跟规则一样（看了 ' + seen + ' 条，' + ticks + ' 条能做）' + wrong.slice(0, 5));
}

console.log('任意一条鱼');
{
  play({ crucian: 2, carp_l: 1, shrimp: 4, cabbage: 1 }, ['cook']);
  look('crucian');
  const soup = $('[data-recipe="cook:fish_soup"]');
  ok(same(cells(soup), [['fish_soup', ''], ['tag:fish', '7/1'], ['cabbage', '1/1']]), '鱼汤：背包里所有的鱼加起来算');
  click(soup.querySelector('[data-at="tag:fish"]'));
  ok(cardName() === '任意一条鱼' && $$('.tn-r-sec')[0].querySelectorAll('.tn-slot').length === REAL.TAGS.fish.ids.length && $$('.tn-r-dim').length === REAL.TAGS.fish.ids.length - 3, '点那条鱼：列出哪些鱼都行，没有的灰着');
  ok(rows().length === 3, '下面是要“任意一条鱼”的三道菜');
  bag('cabbage'); click(key('bag:recipe'));
  click($('[data-recipe="cook:shrimp_dumpling"] [data-at="shrimp"]'));
  ok(cardName() === core.itemName('shrimp'), '虾饺里的虾直接翻到河虾');
}

console.log('翻来翻去');
{
  const game = play({ wheat: 9, honey: 1, tomato: 2 }, ['cook']);
  look('wheat');
  click($('[data-recipe="cook:bread"] .tn-slot')); click($('[data-recipe="cook:honey_bread"] .tn-slot'));
  const trail = () => $$('.tn-r-trail .tn-slot').map((b) => b.dataset.at);
  ok(same(trail(), ['wheat', 'bread', 'honey_bread']), '小麦 → 面包 → 蜂蜜面包，走过的排在上面');
  click($('.tn-r-trail [data-at="wheat"]'));
  ok(same(trail(), ['wheat']) && cardName() === '小麦', '点最前面那格，一下回到小麦');
  game.state.inv = { honey: 1, tomato: 2 }; toldState();
  ok(title() === '配方' && cardName() === '小麦' && /× 0/.test($('.tn-bag-side').textContent), '翻着的时候手里的小麦没了，这一页还在，数字跟着变');
  click(key('rcp:home'));
  ok(title() === '背包' && !$('.tn-r') && $$('.tn-bag-grid .tn-slot').length === 2, '“回背包”：回到格子');
  look('tomato'); core.closePanel(); bag();
  ok(title() === '背包' && !$('.tn-r'), '关上再打开，还是先看背包');
  look('tomato'); click($('.tn-r-back'));
  ok(title() === '背包' && key('bag:tomato').classList.contains('on'), '第一页再退一步就是背包，选着的还是番茄');
}

console.log('以后加的');
{
  const C = { ...REAL, ITEMS: { ...REAL.ITEMS, shoe_test: { name: '试验鞋', cat: 'gear', value: 9, sell: 3 }, glue: { name: '胶', cat: 'material', value: 1 } },
    CRAFT_KINDS: { ...REAL.CRAFT_KINDS, paint: { name: '画画' } },
    CRAFTS: { ...REAL.CRAFTS, shoe_test: { by: 'wood', in: [{ id: 'wood', n: 5 }, { id: 'glue', n: 1 }], out: { id: 'shoe_test', n: 2 } }, glue: { by: 'paint', in: [{ id: 'gel', n: 1 }], out: { id: 'glue', n: 1 } }, gone: { by: 'wood', in: [{ id: 'wood', n: 1 }], out: { id: 'no_such', n: 1 } } } };
  play({ wood: 9, shoe_test: 1, gel: 1 }, ['wood'], C);
  look('wood');
  ok(rows().includes('craft:shoe_test') && !rows().includes('craft:gone') && /×2/.test($('[data-recipe="craft:shoe_test"]').textContent), '内容表里多一双鞋，木头那页自己多一条；一次做两双写着 ×2；做不出来的东西不显示');
  look('shoe_test');
  ok(same(cells($('.tn-r-making')).map((x) => x[0]), ['wood', 'glue', 'shoe_test']), '鞋那页写着怎么做');
  look('gel');
  ok(/画画/.test(heads().join()), '以后多一门手艺，也有自己的一节');
}

console.log('别的');
{
  play({ turnip: 1, tomato: 1 }, []);
  bag('turnip'); const a = $('.tn-bag-desc').textContent; bag('tomato'); const b = $('.tn-bag-desc').textContent;
  ok(!/做菜/.test(a) && /做菜/.test(b), '萝卜没有菜可做，就不写“也能做菜”');
  play({}, []); core.openByName('bag'); ok(!!$('.tn-empty') && !key('bag:recipe'), '背包空着，照旧是那句话');
  ok(!errors.length, '从头到尾没有报错 ' + errors.slice(0, 3));
}
console.error = ce;
console.log('\n' + pass + ' 条过，' + fail + ' 条没过');
process.exit(fail ? 1 : 0);
