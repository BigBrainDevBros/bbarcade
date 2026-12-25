/* 镇有多大，走路就有多快（纯计算）。
   镇往西每长一条街，从东头走到西头就多一个镇那么远；腿不跟着快一点，住得远的人天天都在赶路。
   倍数 = 1 + 0.6 × (√(现在的面积 ÷ 原来 68×54 的面积) − 1)，最多 1.6：
     面积开根号就是“边长大了几倍”，0.6 = 跟上六成（全跟上的话，中心镇里就跑得太飘了）。
     没有街 1.00，一条街 1.25，两条 1.44，三条起 1.60。
   走路、跑鞋、自行车都乘同一个数，谁比谁快不变。只管这一个镇的中心和街：野外要打怪、采东西，路上、广场、屋里、别的镇都还是从前的速度。 */
export const PACE_MAX = 1.6;
const KEEP_UP = 0.6;

/** 修了 streets 条街的镇，走路是从前的几倍 */
export const townPace = (streets) => { const area = 1 + Math.max(0, streets | 0); return Math.min(PACE_MAX, 1 + KEEP_UP * (Math.sqrt(area) - 1)); };
/** 这个地方该几倍：kind、town 是 atlas.place() 里的；屋里没有地方，传空就行 */
export const paceAt = (p, streets) => (p && p.town === 'T1' && (p.kind === 'town' || p.kind === 'street') ? townPace(streets) : 1);
/** 从镇里走进野外（或者走回来）不是一下子变慢：半秒左右滑过去，跟帧数没关系 */
export const easePace = (now, want, dt) => { const k = now + (want - now) * (1 - Math.exp(-dt * 6)); return Math.abs(k - want) < 0.002 ? want : k; };
