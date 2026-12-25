/* 两个人之间的事，画成一小排：谁帮谁浇过几格地。没有来往就什么都不画。
   同镇的人（notice.js）和好友（social.js）的卡片上都用它。数字来自 game.backend.folk（net/folk.js）。 */
import { h, uiIcon, itemIcon, tooltip } from './core.js';

export function folkMarks(game, m) {
  const F = game.backend.folk; if (!F) return null;
  const r = F.of(m.uid); if (!r.a && !r.b) return null;
  const one = (dir, n, tip) => { const e = h('span', { class: 'tn-f-m ' + dir, role: 'img', 'aria-label': tip }, itemIcon('can'), uiIcon(dir === 'in' ? 'arrow_l' : 'arrow_r'), h('b', { class: 'tn-num' }, String(n))); tooltip(e, tip); return e; };
  return h('span', { class: 'tn-f-ms' }, r.a ? one('in', r.a, m.name + '帮我浇过 ' + r.a + ' 格') : null, r.b ? one('out', r.b, '我帮' + m.name + '浇过 ' + r.b + ' 格') : null);
}
/** 去这个人家里。好友、同镇的人、留言本都走这儿 */
export function visit(game, m) {
  const w = game.world; if (!w || !w.travel) return;
  if (game.ui && game.ui.close) game.ui.close();
  w.travel({ to: 'home', uid: m.uid, town: m.town || game.state.town });
}
