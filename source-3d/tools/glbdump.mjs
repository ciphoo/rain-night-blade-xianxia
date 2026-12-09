import fs from 'node:fs';
const p = process.argv[2];
const b = fs.readFileSync(p);
const jl = b.readUInt32LE(12);
const json = JSON.parse(b.slice(20, 20 + jl).toString('utf8'));
const bin = b.slice(20 + jl + 8, 20 + jl + 8 + b.readUInt32LE(20 + jl));
const nodes = json.nodes;
const show = (i, d) => { const n = nodes[i]; console.log(' '.repeat(d * 2) + n.name + (n.mesh != null ? ' [mesh]' : '') + (n.skin != null ? ' [skin]' : '') + (n.translation ? ' t=' + n.translation.map(v => v.toFixed(3)).join(',') : '') + (n.rotation ? ' r=' + n.rotation.map(v => v.toFixed(3)).join(',') : '') + (n.scale ? ' s=' + n.scale.map(v => v.toFixed(3)).join(',') : '') + (n.matrix ? ' M' : '')); if (d < 3) for (const c of n.children || []) show(c, d + 1); };
for (const r of json.scenes[0].nodes) show(r, 0);
const skin = json.skins[0];
console.log('skin skeleton', skin.skeleton, nodes[skin.skeleton] && nodes[skin.skeleton].name, 'joints', skin.joints.length, 'ibm', skin.inverseBindMatrices);
const n0 = nodes[skin.joints[0]], n1 = nodes[skin.joints[1]], n2 = nodes[skin.joints[2]];
console.log('root', JSON.stringify(n0), 'pelvis', JSON.stringify(n1), 'spine1', JSON.stringify(n2));
const a0 = json.animations[0];
console.log('anim0', a0.name, 'ch', a0.channels.length, 'samplers', a0.samplers.length);
const s0 = a0.samplers[0];
const tin = json.accessors[s0.input];
console.log('sampler0 interp', s0.interpolation, 'input', JSON.stringify(tin), 'output', JSON.stringify(json.accessors[s0.output]));
let interps = {}; for (const a of json.animations) for (const s of a.samplers) interps[s.interpolation] = (interps[s.interpolation] || 0) + 1;
console.log('interps', interps);
const paths = {}; for (const a of json.animations) for (const c of a.channels) paths[c.target.path] = (paths[c.target.path] || 0) + 1;
console.log('paths', paths);
// 时间轴间隔统计
for (const name of ['Sword_Regular_A', 'Walk_Loop', 'Death01', 'Sword_Dash_RM']) {
  const a = json.animations.find(x => x.name === name); if (!a) continue;
  const s = a.samplers[0]; const t = json.accessors[s.input];
  console.log(name, 'keys', t.count, 'min', t.min, 'max', t.max, 'bufView', JSON.stringify(json.bufferViews[t.bufferView]).slice(0, 120));
}
// 网格包围盒
for (const m of json.meshes) for (const pr of m.primitives) { const a = json.accessors[pr.attributes.POSITION]; console.log('prim mat', pr.material, 'verts', a.count, 'min', a.min, 'max', a.max, 'joints', JSON.stringify(json.accessors[pr.attributes.JOINTS_0]).slice(0, 140)); }
// 找 root 骨在动画里的平移范围
const rootIdx = skin.joints[0];
for (const name of ['Sword_Dash_RM', 'Roll_RM', 'Shield_Dash_RM', 'Sword_Regular_C', 'NinjaJump_Start']) {
  const a = json.animations.find(x => x.name === name); if (!a) continue;
  const ch = a.channels.find(c => c.target.node === rootIdx && c.target.path === 'translation'); if (!ch) { console.log(name, 'no root translation'); continue; }
  const o = json.accessors[a.samplers[ch.sampler].output];
  const bv = json.bufferViews[o.bufferView]; const off = (bv.byteOffset || 0) + (o.byteOffset || 0);
  let mn = [1e9, 1e9, 1e9], mx = [-1e9, -1e9, -1e9];
  for (let k = 0; k < o.count; k++) for (let c = 0; c < 3; c++) { const v = bin.readFloatLE(off + (k * 3 + c) * 4); mn[c] = Math.min(mn[c], v); mx[c] = Math.max(mx[c], v); }
  console.log(name, 'root T min', mn.map(v => v.toFixed(2)).join(','), 'max', mx.map(v => v.toFixed(2)).join(','));
}
