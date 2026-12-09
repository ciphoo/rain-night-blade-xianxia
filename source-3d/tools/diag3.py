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
  G.gfx.composer.render = function(...a){ const p = window.__pass; window.__pass = 'post'; try { return cr(...a); } finally { window.__pass = p; } };
  const SM = { 0x8b5e: 'SAMPLER_2D', 0x8b62: 'SAMPLER_2D_SHADOW', 0x8b60: 'SAMPLER_CUBE', 0x8dc1: 'SAMPLER_2D_ARRAY', 0x8b5f: 'SAMPLER_3D', 0x8dc4: 'SAMPLER_2D_ARRAY_SHADOW', 0x8dc5: 'SAMPLER_CUBE_SHADOW' };
  const dump = () => {
    const prog = gl.getParameter(gl.CURRENT_PROGRAM);
    const n = gl.getProgramParameter(prog, gl.ACTIVE_UNIFORMS);
    const out = []; const act = gl.getParameter(gl.ACTIVE_TEXTURE);
    for (let i = 0; i < n; i++) {
      const info = gl.getActiveUniform(prog, i);
      if (!(info.type in SM)) continue;
      const loc = gl.getUniformLocation(prog, info.name);
      const unit = gl.getUniform(prog, loc);
      gl.activeTexture(gl.TEXTURE0 + unit);
      const t2 = gl.getParameter(gl.TEXTURE_BINDING_2D), tc = gl.getParameter(gl.TEXTURE_BINDING_CUBE_MAP);
      let cmp = null;
      if (t2) { try { cmp = gl.getTexParameter(gl.TEXTURE_2D, gl.TEXTURE_COMPARE_MODE); } catch (e) { cmp = 'err'; } }
      out.push(info.name + '|' + SM[info.type] + '|u' + unit + '|2d=' + (t2 ? 1 : 0) + '|cube=' + (tc ? 1 : 0) + '|cmp=' + cmp);
    }
    gl.activeTexture(act);
    return out;
  };
  for (const fn of ['drawArrays','drawElements','drawArraysInstanced','drawElementsInstanced']) {
    const orig = gl[fn].bind(gl);
    gl[fn] = function(...a) { const r = orig(...a); const e = gl.getError(); if (e && list.length < 10) list.push({fn, cur: window.__cur, e, pass: window.__pass, u: dump()}); return r; };
  }
  const sh = G.gfx.moon.shadow;
  window.__shinfo = JSON.stringify({ map: !!sh.map, dt: !!(sh.map && sh.map.depthTexture), cmp: sh.map && sh.map.depthTexture ? String(sh.map.depthTexture.compareFunction) : null, tex: !!(sh.map && sh.map.texture), type: G.gfx.renderer.shadowMap.type, enabled: G.gfx.renderer.shadowMap.enabled });
  return 1;
})()
'''
async def main():
    async with async_playwright() as p:
        b=await p.chromium.launch(args=['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--ignore-gpu-blocklist'])
        pg=await b.new_page(viewport={'width':320,'height':180})
        msgs=[]
        pg.on('console',lambda m:msgs.append(m.type+':'+m.text[:200]))
        pg.on('pageerror',lambda e:msgs.append('pageerror:'+str(e)[:200]))
        await pg.goto(URL); await pg.wait_for_timeout(1200)
        await pg.evaluate('__G.gfx.qAuto=false; __G.gfx.setQuality(2,false)')
        await pg.evaluate(HOOK)
        await pg.evaluate('__G.snap()')
        print('shadow:', await pg.evaluate('window.__shinfo'))
        lst=json.loads(await pg.evaluate('JSON.stringify(window.__glerr)'))
        print('errors:', len(lst))
        for x in lst[:6]:
            print('---', x['pass'], x['cur'], x['fn'], x['e'])
            for u in x['u']: print('     ', u)
        print('console:', [m for m in msgs if 'GL_' in m or 'rror' in m][:8])
        await b.close()
asyncio.run(main())
