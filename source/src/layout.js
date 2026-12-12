import { Nav } from './nav.js';

// ============================================================
// 布局：静态碰撞体（永远不变）+ 每局随机布局（出生点 / 撤离点 / 容器 / 路障 / 敌人 / 事件 / 竹丛）+ 自动校验
// 纯 JS：不依赖 three.js，Node 里能直接跑（scripts/t_layout.mjs 用它跑上千个种子）
// 坐标：X 东、Z 南；寨墙在 z = -12。碰撞体是轴对齐矩形 {x0,z0,x1,z1,h,sight}
// ============================================================
export const HALF = 36, FORT_Z = -12, WALK = 34.4, NAV_RAD = 0.42;
export const START = { x: 0, z: 31.5 };   // 标题 / 营地时主角站的地方
export const SPAWNS = [{ x: -32, z: 33 }, { x: 32, z: 33 }];   // 手写基线布局的出生点
export const N_CONT = 29, N_BAMBOO = 110, MAX_TRY = 6;

export function mulberry(seed) { let a = seed >>> 0; return () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
const shuffle = (a, R) => { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(R() * (i + 1)); const t = a[i]; a[i] = a[j]; a[j] = t; } return a; };
function segDist(px, pz, a, b) {
  const vx = b[0] - a[0], vz = b[1] - a[1], wx = px - a[0], wz = pz - a[1], l2 = vx * vx + vz * vz || 1;
  const t = Math.max(0, Math.min(1, (wx * vx + wz * vz) / l2));
  return Math.hypot(px - (a[0] + vx * t), pz - (a[1] + vz * t));
}

// ---------------- 静态碰撞体（第三批前 map.js _layout 的前半段，原样搬过来） ----------------
const ROCKS = [[-9, 20, 1.2], [9, 26, 1.0], [-26, 14, 1.3], [24, 30, 1.1], [2, 14, 0.9], [-14, 31, 1.0], [27, 19, 1.2], [-27, 24, 0.9]];
function buildStatic() {
  const S = [], sight = [];
  const add = (x0, z0, x1, z1, h, sg) => { const s = { x0, z0, x1, z1, h, sight: !!sg }; S.push(s); if (sg) sight.push(s); return s; };
  const W = FORT_Z;
  // ---- 黑风寨 ----
  add(-20.4, W - 0.4, -3, W + 0.4, 3.4, 1); add(3, W - 0.4, 20.4, W + 0.4, 3.4, 1);
  add(-20.4, -22, -19.6, W + 0.4, 3.4, 1); add(-20.4, -34.4, -19.6, -25, 3.4, 1);      // 西墙在 z∈[-25,-22] 有一段塌了
  add(19.6, -34.4, 20.4, W + 0.4, 3.4, 1); add(-20.4, -34.4, 20.4, -33.6, 3.4, 1);
  add(-5.4, W - 1.2, -3, W + 1.2, 5.2, 1); add(3, W - 1.2, 5.4, W + 1.2, 5.2, 1);          // 门楼
  add(-8, -32, 8, -25, 5, 1);                 // 聚义厅
  add(11.5, -32.2, 17.5, -27.5, 3.4, 1);      // 宝库
  add(15.6, -15.8, 18.6, -12.8, 6, 1);        // 望楼
  for (const z of [-18.5, -14.5, -24.5, -20.5]) for (const x of [-16, -10.5]) add(x - 0.18, z - 0.18, x + 0.18, z + 0.18, 2.6, 0);
  add(-0.45, -18, 0.45, -17.1, 0.6, 0);       // 篝火
  add(-6.9, -22.9, -6.1, -22.1, 1.2, 0); add(6.1, -22.9, 6.9, -22.1, 1.2, 0);              // 火盆
  for (const x of [-7, -3.5, 0, 3.5, 7]) add(x - 0.32, -24.62, x + 0.32, -23.98, 4.2, 0); // 厅前柱
  add(10.4, -21.6, 13, -20.2, 1.3, 0);        // 货堆
  // ---- 荒村 ----
  add(-16, -1, -8, 5, 3.2, 1);                // 民居甲
  add(7.5, 0, 14.5, 6, 3.2, 1);               // 民居乙
  add(9.5, -9, 16.5, -3, 3.2, 1);             // 民居丁
  add(-17, -9.5, -9, -9, 2.2, 1); add(-17, -9.5, -16.5, -4.5, 1.6, 1);                     // 残垣丙（能进）
  add(-17, -5, -14.2, -4.5, 1.8, 1); add(-11.8, -5, -9, -4.5, 1.8, 1);
  add(-9.5, -9.5, -9, -7.2, 2.0, 1); add(-9.5, -5.8, -9, -4.5, 1.4, 1);
  add(-0.85, -2.85, 0.85, -1.15, 1.0, 0);     // 井
  add(1, 2.3, 4, 3.5, 1.0, 0);                // 货摊
  add(-5, -6.6, -1.5, -6.1, 1.1, 0); add(4.5, -9.4, 7.5, -8.9, 1.2, 0);                    // 矮墙
  add(-4.4, 5.4, -2.4, 6.8, 1.0, 0);          // 板车
  add(18.6, -1.6, 19.6, -0.6, 5, 0);          // 枯树
  // ---- 竹林 ----
  add(-21.2, 18.8, -18.8, 21.2, 2.4, 1);      // 土地庙
  for (const [x, z] of [[15, 20.5], [18.5, 20.5], [15, 23.5], [18.5, 23.5]]) add(x - 0.15, z - 0.15, x + 0.15, z + 0.15, 2.2, 0);
  add(-6.9, 27.4, -5.1, 28.6, 1.0, 0);        // 弃车
  for (const [x, z, r] of ROCKS) add(x - r * 0.75, z - r * 0.75, x + r * 0.75, z + r * 0.75, r, r > 1.15 ? 1 : 0);
  return { solids: S, sight, rocks: ROCKS };
}
export const STATIC = buildStatic();

