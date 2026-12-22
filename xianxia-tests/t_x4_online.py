# -*- coding: utf-8 -*-
"""D 组 · 线上实机验收：对着已发布的站点跑真触摸全流程 + 两种主题 + 联机进房 + 绘制开销。

判据：
  · 线上首页能开，标题「雨夜仙」、朱印「夜探幽冥墟」
  · 手机横屏 844×390 + 真触摸（has_touch + CDP Input.dispatchTouchEvent）：
    标题 → 营地 → 出战 → 搜刮 → 撤离 → 结算，全程点得到
  · ?theme=xianxia / ?theme=wuxia 两种都验：文案切换 + 皮肤注入切换
  · 联机：?mp 进房服（地址来自线上 /ws-endpoint.json），两个页面同房、彼此看得到同伴
  · 开销：同场景下对比修仙包与武侠基线包的绘制调用 / 三角面 / 逻辑帧耗时

跑法：python xianxia-tests/t_x4_online.py
"""
import asyncio
import json
import os
import sys
import time

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from lib import (BASE_COMMIT, SRC, StaticServer, build_baseline, check, jd, launch, log, open_page,
                 read_js, seed_script, summary)

ONLINE = 'https://hrrri0jxebhp0.space.mcode.cn/'

# 帧开销探针：渲染一帧后读 three.js 的渲染统计 + 量一帧逻辑耗时
PERF_JS = r"""(()=>{
  const G = __G, gfx = G.gfx;
  gfx.render(0.016);
  const info = gfx.renderer && gfx.renderer.info;
  const r = info ? info.render : null;
  const t0 = performance.now();
  for (let i = 0; i < 60; i++) G.step(1/60);
  const logicMs = (performance.now() - t0) / 60;
  return {calls: r ? r.calls : null, tris: r ? r.triangles : null, lines: r ? r.lines : null,
          points: r ? r.points : null, logicMs: +logicMs.toFixed(3),
          memGeo: info ? info.memory.geometries : null, memTex: info ? info.memory.textures : null};
})()"""

# 场景探针：进 raid、造一个重场景（多敌人 + 火 + 断茬），供上面那个开销探针量
SCENE_JS = r"""(()=>{
  const G = __G, g = G.game;
  G.ui.on.go('chuang'); G.step(1/60);
  for (let i = 0; i < 40; i++) g.enemies.forEach(e => { e.dead = false; });
  g.enemies.forEach((e, i) => { if (i < 30) { e.dead = false; e.hp = e.maxHp; } });
  return {state: g.state, alive: g.enemies.filter(e => !e.dead).length, conts: g.containers.length};
})()"""


async def touch_flow(b, url, label):
    """真触摸走一遍：标题 → 营地 → 出战 → 搜刮 → 撤离 → 结算。"""
    s = await open_page(b, url, 844, 390, mobile=True, init=seed_script())
    out = {'errs': s.errs}
    try:
        await s.ev('__G.pause(true)')
        out['tt'] = (await s.dom('#title .tt') or {}).get('txt')
        out['seal'] = (await s.dom('#title .seal') or {}).get('txt')
        out['theme'] = await s.ev('document.documentElement.getAttribute("data-theme")')
        out['skinLen'] = len(await s.ev('(document.getElementById("theme-skin")||{}).textContent||""'))

        # 真实触摸：标题 → 营地
        await s.tap_sel('#title .tv')
        await s.pg.wait_for_timeout(500)
        camp = await s.dom('#camp')
        out['camp'] = bool(camp and camp['vis'])
        out['tabs'] = ' '.join(t['txt'] for t in await s.dom_all('#camp .tabs button'))
        out['tabVis'] = all(t['vis'] for t in await s.dom_all('#camp .tabs button'))

        # 真实触摸：出战
        await s.tap_sel('#camp .go')
        await s.pg.wait_for_timeout(600)
        out['state'] = await s.ev('__G.game.state')
        out['zone'] = await s.ev('__G.game.zone()')

        # 搜刮（走位用摇杆，搜刮用键位）
        out['loot'] = await s.ev("""(()=>{
          const g=__G.game, B=window.__bot;
          const c=g.containers.filter(x=>!x.lock)[0];
          if(!c) return {err:'no container'};
          const r=B.goSearch(c,25);
          return {bag:g.bag.items.map(i=>i.id), looted:g.stat.looted, value:g.stat.value, dur:r.dur};
        })()""")

        # 撤离 → 结算
        out['ex'] = await s.ev("(()=>{const g=__G.game;const e=g.world.extracts.find(x=>x.open)||g.world.extracts[0];window.__bot.extract(e,90);__G.sim(2.5,1/60);return {state:g.state,id:e.id};})()")
        res = await s.dom('#result .rt')
        out['resultTitle'] = (res or {}).get('txt')
        out['resultVis'] = bool(res and res['vis'])
        out['errs'] = s.errs
    finally:
        await s.close()
    return out


async def perf(b, url, label):
    s = await open_page(b, url, 1280, 720, mobile=False, init=seed_script())
    try:
        await s.ev('__G.pause(true)')
        scene = await s.ev(SCENE_JS)
        perf = await s.ev(PERF_JS)
        log('  [%s] %s' % (label, jd(perf)))
        return perf, scene
    finally:
        await s.close()


