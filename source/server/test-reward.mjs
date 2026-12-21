// ============================================================
// 雨夜刀 · 联机结算发奖自测（不开浏览器）
//   node server/test-reward.mjs
// 三层：
//   1) 发奖规则本身（src/sim/reward.js，浏览器和服务端共用同一份）
//   2) Auth.addReward：把奖励写进账号的云端档
//   3) payRoom：一局打完，给每个人发奖（房间结算名单 → 账号）
//   4) 串一遍真实房间：结算名单里确实带着货
// ============================================================
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Auth } from './auth.mjs';
import { payRoom } from './payout.mjs';
import { applyReward, applyRewardToRaw } from '../src/sim/reward.js';
import { Room } from '../src/sim/room.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
let fails = 0, total = 0;
function ok(name, cond, detail) {
  total++;
  if (cond) console.log('PASS  ' + name);
  else { fails++; console.log('FAIL  ' + name + (detail !== undefined ? '  |  ' + JSON.stringify(detail) : '')); }
}
function eq(name, a, b) { ok(name, a === b, { got: a, want: b }); }

const SAVE = 'rainblade25d.v1';
const base = () => ({ v: 2, silver: 100, stash: [], bag: [], equip: { weapon: 'cleaver', armor: 'cloth', charm: [null, null] }, up: { hp: 0, atk: 0, dash: 0, trade: 0 }, bagRows: 4, st: { raids: 0, out: 0, dead: 0, kills: 0, best: 0 }, tal: [null, null, null], talSpent: 0, lim: { c: -1, sold: [] }, bld: { watch: 0, fire: 0, vault: 0, clinic: 0 }, kit: '', gov: { stealth: 0, assault: 0, mixed: 0, loot: 0, boss: 0 } });

// ---------------- 1. 发奖规则 ----------------
{
  const m = base();
  const s = applyReward(m, { value: 640, kills: 7, looted: 3, out: true, dead: false, bag: ['coin', 'silver', 'jade'] });
  eq('撤离成功：货进仓库', m.stash.join(','), 'coin,silver,jade');
  eq('撤离成功：出猎 +1', m.st.raids, 1);
  eq('撤离成功：撤出 +1', m.st.out, 1);
  eq('撤离成功：身死不动', m.st.dead, 0);
  eq('撤离成功：击杀累加', m.st.kills, 7);
  eq('撤离成功：最好一趟记上', m.st.best, 640);
  eq('撤离成功：搜过的箱子累加', m.gov.loot, 3);
  eq('摘要里的件数', s.items, 3);
}
{
  const m = base();
  applyReward(m, { value: 900, kills: 12, looted: 2, out: false, dead: true, bag: ['coin', 'jade'] });
  eq('人没了：货一件都不给', m.stash.length, 0);
  eq('人没了：出猎还是 +1', m.st.raids, 1);
  eq('人没了：身死 +1', m.st.dead, 1);
  eq('人没了：撤出不动', m.st.out, 0);
  eq('人没了：最好一趟不记（没带出去的不算）', m.st.best, 0);
  eq('人没了：击杀照样算（打到了就是打到了）', m.st.kills, 12);
  eq('人没了：搜过的箱子照样算（失败不白跑）', m.gov.loot, 2);
}
{
  const m = base();
  applyReward(m, { value: 0, kills: 0, looted: 0, out: false, dead: false, bag: [] });
  eq('中途掉线（没撤也没死）：不算撤出', m.st.out, 0);
  eq('中途掉线（没撤也没死）：不算身死', m.st.dead, 0);
  eq('中途掉线（没撤也没死）：出猎 +1', m.st.raids, 1);
}
{
  const m = base();
  m.st.best = 5000;
  applyReward(m, { value: 100, kills: 1, looted: 0, out: true, dead: false, bag: [] });
  eq('最好一趟只涨不跌', m.st.best, 5000);
}
{
  const m = { v: 2 };   // 结构不完整的档
  const s = applyReward(m, { value: 10, kills: 1, looted: 1, out: true, dead: false, bag: ['coin'] });
  ok('结构坏掉的档也能补齐再发奖', Array.isArray(m.stash) && m.stash[0] === 'coin' && m.st.raids === 1 && m.gov.loot === 1, m);
  ok('摘要有内容', s && s.items === 1, s);
}
{
  const r = applyRewardToRaw('这不是 JSON', { value: 1, out: true, bag: [] });
  eq('存档原文读不动 → 不写（宁可不发也不写坏档）', r, null);
  const r2 = applyRewardToRaw('[1,2,3]', { value: 1, out: true, bag: [] });
  eq('存档原文不是对象 → 不写', r2, null);
  const r3 = applyRewardToRaw(JSON.stringify(base()), { value: 300, kills: 2, looted: 1, out: true, dead: false, bag: ['silver'] });
  ok('存档原文是对象 → 发得出奖', r3 && r3.summary.items === 1 && JSON.parse(r3.raw).stash[0] === 'silver', r3);
}

