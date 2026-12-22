import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { G, box, cyl, cone, sph, ico, torus, stripes } from './chars.js';

/* ============================================================
 * 服装 / 武器：全部在模型空间（T 姿态）里搭好，再
 *   刚性 → 变换到骨骼本地空间挂上去；布料 → 按位置算蒙皮权重；飘带 → 布料模拟
 * ============================================================ */
const PI = Math.PI, HP = Math.PI / 2;
const clamp01 = (v) => (v < 0 ? 0 : v > 1 ? 1 : v);
const smooth = (a, b, x) => { const t = clamp01((x - a) / (b - a)); return t * t * (3 - 2 * t); };

function R(L, bone, geos, tag) {
  const g = mergeGeometries(geos, false);
  g.applyMatrix4(L.restInv[L.index[bone]]);
  g.computeBoundingSphere();
  return { bone, geo: g, tag };
}
function SK(L, geos, wfn) {
  const g = mergeGeometries(geos, false), P = g.attributes.position, n = P.count;
  const si = new Uint16Array(n * 4), sw = new Float32Array(n * 4);
  for (let i = 0; i < n; i++) {
    const w = wfn(P.getX(i), P.getY(i), P.getZ(i));
    let s = 0; for (let k = 0; k < w.length; k++) s += w[k][1];
    for (let k = 0; k < w.length; k++) { si[i * 4 + k] = w[k][0]; sw[i * 4 + k] = w[k][1] / (s || 1); }
  }
  g.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(si, 4));
  g.setAttribute('skinWeight', new THREE.BufferAttribute(sw, 4));
  return g;
}
/* 开口 / 闭合的裙筒：腰 → 膝，权重在骨盆与两条腿之间按高度、左右混合 */
function skirt(L, o) {
  const cols = o.cols, rows = o.rows, pos = [], col = [], glow = [], idx = [];
  const c1 = new THREE.Color(o.color), c2 = new THREE.Color(o.hem === undefined ? o.color : o.hem), gap = o.gap || 0;
  for (let r = 0; r < rows; r++) {
    const v = r / (rows - 1), y = o.y0 + (o.y1 - o.y0) * v, rad = o.r0 + (o.r1 - o.r0) * Math.pow(v, o.curve || 0.8);
    for (let c = 0; c < cols; c++) {
      const a = gap + (PI * 2 - 2 * gap) * c / (cols - 1), w = o.wave ? Math.sin(a * 6 + 1.3) * o.wave * v : 0;
      pos.push(Math.sin(a) * (rad + w) * o.sx, y, Math.cos(a) * (rad + w) * o.sz + (o.oz || 0));
      const cc = v > 0.86 ? c2 : c1; col.push(cc.r, cc.g, cc.b); glow.push(o.glow || 0);
    }
  }
  for (let r = 0; r < rows - 1; r++) for (let c = 0; c < cols - 1; c++) { const i = r * cols + c; idx.push(i, i + cols, i + 1, i + 1, i + cols, i + cols + 1); }
  let g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.setAttribute('aGlow', new THREE.Float32BufferAttribute(glow, 1));
  g.setIndex(idx); g.computeVertexNormals();
  g = g.toNonIndexed();
  const I = L.index, waist = o.y0, knee = o.kneeY === undefined ? 0.53 : o.kneeY;
  return SK(L, [g], (x, y) => {
    if (y >= waist) return [[I.pelvis, 0.6], [I.spine_01, 0.4]];
    const wp = clamp01(1 - (waist - y) / 0.24), wl = smooth(-0.07, 0.07, x), kc = clamp01((knee + 0.06 - y) / 0.24), rest = 1 - wp;
    return [[I.pelvis, wp], [I.thigh_l, rest * wl * (1 - kc)], [I.thigh_r, rest * (1 - wl) * (1 - kc)], [wl > 0.5 ? I.calf_l : I.calf_r, rest * kc]];
  });
}
/* 剑：沿 +Z 伸出，刃口朝 -Y；roll 绕剑身轴转 */
function sword(L, o) {
  const parts = [], hl = o.handle / 2, w = o.w, z0 = hl + 0.03, len = o.len, th = o.thick;
  const prof = (pts, t, c, g) => {
    const ge = new THREE.ExtrudeGeometry(new THREE.Shape(pts.map((p) => new THREE.Vector2(p[0], p[1]))), { depth: t, bevelEnabled: false });
    ge.translate(0, 0, -t / 2); ge.rotateY(-HP);
    return G(ge, { c, g }).translate(0, 0, z0);
  };
  parts.push(box(th * 2.6, w * 0.8, o.handle, { c: o.grip }));
  parts.push(box(th * 3.6, w * 1.8, 0.03, { z: hl + 0.015, c: o.guardC, g: 0.15 }));
  parts.push(ico(th * 1.9, { z: -hl - 0.012, c: o.guardC, g: 0.15 }));
  const tip = o.tip;
  parts.push(prof([[0, -w / 2], [len - tip, -w / 2], [len, w * 0.22], [len, w / 2], [0, w / 2]], th, o.blade, 0.1));
  parts.push(prof([[0, -w / 2 - 0.003], [len - tip, -w / 2 - 0.003], [len - tip * 0.5, -w / 2 + w * 0.22], [0, -w / 2 + w * 0.22]], th * 1.3, o.edge, o.edgeGlow));
  for (let k = 0; k < (o.rings || 0); k++) parts.push(torus(0.05, 0.012, { y: w / 2 + 0.02, z: z0 + len * (0.2 + 0.16 * k), ry: HP, c: 0xc8a85a, g: 0.4 }, 5, 10));
  const M = new THREE.Matrix4().compose(new THREE.Vector3(o.fist[0], o.fist[1], o.fist[2]), new THREE.Quaternion().setFromEuler(new THREE.Euler(o.pitch || 0, o.yaw || 0, o.roll || 0, 'YXZ')), new THREE.Vector3(1, 1, 1));
  for (const g of parts) g.applyMatrix4(M);
  const inv = L.restInv[L.index[o.bone || 'hand_r']];
  return { geos: parts, tip: new THREE.Vector3(0, -w * 0.2, z0 + len - 0.03).applyMatrix4(M).applyMatrix4(inv).toArray(), base: new THREE.Vector3(0, 0, z0 + 0.04).applyMatrix4(M).applyMatrix4(inv).toArray() };
}
const FIST = [-0.815, 1.422, -0.062];