/* 固定光源（第三批前 map.js _layout 的 L() 列表里不随布局走的那些）。两个撤离点的灯、起火点、巡夜灯笼是动态的，见 World.applyLayout */
export const LIGHTS = [
  { x: -3.6, y: 2.7, z: -10.5 }, { x: 3.6, y: 2.7, z: -10.5 },
  { x: -6.5, y: 1.5, z: -22.5, color: 0xff8a3a, intensity: 22 }, { x: 6.5, y: 1.5, z: -22.5, color: 0xff8a3a, intensity: 22 },
  { x: 0, y: 0.7, z: -17.55, color: 0xff9040, intensity: 24 },
  { x: -5, y: 3.3, z: -24.2, color: 0xffb060, intensity: 12, flame: false }, { x: 5, y: 3.3, z: -24.2, color: 0xffb060, intensity: 12, flame: false },
  { x: 17.4, y: 2.7, z: -17.4 }, { x: -17.6, y: 2.7, z: -16.5 },
  { x: -7.4, y: 2.5, z: -2.2 }, { x: 6.9, y: 2.5, z: -1.2 }, { x: -12.9, y: 2.4, z: -3.9 },
  { x: -20, y: 1.5, z: 22.9, color: 0xffc070, intensity: 9, flame: false }, { x: 16.8, y: 0.6, z: 22, color: 0xff9040, intensity: 20 },
  { x: -15, y: 0.8, z: -31, color: 0xff5030, intensity: 7, flame: false }
];

// ---------------- 候选池 ----------------
export const zoneOf = (z) => (z > 9.5 ? 'grove' : z > FORT_Z ? 'village' : 'fort');
// 分区掉落：越靠近黑风寨，珍 / 绝品越容易出（竹林 ×0.5、荒村 ×1、黑风寨 ×1.5）
export const ZONE_K = { grove: 0.5, village: 1, fort: 1.5 };
const KIND = { B: 'basket', S: 'sack', C: 'crate', R: 'rack', J: 'jar', H: 'chest' };
const ZK = { grove: 'BSCJ', village: 'JSCRH', fort: 'CRJSBH' };
const QUOTA = { B: 3, S: 4, C: 8, J: 7, R: 3, H: 3 };   // 加宝库共 29 个，与第三批前的容器数一致
const VAULT = { kind: 'vault', x: 14.5, z: -26.6, lock: true };
/* 寨主院子：寨门（z=-12）与聚义厅（z=-25）之间、寨主（0,-21.6）跟前的那片空地。
   这块地是「寨主战」的擂台，必须保持空旷 —— 随机容器掉在院子中央会把主角卡在箱子里，
   随机路障把院子封死会让寨主够不着人、跳砸落点失效。所以容器和路障都不许进这块地。 */
