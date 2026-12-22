import * as THREE from 'three';
import { Pass } from 'three/examples/jsm/postprocessing/Pass.js';

// ============================================================
// 后期：场景 → (SSAO + 月光体积光 + 景深) → 泛光 → 调色 / 冲击帧 / 暗角 / 颗粒
// ============================================================

// 场景通道：渲染到自带深度纹理的 HDR 目标（深度给 AO / 体积光 / 景深用）
export class ScenePass extends Pass {
  constructor(scene, camera, samples) {
    super();
    this.scene = scene; this.camera = camera; this.needsSwap = false;
    this.rt = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, samples: samples || 0 });
    this.rt.depthTexture = new THREE.DepthTexture(4, 4);
  }
  setSize(w, h) { this.rt.setSize(w, h); }
  render(renderer) {
    renderer.setRenderTarget(this.rt);
    renderer.clear();
    renderer.render(this.scene, this.camera);
  }
}

export const CompositeShader = {
  defines: { AO_N: 8, RAY_N: 28, DOF_N: 8 },
  uniforms: {
    tColor: { value: null }, tDepth: { value: null },
    uRes: { value: new THREE.Vector2(1, 1) }, uNear: { value: 0.3 }, uFar: { value: 700 },
    uProj: { value: new THREE.Matrix4() }, uProjInv: { value: new THREE.Matrix4() },
    uAO: { value: 0 }, uAORad: { value: 0.75 },
    uRays: { value: 0 }, uRayPos: { value: new THREE.Vector2(0.5, 0.5) }, uRayCol: { value: new THREE.Color(0.5, 0.65, 1.0) },
    uDof: { value: 0 }, uFocus: { value: 8 }, uFocusR: { value: 7 }, uDofMax: { value: 5 }
  },
  vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
  fragmentShader: `
    #include <packing>
    uniform sampler2D tColor; uniform sampler2D tDepth;
    uniform vec2 uRes; uniform float uNear, uFar; uniform mat4 uProj, uProjInv;
    uniform float uAO, uAORad, uRays, uDof, uFocus, uFocusR, uDofMax; uniform vec2 uRayPos; uniform vec3 uRayCol;
    varying vec2 vUv;
    float ign(vec2 p){ return fract(52.9829189 * fract(dot(p, vec2(0.06711056, 0.00583715)))); }
    float rawD(vec2 uv){ return texture2D(tDepth, uv).x; }
    vec3 vpos(vec2 uv){ float d = rawD(uv); vec4 v = uProjInv * vec4(uv * 2.0 - 1.0, d * 2.0 - 1.0, 1.0); return v.xyz / v.w; }
    float linZ(float d){ return -perspectiveDepthToViewZ(d, uNear, uFar); }
    float cocOf(float z){ return clamp((abs(z - uFocus) - uFocusR * 0.3) / uFocusR, 0.0, 1.0); }
    void main(){
      vec3 col = texture2D(tColor, vUv).rgb;
      float d = rawD(vUv);
      vec2 px = 1.0 / uRes;
      float rot = ign(gl_FragCoord.xy) * 6.2831853;
      if (uAO > 0.0 && d < 0.99995) {
        vec3 P = vpos(vUv);
        vec3 Pl = vpos(vUv - vec2(px.x, 0.0)), Pr = vpos(vUv + vec2(px.x, 0.0)), Pd = vpos(vUv - vec2(0.0, px.y)), Pu = vpos(vUv + vec2(0.0, px.y));
        vec3 dx = abs(Pr.z - P.z) < abs(P.z - Pl.z) ? Pr - P : P - Pl;
        vec3 dy = abs(Pu.z - P.z) < abs(P.z - Pd.z) ? Pu - P : P - Pd;
        vec3 N = normalize(cross(dx, dy));
        float dist = -P.z;
        float rad = clamp(uAORad * uProj[1][1] * 0.5 / dist, 2.0 * px.y, 0.12);
        float occ = 0.0, r2 = uAORad * uAORad;
        for (int i = 0; i < AO_N; i++) {
          float fi = (float(i) + 0.5) / float(AO_N);
          float a = rot + float(i) * 2.39996;
          vec2 o = vec2(cos(a), sin(a)) * rad * sqrt(fi) * vec2(uRes.y / uRes.x, 1.0);
          vec3 v = vpos(vUv + o) - P;
          float vv = dot(v, v), vn = dot(v, N);
          float f = max(r2 - vv, 0.0);
          occ += f * f * f * max((vn - 0.012 * dist - 0.01) / (vv + 0.008), 0.0);
        }
        float ao = max(0.0, 1.0 - occ * uAO * 5.0 / (r2 * r2 * r2 * float(AO_N)));
        float l = dot(col, vec3(0.2126, 0.7152, 0.0722));
        ao = mix(ao, 1.0, smoothstep(0.35, 1.6, l));
        ao = mix(ao, 1.0, smoothstep(14.0, 30.0, dist));
        col *= mix(1.0, ao, 0.9);
      }
      if (uRays > 0.0) {
        vec2 stp = (uRayPos - vUv) / float(RAY_N) * 0.92;
        vec2 p = vUv + stp * ign(gl_FragCoord.xy + 31.0);
        float acc = 0.0, w = 1.0, ws = 0.0;
        for (int i = 0; i < RAY_N; i++) { float sky = step(0.99995, rawD(p)); acc += sky * w; ws += w; w *= 0.966; p += stp; }
        float fall = 1.0 - smoothstep(0.0, 1.15, length((vUv - uRayPos) * vec2(uRes.x / uRes.y, 1.0)));
        col += uRayCol * (acc / ws) * uRays * (0.22 + 0.78 * fall * fall);
      }
      if (uDof > 0.0) {
        float coc = cocOf(linZ(d)) * uDofMax * px.y;
        if (coc > 0.6 * px.y) {
          vec3 acc = col; float ws = 1.0;
          for (int i = 0; i < DOF_N; i++) {
            float fi = (float(i) + 0.5) / float(DOF_N);
            float a = rot + float(i) * 2.39996;
            vec2 suv = vUv + vec2(cos(a), sin(a)) * coc * sqrt(fi) * vec2(uRes.y / uRes.x, 1.0);
            float w = 0.12 + 0.88 * cocOf(linZ(rawD(suv)));
            acc += texture2D(tColor, suv).rgb * w; ws += w;
          }
          col = acc / ws;
        }
      }
      gl_FragColor = vec4(col, 1.0);
    }`
};

