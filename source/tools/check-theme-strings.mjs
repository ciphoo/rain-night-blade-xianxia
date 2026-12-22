// 题材文案表自检：WUXIA（默认表）必须逐字等于 sim 里的现值。
// 为什么要有这个脚本：题材表是「表现层唯一入口」，默认表一旦和 sim 漂了，
// 武侠包的行为就不再是「改表之前那个样子」—— 回归就失去意义了。
// 跑法：node source/tools/check-theme-strings.mjs
import { ITEMS, KITS, BLDS, GOALS, TALENTS, UPG, SETS } from '../src/sim/items.js';
import { DIFF, EN, ALARM_NAME } from '../src/sim/combat.js';
import { WUXIA, XIANXIA, T, S } from '../src/theme/strings.js';

let bad = 0, n = 0;
const eq = (key, want, got) => {
  n++;
  if (want !== got) { bad++; console.log('FAIL ' + key + '\n  sim : ' + JSON.stringify(want) + '\n  表  : ' + JSON.stringify(got)); }
};

// 物品：显示名 / 说明 / 格上单字
for (const id of Object.keys(ITEMS)) {
  const d = ITEMS[id];
  eq('it.' + id, d.n, WUXIA['it.' + id]);
  eq('itd.' + id, d.d, WUXIA['itd.' + id]);
  eq('itg.' + id, d.g, WUXIA['itg.' + id]);
}
// 志业
for (const g of GOALS) { eq('goal.' + g.id, g.n, WUXIA['goal.' + g.id]); eq('goald.' + g.id, g.d, WUXIA['goald.' + g.id]); }
// 行装
for (const k of KITS) { eq('kit.' + k.id, k.n, WUXIA['kit.' + k.id]); eq('kitd.' + k.id, k.d, WUXIA['kitd.' + k.id]); }
// 营造
for (const b of BLDS) {
  eq('bld.' + b.id, b.n, WUXIA['bld.' + b.id]);
  eq('bldd.' + b.id, b.d, WUXIA['bldd.' + b.id]);
  eq('bldd2.' + b.id, b.d2, WUXIA['bldd2.' + b.id]);
}
// 天赋
const TALK = { '刀': 'blade', '影': 'shadow', '盗': 'thief' };
for (const row of TALENTS) for (const t of row) {
  eq('tal.' + t.id, t.n, WUXIA['tal.' + t.id]);
  eq('tald.' + t.id, t.d, WUXIA['tald.' + t.id]);
  const k = TALK[t.k];
  if (!k) { bad++; console.log('FAIL talk 分类没对上：' + t.k); }
  else eq('talk.' + k, t.k, WUXIA['talk.' + k]);
}
// 营帐升级
for (const u of UPG) { eq('upg.' + u.id, u.n, WUXIA['upg.' + u.id]); eq('upgd.' + u.id, u.d, WUXIA['upgd.' + u.id]); }
// 秘籍套装
SETS.forEach((s, i) => { eq('set.' + i, s.n, WUXIA['set.' + i]); eq('setd.' + i, s.d, WUXIA['setd.' + i]); });
// 难度
for (const d of DIFF) { eq('diff.' + d.id, d.n, WUXIA['diff.' + d.id]); eq('diffd.' + d.id, d.d, WUXIA['diffd.' + d.id]); }
// 敌人称呼
for (const k of Object.keys(EN)) eq('en.' + k, EN[k].name, WUXIA['en.' + k]);
// 警戒等级
ALARM_NAME.forEach((v, i) => eq('alarm.' + i, v, WUXIA['alarm.' + i]));

// XIANXIA 只允许覆盖 WUXIA 里已有的 key（不许凭空造 key，否则是打错字）
for (const k of Object.keys(XIANXIA)) {
  n++;
  if (!(k in WUXIA)) { bad++; console.log('FAIL XIANXIA 里有多余的 key：' + k); }
}
// 生效表：修仙主题下每个 key 都要有值
for (const k of Object.keys(WUXIA)) {
  n++;
  if (T[k] === undefined) { bad++; console.log('FAIL 生效表缺 key：' + k); }
}
// 兜底：查不到就返回调用方给的值
n++;
if (S('不存在的.key', '兜底') !== '兜底') { bad++; console.log('FAIL S() 兜底不对'); }

console.log((bad ? 'FAIL ' + bad + ' / ' : 'PASS ') + n + ' 条');
process.exit(bad ? 1 : 0);
