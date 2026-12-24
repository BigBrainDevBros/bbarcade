/* 换衣服 / 捏人：左边一个放大的小人（原地走路，能转方向），右边六行：肤色、发型、发色、上衣、裤子、帽子。
   每行一排能直接点的色块（发型、帽子是小脑袋）。游客还能改名字；联网模式下名字就是账号名，只读。
   上衣 / 裤子 / 帽子没解锁的上锁（rules.wardrobeOf）：要先“穿上”裁缝做的衣服。背包里有衣服时，下面列出来能直接穿上（动作 wear）。
   “就这样”保存：set_look / set_name。入口是家里的衣柜，和「挑一个玩」里的「换个样子」。新号不自动打开（长相先按账号随手配一身）；
   ui.open('look', { first: true }) 是捏人的那一版，标题换成“你是谁？”，留着给要先取名字的地方用。 */
import { h, openPanel, uiIcon, itemIcon, button, tooltip, sfx, currentPanel, itemName, divider } from './core.js';

function useCss() {
  if (document.getElementById('tn-b-css')) return;
  document.head.appendChild(h('link', { id: 'tn-b-css', rel: 'stylesheet', href: new URL('./panels-b.css?v=4c8fa03927df', import.meta.url).href }));
}

const ROWS = [
  { key: 'skin', label: '肤色', pal: 'skin' },
  { key: 'hairStyle', label: '发型', pal: null },
  { key: 'hair', label: '发色', pal: 'hair' },
  { key: 'shirt', label: '上衣', pal: 'shirt' },
  { key: 'pants', label: '裤子', pal: 'pants' },
  { key: 'hat', label: '帽子', pal: null, hat: true },
];
const LOCK_TIP = { shirt: '要穿上对应的衣服才有，找裁缝买', pants: '要穿上对应的裤子才有，找裁缝买', hat: '要戴过这顶帽子才有，找裁缝买' };
const DIRS = ['down', 'left', 'up', 'right'];
const INK = '#2B2228', ORANGE = '#F0A04B', ORANGE2 = '#C46F2A', CREAM = '#FFF4DF';
const NAMES = ['小满', '阿福', '豆包', '芝麻', '小橘', '团子', '阿树', '米饭', '小鹿', '青青', '阿木', '糖糖'];

// chars.json 里的调色板（色块用）：运行时读，读不到就只显示编号
let PAL = null, palP = null;
function loadPal() {
  if (palP) return palP;
  palP = fetch(new URL('../../assets/chars.json', import.meta.url)).then((r) => r.json()).then((j) => { PAL = j.palettes || null; }).catch(() => {});
  return palP;
}

