// ============================================================
// 出刀朝向口径的无头自测（sim/aim.js）
//
// 跑法：node source/server/test-aim.mjs
// 覆盖：正前方优先 / 侧后 131° / 贴脸在正后 / 反向推杆 / 死敌人 / 超距 / 鼠标窄扇区不变
// ============================================================
import { pickInCone, pickEnemyFirst, angDiff, FRONT_HALF, AIM_HALF } from '../src/sim/aim.js';

let pass = 0, fail = 0;
const ok = (name, cond, extra) => {
  if (cond) { pass++; console.log('  ok   ' + name); }
  else { fail++; console.log('  FAIL ' + name + (extra ? '  ' + extra : '')); }
};
const near = (a, b, eps = 1e-6) => Math.abs(a - b) < eps;

// 约定：yaw = atan2(dx, dz)，yaw 0 = +Z 方向。敌人在 (x + sin(a)*d, z + cos(a)*d)
const enemyAt = (x, z, angDeg, dist, r = 0.5) => ({
  x: x + Math.sin(angDeg * Math.PI / 180) * dist,
  z: z + Math.cos(angDeg * Math.PI / 180) * dist,
  r, dead: false
});

const X = 10, Z = 20;

console.log('== 出刀朝向口径自测 ==');

// 1. 正前方的敌人：正前方优先圈里，必须选中
{
  const e = enemyAt(X, Z, 0, 3.2);
  const t = pickEnemyFirst([e], X, Z, 6.2, 0);
  ok('正前方 3.2m 选中', t === e);
}

// 2. 侧后 131°（旧口径 126° 锥角之外）：现在也必须能选中 —— 这是这次改动的核心
{
  const e = enemyAt(X, Z, 131, 3.1);
  const old = pickInCone([e], X, Z, 6.2, 0, 2.2, false);
  const t = pickEnemyFirst([e], X, Z, 6.2, 0);
  ok('侧后 131°：旧宽扇区选不到', old === null, 'old=' + (old ? 'hit' : 'null'));
  ok('侧后 131°：敌人优先能选中', t === e);
}

// 3. 贴脸 1.2m 在正后方：旧口径靠「贴脸豁免」本来就选中，新口径仍要选中
{
  const e = enemyAt(X, Z, 180, 1.2);
  const old = pickInCone([e], X, Z, 6.2, 0, 2.2, false);
  const t = pickEnemyFirst([e], X, Z, 6.2, 0);
  ok('贴脸 1.2m 正后：旧口径选中', old === e);
  ok('贴脸 1.2m 正后：新口径选中', t === e);
}

// 4. 正前方有敌人时，绝不转身去打侧后更近的那个（正前方优先）
{
  const front = enemyAt(X, Z, 20, 4.0);
  const side = enemyAt(X, Z, 120, 2.0);
  const t = pickEnemyFirst([front, side], X, Z, 6.2, 0);
  ok('正前方优先：选正前方那个', t === front);
}

// 5. 反向推杆（摇杆朝后、敌人在前 3.4m）：敌人优先要能转身打
{
  const e = enemyAt(X, Z, 180, 3.4);   // 敌人相对 yaw=0 在正后，也就是相对「朝后推杆」在正前
  const t = pickEnemyFirst([e], X, Z, 6.2, Math.PI);   // yaw = π = 朝 -Z
  ok('反向推杆：转身打敌人', t === e);
}

// 6. 死敌人不算，超距的不算
{
  const dead = enemyAt(X, Z, 0, 2.0); dead.dead = true;
  ok('死敌人不选', pickEnemyFirst([dead], X, Z, 6.2, 0) === null);
  const far = enemyAt(X, Z, 0, 8.0);
  ok('超距 8m 不选', pickEnemyFirst([far], X, Z, 6.2, 0) === null);
}

// 7. 鼠标指向优先：窄扇区口径必须原样不变（131° 的敌人点不到）
{
  const e = enemyAt(X, Z, 131, 3.1);
  ok('鼠标窄扇区：131° 选不到', pickInCone([e], X, Z, 7.5, 0, AIM_HALF, true) === null);
  const near2 = enemyAt(X, Z, 30, 3.1);
  ok('鼠标窄扇区：30° 能选中', pickInCone([near2], X, Z, 7.5, 0, AIM_HALF, true) === near2);
}

// 8. 常量与角度差自洽
{
  ok('angDiff 符号正确', near(angDiff(0, Math.PI / 2), Math.PI / 2));
  ok('angDiff 跨 ±π 正确', near(angDiff(-3.0, 3.0), 6.0 - 2 * Math.PI) || near(angDiff(-3.0, 3.0), 6.283185307179586 - 6.283185307179586) || Math.abs(angDiff(-3.0, 3.0) - (6.283185307179586 - 2 * Math.PI)) < 1e-9, 'v=' + angDiff(-3.0, 3.0));
  ok('FRONT_HALF 在 AIM_HALF 与旧宽扇区之间', FRONT_HALF > AIM_HALF && FRONT_HALF < 2.2);
}

console.log('== 结果：' + pass + ' / ' + (pass + fail) + (fail ? '（有失败）' : ' 全绿') + ' ==');
process.exit(fail ? 1 : 0);
