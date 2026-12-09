import asyncio, json
from playwright.async_api import async_playwright
URL = 'file:///workspace/output/rainblade3d/dist/index.html'
async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch(args=['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'])
        ctx = await b.new_context(viewport={'width': 540, 'height': 960}, has_touch=True, is_mobile=True, device_scale_factor=1)
        pg = await ctx.new_page()
        errs = []
        pg.on('pageerror', lambda e: errs.append(str(e)[:300]))
        pg.on('console', lambda m: errs.append('console:' + m.text[:300]) if m.type == 'error' else None)
        await pg.goto(URL); await pg.wait_for_timeout(1500)
        await pg.evaluate('__G.gfx.qAuto=false; __G.gfx.setQuality(0,false); __G.pause(true)')
        R = {}
        R['ui.touch'] = await pg.evaluate('__G.ui.touch')
        R['keys'] = await pg.evaluate('document.getElementById("keys").textContent')
        # 1) 触摸标题开始
        await pg.touchscreen.tap(270, 480)
        R['after_tap_title'] = await pg.evaluate('__G.game.state')
        await pg.evaluate('__G.sim(5.6)')
        R['state'] = await pg.evaluate('__G.game.state')
        R['hint'] = await pg.evaluate('document.getElementById("hint").textContent + " | visible=" + !document.getElementById("hint").classList.contains("hide") + " | ghost=" + !document.getElementById("ghost").classList.contains("hide")')
        # 2) 左半屏拖动 = 摇杆
        cdp = await ctx.new_cdp_session(pg)
        z0 = await pg.evaluate('__G.game.hero.z')
        await cdp.send('Input.dispatchTouchEvent', {'type': 'touchStart', 'touchPoints': [{'x': 150, 'y': 700, 'id': 1}]})
        await cdp.send('Input.dispatchTouchEvent', {'type': 'touchMove', 'touchPoints': [{'x': 150, 'y': 640, 'id': 1}]})
        R['stick_input'] = await pg.evaluate('JSON.stringify(__G.ui.input) + " same_obj=" + (__G.ui.input === __G.game.input)')
        R['stick_visible'] = await pg.evaluate('!document.getElementById("stick").classList.contains("hide")')
        await pg.evaluate('__G.sim(0.6)')
        R['hero_dz'] = round(await pg.evaluate('__G.game.hero.z') - z0, 2)
        await cdp.send('Input.dispatchTouchEvent', {'type': 'touchEnd', 'touchPoints': []})
        R['stick_released'] = await pg.evaluate('JSON.stringify(__G.ui.input)')
        # 3) 三个按钮
        rects = json.loads(await pg.evaluate('JSON.stringify(Object.fromEntries(["bAtk","bDash","bUlt"].map(id => { const r = document.getElementById(id).getBoundingClientRect(); return [id, [r.x + r.width / 2, r.y + r.height / 2]]; })))'))
        R['btn_rects'] = rects
        await pg.touchscreen.tap(*rects['bAtk']); R['after_atk'] = await pg.evaluate('__G.game.hero.state + "/combo" + __G.game.hero.combo')
        await pg.evaluate('__G.sim(0.8)')
        await pg.touchscreen.tap(*rects['bDash']); R['after_dash'] = await pg.evaluate('__G.game.hero.state')
        # 3b) 键盘：WASD 移动 + J 斩 + 空格闪（临时无敌，避免被打断）
        await pg.evaluate('__G.sim(1.5); __G.game.hero.inv = 99')
        zk = await pg.evaluate('__G.game.hero.z')
        await pg.keyboard.down('w'); R['key_w_input'] = await pg.evaluate('JSON.stringify(__G.ui.input)')
        await pg.evaluate('__G.sim(0.5)'); R['key_w_dz'] = round(await pg.evaluate('__G.game.hero.z') - zk, 2)
        await pg.keyboard.up('w')
        await pg.keyboard.press('j'); R['key_j'] = await pg.evaluate('__G.game.hero.state')
        await pg.evaluate('__G.sim(0.8)')
        await pg.keyboard.press('Space'); R['key_space'] = await pg.evaluate('__G.game.hero.state')
        await pg.evaluate('__G.sim(1.2)')
        # 3c) 绝招
        await pg.evaluate('__G.game.hero.intent = 100')
        await pg.touchscreen.tap(*rects['bUlt']); R['after_ult'] = await pg.evaluate('__G.game.hero.state')
        await pg.evaluate('__G.sim(1.0)')
        # 4) 音频：用户手势后 AudioContext 应为 running，四首配乐应能解码
        await pg.evaluate('__G.pause(false)')
        await pg.wait_for_timeout(3500)
        R['audio'] = await pg.evaluate('JSON.stringify({ctx: __G.audio.ctx && __G.audio.ctx.state, cur: __G.audio.curName, playing: !!__G.audio.cur, dur: __G.audio.cur && +__G.audio.cur.s.buffer.duration.toFixed(1), buffers: Object.keys(__G.audio.buffers)})')
        # 5) 暂停按钮
        pr = json.loads(await pg.evaluate('JSON.stringify((r => [r.x + r.width / 2, r.y + r.height / 2])(document.getElementById("pause").getBoundingClientRect()))'))
        await pg.touchscreen.tap(*pr)
        R['pause_shown'] = await pg.evaluate('!document.getElementById("pauseBox").classList.contains("hide")')
        R['errs'] = errs[:5]
        R['window_err'] = await pg.evaluate('window.__err || ""')
        print(json.dumps(R, ensure_ascii=False, indent=1))
        await b.close()
asyncio.run(main())
