import * as THREE from 'three';
import { CharLib } from '../src/chars.js';
const W = 1600, H = 900;
const r = new THREE.WebGLRenderer({ canvas: document.getElementById('c'), antialias: true, preserveDrawingBuffer: true });
r.setSize(W, H, false); document.getElementById('c').width = W; document.getElementById('c').height = H;
r.toneMapping = THREE.ACESFilmicToneMapping; r.toneMappingExposure = 1.15;
const q = new URLSearchParams(location.search);
const dark = q.get('dark') === '1';
const scene = new THREE.Scene(); scene.background = new THREE.Color(dark ? 0x070b12 : 0x30343a);
if (dark) { scene.add(new THREE.HemisphereLight(0x4a6a8c, 0x0a0e12, 0.6)); const m = new THREE.DirectionalLight(0x9fc0ff, 1.6); m.position.set(-3, 6, -5); scene.add(m); const k = new THREE.PointLight(0xffb060, 30, 12); k.position.set(2, 2, 3); scene.add(k); }
else { scene.add(new THREE.HemisphereLight(0xdfe8ff, 0x30302a, 1.5)); const dl = new THREE.DirectionalLight(0xffffff, 2.2); dl.position.set(3, 6, 5); scene.add(dl); const dl2 = new THREE.DirectionalLight(0x88aaff, 1.1); dl2.position.set(-4, 3, -5); scene.add(dl2); }
(async () => {
const buf = await (await fetch('/assets/chars.bin')).arrayBuffer();
const lib = new CharLib(buf);
const cells = (q.get('cells') || 'hero:Sword_Idle:0.5:34').split(',');
const cols = +(q.get('cols') || Math.min(cells.length, 4)), rows = Math.ceil(cells.length / cols);
const cw = W / cols, ch = H / rows; r.setScissorTest(true); r.autoClear = false; r.setClearColor(dark ? 0x070b12 : 0x30343a); r.clear();
const cam = new THREE.PerspectiveCamera(28, cw / ch, 0.1, 100);
window.__errs = [];
for (let i = 0; i < cells.length; i++) {
  const [kind, clip, tm, view, zoom] = cells[i].split(':');
  const c = lib.make(kind);
  scene.add(c.group);
  const over = q.get('over');
  c.anim.play(clip, { start: +tm, loop: false });
  if (over) { const [oc, ot] = over.split('@'); c.anim.over(oc, { start: +ot, loop: false, fade: 0.01 }); }
  for (let k = 0; k < 40; k++) c.update(0, k === 39 ? 0 : 1 / 60);
  const col = i % cols, row = Math.floor(i / cols), vp = new THREE.Vector4(col * cw, H - (row + 1) * ch, cw, ch);
  r.setViewport(vp); r.setScissor(vp);
  const d = 5.6 / (+zoom || 1), ty = kind === 'boss' ? 1.35 : 1.0;
  if (view === 'front') cam.position.set(0, 1.3, d);
  else if (view === 'back') cam.position.set(0, 1.9, -d);
  else if (view === 'side') cam.position.set(d, 1.3, 0);
  else if (view === 'top') cam.position.set(0, d * 0.9, d * 0.5);
  else cam.position.set(d * 0.62, 2.0, d * 0.72);
  cam.aspect = cw / ch; cam.updateProjectionMatrix(); cam.lookAt(0, ty, 0);
  r.clearDepth(); r.render(scene, cam);
  scene.remove(c.group);
}
window.__done = true;
window.__data = document.getElementById('c').toDataURL('image/jpeg', 0.9);
})();
