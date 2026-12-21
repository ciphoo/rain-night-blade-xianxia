// ============================================================
// 联机副本：房间模拟（服务端权威 · 无头）
//
// 同一份代码跑在 Node 服务端（权威判定）和浏览器（表现 / 预测），
// 不碰 DOM / Three.js / localStorage —— 所以它能在 Worker / 腾讯云上直接跑。
//
// 一局的结构：
//   lobby  等人（房主可以开）
//   raid   开打：共享地图 / 共享敌人 / 共享容器，各人各的行囊
//   over   结算（撤离成功 / 全灭）
//
// 时间步长固定 TICK（15Hz）。客户端发「意图」，服务器算结果，服务器说了算。
// ============================================================
import { HALF, WALK, NAV_RAD, START, STATIC, genLayout, solidsOf, mulberry, zoneOf, ZONE_K } from './layout.js';
import { Nav } from './nav.js';
import { HERO_ATK, HERO_HEAVY, EK, EN, ALARM_NAME, diffOf } from './combat.js';
import { ITEMS, LOOT, defaultMeta, statsOf, kitOf } from './items.js';
import { makeFlat, pushOutFlat, sightClear } from './solid.js';
import { pickInCone, pickEnemyFirst, yawTo } from './aim.js';

export const PROTO = 1;
export const TICK_HZ = 15;
export const TICK = 1 / TICK_HZ;
export const MAX_PLAYERS = 4;

// ---- 数值（与单机版 game.js 保持一致）----
const QI_MAX = 100;
const QI_GAIN = { light: 5, heavy: 9, charge: 12, back: 20, perfect: 25, deflect: 12 };
const CHARGE_HOLD = 0.3;
export const CHARGE_MIN = 0.25, CHARGE_FULL = 0.75, CHARGE_MAX = 2.2;
const READY_T = 1.6;
const ULT_R = 5.6, ULT_DMG = 6, ULT_HIT_T = 0.3, ULT_DUR = 0.5, ULT_INV = 0.5;
const DOWN_HITS = 3;
const EX_OPEN_AT = 60;          // 接应的人多久到：撤离点在此之前不开
const EXTRACT_HOLD = 2.0;       // 站在撤离点里多久算撤离
const REVIVE_T = 2.5;           // 扶起倒地队友要多久
const DOWN_T = 22;              // 倒地没人扶，多久彻底断气
const ALARM_LV = [0, 1.0, 4.5, 10.0];
const BOSS_POISE = 24;
const HERO_R = 0.42;

const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const lerp = (a, b, t) => a + (b - a) * t;
const turnTo = (a, b, k) => a + Math.atan2(Math.sin(b - a), Math.cos(b - a)) * k;

// ============================================================
// 房间
// ============================================================
export class Room {
  constructor(opt = {}) {
    this.id = opt.id || ('r' + Math.floor(Math.random() * 1e9).toString(36));
    this.seed = (opt.seed >>> 0) || 20261221;
    this.diff = diffOf(opt.diff);
    this.maxPlayers = Math.min(MAX_PLAYERS, Math.max(1, opt.maxPlayers || MAX_PLAYERS));
    this.rng = mulberry(this.seed ^ 0x9e3779b9);
    this.tick = 0;
    this.t = 0;
    this.state = 'lobby';
    this.result = null;
    this.players = new Map();
    this.order = [];
    this.enemies = [];
    this.containers = [];
    this.extracts = [];
    this.events = [];
    this.alarm = { lv: 0, heat: 0, kills: 0, maxLv: 0 };
    this.wave = 0;
    this.nextWave = -1;
    this.ex = null;
    this.exT = 0;
    this.openId = null;
    this.nav = null;
    this.flat = null;
    this.sight = STATIC.sight.slice();
    this.layout = null;
  }

  // ---------------- 玩家进出 ----------------
  join(id, name, meta) {
    if (this.state !== 'lobby') return { ok: false, why: '已经开始打了' };
    if (this.players.has(id)) return { ok: false, why: '已经在房里了' };
    if (this.players.size >= this.maxPlayers) return { ok: false, why: '人满了' };
    const h = this._mkHero(id, name, meta);
    this.players.set(id, h);
    this.order.push(id);
    // 出生点错开，别叠在一起
    const s = START;
    const k = this.players.size - 1;
    h.x = s.x + (k % 2 ? 1.4 : -1.4); h.z = s.z + (k > 1 ? 1.6 : 0);
    this._ev({ k: 'join', id, name: h.name });
    return { ok: true, id, room: this.id };
  }

  leave(id) {
    const h = this.players.get(id);
    if (!h) return false;
    this.players.delete(id);
    this.order = this.order.filter((x) => x !== id);
    this._ev({ k: 'leave', id });
    if (this.state === 'raid' && this.players.size === 0) this._over(false, 'empty');
    return true;
  }

  // ---------------- 客户端输入（意图，不是结果） ----------------
  input(id, m) {
    const h = this.players.get(id);
    if (!h || this.state !== 'raid') return;
    const I = h.in;
    let mx = +m.mx || 0, mz = +m.mz || 0;
    const l = Math.hypot(mx, mz);
    if (l > 1) { mx /= l; mz /= l; }
    I.mx = mx; I.mz = mz;
    I.ax = +m.ax || 0; I.az = +m.az || 0;
    // 「斩」按下的次数用计数器传：网络上也靠它保证按压不丢
    const held = !!m.atk;
    if (typeof m.atkPress === 'number') h.atkPress += m.atkPress;
    else if (held && !I.atkPrev) h.atkPress += 1;
    I.atkPrev = held; I.atk = held;
    // 一次性动作：留一小段有效期，期间状态不允许就等下一帧（别把输入吞掉）
    if (m.dash) h.wDash = 0.35;
    if (m.ult) h.wUlt = 0.35;
    if (m.use) h.wUse = 0.6;
    if (m.heal) h.wHeal = 0.6;
    if (m.search) h.wSearch = 0.6;
    if (typeof m.seq === 'number') h.seq = m.seq;
  }

