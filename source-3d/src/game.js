import * as THREE from 'three';
import { Actor, HERO_ATK, EK } from './actors.js';
import { ARENA_R, Builder } from './world.js';
import { CamRig } from './cam.js';
import { Trail, Stains } from './fx.js';

// ============================================================
// 雨夜刀 3D —— 玩法核心
// 状态机：title → intro(演出) → play → clear(选增益) → … → ending / dead
// ============================================================

const TAU = Math.PI * 2;
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const lerp = (a, b, t) => a + (b - a) * t;
const rnd = (a, b) => a + Math.random() * (b - a);
const angDiff = (a, b) => { let d = (b - a) % TAU; if (d > Math.PI) d -= TAU; if (d < -Math.PI) d += TAU; return d; };
const turnTo = (a, b, k) => a + angDiff(a, b) * clamp(k, 0, 1);
const smooth = (u) => { u = clamp(u, 0, 1); return u * u * (3 - 2 * u); };
const _v1 = new THREE.Vector3();

export const ACTS = [
  { name: '竹林夜雨', poem: '赵客缦胡缨　吴钩霜雪明', waves: [[['bandit', 3]], [['bandit', 4], ['archer', 1]], [['bandit', 3], ['archer', 2]]] },
  { name: '荒村野店', poem: '银鞍照白马　飒沓如流星', kegs: [[5.5, 1.5], [-6.5, -3.5]], waves: [[['bandit', 3], ['gunner', 2]], [['archer', 3], ['bandit', 3]], [['gunner', 2], ['archer', 2], ['bandit', 3]], [['shield', 1], ['bandit', 4], ['gunner', 1]]] },
  { name: '断桥残灯', poem: '十步杀一人　千里不留行', kegs: [[-5.5, -3.5], [6.2, 1.0]], waves: [[['bandit', 5], ['archer', 2]], [['gunner', 3], ['archer', 3]], [['shield', 1], ['bandit', 5], ['gunner', 2]], [['shield', 1], ['bandit', 4], ['archer', 3]]] },
  { name: '山门石阶', poem: '三杯吐然诺　五岳倒为轻', kegs: [[0, -5.5], [-6.5, 2.5], [6.5, 2.5]], waves: [[['bandit', 4], ['archer', 2], ['gunner', 2]], [['shield', 1], ['gunner', 3], ['archer', 3]], [['bandit', 7], ['archer', 2], ['gunner', 2]], [['shield', 2], ['bandit', 5], ['gunner', 2]]] },
  { name: '黑风寨前', poem: '纵死侠骨香　不惭世上英', boss: true, kegs: [[-6.5, -4.5], [6.5, -4.5]] }
];
const ACT_NUM = ['一', '二', '三', '四', '五'];
const MUSIC = ['m_act0', 'm_act1', 'm_act2', 'm_act3'];
export const UPGRADES = [
  { id: 'swift', name: '快刀', ch: '疾', desc: '出刀更快，第三段斩伤害 +1' },
  { id: 'light', name: '轻功', ch: '轻', desc: '一闪冷却 −35%，冲刺更远' },
  { id: 'heal', name: '回春', ch: '愈', desc: '气血上限 +1，立刻回满' },
  { id: 'qi', name: '剑气', ch: '气', desc: '每第三刀放出一道剑气' },
  { id: 'iron', name: '铁衣', ch: '御', desc: '每 8 秒自动挡下一次伤害' },
  { id: 'thunder', name: '雷引', ch: '雷', desc: '每 5 秒一道雷劈向最近的敌人' },
  { id: 'break', name: '破甲', ch: '破', desc: '所有伤害 +1' },
  { id: 'insight', name: '见切', ch: '悟', desc: '子弹时间更长，闪避回满剑意' }
];
const COL = { slash: [0.75, 0.9, 1.0], white: [1, 1, 1], fire: [1.0, 0.5, 0.15], spark: [1.0, 0.85, 0.6], ink: [0.05, 0.02, 0.03], blood: [0.85, 0.04, 0.05], dust: [0.4, 0.46, 0.52], heal: [0.5, 1.0, 0.55] };
const BARK = {
  bandit: [[1, '有人闯寨！'], [3, '围住他！'], [4, '别让他跑了！'], [6, '上！']],
  archer: [[2, '放箭！']],
  fear: [5, '点子扎手！']
};
const TRAIL_COL = { hero: [0.7, 0.88, 1.25], bandit: [1.2, 0.6, 0.3], shield: [1.2, 0.7, 0.35], boss: [1.5, 0.4, 0.15] };

export class Game {
  constructor(gfx, world, fx, ui, audio, lib) {
    this.gfx = gfx; this.world = world; this.fx = fx; this.ui = ui; this.audio = audio; this.lib = lib;
    this.rig = new CamRig(gfx);
    this.stains = new Stains(gfx.scene, 56);
    this.state = 'title'; this.stateT = 0; this.act = 0; this.wave = 0;
    this.enemies = []; this.shots = []; this.pots = []; this.pickups = []; this.qis = []; this.waves = [];
    this.time = 0; this.hitStop = 0; this.slow = 0; this.dawn = 0; this.zoom = 1; this.zoomT = 1; this.fadeT = 0;
    this.input = ui.input;   // 与界面层共用同一个输入对象：摇杆 / 键鼠写这里，逻辑直接读
    this._w = { x: 0, z: 0 }; this._wi = { x: 0, z: 0 };
    this.cam = { x: 0, y: 0, z: 0, tx: 0, tz: 0 };
    this.focus = new THREE.Vector3();
    this.up = {}; this.tut = { stage: 0, t: 0, atk: 0, dash: 0, done: false };
    this.stats = { kills: 0, hurt: 0, deaths: 0, combo: 0, time: 0 };
    this.combo = 0; this.comboT = 0;
    this.spawnQueue = []; this.spawnT = 0; this.waveT = 0; this.thunderT = rnd(6, 12); this.thunderSfx = -1; this.addT = 0; this.cards = null;
    this.ctrl = false; this.barkT = 0; this.introT = 0; this.introDur = 0; this.seq = [];
    this.hero = this._makeHero();
    this.heroLight = gfx.lights.add(0, 1.3, 0, 0x9fc4ff, 3.0, 7.5, 0);
    this._mkPools();
    this.hero.P.x = 0; this.hero.P.z = 2; this.hero.P.yaw = Math.PI;
    this.ui.setAct(0, ACTS[0].name);
    this.audio.music('m_title');
  }
  // 延时事件（按当前状态的计时）
  _at(delay, fn) { this.seq.push({ t: this.stateT + delay, fn }); }
  _runSeq() {
    for (let i = this.seq.length - 1; i >= 0; i--) if (this.stateT >= this.seq[i].t) { const f = this.seq[i].fn; this.seq.splice(i, 1); f(); }
  }
  // 机器人测试用：给世界方向，走真实的（相机相对）输入通道
  moveWorld(wx, wz) { this.rig.toInput(wx, wz, this._wi); this.input.x = this._wi.x; this.input.z = this._wi.z; }

