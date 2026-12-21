// ============================================================
// 构建到指定路径：把产物写到你给的文件名，而不是 source/dist/index.html
//
// 用途：改完代码想先在真浏览器里验一遍，但正式的 dist 正被别的回归脚本用着，
//       这时候就用它另出一份到临时目录，验完再重建正式的 dist。
//       （联机改动与出刀口径改动都是这么验的。）
//
// 用法：node source/_build_alt.mjs <输出绝对路径>
// ============================================================
import { build } from 'esbuild';
import fs from 'node:fs';
import path from 'node:path';

const out = process.argv[2];
if (!out) { console.error('need output path'); process.exit(2); }

const res = await build({ entryPoints: ['src/main.js'], bundle: true, minify: true, format: 'iife', write: false, target: 'es2020', legalComments: 'none', logLevel: 'warning' });
const js = res.outputFiles[0].text;
const assets = {};
const adir = 'assets';
if (fs.existsSync(adir)) {
  for (const f of fs.readdirSync(adir)) {
    const m = /^([a-z0-9_-]+)\.(mp3|jpg|jpeg|png|webp|bin)$/i.exec(f);
    if (!m) continue;
    const mime = m[2] === 'mp3' ? 'audio/mpeg' : (m[2] === 'jpg' || m[2] === 'jpeg') ? 'image/jpeg' : m[2] === 'png' ? 'image/png' : m[2] === 'webp' ? 'image/webp' : 'application/octet-stream';
    assets[m[1]] = 'data:' + mime + ';base64,' + fs.readFileSync(path.join(adir, f)).toString('base64');
  }
}
let html = fs.readFileSync('src/index.template.html', 'utf8');
html = html.replace('<!--__ASSETS__-->', () => 'window.__ASSETS=' + JSON.stringify(assets));
html = html.replace('<!--__BUNDLE__-->', () => js);
if (html.indexOf('window.__ASSETS=') < 0 || html.indexOf('__BUNDLE__') >= 0) throw new Error('template placeholders missing');
fs.writeFileSync(out, html);
console.log('built', out, (html.length / 1024).toFixed(0) + ' KB');
