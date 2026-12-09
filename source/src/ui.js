import * as THREE from 'three';
import { Input } from './iso.js';
import { ITEMS, RAR, bagOf, sellPrice, buyPrice, BUY, UPG } from './items.js';
import { DIFF } from './game.js';
import { CONT } from './map.js';

// ============================================================
// 界面：标题 / 营地（出战·仓库·行商·营帐）/ 局内 HUD / 行囊 / 结算
// + 输入接线（浮动摇杆、斩 闪 搜 药 囊、键盘鼠标）
// ============================================================
const $ = (id) => document.getElementById(id);
const show = (el, on) => el.classList.toggle('hide', !on);
const fmt = (s) => { s = Math.max(0, Math.ceil(s)); return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0'); };
const coarse = () => !!(window.matchMedia && window.matchMedia('(pointer: coarse)').matches) || (navigator.maxTouchPoints || 0) > 0;
const isEq = (d) => d.c === 'weapon' || d.c === 'armor' || d.c === 'charm';

function chip(id, attrs, cls) {
  const d = ITEMS[id];
  return '<button class="it r' + d.r + (cls ? ' ' + cls : '') + '"' + (attrs ? ' ' + attrs : '') + ' style="--rc:' + RAR[d.r].c + '"><b>' + d.g + '</b><i>' + d.n + '</i></button>';
}
function empty(t) { return '<div class="it empty"><b>空</b><i>' + t + '</i></div>'; }
function gridHTML(bag, act, sel) {
  let h = '<div class="grid" style="padding-bottom:' + (bag.rows / bag.cols * 100) + '%">';
  bag.items.forEach((it, i) => {
    const d = ITEMS[it.id];
    h += '<button class="it r' + d.r + (sel === i ? ' sel' : '') + '" data-act="' + act + '" data-i="' + i + '" style="--rc:' + RAR[d.r].c + ';left:' + (it.x / bag.cols * 100) + '%;top:' + (it.y / bag.rows * 100) + '%;width:' + (it.w / bag.cols * 100) + '%;height:' + (it.h / bag.rows * 100) + '%"><b>' + d.g + '</b><i>' + d.n + '</i></button>';
  });
  return h + '</div>';
}

export class UI {
  constructor(gfx) {
    this.gfx = gfx; this.input = new Input(); this.on = {}; this.game = null; this.paused = false;
    this._v = new THREE.Vector3(); this._p = { x: 0, y: 0, ok: false };
    this.floats = []; this.marks = []; this.arrows = [];
    this.tab = 'raid'; this.sel = null; this.diff = 'chuang'; this.bagOpen = false; this.bagSel = -1; this.bagDirty = true;
    this.hintT = 0; this.miniT = 0; this._nearC = null;
    this._hp = -1; this._tl = -1; this._bu = ''; this._val = -1; this._hc = -1; this._ns = ''; this._pr = -3; this._lab = ''; this._cd = -1;
    const mk = $('marks');
    for (let i = 0; i < 36; i++) { const el = document.createElement('i'); el.className = 'mk'; el.textContent = '!'; mk.appendChild(el); this.marks.push(el); }
    const ar = $('arrows');
    for (let i = 0; i < 9; i++) { const el = document.createElement('div'); el.className = 'arw'; el.innerHTML = '<i></i><b></b>'; ar.appendChild(el); this.arrows.push(el); }
    this._wire();
    $('keys').textContent = coarse() ? '左半屏拖动走位 · 按住「斩」出刀 ·「闪」躲红圈 ·「搜」搜刮 ·「药」疗伤' : 'WASD 走位 · J / 鼠标左键 出刀 · 空格 闪避 · E 搜刮 · Q 服药 · Tab 行囊';
  }

  // ---------------- 输入接线 ----------------
  _wire() {
    const cv = $('c'), I = this.input, st = I.stick;
    const place = () => { const el = $('stick'); el.style.transform = 'translate(' + st.x0 + 'px,' + st.y0 + 'px)'; };
    cv.addEventListener('pointerdown', (e) => {
      const g = this.game; if (!g || g.state !== 'raid' || this.paused) return;
      if (e.pointerType === 'mouse') {
        I.mouse.x = e.clientX; I.mouse.y = e.clientY; I.mouse.moved = I.t;
        if (e.button === 0) { I.mouse.down = true; I.atk = true; } else if (e.button === 2) I.dash = true;
        return;
      }
      I.touch = true; if (!show($('pad'), true) && false) show($('pad'), true);
      if (st.on || e.clientX > window.innerWidth * 0.62) return;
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
    hold('bAtk', () => { I.atk = true; }, () => { I.atk = false; });
    hold('bDash', () => { I.dash = true; });
    hold('bSearch', () => { I.search = true; });
    hold('bHeal', () => { I.heal = true; });
    hold('bBag', () => this.toggleBag());
    $('pause').addEventListener('click', () => { if (this.on.pause) this.on.pause(); });
    $('title').addEventListener('click', () => { if (this.on.start) this.on.start(); });
    $('ui').addEventListener('click', (e) => { const el = e.target.closest('[data-act]'); if (el && !el.disabled) this._act(el.dataset.act, el.dataset); });
    window.addEventListener('keydown', (e) => {
      if (e.code === 'Tab' || e.code === 'Space') e.preventDefault();
      if (e.repeat) return;
      I.keys[e.code] = true;
      const g = this.game, s = g ? g.state : 'title';
      if (e.code === 'Tab' || e.code === 'KeyB') { if (s === 'raid') this.toggleBag(); }
      else if (e.code === 'Space') { if (s === 'raid') I.dash = true; else if (s === 'title') this.on.start && this.on.start(); }
      else if (e.code === 'KeyJ' || e.code === 'KeyK') { if (s === 'raid') I.atk = true; }
      else if (e.code === 'KeyE' || e.code === 'KeyF') { if (s === 'raid') I.search = true; }
      else if (e.code === 'KeyQ' || e.code === 'KeyH') { if (s === 'raid') I.heal = true; }
      else if (e.code === 'Escape' || e.code === 'KeyP') { if (s === 'raid') { if (this.bagOpen) this.toggleBag(false); else if (this.on.pause) this.on.pause(); } }
      else if (e.code === 'Enter') { if (s === 'title') this.on.start && this.on.start(); }
    });
    window.addEventListener('keyup', (e) => { I.keys[e.code] = false; if (e.code === 'KeyJ' || e.code === 'KeyK') I.atk = false; });
    window.addEventListener('blur', () => { I.keys = {}; I.atk = false; I.mouse.down = false; st.on = false; st.dx = st.dy = 0; show($('stick'), false); });
  }

  // ---------------- 界面切换 ----------------
  showCamp() {
    show($('title'), false); show($('hud'), false); show($('pad'), false); show($('result'), false); show($('bagPanel'), false); show($('stick'), false);
    this.bagOpen = false; this.floats.forEach((f) => f.el.remove()); this.floats.length = 0;
    show($('camp'), true); this.renderCamp();
  }
  showRaid() {
    show($('title'), false); show($('camp'), false); show($('result'), false); show($('pauseBox'), false); show($('bagPanel'), false);
    show($('hud'), true); show($('pad'), this.input.touch || coarse());
    this.bagOpen = false; this.bagSel = -1; this.bagDirty = true; this._nearC = null;
    this._hp = -1; this._tl = -1; this._bu = ''; this._val = -1; this._hc = -1; this._ns = ''; this._pr = -3; this._cd = -1;
    this.floats.forEach((f) => f.el.remove()); this.floats.length = 0;
  }
  setPause(p) { this.paused = p; show($('pauseBox'), p); }
  toggleBag(on) {
    if (this.game.state !== 'raid') return;
    this.bagOpen = on === undefined ? !this.bagOpen : on; this.bagSel = -1;
    show($('bagPanel'), this.bagOpen); this.renderBag(); this.on.click && this.on.click();
  }

  // ---------------- 营地 ----------------
  renderCamp() {
    const g = this.game, m = g.meta, st = g.stats, bag = bagOf(m);
    const tabs = [['raid', '出战'], ['stash', '仓库'], ['trade', '行商'], ['tent', '营帐']];
    let h = '<div class="campBox"><div class="campHead"><div class="ct">雨夜刀</div><div class="cs"><span class="sil">银 ' + m.silver + '</span>出击 ' + m.st.raids + ' · 撤离 ' + m.st.out + ' · 身死 ' + m.st.dead + '<br>斩敌 ' + m.st.kills + ' · 单趟最高 ¥' + m.st.best + '</div></div>';
    h += '<div class="tabs">' + tabs.map((t) => '<button data-act="tab" data-k="' + t[0] + '"' + (this.tab === t[0] ? ' class="on"' : '') + '>' + t[1] + '</button>').join('') + '</div>';
    h += '<div class="campBody">' + (this.tab === 'raid' ? this._tabRaid(m, st, bag) : this.tab === 'stash' ? this._tabStash(m, bag) : this.tab === 'trade' ? this._tabTrade(m) : this._tabTent(m)) + '</div>';
    // 出战按钮固定在底部：手机横屏下营地内容要滚动，按钮不能被滚到屏幕外
    if (this.tab === 'raid') h += '<div class="campFoot"><button class="go" data-act="go">夜探黑风寨</button></div>';
    h += '</div>';
    $('camp').innerHTML = h;
  }
  _tabRaid(m, st, bag) {
    let h = '<div class="diffRow">';
    for (const d of DIFF) h += '<button class="diff' + (this.diff === d.id ? ' on' : '') + '" data-act="diff" data-k="' + d.id + '"><div class="dn">' + d.n + '</div><div class="dd">' + d.d + '</div><div class="dm">时限 ' + fmt(d.time) + ' · 货价 ×' + d.loot + '</div></button>';
    h += '</div><div class="load"><div class="lt">此行装备</div><div class="lrow">' + chip(m.equip.weapon) + chip(m.equip.armor) + (m.equip.charm[0] ? chip(m.equip.charm[0]) : empty('秘籍')) + (m.equip.charm[1] ? chip(m.equip.charm[1]) : empty('秘籍')) + '</div>';
    let heal = 0; for (const it of bag.items) { const d = ITEMS[it.id]; if (d.c === 'use' && d.use !== 'haste') heal++; }
    h += '<div class="lstat">气血 ' + st.maxHp + ' · 刀伤 ' + st.dmg.toFixed(1) + ' · 暴击 ' + Math.round(st.crit * 100) + '% · 减伤 ' + Math.round(st.red * 100) + '% · 闪避冷却 ' + st.dashCd.toFixed(2) + ' 秒</div>';
    h += '<div class="lstat">行囊 ' + bag.items.length + ' 件 · 占 ' + bag.used() + '/' + bag.cap() + ' 格 · 伤药 ' + heal + ' 件（去「仓库」调整）</div></div>';
    h += '<div class="tip">从南边竹林摸进去，搜刮容器，在天亮前赶到撤离点（东篱 / 西径 / 寨后密道）。<br>撤离成功：行囊原样带回。身死或天亮被围：行囊与身上装备全丢。</div>';
    return h;
  }
  _tabStash(m, bag) {
    const s = this.sel;
    const slot = (t, id, sk, k) => id ? chip(id, 'data-act="slot" data-s="' + sk + '" data-k="' + k + '"', s && s.w === 'eq' && s.s === sk && s.k === k ? 'sel' : '') : empty(t);
    let h = '<div class="sec">装备</div><div class="eqRow">' + slot('兵器', m.equip.weapon, 'weapon', 0) + slot('护具', m.equip.armor, 'armor', 0) + slot('秘籍', m.equip.charm[0], 'charm', 0) + slot('秘籍', m.equip.charm[1], 'charm', 1) + '</div>';
    h += '<div class="sec">行囊 <span class="dim">' + bag.used() + '/' + bag.cap() + ' 格 · 带入局内</span></div>' + gridHTML(bag, 'pick', s && s.w === 'bag' ? s.i : -1) + '<div class="dim" style="text-align:center;margin-top:4px">行囊</div>';
    h += '<div class="sec">仓库 <span class="dim">' + m.stash.length + ' 件 · 身死也不会丢</span></div><div class="stash">';
    m.stash.forEach((id, i) => { h += chip(id, 'data-act="pick" data-w="stash" data-i="' + i + '"', s && s.w === 'stash' && s.i === i ? 'sel' : ''); });
    h += m.stash.length ? '</div>' : '<span class="dim">空</span></div>';
    return h + this._det(m);
  }
  _det(m) {
    const s = this.sel; if (!s) return '<div class="tip">点一件物品查看</div>';
    let id = null, from = '';
    if (s.w === 'eq') { id = s.s === 'charm' ? m.equip.charm[s.k] : m.equip[s.s]; from = 'eq'; } else { id = m[s.w][s.i]; from = s.w; }
    if (!id) return '';
    const d = ITEMS[id]; let btns = '';
    if (from === 'eq') { if (id !== 'cleaver' && id !== 'cloth') btns += '<button data-act="unequip" data-s="' + s.s + '" data-k="' + s.k + '">卸下</button>'; }
    else {
      if (isEq(d)) btns += '<button data-act="equip" data-k="' + id + '" data-w="' + from + '">装备</button>';
      if (d.c === 'pack') btns += '<button data-act="pack" data-k="' + id + '">使用</button>';
      if (from === 'stash' && !isEq(d) && d.c !== 'pack') btns += '<button data-act="move" data-k="' + id + '" data-w="stash" data-t="bag">带上</button>';
      if (from === 'bag') btns += '<button data-act="move" data-k="' + id + '" data-w="bag" data-t="stash">存入</button>';
      btns += '<button data-act="sell" data-k="' + id + '" data-w="' + from + '">卖 ¥' + sellPrice(m, id) + '</button>';
    }
    return '<div class="det" style="--rc:' + RAR[d.r].c + '"><div class="dn2">' + d.n + '</div><div class="dd2">' + d.d + ' · 估值 ¥' + d.v + '</div>' + btns + '</div>';
  }
  _tabTrade(m) {
    let h = '<div class="sec">买入 <span class="dim">银 ' + m.silver + '</span></div><div class="shop">';
    for (const id of BUY) h += '<div class="si"><div class="sn">' + ITEMS[id].n + '</div><div class="sd">' + ITEMS[id].d + '</div><button data-act="buy" data-k="' + id + '"' + (m.silver < buyPrice(id) ? ' disabled' : '') + '>买 ¥' + buyPrice(id) + '</button></div>';
    h += '</div><div class="sec">卖出 <button class="mini" data-act="sellAll">全卖财货</button></div><div class="shop">';
    let n = 0;
    for (const w of ['bag', 'stash']) m[w].forEach((id) => {
      n++; h += '<div class="si"><div class="sn">' + ITEMS[id].n + '<div class="dim">' + (w === 'bag' ? '行囊' : '仓库') + '</div></div><div class="sd">' + ITEMS[id].d + '</div><button data-act="sell" data-k="' + id + '" data-w="' + w + '">卖 ¥' + sellPrice(m, id) + '</button></div>';
    });
    return h + (n ? '</div>' : '<div class="dim">行囊和仓库里都没有可卖的东西</div>');
  }
  _tabTent(m) {
    let h = '<div class="sec">营帐 <span class="dim">银 ' + m.silver + '</span></div><div class="shop">';
    for (const u of UPG) {
      const lv = m.up[u.id], max = u.cost.length; let pips = '';
      for (let i = 0; i < max; i++) pips += i < lv ? '●' : '○';
      h += '<div class="si"><div class="sn">' + u.n + '<div class="pips">' + pips + '</div></div><div class="sd">' + u.d + '</div>' + (lv < max ? '<button data-act="up" data-k="' + u.id + '"' + (m.silver < u.cost[lv] ? ' disabled' : '') + '>升级 ¥' + u.cost[lv] + '</button>' : '<span class="dim">已满</span>') + '</div>';
    }
    return h + '</div><div class="sec">存档</div><div class="tip"><button class="mini danger" data-act="reset">清空存档重来</button></div>';
  }
  _act(act, d) {
    const g = this.game, m = g.meta, click = () => { this.on.click && this.on.click(); };
    switch (act) {
      case 'tab': this.tab = d.k; this.sel = null; this.renderCamp(); click(); break;
      case 'diff': this.diff = d.k; this.renderCamp(); click(); break;
      case 'go': if (this.on.go) this.on.go(this.diff); break;
      case 'pick': this.sel = { w: d.w, i: +d.i }; this.renderCamp(); click(); break;
      case 'slot': this.sel = { w: 'eq', s: d.s, k: +d.k }; this.renderCamp(); click(); break;
      case 'unequip': g.campAct('unequip', d.s, +d.k); this.sel = null; this.renderCamp(); break;
      case 'equip': g.campAct('equip', d.k, d.w); this.sel = null; this.renderCamp(); break;
      case 'move': g.campAct('move', d.k, d.w, d.t); this.sel = null; this.renderCamp(); break;
      case 'pack': g.campAct('pack', d.k); this.sel = null; this.renderCamp(); break;
      case 'sell': g.campAct('sell', d.k, d.w); this.sel = null; this.renderCamp(); break;
      case 'sellAll': g.campAct('sellAll'); this.renderCamp(); break;
      case 'buy': g.campAct('buy', d.k); this.renderCamp(); break;
      case 'up': g.campAct('upgrade', d.k); this.renderCamp(); break;
      case 'reset': if (window.confirm('清空存档？银两、仓库、升级都会没。')) { g.campAct('reset'); this.sel = null; this.renderCamp(); } break;
      case 'camp': if (this.on.camp) this.on.camp(); break;
      case 'rsell': g.sellValuables(); if (this.on.camp) this.on.camp(); break;
      case 'resume': if (this.on.pause) this.on.pause(false); break;
      case 'abandon': if (this.on.pause) this.on.pause(false); g.abandon(); break;
      case 'mute': { const muted = this.on.mute ? this.on.mute() : false; $('pMute').textContent = muted ? '开声' : '静音'; break; }
      case 'bagclose': this.toggleBag(false); break;
      case 'ritem': this.bagSel = +d.i; this.renderBag(); click(); break;
      case 'ruse': g.raidUse(+d.i); this.bagSel = -1; this.renderBag(); break;
      case 'rdrop': g.raidDrop(+d.i); this.bagSel = -1; this.renderBag(); break;
      case 'requip': g.raidEquip(+d.i); this.bagSel = -1; this.renderBag(); break;
    }
  }

  // ---------------- 局内行囊 ----------------
  renderBag() {
    const g = this.game, b = g.bag, m = g.meta;
    let s = '<div class="bpHead"><span>行囊 ' + b.used() + '/' + b.cap() + ' 格 · 本局估值 ¥' + g.stat.value + '</span><button data-act="bagclose">×</button></div>';
    s += '<div class="eqRow" style="margin-bottom:10px">' + chip(m.equip.weapon) + chip(m.equip.armor) + (m.equip.charm[0] ? chip(m.equip.charm[0]) : empty('秘籍')) + (m.equip.charm[1] ? chip(m.equip.charm[1]) : empty('秘籍')) + '</div>';
    s += gridHTML(b, 'ritem', this.bagSel);
    const it = b.items[this.bagSel];
    if (it) {
      const d = ITEMS[it.id], i = this.bagSel;
      s += '<div class="bpSel" style="--rc:' + RAR[d.r].c + '"><div class="bn">' + d.n + '</div><div class="bd">' + d.d + ' · 估值 ¥' + d.v + '</div><div class="ba">' + (d.c === 'use' ? '<button data-act="ruse" data-i="' + i + '">使用</button>' : '') + (isEq(d) ? '<button data-act="requip" data-i="' + i + '">装备</button>' : '') + '<button data-act="rdrop" data-i="' + i + '">丢弃</button></div></div>';
    } else s += '<div class="bpTip">点物品：使用 / 装备 / 丢弃腾格子<br>局内不暂停，留意周围</div>';
    $('bagPanel').innerHTML = s; this.bagDirty = false;
  }

  // ---------------- 结算 ----------------
  showResult(r) {
    const t = r.out ? '全身而退' : (r.why === 'dawn' ? '天亮被围' : r.why === 'quit' ? '弃刀而逃' : '身死');
    let h = '<div class="rs ' + (r.out ? 'win' : 'lose') + '"><div class="rt">' + t + '</div>';
    h += '<div class="rstat">估值 <b>¥' + r.value + '</b> · 斩敌 <b>' + r.kills + '</b> · 搜刮 <b>' + r.looted + '</b> 处 · 用时 <b>' + fmt(r.time) + '</b></div>';
    if (r.out) {
      h += '<div class="rsub">行囊原样带回</div><div class="rlist">' + r.got.map((id) => chip(id)).join('') + (r.got.length ? '' : '<span class="dim">这一趟空手而归</span>') + '</div>';
    } else {
      h += '<div class="rsub">遗失 ' + r.lost.length + ' 件，身上只剩柴刀布衣</div><div class="rlist">' + r.lost.map((id) => chip(id, '', 'lost')).join('') + (r.lost.length ? '' : '<span class="dim">还好行囊是空的</span>') + '</div>';
    }
    h += (r.out && r.got.some((id) => ITEMS[id].c === 'val') ? '<button data-act="rsell">全部变卖</button>' : '') + '<button data-act="camp">回营地</button></div>';
    $('result').innerHTML = h;
    show($('result'), true); show($('pad'), false); show($('bagPanel'), false); show($('stick'), false); this.bagOpen = false;
  }

  // ---------------- 局内提示 ----------------
  banner(t) { const el = $('banner'); el.textContent = t; el.classList.remove('show'); void el.offsetWidth; el.classList.add('show'); }
  zone(t) { const el = $('zone'); el.textContent = t; el.classList.remove('show'); void el.offsetWidth; el.classList.add('show'); }
  hint(t, dur) {
    const el = $('hint'), d = dur || 2;
    if (el.textContent !== t || this.hintT <= 0) { el.textContent = t; show(el, true); this.hintT = d; } else this.hintT = Math.max(this.hintT, d);
  }
  float(text, x, y, z, cls) {
    if (this.floats.length > 28) { const o = this.floats.shift(); o.el.remove(); }
    const p = this._proj(x, y, z, this._p); if (!p.ok) return;
    const el = document.createElement('div'); el.className = 'fl ' + cls; el.textContent = text;
    el.style.left = p.x.toFixed(1) + 'px'; el.style.top = p.y.toFixed(1) + 'px';
    $('floats').appendChild(el); this.floats.push({ el, life: 0.9, max: 0.9 });
  }
  _proj(x, y, z, out) {
    const v = this._v.set(x, y, z).project(this.gfx.camera);
    out.x = (v.x * 0.5 + 0.5) * this.gfx.w; out.y = (-v.y * 0.5 + 0.5) * this.gfx.h; out.ok = v.z > -1 && v.z < 1;
    return out;
  }

  // ---------------- 每帧 ----------------
  frame(rdt) {
    const g = this.game; if (!g) return;
    if (g.state !== 'title' && g.state !== 'camp') this._hud(rdt);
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
    const b = g.bag, bu = b.used() + '/' + b.cap();
    if (bu !== this._bu || g.stat.value !== this._val) { this._bu = bu; this._val = g.stat.value; $('bagInfo').innerHTML = '行囊 <b>' + bu + '</b> 格<br>估值 <b>¥' + g.stat.value + '</b>'; }
    const cd = h.dashCdMax > 0 ? Math.round(h.dashCd / h.dashCdMax * 50) / 50 : 0;
    if (cd !== this._cd) { this._cd = cd; $('bDash').style.setProperty('--cd', cd); }
    const hc = g.healCount();
    if (hc !== this._hc) { this._hc = hc; $('healN').textContent = hc; $('bHeal').style.opacity = hc ? 1 : 0.45; }
    const near = g.near, ns = near ? near.kind + (near.lock ? 'L' : '') : '';
    if (ns !== this._ns) {
      this._ns = ns; $('bSearch').classList.toggle('on', !!near);
      if (near && g.state === 'raid') this.hint((this.input.touch || coarse() ? '点「搜」翻 ' : '按 E 翻 ') + CONT[near.kind].n, 2.5);
    }
    let lab = '', pr = -1;
    if (h.state === 'search' && h.search) { lab = '搜刮 ' + CONT[h.search.c.kind].n; pr = h.search.t / h.search.dur; }
    else if (g.ex && g.exT > 0) { lab = '撤离中 · ' + g.ex.n; pr = g.exT; }
    if (pr >= 0) {
      if (this._pr === -2) show($('prog'), true);
      this._pr = -1;
      if (lab !== this._lab) { this._lab = lab; $('progLab').textContent = lab; }
      $('progBar').firstChild.style.width = (Math.min(1, pr) * 100).toFixed(1) + '%';
    } else if (this._pr !== -2) { this._pr = -2; show($('prog'), false); }
    if (this.hintT > 0) { this.hintT -= rdt; if (this.hintT <= 0) show($('hint'), false); }
    if (this.bagOpen && this.bagDirty) this.renderBag();
    this._marks(); this._arrows();
    this.miniT -= rdt; if (this.miniT <= 0) { this.miniT = 0.12; this._mini(); }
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
    if (g.state === 'raid') {
      for (const x of g.world.extracts) {
        if (x === g.ex || k >= 3) continue;
        const lock = x.need && !g.bag.has('token');
        this._arrow(A[k++], x.x, x.z, x.n + ' ' + Math.round(Math.hypot(x.x - h.x, x.z - h.z)) + 'm' + (lock ? ' ·需令' : ''), 'arw');
      }
      for (const e of g.enemies) { if (e.dead || !e.alert || n >= 5 || k >= A.length) continue; this._arrow(A[k++], e.x, e.z, null, 'arw en'); n++; }
    }
    for (; k < A.length; k++) if (A[k].style.display !== 'none') A[k].style.display = 'none';
  }
  _mini() {
    const g = this.game, cv = $('mini'), c = cv.getContext('2d'), S = cv.width, k = Math.SQRT1_2, s = S / (72 * 1.4142 + 6), o = S / 2;
    c.setTransform(1, 0, 0, 1, 0, 0); c.clearRect(0, 0, S, S);
    c.setTransform(k * s, -k * s, k * s, k * s, o, o);
    c.fillStyle = 'rgba(8,13,20,0.74)'; c.fillRect(-36, -36, 72, 72);
    c.fillStyle = 'rgba(70,84,104,0.42)'; c.fillRect(-20, -34, 40, 22);
    c.fillStyle = 'rgba(40,70,44,0.35)'; c.fillRect(-36, 10, 72, 26);
    for (const sd of g.world.solids) {
      if (!sd.sight) continue;
      c.fillStyle = sd.h > 3 ? 'rgba(160,170,186,0.9)' : 'rgba(118,128,144,0.75)';
      c.fillRect(sd.x0, sd.z0, sd.x1 - sd.x0, sd.z1 - sd.z0);
    }
    c.setTransform(1, 0, 0, 1, 0, 0);
    const mp = (x, z) => ({ x: o + s * k * (x + z), y: o + s * k * (z - x) });
    c.fillStyle = '#e8c060';
    for (const ct of g.containers) { if (ct.done) continue; const p = mp(ct.x, ct.z); c.fillRect(p.x - 2, p.y - 2, 4, 4); }
    c.lineWidth = 2.5;
    for (const x of g.world.extracts) {
      const p = mp(x.x, x.z), lock = x.need && !g.bag.has('token');
      c.strokeStyle = lock ? '#ff6a50' : '#7dffa0'; c.beginPath(); c.arc(p.x, p.y, 7, 0, 6.2832); c.stroke();
    }
    for (const e of g.enemies) {
      if (e.dead || !e.alert) continue;
      const p = mp(e.x, e.z); c.fillStyle = '#ff5040'; c.beginPath(); c.arc(p.x, p.y, 3.2, 0, 6.2832); c.fill();
    }
    const h = g.hero, p = mp(h.x, h.z), fx = Math.sin(h.yaw), fz = Math.cos(h.yaw);
    c.save(); c.translate(p.x, p.y); c.rotate(Math.atan2(fz - fx, fx + fz));
    c.fillStyle = '#ffffff'; c.beginPath(); c.moveTo(8, 0); c.lineTo(-5, 5); c.lineTo(-2, 0); c.lineTo(-5, -5); c.closePath(); c.fill();
    c.restore();
  }
}