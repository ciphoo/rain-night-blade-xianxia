// ============================================================
// 联机副本（客户端）
//
// 服务端说了算，客户端只做三件事：把输入意图发出去、把快照画出来、把事件演出来。
// 渲染层完全复用单机的：地图网格 / 角色模型 / 特效 / 音效 / 等轴相机。
// ============================================================
import * as THREE from 'three';
import { Actor } from './actors.js';
import { Net } from './net.js';
import { genLayout } from './sim/layout.js';
import { RIGHT, FWD } from './sim/iso.js';
import { EK, ALARM_NAME } from './sim/combat.js';
import { S, SF } from './theme/strings.js';
import { loadMeta, saveMeta } from './sim/items.js';
import { applyReward } from './sim/reward.js';

const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
/* 名字是玩家自己起的，塞进 innerHTML 前先洗一遍 */
const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

export class MP {
  constructor(gfx, world, fx, ui, audio, lib, cam, opt = {}) {
    this.gfx = gfx; this.world = world; this.fx = fx; this.ui = ui; this.audio = audio; this.lib = lib; this.cam = cam;
    this.ui.mp = this;            // 告诉界面层现在走联机：触摸摇杆 / 虚拟按键 / 键鼠都要认联机这一套
    this.opt = opt;
    this.room = opt.room || 'rain';
    this.name = opt.name || ('客' + Math.floor(Math.random() * 900 + 100));
    this.base = opt.url || '';
    this.url = '';
    this.account = opt.account || null;   // 账号：登录了才带 token，结算才知道记到谁名下
    this.onSave = opt.onSave || null;     // 存档变了：让外面刷新一下界面
    this._boundToken = '';                // 已经告诉服务端的账号 token（中途登录时补发）

    this.actors = new Map();     // id -> { a, kind, x, z, yaw, tx, tz, tyaw, st, hp, mx, dead, t }
    this.local = null;           // 本地英雄的影子
    this.me = '';
    this.snap = null;
    this.dt = 0;
    this.focus = new THREE.Vector3(0, 0, 31.5);
    this.atkPress = 0;
    this.prevAtk = false;
    this.sendAcc = 0;
    this.pingAcc = 0;
    this.started = false;
    this.openId = 'east';
    this.seed = 0;
    this.status = '连接中…';
    this.statusKind = '';
    this.result = null;
    this._v = new THREE.Vector3();
    this._hitFlash = new Map();
    this._settled = false;     // 一局的结算只记一次（'paid' 事件可能重复到达）

    this.net = new Net('');
    this.net.onStatus = (t, k) => {
      this.status = t; this.statusKind = k || '';
      // 连不上多半是服务端地址过期（隧道域名会变）：给一句能照着做的提示，别让人干等
      if (k === 'err' && !this.opt.url) this.status += '（服务端地址可能已过期，把最新链接发给同伴）';
      this._hud();
      if (k === 'ok') this._syncAuth(true);
    };
    this.net.onWelcome = (m) => { this.me = m.id; this.seed = m.seed; this._hud(); };
    this.net.onSnap = (s) => this._onSnap(s);
    this.net.onEvent = (m) => this._play(m);

    // 单机的标题 / 营帐界面在联机模式下让位
    for (const id of ['title', 'camp', 'result']) {
      const el = document.getElementById(id);
      if (el) el.classList.add('hide');
    }
    // 账号面板在联机模式下换成「不遮 HUD」的贴底布局（单机标题页那套不受影响）
    const acctBox = document.getElementById('acctBox');
    if (acctBox) acctBox.classList.add('mp');
    if (this.account) {
      const prev = this.account.onchange;
      this.account.onchange = () => { if (prev) prev(); this._acctHud(); this._syncAuth(); };
    }
    this._buildHud();
    this._bindKeys();
    this.ui._syncInputMode();   // 联机：触屏设备同时把虚拟按键 / 横屏判定接上（开局后才显示按键）
    this.ui._orient();
    this._boot();      // 放最后：_boot 里要刷 HUD，得等 HUD 建好
  }

