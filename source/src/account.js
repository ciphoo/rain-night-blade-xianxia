// ============================================================
// 雨夜刀 · 账号（登录 / 注册 / 局外进度持久化）
//
// 「用户怎么登录」：标题页右上角一个「账号」按钮 → 用户名 + 密码。
//   · 不登录照常玩，存档仍然在浏览器本地（和现在一样，不打断老玩家）
//   · 登录之后，局外进度（寨志 / 仓库 / 行囊 / 银两 / 升级 / 行装）跟着账号走：
//     换设备、清缓存、重装浏览器都还在
//
// 为什么 sim 层一行都不用改：
//   sim/storage.js 本来就是可注入后端（get / set / remove，同步接口）。
//   登录之后注入一个「内存缓存 + 后台同步」的后端：
//     get → 内存缓存（同步，游戏逻辑完全不用等网络）
//     set → 写内存缓存 + 排队异步 POST 回服务端
//   于是背包、结算、升级那些代码根本不知道网络存在。
//
// 服务端接口（腾讯云上的联机服务端，同时挂静态站）：
//   POST /api/register {name,password} → {ok,name,token}
//   POST /api/login    {name,password} → {ok,name,token}
//   POST /api/logout                    → {ok}
//   GET  /api/me                        → {ok,name,created}
//   GET  /api/save?slot=xxx             → 存档原文
//   POST /api/save?slot=xxx             ← 存档原文
// ============================================================
import { setStorage, stGet } from './sim/storage.js';

const TOK_KEY = 'rainblade25d.token';
const NAME_KEY = 'rainblade25d.acctname';
const SAVE_KEY = 'rainblade25d.v1';

export class Account {
  constructor() {
    this.token = '';
    this.name = '';
    this.base = '';
    this.user = null;          // { name, created }
    this.attached = false;      // 远程存储后端就位了吗（attach 完成才算）
    this.cache = new Map();    // 远程存档的内存副本
    this.queue = new Map();    // 待同步：slot -> raw
    this.syncing = false;
    this.onchange = null;      // 登录状态变了就回调（UI 刷新用）
    // 上次登录的凭证：token + 用户名，从 localStorage 读回来，下次打开页面自动续上
    // （以前这里只是读了一下就把结果丢了 → 自动登录从来没生效过，每次都得重新输密码）
    this.token = this._tryLs(TOK_KEY) || '';
    this.name = this._tryLs(NAME_KEY) || '';
  }

  // ---------------- 小工具 ----------------
  _tryLs(k) { try { return localStorage.getItem(k); } catch (e) { return null; } }
  _setLs(k, v) { try { localStorage.setItem(k, v); } catch (e) { /* 存不了就算了 */ } }
  _delLs(k) { try { localStorage.removeItem(k); } catch (e) { /* 存不了就算了 */ } }
  get logged() { return !!(this.token && this.user); }
  get status() { return this.logged ? ('已登录：' + this.user.name) : '未登录（进度存在这台设备上）'; }

  // ---------------- 服务端地址 ----------------
  // 优先级：地址栏 ?api= > 同源 /ws-endpoint.json 里的 api 字段 > 同主机
  async apiBase() {
    if (this.base) return this.base;
    const q = new URLSearchParams(location.search);
    const u = q.get('api');
    if (u) { this.base = u.replace(/\/$/, ''); return this.base; }
    try {
      const ctl = new AbortController();
      const timer = setTimeout(() => ctl.abort(), 4000);
      const r = await fetch(location.origin + '/ws-endpoint.json', { cache: 'no-store', signal: ctl.signal });
      clearTimeout(timer);
      const j = await r.json();
      if (j && typeof j.api === 'string' && j.api) { this.base = j.api.replace(/\/$/, ''); return this.base; }
    } catch (e) { /* 取不到就退到同主机 */ }
    this.base = location.origin.replace(/\/$/, '');
    return this.base;
  }

  async _call(path, method, body, auth) {
    const base = await this.apiBase();
    const h = {};
    if (auth && this.token) h['authorization'] = 'Bearer ' + this.token;
    if (body !== undefined && body !== null) h['content-type'] = 'application/json; charset=utf-8';
    const r = await fetch(base + path, { method: method || 'GET', headers: h, body: body === undefined || body === null ? undefined : JSON.stringify(body) });
    let d = null;
    try { d = await r.json(); } catch (e) { d = null; }
    if (!r.ok) return { ok: false, why: (d && d.why) ? d.why : ('服务器没答应（' + r.status + '）') };
    return d || { ok: true };
  }

  // ---------------- 注册 / 登录 / 登出 ----------------
  async register(name, password) {
    const r = await this._call('/api/register', 'POST', { name: name, password: password });
    if (!r.ok) return r;
    await this._afterAuth(r);
    return { ok: true, name: r.name };
  }
  async login(name, password) {
    const r = await this._call('/api/login', 'POST', { name: name, password: password });
    if (!r.ok) return r;
    await this._afterAuth(r);
    return { ok: true, name: r.name };
  }
  async logout() {
    if (this.token) { try { await this._call('/api/logout', 'POST', {}, true); } catch (e) { /* 忽略 */ } }
    this.token = ''; this.user = null; this.name = ''; this.attached = false;
    this._delLs(TOK_KEY); this._delLs(NAME_KEY);
    this.cache.clear(); this.queue.clear();
    setStorage(null);                 // 退回 localStorage
    if (this.onchange) this.onchange();
  }

