import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

// 「主角周围透视」：挡在镜头和主角之间的墙、屋顶、竹子用抖动镂空，免得主角被遮住
const SEE_GLSL = `uniform vec3 uHeroV; uniform float uSeeR;
float bayer2(vec2 a){ a = floor(a); return fract(a.x*0.5 + a.y*a.y*0.75); }
float bayer4(vec2 a){ return bayer2(0.5*a)*0.25 + bayer2(a); }
// 有序抖动（2×2 像素一格）：比随机噪点干净，远看是一层均匀的纱
void seeThrough(vec3 vp){ vec3 dv = (-vp) - uHeroV; if (dv.z > 0.7 && length(dv.xy) < uSeeR) { float th = bayer4(gl_FragCoord.xy*0.5) + 0.03; if (th > 0.12 + 0.8*(length(dv.xy) - 0.4)/(uSeeR - 0.4)) discard; } }`;
export const SEE = { uHeroV: { value: new THREE.Vector3(0, 0, -1000) }, uSeeR: { value: 1.9 } };
export function seeThrough(mat) {
  mat.onBeforeCompile = (sh) => {
    sh.uniforms.uHeroV = SEE.uHeroV; sh.uniforms.uSeeR = SEE.uSeeR;
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\n' + SEE_GLSL).replace('#include <color_fragment>', 'seeThrough(vViewPosition);\n#include <color_fragment>');
  };
  return mat;
}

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
  geometry() { return mergeGeometries(this.g, false); }
  build(mat, shadow) { const mesh = new THREE.Mesh(this.geometry(), mat); mesh.castShadow = shadow !== false; mesh.receiveShadow = true; return mesh; }
}

/* 暗黑皮肤第三刀（植被去饱和）：摇曳植被统一把饱和度压到四成、再往冷青偏一点。
   map.js 的竹丛（顶点色 0x6f9a52 / 0x3f7a34，高饱和青绿）也走这条 sway()，所以不动 map.js 也能压住。 */
const DESAT_GLSL = `float dlum = dot(diffuseColor.rgb, vec3(0.2126,0.7152,0.0722));
diffuseColor.rgb = mix(vec3(dlum), diffuseColor.rgb, 0.40);
diffuseColor.rgb *= vec3(0.90,1.0,0.95);`;

function sway(mat, uTime, amp, bands) {
  mat.onBeforeCompile = (sh) => {
    sh.uniforms.uTime = uTime; sh.uniforms.uHeroV = SEE.uHeroV; sh.uniforms.uSeeR = SEE.uSeeR;
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nuniform float uTime; varying float vH;')
      .replace('#include <project_vertex>', `
        vec4 mvPosition = vec4(transformed, 1.0);
        #ifdef USE_INSTANCING
          mvPosition = instanceMatrix * mvPosition;
        #endif
        vH = mvPosition.y;
        float hh = clamp(mvPosition.y/6.0, 0.0, 1.0);
        float ph = mvPosition.x*0.31 + mvPosition.z*0.47;
        mvPosition.x += (sin(uTime*1.1+ph)*0.45 + sin(uTime*2.3+ph*1.7)*0.12) * hh*hh * ${amp.toFixed(2)};
        mvPosition.z += cos(uTime*0.9+ph*1.3)*0.3 * hh*hh * ${amp.toFixed(2)};
        mvPosition = modelViewMatrix * mvPosition;
        gl_Position = projectionMatrix * mvPosition;`);
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying float vH;\n' + SEE_GLSL)
      .replace('#include <color_fragment>', 'seeThrough(vViewPosition);\n#include <color_fragment>\n' + DESAT_GLSL + (bands ? 'float band = smoothstep(0.40, 0.5, abs(fract(vH*1.15)-0.5)); diffuseColor.rgb *= 1.0-0.5*band;\n' : ''))
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\nfloat rimF = pow(1.0 - clamp(dot(normalize(vViewPosition), normal), 0.0, 1.0), 2.5);\ntotalEmissiveRadiance += vec3(0.07, 0.12, 0.18) * rimF * smoothstep(0.3, 4.0, vH);');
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


export { sway, Decals, Flag };
