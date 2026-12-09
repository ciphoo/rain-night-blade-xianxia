import asyncio, json, base64, io, time, sys
from playwright.async_api import async_playwright
from PIL import Image
URL='file:///workspace/output/rainblade3d/dist/index.html'
OUT='/workspace/output/rainblade3d/shots'
CLIPS=sys.argv[1].split(',') if len(sys.argv)>1 else ['Sword_Idle','Idle_Loop','Idle_No_Loop']
async def main():
    async with async_playwright() as p:
        b=await p.chromium.launch(args=['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--ignore-gpu-blocklist'])
        pg=await b.new_page(viewport={'width':960,'height':540})
        errs=[]
        pg.on('pageerror',lambda e:errs.append(str(e)[:300]))
        await pg.goto(URL); await pg.wait_for_timeout(1200)
        await pg.evaluate('__G.gfx.qAuto=false; __G.gfx.setQuality(2,false); __G.pause(true)')
        for clip in CLIPS:
            await pg.evaluate("__G.game.cmd('start'); __G.game.startAct(4); __G.sim(3.2); __G.game.hero.x=-1.5; __G.game.hero.z=2.5; __G.game._win();")
            await pg.evaluate("__G.game.hero.lockT=0; __G.game.hero.P.play('%s', {fade:0.3})"%clip)
            await pg.evaluate('__G.sim(4.2)')
            t0=time.time()
            d=await pg.evaluate('__G.snap()')
            img=Image.open(io.BytesIO(base64.b64decode(d.split(',',1)[1]))).convert('RGB')
            img.save(OUT+'/pose-'+clip+'.jpg',quality=90)
            print(clip,'snap',round(time.time()-t0,1),'s')
        print('errs',errs[:3])
        await b.close()
asyncio.run(main())
