import { Nav } from './nav.js';

// ============================================================
// 布局：静态碰撞体（永远不变）+ 每局随机布局（出生点 / 撤离点 / 容器 / 路障 / 敌人 / 事件 / 竹丛）+ 自动校验
// 纯 JS：不依赖 three.js，Node 里能直接跑（scripts/t_layout.mjs 用它跑上千个种子）
// 坐标：X 东、Z 南；寨墙在 z = -12。碰撞体是轴对齐矩形 {x0,z0,x1,z1,h,sight}
//
// 第五批（世界放大）：导航方阵 72m×72m → 96m×96m（可走面积 3794m² → 6856m²，1.81 倍）。
//   核心区（黑风寨 / 荒村 / 南竹林）原样保留，四周新增程序化生成的荒野：
//   东渡（x>21）、西陌（x<-21）、南林（z>36）、北坟（z<-35）。
//   内容按面积同比放大：容器 29→57、敌人 28→53、竹丛 110→135（+ 外圈野竹 101），
//   密度不降；撤离点外移到 x=±41、出生点退到 z=44，撤离路程 69m → 99.9m（1.45 倍）。
//   撤离点周围留出 14 米让位（EX_KEEP_R）：主角要在接应点站 60 秒，身边不能蹲着敌人。
// ============================================================
export const HALF = 48, FORT_Z = -12, WALK = 46.4, NAV_RAD = 0.42;
export const START = { x: 0, z: 31.5 };   // 标题 / 营地时主角站的地方
export const SPAWNS = [{ x: -38, z: 44 }, { x: 38, z: 44 }];   // 手写基线布局的出生点
export const N_CONT = 57, N_BAMBOO = 135, MAX_TRY = 6;

export function mulberry(seed) { let a = seed >>> 0; return () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
const shuffle = (a, R) => { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(R() * (i + 1)); const t = a[i]; a[i] = a[j]; a[j] = t; } return a; };
function segDist(px, pz, a, b) {
  const vx = b[0] - a[0], vz = b[1] - a[1], wx = px - a[0], wz = pz - a[1], l2 = vx * vx + vz * vz || 1;
  const t = Math.max(0, Math.min(1, (wx * vx + wz * vz) / l2));
  return Math.hypot(px - (a[0] + vx * t), pz - (a[1] + vz * t));
}

// ---------------- 静态碰撞体（核心区：黑风寨 / 荒村 / 竹林，原样保留） ----------------
const ROCKS = [[-9, 20, 1.2], [9, 26, 1.0], [-26, 14, 1.3], [24, 30, 1.1], [2, 14, 0.9], [-14, 31, 1.0], [27, 19, 1.2], [-27, 24, 0.9]];
function buildStatic() {
  const S = [], sight = [];
  // own：第六批「物件互动」用的归属标记 —— 运行时靠它把碰撞体和树 / 竹丛 / 容器对上号（只读，不影响寻路与校验）
  const add = (x0, z0, x1, z1, h, sg, own) => { const s = { x0, z0, x1, z1, h, sight: !!sg, own: own || null }; S.push(s); if (sg) sight.push(s); return s; };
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
  add(18.6, -1.6, 19.6, -0.6, 5, 0, 'tree0');   // 枯树（第六批：可砍倒）
  // ---- 竹林 ----
  add(-21.2, 18.8, -18.8, 21.2, 2.4, 1);      // 土地庙
  for (const [x, z] of [[15, 20.5], [18.5, 20.5], [15, 23.5], [18.5, 23.5]]) add(x - 0.15, z - 0.15, x + 0.15, z + 0.15, 2.2, 0);
  add(-6.9, 27.4, -5.1, 28.6, 1.0, 0);        // 弃车
  for (const [x, z, r] of ROCKS) add(x - r * 0.75, z - r * 0.75, x + r * 0.75, z + r * 0.75, r, r > 1.15 ? 1 : 0);
  return { solids: S, sight, rocks: ROCKS };
}

// ---------------- 候选池 ----------------
export const zoneOf = (z) => (z > 9.5 ? 'grove' : z > FORT_Z ? 'village' : 'fort');
// 分区掉落：越靠近黑风寨，珍 / 绝品越容易出（竹林 ×0.5、荒村 ×1、黑风寨 ×1.5）
export const ZONE_K = { grove: 0.5, village: 1, fort: 1.5 };
const KIND = { B: 'basket', S: 'sack', C: 'crate', R: 'rack', J: 'jar', H: 'chest' };
const ZK = { grove: 'BSCJ', village: 'JSCRH', fort: 'CRJSBH' };
const QUOTA = { B: 6, S: 8, C: 16, J: 10, R: 6, H: 10 };   // 加宝库共 57 个（第五批：29 → 57）
const VAULT = { kind: 'vault', x: 14.5, z: -26.6, lock: true };
/* 寨主院子：寨门（z=-12）与聚义厅（z=-25）之间、寨主（0,-21.6）跟前的那片空地。
   这块地是「寨主战」的擂台，必须保持空旷 —— 随机容器掉在院子中央会把主角卡在箱子里，
   随机路障把院子封死会让寨主够不着人、跳砸落点失效。所以容器和路障都不许进这块地。 */
