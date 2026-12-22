// tape.js —— 规则层一致性对照用的固定操作脚本。
//
// 同一个固定种子（页面脚本之前就把 Math.random 换掉）+ 同一段固定操作，
// 喂给修仙包和武侠基线包，跑出来的 sim 层输出必须逐条完全一致。
// 修仙包只改表现层 → 规则层（掉落 / 伤害 / 警戒 / 追兵 / 结算 / 行囊）必须逐位相同。
//
// trace 里只放 sim 层的量：内部 id、数值、标志。
// 一律不放显示文案 —— 显示层本来就该不一样（那正是题材改造要改的东西）。
//
// 三条对齐纪律（前两条是踩过坑才定下来的，写在这里免得以后再踩）：
//
//  ① 开局前把随机流归零：两个包在「页面初始化」阶段消耗随机数的次数不一样
//     （表现层的灯光闪烁相位、噪声纹理初始化等），而 startRaid 用头两个随机数
//     决定今夜开哪个撤离点 + 布局种子（source/src/game.js:245-246）。
//     不归零的话两个包的布局根本不是同一张图，后面比的全是两张不同的地图。
//
//  ② 全程用「固定步数」驱动，不用「走到为止」：
//     敌人 AI 每帧都可能消耗随机数，两边 sim 步数只要差一步，
//     随机流就错位，后面整局全分叉。所以走位固定步数、搜刮固定步数、撤离固定步数。
//
//  ③ 固定步数的同时保命（bot.keepAlive）：主角被打断（hurt 状态）会让移动停住，
//     又是「到达时刻不同」的来源。保命是脚本动作，两个包同一条，不影响比对。
window.__tape = function () {
  const G = window.__G, g = G.game, B = window.__bot;
  const R = window.__rnd;
  const T = [];
  const C = (window.__tapeCounters = []);
  const r3 = v => Math.round(v * 1000) / 1000;
  const push = (k, v) => T.push([k, v]);
  const mark = k => C.push([k, R ? R.n : -1]);
  const bagSnap = () => ({ ids: g.bag.items.map(i => i.id), used: g.bag.used(), cap: g.bag.cap() });
  const statSnap = () => ({ value: g.stat.value, looted: g.stat.looted, kills: g.stat.kills, hurt: g.stat.hurt });
  const alarmSnap = () => ({ lv: g.alarm.lv, x: r3(g.alarm.x), maxLv: g.alarm.maxLv, open: g.alarm.open, kills: g.alarm.kills, fires: g.alarm.fires, loud: g.alarm.loud, heat: r3(g.alarm.heat) });
  const dirSnap = () => ({ wave: g.dir.wave, maxWaves: g.dir.maxWaves, spawned: g.dir.spawned, nextAt: r3(g.dir.nextAt), gap: r3(g.dir.gap), tier: g.dir.tier, peak: r3(g.dir.peak), pressure: r3(g._pressure()), log: g.dir.log.slice() });
  const resSnap = () => g.result ? ({
    out: g.result.out, why: g.result.why, route: g.result.route, title: g.result.title,
    value: g.result.value, kills: g.result.kills, looted: g.result.looted, time: r3(g.result.time),
    got: g.result.got.slice(), lost: g.result.lost.slice(), usedToken: g.result.usedToken, finale: g.result.finale,
    bonus: g.result.bonus, bounty: g.result.bounty, seized: g.result.seized.slice(),
    seizedV: g.result.seizedV, cargoV: g.result.cargoV,
  }) : null;

  const STEP = 1 / 60;
  // 走一步 = 一帧 = 1/60 秒。WALK = 20 秒，SEARCH = 3 秒，FIGHT = 1.2 秒，EXTRACT = 40 秒。
  const WALK = 20 * 60, SEARCH = 3 * 60, FIGHT = Math.round(1.2 * 60), EXTRACT = 40 * 60;

  // ---------- P0：开局（闯）----------
  if (R) R.reset();          // 对齐随机流：让布局种子落在同一个位置
  mark('p0.reset');
  g.ui.on.go('chuang'); G.sim(0.2, STEP);
  mark('p0.opened');
  push('p0.open', {
    open: g.world.openId, diff: g.diff.id, time: g.diff.time, hp: g.stats.maxHp,
    dmg: r3(g.stats.dmg), flint: g.hero.flint, kit: g.kitUsed, scout: g.scout,
    exOpenAt: g.exOpenAt, raidNo: g.raidNo, bag: bagSnap(),
  });
  // 这一局的地图指纹：容器位置 + 开局就掷出来的掉落 + 敌人出生点 + 巡夜队 + 起火点
  push('p0.layout', {
    conts: g.containers.map(c => [c.kind, r3(c.x), r3(c.z), c.lock ? 1 : 0, c.loot.slice()]),
    spawns: g.enemies.map(e => [e.kind, r3(e.x), r3(e.z)]),
    patrol: g.patrol ? g.patrol.map(p => [r3(p.x), r3(p.z)]) : null,
    fire: g.fire ? [r3(g.fire.x), r3(g.fire.z), r3(g.fire.t)] : null,
  });

  // ---------- P1：搜刮（掉落 / 数量 / 稀有度 / 行囊 / 搜刮时序）----------
  const cs = g.containers.filter(c => !c.lock).slice(0, 3);
  for (let i = 0; i < cs.length; i++) {
    const c = cs[i];
    B.keepAlive();
    B.walkSteps(c.x, c.z, WALK);
    // 走不到就落到容器边（脚本动作，两个包同一条），保证搜刮这步一定会发生
    const arrived = Math.hypot(c.x - g.hero.x, c.z - g.hero.z) <= 2.0;
    if (!arrived) B.put(c.x, c.z);
    B.search();
    const dur = (g.hero.search && g.hero.search.dur) || 0;
    B.steps(SEARCH);
    mark('p1.' + i);
    push('p1.loot', {
      i, kind: c.kind, arrived: !!arrived, dur: r3(dur),
      got: g.got.slice(-4).map(id => [id, G.ITEMS[id].r]),
      bag: bagSnap(), stat: statSnap(), raidT: r3(g.raidT), hp: r3(g.hero.hp),
    });
  }

  // ---------- P2：战斗（命中 / 伤害 / 击杀 / 警戒 / 追兵波次）----------
  const es = g.enemies.filter(e => !e.dead && e.kind !== 'boss').slice(0, 3);
  for (let i = 0; i < es.length; i++) {
    const e = es[i];
    B.keepAlive();
    B.putNear(e, 1.7);
    const hp0 = e.hp;
    B.swing(e.x, e.z);
    mark('p2.' + i);
    push('p2.hit', {
      i, kind: e.kind, hp0: r3(hp0), hp1: r3(e.hp), dead: !!e.dead,
      qi: r3(g.hero.qi), kills: g.stat.kills, stat: statSnap(), alarm: alarmSnap(),
    });
    B.steps(FIGHT);
    mark('p2.after.' + i);
    push('p2.after', {
      i, alarm: alarmSnap(), dir: dirSnap(), hp: r3(g.hero.hp),
      alive: g.enemies.filter(x => !x.dead).length,
      alerted: g.enemies.filter(x => !x.dead && x.alert).length,
    });
  }

  // ---------- P3：撤离（读条 / 结算）----------
  // 撤离点 60 秒后才开（EX_OPEN_AT）；P1+P2 已经把局内时间推过去了，这里直接落点读条。
  const ex = g.world.extracts.find(x => x.open && !x.need) || g.world.extracts.find(x => x.open) || g.world.extracts[0];
  mark('p3.ready');
  B.put(ex.x, ex.z);          // 站到撤离点正中，别让寻路把人卡在圈外
  B.steps(EXTRACT);
  mark('p3.done');
  push('p3.extract', { id: ex.id, need: !!ex.need, state: g.state, exT: r3(g.exT), raidT: r3(g.raidT) });
  push('p3.result', resSnap());

  // ---------- P4：三档结算口径（潜行 / 见机行事 / 强攻）----------
  // 直接对 sim 层的结算函数喂同一组输入，把三条分支的输出逐位比对：
  // 截货额（seizedV）/ 缴获（bounty）/ 估值（cargoV / value）/ 红利（bonus）。
  const keepItems = g.bag.items.slice();
  const keepSilver = g.meta.silver;
  const keepKills = g.stat.kills;
  for (const [name, open, maxLv, kills] of [['stealth', 0, 0, 0], ['mixed', 1, 1, 0], ['assault', 2, 2, 3]]) {
    g.bag.items = keepItems.slice();
    g.meta.silver = keepSilver;
    g.stat.kills = kills;
    g.alarm.open = open; g.alarm.maxLv = maxLv; g.alarm.lv = maxLv; g.alarm.x = 0;
    const r = g._settleRoute(g.meta);
    push('p4.settle.' + name, {
      name, route: r.route, title: r.title, cargoV: r.cargoV, bonus: r.bonus,
      bounty: r.bounty, seized: r.seized.slice(), seizedV: r.seizedV,
      bagLeft: g.bag.items.map(i => i.id),
    });
  }
  g.bag.items = keepItems.slice();
  g.meta.silver = keepSilver;
  g.stat.kills = keepKills;

  // ---------- P5：再开一局（种子序列 / 局数递增是否一致）----------
  g.toCamp(); G.sim(0.1, STEP);
  if (R) R.reset();          // 第二局同样归零：局数 raidNo 还在参与种子，两边仍应一致
  mark('p5.reset');
  g.ui.on.go('tan'); G.sim(0.2, STEP);
  mark('p5.opened');
  push('p5.open', {
    open: g.world.openId, diff: g.diff.id, time: g.diff.time, flint: g.hero.flint,
    raidNo: g.raidNo, hp: g.stats.maxHp, bag: bagSnap(),
  });
  push('p5.layout', {
    conts: g.containers.map(c => [c.kind, r3(c.x), r3(c.z), c.lock ? 1 : 0, c.loot.slice()]),
    spawns: g.enemies.map(e => [e.kind, r3(e.x), r3(e.z)]),
  });

  return T;
};
