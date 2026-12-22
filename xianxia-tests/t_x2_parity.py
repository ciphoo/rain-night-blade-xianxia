# -*- coding: utf-8 -*-
"""B 组 · 规则层一致性对照：修仙包 vs 武侠基线包（6c8ae00）。

这是修仙版自己的「硬保证」，比复用武侠那 528 条断言更本质：
    修仙包只改表现层 → 规则层（sim）的输出必须和武侠基线包逐位一致。

做法：
  1. 从 git 里取出基线提交 6c8ae00 单独构建一份 dist（不动工作副本）；
  2. 两个页面在「页面脚本之前」装同一个固定种子的 Math.random（mulberry32）；
  3. 喂同一段固定操作脚本（tape.js）：开局 → 搜刮 → 战斗 → 撤离 → 三档结算 → 再开一局；
  4. 把两边的 sim 层 trace 逐条比：掉落（id / 数量 / 稀有度）、命中与伤害、
     警戒升级与追兵波次、撤离结算（截货额 / 缴获 / 估值）、行囊容量、搜刮时序。

trace 里只放 sim 层的量（内部 id / 数值 / 标志），不放显示文案 —— 显示层本来就该不一样。

跑法：python xianxia-tests/t_x2_parity.py
"""
import asyncio
import json
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from lib import (BASE_COMMIT, SRC, StaticServer, build_baseline, check, jd, launch, log, open_page,
                 read_js, seed_script, summary)


def diff_traces(a, b):
    """逐条比两份 trace，返回差异列表。"""
    out = []
    for i in range(max(len(a), len(b))):
        ka = a[i] if i < len(a) else None
        kb = b[i] if i < len(b) else None
        if ka is None or kb is None:
            out.append((i, ka, kb, '长度不同'))
            continue
        if ka[0] != kb[0]:
            out.append((i, ka, kb, '记录名不同'))
            continue
        if json.dumps(ka[1], sort_keys=True, ensure_ascii=False) != json.dumps(kb[1], sort_keys=True, ensure_ascii=False):
            out.append((i, ka, kb, '内容不同'))
    return out


def pick(trace, key):
    for k, v in trace:
        if k == key:
            return v
    return None


async def run_tape(b, url, label):
    s = await open_page(b, url, 1280, 720, mobile=False, init=seed_script())
    try:
        await s.ev('__G.pause(true)')
        # tape.js 定义 window.__tape（IIFE 包一层，返回 undefined 才好序列化）
        await s.ev('(()=>{' + read_js('tape.js') + '})()')
        trace = await s.ev('window.__tape()')
        # 随机数消耗计数：两个包在同一时刻消耗的随机数个数不一样 = 随机流已经错位
        cnt = await s.ev('window.__tapeCounters || []')
        log('  [%s] trace %d 条' % (label, len(trace)))
        return trace, s.errs, cnt
    finally:
        await s.close()


def diff_counters(a, b):
    """比两个包的随机数消耗计数，返回第一处错位。"""
    for i in range(max(len(a), len(b))):
        ka = a[i] if i < len(a) else None
        kb = b[i] if i < len(b) else None
        if ka != kb:
            return i, ka, kb
    return None, None, None


async def main():
    log('==== 规则层一致性对照（B 组）：修仙包 vs 武侠基线 %s ====' % BASE_COMMIT)
    base_html = build_baseline(BASE_COMMIT)
    # 静态根就是 index.html 所在目录：基线是 <tree>/source/dist，修仙包是 source/dist
    srv_x = StaticServer(os.path.dirname(base_html))
    srv_w = StaticServer(os.path.join(SRC, 'dist'))
    base_w = srv_w.start()
    base_x = srv_x.start()
    p, b = await launch()
    try:
        trace_w, errs_w, cnt_w = await run_tape(b, base_w, '修仙')
        trace_x, errs_x, cnt_x = await run_tape(b, base_x, '武侠基线')
    finally:
        srv_x.stop()
        srv_w.stop()
        await p.stop()

    # 随机数消耗计数：两个包在同一时刻消耗的随机数个数应当相等。
    # 不相等 = 随机流已经错位，后面的 trace 差异都是这一处错位的连锁反应。
    ci, ca, cb = diff_counters(cnt_w, cnt_x)
    if ci is None:
        check('B0 随机数消耗计数逐点一致（随机流未错位）', True, '共 %d 个检查点' % len(cnt_w))
    else:
        check('B0 随机数消耗计数逐点一致（随机流未错位）', False,
              '第 %d 个检查点错位：修仙=%s 基线=%s' % (ci, ca, cb))
        log('   计数器明细（修仙 / 基线）：')
        for i in range(max(len(cnt_w), len(cnt_x))):
            a = cnt_w[i] if i < len(cnt_w) else None
            c = cnt_x[i] if i < len(cnt_x) else None
            log('     %-14s %s / %s' % (a[0] if a else '?', a[1] if a else '?', c[1] if c else '?'))

    diffs = diff_traces(trace_w, trace_x)
    check('B1 两边 trace 条数一致', len(trace_w) == len(trace_x), (len(trace_w), len(trace_x)))
    check('B2 规则层 trace 逐条完全一致', len(diffs) == 0, '差异 %d 条' % len(diffs))
    for i, ka, kb, why in diffs[:12]:
        log('   差异 #%d %s' % (i, why))
        log('     修仙  : ' + jd(ka))
        log('     基线  : ' + jd(kb))

    # 分项再断一遍：哪一块不一致要能一眼看出来
    areas = [
        ('B3 掉落：开局掷出的容器掉落一致', 'p0.layout'),
        ('B3 掉落：搜刮拿到的物品 id + 稀有度一致', 'p1.loot'),
        ('B3 伤害：命中前后的血量 / 内劲一致', 'p2.hit'),
        ('B3 警戒：升级过程与追兵波次一致', 'p2.after'),
        ('B3 撤离结算：路线 / 截货额 / 缴获 / 估值一致', 'p3.result'),
        ('B3 行囊：容量 / 已用格数一致', 'p1.loot'),
        ('B3 再开一局：种子序列与开局参数一致', 'p5.layout'),
    ]
    for name, key in areas:
        a = pick(trace_w, key)
        c = pick(trace_x, key)
        check(name, json.dumps(a, sort_keys=True, ensure_ascii=False) == json.dumps(c, sort_keys=True, ensure_ascii=False),
              '修仙=%s 基线=%s' % (jd(a)[:160], jd(c)[:160]))

    # 三档结算：潜行 / 见机行事 / 强攻，逐档比对
    for route in ('stealth', 'mixed', 'assault'):
        a = pick(trace_w, 'p4.settle.' + route)
        c = pick(trace_x, 'p4.settle.' + route)
        check('B4 三档结算 %s：截货额 / 缴获 / 估值一致' % route,
              json.dumps(a, sort_keys=True, ensure_ascii=False) == json.dumps(c, sort_keys=True, ensure_ascii=False),
              '修仙=%s 基线=%s' % (jd(a)[:200], jd(c)[:200]))
        check('B4 三档结算 %s：档位判定正确（route=%s）' % (route, route),
              bool(a) and a.get('route') == route, a and a.get('route'))

    check('B5 两边全程无页面报错', not errs_w and not errs_x, (errs_w + errs_x)[:3])
    ok = summary('规则层一致性对照（B 组）')
    sys.exit(0 if ok else 1)


if __name__ == '__main__':
    asyncio.run(main())
