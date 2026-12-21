import * as THREE from 'three';
import { Builder, rng, sway, Decals, Flag, seeThrough, SEE } from './props.js';
import { Nav } from './nav.js';
import { HALF, FORT_Z, WALK, NAV_RAD, START, SPAWNS, STATIC, LIGHTS, N_CONT, N_BAMBOO, genLayout, solidsOf, OUTER, OUTER_BAMBOO, TREES, GATE_X, GATE_LIGHT_X, EXTRACT_X, BEACONS } from './layout.js';

// ============================================================
// 地图：南竹林 → 中荒村 → 北黑风寨。X 东、Z 南；寨墙在 z = -12
// 碰撞体是轴对齐矩形 {x0,z0,x1,z1,h,sight}；sight 的会挡住敌人视线
// 建筑与摆设永远不动；出生点 / 撤离点 / 容器 / 路障 / 敌人 / 竹丛每局由 layout.js 重新生成，applyLayout 应用
// ============================================================
export { HALF, FORT_Z, WALK, START, SPAWNS };
export const CONT = {
  basket: { n: '药篓', t: 1.4 }, sack: { n: '粮袋', t: 1.2 }, crate: { n: '木箱', t: 1.8 }, rack: { n: '兵器架', t: 2.0 }, jar: { n: '酒坛', t: 1.2 },
  chest: { n: '宝箱', t: 2.6 }, vault: { n: '宝库', t: 3.4 }, corpse: { n: '尸首', t: 0.9 }, boss: { n: '寨主尸首', t: 1.6 }
};
const MAX_BARRIER = 3;

/* 容器模型：原点在地上中心。open=true 时盖子掀开 */
function contGeo(kind, open) {
  const b = new Builder(), W = 0x6b4f33, W2 = 0x7d5f3e, D = 0x2a1e14;
  if (kind === 'crate') {
    b.box(0.9, 0.62, 0.9, 0, 0.31, 0, W).box(0.94, 0.07, 0.1, 0, 0.12, 0.46, D).box(0.94, 0.07, 0.1, 0, 0.5, 0.46, D).box(0.94, 0.07, 0.1, 0, 0.12, -0.46, D).box(0.94, 0.07, 0.1, 0, 0.5, -0.46, D);
    if (open) b.box(0.9, 0.02, 0.9, 0, 0.6, 0, 0x0a0806).box(0.98, 0.1, 0.98, 0, 0.82, -0.66, W2, 0, -1.15, 0); else b.box(0.98, 0.1, 0.98, 0, 0.67, 0, W2);
  } else if (kind === 'basket') {
    b.cyl(0.42, 0.33, 0.5, 10, 0, 0.25, 0, 0x8a6a3c).cyl(0.45, 0.45, 0.05, 10, 0, 0.5, 0, 0x6e5230).cone(0.2, 0.36, 5, 0.1, 0.68, 0.05, 0x3f6a3a).cone(0.17, 0.3, 5, -0.14, 0.66, -0.08, 0x4a7a42).box(0.09, 0.09, 0.09, 0.05, 0.63, -0.17, 0xa03030).box(0.08, 0.08, 0.08, -0.1, 0.62, 0.16, 0xb04040);
  } else if (kind === 'sack') {
    b.cyl(0.3, 0.4, 0.62, 8, -0.08, 0.31, 0, 0x9a8a66).cyl(0.13, 0.2, 0.18, 6, -0.08, 0.7, 0, 0x85764f).cyl(0.25, 0.33, 0.52, 8, 0.3, 0.26, 0.14, 0x8f7f5c, 0, 0, 0.35);
  } else if (kind === 'jar') {
    b.cyl(0.32, 0.2, 0.35, 10, 0, 0.175, 0, 0x5a3a2c).cyl(0.16, 0.32, 0.3, 10, 0, 0.5, 0, 0x5a3a2c).cyl(0.16, 0.16, 0.1, 10, 0, 0.7, 0, 0x4a2e22).box(0.36, 0.06, 0.36, 0, 0.78, 0, 0xa02a22);
  } else if (kind === 'rack') {
    b.box(0.08, 1.5, 0.08, -0.55, 0.75, 0, W).box(0.08, 1.5, 0.08, 0.55, 0.75, 0, W).box(1.3, 0.07, 0.07, 0, 1.38, 0, W).box(1.3, 0.07, 0.07, 0, 0.5, 0, W);
    b.cyl(0.025, 0.025, 1.9, 5, -0.32, 0.95, 0.12, 0x6a4a2c, 0, 0.1, 0).cone(0.055, 0.32, 5, -0.32, 2.02, 0.22, 0xc8d0d8, 0, 0.1, 0);
    b.cyl(0.025, 0.025, 1.9, 5, 0.02, 0.95, 0.12, 0x6a4a2c, 0, 0.1, 0).cone(0.055, 0.32, 5, 0.02, 2.02, 0.22, 0xc8d0d8, 0, 0.1, 0);
    b.box(0.07, 1.05, 0.025, 0.34, 1.15, 0.1, 0xb8c0c8, 0, 0.1, 0).box(0.24, 0.05, 0.05, 0.34, 0.6, 0.05, 0x3a2a1c);
  } else {
    const s = kind === 'vault' ? 1.3 : 1, band = kind === 'vault' ? 0x30343a : 0xc9a24a, wood = kind === 'vault' ? 0x3a2a1e : 0x5a3d24, lid = kind === 'vault' ? 0x47331f : 0x6b4a2c;
    b.box(1.0 * s, 0.48 * s, 0.62 * s, 0, 0.24 * s, 0, wood).box(0.08 * s, 0.5 * s, 0.64 * s, -0.32 * s, 0.25 * s, 0, band).box(0.08 * s, 0.5 * s, 0.64 * s, 0.32 * s, 0.25 * s, 0, band);
    if (open) b.box(0.9 * s, 0.02, 0.52 * s, 0, 0.49 * s, 0, 0x0a0806).box(1.04 * s, 0.2 * s, 0.66 * s, 0, 0.86 * s, -0.44 * s, lid, 0, -1.15, 0);
    else b.box(1.04 * s, 0.2 * s, 0.66 * s, 0, 0.58 * s, 0, lid).box(0.08 * s, 0.22 * s, 0.68 * s, -0.32 * s, 0.58 * s, 0, band).box(0.08 * s, 0.22 * s, 0.68 * s, 0.32 * s, 0.58 * s, 0, band);
    b.box(0.13 * s, 0.15 * s, 0.05, 0, 0.42 * s, 0.33 * s, 0xe0b84a);
  }
  return b.build(new THREE.MeshBasicMaterial()).geometry;
}

/* 第六批：被打翻的容器 —— 一地碎木片 / 破陶片（原点在地上中心，不挡路） */
function contBrokenGeo(kind) {
  const b = new Builder(), R = rng(kind.length * 97 + kind.charCodeAt(0)), W = 0x5a4028, D = 0x2a1e14;
  const tint = kind === 'jar' ? 0x5a3a2c : kind === 'sack' ? 0x8f7f5c : kind === 'basket' ? 0x8a6a3c : W;
  for (let i = 0; i < 7; i++) {
    const a = R() * 6.283, rr = 0.15 + R() * 0.75, x = Math.cos(a) * rr, z = Math.sin(a) * rr;
    if (kind === 'jar' || kind === 'basket') b.cyl(0.1 + R() * 0.12, 0.14 + R() * 0.1, 0.05, 6, x, 0.04, z, tint, R() * 6.283, (R() - 0.5) * 0.5, (R() - 0.5) * 0.5);
    else b.box(0.16 + R() * 0.5, 0.06, 0.12 + R() * 0.1, x, 0.05 + R() * 0.05, z, i % 3 ? tint : D, R() * 6.283, (R() - 0.5) * 0.35, (R() - 0.5) * 0.35);
  }
  return b.build(new THREE.MeshBasicMaterial()).geometry;
}

