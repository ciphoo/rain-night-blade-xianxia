import * as THREE from 'three';
import { Input } from './iso.js';
import { ITEMS, RAR, bagOf, sellPrice, buyPrice, BUY, UPG, saveState, TALENTS, TALENT_COST, marketOf, shopOf, barterOf, SETS, BLDS, KITS, goalsOf, nextBld, kitOf, recommendKit, recommendBld } from './sim/items.js';
import { QUALITY } from './gfx.js';
import { DIFF, CHARGE_FULL } from './game.js';
import { CONT } from './map.js';
import { VP, getMode } from './vp.js';
import { HALF, SITE_INFO } from './sim/layout.js';
import { S, SF, T, THEME_ID, itN, itD, itG, ctN, enN } from './theme/strings.js';
import { applySkin } from './theme/skin.js';

// ============================================================
// 界面：标题 / 营地（出战·仓库·行商·营帐）/ 局内 HUD / 行囊 / 结算
// + 输入接线（浮动摇杆、斩 闪 搜 药 囊、键盘鼠标）
//
// 题材：所有「给人看的字」都走 theme/strings.js 的文案表（内部值一个不动）。
// ============================================================
const $ = (id) => document.getElementById(id);
const show = (el, on) => el.classList.toggle('hide', !on);
const fmt = (s) => { s = Math.max(0, Math.ceil(s)); return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0'); };
// 触屏设备只看主指针：Windows 上没有触摸屏的 Edge 也会报 maxTouchPoints > 0，拿它判断会让桌面玩家看到虚拟按键和触屏文案
const coarse = () => !!(window.matchMedia && window.matchMedia('(pointer: coarse)').matches);
const isEq = (d) => d.c === 'weapon' || d.c === 'armor' || d.c === 'charm';
const PAD_KEYS = ['bBag', 'bHeal', 'bSearch', 'bDash', 'bUlt', 'bUse', 'bAtk'];   // 第六批：「用」也一起参与平台角标避让
const descOf = (id, d) => itD(id, d) || S('t.unknownDesc');   // 没有文案的物品（老物品 / 坏档里混进来的）不再显示字面量 undefined
const kitName = (k) => { const K = KITS.find((x) => x.id === k); return K ? S('kit.' + K.id, K.n) : S('t.noWeapon'); };   // 第十批：行装名字（推荐 / 重置提示用）

/* 暗黑皮肤第五刀（UI 稀有度色）：普通=白 / 精良=蓝 / 珍=紫 / 绝=橙。
   sim/items.js 里的 RAR 是游戏逻辑口径（不许改），这里在表现层另开一份暗黑调色板，
   只影响 UI 上物品的描边 / 文字 / 底色，不动任何数值与判定。 */
const RARC = ['#e6e1d6', '#5aa6ff', '#b072e8', '#ff9a3c'];
const rarC = (r) => RARC[r] || RARC[0];

function chip(id, attrs, cls) {
  const d = ITEMS[id];
  if (!d) return '<div class="it empty"><b>?</b><i>' + S('t.slotUnknown') + '</i></div>';   // 存档里混进不认识的 id 时占个位，不让整页崩掉
  return '<button class="it r' + d.r + (cls ? ' ' + cls : '') + '"' + (attrs ? ' ' + attrs : '') + ' style="--rc:' + rarC(d.r) + '"><b>' + itG(id, d) + '</b><i>' + itN(id, d) + '</i></button>';
}
function empty(t) { return '<div class="it empty"><b>空</b><i>' + t + '</i></div>'; }
function gridHTML(bag, act, sel, w) {
  let h = '<div class="grid" style="padding-bottom:' + (bag.rows / bag.cols * 100) + '%">';
  bag.items.forEach((it, i) => {
    const d = ITEMS[it.id]; if (!d) return;
    h += '<button class="it r' + d.r + (sel === i ? ' sel' : '') + '" data-act="' + act + '" data-i="' + i + '"' + (w ? ' data-w="' + w + '"' : '') + ' style="--rc:' + rarC(d.r) + ';left:' + (it.x / bag.cols * 100) + '%;top:' + (it.y / bag.rows * 100) + '%;width:' + (it.w / bag.cols * 100) + '%;height:' + (it.h / bag.rows * 100) + '%"><b>' + itG(it.id, d) + '</b><i>' + itN(it.id, d) + '</i></button>';
  });
  return h + '</div>';
}

export class UI {
  constructor(gfx) {
    this.gfx = gfx; this.input = new Input(); this.on = {}; this.game = null; this.paused = false; this.mp = null;
    this._v = new THREE.Vector3(); this._p = { x: 0, y: 0, ok: false };
    this.floats = []; this.marks = []; this.arrows = [];
    this.tab = 'raid'; this.sel = null; this.diff = 'chuang'; this.bagOpen = false; this.bagSel = -1; this.bagDirty = true; this.abandonArmed = false;
    this.bribe = 0; this._padT = 0; this._padLift = 0;   // 打点接应的金额；角标避让的采样计时与当前抬升量
    this.hintT = 0; this.miniT = 0; this._nearC = null;
    this._hp = -1; this._tl = -1; this._bu = ''; this._val = -1; this._hc = -1; this._ns = ''; this._pr = -3; this._lab = ''; this._cd = -1;
    this._fl = -1; this._pt = 0; this._pn = null; this._pu = null;   // 第六批：火折子数、身边物件的采样计时与缓存
    // 第十批：A1 开局标题还在时隐藏箭头 / A3 火折减少轻提示 / C 无火折时「用」键状态
    this.bannerT = 0; this._flTip = 0; this._flDrop = 0; this._bagKey = ''; this._fire = null;
    const mk = $('marks');
    for (let i = 0; i < 36; i++) { const el = document.createElement('i'); el.className = 'mk'; el.textContent = '!'; mk.appendChild(el); this.marks.push(el); }
    const ar = $('arrows');
    for (let i = 0; i < 9; i++) { const el = document.createElement('div'); el.className = 'arw'; el.innerHTML = '<i></i><b></b>'; ar.appendChild(el); this.arrows.push(el); }
    this._wire();
    this._themeLabels();
    this._syncInputMode(); this._orient();
  }

  // ---------------- 输入模式 / 屏幕方向 ----------------
  /* 题材：虚拟键上的字（斩 / 闪 / 绝 / 搜 / 药 / 囊 / 用）、标题页与妖王血条的名字走文案表。
     只改按钮里的第一个文本节点 —— 键上的计数 <i>（药 0 / 用 0）不能动。
     data-theme 挂在 <html> 上：CSS 皮肤（玉石 / 水墨 / 符纹）按它切。
     皮肤由 theme/skin.js 运行时注入 —— 不写进默认 CSS，武侠包产物外观不变。 */
  _themeLabels() {
    const B = [['bAtk', 'act.atk'], ['bDash', 'act.dash'], ['bUlt', 'act.ult'], ['bSearch', 'act.search'], ['bHeal', 'act.heal'], ['bBag', 'act.bag'], ['bUse', 'act.use']];
    for (const [id, key] of B) {
      const el = $(id); if (!el) continue;
      const txt = S(key);
      for (const nd of el.childNodes) if (nd.nodeType === 3) { if (nd.data !== txt) nd.data = txt; break; }
    }
    const bn = $('bossN'); if (bn) bn.textContent = S('t.bossBar');
    const tt = document.querySelector('#title .tt'); if (tt) tt.textContent = S('t.gameTitle');
    const sl = document.querySelector('#title .seal'); if (sl) sl.textContent = S('t.seal');
    const sb = document.querySelector('#title .sub'); if (sb) sb.textContent = S('t.subtitle');
    const rt = document.querySelector('#rotate b'); if (rt) rt.textContent = S('t.rotate');
    applySkin(THEME_ID);
    document.documentElement.setAttribute('data-theme', THEME_ID);
  }
  _touchUI() { return this.input.touch || coarse(); }   // 收到过真实触摸也算触屏（触屏笔记本默认按桌面显示，一碰就切过来）
  /* 现在能操作角色吗：单机看 game.state === 'raid'，联机看房间是否已开局 */
  _canAct() { return this.mp ? !!this.mp.started : !!(this.game && this.game.state === 'raid'); }
  /* 触屏 / 桌面两套界面：标题页按键提示、虚拟按键、行囊面板靠左（#ui.touchui） */
  _syncInputMode() {
    const t = this._touchUI();
    $('keys').textContent = t ? S('t.keysTouch') : S('t.keysDesk');
    const tp = document.querySelector('#title .tap'); if (tp) tp.textContent = t ? S('t.touchStart') : S('t.clickStart');   // 第十批 C：触屏别再说「点击」
    $('ui').classList.toggle('touchui', t);
    $('pad').classList.toggle('mp', !!this.mp);
    show($('pad'), this._canAct() && t);
  }
  /* 摇杆起手区的右边界：默认左 62%；行囊面板打开时面板占住左边，摇杆改到面板与虚拟按键之间起手
     宽度按可视视口算：Safari 工具栏展开时布局视口比看得见的宽，用 innerWidth 会把摇杆区推到看不见的地方 */
  _stickRight() {
    const base = VP.left + VP.w * 0.62;
    if (!this.bagOpen) return base;
    const p = $('pad').getBoundingClientRect();
    return p.width ? Math.max(base, p.left - 8) : base;
  }
  /* 竖屏：触屏设备竖着拿没法玩（按键和摇杆区重叠、镜头拉成一条窄带），盖一层「请把手机横过来」并自动暂停。
     联机副本是服务端权威、房间里还有别人的角色：服务端没有暂停这回事（room-server 主循环照常 room.step），
     冻住客户端也护不住自己（只是不再发意图，房间照跑，还会弹出单机的暂停框）。
     所以联机下只盖遮罩 + 说明不会暂停，并把仍按住的摇杆 / 鼠标 / 方向键松开，别让角色顶着看不见的摇杆继续走。 */
  _orient() {
    const bad = this._touchUI() && VP.h > VP.w;
    const mpOn = !!(this.mp && this.mp.started && this.mp.snap && this.mp.snap.st === 'raid');
    show($('rotate'), bad);
    const sub = $('rotSub'); if (sub) sub.textContent = mpOn ? '联机副本不会暂停 · 横过来接着打' : '';
    if (bad && mpOn) this._dropInput();
    if (bad && this.game && this.game.state === 'raid' && !this.paused && this.on.pause) this.on.pause(true);
  }
  /* 松开仍按住的摇杆 / 鼠标 / 方向键（竖屏遮罩挡住按键时调用） */
  _dropInput() {
    const I = this.input;
    I.stick.on = false; I.stick.dx = I.stick.dy = 0; show($('stick'), false);
    I.atk = false; I.mouse.down = false;
    for (const k of Object.keys(I.keys)) I.keys[k] = false;
  }
  /* 可视视口变了（Safari 工具栏展开/收起、旋屏）：重判朝向，让按键避让重新采样 */
  relayout() { this._orient(); this._padT = 0; }
  raidHint() { return this._touchUI() ? S('t.raidHintTouch') : S('t.raidHintDesk'); }
  _disarm() { this.abandonArmed = false; $('pAbandon').textContent = S('t.abandon'); $('pWarn').textContent = S('t.abandonWarn'); }

  // ---------------- 输入接线 ----------------
  _wire() {
    const cv = $('c'), I = this.input, st = I.stick;
    const place = () => { const el = $('stick'); el.style.transform = 'translate(' + st.x0 + 'px,' + st.y0 + 'px)'; };
    cv.addEventListener('pointerdown', (e) => {
      const g = this.game; if (!g || !this._canAct() || this.paused) return;
      if (e.pointerType === 'mouse') {
        I.mouse.x = e.clientX; I.mouse.y = e.clientY; I.mouse.moved = I.t;
        if (e.button === 0) { I.mouse.down = true; I.atk = true; I.atkPressed = true; } else if (e.button === 2) I.dash = true;
        return;
      }
      if (!I.touch) { I.touch = true; this._syncInputMode(); }   // 第一次收到真实触摸：切到触屏界面
      if (st.on || e.clientX > this._stickRight()) return;
      st.on = true; st.id = e.pointerId; st.x0 = e.clientX; st.y0 = e.clientY; st.dx = st.dy = 0;
      try { cv.setPointerCapture(e.pointerId); } catch (err) { /* 忽略 */ }
      place(); show($('stick'), true); $('knob').style.transform = 'translate(0,0)';
      e.preventDefault();
    });
    cv.addEventListener('pointermove', (e) => {
      if (e.pointerType === 'mouse') { I.mouse.x = e.clientX; I.mouse.y = e.clientY; I.mouse.moved = I.t; return; }
      if (!st.on || e.pointerId !== st.id) return;
      const R = 56; let dx = e.clientX - st.x0, dy = e.clientY - st.y0; const l = Math.hypot(dx, dy);
      if (l > R * 1.7) { const k = (l - R * 1.7) / l; st.x0 += dx * k; st.y0 += dy * k; dx = e.clientX - st.x0; dy = e.clientY - st.y0; place(); }   // 手指拖远了，底座跟着走
      let nx = dx / R, ny = dy / R; const m = Math.hypot(nx, ny);
      if (m > 1) { nx /= m; ny /= m; }
      if (m < 0.14) { nx = 0; ny = 0; }
      st.dx = nx; st.dy = ny;
      const kl = Math.min(1, R / (Math.hypot(dx, dy) || 1));
      $('knob').style.transform = 'translate(' + (dx * kl).toFixed(1) + 'px,' + (dy * kl).toFixed(1) + 'px)';
    });
    const up = (e) => {
      if (e.pointerType === 'mouse') { I.mouse.down = false; I.atk = false; return; }
      if (st.on && e.pointerId === st.id) { st.on = false; st.dx = st.dy = 0; show($('stick'), false); }
    };
    cv.addEventListener('pointerup', up); cv.addEventListener('pointercancel', up);
    cv.addEventListener('contextmenu', (e) => e.preventDefault());
    const hold = (id, down, upFn) => {
      const el = $(id);
      el.addEventListener('pointerdown', (e) => { e.preventDefault(); e.stopPropagation(); down(); try { el.setPointerCapture(e.pointerId); } catch (err) { /* 忽略 */ } });
      if (upFn) { el.addEventListener('pointerup', upFn); el.addEventListener('pointercancel', upFn); }
    };
    hold('bAtk', () => { I.atk = true; I.atkPressed = true; }, () => { I.atk = false; });
    hold('bUlt', () => { I.ult = true; });
    hold('bDash', () => { I.dash = true; });
    hold('bSearch', () => { I.search = true; });
    hold('bHeal', () => { I.heal = true; });
    hold('bBag', () => this.toggleBag());
    hold('bUse', () => { I.use = true; });   // 第六批：「用」推箱 / 点火
    $('pause').addEventListener('click', (e) => { if (this.on.pause) this.on.pause(); e.currentTarget.blur(); });   // 点完就让出焦点：否则之后按空格 / 回车会再触发一次这个按钮
    $('title').addEventListener('click', () => { if (this.on.start) this.on.start(); });
    // 账号：登录 / 注册 / 进度持久化（点按钮别把标题页的「点击开始」也触发了）
    const ab = $('acctBtn');
    if (ab) ab.addEventListener('click', (e) => { e.stopPropagation(); this.acctOpen(); });
    const abox = $('acctBox');
    if (abox) {
      abox.addEventListener('click', (e) => e.stopPropagation());
      $('acctClose').addEventListener('click', () => this.acctClose());
      $('acctLogin').addEventListener('click', () => this.acctGo('login'));
      $('acctReg').addEventListener('click', () => this.acctGo('register'));
      $('acctOut').addEventListener('click', () => this.acctGo('logout'));
    }
    $('ui').addEventListener('click', (e) => { const el = e.target.closest('[data-act]'); if (el && !el.disabled) { this._act(el.dataset.act, el.dataset); el.blur(); } });
    window.addEventListener('keydown', (e) => {
      if (e.target && /input|textarea/i.test(e.target.tagName)) return;   // 账号面板输用户名 / 密码时别把按键当成游戏操作
      if (e.code === 'Tab' || e.code === 'Space') e.preventDefault();
      if (e.repeat) return;
      I.keys[e.code] = true;
      // 暂停中只认暂停键：闪避 / 行囊 / 出刀 / 搜刮 / 服药都不许漏进来（否则一恢复就立刻触发）
      if (this.paused) { if (e.code === 'Escape' || e.code === 'KeyP') { const g = this.game; if (g && g.state === 'raid' && this.on.pause) this.on.pause(); } return; }
      // 联机模式下 game.state 一直是单机的 title：按键要按「联机是否已开局」来认，免得空格 / 回车把单机营帐界面打开
      const g = this.game, s = this.mp ? (this.mp.started ? 'raid' : 'lobby') : (g ? g.state : 'title');
      const solo = s === 'raid' && !this.mp;
      if (e.code === 'Tab' || e.code === 'KeyB') { if (solo) this.toggleBag(); }
      else if (e.code === 'Space') { if (s === 'raid') I.dash = true; else if (s === 'title') this.on.start && this.on.start(); }
      else if (e.code === 'KeyJ' || e.code === 'KeyK') { if (s === 'raid') { I.atk = true; I.atkPressed = true; } }
      else if (e.code === 'KeyL' || e.code === 'KeyR') { if (s === 'raid') I.ult = true; }
      else if (e.code === 'KeyE' || e.code === 'KeyF') { if (s === 'raid') I.search = true; }
      else if (e.code === 'KeyQ' || e.code === 'KeyH') { if (s === 'raid') I.heal = true; }
      else if (e.code === 'KeyC' || e.code === 'KeyG') { if (s === 'raid') I.use = true; }   // 第六批：「用」推箱 / 点火
      else if (e.code === 'Escape' || e.code === 'KeyP') { if (solo) { if (this.bagOpen) this.toggleBag(false); else if (this.on.pause) this.on.pause(); } }
      else if (e.code === 'Enter') { if (s === 'title') this.on.start && this.on.start(); }
    });
    window.addEventListener('keyup', (e) => { I.keys[e.code] = false; if (e.code === 'KeyJ' || e.code === 'KeyK') I.atk = false; });
    window.addEventListener('blur', () => { I.keys = {}; I.atk = false; I.atkPressed = false; I.ult = false; I.use = false; I.mouse.down = false; st.on = false; st.dx = st.dy = 0; show($('stick'), false); });
    window.addEventListener('resize', () => this._orient());
  }

  // ---------------- 账号（登录 / 注册 / 进度持久化） ----------------
  acctOpen() {
    show($('acctBox'), true);
    this.acctMsg('');
    this.acctPaint();
  }
  acctClose() { show($('acctBox'), false); }
  acctMsg(t, kind) {
    const m = $('acctMsg');
    if (m) { m.textContent = t || ''; m.className = 'msg' + (kind ? ' ' + kind : ''); }
  }
  acctPaint() {
    const a = this.account;
    const w = $('acctWho');
    if (w) w.textContent = a ? a.status : '未登录 · 进度只存在这台设备上';
    const o = $('acctOut');
    if (o) o.disabled = !(a && a.logged);
  }
  async acctGo(mode) {
    const a = this.account;
    if (!a) { this.acctMsg('还没连上服务器', 'err'); return; }
    if (mode === 'logout') {
      await a.logout();
      if (this.game && this.game.reloadMeta) this.game.reloadMeta();
      this.acctMsg('已登出，进度回到这台设备', 'ok');
      this.acctPaint();
      return;
    }
    const name = ($('acctName') || {}).value || '';
    const pw = ($('acctPw') || {}).value || '';
    if (!name || !pw) { this.acctMsg('用户名和密码都要填', 'err'); return; }
    this.acctMsg(mode === 'login' ? '登录中…' : '注册中…');
    let r;
    try { r = mode === 'login' ? await a.login(name, pw) : await a.register(name, pw); }
    catch (e) { this.acctMsg('连不上服务器：' + String(e && e.message || e).slice(0, 60), 'err'); return; }
    if (!r.ok) { this.acctMsg(r.why || '没成功', 'err'); return; }
    if (this.game && this.game.reloadMeta) this.game.reloadMeta();
    this.acctMsg('好了：' + (a.user ? a.user.name : name) + '，进度已经跟着账号走', 'ok');
    this.acctPaint();
  }

  // ---------------- 界面切换 ----------------
  showCamp() {
    show($('title'), false); show($('hud'), false); show($('pad'), false); show($('result'), false); show($('bagPanel'), false); show($('stick'), false);
    this.bagOpen = false; this.floats.forEach((f) => f.el.remove()); this.floats.length = 0;
    this.bannerT = 0; this._orient();
    show($('camp'), true); this.renderCamp();
  }
  showRaid() {
    show($('title'), false); show($('camp'), false); show($('result'), false); show($('pauseBox'), false); show($('bagPanel'), false);
    show($('hud'), true); this._syncInputMode(); this._orient(); this._disarm();
    this.bagOpen = false; this.bagSel = -1; this.bagDirty = true; this._nearC = null;
    this._hp = -1; this._tl = -1; this._bu = ''; this._val = -1; this._hc = -1; this._ns = ''; this._pr = -3; this._cd = -1;
    this._fl = -1; this._pt = 0; this._pn = null; this._pu = null;   // 第六批：换局重置火折子显示与身边物件缓存
    this.bannerT = 0; this._flTip = 0; this._flDrop = 0; this._bagKey = ''; this._fire = null;   // 第十批：开局标题 / 火折轻提示 / 用键状态
    this._qi = -1; this._ch = -1; this._bhp = -1; this._bpo = -1; this._bossOn = false; show($('boss'), false);
    this._ak = '';   // 第八批：警戒 / 追兵提示
    this.floats.forEach((f) => f.el.remove()); this.floats.length = 0;
  }
  setPause(p) { this.paused = p; show($('pauseBox'), p); if (!p) this._disarm(); else this.input.use = false; }   // 第六批：暂停时清掉「用」，恢复后不会冷不丁推箱子 / 点火
  toggleBag(on) {
    if (this.game.state !== 'raid') return;
    this.bagOpen = on === undefined ? !this.bagOpen : on; this.bagSel = -1;
    show($('bagPanel'), this.bagOpen); this.renderBag(); this.on.click && this.on.click();
  }

  // ---------------- 营地 ----------------
  renderCamp() {
    const g = this.game, m = g.meta, st = g.stats, bag = bagOf(m);
    const tabs = [['raid', 't.campRaid'], ['stash', 't.campStash'], ['trade', 't.campTrade'], ['tal', 't.campTal'], ['legacy', 't.campLegacy'], ['tent', 't.campTent']];
    let h = '<div class="campBox"><div class="campHead"><div class="ct">' + S('t.gameTitle') + '</div><div class="cs"><span class="sil">' + S('t.campSilver') + m.silver + '</span>' + S('t.campRaids') + m.st.raids + ' · ' + S('t.campOut') + m.st.out + ' · ' + S('t.campDead') + m.st.dead + '<br>' + S('t.campKills') + m.st.kills + ' · ' + S('t.campBest') + m.st.best + '</div></div>';
    h += '<div class="tabs">' + tabs.map((t) => '<button data-act="tab" data-k="' + t[0] + '"' + (this.tab === t[0] ? ' class="on"' : '') + '>' + S(t[1]) + '</button>').join('') + '</div>';
    h += '<div class="campBody">' + (g.campMsg ? '<div class="campmsg">' + g.campMsg + '</div>' : '') + this._saveNote() + (this.tab === 'raid' ? this._tabRaid(m, st, bag) : this.tab === 'stash' ? this._tabStash(m, bag) : this.tab === 'trade' ? this._tabTrade(m) : this.tab === 'tal' ? this._tabTal(m) : this.tab === 'legacy' ? this._tabLegacy(m) : this._tabTent(m)) + '</div>';
    // 出战按钮固定在底部：手机横屏下营地内容要滚动，按钮不能被滚到屏幕外
    if (this.tab === 'raid') h += '<div class="campFoot"><button class="go" data-act="go">' + S('t.campGo') + '</button></div>';
    h += '</div>';
    $('camp').innerHTML = h;
  }
  /* 读档出过事才提示：坏档已备份并重置 / 剔除了不认识的物品 / 旧存档的寨主令已折成银两。点「知道了」收起 */
  _saveNote() {
    const SS = saveState, notes = [];
    if (SS.bad) notes.push(S('t.msgNoteBad'));
    else if (SS.backed) notes.push(S('t.msgNoteBacked'));
    if (SS.dropped) notes.push(SF('t.msgNoteDropped', null, SS.dropped));
    if (SS.tokenSilver) notes.push(SF('t.msgNoteToken', null, SS.tokenSilver));
    return notes.length && !SS.dismissed ? '<div class="savenote"><span>' + notes.join(' ') + '</span><button class="mini" data-act="note">' + S('t.noteOk') + '</button></div>' : '';
  }
  _tabRaid(m, st, bag) {
    let h = '<div class="diffRow">';
    for (const d of DIFF) h += '<button class="diff' + (this.diff === d.id ? ' on' : '') + '" data-act="diff" data-k="' + d.id + '"><div class="dn">' + S('diff.' + d.id, d.n) + '</div><div class="dd">' + S('diffd.' + d.id, d.d) + '</div><div class="dm">时限 ' + fmt(d.time) + ' · 货价 ×' + d.loot + '</div></button>';
    h += '</div><div class="load"><div class="lt">' + S('t.campLoad') + '</div><div class="lrow">' + chip(m.equip.weapon) + chip(m.equip.armor) + (m.equip.charm[0] ? chip(m.equip.charm[0]) : empty(S('t.slotCharm'))) + (m.equip.charm[1] ? chip(m.equip.charm[1]) : empty(S('t.slotCharm'))) + '</div>';
    let heal = 0; for (const it of bag.items) { const d = ITEMS[it.id]; if (d.c === 'use' && d.use !== 'haste') heal++; }
    h += '<div class="lstat">' + S('t.campHp') + st.maxHp + ' · ' + S('t.campDmg') + st.dmg.toFixed(1) + ' · ' + S('t.campCrit') + Math.round(st.crit * 100) + '% · ' + S('t.campRed') + Math.round(st.red * 100) + '% · ' + S('t.campDashCd') + st.dashCd.toFixed(2) + ' 秒</div>';
    h += '<div class="lstat">' + S('t.campBag') + bag.items.length + ' 件 · 占 ' + bag.used() + '/' + bag.cap() + ' 格 · ' + S('t.campHeal') + heal + ' 件（去「' + S('t.campStash') + '」调整）</div></div>';
    // 打点接应：掏钱让接应的人早点到
    h += '<div class="bribe"><div class="lt">' + S('t.campBribe') + ' <span class="dim">' + S('t.campBribeNote') + '</span></div><div class="brow2">';
    for (const b of [[0, S('t.campNoBribe'), '60 秒后到'], [300, S('t.campBribe1'), '35 秒后到'], [600, S('t.campBribe2'), '15 秒后到']]) h += '<button class="br' + (this.bribe === b[0] ? ' on' : '') + '" data-act="bribe" data-k="' + b[0] + '"' + (b[0] > m.silver ? ' disabled' : '') + '>' + b[1] + '<i>' + b[2] + '</i></button>';
    h += '</div></div>';
    h += this._kitHTML(m);
    h += '<div class="tip">' + S('t.campTip') + '</div>';
    return h;
  }
  _kitHTML(m) {
    let h = '<div class="kitsec"><div class="lt">' + S('t.kitTitle') + ' <span class="dim">' + S('t.kitNote') + '</span></div><div class="kitrow">';
    for (const k of KITS) {
      const un = k.id === '' || (m.bld && m.bld[k.bld] >= 1), on = kitOf(m) === k.id;
      const B = k.bld ? BLDS.find((x) => x.id === k.bld) : null;
      h += '<button class="kit' + (on ? ' on' : '') + '" data-act="kit" data-k="' + k.id + '"' + (un ? '' : ' disabled') + '><b>' + S('kit.' + k.id, k.n) + '</b><i>' + (un ? S('kitd.' + k.id, k.d) : SF('t.kitLocked', null, B ? S('bld.' + B.id, B.n) : '')) + '</i></button>';
    }
    // 第十批（B9）：局外重置 / 推荐入口 —— 只改选择的难度、打点与行装，不动任何数值；初始默认（空手 / 不打点 / 闯）下重置按钮禁用
    const rk = recommendKit(m), dirty = m.kit !== '' || this.bribe !== 0 || this.diff !== 'chuang';
    h += '</div><div class="kitops"><button class="mini" data-act="kitreco">' + S('t.kitReco') + '</button><button class="mini" data-act="kitreset"' + (dirty ? '' : ' disabled') + '>' + S('t.kitReset') + '</button>'
      + '<span class="dim">' + (rk.kit ? '推荐「' + kitName(rk.kit) + '」：' + rk.why : S('t.kitRecoNone')) + '</span></div></div>';
    return h;
  }
  _tabLegacy(m) {
    const rb = recommendBld(m), rB = rb ? BLDS.find((x) => x.id === rb) : null;
    const rLv = rB ? ((m.bld && m.bld[rb]) || 0) : 0;
    let h = '<div class="sec">' + S('t.bldTitle') + ' <span class="dim">' + SF('t.bldSilverNote', null, m.silver) + '</span></div>'
      + '<div class="kitops"><button class="mini" data-act="bldreco">' + S('t.bldReco') + '</button><span class="dim">'
      + (rB ? SF('t.bldRecoHint', null, S('bld.' + rB.id, rB.n), rLv === 0 ? S('t.bldBuild1') : S('t.bldUp')) : S('t.bldRecoNone')) + '</span></div><div class="shop">';
    for (const B of BLDS) {
      const lv = (m.bld && m.bld[B.id]) || 0, n = nextBld(m, B.id);
      let pips = ''; for (let i = 0; i < 2; i++) pips += i < lv ? '●' : '○';
      h += '<div class="bcard"><div class="bhead"><b>' + S('bld.' + B.id, B.n) + '</b><span class="pips">' + pips + '</span><span class="blv">' + (lv === 0 ? S('t.bldNone') : lv === 1 ? S('t.bldLv1') : S('t.bldLv2')) + '</span></div>';
      h += '<div class="bline' + (lv >= 1 ? ' on' : '') + '"><em>' + S('t.bldLv1') + '</em>' + S('bldd.' + B.id, B.d) + '</div>';
      h += '<div class="bline' + (lv >= 2 ? ' on' : '') + '"><em>' + S('t.bldLv2') + '</em>' + S('bldd2.' + B.id, B.d2) + '</div>';
      if (n.done) h += '<div class="bcost dim">' + S('t.bldMax') + '</div>';
      else {
        const mats = n.mats.map((x) => '<span class="' + (x.ok ? 'ok' : 'no') + '">' + itN(x.id, ITEMS[x.id]) + ' ' + x.have + '/' + x.n + '</span>').join('');
        h += '<div class="bcost"><span class="' + (n.silverOk ? 'ok' : 'no') + '">银 ¥' + n.silver + '</span>' + mats
          + (n.goal ? '<span class="' + (n.goal.ok ? 'ok' : 'no') + '">志业·' + S('goal.' + n.goal.id, n.goal.n) + ' ' + n.goal.have + '/' + n.goal.need + '</span>' : '') + '</div>';
        h += '<button class="mini bbtn" data-act="bld" data-k="' + B.id + '"' + (n.can ? '' : ' disabled') + '>' + (lv === 0 ? S('t.bldBuild') : S('t.bldUp')) + '</button>';
      }
      h += '</div>';
    }
    h += '</div><div class="sec">' + S('t.legacyTitle') + ' <span class="dim">' + S('t.legacyNote') + '</span></div><div class="shop">';
    for (const g of goalsOf(m)) {
      const p = Math.round(g.val / g.need * 100);
      h += '<div class="goal' + (g.done ? ' on' : '') + '"><div class="ghead"><b>' + S('goal.' + g.id, g.n) + '</b><span>' + g.val + ' / ' + g.need + (g.done ? ' · ' + S('t.goalDone') : '') + '</span></div><div class="gbar"><i style="width:' + p + '%"></i></div><div class="gd">' + S('goald.' + g.id, g.d) + ' → ' + SF('t.goalUnlock', null, S('bld.' + g.bld, g.bn)) + '</div></div>';
    }
    return h + '</div><div class="tip">' + S('t.legacyTip') + '</div>';
  }
  _tabStash(m, bag) {
    const s = this.sel;
    const slot = (t, id, sk, k) => id ? chip(id, 'data-act="slot" data-s="' + sk + '" data-k="' + k + '"', s && s.w === 'eq' && s.s === sk && s.k === k ? 'sel' : '') : empty(t);
    let h = '<div class="sec">' + S('t.eqTitle') + '</div><div class="eqRow">' + slot(S('t.slotWeapon'), m.equip.weapon, 'weapon', 0) + slot(S('t.slotArmor'), m.equip.armor, 'armor', 0) + slot(S('t.slotCharm'), m.equip.charm[0], 'charm', 0) + slot(S('t.slotCharm'), m.equip.charm[1], 'charm', 1) + '</div>';
    h += '<div class="dim" style="margin-top:6px;line-height:1.7">' + SETS.map((s, i) => { const on = m.equip.charm.indexOf(s.a) >= 0 && m.equip.charm.indexOf(s.b) >= 0; return '<span' + (on ? ' class="hot"' : '') + '>套装「' + S('set.' + i, s.n) + '」' + (on ? S('t.setOn') : '') + '：' + itN(s.a, ITEMS[s.a]) + ' + ' + itN(s.b, ITEMS[s.b]) + ' → ' + S('setd.' + i, s.d) + '</span>'; }).join('<br>') + '</div>';
    h += '<div class="sec">' + S('t.bagTitle') + ' <span class="dim">' + SF('t.bagNote', null, bag.used() + '/' + bag.cap()) + '</span></div>' + gridHTML(bag, 'pick', s && s.w === 'bag' ? s.i : -1, 'bag') + '<div class="dim" style="text-align:center;margin-top:4px">' + S('t.bagCaption') + '</div>';
    h += '<div class="sec">' + S('t.stashTitle') + ' <span class="dim">' + SF('t.stashNote', null, m.stash.length) + '</span></div><div class="stash">';
    m.stash.forEach((id, i) => { h += chip(id, 'data-act="pick" data-w="stash" data-i="' + i + '"', s && s.w === 'stash' && s.i === i ? 'sel' : ''); });
    h += m.stash.length ? '</div>' : '<span class="dim">' + S('t.empty') + '</span></div>';
    return h + this._det(m);
  }
  _det(m) {
    const s = this.sel; if (!s) return '<div class="tip">' + S('t.pickItem') + '</div>';
    let id = null, from = '';
    if (s.w === 'eq') { id = s.s === 'charm' ? m.equip.charm[s.k] : m.equip[s.s]; from = 'eq'; } else if (s.w === 'bag' || s.w === 'stash') { id = m[s.w][s.i]; from = s.w; }
    if (!id || !ITEMS[id]) return '<div class="tip">' + S('t.pickItem') + '</div>';
    const d = ITEMS[id]; let btns = '';
    if (from === 'eq') { if (id !== 'cleaver' && id !== 'cloth') btns += '<button data-act="unequip" data-s="' + s.s + '" data-k="' + s.k + '">' + S('t.unequip') + '</button>'; }
    else {
      if (isEq(d)) btns += '<button data-act="equip" data-k="' + id + '" data-w="' + from + '">' + S('t.equip') + '</button>';
      if (d.c === 'pack') btns += '<button data-act="pack" data-k="' + id + '">' + S('t.use') + '</button>';
      if (from === 'stash' && d.c !== 'pack') btns += '<button data-act="move" data-k="' + id + '" data-w="stash" data-t="bag">' + S('t.take') + '</button>';   // 仓库里的装备也能先放进行囊、局内再换
      if (from === 'bag') btns += '<button data-act="move" data-k="' + id + '" data-w="bag" data-t="stash">' + S('t.put') + '</button>';
      btns += '<button data-act="sell" data-k="' + id + '" data-w="' + from + '">' + SF('t.sell', null, sellPrice(m, id)) + '</button>';
    }
    return '<div class="det" style="--rc:' + rarC(d.r) + '"><div class="dn2">' + itN(id, d) + '</div><div class="dd2">' + descOf(id, d) + ' · ' + SF('t.val', null, d.v) + '</div>' + btns + '</div>';
  }
  _tabTrade(m) {
    const mk = marketOf(m), tag = (id) => (mk.hot.indexOf(id) >= 0 ? '<em class="hot">' + S('t.hotTag') + '</em>' : mk.slow.indexOf(id) >= 0 ? '<em class="slow">' + S('t.slowTag') + '</em>' : '');
    let h = '<div class="sec">' + S('t.mktTitle') + ' <span class="dim">' + S('t.mktNote') + '</span></div><div class="mkt"><div class="mkr"><span class="hot">' + S('t.hot') + '</span>' + mk.hot.map((id) => chip(id)).join('') + '</div><div class="mkr"><span class="slow">' + S('t.slow') + '</span>' + mk.slow.map((id) => chip(id)).join('') + '</div></div>';
    h += '<div class="sec">' + S('t.lotTitle') + ' <span class="dim">' + S('t.lotNote') + '</span></div><div class="shop">';
    for (const l of shopOf(m)) h += '<div class="si"><div class="sn">' + itN(l.id, ITEMS[l.id]) + '</div><div class="sd">' + descOf(l.id, ITEMS[l.id]) + '</div>' + (l.left > 0 ? '<button data-act="lim" data-k="' + l.id + '"' + (m.silver < l.price ? ' disabled' : '') + '>' + SF('t.buy', null, l.price) + '</button>' : '<span class="dim">' + S('t.soldOut') + '</span>') + '</div>';
    const cnt = (id) => m.stash.filter((x) => x === id).length + m.bag.filter((x) => x === id).length;
    h += '</div><div class="sec">' + S('t.barterTitle') + ' <span class="dim">' + S('t.barterNote') + '</span></div><div class="shop">';
    for (const b of barterOf(m)) { const have = cnt(b.give); h += '<div class="si"><div class="sn">' + itN(b.give, ITEMS[b.give]) + ' ×' + b.n + '<div class="dim">' + SF('t.have', null, have) + '</div></div><div class="sd">' + tag(b.give) + ' ' + S('t.swap') + ' ' + itN(b.get, ITEMS[b.get]) + '：' + descOf(b.get, ITEMS[b.get]) + '</div>' + (have >= b.n ? '<button data-act="barter" data-a="' + b.give + '" data-b="' + b.get + '">' + S('t.swap') + '</button>' : '<span class="dim">' + S('t.notEnough') + '</span>') + '</div>'; }
    h += '</div><div class="sec">' + S('t.inTitle') + ' <span class="dim">' + S('t.campSilver') + m.silver + '</span></div><div class="shop">';
    for (const id of BUY) h += '<div class="si"><div class="sn">' + itN(id, ITEMS[id]) + '</div><div class="sd">' + descOf(id, ITEMS[id]) + '</div><button data-act="buy" data-k="' + id + '"' + (m.silver < buyPrice(id) ? ' disabled' : '') + '>' + SF('t.buy', null, buyPrice(id)) + '</button></div>';
    h += '</div><div class="sec">' + S('t.outTitle') + ' <button class="mini" data-act="sellAll">' + S('t.sellAll') + '</button></div><div class="shop">';
    let n = 0;
    for (const w of ['bag', 'stash']) m[w].forEach((id) => {
      const d = ITEMS[id]; if (!d) return;
      n++; h += '<div class="si"><div class="sn">' + itN(id, d) + tag(id) + '<div class="dim">' + (w === 'bag' ? S('t.bagTitle') : S('t.stashTitle')) + '</div></div><div class="sd">' + descOf(id, d) + '</div><button data-act="sell" data-k="' + id + '" data-w="' + w + '">' + SF('t.sell', null, sellPrice(m, id)) + '</button></div>';
    });
    return h + (n ? '</div>' : '<div class="dim">' + S('t.nothingToSell') + '</div>');
  }
  _tabTal(m) {
    let h = '<div class="sec">' + S('t.talTitle') + ' <span class="dim">' + SF('t.talNote', null, m.silver) + '</span></div><div class="shop">';
    TALENTS.forEach((row, tier) => {
      const cur = m.tal[tier], cost = TALENT_COST[tier];
      h += '<div class="tier"><div class="tn">' + SF('t.talTier', null, ['一', '二', '三'][tier]) + '<i>' + (cur ? S('t.talLearned') : SF('t.talLearn', null, cost)) + '</i></div><div class="trow">';
      for (const t of row) { const on = cur === t.id; h += '<button class="tal' + (on ? ' on' : '') + '" data-act="tal" data-k="' + t.id + '" data-t="' + tier + '"' + (!on && (cur || m.silver < cost) ? ' disabled' : '') + '><b>' + S('talk.' + t.k, t.k) + '</b>' + S('tal.' + t.id, t.n) + '<i>' + S('tald.' + t.id, t.d) + '</i></button>'; }
      h += '</div></div>';
    });
    const any = m.tal.some((x) => x);
    return h + '</div><div class="tip">' + S('t.respecNote') + '<br><button class="mini" data-act="respec"' + (any ? '' : ' disabled') + '>' + SF('t.respec', null, Math.round((m.talSpent || 0) * 0.6)) + '</button></div>';
  }
  _tabTent(m) {
    let h = '<div class="sec">' + S('t.tentTitle') + ' <span class="dim">' + S('t.campSilver') + m.silver + '</span></div><div class="shop">';
    for (const u of UPG) {
      const lv = m.up[u.id], max = u.cost.length; let pips = '';
      for (let i = 0; i < max; i++) pips += i < lv ? '●' : '○';
      h += '<div class="si"><div class="sn">' + S('upg.' + u.id, u.n) + '<div class="pips">' + pips + '</div></div><div class="sd">' + S('upgd.' + u.id, u.d) + '</div>' + (lv < max ? '<button data-act="up" data-k="' + u.id + '"' + (m.silver < u.cost[lv] ? ' disabled' : '') + '>' + SF('t.upgrade', null, u.cost[lv]) + '</button>' : '<span class="dim">' + S('t.bldMax') + '</span>') + '</div>';
    }
    const gq = this.gfx, cur = gq.qAuto ? 'auto' : String(gq.q);
    h += '</div><div class="sec">' + S('t.quality') + '</div><div class="shop"><div class="si"><div class="sn">' + S('t.quality') + '</div><div class="sd">' + SF('t.qualityNote', null, QUALITY[gq.q].name) + '</div><div class="qrow">'
      + [['auto', 't.qAuto'], ['0', 't.qLow'], ['1', 't.qMid'], ['2', 't.qHigh']].map((k) => '<button data-act="q" data-k="' + k[0] + '"' + (cur === k[0] ? ' class="on"' : '') + '>' + S(k[1]) + '</button>').join('') + '</div></div></div>';
    const nm = getMode();
    h += '<div class="sec">' + S('t.notch') + '</div><div class="shop"><div class="si"><div class="sn">' + S('t.notch') + '</div><div class="sd">' + S('t.notchNote') + '</div><div class="qrow">'
      + [['full', 't.notchFull'], ['inset', 't.notchInset']].map((k) => '<button data-act="notch" data-k="' + k[0] + '"' + (nm === k[0] ? ' class="on"' : '') + '>' + S(k[1]) + '</button>').join('') + '</div></div></div>';
    return h + '<div class="sec">' + S('t.saveTitle') + '</div><div class="tip"><button class="mini danger" data-act="reset">' + S('t.reset') + '</button></div>';
  }
  _act(act, d) {
    const g = this.game, m = g.meta, click = () => { this.on.click && this.on.click(); };
    switch (act) {
      case 'tab': this.tab = d.k; this.sel = null; g.campMsg = ''; this.renderCamp(); click(); break;
      case 'diff': this.diff = d.k; this.renderCamp(); click(); break;
      case 'go': if (this.on.go) this.on.go(this.diff); break;
      case 'pick': this.sel = { w: d.w || 'bag', i: +d.i }; g.campMsg = ''; this.renderCamp(); click(); break;
      case 'slot': this.sel = { w: 'eq', s: d.s, k: +d.k }; g.campMsg = ''; this.renderCamp(); click(); break;
      case 'unequip': g.campAct('unequip', d.s, +d.k); this.sel = null; this.renderCamp(); break;
      case 'equip': g.campAct('equip', d.k, d.w); this.sel = null; this.renderCamp(); break;
      case 'move': g.campAct('move', d.k, d.w, d.t); this.sel = null; this.renderCamp(); break;
      case 'pack': g.campAct('pack', d.k); this.sel = null; this.renderCamp(); break;
      case 'sell': g.campAct('sell', d.k, d.w); this.sel = null; this.renderCamp(); break;
      case 'sellAll': g.campAct('sellAll'); this.renderCamp(); break;
      case 'buy': g.campAct('buy', d.k); this.renderCamp(); break;
      case 'up': g.campAct('upgrade', d.k); this.renderCamp(); break;
      case 'bribe': this.bribe = +d.k; this.renderCamp(); click(); break;
      case 'tal': g.campAct('tal', +d.t, d.k); this.renderCamp(); break;
      case 'respec': g.campAct('respec'); this.renderCamp(); break;
      case 'lim': g.campAct('lim', d.k); this.renderCamp(); break;
      case 'barter': g.campAct('barter', d.a, d.b); this.renderCamp(); break;
      case 'bld': g.campAct('bld', d.k); this.renderCamp(); break;
      case 'kit': g.campAct('kit', d.k); this.renderCamp(); break;
      case 'kitreset': {
        g.campAct('kit', ''); this.bribe = 0; this.diff = 'chuang';
        g.campMsg = S('t.msgKitReset'); this.renderCamp(); click(); break;
      }
      case 'kitreco': {
        const r = recommendKit(g.meta);
        if (!r.kit) g.campMsg = S('t.msgKitRecoNone');
        else if (g.campAct('kit', r.kit)) g.campMsg = SF('t.msgKitRecoOk', null, kitName(r.kit), r.why);
        else g.campMsg = S('t.msgKitRecoFail');
        this.renderCamp(); click(); break;
      }
      case 'bldreco': {
        const id = recommendBld(g.meta), B = id ? BLDS.find((x) => x.id === id) : null;
        if (!B) g.campMsg = S('t.msgBldRecoNone');
        else if (g.campAct('bld', id)) g.campMsg = SF('t.msgBldRecoOk', null, S('bld.' + id, B.n), g.meta.bld[id] >= 2 ? S('t.bldUpTo2') : S('t.bldBuildTo1'));
        else g.campMsg = S('t.msgBldRecoFail');
        this.renderCamp(); click(); break;
      }
      case 'reset': if (window.confirm(S('t.resetAsk'))) { g.campAct('reset'); this.sel = null; this.renderCamp(); } break;
      case 'note': saveState.dismissed = true; this.renderCamp(); break;
      case 'q': if (this.on.quality) this.on.quality(d.k); this.renderCamp(); click(); break;
      case 'notch': if (this.on.notch) this.on.notch(d.k); this.renderCamp(); click(); break;
      case 'camp': if (this.on.camp) this.on.camp(); break;
      case 'rsell': g.sellValuables(g.result && g.result.finale); if (this.on.camp) this.on.camp(); break;
      case 'resume': if (this.on.pause) this.on.pause(false); break;
      case 'abandon': {
        if (!this.abandonArmed) {   // 第一次点只是上膛：写明会丢什么，再点一次才真的弃刀
          this.abandonArmed = true;
          $('pAbandon').textContent = S('t.abandonConfirm'); $('pWarn').textContent = SF('t.abandonConfirm2', null, g.bag.items.length);
          click(); break;
        }
        this._disarm(); if (this.on.pause) this.on.pause(false); g.abandon(); break;
      }
      case 'mute': { const muted = this.on.mute ? this.on.mute() : false; $('pMute').textContent = muted ? '开声' : '静音'; break; }
      case 'bagclose': this.toggleBag(false); break;
      case 'ritem': this.bagSel = +d.i; this.renderBag(); click(); break;
      case 'ruse': g.raidUse(+d.i); this.bagSel = -1; this.renderBag(); break;
      case 'rdrop': g.raidDrop(+d.i); this.bagSel = -1; this.renderBag(); break;
      case 'requip': g.raidEquip(+d.i); this.bagSel = -1; this.renderBag(); break;
      case 'rswap': if (this.bagSel >= 0) g.raidSwap(this.bagSel, +d.i); this.bagSel = -1; this.renderBag(); break;
    }
  }

  // ---------------- 局内行囊 ----------------
  renderBag() {
    const g = this.game, b = g.bag, m = g.meta;
    let s = '<div class="bpHead"><span>' + SF('t.bagHead', null, b.used(), b.cap(), g.stat.value) + '</span><button data-act="bagclose">×</button></div>';
    s += '<div class="eqRow" style="margin-bottom:10px">' + chip(m.equip.weapon) + chip(m.equip.armor) + (m.equip.charm[0] ? chip(m.equip.charm[0]) : empty(S('t.slotCharm'))) + (m.equip.charm[1] ? chip(m.equip.charm[1]) : empty(S('t.slotCharm'))) + '</div>';
    s += gridHTML(b, 'ritem', this.bagSel);
    const it = b.items[this.bagSel];
    if (it) {
      const d = ITEMS[it.id], i = this.bagSel;
      s += '<div class="bpSel" style="--rc:' + rarC(d.r) + '"><div class="bn">' + itN(it.id, d) + '</div><div class="bd">' + descOf(it.id, d) + ' · ' + SF('t.val', null, d.v) + '</div><div class="ba">' + (d.c === 'use' ? '<button data-act="ruse" data-i="' + i + '">' + S('t.use') + '</button>' : '') + (isEq(d) ? '<button data-act="requip" data-i="' + i + '">' + S('t.equip') + '</button>' : '') + '<button data-act="rdrop" data-i="' + i + '">' + S('t.bagDrop') + '</button></div></div>';
    } else s += '<div class="bpTip">' + S('t.bagTip') + '</div>';
    // 行囊满了：这处还剩的货可以跟选中的那件对换
    const near = g.near;
    if (near && !near.done && near.left.length && g.state === 'raid') s += '<div class="bpSwap"><div class="dim">' + SF('t.bagLeft', null, near.left.length) + (it ? SF('t.bagSwapTo', null, itN(it.id, ITEMS[it.id])) : S('t.bagSwapFirst')) + '</div><div class="stash">' + near.left.map((id, j) => chip(id, 'data-act="rswap" data-i="' + j + '"')).join('') + '</div></div>';
    $('bagPanel').innerHTML = s; this.bagDirty = false;
  }

  // ---------------- 结算 ----------------
  showResult(r) {
    const t = r.out ? S('res.out') : (r.why === 'dawn' ? S('res.dawn') : r.why === 'quit' ? S('res.quit') : S('res.dead'));
    let h = '<div class="rs ' + (r.out ? 'win' : 'lose') + '"><div class="rt">' + t + '</div>';
    // 第八批：潜行 / 强攻两套结算的评定与说明（内部 title 不动，显示层查表翻译）
    if (r.out && r.title) {
      const desc = r.route === 'stealth' ? S('routed.stealth') : r.route === 'assault' ? S('routed.assault') : S('routed.mixed');
      h += '<div class="rroute ' + (r.route || '') + '">' + S('t.resRate') + '<b>' + S('route.' + r.route, r.title) + '</b> · ' + desc + '</div>';
    }
    h += '<div class="rstat">' + SF('t.resStat', null, r.value, r.kills, r.looted, fmt(r.time)) + '</div>';
    if (r.out) {
      h += '<div class="rsub">' + S('t.resKeep') + (r.usedToken ? S('t.resTokenUsed') : '') + '</div><div class="rlist">' + r.got.map((id) => chip(id)).join('') + (r.got.length ? '' : '<span class="dim">' + S('t.resEmpty') + '</span>') + '</div>';
      if (r.seized && r.seized.length) h += '<div class="rsub">' + SF('t.resSeized', null, r.seized.length, r.seizedV) + '</div><div class="rlist">' + r.seized.map((id) => chip(id, '', 'lost')).join('') + '</div>';
      if (r.bonus) h += '<div class="rsub">' + SF('t.resBonus', null, r.bonus) + '</div>';
      if (r.bounty) h += '<div class="rsub">' + SF('t.resBounty', null, r.bounty) + '</div>';
    } else {
      h += '<div class="rsub">' + SF('t.resLost', null, r.lost.length) + '</div><div class="rlist">' + r.lost.map((id) => chip(id, '', 'lost')).join('') + (r.lost.length ? '' : '<span class="dim">' + S('t.resLostEmpty') + '</span>') + '</div>';
    }
    if (r.out && r.finale && ITEMS[r.finale]) h += '<div class="rfin">' + SF('t.resFinale', null, itN(r.finale, ITEMS[r.finale])) + '</div>';
    h += (r.out && r.got.some((id) => ITEMS[id].c === 'val') ? '<button data-act="rsell">' + S('t.sellAllFinal') + '</button>' : '') + '<button data-act="camp">' + S('t.backCamp') + '</button></div>';
    $('result').innerHTML = h;
    show($('result'), true); show($('pad'), false); show($('bagPanel'), false); show($('stick'), false); this.bagOpen = false;
  }

  // ---------------- 局内提示 ----------------
  banner(t) { const el = $('banner'); this.bannerT = 1.9; el.textContent = t; el.classList.remove('show'); void el.offsetWidth; el.classList.add('show'); }
  zone(t) { const el = $('zone'); el.textContent = t; el.classList.remove('show'); void el.offsetWidth; el.classList.add('show'); }
  hint(t, dur) {
    const el = $('hint'), d = dur || 2;
    if (el.textContent !== t || this.hintT <= 0) {
      const ch = el.textContent !== t;
      el.textContent = t; show(el, true); this.hintT = d;
      if (ch) { el.classList.remove('in'); void el.offsetWidth; el.classList.add('in'); }   // 第十批：换文案时淡入，不再硬切
    } else this.hintT = Math.max(this.hintT, d);
  }
  float(text, x, y, z, cls) {
    if (this.floats.length > 28) { const o = this.floats.shift(); o.el.remove(); }
    const p = this._proj(x, y, z, this._p); if (!p.ok) return;
    const el = document.createElement('div'); el.className = 'fl ' + cls; el.textContent = text;
    el.style.left = p.x.toFixed(1) + 'px'; el.style.top = p.y.toFixed(1) + 'px';
    /* 暗黑皮肤第五刀：战利品浮字按稀有度上色（--rc 同时驱动文字色与左侧描边） */
    const rm = /r([0-3])\b/.exec(cls || '');
    if (rm) el.style.setProperty('--rc', rarC(+rm[1]));
    $('floats').appendChild(el);
    // 第十批 A4：同一处同时冒出的浮字（例如受击 -N 与「回春」）自动往上错开，不再叠在一起
    let top = p.y;
    for (let k = 0; k < 6; k++) {
      const r = el.getBoundingClientRect(); let moved = false;
      for (const f of this.floats) {
        const q = f.el.getBoundingClientRect();
        if (Math.min(r.right, q.right) <= Math.max(r.left, q.left) || Math.min(r.bottom, q.bottom) <= Math.max(r.top, q.top)) continue;
        top -= (r.bottom - q.top + 4); el.style.top = top.toFixed(1) + 'px'; moved = true; break;
      }
      if (!moved) break;
    }
    const life = cls.indexOf('revive') >= 0 ? 1.6 : 0.9;
    this.floats.push({ el, life, max: life });
  }
  _proj(x, y, z, out) {
    const v = this._v.set(x, y, z).project(this.gfx.camera);
    out.x = (v.x * 0.5 + 0.5) * this.gfx.w; out.y = (-v.y * 0.5 + 0.5) * this.gfx.h; out.ok = v.z > -1 && v.z < 1;
    return out;
  }

  // ---------------- 每帧 ----------------
  frame(rdt) {
    const g = this.game; if (!g) return;
    if (this.bannerT > 0) this.bannerT = Math.max(0, this.bannerT - rdt);   // 第十批 A1：开局标题计时（标题还在时隐藏箭头标注）
    if (this.mp) this._padAvoid(rdt);
    else if (g.state !== 'title' && g.state !== 'camp') { this._hud(rdt); this._padAvoid(rdt); }
    const F = this.floats;
    for (let i = F.length - 1; i >= 0; i--) {
      const f = F[i]; f.life -= rdt;
      if (f.life <= 0) { f.el.remove(); F.splice(i, 1); continue; }
      const k = 1 - f.life / f.max;
      f.el.style.opacity = Math.min(1, f.life / 0.3).toFixed(2);
      f.el.style.transform = 'translate(-50%,-50%) translateY(' + (-k * 42).toFixed(1) + 'px)';
    }
  }
  _hud(rdt) {
    const g = this.game, h = g.hero;
    const hp = Math.max(0, h.hp / h.maxHp);
    if (hp !== this._hp) { this._hp = hp; $('hpBar').firstChild.style.width = (hp * 100).toFixed(1) + '%'; $('hpTxt').textContent = Math.ceil(h.hp) + ' / ' + h.maxHp; }
    const tl = Math.ceil(g.timeLeft);
    if (tl !== this._tl) { this._tl = tl; $('clockTxt').textContent = fmt(g.timeLeft); $('clock').classList.toggle('late', g.timeLeft <= 60); }
    const b = g.bag, bu = b.used() + '/' + b.cap(), fl = h.flint || 0;
    // 第十批 A3：火折子减少时给一次轻提示（就赖在「火折 N」后面 1.6 秒，不抢提示条）
    if (fl !== this._fl) {
      if (this._fl >= 0 && fl < this._fl) { this._flTip = 1.6; this._flDrop = fl - this._fl; }
      this._bu = bu; this._val = g.stat.value; this._fl = fl;
    }
    if (this._flTip > 0) { this._flTip -= rdt; if (this._flTip < 0) this._flTip = 0; }
    const bk = bu + '|' + g.stat.value + '|' + fl + '|' + (this._flTip > 0 ? this._flDrop : '');
    if (bk !== this._bagKey) {
      this._bagKey = bk; this._bu = bu; this._val = g.stat.value; this._fl = fl;
      $('bagInfo').innerHTML = SF('t.hudBag', null, bu) + '<br>' + SF('t.hudVal', null, g.stat.value, fl)   // 第六批：火折子（点火用）
        + (this._flTip > 0 ? '<em class="fdelta">' + SF('t.hudFlint', null, this._flDrop) + '</em>' : '');
      $('useN').textContent = fl;
    }
    // 第八批：警戒等级 + 撤离点开放后的追兵倒计时
    const al = g.alarm, lv = al ? al.lv : 0;
    let ax = '';
    if (g.dir && g.state === 'raid' && g.raidT >= g.exOpenAt && g.dir.maxWaves > 0) {
      if (g.dir.wave < g.dir.maxWaves && g.dir.nextAt > g.raidT) ax = ' · 追兵 ' + Math.ceil(g.dir.nextAt - g.raidT) + 's';
      else if (g.dir.wave >= g.dir.maxWaves) ax = ' · 追兵已尽';
    }
    const ak = g.state === 'raid' ? (lv + '|' + ax) : 'off';
    if (ak !== this._ak) {
      this._ak = ak; const el = $('alarm');
      if (ak === 'off') el.style.display = 'none';
      else { el.style.display = 'block'; el.className = 'lv' + lv; el.innerHTML = '<i></i>' + S('t.alarm') + S('alarm.' + lv) + ax; }
    }
    const cd = h.dashCdMax > 0 ? Math.round(h.dashCd / h.dashCdMax * 50) / 50 : 0;
    if (cd !== this._cd) { this._cd = cd; $('bDash').style.setProperty('--cd', cd); }
    // 内劲条 + 绝技键；「斩」键上的蓄力环
    const qi = Math.round(h.qi);
    if (qi !== this._qi) {
      this._qi = qi; const full = qi >= 100;
      $('qiBar').firstChild.style.width = qi + '%'; $('qiBar').classList.toggle('full', full); $('qiTxt').textContent = full ? S('t.qiReady') : '';
      $('bUlt').classList.toggle('ready', full);
    }
    const ch = h.state === 'charge' ? Math.round(Math.min(1, h.chargeT / CHARGE_FULL) * 50) / 50 : 0;
    if (ch !== this._ch) { this._ch = ch; $('bAtk').style.setProperty('--ch', ch); }
    const hc = g.healCount();
    if (hc !== this._hc) { this._hc = hc; $('healN').textContent = hc; $('bHeal').style.opacity = hc ? 1 : 0.45; }
    // 第六批：身边能「用」的物件（箱子可推 / 竹丛可点 / 枯树要拿刀砍），和「搜」的提示合成一条
    this._pt -= rdt;
    if (this._pt <= 0) { this._pt = 0.1; this._pn = g.props && g.state === 'raid' ? g.props.nearest(h.x, h.z, 2.4) : null; }
    const near = g.near, pn = this._pn;
    const ph = g.props && g.props.previewHint && pn ? g.props.previewHint(pn) : null;
    const fire = h.flint > 0, needFire = !!pn && (pn.type === 'bamboo' || (pn.type === 'cont' && (pn.pushed || pn.state === 'cover')));
    const ns = (near ? near.kind + (near.lock ? 'L' : '') : '') + '|' + (pn ? pn.type + (pn.pushed ? 'P' : '') + (pn.state === 'stake' ? 'S' : '') : '') + '|' + (ph ? ph.n : -1) + (fire ? '' : '|N');
    if (ns !== this._ns) {
      this._ns = ns; $('bSearch').classList.toggle('on', !!near);
      const T = this._touchUI(), u = T ? S('t.useTouch') : S('t.useDesk') + ' ', nof = S('t.noFlint');
      let t = near ? (T ? S('t.tapSearch') : S('t.pressSearch')) + ctN(near.kind, CONT[near.kind]) : '';
      if (pn) {
        // 第十批 C：没火折子时不再写「点火引敌」把人往空提示上带，直接写清缺火折 + 还能做什么
        let a = '';
        if (pn.type === 'tree') a = S('t.cutTree');
        else if (pn.type === 'bamboo') {
          if (pn.state === 'stand') a = (fire ? u + S('t.fireLure') : nof + ' · ') + S('t.lightStakes');
          else if (pn.state === 'stake') a = fire ? u + S('t.fireLureOnly') : nof;
          else a = fire ? u + S('t.fireBurn') : nof;
        } else if (pn.state === 'stand' && !pn.pushed) a = u + S('t.pushAsCover');
        else a = fire ? u + S('t.fireBurnGoods') : nof;
        t += (t ? ' · ' : '') + a;
      }
      // 第八批：出手前就把「会惊动几个人」写清楚（与地面预览圈、_lure 判定同一份数据）
      if (pn && ph) t += ' · ' + (ph.n > 0 ? SF('t.wakeN', null, ph.n) : S('t.wakeNone'));
      if (t && g.state === 'raid') this.hint(t, 2.5);
    }
    if (pn !== this._pu || fire !== this._fire) {
      this._pu = pn; this._fire = fire;
      $('bUse').classList.toggle('on', !!pn && pn.type !== 'tree' && !(needFire && !fire));
      $('bUse').classList.toggle('nofire', needFire && !fire);
    }
    let lab = '', pr = -1;
    if (h.state === 'search' && h.search) { lab = S('t.searchLabel') + ctN(h.search.c.kind, CONT[h.search.c.kind]); pr = h.search.t / h.search.dur; }
    else if (g.ex && g.exT > 0) { lab = S('t.extractLabel') + S('ex.' + g.ex.id, g.ex.n) + (g.exHot ? S('t.chase') : ''); pr = g.exT; }
    if (pr >= 0) {
      if (this._pr === -2) show($('prog'), true);
      this._pr = -1;
      if (lab !== this._lab) { this._lab = lab; $('progLab').textContent = lab; }
      $('progBar').firstChild.style.width = (Math.min(1, pr) * 100).toFixed(1) + '%';
    } else if (this._pr !== -2) { this._pr = -2; show($('prog'), false); }
    if (this.hintT > 0) { this.hintT -= rdt; if (this.hintT <= 0) show($('hint'), false); }
    if (this.bagOpen && this.bagDirty) this.renderBag();
    // 寨主血条 + 架势条（只有寨主已警觉时显示；架势崩了整条闪白）
    const bs = g.state === 'raid' ? g.enemies.find((e) => e.kind === 'boss' && !e.dead && e.alert) : null;
    if (bs) {
      if (!this._bossOn) { this._bossOn = true; show($('boss'), true); }
      const bhp = Math.max(0, bs.hp / bs.maxHp), bpo = bs.state === 'stagger' ? 1 : Math.max(0, bs.poise / bs.poiseMax);
      if (bhp !== this._bhp) { this._bhp = bhp; $('bossHp').firstChild.style.width = (bhp * 100).toFixed(1) + '%'; }
      if (bpo !== this._bpo) { this._bpo = bpo; $('bossPo').firstChild.style.width = (bpo * 100).toFixed(1) + '%'; }
      $('boss').classList.toggle('brk', bs.state === 'stagger');
    } else if (this._bossOn) { this._bossOn = false; show($('boss'), false); }
    this._marks(); this._arrows();
    this.miniT -= rdt; if (this.miniT <= 0) { this.miniT = 0.12; this._mini(); }
  }
  /* 平台浮层（右下角的角标之类）压住虚拟按键时，把整个按键区往上抬：每 0.4 秒在 6 个键的中心与下沿采样，
     看到不属于 #ui / #c 的元素，就按「键底 − 浮层顶 + 6」抬高（最多抬到按键区顶边）；浮层没了就复位。
     用 bottom + CSS 变量，不动 transform（transform 会被按键命中测试另作他用） */
  _padAvoid(rdt) {
    this._padT -= rdt; if (this._padT > 0) return; this._padT = 0.4;
    const pad = $('pad'), W = VP.left + VP.w, H = VP.top + VP.h; let lift = 0;
    if (!pad.classList.contains('hide')) {
      for (const id of PAD_KEYS) {
        const r = $(id).getBoundingClientRect(); if (!r.width) continue;
        const cx = r.left + r.width / 2, pts = [[cx, r.top + r.height / 2], [cx, r.bottom - 2], [r.left + 6, r.bottom - 6], [r.right - 6, r.bottom - 6]];
        let top = 1e9;
        for (const [x, y] of pts) {
          if (x < VP.left || y < VP.top || x >= W || y >= H) continue;   // 只看看得见的那块：工具栏底下不算
          for (const t of document.elementsFromPoint(x, y)) {
            if (t === pad || t.id === 'c' || t === document.body || t === document.documentElement || t.closest('#ui')) continue;
            top = Math.min(top, t.getBoundingClientRect().top);
          }
        }
        if (top < 1e9) lift = Math.max(lift, r.bottom - top + 6);
      }
      lift = Math.min(lift, Math.max(0, pad.getBoundingClientRect().top));
    }
    if (lift !== this._padLift) { this._padLift = lift; pad.style.setProperty('--pad-lift', lift.toFixed(0) + 'px'); }
  }
  _marks() {
    const g = this.game, w = this.gfx.w, h = this.gfx.h, p = this._p; let k = 0;
    for (const e of g.enemies) {
      if (!e.mark || e.dead || k >= this.marks.length) continue;
      this._proj(e.x, 2.4 * e.scale, e.z, p);
      if (!p.ok || p.x < -20 || p.x > w + 20 || p.y < -20 || p.y > h + 20) continue;
      const el = this.marks[k++], c = e.mark === '!' ? 'mk on' : 'mk';
      if (el.className !== c) { el.className = c; el.textContent = e.mark; }
      el.style.transform = 'translate(' + p.x.toFixed(1) + 'px,' + p.y.toFixed(1) + 'px)';
      el.style.display = 'block';
    }
    for (; k < this.marks.length; k++) if (this.marks[k].style.display !== 'none') this.marks[k].style.display = 'none';
  }
  _arrow(el, x, z, label, cls) {
    const w = this.gfx.w, h = this.gfx.h, p = this._proj(x, 1, z, this._p);
    if (p.x > 30 && p.x < w - 30 && p.y > 70 && p.y < h - 40) { el.style.display = 'none'; return; }
    const cx = w / 2, cy = h / 2, dx = p.x - cx, dy = p.y - cy;
    const s = Math.min((cx - 44) / Math.abs(dx || 1e-3), ((dy < 0 ? cy - 108 : cy - 64)) / Math.abs(dy || 1e-3));   // 上边多留一截，别压住血条和行囊信息
    el.style.display = 'block';
    el.style.transform = 'translate(' + (cx + dx * s).toFixed(1) + 'px,' + (cy + dy * s).toFixed(1) + 'px)';
    el.firstChild.style.transform = 'rotate(' + Math.atan2(dy, dx).toFixed(3) + 'rad)';
    if (label !== null) {
      const b = el.lastChild; if (b.textContent !== label) b.textContent = label;
      const px = cx + dx * s, off = px < 76 ? 76 - px : px > w - 76 ? w - 76 - px : 0;   // 贴边时把字往里挪，别被屏幕裁掉
      b.style.left = (-50 + off).toFixed(0) + 'px';
    }
    if (cls !== null && el.className !== cls) el.className = cls;
  }
  _arrows() {
    const g = this.game, h = g.hero, A = this.arrows; let k = 0, n = 0;
    // 第十批 A1：开局标题「夜探黑风寨」还亮着时先不画箭头与撤离点标注（原先手机横屏下标题正好压住三个撤离点标注）
    if (g.state === 'raid' && this.bannerT > 0 && g.raidT < 2.0) {
      for (let i = 0; i < A.length; i++) if (A[i].style.display !== 'none') A[i].style.display = 'none';
      return;
    }
    if (g.state === 'raid') {
      for (const x of g.world.extracts) {
        if (x === g.ex || k >= 3) continue;
        const lock = x.need ? !(g.bag.has('token') || (g.meta.bld && g.meta.bld.vault >= 2)) : !x.open, wait = !x.need && x.open && g.raidT < g.exOpenAt;
        const st = lock ? (x.need ? S('t.needToken') : S('t.notOpenTonight')) : wait ? SF('t.opensIn', null, fmt(g.exOpenAt - g.raidT)) : '';
        this._arrow(A[k++], x.x, x.z, S('ex.' + x.id, x.n) + ' ' + Math.round(Math.hypot(x.x - h.x, x.z - h.z)) + 'm' + st, 'arw' + (lock ? ' off' : wait ? ' wait' : ''));
      }
      for (const e of g.enemies) { if (e.dead || !e.alert || n >= 5 || k >= A.length) continue; this._arrow(A[k++], e.x, e.z, null, 'arw en'); n++; }
    }
    for (; k < A.length; k++) if (A[k].style.display !== 'none') A[k].style.display = 'none';
    // 第十批 C4：同一侧挤着两个撤离点标注时（顶边 / 底边），后一条错开一行，字不叠字
    const H = this.gfx.h, Ls = [];
    for (let i = 0; i < k; i++) {
      const el = A[i]; if (el.style.display === 'none') continue;
      const b = el.lastChild; if (!b || !b.textContent || el.classList.contains('en')) continue;
      b.style.top = '';
      Ls.push({ b, r: b.getBoundingClientRect() });
    }
    for (let i = 1; i < Ls.length; i++) {
      const a = Ls[i];
      const hit = () => Ls.slice(0, i).some((c) => Math.min(a.r.right, c.r.right) > Math.max(a.r.left, c.r.left) && Math.min(a.r.bottom, c.r.bottom) > Math.max(a.r.top, c.r.top));
      if (!hit()) continue;
      let dir = a.r.top < H / 2 ? -1 : 1;
      if (dir > 0 && a.r.bottom + 18 > H) dir = -1;
      if (dir < 0 && a.r.top - 18 < 2) dir = 1;
      for (let lv = 1; lv <= 4 && hit(); lv++) {
        a.b.style.top = (11 + dir * lv * 18) + 'px'; a.r = a.b.getBoundingClientRect();
      }
    }
  }
  /* 小地图（第五批：世界放大到 96m×96m，132px 的全图已经看不清身边的东西）。
     两层画在同一个 132px 框里，不额外占 HUD：
     ① 全图 —— 负责「我在哪、撤离点在哪、朝哪走」（撤离点 / 警戒的敌人 / 墙 / 主角视野圈）；
     ② 左下角一个跟随放大窗 —— 负责「身边有什么」（容器 / 敌人 / 墙），±15 米。
     全图上不逐个画容器（57 个挤在 132px 里会糊成一团），容器挪到放大窗里。 */
  _mini() {
    const g = this.game, H = HALF, k = Math.SQRT1_2;
    const cv = $('mini'), c = cv.getContext('2d'), S = cv.width, s = S / (H * 2 * 1.4142 + 6), o = S / 2;
    c.setTransform(1, 0, 0, 1, 0, 0); c.clearRect(0, 0, S, S);
    c.setTransform(k * s, -k * s, k * s, k * s, o, o);
    c.fillStyle = 'rgba(8,13,20,0.74)'; c.fillRect(-H, -H, H * 2, H * 2);
    c.fillStyle = 'rgba(70,84,104,0.42)'; c.fillRect(-20.4, -34.4, 40.8, 22.4);        // 黑风寨
    c.fillStyle = 'rgba(40,70,44,0.35)'; c.fillRect(-H, 9.5, H * 2, H - 9.5);         // 南竹林
    for (const sd of g.world.solids) {
      if (!sd.sight) { if (sd.h === 1.6) { c.fillStyle = '#d9a05a'; c.fillRect(sd.x0, sd.z0, sd.x1 - sd.x0, sd.z1 - sd.z0); } continue; }   // 路障（拒马）单独标出来
      c.fillStyle = sd.h > 3 ? 'rgba(160,170,186,0.9)' : 'rgba(118,128,144,0.75)';
      c.fillRect(sd.x0, sd.z0, sd.x1 - sd.x0, sd.z1 - sd.z0);
    }
    c.setTransform(1, 0, 0, 1, 0, 0);
    const mp = (x, z) => ({ x: o + s * k * (x + z), y: o + s * k * (z - x) });
    const h = g.hero, fx = Math.sin(h.yaw), fz = Math.cos(h.yaw);
    // 主角周围的可见范围（第七批：镜头拉远一档，圈跟着相机距离放大）
    const vr = 14 * (g.cam && g.cam.dist ? g.cam.dist / 23 : 1);
    c.strokeStyle = 'rgba(200,225,255,0.22)'; c.lineWidth = 1.5;
    c.beginPath(); c.arc(o + s * k * (h.x + h.z), o + s * k * (h.z - h.x), vr * s, 0, 6.2832); c.stroke();
    // 撤离点
    c.lineWidth = 2.5;
    for (const x of g.world.extracts) {
      const p = mp(x.x, x.z), lock = x.need ? !(g.bag.has('token') || (g.meta.bld && g.meta.bld.vault >= 2)) : !x.open, wait = !x.need && x.open && g.raidT < g.exOpenAt;
      c.strokeStyle = lock ? '#ff6a50' : wait ? '#ffc24a' : '#7dffa0'; c.beginPath(); c.arc(p.x, p.y, 7, 0, 6.2832); c.stroke();
    }
    // 第七批：四角支线地（东渡口 / 废窑场 / 乱葬岗 / 烽火台）+ 烽火台点没点
    c.lineWidth = 1.5;
    for (const sd of SITE_INFO) {
      const p = mp(sd.x, sd.z);
      c.strokeStyle = 'rgba(232,201,138,0.6)';
      c.beginPath(); c.moveTo(p.x, p.y - 5.5); c.lineTo(p.x + 5.5, p.y); c.lineTo(p.x, p.y + 5.5); c.lineTo(p.x - 5.5, p.y); c.closePath(); c.stroke();
    }
    for (const b of g.world.beacons || []) {
      const p = mp(b.x, b.z);
      c.fillStyle = b.on ? '#ff9a3c' : 'rgba(255,154,60,0.4)';
      c.beginPath(); c.arc(p.x, p.y, b.on ? 4.2 : 3, 0, 6.2832); c.fill();
    }
    // 第八批：警戒热区（最近一次惊动的位置，等级越高圈越大越红）
    if (g.alarm && g.alarm.lv > 0) {
      const p = mp(g.alarm.lastX, g.alarm.lastZ);
      c.strokeStyle = g.alarm.lv >= 3 ? '#ff4a3a' : g.alarm.lv === 2 ? '#ff9a4a' : '#e8c060'; c.lineWidth = 1.5;
      c.beginPath(); c.arc(p.x, p.y, 5 + g.alarm.lv * 2.4, 0, 6.2832); c.stroke();
    }
    // 第七批：点着烽火台之后，全图容器显形（本局有效）
    if (g.reveal) {
      c.fillStyle = '#e8c060';
      for (const ct of g.containers) { if (ct.done || ct.isCorpse) continue; const p = mp(ct.x, ct.z); c.fillRect(p.x - 1.5, p.y - 1.5, 3, 3); }
    }
    // 第九批：望楼「引路包」——开局小地图就标出全寨宝箱 / 宝库（青色菱形）
    if (g.scout && !g.reveal) {
      c.fillStyle = '#7fe3c0';
      for (const ct of g.containers) {
        if (ct.done || ct.isCorpse || (ct.kind !== 'chest' && ct.kind !== 'vault')) continue;
        const q = mp(ct.x, ct.z);
        c.beginPath(); c.moveTo(q.x, q.y - 3.6); c.lineTo(q.x + 3.6, q.y); c.lineTo(q.x, q.y + 3.6); c.lineTo(q.x - 3.6, q.y); c.closePath(); c.fill();
      }
    }
    // 有警觉的敌人
    for (const e of g.enemies) {
      if (e.dead || !e.alert) continue;
      const p = mp(e.x, e.z); c.fillStyle = '#ff5040'; c.beginPath(); c.arc(p.x, p.y, 3.2, 0, 6.2832); c.fill();
    }
    // 主角
    const p = mp(h.x, h.z);
    c.save(); c.translate(p.x, p.y); c.rotate(Math.atan2(fz - fx, fx + fz));
    c.fillStyle = '#ffffff'; c.beginPath(); c.moveTo(8, 0); c.lineTo(-5, 5); c.lineTo(-2, 0); c.lineTo(-5, -5); c.closePath(); c.fill();
    c.restore();
    // ---- 跟随放大窗（画在全图左下角，主角周围 ±17 米；第七批：世界放大，窗也跟着放大一点）----
    const IS = Math.round(S * 0.55), R = 17, ix = 4, iy = S - IS - 4, zs = IS / (R * 2 * 1.4142 + 3), zo = IS / 2;
    const hx = h.x, hz = h.z;
    c.save();
    c.beginPath(); c.rect(ix, iy, IS, IS); c.clip();
    c.fillStyle = 'rgba(6,10,16,0.92)'; c.fillRect(ix, iy, IS, IS);
    c.setTransform(k * zs, -k * zs, k * zs, k * zs, ix + zo - k * zs * (hx + hz), iy + zo - k * zs * (hz - hx));
    for (const sd of g.world.solids) {
      if (!sd.sight) continue;
      c.fillStyle = sd.h > 3 ? 'rgba(160,170,186,0.9)' : 'rgba(118,128,144,0.75)';
      c.fillRect(sd.x0, sd.z0, sd.x1 - sd.x0, sd.z1 - sd.z0);
    }
    c.fillStyle = '#e8c060';
    for (const ct of g.containers) {
      if (ct.done || ct.isCorpse) continue;
      if (Math.abs(ct.x - hx) > R || Math.abs(ct.z - hz) > R) continue;
      c.fillRect(ct.x - 1.1, ct.z - 1.1, 2.2, 2.2);
    }
    for (const e of g.enemies) {
      if (e.dead) continue;
      if (Math.abs(e.x - hx) > R || Math.abs(e.z - hz) > R) continue;
      c.fillStyle = e.alert ? '#ff5040' : 'rgba(255,120,90,0.6)';
      c.beginPath(); c.arc(e.x, e.z, 1.3, 0, 6.2832); c.fill();
    }
    c.setTransform(1, 0, 0, 1, 0, 0);
    c.save(); c.translate(ix + zo, iy + zo); c.rotate(Math.atan2(fz - fx, fx + fz));
    c.fillStyle = '#ffffff'; c.beginPath(); c.moveTo(9, 0); c.lineTo(-6, 5.5); c.lineTo(-2, 0); c.lineTo(-6, -5.5); c.closePath(); c.fill();
    c.restore();
    c.restore();
    c.strokeStyle = 'rgba(232,201,138,0.6)'; c.lineWidth = 2; c.strokeRect(ix, iy, IS, IS);
  }
}