import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { S } from './theme/strings.js';

export const ARENA_R = 13;

export function rng(seed) { let a = seed >>> 0; return () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }

/* 把很多盒子/圆柱合并成一个带顶点色的静态网格（一次绘制） */
export class Builder {
  constructor() { this.g = []; }
  add(geo, color, m) {
    const g = geo.index ? geo.toNonIndexed() : geo; if (m) g.applyMatrix4(m);
    const c = new THREE.Color(color), n = g.attributes.position.count, arr = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) { arr[i * 3] = c.r; arr[i * 3 + 1] = c.g; arr[i * 3 + 2] = c.b; }
    g.setAttribute('color', new THREE.BufferAttribute(arr, 3));
    this.g.push(g); return this;
  }
  box(w, h, d, x, y, z, color, ry, rx, rz) {
    const m = new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(rx || 0, ry || 0, rz || 0)); m.setPosition(x, y, z);
    return this.add(new THREE.BoxGeometry(w, h, d), color, m);
  }
  cyl(rt, rb, h, seg, x, y, z, color, ry, rx, rz) {
    const m = new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(rx || 0, ry || 0, rz || 0)); m.setPosition(x, y, z);
    return this.add(new THREE.CylinderGeometry(rt, rb, h, seg), color, m);
  }
  cone(r, h, seg, x, y, z, color, ry, rx, rz, sx, sz) {
    const m = new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(rx || 0, ry || 0, rz || 0)); m.setPosition(x, y, z);
    if (sx || sz) m.multiply(new THREE.Matrix4().makeScale(sx || 1, 1, sz || 1));
    return this.add(new THREE.ConeGeometry(r, h, seg), color, m);
  }
  rock(r, x, y, z, color, sy, seed) {
    const g = new THREE.IcosahedronGeometry(r, 0), p = g.attributes.position, R = rng(seed || 7);
    for (let i = 0; i < p.count; i++) { const k = 0.75 + R() * 0.5; p.setXYZ(i, p.getX(i) * k, p.getY(i) * k * (sy || 0.7), p.getZ(i) * k); }
    g.computeVertexNormals();
    const m = new THREE.Matrix4().makeRotationY(R() * 6.28); m.setPosition(x, y, z);
    return this.add(g, color, m);
  }
  build(mat, shadow) { const mesh = new THREE.Mesh(mergeGeometries(this.g, false), mat); mesh.castShadow = shadow !== false; mesh.receiveShadow = true; return mesh; }
}

/* 暗黑皮肤第三刀（植被去饱和）：摇曳植被统一把饱和度压到四成、再往冷青偏一点，
   高饱和的青绿（0x6f9a52 / 0x3f7a34 之类）压成墨绿 / 青灰 —— 画面里只剩火光附近允许有饱和度。 */
const DESAT_GLSL = `float dlum = dot(diffuseColor.rgb, vec3(0.2126,0.7152,0.0722));
diffuseColor.rgb = mix(vec3(dlum), diffuseColor.rgb, 0.40);
diffuseColor.rgb *= vec3(0.90,1.0,0.95);`;

function sway(mat, uTime, amp, bands) {
  mat.onBeforeCompile = (sh) => {
    sh.uniforms.uTime = uTime;
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nuniform float uTime; varying float vH;')
      .replace('#include <project_vertex>', `
        vec4 mvPosition = vec4(transformed, 1.0);
        #ifdef USE_INSTANCING
          mvPosition = instanceMatrix * mvPosition;
        #endif
        vH = mvPosition.y;
        float hh = clamp(mvPosition.y/13.0, 0.0, 1.0);
        float ph = mvPosition.x*0.31 + mvPosition.z*0.47;
        mvPosition.x += (sin(uTime*1.1+ph)*0.45 + sin(uTime*2.3+ph*1.7)*0.12) * hh*hh * ${amp.toFixed(2)};
        mvPosition.z += cos(uTime*0.9+ph*1.3)*0.3 * hh*hh * ${amp.toFixed(2)};
        mvPosition = modelViewMatrix * mvPosition;
        gl_Position = projectionMatrix * mvPosition;`);
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying float vH;')
      .replace('#include <color_fragment>', '#include <color_fragment>\n' + DESAT_GLSL + (bands ? 'float band = smoothstep(0.40, 0.5, abs(fract(vH*1.15)-0.5)); diffuseColor.rgb *= 1.0-0.5*band;\n' : ''))
      .replace('#include <color_fragment>', '#include <color_fragment>\nfloat cd = length(vViewPosition);\nif (cd < 3.4) { float th = fract(sin(dot(gl_FragCoord.xy, vec2(12.9898,78.233)))*43758.5453); if (th > (cd - 0.8) / 2.6) discard; }')
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\nfloat rimF = pow(1.0 - clamp(dot(normalize(vViewPosition), normal), 0.0, 1.0), 2.5);\ntotalEmissiveRadiance += vec3(0.07, 0.12, 0.18) * rimF * smoothstep(0.3, 6.0, vH);');
  };
  return mat;
}

