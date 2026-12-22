/* ============================================================
 * 题材文案表：内部值 → 显示文案
 *
 * 为什么要有这张表：
 *   玩法骨架（敌人 kind、物品 id、路线标识、稀有度档位、规则与数值、协议）
 *   全在 sim/** 里，武侠线的 528 条回归断言盯的就是这些内部值。
 *   题材只应该在「表现层」换皮 —— 所以这里维护一张 key → 显示文案 的表，
 *   表现层（ui.js / game.js / chars.js / world.js）查表翻译，内部值一个都不动。
 *
 * 两张表：
 *   WUXIA   —— 默认表，逐字等于现在的武侠文案（武侠包行为零变化）
 *   XIANXIA —— 修仙覆盖表，只写要改的 key；没写的 key 落回 WUXIA
 *
 * 生效规则：
 *   THEME_ID === 'xianxia' → 用 WUXIA + XIANXIA 合并后的表
 *   否则                    → 只用 WUXIA（与改这张表之前逐字一致）
 *   地址栏加 ?theme=wuxia / ?theme=xianxia 可以现场切回来对比两套文案。
 *
 * 约定：
 *   · 物品 / 容器 / 敌人 / 撤离点 / 场景 的 key 用「内部 id」当后缀，
 *     所以 sim/items.js、sim/combat.js、sim/layout.js 一行都不用改。
 *   · 长句里的变量用 {0} {1} 占位，用 SF() 取（见文件末尾）。
 * ============================================================ */

const QS = (() => { try { return new URLSearchParams(typeof location !== 'undefined' ? location.search : ''); } catch (e) { return null; } })();
export const THEME_ID = (() => {
  const q = QS && QS.get('theme');
  if (q === 'wuxia' || q === 'xianxia') return q;
  return 'xianxia';   // 修仙包：默认就是修仙题材
})();

/* ------------------------------------------------------------
 * 默认表（WUXIA）：逐字等于现武侠文案。
 * 改这张表之前请先对着源码核一遍 —— 武侠包的显示必须一模一样。
 * ------------------------------------------------------------ */
