// ============================================================
// 物品、战利品表、格子背包、营地（仓库 / 行商 / 营帐）与本地存档
// ============================================================
export const RAR = [{ n: '凡', c: '#b8b2a4' }, { n: '良', c: '#5fbf6a' }, { n: '珍', c: '#4f9dff' }, { n: '绝', c: '#e8b23a' }];
// c: val 财货 / use 丹药 / weapon 兵器 / armor 护具 / charm 秘籍 / key 钥匙；w,h 只对要占格子的（行囊里的）物品有意义
export const ITEMS = {
  coin: { n: '铜钱串', c: 'val', r: 0, v: 40, w: 1, h: 1, g: '钱', d: '零碎铜钱，凑起来也够换一壶酒' },
  silver: { n: '碎银', c: 'val', r: 0, v: 90, w: 1, h: 1, g: '银', d: '散碎的银子，成色一般' },
  ingot: { n: '银锭', c: 'val', r: 1, v: 260, w: 1, h: 2, g: '锭', d: '整锭的官银，成色十足' },
  jade: { n: '玉佩', c: 'val', r: 1, v: 420, w: 1, h: 1, g: '玉', d: '温润的玉佩，城里有人收' },
  scroll: { n: '古画', c: 'val', r: 2, v: 680, w: 2, h: 1, g: '画', d: '一幅古画，卷轴还完好' },
  pearl: { n: '夜明珠', c: 'val', r: 3, v: 1500, w: 1, h: 1, g: '珠', d: '夜里会自己发光的珠子' },
  herb: { n: '草药', c: 'use', r: 0, v: 20, w: 1, h: 1, g: '药', use: 'heal', amt: 18, d: '恢复 18 气血' },
  ration: { n: '干粮', c: 'use', r: 0, v: 25, w: 1, h: 1, g: '粮', use: 'heal', amt: 30, d: '恢复 30 气血' },
  salve: { n: '金疮药', c: 'use', r: 1, v: 60, w: 1, h: 1, g: '疮', use: 'heal', amt: 55, d: '恢复 55 气血' },
  pill: { n: '大还丹', c: 'use', r: 2, v: 300, w: 1, h: 1, g: '丹', use: 'full', d: '气血全满' },
  focus: { n: '凝神丹', c: 'use', r: 1, v: 180, w: 1, h: 1, g: '神', use: 'haste', amt: 20, d: '20 秒内出刀更快' },
  cleaver: { n: '柴刀', c: 'weapon', r: 0, v: 0, g: '柴', dmg: 10, d: '刀伤 10' },
  willow: { n: '柳叶刀', c: 'weapon', r: 1, v: 300, g: '柳', dmg: 13, d: '刀伤 13' },
  goose: { n: '雁翎刀', c: 'weapon', r: 2, v: 900, g: '雁', dmg: 16, d: '刀伤 16' },
  ring: { n: '环首刀', c: 'weapon', r: 2, v: 1400, g: '环', dmg: 19, crit: 0.1, d: '刀伤 19 · 暴击 +10%' },
  zhanma: { n: '斩马刀', c: 'weapon', r: 3, v: 3200, g: '斩', dmg: 24, slow: 0.1, d: '刀伤 24 · 略慢' },
  cloth: { n: '布衣', c: 'armor', r: 0, v: 0, g: '布', red: 0, d: '无防护' },
  leather: { n: '皮甲', c: 'armor', r: 1, v: 350, g: '皮', red: 0.18, d: '减伤 18%' },
  iron: { n: '铁甲', c: 'armor', r: 2, v: 1200, g: '铁', red: 0.34, slow: 0.05, d: '减伤 34% · 略慢' },
  c_step: { n: '踏雪', c: 'charm', r: 2, v: 800, g: '踏', fx: { dash: 0.65 }, d: '闪避冷却 -35%' },
  c_breath: { n: '吐纳', c: 'charm', r: 2, v: 700, g: '吐', fx: { hp: 30, regen: 3 }, d: '气血上限 +30 · 脱战回血' },
  c_blade: { n: '刀意', c: 'charm', r: 2, v: 900, g: '意', fx: { crit: 0.2 }, d: '暴击率 +20%' },
  c_hand: { n: '搜刮手', c: 'charm', r: 1, v: 400, g: '搜', fx: { search: 0.6 }, d: '搜刮时间 -40%' },
  c_night: { n: '夜行', c: 'charm', r: 1, v: 450, g: '夜', fx: { sight: 0.7 }, d: '敌人察觉距离 -30%' },
  key: { n: '铜钥匙', c: 'key', r: 1, v: 120, w: 1, h: 1, g: '钥', d: '打开上锁的箱子（用掉）' },
  token: { n: '寨主令', c: 'key', r: 3, v: 2000, w: 1, h: 1, g: '令', d: '可从寨后密道撤离' },
  pack: { n: '行囊', c: 'pack', r: 1, v: 600, w: 2, h: 2, g: '囊', d: '在仓库里使用：行囊永久 +6 格' }
};
// 战利品表：[物品, 概率]。容器种类：basket 药篓 / sack 粮袋 / crate 木箱 / rack 兵器架 / jar 酒坛 / chest 宝箱 / vault 宝库 / corpse 尸首 / boss 寨主
export const LOOT = {
  basket: [['herb', 0.55], ['salve', 0.35], ['focus', 0.1], ['ration', 0.3]],
  sack: [['ration', 0.55], ['coin', 0.5], ['silver', 0.18]],
  crate: [['coin', 0.6], ['silver', 0.35], ['ingot', 0.08], ['leather', 0.07], ['willow', 0.08], ['key', 0.12], ['ration', 0.2], ['c_hand', 0.04], ['c_night', 0.04]],
  rack: [['willow', 0.4], ['goose', 0.14], ['ring', 0.05], ['leather', 0.2], ['iron', 0.06]],
  jar: [['coin', 0.7], ['silver', 0.4], ['jade', 0.06]],
  chest: [['ingot', 0.75], ['jade', 0.45], ['scroll', 0.3], ['pearl', 0.08], ['goose', 0.22], ['ring', 0.1], ['iron', 0.18], ['key', 0.3], ['pill', 0.35], ['c_step', 0.1], ['c_breath', 0.1], ['c_blade', 0.1]],
  vault: [['pearl', 0.65], ['scroll', 0.75], ['ingot', 1.0], ['ingot', 0.8], ['zhanma', 0.4], ['pill', 0.6], ['c_step', 0.3], ['c_breath', 0.3], ['c_blade', 0.3]],
  corpse: [['coin', 0.4], ['silver', 0.12], ['salve', 0.1], ['ration', 0.08], ['key', 0.04]],
  boss: [['ingot', 1], ['jade', 0.8], ['scroll', 0.5], ['pill', 0.6]]   // 寨主令不在表里：rollLoot 会把概率截到 0.96，抽不到就白杀，改为击杀时必掉（见 game.js _kill）
};
export function rollLoot(kind, mul, zoneK) {
  const out = [], zk = zoneK || 1;
  for (const [id, p] of LOOT[kind]) if (Math.random() < Math.min(0.96, p * (mul || 1) * (ITEMS[id].r >= 2 ? zk : 1))) out.push(id);
  if (!out.length) out.push(LOOT[kind][0][0]);
  return out;
}