const ARENA = { x0: -4.5, z0: -23, x1: 4.5, z1: -13 };
const inArena = (x, z) => x > ARENA.x0 && x < ARENA.x1 && z > ARENA.z0 && z < ARENA.z1;
/* 容器候选点（手写基线的 28 个 + 新加的 28 个）。每局按种类配额从这里抽 28 个，种类按分区限制 */
export const CONT_CAND = [
  [-16.6, 21.6], [15.6, 23.2], [-13, -21.4], [-20, 22.4], [-13, -7.4], [5.25, -24.3], [18.2, 21.2], [-12, 5.8], [-10.2, -5.6], [-13, -15.2],
  [-6, 29.4], [6.8, 3], [17.2, -6], [1.6, -3.4], [-5.9, -13.8], [5.9, -13.8], [9.6, -22.4], [17.2, -24.4], [6, 17], [-7.3, 2],
  [11, 6.8], [2.5, 4.2], [5.6, -10.1], [15.6, -19.2], [-5.25, -24.3], [13, -2.3], [11.6, -16.6], [13.6, -16.6],
  [-24, 16], [10, 12], [-12, 14], [22, 16], [3, 24], [-30, 28], [-8, 12], [26, 12], [-18, 6], [-6, -3], [12, -1.6], [20, 3],
  [-20, -2], [6, -6], [-3, -10], [-12, 9], [24, -9], [-18, -13.5], [8, -15], [-9, -27], [9.5, -31], [18.5, -25], [-17.5, -26],
  [0, -14.6], [-6, -18], [6, -17], [14, -18], [-9, -13]
];
const EK = { b: 'bandit', a: 'archer', g: 'gunner', s: 'shield' };
const NEED = { b: 15, a: 5, g: 3, s: 4 };   // 加寨主共 28 个，与第三批前一致
/* 敌人岗位候选：p 站位，k 允许的兵种（b 刀客 a 弓手 g 火罐手 s 盾卫），r 巡逻线，y 站岗朝向 */
const POSTS = [
  { p: [-6, 22], k: 'b', r: [[-6, 22], [5, 19]] }, { p: [6, 23], k: 'b', r: [[6, 23], [-5, 17]] }, { p: [-17, 19.2], k: 'ag', y: 0.6 },
  { p: [14, 26], k: 'b', r: [[14, 26], [22, 18]] }, { p: [-21, 25], k: 'b', r: [[-21, 25], [-12, 27]] },
  { p: [-6, 0], k: 'b', r: [[-6, 0], [-6, -8]] }, { p: [0, 6], k: 'b', r: [[0, 6], [6, -2]] }, { p: [17.5, 2.5], k: 'a', y: -1.2 },
  { p: [-15, -3], k: 'gb', r: [[-15, -3], [-7.5, -3.2]] }, { p: [0, -10.6], k: 'sb', r: [[0, -10.6], [9, -10.8]] },
  { p: [-18.5, -9], k: 'b', r: [[-18.5, -9], [-18.5, 6]] }, { p: [18.2, -9.5], k: 'b', r: [[18.2, -9.5], [18.2, -2.6]] }, { p: [-3.5, -8.2], k: 'a', y: 0.4 },
  { p: [-1.6, -10.6], k: 's' }, { p: [1.9, -10.2], k: 'b', y: 0.2 }, { p: [-8, -15.2], k: 'b', r: [[-8, -15.2], [8, -15.2]] },
  { p: [9.5, -19], k: 'b', r: [[9.5, -19], [9.5, -14.5]] }, { p: [-8.5, -19.5], k: 'a', y: 0.5 }, { p: [7.5, -22.8], k: 'g', y: -0.3 },
  { p: [-4, -22.4], k: 'b' }, { p: [4, -22.4], k: 's' }, { p: [4, -4.5], k: 'b', r: [[4, -4.5], [0, -8]] }, { p: [-2, 8.5], k: 'b', r: [[-2, 8.5], [8, 9.5]] },
  { p: [-12, -16], k: 'b', r: [[-12, -16], [-12, -24]] }, { p: [-5, -19.6], k: 's', r: [[-5, -19.6], [5, -19.6]] }, { p: [13.5, -14.2], k: 'a', y: -1.1 }, { p: [-16, -20], k: 'g', y: 0.8 },
  // ---- 新加的岗位 ----
  { p: [-10, 16], k: 'b', r: [[-10, 16], [-2, 13]] }, { p: [10, 14], k: 'b', r: [[10, 14], [18, 12]] }, { p: [-24, 22], k: 'a', y: 1.2 },
  { p: [20, 26], k: 'ga', y: -1.0 }, { p: [0, 12], k: 'b', r: [[0, 12], [0, 5]] }, { p: [11, -10.5], k: 'a' }, { p: [-8, -10.4], k: 's' },
  { p: [15, -10.5], k: 'b', r: [[15, -10.5], [9, -10.5]] }, { p: [-3, -18], k: 'b' }, { p: [-18, -28], k: 'a', y: 0.9 }, { p: [17, -22], k: 'g', y: -1.2 },
  { p: [7.5, -13.6], k: 'b' }, { p: [-13, -13.2], k: 'sb' }, { p: [12, -24.5], k: 'b', r: [[12, -24.5], [8, -18]] }, { p: [24, 6], k: 'b', r: [[24, 6], [24, -4]] },
  { p: [-25, -4], k: 'a', y: 1.3 }, { p: [26, -2], k: 'g', y: -1.4 }
];
/* 「劫」额外加派的 5 人从这几处出（手写基线的 6 个 + 新加的 4 个） */
const EXTRA = [
  { kind: 'bandit', p: [22, 8], r: [[22, 8], [22, -6]] }, { kind: 'bandit', p: [-22, 2], r: [[-22, 2], [-22, -8]] }, { kind: 'archer', p: [0, -13.6] },
  { kind: 'gunner', p: [-12, -27], y: 0.6 }, { kind: 'shield', p: [12, -24], r: [[12, -24], [12, -13.5]] }, { kind: 'bandit', p: [8, 12], r: [[8, 12], [-8, 12]] },
  { kind: 'bandit', p: [-25, 10], r: [[-25, 10], [-18, 12]] }, { kind: 'archer', p: [10, -27] }, { kind: 'gunner', p: [20, -6], y: -1.5 }, { kind: 'bandit', p: [-4, 14], r: [[-4, 14], [4, 14]] }
];
/* 路障候选：把某条通道堵上或变窄。gate 堵寨门、breach 堵西墙缺口（两个不能同时上，否则进不了寨） */
export const BARRIERS = [
  { id: 'gate', x0: -3, z0: -12.35, x1: 3, z1: -11.65 },
  { id: 'breach', x0: -20.4, z0: -24.7, x1: -19.6, z1: -22.3 },
  { id: 'road', x0: -1.0, z0: 19.6, x1: 4.2, z1: 20.4 },
  { id: 'vilW', x0: -15, z0: -3.1, x1: -10, z1: -2.5 },
  { id: 'vilE', x0: 10.5, z0: -1.85, x1: 13.5, z1: -1.25 },
  { id: 'yard', x0: -3.2, z0: -20.9, x1: 3.2, z1: -20.3 },
  { id: 'groveW', x0: -20, z0: 12, x1: -14, z1: 12.6 },
  { id: 'groveE', x0: 14, z0: 12, x1: 20, z1: 12.6 }
];
/* 随机事件：巡夜队的环形路线、起火点 */
const PATROLS = [
  [[-20, 11.5], [0, 9], [20, 11.5], [0, 24]],
  [[-6, 8], [8, 8], [8, -10.4], [-6, -10.4]],
  [[-24, -2], [-24, 9.5], [24, 9.5], [24, -2]]
];
const FIRES = [[-14, 12], [14, 14], [-6, 8.5], [20, -1.5]];
const EXTRACT = {
  east: { id: 'east', n: '东篱', x: 31, r: 2.8, zs: [13, 8, 18] },
  west: { id: 'west', n: '西径', x: -31, r: 2.8, zs: [-7, -2, -11] },
  secret: { id: 'secret', n: '寨后密道', x: -15, z: -31, r: 2.3, need: 'token' }
};