  // ---------------- 开局 ----------------
  start() {
    if (this.state !== 'lobby') return false;
    const openId = (this.seed & 1) ? 'east' : 'west';
    this.layout = genLayout(this.seed, openId);
    this.openId = this.layout.openId;
    this.solids = solidsOf(this.layout);
    this.flat = makeFlat(this.solids);
    this.nav = new Nav(HALF, this.solids, NAV_RAD);
    this.sight = STATIC.sight.slice();
    this.containers = this.layout.containers.map((c, i) => ({ i, kind: c.kind, x: c.x, z: c.z, lock: !!c.lock, open: false }));
    this.extracts = this.layout.extracts.map((e) => ({ id: e.id, n: e.n, x: e.x, z: e.z, r: e.r, open: false, need: !!e.need }));
    this.ex = this.extracts.find((e) => e.id === this.openId) || null;
    // 敌人
    this.enemies.length = 0;
    let ei = 0;
    for (const s of this.layout.spawns.concat(this.layout.extra)) {
      const p = s.route[0] || [0, 0];
      this._spawn(s.kind, p[0], p[1], s.route);
    }
    // 玩家归位
    // 出生点跟单机一致：用布局的出生点（离「今夜开放的撤离点」远的那一侧），
    // 不要用 START（0,31.5，那是营地的位置，正好在寨子外圈的守军堆里 —— 联机玩家开局几秒就被围死）。
    const sp = this.layout.spawn || START;
    let k = 0;
    for (const id of this.order) {
      const h = this.players.get(id);
      h.x = sp.x + (k % 2 ? 1.4 : -1.4); h.z = sp.z + (k > 1 ? 1.6 : 0);
      h.vx = h.vz = 0; h.state = 'idle'; h.stateT = 0; h.dead = false; h.down = false; h.hp = h.maxHp;
      h.bag = []; h.supply = (h.supply0 || []).slice(); h.kills = 0; h.looted = 0; h.value = 0; h.in.atk = false; h.in.atkPrev = false;
      h.atkPress = 0; h.buf = 0; h.wDash = 0; h.wUlt = 0; h.wHeal = 0; h.wSearch = 0;
      k++;
    }
    this.state = 'raid';
    this.t = 0; this.tick = 0;
    this.exT = 0;
    this.nextWave = EX_OPEN_AT + 14;
    this._ev({ k: 'start', seed: this.seed, diff: this.diff.id, open: this.openId, enemies: this.enemies.length });
    return true;
  }

  _mkHero(id, name, meta) {
    let m = defaultMeta();
    if (meta && meta.equip) {
      m.equip.weapon = meta.equip.weapon || m.equip.weapon;
      m.equip.armor = meta.equip.armor || m.equip.armor;
      if (Array.isArray(meta.equip.charm)) m.equip.charm = meta.equip.charm.slice(0, 2);
    }
    if (meta && Array.isArray(meta.bag)) m.bag = meta.bag.slice();
    if (meta && typeof meta.kit === 'string') m.kit = meta.kit;
    if (meta && meta.bld && typeof meta.bld === 'object') m.bld = Object.assign({}, m.bld, meta.bld);   // 行装是否解锁要看营造
    const st = statsOf(m);
    // 带的补给：跟单机一致 —— 行囊里的伤药 + 行装（med 带上金疮药和干粮）。
    // 没有这些的话联机玩家比单机弱一大截（单机开局有 2 罐金疮药 2 份干粮，联机原来一件都没有）。
    // 注意：补给单独放 supply，不混进 bag —— bag 是这一趟搜到的货，结算时只有它能写进存档。
    const supply = [];
    for (const it of (m.bag || [])) { const d = ITEMS[it]; if (d && d.c === 'use') supply.push(it); }
    if (kitOf(m) === 'med') { supply.push('salve', 'ration'); }
    return {
      id, name: name || ('客' + id), meta: m, st,
      x: START.x, z: START.z, y: 0, yaw: Math.PI, vx: 0, vz: 0,
      hp: st.maxHp, maxHp: st.maxHp, state: 'idle', stateT: 0,
      combo: 0, comboStep: 0, comboT: 0, atk: null, atkK: 1, hitDone: false, buf: 0,
      lunge: 0, lungeLeft: 0, lungeX: 0, lungeZ: 0, lungeT: 0,
      dashCd: 0, dashCdMax: st.dashCd, dashDist: 6.6, dashDur: 0.2,
      inv: 0, moveK: 0, stepT: 0, haste: 0, calm: 9, fl: 0,
      qi: 0, readyT: 0, chargeT: 0, chargeFull: false, holdT: 0, prevAtk: false,
      ultHit: false, atkDmg: 1, chargeK: 0, gx: 0, gz: 0, atkPress: 0,
      wDash: 0, wUlt: 0, wHeal: 0, wSearch: 0, wUse: 0,
      flint: this.diff.flint, bag: [], supply, supply0: supply.slice(), kills: 0, looted: 0, value: 0,
      down: false, downT: 0, dead: false, deadT: 0, reviveBy: 0, exT: 0, out: false,
      in: { mx: 0, mz: 0, ax: 0, az: 0, atk: false, atkPrev: false },
      seq: 0, lastSeen: 0
    };
  }

  // ---------------- 主循环 ----------------
  step(dt) {
    if (this.state !== 'raid') return;
    this.t += dt;
    this.tick++;
    for (const id of this.order) {
      const h = this.players.get(id);
      if (h) this._hero(h, dt);
    }
    for (const e of this.enemies) this._enemy(e, dt);
    this._decayAlarm(dt);
    this._director(dt);
    this._extractTick(dt);
    this._checkOver();
  }