/* 格子背包：物品按 w×h 占格，自动找第一个放得下的位置 */
export class Bag {
  constructor(cols, rows) { this.cols = cols; this.rows = rows; this.items = []; }
  _free(x, y, w, h, skip) {
    if (x + w > this.cols || y + h > this.rows) return false;
    for (const it of this.items) { if (it === skip) continue; if (x < it.x + it.w && x + w > it.x && y < it.y + it.h && y + h > it.y) return false; }
    return true;
  }
  find(id) { const d = ITEMS[id]; if (!d) return null; const w = d.w || 1, h = d.h || 1; for (let y = 0; y < this.rows; y++) for (let x = 0; x < this.cols; x++) if (this._free(x, y, w, h)) return { x, y }; return null; }
  add(id) { const p = this.find(id); if (!p) return false; const d = ITEMS[id]; this.items.push({ id, x: p.x, y: p.y, w: d.w || 1, h: d.h || 1 }); return true; }
  removeAt(i) { return this.items.splice(i, 1)[0]; }
  has(id) { return this.items.some((i) => i.id === id); }
  take(id) { const i = this.items.findIndex((k) => k.id === id); return i >= 0 ? this.items.splice(i, 1)[0] : null; }
  used() { return this.items.reduce((s, i) => s + i.w * i.h, 0); }
  cap() { return this.cols * this.rows; }
  best() { let r = 0; for (const i of this.items) r = Math.max(r, ITEMS[i.id].r); return r; }
}

/* ---------- 第九批：寨志 · 局外成长 2.0 ----------
   营造用带回的银两 + 指定财货 / 药材（从仓库或行囊里扣），一阶解锁一套「行装」（每局出门选一套），
   二阶是永久传承、由跨局「志业」解锁。所有东西都在局内真实生效，且尽量改变玩法取舍而不只是加数值。 */