// ---------------- 手写基线布局（校验连续失败时的兜底，与第三批前的坐标逐个一致） ----------------
const BASE_CONT = [
  ['basket', -16.6, 21.6], ['chest', -20, 22.4], ['basket', 15.6, 23.2], ['sack', 18.2, 21.2], ['crate', -6, 29.4], ['jar', 6, 17],
  ['jar', -7.3, 2], ['sack', -12, 5.8], ['crate', 6.8, 3], ['jar', 11, 6.8], ['chest', -13, -7.4], ['sack', -10.2, -5.6],
  ['rack', 13, -2.3], ['crate', 17.2, -6], ['jar', 2.5, 4.2], ['basket', -3.4, 7.5], ['crate', 1.6, -3.4], ['jar', 5.6, -10.1],
  ['crate', -5.9, -13.8], ['crate', 5.9, -13.8], ['rack', 11.6, -16.6], ['rack', 13.6, -16.6], ['jar', 15.6, -19.2], ['crate', 9.6, -22.4],
  ['sack', -13, -15.2], ['basket', -13, -21.4], ['chest', 5.25, -24.3], ['vault', 14.5, -26.6], ['jar', -5.25, -24.3], ['crate', 17.2, -24.4]
];
const BASE_SPAWN = [
  ['bandit', -6, 22, [[-6, 22], [5, 19]]], ['bandit', 6, 23, [[6, 23], [-5, 17]]], ['archer', -17, 19.2, null, 0.6], ['bandit', 14, 26, [[14, 26], [22, 18]]], ['bandit', -21, 25, [[-21, 25], [-12, 27]]],
  ['bandit', -6, 0, [[-6, 0], [-6, -8]]], ['bandit', 0, 6, [[0, 6], [6, -2]]], ['archer', 17.5, 2.5, null, -1.2], ['gunner', -15, -3, [[-15, -3], [-7.5, -3.2]]], ['shield', 0, -10.6, [[0, -10.6], [9, -10.8]]],
  ['bandit', -18.5, -9, [[-18.5, -9], [-18.5, 6]]], ['bandit', 18.2, -9.5, [[18.2, -9.5], [18.2, -2.6]]], ['archer', -3.5, -8.2, null, 0.4], ['shield', -1.6, -10.6, null, 0], ['bandit', 1.9, -10.2, null, 0.2],
  ['bandit', -8, -15.2, [[-8, -15.2], [8, -15.2]]], ['bandit', 9.5, -19, [[9.5, -19], [9.5, -14.5]]], ['archer', -8.5, -19.5, null, 0.5], ['gunner', 7.5, -22.8, null, -0.3],
  ['bandit', -4, -22.4, null, 0], ['shield', 4, -22.4, null, 0], ['boss', 0, -21.6, null, 0],
  ['bandit', 4, -4.5, [[4, -4.5], [0, -8]]], ['bandit', -2, 8.5, [[-2, 8.5], [8, 9.5]]], ['bandit', -12, -16, [[-12, -16], [-12, -24]]], ['shield', -5, -19.6, [[-5, -19.6], [5, -19.6]]],
  ['archer', 13.5, -14.2, null, -1.1], ['gunner', -16, -20, null, 0.8]
];
const BASE_EXTRA = [['bandit', 22, 8, [[22, 8], [22, -6]]], ['bandit', -22, 2, [[-22, 2], [-22, -8]]], ['archer', 0, -13.6, null, 0], ['gunner', -12, -27, null, 0.6], ['shield', 12, -24, [[12, -24], [12, -13.5]]], ['bandit', 8, 12, [[8, 12], [-8, 12]]]];

