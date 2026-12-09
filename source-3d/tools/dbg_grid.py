import asyncio, json
from playwright.async_api import async_playwright
URL='file:///workspace/output/rainblade3d/dist/index.html'
GRID = '''() => { const T = __G.THREE, rc = new T.Raycaster(), out = {};
  for (let ix = 0; ix < 26; ix++) for (let iy = 0; iy < 26; iy++) {
    rc.setFromCamera(new T.Vector2(-0.88 + ix * 0.012, -0.22 + iy * 0.017), __G.gfx.camera);
    for (const h of rc.intersectObjects(__G.gfx.scene.children, true)) {
      const o = h.object, g = o.geometry; if (g && g.type === 'PlaneGeometry' && o.material.type === 'MeshStandardMaterial') continue; if (g && g.type === 'SphereGeometry' && o.material.type === 'ShaderMaterial') continue;
      const wp = o.getWorldPosition(new T.Vector3()); const key = o.type + '/' + (o.material && o.material.type) + '/' + (g && g.type) + '/' + (o.name || '') + ' inst=' + (g && g.instanceCount) + ' wpos=' + wp.toArray().map(v => v.toFixed(1)).join(',');
      out[key] = (out[key] || 0) + 1; } }
  return JSON.stringify(out); }'''
async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch(args=['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'])
        pg = await b.new_page(viewport={'width': 960, 'height': 540})
        await pg.goto(URL); await pg.wait_for_timeout(1200)
        await pg.evaluate('__G.gfx.qAuto=false; __G.gfx.setQuality(2,false); __G.pause(true)')
        await pg.evaluate("__G.game.cmd('start'); __G.sim(3.0)")
        print('grid hits:', await pg.evaluate(GRID))
        print('scene meshes:', await pg.evaluate('''JSON.stringify(__G.gfx.scene.children.map(o => o.type + ':' + (o.geometry ? o.geometry.type : '-') + ':' + (o.material ? o.material.type : '-') + ':' + (o.geometry && o.geometry.instanceCount !== undefined ? o.geometry.instanceCount : '') + ':' + (o.isInstancedMesh ? o.count : '') + ':vis' + o.visible))'''))
        print('stains:', await pg.evaluate('JSON.stringify({n: __G.game.stains.list.length, inst: __G.game.stains.geo.instanceCount, arr: Array.from(__G.game.stains.aPos.array.slice(0, 16)).map(v => +v.toFixed(2))})'))
        print('fx items:', await pg.evaluate('JSON.stringify(__G.game.fx.items.map(it => it.kind + ":" + it.m.position.toArray().map(v => v.toFixed(1)).join(",")))'))
        print('ink n:', await pg.evaluate('JSON.stringify({n: __G.game.fx.ink.n, inst: __G.game.fx.ink.geo.instanceCount, glows: __G.gfx.glows.geo.instanceCount, mist: __G.gfx.mist.geo.instanceCount, decals: __G.world.decals.geo.instanceCount})'))
        await b.close()
asyncio.run(main())