export const BLD_IDS = ['watch', 'fire', 'vault', 'clinic'];
export const GOV_IDS = ['stealth', 'assault', 'mixed', 'loot', 'boss'];
export const KITS = [
  { id: '', n: '空手', d: '不多带东西', bld: null },
  { id: 'fire', n: '火折包', d: '开局火折子 +2（不占行囊格）', bld: 'fire' },
  { id: 'med', n: '金疮包', d: '开局行囊多 1 金疮药 + 1 干粮（占 2 格；本局用剩的交回，不带走）', bld: 'clinic' },
  { id: 'lock', n: '开锁包', d: '开局行囊多 1 把铜钥匙（占 1 格；本局没用掉的交回，不带走）', bld: 'vault' },
  { id: 'route', n: '引路包', d: '开局小地图标出全寨宝箱 / 宝库', bld: 'watch' }
];
export const BLDS = [
  { id: 'watch', n: '望楼', d: '踩点：解锁「引路包」，开局小地图标出全寨宝箱与宝库', d2: '暗桩：接应的人每局 15 秒就到，不必再花银两打点',
    cost: [{ silver: 300, mats: [['coin', 3]] }, { silver: 1200, mats: [['jade', 1], ['scroll', 1]] }], goal: 'stealth' },
  { id: 'fire', n: '火器房', d: '火折包：开局多带 2 枚火折子（不占格，点火引敌更宽裕）', d2: '火种：每局再额外多带 2 枚火折子',
    cost: [{ silver: 300, mats: [['silver', 2]] }, { silver: 1000, mats: [['ingot', 2], ['scroll', 1]] }], goal: 'best' },
  { id: 'vault', n: '暗渠', d: '开锁包：开局多带 1 把铜钥匙（占 1 格，可开上锁宝箱）', d2: '暗渡陈仓：寨后密道无需寨主令即可撤离',
    cost: [{ silver: 450, mats: [['ingot', 1]] }, { silver: 1400, mats: [['pearl', 1]] }], goal: 'assault' },
  { id: 'clinic', n: '药庐', d: '金疮包：开局多带 1 金疮药 + 1 干粮（占 2 格）', d2: '回春：每局一次，受致命伤时自动回 35% 气血并短暂无敌',
    cost: [{ silver: 300, mats: [['herb', 2]] }, { silver: 1000, mats: [['jade', 1], ['salve', 2]] }], goal: 'loot' }
];
export const GOALS = [
  { id: 'stealth', n: '夜行无声', d: '潜行撤离（结算路线「夜行无声」）', need: 3, bld: 'watch' },
  { id: 'assault', n: '血路杀出', d: '强攻撤离（结算路线「血路杀出」）', need: 3, bld: 'vault' },
  { id: 'best', n: '满载而归', d: '单局带出财货估值', need: 2000, bld: 'fire' },
  { id: 'loot', n: '翻箱倒柜', d: '累计搜刮容器（身死也照算）', need: 40, bld: 'clinic' }
];
export function countOf(m, id) {
  let n = 0;
  for (const w of ['stash', 'bag']) if (Array.isArray(m[w])) for (const x of m[w]) if (x === id) n++;
  return n;
}
export function kitUnlocked(m, k) {
  if (!k) return true;
  const K = KITS.find((x) => x.id === k);
  return !!(K && K.bld && m.bld && m.bld[K.bld] >= 1);
}
/* 本局实际生效的行装（存档里选的已解锁才生效，否则按空手） */
export function kitOf(m) { return m.kit && kitUnlocked(m, m.kit) ? m.kit : ''; }
export function setKit(m, k) {
  if (k === '') { m.kit = ''; return true; }
  if (!kitUnlocked(m, k)) return false;
  m.kit = k; return true;
}
/* 第十批：按当前解锁与身上补给推荐一套行装（纯函数、只给建议，不改任何数值；按固定优先级取第一套已解锁且合适的） */
export function recommendKit(m) {
  const keyN = countOf(m, 'key');
  if (kitUnlocked(m, 'lock') && keyN === 0) return { kit: 'lock', why: '暗渠已建、身上没钥匙：开局带 1 把铜钥匙开上锁宝箱' };
  if (kitUnlocked(m, 'med') && countOf(m, 'salve') + countOf(m, 'ration') < 2) return { kit: 'med', why: '药庐已建、补给不足：多带 1 金疮药 + 1 干粮' };
  if (kitUnlocked(m, 'fire')) return { kit: 'fire', why: '火器房已建：多带 2 枚火折子，点火引敌更宽裕' };
  if (kitUnlocked(m, 'route')) return { kit: 'route', why: '望楼已建：开局标出全寨宝箱 / 宝库' };
  return { kit: '', why: '' };
}
export function goalVal(m, id) {
  if (id === 'best') return (m.st && m.st.best) || 0;
  return (m.gov && m.gov[id]) || 0;
}
export function goalsOf(m) {
  return GOALS.map((g) => {
    const raw = goalVal(m, g.id), B = BLDS.find((x) => x.id === g.bld);
    return { id: g.id, n: g.n, d: g.d, need: g.need, raw, val: Math.min(g.need, raw), done: raw >= g.need, bld: g.bld, bn: B ? B.n : '' };
  });
}
/* 下一阶营造的信息（UI / 测试共用）：缺什么、是否满足 */
export function nextBld(m, id) {
  const B = BLDS.find((x) => x.id === id), lv = (m.bld && m.bld[id]) || 0;
  if (!B || lv >= 2) return { lv: Math.min(lv, 2), max: 2, done: lv >= 2, can: false };
  const c = B.cost[lv];
  const mats = c.mats.map(([iid, n]) => { const have = countOf(m, iid); return { id: iid, n, have, ok: have >= n }; });
  const goal = lv === 1 ? GOALS.find((g) => g.id === B.goal) : null;
  const gv = goal ? goalVal(m, goal.id) : 0, goalOk = !goal || gv >= goal.need;
  const silverOk = m.silver >= c.silver, matsOk = mats.every((x) => x.ok);
  return { lv, max: 2, done: false, silver: c.silver, silverOk, mats, matsOk,
    goal: goal ? { id: goal.id, n: goal.n, d: goal.d, need: goal.need, have: Math.min(goal.need, gv), ok: goalOk } : null,
    goalOk, can: silverOk && matsOk && goalOk };
}
function takeItems(m, id, n) {
  let need = n;
  for (const w of ['stash', 'bag']) {
    if (!Array.isArray(m[w])) continue;
    for (let i = m[w].length - 1; i >= 0 && need > 0; i--) if (m[w][i] === id) { m[w].splice(i, 1); need--; }
  }
}
export function upgradeBld(m, id) {
  const n = nextBld(m, id);
  if (n.done || !n.can || !BLD_IDS.includes(id)) return false;
  const c = BLDS.find((x) => x.id === id).cost[n.lv];
  m.silver -= c.silver;
  for (const [iid, k] of c.mats) takeItems(m, iid, k);
  m.bld[id] = n.lv + 1;
  return true;
}
/* 第十批：推荐营造 —— 按「望楼 / 火器房 / 暗渠 / 药庐」的固定顺序，挑第一座眼下就能建 / 升的（钱、料、志业都够） */
export function recommendBld(m) {
  for (const B of BLDS) { const n = nextBld(m, B.id); if (!n.done && n.can) return B.id; }
  return null;
}