const mkExtracts = (openId, ez, wz) => [
  Object.assign({}, EXTRACT.east, { z: ez, open: openId === 'east' }),
  Object.assign({}, EXTRACT.west, { z: wz, open: openId === 'west' }),
  Object.assign({}, EXTRACT.secret, { open: true })
];
const mkPost = (kind, p, r, y) => ({ kind, x: p[0], z: p[1], yaw: y || 0, route: r || [[p[0], p[1]]] });
export function baseLayout(openId) {
  const L = {
    seed: 0, attempt: -1, fallback: true, openId, spawn: { x: openId === 'east' ? -32 : 32, z: 33 },
    extracts: mkExtracts(openId, 13, -7),
    containers: BASE_CONT.map((c) => ({ kind: c[0], x: c[1], z: c[2], lock: c[0] === 'vault' })),
    spawns: BASE_SPAWN.map((s) => mkPost(s[0], [s[1], s[2]], s[3], s[4])),
    extra: BASE_EXTRA.map((s) => mkPost(s[0], [s[1], s[2]], s[3], s[4])),
    barriers: [], patrol: null, fire: null, bamboo: null
  };
  L.bamboo = genBamboo(L, mulberry(20261208));
  return L;
}

// ---------------- 生成 ----------------
function genBamboo(L, R) {
  const keep = [{ x: START.x, z: START.z, r: 4.5 }, { x: L.spawn.x, z: L.spawn.z, r: 4.5 }];
  for (const c of L.containers) keep.push({ x: c.x, z: c.z, r: 2.3 });
  for (const e of L.extracts) keep.push({ x: e.x, z: e.z, r: 5 });
  const all = L.spawns.concat(L.extra), segs = [];
  for (const s of all) { keep.push({ x: s.x, z: s.z, r: 2.3 }); for (const p of s.route) keep.push({ x: p[0], z: p[1], r: 2.3 }); for (let i = 0; i + 1 < s.route.length; i++) segs.push([s.route[i], s.route[i + 1]]); }
  if (L.patrol) for (let i = 0; i < L.patrol.route.length; i++) { const p = L.patrol.route[i], q = L.patrol.route[(i + 1) % L.patrol.route.length]; keep.push({ x: p[0], z: p[1], r: 2.3 }); segs.push([p, q]); }
  if (L.fire) keep.push({ x: L.fire.x, z: L.fire.z, r: 2.6 });
  const blocks = [[-22.6, 17.4, -17.4, 22.8], [13.6, 19.2, 19.8, 24.8], [-8.2, 26.2, -3.8, 30.4]];   // 土地庙 / 营帐 / 弃车
  const rects = L.barriers.map((b) => [b.x0 - 1.5, b.z0 - 1.5, b.x1 + 1.5, b.z1 + 1.5]);
  const out = [];
  // 先按 2.7 米的间距种；位置被容器 / 巡逻线 / 出生点让掉太多、种不满 110 丛时，再按 2.2 米补齐（数量恒定，场景对象数不随局数变）
  for (let pass = 0; pass < 2 && out.length < N_BAMBOO; pass++) {
    const gap = pass ? 2.2 : 2.7;
    for (let i = 0; i < 4000 && out.length < N_BAMBOO; i++) {
      const x = -35 + R() * 70, z = 10 + R() * 25.5;
      let bad = Math.abs(x - Math.sin(z * 0.07) * 1.6) < 2.7;   // 官道
      for (let k = 0; !bad && k < keep.length; k++) { const dx = x - keep[k].x, dz = z - keep[k].z; if (dx * dx + dz * dz < keep[k].r * keep[k].r) bad = true; }
      for (let k = 0; !bad && k < segs.length; k++) if (segDist(x, z, segs[k][0], segs[k][1]) < 1.9) bad = true;
      for (let k = 0; !bad && k < blocks.length; k++) { const b = blocks[k]; if (x > b[0] && x < b[2] && z > b[1] && z < b[3]) bad = true; }
      for (let k = 0; !bad && k < rects.length; k++) { const b = rects[k]; if (x > b[0] && x < b[2] && z > b[1] && z < b[3]) bad = true; }
      for (let k = 0; !bad && k < STATIC.solids.length; k++) { const s = STATIC.solids[k]; if (x > s.x0 - 0.6 && x < s.x1 + 0.6 && z > s.z0 - 0.6 && z < s.z1 + 0.6) bad = true; }   // 岩石 / 墙根：竹丛不再种在石头上
      for (let k = 0; !bad && k < out.length; k++) { const dx = x - out[k].x, dz = z - out[k].z; if (dx * dx + dz * dz < gap * gap) bad = true; }
      if (!bad) out.push({ x, z, rot: R() * 6.283, s: 0.78 + R() * 0.42, tint: 0.82 + R() * 0.3 });
    }
  }
  return out;
}

