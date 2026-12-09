import asyncio, sys, json, time, argparse
from playwright.async_api import async_playwright
ROOT = '/workspace/output/rainblade25d'
URL = 'file://' + ROOT + '/dist/index.html'
BOT = open(ROOT + '/tools/bot.js', encoding='utf-8').read()
ap = argparse.ArgumentParser()
ap.add_argument('--plans', default='near,deep')
ap.add_argument('--lags', default='0.2,0.32,0.45')
ap.add_argument('--diff', default='chuang')
ap.add_argument('--max', type=int, default=600)
ap.add_argument('--v', action='store_true')
A = ap.parse_args()
async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch(args=['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'])
        pg = await b.new_page(viewport={'width': 960, 'height': 540})
        errs = []
        pg.on('pageerror', lambda e: errs.append(str(e)[:300]))
        pg.on('console', lambda m: errs.append('console:' + m.text[:300]) if m.type == 'error' else None)
        await pg.goto(URL); await pg.wait_for_timeout(1200)
        await pg.evaluate('__G.gfx.qAuto=false; __G.gfx.setQuality(0,false); __G.pause(true)')
        await pg.evaluate(BOT)
        for plan in A.plans.split(','):
            for lag in [float(x) for x in A.lags.split(',')]:
                await pg.evaluate("__G.game.campAct('reset'); __G.game.toCamp(); __G.sim(0.5); __G.game.startRaid('%s'); __G.sim(0.1)" % A.diff)
                await pg.evaluate("__BOT.reset('%s', %s)" % (plan, lag))
                t0 = time.time(); n = 0
                while True:
                    st = await pg.evaluate('__G.sim(5)')
                    if st != 'raid' or n >= A.max: break
                    n += 5
                r = await pg.evaluate('__BOT.report()')
                ev = r['ev'] if A.v else [e for e in r['ev'] if e[1] not in ('hurt', 'goal')]
                print('%-5s lag %.2f  %-5s %-10s t=%5.1f left=%3d hp=%3d min=%3d kills=%2d loot=%2d val=%5d fights=%d bag=%d token=%s  (%.1fs)' % (
                    plan, lag, r['state'], r['why'], r['t'], r['left'], r['hp'], r['minHp'], r['kills'], r['looted'], r['value'], r['fights'], r['bag'], r['token'], time.time() - t0), flush=True)
                print('   ', json.dumps(ev[:40], ensure_ascii=False), flush=True)
                if r['err']: print('   ERR', r['err'][:300])
        print('page errors:', errs[:5])
        await b.close()
asyncio.run(main())