/* ---------- 营地存档 ---------- */
const KEY = 'rainblade25d.v1';
const BAD_KEY = KEY + '.bad';
export function defaultMeta() {
  return { v: 2, silver: 0, stash: [], bag: ['salve', 'salve', 'ration', 'ration'], equip: { weapon: 'cleaver', armor: 'cloth', charm: [null, null] }, up: { hp: 0, atk: 0, dash: 0, trade: 0 }, bagRows: 4, st: { raids: 0, out: 0, dead: 0, kills: 0, best: 0 }, tal: [null, null, null], talSpent: 0, lim: { c: -1, sold: [] },
    bld: { watch: 0, fire: 0, vault: 0, clinic: 0 }, kit: '', gov: { stealth: 0, assault: 0, mixed: 0, loot: 0, boss: 0 } };
}
/* 最近一次读档的结果，营地页据此提示：
   bad = 整档作废（原始串已备份到 rainblade25d.v1.bad，并回退默认档）；dropped = 就地剔除了几件不认识的物品；tokenSilver = 旧存档里的寨主令折成的银两 */
export const saveState = { bad: false, backed: false, dropped: 0, tokenSilver: 0, dismissed: false };
const isObj = (v) => !!v && typeof v === 'object' && !Array.isArray(v);
const isNum = (v) => typeof v === 'number' && Number.isFinite(v);
const isLv = (v) => Number.isInteger(v) && v >= 0 && v <= 3;
const known = (id) => typeof id === 'string' && Object.prototype.hasOwnProperty.call(ITEMS, id);
const isKind = (id, c) => known(id) && ITEMS[id].c === c;

/* 逐字段校验。结构坏了（不是对象 / 版本不符 / 缺 equip·up·st·bag·stash·charm / 类型不对 / 升级等级不是 0–3 的整数）→ 返回 null，整档作废；
   只是含未知物品 id、bagRows 越界 → 就地修好（剔除、夹到 4–7），进度不丢。正常存档原样返回 */