export const FinalShader = {
  uniforms: {
    tDiffuse: { value: null }, uTime: { value: 0 }, uVig: { value: 1 }, uGrain: { value: 0.028 }, uCA: { value: 0.5 },
    uSlow: { value: 0 }, uHurt: { value: 0 }, uFlash: { value: 0 }, uRadial: { value: 0 }, uExposure: { value: 1.0 },
    uImpact: { value: 0 }, uSat: { value: 1 }, uCon: { value: 1 }, uTint: { value: new THREE.Vector3(0, 0, 0) }, uGain: { value: new THREE.Vector3(1, 1, 1) }, uFade: { value: 0 },
    uBlack: { value: 0.012 }   /* 黑场：显示域里最暗的一截压成纯黑，暗部真的黑下去 */
  },
  vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
  fragmentShader: `
    uniform sampler2D tDiffuse; uniform float uTime, uVig, uGrain, uCA, uSlow, uHurt, uFlash, uRadial, uExposure, uImpact, uSat, uCon, uFade, uBlack;
    uniform vec3 uTint, uGain; varying vec2 vUv;
    float hash(vec2 p){ return fract(sin(dot(p, vec2(12.9898,78.233)))*43758.5453); }
    /* ACES 胶片曲线（与 three.js ACESFilmicToneMapping 等价：RRT+ODT 拟合 + ACEScg 输入输出矩阵）
       放在泛光之后做，泛光仍在 HDR 空间里跑；比原来的 Narkowicz 简化式多了高光去饱和与更硬的趾部。 */
    const mat3 ACESIn = mat3(0.59719, 0.07600, 0.02840, 0.35458, 0.90834, 0.13383, 0.04823, 0.01566, 0.83777);
    const mat3 ACESOut = mat3(1.60475, -0.10208, -0.00327, -0.53108, 1.10813, -0.07276, -0.07367, -0.00605, 1.07602);
    vec3 rrt(vec3 v){ vec3 a = v * (v + 0.0245786) - 0.000090537; vec3 b = v * (0.983729 * v + 0.4329510) + 0.238081; return a / b; }
    vec3 aces(vec3 c, float e){
      c *= e / 0.6;                       /* three.js 的曝光约定 */
      c = ACESIn * c; c = rrt(c); c = ACESOut * c;
      return clamp(c, 0.0, 1.0);
    }
    void main(){
      vec2 uv = vUv, d = uv - 0.5; float r2 = dot(d,d);
      vec3 col;
      if(uRadial > 0.001){
        col = vec3(0.0);
        for(int i=0;i<8;i++){ float s = 1.0 - uRadial*0.05*float(i); col += texture2D(tDiffuse, 0.5 + d*s).rgb; }
        col /= 8.0;
      } else {
        vec2 off = d * r2 * uCA * 0.02;
        col = vec3(texture2D(tDiffuse, uv + off).r, texture2D(tDiffuse, uv).g, texture2D(tDiffuse, uv - off).b);
      }
      float l = dot(col, vec3(0.2126,0.7152,0.0722));
      col = mix(col, mix(vec3(l), col, 0.3)*vec3(0.78,0.95,1.22), uSlow);
      col = mix(col, col*vec3(0.88,0.98,1.12), 1.0 - smoothstep(0.0, 0.22, l));   /* 暗部压冷：底色走冷青蓝 */
      col = aces(col, uExposure);                                               /* 胶片曲线：暗部黑下去、亮部电影级滚降 */
      col = pow(col, vec3(1.0/2.2));
      col = max(col - uBlack, vec3(0.0)) / max(1.0 - uBlack, 0.001);              /* 黑场：压掉最暗的一截 */
      float lg = dot(col, vec3(0.2126,0.7152,0.0722));
      col += vec3(0.003,0.005,0.010) * (1.0 - smoothstep(0.0, 0.12, lg));       /* 冷黑不是死黑：最深处留一点冷青 */
      col = mix(vec3(lg), col, uSat);
      col = (col - 0.5) * uCon + 0.5;
      col += uTint * (1.0 - smoothstep(0.0, 0.5, lg));
      col *= mix(vec3(1.0), uGain, smoothstep(0.3, 1.0, lg));
      float rr = sqrt(r2);
      col *= mix(1.0, 0.45 + 0.55*smoothstep(0.95, 0.32, rr*1.1), uVig);
      col = mix(col, vec3(0.72,0.05,0.03), uHurt*0.42*smoothstep(0.35,0.9,rr));
      col = mix(col, vec3(0.96, 0.98, 1.0), clamp(uFlash, 0.0, 1.0) * 0.5);   /* 白闪：按比例混合并限幅，不能整屏加白 */
      if (uImpact > 0.001) {
        float li = dot(col, vec3(0.299,0.587,0.114));
        vec3 imp = mix(vec3(0.012,0.0,0.008), vec3(1.0,0.97,0.93), smoothstep(0.15, 0.2, li));
        imp = mix(imp, vec3(0.86,0.05,0.08), smoothstep(0.3, 0.8, col.r - max(col.g, col.b)) * 0.9);
        col = mix(col, imp, clamp(uImpact, 0.0, 1.0));
      }
      col += (hash(uv*vec2(1387.0, 911.0) + fract(uTime)*91.0) - 0.5)*uGrain;
      col *= 1.0 - uFade;
      gl_FragColor = vec4(clamp(col, 0.0, 1.0), 1.0);
    }`
};
