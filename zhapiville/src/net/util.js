/* 后端两种模式共用的小零件：事件、存储、错误。 */

/** 极简事件中心：on 返回取消函数；某个监听器抛错不影响别的 */
export function emitter() {
  const subs = new Map();
  return {
    on(evt, fn) {
      if (!subs.has(evt)) subs.set(evt, new Set());
      subs.get(evt).add(fn);
      return () => subs.get(evt) && subs.get(evt).delete(fn);
    },
    emit(evt, data) {
      const set = subs.get(evt);
      if (!set) return;
      for (const fn of Array.from(set)) {
        try { fn(data); } catch (e) { if (typeof console !== 'undefined') console.error('[town] 监听器出错', evt, e); }
      }
    },
  };
}

/** 存储：优先 localStorage；隐私模式下 localStorage 不可用或写入会抛错，就退回内存（这一局能玩，只是不留档） */
export function makeStore(storage) {
  const mem = new Map();
  // storage：不传 = 自动找 localStorage；传 null = 只用内存；传对象 = 用它（测试用）
  let ls = null;
  try {
    // 隐私模式下光是读 localStorage 这个属性都可能抛错
    ls = storage !== undefined ? storage : (typeof localStorage !== 'undefined' ? localStorage : null);
    if (ls) { const k = '__town_probe__'; ls.setItem(k, '1'); ls.removeItem(k); }
  } catch (e) { ls = null; }
  const store = {
    persistent: !!ls,
    get(key) {
      let raw = null;
      if (ls) { try { raw = ls.getItem(key); } catch (e) { raw = null; } }
      if (raw == null && mem.has(key)) raw = mem.get(key);
      if (raw == null) return null;
      try { return JSON.parse(raw); } catch (e) { return null; }
    },
    set(key, val) {
      const raw = JSON.stringify(val);
      mem.set(key, raw);
      if (ls) {
        try { ls.setItem(key, raw); } catch (e) { store.persistent = false; } // 存满了或被禁：内存里还有
      }
    },
    del(key) {
      mem.delete(key);
      if (ls) { try { ls.removeItem(key); } catch (e) { /* 不管 */ } }
    },
  };
  return store;
}

export const err = (code, msg) => ({ ok: false, error: { code, msg } });

export const NET_MSG = {
  offline: '连不上服务器，稍后再试',
  own_listing: '这是你自己挂的',
  no_listing: '这单已经没了',
  sold_out: '剩下的不够了',
  too_many_listings: '最多同时挂 10 单',
  bad_price: '价格不对',
  conflict: '数据不同步，已经刷新',
  not_signed_in: '先登录',
  no_auth: '账号服务没加载出来',
  server: '服务器出错了，再试一次',
  no_key: '先领到房子再来',
};

/** 单价上下限（交易行） */
export const PRICE_MAX = 999999;
export const MAX_LISTINGS = 10;
export const PAGE_SIZE = 20;
