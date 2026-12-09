import fs from 'node:fs';
/* 把 Quaternius UAL1/UAL2（CC0）裁剪成游戏用的紧凑角色包：
 *  - 只保留需要的动画片段
 *  - 只保留旋转轨道 + 骨盆/根骨骼的平移轨道（丢掉恒定的缩放轨道），根骨骼去掉水平位移（根运动由玩法代码驱动）
 *  - 四元数量化成 Int16
 * 输出：assets/chars.bin（'RBC1' + 头长度 + JSON 头 + 二进制） */
const UAL1 = 'assets-src/UAL1_Standard.glb';
const UAL2 = 'assets-src/ual2/Universal Animation Library 2 [Standard]/Unreal-Godot/UAL2_Standard.glb';
const WANT = {
  [UAL1]: ['A_TPose', 'Sword_Idle', 'Idle_Loop', 'Sprint_Loop', 'Jog_Fwd_Loop', 'Walk_Loop', 'Roll', 'Sword_Attack', 'Hit_Chest', 'Hit_Head', 'Death01', 'Pistol_Aim_Neutral', 'Pistol_Shoot', 'Pistol_Reload', 'Pistol_Idle_Loop', 'Spell_Simple_Enter', 'Spell_Simple_Shoot', 'Crouch_Idle_Loop'],
  [UAL2]: ['Sword_Regular_A', 'Sword_Regular_A_Rec', 'Sword_Regular_B', 'Sword_Regular_B_Rec', 'Sword_Regular_C', 'Sword_Regular_Combo', 'Sword_Dash_RM', 'Melee_Hook', 'Melee_Hook_Rec', 'Idle_Shield_Loop', 'Shield_OneShot', 'Shield_Dash_RM', 'Idle_Shield_Break', 'Sword_Block', 'NinjaJump_Start', 'NinjaJump_Idle_Loop', 'NinjaJump_Land', 'Hit_Knockback', 'LayToIdle', 'Slide_Start', 'Slide_Loop', 'Slide_Exit', 'Consume', 'Idle_No_Loop', 'Yes', 'OverhandThrow', 'Idle_FoldArms_Loop', 'Idle_Rail_Call']
};
const CT = { 5120: [Int8Array, 1], 5121: [Uint8Array, 1], 5122: [Int16Array, 2], 5123: [Uint16Array, 2], 5125: [Uint32Array, 4], 5126: [Float32Array, 4] };
const NC = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4, MAT4: 16 };
function readGLB(p) {
  const b = fs.readFileSync(p); const jl = b.readUInt32LE(12);
  const json = JSON.parse(b.slice(20, 20 + jl).toString('utf8'));
  const bin = b.slice(20 + jl + 8, 20 + jl + 8 + b.readUInt32LE(20 + jl));
  return { json, bin };
}
function acc(g, i) {
  const a = g.json.accessors[i], bv = g.json.bufferViews[a.bufferView];
  const [T, sz] = CT[a.componentType], n = NC[a.type];
  const off = (bv.byteOffset || 0) + (a.byteOffset || 0), stride = bv.byteStride || sz * n;
  const out = new T(a.count * n);
  for (let k = 0; k < a.count; k++) for (let c = 0; c < n; c++) {
    const o = off + k * stride + c * sz;
    out[k * n + c] = T === Float32Array ? g.bin.readFloatLE(o) : T === Uint8Array ? g.bin.readUInt8(o) : T === Int8Array ? g.bin.readInt8(o) : T === Uint16Array ? g.bin.readUInt16LE(o) : T === Uint32Array ? g.bin.readUInt32LE(o) : g.bin.readInt16LE(o);
  }
  return out;
}
const chunks = [];
let blobLen = 0;
const put = (name, arr) => { const b = Buffer.from(arr.buffer, arr.byteOffset, arr.byteLength); const off = blobLen; chunks.push({ name, buf: b }); blobLen += b.length + ((4 - (b.length % 4)) % 4); return off; };
let bones = null, ibm = null, mesh = null;
const clips = [];
for (const file of [UAL1, UAL2]) {
  const g = readGLB(file), J = g.json, nodes = J.nodes, skin = J.skins[0];
  if (!bones) {
    bones = skin.joints.map((ni) => { const n = nodes[ni]; const parent = skin.joints.findIndex((x) => (nodes[x].children || []).includes(ni));
      return [n.name, parent, ...(n.translation || [0, 0, 0]), ...(n.rotation || [0, 0, 0, 1])]; });
    ibm = acc(g, skin.inverseBindMatrices); var ibmOff = put('ibm', ibm);
    const prims = J.meshes[0].primitives; let nv = 0, ni = 0;
    for (const pr of prims) { nv += J.accessors[pr.attributes.POSITION].count; ni += J.accessors[pr.indices].count; }
    const pos = new Float32Array(nv * 3), nrm = new Float32Array(nv * 3), jnt = new Uint8Array(nv * 4), wgt = new Float32Array(nv * 4), part = new Uint8Array(nv), idx = new Uint32Array(ni);
    let vo = 0, io = 0;
    for (const pr of prims) {
      const P = acc(g, pr.attributes.POSITION), N = acc(g, pr.attributes.NORMAL), Jn = acc(g, pr.attributes.JOINTS_0), W = acc(g, pr.attributes.WEIGHTS_0), I = acc(g, pr.indices);
      pos.set(P, vo * 3); nrm.set(N, vo * 3); jnt.set(Jn, vo * 4); wgt.set(W, vo * 4); part.fill(pr.material, vo, vo + P.length / 3);
      for (let k = 0; k < I.length; k++) idx[io + k] = I[k] + vo;
      vo += P.length / 3; io += I.length;
    }
    /* 权重归一化 */
    for (let k = 0; k < nv; k++) { const s = wgt[k * 4] + wgt[k * 4 + 1] + wgt[k * 4 + 2] + wgt[k * 4 + 3] || 1; for (let c = 0; c < 4; c++) wgt[k * 4 + c] /= s; }
    mesh = { nv, ni, pos: put('pos', pos), nrm: put('nrm', nrm), jnt: put('jnt', jnt), wgt: put('wgt', wgt), part: put('part', part), idx: put('idx', idx) };
  }
  const nb = skin.joints.length;
  const nodeToBone = new Map(skin.joints.map((ni, k) => [ni, k]));
  for (const name of WANT[file]) {
    const a = J.animations.find((x) => x.name === name);
    if (!a) { console.warn('missing clip', name); continue; }
    const inAcc = a.samplers[0].input, n = J.accessors[inAcc].count, times = acc(g, inAcc);
    const rot = new Float32Array(n * nb * 4), tr = new Float32Array(n * 2 * 3);
    const seenR = new Set(), seenT = new Set();
    for (const ch of a.channels) {
      const bi = nodeToBone.get(ch.target.node); if (bi === undefined) continue;
      const s = a.samplers[ch.sampler];
      if (J.accessors[s.input].count !== n) throw new Error('non-uniform keys in ' + name);
      if (ch.target.path === 'rotation') { const o = acc(g, s.output); rot.set(o, bi * 4); /* 拆成 [n][nb][4] */ }
    }
    /* 旋转轨道在文件里是按通道连续存放的，这里重排成 [帧][骨][4] */
    for (const ch of a.channels) {
      const bi = nodeToBone.get(ch.target.node); if (bi === undefined || ch.target.path !== 'rotation') continue;
      const o = acc(g, a.samplers[ch.sampler].output);
      for (let k = 0; k < n; k++) { const d = (k * nb + bi) * 4; rot[d] = o[k * 4]; rot[d + 1] = o[k * 4 + 1]; rot[d + 2] = o[k * 4 + 2]; rot[d + 3] = o[k * 4 + 3]; }
      seenR.add(bi);
    }
    for (const ch of a.channels) {
      const bi = nodeToBone.get(ch.target.node); if (bi === undefined || ch.target.path !== 'translation') continue;
      if (bi !== 0 && bi !== 1) continue;   /* 只要 root 与 pelvis */
      const o = acc(g, a.samplers[ch.sampler].output);
      for (let k = 0; k < n; k++) { const d = (k * 2 + bi) * 3; tr[d] = bi === 0 ? 0 : o[k * 3]; tr[d + 1] = o[k * 3 + 1]; tr[d + 2] = bi === 0 ? 0 : o[k * 3 + 2]; }
      seenT.add(bi);
    }
    for (let k = 0; k < n * nb; k++) if (!seenR.has(Math.floor((k % (n * nb)) / 1) % nb) && false) { /* noop */ }
    const q = new Int16Array(n * nb * 4);
    for (let k = 0; k < n * nb; k++) {
      let x = rot[k * 4], y = rot[k * 4 + 1], z = rot[k * 4 + 2], w = rot[k * 4 + 3]; const l = Math.hypot(x, y, z, w) || 1;
      q[k * 4] = Math.round(x / l * 32767); q[k * 4 + 1] = Math.round(y / l * 32767); q[k * 4 + 2] = Math.round(z / l * 32767); q[k * 4 + 3] = Math.round(w / l * 32767);
    }
    clips.push({ name, dur: times[n - 1], n, times: put('t_' + name, times), rot: put('r_' + name, q), tr: put('p_' + name, tr) });
  }
}
const blob = Buffer.concat(chunks.map((c) => { const b = c.buf; const pad = (4 - (b.length % 4)) % 4; return pad ? Buffer.concat([b, Buffer.alloc(pad)]) : b; }));
if (blob.length !== blobLen) throw new Error('blob length mismatch ' + blob.length + ' vs ' + blobLen);
console.log('chunks', chunks.length, 'last', chunks.slice(-3).map((c) => c.name + ':' + c.buf.length).join(' '), 'ibm type', ibm && ibm.constructor.name, ibm && ibm.length);
const header = { bones, nv: mesh.nv, ni: mesh.ni, pos: mesh.pos, nrm: mesh.nrm, jnt: mesh.jnt, wgt: mesh.wgt, part: mesh.part, idx: mesh.idx, ibm: ibmOff, clips };
console.log('after header: chunks', chunks.length, 'blobLen', blobLen, 'header.ibm', header.ibm, 'last', chunks[chunks.length - 1].name, chunks[chunks.length - 1].buf.length);
const hj = Buffer.from(JSON.stringify(header), 'utf8'); const hpad = (4 - (hj.length % 4)) % 4;
const out = Buffer.concat([Buffer.from('RBC1'), Buffer.from([hj.length & 255, (hj.length >> 8) & 255, (hj.length >> 16) & 255, (hj.length >> 24) & 255]), hj, Buffer.alloc(hpad, 32), blob]);
fs.writeFileSync('assets/chars.bin', out);
console.log('chars.bin', out.length, 'bytes; clips', clips.length, 'total dur', clips.reduce((s, c) => s + c.dur, 0).toFixed(1), 'verts', mesh.nv, 'tris', mesh.ni / 3);
console.log(clips.map((c) => c.name + ':' + c.dur.toFixed(2) + '/' + c.n).join(' '));
