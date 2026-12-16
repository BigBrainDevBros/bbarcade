/* 《长明》接上 bbarcade 账号后多出来的那一层。加载顺序：… cloud-bb.js → net.js → net-bb.js → ui.js …
   net.js 本身只改一行（有 BB.cloud 就用它，没有才用 Claude 页面的服务），其余逻辑不动；
   这里补上有了“登录 / 退出”之后才需要的事：
   - 登录状态一变就重新认人、重新取云端存档（一次只跑一遍，不会互相打架）
   - 记住这台设备上的存档是谁的：游客的进度在登录时并进账号；换了别的账号登录，不会把上一个人的进度带过去
   - 主动退出时先把最新进度交给云端，再清掉这台设备上的那一份
   - 艺名没填时，用账号的用户名
   不在 bbarcade 上（没有 BB.cloud）时，这个文件什么也不做。 */
(function (root) {
  'use strict';
  const CM = root.CM, N = CM && CM.net, BB = root.BB, A = BB && BB.auth;
  if (!N || !A || !BB.cloud) return;
  const store = CM.store;
  N.backend = 'bb';
  N.account = A;

  const timeout = (p, ms) => new Promise((res, rej) => { const t = setTimeout(() => rej(new Error('timeout')), ms); Promise.resolve(p).then(v => { clearTimeout(t); res(v); }, e => { clearTimeout(t); rej(e); }); });
  const path = (uid, name) => 'data/users/' + uid + '/' + name;

  N.displayName = () => N.profile.name || N.cleanName(A.name) || '无名氏';

  /* 这台设备上的存档归谁：没记 = 游客的。返回 true 表示“游客的进度刚并进这个账号”。 */
  const blank = p => !p || (!p.name && !p.runs && !p.best && !p.daily);
  function settleOwner(uid) {
    const owner = store.get('owner');
    if (!uid) {
      /* 在别处退出了（比如在首页）：这个账号留在这台设备上的进度先收起来，游客从头开始；
         同一个账号再登录时放回去，免得没来得及存上云端的那部分丢了。 */
      if (owner) { store.set('stash', { owner: owner, profile: store.get('profile'), run: store.get('run') }); store.del('profile'); store.del('run'); store.del('owner'); }
      return false;
    }
    if (owner && owner !== uid) { store.del('profile'); store.del('run'); }
    const st = store.get('stash');
    if (st) {
      if (!owner && st.owner === uid) {
        if (st.profile && blank(store.get('profile'))) store.set('profile', st.profile);
        if (st.run && !store.get('run')) store.set('run', st.run);
      }
      store.del('stash');
    }
    store.set('owner', uid);
    return !owner;
  }
  const boardData = () => { const p = N.profile; return { name: N.displayName(), sigil: p.sigil, best: p.best, bestFloor: p.bestFloor, bestWon: p.bestWon, wins: p.wins, runs: p.runs, daily: p.daily, at: Date.now() }; };

  const init0 = N.init;
  let chain = Promise.resolve(), lastUid, lastTry = 0;
  N.init = () => (chain = chain.then(async () => {
    await A.ready;
    const uid = A.user ? A.user.id : null;
    N.uid = null; N.user = null; N.cloudRead = false; N.cloudRun = null; N.status = 'wait';
    const merged = settleOwner(uid);
    lastUid = uid; lastTry = Date.now();
    await init0();
    if (uid && merged && N.canCloud()) {
      /* 游客时攒下的戏牌和成绩，交给账号 */
      const p = N.profile;
      if (p.name || p.runs || p.best) N.saveProfile();
      if (p.best > 0 || p.daily) N.db.doc('board/' + uid).set(boardData()).catch(() => {});
    }
  }).catch(e => { if (root.console) root.console.error(e); }));
  N.settled = () => chain;

  A.on(() => { if ((A.user ? A.user.id : null) !== lastUid) N.init(); });

  /* 登录了却没连上云端（断网、写入失败）：网络回来或切回这一页时再试，最多半分钟一次 */
  const retry = () => { if (A.user && N.status !== 'cloud' && N.status !== 'wait' && Date.now() - lastTry > 30000) N.init(); };
  if (root.addEventListener) root.addEventListener('online', retry);
  if (root.document && root.document.addEventListener) root.document.addEventListener('visibilitychange', () => { if (!root.document.hidden) retry(); });

  N.signIn = async (name, pass) => { const r = await A.signIn(name, pass); if (r.ok) await chain; return r; };
  N.signUp = async (name, pass) => { const r = await A.signUp(name, pass); if (r.ok) await chain; return r; };
  /* 退出。先把最新进度交给云端；交不上去时不退出，返回 { ok:false, unsynced:true }，
     由界面问玩家要不要照样退出（force = true：照样退出，这台设备上没存上去的进度就不要了）。 */
  N.signOut = async force => {
    await chain;
    const uid = A.user ? A.user.id : null;
    if (uid) {
      let synced = false;
      if (N.canCloud()) {
        try {
          const l = store.get('run'), c = N.cloudRun && N.cloudRun.run;
          const jobs = [N.db.doc(path(uid, 'profile')).set(Object.assign({}, N.profile))];
          if (l && !l.over && l.mode !== 'race' && (!c || (l.savedAt || 0) >= (c.savedAt || 0))) jobs.push(N.db.doc(path(uid, 'run')).set({ json: JSON.stringify(l), at: Date.now() }));
          await timeout(Promise.all(jobs), 8000);
          synced = true;
        } catch (e) { synced = false; }
      }
      if (!synced && !force) return { ok: false, unsynced: true };
    }
    if (N.race) { try { await N.raceLeave(); } catch (e) { /* 已经断了 */ } }
    store.del('profile'); store.del('run'); store.del('owner'); store.del('stash');
    await A.signOut();
    await chain;
    if (lastUid !== null) await N.init();
    return { ok: true };
  };
})(typeof window !== 'undefined' ? window : globalThis);
