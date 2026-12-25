/* 谁家在哪张地图上（纯计算）。一个镇从前就是一张图、十块地，plots[门牌] 就是那一家；
   现在 T1 往西长了街，一条街一张图，图里的地按排法摆，下标不是门牌：一律用 homeKey 找图、用 plotOf 找地。 */
import { CENTER_HOMES, streetOf } from '../data/homes.js';

/** 只有 T1 长街；别的镇门牌再大也还是那张镇的图（图里没有这块地，plotOf 就是 null，不画、不出错） */
export const homeKey = (town, slot) => (town === 'T1' && slot >= CENTER_HOMES ? 'street:T1-' + streetOf(slot) : 'town:' + (town || 'T1'));
export const plotOf = (map, slot) => ((map && map.plots) || []).find((p) => p.slot === slot) || null;
/** 有人家的地方：镇中心和街 */
export const isHomes = (kind) => kind === 'town' || kind === 'street';
/** 街也是镇里：界面、指路、音乐只分“在镇里 / 在野外 / 在广场……” */
export const sceneOf = (id) => (id === 'street' ? 'town' : id);
