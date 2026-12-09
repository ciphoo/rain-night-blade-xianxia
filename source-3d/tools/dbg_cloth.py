import asyncio, json, base64, io, time
from playwright.async_api import async_playwright
from PIL import Image
URL='file:///workspace/output/rainblade3d/dist/index.html'
OUT='/workspace/output/rainblade3d/shots'
INFO='() => { const G=__G.game, P=G.hero.P.c, c=P.cloths[0], p=c.p, rows=c.rows, cols=c.cols; const out=[]; for(let r=0;r<rows;r++){ const i=r*cols*3; out.push([+p[i].toFixed(2),+p[i+1].toFixed(2),+p[i+2].toFixed(2)]); } const segs=[]; for(let r=1;r<rows;r++){ const i=r*cols*3, j=i-cols*3; segs.push(+Math.hypot(p[i]-p[j],p[i+1]-p[j+1],p[i+2]-p[j+2]).toFixed(3)); } const b=P.bones[P.lib.index.spine_03]; const bp=new __G.THREE.Vector3().setFromMatrixPosition(b.matrixWorld); return JSON.stringify({n:P.cloths.length, segL:+c.segL.toFixed(3), rows, cols, pts:out, segs, spine:[+bp.x.toFixed(2),+bp.y.toFixed(2),+bp.z.toFixed(2)], hero:[+G.hero.x.toFixed(2),+G.hero.z.toFixed(2)], state:G.state, st:G.hero.state}); }'
async def main():
    async with async_playwright() as p:
        b=await p.chromium.launch(args=['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--ignore-gpu-blocklist'])
        pg=await b.new_page(viewport={'width':960,'height':540})
        errs=[]
        pg.on('pageerror',lambda e:errs.append(str(e)[:300]))
        await pg.goto(URL); await pg.wait_for_timeout(1200)
        await pg.evaluate('__G.gfx.qAuto=false; __G.gfx.setQuality(2,false); __G.pause(true)')
        await pg.evaluate("__G.game.cmd('start'); __G.sim(5.2)")
        print('play', await pg.evaluate(INFO))
        await pg.evaluate("__G.game.startAct(4); __G.sim(3.2); __G.game.hero.x=-1.5; __G.game.hero.z=2.5; __G.game._win();")
        for dt,name in [(2.0,'c-end2'),(3.0,'c-end5'),(3.5,'c-end8')]:
            await pg.evaluate('__G.sim(%f)'%dt)
            print(name, await pg.evaluate(INFO))
        print('errs',errs[:3])
        await b.close()
asyncio.run(main())
