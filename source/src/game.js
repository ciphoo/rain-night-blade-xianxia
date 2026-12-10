import * as THREE from 'three';
import { Actor, HERO_ATK, EK } from './actors.js';
import { Trail, Stains } from './fx.js';
import { RIGHT, FWD } from './iso.js';
import { ITEMS, Bag, loadMeta, saveMeta, resetMeta, bagOf, flushBag, statsOf, rollLoot, sell, sellPrice, buy, upgrade, equip, unequip, move, usePack } from './items.js';
import { CONT, START, FORT_Z } from './map.js';

// ============================================================
// 一局：营地 → 夜探（搜刮 / 战斗 / 撤离）→ 结算
// ============================================================
const TAU = Math.PI * 2;
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const lerp = (a, b, t) => a + (b - a) * t;
const rnd = (a, b) => a + Math.random() * (b - a);
export const angDiff = (a, b) => { let d = (b - a) % TAU; if (d > Math.PI) d -= TAU; else if (d < -Math.PI) d += TAU; return d; };
const turnTo = (a, b, k) => a + angDiff(a, b) * k;
const COL = { slash: [0.75, 0.9, 1.0], blood: [0.5, 0.02, 0.02], spark: [1.0, 0.8, 0.45], ink: [0.02, 0.03, 0.05], dust: [0.35, 0.42, 0.5], fire: [1.0, 0.5, 0.15] };

export const DIFF = [
  { id: 'tan', n: '探', d: '敌人较弱、眼神不济。适合初次踩点。', time: 540, hp: 0.8, dmg: 0.7, sight: 0.85, extra: 0, loot: 0.9 },
  { id: 'chuang', n: '闯', d: '黑风寨的寻常戒备。', time: 450, hp: 1.0, dmg: 1.0, sight: 1.0, extra: 0, loot: 1.0 },
  { id: 'jie', n: '劫', d: '寨中加派了人手，货也更值钱。天亮得早。', time: 390, hp: 1.25, dmg: 1.3, sight: 1.1, extra: 5, loot: 1.35 }
];
const EN = {
  bandit: { sight: 10, speed: 4.5, walk: 1.5, dmg: 14, hp: 38, name: '刀客' },
  shield: { sight: 9, speed: 3.7, walk: 1.3, dmg: 18, hp: 60, name: '盾卫' },
  archer: { sight: 12.5, speed: 3.4, walk: 1.4, dmg: 13, hp: 22, name: '弓手' },
  gunner: { sight: 11, speed: 3.4, walk: 1.4, dmg: 22, hp: 34, name: '火罐手' },
  boss: { sight: 13, speed: 3.3, walk: 1.4, dmg: 24, hp: 360, name: '黑风寨主' }
};
const NIGHT_HEMI = new THREE.Color(0x4a6a8c), DAWN_HEMI = new THREE.Color(0xb49a86), NIGHT_FOG = new THREE.Color(0x0a1520), DAWN_FOG = new THREE.Color(0x3e3836);

export class Game {
  constructor(gfx, world, fx, ui, audio, lib, cam) {
    this.gfx = gfx; this.world = world; this.fx = fx; this.ui = ui; this.audio = audio; this.lib = lib; this.cam = cam;
    this.state = 'title'; this.stateT = 0; this.dt = 0; this.time = 0; this.stop = 0; this.slow = 0;
    this.meta = loadMeta(); this.stats = statsOf(this.meta); this.bag = bagOf(this.meta);
    this.focus = new THREE.Vector3(START.x, 0, START.z); this._v = new THREE.Vector3(); this.aimX = 0; this.aimZ = 0;
    this.input = ui.input;                       // 真实输入通道（键盘 / 摇杆 / 按钮都写到这里）
    this.diff = DIFF[1]; this.enemies = []; this.containers = []; this.shots = []; this.pots = []; this.got = [];
    this.stat = { kills: 0, looted: 0, value: 0, hurt: 0 }; this.timeLeft = 0; this.raidT = 0; this.exT = 0; this.ex = null; this.near = null;
    this.thunderT = 9; this.thunderSfx = 0; this.result = null; this.resultShown = false; this.tips = {};
    this._mkPools(); this._makeHero(); this._mkCones();
    this._parkHero();
  }

