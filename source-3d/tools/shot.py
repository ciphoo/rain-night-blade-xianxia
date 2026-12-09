import asyncio, sys, json, os, base64, time
from playwright.async_api import async_playwright
URL='file:///workspace/output/rainblade3d/dist/index.html'
OUT='/workspace/output/rainblade3d/shots'
os.makedirs(OUT, exist_ok=True)
async def main():
    async with async_playwright() as p:
        b=await p.chromium.launch(args=['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--ignore-gpu-blocklist'])
        jobs=json.loads(sys.argv[1]) if len(sys.argv)>1 else [{'n':'l0','w':1280,'h':720,'act':0}]
        for j in jobs:
            pg=await b.new_page(viewport={'width':j['w'],'height':j['h']})
            errs=[]
            pg.on('pageerror',lambda e:errs.append(str(e)[:300]))
            pg.on('console',lambda m:errs.append('console:'+m.text[:300]) if m.type=='error' else None)
            await pg.goto(URL)
            await pg.evaluate('__G.gfx.qAuto=false; __G.gfx.setQuality(%d,false)'%j.get('q',2))
            if 'act' in j: await pg.evaluate('__G.setAct(%d)'%j['act'])
            if 'cam' in j: await pg.evaluate('Object.assign(__G.cam,%s)'%json.dumps(j['cam']))
            if 'eval' in j: await pg.evaluate(j['eval'])
            await pg.wait_for_timeout(j.get('wait',4000))
            t0=time.time()
            d=await pg.evaluate('__G.snap()')
            open(OUT+'/'+j['n']+'.jpg','wb').write(base64.b64decode(d.split(',',1)[1]))
            info=await pg.evaluate('JSON.stringify({q:__G.gfx.q,ft:Math.round(__G.gfx._ft),frames:__G.frames(),calls:__G.gfx.renderer.info.render.calls,tris:__G.gfx.renderer.info.render.triangles,progs:__G.gfx.renderer.info.programs.length})')
            print(j['n'],'snap',round(time.time()-t0,1),'s err=',repr(await pg.evaluate('window.__err||""'))[:200],'pageerrs=',errs[:3],info)
            await pg.close()
        await b.close()
asyncio.run(main())
