// ============================================================
// iOS Safari：连点缩放 / 双指捏合 的拦截（第五批）
//
// iOS 10 起 Safari 忽略 viewport 里的 user-scalable=no —— 连点页面会触发双击缩放，
// 双指会捏合缩放。四道保险：
//   ① CSS：可点的东西 touch-action:manipulation（禁双击缩放、保留点击与滚动），
//      游戏区（画布 / 虚拟按键）touch-action:none（连捏合也禁）；
//      行囊 / 营帐 / 结算面板 touch-action:pan-y（还能滚）。
//   ② Safari 专有的捏合事件 gesturestart / gesturechange / gestureend：preventDefault 掉。
//   ③ 双击缩放：记住上一次 touchend 的时间与位置，300 毫秒内、28 像素内的第二次
//      touchstart 拦掉默认行为（默认行为 = 缩放）。按钮上的连点不拦 —— 按钮靠
//      ① 的 manipulation 解决，拦了反而点不动。
//   ④ 桌面：Ctrl + 滚轮的页面级缩放也拦掉（会把整页放大、破坏游戏画面）；
//      键盘的 Cmd/Ctrl + 加减号不拦，开发者要调试放大还能用。
//
// 拦了多少次挂在 window.__zoom 上，测试用它证明「确实拦到了、而且按钮还响应」。
// ============================================================

const DBL_T = 300, DBL_D = 28;

export function installZoomGuard() {
  const stat = { taps: 0, dbl: 0, gest: 0, wheel: 0, touch: 0 };
  window.__zoom = stat;

  // ② 捏合（Safari 专有）
  for (const t of ['gesturestart', 'gesturechange', 'gestureend']) {
    document.addEventListener(t, (e) => { stat.gest++; if (e.cancelable) e.preventDefault(); }, { passive: false });
  }
  // ③ 双击缩放
  let lastT = 0, lastX = 0, lastY = 0;
  document.addEventListener('touchend', (e) => {
    stat.taps++;
    const t = e.changedTouches && e.changedTouches[0];
    if (!t) return;
    lastT = (window.performance && performance.now) ? performance.now() : Date.now();
    lastX = t.clientX; lastY = t.clientY;
  }, { passive: true });
  document.addEventListener('touchstart', (e) => {
    stat.touch++;
    const t = e.changedTouches && e.changedTouches[0];
    if (!t) return;
    const el = e.target;
    // 按钮 / 链接上的连点交给 CSS 的 manipulation，别打断点击
    if (el && el.closest && el.closest('button,a,input,select,textarea,[data-act]')) return;
    const now = (window.performance && performance.now) ? performance.now() : Date.now();
    if (now - lastT < DBL_T && Math.hypot(t.clientX - lastX, t.clientY - lastY) < DBL_D) {
      stat.dbl++;
      if (e.cancelable) e.preventDefault();     // 拦掉第二次点击的默认行为（= 双击缩放）
    }
  }, { passive: false });
  // ④ 桌面：Ctrl + 滚轮不缩放整页（键盘的 Cmd/Ctrl + 加减号留着，开发者还能放大调试）
  document.addEventListener('wheel', (e) => { if (e.ctrlKey) { stat.wheel++; if (e.cancelable) e.preventDefault(); } }, { passive: false });
  return stat;
}
