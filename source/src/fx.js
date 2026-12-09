import * as THREE from 'three';
import { Billboards } from './gfx.js';

/* ============================================================
 * 特效：刀光 / 地面预警 / 冲击波 / 火星 / 墨雾 / 光柱
 * 全部走对象池，运行期不产生新材质和几何体。
 * ============================================================ */

function arcGeo(a0, a1, r0, r1, n) {
  const pos = [], uv = [], idx = [];
  for (let i = 0; i <= n; i++) {
    const t = i / n, a = a0 + (a1 - a0) * t, s = Math.sin(a), c = Math.cos(a);
    pos.push(s * r0, 0, c * r0, s * r1, 0, c * r1); uv.push(t, 0, t, 1);
    if (i < n) { const k = i * 2; idx.push(k, k + 1, k + 2, k + 1, k + 3, k + 2); }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx); return g;
}
function ringGeo(n) {
  const pos = [0, 0, 0], uv = [0, 0], idx = [];
  for (let i = 0; i <= n; i++) { const a = i / n * Math.PI * 2; pos.push(Math.sin(a), 0, Math.cos(a)); uv.push(i / n, 1); }
  for (let i = 1; i <= n; i++) idx.push(0, i, i + 1);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx); return g;
}
const ARC = arcGeo(-1.3, 1.3, 0.45, 1.0, 24);
const FULL = arcGeo(-1.3, 1.3, 0.0, 1.0, 24);
const RING = ringGeo(44);
function boxGeo() {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute([-0.5, 0, 0, 0.5, 0, 0, 0.5, 0, 1, -0.5, 0, 1], 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, 1, 0, 1, 1, 0, 1], 2));
  g.setIndex([0, 1, 2, 0, 2, 3]); return g;
}
const BOX = boxGeo();

const VS = 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }';
const FS = `
  uniform float uT, uMode, uDir, uAlpha; uniform vec3 uCol; varying vec2 vUv;
  void main(){
    float a = 0.0, r = clamp(vUv.y, 0.0, 1.0);
    if (uMode < 0.5) {              /* 刀光：亮头沿弧扫过，尾部拖淡 */
      float u = uDir > 0.0 ? vUv.x : 1.0 - vUv.x;
      float head = uT * 1.3;
      float body = smoothstep(head - 0.95, head, u) * (1.0 - smoothstep(head, head + 0.04, u));
      float rad = pow(r, 1.6) * (1.0 - smoothstep(0.93, 1.0, r));
      a = body * rad * (1.0 - smoothstep(0.6, 1.0, uT));
      gl_FragColor = vec4(uCol * (0.5 + 1.1 * r * r * r), a * 0.8);
      return;
    } else if (uMode < 1.5) {       /* 冲击波：外扩的细环 */
      a = smoothstep(0.72, 0.93, r) * (1.0 - smoothstep(0.96, 1.0, r)) * (1.0 - uT) * (1.0 - uT);
    } else if (uMode < 2.5) {       /* 预警：外沿闪烁 + 内部渐实 */
      float rim = smoothstep(0.88, 0.95, r) * (1.0 - smoothstep(0.985, 1.0, r));
      float fill = r * 0.11 * (0.35 + 0.65 * uT);
      a = (rim * 0.5 * (0.65 + 0.35 * sin(uT * 46.0)) + fill) * uAlpha;
    } else {                        /* 矩形预警（掌风）：两侧与远端描边 */
      float rr = max(abs(vUv.x - 0.5) * 2.0, vUv.y);
      float rim = smoothstep(0.80, 0.92, rr) * (1.0 - smoothstep(0.985, 1.0, rr));
      float fill = (0.05 + vUv.y * 0.13) * (0.35 + 0.65 * uT);
      a = (rim * 0.75 * (0.65 + 0.35 * sin(uT * 46.0)) + fill) * uAlpha;
    }
    gl_FragColor = vec4(uCol, a);
  }`;

