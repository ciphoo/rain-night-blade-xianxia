import * as THREE from 'three';
import { Actor } from './actors.js';
import { HERO_ATK, HERO_HEAVY, EK, DIFF, EN } from './sim/combat.js';
import { Trail, Stains } from './fx.js';
import { RIGHT, FWD } from './sim/iso.js';
import { pickInCone, pickEnemyFirst, yawTo } from './sim/aim.js';
import { ITEMS, Bag, loadMeta, saveMeta, resetMeta, bagOf, flushBag, statsOf, rollLoot, sell, sellPrice, buy, upgrade, equip, unequip, move, usePack, rowsOf, learnTalent, respecTalents, buyLimited, barter, kitOf, upgradeBld, setKit } from './sim/items.js';
import { CONT, START, FORT_Z } from './map.js';
import { genLayout, ZONE_K, zoneOf, WALK } from './sim/layout.js';
import { Props } from './objects.js';
import { S, SF, itN } from './theme/strings.js';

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

// tokens：同时允许上前进攻的近战人数；volley：远程齐射的错开间隔（秒）；fetch：打多久后派人搬救兵（0 = 不派）
// lead：弓手预判走位的提前量（负数 = 瞄身后）；potLead：火罐落点的提前量；reinfAt：时限剩多少秒时增援赶到；wave2：第二波增援的延迟（0 = 没有）
// 第六批物件互动：flint 开局带几枚火折子；noise 响声传多远（打翻 / 砍倒 / 推箱）；lure 火光把多远内的敌人引过来；trapDmg 竹签伤害
export { DIFF };
// ---- 战斗增强的数值 ----
const QI_MAX = 100;                                              // 内劲槽：攒满可放一次绝技
const QI_GAIN = { light: 5, heavy: 9, charge: 12, back: 20, perfect: 25, deflect: 12 };
const CHARGE_HOLD = 0.3;                                         // 按住「斩」多久开始蓄力（之前那一下照常出刀）
export const CHARGE_MIN = 0.25, CHARGE_FULL = 0.75, CHARGE_MAX = 2.2;   // 蓄多久才算重击 / 蓄满 / 蓄太久自动出手（UI 的蓄力环用 CHARGE_FULL）
const READY_T = 1.6;                                             // 极限闪避后的「ready」窗口：下一刀必暴
const PERFECT_SLOW = 0.55, PERFECT_INV = 0.35;                   // 极限闪避：子弹时间 / 触发后多给的无敌
const ULT_R = 5.6, ULT_DMG = 6, ULT_SLOW = 0.9;                  // 绝技：半径 / 伤害倍率（×刀伤）/ 子弹时间
const ULT_HIT_T = 0.3, ULT_DUR = 0.5, ULT_INV = 0.5;             // 绝技：起手多久出刀 / 收招 / 释放期间无敌
const mmss = (s) => { s = Math.max(0, Math.ceil(s)); return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0'); };
const DOWN_HITS = 3;                                             // 倒地期间最多再挨几下，超过就受身反扑
const EX_OPEN_AT = 60;                                           // 接应的人多久到：撤离点在此之前不开
// ---- 第八批：递进警戒（被看见要付账）----
const ALARM_LV = [0, 1.0, 4.5, 10.0];                            // 警戒值 → Ⅰ 起疑 / Ⅱ 搜捕 / Ⅲ 合围
const ALARM_NAME = ['风平浪静', 'Ⅰ 起疑', 'Ⅱ 搜捕', 'Ⅲ 合围'];   // 题材：显示层查表（theme/strings.js 的 alarm.*），这里的原值只作兜底
const ALARM_DROP = [0, 0.6, 0.62, 0.62];                         // 回落迟滞：警戒值掉到本级门槛的这个比例以下才降级
// ---- 第八批：压力导演（携赃引追）----
const DIR_TIER = [0, 1.6, 3.0, 4.5, 5.8];                        // 压力分档：0 / 轻（一件货）/ 中（两三件）/ 重 / 极重（满袋硬货或大闹）
const DIR_WAVES = [0, 1, 2, 2, 3];                               // 各档最多几波追兵
const DIR_COMP = [
  [],
  [['bandit', 'bandit']],
  [['bandit', 'bandit', 'archer'], ['bandit', 'archer', 'gunner']],
  [['bandit', 'bandit', 'archer', 'shield'], ['bandit', 'archer', 'gunner', 'shield'], ['bandit', 'bandit', 'archer', 'gunner']],
  [['bandit', 'bandit', 'archer', 'gunner', 'shield'], ['bandit', 'bandit', 'bandit', 'archer', 'gunner'], ['bandit', 'archer', 'gunner', 'shield', 'bandit']]
];
const DIR_GAP = [12, 12, 11, 9.5, 9];                            // 两波之间的间隔（秒）
const DIR_DELAY = [5, 5.5, 4.5, 3.5, 3.0];                       // 撤离点开了之后多久来第一波
const BOSS_POISE = 24, BOSS_STAGGER_T = 1.7;                     // 寨主架势：打空就露出破绽（连点出刀约 5 秒打空一次）
const NIGHT_HEMI = new THREE.Color(0x4a6a8c), DAWN_HEMI = new THREE.Color(0xb49a86), NIGHT_FOG = new THREE.Color(0x0a1520), DAWN_FOG = new THREE.Color(0x3e3836);

export class Game {
  constructor(gfx, world, fx, ui, audio, lib, cam) {
    this.gfx = gfx; this.world = world; this.fx = fx; this.ui = ui; this.audio = audio; this.lib = lib; this.cam = cam;
    this.state = 'title'; this.stateT = 0; this.dt = 0; this.time = 0; this.stop = 0; this.slow = 0;
    this.meta = loadMeta(); this.stats = statsOf(this.meta); this.bag = bagOf(this.meta);
    this.focus = new THREE.Vector3(START.x, 0, START.z); this._v = new THREE.Vector3(); this.aimX = 0; this.aimZ = 0;
    this.input = ui.input;                       // 真实输入通道（键盘 / 摇杆 / 按钮都写到这里）
    this.diff = DIFF[1]; this.enemies = []; this.containers = []; this.shots = []; this.pots = []; this.got = [];
    this.stat = { kills: 0, looted: 0, value: 0, hurt: 0, boss: 0 }; this.timeLeft = 0; this.raidT = 0; this.exT = 0; this.ex = null; this.near = null;
    this.kitUsed = ''; this.kitPre = {}; this.scout = false; this.reviveUsed = false;   // 第九批：本局行装 / 望楼踩点 / 药庐回春
    this.thunderT = 9; this.thunderSfx = 0; this.result = null; this.resultShown = false; this.tips = {};
    this.campMsg = ''; this.barkT = 0; this.spawn = { x: -32, z: 33 }; this.exOpenAt = EX_OPEN_AT; this._exHint = '';
    this.raidNo = 0; this.tacT = 0; this.fetches = 0; this.patrol = null; this.fire = null; this.wave2T = 0; this.layout = null;
    this.reveal = false;   // 第七批：点着烽火台之后全图容器在小地图显形（第十批 B6 起：烽火台全灭后由 props._beaconTick 收回；每局由 props.reset() 重置）
    this.alarm = this._mkAlarm(); this.dir = this._mkDir();   // 第八批：递进警戒 / 压力导演（每局在 _clearRaid 里清零）
    this._mkPools(); this._makeHero(); this._mkCones();
    this.props = new Props(this);          // 第六批：场景物件互动（树 / 竹 / 容器）
    this._parkHero();
  }

  // ---------------- 对象池 ----------------
  _mkPools() {
    this.pool = { bandit: [], archer: [], gunner: [], shield: [], boss: [] };
    // 池子按「每局同时在场的最大编制」预留（含巡夜队与「劫」的加派）；增援是后加的，不够时现建
    // 第五批：世界放大，敌人 28 → 53，池子同步放大（53 + 寨主 + 加派 5 + 增援 5 + 巡夜 2 = 66）
    // 第七批：世界再放大，敌人 53 → 81（岗位 81 + 「劫」加派 5 + 巡夜 2 = 88）；按各兵种上限预留：
    //   山贼 46+5+2 / 弓手 18+4 / 火铳 8+4 / 盾卫 8+2 / 寨主 1 = 99（实测见 logs/m_pool.log）
    // 第八批：压力导演最多加派 3 波 × 5 = 15 名追兵（含盾卫 / 火罐手 / 弓手），把各兵种余量一并预留：
    //   山贼 54+12 / 弓手 22+6 / 火罐 12+4 / 盾卫 10+4 / 寨主 1 = 125（池内 + 在场恒为此数，不随局数漂）
    for (const [k, n] of [['bandit', 66], ['archer', 28], ['gunner', 16], ['shield', 14], ['boss', 1]]) for (let i = 0; i < n; i++) this.pool[k].push(new Actor(this.lib, k));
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
      // 内劲 / 蓄力 / 极限闪避 / 绝技
      qi: 0, readyT: 0, chargeT: 0, chargeFull: false, holdT: 0, prevAtk: false, invFrom: '', perfDone: false, ultHit: false, atkDmg: 1, chargeK: 0, gx: 0, gz: 0,
      flint: 2,   // 第六批：火折子（点火用）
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
      dead: false, deadT: 0, flash: 0, kx: 0, kz: 0, warn: null, hitDone: false, T: 0, rec: 0, restT: 1, atk: '', chain: 0, phase: 1,
      jx: 0, jz: 0, sx: 0, sz: 0, hitN: 0, down: false, up: false, corpse: null, blockT: 0, downHits: 0, armorT: 0,
      poise: BOSS_POISE, poiseMax: BOSS_POISE, poiseT: 0,
      // 协同：sq 所属小队 / tok 进攻令牌 / flank 包围位 / post 远程站位 / guard 掩护位 / fightT 已交战多久
      sq: null, tok: false, flank: null, post: null, guard: null, fightT: 0, flankFirst: 0, invest: false, volleyT: -9, fetched: false, scanT: Math.random() * 0.5, lantern: false,
      trail: kind === 'boss' ? new Trail(this.gfx.scene, [1.0, 0.45, 0.25], 16) : null, trailOn: false, pt: new THREE.Vector3(), pb: new THREE.Vector3()
    };
    P.x = x; P.z = z; P.yaw = e.yaw; P.setFlash(0);
    P.play(K.idle, { fade: 0, restart: true }); if (K.over) P.over(K.over, { fade: 0, loop: true });
    this.enemies.push(e);
    return e;
  }
  _mkAlarm() { return { lv: 0, x: 0, maxLv: 0, open: 0, kills: 0, fires: 0, loud: 0, lastT: -99, lastX: 0, lastZ: 0, invT: 0, invN: 0, huntT: 0, hunts: 0, heat: 0 }; }
  _mkDir() { return { wave: 0, maxWaves: 0, spawned: 0, nextAt: -1, gap: 11, tier: 0, peak: 0, pressure: 0, log: [] }; }
  _clearRaid() {
    this.alarm = this._mkAlarm(); this.dir = this._mkDir();
    this.kitUsed = ''; this.kitPre = {}; this.scout = false; this.reviveUsed = false;
    for (const e of this.enemies) { if (e.trail) e.trail.dispose(); if (e.warn) this.fx.cancel(e.warn); this.gfx.scene.remove(e.P.P); e.P.clearOver(0); this.pool[e.kind].push(e.P); }
    this.enemies.length = 0;
    for (const s of this.shots) this._freeArrow(s); this.shots.length = 0;
    for (const p of this.pots) this._freePot(p); this.pots.length = 0;
    this.fx.clear(); this.stains.clear(); this.world.resetContainers(); this.coneGeo.setDrawRange(0, 0);
    this.ex = null; this.exT = 0; this.near = null;
    this.patrol = null; this.fire = null; this.fetches = 0; this.wave2T = 0; this.tacT = 0;
    this.world.fire.on = false; this.world.lantern.on = false; this.world.fireLight.intensity = 0; this.world.lanternLight.intensity = 0;
    if (this.props) this.props.clear();
  }

  // ---------------- 营地 ----------------
  toCamp() {
    this._clearRaid(); this._parkHero(); this.state = 'camp'; this.stateT = 0; this.result = null;
    this.stats = statsOf(this.meta); this.bag = bagOf(this.meta);
    this.audio.music('m_title'); this.ui.showCamp();
  }
  // 登录之后换档：账号的存档注入之后，重新读一遍 meta（局外进度整体跟着账号走）
  reloadMeta() {
    this.meta = loadMeta(); this.stats = statsOf(this.meta); this.bag = bagOf(this.meta);
    const h = this.hero;
    if (h) { const oldMax = h.maxHp; h.maxHp = this.stats.maxHp; if (h.maxHp > oldMax) h.hp += h.maxHp - oldMax; h.hp = Math.min(h.hp, h.maxHp); }
    if (this.ui && this.ui.renderCamp) this.ui.renderCamp();
    return this.meta;
  }
  // 营地里的操作（仓库 / 行商 / 营帐）
  campAct(name, a, b, c) {
    const m = this.meta; let ok = false; this.campMsg = '';
    if (name === 'buy') ok = buy(m, a);
    else if (name === 'sell') ok = sell(m, a, b);
    else if (name === 'sellAll') { const r = this.sellValuables(); ok = r.n > 0; }
    else if (name === 'upgrade') ok = upgrade(m, a);
    else if (name === 'equip') { const r = equip(m, a, b); ok = r === true; if (!ok) this.campMsg = r; }   // 失败时带回一句原因（行囊放不下换下的旧装备 / 两格秘籍都满了）
    else if (name === 'unequip') ok = unequip(m, a, b);
    else if (name === 'move') ok = move(m, a, b, c);
    else if (name === 'pack') ok = usePack(m, a);
    else if (name === 'tal') ok = learnTalent(m, a, b);
    else if (name === 'respec') { const r = respecTalents(m); ok = r === true; if (!ok) this.campMsg = r; }
    else if (name === 'lim') ok = buyLimited(m, a);
    else if (name === 'barter') ok = barter(m, a, b);
    else if (name === 'bld') ok = upgradeBld(m, a);
    else if (name === 'kit') ok = setKit(m, a);
    else if (name === 'reset') { this.meta = resetMeta(); ok = true; }
    saveMeta(this.meta); this.stats = statsOf(this.meta); this.bag = bagOf(this.meta);
    this.audio.sfx(ok ? 'pickup' : 'block');
    return ok;
  }
  // 全部变卖：fin = 这一趟的「压轴」单品（最值钱的那件财货），卖价额外 +25%
  sellValuables(fin) {
    const m = this.meta; let n = 0, v = 0, bonus = 0;
    for (const where of ['stash', 'bag']) m[where] = m[where].filter((id) => { const d = ITEMS[id]; if (!d || d.c !== 'val') return true; n++; const p = sellPrice(m, id); v += p; if (id === fin) bonus = Math.round(p * 0.25); return false; });
    m.silver += v + bonus; saveMeta(m);
    return { n, v, bonus };
  }

  // ---------------- 开局 / 结算 ----------------
  startRaid(id, opt) {
    if (this.state === 'raid') return;
    const m = this.meta, w = this.world;
    this.diff = DIFF.find((d) => d.id === id) || DIFF[1];
    this.stats = statsOf(m); this.bag = bagOf(m);
    this._clearRaid();
    // 打点接应：掏钱让接应的人早点到（¥300 → 35 秒，¥600 → 15 秒；默认 60 秒）
    // 第九批：望楼二阶「暗桩」——每局固定 15 秒到，且不再收打点的钱
    const bld = m.bld || { watch: 0, fire: 0, vault: 0, clinic: 0 };
    const bribe = opt && opt.bribe ? +opt.bribe : 0;
    if (bld.watch >= 2) this.exOpenAt = 15;
    else if ((bribe === 300 || bribe === 600) && m.silver >= bribe) { m.silver -= bribe; saveMeta(m); this.exOpenAt = bribe === 600 ? 15 : 35; } else this.exOpenAt = EX_OPEN_AT;
    // 每局布局：今夜开哪个撤离点由第一下随机数决定（与第二批口径一致），其余全部来自布局种子。
    // 种子再掺上局数：即使随机数被固定（测试里就是这么做的），连开几局也不是同一张图
    const openId = Math.random() < 0.5 ? 'east' : 'west';
    const L = this.layout = genLayout(((Math.random() * 4294967296) >>> 0) ^ Math.imul(this.raidNo++, 0x9E3779B1), openId);
    w.applyLayout(L); w.setOpenExtract(openId);
    const sp = this.spawn = L.spawn, openName = w.extracts.find((x) => x.id === openId).n;
    this.containers = w.containers.map((c) => ({ kind: c.kind, x: c.x, z: c.z, lock: c.lock, mesh: c.mesh, loot: c.lock ? [] : rollLoot(c.kind, this.diff.loot, ZONE_K[zoneOf(c.z)]), left: [], done: false, counted: false, isCorpse: false }));
    for (const s of w.spawns) this._spawn(s.kind, s.x, s.z, s.route, s.yaw);
    for (let i = 0; i < this.diff.extra; i++) { const s = w.extra[i]; if (s) this._spawn(s.kind, s.x, s.z, s.route, s.yaw); }
    this.props.reset();   // 第六批：容器 / 树 / 竹丛都摆好之后，物件系统按这一局的布局接管
    // 随机事件：巡夜队（两人一队，前一个提灯，沿环形路线走）
    if (L.patrol) {
      const rt = L.patrol.route; this.patrol = [];
      for (let i = 0; i < L.patrol.n; i++) {
        const route = rt.map((_, k) => rt[(i + k) % rt.length]);
        const e = this._spawn('bandit', route[0][0], route[0][1], route, 0); e.lantern = i === 0; this.patrol.push(e);
      }
    }
    // 随机事件：起火点（开局只是候选，到点才被雷击中）
    this.fire = L.fire ? { x: L.fire.x, z: L.fire.z, t: L.fire.t, on: false, left: 0 } : null;
    const h = this.hero, st = this.stats;
    h.x = sp.x; h.z = sp.z; h.y = 0; h.yaw = Math.PI; h.hp = h.maxHp = st.maxHp; h.state = 'idle'; h.stateT = 0; h.combo = 0; h.buf = 0;
    h.dashCd = 0; h.inv = 0; h.kx = h.kz = 0; h.search = null; h.haste = 0; h.fl = 0; h.calm = 9; h.overT = 0;
    h.qi = 0; h.readyT = 0; h.chargeT = 0; h.chargeFull = false; h.holdT = 0; h.prevAtk = false; h.invFrom = ''; h.perfDone = false; h.ultHit = false; h.atkDmg = 1; h.chargeK = 0;
    // 第六批：火折子按难度给（探 3 / 闯 2 / 劫 1）；第九批：火器房二阶「火种」+2、行装「火折包」+2
    const kit = kitOf(m);
    this.kitUsed = kit; this.kitPre = {}; this.scout = kit === 'route'; this.reviveUsed = false;
    h.flint = this.diff.flint + (bld.fire >= 2 ? 2 : 0) + (kit === 'fire' ? 2 : 0);
    if (kit === 'med' || kit === 'lock') {
      const kitIds = kit === 'med' ? ['salve', 'ration'] : ['key'];
      for (const id of kitIds) this.kitPre[id] = this.bag.items.filter((it) => it.id === id).length;
      for (const id of kitIds) this.bag.add(id);
    }
    h.gx = sp.x; h.gz = sp.z;
    this.input.atkPressed = false; this.input.ult = false;
    h.P.clearOver(0); h.P.play('Sword_Idle', { fade: 0, restart: true }); h.trail.cut();
    this.timeLeft = this.diff.time; this.raidT = 0; this.warned = false; this.reinf = false; this.stop = 0; this.slow = 0;
    this.exHit = 0; this._exHint = ''; this._exHintT = 0; this.exHot = false; this.barkT = 0;
    this.got = []; this.stat = { kills: 0, looted: 0, value: 0, hurt: 0, boss: 0 };
    this.state = 'raid'; this.stateT = 0; this.result = null; this.resultShown = false;
    this.cam.follow(h.x, h.z, 0, true);
    this._dawn(0); this.world.secretOpen = false;
    this.audio.music('m_act0'); this.audio.setRain(1); this.audio.preload('m_boss');   // 寨主登场前先把配乐解码好，换曲时不卡
    this.ui.showRaid(); this.ui.banner(S('t.bannerRaid')); this.ui.zone(this.zone()); this.ui.bagDirty = true;
    this.ui.hint(this.ui.raidHint() + '\n' + SF('t.raidOpenHint', null, S('ex.' + openId, openName), bld.watch >= 2 ? S('t.exOpenDark') : this.exOpenAt === EX_OPEN_AT ? S('t.exOpenMin') : SF('t.exOpenBribe', null, this.exOpenAt)), 9);
  }
  _end(out, why) {
    if (this.state !== 'raid') return;
    const m = this.meta, h = this.hero;
    this.state = out ? 'out' : 'dead'; this.stateT = 0; this.resultShown = false;
    const lost = this.bag.items.map((i) => i.id);
    let usedToken = false, settle = null;
    if (out) {
      usedToken = !!this.bag.take('token');
      settle = this._settleRoute(m);   // 第八批：潜行 / 强攻两套结算（财货全价+潜行红利 / 财货折价 30%+缴获；不改存档字段）
      // 第九批：行装里开局多带的东西，本局用剩的交回，不让你拿它白赚（自己原本带的原样保留）
      for (const id in this.kitPre) {
        const pre = this.kitPre[id]; let seen = 0;
        for (let i = 0; i < this.bag.items.length;) {
          if (this.bag.items[i].id === id) { seen++; if (seen > pre) { this.bag.items.splice(i, 1); continue; } }
          i++;
        }
      }
      this.kitPre = {};
      flushBag(m, this.bag); m.st.out++; this.audio.music('m_ending'); this.audio.sfx('clear'); this.ui.banner(S('t.bannerOut'));
    }   // 寨主令用掉：不带出局
    else {
      m.bag = []; m.equip = { weapon: 'cleaver', armor: 'cloth', charm: [null, null] }; m.st.dead++;
      this.bag = new Bag(6, rowsOf(m));
      if (h.state !== 'dead') { h.state = 'dead'; h.P.play('Death01', { loop: false, fade: 0.06 }); }
      this.gfx.whiteFlash = 0.3; this.audio.music('m_dead'); this.audio.sfx('dead'); this.ui.banner(why === 'dawn' ? S('t.bannerDawnEnd') : S('t.bannerDead'));
    }
    const seizedV = settle ? settle.seizedV : 0;
    const outVal = Math.max(0, this.stat.value - seizedV);
    m.st.raids++; m.st.kills += this.stat.kills; m.st.best = Math.max(m.st.best, out ? outVal : 0);
    // 第九批：志业进度（跨局累计；身死也把这一局搜过的容器算进去，失败不白跑）
    if (m.gov) {
      if (out && settle && (settle.route === 'stealth' || settle.route === 'assault' || settle.route === 'mixed')) m.gov[settle.route]++;
      m.gov.loot += this.stat.looted;
      if (this.stat.boss) m.gov.boss += this.stat.boss;
    }
    saveMeta(m);
    // 压轴：这一趟最值钱的那件财货，结算页「全部变卖」时卖价 +25%
    const rem = {}; if (settle) for (const id of settle.seized) rem[id] = (rem[id] || 0) + 1;
    const got = [];
    for (const id of this.got) {
      if (usedToken && id === 'token') continue;
      if (rem[id] > 0) { rem[id]--; continue; }
      got.push(id);
    }
    let fin = null; for (const it of this.bag.items) { const d = ITEMS[it.id]; if (d && d.c === 'val' && (!fin || d.v > ITEMS[fin].v)) fin = it.id; }   // 按此刻行囊里最值钱的那件算（丢掉的、换掉的不算）
    this.result = {
      out, why: why || '', value: out ? outVal : this.stat.value, kills: this.stat.kills, looted: this.stat.looted, time: this.raidT, got, lost: out ? [] : lost, usedToken, finale: out ? fin : null,
      route: settle ? settle.route : '', title: settle ? settle.title : '', bonus: settle ? settle.bonus : 0, bounty: settle ? settle.bounty : 0,
      seized: settle ? settle.seized : [], seizedV, cargoV: settle ? settle.cargoV : 0
    };
    for (const e of this.enemies) if (e.warn) { this.fx.cancel(e.warn); e.warn = null; }
    this.ui.bagDirty = true;
  }
  // 放弃 = 身死
  abandon() { if (this.state === 'raid') this._end(false, 'quit'); }
  zone() { const z = this.hero.z; return z > 9.5 ? S('zone.bamboo') : z > FORT_Z ? S('zone.village') : S('zone.fort'); }

  // ---------------- 主循环 ----------------
  update(rdt) {
    if (!(rdt >= 0)) rdt = 0;
    this.stateT += rdt;
    let dt = rdt, hdt = rdt, sk = 0;
    if (this.state === 'raid') {
      sk = Math.min(1, this.slow);
      if (this.stop > 0) { this.stop -= rdt; dt = 0; hdt = 0; }
      else { dt = rdt * (1 - 0.7 * sk); hdt = rdt * (1 - 0.25 * sk); }   // 子弹时间里主角只慢一点、敌人慢得多：闪过去之后是你抢攻的窗口
      if (this.slow > 0) this.slow = Math.max(0, this.slow - rdt);
    } else if (this.state === 'out' || this.state === 'dead') dt = hdt = rdt * 0.6;
    // 子弹时间：画面去饱和偏蓝（gfx.slow 平滑跟进）+ 配乐低通降速
    this.gfx.slow += (sk - this.gfx.slow) * (1 - Math.exp(-12 * rdt));
    this.audio.setSlow(sk > 0.05 ? 1 : 0);
    this.dt = dt; this.hdt = hdt; this.time += dt;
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
      if (this.barkT > 0) this.barkT -= dt;
      for (const x of this.world.extracts) x.wait = !x.need && x.open && this.raidT < this.exOpenAt;   // 接应的人还没到：灯是黄的
      const tl = this.timeLeft, D = this.diff;
      if (tl <= 120 && !this.warned) { this.warned = true; this.ui.banner(S('t.bannerDawn')); this.audio.sfx('drum'); }
      if (tl <= D.reinfAt && !this.reinf) { this.reinf = true; this._reinforce(); this.wave2T = D.wave2; }   // 「探」晚一点、人少一点；「劫」30 秒后还有第二波
      if (this.wave2T > 0) { this.wave2T -= dt; if (this.wave2T <= 0) this._reinforce({ from: 'wave2', n: 4 }); }
      // 随机事件：起火（雷击）——附近的敌人会过去看，岗位就空了
      if (this.fire) { const F = this.fire; if (!F.done && this.raidT >= F.t) this._startFire(); else if (F.on) { F.left -= dt; if (F.left <= 0) { F.on = false; this.world.fire.on = false; this.world.fireLight.intensity = 0; } } }
      this._dawn(clamp(1 - tl / 150, 0, 1));
      if (tl <= 0) { this.timeLeft = 0; this._end(false, 'dawn'); }
      this._watchTick(dt);   // 第八批：警戒升级 / 压力导演（只在 raid 中推进）
      this._aim();
    }
    this._hero(this.hdt, rdt);
    this._tactics(dt);
    for (const e of this.enemies) this._enemy(e, dt, rdt);
    const lan = this.patrol && this.patrol[0];
    this.world.lantern.on = !!(lan && !lan.dead); if (lan) { this.world.lantern.x = lan.x + Math.sin(lan.yaw) * 0.45; this.world.lantern.z = lan.z + Math.cos(lan.yaw) * 0.45; }
    this._separate();
    this._shots(dt); this._pots(dt);
    this.props.update(dt);   // 第六批：倒树动画 / 竹签阵 / 火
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
    this.world.secretOpen = this.bag.has('token') || !!(this.meta.bld && this.meta.bld.vault >= 2);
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
    if (h.readyT > 0) h.readyT -= dt;
    if (live) {
      if (I.dash) { I.dash = false; this.heroDash(wx, wz, has); }
      if (I.search) { I.search = false; this._trySearch(); }
      if (I.heal) { I.heal = false; this.quickHeal(); }
      if (I.ult) { I.ult = false; this.heroUlt(wx, wz, has); }
      if (I.use) { I.use = false; if (h.state === 'idle') this.props.use(); }   // 第六批：「用」推箱 / 点火
      // 斩：按下那一下照常出刀；按住满 0.3 秒转蓄力；松开打出重击
      const held = !!I.atk, press = I.atkPressed || (held && !h.prevAtk);
      I.atkPressed = false; h.prevAtk = held;
      if (press) this.heroAttack(wx, wz, has);
      h.holdT = held ? h.holdT + dt : 0;
      if (held && h.holdT >= CHARGE_HOLD && (h.state === 'idle' || (h.state === 'atk' && h.stateT >= h.atk.cancel / h.atkK))) this._startCharge();
      if (h.state === 'charge' && !held) this._releaseCharge(wx, wz, has);
    } else { I.dash = I.search = I.heal = I.atkPressed = I.ult = I.use = false; h.prevAtk = false; h.holdT = 0; }
    switch (h.state) {
      case 'idle': {
        if (!has) { h.moveK = lerp(h.moveK, 0, 1 - Math.exp(-12 * dt)); h.P.play('Sword_Idle', { fade: 0.16 }); break; }
        h.yaw = turnTo(h.yaw, Math.atan2(wx, wz), 1 - Math.exp(-18 * dt));
        const sp = st.speed * il;
        h.vx = wx * sp; h.vz = wz * sp; h.x += h.vx * dt; h.z += h.vz * dt;
        h.moveK = lerp(h.moveK, il, 1 - Math.exp(-12 * dt));
        h.P.play('Jog_Fwd_Loop', { speed: 1.25 + 0.25 * h.moveK, fade: 0.1 });
        h.stepT += dt * h.moveK;
        if (h.stepT > 0.32) { h.stepT = 0; this.audio.sfx('step'); this.fx.burst(h.x, 0.08, h.z, 2, [0.45, 0.55, 0.7], 1.4, 0.25, 0.1, 6); if (this.props && this.props.stepNoise) this.props.stepNoise(h.x, h.z); }
        if (h.buf > 0) this._startAtk(wx, wz, has);
        break;
      }
      case 'atk': {
        const A = h.atk, K = h.atkK, hitT = (A.hit - A.start) / (A.speed * K), u = h.stateT;
        h.moveK = lerp(h.moveK, 0, 0.3);
        if (h.lungeLeft > 0) { const m = Math.min(h.lungeLeft, h.lunge * dt / h.lungeT); h.x += h.lungeX * m; h.z += h.lungeZ * m; h.lungeLeft -= m; }
        if (has) { h.vx = wx * st.speed * 0.3; h.vz = wz * st.speed * 0.3; h.x += h.vx * dt; h.z += h.vz * dt; }
        h.trailOn = u > hitT - 0.1 && u < hitT + 0.08;
        if (!h.hitDone && u >= hitT) { h.hitDone = true; this._heroHit(); }
        if (u >= A.dur / K) { h.state = 'idle'; h.stateT = 0; }
        else if (u >= A.cancel / K && h.buf > 0) this._startAtk(wx, wz, has);
        break;
      }
      case 'charge': {
        // 蓄力：把重击起手那一帧放慢到几乎停住，人跟着输入方向转；蓄满闪一下；蓄太久自动出手
        if (has) h.yaw = turnTo(h.yaw, Math.atan2(wx, wz), 1 - Math.exp(-10 * dt));
        h.chargeT += dt;
        if (!h.chargeFull && h.chargeT >= CHARGE_FULL) {
          h.chargeFull = true; this.audio.sfx('wind'); this.fx.flash(h.x, 1.2, h.z, 0xbfe6ff, 3.4, 7, 0.22); this.ui.float(S('t.floatReady'), h.x, 2.5, h.z, 'ready');
        }
        if (h.chargeT >= CHARGE_MAX) this._startHeavy(1, wx, wz, has);
        break;
      }
      case 'ult': {
        if (!h.hitDone && h.stateT >= ULT_HIT_T) { h.hitDone = true; this._ultCut(); }
        if (h.stateT >= ULT_DUR) { h.state = 'idle'; h.stateT = 0; }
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
    this.world.pushOut(h, 0.42, true);   // 第十批返工：主角跳过断茬（heroPass），不再被断茬堵住退路；敌人照旧被挡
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
    if (h.state === 'dash' || h.state === 'hurt' || h.state === 'ult') { h.buf = 0.28; return; }
    if (h.state === 'search') { h.search = null; h.state = 'idle'; }
    if (h.state === 'atk' && h.stateT < h.atk.cancel / h.atkK) { h.buf = 0.32; return; }
    this._startAtk(wx, wz, has);
  }
  _startAtk(wx, wz, has) {
    const h = this.hero, step = h.combo, A = HERO_ATK[step], sp = h.haste > 0 ? 1.25 : 1;
    h.combo = (step + 1) % 3; h.comboStep = step;
    h.state = 'atk'; h.stateT = 0; h.atk = A; h.atkK = sp; h.atkDmg = A.dmg * (step === 2 ? this.stats.comboK : 1); h.chargeK = 0; h.hitDone = false; h.buf = 0; h.comboT = A.dur / sp + 0.45;
    const aim = this.input.aim;
    let dir = has ? Math.atan2(wx, wz) : h.yaw;
    if (aim) dir = yawTo(this.aimX - h.x, this.aimZ - h.z);   // 第十批这里写反了 atan2(dz,dx)，鼠标指向偏 90°
    // 目标选择：鼠标指向优先（窄扇区，点了谁打谁）；没有鼠标指向就敌人优先（正前方优先，其次范围内最近）
    const t = aim ? this._nearest(h.x, h.z, 7.5, dir, 1.1, true) : pickEnemyFirst(this.enemies, h.x, h.z, 6.2, dir);
    if (t) { h.yaw = Math.atan2(t.x - h.x, t.z - h.z); h.lunge = clamp(Math.hypot(t.x - h.x, t.z - h.z) - 1.5 - t.r * 0.5, 0, 3.6); }
    else { h.yaw = dir; h.lunge = 0.8; }
    // 前冲方向：推着摇杆走时沿移动方向，出刀不把人拽离要去的地方；站定时沿刀的方向（突进手感）
    const lungeYaw = has ? Math.atan2(wx, wz) : h.yaw;
    h.lungeLeft = h.lunge; h.lungeX = Math.sin(lungeYaw); h.lungeZ = Math.cos(lungeYaw);
    h.lungeT = Math.min(0.14, (A.hit - A.start) / (A.speed * sp) * 0.85);
    h.P.play(A.clip, { start: A.start, speed: A.speed * sp, loop: false, fade: 0.05, restart: true });
    h.trail.cut(); this.audio.sfx('swing', step === 2 ? 2 : 1);
    const hitT = (A.hit - A.start) / (A.speed * sp);
    this.fx.slash(h.x + h.lungeX * 0.4, 1.15, h.z + h.lungeZ * 0.4, h.yaw, A.reach * 0.9, step === 1 ? -1 : 1, step === 2 ? 0.3 : -0.25, COL.slash, hitT + 0.1);
  }
  _startCharge() {
    const h = this.hero;
    h.state = 'charge'; h.stateT = 0; h.buf = 0; h.combo = 0; h.search = null; h.moveK = 0;
    h.chargeFull = h.chargeT >= CHARGE_FULL;   // 蓄力中闪避不会清空进度：闪完接着蓄
    if (h.chargeT <= 0) { this.audio.sfx('wind'); this._tip('charge', this.ui._touchUI() ? S('t.tipCharge') : S('t.tipChargeDesk')); }
    h.P.play(HERO_HEAVY.clip, { start: HERO_HEAVY.start, speed: 0.085, loop: false, fade: 0.14, restart: true });
  }
  _releaseCharge(wx, wz, has) {
    const h = this.hero, t = h.chargeT;
    if (t < CHARGE_MIN) { h.chargeT = 0; h.chargeFull = false; this._startAtk(wx, wz, has); return; }   // 蓄得太短：按普通一刀算
    this._startHeavy(clamp((t - CHARGE_MIN) / (CHARGE_FULL - CHARGE_MIN), 0, 1), wx, wz, has);
  }
  _startHeavy(k, wx, wz, has) {
    const h = this.hero, A = HERO_HEAVY, sp = h.haste > 0 ? 1.25 : 1;
    h.chargeT = 0; h.chargeFull = false;
    h.state = 'atk'; h.stateT = 0; h.atk = A; h.atkK = sp; h.atkDmg = (2.0 + 1.4 * k) * this.stats.heavyK; h.chargeK = k; h.hitDone = false; h.buf = 0; h.combo = 0; h.comboStep = 0; h.comboT = A.dur / sp + 0.45;
    const aim = this.input.aim;
    let dir = has ? Math.atan2(wx, wz) : h.yaw;
    if (aim) dir = yawTo(this.aimX - h.x, this.aimZ - h.z);   // 第十批这里写反了 atan2(dz,dx)，鼠标指向偏 90°
    const t = aim ? this._nearest(h.x, h.z, 8.5, dir, 1.1, true) : pickEnemyFirst(this.enemies, h.x, h.z, 7.2, dir);
    if (t) { h.yaw = Math.atan2(t.x - h.x, t.z - h.z); h.lunge = clamp(Math.hypot(t.x - h.x, t.z - h.z) - 1.5 - t.r * 0.5, 0, 4.2); }
    else { h.yaw = dir; h.lunge = 1.2; }
    // 前冲方向：推着摇杆走时沿移动方向，出刀不把人拽离要去的地方；站定时沿刀的方向（突进手感）
    const lungeYaw = has ? Math.atan2(wx, wz) : h.yaw;
    h.lungeLeft = h.lunge; h.lungeX = Math.sin(lungeYaw); h.lungeZ = Math.cos(lungeYaw);
    h.lungeT = Math.min(0.16, (A.hit - A.start) / (A.speed * sp) * 0.85);
    h.P.play(A.clip, { start: A.start, speed: A.speed * sp, loop: false, fade: 0.05, restart: true });
    h.trail.cut(); this.audio.sfx('swing', 2);
    const hitT = (A.hit - A.start) / (A.speed * sp);
    this.fx.slash(h.x + h.lungeX * 0.4, 1.15, h.z + h.lungeZ * 0.4, h.yaw, A.reach * 0.95, 1, 0.3, k >= 1 ? [0.85, 0.95, 1.0] : COL.slash, hitT + 0.12);
  }
  /* 绝技「回风」：内劲攒满才放。起手 0.3 秒后一刀扫过半径 5.6 米内的所有敌人（刀伤 ×6），同时进入子弹时间 */
  heroUlt(wx, wz, has) {
    const h = this.hero;
    if (this.state !== 'raid' || h.state === 'dead') return false;
    if (h.qi < QI_MAX) { this.ui.hint(SF('t.floatQi', null, Math.floor(h.qi), QI_MAX), 1.2); this.audio.sfx('block'); return false; }
    if (h.state === 'dash' || h.state === 'hurt' || h.state === 'ult') return false;
    h.qi = 0; h.search = null; h.buf = 0; h.combo = 0; h.chargeT = 0; h.chargeFull = false;
    h.state = 'ult'; h.stateT = 0; h.hitDone = false; h.invFrom = 'ult'; h.inv = Math.max(h.inv, ULT_INV);
    const aim = this.input.aim;
    let dir = has ? Math.atan2(wx, wz) : h.yaw;
    if (aim) dir = yawTo(this.aimX - h.x, this.aimZ - h.z);   // 第十批这里写反了 atan2(dz,dx)，鼠标指向偏 90°
    else { const t = pickEnemyFirst(this.enemies, h.x, h.z, ULT_R, dir); if (t) dir = Math.atan2(t.x - h.x, t.z - h.z); }   // 绝技是范围技，转向最近的敌人更像「往人堆里甩」
    h.yaw = dir;
    h.P.play(HERO_HEAVY.clip, { start: HERO_HEAVY.start, speed: 0.78, loop: false, fade: 0.05, restart: true });
    h.trail.cut();
    this.audio.sfx('ult'); this.gfx.radial = 1; this.gfx.whiteFlash = 0.25; this.cam.shake = Math.max(this.cam.shake, 0.45);
    this.fx.shock(h.x, h.z, 0.6, ULT_R, 0.4, [0.6, 0.85, 1.0]);
    this.ui.float(S('t.floatUlt'), h.x, 2.6, h.z, 'perfect');
    for (const s of this.shots) if (!s.dead && !s.mine && Math.hypot(s.x - h.x, s.z - h.z) < ULT_R) this._deflect(s);   // 范围内的箭全部弹回去
    return true;
  }
  _ultCut() {
    const h = this.hero; let n = 0;
    for (const e of this.enemies) {
      if (e.dead) continue;
      const dx = e.x - h.x, dz = e.z - h.z, d = Math.hypot(dx, dz);
      if (d > ULT_R + e.r) continue;
      const nx = d > 1e-3 ? dx / d : Math.sin(h.yaw), nz = d > 1e-3 ? dz / d : Math.cos(h.yaw);
      if (this._damage(e, Math.max(1, Math.round(this.stats.dmg * ULT_DMG)), nx, nz, true, true, 1, true)) n++;
    }
    this.audio.sfx('ultCut'); this.slow = Math.max(this.slow, ULT_SLOW);
    this.props.blast(h.x, h.z, ULT_R);   // 第六批：绝技范围内的树 / 竹丛 / 箱子一并处理
    if (this.props.slashNoise) this.props.slashNoise(h.x, h.z, true, true);   // 第八批：绝技也有更大的响声判定（6 米）
    this.fx.shock(h.x, h.z, 1.0, ULT_R + 0.6, 0.3, [0.8, 0.95, 1.0]);
    for (let i = 0; i < 6; i++) { const a = h.yaw + i * Math.PI / 3; this.fx.slash(h.x + Math.sin(a) * 1.2, 1.15, h.z + Math.cos(a) * 1.2, a, ULT_R * 0.8, i % 2 ? -1 : 1, i % 2 ? 0.3 : -0.3, [0.7, 0.9, 1.0], 0.28); }
    if (n) { this.stop = Math.max(this.stop, 0.12); this.cam.shake = Math.max(this.cam.shake, 0.6); }
  }
  _gainQi(v) {
    const h = this.hero;
    if (this.state !== 'raid' || !(v > 0)) return;
    const before = h.qi;
    h.qi = Math.min(QI_MAX, h.qi + v);
    if (Math.floor(h.qi / 25) > Math.floor(before / 25)) this.audio.sfx('qi');   // 每跨过 25% 响一声
    if (h.qi >= QI_MAX && before < QI_MAX) this.ui.float(S('t.floatUltReady'), h.x, 2.5, h.z, 'ready');
  }
  /* 这一下没打到主角（已经闪出去了）：用闪避起点再判一次 —— 起点在危险区里、且此刻正是闪避的无敌帧，就算极限闪避。
     没有这一步的话，闪避位移 6.6 米会直接把人带出攻击范围，「贴着红圈闪」反而拿不到奖励 */
  _dodged(test) {
    const h = this.hero;
    if (h.inv > 0 && h.invFrom === 'dash' && !h.perfDone && test(h.gx, h.gz)) { this._perfectDodge(); return true; }
    return false;
  }
  /* 极限闪避：红圈贴到身上那一下正好在闪避的无敌帧里 —— 子弹时间 + 闪避冷却返还 + 下一刀必暴 */
  _perfectDodge() {
    const h = this.hero;
    h.perfDone = true; this.slow = Math.max(this.slow, PERFECT_SLOW + this.stats.perfSlow);
    h.dashCd = 0; h.readyT = READY_T; h.inv = Math.max(h.inv, PERFECT_INV);
    this._gainQi(QI_GAIN.perfect);
    this.audio.sfx('ready'); this.gfx.radial = 0.8;
    this.ui.float(S('t.floatPerfect'), h.x, 2.5, h.z, 'perfect');
    this._tip('perfect', S('t.tipPerfect'));
  }
  heroDash(wx, wz, has) {
    const h = this.hero;
    if (this.state !== 'raid' || h.state === 'dead' || h.dashCd > 0) return;
    h.yaw = has ? Math.atan2(wx, wz) : h.yaw;
    h.gx = h.x; h.gz = h.z;   // 闪避起点：之后判定「极限闪避」用
    h.state = 'dash'; h.stateT = 0; h.buf = 0; h.search = null; h.moveK = 0; h.combo = 0;
    h.dashCdMax = this.stats.dashCd; h.dashCd = h.dashCdMax; h.inv = Math.max(h.inv, h.dashDur + 0.2); h.invFrom = 'dash'; h.perfDone = false;
    h.P.play('Sword_Dash_RM', { start: 0.12, speed: 1.6, loop: false, fade: 0.04 });
    h.trail.cut(); this.fx.puff(h.x, 0.3, h.z, 5, COL.dust, 2.6, 0.5, 0.9, 0.3);
    this.gfx.radial = 0.4; this.audio.sfx('dash');
  }
  _nearest(x, z, range, yaw, half, strict) {   // 扇形里最近的敌人（鼠标瞄准时用）；口径在 sim/aim.js，单机联机共用
    return pickInCone(this.enemies, x, z, range, yaw, half, strict);
  }
  _heroHit() {
    const h = this.hero, A = h.atk, heavy = !!A.heavy, reach = A.reach, half = A.half, ck = h.chargeK || 0, ready = h.readyT > 0;
    let landed = false;
    for (const e of this.enemies) {
      if (e.dead) continue;
      const dx = e.x - h.x, dz = e.z - h.z, d = Math.hypot(dx, dz);
      if (d > reach + e.r) continue;
      if (d > 1.6 + e.r && Math.abs(angDiff(h.yaw, Math.atan2(dx, dz))) > half) continue;
      const nx = d > 1e-3 ? dx / d : Math.sin(h.yaw), nz = d > 1e-3 ? dz / d : Math.cos(h.yaw);
      const back = !e.alert && nx * Math.sin(e.yaw) + nz * Math.cos(e.yaw) > 0.2;      // 从背后偷袭未察觉的敌人
      const crit = ready || Math.random() < this.stats.crit;                             // 极限闪避后的第一刀必暴
      let dmg = this.stats.dmg * h.atkDmg * (crit ? 1.8 : 1) * (back ? 4 : 1);
      dmg = Math.max(1, Math.round(dmg));
      if (back) {
        this.ui.float(S('t.floatBackstab'), e.x, 2.5 * e.scale, e.z, 'perfect'); this.audio.sfx('perfect'); this._gainQi(QI_GAIN.back);
        this.stop = Math.max(this.stop, 0.14); this.cam.shake = Math.max(this.cam.shake, 0.6); this.gfx.impact = Math.max(this.gfx.impact, 1);
      }
      const ok = this._damage(e, dmg, nx, nz, heavy, crit, ck);
      if (ok) { landed = true; if (!back) this._gainQi(ck > 0 ? QI_GAIN.charge : heavy ? QI_GAIN.heavy : QI_GAIN.light); if (crit && this.stats.critHeal > 0 && h.hp < h.maxHp) { h.hp = Math.min(h.maxHp, h.hp + this.stats.critHeal); this.ui.float('+' + this.stats.critHeal, h.x, 2.2, h.z, 'heal'); } }
    }
    if (ready && landed) { h.readyT = 0; this.ui.float(S('t.floatCrit'), h.x, 2.5, h.z, 'ready'); }
    if (ck > 0 && landed) {
      this.audio.sfx('bolt'); this.cam.shake = Math.max(this.cam.shake, 0.5 + 0.2 * ck);
      this.fx.shock(h.x + Math.sin(h.yaw) * 2, h.z + Math.cos(h.yaw) * 2, 0.5, 2.6 + ck, 0.3, [0.75, 0.9, 1.0]);
    }
    for (const s of this.shots) {
      if (s.dead || s.mine || Math.hypot(s.x - h.x, s.z - h.z) > reach + 0.6) continue;
      if (Math.abs(angDiff(h.yaw, Math.atan2(s.x - h.x, s.z - h.z))) < 1.25) this._deflect(s);
    }
    // 第六批：这一刀扫到的树 / 竹丛 / 箱子（重击才能打翻箱子）
    this.props.hit(h.x, h.z, h.yaw, reach, half, heavy);
    // 第八批：挥刀本身也有响声判定（轻斩 2.8 / 重斩 3.8 米 × 难度噪声倍率）
    if (this.props.slashNoise) this.props.slashNoise(h.x, h.z, heavy, false);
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
  _damage(e, dmg, nx, nz, heavy, crit, charge, isUlt) {
    if (e.dead) return false;
    const boss = e.kind === 'boss', sc = e.scale, stag = e.state === 'stagger';
    // 盾卫：正面轻击被格挡；重击（第三刀 / 蓄力重击 / 弹反的箭）破盾
    if (e.kind === 'shield' && !heavy && !stag && !e.down && e.state !== 'broken' && e.state !== 'hurt' && nx * Math.sin(e.yaw) + nz * Math.cos(e.yaw) < -0.15) {
      const bx = e.x + Math.sin(e.yaw) * 0.6 * sc, bz = e.z + Math.cos(e.yaw) * 0.6 * sc;
      this.fx.burst(bx, 1.25, bz, 12, [1.0, 0.85, 0.5], 7, 0.28, 0.16);
      this.fx.flash(bx, 1.25, bz, 0xffe0a0, 7, 5, 0.1);
      this.ui.float(S('t.floatDeflect'), e.x, 2.05 * sc, e.z, 'deflect'); this.audio.sfx('block');
      this._feel(1, false, -nx, -nz, 0.6);
      e.P.play('Sword_Block', { start: 0.1, loop: false, fade: 0.04 }); e.blockT = 0.4; e.kx = nx * 2.5; e.kz = nz * 2.5;
      if (!e.alert) this._alert(e, true);
      return false;
    }
    if (stag) dmg = Math.max(1, Math.round(dmg * 1.5));   // 寨主架势崩溃时吃 1.5 倍伤害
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
    if (boss) {
      // 寨主不会被打出硬直，改成「架势」：轻击 1、重击 2、蓄力 2~5、绝技 8，打空就崩一次
      e.leash = 0;   // 挨着打就不算脱战：被引到寨外也照样还手（原来每帧脱战回位，等于白挨打，刚打出来的破绽也会被抹掉）
      if (!stag) {
        e.poise -= isUlt ? 8 : charge ? 2 + 3 * charge : heavy ? 2 : 1; e.poiseT = 0;
        if (e.poise <= 0) this._bossBreak(e);
        else if (e.state === 'rest') e.P.play('Hit_Chest', { loop: false, fade: 0.04 });
      }
      return true;
    }
    // 霸体：已经起手的招式，轻击打不断（只有重击能破）；受身反扑后的 0.45 秒内什么都打不断
    const es = e.state;
    if (e.armorT > 0 || (!heavy && (es === 'wind' || es === 'bashW' || es === 'bash' || es === 'aim' || es === 'throwW' || es === 'sweepW' || es === 'slamW' || es === 'leap' || es === 'palmW'))) return true;
    if (e.warn) { this.fx.cancel(e.warn); e.warn = null; }
    e.trailOn = false; e.P.clearOver(0.05); e.blockT = 0;
    if (e.down) {
      // 倒地期间挨打不再重置起身计时（修 A16：原来每次受击都 stateT = 0，只要持续命中就永远起不来）；挨满 3 下直接受身反扑
      if (++e.downHits >= DOWN_HITS) {
        e.down = false; e.up = false; e.downHits = 0; e.hitN = 0; e.state = 'chase'; e.stateT = 0; e.forceAtk = true; e.armorT = 0.45; e.cd = 0;
        e.P.play(e.K.idle, { fade: 0.12, restart: true });
      }
      return true;
    }
    if (e.kind === 'shield' && heavy) { e.state = 'broken'; e.stateT = 0; e.P.play('Idle_Shield_Break', { loop: false, fade: 0.06 }); e.cd = Math.max(e.cd, 1.0); return true; }
    if (heavy) {
      e.hitN = 0; e.forceAtk = false; e.downHits = 0;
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
  _bossBreak(e) {
    e.state = 'stagger'; e.stateT = 0; e.poise = e.poiseMax; e.poiseT = 0; e.trailOn = false; e.chain = 0; e.mark = '破';
    if (e.warn) { this.fx.cancel(e.warn); e.warn = null; }
    e.P.play('Hit_Chest', { speed: 0.4, loop: false, fade: 0.06, restart: true });
    this.ui.float(S('t.floatPoise'), e.x, 3.4 * e.scale, e.z, 'perfect'); this.audio.sfx('perfect');
    this.cam.shake = Math.max(this.cam.shake, 0.55); this.stop = Math.max(this.stop, 0.1);
    this._tip('poise', S('t.tipPoise'));
  }
  _bossPhase(e, ph) {
    const h = this.hero, dx = h.x - e.x, dz = h.z - e.z, d = Math.hypot(dx, dz) || 1;
    e.phase = ph; e.state = 'roar'; e.stateT = 0; e.chain = 0; e.trailOn = false;
    if (e.warn) { this.fx.cancel(e.warn); e.warn = null; }
    e.P.play('Idle_Rail_Call', { speed: 1.7, loop: false, fade: 0.12 });
    this.audio.sfx('roar'); this.audio.duck(0.5, 1.0); this.audio.vo(ph === 2 ? 'bark3' : 'bark5', 0.9);
    this.ui.banner(ph === 2 ? S('t.bannerBossRage') : S('t.bannerBossLast')); this.cam.shake = 0.6;
    this.fx.shock(e.x, e.z, 0.8, 6.5, 0.5, [1.0, 0.45, 0.2]); this.fx.burst(e.x, 0.4, e.z, 18, COL.fire, 7, 0.5, 0.24);
    // 冲击波把贴身的主角震开（不掉血），顺便打断蓄力
    if (d < 6.5 && h.state !== 'dead') {
      h.kx = dx / d * 11; h.kz = dz / d * 11; h.chargeT = 0; h.chargeFull = false;
      if (h.state === 'charge') { h.state = 'idle'; h.stateT = 0; }
    }
  }
  _bark(name, vol) { if (this.barkT > 0) return; this.barkT = 3.5; this.audio.vo(name, vol || 0.85); }   // 配音有 3.5 秒冷却：几个人同时喊只出一句
  _kill(e, nx, nz, heavy) {
    e.dead = true; e.deadT = 0; e.down = false; e.trailOn = false; e.mark = '';
    if (e.warn) { this.fx.cancel(e.warn); e.warn = null; }
    this.stat.kills++;
    if (e.kind === 'boss') this.stat.boss = (this.stat.boss || 0) + 1;
    if (this.alarm) {
      const a = this.alarm; a.kills++;
      if (e.alert) { this._alarmAdd(0.2, e.x, e.z, 'kill'); a.heat = Math.min(9, a.heat + 0.25); }
      else { this._alarmAdd(0.05, e.x, e.z, 'kill'); a.heat = Math.min(9, a.heat + 0.12); }
    }
    e.P.clearOver(0.05);
    e.P.play(heavy || Math.random() < 0.5 ? 'Hit_Knockback' : 'Death01', { loop: false, fade: 0.05, speed: heavy ? 1.2 : 1 });
    this.fx.puff(e.x, 1.0 * e.scale, e.z, 6, COL.ink, 2.6, 0.7, 0.9, 0.6);
    e.kx = nx * (heavy ? 10 : 5); e.kz = nz * (heavy ? 10 : 5);
    this.stains.add(e.x, e.z, rnd(0.8, 1.2), 26);
    // 尸首可以搜
    e.corpse = { kind: e.kind === 'boss' ? 'boss' : 'corpse', x: e.x, z: e.z, lock: false, mesh: null, loot: rollLoot(e.kind === 'boss' ? 'boss' : 'corpse', this.diff.loot, ZONE_K[zoneOf(e.z)]), left: [], done: false, counted: false, isCorpse: true };
    if (e.kind === 'boss') e.corpse.loot.unshift('token');   // 寨主令必掉：掉落表的概率会被 0.96 截断，抽不到就白杀
    this.containers.push(e.corpse);
    if (e.kind === 'boss') {
      this.slow = 1.1; this.ui.banner(S('t.bannerBossDead')); this.audio.sfx('drum'); this.audio.music('m_act0');
      for (const o of this.enemies) if (!o.dead && o.alert && o.kind !== 'boss') this._calm(o);
    }
  }
  _inArc(e, x, z, reach, half) {
    const dx = x - e.x, dz = z - e.z, d = Math.hypot(dx, dz);
    return d <= reach + 0.3 && (d <= 1.0 || Math.abs(angDiff(e.yaw, Math.atan2(dx, dz))) <= half);
  }
  _enemyHit(e, reach, half, dmg) {
    if (!this._inArc(e, this.hero.x, this.hero.z, reach, half)) { this._dodged((x, z) => this._inArc(e, x, z, reach, half)); return; }
    this._hurtHero(dmg, e.x, e.z);
  }
  _hurtHero(dmg, sx, sz) {
    const h = this.hero;
    if (h.state === 'dead' || this.state !== 'raid') return;
    if (h.inv > 0) { if (h.invFrom === 'dash' && !h.perfDone) this._perfectDodge(); return; }
    dmg = Math.max(1, Math.round(dmg * this.diff.dmg * (1 - this.stats.red)));
    // 接应点庇护（第五批）：世界放大后主角要在接应点站 40 多秒（撤离路程 1.45 倍），
    // 站着挨刀扛不住就是必死。接应的人还没到、主角又蹲在接应点里时，贼人的刀砍不到实处 —— 伤害减半。
    if (this.ex && !this.ex.need && this.raidT < this.exOpenAt
        && Math.hypot(h.x - this.ex.x, h.z - this.ex.z) < this.ex.r + 2.5) dmg = Math.max(1, Math.round(dmg * 0.5));
    h.hp -= dmg; this.stat.hurt += dmg; h.calm = 0;
    if (this.exT > 0) this.exHit = 0.6;   // 撤离读条被打：0.6 秒内不再推进，并且往回掉
    this.gfx.hurt = 1; this.cam.shake = Math.max(this.cam.shake, 0.6); this.stop = Math.max(this.stop, 0.06);
    const dx = h.x - sx, dz = h.z - sz, d = Math.hypot(dx, dz) || 1;
    h.kx = dx / d * 7; h.kz = dz / d * 7;
    h.inv = 0.6; h.invFrom = 'hurt'; h.state = 'hurt'; h.stateT = 0; h.combo = 0; h.buf = 0; h.search = null; h.chargeT = 0; h.chargeFull = false;
    h.P.play('Hit_Chest', { loop: false, fade: 0.04 });
    this.audio.sfx('hurt'); this.ui.float('-' + dmg, h.x, 2.1, h.z, 'hurt');
    this.fx.puff(h.x, 1.0, h.z, 4, COL.ink, 2.2, 0.5, 0.7, 0.6);
    this.fx.spray(h.x, 1.1, h.z, dx / d, 0.3, dz / d, 8, COL.blood, 6, 0.3, 0.16, 0.8);
    if (navigator.vibrate) { try { navigator.vibrate(60); } catch (e) { /* 不支持 */ } }
    if (h.hp <= 0) {
      // 第九批：药庐二阶「回春」——每局一次，受致命伤时自动回 35% 气血并短暂无敌
      if (this.meta.bld && this.meta.bld.clinic >= 2 && !this.reviveUsed) {
        this.reviveUsed = true; h.hp = Math.max(1, Math.round(h.maxHp * 0.35)); h.inv = Math.max(h.inv, 1.2); h.invFrom = 'revive';
        // 第十批 A4：回春浮字独立样式 + 略微抬高；同时 ui.float 会把叠在一起的浮字自动往上错开，不再压住这次伤害数字
        this.ui.float(S('t.floatRevive'), h.x, 2.55, h.z, 'heal revive'); this.audio.sfx('pickup');
        this.fx.beam(h.x, 0.2, h.z, 0.8, 3.2, [0.55, 1.0, 0.7], 0.5, 0.4);
      } else { h.hp = 0; this._end(false, 'kill'); }
    }
  }

  // ---------------- 敌人 ----------------
  _alert(e, quiet) {
    if (e.alert || e.dead) return;
    e.alert = true; e.see = 1; e.lostT = 0; e.lastX = this.hero.x; e.lastZ = this.hero.z; e.path = null; e.mark = '!'; e.wait2 = 0;
    if (e.state === 'patrol' || e.state === 'sus' || e.state === 'search') { e.state = 'chase'; e.stateT = 0; }
    // 第八批：被看见 / 被喊醒都会推高警戒值；喊人半径随警戒等级从 9 米放大到 15 米
    const a = this.alarm;
    if (a) {
      if (!quiet) { a.open++; this._alarmAdd(e.kind === 'boss' ? 3.0 : 2.0, e.x, e.z, 'seen'); a.heat = Math.min(9, a.heat + 0.9); }
      else { this._alarmAdd(0.3, e.x, e.z, 'shout'); a.heat = Math.min(9, a.heat + 0.3); }
    }
    if (!quiet) {
      this.ui.float('!', e.x, 2.5 * e.scale, e.z, 'alert'); this.audio.sfx('drum'); this._bark('bark1');
      const sr = 9 + 2 * (a ? a.lv : 0);
      for (const o of this.enemies) if (!o.dead && !o.alert && o !== e && Math.hypot(o.x - e.x, o.z - e.z) < sr) o.shout = 0.45 + Math.random() * 0.35;
    } else e.flankFirst = 1.6 + Math.random() * 0.8;   // 被同伴喊醒的：先从侧翼绕一下再上
    if (e.kind === 'boss') { this.ui.banner(S('t.bannerBoss')); this.audio.music('m_boss'); this.audio.sfx('roar'); }
  }
  _calm(e) {
    e.alert = false; e.see = 0; e.mark = ''; e.state = 'patrol'; e.stateT = 0; e.path = null; e.wait = 0.5; e.lostT = 0; e.hunt = false;
    e.fightT = 0; e.invest = false; e.flankFirst = 0; e.sq = null; e.tok = false; e.flank = e.post = e.guard = null;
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
      const nav = this.world.nav;
      // 第七批：直线可达就不跑 A*（地图放大后一次长距离 A* 要 0.28ms，几十个敌人同时追就是帧预算的大头）；
      //         没警觉的敌人（巡逻 / 去看火光）目标本来就不动，重寻路间隔放长
      e.path = nav.los(e.x, e.z, tx, tz) ? [{ x: tx, z: tz }] : (nav.path(e.x, e.z, tx, tz) || [{ x: tx, z: tz }]);
      e.pi = 0; e.repath = e.alert ? 0.6 + Math.random() * 0.5 : 1.6 + Math.random() * 1.2; e.pgx = tx; e.pgz = tz;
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
    if (e.armorT > 0) e.armorT -= dt;
    // 寨主架势：3 秒没挨打就慢慢回满
    if (e.kind === 'boss' && e.state !== 'stagger') { e.poiseT += dt; if (e.poiseT > 3 && e.poise < e.poiseMax) e.poise = Math.min(e.poiseMax, e.poise + 3 * dt); }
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
        e.see += lerp(3.4, 0.5, d / R) * v * dt * (h.state === 'dash' ? 1.5 : 1) * this.stats.notice * (1 + 0.12 * this.alarm.lv); e.lastX = h.x; e.lastZ = h.z;
        if (e.see > 0.45 && e.state === 'patrol') { e.state = 'sus'; e.stateT = 0; e.mark = '?'; e.wait2 = 0; this.audio.sfx('glint'); }
      } else e.see = Math.max(0, e.see - dt * 0.4);
      if (e.see >= 1) this._alert(e);
      if (e.shout > 0) { e.shout -= dt; if (e.shout <= 0) this._alert(e, true); }
      // 「劫」：看见还没被发现的尸首就拉警报（每具尸首只触发一次）
      if (this.diff.corpse && live) {
        e.scanT -= dt;
        if (e.scanT <= 0) {
          e.scanT = 0.5;
          for (const o of this.enemies) {
            if (!o.dead || !o.corpse || o.foundCorpse) continue;
            const dd = Math.hypot(o.x - e.x, o.z - e.z);
            if (dd > R * 0.8 || (dd > 2 && Math.abs(angDiff(e.yaw, Math.atan2(o.x - e.x, o.z - e.z))) > 1.2) || !this.world.sightClear(e.x, e.z, o.x, o.z)) continue;
            o.foundCorpse = true; this._alarm(e, o); break;
          }
        }
      }
    } else {
      e.fightT += dt; if (e.flankFirst > 0) e.flankFirst -= dt;
      if (vis) { e.lostT = 0; e.lastX = h.x; e.lastZ = h.z; } else e.lostT += dt;
      if (e.hunt) { e.huntT -= dt; if (e.huntT <= 0) { e.huntT = 1.2; e.lastX = h.x; e.lastZ = h.z; } }
      if (e.state === 'chase' && e.lostT > 4.5 && !e.hunt) { e.state = 'search'; e.stateT = 0; e.mark = '?'; e.wait2 = 0; e.path = null; }
      // 寨主脱战：主角在寨外待满 2.5 秒就回位（挨打会清零计时；破绽期间不回位，免得把「破」抹掉）
      if (e.kind === 'boss' && h.z > -9.5 && e.state !== 'stagger') { e.leash += dt; if (e.leash > 2.5) this._calm(e); } else e.leash = 0;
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
        else if (dd > 1.6) this._goto(e, e.lastX, e.lastZ, C.walk * (e.invest ? 2 : 1.5), dt);
        else { face = false; e.yaw += Math.sin(this.time * 1.7 + e.seed) * 1.2 * dt; }
        if (e.invest) { if (e.stateT > 14) this._calm(e); break; }   // 被起火 / 尸首引开的：到地方看一阵再回岗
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
        const kind = e.kind, D = this.diff;
        // 远程齐射错开：同队有人刚起手，其余的要等 D.volley 秒（一个人时不拦第一箭）
        const ready = (e.cd <= 0 || e.forceAtk) && (e.forceAtk || !e.sq || this.time - e.sq.lastVolley >= D.volley);
        const vol = () => { if (e.sq) { e.sq.lastVolley = this.time; for (const p of e.sq.m) p.volleyT = this.time; } };
        const toPost = () => e.post && e.cd > 0.5 && Math.hypot(e.post.x - e.x, e.post.z - e.z) > 1.2;
        if (kind === 'bandit') {
          // 进攻令牌：同一队里最多 D.tokens 个近战能正面出手；没令牌的先去包围位，等主角背过身再偷袭
          // back = 主角的朝向正好背对这个敌人（朝向与「敌人 → 主角」同向，夹角小于约 78°）
          const back = Math.cos(angDiff(h.yaw, toYaw)) > 0.2, may = e.forceAtk || back || !e.sq || (e.tok && !(e.flankFirst > 0));
          if (vis && d < 2.8 && may && (e.cd <= 0 || e.forceAtk)) {
            const A = K.atk; e.state = 'wind'; e.stateT = 0; e.T = (A.hit - A.start) / A.speed; e.rec = (A.end - A.hit) / A.speed; e.hitDone = false; e.forceAtk = false; e.hitN = 0;
            P.play(A.clip, { start: A.start, speed: A.speed, loop: false, fade: 0.1, restart: true });
            e.warn = this.fx.warnArc(e.x, e.z, e.yaw, 3.1, e.T);
            this._tip('armor', S('t.tipArmor'));
            break;
          }
          if (vis && d < 2.1 && may) break;
          if (!may && e.flank) { if (Math.hypot(e.flank.x - e.x, e.flank.z - e.z) > 0.8) this._goto(e, e.flank.x, e.flank.z, C.speed * 0.92, dt); break; }
          this._goto(e, e.lastX, e.lastZ, C.speed, dt);
        } else if (kind === 'shield') {
          if (vis && d < 6.2 && (d > 2.0 || e.forceAtk) && (e.cd <= 0 || e.forceAtk)) {
            e.state = 'bashW'; e.stateT = 0; e.T = 0.62; e.hitDone = false; e.forceAtk = false; e.hitN = 0;
            P.play('Shield_Dash_RM', { start: 0, speed: 0.3, loop: false, fade: 0.1, restart: true });
            e.warn = this.fx.warnBox(e.x, e.z, e.yaw, 2.0, 6.4, e.T);
            this._tip('armor', S('t.tipArmor'));
            break;
          }
          // 掩护：有弓手队友时站到它前面；主角没逼近就不离开
          if (e.guard && d > 5.5 && Math.hypot(e.guard.x - e.x, e.guard.z - e.z) > 0.9) { this._goto(e, e.guard.x, e.guard.z, C.speed, dt); break; }
          if (d > 2.3) this._goto(e, e.lastX, e.lastZ, C.speed, dt);
        } else if (kind === 'archer') {
          if (vis && d < 13 && ready) {
            e.state = 'aim'; e.stateT = 0; e.T = 0.85; e.hitDone = false; e.forceAtk = false; e.hitN = 0; vol();
            P.over('Pistol_Aim_Neutral', { loop: true, fade: 0.18 }); this.audio.sfx('draw'); this._bark('bark2');
            e.warn = this.fx.warnBox(e.x, e.z, e.yaw, 0.45, Math.min(16, d + 1.5), e.T, [1.0, 0.55, 0.2]);
            break;
          }
          if (toPost()) this._goto(e, e.post.x, e.post.z, C.speed * 0.9, dt);   // 站到近战队友身后再放箭
          else if (!vis || d > 11.5) this._goto(e, e.lastX, e.lastZ, C.speed, dt);
          else if (d < 5 && this.world.nav.walk(e.x - ux * 1.3, e.z - uz * 1.3)) { e.mx = -ux; e.mz = -uz; e.ms = C.speed * 0.8; }
        } else if (kind === 'gunner') {
          if (vis && d < 13.5 && (d > 3.2 || e.forceAtk) && ready) {
            const A = K.atk; e.state = 'throwW'; e.stateT = 0; e.T = (A.hit - A.start) / A.speed; e.rec = (A.end - A.hit) / A.speed + 0.25; e.hitDone = false; e.forceAtk = false; e.hitN = 0; vol();
            P.play(A.clip, { start: A.start, speed: A.speed, loop: false, fade: 0.1, restart: true });
            let px = h.x + h.vx * D.potLead - e.x, pz = h.z + h.vz * D.potLead - e.z; const pl = Math.hypot(px, pz);
            if (pl > 13) { px *= 13 / pl; pz *= 13 / pl; }
            e.jx = e.x + px; e.jz = e.z + pz;
            if (!this.world.nav.walk(e.jx, e.jz)) { e.jx = h.x; e.jz = h.z; }
            e.warn = this.fx.warnCircle(e.jx, e.jz, 2.6, e.T + 0.55);
            break;
          }
          if (toPost()) this._goto(e, e.post.x, e.post.z, C.speed * 0.9, dt);
          else if (!vis || d > 12) this._goto(e, e.lastX, e.lastZ, C.speed, dt);
          else if (d < 4 && this.world.nav.walk(e.x - ux * 1.3, e.z - uz * 1.3)) { e.mx = -ux; e.mz = -uz; e.ms = C.speed * 0.8; }
        } else {
          const want = e.hp < e.maxHp * 0.34 ? 3 : e.hp < e.maxHp * 0.66 ? 2 : 1;
          if (e.phase < want) { this._bossPhase(e, want); break; }
          if (e.cd <= 0 && vis) { this._bossAtk(e, d, h); break; }
          if (d > 3.4) this._goto(e, e.lastX, e.lastZ, C.speed * (1 + 0.12 * (e.phase - 1)), dt);
        }
        break;
      }
      case 'fetch': {
        // 搬救兵：往寨门里跑；进了门（或跑太久）就喊来两个，自己回头接着打
        const dd = this._goto(e, 0, -14.2, C.speed * 1.05, dt);
        if (dd < 2 || e.stateT > 8) { this._reinforce({ from: 'fetch', n: 2, at: { x: 0, z: -14.2 } }); e.state = 'chase'; e.stateT = 0; e.path = null; e.lastX = h.x; e.lastZ = h.z; }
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
          else this._dodged((x, z) => { const qx = x - e.x, qz = z - e.z, a = qx * Math.sin(e.yaw) + qz * Math.cos(e.yaw), p = qx * Math.cos(e.yaw) - qz * Math.sin(e.yaw); return a > -0.9 && a < 1.5 && Math.abs(p) < 1.15; });
        }
        if (e.stateT * sp >= 6.2 || !this.world.nav.walk(e.x + Math.sin(e.yaw) * 0.9, e.z + Math.cos(e.yaw) * 0.9)) { e.state = 'rest'; e.stateT = 0; e.restT = 1.0; }
        break;
      }
      case 'rest': { face = false; if (e.stateT >= e.restT) { e.state = 'chase'; e.stateT = 0; e.cd = rnd(1.0, 1.9); } break; }
      case 'aim': {
        face = e.stateT < e.T - 0.22;
        // 预判：「劫」的弓手瞄你将要到的地方，「探」的弓手总瞄你身后，「闯」不预判
        if (face && this.diff.lead) { const L = this.diff.lead * (e.T - e.stateT + d / 26); mdx = dx + h.vx * L; mdz = dz + h.vz * L; }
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
          if (e.phase >= 2 && e.chain < e.phase - 1) {
            e.chain++; e.stateT = 0; e.T = e.phase >= 3 ? 0.4 : 0.46; P.play('Sword_Regular_A', { start: 0, speed: 0.75, loop: false, fade: 0.1, restart: true });
            e.warn = this.fx.warnArc(e.x, e.z, e.yaw, 4.8, e.T);
          } else { e.state = 'rest'; e.stateT = 0; e.restT = e.phase >= 3 ? 0.6 : e.phase >= 2 ? 0.75 : 1.05; P.play('Sword_Regular_A_Rec', { loop: false, fade: 0.1 }); }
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
          else this._dodged((x, z) => Math.hypot(x - e.x, z - e.z) < 3.9);
          P.play('NinjaJump_Land', { start: 0.08, speed: 1.2, loop: false, fade: 0.05 });
          e.state = 'rest'; e.stateT = 0; e.restT = e.phase >= 3 ? 0.65 : e.phase >= 2 ? 0.8 : 1.15;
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
          else this._dodged((x, z) => { const qx = x - e.x, qz = z - e.z, a = qx * fx + qz * fz, p = qx * fz - qz * fx; return a > 0 && a < 12.5 && Math.abs(p) < 1.3; });
          e.state = 'rest'; e.stateT = 0; e.restT = e.phase >= 3 ? 0.5 : e.phase >= 2 ? 0.6 : 0.85;
        }
        break;
      }
      case 'roar': { face = false; if (e.stateT >= 0.9) { e.state = 'chase'; e.stateT = 0; e.cd = 0.4; } break; }
      case 'stagger': {   // 架势崩溃：站着挨打 1.7 秒，头上顶着「破」
        face = false;
        if (e.stateT >= BOSS_STAGGER_T) { e.state = 'chase'; e.stateT = 0; e.mark = '!'; e.cd = 0.5; }
        break;
      }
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
    if (st === 'patrol' || st === 'sus' || st === 'search' || st === 'chase' || st === 'rest' || st === 'fetch') this._loco(e, mv, e.alert ? 1 : 0.8);
    this.world.pushOut(e, e.r);
    this._sync(e, dt, rdt);
  }
  // ---------------- 协同：战术黑板 ----------------
  /* 每 0.15 秒重算一次。不改状态机，只往每个敌人身上写几个「打算」：
       tok   进攻令牌：同一队里只有离主角最近的 D.tokens 个刀客能正面出手，其余的去包围位
       flank 包围位：主角背后那一圈上、左右交替加宽的角度
       post  远程站位：站到近战队友身后（主角 → 近战重心方向 9 米处）
       guard 盾卫掩护位：站到离主角最近的远程队友身前
     另有两件全队的事：远程齐射要错开 D.volley 秒；打满 D.fetch 秒还没拿下，就派一个人回寨门搬救兵 */
  _tactics(dt) {
    this.tacT -= dt; if (this.tacT > 0) return; this.tacT = 0.15;
    const act = [];
    for (const e of this.enemies) if (!e.dead && e.alert && e.kind !== 'boss') act.push(e);
    // 聚类：12 米内两两相连的算一队（单链）
    const par = act.map((_, i) => i), find = (i) => { while (par[i] !== i) { par[i] = par[par[i]]; i = par[i]; } return i; };
    for (let i = 0; i < act.length; i++) for (let j = i + 1; j < act.length; j++) if (Math.hypot(act[i].x - act[j].x, act[i].z - act[j].z) < 12) par[find(i)] = find(j);
    const sqs = new Map();
    for (let i = 0; i < act.length; i++) { const r = find(i); if (!sqs.has(r)) sqs.set(r, []); sqs.get(r).push(act[i]); }
    for (const m of sqs.values()) this._squad(m);
    for (const e of this.enemies) if (e.dead || !e.alert || e.kind === 'boss') { e.sq = null; e.tok = false; e.flank = e.post = e.guard = null; }
  }
  _squad(m) {
    const h = this.hero, D = this.diff, nav = this.world.nav, s = { m, lastVolley: -9, fightT: 0 };
    const melee = [], ranged = [], front = [];
    for (const e of m) {
      e.sq = s; if (e.volleyT > s.lastVolley) s.lastVolley = e.volleyT; if (e.fightT > s.fightT) s.fightT = e.fightT;
      if (e.kind === 'archer' || e.kind === 'gunner') ranged.push(e); else { melee.push(e); if (e.kind === 'bandit') front.push(e); }
    }
    const dist = (e) => Math.hypot(e.x - h.x, e.z - h.z);
    // 进攻令牌
    front.sort((a, b) => dist(a) - dist(b));
    front.forEach((e, i) => { e.tok = i < D.tokens; });
    // 包围位：主角背后那一圈，左右交替、越排越开
    let k = 0;
    for (const e of front) {
      if (e.tok) { e.flank = null; continue; }
      const side = (k & 1) ? 1 : -1, a = h.yaw + Math.PI + side * Math.min(2.3, 0.45 + 0.4 * ((k >> 1) + 1)), nc = nav.near(h.x + Math.sin(a) * 4.4, h.z + Math.cos(a) * 4.4); k++;
      e.flank = nc >= 0 ? nav.center(nc) : null;
    }
    // 远程站位：一排人错开 1.8 米；那里走不了、或被墙挡住视线就不给
    let cx = 0, cz = 0; const src = melee.length ? melee : ranged;
    for (const e of src) { cx += e.x; cz += e.z; } cx /= src.length; cz /= src.length;
    let ux = cx - h.x, uz = cz - h.z; const ul = Math.hypot(ux, uz) || 1; ux /= ul; uz /= ul;
    ranged.forEach((e, i) => {
      const off = (i - (ranged.length - 1) / 2) * 1.8, px = h.x + ux * 9 - uz * off, pz = h.z + uz * 9 + ux * off;
      e.post = nav.walk(px, pz) && this.world.sightClear(px, pz, h.x, h.z) ? { x: px, z: pz } : null;
    });
    // 盾卫掩护：站到离主角最近的那个远程队友身前
    for (const e of melee) {
      if (e.kind !== 'shield') continue;
      let best = null, bd = 1e9;
      for (const r of ranged) { const d = dist(r); if (d < bd) { bd = d; best = r; } }
      if (best && bd > 3.5) { const qx = h.x - best.x, qz = h.z - best.z, ql = Math.hypot(qx, qz) || 1; e.guard = { x: best.x + qx / ql * 2.4, z: best.z + qz / ql * 2.4 }; e.mark = '护'; }
      else { e.guard = null; e.mark = '!'; }
    }
    // 搬救兵
    if (D.fetch > 0 && this.state === 'raid' && m.length >= 2 && s.fightT > D.fetch && this.fetches < 2 && !m.some((e) => e.fetched)) {
      let far = null, fd = -1;
      for (const e of front) { const d = dist(e); if (d > fd && e.state === 'chase') { fd = d; far = e; } }
      if (far) { far.fetched = true; far.tok = false; far.flank = null; far.state = 'fetch'; far.stateT = 0; far.path = null; this.fetches++; this.ui.float(S('t.floatFetch'), far.x, 2.5 * far.scale, far.z, 'alert'); this._bark('bark4'); }
    }
  }
  /* 随机事件：雷击起火。附近的敌人过去看，岗位就空了（烧 24 秒） */
  _startFire() {
    const F = this.fire, w = this.world;
    F.on = true; F.done = true; F.left = 24; w.fire.on = true; w.fire.x = F.x; w.fire.z = F.z;
    this.gfx.flash = 1; this.thunderSfx = 0.3; this.cam.shake = Math.max(this.cam.shake, 0.5);
    this.fx.shock(F.x, F.z, 0.6, 6, 0.5, [1.0, 0.6, 0.25]); this.fx.burst(F.x, 0.4, F.z, 26, COL.fire, 8, 0.6, 0.3); this.fx.flash(F.x, 1.6, F.z, 0xff8030, 26, 16, 0.4);
    this.ui.banner(S('t.bannerFire')); this.ui.hint(S('t.tipFire'), 4.5);
    for (const e of this.enemies) if (!e.dead && !e.alert && Math.hypot(e.x - F.x, e.z - F.z) < 22) { e.state = 'sus'; e.stateT = 0; e.invest = true; e.lastX = F.x; e.lastZ = F.z; e.mark = '?'; e.wait2 = 0; e.path = null; }
  }
  /* 「劫」：有人看见了还没被发现的尸首 —— 拉警报：发现者过去看，25 米内没警觉的都被喊醒 */
  _alarm(e, o) {
    this.ui.banner(S('t.bannerCorpse')); this.audio.sfx('drum'); this._bark('bark4');
    if (!e.alert) { e.state = 'sus'; e.stateT = 0; e.invest = true; e.lastX = o.x; e.lastZ = o.z; e.mark = '?'; e.wait2 = 0; e.path = null; }
    for (const k of this.enemies) if (!k.dead && !k.alert && k !== e && Math.hypot(k.x - e.x, k.z - e.z) < 25) k.shout = 0.45 + Math.random() * 0.35;
    this._tip('corpse', S('t.tipCorpse'));
  }
  _tip(id, text) { if (this.tips[id]) return; this.tips[id] = true; this.ui.hint(text, 3.5); }
  _bossAtk(e, d, h) {
    const r = Math.random(), p2 = e.phase >= 2, p3 = e.phase >= 3, P = e.P;
    this._tip('armor', S('t.tipArmor'));
    this.audio.sfx('bossWind');
    if (d < 5 && r < 0.75) {
      e.state = 'sweepW'; e.stateT = 0; e.T = p3 ? 0.5 : p2 ? 0.58 : 0.76; e.hitDone = false; e.chain = 0;
      P.play('Sword_Regular_A', { start: 0, speed: 0.43 / e.T * 0.8, loop: false, fade: 0.12, restart: true });
      e.warn = this.fx.warnArc(e.x, e.z, e.yaw, 4.8, e.T);
    } else if (d < 10 && r < 0.86 && h.z < FORT_Z + 0.6) {
      // 跳砸只在主角已经进寨时用，落点夹在寨墙以内（修 A17：原来 z 被硬钳在 -13.4，主角站在荒村时这一招必空）
      e.state = 'slamW'; e.stateT = 0; e.T = p3 ? 0.72 : p2 ? 0.8 : 0.95; e.hitDone = false;
      e.jx = clamp(h.x + h.vx * 0.3, -19, 19); e.jz = clamp(h.z + h.vz * 0.3, -33.0, FORT_Z - 0.8);
      const nc = this.world.nav.near(e.jx, e.jz); if (nc >= 0) { const c = this.world.nav.center(nc); e.jx = c.x; e.jz = c.z; }
      if (e.jz > FORT_Z - 0.8) e.jz = FORT_Z - 0.8;   // 寻路校正后仍要留在寨墙以内（寨门格中心在墙外半米，会把落点拖到墙外）
      P.play('NinjaJump_Start', { start: 0.25, speed: 0.37 / e.T, loop: false, fade: 0.12, restart: true });
      e.warn = this.fx.warnCircle(e.jx, e.jz, 3.9, e.T + 0.5);
    } else {
      e.state = 'palmW'; e.stateT = 0; e.T = p3 ? 0.54 : p2 ? 0.62 : 0.8; e.hitDone = false;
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
    this.ui.float(S('t.floatParry'), this.hero.x, 2.3, this.hero.z, 'deflect'); this._gainQi(QI_GAIN.deflect);
  }
  _shots(dt) {
    for (let i = this.shots.length - 1; i >= 0; i--) {
      const s = this.shots[i];
      s.life -= dt; s.x += s.vx * dt; s.z += s.vz * dt;
      s.mesh.position.set(s.x, 1.3, s.z); s.mesh.rotation.y = s.yaw;
      let gone = s.life <= 0 || !this.world.nav.walk(s.x, s.z);
      if (gone) { this.fx.burst(s.x, 1.3, s.z, 5, COL.spark, 4, 0.22, 0.12); if (!s.mine && this.props.coverAt(s.x, s.z, 0.7)) { this.props.stats.arrowBlocked++; this.props._ev('arrowblock', s.x, s.z); } }
      else if (!s.mine) {
        const h = this.hero;
        if (h.state !== 'dead' && Math.hypot(s.x - h.x, s.z - h.z) < 0.75) {
          if (h.inv > 0) { if (h.invFrom === 'dash' && !h.perfDone) this._perfectDodge(); if (h.state === 'dash') this._deflect(s); }
          else { this._hurtHero(s.dmg, s.x - s.vx, s.z - s.vz); gone = true; }
        } else if (h.state !== 'dead') {
          this._dodged((x, z) => Math.hypot(s.x - x, s.z - z) < 0.9);   // 箭从闪避起点穿过去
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
    else this._dodged((px, pz) => Math.hypot(px - x, pz - z) < 2.6);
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
    if (c.lock && !this.bag.has('key')) { this.ui.hint(S('t.tipKey'), 2); this.audio.sfx('block'); return; }
    h.state = 'search'; h.stateT = 0; h.search = { c, t: 0, dur: CONT[c.kind].t * this.stats.searchK };
    h.yaw = Math.atan2(c.x - h.x, c.z - h.z); h.P.play('Crouch_Idle_Loop', { fade: 0.15 }); this.audio.sfx('click');
  }
  _openContainer(c) {
    const h = this.hero;
    if (c.lock) { c.lock = false; this.bag.take('key'); this.ui.float(S('t.floatKeyUsed'), c.x, 2.2, c.z, 'ready'); }
    if (!c.loot.length && !c.left.length) c.loot = rollLoot(c.kind, this.diff.loot, ZONE_K[zoneOf(c.z)]);
    // 贪心：每处容器有 20% 机会多摸一件（每处只判一次，免得行囊满了反复翻刷出无穷财货）
    if (this.stats.greedy > 0 && !c.greedy) { c.greedy = true; if (Math.random() < this.stats.greedy) { const x = rollLoot(c.kind, 1, ZONE_K[zoneOf(c.z)])[0]; c.loot.push(x); this.ui.float(S('t.floatGreedy'), c.x, 2.7, c.z, 'loot r' + ITEMS[x].r); } }
    const got = [], full = [];
    for (const id of c.loot.concat(c.left)) { if (this.bag.add(id)) { got.push(id); this.stat.value += ITEMS[id].v; this.got.push(id); } else full.push(id); }
    // 第六批：木箱 / 兵器架 / 宝箱里可能摸到一枚火折子（每处只判一次）
    if (!c.isCorpse && !c.flintRolled && (c.kind === 'crate' || c.kind === 'rack' || c.kind === 'chest')) {
      c.flintRolled = true;
      if (Math.random() < 0.3) { this.hero.flint++; this.props.stats.flintFound++; this.ui.float(S('t.floatFlint'), c.x, 2.9, c.z, 'loot r1'); }
    }
    c.loot = []; c.left = full; c.done = !full.length;
    if (!c.isCorpse && c.done && !c.smashed) this.world.openContainer(c);   // 还有货没拿走时不能换成「已搜空」的样子；砸烂 / 烧掉的箱子保持碎木样子
    got.forEach((id, i) => this.ui.float('+ ' + itN(id, ITEMS[id]), c.x, 1.5 + i * 0.42, c.z, 'loot r' + ITEMS[id].r));
    if (full.length) { this.ui.banner(S('t.bannerBagFull')); this.ui.float(SF('t.floatBagFull', null, full.length), c.x, 2.0 + got.length * 0.42, c.z, 'loot r0'); this.audio.sfx('block'); } else this.audio.sfx('pickup');
    if (got.length && !c.counted) { c.counted = true; this.stat.looted++; }   // 一处只记一次：行囊满了反复翻不会把「搜刮处数」刷上去
    this.ui.bagDirty = true; this.fx.beam(c.x, 0.2, c.z, 0.9, 3.2, [1.0, 0.85, 0.5], 0.5, 0.4);
    h.calm = Math.min(h.calm, 3);
  }
  healCount() { let n = 0; for (const it of this.bag.items) { const d = ITEMS[it.id]; if (d.c === 'use' && d.use !== 'haste') n++; } return n; }
  quickHeal() {
    const h = this.hero;
    if (this.state !== 'raid' || h.state === 'dead') return false;
    if (h.hp >= h.maxHp) { this.ui.hint(S('t.hpFull'), 1.2); return false; }
    const need = h.maxHp - h.hp; let best = -1, bs = 1e9;
    this.bag.items.forEach((it, i) => {
      const d = ITEMS[it.id]; if (d.c !== 'use' || d.use === 'haste') return;
      const amt = d.use === 'full' ? 999 : d.amt, score = (amt >= need ? amt : 1000 + amt) + d.v * 0.01;
      if (score < bs) { bs = score; best = i; }
    });
    if (best < 0) { this.ui.hint(S('t.noHeal'), 1.2); this.audio.sfx('block'); return false; }
    return this.raidUse(best);
  }
  raidUse(i) {
    const h = this.hero, it = this.bag.items[i]; if (!it) return false;
    const d = ITEMS[it.id]; if (d.c !== 'use' || h.state === 'dead') return false;
    if (d.use === 'heal') { h.hp = Math.min(h.maxHp, h.hp + d.amt); this.ui.float('+' + d.amt, h.x, 2.2, h.z, 'heal'); }
    else if (d.use === 'full') { h.hp = h.maxHp; this.ui.float(S('t.floatHpFull'), h.x, 2.2, h.z, 'heal'); }
    else if (d.use === 'haste') { h.haste = d.amt; this.ui.float(S('t.floatFocus'), h.x, 2.2, h.z, 'ready'); }
    this.bag.removeAt(i);
    h.P.over('Consume', { loop: false, fade: 0.12, restart: true }); h.overT = 1.0;
    this.audio.sfx('pickup'); this.ui.bagDirty = true;
    return true;
  }
  raidDrop(i) {
    const it = this.bag.items[i]; if (!it) return false;
    this.bag.removeAt(i); this.ui.hint('丢弃 ' + itN(it.id, ITEMS[it.id]), 1.2); this.audio.sfx('click'); this.ui.bagDirty = true;
    return true;
  }
  raidEquip(i) {
    const m = this.meta, it = this.bag.items[i]; if (!it) return false;
    const d = ITEMS[it.id]; if (d.c !== 'weapon' && d.c !== 'armor' && d.c !== 'charm') return false;
    if (d.c === 'charm') {
      if (m.equip.charm[0] && m.equip.charm[1]) { this.ui.hint(S('t.tipCharmFull'), 1.5); this.audio.sfx('block'); return false; }
      this.bag.removeAt(i); m.equip.charm[m.equip.charm[0] ? 1 : 0] = it.id;
    } else {
      const old = m.equip[d.c], snap = this.bag.items.slice();
      this.bag.removeAt(i);
      // 换下来的旧装备要放回行囊：放不下就整步还原并说明原因（原来会让旧装备凭空消失）
      if (old && !this.bag.add(old)) {
        this.bag.items = snap; this.ui.hint(S('t.tipNoSpace'), 1.8); this.audio.sfx('block'); return false;
      }
      m.equip[d.c] = it.id;
    }
    this.stats = statsOf(m); const h = this.hero, oldMax = h.maxHp; h.maxHp = this.stats.maxHp; if (h.maxHp > oldMax) h.hp += h.maxHp - oldMax; h.hp = Math.min(h.hp, h.maxHp);
    // 局内换装只改内存，不落盘：刷新页面装备就回到开局时的样子，撤离 / 身死结算时由 _end 统一写档
    this.audio.sfx('sheath'); this.ui.bagDirty = true;
    return true;
  }

  /* 行囊满了：拿行囊里的第 i 件换容器里剩下的第 j 件。腾出的位置放不下就整步还原并说明原因 */
  raidSwap(i, j) {
    const c = this.near, it = this.bag.items[i];
    if (this.state !== 'raid' || !c || c.done || !it || !c.left[j]) return false;
    const snap = this.bag.items.slice(), old = it.id, id = c.left[j], dv = ITEMS[id].v - ITEMS[old].v;
    this.bag.removeAt(i);
    if (!this.bag.add(id)) { this.bag.items = snap; this.ui.hint(SF('t.tipEquipSpace', null, itN(id, ITEMS[id]), ITEMS[id].w || 1, ITEMS[id].h || 1), 2.2); this.audio.sfx('block'); return false; }
    c.left.splice(j, 1, old);
    this.stat.value += dv; const k = this.got.lastIndexOf(old); if (k >= 0) this.got[k] = id;   // 估值与清单跟着换
    c.done = !c.left.length; if (!c.isCorpse && c.done) this.world.openContainer(c);
    this.ui.hint(SF('t.tipSwap', null, itN(old, ITEMS[old]), itN(id, ITEMS[id])), 1.8); this.audio.sfx('pickup'); this.ui.bagDirty = true;
    return true;
  }

  // ---------------- 第八批：两套结算（潜行 / 强攻） ----------------
  /* 行囊里财货的估值（只算 c==='val'；爆破/烧掉的货不在行囊里，不算）。也用来算导演的「携赃」分。 */
  _bagVal() { let v = 0; for (const it of this.bag.items) { const d = ITEMS[it.id]; if (d && d.c === 'val') v += d.v; } return v; }
  /* 潜行：整局没被看见（open=0）且警戒没到Ⅱ；强攻：被看见 ≥2 次 / 警戒到Ⅱ / 被看见后杀了不少；其余见机行事。
     潜行 → 财货全价 + 潜行红利 15% 直接入账；强攻 → 撤离时被追兵截走约 30% 财货估值 + 少量杀敌缴获入账。 */
  _settleRoute(m) {
    const a = this.alarm, res = { route: 'mixed', title: '见机行事', bonus: 0, bounty: 0, seized: [], seizedV: 0, cargoV: 0 };
    const vals = [];
    for (const it of this.bag.items) { const d = ITEMS[it.id]; if (d && d.c === 'val') { vals.push({ it, id: it.id, v: d.v }); res.cargoV += d.v; } }
    const stealth = a.open === 0 && a.maxLv <= 1;
    const assault = !stealth && (a.open >= 2 || a.maxLv >= 2 || (a.open >= 1 && this.stat.kills >= 3));
    if (stealth) {
      res.route = 'stealth'; res.title = '夜行无声';
      res.bonus = Math.round(res.cargoV * 0.15);
      if (res.bonus) m.silver += res.bonus;
    } else if (assault) {
      res.route = 'assault'; res.title = '血路杀出';
      const need = Math.round(res.cargoV * 0.30);
      vals.sort((p, q) => q.v - p.v || q.it.y - p.it.y || q.it.x - p.it.x);
      for (const q of vals) {
        if (res.seizedV >= need) break;
        const i = this.bag.items.indexOf(q.it); if (i < 0) continue;
        this.bag.items.splice(i, 1); res.seized.push(q.id); res.seizedV += q.v;
      }
      res.bounty = Math.min(150, this.stat.kills * 6);
      if (res.bounty) m.silver += res.bounty;
    }
    return res;
  }

  // ---------------- 第八批：递进警戒（被看见要付账） ----------------
  _alarmAdd(v, x, z, why) {
    const a = this.alarm; if (!a) return;
    a.x = Math.min(24, a.x + v); a.lastT = this.raidT;
    if (x !== undefined && x !== null) { a.lastX = x; a.lastZ = z; }
    this._alarmLevel(why);
  }
  _alarmLevel(why) {
    const a = this.alarm; if (!a) return;
    let nl = a.x >= ALARM_LV[3] ? 3 : a.x >= ALARM_LV[2] ? 2 : a.x >= ALARM_LV[1] ? 1 : 0;
    if (nl < a.lv && a.x >= ALARM_LV[a.lv] * ALARM_DROP[a.lv]) nl = a.lv;   // 回落迟滞
    if (nl === a.lv) return;
    const old = a.lv; a.lv = nl;
    if (nl > old) {
      a.invT = Math.max(2.5, 4.5 - nl * 0.5);
      if (nl > a.maxLv) a.maxLv = nl;
      if (this.state === 'raid' && this.hero) this.ui.float(S('t.alarm') + S('alarm.' + nl, ALARM_NAME[nl]), this.hero.x, 2.7, this.hero.z, 'alert');
      if (nl >= 2) this.audio.sfx('drum');
      this._tip('alarm', S('t.tipAlarm'));
    }
  }
  _watchLure(why, n, x, z) {
    if (!n || this.state !== 'raid' || !this.alarm) return;
    const a = this.alarm;
    if (why === 'lure' || why === 'beacon') { a.heat = Math.min(9, a.heat + 0.25 * Math.min(n, 2)); if (why === 'lure') this._alarmAdd(0.06, x, z, 'lure'); }
    else if (why === 'noise') { this._alarmAdd(0.05 * Math.min(n, 3), x, z, 'noise'); a.heat = Math.min(9, a.heat + 0.15 * Math.min(n, 2)); }
    else a.heat = Math.min(9, a.heat + 0.06 * Math.min(n, 2));   // 脚步 / 斩击真引动了人才加一点点热度
  }
  _watchEvent(type, x, z) {
    if (this.state !== 'raid' || !this.alarm) return;
    const a = this.alarm;
    if (type === 'fire') { a.fires++; this._alarmAdd(0.9, x, z, 'fire'); a.heat = Math.min(9, a.heat + 0.9); }
    else if (type === 'beacon') { a.fires++; this._alarmAdd(1.5, x, z, 'beacon'); a.heat = Math.min(9, a.heat + 1.4); }
    else if (type === 'smash') { this._alarmAdd(0.25, x, z, 'smash'); a.heat = Math.min(9, a.heat + 0.3); }
    else if (type === 'fell' || type === 'topple') { this._alarmAdd(0.2, x, z, type); a.heat = Math.min(9, a.heat + 0.25); }
    else if (type === 'push') { this._alarmAdd(0.1, x, z, 'push'); a.heat = Math.min(9, a.heat + 0.15); }
  }
  _alarmInvestigate() {
    const a = this.alarm; if (!a || a.lv <= 0) return 0;
    const R = 20 + 3 * a.lv, maxN = a.lv + 1; let n = 0;
    for (const e of this.enemies) {
      if (n >= maxN) break;
      if (e.dead || e.alert || e.kind === 'boss') continue;
      if (e.state === 'sus' && e.invest) continue;
      if (Math.hypot(e.x - a.lastX, e.z - a.lastZ) > R) continue;
      e.state = 'sus'; e.stateT = 0; e.invest = true; e.lastX = a.lastX; e.lastZ = a.lastZ; e.mark = '?'; e.wait2 = 0; e.path = null; n++;
    }
    a.invN += n; return n;
  }
  _watchTick(dt) {
    const a = this.alarm; if (!a) return;
    a.heat = Math.max(0, a.heat - dt * 0.11);   // 热度是「最近行为」：打完 / 闹完停下来，几十秒就退下去
    let anyAlert = false;
    for (const e of this.enemies) if (!e.dead && e.alert) { anyAlert = true; break; }
    if (!anyAlert && a.x > 0 && this.raidT - a.lastT > 10) { a.x = Math.max(0, a.x - dt * 0.18); this._alarmLevel('cool'); }
    else if (a.x > 0 && this.raidT - a.lastT > 6) { a.x = Math.max(0, a.x - dt * 0.05); this._alarmLevel('cool'); }
    if (a.lv > 0) {
      a.invT -= dt;
      // 查岗 / 搜捕：升级当下马上派一队；之后只在「眼下没有正在追你的人」时才隔一阵再派人来（正在被追时已经够热闹了，不叠人）
      if (a.invT <= 0 && !anyAlert) { a.invT = Math.max(7, 13 - a.lv * 2); this._alarmInvestigate(); }
    } else a.invT = 0;
    if (a.lv >= 3 && a.hunts < 2) {
      a.huntT -= dt;
      if (a.huntT <= 0) { a.huntT = 15; const made = this._spawnHunt(['bandit', 'bandit'], 'hunt'); if (made.length) a.hunts++; }
    }
    this._directorTick(dt);
  }

  // ---------------- 第八批：压力导演（携赃引追） ----------------
  _pressure() { const a = this.alarm; return this._bagVal() / 500 + (a ? a.heat * 0.2 + a.lv * 0.45 : 0); }
  _huntSpots(n) {
    const h = this.hero, LIM = WALK - 2.4, cands = [];
    const inB = (x, z) => Math.abs(x) <= LIM && Math.abs(z) <= LIM && this.world.nav.walk(x, z);
    const push = (x, z) => { if (cands.length >= n || cands.some((c) => Math.hypot(c.x - x, c.z - z) < 2.2)) return; cands.push({ x, z }); };
    // 1) 首选 15–23 米外、视线被挡住的暗处（看不到是从哪来的）
    for (let i = 0; i < 180 && cands.length < n; i++) {
      const a = Math.random() * TAU, r = rnd(15, 23), x = h.x + Math.sin(a) * r, z = h.z + Math.cos(a) * r;
      if (inB(x, z) && Math.hypot(x - h.x, z - h.z) > 13 && !this.world.sightClear(x, z, h.x, h.z)) push(x, z);
    }
    // 2) 空地 / 视野开阔时退一步：18–30 米内任意可走点（仍然要跑几秒才到，不会贴脸刷）
    for (let i = 0; i < 120 && cands.length < n; i++) {
      const a = Math.random() * TAU, r = rnd(18, 30), x = h.x + Math.sin(a) * r, z = h.z + Math.cos(a) * r;
      if (inB(x, z) && Math.hypot(x - h.x, z - h.z) > 16) push(x, z);
    }
    // 3) 兜底：全图 >18 米的可走点
    for (let i = 0; i < 120 && cands.length < n; i++) {
      const x = -LIM + Math.random() * LIM * 2, z = -LIM + Math.random() * LIM * 2;
      if (inB(x, z) && Math.hypot(x - h.x, z - h.z) > 18) push(x, z);
    }
    return cands;
  }
  /* 从暗处刷一队警觉、直奔主角的追兵（复用 _spawn + 现有 chase，不改 AI 状态机）。
     池子只剩 <2 时不再现建 Actor（换刀客或跳过）—— 对象池长度跨局恒定。 */
  _spawnHunt(kinds, why) {
    const h = this.hero, spots = this._huntSpots(kinds.length), made = [];
    if (!spots.length) return made;
    for (let i = 0; i < spots.length && i < kinds.length; i++) {
      let k = kinds[i];
      if (this.pool[k].length < 2) { if (k !== 'bandit' && this.pool.bandit.length >= 2) k = 'bandit'; else continue; }
      const c = spots[i], e = this._spawn(k, c.x, c.z, [[c.x, c.z]], 0);
      e.hunt = true; e.huntT = 0; e.alert = true; e.state = 'chase'; e.stateT = 0; e.mark = '!'; e.lastX = h.x; e.lastZ = h.z; e.cd = 0.5; e.shout = 0;
      made.push(k);
    }
    if (made.length) {
      this.ui.float(why === 'hunt' ? S('t.floatHunt') : S('t.floatSeize'), h.x, 2.9, h.z, 'alert');
      this.audio.sfx('drum'); this._bark('bark6', 0.85);
    }
    return made;
  }
  _directorTick(dt) {
    const d = this.dir; if (!d || this.state !== 'raid') return;
    const P = this._pressure(); d.pressure = P;
    if (P > d.peak) d.peak = P;
    if (this.raidT < this.exOpenAt) return;
    const tier = P >= DIR_TIER[4] ? 4 : P >= DIR_TIER[3] ? 3 : P >= DIR_TIER[2] ? 2 : P >= DIR_TIER[1] ? 1 : 0;
    if (tier <= 0) return;
    if (d.maxWaves === 0) { d.tier = tier; d.maxWaves = DIR_WAVES[tier]; d.gap = DIR_GAP[tier]; d.nextAt = this.raidT + DIR_DELAY[tier]; }
    else if (tier > d.tier) { d.tier = tier; d.maxWaves = Math.max(d.maxWaves, DIR_WAVES[tier]); d.gap = DIR_GAP[tier]; }
    if (d.wave >= d.maxWaves) return;
    if (this.raidT < d.nextAt) return;
    const comp = DIR_COMP[d.tier][d.wave % DIR_COMP[d.tier].length];
    const made = this._spawnHunt(comp, 'dir');
    d.wave++; d.spawned += made.length;
    d.nextAt = d.wave >= d.maxWaves ? -1 : this.raidT + d.gap;
    d.log.push({ t: +this.raidT.toFixed(1), wave: d.wave, tier: d.tier, pressure: +P.toFixed(2), kinds: made });
    this.ui.banner(d.wave === 1 ? S('t.bannerWave1') : S('t.bannerWave2'));
    this.ui.hint(SF('t.tipWave', null, d.wave, P.toFixed(1)), 3);
    this.audio.sfx('drum');
  }

  // ---------------- 撤离 / 增援 ----------------
  /* 站进撤离点时为什么读不了条（null = 可以读条） */
  _exLock(x) {
    if (x.need) { if (this.meta.bld && this.meta.bld.vault >= 2) return null; return this.bag.has('token') ? null : S('t.exNeedToken'); }
    if (!x.open) return '今夜「' + S('ex.' + x.id, x.n) + '」不开';
    if (this.raidT < this.exOpenAt) return '接应的人还没到 · ' + mmss(this.exOpenAt - this.raidT) + ' 后开';
    return null;
  }
  _extract(dt) {
    const h = this.hero; let cur = null;
    for (const x of this.world.extracts) if (Math.hypot(h.x - x.x, h.z - x.z) < x.r) cur = x;
    this.ex = cur;
    if (this.exHit > 0) this.exHit = Math.max(0, this.exHit - dt);
    if (!cur || this.state !== 'raid' || h.state === 'dead') { this.exT = Math.max(0, this.exT - dt * 2); this.exHot = false; this._exHint = ''; return; }
    const lock = this._exLock(cur);
    if (lock) {
      // 读不了条：把原因写在提示条上（文字变了或隔 1.5 秒才刷新，不每帧刷）
      this.exT = 0; this._exHintT = (this._exHintT || 0) - dt;
      if (lock !== this._exHint || this._exHintT <= 0) { this._exHint = lock; this._exHintT = 1.5; this.ui.hint(lock, 2); }
      return;
    }
    this._exHint = '';
    if (h.state === 'dash') return;
    if (this.exHit > 0) { this.exT = Math.max(0, this.exT - dt * 0.5); return; }   // 刚挨了一下：0.6 秒内不再推进，并且往回掉
    // 读条时长：密道 2.4 秒；普通撤离点 4 秒起，货越多越慢（最多 10 秒）；9 米内有警觉的敌人时减半（不阻断：被追着也能撤，只是得挨得住）
    let hot = false;
    for (const e of this.enemies) if (!e.dead && e.alert && Math.hypot(e.x - h.x, e.z - h.z) < 9) { hot = true; break; }
    this.exHot = hot;
    const dur = cur.need ? 2.4 : 4.0 + Math.min(6, this.stat.value / 500);
    this.exT += dt / (hot ? dur * 0.5 : dur);
    if (this.exT >= 1) { this.exT = 0; this._end(true); }
  }
  /* 增援。from: 'fetch' = 搬来的救兵（从寨门里出来）；'wave2' = 第二波；默认是时限到了从暗处围上来的一队。
     「劫」的增援优先堵在今夜开放的撤离点外面 */
  _reinforce(opt) {
    const o = opt || {}, h = this.hero, D = this.diff, n = o.n || D.reinfN, cands = [];
    const ex = D.id === 'jie' && !o.at ? this.world.extracts.find((x) => x.open && !x.need) : null;
    // 第七批：世界放大，增援的落点范围跟着 WALK 走（原来写死 ±33）
    const LIM = WALK - 2.4;
    const ok = (x, z, hide) => Math.abs(x) <= LIM && Math.abs(z) <= LIM && this.world.nav.walk(x, z) && (!hide || !this.world.sightClear(x, z, h.x, h.z));
    for (let i = 0; i < 200 && cands.length < n; i++) {
      const a = Math.random() * TAU; let x, z;
      if (o.at) { const r = rnd(1, 3.4); x = o.at.x + Math.sin(a) * r; z = o.at.z + Math.cos(a) * r; }
      else if (ex && i < 80) { const r = rnd(4, 9); x = ex.x + Math.sin(a) * r; z = ex.z + Math.cos(a) * r; }
      else { const r = rnd(15, 24); x = h.x + Math.sin(a) * r; z = h.z + Math.cos(a) * r; }
      if (!ok(x, z, !o.at)) continue;
      cands.push({ x, z });
    }
    for (let i = 0; i < 60 && cands.length < n; i++) { const x = -LIM + Math.random() * LIM * 2, z = -LIM + Math.random() * LIM * 2; if (this.world.nav.walk(x, z) && Math.hypot(x - h.x, z - h.z) > 14) cands.push({ x, z }); }
    const kinds = ['bandit', 'bandit', 'archer', 'shield', 'bandit'];
    cands.forEach((c, i) => { const e = this._spawn(kinds[i % kinds.length], c.x, c.z, [[c.x, c.z]], 0); e.hunt = true; e.alert = true; e.state = 'chase'; e.mark = '!'; e.lastX = h.x; e.lastZ = h.z; e.cd = 0.5; });
    this.ui.banner(o.from === 'fetch' ? S('t.bannerFetch') : o.from === 'wave2' ? S('t.bannerWave2Extra') : S('t.bannerReinforce')); this.audio.sfx('drum'); this.audio.vo('bark6', 0.9);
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