export const WUXIA = {
  /* ---- 物品：显示名 / 说明 / 格上单字 ---- */
  'it.coin': '铜钱串', 'itd.coin': '零碎铜钱，凑起来也够换一壶酒', 'itg.coin': '钱',
  'it.silver': '碎银', 'itd.silver': '散碎的银子，成色一般', 'itg.silver': '银',
  'it.ingot': '银锭', 'itd.ingot': '整锭的官银，成色十足', 'itg.ingot': '锭',
  'it.jade': '玉佩', 'itd.jade': '温润的玉佩，城里有人收', 'itg.jade': '玉',
  'it.scroll': '古画', 'itd.scroll': '一幅古画，卷轴还完好', 'itg.scroll': '画',
  'it.pearl': '夜明珠', 'itd.pearl': '夜里会自己发光的珠子', 'itg.pearl': '珠',
  'it.herb': '草药', 'itd.herb': '恢复 18 气血', 'itg.herb': '药',
  'it.ration': '干粮', 'itd.ration': '恢复 30 气血', 'itg.ration': '粮',
  'it.salve': '金疮药', 'itd.salve': '恢复 55 气血', 'itg.salve': '疮',
  'it.pill': '大还丹', 'itd.pill': '气血全满', 'itg.pill': '丹',
  'it.focus': '凝神丹', 'itd.focus': '20 秒内出刀更快', 'itg.focus': '神',
  'it.cleaver': '柴刀', 'itd.cleaver': '刀伤 10', 'itg.cleaver': '柴',
  'it.willow': '柳叶刀', 'itd.willow': '刀伤 13', 'itg.willow': '柳',
  'it.goose': '雁翎刀', 'itd.goose': '刀伤 16', 'itg.goose': '雁',
  'it.ring': '环首刀', 'itd.ring': '刀伤 19 · 暴击 +10%', 'itg.ring': '环',
  'it.zhanma': '斩马刀', 'itd.zhanma': '刀伤 24 · 略慢', 'itg.zhanma': '斩',
  'it.cloth': '布衣', 'itd.cloth': '无防护', 'itg.cloth': '布',
  'it.leather': '皮甲', 'itd.leather': '减伤 18%', 'itg.leather': '皮',
  'it.iron': '铁甲', 'itd.iron': '减伤 34% · 略慢', 'itg.iron': '铁',
  'it.c_step': '踏雪', 'itd.c_step': '闪避冷却 -35%', 'itg.c_step': '踏',
  'it.c_breath': '吐纳', 'itd.c_breath': '气血上限 +30 · 脱战回血', 'itg.c_breath': '吐',
  'it.c_blade': '刀意', 'itd.c_blade': '暴击率 +20%', 'itg.c_blade': '意',
  'it.c_hand': '搜刮手', 'itd.c_hand': '搜刮时间 -40%', 'itg.c_hand': '搜',
  'it.c_night': '夜行', 'itd.c_night': '敌人察觉距离 -30%', 'itg.c_night': '夜',
  'it.key': '铜钥匙', 'itd.key': '打开上锁的箱子（用掉）', 'itg.key': '钥',
  'it.token': '寨主令', 'itd.token': '可从寨后密道撤离', 'itg.token': '令',
  'it.pack': '行囊', 'itd.pack': '在仓库里使用：行囊永久 +6 格', 'itg.pack': '囊',

  /* ---- 容器（map.js CONT 的 kind） ---- */
  'cont.basket': '药篓', 'cont.sack': '粮袋', 'cont.crate': '木箱', 'cont.rack': '兵器架', 'cont.jar': '酒坛',
  'cont.chest': '宝箱', 'cont.vault': '宝库', 'cont.corpse': '尸首', 'cont.boss': '寨主尸首',

  /* ---- 敌人（sim/combat.js EN 的 kind） ---- */
  'en.bandit': '刀客', 'en.shield': '盾卫', 'en.archer': '弓手', 'en.gunner': '火罐手', 'en.boss': '黑风寨主',

  /* ---- 难度（sim/combat.js DIFF） ---- */
  'diff.tan': '探', 'diffd.tan': '敌人较弱、眼神不济，弓手总瞄你身后。适合初次踩点。',
  'diff.chuang': '闯', 'diffd.chuang': '黑风寨的寻常戒备：两人上前、其余绕后，打久了会搬救兵。',
  'diff.jie': '劫', 'diffd.jie': '寨中加派了人手：见了尸首就拉警报，弓手预判走位，增援堵撤离点还有第二波。货更值钱，天亮得早。',

  /* ---- 警戒等级（sim/combat.js ALARM_NAME） ---- */
  'alarm.0': '风平浪静', 'alarm.1': 'Ⅰ 起疑', 'alarm.2': 'Ⅱ 搜捕', 'alarm.3': 'Ⅲ 合围',

  /* ---- 撤离点（sim/layout.js extracts 的 id） ---- */
  'ex.east': '东篱', 'ex.west': '西径', 'ex.secret': '寨后密道',

  /* ---- 四角支线地（sim/layout.js SITES 的 id） ---- */
  'site.ferry': '东渡口', 'site.kiln': '废窑场', 'site.grave': '乱葬岗', 'site.beacon': '烽火台',

  /* ---- 五幕场景（world.js ENVS 的下标） ---- */
  'env.0': '竹林夜雨', 'env.1': '荒村野店', 'env.2': '断桥残灯', 'env.3': '山门石阶', 'env.4': '黑风寨前',

  /* ---- 局内区域名（game.js zone()） ---- */
  'zone.bamboo': '竹林', 'zone.village': '荒村', 'zone.fort': '黑风寨',

  /* ---- 动作键（虚拟键上的单字 / 双字） ---- */
  'act.atk': '斩', 'act.dash': '闪', 'act.ult': '绝', 'act.search': '搜', 'act.heal': '药', 'act.bag': '囊', 'act.use': '用',
  'act.atkFull': '出刀', 'act.dashFull': '闪避', 'act.ultFull': '绝技', 'act.searchFull': '搜刮', 'act.healFull': '服药', 'act.bagFull': '行囊', 'act.useFull': '推箱 / 点火',

  /* ---- 结算评级 ---- */
  'res.out': '全身而退', 'res.dawn': '天亮被围', 'res.quit': '弃刀而逃', 'res.dead': '身死',
  'route.stealth': '夜行无声', 'route.assault': '血路杀出', 'route.mixed': '见机行事',
  'routed.stealth': '潜行 · 财货全价，潜行红利 +15%',
  'routed.assault': '强攻 · 财货折价 30%，杀敌缴获 +¥6/人',
  'routed.mixed': '见机行事 · 财货原价结算',

  /* ---- 志业（sim/items.js GOALS） ---- */
  'goal.stealth': '夜行无声', 'goald.stealth': '潜行撤离（结算路线「夜行无声」）',
  'goal.assault': '血路杀出', 'goald.assault': '强攻撤离（结算路线「血路杀出」）',
  'goal.best': '满载而归', 'goald.best': '单局带出财货估值',
  'goal.loot': '翻箱倒柜', 'goald.loot': '累计搜刮容器（身死也照算）',

  /* ---- 行装（sim/items.js KITS） ---- */
  'kit.': '空手', 'kitd.': '不多带东西',
  'kit.fire': '火折包', 'kitd.fire': '开局火折子 +2（不占行囊格）',
  'kit.med': '金疮包', 'kitd.med': '开局行囊多 1 金疮药 + 1 干粮（占 2 格；本局用剩的交回，不带走）',
  'kit.lock': '开锁包', 'kitd.lock': '开局行囊多 1 把铜钥匙（占 1 格；本局没用掉的交回，不带走）',
  'kit.route': '引路包', 'kitd.route': '开局小地图标出全寨宝箱 / 宝库',

  /* ---- 营造（sim/items.js BLDS） ---- */
  'bld.watch': '望楼', 'bldd.watch': '踩点：解锁「引路包」，开局小地图标出全寨宝箱与宝库', 'bldd2.watch': '暗桩：接应的人每局 15 秒就到，不必再花银两打点',
  'bld.fire': '火器房', 'bldd.fire': '火折包：开局多带 2 枚火折子（不占格，点火引敌更宽裕）', 'bldd2.fire': '火种：每局再额外多带 2 枚火折子',
  'bld.vault': '暗渠', 'bldd.vault': '开锁包：开局多带 1 把铜钥匙（占 1 格，可开上锁宝箱）', 'bldd2.vault': '暗渡陈仓：寨后密道无需寨主令即可撤离',
  'bld.clinic': '药庐', 'bldd.clinic': '金疮包：开局多带 1 金疮药 + 1 干粮（占 2 格）', 'bldd2.clinic': '回春：每局一次，受致命伤时自动回 35% 气血并短暂无敌',

  /* ---- 天赋（sim/items.js TALENTS） ---- */
  'tal.edge': '重刃', 'tald.edge': '蓄力重击伤害 +25%', 'talk.blade': '刀', 'talk.shadow': '影', 'talk.thief': '盗',
  'tal.light': '轻身', 'tald.light': '闪避冷却 -15%',
  'tal.hand': '巧手', 'tald.hand': '行囊 +1 行',
  'tal.chain': '连环', 'tald.chain': '连招第三刀伤害 +40%',
  'tal.hide': '匿迹', 'tald.hide': '敌人察觉你的速度 -25%',
  'tal.greed': '贪心', 'tald.greed': '每处容器 20% 机会多摸一件',
  'tal.blood': '饮血', 'tald.blood': '暴击时回 4 点气血',
  'tal.shadow': '残影', 'tald.shadow': '极限闪避的子弹时间 +0.35 秒',
  'tal.fence': '销赃', 'tald.fence': '财货卖价 +15%',

  /* ---- 营帐升级（sim/items.js UPG） ---- */
  'upg.hp': '药庐', 'upgd.hp': '气血上限 +15',
  'upg.atk': '铁匠', 'upgd.atk': '刀伤 +10%',
  'upg.dash': '轻功', 'upgd.dash': '闪避冷却 -12%',
  'upg.trade': '行商', 'upgd.trade': '卖价 +10%',

  /* ---- 秘籍套装（sim/items.js SETS） ---- */
  'set.0': '来去无踪', 'setd.0': '敌人察觉你的速度再 -25%',
  'set.1': '生生刀意', 'setd.1': '暴击时回 4 点气血',

  /* ---- 界面标题 / 分区 ---- */
  't.gameTitle': '雨夜刀',
  't.seal': '夜探黑风寨',
  't.subtitle': '潜入 · 搜刮 · 撤离',
  't.bossName': '黑风寨主',
  't.bossBar': '黑风寨主',
  't.campRaid': '出战', 't.campStash': '仓库', 't.campTrade': '行商', 't.campTal': '天赋', 't.campLegacy': '寨志', 't.campTent': '营帐',
  't.campGo': '夜探黑风寨',
  't.touchStart': '轻触屏幕开始', 't.clickStart': '点击开始',
  't.rotate': '请把手机横过来',
  't.pause': '暂停', 't.resume': '继续', 't.mute': '静音', 't.unmute': '开声',

  /* ---- 标题页 / 局内按键提示 ---- */
  't.keysTouch': '左半屏拖动走位 · 点「斩」出刀、按住蓄力 ·「闪」躲红圈 ·「绝」放绝技 ·「搜」搜刮 ·「药」疗伤 ·「用」推箱 / 点火',
  't.keysDesk': 'WASD 走位 · J / 鼠标左键 出刀（按住蓄力）· 空格 闪避 · L 绝技 · E 搜刮 · Q 服药 · C 用（推箱 / 点火）· Tab 行囊',
  't.raidHintTouch': '左半屏拖动走位 · 点「斩」出刀，按住蓄力 · 红圈用「闪」躲 ·「绝」放绝技 ·「用」推箱 / 点火',
  't.raidHintDesk': 'WASD 走位 · J / 鼠标左键出刀，按住蓄力 · 空格闪避 · L 绝技 · E 搜刮 · C 用',

  /* ---- 暂停框 / 弃刀 ---- */
  't.abandon': '弃刀而逃',
  't.abandonWarn': '弃刀而逃视同身死：行囊与装备全丢',
  't.abandonConfirm': '确认弃刀？',
  't.abandonConfirm2': '再点一次确认：行囊 {0} 件与身上装备全丢',

  /* ---- 营地文案 ---- */
  't.campSilver': '银 ', 't.campRaids': '出击 ', 't.campOut': '撤离 ', 't.campDead': '身死 ', 't.campKills': '斩敌 ', 't.campBest': '单趟最高 ¥',
  't.campLoad': '此行装备', 't.campHp': '气血 ', 't.campDmg': '刀伤 ', 't.campCrit': '暴击 ', 't.campRed': '减伤 ', 't.campDashCd': '闪避冷却 ',
  't.campBag': '行囊 ', 't.campHeal': '伤药 ', 't.campBribe': '打点接应', 't.campBribeNote': '接应的人到了，撤离点才开',
  't.campNoBribe': '不打点', 't.campBribe1': '¥300', 't.campBribe2': '¥600',
  't.campTip': '从南边竹林摸进去，搜刮容器，在天亮前赶到撤离点（东篱 / 西径 / 寨后密道）。<br>撤离成功：行囊原样带回。身死或天亮被围：行囊与身上装备全丢。',
  't.kitTitle': '行装', 't.kitNote': '每局出门带一套 · 在「寨志」里营造解锁',
  't.kitLocked': '未解锁 · 需营造「{0}」', 't.kitReco': '推荐配置', 't.kitReset': '重置选择',
  't.kitRecoNone': '还没解锁任何行装：先去「寨志」营造一处',
  't.bldTitle': '营寨营造', 't.bldSilverNote': '银 ¥{0} · 用带回的银两与财货', 't.bldReco': '推荐营造',
  't.bldRecoHint': '推荐按「望楼 → 火器房 → 暗渠 → 药庐」挑第一座眼下就能建 / 升的：{0}（{1}）',
  't.bldRecoNone': '眼下没有能营造的：先攒够银两 / 财货，或把对应志业做完',
  't.bldNone': '未建', 't.bldLv1': '一阶', 't.bldLv2': '二阶', 't.bldBuild': '营造', 't.bldBuild1': '建一阶', 't.bldBuildTo1': '建到一阶', 't.bldUp': '升二阶', 't.bldUpTo2': '升到二阶', 't.bldMax': '已满',
  't.legacyTitle': '寨志 · 志业', 't.legacyNote': '跨局累计 · 身死也照算', 't.goalDone': '已成', 't.goalUnlock': '解锁「{0}」二阶',
  't.legacyTip': '营造扣的是仓库或行囊里的银两与指定财货（可先在「仓库 / 行商」调货）。一阶在「出战」里多一套可选行装（每局只能带一套）；二阶是永久传承，要先完成对应志业。',
  't.eqTitle': '装备', 't.slotWeapon': '兵器', 't.slotArmor': '护具', 't.slotCharm': '秘籍',
  't.setOn': '（已凑齐）', 't.stashTitle': '仓库', 't.stashNote': '{0} 件 · 身死也不会丢', 't.empty': '空',
  't.bagTitle': '行囊', 't.bagNote': '{0} 格 · 带入局内', 't.bagCaption': '行囊',
  't.pickItem': '点一件物品查看', 't.unequip': '卸下', 't.equip': '装备', 't.use': '使用', 't.take': '带上', 't.put': '存入',
  't.sell': '卖 ¥{0}', 't.unknownDesc': '来历不明', 't.val': '估值 ¥{0}',
  't.mktTitle': '行情', 't.mktNote': '每两趟换一次 · 只影响财货卖价', 't.hot': '紧俏', 't.slow': '滞销',
  't.hotTag': '紧俏 ×1.35', 't.slowTag': '滞销 ×0.75',
  't.lotTitle': '限量货', 't.lotNote': '每三趟换一批 · 每样一件', 't.soldOut': '已售', 't.buy': '买 ¥{0}',
  't.barterTitle': '易货', 't.barterNote': '拿财货直接换，不经银两', 't.have': '你有 {0}', 't.swap': '换', 't.notEnough': '不够',
  't.inTitle': '买入', 't.outTitle': '卖出', 't.sellAll': '全卖财货', 't.nothingToSell': '行囊和仓库里都没有可卖的东西',
  't.upgrade': '升级 ¥{0}',
  't.talTitle': '天赋', 't.talNote': '每层三选一 · 银 {0}', 't.talTier': '第{0}层', 't.talLearned': '已修习', 't.talLearn': '修习 ¥{0}',
  't.respec': '洗点（退 ¥{0}）', 't.respecNote': '修习后一直生效。洗点退六成银两。',
  't.tentTitle': '营帐', 't.quality': '画质', 't.qualityNote': '当前：{0}。自动会按帧率升降档；手动固定后不再自动切换。',
  't.qAuto': '自动', 't.qLow': '低', 't.qMid': '中', 't.qHigh': '高',
  't.notch': '刘海适配', 't.notchNote': '「满幅偏移」：画面按整屏铺满，刘海只压场景边缘，工具栏遮住的是场景外围，操作区始终落在安全区内（默认）。「整块避让」：渲染区整体避开刘海与工具栏，操作区绝不会被切，但画面小一圈。',
  't.notchFull': '满幅偏移', 't.notchInset': '整块避让',
  't.saveTitle': '存档', 't.reset': '清空存档重来', 't.resetAsk': '清空存档？银两、仓库、升级都会没。',
  't.slotUnknown': '未知', 't.noWeapon': '空手',

  /* ---- 局内行囊 ---- */
  't.bagHead': '行囊 {0}/{1} 格 · 本局估值 ¥{2}', 't.bagTip': '点物品：使用 / 装备 / 丢弃腾格子<br>局内不暂停，留意周围',
  't.bagDrop': '丢弃', 't.bagLeft': '这处还剩 {0} 件：', 't.bagSwapTo': '点下面一件，换下选中的「{0}」', 't.bagSwapFirst': '先点行囊里要换掉的那件',

  /* ---- 结算面板 ---- */
  't.resRate': '评定 ', 't.resStat': '估值 <b>¥{0}</b> · 斩敌 <b>{1}</b> · 搜刮 <b>{2}</b> 处 · 用时 <b>{3}</b>',
  't.resKeep': '行囊原样带回', 't.resTokenUsed': ' · 寨主令已用掉', 't.resEmpty': '这一趟空手而归',
  't.resSeized': '被追兵截走 {0} 件 / 估值 ¥{1}：', 't.resBonus': '潜行红利 +¥{0}（已入账）', 't.resBounty': '杀敌缴获 +¥{0}（已入账）',
  't.resLost': '遗失 {0} 件，身上只剩柴刀布衣', 't.resLostEmpty': '还好行囊是空的',
  't.resFinale': '压轴「{0}」：现在全部变卖，这一件多卖 25%', 't.sellAllFinal': '全部变卖', 't.backCamp': '回营地',

  /* ---- 局内 HUD ---- */
  't.hudBag': '行囊 <b>{0}</b> 格', 't.hudVal': '估值 <b>¥{0}</b> · 火折 <b>{1}</b>', 't.hudFlint': '火折 {0}',
  't.qiReady': '绝技就绪', 't.alarm': '警戒 ', 't.hpFull': '气血已满', 't.noHeal': '没有伤药',
  't.searchLabel': '搜刮 ', 't.extractLabel': '撤离中 · ', 't.chase': ' · 有人追，读条减半',
  't.needToken': ' ·需令', 't.notOpenTonight': ' ·今夜不开', 't.opensIn': ' ·{0} 后开',

  /* ---- 局内提示（靠近容器 / 可用物件） ---- */
  't.tapSearch': '点「搜」翻 ', 't.pressSearch': '按 E 翻 ',
  't.useTouch': '点「用」', 't.useDesk': '按 C',
  't.noFlint': '没火折子（搜木箱 / 兵器架 / 宝箱可能摸得到）',
  't.cutTree': '拿刀砍倒枯树：砸人、挡箭、挡视线',
  't.fireLure': '点火引敌 · ', 't.fireLureOnly': '点火引敌', 't.lightStakes': '轻砍成竹签阵 · 重击整丛放倒',
  't.pushAsCover': '推走当掩体', 't.fireBurn': '点火（烧掉倒竹）', 't.fireBurnGoods': '点火（货会烧掉）',
  't.wakeN': '会惊动 {0} 人', 't.wakeNone': '不会惊动附近的人',

  /* ---- 局内横幅 / 浮字 ---- */
  't.bannerRaid': '夜探黑风寨', 't.bannerDawn': '天将破晓', 't.bannerOut': '全身而退', 't.bannerDead': '身死', 't.bannerDawnEnd': '天亮被围',
  't.bannerBossRage': '寨主震怒', 't.bannerBossLast': '寨主困兽犹斗', 't.bannerBossDead': '寨主伏诛', 't.bannerBoss': '黑风寨主',
  't.bannerFire': '雷击起火', 't.bannerCorpse': '尸首被发现', 't.bannerBagFull': '行囊已满', 't.bannerWave1': '追兵已至', 't.bannerWave2': '追兵再至',
  't.bannerReinforce': '增援赶到', 't.bannerFetch': '救兵赶到', 't.bannerWave2Extra': '第二波增援',
  't.floatReady': '蓄满', 't.floatQi': '内劲不足（{0} / {1}）', 't.floatUlt': '绝技 · 回风', 't.floatUltReady': '绝技就绪',
  't.floatPerfect': '极限闪避', 't.floatBackstab': '背刺', 't.floatCrit': '必暴', 't.floatDeflect': '格挡', 't.floatPoise': '架势崩溃',
  't.floatParry': '弹反',
  't.floatRevive': '回春 · 气血回流', 't.floatHpFull': '气血全满', 't.floatFocus': '凝神', 't.floatGreedy': '贪心 · 多摸一件',
  't.floatFlint': '+ 火折子', 't.floatBagFull': '还剩 {0} 件', 't.floatFetch': '搬救兵', 't.floatSeize': '追兵赶到', 't.floatHunt': '合围 · 追兵',
  't.floatKeyUsed': '用掉铜钥匙', 't.floatLoot': '+ {0}', 't.floatDrop': '丢弃 {0}',
  't.tipCharge': '按住「斩」蓄力，松开打重击', 't.tipChargeDesk': '按住 J / 鼠标左键蓄力，松开打重击',
  't.tipPoise': '寨主架势崩了：趁现在打，伤害 ×1.5', 't.tipArmor': '敌人起手会霸体：红圈亮起就「闪」',
  't.tipCorpse': '「劫」：敌人见了尸首会拉警报 —— 把人引开再动手，或速战速决',
  't.tipAlarm': '被看见会升级警戒：来查岗的人更多、眼线更利；强攻带出的货会被折价。无声带走才拿全价',
  't.tipFire': '雷击起火：附近的敌人会过去看，岗位空出来了',
  't.tipWave': '携赃引追兵：第 {0} 波（压力 {1}）—— 带得越多、闹得越大，来得越多越强',
  't.tipKey': '上锁了，要一把铜钥匙', 't.tipBagFull': '行囊已满', 't.tipEquipSpace': '{0} 要占 {1}×{2} 格，腾出的位置放不下',
  't.tipSwap': '换下 {0}，换上 {1}', 't.tipCharmFull': '两格秘籍都满了', 't.tipNoSpace': '行囊放不下换下来的旧装备',
  't.tipPerfect': '贴着红圈闪过去：子弹时间，下一刀必暴',
  't.exOpenDark': '暗桩已打点：15 秒后到', 't.exOpenMin': '接应的人一分钟后到', 't.exOpenBribe': '打点了接应的人：{0} 秒后到',
  't.raidOpenHint': '今夜只开「{0}」· {1}',
  't.exNeedToken': '密道要寨主令才开',

  /* ---- 营地交互反馈 ---- */
  't.msgKitReset': '已重置选择：行装「空手」· 不打点接应（60 秒后到）· 难度「闯」',
  't.msgKitRecoNone': '还没解锁任何行装：先去「寨志」营造一处（望楼 / 火器房 / 暗渠 / 药庐）',
  't.msgKitRecoOk': '已换上推荐行装「{0}」：{1}',
  't.msgKitRecoFail': '推荐的行装暂时选不上（解锁状态可能变了）',
  't.msgBldRecoNone': '眼下没有能营造的：先攒够银两 / 财货，或把对应志业做完',
  't.msgBldRecoOk': '推荐营造：已把「{0}」{1}',
  't.msgBldRecoFail': '营造没成功（材料可能刚被用掉）',
  't.msgNoteBad': '存档损坏，已备份到 rainblade25d.v1.bad，并重置为新档。',
  't.msgNoteBacked': '原始存档已备份到 rainblade25d.v1.bad。',
  't.msgNoteDropped': '存档里 {0} 件不认识的物品已移除。',
  't.msgNoteToken': '旧存档里的寨主令已折成 ¥{0}（寨主令不再能带出局）。',
  't.noteOk': '知道了',

  /* ---- 联机 ---- */
  't.mpAccount': '账号：{0}', 't.mpAccountOff': '账号：未登录 · 点此登录',
  't.mpDead': '倒地', 't.mpOut': '已撤', 't.mpOut2': '撤离', 't.mpNoOut': '没撤出去',
  't.mpSaved': ' · 已入账号', 't.mpLocal': ' · 只在本机',
  't.mpAlarm': '警戒 {0}', 't.mpRotate': '联机副本不会暂停 · 横过来接着打',
  't.mpYou': '（你）',
  't.mpLoot': '搜到货', 't.mpSearchable': '可搜刮', 't.mpExOpen': '撤离点已开', 't.mpExWait': '撤离点 {0} 秒后开',
  't.mpWave': '追兵来了', 't.mpDown': '队友倒地了', 't.mpYouDown': '你倒下了', 't.mpRevive': '队友被扶起来了',
  't.mpOutOk': '撤离成功', 't.mpAllOut': '全员撤离', 't.mpFail': '任务失败',

  /* ---- 局内物件 / 提示（objects.js） ---- */
  't.floatCutTree': '砍树', 't.floatSmash': '砸中',
  't.beaconOn': '烽火台已经点着了',
  't.noFlintBox': '没有火折子了（搜木箱 / 兵器架 / 宝箱可能摸得到）',
  't.floatBeacon': '烽火',
  't.tipBeacon': '烽火把远处的敌人引过来看；全图的容器都在小地图上显形了',
  't.floatStake': '竹签阵', 't.floatStakeHit': '踩中竹签',
  't.lockHint': '上锁的箱子砸不开：得先找到铜钥匙',
  't.floatSmashed': '摔碎 {0} 件',
  't.boxBagFull': '行囊满了：{0} 件留在碎箱里，回头再翻',
  't.pushBlocked': '推不动：前面有东西挡着',
  't.floatCover': '掩体',
  't.floatBurnt': '烧毁 {0} 件',
  't.floatIgnite': '点火',
  't.tipIgnite': '火光会把附近的敌人引过来看：趁他们离岗，绕过去或动手',
  't.noUseTarget': '附近没有能用的东西（箱子可推 / 竹丛可点 / 烽火台可点）',
  't.treeHint': '枯树要拿刀砍倒：倒下能砸人、挡箭、挡视线'
};