/* ---------------- 修士：玉冠 + 道袍 + 灵剑 ---------------- */
function hero(L) {
  const rigid = [], skinned = [], cloth = [];
  rigid.push(R(L, 'Head', [
    cone(0.16, 0.2, 14, { y: 1.95, z: 0.01, rx: 0.12, c: 0x9fd8c8, g: 0.1 }),
    torus(0.155, 0.014, { y: 1.86, z: 0.006, rx: HP + 0.12, c: 0xc8a85a, g: 0.28 }, 5, 20),
    cyl(0.07, 0.09, 0.16, 8, { y: 2.07, z: 0.04, rx: 0.12, c: 0x16202a }),
    sph(0.118, { y: 1.665, z: 0.006, c: 0xd9bb96 }, 14, 8, PI * 0.52, PI * 0.42),
    sph(0.124, { y: 1.7, z: -0.004, rx: -0.55, c: 0x16202a }, 14, 8, 0, PI * 0.55)
  ]));
  rigid.push(R(L, 'neck_01', [torus(0.105, 0.058, { y: 1.535, z: -0.012, rx: HP, c: 0xa8352a, g: 0.18 }, 8, 16)]));
  rigid.push(R(L, 'spine_03', [
    cyl(0.14, 0.41, 0.22, 20, { y: 1.425, z: -0.01, sx: 1.12, sz: 0.8, c: 0x2e4f5a }, true),
    torus(0.41, 0.013, { y: 1.315, z: -0.01, rx: HP, sx: 1.12, sy: 0.8, c: 0xc8a85a, g: 0.12 }, 5, 24),
    box(0.045, 0.44, 0.014, { x: -0.05, y: 1.3, z: 0.126, rz: -0.42, c: 0xe8e4d6 }),
    box(0.045, 0.3, 0.014, { x: 0.06, y: 1.36, z: 0.122, rz: 0.42, c: 0xe8e4d6 })
  ]));
  skinned.push(skirt(L, { y0: 1.03, y1: 0.47, r0: 0.178, r1: 0.34, sx: 1.1, sz: 0.92, gap: 0.3, cols: 22, rows: 7, oz: -0.01, color: 0x2a4a56, hem: 0x8fb8b0, wave: 0.012 }));
  rigid.push(R(L, 'pelvis', [
    cyl(0.176, 0.182, 0.085, 18, { y: 1.0, z: -0.005, sx: 1.1, sz: 0.92, c: 0xa8352a, g: 0.1 }, true),
    box(0.075, 0.06, 0.05, { x: 0.07, y: 1.0, z: 0.165, c: 0xc8a85a, g: 0.1 }),
    box(0.04, 0.3, 0.012, { x: 0.085, y: 0.84, z: 0.19, rz: 0.12, rx: -0.08, c: 0xa8352a, g: 0.08 }),
    box(0.035, 0.24, 0.012, { x: 0.045, y: 0.87, z: 0.19, rz: -0.1, rx: -0.08, c: 0x8a2018, g: 0.08 }),
    box(0.045, 0.062, 0.9, { x: 0.275, y: 0.9, z: -0.25, rx: -0.5, c: 0x14262a }),
    box(0.052, 0.07, 0.05, { x: 0.275, y: 1.1, z: 0.125, rx: -0.5, c: 0xc8a85a, g: 0.15 }),
    box(0.052, 0.07, 0.06, { x: 0.275, y: 0.7, z: -0.62, rx: -0.5, c: 0xc8a85a, g: 0.15 })
  ]));
  for (const s of [-1, 1]) {
    rigid.push(R(L, s < 0 ? 'lowerarm_r' : 'lowerarm_l', [
      cyl(0.066, 0.078, 0.21, 10, { x: s * 0.6, y: 1.433, z: -0.071, rz: s * HP, c: 0x274049 }, true),
      torus(0.079, 0.009, { x: s * 0.52, y: 1.433, z: -0.071, ry: HP, c: 0xc8a85a, g: 0.1 }, 5, 12),
      torus(0.071, 0.009, { x: s * 0.68, y: 1.433, z: -0.071, ry: HP, c: 0xc8a85a, g: 0.1 }, 5, 12)
    ]));
    rigid.push(R(L, s < 0 ? 'calf_r' : 'calf_l', [
      cyl(0.07, 0.06, 0.27, 10, { x: s * 0.093, y: 0.31, z: -0.026, sz: 1.35, c: 0x1b2c33 }, true),
      torus(0.069, 0.008, { x: s * 0.093, y: 0.42, z: -0.026, rx: HP, sy: 1.35, c: 0x3a5a60, g: 0.06 }, 5, 12),
      torus(0.063, 0.008, { x: s * 0.093, y: 0.2, z: -0.026, rx: HP, sy: 1.35, c: 0x3a5a60, g: 0.06 }, 5, 12)
    ]));
  }
  const sw = sword(L, { fist: FIST, len: 1.12, w: 0.046, tip: 0.13, thick: 0.011, handle: 0.3, grip: 0x1d2a2c, guardC: 0xc8a85a, blade: 0x9fe8ff, edge: 0xffffff, edgeGlow: 1.5, roll: 0 });
  rigid.push(R(L, 'hand_r', sw.geos, 'weapon'));
  cloth.push({ bone: 'spine_03', a: [-0.075, 1.54, -0.115], b: [0.075, 1.54, -0.115], cols: 3, rows: 9, length: 0.95, width: 0.15, color: 0xc0342c, color2: 0x8a1e1a, glow: 0.25, damping: 0.9, gravity: 7, wind: 1.2, radius: 0.19 });
  return { rigid, skinned, cloth, tip: sw.tip, base: sw.base };
}

