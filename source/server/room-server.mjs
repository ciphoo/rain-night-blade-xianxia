// ============================================================
// 雨夜刀 · 联机房间服务端（零依赖 Node）
//
//   node server/room-server.mjs [--port 8787] [--host 0.0.0.0]
//
// 房间是权威的：客户端只发「意图」（往哪走 / 是不是在按斩），服务器算结果再广播快照。
// 同一个房间 = 一局合作副本：共享地图、共享敌人、共享容器，各人各的行囊。
//
// 协议（JSON over WebSocket，路径 /ws）：
//   上行  {t:'in', mx, mz, ax, az, atk, dash, ult, use, heal, search, seq}
//         {t:'start'}          房主开局
//         {t:'ping'}
//   下行  {k:'s', ...}         每 tick 的房间快照（英雄 / 敌人 / 容器 / 事件）
//         {k:'welcome', id, room, diff, open}
//         {k:'err', why}
// ============================================================
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { attachWS } from './ws.mjs';
import { Auth, SAVE_SLOT } from './auth.mjs';
import { payRoom } from './payout.mjs';
import { Room, TICK, PROTO } from '../src/sim/room.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const argv = process.argv.slice(2);
const argOf = (k, d) => { const i = argv.indexOf(k); return i >= 0 && argv[i + 1] ? argv[i + 1] : d; };

const PORT = Number(process.env.PORT || argOf('--port', 8787));
const HOST = process.env.HOST || argOf('--host', '0.0.0.0');
const DATA = path.resolve(argOf('--data', path.resolve(__dirname, '..', 'data')));
const DIST = path.resolve(__dirname, '..', 'dist');
const IDLE_MS = 90 * 1000;          // 空房间多久回收
const MAX_BODY = 4 * 1024 * 1024;   // 存档上限 4 MB

const auth = new Auth(DATA);

// ---------------- 房间表 ----------------
const rooms = new Map();

function getRoom(id, diff) {
  let r = rooms.get(id);
  if (!r) {
    r = new Room({ id, diff: diff || 'chuang', seed: (Math.random() * 0xffffffff) >>> 0 });
    rooms.set(id, r);
    log('room created', id, 'diff=' + r.diff.id, 'seed=' + r.seed);
  }
  return r;
}

function sweep() {
  const now = Date.now();
  for (const [id, r] of rooms) {
    if (r.players.size === 0 && r.state !== 'lobby') { r.state = 'over'; }
    if (r.players.size === 0 && (r._idleAt || 0) && now - r._idleAt > IDLE_MS) {
      log('room recycled', id);
      rooms.delete(id);
    }
  }
}

// ---------------- 日志 ----------------
function log(...a) {
  const t = new Date().toISOString().replace('T', ' ').slice(0, 19);
  console.log('[' + t + ']', ...a);
}

// ---------------- HTTP ----------------
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json; charset=utf-8', '.png': 'image/png', '.jpg': 'image/jpeg', '.svg': 'image/svg+xml' };
// 试玩站与联机服务端不同源，账号接口要放行跨域
const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'content-type, authorization',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
  'Access-Control-Max-Age': '600'
};

function json(res, code, obj) {
  const body = JSON.stringify(obj);
  res.writeHead(code, Object.assign({ 'Content-Type': 'application/json; charset=utf-8' }, CORS));
  res.end(body);
}
function text(res, code, str) {
  res.writeHead(code, Object.assign({ 'Content-Type': 'text/plain; charset=utf-8' }, CORS));
  res.end(str);
}
function tokenOf(req) {
  const h = req.headers['authorization'];
  if (h && /^bearer\s+/i.test(h)) return h.replace(/^bearer\s+/i, '').trim();
  const u = new URL(req.url, 'http://x');
  return u.searchParams.get('token') || '';
}
function readBody(req) {
  return new Promise((resolve) => {
    let n = 0; const chunks = [];
    req.on('data', (c) => { n += c.length; if (n > MAX_BODY) { req.destroy(); resolve(null); return; } chunks.push(c); });
    req.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
    req.on('error', () => resolve(null));
  });
}

