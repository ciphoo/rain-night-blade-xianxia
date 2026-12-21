// ============================================================
// 联机客户端：连房间、发意图、收快照
// 协议见 source/server/room-server.mjs 顶部注释。
// ============================================================

export class Net {
  constructor(url) {
    this.url = url;
    this.ws = null;
    this.connected = false;
    this.id = '';
    this.onSnap = null;       // (snapshot) => void
    this.onEvent = null;      // (msg) => void
    this.onStatus = null;     // (text, kind) => void
    this.onWelcome = null;    // (msg) => void
    this.latency = 0;
    this._pingAt = 0;
  }

  connect() {
    let ws;
    try { ws = new WebSocket(this.url); }
    catch (e) { if (this.onStatus) this.onStatus('网址不对：' + this.url, 'err'); return this; }
    this.ws = ws;
    ws.onopen = () => {
      this.connected = true;
      if (this.onStatus) this.onStatus('已连上房间', 'ok');
    };
    ws.onclose = () => {
      this.connected = false;
      if (this.onStatus) this.onStatus('连接断开', 'err');
    };
    ws.onerror = () => { if (this.onStatus) this.onStatus('连接出错', 'err'); };
    ws.onmessage = (ev) => {
      let m;
      try { m = JSON.parse(ev.data); } catch (e) { return; }
      if (!m || !m.k) return;
      if (m.k === 's') { if (this.onSnap) this.onSnap(m); return; }
      if (m.k === 'welcome') { this.id = m.id; if (this.onWelcome) this.onWelcome(m); return; }
      if (m.k === 'err') { if (this.onStatus) this.onStatus(m.why || '出错了', 'err'); return; }
      if (m.k === 'pong') { this.latency = Math.round((Date.now() - this._pingAt) / 2); return; }
      if (this.onEvent) this.onEvent(m);
    };
    return this;
  }

  send(o) {
    if (!this.ws || this.ws.readyState !== 1) return false;
    try { this.ws.send(JSON.stringify(o)); return true; } catch (e) { return false; }
  }

  ping() {
    this._pingAt = Date.now();
    this.send({ t: 'ping' });
  }

  close() { try { this.ws && this.ws.close(); } catch (e) { /* 关就关了 */ } }
}
