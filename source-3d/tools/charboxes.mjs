import fs from 'node:fs';
const b = fs.readFileSync('assets/chars.bin');
const hl = b.readUInt32LE(4);
const H = JSON.parse(b.slice(8, 8 + hl).toString('utf8'));
const base = 8 + hl + ((4 - (hl % 4)) % 4);
const nv = H.nv;
const pos = new Float32Array(b.buffer.slice(b.byteOffset + base + H.pos, b.byteOffset + base + H.pos + nv * 12));
const jnt = new Uint8Array(b.buffer.slice(b.byteOffset + base + H.jnt, b.byteOffset + base + H.jnt + nv * 4));
const wgt = new Float32Array(b.buffer.slice(b.byteOffset + base + H.wgt, b.byteOffset + base + H.wgt + nv * 16));
const part = new Uint8Array(b.buffer.slice(b.byteOffset + base + H.part, b.byteOffset + base + H.part + nv));
const box = {};
for (let k = 0; k < nv; k++) {
  let bi = 0, bw = -1; for (let c = 0; c < 4; c++) if (wgt[k * 4 + c] > bw) { bw = wgt[k * 4 + c]; bi = jnt[k * 4 + c]; }
  const n = H.bones[bi][0]; const bx = box[n] || (box[n] = { mn: [1e9, 1e9, 1e9], mx: [-1e9, -1e9, -1e9], n: 0 });
  for (let c = 0; c < 3; c++) { const v = pos[k * 3 + c]; if (v < bx.mn[c]) bx.mn[c] = v; if (v > bx.mx[c]) bx.mx[c] = v; } bx.n++;
}
const f = (a) => a.map((v) => v.toFixed(3)).join(',');
for (const n of ['Head', 'neck_01', 'spine_03', 'spine_02', 'spine_01', 'pelvis', 'clavicle_r', 'upperarm_r', 'lowerarm_r', 'hand_r', 'index_01_r', 'index_03_r', 'thigh_r', 'calf_r', 'foot_r', 'ball_r']) {
  const bx = box[n]; if (bx) console.log(n.padEnd(12), 'min', f(bx.mn), 'max', f(bx.mx), 'n', bx.n); else console.log(n, 'none');
}
// 骨盆/大腿关节处（part 1）的大致高度
let py = [1e9, -1e9]; for (let k = 0; k < nv; k++) if (part[k] === 1) { const y = pos[k * 3 + 1]; if (y < py[0]) py[0] = y; if (y > py[1]) py[1] = y; }
console.log('joint part y range', f(py));
// 关键骨骼静止世界位置
const THREE_ = null;
function qmul(a, b) { return [a[3] * b[0] + a[0] * b[3] + a[1] * b[2] - a[2] * b[1], a[3] * b[1] - a[0] * b[2] + a[1] * b[3] + a[2] * b[0], a[3] * b[2] + a[0] * b[1] - a[1] * b[0] + a[2] * b[3], a[3] * b[3] - a[0] * b[0] - a[1] * b[1] - a[2] * b[2]]; }
function qrot(q, v) { const [x, y, z, w] = q; const ix = w * v[0] + y * v[2] - z * v[1], iy = w * v[1] + z * v[0] - x * v[2], iz = w * v[2] + x * v[1] - y * v[0], iw = -x * v[0] - y * v[1] - z * v[2]; return [ix * w + iw * -x + iy * -z - iz * -y, iy * w + iw * -y + iz * -x - ix * -z, iz * w + iw * -z + ix * -y - iy * -x]; }
const W = [];
for (let i = 0; i < H.bones.length; i++) { const B = H.bones[i]; const t = [B[2], B[3], B[4]], q = [B[5], B[6], B[7], B[8]]; const p = W[B[1]] ? qrot(W[B[1]].q, t).map((v, k) => v + W[B[1]].p[k]) : t.slice(); const wq = W[B[1]] ? qmul(W[B[1]].q, q) : q; W.push({ p, q: wq }); }
for (const n of ['root', 'pelvis', 'spine_01', 'spine_02', 'spine_03', 'neck_01', 'Head', 'clavicle_r', 'upperarm_r', 'lowerarm_r', 'hand_r', 'middle_01_r', 'thigh_r', 'calf_r', 'foot_r', 'ball_r']) {
  const i = H.bones.findIndex((x) => x[0] === n); console.log(n.padEnd(12), 'pos', f(W[i].p), 'q', f(W[i].q));
}