async function api(req, res, url) {
  const p = url.pathname;
  if (p === '/api/register' || p === '/api/login') {
    const raw = await readBody(req);
    if (raw === null) return json(res, 413, { ok: false, why: '内容太大' });
    let d = {}; try { d = JSON.parse(raw || '{}'); } catch (e) { return json(res, 400, { ok: false, why: '请求格式不对' }); }
    const r = p === '/api/register' ? auth.register(d.name, d.password) : auth.login(d.name, d.password);
    if (!r.ok) return json(res, 400, r);
    log('auth', p === '/api/register' ? 'register' : 'login', r.name);
    return json(res, 200, { ok: true, name: r.name, token: r.token });
  }
  if (p === '/api/logout') {
    const ok = auth.logout(tokenOf(req));
    return json(res, 200, { ok });
  }
  if (p === '/api/me') {
    const u = auth.userOf(tokenOf(req));
    if (!u) return json(res, 401, { ok: false, why: '没登录或登录过期了' });
    return json(res, 200, { ok: true, name: u.name, created: u.created });
  }
  if (p === '/api/save') {
    const tok = tokenOf(req);
    if (!auth.userOf(tok)) return json(res, 401, { ok: false, why: '没登录或登录过期了' });
    const slot = (url.searchParams.get('slot') || 'rainblade25d.v1').slice(0, 64);
    if (req.method === 'GET') {
      const v = auth.getSave(tok, slot);
      return text(res, 200, v === null ? '' : v);
    }
    const raw = await readBody(req);
    if (raw === null) return json(res, 413, { ok: false, why: '内容太大' });
    const ok = auth.setSave(tok, slot, raw);
    return json(res, ok ? 200 : 500, { ok });
  }
  return json(res, 404, { ok: false, why: '没这个接口' });
}

