// ============================================================
// 可视视口（visualViewport）+ 刘海适配（两种方案可切换）
//
// iPhone Safari 横屏时底部工具栏会盖住屏幕一条，布局视口（innerWidth/innerHeight）
// 不会跟着缩 → 画面按布局视口渲染（看着被压缩）、#ui 铺满布局视口 →
// 虚拟按键被工具栏压住点不到。刘海在横屏时落在左右两侧，env(safe-area-inset-*)
// 只管设备安全区，这里把安全区量出来写成 CSS 变量让 UI 让位。
//
// 桌面浏览器 / standalone（加到主屏幕）：visualViewport 与 innerWidth/innerHeight
// 完全一致、安全区为 0 → 读出来的就是原来的值，行为一点不变。
//
// ---------------- 刘海适配：两种方案 ----------------
// 方案 A「整块避让」：渲染区整个缩进安全区 —— 画布 left = 安全区左边距，
//   宽 = 布局宽 − 安全区左右；刘海那侧留黑边，动作区完整不被切。画面小一点。
// 方案 B「满幅偏移」（默认）：画布仍按布局视口铺满（工具栏底下也照画），
//   但用 three.js 的 camera.setViewOffset 把「虚拟图像」往反方向偏半个刘海，
//   让安全区正好对应虚拟图像的中心 —— 刘海压在场景边缘、工具栏遮住的是场景外围，
//   主角与动作区始终落在安全区内，画面比方案 A 大。
//
// 几何（方案 B，画布坐标原点在画布左上角）：
//   画布宽 W、高 H；被遮住的边：左 Lb、右 Rb、上 Tb、下 Bb。
//   虚拟图像 fullW = W + Lb + Rb、fullH = H + Tb + Bb；
//   窗口偏移 ox = Rb、oy = Bb —— 窗口是虚拟图像里 [Rb, Rb+W] × [Bb, Bb+H] 那一块，
//   即：从左边切掉 Rb、从右边切掉 Lb（刘海在右时内容整体左移，反之右移）。
//   three.js 的 setViewOffset 顺手把 camera.aspect 设成 fullW/fullH，于是
//   视锥中心（= 主角所在）在画布上的位置正好是安全区中心
//   ((Lb + W − Rb) / 2, (Tb + H − Bb) / 2)，也就是「刘海压场景边缘、工具栏盖场景外围」。
// ============================================================

const root = document.documentElement;

/* 当前可视视口：w/h 是真正看得见的那块，top/left 是它在布局视口里的偏移 */
export const VP = { w: 0, h: 0, top: 0, left: 0, scale: 1, safeT: 0, safeR: 0, safeB: 0, safeL: 0 };

/* 画布矩形（按方案算出来的渲染区）与被遮住的边 */
export const CANVAS = { w: 0, h: 0, l: 0, t: 0, occL: 0, occR: 0, occT: 0, occB: 0, fullW: 0, fullH: 0, ox: 0, oy: 0 };

/* 刘海适配方案：'full' = 满幅偏移（默认）· 'inset' = 整块避让 */
const MODE_KEY = 'rainblade25d.notch';
let MODE = 'full';
export function getMode() { return MODE; }
/* 读取上次的设置（营帐页里选的），存不了就按默认 */
export function loadMode() {
  try { const k = localStorage.getItem(MODE_KEY); if (k === 'inset' || k === 'full') MODE = k; } catch (e) { /* 读不了就按默认 */ }
  return MODE;
}
/* 切换方案：立刻生效（同步 CSS 变量 + 相机偏移），并写进 localStorage */
export function setMode(m) {
  MODE = m === 'inset' ? 'inset' : 'full';
  try { localStorage.setItem(MODE_KEY, MODE); } catch (e) { /* 存不了就算了 */ }
  sync();
  return MODE;
}

/* 安全区探针：env() 只能从 CSS 里量，插一个 0 尺寸元素读它的 padding */
let probe = null;
function probeEl() {
  if (probe && probe.isConnected) return probe;
  probe = document.createElement('div');
  probe.id = '__safe';
  probe.style.cssText = 'position:fixed;top:0;left:0;width:0;height:0;visibility:hidden;pointer-events:none;'
    + 'padding-top:env(safe-area-inset-top);padding-right:env(safe-area-inset-right);'
    + 'padding-bottom:env(safe-area-inset-bottom);padding-left:env(safe-area-inset-left)';
  (document.body || root).appendChild(probe);
  return probe;
}

const num = (s) => { const v = parseFloat(s); return isFinite(v) ? v : 0; };

