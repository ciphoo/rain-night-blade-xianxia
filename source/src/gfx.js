import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';
import { ScenePass, CompositeShader, FinalShader } from './post.js';
import { sync, CANVAS } from './vp.js';

const _lv = new THREE.Vector3(), _fw = new THREE.Vector3();

/* 暗黑皮肤第一刀（色调映射）：曝光常量。
   后期链末端 post.js 的 FinalShader 用的是与 three.js ACESFilmicToneMapping 等价的
   完整 RRT+ODT 拟合曲线（内部按 three.js 约定乘 exposure/0.6），
   这里的值既是 renderer.toneMappingExposure，也是喂给后期链的 uExposure —— 单一来源。 */
export const EXPOSURE = 1.0;

/* 画质档位：帧时间过长会自动降档 */
export const QUALITY = [
  { key: 'low', name: '流畅', pr: 1.0, refl: 0, shadow: 0, rain: 1400, msaa: 0, ao: 0, rays: 0, dof: 0 },
  { key: 'mid', name: '均衡', pr: 1.25, refl: 0, shadow: 1024, rain: 3000, msaa: 0, ao: 8, rays: 0, dof: 0 },
  { key: 'high', name: '电影', pr: 2.0, refl: 0.5, shadow: 2048, rain: 5000, msaa: 4, ao: 12, rays: 0, dof: 0 }
];

export const NOISE_GLSL = `
float h21(vec2 p){ p=fract(p*vec2(123.34,456.21)); p+=dot(p,p+45.32); return fract(p.x*p.y); }
float vnoise(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.0-2.0*f);
  return mix(mix(h21(i),h21(i+vec2(1.0,0.0)),f.x), mix(h21(i+vec2(0.0,1.0)),h21(i+vec2(1.0,1.0)),f.x), f.y); }
float fbm(vec2 p){ float a=0.5, s=0.0; for(int i=0;i<4;i++){ s+=a*vnoise(p); p=p*2.03+17.1; a*=0.5; } return s; }
`;

