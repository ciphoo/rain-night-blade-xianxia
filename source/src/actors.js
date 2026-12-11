import * as THREE from 'three';
import { CharLib } from './chars.js';

export { CharLib };

// ============================================================
// 角色桥接：Char（模型 + 骨骼动画 + 布料）→ 玩法层
// 片段时间一律是「片段自身时间」，真实时间 = (片段时间 - start) / speed
// ============================================================

// 主角三段连斩：A 横斩 → B 反手 → C 回旋重斩
export const HERO_ATK = [
  { clip: 'Sword_Regular_A', start: 0.0, speed: 1.5, hit: 0.25, dur: 0.36, cancel: 0.22, reach: 3.0, half: 1.35, dmg: 1, heavy: false },
  { clip: 'Sword_Regular_B', start: 0.0, speed: 1.5, hit: 0.27, dur: 0.38, cancel: 0.24, reach: 3.0, half: 1.35, dmg: 1, heavy: false },
  { clip: 'Sword_Regular_C', start: 0.42, speed: 1.25, hit: 0.655, dur: 0.6, cancel: 0.42, reach: 3.4, half: 1.7, dmg: 2, heavy: true }
];
// 蓄力重击：按住「斩」蓄力、松开打出。伤害倍率按蓄力程度在 2.0–3.4 之间（见 game.js 的 _startHeavy），比第三刀打得更远更宽
export const HERO_HEAVY = { clip: 'Sword_Regular_C', start: 0.42, speed: 1.25, hit: 0.655, dur: 0.62, cancel: 0.46, reach: 3.9, half: 1.9, dmg: 2, heavy: true };

// 敌人：待机 / 移动 / 攻击（hit = 命中所在片段时间，end = 收招所在片段时间）
export const EK = {
  bandit: { idle: 'Sword_Idle', run: 'Jog_Fwd_Loop', runK: 1.05, atk: { clip: 'Sword_Attack', start: 0.05, speed: 0.65, hit: 0.41, end: 0.8 }, r: 0.5, hp: 3 },
  shield: { idle: 'Idle_Shield_Loop', run: 'Jog_Fwd_Loop', runK: 0.85, over: 'Idle_Shield_Loop', atk: { clip: 'Shield_Dash_RM', start: 0, speed: 0.18, hit: 0.15, end: 0.64 }, r: 0.6, hp: 5 },
  archer: { idle: 'Idle_Loop', run: 'Walk_Loop', runK: 1.25, r: 0.5, hp: 2 },
  gunner: { idle: 'Idle_Loop', run: 'Walk_Loop', runK: 1.25, atk: { clip: 'OverhandThrow', start: 0, speed: 0.76, hit: 0.38, end: 0.78 }, r: 0.5, hp: 3 },
  boss: { idle: 'Sword_Idle', run: 'Walk_Loop', runK: 0.95, r: 1.3, hp: 150 }
};

const _a = new THREE.Vector3(), _b = new THREE.Vector3();

export class Actor {
  constructor(lib, kind) {
    this.c = lib.make(kind); this.kind = kind;
    this.P = this.c.group; this.scale = this.c.scale;
    this.x = 0; this.y = 0; this.z = 0; this.yaw = 0;
    this.hasBlade = !!this.c.weapon;
  }
  play(name, o) { this.c.anim.play(name, o); }
  over(name, o) { this.c.anim.over(name, o); }
  clearOver(fade) { this.c.anim.clearOver(fade); }
  get time() { return this.c.anim.base.t; }
  setSpeed(v) { this.c.anim.base.speed = v; }
  setFlash(v) { this.c.setFlash(v); }
  // dt：游戏时间（顿帧时接近 0）；rdt：真实时间（布料照常飘）
  update(dt, rdt) {
    this.P.position.set(this.x, this.y, this.z); this.P.rotation.y = this.yaw;
    this.c.update(dt, rdt === undefined ? dt : rdt);
  }
  tip(out) { return this.c.tip(out || _a); }
  base(out) { return this.c.base(out || _b); }
  dispose() { this.c.dispose(); }
}