/* 读一次可视视口 + 安全区，并写进 CSS 变量（--vvw / --vvh / --vvtop / --vvleft / --safe-… / --cleft / --ctop / --cwidth / --cheight） */
export function sync() {
  const vv = window.visualViewport;
  const iw = window.innerWidth || 0, ih = window.innerHeight || 0;
  // 可视视口不会比布局视口大；拿不到或不合算就退回布局视口
  const use = !!(vv && vv.width > 0 && vv.height > 0 && vv.width <= iw + 1 && vv.height <= ih + 1);
  VP.w = Math.round(use ? vv.width : iw);
  VP.h = Math.round(use ? vv.height : ih);
  VP.top = Math.round(use ? (vv.offsetTop || 0) : 0);
  VP.left = Math.round(use ? (vv.offsetLeft || 0) : 0);
  VP.scale = use && vv.scale ? vv.scale : 1;

  const ov = window.__safeInsets || null;   // 测试/调试可覆盖安全区
  const cs = getComputedStyle(probeEl());
  VP.safeT = ov && ov.t != null ? ov.t : num(cs.paddingTop);
  VP.safeR = ov && ov.r != null ? ov.r : num(cs.paddingRight);
  VP.safeB = ov && ov.b != null ? ov.b : num(cs.paddingBottom);
  VP.safeL = ov && ov.l != null ? ov.l : num(cs.paddingLeft);

  // ---- 画布矩形 + 被遮住的边 ----
  const C = CANVAS;
  if (MODE === 'inset') {
    // 方案 A：整个渲染区缩进安全区，刘海那侧留黑边
    C.l = VP.left + VP.safeL; C.t = VP.top + VP.safeT;
    C.w = Math.max(64, VP.w - VP.safeL - VP.safeR);
    C.h = Math.max(64, VP.h - VP.safeT - VP.safeB);
    C.occL = C.occR = C.occT = C.occB = 0;
    C.fullW = C.w; C.fullH = C.h; C.ox = 0; C.oy = 0;
  } else {
    // 方案 B：画布满幅（按布局视口铺满），工具栏底下照画
    C.l = 0; C.t = 0; C.w = Math.max(64, iw); C.h = Math.max(64, ih);
    // 遮住画布的边：刘海（安全区）左右、工具栏（布局高 − 可视高）下边、Home 指示条
    C.occL = VP.safeL; C.occR = VP.safeR; C.occT = VP.safeT;
    C.occB = Math.max(ih - (VP.top + VP.h), VP.safeB);
    // 虚拟图像：多算一个刘海宽 / 一个工具栏高；窗口往反方向偏（切掉刘海那侧的内容）
    C.fullW = C.w + C.occL + C.occR;
    C.fullH = C.h + C.occT + C.occB;
    C.ox = C.occR;
    C.oy = C.occB;
  }

  const s = root.style;
  s.setProperty('--vvw', VP.w + 'px');
  s.setProperty('--vvh', VP.h + 'px');
  s.setProperty('--vvtop', VP.top + 'px');
  s.setProperty('--vvleft', VP.left + 'px');
  s.setProperty('--safe-t', VP.safeT + 'px');
  s.setProperty('--safe-r', VP.safeR + 'px');
  s.setProperty('--safe-b', VP.safeB + 'px');
  s.setProperty('--safe-l', VP.safeL + 'px');
  s.setProperty('--cleft', C.l + 'px');
  s.setProperty('--ctop', C.t + 'px');
  s.setProperty('--cwidth', C.w + 'px');
  s.setProperty('--cheight', C.h + 'px');
  // 可视高度比布局高度矮（Safari 工具栏展开）时按小屏排版：媒体查询看的是布局视口，iOS 上不准
  root.classList.toggle('vv480', VP.h <= 480);
  root.classList.toggle('vv380', VP.h <= 380);
  root.classList.toggle('vv240', VP.h <= 240);
  return VP;
}

/* 把偏移套到相机上：方案 B 用 setViewOffset（用更大的虚拟图像、取一个偏移窗口渲染到画布），
   方案 A 不需要偏移（画布本身已经避开安全区）。返回当前的几何，供测试与调试用。 */
export function applyCamera(cam) {
  const C = CANVAS;
  if (!cam) return C;
  // 四边都没被遮住（桌面 / 无刘海无工具栏）→ 一点都不偏移，行为跟第五批之前完全一样
  const noOcc = (C.occL + C.occR + C.occT + C.occB) <= 0.5;
  if (MODE === 'inset' || noOcc || !(C.fullW > 0)) {
    if (cam.view) { cam.clearViewOffset(); cam.aspect = C.w / C.h; cam.updateProjectionMatrix(); }
    return C;
  }
  // three.js 的 setViewOffset 会把 camera.aspect 设成 fullWidth/fullHeight —— 正是我们要的
  cam.setViewOffset(C.fullW, C.fullH, C.ox, C.oy, C.w, C.h);
  return C;
}

/* 可视视口变了就回调：工具栏展开/收起、旋屏、刘海方向变化 */
export function watch(cb) {
  const fire = () => { sync(); cb(VP); };
  const vv = window.visualViewport;
  if (vv && vv.addEventListener) { vv.addEventListener('resize', fire); vv.addEventListener('scroll', fire); }
  window.addEventListener('resize', fire);
  window.addEventListener('orientationchange', fire);
  return fire;
}