  // ---------------- 服务端地址 ----------------
  // 优先级：地址栏 ?ws= > 同源根目录的 ws-endpoint.json > 同主机 8787（服务端自己托管游戏页的部署）
  // 为什么要同源取：线上试玩站和联机服务不是一台机，隧道域名会变；
  // 把地址放在站点根目录一个小文件里，改一次就够，不用每次换域名都重发链接。
  async _boot() {
    let base = this.base;
    if (!base) {
      this.status = '找服务端地址…'; this._hud();
      base = await this._discover();
    }
    // 账号：等它自动续上（最多 2.5 秒）。续上了就把账号名当昵称、把 token 带给服务端，
    // 结算时服务端才知道该把这局的收获记到哪个账号名下。
    const acct = this.account;
    if (acct) {
      if (acct.ready) { try { await Promise.race([acct.ready, new Promise((r) => setTimeout(r, 2500))]); } catch (e) { /* 连不上就当没登录 */ } }
      if (!this.name && acct.name) this.name = acct.name;
      this._acctHud();
    }
    if (!base) base = (location.protocol === 'https:' ? 'wss://' : 'ws://') + location.hostname + ':8787/ws';
    this.base = base;
    this.url = base + (base.indexOf('?') >= 0 ? '&' : '?') + 'room=' + encodeURIComponent(this.room) + '&name=' + encodeURIComponent(this.name);
    // 登录了就把账号 token 带上：结算时服务端才知道该把这局的收获记到哪个账号
    if (acct && acct.token) this.url += '&token=' + encodeURIComponent(acct.token);
    this._boundToken = (acct && acct.token) || '';
    this.net.url = this.url;
    this.status = '连接中…'; this._hud();
    this.net.connect();
  }

  async _discover() {
    try {
      const ctl = new AbortController();
      const timer = setTimeout(() => ctl.abort(), 4000);
      const r = await fetch(location.origin + '/ws-endpoint.json', { cache: 'no-store', signal: ctl.signal });
      clearTimeout(timer);
      if (!r.ok) return '';
      const j = JSON.parse(await r.text());
      return (j && typeof j.ws === 'string' && j.ws) ? j.ws : '';
    } catch (e) { return ''; }
  }

  // ---------------- 界面 ----------------
  _buildHud() {
    const st = document.createElement('style');
    st.textContent = `#mpHud{position:fixed;left:10px;top:10px;z-index:9000;pointer-events:none;font:13px/1.5 system-ui,"PingFang SC","Microsoft YaHei",sans-serif;color:#e8e2d6;background:linear-gradient(180deg,rgba(24,29,39,.9),rgba(8,11,16,.94));border:1px solid rgba(190,160,100,.5);border-radius:8px;padding:10px 12px;min-width:190px;backdrop-filter:blur(4px);box-shadow:inset 0 1px 0 rgba(198,214,240,.07),inset 0 0 30px rgba(0,0,0,.75),0 6px 22px rgba(0,0,0,.55)}
#mpHud b{color:#9fd8c0;font-weight:600}
#mpHud .row{display:flex;justify-content:space-between;gap:14px}
#mpHud .dim{color:#9a948a}
#mpHud .err{color:#ff9d8a}
#mpHud .ok{color:#8fe0b0}
#mpHud .p{margin-top:4px;padding-top:4px;border-top:1px solid rgba(190,160,100,.28)}
#mpHud button{margin-top:8px;width:100%;padding:6px 8px;background:linear-gradient(180deg,rgba(38,45,58,.95),rgba(16,20,28,.96));color:#f0e8d4;border:0;border-radius:6px;font-size:13px;cursor:pointer;pointer-events:auto;box-shadow:inset 0 0 0 1px rgba(190,160,100,.45),inset 0 1px 0 rgba(198,214,240,.08)}
#mpHud button:disabled{background:#33383a;color:#7d8280;cursor:default;box-shadow:none}
#mpHud button#mpAcct{background:rgba(232,201,138,.08);box-shadow:inset 0 0 0 1px rgba(232,201,138,.45);color:#e8c98a;font-size:12px;letter-spacing:.06em}
#mpHud button#mpAcct:hover{background:rgba(232,201,138,.16)}
#mpToast{position:fixed;left:50%;top:14%;transform:translateX(-50%);z-index:9001;font:15px/1.4 system-ui,"PingFang SC",sans-serif;color:#f0e6d2;background:rgba(18,20,22,.8);padding:8px 16px;border-radius:6px;pointer-events:none;opacity:0;transition:opacity .25s}
#mpToast.show{opacity:1}`;
    document.head.appendChild(st);
    const el = document.createElement('div');
    el.id = 'mpHud';
    el.innerHTML = `<div class="row"><span>联机副本</span><span id="mpSt" class="dim">连接中…</span></div>
<button id="mpAcct">账号：未登录 · 点此登录</button>
<div class="row"><span class="dim">房号</span><b id="mpRoom">${this.room}</b></div>
<div class="row"><span class="dim">延迟</span><span id="mpPing">—</span></div>
<div id="mpPlayers" class="p"></div>
<div id="mpSelf" class="p"></div>
<div id="mpWorld" class="p"></div>
<div id="mpPay" class="p"></div>
<button id="mpStart">开始副本</button>`;
    document.body.appendChild(el);
    this.hud = el;
    this.toast = document.createElement('div');
    this.toast.id = 'mpToast';
    document.body.appendChild(this.toast);
    el.querySelector('#mpStart').onclick = () => { this.net.send({ t: 'start' }); this._say('已请求开局'); };
    const ab = el.querySelector('#mpAcct');
    if (ab) ab.onclick = () => { if (this.ui.acctOpen) this.ui.acctOpen(); };
    this._acctHud();
  }

