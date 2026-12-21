import * as THREE from 'three';
import { RIGHT, FWD } from './sim/iso.js';

export { RIGHT, FWD };

// ============================================================
// 等轴相机（斜 45°、俯角 48°）+ 输入状态
// 屏幕上方 = 东北，屏幕右方 = 东南；X 东、Z 南、Y 上
// 方向基向量 RIGHT / FWD 现在住在 sim/iso.js —— 纯数学，服务端与客户端共用同一份
// ============================================================
export const PITCH = 48 * Math.PI / 180;

export class IsoCam {
  constructor(camera) {
    this.cam = camera; this.fx = 0; this.fz = 0; this.dist = 30; this.fogK = 23 / 30; this.zoom = 1; this.zoomT = 1; this.shake = 0; this.kickX = 0; this.kickZ = 0; this.t = 0;
  }
  resize(aspect) {
    this.cam.aspect = aspect;
    // 第七批：世界 96m×96m → 128m×128m，镜头再拉远一档，可视范围跟着放大
    //   竖屏手机 48 → 56 / 平板 32 → 40 / 桌面 23 → 29 / 横屏手机 23 → 26
    this.dist = aspect < 0.75 ? 56 : aspect < 1.2 ? 40 : aspect < 2.0 ? 29 : 26;
    this.fogK = 23 / this.dist;   // 雾密度 = 0.011 × fogK：镜头拉远后地面观感不变（main.js 里按这个换算）
    this.cam.fov = 30; this.cam.near = 2; this.cam.far = 420; this.cam.updateProjectionMatrix();
  }
  follow(x, z, dt, snap) {
    const k = snap ? 1 : 1 - Math.exp(-5.5 * dt);
    this.fx += (x - this.fx) * k; this.fz += (z - this.fz) * k;
  }
  kick(x, z, k) { this.kickX += x * k; this.kickZ += z * k; }
  apply(dt) {
    this.t += dt;
    this.shake = Math.max(0, this.shake - dt * 2.6);
    this.zoom += (this.zoomT - this.zoom) * (1 - Math.exp(-3 * dt));
    const d = this.dist * this.zoom, c = Math.cos(PITCH), s = Math.sin(PITCH), t = this.t;
    const sk = this.shake * this.shake;
    const ox = (Math.sin(t * 71) + Math.sin(t * 113)) * 0.16 * sk + this.kickX, oz = (Math.cos(t * 83) + Math.sin(t * 97)) * 0.16 * sk + this.kickZ;
    const kk = Math.exp(-14 * dt); this.kickX *= kk; this.kickZ *= kk;
    const tx = this.fx + ox, tz = this.fz + oz;
    this.cam.position.set(tx - FWD.x * c * d, s * d, tz - FWD.z * c * d);
    this.cam.lookAt(tx, 0.9, tz);
    this.cam.updateMatrixWorld();
  }
}

/* 输入状态：键盘 / 浮动摇杆合成方向；斩是「按下出刀、按住蓄力」，闪 / 搜 / 药 / 绝 / 用是「按一下」 */
export class Input {
  constructor() {
    this.ix = 0; this.iy = 0; this.atk = false; this.atkPressed = false; this.dash = false; this.search = false; this.heal = false; this.ult = false;
    this.use = false;   // 第六批：「用」——推箱当掩体 / 给竹丛和箱子点火
    this.keys = {}; this.stick = { on: false, id: -1, x0: 0, y0: 0, dx: 0, dy: 0 };
    this.mouse = { x: 0, y: 0, down: false, moved: -9 }; this.touch = false; this.t = 0;
  }
  frame(dt) {
    this.t += dt;
    const k = this.keys; let x = 0, y = 0;
    if (k.KeyA || k.ArrowLeft) x -= 1; if (k.KeyD || k.ArrowRight) x += 1;
    if (k.KeyW || k.ArrowUp) y += 1; if (k.KeyS || k.ArrowDown) y -= 1;
    if (this.stick.on) { x = this.stick.dx; y = -this.stick.dy; }
    const l = Math.hypot(x, y); if (l > 1) { x /= l; y /= l; }
    this.ix = x; this.iy = y;
  }
  // 鼠标按住出刀时按鼠标指向，否则自动瞄准最近的敌人
  get aim() { return this.mouse.down && this.t - this.mouse.moved < 2; }
}