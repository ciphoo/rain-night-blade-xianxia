// ============================================================
// 物品、战利品表、格子背包、营地（仓库 / 行商 / 营帐）与本地存档
// ============================================================
export const RAR = [{ n: '凡', c: '#b8b2a4' }, { n: '良', c: '#5fbf6a' }, { n: '珍', c: '#4f9dff' }, { n: '绝', c: '#e8b23a' }];
// c: val 财货 / use 丹药 / weapon 兵器 / armor 护具 / charm 秘籍 / key 钥匙；w,h 只对要占格子的（行囊里的）物品有意义
export const ITEMS = {
  coin: { n: '铜钱串', c: 'val', r: 0, v: 40, w: 1, h: 1, g: '钱' },
  silver: { n: '碎银', c: 'val', r: 0, v: 90, w: 1, h: 1, g: '银' },
  ingot: { n: '银锭', c: 'val', r: 1, v: 260, w: 1, h: 2, g: '锭' },
  jade: { n: '玉佩', c: 'val', r: 1, v: 420, w: 1, h: 1, g: '玉' },
  scroll: { n: '古画', c: 'val', r: 2, v: 680, w: 2, h: 1, g: '画' },
  pearl: { n: '夜明珠', c: 'val', r: 3, v: 1500, w: 1, h: 1, g: '珠' },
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
  boss: [['token', 1], ['ingot', 1], ['jade', 0.8], ['scroll', 0.5], ['pill', 0.6]]
};
export function rollLoot(kind, mul) {
  const out = [];
  for (const [id, p] of LOOT[kind]) if (Math.random() < Math.min(0.96, p * (mul || 1))) out.push(id);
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
  find(id) { const d = ITEMS[id], w = d.w || 1, h = d.h || 1; for (let y = 0; y < this.rows; y++) for (let x = 0; x < this.cols; x++) if (this._free(x, y, w, h)) return { x, y }; return null; }
  add(id) { const p = this.find(id); if (!p) return false; const d = ITEMS[id]; this.items.push({ id, x: p.x, y: p.y, w: d.w || 1, h: d.h || 1 }); return true; }
  removeAt(i) { return this.items.splice(i, 1)[0]; }
  has(id) { return this.items.some((i) => i.id === id); }
  take(id) { const i = this.items.findIndex((k) => k.id === id); return i >= 0 ? this.items.splice(i, 1)[0] : null; }
  used() { return this.items.reduce((s, i) => s + i.w * i.h, 0); }
  cap() { return this.cols * this.rows; }
  best() { let r = 0; for (const i of this.items) r = Math.max(r, ITEMS[i.id].r); return r; }
}

/* ---------- 营地存档 ---------- */
const KEY = 'rainblade25d.v1';
export function loadMeta() {
  let m = null;
  try { m = JSON.parse(localStorage.getItem(KEY) || 'null'); } catch (e) { m = null; }
  if (!m || m.v !== 1 || !m.equip || !m.up) m = null;
  if (!m) m = { v: 1, silver: 0, stash: [], bag: ['salve', 'salve', 'ration', 'ration'], equip: { weapon: 'cleaver', armor: 'cloth', charm: [null, null] }, up: { hp: 0, atk: 0, dash: 0, trade: 0 }, bagRows: 4, st: { raids: 0, out: 0, dead: 0, kills: 0, best: 0 } };
  return m;
}
export function saveMeta(m) { try { localStorage.setItem(KEY, JSON.stringify(m)); } catch (e) { /* 隐私模式下存不了就算了 */ } }
export function resetMeta() { try { localStorage.removeItem(KEY); } catch (e) { /* 同上 */ } return loadMeta(); }
export function bagOf(m) { const b = new Bag(6, m.bagRows); for (const id of m.bag) b.add(id); return b; }
export function flushBag(m, b) { m.bag = b.items.map((i) => i.id); }
export function sellPrice(m, id) { return Math.round(ITEMS[id].v * (0.6 + 0.1 * m.up.trade)); }
export function buyPrice(id) { return Math.round(ITEMS[id].v * 1.5); }
export function sell(m, id, where) { const a = m[where], i = a.indexOf(id); if (i < 0) return false; a.splice(i, 1); m.silver += sellPrice(m, id); return true; }
export function sellAll(m) { let n = 0, v = 0; m.stash = m.stash.filter((id) => { if (ITEMS[id].c === 'val') { n++; v += sellPrice(m, id); return false; } return true; }); m.silver += v; return { n, v }; }
export function buy(m, id) {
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
export function equip(m, id, from) {
  const d = ITEMS[id], a = m[from], i = a.indexOf(id); if (i < 0) return false;
  const slot = d.c === 'weapon' ? 'weapon' : d.c === 'armor' ? 'armor' : 'charm';
  if (slot === 'charm') { if (m.equip.charm[0] && m.equip.charm[1]) return false; m.equip.charm[m.equip.charm[0] ? 1 : 0] = id; a.splice(i, 1); return true; }
  const old = m.equip[slot]; m.equip[slot] = id; a.splice(i, 1); if (old) a.push(old);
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
export function usePack(m, id) { if (ITEMS[id].c !== 'pack') return false; const i = m.stash.indexOf(id); if (i < 0 || m.bagRows >= 7) return false; m.stash.splice(i, 1); m.bagRows++; return true; }
/* 主角属性（装备 + 营帐 + 秘籍） */
export function statsOf(m) {
  const w = ITEMS[m.equip.weapon], a = ITEMS[m.equip.armor];
  const s = { dmg: w.dmg * (1 + 0.1 * m.up.atk), crit: 0.06 + (w.crit || 0), red: a.red, slow: (w.slow || 0) + (a.slow || 0), maxHp: 100 + 15 * m.up.hp, dashK: 1 - 0.12 * m.up.dash, searchK: 1, sight: 1, regen: 0 };
  for (const id of m.equip.charm) { if (!id) continue; const f = ITEMS[id].fx; if (f.dash) s.dashK *= f.dash; if (f.hp) s.maxHp += f.hp; if (f.regen) s.regen += f.regen; if (f.crit) s.crit += f.crit; if (f.search) s.searchK *= f.search; if (f.sight) s.sight *= f.sight; }
  s.speed = 6.2 * (1 - s.slow); s.dashCd = 1.4 * s.dashK;
  return s;
}