/* ------------------------------------------------------------
 * 修仙覆盖表：只写要改的 key；没写的落回 WUXIA（默认表）。
 * 内部 id / 数值 / 规则一个都没动，改的全是「给人看的字」。
 * ------------------------------------------------------------ */
export const XIANXIA = {
  /* ---- 物品：丹药 / 灵石 / 符箓 / 法宝 / 灵材 ---- */
  'it.coin': '碎灵石', 'itd.coin': '零碎灵石，攒起来也够换一枚丹药', 'itg.coin': '灵',
  'it.silver': '灵砂', 'itd.silver': '散碎的灵砂，成色一般', 'itg.silver': '砂',
  'it.ingot': '灵石', 'itd.ingot': '整块的灵石，灵气充盈', 'itg.ingot': '石',
  'it.jade': '玉髓', 'itd.jade': '温润的玉髓，仙门里有人收', 'itg.jade': '玉',
  'it.scroll': '符箓', 'itd.scroll': '一张符箓，朱砂还未褪色', 'itg.scroll': '符',
  'it.pearl': '夜明珠', 'itd.pearl': '夜里会自己发光的珠子', 'itg.pearl': '珠',
  'it.herb': '灵草', 'itd.herb': '恢复 18 气血', 'itg.herb': '草',
  'it.ration': '辟谷丹', 'itd.ration': '恢复 30 气血', 'itg.ration': '谷',
  'it.salve': '回春丹', 'itd.salve': '恢复 55 气血', 'itg.salve': '春',
  'it.pill': '大还丹', 'itd.pill': '气血全满', 'itg.pill': '丹',
  'it.focus': '凝神丹', 'itd.focus': '20 秒内出剑更快', 'itg.focus': '神',
  'it.cleaver': '桃木剑', 'itd.cleaver': '剑伤 10', 'itg.cleaver': '桃',
  'it.willow': '柳叶剑', 'itd.willow': '剑伤 13', 'itg.willow': '柳',
  'it.goose': '雁翎剑', 'itd.goose': '剑伤 16', 'itg.goose': '雁',
  'it.ring': '玄铁剑', 'itd.ring': '剑伤 19 · 暴击 +10%', 'itg.ring': '玄',
  'it.zhanma': '斩妖刀', 'itd.zhanma': '剑伤 24 · 略慢', 'itg.zhanma': '斩',
  'it.cloth': '道袍', 'itd.cloth': '无防护', 'itg.cloth': '道',
  'it.leather': '软甲', 'itd.leather': '减伤 18%', 'itg.leather': '软',
  'it.iron': '法甲', 'itd.iron': '减伤 34% · 略慢', 'itg.iron': '甲',
  'it.c_step': '踏虚', 'itd.c_step': '闪避冷却 -35%', 'itg.c_step': '踏',
  'it.c_breath': '吐纳', 'itd.c_breath': '气血上限 +30 · 脱战回血', 'itg.c_breath': '吐',
  'it.c_blade': '剑意', 'itd.c_blade': '暴击率 +20%', 'itg.c_blade': '意',
  'it.c_hand': '搜魂手', 'itd.c_hand': '搜刮时间 -40%', 'itg.c_hand': '搜',
  'it.c_night': '夜行', 'itd.c_night': '敌人察觉距离 -30%', 'itg.c_night': '夜',
  'it.key': '铜钥', 'itd.key': '打开上锁的箱子（用掉）', 'itg.key': '钥',
  'it.token': '妖王令', 'itd.token': '可从后山密道撤离', 'itg.token': '令',
  'it.pack': '储物袋', 'itd.pack': '在仓库里使用：储物袋永久 +6 格', 'itg.pack': '囊',

  /* ---- 容器 ---- */
  'cont.basket': '灵药囊', 'cont.sack': '干粮袋', 'cont.crate': '檀木箱', 'cont.rack': '法器架', 'cont.jar': '丹坛',
  'cont.chest': '玄铁宝箱', 'cont.vault': '秘藏', 'cont.corpse': '残躯', 'cont.boss': '妖王遗蜕',

  /* ---- 敌人（内部 kind 不变，只换称呼与外形） ---- */
  'en.bandit': '妖兽', 'en.shield': '护道', 'en.archer': '符修', 'en.gunner': '法修', 'en.boss': '妖王',

  /* ---- 难度 ---- */
  'diffd.tan': '妖物较弱、眼神不济，符修总瞄你身后。适合初次踩点。',
  'diffd.chuang': '幽冥墟的寻常戒备：两头上前、其余绕后，打久了会搬救兵。',
  'diffd.jie': '墟中加派了人手：见了残躯就拉警报，符修预判走位，增援堵撤离点还有第二波。货更值钱，天亮得早。',

  /* ---- 警戒 ---- */
  'alarm.0': '四海升平', 'alarm.1': 'Ⅰ 生疑', 'alarm.2': 'Ⅱ 搜山', 'alarm.3': 'Ⅲ 合围',

  /* ---- 撤离点 / 支线地 ---- */
  'ex.east': '东崖', 'ex.west': '西涧', 'ex.secret': '后山密道',
  'site.ferry': '青冥渡', 'site.kiln': '废丹窑', 'site.grave': '万骨冢', 'site.beacon': '引魂台',

  /* ---- 五幕场景：仙山 / 洞天 / 古战场 / 仙门 / 幽冥 ---- */
  'env.0': '青冥竹海', 'env.1': '洞天废墟', 'env.2': '古战场', 'env.3': '仙门石阶', 'env.4': '幽冥墟前',
  'zone.bamboo': '竹海', 'zone.village': '洞天', 'zone.fort': '幽冥墟',

  /* ---- 动作键 ---- */
  'act.atk': '御剑', 'act.dash': '瞬身', 'act.ult': '天雷', 'act.search': '搜魂', 'act.heal': '丹囊', 'act.bag': '储物', 'act.use': '御物',
  'act.atkFull': '御剑', 'act.dashFull': '瞬身', 'act.ultFull': '天雷诀', 'act.searchFull': '搜魂', 'act.healFull': '丹囊', 'act.bagFull': '储物袋', 'act.useFull': '御物',

  /* ---- 结算评级 ---- */
  'res.out': '功成身退', 'res.dawn': '天明被围', 'res.quit': '弃剑而逃', 'res.dead': '身死道消',
  'route.stealth': '踏影无声', 'route.assault': '杀出血路', 'route.mixed': '随机应变',
  'routed.stealth': '潜行 · 财货全价，无声红利 +15%',
  'routed.assault': '强攻 · 财货折价 30%，斩敌缴获 +¥6/人',

  /* ---- 志业 ---- */
  'goal.stealth': '踏影无声', 'goald.stealth': '潜行撤离（结算路线「踏影无声」）',
  'goal.assault': '杀出血路', 'goald.assault': '强攻撤离（结算路线「杀出血路」）',
  'goal.best': '满载而归', 'goald.best': '单局带出财货估值',
  'goal.loot': '翻箱倒柜', 'goald.loot': '累计搜刮容器（身死也照算）',

  /* ---- 行装 ---- */
  'kit.fire': '火种包', 'kitd.fire': '开局火折子 +2（不占储物袋格）',
  'kit.med': '丹囊包', 'kitd.med': '开局储物袋多 1 回春丹 + 1 辟谷丹（占 2 格；本局用剩的交回，不带走）',
  'kit.lock': '开锁包', 'kitd.lock': '开局储物袋多 1 把铜钥（占 1 格；本局没用掉的交回，不带走）',
  'kit.route': '引路包', 'kitd.route': '开局小地图标出全墟宝箱 / 秘藏',

  /* ---- 营造 ---- */
  'bld.watch': '望楼', 'bldd.watch': '踩点：解锁「引路包」，开局小地图标出全墟宝箱与秘藏', 'bldd2.watch': '暗桩：接应的人每局 15 秒就到，不必再花银两打点',
  'bld.fire': '丹火房', 'bldd.fire': '火种包：开局多带 2 枚火折子（不占格，点火引敌更宽裕）', 'bldd2.fire': '真火：每局再额外多带 2 枚火折子',
  'bld.vault': '暗渠', 'bldd.vault': '开锁包：开局多带 1 把铜钥（占 1 格，可开上锁宝箱）', 'bldd2.vault': '暗渡陈仓：后山密道无需妖王令即可撤离',
  'bld.clinic': '丹庐', 'bldd.clinic': '丹囊包：开局多带 1 回春丹 + 1 辟谷丹（占 2 格）', 'bldd2.clinic': '回春：每局一次，受致命伤时自动回 35% 气血并短暂无敌',

  /* ---- 天赋 ---- */
  'talk.blade': '剑', 'talk.shadow': '影', 'talk.thief': '盗',
  'tal.edge': '重刃', 'tald.edge': '蓄力重击伤害 +25%',
  'tal.light': '轻身', 'tald.light': '闪避冷却 -15%',
  'tal.hand': '巧手', 'tald.hand': '储物袋 +1 行',
  'tal.chain': '连环', 'tald.chain': '连招第三剑伤害 +40%',
  'tal.hide': '匿迹', 'tald.hide': '敌人察觉你的速度 -25%',
  'tal.greed': '贪心', 'tald.greed': '每处容器 20% 机会多摸一件',
  'tal.blood': '饮血', 'tald.blood': '暴击时回 4 点气血',
  'tal.shadow': '残影', 'tald.shadow': '极限闪避的子弹时间 +0.35 秒',
  'tal.fence': '销赃', 'tald.fence': '财货卖价 +15%',

  /* ---- 营帐升级 ---- */
  'upg.hp': '丹庐', 'upgd.hp': '气血上限 +15',
  'upg.atk': '铸剑炉', 'upgd.atk': '剑伤 +10%',
  'upg.dash': '轻功', 'upgd.dash': '闪避冷却 -12%',
  'upg.trade': '行商', 'upgd.trade': '卖价 +10%',

  /* ---- 秘籍套装 ---- */
  'set.0': '来去无踪', 'setd.0': '敌人察觉你的速度再 -25%',
  'set.1': '生生剑意', 'setd.1': '暴击时回 4 点气血',

  /* ---- 标题 ---- */
  't.gameTitle': '雨夜仙', 't.seal': '夜探幽冥墟', 't.subtitle': '闯荡 · 搜刮 · 撤离',
  't.bossName': '妖王', 't.bossBar': '妖王',

  /* ---- 营地分栏 ---- */
  't.campStash': '库房', 't.campTrade': '坊市', 't.campTal': '道韵', 't.campLegacy': '仙录', 't.campTent': '洞府',
  't.campGo': '夜探幽冥墟',

  /* ---- 按键提示 ---- */
  't.keysTouch': '左半屏拖动走位 · 点「御剑」出剑、按住蓄力 ·「瞬身」躲红圈 ·「天雷」放绝技 ·「搜魂」搜刮 ·「丹囊」疗伤 ·「御物」推箱 / 点火',
  't.keysDesk': 'WASD 走位 · J / 鼠标左键 出剑（按住蓄力）· 空格 瞬身 · L 天雷诀 · E 搜魂 · Q 服丹 · C 御物（推箱 / 点火）· Tab 储物袋',
  't.raidHintTouch': '左半屏拖动走位 · 点「御剑」出剑，按住蓄力 · 红圈用「瞬身」躲 ·「天雷」放绝技 ·「御物」推箱 / 点火',
  't.raidHintDesk': 'WASD 走位 · J / 鼠标左键出剑，按住蓄力 · 空格瞬身 · L 天雷诀 · E 搜魂 · C 御物',

  /* ---- 暂停框 ---- */
  't.abandon': '弃剑而逃',
  't.abandonWarn': '弃剑而逃视同身死：储物袋与装备全丢',
  't.abandonConfirm': '确认弃剑？',
  't.abandonConfirm2': '再点一次确认：储物袋 {0} 件与身上装备全丢',

  /* ---- 营地 ---- */
  't.campDead': '身死 ', 't.campKills': '斩妖 ', 't.campLoad': '此行法器', 't.campDmg': '剑伤 ', 't.campDashCd': '瞬身冷却 ',
  't.campBag': '储物袋 ', 't.campHeal': '丹药 ', 't.campBribe': '买通接应',
  't.campTip': '从南边竹海摸进去，搜刮容器，在天亮前赶到撤离点（东崖 / 西涧 / 后山密道）。<br>撤离成功：储物袋原样带回。身死或天明被围：储物袋与身上装备全丢。',
  't.kitTitle': '行装', 't.kitNote': '每局出门带一套 · 在「仙录」里营造解锁',
  't.kitRecoNone': '还没解锁任何行装：先去「仙录」营造一处',
  't.bldTitle': '洞府营造', 't.bldRecoHint': '推荐按「望楼 → 丹火房 → 暗渠 → 丹庐」挑第一座眼下就能建 / 升的：{0}（{1}）',
  't.bldLv1': '一阶', 't.bldLv2': '二阶',
  't.legacyTitle': '仙录 · 志业', 't.legacyNote': '跨局累计 · 身死也照算',
  't.legacyTip': '营造扣的是库房或储物袋里的银两与指定财货（可先在「库房 / 坊市」调货）。一阶在「出战」里多一套可选行装（每局只能带一套）；二阶是永久传承，要先完成对应志业。',
  't.eqTitle': '装备', 't.slotWeapon': '法器', 't.slotArmor': '护具', 't.slotCharm': '经卷',
  't.stashTitle': '库房', 't.stashNote': '{0} 件 · 身死也不会丢',
  't.bagTitle': '储物袋', 't.bagCaption': '储物袋',
  't.mktTitle': '行情', 't.lotTitle': '仙品', 't.barterTitle': '易物',
  't.sellAll': '全卖财货', 't.nothingToSell': '储物袋和库房里都没有可卖的东西',
  't.talTitle': '道韵', 't.tentTitle': '洞府',
  't.respec': '洗点（退 ¥{0}）', 't.respecNote': '修习后一直生效。洗点退六成银两。',

  /* ---- 局内行囊 ---- */
  't.bagHead': '储物袋 {0}/{1} 格 · 本局估值 ¥{2}',
  't.bagTip': '点物品：使用 / 装备 / 丢弃腾格子<br>局内不暂停，留意周围',
  't.bagLeft': '这处还剩 {0} 件：', 't.bagSwapTo': '点下面一件，换下选中的「{0}」', 't.bagSwapFirst': '先点储物袋里要换掉的那件',

  /* ---- 结算 ---- */
  't.resStat': '估值 <b>¥{0}</b> · 斩妖 <b>{1}</b> · 搜刮 <b>{2}</b> 处 · 用时 <b>{3}</b>',
  't.resKeep': '储物袋原样带回', 't.resTokenUsed': ' · 妖王令已用掉',
  't.resLost': '遗失 {0} 件，身上只剩道袍木剑',
  't.resFinale': '压轴「{0}」：现在全部变卖，这一件多卖 25%',

  /* ---- HUD ---- */
  't.hudBag': '储物袋 <b>{0}</b> 格', 't.hudFlint': '火折 {0}',
  't.qiReady': '天雷诀就绪', 't.hpFull': '气血已满',
  't.tapSearch': '点「搜魂」翻 ', 't.pressSearch': '按 E 翻 ',
  't.useTouch': '点「御物」', 't.useDesk': '按 C',
  't.noFlint': '没火折子（搜檀木箱 / 法器架 / 玄铁宝箱可能摸得到）',
  't.cutTree': '拿剑砍倒枯树：砸人、挡箭、挡视线',
  't.pushAsCover': '推走当掩体',

  /* ---- 横幅 / 浮字 ---- */
  't.bannerRaid': '夜探幽冥墟', 't.bannerOut': '功成身退', 't.bannerDead': '身死道消', 't.bannerDawnEnd': '天明被围',
  't.bannerBossRage': '妖王震怒', 't.bannerBossLast': '妖王困兽犹斗', 't.bannerBossDead': '妖王伏诛', 't.bannerBoss': '妖王',
  't.bannerCorpse': '残躯被发现', 't.bannerBagFull': '储物袋已满',
  't.floatUlt': '绝技 · 天雷诀', 't.floatUltReady': '天雷诀就绪', 't.floatPerfect': '极限瞬身',
  't.floatCrit': '必暴', 't.floatDeflect': '格挡', 't.floatPoise': '妖王架势崩了',
  't.floatKeyUsed': '用掉铜钥', 't.floatHpFull': '气血全满', 't.floatFocus': '凝神',
  't.tipCharge': '按住「御剑」蓄力，松开打重击', 't.tipChargeDesk': '按住 J / 鼠标左键蓄力，松开打重击',
  't.tipPoise': '妖王架势崩了：趁现在打，伤害 ×1.5',
  't.tipCorpse': '「劫」：敌人见了残躯会拉警报 —— 把人引开再动手，或速战速决',
  't.tipKey': '上锁了，要一把铜钥', 't.tipBagFull': '储物袋已满',
  't.tipEquipSpace': '{0} 要占 {1}×{2} 格，腾出的位置放不下',
  't.tipNoSpace': '储物袋放不下换下来的旧装备',
  't.exNeedToken': '密道要妖王令才开',

  /* ---- 局内物件 / 提示 ---- */
  't.floatCutTree': '伐木',
  't.beaconOn': '引魂台已经点着了',
  't.noFlintBox': '没有火折子了（搜檀木箱 / 法器架 / 玄铁宝箱可能摸得到）',
  't.floatBeacon': '引魂',
  't.tipBeacon': '引魂火把远处的敌人引过来看；全图的容器都在小地图上显形了',
  't.lockHint': '上锁的箱子砸不开：得先找到铜钥',
  't.boxBagFull': '储物袋满了：{0} 件留在碎箱里，回头再翻',
  't.tipIgnite': '灵火会把附近的敌人引过来看：趁他们离岗，绕过去或动手',
  't.noUseTarget': '附近没有能用的东西（箱子可推 / 竹丛可点 / 引魂台可点）',
  't.treeHint': '枯树要拿剑砍倒：倒下能砸人、挡箭、挡视线'
};

