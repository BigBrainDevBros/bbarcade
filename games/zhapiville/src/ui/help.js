/* 怎么玩：几乎全是画。
   上面一条长画是“一天”：主角从左走到右，锄地、播种、浇水、收菜、卖钱，走到哪块做哪件；下面只写五个词。
   中间是键位（电脑）或者手指怎么点（触屏），只给用得上的那一种。
   底下一格一格会动的小画，每张一个词；点开是大图 + 两三步，每步几个图标加几个字，左右翻着看。
   画在 scenes.js 里，用的都是游戏自己的图；主角就是玩家现在的样子。 */
import { h, openPanel, itemIcon, uiIcon, propIcon, button, divider, sfx } from './core.js';
import { pix } from './pix.js';
import { cssV2 } from './info.js';
import { ECON } from '../data/content.js';
import { createScenes, DAY_STOPS, DAY_W } from './scenes.js';

const coarse = () => typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches;
const key = (t, wide) => h('kbd', { class: ['tn-b-kc', wide && 'wide'] }, t);
const ikey = (name) => h('kbd', { class: 'tn-b-kc' }, uiIcon(name));

// 大件场景图用 1 倍，别把一行撑高
const BIG = { gate_wild: 1, tram_stop: 1, clock_tower_site: 1, fountain_0: 1 };

const DAY = ['锄地', '播种', '浇水', '收菜', '卖钱'];

// 每张小画：id（scenes.js 里的名字）、一个词、点开以后的两三步 [图标…, 几个字]
// 图标：item: 物品，ui: 图标，pix: 就地画的小图，prop: 场景里的东西，key: 键帽，> 是小箭头
const PAGES = [
  { id: 'pat', t: '蛋和小动物', s: [[['pix:nest', 'pix:egg'], '自家门口的窝里有颗蛋'], [['ui:hand', '>', 'ui:heart'], '每天摸一下，热一点'], [['pix:bell', 'item:rod', '>', 'pix:egg'], '做完今天的小事，也热一点'], [['pix:egg', '>', 'pix:paw'], '热够了就破壳，跟着你走']] },
  { id: 'bell', t: '敲钟', s: [[['pix:bell'], '喷泉边上的钟，自己镇的才敲得响'], [['ui:friends'], '全镇的人跑过来玩一小局'], [['ui:star', 'ui:heart', '>', 'ui:coin'], '玩完大家都有奖']] },
  { id: 'bike', t: '自行车', s: [[['bike:bike_red_0', 'prop:stove'], '停在自家灶台左边，每人一辆'], [['key:E', '>', 'bike:bike_red_0'], '走到旁边按 E 骑上，再按下车'], [['key:R', '>', 'pix:bell'], '骑着按 R 响铃'], [['bike:bike_red_0', '>', 'ui:home'], '丢在外头十分钟，它自己回家']] },
  { id: 'full', t: '吃饱了', s: [[['ui:bag', '>', 'item:grilled_fish'], '背包里挑一样吃的'], [['pix:full', '>', 'pix:xp'], '饱着的时候，经验多两成'], [['ui:heart_empty', '>', 'ui:heart'], '在野外吃，还能回心'], [['item:bread', 'item:pumpkin_pie'], '越好的菜，饱得越久']] },
  { id: 'cook', t: '做饭', s: [[['prop:stove'], '家门口就有灶台'], [['item:potato', '>', 'item:roast_potato'], '放进菜，做成饭'], [['item:roast_potato', '>', 'pix:full'], '能吃，也能卖']] },
  { id: 'trade', t: '买卖', s: [[['ui:coin'], '收购站：马上拿钱，便宜点'], [['ui:market'], '交易行：卖给别的玩家'], [['item:turnip', '>', 'ui:coin'], '价钱自己定，有人买才算']] },
  { id: 'season', t: '季节', s: [[['ui:spring', 'ui:summer', 'ui:autumn', 'ui:winter'], '一周换一季'], [['item:seed_turnip', 'item:seed_tomato', 'item:seed_pumpkin'], '每季能种的不一样']] },
  { id: 'fish', t: '钓鱼', s: [[['item:rod'], '拿鱼竿，站到水边'], [['fx:bobber', '>', 'fx:bite'], '鱼漂沉下去就收竿'], [['gauge'], '停在绿色里最好'], [['item:crucian', 'item:crucian_l', 'item:crucian_xl'], '越长越值钱，巨型的能挂墙']] },
  { id: 'craft', t: '手艺', s: [[['ui:craft_farm', 'ui:craft_fish', 'ui:craft_cook', 'ui:craft_smith', 'ui:craft_tailor', 'ui:craft_mine', 'ui:craft_hunt'], '七门里挑两门'], [['ui:star', '>', 'item:pumpkin_pie', 'item:sword_gold'], '精通了能做好东西'], [['ui:sprout'], '来的第一天每门都能试']] },
  { id: 'hunt', t: '打怪', s: [[['prop:gate_wild'], '过了镇东的牌坊才有小怪'], [['pix:mouse', '>', 'item:sword_gold'], '左键挥剑，自动拿最好的那把'], [['ui:heart', 'ui:heart_half', 'ui:heart_empty'], '心掉光会晕倒，在镇门口醒来'], [['ui:bag', 'ui:check'], '东西一样不丢']] },
  { id: 'mine', t: '采矿', s: [[['pix:mouse', '>', 'mob:ore_copper'], '按住左键挖，铜矿谁都行'], [['mob:ore_iron', 'mob:ore_gold', 'ui:craft_mine'], '铁和金要精通采矿'], [['mob:ore_empty', '>', 'mob:ore_copper'], '过几个钟头再长出来']] },
  { id: 'smith', t: '锻造', s: [[['item:wood', '>', 'item:sword_wood'], '木头打木剑'], [['item:ore_copper', 'item:gel', '>', 'item:sword_copper'], '矿石加掉落，打更好的'], [['item:shoe_wood', '>', 'item:shoe_gold', 'pix:dash'], '跑鞋也在这做，按住 Shift 跑'], [['ui:craft_smith'], '要精通锻造，不会就去买']] },
  { id: 'furnish', t: '摆家具', s: [[['ui:door'], '对着自家门进屋'], [['item:f_chair', '>', 'prop:f_chair'], '选好家具，对着地板摆'], [['ui:hand', '>', 'item:f_chair'], '空手对着它就收回来']] },
  { id: 'water', t: '帮浇水', s: [[['ui:friends'], '去别人的地里'], [['item:can', '>', 'ui:help_water'], '给干了的地浇水'], [['ui:help_water'], '帮多少次都行']] },
  { id: 'letter', t: '老镇长的信', s: [[['prop:mailbox'], '自家门口的信箱'], [['pix:letter'], '左上角的小信封也行'], [['ui:help', '>', 'pix:letter'], '忘了做什么就看看']] },
  { id: 'tram', t: '电车', s: [[['prop:tram_stop'], '去电车站'], [['ui:coin', '>', 'ui:tram'], '车票 ' + ECON.tramFare + ' 铜板'], [['ui:stall', 'ui:friends'], '去广场、去别的镇串门'], [['item:shoe_wood'], '不想花钱，沿着大路走也能到']] },
  { id: 'invite', t: '邀请朋友', s: [[['pix:link'], '复制你的邀请链接'], [['pix:plane', '>', 'ui:friends'], '发给朋友'], [['ui:home', 'ui:heart'], '搬来做邻居，自动成好友']] },
  { id: 'project', t: '小镇工程', s: [[['item:wood', 'item:stone', 'ui:coin'], '同镇的人一起捐'], [['prop:clock_tower_site', '>', 'prop:fountain_0'], '捐够了就盖起来'], [['ui:star'], '盖好了全镇都有好处']] },
  { id: 'contest', t: '节日比赛', s: [[['ui:spring', 'ui:summer', 'ui:autumn', 'ui:winter'], '每季一场，比谁做得多'], [['ui:coin'], '镇上前三名有铜板'], [['ui:trophy'], '第一名还有奖杯']] },
];