  _acctHud() {
    const b = this.hud && this.hud.querySelector('#mpAcct');
    if (!b) return;
    const a = this.account;
    b.textContent = a && a.logged ? SF('t.mpAccount', null, a.user && a.user.name ? a.user.name : a.name) : S('t.mpAccountOff');
  }

  // 账号绑定：已连上房间之后才登录（或登出）时，把 token 通过现有连接补发给服务端，
  // 让服务端把账号绑到当前这个角色上。不重连——重连会把角色送回出生点、丢掉登录前捡的货。
  _syncAuth(force) {
    const acct = this.account;
    const tok = (acct && acct.token) || '';
    const changed = tok !== this._boundToken;
    if (!force && !changed) return;
    if (!tok && !this._boundToken) return;
    this._boundToken = tok;
    if (this.net && this.net.connected) this.net.send({ t: 'auth', token: tok });
    // 中途登录且账号云档还不存在时，用本机这份把云档建起来，结算时服务端才能直接写入
    if (changed && tok && acct && acct.attached) { try { saveMeta(loadMeta()); } catch (e) { /* 推不上去就等结算兜底 */ } }
    this._acctHud();
  }

  _say(t) {
    this.toast.textContent = t;
    this.toast.classList.add('show');
    clearTimeout(this._sayT);
    this._sayT = setTimeout(() => this.toast.classList.remove('show'), 1600);
  }

  _hud() {
    if (!this.hud) return;
    const st = this.hud.querySelector('#mpSt');
    st.textContent = this.status;
    st.className = this.statusKind === 'err' ? 'err' : this.statusKind === 'ok' ? 'ok' : 'dim';
    this.hud.querySelector('#mpRoom').textContent = this.room;
    this.hud.querySelector('#mpPing').textContent = this.net.latency ? this.net.latency + ' ms' : '—';
  }

  _bindKeys() {
    window.addEventListener('keydown', (e) => {
      if (e.target && /input|textarea/i.test(e.target.tagName)) return;
      if (e.code === 'Enter') { this.net.send({ t: 'start' }); this._say('已请求开局'); }
    });
  }

