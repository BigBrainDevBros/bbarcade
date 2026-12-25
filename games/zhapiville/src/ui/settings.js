/* 菜单里的「声音按键」（面板 'sound'）：音乐、音效各五格，点哪格就多大声，点左边的图标开关这一样；底下是键位（触屏上是手指怎么点）。
   键位那一条「怎么玩」也用（keyCard）。 */
import { h, openPanel, itemIcon, uiIcon, sfx } from './core.js';
import { pix } from './pix.js';
import { cssV2 } from './info.js';

const coarse = () => typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches;
export const keycap = (t, wide) => h('kbd', { class: ['tn-b-kc', wide && 'wide'] }, t);
const ikey = (name) => h('kbd', { class: 'tn-b-kc' }, uiIcon(name));
const group = (what, ...k) => h('span', { class: 'tn-v-kgroup' }, h('span', { class: 'tn-v-kkeys' }, k), h('b', null, what));

/** 键位：上面一排天天按，下面一小排想起来再按 */
export function keyCard(ui) {
  if (coarse()) return h('div', { class: 'tn-card tn-v-kstrip' },
    group('点哪走哪', h('span', { class: 'tn-inset tn-b-tapico' }, uiIcon('hand'))),
    group('点它就做', h('span', { class: 'tn-inset tn-b-tapico' }, itemIcon('turnip'))),
    group('大按钮也行', h('span', { class: 'tn-btn tn-b-bigbtn', 'aria-hidden': 'true' }, itemIcon('hoe'))),
    group('换工具', h('span', { class: 'tn-slot tn-b-miniSlot', 'aria-hidden': 'true' }, itemIcon('can'))));
  const key = keycap;
  const more = [ui.map ? ['地图', 'M'] : null, ui.chat && ui.chat.ready() ? ['聊天', 'Y'] : null, ui.way ? ['收起指路', 'G'] : null].filter(Boolean);
  return h('div', null,
    h('div', { class: 'tn-card tn-v-kstrip' },
      group('走路', h('span', { class: 'tn-b-cluster' }, h('span'), key('W'), h('span'), key('A'), key('S'), key('D')), h('span', { class: 'tn-b-cluster' }, h('span'), ikey('arrow_u'), h('span'), ikey('arrow_l'), ikey('arrow_d'), ikey('arrow_r'))),
      group('跑', key('Shift', true)),
      group('做事', key('E'), key('空格', true)),
      group('按住砍种', h('span', { class: 'tn-v-kmouse' }, pix('mouse'))),
      group('换工具', key('1'), h('i', { class: 'tn-v-kto', 'aria-hidden': 'true' }), key('9')),
      group('背包', key('B')),
      group('菜单', key('Esc', true))),
    more.length ? h('div', { class: 'tn-v-kmore' }, more.map(([t, k]) => h('span', null, key(k), t))) : null);
}

export default function register(ui, game) {
  cssV2();
  const last = { music: 4, fx: 4 };
  ui.registerPanel('sound', () => openPanel({ name: 'sound', title: '声音按键', icon: 'sound_on', width: 300, coins: false, cls: 'tn-v-sound', render(body, panel) {
    if (game.sfx && game.sfx.volume) body.appendChild(h('div', { class: 'tn-v-vols', role: 'group', 'aria-label': '声音' }, [['music', 'pix:tune', '音乐'], ['fx', 'pix:horn', '音效']].map(([k, ico, name]) => {
      const v = game.sfx.volume(k);
      const put = (n) => { if (n > 0) last[k] = n; game.sfx.volume(k, n); panel.rerender(); if (k === 'fx' && n) sfx('coin'); };
      return h('div', { class: ['tn-card', 'tn-v-volrow', !v && 'off'] },
        h('button', { type: 'button', class: 'tn-v-volico', dataset: { key: 'vol:' + k }, 'aria-label': name + (v ? '：关掉' : '：打开'), onClick: () => put(v ? 0 : last[k]) }, uiIcon(ico), h('b', null, name)),
        h('span', { class: 'tn-v-volbars' }, [1, 2, 3, 4, 5].map((n) => h('button', { type: 'button', class: ['tn-v-volbar', n <= v && 'on'], dataset: { key: 'vol:' + k + n }, 'aria-label': name + ' ' + n + '/5', style: { '--n': n }, onClick: () => put(n) }, h('i')))));
    })));
    body.appendChild(keyCard(ui));
  } }));
}
