import asyncio, json
from playwright.async_api import async_playwright
URL='file:///workspace/output/rainblade3d/dist/index.html'
Q = '''() => { const T = __G.THREE, out = [];
  __G.gfx.scene.traverse(o => { if (!o.isMesh || !o.geometry || !o.geometry.attributes.color || !o.geometry.attributes.position) return;
    const c = o.geometry.attributes.color, p = o.geometry.attributes.position; let n = 0, min = [1e9,1e9,1e9], max = [-1e9,-1e9,-1e9], sum = [0,0,0], col = [0,0,0];
    for (let i = 0; i < c.count; i++) { const r = c.getX(i), g = c.getY(i), b = c.getZ(i); if (r > 0.12 && r > g * 2.2 && r > b * 2.2) { n++; const x = p.getX(i), y = p.getY(i), z = p.getZ(i); min = [Math.min(min[0],x), Math.min(min[1],y), Math.min(min[2],z)]; max = [Math.max(max[0],x), Math.max(max[1],y), Math.max(max[2],z)]; sum = [sum[0]+x, sum[1]+y, sum[2]+z]; col = [col[0]+r, col[1]+g, col[2]+b]; } }
    if (n) out.push({ type: o.type, geo: o.geometry.type, verts: c.count, red: n, min: min.map(v => +v.toFixed(2)), max: max.map(v => +v.toFixed(2)), cen: sum.map(v => +(v / n).toFixed(2)), col: col.map(v => +(v / n).toFixed(3)), parent: o.parent && o.parent.type, mat: o.material.type, vis: o.visible, wpos: o.getWorldPosition(new T.Vector3()).toArray().map(v => +v.toFixed(2)) }); });
  return JSON.stringify(out); }'''
async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch(args=['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'])
        pg = await b.new_page(viewport={'width': 960, 'height': 540})
        await pg.goto(URL); await pg.wait_for_timeout(1200)
        await pg.evaluate('__G.gfx.qAuto=false; __G.gfx.setQuality(2,false); __G.pause(true)')
        await pg.evaluate("__G.game.cmd('start'); __G.sim(3.0)")
        print('red meshes:', await pg.evaluate(Q))
        await b.close()
asyncio.run(main())