const ARENA = { x0: -4.5, z0: -23, x1: 4.5, z1: -13 };
const inArena = (x, z) => x > ARENA.x0 && x < ARENA.x1 && z > ARENA.z0 && z < ARENA.z1;
/* 容器候选点：核心区 58 个（第四批原样）+ 外圈荒野 62 个（第五批新增）。
   每局按种类配额抽 56 个（+ 宝库），种类按分区限制；外圈的点偏「箱 / 架 / 坛」，一趟跑得更值。 */
export const CONT_CAND = [
  [-16.6, 21.6], [15.6, 23.2], [-13, -21.4], [-20, 22.4], [-13, -7.4], [5.25, -24.3], [18.2, 21.2], [-12, 5.8], [-10.2, -5.6], [-13, -15.2],
  [-6, 29.4], [6.8, 3], [17.2, -6], [1.6, -3.4], [-5.9, -13.8], [5.9, -13.8], [9.6, -22.4], [17.2, -24.4], [6, 17], [-7.3, 2],
  [11, 6.8], [2.5, 4.2], [5.6, -10.1], [15.6, -19.2], [-5.25, -24.3], [13, -2.3], [11.6, -16.6], [13.6, -16.6],
  [-24, 16], [10, 12], [-12, 14], [22, 16], [3, 24], [-30, 28], [-8, 12], [26, 12], [-18, 6], [-6, -3], [12, -1.6], [20, 3],
  [-20, -2], [6, -6], [-3, -10], [-12, 9], [24, -9], [-18, -13.5], [8, -15], [-9, -27], [9.5, -31], [18.5, -25], [-17.5, -26],
  [0, -14.6], [-6, -18], [6, -17], [14, -18], [-9, -13],
  // ---- 第五批：外圈荒野（东渡 / 西陌 / 南林 / 北坟）----
  [26, 20], [30, 6], [27, -6], [34, 24], [34, 12], [36, 2], [28, -14], [32, -22], [38, -12], [40, 6],
  [26, -26], [36, 26], [30, -32], [42, -26], [24, 32], [38, 18], [30, -4], [43, 12], [28, -20], [32, 34],
  [-26, 18], [-30, 4], [-28, -8], [-36, 26], [-36, 12], [-38, 0], [-30, -16], [-34, -22], [-40, -14], [-42, 8],
  [-26, -28], [-38, 28], [-32, -32], [-44, -24], [-24, 34], [-40, 20], [-34, -4], [-43, 12], [-30, -20], [-32, 34],
  [-30, 40], [-18, 42], [-6, 40], [6, 42], [18, 40], [26, 42], [-34, 40], [36, 38], [-40, 40], [38, 42], [0, 41], [-22, 44], [22, 44],
  [-30, -42], [-10, -43], [10, -41], [28, -43], [-40, -40], [40, -40], [0, -44], [-18, -44], [18, -44], [-34, -44], [34, -44]
];
const EK = { b: 'bandit', a: 'archer', g: 'gunner', s: 'shield' };
const NEED = { b: 30, a: 10, g: 6, s: 6 };   // 加寨主共 53 个（第五批：28 → 53）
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
  // ---- 第三批加的岗位（核心区）----
  { p: [-10, 16], k: 'b', r: [[-10, 16], [-2, 13]] }, { p: [10, 14], k: 'b', r: [[10, 14], [18, 12]] }, { p: [-24, 22], k: 'a', y: 1.2 },
  { p: [20, 26], k: 'ga', y: -1.0 }, { p: [0, 12], k: 'b', r: [[0, 12], [0, 5]] }, { p: [11, -10.5], k: 'a' }, { p: [-8, -10.4], k: 's' },
  { p: [15, -10.5], k: 'b', r: [[15, -10.5], [9, -10.5]] }, { p: [-3, -18], k: 'b' }, { p: [-18, -28], k: 'a', y: 0.9 }, { p: [17, -22], k: 'g', y: -1.2 },
  { p: [7.5, -13.6], k: 'b' }, { p: [-13, -13.2], k: 'sb' }, { p: [12, -24.5], k: 'b', r: [[12, -24.5], [8, -18]] }, { p: [24, 6], k: 'b', r: [[24, 6], [24, -4]] },
  { p: [-25, -4], k: 'a', y: 1.3 }, { p: [26, -2], k: 'g', y: -1.4 },
  // ---- 第五批：外圈荒野的岗位 ----
  { p: [27, 21], k: 'b', r: [[27, 21], [33, 24]] }, { p: [31, 8], k: 'b', r: [[31, 8], [25, 2]] }, { p: [34, 13], k: 'a', y: 0.7 },
  { p: [37, 3], k: 'b', r: [[37, 3], [41, 10]] }, { p: [28, -7], k: 'bg', r: [[28, -7], [32, -14]] }, { p: [33, -21], k: 'a', y: -0.8 },
  { p: [39, -13], k: 'b', r: [[39, -13], [39, -22]] }, { p: [34, -27], k: 'g', y: 1.1 }, { p: [26, -27], k: 'b', r: [[26, -27], [30, -31]] },
  { p: [24, 8], k: 'b', r: [[24, 8], [24, 0]] }, { p: [40, -24], k: 'a', y: 1.2 }, { p: [30, 30], k: 'b', r: [[30, 30], [36, 32]] },
  { p: [-27, 19], k: 'b', r: [[-27, 19], [-33, 22]] }, { p: [-31, 6], k: 'b', r: [[-31, 6], [-25, 0]] }, { p: [-35, 13], k: 'a', y: -0.7 },
  { p: [-38, 1], k: 'b', r: [[-38, 1], [-42, 8]] }, { p: [-29, -8], k: 'sg', r: [[-29, -8], [-33, -14]] }, { p: [-34, -22], k: 'a', y: 0.9 },
  { p: [-40, -15], k: 'b', r: [[-40, -15], [-40, -23]] }, { p: [-35, -28], k: 'g', y: -1.1 }, { p: [-27, -28], k: 'b', r: [[-27, -28], [-31, -32]] },
  { p: [-24, 4], k: 'b', r: [[-24, 4], [-24, -4]] }, { p: [-42, 20], k: 'a', y: -1.2 }, { p: [-30, 30], k: 'b', r: [[-30, 30], [-36, 32]] },
  { p: [-16, 40], k: 'b', r: [[-16, 40], [-8, 38]] }, { p: [8, 41], k: 'b', r: [[8, 41], [16, 39]] }, { p: [-32, 39], k: 'a', y: 0.5 },
  { p: [32, 39], k: 'ag', y: -0.6 }, { p: [0, 40], k: 'b', r: [[0, 40], [0, 34]] }, { p: [-22, -42], k: 'b', r: [[-22, -42], [-14, -43]] },
  { p: [18, -42], k: 'b', r: [[18, -42], [26, -43]] }, { p: [-38, -40], k: 'a', y: 1.2 }, { p: [38, -40], k: 'g', y: -1.3 },
  { p: [-8, -41], k: 'b', r: [[-8, -41], [-2, -43]] }, { p: [4, -43], k: 's', r: [[4, -43], [10, -41]] }, { p: [22, 30], k: 'a', y: 0.8 }
];
/* 「劫」额外加派的人从这几处出 */
const EXTRA = [
  { kind: 'bandit', p: [22, 8], r: [[22, 8], [22, -6]] }, { kind: 'bandit', p: [-22, 2], r: [[-22, 2], [-22, -8]] }, { kind: 'archer', p: [0, -13.6] },
  { kind: 'gunner', p: [-12, -27], y: 0.6 }, { kind: 'shield', p: [12, -24], r: [[12, -24], [12, -13.5]] }, { kind: 'bandit', p: [8, 12], r: [[8, 12], [-8, 12]] },
  { kind: 'bandit', p: [-25, 10], r: [[-25, 10], [-18, 12]] }, { kind: 'archer', p: [10, -27] }, { kind: 'gunner', p: [20, -6], y: -1.5 }, { kind: 'bandit', p: [-4, 14], r: [[-4, 14], [4, 14]] },
  // ---- 第五批：外圈 ----
  { kind: 'bandit', p: [28, 17], r: [[28, 17], [34, 21]] }, { kind: 'archer', p: [-30, 10], y: 0.4 }, { kind: 'gunner', p: [36, -8], y: -1.1 },
  { kind: 'shield', p: [-36, 16], r: [[-36, 16], [-36, 6]] }, { kind: 'bandit', p: [12, 41], r: [[12, 41], [2, 41]] }, { kind: 'archer', p: [-12, -42], y: 0.9 },
  { kind: 'bandit', p: [-16, 32], r: [[-16, 32], [-8, 30]] }, { kind: 'gunner', p: [24, -20], y: 0.5 }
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
  { id: 'groveE', x0: 14, z0: 12, x1: 20, z1: 12.6 },
  // ---- 第五批：外圈的路障 ----
  { id: 'eastRoad', x0: 25.6, z0: 10.6, x1: 31.4, z1: 11.4 },
  { id: 'westRoad', x0: -31.4, z0: -2.6, x1: -25.6, z1: -1.8 },
  { id: 'southRoad', x0: -2.2, z0: 36.4, x1: 2.2, z1: 37.2 },
  { id: 'northRoad', x0: -16, z0: -43.4, x1: -10, z1: -42.6 }
];
/* 随机事件：巡夜队的环形路线、起火点。
   外圈的巡夜路线特意绕开了撤离点（x=±41 的那一带）—— 提灯的巡夜队正好走到撤离点上，
   主角在接应点站了 60 秒就被撞见，等于必死的死局。 */
