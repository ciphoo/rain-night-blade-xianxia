// ============================================================
// 雨夜刀 · 账号与存档持久化（零依赖 Node）
//
//   node server/room-server.mjs --port 8787 [--data <目录>]
//
// 这一层回答两个问题：
//   1) 「用户怎么登录」→ 用户名 + 密码，服务端只存 scrypt 哈希，不存明文
//   2) 「用户状态怎么持久化」→ 局外进度（寨志 / 仓库 / 行囊 / 银两 / 升级 / 行装）
//      按账号存在服务端，客户端登录后读写走服务端，换设备 / 清缓存都还在
//
// 存储：data/accounts.json（原子写：先写 .tmp 再 rename，掉电也不会写坏）
// 密码：node:crypto 的 scrypt（随机 salt，hash 只留 32 字节派生值）
// 会话：token = 24 字节随机 hex，服务端保留映射，重启后仍然有效
// ============================================================
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { applyReward } from '../src/sim/reward.js';

const NAME_RE = /^[\w一-龥.-]{1,24}$/;
const MIN_PW = 6, MAX_PW = 64;
export const SAVE_SLOT = 'rainblade25d.v1';

export class Auth {
  constructor(dir) {
    this.dir = dir;
    this.file = path.join(dir, 'accounts.json');
    this.data = { accounts: {}, tokens: {} };
    this._load();
  }

  // ---------------- 落盘 ----------------
  _load() {
    try {
      const raw = fs.readFileSync(this.file, 'utf8');
      const d = JSON.parse(raw);
      if (d && typeof d === 'object') {
        this.data.accounts = d.accounts && typeof d.accounts === 'object' ? d.accounts : {};
        this.data.tokens = d.tokens && typeof d.tokens === 'object' ? d.tokens : {};
      }
    } catch (e) { /* 没有文件 / 读坏了就当空表，重建即可 */ }
  }
  _save() {
    try {
      fs.mkdirSync(this.dir, { recursive: true });
      const tmp = this.file + '.tmp';
      fs.writeFileSync(tmp, JSON.stringify(this.data));
      // 这个文件里存着密码哈希和会话 token：只让服务进程自己读到
      try { fs.chmodSync(tmp, 0o600); } catch (e) { /* 改不了就算了 */ }
      fs.renameSync(tmp, this.file);   // 原子替换：写一半掉电也不会把原档弄坏
      return true;
    } catch (e) { return false; }
  }

  // ---------------- 密码 ----------------
  _hash(pw, salt) {
    return crypto.scryptSync(pw, salt, 32).toString('hex');
  }
  _newSalt() { return crypto.randomBytes(16).toString('hex'); }
  _token() { return crypto.randomBytes(24).toString('hex'); }

  // ---------------- 对外接口 ----------------
  // 注册：用户名 + 密码 → token
  register(name, password) {
    name = String(name || '').trim();
    password = String(password || '');
    if (!NAME_RE.test(name)) return { ok: false, why: '用户名只能用字母数字下划线点横线或中文，1–24 个字' };
    if (password.length < MIN_PW) return { ok: false, why: '密码至少 ' + MIN_PW + ' 位' };
    if (password.length > MAX_PW) return { ok: false, why: '密码最多 ' + MAX_PW + ' 位' };
    const key = name.toLowerCase();
    if (this.data.accounts[key]) return { ok: false, why: '这个用户名已经有人用了' };
    const salt = this._newSalt();
    const acc = { name, salt, hash: this._hash(password, salt), created: Date.now(), saves: {}, pending: {} };
    this.data.accounts[key] = acc;
    const token = this._token();
    this.data.tokens[token] = key;
    if (!this._save()) return { ok: false, why: '服务器存不下来，试试换个用户名' };
    return { ok: true, name, token };
  }

  // 登录：用户名 + 密码 → token
  login(name, password) {
    name = String(name || '').trim();
    password = String(password || '');
    const key = name.toLowerCase();
    const acc = this.data.accounts[key];
    // 用户名不存在时也走一遍哈希，别让「这账号有没有」变成可测的时间差
    const salt = acc ? acc.salt : this._newSalt();
    const h = this._hash(password, salt);
    if (!acc || h !== acc.hash) return { ok: false, why: '用户名或密码不对' };
    const token = this._token();
    this.data.tokens[token] = key;
    this._save();
    return { ok: true, name: acc.name, token };
  }

  // token → 账号（无效返回 null）
  userOf(token) {
    if (!token) return null;
    const key = this.data.tokens[token];
    if (!key) return null;
    const acc = this.data.accounts[key];
    if (!acc) return null;
    return { name: acc.name, created: acc.created };
  }

  // 取存档（返回原始字符串，客户端那边本来就是 JSON.stringify(meta)）
  getSave(token, slot) {
    const u = this.userOf(token);
    if (!u) return null;
    const acc = this.data.accounts[u.name.toLowerCase()];
    const v = acc && acc.saves ? acc.saves[slot] : null;
    return typeof v === 'string' ? v : null;
  }

  // 存存档
  setSave(token, slot, raw) {
    const u = this.userOf(token);
    if (!u) return false;
    const acc = this.data.accounts[u.name.toLowerCase()];
    if (!acc) return false;
    if (!acc.saves) acc.saves = {};
    acc.saves[slot] = String(raw);
    return this._save();
  }

  // 联机结算发奖：把这一趟的奖励写进这个账号的存档（服务端权威，客户端改不出收益）
  // 账号上还没有档 → 不写（返回 null）：客户端那份本地档才是完整的，让它自己推上来，
  // 免得服务端用一份空档把人家的进度盖掉。
  addReward(token, slot, row) {
    const u = this.userOf(token);
    if (!u) return null;
    const acc = this.data.accounts[u.name.toLowerCase()];
    if (!acc) return null;
    const v = acc.saves ? acc.saves[slot] : null;
    if (typeof v !== 'string' || !v) return null;
    let m = null;
    try { m = JSON.parse(v); } catch (e) { return null; }
    if (!m || typeof m !== 'object' || Array.isArray(m)) return null;
    const sum = applyReward(m, row);
    if (!sum) return null;
    acc.saves[slot] = JSON.stringify(m);
    if (!this._save()) return null;
    return sum;
  }

  // 登出：作废这个 token（别的设备不受影响）
  logout(token) {
    if (token && this.data.tokens[token]) { delete this.data.tokens[token]; this._save(); return true; }
    return false;
  }

  // 只给运维看：账号数
  stats() { return { accounts: Object.keys(this.data.accounts).length, tokens: Object.keys(this.data.tokens).length }; }
}