  // ---------------- 快照 ----------------
  _onSnap(s) {
    this.snap = s;
    if (!this.started && s.st === 'raid') {
      this.started = true;
      // 已经开打了就把「开始副本」收起来
      const btn = this.hud && this.hud.querySelector('#mpStart');
      if (btn) btn.style.display = 'none';
      // 地图布局跟服务器对齐（种子一致 → 布局逐格一致）
      if (s.sd !== undefined && (s.sd !== this.seed || s.op !== this.openId)) this.applyLayout(s.sd, s.op);
      if (this.ui._syncInputMode) this.ui._syncInputMode();   // 开局了才把手机虚拟按键亮出来
    }
    // 敌人
    for (const e of s.e) {
      let a = this.actors.get(e.id);
      if (!a) {
        if (e.dd) continue;   // 已经死了又没见过的就别建了
        const ac = new Actor(this.lib, e.k);
        this.gfx.scene.add(ac.P);
        a = { a: ac, kind: e.k, x: e.x, z: e.z, yaw: e.yaw, tx: e.x, tz: e.z, tyaw: e.yaw, st: e.st, hp: e.hp, mx: e.mx, dead: false, fade: 1, baseScale: ac.P.scale.clone() };
        this.actors.set(e.id, a);
        ac.play(EK[e.k] ? EK[e.k].idle : 'Sword_Idle', { fade: 0, restart: true });
      }
      a.tx = e.x; a.tz = e.z; a.tyaw = e.yaw;
      a.hp = e.hp; a.mx = e.mx; a.al = e.al;
      if (e.dd && !a.dead) { a.dead = true; a.deadT = 0; a.a.play('Death01', { loop: false, fade: 0.05 }); }
      else if (!a.dead) a.st = e.st;
    }
    // 英雄
    this.heroes = s.h;
    for (const h of s.h) {
      let a = this.actors.get(h.id);
      if (!a) {
        const ac = new Actor(this.lib, 'hero');
        this.gfx.scene.add(ac.P);
        a = { a: ac, kind: 'hero', x: h.x, z: h.z, yaw: h.yaw, tx: h.x, tz: h.z, tyaw: h.yaw, st: h.st, hp: h.hp, mx: h.maxHp, dead: false, hero: true };
        this.actors.set(h.id, a);
      }
      a.tx = h.x; a.tz = h.z; a.tyaw = h.yaw;
      a.hp = h.hp; a.mx = h.maxHp; a.st = h.st; a.down = h.down; a.out = h.out; a.name = h.name;
      a.qi = h.qi; a.value = h.value; a.kills = h.kills; a.bag = h.bag;
      if (h.id === this.me) this.local = a;
    }
    // 容器：开过的换成打开的网格
    if (s.c && this.world.containers) {
      for (let i = 0; i < this.world.containers.length && i < s.c.length; i++) {
        const c = this.world.containers[i];
        if (s.c[i] === '1' && !c.done) { c.done = true; this.world.openContainer(c); }
      }
    }
    // 事件
    for (const ev of (s.ev || [])) this._play(ev);
    this.result = s.r || null;
    this._hudWorld(s);
  }

  _hudWorld(s) {
    const me = this.local;
    const w = this.hud.querySelector('#mpWorld');
    if (!w) return;
    // 身边 2.1 米内有没开的容器 → 面板提示「可搜刮」，手机上的「搜」键同时亮起（和服务端 _search 同一个范围）
    let near = false;
    if (me && this.world.containers) for (const c of this.world.containers) { if (!c.done && Math.hypot(c.x - me.x, c.z - me.z) < 2.1) { near = true; break; } }
    if (me) {
      const bs = document.getElementById('bSearch'); if (bs) bs.classList.toggle('on', near);
      const bu = document.getElementById('bUlt'); if (bu) bu.classList.toggle('ready', (me.qi || 0) >= 100);
    }
    const al = S('alarm.' + s.al, ALARM_NAME[s.al]) || '风平浪静';
    const ex = s.ex ? (S('t.mpExOpen') + '：' + s.ex) : (SF('t.mpExWait', null, Math.max(0, Math.ceil(60 - s.exT))));
    w.innerHTML = `<div class="row"><span class="dim">警戒</span><span>${al}</span></div>
<div class="row"><span class="dim">撤离</span><span>${ex}</span></div>
<div class="row"><span class="dim">附近</span><span>${near ? S('t.mpSearchable') : '—'}</span></div>`;
    const p = this.hud.querySelector('#mpPlayers');
    if (p && this.heroes) {
      p.innerHTML = this.heroes.map((h) => `<div class="row"><span>${esc(h.name)}${h.id === this.me ? '（你）' : ''}</span><span>${Math.max(0, h.hp)}/${h.maxHp}${h.down ? ' 倒地' : ''}${h.out ? ' 已撤' : ''}</span></div>`).join('');
    }
    const sf = this.hud.querySelector('#mpSelf');
    if (sf && me) {
      sf.innerHTML = `<div class="row"><span class="dim">气血</span><span>${Math.max(0, Math.round(me.hp))}/${me.mx}</span></div>
<div class="row"><span class="dim">内劲</span><span>${Math.round(me.qi || 0)}</span></div>
<div class="row"><span class="dim">货值</span><span>${me.value || 0}</span></div>
<div class="row"><span class="dim">击杀</span><span>${me.kills || 0}</span></div>`;
    }
  }