const PATROLS = [
  [[-20, 11.5], [0, 9], [20, 11.5], [0, 24]],
  [[-6, 8], [8, 8], [8, -10.4], [-6, -10.4]],
  [[-24, -2], [-24, 9.5], [24, 9.5], [24, -2]],
  // ---- 第五批：外圈的巡夜路线（绕开撤离点那一带）----
  [[30, -28], [40, -32], [44, -42], [26, -40]],
  [[-26, 10], [-38, 16], [-42, 30], [-28, 34]],
  [[-18, 38], [10, 40], [22, 32], [-8, 32]]
];
const FIRES = [[-14, 12], [14, 14], [-6, 8.5], [20, -1.5], [-32, 24], [34, 18], [-14, 40], [20, -40]];
const EXTRACT = {
  // 第五批：两个撤离点都外移到 x=±41（地图东西两侧的荒野），出生点退到 z=44 的南边，
  // 一趟路要穿过整张图（撤离路程 69 米 → ≈100 米）。主角要在撤离点等接应的人（60 秒），
  // 所以撤离点周围必须留得住脚（见 EX_KEEP_R）。
  east: { id: 'east', n: '东篱', x: 41, r: 2.8, zs: [-16, -10, -4] },
  west: { id: 'west', n: '西径', x: -41, r: 2.8, zs: [-16, -10, -4] },
  secret: { id: 'secret', n: '寨后密道', x: -15, z: -31, r: 2.3, need: 'token' }
};
/* 撤离点让位半径：撤离点周围不许有敌人岗位、巡逻折返点、加派人手 ——
   主角要在这儿站到接应的人来（60 秒），身边蹲着敌人就等于必死的死局。
   14 米 > 弓手视距 12.5 米：站上接应点不会一眼被看见，敌人得自己走过来。
   岗位池有一百多个，抽掉几个还有得抽 —— 敌人总数照旧，密度不降。 */
