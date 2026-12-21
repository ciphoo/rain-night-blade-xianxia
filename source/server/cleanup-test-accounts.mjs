// 清理测试账号（只删名字匹配测试用前缀的），并把数据文件权限收紧到 600。
//   node server/cleanup-test-accounts.mjs [--data <目录>]
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const argv = process.argv.slice(2);
const i = argv.indexOf('--data');
const DIR = i >= 0 && argv[i + 1] ? path.resolve(argv[i + 1]) : path.resolve(__dirname, '..', 'data');
const FILE = path.join(DIR, 'accounts.json');

// 测试时用过这些名字，留着不好看，也占地方
const TEST_PREFIX = ['试玩', '上线自检'];

if (!fs.existsSync(FILE)) { console.log('no accounts file: ' + FILE); process.exit(0); }
const d = JSON.parse(fs.readFileSync(FILE, 'utf8'));
const before = Object.keys(d.accounts || {}).length;
const gone = [];
for (const key of Object.keys(d.accounts || {})) {
  const nm = (d.accounts[key].name || key);
  if (TEST_PREFIX.some((p) => nm.indexOf(p) === 0)) {
    delete d.accounts[key];
    gone.push(nm);
    for (const tk of Object.keys(d.tokens || {})) if (d.tokens[tk] === key) delete d.tokens[tk];
  }
}
fs.writeFileSync(FILE, JSON.stringify(d));
try { fs.chmodSync(FILE, 0o600); } catch (e) { /* 改不了就算了 */ }
console.log('removed ' + gone.length + ' test account(s): ' + (gone.join(', ') || '-'));
console.log('left ' + Object.keys(d.accounts).length + ' / ' + before);
console.log('mode ' + (fs.statSync(FILE).mode & 0o777).toString(8));
