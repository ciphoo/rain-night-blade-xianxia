import asyncio, json, base64, io, time
from playwright.async_api import async_playwright
from PIL import Image
URL='file:///workspace/output/rainblade3d/dist/index.html'
OUT='/workspace/output/rainblade3d/shots'
INFO='() => { const g=__G.gfx, G=__G.game; const f=(v)=>Array.isArray(v)?v.map(x=>+x.toFixed(3)):+v.toFixed(3); return JSON.stringify({dawn:+G.dawn.toFixed(3), state:G.state, stateT:+G.stateT.toFixed(2), hemi:f(g.hemi.intensity), hemiC:f(g.hemi.color.toArray()), hemiG:f(g.hemi.groundColor.toArray()), moon:f(g.moon.intensity), moonC:f(g.moon.color.toArray()), moonBase:f(g.moonBase), fogD:f(g.scene.fog.density), fogC:f(g.scene.fog.color.toArray()), cam:f(g.camera.position.toArray()), hero:[G.hero.x,G.hero.z,G.hero.yaw].map(x=>+x.toFixed(2)), fade:f(g.fade), flash:f(g.whiteFlash), grade:g.grade}); }'
async def main():
    async with async_playwright() as p:
        b=await p.chromium.launch(args=['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--ignore-gpu-blocklist'])
        pg=await b.new_page(viewport={'width':960,'height':540})
        errs=[]
        pg.on('pageerror',lambda e:errs.append(str(e)[:300]))
        await pg.goto(URL); await pg.wait_for_timeout(1200)
        await pg.evaluate('__G.gfx.qAuto=false; __G.gfx.setQuality(2,false); __G.pause(true)')
        await pg.evaluate("__G.game.cmd('start'); __G.game.startAct(4); __G.sim(3.2); __G.game.hero.x=-1.5; __G.game.hero.z=2.5; __G.game._win();")
        for dt,name in [(2.0,'w-end2'),(3.0,'w-end5'),(3.5,'w-end8')]:
            await pg.evaluate('__G.sim(%f)'%dt)
            print(name, await pg.evaluate(INFO))
            t0=time.time()
            d=await pg.evaluate('__G.snap()')
            img=Image.open(io.BytesIO(base64.b64decode(d.split(',',1)[1]))).convert('RGB')
            img.save(OUT+'/'+name+'.jpg',quality=90)
            print(' snap',round(time.time()-t0,1),'s')
        print('errs',errs[:3])
        await b.close()
asyncio.run(main())