/* ---------------- 妖兽：兽皮 + 犄角 + 骨刃 ---------------- */
function bandit(L) {
  const rigid = [], skinned = [], cloth = [];
  const hide = stripes(0x6a6a4a, 0x4a4c34, 10, 0.5);
  rigid.push(R(L, 'spine_03', [
    cyl(0.13, 0.36, 0.2, 16, { y: 1.43, z: -0.01, sx: 1.12, sz: 0.82, c: hide }, true),
    cyl(0.27, 0.44, 0.22, 16, { y: 1.28, z: -0.01, sx: 1.12, sz: 0.82, c: stripes(0x5c5c40, 0x3f4030, 10, 0.5) }, true),
    box(0.05, 0.62, 0.02, { y: 1.27, z: 0.118, rz: 0.72, c: 0x1a1c14 })
  ]));
  rigid.push(R(L, 'Head', [
    cyl(0.094, 0.094, 0.042, 14, { y: 1.745, z: 0.003, sz: 1.3, c: 0x6a5c3a, g: 0.06 }, true),
    box(0.05, 0.05, 0.04, { y: 1.745, z: -0.125, c: 0x3a2f22, g: 0.04 }),
    cone(0.045, 0.24, 6, { x: -0.1, y: 1.845, rz: 0.45, c: 0xd8cfae, g: 0.05 }),
    cone(0.045, 0.24, 6, { x: 0.1, y: 1.845, rz: -0.45, c: 0xd8cfae, g: 0.05 })
  ]));
  rigid.push(R(L, 'clavicle_r', [sph(0.125, { x: -0.25, y: 1.5, z: -0.03, sy: 0.6, c: 0x4a4c34 })]));
  rigid.push(R(L, 'pelvis', [
    cyl(0.17, 0.176, 0.07, 16, { y: 1.0, z: -0.005, sx: 1.1, sz: 0.92, c: 0x1a1c14 }, true),
    box(0.1, 0.11, 0.06, { x: -0.16, y: 0.94, z: 0.1, c: 0x3f4030 })
  ]));
  const sw = sword(L, { fist: FIST, len: 0.78, w: 0.078, tip: 0.17, thick: 0.012, handle: 0.24, grip: 0x241f18, guardC: 0x6a6046, blade: 0x6a6a52, edge: 0xc8ff9a, edgeGlow: 0.45 });
  rigid.push(R(L, 'hand_r', sw.geos, 'weapon'));
  cloth.push({ bone: 'Head', a: [-0.03, 1.745, -0.13], b: [0.03, 1.745, -0.13], cols: 2, rows: 5, length: 0.36, width: 0.06, color: 0x4a4432, glow: 0.1, damping: 0.9, gravity: 7, wind: 1.4, radius: 0.17 });
  return { rigid, skinned, cloth, tip: sw.tip, base: sw.base };
}

