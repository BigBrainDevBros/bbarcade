/* 怎么玩：尽量用图。键位图（WASD / 方向键走、E / 空格交互、数字键换工具、B 背包、Esc 关）、手机怎么点、一天的流程五步、
   小城生活（专精、野外打怪、采矿、锻造、电车、摆家具、帮浇水、工程、比赛）。 */
import { h, openPanel, itemIcon, uiIcon, divider } from './core.js';
import { pix } from './invite.js';
import { cssV2 } from './info.js';

function useCss() {
  if (document.getElementById('tn-b-css')) return;
  document.head.appendChild(h('link', { id: 'tn-b-css', rel: 'stylesheet', href: new URL('./panels-b.css', import.meta.url).href }));
}
const key = (t, wide) => h('kbd', { class: ['tn-b-kc', wide && 'wide'] }, t);
const ikey = (name) => h('kbd', { class: 'tn-b-kc' }, uiIcon(name));

export default function register(ui) {
  useCss(); cssV2();
  ui.registerPanel('help', () => openPanel({ name: 'help', title: '怎么玩', icon: 'help', width: 300, coins: false, cls: 'tn-b-help', render }));

  function render(body) {
    const coarse = typeof matchMedia === 'function' && (matchMedia('(pointer: coarse)').matches || 'ontouchstart' in window);

    // ---------------- 一天的流程
    const steps = [
      ['item:hoe', '锄地'], ['item:seed_turnip', '播种'], ['item:can', '浇水'], ['item:turnip', '熟了收'], ['ui:coin', '卖钱'],
    ];
    const flow = h('div', { class: 'tn-b-flow' });
    steps.forEach(([ic, t], i) => {
      if (i) flow.appendChild(h('span', { class: 'tn-b-arrow', 'aria-hidden': 'true' }, uiIcon('arrow_r')));
      flow.appendChild(h('div', { class: 'tn-b-step' },
        h('div', { class: 'tn-inset' }, ic.startsWith('item:') ? itemIcon(ic.slice(5)) : uiIcon(ic.slice(3)), h('b', { class: 'tn-b-stepn' }, String(i + 1))),
        h('span', null, t)));
    });

    // ---------------- 键盘
    const item = (keys, what) => h('span', { class: 'tn-b-kitem' }, keys, h('b', { class: 'tn-b-kwhat' }, what));
    const pc = h('div', { class: 'tn-card tn-b-keys' },
      h('h3', { class: 'tn-b-h3' }, '键盘'),
      h('div', { class: 'tn-b-krow' },
        h('div', { class: 'tn-b-cluster' }, h('span'), key('W'), h('span'), key('A'), key('S'), key('D')),
        h('span', { class: 'tn-muted tn-small' }, '或'),
        h('div', { class: 'tn-b-cluster' }, h('span'), ikey('arrow_u'), h('span'), ikey('arrow_l'), ikey('arrow_d'), ikey('arrow_r')),
        h('b', { class: 'tn-b-kwhat' }, '走路')),
      h('div', { class: 'tn-b-krow' }, item([key('E'), key('空格', true)], '做事'), item(key('B'), '背包')),
      h('div', { class: 'tn-b-krow' }, item([key('1'), h('span', { class: 'tn-muted' }, '~'), key('9')], '换工具'), item(key('Esc', true), '关上')),
    );
    // ---------------- 手机
    const tapRow = (ico, what) => h('div', { class: 'tn-b-krow' }, ico, h('b', { class: 'tn-b-kwhat' }, what));
    const phone = h('div', { class: 'tn-card tn-b-keys tn-b-phone' },
      h('h3', { class: 'tn-b-h3' }, '手机'),
      tapRow(h('span', { class: 'tn-inset tn-b-tapico' }, uiIcon('hand')), '点地面：走过去'),
      tapRow(h('span', { class: 'tn-inset tn-b-tapico' }, itemIcon('turnip')), '点地里、点东西：走过去做'),
      tapRow(h('span', { class: 'tn-btn tn-b-bigbtn', 'aria-hidden': 'true' }, itemIcon('hoe')), '右下角大按钮 = E'),
      tapRow(h('span', { class: 'tn-slot tn-b-miniSlot', 'aria-hidden': 'true' }, itemIcon('can')), '底下的格子：换工具'),
    );

    body.appendChild(h('section', { class: 'tn-b-hsec' }, h('h3', { class: 'tn-shop-sub' }, '一天怎么过', divider()), flow));
    body.appendChild(h('section', { class: 'tn-b-hsec' }, h('h3', { class: 'tn-shop-sub' }, '怎么操作', divider()), h('div', { class: 'tn-b-two' }, coarse ? [phone, pc] : [pc, phone])));
    const tips = [
      ['stamina', '锄地、浇水、钓鱼都费体力。每天凌晨 4 点回满，饿了做饭吃。'],
      ['market', '收购站什么都收但价低；交易行是玩家之间买卖，价钱自己定，有人买才算卖掉。'],
      ['fish', '拿鱼竿去水边，鱼漂沉下去再收竿，游标停在绿色里最好。'],
      ['spring', '一周换一季，每季能种的东西不一样。'],
    ];
    body.appendChild(h('section', { class: 'tn-b-hsec' }, h('h3', { class: 'tn-shop-sub' }, '小窍门', divider()),
      h('div', { class: 'tn-b-tips2' }, tips.map(([ic, t]) => h('div', { class: 'tn-b-tip' }, uiIcon(ic), h('span', null, t))))));

    // ---------------- 小城生活：专精、电车、家、帮浇水、工程、比赛
    const life = [
      ['craft_cook', '专精', '每人精通两门手艺（左上角选）。精通了能做那一行的好东西，没精通的也能做点简单的。新来的第一天是体验日，每门都能试。'],
      ['craft_hunt', '野外打怪', '镇外的野外到处有小怪，镇上一只都没有。对着怪按 E 挥一下，背包里有剑就用最好的那把，没剑也能拿木棍敲。被怪碰到会掉心，心掉光了会晕倒，醒来在镇门口，体力少一半，东西一样不丢。'],
      ['craft_mine', '采矿', '野外的铜矿谁都能挖，铁矿和金矿要精通采矿才挖得动。挖过的矿过几个钟头会再长出来。'],
      ['craft_smith', '锻造', '锻造台在镇上，木剑只要木头；铜剑、铁剑、金剑要矿石和怪身上掉的料。精通锻造才能打剑（体验日谁都能试一把木剑），没精通的可以找人买。'],
      ['note', '镇长的信', '自家门口的信箱里有镇长的信，左上角的小信封也能打开，忘了做什么就看看。'],
      ['tram', '电车', '镇上的电车站，车票 2 铜板：去全服广场逛摊位，去别的镇串门。'],
      ['door', '摆家具', '对着自家门按 E 进屋。快捷栏里选一件家具，对着地板按 E 摆；空手对着家具按 E 收回来。'],
      ['pix:invite', '邀请朋友', '扎啤小镇里住的都是真人玩家。登录以后把邀请链接发给朋友，朋友登录就搬来做邻居，你们自动成为好友。'],
      ['help_water', '帮浇水', '去别的玩家地里，拿水壶对着干了的地按 E，就是帮这家浇水。一天能帮 10 次。'],
      ['project', '小镇工程', '同镇的玩家一起捐东西盖钟楼、喷泉、渔船，盖好了全镇都有好处。'],
      ['trophy', '节日比赛', '每季一场，比谁做得多。镇上前三名有铜板，第一名还有奖杯。'],
    ];
    body.appendChild(h('section', { class: 'tn-b-hsec' }, h('h3', { class: 'tn-shop-sub' }, '小镇生活', divider()),
      h('div', { class: 'tn-v-life' }, life.map(([ic, t, d]) => h('div', { class: 'tn-card tn-v-lifecard' },
        h('span', { class: 'tn-inset tn-v-lifeico' }, ic.startsWith('pix:') ? pix(ic.slice(4)) : uiIcon(ic)), h('div', { class: 'tn-col' }, h('b', null, t), h('span', { class: 'tn-small tn-v-lifet' }, d)))))));
  }
}
