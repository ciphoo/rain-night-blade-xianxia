import * as THREE from 'three';

// ============================================================
// 镜头：低机位跟随 + 软锁定（镜头缓慢转到「主角 → 敌群」方向）+ 事件镜头
// 摇杆输入是相机相对的：屏幕上方 = 镜头朝向。
// ============================================================
const TAU = Math.PI * 2;
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const lerp = (a, b, t) => a + (b - a) * t;
const angDiff = (a, b) => { let d = (b - a) % TAU; if (d > Math.PI) d -= TAU; if (d < -Math.PI) d += TAU; return d; };
const RCAM = 18.0;   // 相机不许跑出竹林太远

export class CamRig {
  constructor(gfx) {
    this.g = gfx; this.cam = gfx.camera;
    this.focus = new THREE.Vector3(0, 0, 2);
    this.yaw = Math.PI;                 // 镜头看向的方向：π = 朝 -Z
    this.pos = new THREE.Vector3(0, 3, 9); this.look = new THREE.Vector3(0, 1.2, 0); this.fov = 46;
    this.trauma = 0; this.kickV = new THREE.Vector3(); this.fovP = 0; this.t = 0;
    this.cine = null; this.focusDist = 8; this.portrait = false;
    this._p = new THREE.Vector3(); this._l = new THREE.Vector3(); this._cp = new THREE.Vector3(); this._cl = new THREE.Vector3();
    this._base = { D: 7.4, H: 2.9, F: 46, LY: 1.25 };
  }
  // 相机相对输入 → 世界方向（地面）
  toWorld(ix, iz, out) {
    const s = Math.sin(this.yaw), c = Math.cos(this.yaw);
    out.x = -c * ix - s * iz; out.z = s * ix - c * iz; return out;
  }
  // 世界方向 → 相机相对输入（机器人测试用，走的还是真实输入通道）
  toInput(wx, wz, out) {
    const s = Math.sin(this.yaw), c = Math.cos(this.yaw);
    out.x = -c * wx + s * wz; out.z = -s * wx - c * wz; return out;
  }
  shake(a) { this.trauma = Math.min(1, this.trauma + a); }
  kick(dx, dz, a) { this.kickV.x += dx * a; this.kickV.z += dz * a; }
  punch(a) { this.fovP += a; }
  // 事件镜头：fn(u, t, pos, look, rig) 写入 pos / look，返回 fov
  shot(dur, fn, opt) {
    opt = opt || {};
    this.cine = { t: 0, dur, fn, in: opt.in === undefined ? 0.5 : opt.in, out: opt.out === undefined ? 0.6 : opt.out };
  }
  endShot() { this.cine = null; }
  snap() { this.trauma = 0; this.kickV.set(0, 0, 0); this.fovP = 0; }
  // S: { hx, hz, hvx, hvz, hyaw, lock, tx, tz, boss, zoom, fovAdd, mode }
  update(rdt, S) {
    this.t += rdt;
    const P = this.portrait = this.g.w / this.g.h < 0.8;
    let D = P ? 9.6 : 7.4, H = P ? 4.3 : 2.9, F = P ? 54 : 46, LY = P ? 1.0 : 1.25;
    if (S.boss) { D *= 1.14; H *= 1.12; }
    D *= S.zoom || 1; F += S.fovAdd || 0;
    this._base.D = D; this._base.H = H; this._base.F = F; this._base.LY = LY;
    const p = this._p, l = this._l;
    if (S.mode === 'title') {
      const a = 0.394 + Math.sin(this.t * 0.1) * (P ? 0.12 : 0.3), r = P ? 5.6 : 4.6;
      p.set(S.hx + Math.sin(a) * r, 0.95 + Math.sin(this.t * 0.07) * 0.1, S.hz + Math.cos(a) * r);
      l.set(S.hx - 0.5 * Math.cos(a), 1.5, S.hz + 0.5 * Math.sin(a)); F = P ? 46 : 40;
      this.focus.set(S.hx, 0, S.hz); this.yaw = Math.PI;
    } else {
      const k = 1 - Math.exp(-6 * rdt);
      let fx = S.hx + S.hvx * 0.16, fz = S.hz + S.hvz * 0.16;
      if (S.lock) { fx = lerp(fx, S.tx, 0.16); fz = lerp(fz, S.tz, 0.16); }
      this.focus.x += (fx - this.focus.x) * k; this.focus.z += (fz - this.focus.z) * k;
      if (S.lock) {
        const want = Math.atan2(S.tx - S.hx, S.tz - S.hz), d = angDiff(this.yaw, want), dz = P ? 0.3 : 0.42;
        if (Math.abs(d) > dz) {
          const tgt = want - Math.sign(d) * dz;
          this.yaw += clamp(angDiff(this.yaw, tgt) * (1 - Math.exp(-2.4 * rdt)), -0.9 * rdt, 0.9 * rdt);
        }
      }
      const sy = Math.sin(this.yaw), cy = Math.cos(this.yaw);
      p.set(this.focus.x - sy * D, H, this.focus.z - cy * D);
      l.set(this.focus.x + sy * 2.2, LY, this.focus.z + cy * 2.2);
      const r = Math.hypot(p.x, p.z);
      if (r > RCAM) { p.x *= RCAM / r; p.z *= RCAM / r; p.y += (r - RCAM) * 0.35; }
    }
    // 事件镜头混合
    let w = 0, cf = F;
    if (this.cine) {
      const c = this.cine; c.t += rdt;
      const u = clamp(c.t / c.dur, 0, 1);
      cf = c.fn(u, c.t, this._cp, this._cl, this) || F;
      w = Math.min(1, c.t / Math.max(1e-3, c.in));
      if (c.t > c.dur - c.out) w = Math.min(w, Math.max(0, (c.dur - c.t) / c.out));
      w = w * w * (3 - 2 * w);
      if (c.t >= c.dur) { this.cine = null; w = 0; }
    }
    this.pos.lerpVectors(p, this._cp, w); this.look.lerpVectors(l, this._cl, w); this.fov = lerp(F, cf, w);
    // 震动 / 冲击 / FOV 冲击
    const s = this.trauma * this.trauma, t = this.t;
    this.trauma = Math.max(0, this.trauma - rdt * 1.9);
    const nx = (Math.sin(t * 57.1) + Math.sin(t * 31.7 + 2.0)) * 0.5, ny = (Math.sin(t * 49.3 + 1.1) + Math.sin(t * 27.9 + 4.0)) * 0.5, nr = Math.sin(t * 43.7 + 0.7);
    const kd = Math.exp(-13 * rdt); this.kickV.multiplyScalar(kd);
    this.fovP *= Math.exp(-9 * rdt);
    const cam = this.cam;
    cam.position.set(this.pos.x + this.kickV.x + nx * s * 0.34, this.pos.y + ny * s * 0.26, this.pos.z + this.kickV.z + nx * s * 0.2);
    cam.fov = this.fov + this.fovP + ny * s * 1.2;
    cam.updateProjectionMatrix();
    cam.lookAt(this.look.x + ny * s * 0.12, this.look.y + nx * s * 0.1, this.look.z);
    cam.rotateZ(nr * s * 0.035);
    this.focusDist = Math.hypot(S.hx - this.pos.x, 1.2 - this.pos.y, S.hz - this.pos.z);
  }
}