export class FX {
  constructor(gfx) {
    this.gfx = gfx; this.scene = gfx.scene;
    this.ink = new Billboards(260, false, 1.2); this.scene.add(this.ink.mesh);
    this.items = []; this.pool = { arc: [], full: [], ring: [], box: [] };
    this.parts = []; this.beams = [];
  }
  _mesh(kind) {
    let m = this.pool[kind].pop();
    if (!m) {
      const mat = new THREE.ShaderMaterial({
        uniforms: { uT: { value: 0 }, uCol: { value: new THREE.Color(1, 1, 1) }, uDir: { value: 1 }, uMode: { value: 0 }, uAlpha: { value: 1 } },
        vertexShader: VS, fragmentShader: FS, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, fog: false
      });
      m = new THREE.Mesh(kind === 'arc' ? ARC : kind === 'full' ? FULL : kind === 'box' ? BOX : RING, mat);
      m.frustumCulled = false; m.rotation.order = 'YXZ'; m.renderOrder = kind === 'ring' ? 6 : 16;
    }
    this.scene.add(m); return m;
  }
  _push(kind, m, dur, mode, col, alpha) {
    const u = m.material.uniforms;
    u.uMode.value = mode; u.uCol.value.setRGB(col[0], col[1], col[2]); u.uT.value = 0; u.uAlpha.value = alpha === undefined ? 1 : alpha;
    const it = { m, t: 0, dur, kind }; this.items.push(it); return it;
  }
  /* 刀光：dir=+1 从右往左扫，-1 反之；tilt 绕前向轴倾斜（π/2 = 竖劈） */
  slash(x, y, z, yaw, reach, dir, tilt, col, dur) {
    const m = this._mesh('arc'); m.position.set(x, y, z); m.rotation.set(0, yaw, tilt || 0); m.scale.setScalar(reach);
    m.material.uniforms.uDir.value = dir;
    return this._push('arc', m, dur || 0.2, 0, col || [0.75, 0.9, 1.0]);
  }
  warnCircle(x, z, r, dur, col) { const m = this._mesh('ring'); m.position.set(x, 0.045, z); m.rotation.set(0, 0, 0); m.scale.setScalar(r); return this._push('ring', m, dur, 2, col || [1.0, 0.16, 0.08]); }
  warnBox(x, z, yaw, width, length, dur, col) { const m = this._mesh("box"); m.position.set(x, 0.045, z); m.rotation.set(0, yaw, 0); m.scale.set(width, 1, length); return this._push("box", m, dur, 3, col || [1.0, 0.16, 0.08]); }
  warnArc(x, z, yaw, reach, dur, col) { const m = this._mesh('full'); m.position.set(x, 0.045, z); m.rotation.set(0, yaw, 0); m.scale.setScalar(reach); return this._push('full', m, dur, 2, col || [1.0, 0.16, 0.08]); }
  shock(x, z, r0, r1, dur, col) { const m = this._mesh('ring'); m.position.set(x, 0.06, z); m.rotation.set(0, 0, 0); const it = this._push('ring', m, dur, 1, col || [0.8, 0.9, 1.0]); it.r0 = r0; it.r1 = r1; return it; }
  cancel(it) { if (it && !it.dead) { it.dead = true; it.t = it.dur; } }
  /* 火星（加色） */
  burst(x, y, z, n, col, speed, life, size, grav) {
    for (let i = 0; i < n; i++) {
      const a = Math.random() * 6.283, e = Math.random() * 1.3 - 0.25, s = speed * (0.35 + Math.random() * 0.85);
      this.parts.push({ x, y, z, vx: Math.cos(a) * Math.cos(e) * s, vy: Math.sin(e) * s + 1.2, vz: Math.sin(a) * Math.cos(e) * s, life: life * (0.5 + Math.random() * 0.7), max: life, size: size * (0.5 + Math.random() * 0.9), r: col[0], g: col[1], b: col[2], a: 1, grav: grav === undefined ? 9 : grav, drag: 2.0, ink: false, grow: 0 });
    }
  }
  /* 定向火星：沿某个方向喷（刀光溅射、箭矢命中） */
  spray(x, y, z, dx, dy, dz, n, col, speed, life, size, spread) {
    for (let i = 0; i < n; i++) {
      const sp = spread === undefined ? 0.6 : spread;
      const vx = dx + (Math.random() - 0.5) * sp, vy = dy + (Math.random() - 0.5) * sp, vz = dz + (Math.random() - 0.5) * sp;
      const s = speed * (0.4 + Math.random() * 0.8);
      this.parts.push({ x, y, z, vx: vx * s, vy: vy * s, vz: vz * s, life: life * (0.5 + Math.random() * 0.7), max: life, size: size * (0.5 + Math.random() * 0.9), r: col[0], g: col[1], b: col[2], a: 1, grav: 7, drag: 2.4, ink: false, grow: 0 });
    }
  }
  /* 墨雾 / 尘土（不加色，会上浮扩散） */
  puff(x, y, z, n, col, speed, life, size, alpha) {
    for (let i = 0; i < n; i++) {
      const a = Math.random() * 6.283, s = speed * (0.3 + Math.random() * 0.8);
      this.parts.push({ x, y, z, vx: Math.cos(a) * s, vy: (0.3 + Math.random()) * speed * 0.4, vz: Math.sin(a) * s, life: life * (0.6 + Math.random() * 0.7), max: life, size: size * (0.6 + Math.random() * 0.8), r: col[0], g: col[1], b: col[2], a: alpha === undefined ? 0.5 : alpha, grav: -0.6, drag: 3.2, ink: true, grow: 1.4 });
    }
  }
  /* 一根会淡出的光柱（雷击、拾取） */
  beam(x, y, z, w, h, col, a, dur) { this.beams.push({ x, y, z, w, h, col, a, t: 0, dur }); }
  /* 雷击：自上而下的折线闪电（多段错位贴片 + 连接点叠成），底部收束到落点 */
  bolt(x, z, col, dur) {
    const n = 16, H = 15, segs = [];
    for (let i = 0; i < n; i++) segs.push((0.5 + Math.random() * 2.2) * Math.pow(i / (n - 1), 0.7) * (i % 2 ? 1 : -1));
    this.beams.push({ bolt: true, x, z, segs, H, col: col || [0.75, 0.85, 1.0], a: 1, t: 0, dur: dur || 0.26 });
  }
  flash(x, y, z, color, intensity, dist, life) { return this.gfx.lights.add(x, y, z, color, intensity, dist, life); }
  clear() {
    for (const it of this.items) { this.scene.remove(it.m); this.pool[it.kind].push(it.m); }
    this.items.length = 0; this.parts.length = 0; this.beams.length = 0;
  }
  update(dt) {
    for (let i = this.items.length - 1; i >= 0; i--) {
      const it = this.items[i]; it.t += dt;
      const u = Math.min(1, it.t / it.dur);
      it.m.material.uniforms.uT.value = u;
      if (it.r1 !== undefined) { const e = 1 - (1 - u) * (1 - u); it.m.scale.setScalar(it.r0 + (it.r1 - it.r0) * e); }
      if (it.t >= it.dur) { this.scene.remove(it.m); this.pool[it.kind].push(it.m); this.items.splice(i, 1); }
    }
    const G = this.gfx.glows, I = this.ink;
    for (let i = this.parts.length - 1; i >= 0; i--) {
      const p = this.parts[i]; p.life -= dt;
      if (p.life <= 0) { this.parts[i] = this.parts[this.parts.length - 1]; this.parts.pop(); continue; }
      p.vy -= p.grav * dt; const dr = Math.max(0, 1 - p.drag * dt); p.vx *= dr; p.vy *= dr; p.vz *= dr;
      p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt;
      if (p.y < 0.04) { p.y = 0.04; p.vy = Math.abs(p.vy) * 0.3; }
      const k = p.life / p.max, s = p.size * (1 + (1 - k) * p.grow);
      if (p.ink) I.add(p.x, p.y, p.z, s, s, p.r, p.g, p.b, p.a * k);
      else G.add(p.x, p.y, p.z, s, s, p.r, p.g, p.b, p.a * k);
    }
    for (let i = this.beams.length - 1; i >= 0; i--) {
      const b = this.beams[i]; b.t += dt;
      if (b.t >= b.dur) { this.beams.splice(i, 1); continue; }
      const k = 1 - b.t / b.dur;
      if (b.bolt) {
        const n = b.segs.length, sh = b.H / n, c = b.col;
        for (let i = 0; i < n; i++) {
          const y = (i + 0.5) * sh, o = b.segs[i];
          if (i > 0) for (let j = 1; j <= 3; j++) { const u = j / 4, oo = b.segs[i - 1] + (o - b.segs[i - 1]) * u; G.add(b.x + oo, y - sh + u * sh, b.z, 0.7, 1.15, c[0], c[1], c[2], 0.7 * k); }
          G.add(b.x + o, y, b.z, 0.5, sh * 1.15, 1, 1, 1, 0.95 * k);
        }
        G.add(b.x, 0.9, b.z, 6.0, 3.0, c[0], c[1], c[2], 0.42 * k);
        continue;
      }
      G.add(b.x, b.y, b.z, b.w * (0.6 + 0.4 * k), b.h, b.col[0], b.col[1], b.col[2], b.a * k);
    }
  }
}

