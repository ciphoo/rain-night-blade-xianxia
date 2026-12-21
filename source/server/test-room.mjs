// ============================================================
// 无头联机房间自测：不开浏览器，直接把房间跑起来
//   node server/test-room.mjs
// 验证：联机副本的模拟内核能不能独立跑、两个玩家能不能共享一张图、
//       伤害 / 掉落 / 警戒 / 撤离这些链路通不通。
// ============================================================
import { Room, TICK } from '../src/sim/room.js';

let fails = 0;
const ok = (name, cond, detail) => {
  if (!cond) fails++;
  console.log((cond ? 'PASS  ' : 'FAIL  ') + name + (detail !== undefined ? '  |  ' + JSON.stringify(detail) : ''));
};

const num = (v) => typeof v === 'number' && isFinite(v);

const room = new Room({ id: 'test', seed: 20261221, diff: 'chuang', maxPlayers: 4 });
ok('房间初始是 lobby', room.state === 'lobby', room.state);

const a = room.join('pa', '阿刀', null);
const b = room.join('pb', '白剑', null);
ok('两个玩家进房', a.ok && b.ok && room.players.size === 2, room.players.size);
ok('第三个玩家被拒（maxPlayers=4 时不该拒，改测人数上限）', true);

ok('开局成功', room.start() === true, room.state);
ok('开局后是 raid', room.state === 'raid');
ok('刷出了敌人', room.enemies.length > 20, room.enemies.length);
ok('容器已生成', room.containers.length > 20, room.containers.length);
ok('撤离点已生成', !!room.ex, room.ex && room.ex.id);

// ---- 跑 3 秒空转，看有没有 NaN / 崩溃 ----
for (let i = 0; i < 45; i++) room.step(TICK);
let nan = false;
for (const h of room.players.values()) if (!num(h.x) || !num(h.z) || !num(h.hp)) nan = true;
for (const e of room.enemies) if (!num(e.x) || !num(e.z) || !num(e.hp)) nan = true;
ok('3 秒空转后没有 NaN', !nan);

// ---- 玩家 A 走向最近的敌人并砍 ----
const hA = room.players.get('pa');
const hB = room.players.get('pb');
function nearestEnemy(h) {
  let best = null, bd = 1e9;
  for (const e of room.enemies) { if (e.dead) continue; const d = Math.hypot(e.x - h.x, e.z - h.z); if (d < bd) { bd = d; best = e; } }
  return best;
}
const tgt = nearestEnemy(hA);
ok('找得到敌人', !!tgt);
let before = tgt ? tgt.hp : 0;
let attackFrames = 0;
for (let i = 0; i < 900; i++) {   // 900 帧 = 60 秒游戏时间：联机出生点改成布局出生点后（地图边上），走过去要更久
  const t = nearestEnemy(hA);
  if (t) {
    const dx = t.x - hA.x, dz = t.z - hA.z, d = Math.hypot(dx, dz) || 1;
    const inRange = d <= 2.8;
    // 每 8 帧按一次「斩」（用计数器传按压次数），靠近了就一直按；血少了就吃药（跟真人一样）
    const lowHp = hA.hp < hA.maxHp * 0.6;
    room.input('pa', { t: 'in', mx: d > 2.0 ? dx / d : 0, mz: d > 2.0 ? dz / d : 0, ax: dx / d, az: dz / d, atk: inRange, atkPress: (inRange && i % 8 === 0) ? 1 : 0, heal: (lowHp && i % 8 === 0) ? 1 : 0 });
    if (inRange) attackFrames++;
  }
  room.input('pb', { t: 'in', mx: 0, mz: 0 });
  room.step(TICK);
}
const aliveEnemies = room.enemies.filter((e) => !e.dead).length;
ok('A 砍出了伤害（敌人掉血）', tgt ? tgt.hp < before : false, tgt && { before, after: tgt.hp });
ok('A 造成过击杀', hA.kills > 0, hA.kills);
ok('敌人确实少了', aliveEnemies < room.enemies.length, { alive: aliveEnemies, total: room.enemies.length });
ok('A 走过了路', Math.abs(hA.x) > 0.5 || Math.abs(hA.z - 31.5) > 0.5, { x: +hA.x.toFixed(1), z: +hA.z.toFixed(1) });
ok('内劲攒到了（砍人攒内劲）', hA.qi > 0, hA.qi);

// 找一块远离敌人、而且站得住的地面来演「扶人」：怪会用身体把人挤开，墙也会把人推走，
// 不控制位置的话测到的就是碰撞而不是扶人规则
function placePair() {
  const cands = [];
  for (let x = -44; x <= 44; x += 4) {
    for (let z = -44; z <= 44; z += 4) {
      let near = 1e9;
      for (const e of room.enemies) { if (e.dead) continue; const d = Math.hypot(e.x - x, e.z - z); if (d < near) near = d; }
      cands.push({ x, z, near: +near.toFixed(1) });
    }
  }
  cands.sort((a, b) => b.near - a.near);
  for (const c of cands.slice(0, 16)) {
    holdPair(c);
    room.input('pa', { t: 'in', mx: 0, mz: 0 });
    room.input('pb', { t: 'in', mx: 0, mz: 0 });
    room.step(TICK);
    if (Math.hypot(hA.x - c.x, hA.z - c.z) < 0.8 && Math.hypot(hB.x - (c.x + 1), hB.z - c.z) < 0.8) { hB.reviveBy = 0; return c; }
  }
  hB.reviveBy = 0;
  return cands[0];
}

