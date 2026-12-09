import fs from 'node:fs';
import * as THREE from 'three';
import { CharLib } from '../src/chars.js';
const b = fs.readFileSync('assets/chars.bin');
const ab = b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength);
const lib = new CharLib(ab);
const clips = process.argv.slice(2);
const v = new THREE.Vector3(), h = new THREE.Vector3();
const f = (p) => '(' + p.x.toFixed(2) + ',' + p.y.toFixed(2) + ',' + p.z.toFixed(2) + ')';
for (const name of clips) {
  const clip = lib.clips[name]; if (!clip) { console.log(name, 'MISSING'); continue; }
  const c = lib.make('hero');
  const s = c.anim.base; s.clip = clip; s.k = 1; s.loop = false;
  const N = Math.round(clip.dur * 60), hr = [], hl = [], py = [], hy = [];
  for (let i = 0; i <= N; i++) {
    s.t = i / 60; s.k = 1; c.anim._step(s, 0); c.anim.apply(); c.group.updateMatrixWorld(true);
    hr.push(c.bones[lib.index.hand_r].getWorldPosition(new THREE.Vector3()));
    hl.push(c.bones[lib.index.hand_l].getWorldPosition(new THREE.Vector3()));
    py.push(c.bones[lib.index.pelvis].getWorldPosition(new THREE.Vector3()).y);
    hy.push(c.bones[lib.index.Head].getWorldPosition(new THREE.Vector3()).y);
  }
  let sp = 0, si = 0;
  for (let i = 1; i <= N; i++) { const d = hr[i].distanceTo(hr[i - 1]) * 60; if (d > sp) { sp = d; si = i; } }
  console.log(name.padEnd(20), 'dur', clip.dur.toFixed(2), 'handR peak', (si / 60).toFixed(2), sp.toFixed(1), 'pelvisY', py[0].toFixed(2) + '→' + py[N].toFixed(2), 'maxPelvis', Math.max(...py).toFixed(2), 'headEnd', hy[N].toFixed(2));
  let line = '   R ';
  for (let i = 0; i <= N; i += 6) line += (i / 60).toFixed(1) + ':' + f(hr[i]) + ' ';
  console.log(line);
  line = '   L ';
  for (let i = 0; i <= N; i += 6) line += (i / 60).toFixed(1) + ':' + f(hl[i]) + ' ';
  console.log(line);
}
