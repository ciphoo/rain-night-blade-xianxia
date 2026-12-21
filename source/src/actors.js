import * as THREE from 'three';
import { CharLib } from './chars.js';
import { HERO_ATK, HERO_HEAVY, EK } from './sim/combat.js';

export { CharLib };
// 招式帧表与敌人参数表搬到 sim/combat.js（纯数据，服务端与客户端共用）；
// 这里原样再导出，老调用点（game.js 等）不用改。
export { HERO_ATK, HERO_HEAVY, EK };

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