function repairMeta(raw) {
  if (!isObj(raw) || (raw.v !== 1 && raw.v !== 2) || !isObj(raw.equip) || !isObj(raw.up) || !isObj(raw.st)) return null;
  if (!Array.isArray(raw.bag) || !Array.isArray(raw.stash) || !Array.isArray(raw.equip.charm)) return null;
  if (!isNum(raw.silver) || !isNum(raw.bagRows)) return null;
  for (const k of ['hp', 'atk', 'dash', 'trade']) if (!isLv(raw.up[k])) return null;
  for (const k of ['raids', 'out', 'dead', 'kills', 'best']) if (!isNum(raw.st[k])) return null;
  // v2 新增的营造 / 行装 / 志业字段：缺了或写坏了按结构坏处理（整档安全回退）；v1 老档没有这些字段，静默补默认值
  const v2 = raw.v === 2;
  if (v2) {
    if (!isObj(raw.bld) || !isObj(raw.gov) || typeof raw.kit !== 'string') return null;
    for (const k of BLD_IDS) if (!(Number.isInteger(raw.bld[k]) && raw.bld[k] >= 0 && raw.bld[k] <= 2)) return null;
    for (const k of GOV_IDS) if (!isNum(raw.gov[k])) return null;
    if (!KITS.some((x) => x.id === raw.kit)) return null;
  }
  const m = defaultMeta();
  let dropped = 0;
  const keep = (id) => { if (known(id)) return true; dropped++; return false; };
  m.silver = Math.max(0, Math.floor(raw.silver));
  m.bag = raw.bag.filter(keep);
  m.stash = raw.stash.filter(keep);
  m.equip.weapon = isKind(raw.equip.weapon, 'weapon') ? raw.equip.weapon : (dropped++, 'cleaver');
  m.equip.armor = isKind(raw.equip.armor, 'armor') ? raw.equip.armor : (dropped++, 'cloth');
  for (let i = 0; i < 2; i++) { const id = raw.equip.charm[i]; if (id === null || id === undefined) continue; if (isKind(id, 'charm')) m.equip.charm[i] = id; else dropped++; }
  for (const k of ['hp', 'atk', 'dash', 'trade']) m.up[k] = raw.up[k];
  for (const k of ['raids', 'out', 'dead', 'kills', 'best']) m.st[k] = Math.max(0, Math.floor(raw.st[k]));
  m.bagRows = Math.min(7, Math.max(4, Math.floor(raw.bagRows)));
  // 第三批新加的字段：老存档没有、或写坏了，就静默补默认值（不算「修过」，不弹提示、不备份）
  m.tal = [null, null, null];
  if (Array.isArray(raw.tal)) for (let i = 0; i < 3; i++) { const id = raw.tal[i]; if (typeof id === 'string' && TALENTS[i].some((x) => x.id === id)) m.tal[i] = id; }
  m.talSpent = isNum(raw.talSpent) ? Math.max(0, Math.floor(raw.talSpent)) : 0;
  m.lim = isObj(raw.lim) && isNum(raw.lim.c) && Array.isArray(raw.lim.sold) ? { c: Math.floor(raw.lim.c), sold: raw.lim.sold.filter(known).slice(0, 8) } : { c: -1, sold: [] };
  if (v2) {
    for (const k of BLD_IDS) m.bld[k] = raw.bld[k];
    for (const k of GOV_IDS) m.gov[k] = Math.max(0, Math.floor(raw.gov[k]));
    m.kit = raw.kit;
  }
  // 寨主令不再跨局：旧存档里带在身上的，按卖价折成银两
  let tokenSilver = 0;
  for (const w of ['bag', 'stash']) { const n = m[w].length; m[w] = m[w].filter((id) => id !== 'token'); tokenSilver += (n - m[w].length) * sellPrice(m, 'token'); }
  m.silver += tokenSilver;
  return { m, dropped, tokenSilver };
}
export function loadMeta() {
  const S = saveState; S.bad = S.backed = false; S.dropped = 0; S.tokenSilver = 0; S.dismissed = false;
  let raw = null;
  try { raw = localStorage.getItem(KEY); } catch (e) { return defaultMeta(); }   // 隐私模式下读不了，当新档
  if (raw === null) return defaultMeta();
  let r = null;
  try { r = repairMeta(JSON.parse(raw)); } catch (e) { r = null; }
  if (r) {
    S.dropped = r.dropped; S.tokenSilver = r.tokenSilver;
    // 就地修好的档也留一份原始串：万一修错了，rainblade25d.v1.bad 里还有没动过的版本
    if (S.dropped || S.tokenSilver) { try { localStorage.setItem(BAD_KEY, raw); S.backed = true; } catch (e) { /* 备份存不了就算了 */ } }
    return r.m;
  }
  try { localStorage.setItem(BAD_KEY, raw); S.backed = true; } catch (e) { /* 备份存不了就算了 */ }
  S.bad = true;
  return defaultMeta();
}
export function saveMeta(m) { try { localStorage.setItem(KEY, JSON.stringify(m)); } catch (e) { /* 隐私模式下存不了就算了 */ } }
export function resetMeta() { try { localStorage.removeItem(KEY); } catch (e) { /* 同上 */ } return loadMeta(); }
export function rowsOf(m) { return m.bagRows + (m.tal && m.tal[0] === 'hand' ? 1 : 0); }
export function bagOf(m) { const b = new Bag(6, rowsOf(m)); for (const id of m.bag) b.add(id); return b; }
export function flushBag(m, b) { m.bag = b.items.map((i) => i.id); }
export function sellPrice(m, id) {
  const d = ITEMS[id]; if (!d) return 0;
  let p = d.v * (0.6 + 0.1 * m.up.trade);
  if (d.c === 'val') { if (m.tal && m.tal[2] === 'fence') p *= 1.15; p *= marketOf(m).k(id); }
  return Math.round(p);
}
export function buyPrice(id) { const d = ITEMS[id]; return d ? Math.round(d.v * 1.5) : 0; }
export function sell(m, id, where) { const a = m[where], i = a.indexOf(id); if (i < 0 || !known(id)) return false; a.splice(i, 1); m.silver += sellPrice(m, id); return true; }
export function sellAll(m) { let n = 0, v = 0; m.stash = m.stash.filter((id) => { if (known(id) && ITEMS[id].c === 'val') { n++; v += sellPrice(m, id); return false; } return true; }); m.silver += v; return { n, v }; }
export function buy(m, id) {
  if (!known(id)) return false;
  const p = buyPrice(id); if (m.silver < p) return false;
  if (ITEMS[id].c === 'pack') { if (m.bagRows >= 7) return false; m.silver -= p; m.bagRows++; return true; }
  m.stash.push(id); m.silver -= p; return true;
}
export const BUY = ['salve', 'ration', 'focus', 'willow', 'leather', 'iron', 'key', 'goose', 'pack'];
export const UPG = [
  { id: 'hp', n: '药庐', d: '气血上限 +15', cost: [300, 800, 2000] },
  { id: 'atk', n: '铁匠', d: '刀伤 +10%', cost: [400, 1000, 2400] },
  { id: 'dash', n: '轻功', d: '闪避冷却 -12%', cost: [300, 800, 1800] },
  { id: 'trade', n: '行商', d: '卖价 +10%', cost: [300, 700, 1600] }
];
export function upgrade(m, id) { const u = UPG.find((k) => k.id === id), lv = m.up[id]; if (!u || lv >= u.cost.length || m.silver < u.cost[lv]) return false; m.silver -= u.cost[lv]; m.up[id]++; return true; }
/* 把一组物品按顺序放进一只新行囊，返回放不下的 id（空数组 = 全部放得下）。
   营地里的行囊是「id 数组」，放不下的东西会留在数据里却在格子上看不见，所以凡是往 m.bag 塞东西之前都先问一遍这个 */