export default function register(ui, game) {
  cssV2();
  let open = -1;       // 点开的是第几张；-1 是总览
  let stage = null, back = 0;

  ui.registerPanel('help', (params = {}) => {
    open = params && params.page ? PAGES.findIndex((p) => p.id === params.page) : -1;
    back = 0;
    return openPanel({ name: 'help', title: '怎么玩', icon: 'help', width: 306, coins: false, cls: 'tn-b-help tn-v-help', render, onClose: () => { if (stage) stage.stop(); stage = null; } });
  });

  function render(body, panel) {
    if (stage) stage.stop();
    stage = createScenes(game);
    if (open >= 0) detail(body, panel); else overview(body, panel);
  }
  function go(panel, i) {
    const el = document.querySelector('.tn-v-help .tn-pbody');
    if (open < 0 && el) back = el.scrollTop;
    sfx('tab'); open = i; panel.rerender();
    const el2 = document.querySelector('.tn-v-help .tn-pbody');
    if (el2) el2.scrollTop = i < 0 ? back : 0;
  }

  // ================================================================ 总览
  function overview(body, panel) {
    body.appendChild(h('figure', { class: 'tn-v-day' }, stage.canvas('day'),
      h('figcaption', { class: 'tn-v-daycap' }, DAY.map((t, i) => h('span', { style: { left: (DAY_STOPS[i] / DAY_W * 100).toFixed(2) + '%' } }, h('b', { class: 'tn-num' }, String(i + 1)), t)))));
    body.appendChild(coarse() ? fingers() : keys());
    if (ui.lessons) body.appendChild(h('div', { class: 'tn-l-again' }, ui.story ? button({ label: '再看一遍开头', icon: 'pix:next', kind: 'plain', class: 'tn-l-againb', onClick: () => ui.story.replay() }) : null, button({ label: '挑一个玩', icon: 'pix:bell', class: 'tn-l-againb', onClick: () => ui.lessons.choose() }), button({ label: '一步一步教我', icon: 'pix:point', kind: 'plain', class: 'tn-l-againb', onClick: () => ui.lessons.begin(true) })));
    const grid = h('div', { class: 'tn-v-pics' });
    PAGES.forEach((p, i) => {
      const b = h('button', { type: 'button', class: 'tn-v-pict', dataset: { key: 'help:' + p.id }, 'aria-label': p.t }, stage.canvas(p.id), h('b', null, p.t));
      b.addEventListener('click', () => go(panel, i));
      grid.appendChild(b);
    });
    body.appendChild(grid);
  }
  function keys() {
    const item = (what, ...k) => h('span', { class: 'tn-v-kgroup' }, h('span', { class: 'tn-v-kkeys' }, k), h('b', null, what));
    return h('div', { class: 'tn-card tn-v-kstrip' },
      item('走路', h('span', { class: 'tn-b-cluster' }, h('span'), key('W'), h('span'), key('A'), key('S'), key('D')), h('span', { class: 'tn-b-cluster' }, h('span'), ikey('arrow_u'), h('span'), ikey('arrow_l'), ikey('arrow_d'), ikey('arrow_r'))),
      item('跑', key('Shift', true)),
      item('做事', key('E'), key('空格', true)),
      item('按住砍种', h('span', { class: 'tn-v-kmouse' }, pix('mouse'))),
      item('换工具', key('1'), h('i', { class: 'tn-v-kto', 'aria-hidden': 'true' }), key('9')),
      item('背包', key('B')),
      ui.way ? item('指路', key('G')) : null,
      ui.map ? item('地图', key('M')) : null,
      ui.chat && ui.chat.ready() ? item('聊天', key('Y')) : null,
      item('关上', key('Esc', true)));
  }
  function fingers() {
    const item = (what, ico) => h('span', { class: 'tn-v-kgroup' }, h('span', { class: 'tn-v-kkeys' }, ico), h('b', null, what));
    return h('div', { class: 'tn-card tn-v-kstrip' },
      item('点哪走哪', h('span', { class: 'tn-inset tn-b-tapico' }, uiIcon('hand'))),
      item('点它就做', h('span', { class: 'tn-inset tn-b-tapico' }, itemIcon('turnip'))),
      item('大按钮也行', h('span', { class: 'tn-btn tn-b-bigbtn', 'aria-hidden': 'true' }, itemIcon('hoe'))),
      item('换工具', h('span', { class: 'tn-slot tn-b-miniSlot', 'aria-hidden': 'true' }, itemIcon('can'))));
  }

  // ================================================================ 点开一张
  function detail(body, panel) {
    const p = PAGES[open], n = PAGES.length;
    const step = (d) => go(panel, (open + d + n) % n);
    const steps = h('ol', { class: 'tn-v-psteps' });
    p.s.forEach(([icons, t], i) => steps.appendChild(h('li', { class: 'tn-v-pstep' },
      h('b', { class: 'tn-v-pno tn-num', 'aria-hidden': 'true' }, String(i + 1)),
      h('span', { class: ['tn-v-picos', icons.length > 4 && 'many'], 'aria-hidden': 'true' }, icons.map(pic)),
      h('span', { class: 'tn-v-pt' }, t))));
    body.appendChild(h('div', { class: 'tn-v-page' },
      h('div', { class: 'tn-v-pagepic' }, stage.canvas(p.id, 2)),
      h('div', { class: 'tn-v-pagecol' }, h('h3', { class: 'tn-v-ptitle' }, p.t, divider()), steps)));
    // 底下：回去、一排小点、左右翻
    const dots = h('span', { class: 'tn-v-pdots', 'aria-hidden': 'true' }, PAGES.map((_, i) => h('i', { class: i === open && 'on' })));
    body.appendChild(h('div', { class: 'tn-v-pfoot' },
      button({ label: '都看看', icon: 'map', kind: 'plain', onClick: () => go(panel, -1) }),
      dots,
      h('span', { class: 'tn-row tn-v-pnav' },
        h('button', { type: 'button', class: 'tn-step-b', 'aria-label': '上一张', dataset: { key: 'prev' }, onClick: () => step(-1) }, uiIcon('arrow_l')),
        h('button', { type: 'button', class: 'tn-step-b', 'aria-label': '下一张', dataset: { key: 'next' }, onClick: () => step(1) }, uiIcon('arrow_r')))));
  }
  function pic(spec) {
    if (spec === '>') return h('span', { class: 'tn-v-pgo' }, uiIcon('arrow_r'));
    if (spec === 'gauge') return h('span', { class: 'tn-v-pgauge' }, h('i'), h('u'));
    const [k, id] = spec.split(':');
    if (k === 'item') return itemIcon(id);
    if (k === 'pix') return pix(id);
    if (k === 'key') return key(id);
    if (k === 'bike') return stage.sprite('bike', id, 1);
    if (k === 'prop') return h('span', { class: 'tn-v-pprop' }, propIcon(id, BIG[id] || 2));
    if (k === 'fx' || k === 'mob') return stage.sprite(k === 'fx' ? 'fx' : 'combat', id === 'bobber' ? 'bobber_0' : id === 'bite' ? 'bobber_bite' : id, 1);
    return uiIcon(id);
  }
}
