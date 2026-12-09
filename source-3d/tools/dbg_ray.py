import asyncio, json, base64, io
from playwright.async_api import async_playwright
from PIL import Image
URL='file:///workspace/output/rainblade3d/dist/index.html'
OUT='/workspace/output/rainblade3d/shots/'
RAY = '''(nx, ny) => { const T = __G.THREE, rc = new T.Raycaster(); rc.setFromCamera(new T.Vector2(nx, ny), __G.gfx.camera);
  const hits = rc.intersectObjects(__G.gfx.scene.children, true).slice(0, 5);
  return JSON.stringify(hits.map(h => { const o = h.object, m = o.material, u = m && m.uniforms; const wp = o.getWorldPosition(new T.Vector3());
    return { d: +h.distance.toFixed(2), type: o.type, mat: m && m.type, geo: o.geometry && o.geometry.type, wpos: wp.toArray().map(v => +v.toFixed(2)), scale: o.scale.toArray().map(v => +v.toFixed(2)),
      uMode: u && u.uMode ? u.uMode.value : undefined, uCol: u && u.uCol ? u.uCol.value.toArray().map(v => +v.toFixed(2)) : undefined, vis: o.visible, inst: o.geometry && o.geometry.instanceCount, name: o.name, parent: o.parent && o.parent.type }; })); }'''
async def snap(pg, name):
    d = await pg.evaluate('__G.snap()')
    Image.open(io.BytesIO(base64.b64decode(d.split(',', 1)[1]))).convert('RGB').save(OUT + name + '.jpg', quality=90)
async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch(args=['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'])
        pg = await b.new_page(viewport={'width': 960, 'height': 540})
        errs = []
        pg.on('pageerror', lambda e: errs.append(str(e)[:300]))
        await pg.goto(URL); await pg.wait_for_timeout(1200)
        await pg.evaluate('__G.gfx.qAuto=false; __G.gfx.setQuality(2,false); __G.pause(true)')
        # 1) 开场：红色三角是什么
        await pg.evaluate("__G.game.cmd('start'); __G.sim(3.0)")
        await snap(pg, 'dbg-intro')
        print('intro ray (-0.75,-0.04):', await pg.evaluate('(' + RAY + ')(-0.75, -0.04)'))
        print('intro ray (-0.70, 0.05):', await pg.evaluate('(' + RAY + ')(-0.70, 0.05)'))
        # 2) 弩手瞄准线颜色
        await pg.evaluate("__G.sim(2.4); __G.game._clearField(); __G.game.hero.x=0; __G.game.hero.z=3; var a=__G.game._spawn('archer', 2.5, 8.5); a.cd=0; __G.sim(0.5)")
        await snap(pg, 'dbg-aim')
        print('aim state:', await pg.evaluate('JSON.stringify(__G.game.enemies.map(e => ({k: e.kind, st: e.state, x: +e.x.toFixed(1), z: +e.z.toFixed(1), warn: !!e.warn})))'))
        print('aim items:', await pg.evaluate('JSON.stringify(__G.game.fx.items.map(it => ({kind: it.kind, mode: it.m.material.uniforms.uMode.value, col: it.m.material.uniforms.uCol.value.toArray().map(v => +v.toFixed(2)), sc: it.m.scale.toArray().map(v => +v.toFixed(2)), pos: it.m.position.toArray().map(v => +v.toFixed(2))})))'))
        # 3) 一闪拖尾颜色
        await pg.evaluate("__G.game._clearField(); __G.game.hero.x=0; __G.game.hero.z=3; __G.game.hero.yaw=Math.PI; __G.game.hero.dashCd=0; __G.game.heroDash(); __G.sim(0.12)")
        await snap(pg, 'dbg-dash')
        print('errs', errs[:4])
        await b.close()
asyncio.run(main())