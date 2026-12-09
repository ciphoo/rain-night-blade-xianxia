import * as THREE from 'three';

/* ============================================================
 * 界面层：HUD / 飘字 / 虚拟摇杆 / 按钮 / 标题 / 增益卡 / 结算
 * ============================================================ */
const $ = (id) => document.getElementById(id);
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const NUM = '一二三四五';
const HINT = {
  move: ['拖动屏幕左侧 · 移动', 'W A S D · 移动'],
  atk: ['连点「斩」· 三段连斩', 'J 或 鼠标左键 · 三段连斩'],
  dash: ['「闪」冲刺斩穿敌人 · 闪过攻击会触发子弹时间', '空格 或 K · 冲刺斩穿敌人'],
  keg: ['斩开火药桶 · 炸翻一片', '斩开火药桶 · 炸翻一片']
};

export class UI {
  constructor(gfx) {
    this.gfx = gfx; this.input = { x: 0, z: 0 }; this.on = {};
    this.act = 0; this.actName = '';
    this.touch = ('ontouchstart' in window) || (navigator.maxTouchPoints || 0) > 0;
    const ids = ['hud', 'hp', 'it', 'act', 'combo', 'boss', 'bossBar', 'poem', 'banner', 'floats', 'arrows', 'hint', 'ghost', 'stick', 'knob', 'pad', 'bAtk', 'bDash', 'bUlt', 'title', 'cards', 'over', 'pause', 'pauseBox', 'pGo', 'pMute', 'pRetry', 'fade', 'shield', 'keys', 'sub', 'lbT', 'lbB', 'bossCard'];
    this.el = {};
    for (const id of ids) this.el[id] = $(id);
    this.itFill = this.el.it.firstElementChild;
    this.bossFill = this.el.bossBar.firstElementChild;
    this.arrowEls = [...this.el.arrows.children];
    this._v = new THREE.Vector3();
    this.keys = {}; this.stickId = -1; this.sx = 0; this.sy = 0;
    this.floats = [];
    this._last = { hp: -1, max: -1, it: -1, combo: -1, boss: -2, dash: -1, shield: null };
    this.el.keys.innerHTML = this.touch
      ? '左手拖动 = 移动　·　斩 = 三段连斩　·　闪 = 冲刺斩穿　·　绝 = 剑意大招'
      : 'W A S D 移动　·　J / 左键 连斩　·　空格 / K / 右键 一闪　·　L / E 绝招　·　P 暂停';
    this._bind();
  }
  _bind() {
    const st = this.el.stick, kn = this.el.knob, R = 58;
    const blocked = (t) => t && t.closest && t.closest('button,.card,#title,#over,#pauseBox');
    window.addEventListener('pointerdown', (e) => {
      if (blocked(e.target)) return;
      if (e.pointerType === 'mouse') { if (e.button === 0) { this.on.atk && this.on.atk(); } else if (e.button === 2) { this.on.dash && this.on.dash(); } return; }
      if (this.stickId < 0 && e.clientX < window.innerWidth * 0.62) {
        this.stickId = e.pointerId; this.sx = e.clientX; this.sy = e.clientY;
        st.style.left = e.clientX + 'px'; st.style.top = e.clientY + 'px'; st.classList.remove('hide');
        kn.style.transform = 'translate(-50%,-50%)';
        this.el.ghost.classList.add('hide');
      }
    }, { passive: false });
    window.addEventListener('pointermove', (e) => {
      if (e.pointerId !== this.stickId) return;
      let dx = e.clientX - this.sx, dy = e.clientY - this.sy; const l = Math.hypot(dx, dy);
      if (l > R) { dx *= R / l; dy *= R / l; }
      kn.style.transform = 'translate(calc(-50% + ' + dx + 'px), calc(-50% + ' + dy + 'px))';
      this.input.x = dx / R; this.input.z = dy / R;
    });
    const end = (e) => { if (e.pointerId !== this.stickId) return; this.stickId = -1; this.input.x = 0; this.input.z = 0; st.classList.add('hide'); };
    window.addEventListener('pointerup', end); window.addEventListener('pointercancel', end);
    window.addEventListener('contextmenu', (e) => e.preventDefault());
    const tap = (el, fn) => el.addEventListener('pointerdown', (e) => { e.preventDefault(); e.stopPropagation(); fn(e); });
    tap(this.el.bAtk, () => this.on.atk && this.on.atk());
    tap(this.el.bDash, () => this.on.dash && this.on.dash());
    tap(this.el.bUlt, () => this.on.ult && this.on.ult());
    tap(this.el.title, () => this.on.start && this.on.start());
    tap(this.el.pause, () => this.on.pause && this.on.pause(true));
    tap(this.el.pGo, () => this.on.pause && this.on.pause(false));
    tap(this.el.pMute, () => { const m = this.on.mute ? this.on.mute() : false; this.el.pMute.textContent = m ? '开声' : '静音'; });
    tap(this.el.pRetry, () => { this.on.pause && this.on.pause(false); this.on.retry && this.on.retry(); });
    window.addEventListener('keydown', (e) => {
      if (e.repeat) return;
      const k = e.code; this.keys[k] = true;
      if (k === 'KeyJ') { this.on.atk && this.on.atk(); }
      else if (k === 'Space' || k === 'KeyK') { e.preventDefault(); this.on.dash && this.on.dash(); }
      else if (k === 'KeyL' || k === 'KeyE') { this.on.ult && this.on.ult(); }
      else if (k === 'KeyP' || k === 'Escape') { this.on.pause && this.on.pause(); }
      else if (k === 'Enter') { this.on.enter && this.on.enter(); }
      this._keys();
    });
    window.addEventListener('keyup', (e) => { this.keys[e.code] = false; this._keys(); });
    window.addEventListener('blur', () => { this.keys = {}; this._keys(); });
  }
  _keys() {
    if (this.stickId >= 0) return;
    const K = this.keys; let x = 0, z = 0;
    if (K.KeyA || K.ArrowLeft) x -= 1;
    if (K.KeyD || K.ArrowRight) x += 1;
    if (K.KeyW || K.ArrowUp) z -= 1;
    if (K.KeyS || K.ArrowDown) z += 1;
    this.input.x = x; this.input.z = z;
  }