  // ---------------- 事件演出 ----------------
  _play(ev) {
    const A = this.audio;
    switch (ev.k) {
      case 'hit': {
        const a = this.actors.get(ev.id);
        const x = ev.x !== undefined ? ev.x : (a ? a.x : 0), z = ev.z !== undefined ? ev.z : (a ? a.z : 0);
        this.fx.burst(x, 1.0, z, ev.crit ? 6 : 3, ev.crit ? [1, 0.85, 0.4] : [0.8, 0.2, 0.2], 1.6, 0.3, 0.12, 8);
        A.sfx('hit', ev.crit ? 3 : 1);
        if (a) a.a.setFlash(0.25);
        break;
      }
      case 'kill': {
        A.sfx('hit', 3);
        this.fx.burst(ev.x, 1.0, ev.z, 8, [0.75, 0.15, 0.15], 2.0, 0.5, 0.2, 12);
        break;
      }
      case 'backstab': A.sfx('perfect'); break;
      case 'perfect': A.sfx('ready'); break;
      case 'dash': A.sfx('dash'); break;
      case 'ult': A.sfx('ult'); this.gfx.whiteFlash = 0.25; break;
      case 'loot': A.sfx('pickup'); this.ui.float(S('t.mpLoot'), 0, 2.4, 0, 'loot r1'); break;
      case 'alarm': { const lv = ALARM_NAME.indexOf(ev.name); this.ui.banner(S('t.alarm') + (lv >= 0 ? S('alarm.' + lv, ev.name) : (ev.name || ''))); A.sfx('drum'); break; }
      case 'exOpen': this.ui.banner(S('t.mpExOpen')); A.sfx('drum'); break;
      case 'wave': this.ui.banner(S('t.mpWave')); A.sfx('drum'); break;
      case 'down': A.sfx('hurt'); this.ui.banner(S('t.mpDown')); break;
      case 'die': A.sfx('dead'); this.ui.banner(S('t.mpYouDown')); break;
      case 'revive': A.sfx('pickup'); this.ui.banner(S('t.mpRevive')); break;
      case 'out': A.sfx('clear'); this.ui.banner(S('t.mpOutOk')); break;
      case 'over': A.sfx(ev.ok ? 'clear' : 'dead'); this.ui.banner(ev.ok ? S('t.mpAllOut') : S('t.mpFail')); break;
      case 'paid': this._settle(ev.rows || []); break;
      default: break;
    }
  }

  // ---------------- 结算写回存档 ----------------
  /* 一局打完，服务端发奖（rows 里每人一份：带了几件货、货值、杀了几个人、写没写进账号）。
     · 服务端写进云端档了 → 重新拉一次档，以服务端为准（本地那份会被替换掉）
     · 服务端没能写（没登录 / 账号上还没档）→ 写本机这份（登录了的话，后端会把它推上去） */
  async _settle(rows) {
    if (this._settled || !rows || !rows.length) return;
    const me = rows.find((r) => r.id === this.me);
    if (!me) return;
    this._settled = true;
    this._hudPay(rows);
    const acct = this.account;
    if (me.saved) {
      if (acct) { const t = await acct.refresh(); if (t && this.onSave) this.onSave(); }
      this._say('结算：带出 ' + (me.items || 0) + ' 件 · ¥' + (me.value || 0) + '（已记进账号）');
      return;
    }
    const m = loadMeta();
    const sum = applyReward(m, me);
    saveMeta(m);
    if (this.onSave) this.onSave();
    this._say('结算：带出 ' + (sum ? sum.items : 0) + ' 件 · ¥' + (me.value || 0) + (acct && acct.logged ? '（先存在本机）' : '（未登录，存在本机）'));
  }

  _hudPay(rows) {
    const el = this.hud && this.hud.querySelector('#mpPay');
    if (!el) return;
    el.innerHTML = '<div class="row"><span class="dim">结算</span><span></span></div>' + rows.map((r) =>
      `<div class="row"><span>${esc(r.name)}${r.id === this.me ? '（你）' : ''}</span><span>${r.out ? '撤离' : '没撤出去'} · ${r.items || 0} 件 · ¥${r.value || 0}${r.saved ? ' · 已入账号' : ' · 只在本机'}</span></div>`).join('');
  }

