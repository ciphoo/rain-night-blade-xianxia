import * as THREE from 'three';
import { TREES, OUTER_BAMBOO, ARENA_RECT, WALK, N_BAMBOO } from './layout.js';
import { ITEMS, rollLoot } from './items.js';
import { ZONE_K, zoneOf } from './layout.js';

// ============================================================
// 第六批：场景物件互动
//   树   —— 拿刀砍倒（轻击 3 下 / 重击 1 下）。倒向主角出刀的方向，砸中路径上的敌人；留下的倒木挡箭、挡视线。
//   竹丛 —— 拿刀砍倒（轻击 2 下 / 重击 1 下）变成竹签阵：敌人踩上去受伤倒地，踩满 3 次就废。
//          也能点火（耗 1 枚火折子）：烧一阵，附近的敌人会过来看，火里的敌人持续掉血，烧完竹丛就没了。
//   容器 —— 搜（原有）；重击打翻：货直接掉出来，但会摔碎珍品、响声惊动敌人；
//          「用」推走当掩体（挡箭 + 挡视线）；推过的再按「用」可点火（货会被烧掉）。
// 所有网格在构造时建好、容量固定；每局只是改矩阵和碰撞体，场景对象数不随局数变。
// ============================================================
const TREE_HP = 3, BAM_HP = 2;
const STAKE_R = 1.15, STAKE_CHARGES = 3, STAKE_CD = 4;
const FIRE_R = 2.4, FIRE_TICK = 0.5, FIRE_DMG = 9, FIRE_DMG_HERO = 5, FIRE_GRACE = 0.6;
const LOG_W = 0.7, LOG_MAX = 5.0;
const PUSH_DIST = 2.2;
const COL = { wood: [0.55, 0.42, 0.28], leaf: [0.3, 0.55, 0.3], fire: [1.0, 0.5, 0.15], dust: [0.35, 0.42, 0.5], spark: [1.0, 0.8, 0.45] };
const inArena = (x, z, m) => x > ARENA_RECT.x0 - m && x < ARENA_RECT.x1 + m && z > ARENA_RECT.z0 - m && z < ARENA_RECT.z1 + m;

export class Props {
  constructor(game) {
    this.g = game; this.w = game.world; this.gfx = game.gfx;
    this.list = []; this.trees = []; this.bams = []; this.conts = []; this.traps = []; this.fires = []; this.falling = [];
    this.byOwn = new Map();
    // 火光：4 盏动态灯，构造时就建好（不用时亮度 0）
    this.fireSrc = [];
    for (let i = 0; i < 4; i++) this.fireSrc.push(this.gfx.lights.add(0, 1.3, 0, 0xff7a30, 0, 15, 0));
    this._m = new THREE.Matrix4(); this._q = new THREE.Quaternion(); this._e = new THREE.Euler(); this._s = new THREE.Vector3(); this._p = new THREE.Vector3();
    this.stats = this._newStats();
    this.w.props = this;
  }
  _newStats() { return { felled: 0, crushed: 0, cut: 0, staked: 0, lit: 0, pushed: 0, smashed: 0, lured: 0, arrowBlocked: 0, coverBlocks: 0, valueLost: 0, valueGained: 0, flintUsed: 0, flintFound: 0, logs: 0, guardShrink: 0 }; }
  get log() { return this.events; }

