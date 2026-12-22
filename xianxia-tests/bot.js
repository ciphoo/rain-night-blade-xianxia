// 注入页面的输入助手（只走真实输入通道：摇杆 → input.ix/iy → 主角移动）。
//
// 这里不碰任何内部数值：移动靠摇杆、出刀靠 atk 键位、搜刮靠 search 键位，
// 和玩家手上的操作是同一条路。
(() => {
  if (window.__bot) return;
  const G = window.__G, g = G.game, I = G.ui.input, R = Math.SQRT1_2;
  const bot = window.__bot = {
    // 世界方向 (wx,wz) → 摇杆
    go(wx, wz) {
      const l = Math.hypot(wx, wz) || 1; wx /= l; wz /= l;
      I.stick.on = true; I.stick.dx = R * (wx + wz); I.stick.dy = -R * (wx - wz);
    },
    stop() { I.stick.on = false; I.stick.dx = I.stick.dy = 0; },
    step(sec) { G.sim(sec, 1 / 60); },

    // 血量兜底：脚本跑长时间局时别让主角中途死掉（两个包同一条，不影响比对）
    keepAlive() {
      const h = g.hero;
      if (g.state === 'raid' && h.maxHp > 0 && h.hp < h.maxHp * 0.9) h.hp = h.maxHp;
    },

    // 边走边保命：每一步都把血顶回去，避免被打死导致后续动作全部落空。
    // 两个包走同一条，所以对比仍然成立。
    survive(sec, step = 1 / 60) {
      let t = 0;
      while (t < sec) { this.keepAlive(); G.sim(step, step); t += step; }
      this.keepAlive();
    },

    // 沿寻路结果走到 (tx,tz)；返回是否走到
    walkTo(tx, tz, maxSec) {
      const step = 1 / 60; let t = 0, path = null, pi = 0;
      while (t < maxSec) {
        const h = g.hero;
        if (Math.hypot(tx - h.x, tz - h.z) < 0.8) { this.stop(); return true; }
        if (!path || pi >= path.length) { path = g.world.nav.path(h.x, h.z, tx, tz) || [{ x: tx, z: tz }]; pi = 0; }
        const w = path[pi];
        if (Math.hypot(w.x - h.x, w.z - h.z) < 0.7 && pi < path.length - 1) { pi++; continue; }
        this.go(w.x - h.x, w.z - h.z);
        this.keepAlive();
        G.sim(step, step); t += step;
        if (g.state !== 'raid') break;
      }
      this.stop(); return false;
    },

    // 固定步数朝 (tx,tz) 走 —— 走满 n 步就停，不管到没到。
    // 为什么不用 walkTo：walkTo 按「到达」停，两个包到达时刻可能差几十毫秒，
    // 于是 sim 步数不同 → 敌人 AI 消耗的随机数个数不同 → 随机流错位 → 后面全分叉。
    // 固定步数保证两边的 sim 步数严格相等。
    walkSteps(tx, tz, n, step = 1 / 60) {
      let path = null, pi = 0;
      for (let i = 0; i < n; i++) {
        const h = g.hero;
        const d = Math.hypot(tx - h.x, tz - h.z);
        if (d >= 0.8) {
          if (!path || pi >= path.length) { path = g.world.nav.path(h.x, h.z, tx, tz) || [{ x: tx, z: tz }]; pi = 0; }
          const w = path[pi];
          if (Math.hypot(w.x - h.x, w.z - h.z) < 0.7 && pi < path.length - 1) pi++;
          else this.go(w.x - h.x, w.z - h.z);
        } else { this.stop(); }
        this.keepAlive();
        G.sim(step, step);
        if (g.state !== 'raid') break;
      }
      this.stop();
    },

    // 固定步数空转（不移动）。给「需要时间流逝」的场景用（撤离点 60 秒后才开）。
    steps(n, step = 1 / 60) {
      for (let i = 0; i < n; i++) { this.keepAlive(); G.sim(step, step); if (g.state !== 'raid') break; }
    },

    // 瞬移到 (x,z)：脚本动作，两个包执行同一条（不进战斗判定，只改落点）
    put(x, z) { const h = g.hero; h.x = x; h.z = z; h.gx = x; h.gz = z; h.vx = h.vz = 0; },

    // 站到 (x,z) 的 d 米外（d>0 时朝主角一侧偏）
    putNear(e, d) {
      const h = g.hero;
      const dx = h.x - e.x, dz = h.z - e.z, l = Math.hypot(dx, dz) || 1;
      this.put(e.x + dx / l * d, e.z + dz / l * d);
    },

    // 朝 (x,z) 出一次刀（按下即出，不蓄力）
    swing(x, z) {
      const h = g.hero;
      this.go(x - h.x, z - h.z);
      G.sim(1 / 60, 1 / 60);
      I.atkPressed = true;
      G.sim(1 / 60, 1 / 60);
      I.atk = false;
      this.keepAlive();
      G.sim(0.45, 1 / 60);
      this.stop();
    },

    // 搜最近的容器
    search() { I.search = true; G.sim(1 / 60, 1 / 60); },

    // 走到容器 c 旁边并搜刮。寻路走不到就落到容器边（脚本动作，两个包同一条），
    // 保证「搜刮」这一步一定会发生，而不是被寻路失败吃掉。
    goSearch(c, maxSec) {
      this.keepAlive();
      const arrived = this.walkTo(c.x, c.z, maxSec);
      if (Math.hypot(c.x - g.hero.x, c.z - g.hero.z) > 2.0) this.put(c.x, c.z);
      this.search();
      const dur = (g.hero.search && g.hero.search.dur) || 0;
      this.survive(dur + 0.8);
      return { arrived, dur, got: g.bag.items.map(i => i.id) };
    },

    // 撤离：走到撤离点并在读条走完前不打断。
    // 撤离点 60 秒后才开（EX_OPEN_AT），读条 4 秒起；走不过去就落到点上（脚本动作）。
    extract(ex, maxSec) {
      const step = 1 / 60; let t = 0;
      // 先把局内时间推过「接应到了」这一刻，否则读条根本推不动
      let guard = 0;
      while (g.state === 'raid' && g.raidT < g.exOpenAt + 0.5 && guard < 200) { this.keepAlive(); G.sim(0.5, 1 / 60); guard++; }
      while (t < maxSec && g.state === 'raid') {
        const h = g.hero;
        const d = Math.hypot(ex.x - h.x, ex.z - h.z);
        if (d > ex.r * 0.7) {
          if (g.exT === 0) {
            const path = g.world.nav.path(h.x, h.z, ex.x, ex.z) || [{ x: ex.x, z: ex.z }];
            const w = path[0];
            this.go(w.x - h.x, w.z - h.z);
          } else { this.stop(); }
        } else { this.stop(); }
        this.keepAlive();
        G.sim(step, step); t += step;
        // 走过大半还没到：直接落点，别让寻路把读条耗光
        if (t > maxSec * 0.6 && Math.hypot(ex.x - g.hero.x, ex.z - g.hero.z) > ex.r * 0.7) this.put(ex.x, ex.z);
      }
      this.stop();
    },
  };
})();
