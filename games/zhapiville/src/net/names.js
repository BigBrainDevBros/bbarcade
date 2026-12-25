/* 名字合不合规矩：词表在数据库里（supabase/zhapiville-names.sql），这里只去问一声行不行，页面里没有词表。
   问不到（断网、库里还没有那个函数）就先放行：别人看到的名字由数据库把关，不合规的在库里会变成“新邻居”。

   别人的名字也一律以库里的为准：实时频道里报的那个是各人浏览器自己说的，谁都能改。 */
export const PLACEHOLDER = '新邻居';                                  // 库里给不合规的名字垫上的，自己不能起这个
export const BAD_NAME = { code: 'bad_name', msg: '这个名字不能用，换一个吧' };
const ASK_MS = 4000;                                                  // 最多等多久
const AGAIN_MS = 12000;                                               // 和本人说的对不上时，多久以后再看一次（刚改的名字要过几秒才交到库里）
const NOBODY = '邻居';
const LODGER_MS = 20000;                                              // 库里还没有他（新人，教学没做完）：隔一会儿再看，领到房子名字就出来了

/** → true 能用 / false 不能用 / null 没问到 */
export function askName(db, name) {
  const n = String(name || '');
  if (!n) return Promise.resolve(true);
  if (n === PLACEHOLDER) return Promise.resolve(false);
  return new Promise((resolve) => {
    const t = setTimeout(() => resolve(null), ASK_MS);
    const end = (v) => { clearTimeout(t); resolve(v); };
    try { db.rpc('cz_name_ok', { p_name: n }).then((r) => end(r && !r.error && typeof r.data === 'boolean' ? r.data : null), () => end(null)); } catch (e) { end(null); }
  });
}

/**
 * 眼前这些人叫什么。people(uids) 去库里取；onNames() 有名字变了。
 *   sync([[uid, 他自己说的名字]])  现在都有谁；没见过的、说的和上次不一样的，去库里看
 *   get(uid)                       库里的名字，还没取到就是“邻居”
 */
export function peerNames(people, onNames) {
  const known = new Map();            // uid → { name, said, late: 到这个时候再看一次，0 是不用 }
  let here = new Map(), busy = false, timer = null, dead = false;
  const later = () => { if (timer || dead) return; timer = setTimeout(() => { timer = null; look(); }, AGAIN_MS + 50); if (typeof timer.unref === 'function') timer.unref(); };
  const stale = () => [...here].filter(([id, said]) => { const k = known.get(id); return !k || k.said !== said || (k.late && Date.now() >= k.late); }).map(([id]) => id);
  async function look() {
    if (busy || dead) return;
    const ids = stale().slice(0, 60);
    if (!ids.length) { if ([...here.keys()].some((id) => known.has(id) && known.get(id).late)) later(); return; }
    const asked = new Map(ids.map((id) => [id, here.get(id)]));
    busy = true;
    let rows = null;
    try { rows = await people(ids); } catch (e) { rows = null; }
    busy = false;
    if (dead) return;
    if (!rows) { later(); return; }
    if (known.size > 400) known.clear();
    const got = new Map(rows.map((r) => [r.uid, r.name]));
    let changed = false;
    for (const id of ids) {
      const old = known.get(id), said = asked.get(id), name = got.get(id) || NOBODY;
      const late = !got.has(id) ? Date.now() + LODGER_MS : name !== said && !(old && old.said === said && old.late) ? Date.now() + AGAIN_MS : 0;   // 对不上：过一会儿再看一次，只多看这一次
      if (!old || old.name !== name) changed = true;
      known.set(id, { name, said, late });
    }
    if (changed) onNames();
    look();                           // 等回话的当口又来了人就接着问；没有就看看要不要定个时候再看
  }
  return {
    get: (id) => (known.has(id) ? known.get(id).name : NOBODY),
    sync(list) { here = new Map(list); if ([...here].some(([id, said]) => !known.has(id) || known.get(id).said !== said)) look(); },
    stop() { dead = true; if (timer) clearTimeout(timer); timer = null; },
  };
}
