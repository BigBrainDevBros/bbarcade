/* 院子：每家自己挑的栅栏和院门。只有数：画和挡路在 world/yard.js。
   存在自己那一行的 plot 里（plot.yard = { fence, shut }），所以只有自己改得了自己家的；老页面不认识 plot.yard，会当没看见。
   shut：院门关上。关上以后别人走不进来，自己照常走；人在院子里的时候关上了，一样走得出去。 */
export const FENCES = [
  { id: 'wood', name: '木栅栏' }, { id: 'picket', name: '白栅栏' }, { id: 'hedge', name: '树篱' }, { id: 'stone', name: '矮石墙' },
  { id: 'bamboo', name: '竹篱' }, { id: 'iron', name: '铁艺' },
];
export const defaultYard = () => ({ fence: 'wood', shut: false });
export function cleanYard(y) { const d = defaultYard(); if (!y || typeof y !== 'object') return d; return { fence: FENCES.some((f) => f.id === y.fence) ? y.fence : d.fence, shut: y.shut === true }; }
