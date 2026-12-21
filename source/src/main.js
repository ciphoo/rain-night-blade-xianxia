import { Gfx } from './gfx.js';
import { World } from './map.js';
import { FX } from './fx.js';
import { UI } from './ui.js';
import { Audio } from './audio.js';
import { Game } from './game.js';
import { CharLib } from './actors.js';
import { IsoCam } from './iso.js';
import { ITEMS, LOOT, rollLoot, sellPrice, marketOf, shopOf, barterOf, barter, buyLimited, TALENTS, TALENT_COST, SETS, rowsOf, learnTalent, respecTalents, statsOf, BLDS, KITS, GOALS, BLD_IDS, GOV_IDS, upgradeBld, nextBld, setKit, kitOf, kitUnlocked, goalsOf, countOf, defaultMeta, recommendKit, recommendBld, loadMeta, saveMeta, resetMeta } from './sim/items.js';
import { genLayout, validate, ZONE_K, zoneOf } from './sim/layout.js';
import { VP, CANVAS, watch, getMode, setMode, loadMode, applyCamera } from './vp.js';
import { installZoomGuard } from './zoom.js';
import { MP } from './mp.js';
import { Account } from './account.js';

const canvas = document.getElementById('c');
const gfx = new Gfx(canvas);
/* iOS Safari 连点缩放 / 双指捏合：装上拦截（统计挂在 window.__zoom） */
installZoomGuard();
/* 刘海适配：营帐页里选的方案（满幅偏移 / 整块避让）记在 localStorage，读出来立刻生效 */
loadMode();
const cam = new IsoCam(gfx.camera);
// 等轴相机自己管视场角：Gfx 的 resize 之后改回 30°
// 宽高比用「画布矩形」（Safari 工具栏展开时画布按布局视口铺满，见 vp.js）
const rz = gfx.resize.bind(gfx);
gfx.resize = () => { rz(); cam.resize(CANVAS.w / CANVAS.h); applyCamera(cam.cam); if (gfx.scene.fog) gfx.scene.fog.density = 0.011 * cam.fogK; };
gfx.resize();
/* 画质：营帐页选的档位记在 localStorage，下次打开直接生效（没选过就是自动） */
const QKEY = 'rainblade25d.q';
try { const k = localStorage.getItem(QKEY); if (k === '0' || k === '1' || k === '2') gfx.setQuality(+k, false); } catch (e) { /* 读不了就按自动 */ }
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
const game = new Game(gfx, world, fx, ui, audio, lib, cam);
ui.game = game;

/* 账号：登录之后局外进度（寨志 / 仓库 / 行囊 / 银两 / 升级）跟着账号走，不再锁在这台设备上。
   之前登录过的（token 还在）会自动续上，并把云端那份档换进游戏。 */
const account = new Account();
ui.account = account;
account.onchange = () => { if (ui.acctPaint) ui.acctPaint(); };
// ready：自动续上登录的 promise（联机模式要等它，免得结算的时候还没挂上账号）
account.ready = account.init().then((u) => { if (u) game.reloadMeta(); return u; }).catch(() => null);

/* 联机副本：地址栏加 ?mp（可带 &room=房号）就走联机模式，单机那套逻辑不启动 */
const Q = new URLSearchParams(location.search);
const MPMODE = Q.has('mp');
const mp = MPMODE ? new MP(gfx, world, fx, ui, audio, lib, cam, {
  room: Q.get('room') || 'rain',
  name: Q.get('name') || '',
  url: Q.get('ws') || '',
  account,                                  // 结算写回账号存档用
  onSave: () => game.reloadMeta()           // 存档变了刷新一下（联机结算之后）
}) : null;

let paused = false;
const wake = () => audio.resume();
ui.on = {
  start: () => { wake(); audio.sfx('click'); game.toCamp(); },
  go: (diff) => { wake(); audio.sfx('drum'); game.startRaid(diff, { bribe: ui.bribe }); },
  camp: () => { wake(); game.toCamp(); },
  click: () => audio.sfx('click'),
  mute: () => { audio.setMuted(!audio.muted); return audio.muted; },
  quality: (k) => { const auto = k === 'auto'; gfx.setQuality(auto ? gfx.q : +k, auto); try { localStorage.setItem(QKEY, auto ? 'auto' : String(gfx.q)); } catch (e) { /* 存不了就算了 */ } },
  notch: (m) => { setMode(m); gfx.resize(); ui.relayout(); },
  pause: (p) => { paused = p === undefined ? !paused : p; ui.setPause(paused); last = -1; }
};
audio.music('m_title');

/* 可视视口变了（Safari 工具栏展开/收起、旋屏、刘海方向变）→ 重排渲染与界面 */
watch(() => { gfx.resize(); ui.relayout(); });