  // ---------------- 对象池 ----------------
  _mkPools() {
    this.pool = { bandit: [], archer: [], gunner: [], shield: [], boss: [] };
    for (const [k, n] of [['bandit', 18], ['archer', 6], ['gunner', 4], ['shield', 5], ['boss', 1]]) for (let i = 0; i < n; i++) this.pool[k].push(new Actor(this.lib, k));
    this.arrowGeo = new THREE.BoxGeometry(0.05, 0.05, 1.1);
    this.arrowMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(2.6, 1.5, 0.7) });
    this.arrowMatMine = new THREE.MeshBasicMaterial({ color: new THREE.Color(1.1, 2.0, 3.0) });
    this.arrowPool = [];
    this.potGeo = new THREE.IcosahedronGeometry(0.22, 1);
    this.potMat = new THREE.MeshStandardMaterial({ color: 0x241a14, roughness: 0.6, emissive: 0x8a2a00, emissiveIntensity: 0.9 });
    this.potPool = [];
    this.stains = new Stains(this.gfx.scene, 48);
  }
  _arrow() { let m = this.arrowPool.pop(); if (!m) { m = new THREE.Mesh(this.arrowGeo, this.arrowMat); m.frustumCulled = false; } m.material = this.arrowMat; this.gfx.scene.add(m); return m; }
  _freeArrow(s) { this.gfx.scene.remove(s.mesh); this.arrowPool.push(s.mesh); }
  _pot() { let m = this.potPool.pop(); if (!m) m = new THREE.Mesh(this.potGeo, this.potMat); this.gfx.scene.add(m); return m; }
  _freePot(p) { this.gfx.scene.remove(p.mesh); this.potPool.push(p.mesh); }

  /* 视野扇形：所有敌人共用一张动态网格 */
  _mkCones() {
    // 每个敌人：中心 1 点 + 扇面外沿 + 描边外沿 + 描边内沿（各 N+1 点）
    const MAXC = 36, N = 20, V = 1 + 3 * (N + 1);
    this.coneN = N; this.coneV = V; this.coneMax = MAXC;
    this.conePos = new Float32Array(MAXC * V * 3); this.coneCol = new Float32Array(MAXC * V * 4);
    const idx = [];
    for (let c = 0; c < MAXC; c++) {
      const b = c * V, r0 = b + 1, o0 = r0 + N + 1, i0 = o0 + N + 1;
      for (let i = 0; i < N; i++) { idx.push(b, r0 + i, r0 + i + 1); idx.push(o0 + i, i0 + i, o0 + i + 1, o0 + i + 1, i0 + i, i0 + i + 1); }
    }
    const g = this.coneGeo = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(this.conePos, 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('aCol', new THREE.BufferAttribute(this.coneCol, 4).setUsage(THREE.DynamicDrawUsage));
    g.setIndex(idx); g.setDrawRange(0, 0);
    const m = new THREE.Mesh(g, new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, fog: false,
      vertexShader: 'attribute vec4 aCol; varying vec4 vCol; void main(){ vCol = aCol; gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.0); }',
      fragmentShader: 'varying vec4 vCol; void main(){ gl_FragColor = vec4(vCol.rgb, vCol.a); }'
    }));
    m.frustumCulled = false; m.renderOrder = 3; this.gfx.scene.add(m);
  }

  _makeHero() {
    const P = new Actor(this.lib, 'hero'); this.gfx.scene.add(P.P);
    this.hero = {
      P, trail: new Trail(this.gfx.scene, [0.7, 0.88, 1.0], 18), x: START.x, z: START.z, y: 0, yaw: Math.PI, vx: 0, vz: 0,
      hp: 100, maxHp: 100, state: 'idle', stateT: 0, combo: 0, comboStep: 0, comboT: 0, atk: null, atkK: 1, hitDone: false, buf: 0,
      lunge: 0, lungeLeft: 0, lungeX: 0, lungeZ: 0, lungeT: 0, dashCd: 0, dashCdMax: 1.4, dashDist: 6.6, dashDur: 0.2,
      inv: 0, kx: 0, kz: 0, moveK: 0, stepT: 0, fl: 0, haste: 0, search: null, calm: 9, overT: 0, trailOn: false,
      pt: new THREE.Vector3(), pb: new THREE.Vector3()
    };
    this.heroLight = this.gfx.lights.add(0, 3.4, 0, 0x9fc4ff, 2.4, 9, 0);   // 抬高并偏向镜头一侧：贴在胸口会把斗笠照成一团白
  }
  _parkHero() {
    const h = this.hero;
    h.x = START.x; h.z = START.z; h.y = 0; h.yaw = Math.PI; h.vx = h.vz = 0; h.state = 'idle'; h.stateT = 0; h.search = null; h.kx = h.kz = 0; h.fl = 0;
    h.P.clearOver(0); h.P.play('Sword_Idle', { fade: 0, restart: true }); h.trail.cut();
    this.cam.follow(h.x, h.z, 0, true); this.cam.zoomT = 1;
    this._dawn(0); this.world.secretOpen = false;
  }

  _spawn(kind, x, z, route, yaw) {
    const P = this.pool[kind].pop() || new Actor(this.lib, kind);
    this.gfx.scene.add(P.P);
    const C = EN[kind], K = EK[kind], hp = Math.round(C.hp * this.diff.hp);
    if (route && route.length > 1) yaw = Math.atan2(route[1][0] - x, route[1][1] - z);   // 巡逻的先朝下一个路点，别一出生就盯着出生点
    const e = {
      P, K, C, kind, x, z, y: 0, yaw: yaw || 0, homeYaw: yaw || 0, hp, maxHp: hp, r: K.r, scale: P.scale,
      state: 'patrol', stateT: 0, cd: rnd(0.2, 0.8), route: route || [[x, z]], ri: 0, wait: rnd(0, 2), seed: Math.random() * 10, wait2: 0,
      alert: false, see: 0, lostT: 0, lastX: x, lastZ: z, mark: '', shout: 0, hunt: false, huntT: 0, leash: 0,
      path: null, pi: 0, repath: 0, pgx: 0, pgz: 0, mx: 0, mz: 0, ms: 0,
      dead: false, deadT: 0, flash: 0, kx: 0, kz: 0, warn: null, hitDone: false, T: 0, rec: 0, restT: 1, atk: '', chain: 0, p2: false,
      jx: 0, jz: 0, sx: 0, sz: 0, hitN: 0, down: false, up: false, corpse: null, blockT: 0,
      trail: kind === 'boss' ? new Trail(this.gfx.scene, [1.0, 0.45, 0.25], 16) : null, trailOn: false, pt: new THREE.Vector3(), pb: new THREE.Vector3()
    };
    P.x = x; P.z = z; P.yaw = e.yaw; P.setFlash(0);
    P.play(K.idle, { fade: 0, restart: true }); if (K.over) P.over(K.over, { fade: 0, loop: true });
    this.enemies.push(e);
    return e;
  }
  _clearRaid() {
    for (const e of this.enemies) { if (e.trail) e.trail.dispose(); if (e.warn) this.fx.cancel(e.warn); this.gfx.scene.remove(e.P.P); e.P.clearOver(0); this.pool[e.kind].push(e.P); }
    this.enemies.length = 0;
    for (const s of this.shots) this._freeArrow(s); this.shots.length = 0;
    for (const p of this.pots) this._freePot(p); this.pots.length = 0;
    this.fx.clear(); this.stains.clear(); this.world.resetContainers(); this.coneGeo.setDrawRange(0, 0);
    this.ex = null; this.exT = 0; this.near = null;
  }

  // ---------------- 营地 ----------------
  toCamp() {
    this._clearRaid(); this._parkHero(); this.state = 'camp'; this.stateT = 0; this.result = null;
    this.stats = statsOf(this.meta); this.bag = bagOf(this.meta);
    this.audio.music('m_title'); this.ui.showCamp();
  }
  // 营地里的操作（仓库 / 行商 / 营帐）
  campAct(name, a, b, c) {
    const m = this.meta; let ok = false;
    if (name === 'buy') ok = buy(m, a);
    else if (name === 'sell') ok = sell(m, a, b);
    else if (name === 'sellAll') { const r = this.sellValuables(); ok = r.n > 0; }
    else if (name === 'upgrade') ok = upgrade(m, a);
    else if (name === 'equip') ok = equip(m, a, b);
    else if (name === 'unequip') ok = unequip(m, a, b);
    else if (name === 'move') ok = move(m, a, b, c);
    else if (name === 'pack') ok = usePack(m, a);
    else if (name === 'reset') { this.meta = resetMeta(); ok = true; }
    saveMeta(this.meta); this.stats = statsOf(this.meta); this.bag = bagOf(this.meta);
    this.audio.sfx(ok ? 'pickup' : 'block');
    return ok;
  }
  sellValuables() {
    const m = this.meta; let n = 0, v = 0;
    for (const where of ['stash', 'bag']) m[where] = m[where].filter((id) => { const d = ITEMS[id]; if (!d || d.c !== 'val') return true; n++; v += sellPrice(m, id); return false; });
    m.silver += v; saveMeta(m);
    return { n, v };
  }

  // ---------------- 开局 / 结算 ----------------
  startRaid(id) {
    if (this.state === 'raid') return;
    const m = this.meta, w = this.world;
    this.diff = DIFF.find((d) => d.id === id) || DIFF[1];
    this.stats = statsOf(m); this.bag = bagOf(m);
    this._clearRaid();
    this.containers = w.containers.map((c) => ({ kind: c.kind, x: c.x, z: c.z, lock: c.lock, mesh: c.mesh, loot: c.lock ? [] : rollLoot(c.kind, this.diff.loot), left: [], done: false, counted: false, isCorpse: false }));
    for (const s of w.spawns) this._spawn(s.kind, s.x, s.z, s.route, s.yaw);
    for (let i = 0; i < this.diff.extra; i++) { const s = w.extra[i]; this._spawn(s.kind, s.x, s.z, s.route, s.yaw); }
    const h = this.hero, st = this.stats;
    h.x = START.x; h.z = START.z; h.y = 0; h.yaw = Math.PI; h.hp = h.maxHp = st.maxHp; h.state = 'idle'; h.stateT = 0; h.combo = 0; h.buf = 0;
    h.dashCd = 0; h.inv = 0; h.kx = h.kz = 0; h.search = null; h.haste = 0; h.fl = 0; h.calm = 9; h.overT = 0;
    h.P.clearOver(0); h.P.play('Sword_Idle', { fade: 0, restart: true }); h.trail.cut();
    this.timeLeft = this.diff.time; this.raidT = 0; this.warned = false; this.reinf = false; this.stop = 0; this.slow = 0;
    this.exHit = 0; this._needHint = false;
    this.got = []; this.stat = { kills: 0, looted: 0, value: 0, hurt: 0 };
    this.state = 'raid'; this.stateT = 0; this.result = null; this.resultShown = false;
    this.cam.follow(h.x, h.z, 0, true);
    this._dawn(0); this.world.secretOpen = false;
    this.audio.music('m_act0'); this.audio.setRain(1);
    this.ui.showRaid(); this.ui.banner('夜探黑风寨'); this.ui.zone(this.zone()); this.ui.bagDirty = true;
    this.ui.hint(this.ui.raidHint(), 8);
  }
  _end(out, why) {
    if (this.state !== 'raid') return;
    const m = this.meta, h = this.hero;
    this.state = out ? 'out' : 'dead'; this.stateT = 0; this.resultShown = false;
    const lost = this.bag.items.map((i) => i.id);
    let usedToken = false;
    if (out) { usedToken = !!this.bag.take('token'); flushBag(m, this.bag); m.st.out++; this.audio.music('m_ending'); this.audio.sfx('clear'); this.ui.banner('全身而退'); }   // 寨主令用掉：不带出局
    else {
      m.bag = []; m.equip = { weapon: 'cleaver', armor: 'cloth', charm: [null, null] }; m.st.dead++;
      this.bag = new Bag(6, m.bagRows);
      if (h.state !== 'dead') { h.state = 'dead'; h.P.play('Death01', { loop: false, fade: 0.06 }); }
      this.gfx.whiteFlash = 0.3; this.audio.music('m_dead'); this.audio.sfx('dead'); this.ui.banner(why === 'dawn' ? '天亮被围' : '身死');
    }
    m.st.raids++; m.st.kills += this.stat.kills; m.st.best = Math.max(m.st.best, out ? this.stat.value : 0);
    saveMeta(m);
    this.result = { out, why: why || '', value: this.stat.value, kills: this.stat.kills, looted: this.stat.looted, time: this.raidT, got: usedToken ? this.got.filter((id) => id !== 'token') : this.got.slice(), lost: out ? [] : lost, usedToken };
    for (const e of this.enemies) if (e.warn) { this.fx.cancel(e.warn); e.warn = null; }
    this.ui.bagDirty = true;
  }
  // 放弃 = 身死
  abandon() { if (this.state === 'raid') this._end(false, 'quit'); }
  zone() { const z = this.hero.z; return z > 9.5 ? '竹林' : z > FORT_Z ? '荒村' : '黑风寨'; }

  // ---------------- 主循环 ----------------
  update(rdt) {
    if (!(rdt >= 0)) rdt = 0;
    this.stateT += rdt;
    let dt = rdt;
    if (this.state === 'raid') {
      if (this.stop > 0) { this.stop -= rdt; dt = 0; }
      else dt = rdt * (1 - 0.7 * this.slow);
      if (this.slow > 0) this.slow = Math.max(0, this.slow - rdt);
    } else if (this.state === 'out' || this.state === 'dead') dt = rdt * 0.6;
    this.dt = dt; this.time += dt;
    this.input.frame(rdt);
    if (this.state === 'raid' || this.state === 'out' || this.state === 'dead') this._raid(dt, rdt); else this._idle(dt, rdt);
    if ((this.state === 'out' || this.state === 'dead') && !this.resultShown && this.stateT > (this.state === 'out' ? 1.7 : 2.5)) { this.resultShown = true; this.ui.showResult(this.result); }
  }
  _idle(dt, rdt) {
    const h = this.hero;
    h.P.x = h.x; h.P.z = h.z; h.P.yaw = h.yaw; h.P.update(dt, rdt); h.trail.update(this.time);
    this.cam.follow(h.x, h.z, rdt, false); this.cam.apply(rdt);
    this.focus.set(this.cam.fx, 0, this.cam.fz);
    this.heroLight.x = h.x - 0.85; this.heroLight.z = h.z + 0.85;
  }
  _raid(dt, rdt) {
    const h = this.hero;
    if (this.state === 'raid') {
      this.raidT += dt; this.timeLeft -= dt;
      const tl = this.timeLeft;
      if (tl <= 120 && !this.warned) { this.warned = true; this.ui.banner('天将破晓'); this.audio.sfx('drum'); }
      if (tl <= 60 && !this.reinf) { this.reinf = true; this._reinforce(); }
      this._dawn(clamp(1 - tl / 150, 0, 1));
      if (tl <= 0) { this.timeLeft = 0; this._end(false, 'dawn'); }
      this._aim();
    }
    this._hero(dt, rdt);
    for (const e of this.enemies) this._enemy(e, dt, rdt);
    this._separate();
    this._shots(dt); this._pots(dt);
    this._extract(dt);
    this.near = this.state === 'raid' ? this._nearContainer() : null;
    this._cones();
    this.thunderT -= dt;
    if (this.thunderT <= 0) { this.thunderT = rnd(16, 34); this.gfx.flash = 1; this.thunderSfx = 0.5 + Math.random() * 1.2; }
    if (this.thunderSfx > 0) { this.thunderSfx -= dt; if (this.thunderSfx <= 0) this.audio.sfx('thunder'); }
    const look = this.state === 'raid' ? 0.22 : 0;
    this.cam.follow(h.x + h.vx * look, h.z + h.vz * look, rdt, false);
    this.cam.zoomT = this.state === 'raid' ? 1 : 0.8;
    this.cam.apply(rdt);
    this.focus.set(this.cam.fx, 0, this.cam.fz);
    this.heroLight.x = h.x - 0.85; this.heroLight.z = h.z + 0.85;
    this.world.secretOpen = this.bag.has('token');
  }
  _dawn(k) {
    const g = this.gfx;
    g.sky.u.uDawn.value = k * 0.9;
    g.moonBase = 1.5 * (1 - 0.4 * k);
    g.hemi.intensity = 0.55 + 0.6 * k; g.hemi.color.copy(NIGHT_HEMI).lerp(DAWN_HEMI, k);
    g.fogColor.copy(NIGHT_FOG).lerp(DAWN_FOG, k); g.scene.fog.color.copy(g.fogColor);
    g.ground.u.uTint.value.set(0.5 + 0.3 * k, 0.56 + 0.14 * k, 0.6 - 0.04 * k);
  }
  _aim() {
    const I = this.input; if (!I.mouse.down) return;
    const cam = this.gfx.camera, v = this._v;
    v.set(I.mouse.x / this.gfx.w * 2 - 1, -(I.mouse.y / this.gfx.h) * 2 + 1, 0.5).unproject(cam);
    const dx = v.x - cam.position.x, dy = v.y - cam.position.y, dz = v.z - cam.position.z;
    if (dy < -1e-4) { const t = -cam.position.y / dy; this.aimX = cam.position.x + dx * t; this.aimZ = cam.position.z + dz * t; }
  }

  // ---------------- 主角 ----------------
  _hero(dt, rdt) {
    const h = this.hero, I = this.input, st = this.stats, live = this.state === 'raid';
    h.stateT += dt; h.dashCd = Math.max(0, h.dashCd - dt); h.inv = Math.max(0, h.inv - dt); h.buf = Math.max(0, h.buf - rdt); h.fl = Math.max(0, h.fl - dt * 6);
    if (h.comboT > 0) { h.comboT -= dt; if (h.comboT <= 0) h.combo = 0; }
    if (h.haste > 0) h.haste -= dt;
    if (h.overT > 0) { h.overT -= dt; if (h.overT <= 0) h.P.clearOver(0.25); }
    h.calm += dt;
    if (st.regen > 0 && h.calm > 6 && h.hp < h.maxHp && h.state !== 'dead') h.hp = Math.min(h.maxHp, h.hp + st.regen * dt);
    if (h.state === 'dead') { h.vx = h.vz = 0; h.trailOn = false; this._syncHero(dt, rdt); return; }
    let ix = live ? I.ix : 0, iy = live ? I.iy : 0; const il = Math.hypot(ix, iy); if (il > 1) { ix /= il; iy /= il; }
    const wx = RIGHT.x * ix + FWD.x * iy, wz = RIGHT.z * ix + FWD.z * iy, has = il > 0.15;
    h.vx = 0; h.vz = 0; h.trailOn = false;
    if (live) {
      if (I.dash) { I.dash = false; this.heroDash(wx, wz, has); }
      if (I.search) { I.search = false; this._trySearch(); }
      if (I.heal) { I.heal = false; this.quickHeal(); }
      if (I.atk) this.heroAttack(wx, wz, has);
    } else { I.dash = I.search = I.heal = false; }
    switch (h.state) {
      case 'idle': {
        if (!has) { h.moveK = lerp(h.moveK, 0, 1 - Math.exp(-12 * dt)); h.P.play('Sword_Idle', { fade: 0.16 }); break; }
        h.yaw = turnTo(h.yaw, Math.atan2(wx, wz), 1 - Math.exp(-18 * dt));
        const sp = st.speed * il;
        h.vx = wx * sp; h.vz = wz * sp; h.x += h.vx * dt; h.z += h.vz * dt;
        h.moveK = lerp(h.moveK, il, 1 - Math.exp(-12 * dt));
        h.P.play('Jog_Fwd_Loop', { speed: 1.25 + 0.25 * h.moveK, fade: 0.1 });
        h.stepT += dt * h.moveK;
        if (h.stepT > 0.32) { h.stepT = 0; this.audio.sfx('step'); this.fx.burst(h.x, 0.08, h.z, 2, [0.45, 0.55, 0.7], 1.4, 0.25, 0.1, 6); }
        if (h.buf > 0) this._startAtk(wx, wz, has);
        break;
      }
      case 'atk': {
        const A = h.atk, K = h.atkK, hitT = (A.hit - A.start) / (A.speed * K), u = h.stateT;
        h.moveK = lerp(h.moveK, 0, 0.3);
        if (h.lungeLeft > 0) { const m = Math.min(h.lungeLeft, h.lunge * dt / h.lungeT); h.x += h.lungeX * m; h.z += h.lungeZ * m; h.lungeLeft -= m; }
        if (has) { h.vx = wx * st.speed * 0.3; h.vz = wz * st.speed * 0.3; h.x += h.vx * dt; h.z += h.vz * dt; }
        h.trailOn = u > hitT - 0.1 && u < hitT + 0.08;
        if (!h.hitDone && u >= hitT) { h.hitDone = true; this._heroHit(h.comboStep); }
        if (u >= A.dur / K) { h.state = 'idle'; h.stateT = 0; }
        else if (u >= A.cancel / K && h.buf > 0) this._startAtk(wx, wz, has);
        break;
      }
      case 'dash': {
        const sp = h.dashDist / h.dashDur;
        h.trailOn = true;
        h.x += Math.sin(h.yaw) * sp * dt; h.z += Math.cos(h.yaw) * sp * dt;
        this.fx.burst(h.x, 1.0, h.z, 2, [0.5, 0.75, 1.0], 1.6, 0.35, 0.32, 0);
        for (const s of this.shots) if (!s.dead && !s.mine && Math.hypot(s.x - h.x, s.z - h.z) < 1.9) this._deflect(s);
        if (h.stateT >= h.dashDur) { h.state = 'idle'; h.stateT = 0; }
        break;
      }
      case 'hurt': { if (h.stateT >= 0.22) { h.state = 'idle'; h.stateT = 0; } break; }
      case 'search': {
        const s = h.search;
        if (!s) { h.state = 'idle'; h.stateT = 0; break; }
        if (has && il > 0.4) { h.search = null; h.state = 'idle'; h.stateT = 0; break; }
        s.t += dt;
        if (s.t >= s.dur) { h.search = null; h.state = 'idle'; h.stateT = 0; this._openContainer(s.c); }
        break;
      }
    }
    if (h.kx || h.kz) { h.x += h.kx * dt; h.z += h.kz * dt; const k = Math.exp(-9 * dt); h.kx *= k; h.kz *= k; if (Math.abs(h.kx) + Math.abs(h.kz) < 0.05) h.kx = h.kz = 0; }
    if (h.state !== 'dash') for (const e of this.enemies) {
      if (e.dead) continue;
      const dx = h.x - e.x, dz = h.z - e.z, d = Math.hypot(dx, dz), m = 0.42 + e.r * 0.9;
      if (d < m && d > 1e-4) { const k = (m - d) / d; h.x += dx * k; h.z += dz * k; }
    }
    this.world.pushOut(h, 0.42);
    this._syncHero(dt, rdt);
  }
  _syncHero(dt, rdt) {
    const h = this.hero, P = h.P;
    P.x = h.x; P.y = h.y; P.z = h.z; P.yaw = h.yaw; P.setFlash(h.fl * 0.3);
    P.update(dt, rdt);
    if (h.trailOn) h.trail.push(P.tip(h.pt), P.base(h.pb), this.time);
    h.trail.update(this.time);
  }
  heroAttack(wx, wz, has) {
    const h = this.hero;
    if (this.state !== 'raid' || h.state === 'dead') return;
    if (h.state === 'dash' || h.state === 'hurt') { h.buf = 0.28; return; }
    if (h.state === 'search') { h.search = null; h.state = 'idle'; }
    if (h.state === 'atk' && h.stateT < h.atk.cancel / h.atkK) { h.buf = 0.32; return; }
    this._startAtk(wx, wz, has);
  }
  _startAtk(wx, wz, has) {
    const h = this.hero, step = h.combo, A = HERO_ATK[step], sp = h.haste > 0 ? 1.25 : 1;
    h.combo = (step + 1) % 3; h.comboStep = step;
    h.state = 'atk'; h.stateT = 0; h.atk = A; h.atkK = sp; h.hitDone = false; h.buf = 0; h.comboT = A.dur / sp + 0.45;
    const aim = this.input.aim;
    let dir = has ? Math.atan2(wx, wz) : h.yaw;
    if (aim) dir = Math.atan2(this.aimZ - h.z, this.aimX - h.x);
    const t = this._nearest(h.x, h.z, aim ? 7.5 : 6.2, dir, aim ? 1.1 : 2.2, aim);
    if (t) { h.yaw = Math.atan2(t.x - h.x, t.z - h.z); h.lunge = clamp(Math.hypot(t.x - h.x, t.z - h.z) - 1.5 - t.r * 0.5, 0, 3.6); }
    else { h.yaw = dir; h.lunge = 0.8; }
    h.lungeLeft = h.lunge; h.lungeX = Math.sin(h.yaw); h.lungeZ = Math.cos(h.yaw);
    h.lungeT = Math.min(0.14, (A.hit - A.start) / (A.speed * sp) * 0.85);
    h.P.play(A.clip, { start: A.start, speed: A.speed * sp, loop: false, fade: 0.05, restart: true });
    h.trail.cut(); this.audio.sfx('swing', step === 2 ? 2 : 1);
    const hitT = (A.hit - A.start) / (A.speed * sp);
    this.fx.slash(h.x + h.lungeX * 0.4, 1.15, h.z + h.lungeZ * 0.4, h.yaw, A.reach * 0.9, step === 1 ? -1 : 1, step === 2 ? 0.3 : -0.25, COL.slash, hitT + 0.1);
  }
  heroDash(wx, wz, has) {
    const h = this.hero;
    if (this.state !== 'raid' || h.state === 'dead' || h.dashCd > 0) return;
    h.yaw = has ? Math.atan2(wx, wz) : h.yaw;
    h.state = 'dash'; h.stateT = 0; h.buf = 0; h.search = null; h.moveK = 0; h.combo = 0;
    h.dashCdMax = this.stats.dashCd; h.dashCd = h.dashCdMax; h.inv = Math.max(h.inv, h.dashDur + 0.2);
    h.P.play('Sword_Dash_RM', { start: 0.12, speed: 1.6, loop: false, fade: 0.04 });
    h.trail.cut(); this.fx.puff(h.x, 0.3, h.z, 5, COL.dust, 2.6, 0.5, 0.9, 0.3);
    this.gfx.radial = 0.4; this.audio.sfx('dash');
  }
  _nearest(x, z, range, yaw, half, strict) {   // strict：鼠标瞄准时只打瞄准扇区里的，贴身的不算（否则鼠标指着别处却被背后的敌人拽过去）
    let best = null, bs = 1e9;
    for (const e of this.enemies) {
      if (e.dead) continue;
      const dx = e.x - x, dz = e.z - z, d = Math.hypot(dx, dz);
      if (d > range + e.r) continue;
      const a = Math.abs(angDiff(yaw, Math.atan2(dx, dz)));
      if (a > half && (strict || d > 1.7)) continue;
      const s = d + a * 1.5;
      if (s < bs) { bs = s; best = e; }
    }
    return best;
  }
  _heroHit(step) {
    const h = this.hero, A = HERO_ATK[step], heavy = A.heavy, reach = A.reach, half = A.half;
    for (const e of this.enemies) {
      if (e.dead) continue;
      const dx = e.x - h.x, dz = e.z - h.z, d = Math.hypot(dx, dz);
      if (d > reach + e.r) continue;
      if (d > 1.6 + e.r && Math.abs(angDiff(h.yaw, Math.atan2(dx, dz))) > half) continue;
      const nx = d > 1e-3 ? dx / d : Math.sin(h.yaw), nz = d > 1e-3 ? dz / d : Math.cos(h.yaw);
      const back = !e.alert && nx * Math.sin(e.yaw) + nz * Math.cos(e.yaw) > 0.2;      // 从背后偷袭未察觉的敌人
      const crit = Math.random() < this.stats.crit;
      let dmg = this.stats.dmg * A.dmg * (crit ? 1.8 : 1) * (back ? 4 : 1);
      dmg = Math.max(1, Math.round(dmg));
      if (back) this.ui.float('背刺', e.x, 2.5 * e.scale, e.z, 'perfect');
      this._damage(e, dmg, nx, nz, heavy, crit);
    }
    for (const s of this.shots) {
      if (s.dead || s.mine || Math.hypot(s.x - h.x, s.z - h.z) > reach + 0.6) continue;
      if (Math.abs(angDiff(h.yaw, Math.atan2(s.x - h.x, s.z - h.z))) < 1.25) this._deflect(s);
    }
  }

  // ---------------- 打击感 ----------------
  _feel(level, kill, nx, nz, k) {
    const heavy = level >= 2;
    this.stop = Math.max(this.stop, (kill ? (heavy ? 0.12 : 0.085) : (heavy ? 0.095 : 0.05)) * k);
    this.cam.shake = Math.max(this.cam.shake, (kill ? 0.5 : heavy ? 0.42 : 0.2) * k);
    this.cam.kick(nx, nz, (heavy ? 0.3 : 0.12) * k);
    if (heavy || kill) this.gfx.impact = Math.max(this.gfx.impact, kill ? 1 : 0.85);
    this.audio.sfx('hit', kill ? (heavy ? 3 : 2) : (heavy ? 1 : 0));
    if (k >= 1 && navigator.vibrate) { try { navigator.vibrate(heavy ? 28 : 12); } catch (e) { /* 不支持 */ } }
  }
  _damage(e, dmg, nx, nz, heavy, crit) {
    if (e.dead) return false;
    const boss = e.kind === 'boss', sc = e.scale;
    // 盾卫：正面轻击被格挡；重击（第三刀 / 弹反的箭）破盾
    if (e.kind === 'shield' && !heavy && !e.down && e.state !== 'broken' && e.state !== 'hurt' && nx * Math.sin(e.yaw) + nz * Math.cos(e.yaw) < -0.15) {
      const bx = e.x + Math.sin(e.yaw) * 0.6 * sc, bz = e.z + Math.cos(e.yaw) * 0.6 * sc;
      this.fx.burst(bx, 1.25, bz, 12, [1.0, 0.85, 0.5], 7, 0.28, 0.16);
      this.fx.flash(bx, 1.25, bz, 0xffe0a0, 7, 5, 0.1);
      this.ui.float('格挡', e.x, 2.05 * sc, e.z, 'deflect'); this.audio.sfx('block');
      this._feel(1, false, -nx, -nz, 0.6);
      e.P.play('Sword_Block', { start: 0.1, loop: false, fade: 0.04 }); e.blockT = 0.4; e.kx = nx * 2.5; e.kz = nz * 2.5;
      if (!e.alert) this._alert(e, true);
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
    this.ui.float(String(dmg), e.x, 1.95 * sc, e.z, crit ? 'dmg big' : (heavy ? 'dmg big' : 'dmg'));
    this._feel(heavy ? 2 : 1, kill, nx, nz, 1);
    if (kill) { this._kill(e, nx, nz, heavy); return true; }
    if (!e.alert) this._alert(e, true);
    if (boss) { if (e.state === 'rest') e.P.play('Hit_Chest', { loop: false, fade: 0.04 }); return true; }
    // 霸体：已经起手的招式，轻击打不断（只有第三刀 / 弹反的箭这种重击能破）
    const es = e.state;
    if (!heavy && (es === 'wind' || es === 'bashW' || es === 'bash' || es === 'aim' || es === 'throwW' || es === 'sweepW' || es === 'slamW' || es === 'leap' || es === 'palmW')) return true;
    if (e.warn) { this.fx.cancel(e.warn); e.warn = null; }
    e.trailOn = false; e.P.clearOver(0.05); e.blockT = 0;
    if (e.down) { e.stateT = 0; return true; }
    if (e.kind === 'shield' && heavy) { e.state = 'broken'; e.stateT = 0; e.P.play('Idle_Shield_Break', { loop: false, fade: 0.06 }); e.cd = Math.max(e.cd, 1.0); return true; }
    if (heavy) {
      e.hitN = 0; e.forceAtk = false;
      e.state = 'down'; e.stateT = 0; e.down = true; e.up = false; e.cd = Math.max(e.cd, 0.6);
      e.P.play('Hit_Knockback', { loop: false, fade: 0.05, speed: 1.15 });
    } else {
      // 轻击连中两刀：不再硬直，下一帧直接霸体反扑（逼玩家「砍两刀就闪」）
      e.hitN = this.time - (e.lastHitT || -9) < 1.4 ? e.hitN + 1 : 1; e.lastHitT = this.time;
      // 原来的条件是 e.state === 'chase'，永远不成立：第一刀就把状态改成了 hurt，第二刀时已经不是 chase
      if (e.hitN >= 2) { e.hitN = 0; e.forceAtk = true; e.state = 'chase'; e.stateT = 0; return true; }
      e.state = 'hurt'; e.stateT = 0; e.cd = Math.max(e.cd, 0.5);
      e.P.play((e.hitN & 1) ? 'Hit_Head' : 'Hit_Chest', { loop: false, fade: 0.04 });
    }
    return true;
  }
  _kill(e, nx, nz, heavy) {
    e.dead = true; e.deadT = 0; e.down = false; e.trailOn = false; e.mark = '';
    if (e.warn) { this.fx.cancel(e.warn); e.warn = null; }
    this.stat.kills++;
    e.P.clearOver(0.05);
    e.P.play(heavy || Math.random() < 0.5 ? 'Hit_Knockback' : 'Death01', { loop: false, fade: 0.05, speed: heavy ? 1.2 : 1 });
    this.fx.puff(e.x, 1.0 * e.scale, e.z, 6, COL.ink, 2.6, 0.7, 0.9, 0.6);
    e.kx = nx * (heavy ? 10 : 5); e.kz = nz * (heavy ? 10 : 5);
    this.stains.add(e.x, e.z, rnd(0.8, 1.2), 26);
    // 尸首可以搜
    e.corpse = { kind: e.kind === 'boss' ? 'boss' : 'corpse', x: e.x, z: e.z, lock: false, mesh: null, loot: rollLoot(e.kind === 'boss' ? 'boss' : 'corpse', this.diff.loot), left: [], done: false, counted: false, isCorpse: true };
    if (e.kind === 'boss') e.corpse.loot.unshift('token');   // 寨主令必掉：掉落表的概率会被 0.96 截断，抽不到就白杀
    this.containers.push(e.corpse);
    if (e.kind === 'boss') {
      this.slow = 1.1; this.ui.banner('寨主伏诛'); this.audio.sfx('drum'); this.audio.music('m_act0');
      for (const o of this.enemies) if (!o.dead && o.alert && o.kind !== 'boss') this._calm(o);
    }
  }
  _enemyHit(e, reach, half, dmg) {
    const h = this.hero, dx = h.x - e.x, dz = h.z - e.z, d = Math.hypot(dx, dz);
    if (d > reach + 0.3) return;
    if (d > 1.0 && Math.abs(angDiff(e.yaw, Math.atan2(dx, dz))) > half) return;
    this._hurtHero(dmg, e.x, e.z);
  }
  _hurtHero(dmg, sx, sz) {
    const h = this.hero;
    if (h.state === 'dead' || this.state !== 'raid' || h.inv > 0) return;
    dmg = Math.max(1, Math.round(dmg * this.diff.dmg * (1 - this.stats.red)));
    h.hp -= dmg; this.stat.hurt += dmg; h.calm = 0;
    if (this.exT > 0) this.exHit = 0.6;   // 撤离读条被打：0.6 秒内不再推进，并且往回掉
    this.gfx.hurt = 1; this.cam.shake = Math.max(this.cam.shake, 0.6); this.stop = Math.max(this.stop, 0.06);
    const dx = h.x - sx, dz = h.z - sz, d = Math.hypot(dx, dz) || 1;
    h.kx = dx / d * 7; h.kz = dz / d * 7;
    h.inv = 0.6; h.state = 'hurt'; h.stateT = 0; h.combo = 0; h.buf = 0; h.search = null;
    h.P.play('Hit_Chest', { loop: false, fade: 0.04 });
    this.audio.sfx('hurt'); this.ui.float('-' + dmg, h.x, 2.1, h.z, 'hurt');
    this.fx.puff(h.x, 1.0, h.z, 4, COL.ink, 2.2, 0.5, 0.7, 0.6);
    this.fx.spray(h.x, 1.1, h.z, dx / d, 0.3, dz / d, 8, COL.blood, 6, 0.3, 0.16, 0.8);
    if (navigator.vibrate) { try { navigator.vibrate(60); } catch (e) { /* 不支持 */ } }
    if (h.hp <= 0) { h.hp = 0; this._end(false, 'kill'); }
  }

  // ---------------- 敌人 ----------------
  _alert(e, quiet) {
    if (e.alert || e.dead) return;
    e.alert = true; e.see = 1; e.lostT = 0; e.lastX = this.hero.x; e.lastZ = this.hero.z; e.path = null; e.mark = '!'; e.wait2 = 0;
    if (e.state === 'patrol' || e.state === 'sus' || e.state === 'search') { e.state = 'chase'; e.stateT = 0; }
    if (!quiet) {
      this.ui.float('!', e.x, 2.5 * e.scale, e.z, 'alert'); this.audio.sfx('drum');
      for (const o of this.enemies) if (!o.dead && !o.alert && o !== e && Math.hypot(o.x - e.x, o.z - e.z) < 9) o.shout = 0.45 + Math.random() * 0.35;
    }
    if (e.kind === 'boss') { this.ui.banner('黑风寨主'); this.audio.music('m_boss'); this.audio.sfx('roar'); }
  }
  _calm(e) {
    e.alert = false; e.see = 0; e.mark = ''; e.state = 'patrol'; e.stateT = 0; e.path = null; e.wait = 0.5; e.lostT = 0; e.hunt = false;
    let bd = 1e9; e.route.forEach((p, i) => { const d = Math.hypot(p[0] - e.x, p[1] - e.z); if (d < bd) { bd = d; e.ri = i; } });
    if (e.warn) { this.fx.cancel(e.warn); e.warn = null; }
    if (e.kind === 'boss') this.audio.music('m_act0');
  }
  _loco(e, mv, k) {
    const K = e.K, P = e.P;
    if (e.blockT > 0) return;
    if (mv > 2.6) P.play(K.run, { speed: K.runK * k * (mv / 4.5), fade: 0.16 });
    else if (mv > 0.1) P.play('Walk_Loop', { speed: 1.1 * k, fade: 0.18 });
    else P.play(K.idle, { fade: 0.2 });
  }
  _sync(e, dt, rdt) {
    const P = e.P;
    P.x = e.x; P.y = e.y; P.z = e.z; P.yaw = e.yaw;
    P.update(dt, rdt);
    if (e.trail) { if (e.trailOn) e.trail.push(P.tip(e.pt), P.base(e.pb), this.time); e.trail.update(this.time); }
  }
  // 沿寻路结果走向 (tx,tz)，返回剩余直线距离
  _goto(e, tx, tz, speed, dt) {
    const d = Math.hypot(tx - e.x, tz - e.z);
    if (d < 0.4) return d;
    e.repath -= dt;
    if (!e.path || e.repath <= 0 || Math.hypot(e.pgx - tx, e.pgz - tz) > 1.6) {
      e.path = this.world.nav.path(e.x, e.z, tx, tz) || [{ x: tx, z: tz }];
      e.pi = 0; e.repath = 0.6 + Math.random() * 0.5; e.pgx = tx; e.pgz = tz;
    }
    let wp = e.path[e.pi];
    while (e.pi < e.path.length - 1 && Math.hypot(wp.x - e.x, wp.z - e.z) < 0.6) { e.pi++; wp = e.path[e.pi]; }
    const wx = wp.x - e.x, wz = wp.z - e.z, wl = Math.hypot(wx, wz) || 1e-3;
    e.mx = wx / wl; e.mz = wz / wl; e.ms = speed;
    return d;
  }
  _enemy(e, dt, rdt) {
    const h = this.hero, P = e.P, K = e.K, C = e.C, live = this.state === 'raid' && h.state !== 'dead';
    if (e.dead) {
      e.deadT += dt;
      if (e.corpse && e.corpse.done && e.deadT > 0.6) P.y -= dt * 0.7;
      if (e.kx || e.kz) { e.x += e.kx * dt; e.z += e.kz * dt; const k = Math.exp(-6 * dt); e.kx *= k; e.kz *= k; this.world.pushOut(e, e.r); }
      this._sync(e, dt, rdt);
      return;
    }
    e.stateT += dt; e.flash = Math.max(0, e.flash - dt * 7); e.cd -= dt; e.ms = 0;
    if (e.blockT > 0) e.blockT -= dt;
    P.setFlash(e.flash * (e.kind === 'boss' ? 0.16 : 0.3));
    if (e.kx || e.kz) { e.x += e.kx * dt; e.z += e.kz * dt; const k = Math.exp(-9 * dt); e.kx *= k; e.kz *= k; if (Math.abs(e.kx) + Math.abs(e.kz) < 0.05) e.kx = e.kz = 0; }
    const dx = h.x - e.x, dz = h.z - e.z, d = Math.hypot(dx, dz) || 1e-3, toYaw = Math.atan2(dx, dz), ux = dx / d, uz = dz / d;
    let mv = 0, face = true, mdx = ux, mdz = uz;
    // ---- 感知 ----
    const R = C.sight * this.diff.sight * this.stats.sight;
    const vis = live && this.raidT > 4 && d < R * 1.5 && this.world.sightClear(e.x, e.z, h.x, h.z);   // 开局 4 秒不感知，免得刚落地就被发现
    if (!e.alert) {
      let v = 0;
      if (vis && d < R) { const a = Math.abs(angDiff(e.yaw, toYaw)); if (a < 1.05 || d < 2.2) v = 1; else if (a < 2.0) v = 0.4; }
      if (v > 0) {
        e.see += lerp(3.4, 0.5, d / R) * v * dt * (h.state === 'dash' ? 1.5 : 1); e.lastX = h.x; e.lastZ = h.z;
        if (e.see > 0.45 && e.state === 'patrol') { e.state = 'sus'; e.stateT = 0; e.mark = '?'; e.wait2 = 0; this.audio.sfx('glint'); }
      } else e.see = Math.max(0, e.see - dt * 0.4);
      if (e.see >= 1) this._alert(e);
      if (e.shout > 0) { e.shout -= dt; if (e.shout <= 0) this._alert(e, true); }
    } else {
      if (vis) { e.lostT = 0; e.lastX = h.x; e.lastZ = h.z; } else e.lostT += dt;
      if (e.hunt) { e.huntT -= dt; if (e.huntT <= 0) { e.huntT = 1.2; e.lastX = h.x; e.lastZ = h.z; } }
      if (e.state === 'chase' && e.lostT > 4.5 && !e.hunt) { e.state = 'search'; e.stateT = 0; e.mark = '?'; e.wait2 = 0; e.path = null; }
      if (e.kind === 'boss' && h.z > -9.5) { e.leash += dt; if (e.leash > 2.5) this._calm(e); } else e.leash = 0;
    }
    switch (e.state) {
      case 'patrol': {
        const wp = e.route[e.ri];
        if (e.route.length === 1) {
          if (Math.hypot(wp[0] - e.x, wp[1] - e.z) > 0.8) { this._goto(e, wp[0], wp[1], C.walk, dt); break; }
          face = false; e.yaw = e.homeYaw + Math.sin(this.time * 0.45 + e.seed) * 0.75;
          break;
        }
        if (e.wait > 0) { e.wait -= dt; face = false; e.yaw += Math.sin(this.time * 0.9 + e.seed) * 0.7 * dt; if (e.wait <= 0) e.ri = (e.ri + 1) % e.route.length; break; }
        if (this._goto(e, wp[0], wp[1], C.walk, dt) < 0.7) e.wait = rnd(1.4, 3.4);
        break;
      }
      case 'sus': {
        const dd = Math.hypot(e.lastX - e.x, e.lastZ - e.z);
        if (e.stateT < 0.7) { mdx = e.lastX - e.x; mdz = e.lastZ - e.z; }
        else if (dd > 1.6) this._goto(e, e.lastX, e.lastZ, C.walk * 1.5, dt);
        else { face = false; e.yaw += Math.sin(this.time * 1.7 + e.seed) * 1.2 * dt; }
        if (e.see <= 0.02) { e.wait2 += dt; if (e.wait2 > 2.5) this._calm(e); } else e.wait2 = 0;
        if (e.stateT > 10) this._calm(e);
        break;
      }
      case 'search': {
        const dd = this._goto(e, e.lastX, e.lastZ, C.speed * 0.7, dt);
        if (dd < 1.3 || e.stateT > 9) { face = false; e.yaw += dt * 1.6; e.wait2 += dt; if (e.wait2 > 3.2) this._calm(e); }
        else e.wait2 = 0;
        break;
      }
      case 'chase': {
        if (!live) { e.state = 'search'; e.stateT = 0; break; }
        const kind = e.kind;
        if (kind === 'bandit') {
          if (vis && d < 2.8 && (e.cd <= 0 || e.forceAtk)) {
            const A = K.atk; e.state = 'wind'; e.stateT = 0; e.T = (A.hit - A.start) / A.speed; e.rec = (A.end - A.hit) / A.speed; e.hitDone = false; e.forceAtk = false; e.hitN = 0;
            P.play(A.clip, { start: A.start, speed: A.speed, loop: false, fade: 0.1, restart: true });
            e.warn = this.fx.warnArc(e.x, e.z, e.yaw, 3.1, e.T);
            this._tip('armor', '敌人起手会霸体：红圈亮起就「闪」');
            break;
          }
          if (vis && d < 2.1) break;
          this._goto(e, e.lastX, e.lastZ, C.speed, dt);
        } else if (kind === 'shield') {
          if (vis && d < 6.2 && (d > 2.0 || e.forceAtk) && (e.cd <= 0 || e.forceAtk)) {
            e.state = 'bashW'; e.stateT = 0; e.T = 0.62; e.hitDone = false; e.forceAtk = false; e.hitN = 0;
            P.play('Shield_Dash_RM', { start: 0, speed: 0.3, loop: false, fade: 0.1, restart: true });
            e.warn = this.fx.warnBox(e.x, e.z, e.yaw, 2.0, 6.4, e.T);
            this._tip('armor', '敌人起手会霸体：红圈亮起就「闪」');
            break;
          }
          if (d > 2.3) this._goto(e, e.lastX, e.lastZ, C.speed, dt);
        } else if (kind === 'archer') {
          if (vis && d < 13 && (e.cd <= 0 || e.forceAtk)) {
            e.state = 'aim'; e.stateT = 0; e.T = 0.85; e.hitDone = false; e.forceAtk = false; e.hitN = 0;
            P.over('Pistol_Aim_Neutral', { loop: true, fade: 0.18 }); this.audio.sfx('draw');
            e.warn = this.fx.warnBox(e.x, e.z, e.yaw, 0.45, Math.min(16, d + 1.5), e.T, [1.0, 0.55, 0.2]);
            break;
          }
          if (!vis || d > 11.5) this._goto(e, e.lastX, e.lastZ, C.speed, dt);
          else if (d < 5 && this.world.nav.walk(e.x - ux * 1.3, e.z - uz * 1.3)) { e.mx = -ux; e.mz = -uz; e.ms = C.speed * 0.8; }
        } else if (kind === 'gunner') {
          if (vis && d < 13.5 && (d > 3.2 || e.forceAtk) && (e.cd <= 0 || e.forceAtk)) {
            const A = K.atk; e.state = 'throwW'; e.stateT = 0; e.T = (A.hit - A.start) / A.speed; e.rec = (A.end - A.hit) / A.speed + 0.25; e.hitDone = false; e.forceAtk = false; e.hitN = 0;
            P.play(A.clip, { start: A.start, speed: A.speed, loop: false, fade: 0.1, restart: true });
            let px = h.x + h.vx * 0.5 - e.x, pz = h.z + h.vz * 0.5 - e.z; const pl = Math.hypot(px, pz);
            if (pl > 13) { px *= 13 / pl; pz *= 13 / pl; }
            e.jx = e.x + px; e.jz = e.z + pz;
            if (!this.world.nav.walk(e.jx, e.jz)) { e.jx = h.x; e.jz = h.z; }
            e.warn = this.fx.warnCircle(e.jx, e.jz, 2.6, e.T + 0.55);
            break;
          }
          if (!vis || d > 12) this._goto(e, e.lastX, e.lastZ, C.speed, dt);
          else if (d < 4 && this.world.nav.walk(e.x - ux * 1.3, e.z - uz * 1.3)) { e.mx = -ux; e.mz = -uz; e.ms = C.speed * 0.8; }
        } else {
          if (!e.p2 && e.hp < e.maxHp * 0.5) {
            e.p2 = true; e.state = 'roar'; e.stateT = 0; P.play('Idle_Rail_Call', { speed: 1.7, loop: false, fade: 0.12 });
            this.audio.sfx('roar'); this.ui.banner('寨主震怒'); this.cam.shake = 0.5;
            break;
          }
          if (e.cd <= 0 && vis) { this._bossAtk(e, d, h); break; }
          if (d > 3.4) this._goto(e, e.lastX, e.lastZ, C.speed * (e.p2 ? 1.15 : 1), dt);
        }
        break;
      }
      case 'wind': {
        face = e.stateT < e.T - 0.18;
        if (!e.hitDone && e.stateT >= e.T) { e.hitDone = true; e.warn = null; this.audio.sfx('swing', 1); this._enemyHit(e, 3.1, 1.3, C.dmg); }
        if (e.stateT >= e.T + e.rec) { e.state = 'chase'; e.stateT = 0; e.cd = rnd(0.5, 1.2); }
        break;
      }
      case 'bashW': {
        face = e.stateT < e.T - 0.2;
        if (e.stateT >= e.T) { e.state = 'bash'; e.stateT = 0; e.hitDone = false; e.warn = null; this.audio.sfx('dash'); }
        break;
      }
      case 'bash': {
        const sp = 19; face = false;
        e.x += Math.sin(e.yaw) * sp * dt; e.z += Math.cos(e.yaw) * sp * dt;
        if (!e.hitDone && live) {
          const px = h.x - e.x, pz = h.z - e.z, along = px * Math.sin(e.yaw) + pz * Math.cos(e.yaw), perp = px * Math.cos(e.yaw) - pz * Math.sin(e.yaw);
          if (along > -0.9 && along < 1.5 && Math.abs(perp) < 1.15) { e.hitDone = true; this._hurtHero(C.dmg, e.x, e.z); }
        }
        if (e.stateT * sp >= 6.2 || !this.world.nav.walk(e.x + Math.sin(e.yaw) * 0.9, e.z + Math.cos(e.yaw) * 0.9)) { e.state = 'rest'; e.stateT = 0; e.restT = 1.0; }
        break;
      }
      case 'rest': { face = false; if (e.stateT >= e.restT) { e.state = 'chase'; e.stateT = 0; e.cd = rnd(1.0, 1.9); } break; }
      case 'aim': {
        face = e.stateT < e.T - 0.22;
        if (e.warn) { e.warn.m.position.set(e.x, 0.045, e.z); e.warn.m.rotation.y = e.yaw; e.warn.m.scale.z = Math.min(16, d + 1.5); }
        if (e.stateT >= e.T) { e.state = 'loose'; e.stateT = 0; e.warn = null; P.over('Pistol_Shoot', { loop: false, fade: 0.03, restart: true }); this._shoot(e); }
        break;
      }
      case 'loose': { face = false; if (e.stateT >= 0.35) { e.state = 'chase'; e.stateT = 0; P.clearOver(0.22); e.cd = rnd(1.5, 2.5); } break; }
      case 'throwW': {
        face = e.stateT < e.T - 0.25;
        if (!e.hitDone && e.stateT >= e.T) { e.hitDone = true; this._throwPot(e); }
        if (e.stateT >= e.T + e.rec) { e.state = 'chase'; e.stateT = 0; e.cd = rnd(2.0, 3.2); }
        break;
      }
      case 'sweepW': {
        face = e.stateT < e.T - 0.2; e.trailOn = e.stateT > e.T - 0.12;
        if (e.stateT >= e.T) {
          e.hitDone = true; e.warn = null; this.audio.sfx('bossSwing'); this._enemyHit(e, 4.8, 1.3, C.dmg);
          if (e.p2 && e.chain < 1) {
            e.chain++; e.stateT = 0; e.T = 0.46; P.play('Sword_Regular_A', { start: 0, speed: 0.75, loop: false, fade: 0.1, restart: true });
            e.warn = this.fx.warnArc(e.x, e.z, e.yaw, 4.8, e.T);
          } else { e.state = 'rest'; e.stateT = 0; e.restT = e.p2 ? 0.75 : 1.05; P.play('Sword_Regular_A_Rec', { loop: false, fade: 0.1 }); }
        }
        break;
      }
      case 'slamW': {
        if (e.stateT >= e.T) { e.state = 'leap'; e.stateT = 0; e.sx = e.x; e.sz = e.z; P.play('NinjaJump_Idle_Loop', { fade: 0.1 }); }
        break;
      }
      case 'leap': {
        const u = Math.min(1, e.stateT / 0.5); face = false;
        e.x = lerp(e.sx, e.jx, u); e.z = lerp(e.sz, e.jz, u); e.y = Math.sin(u * Math.PI) * 3.4;
        if (u >= 1) {
          e.y = 0; e.warn = null;
          this.fx.shock(e.x, e.z, 0.8, 4.6, 0.45, [1.0, 0.5, 0.25]); this.fx.burst(e.x, 0.3, e.z, 22, COL.fire, 8, 0.5, 0.26); this.fx.puff(e.x, 0.4, e.z, 8, COL.dust, 3.4, 0.9, 1.5, 0.5);
          this.audio.sfx('slam'); this.cam.shake = Math.max(this.cam.shake, 0.7);
          if (live && Math.hypot(h.x - e.x, h.z - e.z) < 3.9) this._hurtHero(26, e.x, e.z);
          P.play('NinjaJump_Land', { start: 0.08, speed: 1.2, loop: false, fade: 0.05 });
          e.state = 'rest'; e.stateT = 0; e.restT = e.p2 ? 0.8 : 1.15;
        }
        break;
      }
      case 'palmW': {
        face = false;
        if (e.stateT >= e.T) {
          e.warn = null; this.audio.sfx('palm');
          const fx = Math.sin(e.yaw), fz = Math.cos(e.yaw);
          for (let k = 0; k < 6; k++) { const q = 1.6 + k * 2; this.fx.shock(e.x + fx * q, e.z + fz * q, 0.3, 1.7, 0.3 + k * 0.05, [1.0, 0.45, 0.2]); this.fx.burst(e.x + fx * q, 0.5, e.z + fz * q, 5, COL.fire, 5, 0.4, 0.22); }
          const px = h.x - e.x, pz = h.z - e.z, along = px * fx + pz * fz, perp = px * fz - pz * fx;
          if (live && along > 0 && along < 12.5 && Math.abs(perp) < 1.3) this._hurtHero(18, e.x, e.z);
          e.state = 'rest'; e.stateT = 0; e.restT = e.p2 ? 0.6 : 0.85;
        }
        break;
      }
      case 'roar': { face = false; if (e.stateT >= 1.0) { e.state = 'chase'; e.stateT = 0; e.cd = 0.4; } break; }
      case 'hurt': { if (e.stateT >= 0.34) { e.state = 'chase'; e.stateT = 0; } break; }
      case 'down': {
        if (e.stateT >= 0.8 && !e.up) { e.up = true; P.play('LayToIdle', { loop: false, fade: 0.1, speed: 1.7, start: 0.25 }); }
        if (e.stateT >= 1.55) { e.state = 'chase'; e.stateT = 0; e.down = false; e.up = false; e.cd = Math.max(e.cd, 0.5); }
        break;
      }
      case 'broken': {
        face = false;
        if (e.stateT >= 1.7) { e.state = 'chase'; e.stateT = 0; P.over(K.over, { fade: 0.25, loop: true }); e.cd = Math.max(e.cd, 0.4); }
        break;
      }
    }
    if (e.ms > 0) { e.x += e.mx * e.ms * dt; e.z += e.mz * e.ms * dt; mv = e.ms; mdx = e.mx; mdz = e.mz; }
    if (face) e.yaw = turnTo(e.yaw, Math.atan2(mdx, mdz), 1 - Math.exp(-(e.alert ? 9 : 5) * dt));
    const st = e.state;
    if (st === 'patrol' || st === 'sus' || st === 'search' || st === 'chase' || st === 'rest') this._loco(e, mv, e.alert ? 1 : 0.8);
    this.world.pushOut(e, e.r);
    this._sync(e, dt, rdt);
  }
  _tip(id, text) { if (this.tips[id]) return; this.tips[id] = true; this.ui.hint(text, 3.5); }
  _bossAtk(e, d, h) {
    const r = Math.random(), p2 = e.p2, P = e.P;
    this._tip('armor', '敌人起手会霸体：红圈亮起就「闪」');
    if (d < 5 && r < 0.75) {
      e.state = 'sweepW'; e.stateT = 0; e.T = p2 ? 0.58 : 0.76; e.hitDone = false; e.chain = 0;
      P.play('Sword_Regular_A', { start: 0, speed: 0.43 / e.T * 0.8, loop: false, fade: 0.12, restart: true });
      e.warn = this.fx.warnArc(e.x, e.z, e.yaw, 4.8, e.T);
    } else if (d < 10 && r < 0.86) {
      e.state = 'slamW'; e.stateT = 0; e.T = p2 ? 0.8 : 0.95; e.hitDone = false;
      e.jx = h.x + h.vx * 0.3; e.jz = Math.min(-13.4, h.z + h.vz * 0.3);
      if (!this.world.nav.walk(e.jx, e.jz)) { const c = this.world.nav.center(this.world.nav.near(e.jx, e.jz)); e.jx = c.x; e.jz = c.z; }
      P.play('NinjaJump_Start', { start: 0.25, speed: 0.37 / e.T, loop: false, fade: 0.12, restart: true });
      e.warn = this.fx.warnCircle(e.jx, e.jz, 3.9, e.T + 0.5);
    } else {
      e.state = 'palmW'; e.stateT = 0; e.T = p2 ? 0.62 : 0.8; e.hitDone = false;
      e.yaw = Math.atan2(h.x - e.x, h.z - e.z);
      P.play('Spell_Simple_Enter', { start: 0, speed: 0.5, loop: false, fade: 0.12, restart: true });
      e.warn = this.fx.warnBox(e.x, e.z, e.yaw, 2.6, 12.5, e.T);
    }
  }
  _separate() {
    const E = this.enemies;
    for (let i = 0; i < E.length; i++) {
      const a = E[i]; if (a.dead) continue;
      for (let j = i + 1; j < E.length; j++) {
        const b = E[j]; if (b.dead) continue;
        const dx = b.x - a.x, dz = b.z - a.z, m = a.r + b.r + 0.15, d2 = dx * dx + dz * dz;
        if (d2 < m * m && d2 > 1e-6) { const d = Math.sqrt(d2), k = (m - d) / d * 0.5; a.x -= dx * k; a.z -= dz * k; b.x += dx * k; b.z += dz * k; }
      }
    }
  }

  // ---------------- 箭 / 火罐 ----------------
  _shoot(e) {
    const yaw = e.yaw, sp = 26;
    const s = { x: e.x + Math.sin(yaw) * 0.7, z: e.z + Math.cos(yaw) * 0.7, vx: Math.sin(yaw) * sp, vz: Math.cos(yaw) * sp, yaw, life: 1.1, dmg: e.C.dmg, mine: false, owner: e, dead: false, mesh: this._arrow() };
    s.mesh.position.set(s.x, 1.3, s.z); s.mesh.rotation.y = yaw;
    this.shots.push(s); this.audio.sfx('arrow');
  }
  _deflect(s) {
    const o = s.owner; let dx = -s.vx, dz = -s.vz;
    if (o && !o.dead) { dx = o.x - s.x; dz = o.z - s.z; }
    const l = Math.hypot(dx, dz) || 1; s.vx = dx / l * 30; s.vz = dz / l * 30; s.yaw = Math.atan2(s.vx, s.vz); s.mine = true; s.life = 1.2; s.mesh.material = this.arrowMatMine;
    this.fx.burst(s.x, 1.3, s.z, 10, [0.7, 0.9, 1.0], 6, 0.25, 0.18); this.audio.sfx('deflect');
    this.ui.float('弹反', this.hero.x, 2.3, this.hero.z, 'deflect');
  }
  _shots(dt) {
    for (let i = this.shots.length - 1; i >= 0; i--) {
      const s = this.shots[i];
      s.life -= dt; s.x += s.vx * dt; s.z += s.vz * dt;
      s.mesh.position.set(s.x, 1.3, s.z); s.mesh.rotation.y = s.yaw;
      let gone = s.life <= 0 || !this.world.nav.walk(s.x, s.z);
      if (gone) this.fx.burst(s.x, 1.3, s.z, 5, COL.spark, 4, 0.22, 0.12);
      else if (!s.mine) {
        const h = this.hero;
        if (h.state !== 'dead' && Math.hypot(s.x - h.x, s.z - h.z) < 0.75) {
          if (h.inv > 0) { if (h.state === 'dash') this._deflect(s); }
          else { this._hurtHero(s.dmg, s.x - s.vx, s.z - s.vz); gone = true; }
        }
      } else {
        for (const e of this.enemies) {
          if (e.dead || Math.hypot(e.x - s.x, e.z - s.z) > e.r + 0.5) continue;
          const l = Math.hypot(s.vx, s.vz); this._damage(e, Math.round(this.stats.dmg * 2), s.vx / l, s.vz / l, true); gone = true; break;
        }
      }
      if (gone) { s.dead = true; this._freeArrow(s); this.shots.splice(i, 1); }
    }
  }
  _throwPot(e) {
    const p = { x0: e.x, z0: e.z, tx: e.jx, tz: e.jz, x: e.x, y: 1.6, z: e.z, t: 0, T: 0.55, dmg: e.C.dmg, mesh: this._pot() };
    p.mesh.position.set(p.x, p.y, p.z); this.pots.push(p); this.audio.sfx('throw');
  }
  _pots(dt) {
    for (let i = this.pots.length - 1; i >= 0; i--) {
      const p = this.pots[i]; p.t += dt; const u = Math.min(1, p.t / p.T);
      p.x = lerp(p.x0, p.tx, u); p.z = lerp(p.z0, p.tz, u); p.y = 1.6 + Math.sin(u * Math.PI) * 3.2 - u * 1.4;
      p.mesh.position.set(p.x, p.y, p.z); p.mesh.rotation.x += dt * 9;
      this.gfx.glows.add(p.x, p.y + 0.2, p.z, 0.6, 0.6, 1.0, 0.5, 0.15, 0.6);
      if (u >= 1) { this._explode(p.tx, p.tz, p.dmg); this._freePot(p); this.pots.splice(i, 1); }
    }
  }
  _explode(x, z, dmg) {
    this.fx.shock(x, z, 0.6, 3.3, 0.4, [1.0, 0.6, 0.25]); this.fx.burst(x, 0.5, z, 26, COL.fire, 9, 0.6, 0.3); this.fx.puff(x, 0.6, z, 8, [0.08, 0.07, 0.07], 3, 1.2, 1.6, 0.6);
    this.fx.flash(x, 1.5, z, 0xff8030, 22, 14, 0.35); this.audio.sfx('boom'); this.cam.shake = Math.max(this.cam.shake, 0.55);
    this.stains.add(x, z, 1.3, 16);
    const h = this.hero;
    if (Math.hypot(h.x - x, h.z - z) < 2.6) this._hurtHero(dmg, x, z);
    for (const e of this.enemies) {
      if (e.dead) continue; const dx = e.x - x, dz = e.z - z, d = Math.hypot(dx, dz);
      if (d < 2.6) this._damage(e, 30, d > 1e-3 ? dx / d : 1, d > 1e-3 ? dz / d : 0, true);
    }
  }

  // ---------------- 搜刮 / 行囊 ----------------
  _nearContainer() {
    const h = this.hero; let best = null, bd = 2.1;
    for (const c of this.containers) { if (c.done) continue; const d = Math.hypot(c.x - h.x, c.z - h.z); if (d < bd) { bd = d; best = c; } }
    for (const e of this.enemies) { const c = e.corpse; if (!c || c.done) continue; const d = Math.hypot(c.x - h.x, c.z - h.z); if (d < bd) { bd = d; best = c; } }   // 尸首也能翻
    return best;
  }
  _trySearch() {
    const h = this.hero;
    if (this.state !== 'raid' || h.state !== 'idle') return;
    const c = this._nearContainer(); if (!c) return;
    if (c.lock && !this.bag.has('key')) { this.ui.hint('上锁了，要一把铜钥匙', 2); this.audio.sfx('block'); return; }
    h.state = 'search'; h.stateT = 0; h.search = { c, t: 0, dur: CONT[c.kind].t * this.stats.searchK };
    h.yaw = Math.atan2(c.x - h.x, c.z - h.z); h.P.play('Crouch_Idle_Loop', { fade: 0.15 }); this.audio.sfx('click');
  }
  _openContainer(c) {
    const h = this.hero;
    if (c.lock) { c.lock = false; this.bag.take('key'); this.ui.float('用掉铜钥匙', c.x, 2.2, c.z, 'ready'); }
    if (!c.loot.length && !c.left.length) c.loot = rollLoot(c.kind, this.diff.loot);
    const got = [], full = [];
    for (const id of c.loot.concat(c.left)) { if (this.bag.add(id)) { got.push(id); this.stat.value += ITEMS[id].v; this.got.push(id); } else full.push(id); }
    c.loot = []; c.left = full; c.done = !full.length;
    if (!c.isCorpse && c.done) this.world.openContainer(c);   // 还有货没拿走时不能换成「已搜空」的样子
    got.forEach((id, i) => this.ui.float('+ ' + ITEMS[id].n, c.x, 1.5 + i * 0.42, c.z, 'loot r' + ITEMS[id].r));
    if (full.length) { this.ui.banner('行囊已满'); this.ui.float('还剩 ' + full.length + ' 件', c.x, 2.0 + got.length * 0.42, c.z, 'loot r0'); this.audio.sfx('block'); } else this.audio.sfx('pickup');
    if (got.length && !c.counted) { c.counted = true; this.stat.looted++; }   // 一处只记一次：行囊满了反复翻不会把「搜刮处数」刷上去
    this.ui.bagDirty = true; this.fx.beam(c.x, 0.2, c.z, 0.9, 3.2, [1.0, 0.85, 0.5], 0.5, 0.4);
    h.calm = Math.min(h.calm, 3);
  }
  healCount() { let n = 0; for (const it of this.bag.items) { const d = ITEMS[it.id]; if (d.c === 'use' && d.use !== 'haste') n++; } return n; }
  quickHeal() {
    const h = this.hero;
    if (this.state !== 'raid' || h.state === 'dead') return false;
    if (h.hp >= h.maxHp) { this.ui.hint('气血已满', 1.2); return false; }
    const need = h.maxHp - h.hp; let best = -1, bs = 1e9;
    this.bag.items.forEach((it, i) => {
      const d = ITEMS[it.id]; if (d.c !== 'use' || d.use === 'haste') return;
      const amt = d.use === 'full' ? 999 : d.amt, score = (amt >= need ? amt : 1000 + amt) + d.v * 0.01;
      if (score < bs) { bs = score; best = i; }
    });
    if (best < 0) { this.ui.hint('没有伤药', 1.2); this.audio.sfx('block'); return false; }
    return this.raidUse(best);
  }
  raidUse(i) {
    const h = this.hero, it = this.bag.items[i]; if (!it) return false;
    const d = ITEMS[it.id]; if (d.c !== 'use' || h.state === 'dead') return false;
    if (d.use === 'heal') { h.hp = Math.min(h.maxHp, h.hp + d.amt); this.ui.float('+' + d.amt, h.x, 2.2, h.z, 'heal'); }
    else if (d.use === 'full') { h.hp = h.maxHp; this.ui.float('气血全满', h.x, 2.2, h.z, 'heal'); }
    else if (d.use === 'haste') { h.haste = d.amt; this.ui.float('凝神', h.x, 2.2, h.z, 'ready'); }
    this.bag.removeAt(i);
    h.P.over('Consume', { loop: false, fade: 0.12, restart: true }); h.overT = 1.0;
    this.audio.sfx('pickup'); this.ui.bagDirty = true;
    return true;
  }
  raidDrop(i) {
    const it = this.bag.items[i]; if (!it) return false;
    this.bag.removeAt(i); this.ui.hint('丢弃 ' + ITEMS[it.id].n, 1.2); this.audio.sfx('click'); this.ui.bagDirty = true;
    return true;
  }
  raidEquip(i) {
    const m = this.meta, it = this.bag.items[i]; if (!it) return false;
    const d = ITEMS[it.id]; if (d.c !== 'weapon' && d.c !== 'armor' && d.c !== 'charm') return false;
    if (d.c === 'charm') {
      if (m.equip.charm[0] && m.equip.charm[1]) { this.ui.hint('两格秘籍都满了', 1.5); this.audio.sfx('block'); return false; }
      this.bag.removeAt(i); m.equip.charm[m.equip.charm[0] ? 1 : 0] = it.id;
    } else {
      const old = m.equip[d.c]; this.bag.removeAt(i);
      if (old && !this.bag.add(old)) this.bag.add(it.id);
      m.equip[d.c] = it.id;
    }
    this.stats = statsOf(m); const h = this.hero, oldMax = h.maxHp; h.maxHp = this.stats.maxHp; if (h.maxHp > oldMax) h.hp += h.maxHp - oldMax; h.hp = Math.min(h.hp, h.maxHp);
    // 局内换装只改内存，不落盘：刷新页面装备就回到开局时的样子，撤离 / 身死结算时由 _end 统一写档
    this.audio.sfx('sheath'); this.ui.bagDirty = true;
    return true;
  }

  // ---------------- 撤离 / 增援 ----------------
  _extract(dt) {
    const h = this.hero; let cur = null;
    for (const x of this.world.extracts) if (Math.hypot(h.x - x.x, h.z - x.z) < x.r) cur = x;
    this.ex = cur;
    if (this.exHit > 0) this.exHit = Math.max(0, this.exHit - dt);
    const locked = !!cur && this.state === 'raid' && h.state !== 'dead' && !!cur.need && !this.bag.has(cur.need);
    if (locked && !this._needHint) this.ui.hint('密道要寨主令才开', 1.2);   // 只在刚站进来 / 刚知道没令时提示一次，不每帧刷
    this._needHint = locked;
    if (!cur || this.state !== 'raid' || h.state === 'dead') { this.exT = Math.max(0, this.exT - dt * 2); return; }
    if (locked) { this.exT = 0; return; }
    if (h.state === 'dash') return;
    if (this.exHit > 0) { this.exT = Math.max(0, this.exT - dt * 0.5); return; }   // 刚挨了一下：读条回退
    this.exT += dt / 3.2;
    if (this.exT >= 1) { this.exT = 0; this._end(true); }
  }
  _reinforce() {
    const h = this.hero, n = this.diff.id === 'jie' ? 5 : 4, cands = [];
    for (let i = 0; i < 200 && cands.length < n; i++) {
      const a = Math.random() * TAU, r = rnd(15, 24), x = h.x + Math.sin(a) * r, z = h.z + Math.cos(a) * r;
      if (Math.abs(x) > 33 || Math.abs(z) > 33 || !this.world.nav.walk(x, z) || this.world.sightClear(x, z, h.x, h.z)) continue;
      cands.push({ x, z });
    }
    for (let i = 0; i < 60 && cands.length < n; i++) { const x = -30 + Math.random() * 60, z = -30 + Math.random() * 60; if (this.world.nav.walk(x, z) && Math.hypot(x - h.x, z - h.z) > 14) cands.push({ x, z }); }
    const kinds = ['bandit', 'bandit', 'archer', 'shield', 'bandit'];
    cands.forEach((c, i) => { const e = this._spawn(kinds[i % kinds.length], c.x, c.z, [[c.x, c.z]], 0); e.hunt = true; e.alert = true; e.state = 'chase'; e.mark = '!'; e.lastX = h.x; e.lastZ = h.z; e.cd = 0.5; });
    this.ui.banner('增援赶到'); this.audio.sfx('drum');
  }

  // ---------------- 视野扇形 ----------------
  _cones() {
    const h = this.hero, N = this.coneN, V = this.coneV, pos = this.conePos, col = this.coneCol; let v = 0;
    for (const e of this.enemies) {
      if (e.dead || e.alert || v >= this.coneMax) continue;   // 已警觉的不画扇形（头顶有「！」）
      const dx = e.x - h.x, dz = e.z - h.z; if (dx * dx + dz * dz > 27 * 27) continue;
      const R = e.C.sight * this.diff.sight * this.stats.sight, hot = e.state === 'sus' || e.state === 'search';
      // 加色混合在线性空间里很亮：扇面只留很淡的一层，重点靠外沿那圈描边
      const cr = hot ? 1.0 : 0.42, cg = hot ? 0.78 : 0.68, cb = hot ? 0.2 : 1.0, a0 = hot ? 0.05 : 0.04, a1 = hot ? 0.03 : 0.022, ae = hot ? 0.3 : 0.2;
      const b = v * V, r0 = b + 1, o0 = r0 + N + 1, i0 = o0 + N + 1;
      pos[b * 3] = e.x; pos[b * 3 + 1] = 0.05; pos[b * 3 + 2] = e.z;
      col[b * 4] = cr; col[b * 4 + 1] = cg; col[b * 4 + 2] = cb; col[b * 4 + 3] = a0;
      for (let i = 0; i <= N; i++) {
        const a = e.yaw - 1.05 + 2.1 * i / N, sx = Math.sin(a), sz = Math.cos(a), t = this.world.rayDist(e.x, e.z, sx, sz, R), ti = Math.max(0, t - 0.1), k = r0 + i, o = o0 + i, j = i0 + i;
        pos[k * 3] = e.x + sx * t; pos[k * 3 + 1] = 0.05; pos[k * 3 + 2] = e.z + sz * t; col[k * 4] = cr; col[k * 4 + 1] = cg; col[k * 4 + 2] = cb; col[k * 4 + 3] = a1;
        pos[o * 3] = e.x + sx * t; pos[o * 3 + 1] = 0.05; pos[o * 3 + 2] = e.z + sz * t; col[o * 4] = cr; col[o * 4 + 1] = cg; col[o * 4 + 2] = cb; col[o * 4 + 3] = ae;
        pos[j * 3] = e.x + sx * ti; pos[j * 3 + 1] = 0.05; pos[j * 3 + 2] = e.z + sz * ti; col[j * 4] = cr; col[j * 4 + 1] = cg; col[j * 4 + 2] = cb; col[j * 4 + 3] = 0;
      }
      v++;
    }
    const g = this.coneGeo;
    g.setDrawRange(0, v * N * 9);
    if (v) { g.attributes.position.needsUpdate = true; g.attributes.aCol.needsUpdate = true; }
  }

  // 机器人测试用：给世界方向，走真实的输入通道（屏幕方向 → 世界方向的逆映射）
  moveWorld(wx, wz) { const l = Math.hypot(wx, wz) || 1; wx /= l; wz /= l; this.input.ix = wx * RIGHT.x + wz * RIGHT.z; this.input.iy = wx * FWD.x + wz * FWD.z; }
}