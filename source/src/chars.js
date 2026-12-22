import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { OUTFITS } from './outfits.js';

/* ============================================================
 * 角色：Quaternius CC0 人体（Universal Animation Library 1/2）骨骼动画
 *   + 程序化服装 / 武器（刚性挂骨骼或蒙皮）+ 布料条带（围巾 / 披风）
 * 约定：模型空间 Y 朝上、面朝 +Z、角色左手边是 +X；身高 1.83m。
 * ============================================================ */

const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _e = new THREE.Euler(), _p = new THREE.Vector3(), _s = new THREE.Vector3();
const _a = new THREE.Vector3(), _b = new THREE.Vector3(), _c = new THREE.Vector3(), _d = new THREE.Vector3();
const IDENT = new THREE.Matrix4();

/* ---------- 几何小工具：模型空间里摆放，带顶点色 + 自发光权重 ---------- */
export function G(geo, o) {
  const g = geo.index ? geo.toNonIndexed() : geo;
  if (g.attributes.uv) g.deleteAttribute('uv');
  _e.set(o.rx || 0, o.ry || 0, o.rz || 0); _q.setFromEuler(_e);
  _m.compose(_p.set(o.x || 0, o.y || 0, o.z || 0), _q, _s.set(o.sx || 1, o.sy || 1, o.sz || 1));
  g.applyMatrix4(_m);
  const P = g.attributes.position, n = P.count, col = new Float32Array(n * 3), gl = new Float32Array(n);
  const c = new THREE.Color(), fn = typeof o.c === 'function' ? o.c : null;
  if (!fn) c.set(o.c);
  for (let i = 0; i < n; i++) {
    if (fn) c.set(fn(P.getX(i), P.getY(i), P.getZ(i)));
    col[i * 3] = c.r; col[i * 3 + 1] = c.g; col[i * 3 + 2] = c.b; gl[i] = o.g || 0;
  }
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  g.setAttribute('aGlow', new THREE.BufferAttribute(gl, 1));
  return g;
}
export const box = (w, h, d, o) => G(new THREE.BoxGeometry(w, h, d), o);
export const cyl = (rt, rb, h, seg, o, open) => G(new THREE.CylinderGeometry(rt, rb, h, seg, 1, !!open), o);
export const cone = (r, h, seg, o, open) => G(new THREE.ConeGeometry(r, h, seg, 1, !!open), o);
export const sph = (r, o, ws, hs, t0, tl) => G(new THREE.SphereGeometry(r, ws || 10, hs || 8, 0, Math.PI * 2, t0 || 0, tl === undefined ? Math.PI : tl), o);
export const ico = (r, o, d) => G(new THREE.IcosahedronGeometry(r, d === undefined ? 1 : d), o);
export const torus = (R, r, o, rs, ts) => G(new THREE.TorusGeometry(R, r, rs || 6, ts || 14), o);
/* 按角度 / 半径交替上色：编笠的纹理、蓑衣的草束 */
export const stripes = (a, b, segs, rings) => (x, y, z) => {
  const s = Math.floor((Math.atan2(z, x) / (Math.PI * 2) + 1) * segs), r = Math.floor(Math.hypot(x, z) / rings);
  return ((s + r) & 1) ? a : b;
};

