/* 十个镇各长什么样（只有数，没有画、没有地图）。镇名和 content.js 的 TOWN_NAMES 一个次序；第 11 个镇起从头轮，样子一样、摆法换一套。
   画：tools/zv-looks-art/（python3 build.py）→ assets/looks/<k>.png + .json，走到哪个镇附近才去取。摆法：world/looks.js。
   ground：每种地面在这个镇是什么颜色（没写的不变）。画地皮时不换图，只在原来那张图上乘一个颜色，
           所以镇和镇、镇和路之间能一点一点地变过去，没有接缝。
   west：镇子西边那片走不进去的地方长什么（lake 大水面，marsh 芦苇荡，crag 石山，其余是这个镇自己的林子）。
   air：空气里飘的东西（world/air.js）。 */
export const LOOKS = [
  { id: 'willow', name: '柳溪', west: 'lake', air: 'willow', ground: { grass: '#97CB5C', forest: '#5E9A58', dirt: '#D9BE8C', sand: '#E3D9B0', water: '#84D3DC', paving: '#D9D8C8' } },
  { id: 'maple', name: '枫林', west: 'crag', air: 'maple', ground: { grass: '#CDB05A', forest: '#9A6B42', dirt: '#CF9F78', sand: '#DDBE94', water: '#7FC0DA', paving: '#D8C6B4' } },
  { id: 'stone', name: '石桥', west: 'wood', air: 'mote', ground: { grass: '#7DB48F', forest: '#4C8078', dirt: '#CDBBA0', sand: '#D3CFC2', water: '#7DBBD6', paving: '#C3CAD2' } },
  { id: 'apricot', name: '杏花', west: 'wood', air: 'apricot', ground: { grass: '#AFD27E', forest: '#6FA468', dirt: '#E6C3A4', sand: '#F1DCC4', water: '#9AD6EE', paving: '#EBD5CC' } },
  { id: 'mist', name: '青岚', west: 'crag', air: 'mist', ground: { grass: '#7ACBAE', forest: '#478C88', dirt: '#C4BEA4', sand: '#D2D8C8', water: '#90DADA', paving: '#C4D4D2' } },
  { id: 'egret', name: '白鹭', west: 'marsh', air: 'egret', ground: { grass: '#B0BC6C', forest: '#74884E', dirt: '#D6BE8E', sand: '#D9C890', water: '#86C2C0', paving: '#D8CFB4' } },
  { id: 'bamboo', name: '竹山', west: 'wood', air: 'bamboo', ground: { grass: '#74B34E', forest: '#4E8A3E', dirt: '#C6AC74', sand: '#D4CB9C', water: '#7CC8B4', paving: '#C2C8AE' } },
  { id: 'peach', name: '桃源', west: 'wood', air: 'peach', ground: { grass: '#BECB5E', forest: '#86994A', dirt: '#DDA886', sand: '#ECCDB0', water: '#86D2D0', paving: '#E8CDBE' } },
  { id: 'lake', name: '云水', west: 'lake', air: 'lake', ground: { grass: '#72C6A0', forest: '#3F8C86', dirt: '#E2D3AE', sand: '#F0E6C8', water: '#6CB2E8', paving: '#D4DDE6' } },
  { id: 'pine', name: '松风', west: 'wood', air: 'pine', ground: { grass: '#9CB062', forest: '#5E7E52', dirt: '#C4A06C', sand: '#DCC698', water: '#7FB8D8', paving: '#D0C4AE' } },
];
/** 第 n 个镇是哪一种样子：0..9 */
export const lookNo = (n) => ((Math.max(1, n | 0) - 1) % LOOKS.length + LOOKS.length) % LOOKS.length;