  // ---------------- 英雄 ----------------
  _hero(h, dt) {
    const I = h.in, st = h.st;
    h.stateT += dt;
    h.dashCd = Math.max(0, h.dashCd - dt);
    h.inv = Math.max(0, h.inv - dt);
    h.buf = Math.max(0, h.buf - dt);
    h.fl = Math.max(0, h.fl - dt * 6);
    h.readyT = Math.max(0, h.readyT - dt);
    if (h.comboT > 0) { h.comboT -= dt; if (h.comboT <= 0) h.combo = 0; }
    h.calm += dt;
    if (st.regen > 0 && h.calm > 6 && h.hp < h.maxHp && !h.dead && !h.down) h.hp = Math.min(h.maxHp, h.hp + st.regen * dt);

    if (h.dead) { h.vx = h.vz = 0; return; }
    if (h.down) {
      h.downT -= dt;
      h.vx = h.vz = 0;
      // 队友扶起
      if (h.downT > 0) {
        for (const id of this.order) {
          const o = this.players.get(id);
          if (!o || o === h || o.dead || o.down) continue;
          if (Math.hypot(o.x - h.x, o.z - h.z) < 2.0 && o.state === 'idle') {
            h.reviveBy += dt;
            if (h.reviveBy >= REVIVE_T) { h.down = false; h.reviveBy = 0; h.hp = Math.round(h.maxHp * 0.45); h.state = 'idle'; h.stateT = 0; this._ev({ k: 'revive', id: h.id, by: o.id }); }
            break;
          } else h.reviveBy = Math.max(0, h.reviveBy - dt * 2);
        }
      }
      if (h.downT <= 0) { h.dead = true; h.down = false; h.deadT = 0; this._ev({ k: 'die', id: h.id }); }
      return;
    }

    const il = Math.hypot(I.mx, I.mz);
    const has = il > 0.15;
    const wx = I.mx, wz = I.mz;

    // 意图 -> 动作（都带缓冲：状态不允许就等下一帧，别把输入吞掉）
    if (h.atkPress > 0) { h.atkPress--; this._attack(h, wx, wz, has); }
    if (h.wDash > 0) { h.wDash -= dt; if (this._dash(h, wx, wz, has)) h.wDash = 0; }
    if (h.wUlt > 0) { h.wUlt -= dt; if (this._ult(h, wx, wz, has)) h.wUlt = 0; }
    if (h.wHeal > 0) { h.wHeal -= dt; if (this._heal(h)) h.wHeal = 0; }
    if (h.wSearch > 0) { h.wSearch -= dt; if (this._search(h)) h.wSearch = 0; }
    h.holdT = I.atk ? h.holdT + dt : 0;
    if (I.atk && h.holdT >= CHARGE_HOLD && (h.state === 'idle' || (h.state === 'atk' && h.stateT >= h.atk.cancel / h.atkK))) this._startCharge(h);
    if (h.state === 'charge' && !I.atk) this._releaseCharge(h, wx, wz, has);

    switch (h.state) {
      case 'idle': {
        if (!has) { h.moveK = lerp(h.moveK, 0, 1 - Math.exp(-12 * dt)); break; }
        h.yaw = turnTo(h.yaw, Math.atan2(wx, wz), 1 - Math.exp(-18 * dt));
        const sp = st.speed * il;
        h.vx = wx * sp; h.vz = wz * sp;
        h.x += h.vx * dt; h.z += h.vz * dt;
        h.moveK = lerp(h.moveK, il, 1 - Math.exp(-12 * dt));
        h.stepT += dt * h.moveK;
        if (h.stepT > 0.32) { h.stepT = 0; this._noise(h.x, h.z, 0.5); }
        if (h.buf > 0) { h.buf = 0; this._startAtk(h, wx, wz, has); }
        break;
      }
      case 'atk': {
        const A = h.atk, K = h.atkK, hitT = (A.hit - A.start) / (A.speed * K), u = h.stateT;
        h.moveK = lerp(h.moveK, 0, 0.3);
        if (h.lungeLeft > 0) { const m = Math.min(h.lungeLeft, h.lunge * dt / h.lungeT); h.x += h.lungeX * m; h.z += h.lungeZ * m; h.lungeLeft -= m; }
        if (has) { const sp = st.speed * 0.3; h.vx = wx * sp; h.vz = wz * sp; h.x += h.vx * dt; h.z += h.vz * dt; }
        if (!h.hitDone && u >= hitT) { h.hitDone = true; this._hit(h, A); }
        if (u >= A.dur / K) { h.state = 'idle'; h.stateT = 0; h.comboStep = (h.comboStep + 1) % 3; }
        else if (u >= A.cancel / K && h.buf > 0) this._startAtk(h, wx, wz, has);
        break;
      }
      case 'charge': {
        if (has) h.yaw = turnTo(h.yaw, Math.atan2(wx, wz), 1 - Math.exp(-10 * dt));
        h.chargeT += dt;
        if (!h.chargeFull && h.chargeT >= CHARGE_FULL) { h.chargeFull = true; this._ev({ k: 'chargeFull', id: h.id }); }
        if (h.chargeT >= CHARGE_MAX) this._startHeavy(h, 1, wx, wz, has);
        break;
      }
      case 'ult': {
        if (!h.hitDone && h.stateT >= ULT_HIT_T) { h.hitDone = true; this._ultCut(h); }
        if (h.stateT >= ULT_DUR) { h.state = 'idle'; h.stateT = 0; }
        break;
      }
      case 'dash': {
        const sp = h.dashDist / h.dashDur;
        h.x += Math.sin(h.yaw) * sp * dt; h.z += Math.cos(h.yaw) * sp * dt;
        if (h.stateT >= h.dashDur) { h.state = 'idle'; h.stateT = 0; }
        break;
      }
      case 'hurt': { if (h.stateT >= 0.22) { h.state = 'idle'; h.stateT = 0; } break; }
      case 'search': {
        const s = h.search;
        if (!s) { h.state = 'idle'; h.stateT = 0; break; }
        if (has && il > 0.4) { h.search = null; h.state = 'idle'; h.stateT = 0; break; }
        s.t += dt;
        if (s.t >= s.dur) { h.search = null; h.state = 'idle'; h.stateT = 0; this._openContainer(h, s.c); }
        break;
      }
      default: break;
    }
    // 碰撞
    if (this.flat) pushOutFlat(this.flat, h, HERO_R, true, WALK);
  }

  // 按「斩」的统一入口：状态不允许就缓冲一小会儿（单机版 heroAttack 的逻辑）
  _attack(h, wx, wz, has) {
    if (h.state === 'dash' || h.state === 'hurt' || h.state === 'ult') { h.buf = 0.28; return; }
    if (h.state === 'search') { h.search = null; h.state = 'idle'; }
    if (h.state === 'atk' && h.stateT < h.atk.cancel / h.atkK) { h.buf = 0.32; return; }
    this._startAtk(h, wx, wz, has);
  }