  // ---------------- 每局开局 ----------------
  clear() { this.fires.length = 0; this.falling.length = 0; this.traps.length = 0; for (const s of this.fireSrc) s.intensity = 0; }
  reset() {
    const w = this.w, g = this.g;
    this.list.length = 0; this.trees.length = 0; this.bams.length = 0; this.conts.length = 0; this.traps.length = 0; this.fires.length = 0; this.falling.length = 0;
    this.byOwn.clear(); this.events = []; this.stats = this._newStats();
    for (const s of this.fireSrc) s.intensity = 0;
    const rectOf = new Map();
    for (const s of w.solids) if (s.own) rectOf.set(s.own, s);
    TREES.forEach((t, i) => {
      const p = { type: 'tree', x: t.x, z: t.z, r: t.r, h: t.h, rot: t.rot, hp: TREE_HP, state: 'stand', own: 'tree' + i, idx: i, rect: rectOf.get('tree' + i) || null, sight: null };
      this.trees.push(p); this.list.push(p);
    });
    (w.layout.bamboo || []).forEach((q, i) => {
      const p = { type: 'bamboo', x: q.x, z: q.z, r: 0.45, hp: BAM_HP, state: 'stand', own: 'b' + i, kind: 'core', i, stake: i, rect: rectOf.get('b' + i) || null, hit: null, charges: 0 };
      this.bams.push(p); this.list.push(p);
    });
    OUTER_BAMBOO.forEach((q, j) => {
      const p = { type: 'bamboo', x: q.x, z: q.z, r: 0.45, hp: BAM_HP, state: 'stand', own: 'ob' + j, kind: 'outer', i: j, stake: N_BAMBOO + j, rect: rectOf.get('ob' + j) || null, hit: null, charges: 0 };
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
    const S = this.w.solids, i = prop.rect ? S.indexOf(prop.rect) : -1;
    if (i >= 0) S.splice(i, 1);
    prop.rect = rect; if (rect) S.push(rect);
  }
  _setSight(prop, rect) {
    const S = this.w.sight, i = prop.sight ? S.indexOf(prop.sight) : -1;
    if (i >= 0) S.splice(i, 1);
    prop.sight = rect; if (rect) S.push(rect);
  }
  // 碰撞体变了：只重算这一小块寻路网格
  _nav(a, b) {
    const r = b ? { x0: Math.min(a.x0, b.x0), z0: Math.min(a.z0, b.z0), x1: Math.max(a.x1, b.x1), z1: Math.max(a.z1, b.z1) } : a;
    this.w.nav.rebuild(this.w.solids, r);
  }
  _ev(type, x, z, extra) { this.events.push(Object.assign({ type, x: +x.toFixed(2), z: +z.toFixed(2), t: +this.g.raidT.toFixed(2) }, extra || {})); }

  // ---------------- 响声 / 火光：把没警觉的敌人引过去看 ----------------
  _lure(x, z, R, why) {
    const g = this.g; let n = 0;
    for (const e of g.enemies) {
      if (e.dead || e.alert || e.kind === 'boss') continue;
      if (Math.hypot(e.x - x, e.z - z) > R) continue;
      e.state = 'sus'; e.stateT = 0; e.invest = true; e.lastX = x; e.lastZ = z; e.mark = '?'; e.wait2 = 0; e.path = null; n++;
    }
    this.stats.lured += n; if (n) this._ev(why || 'lure', x, z, { n });
    return n;
  }
  noise(x, z, base, why) { return this._lure(x, z, base * this.g.diff.noise, why || 'noise'); }

  // ---------------- 刀砍：砍树 / 砍竹 / 打翻箱子 ----------------
  /* 主角这一刀扫到的物件。返回打中了几件 */
  hit(x, z, yaw, reach, half, heavy) {
    const g = this.g; let n = 0;
    for (const p of this.list) {
      if (p.state !== 'stand') continue;
      const dx = p.x - x, dz = p.z - z, d = Math.hypot(dx, dz);
      if (d > reach + p.r) continue;
      if (d > 1.6 + p.r && Math.abs(angDiff(yaw, Math.atan2(dx, dz))) > half) continue;
      if (p.type === 'tree') { p.hp -= heavy ? 3 : 1; n++; g.fx.burst(p.x, 1.2, p.z, 6, COL.wood, 4, 0.3, 0.14); g.audio.sfx('hit', 0); if (p.hp <= 0) this._fell(p, x, z); else g.ui.float('砍树', p.x, 2.2, p.z, 'loot r0'); }
      else if (p.type === 'bamboo') { p.hp -= heavy ? 2 : 1; n++; g.fx.burst(p.x, 1.0, p.z, 6, COL.leaf, 4, 0.3, 0.14); g.audio.sfx('hit', 0); if (p.hp <= 0) this._cut(p); }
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
      g.ui.float('砸中', e.x, 2.6 * e.scale, e.z, 'perfect');
      if (g._damage(e, dmg, f.dx, f.dz, true, false, 0, false)) crushed++;
    }
    this.stats.crushed += crushed;
    this._ev('log', p.x, p.z, { len: +(rect ? Math.max(rect.x1 - rect.x0, rect.z1 - rect.z0) : 0).toFixed(2), crushed, sight: !!rect });
    g.audio.sfx('slam'); g.cam.shake = Math.max(g.cam.shake, 0.5);
    g.fx.shock(p.x + f.dx * len * 0.5, p.z + f.dz * len * 0.5, 0.4, 2.6, 0.4, [0.6, 0.5, 0.4]);
    g.fx.puff(p.x + f.dx * len * 0.5, 0.4, p.z + f.dz * len * 0.5, 8, COL.dust, 3.4, 0.9, 1.4, 0.5);
    this.noise(p.x, p.z, 10, 'noise');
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
    g.ui.float('竹签阵', p.x, 2.0, p.z, 'loot r1'); g.audio.sfx('click');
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
        g.ui.float('踩中竹签', e.x, 2.4 * e.scale, e.z, 'perfect'); g.audio.sfx('hit', 1);
        g.fx.burst(p.x, 0.4, p.z, 8, COL.leaf, 5, 0.3, 0.16);
        g._damage(e, D.trapDmg, nx, nz, true, false, 0, false);
        this._ev('stake', p.x, p.z, { who: e.kind, left: p.charges });
        if (p.charges <= 0) { p.state = 'spent'; this.w.setStake(p.stake, this.w._zero); this.traps.splice(i, 1); break; }
      }
    }
  }

