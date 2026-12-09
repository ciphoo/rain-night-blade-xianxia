import asyncio, sys, json
from playwright.async_api import async_playwright
URL='file:///workspace/output/rainblade3d/dist/index.html'
HOOK = r'''
(() => {
  const G = __G, gl = G.gfx.renderer.getContext();
  const list = []; window.__glerr = list; window.__pass = 'main'; window.__cur = '(none)';
  G.gfx.scene.traverse(o => { if (o.isMesh) { o.name = o.name || (o.type + ':' + o.material.type + ':' + o.id); o.onBeforeRender = () => { window.__cur = o.name; }; } });
  const gr = G.gfx.ground.render.bind(G.gfx.ground);
  G.gfx.ground.render = function(...a){ const p = window.__pass; window.__pass = 'refl'; try { return gr(...a); } finally { window.__pass = p; } };
  const cr = G.gfx.composer.render.bind(G.gfx.composer);
  G.gfx.composer.render = function(...a){ const p = window.__pass; window.__pass = 'post'; window.__cur = '(post)'; try { return cr(...a); } finally { window.__pass = p; } };
  for (const fn of ['drawArrays','drawElements','drawArraysInstanced','drawElementsInstanced']) {
    const orig = gl[fn].bind(gl);
    gl[fn] = function(...a) { const r = orig(...a); const e = gl.getError(); if (e) list.push({fn, cur: window.__cur, e, pass: window.__pass, a: a.slice(0,4)}); return r; };
  }
  return 1;
})()
'''
async def main():
    async with async_playwright() as p:
        b=await p.chromium.launch(args=['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--ignore-gpu-blocklist'])
        pg=await b.new_page(viewport={'width':320,'height':180})
        msgs=[]
        pg.on('console',lambda m:msgs.append(m.type+':'+m.text[:160]))
        pg.on('pageerror',lambda e:msgs.append('pageerror:'+str(e)[:200]))
        await pg.goto(URL); await pg.wait_for_timeout(1200)
        await pg.evaluate('__G.gfx.qAuto=false; __G.gfx.setQuality(2,false)')
        await pg.evaluate(HOOK)
        await pg.evaluate('__G.snap()')
        r=await pg.evaluate('JSON.stringify(window.__glerr)')
        lst=json.loads(r)
        print('draws with GL error:', len(lst))
        agg={}
        for x in lst:
            k=(x['pass'], x['cur'], x['fn'], x['e'])
            agg[k]=agg.get(k,0)+1
        for k,v in sorted(agg.items(), key=lambda kv:-kv[1]):
            print(' ', v, k)
        print('console:', [m for m in msgs if 'GL_' in m or 'error' in m.lower()][:6])
        await b.close()
asyncio.run(main())
