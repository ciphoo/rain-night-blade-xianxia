import { Gfx } from './gfx.js';
import { World } from './world.js';
import { FX } from './fx.js';
import { UI } from './ui.js';
import { Audio } from './audio.js';
import { Game } from './game.js';
import { CharLib } from './actors.js';
import * as THREE from 'three';

const canvas = document.getElementById('c');
const gfx = new Gfx(canvas);
const world = new World(gfx);
const fx = new FX(gfx);
const ui = new UI(gfx);
const ASSETS = window.__ASSETS || {};
const audio = new Audio(ASSETS);

// 角色库：assets/chars.bin 在构建时以 data URL 内联，这里解码成 ArrayBuffer
function dataUrlToBuffer(url) {
  const b64 = url.slice(url.indexOf(',') + 1), bin = atob(b64), n = bin.length, u8 = new Uint8Array(n);
  for (let i = 0; i < n; i++) u8[i] = bin.charCodeAt(i);
  return u8.buffer;
}
const lib = new CharLib(dataUrlToBuffer(ASSETS.chars));
const game = new Game(gfx, world, fx, ui, audio, lib);
world.build(0);

let paused = false;
const wake = () => audio.resume();
ui.on = {
  atk: () => { wake(); game.heroAttack(); },
  dash: () => { wake(); game.heroDash(); },
  ult: () => { wake(); game.heroUlt(); },
  start: () => { wake(); audio.sfx('click'); game.startRun(); },
  retry: () => { wake(); game.retryAct(); },
  again: () => { wake(); game.startRun(); },
  click: () => audio.sfx('click'),
  mute: () => { audio.setMuted(!audio.muted); return audio.muted; },
  pause: (p) => { paused = p === undefined ? !paused : p; ui.setPause(paused); last = -1; },
  enter: () => { if (game.state === 'title') ui.on.start(); }
};

let last = -1, frames = 0;
window.__err = ''; window.__errs = [];
// 逻辑推进（不渲染）：真实帧、机器人测试、截图都走这一条路径
function logic(rdt) {
  if (!(rdt >= 0)) rdt = 0;   // rAF 时间戳可能早于初始化结束，绝不能让时间倒流
  gfx.glows.begin(); gfx.mist.begin(); world.decals.begin(); fx.ink.begin();
  game.update(rdt);
  ui.frame(rdt);
  gfx.update(game.dt, game.focus, rdt);
  world.update(game.dt, gfx.time, game.focus); fx.update(game.dt);
  gfx.glows.end(); gfx.mist.end(); world.decals.end(); fx.ink.end();
}
function tick(rdt) { logic(rdt); gfx.render(rdt); frames++; }
function frame(now) {
  if (last < 0) last = now;
  const rdt = Math.min(0.05, Math.max(0, (now - last) / 1000)); last = now;
  if (!paused) {
    try { tick(rdt); } catch (e) { const s = String(e && e.stack || e); if (window.__errs.length < 5 && !window.__errs.includes(s)) { window.__errs.push(s); window.__err = s; } }
  }
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);

/* 调试 / 自动化测试钩子 */
window.__G = {
  THREE, gfx, world, fx, ui, audio, game, lib, rig: game.rig, focus: game.focus, cam: game.cam,
  setAct: (a) => world.build(a), q: (i) => gfx.setQuality(i, false),
  frames: () => frames, pause: (p) => { paused = p; },
  snap: () => { tick(0.016); return canvas.toDataURL('image/jpeg', 0.92); },
  /* 推进一步逻辑（不渲染） */
  step: (dt) => logic(dt),
  sim: (sec, step) => { const s = step || 1 / 60, n = Math.round(sec / s); for (let i = 0; i < n; i++) logic(s); return game.state; }
};