function tryGen(seed, openId) {
  const R = mulberry(seed), L = { seed, attempt: 0, fallback: false, openId };
  // 1 出生点：落在离「今夜开放的撤离点」远的那一侧（东篱开 → 西南角，西径开 → 东南角）
  const xs = openId === 'east' ? [-32, -30, -28, -26, -24] : [24, 26, 28, 30, 32];
  L.spawn = { x: xs[Math.floor(R() * xs.length)], z: 33 };
  // 2 撤离点
  const E = EXTRACT.east, W = EXTRACT.west;
  L.extracts = mkExtracts(openId, E.zs[Math.floor(R() * E.zs.length)], W.zs[Math.floor(R() * W.zs.length)]);
  // 3 容器：按种类配额从候选池里抽（寨主院子里的候选点跳过）
  const cand = shuffle(CONT_CAND.filter(c => !inArena(c[0], c[1])), R), used = new Set(), cont = [Object.assign({}, VAULT)];
  for (const k of shuffle(Object.keys(QUOTA), R)) {
    let n = QUOTA[k];
    for (const c of cand) {
      if (n <= 0) break;
      if (used.has(c) || !ZK[zoneOf(c[1])].includes(k)) continue;
      used.add(c); cont.push({ kind: KIND[k], x: c[0], z: c[1], lock: false }); n--;
    }
  }
  L.containers = cont;
  // 4 路障：1–3 处；寨门和西墙缺口不能同时堵；压在寨主院子上的不选（会把擂台封死）
  const bar = [];
  const nb = 1 + Math.floor(R() * 3);
  for (const b of shuffle(BARRIERS.slice(), R)) {
    if (bar.length >= nb) break;
    if ((b.id === 'gate' && bar.some((o) => o.id === 'breach')) || (b.id === 'breach' && bar.some((o) => o.id === 'gate'))) continue;
    if (b.x0 < ARENA.x1 && b.x1 > ARENA.x0 && b.z0 < ARENA.z1 && b.z1 > ARENA.z0) continue;
    bar.push({ id: b.id, x0: b.x0, z0: b.z0, x1: b.x1, z1: b.z1 });
  }
  L.barriers = bar;
  // 5 敌人：按兵种配额从岗位候选里抽；离容器 / 路障太近的岗位跳过
  const blocked = (x, z) => {
    for (const c of cont) if (Math.hypot(c.x - x, c.z - z) < 1.3) return true;
    for (const b of bar) if (x > b.x0 - 0.9 && x < b.x1 + 0.9 && z > b.z0 - 0.9 && z < b.z1 + 0.9) return true;
    return false;
  };
  const posts = shuffle(POSTS.slice(), R), need = Object.assign({}, NEED), spawns = [], taken = new Set();
  for (const k of shuffle(Object.keys(need), R)) {
    for (const p of posts) {
      if (need[k] <= 0) break;
      if (taken.has(p) || !p.k.includes(k) || blocked(p.p[0], p.p[1]) || (p.r && p.r.some((q) => blocked(q[0], q[1])))) continue;
      taken.add(p); need[k]--;
      spawns.push(mkPost(EK[k], p.p, p.r, p.y !== undefined ? p.y + (R() - 0.5) * 0.6 : (R() - 0.5) * 1.2));
    }
  }
  for (const p of posts) {   // 名额没凑满的用刀客补
    if (!need.b) break;
    if (taken.has(p) || blocked(p.p[0], p.p[1]) || (p.r && p.r.some((q) => blocked(q[0], q[1])))) continue;
    taken.add(p); need.b--; spawns.push(mkPost('bandit', p.p, p.r, (R() - 0.5) * 1.2));
  }
  const bx = [-1.5, 0, 1.5][Math.floor(R() * 3)];
  spawns.push(mkPost('boss', [bx, -21.6], null, 0));
  L.spawns = spawns;
  L.extra = shuffle(EXTRA.slice(), R).filter((e) => !blocked(e.p[0], e.p[1]) && !(e.r && e.r.some((q) => blocked(q[0], q[1])))).map((e) => mkPost(e.kind, e.p, e.r, e.y));
  // 6 事件：巡夜队（两人一队、提灯）、起火（雷击）
  if (R() < 0.5) L.patrol = { route: PATROLS[Math.floor(R() * PATROLS.length)].slice(), n: 2 };
  if (R() < 0.6) { const f = FIRES[Math.floor(R() * FIRES.length)]; L.fire = { x: f[0] + (R() - 0.5) * 2, z: f[1] + (R() - 0.5) * 2, t: 45 + R() * 60 }; }
  // 7 竹丛
  L.bamboo = genBamboo(L, R);
  return L;
}

