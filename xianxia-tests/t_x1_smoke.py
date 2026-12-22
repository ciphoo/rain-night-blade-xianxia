# -*- coding: utf-8 -*-
"""A 组 · 修仙版冒烟：开机 → 标题 → 营地 → 开局 → 搜刮 → 撤离结算 → 主题切换 → 联机进房。

和武侠那套冒烟不是一回事：这里验的是「修仙包能不能玩、主题切不切得动、联机进不进得去房」。

判据（只看显示层该显示的东西，不看颜色）：
  · 标题页大字 = 「雨夜仙」，朱印 = 「夜探幽冥墟」
  · 营地 6 个页签在屏内，文案是仙门词（仙录 / 库房 / 坊市 / 道韵 / 洞府）
  · 开局后状态 = raid，区域名是修仙词
  · 搜到东西（行囊里有货、搜刮处数 ≥ 1）
  · 撤离成功 → 结算面板出来，结算标题是修仙词
  · ?theme=xianxia / ?theme=wuxia：文案和皮肤都要跟着切
  · 联机：本地房服起一份，两个页面进同一房间，彼此看得到

跑法：python xianxia-tests/t_x1_smoke.py
"""
import asyncio
import json
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from lib import (RESULTS, RoomServer, StaticServer, SRC, check, jd, launch, log, open_page,
                 read_js, seed_script, summary, to_camp, to_raid)

# 修仙词表：出现这些里的任意一个就说明显示层切到了修仙版
XIANYA = ['雨夜仙', '幽冥墟', '仙录', '库房', '坊市', '道韵', '洞府', '妖王', '御剑', '瞬身',
          '搜魂', '丹囊', '储物', '御物', '天雷', '竹海', '洞天', '功成身退', '踏影无声',
          '杀出血路', '随机应变', '储物袋', '灵石', '回春丹', '妖兽', '符修', '法修', '护道']
WUXIA = ['雨夜刀', '黑风寨', '寨志', '仓库', '行商', '天赋', '营帐', '刀客', '盾卫', '弓手',
         '火罐手', '斩', '闪', '绝', '搜', '药', '囊', '全身而退', '天亮被围', '弃刀而逃',
         '血路杀出', '夜行无声', '见机行事']


def is_xianxia(txt):
    return any(w in (txt or '') for w in XIANYA)


def is_wuxia(txt):
    return any(w in (txt or '') for w in WUXIA)


async def a1_title_camp_raid(b, base):
    log('\n----- A1 标题 / 营地 / 开局 / 搜刮 / 结算 -----')
    s = await open_page(b, base + '?theme=xianxia', 844, 390, mobile=True, init=seed_script())
    try:
        check('A1 开机无页面报错', not s.errs, s.errs[:3])
        await s.ev('__G.pause(true)')

        tt = await s.dom('#title .tt')
        check('A1 标题页可见', bool(tt and tt['vis']), tt)
        check('A1 标题大字 = 雨夜仙', bool(tt and tt['txt'] == '雨夜仙'), tt and tt['txt'])
        seal = await s.dom('#title .seal')
        check('A1 朱印 = 夜探幽冥墟', bool(seal and seal['txt'] == '夜探幽冥墟'), seal and seal['txt'])
        theme = await s.ev('document.documentElement.getAttribute("data-theme")')
        check('A1 html 上挂着 data-theme=xianxia', theme == 'xianxia', theme)

        # 真实触摸：点标题进营地
        await s.tap_sel('#title .tv')
        await s.pg.wait_for_timeout(500)
        camp = await s.dom('#camp')
        check('A2 真实触摸点标题 → 营地打开', bool(camp and camp['vis']), camp)
        tabs = await s.dom_all('#camp .tabs button')
        check('A2 营地 6 个页签', len(tabs) == 6, len(tabs))
        check('A2 6 个页签都在屏内', all(t['vis'] and t['x'] >= -0.5 and t['right'] <= 845 for t in tabs), tabs)
        tabtxt = ' '.join(t['txt'] for t in tabs)
        check('A2 页签是仙门词（仙录 / 库房 / 坊市 / 道韵 / 洞府）',
              all(w in tabtxt for w in ['仙录', '库房', '坊市', '道韵', '洞府']), tabtxt)
        check('A2 页签里没有武侠词', not any(w in tabtxt for w in ['寨志', '仓库', '行商', '天赋', '营帐']), tabtxt)

        # 真实触摸：出战
        go = await s.dom('#camp .go')
        check('A2 出战键可见且在屏内', bool(go and go['vis'] and go['x'] >= -0.5 and go['right'] <= 845), go)
        await s.tap_sel('#camp .go')
        await s.pg.wait_for_timeout(600)
        st = await s.ev('({state:__G.game.state, zone:__G.game.zone()})')
        check('A3 点出战 → 进入 raid', st['state'] == 'raid', st)
        check('A3 区域名是修仙词', is_xianxia(st['zone']) and not is_wuxia(st['zone']), st['zone'])

        # 搜刮：走真实摇杆到容器边，搜
        loot = await s.ev("""(()=>{
          const g=__G.game, B=window.__bot;
          const c=g.containers.filter(x=>!x.lock)[0];
          if(!c) return {err:'no container'};
          const r=B.goSearch(c,25);
          return {kind:c.kind, bag:g.bag.items.map(i=>i.id), looted:g.stat.looted, value:g.stat.value, dur:r.dur, arrived:r.arrived};
        })()""")
        check('A4 搜到东西（行囊里有货）', bool(loot.get('bag')), loot)
        check('A4 搜刮处数 ≥ 1', loot.get('looted', 0) >= 1, loot)
        check('A4 搜刮有耗时（读条时长 > 0）', loot.get('dur', 0) > 0, loot.get('dur'))

        # 撤离 → 结算
        ex = await s.ev("(()=>{const g=__G.game;const e=g.world.extracts.find(x=>x.open)||g.world.extracts[0];window.__bot.extract(e,90);__G.sim(2.5,1/60);return {state:g.state,id:e.id};})()")
        check('A5 撤离成功（state=out）', ex['state'] == 'out', ex)
        res = await s.dom('#result .rt')
        check('A5 结算面板出来', bool(res and res['vis']), res)
        check('A5 结算标题是修仙词', bool(res and is_xianxia(res['txt']) and not is_wuxia(res['txt'])), res and res['txt'])
        check('A5 全程无页面报错', not s.errs, s.errs[:3])
    finally:
        await s.close()