// ============================================================
// 刀光拖尾：每帧推入刀尖 / 刀根的世界坐标，Catmull-Rom 细分后拉成一条带
// ============================================================
const TRAIL_VS = 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.0); }';
const TRAIL_FS = 'uniform vec3 uCol; uniform float uK; varying vec2 vUv; void main(){ float a = pow(max(1.0 - vUv.x, 0.0), 1.5); float e = smoothstep(0.0, 0.3, vUv.y) * (0.3 + 0.7 * pow(vUv.y, 2.4)); gl_FragColor = vec4(uCol * (0.5 + 1.7 * pow(vUv.y, 4.0)), a * e * uK); }';
const cr = (p0, p1, p2, p3, u) => 0.5 * (2 * p1 + (p2 - p0) * u + (2 * p0 - 5 * p1 + 4 * p2 - p3) * u * u + (3 * p1 - p0 - 3 * p2 + p3) * u * u * u);

export class Trail {
  constructor(scene, col, max) {
    this.max = max || 16; this.sub = 3; this.life = 0.14; this.s = [];
    const n = this.max * this.sub + 1;
    this.pos = new Float32Array(n * 6); this.uv = new Float32Array(n * 4);
    const g = this.geo = new THREE.BufferGeometry();
    this.aPos = new THREE.BufferAttribute(this.pos, 3); this.aPos.setUsage(THREE.DynamicDrawUsage);
    this.aUv = new THREE.BufferAttribute(this.uv, 2); this.aUv.setUsage(THREE.DynamicDrawUsage);
    g.setAttribute('position', this.aPos); g.setAttribute('uv', this.aUv);
    const idx = []; for (let i = 0; i < n - 1; i++) { const k = i * 2; idx.push(k, k + 1, k + 2, k + 1, k + 3, k + 2); }
    g.setIndex(idx); g.setDrawRange(0, 0);
    this.mat = new THREE.ShaderMaterial({ uniforms: { uCol: { value: new THREE.Color(col[0], col[1], col[2]) }, uK: { value: 1 } }, vertexShader: TRAIL_VS, fragmentShader: TRAIL_FS, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, fog: false });
    this.mesh = new THREE.Mesh(g, this.mat); this.mesh.frustumCulled = false; this.mesh.renderOrder = 17;
    scene.add(this.mesh);
  }
  push(tip, base, t) {
    this.s.unshift({ tx: tip.x, ty: tip.y, tz: tip.z, bx: base.x, by: base.y, bz: base.z, t });
    if (this.s.length > this.max) this.s.pop();
  }
  cut() { this.s.length = 0; }
  update(t) {
    const s = this.s;
    while (s.length && t - s[s.length - 1].t > this.life) s.pop();
    const m = s.length;
    if (m < 2) { this.geo.setDrawRange(0, 0); return; }
    const P = this.pos, U = this.uv, sub = this.sub; let k = 0;
    for (let i = 0; i < m - 1; i++) {
      const a = s[i > 0 ? i - 1 : 0], b = s[i], c = s[i + 1], d = s[i + 1 < m - 1 ? i + 2 : m - 1];
      const steps = i === m - 2 ? sub + 1 : sub;
      for (let j = 0; j < steps; j++) {
        const u = j / sub, age = Math.min(1, Math.max(0, (t - (b.t + (c.t - b.t) * u)) / this.life));
        P[k * 6] = cr(a.bx, b.bx, c.bx, d.bx, u); P[k * 6 + 1] = cr(a.by, b.by, c.by, d.by, u); P[k * 6 + 2] = cr(a.bz, b.bz, c.bz, d.bz, u);
        P[k * 6 + 3] = cr(a.tx, b.tx, c.tx, d.tx, u); P[k * 6 + 4] = cr(a.ty, b.ty, c.ty, d.ty, u); P[k * 6 + 5] = cr(a.tz, b.tz, c.tz, d.tz, u);
        U[k * 4] = age; U[k * 4 + 1] = 0; U[k * 4 + 2] = age; U[k * 4 + 3] = 1;
        k++;
      }
    }
    this.aPos.needsUpdate = true; this.aUv.needsUpdate = true;
    this.geo.setDrawRange(0, Math.max(0, (k - 1) * 6));
  }
  dispose() { this.mesh.removeFromParent(); this.geo.dispose(); this.mat.dispose(); }
}