  // 扇形里最近的敌人（自动瞄准用）：口径在 sim/aim.js，和单机版共用一份
  _nearest(x, z, range, yaw, half, strict) {
    return pickInCone(this.enemies, x, z, range, yaw, half, strict);
  }

  _startAtk(h, wx, wz, has) {
    if (h.state !== 'idle' && !(h.state === 'atk' && h.buf > 0)) return;
    h.buf = 0;
    if (h.state !== 'idle') return;
    const step = h.combo;
    const A = HERO_ATK[step];
    h.atk = A; h.atkK = 1; h.state = 'atk'; h.stateT = 0; h.hitDone = false;
    h.combo = (step + 1) % 3; h.comboStep = step;
    h.comboT = A.dur + 0.45;
    h.chargeK = 0;
    h.atkDmg = A.dmg * (step === 2 ? (h.st.comboK || 1) : 1);
    // 朝向：优先用瞄准方向，没有就用移动方向
    const ax = h.in.ax, az = h.in.az;
    let dir = has ? Math.atan2(wx, wz) : h.yaw;
    if (ax || az) dir = yawTo(ax, az);   // 第十批照抄单机版时把 atan2 写反了，鼠标指向偏 90°
    // 自动吸附到目标：「朝哪砍」和「砍到谁」保持一致
    // 鼠标指向优先（窄扇区）；没有鼠标指向就敌人优先（正前方优先，其次范围内最近）
    const t = (ax || az) ? this._nearest(h.x, h.z, 7.5, dir, 1.1, true) : pickEnemyFirst(this.enemies, h.x, h.z, 6.2, dir);
    if (t) {
      h.yaw = Math.atan2(t.x - h.x, t.z - h.z);
      h.lunge = clamp(Math.hypot(t.x - h.x, t.z - h.z) - 1.5 - t.r * 0.5, 0, 3.6);
    } else {
      h.yaw = dir; h.lunge = 0.8;
    }
    // 前冲方向：推着摇杆走时沿移动方向，出刀不把人拽离要去的地方；站定时沿刀的方向（突进手感）
    const lungeYaw = has ? Math.atan2(wx, wz) : h.yaw;
    h.lungeLeft = h.lunge; h.lungeX = Math.sin(lungeYaw); h.lungeZ = Math.cos(lungeYaw);
    h.lungeT = Math.min(0.14, (A.hit - A.start) / (A.speed * h.atkK) * 0.85);
    this._ev({ k: 'atk', id: h.id, step, heavy: !!A.heavy });
  }

  _startCharge(h) {
    if (h.state !== 'idle' && !(h.state === 'atk' && h.stateT >= h.atk.cancel / h.atkK)) return;
    h.state = 'charge'; h.stateT = 0; h.buf = 0; h.combo = 0; h.search = null;
    if (h.chargeT <= 0) this._ev({ k: 'charge', id: h.id });
  }

  _releaseCharge(h, wx, wz, has) {
    if (h.state !== 'charge') return;
    const t = h.chargeT;
    if (t < CHARGE_MIN) { h.chargeT = 0; h.chargeFull = false; this._startAtk(h, wx, wz, has); return; }   // 蓄得太短：按普通一刀算
    const k = clamp((t - CHARGE_MIN) / (CHARGE_FULL - CHARGE_MIN), 0, 1);
    this._startHeavy(h, k, wx, wz, has);
  }

  _startHeavy(h, k, wx, wz, has) {
    const A = HERO_HEAVY;
    h.chargeT = 0; h.chargeFull = false;
    h.atk = A; h.atkK = 1; h.state = 'atk'; h.stateT = 0; h.hitDone = false; h.buf = 0;
    h.combo = 0; h.comboStep = 0; h.comboT = A.dur + 0.45;
    h.chargeK = k;
    h.atkDmg = (2.0 + 1.4 * k) * (h.st.heavyK || 1);
    const ax = h.in.ax, az = h.in.az;
    let dir = has ? Math.atan2(wx, wz) : h.yaw;
    if (ax || az) dir = yawTo(ax, az);   // 第十批照抄单机版时把 atan2 写反了，鼠标指向偏 90°
    const t = (ax || az) ? this._nearest(h.x, h.z, 8.5, dir, 1.1, true) : pickEnemyFirst(this.enemies, h.x, h.z, 7.2, dir);
    if (t) {
      h.yaw = Math.atan2(t.x - h.x, t.z - h.z);
      h.lunge = clamp(Math.hypot(t.x - h.x, t.z - h.z) - 1.5 - t.r * 0.5, 0, 4.2);
    } else { h.yaw = dir; h.lunge = 1.0; }
    // 前冲方向：推着摇杆走时沿移动方向，出刀不把人拽离要去的地方；站定时沿刀的方向（突进手感）
    const lungeYaw = has ? Math.atan2(wx, wz) : h.yaw;
    h.lungeLeft = h.lunge; h.lungeX = Math.sin(lungeYaw); h.lungeZ = Math.cos(lungeYaw);
    h.lungeT = Math.min(0.16, (A.hit - A.start) / (A.speed * h.atkK) * 0.85);
    this._ev({ k: 'atk', id: h.id, step: 3, heavy: true });
  }

  _dash(h, wx, wz, has) {
    if (h.state !== 'idle' || h.dashCd > 0) return false;
    h.dashCd = h.dashCdMax;
    h.state = 'dash'; h.stateT = 0; h.inv = 0.32;
    if (has) h.yaw = Math.atan2(wx, wz);
    // 极限闪避：附近有敌人挥刀就变成完美闪避
    let perfect = false;
    for (const e of this.enemies) {
      if (e.dead || e.state !== 'atk') continue;
      if (Math.hypot(e.x - h.x, e.z - h.z) < 3.4) { perfect = true; break; }
    }
    if (perfect) {
      h.readyT = READY_T; h.inv = 0.55; h.qi = Math.min(QI_MAX, h.qi + QI_GAIN.perfect);
      this._ev({ k: 'perfect', id: h.id });
    } else h.qi = Math.min(QI_MAX, h.qi + 6);
    this._ev({ k: 'dash', id: h.id });
    this._noise(h.x, h.z, 1.2);
    return true;
  }