/* ---------------- 符修：法冠 + 符囊 + 灵弓 ---------------- */
function archer(L) {
  const rigid = [], skinned = [], cloth = [];
  rigid.push(R(L, 'Head', [
    sph(0.128, { y: 1.7, z: -0.005, c: 0x2a4a52 }, 14, 8, 0, PI * 0.6),
    sph(0.118, { y: 1.665, z: 0.006, c: 0xd0b090 }, 14, 8, PI * 0.52, PI * 0.42),
    cone(0.05, 0.16, 6, { y: 1.76, z: -0.14, rx: -1.9, c: 0x16202a })
  ]));
  rigid.push(R(L, 'spine_03', [
    box(0.36, 0.3, 0.05, { y: 1.33, z: 0.105, c: 0x2a4a52 }),
    box(0.05, 0.6, 0.02, { y: 1.3, z: 0.135, rz: -0.72, c: 0x1a2c2e }),
    cyl(0.05, 0.05, 0.42, 8, { x: -0.09, y: 1.32, z: -0.19, rz: 0.3, c: 0x2a3a46 }),
    box(0.02, 0.1, 0.02, { x: -0.17, y: 1.56, z: -0.19, c: 0xe8e0cc, g: 0.3 }),
    box(0.02, 0.1, 0.02, { x: -0.14, y: 1.57, z: -0.22, c: 0xe8e0cc, g: 0.3 }),
    box(0.02, 0.1, 0.02, { x: -0.19, y: 1.55, z: -0.16, c: 0xe8e0cc, g: 0.3 })
  ]));
  rigid.push(R(L, 'pelvis', [cyl(0.17, 0.176, 0.07, 16, { y: 1.0, z: -0.005, sx: 1.1, sz: 0.92, c: 0x1a2c2e }, true)]));
  const cb = [
    box(0.045, 0.05, 0.62, { z: 0.2, c: 0x3a5a5e }),
    box(0.52, 0.03, 0.036, { z: 0.47, c: 0x2a3a46 }),
    box(0.52, 0.008, 0.008, { z: 0.3, c: 0xe8e0cc, g: 0.3 }),
    box(0.018, 0.018, 0.36, { y: 0.036, z: 0.32, c: 0x9fe8ff, g: 0.35 }),
    box(0.03, 0.1, 0.03, { y: -0.06, z: 0.02, c: 0x1d2a2c })
  ];
  for (const g of cb) { g.rotateY(-HP); g.translate(FIST[0], FIST[1], FIST[2]); }
  rigid.push(R(L, 'hand_r', cb, 'weapon'));
  const inv = L.restInv[L.index.hand_r];
  return { rigid, skinned, cloth, tip: new THREE.Vector3(FIST[0] - 0.5, FIST[1] + 0.036, FIST[2]).applyMatrix4(inv).toArray(), base: new THREE.Vector3(FIST[0] - 0.1, FIST[1], FIST[2]).applyMatrix4(inv).toArray() };
}

