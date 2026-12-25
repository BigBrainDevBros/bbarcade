/* 自己家的栅栏和院门：想换就换，不花铜板。存在 st.plot.yard（跟着地一起公开，邻居看得见），只有自己改得了自己家的。 */
import { cleanYard, FENCES } from '../data/yards.js';
import { deny } from './core.js';
import { lodging } from './deed.js';

/** yard { fence?, shut? }：只写要改的那样 */
export function setYard(st, a, now, ev) {
  if (lodging(st)) deny('no_key');
  if (a.fence !== undefined && !FENCES.some((f) => f.id === a.fence)) deny('bad_yard');
  if (a.shut !== undefined && typeof a.shut !== 'boolean') deny('bad_yard');
  const was = cleanYard(st.plot.yard);
  st.plot.yard = { fence: a.fence === undefined ? was.fence : a.fence, shut: a.shut === undefined ? was.shut : a.shut };
  ev.push({ type: 'yard', ...st.plot.yard });
}