export class World {
  constructor(gfx) {
    this.gfx = gfx;
    this.solids = []; this.sight = STATIC.sight; this.containers = []; this.spawns = []; this.extra = []; this.lights = []; this.extracts = []; this.flags = [];
    this.uTime = { value: 0 }; this.secretOpen = false; this.rocks = STATIC.rocks;
    this.fire = { on: false, x: 0, z: 0 }; this.lantern = { on: false, x: 0, z: 0 };   // 随机事件：起火点 / 巡夜队的灯笼（世界层只管显示）
    this._m4 = new THREE.Matrix4(); this._c3 = new THREE.Vector3();
    this._flatA = null; this._flatN = -1; this._flatStamp = -1; this._stamp = 0;   // 第七批：pushOut 用的扁平碰撞体表（每帧重建）
    this._flatP = null;                                                              // 第十批返工：与 _flatA 并行的 heroPass 标记（断茬只绊敌人不挡主角）
    this.decals = new Decals(128); gfx.scene.add(this.decals.mesh);
    this._build(); this._mkContainers(); this._mkGates(); this._mkBarriers();
    this.nav = new Nav(HALF, [], NAV_RAD);
    // 光源：固定的 29 盏 + 两个撤离点的灯（跟着门走）+ 起火点与巡夜灯笼各预留一盏（不用时亮度 0，场景对象数恒定）
    const mkLight = (x, y, z, color, intensity, flame) => {
      const L = { x, y, z, color: color || 0xffa24a, intensity: intensity === undefined ? 16 : intensity, dist: 13, flame: flame !== false, r: 0, g: 0, b: 0, src: null };
      const c = new THREE.Color(L.color); L.r = c.r; L.g = c.g; L.b = c.b;
      L.src = gfx.lights.add(L.x, L.y, L.z, L.color, L.intensity, L.dist, 0); this.lights.push(L); return L;
    };
    for (const L of LIGHTS) mkLight(L.x, L.y, L.z, L.color, L.intensity, L.flame);
    this.gateLights = { east: mkLight(GATE_LIGHT_X, 2.4, -10, 0x9fffb0, 12, false), west: mkLight(-GATE_LIGHT_X, 2.4, -10, 0x9fffb0, 12, false) };
    this.fireLight = mkLight(0, 1.4, 0, 0xff7a30, 0, true); this.lanternLight = mkLight(0, 1.7, 0, 0xffb060, 0, false);
    // 第七批：两座烽火台各预留一盏灯（点着之前亮度 0；场景对象数恒定）
    this.beaconLights = BEACONS.map((b) => { const L = mkLight(b.x, 2.2, b.z, 0xff7a30, 0, false); L.beacon = b.site; return L; });
    this.beacons = BEACONS.map((b) => ({ x: b.x, z: b.z, h: b.h, site: b.site, n: b.n, on: false }));
    this.applyLayout(genLayout(20261208, 'east'));
    gfx.ground.u.uZone.value.x = FORT_Z;
    // 雾密度由 main.js 按相机距离换算（镜头拉远后保持地面观感不变），这里只给一个初值
    gfx.scene.fog.density = 0.011 * 23 / 29;
  }

  // ---------------- 按局应用布局 ----------------
  _mkGates() {
    // 两个撤离门各一个组，按局挪位置（门柱、门楣、绿灯笼）
    this.gates = {};
    for (const [id, sx] of [['east', 1], ['west', -1]]) {
      const wood = new Builder(), glow = new Builder();
      for (const dz of [-2.1, 2.1]) wood.cyl(0.14, 0.17, 3.5, 6, 0, 1.75, dz, 0x3a2a1c);
      wood.box(0.22, 0.24, 5.2, 0, 3.4, 0, 0x2e2218); wood.box(0.16, 0.18, 4.4, 0, 2.85, 0, 0x2e2218);
      glow.box(0.34, 0.46, 0.34, 0, 2.4, 0, 0x9fffb0);
      const g = new THREE.Group(); g.add(wood.build(this.matStatic), glow.build(new THREE.MeshBasicMaterial({ vertexColors: true }), false));
      g.position.set(sx * GATE_X, 0, 0); this.gfx.scene.add(g); this.gates[id] = g;
    }
  }
  _mkBarriers() {
    // 路障（拒马）：固定 3 个模型，按局换位置 / 朝向 / 长度；几何按长度缓存，不每局新建
    this.barPool = []; this.barGeo = {};
    for (let i = 0; i < MAX_BARRIER; i++) {
      const m = new THREE.Mesh(this._barGeo(1), this.matStatic); m.castShadow = true; m.receiveShadow = true; m.visible = false;
      this.gfx.scene.add(m); this.barPool.push(m);
    }
  }
  _barGeo(len) {
    const key = len.toFixed(1);
    if (this.barGeo[key]) return this.barGeo[key];
    const b = new Builder(), n = Math.max(2, Math.round(len / 0.9));
    b.box(len, 0.14, 0.14, 0, 0.78, 0, 0x33261b); b.box(len, 0.12, 0.12, 0, 0.36, 0, 0x33261b);
    for (let i = 0; i < n; i++) { const x = -len / 2 + (i + 0.5) * len / n; b.cyl(0.035, 0.07, 1.6, 5, x, 0.72, 0.16, 0x4a3626, 0, 0.52, 0); b.cyl(0.035, 0.07, 1.6, 5, x, 0.72, -0.16, 0x4a3626, 0, -0.52, 0); }
    return (this.barGeo[key] = b.geometry());
  }
  applyLayout(L) {
    this.layout = L;
    // 碰撞体与寻路网格（第六批：sight 必须是拷贝 —— 物件系统会往里加 / 撤「挡视线」的倒木和掩体）
    this.solids = solidsOf(L); this.sight = STATIC.sight.slice(); this.nav.rebuild(this.solids);
    // 容器：29 个模型固定存在，换位置 / 种类
    this.containers = L.containers.map((c, i) => {
      const m = this.contPool[i]; m.geometry = this.contGeo[c.kind]; m.material = this.matCont; m.position.set(c.x, 0, c.z); m.visible = true; m.userData.kind = c.kind;
      return { kind: c.kind, x: c.x, z: c.z, lock: c.lock, mesh: m };
    });
    for (let i = L.containers.length; i < this.contPool.length; i++) this.contPool[i].visible = false;
    // 撤离点：门和灯跟着走
    this.extracts = L.extracts.map((e) => ({ id: e.id, n: e.n, x: e.x, z: e.z, r: e.r, open: e.open, need: e.need, wait: false }));
    for (const e of this.extracts) {
      if (e.need) continue;
      const sx = e.x < 0 ? -1 : 1; this.gates[e.id].position.set(sx * GATE_X, 0, e.z);
      const g = this.gateLights[e.id]; g.x = g.src.x = sx * GATE_LIGHT_X; g.z = g.src.z = e.z;
    }
    // 路障
    for (let i = 0; i < this.barPool.length; i++) {
      const m = this.barPool[i], b = L.barriers[i];
      if (!b) { m.visible = false; continue; }
      const w = b.x1 - b.x0, d = b.z1 - b.z0, alongZ = d > w;
      m.geometry = this._barGeo(alongZ ? d : w); m.position.set((b.x0 + b.x1) / 2, 0, (b.z0 + b.z1) / 2); m.rotation.y = alongZ ? Math.PI / 2 : 0; m.visible = true;
    }
    // 竹丛：110 丛全部走同一个实例化网格
    const M = this._m4, C = this._c3, B = this.bamGrove;
    for (let i = 0; i < N_BAMBOO; i++) {
      const q = L.bamboo[i]; if (!q) continue;
      M.makeRotationY(q.rot); M.scale(C.set(q.s, q.s, q.s)); M.setPosition(q.x, 0, q.z);
      B.setMatrixAt(i, M); B.setColorAt(i, C.set(q.tint, q.tint * 0.97, q.tint * 0.93));
    }
    B.instanceMatrix.needsUpdate = true; if (B.instanceColor) B.instanceColor.needsUpdate = true;
    // 第六批：树 / 树桩 / 竹签 / 外圈野竹每局复原（物件系统开局时再按布局接管）
    for (let i = 0; i < TREES.length; i++) {
      const t = TREES[i];
      M.makeRotationY(t.rot); M.scale(C.set(t.r / 0.45, t.h / 5, t.r / 0.45)); M.setPosition(t.x, 0, t.z);
      this.treeMesh.setMatrixAt(i, M); this.stumpMesh.setMatrixAt(i, this._zero);
    }
    this.treeMesh.instanceMatrix.needsUpdate = true; this.stumpMesh.instanceMatrix.needsUpdate = true;
    for (let i = 0; i < this.stakeMesh.count; i++) this.stakeMesh.setMatrixAt(i, this._zero);
    this.stakeMesh.instanceMatrix.needsUpdate = true;
    // 第七批：断竹茬 / 烽火台每局复原
    for (let i = 0; i < this.spentMesh.count; i++) this.spentMesh.setMatrixAt(i, this._zero);
    this.spentMesh.instanceMatrix.needsUpdate = true;
    for (let i = 0; i < this.beacons.length; i++) this.setBeacon(i, false);
    for (let i = 0; i < OUTER_BAMBOO.length; i++) this.setBam('outer', i, true);
    // 敌人
    this.spawns = L.spawns; this.extra = L.extra;
    // 事件
    this.fire.on = false; this.lantern.on = false; this.fireLight.intensity = 0; this.lanternLight.intensity = 0;
  }

