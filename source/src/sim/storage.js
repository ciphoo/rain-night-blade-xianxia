// ============================================================
// 存档后端可注入
// 浏览器：默认 localStorage（隐私模式读不了就当新档，和原逻辑一致）
// 服务端：setStorage({ get, set, remove }) 注入内存 / D1 / Postgres
// 这样「同一个 sim 代码」既能跑在浏览器里，也能跑在 Worker 里，
// 局外进度（寨志 / 营造 / 行装 / 行囊）以后就能跟着账号走，而不是锁在浏览器里。
// ============================================================

let backend = null;

// 注入后端。传 null 恢复默认（localStorage）。
export function setStorage(b) { backend = b || null; }

// 浏览器里可能压根没有 localStorage（Worker / Node / 隐私模式）
function ls() {
  try { return (typeof localStorage !== 'undefined') ? localStorage : null; } catch (e) { return null; }
}

// 读。读不到（没有 / 被拒）一律当 null，与原 localStorage 版的「读不了就当新档」一致。
export function stGet(k) {
  if (backend) { try { return backend.get(k) || null; } catch (e) { return null; } }
  const l = ls(); if (!l) return null;
  try { return l.getItem(k); } catch (e) { return null; }
}

// 写。返回是否真的写成功 —— 调用方据此决定「备份是否留住了」这类状态。
export function stSet(k, v) {
  if (backend) { try { backend.set(k, v); return true; } catch (e) { return false; } }
  const l = ls(); if (!l) return false;
  try { l.setItem(k, v); return true; } catch (e) { return false; }
}

// 删
export function stRemove(k) {
  if (backend) { try { backend.remove(k); } catch (e) {} return; }
  const l = ls(); if (!l) return;
  try { l.removeItem(k); } catch (e) {}
}
