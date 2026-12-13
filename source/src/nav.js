// ============================================================
// 网格寻路：1m 格子，A* + 视线拉直。碰撞体是轴对齐矩形。
// ============================================================
export class Nav {
  constructor(half, solids, rad) {
    this.half = half; const n = this.n = half * 2; this.rad = rad;
    this.block = new Uint8Array(n * n);
    this.rebuild(solids);
    this.g = new Float32Array(n * n); this.f = new Float32Array(n * n); this.from = new Int32Array(n * n); this.mark = new Uint32Array(n * n); this.stamp = 0; this.heap = [];
  }
  // 每局换布局后重新铺一遍阻挡格（网格尺寸不变，缓冲区复用）。
  // 第六批：给了 r（{x0,z0,x1,z1}）就只重算这一块 —— 砍倒一棵树 / 推走一只箱子时不必把 9216 个格子全查一遍
  rebuild(solids, r) {
    const half = this.half, n = this.n, rad = this.rad, block = this.block;
    let ix0 = 0, ix1 = n - 1, iz0 = 0, iz1 = n - 1;
    if (r) {
      const m = rad + 1;
      ix0 = Math.max(0, Math.floor(r.x0 - m + half)); ix1 = Math.min(n - 1, Math.floor(r.x1 + m + half));
      iz0 = Math.max(0, Math.floor(r.z0 - m + half)); iz1 = Math.min(n - 1, Math.floor(r.z1 + m + half));
    }
    for (let iz = iz0; iz <= iz1; iz++) for (let ix = ix0; ix <= ix1; ix++) {
      const x = ix - half + 0.5, z = iz - half + 0.5;
      let b = 0;
      if (Math.abs(x) > half - 1.2 || Math.abs(z) > half - 1.2) b = 1;
      else for (const s of solids) { if (x > s.x0 - rad && x < s.x1 + rad && z > s.z0 - rad && z < s.z1 + rad) { b = 1; break; } }
      block[iz * n + ix] = b;
    }
  }
  // 从 (sx,sz) 出发能不能走到 (tx,tz)：物件系统用它判断「这根倒木会不会把路彻底堵死」
  linked(sx, sz, tx, tz) {
    const n = this.n, s = this.near(sx, sz), t = this.near(tx, tz);
    if (s < 0 || t < 0) return false;
    if (s === t) return true;
    const seen = this._seen || (this._seen = new Uint8Array(n * n)); seen.fill(0);
    const st = [s]; seen[s] = 1;
    while (st.length) {
      const c = st.pop(), cx = c % n, cz = (c / n) | 0;
      for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) {
        if (!dx && !dz) continue;
        const jx = cx + dx, jz = cz + dz; if (jx < 0 || jz < 0 || jx >= n || jz >= n) continue;
        const j = jz * n + jx; if (this.block[j] || seen[j]) continue;
        if (dx && dz && (this.block[cz * n + jx] || this.block[jz * n + cx])) continue;
        if (j === t) return true;
        seen[j] = 1; st.push(j);
      }
    }
    return false;
  }
  cell(x, z) { const n = this.n, h = this.half, ix = Math.floor(x + h), iz = Math.floor(z + h); return (ix < 0 || iz < 0 || ix >= n || iz >= n) ? -1 : iz * n + ix; }
  walk(x, z) { const c = this.cell(x, z); return c >= 0 && !this.block[c]; }
  center(c) { return { x: (c % this.n) - this.half + 0.5, z: ((c / this.n) | 0) - this.half + 0.5 }; }
  // 离 (x,z) 最近的可走格（本身可走就返回自己）
  near(x, z) {
    const n = this.n, h = this.half;
    let ix = Math.max(0, Math.min(n - 1, Math.floor(x + h))), iz = Math.max(0, Math.min(n - 1, Math.floor(z + h)));
    if (!this.block[iz * n + ix]) return iz * n + ix;
    for (let r = 1; r < 9; r++) {
      let best = -1, bd = 1e9;
      for (let dz = -r; dz <= r; dz++) for (let dx = -r; dx <= r; dx++) {
        if (Math.max(Math.abs(dx), Math.abs(dz)) !== r) continue;
        const jx = ix + dx, jz = iz + dz; if (jx < 0 || jz < 0 || jx >= n || jz >= n || this.block[jz * n + jx]) continue;
        const d = dx * dx + dz * dz; if (d < bd) { bd = d; best = jz * n + jx; }
      }
      if (best >= 0) return best;
    }
    return -1;
  }
  // 两点间直线是否全程可走（按 0.3m 采样）
  los(x0, z0, x1, z1) {
    const d = Math.hypot(x1 - x0, z1 - z0), n = Math.max(1, Math.ceil(d / 0.3));
    for (let i = 0; i <= n; i++) { const t = i / n; if (!this.walk(x0 + (x1 - x0) * t, z0 + (z1 - z0) * t)) return false; }
    return true;
  }
  // 返回拉直后的路点数组（不含起点），找不到返回 null
  path(sx, sz, tx, tz) {
    const n = this.n, h = this.half, s = this.near(sx, sz), t = this.near(tx, tz);
    if (s < 0 || t < 0) return null;
    if (s === t) return [{ x: tx, z: tz }];
    const st = ++this.stamp, g = this.g, f = this.f, from = this.from, mark = this.mark, heap = this.heap; heap.length = 0;
    const tix = t % n, tiz = (t / n) | 0;
    const hf = (c) => { const dx = Math.abs((c % n) - tix), dz = Math.abs(((c / n) | 0) - tiz); return dx + dz + (Math.SQRT2 - 2) * Math.min(dx, dz); };
    g[s] = 0; f[s] = hf(s); from[s] = -1; mark[s] = st; this._push(s);
    let found = false, guard = 0;
    // 网格从 72×72 放大到 96×96（第五批），一次 A* 可能弹出更多格子，搜索上限跟着放大
    while (heap.length && guard++ < 240000) {
      const c = this._pop(); if (c === t) { found = true; break; }
      const cx = c % n, cz = (c / n) | 0, gc = g[c];
      for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) {
        if (!dx && !dz) continue;
        const jx = cx + dx, jz = cz + dz; if (jx < 0 || jz < 0 || jx >= n || jz >= n) continue;
        const j = jz * n + jx; if (this.block[j]) continue;
        if (dx && dz && (this.block[cz * n + jx] || this.block[jz * n + cx])) continue;
        const ng = gc + (dx && dz ? Math.SQRT2 : 1);
        if (mark[j] === st && ng >= g[j]) continue;
        g[j] = ng; f[j] = ng + hf(j); from[j] = c; mark[j] = st; this._push(j);
      }
    }
    if (!found) return null;
    const pts = []; for (let c = t; c >= 0; c = from[c]) pts.push(this.center(c));
    pts.reverse();
    if (this.walk(tx, tz)) pts[pts.length - 1] = { x: tx, z: tz };
    const out = [], a0 = this.center(s); let ax = a0.x, az = a0.z, i = 0;
    while (i < pts.length) {
      let j = Math.min(pts.length - 1, i + 14);
      while (j > i && !this.los(ax, az, pts[j].x, pts[j].z)) j--;
      out.push(pts[j]); ax = pts[j].x; az = pts[j].z; i = j + 1;
    }
    return out;
  }
  _push(c) { const h = this.heap, f = this.f; let i = h.length; h.push(c); while (i > 0) { const p = (i - 1) >> 1; if (f[h[p]] <= f[c]) break; h[i] = h[p]; i = p; } h[i] = c; }
  _pop() {
    const h = this.heap, f = this.f, top = h[0], last = h.pop();
    if (h.length) { let i = 0; const n = h.length; for (;;) { let k = i * 2 + 1; if (k >= n) break; if (k + 1 < n && f[h[k + 1]] < f[h[k]]) k++; if (f[h[k]] >= f[last]) break; h[i] = h[k]; i = k; } h[i] = last; }
    return top;
  }
}