/* ---------------- 法修：法冠 + 灵珠 + 丹炉 ---------------- */
function gunner(L) {
  const rigid = [], skinned = [], cloth = [];
  rigid.push(R(L, 'Head', [
    cone(0.38, 0.17, 22, { y: 1.835, z: 0.01, rx: 0.06, c: stripes(0x4a2f52, 0x2c1e33, 12, 0.07) }, true),
    cyl(0.018, 0.03, 0.06, 6, { y: 1.94, z: 0.02, c: 0xc060ff, g: 0.6 }),
    sph(0.115, { y: 1.665, z: 0.006, c: 0xd2b598 }, 14, 8, PI * 0.52, PI * 0.42)
  ]));
  rigid.push(R(L, 'spine_03', [
    box(0.055, 0.62, 0.02, { y: 1.27, z: 0.12, rz: 0.72, c: 0x2c1e33 }),
    ico(0.05, { x: -0.1, y: 1.4, z: 0.135, c: 0x3a2a46, g: 0.1 }),
    ico(0.05, { y: 1.27, z: 0.145, c: 0x3a2a46, g: 0.1 }),
    ico(0.05, { x: 0.1, y: 1.14, z: 0.135, c: 0x3a2a46, g: 0.1 })
  ]));
  rigid.push(R(L, 'spine_02', [
    cyl(0.13, 0.11, 0.3, 10, { y: 1.25, z: -0.2, c: 0x2a1e33 }),
    ico(0.07, { x: -0.05, y: 1.42, z: -0.2, c: 0x1a1410 }),
    ico(0.07, { x: 0.06, y: 1.42, z: -0.21, c: 0x1a1410 })
  ]));
  rigid.push(R(L, 'pelvis', [cyl(0.17, 0.176, 0.07, 16, { y: 1.0, z: -0.005, sx: 1.1, sz: 0.92, c: 0x1a1410 }, true)]));
  rigid.push(R(L, 'hand_r', [
    ico(0.11, { x: -0.83, y: 1.4, z: -0.06, c: 0x2a1e33 }),
    cyl(0.04, 0.05, 0.05, 6, { x: -0.83, y: 1.52, z: -0.06, c: 0x4a3624 }),
    box(0.03, 0.03, 0.1, { x: -0.83, y: 1.57, z: -0.03, c: 0xb060ff, g: 2.6 })
  ], 'pot'));
  return { rigid, skinned, cloth };
}