/* 这一局用到的全部碰撞体：静态 + 容器 + 路障 + 竹丛 + 撤离门柱 */
export function solidsOf(L) {
  const S = STATIC.solids.slice();
  for (const c of L.containers) S.push({ x0: c.x - 0.45, z0: c.z - 0.45, x1: c.x + 0.45, z1: c.z + 0.45, h: 0.8, sight: false });
  for (const b of L.barriers) S.push({ x0: b.x0, z0: b.z0, x1: b.x1, z1: b.z1, h: 1.6, sight: false });
  for (const q of L.bamboo) S.push({ x0: q.x - 0.45, z0: q.z - 0.45, x1: q.x + 0.45, z1: q.z + 0.45, h: 4, sight: false });
  for (const e of L.extracts) if (!e.need) for (const dz of [-2.1, 2.1]) { const x = e.x < 0 ? -33.2 : 33.2; S.push({ x0: x - 0.15, z0: e.z + dz - 0.15, x1: x + 0.15, z1: e.z + dz + 0.15, h: 3.4, sight: false }); }
  return S;
}

/* 自动校验：从出生点洪泛，要求撤离点可达、每个容器 1.9 米内有可走格、每个岗位 / 路点可达、撤离路程不过长、没有大块被封死的区域 */
export function validate(L) {
  const nav = new Nav(HALF, solidsOf(L), NAV_RAD), n = nav.n, reach = new Uint8Array(n * n), st = [nav.near(L.spawn.x, L.spawn.z)];
  const info = { why: '', cover: 0, pathLen: 0, dist: 0, walk: 0, reach: 0 };
  if (st[0] < 0) { info.why = '出生点不可走'; return { ok: false, info }; }
  reach[st[0]] = 1;
  while (st.length) {
    const c = st.pop(), cx = c % n, cz = (c / n) | 0;
    for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) {
      if (!dx && !dz) continue;
      const jx = cx + dx, jz = cz + dz; if (jx < 0 || jz < 0 || jx >= n || jz >= n) continue;
      const j = jz * n + jx; if (nav.block[j] || reach[j]) continue;
      if (dx && dz && (nav.block[cz * n + jx] || nav.block[jz * n + cx])) continue;
      reach[j] = 1; st.push(j);
    }
  }
  let walk = 0, got = 0;
  for (let i = 0; i < n * n; i++) { if (!nav.block[i]) { walk++; if (reach[i]) got++; } }
  info.walk = walk; info.reach = got; info.cover = got / walk;
  const okAt = (x, z, r) => {   // (x,z) 周围 r 米内有没有连通的格子
    for (let dz = -2; dz <= 2; dz++) for (let dx = -2; dx <= 2; dx++) {
      const px = x + dx, pz = z + dz; if (Math.hypot(px - x, pz - z) > r) continue;
      const c = nav.cell(px, pz); if (c >= 0 && reach[c]) return true;
    }
    return false;
  };
  const open = L.extracts.find((e) => e.id === L.openId), secret = L.extracts.find((e) => e.need);
  info.dist = Math.hypot(open.x - L.spawn.x, open.z - L.spawn.z);
  if (info.dist <= 55) { info.why = '出生点离撤离点太近'; return { ok: false, info }; }
  const p = nav.path(L.spawn.x, L.spawn.z, open.x, open.z);
  if (!p) { info.why = '撤离点不可达'; return { ok: false, info }; }
  let px = L.spawn.x, pz = L.spawn.z; info.pathLen = 0;
  for (const q of p) { info.pathLen += Math.hypot(q.x - px, q.z - pz); px = q.x; pz = q.z; }
  if (info.pathLen > 150) { info.why = '撤离路程过长'; return { ok: false, info }; }
  if (!okAt(secret.x, secret.z, 1.2)) { info.why = '密道不可达'; return { ok: false, info }; }
  for (const c of L.containers) if (!okAt(c.x, c.z, 1.9)) { info.why = '容器够不着 ' + c.kind + '@' + c.x + ',' + c.z; return { ok: false, info }; }
  for (const s of L.spawns.concat(L.extra)) {
    for (const q of s.route) { const c = nav.near(q[0], q[1]); if (c < 0 || !reach[c]) { info.why = '岗位不可达 ' + s.kind + '@' + q; return { ok: false, info }; } const cc = nav.center(c); if (Math.hypot(cc.x - q[0], cc.z - q[1]) > 0.8) { info.why = '岗位落在障碍里 ' + s.kind + '@' + q; return { ok: false, info }; } }
  }
  if (L.patrol) for (const q of L.patrol.route) { const c = nav.near(q[0], q[1]); if (c < 0 || !reach[c]) { info.why = '巡夜路线不可达'; return { ok: false, info }; } }
  if (L.fire && !okAt(L.fire.x, L.fire.z, 1.5)) { info.why = '起火点不可达'; return { ok: false, info }; }
  if (info.cover < 0.97) { info.why = '连通覆盖率 ' + info.cover.toFixed(3); return { ok: false, info }; }
  return { ok: true, info };
}

/* 每局布局：最多重掷 MAX_TRY 次，全失败就回退到手写基线布局（保证永远不会开出一张死图）。log 传数组时把每次被校验拦下的原因记进去 */
export function genLayout(seed, openId, log) {
  seed = seed >>> 0;
  if (openId !== 'east' && openId !== 'west') openId = (seed & 1) ? 'east' : 'west';
  let last = null;
  for (let a = 0; a < MAX_TRY; a++) {
    const L = tryGen((seed + Math.imul(a, 0x9E3779B1)) >>> 0, openId);
    L.attempt = a; const v = validate(L); L.info = v.info;
    if (v.ok) return L;
    last = v.info.why; if (Array.isArray(log)) log.push(last); else if (log) log[last] = (log[last] || 0) + 1;
  }
  const L = baseLayout(openId);
  L.info = validate(L).info; L.why = last;
  return L;
}
