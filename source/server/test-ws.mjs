// ============================================================
// 端到端：起真服务端 → 两个客户端连进去 → 开局 → 互相看见 → 撤离
//   node server/test-ws.mjs
// ============================================================
import { spawn } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
let fails = 0;
const ok = (name, cond, detail) => {
  if (!cond) fails++;
  console.log((cond ? 'PASS  ' : 'FAIL  ') + name + (detail !== undefined ? '  |  ' + JSON.stringify(detail) : ''));
};
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const PORT = 18787;
const proc = spawn(process.execPath, [path.join(__dirname, 'room-server.mjs'), '--port', String(PORT)], { stdio: ['ignore', 'pipe', 'pipe'] });
proc.stdout.on('data', (d) => process.stdout.write('  [srv] ' + d));
proc.stderr.on('data', (d) => process.stdout.write('  [srv!] ' + d));

const cleanup = () => { try { proc.kill(); } catch (e) {} };
process.on('exit', cleanup);

// 等服务端起来
let health = null;
for (let i = 0; i < 40; i++) {
  try {
    const r = await fetch('http://127.0.0.1:' + PORT + '/health');
    health = await r.json();
    break;
  } catch (e) { await sleep(150); }
}
ok('服务端 /health 有响应', !!health, health && health.ok);
ok('健康检查里带协议号', health && health.proto === 1, health && health.proto);

function connect(name) {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket('ws://127.0.0.1:' + PORT + '/ws?room=e2e&name=' + encodeURIComponent(name));
    const st = { ws, name, snaps: [], welcome: null, err: null };
    const timer = setTimeout(() => reject(new Error('welcome timeout ' + name)), 8000);
    ws.onopen = () => {};
    ws.onerror = (e) => { clearTimeout(timer); reject(new Error('ws error ' + name)); };
    ws.onmessage = (ev) => {
      const m = JSON.parse(ev.data);
      if (m.k === 'welcome') { st.welcome = m; clearTimeout(timer); resolve(st); }
      else if (m.k === 'err') st.err = m;
      else if (m.k === 's') st.snaps.push(m);
    };
  });
}

const A = await connect('阿刀');
const B = await connect('白剑');
ok('A 连上了', !!A.welcome, A.welcome && A.welcome.id);
ok('B 连上了', !!B.welcome, B.welcome && B.welcome.id);
ok('两个客户端拿到不同 id', A.welcome.id !== B.welcome.id);

// 等快照
for (let i = 0; i < 40 && (A.snaps.length < 2 || B.snaps.length < 2); i++) await sleep(100);
ok('A 收到快照', A.snaps.length > 0, A.snaps.length);
ok('B 收到快照', B.snaps.length > 0, B.snaps.length);
const lobby = A.snaps[0];
ok('快照里有 2 个英雄', lobby && lobby.h.length === 2, lobby && lobby.h.length);
ok('快照里有状态字段', lobby && lobby.st === 'lobby', lobby && lobby.st);

// 房主开局
A.ws.send(JSON.stringify({ t: 'start' }));
await sleep(300);
const started = A.snaps.find((s) => s.st === 'raid');
ok('开局后进入 raid', !!started, started && started.st);
ok('raid 快照里有敌人', started && started.e.length > 20, started && started.e.length);
ok('raid 快照里有两个英雄', started && started.h.length === 2, started && started.h.length);

// 客户端 A 动一下，B 应该能看见 A 的位置变化
const before = A.snaps[A.snaps.length - 1].h.find((h) => h.id === A.welcome.id);
for (let i = 0; i < 30; i++) {
  A.ws.send(JSON.stringify({ t: 'in', mx: 1, mz: 0, ax: 1, az: 0, atk: false, seq: i }));
  await sleep(33);
}
await sleep(300);
const after = B.snaps[B.snaps.length - 1].h.find((h) => h.id === A.welcome.id);
ok('B 看到 A 动了', after && before && (Math.abs(after.x - before.x) > 0.4 || Math.abs(after.z - before.z) > 0.4), before && { x: before.x, z: before.z } && after && { x: after.x, z: after.z });

// 客户端 A 砍人：B 应该收到 hit 事件
let hitEv = null;
for (let i = 0; i < 60 && !hitEv; i++) {
  A.ws.send(JSON.stringify({ t: 'in', mx: 0, mz: 0, ax: 1, az: 0, atk: true, atkPress: 1, seq: 100 + i }));
  await sleep(33);
  for (const s of B.snaps) { const h = s.ev && s.ev.find((e) => e.k === 'hit' || e.k === 'atk'); if (h) { hitEv = h; break; } }
}
ok('B 收到了 A 的战斗事件', !!hitEv, hitEv && hitEv.k);

// 断开
A.ws.close(); B.ws.close();
await sleep(300);
const h2 = await (await fetch('http://127.0.0.1:' + PORT + '/health')).json();
ok('两人退出后房间里没人了', h2.rooms.every((r) => r.n === 0), h2.rooms);

console.log('\n==== WebSocket 端到端：' + (fails ? fails + ' 项未通过' : '全部通过') + ' ====');
cleanup();
process.exit(fails ? 1 : 0);
