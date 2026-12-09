import fs from 'node:fs';
import { CharLib } from '../src/chars.js';
const b = fs.readFileSync('assets/chars.bin');
const ab = b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength);
const lib = new CharLib(ab);
console.log('ibm type', lib.ibm.constructor.name, 'len', lib.ibm.length, 'v', lib.ibm[0], lib.ibm[1], lib.ibm[15], 'H.ibm', lib.H.ibm, 'base', lib.base, 'ab', ab.byteLength);
console.log('clip0 rot', lib.clips.A_TPose.rot.length, lib.clips.A_TPose.rot[0], lib.clips.A_TPose.rot[3], 'tr', lib.clips.A_TPose.tr.length, lib.clips.A_TPose.tr[3], lib.clips.A_TPose.tr[4]);
