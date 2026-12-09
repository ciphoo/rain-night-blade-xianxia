import { build } from 'esbuild';
import fs from 'node:fs';
import path from 'node:path';

const res = await build({ entryPoints: ['src/main.js'], bundle: true, minify: !process.argv.includes('--dev'), format: 'iife', write: false, target: 'es2020', legalComments: 'none', logLevel: 'warning' });
const js = res.outputFiles[0].text;
const assets = {};
const adir = 'assets';
if (fs.existsSync(adir)) {
  for (const f of fs.readdirSync(adir)) {
    const m = /^([a-z0-9_-]+)\.(mp3|jpg|jpeg|png|webp|bin)$/i.exec(f);
    if (!m) continue;
    const mime = m[2] === 'mp3' ? 'audio/mpeg' : (m[2] === 'jpg' || m[2] === 'jpeg') ? 'image/jpeg' : (m[2] === 'png' ? 'image/png' : (m[2] === 'webp' ? 'image/webp' : 'application/octet-stream'));
    assets[m[1]] = 'data:' + mime + ';base64,' + fs.readFileSync(path.join(adir, f)).toString('base64');
  }
}
let html = fs.readFileSync('src/index.template.html', 'utf8');
html = html.replace('<!--__ASSETS__-->', () => 'window.__ASSETS=' + JSON.stringify(assets));
html = html.replace('<!--__BUNDLE__-->', () => js);
if (html.indexOf('window.__ASSETS=') < 0 || html.indexOf('__BUNDLE__') >= 0) throw new Error('template placeholders missing');
fs.mkdirSync('dist', { recursive: true });
fs.writeFileSync('dist/index.html', html);
console.log('built dist/index.html', (html.length / 1024).toFixed(0) + ' KB', 'js', (js.length / 1024).toFixed(0) + ' KB', 'assets', Object.keys(assets).join(','));
