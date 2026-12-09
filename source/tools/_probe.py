import asyncio, json, sys
from playwright.async_api import async_playwright
URL = 'file:///workspace/output/rainblade25d/dist/index.html'
JS = '''() => { const n = __G.world.nav, out = []; for (let z = -9; z <= -1; z += 0.5) { let row = ''; for (let x = -8; x <= 9; x += 0.5) row += n.walk(x, z) ? '.' : '#'; out.push((z >= 0 ? ' ' : '') + z.toFixed(1).padStart(5) + ' ' + row); } return out.join('\\n'); }'''
async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch(args=['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'])
        pg = await b.new_page(viewport={'width': 640, 'height': 360})
        await pg.goto(URL); await pg.wait_for_timeout(1200)
        await pg.evaluate('__G.gfx.qAuto=false; __G.gfx.setQuality(0,false); __G.pause(true)')
        print(await pg.evaluate(JS))
        await b.close()
asyncio.run(main())