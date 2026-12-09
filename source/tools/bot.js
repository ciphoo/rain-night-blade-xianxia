(function () {
  /* 机器人：只通过 game.input（键盘 / 摇杆 / 按钮写进去的同一个对象）操作。
     感知带反应延迟：读的是 lag 秒之前的世界快照。 */
  const G = window.__G, g = G.game, w = G.world, I = g.input, nav = w.nav, ITEMS = G.ITEMS || {};
  const B = window.__BOT = { plan: 'near', lag: 0.25, t: 0, goal: null, queue: [], path: null, pathT: 0, pi: 0, hist: [], ev: [], stuckT: 0, lx: 0, lz: 0, jig: 0, jx: 0, jz: 0, minHp: 999, hpPrev: 100, fights: 0, inFight: false, chkT: 0 };
  const log = (k, v) => { if (B.ev.length < 400) B.ev.push([+B.t.toFixed(1), k, v]); };
  B.skip = new Set();
  const isDone = (c) => c.done || B.skip.has(c);
  const go = (wx, wz) => { const l = Math.hypot(wx, wz); if (l < 1e-4) { I.ix = 0; I.iy = 0; return; } g.moveWorld(wx / l, wz / l); };
  const stop = () => { I.ix = 0; I.iy = 0; };
  const plen = (p, sx, sz) => { let l = 0, x = sx, z = sz; for (const q of p) { l += Math.hypot(q.x - x, q.z - z); x = q.x; z = q.z; } return l; };
  const pick = (list) => {
    const out = [], left = list.slice(); let px = g.hero.x, pz = g.hero.z;
    while (left.length) {
      let bi = 0, bd = 1e9;
      left.forEach((c, i) => { const d = Math.hypot(c.x - px, c.z - pz); if (d < bd) { bd = d; bi = i; } });
      const c = left.splice(bi, 1)[0]; out.push(c); px = c.x; pz = c.z;
    }
    return out;
  };
  B.exGoal = () => {
    const h = g.hero; let best = null, bl = 1e9;
    for (const x of w.extracts) {
      if (x.need && !g.bag.has('token')) continue;
      if (B.plan === 'near' && x.id !== 'east') continue;
      const p = nav.path(h.x, h.z, x.x, x.z), l = p ? plen(p, h.x, h.z) : 1e6;
      if (l < bl) { bl = l; best = x; }
    }
    return best ? { kind: 'ex', x: best.x, z: best.z, r: best.r, id: best.id } : null;
  };
  B.replan = () => {
    const cs = g.containers.filter((c) => !isDone(c));
    const q = [];
    if (B.plan === 'idle') { B.queue = []; B.goal = null; return; }
    if (B.plan === 'near') q.push(...pick(cs.filter((c) => c.z > 9.5)));
    else if (B.plan === 'deep') { q.push(...pick(cs.filter((c) => c.z > -11.5))); q.push(...pick(cs.filter((c) => c.z <= -11.5))); }
    B.queue = q.map((c) => ({ kind: 'cont', c, x: c.x, z: c.z }));
    B.goal = B.queue.shift() || B.afterLoot(); B.path = null;
  };
  B.afterLoot = () => {
    if (B.plan === 'deep') {
      const b = g.enemies.find((e) => e.kind === 'boss');
      if (b && !b.dead) return { kind: 'boss', x: b.x, z: b.z };
      if (b && b.corpse && !isDone(b.corpse)) return { kind: 'cont', c: b.corpse, x: b.corpse.x, z: b.corpse.z };
    }
    return B.exGoal();
  };
  B.next = () => {
    while (B.queue.length) { const n = B.queue.shift(); if (!isDone(n.c)) { B.goal = n; B.path = null; return; } }
    B.goal = B.afterLoot(); B.path = null;
  };
  const dropCheap = (left) => {
    const top = left.slice().sort((a, b) => (ITEMS[b].v || 0) - (ITEMS[a].v || 0))[0];
    if (!top) return false;
    for (let k = 0; k < 6; k++) {
      let bi = -1, bv = 1e9;
      g.bag.items.forEach((it, i) => { const d = ITEMS[it.id]; if (d && d.c !== 'key' && d.v < bv) { bv = d.v; bi = i; } });
      if (bi < 0 || (ITEMS[top].v || 0) <= bv) return false;   // 剩下的都不如包里最便宜的，不换
      g.raidDrop(bi);
      if (g.bag.add(top)) { g.bag.removeAt(g.bag.items.length - 1); log('swap', ITEMS[top].n + '>' + bv); return true; }
    }
    return false;
  };
  const follow = (tx, tz, dt) => {
    const h = g.hero;
    B.pathT -= dt;
    if (!B.path || B.pathT <= 0) {
      B.path = nav.path(h.x, h.z, tx, tz); B.pathT = 0.6; B.pi = 0;
      if (!B.path) { log('nopath', tx.toFixed(1) + ',' + tz.toFixed(1)); B.next(); return; }
    }
    const p = B.path;
    while (B.pi < p.length - 1 && Math.hypot(p[B.pi].x - h.x, p[B.pi].z - h.z) < 0.8) B.pi++;
    const q = p[B.pi]; go(q.x - h.x, q.z - h.z);
    B.stuckT += dt;
    if (B.stuckT > 1.2) {
      if (Math.hypot(h.x - B.lx, h.z - B.lz) < 0.5) { B.jig = 0.4; const a = Math.random() * 6.283; B.jx = Math.cos(a); B.jz = Math.sin(a); log('stuck', h.x.toFixed(1) + ',' + h.z.toFixed(1)); }
      B.lx = h.x; B.lz = h.z; B.stuckT = 0;
    }
    if (B.jig > 0) { B.jig -= dt; go(B.jx, B.jz); }
  };
  const fight = (o, d) => {
    const h = g.hero, dx = o.x - h.x, dz = o.z - h.z, ux = dx / d, uz = dz / d;
    if (!B.inFight) { B.inFight = true; B.fights++; log('fight', o.e.kind); }
    const st = o.st, wind = st === 'wind' || st === 'bashW' || st === 'aim' || st === 'throwW' || st === 'sweepW' || st === 'slamW' || st === 'palmW' || st === 'leap';
    const line = st === 'aim' || st === 'palmW' || st === 'throwW';   // 直线 / 落点：横向闪；近战扇形 / 砸地：往后闪
    if (wind && o.stT < (o.T || 0.5) - 0.03) {
      const reach = st === 'aim' || st === 'palmW' ? 14 : st === 'bashW' ? 7.5 : st === 'throwW' ? 13 : 5.8;
      if (d < reach) {
        if (line) go(-uz, ux); else go(-ux, -uz);
        if (h.dashCd <= 0) I.dash = true; else if (d < 2.6 && !line) I.atk = true;
        return;
      }
    }
    if (d > 2.2) { go(ux, uz); if (d < 4.6) I.atk = true; } else I.atk = true;
    if (h.hp < h.maxHp * 0.45 && g.healCount() > 0 && (d > 3 || h.hp < h.maxHp * 0.3)) I.heal = true;
  };
  B.think = (dt) => {
    if (g.state !== 'raid') { I.atk = false; stop(); return; }
    B.t += dt;
    const h = g.hero;
    B.hist.push({ t: B.t, en: g.enemies.map((e) => ({ e, x: e.x, z: e.z, st: e.state, stT: e.stateT, T: e.T, alert: e.alert, dead: e.dead, see: e.see })) });
    while (B.hist.length > 1 && B.hist[1].t <= B.t - B.lag) B.hist.shift();
    const S = B.hist[0];
    if (h.hp < B.hpPrev - 0.5) log('hurt', Math.round(B.hpPrev - h.hp));
    B.hpPrev = h.hp; B.minHp = Math.min(B.minHp, h.hp);
    I.atk = false;
    if (h.state === 'search') { stop(); return; }
    let tgt = null, ts = 1e9, sus = null, sd = 1e9;
    for (const o of S.en) {
      if (o.dead) continue;
      const d = Math.hypot(o.x - h.x, o.z - h.z), ranged = o.e.kind === 'archer' || o.e.kind === 'gunner';
      if (o.alert) { const s = d - (ranged && d < 13 ? 3 : 0); if (d < 18 && s < ts) { ts = s; tgt = o; td = d; } }
      else if (d < 2.4 && d < ts) { ts = d; tgt = o; td = d; }
      else if (o.see > 0.2 && d < sd) { sd = d; sus = o; }
    }
    if (tgt) { fight(tgt, td); return; }
    if (B.t - (B.lastGoalLog || 0) > 20 && B.goal) { B.lastGoalLog = B.t; log('goal', B.goal.kind + '@' + (B.goal.c ? B.goal.c.kind : '') + ' ' + B.goal.x.toFixed(0) + ',' + B.goal.z.toFixed(0) + ' hp' + Math.round(h.hp) + ' bag' + g.bag.items.length); }
    if (B.inFight) { B.inFight = false; log('calm', Math.round(h.hp)); }
    if (sus && B.plan === 'near' && sd < 13) { go(h.x - sus.x, h.z - sus.z); return; }   // 潜行计划：被盯上先退开
    if (h.hp < h.maxHp * 0.6 && g.healCount() > 0) I.heal = true;
    const c = B.goal; if (!c) { stop(); return; }
    B.chkT -= dt;
    if (B.chkT <= 0 && c.kind !== 'ex') {
      B.chkT = 1; const ex = B.exGoal();
      if (ex) { const p = nav.path(h.x, h.z, ex.x, ex.z), need = (p ? plen(p, h.x, h.z) : 80) / g.stats.speed + 28; if (g.timeLeft < need) { log('flee', Math.round(g.timeLeft)); B.queue.length = 0; B.goal = ex; B.path = null; return; } }
    }
    if (c.kind === 'cont') {
      const cc = c.c;
      if (isDone(cc)) { B.next(); return; }
      if (cc.lock && !g.bag.has('key')) { log('skip', 'locked'); B.next(); return; }
      if (Math.hypot(cc.x - h.x, cc.z - h.z) < 1.9) {
        stop();
        if (h.state === 'idle') {
          const n = g.near;   // 游戏总是翻最近的那个（可能是旁边的尸首），所以按「这里还能翻什么」来决定
          if (!n) { log('loot', cc.kind + '@' + cc.x.toFixed(0) + ',' + cc.z.toFixed(0)); B.next(); return; }
          if (n.left.length && !dropCheap(n.left)) { B.skip.add(n); log('full', n.kind + ' bag' + g.bag.items.length); B.queue.length = 0; B.goal = B.afterLoot(); B.path = null; return; }
          if (n.lock && !g.bag.has('key')) { n.done = true; return; }
          I.search = true;
        }
        return;
      }
      follow(cc.x, cc.z, dt);
    } else if (c.kind === 'ex') {
      if (Math.hypot(c.x - h.x, c.z - h.z) < c.r * 0.55) { stop(); return; }
      follow(c.x, c.z, dt);
    } else if (c.kind === 'boss') {
      const b = g.enemies.find((e) => e.kind === 'boss');
      if (!b || b.dead) { B.goal = B.afterLoot(); B.path = null; return; }
      follow(b.x, b.z, dt);
    }
  };
  B.reset = (plan, lag) => {
    Object.assign(B, { plan, lag, t: 0, goal: null, path: null, pathT: 0, pi: 0, stuckT: 0, jig: 0, minHp: 999, hpPrev: 100, fights: 0, inFight: false, chkT: 0 });
    B.hist.length = 0; B.ev.length = 0; B.queue.length = 0; B.skip.clear(); B.lastGoalLog = 0; B.replan();
  };
  B.report = () => ({
    plan: B.plan, lag: B.lag, state: g.state, why: g.result ? g.result.why : '', t: +g.raidT.toFixed(1), left: Math.round(g.timeLeft), hp: Math.round(g.hero.hp), minHp: Math.round(B.minHp),
    kills: g.stat.kills, looted: g.stat.looted, value: g.stat.value, fights: B.fights, bag: g.bag.items.length, token: g.bag.has('token'),
    ev: B.ev.slice(0, 80), err: window.__err || ''
  });
  const of = I.frame.bind(I);
  I.frame = (dt) => { of(dt); B.think(dt); };   // 输入合成之后、game.update 之前
})();