/* ---------------- 湿地面：程序化石板 + 水洼 + 雨点涟漪 + 平面倒影 ---------------- */
function makeGroundMaterial(u) {
  const mat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.8, metalness: 0.0 });
  mat.onBeforeCompile = (sh) => {
    sh.uniforms.uTime = u.uTime; sh.uniforms.tRefl = u.tRefl; sh.uniforms.uTexMat = u.uTexMat;
    sh.uniforms.uReflOn = u.uReflOn; sh.uniforms.uWet = u.uWet; sh.uniforms.uTint = u.uTint; sh.uniforms.uStream = u.uStream; sh.uniforms.uZone = u.uZone;
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vWPos;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvWPos = (modelMatrix * vec4(position, 1.0)).xyz;');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\n' + NOISE_GLSL + `
        varying vec3 vWPos;
        uniform float uTime; uniform sampler2D tRefl; uniform mat4 uTexMat; uniform float uReflOn; uniform float uWet; uniform vec3 uTint; uniform vec3 uStream; uniform vec4 uZone;
        vec3 ripple(vec2 p, float t){
          vec2 cell=floor(p), f=fract(p)-0.5;
          float h=h21(cell);
          float tt=fract(t*0.9+h*7.0);
          vec2 c=(vec2(h21(cell+3.1),h21(cell+7.7))-0.5)*0.5;
          vec2 d=f-c; float l=length(d);
          float ring=smoothstep(0.03,0.0,abs(l-tt*0.42))*(1.0-tt)*(1.0-tt);
          return vec3(normalize(d+1e-5)*ring, ring);
        }
      `)
      .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
        float plaza = 1.0 - smoothstep(uZone.x - 1.5, uZone.x + 1.5, vWPos.z);
        float road = (1.0 - smoothstep(1.5, 3.2, abs(vWPos.x - sin(vWPos.z*0.07)*1.6))) * (1.0 - plaza);
        float puddle = smoothstep(0.47, 0.58, fbm(vWPos.xz*0.19+3.7));
        float grit = fbm(vWPos.xz*2.3);
        float moss = smoothstep(0.48, 0.7, fbm(vWPos.xz*0.11+11.0)) * (1.0 - road) * (1.0 - plaza);
        vec2 sg = vWPos.xz*0.5 + 1.15*vec2(vnoise(vWPos.xz*0.21), vnoise(vWPos.xz*0.21+9.1));
        vec2 sf = abs(fract(sg)-0.5);
        float seam = smoothstep(0.44,0.5,max(sf.x,sf.y)) * plaza;
        float slabTone = mix(1.0, h21(floor(sg)), plaza);
        vec3 dirt = mix(vec3(0.30,0.25,0.19), vec3(0.46,0.38,0.26), road) * (0.7 + 0.6*grit);
        dirt = mix(dirt, vec3(0.17,0.27,0.16), moss*0.6);
        vec3 slab = vec3(0.36,0.39,0.44) * (0.62+0.55*grit) * (0.8+0.4*slabTone);
        vec3 base = mix(dirt, slab, plaza) * uTint;
        diffuseColor.rgb *= mix(base, base*0.3, puddle) * (1.0-0.3*seam*(1.0-puddle));
        roughnessFactor = mix(0.92-0.18*grit, 0.27, puddle);
      `)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
        vec3 rp = ripple(vWPos.xz*1.5, uTime) + ripple(vWPos.xz*2.6+5.3, uTime*1.13+2.0);
        float rpw = mix(0.2, 1.0, puddle) * uWet;
        vec3 wn = normalize(vec3(rp.x*rpw*0.6, 1.0, rp.y*rpw*0.6));
        normal = normalize((viewMatrix * vec4(wn, 0.0)).xyz);
      `)
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
        if(uReflOn > 0.5){
          vec4 rc = uTexMat * vec4(vWPos, 1.0);
          vec2 ruv = rc.xy / rc.w + wn.xz*0.035;
          vec3 refl = min(texture2D(tRefl, ruv).rgb, vec3(1.5));   /* 月亮倒影限幅，避免近处水洼过曝成白斑 */
          float ndv = clamp(dot(normalize(vViewPosition), normal), 0.0, 1.0);
          float fres = mix(0.10, 1.0, pow(1.0-ndv, 2.6));
          totalEmissiveRadiance += refl * fres * mix(0.22, 1.0, puddle) * uWet;
        }
      `);
  };
  return mat;
}

export class Ground {
  constructor(size) {
    this.rt = new THREE.WebGLRenderTarget(512, 512, { type: THREE.HalfFloatType, depthBuffer: true });
    this.cam = new THREE.PerspectiveCamera();
    this.texMat = new THREE.Matrix4();
    this.u = {
      uTime: { value: 0 }, tRefl: { value: this.rt.texture }, uTexMat: { value: this.texMat },
      uReflOn: { value: 1 }, uWet: { value: 1 }, uTint: { value: new THREE.Vector3(0.5, 0.56, 0.6) }, uStream: { value: new THREE.Vector3(0, 0, 0) }, uZone: { value: new THREE.Vector4(-12, 0, 0, 0) }
    };
    const geo = new THREE.PlaneGeometry(size, size, 1, 1); geo.rotateX(-Math.PI / 2);
    this.mesh = new THREE.Mesh(geo, makeGroundMaterial(this.u));
    this.mesh.receiveShadow = true;
    this._n = new THREE.Vector3(0, 1, 0); this._p = new THREE.Vector3(); this._cp = new THREE.Vector3();
    this._rot = new THREE.Matrix4(); this._look = new THREE.Vector3(); this._view = new THREE.Vector3();
    this._target = new THREE.Vector3(); this._plane = new THREE.Plane(); this._clip = new THREE.Vector4(); this._q = new THREE.Vector4();
  }
  render(renderer, scene, camera) {
    if (this.u.uReflOn.value < 0.5) return;
    const n = this._n, p = this._p.set(0, 0, 0), v = this.cam;
    this._cp.setFromMatrixPosition(camera.matrixWorld);
    const view = this._view.subVectors(p, this._cp);
    if (view.dot(n) > 0) return;
    view.reflect(n).negate(); view.add(p);
    this._rot.extractRotation(camera.matrixWorld);
    this._look.set(0, 0, -1).applyMatrix4(this._rot).add(this._cp);
    const target = this._target.subVectors(p, this._look); target.reflect(n).negate(); target.add(p);
    v.position.copy(view); v.up.set(0, 1, 0).applyMatrix4(this._rot).reflect(n); v.lookAt(target);
    v.far = camera.far; v.updateMatrixWorld(); v.projectionMatrix.copy(camera.projectionMatrix);
    this.texMat.set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1);
    this.texMat.multiply(v.projectionMatrix); this.texMat.multiply(v.matrixWorldInverse);
    this._plane.setFromNormalAndCoplanarPoint(n, p); this._plane.applyMatrix4(v.matrixWorldInverse);
    const clip = this._clip.set(this._plane.normal.x, this._plane.normal.y, this._plane.normal.z, this._plane.constant);
    const pm = v.projectionMatrix, q = this._q;
    q.x = (Math.sign(clip.x) + pm.elements[8]) / pm.elements[0];
    q.y = (Math.sign(clip.y) + pm.elements[9]) / pm.elements[5];
    q.z = -1.0; q.w = (1.0 + pm.elements[10]) / pm.elements[14];
    clip.multiplyScalar(2.0 / clip.dot(q));
    pm.elements[2] = clip.x; pm.elements[6] = clip.y; pm.elements[10] = clip.z + 1.0 - 0.003; pm.elements[14] = clip.w;
    this.mesh.visible = false;
    const old = renderer.getRenderTarget();
    renderer.setRenderTarget(this.rt); renderer.clear(); renderer.render(scene, v);
    renderer.setRenderTarget(old);
    this.mesh.visible = true;
  }
}

/* ---------------- 天空：渐变 + 月 + 云 + 三层水墨远山 + 闪电 ---------------- */
export class Sky {
  constructor() {
    this.u = {
      uTime: { value: 0 }, uFlash: { value: 0 }, uFog: { value: new THREE.Color(0x0a1520) },
      uTop: { value: new THREE.Color(0x03060c) }, uHor: { value: new THREE.Color(0x0d1a26) },
      uMoon: { value: new THREE.Vector3(-0.367, 0.292, -0.882).normalize() }, uSun: { value: new THREE.Vector3(-0.174, 0.231, -0.985).normalize() }, uDawn: { value: 0 }
    };
    const mat = new THREE.ShaderMaterial({
      uniforms: this.u, side: THREE.BackSide, depthWrite: false, depthTest: false, fog: false,
      vertexShader: `varying vec3 vDir; void main(){ vDir = position; vec4 p = projectionMatrix * modelViewMatrix * vec4(position, 1.0); gl_Position = p.xyww; }`,
      fragmentShader: `
        uniform float uTime, uFlash, uDawn; uniform vec3 uFog, uTop, uHor, uMoon, uSun; varying vec3 vDir;
        ${NOISE_GLSL}
        float n1(float x){ float i=floor(x), f=fract(x); f=f*f*(3.0-2.0*f); return mix(h21(vec2(i,1.7)),h21(vec2(i+1.0,1.7)),f); }
        float ridge(float x){ return 0.6*n1(x)+0.28*n1(x*2.7+5.0)+0.12*n1(x*7.1+9.0); }
        void main(){
          vec3 d = normalize(vDir);
          float el = d.y, az = atan(d.z, d.x);
          vec3 top = mix(uTop, vec3(0.10,0.16,0.24), uDawn), hor = mix(uHor, vec3(0.55,0.42,0.34), uDawn);
          vec3 col = mix(hor, top, smoothstep(-0.02, 0.5, el));
          float md = dot(d, uMoon);
          float disc = smoothstep(0.9982, 0.9990, md);
          float halo = pow(max(md,0.0), 140.0)*0.55 + pow(max(md,0.0), 14.0)*0.05;
          col += vec3(0.72,0.84,1.0)*halo*(1.0-uDawn*0.8) + vec3(0.96,0.98,1.0)*disc*2.2*(1.0-uDawn*0.7);
          float sd = dot(d, uSun);
          col += vec3(1.0, 0.62, 0.30) * (smoothstep(0.9985, 0.9992, sd) * 5.0 + pow(max(sd, 0.0), 90.0) * 0.9 + pow(max(sd, 0.0), 12.0) * 0.24) * uDawn;
          float cl = fbm(vec2(az*2.2 + uTime*0.006, el*4.5));
          col = mix(col, col*0.35 + vec3(0.02,0.03,0.045), smoothstep(0.42,0.72,cl)*smoothstep(0.02,0.3,el)*0.85);
          float r1 = 0.10 + 0.11*ridge(az*2.6), r2 = 0.05 + 0.09*ridge(az*4.3+11.0), r3 = 0.0 + 0.07*ridge(az*7.0+31.0);
          col = mix(col, mix(vec3(0.034,0.055,0.078), vec3(0.16,0.2,0.26), uDawn), smoothstep(r1+0.008, r1-0.004, el));
          col = mix(col, mix(vec3(0.022,0.036,0.052), vec3(0.11,0.14,0.19), uDawn), smoothstep(r2+0.006, r2-0.004, el));
          col = mix(col, mix(vec3(0.012,0.020,0.030), vec3(0.06,0.08,0.11), uDawn), smoothstep(r3+0.005, r3-0.003, el));
          col = mix(col, uFog, smoothstep(0.09, -0.03, el));
          col += vec3(0.55,0.65,0.9)*uFlash*(0.25+0.75*smoothstep(0.0,0.6,el));
          gl_FragColor = vec4(col, 1.0);
        }`
    });
    this.mesh = new THREE.Mesh(new THREE.SphereGeometry(300, 32, 20), mat);
    this.mesh.frustumCulled = false; this.mesh.renderOrder = -10;
  }
}

/* ---------------- 雨：GPU 实例化雨丝，绕相机循环 ---------------- */
export class Rain {
  constructor(max) {
    const geo = new THREE.InstancedBufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute([-0.5, -0.5, 0, 0.5, -0.5, 0, 0.5, 0.5, 0, -0.5, 0.5, 0], 3));
    geo.setIndex([0, 1, 2, 0, 2, 3]);
    const off = new Float32Array(max * 3), rnd = new Float32Array(max * 2);
    for (let i = 0; i < max; i++) { off[i * 3] = Math.random() * 30; off[i * 3 + 1] = Math.random() * 22; off[i * 3 + 2] = Math.random() * 30; rnd[i * 2] = Math.random(); rnd[i * 2 + 1] = Math.random(); }
    geo.setAttribute('aOff', new THREE.InstancedBufferAttribute(off, 3));
    geo.setAttribute('aRnd', new THREE.InstancedBufferAttribute(rnd, 2));
    geo.instanceCount = max;
    this.geo = geo; this.max = max;
    this.u = { uTime: { value: 0 }, uCam: { value: new THREE.Vector3() }, uWind: { value: new THREE.Vector3(0.28, 0, 0.12) }, uSize: { value: 46 }, uH: { value: 16 }, uAlpha: { value: 1 }, uCen: { value: new THREE.Vector3() } };
    this.mesh = new THREE.Mesh(geo, new THREE.ShaderMaterial({
      uniforms: this.u, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false, side: THREE.DoubleSide,
      vertexShader: `
        attribute vec3 aOff; attribute vec2 aRnd;
        uniform float uTime, uSize, uH; uniform vec3 uCam, uWind, uCen;
        varying float vA; varying float vV;
        void main(){
          vec3 p;
          p.y = mod(aOff.y - uTime*(17.0+aRnd.x*10.0), uH);
          p.xz = mod(aOff.xz - uCen.xz, uSize) - uSize*0.5 + uCen.xz;
          vec3 dir = normalize(vec3(uWind.x, -1.0, uWind.z));
          vec3 side = normalize(cross(dir, normalize(uCam - p)));
          float len = 0.7 + aRnd.x*0.8;
          float dist = length(uCam - p);
          vec3 wp = p - dir*position.y*len + side*position.x*(0.004 + dist*0.0006);
          vA = (0.35+0.65*aRnd.y) * smoothstep(4.0, 9.0, dist) * (1.0 - smoothstep(uSize*0.38, uSize*0.5, dist));   // 贴脸的雨丝又粗又长，糊住画面，淡掉
          vV = position.y;
          gl_Position = projectionMatrix * viewMatrix * vec4(wp, 1.0);
        }`,
      fragmentShader: `uniform float uAlpha; varying float vA; varying float vV;
        void main(){ float a = vA*uAlpha*(0.25+0.75*(vV+0.5)); gl_FragColor = vec4(vec3(0.60,0.72,0.92), a*0.26); }`
    }));
    this.mesh.frustumCulled = false; this.mesh.layers.set(1); this.mesh.renderOrder = 20;
  }
  setCount(n) { this.geo.instanceCount = Math.min(n, this.max); }
}

/* ---------------- 地面雨花：贴地扩散的小圆环 ---------------- */
export class Splashes {
  constructor(max) {
    const geo = new THREE.InstancedBufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute([-0.5, -0.5, 0, 0.5, -0.5, 0, 0.5, 0.5, 0, -0.5, 0.5, 0], 3));
    geo.setIndex([0, 1, 2, 0, 2, 3]);
    const off = new Float32Array(max * 3), rnd = new Float32Array(max * 2);
    for (let i = 0; i < max; i++) { off[i * 3] = Math.random() * 30; off[i * 3 + 1] = 0; off[i * 3 + 2] = Math.random() * 30; rnd[i * 2] = Math.random(); rnd[i * 2 + 1] = Math.random(); }
    geo.setAttribute('aOff', new THREE.InstancedBufferAttribute(off, 3));
    geo.setAttribute('aRnd', new THREE.InstancedBufferAttribute(rnd, 2));
    geo.instanceCount = max; this.geo = geo; this.max = max;
    this.u = { uTime: { value: 0 }, uCam: { value: new THREE.Vector3() }, uSize: { value: 40 }, uAlpha: { value: 1 }, uCen: { value: new THREE.Vector3() } };
    this.mesh = new THREE.Mesh(geo, new THREE.ShaderMaterial({
      uniforms: this.u, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false, side: THREE.DoubleSide,
      vertexShader: `
        attribute vec3 aOff; attribute vec2 aRnd;
        uniform float uTime, uSize; uniform vec3 uCam, uCen;
        varying vec2 vUv; varying float vA;
        ${NOISE_GLSL}
        void main(){
          float cyc = uTime*(2.6+aRnd.x*1.6) + aRnd.y*10.0;
          float id = floor(cyc), tt = fract(cyc);
          vec2 h = vec2(h21(vec2(aOff.x+id*0.37, aOff.z)), h21(vec2(aOff.z, aOff.x+id*0.61)));
          vec2 xz = mod(aOff.xz + h*9.0 - uCen.xz, uSize) - uSize*0.5 + uCen.xz;
          float s = 0.05 + tt*0.20;
          vec3 wp = vec3(xz.x + position.x*s, 0.02, xz.y + position.y*s);
          float dist = length(uCen.xz - xz);
          vA = (1.0-tt)*(1.0 - smoothstep(uSize*0.3, uSize*0.5, dist));
          vUv = position.xy*2.0;
          gl_Position = projectionMatrix * viewMatrix * vec4(wp, 1.0);
        }`,
      fragmentShader: `uniform float uAlpha; varying vec2 vUv; varying float vA;
        void main(){ float d = length(vUv); float ring = smoothstep(0.16,0.0,abs(d-0.72)) + smoothstep(0.25,0.0,d)*0.5;
          gl_FragColor = vec4(vec3(0.62,0.74,0.92), ring*vA*uAlpha*0.24); }`
    }));
    this.mesh.frustumCulled = false; this.mesh.layers.set(1); this.mesh.renderOrder = 19;
  }
  setCount(n) { this.geo.instanceCount = Math.min(n, this.max); }
}

/* ---------------- 通用朝向相机的实例化贴片（光晕 / 雾气 / 粒子） ---------------- */
export class Billboards {
  constructor(max, additive, pow) {
    this.max = max; this.n = 0;
    const geo = new THREE.InstancedBufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute([-0.5, -0.5, 0, 0.5, -0.5, 0, 0.5, 0.5, 0, -0.5, 0.5, 0], 3));
    geo.setIndex([0, 1, 2, 0, 2, 3]);
    this.aPos = new THREE.InstancedBufferAttribute(new Float32Array(max * 3), 3); this.aPos.setUsage(THREE.DynamicDrawUsage);
    this.aSize = new THREE.InstancedBufferAttribute(new Float32Array(max * 2), 2); this.aSize.setUsage(THREE.DynamicDrawUsage);
    this.aCol = new THREE.InstancedBufferAttribute(new Float32Array(max * 4), 4); this.aCol.setUsage(THREE.DynamicDrawUsage);
    geo.setAttribute('aPos', this.aPos); geo.setAttribute('aSize', this.aSize); geo.setAttribute('aCol', this.aCol);
    geo.instanceCount = 0; this.geo = geo;
    this.mesh = new THREE.Mesh(geo, new THREE.ShaderMaterial({
      uniforms: { uPow: { value: pow || 2 } }, transparent: true, depthWrite: false, fog: false,
      blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending,
      vertexShader: `attribute vec3 aPos; attribute vec2 aSize; attribute vec4 aCol; varying vec2 vUv; varying vec4 vCol; varying float vAsp;
        void main(){ vec4 mv = viewMatrix * vec4(aPos, 1.0); mv.xy += position.xy * aSize; gl_Position = projectionMatrix * mv; vUv = position.xy*2.0; vCol = aCol; vAsp = aSize.y / max(aSize.x, 1e-4); }`,
      fragmentShader: `uniform float uPow; varying vec2 vUv; varying vec4 vCol; varying float vAsp;
        void main(){
          vec2 q = abs(vUv); float a;
          if (vAsp > 2.5) a = pow(max(1.0-q.x, 0.0), uPow) * (1.0 - smoothstep(0.5, 1.0, q.y));   /* 细长贴片按光柱 / 电光画，而不是椭圆 */
          else { float d = length(vUv); a = pow(max(1.0-d, 0.0), uPow); }
          gl_FragColor = vec4(vCol.rgb, vCol.a*a);
        }`
    }));
    this.mesh.frustumCulled = false; this.mesh.renderOrder = additive ? 15 : 14;
    if (!additive) this.mesh.layers.set(1);
  }
  begin() { this.n = 0; }
  add(x, y, z, w, h, r, g, b, a) {
    if (this.n >= this.max) return;
    const i = this.n++;
    this.aPos.array[i * 3] = x; this.aPos.array[i * 3 + 1] = y; this.aPos.array[i * 3 + 2] = z;
    this.aSize.array[i * 2] = w; this.aSize.array[i * 2 + 1] = h;
    this.aCol.array[i * 4] = r; this.aCol.array[i * 4 + 1] = g; this.aCol.array[i * 4 + 2] = b; this.aCol.array[i * 4 + 3] = a;
  }
  end() { this.geo.instanceCount = this.n; this.aPos.needsUpdate = true; this.aSize.needsUpdate = true; this.aCol.needsUpdate = true; }
}

/* ---------------- 点光源池：只给离主角最近的几个光源分配真实灯光 ---------------- */
/* 暗黑皮肤第二刀：暖色点光（火把 / 灯笼 / 箱火 / 掉落物）收敛成「稀缺点缀」——
   强度降到七成、光照半径缩到八成，画面里只留火源附近的一小圈暖光，其余交给冷色月光。
   只作用于常驻灯（life = 0）；打击火花、爆炸这类一次性闪光（life > 0）保持原样，别把战斗反馈也压暗。 */
const WARM_K = 0.7, WARM_D = 0.8;
export class LightPool {
  constructor(scene, n) {
    this.lights = [];
    for (let i = 0; i < n; i++) { const l = new THREE.PointLight(0xffc070, 0, 16, 2); scene.add(l); this.lights.push(l); }
    this.src = [];
  }
  add(x, y, z, color, intensity, dist, life) { const s = { x, y, z, color, intensity, dist, life: life || 0, max: life || 0, k: 1 }; this.src.push(s); return s; }
  remove(s) { const i = this.src.indexOf(s); if (i >= 0) this.src.splice(i, 1); }
  update(focus, dt) {
    for (let i = this.src.length - 1; i >= 0; i--) {
      const s = this.src[i];
      if (s.max > 0) { s.life -= dt; if (s.life <= 0) { this.src.splice(i, 1); continue; } s.k = s.life / s.max; }
    }
    /* 第七批：亮度为 0 的源排到最后。第六批起就有一堆「预留灯」（火光源 4 个、起火点、巡夜灯笼、烽火台），
       它们不用时强度是 0，却照样按距离占着 5 盏真实点光 —— 主角身边明明有火，却一盏真灯都轮不到。 */
    const key = (s) => (s.intensity * s.k > 0.01 ? 0 : 1e7) + (s.x - focus.x) ** 2 + (s.z - focus.z) ** 2 - s.life * 400;
    this.src.sort((a, b) => key(a) - key(b));
    for (let i = 0; i < this.lights.length; i++) {
      const l = this.lights[i], s = this.src[i];
      if (!s) { l.intensity = 0; continue; }
      l.position.set(s.x, s.y, s.z); l.color.set(s.color);
      /* 暖色常驻灯收敛成点缀 */
      const c = typeof s.color === 'number' ? s.color : s.color.getHex();
      const warm = s.max === 0 && ((c >> 16) & 255) > (c & 255);
      l.intensity = s.intensity * s.k * (warm ? WARM_K : 1);
      l.distance = s.dist * (warm ? WARM_D : 1);
    }
  }
}

/* ---------------- 后期：泛光 → 调色/暗角/颗粒/色散/径向模糊 → ACES 输出 ---------------- */
/* 泛光前清洗：任何一个 NaN/Inf 像素都会被高斯模糊扩散成整屏白屏 */
const SanitizeShader = {
  uniforms: { tDiffuse: { value: null } },
  vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
  fragmentShader: 'uniform sampler2D tDiffuse; varying vec2 vUv; void main(){ vec3 c = texture2D(tDiffuse, vUv).rgb; if (isnan(c.r) || isnan(c.g) || isnan(c.b) || isinf(c.r) || isinf(c.g) || isinf(c.b)) c = vec3(0.0); gl_FragColor = vec4(min(c, vec3(48.0)), 1.0); }'
};

export class Gfx {
  constructor(canvas) {
    const r = this.renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance', stencil: false });
    /* 暗黑皮肤第一刀：色调映射换成 ACES 胶片曲线，曝光压低一档。
       场景先渲进 HDR 目标（泛光必须在 HDR 空间做），所以真正落地的曲线是后期链末端 post.js 的
       FinalShader（与 three.js ACESFilmicToneMapping 等价）；这里同步声明成 ACES，
       曝光值由 toneMappingExposure 统一喂给后期链，避免两处各写一个数字。 */
    r.toneMapping = THREE.ACESFilmicToneMapping;
    r.toneMappingExposure = EXPOSURE;
    r.shadowMap.enabled = true; r.shadowMap.type = THREE.PCFShadowMap; r.info.autoReset = false;
    this.scene = new THREE.Scene();
    this.fogColor = new THREE.Color(0x0a1520);
    this.scene.fog = new THREE.FogExp2(this.fogColor, 0.0065);
    this.camera = new THREE.PerspectiveCamera(40, 1, 0.3, 700);
    this.camera.layers.enable(1);
    /* 暗黑皮肤第二刀（光分层）：天光压到近黑的冷青蓝、地面反射色更暗、强度砍到原来的一半；
       月光（冷蓝主光）和补光（冷色填充）保留，但补光大幅收窄 —— 补光太亮会把画面拍平，
       没了明暗对比就没有暗黑感。各幕的天光强度由 world.js 的 ENVS 覆盖（E.hemi）。 */
    this.hemi = new THREE.HemisphereLight(0x2b4a63, 0x05070c, 0.26); this.scene.add(this.hemi);
    this.moon = new THREE.DirectionalLight(0x9fc0ff, 1.42); this.moon.castShadow = true;
    this.moon.shadow.mapSize.set(2048, 2048); this.moon.shadow.bias = -0.0006; this.moon.shadow.normalBias = 0.03;
    const sc = this.moon.shadow.camera; sc.left = -20; sc.right = 20; sc.top = 20; sc.bottom = -20; sc.near = 1; sc.far = 90;
    this.scene.add(this.moon); this.scene.add(this.moon.target);
    this.fill = new THREE.DirectionalLight(0x5f7ea6, 0.22); this.scene.add(this.fill); this.scene.add(this.fill.target);
    this.ground = new Ground(260); this.scene.add(this.ground.mesh);
    this.sky = new Sky(); this.scene.add(this.sky.mesh);
    this.rain = new Rain(7000); this.scene.add(this.rain.mesh);
    this.splashes = new Splashes(900); this.scene.add(this.splashes.mesh);
    this.glows = new Billboards(700, true, 2.2); this.scene.add(this.glows.mesh);
    this.mist = new Billboards(60, false, 1.4); this.scene.add(this.mist.mesh);
    this.lights = new LightPool(this.scene, 5);
    this.q = 2; this.qAuto = true; this._ft = 16; this._qCool = 0; this._qGood = 0; this._qTrial = -1; this._qTrialBad = 0; this._qBack = 15; this._qBackT = 0;
    this.composer = null; this.final = null; this.bloom = null;
    this.time = 0; this.flash = 0; this.rainK = 1; this.hurt = 0; this.slow = 0; this.radial = 0; this.whiteFlash = 0;
    this.impact = 0; this.fade = 0; this.aoK = 1.0; this.rayK = 0.3; this.focusDist = 8; this.focusRange = 7; this.dofMax = 5;
    this.grade = { sat: 1, con: 1.04, tint: [0, 0.004, 0.01], gain: [1, 1, 1] };
    this._buildComposer();
    this.resize();
    window.addEventListener('resize', () => this.resize());
  }
  _buildComposer() {
    const q = QUALITY[this.q], r = this.renderer;
    if (this.composer) {
      for (const p of this.composer.passes) if (p.dispose) p.dispose();   // 泛光等通道自带 render target，只 dispose composer 的话每次切档都会漏贴图
      this.composer.dispose(); if (this.scenePass) this.scenePass.rt.dispose();
    }
    const rt = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType });
    const c = this.composer = new EffectComposer(r, rt);
    this.scenePass = new ScenePass(this.scene, this.camera, q.msaa); c.addPass(this.scenePass);
    this.comp = new ShaderPass(CompositeShader);
    const d = this.comp.material.defines; d.AO_N = Math.max(1, q.ao); d.RAY_N = q.rays ? 28 : 1; d.DOF_N = Math.max(1, q.dof);
    c.addPass(this.comp);
    c.addPass(new ShaderPass(SanitizeShader));
    this.bloom = new UnrealBloomPass(new THREE.Vector2(256, 256), 0.5, 0.6, 0.86); c.addPass(this.bloom);
    const prev = this.final;
    this.final = new ShaderPass(FinalShader);
    if (prev) for (const k of ['uSlow', 'uHurt', 'uFlash', 'uRadial', 'uImpact', 'uFade']) this.final.uniforms[k].value = prev.uniforms[k].value;
    /* 曝光单一来源：renderer.toneMappingExposure → 后期链的 uExposure（切档重建后期链时也要跟上） */
    this.final.uniforms.uExposure.value = r.toneMappingExposure;
    c.addPass(this.final);
    this.applyQuality();
  }
  applyQuality() {
    const q = QUALITY[this.q];
    this.ground.u.uReflOn.value = q.refl > 0 ? 1 : 0;
    this.rain.setCount(q.rain); this.splashes.setCount(Math.round(q.rain * 0.22));
    this.renderer.shadowMap.enabled = q.shadow > 0;
    this.moon.castShadow = q.shadow > 0;
    if (q.shadow > 0 && this.moon.shadow.mapSize.x !== q.shadow) { this.moon.shadow.mapSize.set(q.shadow, q.shadow); if (this.moon.shadow.map) { this.moon.shadow.map.dispose(); this.moon.shadow.map = null; } }
    this.scene.traverse((o) => { if (o.material && o.isMesh) o.material.needsUpdate = true; });
    this.resize();
  }
  setGrade(sat, con, tint, gain) { this.grade.sat = sat; this.grade.con = con; this.grade.tint = tint; this.grade.gain = gain; }
  /* auto 省略或 true = 自动档；false = 玩家手动固定。同一档只切换自动 / 手动，不重建后期链 */
  setQuality(i, auto) {
    const a = auto !== false;
    if (i === this.q) { this.qAuto = a; if (a) { this._qBack = 15; this._qBackT = 0; this._qGood = 0; this._qTrial = -1; } return; }
    this.q = i; this.qAuto = a; this._qCool = 3; this._qGood = 0; this._qTrial = -1; this._ft = 18;
    this._buildComposer();
  }
  /* 自动画质（只看帧时间，阈值按 60Hz 及以上屏幕定；48/50Hz 屏幕不会自动升档，可在营帐里手动选）。
     降档：帧时间持续 ≥30ms（低于约 33 帧）。
     升档：帧时间稳定 <19ms 满 5 秒试升一档；升档后观察 40 秒，撑不住（≥21ms 持续 3 秒）就退回去，并把下次升档的冷却翻倍（30→60→…最多 600 秒），不来回抖 */
  _autoQuality(dt) {
    this._ft += (dt * 1000 - this._ft) * 0.04; this._qCool -= dt; this._qBackT -= dt;
    if (this._qTrial >= 0) {
      this._qTrial += dt; this._qTrialBad = this._ft >= 21 ? this._qTrialBad + dt : 0;
      if (this._qTrialBad >= 3) { this._qBack = Math.min(600, this._qBack * 2); this._qBackT = this._qBack; if (this.q > 0) this.setQuality(this.q - 1, true); else this._qTrial = -1; }
      else if (this._qTrial >= 40) { this._qTrial = -1; this._qBack = 15; }
      return;
    }
    if (this._ft >= 30) { this._qGood = 0; if (this._qCool <= 0 && this.q > 0) this.setQuality(this.q - 1, true); }
    else if (this._ft < 19) {
      this._qGood += dt;
      if (this._qGood >= 5 && this.q < 2 && this._qCool <= 0 && this._qBackT <= 0) { this.setQuality(this.q + 1, true); this._qTrial = 0; this._qTrialBad = 0; this._qCool = 10; }
    } else this._qGood = 0;
  }
  resize() {
    // 画布矩形（iOS Safari 的工具栏/刘海按 vp.js 的「刘海适配」方案算）：渲染尺寸、反射 RT、相机宽高比都按画布算
    const q = QUALITY[this.q]; sync();
    const w = CANVAS.w, h = CANVAS.h;
    const pr = Math.min(window.devicePixelRatio || 1, q.pr);
    this.renderer.setPixelRatio(pr); this.renderer.setSize(w, h, false);
    this.composer.setPixelRatio(pr); this.composer.setSize(w, h);
    if (q.refl > 0) this.ground.rt.setSize(Math.max(64, Math.round(w * pr * q.refl)), Math.max(64, Math.round(h * pr * q.refl)));
    this.camera.aspect = w / h;
    this.camera.fov = w / h < 0.8 ? 54 : (w / h < 1.2 ? 46 : 40);
    this.camera.updateProjectionMatrix();
    this.w = w; this.h = h;
  }
  /* 每帧：推进时间、分配灯光、渲染 */
  update(dt, focus, rdt) {
    this.time += dt;
    this.ground.u.uTime.value = this.time; this.sky.u.uTime.value = this.time; this.rain.u.uTime.value = this.time; this.splashes.u.uTime.value = this.time;
    this.rain.u.uCen.value.set(focus.x, 0, focus.z); this.splashes.u.uCen.value.set(focus.x, 0, focus.z);
    this.rain.u.uCam.value.copy(this.camera.position);   // 雨滴的可见度按「离相机的距离」算，不更新的话只有地图原点附近有雨
    this.sky.mesh.position.copy(this.camera.position);
    this.flash = Math.max(0, this.flash - dt * 2.2); this.sky.u.uFlash.value = this.flash; this.rain.u.uAlpha.value = this.rainK * (1 + this.flash * 2.5); this.splashes.u.uAlpha.value = this.rainK;
    this.moon.intensity = this.moonBase * (1 + this.flash * 5);
    this.moon.position.set(focus.x - 16.5, 26.5, focus.z - 39); this.moon.target.position.set(focus.x, 0, focus.z);
    this.fill.position.set(focus.x - 14, 20, focus.z + 14); this.fill.target.position.set(focus.x, 0, focus.z);
    this.lights.update(focus, rdt === undefined ? dt : rdt);   // 闪光按真实时间衰减（顿帧时不拖长）
    const cam = this.camera, srt = this.scenePass.rt, cu = this.comp.uniforms, q = QUALITY[this.q];
    cam.updateMatrixWorld();
    cu.tColor.value = srt.texture; cu.tDepth.value = srt.depthTexture;
    cu.uRes.value.set(srt.width, srt.height); cu.uNear.value = cam.near; cu.uFar.value = cam.far;
    cu.uProj.value.copy(cam.projectionMatrix); cu.uProjInv.value.copy(cam.projectionMatrixInverse);
    cu.uAO.value = q.ao ? this.aoK : 0; cu.uDof.value = q.dof ? 1 : 0;
    cu.uFocus.value = this.focusDist; cu.uFocusR.value = this.focusRange; cu.uDofMax.value = this.dofMax;
    const dw = this.sky.u.uDawn.value, L = _lv.copy(this.sky.u.uMoon.value).lerp(this.sky.u.uSun.value, dw).normalize();
    _fw.set(0, 0, -1).transformDirection(cam.matrixWorld);
    const front = L.dot(_fw);
    _lv.copy(cam.position).addScaledVector(L, 400).project(cam);
    const m = Math.max(Math.abs(_lv.x), Math.abs(_lv.y)), on = front > 0.05 ? Math.min(1, Math.max(0, 1 - (m - 1.0) / 0.9)) * Math.min(1, (front - 0.05) * 4) : 0;
    cu.uRayPos.value.set(_lv.x * 0.5 + 0.5, _lv.y * 0.5 + 0.5);
    cu.uRays.value = q.rays ? this.rayK * on : 0;
    cu.uRayCol.value.setRGB(0.42 + 0.58 * dw, 0.58, 1.0 - 0.72 * dw);
    const u = this.final.uniforms, G = this.grade;
    u.uTime.value = this.time; u.uSlow.value = this.slow; u.uHurt.value = this.hurt; u.uFlash.value = this.whiteFlash; u.uRadial.value = this.radial;
    u.uImpact.value = this.impact; u.uFade.value = this.fade;
    u.uSat.value = G.sat; u.uCon.value = G.con; u.uTint.value.fromArray(G.tint); u.uGain.value.fromArray(G.gain);
    this.hurt = Math.max(0, this.hurt - dt * 2.4); this.whiteFlash = Math.max(0, this.whiteFlash - dt * 5); this.radial = Math.max(0, this.radial - dt * 6);
    this.impact = Math.max(0, this.impact - (rdt === undefined ? dt : rdt) * 18);
  }
  render(dt) {
    this.renderer.info.reset();
    /* 阴影每帧只渲染一次：谁先画谁更新，后面的通道复用（倒影通道先画） */
    const sm = this.renderer.shadowMap;
    sm.autoUpdate = false; sm.needsUpdate = true;
    this.ground.render(this.renderer, this.scene, this.camera);
    this.composer.render(dt);
    sm.autoUpdate = true;
    /* 自动画质：持续掉帧就降档，稳定流畅就试着升档（见 _autoQuality） */
    if (this.qAuto && dt > 0) this._autoQuality(dt);
  }
}
Gfx.prototype.moonBase = 1.42;
