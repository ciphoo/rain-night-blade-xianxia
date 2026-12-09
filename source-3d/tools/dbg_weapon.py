import asyncio, json, base64, io, time, sys
from playwright.async_api import async_playwright
from PIL import Image
URL='file:///workspace/output/rainblade3d/dist/index.html'
OUT='/workspace/output/rainblade3d/shots'
ROT=[(0,0,0),(1.2,0,0),(2.0,0,0),(-1.2,0,0),(-2.0,0,0),(0,0,1.2),(0,0,-1.2),(0,1.2,0),(0,-1.2,0)]
async def main():
    async with async_playwright() as p:
        b=await p.chromium.launch(args=['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--ignore-gpu-blocklist'])
        pg=await b.new_page(viewport={'width':960,'height':540})
        errs=[]
        pg.on('pageerror',lambda e:errs.append(str(e)[:300]))
        await pg.goto(URL); await pg.wait_for_timeout(1200)
        await pg.evaluate('__G.gfx.qAuto=false; __G.gfx.setQuality(2,false); __G.pause(true)')
        tiles=[]
        for i,(rx,ry,rz) in enumerate(ROT):
            await pg.evaluate("__G.game.cmd('start'); __G.game.startAct(4); __G.sim(3.2); __G.game.hero.x=-1.5; __G.game.hero.z=2.5; __G.game._win();")
            await pg.evaluate("__G.game.hero.lockT=0; __G.game.hero.P.play('Idle_Loop', {fade:0.3}); __G.game.hero.P.c.weapon.rotation.set(%f,%f,%f)"%(rx,ry,rz))
            await pg.evaluate('__G.sim(3.0)')
            d=await pg.evaluate('__G.snap()')
            img=Image.open(io.BytesIO(base64.b64decode(d.split(',',1)[1]))).convert('RGB').crop((240,120,720,540))
            tiles.append(img)
            print(i,(rx,ry,rz))
        W,H=tiles[0].size
        sheet=Image.new('RGB',(W*3,H*3))
        for i,t in enumerate(tiles): sheet.paste(t,((i%3)*W,(i//3)*H))
        sheet.save(OUT+'/pose-weapon.jpg',quality=88)
        print('errs',errs[:3])
        await b.close()
asyncio.run(main())