  // 登录成功：记 token、拉服务端存档、注入远程存储后端
  async _afterAuth(r) {
    this.token = r.token;
    this.name = r.name;
    this._setLs(TOK_KEY, this.token);
    this._setLs(NAME_KEY, this.name);
    const me = await this._call('/api/me', 'GET', null, true);
    this.user = me && me.ok ? { name: me.name, created: me.created } : { name: this.name, created: 0 };
    await this.attach();
    if (this.onchange) this.onchange();
  }

  // 打开页面时自动续上上次的登录
  async init() {
    if (!this.token || !this.name) return null;
    const me = await this._call('/api/me', 'GET', null, true);
    if (!me || !me.ok) { this._delLs(TOK_KEY); this._delLs(NAME_KEY); this.token = ''; this.name = ''; return null; }
    this.user = { name: me.name, created: me.created };
    await this.attach();
    return this.user;
  }

  // ---------------- 远程存储后端 ----------------
  // 把 sim/storage.js 切到「内存缓存 + 后台同步」。
  // 服务端有档就用服务端的；服务端没档就把本地那档迁上去（第一次登录不丢老进度）。
  async attach() {
    const local = stGet(SAVE_KEY);              // 注入前读到的还是 localStorage
    let remote = null;
    try {
      const base = await this.apiBase();
      const ctl = new AbortController();
      const timer = setTimeout(() => ctl.abort(), 8000);
      const r = await fetch(base + '/api/save?slot=' + encodeURIComponent(SAVE_KEY), { headers: { 'authorization': 'Bearer ' + this.token }, signal: ctl.signal });
      clearTimeout(timer);
      if (r.ok) { const t = await r.text(); if (t) remote = t; }
    } catch (e) { /* 取不到就当服务端没档 */ }

    this.cache.clear();
    if (remote) this.cache.set(SAVE_KEY, remote);
    else if (local) this.cache.set(SAVE_KEY, local);
    else this.cache.set(SAVE_KEY, null);

    const self = this;
    setStorage({
      get: (k) => (self.cache.has(k) ? self.cache.get(k) : null),
      set: (k, v) => { self.cache.set(k, v); self._push(k, v); return true; },
      remove: (k) => { self.cache.delete(k); self.queue.set(k, ''); self._sync(); }
    });

    // 服务端没档、本地有档 → 把本地这档推上去
    if (!remote && local) this._push(SAVE_KEY, local);
    // 服务端有档且本地也有 → 以服务端为准，本地那份留着（登出后还能回到这台设备的老档）
    else if (remote && local && remote !== local) { /* 服务端优先 */ }
    this.attached = true;      // 远程后端就位：之后的每一次写档都走云端
    if (this.onchange) this.onchange();
  }

  // 排队同步（去重：同一个 slot 只留最新的一份）
  _push(k, v) {
    if (!this.token) return;
    this.queue.set(k, typeof v === 'string' ? v : String(v));
    this._sync();
  }
  _sync() {
    if (this.syncing || !this.queue.size || !this.token) return;
    this.syncing = true;
    const k = this.queue.keys().next().value;
    const v = this.queue.get(k);
    this.queue.delete(k);
    const base = this.base || '';      // base 是字符串（apiBase 里已经解析好了），不是 Promise
    fetch(base + '/api/save?slot=' + encodeURIComponent(k), {
      method: 'POST',
      headers: { 'authorization': 'Bearer ' + this.token, 'content-type': 'text/plain; charset=utf-8' },
      body: v
    }).then((r) => {
      if (!r.ok) throw new Error('save ' + r.status);
    }).catch(() => {
      this.queue.set(k, v);          // 没同步上就留着，等下一轮重试
      if (this.onchange) this.onchange();
    }).then(() => {
      this.syncing = false;
      if (this.queue.size) setTimeout(() => this._sync(), 1500);
      else if (this.onchange) this.onchange();
    });
  }

  // 联机结算之后调用：把最新的一版立刻推上去（不等后台队列）
  flush() { return new Promise((res) => { if (!this.queue.size) return res(false); this._sync(); setTimeout(res, 600); }); }

  // 联机结算之后调用：服务端把这一局的收获写进云端档了 → 重新拉一次，以服务端为准
  // （只读，不推送；拉回来直接进内存缓存，之后客户端再写档就带着这份收获）
  async refresh() {
    if (!this.token) return null;
    try {
      const base = await this.apiBase();
      const ctl = new AbortController();
      const timer = setTimeout(() => ctl.abort(), 8000);
      const r = await fetch(base + '/api/save?slot=' + encodeURIComponent(SAVE_KEY), { headers: { 'authorization': 'Bearer ' + this.token }, signal: ctl.signal });
      clearTimeout(timer);
      if (!r.ok) return null;
      const t = await r.text();
      if (!t) return null;
      this.cache.set(SAVE_KEY, t);
      if (this.onchange) this.onchange();
      return t;
    } catch (e) { return null; }
  }
}
