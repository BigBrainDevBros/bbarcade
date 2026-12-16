/* 《长明》的账号与联机。
   账号 = 打开这页的 Claude 登录身份：戏牌、云存档、榜都记在这个身份下。
   平台不给写权限时（比如只读访客），一切退回本机存档，页面照常能玩。 */
(function (root) {
  const CM = (root.CM = root.CM || {});

  /* ---------- 本机存档 ---------- */
  const mem = {};
  CM.store = {
    get(k) { try { const v = root.localStorage.getItem('cm.' + k); if (v != null) return JSON.parse(v); } catch (e) { /* 用内存里的 */ } return k in mem ? mem[k] : null; },
    set(k, v) { mem[k] = v; try { root.localStorage.setItem('cm.' + k, JSON.stringify(v)); } catch (e) { /* 存不了就只留内存 */ } },
    del(k) { delete mem[k]; try { root.localStorage.removeItem('cm.' + k); } catch (e) { /* 同上 */ } },
  };

  const N = (CM.net = {
    status: 'wait',      // wait 连接中 / cloud 云端可读写 / readonly 认得出你但不能写 / local 只有本机
    uid: null, db: null, room: null, user: null, cloudRead: false, cloudRun: null, roomErr: null,
    profile: null, race: null,
  });
  const subs = [];
  N.on = fn => { subs.push(fn); return () => { const i = subs.indexOf(fn); if (i >= 0) subs.splice(i, 1); }; };
  const emit = (type, data) => subs.slice().forEach(fn => { try { fn(type || 'net', data); } catch (e) { console.error(e); } });

  const SIGILS = ['影', '灯', '丝', '刀', '袖', '锣', '面', '火'];
  N.SIGILS = SIGILS;
  const defProfile = () => ({ name: '', sigil: '影', runs: 0, wins: 0, best: 0, bestFloor: 0, bestWon: 0, daily: null, at: 0 });
  const cleanName = s => String(s == null ? '' : s).replace(/[\u0000-\u001f\u007f<>]/g, '').trim().slice(0, 12);
  const cleanSigil = s => (SIGILS.indexOf(s) >= 0 ? s : '影');
  const num = (x, lo, hi) => { x = Number(x); return Number.isFinite(x) ? Math.max(lo, Math.min(hi, Math.round(x))) : lo; };
  const cleanDaily = d => (d && typeof d === 'object' && /^\d{8}$/.test(String(d.day)) ? { day: String(d.day), score: num(d.score, 0, 99999), floor: num(d.floor, 0, 99), won: d.won ? 1 : 0 } : null);
  const cleanProfile = p => {
    const o = defProfile(); if (!p || typeof p !== 'object') return o;
    o.name = cleanName(p.name); o.sigil = cleanSigil(p.sigil);
    o.runs = num(p.runs, 0, 1e6); o.wins = num(p.wins, 0, 1e6); o.best = num(p.best, 0, 99999); o.bestFloor = num(p.bestFloor, 0, 99); o.bestWon = p.bestWon ? 1 : 0;
    o.daily = cleanDaily(p.daily); o.at = num(p.at, 0, 9e15);
    return o;
  };
  N.cleanName = cleanName;
  N.profile = cleanProfile(CM.store.get('profile'));
  N.displayName = () => N.profile.name || '无名氏';
  N.today = () => { const d = new Date(); return '' + d.getFullYear() + String(d.getMonth() + 1).padStart(2, '0') + String(d.getDate()).padStart(2, '0'); };

  const timeout = (p, ms) => new Promise((res, rej) => { const t = setTimeout(() => rej(new Error('timeout')), ms); p.then(v => { clearTimeout(t); res(v); }, e => { clearTimeout(t); rej(e); }); });
  const P = name => 'data/users/' + N.uid + '/' + name;

  /* 同一份文档一次只写一笔；写的过程中又有新内容，就只留最新的那份 */
  const queues = {};
  function put(path, data) {
    const q = queues[path] || (queues[path] = { busy: false, next: null });
    q.next = data; if (q.busy) return;
    q.busy = true;
    (async () => {
      while (q.next) {
        const d = q.next; q.next = null;
        try { await N.db.doc(path).set(d); }
        catch (e) { if (N.status === 'cloud') { N.status = 'readonly'; emit(); } q.next = null; }
      }
      q.busy = false;
    })();
  }
  N.canCloud = () => N.status === 'cloud' && N.cloudRead && !!N.db && !!N.uid;

  N.init = async () => {
    N.profile = cleanProfile(CM.store.get('profile'));
    const cl = (root.BB && root.BB.cloud) || root.claude;
    if (!cl || typeof cl.use !== 'function') { N.status = 'local'; emit(); return; }
    cl.use('room').then(r => { N.room = r || null; emit(); }, () => {});
    let user = null, db = null;
    try { [user, db] = await Promise.all([cl.use('user'), cl.use('db')]); } catch (e) { /* 当作没有 */ }
    N.user = user; N.db = db;
    if (!user || !db) { N.status = 'local'; emit(); return; }
    try { N.uid = await user.id(); } catch (e) { N.uid = null; }
    if (!N.uid || !/^[A-Za-z0-9_.~:@+-]{1,200}$/.test(N.uid)) { N.uid = null; N.status = 'local'; emit(); return; }
    let canWrite = null;
    try { canWrite = await user.can('data.write'); } catch (e) { /* 没说就当不知道 */ }
    try {
      const [ps, rs] = await timeout(Promise.all([db.doc(P('profile')).get(), db.doc(P('run')).get()]), 10000);
      N.cloudRead = !(ps.metadata && ps.metadata.fromCache);
      if (ps.exists) {
        const c = cleanProfile(ps.data()), l = N.profile;
        const m = c.at >= l.at ? Object.assign({}, c) : Object.assign({}, l);
        m.runs = Math.max(c.runs, l.runs); m.wins = Math.max(c.wins, l.wins);
        if (c.best > l.best) { m.best = c.best; m.bestFloor = c.bestFloor; m.bestWon = c.bestWon; } else { m.best = l.best; m.bestFloor = l.bestFloor; m.bestWon = l.bestWon; }
        m.daily = [c.daily, l.daily].filter(Boolean).sort((a, b) => (b.day + String(b.score).padStart(6, '0')).localeCompare(a.day + String(a.score).padStart(6, '0')))[0] || null;
        N.profile = m; CM.store.set('profile', m);
      }
      if (rs.exists) { const d = rs.data(); if (d && typeof d.json === 'string' && d.json) { try { N.cloudRun = { run: JSON.parse(d.json), at: num(d.at, 0, 9e15) }; } catch (e) { N.cloudRun = null; } } }
      N.status = canWrite === false ? 'readonly' : 'cloud';
    } catch (e) { N.status = 'local'; }
    emit();
  };

  N.saveProfile = () => {
    N.profile.at = Date.now();
    CM.store.set('profile', N.profile);
    if (N.canCloud()) put(P('profile'), Object.assign({}, N.profile));
    if (N.race) pushPresence();
    emit();
  };
  /* 云存档：只在回到地图、拿完奖励这些节点上存，不每一步都写 */
  N.saveRun = run => { if (N.canCloud()) put(P('run'), run ? { json: JSON.stringify(run), at: Date.now() } : { json: '', at: Date.now() }); };

  /* 一局结束：记进戏牌，够格就上榜 */
  N.recordRun = run => {
    const p = N.profile, score = CM.score(run), won = run.over === 'won' ? 1 : 0;
    p.runs++; if (won) p.wins++;
    let better = false;
    if (score > p.best) { p.best = score; p.bestFloor = run.floor; p.bestWon = won; better = true; }
    if (run.mode === 'daily') {
      const day = String(run.seed).slice(1);
      if (!p.daily || p.daily.day !== day || score > p.daily.score) { p.daily = { day, score, floor: run.floor, won }; better = true; }
    }
    N.saveProfile();
    if (N.canCloud()) put('board/' + N.uid, { name: N.displayName(), sigil: p.sigil, best: p.best, bestFloor: p.bestFloor, bestWon: p.bestWon, wins: p.wins, runs: p.runs, daily: p.daily, at: Date.now() });
    return { score, better };
  };
  N.fetchBoard = async () => {
    if (!N.db) return null;
    try {
      const s = await timeout(N.db.collection('board').limit(200).get(), 10000);
      return s.docs.map(d => { const x = d.data() || {}; return { id: d.id, name: cleanName(x.name) || '无名氏', sigil: cleanSigil(x.sigil), best: num(x.best, 0, 99999), bestFloor: num(x.bestFloor, 0, 99), bestWon: x.bestWon ? 1 : 0, wins: num(x.wins, 0, 1e6), runs: num(x.runs, 0, 1e6), daily: cleanDaily(x.daily) }; });
    } catch (e) { return null; }
  };

  /* ---------- 对台戏：同一张戏单，各演各的，看谁先上灯阁 ----------
     只用“在场状态”互相通报，不存任何东西。别人发来的内容一律当作不可信的数据来清洗。 */
  const cleanCfg = c => (c && typeof c === 'object' && /^[A-Z0-9]{4,12}$/.test(String(c.seed || '')) ? { seed: String(c.seed), len: c.len === 3 ? 3 : 1, started: num(c.started, 0, 9e15) } : null);
  const cleanSt = s => (s && typeof s === 'object' ? { floor: num(s.floor, 0, 99), act: num(s.act, 0, 2), hp: num(s.hp, 0, 999), maxHp: num(s.maxHp, 1, 999), score: num(s.score, 0, 99999), state: s.state === 'won' || s.state === 'dead' ? s.state : 'play', id: num(s.id, 0, 9e15) } : null);
  function readPeers(list) {
    const race = N.race; if (!race) return;
    race.peers = list.filter(p => p.kind !== 'agent').map(p => {
      const pr = p.presence || {};
      return { peer: String(p.peer), isMe: !!p.sameTab, mine: !!p.isMe, name: cleanName(pr.n) || '无名氏', sigil: cleanSigil(pr.g), st: cleanSt(pr.st), boo: num(pr.boo, 0, 9), cfg: cleanCfg(pr.cfg), j: num(pr.j, 0, 9e15) };
    });
    const hosts = race.peers.filter(p => p.cfg && p.j > 0).sort((a, b) => a.j - b.j || (a.peer < b.peer ? -1 : 1));
    const h = hosts[0] || null;
    race.hostPeer = h ? h.peer : null;
    race.cfgSeen = h ? h.cfg : null;
    race.amHost = !!(h && h.isMe);
    emit('race');
    if (h && h.cfg.started && h.cfg.started !== race.startedId) { race.startedId = h.cfg.started; emit('race-start', h.cfg); }
  }
  function pushPresence() {
    const race = N.race; if (!race || !race.r) return;
    race.r.presence({ n: N.displayName(), g: N.profile.sigil, st: race.st || null, boo: race.boo, cfg: race.host ? race.cfg : null, j: race.j }).catch(() => {});
  }
  N.raceCode = () => { const a = 'abcdefghjkmnpqrstuvwxyz23456789'; let s = ''; for (let i = 0; i < 4; i++) s += a[Math.floor(Math.random() * a.length)]; return s; };
  N.raceJoin = async (code, host) => {
    if (!N.room) throw new Error('noroom');
    if (N.race) await N.raceLeave();
    code = String(code).toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 8);
    if (code.length < 3) throw new Error('badcode');
    const r = await timeout(N.room.join('r-' + code), 12000);
    const race = (N.race = { code, r, host: !!host, peers: [], cfg: host ? { seed: CM.randomSeed(), len: 1, started: 0 } : null, cfgSeen: null, amHost: false, boo: 0, st: null, j: Date.now(), startedId: 0, err: null, booSeen: 0 });
    race.off = r.onPeers(ch => readPeers(ch.peers), err => { race.err = (err && err.code) || 'error'; emit('race'); });
    pushPresence();
    readPeers(r.peers());
    return race;
  };
  N.raceSetLen = len => { const race = N.race; if (!race || !race.host) return; race.cfg.len = len === 3 ? 3 : 1; pushPresence(); emit('race'); };
  N.raceStart = () => {
    const race = N.race; if (!race || !race.host) return;
    race.cfg = { seed: CM.randomSeed(), len: race.cfg.len, started: Date.now() };
    race.st = null; race.boo = 0;
    pushPresence();
    race.startedId = race.cfg.started; race.cfgSeen = race.cfg;
    emit('race-start', race.cfg);
  };
  N.raceState = run => {
    const race = N.race; if (!race) return;
    race.st = { floor: run.floor, act: run.act, hp: Math.max(0, run.hp), maxHp: run.maxHp, score: CM.score(run), state: run.over === 'won' ? 'won' : run.over === 'dead' ? 'dead' : 'play', id: race.startedId };
    pushPresence(); emit('race');
  };
  N.raceBoo = () => { const race = N.race; if (!race || race.boo >= 3) return false; race.boo++; pushPresence(); emit('race'); return true; };
  /* 别人一共冲我喝了多少声倒彩（只算这一场的） */
  N.raceBoos = () => { const race = N.race; if (!race) return 0; return race.peers.filter(p => !p.isMe && p.st && p.st.id === race.startedId).reduce((a, p) => a + p.boo, 0); };
  N.raceLeave = async () => {
    const race = N.race; if (!race) return;
    N.race = null;
    try { if (race.off) race.off(); } catch (e) { /* 已经断了 */ }
    try { await race.r.leave(); } catch (e) { /* 已经断了 */ }
    emit('race');
  };
})(typeof window !== 'undefined' ? window : globalThis);