let last = -1, frames = 0;
window.__err = ''; window.__errs = [];
// 逻辑推进（不渲染）：真实帧、机器人测试、截图都走这一条路径
function logic(rdt) {
  if (!(rdt >= 0)) rdt = 0;   // rAF 时间戳可能早于初始化结束，绝不能让时间倒流
  // 第七批：雾密度跟着镜头距离走（镜头拉远 / 营地拉近，地面观感都不变）
  if (gfx.scene.fog) gfx.scene.fog.density = 0.011 * cam.fogK / cam.zoom;
  gfx.glows.begin(); gfx.mist.begin(); fx.ink.begin();
  let dt, focus, hero;
  if (mp) { mp.update(rdt, rdt); dt = mp.dt; focus = mp.focus; hero = mp.local || { x: focus.x, z: focus.z }; }
  else { game.update(rdt); dt = game.dt; focus = game.focus; hero = game.hero; }
  ui.frame(rdt);
  gfx.update(dt, focus, rdt);
  world.update(dt, gfx.time, focus, hero, mp ? world.containers : game.containers);
  fx.update(dt);
  game.stains.update(dt);
  gfx.glows.end(); gfx.mist.end(); fx.ink.end();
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
  gfx, world, fx, ui, audio, game, lib, cam, ITEMS, mp, account,
  // 第三批实测用：经济 / 布局模块的纯函数（状态只读，测试自己造数据）
  M: { LOOT, rollLoot, sellPrice, marketOf, shopOf, barterOf, barter, buyLimited, TALENTS, TALENT_COST, SETS, rowsOf, learnTalent, respecTalents, statsOf, genLayout, validate, ZONE_K, zoneOf,
    BLDS, KITS, GOALS, BLD_IDS, GOV_IDS, upgradeBld, nextBld, setKit, kitOf, kitUnlocked, goalsOf, countOf, defaultMeta, recommendKit, recommendBld,
    loadMeta, saveMeta, resetMeta },
  q: (i) => gfx.setQuality(i, false), frames: () => frames, pause: (p) => { paused = p; },
  // 第五批：刘海适配方案（营帐页可切）+ 当前几何（画布矩形 / 被遮住的边 / 相机偏移）
  notch: {
    get: getMode, set: (m) => { ui.on.notch(m); return getMode(); },
    canvas: () => Object.assign({}, CANVAS), vp: () => Object.assign({}, VP),
    view: () => { const c = gfx.camera; return c.view ? { enabled: c.view.enabled, fullW: c.view.fullWidth, fullH: c.view.fullHeight, x: c.view.offsetX, y: c.view.offsetY, w: c.view.width, h: c.view.height } : null; }
  },
  // 第八批：警戒 / 压力导演 / 可见判定层的只读观测（实测用）
  B8: {
    alarm: () => Object.assign({}, game.alarm),
    dir: () => ({ wave: game.dir.wave, maxWaves: game.dir.maxWaves, spawned: game.dir.spawned, nextAt: game.dir.nextAt, gap: game.dir.gap, tier: game.dir.tier, peak: game.dir.peak, pressure: game.dir.pressure, log: game.dir.log.slice() }),
    pressure: () => game._pressure(),
    bagVal: () => game._bagVal(),
    previews: () => game.props.previewList().map((p) => ({ kind: p.kind, action: p.action, x: p.x, z: p.z, r: p.r, n: p.caught.length, caught: p.caught.map((e) => ({ x: +e.x.toFixed(2), z: +e.z.toFixed(2), kind: e.kind })) })),
    signals: () => game.props.signals.map((s) => ({ kind: s.kind, why: s.why, x: +s.x.toFixed(2), z: +s.z.toFixed(2), r: +s.r.toFixed(2), life: +s.life.toFixed(2), n: s.n, caught: s.caught.map((e) => ({ x: +e.x.toFixed(2), z: +e.z.toFixed(2), kind: e.kind, state: e.state, invest: !!e.invest })) })),
    rings: () => game.props.ringMesh ? { vis: game.props.ringMesh.visible, draw: game.props.ringGeo.drawRange.count, signals: game.props.signals.length, previews: game.props.previews.length } : null
  },
  // 第九批：寨志 / 行装 / 长线志业的只读观测（实测用）
  B9: {
    meta: () => JSON.parse(JSON.stringify(game.meta)),
    bld: () => Object.assign({}, game.meta.bld),
    kit: () => ({ saved: game.meta.kit, active: kitOf(game.meta), used: game.kitUsed }),
    gov: () => Object.assign({}, game.meta.gov),
    goals: () => goalsOf(game.meta),
    next: (id) => nextBld(game.meta, id),
    kitUnlocked: (k) => kitUnlocked(game.meta, k),
    inRaid: () => ({ kit: game.kitUsed, flint: game.hero.flint, scout: game.scout, exOpenAt: game.exOpenAt, reviveUsed: game.reviveUsed,
      marks: game.scout ? game.containers.filter((c) => !c.done && (c.kind === 'chest' || c.kind === 'vault')).map((c) => ({ kind: c.kind, x: +c.x.toFixed(1), z: +c.z.toFixed(1) })) : [],
      bag: game.bag.items.map((i) => i.id), bagVal: (() => { let v = 0; for (const it of game.bag.items) { const d = ITEMS[it.id]; if (d && d.c === 'val') v += d.v; } return v; })() }),
    secret: () => ({ open: !!game.world.secretOpen, lock: game.world.extracts.find((x) => x.need) ? game._exLock(game.world.extracts.find((x) => x.need)) : null })
  },
  snap: () => { tick(0.016); return canvas.toDataURL('image/jpeg', 0.92); },
  step: (dt) => logic(dt),
  sim: (sec, step) => { const s = step || 1 / 60, n = Math.round(sec / s); for (let i = 0; i < n; i++) logic(s); return game.state; }
};