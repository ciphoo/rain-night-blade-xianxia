// ============================================================
// 题材皮肤：仙门风（玉石 / 水墨 / 符纹 / 青金 / 朱砂）
//
// 规则：只改颜色、背景、描边、内阴影与外发光 —— 一个 padding / 字号 /
// 边框宽度都不动。发布闸门量的是营帐面板的横向溢出与各按钮高度，
// 改尺寸会让那批断言漂移，所以质感全部由 background / box-shadow /
// border-color 给。
//
// 皮肤不进 index.template.html 的默认 CSS，而是运行时注入：
//   · 文案层已经能用 ?theme=wuxia 切回武侠，皮肤跟着同一个开关走，
//     「切回武侠」连 UI 皮肤一起切，才能做真正的 A/B 对比；
//   · 武侠包的产物外观一个字节不变（不注入就不生效）。
//
// 作用域写 html[data-theme="xianxia"]：即使皮肤被注入了，
// 只要主题不是修仙，规则也不会命中。
// ============================================================

const XIANXIA_CSS = `
/* ---- 主题变量：黄铜 → 玉色，金 → 灵金，红 → 朱砂 ---- */
html[data-theme="xianxia"]{
  --gold:#d8c07a;
  --red:#b3352a;
  --mtl0:#070c0d;--mtl1:#0e1618;--mtl2:#1a2526;
  --brass:#7fd8c0;
  --brassL:rgba(127,216,192,.5);
  --parch:#e6e0cc;
}
html[data-theme="xianxia"],html[data-theme="xianxia"] body{background:#070c0d;color:#e6e0cc}

/* ---- 营帐：青玉案台，四角玉符 ---- */
html[data-theme="xianxia"] .campBox{
  background:
    radial-gradient(circle at 15px 15px,rgba(127,216,192,.55) 0 2px,transparent 2.6px),
    radial-gradient(circle at calc(100% - 15px) 15px,rgba(127,216,192,.55) 0 2px,transparent 2.6px),
    radial-gradient(circle at 15px calc(100% - 15px),rgba(127,216,192,.55) 0 2px,transparent 2.6px),
    radial-gradient(circle at calc(100% - 15px) calc(100% - 15px),rgba(127,216,192,.55) 0 2px,transparent 2.6px),
    linear-gradient(180deg,rgba(20,31,30,.97),rgba(7,12,13,.985) 55%,rgba(9,16,17,.985));
  border-left-color:var(--brassL);border-right-color:var(--brassL);
  box-shadow:inset 0 0 70px rgba(0,0,0,.9),inset 0 1px 0 rgba(159,232,214,.08);
}
/* 符纹：斜向细密水墨纹（只加背景层，不改任何盒子尺寸） */
html[data-theme="xianxia"] .campBody{
  background-image:repeating-linear-gradient(45deg,rgba(127,216,192,.035) 0 1px,transparent 1px 16px);
}
html[data-theme="xianxia"] .campHead{background:linear-gradient(180deg,rgba(26,40,38,.6),rgba(10,16,16,0))}
html[data-theme="xianxia"] .tabs{border-bottom-color:var(--brassL);box-shadow:0 1px 0 rgba(0,0,0,.65)}
html[data-theme="xianxia"] .tabs button{color:#7e9a92;text-shadow:0 1px 2px #000}
html[data-theme="xianxia"] .tabs button.on{color:#eaf6f0;border-bottom-color:#7fd8c0;text-shadow:0 0 14px rgba(127,216,192,.55),0 1px 2px #000}
html[data-theme="xianxia"] .campFoot{border-top-color:var(--brassL);background:linear-gradient(180deg,rgba(14,22,21,.98),rgba(5,9,10,.99));box-shadow:inset 0 1px 0 rgba(159,232,214,.06)}

/* ---- 卡片 / 行 ---- */
html[data-theme="xianxia"] .diff,
html[data-theme="xianxia"] .si,
html[data-theme="xianxia"] .br,
html[data-theme="xianxia"] .tal,
html[data-theme="xianxia"] .kit,
html[data-theme="xianxia"] .bcard,
html[data-theme="xianxia"] .goal,
html[data-theme="xianxia"] .tier,
html[data-theme="xianxia"] .load,
html[data-theme="xianxia"] .qrow button.on,
html[data-theme="xianxia"] .rroute,
html[data-theme="xianxia"] .bpSwap{
  background:linear-gradient(180deg,rgba(24,36,35,.85),rgba(9,15,15,.92));
  border-color:var(--brassL);
  box-shadow:inset 0 1px 0 rgba(159,232,214,.06),inset 0 -10px 16px rgba(0,0,0,.45);
}
html[data-theme="xianxia"] .diff.on,
html[data-theme="xianxia"] .br.on,
html[data-theme="xianxia"] .tal.on,
html[data-theme="xianxia"] .kit.on,
html[data-theme="xianxia"] .qrow button.on{
  border-color:#7fd8c0;
  background:linear-gradient(180deg,rgba(30,62,54,.8),rgba(10,22,20,.9));
  box-shadow:inset 0 1px 0 rgba(159,232,214,.2),inset 0 0 18px rgba(0,0,0,.6);
}
html[data-theme="xianxia"] .kit b,
html[data-theme="xianxia"] .bhead b,
html[data-theme="xianxia"] .ghead b{text-shadow:0 1px 2px #000}
html[data-theme="xianxia"] .bline em{border-color:rgba(127,216,192,.4);color:#a8c4bc}

/* ---- 物品格：玉匣 ---- */
html[data-theme="xianxia"] .it{background:linear-gradient(180deg,rgba(28,44,42,.95),rgba(9,16,16,.96));box-shadow:inset 0 1px 0 rgba(159,232,214,.08),inset 0 -8px 12px rgba(0,0,0,.55)}
html[data-theme="xianxia"] .it b{text-shadow:0 0 10px var(--rc,#888)}
html[data-theme="xianxia"] .it.sel{box-shadow:0 0 0 2px #eafff8 inset,inset 0 0 16px rgba(255,255,255,.16),0 0 16px var(--rc,#888)}
html[data-theme="xianxia"] .it.empty{background:none;box-shadow:none}
html[data-theme="xianxia"] .grid{background:rgba(4,10,10,.4);border-color:rgba(127,216,192,.18)}

/* ---- 详情 / 提示 ---- */
html[data-theme="xianxia"] .det{background:linear-gradient(180deg,rgba(18,30,29,.92),rgba(7,12,13,.95));box-shadow:inset 0 1px 0 rgba(159,232,214,.08),inset 0 0 34px rgba(0,0,0,.72)}
html[data-theme="xianxia"] .det .dn2{text-shadow:0 0 14px var(--rc,#888)}
html[data-theme="xianxia"] .det .dd2{color:#9fb8b0}
html[data-theme="xianxia"] .bpSel{background:linear-gradient(180deg,rgba(20,32,30,.9),rgba(8,13,14,.94));box-shadow:inset 0 1px 0 rgba(159,232,214,.07)}
html[data-theme="xianxia"] .savenote{background:linear-gradient(180deg,rgba(30,48,44,.75),rgba(9,17,16,.85));border-color:var(--brassL);box-shadow:inset 0 1px 0 rgba(159,232,214,.12)}
html[data-theme="xianxia"] .campmsg{background:linear-gradient(180deg,rgba(70,22,18,.72),rgba(24,9,8,.86));border-color:rgba(200,80,60,.55);box-shadow:inset 0 1px 0 rgba(255,140,120,.1)}
html[data-theme="xianxia"] #hint{background:linear-gradient(180deg,rgba(10,20,19,.86),rgba(4,9,10,.9));border-color:var(--brassL);box-shadow:inset 0 1px 0 rgba(159,232,214,.08),0 6px 24px rgba(0,0,0,.6)}
html[data-theme="xianxia"] #alarm{background:linear-gradient(180deg,rgba(10,18,18,.7),rgba(4,9,10,.75));border-left-color:#7fd8c0}

/* ---- 结算 / 暂停 / 账号 / 行囊 ---- */
html[data-theme="xianxia"] .rs{background:linear-gradient(180deg,rgba(18,28,28,.97),rgba(6,10,11,.98));border-color:var(--brassL);box-shadow:inset 0 0 60px rgba(0,0,0,.9),inset 0 1px 0 rgba(159,232,214,.07)}
html[data-theme="xianxia"] .rs button,
html[data-theme="xianxia"] #pauseBox button,
html[data-theme="xianxia"] .det button,
html[data-theme="xianxia"] .si button,
html[data-theme="xianxia"] .mini,
html[data-theme="xianxia"] .ba button,
html[data-theme="xianxia"] #acctBox button{background:linear-gradient(180deg,rgba(30,46,44,.92),rgba(12,20,20,.95));border-color:var(--brassL);box-shadow:inset 0 1px 0 rgba(159,232,214,.08),0 2px 8px rgba(0,0,0,.5)}
html[data-theme="xianxia"] .rs.lose .rt{color:#e2563c;text-shadow:0 0 34px rgba(179,53,42,.85),0 2px 4px #000}
html[data-theme="xianxia"] .rs.win .rt{color:#d8f0e4;text-shadow:0 0 34px rgba(127,216,192,.7),0 2px 4px #000}
html[data-theme="xianxia"] #bagPanel{background:linear-gradient(180deg,rgba(14,24,23,.95),rgba(5,10,11,.97));border-left-color:var(--brassL);box-shadow:inset 1px 0 0 rgba(159,232,214,.05),-8px 0 30px rgba(0,0,0,.6)}
html[data-theme="xianxia"] #ui.touchui #bagPanel{border-right-color:var(--brassL)}
html[data-theme="xianxia"] #acctBox .abox{background:linear-gradient(180deg,rgba(18,28,28,.97),rgba(7,12,13,.98));border-color:var(--brassL);box-shadow:inset 0 0 50px rgba(0,0,0,.9),0 10px 40px rgba(0,0,0,.6)}
html[data-theme="xianxia"] #acctBox input{background:rgba(6,12,12,.9);border-color:rgba(127,216,192,.28)}
html[data-theme="xianxia"] #acctBox input:focus{border-color:rgba(127,216,192,.7)}
html[data-theme="xianxia"] #acctBtn{background:linear-gradient(180deg,rgba(22,34,33,.9),rgba(8,14,15,.94));border-color:var(--brassL);box-shadow:inset 0 1px 0 rgba(159,232,214,.07)}
html[data-theme="xianxia"] .go{background:linear-gradient(180deg,#b8402c,#5a1a12);border-color:#e07a5a;box-shadow:inset 0 1px 0 rgba(255,190,170,.22),0 0 26px rgba(179,53,42,.5),inset 0 -10px 18px rgba(0,0,0,.5)}
html[data-theme="xianxia"] .rroute{border-left-color:#7fd8c0}
html[data-theme="xianxia"] .rroute.stealth{border-left-color:#5fd0a0}
html[data-theme="xianxia"] .rroute.stealth b{color:#9cf0c8}
html[data-theme="xianxia"] .rroute.assault{border-left-color:#e0564a}
html[data-theme="xianxia"] .rroute.assault b{color:#ffb6a0}

/* ---- 稀有度四档：凡品宣纸 / 灵玉青 / 紫霄 / 赤金 ---- */
html[data-theme="xianxia"] .fl.r0{color:#e6e0cc}
html[data-theme="xianxia"] .fl.r1{color:#6fe0c8}
html[data-theme="xianxia"] .fl.r2{color:#b072e8}
html[data-theme="xianxia"] .fl.r3{color:#ff9a3c}
html[data-theme="xianxia"] .fl.loot{border-left-color:var(--rc,#e6e0cc)}

/* ---- 浮字（伤害数字）---- */
html[data-theme="xianxia"] .fl{text-shadow:0 1px 0 rgba(0,0,0,.95),0 0 2px rgba(0,0,0,.9),0 2px 7px rgba(0,0,0,.85),0 0 16px rgba(127,216,192,.22)}
html[data-theme="xianxia"] .fl.dmg{color:#ffe0a8;text-shadow:0 1px 0 rgba(0,0,0,.95),0 0 2px rgba(0,0,0,.9),0 2px 7px rgba(0,0,0,.85),0 0 18px rgba(255,190,110,.45)}
html[data-theme="xianxia"] .fl.big{color:#fff0c0;text-shadow:0 1px 0 rgba(0,0,0,.95),0 0 3px rgba(0,0,0,.9),0 3px 9px rgba(0,0,0,.9),0 0 26px rgba(255,170,70,.6)}
html[data-theme="xianxia"] .fl.hurt{color:#ff6a52;text-shadow:0 1px 0 rgba(0,0,0,.95),0 0 3px rgba(0,0,0,.9),0 3px 9px rgba(0,0,0,.9),0 0 20px rgba(255,60,40,.55)}
html[data-theme="xianxia"] .fl.heal{color:#7fe08a;text-shadow:0 1px 0 rgba(0,0,0,.95),0 0 3px rgba(0,0,0,.9),0 3px 9px rgba(0,0,0,.9),0 0 18px rgba(90,220,120,.45)}
html[data-theme="xianxia"] .fl.revive{background:linear-gradient(180deg,rgba(10,28,24,.85),rgba(4,12,10,.9));border-color:rgba(127,216,192,.5);box-shadow:inset 0 1px 0 rgba(159,232,214,.12)}
html[data-theme="xianxia"] .fl.perfect{text-shadow:0 1px 0 rgba(0,0,0,.95),0 0 3px rgba(0,0,0,.9),0 2px 8px rgba(0,0,0,.9),0 0 22px rgba(74,168,255,.6)}
html[data-theme="xianxia"] .fl.alert{text-shadow:0 1px 0 rgba(0,0,0,.95),0 0 3px rgba(0,0,0,.9),0 3px 10px rgba(0,0,0,.9),0 0 26px rgba(255,60,30,.75)}

/* ---- 标题页：青玉匾 + 朱砂印 ---- */
html[data-theme="xianxia"] #title{background:radial-gradient(ellipse at 50% 45%,rgba(10,22,20,.16) 18%,rgba(3,7,7,.9) 100%)}
html[data-theme="xianxia"] #title .tt{text-shadow:0 0 44px rgba(0,0,0,.95),0 6px 14px #000,0 0 18px rgba(127,216,192,.28)}
html[data-theme="xianxia"] #title .seal{background:rgba(179,53,42,.14);border-color:#c0392b;box-shadow:inset 0 0 12px rgba(200,80,60,.25)}
html[data-theme="xianxia"] #title .seal{color:#e0564a}

/* ---- 虚拟键：玉盘灵纹 ---- */
html[data-theme="xianxia"] #pad button{background:rgba(10,24,22,.55);border-color:rgba(127,216,192,.45)}
html[data-theme="xianxia"] #bAtk{border-color:rgba(216,192,122,.8)!important;background:rgba(28,48,44,.62)!important}
html[data-theme="xianxia"] #bAtk::after{background:conic-gradient(rgba(216,192,122,.95) calc(var(--ch,0)*360deg),transparent 0)}
html[data-theme="xianxia"] #bUlt.ready{border-color:#7fd8c0;box-shadow:0 0 18px rgba(127,216,192,.95)}
html[data-theme="xianxia"] #bSearch.on{border-color:#d8c07a;box-shadow:0 0 16px rgba(216,192,122,.9)}
html[data-theme="xianxia"] #bUse.on{border-color:#e08a4a;box-shadow:0 0 16px rgba(224,138,74,.9)}
html[data-theme="xianxia"] #bHeal i,
html[data-theme="xianxia"] #bUse i{color:#d8c07a}
html[data-theme="xianxia"] #stick{border-color:rgba(127,216,192,.35)}
html[data-theme="xianxia"] #knob{background:radial-gradient(rgba(159,232,214,.55),rgba(60,110,100,.25))}
html[data-theme="xianxia"] #pause{border-color:rgba(127,216,192,.4);background:rgba(8,18,18,.55)}

/* ---- HUD ---- */
html[data-theme="xianxia"] #qiBar{border-color:rgba(127,216,192,.6)}
html[data-theme="xianxia"] #qiBar i{background:linear-gradient(90deg,#2f6f5e,#bff0e2)}
html[data-theme="xianxia"] #qiTxt{color:#bff0e2}
html[data-theme="xianxia"] #hpBar{border-color:rgba(216,192,122,.6)}
html[data-theme="xianxia"] #hpBar i{background:linear-gradient(#e2704a,#8e2418)}
html[data-theme="xianxia"] .lab,
html[data-theme="xianxia"] #clock small{color:#a8c4bc}
html[data-theme="xianxia"] #clockTxt{color:#eef6f0}
html[data-theme="xianxia"] #zone{color:#cfe4dc}
html[data-theme="xianxia"] #bagInfo b{color:#d8c07a}
html[data-theme="xianxia"] #bossN{color:#f0d0b0}
html[data-theme="xianxia"] #bossHp{border-color:rgba(216,192,122,.7)}
html[data-theme="xianxia"] #banner{text-shadow:0 0 22px rgba(127,216,192,.85),0 3px 8px #000}

/* ---- 竖屏遮罩 ---- */
html[data-theme="xianxia"] #rotate{background:#070c0d}
`;

// 主题 → 皮肤表。没登记的主题不注入任何 CSS（= 原外观）。
export const SKINS = { xianxia: XIANXIA_CSS };

/* 注入 / 更新 / 移除当前主题的皮肤。
   幂等：同一个主题重复调用只替换文本，不新增 <style> 节点。 */
export function applySkin(themeId) {
  const css = SKINS[themeId];
  let el = document.getElementById('theme-skin');
  if (!css) {
    if (el) el.textContent = '';
    return;
  }
  if (!el) {
    el = document.createElement('style');
    el.id = 'theme-skin';
    document.head.appendChild(el);
  }
  el.textContent = css;
}
