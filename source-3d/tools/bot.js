(opts) => {
  const G = __G, g = G.game, o = opts || {};
  const lag = o.lag === undefined ? 0.15 : o.lag, step = 1 / 60, maxT = o.sec || 240;
  const log = [], t0 = performance.now();
  let t = 0, next = 0, lastAct = -1, lastWave = -1, deaths = 0, minHp = 99;
  while (t < maxT) {
    const h = g.hero;
    if (g.state === 'title') g.cmd('start');
    else if (g.state === 'clear') { if (g.cards) g.pick(o.pick === undefined ? Math.floor(Math.random() * g.cards.length) : o.pick); }
    else if (g.state === 'dead') { deaths++; log.push({ t: +t.toFixed(1), ev: 'dead', act: g.act, wave: g.wave, kills: g.stats.kills }); if (o.retry) g.retryAct(); else break; }
    else if (g.state === 'ending') { log.push({ t: +t.toFixed(1), ev: 'win', stats: g.stats }); break; }
    if (o.idle || g.state !== 'play') g.moveWorld(0, 0);
    else if (t >= next) {
      next = t + lag;
      let danger = false, threat = null;
      for (const e of g.enemies) {
        if (e.dead) continue;
        const d = Math.hypot(e.x - h.x, e.z - h.z);
        if (e.kind === 'boss') {
          if (e.state === 'wind' || e.state === 'sweep') { if (d < 7.0) { danger = true; threat = { x: e.x, z: e.z }; } }
          else if (e.state === 'slamW' || e.state === 'leap') { if (Math.hypot(e.jx - h.x, e.jz - h.z) < 4.7) { danger = true; threat = { x: e.jx, z: e.jz }; } }
          else if (e.state === 'palmW') {
            const sy = Math.sin(e.yaw), cy = Math.cos(e.yaw), along = (h.x - e.x) * sy + (h.z - e.z) * cy, perp = (h.x - e.x) * cy - (h.z - e.z) * sy;
            if (along > -1 && along < 13 && Math.abs(perp) < 2.8) { danger = true; const s = perp >= 0 ? 1 : -1; threat = { x: h.x - cy * s * 3, z: h.z + sy * s * 3 }; }
          }
        } else if ((e.state === 'wind' || e.state === 'slash') && d < 4.3) { danger = true; threat = { x: e.x, z: e.z }; }
      }
      for (const w of g.waves) {
        const along = (h.x - w.x) * w.dx + (h.z - w.z) * w.dz, perp = (h.x - w.x) * -w.dz + (h.z - w.z) * w.dx;
        if (Math.abs(perp) < 2.6 && along > w.dist - 1.5 && along < w.dist + 7) { danger = true; threat = { x: w.x + w.dx * along, z: w.z + w.dz * along }; }
      }
      for (const p of g.pots) if (Math.hypot(p.x1 - h.x, p.z1 - h.z) < 3.6) { danger = true; threat = { x: p.x1, z: p.z1 }; }
      for (const k of g.kegs) if (!k.dead && k.fuse >= 0 && Math.hypot(k.x - h.x, k.z - h.z) < 3.6) { danger = true; threat = { x: k.x, z: k.z }; }
      for (const s of g.shots) if (!s.mine && Math.hypot(s.x - h.x, s.z - h.z) < 3.4) { danger = true; threat = { x: s.x - s.vx, z: s.z - s.vz }; }
      let tgt = null, td = 1e9, pk = null, pd = 1e9;
      for (const e of g.enemies) { if (e.dead) continue; const d = Math.hypot(e.x - h.x, e.z - h.z); if (d < td) { td = d; tgt = e; } }
      for (const p of g.pickups) { const d = Math.hypot(p.x - h.x, p.z - h.z); if (d < pd) { pd = d; pk = p; } }
      if (danger) {
        const ax = threat.x - h.x, az = threat.z - h.z, al = Math.hypot(ax, az) || 1;
        g.moveWorld(-ax / al, -az / al);
        if (h.dashCd <= 0 && h.state !== 'dash' && o.dodge !== false) g.heroDash();
      } else if (pk && h.hp < h.maxHp) {
        const ax = pk.x - h.x, az = pk.z - h.z, al = Math.hypot(ax, az) || 1;
        g.moveWorld(ax / al, az / al);
      } else if (tgt) {
        const ax = tgt.x - h.x, az = tgt.z - h.z, al = Math.hypot(ax, az) || 1;
        const alive = g.enemies.filter(e => !e.dead).length;
        if (h.intent >= 100 && alive >= 3) g.heroUlt();
        else if (al > 2.4) { g.moveWorld(ax / al, az / al); if (al > 4 && al < 7.5 && h.dashCd <= 0 && Math.random() < 0.35) g.heroDash(); }
        else { g.moveWorld(ax / al * 0.3, az / al * 0.3); g.heroAttack(); }
      } else g.moveWorld(0, 0);
    }
    G.step(step);
    t += step;
    if (g.act !== lastAct || g.wave !== lastWave) { lastAct = g.act; lastWave = g.wave; log.push({ t: +t.toFixed(1), ev: 'wave', act: g.act, wave: g.wave, hp: g.hero.hp, kills: g.stats.kills }); }
    minHp = Math.min(minHp, g.hero.hp);
    if (window.__errs && window.__errs.length) { log.push({ t: +t.toFixed(1), ev: 'err', e: window.__errs[0] }); break; }
  }
  return JSON.stringify({ t: +t.toFixed(1), state: g.state, act: g.act, wave: g.wave, hp: g.hero.hp, maxHp: g.hero.maxHp, stats: g.stats, deaths, minHp, log: log.slice(-45), ms: Math.round(performance.now() - t0), err: window.__errs || [] });
}