class Flag {
  constructor(w, h, color, uTime) {
    const geo = new THREE.PlaneGeometry(w, h, 10, 3); geo.translate(w / 2, 0, 0);
    const mat = new THREE.MeshStandardMaterial({ color, side: THREE.DoubleSide, roughness: 0.9 });
    mat.onBeforeCompile = (sh) => {
      sh.uniforms.uTime = uTime;
      sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nuniform float uTime;')
        .replace('#include <begin_vertex>', `#include <begin_vertex>
          float k = transformed.x / ${w.toFixed(2)};
          transformed.z += sin(transformed.x*3.2 - uTime*5.0)*0.20*k;
          transformed.y += sin(transformed.x*2.2 - uTime*3.7)*0.07*k;`);
    };
    this.mesh = new THREE.Mesh(geo, mat); this.mesh.castShadow = true; this.mesh.rotation.z = -Math.PI / 2;
  }
}

/* 贴地光斑（加色），给没有分配到真实点光的光源补地面暖光 */
class Decals {
  constructor(max) {
    this.max = max; this.n = 0;
    const geo = new THREE.InstancedBufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute([-1, 0, -1, 1, 0, -1, 1, 0, 1, -1, 0, 1], 3));
    geo.setIndex([0, 2, 1, 0, 3, 2]);
    this.aPos = new THREE.InstancedBufferAttribute(new Float32Array(max * 4), 4); this.aPos.setUsage(THREE.DynamicDrawUsage);
    this.aCol = new THREE.InstancedBufferAttribute(new Float32Array(max * 4), 4); this.aCol.setUsage(THREE.DynamicDrawUsage);
    geo.setAttribute('aPos', this.aPos); geo.setAttribute('aCol', this.aCol); geo.instanceCount = 0; this.geo = geo;
    this.mesh = new THREE.Mesh(geo, new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false,
      vertexShader: 'attribute vec4 aPos; attribute vec4 aCol; varying vec2 vUv; varying vec4 vCol; void main(){ vUv = position.xz; vCol = aCol; gl_Position = projectionMatrix * viewMatrix * vec4(aPos.x + position.x*aPos.w, 0.03, aPos.z + position.z*aPos.w, 1.0); }',
      fragmentShader: 'varying vec2 vUv; varying vec4 vCol; void main(){ float d = length(vUv); float a = pow(max(1.0-d,0.0), 2.2); gl_FragColor = vec4(vCol.rgb, vCol.a*a); }'
    }));
    this.mesh.frustumCulled = false; this.mesh.renderOrder = 5;
  }
  begin() { this.n = 0; }
  add(x, z, r, cr, cg, cb, a) { if (this.n >= this.max) return; const i = this.n++; this.aPos.array.set([x, 0, z, r], i * 4); this.aCol.array.set([cr, cg, cb, a], i * 4); }
  end() { this.geo.instanceCount = this.n; this.aPos.needsUpdate = true; this.aCol.needsUpdate = true; }
}

