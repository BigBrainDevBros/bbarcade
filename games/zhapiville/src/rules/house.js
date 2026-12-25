/* 家：17×9 的房间里摆家具。最上一排是墙（挂画、窗帘只能挂那儿，别的家具不能放那儿），柱子、壁炉那几列挂不了；
   门在下边正中，不能挡；右下角是宠物角，留给小动物。 */
import { HOME, FURNITURE, HOME_START, ITEMS } from '../data/content.js';
import { deny, count, give, take, has } from './core.js';

const MAX_ITEMS = 60;

export function defaultHome() { return { items: HOME_START.map((i) => ({ ...i })) }; }

/** 这件家具放在 (x, y) 行不行（skip = 正在挪的那一件的下标）。返回出错 code 或 '' */
export function placeError(items, id, x, y, skip = -1) {
  if (!has(FURNITURE, id)) return 'not_furniture';
  const f = FURNITURE[id];
  if (!Number.isInteger(x) || !Number.isInteger(y) || x < 0 || y < 0 || x + f.w > HOME.w || y + f.h > HOME.h) return 'bad_spot_home';
  if (f.wall ? y !== 0 : y < 1) return 'bad_spot_home';
  if (f.wall && HOME.nohang.some((c) => c >= x && c < x + f.w)) return 'bad_spot_home';
  const k = HOME.keep;
  if (!f.wall && x < k.x + k.w && k.x < x + f.w && y < k.y + k.h && k.y < y + f.h) return 'pet_corner';
  // 门口那格谁都不能占
  if (!f.wall && HOME.door.x >= x && HOME.door.x < x + f.w && HOME.door.y >= y && HOME.door.y < y + f.h) return 'bad_spot_home';
  for (let i = 0; i < items.length; i++) {
    if (i === skip) continue;
    const o = items[i], g = FURNITURE[o.id];
    if (!g) continue;
    // 地毯只和地毯冲突；挂墙的只和挂墙的冲突；别的家具之间互相冲突
    const kindA = f.flat ? 'flat' : f.wall ? 'wall' : 'solid', kindB = g.flat ? 'flat' : g.wall ? 'wall' : 'solid';
    if (kindA !== kindB) continue;
    if (x < o.x + g.w && o.x < x + f.w && y < o.y + g.h && o.y < y + f.h) return 'bad_spot_home';
  }
  return '';
}

function items(st) {
  if (!st.home || !Array.isArray(st.home.items)) st.home = defaultHome();
  return st.home.items;
}

export function homePlace(st, a, now, ev) {
  const id = a.id;
  if (typeof id !== 'string' || !has(ITEMS, id)) deny('bad_item');
  if (!has(FURNITURE, id)) deny('not_furniture');
  if (count(st, id) < 1) deny('not_enough');
  const list = items(st);
  if (list.length >= MAX_ITEMS) deny('home_full');
  const e = placeError(list, id, a.x, a.y);
  if (e) deny(e);
  take(st, id, 1, ev);
  list.push({ id, x: a.x, y: a.y });
  ev.push({ type: 'home', what: 'place', id, x: a.x, y: a.y, i: list.length - 1 });
}

export function homeMove(st, a, now, ev) {
  const list = items(st);
  if (!Number.isInteger(a.i) || a.i < 0 || a.i >= list.length) deny('bad_index');
  const it = list[a.i];
  const e = placeError(list, it.id, a.x, a.y, a.i);
  if (e) deny(e);
  list[a.i] = { id: it.id, x: a.x, y: a.y };
  ev.push({ type: 'home', what: 'move', id: it.id, x: a.x, y: a.y, i: a.i });
}

export function homeTake(st, a, now, ev) {
  const list = items(st);
  if (!Number.isInteger(a.i) || a.i < 0 || a.i >= list.length) deny('bad_index');
  const it = list[a.i];
  if (FURNITURE[it.id] && FURNITURE[it.id].fixed) deny('fixed');
  give(st, it.id, 1, ev);
  list.splice(a.i, 1);
  ev.push({ type: 'home', what: 'take', id: it.id, i: a.i });
}