export function unplaced(m, ids) { const b = new Bag(6, rowsOf(m)), out = []; for (const id of ids) if (!b.add(id)) out.push(id); return out; }
/* 装备：成功返回 true；失败返回一句给玩家看的原因（不做任何改动） */
export function equip(m, id, from) {
  const d = ITEMS[id], a = m[from], i = a.indexOf(id); if (!d || i < 0) return '没有这件东西';
  const slot = d.c === 'weapon' ? 'weapon' : d.c === 'armor' ? 'armor' : 'charm';
  if (slot === 'charm') { if (m.equip.charm[0] && m.equip.charm[1]) return '两格秘籍都满了'; m.equip.charm[m.equip.charm[0] ? 1 : 0] = id; a.splice(i, 1); return true; }
  const old = m.equip[slot];
  if (from === 'bag' && old) {
    // 换下来的旧装备要放回行囊：先按「拿掉新装备、放进旧装备」模拟一遍，放不下就整步不做，绝不留下看不见的物品
    const rest = a.slice(); rest.splice(i, 1); rest.push(old);
    if (unplaced(m, rest).length) return '行囊放不下换下来的旧装备';
  }
  m.equip[slot] = id; a.splice(i, 1); if (old) a.push(old);
  return true;
}
export function unequip(m, slot, k) {
  const id = slot === 'charm' ? m.equip.charm[k] : m.equip[slot];
  if (!id || id === 'cleaver' || id === 'cloth') return false;
  if (slot === 'charm') m.equip.charm[k] = null; else m.equip[slot] = slot === 'weapon' ? 'cleaver' : 'cloth';
  m.stash.push(id); return true;
}
export function move(m, id, from, to) {
  const a = m[from], i = a.indexOf(id); if (i < 0) return false;
  if (to === 'bag' && !bagOf(m).add(id)) return false;
  a.splice(i, 1); m[to].push(id); return true;
}
export function usePack(m, id) { if (!known(id) || ITEMS[id].c !== 'pack') return false; const i = m.stash.indexOf(id); if (i < 0 || m.bagRows >= 7) return false; m.stash.splice(i, 1); m.bagRows++; return true; }
/* ---------- 天赋：三层，每层刀 / 影 / 盗三选一（互斥）。修习扣银两，洗点退六成 ---------- */
export const TALENT_COST = [600, 1500, 3500];
export const TALENTS = [
  [{ id: 'edge', k: '刀', n: '重刃', d: '蓄力重击伤害 +25%' }, { id: 'light', k: '影', n: '轻身', d: '闪避冷却 -15%' }, { id: 'hand', k: '盗', n: '巧手', d: '行囊 +1 行' }],
  [{ id: 'chain', k: '刀', n: '连环', d: '连招第三刀伤害 +40%' }, { id: 'hide', k: '影', n: '匿迹', d: '敌人察觉你的速度 -25%' }, { id: 'greed', k: '盗', n: '贪心', d: '每处容器 20% 机会多摸一件' }],
  [{ id: 'blood', k: '刀', n: '饮血', d: '暴击时回 4 点气血' }, { id: 'shadow', k: '影', n: '残影', d: '极限闪避的子弹时间 +0.35 秒' }, { id: 'fence', k: '盗', n: '销赃', d: '财货卖价 +15%' }]
];
export function learnTalent(m, tier, id) {
  if (!TALENTS[tier] || !Array.isArray(m.tal) || m.tal[tier]) return false;
  if (!TALENTS[tier].some((x) => x.id === id) || m.silver < TALENT_COST[tier]) return false;
  m.silver -= TALENT_COST[tier]; m.tal[tier] = id; m.talSpent = (m.talSpent || 0) + TALENT_COST[tier];
  return true;
}
/* 洗点：退六成。成功返回 true；失败返回一句给玩家看的原因（不做任何改动） */
export function respecTalents(m) {
  if (!Array.isArray(m.tal) || !m.tal.some((x) => x)) return '还没有学任何天赋';
  if (m.tal[0] === 'hand' && unplaced(m, m.bag).length) return '行囊最下面一行还有东西，先腾出来再洗点';
  m.silver += Math.round((m.talSpent || 0) * 0.6); m.tal = [null, null, null]; m.talSpent = 0;
  return true;
}
/* 秘籍套装：两本凑齐才有的额外效果 */
export const SETS = [{ a: 'c_step', b: 'c_night', n: '来去无踪', d: '敌人察觉你的速度再 -25%' }, { a: 'c_breath', b: 'c_blade', n: '生生刀意', d: '暴击时回 4 点气血' }];