/* ---------------- 护道：玄铁法盔 + 肩甲 + 灵盾 ---------------- */
function shield(L) {
  const rigid = [], skinned = [], cloth = [];
  rigid.push(R(L, 'Head', [
    sph(0.132, { y: 1.705, c: 0x2e3a46 }, 14, 8, 0, PI * 0.55),
    torus(0.132, 0.012, { y: 1.69, rx: HP, c: 0xc8a85a, g: 0.15 }, 5, 16),
    cone(0.04, 0.2, 6, { y: 1.93, c: 0xa8352a, g: 0.3 }),
    sph(0.118, { y: 1.665, z: 0.006, c: 0xc9ab88 }, 14, 8, PI * 0.52, PI * 0.42)
  ]));
  for (const s of [-1, 1]) rigid.push(R(L, s < 0 ? 'clavicle_r' : 'clavicle_l', [
    sph(0.135, { x: s * 0.25, y: 1.5, z: -0.03, sy: 0.6, c: 0x2e3a46 }),
    box(0.2, 0.02, 0.2, { x: s * 0.25, y: 1.44, z: -0.03, c: 0xc8a85a, g: 0.15 })
  ]));
  rigid.push(R(L, 'spine_03', [
    box(0.34, 0.27, 0.045, { y: 1.33, z: 0.11, c: 0x2e3a46 }),
    box(0.3, 0.03, 0.05, { y: 1.22, z: 0.115, c: 0xc8a85a, g: 0.15 }),
    box(0.3, 0.03, 0.05, { y: 1.43, z: 0.115, c: 0xc8a85a, g: 0.15 })
  ]));
  skinned.push(skirt(L, { y0: 1.02, y1: 0.62, r0: 0.18, r1: 0.275, sx: 1.1, sz: 0.92, cols: 18, rows: 5, oz: -0.005, color: 0x2e3a46, hem: 0xc8a85a }));
  rigid.push(R(L, 'pelvis', [cyl(0.176, 0.182, 0.08, 16, { y: 1.0, z: -0.005, sx: 1.1, sz: 0.92, c: 0xa8352a }, true)]));
  const sh = [
    box(0.62, 0.98, 0.05, { c: 0x2e3a46 }),
    box(0.66, 0.07, 0.07, { y: 0.46, c: 0x54626e }), box(0.66, 0.07, 0.07, { y: -0.46, c: 0x54626e }),
    box(0.07, 0.98, 0.07, { x: -0.3, c: 0x54626e }), box(0.07, 0.98, 0.07, { x: 0.3, c: 0x54626e }),
    cyl(0.13, 0.13, 0.07, 12, { z: 0.04, rx: HP, c: 0xc8a85a, g: 0.2 }),
    box(0.44, 0.06, 0.02, { y: -0.22, z: 0.035, c: 0xa8352a, g: 0.4 }), box(0.06, 0.44, 0.02, { y: -0.22, z: 0.035, c: 0xa8352a, g: 0.4 })
  ];
  for (const g of sh) { g.rotateX(-HP); g.translate(0.6, 1.545, -0.071); }
  rigid.push(R(L, 'lowerarm_l', sh, 'shield'));
  const sw = sword(L, { fist: FIST, len: 0.62, w: 0.07, tip: 0.12, thick: 0.012, handle: 0.22, grip: 0x1d2a2c, guardC: 0xc8a85a, blade: 0x9fe8ff, edge: 0xffffff, edgeGlow: 0.55 });
  rigid.push(R(L, 'hand_r', sw.geos, 'weapon'));
  return { rigid, skinned, cloth, tip: sw.tip, base: sw.base };
}