  /* ---------- HUD ---------- */
  setAct(i, name) { this.act = i; this.actName = name; this.el.act.textContent = '第' + NUM[i] + '幕 · ' + name; }
  setHP(hp, max) {
    const L = this._last; if (hp === L.hp && max === L.max) return; L.hp = hp; L.max = max;
    const box = this.el.hp;
    while (box.children.length < max) box.appendChild(document.createElement('i'));
    while (box.children.length > max) box.removeChild(box.lastChild);
    for (let i = 0; i < max; i++) box.children[i].className = i < hp ? 'on' : '';
  }
  setIntent(v) {
    const k = Math.round(v); if (k === this._last.it) return; this._last.it = k;
    this.itFill.style.width = k + '%'; this.el.it.classList.toggle('full', k >= 100); this.el.bUlt.classList.toggle('ready', k >= 100);
  }
  setCombo(n) { if (n === this._last.combo) return; this._last.combo = n; this.el.combo.textContent = n > 1 ? n + ' 连斩' : ''; }
  setDash(f) { const k = Math.round(clamp(f, 0, 1) * 24); if (k === this._last.dash) return; this._last.dash = k; this.el.bDash.style.setProperty('--cd', (1 - k / 24).toFixed(3)); }
  setShield(b) { if (b === this._last.shield) return; this._last.shield = b; this.el.shield.classList.toggle('on', !!b); }
  setBoss(f) {
    if (f === this._last.boss) return; this._last.boss = f;
    this.el.boss.classList.toggle('hide', f < 0);
    if (f >= 0) this.bossFill.style.width = (clamp(f, 0, 1) * 100).toFixed(1) + '%';
  }
  _replay(el, cls) { el.classList.remove(cls); void el.offsetWidth; el.classList.add(cls); }
  showIntro(i, name, poem) {
    this.el.poem.innerHTML = '<div class="t">第' + NUM[i] + '幕 · ' + name + '</div><div class="p">' + poem.split('　').map(p => '<div>' + p + '</div>').join('') + '</div>';
    this._replay(this.el.poem, 'show');
    this.el.hud.classList.remove('hide'); this.el.pad.classList.remove('hide');
  }
  banner(text) { this.el.banner.textContent = text; this._replay(this.el.banner, 'show'); }
  hidePoem() { this.el.poem.classList.remove('show'); }
  /* ---------- 电影化：字幕 / 黑边 / 名牌 / 隐藏 HUD ---------- */
  subtitle(text, dur) { this.el.sub.textContent = text; this.el.sub.classList.add('on'); this._sub = dur || 2.6; }
  letterbox(on) { this.el.lbT.classList.toggle('on', !!on); this.el.lbB.classList.toggle('on', !!on); }
  setCine(on) {
    this.el.hud.classList.toggle('cine', !!on); this.el.pad.classList.toggle('cine', !!on);
    if (on) { this.el.hint.classList.add('hide'); this.el.ghost.classList.add('hide'); this.stickId = -1; this.input.x = 0; this.input.z = 0; this.el.stick.classList.add('hide'); }
  }
  bossCard(name, sub) { this.el.bossCard.innerHTML = '<div class="n">' + name + '</div><div class="s">' + sub + '</div>'; this._replay(this.el.bossCard, 'show'); }
  fade(on) { this.el.fade.classList.toggle('on', !!on); }
  hint(kind, touch) {
    if (!kind) { this.el.hint.classList.add('hide'); this.el.ghost.classList.add('hide'); return; }
    this.el.hint.textContent = HINT[kind][touch ? 0 : 1]; this.el.hint.classList.remove('hide');
    this.el.ghost.classList.toggle('hide', kind !== 'move' || !touch);
  }

