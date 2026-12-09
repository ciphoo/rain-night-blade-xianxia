import fs from 'node:fs';
let n = 0;
function patch(p, fn) { const s = fs.readFileSync(p, 'utf8'); fs.writeFileSync(p, fn(s)); }
function rep(s, a, b) { const i = s.indexOf(a); if (i < 0) throw new Error('missing: ' + a.slice(0, 70)); if (s.indexOf(a, i + 1) >= 0) throw new Error('dup: ' + a.slice(0, 70)); n++; return s.slice(0, i) + b + s.slice(i + a.length); }
function splice(s, a, b, mid, keepB) { const i = s.indexOf(a), j = s.indexOf(b, i); if (i < 0 || j < 0) throw new Error('splice: ' + a.slice(0, 50)); n++; return s.slice(0, i) + (mid || '') + s.slice(j + (keepB ? 0 : b.length)); }

// ---------- post.js：补 defines ----------
patch('src/post.js', (s) => rep(s, "  uniforms: {\n    tColor: { value: null }, tDepth: { value: null },", "  defines: { AO_N: 8, RAY_N: 28, DOF_N: 8 },\n  uniforms: {\n    tColor: { value: null }, tDepth: { value: null },"));

// ---------- gfx.js ----------
patch('src/gfx.js', (s) => {
  s = splice(s, 'export const QUALITY = [', '];', [
    'export const QUALITY = [',
    "  { key: 'low', name: '流畅', pr: 1.0, refl: 0, shadow: 0, rain: 1100, msaa: 0, ao: 0, rays: 0, dof: 0 },",
    "  { key: 'mid', name: '均衡', pr: 1.25, refl: 0.45, shadow: 1024, rain: 3200, msaa: 0, ao: 8, rays: 1, dof: 0 },",
    "  { key: 'high', name: '电影', pr: 2.0, refl: 0.6, shadow: 2048, rain: 6000, msaa: 4, ao: 12, rays: 1, dof: 10 }",
    '];'
  ].join('\n'), false);
  s = rep(s, "import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';", "import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';\nimport { ScenePass, CompositeShader, FinalShader } from './post.js';\n\nconst _lv = new THREE.Vector3(), _fw = new THREE.Vector3();");
  s = splice(s, 'const FinalShader = {', '/* 泛光前清洗', '', true);
  s = rep(s, "    this.time = 0; this.flash = 0; this.rainK = 1; this.hurt = 0; this.slow = 0; this.radial = 0; this.whiteFlash = 0;", "    this.time = 0; this.flash = 0; this.rainK = 1; this.hurt = 0; this.slow = 0; this.radial = 0; this.whiteFlash = 0;\n    this.impact = 0; this.fade = 0; this.aoK = 1.0; this.rayK = 0.3; this.focusDist = 8; this.focusRange = 7; this.dofMax = 5;\n    this.grade = { sat: 1, con: 1.04, tint: [0, 0.004, 0.01], gain: [1, 1, 1] };");
  s = splice(s, '  _buildComposer() {', '  applyQuality() {', [
    '  _buildComposer() {',
    '    const q = QUALITY[this.q], r = this.renderer;',
    '    if (this.composer) { this.composer.dispose(); if (this.scenePass) this.scenePass.rt.dispose(); }',
    '    const rt = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType });',
    '    const c = this.composer = new EffectComposer(r, rt);',
    '    this.scenePass = new ScenePass(this.scene, this.camera, q.msaa); c.addPass(this.scenePass);',
    '    this.comp = new ShaderPass(CompositeShader);',
    '    const d = this.comp.material.defines; d.AO_N = Math.max(1, q.ao); d.RAY_N = q.rays ? 28 : 1; d.DOF_N = Math.max(1, q.dof);',
    '    c.addPass(this.comp);',
    '    c.addPass(new ShaderPass(SanitizeShader));',
    '    this.bloom = new UnrealBloomPass(new THREE.Vector2(256, 256), 0.5, 0.6, 0.86); c.addPass(this.bloom);',
    '    const prev = this.final;',
    '    this.final = new ShaderPass(FinalShader);',
    "    if (prev) for (const k of ['uSlow', 'uHurt', 'uFlash', 'uRadial', 'uImpact', 'uFade']) this.final.uniforms[k].value = prev.uniforms[k].value;",
    '    c.addPass(this.final);',
    '    this.applyQuality();',
    '  }',
    ''
  ].join('\n'), true);
  s = rep(s, '  update(dt, focus) {', '  update(dt, focus, rdt) {');
  s = rep(s, "    const u = this.final.uniforms;\n    u.uTime.value = this.time; u.uSlow.value = this.slow; u.uHurt.value = this.hurt; u.uFlash.value = this.whiteFlash; u.uRadial.value = this.radial;\n    this.hurt = Math.max(0, this.hurt - dt * 2.4); this.whiteFlash = Math.max(0, this.whiteFlash - dt * 5); this.radial = Math.max(0, this.radial - dt * 6);", [
    "    const cam = this.camera, srt = this.scenePass.rt, cu = this.comp.uniforms, q = QUALITY[this.q];",
    '    cam.updateMatrixWorld();',
    '    cu.tColor.value = srt.texture; cu.tDepth.value = srt.depthTexture;',
    '    cu.uRes.value.set(srt.width, srt.height); cu.uNear.value = cam.near; cu.uFar.value = cam.far;',
    '    cu.uProj.value.copy(cam.projectionMatrix); cu.uProjInv.value.copy(cam.projectionMatrixInverse);',
    '    cu.uAO.value = q.ao ? this.aoK : 0; cu.uDof.value = q.dof ? 1 : 0;',
    '    cu.uFocus.value = this.focusDist; cu.uFocusR.value = this.focusRange; cu.uDofMax.value = this.dofMax;',
    "    const dw = this.sky.u.uDawn.value, L = _lv.copy(this.sky.u.uMoon.value).lerp(this.sky.u.uSun.value, dw).normalize();",
    '    _fw.set(0, 0, -1).transformDirection(cam.matrixWorld);',
    '    const front = L.dot(_fw);',
    '    _lv.copy(cam.position).addScaledVector(L, 400).project(cam);',
    '    const m = Math.max(Math.abs(_lv.x), Math.abs(_lv.y)), on = front > 0.05 ? Math.min(1, Math.max(0, 1 - (m - 1.0) / 0.9)) * Math.min(1, (front - 0.05) * 4) : 0;',
    '    cu.uRayPos.value.set(_lv.x * 0.5 + 0.5, _lv.y * 0.5 + 0.5);',
    '    cu.uRays.value = q.rays ? this.rayK * on : 0;',
    '    cu.uRayCol.value.setRGB(0.42 + 0.58 * dw, 0.58, 1.0 - 0.72 * dw);',
    '    const u = this.final.uniforms, G = this.grade;',
    '    u.uTime.value = this.time; u.uSlow.value = this.slow; u.uHurt.value = this.hurt; u.uFlash.value = this.whiteFlash; u.uRadial.value = this.radial;',
    '    u.uImpact.value = this.impact; u.uFade.value = this.fade;',
    '    u.uSat.value = G.sat; u.uCon.value = G.con; u.uTint.value.fromArray(G.tint); u.uGain.value.fromArray(G.gain);',
    '    this.hurt = Math.max(0, this.hurt - dt * 2.4); this.whiteFlash = Math.max(0, this.whiteFlash - dt * 5); this.radial = Math.max(0, this.radial - dt * 6);',
    '    this.impact = Math.max(0, this.impact - (rdt === undefined ? dt : rdt) * 18);'
  ].join('\n'));
  return s;
});

