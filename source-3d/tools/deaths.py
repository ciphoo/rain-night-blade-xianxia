import asyncio, sys, json
from playwright.async_api import async_playwright
URL = 'file:///workspace/output/rainblade3d/dist/index.html'
BOT = open('/workspace/output/rainblade3d/tools/bot.js').read()
HOOK = '''const g = __G.game, o = g._hurtHero.bind(g); g.hurtLog = [];
g._hurtHero = function (d, sx, sz) { const hp = g.hero.hp, st = g.hero.state, inv = g.hero.inv; o(d, sx, sz);
  if (g.hero.hp < hp) { const b = g.enemies.find(e => e.kind === 'boss');
    g.hurtLog.push({ t: +g.stats.time.toFixed(1), d, from: st, boss: b ? b.state + (b.p2 ? '/p2' : '') : '-', bossD: b ? +Math.hypot(b.x - sx, b.z - sz).toFixed(1) : -1, kegD: Math.min(...g.kegs.map(k => +Math.hypot(k.x - sx, k.z - sz).toFixed(1)), 99), pot: +Math.hypot(g.hero.x - sx, g.hero.z - sz).toFixed(1), n: g.enemies.filter(e => !e.dead).length }); } };'''
async def main():
    cfgs = json.loads(sys.argv[1])
    async with async_playwright() as p:
        b = await p.chromium.launch(args=['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'])
        for cfg in cfgs:
            pg = await b.new_page(viewport={'width': 480, 'height': 270})
            await pg.goto(URL); await pg.wait_for_timeout(1200)
            await pg.evaluate('__G.gfx.qAuto=false; __G.gfx.setQuality(0,false); __G.pause(true)')
            await pg.evaluate(HOOK)
            d = json.loads(await pg.evaluate('(' + BOT + ')(' + json.dumps(cfg) + ')'))
            hl = json.loads(await pg.evaluate('JSON.stringify(__G.game.hurtLog.filter(h => h.boss !== \'-\'))'))
            print('cfg', cfg, '->', {k: d[k] for k in ['t', 'state', 'deaths', 'minHp']}, 'stats', d['stats'])
            for h in hl: print('   hurt', h)
            if d['err']: print('   ERR', d['err'][0][:400])
            await pg.close()
        await b.close()
asyncio.run(main())
