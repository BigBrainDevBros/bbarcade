/* 《长明》接上 bbarcade 账号后多出来的那一层。加载顺序：… cloud-bb.js → net.js → net-bb.js → ui.js …
   net.js 本身只改一行（有 BB.cloud 就用它，没有才用 Claude 页面的服务），其余逻辑不动；
   这里补上有了“登录 / 退出”之后才需要的事：
   - 登录状态一变就重新认人、重新取云端存档（一次只跑一遍，不会互相打架）
   - 必须登录才能玩（见 gate.js）。以前没登录时留在这台设备上的进度，登录或注册时并进账号，云端收下了才算数
   - 记住这台设备上的存档是谁的：换了别的账号登录，不会把上一个人的进度带过去，也不会把它弄丢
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

  /* ---------- 两台设备轮着玩 ----------
     cloud-bb.js 写存档前发现别的设备写过，会先来这里问一声。没演完的一局用 mark() 认：id 是哪一局，sig 是演到了哪儿。 */
  const cloud = BB.cloud, parse = j => { try { return j ? JSON.parse(j) : null; } catch (e) { return null; } };
  const ahead = (a, b) => ((a.floor || 0) - (b.floor || 0)) || ((a.path || []).length - (b.path || []).length) || ((a.ms || 0) - (b.ms || 0));
  /* 云端合好的戏牌：这台在等回信的时候可能又多演了一局，再并一次 */
  cloud.onProfile = (sent, merged) => { N.profile = cloud.merge(sent, N.profile, merged); store.set('profile', N.profile); };
  cloud.onRun = (mineJson, theirsJson, was) => {
    const mine = mineJson ? cloud.mark(mineJson) : null, run = parse(theirsJson), theirs = okRun(run) ? cloud.mark(theirsJson) : null;
    if (!mine) return !theirs || (was && was.id === theirs.id) ? 'write' : 'keep';      /* 这台演完了：别的设备新开的那一局不动 */
    const idle = !!was && was.sig === mine.sig;                                          /* 这台没往下演过 */
    if (!theirs) { if (idle && was.id === mine.id) { ask({ ended: true }); return 'keep'; } return 'write'; }
    if (theirs.sig === mine.sig) return 'write';
    if (theirs.id === mine.id && !idle && ahead(parse(mineJson), run) >= 0) return 'write';
    ask({ guest: parse(mineJson), account: run, idle });
    return 'keep';
  };
  /* 演到一半发现别的设备也演过：交给 gate.js 停下来（N.onFork）。没接 gate.js 就先不写云端，下次进门再问 */
  let asking = false;
  function ask(c) { if (asking || !N.onFork) return; asking = true; setTimeout(() => N.onFork(c), 0); }
  /* 'here'：接着这台的，云端换成它；'there'：接着别处的，刷新以后从那儿演。没挑的那局收在 cm.run.other */
  N.pickRun = (c, which) => {
    asking = false;
    if (which === 'here') { store.set('run.other', c.account); cloud.mine(); N.saveRun(store.get('run') || c.guest); return; }
    if (c.ended) { store.del('run'); return; }
    if (!c.idle) store.set('run.other', store.get('run') || c.guest);
    store.set('run', c.account);
  };
  /* 进门时：这台上次留下的（l、base）和云端现在的（row）对一对 */
  function reconcile(uid, l, base) {
    const row = cloud.row(), b = base && base.uid === uid ? base : null;
    if (!row) return;
    if (b && l.profile && row.profile && Object.keys(row.profile).length) {
      const m = cloud.merge(cloud.landed(b, row) ? row.profile : b.profile, l.profile, row.profile);
      N.profile = Object.assign({}, N.profile, m); store.set('profile', N.profile);
      if (['runs', 'wins', 'best', 'name', 'sigil'].some(k => m[k] !== row.profile[k])) store.set('behind', 1);
    }
    const run = store.get('run'), theirs = parse(row.run);
    if (!okRun(run) || (b && (b.runAt === (Number(row.run_at) || 0) || cloud.landed(b, row, true)))) return;              /* 别的设备没写过：照旧，谁新用谁 */
    if (root.CM.G && root.CM.G.run && !root.CM.G.run.over) { cloud.hold(b, row); return; }  /* 正演着：下次存的时候再对（见 onRun） */
    const mine = cloud.mark(JSON.stringify(run)), same = b && b.run && b.run.id === mine.id;
    if (!okRun(theirs)) { if (same && !row.run) store.del('run'); return; }               /* 这一局在别的设备上演完了 */
    const t = cloud.mark(row.run);
    if (t.id === mine.id) { if (b && (b.run && b.run.sig === mine.sig || ahead(theirs, run) > 0)) store.set('run', theirs); return; }
    if (same) { store.set('run.other', run); store.set('run', theirs); return; }          /* 这台的旧局早收场了，别的设备开了新的 */
    if (store.get('guest')) return;
    N.runChoice = { guest: run, account: theirs, fork: true };
    cloud.hold(b, row);
  }

  N.displayName = () => N.profile.name || N.cleanName(A.name) || '无名氏';

  /* ---------- 这台设备上的存档归谁 ----------
     cm.owner   现在这份 cm.profile / cm.run 是哪个账号的；没记 = 以前没登录时留下的（游客的）
     cm.guest   等着并进账号的游客进度 { profile, run }：云端确实收下了才删，中间断网、关页都不会丢
     cm.stashes 每个账号一份“收起来的进度”：在别处退出、或者换了账号时放进来，同一个账号再登录时放回去 */
  const blank = p => !p || (!p.name && !p.runs && !p.best && !p.daily);
  const okRun = r => !!r && (r.v === 1 || r.v === 2) && Array.isArray(r.deck) && !r.over && r.mode !== 'race';
  const later = (a, b) => (!okRun(a) ? (okRun(b) ? b : null) : !okRun(b) ? a : (b.savedAt || 0) > (a.savedAt || 0) ? b : a);
  const int = (x, hi) => { x = Math.round(Number(x)); return isFinite(x) ? Math.max(0, Math.min(hi, x)) : 0; };
  const newerDaily = (a, b) => [a, b].filter(Boolean).sort((x, y) => (String(y.day) + String(y.score).padStart(6, '0')).localeCompare(String(x.day) + String(x.score).padStart(6, '0')))[0] || null;
  /* 游客的戏牌加到账号的戏牌上：局数和胜场相加，最高分取高的那个，艺名和印记以账号的为先 */
  function addProfile(p, g) {
    const m = Object.assign({}, p), fresh = blank(p);
    m.runs = int(p.runs + int(g.runs, 1e6), 1e6); m.wins = int(p.wins + int(g.wins, 1e6), 1e6);
    if (int(g.best, 99999) > p.best) { m.best = int(g.best, 99999); m.bestFloor = int(g.bestFloor, 99); m.bestWon = g.bestWon ? 1 : 0; }
    m.daily = newerDaily(p.daily, g.daily);
    if (!m.name) m.name = N.cleanName(g.name);
    if (fresh && N.SIGILS.indexOf(g.sigil) >= 0) m.sigil = g.sigil;
    m.at = Date.now();
    return m;
  }

  function stashes() {
    const all = store.get('stashes') || {}, old = store.get('stash'); /* 旧版只记得住一份 */
    if (old) { if (old.owner && !all[old.owner]) all[old.owner] = { profile: old.profile, run: old.run, at: Date.now() }; store.set('stashes', all); store.del('stash'); }
    return all;
  }
  function putStash(uid, one) {
    const all = stashes();
    if (one) all[uid] = one; else delete all[uid];
    const ids = Object.keys(all).sort((a, b) => (all[b].at || 0) - (all[a].at || 0));
    ids.slice(6).forEach(k => delete all[k]);
    if (ids.length) store.set('stashes', all); else store.del('stashes');
  }
  function settleOwner(uid) {
    const owner = store.get('owner');
    if (owner && owner !== uid) {
      putStash(owner, { profile: store.get('profile'), run: store.get('run'), base: store.get('base'), at: Date.now() });
      store.del('profile'); store.del('run'); store.del('owner');
    }
    if (!uid || owner === uid) return;
    if (!owner) {
      const p = store.get('profile'), r = store.get('run'), g = store.get('guest') || {};
      if (!blank(p) || okRun(r)) store.set('guest', { profile: blank(p) ? g.profile || null : blank(g.profile) ? p : addProfile(p, g.profile), run: later(r, g.run) });
      store.del('profile'); store.del('run');
    }
    const st = stashes()[uid];
    if (st) { if (st.profile) store.set('profile', st.profile); if (okRun(st.run)) store.set('run', st.run); if (st.base) store.set('base', st.base); store.set('behind', 1); putStash(uid, null); }
    store.set('owner', uid);
  }
  /* 这台设备上有没有还没并进账号的进度：登录页用它告诉玩家“这些会一起带进去” → { best, runs, run } 或 null */
  N.guestProgress = () => {
    const g = store.get('guest') || {}, mine = store.get('owner') ? {} : { profile: store.get('profile'), run: store.get('run') };
    const p = [g.profile, mine.profile].filter(x => !blank(x)), run = later(g.run, mine.run);
    if (!p.length && !run) return null;
    return { best: Math.max(0, ...p.map(x => int(x.best, 99999))), runs: p.reduce((a, x) => a + int(x.runs, 1e6), 0), run };
  };
  const boardData = () => { const p = N.profile; return { name: N.displayName(), sigil: p.sigil, best: p.best, bestFloor: p.bestFloor, bestWon: p.bestWon, wins: p.wins, runs: p.runs, daily: p.daily, at: Date.now() }; };

  /* 两边都有没演完的一局时，这里放着 { guest, account }，等玩家选一局；选之前两局都留着 */
  N.runChoice = null;
  function adopt(run) { run.savedAt = Date.now(); store.set('run', run); N.cloudRun = null; N.saveRun(run); }
  N.chooseRun = which => {
    const c = N.runChoice; if (!c) return;
    N.runChoice = null;
    if (c.fork) { if (which === 'guest') { store.set('run.other', c.account); cloud.mine(); } else { store.set('run.other', c.guest); store.set('run', c.account); cloud.mine(); } }
    if (which === 'guest') adopt(c.guest);
    store.del('guest');
  };
  /* 云端存档取到以后，把游客的进度并进来。云端没收下就抛错，cm.guest 原样留着，下次再并 */
  async function absorb(uid) {
    const g = store.get('guest'); if (!g) return;
    if (!blank(g.profile)) {
      const m = addProfile(N.profile, g.profile);
      await timeout(N.db.doc(path(uid, 'profile')).set(Object.assign({}, m)), 10000);
      N.profile = m; store.set('profile', m);
      g.profile = null; store.set('guest', g);
      if (m.best > 0 || m.daily) N.db.doc('board/' + uid).set(boardData()).catch(() => {});
    }
    const mine = later(store.get('run'), N.cloudRun && N.cloudRun.run);
    if (okRun(g.run) && mine) { N.runChoice = { guest: g.run, account: mine }; return; }
    if (okRun(g.run)) adopt(g.run);
    store.del('guest');
  }

  const init0 = N.init;
  let chain = Promise.resolve(), lastUid, lastTry = 0;
  N.init = () => (N.begun = true, chain = chain.then(async () => {
    await A.ready;
    const uid = A.user ? A.user.id : null;
    N.uid = null; N.user = null; N.cloudRead = false; N.cloudRun = null; N.runChoice = null; N.status = 'wait';
    settleOwner(uid);
    lastUid = uid; lastTry = Date.now();
    const l = { profile: store.get('profile') }, base = store.get('base');
    await init0();
    if (!uid || !N.canCloud()) return;
    try {
      reconcile(uid, l, base);
      await absorb(uid);
      /* 上次断网时没写上去的，现在补上 */
      if (store.get('behind')) {
        const l = store.get('run'), c = N.cloudRun && N.cloudRun.run;
        await timeout(N.db.doc(path(uid, 'profile')).set(Object.assign({}, N.profile)), 10000);
        if (N.profile.best > 0 || N.profile.daily) N.db.doc('board/' + uid).set(boardData()).catch(() => {});
        if (okRun(l) && !N.runChoice && later(c, l) === l) N.saveRun(l);
        store.del('behind');
      }
    } catch (e) { N.status = 'local'; }
  }).catch(e => { if (root.console) root.console.error(e); }));
  N.settled = () => chain;
  N.on(() => { if (A.user && N.status === 'readonly') store.set('behind', 1); });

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
    N.leaving = true; /* 登录页那边看到这个，就不再把手上这一局存回这台设备 */
    store.del('profile'); store.del('run'); store.del('owner'); store.del('behind');
    await A.signOut();
    await chain;
    if (lastUid !== null) await N.init();
    return { ok: true };
  };
})(typeof window !== 'undefined' ? window : globalThis);