// ---------- world.js：竹子近相机抖动淡出 + 分幕调色 ----------
patch('src/world.js', (s) => {
  s = rep(s, "      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\\nfloat rimF = pow(1.0 - clamp(dot(normalize(vViewPosition), normal), 0.0, 1.0), 2.5);", "      .replace('#include <color_fragment>', '#include <color_fragment>\\nfloat cd = length(vViewPosition);\\nif (cd < 3.4) { float th = fract(sin(dot(gl_FragCoord.xy, vec2(12.9898,78.233)))*43758.5453); if (th > (cd - 0.8) / 2.6) discard; }')\n      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\\nfloat rimF = pow(1.0 - clamp(dot(normalize(vViewPosition), normal), 0.0, 1.0), 2.5);");
  s = rep(s, "    g.moonBase = E.moon; g.hemi.intensity = E.hemi;", "    g.moonBase = E.moon; g.hemi.intensity = E.hemi;\n    g.setGrade(E.grade[0], E.grade[1], E.grade[2], E.grade[3]);");
  s = rep(s, "  { name: '竹林夜雨', fog: 0x08140f, fogD: 0.030, tint: [0.075, 0.105, 0.085], top: 0x020608, hor: 0x0b1a18, moon: 1.5, hemi: 0.5, stream: [0, 0, 0] },", "  { name: '竹林夜雨', fog: 0x08140f, fogD: 0.030, tint: [0.075, 0.105, 0.085], top: 0x020608, hor: 0x0b1a18, moon: 1.5, hemi: 0.5, stream: [0, 0, 0], grade: [1.0, 1.05, [-0.004, 0.006, 0.012], [1.0, 1.0, 1.02]] },");
  s = rep(s, "  { name: '荒村野店', fog: 0x0a1118, fogD: 0.030, tint: [0.095, 0.095, 0.09], top: 0x03060b, hor: 0x101a26, moon: 1.3, hemi: 0.5, stream: [0, 0, 0] },", "  { name: '荒村野店', fog: 0x0a1118, fogD: 0.030, tint: [0.095, 0.095, 0.09], top: 0x03060b, hor: 0x101a26, moon: 1.3, hemi: 0.5, stream: [0, 0, 0], grade: [0.96, 1.05, [0.0, 0.003, 0.008], [1.03, 1.0, 0.97]] },");
  s = rep(s, "  { name: '断桥残灯', fog: 0x081220, fogD: 0.032, tint: [0.07, 0.09, 0.11], top: 0x02050a, hor: 0x0c1a2c, moon: 1.6, hemi: 0.5, stream: [-22, -16, 1] },", "  { name: '断桥残灯', fog: 0x081220, fogD: 0.032, tint: [0.07, 0.09, 0.11], top: 0x02050a, hor: 0x0c1a2c, moon: 1.6, hemi: 0.5, stream: [-22, -16, 1], grade: [0.94, 1.06, [-0.004, 0.004, 0.016], [1.0, 1.0, 1.04]] },");
  s = rep(s, "  { name: '山门石阶', fog: 0x0b0e13, fogD: 0.030, tint: [0.10, 0.10, 0.105], top: 0x030508, hor: 0x121820, moon: 1.4, hemi: 0.5, stream: [0, 0, 0] },", "  { name: '山门石阶', fog: 0x0b0e13, fogD: 0.030, tint: [0.10, 0.10, 0.105], top: 0x030508, hor: 0x121820, moon: 1.4, hemi: 0.5, stream: [0, 0, 0], grade: [0.9, 1.08, [0.0, 0.002, 0.008], [1.02, 1.0, 0.98]] },");
  s = rep(s, "  { name: '黑风寨前', fog: 0x130b0a, fogD: 0.031, tint: [0.11, 0.08, 0.07], top: 0x060303, hor: 0x1e0f0c, moon: 1.1, hemi: 0.45, stream: [0, 0, 0] }", "  { name: '黑风寨前', fog: 0x130b0a, fogD: 0.031, tint: [0.11, 0.08, 0.07], top: 0x060303, hor: 0x1e0f0c, moon: 1.1, hemi: 0.45, stream: [0, 0, 0], grade: [1.02, 1.08, [0.012, 0.0, -0.004], [1.06, 0.98, 0.94]] }");
  return s;
});

// gfx.setGrade
patch('src/gfx.js', (s) => rep(s, '  setQuality(i, auto) {', "  setGrade(sat, con, tint, gain) { this.grade.sat = sat; this.grade.con = con; this.grade.tint = tint; this.grade.gain = gain; }\n  setQuality(i, auto) {"));
console.log('patched', n);