// ---------------- 2. Auth.addReward ----------------
const DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'rainblade-pay-'));
const auth = new Auth(DIR);
{
  const reg = auth.register('发奖测试', 'pay12345');
  ok('注册成功', reg.ok && !!reg.token, reg);
  // 账号上还没有档 → 不写（免得用一份空档把人家的进度盖掉）
  const none = auth.addReward(reg.token, SAVE, { value: 100, kills: 1, looted: 0, out: true, dead: false, bag: ['coin'] });
  eq('账号上还没档 → 不发也不写', none, null);
  eq('账号上还没档 → 存档槽还是空的', auth.getSave(reg.token, SAVE), null);

  const m = base();
  m.silver = 555;
  auth.setSave(reg.token, SAVE, JSON.stringify(m));
  const sum = auth.addReward(reg.token, SAVE, { value: 640, kills: 7, looted: 3, out: true, dead: false, bag: ['coin', 'jade'] });
  ok('有档 → 发得出奖', sum && sum.items === 2 && sum.value === 640, sum);
  const after = JSON.parse(auth.getSave(reg.token, SAVE));
  eq('奖励真的写进云端档了：仓库多了两件', after.stash.join(','), 'coin,jade');
  eq('奖励真的写进云端档了：银两没被动', after.silver, 555);
  eq('奖励真的写进云端档了：出猎 +1', after.st.raids, 1);
  eq('奖励真的写进云端档了：撤出 +1', after.st.out, 1);

  // 落盘：换个进程（重新 new Auth）也还在
  const auth2 = new Auth(DIR);
  const after2 = JSON.parse(auth2.getSave(reg.token, SAVE));
  eq('发奖结果已经落盘（重启还在）', after2.stash.join(','), 'coin,jade');
}

// ---------------- 3. payRoom ----------------
{
  const reg = auth.register('房主', 'pay12345');
  auth.setSave(reg.token, SAVE, JSON.stringify(base()));
  const room = { result: { ok: true, why: 'extracted', players: [
    { id: 'p1', name: '房主', value: 640, kills: 7, looted: 3, out: true, dead: false, bag: ['coin', 'jade'] },
    { id: 'p2', name: '路人', value: 0, kills: 2, looted: 1, out: false, dead: true, bag: ['silver'] }
  ] } };
  const accts = new Map([['p1', { token: reg.token, name: '房主' }]]);
  const rows = payRoom(room, accts, auth, SAVE);
  eq('发奖名单人数对', rows.length, 2);
  ok('登录了的那位：写进账号了', rows[0].saved === true && rows[0].items === 2, rows[0]);
  ok('没登录的那位：只在本机', rows[1].saved === false && /没登录/.test(rows[1].why), rows[1]);
  eq('发奖名单里带着货（服务端没能写时，客户端要靠它把货记到本机）', rows[0].bag.join(','), 'coin,jade');
  const after = JSON.parse(auth.getSave(reg.token, SAVE));
  eq('登录那位：仓库里有货了', after.stash.join(','), 'coin,jade');
}

// ---------------- 4. 真实房间的结算名单 ----------------
{
  const room = new Room({ id: 'paytest', diff: 'chuang', seed: 12345 });
  room.join('p1', '甲', null);
  room.join('p2', '乙', null);
  room.start();
  const h1 = room.players.get('p1'), h2 = room.players.get('p2');
  h1.bag = ['coin', 'silver']; h1.value = 130; h1.kills = 5; h1.looted = 2; h1.out = true;
  h2.bag = ['jade']; h2.value = 500; h2.kills = 1; h2.looted = 1; h2.dead = true;
  room._over(true, 'extracted');
  const rows = room.result.players;
  eq('结算名单人数对', rows.length, 2);
  eq('结算名单带着货（甲）', (rows.find((r) => r.id === 'p1').bag || []).join(','), 'coin,silver');
  eq('结算名单带着货（乙）', (rows.find((r) => r.id === 'p2').bag || []).join(','), 'jade');
  eq('结算名单带着撤离标记（甲）', rows.find((r) => r.id === 'p1').out, true);
  eq('结算名单带着身死标记（乙）', rows.find((r) => r.id === 'p2').dead, true);
  // 乙没撤出去 → 不发奖
  const reg = auth.register('结算测试', 'pay12345');
  auth.setSave(reg.token, SAVE, JSON.stringify(base()));
  const accts = new Map([['p1', { token: reg.token, name: '甲' }], ['p2', { token: reg.token, name: '乙' }]]);
  const out = payRoom(room, accts, auth, SAVE);
  const after = JSON.parse(auth.getSave(reg.token, SAVE));
  eq('撤出去的甲：货进仓库', after.stash.join(','), 'coin,silver');
  eq('没撤出去的乙：货一件不给', after.stash.filter((x) => x === 'jade').length, 0);
  eq('甲乙各算一次出猎（同一个账号，两趟）', after.st.raids, 2);
  ok('发奖名单标了谁存进账号了', out[0].saved === true && out[1].saved === true, out);
}

console.log('\n' + (total - fails) + ' / ' + total + ' 通过');
process.exit(fails ? 1 : 0);
