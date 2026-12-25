/* 别的镇野外门口的售票亭（面板 toll）：一张大门票，右边票根上写去哪个镇、多少钱。
   买了就在票上盖个章，门口的杆子竖起来（world/toll.js）。一张管到换日。库里还没开放就把票画成灰的，说一句。 */
import { h, openPanel, uiIcon, button, coins, useCss, errText, sfx } from './core.js';
import { sheet2d, reduceMotion } from './sheet2d.js';

export default function register(ui, game) {
  useCss('tn-lux-css', new URL('./panels-lux.css?v=bd34a578ca6a', import.meta.url).href);
  const R = game.rules, FARE = R.FARE;

  ui.registerPanel('toll', ({ town } = {}) => {
    const F = () => (game.backend && game.backend.fares) || null;
    let busy = false, fresh = false, asking = !!(F() && F().open === null);
    const panel = openPanel({ name: 'toll', title: '门票', icon: 'item:ticket', width: 200, live: true, render });
    if (asking) F().check().catch(() => {}).then(() => { asking = false; panel.rerender(); });
    return panel;

    function pic(f, w, h_, cls) {
      const cv = h('canvas', { class: cls, width: w, height: h_, 'aria-hidden': 'true' });
      sheet2d('lux').then((s) => { const g = cv.getContext('2d'); g.imageSmoothingEnabled = false; s.draw(g, f, 0, 0); });
      return cv;
    }
    function render(body) {
      const on = R.ticketOn(game.state, town, game.now()), f = F(), open = !!(f && f.open === true), have = game.state.coins || 0, short = FARE - have, hit = fresh && !reduceMotion() ? ' hit' : '';
      let name = town; try { name = game.content.townName(town) || town; } catch (e) { /* 就用编号 */ }
      const card = h('div', { class: 'tn-tk-card' + hit + (on || open || asking ? '' : ' off') }, pic('ticket_big', 122, 60, 'tn-tk-cv'),
        h('div', { class: 'tn-tk-stub' }, h('b', { class: 'tn-tk-to' }, name), h('span', { class: 'tn-tk-day' }, uiIcon('clock'), '今天一天'), h('span', { class: 'tn-tk-fee' }, coins(FARE))),
        on ? pic('ticket_stamp', 30, 30, 'tn-tk-stamp' + hit) : null);
      let row;
      if (on) row = h('span', null, '进去吧，和他们一样采、砍、打怪');
      else if (asking) row = h('i', { class: 'tn-dots' }, h('i'), h('i'), h('i'));
      else if (!open) row = h('span', { class: 'tn-muted' }, f && f.open === false ? '还没开放' : '没连上，等会儿再来');
      else if (short > 0) row = h('span', { class: 'tn-lx-short' }, '还差', coins(short));
      else row = button({ label: '买票', disabled: busy, onClick: buy });
      body.appendChild(h('div', { class: 'tn-tk' }, card, h('div', { class: 'tn-tk-row' }, row)));
    }
    async function buy() {
      if (busy) return; busy = true; panel.rerender();
      let r; try { r = await F().buy(town); } catch (e) { r = null; }
      busy = false;
      if (r && r.ok) { fresh = true; sfx('coin'); sfx('plank'); panel.rerender(); setTimeout(() => { fresh = false; }, 500); }
      else { sfx('bad'); ui.toast(errText(r, '没买成，再试一次'), 'bad'); panel.rerender(); }
    }
  });
}
