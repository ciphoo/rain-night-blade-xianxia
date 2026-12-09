import asyncio, sys, json
from playwright.async_api import async_playwright
URL='file:///workspace/output/rainblade3d/dist/index.html'
async def main():
    async with async_playwright() as p:
        b=await p.chromium.launch(args=['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--ignore-gpu-blocklist'])
        pg=await b.new_page(viewport={'width':320,'height':180})
        msgs=[]
        pg.on('console',lambda m:msgs.append(m.text[:120]))
        await pg.goto(URL); await pg.wait_for_timeout(1500)
        await pg.evaluate('__G.gfx.qAuto=false; __G.gfx.setQuality(2,false)')
        async def run(tag, code):
            n0=len(msgs)
            await pg.evaluate(code)
            await pg.evaluate('__G.snap()')
            n1=len(msgs)
            bad=[m for m in msgs[n0:n1] if 'GL_INVALID' in m]
            kinds={}
            for m in bad:
                k=m.split(':')[1].strip().split(':')[0] if ':' in m else m
                kinds[k]=kinds.get(k,0)+1
            print(tag, 'glerrors', len(bad), kinds)
        await run('baseline', '1')
        await run('baseline2', '1')
        await run('noShadow', 'const g=__G.gfx; g.renderer.shadowMap.enabled=false; g.moon.castShadow=false; g.scene.traverse(o=>{ if(o.material&&o.isMesh) o.material.needsUpdate=true; })')
        await run('noShadow+noRefl', 'const g=__G.gfx; g.ground.u.uReflOn.value=0')
        await run('noShadow+noRefl+noEnv', 'const g=__G.gfx; g.scene.environment=null; g.scene.traverse(o=>{ if(o.material&&o.isMesh) o.material.needsUpdate=true; })')
        await run('+noBloom', '__G.gfx.bloom.enabled=false')
        await run('+q1', '__G.gfx.setQuality(1,false)')
        await b.close()
asyncio.run(main())
