import asyncio, json, math
from playwright.async_api import async_playwright
ROOT = '/workspace/output/rainblade25d'
async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch(args=['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'])
        ctx = await b.new_context(viewport={'width': 1280, 'height': 720})
        pg = await ctx.new_page()
        await pg.goto('file://' + ROOT + '/dist/index.html'); await pg.wait_for_timeout(1500)
        await pg.evaluate('__G.gfx.qAuto=false; __G.gfx.setQuality(0,false); __G.gfx.render = () => {}')
        await pg.keyboard.press('Enter'); await pg.wait_for_timeout(400)
        await pg.click('#camp .go'); await pg.wait_for_timeout(400)
        await pg.evaluate("(()=>{const g=__G.game;g.diff=Object.assign({},g.diff,{sight:0});const c=g.containers[0],h=g.hero,n=__G.world.nav,p=n.center(n.near(c.x,c.z));h.x=p.x;h.z=p.z;g.cam.follow(h.x,h.z,0,true);})()")
        await pg.evaluate('''(() => { const g = __G.game, o = g._startAtk.bind(g); window.__log = []; g._startAtk = (wx, wz, has) => { const I = g.input; window.__log.push({ aim: I.aim, t: +I.t.toFixed(2), moved: +I.mouse.moved.toFixed(2), down: I.mouse.down, ax: +g.aimX.toFixed(1), az: +g.aimZ.toFixed(1), hx: +g.hero.x.toFixed(1), hz: +g.hero.z.toFixed(1), has }); o(wx, wz, has); window.__log[window.__log.length - 1].yaw = +g.hero.yaw.toFixed(2); }; })()''')
        await pg.wait_for_timeout(600)
        await pg.mouse.move(900, 300); await pg.wait_for_timeout(100)
        await pg.mouse.down(); await pg.wait_for_timeout(300)
        r = await pg.evaluate('''() => { const g = __G.game, h = g.hero, I = __G.ui.input;
          const en = g.enemies.filter(e => !e.dead).map(e => ({k: e.kind, x: +e.x.toFixed(1), z: +e.z.toFixed(1), d: +Math.hypot(e.x-h.x, e.z-h.z).toFixed(1)})).filter(e => e.d < 9);
          return { hx: +h.x.toFixed(2), hz: +h.z.toFixed(2), yaw: +h.yaw.toFixed(3), aimX: +g.aimX.toFixed(2), aimZ: +g.aimZ.toFixed(2), want: +Math.atan2(g.aimZ-h.z, g.aimX-h.x).toFixed(3), aim: I.aim, t: +I.t.toFixed(2), moved: +I.mouse.moved.toFixed(2), mx: I.mouse.x, my: I.mouse.y, w: __G.gfx.w, hh: __G.gfx.h, state: h.state, en }; }''')
        print(json.dumps(r, ensure_ascii=False))
        print(json.dumps(await pg.evaluate('''(() => { const g = __G.game, h = g.hero; return g.enemies.filter(e => !e.dead).map(e => { const dx = e.x - h.x, dz = e.z - h.z, d = Math.hypot(dx, dz); let a = (Math.atan2(dx, dz) - 0.328) % (Math.PI * 2); if (a > Math.PI) a -= Math.PI * 2; else if (a < -Math.PI) a += Math.PI * 2; return { k: e.kind, d: +d.toFixed(2), r: e.r, a: +Math.abs(a).toFixed(3), yaw: +Math.atan2(dx, dz).toFixed(3) }; }).filter(e => e.d < 9); })()'''), ensure_ascii=False))
        print(json.dumps(await pg.evaluate('window.__log'), ensure_ascii=False))
        await b.close()
asyncio.run(main())