export default function register(ui, game) {
  useCss();
  loadPal();
  const LOOK = () => game.content.LOOK || { skin: 4, hair: 8, hairStyle: 4, shirt: 8, pants: 6, hat: 4 };
  // 某一行能选的值：帽子多一个 -1（不戴）
  const valuesOf = (row) => { const n = LOOK()[row.key] || 1; const out = []; if (row.hat) out.push(-1); for (let i = 0; i < n; i++) out.push(i); return out; };
  // 没解锁的：上衣、裤子、帽子看衣柜
  const isLocked = (row, v) => {
    if (!['shirt', 'pants', 'hat'].includes(row.key) || v < 0) return false;
    const w = game.rules.wardrobeOf ? game.rules.wardrobeOf(game.state) : null;
    return !!(w && w[row.key] && !w[row.key].includes(v));
  };
  // 帽子 / 衣服的中文名（从 CLOTHES 里找）
  const hatId = (idx) => { const C = game.content.CLOTHES || {}; return Object.keys(C).find((id) => C[id].slot === 'hat' && C[id].idx === idx); };
  const lockTip = (row, i) => (row.key === 'hat' && hatId(i) === 'hat_santa' ? '圣诞礼物里开出来的，也能去交易行找人买' : LOCK_TIP[row.key]);
  const clothName = (slot, idx) => { const C = game.content.CLOTHES || {}; const k = Object.keys(C).find((id) => C[id].slot === slot && C[id].idx === idx); return k ? C[k].name : null; };

  ui.registerPanel('look', (params = {}) => {
    const first = !!params.first;
    const s = game.state;
    const draft = { look: { hat: -1, ...s.look }, name: s.name, dir: 0, saving: false, wearing: false };
    const remote = game.backend && game.backend.mode === 'remote';
    let locked = remote;
    let raf = 0, stopped = false;
    const panel = openPanel({
      name: 'look', title: first ? '你是谁？' : '换衣服', icon: 'user', width: 256, coins: !first, cls: first ? 'tn-b-look tn-v-first' : 'tn-b-look',
      render, onClose: () => { stopped = true; cancelAnimationFrame(raf); if (first && params.onDone) params.onDone(); },
    });
    if (!PAL) loadPal().then(() => { if (!stopped && currentPanel() === panel) panel.rerender(); });
    return panel;

    function render(body) {
      cancelAnimationFrame(raf);
      if (first) body.appendChild(h('p', { class: 'tn-hint-line' }, uiIcon('home'), '刚搬来扎啤小镇？先捏一个自己，镇上别的玩家看到的就是这个样子。'));
      const wrap = h('div', { class: 'tn-b-lookwrap' });

      // ---------------- 左：预览
      const cv = h('canvas', { class: 'tn-b-preview', width: 32, height: 40, style: { width: 'calc(32 * 2 * var(--u))', height: 'calc(40 * 2 * var(--u))' }, 'aria-label': '预览' });
      const g = cv.getContext('2d'); g.imageSmoothingEnabled = false;
      const turn = (d) => { sfx('click'); draft.dir = (draft.dir + d + 4) % 4; };
      cv.addEventListener('click', () => turn(1));
      const left = h('div', { class: 'tn-b-lookleft' },
        h('div', { class: 'tn-inset tn-b-stage' }, cv),
        h('div', { class: 'tn-row tn-b-turn' },
          h('button', { type: 'button', class: 'tn-step-b', 'aria-label': '往左转', onClick: () => turn(1) }, uiIcon('arrow_l')),
          h('span', { class: 'tn-muted tn-small' }, '转一圈'),
          h('button', { type: 'button', class: 'tn-step-b', 'aria-label': '往右转', onClick: () => turn(-1) }, uiIcon('arrow_r'))),
      );

      // ---------------- 右：名字 + 五行
      const right = h('div', { class: 'tn-b-lookright' });
      const input = h('input', { class: 'tn-b-input tn-b-name', type: 'text', maxlength: 12, value: draft.name, placeholder: '起个名字', 'aria-label': '名字', dataset: { key: 'name' } });
      if (locked) { input.readOnly = true; input.classList.add('ro'); }
      input.addEventListener('input', () => { draft.name = input.value; });
      input.addEventListener('keydown', (e) => { e.stopPropagation(); if (e.key === 'Enter') save(); if (e.key === 'Escape') input.blur(); });
      const dice = h('button', { type: 'button', class: 'tn-step-b tn-b-dice', 'aria-label': '随便起一个' }, uiIcon('pix:dice'));
      tooltip(dice, '随便起一个');
      dice.addEventListener('click', () => { sfx('click'); let n; do { n = NAMES[Math.floor(Math.random() * NAMES.length)]; } while (n === draft.name && NAMES.length > 1); draft.name = n; input.value = n; });
      right.appendChild(h('div', { class: 'tn-b-lrow tn-b-namerow' },
        h('span', { class: 'tn-b-lab' }, '名字'),
        h('span', { class: 'tn-b-namebox' }, input, locked ? null : dice),
      ));
      if (locked) right.appendChild(h('p', { class: 'tn-muted tn-small tn-b-locknote' }, uiIcon('lock'), '登录以后，名字就是账号名'));

      for (const row of ROWS) right.appendChild(optionRow(row));

      wrap.append(left, right);
      body.appendChild(wrap);
      // 背包里的衣服：直接穿上（解锁 + 换上）
      const clothes = Object.keys(s.inv || {}).filter((id) => s.inv[id] > 0 && game.content.ITEMS[id] && game.content.ITEMS[id].cat === 'cloth');
      if (clothes.length && !first) {
        const strip = h('div', { class: 'tn-v-wears' });
        for (const id of clothes) {
          const b = button({ label: '穿上', small: true, disabled: draft.wearing, onClick: () => wear(id) });
          strip.appendChild(h('div', { class: 'tn-card tn-v-wear', dataset: { key: 'wear:' + id } },
            h('span', { class: 'tn-inset tn-v-wearico' }, itemIcon(id), s.inv[id] > 1 ? h('span', { class: 'tn-b-qty tn-num' }, '×' + s.inv[id]) : null),
            h('span', { class: 'tn-v-wearname' }, itemName(id)), b));
        }
        body.appendChild(h('div', { class: 'tn-shop-sub tn-v-wearsub' }, uiIcon('shirt'), '背包里的新衣服 · 穿上就解锁', divider()));
        body.appendChild(strip);
      }
      const rnd = button({ label: '随机', kind: 'plain', icon: 'pix:dice', onClick: () => {
        // 只在解锁了的里面挑
        for (const row of ROWS) { const vals = valuesOf(row).filter((v) => !isLocked(row, v)); draft.look[row.key] = vals[Math.floor(Math.random() * vals.length)]; }
        panel.rerender();
      } });
      const ok = button({ label: draft.saving ? '正在换…' : first ? '就这样，进镇！' : '就这样', icon: 'check', class: 'tn-b-ok', onClick: save, disabled: draft.saving });
      body.appendChild(h('div', { class: 'tn-b-lookfoot' }, rnd, h('span', { class: 'tn-gap' }), ok));

      // ---------------- 动起来
      let t0 = performance.now();
      const anims = (game.world && game.world.charAnims && game.world.charAnims()) || {};
      function tick(now) {
        if (stopped) return;
        const dir = DIRS[draft.dir];
        const kind = dir === 'left' || dir === 'right' ? 'side' : dir;
        const a = anims['walk_' + kind] || { frames: ['walk_' + kind + '_0'], fps: 8 };
        const fname = a.frames[Math.floor((now - t0) / 1000 * (a.fps || 8)) % a.frames.length];
        g.clearRect(0, 0, 32, 40);
        // 脚下一小片影子（ink 35%），两行像素
        g.fillStyle = 'rgba(43,34,40,.35)';
        g.fillRect(9, 34, 14, 1); g.fillRect(8, 35, 16, 1); g.fillRect(9, 36, 14, 1);
        const sp = game.world && game.world.charSprite ? game.world.charSprite(draft.look, fname) : null;
        if (sp) {
          g.save();
          if (dir === 'left') { g.translate(32, 0); g.scale(-1, 1); }
          g.drawImage(sp.canvas, sp.x, sp.y, sp.w, sp.h, Math.round((32 - sp.w) / 2), 37 - sp.h, sp.w, sp.h); // 帧的脚在倒数第二行，放到画布 y=35
          g.restore();
        } else {
          g.fillStyle = '#F1DDB9'; g.fillRect(10, 8, 12, 26);
        }
        raf = requestAnimationFrame(tick);
      }
      raf = requestAnimationFrame(tick);
      if (first && !locked) setTimeout(() => { if (document.activeElement === document.body || !document.activeElement || document.activeElement.classList.contains('tn-panel')) { input.focus(); } }, 150);
    }

    // 一行：标签 + 色块们；没解锁的色块盖一把小锁，点了只提示
    function optionRow(row) {
      const vals = valuesOf(row);
      const cur = Number.isInteger(draft.look[row.key]) ? draft.look[row.key] : vals[0];
      const set = (v) => { draft.look[row.key] = v; sfx('click'); panel.rerender(); };
      const strip = h('span', { class: 'tn-b-sws', role: 'radiogroup', 'aria-label': row.label });
      for (const i of vals) {
        const on = i === cur, lock = isLocked(row, i);
        const label = row.hat ? (i < 0 ? '不戴帽子' : clothName('hat', i) || '帽子 ' + (i + 1)) : row.label + ' ' + (i + 1);
        const b = h('button', { type: 'button', class: ['tn-b-sw', on && 'on', !row.pal && 'style', lock && 'tn-v-swlock'], role: 'radio', 'aria-checked': on ? 'true' : 'false', 'aria-label': label + (lock ? '（没解锁）' : ''), dataset: { key: row.key + ':' + i } },
          chip(row, i, on, lock), lock ? h('span', { class: 'tn-v-swlockico' }, uiIcon('lock')) : null);
        if (lock) tooltip(b, (row.key === 'hat' ? '' : (clothName(row.key, i) || '') + ' · ') + lockTip(row, i));
        else if (row.hat || row.key === 'shirt' || row.key === 'pants') { const nm = row.hat ? label : clothName(row.key, i); if (nm) tooltip(b, nm); }
        b.addEventListener('click', () => { if (lock) { sfx('bad'); ui.toast(lockTip(row, i), 'info'); return; } if (!on) set(i); });
        strip.appendChild(b);
      }
      return h('div', { class: ['tn-b-lrow', row.hat && 'tn-v-hatrow'] },
        h('span', { class: 'tn-b-lab' }, row.label),
        strip,
      );
    }

    // 色块：12×12 的像素小圆角方块（主色 + 底下两行暗色 + 左上一点高光）；发型是 18×16 的小脑袋
    function chip(row, i, on, lock) {
      if (!row.pal) {
        const W = row.hat ? 16 : 18, H = 16;
        const c = h('canvas', { width: W, height: H, style: { width: 'calc(' + W + ' * var(--u))', height: 'calc(' + H + ' * var(--u))' } });
        const g = c.getContext('2d'); g.imageSmoothingEnabled = false;
        plate(g, W, H, on ? CREAM : lock ? '#E8D7B0' : '#F1DDB9', null, on);
        const look = row.hat ? { ...draft.look, hat: i } : { ...draft.look, hairStyle: i, hat: -1 };
        const sp = game.world && game.world.charSprite ? game.world.charSprite(look, 'idle_down_0') : null;
        if (sp) {
          g.save(); g.beginPath(); g.rect(2, 2, W - 4, H - 4); g.clip();
          if (lock) g.globalAlpha = 0.4;
          // 头在帧的 x 3..20、y 0..17：发型取中间 18×13；帽子往下挪一点，露出整顶帽子
          const own = row.hat && sp.h > 32 && game.world.art.has('item_' + hatId(i)) ? game.world.art.frame('item_' + hatId(i)) : null;
          if (own) g.drawImage(own.atlas.image, own.x, own.y, 16, 16, 0, 0, 16, 16); // 比头还高的帽子（圣诞帽）放不下一整个脑袋：画它的图标
          else if (row.hat) g.drawImage(sp.canvas, sp.x + 4, sp.y + 0, 16, 14, 0, 3, 16, 14);
          else g.drawImage(sp.canvas, sp.x + 3, sp.y + 0, 18, 13, 0, 2, 18, 13);
          g.restore();
          // 不戴帽子：右上角一道红色斜杠
          if (row.hat && i < 0) { g.fillStyle = '#D9483B'; for (let k = 0; k < 5; k++) g.fillRect(W - 4 - k, 3 + k, 2, 1); }
          if (on) ring(g, W, H);
        }
        return c;
      }
      const W = 12, H = 12;
      const c = h('canvas', { width: W, height: H, style: { width: 'calc(' + W + ' * var(--u))', height: 'calc(' + H + ' * var(--u))' } });
      const g = c.getContext('2d');
      const set = PAL && PAL[row.pal] && PAL[row.pal][i];
      plate(g, W, H, set ? set[0] : '#F1DDB9', set ? set[1] : '#E8D7B0', on, set && set[2]);
      if (lock) { g.fillStyle = 'rgba(241,221,185,.62)'; g.fillRect(1, 1, W - 2, H - 2); }
      if (!set) { g.fillStyle = INK; g.font = 'bold 7px sans-serif'; g.textAlign = 'center'; g.fillText(String(i + 1), W / 2, 9); }
      return c;
    }
    function plate(g, W, H, fill, shade, on, hi) {
      g.clearRect(0, 0, W, H);
      const edge = on ? ORANGE2 : INK;
      // 外圈：四角各缺一个像素
      g.fillStyle = edge;
      g.fillRect(1, 0, W - 2, 1); g.fillRect(1, H - 1, W - 2, 1); g.fillRect(0, 1, 1, H - 2); g.fillRect(W - 1, 1, 1, H - 2);
      g.fillStyle = fill; g.fillRect(1, 1, W - 2, H - 2);
      if (shade) { g.fillStyle = shade; g.fillRect(1, H - 3, W - 2, 2); }
      g.fillStyle = hi || 'rgba(255,255,255,.55)'; g.fillRect(2, 2, 2, 1); g.fillRect(2, 3, 1, 1);
      if (on) ring(g, W, H);
    }
    function ring(g, W, H) {
      // 选中：橙色两圈（外深内浅），和背包选中格一个意思
      g.fillStyle = ORANGE2;
      g.fillRect(1, 0, W - 2, 1); g.fillRect(1, H - 1, W - 2, 1); g.fillRect(0, 1, 1, H - 2); g.fillRect(W - 1, 1, 1, H - 2);
      g.fillStyle = ORANGE;
      g.fillRect(1, 1, W - 2, 1); g.fillRect(1, H - 2, W - 2, 1); g.fillRect(1, 1, 1, H - 2); g.fillRect(W - 2, 1, 1, H - 2);
    }

    // 穿上背包里的一件衣服：规则会解锁并立刻换上，这边草稿也跟着换
    async function wear(id) {
      if (draft.wearing) return;
      draft.wearing = true; panel.rerender();
      const r = await game.act({ type: 'wear', item: id });
      draft.wearing = false;
      if (r.ok) {
        const it = game.content.ITEMS[id] || {};
        if (it.slot) draft.look[it.slot] = it.idx;
        sfx('buy');
        ui.toast('穿上了' + itemName(id) + '，以后在衣柜里随时换', 'good');
      }
      if (currentPanel() === panel) panel.rerender();
    }

    async function save() {
      if (draft.saving) return;
      const s = game.state;
      const L = LOOK();
      const cmp = (v, k) => (Number.isInteger(v) ? v : k === 'hat' ? -1 : 0);
      const lookChanged = Object.keys(L).some((k) => cmp(draft.look[k], k) !== cmp(s.look[k], k));
      const name = (draft.name || '').trim();
      const nameChanged = !locked && name && name !== s.name;
      if (!locked && !name) { ui.toast('名字不能是空的', 'bad'); return; }
      draft.saving = true; panel.rerender();
      let ok = true;
      if (lookChanged) { const r = await game.act({ type: 'set_look', look: { ...draft.look } }); ok = ok && r.ok; }
      if (ok && nameChanged) {
        const r = await game.act({ type: 'set_name', name, quiet: true });
        if (!r.ok) {
          ok = false;
          if (r.error && r.error.code === 'name_locked') { locked = true; ui.toast('登录以后名字就是账号名，改不了', 'info'); }
          else ui.toast((r.error && r.error.msg) || '名字没改成', 'bad');
        }
      }
      draft.saving = false;
      if (ok) {
        sfx('buy');
        ui.toast(first ? '欢迎来到扎啤小镇，' + game.state.name + '！' : lookChanged || nameChanged ? '换好了，挺精神的' : '还是原来的样子', 'good');
        panel.close();
      } else if (currentPanel() === panel) panel.rerender();
    }
  });
}