  // ---------------- 容器：打翻 / 推走 / 点火 ----------------
  _smash(p) {
    const g = this.g, w = this.w, c = p.c;
    if (p.state !== 'stand') return false;
    if (c.lock) { g.ui.hint('上锁的箱子砸不开：得先找到铜钥匙', 2); g.audio.sfx('block'); return false; }   // 不许靠砸绕过钥匙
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
    got.forEach((id, i) => g.ui.float('+ ' + ITEMS[id].n, p.x, 1.5 + i * 0.42, p.z, 'loot r' + ITEMS[id].r));
    if (lost.length) g.ui.float('摔碎 ' + lost.length + ' 件', p.x, 2.2 + got.length * 0.42, p.z, 'hurt');
    if (full.length) g.ui.hint('行囊满了：' + full.length + ' 件留在碎箱里，回头再翻', 2.2);
    g.ui.bagDirty = true; g.audio.sfx('block'); g.audio.sfx('hit', 2);
    g.fx.burst(p.x, 0.6, p.z, 14, COL.wood, 6, 0.4, 0.2); g.cam.shake = Math.max(g.cam.shake, 0.3);
    this._ev('smash', p.x, p.z, { kind: c.kind, got: got.length, lost: lost.length, lostV, gotV, full: full.length });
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
    if (blocked()) { g.ui.hint('推不动：前面有东西挡着', 1.6); g.audio.sfx('block'); return false; }
    const old = p.rect;
    this._setRect(p, null); this._setSight(p, null);
    p.x = c.x = nx; p.z = c.z = nz; c.mesh.position.set(nx, 0, nz);
    p.rect = { x0: nrect.x0, z0: nrect.z0, x1: nrect.x1, z1: nrect.z1, h: 0.8, sight: true, own: null };
    p.sight = p.rect; w.solids.push(p.rect); w.sight.push(p.rect);
    p.pushed = true; this.stats.pushed++;
    this._nav(old || p.rect, p.rect);
    g.audio.sfx('block'); g.fx.puff(nx, 0.3, nz, 5, COL.dust, 2.4, 0.6, 0.9, 0.4);
    g.ui.float('掩体', nx, 1.9, nz, 'loot r1');
    this._ev('push', nx, nz, { kind: c.kind });
    this.noise(nx, nz, 6, 'noise');
    return true;
  }

