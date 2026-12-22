import * as THREE from 'three';
import { TREES, OUTER_BAMBOO, ARENA_RECT, WALK, N_BAMBOO, BEACONS } from './sim/layout.js';
import { ITEMS, rollLoot } from './sim/items.js';
import { ZONE_K, zoneOf } from './sim/layout.js';
import { S, SF, itN } from './theme/strings.js';

// ============================================================
// 第六批：场景物件互动
//   树   —— 拿刀砍倒（轻击 3 下 / 重击 1 下）。倒向主角出刀的方向，砸中路径上的敌人；留下的倒木挡箭、挡视线。
//   竹丛 —— 拿刀砍倒（轻击 2 下 / 重击 1 下）变成竹签阵：敌人踩上去受伤倒地，踩满 3 次就废。
//          也能点火（耗 1 枚火折子）：烧一阵，附近的敌人会过来看，火里的敌人持续掉血，烧完竹丛就没了。
//   容器 —— 搜（原有）；重击打翻：货直接掉出来，但会摔碎珍品、响声惊动敌人；
//          「用」推走当掩体（挡箭 + 挡视线）；推过的再按「用」可点火（货会被烧掉）。
// 第七批：把第六批留下的三处补上 ——
//   竹丛第三条用法 —— 重击不再等同于「两刀砍成竹签阵」，而是整丛放倒：砸中路径上的敌人（40% 最大气血 / 寨主 70），
//          留下一条 3 米长、0.8 米宽的倒竹挡人挡箭（矮，不挡视线）。轻击仍是两刀成竹签阵。
//   竹签阵踩废后留痕 —— 踩满 3 次 / 烧完不再凭空消失，原地留一茬断竹（spentMesh）。
//   火光 8 槽 —— 原来只有 4 个光源槽，第 5 把火起就既没灯也没火苗；现在 8 个槽，且所有火都画火苗 / 光晕 / 光斑，
//          真实点光由 LightPool 按离主角远近分配。
//   烽火台 —— 四角支线地里两处可点的烽火台：耗 1 枚火折子，半径 30 米引敌 30 秒，并让全图容器在小地图显形。
// 所有网格在构造时建好、容量固定；每局只是改矩阵和碰撞体，场景对象数不随局数变。
// ============================================================
const TREE_HP = 3, BAM_HP = 2;
const STAKE_R = 1.15, STAKE_CHARGES = 3, STAKE_CD = 4;
const FIRE_R = 2.4, FIRE_TICK = 0.5, FIRE_DMG = 9, FIRE_DMG_HERO = 5, FIRE_GRACE = 0.6;
const LOG_W = 0.7, LOG_MAX = 5.0;
const PUSH_DIST = 2.2;
// ---- 第七批 ----
const N_FIRE_SRC = 8;                                    // 火光源槽（第六批 4）
const BAM_LOG_LEN = 3.0, BAM_LOG_W = 0.8;                 // 倒竹碰撞体：长 3 米、宽 0.8 米（矮，不挡视线）
const BAM_TOPPLE_K = 0.4, BAM_TOPPLE_BOSS = 70;           // 倒竹砸人：普通敌人 40% 最大气血 / 寨主 70
const BEACON_R = 30, BEACON_T = 30, BEACON_USE_R = 2.6, BEACON_RELURE = 5;
const TRACE_R = 0.35;                                    // 第十批：断竹茬碰撞体半边长（0.7 米见方、0.5 米高，挡人挡路不挡视线）
// ---- 第八批：声响与火光的可见判定层 ----
// 判定半径全部收口到 noiseR(base) / lureR(base) 两个函数：_lure 判定、出手前预览、场景里画出来的圈用的是同一个数。
// 主角自己的脚步与斩击也走同一套「响声引敌」判定（只引没警觉的，不直接拉警报）。
const STEP_NOISE = 2.0, SLASH_LIGHT = 2.8, SLASH_HEAVY = 3.8, ULT_NOISE = 6.0;
const SIG_LIFE = 1.15;                                   // 一次动作的判定圈在场景里留多久（秒）
const RING_MAX = 16, RING_N = 40;                        // 可见光圈：最多同时 16 个环，每个 40 段
const RING_VPR = 9 * RING_N;                             // 每个环的顶点数（填充扇面 3N + 外沿描边 6N）
const COL = { wood: [0.55, 0.42, 0.28], leaf: [0.3, 0.55, 0.3], fire: [1.0, 0.5, 0.15], dust: [0.35, 0.42, 0.5], spark: [1.0, 0.8, 0.45] };
const inArena = (x, z, m) => x > ARENA_RECT.x0 - m && x < ARENA_RECT.x1 + m && z > ARENA_RECT.z0 - m && z < ARENA_RECT.z1 + m;