const EX_KEEP_R = 14;
/* 出生点候选：落在离「今夜开放的撤离点」远的那一侧（东篱开 → 西南角，西径开 → 东南角） */
const SPAWN_E = [[-44, 44], [-40, 44], [-36, 44], [-32, 44]];
const SPAWN_W = [[32, 44], [36, 44], [40, 44], [44, 44]];

// ---------------- 外圈荒野：程序化生成（固定种子，每次构建完全一致） ----------------
/* 核心区之外的四片新地方：东渡（x>21）、西陌（x<-21）、南林（z>36）、北坟（z<-35）。
   这里放废墟、窝棚、哨塔、窑、货堆、石头、枯树、坟冢、帐篷、篱笆 —— 全部带碰撞体，
   让新地图不是「空地」而是真能走进去、绕着走、躲人的地方。 */
const CORE = { x0: -21.5, x1: 21.5, z0: -35.6, z1: 36.4 };
const inCore = (x, z) => x > CORE.x0 && x < CORE.x1 && z > CORE.z0 && z < CORE.z1;
const roadX = (z) => Math.sin(z * 0.07) * 1.6;                 // 官道（南北贯穿）
const onRoad = (x, z) => z > -14 && z < 46 && Math.abs(x - roadX(z)) < 4.6;
const PROP_KINDS = [
  ['ruin', 2.2], ['hut', 1.1], ['tower', 0.5], ['kiln', 0.55], ['stack', 1.0],
  ['rock', 1.8], ['tree', 1.4], ['tomb', 0.9], ['tent', 0.7], ['fence', 0.5]
];
/* 外圈的让位区：出生点、撤离点、容器候选点、岗位（含巡逻折返点）都占位，外圈景物不能压上去 */
function outerKeep() {
  const k = [{ x: START.x, z: START.z, r: 6 }];
  for (const s of SPAWN_E.concat(SPAWN_W)) k.push({ x: s[0], z: s[1], r: 7 });
  for (const e of [EXTRACT.east.x, EXTRACT.west.x]) for (const z of EXTRACT.east.zs.concat(EXTRACT.west.zs)) k.push({ x: e, z, r: 9 });
  for (const c of CONT_CAND) k.push({ x: c[0], z: c[1], r: 2.4 });
  for (const p of POSTS) { k.push({ x: p.p[0], z: p.p[1], r: 2.4 }); if (p.r) for (const q of p.r) k.push({ x: q[0], z: q[1], r: 2.4 }); }
  for (const e of EXTRA) { k.push({ x: e.p[0], z: e.p[1], r: 2.4 }); if (e.r) for (const q of e.r) k.push({ x: q[0], z: q[1], r: 2.4 }); }
  return k;
}
function buildOuter() {
  const R = mulberry(20261212), keep = outerKeep();
  /* 景物按「外接矩形」跟让位区比：光看中心点不够 —— 一段 6 米长的残墙，中心离岗位 3 米，
     墙头照样压在岗位上（第四批的随机布局校验就是这么被拦下来的）。 */
  const hits = (x0, z0, x1, z1, m) => {
    for (const k of keep) {
      const cx = k.x < x0 ? x0 : k.x > x1 ? x1 : k.x, cz = k.z < z0 ? z0 : k.z > z1 ? z1 : k.z;
      const dx = k.x - cx, dz = k.z - cz;
      if (dx * dx + dz * dz < Math.max(m, k.r) * Math.max(m, k.r)) return true;
    }
    return false;
  };
  const props = [], bamboos = [];
  const STEP = 5.4, LIM = 46;
  for (let gz = -LIM; gz <= LIM; gz += STEP) {
    for (let gx = -LIM; gx <= LIM; gx += STEP) {
      const x = gx + (R() - 0.5) * 3.8, z = gz + (R() - 0.5) * 3.8;
      if (inCore(x, z) || onRoad(x, z)) continue;
      if (R() > 0.92) continue;
      // 按权重挑一种景物
      let w = R() * 10.4, kind = 'rock';
      for (const [k, wt] of PROP_KINDS) { if ((w -= wt) <= 0) { kind = k; break; } }
      const p = { t: kind, x, z, rot: R() * 6.283 };
      if (kind === 'ruin') { p.w = 3 + R() * 3.6; p.d = 0.7 + R() * 0.3; p.h = 1.1 + R() * 1.4; }
      else if (kind === 'hut') { p.w = 2.6 + R() * 1.3; p.d = 2.6 + R() * 1.3; p.h = 2.3 + R() * 0.7; }
      else if (kind === 'tower') { p.w = 2.2 + R() * 0.9; p.d = 2.2 + R() * 0.9; p.h = 4.4 + R() * 1.8; }
      else if (kind === 'kiln') { p.w = 2.2 + R() * 0.9; p.d = 2.2 + R() * 0.9; p.h = 1.8 + R() * 0.7; }
      else if (kind === 'stack') { p.w = 1.2 + R() * 1.1; p.d = 1.0 + R() * 0.9; p.h = 0.9 + R() * 0.7; }
      else if (kind === 'rock') { p.r = 0.7 + R() * 0.9; p.h = p.r * 0.8; }
      else if (kind === 'tree') { p.r = 0.34 + R() * 0.22; p.h = 4.2 + R() * 1.6; }
      else if (kind === 'tomb') { p.r = 0.5 + R() * 0.3; p.h = 0.5 + R() * 0.4; }
      else if (kind === 'tent') { p.w = 2.2 + R() * 1.0; p.d = 2.2 + R() * 1.0; p.h = 2.2; }
      else { p.w = 4 + R() * 5; p.d = 0.4; p.h = 1.1; }   // 篱笆
      // 让位区：外接矩形跟出生点 / 撤离点 / 容器 / 岗位都要留出余量
      // （寻路按 1 米格心判阻挡，格心离点位最多 0.71 米，所以余量取 1.5 米）
      const hw = p.r != null ? p.r : p.w / 2, hd = p.r != null ? p.r : p.d / 2;
      if (hits(x - hw, z - hd, x + hw, z + hd, 1.5)) continue;
      props.push(p);
    }
  }
  // 外圈的野竹：让荒地里也有遮挡（碰撞体进静态表）
  for (let i = 0; i < 2600 && bamboos.length < 130; i++) {
    const x = -45 + R() * 90, z = -45 + R() * 90;
    if (inCore(x, z) || onRoad(x, z)) continue;
    if (hits(x - 0.45, z - 0.45, x + 0.45, z + 0.45, 1.5)) continue;   // 野竹离容器 / 岗位至少 1.5 米（寻路按格心判定，留够余量）
    let bad = false;
    for (const p of props) { const hw = (p.r != null ? p.r : p.w / 2) + 0.9, hd = (p.r != null ? p.r : p.d / 2) + 0.9; if (x > p.x - hw && x < p.x + hw && z > p.z - hd && z < p.z + hd) { bad = true; break; } }
    for (const b of bamboos) { if (Math.hypot(b.x - x, b.z - z) < 3.6) { bad = true; break; } }
    if (bad) continue;
    bamboos.push({ x, z, rot: R() * 6.283, s: 0.8 + R() * 0.4, tint: 0.8 + R() * 0.3 });
  }
  return { props, bamboos };
}
export const OUTER = buildOuter();
/* 外圈竹丛（固定）：画在地图里，也进静态碰撞表 */
export const OUTER_BAMBOO = OUTER.bamboos;

