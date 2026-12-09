import asyncio, json, base64, io
from playwright.async_api import async_playwright
from PIL import Image
URL='file:///workspace/output/rainblade3d/dist/index.html'
NAN = '''(() => { const g = __G.game, c = g.hero.P.c; let bn = 0, cn = 0; for (const b of c.bones) { const e = b.matrixWorld.elements; for (let i = 0; i < 16; i++) if (e[i] !== e[i]) bn++; } for (const cl of c.cloths) { const a = cl.aPos.array; for (let i = 0; i < a.length; i++) if (a[i] !== a[i]) cn++; } return JSON.stringify({ bonesNaN: bn, clothNaN: cn, fd: __G.gfx.focusDist, t: c.time, animT: c.anim.base && c.anim.base.t, heroY: g.hero.P.P.position.y }); })()'''
async def main():
    async with async_playwright() as p:
        b=await p.chromium.launch(args=['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--ignore-gpu-blocklist'])
        pg=await b.new_page(viewport={'width':960,'height':540})
        errs=[]
        pg.on('pageerror',lambda e:errs.append(str(e)[:300]))
        await pg.goto(URL); await pg.wait_for_timeout(1200)
        await pg.evaluate('__G.gfx.qAuto=false; __G.gfx.setQuality(2,false); __G.pause(true)')
        print('before any step', await pg.evaluate(NAN))
        await pg.evaluate('__G.step(1/60)')
        print('after 1 step    ', await pg.evaluate(NAN))
        d=await pg.evaluate('__G.snap()')
        Image.open(io.BytesIO(base64.b64decode(d.split(',',1)[1]))).convert('RGB').save('/workspace/output/rainblade3d/shots/dbg-title-first.jpg',quality=90)
        await pg.evaluate('__G.step(1/60)'); print('after 2 steps   ', await pg.evaluate(NAN))
        await pg.evaluate('__G.step(1/60)'); print('after 3 steps   ', await pg.evaluate(NAN))
        await pg.evaluate('__G.sim(0.5)')
        print('after 33 steps  ', await pg.evaluate(NAN))
        d=await pg.evaluate('__G.snap()')
        Image.open(io.BytesIO(base64.b64decode(d.split(',',1)[1]))).convert('RGB').save('/workspace/output/rainblade3d/shots/dbg-title-after.jpg',quality=90)
        print('errs',errs[:4])
        await b.close()
asyncio.run(main())