  // ---------------- 对象池 ----------------
  _mkPools() {
    this.arrowGeo = new THREE.BoxGeometry(0.045, 0.045, 1.05);
    this.arrowMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(2.6, 1.5, 0.7) });
    this.arrowMatMine = new THREE.MeshBasicMaterial({ color: new THREE.Color(1.1, 2.0, 3.0) });
    this.arrowPool = [];
    this.potGeo = new THREE.IcosahedronGeometry(0.21, 1);
    this.potMat = new THREE.MeshStandardMaterial({ color: 0x241a14, roughness: 0.6, emissive: 0x8a2a00, emissiveIntensity: 0.9 });
    this.potPool = [];
    const gm = new THREE.MeshBasicMaterial({ color: new THREE.Color(0.4, 1.22, 0.48) }), rm = new THREE.MeshBasicMaterial({ color: new THREE.Color(1.6, 0.2, 0.15) }), sm = new THREE.MeshBasicMaterial({ color: new THREE.Color(0.5, 0.35, 0.15) });
    this.gourd = () => {
      const g = new THREE.Group();
      const a = new THREE.Mesh(new THREE.IcosahedronGeometry(0.26, 1), gm); a.position.y = 0.28;
      const b = new THREE.Mesh(new THREE.IcosahedronGeometry(0.17, 1), gm); b.position.y = 0.62;
      const c = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.04, 0.14, 6), sm); c.position.y = 0.84;
      const r = new THREE.Mesh(new THREE.TorusGeometry(0.1, 0.025, 5, 10), rm); r.position.y = 0.48; r.rotation.x = Math.PI / 2;
      g.add(a, b, c, r); return g;
    };
    // 火药桶：鼓形木桶 + 铁箍 + 红签「火」+ 引信火星
    const S = new Builder(), G = new Builder();
    S.cyl(0.33, 0.3, 0.4, 10, 0, 0.6, 0, 0x5a3a22).cyl(0.3, 0.33, 0.4, 10, 0, 0.2, 0, 0x4e3018)
      .cyl(0.335, 0.335, 0.06, 10, 0, 0.74, 0, 0x15100c).cyl(0.335, 0.335, 0.06, 10, 0, 0.42, 0, 0x15100c).cyl(0.335, 0.335, 0.06, 10, 0, 0.08, 0, 0x15100c)
      .cyl(0.025, 0.025, 0.16, 5, 0, 0.88, 0, 0x1a1410);
    G.box(0.07, 0.07, 0.07, 0, 0.98, 0, 0xffb040);
    const cv = document.createElement('canvas'); cv.width = cv.height = 128;
    const cx = cv.getContext('2d'); cx.fillStyle = '#8a1810'; cx.fillRect(0, 0, 128, 128); cx.strokeStyle = '#e8c98a'; cx.lineWidth = 6; cx.strokeRect(7, 7, 114, 114);
    cx.fillStyle = '#f2e2b8'; cx.font = '900 84px "Noto Serif SC","Songti SC","STSong","SimSun",serif'; cx.textAlign = 'center'; cx.textBaseline = 'middle'; cx.fillText('火', 64, 68);
    const tex = new THREE.CanvasTexture(cv); tex.colorSpace = THREE.SRGBColorSpace;
    const lg = new THREE.PlaneGeometry(0.4, 0.4, 6, 1), lp = lg.attributes.position;
    for (let i = 0; i < lp.count; i++) { const a = lp.getX(i) / 0.345; lp.setXYZ(i, Math.sin(a) * 0.345, lp.getY(i), Math.cos(a) * 0.345); }
    lg.computeVertexNormals();
    const lm = new THREE.MeshBasicMaterial({ map: tex, side: THREE.DoubleSide });
    this.kegs = []; this.kegPool = [];
    this.keg = () => {
      const g = new THREE.Group();
      g.add(S.build(this.world.matStatic), G.build(this.world.matGlow, false));
      const l1 = new THREE.Mesh(lg, lm); l1.position.y = 0.58; g.add(l1);
      const l2 = new THREE.Mesh(lg, lm); l2.position.y = 0.58; l2.rotation.y = Math.PI; g.add(l2);
      return g;
    };
  }
  _arrow() { let m = this.arrowPool.pop(); if (!m) { m = new THREE.Mesh(this.arrowGeo, this.arrowMat); m.frustumCulled = false; } m.material = this.arrowMat; this.gfx.scene.add(m); return m; }
  _freeArrow(s) { this.gfx.scene.remove(s.mesh); this.arrowPool.push(s.mesh); }
  _pot() { let m = this.potPool.pop(); if (!m) m = new THREE.Mesh(this.potGeo, this.potMat); this.gfx.scene.add(m); return m; }

  // ---------------- 开局 / 换幕 ----------------
  _makeHero() {
    const P = new Actor(this.lib, 'hero'); this.gfx.scene.add(P.P);
    const trail = new Trail(this.gfx.scene, TRAIL_COL.hero, 18);
    P.play('Sword_Idle', { fade: 0 });
    return { P, trail, x: 0, z: 2, yaw: Math.PI, hp: 5, maxHp: 5, intent: 0, state: 'idle', stateT: 0, combo: 0, comboStep: 0, comboT: 0, atk: HERO_ATK[0], atkK: 1, hitDone: false, buf: 0, lunge: 0, lungeLeft: 0, lungeX: 0, lungeZ: 0, lungeT: 0.12, dashCd: 0, dashCdMax: 1.15, dashDist: 7.2, dashDur: 0.2, dashHit: null, perfect: false, inv: 0, vx: 0, vz: 0, kx: 0, kz: 0, moveK: 0, qi: 0, shield: 0, shieldT: 0, ultList: null, ultI: -1, ultPhase: 0, trailOn: false, stepT: 0, overT: 0, lockT: 0, pt: new THREE.Vector3(), pb: new THREE.Vector3() };
  }
  _resetHero(full) {
    const h = this.hero;
    if (full) { h.maxHp = 5; h.intent = 0; }
    h.hp = h.maxHp; h.state = 'idle'; h.stateT = 0; h.combo = 0; h.dashCd = 0; h.inv = 0; h.kx = h.kz = 0; h.moveK = 0; h.buf = 0; h.trailOn = false;
    h.shield = this.up.iron ? 1 : 0; h.shieldT = 0;
    h.P.clearOver(0); h.P.play('Sword_Idle', { fade: 0 }); h.trail.cut(); if (h.P.c.weapon) h.P.c.weapon.rotation.set(0, 0, 0);
  }
  _freeEnemy(e) { this.gfx.scene.remove(e.P.P); e.P.dispose(); if (e.trail) e.trail.dispose(); }
  _clearField() {
    for (const e of this.enemies) this._freeEnemy(e);
    this.enemies.length = 0;
    for (const s of this.shots) this._freeArrow(s); this.shots.length = 0;
    for (const p of this.pots) { this.gfx.scene.remove(p.mesh); this.potPool.push(p.mesh); this.fx.cancel(p.warn); } this.pots.length = 0;
    for (const p of this.pickups) this.gfx.scene.remove(p.mesh); this.pickups.length = 0;
    for (const q of this.qis) this.fx.cancel(q.it); this.qis.length = 0;
    for (const k of this.kegs) { this.gfx.scene.remove(k.mesh); this.kegPool.push(k.mesh); } this.kegs.length = 0;
    this.waves.length = 0; this.stains.clear(); this.fx.clear(); this.spawnQueue.length = 0; this.cards = null; this.seq.length = 0;
  }
  startRun() {
    this.up = {}; this.stats = { kills: 0, hurt: 0, deaths: 0, combo: 0, time: 0 };
    this.tut = { stage: 0, t: 0, atk: 0, dash: 0, done: false };
    this.kegTold = false; this.hintT = 0;
    this._resetHero(true);
    this.ui.hideTitle(); this.ui.hideOver();
    this.startAct(0);
  }
  startAct(i) {
    this.act = i; this.wave = 0; this.state = 'intro'; this.stateT = 0; this.dawn = 0; this.slow = 0; this.hitStop = 0; this.zoom = this.zoomT = 1;
    this._clearField(); this._resetHero(false);
    const h = this.hero; h.x = 0; h.z = 6.5; h.yaw = Math.PI; h.vx = h.vz = 0;
    this.world.build(i);
    const A = ACTS[i], gx = this.gfx;
    this.ui.setAct(i, A.name); this.ui.setBoss(-1); this.ui.hint(null);
    gx.sky.u.uDawn.value = 0; gx.rainK = 1;
    gx.hemi.color.set(0x4a6a8c); gx.hemi.groundColor.set(0x0a0e12); gx.moon.color.set(0x9fc0ff);
    this.audio.setRain(1); this.audio.setSlow(0);
    this.audio.music(A.boss ? 'm_bossin' : MUSIC[i], { fade: 1.6 });
    if (i + 1 < ACTS.length) this.audio.preload(ACTS[i + 1].boss ? 'm_boss' : MUSIC[i + 1]); else this.audio.preload('m_ending');
    for (const [x, z] of A.kegs || []) { const m = this.kegPool.pop() || this.keg(); m.position.set(x, 0, z); m.rotation.y = Math.random() * 6.28; this.gfx.scene.add(m); this.kegs.push({ x, z, mesh: m, fuse: -1, dead: false, t: Math.random() * 6 }); }
    this.hintT = 0; this.kegHint = !!A.kegs && !this.kegTold;
    this.ctrl = false;
    this._intro(i, A);
  }
  // 开场演出：镜头从主角正面低机位绕到身后，旁白 + 竖排诗
  _intro(i, A) {
    const h = this.hero, rig = this.rig, first = i === 0;
    this.introT = 0; this.introDur = first ? 4.8 : 3.3;
    this.ui.setCine(true); this.ui.letterbox(first);
    this.gfx.fade = 1; this.fadeT = 1;
    rig.snap(); rig.endShot(); rig.yaw = Math.PI; rig.focus.set(h.x, 0, h.z);
    const a0 = h.yaw + 0.42, B = rig._base;
    rig.shot(this.introDur, (u, t, p, l, r) => {
      const e = smooth(u), ang = lerp(a0, h.yaw + Math.PI, e);
      const rad = lerp(first ? 3.3 : 12.5, r._base.D, e), hgt = lerp(first ? 1.0 : 9.5, r._base.H, e);
      p.set(h.x + Math.sin(ang) * rad, hgt, h.z + Math.cos(ang) * rad);
      l.set(h.x, lerp(first ? 1.55 : 0.5, B.LY, e), h.z);
      return lerp(first ? 34 : 50, B.F, e);
    }, { in: 0.01, out: 0.9 });
    if (first) {
      this._at(0.6, () => { this.audio.vo('vo_open'); this.ui.subtitle('雨夜，竹林。刀客独行。', 2.8); });
      this._at(2.5, () => { this.ui.showIntro(0, A.name, A.poem); this.audio.vo('vo_p1'); });
    } else this._at(0.5, () => { this.ui.showIntro(i, A.name, A.poem); this.audio.vo('vo_p' + (i + 1)); });
  }
  retryAct() { this.stats.deaths++; this.ui.hideOver(); this.rig.endShot(); this.startAct(this.act); }
  _startWave(i) {
    const A = ACTS[this.act];
    if (A.boss) { this._startBoss(); return; }
    const q = [];
    for (const [k, n] of A.waves[i]) for (let j = 0; j < n; j++) q.push(k);
    for (let j = q.length - 1; j > 0; j--) { const r = Math.floor(Math.random() * (j + 1)); const t = q[j]; q[j] = q[r]; q[r] = t; }
    this.spawnQueue = q; this.spawnT = 0.5;
    if (i > 0) { this.ui.banner('第' + '一二三'[i] + '波'); this.audio.sfx('drum'); }
  }
  // 头目登场：黑边 + 低机位正面 + 名牌 + 台词
  _startBoss() {
    const e = this._spawn('boss', 0, -10.5), rig = this.rig;
    e.state = 'enter'; e.stateT = 0; e.cd = 1.2; this.addT = 0; this.ctrl = false;
    this.ui.letterbox(true); this.ui.setCine(true);
    this.audio.music('m_bossin', { fade: 0.8 }); this.audio.sfx('drum');
    rig.shot(3.7, (u, t, p, l) => {
      const k = smooth(u), d = lerp(4.4, 6.6, k);
      p.set(e.x + 1.3 * (1 - k), lerp(0.9, 1.5, k), e.z + d);
      l.set(e.x, 2.15, e.z);
      return 38;
    }, { in: 0.01, out: 0.8 });
    this._at(0.6, () => { this.ui.bossCard('黑风寨主', '黑风寨 · 寨主'); this.audio.vo('vo_boss1'); this.ui.subtitle('敢闯我黑风寨，留下命来！', 2.6); });
    this._at(3.7, () => { this.ctrl = true; this.ui.letterbox(false); this.ui.setCine(false); this.audio.music('m_boss', { fade: 1.0 }); if (this._hintKeg) { this._hintKeg = false; this.ui.hint('keg'); this.hintT = 6; } });
  }
  _spawn(kind, x, z) {
    const P = new Actor(this.lib, kind), K = EK[kind]; this.gfx.scene.add(P.P);
    const trail = P.hasBlade && TRAIL_COL[kind] ? new Trail(this.gfx.scene, TRAIL_COL[kind], 14) : null;
    const e = { P, K, kind, pot: P.c.pot || null, trail, x, z, y: 0, yaw: Math.atan2(this.hero.x - x, this.hero.z - z), hp: K.hp, maxHp: K.hp, r: K.r, scale: P.scale, state: 'chase', stateT: 0, cd: rnd(0.4, 1.4), hitDone: false, chain: 0, frozen: false, p2: false, strafe: Math.random() < 0.5 ? -1 : 1, jx: 0, jz: 0, sx: 0, sz: 0, flash: 0, kx: 0, kz: 0, dead: false, deadT: 0, gone: false, warn: null, trailOn: false, moveK: 0, down: false, up: false, T: 0, hitN: 0, hold: false, glint: false, lockT: 0, blockT: 0, pt: new THREE.Vector3(), pb: new THREE.Vector3() };
    P.x = x; P.z = z; P.yaw = e.yaw; P.play(K.idle, { fade: 0 });
    if (K.over) P.over(K.over, { fade: 0, loop: true });
    this.enemies.push(e);
    this.fx.puff(x, 0.7, z, 6, COL.dust, 1.8, 0.7, 1.2, 0.3);
    if (kind !== 'boss' && this.state === 'play' && Math.random() < 0.3) this._bark(e, kind === 'archer' ? 'archer' : 'bandit');
    return e;
  }
  _spawnEdge(kind) { const a = rnd(1.05, 5.23), r = ARENA_R - 0.4; return this._spawn(kind, Math.sin(a) * r, Math.cos(a) * r); }
  _bark(e, set) {
    if (this.barkT > 0) return;
    const list = BARK[set], b = list[Math.floor(Math.random() * list.length)];
    this.barkT = rnd(4.5, 7.5);
    this.ui.float(b[1], e.x, 2.15 * e.scale, e.z, 'bark'); this.audio.vo('bark' + b[0], 0.85);
  }
  // ---------------- 主循环 ----------------
  update(rdt) {
    this.stateT += rdt;
    this._runSeq();
    let dt = rdt;
    if (this.hitStop > 0) { this.hitStop -= rdt; dt = rdt * 0.03; }
    else if (this.slow > 0) { this.slow -= rdt; dt = rdt * 0.3; }
    this.dt = dt; this.time += dt;
    const sk = clamp(this.slow * 2.2, 0, 1); this.gfx.slow = sk; this.audio.setSlow(sk);
    this.zoom += (this.zoomT - this.zoom) * (1 - Math.exp(-7 * rdt));
    if (this.fadeT > 0) { this.gfx.fade = Math.max(0, this.gfx.fade - rdt * 1.5); if (this.gfx.fade <= 0) this.fadeT = 0; }
    if (this.barkT > 0) this.barkT -= rdt;
    const st = this.state;
    if (st === 'intro') {
      this.introT += rdt;
      if (this.introT >= this.introDur) {
        this.state = 'play'; this.stateT = 0; this.ctrl = true;
        this.ui.setCine(false); this.ui.letterbox(false);
        if (this.act === 0 && !this.tut.done) this.ui.hint('move', this.ui.touch);
        else if (this.kegHint) { this.kegHint = false; this.kegTold = true; this.ui.hint('keg'); this.hintT = 6; this._hintKeg = !ACTS[this.act].boss; }
        this._startWave(0);
      }
    } else if (st === 'play') {
      this.stats.time += rdt;
      const A = ACTS[this.act];
      if (!A.boss) {
        const alive = this.enemies.some(e => !e.dead);
        if (!this.spawnQueue.length && !alive) {
          this.waveT += rdt;
          if (this.waveT > 1.3) { this.waveT = 0; if (this.wave + 1 < A.waves.length) { this.wave++; this._startWave(this.wave); } else this._actClear(); }
        } else this.waveT = 0;
      } else {
        const boss = this.enemies.find(e => e.kind === 'boss');
        if (boss && boss.p2 && !boss.dead) {
          this.addT -= rdt;
          const adds = this.enemies.filter(e => !e.dead && e.kind !== 'boss').length;
          if (this.addT <= 0 && adds < 3) { this.addT = 13; this._spawnEdge('bandit'); this._spawnEdge(Math.random() < 0.5 ? 'archer' : 'bandit'); }
        }
      }
      this._tutorial(dt);
    } else if (st === 'clear') {
      if (this.stateT > 1.5 && !this.cards) this._offerCards();
    } else if (st === 'ending') {
      const d = this.dawn = Math.min(1, this.dawn + rdt / 7), g = this.gfx, L = (a, b) => a + (b - a) * d, G0 = this._g0, G1 = [1.12, 1.02, [0.012, 0.004, 0], [1.08, 1.0, 0.92]];
      g.sky.u.uDawn.value = d; g.rainK = 1 - d * 0.94; this.audio.setRain(1 - d * 0.9);
      g.hemi.intensity = L(this.hemi0, 1.7); g.hemi.color.setRGB(L(0.068, 1.0), L(0.145, 0.62), L(0.262, 0.36)); g.hemi.groundColor.setRGB(L(0.003, 0.22), L(0.004, 0.14), L(0.006, 0.09));
      g.moonBase = lerp(g.moonBase, 2.6, rdt * 0.7); g.moon.color.setRGB(L(0.355, 1.0), L(0.533, 0.6), L(1.0, 0.3));
      g.scene.fog.color.setRGB(L(g.fogColor.r, 0.30), L(g.fogColor.g, 0.20), L(g.fogColor.b, 0.15)); g.scene.fog.density = L(this.fogD0, 0.014); g.sky.u.uFog.value.copy(g.scene.fog.color);
      g.setGrade(L(G0.sat, G1[0]), L(G0.con, G1[1]), [L(G0.tint[0], G1[2][0]), L(G0.tint[1], G1[2][1]), L(G0.tint[2], G1[2][2])], [L(G0.gain[0], G1[3][0]), L(G0.gain[1], G1[3][1]), L(G0.gain[2], G1[3][2])]);
      // 收势：收招动作播完后站直，再把刀慢慢垂到身侧
      if (this.stateT > 2.6 && !this.endPose) { this.endPose = true; this.hero.P.play('Idle_Loop', { fade: 0.7 }); }
      if (this.endPose) {
        this.hero.P.c.weapon.rotation.x = -0.9 * smooth(clamp((this.stateT - 3.3) / 1.3, 0, 1));
        if (!this.endFlick && this.stateT > 3.3) { this.endFlick = true; this.audio.sfx('sheath'); }
      }
      if (this.stateT > 7.5 && !this.overShown) {
        this.overShown = true;
        const s = this.stats, rank = s.deaths === 0 && s.hurt <= 6 ? '侠' : s.deaths <= 1 && s.hurt <= 14 ? '客' : '徒';
        this.ui.showOver(true, s, rank);
      }
    }
    this._hero(dt, rdt);
    this.heroLight.x = this.hero.x; this.heroLight.z = this.hero.z;   // 主角补光跟着人走（之前停在世界原点）
    for (const e of this.enemies) this._enemy(e, dt, rdt);
    if (this.enemies.some(e => e.gone)) this.enemies = this.enemies.filter(e => { if (e.gone) this._freeEnemy(e); return !e.gone; });
    this._shots(dt); this._pots(dt); this._qis(dt); this._pickups(dt); this._kegs(dt); this._waves(dt); this._spawner(dt); this._ambient(rdt);
    this.stains.update(dt);
    if (this.hintT > 0 && this.state === 'play') { this.hintT -= rdt; if (this.hintT <= 0) this.ui.hint(null); }
    this._camera(rdt);
    this._hud(rdt);
  }

  _tutorial(dt) {
    const T = this.tut; if (T.done || this.act !== 0) return;
    const h = this.hero;
    if (T.stage === 0) { if (Math.hypot(h.vx, h.vz) > 1) T.t += dt; if (T.t > 0.9) { T.stage = 1; T.t = 0; this.ui.hint('atk', this.ui.touch); } }
    else if (T.stage === 1) { if (T.atk >= 3) { T.stage = 2; this.ui.hint('dash', this.ui.touch); } }
    else if (T.stage === 2) { if (T.dash >= 1) { T.done = true; this.ui.hint(null); } }
  }

  // ---------------- 主角 ----------------
  gainIntent(v) {
    const h = this.hero; const was = h.intent;
    h.intent = clamp(h.intent + v, 0, 100);
    if (was < 100 && h.intent >= 100) { this.audio.sfx('ready'); this.ui.float('剑意已满', h.x, 2.4, h.z, 'ready'); }
  }
  _nearest(x, z, range, yaw, half) {
    let best = null, bs = 1e9;
    for (const e of this.enemies) {
      if (e.dead) continue;
      const dx = e.x - x, dz = e.z - z, d = Math.hypot(dx, dz);
      if (d > range) continue;
      const a = Math.abs(angDiff(yaw, Math.atan2(dx, dz)));
      if (a > half && d > 1.7) continue;
      const s = d + a * 1.5;
      if (s < bs) { bs = s; best = e; }
    }
    return best;
  }
  _inYaw(h) { const w = this._w; return (w.x * w.x + w.z * w.z > 0.06) ? Math.atan2(w.x, w.z) : h.yaw; }
  heroAttack() {
    const h = this.hero;
    if (this.state !== 'play' || !this.ctrl || h.state === 'dead' || h.state === 'special') return;
    if (h.state === 'dash' || h.state === 'hurt') { h.buf = 0.28; return; }
    if (h.state === 'atk' && h.stateT < h.atk.cancel / h.atkK) { h.buf = 0.32; return; }
    this._startAtk();
  }
  _startAtk() {
    const h = this.hero, step = h.combo, A = HERO_ATK[step], sp = this.up.swift ? 1.2 : 1;
    h.combo = (step + 1) % 3; h.comboStep = step;
    h.state = 'atk'; h.stateT = 0; h.atk = A; h.atkK = sp; h.hitDone = false; h.buf = 0; h.comboT = A.dur / sp + 0.5;
    const dir = this._inYaw(h), t = this._nearest(h.x, h.z, 5.4, dir, 2.0);
    if (t) { h.yaw = Math.atan2(t.x - h.x, t.z - h.z); h.lunge = clamp(Math.hypot(t.x - h.x, t.z - h.z) - 1.5 - t.r * 0.5, 0, 3.4); }
    else { h.yaw = dir; h.lunge = 0.8; }
    h.lungeLeft = h.lunge; h.lungeX = Math.sin(h.yaw); h.lungeZ = Math.cos(h.yaw);
    h.lungeT = Math.min(0.14, (A.hit - A.start) / (A.speed * sp) * 0.85);
    h.P.play(A.clip, { start: A.start, speed: A.speed * sp, loop: false, fade: 0.05 });
    h.trail.cut();
    this.audio.sfx('swing', step); this.tut.atk++;
  }
  heroDash() {
    const h = this.hero;
    if (this.state !== 'play' || !this.ctrl || h.state === 'dead' || h.state === 'special' || h.dashCd > 0) return;
    let yaw = this._inYaw(h);
    if (Math.hypot(this._w.x, this._w.z) <= 0.25) { const t = this._nearest(h.x, h.z, 9, h.yaw, 3.2); if (t) yaw = Math.atan2(t.x - h.x, t.z - h.z); }
    h.yaw = yaw; h.state = 'dash'; h.stateT = 0; h.perfect = false; h.buf = 0;
    h.dashDist = 7.2 * (this.up.light ? 1.2 : 1); h.dashDur = 0.2; h.dashHit = new Set();
    h.dashCdMax = 1.15 * (this.up.light ? 0.65 : 1); h.dashCd = h.dashCdMax;
    h.inv = h.dashDur + 0.18; h.moveK = 0; h.combo = 0;
    h.P.play('Sword_Dash_RM', { start: 0.12, speed: 1.6, loop: false, fade: 0.04 });
    h.trail.cut();
    this.fx.puff(h.x, 0.3, h.z, 5, COL.dust, 2.6, 0.5, 0.9, 0.3);
    this.gfx.radial = 0.4; this.audio.sfx('dash'); this.tut.dash++;
  }
  heroUlt() {
    const h = this.hero;
    if (this.state !== 'play' || !this.ctrl || h.state === 'dead' || h.state === 'special' || h.intent < 100) return;
    const pool = this.enemies.filter(e => !e.dead && Math.hypot(e.x - h.x, e.z - h.z) < 16);
    if (!pool.length) return;
    h.intent = 0; h.state = 'special'; h.stateT = 0; h.inv = 99; h.ultList = []; h.ultI = -1; h.ultPhase = 0; h.trailOn = true;
    let cx = h.x, cz = h.z;
    while (h.ultList.length < 9 && pool.length) {
      let bi = 0, bd = 1e9;
      for (let i = 0; i < pool.length; i++) { const d = Math.hypot(pool[i].x - cx, pool[i].z - cz); if (d < bd) { bd = d; bi = i; } }
      const e = pool.splice(bi, 1)[0]; h.ultList.push(e); cx = e.x; cz = e.z;
    }
    this.gfx.whiteFlash = 0.45; this.gfx.radial = 0.7; this.audio.sfx('ult'); this.ui.banner('十步杀一人');
    const e0 = h.ultList[0], yaw = Math.atan2(e0.x - h.x, e0.z - h.z), side = Math.random() < 0.5 ? 1 : -1;
    this.rig.shot(1.7, (u, t, p, l) => {
      p.set(h.x + Math.sin(yaw + side * 1.57) * 6.2, 1.5, h.z + Math.cos(yaw + side * 1.57) * 6.2);
      l.set(h.x, 1.1, h.z);
      return 52;
    }, { in: 0.15, out: 0.45 });
  }
  _hero(dt, rdt) {
    const h = this.hero, I = this.input;
    h.stateT += dt; h.dashCd = Math.max(0, h.dashCd - dt); h.inv = Math.max(0, h.inv - dt); h.buf = Math.max(0, h.buf - rdt);
    if (h.comboT > 0) { h.comboT -= dt; if (h.comboT <= 0) h.combo = 0; }
    if (h.shieldT > 0) { h.shieldT -= dt; if (h.shieldT <= 0) h.shield = 1; }
    if (h.overT > 0) { h.overT -= dt; if (h.overT <= 0) h.P.clearOver(0.25); }
    const w = this.rig.toWorld(I.x, I.z, this._w);
    let ix = w.x, iz = w.z; const il = Math.hypot(ix, iz); if (il > 1) { ix /= il; iz /= il; }
    const has = this.ctrl && (this.state === 'play' || this.state === 'intro') && il > 0.12;
    h.vx = 0; h.vz = 0; h.trailOn = false;
    switch (h.state) {
      case 'idle': {
        if (h.lockT > 0) { h.lockT -= dt; break; }
        if (!has) { h.moveK = lerp(h.moveK, 0, 1 - Math.exp(-12 * dt)); if (this.state !== 'ending') h.P.play('Sword_Idle', { fade: 0.16 }); break; }
        h.yaw = turnTo(h.yaw, Math.atan2(ix, iz), 1 - Math.exp(-18 * dt));
        const sp = 6.3;
        h.vx = ix * sp; h.vz = iz * sp; h.x += h.vx * dt; h.z += h.vz * dt;
        h.moveK = lerp(h.moveK, Math.min(1, il), 1 - Math.exp(-12 * dt));
        h.P.play('Jog_Fwd_Loop', { speed: 1.25 + 0.25 * h.moveK, fade: 0.1 });
        h.stepT += dt * h.moveK;
        if (h.stepT > 0.32) { h.stepT = 0; this.audio.sfx('step'); this.fx.burst(h.x, 0.08, h.z, 2, [0.45, 0.55, 0.7], 1.4, 0.25, 0.1, 6); }
        if (h.buf > 0) this._startAtk();
        break;
      }
      case 'atk': {
        const A = h.atk, K = h.atkK, hitT = (A.hit - A.start) / (A.speed * K), u = h.stateT;
        h.moveK = lerp(h.moveK, 0, 0.3);
        if (h.lungeLeft > 0) { const m = Math.min(h.lungeLeft, h.lunge * dt / h.lungeT); h.x += h.lungeX * m; h.z += h.lungeZ * m; h.lungeLeft -= m; }
        h.trailOn = u > hitT - 0.1 && u < hitT + 0.08;
        if (!h.hitDone && u >= hitT) { h.hitDone = true; this._heroHit(h.comboStep); }
        if (u >= A.dur / K) { h.state = 'idle'; h.stateT = 0; }
        else if (u >= A.cancel / K && h.buf > 0) this._startAtk();
        break;
      }
      case 'dash': {
        const sp = h.dashDist / h.dashDur;
        h.trailOn = true;
        h.x += Math.sin(h.yaw) * sp * dt; h.z += Math.cos(h.yaw) * sp * dt;
        this.fx.burst(h.x, 1.0, h.z, 2, [0.5, 0.75, 1.0], 1.6, 0.35, 0.32, 0);
        for (const e of this.enemies) {
          if (e.dead || h.dashHit.has(e)) continue;
          if (Math.hypot(e.x - h.x, e.z - h.z) < 1.55 + e.r) {
            h.dashHit.add(e);
            this.fx.slash(e.x, 1.1, e.z, h.yaw + rnd(-0.5, 0.5), 2.6, 1, rnd(-0.7, 0.7), COL.slash, 0.17);
            this._damage(e, 2 + (this.up.break ? 1 : 0), Math.sin(h.yaw), Math.cos(h.yaw), true);
          }
        }
        for (const s of this.shots) if (!s.dead && !s.mine && Math.hypot(s.x - h.x, s.z - h.z) < 1.8) this._deflect(s);
        for (const k of this.kegs) if (!k.dead && k.fuse < 0 && Math.hypot(k.x - h.x, k.z - h.z) < 1.6) this._igniteKeg(k);
        if (h.stateT >= h.dashDur) { h.state = 'idle'; h.stateT = 0; }
        break;
      }
      case 'hurt': {
        if (h.stateT >= 0.3) { h.state = 'idle'; h.stateT = 0; }
        break;
      }
      case 'special': {
        const n = h.ultList.length, per = 0.06;
        h.moveK = 0;
        if (h.ultPhase === 0) {
          h.trailOn = true;
          const i = Math.min(n - 1, Math.floor(h.stateT / per));
          while (h.ultI < i) {
            h.ultI++; const e = h.ultList[h.ultI];
            for (let k = 0; k <= 6; k++) this.fx.burst(lerp(h.x, e.x, k / 6), 1.0, lerp(h.z, e.z, k / 6), 1, [0.55, 0.85, 1.0], 0.6, 0.32, 0.34, 0);
            h.yaw = Math.atan2(e.x - h.x, e.z - h.z);
            h.x = e.x - Math.sin(h.yaw) * (0.7 + e.r); h.z = e.z - Math.cos(h.yaw) * (0.7 + e.r);
            e.frozen = true; e.flash = 1; if (e.warn) { this.fx.cancel(e.warn); e.warn = null; }
            this.fx.slash(e.x, 1.1 * e.scale, e.z, rnd(0, TAU), 2.7, 1, rnd(-0.9, 0.9), COL.slash, 0.2);
            this.audio.sfx('ultCut'); this.gfx.radial = 0.35;
            h.P.play('Sword_Regular_Combo', { start: (h.ultI % 3) * 0.95, speed: 2.6, loop: true, restart: true, fade: 0 });
            h.trail.cut();
          }
          if (h.stateT >= n * per) {
            h.ultPhase = 1; h.stateT = 0; this.slow = 0.5; h.trailOn = false;
            h.P.play('Sword_Regular_C', { start: 0.7, speed: 0.0001, loop: false, fade: 0.1 });
          }
        } else if (h.ultPhase === 1) {
          if (h.stateT >= 0.3) {
            for (const e of h.ultList) {
              e.frozen = false;
              if (!e.dead) { this.fx.slash(e.x, 1.1 * e.scale, e.z, rnd(0, TAU), 3.2, -1, 0.9, COL.white, 0.24); this._damage(e, 4 + (this.up.break ? 1 : 0), 0, 0, true); }
            }
            this.gfx.whiteFlash = 0.55; this.gfx.impact = 1; this.rig.shake(0.8); this.audio.sfx('sheath');
            h.ultPhase = 2; h.stateT = 0;
            h.P.play('Sword_Regular_B_Rec', { loop: false, fade: 0.12 }); h.lockT = 0.9;
          }
        } else if (h.stateT >= 0.5) { h.state = 'idle'; h.stateT = 0; h.inv = 0.5; }
        break;
      }
      default: break;
    }
    if (h.kx || h.kz) { h.x += h.kx * dt; h.z += h.kz * dt; const k = Math.exp(-8 * dt); h.kx *= k; h.kz *= k; if (Math.abs(h.kx) + Math.abs(h.kz) < 0.05) h.kx = h.kz = 0; }
    const r = Math.hypot(h.x, h.z), R = ARENA_R - 0.6;
    if (r > R) { h.x *= R / r; h.z *= R / r; }
    h.P.x = h.x; h.P.z = h.z; h.P.yaw = h.yaw;
    h.P.update(dt, rdt);
    if (h.trailOn) h.trail.push(h.P.tip(h.pt), h.P.base(h.pb), this.time);
    h.trail.update(this.time);
    this.heroLight.x = h.x; this.heroLight.z = h.z;
    this.focus.set(h.x, 0, h.z);
  }
  _heroHit(step) {
    const h = this.hero, A = HERO_ATK[step], heavy = A.heavy;
    let n = 0;
    for (const e of this.enemies) {
      if (e.dead) continue;
      const dx = e.x - h.x, dz = e.z - h.z, d = Math.hypot(dx, dz) || 1e-3;
      if (d > A.reach + e.r) continue;
      if (d > 1.3 && Math.abs(angDiff(h.yaw, Math.atan2(dx, dz))) > A.half) continue;
      if (this._damage(e, A.dmg + (heavy && this.up.swift ? 1 : 0) + (this.up.break ? 1 : 0), dx / d, dz / d, heavy)) n++;
    }
    for (const k of this.kegs) {
      if (k.dead || k.fuse >= 0) continue;
      const dx = k.x - h.x, dz = k.z - h.z, d = Math.hypot(dx, dz);
      if (d < A.reach + 0.3 && (d < 1.2 || Math.abs(angDiff(h.yaw, Math.atan2(dx, dz))) < A.half)) this._igniteKeg(k);
    }
    for (const s of this.shots) {
      if (s.dead || s.mine) continue;
      const dx = s.x - h.x, dz = s.z - h.z;
      if (Math.hypot(dx, dz) < 2.7 && Math.abs(angDiff(h.yaw, Math.atan2(dx, dz))) < 1.5) this._deflect(s);
    }
    if (n) this.gainIntent(7 * n);
    if (this.up.qi) { h.qi = (h.qi + 1) % 3; if (h.qi === 0) this._spawnQi(); }
  }
  _perfect() {
    const h = this.hero; h.perfect = true;
    this.slow = this.up.insight ? 2.0 : 1.35; this.gainIntent(this.up.insight ? 100 : 30);
    this.ui.float('见切', h.x, 2.3, h.z, 'perfect'); this.audio.sfx('perfect'); this.gfx.whiteFlash = 0.22; this.gfx.impact = 1; this.rig.punch(4);
  }
  _spawnQi() {
    const h = this.hero, sp = 15;
    const it = this.fx.slash(h.x + Math.sin(h.yaw) * 1.6, 1.1, h.z + Math.cos(h.yaw) * 1.6, h.yaw, 2.3, 1, 0, [0.55, 0.85, 1.0], 0.75);
    this.qis.push({ x: h.x + Math.sin(h.yaw) * 1.6, z: h.z + Math.cos(h.yaw) * 1.6, vx: Math.sin(h.yaw) * sp, vz: Math.cos(h.yaw) * sp, life: 0.8, hit: new Set(), it });
    this.audio.sfx('qi');
  }

  // ---------------- 打击感 ----------------
  // level 1 轻 2 重；kill 是否击杀；k 强度系数（格挡 0.6）
  _feel(level, kill, nx, nz, k) {
    const heavy = level >= 2;
    this.hitStop = Math.max(this.hitStop, (kill ? (heavy ? 0.125 : 0.09) : (heavy ? 0.1 : 0.055)) * k);
    this.rig.shake((kill ? 0.5 : heavy ? 0.42 : 0.2) * k);
    this.rig.kick(nx, nz, (heavy ? 0.24 : 0.1) * k);
    this.rig.punch((kill || heavy ? 2.8 : 0.9) * k);
    if (heavy || kill) this.gfx.impact = Math.max(this.gfx.impact, kill ? 1 : 0.85);
    this.audio.sfx('hit', kill ? (heavy ? 3 : 2) : (heavy ? 1 : 0));
    if (k >= 1 && navigator.vibrate) { try { navigator.vibrate(heavy ? 28 : 12); } catch (e) { /* 不支持 */ } }
  }
  _damage(e, dmg, nx, nz, heavy) {
    if (e.dead) return false;
    const boss = e.kind === 'boss', sc = e.scale;
    // 盾卫：正面轻击被格挡；重击（一闪 / 第三刀 / 大招 / 雷 / 弹反箭）破盾
    if (e.kind === 'shield' && !heavy && !e.down && e.state !== 'broken' && e.state !== 'hurt' && (nx * Math.sin(e.yaw) + nz * Math.cos(e.yaw)) < -0.15) {
      const bx = e.x + Math.sin(e.yaw) * 0.6 * sc, bz = e.z + Math.cos(e.yaw) * 0.6 * sc;
      this.fx.burst(bx, 1.25, bz, 12, [1.0, 0.85, 0.5], 7, 0.28, 0.16);
      this.fx.flash(bx, 1.25, bz, 0xffe0a0, 7, 5, 0.1);
      this.ui.float('格挡', e.x, 2.05 * sc, e.z, 'deflect'); this.audio.sfx('block');
      this._feel(1, false, -nx, -nz, 0.6);
      e.P.play('Sword_Block', { start: 0.1, loop: false, fade: 0.04 }); e.blockT = 0.4; e.kx = nx * 2.5; e.kz = nz * 2.5;
      return false;
    }
    e.hp -= dmg; e.flash = 1;
    const kill = e.hp <= 0;
    if (!boss) { const k = heavy ? 8.5 : 5; e.kx = nx * k; e.kz = nz * k; }
    const hy = 1.15 * sc, hx = e.x - nx * e.r * 0.5, hz = e.z - nz * e.r * 0.5;
    this.fx.spray(hx, hy, hz, nx, 0.35, nz, heavy ? 16 : 9, COL.blood, heavy ? 10 : 7.5, 0.36, 0.2, 0.75);
    this.fx.spray(hx, hy, hz, nx, 0.5, nz, heavy ? 8 : 4, COL.spark, 9, 0.3, 0.15, 1.0);
    this.fx.puff(hx, hy, hz, heavy ? 5 : 2, COL.ink, 2.4, 0.5, 0.7, 0.55);
    this.fx.flash(e.x - nx * 0.7, 1.9 * sc, e.z - nz * 0.7, 0xffd0a0, heavy ? 2.6 : 1.3, 6, 0.14);
    if (heavy || kill) this.stains.add(e.x + nx * 0.7 + rnd(-0.3, 0.3), e.z + nz * 0.7 + rnd(-0.3, 0.3), rnd(0.5, 0.9) * (kill ? 1.3 : 1), 24);
    this.ui.float(String(dmg), e.x, 1.95 * sc, e.z, heavy ? 'dmg big' : 'dmg');
    this._feel(heavy ? 2 : 1, kill, nx, nz, 1);
    this.combo++; this.comboT = 2.4; this.stats.combo = Math.max(this.stats.combo, this.combo);
    if (kill) { this._kill(e, nx, nz, heavy); return true; }
    if (boss) { if (e.state === 'rest') e.P.play('Hit_Chest', { loop: false, fade: 0.04 }); return true; }
    if (e.warn) { this.fx.cancel(e.warn); e.warn = null; }
    e.trailOn = false; e.P.clearOver(0.05);
    if (e.down) { e.stateT = 0; return true; }
    if (e.kind === 'shield' && heavy) { e.state = 'broken'; e.stateT = 0; e.P.play('Idle_Shield_Break', { loop: false, fade: 0.06 }); e.cd = Math.max(e.cd, 1.0); return true; }
    if (heavy) {
      e.state = 'down'; e.stateT = 0; e.down = true; e.up = false; e.cd = Math.max(e.cd, 0.6);
      e.P.play('Hit_Knockback', { loop: false, fade: 0.05, speed: 1.15 });
    } else {
      e.state = 'hurt'; e.stateT = 0; e.cd = Math.max(e.cd, 0.5);
      e.P.play((e.hitN++ & 1) ? 'Hit_Head' : 'Hit_Chest', { loop: false, fade: 0.04 });
    }
    return true;
  }
  _kill(e, nx, nz, heavy) {
    e.dead = true; e.deadT = 0; e.frozen = false; e.down = false; e.trailOn = false;
    if (e.warn) { this.fx.cancel(e.warn); e.warn = null; }
    this.stats.kills++; this.gainIntent(e.kind === 'boss' ? 0 : 20);
    e.P.clearOver(0.05);
    e.P.play(heavy || Math.random() < 0.5 ? 'Hit_Knockback' : 'Death01', { loop: false, fade: 0.05, speed: heavy ? 1.2 : 1 });
    this.fx.puff(e.x, 1.0 * e.scale, e.z, 6, COL.ink, 2.6, 0.7, 0.9, 0.6);
    if (e.kind === 'boss') { this._win(); return; }
    e.kx = nx * (heavy ? 10 : 5); e.kz = nz * (heavy ? 10 : 5);
    this.stains.add(e.x, e.z, rnd(0.8, 1.2), 26);
    // 末杀慢镜 + 镜头推近
    if (!this.spawnQueue.length && !this.enemies.some(o => !o.dead && o !== e)) { this.slow = Math.max(this.slow, 0.55); this.zoomT = 0.74; this._at(0.6, () => { this.zoomT = 1; }); }
    const h = this.hero, low = h.hp <= 2 && !this.pickups.length;
    if (Math.random() < (low ? 0.55 : 0.13)) this._spawnPickup(e.x, e.z);
    const alive = this.enemies.filter(o => !o.dead);
    if (alive.length >= 3 && Math.random() < 0.35) this._bark(alive[Math.floor(Math.random() * alive.length)], 'fear');
  }
  _enemyHit(e, reach, half, dmg, pad) {
    const h = this.hero, dx = h.x - e.x, dz = h.z - e.z, d = Math.hypot(dx, dz);
    if (d > reach + (pad === undefined ? 0.35 : pad)) return;
    if (d > 1.0 && Math.abs(angDiff(e.yaw, Math.atan2(dx, dz))) > half) return;
    this._hurtHero(dmg, e.x, e.z);
  }
  _hurtHero(dmg, sx, sz) {
    const h = this.hero;
    if (h.state === 'dead' || this.state !== 'play') return;
    if (h.inv > 0) { if (h.state === 'dash' && !h.perfect) this._perfect(); return; }
    if (h.shield > 0) {
      h.shield = 0; h.shieldT = 8; this.gfx.whiteFlash = 0.15; this.audio.sfx('block');
      this.ui.float('铁衣', h.x, 2.2, h.z, 'deflect'); this.fx.shock(h.x, h.z, 0.6, 2.6, 0.3, [0.6, 0.85, 1.0]); h.inv = 0.4; return;
    }
    h.hp -= dmg; this.stats.hurt += dmg; this.combo = 0; this.comboT = 0;
    this.gfx.hurt = 1; this.rig.shake(0.6); this.rig.punch(2.2); this.hitStop = Math.max(this.hitStop, 0.07);
    const dx = h.x - sx, dz = h.z - sz, d = Math.hypot(dx, dz) || 1;
    h.kx = dx / d * 8; h.kz = dz / d * 8;
    h.inv = 0.95; h.state = 'hurt'; h.stateT = 0; h.combo = 0; h.buf = 0;
    h.P.play('Hit_Chest', { loop: false, fade: 0.04 });
    this.audio.sfx('hurt'); this.ui.float('-' + dmg, h.x, 2.1, h.z, 'hurt');
    this.fx.puff(h.x, 1.0, h.z, 4, COL.ink, 2.2, 0.5, 0.7, 0.6);
    this.fx.spray(h.x, 1.1, h.z, dx / d, 0.3, dz / d, 8, COL.blood, 6, 0.3, 0.16, 0.8);
    if (navigator.vibrate) { try { navigator.vibrate(60); } catch (e) { /* 不支持 */ } }
    if (h.hp <= 0) {
      h.hp = 0; h.state = 'dead'; h.stateT = 0; this.slow = 1.2; this.gfx.whiteFlash = 0.3;
      this.state = 'dead'; this.stateT = 0; this.overShown = false; this.seq.length = 0; this.ctrl = false;
      h.P.play('Death01', { loop: false, fade: 0.06 });
      this.audio.music('m_dead'); this.audio.sfx('dead');
      for (const e of this.enemies) if (e.warn) { this.fx.cancel(e.warn); e.warn = null; }
      const a0 = h.yaw + 0.6;
      this.rig.shot(99, (u, t, p, l) => {
        const a = a0 + t * 0.22, r = 4.4 + t * 0.22;
        p.set(h.x + Math.sin(a) * r, 1.25 + t * 0.1, h.z + Math.cos(a) * r); l.set(h.x, 0.45, h.z);
        return 40;
      }, { in: 0.9, out: 0.1 });
    }
  }
  // ---------------- 敌人 ----------------
  _tokens() { let n = 0; for (const e of this.enemies) if (!e.dead && (e.kind === 'bandit' || e.kind === 'shield') && (e.state === 'wind' || e.state === 'slash')) n++; return n; }
  _loco(e, mv, k) {
    const K = e.K, P = e.P;
    if (mv > 0.5) P.play(K.run, { speed: K.runK * k, fade: 0.16 });
    else if (mv > 0.1) P.play('Walk_Loop', { speed: 1.1 * k, fade: 0.18 });
    else P.play(K.idle, { fade: 0.2 });
  }
  _sync(e, dt, rdt) {
    const P = e.P;
    P.x = e.x; P.y = e.y || 0; P.z = e.z; P.yaw = e.yaw;
    P.update(dt, rdt);
    if (e.trail) { if (e.trailOn) e.trail.push(P.tip(e.pt), P.base(e.pb), this.time); e.trail.update(this.time); }
  }
  _down(e) {
    if (e.stateT >= 0.8 && !e.up) { e.up = true; e.P.play('LayToIdle', { loop: false, fade: 0.1, speed: 1.7, start: 0.25 }); }
    if (e.stateT >= 1.55) { e.state = 'chase'; e.down = false; e.up = false; e.cd = Math.max(e.cd, 0.5); }
  }
  _enemy(e, dt, rdt) {
    const h = this.hero, P = e.P, K = e.K;
    if (e.dead) {
      e.deadT += dt;
      if (e.deadT > 1.3) P.y -= dt * 0.9;
      if (e.deadT > 2.1) e.gone = true;
      if (e.kx || e.kz) { e.x += e.kx * dt; e.z += e.kz * dt; const k = Math.exp(-6 * dt); e.kx *= k; e.kz *= k; }
      this._sync(e, dt, rdt);
      return;
    }
    e.stateT += dt; e.flash = Math.max(0, e.flash - dt * 7); e.cd -= dt;
    P.setFlash(e.flash * (e.kind === 'boss' ? 0.16 : 0.32));
    if (e.kx || e.kz) { e.x += e.kx * dt; e.z += e.kz * dt; const k = Math.exp(-9 * dt); e.kx *= k; e.kz *= k; if (Math.abs(e.kx) + Math.abs(e.kz) < 0.05) e.kx = e.kz = 0; }
    const dx = h.x - e.x, dz = h.z - e.z, d = Math.hypot(dx, dz) || 1e-3, toYaw = Math.atan2(dx, dz), ux = dx / d, uz = dz / d;
    const live = this.state === 'play' && this.ctrl && h.state !== 'dead';
    let mv = 0, face = true, mdx = ux, mdz = uz;
    e.trailOn = false;
    if (e.frozen) { e.moveK = lerp(e.moveK, 0, 0.3); if (e.lockT <= 0) this._loco(e, 0, 1); this._sync(e, dt, rdt); return; }
    if (e.state === 'enter') {
      mv = 1; face = false; e.yaw = turnTo(e.yaw, 0, 1 - Math.exp(-6 * dt));
      if (e.z < -6.5) e.z += 2.4 * dt; else if (e.stateT > 3.0) { e.state = 'chase'; e.cd = 0.8; }
    } else if (e.kind === 'bandit' || e.kind === 'shield') {
      const sh = e.kind === 'shield', A = K.atk;
      if (e.state === 'chase') {
        if (!live) mv = 0;
        else if (d > (sh ? 1.9 : 2.0)) { const sp = sh ? 2.3 : 3.5; e.x += ux * sp * dt; e.z += uz * sp * dt; mv = 1; }
        if (live && d < 2.4 && e.cd <= 0 && this._tokens() < 2) {
          e.state = 'wind'; e.stateT = 0; e.T = sh ? 0.55 : 0.45; e.hitDone = false;
          e.warn = this.fx.warnArc(e.x, e.z, toYaw, sh ? 3.2 : 3.1, e.T); this.audio.sfx('wind');
          P.play(A.clip, { start: A.start, speed: A.speed, loop: false, fade: 0.1 });
        } else if (live && d < 3.6 && !sh) {
          e.x += -uz * e.strafe * 1.9 * dt; e.z += ux * e.strafe * 1.9 * dt; mv = 0.6; mdx = -uz * e.strafe; mdz = ux * e.strafe;
          if (Math.random() < dt * 0.4) e.strafe = -e.strafe;
        }
      } else if (e.state === 'wind') {
        e.yaw = turnTo(e.yaw, toYaw, 1 - Math.exp(-6 * dt)); face = false;
        if (!sh && P.time > 0.34) { e.x += Math.sin(e.yaw) * 2.8 * dt; e.z += Math.cos(e.yaw) * 2.8 * dt; }
        if (e.stateT >= e.T) { e.state = 'slash'; e.stateT = 0; e.warn = null; P.setSpeed(1); }
      } else if (e.state === 'slash') {
        face = false;
        const ct = P.time;
        if (sh) {
          if (ct > 0.1 && ct < 0.42) { e.x += Math.sin(e.yaw) * 6 * dt; e.z += Math.cos(e.yaw) * 6 * dt; }
          if (!e.hitDone && ct >= A.hit) {
            e.hitDone = true;
            this.fx.shock(e.x + Math.sin(e.yaw) * 1.2, e.z + Math.cos(e.yaw) * 1.2, 0.4, 2.2, 0.3, [1.0, 0.7, 0.4]); this.audio.sfx('slam');
            this._enemyHit(e, 2.7, 1.25, 1);
          }
        } else {
          e.trailOn = ct > 0.3 && ct < 0.52;
          if (!e.hitDone && ct >= A.hit) { e.hitDone = true; this.fx.slash(e.x, 1.1, e.z, e.yaw, 2.7, 1, 0.15, [1.0, 0.55, 0.3], 0.2); this._enemyHit(e, 2.7, 1.25, 1); }
        }
        if (ct >= A.end) { e.state = 'rest'; e.stateT = 0; }
      } else if (e.state === 'rest') { if (e.stateT >= (sh ? 0.9 : 0.6)) { e.state = 'chase'; e.cd = rnd(0.6, 1.4); } }
      else if (e.state === 'hurt') { if (e.stateT >= 0.34) e.state = 'chase'; }
      else if (e.state === 'down') { face = false; this._down(e); }
      else if (e.state === 'broken') { face = false; if (e.stateT >= 1.7) { e.state = 'chase'; e.cd = Math.max(e.cd, 0.4); } }
    } else if (e.kind === 'archer') {
      if (e.state === 'chase') {
        if (live && d < 6.5) { e.x -= ux * 2.7 * dt; e.z -= uz * 2.7 * dt; mv = 1; mdx = -ux; mdz = -uz; }
        else if (live && d > 10.5) { e.x += ux * 2.7 * dt; e.z += uz * 2.7 * dt; mv = 1; }
        else if (live) { e.x += -uz * e.strafe * 1.3 * dt; e.z += ux * e.strafe * 1.3 * dt; mv = 0.5; mdx = -uz * e.strafe; mdz = ux * e.strafe; }
        if (live && d < 12.5 && e.cd <= 0) {
          e.state = 'aim'; e.stateT = 0; this.audio.sfx('draw');
          P.over('Pistol_Aim_Neutral', { loop: true, fade: 0.18 });
          e.warn = this.fx.warnBox(e.x, e.z, e.yaw, 0.14, Math.min(13, d), 0.8, [1.0, 0.3, 0.1]);
        }
      } else if (e.state === 'aim') {
        e.yaw = turnTo(e.yaw, toYaw, 1 - Math.exp(-7 * dt)); face = false;
        if (e.warn) { e.warn.m.position.set(e.x, 0.045, e.z); e.warn.m.rotation.y = e.yaw; e.warn.m.scale.z = Math.min(13, d); }
        if (e.stateT >= 0.8) { e.state = 'loose'; e.stateT = 0; e.warn = null; P.over('Pistol_Shoot', { loop: false, fade: 0.03, restart: true }); this._shoot(e); }
      } else if (e.state === 'loose') { face = false; if (e.stateT >= 0.3) { e.state = 'chase'; P.clearOver(0.22); e.cd = rnd(1.5, 2.4); } }
      else if (e.state === 'hurt') { if (e.stateT >= 0.34) e.state = 'chase'; }
      else if (e.state === 'down') { face = false; this._down(e); }
    } else if (e.kind === 'gunner') {
      const A = K.atk;
      if (e.state === 'chase') {
        if (live && d < 5.5) { e.x -= ux * 2.6 * dt; e.z -= uz * 2.6 * dt; mv = 1; mdx = -ux; mdz = -uz; }
        else if (live && d > 9) { e.x += ux * 2.6 * dt; e.z += uz * 2.6 * dt; mv = 1; }
        if (live && d < 11 && e.cd <= 0) {
          e.state = 'wind'; e.stateT = 0; e.hitDone = false; if (e.pot) e.pot.visible = true;
          P.play(A.clip, { start: A.start, speed: A.speed, loop: false, fade: 0.1 });
        }
      } else if (e.state === 'wind') {
        e.yaw = turnTo(e.yaw, toYaw, 1 - Math.exp(-7 * dt)); face = false;
        if (!e.hitDone && P.time >= A.hit) { e.hitDone = true; if (e.pot) e.pot.visible = false; this._throwPot(e); }
        if (P.time >= A.end) { e.state = 'rest'; e.stateT = 0; }
      } else if (e.state === 'rest') { if (e.stateT >= 0.5) { e.state = 'chase'; e.cd = rnd(2.0, 3.0); } }
      else if (e.state === 'hurt') { if (e.stateT >= 0.34) e.state = 'chase'; }
      else if (e.state === 'down') { face = false; this._down(e); }
    } else {
      // 黑风寨主：横扫（举刀定格 → 横扫）/ 跃斩 / 掌风
      const p2 = e.hp <= e.maxHp * 0.5, T = p2 ? 0.62 : 0.75;
      if (p2 && !e.p2) {
        e.p2 = true; e.state = 'roar'; e.stateT = 0; e.chain = 0;
        if (e.warn) { this.fx.cancel(e.warn); e.warn = null; }
        this.rig.shake(0.9); this.gfx.flash = 1; this.audio.sfx('roar'); this.ui.banner('寨主震怒'); this.audio.vo('vo_boss3');
        this.fx.shock(e.x, e.z, 1, 9, 0.6, [1.0, 0.4, 0.2]); this.addT = 2.5;
        P.play('Idle_Rail_Call', { speed: 1.7, loop: false, fade: 0.12 });
        const hd = Math.hypot(h.x - e.x, h.z - e.z);
        if (hd < 7 && h.inv <= 0) { h.kx = (h.x - e.x) / (hd || 1) * 14; h.kz = (h.z - e.z) / (hd || 1) * 14; }
      }
      if (e.state === 'chase') {
        if (live && d > 3.3) { const sp = p2 ? 3.5 : 2.8; e.x += ux * sp * dt; e.z += uz * sp * dt; mv = 1; }
        if (live && e.cd <= 0) {
          const r = Math.random();
          if (d < 5 && r < 0.55) {
            e.state = 'wind'; e.stateT = 0; e.T = T; e.chain = 0; e.hold = false; e.glint = false;
            e.warn = this.fx.warnArc(e.x, e.z, toYaw, 5.2, T); this.audio.sfx('bossWind');
            P.play('Sword_Regular_A', { start: 0, speed: 1, loop: false, fade: 0.12 });
          } else if (r < 0.82) {
            e.state = 'slamW'; e.stateT = 0; e.T = T; e.jx = h.x; e.jz = h.z;
            const jr = Math.hypot(e.jx, e.jz); if (jr > ARENA_R - 2) { e.jx *= (ARENA_R - 2) / jr; e.jz *= (ARENA_R - 2) / jr; }
            e.warn = this.fx.warnCircle(e.jx, e.jz, 3.8, T + 0.42); this.audio.sfx('bossWind');
            P.play('NinjaJump_Start', { start: 0.25, speed: 0.37 / T, loop: false, fade: 0.12 });
          } else {
            e.state = 'palmW'; e.stateT = 0; e.T = 0.62; e.yaw = toYaw;
            e.warn = this.fx.warnBox(e.x, e.z, e.yaw, 2.8, 12, e.T, [1.0, 0.35, 0.1]); this.audio.sfx('bossWind');
            P.play('Spell_Simple_Enter', { start: 0, speed: 0.5, loop: false, fade: 0.12 });
          }
        }
      } else if (e.state === 'wind') {
        e.yaw = turnTo(e.yaw, toYaw, 1 - Math.exp(-5 * dt)); face = false;
        if (P.time >= 0.12 && !e.hold) { e.hold = true; P.setSpeed(0.0001); }
        if (e.stateT >= e.T - 0.22 && !e.glint) {
          e.glint = true; this.audio.sfx('glint');
          P.tip(_v1); this.fx.flash(_v1.x, _v1.y, _v1.z, 0xff5030, 12, 6, 0.22); this.fx.burst(_v1.x, _v1.y, _v1.z, 6, [1.0, 0.5, 0.3], 3, 0.25, 0.3, 0);
        }
        if (e.stateT >= e.T) { e.state = 'sweep'; e.stateT = 0; e.hitDone = false; e.warn = null; e.hold = false; e.glint = false; P.setSpeed(1); }
      } else if (e.state === 'sweep') {
        face = false;
        const ct = P.time;
        e.trailOn = ct > 0.14 && ct < 0.36;
        if (ct < 0.26) { e.x += Math.sin(e.yaw) * 7 * dt; e.z += Math.cos(e.yaw) * 7 * dt; }
        if (!e.hitDone && ct >= 0.25) {
          e.hitDone = true;
          this.fx.slash(e.x, 1.9, e.z, e.yaw, 5.4, 1, 0.1, [1.0, 0.45, 0.2], 0.28); this.audio.sfx('bossSwing'); this._enemyHit(e, 5.2, 1.25, 2, 0);
          for (const k of this.kegs) if (!k.dead && k.fuse < 0 && Math.hypot(k.x - e.x, k.z - e.z) < 3.6) this._igniteKeg(k, 0.3);
        }
        if (ct >= 0.5) {
          if (p2 && e.chain < 1) {
            e.chain++; e.state = 'wind'; e.stateT = 0; e.T = T * 0.75; e.hold = false; e.glint = false;
            e.yaw = turnTo(e.yaw, toYaw, 1); e.warn = this.fx.warnArc(e.x, e.z, e.yaw, 5.2, e.T); this.audio.sfx('bossWind');
            P.play('Sword_Regular_A', { start: 0, speed: 1, loop: false, fade: 0.1, restart: true });
          } else { e.chain = 0; e.state = 'rest'; e.stateT = 0; }
        }
      } else if (e.state === 'slamW') {
        face = false;
        if (e.stateT >= e.T) { e.state = 'leap'; e.stateT = 0; e.sx = e.x; e.sz = e.z; P.play('NinjaJump_Idle_Loop', { fade: 0.1 }); }
      } else if (e.state === 'leap') {
        face = false;
        const u = Math.min(1, e.stateT / 0.42);
        e.x = lerp(e.sx, e.jx, u); e.z = lerp(e.sz, e.jz, u); e.y = Math.sin(u * Math.PI) * 4.6;
        if (u >= 1) {
          e.y = 0; e.state = 'rest'; e.stateT = 0; e.lockT = 0.6;
          P.play('NinjaJump_Land', { start: 0.08, speed: 1.2, loop: false, fade: 0.05 });
          this.rig.shake(0.8); this.audio.sfx('slam');
          this.fx.shock(e.x, e.z, 1, 4.0, 0.4, [1.0, 0.5, 0.25]); this.fx.burst(e.x, 0.3, e.z, 22, COL.fire, 9, 0.6, 0.22);
          this.fx.puff(e.x, 0.4, e.z, 10, COL.dust, 4, 0.8, 1.4, 0.35); this.fx.flash(e.x, 1, e.z, 0xff8a40, 22, 12, 0.3);
          if (Math.hypot(h.x - e.x, h.z - e.z) < 3.8) this._hurtHero(2, e.x, e.z);
          for (const k of this.kegs) if (!k.dead && k.fuse < 0 && Math.hypot(k.x - e.x, k.z - e.z) < 3.4) this._igniteKeg(k, 0.3);
        }
      } else if (e.state === 'palmW') {
        face = false;
        if (e.stateT >= e.T) { e.state = 'rest'; e.stateT = 0; e.lockT = 0.5; this._palm(e); }
      } else if (e.state === 'rest') { if (e.stateT >= (p2 ? 0.7 : 1.05)) { e.state = 'chase'; e.cd = rnd(0.3, 0.9); } }
      else if (e.state === 'roar') { face = false; if (e.stateT >= 1.0) { e.state = 'chase'; e.cd = 0.6; } }
    }
    if (e.blockT > 0) { e.blockT -= dt; face = false; }
    if (face) e.yaw = turnTo(e.yaw, toYaw, 1 - Math.exp(-9 * dt));
    else if (mv > 0.5 && e.state === 'chase' && e.kind !== 'boss' && e.kind !== 'shield') e.yaw = turnTo(e.yaw, Math.atan2(mdx, mdz), 1 - Math.exp(-8 * dt));
    const r = Math.hypot(e.x, e.z), R = ARENA_R - 0.3;
    if (r > R) { e.x *= R / r; e.z *= R / r; }
    e.moveK = lerp(e.moveK, mv, 1 - Math.exp(-10 * dt));
    if (e.lockT > 0) e.lockT -= dt;
    else if (e.state === 'chase' || e.state === 'rest' || e.state === 'enter') this._loco(e, mv, 1);
    this._sync(e, dt, rdt);
  }
  // 掌风：贴地推进的冲击波，侧移或一闪穿过
  _palm(e) {
    const dx = Math.sin(e.yaw), dz = Math.cos(e.yaw);
    this.waves.push({ x: e.x + dx * 1.5, z: e.z + dz * 1.5, dx, dz, dist: 0, speed: 21, max: 12.5, hit: false });
    this.audio.sfx('palm'); this.rig.shake(0.4);
    this.fx.shock(e.x + dx * 1.5, e.z + dz * 1.5, 0.5, 3.0, 0.3, [1.0, 0.5, 0.2]);
  }
  _waves(dt) {
    const h = this.hero, G = this.gfx.glows;
    for (let i = this.waves.length - 1; i >= 0; i--) {
      const w = this.waves[i], p0 = w.dist; w.dist += w.speed * dt; const p1 = w.dist;
      for (let k = 0; k < 3; k++) { const d = p1 - k * 0.7; if (d > 0) G.add(w.x + w.dx * d, 0.55, w.z + w.dz * d, 3.6 - k * 0.7, 1.7, 1.0, 0.42, 0.14, 0.5 - k * 0.14); }
      this.fx.burst(w.x + w.dx * p1, 0.3, w.z + w.dz * p1, 2, COL.fire, 5, 0.3, 0.2);
      const along = (h.x - w.x) * w.dx + (h.z - w.z) * w.dz, perp = Math.abs((h.x - w.x) * -w.dz + (h.z - w.z) * w.dx);
      if (!w.hit && perp < 1.5 && along > p0 - 0.6 && along < p1 + 0.6) { w.hit = true; this._hurtHero(1, w.x + w.dx * (along - 1), w.z + w.dz * (along - 1)); }
      if (p1 > w.max) this.waves.splice(i, 1);
    }
  }

  // ---------------- 飞行物 ----------------
  _shoot(e) {
    const h = this.hero, sx = e.x + Math.sin(e.yaw) * 0.8, sz = e.z + Math.cos(e.yaw) * 0.8;
    const dx = h.x + h.vx * 0.22 - sx, dz = h.z + h.vz * 0.22 - sz, d = Math.hypot(dx, dz) || 1;
    const s = { x: sx, z: sz, vx: dx / d * 15, vz: dz / d * 15, life: 2.4, mine: false, from: e, dead: false, mesh: this._arrow() };
    this.shots.push(s); this.audio.sfx('arrow');
  }
  _deflect(s) {
    const e = s.from; s.mine = true; s.mesh.material = this.arrowMatMine; s.life = 2.0;
    let tx, tz; if (e && !e.dead) { tx = e.x; tz = e.z; } else { tx = s.x - s.vx; tz = s.z - s.vz; }
    const dx = tx - s.x, dz = tz - s.z, d = Math.hypot(dx, dz) || 1;
    s.vx = dx / d * 26; s.vz = dz / d * 26;
    this.fx.burst(s.x, 1.25, s.z, 10, [0.7, 0.9, 1.0], 6, 0.3, 0.17);
    this.ui.float('弹', s.x, 1.9, s.z, 'deflect'); this.gainIntent(12); this.audio.sfx('deflect');
    this.hitStop = Math.max(this.hitStop, 0.045); this.rig.punch(1.6);
  }
  _shots(dt) {
    const h = this.hero;
    for (let i = this.shots.length - 1; i >= 0; i--) {
      const s = this.shots[i]; s.x += s.vx * dt; s.z += s.vz * dt; s.life -= dt;
      let dead = s.life <= 0 || Math.hypot(s.x, s.z) > 17;
      if (!dead && !s.mine) {
        if (Math.hypot(s.x - h.x, s.z - h.z) < 0.8) {
          this.fx.spray(s.x, 1.2, s.z, -s.vx / 15, 0.4, -s.vz / 15, 6, COL.spark, 6, 0.25, 0.14);
          this._hurtHero(1, s.x - s.vx, s.z - s.vz); dead = true;
        }
      } else if (!dead) {
        for (const e of this.enemies) {
          if (e.dead) continue;
          if (Math.hypot(s.x - e.x, s.z - e.z) < 0.9 + e.r) { this._damage(e, 3, s.vx / 26, s.vz / 26, true); dead = true; break; }
        }
      }
      if (dead) { this._freeArrow(s); this.shots.splice(i, 1); continue; }
      s.mesh.position.set(s.x, 1.25, s.z); s.mesh.rotation.y = Math.atan2(s.vx, s.vz);
      this.gfx.glows.add(s.x + s.vx * 0.03, 1.25, s.z + s.vz * 0.03, 0.55, 0.55, s.mine ? 0.5 : 1.0, s.mine ? 0.8 : 0.5, s.mine ? 1.0 : 0.22, 0.5);
    }
  }
  _throwPot(e) {
    const h = this.hero; let tx = h.x + h.vx * 0.5, tz = h.z + h.vz * 0.5;
    const r = Math.hypot(tx, tz); if (r > ARENA_R - 1.2) { tx *= (ARENA_R - 1.2) / r; tz *= (ARENA_R - 1.2) / r; }
    const T = 1.05;
    this.pots.push({ x0: e.x, z0: e.z, x1: tx, z1: tz, t: 0, T, mesh: this._pot(), warn: this.fx.warnCircle(tx, tz, 2.4, T) });
    this.audio.sfx('throw');
  }
  _pots(dt) {
    for (let i = this.pots.length - 1; i >= 0; i--) {
      const p = this.pots[i]; p.t += dt; const u = Math.min(1, p.t / p.T);
      const x = lerp(p.x0, p.x1, u), z = lerp(p.z0, p.z1, u), y = lerp(1.5, 0.2, u) + 4 * 3.6 * u * (1 - u);
      p.mesh.position.set(x, y, z); p.mesh.rotation.x += dt * 9;
      this.gfx.glows.add(x, y + 0.1, z, 0.7, 0.7, 1.0, 0.5, 0.15, 0.6);
      if (u >= 1) {
        this.gfx.scene.remove(p.mesh); this.potPool.push(p.mesh); this.pots.splice(i, 1);
        this.fx.shock(p.x1, p.z1, 0.6, 2.6, 0.35, COL.fire); this.fx.burst(p.x1, 0.4, p.z1, 20, COL.fire, 8, 0.55, 0.22);
        this.fx.puff(p.x1, 0.5, p.z1, 8, [0.1, 0.08, 0.07], 3, 0.9, 1.3, 0.5); this.fx.flash(p.x1, 1, p.z1, 0xff7a30, 26, 11, 0.32);
        this.rig.shake(0.4); this.audio.sfx('boom');
        for (const k of this.kegs) if (!k.dead && k.fuse < 0 && Math.hypot(k.x - p.x1, k.z - p.z1) < 2.8) this._igniteKeg(k, 0.15);
        if (Math.hypot(this.hero.x - p.x1, this.hero.z - p.z1) < 2.4) this._hurtHero(1, p.x1, p.z1);
      }
    }
  }
  _qis(dt) {
    for (let i = this.qis.length - 1; i >= 0; i--) {
      const q = this.qis[i]; q.life -= dt; q.x += q.vx * dt; q.z += q.vz * dt;
      q.it.m.position.set(q.x, 1.1, q.z);
      for (const k of this.kegs) if (!k.dead && k.fuse < 0 && Math.hypot(k.x - q.x, k.z - q.z) < 1.5) this._igniteKeg(k);
      if (Math.random() < 0.8) this.fx.burst(q.x, 1.1, q.z, 1, [0.5, 0.8, 1.0], 1.2, 0.3, 0.26, 0);
      for (const e of this.enemies) {
        if (e.dead || q.hit.has(e)) continue;
        if (Math.hypot(e.x - q.x, e.z - q.z) < 1.6 + e.r) { q.hit.add(e); this._damage(e, 2 + (this.up.break ? 1 : 0), q.vx / 15, q.vz / 15, false); }
      }
      if (q.life <= 0 || Math.hypot(q.x, q.z) > 16) { this.fx.cancel(q.it); this.qis.splice(i, 1); }
    }
  }
  _spawnPickup(x, z) {
    const m = this.gourd(); m.position.set(x, 0, z); this.gfx.scene.add(m);
    this.pickups.push({ x, z, t: 0, life: 16, mesh: m });
  }
  _pickups(dt) {
    const h = this.hero, G = this.gfx.glows, D = this.world.decals;
    for (let i = this.pickups.length - 1; i >= 0; i--) {
      const p = this.pickups[i]; p.t += dt;
      const blink = p.life - p.t < 3 ? (Math.sin(p.t * 16) > 0 ? 1 : 0.25) : 1;
      p.mesh.position.y = 0.25 + Math.sin(p.t * 2.6) * 0.12; p.mesh.rotation.y = p.t * 1.8;
      p.mesh.visible = blink > 0.5;
      G.add(p.x, 1.0, p.z, 2.1, 2.1, 0.3, 1.0, 0.38, 0.2 * blink);
      G.add(p.x, 3.2, p.z, 0.46, 6.4, 0.35, 1.0, 0.45, 0.42 * blink);
      D.add(p.x, p.z, 2.0, 0.3, 1.0, 0.4, 0.3 * blink);
      if (Math.hypot(h.x - p.x, h.z - p.z) < 1.35 && h.state !== 'dead') {
        if (h.hp < h.maxHp) { h.hp++; this.ui.float('气血 +1', h.x, 2.2, h.z, 'heal'); }
        else { this.gainIntent(25); this.ui.float('剑意 +25', h.x, 2.2, h.z, 'heal'); }
        this.fx.burst(p.x, 0.8, p.z, 16, COL.heal, 5, 0.6, 0.2, -2); this.fx.beam(p.x, 2.5, p.z, 1.2, 5, COL.heal, 0.5, 0.4);
        this.audio.sfx('pickup');
        h.P.over('Consume', { loop: false, fade: 0.12 }); h.overT = 1.0;
        this.gfx.scene.remove(p.mesh); this.pickups.splice(i, 1); continue;
      }
      if (p.t > p.life) { this.gfx.scene.remove(p.mesh); this.pickups.splice(i, 1); }
    }
  }

  // ---------------- 火药桶 ----------------
  _igniteKeg(k, delay) { if (k.dead || k.fuse >= 0) return; k.fuse = delay === undefined ? 0.45 : delay; this.audio.sfx('throw'); }
  _explodeKeg(k) {
    k.dead = true; this.gfx.scene.remove(k.mesh); k.mesh.scale.setScalar(1); this.kegPool.push(k.mesh);
    const x = k.x, z = k.z;
    this.fx.shock(x, z, 0.8, 4.4, 0.45, COL.fire); this.fx.burst(x, 0.5, z, 34, COL.fire, 11, 0.7, 0.26); this.fx.burst(x, 0.5, z, 14, COL.spark, 7, 0.9, 0.18);
    this.fx.puff(x, 0.6, z, 12, [0.12, 0.09, 0.08], 4.5, 1.2, 1.7, 0.55); this.fx.flash(x, 1.2, z, 0xff8a3a, 60, 16, 0.45);
    this.fx.beam(x, 2.2, z, 3.4, 5.5, COL.fire, 0.6, 0.35);
    this.rig.shake(0.8); this.gfx.flash = Math.max(this.gfx.flash, 0.35); this.audio.sfx('boom'); this.audio.duck(0.35, 0.5);
    for (const e of this.enemies) {
      if (e.dead) continue;
      const dx = e.x - x, dz = e.z - z, d = Math.hypot(dx, dz) || 1;
      if (d < 3.8 + e.r) this._damage(e, 4, dx / d, dz / d, true);
    }
    for (const o of this.kegs) if (!o.dead && o.fuse < 0 && Math.hypot(o.x - x, o.z - z) < 4.4) this._igniteKeg(o, 0.18);
    if (Math.hypot(this.hero.x - x, this.hero.z - z) < 2.1) this._hurtHero(1, x, z);
    this.gainIntent(6);
  }
  _kegs(dt) {
    const h = this.hero, G = this.gfx.glows, D = this.world.decals;
    for (const k of this.kegs) {
      if (k.dead) continue;
      k.t += dt;
      const lit = k.fuse >= 0, pu = 0.5 + 0.5 * Math.sin(k.t * 5);
      G.add(k.x, 1.0, k.z, lit ? 1.8 : 0.9, lit ? 1.8 : 0.9, 1.0, lit ? 0.8 : 0.5, lit ? 0.4 : 0.16, lit ? 0.9 : 0.2 + 0.14 * pu);
      G.add(k.x, 1.9, k.z, 0.45, 2.4, 1.0, 0.45, 0.14, 0.16 + 0.08 * pu);
      D.add(k.x, k.z, 2.8, 1.0, 0.34, 0.1, 0.1 + 0.05 * pu);
      if (lit) { k.fuse -= dt; k.mesh.scale.setScalar(1 + 0.1 * Math.sin(k.t * 70)); if (k.fuse <= 0) { this._explodeKeg(k); continue; } }
      let dx = h.x - k.x, dz = h.z - k.z, d = Math.hypot(dx, dz);
      if (d < 0.9 && d > 1e-4 && h.state !== 'dash') { h.x = k.x + dx / d * 0.9; h.z = k.z + dz / d * 0.9; }
      for (const e of this.enemies) {
        if (e.dead) continue;
        dx = e.x - k.x; dz = e.z - k.z; d = Math.hypot(dx, dz); const rr = 0.9 + e.r * 0.6;
        if (d < rr && d > 1e-4) { e.x = k.x + dx / d * rr; e.z = k.z + dz / d * rr; }
      }
    }
  }

  // ---------------- 刷怪 / 环境 ----------------
  _spawner(dt) {
    if (this.state !== 'play' || !this.spawnQueue.length) return;
    this.spawnT -= dt;
    if (this.spawnT > 0) return;
    let alive = 0; for (const e of this.enemies) if (!e.dead) alive++;
    if (alive >= 8) { this.spawnT = 0.3; return; }
    this._spawnEdge(this.spawnQueue.pop()); this.spawnT = 0.45;
  }
  _ambient(rdt) {
    const g = this.gfx;
    this.thunderT -= rdt;
    if (this.thunderT <= 0) { this.thunderT = rnd(9, 22); g.flash = rnd(0.5, 0.9); this.thunderSfx = rnd(0.5, 1.6); }
    if (this.thunderSfx >= 0) { this.thunderSfx -= rdt; if (this.thunderSfx < 0) this.audio.sfx('thunder'); }
    if (this.up.thunder && this.state === 'play') {
      this.ultT = (this.ultT || 0) - rdt;
      if (this.ultT <= 0) {
        this.ultT = 5;
        const e = this._nearest(this.hero.x, this.hero.z, 14, this.hero.yaw, 3.2);
        if (e) {
          this.fx.bolt(e.x, e.z, [0.75, 0.85, 1.0], 0.26); this.fx.shock(e.x, e.z, 0.5, 3.2, 0.35);
          for (const k of this.kegs) if (!k.dead && k.fuse < 0 && Math.hypot(k.x - e.x, k.z - e.z) < 3) this._igniteKeg(k);
          this.fx.burst(e.x, 1, e.z, 16, [0.8, 0.9, 1.0], 8, 0.5, 0.2); g.flash = 0.5; this.audio.sfx('bolt');
          this._damage(e, 2 + (this.up.break ? 1 : 0), 0, 0, true);
        }
      }
    }
  }
  _actClear() {
    this.state = 'clear'; this.stateT = 0; this.cards = null; this.seq.length = 0;
    this.ui.banner('幕落'); this.audio.sfx('clear'); this.audio.music('m_calm');
  }
  _offerCards() {
    const pool = UPGRADES.filter(u => !this.up[u.id]);
    for (let j = pool.length - 1; j > 0; j--) { const r = Math.floor(Math.random() * (j + 1)); const t = pool[j]; pool[j] = pool[r]; pool[r] = t; }
    this.cards = pool.slice(0, 3);
    this.ui.showCards(this.cards, (i) => this.pick(i));
  }
  pick(i) {
    if (this.state !== 'clear' || !this.cards || !this.cards[i]) return;
    const u = this.cards[i]; this.up[u.id] = true; this.cards = null;
    if (u.id === 'heal') { this.hero.maxHp++; this.hero.hp = this.hero.maxHp; }
    if (u.id === 'iron') this.hero.shield = 1;
    this.ui.hideCards();
    this.startAct(this.act + 1);
  }
  _win() {
    const h = this.hero, g = this.gfx;
    this.state = 'ending'; this.stateT = 0; this.slow = 2.2; this.overShown = false; this.endPose = false; this.endFlick = false; this.seq.length = 0; this.ctrl = false;
    g.whiteFlash = 0.8; this.rig.shake(1); this.ui.setBoss(-1); this.ui.banner('雨歇'); this.ui.hint(null); this.ui.hidePoem(); this.ui.letterbox(true); this.ui.setCine(true);
    for (const k of this.kegs) if (!k.dead) { k.dead = true; this.gfx.scene.remove(k.mesh); this.kegPool.push(k.mesh); }
    if (h.state !== 'dead') { h.state = 'idle'; h.stateT = 0; h.moveK = 0; h.yaw = Math.PI; h.lockT = 1.1; h.P.play('Sword_Regular_A_Rec', { loop: false, fade: 0.15 }); }
    for (const e of this.enemies) if (!e.dead) { e.dead = true; e.deadT = 0; e.trailOn = false; if (e.warn) { this.fx.cancel(e.warn); e.warn = null; } e.P.play('Death01', { loop: false, fade: 0.1 }); }
    this.spawnQueue.length = 0; this.waves.length = 0;
    this.audio.music('m_ending'); this.audio.sfx('sheath');
    this._g0 = { sat: g.grade.sat, con: g.grade.con, tint: g.grade.tint.slice(), gain: g.grade.gain.slice() };
    this.hemi0 = g.hemi.intensity; this.fogD0 = g.scene.fog.density;
    // 结局镜头：站在主角正前方低机位仰拍——晨光从前方打在脸上，背景是开阔的暖色天际
    const a0 = h.yaw + 0.5, land = this.gfx.w / this.gfx.h >= 1.15;
    this.rig.shot(60, (u, t, p, l) => {
      const k = smooth(t / 9), a = a0 - k * 0.3, r = lerp(2.9, 4.6, k), fov = lerp(40, 46, k);
      const k2 = smooth(clamp((t - 5.8) / 2.2, 0, 1));   // 结算面板出来前把主角让出来
      p.set(h.x + Math.sin(a) * (land ? r : r * (1 + 0.35 * k2)), lerp(0.45, 1.1, k), h.z + Math.cos(a) * (land ? r : r * (1 + 0.35 * k2)));
      l.set(h.x, lerp(1.45, 1.25, k) + (land ? 0 : 1.25 * k2), h.z);
      if (land) {   // 横屏：镜头向右平移，主角落在画面左三分之一
        const dx = l.x - p.x, dz = l.z - p.z, d = Math.hypot(dx, dz) || 1;
        const off = d * Math.tan(fov * Math.PI / 360) * (this.gfx.w / this.gfx.h) * 0.42 * k2, rx = -dz / d, rz = dx / d;
        p.x += rx * off; p.z += rz * off; l.x += rx * off; l.z += rz * off;
      }   // 竖屏：镜头后拉并上仰，主角留在画面下部
      return fov;
    }, { in: 1.4, out: 0.1 });
    this._at(4.2, () => { this.audio.vo('vo_p6'); this.ui.subtitle('事了拂衣去，深藏身与名。', 3.4); });
  }

  // ---------------- 镜头 / HUD ----------------
  _camera(rdt) {
    const h = this.hero, rig = this.rig;
    let n = 0, ex = 0, ez = 0;
    for (const e of this.enemies) if (!e.dead) { const d = Math.hypot(e.x - h.x, e.z - h.z); if (d < 16) { ex += e.x; ez += e.z; n++; } }
    const lock = n > 0 && this.state === 'play' && this.ctrl;
    rig.update(rdt, {
      hx: h.x, hz: h.z, hvx: h.vx, hvz: h.vz, hyaw: h.yaw, lock, tx: n ? ex / n : 0, tz: n ? ez / n : 0,
      boss: ACTS[this.act].boss, zoom: this.zoom, mode: this.state === 'title' ? 'title' : 'game'
    });
    this.gfx.focusDist = rig.focusDist; this.gfx.focusRange = this.state === 'play' ? 9 : 3.5; this.gfx.dofMax = this.state === 'play' ? 2.6 : 5;
  }
  _hud() {
    const h = this.hero, ui = this.ui;
    ui.setHP(h.hp, h.maxHp); ui.setIntent(h.intent); ui.setCombo(this.comboT > 0 ? this.combo : 0);
    ui.setDash(1 - h.dashCd / h.dashCdMax); ui.setShield(h.shield > 0);
    const boss = this.enemies.find(e => e.kind === 'boss' && !e.dead);
    ui.setBoss(boss ? boss.hp / boss.maxHp : -1);
    if (this.state === 'dead' && !this.overShown && this.stateT > 1.8) { this.overShown = true; ui.showOver(false, this.stats, ''); }
    const W = this.gfx.w, H = this.gfx.h, out = [];
    for (const e of this.enemies) {
      if (e.dead || out.length >= 6) continue;
      const p = ui.project(e.x, 1, e.z);
      if (p.x < 30 || p.x > W - 30 || p.y < 70 || p.y > H - 150) out.push({ x: p.x, y: p.y, behind: p.behind, boss: e.kind === 'boss' });
    }
    ui.setArrows(out);
  }
  cmd(n) { if (n === 'atk') this.heroAttack(); else if (n === 'dash') this.heroDash(); else if (n === 'ult') this.heroUlt(); else if (n === 'start') this.startRun(); else if (n === 'retry') this.retryAct(); }
}