const CORE_STATIC = buildStatic();
/* 静态碰撞体 = 核心区 + 外圈景物 + 外圈竹丛 */
function buildAllSolids() {
  const S = CORE_STATIC.solids.slice(), sight = CORE_STATIC.sight.slice();
  let ti = 1;
  for (const p of OUTER.props) {
    if (p.t === 'fence' || p.t === 'tent') continue;                 // 篱笆 / 帐篷不挡路
    if (p.r != null) { const r = p.r; S.push({ x0: p.x - r, z0: p.z - r, x1: p.x + r, z1: p.z + r, h: p.h, sight: false, own: p.t === 'tree' ? 'tree' + (ti++) : null }); continue; }
    const hw = p.w / 2, hd = p.d / 2;
    S.push({ x0: p.x - hw, z0: p.z - hd, x1: p.x + hw, z1: p.z + hd, h: p.h, sight: p.t === 'tower', own: null });
    if (p.t === 'tower') sight.push(S[S.length - 1]);
  }
  OUTER_BAMBOO.forEach((b, i) => S.push({ x0: b.x - 0.45, z0: b.z - 0.45, x1: b.x + 0.45, z1: b.z + 0.45, h: 4, sight: false, own: 'ob' + i }));
  return { solids: S, sight, rocks: ROCKS };
}
export const STATIC = buildAllSolids();
/* 第六批：可砍倒的枯树清单（核心区那棵 + 外圈荒野的枯树）。下标与碰撞体上的 own 标签 tree0 / tree1… 一一对应 */
export const CORE_TREE = { x: 19.1, z: -1.1, r: 0.5, h: 4.6, rot: 0.4 };
export const TREES = [CORE_TREE].concat(OUTER.props.filter((p) => p.t === 'tree').map((p) => ({ x: p.x, z: p.z, r: p.r, h: p.h, rot: p.rot })));
export const ARENA_RECT = ARENA;   // 寨主院子禁区：物件互动（倒木 / 推箱）不许伸进去