/* 生效表：WUXIA 打底，XIANXIA 覆盖。没在 XIANXIA 里写的 key 一律落回 WUXIA，
   所以「默认表 = 现值」这条保证永远成立：修仙包只改它显式改过的那些字。 */
export const T = (THEME_ID === 'xianxia') ? Object.assign({}, WUXIA, XIANXIA) : WUXIA;

/* 查表：查不到就用调用方给的兜底（兜底通常就是 sim 里的原值） */
export function S(key, fb) {
  const v = T[key];
  return v === undefined ? (fb === undefined ? key : fb) : v;
}
/* 查表并替换 {0} {1} 占位 */
export function SF(key, fb, ...args) {
  let s = S(key, fb);
  if (s === null || s === undefined) s = '';
  for (let i = 0; i < args.length; i++) s = s.split('{' + i + '}').join(String(args[i]));
  return s;
}

/* ---- 语义小助手：key 用内部 id，所以 sim 里一行都不用改 ---- */
export const itN = (id, d) => S('it.' + id, d ? d.n : id);          // 物品显示名
export const itD = (id, d) => S('itd.' + id, d ? d.d : '');        // 物品说明
export const itG = (id, d) => S('itg.' + id, d ? d.g : '');        // 物品格上的单字
export const ctN = (kind, d) => S('cont.' + kind, d ? d.n : kind); // 容器名
export const enN = (kind, d) => S('en.' + kind, d ? d.name : kind);// 敌人称呼