/* ---------------- 妖王：骨角 + 妖袍 + 妖刃 ---------------- */
function boss(L) {
  const rigid = [], skinned = [], cloth = [];
  rigid.push(R(L, 'Head', [
    sph(0.14, { y: 1.71, c: 0x2e1a24 }, 14, 8, 0, PI * 0.55),
    torus(0.14, 0.016, { y: 1.69, rx: HP, c: 0xc8a85a, g: 0.25 }, 5, 16),
    cone(0.045, 0.36, 6, { x: -0.16, y: 1.87, rz: 0.75, c: 0xd8cfae, g: 0.3 }),
    cone(0.045, 0.36, 6, { x: 0.16, y: 1.87, rz: -0.75, c: 0xd8cfae, g: 0.3 }),
    sph(0.12, { y: 1.665, z: 0.006, c: 0x9a7a62 }, 14, 8, PI * 0.5, PI * 0.44),
    box(0.05, 0.022, 0.02, { x: -0.04, y: 1.722, z: 0.114, c: 0xff5aa0, g: 4 }),
    box(0.05, 0.022, 0.02, { x: 0.04, y: 1.722, z: 0.114, c: 0xff5aa0, g: 4 })
  ]));
  rigid.push(R(L, 'spine_03', [
    ico(0.3, { y: 1.46, z: -0.03, sx: 1.35, sy: 0.42, c: stripes(0x3a2a3e, 0x241a28, 7, 0.09) }, 1),
    box(0.4, 0.3, 0.06, { y: 1.31, z: 0.12, c: 0x2e1a24 }),
    box(0.36, 0.035, 0.07, { y: 1.19, z: 0.125, c: 0xc8a85a, g: 0.25 }),
    box(0.36, 0.035, 0.07, { y: 1.42, z: 0.125, c: 0xc8a85a, g: 0.25 })
  ]));
  for (const s of [-1, 1]) rigid.push(R(L, s < 0 ? 'clavicle_r' : 'clavicle_l', [
    sph(0.17, { x: s * 0.27, y: 1.52, z: -0.03, sy: 0.62, c: 0x2e1a24 }),
    cone(0.04, 0.22, 5, { x: s * 0.34, y: 1.66, rz: -s * 0.5, c: 0xc8a85a, g: 0.3 })
  ]));
  skinned.push(skirt(L, { y0: 1.02, y1: 0.5, r0: 0.19, r1: 0.36, sx: 1.12, sz: 0.95, gap: 0.3, cols: 22, rows: 7, oz: -0.01, color: 0x2e1a24, hem: 0x8a1a3a, wave: 0.015 }));
  rigid.push(R(L, 'pelvis', [
    cyl(0.185, 0.19, 0.1, 18, { y: 1.0, z: -0.005, sx: 1.1, sz: 0.92, c: 0xc8a85a, g: 0.2 }, true),
    box(0.12, 0.12, 0.05, { y: 1.0, z: 0.185, c: 0xc8a85a, g: 0.35 }),
    box(0.2, 0.34, 0.05, { x: -0.14, y: 0.76, z: 0.15, c: 0x2e1a24 }), box(0.2, 0.34, 0.05, { x: 0.14, y: 0.76, z: 0.15, c: 0x2e1a24 }),
    box(0.2, 0.03, 0.06, { x: -0.14, y: 0.6, z: 0.155, c: 0xc8a85a, g: 0.25 }), box(0.2, 0.03, 0.06, { x: 0.14, y: 0.6, z: 0.155, c: 0xc8a85a, g: 0.25 })
  ]));
  const sw = sword(L, { fist: FIST, len: 1.5, w: 0.2, tip: 0.32, thick: 0.02, handle: 0.56, grip: 0x2a1420, guardC: 0xc8a85a, blade: 0x7a3a52, edge: 0xff6a9a, edgeGlow: 2.2, rings: 4 });
  rigid.push(R(L, 'hand_r', sw.geos, 'weapon'));
  cloth.push({ bone: 'spine_03', a: [-0.3, 1.5, -0.15], b: [0.3, 1.5, -0.15], cols: 6, rows: 8, length: 1.2, width: 0.6, flare: 0.5, color: 0x5a1a4a, color2: 0x2a0a22, glow: 0.05, damping: 0.92, gravity: 8, wind: 0.8, radius: 0.24 });
  return { rigid, skinned, cloth, tip: sw.tip, base: sw.base };
}

export const OUTFITS = { hero, bandit, archer, gunner, shield, boss };