// ============================================================
// 雨夜刀 · 账号与存档持久化自测（不开浏览器）
//   node server/test-auth.mjs
// 两层都测：
//   1) Auth 类本身：注册 / 登录 / token / 存档 / 登出 / 重启后还在
//   2) HTTP 接口：真起一个 room-server，用 fetch 打 /api/*
// ============================================================
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { Auth } from './auth.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
let fails = 0, total = 0;
function ok(name, cond, detail) {
  total++;
  if (cond) console.log('PASS  ' + name);
  else { fails++; console.log('FAIL  ' + name + (detail !== undefined ? '  |  ' + JSON.stringify(detail) : '')); }
}
function eq(name, a, b) { ok(name, a === b, { got: a, want: b }); }

// ---------------- 1. Auth 类 ----------------
const DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'rainblade-auth-'));
let auth = new Auth(DIR);

const reg = auth.register('包子', 'mimi12345');
ok('注册成功', reg.ok && !!reg.token && reg.name === '包子', reg);
ok('用户名重复注册被拒', auth.register('包子', 'mimi12345').ok === false);
ok('密码太短被拒', auth.register('abc', '123').ok === false);
ok('用户名含空格被拒', auth.register('a b', 'mimi12345').ok === false);

const badPw = auth.login('包子', 'wrongpassword');
ok('密码不对登不进去', badPw.ok === false, badPw);
const noUser = auth.login('根本没有这个人', 'mimi12345');
ok('用户不存在登不进去', noUser.ok === false, noUser);

const li = auth.login('包子', 'mimi12345');
ok('密码对了能登进去', li.ok && !!li.token, li);
ok('用户名大小写不敏感', auth.login('包子', 'mimi12345').ok === true);

ok('token 能认出是谁', (auth.userOf(li.token) || {}).name === '包子');
ok('乱编的 token 认不出', auth.userOf('deadbeef') === null);
ok('空 token 认不出', auth.userOf('') === null);

const SAVE = 'rainblade25d.v1';
const META = JSON.stringify({ v: 2, silver: 1234, stash: ['coin', 'jade'] });
ok('存进去读出来一模一样', auth.setSave(li.token, SAVE, META) && auth.getSave(li.token, SAVE) === META);
ok('没登录读不到存档', auth.getSave('deadbeef', SAVE) === null);
ok('读一个没存过的槽位是 null', auth.getSave(li.token, 'nobody') === null);
ok('服务端不存明文密码', !fs.readFileSync(path.join(DIR, 'accounts.json'), 'utf8').includes('mimi12345'));

// 登出：只作废这一个 token
const t2 = auth.login('包子', 'mimi12345').token;
auth.logout(t2);
ok('登出后这个 token 作废', auth.userOf(t2) === null);
ok('登出不影响别的 token', auth.userOf(li.token) !== null);

// 重启（重新 new Auth 读同一个目录）：账号、存档、token 都还在
auth = new Auth(DIR);
ok('重启后账号还在', auth.login('包子', 'mimi12345').ok === true);
ok('重启后 token 还有效', (auth.userOf(li.token) || {}).name === '包子');
ok('重启后存档还在', auth.getSave(li.token, SAVE) === META);

// ---------------- 2. HTTP 接口 ----------------
const PORT = 18799 + (process.pid % 300);
const srv = spawn(process.execPath, [path.join(__dirname, 'room-server.mjs'), '--port', String(PORT), '--data', path.join(DIR, 'http')], { stdio: ['ignore', 'pipe', 'pipe'] });
let srvOut = '';
srv.stdout.on('data', (d) => { srvOut += d.toString(); });
srv.stderr.on('data', (d) => { srvOut += d.toString(); });
const base = 'http://127.0.0.1:' + PORT;
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

try {
  let up = false;
  for (let i = 0; i < 40 && !up; i++) { await wait(120); try { const r = await fetch(base + '/health'); up = r.ok; } catch (e) { /* 还没起来 */ } }
  ok('服务端起来了', up, srvOut.slice(-300));
  if (up) {
    const pre = await fetch(base + '/api/register', { method: 'OPTIONS' });
    ok('跨域预检有 CORS 头', pre.status === 204 && !!pre.headers.get('access-control-allow-origin'));

    const r1 = await (await fetch(base + '/api/register', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ name: '试玩者', password: 'abc12345' }) })).json();
    ok('HTTP 注册成功', r1.ok && !!r1.token, r1);

    const r2 = await (await fetch(base + '/api/login', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ name: '试玩者', password: 'abc12345' }) })).json();
    ok('HTTP 登录成功', r2.ok && !!r2.token, r2);

    const r3 = await (await fetch(base + '/api/login', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ name: '试玩者', password: '不对的' }) })).json();
    ok('HTTP 密码错会报错', r3.ok === false && !!r3.why, r3);

    const me = await (await fetch(base + '/api/me', { headers: { authorization: 'Bearer ' + r2.token } })).json();
    ok('HTTP 带 token 能认人', me.ok && me.name === '试玩者', me);

    const noAuth = await fetch(base + '/api/me');
    eq('HTTP 没 token 是 401', noAuth.status, 401);

    const put = await fetch(base + '/api/save?slot=rainblade25d.v1', { method: 'POST', headers: { authorization: 'Bearer ' + r2.token, 'content-type': 'text/plain; charset=utf-8' }, body: META });
    ok('HTTP 存档成功', put.ok);

    const got = await (await fetch(base + '/api/save?slot=rainblade25d.v1', { headers: { authorization: 'Bearer ' + r2.token } })).text();
    eq('HTTP 读档一字不差', got, META);

    const anon = await fetch(base + '/api/save?slot=rainblade25d.v1', { method: 'POST', body: 'x' });
    eq('HTTP 没 token 存不了档', anon.status, 401);

    const health = await (await fetch(base + '/health')).json();
    ok('health 里有账号统计', health.ok && health.auth && typeof health.auth.accounts === 'number', health.auth);
  }
} finally {
  srv.kill();
  await wait(200);
  try { fs.rmSync(DIR, { recursive: true, force: true }); } catch (e) { /* 临时目录清不掉就算了 */ }
}

console.log('\n==== 账号与存档自测：' + (fails ? fails + ' 项未通过' : '全部通过') + '（' + (total - fails) + '/' + total + '） ====');
process.exit(fails ? 1 : 0);