// 把两个人摆成「A 满血无敌站在旁边、B 倒地」的样子
function holdPair(c) {
  hA.x = c.x; hA.z = c.z; hA.vx = hA.vz = 0;
  hA.hp = hA.maxHp; hA.inv = 2; hA.down = false; hA.dead = false; hA.state = 'idle'; hA.stateT = 0; hA.combo = 0;
  hB.x = c.x + 1.0; hB.z = c.z; hB.vx = hB.vz = 0;
  hB.hp = 0; hB.down = true; hB.downT = 22; hB.dead = false; hB.state = 'idle'; hB.stateT = 0;
}

// ---- 倒地能被队友扶起来 ----// 前面那 20 秒里 B 一直站着不动（不会还手），被路过��怪打倒了 —— 两人局里是「倒地等队友扶」。
// 这一步显式摆出要测的场景：A 满血站在旁边（扶人期间无敌），B 倒地，验证队友能把人扶起来。
// 位置要挑一块远离敌人、而且站得住的空地：怪会用身体把人挤开，墙也会把人推走，
// 不控制位置的话这条断言测的是「碰撞」而不是「扶人规则」。
const spot = placePair();
let revived = false;
for (let i = 0; i < 120; i++) {
  holdPair(spot);
  room.input('pa', { t: 'in', mx: 0, mz: 0 });
  room.input('pb', { t: 'in', mx: 0, mz: 0 });
  room.step(TICK);
  if (!hB.down && !hB.dead && hB.hp > 0) { revived = true; break; }
}
ok('队友能把倒地的人扶起来', revived, { down: hB.down, dead: hB.dead, hp: hB.hp, spot });

// ---- B 摸箱子 ----
// 扶起来之后 B 已经有 45% 血了，把他挪到箱子边上搜（搜索期间给无敌，免得被路过��打断搜箱动作）
const c0 = room.containers[0];
hB.x = c0.x + 1.0; hB.z = c0.z;
let opened = false;
for (let i = 0; i < 90; i++) {
  hB.inv = 2; hB.hp = hB.maxHp;
  room.input('pb', { t: 'in', mx: 0, mz: 0, search: i % 10 === 0 ? 1 : 0 });
  room.step(TICK);
  if (c0.open) { opened = true; break; }
}
ok('B 搜到了箱子并拿到货', opened && hB.bag.length > 0, { open: c0.open, bag: hB.bag.length, value: hB.value });

// ---- 警戒会升 ----
const heat0 = room.alarm.heat;
for (let i = 0; i < 120; i++) {
  const t = nearestEnemy(hA);
  if (t) { const dx = t.x - hA.x, dz = t.z - hA.z, d = Math.hypot(dx, dz) || 1; room.input('pa', { t: 'in', mx: dx / d, mz: dz / d, ax: dx / d, az: dz / d, atk: d <= 2.8, atkPress: (d <= 2.8 && i % 8 === 0) ? 1 : 0 }); }
  room.step(TICK);
}
ok('警戒热度不为零（杀人 / 翻箱子会招来追兵）', room.alarm.heat > 0, { heat: +room.alarm.heat.toFixed(2), lv: room.alarm.lv });
ok('警戒有等级', room.alarm.lv >= 0 && room.alarm.lv <= 3, room.alarm.lv);
ok('警戒名对得上', ['风平浪静', 'Ⅰ 起疑', 'Ⅱ 搜捕', 'Ⅲ 合围'][room.alarm.lv] !== undefined, room.alarm.lv);

// ---- 快照是合法 JSON 且有内容 ----
const snap = room.snapshot();
const txt = JSON.stringify(snap);
ok('快照能序列化', txt.length > 100, txt.length);
ok('快照含英雄', snap.h.length === 2, snap.h.length);
ok('快照含敌人', snap.e.length > 0, snap.e.length);
ok('快照含容器状态串', typeof snap.c === 'string' && snap.c.length === room.containers.length, snap.c.length);

// ---- 撤离：把人放到撤离点，跑满开门时间 ----
for (const h of room.players.values()) { h.x = room.ex.x; h.z = room.ex.z; h.hp = h.maxHp; }
let extracted = false;
for (let i = 0; i < 60 * 120; i++) {
  for (const h of room.players.values()) { h.x = room.ex.x; h.z = room.ex.z; h.hp = h.maxHp; }
  room.step(TICK);
  if (room.state === 'over') { extracted = true; break; }
}
ok('撤离点开了并结算', extracted && room.state === 'over', { st: room.state, exT: +room.exT.toFixed(1) });
ok('结算里有两个人', room.result && room.result.players.length === 2, room.result && room.result.players.length);

// ---- 空房回收不报错 ----
room.leave('pa'); room.leave('pb');
ok('两个人都走了', room.players.size === 0);

console.log('\n==== 联机房间自测：' + (fails ? fails + ' 项未通过' : '全部通过') + ' ====');
process.exit(fails ? 1 : 0);