// ============================================================
// 地面血迹：普通混合的暗红斑块，慢慢干涸消失
// ============================================================
export class Stains {
  constructor(scene, max) {
    this.max = max || 48; this.list = [];
    const geo = new THREE.InstancedBufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute([-1, 0, -1, 1, 0, -1, 1, 0, 1, -1, 0, 1], 3));
    geo.setIndex([0, 2, 1, 0, 3, 2]);
    this.aPos = new THREE.InstancedBufferAttribute(new Float32Array(this.max * 4), 4); this.aPos.setUsage(THREE.DynamicDrawUsage);
    this.aCol = new THREE.InstancedBufferAttribute(new Float32Array(this.max * 4), 4); this.aCol.setUsage(THREE.DynamicDrawUsage);
    geo.setAttribute('aPos', this.aPos); geo.setAttribute('aCol', this.aCol); geo.instanceCount = 0; this.geo = geo;
    this.mesh = new THREE.Mesh(geo, new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, fog: false,
      vertexShader: 'attribute vec4 aPos; attribute vec4 aCol; varying vec2 vUv; varying vec4 vCol; varying vec2 vW; void main(){ vUv = position.xz; vCol = aCol; vW = aPos.xz; gl_Position = projectionMatrix * viewMatrix * vec4(aPos.x + position.x*aPos.w, 0.022, aPos.z + position.z*aPos.w, 1.0); }',
      fragmentShader: 'varying vec2 vUv; varying vec4 vCol; varying vec2 vW; float h(vec2 p){ p=fract(p*vec2(123.34,456.21)); p+=dot(p,p+45.32); return fract(p.x*p.y); } float n(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.0-2.0*f); return mix(mix(h(i),h(i+vec2(1.0,0.0)),f.x), mix(h(i+vec2(0.0,1.0)),h(i+vec2(1.0,1.0)),f.x), f.y); } void main(){ float d = length(vUv) + (n(vW*3.1)-0.5)*0.55; float a = smoothstep(0.95, 0.35, d); gl_FragColor = vec4(vCol.rgb, vCol.a*a); }'
    }));
    this.mesh.frustumCulled = false; this.mesh.renderOrder = 4;
    scene.add(this.mesh);
  }
  add(x, z, r, life) { if (this.list.length >= this.max) this.list.shift(); this.list.push({ x, z, r, t: 0, life: life || 22 }); }
  clear() { this.list.length = 0; }
  update(dt) {
    const L = this.list; let k = 0;
    for (let i = L.length - 1; i >= 0; i--) { const q = L[i]; q.t += dt; if (q.t >= q.life) L.splice(i, 1); }
    for (const q of L) {
      const a = Math.min(1, (q.life - q.t) / 4) * Math.min(1, q.t * 8);
      this.aPos.array.set([q.x, 0, q.z, q.r * (0.55 + 0.45 * Math.min(1, q.t * 2.5))], k * 4);
      this.aCol.array.set([0.085, 0.004, 0.006, 0.88 * a], k * 4); k++;
    }
    this.geo.instanceCount = k; this.aPos.needsUpdate = true; this.aCol.needsUpdate = true;
  }
}