  _ult(h, wx, wz, has) {
    if (h.state !== 'idle' || h.qi < QI_MAX) return false;
    h.qi = 0; h.state = 'ult'; h.stateT = 0; h.hitDone = false; h.inv = Math.max(h.inv, ULT_INV);
    const ax = h.in.ax, az = h.in.az;
    if (ax || az) h.yaw = Math.atan2(ax, az);
    else if (has) h.yaw = Math.atan2(wx, wz);
    else { const t = pickEnemyFirst(this.enemies, h.x, h.z, ULT_R, h.yaw); if (t) h.yaw = Math.atan2(t.x - h.x, t.z - h.z); }   // 绝技是范围技，转向最近的敌人更像「往人堆里甩」
    this._ev({ k: 'ult', id: h.id });
    return true;
  }

  _ultCut(h) {
    const reach = ULT_R, dmg = h.st.dmg * ULT_DMG;
    let n = 0;
    for (const e of this.enemies) {
      if (e.dead) continue;
      const d = Math.hypot(e.x - h.x, e.z - h.z);
      if (d > reach) continue;
      const nx = (e.x - h.x) / (d || 1), nz = (e.z - h.z) / (d || 1);
      this._damage(e, dmg, nx, nz, true, false, 0, true, h.id);
      n++;
    }
    this._ev({ k: 'ultHit', id: h.id, n });
    this._noise(h.x, h.z, 4);
  }

  _heal(h) {
    // 先用这一趟搜到的药，没有再用身上带的补给
    let i = h.bag.findIndex((id) => ITEMS[id] && ITEMS[id].c === 'use' && ITEMS[id].use === 'heal');
    let from = 'bag';
    if (i < 0) {
      i = (h.supply || []).findIndex((id) => ITEMS[id] && ITEMS[id].c === 'use' && ITEMS[id].use === 'heal');
      from = 'supply';
    }
    if (i < 0 || h.hp >= h.maxHp) return false;
    const id = from === 'bag' ? h.bag[i] : h.supply[i];
    const it = ITEMS[id];
    if (from === 'bag') h.bag.splice(i, 1); else h.supply.splice(i, 1);
    h.hp = Math.min(h.maxHp, h.hp + (it.amt || 0));
    this._ev({ k: 'heal', id: h.id, hp: h.hp });
    return true;
  }

  _search(h) {
    if (h.state !== 'idle') return false;
    let best = null, bd = 2.1;
    for (const c of this.containers) {
      if (c.open) continue;
      const d = Math.hypot(c.x - h.x, c.z - h.z);
      if (d < bd) { bd = d; best = c; }
    }
    if (!best) return false;
    h.search = { c: best, t: 0, dur: 1.6 * (h.st.searchK || 1) };
    h.state = 'search'; h.stateT = 0;
    this._ev({ k: 'search', id: h.id, c: best.i });
    return true;
  }

  _openContainer(h, c) {
    if (!c || c.open) return;
    c.open = true;
    const kind = c.kind;
    const zk = ZONE_K[zoneOf(c.z)] || 1;
    const got = this._roll(kind, this.diff.loot, zk);
    for (const id of got) {
      h.bag.push(id);
      if (ITEMS[id] && ITEMS[id].c === 'val') h.value += ITEMS[id].v;
    }
    h.looted++;
    this._ev({ k: 'loot', id: h.id, c: c.i, got });
    this._noise(c.x, c.z, 1.5);
    this._heat(0.35 * this.diff.noise, c.x, c.z, 'loot');
  }

  _roll(kind, mul, zk) {
    const out = [];
    const tbl = LOOT[kind] || LOOT.crate;
    for (const [id, p] of tbl) {
      const rr = ITEMS[id] && ITEMS[id].r >= 2 ? zk : 1;
      if (this.rng() < Math.min(0.96, p * (mul || 1) * rr)) out.push(id);
    }
    if (!out.length) out.push(tbl[0][0]);
    return out;
  }

  // 命中判定：范围 + 扇形；背刺 ×4、暴击 ×1.8（和单机版 _heroHit 同一套口径）
  _hit(h, A) {
    const reach = A.reach, half = A.half, heavy = !!A.heavy, ck = h.chargeK || 0, ready = h.readyT > 0;
    let landed = false, qi = 0;
    for (const e of this.enemies) {
      if (e.dead) continue;
      const dx = e.x - h.x, dz = e.z - h.z, d = Math.hypot(dx, dz);
      if (d > reach + e.r) continue;
      const ang = Math.atan2(dx, dz);
      const da = Math.abs(Math.atan2(Math.sin(ang - h.yaw), Math.cos(ang - h.yaw)));
      if (d > 1.6 + e.r && da > half) continue;
      const nx = d > 1e-3 ? dx / d : Math.sin(h.yaw), nz = d > 1e-3 ? dz / d : Math.cos(h.yaw);
      const back = !e.alert && (nx * Math.sin(e.yaw) + nz * Math.cos(e.yaw)) > 0.2;   // 从背后偷袭未察觉的敌人
      const crit = ready || this.rng() < (h.st.crit || 0);
      let dmg = h.st.dmg * h.atkDmg * (crit ? 1.8 : 1) * (back ? 4 : 1);
      dmg = Math.max(1, Math.round(dmg));
      this._damage(e, dmg, nx, nz, heavy, crit, 0, false, h.id);
      landed = true;
      qi += back ? QI_GAIN.back : (ck > 0 ? QI_GAIN.charge : heavy ? QI_GAIN.heavy : QI_GAIN.light);
      if (crit && h.st.critHeal > 0 && h.hp < h.maxHp) h.hp = Math.min(h.maxHp, h.hp + h.st.critHeal);
      if (back) this._ev({ k: 'backstab', id: e.id });
    }
    if (landed) {
      h.qi = Math.min(QI_MAX, h.qi + qi);
      if (ready) h.readyT = 0;
      this._noise(h.x, h.z, heavy ? 1.4 : 0.9);
    }
  }

