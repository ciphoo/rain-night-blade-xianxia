// ============================================================
// 联机结算写回存档的规则
//
// 为什么单独一个文件：服务端（node）和浏览器（客户端）都要用同一份规则，
// 两边各写一遍迟早会漂移 —— 这里定义一次，两边都 import 它。
//
// 谁来写存档：
//   · 登录了账号的玩家 → 服务端写（服务端是权威：货是它算的、局是它收的）
//   · 没登录的玩家     → 客户端写（没有云端档可写，就写本机那份）
//
// 规则本身：
//   · 撤离成功 → 本趟带走的货进「仓库」(stash)，钱货两清
//   · 撤离成功 → 这一趟算一次「撤出」(st.out)
//   · 人没了   → 算一次「身死」(st.dead)，货没了
//   · 每趟都算一次「出猎」(st.raids)、累加击杀、累加搜过的箱子
//   · 最好一趟的货值记进 st.best
//
// 注意：这里不把货值直接折成银两 —— 货进仓库，玩家自己在营地里按市价卖，
// 跟单机那套「搜到什么带什么、回来再卖」完全一致。
// ============================================================

const num = (v) => (typeof v === 'number' && isFinite(v) ? v : 0);

/* 把一行联机结算结果写进存档 m（就地改，返回这趟的摘要）。
   row = { value, kills, looted, out, dead, bag:[物品 id] } */
export function applyReward(m, row) {
  if (!m || typeof m !== 'object' || !row || typeof row !== 'object') return null;
  if (!Array.isArray(m.stash)) m.stash = [];
  if (!m.st || typeof m.st !== 'object') m.st = { raids: 0, out: 0, dead: 0, kills: 0, best: 0 };
  if (!m.gov || typeof m.gov !== 'object') m.gov = { stealth: 0, assault: 0, mixed: 0, loot: 0, boss: 0 };

  const kills = Math.max(0, num(row.kills));
  const looted = Math.max(0, num(row.looted));
  const value = Math.max(0, num(row.value));
  const out = !!row.out;
  const dead = !!row.dead;

  m.st.raids = num(m.st.raids) + 1;
  if (out) m.st.out = num(m.st.out) + 1;
  else if (dead) m.st.dead = num(m.st.dead) + 1;
  m.st.kills = num(m.st.kills) + kills;
  if (out && value > num(m.st.best)) m.st.best = value;
  m.gov.loot = num(m.gov.loot) + looted;

  // 撤离成功才带得走货；没撤出去的一律算丢在寨子里
  const bag = out && Array.isArray(row.bag) ? row.bag.filter((id) => typeof id === 'string' && id) : [];
  for (const id of bag) m.stash.push(id);

  return { items: bag.length, value, kills, looted, out, dead };
}

/* 从一段存档原文里把结算写进去（服务端用：存档是字符串，先解 JSON）。
   解不动 / 不是对象 → 返回 null（不写，宁可不动也别把档写坏）。 */
export function applyRewardToRaw(raw, row) {
  let m = null;
  try { m = (typeof raw === 'string' && raw) ? JSON.parse(raw) : raw; } catch (e) { m = null; }
  if (!m || typeof m !== 'object' || Array.isArray(m)) return null;
  const sum = applyReward(m, row);
  if (!sum) return null;
  return { meta: m, summary: sum, raw: JSON.stringify(m) };
}