  // ---------------- 点火 ----------------
  _ignite(p) {
    const g = this.g, h = g.hero;
    if (h.flint <= 0) { g.ui.hint('没有火折子了（搜木箱 / 兵器架 / 宝箱可能摸得到）', 2.2); g.audio.sfx('block'); return false; }
    h.flint--; this.stats.flintUsed++;
    const dur = p.type === 'bamboo' ? 12 : 14;
    p.state = 'burn';
    const f = { x: p.x, z: p.z, t: 0, dur, p, tick: 0, relure: 3 };
    this.fires.push(f); this.stats.lit++;
    if (p.type === 'cont') {   // 箱子里的货烧掉（先搜后烧就没损失）
      const c = p.c, all = c.loot.concat(c.left);
      const v = all.reduce((s, id) => s + (ITEMS[id] ? ITEMS[id].v : 0), 0);
      if (all.length) { this.stats.valueLost += v; g.ui.float('烧毁 ' + all.length + ' 件', p.x, 2.4, p.z, 'hurt'); }
      c.loot = []; c.left = []; c.done = true; c.counted = true; c.smashed = true; this.w.smashContainer(c);   // 烧完只剩一地碎木
    } else this.w.setBam(p.kind, p.i, true);
    g.audio.sfx('wind'); g.audio.sfx('boom'); g.gfx.flash = Math.max(g.gfx.flash, 0.35);
    g.ui.float('点火', p.x, 2.4, p.z, 'perfect');
    this._ev('ignite', p.x, p.z, { kind: p.type, dur });
    const n = this._lure(p.x, p.z, 18 * g.diff.lure, 'lure');
    g._tip('fire', '火光会把附近的敌人引过来看：趁他们离岗，绕过去或动手');
    return true;
  }
  _fireTick(dt) {
    const g = this.g, h = g.hero;
    for (let i = this.fires.length - 1; i >= 0; i--) {
      const f = this.fires[i]; f.t += dt; f.tick -= dt; f.relure -= dt;
      if (f.relure <= 0) { f.relure = 3; this._lure(f.x, f.z, 18 * g.diff.lure, 'lure'); }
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
      if (p.type === 'tree' ? p.state !== 'stand' : (p.type === 'bamboo' ? (p.state !== 'stand' && p.state !== 'stake') : p.state !== 'stand' && p.state !== 'cover')) continue;
      const d = Math.hypot(p.x - hx, p.z - hz);
      if (d < bd) { bd = d; best = p; }
    }
    return best;
  }
  /* 主角按了「用」。返回做了什么（给提示 / 测试用） */
  use() {
    const g = this.g, h = g.hero;
    if (g.state !== 'raid' || h.state === 'dead') return 'none';
    const p = this.nearest(h.x, h.z, 2.4);
    if (!p) { g.ui.hint('附近没有能用的东西（箱子可推 / 竹丛可点）', 1.6); return 'none'; }
    if (p.type === 'tree') { g.ui.hint('枯树要拿刀砍倒：倒下能砸人、挡箭、挡视线', 2.2); g.audio.sfx('block'); return 'tree'; }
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
    this._trapTick(dt);
    this._fireTick(dt);
  }
  // 画火光（由 World.update 在贴地光斑的 begin / end 之间调用）
  draw(D, gfx, t) {
    for (let i = 0; i < this.fireSrc.length; i++) {
      const f = this.fires[i], s = this.fireSrc[i];
      if (!f) { s.intensity = 0; continue; }
      const k = Math.min(1, f.t / 0.4) * Math.min(1, (f.dur - f.t) / 0.8), fl = 0.8 + 0.14 * Math.sin(t * 13 + i) + 0.06 * Math.sin(t * 29.3 + i * 2);
      s.x = f.x; s.z = f.z; s.intensity = 26 * k * fl;
      gfx.glows.add(f.x, 0.7, f.z, 1.4 * fl, 2.3, 1.0, 0.5, 0.12, 0.8 * k); gfx.glows.add(f.x, 1.7, f.z, 4.4, 4.8, 1.0, 0.42, 0.1, 0.3 * k * fl);
      gfx.glows.add(f.x + 0.1 * Math.sin(t * 9), 0.55 + 0.15 * Math.sin(t * 13), f.z, 0.7, 1.3, 1.0, 0.9, 0.6, 0.8 * k);
      D.add(f.x, f.z, 5.5, 1.0, 0.45, 0.15, 0.5 * k * fl);
    }
    for (const p of this.traps) if (p.state === 'stake') D.add(p.x, p.z, 1.5, 0.55, 0.75, 0.45, 0.16);
  }
  // 这一箭是不是被「倒木 / 推过的箱子」挡下的（给实测计数用）
  coverAt(x, z, m) {
    m = m || 0;
    for (const p of this.trees) if (p.state === 'log' && p.rect && x > p.rect.x0 - m && x < p.rect.x1 + m && z > p.rect.z0 - m && z < p.rect.z1 + m) return true;
    for (const p of this.conts) if (p.sight && x > p.sight.x0 - m && x < p.sight.x1 + m && z > p.sight.z0 - m && z < p.sight.z1 + m) return true;
    return false;
  }
  count(type, state) { let n = 0; for (const p of this.list) if (p.type === type && p.state === state) n++; return n; }
}

// 角度差（与 game.js 的 angDiff 同口径；这里单独一份，免得物件系统反过来依赖 game.js 造成循环引用）
function angDiff(a, b) { const TAU = Math.PI * 2; let d = (b - a) % TAU; if (d > Math.PI) d -= TAU; else if (d < -Math.PI) d += TAU; return d; }