  _damage(e, dmg, nx, nz, heavy, crit, qi, isUlt, src) {
    e.hp -= dmg;
    e.flash = 0.2;
    e.alert = true; e.see = 1; e.lostT = 0; e.mark = '!';
    if (!e.path) { e.lastX = e.x; e.lastZ = e.z; }
    const kb = (heavy ? 0.55 : 0.25) * (crit ? 1.4 : 1);
    e.kx = nx * kb; e.kz = nz * kb;
    if (e.kind === 'boss') {
      e.poise -= dmg * (heavy ? 1.6 : 1);
      if (e.poise <= 0) { e.poise = BOSS_POISE; e.poiseT = 1.7; e.state = 'break'; e.stateT = 0; this._ev({ k: 'bossBreak', id: e.id }); }
    }
    this._ev({ k: 'hit', id: e.id, dmg, crit, heavy, ult: !!isUlt, x: e.x, z: e.z });
    if (e.hp <= 0) this._kill(e, nx, nz, heavy, src);
    else this._heat(0.25 * this.diff.noise, e.x, e.z, 'kill');
  }

  _kill(e, nx, nz, heavy, src) {
    e.dead = true; e.deadT = 0; e.hp = 0;
    this.alarm.kills++;
    this._heat(0.9 * this.diff.noise, e.x, e.z, 'kill');
    // 击杀记在出刀的人头上（以前是全房间的人一起加，写回存档时会重复计数）
    if (src) { const k = this.players.get(src); if (k) k.kills++; }
    else { for (const id of this.order) { const h = this.players.get(id); if (h) h.kills++; } }
    // 掉一件货（按难度和区域）
    const zk = ZONE_K[zoneOf(e.z)] || 1;
    const drop = this._roll(e.kind === 'boss' ? 'boss' : (this.rng() < 0.5 ? 'corpse' : 'crate'), this.diff.loot * 0.5, zk);
    this._ev({ k: 'kill', id: e.id, x: e.x, z: e.z, kind: e.kind, drop });
    // 寨主掉落
    if (e.kind === 'boss') {
      this._ev({ k: 'bossDown', x: e.x, z: e.z });
      const extra = this._roll('boss', this.diff.loot, 2);
      for (const id of this.order) { const h = this.players.get(id); if (h) { for (const it of extra) { h.bag.push(it); if (ITEMS[it] && ITEMS[it].c === 'val') h.value += ITEMS[it].v; } } }
    }
  }

  // ---------------- 敌人 ----------------
  _spawn(kind, x, z, route) {
    const C = EN[kind], K = EK[kind];
    const hp = Math.round(C.hp * this.diff.hp);
    const e = {
      id: 'e' + (this.enemies.length), kind, x, z, y: 0, yaw: 0, hp, maxHp: hp, r: K.r,
      state: 'patrol', stateT: 0, cd: 0.3 + this.rng() * 0.6,
      route: route || [[x, z]], ri: 0, wait: this.rng() * 2, seed: this.rng() * 10,
      alert: false, see: 0, lostT: 0, lastX: x, lastZ: z, mark: '', path: null, pi: 0, repath: 0,
      dead: false, deadT: 0, flash: 0, kx: 0, kz: 0, hitDone: false, T: 0,
      down: false, downHits: 0, poise: BOSS_POISE, poiseMax: BOSS_POISE, poiseT: 0, phase: 1,
      target: null, tok: false, mark2: 0
    };
    this.enemies.push(e);
    return e;
  }

  _nearestHero(x, z, skipDown) {
    let best = null, bd = Infinity;
    for (const id of this.order) {
      const h = this.players.get(id);
      if (!h || h.dead || h.out) continue;
      if (skipDown && h.down) continue;
      const d = Math.hypot(h.x - x, h.z - z);
      if (d < bd) { bd = d; best = h; }
    }
    return best;
  }

  _enemy(e, dt) {
    if (e.dead) { e.deadT += dt; return; }
    e.stateT += dt;
    e.flash = Math.max(0, e.flash - dt);
    e.kx *= Math.max(0, 1 - dt * 8); e.kz *= Math.max(0, 1 - dt * 8);
    if (e.poiseT > 0) e.poiseT -= dt;
    const C = EN[e.kind];
    const tgt = this._nearestHero(e.x, e.z);
    if (!tgt) return;
    e.target = tgt.id;
    const dx = tgt.x - e.x, dz = tgt.z - e.z;
    const d = Math.hypot(dx, dz) || 1;
    const seeR = C.sight * this.diff.sight * (tgt.st.sight || 1);
    const clear = sightClear(this.sight, e.x, e.z, tgt.x, tgt.z);
    if (d < seeR && clear) {
      e.see = 1; e.lostT = 0; e.lastX = tgt.x; e.lastZ = tgt.z;
      if (!e.alert) { e.alert = true; e.mark = '!'; this._ev({ k: 'alert', id: e.id }); }
    } else {
      e.see = Math.max(0, e.see - dt * 0.4);
      e.lostT += dt;
    }
    // 倒地英雄：不再被追，但可以补刀
    const tt = tgt.down ? null : tgt;

    switch (e.state) {
      case 'patrol': {
        e.yaw = turnTo(e.yaw, Math.atan2(dx, dz), 1 - Math.exp(-6 * dt));
        const q = e.route[e.ri % e.route.length] || [e.x, e.z];
        this._goto(e, q[0], q[1], C.walk, dt);
        if (Math.hypot(e.x - q[0], e.z - q[1]) < 1.0) { e.ri++; e.wait = 0.6 + this.rng() * 1.6; }
        if (e.alert && tt) { e.state = 'chase'; e.stateT = 0; e.path = null; }
        break;
      }
      case 'chase': {
        if (!e.alert) { e.state = 'patrol'; e.stateT = 0; break; }
        const reach = e.kind === 'archer' ? 9 : e.kind === 'gunner' ? 7 : 1.9;
        if (tt && d < reach) { e.state = 'atk'; e.stateT = 0; e.hitDone = false; e.cd = 0; }
        else {
          this._goto(e, tgt.x, tgt.z, C.speed, dt);
          e.yaw = turnTo(e.yaw, Math.atan2(dx, dz), 1 - Math.exp(-10 * dt));
        }
        // 拿不到攻击令牌就绕后
        if (!this._token(e)) { e.state = 'flank'; e.stateT = 0; }
        if (!e.alert && e.lostT > 6) { e.alert = false; e.mark = ''; }
        break;
      }
      case 'flank': {
        // 绕到目标侧后方，等令牌
        const ang = Math.atan2(dx, dz) + (e.seed % 2 ? 1.1 : -1.1);
        const fx = e.x + Math.sin(ang) * 6, fz = e.z + Math.cos(ang) * 6;
        this._goto(e, fx, fz, C.speed * 0.85, dt);
        e.yaw = turnTo(e.yaw, Math.atan2(dx, dz), 1 - Math.exp(-8 * dt));
        if (e.alert && tt && this._token(e)) { e.state = 'chase'; e.stateT = 0; }
        if (!e.alert) { e.state = 'patrol'; e.stateT = 0; }
        if (e.stateT > 6) { e.state = 'chase'; e.stateT = 0; }
        break;
      }
      case 'atk': {
        if (!e.alert) { e.state = 'patrol'; e.stateT = 0; break; }
        e.yaw = turnTo(e.yaw, Math.atan2(dx, dz), 1 - Math.exp(-12 * dt));
        const K = EK[e.kind];
        const reach = e.kind === 'archer' ? 9 : e.kind === 'gunner' ? 7 : 2.2;
        if (d > reach + 1.2) { e.state = 'chase'; e.stateT = 0; break; }
        if (!e.hitDone) {
          const hitT = K.atk ? (K.atk.hit - K.atk.start) / K.atk.speed : 0.3;
          if (e.stateT >= hitT) {
            e.hitDone = true;
            this._enemyHit(e, tgt, C);
          }
        }
        const endT = K.atk ? (K.atk.end - K.atk.start) / K.atk.speed : 0.7;
        if (e.stateT >= endT) {
          e.cd = e.kind === 'archer' ? 1.4 : e.kind === 'gunner' ? 1.6 : 0.9;
          e.state = 'chase'; e.stateT = 0;
        }
        break;
      }
      case 'break': {
        if (e.poiseT <= 0) { e.state = 'chase'; e.stateT = 0; }
        break;
      }
      default: break;
    }
    if (this.flat) pushOutFlat(this.flat, e, e.r, false, WALK);
  }

