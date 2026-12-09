import fs from 'node:fs';
const p = process.argv[2];
const b = fs.readFileSync(p);
const magic = b.readUInt32LE(0);
const len = b.readUInt32LE(12);
const json = JSON.parse(b.slice(20, 20 + len).toString('utf8'));
console.log('asset', JSON.stringify(json.asset));
console.log('meshes', (json.meshes||[]).length, 'skins', (json.skins||[]).length, 'nodes', (json.nodes||[]).length, 'anims', (json.animations||[]).length, 'materials', (json.materials||[]).length, 'images', (json.images||[]).length, 'textures', (json.textures||[]).length);
for (const m of json.meshes||[]) {
  const prims = m.primitives.map(pr => ({ attrs: Object.keys(pr.attributes).join(','), verts: json.accessors[pr.attributes.POSITION].count, idx: pr.indices!=null ? json.accessors[pr.indices].count : 0, mat: pr.material }));
  console.log(' mesh', m.name, JSON.stringify(prims));
}
for (const s of json.skins||[]) console.log(' skin', s.name, 'joints', s.joints.length, s.joints.slice(0,6).map(j => json.nodes[j].name).join(','));
if (json.materials) for (const m of json.materials) console.log(' mat', m.name, JSON.stringify(m.pbrMetallicRoughness||{}).slice(0,200), m.alphaMode||'');
if (json.images) for (const im of json.images) console.log(' img', im.name, im.mimeType, im.uri ? im.uri.slice(0,60) : ('bv' + im.bufferView));
const acc = json.accessors;
for (const a of json.animations||[]) {
  let dur = 0;
  for (const s of a.samplers) { const m = acc[s.input].max; if (m && m[0] > dur) dur = m[0]; }
  console.log(' anim', a.name, 'ch', a.channels.length, 'dur', dur.toFixed(2));
}
console.log('rootNodes', json.scenes[0].nodes.map(i => json.nodes[i].name + (json.nodes[i].mesh!=null?'[mesh]':'') + (json.nodes[i].skin!=null?'[skin]':'')).join(' | '));
