import asyncio, sys, json
from playwright.async_api import async_playwright
URL='file:///workspace/output/rainblade3d/dist/index.html'
BOT=open('/workspace/output/rainblade3d/tools/bot.js').read()
async def main():
    cfgs=json.loads(sys.argv[1])
    async with async_playwright() as p:
        b=await p.chromium.launch(args=['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--ignore-gpu-blocklist'])
        for cfg in cfgs:
            pg=await b.new_page(viewport={'width':480,'height':270})
            errs=[]
            pg.on('pageerror',lambda e:errs.append(str(e)[:300]))
            pg.on('console',lambda m:errs.append('console:'+m.text[:300]) if m.type=='error' else None)
            await pg.goto(URL); await pg.wait_for_timeout(1500)
            await pg.evaluate('__G.gfx.qAuto=false; __G.gfx.setQuality(0,false); __G.pause(true)')
            d=json.loads(await pg.evaluate('('+BOT+')('+json.dumps(cfg)+')'))
            print('cfg',cfg,'->',{k:d[k] for k in ['t','state','act','wave','hp','maxHp','deaths','minHp','ms']},'stats',d['stats'])
            for e in d['log']: print('   ',e)
            if d['err']: print('   ERR',d['err'][0][:500])
            if errs: print('   pageerrs',errs[:3])
            await pg.close()
        await b.close()
asyncio.run(main())