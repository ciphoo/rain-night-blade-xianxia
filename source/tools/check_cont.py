import asyncio, json
from playwright.async_api import async_playwright
URL = 'file:///workspace/output/rainblade25d/dist/index.html'
JS = '''() => {
  const w = __G.world, nav = w.nav, out = [];
  for (const c of w.containers) {
    let best = 9, bx = 0, bz = 0;
    for (let x = c.x - 3; x <= c.x + 3; x += 0.25) for (let z = c.z - 3; z <= c.z + 3; z += 0.25) {
      if (!nav.walk(x, z)) continue;
      const d = Math.hypot(x - c.x, z - c.z);
      if (d < best) { best = d; bx = x; bz = z; }
    }
    const p = nav.path(0, 31.5, bx, bz);
    out.push({ k: c.kind, x: c.x, z: c.z, near: +best.toFixed(2), bx: +bx.toFixed(2), bz: +bz.toFixed(2), reach: !!p });
  }
  return out;
}'''
async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch(args=['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'])
        pg = await b.new_page(viewport={'width': 640, 'height': 360})
        await pg.goto(URL); await pg.wait_for_timeout(1200)
        await pg.evaluate('__G.gfx.qAuto=false; __G.gfx.setQuality(0,false); __G.pause(true)')
        r = await pg.evaluate(JS)
        for c in r:
            flag = '  <-- 够不着' if c['near'] > 1.75 or not c['reach'] else ''
            print('%-7s %6.2f,%6.2f  最近可走点 %4.2fm @ %6.2f,%6.2f reach=%s%s' % (c['k'], c['x'], c['z'], c['near'], c['bx'], c['bz'], c['reach'], flag))
        await b.close()
asyncio.run(main())