/* ---------- 行情：每两趟换一次。两种财货紧俏（卖价 ×1.35），两种滞销（×0.75），其余不动 ---------- */
const VALS = ['coin', 'silver', 'ingot', 'jade', 'scroll', 'pearl'];
const mrand = (n) => { let a = (n ^ 0x9E3779B9) >>> 0; return () => { a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; };
const cycleOf = (m) => Math.floor((m.st.raids || 0) / 3);
export function marketOf(m) {
  const R = mrand(Math.floor((m.st.raids || 0) / 2) * 7919 + 17), ids = VALS.slice();
  for (let i = ids.length - 1; i > 0; i--) { const j = Math.floor(R() * (i + 1)), q = ids[i]; ids[i] = ids[j]; ids[j] = q; }
  const hot = ids.slice(0, 2), slow = ids.slice(2, 4);
  return { hot, slow, k: (id) => (hot.indexOf(id) >= 0 ? 1.35 : slow.indexOf(id) >= 0 ? 0.75 : 1) };
}
/* ---------- 限量货：每三趟换一批，每样只有一件，比行商平时便宜 ---------- */
const LOTS = [['pill', 1.2], ['c_hand', 1.2], ['c_night', 1.2], ['c_step', 1.2], ['c_breath', 1.2], ['c_blade', 1.2], ['ring', 1.15], ['zhanma', 1.1]];
export function shopOf(m) {
  const c = cycleOf(m);
  if (!isObj(m.lim) || m.lim.c !== c || !Array.isArray(m.lim.sold)) m.lim = { c, sold: [] };   // 换了一批：已售清零
  const R = mrand(c * 104729 + 31), ids = LOTS.slice();
  for (let i = ids.length - 1; i > 0; i--) { const j = Math.floor(R() * (i + 1)), q = ids[i]; ids[i] = ids[j]; ids[j] = q; }
  return ids.slice(0, 4).map((l) => ({ id: l[0], price: Math.round(ITEMS[l[0]].v * l[1]), left: m.lim.sold.indexOf(l[0]) >= 0 ? 0 : 1 }));
}
export function buyLimited(m, id) {
  const lot = shopOf(m).find((l) => l.id === id);
  if (!lot || lot.left <= 0 || m.silver < lot.price) return false;
  m.silver -= lot.price; m.lim.sold.push(id); m.stash.push(id);
  return true;
}
/* ---------- 易货：拿财货直接换行商手里的货，不经银两。每三趟换三样 ---------- */
const BARTER = [
  { give: 'coin', n: 2, get: 'salve' }, { give: 'silver', n: 2, get: 'key' }, { give: 'ingot', n: 1, get: 'focus' },
  { give: 'jade', n: 1, get: 'pill' }, { give: 'scroll', n: 1, get: 'c_hand' }, { give: 'pearl', n: 1, get: 'goose' }
];
export function barterOf(m) {
  const R = mrand(cycleOf(m) * 1299709 + 7), ids = BARTER.slice();
  for (let i = ids.length - 1; i > 0; i--) { const j = Math.floor(R() * (i + 1)), q = ids[i]; ids[i] = ids[j]; ids[j] = q; }
  return ids.slice(0, 3);
}
export function barter(m, give, get) {
  const o = barterOf(m).find((b) => b.give === give && b.get === get); if (!o) return false;
  const have = m.stash.filter((id) => id === give).length + m.bag.filter((id) => id === give).length;
  if (have < o.n) return false;
  let need = o.n;
  const take = (arr) => { for (let i = arr.length - 1; i >= 0 && need > 0; i--) if (arr[i] === give) { arr.splice(i, 1); need--; } };
  take(m.stash); take(m.bag);
  m.stash.push(get);
  return true;
}

/* 主角属性（装备 + 营帐 + 秘籍 + 天赋） */
export function statsOf(m) {
  // 读档已经逐字段校验过；这里再兜一层「装备 id 不认识」，免得单点坏数据把属性算成 NaN
  const w = isKind(m.equip.weapon, 'weapon') ? ITEMS[m.equip.weapon] : ITEMS.cleaver, a = isKind(m.equip.armor, 'armor') ? ITEMS[m.equip.armor] : ITEMS.cloth;
  const s = { dmg: w.dmg * (1 + 0.1 * m.up.atk), crit: 0.06 + (w.crit || 0), red: a.red, slow: (w.slow || 0) + (a.slow || 0), maxHp: 100 + 15 * m.up.hp, dashK: 1 - 0.12 * m.up.dash, searchK: 1, sight: 1, regen: 0,
    notice: 1, heavyK: 1, comboK: 1, perfSlow: 0, critHeal: 0, greedy: 0, sets: [] };   // notice：察觉速度倍率；heavyK / comboK：蓄力重击 / 第三刀伤害倍率；perfSlow：极限闪避子弹时间加成；critHeal：暴击回血；greedy：多摸一件的概率
  for (const id of m.equip.charm) { const f = isKind(id, 'charm') && ITEMS[id].fx; if (!f) continue; if (f.dash) s.dashK *= f.dash; if (f.hp) s.maxHp += f.hp; if (f.regen) s.regen += f.regen; if (f.crit) s.crit += f.crit; if (f.search) s.searchK *= f.search; if (f.sight) s.sight *= f.sight; }
  // 秘籍套装
  const has = (id) => m.equip.charm.indexOf(id) >= 0;
  for (const st of SETS) if (has(st.a) && has(st.b)) { s.sets.push(st.n); if (st.n === '来去无踪') s.notice *= 0.75; else s.critHeal += 4; }
  // 天赋
  const tal = Array.isArray(m.tal) ? m.tal : [];
  if (tal[0] === 'edge') s.heavyK = 1.25; else if (tal[0] === 'light') s.dashK *= 0.85;
  if (tal[1] === 'chain') s.comboK = 1.4; else if (tal[1] === 'hide') s.notice *= 0.75; else if (tal[1] === 'greed') s.greedy = 0.2;
  if (tal[2] === 'blood') s.critHeal += 4; else if (tal[2] === 'shadow') s.perfSlow = 0.35;
  s.speed = 6.2 * (1 - s.slow); s.dashCd = 1.4 * s.dashK;
  return s;
}
