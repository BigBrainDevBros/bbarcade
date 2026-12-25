/* 门牌怎么排：一共有哪些房子、每一户在哪张地图上。
   中心镇 10 户（0..9，和从前一模一样）；再往后住进往西长出来的街，一条街 STREET_HOMES 户。住满一条就再长一条，所以镇永远住得下。
   样子：第 1 条街是枫林，往后按 LOOKS 的次序轮，跳过中心镇自己的柳溪。 */
import { LOOKS } from './looks.js';

export const CENTER_HOMES = 10;
export const STREET_HOMES = 12;
export const STREET_MAX = 20;
export const MAX_HOMES = CENTER_HOMES + STREET_HOMES * STREET_MAX;
/** 第几户 → 第几条街（0 是中心镇） */
export const streetOf = (slot) => (slot < CENTER_HOMES ? 0 : 1 + Math.floor((slot - CENTER_HOMES) / STREET_HOMES));
/** 第几条街长什么样（LOOKS 的下标） */
export const streetLook = (s) => 1 + ((s - 1) % (LOOKS.length - 1) + LOOKS.length - 1) % (LOOKS.length - 1);
