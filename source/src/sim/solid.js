// ============================================================
// 碰撞与视线判定（纯逻辑，服务端与客户端共用）
// map.js 的 World 和联机房间 sim/room.js 都用这一份，
// 保证「服务器算的碰撞」和「客户端算的碰撞」逐位一致。
// ============================================================

/* 把碰撞体铺成一张扁平表：x0,z0,x1,z1 连续存，heroPass 单独存一张字节表。
   原来逐对象读属性会退化成多态，铺平后是单态的（第七批的实测结论）。 */
export function makeFlat(solids) {
  const n = solids.length;
  let A = null, P = null;
  if (A === null) A = new Float64Array(Math.max(1024, n * 8));
  if (P === null) P = new Uint8Array(Math.max(256, n * 2));
  for (let i = 0, j = 0; i < n; i++) {
    const s = solids[i];
    A[j++] = s.x0; A[j++] = s.z0; A[j++] = s.x1; A[j++] = s.z1;
    P[i] = s.heroPass ? 1 : 0;
  }
  return { A, P, n };
}

/* 把 o（带 x/z 的对象）推出所有碰撞体。hero=true 时跳过 heroPass 的体（断茬只绊敌人不挡主角）。 */
export function pushOutFlat(F, o, r, hero, lim) {
  if (o.x < -lim) o.x = -lim; else if (o.x > lim) o.x = lim;
  if (o.z < -lim) o.z = -lim; else if (o.z > lim) o.z = lim;
  const A = F.A, P = F.P, n = F.n, r2 = r * r;
  let ox = o.x, oz = o.z;
  for (let it = 0; it < 2; it++) for (let i = 0, j = 0; i < n; i++, j += 4) {
    if (hero && P[i]) continue;
    const x0 = A[j], z0 = A[j + 1], x1 = A[j + 2], z1 = A[j + 3];
    const cx = ox < x0 ? x0 : ox > x1 ? x1 : ox, cz = oz < z0 ? z0 : oz > z1 ? z1 : oz;
    const dx = ox - cx, dz = oz - cz, d2 = dx * dx + dz * dz;
    if (d2 >= r2) continue;
    if (d2 > 1e-8) { const d = Math.sqrt(d2), k = (r - d) / d; ox += dx * k; oz += dz * k; }
    else {
      const l = ox - x0, rr = x1 - ox, t = oz - z0, b = z1 - oz, m = Math.min(l, rr, t, b);
      if (m === l) ox = x0 - r; else if (m === rr) ox = x1 + r; else if (m === t) oz = z0 - r; else oz = z1 + r;
    }
  }
  o.x = ox; o.z = oz;
  return o;
}

/* 两点之间有没有被「挡视线」的墙挡住 */
export function sightClear(list, x0, z0, x1, z1) {
  const dx = x1 - x0, dz = z1 - z0;
  for (const s of list) {
    let t0 = 0, t1 = 1;
    if (Math.abs(dx) < 1e-9) { if (x0 < s.x0 || x0 > s.x1) continue; }
    else { let a = (s.x0 - x0) / dx, b = (s.x1 - x0) / dx; if (a > b) { const q = a; a = b; b = q; } if (a > t0) t0 = a; if (b < t1) t1 = b; if (t0 > t1) continue; }
    if (Math.abs(dz) < 1e-9) { if (z0 < s.z0 || z0 > s.z1) continue; }
    else { let a = (s.z0 - z0) / dz, b = (s.z1 - z0) / dz; if (a > b) { const q = a; a = b; b = q; } if (a > t0) t0 = a; if (b < t1) t1 = b; if (t0 > t1) continue; }
    return false;
  }
  return true;
}

/* 从 (x,z) 沿 (dx,dz) 走多远会撞上挡视线的墙（用来裁剪视野扇形） */
export function rayDist(list, x, z, dx, dz, maxD) {
  let best = maxD;
  for (const s of list) {
    let t0 = 0, t1 = best;
    if (Math.abs(dx) < 1e-9) { if (x < s.x0 || x > s.x1) continue; }
    else { let a = (s.x0 - x) / dx, b = (s.x1 - x) / dx; if (a > b) { const q = a; a = b; b = q; } if (a > t0) t0 = a; if (b < t1) t1 = b; if (t0 > t1) continue; }
    if (Math.abs(dz) < 1e-9) { if (z < s.z0 || z > s.z1) continue; }
    else { let a = (s.z0 - z) / dz, b = (s.z1 - z) / dz; if (a > b) { const q = a; a = b; b = q; } if (a > t0) t0 = a; if (b < t1) t1 = b; if (t0 > t1) continue; }
    if (t0 < best) best = t0;
  }
  return best;
}
