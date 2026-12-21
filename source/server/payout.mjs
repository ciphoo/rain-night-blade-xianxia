// ============================================================
// 联机结算发奖（服务端权威）
//
// 为什么在服务端发：货是服务端算的、局是服务端收的，奖励也该由服务端落账。
// 客户端只负责把结果显示出来 —— 改客户端伪造不出收益。
//
// 写回的规则在 src/sim/reward.js（浏览器和 Node 共用同一份，不会两处漂移）。
//
// 谁拿得到：
//   · 登录了账号、而且账号上已经有档 → 奖励写进云端那份档（客户端随后重新拉一次）
//   · 没登录 / 账号上还没档          → 服务端不写，客户端自己写本机那份
// ============================================================
import { SAVE_SLOT } from './auth.mjs';

export { SAVE_SLOT };

/* 一局结束，给每个玩家发奖。
   room  : Room 实例（room.result.players 是结算名单）
   accts : Map<玩家 id, { token, name }>（谁登录了）
   auth  : Auth 实例
   返回每人的发奖结果（要发给客户端看的那份） */
export function payRoom(room, accts, auth, slot = SAVE_SLOT) {
  const rows = [];
  const res = room && room.result;
  if (!res || !Array.isArray(res.players)) return rows;
  for (const p of res.players) {
    const a = accts && accts.get ? accts.get(p.id) : null;
    // bag 也带上：服务端没能写进账号时，客户端要靠自己这一份把货记到本机档里
    const base = { id: p.id, name: p.name, out: !!p.out, dead: !!p.dead, value: p.value, kills: p.kills, looted: p.looted, items: 0, bag: Array.isArray(p.bag) ? p.bag.slice() : [] };
    if (!a || !a.token) { rows.push(Object.assign({}, base, { saved: false, why: '没登录，奖励只在本机' })); continue; }
    const sum = auth.addReward(a.token, slot, p);
    if (!sum) { rows.push(Object.assign({}, base, { saved: false, why: '账号上还没有档，奖励先存本机' })); continue; }
    rows.push(Object.assign({}, base, { saved: true, why: '', items: sum.items, value: sum.value, kills: sum.kills, looted: sum.looted }));
  }
  return rows;
}