export class Props {
  constructor(game) {
    this.g = game; this.w = game.world; this.gfx = game.gfx;
    this.list = []; this.trees = []; this.bams = []; this.conts = []; this.traps = []; this.fires = []; this.falling = []; this.toppling = []; this.traces = [];
    this.byOwn = new Map();
    // 火光：8 盏动态灯，构造时就建好（不用时亮度 0）；第七批：4 → 8，且所有火都画火苗
    this.fireSrc = [];
    for (let i = 0; i < N_FIRE_SRC; i++) this.fireSrc.push(this.gfx.lights.add(0, 1.3, 0, 0xff7a30, 0, 15, 0));
    // 烽火台：每座一盏预留灯（map.js 里建好），这里只管计时与引敌
    this.beaconT = BEACONS.map(() => 0); this.beaconR = BEACONS.map(() => 0);
    this._m = new THREE.Matrix4(); this._q = new THREE.Quaternion(); this._e = new THREE.Euler(); this._s = new THREE.Vector3(); this._p = new THREE.Vector3();
    this.stats = this._newStats();
    // 第八批：最近发出的声响 / 火光判定（给可见层画圈、给实测核对「范围 == 判定」）
    this.signals = [];
    this.previews = [];
    this._prevT = 0;
    this._mkRings();
    this.w.props = this;
  }
  /* 可见判定层：一张动态网格常驻场景（不是 InstancedMesh、不是灯），每帧画「刚刚发生的判定圈」与「出手前的预览圈」。
     t_b6_perf 要求场景里的 InstancedMesh 只比基线多 4 张、灯对象 0 增；这里是一张普通 Mesh，构造时建好，不随局数增减。 */
  _mkRings() {
    const V = RING_MAX * RING_VPR;
    const pos = new Float32Array(V * 3), col = new Float32Array(V * 4);
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3).setUsage(THREE.DynamicDrawUsage));
    geo.setAttribute('aCol', new THREE.BufferAttribute(col, 4).setUsage(THREE.DynamicDrawUsage));
    geo.setDrawRange(0, 0);
    const mat = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, fog: false,
      vertexShader: 'attribute vec4 aCol; varying vec4 vCol; void main(){ vCol = aCol; gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.0); }',
      fragmentShader: 'varying vec4 vCol; void main(){ gl_FragColor = vec4(vCol.rgb, vCol.a); }'
    });
    const m = new THREE.Mesh(geo, mat); m.frustumCulled = false; m.renderOrder = 2; m.visible = false;
    this.ringGeo = geo; this.ringPos = pos; this.ringCol = col; this.ringMesh = m;
    this.gfx.scene.add(m);
  }
  // ---- 判定半径的唯一来源 ----
  noiseR(base) { return base * this.g.diff.noise; }
  lureR(base) { return base * this.g.diff.lure; }
  stepR() { return this.noiseR(STEP_NOISE); }
  slashR(heavy) { return this.noiseR(heavy ? SLASH_HEAVY : SLASH_LIGHT); }
  /* 这个圈会惊动哪些人（与 _lure 的过滤条件逐字一致：没死、没警觉、不是寨主、距离 ≤ R） */
  willLure(x, z, R) {
    const out = [];
    for (const e of this.g.enemies) {
      if (e.dead || e.alert || e.kind === 'boss') continue;
      if (Math.hypot(e.x - x, e.z - z) > R) continue;
      out.push(e);
    }
    return out;
  }
  /* 出手前预览：脚步 / 斩击（轻或重）/ 身边「用」与砍伐当下会发出的判定圈。全部走到 willLure，范围与判定同源。 */
  previewList() {
    const g = this.g, h = g.hero, out = [];
    if (g.state !== 'raid' || h.state === 'dead') return out;
    const add = (kind, action, x, z, r, extra) => { const R = +r.toFixed(2); out.push(Object.assign({ kind, action, x: +x.toFixed(2), z: +z.toFixed(2), r: R, caught: this.willLure(x, z, R) }, extra || {})); };
    add('step', '脚步', h.x, h.z, this.stepR());
    const heavy = h.state === 'charge' || (h.holdT >= 0.3 && !!g.input.atk);
    add('slash', heavy ? '重斩' : '斩击', h.x, h.z, this.slashR(heavy));
    const p = this.nearest(h.x, h.z, 2.4), bi = this._nearBeacon(h.x, h.z, BEACON_USE_R);
    let beaconFirst = false;
    if (bi >= 0) { const b = this.w.beacons[bi]; if (!p || Math.hypot(b.x - h.x, b.z - h.z) <= Math.hypot(p.x - h.x, p.z - h.z)) beaconFirst = true; }
    if (beaconFirst) {
      const b = this.w.beacons[bi];
      if (!b.on && h.flint > 0) add('lure', '烽火', b.x, b.z, this.lureR(BEACON_R));
      return out;
    }
    if (!p) return out;
    if (p.type === 'tree') add('noise', '砍倒', p.x, p.z, this.noiseR(10));
    else if (p.type === 'bamboo') {
      if (p.state === 'stand') {
        add('noise', heavy ? '放倒' : '砍竹', p.x, p.z, this.noiseR(heavy ? 8 : 5));
        if (h.flint > 0) add('lure', '点火', p.x, p.z, this.lureR(18));
      } else if (h.flint > 0) add('lure', '点火', p.x, p.z, this.lureR(18));
    } else if (p.type === 'cont') {
      if (p.state === 'stand' && !p.pushed && !p.c.lock) {
        add('noise', '推箱', p.x, p.z, this.noiseR(6));
        add('noise', '打翻', p.x, p.z, this.noiseR(12));
      } else if ((p.pushed || p.state === 'cover') && h.flint > 0) add('lure', '点火', p.x, p.z, this.lureR(18));
    }
    return out;
  }
  /* UI 提示用：身边这件东西当下这个动作会惊动几个人 */
  previewHint(p) {
    if (!p) return null;
    const list = this.previews && this.previews.length ? this.previews : this.previewList();
    const act = p.type === 'tree' ? '砍倒' : p.type === 'bamboo' ? ((p.state === 'stake' || p.state === 'fallen') ? '点火' : (p.state === 'stand' ? (this.g.hero.flint > 0 ? '点火' : '砍竹') : null)) : (p.pushed || p.state === 'cover' ? '点火' : '推箱');
    if (!act) return null;
    const hit = list.find((q) => q.kind !== 'step' && q.kind !== 'slash' && q.action === act);
    if (!hit) return null;
    return { action: hit.action, n: hit.caught.length, r: hit.r };
  }
  _newStats() { return { felled: 0, crushed: 0, cut: 0, staked: 0, lit: 0, pushed: 0, smashed: 0, lured: 0, arrowBlocked: 0, coverBlocks: 0, valueLost: 0, valueGained: 0, flintUsed: 0, flintFound: 0, logs: 0, guardShrink: 0, toppled: 0, crushedBam: 0, traces: 0, beacons: 0 }; }
  get log() { return this.events; }

  // ---------------- 每局开局 ----------------
  _beaconsOff() { for (let i = 0; i < this.beaconT.length; i++) { this.beaconT[i] = 0; this.beaconR[i] = 0; this.w.setBeacon(i, false); } }
  clear() {
    this.fires.length = 0; this.falling.length = 0; this.toppling.length = 0; this.traps.length = 0;
    for (const s of this.fireSrc) s.intensity = 0; this._beaconsOff(); this.g.reveal = false;   // 第十批 B6：收局也收回烽火台的显形
    this.signals.length = 0; this.previews.length = 0;
    if (this.ringGeo) { this.ringGeo.setDrawRange(0, 0); if (this.ringMesh) this.ringMesh.visible = false; }
  }
  reset() {
    const w = this.w, g = this.g;
    this.list.length = 0; this.trees.length = 0; this.bams.length = 0; this.conts.length = 0; this.traps.length = 0; this.fires.length = 0; this.falling.length = 0; this.toppling.length = 0; this.traces.length = 0;
    this.byOwn.clear(); this.events = []; this.stats = this._newStats();
    for (const s of this.fireSrc) s.intensity = 0;
    this.signals.length = 0; this.previews.length = 0; this._prevT = 0;
    if (this.ringGeo) { this.ringGeo.setDrawRange(0, 0); if (this.ringMesh) this.ringMesh.visible = false; }
    this._beaconsOff(); g.reveal = false;   // 第七批：烽火台的「全图容器显形」每局重置
    const rectOf = new Map();
    for (const s of w.solids) if (s.own) rectOf.set(s.own, s);
    TREES.forEach((t, i) => {
      const p = { type: 'tree', x: t.x, z: t.z, r: t.r, h: t.h, rot: t.rot, hp: TREE_HP, state: 'stand', own: 'tree' + i, idx: i, rect: rectOf.get('tree' + i) || null, sight: null };
      this.trees.push(p); this.list.push(p);
    });
    (w.layout.bamboo || []).forEach((q, i) => {
      const p = { type: 'bamboo', x: q.x, z: q.z, r: 0.45, hp: BAM_HP, state: 'stand', own: 'b' + i, kind: 'core', i, stake: i, rect: rectOf.get('b' + i) || null, hit: null, charges: 0, s: q.s, topK: 0.62 };
      this.bams.push(p); this.list.push(p);
    });
    OUTER_BAMBOO.forEach((q, j) => {
      const p = { type: 'bamboo', x: q.x, z: q.z, r: 0.45, hp: BAM_HP, state: 'stand', own: 'ob' + j, kind: 'outer', i: j, stake: N_BAMBOO + j, rect: rectOf.get('ob' + j) || null, hit: null, charges: 0, s: q.s, topK: 0.36 };
      this.bams.push(p); this.list.push(p);
    });
    g.containers.forEach((c, i) => {
      if (c.isCorpse) return;
      const p = { type: 'cont', x: c.x, z: c.z, r: 0.45, state: 'stand', own: 'c' + i, i, c, rect: rectOf.get('c' + i) || null, sight: null, pushed: false };
      this.conts.push(p); this.list.push(p);
    });
  }

  // ---------------- 碰撞体 / 视线 / 寻路 ----------------
  _setRect(prop, rect) {
    const SS = this.w.solids, i = prop.rect ? SS.indexOf(prop.rect) : -1;
    if (i >= 0) SS.splice(i, 1);
    prop.rect = rect; if (rect) SS.push(rect);
  }
  _setSight(prop, rect) {
    const SS = this.w.sight, i = prop.sight ? SS.indexOf(prop.sight) : -1;
    if (i >= 0) SS.splice(i, 1);
    prop.sight = rect; if (rect) SS.push(rect);
  }
  // 碰撞体变了：只重算这一小块寻路网格
  _nav(a, b) {
    const r = b ? { x0: Math.min(a.x0, b.x0), z0: Math.min(a.z0, b.z0), x1: Math.max(a.x1, b.x1), z1: Math.max(a.z1, b.z1) } : a;
    this.w.nav.rebuild(this.w.solids, r);
  }
  _ev(type, x, z, extra) { this.events.push(Object.assign({ type, x: +x.toFixed(2), z: +z.toFixed(2), t: +this.g.raidT.toFixed(2) }, extra || {})); }

  // ---------------- 响声 / 火光：把没警觉的敌人引过去看 ----------------
  /* 判定与可见层共用这一处：先把「会引动谁」按判定条件算出来（willLure），再改状态，最后记一条信号给场景画圈 */
  _lure(x, z, R, why) {
    const g = this.g, hit = this.willLure(x, z, R);
    for (const e of hit) {
      e.state = 'sus'; e.stateT = 0; e.invest = true; e.lastX = x; e.lastZ = z; e.mark = '?'; e.wait2 = 0; e.path = null;
    }
    const n = hit.length;
    this.stats.lured += n; if (n) this._ev(why || 'lure', x, z, { n });
    this._sig(why === 'lure' ? 'lure' : why === 'beacon' ? 'beacon' : why === 'slash' ? 'slash' : why === 'step' ? 'step' : 'noise', x, z, R, why || 'noise', hit);
    if (g._watchLure) g._watchLure(why || 'noise', n, x, z);
    return n;
  }
  _sig(kind, x, z, r, why, hit) {
    if (this.signals.length >= 12) this.signals.shift();
    this.signals.push({ kind, why, x, z, r, life: SIG_LIFE, max: SIG_LIFE, caught: hit, n: hit.length });
  }
  noise(x, z, base, why) { return this._lure(x, z, this.noiseR(base), why || 'noise'); }
  /* 第八批：主角自己的脚步与斩击也发出响声判定（同一个 noise 通道） */
  stepNoise(x, z) { return this.noise(x, z, STEP_NOISE, 'step'); }
  slashNoise(x, z, heavy, ult) { return this.noise(x, z, ult ? ULT_NOISE : (heavy ? SLASH_HEAVY : SLASH_LIGHT), 'slash'); }

  // ---------------- 刀砍：砍树 / 砍竹 / 打翻箱子 ----------------
  /* 主角这一刀扫到的物件。返回打中了几件 */
  hit(x, z, yaw, reach, half, heavy) {
    const g = this.g; let n = 0;
    for (const p of this.list) {
      if (p.state !== 'stand') continue;
      const dx = p.x - x, dz = p.z - z, d = Math.hypot(dx, dz);
      if (d > reach + p.r) continue;
      if (d > 1.6 + p.r && Math.abs(angDiff(yaw, Math.atan2(dx, dz))) > half) continue;
      if (p.type === 'tree') { p.hp -= heavy ? 3 : 1; n++; g.fx.burst(p.x, 1.2, p.z, 6, COL.wood, 4, 0.3, 0.14); g.audio.sfx('hit', 0); if (p.hp <= 0) this._fell(p, x, z); else g.ui.float(S('t.floatCutTree', '砍树'), p.x, 2.2, p.z, 'loot r0'); }
      else if (p.type === 'bamboo') {
        n++; g.fx.burst(p.x, 1.0, p.z, 6, COL.leaf, 4, 0.3, 0.14); g.audio.sfx('hit', 0);
        // 第七批：重击 = 整丛放倒（第三条用法）；轻击仍是两刀砍成竹签阵
        if (heavy) this._topple(p, x, z);
        else { p.hp -= 1; if (p.hp <= 0) this._cut(p); }
      }
      else if (p.type === 'cont' && heavy) { if (this._smash(p)) n++; }
    }
    return n;
  }
  /* 绝技：半径内的树 / 竹 / 箱子一并处理 */
  blast(x, z, R) {
    for (const p of this.list) {
      if (p.state !== 'stand') continue;
      const d = Math.hypot(p.x - x, p.z - z);
      if (d > R) continue;
      if (p.type === 'tree') this._fell(p, x, z);
      else if (p.type === 'bamboo') this._cut(p);
      else this._smash(p);
    }
  }

  // ---------------- 树：砍倒 ----------------
  _fell(p, hx, hz) {
    const g = this.g, w = this.w;
    let dx = p.x - hx, dz = p.z - hz;
    if (Math.abs(dx) >= Math.abs(dz)) { dx = dx >= 0 ? 1 : -1; dz = 0; } else { dz = dz >= 0 ? 1 : -1; dx = 0; }
    p.state = 'falling'; this.stats.felled++;
    const len = Math.max(3.2, Math.min(LOG_MAX, p.h * 0.85));
    this.falling.push({ p, t: 0, dur: 0.55, dx, dz, len });
    this._ev('fell', p.x, p.z, { dx, dz });
    g.audio.sfx('swing', 2); g.audio.sfx('bolt');
  }
  _fellDone(f) {
    const g = this.g, w = this.w, p = f.p, h = g.hero;
    p.state = 'log';
    // 树桩
    this._m.makeRotationY(p.rot); this._m.scale(this._s.set(p.r / 0.45, 1, p.r / 0.45)); this._m.setPosition(p.x, 0, p.z);
    w.setStump(p.idx, this._m);
    // 倒木：先撤掉立着的树干碰撞体
    const old = p.rect; this._setRect(p, null);
    let len = f.len;
    const mk = (L) => (f.dx ? { x0: Math.min(p.x, p.x + f.dx * L), x1: Math.max(p.x, p.x + f.dx * L), z0: p.z - LOG_W / 2, z1: p.z + LOG_W / 2 } : { x0: p.x - LOG_W / 2, x1: p.x + LOG_W / 2, z0: Math.min(p.z, p.z + f.dz * L), z1: Math.max(p.z, p.z + f.dz * L) });
    let rect = null;
    // 寨主院子禁区不许伸进去；倒木也不许把撤离点彻底堵死（不通就缩短，还不通就不留碰撞体）
    const ex = w.extracts.find((e) => e.open && !e.need);
    for (const k of [1, 0.66, 0.33]) {
      const r = mk(len * k), L = len * k;
      if (inArena((r.x0 + r.x1) / 2, (r.z0 + r.z1) / 2, Math.max(r.x1 - r.x0, r.z1 - r.z0) / 2)) continue;
      if (r.x0 < -WALK || r.x1 > WALK || r.z0 < -WALK || r.z1 > WALK) continue;
      const s = { x0: r.x0, z0: r.z0, x1: r.x1, z1: r.z1, h: 0.9, sight: true, own: null };
      w.solids.push(s); w.sight.push(s); this._nav(old || s, s);
      if (!ex || w.nav.linked(h.x, h.z, ex.x, ex.z)) { rect = s; if (k < 1) this.stats.guardShrink++; break; }
      w.solids.pop(); w.sight.pop(); this._nav(old || s, s);
    }
    if (rect) { p.rect = rect; p.sight = rect; this.stats.logs++; }
    this._nav(old || { x0: p.x - 1, z0: p.z - 1, x1: p.x + 1, z1: p.z + 1 });
    // 砸人
    const r = rect || mk(len);
    let crushed = 0;
    for (const e of g.enemies) {
      if (e.dead) continue;
      const cx = e.x < r.x0 ? r.x0 : e.x > r.x1 ? r.x1 : e.x, cz = e.z < r.z0 ? r.z0 : e.z > r.z1 ? r.z1 : e.z;
      if (Math.hypot(e.x - cx, e.z - cz) > e.r + 0.55) continue;
      const dmg = e.kind === 'boss' ? 110 : Math.max(12, Math.round(e.maxHp * 0.55));
      g.ui.float(S('t.floatSmash', '砸中'), e.x, 2.6 * e.scale, e.z, 'perfect');
      if (g._damage(e, dmg, f.dx, f.dz, true, false, 0, false)) crushed++;
    }
    this.stats.crushed += crushed;
    this._ev('log', p.x, p.z, { len: +(rect ? Math.max(rect.x1 - rect.x0, rect.z1 - rect.z0) : 0).toFixed(2), crushed, sight: !!rect });
    g.audio.sfx('slam'); g.cam.shake = Math.max(g.cam.shake, 0.5);
    g.fx.shock(p.x + f.dx * len * 0.5, p.z + f.dz * len * 0.5, 0.4, 2.6, 0.4, [0.6, 0.5, 0.4]);
    g.fx.puff(p.x + f.dx * len * 0.5, 0.4, p.z + f.dz * len * 0.5, 8, COL.dust, 3.4, 0.9, 1.4, 0.5);
    if (g._watchEvent) g._watchEvent('fell', p.x, p.z);
    this.noise(p.x, p.z, 10, 'noise');
  }

  // ---------------- 第七批：竹丛整丛放倒（第三条用法） ----------------
  /* 断竹茬：踩废的竹签阵 / 烧完的竹丛 / 放倒的竹丛，根部都留一茬（同一张实例网格，每丛一格）
     第十批 B5：断竹茬不再只是一张贴图 —— 补一个 0.7 米见方、0.5 米高的矮碰撞体（不挡视线、不上小地图），
     局部重算这一小块寻路；每局开局 applyLayout 会按 solidsOf(L) 重建碰撞表，所以跨局不累积；不新增任何场景对象。
     第十批返工（B5 改设计）：断茬只绊追兵、不挡主角 —— 碰撞体照样进 solids、照样涂黑寻路格、照样挡敌人，
     但带 heroPass 标记：主角的 pushOut 会跳过它（刀把挡路的竹丛砍成竹签阵、踩废后原地冒出 0.7 米见方的茬，
     原来会把主角自己的退路封死：试玩机器人撤离率 9/24、对照C 带出 3 轮只过 1 轮）。 */
  _trace(p) {
    if (p.traced) return;
    p.traced = true;
    this._m.makeRotationY((p.x * 5.3 + p.z * 2.7) % 6.283); this._m.setPosition(p.x, 0, p.z);
    this.w.setSpent(p.stake, this._m); this.stats.traces++;
    this.traces.push({ x: p.x, z: p.z });
    const r = { x0: p.x - TRACE_R, z0: p.z - TRACE_R, x1: p.x + TRACE_R, z1: p.z + TRACE_R, h: 0.5, sight: false, own: null, heroPass: true };
    this.w.solids.push(r); this._nav(r);
  }
  _topple(p, hx, hz) {
    const g = this.g;
    let dx = p.x - hx, dz = p.z - hz;
    if (Math.abs(dx) >= Math.abs(dz)) { dx = dx >= 0 ? 1 : -1; dz = 0; } else { dz = dz >= 0 ? 1 : -1; dx = 0; }
    p.state = 'toppling'; this.stats.toppled++;
    this.toppling.push({ p, t: 0, dur: 0.45, dx, dz });
    this._ev('topple', p.x, p.z, { dx, dz, kind: p.kind });
    g.audio.sfx('swing', 2); g.audio.sfx('bolt');
  }
  _toppleDone(f) {
    const g = this.g, w = this.w, p = f.p, h = g.hero;
    p.state = 'fallen';
    this._trace(p);
    // 倒竹：先撤掉立着的碰撞体，再换一条 3 米长、0.8 米宽的倒竹（矮：挡人挡箭，不挡视线）
    const old = p.rect; this._setRect(p, null);
    const L = BAM_LOG_LEN, hw = BAM_LOG_W / 2;
    const mk = (k) => (f.dx ? { x0: Math.min(p.x, p.x + f.dx * L * k), x1: Math.max(p.x, p.x + f.dx * L * k), z0: p.z - hw, z1: p.z + hw } : { x0: p.x - hw, x1: p.x + hw, z0: Math.min(p.z, p.z + f.dz * L * k), z1: Math.max(p.z, p.z + f.dz * L * k) });
    let rect = null;
    // 寨主院子禁区不许伸进去；倒竹也不许把撤离点彻底堵死（不通就缩短，还不通就不留碰撞体）
    const ex = w.extracts.find((e) => e.open && !e.need);
    for (const k of [1, 0.66, 0.33]) {
      const r = mk(k);
      if (inArena((r.x0 + r.x1) / 2, (r.z0 + r.z1) / 2, Math.max(r.x1 - r.x0, r.z1 - r.z0) / 2)) continue;
      if (r.x0 < -WALK || r.x1 > WALK || r.z0 < -WALK || r.z1 > WALK) continue;
      const s = { x0: r.x0, z0: r.z0, x1: r.x1, z1: r.z1, h: 0.7, sight: false, own: null };
      w.solids.push(s); this._nav(old || s, s);
      if (!ex || w.nav.linked(h.x, h.z, ex.x, ex.z)) { rect = s; if (k < 1) this.stats.guardShrink++; break; }
      w.solids.pop(); this._nav(old || s, s);
    }
    if (rect) p.rect = rect;
    this._nav(old || { x0: p.x - 1, z0: p.z - 1, x1: p.x + 1, z1: p.z + 1 });
    // 砸人：普通敌人 40% 最大气血，寨主 70
    const r = rect || mk(1);
    let crushed = 0;
    for (const e of g.enemies) {
      if (e.dead) continue;
      const cx = e.x < r.x0 ? r.x0 : e.x > r.x1 ? r.x1 : e.x, cz = e.z < r.z0 ? r.z0 : e.z > r.z1 ? r.z1 : e.z;
      if (Math.hypot(e.x - cx, e.z - cz) > e.r + 0.5) continue;
      const dmg = e.kind === 'boss' ? BAM_TOPPLE_BOSS : Math.max(10, Math.round(e.maxHp * BAM_TOPPLE_K));
      g.ui.float(S('t.floatSmash', '砸中'), e.x, 2.6 * e.scale, e.z, 'perfect');
      if (g._damage(e, dmg, f.dx, f.dz, true, false, 0, false)) crushed++;
    }
    this.stats.crushedBam += crushed;
    this._ev('fallen', p.x, p.z, { len: +(rect ? Math.max(rect.x1 - rect.x0, rect.z1 - rect.z0) : 0).toFixed(2), crushed, kind: p.kind });
    g.audio.sfx('slam'); g.cam.shake = Math.max(g.cam.shake, 0.35);
    g.fx.puff(p.x + f.dx * L * 0.5, 0.3, p.z + f.dz * L * 0.5, 6, COL.leaf, 2.6, 0.8, 1.2, 0.5);
    if (g._watchEvent) g._watchEvent('topple', p.x, p.z);
    this.noise(p.x, p.z, 8, 'noise');
  }

  // ---------------- 第七批：烽火台 ----------------
  _nearBeacon(hx, hz, R) {
    let best = -1, bd = R;
    const B = this.w.beacons;
    for (let i = 0; i < B.length; i++) { const d = Math.hypot(B[i].x - hx, B[i].z - hz); if (d < bd) { bd = d; best = i; } }
    return best;
  }
  _lightBeacon(i) {
    const g = this.g, h = g.hero, b = this.w.beacons[i];
    if (!b) return 'none';
    if (b.on) { g.ui.hint(S('t.beaconOn', '烽火台已经点着了'), 1.6); return 'beacon-on'; }
    if (h.flint <= 0) { g.ui.hint(S('t.noFlintBox', '没有火折子了（搜木箱 / 兵器架 / 宝箱可能摸得到）'), 2.2); g.audio.sfx('block'); return 'noflint'; }
    h.flint--; this.stats.flintUsed++; this.stats.beacons++;
    this.w.setBeacon(i, true); this.beaconT[i] = BEACON_T; this.beaconR[i] = BEACON_RELURE;
    g.reveal = true;   // 全图容器在小地图显形（第十批 B6：点燃期间有效，全部烽火台熄灭后收回；场景里容器本来就一直渲染，不新增场景对象）
    if (g._watchEvent) g._watchEvent('beacon', b.x, b.z);
    const n = this._lure(b.x, b.z, this.lureR(BEACON_R), 'beacon');
    g.audio.sfx('wind'); g.audio.sfx('boom'); g.gfx.flash = Math.max(g.gfx.flash, 0.3);
    g.ui.float(S('t.floatBeacon', '烽火'), b.x, 4.2, b.z, 'perfect');
    this._ev('beacon', b.x, b.z, { site: b.site, lured: n, dur: BEACON_T });
    g._tip('beacon', S('t.tipBeacon', '烽火把远处的敌人引过来看；全图的容器都在小地图上显形了'));
    return 'beacon';
  }
  _beaconTick(dt) {
    const g = this.g, B = this.w.beacons;
    for (let i = 0; i < this.beaconT.length; i++) {
      if (this.beaconT[i] <= 0) continue;
      this.beaconT[i] -= dt; this.beaconR[i] -= dt;
      if (this.beaconR[i] <= 0) { this.beaconR[i] = BEACON_RELURE; this._lure(B[i].x, B[i].z, this.lureR(BEACON_R), 'beacon'); }
      if (this.beaconT[i] <= 0) {
        this.w.setBeacon(i, false);
        // 第十批 B6：烽火台烧完 → 重算「小地图容器显形」：还有别的烽火台亮着才继续显形，全灭了就收回（原来熄灭也不清 g.reveal）
        this.g.reveal = this.beaconT.some((t) => t > 0);
        this._ev('beaconOut', B[i].x, B[i].z, { site: B[i].site, reveal: this.g.reveal });
      }
    }
  }

  // ---------------- 竹：砍成竹签阵 ----------------
  _cut(p) {
    const g = this.g, w = this.w;
    p.state = 'stake'; p.charges = STAKE_CHARGES; p.hit = new Map();
    w.setBam(p.kind, p.i, false);
    const old = p.rect; this._setRect(p, null); this._nav(old || { x0: p.x - 1, z0: p.z - 1, x1: p.x + 1, z1: p.z + 1 });
    this._m.makeRotationY((p.x * 7.3 + p.z * 3.1) % 6.283); this._m.setPosition(p.x, 0, p.z);
    w.setStake(p.stake, this._m);
    this.traps.push(p); this.stats.cut++;
    this._ev('cut', p.x, p.z);
    g.ui.float(S('t.floatStake', '竹签阵'), p.x, 2.0, p.z, 'loot r1'); g.audio.sfx('click');
    this.noise(p.x, p.z, 5, 'noise');
  }
  _trapTick(dt) {
    const g = this.g, D = g.diff, now = g.time;
    for (let i = this.traps.length - 1; i >= 0; i--) {
      const p = this.traps[i];
      if (p.state !== 'stake') { this.traps.splice(i, 1); continue; }
      for (const e of g.enemies) {
        if (e.dead || p.charges <= 0) continue;
        const dx = e.x - p.x, dz = e.z - p.z, d = Math.hypot(dx, dz);
        if (d > STAKE_R + e.r * 0.5) continue;
        if (now - (p.hit.get(e) || -99) < STAKE_CD) continue;
        p.hit.set(e, now); p.charges--; this.stats.staked++;
        const nx = d > 1e-3 ? dx / d : 0, nz = d > 1e-3 ? dz / d : 1;
        g.ui.float(S('t.floatStakeHit', '踩中竹签'), e.x, 2.4 * e.scale, e.z, 'perfect'); g.audio.sfx('hit', 1);
        g.fx.burst(p.x, 0.4, p.z, 8, COL.leaf, 5, 0.3, 0.16);
        g._damage(e, D.trapDmg, nx, nz, true, false, 0, false);
        this._ev('stake', p.x, p.z, { who: e.kind, left: p.charges });
        if (p.charges <= 0) { p.state = 'spent'; this.w.setStake(p.stake, this.w._zero); this._trace(p); this.traps.splice(i, 1); break; }
      }
    }
  }

  // ---------------- 容器：打翻 / 推走 / 点火 ----------------
  _smash(p) {
    const g = this.g, w = this.w, c = p.c;
    if (p.state !== 'stand') return false;
    if (c.lock) { g.ui.hint(S('t.lockHint', '上锁的箱子砸不开：得先找到铜钥匙'), 2); g.audio.sfx('block'); return false; }   // 不许靠砸绕过钥匙
    p.state = 'smashed'; this.stats.smashed++;
    // 货直接掉出来（不用读条）；易碎的珍品有概率摔碎
    if (!c.loot.length && !c.left.length && !c.done) c.loot = rollLoot(c.kind, g.diff.loot, ZONE_K[zoneOf(c.z)]);
    const all = c.loot.concat(c.left), got = [], lost = [], full = [];
    for (const id of all) {
      const d = ITEMS[id];
      if (d && d.r >= 2 && Math.random() < 0.35) { lost.push(id); continue; }
      if (g.bag.add(id)) { got.push(id); g.stat.value += d.v; g.got.push(id); } else full.push(id);
    }
    const lostV = lost.reduce((s, id) => s + ITEMS[id].v, 0), gotV = got.reduce((s, id) => s + ITEMS[id].v, 0);
    this.stats.valueLost += lostV; this.stats.valueGained += gotV;
    c.loot = []; c.left = full; c.done = !full.length; c.counted = true; c.smashed = true;   // 带不走的货留在碎箱里，回头还能翻
    if (got.length) g.stat.looted++;
    w.smashContainer(c);
    const old = p.rect; this._setRect(p, null); this._nav(old || { x0: p.x - 1, z0: p.z - 1, x1: p.x + 1, z1: p.z + 1 });
    got.forEach((id, i) => g.ui.float('+ ' + itN(id, ITEMS[id]), p.x, 1.5 + i * 0.42, p.z, 'loot r' + ITEMS[id].r));
    if (lost.length) g.ui.float(SF('t.floatSmashed', '摔碎 {0} 件', lost.length), p.x, 2.2 + got.length * 0.42, p.z, 'hurt');
    if (full.length) g.ui.hint(SF('t.boxBagFull', '行囊满了：{0} 件留在碎箱里，回头再翻', full.length), 2.2);
    g.ui.bagDirty = true; g.audio.sfx('block'); g.audio.sfx('hit', 2);
    g.fx.burst(p.x, 0.6, p.z, 14, COL.wood, 6, 0.4, 0.2); g.cam.shake = Math.max(g.cam.shake, 0.3);
    this._ev('smash', p.x, p.z, { kind: c.kind, got: got.length, lost: lost.length, lostV, gotV, full: full.length });
    if (g._watchEvent) g._watchEvent('smash', p.x, p.z);
    this.noise(p.x, p.z, 12, 'noise');
    return true;
  }
  _push(p) {
    const g = this.g, w = this.w, h = g.hero, c = p.c;
    const sx = Math.sin(h.yaw), sz = Math.cos(h.yaw);
    let dx = 0, dz = 0;
    if (Math.abs(sx) >= Math.abs(sz)) dx = sx >= 0 ? 1 : -1; else dz = sz >= 0 ? 1 : -1;
    const nx = p.x + dx * PUSH_DIST, nz = p.z + dz * PUSH_DIST;
    const nrect = { x0: nx - 0.45, z0: nz - 0.45, x1: nx + 0.45, z1: nz + 0.45 };
    const blocked = () => {
      if (Math.abs(nx) > WALK - 1 || Math.abs(nz) > WALK - 1) return true;
      if (inArena(nx, nz, 0.6)) return true;
      for (const s of w.solids) { if (s === p.rect) continue; if (nrect.x0 < s.x1 + 0.05 && nrect.x1 > s.x0 - 0.05 && nrect.z0 < s.z1 + 0.05 && nrect.z1 > s.z0 - 0.05) return true; }
      if (Math.hypot(h.x - nx, h.z - nz) < 0.9) return true;
      return false;
    };
    if (blocked()) { g.ui.hint(S('t.pushBlocked', '推不动：前面有东西挡着'), 1.6); g.audio.sfx('block'); return false; }
    const old = p.rect;
    this._setRect(p, null); this._setSight(p, null);
    p.x = c.x = nx; p.z = c.z = nz; c.mesh.position.set(nx, 0, nz);
    p.rect = { x0: nrect.x0, z0: nrect.z0, x1: nrect.x1, z1: nrect.z1, h: 0.8, sight: true, own: null };
    p.sight = p.rect; w.solids.push(p.rect); w.sight.push(p.rect);
    p.pushed = true; this.stats.pushed++;
    this._nav(old || p.rect, p.rect);
    g.audio.sfx('block'); g.fx.puff(nx, 0.3, nz, 5, COL.dust, 2.4, 0.6, 0.9, 0.4);
    g.ui.float(S('t.floatCover', '掩体'), nx, 1.9, nz, 'loot r1');
    this._ev('push', nx, nz, { kind: c.kind });
    if (g._watchEvent) g._watchEvent('push', nx, nz);
    this.noise(nx, nz, 6, 'noise');
    return true;
  }

  // ---------------- 点火 ----------------
  _ignite(p) {
    const g = this.g, h = g.hero;
    if (h.flint <= 0) { g.ui.hint(S('t.noFlintBox', '没有火折子了（搜木箱 / 兵器架 / 宝箱可能摸得到）'), 2.2); g.audio.sfx('block'); return false; }
    h.flint--; this.stats.flintUsed++;
    const dur = p.type === 'bamboo' ? 12 : 14, was = p.state;
    p.state = 'burn';
    const f = { x: p.x, z: p.z, t: 0, dur, p, tick: 0, relure: 3 };
    this.fires.push(f); this.stats.lit++;
    if (p.type === 'cont') {   // 箱子里的货烧掉（先搜后烧就没损失）
      const c = p.c, all = c.loot.concat(c.left);
      const v = all.reduce((s, id) => s + (ITEMS[id] ? ITEMS[id].v : 0), 0);
      if (all.length) { this.stats.valueLost += v; g.ui.float(SF('t.floatBurnt', '烧毁 {0} 件', all.length), p.x, 2.4, p.z, 'hurt'); }
      c.loot = []; c.left = []; c.done = true; c.counted = true; c.smashed = true; this.w.smashContainer(c);   // 烧完只剩一地碎木
    } else if (was !== 'fallen') this.w.setBam(p.kind, p.i, true);   // 第七批：已经放倒的竹子保持倒伏（烧完直接消失）
    g.audio.sfx('wind'); g.audio.sfx('boom'); g.gfx.flash = Math.max(g.gfx.flash, 0.35);
    g.ui.float(S('t.floatIgnite', '点火'), p.x, 2.4, p.z, 'perfect');
    this._ev('ignite', p.x, p.z, { kind: p.type, dur });
    if (g._watchEvent) g._watchEvent('fire', p.x, p.z);
    const n = this._lure(p.x, p.z, this.lureR(18), 'lure');
    g._tip('fire', S('t.tipIgnite', '火光会把附近的敌人引过来看：趁他们离岗，绕过去或动手'));
    return true;
  }
  _fireTick(dt) {
    const g = this.g, h = g.hero;
    for (let i = this.fires.length - 1; i >= 0; i--) {
      const f = this.fires[i]; f.t += dt; f.tick -= dt; f.relure -= dt;
      if (f.relure <= 0) { f.relure = 3; this._lure(f.x, f.z, this.lureR(18), 'lure'); }
      if (f.tick <= 0) {
        f.tick = FIRE_TICK;
        for (const e of g.enemies) {
          if (e.dead || Math.hypot(e.x - f.x, e.z - f.z) > FIRE_R + e.r * 0.5) continue;
          const dmg = e.kind === 'boss' ? FIRE_DMG * 1.4 : FIRE_DMG;
          e.hp -= dmg; e.flash = 1; if (!e.alert) g._alert(e, true);
          g.ui.float(String(Math.round(dmg)), e.x, 2.0 * e.scale, e.z, 'dmg');
          if (e.hp <= 0) g._kill(e, 0, 0, false);
        }
        // 点火时主角必然站在物件旁边（最近 2.4 米才按得上），所以给 0.6 秒宽限：够退开，不至于一点火就白掉血
        if (g.state === 'raid' && h.state !== 'dead' && f.t >= FIRE_GRACE && Math.hypot(h.x - f.x, h.z - f.z) < FIRE_R - 0.3) {
          h.hp -= FIRE_DMG_HERO; g.stat.hurt += FIRE_DMG_HERO; g.gfx.hurt = 1; g.ui.float('-' + FIRE_DMG_HERO, h.x, 2.1, h.z, 'hurt');
          if (h.hp <= 0) { h.hp = 0; g._end(false, 'kill'); }
        }
      }
      if (f.t >= f.dur) {
        const p = f.p;
        if (p.type === 'bamboo') {
          p.state = 'gone'; this.w.setBam(p.kind, p.i, false);
          const old = p.rect; this._setRect(p, null); this._nav(old || { x0: p.x - 1, z0: p.z - 1, x1: p.x + 1, z1: p.z + 1 });
          if (p.charges > 0) this.w.setStake(p.stake, this.w._zero);
          this._trace(p);   // 第七批：烧完也留一茬断竹（踩废 / 烧完 / 放倒都留痕）
        } else p.state = 'burnt';
        this._ev('burnt', f.x, f.z, { kind: p.type });
        this.fires.splice(i, 1);
      }
    }
  }

  // ---------------- 「用」：推箱 / 点火 ----------------
  nearest(hx, hz, R) {
    let best = null, bd = R;
    for (const p of this.list) {
      if (p.type === 'tree' ? p.state !== 'stand' : (p.type === 'bamboo' ? (p.state !== 'stand' && p.state !== 'stake' && p.state !== 'fallen') : p.state !== 'stand' && p.state !== 'cover')) continue;
      const d = Math.hypot(p.x - hx, p.z - hz);
      if (d < bd) { bd = d; best = p; }
    }
    return best;
  }
  /* 主角按了「用」。返回做了什么（给提示 / 测试用） */
  use() {
    const g = this.g, h = g.hero;
    if (g.state !== 'raid' || h.state === 'dead') return 'none';
    const p = this.nearest(h.x, h.z, 2.4), bi = this._nearBeacon(h.x, h.z, BEACON_USE_R);
    if (bi >= 0) {   // 第七批：烽火台离得更近就先点烽火
      const b = this.w.beacons[bi];
      if (!p || Math.hypot(b.x - h.x, b.z - h.z) <= Math.hypot(p.x - h.x, p.z - h.z)) return this._lightBeacon(bi);
    }
    if (!p) { g.ui.hint(S('t.noUseTarget', '附近没有能用的东西（箱子可推 / 竹丛可点 / 烽火台可点）'), 1.6); return 'none'; }
    if (p.type === 'tree') { g.ui.hint(S('t.treeHint', '枯树要拿刀砍倒：倒下能砸人、挡箭、挡视线'), 2.2); g.audio.sfx('block'); return 'tree'; }
    if (p.type === 'bamboo') return this._ignite(p) ? 'ignite' : 'noflint';
    if (!p.pushed) return this._push(p) ? 'push' : 'blocked';
    return this._ignite(p) ? 'ignite' : 'noflint';
  }

  // ---------------- 每帧 ----------------
  update(dt) {
    const g = this.g;
    if (g.state !== 'raid' && g.state !== 'out' && g.state !== 'dead') return;
    for (let i = this.falling.length - 1; i >= 0; i--) {
      const f = this.falling[i]; f.t += dt;
      const u = Math.min(1, f.t / f.dur), k = u * u * (3 - 2 * u), ang = k * Math.PI / 2;
      this._e.set(0, Math.atan2(-f.dz, f.dx), -ang, 'YXZ'); this._q.setFromEuler(this._e);
      this._m.compose(this._p.set(f.p.x, 0.28 * k, f.p.z), this._q, this._s.set(f.p.r / 0.45, f.p.h / 5, f.p.r / 0.45));
      this.w.setTree(f.p.idx, this._m);
      if (u >= 1) { this.falling.splice(i, 1); this._fellDone(f); }
    }
    // 第七批：竹丛整丛放倒（和倒树同一套摆法：先绕 Y 转到倒向，再绕局部 X 放平）
    for (let i = this.toppling.length - 1; i >= 0; i--) {
      const f = this.toppling[i], p = f.p; f.t += dt;
      const u = Math.min(1, f.t / f.dur), k = u * u * (3 - 2 * u), ang = k * Math.PI / 2;
      this._e.set(0, Math.atan2(-f.dz, f.dx), -ang, 'YXZ'); this._q.setFromEuler(this._e);
      this._m.compose(this._p.set(p.x, 0.22 * k, p.z), this._q, this._s.set(p.s, p.s * (1 - (1 - p.topK) * k), p.s));
      this.w.setBamM(p.kind, p.i, this._m);
      if (u >= 1) { this.toppling.splice(i, 1); this._toppleDone(f); }
    }
    this._trapTick(dt);
    this._fireTick(dt);
    this._beaconTick(dt);
    // 第八批：信号圈计时 + 出手前预览 + 画可见判定层
    for (let i = this.signals.length - 1; i >= 0; i--) { const s = this.signals[i]; s.life -= dt; if (s.life <= 0) this.signals.splice(i, 1); }
    this._prevT -= dt;
    if (this._prevT <= 0) { this._prevT = 0.08; this.previews = this.previewList(); }
    this._drawRings();
  }
  /* 把「刚刚发出的判定圈」「会被惊动的人」「出手前预览圈」画到地面（同一张动态网格，容量固定）。
     半径直接取 signals / previews 里的 r —— 和 _lure 判定是同一批数，不另算一份。 */
  _drawRings() {
    const geo = this.ringGeo; if (!geo) return;
    const list = [], max = RING_MAX;
    const push = (x, z, r, cr, cg, cb, fill, edge) => { if (list.length < max) list.push({ x, z, r, cr, cg, cb, fill, edge }); };
    // 1) 刚刚发生的判定（越新越亮）
    for (const s of this.signals) {
      const k = Math.max(0, Math.min(1, s.life / s.max));
      const col = s.kind === 'lure' ? [1.0, 0.58, 0.22] : s.kind === 'beacon' ? [1.0, 0.42, 0.18] : s.kind === 'slash' ? [0.65, 0.88, 1.0] : s.kind === 'step' ? [0.72, 0.82, 0.95] : [0.55, 0.86, 1.0];
      push(s.x, s.z, s.r, col[0], col[1], col[2], 0.07 * k + 0.015, 0.62 * k + 0.12);
      // 会被这一下引动的人：脚下一小圈暖色
      for (const e of s.caught) push(e.x, e.z, 0.95, 1.0, 0.72, 0.3, 0.1, 0.7 * k + 0.15);
    }
    // 2) 出手前预览（脚步 / 斩击 / 身边物件）：青绿 = 不会惊动人，橙黄 = 会惊动
    for (const p of this.previews) {
      const hot = p.caught.length > 0;
      const col = p.kind === 'step' ? [0.62, 0.76, 0.95] : hot ? [1.0, 0.62, 0.24] : [0.32, 0.95, 0.78];
      const low = p.kind === 'step' ? 0.5 : 1;
      push(p.x, p.z, p.r, col[0], col[1], col[2], 0.03 * low, 0.42 * low);
      if (p.kind !== 'step' && p.kind !== 'slash') for (const e of p.caught) push(e.x, e.z, 0.8, 1.0, 0.66, 0.26, 0.05, 0.55);
    }
    if (!list.length) { geo.setDrawRange(0, 0); this.ringMesh.visible = false; return; }
    const pos = this.ringPos, col = this.ringCol, N = RING_N, VPR = RING_VPR;
    let vi = 0;
    const put = (x, y, z, r, g, b, a) => { const i3 = vi * 3, i4 = vi * 4; pos[i3] = x; pos[i3 + 1] = y; pos[i3 + 2] = z; col[i4] = r; col[i4 + 1] = g; col[i4 + 2] = b; col[i4 + 3] = a; vi++; };
    const Y = 0.075;
    for (const q of list) {
      const step = Math.PI * 2 / N, x = q.x, z = q.z, R = Math.max(0.2, q.r), Ri = R * 0.93;
      for (let i = 0; i < N; i++) {   // 填充扇面
        const a0 = i * step, a1 = (i + 1) * step;
        put(x, Y, z, q.cr, q.cg, q.cb, q.fill);
        put(x + Math.sin(a0) * R, Y, z + Math.cos(a0) * R, q.cr, q.cg, q.cb, q.fill * 0.8);
        put(x + Math.sin(a1) * R, Y, z + Math.cos(a1) * R, q.cr, q.cg, q.cb, q.fill * 0.8);
      }
      for (let i = 0; i < N; i++) {   // 外沿描边带
        const a0 = i * step, a1 = (i + 1) * step, s0 = Math.sin(a0), c0 = Math.cos(a0), s1 = Math.sin(a1), c1 = Math.cos(a1);
        const ix0 = x + s0 * Ri, iz0 = z + c0 * Ri, ox0 = x + s0 * R, oz0 = z + c0 * R;
        const ix1 = x + s1 * Ri, iz1 = z + c1 * Ri, ox1 = x + s1 * R, oz1 = z + c1 * R;
        put(ix0, Y, iz0, q.cr, q.cg, q.cb, q.edge * 0.25); put(ox0, Y, oz0, q.cr, q.cg, q.cb, q.edge); put(ox1, Y, oz1, q.cr, q.cg, q.cb, q.edge);
        put(ix0, Y, iz0, q.cr, q.cg, q.cb, q.edge * 0.25); put(ox1, Y, oz1, q.cr, q.cg, q.cb, q.edge); put(ix1, Y, iz1, q.cr, q.cg, q.cb, q.edge * 0.25);
      }
    }
    geo.setDrawRange(0, vi);
    geo.attributes.position.needsUpdate = true; geo.attributes.aCol.needsUpdate = true;
    this.ringMesh.visible = true;
  }
  // 画火光（由 World.update 在贴地光斑的 begin / end 之间调用）
  // 第七批：所有火都画火苗 / 光晕 / 光斑；灯只有 8 个槽，按离主角远近分配给最近的几堆
  draw(D, gfx, t) {
    const h = this.g.hero, F = this.fires, FS = this.fireSrc;
    for (let i = 0; i < FS.length; i++) FS[i].intensity = 0;
    for (let i = 0; i < F.length; i++) {
      const f = F[i];
      const k = Math.min(1, f.t / 0.4) * Math.min(1, (f.dur - f.t) / 0.8), fl = 0.8 + 0.14 * Math.sin(t * 13 + i) + 0.06 * Math.sin(t * 29.3 + i * 2);
      f._k = k; f._fl = fl;
      gfx.glows.add(f.x, 0.7, f.z, 1.4 * fl, 2.3, 1.0, 0.5, 0.12, 0.8 * k); gfx.glows.add(f.x, 1.7, f.z, 4.4, 4.8, 1.0, 0.42, 0.1, 0.3 * k * fl);
      gfx.glows.add(f.x + 0.1 * Math.sin(t * 9), 0.55 + 0.15 * Math.sin(t * 13), f.z, 0.7, 1.3, 1.0, 0.9, 0.6, 0.8 * k);
      D.add(f.x, f.z, 5.5, 1.0, 0.45, 0.15, 0.5 * k * fl);
    }
    const n = Math.min(F.length, FS.length);
    if (F.length > FS.length) {
      const order = F.map((f, i) => i).sort((a, b) => ((F[a].x - h.x) ** 2 + (F[a].z - h.z) ** 2) - ((F[b].x - h.x) ** 2 + (F[b].z - h.z) ** 2));
      for (let j = 0; j < n; j++) { const f = F[order[j]], s = FS[j]; s.x = f.x; s.z = f.z; s.intensity = 26 * f._k * f._fl; }
    } else for (let j = 0; j < n; j++) { const f = F[j], s = FS[j]; s.x = f.x; s.z = f.z; s.intensity = 26 * f._k * f._fl; }
    for (const p of this.traps) if (p.state === 'stake') D.add(p.x, p.z, 1.5, 0.55, 0.75, 0.45, 0.16);
    // 第七批：踩废 / 烧完 / 放倒留下的断竹茬，贴一小片暗光斑，远处也看得出这里发生过什么
    for (const p of this.traces) D.add(p.x, p.z, 1.25, 0.5, 0.56, 0.38, 0.1);
  }
  // 这一箭是不是被「倒木 / 倒竹 / 推过的箱子」挡下的（给实测计数用）
  coverAt(x, z, m) {
    m = m || 0;
    for (const p of this.trees) if (p.state === 'log' && p.rect && x > p.rect.x0 - m && x < p.rect.x1 + m && z > p.rect.z0 - m && z < p.rect.z1 + m) return true;
    for (const p of this.bams) if (p.state === 'fallen' && p.rect && x > p.rect.x0 - m && x < p.rect.x1 + m && z > p.rect.z0 - m && z < p.rect.z1 + m) return true;
    for (const p of this.conts) if (p.sight && x > p.sight.x0 - m && x < p.sight.x1 + m && z > p.sight.z0 - m && z < p.sight.z1 + m) return true;
    return false;
  }
  count(type, state) { let n = 0; for (const p of this.list) if (p.type === type && p.state === state) n++; return n; }
}

// 角度差（与 game.js 的 angDiff 同口径；这里单独一份，免得物件系统反过来依赖 game.js 造成循环引用）
function angDiff(a, b) { const TAU = Math.PI * 2; let d = (b - a) % TAU; if (d > Math.PI) d -= TAU; else if (d < -Math.PI) d += TAU; return d; }
