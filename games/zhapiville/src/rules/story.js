/* 上一个住这儿的人留下的信。开头那一封进镇就看（ui/story.js），后面几封跟着玩到哪儿自己出现在信箱里。
   st.story = { read: [看过的] }。条件只看玩家自己做过什么（STORY[].need → st.stats），不看日子，也不催。 */
import { STORY } from '../data/content.js';
import { deny, coinsMut, stat } from './core.js';
import { gainEggMut } from './pet.js';

export function goodStory(s) {
  const read = s && typeof s === 'object' && Array.isArray(s.read) ? s.read : [];
  return { read: STORY.map((c) => c.id).filter((id) => read.includes(id)) };
}
const open = (st, c) => Object.entries(c.need).every(([k, n]) => ((st.stats && st.stats[k]) || 0) >= n);
/** 只读：{ list: [{ id, open, read, gift }], unread: 第一封能看又没看的 id | null }。开头那封（need 是空的）永远能看，不算没看 */
export function storyView(st) {
  const { read } = goodStory(st && st.story);
  const list = STORY.map((c, i) => ({ id: c.id, open: !!st && open(st, c) && STORY.slice(0, i).every((p) => open(st, p)), read: read.includes(c.id), gift: c.gift || null }));
  const next = list.find((c, i) => i && c.open && !c.read);
  return { list, unread: next ? next.id : null };
}
/** story_read { id }：看完一封。第一次看完，信里夹着的东西归你 */
export function storyRead(st, a, now, ev) {
  const i = STORY.findIndex((c) => c.id === a.id), v = storyView(st).list[i];
  if (!v || !v.open) deny('no_letter');
  const s = goodStory(st.story), first = !v.read;
  if (first) {
    s.read = STORY.map((c) => c.id).filter((id) => id === a.id || s.read.includes(id));
    const g = STORY[i].gift;
    if (g && g.coins) coinsMut(st, g.coins, ev);
    if (g && g.egg) gainEggMut(st, g.egg, now, ev);
  }
  st.story = s;
  ev.push({ type: 'story', id: a.id, first });
}
