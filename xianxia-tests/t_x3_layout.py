# -*- coding: utf-8 -*-
"""C 组 · 布局 / 尺寸断言：只断尺寸与位置，不断颜色、不断文案。

要回答的问题：
  · 7 个虚拟键还在原位、还在屏内、还不互相重叠；
  · 键面换成两字（御剑 / 瞬身 / 天雷 / 搜魂 / 丹囊 / 储物 / 御物）之后没有撑破圆键；
  · 仙门皮肤只改了颜色 —— 面板尺寸、字号、按钮热区和武侠基线逐项一致；
  · 面板没有横向溢出。

两组对照：
  · 同包双主题（?theme=xianxia vs ?theme=wuxia）：最紧的一组，代码完全相同，只切皮肤；
  · 修仙包 vs 武侠基线包（6c8ae00）：跨构建再确认一次。

跑法：python xianxia-tests/t_x3_layout.py
"""
import asyncio
import json
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from lib import (BASE_COMMIT, SRC, StaticServer, build_baseline, check, jd, launch, log, open_page,
                 seed_script, summary)

PROBE = r"""(()=>{
  const ids=['bAtk','bUlt','bDash','bSearch','bHeal','bBag','bUse'];
  const keys = ids.map(id=>{
    const e=document.getElementById(id); if(!e) return {id, missing:true};
    const r=e.getBoundingClientRect(); const cs=getComputedStyle(e);
    return {id, x:+r.x.toFixed(2), y:+r.y.toFixed(2), w:+r.width.toFixed(2), h:+r.height.toFixed(2),
      right:+r.right.toFixed(2), bottom:+r.bottom.toFixed(2),
      vis: cs.display!=='none' && cs.visibility!=='hidden' && r.width>0 && r.height>0,
      fs: parseFloat(cs.fontSize), sw: e.scrollWidth, cw: e.clientWidth, sh: e.scrollHeight, ch: e.clientHeight,
      inScreen: r.x>=-0.5 && r.y>=-0.5 && r.right<=innerWidth+0.5 && r.bottom<=innerHeight+0.5};});
  const rect = sel => {const e=document.querySelector(sel); if(!e) return null; const r=e.getBoundingClientRect();
    return {x:+r.x.toFixed(2),y:+r.y.toFixed(2),w:+r.width.toFixed(2),h:+r.height.toFixed(2),
            right:+r.right.toFixed(2),bottom:+r.bottom.toFixed(2)};};
  const cb = document.querySelector('#camp .campBody');
  const tabs = [...document.querySelectorAll('#camp .tabs button')].map(e=>{const r=e.getBoundingClientRect();
    return {x:+r.x.toFixed(2),y:+r.y.toFixed(2),w:+r.width.toFixed(2),h:+r.height.toFixed(2),
            right:+r.right.toFixed(2),bottom:+r.bottom.toFixed(2),fs:parseFloat(getComputedStyle(e).fontSize),
            inScreen: r.x>=-0.5 && r.right<=innerWidth+0.5};});
  const font = sel => {const e=document.querySelector(sel); return e?parseFloat(getComputedStyle(e).fontSize):null;};
  return {W:innerWidth,H:innerHeight,keys,
    docOv: document.documentElement.scrollWidth-innerWidth,
    bodyOv: cb ? cb.scrollWidth-cb.clientWidth : null,
    tabs, go: rect('#camp .go'), hint: rect('#hint'), bag: rect('#bagPanel'),
    fonts: {go: font('#camp .go'), tab: tabs.length?tabs[0].fs:null, hint: font('#hint'),
            campTitle: font('#camp .ct'), rt: font('#result .rt')}};
})()"""

# 只看几何的「指纹」：位置 / 尺寸 / 字号，不含任何文案
def geom_fingerprint(p):
    return {
        'keys': [{k: v[k] for k in ('id', 'x', 'y', 'w', 'h', 'right', 'bottom', 'vis', 'fs', 'inScreen')} for v in p['keys']],
        'tabs': [{k: t[k] for k in ('x', 'y', 'w', 'h', 'right', 'bottom', 'fs')} for t in p['tabs']],
        'go': p['go'], 'hint': p['hint'],
        'fonts': p['fonts'],
        'docOv': p['docOv'], 'bodyOv': p['bodyOv'],
    }


def overlap(a, b):
    return a['x'] < b['right'] and b['x'] < a['right'] and a['y'] < b['bottom'] and b['y'] < a['bottom']


async def probe_page(b, url, label):
    s = await open_page(b, url, 844, 390, mobile=True, init=seed_script())
    try:
        await s.ev('__G.pause(true)')
        await s.ev('__G.ui.on.start()')
        await s.pg.wait_for_timeout(500)
        camp = await s.ev(PROBE)
        # 打开行囊面板（布局里最容易和按键打架的一块）
        await s.ev('__G.ui.on.go("chuang")')
        await s.pg.wait_for_timeout(400)
        await s.ev('__G.pause(true); __G.ui.toggleBag(true)')
        await s.pg.wait_for_timeout(300)
        raid = await s.ev(PROBE)
        await s.ev('__G.ui.toggleBag(false)')
        await s.pg.wait_for_timeout(200)
        raid2 = await s.ev(PROBE)
        return {'camp': camp, 'raid': raid, 'raidBagClosed': raid2}, s.errs
    finally:
        await s.close()


