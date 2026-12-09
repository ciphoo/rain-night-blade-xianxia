import asyncio, sys, json, base64, io, time, os
from playwright.async_api import async_playwright
from PIL import Image
URL = 'file:///workspace/output/rainblade25d/dist/index.html'
OUT = '/workspace/output/rainblade25d/shots'
os.makedirs(OUT, exist_ok=True)
CHECK = '''() => {
  const G = __G, g = G.game, w = G.world, out = {};
  out.state0 = g.state; out.solids = w.solids.length; out.sight = w.sight.length; out.containers = w.containers.length; out.spawns = w.spawns.length;
  out.badSpawn = w.spawns.filter(s => !w.nav.walk(s.x, s.z) || s.route.some(p => !w.nav.walk(p[0], p[1]))).map(s => s.kind + '@' + s.x + ',' + s.z);
  out.badExtra = w.extra.filter(s => !w.nav.walk(s.x, s.z) || s.route.some(p => !w.nav.walk(p[0], p[1]))).map(s => s.kind + '@' + s.x + ',' + s.z);
  out.badCont = w.containers.filter(c => !w.nav.walk(c.x, c.z + 1.0) && !w.nav.walk(c.x, c.z - 1.0) && !w.nav.walk(c.x + 1.0, c.z) && !w.nav.walk(c.x - 1.0, c.z)).map(c => c.kind + '@' + c.x + ',' + c.z);
  out.badEx = w.extracts.filter(x => !w.nav.walk(x.x, x.z)).map(x => x.id);
  const st = w.nav.path(0, 31.5, 0, -21.6); out.pathBoss = st ? st.length : null;
  const far = []; for (const c of w.containers) { const p = w.nav.path(0, 31.5, c.x, c.z); if (!p) far.push(c.kind + '@' + c.x + ',' + c.z); } out.unreach = far;
  const ex = w.extracts.map(x => { const p = w.nav.path(0, 31.5, x.x, x.z); return x.id + ':' + (p ? p.length : 'X'); }); out.exPath = ex;
  return out;
}'''
async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch(args=['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'])
        pg = await b.new_page(viewport={'width': 1280, 'height': 720})
        errs = []
        pg.on('pageerror', lambda e: errs.append(str(e)[:400]))
        pg.on('console', lambda m: errs.append('console:' + m.text[:400]) if m.type == 'error' else None)
        await pg.goto(URL); await pg.wait_for_timeout(1500)
        await pg.evaluate('__G.gfx.qAuto=false; __G.gfx.setQuality(0,false); __G.pause(true)')
        print(json.dumps(await pg.evaluate(CHECK), ensure_ascii=False))
        await pg.evaluate('__G.game.toCamp(); __G.sim(1)')
        await pg.evaluate("__G.game.startRaid('chuang'); __G.sim(3)")
        print(await pg.evaluate('JSON.stringify({state: __G.game.state, en: __G.game.enemies.length, hp: __G.game.hero.hp, x: __G.game.hero.x, z: __G.game.hero.z, tl: __G.game.timeLeft, err: window.__err})'))
        t0 = time.time(); d = await pg.evaluate('__G.snap()'); print('snap', round(time.time() - t0, 1))
        img = Image.open(io.BytesIO(base64.b64decode(d.split(',', 1)[1]))).convert('RGB'); img.save(OUT + '/smoke.jpg', quality=88)
        print('errs', errs[:5])
        await b.close()
asyncio.run(main())