  // 同时进攻的人数上限（难度档 tokens）—— 联机时人多容易被围，限流保证「爽」而不是「被秒」
  _token(e) {
    if (e.tok) return true;
    let n = 0;
    for (const o of this.enemies) if (!o.dead && o.tok) n++;
    if (n < this.diff.tokens) { e.tok = true; return true; }
    return false;
  }

  _goto(e, tx, tz, speed, dt) {
    const dx = tx - e.x, dz = tz - e.z, d = Math.hypot(dx, dz);
    if (d < 0.3) return;
    // 有路就走路（绕开障碍），没有就直接朝目标挪
    let px = tx, pz = tz;
    if (this.nav) {
      e.repath -= dt;
      if (!e.path || e.repath <= 0) {
        e.path = this.nav.path(e.x, e.z, tx, tz);
        e.pi = 0; e.repath = 0.5 + this.rng() * 0.3;
      }
      if (e.path && e.path.length) {
        while (e.pi < e.path.length - 1 && Math.hypot(e.path[e.pi].x - e.x, e.path[e.pi].z - e.z) < 0.7) e.pi++;
        const w = e.path[e.pi];
        px = w.x; pz = w.z;
      }
    }
    const ax = px - e.x, az = pz - e.z, al = Math.hypot(ax, az) || 1;
    e.x += (ax / al) * speed * dt; e.z += (az / al) * speed * dt;
  }

  _enemyHit(e, tgt, C) {
    if (!tgt || tgt.dead || tgt.out) return;
    const d = Math.hypot(tgt.x - e.x, tgt.z - e.z);
    const reach = e.kind === 'archer' ? 9 : e.kind === 'gunner' ? 7 : 2.2;
    if (d > reach + 0.8) return;
    if (tgt.inv > 0) { this._ev({ k: 'dodge', id: tgt.id }); return; }
    let dmg = C.dmg * this.diff.dmg;
    dmg = Math.max(1, Math.round(dmg * (1 - (tgt.st.red || 0))));
    this._hurt(tgt, dmg, e.x, e.z);
  }

  _hurt(h, dmg, sx, sz) {
    if (h.dead || h.down || h.inv > 0) return;
    h.hp -= dmg;
    h.calm = 0;
    h.state = 'hurt'; h.stateT = 0;
    h.inv = 0.3;                    // 挨完一下有短暂无敌，免得多人围殴时瞬间蒸发
    const dx = h.x - sx, dz = h.z - sz, d = Math.hypot(dx, dz) || 1;
    h.vx = dx / d * 1.6; h.vz = dz / d * 1.6;
    this._ev({ k: 'hurt', id: h.id, dmg, hp: Math.max(0, h.hp) });
    if (h.hp <= 0) {
      h.hp = 0;
      if (this.players.size > 1) { h.down = true; h.downT = DOWN_T; h.reviveBy = 0; h.state = 'idle'; this._ev({ k: 'down', id: h.id }); }
      else { h.dead = true; this._ev({ k: 'die', id: h.id }); }
    }
  }

  // ---------------- 警戒与压力导演 ----------------
  _heat(v, x, z, why) {
    this.alarm.heat += v;
    if (this.alarm.heat > this.alarm.maxLv) this.alarm.maxLv = this.alarm.heat;
    let lv = 0;
    for (let i = ALARM_LV.length - 1; i >= 1; i--) if (this.alarm.heat >= ALARM_LV[i]) { lv = i; break; }
    if (lv !== this.alarm.lv) {
      this.alarm.lv = lv;
      this._ev({ k: 'alarm', lv, name: ALARM_NAME[lv] });
    }
  }

  // 警戒回落：没人追了才降级（和单机版一样的迟滞口径）
  _decayAlarm(dt) {
    const a = this.alarm;
    if (a.lv <= 0) { a.heat = Math.max(0, a.heat - dt * 0.25); return; }
    let chasing = false;
    for (const e of this.enemies) if (!e.dead && e.alert) { chasing = true; break; }
    if (chasing) return;
    a.heat = Math.max(0, a.heat - dt * 0.12);
    const drop = [0, 0.6, 0.62, 0.62][a.lv];
    if (a.heat < ALARM_LV[a.lv] * drop) {
      a.lv--;
      this._ev({ k: 'alarm', lv: a.lv, name: ALARM_NAME[a.lv] });
    }
  }