  // ---------------- 每帧 ----------------
  update(dt, rdt) {
    this.dt = dt;
    const I = this.ui.input;
    I.frame(rdt);
    // 输入：方向换算成世界方向（和单机版 moveWorld 同一套）
    const il = Math.hypot(I.ix, I.iy);
    let wx = 0, wz = 0;
    if (il > 0.001) { const x = I.ix, y = I.iy; wx = RIGHT.x * x + FWD.x * y; wz = RIGHT.z * x + FWD.z * y; }
    // 瞄准：鼠标指着哪儿就朝哪儿砍
    let ax = 0, az = 0;
    if (I.mouse.down && this.local) {
      const cam = this.gfx.camera, v = this._v;
      v.set(I.mouse.x / this.gfx.w * 2 - 1, -(I.mouse.y / this.gfx.h) * 2 + 1, 0.5).unproject(cam);
      const dx = v.x - cam.position.x, dy = v.y - cam.position.y, dz = v.z - cam.position.z;
      if (dy < -1e-4) {
        const t = -cam.position.y / dy;
        const px = cam.position.x + dx * t, pz = cam.position.z + dz * t;
        const l = Math.hypot(px - this.local.x, pz - this.local.z) || 1;
        ax = (px - this.local.x) / l; az = (pz - this.local.z) / l;
      }
    }
    // 「斩」按下用计数器传（服务端按次数收）；atkPressed 兜住手机上的极短轻点（按下和抬起落在同一帧里）
    const held = !!I.atk;
    if ((held && !this.prevAtk) || I.atkPressed) this.atkPress++;
    I.atkPressed = false;
    this.prevAtk = held;
    // 一次性动作
    const dash = I.dash ? 1 : 0, ult = I.ult ? 1 : 0, search = I.search ? 1 : 0, heal = I.heal ? 1 : 0, use = I.use ? 1 : 0;
    I.dash = I.ult = I.search = I.heal = I.use = false;
    // 20Hz 发一次意图就够了
    this.sendAcc += rdt;
    if (this.sendAcc >= 0.05) {
      this.sendAcc = 0;
      this.net.send({
        t: 'in', mx: wx, mz: wz, ax: ax, az: az,
        atk: held, atkPress: this.atkPress,
        dash: dash, ult: ult, search: search, heal: heal, use: use,
        seq: this._seq = (this._seq || 0) + 1
      });
      this.atkPress = 0;
    }
    this.pingAcc += rdt;
    if (this.pingAcc > 3) { this.pingAcc = 0; this.net.ping(); this._hud(); }

    // 插值：把 Actor 挪向服务端给的最新位置
    const k = 1 - Math.exp(-14 * rdt);
    for (const a of this.actors.values()) {
      if (a.dead) {
        a.deadT = (a.deadT || 0) + rdt;
        a.a.x = a.x; a.a.z = a.z;
        if (a.deadT > 2.2) {
          a.fade -= rdt * 1.6;
          if (a.fade <= 0) { this.gfx.scene.remove(a.a.P); this.actors.delete(a.id); continue; }
          a.a.P.scale.copy(a.baseScale).multiplyScalar(a.fade);
        }
        a.a.update(dt, rdt);
        continue;
      }
      a.x += (a.tx - a.x) * k;
      a.z += (a.tz - a.z) * k;
      let dy = a.tyaw - a.yaw;
      while (dy > Math.PI) dy -= Math.PI * 2;
      while (dy < -Math.PI) dy += Math.PI * 2;
      a.yaw += dy * k;
      a.a.x = a.x; a.a.z = a.z; a.a.yaw = a.yaw;
      // 动画：按状态切片段
      if (a.hero) {
        const st = a.st;
        if (st === 'atk') a.a.play('Sword_Regular_C', { fade: 0.05, restart: true });
        else if (st === 'dash') a.a.play('Jog_Fwd_Loop', { speed: 1.6, fade: 0.1 });
        else if (st === 'idle') a.a.play('Sword_Idle', { fade: 0.16 });
        else a.a.play('Jog_Fwd_Loop', { fade: 0.1 });
      } else {
        const E = EK[a.kind] || {};
        if (a.st === 'atk' && E.atk) a.a.play(E.atk.clip, { start: E.atk.start, speed: E.atk.speed, loop: false, fade: 0.05, restart: true });
        else if (a.st === 'chase' || a.st === 'flank') a.a.play(E.run || 'Walk_Loop', { speed: 1.1, fade: 0.12 });
        else a.a.play(E.idle || 'Sword_Idle', { fade: 0.16 });
      }
      a.a.update(dt, rdt);
    }
    // 镜头跟本地英雄
    if (this.local) {
      this.cam.follow(this.local.x, this.local.z, rdt, false);
      this.focus.set(this.cam.fx, 0, this.cam.fz);
    }
    this.cam.apply(rdt);
  }

  // 地图布局跟服务器对齐（服务器开局后把种子发过来）
  applyLayout(seed, open) {
    this.seed = seed; this.openId = open;
    const L = genLayout(seed, open);
    this.world.applyLayout(L);
    this.world.nav.rebuild(this.world.solids);
  }
}