/* 固定光源（第三批前 map.js _layout 的 L() 列表里不随布局走的那些）。两个撤离点的灯、起火点、巡夜灯笼是动态的，见 World.applyLayout */
export const LIGHTS = [
  { x: -3.6, y: 2.7, z: -10.5 }, { x: 3.6, y: 2.7, z: -10.5 },
  { x: -6.5, y: 1.5, z: -22.5, color: 0xff8a3a, intensity: 22 }, { x: 6.5, y: 1.5, z: -22.5, color: 0xff8a3a, intensity: 22 },
  { x: 0, y: 0.7, z: -17.55, color: 0xff9040, intensity: 24 },
  { x: -5, y: 3.3, z: -24.2, color: 0xffb060, intensity: 12, flame: false }, { x: 5, y: 3.3, z: -24.2, color: 0xffb060, intensity: 12, flame: false },
  { x: 17.4, y: 2.7, z: -17.4 }, { x: -17.6, y: 2.7, z: -16.5 },
  { x: -7.4, y: 2.5, z: -2.2 }, { x: 6.9, y: 2.5, z: -1.2 }, { x: -12.9, y: 2.4, z: -3.9 },
  { x: -20, y: 1.5, z: 22.9, color: 0xffc070, intensity: 9, flame: false }, { x: 16.8, y: 0.6, z: 22, color: 0xff9040, intensity: 20 },
  { x: -15, y: 0.8, z: -31, color: 0xff5030, intensity: 7, flame: false },
  // ---- 第五批：外圈荒野的灯（固定光源池只把离主角最近的几盏点成真灯光，加多少都不涨帧成本）----
  { x: -30, y: 1.5, z: 28, color: 0xffb060, intensity: 12, flame: false },
  { x: 30, y: 1.5, z: 24, color: 0xffb060, intensity: 12, flame: false },
  { x: -26, y: 1.5, z: -6, color: 0xffa050, intensity: 12, flame: false },
  { x: 26, y: 1.5, z: -6, color: 0xffa050, intensity: 12, flame: false },
  { x: -12, y: 1.5, z: 40, color: 0xffb060, intensity: 11, flame: false },
  { x: 12, y: 1.5, z: 40, color: 0xffb060, intensity: 11, flame: false },
  { x: 0, y: 1.5, z: -42, color: 0xffa050, intensity: 11, flame: false },
  { x: 36, y: 1.5, z: -32, color: 0xffb060, intensity: 11, flame: false }
];

// ---------------- 手写基线布局（校验连续失败时的兜底） ----------------
const BASE_CONT = [
  ['basket', -16.6, 21.6], ['chest', -20, 22.4], ['basket', 15.6, 23.2], ['sack', 18.2, 21.2], ['crate', -6, 29.4], ['jar', 6, 17],
  ['jar', -7.3, 2], ['sack', -12, 5.8], ['crate', 6.8, 3], ['jar', 11, 6.8], ['chest', -13, -7.4], ['sack', -10.2, -5.6],
  ['rack', 13, -2.3], ['crate', 17.2, -6], ['jar', 2.5, 4.2], ['basket', -3.4, 7.5], ['crate', 1.6, -3.4], ['jar', 5.6, -10.1],
  ['crate', -5.9, -13.8], ['crate', 5.9, -13.8], ['rack', 11.6, -16.6], ['rack', 13.6, -16.6], ['jar', 15.6, -19.2], ['crate', 9.6, -22.4],
  ['sack', -13, -15.2], ['basket', -13, -21.4], ['chest', 5.25, -24.3], ['vault', 14.5, -26.6], ['jar', -5.25, -24.3], ['crate', 17.2, -24.4],
  // ---- 第五批：外圈的兜底容器 ----
  ['chest', 27, 21], ['crate', 31, 8], ['rack', 34, 13], ['jar', 37, 3], ['crate', 28, -7], ['sack', 33, -21], ['chest', 39, -13],
  ['crate', -27, 19], ['rack', -31, 6], ['jar', -35, 13], ['crate', -38, 1], ['sack', -34, -22], ['chest', -40, -15],
  ['crate', -16, 40], ['sack', 8, 41], ['jar', -32, 39], ['chest', 26, 20], ['crate', 30, 6], ['rack', -26, 18],
  ['crate', -30, 4], ['jar', -28, -8], ['chest', -36, 26], ['crate', -6, 40], ['sack', 6, 42], ['jar', 18, 40],
  ['crate', 32, 34], ['chest', -32, -32], ['sack', 28, -14], ['jar', -24, 34], ['rack', 40, 6], ['crate', -38, 28],
  ['jar', -6, 40], ['crate', 36, 26], ['sack', -40, 20], ['chest', 24, 32], ['crate', 34, 12], ['jar', -16, 42]
];
const BASE_SPAWN = [
  ['bandit', -6, 22, [[-6, 22], [5, 19]]], ['bandit', 6, 23, [[6, 23], [-5, 17]]], ['archer', -17, 19.2, null, 0.6], ['bandit', 14, 26, [[14, 26], [22, 18]]], ['bandit', -21, 25, [[-21, 25], [-12, 27]]],
  ['bandit', -6, 0, [[-6, 0], [-6, -8]]], ['bandit', 0, 6, [[0, 6], [6, -2]]], ['archer', 17.5, 2.5, null, -1.2], ['gunner', -15, -3, [[-15, -3], [-7.5, -3.2]]], ['shield', 0, -10.6, [[0, -10.6], [9, -10.8]]],
  ['bandit', -18.5, -9, [[-18.5, -9], [-18.5, 6]]], ['bandit', 18.2, -9.5, [[18.2, -9.5], [18.2, -2.6]]], ['archer', -3.5, -8.2, null, 0.4], ['shield', -1.6, -10.6, null, 0], ['bandit', 1.9, -10.2, null, 0.2],
  ['bandit', -8, -15.2, [[-8, -15.2], [8, -15.2]]], ['bandit', 9.5, -19, [[9.5, -19], [9.5, -14.5]]], ['archer', -8.5, -19.5, null, 0.5], ['gunner', 7.5, -22.8, null, -0.3],
  ['bandit', -4, -22.4, null, 0], ['shield', 4, -22.4, null, 0], ['boss', 0, -21.6, null, 0],
  ['bandit', 4, -4.5, [[4, -4.5], [0, -8]]], ['bandit', -2, 8.5, [[-2, 8.5], [8, 9.5]]], ['bandit', -12, -16, [[-12, -16], [-12, -24]]], ['shield', -5, -19.6, [[-5, -19.6], [5, -19.6]]],
  ['archer', 13.5, -14.2, null, -1.1], ['gunner', -16, -20, null, 0.8],
  // ---- 第五批：外圈的兜底岗位 ----
  ['bandit', 27, 21, [[27, 21], [33, 24]]], ['bandit', 31, 8, [[31, 8], [25, 2]]], ['archer', 34, 13, null, 0.7], ['bandit', 37, 3, [[37, 3], [41, 10]]],
  ['gunner', 28, -7, null, 0], ['archer', 33, -21, null, -0.8], ['bandit', 39, -13, [[39, -13], [39, -22]]], ['gunner', 34, -27, null, 1.1],
  ['bandit', -27, 19, [[-27, 19], [-33, 22]]], ['bandit', -31, 6, [[-31, 6], [-25, 0]]], ['archer', -35, 13, null, -0.7], ['bandit', -38, 1, [[-38, 1], [-42, 8]]],
  ['shield', -29, -8, null, 0], ['archer', -34, -22, null, 0.9], ['bandit', -40, -15, [[-40, -15], [-40, -23]]], ['gunner', -35, -28, null, -1.1],
  ['bandit', -16, 40, [[-16, 40], [-8, 38]]], ['bandit', 8, 41, [[8, 41], [16, 39]]], ['archer', -32, 39, null, 0.5], ['gunner', 32, 39, null, -0.6],
  ['bandit', -22, -42, [[-22, -42], [-14, -43]]], ['bandit', 18, -42, [[18, -42], [26, -43]]], ['archer', -38, -40, null, 1.2], ['gunner', 38, -40, null, -1.3],
  ['bandit', 24, 8, [[24, 8], [24, 0]]], ['archer', 40, -24, null, 1.2], ['bandit', -24, 4, [[-24, 4], [-24, -4]]], ['archer', -42, 20, null, -1.2],
  ['bandit', -30, 30, [[-30, 30], [-36, 32]]], ['bandit', 30, 30, [[30, 30], [36, 32]]], ['bandit', -8, -41, [[-8, -41], [-2, -43]]], ['shield', 4, -43, [[4, -43], [10, -41]]],
  ['archer', 22, 30, null, 0.8], ['bandit', 26, -27, [[26, -27], [30, -31]]], ['bandit', -27, -28, [[-27, -28], [-31, -32]]], ['gunner', 39, -13, null, 0]
];
const BASE_EXTRA = [['bandit', 22, 8, [[22, 8], [22, -6]]], ['bandit', -22, 2, [[-22, 2], [-22, -8]]], ['archer', 0, -13.6, null, 0], ['gunner', -12, -27, null, 0.6], ['shield', 12, -24, [[12, -24], [12, -13.5]]], ['bandit', 8, 12, [[8, 12], [-8, 12]]],
['bandit', 28, 17, [[28, 17], [34, 21]]], ['archer', -30, 10, null, 0.4], ['gunner', 36, -8, null, -1.1], ['shield', -36, 16, [[-36, 16], [-36, 6]]], ['bandit', 12, 41, [[12, 41], [2, 41]]], ['archer', -12, -42, null, 0.9],
['bandit', -16, 32, [[-16, 32], [-8, 30]]], ['gunner', 24, -20, null, 0.5]];

