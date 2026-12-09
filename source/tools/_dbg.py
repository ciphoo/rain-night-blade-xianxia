import asyncio, json
from playwright.async_api import async_playwright
ROOT = '/workspace/output/rainblade25d'
BOT = open(ROOT + '/tools/bot.js', encoding='utf-8').read()
async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch(args=['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'])
        pg = await b.new_page(viewport={'width': 640, 'height': 360})
        await pg.goto('file://' + ROOT + '/dist/index.html'); await pg.wait_for_timeout(1200)
        await pg.evaluate('__G.gfx.qAuto=false; __G.gfx.setQuality(0,false); __G.pause(true)')
        await pg.evaluate(BOT)
        await pg.evaluate("__G.game.toCamp(); __G.sim(0.5); __G.game.startRaid('chuang'); __G.sim(0.1); __BOT.reset('deep', 0.2)")
        for t in range(0, 130, 5):
            await pg.evaluate('__G.sim(5)')
            r = await pg.evaluate('''() => { const g = __G.game, h = g.hero, B = __BOT, n = __G.world.nav;
              return { t: +g.raidT.toFixed(0), x: +h.x.toFixed(2), z: +h.z.toFixed(2), st: h.state, goal: B.goal ? B.goal.kind + ':' + (B.goal.c ? B.goal.c.kind + '@' + B.goal.c.x + ',' + B.goal.c.z : '') : null,
                pi: B.pi, path: B.path ? B.path.map(q => q.x.toFixed(1) + ',' + q.z.toFixed(1)).join(' ') : null, near: g.near ? g.near.kind + '@' + g.near.x + ',' + g.near.z : null,
                p2: (n.path(h.x, h.z, 1.6, -3.4) || []).map(q => q.x.toFixed(1) + ',' + q.z.toFixed(1)).join(' '), w: n.walk(1.6, -3.4), nr: JSON.stringify(n.near(1.6, -3.4)) }; }''')
            if t >= 80: print(json.dumps(r, ensure_ascii=False))
        await b.close()
asyncio.run(main())