const server = http.createServer((req, res) => {
  const url = new URL(req.url, 'http://x');
  if (url.pathname.startsWith('/api/')) {
    if (req.method === 'OPTIONS') { res.writeHead(204, CORS); res.end(); return; }
    api(req, res, url).catch(() => { try { json(res, 500, { ok: false, why: '服务器出错' }); } catch (e) {} });
    return;
  }
  if (url.pathname === '/health' || url.pathname === '/') {
    const body = JSON.stringify({
      ok: true, proto: PROTO, tickHz: Math.round(1 / TICK), auth: auth.stats(),
      rooms: [...rooms.values()].map((r) => ({ id: r.id, st: r.state, n: r.players.size, diff: r.diff.id }))
    });
    res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8', 'Access-Control-Allow-Origin': '*' });
    res.end(body);
    return;
  }
  // 静态：把构建好的试玩站也挂上（方便腾讯云上一台机器全包）
  let p = path.join(DIST, url.pathname === '/' ? 'index.html' : url.pathname);
  if (!p.startsWith(DIST)) { res.writeHead(403); res.end('forbidden'); return; }
  fs.readFile(p, (err, buf) => {
    if (err) { res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' }); res.end('not found'); return; }
    res.writeHead(200, { 'Content-Type': MIME[path.extname(p)] || 'application/octet-stream' });
    res.end(buf);
  });
});

// ---------------- WebSocket ----------------
attachWS(server, '/ws', (conn, req) => {
  const url = new URL(req.url, 'http://x');
  const roomId = (url.searchParams.get('room') || 'default').slice(0, 32);
  const name = (url.searchParams.get('name') || '').slice(0, 16);
  const diff = url.searchParams.get('diff') || 'chuang';
  // 登录了就把 token 带上来：结算时服务端才知道该把这局的收获记到哪个账号
  const tok = (url.searchParams.get('token') || '').slice(0, 64);
  const acct = tok ? auth.userOf(tok) : null;
  // 带上这个号自己的存档：联机角色要用玩家自己的装备和行囊里的伤药，
  // 不然联机角色永远是白板装备 + 没有药（比单机弱一大截）。
  let meta = null;
  if (acct) {
    const raw = auth.getSave(tok, SAVE_SLOT);
    if (raw) { try { const m = JSON.parse(raw); if (m && typeof m === 'object') meta = m; } catch (e) { meta = null; } }
  }

  const room = getRoom(roomId, diff);
  const pid = 'p' + Math.random().toString(36).slice(2, 9);
  const r = room.join(pid, name || pid, meta);
  if (!r.ok) {
    conn.send(JSON.stringify({ k: 'err', why: r.why }));
    conn.close(1000, r.why);
    return;
  }
  room._idleAt = 0;
  conn.playerId = pid;
  conn.room = room;
  if (!room._conns) room._conns = new Set();
  room._conns.add(conn);
  if (!room._accts) room._accts = new Map();
  if (acct) room._accts.set(pid, { token: tok, name: acct.name });
  log('join', pid, name || pid, '-> room', roomId, '(' + room.players.size + '/' + room.maxPlayers + ')', acct ? ('账号 ' + acct.name) : '');

  conn.send(JSON.stringify({ k: 'welcome', id: pid, room: roomId, diff: room.diff.id, seed: room.seed, proto: PROTO, n: room.players.size }));

  conn.on('message', (txt) => {
    let m;
    try { m = JSON.parse(txt); } catch (e) { return; }
    if (!m || typeof m !== 'object') return;
    if (m.t === 'in') room.input(pid, m);
    else if (m.t === 'start') {
      if (room.players.size === 0) return;
      // 房主 = 第一个进来的人
      if (room.order[0] !== pid) { conn.send(JSON.stringify({ k: 'err', why: '只有房主能开局' })); return; }
      if (!room.start()) conn.send(JSON.stringify({ k: 'err', why: '开不了' }));
    } else if (m.t === 'auth') {
      // 中途登录 / 登出：把账号绑到当前这个角色上（不重连，角色位置和已捡的货都不动）
      const t = String(m.token || '').slice(0, 64);
      const a = t ? auth.userOf(t) : null;
      if (a) {
        room._accts.set(pid, { token: t, name: a.name });
        conn.send(JSON.stringify({ k: 'auth', ok: true, name: a.name }));
        log('auth-bind', pid, '账号 ' + a.name);
      } else {
        room._accts.delete(pid);
        conn.send(JSON.stringify({ k: 'auth', ok: false, why: t ? '登录已失效' : '未登录' }));
      }
    } else if (m.t === 'ping') conn.send(JSON.stringify({ k: 'pong', t: Date.now() }));
  });

  conn.on('close', () => {
    if (room._conns) room._conns.delete(conn);
    if (room._accts) room._accts.delete(pid);
    room.leave(pid);
    if (room.players.size === 0) room._idleAt = Date.now();
    log('leave', pid, 'room', roomId, '(' + room.players.size + ')');
  });
});

// ---------------- 主循环 ----------------
const timer = setInterval(() => {
  for (const [id, room] of rooms) {
    if (room.state === 'raid') room.step(TICK);
    // 一局打完：服务端发奖（写进账号的云端档），再把发奖结果广播给客户端
    if (room.state === 'over' && !room._paid) {
      room._paid = true;
      const rows = payRoom(room, room._accts, auth);
      for (const r of rows) log('pay', r.name, 'saved=' + r.saved, 'items=' + r.items, 'value=' + r.value, r.why || '');
      room._ev({ k: 'paid', rows });
    }
    if (!room._conns || !room._conns.size) { room.snapshot(); continue; }   // 没人也把事件清掉，别攒着
    const msg = JSON.stringify(room.snapshot());
    for (const conn of room._conns) conn.send(msg);
  }
  sweep();
}, 1000 / (1 / TICK));

server.on('listening', () => {
  const addr = server.address();
  log('雨夜刀联机服务端已启动  ws://' + (HOST === '0.0.0.0' ? '127.0.0.1' : HOST) + ':' + addr.port + '/ws');
});

server.listen(PORT, HOST, () => {
  log('listening on', HOST + ':' + PORT, '  health: /health');
});
