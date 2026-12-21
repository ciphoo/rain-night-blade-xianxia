// ============================================================
// 极简 WebSocket 服务端（RFC 6455）—— 零依赖
// 为什么自己写：npm 装不了依赖（代理不通），而且这活儿本来就只有 200 行。
// 只做服务端需要的部分：握手、收发文本、ping/pong、关闭、分片重组。
// ============================================================
import crypto from 'node:crypto';
import { EventEmitter } from 'node:events';

const GUID = '258EAFA5-E914-47DA-95CA-C5AB0DC85B11';
const OP = { CONT: 0x0, TEXT: 0x1, BIN: 0x2, CLOSE: 0x8, PING: 0x9, PONG: 0xa };

function acceptKey(key) {
  return crypto.createHash('sha1').update(key + GUID).digest('base64');
}

/* 一条连接：解析帧、缓存分片、对外发事件 */
export class WSConn extends EventEmitter {
  constructor(socket) {
    super();
    this.socket = socket;
    this.buf = Buffer.alloc(0);
    this.frags = [];
    this.fragOp = 0;
    this.closed = false;
    socket.on('data', (d) => this._onData(d));
    socket.on('error', (e) => { this.emit('error', e); this._destroy(); });
    socket.on('close', () => { this.closed = true; this.emit('close'); });
  }

  _onData(chunk) {
    this.buf = this.buf.length ? Buffer.concat([this.buf, chunk]) : chunk;
    for (;;) {
      const f = this._readFrame();
      if (!f) break;
      this._handle(f);
      if (this.closed) break;
    }
  }

  // 读一帧：不够就返回 null，等下次数据
  _readFrame() {
    const b = this.buf;
    if (b.length < 2) return null;
    const fin = (b[0] & 0x80) !== 0;
    const op = b[0] & 0x0f;
    const masked = (b[1] & 0x80) !== 0;
    let len = b[1] & 0x7f;
    let off = 2;
    if (len === 126) { if (b.length < 4) return null; len = b.readUInt16BE(2); off = 4; }
    else if (len === 127) { if (b.length < 10) return null; const big = b.readBigUInt64BE(2); if (big > 8n * 1024n * 1024n) { this.close(1009, 'too big'); return null; } len = Number(big); off = 10; }
    let mask = null;
    if (masked) { if (b.length < off + 4) return null; mask = b.subarray(off, off + 4); off += 4; }
    if (b.length < off + len) return null;
    const payload = Buffer.from(b.subarray(off, off + len));
    if (mask) for (let i = 0; i < payload.length; i++) payload[i] ^= mask[i & 3];
    this.buf = b.subarray(off + len);
    return { fin, op, payload };
  }

  _handle(f) {
    switch (f.op) {
      case OP.PING: this._send(OP.PONG, f.payload); break;
      case OP.PONG: break;
      case OP.CLOSE: this.close(1000, ''); break;
      case OP.CONT:
      case OP.TEXT:
      case OP.BIN: {
        if (f.op !== OP.CONT) { this.frags = []; this.fragOp = f.op; }
        this.frags.push(f.payload);
        if (!f.fin) return;
        const full = Buffer.concat(this.frags);
        this.frags = [];
        if (this.fragOp === OP.TEXT) this.emit('message', full.toString('utf8'));
        else this.emit('binary', full);
        break;
      }
      default: break;
    }
  }

  _send(op, payload) {
    if (this.closed) return false;
    const data = Buffer.isBuffer(payload) ? payload : Buffer.from(String(payload), 'utf8');
    const len = data.length;
    let head;
    if (len < 126) { head = Buffer.alloc(2); head[1] = len; }
    else if (len < 65536) { head = Buffer.alloc(4); head[1] = 126; head.writeUInt16BE(len, 2); }
    else { head = Buffer.alloc(10); head[1] = 127; head.writeBigUInt64BE(BigInt(len), 2); }
    head[0] = 0x80 | op;
    try { this.socket.write(Buffer.concat([head, data])); return true; }
    catch (e) { this._destroy(); return false; }
  }

  send(text) { return this._send(OP.TEXT, text); }
  ping() { return this._send(OP.PING, Buffer.alloc(0)); }

  close(code = 1000, reason = '') {
    if (this.closed) return;
    const r = Buffer.from(String(reason), 'utf8');
    const p = Buffer.alloc(2 + r.length);
    p.writeUInt16BE(code, 0); r.copy(p, 2);
    this._send(OP.CLOSE, p);
    this._destroy();
  }

  _destroy() {
    if (this.closed) return;
    this.closed = true;
    try { this.socket.end(); } catch (e) {}
    try { this.socket.destroy(); } catch (e) {}
    this.emit('close');
  }
}

/* 挂到已有的 http.Server 上：ws://host:port/<path> */
export function attachWS(httpServer, path, onConnection) {
  httpServer.on('upgrade', (req, socket, head) => {
    const url = (req.url || '').split('?')[0];
    if (url !== path) { socket.destroy(); return; }
    const key = req.headers['sec-websocket-key'];
    if (!key || (req.headers.upgrade || '').toLowerCase() !== 'websocket') { socket.destroy(); return; }
    socket.setNoDelay(true);
    socket.write(
      'HTTP/1.1 101 Switching Protocols\r\n' +
      'Upgrade: websocket\r\n' +
      'Connection: Upgrade\r\n' +
      'Sec-WebSocket-Accept: ' + acceptKey(key) + '\r\n\r\n'
    );
    const conn = new WSConn(socket);
    if (head && head.length) conn._onData(head);
    onConnection(conn, req);
  });
}