export const ENVS = [
  /* 修仙题材（第一批）：五幕 = 青冥竹海 / 洞天废墟 / 古战场 / 仙门石阶 / 幽冥墟前。
     名字走文案表（theme/strings.js 的 env.*），配色改成青碧 / 幽紫 / 朱砂的仙门口味；
     雾、天光、调色（grade）只改颜色与饱和 —— 不加灯、不加 pass、不动几何。
     竹林夜雨（青冥竹海）：最绿的地方，去饱和最狠（sat 0.82），灵火点在灯上。 */
  { name: S('env.0'), fog: 0x06120f, fogD: 0.030, tint: [0.07, 0.105, 0.09], top: 0x02060a, hor: 0x0a1a1c, moon: 1.42, hemi: 0.3, stream: [0, 0, 0], grade: [0.82, 1.1, [-0.004, 0.006, 0.012], [1.0, 1.0, 1.02]] },
  { name: S('env.1'), fog: 0x0b1014, fogD: 0.030, tint: [0.095, 0.095, 0.09], top: 0x03060b, hor: 0x101a26, moon: 1.24, hemi: 0.28, stream: [0, 0, 0], grade: [0.8, 1.1, [0.0, 0.003, 0.008], [1.03, 1.0, 0.97]] },
  { name: S('env.2'), fog: 0x0e1016, fogD: 0.032, tint: [0.075, 0.085, 0.10], top: 0x02050a, hor: 0x0c1a2c, moon: 1.5, hemi: 0.3, stream: [-22, -16, 1], grade: [0.78, 1.11, [-0.004, 0.004, 0.016], [1.0, 1.0, 1.04]] },
  { name: S('env.3'), fog: 0x08121a, fogD: 0.030, tint: [0.10, 0.10, 0.105], top: 0x030508, hor: 0x0e1a26, moon: 1.34, hemi: 0.28, stream: [0, 0, 0], grade: [0.76, 1.12, [0.0, 0.002, 0.008], [1.02, 1.0, 0.98]] },
  { name: S('env.4'), fog: 0x0d0a18, fogD: 0.031, tint: [0.09, 0.07, 0.12], top: 0x050310, hor: 0x140d24, moon: 1.05, hemi: 0.26, stream: [0, 0, 0], grade: [0.86, 1.10, [0.006, 0.0, 0.008], [1.02, 0.98, 1.04]] }
];