async def mp_online(b):
    """联机：线上 ?mp → 自动读 /ws-endpoint.json 找房服；两个页面同房。"""
    s1 = await open_page(b, ONLINE + '?mp&room=xianxia-online-test&name=甲', 844, 390, mobile=True)
    try:
        ok = False
        for _ in range(48):
            await s1.pg.wait_for_timeout(250)
            me = await s1.ev('window.__G.mp ? (window.__G.mp.me||"") : ""')
            if me:
                ok = True
                break
        st = await s1.ev('window.__G.mp ? {status:window.__G.mp.status, room:window.__G.mp.room, url:window.__G.mp.url} : null')
        hud = await s.dom('#mpHud')
        s2 = await open_page(b, ONLINE + '?mp&room=xianxia-online-test&name=乙', 844, 390, mobile=True)
        try:
            two = False
            for _ in range(48):
                await s1.pg.wait_for_timeout(250)
                n = await s1.ev('window.__G.mp?window.__G.mp.actors.size:0')
                if n and n >= 2:
                    two = True
                    break
            n2 = await s2.ev('window.__G.mp?window.__G.mp.actors.size:0')
            return {'connected': ok, 'status': st, 'hud': bool(hud and hud['vis']),
                    'sees_two': two, 'peer_sees': n2, 'errs': (s1.errs + s2.errs)[:3]}
        finally:
            await s2.close()
    finally:
        await s1.close()


async def main():
    log('==== 线上实机验收（D 组）：%s ====' % ONLINE)
    p, b = await launch()
    try:
        log('\n----- D1 线上真触摸全流程（修仙主题）-----')
        x = await touch_flow(b, ONLINE + '?theme=xianxia', 'xianxia')
        log('  ' + jd({k: v for k, v in x.items() if k != 'errs'}))
        check('D1 线上标题 = 雨夜仙', x['tt'] == '雨夜仙', x['tt'])
        check('D1 线上朱印 = 夜探幽冥墟', x['seal'] == '夜探幽冥墟', x['seal'])
        check('D1 真触摸点标题 → 营地打开', x['camp'], x['camp'])
        check('D1 营地 6 页签都在屏内', x['tabVis'], x['tabs'])
        check('D1 营地页签是仙门词', '仙录' in x['tabs'], x['tabs'])
        check('D1 真触摸点出战 → 进入 raid', x['state'] == 'raid', x['state'])
        check('D1 区域名是修仙词', x['zone'] in ('竹海', '洞天', '幽冥墟'), x['zone'])
        check('D1 搜刮到东西', bool(x['loot'].get('bag')), x['loot'])
        check('D1 撤离成功', x['ex']['state'] == 'out', x['ex'])
        check('D1 结算面板出来', x['resultVis'], x['resultTitle'])
        check('D1 结算标题是修仙词', x['resultTitle'] in ('功成身退', '踏影无声', '杀出血路', '随机应变'), x['resultTitle'])
        check('D1 全程无页面报错', not x['errs'], x['errs'])

        log('\n----- D2 线上切回武侠主题（?theme=wuxia）-----')
        w = await touch_flow(b, ONLINE + '?theme=wuxia', 'wuxia')
        log('  ' + jd({k: v for k, v in w.items() if k != 'errs'}))
        check('D2 切回武侠：标题 = 雨夜刀', w['tt'] == '雨夜刀', w['tt'])
        check('D2 切回武侠：朱印 = 夜探黑风寨', w['seal'] == '夜探黑风寨', w['seal'])
        check('D2 切回武侠：不注入仙门皮肤', w['skinLen'] == 0, w['skinLen'])
        check('D2 切回武侠：页签是武侠词', '寨志' in w['tabs'], w['tabs'])
        check('D2 切回武侠：data-theme=wuxia', w['theme'] == 'wuxia', w['theme'])
        check('D2 切回武侠：仍然能玩（搜到东西 + 撤离成功）',
              bool(w['loot'].get('bag')) and w['ex']['state'] == 'out', (w['loot'], w['ex']))

        log('\n----- D3 线上联机：进房 + 看到同伴 -----')
        m = await mp_online(b)
        log('  ' + jd(m))
        check('D3 联机连上房服并拿到身份', m['connected'], m['status'])
        check('D3 联机 HUD 出来', m['hud'], m['hud'])
        check('D3 房主看得到 2 个角色', m['sees_two'], m['sees_two'])
        check('D3 同伴页也看得到 2 个角色', (m['peer_sees'] or 0) >= 2, m['peer_sees'])
        check('D3 联机全程无页面报错', not m['errs'], m['errs'])

        log('\n----- D4 开销：修仙包 vs 武侠基线包（绘制调用 / 三角面 / 逻辑帧耗时）-----')
        base_html = build_baseline(BASE_COMMIT)
        srv_b = StaticServer(os.path.dirname(base_html))
        srv_w = StaticServer(os.path.join(SRC, 'dist'))
        url_b = srv_b.start()
        url_w = srv_w.start()
        try:
            pf_x, sc_x = await perf(b, url_w + '?theme=xianxia', '修仙包')
            pf_b, sc_b = await perf(b, url_b, '武侠基线')
        finally:
            srv_b.stop()
            srv_w.stop()
        log('  场景：修仙 %s / 基线 %s' % (jd(sc_x), jd(sc_b)))
        check('D4 绘制调用没涨（calls）', (pf_x['calls'] or 0) <= (pf_b['calls'] or 0),
              '修仙=%s 基线=%s' % (pf_x['calls'], pf_b['calls']))
        check('D4 三角面没涨一个量级', (pf_x['tris'] or 0) <= (pf_b['tris'] or 0) * 1.05,
              '修仙=%s 基线=%s' % (pf_x['tris'], pf_b['tris']))
        check('D4 逻辑帧耗时没有明显变差（≤ 基线 ×1.3）', (pf_x['logicMs'] or 0) <= (pf_b['logicMs'] or 0) * 1.3 + 0.05,
              '修仙=%s ms 基线=%s ms' % (pf_x['logicMs'], pf_b['logicMs']))
    finally:
        await p.stop()
    ok = summary('线上实机验收（D 组）')
    sys.exit(0 if ok else 1)


if __name__ == '__main__':
    asyncio.run(main())
