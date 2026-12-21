// ============================================================
// 出刀朝向口径（单机与联机共用同一份，行为必须一致）
//
// 桌面：按住鼠标 = 鼠标指向优先（窄扇区，鼠标说了算，点了谁打谁）
// 触屏 / 键盘（没有鼠标指向）：敌人优先
//   1) 正前方约 ±77° 里最近的那个 —— 不背对眼前的敌人
//   2) 正前方没有，就转向范围内最近的敌人（不限方向）
//
// 为什么要有第 2 步：手机没有独立瞄准，摇杆推着走的时候刀只能朝走的方向砍，
// 侧后（>126°）和身后的敌人根本砍不到，跑起来想回身砍一刀也砍空。
// 第 2 步让它「朝哪砍」和「砍到谁」永远一致 —— 暗黑那套点谁打谁的自动转向。
//
// 原来的口径在单机 game.js 和联机 sim/room.js 里各写了一份（叫 _nearest），
// 这里抽成一份，两边都改成调它，免得以后两边手感对不上。
// ============================================================

const TAU = Math.PI * 2;

// 角度差（a → b 的最短夹角，-π..π）：与 game.js / objects.js 的 angDiff 同口径
export const angDiff = (a, b) => { let d = (b - a) % TAU; if (d > Math.PI) d -= TAU; else if (d < -Math.PI) d += TAU; return d; };

// 鼠标瞄准的窄扇区（约 ±63°）：鼠标指哪儿就打哪儿，扇区外的一律不碰
export const AIM_HALF = 1.1;
// 无鼠标时的旧宽扇区（约 ±126°），保留给旧口径（纯移动方向出刀）
export const WIDE_HALF = 2.2;
// 敌人优先的第一圈：正前方约 ±77°，这一圈里只认正前方
export const FRONT_HALF = 1.35;
// 贴脸豁免：这么近的敌人就算不在扇区里也算数（贴身时不该砍空）
export const CLOSE = 1.7;

// 朝向角：整个游戏的约定是 yaw = atan2(dx, dz)，前冲向量 = (sin(yaw), cos(yaw))
// （见 game.js 的 turnTo(h.yaw, atan2(wx, wz)) 与 lungeX/lungeZ）
// 第十批之前，瞄准那几处误写成 atan2(dz, dx)，等于鼠标指向整体偏了 90°，
// 这里给一个单一入口，别再写反
export const yawTo = (dx, dz) => Math.atan2(dx, dz);

// 扇形里最近的敌人（strict = true 时不给贴脸豁免，只认扇区里的）
export function pickInCone(list, x, z, range, yaw, half, strict) {
  let best = null, bs = 1e9;
  for (const e of list) {
    if (e.dead) continue;
    const dx = e.x - x, dz = e.z - z, d = Math.hypot(dx, dz);
    if (d > range + e.r) continue;
    const a = Math.abs(angDiff(yaw, Math.atan2(dx, dz)));
    if (a > half && (strict || d > CLOSE)) continue;
    const s = d + a * 1.5;
    if (s < bs) { bs = s; best = e; }
  }
  return best;
}

// 敌人优先（没有鼠标指向时用这个口径）
//   1) 正前方 FRONT_HALF 之内最近的那个
//   2) 正前方没有 → 范围内最近的敌人（不限方向；贴脸的也算）
export function pickEnemyFirst(list, x, z, range, yaw) {
  const front = pickInCone(list, x, z, range, yaw, FRONT_HALF, true);
  if (front) return front;
  let best = null, bs = 1e9;
  for (const e of list) {
    if (e.dead) continue;
    const dx = e.x - x, dz = e.z - z, d = Math.hypot(dx, dz);
    if (d > range + e.r) continue;
    const a = Math.abs(angDiff(yaw, Math.atan2(dx, dz)));
    const s = d + (a > FRONT_HALF ? 0.5 : 0);   // 差不多近的时候优先偏前方的那个
    if (s < bs) { bs = s; best = e; }
  }
  return best;
}