def check_keys(tag, p):
    keys = p['keys']
    check('%s 7 个虚拟键都在' % tag, len(keys) == 7 and all(not k.get('missing') for k in keys), len(keys))
    check('%s 7 个虚拟键都可见' % tag, all(k['vis'] for k in keys), [k['id'] for k in keys if not k['vis']])
    check('%s 7 个虚拟键都在屏内' % tag, all(k['inScreen'] for k in keys), [k['id'] for k in keys if not k['inScreen']])
    pairs = []
    for i in range(len(keys)):
        for j in range(i + 1, len(keys)):
            if overlap(keys[i], keys[j]):
                pairs.append(keys[i]['id'] + '×' + keys[j]['id'])
    check('%s 7 个虚拟键两两不重叠' % tag, not pairs, pairs)
    # 键面换了字（两字）也没撑破圆键
    over = [(k['id'], k['sw'], k['cw'], k['sh'], k['ch']) for k in keys if k['sw'] > k['cw'] + 1 or k['sh'] > k['ch'] + 1]
    check('%s 键面文字没有撑破键（内容装得下）' % tag, not over, over)


async def main():
    log('==== 布局 / 尺寸断言（C 组）====')
    base_html = build_baseline(BASE_COMMIT)
    srv_x = StaticServer(os.path.dirname(base_html))
    srv_w = StaticServer(os.path.join(SRC, 'dist'))
    base_w = srv_w.start()
    base_x = srv_x.start()
    p, b = await launch()
    try:
        gx, errs_x = await probe_page(b, base_w + '?theme=xianxia', '修仙')
        gw, errs_w = await probe_page(b, base_w + '?theme=wuxia', '修仙包·武侠主题')
        gb, errs_b = await probe_page(b, base_x, '武侠基线')
    finally:
        srv_x.stop()
        srv_w.stop()
        await p.stop()

    check_keys('C1 修仙主题', gx['camp'])
    check_keys('C1 武侠主题（同包）', gw['camp'])
    check_keys('C1 武侠基线包', gb['camp'])

    # 仙门皮肤只改颜色：几何必须逐项一致
    fx = geom_fingerprint(gx['camp'])
    fw = geom_fingerprint(gw['camp'])
    fb = geom_fingerprint(gb['camp'])
    check('C2 同包双主题：营地几何完全一致（皮肤没动尺寸）', jd(fx) == jd(fw), 'x=%s\n      w=%s' % (jd(fx)[:200], jd(fw)[:200]))
    check('C2 修仙包 vs 武侠基线：营地几何完全一致', jd(fx) == jd(fb), 'x=%s\n      b=%s' % (jd(fx)[:200], jd(fb)[:200]))

    rx = geom_fingerprint(gx['raid'])
    rw = geom_fingerprint(gw['raid'])
    rb = geom_fingerprint(gb['raid'])
    check('C3 局内 7 键几何：双主题一致', jd(rx['keys']) == jd(rw['keys']), '')
    check('C3 局内 7 键几何：修仙包 vs 武侠基线一致', jd(rx['keys']) == jd(rb['keys']), '')
    check('C3 局内字号：双主题一致', jd(rx['fonts']) == jd(rw['fonts']), (jd(rx['fonts']), jd(rw['fonts'])))
    check('C3 局内字号：修仙包 vs 武侠基线一致', jd(rx['fonts']) == jd(rb['fonts']), (jd(rx['fonts']), jd(rb['fonts'])))

    # 面板不溢出
    for tag, p_ in (('修仙', gx), ('武侠主题', gw), ('基线', gb)):
        check('C4 %s 营地正文无横向溢出' % tag, (p_['camp']['bodyOv'] or 0) <= 1, p_['camp']['bodyOv'])
        check('C4 %s 页面无横向溢出' % tag, (p_['camp']['docOv'] or 0) <= 1, p_['camp']['docOv'])
        check('C4 %s 6 个页签都在屏内' % tag, len(p_['camp']['tabs']) == 6 and all(t['inScreen'] for t in p_['camp']['tabs']),
              [t for t in p_['camp']['tabs'] if not t['inScreen']])
        go = p_['camp']['go']
        check('C4 %s 出战键在屏内' % tag, bool(go and go['x'] >= -0.5 and go['right'] <= 845 and go['bottom'] <= 390), go)

    # 行囊面板打开时不遮住御剑键
    for tag, p_ in (('修仙', gx), ('武侠主题', gw), ('基线', gb)):
        bag = p_['raid']['bag']
        atk = [k for k in p_['raid']['keys'] if k['id'] == 'bAtk'][0]
        covered = bool(bag and atk and atk['x'] >= bag['x'] and atk['right'] <= bag['right'] and atk['y'] >= bag['y'] and atk['bottom'] <= bag['bottom'])
        check('C5 %s 行囊面板没盖住御剑键' % tag, not covered, (bag, atk))

    check('C6 三轮全程无页面报错', not errs_x and not errs_w and not errs_b, (errs_x + errs_w + errs_b)[:3])
    ok = summary('布局 / 尺寸断言（C 组）')
    sys.exit(0 if ok else 1)


if __name__ == '__main__':
    asyncio.run(main())