  _noise(x, z, v) {    // 脚步声 / 翻箱子的动静会惊动附近的敌人
    for (const e of this.enemies) {
      if (e.dead) continue;
      const d = Math.hypot(e.x - x, e.z - z);
      if (d < 7 * v && !e.alert && this.rng() < 0.35 * v) { e.alert = true; e.mark = '!'; e.lastX = x; e.lastZ = z; e.path = null; }
    }
  }

  _director(dt) {
    // 压力导演：撤��点开了以后按压力分档放追兵
    if (!this.ex || !this.ex.open) return;
    if (this.nextWave < 0) return;
    this.nextWave -= dt;
    if (this.nextWave > 0) return;
    const pressure = this._pressure();
    const tier = pressure >= 5.8 ? 4 : pressure >= 4.5 ? 3 : pressure >= 3.0 ? 2 : pressure >= 1.6 ? 1 : 0;
    const waves = [0, 1, 2, 2, 3][tier];
    if (this.wave >= waves) { this.nextWave = -1; return; }
    const comp = [
      [], [['bandit', 'bandit']],
      [['bandit', 'bandit', 'archer'], ['bandit', 'archer', 'gunner']],
      [['bandit', 'bandit', 'archer', 'shield'], ['bandit', 'archer', 'gunner', 'shield'], ['bandit', 'bandit', 'archer', 'gunner']],
      [['bandit', 'bandit', 'archer', 'gunner', 'shield'], ['bandit', 'bandit', 'bandit', 'archer', 'gunner'], ['bandit', 'archer', 'gunner', 'shield', 'bandit']]
    ][tier];
    const kinds = comp[this.wave % comp.length];
    this._hunt(kinds);
    this.wave++;
    this.nextWave = [0, 12, 12, 11, 9.5, 9][tier] || 10;
    this._ev({ k: 'wave', n: this.wave, tier });
  }

  _pressure() {
    let v = 0;
    for (const id of this.order) { const h = this.players.get(id); if (h) v += h.value / 500; }
    return v + this.alarm.heat * 0.2 + this.alarm.lv * 0.45;
  }

  _hunt(kinds) {
    // 在撤离点附近放追兵
    const ex = this.ex;
    if (!ex) return;
    const kinds2 = kinds || ['bandit'];
    let i = 0;
    for (const k of kinds2) {
      const a = (i / kinds2.length) * Math.PI * 2 + this.rng();
      const rr = 8 + this.rng() * 6;
      let x = ex.x + Math.sin(a) * rr, z = ex.z + Math.cos(a) * rr;
      x = clamp(x, -WALK, WALK); z = clamp(z, -WALK, WALK);
      const e = this._spawn(k, x, z, [[x, z]]);
      e.alert = true; e.mark = '!'; e.tok = true;
      i++;
    }
    this._ev({ k: 'hunt', n: kinds2.length });
  }

  // ---------------- 撤离 ----------------
  _extractTick(dt) {
    if (!this.ex) return;
    if (!this.ex.open) {
      this.exT += dt;
      if (this.exT >= EX_OPEN_AT) {
        this.ex.open = true;
        for (const e of this.extracts) e.open = (e.id === this.ex.id);
        this._ev({ k: 'exOpen', id: this.ex.id });
      }
    }
    if (!this.ex.open) return;
    for (const id of this.order) {
      const h = this.players.get(id);
      if (!h || h.dead || h.out) continue;
      const d = Math.hypot(h.x - this.ex.x, h.z - this.ex.z);
      if (d < (this.ex.r || 2.4)) {
        h.exT += dt;
        if (h.exT >= EXTRACT_HOLD && !h.out) {
          h.out = true; h.state = 'idle';
          this._ev({ k: 'out', id: h.id, value: h.value, kills: h.kills });
        }
      } else h.exT = Math.max(0, h.exT - dt * 2);
    }
  }

  _checkOver() {
    const alive = [...this.players.values()].filter((h) => !h.dead);
    if (alive.length === 0) { this._over(false, 'all_dead'); return; }
    const out = [...this.players.values()].filter((h) => h.out);
    if (out.length === alive.length) this._over(true, 'extracted');
  }

  _over(ok, why) {
    if (this.state === 'over') return;
    this.state = 'over';
    // bag = 玩家这一趟行囊里剩下的东西（撤出去了才算数，写回存档时进仓库）
    this.result = {
      ok, why,
      players: [...this.players.values()].map((h) => ({ id: h.id, name: h.name, value: h.value, kills: h.kills, looted: h.looted, out: h.out, dead: h.dead, bag: h.bag.slice() }))
    };
    this._ev({ k: 'over', ok, why, result: this.result });
  }

  _ev(e) { this.events.push(e); }

  // ---------------- 快照 ----------------
  snapshot() {
    const h = [];
    for (const id of this.order) {
      const p = this.players.get(id);
      if (!p) continue;
      h.push({
        id: p.id, name: p.name, x: +p.x.toFixed(2), z: +p.z.toFixed(2), yaw: +p.yaw.toFixed(2),
        hp: Math.max(0, Math.round(p.hp)), maxHp: p.maxHp, st: p.state, down: p.down, dead: p.dead, out: p.out,
        qi: Math.round(p.qi), combo: p.combo, atk: p.atk ? (p.atk.heavy ? 3 : 1) : 0, bag: p.bag.length, value: p.value, kills: p.kills
      });
    }
    const e = [];
    for (const x of this.enemies) {
      e.push({ id: x.id, k: x.kind, x: +x.x.toFixed(2), z: +x.z.toFixed(2), yaw: +x.yaw.toFixed(2), hp: Math.max(0, Math.round(x.hp)), mx: x.maxHp, st: x.state, al: x.alert ? 1 : 0, dn: x.down ? 1 : 0, dd: x.dead ? 1 : 0 });
    }
    const c = this.containers.map((x) => (x.open ? 1 : 0)).join('');
    const ev = this.events;
    this.events = [];
    return {
      k: 's', p: this.protocol || PROTO, tk: this.tick, t: +this.t.toFixed(2), st: this.state,
      al: this.alarm.lv, heat: +this.alarm.heat.toFixed(2), ex: this.ex ? (this.ex.open ? this.ex.id : '') : '', exT: +this.exT.toFixed(1),
      sd: this.seed, op: this.openId,
      h, e, c, ev,
      r: this.result
    };
  }
}