/* ---------- 角色材质：顶点色 + 冷色边缘光 + 自发光 + 受击闪白 ---------- */
export function charMaterial(rim, rimK, glow) {
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.62, metalness: 0.0, side: THREE.DoubleSide });
  const u = { uFlash: { value: 0 }, uRim: { value: new THREE.Color(rim) }, uRimK: { value: rimK }, uGlow: { value: glow === undefined ? 1 : glow } };
  m.userData.u = u;
  m.onBeforeCompile = (sh) => {
    sh.uniforms.uFlash = u.uFlash; sh.uniforms.uRim = u.uRim; sh.uniforms.uRimK = u.uRimK; sh.uniforms.uGlow = u.uGlow;
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nattribute float aGlow; varying float vGlow;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvGlow = aGlow;');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform float uFlash, uRimK, uGlow; uniform vec3 uRim; varying float vGlow;')
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
        /* 暗黑皮肤第四刀：背光轮廓光。
           宽的一层是菲涅耳边光（剪影从暗底里立起来），窄的一层是更锐的边缘线（暗黑系最关键的一笔）；
           再按法线朝上的程度加权 —— 月光从高处来，所以上缘的轮廓最亮，像真的被背光勾出一道。 */
        float fz = 1.0 - clamp(dot(normalize(vViewPosition), normal), 0.0, 1.0);
        float rimF = pow(fz, 2.6);
        float rimE = pow(fz, 9.0);
        float up = clamp(normal.y * 0.5 + 0.5, 0.0, 1.0);
        totalEmissiveRadiance += uRim * (rimF * uRimK * (0.45 + 0.55 * up) + rimE * uRimK * 1.15)
                              + diffuseColor.rgb * (vGlow * uGlow + 0.04)
                              + vec3(1.0, 0.96, 0.9) * uFlash * (0.28 + 0.72 * rimF);`);
  };
  return m;
}

/* ---------- 各类角色的配色 ----------
   修仙题材（第一批）：主角是修士（道袍 / 玉冠 / 灵剑），走青碧灵光 —— 最亮，是视线的锚点；
   妖兽 / 符修 / 法修 / 护道 各走自己的冷色（妖绿 / 青符 / 紫霄 / 玄铁），剪影能读出来又不抢主角；
   妖王留朱红 —— 全场唯一允许的暖色重音。
   rim = 轮廓光颜色，rimK = 轮廓光强度；skin 肤色 / cloth 衣 / forearm 护臂 / hand 手 / pants 裤 / boot 靴 / sole 底 */
export const KINDS = {
  hero: { rim: 0x9ff0d8, rimK: 1.2, scale: 1.0, skin: 0xd9bb96, cloth: 0x2e4f5a, forearm: 0x274049, hand: 0x16262a, pants: 0x1b2c33, boot: 0x101a1e, sole: 0x0a0f12, joint: 0.62 },
  bandit: { rim: 0x9ad8a0, rimK: 0.55, scale: 1.0, skin: 0x8f8a6a, cloth: 0x3f4a34, forearm: 0x6a6a4e, hand: 0x555240, pants: 0x2c2f22, boot: 0x14160f, sole: 0x0c0d09, joint: 0.72 },
  archer: { rim: 0x8fd0e8, rimK: 0.52, scale: 0.97, skin: 0xd0b090, cloth: 0x2a4a52, forearm: 0x1e3a40, hand: 0x14282c, pants: 0x183038, boot: 0x0c1a1e, sole: 0x080f12, joint: 0.72 },
  gunner: { rim: 0xa89ce8, rimK: 0.56, scale: 1.04, skin: 0xd2b598, cloth: 0x4a2f52, forearm: 0x6a4a72, hand: 0x533a5c, pants: 0x2c1e33, boot: 0x170f1c, sole: 0x0d0912, joint: 0.72 },
  shield: { rim: 0xb0c6e0, rimK: 0.58, scale: 1.12, skin: 0xc9ab88, cloth: 0x2e3a46, forearm: 0x1e2833, hand: 0x151c24, pants: 0x18202a, boot: 0x0b0f15, sole: 0x07090d, joint: 0.78 },
  boss: { rim: 0xff5a3a, rimK: 0.66, scale: 1.45, skin: 0x9a7a62, cloth: 0x2e1a24, forearm: 0x20101a, hand: 0x160a12, pants: 0x1e1218, boot: 0x0c0609, sole: 0x070406, joint: 0.72 }
};
const _col = new THREE.Color();
function bodyColor(K, bone, part) {
  let c;
  if (bone === 'Head' || bone === 'neck_01') c = K.skin;
  else if (/^(spine|clavicle|upperarm)/.test(bone)) c = K.cloth;
  else if (/^lowerarm/.test(bone)) c = K.forearm;
  else if (/^(hand|index|middle|ring|pinky|thumb)/.test(bone)) c = K.hand;
  else if (bone === 'pelvis' || /^thigh/.test(bone)) c = K.pants;
  else if (/^calf/.test(bone)) c = K.boot;
  else c = K.sole;
  _col.set(c);
  if (part === 1) _col.multiplyScalar(_col.r > 0.2 && bone !== 'Head' ? K.joint : 0.9);   /* 关节段略深：读作腰带 / 绑腿 / 护腕 */
  return _col;
}

/* ============================================================
 * 角色库：解析 chars.bin（tools/strip_chars.mjs 产出）
 * ============================================================ */
export class CharLib {
  constructor(arrayBuffer) {
    const dv = new DataView(arrayBuffer);
    if (dv.getUint32(0, true) !== 0x31434252) throw new Error('chars.bin: bad magic');
    const hl = dv.getUint32(4, true);
    const H = this.H = JSON.parse(new TextDecoder().decode(new Uint8Array(arrayBuffer, 8, hl)));
    const base = this.base = 8 + hl + ((4 - (hl % 4)) % 4);
    const nb = this.nb = H.bones.length;
    this.names = H.bones.map((b) => b[0]);
    this.index = {}; this.names.forEach((n, i) => { this.index[n] = i; });
    this.parent = H.bones.map((b) => b[1]);
    this.restT = H.bones.map((b) => new THREE.Vector3(b[2], b[3], b[4]));
    this.restQ = H.bones.map((b) => new THREE.Quaternion(b[5], b[6], b[7], b[8]));
    this.restW = []; this.restInv = [];
    for (let i = 0; i < nb; i++) {
      const m = new THREE.Matrix4().compose(this.restT[i], this.restQ[i], _s.set(1, 1, 1));
      if (this.parent[i] >= 0) m.premultiply(this.restW[this.parent[i]]);
      this.restW.push(m); this.restInv.push(m.clone().invert());
    }
    const ibm = new Float32Array(arrayBuffer.slice(base + H.ibm, base + H.ibm + nb * 64));
    this.ibm = []; for (let i = 0; i < nb; i++) this.ibm.push(new THREE.Matrix4().fromArray(ibm, i * 16));
    const nv = H.nv;
    const pos = new Float32Array(arrayBuffer.slice(base + H.pos, base + H.pos + nv * 12));
    const nrm = new Float32Array(arrayBuffer.slice(base + H.nrm, base + H.nrm + nv * 12));
    const jnt = new Uint8Array(arrayBuffer.slice(base + H.jnt, base + H.jnt + nv * 4));
    const wgt = new Float32Array(arrayBuffer.slice(base + H.wgt, base + H.wgt + nv * 16));
    const part = new Uint8Array(arrayBuffer.slice(base + H.part, base + H.part + nv));
    const idx = new Uint32Array(arrayBuffer.slice(base + H.idx, base + H.idx + H.ni * 4));
    const g = this.body = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    g.setAttribute('normal', new THREE.BufferAttribute(nrm, 3));
    g.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(Array.from(jnt), 4));
    g.setAttribute('skinWeight', new THREE.BufferAttribute(wgt, 4));
    g.setIndex(new THREE.BufferAttribute(idx, 1));
    /* 每根骨骼主导的顶点包围盒（模型空间），用来精确摆放服装 */
    const bx = this.box = {};
    for (let k = 0; k < nv; k++) {
      let bi = 0, bw = -1;
      for (let c = 0; c < 4; c++) if (wgt[k * 4 + c] > bw) { bw = wgt[k * 4 + c]; bi = jnt[k * 4 + c]; }
      const n = this.names[bi], b = bx[n] || (bx[n] = { mn: [1e9, 1e9, 1e9], mx: [-1e9, -1e9, -1e9] });
      for (let c = 0; c < 3; c++) { const v = pos[k * 3 + c]; if (v < b.mn[c]) b.mn[c] = v; if (v > b.mx[c]) b.mx[c] = v; }
    }
    this._dom = jnt.map((v, k) => { let bi = 0, bw = -1; for (let c = 0; c < 4; c++) if (wgt[k * 4 + c] > bw) { bw = wgt[k * 4 + c]; bi = jnt[k * 4 + c]; } return bi; });
    this._part = part;
    /* 动画片段：Int16 四元数 → Float32 */
    this.clips = {};
    for (const c of H.clips) {
      const src = new Int16Array(arrayBuffer, base + c.rot, c.n * nb * 4), rot = new Float32Array(src.length);
      for (let i = 0; i < src.length; i++) rot[i] = src[i] / 32767;
      this.clips[c.name] = { name: c.name, dur: c.dur, n: c.n, rot, tr: new Float32Array(arrayBuffer.slice(base + c.tr, base + c.tr + c.n * 24)) };
    }
    /* 上半身蒙版（叠加层用） */
    this.maskUpper = new Float32Array(nb);
    this.names.forEach((n, i) => { this.maskUpper[i] = /^(spine_02|spine_03|neck_01|Head|clavicle|upperarm|lowerarm|hand|index|middle|ring|pinky|thumb)/.test(n) ? 1 : (n === 'spine_01' ? 0.5 : 0); });
    this._geo = {}; this._outfit = {};
  }
  /* 采样：t 秒处的姿态写入 q（nb*4）与 p（root/pelvis 平移，共 6） */
  sample(c, t, q, p) {
    const n = c.n, nb = this.nb;
    let f = (t / c.dur) * (n - 1); f = f < 0 ? 0 : f > n - 1 ? n - 1 : f;
    const i = Math.min(n - 2, Math.floor(f)), a = f - i, b = 1 - a, R = c.rot;
    let o0 = i * nb * 4, o1 = (i + 1) * nb * 4;
    for (let k = 0; k < nb * 4; k += 4, o0 += 4, o1 += 4) {
      const x0 = R[o0], y0 = R[o0 + 1], z0 = R[o0 + 2], w0 = R[o0 + 3];
      let x1 = R[o1], y1 = R[o1 + 1], z1 = R[o1 + 2], w1 = R[o1 + 3];
      if (x0 * x1 + y0 * y1 + z0 * z1 + w0 * w1 < 0) { x1 = -x1; y1 = -y1; z1 = -z1; w1 = -w1; }
      q[k] = x0 * b + x1 * a; q[k + 1] = y0 * b + y1 * a; q[k + 2] = z0 * b + z1 * a; q[k + 3] = w0 * b + w1 * a;
    }
    const T = c.tr, t0 = i * 6, t1 = (i + 1) * 6;
    for (let k = 0; k < 6; k++) p[k] = T[t0 + k] * b + T[t1 + k] * a;
  }
  /* 带顶点色的身体几何（按角色种类上色：皮肤 / 衣 / 裤 / 靴） */
  bodyGeo(kind) {
    if (this._geo[kind]) return this._geo[kind];
    const g = this.body.clone(), K = KINDS[kind], n = g.attributes.position.count;
    const col = new Float32Array(n * 3), gl = new Float32Array(n);
    for (let k = 0; k < n; k++) { const c = bodyColor(K, this.names[this._dom[k]], this._part[k]); col[k * 3] = c.r; col[k * 3 + 1] = c.g; col[k * 3 + 2] = c.b; }
    g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    g.setAttribute('aGlow', new THREE.BufferAttribute(gl, 1));
    return (this._geo[kind] = g);
  }
  outfit(kind) { return this._outfit[kind] || (this._outfit[kind] = OUTFITS[kind](this)); }
  make(kind) { return new Char(this, kind); }
}

/* ============================================================
 * 动画器：两个槽位（base 全身 / over 上半身叠加），切换时用「姿态快照」交叉淡入
 * ============================================================ */
function blendQ(out, o, a, ao, w) {
  let x1 = a[ao], y1 = a[ao + 1], z1 = a[ao + 2], w1 = a[ao + 3];
  if (out[o] * x1 + out[o + 1] * y1 + out[o + 2] * z1 + out[o + 3] * w1 < 0) { x1 = -x1; y1 = -y1; z1 = -z1; w1 = -w1; }
  const b = 1 - w;
  out[o] = out[o] * b + x1 * w; out[o + 1] = out[o + 1] * b + y1 * w; out[o + 2] = out[o + 2] * b + z1 * w; out[o + 3] = out[o + 3] * b + w1 * w;
}
export class Animator {
  constructor(lib, bones) {
    this.lib = lib; this.bones = bones; const nb = lib.nb;
    this.q = new Float32Array(nb * 4); this.p = new Float32Array(6);
    this.base = this._slot(); this.ov = this._slot();
    this.ovW = 0; this.ovTarget = 0; this.ovRate = 10; this.ovMask = lib.maskUpper;
  }
  _slot() { const nb = this.lib.nb; return { clip: null, t: 0, speed: 1, loop: true, k: 1, fade: 0.1, fromQ: new Float32Array(nb * 4), fromP: new Float32Array(6), curQ: new Float32Array(nb * 4), curP: new Float32Array(6), outQ: new Float32Array(nb * 4), outP: new Float32Array(6) }; }
  _set(s, name, o) {
    o = o || {};
    const clip = this.lib.clips[name];
    if (!clip) { console.warn('no clip', name); return; }
    if (s.clip === clip && !o.restart) { if (o.speed !== undefined) s.speed = o.speed; if (o.loop !== undefined) s.loop = o.loop; return; }
    if (s.clip) { s.fromQ.set(s.outQ); s.fromP.set(s.outP); s.k = o.fade === 0 ? 1 : 0; s.fade = o.fade === undefined ? 0.12 : o.fade; } else s.k = 1;
    s.clip = clip; s.t = o.start || 0; s.speed = o.speed === undefined ? 1 : o.speed; s.loop = o.loop !== false;
  }
  play(name, o) { this._set(this.base, name, o); }
  over(name, o) { o = o || {}; this._set(this.ov, name, o); this.ovTarget = 1; this.ovRate = 1 / (o.fade || 0.12); this.ovMask = o.mask || this.lib.maskUpper; }
  clearOver(fade) { this.ovTarget = 0; this.ovRate = 1 / (fade || 0.12); }
  get time() { return this.base.t; }
  update(dt) {
    this._step(this.base, dt); this._step(this.ov, dt);
    this.ovW += (this.ovTarget - this.ovW) * Math.min(1, dt * this.ovRate);
    if (Math.abs(this.ovTarget - this.ovW) < 0.003) this.ovW = this.ovTarget;
    if (this.ovW === 0 && this.ovTarget === 0) this.ov.clip = null;
  }
  _step(s, dt) {
    const c = s.clip; if (!c) return;
    s.t += dt * s.speed;
    if (s.loop) { if (s.t >= c.dur) s.t %= c.dur; else if (s.t < 0) s.t += c.dur; } else s.t = s.t < 0 ? 0 : s.t > c.dur ? c.dur : s.t;
    this.lib.sample(c, s.t, s.curQ, s.curP);
    if (s.k < 1) {
      s.k = Math.min(1, s.k + dt / Math.max(1e-4, s.fade)); const w = s.k * s.k * (3 - 2 * s.k);
      s.outQ.set(s.fromQ);
      for (let i = 0; i < s.outQ.length; i += 4) blendQ(s.outQ, i, s.curQ, i, w);
      for (let i = 0; i < 6; i++) s.outP[i] = s.fromP[i] + (s.curP[i] - s.fromP[i]) * w;
    } else { s.outQ.set(s.curQ); s.outP.set(s.curP); }
  }
  apply() {
    const nb = this.lib.nb, q = this.q, p = this.p, b = this.base, o = this.ov, B = this.bones;
    q.set(b.outQ); p.set(b.outP);
    if (o.clip && this.ovW > 0.001) { const m = this.ovMask, w = this.ovW; for (let i = 0; i < nb; i++) { const k = m[i] * w; if (k > 0) blendQ(q, i * 4, o.outQ, i * 4, k); } }
    for (let i = 0; i < nb; i++) {
      const d = i * 4, l = 1 / (Math.hypot(q[d], q[d + 1], q[d + 2], q[d + 3]) || 1);
      B[i].quaternion.set(q[d] * l, q[d + 1] * l, q[d + 2] * l, q[d + 3] * l);
    }
    B[0].position.set(p[0], p[1], p[2]); B[1].position.set(p[3], p[4], p[5]);
  }
}

/* ============================================================
 * 布料：cols×rows 质点网格，顶行钉在骨骼上；世界空间积分
 * ============================================================ */
class Cloth {
  constructor(char, o) {
    this.char = char; this.o = o; const cols = this.cols = o.cols, rows = this.rows = o.rows, n = this.n = cols * rows;
    this.segL = o.length / (rows - 1); this.segW = o.width / Math.max(1, cols - 1); this.flare = o.flare || 0;
    this.p = new Float32Array(n * 3); this.q = new Float32Array(n * 3);
    const bi = char.lib.index[o.bone];
    this.bone = char.bones[bi];
    this.la = new THREE.Vector3(o.a[0], o.a[1], o.a[2]).applyMatrix4(char.lib.restInv[bi]);
    this.lb = new THREE.Vector3(o.b[0], o.b[1], o.b[2]).applyMatrix4(char.lib.restInv[bi]);
    const g = this.geo = new THREE.BufferGeometry();
    this.aPos = new THREE.BufferAttribute(new Float32Array(n * 3), 3); this.aPos.setUsage(THREE.DynamicDrawUsage);
    this.aNrm = new THREE.BufferAttribute(new Float32Array(n * 3), 3); this.aNrm.setUsage(THREE.DynamicDrawUsage);
    const col = new Float32Array(n * 3), gl = new Float32Array(n), c = new THREE.Color(o.color), c2 = new THREE.Color(o.color2 === undefined ? o.color : o.color2);
    for (let i = 0; i < n; i++) { const r = Math.floor(i / cols), cc = (r / (rows - 1) > 0.82 && o.color2 !== undefined) ? c2 : c; col[i * 3] = cc.r; col[i * 3 + 1] = cc.g; col[i * 3 + 2] = cc.b; gl[i] = o.glow || 0; }
    const idx = [];
    for (let r = 0; r < rows - 1; r++) for (let cc = 0; cc < cols - 1; cc++) { const i = r * cols + cc; idx.push(i, i + cols, i + 1, i + 1, i + cols, i + cols + 1); }
    g.setAttribute('position', this.aPos); g.setAttribute('normal', this.aNrm);
    g.setAttribute('color', new THREE.BufferAttribute(col, 3)); g.setAttribute('aGlow', new THREE.BufferAttribute(gl, 1));
    g.setIndex(idx);
    this.mesh = new THREE.Mesh(g, char.mat); this.mesh.frustumCulled = false; this.mesh.castShadow = true;
    // 布料顶点是世界坐标：不能跟着角色组再变换一次（否则飘带会被甩到几米外）
    this.mesh.matrixAutoUpdate = false; this.mesh.matrixWorldAutoUpdate = false;
    char.group.add(this.mesh);
    this.init = false;
  }
  update(dt, t) {
    const C = this.char, cols = this.cols, rows = this.rows, p = this.p, q = this.q, o = this.o;
    _a.copy(this.la).applyMatrix4(this.bone.matrixWorld); _b.copy(this.lb).applyMatrix4(this.bone.matrixWorld);
    if (!this.init) {
      for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) { const i = (r * cols + c) * 3, u = c / (cols - 1); p[i] = _a.x + (_b.x - _a.x) * u; p[i + 1] = Math.max(0.03, _a.y + (_b.y - _a.y) * u - r * this.segL); p[i + 2] = _a.z + (_b.z - _a.z) * u; }
      q.set(p); this.init = true;
    }
    const jx = _a.x - p[0], jy = _a.y - p[1], jz = _a.z - p[2];
    if (jx * jx + jy * jy + jz * jz > 6) { for (let i = 0; i < this.n; i++) { p[i * 3] += jx; p[i * 3 + 1] += jy; p[i * 3 + 2] += jz; q[i * 3] += jx; q[i * 3 + 1] += jy; q[i * 3 + 2] += jz; } }
    const h = Math.min(dt, 1 / 30);
    if (h > 1e-5) {
      const damp = Math.pow(o.damping || 0.9, h * 60), g = (o.gravity === undefined ? 9 : o.gravity) * h * h;
      const wk = (o.wind === undefined ? 1 : o.wind) * h * h;
      for (let r = 1; r < rows; r++) for (let c = 0; c < cols; c++) {
        const i = (r * cols + c) * 3, gust = 0.55 + 0.45 * Math.sin(t * 1.9 + r * 0.55 + c * 0.9) + 0.3 * Math.sin(t * 4.3 + r * 1.3);
        const vx = (p[i] - q[i]) * damp, vy = (p[i + 1] - q[i + 1]) * damp, vz = (p[i + 2] - q[i + 2]) * damp;
        q[i] = p[i]; q[i + 1] = p[i + 1]; q[i + 2] = p[i + 2];
        p[i] += vx + 2.6 * wk * gust; p[i + 1] += vy - g; p[i + 2] += vz + 1.1 * wk * gust;
      }
      for (let c = 0; c < cols; c++) { const u = c / (cols - 1); p[c * 3] = _a.x + (_b.x - _a.x) * u; p[c * 3 + 1] = _a.y + (_b.y - _a.y) * u; p[c * 3 + 2] = _a.z + (_b.z - _a.z) * u; q[c * 3] = p[c * 3]; q[c * 3 + 1] = p[c * 3 + 1]; q[c * 3 + 2] = p[c * 3 + 2]; }
      /* 身体碰撞胶囊：骨盆 → 上胸 */
      const B = C.bones, pb = B[C.lib.index.pelvis], ch = B[C.lib.index.spine_03];
      _c.setFromMatrixPosition(pb.matrixWorld); _d.setFromMatrixPosition(ch.matrixWorld);
      const cx = _d.x - _c.x, cy = _d.y - _c.y, cz = _d.z - _c.z, cl = cx * cx + cy * cy + cz * cz || 1, R = (o.radius || 0.2) * C.scale;
      for (let it = 0; it < 2; it++) {
        for (let r = 1; r < rows; r++) for (let c = 0; c < cols; c++) {
          const i = (r * cols + c) * 3;
          if (r >= 1) { const j = i - cols * 3, dx = p[i] - p[j], dy = p[i + 1] - p[j + 1], dz = p[i + 2] - p[j + 2], l = Math.hypot(dx, dy, dz) || 1e-6, k = (l - this.segL) / l; p[i] -= dx * k; p[i + 1] -= dy * k; p[i + 2] -= dz * k; }
          if (cols > 2 && c > 0 && c < cols - 1) { const j = i - 3, dx = p[i] - p[j], dy = p[i + 1] - p[j + 1], dz = p[i + 2] - p[j + 2], l = Math.hypot(dx, dy, dz) || 1e-6, k = (l - this.segW * (1 + this.flare * r / (rows - 1))) / l * 0.5; p[i] -= dx * k; p[i + 1] -= dy * k; p[i + 2] -= dz * k; p[j] += dx * k; p[j + 1] += dy * k; p[j + 2] += dz * k; }
          if (p[i + 1] < 0.035) p[i + 1] = 0.035;
          if (o.radius !== 0) {
            const u = Math.max(0, Math.min(1, ((p[i] - _c.x) * cx + (p[i + 1] - _c.y) * cy + (p[i + 2] - _c.z) * cz) / cl));
            const ex = p[i] - (_c.x + cx * u), ey = p[i + 1] - (_c.y + cy * u), ez = p[i + 2] - (_c.z + cz * u), l = Math.hypot(ex, ey, ez);
            if (l < R && l > 1e-5) { const k = (R - l) / l; p[i] += ex * k; p[i + 1] += ey * k; p[i + 2] += ez * k; }
          }
        }
      }
    }
    /* 写回网格 */
    const P = this.aPos.array, N = this.aNrm.array; P.set(p);
    for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
      const i = (r * cols + c) * 3, l = (c > 0 ? i - 3 : i), rr = (c < cols - 1 ? i + 3 : i), u = (r > 0 ? i - cols * 3 : i), d = (r < rows - 1 ? i + cols * 3 : i);
      const ux = p[rr] - p[l], uy = p[rr + 1] - p[l + 1], uz = p[rr + 2] - p[l + 2], vx = p[d] - p[u], vy = p[d + 1] - p[u + 1], vz = p[d + 2] - p[u + 2];
      let nx = vy * uz - vz * uy, ny = vz * ux - vx * uz, nz = vx * uy - vy * ux; const nl = Math.hypot(nx, ny, nz) || 1;
      N[i] = nx / nl; N[i + 1] = ny / nl; N[i + 2] = nz / nl;
    }
    this.aPos.needsUpdate = true; this.aNrm.needsUpdate = true;
  }
  dispose() { this.char.group.remove(this.mesh); this.geo.dispose(); }
}

/* ============================================================
 * 角色实例
 * ============================================================ */
export class Char {
  constructor(lib, kind) {
    const K = KINDS[kind];
    this.lib = lib; this.kind = kind; this.scale = K.scale;
    this.group = new THREE.Group(); this.root = new THREE.Group(); this.group.add(this.root);
    this.root.scale.setScalar(K.scale);
    this.bones = lib.names.map((n, i) => { const b = new THREE.Bone(); b.name = n; b.position.copy(lib.restT[i]); b.quaternion.copy(lib.restQ[i]); return b; });
    for (let i = 0; i < lib.nb; i++) { const p = lib.parent[i]; if (p >= 0) this.bones[p].add(this.bones[i]); }
    this.root.add(this.bones[0]);
    this.skeleton = new THREE.Skeleton(this.bones, lib.ibm);
    this.mat = charMaterial(K.rim, K.rimK, 1);
    this.body = new THREE.SkinnedMesh(lib.bodyGeo(kind), this.mat);
    this.body.bind(this.skeleton, IDENT); this.body.frustumCulled = false; this.body.castShadow = true; this.root.add(this.body);
    const O = lib.outfit(kind);
    for (const r of O.rigid) { const m = new THREE.Mesh(r.geo, this.mat); m.castShadow = true; this.bones[lib.index[r.bone]].add(m); if (r.tag) this[r.tag] = m; }
    for (const g of O.skinned) { const m = new THREE.SkinnedMesh(g, this.mat); m.bind(this.skeleton, IDENT); m.frustumCulled = false; m.castShadow = true; this.root.add(m); }
    this.cloths = O.cloth.map((c) => new Cloth(this, c));
    this.anim = new Animator(lib, this.bones);
    this.tipLocal = new THREE.Vector3(0, 0, 1.1); this.baseLocal = new THREE.Vector3(0, 0, 0.2);
    if (O.tip) { this.tipLocal.fromArray(O.tip); this.baseLocal.fromArray(O.base); }
    this.time = 0; this.jit = 0;
  }
  setFlash(v) { this.mat.userData.u.uFlash.value = v; }
  /* 推进动画并刷新布料；hitstop 时传 dt=0（布料仍按真实时间飘） */
  update(dt, realDt) {
    this.time += realDt === undefined ? dt : realDt;
    this.anim.update(dt); this.anim.apply();
    this.group.updateMatrixWorld(true);
    for (const c of this.cloths) c.update(realDt === undefined ? dt : realDt, this.time);
  }
  tip(out) { return out.copy(this.tipLocal).applyMatrix4(this.weapon.matrixWorld); }
  base(out) { return out.copy(this.baseLocal).applyMatrix4(this.weapon.matrixWorld); }
  dispose() { for (const c of this.cloths) c.dispose(); this.group.removeFromParent(); this.mat.dispose(); }
}