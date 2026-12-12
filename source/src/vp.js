// ============================================================
// 可视视口（visualViewport）
//
// iPhone Safari 横屏时底部工具栏会盖住屏幕一条，布局视口（innerWidth/innerHeight）
// 不会跟着缩 → 画面按布局视口渲染（看着被压缩）、#ui 铺满布局视口 →
// 虚拟按键被工具栏压住点不到。刘海在横屏时落在左右两侧，env(safe-area-inset-*)
// 只管设备安全区，这里把安全区量出来写成 CSS 变量让 UI 让位。
//
// 桌面浏览器 / standalone（加到主屏幕）：visualViewport 与 innerWidth/innerHeight
// 完全一致、安全区为 0 → 读出来的就是原来的值，行为一点不变。
// ============================================================

const root = document.documentElement;

/* 当前可视视口：w/h 是真正看得见的那块，top/left 是它在布局视口里的偏移 */
export const VP = { w: 0, h: 0, top: 0, left: 0, scale: 1, safeT: 0, safeR: 0, safeB: 0, safeL: 0 };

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

/* 读一次可视视口 + 安全区，并写进 CSS 变量（--vvw/--vvh/--vvtop/--vvleft/--safe-*） */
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

  const s = root.style;
  s.setProperty('--vvw', VP.w + 'px');
  s.setProperty('--vvh', VP.h + 'px');
  s.setProperty('--vvtop', VP.top + 'px');
  s.setProperty('--vvleft', VP.left + 'px');
  s.setProperty('--safe-t', VP.safeT + 'px');
  s.setProperty('--safe-r', VP.safeR + 'px');
  s.setProperty('--safe-b', VP.safeB + 'px');
  s.setProperty('--safe-l', VP.safeL + 'px');
  // 可视高度比布局高度矮（Safari 工具栏展开）时按小屏排版：媒体查询看的是布局视口，iOS 上不准
  root.classList.toggle('vv480', VP.h <= 480);
  root.classList.toggle('vv380', VP.h <= 380);
  root.classList.toggle('vv240', VP.h <= 240);
  return VP;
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