  /* ---------- 飘字 / 屏外箭头 ---------- */
  project(x, y, z) {
    const v = this._v.set(x, y, z).project(this.gfx.camera);
    return { x: (v.x * 0.5 + 0.5) * this.gfx.w, y: (-v.y * 0.5 + 0.5) * this.gfx.h, behind: v.z > 1 };
  }
  float(text, x, y, z, cls) {
    if (this.floats.length >= 16) { const o = this.floats.shift(); o.el.remove(); }
    const bark = !!cls && cls.indexOf('bark') >= 0, p = this.project(x, y, z), el = document.createElement('div');
    el.className = 'fl ' + (cls || ''); el.textContent = text;
    el.style.left = clamp(p.x, 24, this.gfx.w - 24) + 'px'; el.style.top = clamp(p.y, 44, this.gfx.h - 44) + 'px';
    this.el.floats.appendChild(el); this.floats.push({ el, t: 0, life: bark ? 1.7 : 0.85 });
  }
  setArrows(list) {
    const W = this.gfx.w, H = this.gfx.h, mx = W / 2 - 44, my = H / 2 - 96;
    for (let i = 0; i < this.arrowEls.length; i++) {
      const el = this.arrowEls[i], a = list[i];
      if (!a) { if (el._on) { el.style.display = 'none'; el._on = false; } continue; }
      let dx = a.x - W / 2, dy = a.y - H / 2;
      if (a.behind) { dx = -dx; dy = Math.abs(dy) + H; }
      let k = 1;
      if (Math.abs(dx) > mx) k = Math.min(k, mx / Math.abs(dx));
      if (Math.abs(dy) > my) k = Math.min(k, my / Math.abs(dy));
      el.style.display = 'block'; el._on = true; el.className = a.boss ? 'boss' : '';
      el.style.transform = 'translate(' + (W / 2 + dx * k).toFixed(1) + 'px,' + (H / 2 + dy * k).toFixed(1) + 'px) rotate(' + Math.atan2(dy, dx).toFixed(3) + 'rad)';
    }
  }

  /* ---------- 增益卡 / 结算 / 暂停 ---------- */
  showCards(cards, cb) {
    const box = this.el.cards;
    box.innerHTML = '<div class="hd">择一而修</div><div class="row"></div>';
    const row = box.lastElementChild;
    cards.forEach((u, i) => {
      const d = document.createElement('button'); d.className = 'card';
      d.innerHTML = '<div class="ch">' + u.ch + '</div><div class="nm">' + u.name + '</div><div class="ds">' + u.desc + '</div>';
      d.addEventListener('pointerdown', (e) => { e.preventDefault(); e.stopPropagation(); this.on.click && this.on.click(); cb(i); });
      row.appendChild(d);
    });
    this.hint(null);
    box.classList.remove('hide');
  }
  hideCards() { this.el.cards.classList.add('hide'); this.el.cards.innerHTML = ''; }
  showOver(win, s, rank) {
    const o = this.el.over, mm = Math.floor(s.time / 60), ss = String(Math.floor(s.time % 60)).padStart(2, '0');
    o.innerHTML = win
      ? '<div class="big">雨歇天明</div><div class="rank">' + rank + '</div><div class="st">斩敌 ' + s.kills + ' · 最高连斩 ' + s.combo + '<br>负伤 ' + s.hurt + ' · 身死 ' + s.deaths + ' 次 · 用时 ' + mm + ':' + ss + '</div><div class="pm">谁能书阁下　白首太玄经</div><button id="again">再闯江湖</button>'
      : '<div class="big red">身死</div><div class="st">第' + NUM[this.act] + '幕 · ' + this.actName + '</div><button id="again">重闯此幕</button>';
    this.hint(null);
    this.el.hud.classList.add('hide'); this.el.pad.classList.add('hide');
    o.classList.toggle('win', !!win);
    o.classList.remove('hide');
    $('again').addEventListener('pointerdown', (e) => { e.preventDefault(); e.stopPropagation(); if (win) { this.on.again && this.on.again(); } else { this.on.retry && this.on.retry(); } });
  }
  hideOver() { this.el.over.classList.add('hide'); this.el.over.innerHTML = ''; }
  hideTitle() { this.el.title.classList.add('hide'); }
  setPause(p) { this.el.pauseBox.classList.toggle('hide', !p); this.el.hint.style.visibility = p ? 'hidden' : ''; this.el.ghost.style.visibility = p ? 'hidden' : ''; }
  frame(rdt) {
    this.gfx.camera.updateMatrixWorld();
    for (let i = this.floats.length - 1; i >= 0; i--) { const f = this.floats[i]; f.t += rdt; if (f.t > f.life) { f.el.remove(); this.floats.splice(i, 1); } }
    if (this._sub > 0) { this._sub -= rdt; if (this._sub <= 0) this.el.sub.classList.remove('on'); }
  }
}