const mkExtracts = (openId, ez, wz) => [
  Object.assign({}, EXTRACT.east, { z: ez, open: openId === 'east' }),
  Object.assign({}, EXTRACT.west, { z: wz, open: openId === 'west' }),
  Object.assign({}, EXTRACT.secret, { open: true })
];
const mkPost = (kind, p, r, y) => ({ kind, x: p[0], z: p[1], yaw: y || 0, route: r || [[p[0], p[1]]] });
export function baseLayout(openId) {
  const L = {
    seed: 0, attempt: -1, fallback: true, openId, spawn: { x: openId === 'east' ? -38 : 38, z: 44 },
    extracts: mkExtracts(openId, -10, -10),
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
  for (const p of OUTER.props) if (p.t !== 'fence') keep.push({ x: p.x, z: p.z, r: p.t === 'rock' || p.t === 'tree' ? 1.8 : 2.6 });
  const all = L.spawns.concat(L.extra), segs = [];
  for (const s of all) { keep.push({ x: s.x, z: s.z, r: 2.3 }); for (const p of s.route) keep.push({ x: p[0], z: p[1], r: 2.3 }); for (let i = 0; i + 1 < s.route.length; i++) segs.push([s.route[i], s.route[i + 1]]); }
  if (L.patrol) for (let i = 0; i < L.patrol.route.length; i++) { const p = L.patrol.route[i], q = L.patrol.route[(i + 1) % L.patrol.route.length]; keep.push({ x: p[0], z: p[1], r: 2.3 }); segs.push([p, q]); }
  if (L.fire) keep.push({ x: L.fire.x, z: L.fire.z, r: 2.6 });
  const blocks = [[-22.6, 17.4, -17.4, 22.8], [13.6, 19.2, 19.8, 24.8], [-8.2, 26.2, -3.8, 30.4]];   // 土地庙 / 营帐 / 弃车
  const rects = L.barriers.map((b) => [b.x0 - 1.5, b.z0 - 1.5, b.x1 + 1.5, b.z1 + 1.5]);
  const out = [];
  // 先按 2.7 米的间距种；位置被容器 / 巡逻线 / 出生点让掉太多、种不满 135 丛时，再按 2.2 米补齐（数量恒定，场景对象数不随局数变）
  for (let pass = 0; pass < 2 && out.length < N_BAMBOO; pass++) {
    const gap = pass ? 2.2 : 2.7;
    for (let i = 0; i < 5000 && out.length < N_BAMBOO; i++) {
      const x = -34 + R() * 68, z = 10 + R() * 32;
      let bad = Math.abs(x - roadX(z)) < 2.7;   // 官道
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
  const xs = openId === 'east' ? SPAWN_E : SPAWN_W;
  L.spawn = { x: xs[Math.floor(R() * xs.length)][0], z: 44 };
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
  /* 撤离点让位：撤离点周围不许摆敌人岗位（也不许有巡逻折返点）。
     主角要站在撤离点等接应的人（60 秒），旁边蹲着敌人就等于必死。
     岗位池有一百多个，抽掉几个还有得抽 —— 敌人总数照旧，密度不降。 */
  const nearEx = (x, z) => L.extracts.some((e) => !e.need && Math.hypot(e.x - x, e.z - z) < EX_KEEP_R);
  const posts = shuffle(POSTS.slice(), R), need = Object.assign({}, NEED), spawns = [], taken = new Set();
  for (const k of shuffle(Object.keys(need), R)) {
    for (const p of posts) {
      if (need[k] <= 0) break;
      if (taken.has(p) || !p.k.includes(k) || blocked(p.p[0], p.p[1]) || (p.r && p.r.some((q) => blocked(q[0], q[1])))
          || nearEx(p.p[0], p.p[1]) || (p.r && p.r.some((q) => nearEx(q[0], q[1])))) continue;
      taken.add(p); need[k]--;
      spawns.push(mkPost(EK[k], p.p, p.r, p.y !== undefined ? p.y + (R() - 0.5) * 0.6 : (R() - 0.5) * 1.2));
    }
  }
  for (const p of posts) {   // 名额没凑满的用刀客补
    if (!need.b) break;
    if (taken.has(p) || blocked(p.p[0], p.p[1]) || (p.r && p.r.some((q) => blocked(q[0], q[1])))
        || nearEx(p.p[0], p.p[1]) || (p.r && p.r.some((q) => nearEx(q[0], q[1])))) continue;
    taken.add(p); need.b--; spawns.push(mkPost('bandit', p.p, p.r, (R() - 0.5) * 1.2));
  }
  const bx = [-1.5, 0, 1.5][Math.floor(R() * 3)];
  spawns.push(mkPost('boss', [bx, -21.6], null, 0));
  L.spawns = spawns;
  L.extra = shuffle(EXTRA.slice(), R).filter((e) => !blocked(e.p[0], e.p[1]) && !(e.r && e.r.some((q) => blocked(q[0], q[1])))
    && !nearEx(e.p[0], e.p[1]) && !(e.r && e.r.some((q) => nearEx(q[0], q[1])))).map((e) => mkPost(e.kind, e.p, e.r, e.y));
  // 6 事件：巡夜队（两人一队、提灯）、起火（雷击）—— 巡夜路线也不许经过撤离点
  if (R() < 0.5) {
    const pr = shuffle(PATROLS.slice(), R);
    for (const rt of pr) { if (rt.some((q) => nearEx(q[0], q[1]))) continue; L.patrol = { route: rt.slice(), n: 2 }; break; }
  }
  if (R() < 0.6) { const f = FIRES[Math.floor(R() * FIRES.length)]; L.fire = { x: f[0] + (R() - 0.5) * 2, z: f[1] + (R() - 0.5) * 2, t: 45 + R() * 60 }; }
  // 7 竹丛
  L.bamboo = genBamboo(L, R);
  return L;
}

/* 这一局用到的全部碰撞体：静态 + 容器 + 路障 + 竹丛 + 撤离门柱。
   own 标签（第六批）：容器 c0…、竹丛 b0… —— 运行时物件系统靠它改写 / 撤掉某一件的碰撞体 */
export function solidsOf(L) {
  const S = STATIC.solids.slice();
  L.containers.forEach((c, i) => S.push({ x0: c.x - 0.45, z0: c.z - 0.45, x1: c.x + 0.45, z1: c.z + 0.45, h: 0.8, sight: false, own: 'c' + i }));
  for (const b of L.barriers) S.push({ x0: b.x0, z0: b.z0, x1: b.x1, z1: b.z1, h: 1.6, sight: false, own: null });
  L.bamboo.forEach((q, i) => S.push({ x0: q.x - 0.45, z0: q.z - 0.45, x1: q.x + 0.45, z1: q.z + 0.45, h: 4, sight: false, own: 'b' + i }));
  for (const e of L.extracts) if (!e.need) for (const dz of [-2.1, 2.1]) { const x = e.x < 0 ? -43.2 : 43.2; S.push({ x0: x - 0.15, z0: e.z + dz - 0.15, x1: x + 0.15, z1: e.z + dz + 0.15, h: 3.4, sight: false, own: null }); }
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