export class World {
  constructor(gfx) {
    this.gfx = gfx; this.root = new THREE.Group(); gfx.scene.add(this.root);
    this.uTime = gfx.ground.u.uTime;
    this.matStatic = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.86, metalness: 0.0 });
    this.matGlow = new THREE.MeshBasicMaterial({ vertexColors: true });
    /* 暗黑皮肤第三刀：竹子 / 竹叶的基色本身就换成墨绿、青灰（高饱和青绿压掉），
       再叠加 sway() 里的去饱和 —— 竹林是画面里最大块的绿色，不压住就永远是「低多边形夜雨 demo」。 */
    this.matBamboo = sway(new THREE.MeshStandardMaterial({ color: 0x1c2a26, roughness: 0.62 }), this.uTime, 1.0, true);
    this.matLeaf = sway(new THREE.MeshStandardMaterial({ color: 0x2b3a30, roughness: 0.78, side: THREE.DoubleSide }), this.uTime, 1.25, false);
    this.decals = new Decals(48); gfx.scene.add(this.decals.mesh);
    this.lamps = []; this.flames = []; this.flags = [];
    const sg = new THREE.CylinderGeometry(1, 1.2, 1, 6, 1, true); sg.translate(0, 0.5, 0);
    this.NS = 320; this.bamboo = new THREE.InstancedMesh(sg, this.matBamboo, this.NS); this.bamboo.castShadow = true; this.bamboo.frustumCulled = false;
    const lg = new THREE.BufferGeometry();
    lg.setAttribute('position', new THREE.Float32BufferAttribute([0, 0, 0, 0.42, 0.09, 0, 1, 0, 0, 0.42, -0.09, 0], 3));
    lg.setIndex([0, 1, 2, 0, 2, 3]); lg.computeVertexNormals();
    this.NL = this.NS * 12; this.leaves = new THREE.InstancedMesh(lg, this.matLeaf, this.NL); this.leaves.frustumCulled = false;
    gfx.scene.add(this.bamboo); gfx.scene.add(this.leaves);
    this.act = -1;
  }
  clear() {
    for (const o of [...this.root.children]) { this.root.remove(o); if (o.geometry) o.geometry.dispose(); }
    for (const s of this.lamps) this.gfx.lights.remove(s.src);
    this.lamps = []; this.flames = []; this.flags = [];
  }
  /* 一盏灯：石灯（stone，青玉灯台）或挂灯（paper，青碧灵灯） */
  lamp(x, y, z, kind, bright) {
    const g = this.gfx, src = g.lights.add(x, y + (kind === 'stone' ? 1.25 : 0), z, kind === 'stone' ? 0x7ad8c0 : 0x9fe8d8, (bright || 1) * (kind === 'stone' ? 15 : 11), 15, 0);
    this.lamps.push({ x, y: y + (kind === 'stone' ? 1.25 : 0), z, kind, src, flick: Math.random() * 9, bright: bright || 1 });
  }
  flame(x, y, z, size, bright) {
    const src = this.gfx.lights.add(x, y + 0.3, z, 0x7aa8ff, (bright || 1) * 30, 17, 0);
    this.flames.push({ x, y, z, size: size || 0.5, src, ph: Math.random() * 9, bright: bright || 1 });
  }
  build(act) {
    this.clear(); this.act = act;
    const E = ENVS[act], g = this.gfx, S = new Builder(), G = new Builder();
    g.fogColor.set(E.fog); g.scene.fog.color.copy(g.fogColor); g.scene.fog.density = E.fogD;
    g.ground.u.uTint.value.set(E.tint[0], E.tint[1], E.tint[2]);
    g.ground.u.uStream.value.set(E.stream[0], E.stream[1], E.stream[2]);
    g.sky.u.uFog.value.copy(g.fogColor); g.sky.u.uTop.value.set(E.top); g.sky.u.uHor.value.set(E.hor);
    g.moonBase = E.moon; g.hemi.intensity = E.hemi;
    g.setGrade(E.grade[0], E.grade[1], E.grade[2], E.grade[3]);
    this._bamboo(act);
    const lantern = (x, z, ry) => {
      S.cyl(0.42, 0.5, 0.22, 6, x, 0.11, z, 0x2e3a44, ry).cyl(0.16, 0.2, 1.0, 6, x, 0.72, z, 0x3a4a54, ry)
        .box(0.62, 0.14, 0.62, x, 1.26, z, 0x4a5a64, ry).box(0.9, 0.12, 0.9, x, 1.92, z, 0x2e3a44, ry)
        .cone(0.72, 0.42, 4, x, 2.18, z, 0x2e3a44, ry + Math.PI / 4).cyl(0.08, 0.08, 0.2, 5, x, 2.46, z, 0x4a5a64, ry);
      G.box(0.44, 0.46, 0.44, x, 1.58, z, 0x9fd8c8, ry).box(0.5, 0.06, 0.5, x, 1.58, z, 0x14262a, ry);
      this.lamp(x, 0.35, z, 'stone', 1);
    };
    if (act === 0) {
      for (let i = 0; i < 9; i++) { const z = 12 - i * 3.1, x = Math.sin(i * 0.8) * 2.2; S.box(1.7, 0.12, 1.0, x, 0.06, z, 0x56626c, Math.sin(i * 1.3) * 0.3).box(1.5, 0.09, 0.8, x + 0.9, 0.045, z - 0.4, 0x4a555e, 0.4); }
      lantern(-9.5, -8); lantern(9.5, -7); lantern(-11, 7.5); lantern(11, 8);
      S.rock(0.9, -12.5, 0.3, -3, 0x2a3238, 0.6, 3).rock(0.6, 12.6, 0.2, -5.5, 0x262d32, 0.7, 5).rock(1.1, 13.4, 0.35, 3.5, 0x2a3238, 0.55, 9).rock(0.5, -13, 0.15, 6, 0x30383e, 0.8, 11);
    } else if (act === 1) {
      const hx = -8, hz = -12.5;
      S.box(7, 2.7, 4.6, hx, 1.35, hz, 0x2e3a44).box(7.2, 0.25, 4.8, hx, 0.12, hz, 0x1a2430);
      for (let i = -3; i <= 3; i++) S.box(0.14, 2.7, 0.1, hx + i * 1.1, 1.35, hz + 2.32, 0x1a2430);
      S.cone(6.2, 2.6, 4, hx, 4.0, hz, 0x2a3a44, Math.PI / 4, 0, 0, 1.0, 0.72).cone(6.6, 1.1, 4, hx, 3.05, hz, 0x1e2a34, Math.PI / 4, 0, 0, 1.0, 0.72);
      S.box(1.5, 2.1, 0.12, hx + 1.6, 1.05, hz + 2.32, 0x0e1a20);
      G.box(1.5, 1.1, 0.1, hx - 1.5, 1.5, hz + 2.34, 0x9fe8d8);
      S.box(0.08, 1.1, 0.14, hx - 1.5, 1.5, hz + 2.4, 0x14262a).box(1.5, 0.08, 0.14, hx - 1.5, 1.5, hz + 2.4, 0x14262a);
      this.lamp(hx - 1.5, 1.5, hz + 2.9, 'paper', 1.3);
      S.cyl(0.07, 0.09, 5.2, 6, hx + 5.2, 2.6, hz + 2.6, 0x3a4a54).box(1.5, 0.08, 0.08, hx + 5.9, 4.9, hz + 2.6, 0x3a4a54);
      this.flags.push({ f: new Flag(1.9, 1.15, 0x1f5f6f, this.uTime), x: hx + 5.25, y: 4.85, z: hz + 2.6 });
      for (let i = 0; i < 9; i++) S.box(0.16, 1.3, 0.16, -15 + i * 1.05, 0.65, 6.5 + Math.sin(i) * 0.2, 0x2e3a44).box(0.2, 0.1, 0.2, -15 + i * 1.05, 1.32, 6.5 + Math.sin(i) * 0.2, 0x3a4a54);
      S.box(9, 0.1, 0.1, -10.8, 0.5, 6.5, 0x2e3a44).box(9, 0.1, 0.1, -10.8, 1.0, 6.5, 0x2e3a44);
      S.cone(1.5, 1.9, 8, 9, 0.95, -11, 0x4a5a54).cone(1.2, 1.5, 8, 11.6, 0.75, -9.6, 0x3a4a54);
      S.box(0.5, 0.5, 0.9, 4, 0.25, -9, 0x3a4a54).box(0.9, 0.5, 0.5, 4.6, 0.25, -9.8, 0x3a4a54);
      lantern(-4.2, -6.5); lantern(10.5, -3); lantern(-11.5, -1);
      this.flame(4.3, 0.5, -8.4, 0.45, 0.9);
    } else if (act === 2) {
      S.box(7, 1.2, 5, -8.5, 0.6, -19, 0x232a33).box(7, 0.25, 5.2, -8.5, 1.3, -19, 0x333c48);
      S.box(5, 1.2, 5, 6.5, 0.6, -19, 0x232a33).box(5, 0.25, 5.2, 6.5, 1.3, -19, 0x333c48);
      S.box(2.4, 0.9, 4.6, -3.6, 0.45, -19, 0x1f252d).box(1.2, 0.6, 4.2, -1.6, 0.3, -19.4, 0x1a2028).box(1.5, 0.5, 4.4, 2.9, 0.25, -18.6, 0x1f252d);
      for (let i = 0; i < 5; i++) { S.box(0.3, 0.9, 0.3, -11.6 + i * 1.4, 1.85, -16.6, 0x39424e); S.box(0.3, 0.9, 0.3, 4.4 + i * 1.4, 1.85, -16.6, 0x39424e); }
      S.box(6.4, 0.12, 0.2, -8.5, 2.25, -16.6, 0x39424e).box(5.4, 0.12, 0.2, 7.2, 2.25, -16.6, 0x39424e);
      lantern(-1.4, -15.4); lantern(10.5, -5); lantern(-10.5, -4); lantern(8, 8);
      S.rock(1.0, -13, 0.3, -9, 0x232a33, 0.6, 21).rock(0.7, 13, 0.25, -6, 0x1f252d, 0.7, 23).rock(0.9, 12.5, 0.3, 8, 0x232a33, 0.6, 27).rock(0.6, -14.5, 0.2, 10, 0x1f252d, 0.7, 29);
      S.rock(0.5, -3, 0.05, -19, 0x2a3238, 0.4, 31).rock(0.45, 3, 0.05, -20, 0x2a3238, 0.4, 33).rock(0.4, 9, 0.05, -18.5, 0x2a3238, 0.4, 35);
    } else if (act === 3) {
      for (let i = 0; i < 9; i++) S.box(46, 0.34, 2.4, 0, 0.17 + i * 0.34, -14.2 - i * 2.3, i % 2 ? 0x2e3a44 : 0x35424e).box(46, 0.06, 0.3, 0, 0.36 + i * 0.34, -13.15 - i * 2.3, 0x4a5a64);
      const gy = 9 * 0.34, gz = -33.5;
      S.cyl(0.42, 0.46, 6.4, 8, -5.2, gy + 3.2, gz, 0x2e4a56).cyl(0.42, 0.46, 6.4, 8, 5.2, gy + 3.2, gz, 0x2e4a56)
        .box(1.5, 0.5, 1.5, -5.2, gy + 0.25, gz, 0x3a4a54).box(1.5, 0.5, 1.5, 5.2, gy + 0.25, gz, 0x3a4a54);
      S.box(13.5, 0.55, 1.1, 0, gy + 6.2, gz, 0x2a3a44).box(15.5, 0.4, 1.9, 0, gy + 6.7, gz, 0x4a5a64).box(16.5, 0.3, 2.6, 0, gy + 7.05, gz, 0x2a3a44);
      S.box(1.6, 0.3, 1.0, -8.4, gy + 7.25, gz, 0x4a5a64, 0, 0, 0.35).box(1.6, 0.3, 1.0, 8.4, gy + 7.25, gz, 0x4a5a64, 0, 0, -0.35);
      S.box(4.4, 1.5, 0.2, 0, gy + 5.1, gz + 0.5, 0x0e1418).box(4.6, 0.12, 0.24, 0, gy + 5.88, gz + 0.52, 0xc8a85a).box(4.6, 0.12, 0.24, 0, gy + 4.32, gz + 0.52, 0xc8a85a);
      lantern(-7.5, -10.5); lantern(7.5, -10.5); lantern(-12, 4); lantern(12, 4);
      S.rock(0.9, -13, 0.3, -6, 0x2e3a44, 0.6, 41).rock(1.1, 13.5, 0.3, 5, 0x35424e, 0.6, 43);
    } else {
      for (let i = 0; i < 64; i++) {
        const a = Math.PI * (1.04 + 0.92 * i / 63), r = 16.5, x = Math.cos(a) * r, z = Math.sin(a) * r;
        if (Math.abs(x) < 3.6) continue;
        const h = 4.4 + ((i * 37) % 10) * 0.09;
        S.cyl(0.02, 0.3, 0.9, 5, x, h + 0.4, z, 0x2e3a44).cyl(0.27, 0.3, h, 6, x, h / 2, z, i % 2 ? 0x2e3a44 : 0x35424e);
      }
      S.cyl(0.5, 0.55, 6.6, 8, -3.6, 3.3, -16.3, 0x2e4a56).cyl(0.5, 0.55, 6.6, 8, 3.6, 3.3, -16.3, 0x2e4a56).box(9.6, 0.6, 0.9, 0, 6.5, -16.3, 0x3a4a54).box(10.6, 0.35, 1.5, 0, 7.0, -16.3, 0x2e3a44);
      S.box(1.2, 5.2, 0.3, 0, 3.0, -16.6, 0x0a0814);
      this.flags.push({ f: new Flag(2.6, 1.5, 0x1f5f6f, this.uTime), x: -4.4, y: 6.2, z: -15.8 });
      this.flags.push({ f: new Flag(2.6, 1.5, 0x1f5f6f, this.uTime), x: 4.4, y: 6.2, z: -15.8 });
      for (const [x, z] of [[-9, -9], [9, -9], [-12.5, 2], [12.5, 2]]) { S.cyl(0.09, 0.11, 2.3, 6, x, 1.15, z, 0x3a4a54).cyl(0.3, 0.18, 0.35, 6, x, 2.4, z, 0x14262a); this.flame(x, 2.7, z, 0.6, 1.1); }
      S.box(1.3, 0.9, 1.3, -5.5, 0.45, -13, 0x2e3a44).box(1.3, 0.9, 1.3, 5.5, 0.45, -13, 0x2e3a44);
      lantern(-11, 9); lantern(11, 9);
    }
    const m = S.build(this.matStatic); this.root.add(m);
    if (G.g.length) { const gm = G.build(this.matGlow, false); this.root.add(gm); }
    for (const fl of this.flags) { fl.f.mesh.position.set(fl.x, fl.y, fl.z); this.root.add(fl.f.mesh); }
    if (!g.scene.environment) {
      const pm = new THREE.PMREMGenerator(g.renderer), es = new THREE.Scene();
      es.add(new THREE.Mesh(g.sky.mesh.geometry, g.sky.mesh.material));
      /* 暗黑皮肤第二刀：天空环境光（IBL）从 0.5 压到 0.2 —— 环境光是无方向的一层灰雾，
         留着它画面就「灰蒙蒙」不黑；冷色轮廓光和暖色火光反而更跳。 */
      g.scene.environment = pm.fromScene(es, 0, 1, 500).texture; g.scene.environmentIntensity = 0.2;
      pm.dispose();
    }
  }
  _bamboo(act) {
    const R = rng(1000 + act * 77), m = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), s = new THREE.Vector3(), p = new THREE.Vector3();
    let n = 0, k = 0;
    const nStalk = act === 0 ? 300 : (act === 4 ? 110 : 190);
    while (n < nStalk && n < this.NS) {
      const a = R() * 6.283, rr = 15.5 + Math.pow(R(), 1.6) * 34, x = Math.cos(a) * rr, z = Math.sin(a) * rr;
      if (z > 6 && Math.abs(x) < 20) continue;
      if (act === 1 && x > -14 && x < -2 && z < -8) continue;
      if (act === 2 && z < -14.5 && z > -23.5) continue;
      if (act === 3 && z < -13) continue;
      if (act === 4 && rr < 21) continue;
      const h = 9 + R() * 6, rad = 0.10 + R() * 0.09;
      p.set(x, 0, z); e.set((R() - 0.5) * 0.12, R() * 6.28, (R() - 0.5) * 0.12); q.setFromEuler(e); s.set(rad, h, rad);
      m.compose(p, q, s); this.bamboo.setMatrixAt(n, m);
      for (let i = 0; i < 12 && k < this.NL; i++, k++) {
        const hy = h * (0.42 + R() * 0.58), la = R() * 6.28, lr = 0.3 + R() * 1.6;
        p.set(x + Math.cos(la) * lr, hy + (R() - 0.5) * 0.8, z + Math.sin(la) * lr);
        e.set((R() - 0.5) * 1.2, la + (R() - 0.5), -0.5 - R() * 0.9); q.setFromEuler(e);
        const ls = 1.0 + R() * 1.2; s.set(ls, ls, ls); m.compose(p, q, s); this.leaves.setMatrixAt(k, m);
      }
      n++;
    }
    this.bamboo.count = n; this.leaves.count = k;
    this.bamboo.instanceMatrix.needsUpdate = true; this.leaves.instanceMatrix.needsUpdate = true;
  }
  update(dt, t, focus) {
    const g = this.gfx;
    for (const L of this.lamps) {
      const f = 0.86 + 0.14 * Math.sin(t * 7.3 + L.flick) * Math.sin(t * 3.1 + L.flick * 2.0);
      L.src.intensity = (L.kind === 'stone' ? 15 : 11) * L.bright * f;
      const s = L.kind === 'stone' ? 2.6 : 2.0;
      /* 修仙题材：灯晕改青碧灵光（不再是暖黄），地面光斑也一起换色 */
      g.glows.add(L.x, L.y, L.z, s * f, s * f, 0.30, 0.86, 0.78, 0.075 * L.bright);
      g.glows.add(L.x, L.y, L.z, 0.75, 0.75, 0.52, 0.86, 0.82, 0.22 * L.bright);
      this.decals.add(L.x, L.z, L.kind === 'stone' ? 4.6 : 3.6, 0.34, 0.86, 0.78, 0.17 * L.bright * f);
    }
    for (const F of this.flames) {
      const f = 0.75 + 0.25 * Math.sin(t * 11 + F.ph) * Math.sin(t * 5.7 + F.ph * 1.7);
      F.src.intensity = 30 * F.bright * f;
      g.glows.add(F.x, F.y + 0.25, F.z, F.size * 4.2 * f, F.size * 5 * f, 0.18, 0.36, 0.85, 0.20);
      g.glows.add(F.x, F.y + 0.2 + 0.08 * Math.sin(t * 17 + F.ph), F.z, F.size * 1.3, F.size * 2.2, 0.36, 0.58, 0.95, 0.58);
      g.glows.add(F.x + 0.1 * Math.sin(t * 9 + F.ph), F.y + 0.55 + 0.15 * Math.sin(t * 13 + F.ph), F.z, F.size * 0.7, F.size * 1.3, 0.62, 0.82, 1.0, 0.8);
      this.decals.add(F.x, F.z, 5.2, 0.24, 0.48, 0.92, 0.30 * F.bright * f);
    }
    for (let i = 0; i < 14; i++) {
      const a = i * 2.399 + t * 0.02, r = 9 + (i * 7 % 13);
      g.mist.add(focus.x * 0.6 + Math.cos(a) * r, 0.5 + (i % 3) * 0.35, focus.z * 0.6 + Math.sin(a) * r, 9, 2.6, 0.42, 0.55, 0.68, 0.085 + 0.03 * Math.sin(t * 0.4 + i));
    }
  }
}