  // ---------------- 场景网格 ----------------
  _build() {
    const R = rng(20261208), jit = (c, k) => new THREE.Color(c).multiplyScalar(1 - k + R() * 2 * k);
    const wood = new Builder(), stone = new Builder(), roof = new Builder(), cloth = new Builder(), plain = new Builder(), glow = new Builder();
    const M = () => new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.86, metalness: 0 });
    this.matStatic = M();
    const pal = (x0, z0, x1, z1) => {
      const alongX = Math.abs(x1 - x0) > Math.abs(z1 - z0), len = alongX ? x1 - x0 : z1 - z0, n = Math.max(1, Math.round(len / 0.62));
      for (let i = 0; i <= n; i++) {
        const t = i / n, x = alongX ? x0 + len * t : x0, z = alongX ? z0 : z0 + len * t, h = 3.0 + R() * 0.6, c = jit(0x4c3a2a, 0.16);
        wood.cyl(0.22, 0.27, h, 6, x, h / 2, z, c); wood.cone(0.22, 0.5, 6, x, h + 0.25, z, c);
      }
      const cx = (x0 + x1) / 2, cz = (z0 + z1) / 2;
      wood.box(alongX ? len : 0.14, 0.16, alongX ? 0.14 : len, cx, 2.3, cz, 0x33261b); wood.box(alongX ? len : 0.14, 0.16, alongX ? 0.14 : len, cx, 1.1, cz, 0x33261b);
    };
    const house = (x0, z0, x1, z1, o) => {
      const w = x1 - x0, d = z1 - z0, cx = (x0 + x1) / 2, cz = (z0 + z1) / 2, h = o.h || 3.2, rh = o.rh || 1.9, ov = 0.55;
      stone.box(w, h, d, cx, h / 2, cz, o.wall); stone.box(w + 0.3, 0.35, d + 0.3, cx, 0.175, cz, 0x2e3238);
      const W = w + ov * 2, D = d + ov * 2, alongX = W >= D, half = (alongX ? D : W) / 2, a = Math.atan2(rh, half), Ls = Math.hypot(half, rh) + 0.12, t = 0.2;
      if (alongX) {
        roof.box(W, t, Ls, cx, h + rh / 2, cz + half / 2, o.roof, 0, a, 0); roof.box(W, t, Ls, cx, h + rh / 2, cz - half / 2, o.roof, 0, -a, 0);
        roof.box(W + 0.2, 0.26, 0.36, cx, h + rh + 0.06, cz, o.ridge || o.roof);
        stone.box(w - 0.1, rh * 0.62, d * 0.5, cx, h + rh * 0.31, cz, o.wall);
      } else {
        roof.box(D, t, Ls, cx + half / 2, h + rh / 2, cz, o.roof, Math.PI / 2, a, 0); roof.box(D, t, Ls, cx - half / 2, h + rh / 2, cz, o.roof, Math.PI / 2, -a, 0);
        roof.box(0.36, 0.26, D + 0.2, cx, h + rh + 0.06, cz, o.ridge || o.roof);
        stone.box(w * 0.5, rh * 0.62, d - 0.1, cx, h + rh * 0.31, cz, o.wall);
      }
      if (o.door) plain.box(1.2, 2.1, 0.14, cx + (o.doorX || 0), 1.05, z1 + 0.05, 0x17110c);
      if (o.lit) {
        glow.box(0.75, 0.65, 0.1, cx - w * 0.28, 1.9, z1 + 0.05, 0xffb060); glow.box(0.1, 0.65, 0.75, x0 - 0.05, 1.9, cz + d * 0.2, 0xffb060);
        if (w > 9) glow.box(0.75, 0.65, 0.1, cx + w * 0.28, 1.9, z1 + 0.05, 0xffb060);
      } else { plain.box(0.75, 0.65, 0.1, cx - w * 0.28, 1.9, z1 + 0.05, 0x0c0b0a); plain.box(0.1, 0.65, 0.75, x0 - 0.05, 1.9, cz + d * 0.2, 0x0c0b0a); }
    };
    const ruin = (x0, z0, x1, z1, h) => {
      const alongX = (x1 - x0) > (z1 - z0), len = alongX ? x1 - x0 : z1 - z0, n = Math.max(1, Math.round(len / 1.1)), th = alongX ? z1 - z0 : x1 - x0;
      for (let i = 0; i < n; i++) {
        const c = (i + 0.5) / n, hh = h * (0.55 + R() * 0.6), col = jit(0x4c5058, 0.12);
        if (alongX) stone.box(len / n + 0.02, hh, th, x0 + len * c, hh / 2, (z0 + z1) / 2, col);
        else stone.box(th, hh, len / n + 0.02, (x0 + x1) / 2, hh / 2, z0 + len * c, col);
      }
    };
    const tent = (x0, z0, x1, z1, c) => {
      const w = x1 - x0, d = z1 - z0, cx = (x0 + x1) / 2, cz = (z0 + z1) / 2;
      for (const [x, z] of [[x0, z0], [x1, z0], [x0, z1], [x1, z1]]) wood.cyl(0.07, 0.09, 2.3, 5, x, 1.15, z, 0x3a2a1c);
      cloth.cone(Math.SQRT1_2, 1.5, 4, cx, 3.05, cz, c, Math.PI / 4, 0, 0, w + 0.8, d + 0.8);
    };
    const torch = (x, z, h) => { wood.cyl(0.05, 0.07, h || 2.5, 5, x, (h || 2.5) / 2, z, 0x2a1e14); wood.cyl(0.12, 0.07, 0.3, 6, x, (h || 2.5) + 0.1, z, 0x1a120c); };

    // ---- 黑风寨 ----
    pal(-20.4, -12, -5.2, -12); pal(5.2, -12, 20.4, -12);
    pal(-20, -22, -20, -12); pal(-20, -34.4, -20, -25); pal(20, -34.4, 20, -12); pal(-20.4, -34, 20.4, -34);
    for (const s of [-1, 1]) {
      wood.box(2.4, 5.0, 2.4, s * 4.2, 2.5, -12, 0x3e2e20); wood.box(2.7, 0.25, 2.7, s * 4.2, 5.1, -12, 0x2e2218);
      roof.cone(Math.SQRT1_2, 1.7, 4, s * 4.2, 6.05, -12, 0x262b33, Math.PI / 4, 0, 0, 3.3, 3.3);
      wood.box(0.16, 3.4, 2.6, s * 2.9, 1.7, -13.5, 0x2c2018, s * 0.22);
    }
    wood.box(6.6, 0.5, 0.7, 0, 4.4, -12, 0x33261b);
    for (const x of [-1.6, 1.6]) { const f = new Flag(0.9, 2.4, 0x7a1c18, this.uTime); f.mesh.position.set(x, 4.15, -11.55); this.gfx.scene.add(f.mesh); this.flags.push(f); }
    house(-8, -32, 8, -25, { h: 4.2, rh: 2.6, wall: 0x3a2620, roof: 0x22262c, ridge: 0x7a1c18, lit: true });
    plain.box(3.2, 3.2, 0.16, 0, 1.6, -24.94, 0x140e0a); plain.box(2.8, 0.8, 0.14, 0, 4.35, -24.9, 0x1a1410);
    for (const x of [-7, -3.5, 0, 3.5, 7]) wood.cyl(0.3, 0.33, 4.2, 8, x, 2.1, -24.3, 0x5a1e18);
    for (const x of [-5, 5]) glow.box(0.5, 0.7, 0.5, x, 3.3, -24.2, 0xffb060);
    stone.box(6, 3.2, 4.7, 14.5, 1.6, -29.85, 0x454a52); stone.box(6.3, 0.4, 5, 14.5, 0.2, -29.85, 0x2e3238);
    roof.box(6.9, 0.26, 5.6, 14.5, 3.36, -29.85, 0x262b33); roof.box(6.9, 0.3, 0.4, 14.5, 3.55, -29.85, 0x1c2026);
    plain.box(1.6, 2.4, 0.14, 14.5, 1.2, -27.44, 0x15181c).box(1.7, 0.12, 0.16, 14.5, 0.7, -27.43, 0x30343a).box(1.7, 0.12, 0.16, 14.5, 1.7, -27.43, 0x30343a);
    for (const x of [13.2, 15.8]) glow.box(0.3, 0.4, 0.3, x, 2.4, -27.3, 0xffb060);
    wood.box(3, 5.2, 3, 17.1, 2.6, -14.3, 0x3a2c20); wood.box(3.7, 0.2, 3.7, 17.1, 5.3, -14.3, 0x2e2218);
    for (const [dx, dz] of [[-1.6, -1.6], [1.6, -1.6], [-1.6, 1.6], [1.6, 1.6]]) wood.cyl(0.09, 0.09, 2.2, 5, 17.1 + dx, 6.4, -14.3 + dz, 0x2e2218);
    roof.cone(Math.SQRT1_2, 1.5, 4, 17.1, 8.2, -14.3, 0x262b33, Math.PI / 4, 0, 0, 4.4, 4.4);
    tent(-16, -18.5, -10.5, -14.5, 0x5c4a38); tent(-16, -24.5, -10.5, -20.5, 0x54463a);
    for (const [x, z] of [[-6.5, -22.5], [6.5, -22.5]]) { plain.cyl(0.4, 0.28, 0.9, 8, x, 0.45, z, 0x23262b).cyl(0.52, 0.4, 0.22, 8, x, 0.98, z, 0x15171a); }
    for (let i = 0; i < 7; i++) { const a = i / 7 * 6.283; plain.rock(0.17, Math.cos(a) * 0.55, 0.1, -17.55 + Math.sin(a) * 0.55, 0x3a3e44, 0.7, 11 + i); }
    for (const a of [0.4, 1.5, 2.6]) plain.cyl(0.07, 0.07, 0.9, 5, 0, 0.16, -17.55, 0x241a12, a, 1.3, 0);
    plain.box(1.1, 1.0, 1.1, 10.95, 0.5, -20.9, 0x6b4f33).box(1.0, 0.9, 1.0, 12.2, 0.45, -20.8, 0x5e452c).box(0.9, 0.8, 0.9, 11.5, 1.4, -20.9, 0x75573a).box(0.6, 0.6, 0.6, 12.6, 1.2, -21.3, 0x6b4f33);
    torch(-3.6, -10.5, 2.6); torch(3.6, -10.5, 2.6); torch(17.4, -17.4); torch(-17.6, -16.5);
    for (let i = 0; i < 6; i++) plain.rock(0.3 + R() * 0.25, -20 + (R() - 0.5) * 1.4, 0.15, -23.5 + (R() - 0.5) * 3.6, jit(0x3c3a38, 0.15), 0.6, 31 + i);
    plain.box(1.9, 0.12, 1.9, -15, 0.07, -31, 0x1c1a18).box(0.5, 0.06, 0.09, -15, 0.15, -31, 0x4a4e55).box(1.9, 0.05, 0.1, -15, 0.13, -30.2, 0x30343a);
    // ---- 荒村 ----
    house(-16, -1, -8, 5, { wall: 0x4a4640, roof: 0x2a3038, lit: true, door: true, doorX: 1.6 });
    house(7.5, 0, 14.5, 6, { wall: 0x453e38, roof: 0x30343a, door: true, doorX: -1.4 });
    house(9.5, -9, 16.5, -3, { wall: 0x4c4842, roof: 0x282d34, lit: true, door: true, doorX: 0 });
    ruin(-17, -9.5, -9, -9, 2.2); ruin(-17, -9.5, -16.5, -4.5, 1.6); ruin(-17, -5, -14.2, -4.5, 1.8); ruin(-11.8, -5, -9, -4.5, 1.8); ruin(-9.5, -9.5, -9, -7.2, 2.0); ruin(-9.5, -5.8, -9, -4.5, 1.4);
    ruin(-5, -6.6, -1.5, -6.1, 1.1); ruin(4.5, -9.4, 7.5, -8.9, 1.2);
    stone.cyl(0.85, 0.9, 0.85, 10, 0, 0.425, -2, 0x50545c); plain.cyl(0.62, 0.62, 0.04, 10, 0, 0.86, -2, 0x05070a);
    for (const x of [-0.82, 0.82]) wood.cyl(0.07, 0.08, 2.3, 5, x, 1.15, -2, 0x3a2a1c);
    wood.box(1.9, 0.12, 0.12, 0, 2.25, -2, 0x3a2a1c);
    roof.box(2.3, 0.1, 1.0, 0, 2.5, -1.75, 0x2a3038, 0, 0.5, 0); roof.box(2.3, 0.1, 1.0, 0, 2.5, -2.25, 0x2a3038, 0, -0.5, 0);
    plain.box(3, 0.95, 1.1, 2.5, 0.475, 2.9, 0x5a4028).box(0.4, 0.25, 0.4, 1.6, 1.08, 2.9, 0x8a6a3c).box(0.35, 0.2, 0.35, 2.4, 1.05, 2.8, 0x6e5230).box(0.5, 0.3, 0.3, 3.3, 1.1, 3.0, 0x7a2a22);
    for (const [x, z] of [[1.1, 2.35], [3.9, 2.35], [1.1, 3.45], [3.9, 3.45]]) wood.cyl(0.05, 0.06, 2.2, 5, x, 1.1, z, 0x3a2a1c);
    cloth.box(3.5, 0.07, 1.9, 2.5, 2.25, 2.9, 0x6e2f28);
    plain.box(2.0, 0.45, 1.2, -3.4, 0.75, 6.1, 0x4e3826).cyl(0.42, 0.42, 0.1, 10, -3.4, 0.42, 5.45, 0x2a1e14, 0, Math.PI / 2, 0).cyl(0.42, 0.42, 0.1, 10, -3.4, 0.42, 6.75, 0x2a1e14, 0, Math.PI / 2, 0);
    plain.box(1.3, 0.08, 0.08, -1.9, 0.72, 5.8, 0x3a2a1c).box(1.3, 0.08, 0.08, -1.9, 0.72, 6.4, 0x3a2a1c).box(1.6, 0.5, 0.9, -3.4, 1.2, 6.1, 0x6b4f33);
    /* 荒村那棵枯树（19.1,-1.1）也改走实例化网格：见下面 treeMesh */
    torch(-7.4, -2.2); torch(6.9, -1.2); torch(-12.9, -3.9, 2.3);
    for (const [x, z] of [[-7.2, 4.6], [-6.4, 4.9], [6.6, 5.6], [16.9, -3.2], [-8.4, -5.6], [8.6, -2.4]]) plain.cyl(0.34, 0.3, 0.8, 9, x, 0.4, z, jit(0x4a3424, 0.15)).cyl(0.35, 0.35, 0.05, 9, x, 0.55, z, 0x15100c);
    // ---- 竹林 ----
    stone.box(2.4, 1.7, 2.4, -20, 0.85, 20, 0x565a62); stone.box(2.7, 0.3, 2.7, -20, 0.15, 20, 0x3a3e44);
    roof.box(3.1, 0.16, 1.8, -20, 2.1, 20.55, 0x2c333c, 0, 0.5, 0); roof.box(3.1, 0.16, 1.8, -20, 2.1, 19.45, 0x2c333c, 0, -0.5, 0); roof.box(3.2, 0.22, 0.3, -20, 2.55, 20, 0x22272e);
    plain.box(0.7, 0.5, 0.5, -20, 0.25, 21.6, 0x3a3e44); glow.box(0.1, 0.22, 0.1, -20.15, 0.6, 21.6, 0xffc070); glow.box(0.1, 0.16, 0.1, -19.85, 0.58, 21.62, 0xffc070);
    plain.box(0.14, 0.1, 1.3, -20, 1.25, 21.23, 0x8a1c18);
    tent(15, 20.5, 18.5, 23.5, 0x4c4436);
    for (let i = 0; i < 6; i++) { const a = i / 6 * 6.283; plain.rock(0.15, 16.8 + Math.cos(a) * 0.5, 0.09, 22 + Math.sin(a) * 0.5, 0x3a3e44, 0.7, 51 + i); }
    plain.box(1.8, 0.4, 1.2, -6, 0.7, 28, 0x4a3626).cyl(0.4, 0.4, 0.1, 10, -6, 0.4, 27.35, 0x2a1e14, 0, Math.PI / 2, 0).cyl(0.4, 0.4, 0.1, 10, -6, 0.4, 28.65, 0x2a1e14, 0, Math.PI / 2, 0);
    for (const [x, z, r] of this.rocks) stone.rock(r, x, r * 0.35, z, 0x3c424a, 0.7, 7 + Math.round(x * 3 + z));

    // ---- 外圈荒野（第五批：世界放大）----
    /* 四片新地方（东渡 / 西陌 / 南林 / 北坟）里的固定景物。位置与碰撞体都来自 layout.js 的
       OUTER（固定种子生成，每次构建一致）→ 合并进下面那几张网格，场景对象数不随局数变。 */
    let propSeed = 900;
    for (const p of OUTER.props) {
      const x = p.x, z = p.z, w = p.w || 0, d = p.d || 0;
      if (p.t === 'ruin') ruin(x - w / 2, z - d / 2, x + w / 2, z + d / 2, p.h);
      else if (p.t === 'hut') house(x - w / 2, z - d / 2, x + w / 2, z + d / 2, { h: p.h, rh: 1.25, wall: 0x453c34, roof: 0x2c3138 });
      else if (p.t === 'tower') {   // 哨塔：四根柱 + 平台 + 顶
        const hw = w / 2 - 0.2;
        for (const [dx, dz] of [[-hw, -hw], [hw, -hw], [-hw, hw], [hw, hw]]) wood.cyl(0.11, 0.14, p.h, 5, x + dx, p.h / 2, z + dz, 0x3a2a1c);
        wood.box(w, 0.16, d, x, p.h, z, 0x33261b);
        roof.cone(Math.SQRT1_2, 1.2, 4, x, p.h + 0.62, z, 0x262b33, Math.PI / 4, 0, 0, w * 1.15, d * 1.15);
        plain.box(w * 0.7, 0.1, d * 0.7, x, p.h + 0.1, z, 0x1c1a18);
      }
      else if (p.t === 'kiln') {   // 窑：砖砌圆筒 + 火口
        stone.cyl(w * 0.45, w * 0.5, p.h, 10, x, p.h / 2, z, 0x4a4038);
        stone.cyl(w * 0.5, w * 0.5, 0.22, 10, x, p.h, z, 0x32302c);
        plain.box(w * 0.3, p.h * 0.4, 0.3, x, p.h * 0.2, z + w * 0.46, 0x140f0a);
      }
      else if (p.t === 'stack') {   // 货堆
        plain.box(w, p.h * 0.6, d, x, p.h * 0.3, z, 0x4e3826).box(w * 0.7, p.h * 0.5, d * 0.7, x + 0.2, p.h * 0.8, z, 0x5a4028);
        wood.box(w * 1.05, 0.08, 0.08, x, p.h * 0.62, z, 0x2a1e14);
      }
      else if (p.t === 'rock') stone.rock(p.r, x, p.r * 0.35, z, 0x3c424a, 0.7, propSeed++);
      else if (p.t === 'tree') { /* 第六批：枯树改走实例化网格（treeMesh），倒得下去 */ }
      else if (p.t === 'tomb') {   // 坟冢：土堆 + 块碑
        plain.cyl(p.r, p.r * 1.15, p.h, 8, x, p.h / 2, z, jit(0x3a3228, 0.12));
        stone.box(p.r * 0.5, p.h * 1.5, 0.16, x, p.h * 0.9, z, 0x54585e, 0, 0.2, 0.06);
      }
      else if (p.t === 'tent') tent(x - w / 2, z - d / 2, x + w / 2, z + d / 2, 0x4a4234);
      else if (p.t === 'boat') {   // 第七批：渡船 —— 船身 + 两头收尖 + 两块船板 + 一根篙
        const h = p.h;
        plain.box(w * 0.62, h * 0.55, d, x, h * 0.28, z, 0x4a3626);
        plain.box(w * 0.22, h * 0.45, d * 0.82, x - w * 0.38, h * 0.36, z, 0x3e2c1e, 0, 0, 0.45);
        plain.box(w * 0.22, h * 0.45, d * 0.82, x + w * 0.38, h * 0.36, z, 0x3e2c1e, 0, 0, -0.45);
        wood.box(w * 0.1, 0.06, d * 0.9, x - w * 0.13, h * 0.52, z, 0x5a4028); wood.box(w * 0.1, 0.06, d * 0.9, x + w * 0.13, h * 0.52, z, 0x5a4028);
        wood.cyl(0.04, 0.05, 2.4, 5, x + w * 0.3, 1.2, z + d * 0.3, 0x2a1e14, 0, 0.12, 0.1);
      }
      else if (p.t === 'beacon') {   // 第七批：烽火台 —— 石座 + 四根木柱 + 铁盆 + 柴堆（点着后的火由 World.update 画）
        stone.cyl(0.75, 0.95, 1.0, 8, x, 0.5, z, 0x4a4e55).cyl(0.95, 0.75, 0.22, 8, x, 1.11, z, 0x3a3e44);
        for (const [dx, dz] of [[-0.4, -0.4], [0.4, -0.4], [-0.4, 0.4], [0.4, 0.4]]) wood.cyl(0.05, 0.07, 1.5, 5, x + dx, 1.95, z + dz, 0x3a2a1c);
        wood.box(1.0, 0.08, 1.0, x, 2.7, z, 0x33261b);
        plain.cyl(0.5, 0.62, 0.3, 8, x, 2.89, z, 0x1a120c); plain.cyl(0.1, 0.34, 0.5, 6, x, 3.2, z, 0x2a1e14);
      }
      else {   // 篱笆
        const n = Math.max(2, Math.round(w / 1.4));
        for (let i = 0; i <= n; i++) { const px = x - w / 2 + (i * w) / n; wood.cyl(0.05, 0.06, p.h, 4, px, p.h / 2, z, 0x2a1e14); }
        wood.box(w, 0.07, 0.06, x, p.h * 0.75, z, 0x33261b).box(w, 0.07, 0.06, x, p.h * 0.42, z, 0x33261b);
      }
    }
    // 竹子：竹林里的 110 丛每局由 layout.js 重新摆（实例化，改矩阵即可）；地图外圈那一圈用固定种子生成一次
    const mBam = sway(M(), this.uTime, 0.7, true);
    const clumpGeo = (n, h0, h1, seed) => {
      const R = rng(seed), b = new Builder();
      for (let i = 0; i < n; i++) {
        const a = R() * 6.283, rr = R() * 0.45, bx = Math.cos(a) * rr, bz = Math.sin(a) * rr, h = h0 + R() * (h1 - h0), lean = (R() - 0.5) * 0.14, c = jit(0x6f9a52, 0.15);
        b.cyl(0.07, 0.1, h * 0.55, 5, bx, h * 0.275, bz, c, 0, 0, lean);
        b.cyl(0.04, 0.07, h * 0.5, 5, bx - lean * h * 0.8, h * 0.78, bz, c, 0, 0, lean);
        // 竹叶：又小又多的扁叶片（sx 压扁 → 叶片是水平的），俯视才像竹子而不是一丛仙人掌
        for (let k = 0; k < 9; k++) {
          const la = R() * 6.283, ly = h * (0.5 + R() * 0.52), ll = 0.55 + R() * 0.4, off = ll * 0.42;
          b.cone(0.2, ll, 4, bx + Math.cos(la) * off, ly, bz - Math.sin(la) * off, jit(0x3f7a34, 0.3), la, 0, -1.6 + (R() - 0.5) * 0.8, 0.16, 1);
        }
      }
      return b.geometry();
    };
    const inst = (geo, n) => { const m = new THREE.InstancedMesh(geo, mBam, n); m.castShadow = true; m.receiveShadow = true; m.frustumCulled = false; this.gfx.scene.add(m); return m; };
    const place = (mesh, list) => {
      const M = this._m4, C = this._c3;
      list.forEach((q, i) => { M.makeRotationY(q.rot); M.scale(C.set(q.s, q.s, q.s)); M.setPosition(q.x, 0, q.z); mesh.setMatrixAt(i, M); mesh.setColorAt(i, C.set(q.tint, q.tint * 0.97, q.tint * 0.93)); });
      mesh.instanceMatrix.needsUpdate = true; if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    };
    this.bamGrove = inst(clumpGeo(4, 3.4, 5.2, 71), N_BAMBOO);
    const border = [], keep = [{ x: START.x, z: START.z, r: 4.5 }];
    for (const s of SPAWNS) keep.push({ x: s.x, z: s.z, r: 4.5 });
    for (const e of [[EXTRACT_X, -10], [-EXTRACT_X, -10]]) keep.push({ x: e[0], z: e[1], r: 5 });
    const ok = (x, z, gap) => {
      for (const k of keep) { const dx = x - k.x, dz = z - k.z; if (dx * dx + dz * dz < k.r * k.r) return false; }
      for (const q of border) { const dx = x - q.x, dz = z - q.z; if (dx * dx + dz * dz < gap * gap) return false; }
      return true;
    };
    /* 第七批：地图外沿那一圈装饰竹墙跟着 HALF 走（第六批是写死的 48.9 / 56 / 57 / 50 / 55）。
       朝向不变：北、东两面（离镜头远）种高的，西、南两面（离镜头近）种矮的，免得挡视线。 */
    const B0 = HALF + 0.9, B1 = HALF + 9, SP = B1 + 1;   // 外沿起点 / 外沿终点 / 铺开的半宽
    for (let i = 0; i < 2600 && border.length < 350; i++) {
      const x = i % 2 ? B0 + R() * (B1 - B0) : -SP + R() * SP * 2, z = i % 2 ? -SP + R() * (SP + HALF + 5) : -SP + R() * 10;
      if (ok(x, z, 2.3)) border.push({ x, z, rot: R() * 6.283, s: 1 + R() * 0.35, tint: 0.82 + R() * 0.3 });
    }
    for (let i = 0; i < 1400 && border.length < 460; i++) {
      const x = i % 2 ? -B0 - R() * 6 : -(HALF + 7) + R() * (HALF + 7) * 2, z = i % 2 ? -(HALF + 2) + R() * (HALF * 2 + 8) : B0 + R() * 6;
      if (ok(x, z, 3.4)) border.push({ x, z, low: true, rot: R() * 6.283, s: 1 + R() * 0.3, tint: 0.82 + R() * 0.3 });
    }
    // 外圈的野竹（layout.js 固定生成，和静态碰撞体一一对应）
    for (const b of OUTER_BAMBOO) border.push({ x: b.x, z: b.z, rot: b.rot, s: b.s, tint: b.tint });
    const tall = border.filter((q) => !q.low), low = border.filter((q) => q.low);
    this.bamTall = inst(clumpGeo(3, 6, 9, 72), tall.length); place(this.bamTall, tall);
    place(inst(clumpGeo(2, 2.2, 3.2, 73), low.length), low);
    // 第六批：外圈野竹在 bamTall 里的实例下标（物件系统砍竹 / 烧竹时改这一格的矩阵）
    this.outerBamIdx = OUTER_BAMBOO.map((b) => tall.indexOf(b));

    // ---- 第六批：可互动的三张实例化网格（树 / 树桩 / 竹签）----
    // 全部在构造时建好、容量固定：每局只是改矩阵，场景对象数不随局数变
    const mTree = seeThrough(M());
    const tb = new Builder();   // 单位树：树干高 5、粗细按 0.45 的半径；实例里按各自的 h / r 缩放
    tb.cyl(0.14, 0.3, 5, 6, 0, 2.5, 0, 0x241c16).cyl(0.05, 0.1, 2.5, 5, 0.4, 4.0, 0.2, 0x241c16, 0, 0, -0.9).cyl(0.04, 0.08, 2.0, 5, -0.3, 3.6, -0.3, 0x241c16, 0.6, 0, 0.8);
    this.treeMesh = new THREE.InstancedMesh(tb.geometry(), mTree, TREES.length); this.treeMesh.castShadow = true; this.treeMesh.receiveShadow = true; this.treeMesh.frustumCulled = false;
    const sb = new Builder();   // 树桩
    sb.cyl(0.26, 0.32, 0.55, 6, 0, 0.275, 0, 0x2a2018).cyl(0.2, 0.26, 0.12, 6, 0.03, 0.6, -0.02, 0x3a2e22);
    this.stumpMesh = new THREE.InstancedMesh(sb.geometry(), mTree, TREES.length); this.stumpMesh.castShadow = true; this.stumpMesh.receiveShadow = true; this.stumpMesh.frustumCulled = false;
    const kb = new Builder();   // 竹签阵：削尖的竹竿，斜插在地上
    const kr = rng(4242);
    for (let i = 0; i < 9; i++) { const a = kr() * 6.283, rr = 0.15 + kr() * 0.75, bx = Math.cos(a) * rr, bz = Math.sin(a) * rr; kb.cyl(0.035, 0.05, 0.7, 5, bx, 0.3, bz, jit(0x8aa860, 0.12), 0, (kr() - 0.5) * 0.7, (kr() - 0.5) * 0.7).cone(0.05, 0.22, 5, bx, 0.74, bz, 0xd8d0a8, 0, 0, 0); }
    this.stakeMesh = new THREE.InstancedMesh(kb.geometry(), M(), N_BAMBOO + OUTER_BAMBOO.length); this.stakeMesh.castShadow = true; this.stakeMesh.receiveShadow = true; this.stakeMesh.frustumCulled = false;
    // 第七批：踩废的竹签阵留下的断竹茬（第六批踩满 3 次就什么都不剩 —— 玩家看不出这里发生过什么）
    //   镜头拉远一档后太小的茬看不见，所以做得比真竹茬粗壮：9 根、0.25~0.55 米高
    const sp = new Builder(), sr = rng(5151);
    for (let i = 0; i < 9; i++) { const a = sr() * 6.283, rr = 0.2 + sr() * 0.75, bx = Math.cos(a) * rr, bz = Math.sin(a) * rr; sp.cyl(0.05, 0.07, 0.25 + sr() * 0.3, 5, bx, 0.14, bz, jit(0x7a8452, 0.15), 0, (sr() - 0.5) * 1.3, (sr() - 0.5) * 1.3); }
    this.spentMesh = new THREE.InstancedMesh(sp.geometry(), M(), N_BAMBOO + OUTER_BAMBOO.length); this.spentMesh.castShadow = false; this.spentMesh.receiveShadow = true; this.spentMesh.frustumCulled = false;
    this._zero = new THREE.Matrix4().makeScale(0, 0, 0);
    for (let i = 0; i < TREES.length; i++) { this.stumpMesh.setMatrixAt(i, this._zero); }
    for (let i = 0; i < N_BAMBOO + OUTER_BAMBOO.length; i++) { this.stakeMesh.setMatrixAt(i, this._zero); this.spentMesh.setMatrixAt(i, this._zero); }
    for (const m of [this.treeMesh, this.stumpMesh, this.stakeMesh, this.spentMesh]) this.gfx.scene.add(m);

    // ---- 合并成几张网格 ----
    const mWood = seeThrough(M()), mStone = seeThrough(M()), mRoof = seeThrough(M()), mCloth = seeThrough(M());
    this.mWood = wood.build(mWood); this.mStone = stone.build(mStone); this.mRoof = roof.build(mRoof); this.mCloth = cloth.build(mCloth);
    this.mPlain = plain.build(this.matStatic); this.mGlow = glow.build(new THREE.MeshBasicMaterial({ vertexColors: true }), false);
    for (const m of [this.mWood, this.mStone, this.mRoof, this.mCloth, this.mPlain, this.mGlow]) this.gfx.scene.add(m);
  }

  _mkContainers() {
    this.matCont = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.72 });
    this.matLooted = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9, color: 0x6a6a6a });
    this.contGeo = {}; this.contOpen = {}; this.contBroken = {};
    for (const k of ['basket', 'sack', 'crate', 'rack', 'jar', 'chest', 'vault']) { this.contGeo[k] = contGeo(k, false); if (k === 'crate' || k === 'chest' || k === 'vault') this.contOpen[k] = contGeo(k, true); this.contBroken[k] = contBrokenGeo(k); }
    // 固定 29 个模型：每局只是换位置 / 种类 / 可见性（场景对象数恒定）
    this.contPool = [];
    for (let i = 0; i < N_CONT; i++) {
      const m = new THREE.Mesh(this.contGeo.crate, this.matCont); m.castShadow = true; m.receiveShadow = true; m.visible = false;
      this.gfx.scene.add(m); this.contPool.push(m);
    }
  }
  // 新一局：容器复原
  resetContainers() { for (const m of this.contPool) { const k = m.userData.kind; if (k) { m.geometry = this.contGeo[k]; m.material = this.matCont; } } }
  openContainer(c) { if (this.contOpen[c.kind]) c.mesh.geometry = this.contOpen[c.kind]; c.mesh.material = this.matLooted; }
  /* 第六批：打翻的容器换成一地碎木片（模型还是那一个，只换几何） */
  smashContainer(c) { c.mesh.geometry = this.contBroken[c.kind] || this.contBroken.crate; c.mesh.material = this.matLooted; }
  /* 第六批：把一丛竹子摆回原样 / 藏起来。kind: 'core'（竹林里的第 i 丛）/ 'outer'（外圈第 i 丛） */
  setBam(kind, i, on) {
    const q = kind === 'core' ? this.layout.bamboo[i] : OUTER_BAMBOO[i];
    const mesh = kind === 'core' ? this.bamGrove : this.bamTall, idx = kind === 'core' ? i : this.outerBamIdx[i], M = this._m4, C = this._c3;
    if (!q || !mesh || idx < 0) return;
    if (on) { M.makeRotationY(q.rot); M.scale(C.set(q.s, q.s, q.s)); M.setPosition(q.x, 0, q.z); } else M.copy(this._zero);
    mesh.setMatrixAt(idx, M); mesh.instanceMatrix.needsUpdate = true;
  }
  setTree(i, m) { this.treeMesh.setMatrixAt(i, m); this.treeMesh.instanceMatrix.needsUpdate = true; }
  setStump(i, m) { this.stumpMesh.setMatrixAt(i, m); this.stumpMesh.instanceMatrix.needsUpdate = true; }
  setStake(i, m) { this.stakeMesh.setMatrixAt(i, m); this.stakeMesh.instanceMatrix.needsUpdate = true; }
  setSpent(i, m) { this.spentMesh.setMatrixAt(i, m); this.spentMesh.instanceMatrix.needsUpdate = true; }
  /* 第七批：竹丛整丛放倒（第三条用法）—— 动画里每帧改这一格的矩阵 */
  setBamM(kind, i, m) {
    const mesh = kind === 'core' ? this.bamGrove : this.bamTall, idx = kind === 'core' ? i : this.outerBamIdx[i];
    if (!mesh || idx < 0) return;
    mesh.setMatrixAt(idx, m); mesh.instanceMatrix.needsUpdate = true;
  }
  /* 第七批：烽火台点着 / 熄灭（灯是预留的，不用时亮度 0，场景对象数恒定） */
  setBeacon(i, on) { const b = this.beacons[i], L = this.beaconLights[i]; if (!b || !L) return; b.on = !!on; L.intensity = on ? 30 : 0; }
  // 今夜只开东篱 / 西径里的一个；寨后密道要寨主令，不在「只开一个」的规则里
  setOpenExtract(id) { for (const x of this.extracts) x.open = x.id === id || !!x.need; this.openId = id; }

  // ---------------- 碰撞 / 视线 ----------------
  /* 第七批：碰撞体铺成一张扁平的 Float64Array（每帧重建一次，752 个碰撞体约 3000 次写）。
     原来 pushOut 是「每个敌人 × 2 遍 × 全部碰撞体」地读对象属性 —— 物件系统每局塞进来的倒木 / 推过的箱子 /
     倒竹形状不一，V8 的属性访问会退化成多态，满载时这一项吃到 4.4 ms/帧；扁平数组是单态的。 */
  _flat() {
    const S = this.solids, n = S.length;
    if (this._flatN === n && this._flatStamp === this._stamp) return this._flatA;
    let A = this._flatA, P = this._flatP;
    if (!A || A.length < n * 4) A = this._flatA = new Float64Array(Math.max(1024, n * 8));
    if (!P || P.length < n) P = this._flatP = new Uint8Array(Math.max(256, n * 2));
    for (let i = 0, j = 0; i < n; i++) { const s = S[i]; A[j++] = s.x0; A[j++] = s.z0; A[j++] = s.x1; A[j++] = s.z1; P[i] = s.heroPass ? 1 : 0; }
    this._flatN = n; this._flatStamp = this._stamp;
    return A;
  }
  pushOut(o, r, hero) {
    if (o.x < -WALK) o.x = -WALK; else if (o.x > WALK) o.x = WALK;
    if (o.z < -WALK) o.z = -WALK; else if (o.z > WALK) o.z = WALK;
    const S = this.solids, n = S.length, A = this._flat(), P = this._flatP, r2 = r * r;
    let ox = o.x, oz = o.z;
    for (let it = 0; it < 2; it++) for (let i = 0, j = 0; i < n; i++, j += 4) {
      if (hero && P[i]) continue;   // 第十批返工：断茬（heroPass）只挡敌人不挡主角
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
  }
  // 两点之间有没有被「挡视线」的墙挡住
  sightClear(x0, z0, x1, z1) {
    const dx = x1 - x0, dz = z1 - z0;
    for (const s of this.sight) {
      let t0 = 0, t1 = 1;
      if (Math.abs(dx) < 1e-9) { if (x0 < s.x0 || x0 > s.x1) continue; }
      else { let a = (s.x0 - x0) / dx, b = (s.x1 - x0) / dx; if (a > b) { const q = a; a = b; b = q; } if (a > t0) t0 = a; if (b < t1) t1 = b; if (t0 > t1) continue; }
      if (Math.abs(dz) < 1e-9) { if (z0 < s.z0 || z0 > s.z1) continue; }
      else { let a = (s.z0 - z0) / dz, b = (s.z1 - z0) / dz; if (a > b) { const q = a; a = b; b = q; } if (a > t0) t0 = a; if (b < t1) t1 = b; if (t0 > t1) continue; }
      return false;
    }
    return true;
  }
  // 从 (x,z) 沿 (dx,dz) 走多远会撞上挡视线的墙（用来裁剪视野扇形）
  rayDist(x, z, dx, dz, maxD) {
    let best = maxD;
    for (const s of this.sight) {
      let t0 = 0, t1 = best;
      if (Math.abs(dx) < 1e-9) { if (x < s.x0 || x > s.x1) continue; }
      else { let a = (s.x0 - x) / dx, b = (s.x1 - x) / dx; if (a > b) { const q = a; a = b; b = q; } if (a > t0) t0 = a; if (b < t1) t1 = b; if (t0 > t1) continue; }
      if (Math.abs(dz) < 1e-9) { if (z < s.z0 || z > s.z1) continue; }
      else { let a = (s.z0 - z) / dz, b = (s.z1 - z) / dz; if (a > b) { const q = a; a = b; b = q; } if (a > t0) t0 = a; if (b < t1) t1 = b; if (t0 > t1) continue; }
      if (t0 < best) best = t0;
    }
    return best;
  }

  // ---------------- 每帧 ----------------
  update(dt, t, focus, hero, containers) {
    this.uTime.value = t;
    this._stamp++;   // 第七批：碰撞体表每帧重铺一次（pushOut 用）
    const g = this.gfx, D = this.decals;
    D.begin();
    SEE.uHeroV.value.set(hero.x, 1.1, hero.z).applyMatrix4(g.camera.matrixWorldInverse);
    SEE.uSeeR.value = 2.3;
    for (const L of this.lights) {
      if (L.intensity <= 0) continue;   // 预留的动态灯（起火点 / 灯笼）没点亮时不占贴地光斑
      const dx = L.x - focus.x, dz = L.z - focus.z;
      if (dx * dx + dz * dz > 36 * 36) continue;
      const f = 0.86 + 0.1 * Math.sin(t * 11 + L.x) + 0.06 * Math.sin(t * 23.7 + L.z);
      L.src.intensity = L.intensity * f;
      if (L.flame) { g.glows.add(L.x, L.y + 0.24, L.z, 0.5, 0.95, 1.0, 0.55, 0.18, 0.8 * f); g.glows.add(L.x, L.y + 0.3, L.z, 3.0, 3.0, 1.0, 0.5, 0.2, 0.13 * f); }
      D.add(L.x, L.z, L.dist * 0.45, L.r, L.g, L.b, 0.42 * f);
    }
    // 随机事件：起火点（雷击后烧一阵）与巡夜队的灯笼
    const F = this.fire, N = this.lantern;
    if (F.on) {
      const f = 0.8 + 0.14 * Math.sin(t * 13) + 0.06 * Math.sin(t * 29.3), L = this.fireLight;
      L.x = L.src.x = F.x; L.z = L.src.z = F.z; L.intensity = 30 * f; L.src.intensity = L.intensity;
      g.glows.add(F.x, 0.7, F.z, 1.5 * f, 2.4, 1.0, 0.5, 0.12, 0.8); g.glows.add(F.x, 1.7, F.z, 4.6, 5.0, 1.0, 0.42, 0.1, 0.32 * f); D.add(F.x, F.z, 6.5, 1.0, 0.45, 0.15, 0.5 * f);
    }
    if (N.on) {
      const L = this.lanternLight; L.x = L.src.x = N.x; L.z = L.src.z = N.z; L.intensity = 9; L.src.intensity = 9;
      g.glows.add(N.x, 1.55, N.z, 0.8, 0.9, 1.0, 0.78, 0.36, 0.6); D.add(N.x, N.z, 4.2, 1.0, 0.72, 0.38, 0.4);
    }
    for (const x of this.extracts) {
      const lock = !x.open || (x.need && !this.secretOpen), wait = !!x.wait, k = 0.75 + 0.25 * Math.sin(t * 2.4);   // 今夜不开 / 要令的亮红，接应的人还没到的亮黄
      const r = lock || wait ? 1.0 : 0.3, gg = lock ? 0.25 : wait ? 0.7 : 1.0, b = lock || wait ? 0.2 : 0.5;
      g.glows.add(x.x, 5.5, x.z, 1.5, 11, r, gg, b, 0.3 * k);
      D.add(x.x, x.z, x.r * 1.05, r, gg, b, 0.5 * k); D.add(x.x, x.z, x.r * 0.45, r, gg, b, 0.35 * k);
    }
    for (const c of containers) {
      if (c.done || c.isCorpse) continue;
      const dx = c.x - focus.x, dz = c.z - focus.z;
      if (dx * dx + dz * dz > 28 * 28) continue;
      const k = 0.5 + 0.5 * Math.sin(t * 3.1 + c.x * 1.7 + c.z);
      g.glows.add(c.x, 1.0, c.z, 0.46, 0.46, 1.0, 0.84, 0.48, 0.2 + 0.22 * k);
      D.add(c.x, c.z, 1.25, 1.0, 0.8, 0.42, 0.2 + 0.12 * k);
    }
    // 第七批：点着的烽火台（火苗 + 光晕 + 贴地光斑；灯本身在 beaconLights 里）
    for (const b of this.beacons) {
      if (!b.on) continue;
      const f = 0.82 + 0.12 * Math.sin(t * 12 + b.x) + 0.06 * Math.sin(t * 27.1 + b.z);
      g.glows.add(b.x, 3.55, b.z, 1.6 * f, 2.7, 1.0, 0.55, 0.14, 0.85); g.glows.add(b.x, 4.3, b.z, 5.2, 5.8, 1.0, 0.45, 0.12, 0.34 * f);
      g.glows.add(b.x + 0.1 * Math.sin(t * 9), 3.25, b.z, 0.8, 1.4, 1.0, 0.9, 0.6, 0.8);
      D.add(b.x, b.z, 7.5, 1.0, 0.5, 0.16, 0.5 * f);
    }
    // 第六批：物件系统的火光 / 竹签阵（贴地光斑要在 D.begin() 与 D.end() 之间加）
    if (this.props) this.props.draw(D, g, t);
    // 薄雾：围着主角的一圈雾团，随风慢慢漂
    for (let i = 0; i < 12; i++) {
      const bx = (i * 37.7 + 11) % 60, bz = (i * 53.3 + 7) % 60;
      const x = focus.x + ((((bx + t * 0.55 - focus.x) % 60) + 60) % 60) - 30, z = focus.z + ((((bz + t * 0.2 - focus.z) % 60) + 60) % 60) - 30;
      g.mist.add(x, 0.7, z, 11, 3.4, 0.42, 0.52, 0.66, 0.05);
    }
    D.end();
  }
}