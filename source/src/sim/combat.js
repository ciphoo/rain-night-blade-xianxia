// ============================================================
// 战斗数值表（纯数据，服务端与客户端共用）
// 招式帧表、敌人参数、难度表是伤害判定的唯一真相源：
// 服务端算命中 / 伤害 / 范围时用它，客户端播动画时也用它。
// 帧数据语义：片段时间一律是「片段自身时间」，真实时间 = (片段时间 - start) / speed
// ============================================================

// 主角三段连斩：A 横斩 → B 反手 → C 回旋重斩
export const HERO_ATK = [
  { clip: 'Sword_Regular_A', start: 0.0, speed: 1.5, hit: 0.25, dur: 0.36, cancel: 0.22, reach: 3.0, half: 1.35, dmg: 1, heavy: false },
  { clip: 'Sword_Regular_B', start: 0.0, speed: 1.5, hit: 0.27, dur: 0.38, cancel: 0.24, reach: 3.0, half: 1.35, dmg: 1, heavy: false },
  { clip: 'Sword_Regular_C', start: 0.42, speed: 1.25, hit: 0.655, dur: 0.6, cancel: 0.42, reach: 3.4, half: 1.7, dmg: 2, heavy: true }
];

// 蓄力重击：按住「斩」蓄力、松开打出。伤害倍率按蓄力程度在 2.0–3.4 之间（见 game.js 的 _startHeavy），比第三刀打得更远更宽
export const HERO_HEAVY = { clip: 'Sword_Regular_C', start: 0.42, speed: 1.25, hit: 0.655, dur: 0.62, cancel: 0.46, reach: 3.9, half: 1.9, dmg: 2, heavy: true };

// 敌人：待机 / 移动 / 攻击（hit = 命中所在片段时间，end = 收招所在片段时间）
export const EK = {
  bandit: { idle: 'Sword_Idle', run: 'Jog_Fwd_Loop', runK: 1.05, atk: { clip: 'Sword_Attack', start: 0.05, speed: 0.65, hit: 0.41, end: 0.8 }, r: 0.5, hp: 3 },
  shield: { idle: 'Idle_Shield_Loop', run: 'Jog_Fwd_Loop', runK: 0.85, over: 'Idle_Shield_Loop', atk: { clip: 'Shield_Dash_RM', start: 0, speed: 0.18, hit: 0.15, end: 0.64 }, r: 0.6, hp: 5 },
  archer: { idle: 'Idle_Loop', run: 'Walk_Loop', runK: 1.25, r: 0.5, hp: 2 },
  gunner: { idle: 'Idle_Loop', run: 'Walk_Loop', runK: 1.25, atk: { clip: 'OverhandThrow', start: 0, speed: 0.76, hit: 0.38, end: 0.78 }, r: 0.5, hp: 3 },
  boss: { idle: 'Sword_Idle', run: 'Walk_Loop', runK: 0.95, r: 1.3, hp: 150 }
};

// ---- 难度表（单机与联机共用；联机房间按 id 取这一档）----
export const DIFF = [
  { id: 'tan', n: '探', d: '敌人较弱、眼神不济，弓手总瞄你身后。适合初次踩点。', time: 540, hp: 0.8, dmg: 0.7, sight: 0.85, extra: 0, loot: 0.9, tokens: 1, volley: 0.9, fetch: 0, lead: -0.3, potLead: 0.3, reinfAt: 45, reinfN: 3, wave2: 0, corpse: false, flint: 3, noise: 0.8, lure: 1.25, trapDmg: 34 },
  { id: 'chuang', n: '闯', d: '黑风寨的寻常戒备：两人上前、其余绕后，打久了会搬救兵。', time: 450, hp: 1.0, dmg: 1.0, sight: 1.0, extra: 0, loot: 1.0, tokens: 2, volley: 0.55, fetch: 6, lead: 0, potLead: 0.5, reinfAt: 60, reinfN: 4, wave2: 0, corpse: false, flint: 2, noise: 1.0, lure: 1.0, trapDmg: 28 },
  { id: 'jie', n: '劫', d: '寨中加派了人手：见了尸首就拉警报，弓手预判走位，增援堵撤离点还有第二波。货更值钱，天亮得早。', time: 390, hp: 1.25, dmg: 1.3, sight: 1.1, extra: 5, loot: 1.35, tokens: 3, volley: 0.35, fetch: 3.5, lead: 0.6, potLead: 0.9, reinfAt: 60, reinfN: 5, wave2: 30, corpse: true, flint: 1, noise: 1.3, lure: 0.75, trapDmg: 22 }
];

// ---- 敌人行为参数（速度 / 视野 / 伤害 / 气血 / 称呼）----
export const EN = {
  bandit: { sight: 10, speed: 4.5, walk: 1.5, dmg: 14, hp: 46, name: '刀客' },
  shield: { sight: 9, speed: 3.7, walk: 1.3, dmg: 18, hp: 78, name: '盾卫' },
  archer: { sight: 12.5, speed: 3.4, walk: 1.4, dmg: 13, hp: 28, name: '弓手' },
  gunner: { sight: 11, speed: 3.4, walk: 1.4, dmg: 22, hp: 42, name: '火罐手' },
  boss: { sight: 13, speed: 3.3, walk: 1.4, dmg: 24, hp: 1500, name: '黑风寨主' }
};

// 警戒等级名（单机与联机共用一套口径）
export const ALARM_NAME = ['风平浪静', 'Ⅰ 起疑', 'Ⅱ 搜捕', 'Ⅲ 合围'];

export const diffOf = (id) => DIFF.find((d) => d.id === id) || DIFF[1];