async def a6_theme_switch(b, base):
    log('\n----- A6 主题切换（文案 + 皮肤）-----')
    sx = await open_page(b, base + '?theme=xianxia', 844, 390, mobile=True, init=seed_script())
    sw = await open_page(b, base + '?theme=wuxia', 844, 390, mobile=True, init=seed_script())
    try:
        await sx.ev('__G.pause(true)')
        await sw.ev('__G.pause(true)')
        tx = await sx.dom('#title .tt')
        tw = await sw.dom('#title .tt')
        check('A6 xianxia 标题 = 雨夜仙', bool(tx and tx['txt'] == '雨夜仙'), tx and tx['txt'])
        check('A6 wuxia 标题 = 雨夜刀', bool(tw and tw['txt'] == '雨夜刀'), tw and tw['txt'])
        dx = await sx.ev('document.documentElement.getAttribute("data-theme")')
        dw = await sw.ev('document.documentElement.getAttribute("data-theme")')
        check('A6 data-theme 跟着地址栏切', (dx, dw) == ('xianxia', 'wuxia'), (dx, dw))
        skin_x = await sx.ev('(document.getElementById("theme-skin")||{}).textContent||""')
        skin_w = await sw.ev('(document.getElementById("theme-skin")||{}).textContent||""')
        check('A6 xianxia 注入了仙门皮肤', len(skin_x) > 1000, len(skin_x))
        check('A6 wuxia 没有注入皮肤', len(skin_w) == 0, len(skin_w))
        check('A6 皮肤作用域限定在 xianxia', 'html[data-theme="xianxia"]' in skin_x, skin_x[:60])

        # 皮肤真的换了外观（只断「不同」，不断具体颜色值）
        await sx.ev('__G.ui.on.start()'); await sx.pg.wait_for_timeout(400)
        await sw.ev('__G.ui.on.start()'); await sw.pg.wait_for_timeout(400)
        cx = await sx.style_of('#camp .campBox', 'backgroundImage')
        cw = await sw.style_of('#camp .campBox', 'backgroundImage')
        check('A6 营帐底纹两套主题不同（皮肤跟着切）', bool(cx and cw and cx != cw), (cx or '')[:60] + ' || ' + (cw or '')[:60])
        tabs_x = await sx.dom_all('#camp .tabs button')
        tabs_w = await sw.dom_all('#camp .tabs button')
        txt_x = ' '.join(t['txt'] for t in tabs_x)
        txt_w = ' '.join(t['txt'] for t in tabs_w)
        check('A6 xianxia 页签是仙门词', '仙录' in txt_x, txt_x)
        check('A6 wuxia 页签是武侠词', '寨志' in txt_w, txt_w)
    finally:
        await sx.close()
        await sw.close()


async def a7_multiplayer(b):
    log('\n----- A7 联机：本地房服 + 进房 + 看得到同伴 -----')
    room = RoomServer().start()
    try:
        url = room.base + '?mp&room=xsmoke&ws=' + room.ws
        s1 = await open_page(b, url + '&name=甲', 844, 390, mobile=True)
        try:
            ok = False
            for _ in range(40):
                await s1.pg.wait_for_timeout(250)
                me = await s1.ev('window.__G.mp ? (window.__G.mp.me||"") : ""')
                if me:
                    ok = True
                    break
            check('A7 联机客户端连上房服并拿到身份', ok, await s1.ev('window.__G.mp?window.__G.mp.status:""'))
            hud = await s.dom('#mpHud')
            check('A7 联机 HUD 出来', bool(hud and hud['vis']), hud)
            room_txt = await s.dom('#mpRoom')
            check('A7 HUD 里能看到房号', bool(room_txt and room_txt['txt']), room_txt and room_txt['txt'])

            s2 = await open_page(b, url + '&name=乙', 844, 390, mobile=True)
            try:
                two = False
                for _ in range(40):
                    await s1.pg.wait_for_timeout(250)
                    n = await s1.ev('window.__G.mp?window.__G.mp.actors.size:0')
                    if n and n >= 2:
                        two = True
                        break
                check('A7 房主看得到 2 个角色（同伴进来了）', two, await s1.ev('window.__G.mp?window.__G.mp.actors.size:0'))
                check('A7 联机全程无页面报错', not s1.errs and not s2.errs, (s1.errs + s2.errs)[:3])
            finally:
                await s2.close()
        finally:
            await s1.close()
    finally:
        room.stop()


async def main():
    log('==== 修仙版冒烟（A 组）====')
    srv = StaticServer(os.path.join(SRC, 'dist'))
    base = srv.start()
    p, b = await launch()
    try:
        await a1_title_camp_raid(b, base)
        await a6_theme_switch(b, base)
        await a7_multiplayer(b)
    finally:
        srv.stop()
        await p.stop()
    ok = summary('修仙版冒烟（A 组）')
    sys.exit(0 if ok else 1)


if __name__ == '__main__':
    asyncio.run(main())
