import fs from 'node:fs';
import * as THREE from 'three';
import { CharLib } from '../src/chars.js';
const b = fs.readFileSync('assets/chars.bin');
const ab = b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength);
const lib = new CharLib(ab);
const clips = process.argv.slice(2);
const v = new THREE.Vector3(), v0 = new THREE.Vector3(), h = new THREE.Vector3();
for (const name of clips) {
  const clip = lib.clips[name]; if (!clip) { console.log(name, 'MISSING'); continue; }
  const c = lib.make('hero');
  const s = c.anim.base; s.clip = clip; s.k = 1; s.loop = false;
  const N = Math.round(clip.dur * 60), sp = [], tp = [], hy = [];
  for (let i = 0; i <= N; i++) {
    s.t = i / 60; s.k = 1; c.anim._step(s, 0); c.anim.apply(); c.group.updateMatrixWorld(true);
    c.tip(v); tp.push(v.clone()); c.bones[lib.index.Head].getWorldPosition(h); hy.push(h.y);
  }
  for (let i = 1; i <= N; i++) sp.push(tp[i].distanceTo(tp[i - 1]) * 60);
  // 找速度峰
  const peaks = [];
  for (let i = 2; i < sp.length - 2; i++) if (sp[i] > 3 && sp[i] >= sp[i - 1] && sp[i] >= sp[i + 1] && sp[i] > sp[i - 2] && sp[i] > sp[i + 2]) peaks.push([sp[i], (i + 1) / 60, i + 1]);
  peaks.sort((a, b2) => b2[0] - a[0]);
  const f = (p) => '(' + p.x.toFixed(2) + ',' + p.y.toFixed(2) + ',' + p.z.toFixed(2) + ')';
  console.log(name.padEnd(20), 'dur', clip.dur.toFixed(2), 'headY', hy[0].toFixed(2) + '→' + hy[N].toFixed(2), 'tip0', f(tp[0]), 'tipEnd', f(tp[N]));
  for (const p of peaks.slice(0, 3)) console.log('   peak t=' + p[1].toFixed(2) + ' speed=' + p[0].toFixed(1) + ' tip=' + f(tp[p[2]]) + ' reach=' + Math.hypot(tp[p[2]].x, tp[p[2]].z).toFixed(2));
  // 每 0.1s 打印一次刀尖位置
  let line = '   ';
  for (let i = 0; i <= N; i += 6) line += (i / 60).toFixed(1) + ':' + f(tp[i]) + ' ';
  console.log(line);
}
